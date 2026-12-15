/**
 * 今日天道 · 跨日旧题拒绝与未择道途守卫（F84 属性化）
 *
 * ## 历史缺陷（commit `becce1e5` 修复，fuzz30 搜出）
 *
 * `undertakeDaily(daily)` 从前只比较 `dailyDoneDay === daily.day`，不校验
 * `daily.day === todayNumber()`。界面 `useToday()` 默认 30 秒一拍，本地零点后
 * ≤30 秒内仍持有昨日 `daily`：
 *
 * ```text
 *   旧实现：跨日旧题仍被受理 → 扣 15 道源、发昨日赏、把 dailyDoneDay 写成昨日；
 *           周期换题后今日题还能再领一次（「过了今日就丢」失效）
 *   修复后：入口校验日号，不匹配即返回 null，不扣费、不发赏、不写完成日
 * ```
 *
 * 本文件把固定样例改写成**种子化属性**：随机本地日期/时刻、玩家境界与道途、
 * 道源余额、旧题偏移天数。断言统一写成
 * `expect(() => assertProperty(...)).not.toThrow()`。
 *
 * ## 属性
 *
 * ```text
 * F84-① 跨日旧题被拒：任意当前日/旧题日/时刻/境界/道途/道源，旧题返回 null，
 *       道源不扣不发、dailyDoneDay/里程碑/纪录/道痕不变，并提示旧题作废（旧实现红）
 * F84-② 未择道途不扣不发（守卫）：当前日题在无道途时返回 null，道源、完成日、
 *       里程碑、纪录、道痕全不动；与 B91 登记的「无道途静默分支」同口径
 * F84-③ 今日题仍可应战一次（守卫）：跨日门只拦旧题，不误伤今日题；应战账
 *       （扣门票 / 发赏 / 记完成日 / 只记 first_daily）、失败不记完成、同日已了
 *       再点不扣不再发，且不写自写挑战的纪录与道痕
 * ```
 *
 * ## 输入空间与收缩
 *
 * ```text
 * 本地日期   2026-01-01..2035-12-31 的随机合法日（今日题跳过两个无题日）
 * 旧题日     当前日提前 1..14 个本地日；若撞上无题日再顺延提前（仍属跨日旧题）
 * 时刻       当前日 00:00:00..23:59:59 的随机秒（跨零点后任意时刻均须拒绝旧题）
 * 玩家       境界 真仙(9)..混沌道祖(20)；道途从 DAO_PATHS 随机一条
 * 道源       门票 15 + 0..500 随机余额（旧实现必够扣费，红点在账目而非余额不足）
 * 收缩       数值字段走 shrinkNumbers，候选必须仍在定义域内（合法日历、有题日、
 *            境界 ≥ 真仙、余额 ≥ 门票），故最小反例能继续打中旧实现的扣费路径
 * ```
 *
 * 旧实现红点与运行结果见 `docs/verification/property-tests.md` 第五十批。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { todayChallenge, undertakeDaily, type DailyChallenge } from "@/core/dailyChallenge";
import { CHALLENGE_ENTRY_COST } from "@/core/challenge";
import { DAO_PATHS } from "@/data/endgame";
import { MAX_MAJOR, WORLD_BREAK_MAJOR } from "@/data/realms";
import type { DaoPathId } from "@/types";
import { useEndgameStore } from "@/stores/endgame";
import { usePlayerStore } from "@/stores/player";
import { useUiStore } from "@/stores/ui";
import { assertProperty, int, shrinkNumbers } from "@/test/propertyHarness";

/** 今日天道按日号确定性生成；按日缓存避免 shrink 时重复跑裁判 */
const challengeCache = new Map<number, DailyChallenge | null>();

function challengeOf(day: number): DailyChallenge | null {
  if (!challengeCache.has(day)) challengeCache.set(day, todayChallenge(day));
  return challengeCache.get(day)!;
}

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

function dayNumber(year: number, month: number, day: number): number {
  return year * 10000 + month * 100 + day;
}

function dateAt(year: number, month: number, day: number, secOfDay: number): Date {
  return new Date(year, month - 1, day, 0, 0, secOfDay);
}

/** 随机抽一个真实有题的本地日；无题日（2027-06-26 / 2030-01-09）顺延到下一日 */
function pickChallengeDate(rng: () => number): { year: number; month: number; day: number } {
  let year = int(rng, 2026, 2035);
  let month = int(rng, 1, 12);
  let day = int(rng, 1, daysInMonth(year, month));
  for (let tries = 0; tries < 20; tries += 1) {
    if (challengeOf(dayNumber(year, month, day))) return { year, month, day };
    const next = shiftDay(year, month, day, 1);
    year = next.year;
    month = next.month;
    day = next.day;
  }
  return { year, month, day };
}

interface EndgameSnapshot {
  daoSource: number;
  dailyDoneDay: number | null;
  milestones: string[];
  records: string;
  marks: number;
  worldClears: string;
}

function snapshotEndgame(): EndgameSnapshot {
  const e = useEndgameStore();
  return {
    daoSource: e.daoSource,
    dailyDoneDay: e.dailyDoneDay,
    milestones: e.milestones.map((m) => m.id),
    records: JSON.stringify(e.records),
    marks: e.marks.length,
    worldClears: JSON.stringify(e.worldClears),
  };
}

function endgameDiff(before: EndgameSnapshot, after: EndgameSnapshot): string | null {
  if (after.daoSource !== before.daoSource) {
    return `道源 ${before.daoSource} → ${after.daoSource}（旧题/未择道途不应扣费或发赏）`;
  }
  if (after.dailyDoneDay !== before.dailyDoneDay) {
    return `dailyDoneDay ${String(before.dailyDoneDay)} → ${String(after.dailyDoneDay)}`;
  }
  if (JSON.stringify(after.milestones) !== JSON.stringify(before.milestones)) {
    return `milestones ${JSON.stringify(before.milestones)} → ${JSON.stringify(after.milestones)}`;
  }
  if (after.records !== before.records) {
    return `records ${before.records} → ${after.records}`;
  }
  if (after.marks !== before.marks) {
    return `道痕数 ${before.marks} → ${after.marks}`;
  }
  if (after.worldClears !== before.worldClears) {
    return `worldClears ${before.worldClears} → ${after.worldClears}`;
  }
  return null;
}

/**
 * 造一份真仙以上、已择道途（或刻意不择）的玩家，道源恰为门票 + extra。
 * 与 fuzz30 的夹具同源：用 `advanceRealm` 升境，注册道途走 store 的 `chooseDao`
 * （不记 first_dao，里程碑只留「今日天道」自己该记的那一枚）。
 */
function initCelestialPlayer(major: number, path: DaoPathId | null, source: number): void {
  resetPinia();
  const player = usePlayerStore();
  player.initCharacter("日课探针", { roots: [] } as never);
  for (let m = 0; m < major; m += 1) {
    for (let s = 0; s < 9; s += 1) player.advanceRealm();
    player.advanceRealm();
  }
  const endgame = useEndgameStore();
  if (path !== null) endgame.chooseDao(path);
  endgame.addDaoSource(source);
}

function sourceOf(extra: number): number {
  return CHALLENGE_ENTRY_COST + extra;
}

/* 非空转读数：F84-③ 的胜负两分支都必须至少被走到一次 */
let sawClearedDaily = false;
let sawFailedDaily = false;

/* ------------------------------------------------------------------ */
/* F84-① 跨日旧题拒绝                                                  */
/* ------------------------------------------------------------------ */

interface StaleDailyInput {
  year: number;
  month: number;
  day: number;
  timeSec: number;
  staleOffsetDays: number;
  major: number;
  sourceExtra: number;
  pathIndex: number;
}

function genStaleDaily(rng: () => number): StaleDailyInput {
  const cur = pickChallengeDate(rng);
  let staleOffsetDays = int(rng, 1, 14);
  let stale = shiftDay(cur.year, cur.month, cur.day, -staleOffsetDays);
  for (let tries = 0; tries < 20; tries += 1) {
    if (challengeOf(dayNumber(stale.year, stale.month, stale.day))) break;
    staleOffsetDays += 1;
    stale = shiftDay(cur.year, cur.month, cur.day, -staleOffsetDays);
  }
  return {
    year: cur.year,
    month: cur.month,
    day: cur.day,
    timeSec: int(rng, 0, 86_399),
    staleOffsetDays,
    major: int(rng, WORLD_BREAK_MAJOR, MAX_MAJOR),
    sourceExtra: int(rng, 0, 500),
    pathIndex: int(rng, 0, DAO_PATHS.length - 1),
  };
}

function staleDayOf(input: StaleDailyInput): { year: number; month: number; day: number } {
  return shiftDay(input.year, input.month, input.day, -input.staleOffsetDays);
}

function inStaleDomain(input: StaleDailyInput): boolean {
  if (!validDate(input.year, input.month, input.day)) return false;
  if (!Number.isInteger(input.timeSec) || input.timeSec < 0 || input.timeSec > 86_399) {
    return false;
  }
  if (
    !Number.isInteger(input.staleOffsetDays) ||
    input.staleOffsetDays < 1 ||
    input.staleOffsetDays > 400
  ) {
    return false;
  }
  if (
    !Number.isInteger(input.major) ||
    input.major < WORLD_BREAK_MAJOR ||
    input.major > MAX_MAJOR
  ) {
    return false;
  }
  if (!Number.isInteger(input.sourceExtra) || input.sourceExtra < 0 || input.sourceExtra > 500) {
    return false;
  }
  if (
    !Number.isInteger(input.pathIndex) ||
    input.pathIndex < 0 ||
    input.pathIndex >= DAO_PATHS.length
  ) {
    return false;
  }
  const stale = staleDayOf(input);
  if (!validDate(stale.year, stale.month, stale.day)) return false;
  return challengeOf(dayNumber(stale.year, stale.month, stale.day)) !== null;
}

function checkStaleDaily(input: StaleDailyInput): string | null {
  if (!inStaleDomain(input)) return `夹具越出定义域：${JSON.stringify(input)}`;
  const stalePos = staleDayOf(input);
  const staleDay = dayNumber(stalePos.year, stalePos.month, stalePos.day);
  const stale = challengeOf(staleDay);
  if (!stale) return `夹具：旧题目 ${staleDay} 没有今日天道`;

  vi.setSystemTime(dateAt(input.year, input.month, input.day, input.timeSec));
  initCelestialPlayer(input.major, DAO_PATHS[input.pathIndex]!.id, sourceOf(input.sourceExtra));
  // initCelestialPlayer 重置了 pinia，notify 落点需要在新 pinia 里重新接上
  const freshUi = useUiStore();
  const before = snapshotEndgame();

  const result = undertakeDaily(stale);
  if (result !== null) {
    const endgame = useEndgameStore();
    return (
      `跨日旧题（题目日 ${staleDay}，当前日 ${dayNumber(input.year, input.month, input.day)}）` +
      `仍被受理并返回战果（cleared=${result.report.cleared}，` +
      `rewardDaoSource=${result.rewardDaoSource}，` +
      `道源 ${before.daoSource} → ${endgame.daoSource}，` +
      `dailyDoneDay=${String(endgame.dailyDoneDay)}）—— 过了今日就丢的承诺失效`
    );
  }
  const diff = endgameDiff(before, snapshotEndgame());
  if (diff) return `跨日旧题被拒时账目被改动：${diff}`;
  if (!freshUi.toasts.some((t) => t.text.includes("今日天道已换题,旧题作废"))) {
    return `跨日旧题被拒时没有提示「今日天道已换题,旧题作废」（toasts=${JSON.stringify(freshUi.toasts.map((t) => t.text))}）`;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* F84-② 未择道途不扣不发（守卫）                                      */
/* ------------------------------------------------------------------ */

interface NoPathInput {
  year: number;
  month: number;
  day: number;
  timeSec: number;
  major: number;
  sourceExtra: number;
}

function genNoPath(rng: () => number): NoPathInput {
  const cur = pickChallengeDate(rng);
  return {
    year: cur.year,
    month: cur.month,
    day: cur.day,
    timeSec: int(rng, 0, 86_399),
    major: int(rng, WORLD_BREAK_MAJOR, MAX_MAJOR),
    sourceExtra: int(rng, 0, 500),
  };
}

function inNoPathDomain(input: NoPathInput): boolean {
  if (!validDate(input.year, input.month, input.day)) return false;
  if (!Number.isInteger(input.timeSec) || input.timeSec < 0 || input.timeSec > 86_399) {
    return false;
  }
  if (
    !Number.isInteger(input.major) ||
    input.major < WORLD_BREAK_MAJOR ||
    input.major > MAX_MAJOR
  ) {
    return false;
  }
  if (!Number.isInteger(input.sourceExtra) || input.sourceExtra < 0 || input.sourceExtra > 500) {
    return false;
  }
  return challengeOf(dayNumber(input.year, input.month, input.day)) !== null;
}

function checkNoPath(input: NoPathInput): string | null {
  if (!inNoPathDomain(input)) return `夹具越出定义域：${JSON.stringify(input)}`;
  const day = dayNumber(input.year, input.month, input.day);
  const daily = challengeOf(day);
  if (!daily) return `夹具：今日 ${day} 没有今日天道`;

  vi.setSystemTime(dateAt(input.year, input.month, input.day, input.timeSec));
  initCelestialPlayer(input.major, null, sourceOf(input.sourceExtra));
  const ui = useUiStore();
  const endgame = useEndgameStore();
  if (endgame.daoPath !== null) {
    return `夹具没能保持未择道途（daoPath=${endgame.daoPath}）`;
  }
  const before = snapshotEndgame();

  const result = undertakeDaily(daily);
  if (result !== null) {
    return (
      `未择道途却仍能应战今日天道并返回战果` +
      `（cleared=${result.report.cleared}，rewardDaoSource=${result.rewardDaoSource}）`
    );
  }
  const diff = endgameDiff(before, snapshotEndgame());
  if (diff) return `未择道途时账目被改动：${diff}`;
  if (ui.toasts.some((t) => t.text.includes("道源不足"))) {
    return `未择道途时误报「道源不足」（道源 ${endgame.daoSource} 明明足够）`;
  }
  if (ui.toasts.some((t) => t.text.includes("今日《今日天道》功成"))) {
    return `未择道途时仍发出了今日天道功成提示`;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* F84-③ 今日题仍可应战一次（守卫）                                     */
/* ------------------------------------------------------------------ */

interface TodayDailyInput {
  year: number;
  month: number;
  day: number;
  timeSec: number;
  major: number;
  sourceExtra: number;
  pathIndex: number;
}

function genTodayDaily(rng: () => number): TodayDailyInput {
  const cur = pickChallengeDate(rng);
  return {
    year: cur.year,
    month: cur.month,
    day: cur.day,
    timeSec: int(rng, 0, 86_399),
    major: int(rng, WORLD_BREAK_MAJOR, MAX_MAJOR),
    sourceExtra: int(rng, 0, 500),
    pathIndex: int(rng, 0, DAO_PATHS.length - 1),
  };
}

function inTodayDomain(input: TodayDailyInput): boolean {
  if (!validDate(input.year, input.month, input.day)) return false;
  if (!Number.isInteger(input.timeSec) || input.timeSec < 0 || input.timeSec > 86_399) {
    return false;
  }
  if (
    !Number.isInteger(input.major) ||
    input.major < WORLD_BREAK_MAJOR ||
    input.major > MAX_MAJOR
  ) {
    return false;
  }
  if (!Number.isInteger(input.sourceExtra) || input.sourceExtra < 0 || input.sourceExtra > 500) {
    return false;
  }
  if (
    !Number.isInteger(input.pathIndex) ||
    input.pathIndex < 0 ||
    input.pathIndex >= DAO_PATHS.length
  ) {
    return false;
  }
  return challengeOf(dayNumber(input.year, input.month, input.day)) !== null;
}

function checkTodayDaily(input: TodayDailyInput): string | null {
  if (!inTodayDomain(input)) return `夹具越出定义域：${JSON.stringify(input)}`;
  const day = dayNumber(input.year, input.month, input.day);
  const daily = challengeOf(day);
  if (!daily) return `夹具：今日 ${day} 没有今日天道`;

  vi.setSystemTime(dateAt(input.year, input.month, input.day, input.timeSec));
  initCelestialPlayer(input.major, DAO_PATHS[input.pathIndex]!.id, sourceOf(input.sourceExtra));
  useUiStore();
  const endgame = useEndgameStore();
  const beforeSource = endgame.daoSource;

  const result = undertakeDaily(daily);
  if (!result) {
    return (
      `今日题（day=${day}，major=${input.major}，道途=${String(endgame.daoPath)}）` +
      `有效且道源足够，却被当成旧题拒绝 —— 跨日门误伤今日题`
    );
  }
  const cleared = result.report.cleared;
  if (cleared) sawClearedDaily = true;
  else sawFailedDaily = true;
  const expectedReward = cleared ? daily.verdict.reward : 0;
  if (result.rewardDaoSource !== expectedReward) {
    return (
      `今日天道${cleared ? "功成" : "未竟"}却回报 rewardDaoSource=${result.rewardDaoSource}，` +
      `应为 ${expectedReward}`
    );
  }
  const expectedSource = beforeSource - CHALLENGE_ENTRY_COST + expectedReward;
  if (endgame.daoSource !== expectedSource) {
    return (
      `今日天道应战后道源 ${endgame.daoSource}，按「扣 ${CHALLENGE_ENTRY_COST} + ` +
      `发 ${expectedReward}」应为 ${expectedSource}`
    );
  }
  if (cleared) {
    if (endgame.dailyDoneDay !== day) {
      return `今日天道已功成，dailyDoneDay=${String(endgame.dailyDoneDay)}，应为 ${day}`;
    }
    if (!endgame.milestones.some((m) => m.id === "first_daily")) {
      return `今日天道首通没有记下 first_daily 里程碑`;
    }
    const second = undertakeDaily(daily);
    if (second !== null) {
      return `同日已完成的今日天道仍可再次应战（返回了战果，说明日限一次失效）`;
    }
    if (endgame.daoSource !== expectedSource) {
      return `同日第二次应战被拒后道源仍变化：${expectedSource} → ${endgame.daoSource}`;
    }
    if (endgame.milestones.filter((m) => m.id === "first_daily").length !== 1) {
      return `first_daily 被记了 ${endgame.milestones.filter((m) => m.id === "first_daily").length} 次`;
    }
  } else {
    if (endgame.dailyDoneDay !== null) {
      return `今日天道未竟却把 dailyDoneDay 写成 ${String(endgame.dailyDoneDay)}`;
    }
    if (endgame.milestones.some((m) => m.id === "first_daily")) {
      return `今日天道未竟却记下了 first_daily 里程碑`;
    }
  }
  if (Object.keys(endgame.records).length !== 0) {
    return `今日天道被写进自写挑战纪录：${JSON.stringify(endgame.records)}`;
  }
  if (endgame.marks.length !== 0) {
    return `今日天道被写进道痕 ${endgame.marks.length} 条 —— 自写挑战与系统日题应分开记`;
  }
  return null;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("F84 · 今日天道跨日旧题拒绝与未择道途守卫", () => {
  it("F84-① 跨日旧题返回 null：不扣不发、不改完成日/里程碑/纪录/道痕", () => {
    expect(() =>
      assertProperty<StaleDailyInput>({
        name: "F84 跨日旧题拒绝应战",
        seed: 0x84f84,
        runs: 16,
        gen: genStaleDaily,
        check: checkStaleDaily,
        shrink: (input, stillFails) =>
          shrinkNumbers(
            input,
            [
              "year",
              "month",
              "day",
              "timeSec",
              "staleOffsetDays",
              "major",
              "sourceExtra",
              "pathIndex",
            ],
            (candidate) => inStaleDomain(candidate) && stillFails(candidate),
          ),
      }),
    ).not.toThrow();
  });

  it("F84-② 未择道途不扣不发（守卫：B91 无道途静默分支）", () => {
    expect(() =>
      assertProperty<NoPathInput>({
        name: "F84 未择道途不扣不发",
        seed: 0x84a84,
        runs: 16,
        gen: genNoPath,
        check: checkNoPath,
        shrink: (input, stillFails) =>
          shrinkNumbers(
            input,
            ["year", "month", "day", "timeSec", "major", "sourceExtra"],
            (candidate) => inNoPathDomain(candidate) && stillFails(candidate),
          ),
      }),
    ).not.toThrow();
  });

  it("F84-③ 今日题仍可应战一次（守卫：跨日门不误伤今日题）", () => {
    sawClearedDaily = false;
    sawFailedDaily = false;
    expect(() =>
      assertProperty<TodayDailyInput>({
        name: "F84 今日题照常可应战一次",
        seed: 0x84c84,
        runs: 16,
        gen: genTodayDaily,
        check: checkTodayDaily,
        shrink: (input, stillFails) =>
          shrinkNumbers(
            input,
            ["year", "month", "day", "timeSec", "major", "sourceExtra", "pathIndex"],
            (candidate) => inTodayDomain(candidate) && stillFails(candidate),
          ),
      }),
    ).not.toThrow();
    expect(sawClearedDaily, "随机输入没有走到「今日天道功成」分支").toBe(true);
    expect(sawFailedDaily, "随机输入没有走到「今日天道未竟」分支").toBe(true);
  });
});
