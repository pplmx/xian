/**
 * 日课跨零点 · 先换期再记账（F83 属性化）
 *
 * ## 历史缺陷（commit `becce1e5` 修复，fuzz30 搜出）
 *
 * `track()` 从前先 `quests.inc()` 再 `checkDaily()`，而换期只在 `engine.start` /
 * 离线恢复 / 30 秒周期检查里跑。跨过本地零点后的第一笔 `track`（战斗、服丹、
 * 强化、炼丹…）会拿昨日日课板结算：
 *
 * ```text
 *   昨日差 1 次未完成，00:00 后第一笔动作
 *   旧实现：昨日日课当场补完并发赏，日期仍是昨日；随后周期换期把 base 快照成
 *           含这笔动作的计数，今日进度反被抹成 0
 *   修复后：先把日课板翻到今日（base 停在昨日结束时的计数），本次动作只计入
 *           今日；昨日未完成的日课不发赏
 * ```
 *
 * 本文件把固定样例改写成**种子化属性**：随机本地日期/时刻、随机日课计数器、
 * 昨日计数与跨零点增量、重复换期次数，断言统一写成
 * `expect(() => assertProperty(...)).not.toThrow()`。
 *
 * ## 属性
 *
 * ```text
 * F83-① 跨零点第一笔 track 先换期：日课板日期是今日、base 是昨日结束计数、
 *       今日进度只含本次增量；昨日未完成时一分赏格都不发
 * F83-② 换期幂等：跨零点后重复 rolloverDailyIfNeeded / 同日继续 track 不吞今日
 *       进度、不重设基准、不重复发赏；旧实现因未先换期在今日进度/基准处红
 * ```
 *
 * ## 输入空间
 *
 * ```text
 * 本地日期 2026-01-01..2035-12-31 的随机合法日（含跨月、跨年、闰日）
 * 时刻     昨日 00:00:00..23:59:59 的随机秒；今日 00:00:00..00:00:29（周期换期窗口内）
 * 日课     F83-① 取 5 条多步任务：昨日未完成（1..target−1）且昨日计数 + 增量
 *          ≥ target（旧实现会当场补完昨日并发赏）；F83-② 取 8 条全量（单步任务
 *          在跨零点第一笔就完成今日日课，核日期/基准/幂等）
 * 收缩     数值字段走 shrinkNumbers，候选必须仍在定义域内（合法日历、日课计数域、
 *          今日时刻仍落在 30 秒窗口），故最小反例就是真正参与判定的那组输入
 * ```
 *
 * 固定种子由 `assertProperty` 从属性名派生；失败信息统一带种子、原始反例与最小
 * 反例（见 `src/test/propertyHarness.ts`）。旧实现红点见
 * `docs/verification/property-tests.md` 第五十批。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { DAILY_TASKS, type DailyTaskDef } from "@/data/quests";
import { dailyRowsOf, dailyStateOf } from "@/core/engineDailies";
import { rolloverDailyIfNeeded, track } from "@/core/progress";
import { useQuestsStore } from "@/stores/quests";
import { useResourcesStore } from "@/stores/resources";
import { useUiStore } from "@/stores/ui";
import { todayStr } from "@/utils/time";
import { toNum } from "@/utils/gnum";
import { assertProperty, int, shrinkNumbers } from "@/test/propertyHarness";

const MULTI_STEP_TASKS = DAILY_TASKS.filter((t) => t.target >= 2);
const SMALL_CHANNELS = ["wudao", "herb", "ore", "page", "dust"] as const;

/* 非空转读数：换期幂等属性要同时走到单步日课与多步日课两条分支 */
let sawSingleStepTask = false;
let sawMultiStepTask = false;

function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

function validDate(year: number, month: number, day: number): boolean {
  return (
    Number.isInteger(year) &&
    Number.isInteger(month) &&
    Number.isInteger(day) &&
    year >= 2026 &&
    year <= 2035 &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= daysInMonth(year, month)
  );
}

function shiftDay(
  year: number,
  month: number,
  day: number,
  delta: number,
): { year: number; month: number; day: number } {
  const dt = new Date(year, month - 1, day + delta);
  return { year: dt.getFullYear(), month: dt.getMonth() + 1, day: dt.getDate() };
}

function dateAt(year: number, month: number, day: number, secOfDay: number): Date {
  return new Date(year, month - 1, day, 0, 0, secOfDay);
}

interface ResourceSnapshot {
  stone: number;
  wudao: number;
  herb: number;
  ore: number;
  page: number;
  dust: number;
}

function snapshotResources(): ResourceSnapshot {
  const res = useResourcesStore();
  return {
    stone: toNum(res.spiritStone),
    wudao: res.wudao,
    herb: res.herb,
    ore: res.ore,
    page: res.page,
    dust: res.dust,
  };
}

function sameResources(a: ResourceSnapshot, b: ResourceSnapshot): boolean {
  return (
    a.stone === b.stone &&
    a.wudao === b.wudao &&
    a.herb === b.herb &&
    a.ore === b.ore &&
    a.page === b.page &&
    a.dust === b.dust
  );
}

/**
 * 一份日课赏格的期望渠道 —— 从 `task.reward` 现算，不手抄数字。
 * 灵石走 `stoneTier`，其余材料走 exact small channel。
 */
function rewardDeltaProblem(
  task: DailyTaskDef,
  before: ResourceSnapshot,
  after: ResourceSnapshot,
): string | null {
  if (task.reward.stoneTier) {
    if (!(after.stone > before.stone)) {
      return `日课「${task.name}」达成后没有发出灵石赏格（${before.stone} → ${after.stone}）`;
    }
  } else if (after.stone !== before.stone) {
    return `日课「${task.name}」没有灵石赏格，灵石却从 ${before.stone} 变成 ${after.stone}`;
  }
  for (const key of SMALL_CHANNELS) {
    const want = task.reward[key] ?? 0;
    const got = after[key] - before[key];
    if (got !== want) {
      return `日课「${task.name}」的 ${key} 实发 ${got}，按奖励表应为 ${want}`;
    }
  }
  return null;
}

function dailyToastCount(ui: ReturnType<typeof useUiStore>, task: DailyTaskDef): number {
  return ui.toasts.filter((t) => t.text.includes(`日课已成「${task.name}」`)).length;
}

/* ------------------------------------------------------------------ */
/* F83-① 跨零点第一笔 track 先换期                                     */
/* ------------------------------------------------------------------ */

interface TrackAcrossMidnightInput {
  year: number;
  month: number;
  day: number;
  setupSec: number;
  afterSec: number;
  taskIndex: number;
  prev: number;
  inc: number;
}

function genTrackAcrossMidnight(rng: () => number): TrackAcrossMidnightInput {
  const year = int(rng, 2026, 2035);
  const month = int(rng, 1, 12);
  const day = int(rng, 1, daysInMonth(year, month));
  const taskIndex = int(rng, 0, MULTI_STEP_TASKS.length - 1);
  const task = MULTI_STEP_TASKS[taskIndex]!;
  const prev = int(rng, 1, task.target - 1);
  const inc = int(rng, Math.max(1, task.target - prev), task.target - 1);
  return {
    year,
    month,
    day,
    setupSec: int(rng, 0, 86_399),
    afterSec: int(rng, 0, 29),
    taskIndex,
    prev,
    inc,
  };
}

function inAcrossDomain(input: TrackAcrossMidnightInput): boolean {
  if (!validDate(input.year, input.month, input.day)) return false;
  if (!Number.isInteger(input.setupSec) || input.setupSec < 0 || input.setupSec > 86_399) {
    return false;
  }
  if (!Number.isInteger(input.afterSec) || input.afterSec < 0 || input.afterSec > 29) return false;
  if (
    !Number.isInteger(input.taskIndex) ||
    input.taskIndex < 0 ||
    input.taskIndex >= MULTI_STEP_TASKS.length
  ) {
    return false;
  }
  if (!Number.isInteger(input.prev) || !Number.isInteger(input.inc)) return false;
  const task = MULTI_STEP_TASKS[input.taskIndex]!;
  return (
    input.prev >= 1 &&
    input.prev < task.target &&
    input.inc >= 1 &&
    input.inc < task.target &&
    input.prev + input.inc >= task.target
  );
}

function checkTrackAcrossMidnight(input: TrackAcrossMidnightInput): string | null {
  if (!inAcrossDomain(input)) return `夹具越出定义域：${JSON.stringify(input)}`;
  const task = MULTI_STEP_TASKS[input.taskIndex]!;
  const key = task.counterKey;

  vi.setSystemTime(dateAt(input.year, input.month, input.day, input.setupSec));
  resetPinia();
  const ui = useUiStore();
  const quests = useQuestsStore();
  // 昨日日课板从当日零点起算，并把昨日计数推到「未完成但差一点」
  quests.rolloverDaily(todayStr());
  track(key, input.prev);
  const before = snapshotResources();
  if (quests.daily.date !== todayStr()) {
    return `夹具没能在昨日建立日课板（date=${quests.daily.date}, today=${todayStr()}）`;
  }

  const next = shiftDay(input.year, input.month, input.day, 1);
  vi.setSystemTime(dateAt(next.year, next.month, next.day, input.afterSec));
  const today = todayStr();
  track(key, input.inc);

  const expectedDone = input.inc >= task.target;
  const after = snapshotResources();
  const toasts = dailyToastCount(ui, task);

  /*
   * 先比赏格与完成记录：旧实现会把昨日未完成的任务当场补完并发赏，在这里
   * 直接点名「昨日日课发出了赏格」。
   */
  if (!expectedDone) {
    if (!sameResources(before, after) || toasts !== 0) {
      return (
        `昨日未完成的日课「${task.name}」被跨零点第一笔 track 补完并发了赏` +
        `（昨日 ${input.prev}/${task.target}，本次增量 ${input.inc}；` +
        `toast=${toasts}，资源 ${JSON.stringify(before)} → ${JSON.stringify(after)}）`
      );
    }
  } else {
    if (toasts !== 1) {
      return `今日这一笔已让日课「${task.name}」达标，却提示了 ${toasts} 次日课已成（应恰 1 次）`;
    }
    const problem = rewardDeltaProblem(task, before, after);
    if (problem) return problem;
  }

  if (quests.daily.date !== today) {
    return (
      `跨零点后的第一笔 track 必须先把日课板翻到今日（date=${quests.daily.date}，` +
      `应 ${today}）—— 旧实现仍停在昨日`
    );
  }
  const expectedCount = input.prev + input.inc;
  if (quests.counters[key] !== expectedCount) {
    return `计数器 ${key}=${String(quests.counters[key])}，应为 ${expectedCount}`;
  }
  const base = quests.daily.base[key];
  if (base !== input.prev) {
    return (
      `换期基准 ${key}=${String(base)}，应为昨日结束时的计数 ${input.prev} —— ` +
      `先换期必须发生在本次增量之前，否则今日进度会把昨日计数也算进去`
    );
  }
  const rows = dailyRowsOf(dailyStateOf(quests.daily), quests.counters);
  const row = rows.find((r) => r.id === task.id);
  if (!row) return `今日日课板上找不到「${task.name}」（${task.id}）`;
  const expectedProgress = Math.min(task.target, input.inc);
  if (row.progress !== expectedProgress) {
    return (
      `今日进度 ${row.progress}，应只含本次增量 ${input.inc}（封顶 ${task.target}）` +
      `—— base 若停在旧计数会被算成 ${Math.min(task.target, expectedCount)}`
    );
  }
  if (row.done !== expectedDone || quests.daily.done.includes(task.id) !== expectedDone) {
    return (
      `今日完成记录与本次增量不一致：inc=${input.inc}、target=${task.target}，` +
      `期望 done=${expectedDone}，实际 row.done=${row.done}、daily.done=${JSON.stringify(quests.daily.done)}`
    );
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* F83-② 换期幂等：重复 rollover 与同日后续 track 不吞进度/不重复发赏   */
/* ------------------------------------------------------------------ */

interface RolloverIdempotenceInput {
  year: number;
  month: number;
  day: number;
  setupSec: number;
  afterSec: number;
  taskIndex: number;
  prev: number;
  inc1: number;
  inc2: number;
  extra: number;
  heartbeats: number;
}

function genRolloverIdempotence(rng: () => number): RolloverIdempotenceInput {
  const year = int(rng, 2026, 2035);
  const month = int(rng, 1, 12);
  const day = int(rng, 1, daysInMonth(year, month));
  const taskIndex = int(rng, 0, DAILY_TASKS.length - 1);
  const task = DAILY_TASKS[taskIndex]!;
  const prev = int(rng, 0, task.target - 1);
  const inc1 = task.target <= 1 ? 1 : int(rng, 1, task.target - 1);
  const inc2 = task.target <= 1 ? 0 : int(rng, Math.max(1, task.target - inc1), task.target);
  return {
    year,
    month,
    day,
    setupSec: int(rng, 0, 86_399),
    afterSec: int(rng, 0, 29),
    taskIndex,
    prev,
    inc1,
    inc2,
    extra: int(rng, 1, 3),
    heartbeats: int(rng, 1, 3),
  };
}

function inRolloverDomain(input: RolloverIdempotenceInput): boolean {
  if (!validDate(input.year, input.month, input.day)) return false;
  if (!Number.isInteger(input.setupSec) || input.setupSec < 0 || input.setupSec > 86_399) {
    return false;
  }
  if (!Number.isInteger(input.afterSec) || input.afterSec < 0 || input.afterSec > 29) return false;
  if (
    !Number.isInteger(input.taskIndex) ||
    input.taskIndex < 0 ||
    input.taskIndex >= DAILY_TASKS.length
  ) {
    return false;
  }
  if (
    !Number.isInteger(input.prev) ||
    !Number.isInteger(input.inc1) ||
    !Number.isInteger(input.inc2) ||
    !Number.isInteger(input.extra) ||
    !Number.isInteger(input.heartbeats)
  ) {
    return false;
  }
  const task = DAILY_TASKS[input.taskIndex]!;
  if (input.extra < 1 || input.extra > 3) return false;
  if (input.heartbeats < 1 || input.heartbeats > 3) return false;
  if (task.target <= 1) {
    return input.prev === 0 && input.inc1 === 1 && input.inc2 === 0;
  }
  return (
    input.prev >= 0 &&
    input.prev < task.target &&
    input.inc1 >= 1 &&
    input.inc1 < task.target &&
    input.inc2 >= 1 &&
    input.inc2 <= task.target &&
    input.inc1 + input.inc2 >= task.target
  );
}

function dailyBoardSnap(): string {
  const quests = useQuestsStore();
  return JSON.stringify({
    date: quests.daily.date,
    base: quests.daily.base,
    done: quests.daily.done,
  });
}

function checkRolloverIdempotence(input: RolloverIdempotenceInput): string | null {
  if (!inRolloverDomain(input)) return `夹具越出定义域：${JSON.stringify(input)}`;
  const task = DAILY_TASKS[input.taskIndex]!;
  const key = task.counterKey;

  vi.setSystemTime(dateAt(input.year, input.month, input.day, input.setupSec));
  resetPinia();
  const ui = useUiStore();
  const quests = useQuestsStore();
  quests.rolloverDaily(todayStr());
  track(key, input.prev);
  const before = snapshotResources();

  const next = shiftDay(input.year, input.month, input.day, 1);
  vi.setSystemTime(dateAt(next.year, next.month, next.day, input.afterSec));
  track(key, input.inc1);

  const today = todayStr();
  if (quests.daily.date !== today) {
    return (
      `跨零点第一笔 track 后日课板仍在 ${quests.daily.date}（应 ${today}）—— ` +
      `重复换期会把今日进度按旧账重整`
    );
  }
  if (quests.daily.base[key] !== input.prev) {
    return `换期基准 ${key}=${String(quests.daily.base[key])}，应为昨日结束计数 ${input.prev}`;
  }
  if (task.target <= 1) {
    sawSingleStepTask = true;
    // 单步日课在跨零点第一笔就完成今日任务：赏格只发今日这一份，之后换期/再 track 不重复
    if (!quests.daily.done.includes(task.id)) {
      return `单步日课「${task.name}」在跨零点第一笔达标，却未记今日完成`;
    }
    if (dailyToastCount(ui, task) !== 1) {
      return `单步日课「${task.name}」跨零点首笔达标后提示了 ${dailyToastCount(ui, task)} 次（应恰 1 次）`;
    }
    const afterFirst = snapshotResources();
    const firstProblem = rewardDeltaProblem(task, before, afterFirst);
    if (firstProblem) return firstProblem;
    const snapDone = dailyBoardSnap();
    for (let i = 0; i < input.heartbeats; i += 1) {
      rolloverDailyIfNeeded();
      if (dailyBoardSnap() !== snapDone) {
        return `单步日课完成后的重复换期改动了今日日课账：${snapDone} → ${dailyBoardSnap()}`;
      }
      if (!sameResources(afterFirst, snapshotResources())) {
        return `单步日课完成后的重复换期又发了一次赏`;
      }
    }
    track(key, input.extra);
    if (dailyToastCount(ui, task) !== 1) {
      return `单步日课已完成，同日再 track 又提示了「日课已成」`;
    }
    if (!sameResources(afterFirst, snapshotResources())) {
      return `单步日课已完成，同日再 track 又发了一份赏格`;
    }
    if (quests.daily.date !== today || !quests.daily.done.includes(task.id)) {
      return `单步日课完成后同日再 track 改动了日课账：${dailyBoardSnap()}`;
    }
    return null;
  }
  sawMultiStepTask = true;
  if (quests.daily.done.includes(task.id)) {
    return `本次增量 ${input.inc1} 未达目标 ${task.target}，日课「${task.name}」却已记完成`;
  }
  const rows = dailyRowsOf(dailyStateOf(quests.daily), quests.counters);
  const row = rows.find((r) => r.id === task.id);
  if (!row || row.progress !== input.inc1) {
    return `今日进度 ${String(row?.progress)}，应等于本次增量 ${input.inc1}`;
  }
  if (!sameResources(before, snapshotResources()) || dailyToastCount(ui, task) !== 0) {
    return `首笔未达标的 track（${input.inc1}/${task.target}）却发了赏格`;
  }

  const snapAfterFirst = dailyBoardSnap();
  for (let i = 0; i < input.heartbeats; i += 1) {
    rolloverDailyIfNeeded();
    if (dailyBoardSnap() !== snapAfterFirst) {
      return (
        `同一本地日重复换期（第 ${i + 1}/${input.heartbeats} 次）改动了今日日课账：` +
        `${snapAfterFirst} → ${dailyBoardSnap()}`
      );
    }
    if (!sameResources(before, snapshotResources())) {
      return `重复换期（第 ${i + 1} 次）发了赏格`;
    }
  }

  // 今日累计增量达标：只结算一份今日日课赏
  track(key, input.inc2);
  if (quests.daily.date !== today || quests.daily.base[key] !== input.prev) {
    return `今日继续 track 后 date/base 漂移：${dailyBoardSnap()}`;
  }
  if (!quests.daily.done.includes(task.id)) {
    return (
      `今日累计增量 ${input.inc1 + input.inc2} ≥ 目标 ${task.target}，` +
      `日课「${task.name}」却未结算`
    );
  }
  const toastsAfterComplete = dailyToastCount(ui, task);
  if (toastsAfterComplete !== 1) {
    return `今日日课「${task.name}」达标后提示了 ${toastsAfterComplete} 次（应恰 1 次）`;
  }
  const afterComplete = snapshotResources();
  const problem = rewardDeltaProblem(task, before, afterComplete);
  if (problem) return problem;

  const snapAfterComplete = dailyBoardSnap();
  for (let i = 0; i < input.heartbeats; i += 1) {
    rolloverDailyIfNeeded();
    if (dailyBoardSnap() !== snapAfterComplete) {
      return (
        `完成后的重复换期（第 ${i + 1}/${input.heartbeats} 次）改动了今日日课账：` +
        `${snapAfterComplete} → ${dailyBoardSnap()}`
      );
    }
    if (!sameResources(afterComplete, snapshotResources())) {
      return `完成后的重复换期又发了一次赏`;
    }
  }

  // 同日已完成之后再 track：不许重复发赏，也不许抹掉完成记录
  track(key, input.extra);
  if (dailyToastCount(ui, task) !== 1) {
    return `同日日课已完成，再 track 又提示了「日课已成」${dailyToastCount(ui, task)} 次`;
  }
  if (!sameResources(afterComplete, snapshotResources())) {
    return `同日日课已完成，再 track 又发了一份赏格`;
  }
  if (
    quests.daily.date !== today ||
    quests.daily.base[key] !== input.prev ||
    !quests.daily.done.includes(task.id)
  ) {
    return `同日日课已完成，再 track 改动了日课账：${dailyBoardSnap()}`;
  }
  return null;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("F83 · 日课跨零点先换期再记账", () => {
  it("F83-① 跨零点第一笔 track：先翻今日，昨日未完成不补发赏格", () => {
    expect(() =>
      assertProperty<TrackAcrossMidnightInput>({
        name: "F83 track 跨零点先换期",
        seed: 0x83f83,
        runs: 32,
        gen: genTrackAcrossMidnight,
        check: checkTrackAcrossMidnight,
        shrink: (input, stillFails) =>
          shrinkNumbers(
            input,
            ["year", "month", "day", "setupSec", "afterSec", "taskIndex", "prev", "inc"],
            (candidate) => inAcrossDomain(candidate) && stillFails(candidate),
          ),
      }),
    ).not.toThrow();
  });

  it("F83-② 换期幂等：重复换期与同日再 track 不吞进度、不重复发赏", () => {
    sawSingleStepTask = false;
    sawMultiStepTask = false;
    expect(() =>
      assertProperty<RolloverIdempotenceInput>({
        name: "F83 日课换期幂等",
        seed: 0x83b83,
        runs: 24,
        gen: genRolloverIdempotence,
        check: checkRolloverIdempotence,
        shrink: (input, stillFails) =>
          shrinkNumbers(
            input,
            [
              "year",
              "month",
              "day",
              "setupSec",
              "afterSec",
              "taskIndex",
              "prev",
              "inc1",
              "inc2",
              "extra",
              "heartbeats",
            ],
            (candidate) => inRolloverDomain(candidate) && stillFails(candidate),
          ),
      }),
    ).not.toThrow();
    expect(sawSingleStepTask, "随机输入没有走到单步日课分支").toBe(true);
    expect(sawMultiStepTask, "随机输入没有走到多步日课分支").toBe(true);
  });
});
