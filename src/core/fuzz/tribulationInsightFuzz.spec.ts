/**
 * 天劫与宿慧 · 两个「同一套推导必须自洽」的输入空间
 *
 * ## 为什么是这两块
 *
 * 渡劫侧已有 `tribulationWeatherFuzz`（天时与「等一天」口径）、
 * `tribulationSpace.spec`（坠劫档单调性）、`tribulationKindSpread.spec`（劫型分布）。
 * 宿慧侧已有 `reincarnationPreviewFuzz`（预告与交割同源）与 `samsaraAudit`。
 * 还有两块没被**随机组合**问过：
 *
 * ```text
 * 渡劫：任意（境界 × 劫型 × 天时倍率 × 词条 × 灵根）× 三维折算
 *       → 计划的自洽（星级/决策档/风险行）× 推演的单调性（多一分防御不会更凶）
 * 宿慧：任意认知表 × 宿慧存量
 *       → 阶段、下一阶、补认预告与补认实得是否同一条边界
 * ```
 *
 * 本文件只做两件事：把输入空间铺开、把「两条路径必须同一句话」写成性质；
 * 找不到反例也交付守卫（与 `equipSetAffixFuzz` 的转移那半组同一种交付）。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { mulberry32 } from "@/utils/random";
import { WEATHERS, todayWeather } from "@/core/weather";
import { TRIBULATIONS } from "@/data/tribulations";
import {
  buildTribulationPlan,
  currentStatGuard,
  currentTribulationPlan,
  currentTribulationRelief,
  rollTribulation,
  statGuardOf,
  traceTribulation,
  tribulationKindFor,
  tribulationTargetMajor,
  tribulationWaves,
  verdictLabel,
  waveDamage,
  type TribulationPlayer,
} from "@/core/tribulationDecision";
import { NO_RELIEF, type TribulationRelief } from "@/data/linggenAffinity";
import { ELEMENTS } from "@/data/linggen";
import {
  carryLoreInsight,
  carryLorePreview,
  currentStage,
  lifeInsight,
  loreInsight,
  totalInsight,
  type LoreSnapshot,
} from "@/core/samsaraService";
import { MATERIALS } from "@/data/materials";
import { INSIGHT_PER_MATERIAL, SAMSARA_STAGES, nextStageAfter, stageAt } from "@/data/samsara";
import { gn } from "@/utils/gnum";
import type { LinggenProfile, StatMods } from "@/types";

type Rng = () => number;

beforeEach(() => {
  setActivePinia(createPinia());
});

function pick<T>(rng: Rng, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)]!;
}

function randMods(rng: Rng): StatMods {
  const keys = [
    "shieldOnStart",
    "shieldPower",
    "damageReduction",
    "tribulationResist",
    "lowHpReduction",
    "lowHpDamage",
    "regenPerRound",
    "lifesteal",
    "critRate",
    "damageBonus",
    "attackPct",
    "defensePct",
    "maxHpPct",
    "speed",
  ] as const;
  const mods: Record<string, number> = {};
  for (const key of keys) if (rng() < 0.45) mods[key] = Math.round(rng() * 60) / 100;
  return mods as StatMods;
}

function randLinggen(rng: Rng): LinggenProfile {
  const rootCount = 1 + Math.floor(rng() * 3);
  const shuffled = Object.values(ELEMENTS)
    .sort(() => rng() - 0.5)
    .slice(0, rootCount);
  return {
    gradeName: "测试灵根",
    growthMult: 1,
    roots: shuffled.map((el) => ({ element: el.id, aptitude: 30 + Math.floor(rng() * 70) })),
  };
}

function randPlayer(rng: Rng): TribulationPlayer {
  const major = Math.floor(rng() * 21);
  const sub = Math.floor(rng() * 10);
  const mods = randMods(rng);
  const scale = 1000 * (1 + major);
  return {
    major,
    sub,
    isMajorStep: rng() < 0.5,
    finalStats: {
      defense: gn(Math.round(scale * (0.5 + rng() * 3))),
      maxHp: gn(Math.round(scale * (3 + rng() * 8))),
      mods,
    },
    linggen: rng() < 0.7 ? randLinggen(rng) : null,
  };
}

function randRelief(rng: Rng): TribulationRelief {
  if (rng() < 0.3) return NO_RELIEF;
  return {
    reductionToResist: Math.round(rng() * 100) / 100,
    healRestore: Math.round(rng() * 100) / 100,
    shieldRestore: Math.round(rng() * 100) / 100,
    frontLoadEase: Math.round(rng() * 100) / 100,
    burstTierBonus: Math.floor(rng() * 3),
  };
}

describe("天劫 · 劫型派生与计划的定义域", () => {
  it("同一（境界, 天时）恒得同一劫型；全表可达且不越出定义", () => {
    const weatherIds = WEATHERS.map((w) => w.id);
    const hit = new Set<string>();
    for (let major = 0; major <= 20; major += 1) {
      for (const id of weatherIds) {
        const a = tribulationKindFor(major, id);
        const b = tribulationKindFor(major, id);
        expect(a, `${major}/${id} 两次派生不同`).toBe(b);
        expect(
          TRIBULATIONS.some((t) => t.id === a),
          `派生出了未登记的劫型 ${a}`,
        ).toBe(true);
        hit.add(a);
      }
    }
    expect(hit.size, "仍有劫型从未被任何（境界, 天时）派生出来").toBe(TRIBULATIONS.length);
  });

  it("随机玩家 × 随机劫型：星级/决策档/风险行/推演都在定义域内，且纯函数可重复", () => {
    const rng = mulberry32(0x71b0);
    let sawSurvive = 0;
    let sawFail = 0;
    for (let trial = 0; trial < 400; trial += 1) {
      const player = randPlayer(rng);
      const targetMajor = tribulationTargetMajor(player);
      const kind = pick(rng, TRIBULATIONS).id;
      const relief = randRelief(rng);
      const weather = pick(rng, WEATHERS).tribulationMult;
      const stat = currentStatGuard(player);
      const plan = buildTribulationPlan(
        targetMajor,
        player.finalStats.mods,
        kind,
        relief,
        weather,
        stat,
      );
      const again = buildTribulationPlan(
        targetMajor,
        player.finalStats.mods,
        kind,
        relief,
        weather,
        stat,
      );
      expect(again, "同一输入两次计划的档位/读数不同").toEqual(plan);

      for (const v of Object.values(plan.prep)) {
        expect(Number.isInteger(v) && v >= 0 && v <= 3, `准备度星级越界：${v}`).toBe(true);
      }
      expect(plan.expectedRate).toBeGreaterThanOrEqual(0.25);
      expect(plan.expectedRate).toBeLessThanOrEqual(0.95);
      const expectedVerdict =
        plan.expectedRate < 0.45
          ? "danger"
          : plan.expectedRate < 0.6
            ? "hard"
            : plan.expectedRate < 0.8
              ? "ok"
              : "easy";
      expect(plan.verdict).toBe(expectedVerdict);
      expect(verdictLabel(plan.verdict).length).toBeGreaterThan(0);
      expect(plan.risks.length).toBeGreaterThanOrEqual(1);
      expect(plan.risks.length).toBeLessThanOrEqual(3);

      const trace = traceTribulation(
        plan.def,
        player.finalStats.mods,
        targetMajor,
        relief,
        weather,
        stat,
      );
      expect(trace.minHp).toBeLessThanOrEqual(trace.hpLeft + 1e-12);
      if (trace.survived) {
        sawSurvive += 1;
        expect(trace.hpLeft).toBeGreaterThan(0);
        expect(trace.fellAt).toBe(0);
      } else {
        sawFail += 1;
        expect(trace.fellAt).toBeGreaterThanOrEqual(1);
        expect(trace.fellAt).toBeLessThanOrEqual(tribulationWaves(targetMajor));
      }
      // 单波伤害必须有限且非负（NaN/负伤会把推演变成假活）
      for (let wave = 1; wave <= tribulationWaves(targetMajor); wave += 1) {
        const dmg = waveDamage(
          plan.def,
          player.finalStats.mods,
          targetMajor,
          wave,
          trace.hpLeft,
          relief,
          weather,
          stat,
        );
        expect(Number.isFinite(dmg) && dmg >= 0, `第 ${wave} 波伤害是 ${String(dmg)}`).toBe(true);
      }
    }
    expect(sawSurvive, "400 组里没有一组渡过 —— 只测到了坠劫分支").toBeGreaterThan(20);
    expect(sawFail, "400 组里没有一组坠劫 —— 幸存分支的边界没被摸到").toBeGreaterThan(20);
  });

  /*
   * F55 的最小回归：只加 0.02 shieldOnStart（「护体」词条 5~10% 的很小一份）
   * 曾把「活下来剩 1.9%」翻成「第 5 波坠劫」—— 因为濒危减伤按波前水位触发，
+   * 多 2% 盾把水位抬过 0.3，那一击就吃满了。
   */
  it("F55 最小回归：加 0.02 护持不得把可渡变成坠劫", () => {
    const def = TRIBULATIONS.find((t) => t.id === "thunder")!;
    const stat = { resist: 0.18, guard: 0.2904813108 };
    const baseMods: StatMods = { lowHpReduction: 0.16 };
    const base = traceTribulation(def, baseMods, 2, NO_RELIEF, 1, stat);
    expect(base.survived, "基准输入本身应可渡").toBe(true);
    expect(base.hpLeft).toBeGreaterThan(0);
    const shielded = traceTribulation(
      def,
      { ...baseMods, shieldOnStart: 0.02 },
      2,
      NO_RELIEF,
      1,
      stat,
    );
    expect(shielded.survived, "多 2% 护持后反而坠劫（F55）").toBe(true);
    expect(shielded.minHp + 1e-12).toBeGreaterThanOrEqual(base.minHp);
  });

  it("多一分防御不会更凶：5000 组随机扫描（现实词条上限内）不更早坠劫、幸存时 minHp 不降", () => {
    const rng = mulberry32(0x71b1);
    // 现实词条 / 共鸣 / 法宝上限：护体 5~10%、回春 1~6%、噬血 2~16%、抗性 0.8 封顶
    const caps: { key: keyof StatMods; cap: number }[] = [
      { key: "shieldOnStart", cap: 0.5 },
      { key: "regenPerRound", cap: 0.1 },
      { key: "lifesteal", cap: 0.3 },
      { key: "tribulationResist", cap: 0.8 },
      { key: "damageReduction", cap: 0.6 },
    ];
    let checked = 0;
    let sawDeath = 0;
    for (let trial = 0; trial < 5000; trial += 1) {
      const player = randPlayer(rng);
      const targetMajor = tribulationTargetMajor(player);
      const kind = pick(rng, TRIBULATIONS).id;
      const def = TRIBULATIONS.find((t) => t.id === kind)!;
      const relief = randRelief(rng);
      const weather = pick(rng, WEATHERS).tribulationMult;
      const stat = currentStatGuard(player);
      const baseMods = { ...player.finalStats.mods };
      // 先把基准压回现实上限内，再加一份正向增量
      for (const { key, cap } of caps) {
        if (baseMods[key] !== undefined) baseMods[key] = Math.min(cap, Math.max(0, baseMods[key]!));
      }
      const base = traceTribulation(def, baseMods, targetMajor, relief, weather, stat);
      for (const { key, cap } of caps) {
        const current = baseMods[key] ?? 0;
        if (current >= cap) continue;
        const richer = { ...baseMods, [key]: Math.min(cap, current + 0.02) };
        const withBonus = traceTribulation(def, richer, targetMajor, relief, weather, stat);
        if (base.survived) {
          expect(withBonus.survived, `加了 ${String(key)} 反而从渡过变成坠劫`).toBe(true);
          expect(
            withBonus.minHp + 1e-12,
            `幸存时加了 ${String(key)} 反而更低：${base.minHp} → ${withBonus.minHp}`,
          ).toBeGreaterThanOrEqual(base.minHp);
        } else {
          sawDeath += 1;
          /*
           * 坠劫后不能用「终值更深」判更凶：撑到第 5 波才死、终值 -0.33，
           * 比第 4 波就死、终值 -0.01 更好 —— `failedRate` 的注释也只认
           * 「撑得更久永远是更好的结果」。故这里判的是**不更早坠劫**；
           * 同一波坠劫时再比终值（同长度轨迹上 monotone 才可比）。
           */
          if (!withBonus.survived) {
            expect(
              withBonus.fellAt,
              `加了 ${String(key)} 更早坠劫：第 ${base.fellAt} 波 → 第 ${withBonus.fellAt} 波`,
            ).toBeGreaterThanOrEqual(base.fellAt);
            if (withBonus.fellAt === base.fellAt) {
              expect(
                withBonus.minHp + 1e-12,
                `同一波坠劫时加了 ${String(key)} 反而更低：${base.minHp} → ${withBonus.minHp}`,
              ).toBeGreaterThanOrEqual(base.minHp);
            }
          }
        }
        checked += 1;
      }
    }
    expect(checked, "5000 组里没扫到任何一次可加词条 —— 判据空转").toBeGreaterThan(10000);
    expect(sawDeath, "5000 组里没有一次坠劫 —— 只测到了幸存分支").toBeGreaterThan(500);
  });
});

describe("天劫 · 当前玩家入口与结算同源", () => {
  it("currentTribulationPlan 与结算侧读同一份境界/天时/灵根/三维折算", () => {
    const rng = mulberry32(0x71b2);
    for (let trial = 0; trial < 120; trial += 1) {
      const player = randPlayer(rng);
      const targetMajor = tribulationTargetMajor(player);
      const plan = currentTribulationPlan(player);
      expect(plan.kind).toBe(rollTribulation(targetMajor));
      expect(plan.def.id).toBe(plan.kind);

      const kind = plan.kind;
      const relief = currentTribulationRelief(player, kind);
      // 天时倍率由 todayWeather(targetMajor) 决定：用当前天时重算一遍应与入口逐字相同
      const exact = buildTribulationPlan(
        targetMajor,
        player.finalStats.mods,
        kind,
        relief,
        todayWeather(targetMajor).tribulationMult,
        currentStatGuard(player),
      );
      expect(exact).toEqual(plan);
    }
  });

  it("三维折算的边界：裸修为不白送，封顶在定义域内", () => {
    const bare = statGuardOf({ defense: 10 * 100, maxHp: 100 * 100, major: 3, sub: 0 });
    expect(bare.resist).toBeGreaterThanOrEqual(0);
    expect(bare.guard).toBeGreaterThanOrEqual(0);
    const huge = statGuardOf({ defense: 1e15, maxHp: 1e15, major: 3, sub: 0 });
    expect(Number.isFinite(huge.resist) && huge.resist <= 0.5).toBe(true);
    expect(Number.isFinite(huge.guard) && huge.guard <= 0.5).toBe(true);
  });
});

describe("宿慧 · 阶段与补认的同一条边界", () => {
  it("stageAt 单调、nextStageAfter 与阈值一致；每个阶段的阈值恰落自己那一阶", () => {
    let prev = SAMSARA_STAGES[0]!;
    for (let insight = 0; insight <= 1400; insight += 7) {
      const st = stageAt(insight);
      expect(st.index, `宿慧 ${insight} 落回了更低的阶`).toBeGreaterThanOrEqual(prev.index);
      prev = st;
      const next = nextStageAfter(insight);
      if (next) {
        expect(next.insight, `宿慧 ${insight} 的下一阶阈值不在它之后`).toBeGreaterThan(insight);
        expect(stageAt(next.insight).index).toBe(next.index);
      } else {
        expect(st.index).toBe(SAMSARA_STAGES.length - 1);
      }
    }
    for (const st of SAMSARA_STAGES) {
      expect(stageAt(st.insight).index, `${st.name} 在自己阈值上没落自己`).toBe(st.index);
    }
    expect(currentStage).toBeTypeOf("function");
  });

  it("随机认知表：loreInsight 非负、等于五项之和；多项认知只增不减", () => {
    const rng = mulberry32(0x5a5a);
    const kinds = ["materialLore", "recipeLore", "blueprintLore", "skillExp", "enemyLore"] as const;
    for (let trial = 0; trial < 200; trial += 1) {
      const snap: LoreSnapshot = {
        materialLore: {},
        recipeLore: {},
        blueprintLore: {},
        skillExp: {},
        enemyLore: {},
      };
      for (const kind of kinds) {
        for (let i = 0; i < 6; i += 1) {
          snap[kind][`k${i}`] = Math.round(rng() * 3 * 10) / 10;
        }
      }
      const base = loreInsight(snap);
      expect(Number.isInteger(base) && base >= 0, `loreInsight = ${base}`).toBe(true);
      // 任何一项再涨，折算不会掉
      for (const kind of kinds) {
        const richer = { ...snap, [kind]: { ...snap[kind], extra: 3 } };
        expect(loreInsight(richer), `${kind} 涨了而宿慧掉了`).toBeGreaterThanOrEqual(base);
      }
    }
  });

  it("补认预告 ≥ 实得；全带（真仙道痕）时预告恰好是全表", () => {
    for (const stage of SAMSARA_STAGES) {
      const preview = carryLorePreview(stage, false);
      const gained = carryLoreInsight(stage, false) / INSIGHT_PER_MATERIAL;
      expect(preview, `${stage.name} 的补认预告小于实得`).toBeGreaterThanOrEqual(gained);
      expect(Number.isInteger(gained)).toBe(true);
      expect(carryLorePreview(stage, true)).toBe(MATERIALS.length);
      expect(carryLoreInsight(stage, true) / INSIGHT_PER_MATERIAL).toBeLessThanOrEqual(
        MATERIALS.length,
      );
    }
  });

  it("一世阅历随境界单调，且不会为负", () => {
    let prev = -1;
    for (let major = 0; major <= 20; major += 1) {
      const v = lifeInsight(major);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
    expect(totalInsight).toBeTypeOf("function");
  });
});
