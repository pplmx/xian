/**
 * 形式化验证 · 第十三轮审计修复：D1/D3/D4/D5/D6/D8/D9/B1（AR 组）
 *
 * ## 来源
 *
 * 第十三轮 UI 同源审计（`docs/verification/copy-vs-settlement.md` §一百零九~§一百一十三）
 * 发现并修复九条真缺陷与一条边界；本组把其中八条（D1/D3/D4/D5/D6/D8/D9/B1）的修复
 * 从 `audit13Residual.spec.ts` 的代表性样例扩成显式命题与有限域全枚举：
 *
 * ```text
 *   81b50a8d  fix(expedition): D1~D6
 *   81b50a8d  D1  fightStep 的 carriedHpPct 只加 world.healBetweenPct，不再乘 healMult
 *   81b50a8d  D3  exploreModeRow 的整趟产出按 expectedWins 而非 plan.battles
 *   81b50a8d  D4  AdventureView 的 rewardTotal（档位 × 区域事件）进三处 expected* 与行
 *   81b50a8d  D5  attemptBreakthrough 的 prepUsed 由无劫分支实际 ready 决定
 *   81b50a8d  D6  forecastExpedition 玩家 opts 带 perWinPlayerMods，流派用 baseOpts
 *   cea9eb84  D8  bestDayToBreakThrough 的 reliefOf 按日调用，缺省沿用固定 relief
 *   cea9eb84  D9  BreakthroughCard 只 slice(1) 去掉今天第一条，重复天时不压缩 day
 *   05236dd7  B1  exploreEventChance 第 4 参 eventMult 按倍率放大、缺省 1 不变
 * ```
 *
 * ## 方法
 *
 * 本组只做形式化与登记，不修改产品源码。既有 `audit13Residual.spec.ts` 主要用源码
 * 子串断言；本组在其上补：
 *
 * ```text
 *   AR-1  D8  21 境 × 18 天时 × 2 灵根 = 756 组、4,536 逐日格与 4,536 缺省格：
 *              reliefOf 按日调用（4,536 次）且与参考 plan 同值，旧口径差异 530 格
 *   AR-2  D9  4 符号长度 1..5 的全部 1,364 条序列 + 6 条坏项 = 1,370 条：6,159 行、
 *              今日跳过 1,601 次、旧过滤会压早 827 条；另 18 天时 × 4 组 = 72 格 180 行
 *              （108 次今日重复）；day = 原始下标+1，horizonDays = 1 + 输入长度
 *   AR-3  B1  44 区域 × 4 词条 × 6 时刻 × 7 倍率：exploreEventChance 4 参线性放大、
 *              缺省与显式 1 等于原公式；另查 4 个区域事件真实倍率
 *   AR-4  D3  8 计划 × 8 expectedWins × 4 参数组 = 256 格（1,536 字段核对）：
 *              材料/装备/丹药/溢出同源；expectedWins=0→0、10→按 10、缺省→plan.battles、负数→0
 *   AR-5  D4  4 档 × 5 事件态 × 4 界域 = 80 格：rewardTotal 进三处 expected* 与行
 *              （48 格 rewardTotal 改变、48 格三处 per-battle 期望同时改变）；源码装配点恰三处
 *   AR-6  D1  1,728 格模型（旧口径差异 450 格）+ 5 界 × 5 契约 × 9 血量 = 25 组 225 格
 *              真 Pinia 状态转移（旧口径差异 123 格）：carriedHpPct 不乘 healMult；
 *              同时核对 fightStep 源码段无 healMult
 *   AR-7  D5  3 小境 × 2 分支 × 3 准备态 = 18 格真 attemptBreakthrough 失败：
 *              仅「无劫且就绪」才印「下一次突破仍需重新准备」，渡劫分支不消费准备
 *   AR-8  D6  源码判据：玩家 runGauntlet 传 opts（含 perWinPlayerMods），流派传 baseOpts；
 *              另枚举 8 道途 + null/undefined/空串/未知 id 的 perWinModsOf 值域
 *   AR-9  D8/D9 BreakthroughCard 调用源：upcomingWeather(6, targetMajor).map(...).slice(1)
 *              与按日 reliefOf 回调；8 目标境 × 30 日 = 240 窗口、1,094 行真天时表
 *              （186 个窗口含今日重复天时、旧 relief 口径差异 75 行）逐行核对日历日与把握
 *   AR-10 B1  在线 tick / 离线 / 出行窗三处都从 regionEventDef(...).eventMult 取倍率，
 *              缺省 ?? 1；源码装配点与 4 个区域事件倍率逐条核对
 * ```
 *
 * ## 定义域与边界
 *
 * - 天气域是 `WEATHERS`（人间 9 条）+ `WORLD_WEATHERS`（仙界 / 神界 / 混沌海各 3 条）
 *   共 18 条；目标境取 `0..20`（全部 21 境）。
 * - AR-6 的真实路径把 `resolveCombat` 固定为受控战果（胜 / 血量），只验证 `fightStep`
 *   从战果到 `carriedHpPct` 的公式与规则合并；战斗本身不在本组域内。选址覆盖全部
 *   `CELESTIAL_WORLDS`（5 界）× 5 个契约态 × 9 个血量值 = 25 组 225 格真 Pinia 状态。
 * - AR-7 的 `vi.mock("@/utils/random")` 固定掷点为 0.999（无劫必败、渡劫最大伤害），
 *   失败代价与伤害数学本身不在本组重证；只证 `prepUsed` 的多态条件与消费行为。
 * - AR-8 的 D6 按任务约定是**源判据**：`forecastExpedition` 内部的 `opts` / `baseOpts`
 *   不是导出对象，故用源码装配点 + `perWinModsOf` 值域验证，不另造推演副本。
 * - AR-5 的 `rewardLineFor` 是视图局部函数，按源码转录其公式并核对 Assembly 点；
 *   expected* 的真实函数按 `rewardTotal` 复算，不重写公式。
 * - 未证边界：视图实际渲染（DOM / 真浏览器门由 layout-check 与 ui-smoke 负责）；
 *   `exploreEventChance` 未在真实 tick 采样事件数，只证公式与三处装配源码；D8 的
 *   逐日解法使用真实 `currentTribulationRelief`，但蒙地卡罗采样（runTribulation）仍
 *   由既有 `breakthroughFlow` 等判据负责。
 */
import { describe, expect, it, vi } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { readSource } from "@/test/readSource";
import { settleRewards } from "@/test/specKit";
import { gn } from "@/utils/gnum";
import { bestDayToBreakThrough } from "@/ui/heavenInsightPreview";
import {
  NO_STAT_GUARD,
  buildTribulationPlan,
  currentStatGuard,
  currentTribulationRelief,
  rollTribulation,
  tribulationKindFor,
  tribulationTargetMajor,
  verdictLabel,
  type TribulationPlayer,
} from "@/core/tribulationDecision";
import { tribulationRelief } from "@/core/linggenAffinity";
import { NO_RELIEF, type TribulationRelief } from "@/data/linggenAffinity";
import {
  WEATHERS,
  WORLD_WEATHERS,
  todayWeather,
  upcomingWeather,
  weatherDef,
  type WeatherId,
} from "@/core/weather";
import { exploreEventChance } from "@/core/exploration";
import { exploreModeRow } from "@/ui/exploreModeText";
import { exploreTripPlan } from "@/core/explorationPlan";
import { EXPLORE_EVENT_CHANCE, EXPLORE_MODES, SECS_PER_DAY } from "@/data/constants";
import { REGIONS } from "@/data/regions";
import { mansionEventLuck } from "@/core/astronomy";
import { modOf } from "@/core/statsCalc";
import {
  expectedEquipmentBattlesPerPiece,
  expectedMaterialsPerBattle,
  expectedPillBattlesPerPiece,
} from "@/core/loot";
import { REGION_EVENTS, regionEventDef, type RegionEventId } from "@/core/regionEvent";
import { CELESTIAL_WORLDS, DAO_PATHS } from "@/data/endgame";
import { usePlayerStore } from "@/stores/player";
import { useEndgameStore } from "@/stores/endgame";
import { useResourcesStore } from "@/stores/resources";
import { useGameStore } from "@/stores/game";
import { startWorldExpedition, expeditionRules } from "@/core/expedition";
import { attemptBreakthrough, breakthroughInfo } from "@/core/breakthrough";
import { breakthroughPrepState, prepareBreakthrough } from "@/core/earlyGameService";
import { perWinModsOf, SLAUGHTER_PER_WIN, SWORD_PER_WIN } from "@/core/daoDepth";
import type { ElementId, ExploreMode, StatMods } from "@/types";

/*
 * D1 只证 fightStep 从战果到 carriedHpPct 的公式：把随机战斗固定成受控战果，
 * 其余规则合并、状态转移、账目仍跑真实现。D5 用固定掷点让失败分支可复现。
 */
const combatControl = vi.hoisted(() => ({ win: true, hp: 0.5 }));
const rngState = vi.hoisted(() => ({ rand: (() => 0.5) as () => number }));

vi.mock("@/core/combat", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/core/combat")>();
  return {
    ...mod,
    resolveCombat: () => ({
      win: combatControl.win,
      log: [],
      rounds: 5,
      playerHpPct: combatControl.hp,
    }),
  };
});

vi.mock("@/utils/random", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/utils/random")>();
  return { ...mod, rng: new mod.RandomService(() => rngState.rand()) };
});

const ALL_WEATHER_DEFS = [...WEATHERS, ...Object.values(WORLD_WEATHERS).flat()];
const ALL_WEATHER_IDS = ALL_WEATHER_DEFS.map((w) => w.id);
const ROOT_ELEMENTS: ElementId[] = ["fire", "wood"];
const INVESTED: StatMods = {
  tribulationResist: 0.3,
  damageReduction: 0.2,
  shieldOnStart: 0.15,
  regenPerRound: 0.02,
  critRate: 0.16,
  damageBonus: 0.1,
};

function fakePlayer(
  major: number,
  element: ElementId,
  mods: StatMods = INVESTED,
): TribulationPlayer {
  return {
    major,
    sub: 9,
    isMajorStep: true,
    finalStats: { defense: gn(1000), maxHp: gn(10000), mods },
    linggen: {
      roots: [{ element, aptitude: 90 }],
      gradeName: "测试灵根",
      growthMult: 1,
    },
  };
}

function reliefFor(element: ElementId, major: number, weatherId: string): TribulationRelief {
  return tribulationRelief([element], tribulationKindFor(major, weatherId));
}

function allStrings(alphabet: readonly string[], maxLen: number): string[][] {
  const out: string[][] = [];
  const build = (prefix: string[]): void => {
    if (prefix.length > 0) out.push([...prefix]);
    if (prefix.length >= maxLen) return;
    for (const sym of alphabet) build([...prefix, sym]);
  };
  build([]);
  return out;
}

function refCountText(v: number): string {
  if (!Number.isFinite(v)) return "—";
  if (Math.abs(v) >= 100) return String(Math.round(v));
  return String(Math.round(v * 10) / 10);
}

function refPerTrip(count: number | null, battles: number): string {
  if (count === null || !Number.isFinite(count) || count <= 0) return "—";
  return refCountText(battles / count);
}

function refOverflow(
  equipBattlesPerPiece: number | null,
  tripBattles: number,
  bagFree: number,
): number {
  return Math.max(
    0,
    Math.round(
      (equipBattlesPerPiece ? tripBattles / equipBattlesPerPiece : 0) - Math.max(0, bagFree),
    ),
  );
}

describe("不变量 AR-1：D8 bestDayToBreakThrough 按日调用 reliefOf，缺省沿用固定 relief", () => {
  it("21 境 × 18 天时 × 2 灵根：逐日把握与当日劫型对应的 relief 同源；缺省仍在旧口径", () => {
    const majors = Array.from({ length: 21 }, (_, i) => i);
    const weathers = ALL_WEATHER_IDS;
    expect(weathers.length, "天时池少于 18 条").toBeGreaterThanOrEqual(18);
    expect(majors.length).toBe(21);

    let checkedRows = 0;
    let defaultRows = 0;
    let reliefMismatchRows = 0;
    let callsChecked = 0;
    let alternativeChecks = 0;

    for (const major of majors) {
      for (const element of ROOT_ELEMENTS) {
        for (let wi = 0; wi < weathers.length; wi += 1) {
          const today = weathers[wi]!;
          const future = Array.from(
            { length: 5 },
            (_, k) => weathers[(wi + k + 1) % weathers.length]!,
          );
          const mods = INVESTED;
          const stat = NO_STAT_GUARD;
          const fixedRelief = NO_RELIEF;

          const calls: string[] = [];
          const reliefOf = (weatherId: string): TribulationRelief => {
            calls.push(weatherId);
            return reliefFor(element, major, weatherId);
          };
          const res = bestDayToBreakThrough(
            major,
            mods,
            fixedRelief,
            today,
            future,
            stat,
            reliefOf,
          );
          expect(res, `拿不到 ${major}/${element}/${today} 的择日读数`).not.toBeNull();
          if (!res) continue;

          const expectedCalls = [today, ...future];
          expect(calls.length, `reliefOf 调用次数不对（${major}/${element}/${today}）`).toBe(
            expectedCalls.length,
          );
          expect(calls).toEqual(expectedCalls);
          callsChecked += calls.length;

          expect(res.days.length, "行数应为今天 + 5 个未来日").toBe(6);
          expect(res.horizonDays, "视野应是今天 + 5 天").toBe(6);

          const todayPlan = buildTribulationPlan(
            major,
            mods,
            tribulationKindFor(major, today),
            reliefFor(element, major, today),
            weatherDef(today)!.tribulationMult,
            stat,
          );
          expect(res.todayRate).toBeCloseTo(todayPlan.expectedRate, 12);
          expect(res.todayVerdict).toBe(verdictLabel(todayPlan.verdict));

          // 旧口径：调用方把今天劫型的 relief 套给所有未来日
          const fixedForToday = reliefFor(element, major, today);
          for (const row of res.days) {
            const wid = row.weatherId;
            const kind = tribulationKindFor(major, wid);
            const ref = buildTribulationPlan(
              major,
              mods,
              kind,
              reliefFor(element, major, wid),
              weatherDef(wid)!.tribulationMult,
              stat,
            );
            expect(row.rate, `${major}/${element}/${wid} 的把握与当日 relief 不同源`).toBeCloseTo(
              ref.expectedRate,
              12,
            );
            expect(row.verdict, `${major}/${element}/${wid} 的档位不同源`).toBe(
              verdictLabel(ref.verdict),
            );
            checkedRows += 1;

            const old = buildTribulationPlan(
              major,
              mods,
              kind,
              fixedForToday,
              weatherDef(wid)!.tribulationMult,
              stat,
            );
            if (
              Math.abs(row.rate - old.expectedRate) > 1e-12 ||
              row.verdict !== verdictLabel(old.verdict)
            ) {
              reliefMismatchRows += 1;
            }
          }

          /*
           * 缺省口径：不传 reliefOf 时固定 relief 必须原样生效；
           * 传一个恒返回同一份 relief 的 reliefOf 应与缺省逐字段相等。
           */
          const noCallback = bestDayToBreakThrough(major, mods, fixedRelief, today, future, stat);
          const constantCallback = bestDayToBreakThrough(
            major,
            mods,
            fixedRelief,
            today,
            future,
            stat,
            () => fixedRelief,
          );
          expect(noCallback).not.toBeNull();
          expect(constantCallback).not.toBeNull();
          if (!noCallback || !constantCallback) continue;
          expect(constantCallback).toEqual(noCallback);
          for (const row of noCallback.days) {
            const ref = buildTribulationPlan(
              major,
              mods,
              tribulationKindFor(major, row.weatherId),
              fixedRelief,
              weatherDef(row.weatherId)!.tribulationMult,
              stat,
            );
            expect(row.rate).toBeCloseTo(ref.expectedRate, 12);
            expect(row.verdict).toBe(verdictLabel(ref.verdict));
            defaultRows += 1;
          }
          alternativeChecks += 1;
        }
      }
    }

    expect(weathers.length).toBe(18);
    expect(checkedRows, "逐日参考比对格数不足").toBeGreaterThanOrEqual(4_500);
    expect(defaultRows, "缺省固定 relief 比对格数不足").toBeGreaterThanOrEqual(4_500);
    expect(reliefMismatchRows, "定义域内没有出现旧口径差异，判据失去判别力").toBeGreaterThanOrEqual(
      500,
    );
    expect(callsChecked, "reliefOf 调用记录不足").toBeGreaterThanOrEqual(4_500);
    expect(alternativeChecks, "恒等回调对照格数不足").toBe(756);
  });
});

describe("不变量 AR-2：D9 重复天时不压缩 day（day 与输入下标一致）", () => {
  it("4 符号长度 1..5 全部 1,364 条序列 + 特殊坏项：day = 原始下标 + 1", () => {
    const today = "lingyu";
    const alphabet = [today, "leiming", "qinghe", "chiyang"];
    const sequences = [...allStrings(alphabet, 5)];
    const specials = [
      ["lingyu", "lingyu", "chiyang"],
      ["leiming", "lingyu", "qinghe", "lingyu"],
      ["lingyu", "bogus", "qinghe", ""],
      ["", "leiming", "", "lingyu", "chiyang"],
      ["lingyu"],
      ["leiming", "chiyang", "qinghe", "lingyu", "leiming"],
    ];
    sequences.push(...specials);
    expect(sequences.length).toBeGreaterThanOrEqual(1_350);

    let cases = 0;
    let rows = 0;
    let todaySkipped = 0;
    let compressedWouldDiffer = 0;
    let bestChecks = 0;

    for (const seq of sequences) {
      const res = bestDayToBreakThrough(3, INVESTED, NO_RELIEF, today, seq);
      expect(res, `序列 ${JSON.stringify(seq)} 没有读数`).not.toBeNull();
      if (!res) continue;

      const expected: { day: number; weatherId: WeatherId }[] = [
        { day: 0, weatherId: today as WeatherId },
      ];
      for (const [i, wid] of seq.entries()) {
        if (typeof wid !== "string" || wid.length === 0) continue;
        if (!weatherDef(wid as WeatherId)) continue;
        if (wid === today) {
          todaySkipped += 1;
          continue;
        }
        expected.push({ day: i + 1, weatherId: wid as WeatherId });
      }
      expect(res.days.length, `序列 ${JSON.stringify(seq)} 行数不对`).toBe(expected.length);
      expect(res.horizonDays, "视野应等于今天 + 输入长度，与去重无关").toBe(1 + seq.length);
      for (let i = 0; i < expected.length; i += 1) {
        const want = expected[i]!;
        const got = res.days[i]!;
        expect(got.day, `序列 ${JSON.stringify(seq)} 第 ${i} 行 day 被压缩/偏移`).toBe(want.day);
        expect(got.weatherId).toBe(want.weatherId);
      }

      // 独立参考：逐行重新调用 buildTribulationPlan 定把握与档位
      const expectedRates = expected.map((row) =>
        buildTribulationPlan(
          3,
          INVESTED,
          tribulationKindFor(3, row.weatherId),
          NO_RELIEF,
          weatherDef(row.weatherId)!.tribulationMult,
          NO_STAT_GUARD,
        ),
      );
      for (let i = 0; i < expected.length; i += 1) {
        expect(res.days[i]!.rate).toBeCloseTo(expectedRates[i]!.expectedRate, 12);
        expect(res.days[i]!.verdict).toBe(verdictLabel(expectedRates[i]!.verdict));
      }
      let bestIdx = 0;
      for (let i = 1; i < expected.length; i += 1) {
        if (expectedRates[i]!.expectedRate > expectedRates[bestIdx]!.expectedRate) bestIdx = i;
      }
      expect(res.bestDay, "bestDay 应对应真实 day").toBe(expected[bestIdx]!.day);
      expect(res.bestRate).toBeCloseTo(expectedRates[bestIdx]!.expectedRate, 12);
      expect(res.bestVerdict).toBe(verdictLabel(expectedRates[bestIdx]!.verdict));
      expect(res.worthWaiting).toBe(res.bestVerdict !== res.todayVerdict);

      rows += expected.length;
      cases += 1;
      bestChecks += 1;

      /*
       * 旧缺陷（调用方先按 id 过滤掉全部与今天同名项）会把这些序列压缩：
       * 若在某个非今天项之前出现过今天，过滤后它的 day 会变小。
       */
      const firstToday = seq.indexOf(today);
      if (firstToday >= 0) {
        for (let i = firstToday + 1; i < seq.length; i += 1) {
          if (seq[i] !== today && weatherDef(seq[i] as WeatherId)) {
            compressedWouldDiffer += 1;
            break;
          }
        }
      }
    }

    expect(cases, "序列枚举数不足").toBeGreaterThanOrEqual(1_350);
    expect(rows, "行核对数不足").toBeGreaterThanOrEqual(6_000);
    expect(todaySkipped, "今日重复被跳过的格数不足").toBeGreaterThanOrEqual(1_500);
    expect(compressedWouldDiffer, "定义域内缺少会被旧过滤压缩的序列").toBeGreaterThanOrEqual(800);
    expect(bestChecks).toBe(cases);
  });

  it("18 种今日天时各 4 组重复序列：今日行 day=0，后续日保持真实下标", () => {
    let cases = 0;
    let rows = 0;
    let duplicates = 0;
    for (const today of ALL_WEATHER_IDS) {
      const others = ALL_WEATHER_IDS.filter((id) => id !== today);
      const seqs: string[][] = [
        [today, others[0]!],
        [others[1]!, today, others[2]!],
        [today, today, others[3]!],
        [others[4]!, today, today, others[5]!],
      ];
      for (const seq of seqs) {
        const res = bestDayToBreakThrough(4, INVESTED, NO_RELIEF, today, seq)!;
        expect(res).not.toBeNull();
        const expected = [0];
        for (let i = 0; i < seq.length; i += 1) {
          if (seq[i] === today) duplicates += 1;
          else expected.push(i + 1);
        }
        expect(res.days.map((d) => d.day)).toEqual(expected);
        expect(res.days[0]!.day).toBe(0);
        expect(res.horizonDays).toBe(1 + seq.length);
        for (const row of res.days) {
          expect(row.weatherId).toBe(row.day === 0 ? today : seq[row.day - 1]);
        }
        rows += res.days.length;
        cases += 1;
      }
    }
    expect(cases).toBe(72);
    expect(rows).toBe(180);
    expect(duplicates).toBe(108);
  });
});

describe("不变量 AR-3：B1 exploreEventChance 第 4 参按倍率放大、缺省 1 不变", () => {
  it("44 区域 × 4 词条 × 6 时刻 × 7 倍率：显式倍率 = 基准 × 倍率，缺省等于基准", () => {
    const modsList: StatMods[] = [{}, { eventLuck: 0.3 }, { eventLuck: 0.55 }, { eventLuck: -0.1 }];
    const times = [0, 2, 7, 13, 27, 29].map((day) => day * SECS_PER_DAY);
    const mults = [0, 0.25, 0.5, 1, 1.5, 2, 3];
    let baseChecks = 0;
    let defaultChecks = 0;
    let multChecks = 0;
    let gumuChecks = 0;

    expect(REGIONS.length, "区域表过小").toBeGreaterThanOrEqual(40);
    for (const region of REGIONS) {
      for (const mods of modsList) {
        for (const sec of times) {
          const base = exploreEventChance(region.id, mods, sec);
          const reference =
            EXPLORE_EVENT_CHANCE *
            (1 + modOf(mods, "eventLuck") + mansionEventLuck(region.id, sec));
          expect(base, `${region.id} 基准际遇率与公式不符`).toBeCloseTo(reference, 12);
          expect(base, "基准际遇率应为正").toBeGreaterThan(0);
          baseChecks += 1;

          const explicitOne = exploreEventChance(region.id, mods, sec, 1);
          expect(explicitOne, "显式 eventMult=1 应等于缺省").toBeCloseTo(base, 12);
          expect(explicitOne).toBeCloseTo(reference, 12);
          defaultChecks += 1;

          for (const mult of mults) {
            const value = exploreEventChance(region.id, mods, sec, mult);
            expect(value, `倍率 ${mult} 未按线性放大`).toBeCloseTo(base * mult, 12);
            expect(value).toBeCloseTo(reference * mult, 12);
            if (mult === 1) expect(value).toBeCloseTo(base, 12);
            if (mult === 1.5) {
              expect(value).toBeCloseTo(base * 1.5, 12);
              gumuChecks += 1;
            }
            multChecks += 1;
          }
        }
      }
    }
    expect(baseChecks).toBeGreaterThanOrEqual(1_000);
    expect(defaultChecks).toBeGreaterThanOrEqual(1_000);
    expect(multChecks).toBeGreaterThanOrEqual(7_000);
    expect(gumuChecks).toBeGreaterThanOrEqual(1_000);
  });
});

describe("不变量 AR-4：D3 整趟产出由 expectedWins 决定，材料/装备/丹药/溢出同源", () => {
  const planVariants = (() => {
    const out: ReturnType<typeof exploreTripPlan>[] = [];
    for (const mode of Object.keys(EXPLORE_MODES) as ExploreMode[]) {
      out.push(
        exploreTripPlan({ mode, petId: null, mods: {}, eventChance: 0 }),
        exploreTripPlan({
          mode,
          petId: null,
          mods: { explorationSpeed: 0.25 },
          eventChance: 0.18,
        }),
      );
    }
    return out;
  })();
  const expectedWinsList: (number | undefined)[] = [undefined, 0, 1, 3.3, 10, 73.6, -1, -3.7];
  const perBattleConfigs = [
    { materialsPerBattle: 1.9, equipBattlesPerPiece: 3.2, pillBattlesPerPiece: 12.5, bagFree: 120 },
    { materialsPerBattle: 0.4, equipBattlesPerPiece: null, pillBattlesPerPiece: null, bagFree: 0 },
    { materialsPerBattle: 12.3, equipBattlesPerPiece: 0, pillBattlesPerPiece: 0, bagFree: 7 },
    { materialsPerBattle: 7.5, equipBattlesPerPiece: 0.5, pillBattlesPerPiece: 4.25, bagFree: 3 },
  ];

  it("256 格穷举：所有整趟字段共用同一 tripBattles = max(0, expectedWins ?? plan.battles)", () => {
    let cells = 0;
    let fieldChecks = 0;
    let zeroCells = 0;
    let tenCells = 0;
    let fallbackCells = 0;
    let negativeCells = 0;

    for (const plan of planVariants) {
      for (const expectedWins of expectedWinsList) {
        for (const cfg of perBattleConfigs) {
          const row = exploreModeRow({
            plan,
            ...cfg,
            risk: "安稳",
            bagFree: cfg.bagFree,
            expectedWins,
          });
          const trip = Math.max(0, expectedWins ?? plan.battles);
          expect(row.materialsPerTrip, "材料整趟未按 tripBattles").toBe(
            refCountText(cfg.materialsPerBattle * trip),
          );
          expect(row.equipPerTrip, "装备整趟未按 tripBattles").toBe(
            refPerTrip(cfg.equipBattlesPerPiece, trip),
          );
          expect(row.pillPerTrip, "丹药整趟未按 tripBattles").toBe(
            refPerTrip(cfg.pillBattlesPerPiece, trip),
          );
          expect(row.equipOverflow, "装备溢出未按 tripBattles").toBe(
            refOverflow(cfg.equipBattlesPerPiece, trip, cfg.bagFree),
          );
          expect(row.materialsPerBattle, "每场读数不应被整趟口径改写").toBe(
            refCountText(cfg.materialsPerBattle),
          );
          expect(row.battles, "计划场次仍应保留").toBe(plan.battles);
          expect(row.events).toBe(plan.events);
          fieldChecks += 6;
          cells += 1;

          if (expectedWins === 0) {
            if (cfg.equipBattlesPerPiece !== null && cfg.equipBattlesPerPiece > 0) {
              expect(row.materialsPerTrip).toBe("0");
              expect(row.equipPerTrip).toBe("0");
              expect(row.pillPerTrip).toBe("0");
              expect(row.equipOverflow).toBe(0);
              zeroCells += 1;
            }
          }
          if (expectedWins === 10) {
            expect(row.materialsPerTrip).toBe(refCountText(cfg.materialsPerBattle * 10));
            expect(row.equipPerTrip).toBe(refPerTrip(cfg.equipBattlesPerPiece, 10));
            expect(row.pillPerTrip).toBe(refPerTrip(cfg.pillBattlesPerPiece, 10));
            expect(row.equipOverflow).toBe(refOverflow(cfg.equipBattlesPerPiece, 10, cfg.bagFree));
            tenCells += 1;
          }
          if (expectedWins === undefined) {
            expect(row.materialsPerTrip).toBe(refCountText(cfg.materialsPerBattle * plan.battles));
            expect(row.equipPerTrip).toBe(refPerTrip(cfg.equipBattlesPerPiece, plan.battles));
            expect(row.pillPerTrip).toBe(refPerTrip(cfg.pillBattlesPerPiece, plan.battles));
            fallbackCells += 1;
          }
          if (expectedWins !== undefined && expectedWins < 0) {
            expect(row.materialsPerTrip).toBe("0");
            expect(row.equipPerTrip).toBe(cfg.equipBattlesPerPiece ? "0" : "—");
            expect(row.pillPerTrip).toBe(cfg.pillBattlesPerPiece ? "0" : "—");
            expect(row.equipOverflow).toBe(0);
            negativeCells += 1;
          }
        }
      }
    }
    expect(cells).toBe(8 * expectedWinsList.length * perBattleConfigs.length);
    expect(cells).toBeGreaterThanOrEqual(192);
    expect(fieldChecks).toBeGreaterThanOrEqual(1_000);
    expect(zeroCells).toBeGreaterThanOrEqual(16);
    expect(tenCells).toBeGreaterThanOrEqual(32);
    expect(fallbackCells).toBeGreaterThanOrEqual(32);
    expect(negativeCells).toBeGreaterThanOrEqual(64);
  });

  it("expectedWins=10 与 plan.battles 不同源；AdventureView 传 viability.expectedWins", () => {
    const plan = planVariants[0]!;
    expect(plan.battles, "前提失效：寻常游历计划场次应远大于 10").toBeGreaterThan(10);
    const row10 = exploreModeRow({
      plan,
      materialsPerBattle: 1.9,
      equipBattlesPerPiece: 3.2,
      pillBattlesPerPiece: 12.5,
      risk: "安稳",
      bagFree: 120,
      expectedWins: 10,
    });
    expect(Number(row10.materialsPerTrip)).toBeCloseTo(19, 0);
    expect(Number(row10.equipPerTrip)).toBeCloseTo(10 / 3.2, 1);
    expect(Number(row10.pillPerTrip)).toBeCloseTo(10 / 12.5, 1);
    expect(row10.materialsPerTrip).not.toBe(refCountText(1.9 * plan.battles));
    expect(row10.equipOverflow).toBe(refOverflow(3.2, 10, 120));
    const view = readSource("src/views/AdventureView.vue");
    const modeStart = view.indexOf("const modeRows = computed(() => {");
    const modeBlock = view.slice(modeStart, view.indexOf("</script>", modeStart));
    expect(modeBlock).toContain("expectedWins: viability?.expectedWins ?? plan.battles");
    expect(modeBlock).toContain("const rewardTotal = rewardLineFor(m.id, region).total;");
  });
});

describe("不变量 AR-5：D4 区域事件 rewardTotal 进入三处 expected* 与模式行", () => {
  it("4 档 × 5 事件态 × 4 界域：rewardTotal = 档位 × 事件，三处 per-battle 期望都吃它", () => {
    const modes = Object.keys(EXPLORE_MODES) as ExploreMode[];
    const eventStates: (RegionEventId | null)[] = [null, ...REGION_EVENTS.map((e) => e.id)];
    const majors = [0, 9, 14, 18];
    let cells = 0;
    let diffTotals = 0;
    let allThreeDiffer = 0;
    let eventChecks = 0;

    for (const mode of modes) {
      const plan = exploreTripPlan({ mode, petId: null, mods: {}, eventChance: 0.1 });
      const modeMult = EXPLORE_MODES[mode].rewardMult;
      for (const eventId of eventStates) {
        for (const major of majors) {
          const evMult = eventId ? (regionEventDef(eventId, major)?.rewardMult ?? 1) : 1;
          const expectedTotal = Number((modeMult * evMult).toFixed(2));
          expect(expectedTotal, "rewardTotal 参考公式").toBeCloseTo(
            Number((modeMult * evMult).toFixed(2)),
            12,
          );
          eventChecks += 1;

          const buildRow = (rewardMult: number) =>
            exploreModeRow({
              plan,
              materialsPerBattle: expectedMaterialsPerBattle({
                mods: {},
                rewardMult,
                isBoss: false,
                luck: 0,
              }),
              equipBattlesPerPiece: expectedEquipmentBattlesPerPiece({
                mods: {},
                rewardMult,
                isBoss: false,
              }),
              pillBattlesPerPiece: expectedPillBattlesPerPiece({
                rewardMult,
                isBoss: false,
              }),
              risk: "安稳",
              bagFree: 120,
              rewardTotal: rewardMult,
              expectedWins: 200,
            });
          const withEvent = buildRow(expectedTotal);
          const base = buildRow(modeMult);
          expect(withEvent.rewardTotal).toBeCloseTo(expectedTotal, 12);
          expect(withEvent.rewardTotal).toBeCloseTo(Number((modeMult * evMult).toFixed(2)), 12);
          cells += 1;
          if (withEvent.rewardTotal !== base.rewardTotal) diffTotals += 1;
          const materiallyDifferent =
            withEvent.materialsPerTrip !== base.materialsPerTrip &&
            withEvent.equipPerTrip !== base.equipPerTrip &&
            withEvent.pillPerTrip !== base.pillPerTrip;
          if (materiallyDifferent) allThreeDiffer += 1;
        }
      }
    }
    expect(cells).toBe(80);
    expect(eventChecks).toBeGreaterThanOrEqual(80);
    expect(diffTotals, "事件倍率未改变 rewardTotal 的格数不足").toBeGreaterThanOrEqual(48);
    expect(allThreeDiffer, "事件倍率未同时改到三处 expected* 的格数不足").toBeGreaterThanOrEqual(
      48,
    );
  });

  it("AdventureView 装配点：rewardLineFor 先算，三处 expected* 都传 rewardMult: rewardTotal", () => {
    const view = readSource("src/views/AdventureView.vue");
    const modeStart = view.indexOf("const modeRows = computed(() => {");
    const modeBlock = view.slice(modeStart, view.indexOf("</script>", modeStart));
    const rlStart = view.indexOf("function rewardLineFor(");
    const rlEnd = view.indexOf("function tripFoeSnaps(", rlStart);
    const rewardFn = view.slice(rlStart, rlEnd);

    expect(rlStart).toBeGreaterThan(-1);
    expect(rlEnd).toBeGreaterThan(rlStart);
    expect(rewardFn).toMatch(/const modeMult = EXPLORE_MODES\[mode\]\.rewardMult;/);
    expect(rewardFn).toMatch(/const ev = player\.currentRegionEvent\(region\.id\);/);
    expect(rewardFn).toMatch(
      /const evDef = ev \? regionEventDef\(ev\.eventId, player\.major\) : undefined;/,
    );
    expect(rewardFn).toMatch(/const evMult = evDef\?\.rewardMult \?\? 1;/);
    expect(rewardFn).toMatch(/return \{ total: Number\(\(modeMult \* evMult\)\.toFixed\(2\)\) \};/);

    expect(modeBlock).toContain("const rewardTotal = rewardLineFor(m.id, region).total;");
    const atReward = modeBlock.indexOf("const rewardTotal = rewardLineFor(m.id, region).total;");
    for (const fn of [
      "expectedMaterialsPerBattle(",
      "expectedEquipmentBattlesPerPiece(",
      "expectedPillBattlesPerPiece(",
    ]) {
      const at = modeBlock.indexOf(fn);
      expect(at, `${fn} 未找到`).toBeGreaterThan(-1);
      expect(at, `${fn} 排在 rewardTotal 计算之前`).toBeGreaterThan(atReward);
      const callEnd = modeBlock.indexOf("}),", at);
      const call = modeBlock.slice(at, callEnd);
      expect(call, `${fn} 未传 rewardMult: rewardTotal`).toContain("rewardMult: rewardTotal");
    }
    expect((modeBlock.match(/rewardMult:\s*rewardTotal/g) ?? []).length).toBe(3);
    expect(modeBlock).toMatch(/rewardTotal,\s*\n\s*expectedWins:/);
    expect(modeBlock).toMatch(/expectedWins: viability\?\.expectedWins \?\? plan\.battles/);
    expect((modeBlock.match(/rewardMult:\s*mode\.rewardMult/g) ?? []).length).toBe(0);
  });
});

describe("不变量 AR-6：D1 场间回血 carriedHpPct 不乘 healMult", () => {
  it("模型：12 × 6 × 3 × 8 = 1,728 格上 carried = min(startCap, hp + heal)，与旧口径有差异", () => {
    const hps = Array.from({ length: 12 }, (_, i) => i * 0.1);
    const heals = [0, 0.1, 0.3, 0.5, 0.8, 1];
    const caps = [0.35, 0.7, 1];
    const healMults = [0, 0.3, 0.5, 0.65, 0.75, 1, 1.5, 2];
    let cells = 0;
    let oldDiffers = 0;
    for (const hp of hps) {
      for (const heal of heals) {
        for (const cap of caps) {
          const fixed = Math.min(cap, hp + heal);
          for (const healMult of healMults) {
            const old = Math.min(cap, hp + heal * healMult);
            expect(fixed).toBeLessThanOrEqual(cap + 1e-15);
            if (Math.abs(fixed - old) > 1e-12) oldDiffers += 1;
            cells += 1;
          }
        }
      }
    }
    expect(cells).toBe(1_728);
    expect(oldDiffers, "旧口径与现公式在模型域内无差异，判据失去判别力").toBeGreaterThanOrEqual(
      450,
    );
  });

  it("源码：fightStep 的 carriedHpPct 只加 world.healBetweenPct，段内无 healMult", () => {
    const src = readSource("src/core/expedition.ts");
    const at = src.indexOf("function fightStep(");
    const end = src.indexOf("/** 启程:", at);
    expect(at).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(at);
    const body = src.slice(at, end);
    expect(body).not.toContain("healMult");
    expect((body.match(/healBetweenPct/g) ?? []).length, "fightStep 应只读一次场间回血").toBe(1);
    expect(body).toMatch(
      /carriedHpPct:\s*Math\.min\(startCap,\s*result\.playerHpPct \+ world\.healBetweenPct\)/,
    );
    expect(src).not.toContain("world.healBetweenPct * (baseRules?.healMult");
  });

  it("真 Pinia 5 界 × 5 契约 × 9 血量：endgame.worldRun.carriedHpPct 等于公式且旧口径算不出", () => {
    const pacts: (string | null)[] = [null, "xue", "duanyuan", "can", "ji"];
    const hps = [0, 0.1, 0.25, 0.4, 0.5, 0.6, 0.75, 0.9, 1];
    let setups = 0;
    let winCells = 0;
    let oldDiffCells = 0;
    let formulaChecks = 0;

    for (const world of CELESTIAL_WORLDS) {
      for (const pact of pacts) {
        setActivePinia(createPinia());
        const player = usePlayerStore();
        player.initCharacter("D1探针", {
          roots: [{ element: "wood", aptitude: 90 }],
          gradeName: "测试灵根",
          growthMult: 1,
        });
        player.major = 20;
        player.sub = 9;
        const endgame = useEndgameStore();
        endgame.daoPath = "sword";
        endgame.addDaoSource(10000);
        setups += 1;

        for (const hp of hps) {
          combatControl.win = true;
          combatControl.hp = hp;
          endgame.worldRun = null;
          const outcome = startWorldExpedition(world.id, pact);
          expect(outcome, `${world.id}/${pact}/${hp} 启程失败`).not.toBeNull();
          expect(outcome!.row.win).toBe(true);
          const run = useEndgameStore().worldRun;
          expect(run, `${world.id}/${pact}/${hp} 胜后无在途状态`).not.toBeNull();
          if (!run) continue;

          const rules = expeditionRules(world, run);
          const startCap = rules?.playerStartHpPct ?? 1;
          const healMult = rules?.healMult ?? 1;
          const expected = Math.min(startCap, hp + world.healBetweenPct);
          expect(run.carriedHpPct, `${world.id}/${pact}/${hp} carriedHpPct 与公式不符`).toBeCloseTo(
            expected,
            12,
          );
          const old = Math.min(startCap, hp + world.healBetweenPct * healMult);
          if (Math.abs(expected - old) > 1e-12) oldDiffCells += 1;
          winCells += 1;
          formulaChecks += 1;
        }
      }
    }
    expect(setups).toBe(CELESTIAL_WORLDS.length * pacts.length);
    expect(setups).toBeGreaterThanOrEqual(25);
    expect(winCells).toBeGreaterThanOrEqual(225);
    expect(formulaChecks).toBe(winCells);
    expect(oldDiffCells, "真状态转移里 healMult 旧口径未出现差异").toBeGreaterThanOrEqual(120);
  });
});

describe("不变量 AR-7：D5 prepUsed 由无劫分支实际 ready 决定（尝试失败多态）", () => {
  type PrepMode = "none" | "sitting" | "ready";
  const PREP_MODES: PrepMode[] = ["none", "sitting", "ready"];
  const CASES: { major: number; sub: number; branch: "small" | "major"; needTrib: boolean }[] = [];
  for (const major of [0, 1, 2]) {
    CASES.push({ major, sub: 3, branch: "small", needTrib: false });
    CASES.push({ major, sub: 9, branch: "major", needTrib: true });
  }

  function setupAttempt(major: number, sub: number): void {
    setActivePinia(createPinia());
    settleRewards();
    const player = usePlayerStore();
    const resources = useResourcesStore();
    player.$patch({ major, sub, exp: { m: 1, e: 12 } });
    resources.$patch({ qi: 0 });
    resources.setQi(breakthroughInfo().qiCost, player.qiCapValue);
    resources.addStone(gn(80));
  }

  it("18 格（3 小境 × 2 分支 × 3 准备态）失败：仅无劫且就绪才说「下一次突破仍需重新准备」", () => {
    let cells = 0;
    let sayCells = 0;
    let silentCells = 0;
    let tribReadyPreserved = 0;
    let smallReadyConsumed = 0;
    let smallSittingPreserved = 0;

    for (const c of CASES) {
      for (const prepMode of PREP_MODES) {
        setupAttempt(c.major, c.sub);
        const player = usePlayerStore();
        rngState.rand = () => 0.999;
        if (prepMode === "sitting") {
          expect(prepareBreakthrough("meditate"), "静坐准备应成功开始").toBe(true);
        } else if (prepMode === "ready") {
          expect(prepareBreakthrough("pill"), "聚气丹准备应成功").toBe(true);
        }
        const prepBefore = breakthroughPrepState();
        expect(prepBefore.ready, `${prepMode} 准备态前提不符`).toBe(prepMode === "ready");
        expect(prepBefore.sitting, `${prepMode} 静坐态前提不符`).toBe(prepMode === "sitting");
        expect(breakthroughInfo().needTribulation, "分支前提不符").toBe(c.needTrib);

        const view = attemptBreakthrough();
        expect(view, `${c.major}/${c.branch}/${prepMode} 无法尝试`).not.toBeNull();
        if (!view) continue;
        expect(view.success, "固定 0.999 应失败").toBe(false);
        const says = (view.nextStep ?? "").includes("下一次突破仍需重新准备");
        const shouldSay = !c.needTrib && prepBefore.ready;
        expect(says, `${c.major}/${c.branch}/${prepMode} 的准备提示条件错误`).toBe(shouldSay);
        if (says) sayCells += 1;
        else silentCells += 1;

        const prepAfter = breakthroughPrepState();
        if (c.needTrib) {
          expect(prepAfter.ready, "渡劫分支不应消费准备").toBe(prepBefore.ready);
          expect(prepAfter.sitting, "渡劫分支不应改变静坐").toBe(prepBefore.sitting);
          if (prepBefore.ready) tribReadyPreserved += 1;
        } else if (prepBefore.ready) {
          expect(prepAfter.ready, "无劫并就绪失败后准备应被消费").toBe(false);
          expect(player.breakthroughPrep, "无劫失败后准备态应清空").toBeNull();
          smallReadyConsumed += 1;
        } else if (prepBefore.sitting) {
          expect(prepAfter.sitting, "未就绪静坐不应被消费").toBe(true);
          expect(prepAfter.ready).toBe(false);
          smallSittingPreserved += 1;
        } else {
          expect(prepAfter.ready).toBe(false);
          expect(prepAfter.sitting).toBe(false);
        }
        cells += 1;
      }
    }
    expect(cells).toBe(18);
    expect(sayCells).toBe(3);
    expect(silentCells).toBe(15);
    expect(tribReadyPreserved).toBe(3);
    expect(smallReadyConsumed).toBe(3);
    expect(smallSittingPreserved).toBe(3);
  });

  it("源码：prepUsed 初始化 false，无劫分支写实际 ready，失败提示只在 prepUsed 时拼", () => {
    const src = readSource("src/core/breakthrough.ts");
    const at = src.indexOf("export function attemptBreakthrough");
    const end = src.indexOf("/**\n * 期望尝试次数", at);
    expect(at).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(at);
    const body = src.slice(at, end);
    expect(body).toContain("let prepUsed = false;");
    expect(body).toContain("prepUsed = breakthroughPrepState().ready;");
    expect(body).toContain('if (prepUsed) parts.push("下一次突破仍需重新准备");');
    expect(body).not.toContain("!breakthroughPrepState().ready");
    expect(
      (body.match(/^\s*prepUsed = breakthroughPrepState\(\)\.ready;/gm) ?? []).length,
      "prepUsed 只能赋值一次",
    ).toBe(1);
    const elseAt = body.indexOf("} else {");
    const assignAt = body.indexOf("prepUsed = breakthroughPrepState().ready;");
    expect(elseAt).toBeGreaterThan(-1);
    expect(assignAt).toBeGreaterThan(elseAt);
    expect(assignAt).toBeLessThan(body.indexOf("let view: BreakthroughView;"));
  });
});

describe("不变量 AR-8：D6 forecastExpedition 玩家 opts 带 perWinPlayerMods、流派 baseOpts 不带", () => {
  it("源码判据：opts 含 perWinPlayerMods；玩家推演传 opts，六个流派传 baseOpts", () => {
    const src = readSource("src/core/expedition.ts");
    const at = src.indexOf("export function forecastExpedition");
    expect(at).toBeGreaterThan(-1);
    const body = src.slice(at);
    expect(body).toContain(
      'const baseOpts = pact?.special === "endHp80" ? { minHpAfterFight: PACT_END_HP_FLOOR } : {};',
    );
    const baseLine = body.match(/const baseOpts = [^;]+;/)?.[0] ?? "";
    expect(baseLine, "baseOpts 不应带 perWinPlayerMods").not.toContain("perWin");
    expect(body).toMatch(
      /const opts = \{[\s\S]{0,300}?\.\.\.baseOpts,[\s\S]{0,200}?perWinPlayerMods: perWinModsOf\(useEndgameStore\(\)\.daoPath\)/,
    );
    expect(
      (body.match(/perWinPlayerMods/g) ?? []).length,
      "perWinPlayerMods 应只在 opts 出现一次",
    ).toBe(1);
    expect(
      (body.match(/runGauntlet\(/g) ?? []).length,
      "forecastExpedition 应恰好两次 runGauntlet",
    ).toBe(2);
    expect(body).toMatch(
      /runGauntlet\(\s*snap,\s*playerFoes,\s*rules,\s*world\.healBetweenPct,\s*playerRng,\s*opts\s*\)/,
    );
    expect(body).toMatch(
      /runGauntlet\(\s*styleSnap,\s*simFoes,\s*rules,\s*world\.healBetweenPct,\s*styleRng,\s*baseOpts\s*\)/,
    );
    expect(body).not.toContain("styleRng, opts");
    expect(body).not.toContain("playerRng, baseOpts");
    expect(body).toContain("for (let i = 0; i < 8; i += 1)");
    expect(body).toContain("for (let i = 0; i < 5; i += 1)");
  });

  it("perWinModsOf 值域：剑道 / 杀伐有叠层，其余道途与空值为 undefined", () => {
    const cases: [string | null | undefined, StatMods | undefined][] = [
      [null, undefined],
      [undefined, undefined],
      ["", undefined],
      ["unknown", undefined],
      ...DAO_PATHS.map(
        (d) =>
          [
            d.id,
            d.id === "sword" ? SWORD_PER_WIN : d.id === "slaughter" ? SLAUGHTER_PER_WIN : undefined,
          ] as [string, StatMods | undefined],
      ),
    ];
    let checks = 0;
    for (const [id, expected] of cases) {
      expect(perWinModsOf(id), `道途 ${String(id)} 的逐胜叠层不对`).toEqual(expected);
      checks += 1;
    }
    expect(checks).toBeGreaterThanOrEqual(12);
    expect(SWORD_PER_WIN).toEqual({ damageBonus: 0.04, critRate: 0.02 });
    expect(SLAUGHTER_PER_WIN).toEqual({ damageBonus: 0.05 });
    expect(DAO_PATHS.length).toBeGreaterThanOrEqual(8);
  });
});

describe("不变量 AR-9：D8/D9 BreakthroughCard 调用源同源", () => {
  it("源码：未来列表只 slice(1) 去今天第一条，按日劫型传 reliefOf，且不再按 id 预过滤", () => {
    const card = readSource("src/components/cultivation/BreakthroughCard.vue");
    const at = card.indexOf("const waitPayoff = computed(() => {");
    const end = card.indexOf("const breakthroughBuffRows = computed", at);
    expect(at).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(at);
    const block = card.slice(at, end);
    expect(block).toMatch(
      /upcomingWeather\(6,\s*targetMajor\)\s*\.map\(\(w\)\s*=>\s*w\.id\)\s*\.slice\(1\)/,
    );
    expect(block).not.toContain(".filter((id) => id !== todayId)");
    expect(block).not.toMatch(/\.filter\(\(id\)\s*=>\s*id\s*!==\s*todayId\)/);
    expect(block).toContain("const targetMajor = tribulationTargetMajor(player);");
    expect(block).toContain("const todayId = todayWeather(targetMajor).id;");
    expect(block).toContain("const kind = rollTribulation(targetMajor);");
    expect(block).toContain("currentStatGuard(player)");
    expect(block).toMatch(
      /\(weatherId\)\s*=>\s*currentTribulationRelief\(player,\s*tribulationKindFor\(targetMajor,\s*weatherId\)\)/,
    );
    expect((block.match(/bestDayToBreakThrough\(/g) ?? []).length).toBe(1);
    expect(block).toContain("currentTribulationRelief(player, kind)");
    expect(block).toContain("upcomingWeather(6, targetMajor)");
  });

  it("真天时表：8 目标境 × 30 日，行 day 对应日历下标，把握与当日劫型/灵根解法同源", () => {
    setActivePinia(createPinia());
    const game = useGameStore();
    const targetMajors = [1, 4, 9, 10, 14, 17, 18, 20];
    let windows = 0;
    let rows = 0;
    let duplicateWindows = 0;
    let oldReliefDiffRows = 0;
    let sourceChecks = 0;

    for (const targetMajor of targetMajors) {
      const player = fakePlayer(targetMajor - 1, "fire");
      expect(tribulationTargetMajor(player), "目标境口径应为 targetMajor").toBe(targetMajor);
      for (let day = 0; day < 30; day += 1) {
        game.totalPlaySec = day * SECS_PER_DAY;
        const today = todayWeather(targetMajor);
        const upcomingAll = upcomingWeather(6, targetMajor);
        expect(upcomingAll.length, "预告应给出今天 + 5 天").toBe(6);
        expect(upcomingAll[0]!.id, "预告第一条应是今天").toBe(today.id);
        const todayId = today.id;
        const future = upcomingAll.map((w) => w.id).slice(1);
        expect(future.length).toBe(5);
        if (future.includes(todayId)) duplicateWindows += 1;

        const kind = rollTribulation(targetMajor);
        const res = bestDayToBreakThrough(
          targetMajor,
          player.finalStats.mods,
          currentTribulationRelief(player, kind),
          todayId,
          future,
          currentStatGuard(player),
          (weatherId) =>
            currentTribulationRelief(player, tribulationKindFor(targetMajor, weatherId)),
        );
        expect(res).not.toBeNull();
        if (!res) continue;
        expect(res.horizonDays).toBe(6);

        const expectedDays = [0];
        for (let i = 1; i < 6; i += 1) {
          if (upcomingAll[i]!.id !== todayId) expectedDays.push(i);
        }
        expect(
          res.days.map((d) => d.day),
          "择日行 day 应等于原始日历下标",
        ).toEqual(expectedDays);
        expect(res.days[0]!.weatherId).toBe(todayId);
        for (const row of res.days) {
          expect(row.weatherId, "day 对应的天时应与日历一致").toBe(upcomingAll[row.day]!.id);
          const wid = row.weatherId;
          const plan = buildTribulationPlan(
            targetMajor,
            player.finalStats.mods,
            tribulationKindFor(targetMajor, wid),
            currentTribulationRelief(player, tribulationKindFor(targetMajor, wid)),
            weatherDef(wid)!.tribulationMult,
            currentStatGuard(player),
          );
          expect(row.rate).toBeCloseTo(plan.expectedRate, 12);
          expect(row.verdict).toBe(verdictLabel(plan.verdict));

          const oldPlan = buildTribulationPlan(
            targetMajor,
            player.finalStats.mods,
            tribulationKindFor(targetMajor, wid),
            currentTribulationRelief(player, kind),
            weatherDef(wid)!.tribulationMult,
            currentStatGuard(player),
          );
          if (
            Math.abs(row.rate - oldPlan.expectedRate) > 1e-12 ||
            row.verdict !== verdictLabel(oldPlan.verdict)
          ) {
            oldReliefDiffRows += 1;
          }
          rows += 1;
          sourceChecks += 1;
        }
        windows += 1;
      }
    }
    expect(windows).toBe(240);
    expect(rows, "真天时表逐行核对数不足").toBeGreaterThanOrEqual(1_050);
    expect(duplicateWindows, "窗口内应出现与今天重复的天时").toBeGreaterThanOrEqual(150);
    expect(oldReliefDiffRows, "旧 relief 口径在真天时表上应出现差异").toBeGreaterThanOrEqual(70);
    expect(sourceChecks).toBe(rows);
  });
});

describe("不变量 AR-10：B1 在线 / 离线 / 出行窗三处 eventMult 装配同源", () => {
  it("4 个区域事件的 eventMult 一致且古墓为 1.5；倍率对际遇率生效", () => {
    expect(REGION_EVENTS.length, "区域事件表过小").toBeGreaterThanOrEqual(4);
    const majors = [0, 9, 14, 18];
    let eventChecks = 0;
    let scaleChecks = 0;
    for (const ev of REGION_EVENTS) {
      expect(Number.isFinite(ev.eventMult), `${ev.id} eventMult 非有限`).toBe(true);
      expect(ev.eventMult, `${ev.id} eventMult 应为正`).toBeGreaterThan(0);
      for (const major of majors) {
        expect(regionEventDef(ev.id, major)?.eventMult, `${ev.id} 界域覆盖不应改倍率`).toBe(
          ev.eventMult,
        );
        eventChecks += 1;
      }
      for (const region of REGIONS) {
        const base = exploreEventChance(region.id, {}, 0);
        expect(
          exploreEventChance(region.id, {}, 0, ev.eventMult),
          `${ev.id} 倍率未作用于 ${region.id}`,
        ).toBeCloseTo(base * ev.eventMult, 12);
        scaleChecks += 1;
      }
    }
    expect(regionEventDef("gumu")?.eventMult, "古墓开启应保有 ×1.5").toBe(1.5);
    expect(eventChecks).toBeGreaterThanOrEqual(16);
    expect(scaleChecks).toBeGreaterThanOrEqual(176);
  });

  it("源码：在线 tick、离线结算、出行窗都从 regionEventDef 取 eventMult 并传入第 4 参", () => {
    const exploration = readSource("src/core/exploration.ts");
    const tickAt = exploration.indexOf("export function tickExploration");
    const tickBody = exploration.slice(tickAt);
    expect(tickAt).toBeGreaterThan(-1);
    expect(tickBody).toContain("player.currentRegionEvent(region.id)");
    expect(tickBody).toMatch(
      /regionEventDef\(\s*activeEv\.eventId,\s*player\.major\s*\)\?\.eventMult\s*\?\?\s*1/,
    );
    expect(tickBody).toMatch(
      /exploreEventChance\(\s*region\.id,\s*player\.finalStats\.mods,\s*totalPlaySec,\s*eventMult\s*\)/,
    );
    const eventChanceSrc = exploration.slice(
      exploration.indexOf("export function exploreEventChance"),
      exploration.indexOf(
        "/** 每 Tick 推进历练",
        exploration.indexOf("export function exploreEventChance"),
      ),
    );
    expect(eventChanceSrc).toMatch(/eventMult = 1/);
    expect(eventChanceSrc).toMatch(/\*\s*eventMult\s*\n/);

    const offline = readSource("src/core/offline.ts");
    expect(offline).toMatch(
      /exploreEventChance\(\s*region\.id,\s*mods,\s*game\.totalPlaySec,\s*regEvent\s*\?\s*\(regionEventDef\(\s*regEvent\.eventId\s*\)\?\.eventMult\s*\?\?\s*1\)\s*:\s*1\s*,?\s*\)/,
    );
    expect(offline).toContain("regionEventDef(regEvent.eventId)?.eventMult ?? 1");

    const view = readSource("src/views/AdventureView.vue");
    expect(view).toMatch(
      /exploreEventChance\(\s*region\.id,\s*player\.finalStats\.mods,\s*game\.totalPlaySec,\s*regionEv\s*\?\s*\(regionEventDef\(\s*regionEv\.eventId,\s*player\.major\s*\)\?\.eventMult\s*\?\?\s*1\)\s*:\s*1\s*,?\s*\)/,
    );
    expect((view.match(/\.eventMult \?\? 1/g) ?? []).length).toBeGreaterThanOrEqual(1);
  });
});
