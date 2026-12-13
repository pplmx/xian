/**
 * 形式化验证 · 品质阶梯（有限域全枚举）
 *
 * 品质表是「九档 × 32 层级」的一张二维表，它的隐含不变量几乎全写在
 * `src/data/qualities.ts` 的头注释里（上限 = rank+1、窗口、稀有度权重），
 * 但既有判据是抽样读法。这一份把 9 档、32 层、两条公式逐格枚举：
 *   · rank = 下标；mult 严格上升；词条上限 = rank+1（来源：qualities.ts:1-30）
 *   · 品质窗口 [fromTier,toTier] 逐层覆盖 1..32，无空格
 *   · 基础权重逐档下降；qualityBaseWeight 与 rank 单调反相关
 *   · 任意档位 × 任意层级，引擎掷骰权重恒为正（窗口外只衰减，不清零）
 */
import { describe, expect, it } from "vite-plus/test";
import type { QualityDef } from "@/types";
import { QUALITIES, qualityBaseWeight, qualityDef } from "@/data/qualities";
import {
  EQUIP_DROP_CHANCE,
  QUALITY_OUT_OF_BAND,
  QUALITY_TIER_SHIFT,
  QUALITY_WEIGHTS,
} from "@/data/constants";
import { qualityWeightAt } from "@/core/equipGen";

const MAX_TIER = 32;

function isRankOrdered(qualities: QualityDef[]): boolean {
  for (let i = 0; i < qualities.length; i += 1) if (qualities[i]!.rank !== i) return false;
  return true;
}

describe("不变量 Q1/Q2:品质阶梯的结构", () => {
  it("Q1 rank = 下标；id/名唯一；词条上限 = rank + 1，下限不高于上限", () => {
    expect(QUALITIES.length).toBe(9);
    expect(isRankOrdered(QUALITIES)).toBe(true);
    const ids = new Set<string>();
    const names = new Set<string>();
    let checked = 0;
    for (const q of QUALITIES) {
      expect(ids.has(q.id), `品质 id 重复：${q.id}`).toBe(false);
      expect(names.has(q.name), `品质名重复：${q.name}`).toBe(false);
      ids.add(q.id);
      names.add(q.name);
      expect(q.affixes[1], `${q.id} 的词条上限应等于 rank+1`).toBe(q.rank + 1);
      expect(q.affixes[0], `${q.id} 的词条下限高于上限`).toBeLessThanOrEqual(q.affixes[1]);
      expect(q.affixes[0]).toBeGreaterThanOrEqual(0);
      expect(q.affixes[1]).toBeLessThanOrEqual(9);
      expect(q.mult, `${q.id} 倍率非正`).toBeGreaterThan(0);
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(9);
  });

  it("Q2 倍率严格上升；基础权重严格下降且等于 constants 的唯一来源", () => {
    expect(QUALITIES.length).toBe(QUALITY_WEIGHTS.length);
    let checked = 0;
    for (let i = 0; i < QUALITIES.length; i += 1) {
      const q = QUALITIES[i]!;
      expect(q.weight, `${q.id} 权重不是 QUALITY_WEIGHTS[${i}]`).toBe(QUALITY_WEIGHTS[i]);
      if (i > 0) {
        expect(q.mult, `${q.id} 倍率未高于前一档`).toBeGreaterThan(QUALITIES[i - 1]!.mult);
        expect(q.weight, `${q.id} 权重未低于前一档`).toBeLessThan(QUALITIES[i - 1]!.weight);
        expect(qualityBaseWeight(q.id), `${q.id} 的基础权重未低于前一档`).toBeLessThan(
          qualityBaseWeight(QUALITIES[i - 1]!.id),
        );
      }
      expect(q.weight).toBeGreaterThan(0);
      expect(qualityBaseWeight(q.id)).toBeGreaterThan(0);
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(9);
  });

  it("Q3 窗口自洽：fromTier ≤ toTier ∈ [1,32]；起点与终点逐档不降；每档至少覆盖一层", () => {
    let checked = 0;
    let prevFrom = 0;
    let prevTo = 0;
    for (const q of QUALITIES) {
      expect(q.fromTier).toBeGreaterThanOrEqual(1);
      expect(q.toTier).toBeLessThanOrEqual(MAX_TIER);
      expect(q.fromTier).toBeLessThanOrEqual(q.toTier!);
      expect(q.fromTier, `${q.id} 的窗口起点低于前一档`).toBeGreaterThanOrEqual(prevFrom);
      expect(q.toTier, `${q.id} 的窗口终点低于前一档`).toBeGreaterThanOrEqual(prevTo);
      expect(q.toTier! - q.fromTier! + 1, `${q.id} 的窗口为空`).toBeGreaterThanOrEqual(1);
      prevFrom = q.fromTier!;
      prevTo = q.toTier!;
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(9);
  });
});

describe("不变量 Q4/Q5:窗口覆盖与掉率", () => {
  it("Q4 1..32 每一层都至少有一档品质在窗口内（32×9 全枚举）", () => {
    let checked = 0;
    for (let tier = 1; tier <= MAX_TIER; tier += 1) {
      const eligible = QUALITIES.filter((q) => tier >= q.fromTier! && tier <= q.toTier!);
      expect(eligible.length, `第 ${tier} 层没有任何品质落在窗口内`).toBeGreaterThanOrEqual(1);
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(MAX_TIER);
  });

  it("Q5 任意品质 × 任意层级的掷骰权重恒为正（288 格）", () => {
    let checked = 0;
    let min = Number.POSITIVE_INFINITY;
    for (const q of QUALITIES) {
      for (let tier = 1; tier <= MAX_TIER; tier += 1) {
        const w = qualityWeightAt(q, tier);
        expect(Number.isFinite(w), `${q.id}@${tier} 权重非有限`).toBe(true);
        expect(w, `${q.id}@${tier} 权重非正（窗口外被清零）`).toBeGreaterThan(0);
        min = Math.min(min, w);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(288);
    expect(min).toBeGreaterThan(0);
  });

  it("Q6 qualityDef 对非法 id 兜底为第一档；合法 id 原样返回", () => {
    const invalid = ["", "nope", "MORTAL", "divine2", "__proto__", "constructor"];
    let checked = 0;
    for (const id of invalid) {
      expect(qualityDef(id as never)).toBe(QUALITIES[0]);
      checked += 1;
    }
    for (const q of QUALITIES) {
      expect(qualityDef(q.id)).toBe(q);
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(15);
  });

  it("Q7 品质系统的概率参数都在开区间内（窗口外衰减不清零）", () => {
    expect(QUALITY_OUT_OF_BAND).toBeGreaterThan(0);
    expect(QUALITY_OUT_OF_BAND).toBeLessThan(1);
    expect(QUALITY_TIER_SHIFT).toBeGreaterThan(1);
    expect(EQUIP_DROP_CHANCE).toBeGreaterThan(0);
    expect(EQUIP_DROP_CHANCE).toBeLessThanOrEqual(1);
    // 窗口外 1 层的权重必须仍小于窗口内 1 层，但不能为 0
    const mortal = QUALITIES[0]!;
    const inBand = qualityWeightAt(mortal, 1);
    const outBand = qualityWeightAt(mortal, mortal.toTier! + 1);
    expect(outBand).toBeLessThan(inBand);
    expect(outBand).toBeGreaterThan(0);
  });
});
