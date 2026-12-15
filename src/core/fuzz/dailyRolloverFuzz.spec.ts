/**
 * 日课跨零点 · 先换期再结算，以及「同一本地日」的三处日号。
 *
 * ## 搜出的缺陷（fuzz30）
 *
 * `track()` 先 `inc()` 再 `checkDaily()`，而换期只在 `engine.start` / 离线恢复 /
 * 30s 周期检查里跑。跨过本地零点后的第一笔 `track`（战斗、服丹、强化、炼丹…）
 * 会拿昨日日课板结算：
 *
 * ```text
 *   昨日 14/15 击杀，00:00:05 又杀一只
 *   → 旧实现：d_kill 记昨日已成并发出赏格；30s 后周期换期把 base 快照成 15，
 *             今日进度反成 0/15
 *   → 修复后：先翻日（base.kills = 14），本次击杀计入今日 1/15，昨日不发赏
 * ```
 *
 * 修复在 `track()` 开头、`inc()` 之前调用 `rolloverDailyIfNeeded()`：
 * 换期内部不调 `track`（只读计数器与 `atMaxRealm`），无递归；重复调用由
 * 库的「同期原样返回」保证幂等。
 *
 * ## 输入空间
 *
 * 本地日 2026-12-14 23:59 → 2026-12-15 00:00:05；日课板 × 击杀计数 14 + 1；
 * 另覆盖 `todayStr` / `todayLocalNum` / `todayNumber` 在跨月、跨年零点的同步，
 * 以及天时按游戏内时长（`totalPlaySec`）而非墙钟翻页的边界。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { useQuestsStore } from "@/stores/quests";
import { useResourcesStore } from "@/stores/resources";
import { useUiStore } from "@/stores/ui";
import { useGameStore } from "@/stores/game";
import { dailyRowsOf, dailyStateOf } from "@/core/engineDailies";
import { rolloverDailyIfNeeded, track } from "@/core/progress";
import { todayNumber } from "@/core/dailyChallenge";
import { todayWeather, upcomingWeather } from "@/core/weather";
import { todayLocalNum, todayStr } from "@/utils/time";
import { toNum } from "@/utils/gnum";

beforeEach(() => {
  vi.useFakeTimers();
  resetPinia();
  useUiStore();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("日课跨零点 · 先翻日再结算", () => {
  it("昨日差 1 → 00:00 后 track → 昨日不发赏、base 含昨日计数、本次计入今日", () => {
    vi.setSystemTime(new Date(2026, 11, 14, 23, 59, 0));
    const quests = useQuestsStore();
    const resources = useResourcesStore();
    const ui = useUiStore();

    quests.rolloverDaily(todayStr());
    // 昨日做了 14/15 击杀：还差一只，d_kill 未达标记
    track("kills", 14);
    expect(quests.daily.done, "昨日 14 只不该提前结算 d_kill").not.toContain("d_kill");
    const stoneBefore = toNum(resources.spiritStone);

    // 跨过本地零点：此时 30s 周期换期还没轮到，先发生了 00:00:05 的一次击杀
    vi.setSystemTime(new Date(2026, 11, 15, 0, 0, 5));
    track("kills", 1);

    expect(quests.daily.date, "跨零点后的第一笔 track 必须把日课板翻到今日").toBe(todayStr());
    expect(quests.daily.base.kills, "基准停在上一日结束时的计数，本次增量才计入今日").toBe(14);
    expect(quests.daily.done, "昨日差 1 的 d_kill 不许被今天这一只补完").not.toContain("d_kill");
    expect(toNum(resources.spiritStone), "昨日 d_kill 的赏格不许发出").toBe(stoneBefore);
    expect(
      ui.toasts.some((t) => t.text.includes("日课已成")),
      "跨零点结算昨日日课会多发一条「日课已成」",
    ).toBe(false);

    const killRow = dailyRowsOf(dailyStateOf(quests.daily), quests.counters).find(
      (row) => row.id === "d_kill",
    )!;
    expect(killRow.progress, "00:00:05 这一只应计入今日 1/15").toBe(1);
    expect(killRow.done).toBe(false);

    // 今日继续打到 15 只：只发今日这一份
    track("kills", 14);
    expect(quests.daily.done, "今日补满 15 只后 d_kill 应在今日账上结算").toContain("d_kill");
    expect(toNum(resources.spiritStone), "今日 d_kill 的赏格应发出").toBeGreaterThan(stoneBefore);
    expect(
      ui.toasts.filter((t) => t.text.includes("日课已成「每日斩妖」")),
      "同一份日课赏格不许发两次",
    ).toHaveLength(1);
  });

  it("同一本地日重复 track 不换期：基准与已完成记录原样保留", () => {
    vi.setSystemTime(new Date(2026, 11, 15, 9, 0, 0));
    const quests = useQuestsStore();
    quests.rolloverDaily(todayStr());
    track("kills", 5);
    const base = { ...quests.daily.base };
    track("kills", 1);
    expect(quests.daily.base).toEqual(base);
    expect(quests.daily.date).toBe(todayStr());
    expect(quests.counters.kills).toBe(6);
  });

  it("换期幂等：显式再调 rolloverDailyIfNeeded 不会吞掉当日已攒进度", () => {
    vi.setSystemTime(new Date(2026, 11, 15, 9, 0, 0));
    const quests = useQuestsStore();
    quests.rolloverDaily(todayStr());
    track("kills", 9);
    rolloverDailyIfNeeded();
    rolloverDailyIfNeeded();
    expect(quests.daily.base).toEqual({});
    expect(quests.daily.done).toEqual([]);
    expect(quests.counters.kills).toBe(9);
  });
});

describe("日号同源 · 日课 / 今日天道 / 天时", () => {
  it("跨月、跨年零点：todayStr / todayLocalNum / todayNumber 同一刻翻到同一天", () => {
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 59));
    expect(todayStr()).toBe("2026-12-31");
    expect(todayLocalNum()).toBe(20261231);
    expect(todayNumber()).toBe(20261231);

    vi.setSystemTime(new Date(2027, 0, 1, 0, 0, 0));
    expect(todayStr(), "日课 period 的本地日字符串").toBe("2027-1-1");
    expect(todayLocalNum(), "洞府巡游 / 今日天道的本地日整数").toBe(20270101);
    expect(todayNumber(), "今日天道日号").toBe(20270101);
  });

  it("天时按游戏内时长（totalPlaySec）派生，不随本地零点换天（DEC-120）", () => {
    vi.setSystemTime(new Date(2027, 5, 24, 23, 59, 50));
    const game = useGameStore();
    game.totalPlaySec = 3 * 86400 + 100;
    const before = todayWeather(0).id;
    const tomorrow = upcomingWeather(2, 0)[1]!.id;

    // 墙钟跨过本地零点：天时不该动；今日天道日号则已翻页
    vi.setSystemTime(new Date(2027, 5, 25, 0, 0, 1));
    expect(todayWeather(0).id, "天时读的是游戏内时长，墙钟零点不是它的边界").toBe(before);
    expect(todayNumber()).toBe(20270625);

    // 游戏日推后一天：天时才换，且与预告的「下一天时」同源
    game.totalPlaySec += 86400;
    expect(todayWeather(0).id, "游戏内时长推后一天后应换成预告里的下一天时").toBe(tomorrow);
  });
});
