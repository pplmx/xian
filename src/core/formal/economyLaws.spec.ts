/**
 * 形式化验证 · 经济（造价 / 产出 / 上限）的有限域全枚举
 *
 * 这一份不重复 `economySim.spec` 对审计读数「合不合理」的抽查，而是把经济里
 * 三张**纯函数曲线**逐格跑完，并核对它们与审计模型互相为对方的前提：
 *
 *   · 资源流八类与七个 / 八个分片的对应（`ResourceFlow` 的键宇宙）
 *   · 建筑造价 `buildingCost` 逐级严格上升、对 costBase 线性、顶到 maxLevel 仍有限
 *   · 强化造价 `upgradeCost` 在 level × tier × 品质 × 折扣四维上单调，折扣因子被夹在 [0.4,1]
 *   · 功法进修 `gongfaUpCost` 为正整数并随 level / qualityRank 单调
 *   · 产出读数 `avgDustPerDrop` 落在分解尘表的值域内；灵气回满时长有限正
 *
 * 与既有判据的分工：
 *   · `economySim.spec` 守「审计读数在合理区间、修为比值不漂」；
 *   · `formulas.spec` 对造价只取两个点（正且递增）；
 *   · 这里补的是**全定义域**：每一级 × 每一层 × 每一档品质 × 每一个折扣值。
 */
import { describe, expect, it } from "vite-plus/test";
import { BUILDINGS } from "@/data/buildings";
import { DECOMPOSE_DUST } from "@/data/constants";
import { MAX_MAJOR, WORLD_BREAK_MAJOR } from "@/data/realms";
import {
  avgDustPerDrop,
  fullEconomyAudit,
  qiFillSeconds,
  reachableEventWudao,
} from "@/core/economySim";
import { buildingCost, gongfaUpCost, upgradeCost } from "@/core/formulas";
import { toNum } from "@/utils/gnum";

/** 审计的八类资源 —— `AuditResource` 的运行时全表（顺序即 `auditEra` 的输出顺序） */
const AUDIT_RESOURCES = [
  "stone",
  "herb",
  "ore",
  "page",
  "dust",
  "wudao",
  "exp",
  "daoSource",
] as const;

const VERDICTS = ["瓶颈", "健康", "过剩", "闲置"] as const;

/** 全时期流水表只算一次：它是只读模型，几条用例共用同一份结果 */
const ERAS = fullEconomyAudit();

describe("不变量 EC1/EC2:经济审计表的结构与口径", () => {
  it("EC1 21 个时期：资源键唯一且落在八类内，界外才有道源流，每格读数有限非负", () => {
    expect(ERAS.length).toBe(MAX_MAJOR + 1);
    let flows = 0;
    for (const era of ERAS) {
      const outer = era.major >= WORLD_BREAK_MAJOR;
      // 人间界七条流、界外八条（多一条道源）—— 数量本身就是一条契约
      expect(era.flows.length, `第 ${era.major} 境的流数`).toBe(outer ? 8 : 7);
      const seen = new Set<string>();
      for (const flow of era.flows) {
        expect(AUDIT_RESOURCES, `第 ${era.major} 境出现未知资源 ${flow.resource}`).toContain(
          flow.resource,
        );
        expect(seen.has(flow.resource), `第 ${era.major} 境 ${flow.resource} 重复`).toBe(false);
        seen.add(flow.resource);
        expect(Number.isFinite(flow.incomePerHour), `第 ${era.major} 境收入非有限`).toBe(true);
        expect(Number.isFinite(flow.sinkPerHour), `第 ${era.major} 境消耗非有限`).toBe(true);
        expect(flow.incomePerHour, `第 ${era.major} 境收入为负`).toBeGreaterThanOrEqual(0);
        expect(flow.sinkPerHour, `第 ${era.major} 境消耗为负`).toBeGreaterThanOrEqual(0);
        expect(Number.isFinite(flow.ratio), `第 ${era.major} 境比值非有限`).toBe(true);
        expect(flow.ratio, `第 ${era.major} 境比值为负`).toBeGreaterThanOrEqual(0);
        expect(VERDICTS, `第 ${era.major} 境判词未知：${flow.verdict}`).toContain(flow.verdict);
        flows += 1;
      }
      expect(seen.has("daoSource"), `第 ${era.major} 境道源流存在性与界域不符`).toBe(outer);
    }
    // 9 境 × 7 + 12 境 × 8 = 159
    expect(flows).toBeGreaterThanOrEqual(159);
  });

  it("EC2 修为流比值在 21 个时期上恒定（收入与消耗同一把尺子）", () => {
    const ratios = ERAS.map((era) => {
      const exp = era.flows.find((flow) => flow.resource === "exp");
      expect(exp, `第 ${era.major} 境缺修为流`).toBeDefined();
      return exp!.ratio;
    });
    expect(ratios.length).toBeGreaterThanOrEqual(21);
    const min = Math.min(...ratios);
    const max = Math.max(...ratios);
    expect(min, "修为收支比应为正（收入 = 挂机 + 历练，消耗 = 本境需求）").toBeGreaterThan(0);
    expect(max - min, `修为收支比随境界漂移：${min} → ${max}`).toBeLessThan(1e-9);
    // 比值恒定时它同时等于「每小时的等效闭关秒 ÷ 本境摊到每小时的秒数」这一结构
    // （3600 挂机 + 历练 ≈ 1800·2，见 economySim 的 REAL_TIME_FACTOR）—— 不在这里重算，
    // 只把「不漂」这条性质钉住。
  });
});

describe("不变量 EC3:建筑造价的逐级全枚举", () => {
  it("EC3 七座建筑 × 每级：正、有限、严格上升，且对 costBase 线性", () => {
    let checked = 0;
    for (const building of BUILDINGS) {
      let previous = Number.NEGATIVE_INFINITY;
      for (let level = 0; level <= building.maxLevel; level += 1) {
        const cost = buildingCost(building.costBase, level);
        expect(cost.m, `${building.id} 第 ${level} 级造价尾数为非正`).toBeGreaterThan(0);
        const value = toNum(cost);
        expect(Number.isFinite(value), `${building.id} 第 ${level} 级造价非有限`).toBe(true);
        expect(value, `${building.id} 第 ${level} 级造价未高于前一级`).toBeGreaterThan(previous);
        previous = value;
        checked += 1;
      }
      // costBase 是线性因子：cost(k·base, lv) / cost(base, lv) = k（相对误差 ≤1e-12）
      for (const level of [0, 1, 3, building.maxLevel]) {
        const unit = toNum(buildingCost(1, level));
        const scaled = toNum(buildingCost(building.costBase, level));
        expect(Math.abs(scaled / unit - building.costBase) / building.costBase).toBeLessThanOrEqual(
          1e-12,
        );
        checked += 1;
      }
    }
    // 七座建筑的 maxLevel 合计 79 级，再加每座四个线性核对点
    expect(checked).toBeGreaterThanOrEqual(79 + 7 * 4);
  });
});

describe("不变量 EC4:强化造价的四维单调与折扣夹取", () => {
  const LEVELS = Array.from({ length: 21 }, (_, i) => i); // 0..20，超过一切可达上限
  const TIERS = Array.from({ length: 32 }, (_, i) => i + 1);
  const RANKS = Array.from({ length: 9 }, (_, i) => i);
  const DISCOUNTS = [0, 0.19, 0.3, 0.6, 0.75, 1];

  it("EC4 任意 level × tier × 品质 × 折扣：正数、单调、折扣夹在 [0.4,1]", () => {
    let checked = 0;
    for (const level of LEVELS) {
      for (const tier of TIERS) {
        for (const rank of RANKS) {
          const zero = upgradeCost(level, tier, rank, 0);
          expect(Number.isInteger(zero.dust), `dust 不是整数：${level}/${tier}/${rank}`).toBe(true);
          expect(zero.dust, "强化尘耗应为正").toBeGreaterThan(0);
          expect(zero.stone.m, "强化石耗应为正").toBeGreaterThan(0);
          expect(Number.isFinite(toNum(zero.stone)), "强化石耗非有限").toBe(true);
          for (const discount of DISCOUNTS) {
            const cost = upgradeCost(level, tier, rank, discount);
            expect(cost.dust).toBeLessThanOrEqual(zero.dust);
            expect(cost.dust).toBeGreaterThan(0);
            expect(cost.stone.m).toBeGreaterThan(0);
            checked += 1;
          }
          // 折扣 ≥ 0.6 时因子已顶到下限 0.4 —— 再加折扣不许更便宜
          for (const discount of [0.6, 0.75, 1]) {
            expect(upgradeCost(level, tier, rank, discount)).toEqual(
              upgradeCost(level, tier, rank, 0.6),
            );
            checked += 1;
          }
        }
      }
    }
    expect(checked).toBeGreaterThanOrEqual(21 * 32 * 9 * 9);
  });

  it("EC4b 四条单调方向：level 严格上升；tier / 品质不降；折扣不升", () => {
    let checked = 0;
    const sample = [
      { level: 0, tier: 1, rank: 0 },
      { level: 0, tier: 32, rank: 8 },
      { level: 7, tier: 16, rank: 4 },
      { level: 20, tier: 1, rank: 0 },
      { level: 20, tier: 32, rank: 8 },
    ];
    for (const { tier, rank } of sample) {
      let previous: ReturnType<typeof upgradeCost> | null = null;
      for (let level = 0; level <= 20; level += 1) {
        const cost = upgradeCost(level, tier, rank, 0);
        if (previous) {
          expect(cost.dust, `第 ${level} 级强化尘耗未高于前一级`).toBeGreaterThan(previous.dust);
          expect(toNum(cost.stone), `第 ${level} 级强化石耗未高于前一级`).toBeGreaterThan(
            toNum(previous.stone),
          );
        }
        previous = cost;
        checked += 1;
      }
    }
    // tier 上升：尘耗不变、石耗不降
    for (const level of [0, 3, 10]) {
      for (const rank of [0, 4, 8]) {
        let firstDust = -1;
        let prevStone = -1;
        for (let tier = 1; tier <= 32; tier += 1) {
          const cost = upgradeCost(level, tier, rank, 0);
          if (firstDust < 0) firstDust = cost.dust;
          expect(cost.dust, `tier 上升时尘耗不应变化：${level}/${tier}/${rank}`).toBe(firstDust);
          expect(
            toNum(cost.stone),
            `tier 上升时石耗下降：${level}/${tier}/${rank}`,
          ).toBeGreaterThanOrEqual(prevStone < 0 ? 0 : prevStone);
          prevStone = toNum(cost.stone);
          checked += 1;
        }
      }
    }
    // 品质上升：石耗不变、尘耗不降
    for (const level of [0, 3, 10]) {
      for (const tier of [1, 16, 32]) {
        let prevDust = -1;
        let firstStone = -1;
        for (const rank of RANKS) {
          const cost = upgradeCost(level, tier, rank, 0);
          if (firstStone < 0) firstStone = toNum(cost.stone);
          expect(cost.dust).toBeGreaterThanOrEqual(prevDust < 0 ? 0 : prevDust);
          expect(toNum(cost.stone), `品质上升时石耗不应变化：${level}/${tier}/${rank}`).toBe(
            firstStone,
          );
          prevDust = cost.dust;
          checked += 1;
        }
      }
    }
    // 折扣上升：两者都不升
    for (const level of [0, 5, 20]) {
      let prevDust = Number.POSITIVE_INFINITY;
      let prevStone = Number.POSITIVE_INFINITY;
      for (const discount of DISCOUNTS) {
        const cost = upgradeCost(level, 8, 3, discount);
        expect(cost.dust).toBeLessThanOrEqual(prevDust);
        expect(toNum(cost.stone)).toBeLessThanOrEqual(prevStone);
        prevDust = cost.dust;
        prevStone = toNum(cost.stone);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(200);
  });
});

describe("不变量 EC5:功法进修价", () => {
  it("EC5 0..40 级 × 0..8 品：正整数、随级严格上升、随品质不降", () => {
    let checked = 0;
    for (let rank = 0; rank < 9; rank += 1) {
      let previous = 0;
      for (let level = 0; level <= 40; level += 1) {
        const cost = gongfaUpCost(rank, level);
        expect(Number.isInteger(cost), `功法进修价不是整数：${rank}/${level}`).toBe(true);
        expect(cost, `功法进修价应为正：${rank}/${level}`).toBeGreaterThan(0);
        expect(cost, `功法进修价未随等级上升：${rank}/${level}`).toBeGreaterThan(previous);
        previous = cost;
        checked += 1;
      }
    }
    for (const level of [0, 5, 20, 40]) {
      let previous = 0;
      for (let rank = 0; rank < 9; rank += 1) {
        const cost = gongfaUpCost(rank, level);
        expect(cost, `功法进修价随品质下降：${rank}/${level}`).toBeGreaterThanOrEqual(previous);
        previous = cost;
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(9 * 41 + 36);
  });
});

describe("不变量 EC6:产出读数与资源上限", () => {
  it("EC6 分解尘均值落在分解表值域内；灵气回满时长与际遇悟道有限", () => {
    const minDust = Math.min(...DECOMPOSE_DUST);
    const maxDust = Math.max(...DECOMPOSE_DUST);
    let checked = 0;
    for (let tier = 1; tier <= 32; tier += 1) {
      const average = avgDustPerDrop(tier);
      expect(Number.isFinite(average), `第 ${tier} 层分解尘均值非有限`).toBe(true);
      expect(average, `第 ${tier} 层分解尘均值超出分解表值域`).toBeGreaterThanOrEqual(minDust);
      expect(average, `第 ${tier} 层分解尘均值超出分解表值域`).toBeLessThanOrEqual(maxDust);
      checked += 1;
    }
    for (let major = 0; major <= MAX_MAJOR; major += 1) {
      const seconds = qiFillSeconds(major);
      expect(Number.isFinite(seconds), `第 ${major} 境灵气回满时长非有限`).toBe(true);
      expect(seconds, `第 ${major} 境灵气回满时长为非正`).toBeGreaterThan(0);
      const wudao = reachableEventWudao(major);
      expect(Number.isFinite(wudao), `第 ${major} 境际遇悟道读数非有限`).toBe(true);
      expect(wudao, `第 ${major} 境际遇悟道读数为负`).toBeGreaterThanOrEqual(0);
      checked += 2;
    }
    expect(checked).toBeGreaterThanOrEqual(32 + 21 * 2);
  });
});
