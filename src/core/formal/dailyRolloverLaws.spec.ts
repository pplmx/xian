/**
 * 形式化验证 · 日课先换期与跨日旧题拒绝（DR 组，F83 / F84）
 *
 * ## 由来
 *
 * becce1e5（`fix(daily): 跨零点 track 先换期；跨日旧题拒绝应战`）修了两处日界可达问题：
 *
 * ```text
 *   F83  src/core/progress.ts:386-403
 *        track() 原先 <inc → checkDaily>，而周期换期每 30s 才跑一次
 *        （src/core/engine.ts:67,229,327；src/composables/useToday.ts:20-35）。
 *        跨过本地零点后的第一笔 track 会拿昨日日课板结算：昨日的「差 1 次」被今天
 *        这一次动作补完并发赏；随后换期把基准快照成含本次增量的计数，今日进度反被抹 0。
 *        修复在 inc 之前调用 rolloverDailyIfNeeded()。
 *   F84  src/core/dailyChallenge.ts:111-132
 *        undertakeDaily() 原先不校验 daily.day === todayNumber()。界面 useToday()
 *        半分钟一拍，跨零点后至多 30s 仍拿着昨日 daily；旧题会被受理 —— 零点后补领
 *        昨日赏，换到今日后还能再领一次（「过了今日就丢」失效）。
 *        修复在入口拒绝 daily.day !== todayNumber()，不扣道源、不发赏、不写完成日。
 * ```
 *
 * 既有 `dailyRolloverFuzz` / `dailyUndertakeFuzz` 是代表性样例外加一次旧实现注入；
 * 本文件把它们扩成**显式命题 + 有限域全枚举**，每条给出来源、定义域、证明方式与状态。
 *
 * ## 不变量
 *
 * ```text
 *   DR-1  任意本地日跨零点（2026–2035 共 3,652 个日界）× 日课轮转：首笔 track 先把
 *         daily.date 翻到今日，base 停在昨日结束计数，本次 +1 只计入今日进度；
 *         昨日未完成的日课不发赏（target>1 时资源/提示/done 全不动；target=1 时
 *         在今日板上恰好结算一次）。
 *   DR-2  基准快照覆盖全部 19 个 CounterKey：跨零点首笔 track 可以是任意计数器键，
 *         base 深相等于昨日结束时的整本计数器；今日各行进度只由本次增量决定。
 *   DR-3  两个日课板（常规 / 满级替代）× 每条任务 × 昨日计数 {0, target−1} ×
 *         n ∈ [1, target+2]：昨日未完成不发赏；今日进度 = min(target, n)；
 *         恰在 n ≥ target 时今日结算一次（资源变化 + 一条「日课已成」）。
 *   DR-4  换期幂等与同日连续 track：重复 rolloverDailyIfNeeded 不改 base/done；
 *         同日连续 track 进度不倒退、base 不漂移、每期至多一次奖励、计数器不清零。
 *   DR-5  换期后每期独立（跨年 / 次日无题日 / 跨多日）：昨日已完成的日课
 *         （base=target, done=[id]）在新一期首笔 track 先把基准抬到昨日结束计数并清空
 *         done，今日重新攒满可再结算一次，每期仍至多一次。
 *   DR-6  F84 跨日旧题门：daily.day !== todayNumber() 时 undertakeDaily 返回 null，
 *         不扣道源、不发赏、不改 dailyDoneDay / 里程碑 / 道痕 / 纪录；提示「旧题作废」，
 *         且该门先于「今日已了」门。覆盖 10 个有题日 × 8 个今日（含两个无题日）×
 *         4 个初始 dailyDoneDay 状态。
 *   DR-7  F84 未过度拦截：同日题首次可应战并只成功一次，二次返回 null 不扣不发；
 *         换日后新题可再战一次，first_daily 只记一次。
 *   DR-8  未择道途时 undertakeDaily 不扣不发：返回 null、道源不变、不标记完成、
 *         里程碑/道痕/纪录为空、只提示「尚未择定道途」；同条件择道后正对照可成功。
 *   DR-9  同日失败不记完成、可自费重试；重试成功照赏并只记一次。
 *   DR-10 F83 父版本差分：父版本（3824e53f）track 不先换期 ⇒ 昨日板被今天首笔补完、
 *         日期停留昨日、发昨日赏，随后周期换期把今日进度抹成 0；现实现四项都修回。
 *   DR-11 F84 父版本差分：父版本 undertakeDaily 无日号门 ⇒ 旧题被受理、扣道源、发赏、
 *         把完成日写成旧日；现实现拒绝并保持账本不变，今日题仍可应战。
 * ```
 *
 * ## 定义域与前提
 *
 * - **本地日**：所有时刻由本地 `Date(y, m−1, d, ...)` 构造，与 `todayStr()` /
 *   `todayNumber()` / `dayOfLocalMs` 同一本地日历口径；运行地为 Asia/Shanghai（无夏令时）。
 *   DR-1 枚举 2026-01-01..2035-12-31 全部 3,652 个本地日的「前一日 23:59:59.999 →
 *   今日 00:00:00.000」日界；其中含闰日 2028-02-29 / 2032-02-29、两个无题日
 *   2027-06-26 / 2030-01-09 与跨月跨年边界。
 * - **奖励隔离**：`track` 同时驱动成就与主线（`progress.ts:394-402`），故每个场景在
 *   真 Pinia 里先把全部成就标为已达成、把主线下标推到链尾，使场景中**唯一**可能
 *   改变资源的通道是日课结算（`checkDaily`）；另以「日课已成」提示条计数作第二证据。
 * - **日课板**：常规 `DAILY_TASKS`（8 条）与满级 `dailyTasksFor(true)`（`d_break`
 *   换成 `d_soul`，仍 8 条）；满级档用 `player.major=MAX_MAJOR, sub=SUB_LEVELS−1`
 *   的真 store 状态激活 `atMaxRealm`。
 * - **F84 应战域**：玩家真仙 15 境（`endgameUnlocked()` 为真、应战可清场）、已择
 *   `sword` 道途、道源足额；固定有题日 2027-06-25 / 2027-06-27 / 2027-06-28 /
 *   2028-02-29 / 2030-01-08 等（来自日期种子 + 当前数据表的确定性裁判）。
 * - **父版本差分**：`3824e53f` 的两段决定判据的代码逐字转录为本地函数
 *   （`parentTrack` / `parentUndertakeDaily`），交同一份最小反例；不依赖运行时 `git`。
 *
 * 产品源码、既有 spec 均未修改；判据全部走公开导出函数与真 Pinia。
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { CounterKey } from "@/types";
import { resetPinia } from "@/test/specKit";
import { ACHIEVEMENTS } from "@/data/achievements";
import { MAIN_QUESTS } from "@/data/quests";
import { DAILY_TASKS, dailyTasksFor, type DailyTaskDef } from "@/data/quests";
import { SUB_LEVELS } from "@/data/constants";
import { MAX_MAJOR } from "@/data/realms";
import { useEndgameStore } from "@/stores/endgame";
import { usePlayerStore } from "@/stores/player";
import { useQuestsStore } from "@/stores/quests";
import { useResourcesStore } from "@/stores/resources";
import { useUiStore } from "@/stores/ui";
import { CHALLENGE_ENTRY_COST, undertakeChallenge } from "@/core/challenge";
import { todayChallenge, todayNumber, undertakeDaily } from "@/core/dailyChallenge";
import {
  dailyRowsOf,
  dailyShapeOf,
  dailyStateOf,
  dailyTaskDef,
  settleDailies,
} from "@/core/engineDailies";
import { recordMilestone } from "@/core/identity";
import { grantReward, rolloverDailyIfNeeded, track } from "@/core/progress";
import type { DailyChallenge } from "@/core/dailyChallenge";
import { toNum } from "@/utils/gnum";
import { todayStr } from "@/utils/time";

const COUNTER_KEYS: CounterKey[] = [
  "kills",
  "battles",
  "breakthroughs",
  "breakthroughFails",
  "explores",
  "events",
  "equipsGained",
  "upgrades",
  "pillsUsed",
  "pillsCrafted",
  "pillsFailed",
  "gongfaLearned",
  "reincarnations",
  "tribulations",
  "decomposed",
  "soulsRefined",
  "offlineClaims",
  "bossKills",
  "buildingUpgrades",
];

/** 2026-01-01..2035-12-31 全部本地日（含 2028 / 2032 两个闰年） */
function tenYearDays(): Array<{ y: number; m: number; d: number }> {
  const out: Array<{ y: number; m: number; d: number }> = [];
  for (let y = 2026; y <= 2035; y += 1) {
    for (let m = 1; m <= 12; m += 1) {
      const last = new Date(y, m, 0).getDate();
      for (let d = 1; d <= last; d += 1) out.push({ y, m, d });
    }
  }
  return out;
}

function localMid(y: number, m: number, d: number, h = 0, mi = 0, s = 0, ms = 0): number {
  return new Date(y, m - 1, d, h, mi, s, ms).getTime();
}

function localNoon(day: number): number {
  const y = Math.floor(day / 10000);
  const m = Math.floor(day / 100) % 100;
  const d = day % 100;
  return localMid(y, m, d, 12);
}

const DR_DAYS = tenYearDays();

/** 独立于 todayStr 的期望日课日期串（todayStr 的格式是 Y-M-D，不补零） */
function expectedTodayStr(y: number, m: number, d: number): string {
  return `${y}-${m}-${d}`;
}

function resetAndIsolate(): void {
  resetPinia();
  const ui = useUiStore();
  void ui;
  const quests = useQuestsStore();
  // 关闭成就与主线这两条也会改资源的通道，场景里只剩日课结算会动资源
  quests.setAchieved(ACHIEVEMENTS.map((a) => a.id));
  quests.setMainIndex(MAIN_QUESTS.length);
}

function isolatedResources(): {
  stone: number;
  wudao: number;
  herb: number;
  ore: number;
  page: number;
  dust: number;
} {
  const r = useResourcesStore();
  return {
    stone: toNum(r.spiritStone),
    wudao: r.wudao,
    herb: r.herb,
    ore: r.ore,
    page: r.page,
    dust: r.dust,
  };
}

function dailyToastCount(name?: string): number {
  const text = name === undefined ? "日课已成" : `日课已成「${name}」`;
  return useUiStore().toasts.filter((t) => t.text.includes(text)).length;
}

function toastTexts(): string[] {
  return useUiStore().toasts.map((t) => t.text);
}

function setMaxRealm(): void {
  usePlayerStore().$patch({ major: MAX_MAJOR, sub: SUB_LEVELS - 1 });
}

/** 真 reachable 玩家：从炼气一路 advanceRealm 到 major 大境、sub 0 */
function celestialPlayer(major: number): void {
  const player = usePlayerStore();
  player.initCharacter("DR探针", { roots: [] } as never);
  for (let m = 0; m < major; m += 1) {
    for (let s = 0; s < SUB_LEVELS - 1; s += 1) player.advanceRealm();
    player.advanceRealm();
  }
}

function advanceMajors(player: ReturnType<typeof usePlayerStore>, from: number, to: number): void {
  for (let m = from; m < to; m += 1) {
    for (let s = 0; s < SUB_LEVELS - 1; s += 1) player.advanceRealm();
    player.advanceRealm();
  }
}

/** 固定有题日（2026–2035 抽样；每个都在 beforeAll 里核过 todayChallenge 非空） */
const STALE_DAYS = [
  20260115, 20260701, 20270624, 20270625, 20270627, 20270628, 20280229, 20300108, 20300110,
  20351231,
];
const TODAY_DAYS = [20260116, 20260702, 20270626, 20270628, 20280301, 20300109, 20310101, 20351231];
const CLEAR_DAYS = [20270625, 20270627, 20270628, 20280229, 20351231];
const CHALLENGE_CACHE = new Map<number, DailyChallenge>();

function challengeOf(day: number): DailyChallenge {
  const hit = CHALLENGE_CACHE.get(day);
  if (!hit) throw new Error(`fixture day ${day} is not in the prepared challenge cache`);
  return hit;
}

beforeAll(() => {
  for (const day of STALE_DAYS) {
    const challenge = todayChallenge(day);
    expect(
      challenge,
      `固定有题日 ${day} 的 todayChallenge 不应为 null（数据漂移时更新样本）`,
    ).not.toBeNull();
    if (challenge) CHALLENGE_CACHE.set(day, challenge);
  }
  expect(CHALLENGE_CACHE.size, "有题样本日数").toBe(STALE_DAYS.length);
});

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("日课先换期与跨日旧题拒绝（DR 组）", () => {
  it("DR-1 任意本地日跨零点：首笔 track 先翻日、base 停在昨日、本次只计入今日且昨日未完成不发赏", () => {
    const tasks = DAILY_TASKS;
    const taskCounts = new Map<string, number>();
    let transitions = 0;
    let noRewardCases = 0;
    let todayRewardCases = 0;
    const seenDates = new Set<string>();
    const specialDates = new Set(["2026-1-1", "2028-2-29", "2032-2-29", "2035-12-31"]);

    for (let i = 0; i < DR_DAYS.length; i += 1) {
      const { y, m, d } = DR_DAYS[i]!;
      const mid = localMid(y, m, d);
      const todayExpected = expectedTodayStr(y, m, d);
      const task = tasks[i % tasks.length]!;
      const prior = task.target - 1;

      resetAndIsolate();
      const quests = useQuestsStore();
      const ui = useUiStore();
      vi.setSystemTime(mid - 1); // 前一日 23:59:59.999
      rolloverDailyIfNeeded();
      expect(quests.daily.date, `${todayExpected} 前一日换期`).toBe(todayStr());
      expect(quests.daily.date, `${todayExpected} 前一日不应已是今日`).not.toBe(todayExpected);
      if (prior > 0) track(task.counterKey, prior);
      expect(
        quests.daily.done,
        `${todayExpected} 昨日仅 ${prior}/${task.target}，不应提前结算 ${task.id}`,
      ).not.toContain(task.id);
      const countersBefore = { ...quests.counters };
      const resourcesBefore = isolatedResources();
      const toastsBefore = dailyToastCount();

      vi.setSystemTime(mid); // 今日 00:00:00.000
      expect(todayStr(), `本地零点日号 ${todayExpected}`).toBe(todayExpected);
      track(task.counterKey, 1);

      expect(quests.daily.date, `${todayExpected} 首笔 track 后日课板日期`).toBe(todayExpected);
      expect(quests.daily.date, `${todayExpected} 应与 todayStr 同口径`).toBe(todayStr());
      expect(quests.daily.base, `${todayExpected} base 必须是昨日结束计数（不含本次 +1）`).toEqual(
        countersBefore,
      );
      expect(
        quests.counters[task.counterKey] ?? 0,
        `${todayExpected} 计数器不清零且包含本次 +1`,
      ).toBe((countersBefore[task.counterKey] ?? 0) + 1);

      const rows = dailyRowsOf(dailyStateOf(quests.daily), quests.counters, false);
      const row = rows.find((r) => r.id === task.id);
      expect(row, `${todayExpected} 今日日课板应有 ${task.id}`).toBeDefined();
      expect(row!.progress, `${todayExpected} 本次 +1 计入今日进度`).toBe(1);
      expect(row!.done, `${todayExpected} 只有 n≥target 时今日才结算`).toBe(task.target === 1);
      expect(quests.daily.done.includes(task.id), `${todayExpected} 今日 done`).toBe(
        task.target === 1,
      );

      if (task.target === 1) {
        // 昨天 0/1，今天这一次本就会完成「今天」的同一任务：必须落在今日板上恰好一次
        expect(quests.daily.done, `${todayExpected} 今日任务恰结算一次`).toEqual([task.id]);
        expect(
          isolatedResources(),
          `${todayExpected} 今日任务应发赏（而不是静默吞掉）`,
        ).not.toEqual(resourcesBefore);
        expect(
          dailyToastCount(task.name) - toastsBefore,
          `${todayExpected} 今日发赏提示恰一次`,
        ).toBe(1);
        todayRewardCases += 1;
      } else {
        expect(quests.daily.done, `${todayExpected} 昨日 14/15 不许被今天 1 只补完`).toEqual([]);
        expect(isolatedResources(), `${todayExpected} 昨日未完成不许发赏`).toEqual(resourcesBefore);
        expect(
          ui.toasts.filter((t) => t.text.includes("日课已成")).length,
          `${todayExpected} 不许出现「日课已成」提示`,
        ).toBe(toastsBefore);
        noRewardCases += 1;
      }

      taskCounts.set(task.id, (taskCounts.get(task.id) ?? 0) + 1);
      transitions += 1;
      seenDates.add(todayExpected);
    }

    expect(transitions, "2026–2035 本地日界数（含两个闰年）").toBe(3652);
    expect(taskCounts.size, "8 条日课在扫描中全部轮转").toBe(8);
    for (const task of tasks) {
      expect(taskCounts.get(task.id) ?? 0, `${task.id} 轮转覆盖下限`).toBeGreaterThanOrEqual(400);
    }
    expect(noRewardCases, "target>1 的昨日未完成场景").toBe(2282);
    expect(todayRewardCases, "target=1 的今日结算场景").toBe(1370);
    expect(noRewardCases + todayRewardCases, "两类场景之和 = 日界数").toBe(transitions);
    for (const label of specialDates) {
      expect(seenDates.has(label), `扫描域包含 ${label}`).toBe(true);
    }
    expect(seenDates.size, "枚举到不同日期串的数量").toBe(3652);
  });

  it("DR-2 基准快照覆盖全部 19 个 CounterKey，首笔 track 可为任意键且今日进度只由本次增量决定", () => {
    const boundaryDates: Array<[number, number, number]> = [
      [2026, 1, 1],
      [2026, 3, 1],
      [2026, 12, 31],
      [2027, 1, 1],
      [2027, 3, 1],
      [2027, 6, 26],
      [2027, 6, 27],
      [2028, 2, 29],
      [2028, 3, 1],
      [2030, 1, 9],
      [2030, 1, 10],
      [2035, 12, 31],
    ];
    const dailyKeys = new Set<string>(DAILY_TASKS.map((t) => t.counterKey));
    let cases = 0;
    let rowsChecked = 0;
    let baseKeyTotal = 0;
    const keyCoverage = new Map<string, number>();

    for (const [y, m, d] of boundaryDates) {
      const mid = localMid(y, m, d);
      const todayExpected = expectedTodayStr(y, m, d);
      for (let keyIndex = 0; keyIndex < COUNTER_KEYS.length; keyIndex += 1) {
        const key = COUNTER_KEYS[keyIndex]!;
        resetAndIsolate();
        const quests = useQuestsStore();

        vi.setSystemTime(mid - 1);
        // 昨日结束时的整本计数器：19 个键各取不同非零值
        for (let i = 0; i < COUNTER_KEYS.length; i += 1) {
          quests.inc(COUNTER_KEYS[i]!, 5 + i);
        }
        const countersBefore = { ...quests.counters };
        expect(Object.keys(countersBefore), `${todayExpected} 昨日键数`).toHaveLength(19);
        rolloverDailyIfNeeded();
        expect(quests.daily.date, `${todayExpected} 昨日换期`).toBe(todayStr());

        vi.setSystemTime(mid);
        const n = (keyIndex % 4) + 1;
        track(key, n);

        expect(quests.daily.date, `${key} @ ${todayExpected} 翻日`).toBe(todayExpected);
        expect(quests.daily.base, `${key} @ ${todayExpected} base 应为昨日整本计数器`).toEqual(
          countersBefore,
        );
        expect(Object.keys(quests.daily.base), `${key} @ ${todayExpected} base 键数`).toHaveLength(
          19,
        );
        const expectedCounters = { ...countersBefore, [key]: (countersBefore[key] ?? 0) + n };
        expect(quests.counters, `${key} @ ${todayExpected} 全部计数器`).toEqual(expectedCounters);

        const rows = dailyRowsOf(dailyStateOf(quests.daily), quests.counters, false);
        expect(rows, `${todayExpected} 常规日课板行数`).toHaveLength(DAILY_TASKS.length);
        for (const row of rows) {
          const matches = row.counterKey === key;
          expect(row.progress, `${key} @ ${todayExpected} ${row.id} 今日进度只看本次 n=${n}`).toBe(
            matches ? Math.min(row.target, n) : 0,
          );
          expect(row.done, `${key} @ ${todayExpected} ${row.id} 今日结算判据`).toBe(
            matches && n >= row.target,
          );
          rowsChecked += 1;
        }
        // 非日课键（如 events / battles）也必须在今日全 0、done 全假
        if (!dailyKeys.has(key)) {
          expect(
            rows.every((r) => r.progress === 0 && !r.done),
            `${key} 不应推进任何日课`,
          ).toBe(true);
        }
        baseKeyTotal += Object.keys(quests.daily.base).length;
        keyCoverage.set(key, (keyCoverage.get(key) ?? 0) + 1);
        cases += 1;
      }
    }

    expect(cases, "19 键 × 12 个边界日").toBe(19 * 12);
    expect(baseKeyTotal, "每格 base 均含 19 键").toBe(19 * 228);
    expect(keyCoverage.size, "19 个 CounterKey 全部覆盖").toBe(19);
    for (const key of COUNTER_KEYS) {
      expect(keyCoverage.get(key) ?? 0, `${key} 边界日覆盖`).toBe(12);
    }
    expect(rowsChecked, "日课行检查下限").toBe(228 * DAILY_TASKS.length);
    expect(rowsChecked, "日课行检查下限（数量守卫）").toBeGreaterThanOrEqual(1800);
  });

  it("DR-3 两个日课板 × 昨日计数 × n 网格：昨日未完成不发赏，今日进度只由 n 决定且恰在 n≥target 结算一次", () => {
    const boards: Array<{ label: string; atMax: boolean; tasks: DailyTaskDef[] }> = [
      { label: "常规板", atMax: false, tasks: dailyTasksFor(false) },
      { label: "满级板", atMax: true, tasks: dailyTasksFor(true) },
    ];
    const prevMs = localMid(2026, 12, 31, 23, 59, 59, 999);
    const todayMs = localMid(2027, 1, 1);
    const todayExpected = "2027-1-1";
    let scenarios = 0;
    let rewardCases = 0;
    let noRewardCases = 0;
    let yesterdayRiskCases = 0;

    for (const board of boards) {
      for (const task of board.tasks) {
        const priorValues = task.target === 1 ? [0] : [0, task.target - 1];
        for (const c of priorValues) {
          for (let n = 1; n <= task.target + 2; n += 1) {
            resetAndIsolate();
            if (board.atMax) setMaxRealm();
            const quests = useQuestsStore();

            vi.setSystemTime(prevMs);
            rolloverDailyIfNeeded();
            if (c > 0) track(task.counterKey, c);
            expect(quests.daily.done, `${board.label}/${task.id} 昨日 c=${c} 未完成`).not.toContain(
              task.id,
            );
            const resourcesBefore = isolatedResources();
            const toastsBefore = dailyToastCount(task.name);

            vi.setSystemTime(todayMs);
            track(task.counterKey, n);

            const label = `${board.label}/${task.id} c=${c} n=${n}`;
            expect(quests.daily.date, `${label} 日期`).toBe(todayExpected);
            expect(quests.daily.base, `${label} base 停在昨日`).toEqual(
              c > 0 ? { [task.counterKey]: c } : {},
            );
            const rows = dailyRowsOf(dailyStateOf(quests.daily), quests.counters, board.atMax);
            const row = rows.find((r) => r.id === task.id);
            expect(row, `${label} 今日有该任务行`).toBeDefined();
            expect(row!.progress, `${label} 今日进度 = min(target,n)`).toBe(
              Math.min(task.target, n),
            );
            const settledToday = n >= task.target;
            expect(row!.done, `${label} 今日结算`).toBe(settledToday);
            expect(quests.daily.done.includes(task.id), `${label} done 记录`).toBe(settledToday);

            if (settledToday) {
              expect(quests.daily.done, `${label} 今日任务恰结算一次`).toEqual([task.id]);
              expect(isolatedResources(), `${label} 今日应发赏`).not.toEqual(resourcesBefore);
              expect(
                dailyToastCount(task.name) - toastsBefore,
                `${label} 今日「日课已成」恰一条`,
              ).toBe(1);
              rewardCases += 1;
            } else {
              expect(quests.daily.done, `${label} 未达阈值不发赏`).toEqual([]);
              expect(isolatedResources(), `${label} 未达阈值资源不变`).toEqual(resourcesBefore);
              expect(dailyToastCount(task.name) - toastsBefore, `${label} 未达阈值无提示`).toBe(0);
              noRewardCases += 1;
              if (c === task.target - 1 && n === 1) yesterdayRiskCases += 1;
            }
            scenarios += 1;
          }
        }
      }
    }

    expect(scenarios, "两板 × 任务 × c × n 网格规模").toBeGreaterThanOrEqual(140);
    expect(scenarios, "精确场景数").toBe(149);
    expect(rewardCases, "今日结算场景").toBe(75);
    expect(noRewardCases, "未结算场景").toBe(74);
    expect(yesterdayRiskCases, "昨日 差1（target>1）+ 今日 +1 场景").toBe(9);
    expect(rewardCases + noRewardCases, "两类场景之和").toBe(scenarios);
  });

  it("DR-4 换期与同日连续 track 幂等：base/done 不漂移、进度不倒退、每期至多一次奖励、计数器不清零", () => {
    const boards: Array<{ label: string; atMax: boolean; tasks: DailyTaskDef[] }> = [
      { label: "常规板", atMax: false, tasks: dailyTasksFor(false) },
      { label: "满级板", atMax: true, tasks: dailyTasksFor(true) },
    ];
    const dayMs = localMid(2027, 6, 25, 12);
    const todayExpected = "2027-6-25";
    let scenarios = 0;
    let trackCalls = 0;
    let settlements = 0;
    let duplicateRewardSteps = 0;
    let progressRegressions = 0;
    let rolloverCalls = 0;

    for (const board of boards) {
      for (const task of board.tasks) {
        resetAndIsolate();
        if (board.atMax) setMaxRealm();
        const quests = useQuestsStore();
        vi.setSystemTime(dayMs);
        rolloverDailyIfNeeded();
        rolloverDailyIfNeeded();
        rolloverCalls += 2;
        const base0 = { ...quests.daily.base };
        const label = `${board.label}/${task.id}`;
        expect(quests.daily.date, `${label} 起始日`).toBe(todayExpected);
        expect(quests.daily.base, `${label} 起始 base`).toEqual({});
        expect(quests.daily.done, `${label} 起始 done`).toEqual([]);

        let lastProgress = 0;
        let lastDone: string[] = [];
        for (let k = 1; k <= 3; k += 1) {
          const doneBefore = [...quests.daily.done];
          const resBefore = isolatedResources();
          const toastBefore = dailyToastCount(task.name);
          track(task.counterKey, 1);
          trackCalls += 1;

          expect(quests.daily.date, `${label} 第 ${k} 次`).toBe(todayExpected);
          expect(quests.daily.base, `${label} 第 ${k} 次 base 不漂移`).toEqual(base0);
          expect(quests.counters[task.counterKey] ?? 0, `${label} 第 ${k} 次计数器`).toBe(k);
          const row = dailyRowsOf(dailyStateOf(quests.daily), quests.counters, board.atMax).find(
            (r) => r.id === task.id,
          )!;
          const progress = Math.min(task.target, k);
          expect(row.progress, `${label} 第 ${k} 次进度`).toBe(progress);
          if (row.progress < lastProgress) progressRegressions += 1;
          lastProgress = row.progress;
          expect(row.done, `${label} 第 ${k} 次 done`).toBe(k >= task.target);
          expect(quests.daily.done.includes(task.id), `${label} 第 ${k} 次 done 记录`).toBe(
            k >= task.target,
          );
          const wasSettled = doneBefore.includes(task.id);
          const nowSettled = quests.daily.done.includes(task.id);
          if (!wasSettled && nowSettled) {
            settlements += 1;
            expect(isolatedResources(), `${label} 第 ${k} 次首次结算应发赏`).not.toEqual(resBefore);
            expect(dailyToastCount(task.name) - toastBefore, `${label} 第 ${k} 次提示恰一条`).toBe(
              1,
            );
          } else {
            expect(isolatedResources(), `${label} 第 ${k} 次无重复发赏`).toEqual(resBefore);
            expect(dailyToastCount(task.name) - toastBefore, `${label} 第 ${k} 次无重复提示`).toBe(
              0,
            );
            if (wasSettled) duplicateRewardSteps += 1;
          }
          lastDone = [...quests.daily.done];
        }

        // 同日显式重复换期：不动 base/done/计数器/资源
        const resBeforeRollover = isolatedResources();
        const counterBeforeRollover = quests.counters[task.counterKey] ?? 0;
        rolloverDailyIfNeeded();
        rolloverDailyIfNeeded();
        rolloverCalls += 2;
        expect(quests.daily.date, `${label} 重复换期后日期`).toBe(todayExpected);
        expect(quests.daily.base, `${label} 重复换期后 base`).toEqual(base0);
        expect(quests.daily.done, `${label} 重复换期后 done`).toEqual(lastDone);
        expect(quests.counters[task.counterKey] ?? 0, `${label} 重复换期不动计数器`).toBe(
          counterBeforeRollover,
        );
        expect(isolatedResources(), `${label} 重复换期不动资源`).toEqual(resBeforeRollover);

        // 一次性推到结算（若 1..3 已结算则这次不得再发）
        const wasSettledBeforeBurst = quests.daily.done.includes(task.id);
        const resBeforeBurst = isolatedResources();
        const toastBeforeBurst = dailyToastCount(task.name);
        track(task.counterKey, task.target);
        trackCalls += 1;
        expect(quests.daily.done.includes(task.id), `${label} 推满后应结算`).toBe(true);
        if (wasSettledBeforeBurst) {
          expect(isolatedResources(), `${label} 已结算后再推满不重复发`).toEqual(resBeforeBurst);
          expect(dailyToastCount(task.name) - toastBeforeBurst, `${label} 无重复提示`).toBe(0);
          duplicateRewardSteps += 1;
        } else {
          settlements += 1;
          expect(isolatedResources(), `${label} 首次推满发赏`).not.toEqual(resBeforeBurst);
          expect(dailyToastCount(task.name) - toastBeforeBurst, `${label} 首次推满提示一条`).toBe(
            1,
          );
        }

        // 结算后再连按 5 次 track + 2 次换期：不发、不倒退、不重置
        const doneAfterSettle = [...quests.daily.done];
        const resAfterSettle = isolatedResources();
        const counterAfterSettle = quests.counters[task.counterKey] ?? 0;
        for (let j = 0; j < 5; j += 1) {
          track(task.counterKey, 1);
          trackCalls += 1;
          if (j === 2) {
            rolloverDailyIfNeeded();
            rolloverCalls += 1;
          }
        }
        expect(quests.daily.date, `${label} 连按后日期`).toBe(todayExpected);
        expect(quests.daily.base, `${label} 连按后 base`).toEqual(base0);
        expect(quests.daily.done, `${label} 连按后 done`).toEqual(doneAfterSettle);
        expect(
          quests.daily.done.filter((id) => id === task.id),
          `${label} 本期只记一次`,
        ).toHaveLength(1);
        expect(isolatedResources(), `${label} 连按不重复发赏`).toEqual(resAfterSettle);
        expect(dailyToastCount(task.name), `${label} 全期提示总数`).toBe(1);
        expect(quests.counters[task.counterKey] ?? 0, `${label} 计数器不清零`).toBe(
          counterAfterSettle + 5,
        );
        expect(quests.daily.base, `${label} base 深等`).toEqual(base0);
        scenarios += 1;
      }
    }

    expect(scenarios, "两板 × 每条任务").toBe(16);
    expect(trackCalls, "track 调用总数").toBe(144);
    expect(rolloverCalls, "换期调用总数").toBe(80);
    expect(settlements, "每格恰好一次结算 = 16").toBe(16);
    expect(duplicateRewardSteps, "已结算后再 track 的步数（全部零发赏）").toBe(33);
    expect(progressRegressions, "进度倒退次数").toBe(0);
  });

  it("DR-5 换期后每期独立：昨日已完成清空 done、基准抬到昨日计数，今日重新攒满只再发一次", () => {
    const boards: Array<{ label: string; atMax: boolean; tasks: DailyTaskDef[] }> = [
      { label: "常规板", atMax: false, tasks: dailyTasksFor(false) },
      { label: "满级板", atMax: true, tasks: dailyTasksFor(true) },
    ];
    const pairs: Array<{
      prev: [number, number, number];
      next: [number, number, number];
      nextStr: string;
      label: string;
    }> = [
      { prev: [2026, 12, 31], next: [2027, 1, 1], nextStr: "2027-1-1", label: "跨年" },
      {
        prev: [2027, 6, 25],
        next: [2027, 6, 26],
        nextStr: "2027-6-26",
        label: "次日无题日",
      },
      { prev: [2027, 6, 25], next: [2027, 6, 29], nextStr: "2027-6-29", label: "跨多日" },
    ];
    let scenarios = 0;
    let periodSettlements = 0;
    let duplicateRewards = 0;

    for (const board of boards) {
      for (const task of board.tasks) {
        for (const pair of pairs) {
          resetAndIsolate();
          if (board.atMax) setMaxRealm();
          const quests = useQuestsStore();
          const label = `${board.label}/${task.id}/${pair.label}(${pair.nextStr})`;
          const prevMs = localMid(...pair.prev, 9);
          const nextMs = localMid(...pair.next);

          // 第 1 期：今日已结算一次
          vi.setSystemTime(prevMs);
          rolloverDailyIfNeeded();
          track(task.counterKey, task.target);
          expect(quests.daily.done.includes(task.id), `${label} 第 1 期已结算`).toBe(true);
          expect(dailyToastCount(task.name), `${label} 第 1 期提示`).toBe(1);
          const resDay1 = isolatedResources();
          periodSettlements += 1;

          // 跨零点：第一笔 track 必须先把日课板翻到新一期
          vi.setSystemTime(nextMs);
          track(task.counterKey, 1);
          expect(quests.daily.date, `${label} 次日日期`).toBe(pair.nextStr);
          expect(quests.daily.base, `${label} 次日 base 为昨日结束计数`).toEqual({
            [task.counterKey]: task.target,
          });
          expect(quests.counters[task.counterKey] ?? 0, `${label} 次日计数器`).toBe(
            task.target + 1,
          );
          const rowFirst = dailyRowsOf(
            dailyStateOf(quests.daily),
            quests.counters,
            board.atMax,
          ).find((r) => r.id === task.id)!;
          expect(rowFirst.progress, `${label} 次日首笔只计入今日 1`).toBe(1);
          if (task.target === 1) {
            // target=1：次日这一笔本身又完成今日任务（新一期允许，且只此一次）
            expect(quests.daily.done, `${label} 次日 target=1 立即结算`).toEqual([task.id]);
            expect(isolatedResources(), `${label} 次日再发一次`).not.toEqual(resDay1);
            expect(dailyToastCount(task.name), `${label} 两期提示数`).toBe(2);
            periodSettlements += 1;
          } else {
            expect(quests.daily.done, `${label} 次日未够不发`).toEqual([]);
            expect(isolatedResources(), `${label} 次日未够资源不变`).toEqual(resDay1);
            expect(dailyToastCount(task.name), `${label} 次日未够提示不变`).toBe(1);

            // 补足今日剩余进度：新一期恰结算一次
            track(task.counterKey, task.target - 1);
            expect(quests.daily.done, `${label} 次日补满结算`).toEqual([task.id]);
            const resDay2 = isolatedResources();
            expect(resDay2, `${label} 次日补满发赏`).not.toEqual(resDay1);
            expect(dailyToastCount(task.name), `${label} 两期各一次提示`).toBe(2);
            periodSettlements += 1;

            track(task.counterKey, 1);
            rolloverDailyIfNeeded();
            rolloverDailyIfNeeded();
            expect(quests.daily.done, `${label} 次日再按不重复`).toEqual([task.id]);
            expect(isolatedResources(), `${label} 次日再按不重复发`).toEqual(resDay2);
            expect(dailyToastCount(task.name), `${label} 次日总提示仍为 2`).toBe(2);
            if (isolatedResources().wudao !== resDay2.wudao) duplicateRewards += 1;
          }
          expect(quests.daily.date, `${label} 最终日期`).toBe(pair.nextStr);
          expect(quests.daily.base, `${label} 最终 base`).toEqual({
            [task.counterKey]: task.target,
          });
          scenarios += 1;
        }
      }
    }

    expect(scenarios, "两板 × 8 任务 × 3 种跨期（跨年 / 次日 / 跨多日）").toBe(48);
    expect(periodSettlements, "两期各结算一次的完整期数 = 96").toBe(96);
    expect(duplicateRewards, "重复发赏计数").toBe(0);
  });

  it("DR-6 F84 跨日旧题门：返回 null、不扣道源、不发赏、不改 dailyDoneDay 与账本，且先于「今日已了」门", () => {
    let pairs = 0;
    let cases = 0;
    const doneStates = (staleDay: number, todayDay: number): Array<number | null> => [
      null,
      staleDay,
      todayDay,
      20250101,
    ];

    for (const staleDay of STALE_DAYS) {
      const stale = challengeOf(staleDay);
      expect(stale.day, `缓存题日 ${staleDay}`).toBe(staleDay);
      for (const todayDay of TODAY_DAYS) {
        if (todayDay === staleDay) continue;
        pairs += 1;
        for (const initialDone of doneStates(staleDay, todayDay)) {
          resetPinia();
          const ui = useUiStore();
          const player = usePlayerStore();
          player.initCharacter("DR探针", { roots: [] } as never);
          player.$patch({ major: 15, sub: 0 });
          const endgame = useEndgameStore();
          endgame.chooseDao("sword");
          endgame.addDaoSource(1000);
          if (initialDone !== null) endgame.markDailyDone(initialDone);
          vi.setSystemTime(localNoon(todayDay));
          expect(todayNumber(), `今日日号 ${todayDay}`).toBe(todayDay);
          expect(stale.day, "旧题日号必须与今日不同").not.toBe(todayNumber());
          const resBefore = isolatedResources();

          const label = `stale=${staleDay} today=${todayDay} done=${String(initialDone)}`;
          const result = undertakeDaily(stale);
          expect(result, `${label} 旧题必须返回 null`).toBeNull();
          expect(endgame.daoPath, `${label} 道途不被清`).toBe("sword");
          expect(endgame.daoSource, `${label} 不扣门票也不发赏`).toBe(1000);
          expect(endgame.dailyDoneDay, `${label} 不改 dailyDoneDay`).toBe(initialDone);
          expect(endgame.milestones, `${label} 不记里程碑`).toEqual([]);
          expect(endgame.marks, `${label} 不落道痕`).toEqual([]);
          expect(endgame.records, `${label} 不写极限纪录`).toEqual({});
          expect(isolatedResources(), `${label} 资源不变`).toEqual(resBefore);
          expect(
            toastTexts().some((t) => t.includes("今日天道已换题,旧题作废")),
            `${label} 旧题提示`,
          ).toBe(true);
          expect(
            toastTexts().some((t) => t.includes("今日天道已了")),
            `${label} 旧题门必须早于「今日已了」门`,
          ).toBe(false);
          expect(
            toastTexts().some((t) => t.includes("功成") || t.includes("未竟")),
            `${label} 不得进入战斗结算`,
          ).toBe(false);
          expect(
            ui.toasts.some((t) => t.text.includes("道源不足")),
            `${label} 不得走到扣费失败分支`,
          ).toBe(false);
          cases += 1;
        }
      }
    }

    expect(pairs, "10 个旧题日 × 8 个今日（剔除相等）").toBe(78);
    expect(cases, "78 对 × 4 个初始完成日").toBe(312);
    expect(cases, "扫描规模下限").toBeGreaterThanOrEqual(300);
  });

  it("DR-7 F84 未过度拦截：同日题首次应战一次、二次被拒；换日再战一次且 first_daily 只记一次", () => {
    let sameDayCases = 0;
    let pairCases = 0;
    const rewards: number[] = [];

    for (const day of CLEAR_DAYS) {
      resetAndIsolate();
      const ui = useUiStore();
      celestialPlayer(15);
      const endgame = useEndgameStore();
      endgame.chooseDao("sword");
      endgame.addDaoSource(1000);
      vi.setSystemTime(localNoon(day));
      const daily = todayChallenge(day);
      expect(daily, `固定有题日 ${day}`).not.toBeNull();
      expect(daily!.day, `日题 day=${day}`).toBe(day);
      const reward = daily!.verdict.reward;
      rewards.push(reward);

      const first = undertakeDaily(daily!);
      expect(first, `${day} 同日题应可应战`).not.toBeNull();
      expect(first!.report.cleared, `${day} 真仙 15 境应可清场`).toBe(true);
      expect(first!.rewardDaoSource, `${day} 发赏额 = verdict.reward`).toBe(reward);
      expect(endgame.daoSource, `${day} 扣 15 发赏`).toBe(1000 - CHALLENGE_ENTRY_COST + reward);
      expect(endgame.dailyDoneDay, `${day} 记当日`).toBe(day);
      expect(
        endgame.milestones.map((m) => m.id),
        `${day} 只记 first_daily`,
      ).toEqual(["first_daily"]);
      expect(endgame.records, `${day} 不写自写挑战纪录`).toEqual({});
      expect(endgame.marks, `${day} 不落道痕`).toEqual([]);
      expect(
        ui.toasts.some((t) => t.text.includes("今日《今日天道》功成")),
        `${day} 功成提示`,
      ).toBe(true);

      const afterFirst = {
        daoSource: endgame.daoSource,
        dailyDoneDay: endgame.dailyDoneDay,
        milestones: JSON.stringify(endgame.milestones),
        marks: JSON.stringify(endgame.marks),
        records: JSON.stringify(endgame.records),
        res: isolatedResources(),
        toasts: JSON.stringify(toastTexts()),
      };
      const second = undertakeDaily(daily!);
      expect(second, `${day} 同日第二次必须返回 null`).toBeNull();
      expect(endgame.daoSource, `${day} 二次不扣不发`).toBe(afterFirst.daoSource);
      expect(endgame.dailyDoneDay, `${day} 二次不改完成日`).toBe(afterFirst.dailyDoneDay);
      expect(JSON.stringify(endgame.milestones), `${day} 二次不改里程碑`).toBe(
        afterFirst.milestones,
      );
      expect(JSON.stringify(endgame.marks), `${day} 二次不改道痕`).toBe(afterFirst.marks);
      expect(JSON.stringify(endgame.records), `${day} 二次不改纪录`).toBe(afterFirst.records);
      expect(isolatedResources(), `${day} 二次资源不变`).toEqual(afterFirst.res);
      expect(
        toastTexts().filter((t) => t.includes("今日《今日天道》功成")).length,
        `${day} 功成提示只一条`,
      ).toBe(1);
      expect(
        toastTexts().some((t) => t.includes("今日天道已了,明日再会")),
        `${day} 二次提示明日再会`,
      ).toBe(true);
      expect(ui.toasts.length, `${day} 提示条非空`).toBeGreaterThan(0);
      sameDayCases += 1;
    }

    const dayPairs: Array<[number, number]> = [
      [20270624, 20270625],
      [20270627, 20270628],
    ];
    for (const [day1, day2] of dayPairs) {
      resetAndIsolate();
      celestialPlayer(15);
      const endgame = useEndgameStore();
      endgame.chooseDao("sword");
      endgame.addDaoSource(1000);
      vi.setSystemTime(localNoon(day1));
      const d1 = todayChallenge(day1)!;
      const r1 = undertakeDaily(d1);
      expect(r1!.report.cleared, `${day1} 换日序列首日应清场`).toBe(true);
      const resAfterDay1 = endgame.daoSource;
      expect(resAfterDay1, `${day1} 首日账`).toBe(1000 - CHALLENGE_ENTRY_COST + d1.verdict.reward);
      expect(
        endgame.milestones.map((m) => m.id),
        `${day1} 首日里程碑`,
      ).toEqual(["first_daily"]);

      vi.setSystemTime(localNoon(day2));
      const d2 = todayChallenge(day2)!;
      expect(d2.day, `${day2} 新题 day`).toBe(day2);
      const r2 = undertakeDaily(d2);
      expect(r2, `${day2} 昨日已成不挡今日`).not.toBeNull();
      expect(r2!.report.cleared, `${day2} 次日应清场`).toBe(true);
      expect(endgame.daoSource, `${day2} 两日账本`).toBe(
        1000 - 2 * CHALLENGE_ENTRY_COST + d1.verdict.reward + d2.verdict.reward,
      );
      expect(endgame.dailyDoneDay, `${day2} 完成日推进`).toBe(day2);
      expect(
        endgame.milestones.filter((m) => m.id === "first_daily"),
        `${day2} first_daily 只记一次`,
      ).toHaveLength(1);
      expect(endgame.marks, `${day2} 不落道痕`).toEqual([]);
      expect(endgame.records, `${day2} 不写自写纪录`).toEqual({});
      expect(undertakeDaily(d2), `${day2} 次日第二次仍被拒`).toBeNull();
      pairCases += 1;
    }

    expect(sameDayCases, "同日应战样本日数").toBe(CLEAR_DAYS.length);
    expect(sameDayCases, "同日样本下限").toBeGreaterThanOrEqual(5);
    expect(pairCases, "连续两日换日样本对").toBe(2);
    expect(rewards.length, "奖励读数条数").toBe(CLEAR_DAYS.length);
    expect(new Set(rewards).size, "样本日的赏额应覆盖不同值").toBeGreaterThan(1);
  });

  it("DR-8 未择道途时 undertakeDaily 不扣不发、不标记完成且只提示未择道途；同条件择道后正对照可成", () => {
    const days = [20270625, 20270627, 20280229, 20300108];
    const sources = [0, CHALLENGE_ENTRY_COST - 1, CHALLENGE_ENTRY_COST, 1000];
    let cases = 0;

    for (const day of days) {
      for (const source of sources) {
        resetAndIsolate();
        const player = usePlayerStore();
        celestialPlayer(15);
        const endgame = useEndgameStore();
        endgame.addDaoSource(source);
        vi.setSystemTime(localNoon(day));
        const daily = todayChallenge(day);
        expect(daily, `固定有题日 ${day}`).not.toBeNull();
        const resBefore = isolatedResources();
        const label = `${day} source=${source}`;

        const result = undertakeDaily(daily!);
        expect(result, `${label} 未择道途返回 null`).toBeNull();
        expect(endgame.daoPath, `${label} 道途仍为空`).toBeNull();
        expect(endgame.daoSource, `${label} 不扣不发`).toBe(source);
        expect(endgame.dailyDoneDay, `${label} 不标记完成`).toBeNull();
        expect(endgame.milestones, `${label} 不记里程碑`).toEqual([]);
        expect(endgame.marks, `${label} 不落道痕`).toEqual([]);
        expect(endgame.records, `${label} 不写纪录`).toEqual({});
        expect(isolatedResources(), `${label} 资源不变`).toEqual(resBefore);
        expect(toastTexts(), `${label} 未择道途应只提示一句`).toEqual([
          "尚未择定道途,无法应战今日天道",
        ]);
        expect(player.major, `${label} 玩家状态未被结算改写`).toBe(15);
        cases += 1;
      }
    }

    // 正对照：同一份 15 境 / 1000 道源 / 同日题，只补 chooseDao ⇒ 可应战并清场
    resetAndIsolate();
    celestialPlayer(15);
    const endgame = useEndgameStore();
    endgame.chooseDao("sword");
    endgame.addDaoSource(1000);
    vi.setSystemTime(localNoon(20270625));
    const daily = todayChallenge(20270625)!;
    const control = undertakeDaily(daily);
    expect(control, "择道后的正对照必须可应战").not.toBeNull();
    expect(control!.report.cleared, "正对照应清场").toBe(true);
    expect(endgame.daoSource, "正对照账本").toBe(
      1000 - CHALLENGE_ENTRY_COST + daily.verdict.reward,
    );
    expect(endgame.dailyDoneDay, "正对照记完成日").toBe(20270625);

    expect(days.length, "未择道途样本日数").toBe(4);
    expect(sources.length, "道源档位数").toBe(4);
    expect(cases, "4 日 × 4 道源档位").toBe(16);
    expect(cases, "扫描规模下限").toBeGreaterThanOrEqual(16);
  });

  it("DR-9 同日失败不记完成、可自费重试；重试成功照赏且只记一次", () => {
    const days = [20270625, 20270627];
    let cases = 0;

    for (const day of days) {
      resetAndIsolate();
      const player = usePlayerStore();
      celestialPlayer(9);
      const endgame = useEndgameStore();
      endgame.chooseDao("sword");
      endgame.addDaoSource(1000);
      vi.setSystemTime(localNoon(day));
      const daily = todayChallenge(day)!;

      const failed = undertakeDaily(daily);
      expect(failed, `${day} 失败也返回战果`).not.toBeNull();
      expect(failed!.report.cleared, `${day} 真仙 9 境应未竟`).toBe(false);
      expect(failed!.rewardDaoSource, `${day} 失败不发赏`).toBe(0);
      expect(endgame.daoSource, `${day} 失败只扣门票`).toBe(1000 - CHALLENGE_ENTRY_COST);
      expect(endgame.dailyDoneDay, `${day} 失败不记完成日`).toBeNull();
      expect(endgame.milestones, `${day} 失败不记里程碑`).toEqual([]);
      expect(endgame.marks, `${day} 失败不落道痕`).toEqual([]);
      expect(endgame.records, `${day} 失败不写纪录`).toEqual({});
      expect(
        toastTexts().some((t) => t.includes("未竟")),
        `${day} 失败提示`,
      ).toBe(true);

      advanceMajors(player, 9, 15);
      const retried = undertakeDaily(daily);
      expect(retried, `${day} 同日可自费重试`).not.toBeNull();
      expect(retried!.report.cleared, `${day} 升境后重试应清场`).toBe(true);
      expect(retried!.rewardDaoSource, `${day} 重试照赏`).toBe(daily.verdict.reward);
      expect(endgame.daoSource, `${day} 两次门票 + 一次赏`).toBe(
        1000 - 2 * CHALLENGE_ENTRY_COST + daily.verdict.reward,
      );
      expect(endgame.dailyDoneDay, `${day} 成功后记完成日`).toBe(day);
      expect(
        endgame.milestones.map((m) => m.id),
        `${day} 首次 daily 里程碑`,
      ).toEqual(["first_daily"]);
      expect(endgame.marks, `${day} 成功不落道痕`).toEqual([]);
      expect(endgame.records, `${day} 成功不写自纪录`).toEqual({});

      const afterSuccess = {
        daoSource: endgame.daoSource,
        res: isolatedResources(),
        toasts: dailyToastCount(),
      };
      const third = undertakeDaily(daily);
      expect(third, `${day} 成功后同日再战被拒`).toBeNull();
      expect(endgame.daoSource, `${day} 三次不扣不发`).toBe(afterSuccess.daoSource);
      expect(isolatedResources(), `${day} 三次资源不变`).toEqual(afterSuccess.res);
      expect(endgame.dailyDoneDay, `${day} 完成日不变`).toBe(day);
      expect(endgame.milestones, `${day} 里程碑不变`).toHaveLength(1);
      cases += 1;
    }

    expect(cases, "失败重试样本日数").toBe(2);
    expect(cases, "扫描规模下限").toBeGreaterThanOrEqual(2);
  });

  it("DR-10 F83 父版本差分：父 track 不先换期 ⇒ 昨日板被补完并发赏、日期停昨日，随后换期抹掉今日进度", () => {
    /**
     * 父版本 3824e53f 的 src/core/progress.ts:386-393（track）缺少 rolloverDailyIfNeeded()，
     * 且 :355-373（checkDaily）直接对当前 daily 板 settleDailies；此处逐字转录日课结算那一段。
     */
    function parentTrack(key: CounterKey, n: number): void {
      const quests = useQuestsStore();
      const player = usePlayerStore();
      quests.inc(key, n);
      const settled = settleDailies(dailyStateOf(quests.daily), quests.counters, player.atMaxRealm);
      if (settled.settled.length === 0) return;
      quests.setDailyState(dailyShapeOf(settled.state));
      for (const row of settled.settled) {
        const def = dailyTaskDef(row.task.id);
        if (!def) continue;
        grantReward(def.reward, true);
      }
    }

    const cases: Array<{ task: DailyTaskDef; prior: number }> = [
      { task: DAILY_TASKS.find((t) => t.id === "d_kill")!, prior: 14 },
      { task: DAILY_TASKS.find((t) => t.id === "d_up")!, prior: 2 },
      { task: DAILY_TASKS.find((t) => t.id === "d_pill")!, prior: 0 },
    ];
    const yesterdayStr = "2026-12-14";
    const todayExpected = "2026-12-15";
    const prevMs = localMid(2026, 12, 14, 23, 59, 0);
    const nextMs = localMid(2026, 12, 15, 0, 0, 5);
    let checked = 0;

    for (const { task, prior } of cases) {
      const label = `${task.id}(${prior}→${prior + 1}, target=${task.target})`;

      // 父版本：跨零点首笔 track 不换期
      resetAndIsolate();
      const parentQuests = useQuestsStore();
      vi.setSystemTime(prevMs);
      rolloverDailyIfNeeded();
      if (prior > 0) track(task.counterKey, prior);
      expect(parentQuests.daily.done, `${label} 父版本昨日未完成`).not.toContain(task.id);
      const parentResBefore = isolatedResources();
      vi.setSystemTime(nextMs);
      parentTrack(task.counterKey, 1);
      expect(parentQuests.daily.date, `${label} 父版本日期停在昨日`).toBe(yesterdayStr);
      expect(parentQuests.daily.done, `${label} 父版本把昨日板补完`).toContain(task.id);
      expect(isolatedResources(), `${label} 父版本发了昨日赏`).not.toEqual(parentResBefore);
      // 30s 周期换期随后才来：基准把本次增量算进昨日，今日进度被抹成 0
      rolloverDailyIfNeeded();
      expect(parentQuests.daily.date, `${label} 父版本周期换期后日期`).toBe(todayExpected);
      expect(parentQuests.daily.base[task.counterKey], `${label} 父版本 base 含今日增量`).toBe(
        prior + 1,
      );
      const parentRows = dailyRowsOf(
        dailyStateOf(parentQuests.daily),
        parentQuests.counters,
        false,
      );
      const parentRow = parentRows.find((r) => r.id === task.id)!;
      expect(parentRow.progress, `${label} 父版本今日进度被抹 0`).toBe(0);

      // 现实现：先换期再记数再结算
      resetAndIsolate();
      const quests = useQuestsStore();
      vi.setSystemTime(prevMs);
      rolloverDailyIfNeeded();
      if (prior > 0) track(task.counterKey, prior);
      const resBefore = isolatedResources();
      const toastBefore = dailyToastCount(task.name);
      vi.setSystemTime(nextMs);
      track(task.counterKey, 1);
      expect(quests.daily.date, `${label} 现实现日期为今日`).toBe(todayExpected);
      expect(quests.daily.base[task.counterKey] ?? 0, `${label} 现实现 base 停在昨日`).toBe(prior);
      const rows = dailyRowsOf(dailyStateOf(quests.daily), quests.counters, false);
      const row = rows.find((r) => r.id === task.id)!;
      expect(row.progress, `${label} 现实现今日进度 1`).toBe(1);
      if (task.target === 1) {
        expect(quests.daily.done, `${label} 现实现 target=1 今日本板结算`).toEqual([task.id]);
        expect(isolatedResources(), `${label} 现实现今日发赏`).not.toEqual(resBefore);
        expect(dailyToastCount(task.name) - toastBefore, `${label} 现实现今日提示`).toBe(1);
      } else {
        expect(quests.daily.done, `${label} 现实现昨日未完成不发`).toEqual([]);
        expect(isolatedResources(), `${label} 现实现昨日赏不发`).toEqual(resBefore);
        expect(dailyToastCount(task.name) - toastBefore, `${label} 现实现无日课提示`).toBe(0);
      }
      // 现实现里周期换期同日再调也不吞掉今日进度
      rolloverDailyIfNeeded();
      expect(quests.daily.date, `${label} 现实现周期换期后日期`).toBe(todayExpected);
      expect(quests.daily.base[task.counterKey] ?? 0, `${label} 现实现 base 不漂移`).toBe(prior);
      const afterRows = dailyRowsOf(dailyStateOf(quests.daily), quests.counters, false);
      expect(afterRows.find((r) => r.id === task.id)!.progress, `${label} 现实现进度保持 1`).toBe(
        1,
      );
      checked += 1;
    }

    expect(checked, "F83 父版本差分最小反例组数").toBe(3);
    expect(checked, "父版本差分下限").toBeGreaterThanOrEqual(3);
  });

  it("DR-11 F84 父版本差分：父 undertakeDaily 无日号门 ⇒ 旧题被受理、扣道源、发赏并写旧完成日；现实现拒绝", () => {
    /**
     * 父版本 3824e53f 的 src/core/dailyChallenge.ts:111-121（undertakeDaily）没有
     * `daily.day !== todayNumber()` 守卫；其余两段逐字转录（done 日门 + 应战 + 记完成）。
     */
    function parentUndertakeDaily(daily: DailyChallenge): ReturnType<typeof undertakeDaily> {
      const endgame = useEndgameStore();
      if (endgame.dailyDoneDay === daily.day) return null;
      const result = undertakeChallenge(daily.draft, daily.verdict, { isDaily: true });
      if (result?.report.cleared) {
        endgame.markDailyDone(daily.day);
        recordMilestone("first_daily");
      }
      return result || null;
    }

    const cases: Array<{ staleDay: number; todayDay: number }> = [
      { staleDay: 20270625, todayDay: 20270627 },
      { staleDay: 20270627, todayDay: 20270625 },
      { staleDay: 20270625, todayDay: 20270626 },
    ];
    let checked = 0;

    for (const { staleDay, todayDay } of cases) {
      const stale = challengeOf(staleDay);
      const label = `stale=${staleDay} today=${todayDay}`;
      const todayChallengeOfDay = todayChallenge(todayDay);

      // 父版本：旧题照常应战
      resetPinia();
      useUiStore();
      celestialPlayer(15);
      const parentEndgame = useEndgameStore();
      parentEndgame.chooseDao("sword");
      parentEndgame.addDaoSource(1000);
      vi.setSystemTime(localNoon(todayDay));
      expect(todayNumber(), `${label} 今日日号`).toBe(todayDay);
      expect(stale.day, `${label} 旧题日号`).not.toBe(todayNumber());
      const parentResult = parentUndertakeDaily(stale);
      expect(parentResult, `${label} 父版本受理旧题`).not.toBeNull();
      expect(parentResult!.report.cleared, `${label} 父版本清场`).toBe(true);
      expect(parentEndgame.daoSource, `${label} 父版本扣费发赏`).toBe(
        1000 - CHALLENGE_ENTRY_COST + stale.verdict.reward,
      );
      expect(parentEndgame.dailyDoneDay, `${label} 父版本把完成日写成旧日`).toBe(staleDay);
      expect(
        parentEndgame.milestones.map((m) => m.id),
        `${label} 父版本记里程碑`,
      ).toEqual(["first_daily"]);
      expect(parentEndgame.marks, `${label} 父版本不落道痕`).toEqual([]);
      expect(parentEndgame.records, `${label} 父版本不写纪录`).toEqual({});

      // 现实现：旧题拒绝；今日题（若有）仍可应战
      resetPinia();
      const ui = useUiStore();
      celestialPlayer(15);
      const endgame = useEndgameStore();
      endgame.chooseDao("sword");
      endgame.addDaoSource(1000);
      vi.setSystemTime(localNoon(todayDay));
      const rejected = undertakeDaily(stale);
      expect(rejected, `${label} 现实现拒绝旧题`).toBeNull();
      expect(endgame.daoSource, `${label} 现实现不扣不发`).toBe(1000);
      expect(endgame.dailyDoneDay, `${label} 现实现不改完成日`).toBeNull();
      expect(endgame.milestones, `${label} 现实现不记里程碑`).toEqual([]);
      expect(endgame.marks, `${label} 现实现不落道痕`).toEqual([]);
      expect(endgame.records, `${label} 现实现不写纪录`).toEqual({});
      expect(
        ui.toasts.some((t) => t.text.includes("今日天道已换题,旧题作废")),
        `${label} 现实现旧题提示`,
      ).toBe(true);
      expect(
        ui.toasts.some((t) => t.text.includes("功成")),
        `${label} 现实现不得进入结算`,
      ).toBe(false);

      if (todayChallengeOfDay) {
        const fresh = undertakeDaily(todayChallengeOfDay);
        expect(fresh, `${label} 今日题仍可应战`).not.toBeNull();
        expect(fresh!.report.cleared, `${label} 今日题清场`).toBe(true);
        expect(endgame.dailyDoneDay, `${label} 今日题写今日`).toBe(todayDay);
        expect(endgame.daoSource, `${label} 今日题账本`).toBe(
          1000 - CHALLENGE_ENTRY_COST + todayChallengeOfDay.verdict.reward,
        );
      } else {
        expect(todayChallengeOfDay, `${label} 今日无题日`).toBeNull();
        expect(endgame.dailyDoneDay, `${label} 无题日仍无完成记录`).toBeNull();
      }
      checked += 1;
    }

    expect(checked, "F84 父版本差分样例数").toBe(3);
    expect(checked, "父版本差分下限").toBeGreaterThanOrEqual(3);
  });
});
