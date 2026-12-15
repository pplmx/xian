/**
 * 今日天道 · 应战账（undertakeDaily）的状态机与跨日旧题门。
 *
 * ## 覆盖的边界（fuzz30）
 *
 * ```text
 *   成功       扣 15 / 发 verdict.reward / 记 dailyDoneDay / 只记 first_daily
 *              不写自写挑战的 best_custom 与道痕（isDaily 分支）
 *   幂等       同日再应战：返回 null、不扣不发、不改写里程碑
 *   失败重试   未竟不记 dailyDoneDay，可自费再战；失败与成功都不留道痕
 *   换日再战   昨日已成不挡今日；first_daily 只记一次
 *   道源不足   <15：不扣费、不标记、提示尚差；恰 15：可应战
 *   未择道途   返回 null、不扣费、不标记（界面上无入口）
 *   跨日旧题   本地零点后拿昨日 daily：返回 null、不扣不发、提示已换题（fuzz30 修复）
 * ```
 *
 * 固定本地日 2027-06-25（赏 52 · 可行 2）与 2027-06-27（赏 57 · 可行 3），
 * 均来自 2026-2035 全量日期扫描的固定种子结果；真仙 12 境以上可稳定清场，
 * 真仙 9 境（未成形档）稳定止步第 1 战。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { usePlayerStore } from "@/stores/player";
import { useEndgameStore } from "@/stores/endgame";
import { useUiStore } from "@/stores/ui";
import { todayChallenge, undertakeDaily } from "@/core/dailyChallenge";
import { CHALLENGE_ENTRY_COST } from "@/core/challenge";

const DAY = 20270625;
const DAY_NEXT = 20270627;
const REWARD = 52;
const REWARD_NEXT = 57;

let ui: ReturnType<typeof useUiStore>;

/** 把假时钟停在某个本地日的中午，让 `todayNumber()` 与显式 day 一致 */
function atLocalDay(day: number, hour = 12): void {
  const y = Math.floor(day / 10000);
  const m = Math.floor(day / 100) % 100;
  const d = day % 100;
  vi.setSystemTime(new Date(y, m - 1, d, hour, 0, 0));
}

function celestialPlayer(
  major: number,
  opts: { daoPath?: "sword" | null; source?: number } = {},
): ReturnType<typeof usePlayerStore> {
  const player = usePlayerStore();
  player.initCharacter("日课探针", { roots: [] } as never);
  for (let m = 0; m < major; m += 1) {
    for (let s = 0; s < 9; s += 1) player.advanceRealm();
    player.advanceRealm();
  }
  const endgame = useEndgameStore();
  if (opts.daoPath !== null) endgame.chooseDao(opts.daoPath ?? "sword");
  const source = opts.source ?? 1000;
  if (source > 0) endgame.addDaoSource(source);
  return player;
}

beforeEach(() => {
  vi.useFakeTimers();
  resetPinia();
  ui = useUiStore();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("今日天道 · 应战账", () => {
  it("应战成功：扣 15 发 52，记当日，只记 first_daily，不写自写挑战账", () => {
    atLocalDay(DAY);
    celestialPlayer(12, { source: 1000 });
    const endgame = useEndgameStore();
    const daily = todayChallenge(DAY)!;
    expect(daily.verdict).toEqual({
      ok: true,
      difficulty: "略有凶险",
      viable: 2,
      reward: REWARD,
    });

    const result = undertakeDaily(daily);
    expect(result, "今日天道应战没有返回战果").not.toBeNull();
    expect(result!.report.cleared).toBe(true);
    expect(result!.rewardDaoSource).toBe(REWARD);
    expect(endgame.daoSource).toBe(1000 - CHALLENGE_ENTRY_COST + REWARD);
    expect(endgame.dailyDoneDay).toBe(DAY);
    // 今日天道是系统生成的另一条：不写自写挑战的里程碑 / 极限纪录 / 道痕
    expect(endgame.milestones.map((m) => m.id)).toEqual(["first_daily"]);
    expect(endgame.records).toEqual({});
    expect(endgame.marks).toEqual([]);
    expect(ui.toasts.some((t) => t.text.includes("今日《今日天道》功成!道源 +52"))).toBe(true);
  });

  it("同日再应战幂等：不扣不发、不改里程碑，只提示明日再会", () => {
    atLocalDay(DAY);
    celestialPlayer(12, { source: 1000 });
    const endgame = useEndgameStore();
    const daily = todayChallenge(DAY)!;
    undertakeDaily(daily);
    const afterFirst = endgame.daoSource;

    expect(undertakeDaily(daily)).toBeNull();
    expect(endgame.daoSource).toBe(afterFirst);
    expect(endgame.dailyDoneDay).toBe(DAY);
    expect(endgame.milestones.map((m) => m.id)).toEqual(["first_daily"]);
    expect(ui.toasts.some((t) => t.text.includes("今日天道已了,明日再会"))).toBe(true);
  });

  it("失败不记完成、可自费重试；重试成功照赏，仍不留道痕/自写纪录", () => {
    atLocalDay(DAY);
    const player = celestialPlayer(9, { source: 1000 });
    const endgame = useEndgameStore();
    const daily = todayChallenge(DAY)!;

    const failed = undertakeDaily(daily);
    expect(failed).not.toBeNull();
    expect(failed!.report.cleared).toBe(false);
    expect(failed!.rewardDaoSource).toBe(0);
    expect(endgame.daoSource).toBe(1000 - CHALLENGE_ENTRY_COST);
    expect(endgame.dailyDoneDay).toBeNull();
    expect(endgame.milestones).toEqual([]);
    expect(endgame.marks).toEqual([]);
    expect(ui.toasts.some((t) => t.text.includes("《今日天道》未竟,止步第 1 战"))).toBe(true);

    // 自费重试：把这一世境界从真仙 9 境推到 12 境，同一份 daily 可再战
    for (let m = 9; m < 12; m += 1) {
      for (let s = 0; s < 9; s += 1) player.advanceRealm();
      player.advanceRealm();
    }
    const retried = undertakeDaily(daily);
    expect(retried!.report.cleared).toBe(true);
    expect(retried!.rewardDaoSource).toBe(REWARD);
    expect(endgame.daoSource).toBe(1000 - 2 * CHALLENGE_ENTRY_COST + REWARD);
    expect(endgame.dailyDoneDay).toBe(DAY);
    expect(endgame.milestones.map((m) => m.id)).toEqual(["first_daily"]);
    expect(endgame.records).toEqual({});
    expect(endgame.marks).toEqual([]);
  });

  it("换日再战：昨日已成不挡今日，first_daily 只记一次", () => {
    atLocalDay(DAY);
    celestialPlayer(15, { source: 1000 });
    const endgame = useEndgameStore();
    const first = undertakeDaily(todayChallenge(DAY)!);
    expect(first!.report.cleared).toBe(true);
    expect(endgame.daoSource).toBe(1000 - CHALLENGE_ENTRY_COST + REWARD);

    atLocalDay(DAY_NEXT);
    const second = undertakeDaily(todayChallenge(DAY_NEXT)!);
    expect(second!.report.cleared).toBe(true);
    expect(second!.rewardDaoSource).toBe(REWARD_NEXT);
    expect(endgame.dailyDoneDay).toBe(DAY_NEXT);
    expect(endgame.daoSource).toBe(1000 - 2 * CHALLENGE_ENTRY_COST + REWARD + REWARD_NEXT);
    expect(
      endgame.milestones.filter((m) => m.id === "first_daily"),
      "first_daily 跨日只该记一次",
    ).toHaveLength(1);
  });

  it("道源不足：不扣费、不标记、提示尚差；恰 15 时可应战", () => {
    atLocalDay(DAY);
    celestialPlayer(12, { source: CHALLENGE_ENTRY_COST - 1 });
    let endgame = useEndgameStore();
    expect(undertakeDaily(todayChallenge(DAY)!)).toBeNull();
    expect(endgame.daoSource).toBe(CHALLENGE_ENTRY_COST - 1);
    expect(endgame.dailyDoneDay).toBeNull();
    expect(ui.toasts.some((t) => t.text.includes("道源不足,尚差 1 道源"))).toBe(true);

    // 恰够一次门票：扣完归零，赏格照发
    resetPinia();
    ui = useUiStore();
    celestialPlayer(12, { source: CHALLENGE_ENTRY_COST });
    endgame = useEndgameStore();
    const ok = undertakeDaily(todayChallenge(DAY)!);
    expect(ok!.report.cleared).toBe(true);
    expect(endgame.daoSource).toBe(REWARD);
    expect(endgame.dailyDoneDay).toBe(DAY);
  });

  it("未择道途：返回 null、不扣费、不发赏（界面此时不展开该入口）", () => {
    atLocalDay(DAY);
    celestialPlayer(12, { daoPath: null, source: 1000 });
    const endgame = useEndgameStore();
    const daily = todayChallenge(DAY)!;
    expect(undertakeDaily(daily)).toBeNull();
    expect(endgame.daoSource).toBe(1000);
    expect(endgame.dailyDoneDay).toBeNull();
    expect(endgame.milestones).toEqual([]);
    expect(ui.toasts.some((t) => t.text.includes("道源不足"))).toBe(false);
  });
});

describe("今日天道 · 跨日旧题门（fuzz30 修复）", () => {
  it("零点后界面仍拿着昨日 daily：旧题被拒，不扣道源不发赏；今日题照常可应", () => {
    atLocalDay(DAY_NEXT);
    celestialPlayer(15, { source: 1000 });
    const endgame = useEndgameStore();
    // 模拟 useToday 30s 轮询窗口里留在界面上的昨日对象
    const yesterday = todayChallenge(DAY)!;
    const today = todayChallenge(DAY_NEXT)!;

    const stale = undertakeDaily(yesterday);
    expect(stale, "跨日旧题仍被受理 —— 过了今日就丢的承诺失效").toBeNull();
    expect(endgame.daoSource, "旧题被拒时不许扣门票").toBe(1000);
    expect(endgame.dailyDoneDay, "旧题被拒时不许把完成日写成昨日").toBeNull();
    expect(endgame.milestones).toEqual([]);
    expect(ui.toasts.some((t) => t.text.includes("今日天道已换题,旧题作废"))).toBe(true);

    const fresh = undertakeDaily(today);
    expect(fresh!.report.cleared).toBe(true);
    expect(fresh!.rewardDaoSource).toBe(REWARD_NEXT);
    expect(endgame.dailyDoneDay).toBe(DAY_NEXT);
    expect(endgame.daoSource).toBe(1000 - CHALLENGE_ENTRY_COST + REWARD_NEXT);
  });
});
