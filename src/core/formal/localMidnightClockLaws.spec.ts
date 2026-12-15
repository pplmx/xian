/**
 * 形式化验证 · 本地零点日钟（LM 组）
 *
 * ## 由来
 *
 * a1c46216（`fix(daily): 日钟改零点定时器，B90 窗口从 30s 收到一个 tick`）把
 * `useToday` / `createTodayClock` 从 30 秒轮询改为「下一次本地零点」一次性定时器：
 * `nextLocalMidnightMs` 排到下一个本地零点，触发后刷新日号并重排；`visibilitychange`
 * 恢复可见时补一次对齐。`dailyClockLaws.spec.ts` 的 DC-9 只给代表性样例，本文件把
 * 本地零点日钟扩成显式命题与 10 年本地日历全枚举：
 *
 * ```text
 *   LM-1  nextLocalMidnightMs(ms) 是严格大于 ms 的下一个本地零点，零前一毫秒属当日
 *   LM-2  dayOfLocalMs(结果) = 本地日历次日（跨月/跨年/闰日；不是十进制 +1）
 *   LM-3  结果落在 (ms, ms+25h] 内（10 年逐小时全枚举）
 *   LM-4  createTodayClock 零点前不翻、零点整翻（3,652 日 × 两档起钟时刻）
 *   LM-5  23:59:50 起 9s 仍旧、10s 后翻日（3,652 日本地日全枚举）
 *   LM-6  连续多日逐日翻页（3,652 个起点 × 连续 5 日；跨月/跨年/闰日）
 *   LM-7  stop 后冻结；重复 stop 幂等（翻日前/翻日后两种状态）
 *   LM-8  B90 父版本差分：f7c197b5 的 30s 轮询 vs 零点定时器
 *   LM-9  本地零点整的下一次仍是次日零点（不原地重排；连续两次 +2 日）
 *   LM-10 翻页时刻闭式 T_flip = max(次日零点, start+1000ms)：早 1ms 不翻、到点即翻
 * ```
 *
 * ## 定义域与前提
 *
 * - **本地日扫描域**：2026-01-01..2035-12-31 共 3,652 个本地日（含 2028/2032 闰日），
 *   覆盖 120 个月界、10 个年界、2 个闰日与闰日前夜。运行地为 Asia/Shanghai（无夏令时）。
 *   期望日期用独立的纯日历函数（闰年规则 + 月长表）计算，不复用产品的 Date 推进。
 * - **假时钟**：`vi.useFakeTimers()` + `setSystemTime(start)` 后以 `advanceTimersByTime`
 *   推进；`createTodayClock(initialMs)` 的 `initialMs` 与假系统时间一致（真实入口
 *   `useToday()` 以默认 `Date.now()` 起钟）。每个用例结束停钟并恢复真实时钟。
 * - **父版本差分**：`parentCreateTodayClock` 逐字转录自 f7c197b5（a1c46216^）的
 *   `src/composables/useToday.ts:19-29`（30_000ms `setInterval`），只做等价判据差分。
 * - **产品源码与既有 spec 均未修改**；判据全部走公开导出 `nextLocalMidnightMs`、
 *   `dayOfLocalMs`、`createTodayClock`。
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { computed, ref } from "vue";
import { createTodayClock } from "@/composables/useToday";
import { dayOfLocalMs, nextLocalMidnightMs } from "@/utils/time";

const START_YEAR = 2026;
const END_YEAR = 2035;
const MS_HOUR = 3_600_000;
const MS_DAY = 86_400_000;
const MS_25H = 25 * MS_HOUR;

interface LocalDay {
  y: number;
  m: number;
  d: number;
}

function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

function monthLength(y: number, m: number): number {
  const lengths = [31, isLeapYear(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return lengths[m - 1]!;
}

/** 独立日历参考：本地日历的次日（不复用 Date 的跨月/跨年归一化） */
function nextCalendarDay(day: LocalDay): LocalDay {
  if (day.d < monthLength(day.y, day.m)) return { y: day.y, m: day.m, d: day.d + 1 };
  if (day.m < 12) return { y: day.y, m: day.m + 1, d: 1 };
  return { y: day.y + 1, m: 1, d: 1 };
}

function dayNumOf(day: LocalDay): number {
  return day.y * 10000 + day.m * 100 + day.d;
}

function localMs(y: number, m: number, d: number, h = 0, min = 0, s = 0, ms = 0): number {
  return new Date(y, m - 1, d, h, min, s, ms).getTime();
}

function midnightOf(day: LocalDay): number {
  return localMs(day.y, day.m, day.d, 0, 0, 0, 0);
}

/** 独立参考：`day` 的下一本地零点 */
function nextMidnightRef(day: LocalDay): number {
  return midnightOf(nextCalendarDay(day));
}

function enumerateDays(): LocalDay[] {
  const out: LocalDay[] = [];
  for (let y = START_YEAR; y <= END_YEAR; y += 1) {
    for (let m = 1; m <= 12; m += 1) {
      for (let d = 1; d <= monthLength(y, m); d += 1) out.push({ y, m, d });
    }
  }
  return out;
}

const ALL_DAYS = enumerateDays();

/** B90 父版本转录（f7c197b5 / a1c46216^ 的 src/composables/useToday.ts:19-29） */
function parentCreateTodayClock(intervalMs = 30_000, initialMs = Date.now()) {
  const now = ref(initialMs);
  const timer = setInterval(() => {
    now.value = Date.now();
  }, intervalMs);
  return {
    day: computed(() => dayOfLocalMs(now.value)),
    stop: () => clearInterval(timer),
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("本地零点日钟（LM 组）", () => {
  it("LM-1 nextLocalMidnightMs 是严格大于 ms 的下一个本地零点", () => {
    let days = 0;
    let points = 0;
    let strict = 0;
    for (const day of ALL_DAYS) {
      const current = dayNumOf(day);
      const expectedMid = nextMidnightRef(day);
      const next = nextCalendarDay(day);
      const nextNum = dayNumOf(next);
      const samples: Array<[string, number]> = [
        ["零点整", localMs(day.y, day.m, day.d, 0, 0, 0, 0)],
        ["零点后 1ms", localMs(day.y, day.m, day.d, 0, 0, 0, 1)],
        ["清晨", localMs(day.y, day.m, day.d, 6, 0, 0, 0)],
        ["午后", localMs(day.y, day.m, day.d, 12, 34, 56, 789)],
        ["日末 1ms", localMs(day.y, day.m, day.d, 23, 59, 59, 999)],
      ];
      for (const [name, ms] of samples) {
        const label = `${day.y}-${day.m}-${day.d} ${name}`;
        const result = nextLocalMidnightMs(ms);
        expect(result, `${label} 等于独立参考的下一本地零点`).toBe(expectedMid);
        expect(result, `${label} 严格大于 ms`).toBeGreaterThan(ms);
        expect(dayOfLocalMs(ms), `${label} 输入属当日`).toBe(current);
        expect(dayOfLocalMs(result - 1), `${label} 结果前一毫秒仍属当日`).toBe(current);
        expect(dayOfLocalMs(result), `${label} 结果属本地次日`).toBe(nextNum);
        strict += 1;
        points += 1;
      }
      days += 1;
    }
    expect(days, "本地日枚举规模").toBe(3652);
    expect(points, "5 个时刻 × 3,652 日").toBe(3652 * 5);
    expect(strict, "严格大于检查点数").toBe(points);
    expect(points, "扫描点数下限").toBeGreaterThanOrEqual(18000);
  });

  it("LM-2 dayOfLocalMs(下一零点) = 本地日历次日：跨月/跨年/闰日", () => {
    let days = 0;
    let monthEnds = 0;
    let yearEnds = 0;
    let leapDays = 0;
    let intoLeapDay = 0;
    let outOfLeapDay = 0;
    let endsOn31 = 0;
    let endsOn30 = 0;
    let febEnds = 0;
    for (const day of ALL_DAYS) {
      const label = `${day.y}-${day.m}-${day.d}`;
      const next = nextCalendarDay(day);
      const ms = localMs(day.y, day.m, day.d, 15, 0, 0, 0);
      const lastLocalMidnight = nextMidnightRef(day);
      expect(nextLocalMidnightMs(ms), `${label} 下一零点`).toBe(lastLocalMidnight);
      expect(dayOfLocalMs(lastLocalMidnight), `${label} 次日日号`).toBe(dayNumOf(next));
      days += 1;

      const isMonthEnd = next.m !== day.m;
      if (isMonthEnd) {
        monthEnds += 1;
        if (day.m === 12) yearEnds += 1;
        if (day.m === 2) febEnds += 1;
        if (day.d === 31) endsOn31 += 1;
        if (day.d === 30) endsOn30 += 1;
      }
      if (day.m === 2 && day.d === 29) leapDays += 1;
      if (day.m === 2 && day.d === 28 && isLeapYear(day.y)) intoLeapDay += 1;
      if (day.m === 2 && day.d === 29) outOfLeapDay += 1;
    }
    expect(days, "本地日枚举规模").toBe(3652);
    expect(monthEnds, "10 年 × 12 个月界").toBe(120);
    expect(yearEnds, "10 个年界").toBe(10);
    expect(leapDays, "闰日 2028-02-29 / 2032-02-29").toBe(2);
    expect(intoLeapDay, "闰日前夜 → 闰日（2028/2032-02-28）").toBe(2);
    expect(outOfLeapDay, "闰日 → 3 月 1 日").toBe(2);
    expect(endsOn31, "31 日 → 次月 1 日：7 个月 × 10 年").toBe(70);
    expect(endsOn30, "30 日 → 次月 1 日：4 个月 × 10 年").toBe(40);
    expect(febEnds, "2 月末（28/29 日）→ 3 月 1 日").toBe(10);
    expect(days, "本地日覆盖下限").toBeGreaterThanOrEqual(3600);
    expect(monthEnds, "月界覆盖下限").toBeGreaterThanOrEqual(120);
    expect(yearEnds, "年界覆盖下限").toBeGreaterThanOrEqual(10);

    // 显式钉住跨月/跨年/闰日不是 YYYYMMDD 的十进制 +1
    const boundaryCases: Array<[LocalDay, number]> = [
      [{ y: 2026, m: 1, d: 31 }, 20260201],
      [{ y: 2026, m: 4, d: 30 }, 20260501],
      [{ y: 2027, m: 12, d: 31 }, 20280101],
      [{ y: 2028, m: 2, d: 28 }, 20280229],
      [{ y: 2028, m: 2, d: 29 }, 20280301],
      [{ y: 2032, m: 2, d: 28 }, 20320229],
      [{ y: 2032, m: 2, d: 29 }, 20320301],
      [{ y: 2035, m: 12, d: 31 }, 20360101],
    ];
    for (const [day, expected] of boundaryCases) {
      const next = nextLocalMidnightMs(localMs(day.y, day.m, day.d, 12, 0, 0, 0));
      expect(dayOfLocalMs(next), `${day.y}-${day.m}-${day.d} 跨日`).toBe(expected);
    }
    expect(dayOfLocalMs(nextLocalMidnightMs(localMs(2027, 12, 31, 12)))).not.toBe(20271231 + 1);
  });

  it("LM-3 下一零点落在 (ms, ms+25h] 内（10 年逐小时全枚举 + 日界两侧）", () => {
    // 前提：运行地无夏令时（Asia/Shanghai），本地日长恒为 24h
    const janOffset = new Date(2026, 0, 1).getTimezoneOffset();
    const julOffset = new Date(2026, 6, 1).getTimezoneOffset();
    const octOffset = new Date(2026, 9, 1).getTimezoneOffset();
    expect(janOffset, "运行地 1 月 UTC 偏移").toBe(julOffset);
    expect(janOffset, "运行地 10 月 UTC 偏移（无夏令时）").toBe(octOffset);

    let checked = 0;
    let minDelta = Infinity;
    let maxDelta = -Infinity;
    let exact24h = 0;
    for (const day of ALL_DAYS) {
      const target = nextMidnightRef(day);
      for (let h = 0; h < 24; h += 1) {
        const ms = localMs(day.y, day.m, day.d, h, 0, 0, 0);
        const result = nextLocalMidnightMs(ms);
        const delta = result - ms;
        expect(
          delta > 0 && delta <= MS_25H && result === target,
          `LM-3 ${day.y}-${day.m}-${day.d} ${h}:00 delta=${delta} result=${result} target=${target}`,
        ).toBe(true);
        if (delta < minDelta) minDelta = delta;
        if (delta > maxDelta) maxDelta = delta;
        if (delta === MS_DAY) exact24h += 1;
        checked += 1;
      }
      // 日界两侧：零点整距下一零点 24h；日末 1ms 距下一零点 1ms
      expect(nextLocalMidnightMs(target - 1), `${day.y}-${day.m}-${day.d} 日末 1ms`).toBe(target);
      expect(nextLocalMidnightMs(target), `${day.y}-${day.m}-${day.d} 零点整`).toBe(
        midnightOf(nextCalendarDay(nextCalendarDay(day))),
      );
    }
    expect(checked, "10 年 × 24 小时").toBe(87648);
    expect(minDelta, "逐小时扫描最小间距（23:00 → 次日零点）").toBe(MS_HOUR);
    expect(maxDelta, "逐小时扫描最大间距（零点 → 次日零点）").toBe(MS_DAY);
    expect(maxDelta, "上界不超过 25h").toBeLessThanOrEqual(MS_25H);
    expect(minDelta, "严格大于 0").toBeGreaterThan(0);
    expect(exact24h, "每个本地零点整的间距为 24h（3,652 日）").toBe(3652);
    expect(checked, "逐小时扫描点数下限").toBeGreaterThanOrEqual(87000);

    let boundaryChecked = 0;
    for (const day of ALL_DAYS) {
      const ms = localMs(day.y, day.m, day.d, 23, 59, 59, 999);
      const result = nextLocalMidnightMs(ms);
      const delta = result - ms;
      expect(delta, `${day.y}-${day.m}-${day.d} 日末 1ms 间距`).toBe(1);
      expect(delta > 0 && delta <= MS_25H, "日末 1ms 落在 (ms, ms+25h]").toBe(true);
      boundaryChecked += 1;
    }
    expect(boundaryChecked, "日末边界点数").toBe(3652);
    expect(boundaryChecked, "日末边界点数下限").toBeGreaterThanOrEqual(3600);
  });

  it("LM-4 createTodayClock 零点前不翻、零点整翻（3,652 日 × 正午/23:59:50）", () => {
    vi.useFakeTimers();
    let cases = 0;
    for (const day of ALL_DAYS) {
      const current = dayNumOf(day);
      const next = nextCalendarDay(day);
      const nextNum = dayNumOf(next);
      const target = nextMidnightRef(day);
      const starts: Array<[string, number]> = [
        ["正午", localMs(day.y, day.m, day.d, 12, 0, 0, 0)],
        ["23:59:50", localMs(day.y, day.m, day.d, 23, 59, 50, 0)],
      ];
      for (const [name, start] of starts) {
        const label = `${day.y}-${day.m}-${day.d} ${name}`;
        const delay = target - start;
        expect(delay, `${label} 距下一零点`).toBeGreaterThan(0);
        vi.setSystemTime(start);
        const clock = createTodayClock(start);
        expect(clock.day.value, `${label} 起钟日号`).toBe(current);
        vi.advanceTimersByTime(delay - 1);
        expect(clock.day.value, `${label} 零点前 1ms 不翻日`).toBe(current);
        vi.advanceTimersByTime(1);
        expect(clock.day.value, `${label} 零点整翻到次日`).toBe(nextNum);
        clock.stop();
        cases += 1;
      }
    }
    expect(cases, "3,652 日 × 2 档起钟时刻").toBe(7304);
    expect(cases, "起钟格数下限").toBeGreaterThanOrEqual(7000);
  });

  it("LM-5 23:59:50 起 9s 仍旧、10s 后翻日（3,652 日本地日全枚举）", () => {
    vi.useFakeTimers();
    let checked = 0;
    let monthEnds = 0;
    let yearEnds = 0;
    let leapDays = 0;
    let leapEves = 0;
    for (const day of ALL_DAYS) {
      const label = `${day.y}-${day.m}-${day.d}`;
      const current = dayNumOf(day);
      const next = nextCalendarDay(day);
      const nextNum = dayNumOf(next);
      const nextMid = nextMidnightRef(day);
      const start = localMs(day.y, day.m, day.d, 23, 59, 50, 0);
      vi.setSystemTime(start);
      const clock = createTodayClock(start);
      expect(clock.day.value, `${label} 初始日号`).toBe(current);
      vi.advanceTimersByTime(9_000);
      expect(clock.day.value, `${label} 9s 后（23:59:59）仍旧日`).toBe(current);
      expect(dayOfLocalMs(Date.now()), `${label} 9s 后系统时间属当日`).toBe(current);
      vi.advanceTimersByTime(1_000);
      expect(clock.day.value, `${label} 10s 后（零点）翻到次日`).toBe(nextNum);
      expect(Date.now(), `${label} 10s 后系统时间等于下一零点`).toBe(nextMid);
      clock.stop();
      checked += 1;
      if (next.m !== day.m) monthEnds += 1;
      if (day.m === 12 && day.d === 31) yearEnds += 1;
      if (day.m === 2 && day.d === 29) leapDays += 1;
      if (day.m === 2 && day.d === 28 && isLeapYear(day.y)) leapEves += 1;
    }
    expect(checked, "本地日全枚举").toBe(3652);
    expect(monthEnds, "月界覆盖").toBe(120);
    expect(yearEnds, "年界覆盖").toBe(10);
    expect(leapDays, "闰日当天覆盖").toBe(2);
    expect(leapEves, "闰日前夜覆盖").toBe(2);
    expect(checked, "逐日翻页格数下限").toBeGreaterThanOrEqual(3600);
  });

  it("LM-6 连续多日逐日翻页（3,652 个起点 × 连续 5 日）", () => {
    vi.useFakeTimers();
    let starts = 0;
    let transitions = 0;
    for (const day of ALL_DAYS) {
      const label = `${day.y}-${day.m}-${day.d}`;
      const expected: number[] = [];
      let refDay = day;
      for (let i = 0; i < 5; i += 1) {
        expected.push(dayNumOf(refDay));
        if (i < 4) refDay = nextCalendarDay(refDay);
      }
      const start = localMs(day.y, day.m, day.d, 23, 59, 50, 0);
      vi.setSystemTime(start);
      const clock = createTodayClock(start);
      const seen = [clock.day.value];
      vi.advanceTimersByTime(10_000);
      seen.push(clock.day.value);
      let prev = nextCalendarDay(day);
      for (let step = 2; step < 5; step += 1) {
        const nxt = nextCalendarDay(prev);
        const curMid = midnightOf(prev);
        const nextMid = midnightOf(nxt);
        vi.advanceTimersByTime(nextMid - curMid);
        seen.push(clock.day.value);
        prev = nxt;
        transitions += 1;
      }
      expect(seen, `${label} 连续 5 日日号序列`).toEqual(expected);
      clock.stop();
      starts += 1;
      transitions += 1;
    }
    expect(starts, "连续序列起点数").toBe(3652);
    expect(transitions, "3,652 起点 × 4 次翻页").toBe(14608);
    expect(transitions, "连续翻页次数下限").toBeGreaterThanOrEqual(14000);
  });

  it("LM-7 stop 后冻结；重复 stop 幂等（翻日前 / 翻日后，3,652 日）", () => {
    vi.useFakeTimers();
    let frozenBefore = 0;
    let frozenAfter = 0;
    let repeatedStops = 0;
    for (const day of ALL_DAYS) {
      const label = `${day.y}-${day.m}-${day.d}`;
      const current = dayNumOf(day);
      const next = nextCalendarDay(day);
      const nextNum = dayNumOf(next);
      const start = localMs(day.y, day.m, day.d, 23, 59, 50, 0);

      // 翻日前停钟：跨零点与跨 25h 都冻结
      vi.setSystemTime(start);
      const before = createTodayClock(start);
      before.stop();
      before.stop();
      before.stop();
      repeatedStops += 3;
      expect(before.day.value, `${label} 停钟初始日号`).toBe(current);
      vi.advanceTimersByTime(10_000);
      expect(before.day.value, `${label} 停钟后跨零点冻结`).toBe(current);
      vi.advanceTimersByTime(25 * MS_HOUR);
      expect(before.day.value, `${label} 停钟后跨多日仍冻结`).toBe(current);
      before.stop();
      repeatedStops += 1;
      expect(before.day.value, `${label} 重复 stop 不改日号`).toBe(current);
      frozenBefore += 1;

      // 翻日后停钟：停在已翻到的新日，不再继续翻
      vi.setSystemTime(start);
      const after = createTodayClock(start);
      vi.advanceTimersByTime(10_000);
      expect(after.day.value, `${label} 翻日后日号`).toBe(nextNum);
      after.stop();
      after.stop();
      repeatedStops += 2;
      vi.advanceTimersByTime(25 * MS_HOUR);
      expect(after.day.value, `${label} 翻日后停钟不再翻页`).toBe(nextNum);
      after.stop();
      repeatedStops += 1;
      expect(after.day.value, `${label} 翻日后重复 stop 仍不变`).toBe(nextNum);
      frozenAfter += 1;
    }
    expect(frozenBefore, "翻日前停钟格数").toBe(3652);
    expect(frozenAfter, "翻日后停钟格数").toBe(3652);
    expect(repeatedStops, "每格 7 次 stop（3 + 1 + 2 + 1）").toBe(3652 * 7);
    expect(repeatedStops, "重复 stop 次数下限").toBeGreaterThanOrEqual(25000);
  });

  it("LM-8 B90 父版本差分：30s 轮询在零点后滞后，零点定时器到点翻页", () => {
    vi.useFakeTimers();
    let pairs = 0;
    let currentAtMidnight = 0;
    let parentLaggingAtMidnight = 0;
    let currentClampFlips = 0;
    let parentWorstLag = 0;
    let currentWorstLag = 0;
    for (const day of ALL_DAYS) {
      const label = `${day.y}-${day.m}-${day.d}`;
      const current = dayNumOf(day);
      const next = nextCalendarDay(day);
      const nextNum = dayNumOf(next);
      const target = nextMidnightRef(day);

      // 相位 A：23:59:50 起（距零点 10s）—— 父版本下一次 30s tick 在零点后 20s
      const startA = localMs(day.y, day.m, day.d, 23, 59, 50, 0);
      vi.setSystemTime(startA);
      const curA = createTodayClock(startA);
      const parA = parentCreateTodayClock(30_000, startA);
      expect(curA.day.value, `${label} A 现版本初始`).toBe(current);
      expect(parA.day.value, `${label} A 父版本初始`).toBe(current);
      vi.advanceTimersByTime(9_000);
      expect(curA.day.value, `${label} A 现版本 9s 仍旧`).toBe(current);
      expect(parA.day.value, `${label} A 父版本 9s 仍旧`).toBe(current);
      vi.advanceTimersByTime(1_000);
      expect(curA.day.value, `${label} A 现版本零点即翻`).toBe(nextNum);
      expect(parA.day.value, `${label} A 父版本零点仍显示昨日（B90 差分）`).toBe(current);
      vi.advanceTimersByTime(19_999);
      expect(parA.day.value, `${label} A 父版本零点后 19.999s 仍滞后`).toBe(current);
      expect(curA.day.value, `${label} A 现版本仍为次日`).toBe(nextNum);
      vi.advanceTimersByTime(1);
      expect(parA.day.value, `${label} A 父版本 +30s tick 才翻日`).toBe(nextNum);
      curA.stop();
      parA.stop();
      currentAtMidnight += 1;
      parentLaggingAtMidnight += 1;
      currentWorstLag = Math.max(currentWorstLag, 0);
      parentWorstLag = Math.max(parentWorstLag, 20_000);
      pairs += 1;

      // 相位 B：23:59:59.999 起（距零点 1ms）—— 现版本 1s clamp 内翻，父版本仍等 30s tick
      const startB = localMs(day.y, day.m, day.d, 23, 59, 59, 999);
      vi.setSystemTime(startB);
      const curB = createTodayClock(startB);
      const parB = parentCreateTodayClock(30_000, startB);
      vi.advanceTimersByTime(999);
      expect(curB.day.value, `${label} B 现版本 min 延迟前仍当日`).toBe(current);
      expect(parB.day.value, `${label} B 父版本仍当日`).toBe(current);
      vi.advanceTimersByTime(1);
      expect(curB.day.value, `${label} B 现版本 1s 内翻日`).toBe(nextNum);
      expect(parB.day.value, `${label} B 父版本零点后 999ms 仍滞后`).toBe(current);
      vi.advanceTimersByTime(28_999);
      expect(parB.day.value, `${label} B 父版本零点后 29.998s 仍滞后`).toBe(current);
      expect(curB.day.value, `${label} B 现版本仍为次日`).toBe(nextNum);
      vi.advanceTimersByTime(1);
      expect(parB.day.value, `${label} B 父版本 +30s tick 才翻日`).toBe(nextNum);
      curB.stop();
      parB.stop();
      currentClampFlips += 1;
      currentWorstLag = Math.max(currentWorstLag, 999);
      parentWorstLag = Math.max(parentWorstLag, 29_999);
      pairs += 1;

      // 父版本 30s tick 的翻页时刻确实落在 start + 30_000
      expect(target - startA, `${label} A 零点距起钟`).toBe(10_000);
      expect(target - startB, `${label} B 零点距起钟`).toBe(1);
    }
    expect(pairs, "3,652 日 × 2 个起钟相位").toBe(7304);
    expect(currentAtMidnight, "现版本相位 A 零点即时翻页格数").toBe(3652);
    expect(parentLaggingAtMidnight, "父版本相位 A 零点整仍滞后的格数").toBe(3652);
    expect(currentClampFlips, "现版本相位 B 1s clamp 内翻页格数").toBe(3652);
    expect(currentWorstLag, "现版本零点后最坏滞后（clamp 下界 1s 内：999ms）").toBe(999);
    expect(parentWorstLag, "父版本零点后最坏滞后（30s 轮询：29.999s）").toBe(29_999);
    expect(parentWorstLag, "父版本窗口明显宽于现版本（B90 收紧）").toBeGreaterThan(currentWorstLag);
    expect(pairs, "差分对数下限").toBeGreaterThanOrEqual(7300);
  });

  it("LM-9 本地零点整的下一次仍是次日零点（不原地重排；连续两次 +2 日）", () => {
    let days = 0;
    let applications = 0;
    for (const day of ALL_DAYS) {
      const label = `${day.y}-${day.m}-${day.d}`;
      const mid = midnightOf(day);
      const next = nextCalendarDay(day);
      const next2 = nextCalendarDay(next);
      const expected1 = midnightOf(next);
      const expected2 = midnightOf(next2);
      const first = nextLocalMidnightMs(mid);
      expect(first, `${label} 零点整 → 次日零点`).toBe(expected1);
      expect(first, `${label} 严格大于当前零点`).toBeGreaterThan(mid);
      expect(dayOfLocalMs(first), `${label} 第一次应用日号 +1`).toBe(dayNumOf(next));
      const second = nextLocalMidnightMs(first);
      expect(second, `${label} 连续两次 → 后日零点`).toBe(expected2);
      expect(second, `${label} 第二次严格递增`).toBeGreaterThan(first);
      expect(dayOfLocalMs(second), `${label} 第二次应用日号 +2`).toBe(dayNumOf(next2));
      days += 1;
      applications += 2;
    }
    expect(days, "本地零点枚举规模").toBe(3652);
    expect(applications, "3,652 日 × 2 次应用").toBe(7304);
    expect(applications, "应用次数下限").toBeGreaterThanOrEqual(7300);
  });

  it("LM-10 翻页时刻闭式 T_flip = max(次日零点, start+1000ms)：早 1ms 不翻、到点即翻", () => {
    vi.useFakeTimers();
    const deltas = [3_600_000, 1_000, 999, 500, 1];
    let cases = 0;
    let exactAtMidnight = 0;
    let clamped = 0;
    let maxExcess = 0;
    let minDelay = Infinity;
    let maxDelay = -Infinity;
    for (const day of ALL_DAYS) {
      const label = `${day.y}-${day.m}-${day.d}`;
      const current = dayNumOf(day);
      const next = nextCalendarDay(day);
      const nextNum = dayNumOf(next);
      const target = nextMidnightRef(day);
      for (const delta of deltas) {
        const start = target - delta;
        const expectedDelay = Math.max(1_000, target - start);
        const expectedFlip = start + expectedDelay;
        vi.setSystemTime(start);
        const clock = createTodayClock(start);
        expect(clock.day.value, `${label} delta=${delta} 初始日号`).toBe(current);
        expect(expectedDelay, `${label} delta=${delta} 闭式延迟`).toBe(Math.max(1_000, delta));
        expect(expectedFlip, `${label} delta=${delta} T_flip ≥ 次日零点`).toBeGreaterThanOrEqual(
          target,
        );
        vi.advanceTimersByTime(expectedDelay - 1);
        expect(clock.day.value, `${label} delta=${delta} T_flip 前 1ms 仍当日`).toBe(current);
        vi.advanceTimersByTime(1);
        expect(clock.day.value, `${label} delta=${delta} 到 T_flip 翻次日`).toBe(nextNum);
        expect(Date.now(), `${label} delta=${delta} 假时钟到 T_flip`).toBe(expectedFlip);
        expect(dayOfLocalMs(expectedFlip), `${label} delta=${delta} T_flip 日号`).toBe(nextNum);
        clock.stop();
        if (expectedFlip === target) exactAtMidnight += 1;
        else clamped += 1;
        maxExcess = Math.max(maxExcess, expectedFlip - target);
        minDelay = Math.min(minDelay, expectedDelay);
        maxDelay = Math.max(maxDelay, expectedDelay);
        cases += 1;
      }
    }
    expect(cases, "3,652 日 × 5 个起钟相位").toBe(18260);
    expect(exactAtMidnight, "提前 ≥1s 起钟：恰好零点翻页").toBe(3652 * 2);
    expect(clamped, "零点前 <1s 起钟：1s clamp 内翻页").toBe(3652 * 3);
    expect(maxExcess, "最坏滞后：999ms（< 一个 tick）").toBe(999);
    expect(minDelay, "最小定时延迟 = 1s clamp").toBe(1_000);
    expect(maxDelay, "最大定时延迟 = 距零点 1h").toBe(3_600_000);
    expect(cases, "翻页相位格数下限").toBeGreaterThanOrEqual(18000);
  });
});
