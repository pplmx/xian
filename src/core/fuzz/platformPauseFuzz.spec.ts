/**
 * 平台生命周期 · 暂停 / 后台 / 时限顺延（第十组第三个模块）
 *
 * ## 为什么是这一组（而不是「云存档」）
 *
 * 候选里的「云存档」在本作**不存在**：`releasePipeline.spec` 第 88 行明写
 * 「自动云备份与换机迁移关闭 —— 存档只留本机」。真正的平台生命周期有两条硬
 * 时间线：① 心跳暂停（确认框 / 引导）期间所有**绝对时刻**必须一起顺延；
 * ② 切后台 / 冻结超过 `OFFLINE_MIN_SECONDS` 才走离线结算。第 ① 条此前的判据是
 * **源码级**的（`pauseShiftsAllClocks.spec` 自己写着「这些函数一条用例都没有」），
 * 行为面只有 `exploration.spec` 一处三字段；第 ② 条的头号代价是「挂着确认框切后台」
 * ——时间停了、产出也没了，这一条没有任何判据。
 *
 * ## 输入空间
 *
 * `pausedMs ∈ {0, 1, 20s, 2h}` × `暂停次数 ∈ {1, 2}` × `系统时钟 ∈ {前进, 回拨}`
 * × 在途时限 ∈ {修为 buff, 问卦, 区域事件, 突破准备, 顿悟冷却, 镇压 since,
 * 区域战绩 lastUpdateAt, 历练会话 endsAt/nextBattleAt, 妖气复聚 clearedAt,
 * 待决际遇 since, 顿悟 60s 窗口, 洞府巡游 120s 窗口}。固定时钟锚点，无随机源。
 *
 * ## 判定
 *
 * 顺延：暂停多久就顺延多久，**只顺延一次**，且暂停期间不许有任何一项到期。
 * 后台：B22（边界）—— 同一段缺席，不暂停时离线结算给修为，挂着确认框暂停则
 * **零产出但 buff 时间被保留**。这是「暂停 = 时间停止」的必然结果，修法属产品决定，
 * 本轮只登记（见 `docs/verification/invariants.md` 的 B22）。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { resetPinia, stubBrowserApis } from "@/test/specKit";
import { engine } from "@/core/engine";
import { gameNow } from "@/core/enginePause";
import { settleOffline } from "@/core/offline";
import {
  getCurrentCaveEvent,
  getCurrentEnlightenment,
  mayTriggerCaveEvent,
  mayTriggerEnlightenment,
  resetCaveEvent,
  resetEnlightenmentEvent,
} from "@/core/earlyGameService";
import { usePlayerStore } from "@/stores/player";
import { useGameStore } from "@/stores/game";
import { useCultivationStore } from "@/stores/cultivation";
import { useAdventureStore } from "@/stores/adventure";
import { useResourcesStore } from "@/stores/resources";
import { useDongfuStore } from "@/stores/dongfu";
import { toNum } from "@/utils/gnum";
import type { AdventureSession } from "@/types";

const T0 = new Date("2026-05-01T00:00:00Z").getTime();
const PAUSE = 20_000;

function makeSession(base: number): AdventureSession {
  return {
    regionId: "qingyun",
    mode: "normal",
    startedAt: base,
    endsAt: base + 600_000,
    nextBattleAt: base + 12_000,
    wins: 1,
    losses: 0,
    events: 0,
    stoneGain: { m: 0, e: 0 },
    expGain: { m: 0, e: 0 },
    itemGain: 0,
    wudaoGain: 0,
    dustGain: 0,
  };
}

interface Deadlines {
  buffEndsAt: number;
  divinationExpiresAt: number;
  regionEventEndsAt: number;
  prepReadyAt: number;
  enlightenmentAt: number;
  suppressedSince: number;
  statUpdateAt: number;
  sessionEndsAt: number;
  nextBattleAt: number;
  clearedAt: number;
  pendingEventSince: number;
  enlightenmentWindow: number;
  caveWindow: number;
}

/** 铺满所有在途时限；返回它们在暂停前的那一刻 */
function seedDeadlines(): Deadlines {
  const player = usePlayerStore();
  player.initCharacter("平台", { roots: [] } as never);
  player.major = 0;
  useGameStore().markStarted();
  useResourcesStore();
  useDongfuStore();

  const cult = useCultivationStore();
  cult.addBuff("retreat", T0);
  player.setDivination({
    hexagram: "乾",
    upper: "qian",
    lower: "qian",
    changed: null,
    changing: 0,
    changingAt: [],
    lines: [7, 7, 7, 7, 7, 7],
    castAt: T0,
    expiresAt: T0 + 600_000,
  });
  player.setRegionEvent({ regionId: "qingyun", eventId: "yaochao", endsAt: T0 + 60_000 });
  player.setBreakthroughPrep({ bonus: 0.08, readyAt: T0 + 180_000, kind: "meditate" });
  player.setEnlightenmentAt(0); // 闸门开着，才掷得出下面那扇窗
  player.suppressedSince = { qingyun: T0 - 5_000 };
  player.regionStats = {
    qingyun: {
      totalFights: 30,
      avgRounds: 2,
      avgDamageTakenPct: 0.03,
      consecutiveWins: 30,
      lastUpdateAt: T0 - 5_000,
    },
  };
  const adventure = useAdventureStore();
  adventure.setSession(makeSession(T0));
  adventure.clearedAt = { qingyun: T0 - 7_000 };
  adventure.setPendingEvent("ev_test", T0 - 1_000);

  // 两个早期窗口：固定随机源，必中
  resetEnlightenmentEvent();
  resetCaveEvent();
  const rand = vi.spyOn(Math, "random").mockReturnValue(0);
  mayTriggerEnlightenment();
  mayTriggerCaveEvent();
  rand.mockRestore();
  expect(getCurrentEnlightenment(), "顿悟窗口没开 —— 后面的顺延断言会空转").not.toBeNull();
  expect(getCurrentCaveEvent(), "巡游窗口没开 —— 后面的顺延断言会空转").not.toBeNull();

  return {
    buffEndsAt: cult.buffs.find((b) => b.defId === "retreat")!.endsAt,
    divinationExpiresAt: player.divination!.expiresAt,
    regionEventEndsAt: player.regionEvent!.endsAt,
    prepReadyAt: player.breakthroughPrep!.readyAt,
    enlightenmentAt: player.enlightenmentAt,
    suppressedSince: player.suppressedSince.qingyun!,
    statUpdateAt: player.regionStats.qingyun!.lastUpdateAt,
    sessionEndsAt: adventure.session!.endsAt,
    nextBattleAt: adventure.session!.nextBattleAt,
    clearedAt: adventure.clearedAt.qingyun!,
    pendingEventSince: adventure.pendingEventSince,
    enlightenmentWindow: getCurrentEnlightenment()!.expiresAt,
    caveWindow: getCurrentCaveEvent()!.expiresAt,
  };
}

function assertShifted(before: Deadlines, by: number): void {
  const player = usePlayerStore();
  const adventure = useAdventureStore();
  const expectSame = (actual: number, expected: number, what: string): void => {
    expect(actual, `${what} 没有按暂停时长顺延`).toBe(expected + by);
  };
  expectSame(
    useCultivationStore().buffs.find((b) => b.defId === "retreat")!.endsAt,
    before.buffEndsAt,
    "修为 buff endsAt",
  );
  expectSame(player.divination!.expiresAt, before.divinationExpiresAt, "问卦 expiresAt");
  expectSame(player.regionEvent!.endsAt, before.regionEventEndsAt, "区域事件 endsAt");
  expectSame(player.breakthroughPrep!.readyAt, before.prepReadyAt, "突破准备 readyAt");
  expectSame(player.enlightenmentAt, before.enlightenmentAt, "顿悟冷却 enlightenmentAt");
  expectSame(player.suppressedSince.qingyun!, before.suppressedSince, "镇压 since");
  expectSame(
    player.regionStats.qingyun!.lastUpdateAt,
    before.statUpdateAt,
    "区域战绩 lastUpdateAt",
  );
  expectSame(adventure.session!.endsAt, before.sessionEndsAt, "历练会话 endsAt");
  expectSame(adventure.session!.nextBattleAt, before.nextBattleAt, "下一战 nextBattleAt");
  expectSame(adventure.clearedAt.qingyun!, before.clearedAt, "妖气复聚 clearedAt");
  expectSame(adventure.pendingEventSince, before.pendingEventSince, "待决际遇 since");
  expectSame(getCurrentEnlightenment()!.expiresAt, before.enlightenmentWindow, "顿悟窗口");
  expectSame(getCurrentCaveEvent()!.expiresAt, before.caveWindow, "巡游窗口");
}

beforeEach(() => {
  stubBrowserApis();
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  resetPinia();
});

afterEach(() => {
  resetEnlightenmentEvent();
  resetCaveEvent();
  engine.resume();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("暂停 · 所有绝对时刻一起顺延（行为面）", () => {
  it("一次 20s 暂停：13 项在途时限全部 +20000，一项都不许在暂停里到期", () => {
    const before = seedDeadlines();
    const opens = {
      enlighten: getCurrentEnlightenment()!.id,
      cave: getCurrentCaveEvent()!.id,
    };

    engine.pause();
    expect(gameNow(), "暂停后 gameNow 应冻在暂停那一刻").toBe(T0);
    vi.setSystemTime(T0 + PAUSE);
    // 暂停期间窗口与 buff 都还在（读的是冻结时钟）
    expect(getCurrentEnlightenment()?.id).toBe(opens.enlighten);
    expect(getCurrentCaveEvent()?.id).toBe(opens.cave);
    expect(
      useCultivationStore().buffs.some((b) => b.defId === "retreat"),
      "暂停吃掉了 buff",
    ).toBe(true);
    engine.resume();

    assertShifted(before, PAUSE);
  });

  it("连着两次暂停：按各自时长累加，只加一次；零时长暂停是空操作", () => {
    const before = seedDeadlines();
    engine.pause();
    vi.setSystemTime(T0 + 20_000);
    engine.resume();
    engine.pause();
    vi.setSystemTime(T0 + 20_000 + 30_000);
    engine.resume();
    assertShifted(before, 50_000);

    const player = usePlayerStore();
    const snapshot = player.divination!.expiresAt;
    engine.pause();
    vi.setSystemTime(T0 + 50_000); // 同一个时刻 resume：暂停时长 0
    engine.resume();
    expect(player.divination!.expiresAt, "0ms 暂停也顺延了").toBe(snapshot);
  });

  it("系统时钟在暂停期间被回拨：按 0 处理，不许把时限往前推", () => {
    const before = seedDeadlines();
    engine.pause();
    vi.setSystemTime(T0 - 5_000); // 墙钟回拨
    engine.resume();
    assertShifted(before, 0);
    const player = usePlayerStore();
    expect(Number.isFinite(player.regionEvent!.endsAt), "回拨把时限算成 NaN").toBe(true);
  });
});

describe("B22 · 挂着确认框切后台：时间停了，产出也停了（边界，产品取舍）", () => {
  it("2h 暂停后修为 +0、buff 仍在；同样 2h 不暂停则离线结算照发", () => {
    seedDeadlines();
    const player = usePlayerStore();
    const expBefore = toNum(player.exp);

    engine.pause();
    vi.setSystemTime(T0 + 2 * 3600 * 1000);
    engine.resume();

    expect(toNum(player.exp) - expBefore, "暂停路径偷偷给了产出").toBe(0);
    const buff = useCultivationStore().buffs.find((b) => b.defId === "retreat");
    expect(buff, "暂停把 buff 吃掉了 —— 那就不是「时间停止」").toBeDefined();
    expect(buff!.endsAt - T0, "2h 暂停后 buff 剩余应仍是 300s").toBe(300_000 + 2 * 3600 * 1000);

    // 对照：同一段缺席、不暂停，引擎会走离线结算
    resetPinia();
    vi.setSystemTime(T0);
    stubBrowserApis();
    const p2 = usePlayerStore();
    p2.initCharacter("平台对照", { roots: [] } as never);
    useGameStore().markStarted();
    useResourcesStore();
    useDongfuStore();
    useGameStore().lastActiveAt = T0;
    const before2 = toNum(p2.exp);
    settleOffline(T0 + 2 * 3600 * 1000);
    expect(
      toNum(p2.exp) - before2,
      "不暂停的同一段缺席没给修为 —— 那 B22 的对照就不成立",
    ).toBeGreaterThan(0);
  });

  it("在途历练也不许被暂停「走完」：会话仍在途，归期与下一战一起顺延", () => {
    seedDeadlines();
    const adventure = useAdventureStore();
    expect(adventure.sessionActive, "前提：这一趟在途中").toBe(true);

    engine.pause();
    vi.setSystemTime(T0 + 3 * 3600 * 1000); // 远长于 OFFLINE_MIN_SECONDS 与这一趟的 10 分钟
    engine.resume();

    expect(adventure.sessionActive, "暂停把这一趟历练静默走完了").toBe(true);
    expect(adventure.session!.endsAt, "归期没顺延 —— 恢复那一刻这一趟就该结束了").toBeGreaterThan(
      gameNow(),
    );
    expect(adventure.session!.nextBattleAt, "下一战没顺延").toBeGreaterThan(gameNow());
  });
});
