/**
 * 日课板块按「当日开盘那一刻」定住 —— 当天先领常规板再突破到满级，
 * 不切到满级板额外再领一条 d_soul（B18）；新的一天才按是否满级选板。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { readSource } from "@/test/readSource";
import { usePlayerStore } from "@/stores/player";
import { useQuestsStore } from "@/stores/quests";
import { DAILY_TASKS } from "@/data/quests";
import { track } from "./progress";
import { todayStr } from "@/utils/time";

describe("日课板块 · 当日定住（B18）", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("常规板已领完再突破满级：同日不额外结算 d_soul", () => {
    const player = usePlayerStore();
    const quests = useQuestsStore();
    player.major = 20;
    player.sub = 9;
    quests.counters = { kills: 0, soulsRefined: 1 };
    quests.daily = {
      date: todayStr(),
      base: {},
      done: DAILY_TASKS.map((t) => t.id),
      doneTiers: {},
      apex: false,
    };
    track("kills", 1);
    expect(quests.daily.apex, "当日板块不该随突破切换").toBe(false);
    expect(quests.daily.done, "换板当天多领了 d_soul").not.toContain("d_soul");
  });

  it("新的一天按当下满级状态选板，满级板可正常结算 d_soul", () => {
    const player = usePlayerStore();
    const quests = useQuestsStore();
    player.major = 20;
    player.sub = 9;
    quests.counters = {};
    quests.rolloverDaily(todayStr(), true);
    expect(quests.daily.apex).toBe(true);
    quests.counters = { kills: 0, soulsRefined: 1 };
    track("kills", 1);
    expect(quests.daily.done).toContain("d_soul");
  });

  it("同期 rollover 不切换板块；真换期才按新状态重选", () => {
    const quests = useQuestsStore();
    quests.counters = {};
    quests.rolloverDaily(todayStr(), false);
    expect(quests.daily.apex).toBe(false);
    quests.rolloverDaily(todayStr(), true);
    expect(quests.daily.apex, "同期幂等不应切板").toBe(false);
    quests.rolloverDaily("2000-1-1", true);
    expect(quests.daily.apex, "真换期应按当下状态选板").toBe(true);
  });

  it("首页与结算都读当日板块，不直接读 player.atMaxRealm", () => {
    const home = readSource("src/views/HomeView.vue");
    const progress = readSource("src/core/progress.ts");
    expect(home).toContain("quests.daily.apex ?? player.atMaxRealm");
    expect(progress).toContain("quests.daily.apex ?? usePlayerStore().atMaxRealm");
  });
});
