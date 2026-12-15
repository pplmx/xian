/**
 * 日课已成行的赏格：按达成那一刻的层级折实，不随当前境界漂移。
 * 以及今日天道按钮：已成优先于「尚差道源」。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { readSource } from "@/test/readSource";
import { usePlayerStore } from "@/stores/player";
import { useQuestsStore } from "@/stores/quests";
import { DAILY_TASKS } from "@/data/quests";
import { playerTier, track, rewardTextAtTier } from "./progress";
import { todayStr } from "@/utils/time";

const def = DAILY_TASKS.find((t) => t.id === "d_kill")!;

describe("日课赏格 · 达成层级不漂移", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("在炼气期完成 d_kill 后升到高阶，已成行仍按当时层级折实", () => {
    const player = usePlayerStore();
    const quests = useQuestsStore();
    player.major = 0;
    player.sub = 0;
    quests.counters = { kills: 14 };
    quests.daily = { date: todayStr(), base: { kills: 0 }, done: [] };
    const paidTier = playerTier();
    track("kills", 1);
    expect(quests.daily.done, "日课没有结算").toContain("d_kill");
    expect(quests.daily.doneTiers?.d_kill, "未记住达成时的层级").toBe(paidTier);
    const paidText = rewardTextAtTier(def.reward, paidTier);
    player.major = 5;
    expect(playerTier(), "前提失效：境界没有抬高").toBeGreaterThan(paidTier);
    expect(
      rewardTextAtTier(def.reward, quests.daily.doneTiers!.d_kill!),
      "已成行仍随当前境界漂移",
    ).toBe(paidText);
  });

  it("换期清空达成层级记录，旧记录不串到新日课", () => {
    const player = usePlayerStore();
    const quests = useQuestsStore();
    player.major = 0;
    quests.counters = { kills: 14 };
    quests.daily = { date: todayStr(), base: { kills: 0 }, done: [] };
    track("kills", 1);
    expect(quests.daily.doneTiers?.d_kill).toBeDefined();
    quests.rolloverDaily("2000-1-1", false);
    expect(quests.daily.done).toEqual([]);
    expect(quests.daily.doneTiers, "换期后旧层级记录还在").toEqual({});
  });

  it("首页已成行读 doneTiers，不读当前层级", () => {
    const home = readSource("src/views/HomeView.vue");
    expect(home).toContain("quests.daily.doneTiers?.[t.id] ?? playerTier()");
    const doneAt = home.indexOf('v-for="t in dailyDoneRows"');
    expect(doneAt, "找不到已成叠").toBeGreaterThan(0);
    expect(home.slice(doneAt, doneAt + 1200), "已成叠仍读当前层级").toContain("dailyDoneReward(t)");
    const pendingAt = home.indexOf('v-for="t in dailyPendingRows"');
    expect(pendingAt, "找不到未做叠").toBeGreaterThan(0);
    expect(home.slice(pendingAt, pendingAt + 600), "未做叠不该读达成时层级").toContain(
      "rewardText(t.reward)",
    );
    const panel = readSource("src/components/celestial/TrialPanel.vue");
    expect(
      panel.indexOf('v-if="endgame.dailyDoneDay === daily.day"'),
      "今日已成的分支应排在尚差道源之前",
    ).toBeLessThan(panel.indexOf('v-else-if="challengeDaoShort > 0"'));
  });
});
