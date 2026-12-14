/**
 * 天时 × 渡劫 × 宿慧 · 三条「同一件事只能有一种读法」的随机输入空间（fuzz27）
 *
 * ## 与既有判据的分工（先读，避免重复）
 *
 * ```text
 * core/weather.spec              同日确定、池子可达、mods 进 finalStats、文案与 mods 同源
 * core/engineCycleParity.spec    首页「今日 / 明日」与引擎 cycle 的逐日一致（一个起点、一个池）
 * core/weatherPoolCoverage.spec  配错要抛、业务兜底留「清和」
 * fuzz/tribulationWeatherFuzz    破境卡「等一天」按目标界取天时（F16）
 * fuzz/tribulationInsightFuzz    随机玩家 × 劫型 × 天时倍率 × 灵根的计划自洽与单调
 * core/property/reincarnationPreviewResidual.spec
 *                                预告 / 交割的宿慧、补认、功法层数与坏 vow
 * ```
 *
 * 它们没有问过这三件事：
 *
 * ```text
 *   ① 天时是一条「日」的函数：从第 d 天起一次看 k 天，与一天一天走到那几天，
 *      是否逐日同一条？跨日边界（86399 → 0）与四个界域的池都算。
 *   ② 劫型派生在**全部天时池**（人间 9 条 + 三界外 9 条）上是否仍有定义、
 *      是否仍能覆盖全部劫型？既有分布判据只对 WEATHERS 做过。
 *   ③ 宿慧补认的「预告份数」与 `carryLore` 真写进认知的现量，是否在任意
 *      （认知表 × 阶段）上都对得上？既有判据只固定过几组。
 * ```
 *
 * ## 输入空间
 *
 * ```text
 *   天时：major 0..20 × 游戏日 {0,1,2,3,7,30,200} × 日内偏移 {0,1,43200,86399}
 *   劫型：major 0..20 × 全部 18 条天时 id
 *   宿慧：阶段 0..4 × 灵材认知 {0, 0.5, 1, 2, 3} 的随机表（含已通晓 / 半懂）
 * ```
 *
 * ## 结论
 *
 * 未发现可达的真缺陷。B80 / B81 两条边界已在本轮按同一口径收紧，判据随之改成
 * **修复后的契约断言**：
 *
 * - **B80（已修）**：非有限宿慧（NaN / ±Infinity）先折成第 0 阶，两个阶段函数因此
 *   同一套保守口径 —— `stageAt` 落第 0 阶、`nextStageAfter` 给第 1 阶。此前
 *   `nextStageAfter(NaN)` 返回 null（按「已至顶阶」读），把非法值读成最高权限。
 *   非有限宿慧在整档修形后本来不可达（`player.reincarnation.insight` 与 lore 各表
 *   都会被修成有限数），这条守的是纯函数自身的契约。
 * - **B81（已修）**：`tribulationTargetMajor` 把目标境夹回 `MAX_MAJOR`；末境大关因此
 *   退化为「打本境的劫」，不再按不存在的下一境取天时池与波次。产品侧破境卡与渡劫
 *   面板仍在 `atMaxRealm` 处拦下，「还有没有下一境」不由 core 判断。
 *
 * 另有三条是本轮的守卫：天时逐日走查、劫型全池覆盖、补认预告 = 实得现量。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { mulberry32 } from "@/utils/random";
import { gn } from "@/utils/gnum";
import { MAX_MAJOR } from "@/data/realms";
import { SUB_LEVELS } from "@/data/constants";
import { MATERIALS } from "@/data/materials";
import { SAMSARA_STAGES, INSIGHT_PER_MATERIAL, nextStageAfter, stageAt } from "@/data/samsara";
import { TRIBULATIONS } from "@/data/tribulations";
import {
  currentTribulationPlan,
  rollTribulation,
  tribulationKindFor,
  tribulationTargetMajor,
  tribulationWaves,
  type TribulationPlayer,
} from "@/core/tribulationDecision";
import {
  todayWeather,
  upcomingWeather,
  weatherDef,
  weatherRemainingSec,
  WEATHERS,
  WORLD_WEATHERS,
  type WeatherId,
} from "@/core/weather";
import {
  carryLore,
  carryLoreInsight,
  carryLorePreview,
  currentStage,
  loreInsight,
  totalInsight,
  type LoreSnapshot,
} from "@/core/samsaraService";
import { useGameStore } from "@/stores/game";
import { useLoreStore } from "@/stores/lore";
import { usePlayerStore } from "@/stores/player";
import { useUiStore } from "@/stores/ui";
import type { StatMods } from "@/types";

type Rng = () => number;
const DAY = 86400;

const ALL_WEATHER_IDS: WeatherId[] = [
  ...WEATHERS.map((w) => w.id),
  ...Object.values(WORLD_WEATHERS)
    .flat()
    .map((w) => w.id),
];

function pick<T>(rng: Rng, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)]!;
}

function emptySnapshot(): LoreSnapshot {
  return { materialLore: {}, recipeLore: {}, blueprintLore: {}, skillExp: {}, enemyLore: {} };
}

beforeEach(() => {
  resetPinia();
  useUiStore();
});

describe("天时 · 一次看 k 天 = 一天一天走 k 天", () => {
  it("21 个境界 × 7 个起点 × 4 个日内偏移：预告逐日等于真到那天；同日不换；倒计时归零", () => {
    const game = useGameStore();
    let checked = 0;
    const drift: string[] = [];
    for (let major = 0; major <= MAX_MAJOR; major += 1) {
      for (const day of [0, 1, 2, 3, 7, 30, 200]) {
        for (const offset of [0, 1, 43200, 86399]) {
          game.totalPlaySec = day * DAY + offset;
          const today = todayWeather(major);
          const ahead = upcomingWeather(5, major);
          if (ahead.length !== 5)
            drift.push(`m${major} d${day}+${offset}: 预告只有 ${ahead.length} 天`);
          if (ahead[0]?.id !== today.id) {
            drift.push(
              `m${major} d${day}+${offset}: 预告第一天 ${ahead[0]?.id} ≠ 今日 ${today.id}`,
            );
          }
          // 同一天内（哪怕到 23:59:59）天时不许换
          game.totalPlaySec = day * DAY + 1;
          const early = todayWeather(major).id;
          game.totalPlaySec = day * DAY + DAY - 1;
          const late = todayWeather(major).id;
          if (early !== late) drift.push(`m${major} d${day}: 同一天 ${early} → ${late}`);
          // 剩余秒 = 下一个日界
          game.totalPlaySec = day * DAY + offset;
          if (Math.abs(weatherRemainingSec() - (DAY - offset)) > 1e-9) {
            drift.push(`m${major} d${day}+${offset}: 剩余 ${weatherRemainingSec()}`);
          }
          // 预告第 k 天 = 把时钟拨到第 k 天后的今日
          for (let k = 0; k < ahead.length; k += 1) {
            game.totalPlaySec = (day + k) * DAY + offset;
            const actual = todayWeather(major);
            if (actual.id !== ahead[k]!.id) {
              drift.push(
                `m${major} d${day}+${offset} 第 ${k} 天：预告 ${ahead[k]!.id} ≠ ${actual.id}`,
              );
            }
            checked += 1;
          }
        }
      }
    }
    expect(checked, "一条都没比 —— 判据在空表上跑").toBeGreaterThan(2000);
    expect(drift, "天时预告与逐日走查分叉").toEqual([]);

    // 每条天时定义都能被认回来（池子与 BY_ID 同一份数据）
    for (const id of ALL_WEATHER_IDS) {
      const def = weatherDef(id);
      expect(def, `天时 ${id} 没有定义`).toBeDefined();
      expect(Number.isFinite(def!.tribulationMult) && def!.tribulationMult > 0).toBe(true);
    }
  });
});

describe("渡劫 · 劫型在全部天时池上都有定义且覆盖全表", () => {
  it("18 条天时 × 21 境：派生确定、落在已登记劫型内、五种劫型全可达", () => {
    const seen = new Set<string>();
    for (let major = 0; major <= MAX_MAJOR; major += 1) {
      for (const id of ALL_WEATHER_IDS) {
        const a = tribulationKindFor(major, id);
        const b = tribulationKindFor(major, id);
        expect(a, `m${major}/${id} 两次派生不同`).toBe(b);
        expect(
          TRIBULATIONS.some((t) => t.id === a),
          `m${major}/${id} 派生出未登记的劫型 ${a}`,
        ).toBe(true);
        seen.add(a);
      }
    }
    expect(seen.size, "仍有劫型从未被任何（境界, 天时）派生出来").toBe(TRIBULATIONS.length);
  });

  it("rollTribulation 与「今日天时 + 目标境」的纯派生同源；末境目标境见 B81", () => {
    const game = useGameStore();
    for (let day = 0; day < 7; day += 1) {
      game.totalPlaySec = day * DAY + 123;
      for (let major = 0; major <= MAX_MAJOR; major += 1) {
        expect(rollTribulation(major), `m${major} d${day} 两条派生口径不同`).toBe(
          tribulationKindFor(major, todayWeather(major).id),
        );
      }
    }

    // B81（已修）：末境 + 小境满时目标境夹在本境，不再越出境界表。
    const atTop: TribulationPlayer = {
      major: MAX_MAJOR,
      sub: SUB_LEVELS - 1,
      isMajorStep: true,
      finalStats: { defense: gn(1e6), maxHp: gn(1e7), mods: {} as StatMods },
      linggen: null,
    };
    expect(tribulationTargetMajor(atTop), "末境目标境越出了境界表").toBe(MAX_MAJOR);
    let plan: ReturnType<typeof currentTribulationPlan> | null = null;
    expect(() => {
      plan = currentTribulationPlan(atTop);
    }, "末境算计划抛错了").not.toThrow();
    // 夹在目标境这一处：计划按本境派生劫型（修复前按 MAX_MAJOR + 1）
    expect(plan!.kind, "计划仍按表外境界派生劫型").toBe(rollTribulation(MAX_MAJOR));
    expect(plan!.def.id).toBe(plan!.kind);
    expect(tribulationWaves(MAX_MAJOR + 1)).toBe(tribulationWaves(MAX_MAJOR));
  });
});

describe("宿慧 · 补认预告与实得现量、阶段与阈值的同一条边界", () => {
  it("任意认知表 × 任意阶段：carryLore 真写进去的现量 = carryLoreInsight 预告", () => {
    const rng = mulberry32(0x7a17);
    const lore = useLoreStore();
    let checked = 0;
    let sawRecognized = 0;
    for (let trial = 0; trial < 120; trial += 1) {
      const stage = pick(rng, SAMSARA_STAGES);
      const all = rng() < 0.25;
      const known: Record<string, number> = {};
      for (const m of MATERIALS) {
        if (rng() < 0.55) continue;
        known[m.id] = pick(rng, [0, 0.5, 1, 2, 3]);
      }
      lore.materialLore = known;
      const knownAlready = MATERIALS.filter((m) => (known[m.id] ?? 0) >= 1).length;
      const before = loreInsight({ ...emptySnapshot(), materialLore: { ...known } });
      const predicted = carryLoreInsight(stage, all) / INSIGHT_PER_MATERIAL;
      const preview = carryLorePreview(stage, all);
      const recognized = carryLore(stage, all);
      const after = loreInsight({ ...emptySnapshot(), materialLore: { ...lore.materialLore } });
      // carryLore 返回的是「本次真补进认知层的味数」；预告 = 已认得 + 本次新补
      expect(recognized, `实补味数 ${stage.index}/${all}`).toBeGreaterThanOrEqual(0);
      expect(Number.isInteger(predicted), `stage=${stage.index}: 预告不是整味`).toBe(true);
      expect(
        predicted,
        `stage=${stage.index} all=${all}: 预告 ${predicted} 味，实补 ${recognized} 味`,
      ).toBe(recognized);
      expect(
        preview,
        `stage=${stage.index} all=${all}: 预告总数 ${preview} ≠ 已认得 ${knownAlready} + 新补 ${recognized}`,
      ).toBe(knownAlready + recognized);
      expect(
        after - before,
        `stage=${stage.index} all=${all}: 现量宿慧 ${before} → ${after}，预告份数 ${predicted}`,
      ).toBe(recognized * INSIGHT_PER_MATERIAL);
      if (recognized > 0) sawRecognized += 1;
      checked += 1;
    }
    expect(checked).toBe(120);
    expect(sawRecognized, "120 组里没有一组真补进了认知 —— 判据在空表上跑").toBeGreaterThan(20);
  });

  it("阶段阈值：下一阶的阈值恰落自己那一阶；非有限宿慧是 B80 的边界", () => {
    for (const st of SAMSARA_STAGES) {
      expect(stageAt(st.insight).index, `${st.name} 在自己阈值上没落自己`).toBe(st.index);
      if (st.index > 0) {
        expect(
          stageAt(st.insight - 1).index,
          `${st.name} 的阈值前一格已经是它自己（阈值不严格）`,
        ).toBeLessThan(st.index);
      }
    }
    for (let insight = 0; insight <= 1400; insight += 11) {
      const next = nextStageAfter(insight);
      if (next) {
        expect(next.insight, "下一阶阈值不在它之后").toBeGreaterThan(insight);
        expect(stageAt(next.insight).index, "下一阶阈值落不进下一阶").toBe(next.index);
      } else {
        expect(stageAt(insight).index, "没有下一阶却还没到顶阶").toBe(SAMSARA_STAGES.length - 1);
      }
    }

    // B80（已修）：非有限宿慧先折成第 0 阶 —— 两个阶段函数同一套保守口径。
    // `player.reincarnation.insight` 被 insightOnSave 修成有限数，lore 五个表也被
    // clampMap 修形，正常存档 / 导入坏档都到不了这里；守的是纯函数的契约。
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(stageAt(bad).index, `${bad} 没落回第 0 阶`).toBe(0);
      expect(nextStageAfter(bad)?.index, `${bad} 的下一阶不是第 1 阶`).toBe(1);
    }
  });
});

describe("宿慧 · totalInsight 只加两份账，不重不漏", () => {
  it("存量 + 现量 = 当前总宿慧；阶段由同一个总数派生", () => {
    resetPinia();
    useUiStore();
    const player = usePlayerStore();
    player.initCharacter("探针", { roots: [] } as never);
    const rng = mulberry32(0x5a5b);
    const lore = useLoreStore();
    for (let trial = 0; trial < 60; trial += 1) {
      player.reincarnation.insight = Math.floor(rng() * 1200);
      const materialLore: Record<string, number> = {};
      for (const m of MATERIALS) {
        const v = pick(rng, [0, 1, 2, 3]);
        if (v > 0) materialLore[m.id] = v;
      }
      lore.materialLore = materialLore;
      const storeSnapshot: LoreSnapshot = {
        materialLore: { ...lore.materialLore },
        recipeLore: { ...lore.recipeLore },
        blueprintLore: { ...lore.blueprintLore },
        skillExp: { ...lore.skillExp },
        enemyLore: { ...lore.enemyLore },
      };
      // 本文件只核「总额 = 存量 + 现量」；现量的五项各自口径由 samsara.spec 守。
      expect(totalInsight(), "totalInsight ≠ 存量 + 认知折算").toBe(
        player.reincarnation.insight + loreInsight(storeSnapshot),
      );
      expect(currentStage().index, "阶段没有从同一个总数推导").toBe(stageAt(totalInsight()).index);
    }
  });
});
