/**
 * 洞府建筑 / 灵脉 · 连升预演与投资账的对抗搜索（第六组）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * `buildingService.spec` 的「连升的成本预演与真花同一判定、同一账」只用了一组
 * `spiritStone = 200` 的输入 —— 而聚灵阵第二级要 138 石、第三级要 317.4 石，
 * 200 石恰好只够第一级，预演与实扣在那一点上**碰巧**相等。`dongfuDesk.spec` /
 * `layout-check` 守的是版式与卡面结构，不问数。既有的灵脉判据
 * （`veinService.spec` / `engineVeinParity.spec` / `veinChannelCoverage.spec`）
 * 从合法状态出发，没有把「批量投资」与「逐点投资」在同一随机输入上对账过。
 *
 * ## 输入空间
 *
 * 建筑：`(buildingId × 当前等级 0..洞府辖限 × 灵石/玄铁余额)`，余额围绕
 * 「下一级成本 × 0.4~3.0」取随机，专门覆盖「单级付得起、两级加起来付不起」这一段；
 * 批量步数 1~8（跨过洞府辖限）。
 *
 * 灵脉：`(主脉 ∈ {null} ∪ VEINS × 各脉点数 × 灵石余额 × 目标脉 × 连投点数)`，
 * 同一初态分别走批量与逐点两条路。
 *
 * ## 发现
 *
 * - **F23（真缺陷，本轮已修）**：`buildingUpgradeBatchCost` 每级只拿当前余额判
 *   `hasStone/hasSmall`，不递减前面几级已模拟花掉的石与铁 ⇒ 预演报出的级数与总价
 *   可以超过玩家真正付得起的。最小输入：聚灵阵 0 级、150 石、10 万铁 ——
 *   按钮印「连升×2 · 共 198 石 12 铁」，真按只升 1 级、花 60 石 0 铁，
 *   第二级 138 石 > 余 90 石。修复：预演循环用模拟余额递减（与 `buildingUpgradeN`
 *   的逐级真扣同一条账）。
 * - **B13（边界，未修，已登记）**：灵脉点数修形只把非有限/负数归零，不取整、不封顶。
 *   坏档 `insight: 3.7` 时 `insightDiscountOf` 按 3.7 算（1.48%），而
 *   `veinTotalOf` / 效果行按 `Math.floor` 的 3 点算；`gather: 1000` 则每点效果
 *   原样放大。只影响手改/半损坏档，正常投点路径永远是整数且总容量 ≤100。
 *   本文件只守「修形之后是有限非负」（现状），不把上述行为写成契约。
 *
 * ## 结论
 *
 * F23 修复前，本文件第一组随机对账即点名（`preview.levels` 比真升多）；修复后
 * 预演与真扣逐字段相同。故障注入（把预演改回不递减）见 `property-tests.md`。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import type { BuildingId } from "@/types";
import { BUILDINGS, buildingDef } from "@/data/buildings";
import { VEINS, type VeinId } from "@/data/veins";
import { VEIN_MAIN_CAPACITY, VEIN_TOTAL_CAPACITY } from "@/data/constants";
import { buildingCost } from "@/core/formulas";
import { gn, toNum } from "@/utils/gnum";
import { mulberry32 } from "@/utils/random";
import { resetPinia } from "@/test/specKit";
import { useDongfuStore } from "@/stores/dongfu";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import {
  buildingUpgradeBatchCost,
  buildingUpgradeN,
  buildingUpgradePreview,
} from "@/core/buildingService";
import { investVein, investVeinBatch, switchMainVein } from "@/core/veinService";

/** 洞府 0 级时其余建筑的辖限：`(0 + 1) × BUILDING_LEVELS_PER_MANSION = 5` */
const CAP_AT_MANSION_0 = 5;

/** 本组只取 0 境可建的几座（forge/library 要 1 境，但 1 境同样可建） */
const BUILDING_IDS: BuildingId[] = ["array", "alchemy", "field", "library", "mansion"];

function setupBuilding(
  id: BuildingId,
  level: number,
  stone: number,
  ore: number,
): { level: () => number; stone: () => number; ore: () => number } {
  const player = usePlayerStore();
  player.major = 1;
  const dongfu = useDongfuStore();
  dongfu.levels =
    id === "mansion"
      ? { ...dongfu.levels, mansion: level }
      : { ...dongfu.levels, mansion: 0, [id]: level };
  const resources = useResourcesStore();
  resources.spiritStone = gn(stone);
  resources.ore = ore;
  return {
    level: () => dongfu.levels[id] ?? 0,
    stone: () => toNum(resources.spiritStone),
    ore: () => resources.ore,
  };
}

function emptyVeinPoints(): Record<VeinId, number> {
  return {
    gather: 0,
    craft: 0,
    alchemy: 0,
    insight: 0,
    guard: 0,
    xuanhuang: 0,
    yize: 0,
  };
}

function setupVein(
  points: Record<VeinId, number>,
  main: VeinId | null,
  stone: number,
): { dongfu: ReturnType<typeof useDongfuStore>; resources: ReturnType<typeof useResourcesStore> } {
  const player = usePlayerStore();
  player.major = 2; // 金丹，灵脉开放
  const dongfu = useDongfuStore();
  dongfu.veinPoints = { ...emptyVeinPoints(), ...points };
  dongfu.veinMain = main;
  const resources = useResourcesStore();
  resources.spiritStone = gn(stone);
  resources.ore = 0;
  return { dongfu, resources };
}

describe("洞府 · 连升预演 = 逐级真扣（F23 回归）", () => {
  beforeEach(resetPinia);

  /**
   * 最小反例。聚灵阵 0 级：一级 60 石（首级免铁），二级 138 石 + 12 铁。
   * 150 石时单看每一级都付得起，加起来 198 石付不起 —— 修复前预演报 2 级 / 198 石，
   * 真按只升 1 级 / 60 石。
   */
  it("F23 · 150 石：预演不许报出玩家付不起的第二级与总价", () => {
    const state = setupBuilding("array", 0, 150, 100000);
    const preview = buildingUpgradeBatchCost("array", 5);
    expect(preview.levels, "预演把第二级也算进来了，而余钱只够第一级").toBe(1);
    expect(toNum(preview.stone), "预演总价超出持有量").toBe(60);
    expect(preview.ore, "首级免铁，第二级没发生就不该记 12 铁").toBe(0);

    const actual = buildingUpgradeN("array", 5);
    expect(actual.levelsGained).toBe(1);
    expect(toNum(actual.stone)).toBe(60);
    expect(actual.ore).toBe(0);
    expect(state.level()).toBe(1);
    // 余额不在这里断言：`track("buildingUpgrades")` 会顺带结算成就/日课发赏，
    // 它给的是与本条无关的另一本账（同一个动作在真游戏里本来就会触发那些系统）。
  });

  /** 同一形状的另一半：石够、铁只够前一级的连升 —— 一级 12 铁、二级 18 铁、三级 24 铁 */
  it("F23 · 玄铁只够一级时，预演同样不许把后一级算进来", () => {
    const state = setupBuilding("array", 1, 1e9, 20);
    const preview = buildingUpgradeBatchCost("array", 5);
    expect(preview.levels, "预演把玄铁只够一半的第二级也算进来了").toBe(1);
    expect(preview.ore, "预演铁账超出持有量").toBe(12);

    const actual = buildingUpgradeN("array", 5);
    expect(actual.levelsGained).toBe(1);
    expect(actual.ore).toBe(12);
    expect(state.ore()).toBeGreaterThanOrEqual(0);
  });

  /** 随机对账：预演（只读）与真按（会改 store）在同一初态上逐字段相同 */
  it("F23 · 随机初态下预演与真按逐字段相同（只读、级数、灵石、玄铁）", () => {
    const rng = mulberry32(20261214);
    let checked = 0;
    const mismatches: string[] = [];
    for (let i = 0; i < 160; i += 1) {
      const id = BUILDING_IDS[Math.floor(rng() * BUILDING_IDS.length)]!;
      const def = buildingDef(id)!;
      const cap = id === "mansion" ? def.maxLevel : CAP_AT_MANSION_0;
      const level = Math.floor(rng() * Math.max(1, cap)); // 留出至少一级可升
      const nextStone = toNum(buildingCost(def.costBase, level));
      const firstOre = id === "mansion" ? 0 : def.costOre * (level + 1);
      // 0.4~3.0 倍下一级成本：恰好覆盖「两级单看都付得起、加起来付不起」的窗口
      const stone = Math.floor(nextStone * (0.4 + rng() * 2.6));
      const ore = Math.floor(firstOre * (0.4 + rng() * 3) + rng() * 20);
      const count = 1 + Math.floor(rng() * 8);

      const state = setupBuilding(id, level, stone, ore);
      const before = { level: state.level(), stone: state.stone(), ore: state.ore() };
      const preview = buildingUpgradeBatchCost(id, count);
      // 只读：预演不许动 store
      expect(state.level(), "预演改了等级 —— 它应当只算不花").toBe(before.level);
      expect(state.stone(), "预演花了灵石").toBe(before.stone);
      expect(state.ore(), "预演花了玄铁").toBe(before.ore);
      expect(preview.levels).toBeLessThanOrEqual(count);
      expect(preview.capped).toBe(preview.levels > 0 && preview.levels < count);

      const actual = buildingUpgradeN(id, count);
      checked += 1;
      if (
        preview.levels !== actual.levelsGained ||
        Math.abs(toNum(preview.stone) - toNum(actual.stone)) > 1e-6 ||
        preview.ore !== actual.ore
      ) {
        mismatches.push(
          `${id} lv${level} ${count} 级 @${stone}石/${ore}铁：` +
            `预演 ${preview.levels}级/${toNum(preview.stone)}石/${preview.ore}铁，` +
            `真按 ${actual.levelsGained}级/${toNum(actual.stone)}石/${actual.ore}铁`,
        );
      }
      // 真按侧的经济不变量：不欠账、不越辖限、等级与花费同源
      expect(state.stone(), "真按后灵石为负").toBeGreaterThanOrEqual(0);
      expect(state.ore(), "真按后玄铁为负").toBeGreaterThanOrEqual(0);
      expect(state.level()).toBeLessThanOrEqual(id === "mansion" ? def.maxLevel : cap);
      expect(state.level(), "等级增量与报出的级数不符").toBe(level + actual.levelsGained);
    }
    expect(checked, "一条都没比 —— 这条判据会空转").toBeGreaterThan(120);
    expect(mismatches, "预演与真按对不上（预演把付不起的级数也算进去了）").toEqual([]);
  });

  /** 守卫：单步预览的「现 / 将」逐行配对（历史 #65 那处错位不许回来） */
  it("守卫 · 单步预览的 current / next 逐下标配的是同一项效果", () => {
    let compared = 0;
    for (const def of BUILDINGS) {
      const cap = def.id === "mansion" ? def.maxLevel : CAP_AT_MANSION_0;
      for (let level = 0; level < cap; level += 1) {
        const cur = level > 0 ? def.effectText(level) : [];
        const nxt = def.effectText(level + 1);
        const preview = buildingUpgradePreview(def.id, level, cap);
        expect(preview.nextLevel).toBe(level + 1);
        expect(preview.built).toBe(level === 0);
        for (let i = 0; i < nxt.length; i += 1) {
          if ((cur[i] ?? "") === nxt[i]) continue;
          const row = preview.rows.find((r) => r.next === nxt[i]);
          expect(row, `${def.name} ${level}→${level + 1}:第 ${i} 项变了却没进预览`).toBeTruthy();
          expect(row!.current, `${def.name} 第 ${i} 项的「现」不是同一项`).toBe(cur[i] ?? "");
          compared += 1;
        }
        expect(preview.lines).toEqual(preview.rows.map((r) => r.next));
        expect(preview.rows.length, `${def.name} 的预览行数超过效果行数`).toBeLessThanOrEqual(
          nxt.length,
        );
      }
    }
    expect(compared, "所有建筑的逐级预览都没有变化项 —— 判据在空表上跑").toBeGreaterThan(5);
  });

  /** 边界：已至辖限时单步预览不再印「下一级」 */
  it("边界 · 到辖限的单步预览为空", () => {
    const dongfu = useDongfuStore();
    setupBuilding("array", CAP_AT_MANSION_0 - 1, 1e6, 1e6);
    const cap = dongfu.buildingCap("array");
    const atCap = buildingUpgradePreview("array", cap, cap);
    expect(atCap.lines).toEqual([]);
    expect(atCap.rows).toEqual([]);
    const oneBelow = buildingUpgradePreview("array", cap - 1, cap);
    expect(oneBelow.nextLevel).toBe(cap);
    expect(oneBelow.lines.length).toBeGreaterThan(0);
  });
});

describe("灵脉 · 批量投资与逐点投资同一账", () => {
  beforeEach(resetPinia);

  it("随机初态：连投 N 点与逐点投 N 次，级数 / 花费 / 点数 / 主脉逐字段相同", () => {
    const rng = mulberry32(909090);
    let compared = 0;
    const mismatches: string[] = [];
    for (let i = 0; i < 60; i += 1) {
      const main = i % 3 === 0 ? null : VEINS[Math.floor(rng() * VEINS.length)]!.id;
      const points = emptyVeinPoints();
      let total = 0;
      for (const v of VEINS) {
        const room = Math.min(main === v.id ? 60 : 25, 100 - total);
        const n = Math.floor(rng() * (room + 1));
        points[v.id] = n;
        total += n;
      }
      const target = VEINS[Math.floor(rng() * VEINS.length)]!.id;
      const maxPoints = 1 + Math.floor(rng() * 8);
      const stone = Math.floor(rng() * 200000);

      const a = setupVein(points, main, stone);
      const batch = investVeinBatch(target, maxPoints);
      const afterBatch = {
        points: { ...a.dongfu.veinPoints },
        main: a.dongfu.veinMain,
        stone: toNum(a.resources.spiritStone),
      };

      const b = setupVein(points, main, stone);
      let singleCount = 0;
      for (let j = 0; j < maxPoints; j += 1) {
        if (!investVein(target)) break;
        singleCount += 1;
      }
      const afterSingles = {
        points: { ...b.dongfu.veinPoints },
        main: b.dongfu.veinMain,
        stone: toNum(b.resources.spiritStone),
      };

      compared += 1;
      if (
        batch.count !== singleCount ||
        afterBatch.points[target] !== afterSingles.points[target] ||
        afterBatch.main !== afterSingles.main ||
        Math.abs(afterBatch.stone - afterSingles.stone) > 1e-6
      ) {
        mismatches.push(
          `${target} 初态 main=${main ?? "无"} 连投 ${maxPoints}：` +
            `批量 ${batch.count} 点 / ${afterBatch.points[target]} / 余 ${afterBatch.stone}，` +
            `逐点 ${singleCount} 点 / ${afterSingles.points[target]} / 余 ${afterSingles.stone}`,
        );
      }
      for (const v of VEINS) {
        expect(afterBatch.points[v.id], `${v.name} 出现负点数`).toBeGreaterThanOrEqual(0);
        expect(afterBatch.points[v.id], `${v.name} 越过主脉上限 70`).toBeLessThanOrEqual(
          VEIN_MAIN_CAPACITY,
        );
      }
      const totalAfter = VEINS.reduce((sum, v) => sum + afterBatch.points[v.id], 0);
      expect(totalAfter, "连投后总点数越过 100").toBeLessThanOrEqual(VEIN_TOTAL_CAPACITY);
    }
    expect(compared).toBe(60);
    expect(mismatches, "批量与逐点的账不一致").toEqual([]);
  });

  it("守卫 · 投不成什么都不改（点数 / 主脉 / 灵石都不动）", () => {
    const { dongfu, resources } = setupVein(
      { ...emptyVeinPoints(), gather: VEIN_MAIN_CAPACITY },
      "gather",
      1e6,
    );
    const before = {
      points: { ...dongfu.veinPoints },
      main: dongfu.veinMain,
      stone: toNum(resources.spiritStone),
    };
    expect(investVein("gather"), "主脉已至 70 仍可投").toBe(false);
    expect({ ...dongfu.veinPoints }).toEqual(before.points);
    expect(dongfu.veinMain).toBe(before.main);
    expect(toNum(resources.spiritStone)).toBe(before.stone);

    // 首投付不起：主脉不许被悄悄认下（迁移前那个坑）
    const broke = setupVein(emptyVeinPoints(), null, 0);
    expect(investVein("alchemy")).toBe(false);
    expect(broke.dongfu.veinMain, "没投成的那一次把主脉认下了").toBeNull();
    expect(broke.dongfu.veinPoints.alchemy).toBe(0);
    expect(toNum(broke.resources.spiritStone)).toBe(0);
  });

  it("守卫 · 换主脉只换方向：点数一分不动，总点数不变，只花迁移费", () => {
    const rng = mulberry32(131313);
    for (let i = 0; i < 12; i += 1) {
      const main = VEINS[Math.floor(rng() * VEINS.length)]!.id;
      const points = emptyVeinPoints();
      let total = 0;
      for (const v of VEINS) {
        const n = Math.floor(rng() * (v.id === main ? 60 : 20));
        points[v.id] = n;
        total += n;
      }
      if (total > VEIN_TOTAL_CAPACITY) continue;
      const target = VEINS.find((v) => v.id !== main)!;
      const { dongfu, resources } = setupVein(points, main, 1e6);
      const before = { points: { ...dongfu.veinPoints }, stone: toNum(resources.spiritStone) };
      expect(switchMainVein(target.id)).toBe(true);
      expect({ ...dongfu.veinPoints }).toEqual(before.points);
      expect(dongfu.veinMain).toBe(target.id);
      const totalAfter = VEINS.reduce((sum, v) => sum + dongfu.veinPoints[v.id], 0);
      expect(totalAfter).toBe(total);
      expect(toNum(resources.spiritStone), "换主脉没有扣迁移费").toBeLessThan(before.stone);
    }
  });

  /** B13：修形只做有限非负；非整数/超容是未修边界，本判据只守现状与「不抛错」 */
  it("边界 · 坏档灵脉点数经修形后有限、非负，且折扣读数落在定义域内", () => {
    const { dongfu } = setupVein(
      { ...emptyVeinPoints(), insight: 3.7, gather: 1e6, craft: -2 },
      "gather",
      0,
    );
    dongfu.veinPoints.insight = NaN;
    dongfu.veinPoints.yize = Infinity;
    expect(() => dongfu.sanitize()).not.toThrow();
    for (const v of VEINS) {
      expect(Number.isFinite(dongfu.veinPoints[v.id]), `${v.name} 修形后仍非有限`).toBe(true);
      expect(dongfu.veinPoints[v.id], `${v.name} 修形后为负`).toBeGreaterThanOrEqual(0);
    }
    const discount = dongfu.insightDiscount;
    expect(Number.isFinite(discount)).toBe(true);
    expect(discount).toBeGreaterThanOrEqual(0);
    expect(discount).toBeLessThanOrEqual(0.5);
    // B13（未修）：正常投点只会写整数；修形不取整、也不封顶 —— 只登记，不写成契约
    expect(dongfu.veinPoints.gather, "修形把合法的大点数清零了").toBe(1e6);
  });
});
