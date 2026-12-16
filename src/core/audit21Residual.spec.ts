/**
 * 第二十一轮审计（地界志与本世山河）已修项 D21-1~D21-6 的回归。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { readSource } from "@/test/readSource";
import { resetPinia } from "@/test/specKit";
import { generateMortalWorld } from "./mortalWorldGen";
import {
  advanceRoute,
  canEnterNode,
  ensureMortalWorld,
  mortalStageStatuses,
} from "./mortalWorldService";
import { restoreMortalCleared } from "./mortalWorldShape";
import { useAdventureStore } from "@/stores/adventure";
import { usePlayerStore } from "@/stores/player";
import { hoursUntilRevive, regionTouchedAt } from "./worldMemory";

beforeEach(() => {
  resetPinia();
});

describe("D21-1 逆行契与阶段/推进/读档同源", () => {
  it("阶段状态按 routeOrderOf 的同序：末段 cleared 时首段必须是 blocked", () => {
    resetPinia();
    const adv = useAdventureStore();
    const w = generateMortalWorld(4242);
    const player = usePlayerStore();
    player.reincarnation = {
      ...player.reincarnation,
      trial: { trialId: "tr_nixing", used: 0 },
    } as never;
    adv.setMortalWorld(w);
    const last = w.chain[w.chain.length - 1]!;
    adv.mortalCleared = [last.nodeId];
    expect(canEnterNode(last.nodeId)).toBe(true);
    const statuses = mortalStageStatuses(
      w.chain.map((p) => p.nodeId),
      adv.mortalCleared,
    );
    const lastIdx = w.chain.length - 1;
    expect(statuses[lastIdx]?.state, "末段应已通").toBe("cleared");
    expect(statuses[lastIdx - 1]?.state, "倒数第二段应是眼下可去").toBe("current");
    expect(statuses[0]?.state, "首段在逆行下是最后一段，必须 blocked").toBe("blocked");
  });

  it("读档保留逆行驱动的进度前缀（旧实现截成空）", () => {
    resetPinia();
    const player = usePlayerStore();
    player.reincarnation = {
      ...player.reincarnation,
      trial: { trialId: "tr_nixing", used: 0 },
    } as never;
    const w = generateMortalWorld(4242);
    const last = w.chain[w.chain.length - 1]!;
    const secondLast = w.chain[w.chain.length - 2]!;
    expect(restoreMortalCleared([last.nodeId, secondLast.nodeId], w)).toEqual([
      last.nodeId,
      secondLast.nodeId,
    ]);
  });

  it("推进报的下一段按行走序（逆行时取 chain[i-1]）", () => {
    resetPinia();
    const adv = useAdventureStore();
    const player = usePlayerStore();
    player.reincarnation = {
      ...player.reincarnation,
      trial: { trialId: "tr_nixing", used: 0 },
    } as never;
    const w = generateMortalWorld(4242);
    adv.setMortalWorld(w);
    const last = w.chain[w.chain.length - 1]!;
    const expectedNext = w.chain[w.chain.length - 2]!.name;
    expect(advanceRoute(last.fromId)).toBe(expectedNext);
  });
});

describe("D21-2 换界清旧地界进度，新路线能走", () => {
  it("真 Pinia 换界后 cleared/clearedAt/unlocked/revived 清空，首段可通", () => {
    resetPinia();
    const adv = useAdventureStore();
    const first = generateMortalWorld(51001);
    const second = generateMortalWorld(52002);
    adv.setMortalWorld(first);
    adv.cleared = first.chain.map((p) => p.fromId);
    adv.clearedAt = { [first.chain[0]!.fromId]: 123 };
    adv.unlocked = ["qingyun", "luoxia", "heifeng"];
    adv.revived = [first.chain[0]!.fromId];
    adv.setMortalWorld(second);
    expect(adv.cleared).toEqual([]);
    expect(adv.clearedAt).toEqual({});
    expect(adv.unlocked).toEqual(["qingyun"]);
    expect(adv.revived).toEqual([]);
    expect(canEnterNode(second.chain[0]!.nodeId)).toBe(true);
  });

  it("首次生成世界不收回老存档的旧解锁链", () => {
    resetPinia();
    const adv = useAdventureStore();
    adv.unlocked = ["qingyun", "luoxia", "heifeng"];
    const w = ensureMortalWorld()!;
    expect(adv.unlocked).toEqual(["qingyun", "luoxia", "heifeng"]);
    expect(canEnterNode(w.chain[0]!.nodeId)).toBe(true);
  });
});

describe("D21-3 复聚倒计时与结算同一起点", () => {
  it("战斗中推后 deadline 时，倒计时按 touchedAt 算而不是 suppressedSince", () => {
    const t0 = 1_700_000_000_000;
    const H = 3_600_000;
    const now = t0 + 71 * H;
    const touched = regionTouchedAt(t0 + 60 * H, t0, undefined);
    // 只看镇压时刻会给 1 小时；按 touchedAt 给 61 小时
    expect(hoursUntilRevive(t0, now)).toBeCloseTo(1, 6);
    expect(hoursUntilRevive(t0, now, touched)).toBeCloseTo(61, 6);
    const view = readSource("src/views/AdventureView.vue");
    expect(view).toContain("regionTouchedAt(");
    expect(view).toContain("hoursUntilRevive(player.suppressedSince[id], now.value, touched)");
  });
});

describe("D21-4 兴衰读数随 now 刷新", () => {
  it("regionRows 读 now 并把同一把钟传给 regionRecallFor", () => {
    const view = readSource("src/views/AdventureView.vue");
    expect(view).toContain("void reviveNowTick.value;");
    expect(view).toContain("regionRecallFor(r.id, player, reviveNowTick.value)");
    expect(view).toContain("const reviveNowTick = computed(() => now.value)");
  });
});

describe("D21-5 所钟在高档被钳时明说封顶", () => {
  it("历练页与地界志都注明单场概率至多 100%", () => {
    const adv = readSource("src/views/AdventureView.vue");
    expect(adv).toContain("单场掉落概率至多");
    expect(adv).toContain("这一份所得不再额外叠加");
    expect(adv).toContain("data-bias-cap");
    const mw = readSource("src/views/MortalWorldView.vue");
    expect(mw).toContain("单场掉落概率封顶 100%");
  });
});

describe("D21-6 手册世界记忆口径", () => {
  it("写明只有镇压过的才升档、回落 48 小时", () => {
    const doc = readSource("docs/usage.md");
    expect(doc).toContain("只有**镇压过**");
    expect(doc).not.toContain("约 72 小时");
    expect(doc).toContain("过了 48 小时");
  });
});
