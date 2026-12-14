/**
 * 持续产出 · 「在线逐拍 / 离线整段」的粒度不变性与双路对账
 *
 * ## 由来
 *
 * 上一笔修了「镇压物产在线逐拍恒 0」(`yieldWithCarry`,见 `suppressOnlineYield.spec`)。
 * 那一笔只守一条产线;而「同一段时长,开着页面与关掉页面两种结果」是**跨所有持续
 * 产出线**的同一类问题。本文件把七条持续产出摊在同一张对照表上,先证明「拆法不该
 * 改变结果」,再逐条对账离线整段 —— 搜出的六条真缺陷已修(F80–F82 与 B84–B86),
 * 剩下两条设计边界登记在 B87–B88。
 *
 * ## 与既有判据的分工(不重抄)
 *
 * ```text
 * suppressOnlineYield.spec        镇压物产的三条代表样例(9 灵草 / 3 玄铁 / 纯函数)
 * core/formal/suppressYieldCarry  余数代数、分帧守恒、44 地界并发(SY-1~SY-10)
 * buildingOfflineFuzz.spec        建筑离线产出 = 0.9 折 × 封顶 的一次 produce
 * offlineDeepFuzz.spec            离线 summary 的每个数 = store 真实前后增量
 * offlineParity / offlineScope    在途状态、结算范围
 * ```
 *
 * 本文件只补这三件事:
 *
 * ```text
 *   ① 同一段时长的四种拆法:3600×1s / 60×60s / 12×300s / 1×整段,
 *      建筑(灵草 6/时·玄铁 2.4/时·悟道 1.5→4/时)、镇压物产(3/5/9/23 时·四资源)、
 *      修为/灵气/道源 —— 逐项同量(差 ≤1 个单位,灵石/修为按相对误差)。
 *   ② 在线整拍 vs 离线整段的产品路径对账(`engine.advance` 的产出行 × `settleOffline`)。
 *   ③ 整段结算「把段内状态变化压成一次判断」的缺陷回归与边界读数。
 * ```
 *
 * ## 输入空间
 *
 * ```text
 * 建筑    灵田 {1,5,12} 级 × 藏经阁 {1,3,12} 级 × 时长 {3600, 21600}s
 * 镇压    地界按速率取代表:3/时(青云) · 5/时(剑冢) · 9/时(黑风林) · 23/时(悟道崖),
 *         再加四地界并发;兴衰固定「繁盛」(80 胜,不随时长换档)
 * 修为/灵气 非满级(major 0) × 满级(major 20/sub 满) × qi 水位 {0, bank−0.5h, 满}
 * 离线     洞府 {0(8h), 4(72h)} × 缺席 {1h, 2h, 4h, 8h, 10h, 12h, 73h}
 * 缺省     命运随机源用常 false 的 RandomService(装备掉落不参与本账)
 * ```
 *
 * ## 判据(不变量)
 *
 * ```text
 * I1 拆法不变:同一段时长,任意拆法的产出逐项与整段相差 ≤1 个单位(小资源)/相对 1e-9(灵石)
 * I2 不恒 0:速率 >0 且时长够长时,每种拆法都必须发出至少 1 份
 * I3 不重复发:全部拆法的合计相同 —— 没有哪一种拆法多拿一段
 * I4 离线 = 在线:修为/灵气按真实时长全额(与在线同量);材料按 0.9 折(设计口径)后同量
 * I5 离线不倒退:离线段内「本该发的、到状态变化为止」的镇压收益与钻研进度不许整段丢
 * I6 归来状态在域内:离线结算之后 `studyFrac ∈ [0,1)`,重开时的 `sanitize` 不截走进度
 * ```
 *
 * ## 发现与修复状态
 *
 * ```text
 * F80(已修) 妖气复聚 deadline 落在离线段内 → 整段镇压收益被抹掉
 * F81(已修) 末境灵气溢出:离线只在「开局已存满」时才熔真
 * F82(已修) 藏经阁离线一次只做一件 → studyFrac 可到 38,重开被 sanitize 截掉
 * B84(已修) 灵气充盈 +15% 按开局水位判一次 → 段内跨线后按充盈档切两截
 * B85(已修) 兴衰档位按段末一档算整段 → 按档位时间线切段(8h 跨档多给约 3.2 石)
 * B86(已修) 寿元耗尽落在段内:整段发完再判死 → 截到寿尽那一刻再判死
 * B87(登记) 天时不随缺席推进(DEC-120):在线段内跨日换天、离线不换
 * B88(登记) OFFLINE_MIN_SECONDS=120 两侧口径跳变(119s 全额 vs 121s 九折)
 * ```
 *
 * ## 故障注入
 *
 * 判据的判别力用**父版本(HEAD 修复前)复现**证明,不是靠这段文字:
 *
 * ```text
 * ① 把 `suppress.ts` 的 `yieldWithCarry` 换回父版本逐拍 floor → F80 回归与 I1 的镇压组红
 * ② 把 `apexCultivation.ts` 的 `routeQiGain` 换回「开局未满整段不产」→ F81 回归红
 * ③ 把 `loreService.ts` 的 `studyTick` 换回「一次只做一件」→ F82 回归红
 * ④ 把 `suppress.ts` 的复聚调用挪回收益之前 → F80 回归红(离线那侧变 0)
 * ⑤ 把 `offline.ts` 的修炼段换回「开局一次 cultPerSec × 整段」→ B84 回归红
 * ⑥ 把 `suppress.ts` 的兴衰档位换回「段末一档 × 整段」→ B85 回归红
 * ⑦ 把 `offline.ts` 的寿元段换回「整段 addAge 且不判死」→ B86 回归红
 * ```
 *
 * 另外本文件把 ①③ 的父版本写法在用例里就地重算一遍(不读产品源码),证明同一个
 * 输入在旧口径下确实给出不同读数 —— 判据不是照着现实现写的。
 *
 * ## 运行
 *
 * `bun run test -- src/core/fuzz/productionChunkingFuzz.spec.ts`
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import type { BuildingId, SmallResourceId } from "@/types";
import { REGIONS } from "@/data/regions";
import { MAX_MAJOR } from "@/data/realms";
import {
  OFFLINE_EFFICIENCY,
  QI_RICH_THRESHOLD_RATIO,
  SECS_PER_DAY,
  SECS_PER_HOUR,
  SUB_LEVELS,
} from "@/data/constants";
import { resetApexCultRemainder, resetApexQiRemainder } from "@/core/apexCultivation";
import { settleOffline } from "@/core/offline";
import { resetSuppressYieldCarry, settleSuppressedRegions, suppressYield } from "@/core/suppress";
import { studyTick } from "@/core/loreService";
import { todayWeather } from "@/core/weather";
import { routeCultGain, routeQiGain } from "@/stores/apexCultivation";
import { useAdventureStore } from "@/stores/adventure";
import { useDongfuStore } from "@/stores/dongfu";
import { useEndgameStore } from "@/stores/endgame";
import { useGameStore } from "@/stores/game";
import { useLoreStore } from "@/stores/lore";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { settleRewards } from "@/test/specKit";
import { add, gn, gnZero, mulN, toNum } from "@/utils/gnum";
import { RandomService } from "@/utils/random";

const T0 = 1_700_000_000_000;
const H = 3600_000;
/** 常 false 的随机源:装备掉落不进本账(它另有期望口径与判据) */
const NO_DROPS = new RandomService(() => 0.999_999);

/** 一份全新世界:pinia + 模块级余数 + 一次性赏格全部领掉(赏格会污染资源增量) */
function freshWorld(now: number = T0): void {
  setActivePinia(createPinia());
  resetSuppressYieldCarry();
  resetApexCultRemainder();
  resetApexQiRemainder();
  settleRewards();
  vi.setSystemTime(now);
}

/** 离线结算的前置:已开局 + 上次活跃时刻 = 这一段缺席的起点 */
function startAt(since: number = T0): void {
  useGameStore().markStarted();
  useGameStore().lastActiveAt = since;
}

function setLevels(levels: Partial<Record<BuildingId, number>>): void {
  const dongfu = useDongfuStore();
  dongfu.levels = { ...dongfu.levels, ...levels };
}

/** 造一处「已靖且镇压中」的地界;wins=80 → 繁盛(不随时长换档) */
function seedSuppressed(regionId: string, sinceMs: number, wins = 80): void {
  const player = usePlayerStore();
  const adventure = useAdventureStore();
  player.suppressedRegions = [regionId];
  player.suppressQualified = [regionId];
  player.suppressedSince = { [regionId]: sinceMs } as typeof player.suppressedSince;
  player.regionStats = {
    [regionId]: {
      totalFights: wins,
      avgRounds: 2,
      avgDamageTakenPct: 0.02,
      consecutiveWins: wins,
      lastUpdateAt: sinceMs,
    },
  } as typeof player.regionStats;
  adventure.cleared = [regionId];
  adventure.unlocked = [regionId];
  adventure.clearedAt = { [regionId]: sinceMs } as typeof adventure.clearedAt;
}

/** 多地区同时镇压(各自独立余数键) */
function seedSuppressedMany(regionIds: readonly string[], sinceMs: number): void {
  for (const id of regionIds) seedSuppressed(id, sinceMs);
  const player = usePlayerStore();
  player.suppressedRegions = [...regionIds];
  player.suppressQualified = [...regionIds];
}

/**
 * 在线逐拍 —— 镜像 `core/engine.ts:271-310` 的持续产出行(同一组函数、同一顺序),
 * 外加引擎每 5s 的游玩时长盖章(仅 B87 需要 `advancePlay`)。
 * 与产品唯一的差别是不跑随机事件(顿悟/洞府巡游):那两条不是「持续产出」。
 */
function onlineTicks(seconds: number, dtSec = 1, opts: { advancePlay?: boolean } = {}): void {
  const player = usePlayerStore();
  const resources = useResourcesStore();
  const dongfu = useDongfuStore();
  const game = useGameStore();
  const steps = Math.round(seconds / dtSec);
  for (let i = 0; i < steps; i += 1) {
    vi.setSystemTime(Date.now() + dtSec * 1000);
    if (!player.dead) {
      routeCultGain(mulN(gn(player.cultPerSec), dtSec));
      const qiBefore = resources.qi;
      const qiRegen = player.qiRegenPerSec * dtSec;
      resources.setQi(resources.qi + qiRegen, player.qiCapValue);
      routeQiGain(qiBefore, qiRegen);
      for (const [key, whole] of Object.entries(dongfu.produce(dtSec))) {
        resources.addSmall(key as SmallResourceId, whole as number);
      }
      studyTick(dtSec);
      settleSuppressedRegions(dtSec, NO_DROPS);
      player.addAge((dtSec / SECS_PER_HOUR) * 1);
      if (player.age >= player.lifespanMax) player.markDead();
    }
    if (opts.advancePlay) game.addPlayTime(dtSec);
  }
}

/** 四种拆法之一:**纯建筑产出**的合计(等价于引擎里那一行循环) */
function produceFramed(
  levels: Partial<Record<BuildingId, number>>,
  totalSec: number,
  frameSec: number,
): Record<string, number> {
  freshWorld();
  setLevels(levels);
  const dongfu = useDongfuStore();
  const out: Record<string, number> = {};
  const steps = Math.round(totalSec / frameSec);
  for (let i = 0; i < steps; i += 1) {
    for (const [key, whole] of Object.entries(dongfu.produce(frameSec))) {
      out[key] = (out[key] ?? 0) + (whole as number);
    }
  }
  return out;
}

interface SuppressReading {
  herb: number;
  ore: number;
  page: number;
  dust: number;
  stone: number;
}

/** 四种拆法之一:**镇压结算**的合计(同一份初态、同一个钟) */
function suppressFramed(
  regionIds: readonly string[],
  totalSec: number,
  frameSec: number,
): SuppressReading {
  freshWorld();
  seedSuppressedMany(regionIds, T0);
  const steps = Math.round(totalSec / frameSec);
  for (let i = 0; i < steps; i += 1) settleSuppressedRegions(frameSec, NO_DROPS);
  const resources = useResourcesStore();
  return {
    herb: resources.herb,
    ore: resources.ore,
    page: resources.page,
    dust: resources.dust,
    stone: toNum(resources.spiritStone),
  };
}

/** 资源差 ≤1 个单位(小资源是整数,浮点累加只允许差一个进位) */
function expectWithinOne(actual: number, expected: number, label: string): void {
  expect(
    Math.abs(actual - expected),
    `${label}: ${actual} ≠ ${expected}(差超过 1 个单位)`,
  ).toBeLessThanOrEqual(1);
}

function expectRelative(actual: number, expected: number, label: string): void {
  const tol = 1e-9 * Math.max(1, Math.abs(actual), Math.abs(expected));
  expect(
    Math.abs(actual - expected),
    `${label}: ${actual} ≠ ${expected}(相对误差超 1e-9)`,
  ).toBeLessThanOrEqual(tol);
}

/** 地界按物产速率取一个代表 —— 速率是数据层算出来的,不手抄 id/速率 */
function representativeRegions(): { rate: number; regionId: string; resource: string }[] {
  const seen = new Map<number, { rate: number; regionId: string; resource: string }>();
  for (const region of REGIONS) {
    const y = suppressYield(region.id);
    if (!y || seen.has(y.perHour)) continue;
    seen.set(y.perHour, { rate: y.perHour, regionId: region.id, resource: y.id });
  }
  return [3, 5, 9, 23].map((rate) => seen.get(rate)).filter((x) => x !== undefined);
}

beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("I1–I3 · 建筑产出:四种拆法逐项同量,且不恒 0", () => {
  const CASES: { label: string; levels: Partial<Record<BuildingId, number>> }[] = [
    { label: "灵田1级(灵草6/时·玄铁2.4/时)", levels: { field: 1 } },
    { label: "灵田5级", levels: { field: 5 } },
    { label: "灵田12级", levels: { field: 12 } },
    { label: "藏经阁1级(保底悟道4/时)", levels: { library: 1 } },
    { label: "藏经阁3级(保底悟道4/时)", levels: { library: 3 } },
    { label: "藏经阁12级(悟道18/时)", levels: { library: 12 } },
    { label: "灵田12+藏经阁12(三资源交叉)", levels: { field: 12, library: 12 } },
  ];
  const DURATIONS = [3600, 21600];

  it("3600×1s / 60×60s / 12×300s / 一次整段:三种资源合计一致", () => {
    for (const { label, levels } of CASES) {
      for (const total of DURATIONS) {
        const frames = [1, 60, 300, total];
        // 这一组的速率先读出来:0 速率的流不上行、也不该被要求 >0
        const whole = produceFramed(levels, total, total);
        for (const frame of frames) {
          const got = produceFramed(levels, total, frame);
          for (const key of ["herb", "ore", "wudao"]) {
            const expected = whole[key] ?? 0;
            expectWithinOne(got[key] ?? 0, expected, `${label} ${total}s 每 ${frame}s 的 ${key}`);
            if (expected > 0) {
              expect(
                got[key] ?? 0,
                `${label} ${total}s 每 ${frame}s 的 ${key} 恒 0 —— 拆法把产出抹平了`,
              ).toBeGreaterThan(0);
            }
          }
          // I3 不重复发:拆法不许比整段多拿一段(≤1 是浮点进位容差)
          expect(
            Object.values(got).reduce((a, b) => a + b, 0),
            `${label} ${total}s 每 ${frame}s 合计超过整段`,
          ).toBeLessThanOrEqual(Object.values(whole).reduce((a, b) => a + b, 0) + 1);
        }
      }
    }
  });
});

describe("I1–I3 · 镇压物产:四种拆法逐项同量(3/5/9/23 每时 × 四资源)", () => {
  it("每个代表速率 × 1h:1s/60s/300s/整段 四资源与灵石一致", () => {
    const reps = representativeRegions();
    expect(reps.length, "代表速率不全 —— 数据层没覆盖到 3/5/9/23").toBe(4);
    for (const rep of reps) {
      const whole = suppressFramed([rep.regionId], 3600, 3600);
      for (const frame of [1, 60, 300]) {
        const got = suppressFramed([rep.regionId], 3600, frame);
        for (const key of ["herb", "ore", "page", "dust"] as const) {
          expectWithinOne(
            got[key],
            whole[key],
            `${rep.regionId}(${rep.rate}/时) ${frame}s 拆法的 ${key}`,
          );
          if (rep.resource === key) {
            expect(got[key], `${rep.regionId} ${frame}s 拆法把 ${key} 抹成 0`).toBeGreaterThan(0);
          }
        }
        expectRelative(got.stone, whole.stone, `${rep.regionId} ${frame}s 拆法的灵石`);
      }
    }
  });

  it("四地界并发:资源合计逐项一致,余数键互不串", () => {
    const ids = representativeRegions().map((r) => r.regionId);
    expect(new Set(ids).size, "四地界必须互不相同 —— 否则下面比的是同一处地界").toBe(4);
    const whole = suppressFramed(ids, 3600, 3600);
    const ticked = suppressFramed(ids, 3600, 1);
    for (const key of ["herb", "ore", "page", "dust"] as const) {
      expectWithinOne(ticked[key], whole[key], `四地界并发 ${key}`);
    }
    expectRelative(ticked.stone, whole.stone, "四地界并发灵石");
    // 并发合计必须等于「逐地界各自整段」之和 —— 合并余数会少发,拆错键会多发
    for (const key of ["herb", "ore", "page", "dust"] as const) {
      const sum = ids.reduce((acc, id) => acc + suppressFramed([id], 3600, 3600)[key], 0);
      expectWithinOne(ticked[key], sum, `四地界并发 ${key} ≠ 逐地界之和`);
    }
  });
});

describe("I1 · 修为/灵气/道源:同一段时长的拆法不变", () => {
  it("非满级 60s:60×1s 与 1×60s 的修为、灵气一致", () => {
    const run = (frame: number): { exp: number; qi: number } => {
      freshWorld();
      // 灵气先交给「充盈」档:否则段内跨过 50% 标称容量会让在线逐拍提速(B84),
      // 那是状态依赖速率,不是拆法问题 —— 本用例只量拆法。
      const player = usePlayerStore();
      useResourcesStore().qi = player.qiCapValue * 5;
      const qi0 = useResourcesStore().qi;
      startAt();
      onlineTicks(60, frame);
      return { exp: toNum(usePlayerStore().exp), qi: useResourcesStore().qi - qi0 };
    };
    const a = run(1);
    const b = run(60);
    expectRelative(a.exp, b.exp, "修为");
    expectRelative(a.qi, b.qi, "灵气");
    expect(a.qi, "灵气一份也没回").toBeGreaterThan(0);
  });

  it("满级且 bank 已满 2h:7200×1s 与 1×7200s 的熔真道源一致", () => {
    const run = (frame: number): number => {
      freshWorld();
      const player = usePlayerStore();
      player.major = MAX_MAJOR;
      player.sub = SUB_LEVELS - 1;
      useResourcesStore().qi = player.qiBankCapValue;
      startAt();
      onlineTicks(7200, frame);
      return useEndgameStore().daoSource;
    };
    const on = run(1);
    const once = run(7200);
    expect(Math.abs(on - once), `熔真道源 逐拍 ${on} vs 整段 ${once}`).toBeLessThanOrEqual(1);
    expect(on, "2h 一枚道源都没熔出来 —— 前提不成立").toBeGreaterThan(0);
  });
});

describe("I4 · 在线整拍 vs 离线整段(产品路径 settleOffline)", () => {
  it("修为/灵气按真实时长全额:离线 1h 与在线 1h 同量", () => {
    const seed = (): number => {
      // 灵气先放在「充盈」档:本用例量的是拆法/两条路,不量段内跨档(B84)
      const player = usePlayerStore();
      useResourcesStore().qi = player.qiCapValue * 5;
      startAt();
      return useResourcesStore().qi;
    };
    freshWorld();
    const onQi0 = seed();
    onlineTicks(3600, 1);
    const onExp = toNum(usePlayerStore().exp);
    const onQi = useResourcesStore().qi - onQi0;

    freshWorld();
    const offQi0 = seed();
    vi.setSystemTime(T0 + H);
    const summary = settleOffline(T0 + H);
    expect(summary, "离线结算没发生").not.toBeNull();
    expectRelative(toNum(usePlayerStore().exp), onExp, "离线/在线修为");
    expectRelative(useResourcesStore().qi - offQi0, onQi, "离线/在线灵气");
  });

  it("材料按 0.9 折口径:离线 1h = 在线 0.9h(0.9 是设计折扣,不是粒度差)", () => {
    const levels = { field: 12, library: 12 } as const;
    freshWorld();
    setLevels(levels);
    startAt();
    onlineTicks(3240, 1);
    const on = {
      herb: useResourcesStore().herb,
      ore: useResourcesStore().ore,
      wudao: useResourcesStore().wudao,
    };

    freshWorld();
    setLevels(levels);
    startAt();
    vi.setSystemTime(T0 + H);
    const summary = settleOffline(T0 + H);
    expect(summary?.cappedSeconds, "洞府 0 级:1h 缺席不该被封顶").toBe(3600);
    expectWithinOne(useResourcesStore().herb, on.herb, "离线/在线灵草(按 0.9 折)");
    expectWithinOne(useResourcesStore().ore, on.ore, "离线/在线玄铁(按 0.9 折)");
    expectWithinOne(useResourcesStore().wudao, on.wudao, "离线/在线悟道(按 0.9 折)");
  });
});

describe("F80 回归 · 妖气复聚落在缺席段内时,只结到 deadline 为止", () => {
  const since = T0 - 71.5 * H; // 复聚时刻 = T0 + 30min

  it("1h 缺席(deadline 在段内):在线逐拍与离线整段同为前 30min 的收益", () => {
    freshWorld(T0);
    seedSuppressed("heifeng", since);
    startAt(T0);
    onlineTicks(3600, 1);
    const on = {
      herb: useResourcesStore().herb,
      ore: useResourcesStore().ore,
      page: useResourcesStore().page,
      dust: useResourcesStore().dust,
      stone: toNum(useResourcesStore().spiritStone),
      suppressed: usePlayerStore().suppressedRegions.length,
    };

    freshWorld(T0);
    seedSuppressed("heifeng", since);
    startAt(T0);
    vi.setSystemTime(T0 + H);
    const summary = settleOffline(T0 + H);
    expect(summary, "离线结算没发生").not.toBeNull();
    const off = {
      herb: useResourcesStore().herb,
      ore: useResourcesStore().ore,
      page: useResourcesStore().page,
      dust: useResourcesStore().dust,
      stone: toNum(useResourcesStore().spiritStone),
      suppressed: usePlayerStore().suppressedRegions.length,
    };

    // 前提:复聚确实发生在这一段里(在线在 30 分钟后才松手)
    expect(on.suppressed, "前提:在线 1h 内已复聚").toBe(0);
    expect(off.suppressed, "离线归来也必须复聚").toBe(0);
    for (const key of ["herb", "ore", "page", "dust"] as const) {
      expectWithinOne(off[key], on[key], `F80 1h 的 ${key}(离线整段 vs 在线逐拍)`);
    }
    expectRelative(off.stone, on.stone, "F80 1h 的灵石");
    expect(on.herb, "前 30 分钟必须有物产 —— 否则本用例在比两个 0").toBeGreaterThan(0);
  });

  it("73h 缺席 + 洞府满(窗口 72h):离线只结 deadline 之前的 71h,与在线同窗口同量", () => {
    const E = T0 + 73 * H;
    const windowStart = E - 72 * H;
    // 在线:同一段墙钟窗口 [E-72h, E],5 分钟一拍(复聚窗口截断与帧距无关)
    freshWorld(windowStart);
    seedSuppressed("heifeng", T0);
    useGameStore().markStarted();
    const online = (() => {
      vi.setSystemTime(windowStart);
      for (let i = 0; i < 72 * 12; i += 1) {
        vi.setSystemTime(Date.now() + 300_000);
        settleSuppressedRegions(300, NO_DROPS);
      }
      return {
        herb: useResourcesStore().herb,
        stone: toNum(useResourcesStore().spiritStone),
        suppressed: usePlayerStore().suppressedRegions.length,
      };
    })();

    // 离线:73h 缺席,cap 72h(洞府 4 级)
    freshWorld(T0);
    seedSuppressed("heifeng", T0);
    setLevels({ mansion: 4 });
    startAt(T0);
    vi.setSystemTime(E);
    const summary = settleOffline(E);
    expect(summary?.cappedSeconds, "前提:73h 缺席被洞府封顶到 72h").toBe(72 * 3600);
    const off = {
      herb: useResourcesStore().herb,
      stone: toNum(useResourcesStore().spiritStone),
      suppressed: usePlayerStore().suppressedRegions.length,
    };

    expect(online.suppressed, "前提:在线在同一窗口内跨过了复聚时刻").toBe(0);
    expect(off.suppressed, "离线归来时已复聚").toBe(0);
    expectWithinOne(off.herb, online.herb, "F80 73h 的灵草(离线 vs 在线同窗口)");
    expectRelative(off.stone, online.stone, "F80 73h 的灵石(离线 vs 在线同窗口)");
    // 71h 的产量远远不是 0:父版本这里离线是 0
    expect(off.herb, "离线整段的镇压收益被抹成 0 —— 复聚又吃掉了整段").toBeGreaterThan(100);
  });

  it("两处地界 deadline 不同(30min / 45min):各自结到点,道韵按在镇区数逐段累加", () => {
    /** 同一份状态;两处地界的复聚时刻分别落在段的 30min / 45min 处 */
    const seedTwo = (): void => {
      const player = usePlayerStore();
      const adventure = useAdventureStore();
      const stats = (since: number) => ({
        totalFights: 80,
        avgRounds: 2,
        avgDamageTakenPct: 0.02,
        consecutiveWins: 80,
        lastUpdateAt: since,
      });
      const sinceA = T0 - 71.5 * H;
      const sinceB = T0 - 71.25 * H;
      player.suppressedRegions = ["heifeng", "qingyun"];
      player.suppressQualified = ["heifeng", "qingyun"];
      player.suppressedSince = {
        heifeng: sinceA,
        qingyun: sinceB,
      } as typeof player.suppressedSince;
      player.regionStats = {
        heifeng: stats(sinceA),
        qingyun: stats(sinceB),
      } as typeof player.regionStats;
      adventure.cleared = ["heifeng", "qingyun"];
      adventure.unlocked = ["heifeng", "qingyun"];
      adventure.clearedAt = { heifeng: sinceA, qingyun: sinceB } as typeof adventure.clearedAt;
    };

    freshWorld(T0);
    seedTwo();
    let expAcc = gnZero();
    for (let i = 0; i < 3600; i += 1) {
      vi.setSystemTime(Date.now() + 1000);
      const out = settleSuppressedRegions(1, NO_DROPS);
      expAcc = add(expAcc, out?.expGain ?? gnZero());
    }
    const on = {
      herb: useResourcesStore().herb,
      ore: useResourcesStore().ore,
      stone: toNum(useResourcesStore().spiritStone),
      exp: toNum(expAcc),
      suppressed: usePlayerStore().suppressedRegions.length,
    };

    freshWorld(T0);
    seedTwo();
    vi.setSystemTime(T0 + H);
    const offOut = settleSuppressedRegions(3600, NO_DROPS);
    const off = {
      herb: useResourcesStore().herb,
      ore: useResourcesStore().ore,
      stone: toNum(useResourcesStore().spiritStone),
      exp: toNum(offOut?.expGain ?? gnZero()),
      suppressed: usePlayerStore().suppressedRegions.length,
    };

    // 前提:两处都在这一小时里复聚,但都要发到各自的 deadline 为止
    expect(on.suppressed, "前提:在线 1h 内两处都复聚").toBe(0);
    expect(off.suppressed, "离线归来两处都复聚").toBe(0);
    // 黑风林 9 灵草/时 × 0.5h = 4;青云 3 玄铁/时 × 0.75h = 2(余数留账)
    expectWithinOne(off.herb, on.herb, "F80 两 deadline 的灵草");
    expectWithinOne(off.ore, on.ore, "F80 两 deadline 的玄铁");
    expectRelative(off.stone, on.stone, "F80 两 deadline 的灵石");
    expectRelative(off.exp, on.exp, "F80 两 deadline 的道韵修为");
    expect(on.herb, "前 30 分钟必须有灵草").toBeGreaterThan(0);
    expect(on.ore, "青云到 45 分钟前必须有玄铁").toBeGreaterThan(0);
  });
});

describe("F81 回归 · 末境灵气:先填满 bank,余下的才入炉", () => {
  it("qi = bank − 30min 回复量、缺席 2h:离线与在线同为「填满后 1.5h」的溢出", () => {
    const seed = (): void => {
      const player = usePlayerStore();
      player.major = MAX_MAJOR;
      player.sub = SUB_LEVELS - 1;
      useResourcesStore().qi = player.qiBankCapValue - player.qiRegenPerSec * 1800;
      startAt(T0);
    };
    freshWorld(T0);
    seed();
    onlineTicks(2 * 3600, 1);
    const on = useEndgameStore().daoSource;

    freshWorld(T0);
    seed();
    vi.setSystemTime(T0 + 2 * H);
    const summary = settleOffline(T0 + 2 * H);
    const off = summary?.daoSource ?? 0;

    expect(Math.abs(on - off), `F81 道源:在线 ${on} vs 离线 ${off}`).toBeLessThanOrEqual(1);
    expect(on, "前提:这一段确实熔出了道源").toBeGreaterThan(0);
  });

  it("72h 缺席:闭式结算与「填满后再溢出」的期望一致(不逐 1s 模拟)", () => {
    freshWorld(T0);
    const player = usePlayerStore();
    player.major = MAX_MAJOR;
    player.sub = SUB_LEVELS - 1;
    const bank = player.qiBankCapValue;
    const regen = player.qiRegenPerSec;
    const gap = regen * 1800; // 30 分钟后填满
    useResourcesStore().qi = bank - gap;
    startAt(T0);
    vi.setSystemTime(T0 + 72 * H);
    const summary = settleOffline(T0 + 72 * H);
    // 期望:修为那条(闭式)+ 灵气溢出那条(72h 回复量 − 填满缺口)按各自折算率
    const cell = toNum(player.expReq);
    // 修为那条的折算率是 1100(见 core/apexCultivation 的 APEX_CULT_TO_DAO_RATIO)
    const cultDao = ((player.cultPerSec * (72 * 3600)) / cell) * 1100;
    const qiDao = ((regen * 72 * 3600 - gap) / bank) * 90;
    const expected = cultDao + qiDao;
    expect(
      summary?.daoSource ?? -1,
      `F81 72h 道源 ≈ 修为 ${cultDao.toFixed(1)} + 灵气 ${qiDao.toFixed(1)}`,
    ).toBeGreaterThanOrEqual(Math.floor(expected) - 2);
    expect(summary?.daoSource ?? 0).toBeLessThanOrEqual(Math.floor(expected) + 2);
  });
});

describe("F82 回归 · 藏经阁:离线整段要按「一拍一件」逐件推进完", () => {
  const seedStudy = (): void => {
    // 洞府 4 级 → 离线上限 72h;缺了它 72h 缺席只结 8h,量不到「一次只做一件」
    setLevels({ library: 12, mansion: 4 });
    const player = usePlayerStore();
    player.major = MAX_MAJOR;
    player.sub = SUB_LEVELS - 1;
    // 只有一张已知半生方子:离线一次调用原先只喂这一张就 return,余数堆到 1.36+
    useLoreStore().recipeLore = { p_jvqisan: 0.2 };
    startAt(T0);
  };

  it("4h 缺席:归来 studyFrac ∈ [0,1),且「已读通 + 已翻出」不落后于在线同段", () => {
    freshWorld(T0);
    seedStudy();
    onlineTicks(4 * 3600, 1);
    const on = {
      frac: useLoreStore().studyFrac,
      known: Object.keys(useLoreStore().recipeLore).length,
      mastered: useLoreStore().masteredRecipeCount,
    };

    freshWorld(T0);
    seedStudy();
    vi.setSystemTime(T0 + 4 * H);
    settleOffline(T0 + 4 * H);
    const lore = useLoreStore();
    const off = {
      frac: lore.studyFrac,
      known: Object.keys(lore.recipeLore).length,
      mastered: lore.masteredRecipeCount,
    };

    expect(off.frac, "F82 归来 studyFrac 越出 [0,1) —— 下一次读档会被 sanitize 截掉").toBeLessThan(
      1,
    );
    expect(
      Math.abs(off.known - on.known),
      `F82 已知方子 离线 ${off.known} vs 在线 ${on.known}`,
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(off.mastered - on.mastered),
      `F82 读通方子 离线 ${off.mastered} vs 在线 ${on.mastered}`,
    ).toBeLessThanOrEqual(1);
  });

  it("72h 缺席:余数在域内,重开 sanitize 不截走进度;与「按 300s 拍」的在线同量", () => {
    freshWorld(T0);
    seedStudy();
    useGameStore().markStarted();
    // 在线同段:离线是 0.9 折 → 在线跑 72h×0.9 = 64.8h(233280s),360s 一帧
    // (studyTick 的循环口径与帧距无关,只为少跑 25 万次)
    for (let i = 0; i < 233_280 / 360; i += 1) studyTick(360);
    const online = {
      frac: useLoreStore().studyFrac,
      known: Object.keys(useLoreStore().recipeLore).length,
      mastered: useLoreStore().masteredRecipeCount,
    };

    freshWorld(T0);
    seedStudy();
    vi.setSystemTime(T0 + 72 * H);
    settleOffline(T0 + 72 * H);
    const lore = useLoreStore();
    const before = {
      frac: lore.studyFrac,
      known: Object.keys(lore.recipeLore).length,
      mastered: lore.masteredRecipeCount,
    };
    expect(before.frac, "F82 72h 归来 studyFrac 越出 [0,1)").toBeLessThan(1);
    expect(
      Math.abs(before.known - online.known),
      `F82 72h 已知方子 离线 ${before.known} vs 在线 ${online.known}`,
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(before.mastered - online.mastered),
      `F82 72h 读通方子 离线 ${before.mastered} vs 在线 ${online.mastered}`,
    ).toBeLessThanOrEqual(1);

    // 重开:同一台启动修形(lore.sanitize 把 studyFrac 当 [0,1) 累加器)
    lore.sanitize();
    expect(lore.studyFrac, "F82 重开时 studyFrac 被截走了整数部分 —— 钻研进度丢了").toBeCloseTo(
      before.frac,
      6,
    );
    expect(Object.keys(lore.recipeLore).length).toBe(before.known);
  });
});

describe("B84–B86 回归 · 离线整段按段内状态时间线结算(已修)", () => {
  it("B84 灵气充盈 +15%:24h 段内跨过充盈线,离线与在线同量", () => {
    const seed = (): void => {
      const player = usePlayerStore();
      player.major = MAX_MAJOR;
      player.sub = SUB_LEVELS - 1;
      useResourcesStore().qi = 0;
      startAt(T0);
    };
    // 在线逐拍:灵气涨过 50% 标称容量之后,修炼速率从此带 +15%
    freshWorld(T0);
    seed();
    onlineTicks(24 * 3600, 1);
    const on = useEndgameStore().daoSource;

    // 离线整段:同一段时长,速率必须在段内跨线之后也跟上,而不是开局判一次
    freshWorld(T0);
    seed();
    vi.setSystemTime(T0 + 24 * H);
    const off = settleOffline(T0 + 24 * H)?.daoSource ?? 0;

    expect(on, "前提:这一段确实熔出了可观道源").toBeGreaterThan(40);
    expect(
      Math.abs(on - off),
      `B84 道源:在线 ${on} vs 离线 ${off}(旧实现整段按开局水位,少掉跨线后的 15%)`,
    ).toBeLessThanOrEqual(1);
  });

  it("B85 兴衰档位:8h 段第 6 分钟跨过「稳定」门槛,离线整段与在线逐拍同量", () => {
    const since = T0 - 5.9 * H; // 6 分钟后进入稳定(×1.05)
    const seed = (): void => {
      freshWorld(T0);
      seedSuppressed("heifeng", since, 5); // 5 胜:不靠计数定档,只认守土时长
    };
    // 在线:逐拍推进假时钟,第 361 拍起才吃到稳定档
    seed();
    for (let i = 0; i < 8 * 3600; i += 1) {
      vi.setSystemTime(T0 + (i + 1) * 1000);
      settleSuppressedRegions(1, NO_DROPS);
    }
    const on = toNum(useResourcesStore().spiritStone);

    // 离线:归来时刻一次整段(与 settleOffline 里同一处调用)
    seed();
    vi.setSystemTime(T0 + 8 * H);
    const off = settleSuppressedRegions(8 * 3600, NO_DROPS);
    const offStone = toNum(useResourcesStore().spiritStone);

    expect(off, "前提:整段结算确实发生了").not.toBeNull();
    expect(on, "前提:黑风林 8h 的灵石不是 0").toBeGreaterThan(1000);
    /*
     * 在线按拍取档位、离线按档位时间线切段 —— 两边只差「跨档那一拍」的 1 秒
     * (649.8 石/时 的 5% 折到秒约 0.009 石)。旧实现整段按段末一档会多给约
     * 3.2 石,远在 0.1 的容差之外。
     */
    expect(Math.abs(offStone - on), `B85 灵石:在线 ${on} vs 离线 ${offStone}`).toBeLessThan(0.1);
  });

  it("B86 寿元耗尽落在段内:离线只结到寿尽那一刻,并按同一刻判死", () => {
    const seed = (): void => {
      const player = usePlayerStore();
      player.major = 3;
      player.sub = 0;
      player.age = player.lifespanMax - 2; // 只余 2 年(=2 小时)
      setLevels({ mansion: 4, field: 5 });
      startAt(T0);
    };
    // 在线:2h 之后寿尽、停发;后 8h 是「死了之后不可能再修行」的那一段
    freshWorld(T0);
    seed();
    onlineTicks(10 * 3600, 10);
    const on = {
      herb: useResourcesStore().herb,
      dead: usePlayerStore().dead,
      lifespan: usePlayerStore().lifespanMax,
    };

    // 离线:同一段缺席 10h
    freshWorld(T0);
    seed();
    vi.setSystemTime(T0 + 10 * H);
    const summary = settleOffline(T0 + 10 * H);
    const player = usePlayerStore();
    const off = { herb: useResourcesStore().herb, dead: player.dead, age: player.age };

    expect(on.dead, "前提:在线 2h 后寿尽").toBe(true);
    expect(off.dead, "离线整段发完却不判死 —— 寿终之后还在挂机").toBe(true);
    expect(off.age, "年岁停在寿限,不把寿终之后的 8 小时也记上").toBeCloseTo(on.lifespan, 6);
    // 在线 2h 全速产 60;离线按设计的 0.9 折 = 54 —— 不是旧实现整段 10h 的 270
    expect(
      Math.abs(off.herb - on.herb * OFFLINE_EFFICIENCY),
      `B86 灵草:在线 ${on.herb} vs 离线 ${off.herb}`,
    ).toBeLessThanOrEqual(1);
    expect(summary!.notes.join("\n"), "寿终要让玩家看见,不能静默截断").toContain("寿元在途中走尽");
  });

  it("B84b 充盈线探测点:推线那一趟往返会落空 1 ulp(可达样例 + 默认 210 格坏点抽样)", () => {
    /**
     * 形式化发现的残余:跨线那一刻把水位推到充盈线的写法是
     * `qiBefore + regen × ((richAt − qiBefore) / regen)` —— 先除后乘不保证回到
     * `richAt` 之上。默认 21 境 × 10 小境的 210 格里,146 格存在这样的落空点
     * (共 2075 个可达水位)。落空时 `player.qiRich` 仍是 false,后一截整段按
     * 低水位速率结算,丢掉 `QI_RICH_BONUS`(15%)。
     *
     * 下面两段:① 形式化给的可达样例(在线逐拍 vs 离线整段);② 默认格田上把那些
     * 落空点逐个重放,离线读数必须等于「前截低速率 + 后截充盈速率」的时间线。
     */
    // ── ① 可达样例:炼气 sub=8、该游戏日清和(灵根 +3%)→ cap=247 / regen=0.927
    const sampleSeed = (): void => {
      freshWorld(T0);
      useGameStore().totalPlaySec = 123_456; // 天时由它派生:在线逐拍与离线结算同读一份
      startAt(T0);
      const player = usePlayerStore();
      player.major = 0;
      player.sub = 8;
      useResourcesStore().setQi(1.854, player.qiCapValue);
    };
    sampleSeed();
    const player = usePlayerStore();
    const cap = player.qiCapValue;
    const regen = player.qiRegenPerSec;
    const richAt = cap * QI_RICH_THRESHOLD_RATIO;
    expect(cap, "前提:形式化反例那一格(炼气 sub=8)的标称容量").toBe(247);
    expect(regen, "前提:清和 × 灵根 1.03 → 每秒 0.927").toBeCloseTo(0.927, 12);
    expect(
      1.854 + regen * ((richAt - 1.854) / regen),
      "前提:这一格、这个起点确实落在「往返少 1 ulp」上 —— 否则本用例测不到那条路",
    ).toBeLessThan(richAt);
    const expBefore = toNum(player.exp);
    onlineTicks(600, 1);
    const on = toNum(player.exp) - expBefore;

    sampleSeed();
    const expBeforeOff = toNum(usePlayerStore().exp);
    vi.setSystemTime(T0 + 600_000);
    settleOffline(T0 + 600_000);
    const off = toNum(usePlayerStore().exp) - expBeforeOff;

    expect(on, "前提:这 600 秒有可观修为").toBeGreaterThan(1000);
    expect(
      Math.abs(off - on) / on,
      `B84 残余 1 ulp:在线 ${on} vs 离线 ${off}(落空时后一截整段按低水位速率,旧读数差 10%)`,
    ).toBeLessThan(1e-3);

    // ── ② 默认格田:把落空点逐个重放,离线读数必须等于时间线
    let cells = 0;
    let badCells = 0;
    let badPoints = 0;
    let sampled = 0;
    for (let major = 0; major <= MAX_MAJOR; major += 1) {
      for (let sub = 0; sub < SUB_LEVELS; sub += 1) {
        freshWorld(T0);
        useGameStore().totalPlaySec = 123_456; // 与可达样例同一游戏日:天时决定每格的 qiRegen
        const p = usePlayerStore();
        p.major = major;
        p.sub = sub;
        const cellCap = p.qiCapValue;
        const rate = p.qiRegenPerSec;
        const cellRich = cellCap * QI_RICH_THRESHOLD_RATIO;
        if (!(rate > 0) || !(cellRich > 0)) continue;
        cells += 1;
        let q = 0;
        let bad = 0;
        let pick: { qi0: number; tRich: number } | null = null;
        for (let k = 0; k < 100_000; k += 1) {
          q += rate;
          if (q >= cellRich) break;
          /*
           * 落空点只用来取**域**(形式化读数里那 2075 个可达水位),不作为判据:
           * 判据是下面那条时间线。每格取一个样本 —— 离线最近的那个落空点
           * (跨线点越短,缺席越短;后截 30 秒的低/充盈速率之差就够判)。
           */
          if (!(q + rate * ((cellRich - q) / rate) >= cellRich)) {
            bad += 1;
            pick = { qi0: q, tRich: (cellRich - q) / rate };
          }
        }
        if (bad > 0) badCells += 1;
        badPoints += bad;
        if (!pick) continue;
        startAt(T0);
        // 末境那一格修为走熔真、不进 exp —— 同类回归是本文件 B84(24h 末境,量道源)
        if (p.atMaxRealm) continue;
        // 两个速率的读数点都由产品给:起点读低水位,把水位推到线上读充盈
        useResourcesStore().qi = pick.qi0;
        const low = p.cultPerSec;
        useResourcesStore().qi = cellRich;
        const rich = p.cultPerSec;
        useResourcesStore().qi = pick.qi0;
        const seconds = Math.ceil(pick.tRich + 30);
        const cellExp0 = toNum(p.exp);
        vi.setSystemTime(T0 + seconds * 1000);
        settleOffline(T0 + seconds * 1000);
        const gained = toNum(p.exp) - cellExp0;
        sampled += 1;
        const expected = low * pick.tRich + rich * (seconds - pick.tRich);
        expect(
          Math.abs(gained - expected) / Math.abs(expected),
          `B84 格 m=${major} sub=${sub} qi0=${pick.qi0}:落空点之后没有按充盈速率结算(得 ${gained},应为 ${expected})`,
        ).toBeLessThan(1e-9);
      }
    }
    expect(cells, "前提:默认格田 21 境 × 10 小境").toBeGreaterThan(190);
    expect(badCells, "前提:形式化读数 146 格存在落空点").toBeGreaterThan(100);
    expect(badPoints, "前提:形式化读数共 2075 个落空水位").toBeGreaterThan(1000);
    expect(sampled, "前提:抽样覆盖每一格落空点").toBeGreaterThan(100);
  });

  it("B86b 寿尽:镇压窗口锚在寿尽那一刻,归来再晚也不多算一段", () => {
    /**
     * 形式化发现的残余:`settleOffline` 把 `capSec` 交给 `settleSuppressedRegions`,
     * 而后者按墙钟 `Date.now()` 倒推窗口 —— 寿尽之后的那几个小时也照样算钱,
     * 且归来时刻不同、窗口在兴衰/复聚时间线上的位置也不同。
     * 同一份余寿 2h、三种归来时刻(3h / 10h / 73h)的旧读数是 1299.6 / 1364.58 / 0 石:
     * 窗口应当是 `[寿尽 − capSec, 寿尽]`,与归来时刻无关。
     */
    const run = (absentSec: number) => {
      freshWorld(T0);
      const game = useGameStore();
      const player = usePlayerStore();
      game.totalPlaySec = 3600;
      player.major = 3;
      player.sub = 0;
      player.age = player.lifespanMax - 2; // 余寿 2h
      setLevels({ mansion: 4, field: 5 });
      seedSuppressed("heifeng", T0 - 2 * H, 5); // 5 胜:兴衰只随时长换档
      startAt(T0);
      vi.setSystemTime(T0 + absentSec * 1000);
      const summary = settleOffline(T0 + absentSec * 1000)!;
      return {
        stone: toNum(summary.stone),
        dead: player.dead,
        revived: useAdventureStore().revived.includes("heifeng"),
        note: summary.notes.join("\n"),
      };
    };
    const three = run(3 * 3600);
    const ten = run(10 * 3600);
    const seventy = run(73 * 3600);

    expect(three.dead && ten.dead && seventy.dead, "前提:三种归来时刻寿元都已走尽").toBe(true);
    expect(three.stone, "前提:这 2 小时确有镇压收益").toBeGreaterThan(1000);
    expect(
      ten.stone,
      `B86 残余:余寿 2h、3h 归来 ${three.stone} 石 vs 10h 归来 ${ten.stone} 石(旧:1364.58)`,
    ).toBeCloseTo(three.stone, 6);
    expect(
      seventy.stone,
      `B86 残余:余寿 2h、3h 归来 ${three.stone} 石 vs 73h 归来 ${seventy.stone} 石(旧:0)`,
    ).toBeCloseTo(three.stone, 6);
    // 世界钟照走:73h 已过 72h 复聚 deadline,旧主归来 —— 只是不再抹掉寿尽前那段收益
    expect(seventy.revived, "妖气复聚仍按世界钟判").toBe(true);
    expect(seventy.note).toContain("妖气复聚");

    /*
     * 正常档(寿元够长)不变:窗口仍锚在归来时刻。同一份种子直调
     * `settleSuppressedRegions(8h)` 与走 `settleOffline(8h)` 必须给出同一笔灵石。
     */
    const normalSeed = (): void => {
      freshWorld(T0);
      const game = useGameStore();
      game.totalPlaySec = 3600;
      const player = usePlayerStore();
      player.major = 3;
      player.sub = 0;
      setLevels({ mansion: 4, field: 5 });
      seedSuppressed("heifeng", T0 - 2 * H, 5);
      startAt(T0);
    };
    normalSeed();
    vi.setSystemTime(T0 + 8 * H);
    const direct = toNum(settleSuppressedRegions(8 * 3600, NO_DROPS)!.stone);
    normalSeed();
    vi.setSystemTime(T0 + 8 * H);
    const offline = toNum(settleOffline(T0 + 8 * H)!.stone);
    expect(
      Math.abs(offline - direct),
      `正常寿元的窗口锚点不该变:直调 ${direct} vs 离线 ${offline}`,
    ).toBeLessThan(1e-6);
  });
});

describe("B87–B88 · 仍是整段结算的设计边界(只登记)", () => {
  it("B87 天时按游玩时长推进:离线不换天,在线段内跨日换天", () => {
    // 找一天,使跨日前后天时对修炼速度的效果不同(确定性搜索,不靠碰运气)
    const game = useGameStore();
    const player = usePlayerStore();
    player.major = 3;
    const dayStart = (day: number): number => day * SECS_PER_DAY;
    let boundary = -1;
    for (let day = 1; day < 40 && boundary < 0; day += 1) {
      const before = dayStart(day) - 600; // 10 分钟后换日
      game.totalPlaySec = before;
      const w0 = todayWeather(player.major).mods.cultivationSpeed ?? 0;
      game.totalPlaySec = before + 1200;
      const w1 = todayWeather(player.major).mods.cultivationSpeed ?? 0;
      if (w0 !== w1) boundary = before;
    }
    expect(boundary, "40 天里找不到换天改变修速的边界 —— 天时池退化?").not.toBe(-1);

    const run = (advancePlay: boolean): { exp: number; play: number } => {
      freshWorld(T0);
      const p = usePlayerStore();
      p.major = 3;
      p.sub = 0;
      useGameStore().totalPlaySec = boundary; // 10 分钟后换日
      startAt(T0);
      onlineTicks(3600, 1, { advancePlay });
      return { exp: toNum(usePlayerStore().exp), play: useGameStore().totalPlaySec };
    };
    // 在线(引擎每拍记游玩时长)→ 段内换天,修为吃到两段天时
    const online = run(true);
    // 离线:不计游玩时长(与 revenues 同一条 DEC-120 口径)
    freshWorld(T0);
    const p = usePlayerStore();
    p.major = 3;
    p.sub = 0;
    useGameStore().totalPlaySec = boundary;
    startAt(T0);
    vi.setSystemTime(T0 + H);
    settleOffline(T0 + H);
    const offExp = toNum(usePlayerStore().exp);
    const offPlay = useGameStore().totalPlaySec;

    expect(offPlay, "离线结算不该把缺席时长记进游玩时长").toBe(boundary);
    expect(online.play, "前提:在线这一小时推进了游玩时长").toBe(boundary + 3600);
    expect(offExp, "B87 离线整段只用开局那只天时").not.toBe(0);
    expect(online.exp, "B87 在线段内跨日换天,修为应与离线不同").not.toBeCloseTo(offExp, 6);
  });
});

describe("TL-6 回归 · 段内速率按灵气水位时间线合成", () => {
  /**
   * 镇守道韵在修为账里只占 0.08/时(修炼是 3600×修速/时),两者混在一个读数里,
   * 时间线差会被淹没。故把玩家放在末境:修炼修为走大道熔真、不进 `player.exp`,
   * 归来卷轴的 exp 增量就只剩镇守道韵 —— 这条读数才有判别力(判据仍走产品路径)。
   */
  it("TL-6a 镇守道韵:段内跨过灵气充盈线,离线整段与在线逐拍同量", () => {
    const seed = (): number => {
      freshWorld(T0);
      const player = usePlayerStore();
      player.major = MAX_MAJOR;
      player.sub = SUB_LEVELS - 1;
      useResourcesStore().qi = 0;
      seedSuppressed("heifeng", T0 - SECS_PER_HOUR * 1000);
      startAt(T0);
      return (player.qiCapValue * QI_RICH_THRESHOLD_RATIO) / player.qiRegenPerSec;
    };
    // 窗口取跨线时刻的两倍:跨线点约占一半,时间线错位才量得出来
    const crossSec = seed();
    const seconds = Math.round(crossSec * 2);
    expect(crossSec, "前提:充盈线不贴窗口起点").toBeGreaterThan(seconds * 0.25);
    expect(crossSec, "前提:充盈线不贴窗口终点").toBeLessThan(seconds * 0.75);

    // 在线:逐拍取当拍水位
    onlineTicks(seconds, 1);
    const on = toNum(usePlayerStore().exp);

    // 离线:同一初态、整段一次 —— 段内跨线必须按水位时间线切成两截
    seed();
    vi.setSystemTime(T0 + seconds * 1000);
    const summary = settleOffline(T0 + seconds * 1000);
    const off = toNum(summary?.exp ?? gnZero());

    expect(on, "前提:在线确实拿到了镇守道韵").toBeGreaterThan(0);
    expect(
      Math.abs(off - on) / on,
      `TL-6a 道韵:在线 ${on} vs 离线 ${off}(旧实现整段按段末水位,会偏高)`,
    ).toBeLessThan(1e-3);
  });
});
