/**
 * 零点日钟 · 午夜边界（B90 属性化）
 *
 * ## 历史缺陷（commit `a1c46216` 修复）
 *
 * `useToday()` 原先用 30 秒轮询（`createTodayClock(intervalMs = 30_000, initialMs)`），
 * 跨过本地零点后最长要等 30 秒才翻日：界面在零点后的窗口里仍显示昨日天道
 * （核心已拒绝跨日旧题，但显示滞后）。修复后 `createTodayClock` 改成「下一次
 * 本地零点」一次性定时器：用 `nextLocalMidnightMs` 排到零点，触发后刷新日号
 * 并重排到再下一个零点；零点后的翻页窗口从 ≤30s 收成一个 tick（最短延迟 1s）。
 *
 * 本文件把这条边界写成**种子化属性**：随机本地日期/时刻与临近零点偏移，固定种子
 * + shrink，断言统一写成 `expect(() => assertProperty(...)).not.toThrow()`。
 *
 * ## 属性
 *
 * ```text
 * MC-1  nextLocalMidnightMs：任意本地时刻 → 次日零点；次日日号 = 日历 +1 天；
 *       同一本地日内所有时刻映射到同一个零点；零点整再调用推到再下一日
 * MC-2  跨月 / 年 / 闰日 / 月末：月尾、12-31、2-29、2-28（平闰年）→ 下一个日历日
 *       的本地零点，日号按独立日历推演推进（含平年 2-28→3-1、闰年 2-28→2-29）
 * MC-3  createTodayClock 跨午夜翻页：零点前最后 1ms 仍为旧日；零点后 1 秒内
 *       必须翻到新日（旧实现 30 秒轮询的红点）；同日内继续走时不漂移
 * MC-4  createTodayClock 连续跨多日：连续 1..5 个午夜（含跨月/跨年/闰日）逐日翻页
 * MC-5  stop 冻结（未跨日）：停钟立即清掉待触发定时器、重复 stop 幂等；随后跨过
 *       多个午夜，日号冻结在初始日
 * MC-6  stop 冻结（翻页后）：跨过一次零点、定时器已重排到下一零点后再 stop，
 *       重排的定时器也被清掉，随后跨过多个午夜日号冻结在翻页后的那一日
 * ```
 *
 * ## 输入空间与收缩
 *
 * ```text
 * 日期      2020-01-01..2040-12-31 的随机合法本地日（含 2020/24/28/32/36/40 闰年）
 * 时刻      MC-1/MC-2 用 timeOfDayMs 0..86_399_999（含 0 点整与日末最后一毫秒）；
 *           MC-3..MC-6 用 msBeforeMidnight 0..86_399_999（0 = 零点前 1ms，最大 = 当日 0 点）
 * 分布      MC-3 刻意覆盖：B90 窗口（距零点 ≤30s）、最后一秒、0 点整、一般时刻；
 *           MC-2/MC-4 刻意偏向月末、年末、闰日前后
 * 收缩      shrinkNumbers 逐字段向小值走（年份缩到 2020、月缩到 1、日缩到 1、时刻
 *           缩到 0 点 / 零点前 1ms、天数缩到 1）；候选必须仍在生成器定义域内
 *           （合法日历、边界日域、时刻域、1..5 日），故最小反例仍参与判定
 * 防空转    MC-2 断言月尾 / 年末 / 闰日 / 2-28 四类都被随机输入走到；MC-3 断言
 *           B90 窗口 / 最后一秒 / 0 点整 / 一般时刻四类都走到；MC-4 断言跨月 /
 *           跨年 / 闰日三类午夜都被走过
 * ```
 *
 * 固定种子由每个属性显式给定；失败信息统一带种子、原始反例与最小反例（见
 * `src/test/propertyHarness.ts`）。旧实现红点见 `docs/verification/property-tests.md`
 * 第五十五批。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import * as timeUtils from "@/utils/time";
import { dayOfLocalMs } from "@/utils/time";
import { createTodayClock, type TodayClock } from "@/composables/useToday";
import { assertProperty, int, pick, shrinkNumbers } from "@/test/propertyHarness";

const DAY_MS = 86_400_000;
const YEAR_MIN = 2020;
const YEAR_MAX = 2040;
const MIN_MS_BEFORE_MIDNIGHT = 0;
const MAX_MS_BEFORE_MIDNIGHT = DAY_MS - 1;
const LEAP_YEARS = [2020, 2024, 2028, 2032, 2036, 2040] as const;

/* ------------------------------------------------------------------ */
/* 日历参考实现（与产品实现不同形，独立推演下一日 / 日号）              */
/* ------------------------------------------------------------------ */

function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function validDate(year: number, month: number, day: number): boolean {
  return (
    Number.isInteger(year) &&
    Number.isInteger(month) &&
    Number.isInteger(day) &&
    year >= YEAR_MIN &&
    year <= YEAR_MAX &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= daysInMonth(year, month)
  );
}

function dayNum(year: number, month: number, day: number): number {
  return year * 10000 + month * 100 + day;
}

function dayStartMs(year: number, month: number, day: number): number {
  return new Date(year, month - 1, day, 0, 0, 0, 0).getTime();
}

/** 独立日历推演：月末 → 下月 1 日；12-31 → 次年 1-1；2-28/29 → 平闰年规则 */
function nextCalendarDay(
  year: number,
  month: number,
  day: number,
): { year: number; month: number; day: number } {
  const last = daysInMonth(year, month);
  if (day < last) return { year, month, day: day + 1 };
  if (month < 12) return { year, month: month + 1, day: 1 };
  return { year: year + 1, month: 1, day: 1 };
}

/** 独立日号：直接读 Date 的本地 getter，不复用 dayOfLocalMs 的算式 */
function localDayRef(ms: number): number {
  const d = new Date(ms);
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

function safeNextLocalMidnightMs(ms: number): number | null {
  const fn = (timeUtils as unknown as { nextLocalMidnightMs?: (value: number) => number })
    .nextLocalMidnightMs;
  if (typeof fn !== "function") return null;
  return fn(ms);
}

/* ------------------------------------------------------------------ */
/* MC-1 / MC-2：nextLocalMidnightMs 与跨月/年/闰日/月末                */
/* ------------------------------------------------------------------ */

interface TimestampInput {
  year: number;
  month: number;
  day: number;
  timeOfDayMs: number;
}

function inTimestampDomain(input: TimestampInput): boolean {
  return (
    validDate(input.year, input.month, input.day) &&
    Number.isInteger(input.timeOfDayMs) &&
    input.timeOfDayMs >= 0 &&
    input.timeOfDayMs <= DAY_MS - 1
  );
}

function genTimestamp(rng: () => number): TimestampInput {
  const year = int(rng, YEAR_MIN, YEAR_MAX);
  const month = int(rng, 1, 12);
  const day = int(rng, 1, daysInMonth(year, month));
  const roll = int(rng, 0, 9);
  let timeOfDayMs: number;
  if (roll <= 2) timeOfDayMs = DAY_MS - 1 - int(rng, 0, 59_999); // 日末最后一分钟
  else if (roll === 3) timeOfDayMs = 0; // 本地零点整
  else timeOfDayMs = int(rng, 0, DAY_MS - 1);
  return { year, month, day, timeOfDayMs };
}

function shrinkTimestamp(input: TimestampInput, stillFails: (c: TimestampInput) => boolean) {
  return shrinkNumbers(
    input,
    ["year", "month", "day", "timeOfDayMs"],
    (candidate) => inTimestampDomain(candidate) && stillFails(candidate),
  );
}

function checkNextLocalMidnight(input: TimestampInput): string | null {
  if (!inTimestampDomain(input)) return `夹具越出定义域：${JSON.stringify(input)}`;
  const startDay = dayNum(input.year, input.month, input.day);
  const ms = dayStartMs(input.year, input.month, input.day) + input.timeOfDayMs;
  const next = nextCalendarDay(input.year, input.month, input.day);
  const nextMidnight = dayStartMs(next.year, next.month, next.day);
  const expectedNextDay = dayNum(next.year, next.month, next.day);

  const got = safeNextLocalMidnightMs(ms);
  if (got === null) {
    return "nextLocalMidnightMs 未导出 —— 旧实现还在用 30 秒轮询推日号，没有零点定时器";
  }
  if (!Number.isFinite(got)) {
    return `nextLocalMidnightMs(${ms}) 返回非有限值 ${String(got)}`;
  }
  if (got !== nextMidnight) {
    return (
      `nextLocalMidnightMs(${new Date(ms).toString()}) 应为次日零点 ` +
      `${new Date(nextMidnight).toString()}（${nextMidnight}），实际 ${new Date(got).toString()}（${got}）`
    );
  }
  if (!(got > ms)) {
    return `nextLocalMidnightMs 必须严格晚于入参：${ms} → ${got}`;
  }
  if (localDayRef(ms) !== startDay) {
    return `夹具时刻 ${new Date(ms).toString()} 不属于 ${startDay}（参考日号 ${localDayRef(ms)}）`;
  }
  if (dayOfLocalMs(got) !== expectedNextDay || localDayRef(got) !== expectedNextDay) {
    return (
      `次日零点日号应为 ${expectedNextDay}，` +
      `dayOfLocalMs=${dayOfLocalMs(got)}、参考=${localDayRef(got)}`
    );
  }
  if (dayOfLocalMs(got - 1) !== startDay || localDayRef(got - 1) !== startDay) {
    return `次日零点前 1ms 应仍属 ${startDay}，实际 ${dayOfLocalMs(got - 1)}`;
  }

  // 同一本地日内任意时刻都映射到同一个次日零点（日界不随当日时刻移动）
  const dayEnd = nextMidnight - 1;
  const atDayStart = safeNextLocalMidnightMs(dayStartMs(input.year, input.month, input.day));
  const atDayEnd = safeNextLocalMidnightMs(dayEnd);
  if (atDayStart !== nextMidnight || atDayEnd !== nextMidnight) {
    return (
      `同一本地日的日首/日末应映射到同一零点 ${nextMidnight}，` +
      `实际 ${String(atDayStart)} / ${String(atDayEnd)}`
    );
  }

  // 零点整再调用推进到再下一日零点，而不是返回同一时刻
  const afterNext = nextCalendarDay(next.year, next.month, next.day);
  const afterNextMidnight = dayStartMs(afterNext.year, afterNext.month, afterNext.day);
  const atMidnight = safeNextLocalMidnightMs(nextMidnight);
  if (atMidnight !== afterNextMidnight) {
    return (
      `零点整再调用应推进到 ${new Date(afterNextMidnight).toString()}，` +
      `实际 ${atMidnight === null ? "null" : new Date(atMidnight).toString()}`
    );
  }
  return null;
}

function isBoundaryDate(year: number, month: number, day: number): boolean {
  if (!validDate(year, month, day)) return false;
  return day === daysInMonth(year, month) || (month === 2 && day === 28);
}

function inBoundaryDomain(input: TimestampInput): boolean {
  return inTimestampDomain(input) && isBoundaryDate(input.year, input.month, input.day);
}

function genBoundaryTimestamp(rng: () => number): TimestampInput {
  const kind = int(rng, 0, 3);
  let year = int(rng, YEAR_MIN, YEAR_MAX);
  let month: number;
  let day: number;
  if (kind === 0) {
    month = 12;
    day = 31; // 年末
  } else if (kind === 1) {
    month = int(rng, 1, 11); // 普通月末（排除 12 月与 2 月 28/29 的闰日重叠）
    day = daysInMonth(year, month);
  } else if (kind === 2) {
    year = pick(rng, LEAP_YEARS);
    month = 2;
    day = 29; // 闰日
  } else {
    month = 2;
    day = 28; // 平/闰年的 2 月 28 日
  }
  const roll = int(rng, 0, 9);
  const timeOfDayMs = roll < 5 ? DAY_MS - 1 - int(rng, 0, 999) : int(rng, 0, DAY_MS - 1);
  return { year, month, day, timeOfDayMs };
}

function shrinkBoundaryTimestamp(
  input: TimestampInput,
  stillFails: (c: TimestampInput) => boolean,
) {
  return shrinkNumbers(
    input,
    ["year", "month", "day", "timeOfDayMs"],
    (candidate) => inBoundaryDomain(candidate) && stillFails(candidate),
  );
}

let sawMonthEnd = false;
let sawYearEnd = false;
let sawLeapDay = false;
let sawFeb28 = false;

function checkBoundaryMidnight(input: TimestampInput): string | null {
  if (!inBoundaryDomain(input)) return `夹具越出定义域：${JSON.stringify(input)}`;
  if (input.day === daysInMonth(input.year, input.month) && input.month !== 12) {
    sawMonthEnd = true;
  }
  if (input.month === 12 && input.day === 31) sawYearEnd = true;
  if (input.month === 2 && input.day === 29) sawLeapDay = true;
  if (input.month === 2 && input.day === 28) sawFeb28 = true;

  const startDay = dayNum(input.year, input.month, input.day);
  const ms = dayStartMs(input.year, input.month, input.day) + input.timeOfDayMs;
  const next = nextCalendarDay(input.year, input.month, input.day);
  const expectedMidnight = dayStartMs(next.year, next.month, next.day);
  const expectedNextDay = dayNum(next.year, next.month, next.day);

  const got = safeNextLocalMidnightMs(ms);
  if (got === null) {
    return "nextLocalMidnightMs 未导出 —— 旧实现还在用 30 秒轮询推日号，没有零点定时器";
  }
  if (got !== expectedMidnight) {
    return (
      `月末/年界/闰日 ${input.year}-${input.month}-${input.day} 的下一个本地零点应为 ` +
      `${new Date(expectedMidnight).toString()}，实际 ${new Date(got).toString()}`
    );
  }
  if (dayOfLocalMs(got) !== expectedNextDay || localDayRef(got) !== expectedNextDay) {
    return (
      `${input.year}-${input.month}-${input.day} 跨零点后日号应为 ${expectedNextDay}，` +
      `实际 dayOfLocalMs=${dayOfLocalMs(got)}、参考=${localDayRef(got)}`
    );
  }
  if (dayOfLocalMs(got - 1) !== startDay) {
    return `${input.year}-${input.month}-${input.day} 零点前 1ms 应仍属本日 ${startDay}`;
  }
  const gotDate = new Date(got);
  if (
    gotDate.getFullYear() !== next.year ||
    gotDate.getMonth() + 1 !== next.month ||
    gotDate.getDate() !== next.day ||
    gotDate.getHours() !== 0 ||
    gotDate.getMinutes() !== 0 ||
    gotDate.getSeconds() !== 0 ||
    gotDate.getMilliseconds() !== 0
  ) {
    return (
      `下一个本地零点应落在 ${next.year}-${next.month}-${next.day} 00:00:00.000，` +
      `实际 ${gotDate.toString()}`
    );
  }

  // 独立核一遍特殊日历规则（平闰年 2-28 / 闰日 / 月末 / 年末）
  if (input.month === 2 && input.day === 28) {
    if (isLeapYear(input.year)) {
      if (next.month !== 2 || next.day !== 29) {
        return `闰年 ${input.year} 的 2-28 次日应为 2-29，日历推演得到 ${next.month}-${next.day}`;
      }
    } else if (next.month !== 3 || next.day !== 1) {
      return `平年 ${input.year} 的 2-28 次日应为 3-1，日历推演得到 ${next.month}-${next.day}`;
    }
  }
  if (input.month === 2 && input.day === 29) {
    if (!isLeapYear(input.year)) return `闰日 ${input.year}-2-29 不在闰年`;
    if (next.month !== 3 || next.day !== 1) {
      return `闰日 ${input.year}-2-29 次日应为 3-1，日历推演得到 ${next.month}-${next.day}`;
    }
  }
  if (input.day === daysInMonth(input.year, input.month) && input.month < 12) {
    if (next.year !== input.year || next.month !== input.month + 1 || next.day !== 1) {
      return (
        `月末 ${input.year}-${input.month}-${input.day} 次日应为下月 1 日，` +
        `日历推演得到 ${next.year}-${next.month}-${next.day}`
      );
    }
  }
  if (input.month === 12 && input.day === 31) {
    if (next.year !== input.year + 1 || next.month !== 1 || next.day !== 1) {
      return `年末 ${input.year}-12-31 次日应为次年 1-1，日历推演得到 ${next.year}-${next.month}-${next.day}`;
    }
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* MC-3..MC-6：createTodayClock 跨午夜翻页 / 连续翻页 / stop 冻结        */
/* ------------------------------------------------------------------ */

interface ClockInput {
  year: number;
  month: number;
  day: number;
  msBeforeMidnight: number;
}

function inClockDomain(input: ClockInput): boolean {
  return (
    validDate(input.year, input.month, input.day) &&
    Number.isInteger(input.msBeforeMidnight) &&
    input.msBeforeMidnight >= MIN_MS_BEFORE_MIDNIGHT &&
    input.msBeforeMidnight <= MAX_MS_BEFORE_MIDNIGHT
  );
}

interface ClockStart {
  startMs: number;
  startDay: number;
  nextMidnight: number;
  nextDay: number;
}

/** 由「当日日期 + 距下一个零点的毫秒数」推出假时钟起点与期望日号 */
function clockStartOf(input: ClockInput): ClockStart {
  const next = nextCalendarDay(input.year, input.month, input.day);
  const nextMidnight = dayStartMs(next.year, next.month, next.day);
  const startMs = nextMidnight - 1 - input.msBeforeMidnight;
  return {
    startMs,
    startDay: dayNum(input.year, input.month, input.day),
    nextMidnight,
    nextDay: dayNum(next.year, next.month, next.day),
  };
}

function genClockInput(rng: () => number): ClockInput {
  const year = int(rng, YEAR_MIN, YEAR_MAX);
  const month = int(rng, 1, 12);
  const day = int(rng, 1, daysInMonth(year, month));
  const roll = int(rng, 0, 9);
  let msBeforeMidnight: number;
  if (roll <= 3) msBeforeMidnight = int(rng, 0, 29_999); // 旧 30s 轮询窗口内
  else if (roll <= 5) msBeforeMidnight = int(rng, 0, 999); // 最后一秒（最短延迟 1s 边界）
  else if (roll === 6) msBeforeMidnight = MAX_MS_BEFORE_MIDNIGHT; // 当日 0 点整
  else msBeforeMidnight = int(rng, 0, MAX_MS_BEFORE_MIDNIGHT);
  return { year, month, day, msBeforeMidnight };
}

function shrinkClockInput(input: ClockInput, stillFails: (c: ClockInput) => boolean) {
  return shrinkNumbers(
    input,
    ["year", "month", "day", "msBeforeMidnight"],
    (candidate) => inClockDomain(candidate) && stillFails(candidate),
  );
}

let sawB90Window = false;
let sawLastSecond = false;
let sawMidnightStart = false;
let sawGeneralTime = false;

function checkClockCrossMidnight(input: ClockInput): string | null {
  if (!inClockDomain(input)) return `夹具越出定义域：${JSON.stringify(input)}`;
  const { startMs, startDay, nextMidnight, nextDay } = clockStartOf(input);
  const distanceToMidnight = nextMidnight - startMs;
  if (distanceToMidnight <= 30_000) sawB90Window = true;
  if (distanceToMidnight <= 1_000) sawLastSecond = true;
  if (input.msBeforeMidnight === MAX_MS_BEFORE_MIDNIGHT) sawMidnightStart = true;
  if (distanceToMidnight > 30_000) sawGeneralTime = true;

  if (localDayRef(startMs) !== startDay) {
    return `夹具起点 ${new Date(startMs).toString()} 不属于 ${startDay}`;
  }

  vi.setSystemTime(startMs);
  let clock: TodayClock | undefined;
  try {
    clock = createTodayClock(startMs);
    if (clock.day.value !== startDay) {
      return `日钟初始日号 ${clock.day.value}，应为起点日 ${startDay}`;
    }

    // 推进到下一个本地零点前 1ms：不得提前翻页
    if (nextMidnight - 1 > startMs) {
      vi.advanceTimersByTime(nextMidnight - 1 - startMs);
    }
    if (Date.now() !== nextMidnight - 1) {
      return `假时钟未停在零点前 1ms：${new Date(Date.now()).toString()}`;
    }
    if (clock.day.value !== startDay) {
      return (
        `本地零点前 1ms 日钟就提前翻页：${clock.day.value}，应仍为 ${startDay}` +
        `（起点距零点 ${distanceToMidnight}ms）`
      );
    }

    // 零点后 1 秒内必须已翻页（旧实现 30 秒轮询在此仍停在昨日）
    vi.advanceTimersByTime(1_001);
    if (clock.day.value !== nextDay) {
      return (
        `跨过本地零点 1 秒后日号仍是 ${clock.day.value}，应为 ${nextDay}` +
        `（起点距零点 ${distanceToMidnight}ms；旧实现 30 秒轮询最多拖 30 秒才翻页）`
      );
    }
    if (clock.day.value !== dayOfLocalMs(Date.now()) || localDayRef(Date.now()) !== nextDay) {
      return `翻页后日号 ${clock.day.value} 与假时钟当日 ${localDayRef(Date.now())} 不一致`;
    }

    // 同一日内继续走时不得漂移
    vi.advanceTimersByTime(60_000);
    if (clock.day.value !== nextDay) {
      return `跨零点后同一日内继续走时，日号从 ${nextDay} 漂到 ${clock.day.value}`;
    }
    return null;
  } finally {
    clock?.stop();
    vi.clearAllTimers();
  }
}

interface MultiDayInput extends ClockInput {
  days: number;
}

function inMultiDayDomain(input: MultiDayInput): boolean {
  return inClockDomain(input) && Number.isInteger(input.days) && input.days >= 1 && input.days <= 5;
}

function genMultiDayInput(rng: () => number): MultiDayInput {
  const roll = int(rng, 0, 9);
  let year = int(rng, YEAR_MIN, YEAR_MAX);
  let month: number;
  let day: number;
  if (roll <= 2) {
    // 年末窗口：跨过 12-31 → 次年 1-1
    month = 12;
    day = int(rng, 28, 31);
  } else if (roll <= 5) {
    // 闰日窗口：跨过 2-28/2-29
    year = pick(rng, LEAP_YEARS);
    month = 2;
    day = int(rng, 26, 29);
  } else if (roll <= 7) {
    // 普通月末窗口
    month = int(rng, 1, 12);
    day = daysInMonth(year, month) - int(rng, 0, 1);
  } else {
    month = int(rng, 1, 12);
    day = int(rng, 1, daysInMonth(year, month));
  }
  const timeRoll = int(rng, 0, 9);
  const msBeforeMidnight = timeRoll < 5 ? int(rng, 0, 29_999) : int(rng, 0, MAX_MS_BEFORE_MIDNIGHT);
  return { year, month, day, msBeforeMidnight, days: int(rng, 1, 5) };
}

function shrinkMultiDayInput(input: MultiDayInput, stillFails: (c: MultiDayInput) => boolean) {
  return shrinkNumbers(
    input,
    ["year", "month", "day", "msBeforeMidnight", "days"],
    (candidate) => inMultiDayDomain(candidate) && stillFails(candidate),
  );
}

let sawYearCrossing = false;
let sawMonthCrossing = false;
let sawLeapCrossing = false;

function checkClockMultiDay(input: MultiDayInput): string | null {
  if (!inMultiDayDomain(input)) return `夹具越出定义域：${JSON.stringify(input)}`;
  const sequence: Array<{ year: number; month: number; day: number; startMs: number }> = [];
  let cursor = { year: input.year, month: input.month, day: input.day };
  for (let k = 0; k <= input.days; k += 1) {
    sequence.push({ ...cursor, startMs: dayStartMs(cursor.year, cursor.month, cursor.day) });
    cursor = nextCalendarDay(cursor.year, cursor.month, cursor.day);
  }
  const startMs = sequence[1]!.startMs - 1 - input.msBeforeMidnight;
  if (localDayRef(startMs) !== dayNum(input.year, input.month, input.day)) {
    return `夹具起点 ${new Date(startMs).toString()} 不属于 ${input.year}-${input.month}-${input.day}`;
  }

  vi.setSystemTime(startMs);
  let clock: TodayClock | undefined;
  try {
    clock = createTodayClock(startMs);
    if (clock.day.value !== dayNum(input.year, input.month, input.day)) {
      return `日钟初始日号 ${clock.day.value}，应为 ${dayNum(input.year, input.month, input.day)}`;
    }
    for (let k = 1; k <= input.days; k += 1) {
      const before = sequence[k - 1]!;
      const after = sequence[k]!;
      const midnight = after.startMs;
      if (after.year !== before.year) sawYearCrossing = true;
      else if (after.month !== before.month) sawMonthCrossing = true;
      if ((before.month === 2 && before.day === 29) || (after.month === 2 && after.day === 29)) {
        sawLeapCrossing = true;
      }

      // 零点前 1ms 仍为前一日
      const nowMs = Date.now();
      if (nowMs > midnight - 1) {
        return `第 ${k} 次跨零点前假时钟已越过零点前 1ms（${new Date(nowMs).toString()}）`;
      }
      if (midnight - 1 > nowMs) vi.advanceTimersByTime(midnight - 1 - nowMs);
      const expectedBefore = dayNum(before.year, before.month, before.day);
      if (clock.day.value !== expectedBefore) {
        return (
          `第 ${k} 次跨零点前 1ms 日号 ${clock.day.value}，应仍为 ${expectedBefore}` +
          `（旧实现 30 秒轮询会在零点前保持旧日，零点后仍拖到下一个 tick）`
        );
      }
      // 零点后 1 秒内翻到下一日
      vi.advanceTimersByTime(1_001);
      const expectedAfter = dayNum(after.year, after.month, after.day);
      if (clock.day.value !== expectedAfter) {
        return (
          `第 ${k} 次跨过本地零点 1 秒后日号仍是 ${clock.day.value}，应为 ${expectedAfter}` +
          `（日期 ${before.year}-${before.month}-${before.day} → ${after.year}-${after.month}-${after.day}）`
        );
      }
    }
    return null;
  } finally {
    clock?.stop();
    vi.clearAllTimers();
  }
}

function genStopInput(rng: () => number): MultiDayInput {
  const year = int(rng, YEAR_MIN, YEAR_MAX);
  const month = int(rng, 1, 12);
  const day = int(rng, 1, daysInMonth(year, month));
  return {
    year,
    month,
    day,
    msBeforeMidnight: int(rng, 0, MAX_MS_BEFORE_MIDNIGHT),
    days: int(rng, 1, 4),
  };
}

function checkStopBeforeMidnight(input: MultiDayInput): string | null {
  if (!inMultiDayDomain(input)) return `夹具越出定义域：${JSON.stringify(input)}`;
  const { startMs, startDay, nextMidnight } = clockStartOf(input);
  const startDate = { year: input.year, month: input.month, day: input.day };

  vi.setSystemTime(startMs);
  let clock: TodayClock | undefined;
  try {
    clock = createTodayClock(startMs);
    if (clock.day.value !== startDay) {
      return `日钟初始日号 ${clock.day.value}，应为 ${startDay}`;
    }
    if (!(nextMidnight > startMs)) return `夹具起点未落在下一个零点之前`;

    clock.stop();
    clock.stop(); // 重复 stop 幂等
    if (vi.getTimerCount() !== 0) {
      return `stop 之后仍有 ${vi.getTimerCount()} 个待触发定时器`;
    }
    if (clock.day.value !== startDay) {
      return `stop 立即改写了日号：${startDay} → ${clock.day.value}`;
    }

    // 停钟后让系统时间跨过 days 个午夜
    vi.advanceTimersByTime(input.days * DAY_MS);
    if (clock.day.value !== startDay) {
      return `停钟后跨过 ${input.days} 个午夜，日号仍被改成 ${clock.day.value}（应冻结在 ${startDay}）`;
    }
    if (vi.getTimerCount() !== 0) {
      return `停钟后推进时间又出现 ${vi.getTimerCount()} 个待触发定时器`;
    }

    // 反空转：时间必须真的走进后面的日期，冻结才有意义
    let ref = startDate;
    for (let i = 0; i < input.days; i += 1) ref = nextCalendarDay(ref.year, ref.month, ref.day);
    const refDay = dayNum(ref.year, ref.month, ref.day);
    if (localDayRef(Date.now()) !== refDay) {
      return (
        `停钟后系统时间应到 ${refDay}（起点 +${input.days} 日），` +
        `实际 ${localDayRef(Date.now())} @ ${new Date(Date.now()).toString()}`
      );
    }
    if (refDay === startDay) return `停钟推进没有跨过任何本地日，冻结断言空转`;
    return null;
  } finally {
    clock?.stop();
    vi.clearAllTimers();
  }
}

function checkStopAfterMidnight(input: MultiDayInput): string | null {
  if (!inMultiDayDomain(input)) return `夹具越出定义域：${JSON.stringify(input)}`;
  const { startMs, startDay, nextMidnight, nextDay } = clockStartOf(input);
  const nextDate = nextCalendarDay(input.year, input.month, input.day);

  vi.setSystemTime(startMs);
  let clock: TodayClock | undefined;
  try {
    clock = createTodayClock(startMs);
    if (clock.day.value !== startDay) {
      return `日钟初始日号 ${clock.day.value}，应为 ${startDay}`;
    }
    if (nextMidnight - 1 > startMs) {
      vi.advanceTimersByTime(nextMidnight - 1 - startMs);
    }
    if (clock.day.value !== startDay) {
      return `本地零点前 1ms 日号提前翻成 ${clock.day.value}（应 ${startDay}）`;
    }
    vi.advanceTimersByTime(1_001);
    if (clock.day.value !== nextDay) {
      return (
        `跨过本地零点 1 秒后日号仍是 ${clock.day.value}，应为 ${nextDay}` +
        `（旧实现 30 秒轮询在此仍停在旧日，故停钟前的翻页就已失败）`
      );
    }

    // 翻页后定时器已重排到再下一个零点；此时 stop 必须把重排的定时器也清掉
    clock.stop();
    clock.stop();
    if (vi.getTimerCount() !== 0) {
      return `翻页后 stop 仍有 ${vi.getTimerCount()} 个待触发定时器（重排的零点定时器未清）`;
    }
    const frozenDay = clock.day.value;

    vi.advanceTimersByTime(input.days * DAY_MS);
    if (clock.day.value !== frozenDay) {
      return `翻页后停钟，再跨过 ${input.days} 个午夜日号仍从 ${frozenDay} 被改成 ${clock.day.value}`;
    }
    if (vi.getTimerCount() !== 0) {
      return `翻页后停钟并推进时间，又出现 ${vi.getTimerCount()} 个待触发定时器`;
    }

    let ref = nextDate;
    for (let i = 0; i < input.days; i += 1) ref = nextCalendarDay(ref.year, ref.month, ref.day);
    const refDay = dayNum(ref.year, ref.month, ref.day);
    if (localDayRef(Date.now()) !== refDay) {
      return (
        `翻页后停钟并推进 ${input.days} 日，系统时间应到 ${refDay}，` +
        `实际 ${localDayRef(Date.now())}`
      );
    }
    if (refDay === frozenDay) return `翻页后停钟推进没有跨过任何本地日，冻结断言空转`;
    return null;
  } finally {
    clock?.stop();
    vi.clearAllTimers();
  }
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe("B90 · 零点日钟与午夜边界", () => {
  it("MC-1 nextLocalMidnightMs：任意本地时刻 → 次日零点且日号 +1", () => {
    expect(() =>
      assertProperty<TimestampInput>({
        name: "MC-1 nextLocalMidnightMs 任意本地时刻 → 次日零点",
        seed: 0x9d1c1,
        runs: 48,
        gen: genTimestamp,
        check: checkNextLocalMidnight,
        shrink: shrinkTimestamp,
      }),
    ).not.toThrow();
  });

  it("MC-2 跨月 / 年 / 闰日 / 月末：午夜落到下一个日历日的本地零点", () => {
    sawMonthEnd = false;
    sawYearEnd = false;
    sawLeapDay = false;
    sawFeb28 = false;
    expect(() =>
      assertProperty<TimestampInput>({
        name: "MC-2 跨月年闰日月末的下一个本地零点",
        seed: 0x9d1c2,
        runs: 48,
        gen: genBoundaryTimestamp,
        check: checkBoundaryMidnight,
        shrink: shrinkBoundaryTimestamp,
      }),
    ).not.toThrow();
    expect(sawMonthEnd, "随机输入没有走到普通月末").toBe(true);
    expect(sawYearEnd, "随机输入没有走到年末 12-31").toBe(true);
    expect(sawLeapDay, "随机输入没有走到闰日 2-29").toBe(true);
    expect(sawFeb28, "随机输入没有走到 2-28（平/闰年分界）").toBe(true);
  });

  it("MC-3 createTodayClock 跨午夜翻页：零点前不提前，零点后 1 秒内翻页", () => {
    sawB90Window = false;
    sawLastSecond = false;
    sawMidnightStart = false;
    sawGeneralTime = false;
    expect(() =>
      assertProperty<ClockInput>({
        name: "MC-3 日钟跨本地零点翻页",
        seed: 0x9d1c3,
        runs: 48,
        gen: genClockInput,
        check: checkClockCrossMidnight,
        shrink: shrinkClockInput,
      }),
    ).not.toThrow();
    expect(sawB90Window, "随机输入没有覆盖旧 30 秒轮询窗口（零点前 ≤30s）").toBe(true);
    expect(sawLastSecond, "随机输入没有覆盖最后一秒（最短 1s 延迟边界）").toBe(true);
    expect(sawMidnightStart, "随机输入没有覆盖当日 0 点整起点").toBe(true);
    expect(sawGeneralTime, "随机输入没有覆盖一般时刻").toBe(true);
  });

  it("MC-4 createTodayClock 连续跨多日：跨月/跨年/闰日逐日翻页", () => {
    sawYearCrossing = false;
    sawMonthCrossing = false;
    sawLeapCrossing = false;
    expect(() =>
      assertProperty<MultiDayInput>({
        name: "MC-4 日钟连续跨多日含跨月跨年闰日",
        seed: 0x9d1c4,
        runs: 48,
        gen: genMultiDayInput,
        check: checkClockMultiDay,
        shrink: shrinkMultiDayInput,
      }),
    ).not.toThrow();
    expect(sawYearCrossing, "随机输入没有跨过 12-31 → 次年 1-1").toBe(true);
    expect(sawMonthCrossing, "随机输入没有跨过普通月末").toBe(true);
    expect(sawLeapCrossing, "随机输入没有跨过闰日 2-29").toBe(true);
  });

  it("MC-5 stop 冻结（未跨日）：停钟即清定时器，重复 stop 幂等，跨多日不更新", () => {
    expect(() =>
      assertProperty<MultiDayInput>({
        name: "MC-5 日钟 stop 冻结未跨日",
        seed: 0x9d1c5,
        runs: 32,
        gen: genStopInput,
        check: checkStopBeforeMidnight,
        shrink: shrinkMultiDayInput,
      }),
    ).not.toThrow();
  });

  it("MC-6 stop 冻结（翻页后）：重排的零点定时器也被清掉，跨多日不更新", () => {
    expect(() =>
      assertProperty<MultiDayInput>({
        name: "MC-6 日钟翻页后 stop 冻结",
        seed: 0x9d1c6,
        runs: 32,
        gen: genStopInput,
        check: checkStopAfterMidnight,
        shrink: shrinkMultiDayInput,
      }),
    ).not.toThrow();
  });
});
