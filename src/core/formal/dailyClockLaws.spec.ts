/**
 * 形式化验证 · 今日天道无题日与跨零点翻页（DC 组）
 *
 * ## 由来
 *
 * 3824e53f 修了两处日期可达问题，`dailyChallengeRollover.spec.ts` 只给了 6 条代表性样例：
 *
 * ```text
 *   2027-06-26        十六个候选全被裁判驳回 → todayChallenge 返回 null（无题日）
 *   跨本地零点        页面开着过夜不换题；useToday / createTodayClock 让日号滚动
 *   dayOfLocalMs      与 todayLocalNum 同一本地日口径
 * ```
 *
 * 本文件把这两处从「样例回归」扩成**显式命题 + 有限域全枚举**，每条给出定义域与规模：
 *
 * ```text
 *   DC-1  无题日 ⇒ 候选恰 16 条且全驳回
 *   DC-2  有题日 ⇒ 末位通过项与 todayChallenge 同界、唯一位点
 *   DC-3  有题日 draft/verdict 落在合法域内，且对同一 draft 再裁判结果相同
 *   DC-4  候选轨迹的结构域（1..16、索引连续、仅末位可为通过、world 有效）
 *   DC-5  同 day 调用确定性（连续重复 / 冷缓存重算 / 显式 day 与系统时钟无关）
 *   DC-6  dailySkipNote 为 null ⇔ 首位通过或全驳回
 *   DC-7  dailySkipNote 非空时与候选轨迹逐段同源（计数 / 界名序 / 理由括号 / 落点）
 *   DC-8  2027-06-26 无题日已登记边界；扫描域内唯一；相邻日有题
 *   DC-9  createTodayClock 跨本地零点翻页（月/年界、连续多日、tick 边界、停钟冻结）
 *   DC-10 dayOfLocalMs 与 todayLocalNum / todayNumber 同口径（2026–2035 本地日界全枚举）
 *   DC-11 跨零点默认日号换题（todayChallenge() / dailyCandidates() / dailySkipNote()）
 * ```
 *
 * ## 定义域与前提
 *
 * - **日题扫描域**：2027-05-01..2027-08-31 的 123 个本地日（含已登记的 2027-06-26），
 *   每日期望 `todayChallenge(day)` / `dailyCandidates(day)` / `dailySkipNote(day)`
 *   各读两次；另对前 5 日做「扫描 363 个候选之后」的冷缓存重算。
 *   全 10 年（2026–2035）逐日扫描属并行 fuzz 任务（task-84/85）的题面，本组只证明
 *   该 123 日窗口与 2027 全年已知唯一无题日这一登记边界。
 * - **日钟/本地日域**：2026-01-01..2035-12-31 共 3,652 个本地日，每日取
 *   `[mid-1, mid, mid+1, noon, nextMid-1]` 五个时刻断言本地日号映射；
 *   假时钟 `todayLocalNum` / `todayNumber` 抽样 10 年 × 6 个跨年月界时刻 = 60 点；
 *   `createTodayClock` 跨 2026-01..2028-01 的 25 个月界 + 1 组连续 4 日 + tick/停钟边界。
 * - **时区**：本轮运行环境为 Asia/Shanghai（无夏令时）；所有时刻用本地 Date 构造，
 *   测的是「本地日历日」口径本身，不依赖 UTC 偏移的具体数值。
 * - **前提**：`draftAt` 是 `todayChallenge` 与 `dailyCandidates` 共用的一处草案生成
 *   （`src/core/dailyChallenge.ts:87-97`），`dailyCandidates` 的返回只暴露 `worldId`
 *   与驳回理由 —— 故「同 draft」的可观察部分是「同界 + 同通过位点 + 裁判复核同值」，
 *   中间候选的 mutator/pact 未导出，不在本组可观察域内。
 *
 * 产品源码、既有 spec 均未修改；判据全部走公开导出函数。
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import {
  dailyCandidates,
  dailySkipNote,
  todayChallenge,
  todayNumber,
  type DailyCandidate,
  type DailyChallenge,
} from "@/core/dailyChallenge";
import { verifyChallenge } from "@/core/challenge";
import { BUILD_PROFILES } from "@/core/buildSim";
import { createTodayClock } from "@/composables/useToday";
import { dayOfLocalMs, todayLocalNum } from "@/utils/time";
import { CELESTIAL_WORLDS } from "@/data/endgame";
import { MUTATORS } from "@/data/mutators";
import { PACTS } from "@/data/pacts";

const MAX_CANDIDATES = 16;
const NO_CHALLENGE_DAY = 20270626;
const DIFFICULTY_LABELS = ["闲庭信步", "略有凶险", "凶险", "九死一生"];
const REJECT_REASONS = ["此局近乎无解,天道不受此约", "此局形同虚设,不配称为挑战"];

const WORLD_NAME = new Map(CELESTIAL_WORLDS.map((w) => [w.id, w.name]));
const WORLD_IDS = new Set(CELESTIAL_WORLDS.map((w) => w.id));
const MUTATOR_IDS = new Set(MUTATORS.map((m) => m.id));
const PACT_IDS = new Set(PACTS.map((p) => p.id));

/** 2027-05-01..2027-08-31：含已登记无题日的 123 日扫描窗口 */
function scanDays(): number[] {
  const out: number[] = [];
  for (let m = 5; m <= 8; m += 1) {
    const last = new Date(2027, m, 0).getDate();
    for (let d = 1; d <= last; d += 1) out.push(2027 * 10000 + m * 100 + d);
  }
  return out;
}

const SCAN_DAYS = scanDays();

interface DayReading {
  day: number;
  challenge: DailyChallenge | null;
  rows: DailyCandidate[];
  note: string | null;
}

interface DaySnapshot {
  warm: DayReading;
  repeat: DayReading;
}

function readDay(day: number): DayReading {
  return {
    day,
    challenge: todayChallenge(day),
    rows: dailyCandidates(day),
    note: dailySkipNote(day),
  };
}

let snapshots: DaySnapshot[] = [];
let coldRechecks: Array<{ day: number; before: DayReading; after: DayReading }> = [];

beforeAll(() => {
  snapshots = SCAN_DAYS.map((day) => ({ warm: readDay(day), repeat: readDay(day) }));
  // 扫完 123 日（363 次候选裁判，远超 VERDICT_CACHE_MAX=64）后重算最早 5 日
  coldRechecks = snapshots.slice(0, 5).map((snap) => ({
    day: snap.warm.day,
    before: snap.warm,
    after: readDay(snap.warm.day),
  }));
}, 60_000);

afterEach(() => {
  vi.useRealTimers();
});

function snapshotOf(day: number): DayReading {
  const found = snapshots.find((s) => s.warm.day === day);
  if (!found) throw new Error(`day ${day} not in scan domain`);
  return found.warm;
}

/** 本地日历日号参考：直接读 Date 的本地 getter（与 dayOfLocalMs 的独立算式） */
function localDayNum(y: number, m: number, d: number): number {
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() * 10000 + (dt.getMonth() + 1) * 100 + dt.getDate();
}

describe("今日天道无题日与跨零点翻页（DC 组）", () => {
  it("DC-1 无题日 ⇒ dailyCandidates 恰 16 条且全驳回", () => {
    const nullDays = snapshots.filter((s) => s.warm.challenge === null);
    expect(
      nullDays.map((s) => s.warm.day),
      "扫描域内无题日登记",
    ).toEqual([NO_CHALLENGE_DAY]);
    let checkedRows = 0;
    for (const s of nullDays) {
      const rows = s.warm.rows;
      expect(rows, "无题日候选数应为上限 16").toHaveLength(MAX_CANDIDATES);
      rows.forEach((r, i) => {
        expect(r.index, `无题日 ${s.warm.day} 第 ${i} 条 index`).toBe(i);
        expect(typeof r.rejected, `无题日 ${s.warm.day} 第 ${i} 条驳回理由类型`).toBe("string");
        expect(r.rejected, `无题日 ${s.warm.day} 第 ${i} 条应被驳回`).not.toBeNull();
        expect(r.rejected!.length, `无题日 ${s.warm.day} 第 ${i} 条理由非空`).toBeGreaterThan(0);
        expect(WORLD_IDS.has(r.worldId), `无题日 ${s.warm.day} 第 ${i} 条世界在表内`).toBe(true);
      });
      expect(s.warm.note, "无题日不该报「掠过 N 处」").toBeNull();
      checkedRows += rows.length;
    }
    expect(checkedRows, "无题日全驳回行数下限").toBeGreaterThanOrEqual(MAX_CANDIDATES);
    expect(checkedRows, "无题日全驳回行数").toBe(16);
  });

  it("DC-2 有题日 ⇒ 候选末尾通过项与 todayChallenge 同界且通过唯一位于末位", () => {
    let checked = 0;
    for (const s of snapshots) {
      const { challenge, rows, day } = s.warm;
      if (!challenge) continue;
      const last = rows[rows.length - 1]!;
      expect(last.rejected, `有题日 ${day} 末位应为通过项`).toBeNull();
      expect(last.worldId, `有题日 ${day} 末位界应与今日题同界`).toBe(challenge.draft.worldId);
      expect(challenge.day, `有题日 ${day} 的 day 字段`).toBe(day);
      expect(challenge.verdict.ok, `有题日 ${day} 的裁判应为通过`).toBe(true);
      expect(
        rows.filter((r) => r.rejected === null),
        `有题日 ${day} 只应有末位一条通过`,
      ).toHaveLength(1);
      checked += 1;
    }
    expect(checked, "有题日覆盖下限").toBeGreaterThanOrEqual(100);
    expect(checked + 1, "有题日 + 无题日 = 扫描域总日数").toBe(SCAN_DAYS.length);
  });

  it("DC-3 有题日 draft/verdict 落在合法域内，且对同一 draft 再裁判结果相同", () => {
    let checked = 0;
    for (const s of snapshots) {
      const challenge = s.warm.challenge;
      if (!challenge) continue;
      const { draft, verdict, day } = challenge;
      expect(WORLD_IDS.has(draft.worldId), `${day} 世界在 CELESTIAL_WORLDS 内`).toBe(true);
      expect(draft.mutatorIds, `${day} 变数恰两个`).toHaveLength(2);
      expect(new Set(draft.mutatorIds).size, `${day} 变数互异`).toBe(2);
      draft.mutatorIds.forEach((id) => {
        expect(MUTATOR_IDS.has(id), `${day} 变数 ${id} 在 MUTATORS 内`).toBe(true);
      });
      if (draft.pactId !== null) {
        expect(PACT_IDS.has(draft.pactId), `${day} 契约 ${draft.pactId} 在 PACTS 内`).toBe(true);
      }
      expect(typeof draft.name, `${day} 草案名类型`).toBe("string");
      expect(draft.name.length, `${day} 草案名非空`).toBeGreaterThan(0);

      expect(verdict.ok, `${day} verdict.ok`).toBe(true);
      expect(Number.isInteger(verdict.reward), `${day} 奖励为整数`).toBe(true);
      expect(verdict.reward, `${day} 奖励下界 30`).toBeGreaterThanOrEqual(30);
      expect(verdict.reward, `${day} 奖励上界 90`).toBeLessThanOrEqual(90);
      expect(Number.isInteger(verdict.viable), `${day} 可行流派数为整数`).toBe(true);
      expect(verdict.viable, `${day} 可行流派数下界`).toBeGreaterThanOrEqual(0);
      expect(verdict.viable, `${day} 可行流派数上界`).toBeLessThanOrEqual(BUILD_PROFILES.length);
      expect(DIFFICULTY_LABELS, `${day} 难度档名合法`).toContain(verdict.difficulty);

      const rejudged = verifyChallenge({ ...draft, mutatorIds: [...draft.mutatorIds] });
      expect(rejudged, `${day} 同一 draft 再裁判应逐字段同值`).toEqual(verdict);
      expect(rejudged?.ok, `${day} 再裁判仍通过`).toBe(true);
      checked += 1;
    }
    expect(checked, "draft/verdict 合法域覆盖下限").toBeGreaterThanOrEqual(100);
  });

  it("DC-4 候选轨迹结构域：1..16 条、索引连续、仅末位可为通过、world 合法", () => {
    expect(SCAN_DAYS.length, "扫描窗口日数（2027-05-01..2027-08-31）").toBe(123);
    expect(SCAN_DAYS[0], "扫描窗口首日").toBe(20270501);
    expect(SCAN_DAYS[SCAN_DAYS.length - 1], "扫描窗口末日").toBe(20270831);
    let rowsChecked = 0;
    let passDays = 0;
    let skipDays = 0;
    let firstPassDays = 0;
    let sameReason = 0;
    let mixedReason = 0;
    for (const s of snapshots) {
      const { challenge, rows, note, day } = s.warm;
      expect(rows.length, `${day} 候选数下界 1`).toBeGreaterThanOrEqual(1);
      expect(rows.length, `${day} 候选数上界 16`).toBeLessThanOrEqual(MAX_CANDIDATES);
      rows.forEach((r, i) => {
        expect(r.index, `${day} 第 ${i} 条 index`).toBe(i);
        expect(WORLD_IDS.has(r.worldId), `${day} 第 ${i} 条世界合法`).toBe(true);
        if (r.rejected !== null) {
          expect(typeof r.rejected, `${day} 第 ${i} 条驳回理由类型`).toBe("string");
          expect(r.rejected.length, `${day} 第 ${i} 条驳回理由非空`).toBeGreaterThan(0);
        }
        if (i < rows.length - 1) {
          expect(r.rejected, `${day} 第 ${i} 条（非末位）必须被驳回`).not.toBeNull();
        }
      });
      rowsChecked += rows.length;

      const last = rows[rows.length - 1]!;
      const firstPass = rows[0]!.rejected === null;
      expect(firstPass, `${day} 首位通过 ⇔ 候选只有 1 条`).toBe(rows.length === 1);
      expect(
        rows.filter((r) => r.rejected === null).length,
        `${day} 通过项至多 1 条`,
      ).toBeLessThanOrEqual(1);
      expect(challenge === null, `${day} todayChallenge=null ⇔ 候选末行被驳回`).toBe(
        last.rejected !== null,
      );

      if (challenge === null) {
        expect(last.rejected, `${day} 无题日末行必须被驳回`).not.toBeNull();
        expect(rows.length, `${day} 无题日必须用满 16 条候选`).toBe(MAX_CANDIDATES);
      } else {
        passDays += 1;
        expect(last.rejected, `${day} 有题日末行通过`).toBeNull();
      }
      if (firstPass) firstPassDays += 1;
      if (note !== null) {
        skipDays += 1;
        const skipped = rows.slice(0, rows.length - 1);
        if (skipped.every((r) => r.rejected === skipped[0]!.rejected)) sameReason += 1;
        else mixedReason += 1;
      }
    }
    expect(rowsChecked, "候选行覆盖下限").toBeGreaterThanOrEqual(300);
    expect(passDays, "有题日下限").toBeGreaterThanOrEqual(100);
    expect(firstPassDays, "首位通过日下限").toBeGreaterThanOrEqual(30);
    expect(skipDays, "有掠过注记日下限").toBeGreaterThanOrEqual(60);
    expect(sameReason, "理由一致注记下限").toBeGreaterThanOrEqual(10);
    expect(mixedReason, "理由混合注记下限").toBeGreaterThanOrEqual(10);
    expect(rowsChecked, "整个扫描域候选行数下限").toBeGreaterThanOrEqual(300);
  });

  it("DC-5 同 day 调用确定性：连续重复、冷缓存重算、显式 day 不受系统时钟影响", () => {
    for (const s of snapshots) {
      expect(s.repeat, `day ${s.warm.day} 连续两次调用应完全一致`).toEqual(s.warm);
    }
    expect(coldRechecks, "冷缓存重算样本数").toHaveLength(5);
    for (const { day, before, after } of coldRechecks) {
      expect(after, `day ${day} 冷缓存重算应完全一致`).toEqual(before);
    }

    // 显式传 day 时，结果不得随系统时钟（Date.now）改变
    const sampled = [NO_CHALLENGE_DAY, 20270625];
    const atTimes = [
      new Date(2026, 0, 15, 12, 0, 0).getTime(),
      new Date(2031, 7, 20, 23, 59, 59).getTime(),
    ];
    let checked = 0;
    for (const ms of atTimes) {
      vi.useFakeTimers();
      vi.setSystemTime(ms);
      for (const day of sampled) {
        expect(readDay(day), `显式 day=${day} 在系统时钟 ${ms} 下应稳定`).toEqual(snapshotOf(day));
        checked += 1;
      }
      vi.useRealTimers();
    }
    expect(checked, "显式 day × 假时钟点数").toBe(4);
  });

  it("DC-6 dailySkipNote 为 null ⇔ 首位通过或全驳回", () => {
    let nullFirstPass = 0;
    let nullAllRejected = 0;
    let nonNull = 0;
    for (const s of snapshots) {
      const { rows, note, day } = s.warm;
      const firstPass = rows[0]!.rejected === null;
      const allRejected = rows.every((r) => r.rejected !== null);
      if (firstPass || allRejected) {
        expect(note, `${day} 首位通过或全驳回时注记应为 null`).toBeNull();
        if (firstPass) nullFirstPass += 1;
        if (allRejected) nullAllRejected += 1;
      } else {
        expect(typeof note, `${day} 有掠过时应给出注记`).toBe("string");
        expect(note!.length, `${day} 注记非空`).toBeGreaterThan(0);
        nonNull += 1;
      }
    }
    expect(nullFirstPass, "首位通过日下限").toBeGreaterThanOrEqual(30);
    expect(nullAllRejected, "全驳回无题日数").toBe(1);
    expect(nonNull, "有掠过注记日下限").toBeGreaterThanOrEqual(60);
    expect(nonNull + nullFirstPass + nullAllRejected, "三类之和 = 扫描域日数").toBe(
      SCAN_DAYS.length,
    );
  });

  it("DC-7 dailySkipNote 非空时与候选轨迹逐段同源", () => {
    let checked = 0;
    let sameReason = 0;
    let mixedReason = 0;
    for (const s of snapshots) {
      const { rows, note, challenge, day } = s.warm;
      if (note === null) continue;
      const k = rows.length - 1;
      expect(k, `${day} 掠过数至少 1`).toBeGreaterThanOrEqual(1);
      expect(k, `${day} 掠过数至多 15`).toBeLessThanOrEqual(MAX_CANDIDATES - 1);
      const skipped = rows.slice(0, k);
      const names = skipped.map((r) => WORLD_NAME.get(r.worldId));
      names.forEach((name) => expect(name, `${day} 被跳过界名可查`).toBeDefined());
      const why = skipped[0]!.rejected!;
      const same = skipped.every((r) => r.rejected === why);
      const tail = same ? `（${why}）` : "";
      const lastWorld = WORLD_NAME.get(rows[k]!.worldId)!;
      expect(note, `${day} 注记格式`).toBe(
        `今日掠过 ${k} 处：${names.join("、")}${tail} → 落于${lastWorld}`,
      );
      expect(note, `${day} 注记不应漏出 undefined`).not.toContain("undefined");
      expect(note.split("→"), `${day} 注记只有一个落点箭头`).toHaveLength(2);
      if (same) expect(note, `${day} 理由一致时带括号`).toContain(`（${why}）`);
      else expect(note, `${day} 理由混合时不合并理由`).not.toContain("（");
      expect(challenge, `${day} 有注记则必有题`).not.toBeNull();
      expect(challenge!.draft.worldId, `${day} 落点即今日题界`).toBe(rows[k]!.worldId);
      if (same) sameReason += 1;
      else mixedReason += 1;
      checked += 1;
    }
    expect(checked, "非空注记覆盖下限").toBeGreaterThanOrEqual(60);
    expect(sameReason, "理由一致注记下限").toBeGreaterThanOrEqual(10);
    expect(mixedReason, "理由混合注记下限").toBeGreaterThanOrEqual(10);
  });

  it("DC-8 2027-06-26 无题日已登记边界：16 条全驳回、相邻日有题、扫描域唯一", () => {
    const boundary = snapshotOf(NO_CHALLENGE_DAY);
    expect(boundary.challenge, "2027-06-26 应无题").toBeNull();
    expect(boundary.rows, "2027-06-26 候选数").toHaveLength(16);
    expect(
      boundary.rows.map((r) => r.index),
      "候选索引 0..15",
    ).toEqual(Array.from({ length: 16 }, (_, i) => i));
    expect(
      boundary.rows.every((r) => r.rejected !== null),
      "16 条全被驳回",
    ).toBe(true);
    expect(
      boundary.rows.every((r) => WORLD_IDS.has(r.worldId)),
      "16 条世界均在表内",
    ).toBe(true);
    expect(boundary.note, "无题日注记").toBeNull();
    const reasons = new Set(boundary.rows.map((r) => r.rejected!));
    expect(reasons.size, "驳回理由至少一种").toBeGreaterThanOrEqual(1);
    for (const reason of reasons) {
      expect(REJECT_REASONS, `2027-06-26 驳回理由 ${reason}`).toContain(reason);
    }

    // 直接再调一次，确认不是快照缓存造成的假象
    expect(todayChallenge(NO_CHALLENGE_DAY)).toBeNull();
    expect(dailyCandidates(NO_CHALLENGE_DAY)).toHaveLength(16);
    expect(dailyCandidates(NO_CHALLENGE_DAY).every((r) => r.rejected !== null)).toBe(true);
    expect(dailySkipNote(NO_CHALLENGE_DAY)).toBeNull();

    for (const neighbor of [20270625, 20270627]) {
      const snap = snapshotOf(neighbor);
      expect(snap.challenge, `2027-06-26 相邻日 ${neighbor} 应有题`).not.toBeNull();
      expect(snap.challenge!.day).toBe(neighbor);
      expect(snap.rows[snap.rows.length - 1]!.rejected).toBeNull();
    }
    const nullDays = snapshots.filter((s) => s.warm.challenge === null).map((s) => s.warm.day);
    expect(nullDays, "2027-05..08 窗口内唯一无题日").toEqual([NO_CHALLENGE_DAY]);
  });

  it("DC-9 createTodayClock 跨本地零点翻页：月/年界、连续多日、tick 边界、停钟冻结", () => {
    let transitions = 0;
    for (let y = 2026; y <= 2028; y += 1) {
      for (let m = 1; m <= 12; m += 1) {
        if (y === 2028 && m > 1) continue;
        const beforeMs = new Date(y, m - 1, 1, 0, 0, 0, 0).getTime() - 10_000;
        const afterMs = new Date(y, m - 1, 1, 0, 0, 0, 0).getTime() + 1_000;
        const expectedBefore = localDayNum(y, m, 0);
        const expectedAfter = y * 10000 + m * 100 + 1;
        expect(dayOfLocalMs(beforeMs), `${y}-${m} 零点前日号`).toBe(expectedBefore);
        expect(dayOfLocalMs(afterMs), `${y}-${m} 零点后日号`).toBe(expectedAfter);
        vi.useFakeTimers();
        vi.setSystemTime(beforeMs);
        const clock = createTodayClock(1_000, beforeMs);
        expect(clock.day.value, `${y}-${m} 初始日号`).toBe(expectedBefore);
        vi.setSystemTime(afterMs);
        vi.advanceTimersByTime(1_000);
        expect(clock.day.value, `${y}-${m} 跨零点后日号`).toBe(expectedAfter);
        expect(clock.day.value, `${y}-${m} 跨零点后等于 dayOfLocalMs(now)`).toBe(
          dayOfLocalMs(afterMs),
        );
        clock.stop();
        vi.useRealTimers();
        transitions += 1;
      }
    }
    expect(transitions, "月/年界翻页格数下限").toBeGreaterThanOrEqual(24);
    expect(transitions, "2026-01..2028-01 月界数").toBe(25);

    // 连续多日：同一只日钟跨年末连翻两天
    vi.useFakeTimers();
    const start = new Date(2027, 11, 30, 23, 59, 50).getTime();
    vi.setSystemTime(start);
    const clock = createTodayClock(1_000, start);
    const seen = [clock.day.value];
    const targets = [
      new Date(2027, 11, 31, 0, 0, 1).getTime(),
      new Date(2028, 0, 1, 0, 0, 1).getTime(),
      new Date(2028, 0, 2, 0, 0, 1).getTime(),
    ];
    for (const target of targets) {
      vi.setSystemTime(target);
      vi.advanceTimersByTime(1_000);
      seen.push(clock.day.value);
    }
    expect(seen, "跨年连续翻页序列").toEqual([20271230, 20271231, 20280101, 20280102]);
    clock.stop();

    // tick 语义：系统时间过了零点但定时器未触发时仍停在旧日；触发后才翻页
    const before = new Date(2027, 5, 24, 23, 59, 50).getTime();
    const after = new Date(2027, 5, 25, 0, 0, 1).getTime();
    vi.setSystemTime(before);
    const tickClock = createTodayClock(1_000, before);
    vi.setSystemTime(after);
    expect(tickClock.day.value, "未触发 tick 前仍为旧日").toBe(20270624);
    vi.advanceTimersByTime(999);
    expect(tickClock.day.value, "未满一个 interval 仍为旧日").toBe(20270624);
    vi.advanceTimersByTime(1);
    expect(tickClock.day.value, "满一个 interval 后翻到新日").toBe(20270625);
    // 不跨日时重复 tick 稳定
    vi.setSystemTime(new Date(2027, 5, 25, 0, 0, 30).getTime());
    vi.advanceTimersByTime(3_000);
    expect(tickClock.day.value, "同日内重复 tick 稳定").toBe(20270625);
    tickClock.stop();

    // stop() 冻结日号：停钟后系统时间跨日也不再更新
    vi.setSystemTime(before);
    const stopped = createTodayClock(1_000, before);
    stopped.stop();
    vi.setSystemTime(new Date(2027, 5, 26, 0, 0, 1).getTime());
    vi.advanceTimersByTime(5_000);
    expect(stopped.day.value, "停钟后日号冻结").toBe(20270624);
  });

  it("DC-10 dayOfLocalMs 与 todayLocalNum / todayNumber 同口径（2026–2035 本地日界全枚举）", () => {
    let days = 0;
    let points = 0;
    for (let y = 2026; y <= 2035; y += 1) {
      for (let m = 1; m <= 12; m += 1) {
        const last = new Date(y, m, 0).getDate();
        for (let d = 1; d <= last; d += 1) {
          const dayNum = y * 10000 + m * 100 + d;
          const mid = new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
          const nextMid = new Date(y, m - 1, d + 1, 0, 0, 0, 0).getTime();
          const noon = new Date(y, m - 1, d, 12, 34, 56, 789).getTime();
          const label = `${y}-${m}-${d}`;
          expect(dayOfLocalMs(mid - 1), `${label} 零前一毫秒属前一日`).toBe(
            localDayNum(y, m, d - 1),
          );
          expect(dayOfLocalMs(mid), `${label} 零点整属本日`).toBe(dayNum);
          expect(dayOfLocalMs(mid + 1), `${label} 零后一毫秒属本日`).toBe(dayNum);
          expect(dayOfLocalMs(noon), `${label} 正午属本日`).toBe(dayNum);
          expect(dayOfLocalMs(nextMid - 1), `${label} 日末一毫秒属本日`).toBe(dayNum);
          expect(dayOfLocalMs(mid), `${label} 跨零点严格递增`).toBeGreaterThan(
            dayOfLocalMs(mid - 1),
          );
          days += 1;
          points += 5;
        }
      }
    }
    expect(days, "本地日枚举规模（含 2028/2032 闰年）").toBe(3652);
    expect(points, "日界检查点数").toBe(3652 * 5);

    // 假系统时间：todayLocalNum / todayNumber 与 dayOfLocalMs 逐点同值
    vi.useFakeTimers();
    let sampled = 0;
    for (let y = 2026; y <= 2035; y += 1) {
      const jan1 = new Date(y, 0, 1, 0, 0, 0, 0).getTime();
      const samples = [
        jan1,
        jan1 - 1,
        new Date(y, 2, 1, 12, 0, 0, 0).getTime(),
        new Date(y, 5, 30, 23, 59, 59, 999).getTime(),
        new Date(y, 11, 31, 23, 59, 59, 999).getTime(),
        new Date(y, 11, 31, 23, 59, 59, 999).getTime() + 1,
      ];
      for (const ms of samples) {
        vi.setSystemTime(ms);
        const expected = dayOfLocalMs(ms);
        const dt = new Date(ms);
        expect(expected, `参考本地日 y=${y}`).toBe(
          dt.getFullYear() * 10000 + (dt.getMonth() + 1) * 100 + dt.getDate(),
        );
        expect(todayLocalNum(), `todayLocalNum @ ${new Date(ms).toString()}`).toBe(expected);
        expect(todayNumber(), `todayNumber @ ${new Date(ms).toString()}`).toBe(expected);
        sampled += 1;
      }
    }
    expect(sampled, "假时钟采样点数（10 年 × 6）").toBe(60);
  });

  it("DC-11 跨零点默认日号换题：todayChallenge() 随本地日切换，含无题日前后", () => {
    vi.useFakeTimers();
    const steps: Array<{ ms: number; day: number; expectNull: boolean }> = [
      { ms: new Date(2027, 5, 24, 23, 59, 50).getTime(), day: 20270624, expectNull: false },
      { ms: new Date(2027, 5, 25, 0, 0, 1).getTime(), day: 20270625, expectNull: false },
      { ms: new Date(2027, 5, 25, 23, 59, 59, 999).getTime(), day: 20270625, expectNull: false },
      { ms: new Date(2027, 5, 26, 0, 0, 1).getTime(), day: 20270626, expectNull: true },
      { ms: new Date(2027, 5, 27, 0, 0, 1).getTime(), day: 20270627, expectNull: false },
    ];
    let checked = 0;
    for (const step of steps) {
      vi.setSystemTime(step.ms);
      expect(todayLocalNum(), `步进日号 ${step.day}`).toBe(step.day);
      expect(dayOfLocalMs(step.ms), `dayOfLocalMs 步进 ${step.day}`).toBe(step.day);
      const autoChallenge = todayChallenge();
      const explicitChallenge = todayChallenge(step.day);
      expect(autoChallenge, `todayChallenge() 与显式 day=${step.day} 一致`).toEqual(
        explicitChallenge,
      );
      if (step.expectNull) {
        expect(autoChallenge, `day=${step.day} 默认读应为无题`).toBeNull();
      } else {
        expect(autoChallenge, `day=${step.day} 默认读应有题`).not.toBeNull();
        expect(autoChallenge!.day).toBe(step.day);
      }
      expect(dailyCandidates(), `dailyCandidates() @ day=${step.day}`).toEqual(
        dailyCandidates(step.day),
      );
      expect(dailySkipNote(), `dailySkipNote() @ day=${step.day}`).toBe(dailySkipNote(step.day));
      checked += 1;
    }
    expect(checked, "跨零点步数").toBe(5);

    // 相邻两日默认读到的题目按日号切换，而不是停在昨日
    vi.setSystemTime(new Date(2027, 5, 24, 23, 59, 50).getTime());
    const before = todayChallenge()!;
    vi.setSystemTime(new Date(2027, 5, 25, 0, 0, 1).getTime());
    const after = todayChallenge()!;
    expect(before.day, "零点前默认题日").toBe(20270624);
    expect(after.day, "零点后默认题日").toBe(20270625);
    expect(before.day, "跨日 day 字段必须变化").not.toBe(after.day);
  });
});
