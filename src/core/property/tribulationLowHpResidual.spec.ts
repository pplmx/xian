/**
 * 天劫 · 濒危减伤必须对波前水位与减伤档单调（F55 属性化）
 *
 * ## 为什么把固定样例改写成属性
 *
 * 反例搜猎（`src/core/fuzz/tribulationInsightFuzz.spec.ts`）用「雷鸣劫 × 5 波 ×
 * lowHpReduction 0.16 × shieldOnStart 0/0.02」这一组手挑输入钉过「加 2% 护持
 * 反而坠劫」。本文件把输入摊开：任意劫型 × 境界 × 波次 × 波前水位 × 减伤档 ×
 * 天时 × 三维折算，断言修形后的**跨阈值拆分**在整段定义域上单调、且护持只减伤。
 *
 * ## 旧实现为什么红
 *
 * 旧代码只有一行：
 *
 * ```text
 * if (hpLeft < TRIB_LOW_HP_TRIGGER) dmg *= 1 - lowHpRed;
 * ```
 *
 * 它是**按波前水位整击打折**的阶跃函数：水位刚好在 0.3 以下时整击 ×(1-red)，
 * 一过 0.3 就整击全吃。于是「加一点点护持/回血把水位抬过阈值」会让这一击更凶，
 * 甚至把可渡翻成坠劫（F55 的最小反例）。本属性的随机输入大量落在阈值附近
 * （生成器显式包含 0.3 / 0.3001 / 0.31 等点），旧实现在「跨阈值」一支上返回满伤害，
 * 而拆分口径应返回 `阈上全吃 + 阈下打折`，当场不符。
 *
 * ## 口径
 *
 * 拆分：阈值以上的那一段伤害全吃，阈值以下的那一段才乘 `1 - lowHpRed`。
 * 三条性质一起核：
 *
 * ```text
 *   ① 与拆分公式逐值一致（含 lowHpRed = 0 的退化为原值）；
 *   ② 对波前水位单调不减（多一分气血不会吃更多伤害）；
 *   ③ 对 lowHpRed 单调不增，且护持后的伤害不超过无护持的伤害。
 * ```
 */
import { describe, expect, it } from "vite-plus/test";
import { TRIBULATIONS } from "@/data/tribulations";
import { TRIB_LOW_HP_TRIGGER } from "@/data/constants";
import { NO_RELIEF } from "@/data/linggenAffinity";
import { tribulationWaves, waveDamage } from "@/core/tribulationDecision";
import { assertProperty, float, int, pick } from "@/test/propertyHarness";
import type { StatMods } from "@/types";

interface WaveCase {
  defIndex: number;
  major: number;
  wave: number;
  hp: number;
  lowHpRed: number;
  reduction: number;
  resist: number;
  weather: number;
  statResist: number;
  statGuard: number;
}

const EPS = 1e-12;
const NEAR_THRESHOLD = [0, 0.05, 0.25, 0.299, TRIB_LOW_HP_TRIGGER, 0.3001, 0.31, 0.35, 0.4, 0.6];

function modsOf(c: WaveCase, lowHpRed = c.lowHpRed): StatMods {
  return {
    lowHpReduction: lowHpRed,
    damageReduction: c.reduction,
    tribulationResist: c.resist,
  };
}

function damageAt(c: WaveCase, hp: number, lowHpRed = c.lowHpRed): number {
  const def = TRIBULATIONS[c.defIndex]!;
  return waveDamage(def, modsOf(c, lowHpRed), c.major, c.wave, hp, NO_RELIEF, c.weather, {
    resist: c.statResist,
    guard: c.statGuard,
  });
}

describe("天劫 · 濒危减伤的跨阈值拆分", () => {
  it("任意劫型/境界/波次/水位：拆分公式、水位单调、减伤单调三条同时成立（旧实现：过阈值吃满）", () => {
    let sawCrossThreshold = false;
    let sawFullyBelow = false;
    let sawReduced = false;
    let sawNoLowHpRed = false;

    expect(() =>
      assertProperty<WaveCase>({
        name: "waveDamage 濒危减伤跨阈值拆分",
        seed: 0x55d0_5b9,
        runs: 72,
        gen: (rng) => {
          const defIndex = int(rng, 0, TRIBULATIONS.length - 1);
          const major = int(rng, 0, 20);
          const wave = int(rng, 1, tribulationWaves(major));
          const hp = rng() < 0.55 ? pick(rng, NEAR_THRESHOLD) : float(rng, -0.3, 1.4);
          return {
            defIndex,
            major,
            wave,
            hp,
            lowHpRed: rng() < 0.28 ? 0 : float(rng, 0.05, 0.6),
            reduction: rng() < 0.3 ? 0 : float(rng, 0, 0.5),
            resist: rng() < 0.3 ? 0 : float(rng, 0, 0.6),
            weather: pick(rng, [1, 1, 0.9, 1.1, 1.2] as const),
            statResist: float(rng, 0, 0.4),
            statGuard: float(rng, 0, 0.3),
          };
        },
        check: (c) => {
          const base = damageAt(c, c.hp, 0);
          const got = damageAt(c, c.hp);
          const above = Math.max(0, c.hp - TRIB_LOW_HP_TRIGGER);
          const expected = Math.min(base, above) + Math.max(0, base - above) * (1 - c.lowHpRed);

          if (!Number.isFinite(got)) {
            return `waveDamage 返回非有限值 ${got}（hp=${c.hp}, lowHpRed=${c.lowHpRed}）`;
          }
          if (Math.abs(got - expected) > EPS) {
            return (
              `hp=${c.hp}、lowHpRed=${c.lowHpRed}：伤害应为 ${expected}（阈上 ${Math.min(base, above)} + ` +
              `阈下 ${Math.max(0, base - above)}×(1-${c.lowHpRed})），实际 ${got}`
            );
          }
          if (got > base + EPS) {
            return `护持把伤害算大了：无减伤 ${base} → 有减伤 ${got}`;
          }

          // 严格低于阈值时旧口径也是整击 ×(1-red) —— 这一支两边相同（阈值上那一击不同）
          if (c.lowHpRed > 0 && c.hp < TRIB_LOW_HP_TRIGGER && base > 0) {
            sawFullyBelow = true;
            if (Math.abs(got - base * (1 - c.lowHpRed)) > EPS) {
              return `整击落在阈值以下时与旧口径不再逐值相同：${got} vs ${base * (1 - c.lowHpRed)}`;
            }
          }
          if (c.lowHpRed === 0) sawNoLowHpRed = true;
          if (above > 0 && above < base && c.lowHpRed > 0) sawCrossThreshold = true;
          if (got < base - EPS) sawReduced = true;

          // 水位单调：同一击、同一减伤档，波前水位高一点不许吃更多伤害
          const lower = damageAt(c, c.hp - 0.05);
          const higher = damageAt(c, c.hp + 0.05);
          if (higher < lower - EPS) {
            return `波前水位从 ${c.hp - 0.05} 抬到 ${c.hp + 0.05} 反而更疼：${lower} → ${higher}`;
          }

          // 减伤单调：lowHpRed 更高只许更少伤害
          if (c.lowHpRed > 0) {
            const richerRed = Math.min(0.6, c.lowHpRed + 0.1);
            const richer = damageAt(c, c.hp, richerRed);
            if (richer > got + EPS) {
              return `lowHpRed 从 ${c.lowHpRed} 抬到 ${richerRed} 反而更疼：${got} → ${richer}`;
            }
          }
          return null;
        },
        shrink: (c, stillFails) => {
          const out: WaveCase[] = [];
          const simplified: WaveCase = {
            ...c,
            defIndex: 0,
            major: 0,
            wave: 1,
            hp: TRIB_LOW_HP_TRIGGER,
            lowHpRed: 0.6,
            reduction: 0,
            resist: 0,
            weather: 1,
            statResist: 0,
            statGuard: 0,
          };
          if (stillFails(simplified)) out.push(simplified);
          return out;
        },
      }),
    ).not.toThrow();

    expect(sawCrossThreshold, "随机输入没有一次跨阈值 —— 旧实现的红点没被走到").toBe(true);
    expect(sawFullyBelow, "随机输入没有一次整击落在阈值以下 —— 与旧口径相同的分支空转").toBe(true);
    expect(sawReduced, "随机输入没有一次真的减伤 —— 判据空转").toBe(true);
    expect(sawNoLowHpRed, "随机输入没有一次 lowHpRed=0 —— 无护持的退化分支空转").toBe(true);
  });
});
