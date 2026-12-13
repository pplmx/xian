/**
 * 形式化验证 · 品质抽样的分布证明（U-1）
 *
 * 上一轮登记了 U-1：`qualityLadderLaws` 只证了「任意档 × 任意层的权重恒正」，
 * 没有证**抽出来的分布等于权重份额** —— 而后者才是玩家看得见的东西（九档品质的
 * 实际掉率）。这一份把 U-1 变成有限域上的**精确证明**，不是统计抽样：
 *
 * ## 方法：逆 CDF 区间测度
 *
 * 引擎的掷骰是 `pickWeighted`（`packages/engine/src/rng.ts:62-79`）：
 * 取 `u ∈ [0,1)`，`roll = u · Σw`，从前往后逐项减 `w_i`，第一个使 `roll < 0` 的项胜出。
 * 于是胜出下标是 `u` 的**单调阶梯函数**。对每一档 i，用二分法在 double 上求出
 * 门槛 `t_i = inf{ u : rank(u) ≥ i }`（精度到一个 ulp），则
 *
 *     P(i) = t_{i+1} − t_i（最后一档为 1 − t_last）
 *
 * 是**精确的区间测度**，不是抽样频率。逐档与 `w_i / Σw` 比对（容差 1e-12，
 * 只吸收门槛二分的 ulp 与权重求和的舍入），就把「分布 = 权重份额」证到了
 * 可判定的精度。实测的 18 万次抽样只是旁证（QS4），不承担证明责任。
 *
 * 覆盖：32 层 × 9 档（QS2）、品质下限过滤后重归一（QS3，5 档 × 32 层）、
 * 气运加权（QS5，32 层 × 9 档）；每一步都断言「确实调到了 rng.weighted」，
 * 防止实现换一条路后本判据自说自话。
 */
import { describe, expect, it } from "vite-plus/test";
import { createRng, pickWeighted, type Rng } from "wanxiang-engine";
import { QUALITIES } from "@/data/qualities";
import { qualityWeightAt } from "@/core/equipGen";
import { ENGINE_WORLD } from "@/core/engineWorld";

const TIERS = Array.from({ length: 32 }, (_, index) => index + 1);
const RANKS = QUALITIES.length;

interface RollOptions {
  luck?: number;
  minQualityRank?: number;
}

/**
 * 在固定 `u` 下跑一次**产品自己的**掷骰，返回品质 rank。
 *
 * 只替身随机源（`rng.weighted` 内仍调库的 `pickWeighted`），并断言这条路径确实被走到：
 * 若实现哪天改成自己写一套逆 CDF，`weightedCalls` 会是 0，本判据当场红，
 * 而不是拿一个与产品无关的本地重算结果假绿。
 */
function rankAt(tier: number, u: number, options: RollOptions = {}): number {
  let weightedCalls = 0;
  const rng = {
    weighted: <T>(items: readonly T[], weightOf: (item: T) => number): T => {
      weightedCalls += 1;
      return pickWeighted(items, weightOf, () => u);
    },
  } as unknown as Rng;
  const quality = ENGINE_WORLD.equipment.rollQuality(tier, rng, { tier, ...options });
  if (weightedCalls !== 1) {
    throw new Error(`rollQuality 未经过 rng.weighted（实际 ${weightedCalls} 次）`);
  }
  return quality.rank;
}

/** `t_i = inf{ u ∈ [0,1] : rank(u) ≥ rank }`，二分到 double 精度 */
function threshold(tier: number, rank: number, options: RollOptions = {}): number {
  // 下限过滤会把低档移出池子，于是 u=0 就可能已经命中 —— 此时门槛精确为 0，
  // 不能拿它当二分下界（否则会收敛到 5e-324 这种「最小正数」上）。
  if (rankAt(tier, 0, options) >= rank) return 0;
  let lo = 0;
  let hi = 1;
  while (true) {
    const mid = lo + (hi - lo) / 2;
    if (mid === lo || mid === hi) break;
    if (rankAt(tier, mid, options) >= rank) hi = mid;
    else lo = mid;
  }
  return hi;
}

/** 逐档的区间测度；返回长度 = 品质档数 */
function measureDistribution(tier: number, options: RollOptions = {}): number[] {
  const thresholds = [0];
  for (let rank = 1; rank < RANKS; rank += 1) {
    thresholds.push(threshold(tier, rank, options));
  }
  for (let index = 1; index < thresholds.length; index += 1) {
    expect(
      thresholds[index]!,
      `第 ${tier} 层的门槛不单调：t${index - 1}=${thresholds[index - 1]} > t${index}=${thresholds[index]}`,
    ).toBeGreaterThanOrEqual(thresholds[index - 1]!);
  }
  const probabilities: number[] = [];
  for (let index = 0; index < thresholds.length; index += 1) {
    const next = index + 1 < thresholds.length ? thresholds[index + 1]! : 1;
    probabilities.push(next - thresholds[index]!);
  }
  return probabilities;
}

/** 与产品掷骰同源的权重份额 */
function expectedShares(
  tier: number,
  options: RollOptions = {},
  pool = QUALITIES.map((quality) => quality.rank),
): Map<number, number> {
  const weights = new Map<number, number>();
  let total = 0;
  for (const rank of pool) {
    const weight = qualityWeightAt(QUALITIES[rank]!, tier, options);
    expect(Number.isFinite(weight), `第 ${tier} 层第 ${rank} 档权重非有限`).toBe(true);
    expect(weight, `第 ${tier} 层第 ${rank} 档权重非正`).toBeGreaterThan(0);
    weights.set(rank, weight);
    total += weight;
  }
  expect(total, `第 ${tier} 层权重总和非正`).toBeGreaterThan(0);
  return new Map([...weights].map(([rank, weight]) => [rank, weight / total]));
}

describe("不变量 QS1/QS2:先验分布 = 权重份额（32 层 × 9 档精确测度）", () => {
  it("QS1 32 层 × 9 档的权重恒正，份额之和为 1", () => {
    let checked = 0;
    for (const tier of TIERS) {
      const shares = expectedShares(tier);
      expect(shares.size).toBe(RANKS);
      const sum = [...shares.values()].reduce((acc, value) => acc + value, 0);
      expect(Math.abs(sum - 1), `第 ${tier} 层份额之和为 ${sum}`).toBeLessThanOrEqual(1e-12);
      checked += RANKS;
    }
    expect(checked).toBeGreaterThanOrEqual(288);
  });

  it("QS2 逐档实测测度 = 权重份额（误差 ≤1e-12），且每档都有正概率", () => {
    let checked = 0;
    let resolved = 0;
    for (const tier of TIERS) {
      const probabilities = measureDistribution(tier);
      const shares = expectedShares(tier);
      for (let rank = 0; rank < RANKS; rank += 1) {
        const measured = probabilities[rank]!;
        const expected = shares.get(rank)!;
        expect(measured, `第 ${tier} 层第 ${rank} 档测度为负`).toBeGreaterThanOrEqual(0);
        expect(
          Math.abs(measured - expected),
          `第 ${tier} 层第 ${rank} 档：实测 ${measured} ≠ 权重份额 ${expected}`,
        ).toBeLessThanOrEqual(1e-12);
        /*
         * 双精度只能分辨约 1e-16 以上的区间。份额比这还小的档（例如第 1 层的
         * 神品 1e-28）在「u 的区间测度」里必然塌成 0 —— 这是**测量分辨率**的边界，
         * 不是抽样与权重不一致。故只对份额 ≥1e-12 的档要求「确实可测到」，
         * 更小的档由权重恒正（QS1）与绝对误差 ≤1e-12 两条共同兜住。
         */
        if (expected >= 1e-12) {
          expect(
            measured,
            `第 ${tier} 层第 ${rank} 档（份额 ${expected}）未测到正概率`,
          ).toBeGreaterThan(0);
          resolved += 1;
        }
        checked += 1;
      }
    }
    expect(resolved, "可分辨的（层,档）组合太少，QS2 未真正被检验").toBeGreaterThanOrEqual(200);
    expect(checked).toBeGreaterThanOrEqual(288);
  });
});

describe("不变量 QS3:品质下限过滤后按池内权重重归一", () => {
  const FLOOR = 4;

  it("QS3 minQualityRank=4：rank<4 的测度为 0，其余档按池内权重分配", () => {
    let checked = 0;
    for (const tier of TIERS) {
      // u=0 时第一档就应当是从下限开始的那一档
      expect(rankAt(tier, 0, { minQualityRank: FLOOR }), `第 ${tier} 层下限未生效`).toBe(FLOOR);
      const pool = QUALITIES.filter((quality) => quality.rank >= FLOOR).map(
        (quality) => quality.rank,
      );
      const shares = expectedShares(tier, { minQualityRank: FLOOR }, pool);
      const probabilities = measureDistribution(tier, { minQualityRank: FLOOR });
      for (let rank = 0; rank < RANKS; rank += 1) {
        const measured = probabilities[rank]!;
        if (rank < FLOOR) {
          expect(measured, `第 ${tier} 层第 ${rank} 档低于下限却仍有概率`).toBe(0);
        } else {
          if (shares.get(rank)! >= 1e-12) expect(measured).toBeGreaterThan(0);
          expect(
            Math.abs(measured - shares.get(rank)!),
            `第 ${tier} 层第 ${rank} 档：实测 ${measured} ≠ 池内份额 ${shares.get(rank)}`,
          ).toBeLessThanOrEqual(1e-12);
        }
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(288);
  });
});

describe("不变量 QS4/QS5:真随机源旁证与气运加权", () => {
  it("QS4 固定种子 6 层 × 30,000 抽：经验频率与权重份额偏差 ≤0.01", () => {
    const SAMPLES = 30_000;
    let checked = 0;
    for (const tier of [1, 5, 10, 20, 30, 32]) {
      const shares = expectedShares(tier);
      const rng = createRng(tier * 7919);
      const counts = Array.from({ length: RANKS }, () => 0);
      for (let draw = 0; draw < SAMPLES; draw += 1) {
        const quality = ENGINE_WORLD.equipment.rollQuality(tier, rng);
        counts[quality.rank]! += 1;
      }
      for (let rank = 0; rank < RANKS; rank += 1) {
        const observed = counts[rank]! / SAMPLES;
        expect(
          Math.abs(observed - shares.get(rank)!),
          `第 ${tier} 层第 ${rank} 档：30,000 抽频率 ${observed} 与份额 ${shares.get(rank)} 偏差过大`,
        ).toBeLessThanOrEqual(0.01);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(54);
  });

  it("QS5 气运加权：分布仍等于 qualityWeightAt(luck=1) 的份额，且高品阶份额上升", () => {
    let checked = 0;
    for (const tier of TIERS) {
      const base = measureDistribution(tier);
      const luck = measureDistribution(tier, { luck: 1 });
      const shares = expectedShares(tier, { luck: 1 });
      for (let rank = 0; rank < RANKS; rank += 1) {
        expect(luck[rank]!).toBeGreaterThanOrEqual(0);
        expect(
          Math.abs(luck[rank]! - shares.get(rank)!),
          `第 ${tier} 层第 ${rank} 档：气运分布 ${luck[rank]} ≠ 权重份额 ${shares.get(rank)}`,
        ).toBeLessThanOrEqual(1e-12);
        if (shares.get(rank)! >= 1e-12) expect(luck[rank]!).toBeGreaterThan(0);
        checked += 1;
      }
      // 方向：luck 只抬 rank ≥3 的权重、压 rank <3 的权重（见 engineWorld 的 luckBoost）
      const highBefore = base.slice(3).reduce((acc, value) => acc + value, 0);
      const highAfter = luck.slice(3).reduce((acc, value) => acc + value, 0);
      expect(highAfter, `第 ${tier} 层气运没有抬高高阶品质份额`).toBeGreaterThan(highBefore);
    }
    expect(checked).toBeGreaterThanOrEqual(288);
  });
});
