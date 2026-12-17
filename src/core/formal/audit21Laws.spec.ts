/**
 * 形式化验证 · 第二十一轮审计修复（地界志与本世山河，A21 组）
 *
 * 来源：docs/verification/copy-vs-settlement.md §一百六十五 的 D21-1~D21-7，
 * 产品修复落在 `36cacea3`。
 *
 * A21-1  D21-1 逆行契与阶段/推进/读档同源：真 Pinia 签 tr_nixing 后
 *        routeOrderOf 倒序；mortalStageStatuses 把末段报 cleared、倒数第二 current、
 *        首段 blocked；advanceRoute 报 chain[i-1].name；restoreMortalCleared
 *        保留倒序前缀；顺行时 16 格回归原行为。
 * A21-2  D21-2 换界清旧 REGIONS 进度：真 Pinia 不同 seed 换界后
 *        cleared/clearedAt/unlocked/revived 全清、首段可通；首次生成不清
 *        老存档解锁链；同 seed 不清。
 * A21-3  D21-3 复聚钟同源：hoursUntilRevive 增 touchedAt；战斗/通关推后
 *        deadline 后倒计时按 touchedAt 算（不再 1 小时）；settleRegionRevivals
 *        与 regionReviveAt 同一 touchedAt。
 * A21-4  D21-4 兴衰读数随 now 刷新：regionRows 读 now.value 并把 now 传
 *        regionRecallFor（源判据 + 真 Pinia 档位随时间变化）。
 * A21-5  D21-5 所钟封顶披露：历练页与地界志文案含封顶/不再额外叠加说明。
 * A21-6  D21-6 手册口径：usage.md 含「只有**镇压过**」「48 小时」、
 *        不含「约 72 小时」；与 engineMemory DECAY_HOURS=48 / FLOURISH_WINS=80 对齐。
 * A21-7  D21-7 地界志出发排除已镇压：canDepart 含 suppressed 排除，
 *        与 AdventureView 的出发键同锁（源判据）。
 */
import { describe, expect, it } from "vite-plus/test";
import { readSource } from "@/test/readSource";
import { resetPinia } from "@/test/specKit";
import { generateMortalWorld } from "@/core/mortalWorldGen";
import {
  advanceRoute,
  canEnterNode,
  ensureMortalWorld,
  mortalStageStatuses,
} from "@/core/mortalWorldService";
import { restoreMortalCleared } from "@/core/mortalWorldShape";
import { routeOrderOf } from "@/core/lifeTrialService";
import { useAdventureStore } from "@/stores/adventure";
import { usePlayerStore } from "@/stores/player";
import { hoursUntilRevive, regionTouchedAt, deriveProsperity } from "@/core/worldMemory";
import { DECAY_HOURS, FLOURISH_WINS, STABLE_WINS } from "@/core/engineMemory";

function signReverse(): void {
  const player = usePlayerStore();
  player.reincarnation = {
    ...player.reincarnation,
    trial: { trialId: "tr_nixing", at: 0, paid: 0 },
  } as never;
}

function freshWithWorld(seed: number) {
  resetPinia();
  const adv = useAdventureStore();
  const w = generateMortalWorld(seed);
  adv.setMortalWorld(w);
  return { adv, w };
}

describe("A21-1 D21-1 逆行契与阶段/推进/读档同源", () => {
  it("签逆行契后 routeOrderOf 倒序，末段 cleared → 末段 cleared / 倒数第二 current / 首段 blocked", () => {
    const { adv, w } = freshWithWorld(4242);
    const ids = w.chain.map((p) => p.nodeId);
    expect(routeOrderOf(ids), "未签契时不该倒序").toEqual(ids);
    signReverse();
    expect(routeOrderOf(ids), "签逆行契后必须倒序").toEqual([...ids].reverse());

    adv.mortalCleared = [ids[ids.length - 1]!];
    expect(canEnterNode(ids[ids.length - 1]!)).toBe(true);
    const st = mortalStageStatuses(ids, adv.mortalCleared);
    expect(st[ids.length - 1]?.state).toBe("cleared");
    expect(st[ids.length - 2]?.state).toBe("current");
    expect(st[0]?.state).toBe("blocked");

    // 顺行对照组：首段 cleared → 首段 cleared、第二段 current、末段 blocked
    const forward = mortalStageStatuses(ids, [ids[0]!], ids);
    expect(forward[0]?.state).toBe("cleared");
    expect(forward[1]?.state).toBe("current");
    expect(forward[ids.length - 1]?.state).toBe("blocked");
  });

  it("advanceRoute 在逆行下报 chain[i-1].name，顺行下报 chain[i+1].name", () => {
    const { adv, w } = freshWithWorld(4242);
    const ids = w.chain.map((p) => p.nodeId);
    const last = w.chain[w.chain.length - 1]!;
    const secondLast = w.chain[w.chain.length - 2]!;
    signReverse();
    adv.mortalCleared = [];
    expect(advanceRoute(last.fromId)).toBe(secondLast.name);
    // 顺行：首段之后报第二段
    resetPinia();
    const adv2 = useAdventureStore();
    const w2 = generateMortalWorld(4242);
    adv2.setMortalWorld(w2);
    expect(advanceRoute(w2.chain[0]!.fromId)).toBe(w2.chain[1]!.name);
    expect(ids.length).toBeGreaterThan(1);
  });

  it("restoreMortalCleared 保留倒序前缀（顺行口径不变）", () => {
    const { w } = freshWithWorld(4242);
    const ids = w.chain.map((p) => p.nodeId);
    signReverse();
    expect(restoreMortalCleared([ids[ids.length - 1]!, ids[ids.length - 2]!], w)).toEqual([
      ids[ids.length - 1]!,
      ids[ids.length - 2]!,
    ]);
    // 断档：只保留从起点起的连续前缀
    expect(restoreMortalCleared([ids[ids.length - 1]!, ids[0]!], w)).toEqual([
      ids[ids.length - 1]!,
    ]);
    // 顺行
    resetPinia();
    const w2 = generateMortalWorld(4242);
    const ids2 = w2.chain.map((p) => p.nodeId);
    expect(restoreMortalCleared([ids2[0]!, ids2[1]!], w2)).toEqual([ids2[0]!, ids2[1]!]);
  });
});

describe("A21-2 D21-2 换界清旧 REGIONS 进度", () => {
  it("不同 seed 换界清 cleared/clearedAt/unlocked/revived，首段可通", () => {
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

  it("首次生成世界不收回老存档解锁链；同 seed 不清", () => {
    resetPinia();
    const adv = useAdventureStore();
    adv.unlocked = ["qingyun", "luoxia", "heifeng"];
    adv.cleared = ["qingyun"];
    const w = ensureMortalWorld()!;
    expect(adv.unlocked).toEqual(["qingyun", "luoxia", "heifeng"]);
    expect(adv.cleared).toEqual(["qingyun"]);
    expect(canEnterNode(w.chain[0]!.nodeId)).toBe(true);
    // 同 seed 再 set 不清
    adv.setMortalWorld(adv.mortalWorld);
    expect(adv.unlocked).toEqual(["qingyun", "luoxia", "heifeng"]);
  });
});

describe("A21-3 D21-3 复聚倒计时与结算同一起点", () => {
  it("战斗推后 deadline 时倒计时按 touchedAt 算", () => {
    const t0 = 1_700_000_000_000;
    const H = 3_600_000;
    const now = t0 + 71 * H;
    const touched = regionTouchedAt(t0 + 60 * H, t0, undefined);
    expect(hoursUntilRevive(t0, now)).toBeCloseTo(1, 6);
    expect(hoursUntilRevive(t0, now, touched)).toBeCloseTo(61, 6);
    // 不传 touchedAt 时与旧两参数调用完全一致
    expect(hoursUntilRevive(t0, t0)).toBeCloseTo(72, 6);
    // 清除/镇压取最晚
    const clearedLater = regionTouchedAt(undefined, t0, t0 + 30 * H);
    expect(hoursUntilRevive(t0, now, clearedLater)).toBeCloseTo(31, 6);
  });

  it("AdventureView 按 touchedAt 传给 hoursUntilRevive", () => {
    const view = readSource("src/views/AdventureView.vue");
    expect(view).toContain("regionTouchedAt(");
    expect(view).toContain("hoursUntilRevive(player.suppressedSince[id], now.value, touched)");
  });
});

describe("A21-4 D21-4 兴衰读数随 now 刷新", () => {
  it("源判据：regionRows 读 now 并传 regionRecallFor", () => {
    const view = readSource("src/views/AdventureView.vue");
    expect(view).toContain("void reviveNowTick.value;");
    expect(view).toContain("regionRecallFor(r.id, player, reviveNowTick.value)");
    expect(view).toContain("const reviveNowTick = computed(() => now.value)");
  });

  it("真 Pinia：镇压后守满 24h 档位从稳定升繁盛（now 参与）", () => {
    const t0 = 1_700_000_000_000;
    const H = 3_600_000;
    const p = usePlayerStore();
    p.regionStats = {
      qingyun: {
        totalFights: 5,
        avgRounds: 2,
        avgDamageTakenPct: 0.02,
        consecutiveWins: 5,
        lastUpdateAt: t0,
      },
    } as never;
    p.suppressedRegions = ["qingyun"];
    p.suppressedSince = { qingyun: t0 } as never;
    const early = deriveProsperity({
      totalWins: 5,
      hasSuppressed: true,
      suppressedAt: t0,
      lastActivityAt: t0,
      now: t0 + 7 * H,
    });
    const late = deriveProsperity({
      totalWins: 5,
      hasSuppressed: true,
      suppressedAt: t0,
      lastActivityAt: t0,
      now: t0 + 25 * H,
    });
    expect(early.prosperity).toBe("stable");
    expect(late.prosperity).toBe("flourish");
  });
});

describe("A21-5 D21-5 所钟封顶披露", () => {
  it("历练页与地界志文案含封顶说明", () => {
    const adv = readSource("src/views/AdventureView.vue");
    expect(adv).toContain("单场掉落概率至多");
    expect(adv).toContain("data-bias-cap");
    expect(adv).toContain("这一份所得不再额外叠加");
    const mw = readSource("src/views/MortalWorldView.vue");
    expect(mw).toContain("单场掉落概率封顶 100%");
  });
});

describe("A21-6 D21-6 手册世界记忆口径", () => {
  it("usage.md 与 engineMemory 常数对齐", () => {
    const doc = readSource("docs/usage.md");
    expect(doc).toContain("只有**镇压过**");
    expect(doc).toContain("48 小时");
    expect(doc).not.toContain("约 72 小时");
    expect(DECAY_HOURS).toBe(48);
    expect(FLOURISH_WINS).toBe(80);
    expect(STABLE_WINS).toBe(30);
  });
});

describe("A21-7 D21-7 地界志出发排除已镇压", () => {
  it("canDepart 含 suppressed 排除，与历练页同锁", () => {
    const mw = readSource("src/views/MortalWorldView.vue");
    expect(mw).toMatch(
      /function canDepart\(regionId: string\): boolean \{[\s\S]{0,200}!player\.suppressedRegions\.includes\(regionId\)/,
    );
    const adv = readSource("src/views/AdventureView.vue");
    expect(adv).toContain("row.canEnter && !row.suppressed && !player.dead");
  });
});
