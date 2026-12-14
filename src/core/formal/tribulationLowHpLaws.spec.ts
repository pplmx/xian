/**
 * 形式化验证 · 天劫濒危减伤的单调性（F55，有限域全枚举）
 *
 * F55 修的是「濒危减伤按波前水位整击打折」的阶跃：把水位抬过阈值反而吃满伤害，
 * 于是多 2% 护持会把「活下来剩 1.9%」翻成坠劫。修法改成**跨阈值拆分**。
 * `src/core/property/tribulationLowHpResidual.spec.ts` 用固定种子随机样本覆盖；
 * 本文件把定义域取成显式有限网格逐格跑完，并证明真正支撑 F55 的两条代数性质：
 *
 *   TB-1  波后水位映射 `hpLeft - waveDamage(...) + regen` 对 hpLeft 单调不减且斜率 ≤ 1。
 *         这是「多一点气血 / 护持不会更差」的充分条件（归纳见 §5.16）。
 *         定义域：5 劫型 × 9 个境界 × 全部波次 × 2 个天时 × 5 个 lowHpRed（含负值 /
 *         上限）× 37 个 hpLeft 网格点（阈值附近加密）。
 *   TB-2  修复后的伤害对 lowHpRed 单调不增（同级水位），且天劫推演的结果对低血减伤
 *         单调不变坏（判定口径按 B43：先比是否幸存 / 坠劫波次，同波再比 hpLeft）。
 *         定义域：波级 5 劫型 × 21 境界 × 全部波次 × 2 天时 × 9 个水位 × 5 个 lowHpRed；
 *         推演级 5 劫型 × 21 境界 × 3 个构筑画像 × 2 天时 × 5 个 lowHpRed。
 *   TB-3  任何防御侧正增量都不得让结果更凶：以 `stat.guard` 与 `shieldOnStart` 两条
 *         入口验证 F55 的形状（加护持不得把幸存翻成坠劫、不得更早坠劫）。
 *         定义域：5 劫型 × 21 境界 × 3 个构筑画像 × 3 档低血减伤 × 7 档护持 × 2 天时，
 *         以及 F55 的最小反例形状本身。
 *
 * 状态：TB-1 / TB-2 / TB-3 已证（本文件 3 条）。
 * 运行：`bun run test -- src/core/formal`。
 */
import { describe, expect, it } from "vite-plus/test";
import { TRIBULATIONS } from "@/data/tribulations";
import type { TribulationDef } from "@/data/tribulations";
import { NO_RELIEF } from "@/data/linggenAffinity";
import { TRIB_LOW_HP_REDUCTION_CAP, TRIB_LOW_HP_TRIGGER } from "@/data/constants";
import {
  traceTribulation,
  tribLowHpReduction,
  tribulationWaves,
  waveDamage,
} from "@/core/tribulationDecision";
import type { TribulationTrace } from "@/core/tribulationDecision";
import type { StatMods } from "@/types";

const DEFS = TRIBULATIONS;
const MAJORS = [0, 2, 3, 5, 8, 9, 12, 15, 20];
const ALL_MAJORS = Array.from({ length: 21 }, (_, i) => i);
const WEATHERS = [0.9, 1.2];
const LOW_HP = [-0.2, 0, 0.16, 0.3, 0.6];
const REPAIR = 0.02;
const STAT = { resist: 0.05, guard: 0 };
const BASE_MODS: StatMods = { damageReduction: 0.1, tribulationResist: 0.05, shieldOnStart: 0.02 };

/** 三层构筑画像：薄 / 中 / 厚（都带一份低血减伤，由调用方覆盖） */
const PROFILES: StatMods[] = [
  { damageReduction: 0.05, tribulationResist: 0, shieldOnStart: 0 },
  { damageReduction: 0.15, tribulationResist: 0.1, shieldOnStart: 0.02, regenPerRound: 0.01 },
  {
    damageReduction: 0.3,
    tribulationResist: 0.18,
    shieldOnStart: 0.05,
    regenPerRound: 0.02,
    lifesteal: 0.05,
  },
];

/** 全水位网格：-0.3..1.5 每 0.06 一格，另在阈值附近加密（跨阈值那一格是 F55 的关键） */
const HP_GRID = [
  ...new Set([
    ...Array.from({ length: 31 }, (_, i) => Math.round((-0.3 + i * 0.06) * 1e9) / 1e9),
    0.28,
    0.29,
    0.295,
    0.3,
    0.305,
    0.31,
  ]),
].sort((a, b) => a - b);
const MAX_HP_STEP = HP_GRID.reduce(
  (step, hp, i) => (i === 0 ? step : Math.max(step, hp - HP_GRID[i - 1]!)),
  0,
);
const HP_SMALL = [0, 0.1, 0.2, 0.29, 0.3, 0.31, 0.5, 0.8, 1.2];
const GUARDS = [0, 0.001, 0.01, 0.05, 0.1, 0.2, 0.3];

function damageAt(
  def: TribulationDef,
  mods: StatMods,
  major: number,
  wave: number,
  hpLeft: number,
  weather = 1,
): number {
  return waveDamage(def, mods, major, wave, hpLeft, NO_RELIEF, weather, STAT);
}

function traceAt(
  def: TribulationDef,
  mods: StatMods,
  major: number,
  weather = 1,
  guard = 0,
): TribulationTrace {
  return traceTribulation(def, mods, major, NO_RELIEF, weather, { resist: STAT.resist, guard });
}

/**
 * 结果比较口径（B43）：先比「是否幸存 / 坠劫波次」，同波再比终局水位；
 * 跨波次的 minHp 不可比，故不参与。
 */
function notWorse(better: TribulationTrace, worse: TribulationTrace): boolean {
  if (better.survived !== worse.survived) return better.survived;
  if (!better.survived && !worse.survived) {
    if (better.fellAt !== worse.fellAt) return better.fellAt > worse.fellAt;
    return better.hpLeft >= worse.hpLeft - 1e-9;
  }
  return better.hpLeft >= worse.hpLeft - 1e-9;
}

function effectiveLowHpRed(raw: number): number {
  return Math.max(
    0,
    Math.min(TRIB_LOW_HP_REDUCTION_CAP, tribLowHpReduction({ lowHpReduction: raw })),
  );
}

describe("不变量 TB-1：波后水位映射对 hpLeft 单调不减（F55 的代数前提）", () => {
  it("5 劫型 × 9 境界 × 全部波次 × 2 天时 × 5 档减伤 × 36 个水位：伤害落在 [base×(1-r), base]，波后水位斜率 ∈ [0,1]", () => {
    let checked = 0;
    let sawBelow = false;
    let sawCross = false;
    let sawFull = false;
    let sawNoReduction = false;
    let sawClampCap = false;

    for (const def of DEFS) {
      for (const major of MAJORS) {
        const waves = tribulationWaves(major);
        for (let wave = 1; wave <= waves; wave += 1) {
          for (const weather of WEATHERS) {
            const base = damageAt(
              def,
              { ...BASE_MODS, lowHpReduction: 0 },
              major,
              wave,
              0,
              weather,
            );
            expect(Number.isFinite(base)).toBe(true);
            expect(base).toBeGreaterThan(0);

            for (const raw of LOW_HP) {
              const r = effectiveLowHpRed(raw);
              let previousPost = Number.NEGATIVE_INFINITY;
              for (const hpLeft of HP_GRID) {
                const dmg = damageAt(
                  def,
                  { ...BASE_MODS, lowHpReduction: raw },
                  major,
                  wave,
                  hpLeft,
                  weather,
                );
                const above = Math.max(0, hpLeft - TRIB_LOW_HP_TRIGGER);
                const expected =
                  r > 0 ? Math.min(base, above) + Math.max(0, base - above) * (1 - r) : base;
                const valueOk =
                  Number.isFinite(dmg) &&
                  Math.abs(dmg - expected) <= 1e-12 &&
                  dmg >= base * (1 - r) - 1e-12 &&
                  dmg <= base + 1e-12;
                expect(
                  valueOk,
                  `${def.id}@${major} 波 ${wave} weather=${weather} r=${r} hp=${hpLeft}: ` +
                    `伤害 ${dmg} 应落在 [${base * (1 - r)}, ${base}] 且等于拆分式 ${expected}`,
                ).toBe(true);

                const post = hpLeft - dmg;
                if (previousPost > Number.NEGATIVE_INFINITY) {
                  expect(
                    post >= previousPost - 1e-9 && post - previousPost <= MAX_HP_STEP + 1e-9,
                    `${def.id}@${major} 波 ${wave} r=${r}: hp ${hpLeft} 的波后水位 ${post} ` +
                      `违反单调 / 斜率界（前一点 ${previousPost}）`,
                  ).toBe(true);
                }
                previousPost = post;

                if (r > 0 && above === 0 && base > 1e-9) sawBelow = true;
                if (r > 0 && above > 1e-9 && above < base - 1e-9) sawCross = true;
                if (above >= base) sawFull = true;
                if (r === 0) sawNoReduction = true;
                if (Math.abs(r - TRIB_LOW_HP_REDUCTION_CAP) < 1e-15) sawClampCap = true;
                checked += 1;
              }
            }
          }
        }
      }
    }

    const waveTotal = MAJORS.reduce((sum, major) => sum + tribulationWaves(major), 0);
    expect(checked).toBe(
      DEFS.length * waveTotal * WEATHERS.length * LOW_HP.length * HP_GRID.length,
    );
    expect(checked).toBeGreaterThan(130000);
    expect(sawBelow, "定义域没有覆盖到「整击落在阈值以下」的一格").toBe(true);
    expect(sawCross, "定义域没有覆盖到「一击跨阈值」的一格").toBe(true);
    expect(sawFull, "定义域没有覆盖到「整击落在阈值以上」的一格").toBe(true);
    expect(sawNoReduction).toBe(true);
    expect(sawClampCap, "定义域没有覆盖到「超过上限被夹回」的一格").toBe(true);

    // 夹取口径：超过上限的输入与上限逐值相同；负值退化为无减伤
    expect(tribLowHpReduction({ lowHpReduction: 0.9 })).toBe(TRIB_LOW_HP_REDUCTION_CAP);
    expect(tribLowHpReduction({ lowHpReduction: 5 })).toBe(TRIB_LOW_HP_REDUCTION_CAP);
    expect(damageAt(DEFS[0]!, { lowHpReduction: 0.9 }, 5, 2, 0.1)).toBeCloseTo(
      damageAt(DEFS[0]!, { lowHpReduction: TRIB_LOW_HP_REDUCTION_CAP }, 5, 2, 0.1),
      15,
    );
    expect(damageAt(DEFS[0]!, { lowHpReduction: -1 }, 5, 2, 0.1)).toBeCloseTo(
      damageAt(DEFS[0]!, { lowHpReduction: 0 }, 5, 2, 0.1),
      15,
    );
  });
});

describe("不变量 TB-2：低血减伤对 lowHpRed 单调（波级与推演级）", () => {
  it("同级水位：减伤越高伤害越低；推演结果不变坏（B43 口径）", () => {
    let checked = 0;
    let sawWaveDifference = false;
    let sawTraceOutcomeImproved = false;

    for (const def of DEFS) {
      for (const major of ALL_MAJORS) {
        const waves = tribulationWaves(major);
        for (let wave = 1; wave <= waves; wave += 1) {
          for (const weather of [1, 1.2]) {
            for (const hpLeft of HP_SMALL) {
              const damages = LOW_HP.map((raw) =>
                damageAt(def, { ...BASE_MODS, lowHpReduction: raw }, major, wave, hpLeft, weather),
              );
              for (let i = 0; i < damages.length - 1; i += 1) {
                expect(
                  damages[i + 1]!,
                  `${def.id}@${major}/${wave} 提高减伤后伤害反而更大`,
                ).toBeLessThanOrEqual(damages[i]! + 1e-12);
                if (Math.abs(damages[i + 1]! - damages[i]!) > 1e-12) sawWaveDifference = true;
                checked += 1;
              }
            }
          }
        }
      }
    }

    for (const def of DEFS) {
      for (const major of ALL_MAJORS) {
        for (const profile of PROFILES) {
          for (const weather of [1, 1.2]) {
            let previous: TribulationTrace | null = null;
            for (const raw of LOW_HP) {
              const trace = traceAt(def, { ...profile, lowHpReduction: raw }, major, weather);
              if (previous) {
                expect(
                  notWorse(trace, previous),
                  `${def.id}@${major} 提高低血减伤后结果更凶（${JSON.stringify(previous)} → ${JSON.stringify(trace)}）`,
                ).toBe(true);
                if (trace.survived !== previous.survived || trace.fellAt !== previous.fellAt) {
                  sawTraceOutcomeImproved = true;
                }
                checked += 1;
              }
              previous = trace;
            }
          }
        }
      }
    }

    expect(checked).toBeGreaterThan(75000);
    expect(sawWaveDifference, "定义域没有覆盖到减伤改变伤害的一格").toBe(true);
    expect(sawTraceOutcomeImproved, "定义域没有覆盖到减伤改变推演结果的一格").toBe(true);
  });
});

describe("不变量 TB-3：防御侧正增量不得让渡劫结果更凶（F55 的形状）", () => {
  it("7 档护持 × 3 档低血减伤：加护持不得把幸存翻成坠劫、不得更早坠劫；F55 最小反例形状同样成立", () => {
    let checked = 0;
    let sawGuardOutcomeImproved = false;
    let sawGuardSameOutcome = false;

    for (const def of DEFS) {
      for (const major of ALL_MAJORS) {
        for (const profile of PROFILES) {
          for (const lowHp of [0, 0.16, 0.3]) {
            for (const weather of [1, 1.2]) {
              let previous: TribulationTrace | null = null;
              for (const guard of GUARDS) {
                const trace = traceAt(
                  def,
                  { ...profile, lowHpReduction: lowHp },
                  major,
                  weather,
                  guard,
                );
                if (previous) {
                  expect(
                    notWorse(trace, previous),
                    `${def.id}@${major} 加护持后结果更凶（guard ${guard}）`,
                  ).toBe(true);
                  if (trace.survived !== previous.survived || trace.fellAt !== previous.fellAt) {
                    sawGuardOutcomeImproved = true;
                  } else {
                    sawGuardSameOutcome = true;
                  }
                  checked += 1;
                }
                previous = trace;
              }
            }
          }
        }
      }
    }

    // F55 的最小反例形状：雷鸣劫 / 第 2 境 / 抗性 18% + 三维护持 29.05% /
    // 低血减伤 16%；修复前再加 shieldOnStart 0.02 会从「剩 1.9%」变成第 5 波坠劫。
    const thunder = DEFS.find((def) => def.id === "thunder")!;
    const f55Stat = { resist: 0.18, guard: 0.2905 };
    const f55Base = traceTribulation(thunder, { lowHpReduction: 0.16 }, 2, NO_RELIEF, 1, f55Stat);
    const f55Shield = traceTribulation(
      thunder,
      { lowHpReduction: 0.16, shieldOnStart: REPAIR },
      2,
      NO_RELIEF,
      1,
      f55Stat,
    );
    expect(f55Base.survived, "F55 夹具本身已经坠劫 —— 复现前提不成立").toBe(true);
    expect(notWorse(f55Shield, f55Base), "多 2% 护持后结果更凶 —— F55 复发").toBe(true);
    expect(f55Shield.hpLeft).toBeGreaterThanOrEqual(f55Base.hpLeft - 1e-9);

    expect(checked).toBeGreaterThan(11000);
    expect(sawGuardOutcomeImproved, "定义域没有覆盖到护持改变结局的一格").toBe(true);
    expect(sawGuardSameOutcome, "定义域没有覆盖到护持不改变结局的一格").toBe(true);
  });
});
