/**
 * 经济审计 · 法宝祭炼按「品质序」封顶（F62 属性化）
 *
 * ## 历史缺陷（commit 306c6af0 的 F62）
 *
 * `core/economySim.auditEra` 的悟道点出口里有一项「一期练满 N 件法宝」。它的价目
 * 函数 `artifactUpgradeWudaoToMax` 收的是**品质序**（0..8），而调用处把**境界号**
 * 直接传了进去：
 *
 * ```text
 *   artifactWudaoSinkEra = 件数 × artifactUpgradeWudaoToMax(major)
 *   m3..m8  恰为 rank3..rank8 的全价（这一段本来就是对的）
 *   m9 起   拿品质表里不存在的 rank 9..20 计价
 *   m20     报 4745 悟道点/件，而真实可达的神品全价只有 2307（高估 2.06×）
 * ```
 *
 * 修复：品质序按境界推，但钳到品质表最高档
 * `Math.min(ARTIFACT_MAX_QUALITY_RANK, major)`。
 *
 * ## 旧实现为什么红
 *
 * 本属性把审计模型自己的「法宝项」反解出来（用 m0/m1 两个法宝还没开的境界解出
 * 功法进修笔数与固定尾项，不手抄内部常数），再与**真实法宝全价**（`artifactUpCost`
 * 在 0..9 重上逐重实算，再按品质序归组）对账。要求：
 *
 * ```text
 *   0..2 境（法宝未解锁） 法宝项 = 0
 *   3..8 境              每件全价 = 该境界号对应的品质序全价
 *   9..20 境             每件全价 = 神品全价（封顶，不再随境界号外推）
 * ```
 *
 * 旧实现在 9 境起每件全价随境界号继续外推，越过神品全价 —— 第一组 9 境以上的
 * 输入就红，且失败信息直接给「模型价 vs 品质表最高全价」。
 *
 * ## 不变量
 *
 * ```text
 *   ① 法宝项 = 件数 × min(品质表最高序, 境界号) 的真实全价
 *   ② 每件模型价不超过神品全价（值域在品质表内）
 *   ③ 未解锁境界的法宝项恰为 0
 * ```
 */
import { describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { ARTIFACTS, ARTIFACT_MAX_LEVEL, ARTIFACT_SLOT_UNLOCK_MAJOR } from "@/data/artifacts";
import { QUALITIES, qualityDef } from "@/data/qualities";
import { MAX_MAJOR } from "@/data/realms";
import { auditEra } from "@/core/economySim";
import { artifactUpCost } from "@/core/forge";
import { gongfaUpCost } from "@/core/formulas";
import { useInventoryStore } from "@/stores/inventory";
import { assertProperty, pick, shrinkNumbers } from "@/test/propertyHarness";

const RANKS = QUALITIES.map((q) => q.rank);
const MAX_RANK = Math.max(...RANKS);
const UNLOCK = ARTIFACT_SLOT_UNLOCK_MAJOR;

/** 某品质序「一件法宝练满」的悟道点全价 —— 用真实法宝跑 artifactUpCost，不抄公式 */
function fullPriceByRank(): Map<number, number> {
  const inventory = useInventoryStore();
  const out = new Map<number, number>();
  for (const def of ARTIFACTS) {
    const rank = qualityDef(def.quality).rank;
    if (out.has(rank)) continue;
    let sum = 0;
    for (let level = 0; level < ARTIFACT_MAX_LEVEL; level += 1) {
      inventory.artifacts = [{ defId: def.id, level }];
      sum += artifactUpCost(def.id)!.wudao;
    }
    out.set(rank, sum);
  }
  return out;
}

/** 审计的一期总开销（悟道点），由 sinkPerHour × 摊销小时数还原 */
function auditSinkEra(major: number): number {
  const era = auditEra(major);
  const flow = era.flows.find((f) => f.resource === "wudao");
  if (!flow) throw new Error(`夹具失效：m${major} 没有 wudao 读数`);
  // 审计对建筑摊销有 2h 下限；m0/m1 的 eraHours 都短于 2h（下面断言），故反解时
  // 两个境界都落在下限上。下限若改，下面 6/8 的反解会先红 —— 不会静默错。
  return flow.sinkPerHour * Math.max(era.eraHours, 2);
}

/**
 * 反解审计模型里的两项内部常数：
 *
 * ```text
 *   wudaoSinkEra = 功法进修笔数 × gongfaUpCost(2, 3+major) + 固定尾项 + 法宝项
 *   m0/m1 法宝项为 0 → 两式相减得笔数，再代回得尾项
 * ```
 */
function reverseModelConstants(): { gongfaUps: number; fixedPart: number } {
  const g3 = gongfaUpCost(2, 3);
  const g4 = gongfaUpCost(2, 4);
  const gongfaUps = (auditSinkEra(1) - auditSinkEra(0)) / (g4 - g3);
  return { gongfaUps, fixedPart: auditSinkEra(0) - gongfaUps * g3 };
}

/** 审计模型「一期练满几件法宝」：解锁当境 1 件，之后 2 件 */
function artifactUpsOf(major: number): number {
  return major < UNLOCK ? 0 : Math.min(2, major - UNLOCK + 1);
}

interface RankCase {
  major: number;
}

function checkRankCase(
  input: RankCase,
  byRank: Map<number, number>,
  model: { gongfaUps: number; fixedPart: number },
): string | null {
  // 审计的定义域是 0..MAX_MAJOR 的整数境界；shrink 只许在域内取候选
  // （域外会让 auditEra 的引擎境界表越界 —— 那是夹具问题，不是产品反例）。
  if (!Number.isInteger(input.major) || input.major < 0 || input.major > MAX_MAJOR) return null;
  const total = auditSinkEra(input.major);
  const artifactPart =
    total - (model.gongfaUps * gongfaUpCost(2, 3 + input.major) + model.fixedPart);
  const ups = artifactUpsOf(input.major);
  const cappedRank = Math.min(MAX_RANK, input.major);
  const fullPrice = byRank.get(cappedRank);
  if (fullPrice === undefined) return `夹具失效：品质表没有 rank ${cappedRank} 的真实法宝`;

  if (ups === 0) {
    if (Math.abs(artifactPart) > 1e-6) {
      return `m${input.major} 还没解锁法宝位，审计的法宝项却是 ${artifactPart.toFixed(3)}`;
    }
    return null;
  }

  const expected = ups * fullPrice;
  if (Math.abs(artifactPart - expected) > 1e-6) {
    const per = artifactPart / ups;
    const reason =
      input.major > MAX_RANK
        ? `m${input.major} 已越过品质表最高序 rank ${MAX_RANK}，模型每件 ${per.toFixed(0)} ` +
          `而神品全价只有 ${fullPrice}（高估 ${(per / fullPrice).toFixed(2)}×）`
        : `m${input.major} 每件模型价 ${per.toFixed(0)}，期望 rank ${cappedRank} 全价 ${fullPrice}`;
    return `审计模型把境界序号当品质序：${reason} —— 品质表只到 rank ${MAX_RANK}`;
  }

  // ② 值域：每件模型价必须落在品质表里真实存在的一档上
  const realizable = [...byRank.values()].some(
    (price) => Math.abs(artifactPart / ups - price) < 1e-6,
  );
  if (!realizable) {
    return `m${input.major} 每件模型价 ${(artifactPart / ups).toFixed(0)} 不是任何真实品质的全价`;
  }
  return null;
}

/** 收缩：把境界号往小收；顺序固定，最小反例可复现 */
function shrinkRankCase(input: RankCase, stillFails: (c: RankCase) => boolean): RankCase[] {
  return shrinkNumbers(input, ["major"], stillFails);
}

describe("F62 · 审计模型里的法宝祭炼品质序", () => {
  it("任意境界：法宝项 = 件数 × min(品质表最高序, 境界号) 的真实全价", () => {
    setActivePinia(createPinia());
    const byRank = fullPriceByRank();
    if (byRank.size !== MAX_RANK + 1) {
      throw new Error(`夹具失效：品质表 rank 覆盖 ${byRank.size} 档，应为 ${MAX_RANK + 1}`);
    }
    // 反解前提：m0/m1 的两项都落在建筑摊销下限上
    for (const major of [0, 1]) {
      if (auditEra(major).eraHours >= 2) {
        throw new Error(`夹具失效：m${major} 的 eraHours 不再短于摊销下限，反解口径要重核`);
      }
    }
    const model = reverseModelConstants();
    if (Math.abs(model.gongfaUps - 6) > 1e-6 || Math.abs(model.fixedPart - 8) > 1e-6) {
      throw new Error(
        `夹具失效：反解出功法进修 ${model.gongfaUps} 次 / 尾项 ${model.fixedPart}，` +
          `与审计的 6/8 不符 —— 模型口径变了，先核源`,
      );
    }

    let sawAboveMaxRank = false;
    let sawWithinRankTable = false;
    expect(() =>
      assertProperty<RankCase>({
        name: "economySim 法宝审计品质序封顶",
        seed: 0x62e0_1e5,
        runs: 40,
        gen: (rng) => ({
          // 边界（解锁 / 品质表顶 / 顶后一境 / 末境）+ 全域随机
          major: pick(rng, [
            0,
            1,
            2,
            UNLOCK,
            MAX_RANK,
            MAX_RANK + 1,
            MAX_MAJOR,
            Math.floor(rng() * (MAX_MAJOR + 1)),
          ]),
        }),
        check: (input) => {
          if (input.major > MAX_RANK) sawAboveMaxRank = true;
          if (input.major >= UNLOCK && input.major <= MAX_RANK) sawWithinRankTable = true;
          return checkRankCase(input, byRank, model);
        },
        shrink: shrinkRankCase,
      }),
    ).not.toThrow();
    expect(sawAboveMaxRank, "随机输入没走到品质表最高序以上 —— F62 的原始反例").toBe(true);
    expect(sawWithinRankTable, "随机输入没走到 m3..m8 的既有正确段").toBe(true);
  });
});
