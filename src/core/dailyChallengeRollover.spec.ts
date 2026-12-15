/**
 * 今日天道 · 无题日与跨零点翻页。
 *
 * 2027-06-26 的 16 个候选全被驳回：当天全体玩家无题。界面不能把它说成
 * 「未择道途」—— 能走到每日天道这格的玩家早已择过道途；该说的是「今日无题」。
 * 同时天界/首页读的日号必须随本地零点滚动，否则开着页面过夜会一直停在昨日。
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { readSource } from "@/test/readSource";
import { dailyCandidates, dailySkipNote, todayChallenge } from "./dailyChallenge";
import { createTodayClock } from "@/composables/useToday";
import { dayOfLocalMs, todayLocalNum } from "@/utils/time";

describe("今日天道 · 无题日", () => {
  it("2027-06-26 的 16 个候选全被驳回，todayChallenge 返回 null", () => {
    expect(todayChallenge(20270626)).toBeNull();
    const rows = dailyCandidates(20270626);
    expect(rows).toHaveLength(16);
    expect(
      rows.every((r) => r.rejected !== null),
      "全被驳回却有一条标为通过",
    ).toBe(true);
    expect(dailySkipNote(20270626), "全被驳回时不该报「掠过 N 处」").toBeNull();
  });

  it("相邻有题日仍返回同一个界（日期种子确定）", () => {
    const a = todayChallenge(20270625);
    const b = todayChallenge(20270625);
    expect(a).not.toBeNull();
    expect(a!.draft.worldId).toBe(b!.draft.worldId);
    expect(a!.draft.mutatorIds).toEqual(b!.draft.mutatorIds);
  });
});

describe("今日天道 · 跨零点自动换题", () => {
  afterEach(() => vi.useRealTimers());

  it("日钟跨越本地零点把日号推后一天", () => {
    vi.useFakeTimers();
    const before = new Date(2027, 5, 24, 23, 59, 50).getTime();
    vi.setSystemTime(before);
    expect(todayLocalNum()).toBe(20270624);
    const clock = createTodayClock(before);
    expect(clock.day.value).toBe(20270624);
    vi.setSystemTime(new Date(2027, 5, 25, 0, 0, 1).getTime());
    vi.advanceTimersByTime(9_000);
    expect(clock.day.value, "零点前不应提前换日").toBe(20270624);
    vi.advanceTimersByTime(1_000);
    expect(clock.day.value).toBe(20270625);
    clock.stop();
  });

  it("dayOfLocalMs 与 todayLocalNum 同一口径（本地日）", () => {
    vi.useFakeTimers();
    const ms = new Date(2027, 0, 2, 3, 4, 5).getTime();
    vi.setSystemTime(ms);
    expect(dayOfLocalMs(ms)).toBe(20270102);
    expect(todayLocalNum()).toBe(20270102);
  });
});

describe("今日天道 · 界面不再把无题说成未择道途", () => {
  it("TrialPanel 区分「今日无题」与「待择道途」，并展示候选轨迹", () => {
    const panel = readSource("src/components/celestial/TrialPanel.vue");
    expect(panel).toContain("今日无题");
    expect(panel).toContain("? '今日无题'");
    expect(panel).toContain(": '待择道途'");
    expect(panel).toContain("data-celestial-daily-attempts");
  });

  it("天界与首页都依赖响应式日钟，而不是挂载时读一次", () => {
    const celestial = readSource("src/views/CelestialView.vue");
    const home = readSource("src/views/HomeView.vue");
    expect(celestial).toContain("useToday()");
    expect(celestial).toContain("todayChallenge(today.value)");
    expect(celestial).toContain("today.value");
    expect(home).toContain("useToday()");
    expect(home).toContain("todayChallenge(today.value)");
    expect(home).toContain("watch(");
    expect(home).toContain("rolloverDailyIfNeeded()");
    expect(home, "今日天道待办应空闲时求值，不挡首屏").toContain("requestIdleCallback");
  });

  it("未择道途应战今日天道时给出一句明确提示（B91）", () => {
    const src = readSource("src/core/dailyChallenge.ts");
    expect(src, "未择道途仍然静默返回").toContain("尚未择定道途,无法应战今日天道");
    expect(src).toContain("if (!endgame.daoPath)");
  });
});
