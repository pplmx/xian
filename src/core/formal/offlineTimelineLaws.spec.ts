/**
 * 形式化验证 · 离线时间线的分段语义（OT 组：B84 / B85 / B86 与 TL-6a/b/c）
 *
 * ## 由来与命题
 *
 * 第四十二~四十四批把「离线整段只能读取**一个**速率 / **一档**状态」的连续性偏差
 * 做成 B84–B88 与 TL-6a~6c，并在产品里修好（`src/core/offline.ts` 的 `settleSec`
 * 寿元截断与 `richFromSec` 充盈时间线、`src/core/worldMemory.ts` 的
 * `prosperitySpans`、`src/core/suppress.ts` 的 `SuppressCultTimeline` 与
 * `suppressionTenureSpans`）。那一轮只在回归层做了「代表性样例的在线逐拍 vs
 * 离线整段」；本组把同一条时间线抽成**显式命题**，逐条给出定义域、证明方式与规模。
 *
 * 六条时间线的形状是同一个：
 *
 * ```text
 *   状态 S(t) 在窗口 [0,T] 内按已知时刻 τ₁<τ₂<… 切换，
 *   离线整段 = Σᵢ rateᵢ × (tᵢ − tᵢ₋₁) 且 Σ (tᵢ−tᵢ₋₁) = T（不重不漏），
 *   在线逐拍 = 每一拍读 S(当拍) 的一阶近似。
 * ```
 *
 * 差异只有「怎么切」：
 *
 * ```text
 * OT-1  B84 修炼修为   τ = 灵气跨过 QI_RICH_THRESHOLD_RATIO 的时刻（连续时间）
 * OT-2  B84 残余       原探测写法依赖浮点落点（可能落低 1 ulp）；修复为直接取 richAt
 * OT-3  B86 寿元       settleSec = min(dt, 余寿小时)，之后 dead、age 停在寿限
 * OT-4  B86 残余       寿尽时镇压窗口原锚在归来 now；修复为锚到寿尽那一刻
 * OT-5  B85 兴衰       τ ∈ {6h, 24h}（档位表自己的 at.hours，从守土起点算）
 * OT-6  B85 合成倍率   分段倍率的时长加权 = 逐拍倍率的积分
 * OT-7  TL-6a 镇守道韵 复聚 deadline 与充盈线两条时间线的复合
 * OT-8  TL-6a 复聚截断 deadline 落在窗口内：先发收益再复聚、不重复
 * OT-9  TL-6b 历练修为 胜场在窗口内均匀 → 两截各自速率与各自的层上限
 * OT-10 TL-6c 任期运气 suppressSince + k×24h 的整日边界，逐段取 luck
 * OT-11 早退分支不变   无跨线 / 无跨档 / 不跨日时读数与单段旧口径逐位相同
 * ```
 *
 * ## 证明方式与边界
 *
 * - **真 Pinia 状态转移**：全部读数走产品自己的函数（`settleOffline` /
 *   `settleSuppressedRegions` / `prosperitySpans` / `suppressionTenureSpans` /
 *   `expFromSecs` / `suppressRateFor`），不另写一份公式来自证。
 * - **双路差分**：在线逐拍镜像 `core/engine.ts` 的持续产出行（同一组函数、同一顺序），
 *   离线整段走 `settleOffline` / `settleSuppressedRegions`；两路从同一初态出发。
 * - **闭式对照**：分段总量先用产品 computed（`qiCapValue` / `qiRegenPerSec` /
 *   `cultPerSec` / `suppressRateFor`）算出期望值，再与产品读数比，差值只允许落在
 *   推导出的容差里（不是「差不多对」）。
 * - **反例登记**：OT-2 与 OT-4 的强命题在 HEAD `2214edfb` 上被可达状态**否证**
 *   （B84 充盈线探测落低 1 ulp；B86 寿尽时镇压窗口锚在归来时刻）。两条修复由并行
 *   任务在本轮期间落地（`offline.ts` 的探测点改为直接 `setQi(richAt)`、
 *   `settleSuppressedRegions` 增加第四参 `windowEndMs` 由 `offline.ts` 传入寿尽
 *   时刻），本组的用例改为守**修复后的条件**；原反例的复现、根因与失败域（210 格中
 *   146 格 / 2,075 个回气栅格点；3h/10h/73h 归来分别 ×1.0 / ×1.05 / 0）仍逐条
 *   登记在 OT-2a 与 OT-4b 里，作为「为什么必须这样修」的证据。
 * - **随机源**：本文件把全局 `rng` 的每个方法钉成定值、并把 `sampleWinRateRaw` 钉成
 *   0.5（与 `offlineModeReward.spec` 的 TL-6b 回归同一手法）—— 双路差分只需要「同一串
 *   数跑两遍」，概率本身不在命题内。装备掉落另有期望口径判据。
 *
 * ## 已知未证边界（详见 invariants.md 第三十四组）
 *
 * - QI_RICH_BONUS 的「只涨不落」前提：离线期内灵气没有消耗口，故充盈档最多跨一次；
 *   若将来离线加入消耗（炼丹 / 疗伤），两截切分要重做。
 * - 在线与离线最多差**一拍**：在线在「年岁到寿限的那一拍」仍结算该拍产出，离线把
 *   窗口精确截到 `lifespanSec`；TL-6a 的挂机速率同理差一拍。
 * - 历练胜场的时间分布是**期望口径**（每 `EXPLORE_BATTLE_INTERVAL` 秒一场），不是
 *   在线随机事件的真实落点；OT-9 只证「按期望口径的两截之和」。
 * - 任期档是半开区间 `[k×24h, (k+1)×24h)`：归来时刻恰在整日边界时，边界之后属于
 *   「未来 0 秒」，不参与这一段。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import type { BuildingId, GNum } from "@/types";
import { MAX_MAJOR } from "@/data/realms";
import {
  AGE_YEARS_PER_HOUR,
  BATTLE_EXP_SECS,
  EXPLORE_BATTLE_INTERVAL,
  EXPLORE_MODES,
  INSTANT_EXP_LAYER_CAP,
  QI_RICH_THRESHOLD_RATIO,
  SECS_PER_HOUR,
  SUB_LEVELS,
} from "@/data/constants";
import { resetApexCultRemainder, resetApexQiRemainder } from "@/core/apexCultivation";
import { settleOffline } from "@/core/offline";
import { expFromSecs } from "@/core/formulas";
import { regionReviveAt } from "@/core/regionRevival";
import {
  resetSuppressYieldCarry,
  settleSuppressedRegions,
  suppressRateFor,
  suppressYield,
  suppressionEquipmentLuck,
  suppressionExpRate,
  suppressionTenureSpans,
} from "@/core/suppress";
import { deriveProsperity, prosperitySpans, prosperityYieldMult } from "@/core/worldMemory";
import { modOf } from "@/core/statsCalc";
import { routeCultGain } from "@/stores/apexCultivation";
import { useAdventureStore } from "@/stores/adventure";
import { useDongfuStore } from "@/stores/dongfu";
import { useEndgameStore } from "@/stores/endgame";
import { useGameStore } from "@/stores/game";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { settleRewards } from "@/test/specKit";
import { gn, mulN, toNum } from "@/utils/gnum";
import { RandomService, rng } from "@/utils/random";

/**
 * 胜率钉成定值：TL-6b 的差量法只需要「同一串随机跑两遍」。
 * 与 `core/offlineModeReward.spec` 的 TL-6b 回归同一手法，概率不在本组命题内。
 */
vi.mock("@/core/combat", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/core/combat")>();
  return { ...mod, sampleWinRateRaw: () => 0.5 };
});

const T0 = 1_700_000_000_000;
const H = 3_600_000;
const HOUR = SECS_PER_HOUR;
/** 常 false（取 0.999999，`chance(p)` 恒假）的随机源：装备掉落不进本组账 */
const NO_DROPS = new RandomService(() => 0.999_999);
/** 固定响应 0.5：`chance(p) = 0.5 < p`，件数可闭式算 */
const HALF = new RandomService(() => 0.5);

interface Spy {
  mockRestore: () => void;
}
let spies: Spy[] = [];

beforeEach(() => {
  setActivePinia(createPinia());
  // 全局 rng 的每个方法都钉成定值：概率判定恒真、pick/weighted 恒取首项、int/float 取端值
  spies = [
    vi.spyOn(rng, "next").mockReturnValue(0.5),
    vi.spyOn(rng, "chance").mockReturnValue(true),
    vi.spyOn(rng, "int").mockImplementation(((a: number) => a) as never),
    vi.spyOn(rng, "float").mockImplementation(((a: number) => a) as never),
    vi.spyOn(rng, "pick").mockImplementation(((arr: readonly unknown[]) => arr[0]) as never),
    vi.spyOn(rng, "weighted").mockImplementation(((arr: readonly unknown[]) => arr[0]) as never),
  ];
});

afterEach(() => {
  for (const spy of spies) spy.mockRestore();
});

/** 一份全新的世界：pinia + 模块级余数 + 一次性赏格 + 固定钟 */
function fresh(now: number = T0): void {
  setActivePinia(createPinia());
  resetSuppressYieldCarry();
  resetApexCultRemainder();
  resetApexQiRemainder();
  vi.setSystemTime(now);
  settleRewards();
  const game = useGameStore();
  game.markStarted();
  game.lastActiveAt = now;
  game.totalPlaySec = 123_456;
  useDongfuStore().setLevel("mansion", 0);
}

function setLevels(levels: Partial<Record<BuildingId, number>>): void {
  const dongfu = useDongfuStore();
  dongfu.levels = { ...dongfu.levels, ...levels };
}

function seedPlayer(input: { major?: number; sub?: number; qi?: number }): void {
  const player = usePlayerStore();
  if (input.major !== undefined) player.major = input.major;
  if (input.sub !== undefined) player.sub = input.sub;
  if (input.qi !== undefined) useResourcesStore().setQi(input.qi, player.qiCapValue);
}

/** 造一处「已靖且镇压中」的地界；wins 固定时兴衰只随时间线换档 */
function seedSuppressed(regionId: string, sinceMs: number, wins = 5): void {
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

/** 多区镇压，各自从自己的起点算兴衰与复聚（deadline 由 since+72h 推） */
function seedSuppressedList(entries: { id: string; since: number; wins?: number }[]): void {
  const player = usePlayerStore();
  const adventure = useAdventureStore();
  player.suppressedRegions = entries.map((entry) => entry.id);
  player.suppressQualified = entries.map((entry) => entry.id);
  player.suppressedSince = {};
  player.regionStats = {} as typeof player.regionStats;
  adventure.cleared = entries.map((entry) => entry.id);
  adventure.unlocked = entries.map((entry) => entry.id);
  adventure.clearedAt = {} as typeof adventure.clearedAt;
  for (const entry of entries) {
    const wins = entry.wins ?? 5;
    player.suppressedSince[entry.id] = entry.since;
    player.regionStats[entry.id] = {
      totalFights: wins,
      avgRounds: 2,
      avgDamageTakenPct: 0.02,
      consecutiveWins: wins,
      lastUpdateAt: entry.since,
    } as (typeof player.regionStats)[string];
    adventure.clearedAt[entry.id] = entry.since;
  }
}

function expectRel(got: number, want: number, tol: number, where: string): void {
  const diff = Math.abs(got - want);
  if (Math.abs(want) > 1e-12) {
    const rel = diff / Math.abs(want);
    expect(rel, `${where}：产品 ${got} vs 闭式 ${want}（相对差 ${rel}）`).toBeLessThanOrEqual(tol);
    return;
  }
  // 目标为 0 时只能比绝对差（相对差没有分母）
  expect(diff, `${where}：产品 ${got} vs 闭式 ${want}（绝对差 ${diff}）`).toBeLessThanOrEqual(tol);
}

/**
 * 在线逐拍 —— 镜像 `core/engine.ts` 持续产出行的修为/灵气两行（不含随机事件）。
 *
 * 与产品唯一的差别是不跑顿悟/洞府巡游那两条随机事件：它们不是「持续产出」。
 */
function onlineCultivationTicks(seconds: number, dtSec = 1): void {
  const player = usePlayerStore();
  const resources = useResourcesStore();
  for (let i = 0; i < Math.round(seconds / dtSec); i += 1) {
    vi.setSystemTime(Date.now() + dtSec * 1000);
    if (player.dead) continue;
    routeCultGain(mulN(gn(player.cultPerSec), dtSec));
    const qiBefore = resources.qi;
    const regen = player.qiRegenPerSec * dtSec;
    resources.setQi(qiBefore + regen, player.qiCapValue);
  }
}

interface Rates {
  cap: number;
  richAt: number;
  regen: number;
  low: number;
  rich: number;
  expReq: GNum;
}

/**
 * 从产品 computed 读同一份时间线上的三个量（不经过任何结算）：
 * 低水位速率、充盈速率、以及「跨线时刻 = (richAt − qi0) / regen」。
 *
 * 先读低档；把水位推到 `richAt` 让同一份 `cultPerSec` 读到 +15%，再读高档，最后还原。
 */
function readRates(major: number, sub: number, qi0: number): Rates {
  const player = usePlayerStore();
  player.major = major;
  player.sub = sub;
  const resources = useResourcesStore();
  resources.setQi(qi0, player.qiCapValue);
  const cap = player.qiCapValue;
  const richAt = cap * QI_RICH_THRESHOLD_RATIO;
  const regen = player.qiRegenPerSec;
  const low = player.cultPerSec;
  resources.setQi(richAt, cap);
  const rich = player.cultPerSec;
  resources.setQi(qi0, cap);
  return { cap, richAt, regen, low, rich, expReq: player.expReq };
}

/** 产品把水位推到充盈线的那个探测动作；返回「是否落在线上/上方」 */
function probeLanding(qi0: number, richAt: number, regen: number): number {
  return qi0 + regen * ((richAt - qi0) / regen);
}

/** 离线修炼段的两截闭式：t_low = clamp((richAt − qi0)/regen, 0, T) */
function twoPieceExp(rates: Rates, qi0: number, seconds: number): { exp: number; lowSec: number } {
  const raw = (rates.richAt - qi0) / rates.regen;
  const lowSec =
    Number.isFinite(raw) && raw < seconds ? Math.min(Math.max(0, raw), seconds) : seconds;
  return { exp: rates.low * lowSec + rates.rich * (seconds - lowSec), lowSec };
}

/** 产品路径的离线修炼增量：同一初态、整段一次 */
function offlineExp(seconds: number): number {
  vi.setSystemTime(T0 + seconds * 1000);
  const summary = settleOffline(T0 + seconds * 1000);
  expect(summary, `离府 ${seconds}s 应是有效结算（>0 秒、未死）`).not.toBeNull();
  return toNum(summary!.exp);
}

// =====================================================================================
// OT-1 · B84：充盈时间线的两截闭式（条件域）
// =====================================================================================

describe("不变量 OT-1：B84 修炼修为按充盈时间线切两截（闭式 + 24h 双路）", () => {
  it("OT-1a 定义域上「两截之和」等于产品读数：跨线 / 不跨线 / 开局已充盈", () => {
    const cells = [0, 1, 3, 9, 20];
    const subs = [0, 4, 8];
    const fracs = [0, 0.25, 0.49];
    let crossChecked = 0;
    let noCrossChecked = 0;
    let richStartChecked = 0;
    for (const major of cells) {
      for (const sub of subs) {
        // 先读同一份时间线的三个量；读数会改动水位，故每个 T 都从新世界起
        fresh();
        const probe = readRates(major, sub, 0);
        for (const frac of fracs) {
          const qi0 = frac * probe.richAt;
          for (const mode of ["cross", "noCross"] as const) {
            // 修复后探测点直接落在充盈线上，跨线格不再有「落点失败」的排除域
            fresh();
            seedPlayer({ major, sub, qi: qi0 });
            const rates = readRates(major, sub, qi0);
            const tLow = (rates.richAt - qi0) / rates.regen;
            if (!(tLow > 0)) continue;
            const seconds =
              mode === "cross"
                ? Math.max(1, Math.ceil(tLow * 2))
                : Math.max(1, Math.floor(tLow / 2));
            if (seconds > 24 * 3600) continue;
            const expected = twoPieceExp(rates, qi0, seconds);
            const got = offlineExp(seconds);
            expectRel(got, expected.exp, 1e-9, `OT-1a major=${major} sub=${sub} ${mode}`);
            expect(expected.exp, "两截之和必须为正").toBeGreaterThan(0);
            if (mode === "cross") crossChecked += 1;
            else noCrossChecked += 1;
          }
        }
        // 开局已充盈：整段只有充盈档，低档一秒也不该有
        fresh();
        seedPlayer({ major, sub, qi: probe.richAt });
        const richRates = readRates(major, sub, probe.richAt);
        const richSeconds = 600;
        const richGot = offlineExp(richSeconds);
        expectRel(richGot, richRates.rich * richSeconds, 1e-9, `OT-1a major=${major} 已充盈`);
        richStartChecked += 1;
      }
    }
    expect(crossChecked, "跨线格数下限").toBeGreaterThanOrEqual(20);
    expect(noCrossChecked, "不跨线格数下限").toBeGreaterThanOrEqual(20);
    expect(richStartChecked, "开局已充盈格数下限").toBeGreaterThanOrEqual(10);
  });

  it("OT-1b 末境 24h：在线逐拍与离线整段的道源同量（B84 原始命题）", () => {
    const seed = (): void => {
      fresh();
      seedPlayer({ major: MAX_MAJOR, sub: SUB_LEVELS - 1, qi: 0 });
    };
    // 在线：24h × 1s；灵气涨过 50% 标称容量后修炼速率带 +15%
    seed();
    const rates = readRates(MAX_MAJOR, SUB_LEVELS - 1, 0);
    onlineCultivationTicks(24 * 3600, 1);
    const online = useEndgameStore().daoSource;

    // 离线：同一段时长，整段一次
    seed();
    vi.setSystemTime(T0 + 24 * H);
    const offline = settleOffline(T0 + 24 * H)!.daoSource;

    expect(online, "前提：这一段确实熔出了可观道源").toBeGreaterThan(40);
    expect(
      Math.abs(online - offline),
      `OT-1b 道源：在线 ${online} vs 离线 ${offline}（旧实现整段按开局水位会少 15%）`,
    ).toBeLessThanOrEqual(1);
    // 前提：充盈跨线落在 24h 窗口内，且充盈档确实更快
    expect(rates.richAt / rates.regen, "充盈跨线应落在 24h 内").toBeLessThan(24 * 3600);
    expect(rates.rich, "充盈档速率应高于低档").toBeGreaterThan(rates.low);
  });
});

// =====================================================================================
// OT-2 · B84 反例：充盈线探测的 1 ulp 落点
// =====================================================================================

describe("不变量 OT-2：B84 残余（原命题被否证，修复后回归）：探测点直接落在充盈线上", () => {
  /** 旧写法（`qi0 + regen × ((richAt−qi0)/regen)`）的失败点样本，供 OT-2c 复用 */
  const badSamples: { major: number; sub: number; qi: number; richAt: number; regen: number }[] =
    [];

  it("OT-2a 旧写法的失败域：默认状态里 146/210 个境界格、2,000+ 个回气栅格点落低 1 ulp", () => {
    let cells = 0;
    let badCells = 0;
    let badPoints = 0;
    for (let major = 0; major <= MAX_MAJOR; major += 1) {
      for (let sub = 0; sub < SUB_LEVELS; sub += 1) {
        fresh();
        seedPlayer({ major, sub, qi: 0 });
        const rates = readRates(major, sub, 0);
        if (!(rates.regen > 0) || !(rates.richAt > 0)) continue;
        cells += 1;
        let q = 0;
        let bad = 0;
        let iterations = 0;
        while (q < rates.richAt && iterations < 100_000) {
          q += rates.regen;
          iterations += 1;
          if (q >= rates.richAt) break;
          if (probeLanding(q, rates.richAt, rates.regen) < rates.richAt) {
            bad += 1;
            if (badSamples.length < 300)
              badSamples.push({ major, sub, qi: q, richAt: rates.richAt, regen: rates.regen });
          }
        }
        if (bad > 0) badCells += 1;
        badPoints += bad;
      }
    }
    expect(cells, "默认境界格数（21 大境 × 每个大境的小境数）").toBe((MAX_MAJOR + 1) * SUB_LEVELS);
    expect(badCells, "旧写法落点失败的境界格数下限").toBeGreaterThanOrEqual(100);
    expect(badPoints, "旧写法落点失败点总数下限").toBeGreaterThanOrEqual(1_000);
    expect(badCells, "不应全格失败 —— 否则是另一类问题").toBeLessThan(cells);
    expect(badSamples.length, "失败点样本下限").toBeGreaterThanOrEqual(100);

    // 最小可达样例：炼气小境 8、默认回气 0.927/s，第 2 秒的水位旧写法就落低 1 ulp
    fresh();
    seedPlayer({ major: 0, sub: 8, qi: 0 });
    const sample = readRates(0, 8, 0);
    const twoTicks = sample.regen + sample.regen;
    expect(twoTicks, "前提：两秒回气 = 1.854（默认天时下 rate=0.927）").toBeCloseTo(1.854, 12);
    expect(
      probeLanding(twoTicks, sample.richAt, sample.regen),
      "旧写法的落点应低于阈值（本反例的根因）",
    ).toBeLessThan(sample.richAt);
  });

  it("OT-2b 修复后的回归：曾经落空的 qi=0 / 回气两秒，现在都按两截结算", () => {
    let checked = 0;
    for (const entry of [0, "twoTicks"] as const) {
      fresh();
      const probe = readRates(0, 8, 0);
      const qi0 = entry === 0 ? 0 : probe.regen + probe.regen;
      if (probeLanding(qi0, probe.richAt, probe.regen) >= probe.richAt) continue;
      const seconds = 600;
      // 在线逐拍：跨线之后按充盈档
      fresh();
      seedPlayer({ major: 0, sub: 8, qi: qi0 });
      onlineCultivationTicks(seconds, 1);
      const online = toNum(usePlayerStore().exp);
      // 离线整段：修复后探测点直接取 richAt，两截都应读到充盈档
      fresh();
      seedPlayer({ major: 0, sub: 8, qi: qi0 });
      const rates = readRates(0, 8, qi0);
      const offline = offlineExp(seconds);
      const expected = twoPieceExp(rates, qi0, seconds);
      expect(online, "前提：在线取到了修为").toBeGreaterThan(0);
      expectRel(offline, expected.exp, 1e-9, `OT-2b qi0=${entry} 两截闭式`);
      expect(
        Math.abs(offline - online) / online,
        `OT-2b qi0=${entry}：离线 ${offline} 与在线 ${online} 应同量（修复前离线全按低档）`,
      ).toBeLessThan(0.01);
      // 旧写法仍然会落空 —— 说明修复的是「探测方式」，不是算术巧合
      expect(probeLanding(qi0, rates.richAt, rates.regen)).toBeLessThan(rates.richAt);
      checked += 1;
    }
    expect(checked, "反例格数下限").toBeGreaterThanOrEqual(2);
  });

  it("OT-2c 抽样 20 个旧落空点：修复后的离线读数 = 两截闭式（充盈档确实被读到）", () => {
    expect(badSamples.length, "样本来自 OT-2a 的栅格扫描").toBeGreaterThanOrEqual(20);
    const step = Math.max(1, Math.floor(badSamples.length / 20));
    let checked = 0;
    let richCells = 0;
    for (let index = 0; index < badSamples.length; index += step) {
      const sample = badSamples[index]!;
      fresh();
      seedPlayer({ major: sample.major, sub: sample.sub, qi: sample.qi });
      const rates = readRates(sample.major, sample.sub, sample.qi);
      const raw = (rates.richAt - sample.qi) / rates.regen;
      if (!(raw > 0) || raw >= 24 * 3600) continue;
      const seconds = Math.max(1, Math.ceil(raw * 2));
      vi.setSystemTime(T0 + seconds * 1000);
      const summary = settleOffline(T0 + seconds * 1000);
      const got = toNum(summary!.exp);
      const expected = twoPieceExp(rates, sample.qi, seconds);
      expectRel(
        got,
        expected.exp,
        1e-9,
        `OT-2c major=${sample.major} sub=${sample.sub} qi=${sample.qi}`,
      );
      if (expected.lowSec < seconds) richCells += 1;
      checked += 1;
    }
    expect(checked, "修复回归格数下限").toBeGreaterThanOrEqual(12);
    expect(richCells, "其中应确有跨线格（充盈档被读到）").toBeGreaterThanOrEqual(10);
  });
});

// =====================================================================================
// OT-3 · B86：寿元耗尽截断
// =====================================================================================

describe("不变量 OT-3：寿元耗尽时 settleSec = min(dt, 余寿)，之后 dead、age 停在寿限", () => {
  it("OT-3a 余寿 × 缺席网格：结算时长、死亡、年龄三处同源", () => {
    const leftYearsPool = [0.5, 2, 5, 100];
    const dtHoursPool = [0.5, 2, 3, 10, 73];
    let checked = 0;
    let diedChecked = 0;
    let aliveChecked = 0;
    for (const leftYears of leftYearsPool) {
      for (const dtHours of dtHoursPool) {
        fresh();
        setLevels({ mansion: 4, field: 5 });
        const player = usePlayerStore();
        player.major = 3;
        player.sub = 0;
        const lifespan = player.lifespanMax;
        const age0 = lifespan - leftYears;
        player.age = age0;
        vi.setSystemTime(T0 + dtHours * H);
        const summary = settleOffline(T0 + dtHours * H);
        expect(summary, `离府 ${dtHours}h 应是有效结算`).not.toBeNull();
        const settleHours = Math.min(dtHours, Math.max(0, leftYears)) / AGE_YEARS_PER_HOUR;
        const died = dtHours >= leftYears;
        expect(player.dead, `余寿 ${leftYears} 年 × 缺席 ${dtHours}h：判死`).toBe(died);
        if (died) {
          expect(player.age, "寿尽后年岁应停在寿限（不把寿终之后的时长也记上）").toBeCloseTo(
            lifespan,
            9,
          );
          expect(player.age, "年岁不得越过寿限").toBeLessThanOrEqual(lifespan + 1e-9);
          expect(summary!.notes.join("\n"), "寿终要让玩家看见").toContain("寿元在途中走尽");
          diedChecked += 1;
        } else {
          expect(player.age, "寿元够长时年岁按整段缺席走").toBeCloseTo(age0 + dtHours, 9);
          expect(summary!.notes.join("\n"), "未寿终不该报寿元走尽").not.toContain("寿元在途中走尽");
          aliveChecked += 1;
        }
        if (settleHours > 0) {
          const qiExpected = Math.round(
            Math.min(player.qiBankCapValue, player.qiRegenPerSec * settleHours * HOUR),
          );
          expect(summary!.qi, "灵气按可结算秒数回充（到积余上限为止）").toBe(qiExpected);
        }
        // 修为增量必须是「按 settleSec 结算」的正数（除 settleSec=0）
        if (settleHours === 0) {
          expect(toNum(summary!.exp), "寿尽即到点时修为增量应为 0").toBe(0);
          expect(summary!.qi, "寿尽即到点时灵气增量应为 0").toBe(0);
        }
        checked += 1;
      }
    }
    expect(checked, "余寿 × 缺席格数下限").toBe(20);
    expect(diedChecked, "寿终格数下限").toBeGreaterThanOrEqual(10);
    expect(aliveChecked, "未寿终格数下限").toBeGreaterThanOrEqual(4);
  });

  it("OT-3b 同一 settleSec、不同归来时刻：修为/灵气/材料/钻研/历练逐位相同", () => {
    const run = (dtHours: number): Record<string, number> => {
      fresh();
      setLevels({ mansion: 4, field: 5 });
      const player = usePlayerStore();
      player.major = 3;
      player.sub = 0;
      player.age = player.lifespanMax - 2; // 余寿 2 年 = 2h
      vi.setSystemTime(T0 + dtHours * H);
      const summary = settleOffline(T0 + dtHours * H)!;
      return {
        exp: toNum(summary.exp),
        qi: summary.qi,
        herb: summary.herb,
        ore: summary.ore,
        page: summary.page,
        dust: summary.dust,
        wudao: summary.wudao,
        dead: player.dead ? 1 : 0,
        age: player.age,
      };
    };
    const a = run(3);
    const b = run(10);
    const c = run(73);
    for (const key of ["exp", "qi", "herb", "ore", "page", "dust", "wudao", "dead", "age"]) {
      expect(a[key], `OT-3b dt=3h 与 10h 的 ${key} 应逐位相同`).toBe(b[key]);
      expect(a[key], `OT-3b dt=3h 与 73h 的 ${key} 应逐位相同`).toBe(c[key]);
    }
    expect(a["dead"], "前提：寿尽").toBe(1);
    expect(a["exp"], "前提：这 2h 确有修为").toBeGreaterThan(0);
    expect(a["age"], "前提：岁数停在寿限").toBeCloseTo(4_050, 9);
  });
});

// =====================================================================================
// OT-4 · B86 反例：寿尽时镇压窗口锚在归来时刻
// =====================================================================================

describe("不变量 OT-4：B86 残余（原命题被否证，修复后回归）：镇压窗口锚到寿尽那一刻", () => {
  /** 同一份「余寿 2 年、可结算 2h」状态，只改归来时刻 */
  const run = (
    dtHours: number,
  ): { stone: number; exp: number; qi: number; herb: number; age: number } => {
    fresh();
    setLevels({ mansion: 4, field: 5 });
    const player = usePlayerStore();
    player.major = 3;
    player.sub = 0;
    player.age = player.lifespanMax - 2;
    seedSuppressed("heifeng", T0 - 1 * H, 5); // 守土从缺席前 1h 起算
    vi.setSystemTime(T0 + dtHours * H);
    const summary = settleOffline(T0 + dtHours * H)!;
    return {
      stone: toNum(summary.stone),
      exp: toNum(summary.exp),
      qi: summary.qi,
      herb: summary.herb,
      age: player.age,
    };
  };

  it("OT-4a 修复后：3h / 10h / 73h 归来结出同一笔（旧实现分别 1.0× / 1.05× / 0）", () => {
    const three = run(3);
    const ten = run(10);
    const seventyThree = run(73);
    // 正确口径：窗口 = [寿尽 − capSec, 寿尽] = [T0, T0+2h]，守土 1~3h → 混乱 ×1.0
    const baseStone = toNum(suppressRateFor("heifeng")!.stonePerHour);
    for (const [label, got] of [
      ["dt=3h", three.stone],
      ["dt=10h", ten.stone],
      ["dt=73h", seventyThree.stone],
    ] as const) {
      expectRel(got, baseStone * 2 * 1.0, 1e-9, `OT-4a ${label} 镇压灵石（窗口锚到寿尽）`);
    }
    // 反例消失：同一 settleSec 下读数逐位相同
    expect(three.stone, "2h 结算 × 基础速率 × 混乱档").toBe(ten.stone);
    expect(three.stone, "73h 归来也不得被复聚 deadline 整段抹掉").toBe(seventyThree.stone);
    expect(three.stone, "旧实现在 dt=73h 时为 0").toBeGreaterThan(0);
    expect(three.exp, "修为同源").toBe(ten.exp);
    expect(three.qi, "灵气同源").toBe(ten.qi);
    expect(three.herb, "材料同源").toBe(ten.herb);
    expect(three.age, "年岁都停在寿限").toBeCloseTo(ten.age, 9);
  });

  it("OT-4b 根因与入口：窗口终点参数把 [寿尽−capSec, 寿尽] 传进结算，旧锚点会漂到 1.05× / 0", () => {
    // 旧锚点（窗口 = [归来−capSec, 归来]）在同一状态上会读到不同档位 —— 这就是原反例
    const state = {
      totalWins: 5,
      hasSuppressed: true,
      suppressedAt: T0 - 1 * H,
      lastActivityAt: T0 - 1 * H,
    };
    const midOfAnchored = (dtHours: number): number => T0 + (dtHours - 1) * H;
    expect(
      prosperityYieldMult(deriveProsperity({ ...state, now: midOfAnchored(3) }).prosperity),
      "旧 3h 锚点：守土 3h（混乱）",
    ).toBe(1);
    expect(
      prosperityYieldMult(deriveProsperity({ ...state, now: midOfAnchored(10) }).prosperity),
      "旧 10h 锚点：守土 10h（稳定 ×1.05）—— 反例里的 +5%",
    ).toBe(1.05);
    expect(
      prosperityYieldMult(deriveProsperity({ ...state, now: T0 + (2 - 1) * H }).prosperity),
      "正确锚点：寿尽前最后 2h 的中点仍是混乱",
    ).toBe(1);
    // 73h 归来时旧窗口起点已越过复聚 deadline（since+72h），旧实现整段为 0
    fresh();
    seedSuppressed("heifeng", T0 - 1 * H, 5);
    expect(regionReviveAt("heifeng")).toBe(T0 + 71 * H);
    expect(T0 + 73 * H - 2 * H, "旧窗口起点 = 归来 − capSec").toBeGreaterThanOrEqual(T0 + 71 * H);

    // 新入口：第四参 windowEndMs 把窗口终点锚到寿尽那一刻（产品路径本身也走它）
    const sealed = (windowEndMs?: number): number => {
      fresh();
      seedSuppressed("heifeng", T0 - 1 * H, 5);
      vi.setSystemTime(T0 + 73 * H);
      const out = settleSuppressedRegions(2 * 3600, NO_DROPS, undefined, windowEndMs)!;
      return toNum(out.stone);
    };
    const anchored = sealed(T0 + 2 * H);
    expectRel(
      anchored,
      toNum(suppressRateFor("heifeng")!.stonePerHour) * 2 * 1.0,
      1e-9,
      "OT-4b 锚定窗口",
    );
    expect(anchored, "锚定窗口不得被归来 73h 的位置影响").toBe(run(73).stone);
    // 未来时刻会被夹回此刻：不凭空多发
    expect(sealed(T0 + 100 * H), "未来窗口终点夹回此刻（此处窗口已全在 deadline 之后）").toBe(0);
  });
});

// =====================================================================================
// OT-5 · B85：兴衰时间线的分段性质
// =====================================================================================

interface SpanState {
  totalWins: number;
  hasSuppressed: boolean;
  suppressedAt: number;
  lastActivityAt: number;
}

function spansOf(
  sinceHours: number,
  startHours: number,
  totalHours: number,
  wins: number,
): { hours: number; mult: number }[] {
  const since = T0 - sinceHours * H;
  const state: SpanState = {
    totalWins: wins,
    hasSuppressed: true,
    suppressedAt: since,
    lastActivityAt: since,
  };
  return prosperitySpans(state, T0 + startHours * H, T0 + (startHours + totalHours) * H);
}

describe("不变量 OT-5：B85 prosperitySpans 覆盖 / 无重叠 / 相邻不同档 / 段内中点档位", () => {
  it("OT-5a 守土起点 × 窗口起点 × 窗口长度 × 胜场：分段是窗口的一个分拆", () => {
    const sinceHours = [0.5, 5, 5.9, 6, 6.5, 23.5, 24, 25, 47, 60];
    const startHours = [0, 1, 3, 8];
    const totalHours = [1, 4, 6, 8, 12, 24, 30, 48];
    const winsPool = [5, 40, 100];
    let cells = 0;
    let multiSpan = 0;
    let singleSpan = 0;
    let flourishFlattened = 0;
    for (const since of sinceHours) {
      for (const start of startHours) {
        for (const total of totalHours) {
          for (const wins of winsPool) {
            const spans = spansOf(since, start, total, wins);
            const where = `since=${since}h start=${start}h T=${total}h wins=${wins}`;
            expect(spans.length, `${where}：窗口 >0 时至少一段`).toBeGreaterThanOrEqual(1);
            expect(spans.length, `${where}：分段数不应超过门槛数 + 1`).toBeLessThanOrEqual(3);
            const hours = spans.reduce((sum, span) => sum + span.hours, 0);
            expectRel(hours, total, 1e-12, `${where} 分段时长之和`);
            let cursorMs = (T0 + start * H) as number;
            for (let index = 0; index < spans.length; index += 1) {
              const span = spans[index]!;
              expect(span.hours, `${where}：第 ${index} 段时长必须 >0`).toBeGreaterThan(0);
              expect([1, 1.05, 1.1], `${where}：倍率只能来自档位表`).toContain(span.mult);
              if (index > 0) {
                const prev = spans[index - 1]!;
                expect(prev.mult, `${where}：相邻同档必须合并`).not.toBe(span.mult);
                expect(prev.mult, `${where}：兴衰只能升不能降`).toBeLessThanOrEqual(span.mult);
              }
              const state: SpanState = {
                totalWins: wins,
                hasSuppressed: true,
                suppressedAt: T0 - since * H,
                lastActivityAt: T0 - since * H,
              };
              /*
               * 多段：段内中点档位（产品的切分口径）。
               * 单段：产品走「整段取段末一档」的早退分支（正常档逐位不变）；
               * 门槛恰在窗口末端时也走这一支 —— 那里整段只有端点一刻属于新档。
               */
              const expectedMult =
                spans.length > 1
                  ? prosperityYieldMult(
                      deriveProsperity({ ...state, now: cursorMs + (span.hours * H) / 2 })
                        .prosperity,
                    )
                  : prosperityYieldMult(
                      deriveProsperity({ ...state, now: T0 + (start + total) * H }).prosperity,
                    );
              expect(
                expectedMult,
                `${where}：第 ${index} 段的倍率（${spans.length > 1 ? "段内中点" : "段末早退"}）`,
              ).toBe(span.mult);
              cursorMs += span.hours * H;
            }
            expectRel(
              (T0 + (start + total) * H - cursorMs) / H,
              0,
              1e-12,
              `${where} 段尾必须落在窗口末端`,
            );
            if (spans.length > 1) multiSpan += 1;
            else singleSpan += 1;
            if (wins === 100 && spans.length === 1) flourishFlattened += 1;
            cells += 1;
          }
        }
      }
    }
    expect(cells, "分段格数下限").toBeGreaterThanOrEqual(900);
    expect(multiSpan, "跨档格数下限（否则没测到时间线）").toBeGreaterThanOrEqual(100);
    expect(singleSpan, "不跨档格数下限").toBeGreaterThanOrEqual(400);
    expect(flourishFlattened, "胜场已过繁盛门槛时，两处门槛应被合并成一段").toBeGreaterThanOrEqual(
      300,
    );
  });

  it("OT-5b 门槛只来自档位表的 at.hours（6h/24h）：内部边界精确落在 since+门槛", () => {
    let boundaries = 0;
    for (const since of [0, 5.9, 6.1, 23.9, 24.1]) {
      for (const total of [8, 12, 30, 48]) {
        const spans = spansOf(since, 0, total, 5);
        let cursor = 0;
        for (let index = 1; index < spans.length; index += 1) {
          cursor += spans[index - 1]!.hours;
          const atHours = since + cursor;
          const nearMark = [6, 24].some((mark) => Math.abs(atHours - mark) < 1e-9);
          expect(nearMark, `内部边界 ${atHours}h 必须落在 6h / 24h 门槛上`).toBe(true);
          boundaries += 1;
        }
      }
    }
    expect(boundaries, "内部边界数下限").toBeGreaterThanOrEqual(12);

    // 无门槛落在窗口内 → 单段，且倍率 = 段末（旧口径）
    for (const [since, total] of [
      [0.5, 4],
      [7, 4],
      [30, 48],
      [24.5, 1],
    ] as const) {
      const spans = spansOf(since, 0, total, 5);
      expect(spans.length, `since=${since} T=${total} 无门槛应只有一段`).toBe(1);
      const state: SpanState = {
        totalWins: 5,
        hasSuppressed: true,
        suppressedAt: T0 - since * H,
        lastActivityAt: T0 - since * H,
      };
      expect(spans[0]!.mult).toBe(
        prosperityYieldMult(deriveProsperity({ ...state, now: T0 + total * H }).prosperity),
      );
    }
  });
});

// =====================================================================================
// OT-6 · B85：合成有效倍率与在线等价
// =====================================================================================

describe("不变量 OT-6：B85 分段倍率的时长加权 = 逐拍倍率的积分；正常档逐位不变", () => {
  it("OT-6a 合成倍率落在段内倍率的 [min,max]，单段时与段末档逐位相等", () => {
    let checked = 0;
    for (const since of [0.5, 5.9, 6.1, 23.9, 24.1, 30]) {
      for (const total of [1, 8, 12, 30, 48]) {
        for (const wins of [5, 40, 100]) {
          const spans = spansOf(since, 0, total, wins);
          const effective = spans.reduce((sum, span) => sum + span.hours * span.mult, 0) / total;
          const mults = spans.map((span) => span.mult);
          expect(effective, "有效倍率不得低于段内最小").toBeGreaterThanOrEqual(
            Math.min(...mults) - 1e-12,
          );
          expect(effective, "有效倍率不得高于段内最大").toBeLessThanOrEqual(
            Math.max(...mults) + 1e-12,
          );
          if (spans.length === 1) {
            expect(effective, "单段时有效倍率就是该段倍率（逐位）").toBe(spans[0]!.mult);
          }
          checked += 1;
        }
      }
    }
    expect(checked, "合成倍率格数下限").toBe(90);
  });

  it("OT-6b 逐拍积分：在线每秒取当拍档位与分段时间线的差 ≤ 一个门槛拍", () => {
    let cells = 0;
    let boundaryCells = 0;
    for (const since of [5.9, 23.9, 6.0, 24.0]) {
      for (const total of [8, 12, 30]) {
        const state: SpanState = {
          totalWins: 5,
          hasSuppressed: true,
          suppressedAt: T0 - since * H,
          lastActivityAt: T0 - since * H,
        };
        const spans = prosperitySpans(state, T0, T0 + total * H);
        const effective = spans.reduce((sum, span) => sum + span.hours * span.mult, 0) / total;
        let discrete = 0;
        for (let i = 0; i < total * 3600; i += 1) {
          discrete += prosperityYieldMult(
            deriveProsperity({ ...state, now: T0 + i * 1000 }).prosperity,
          );
        }
        const integral = effective * total * 3600;
        expect(
          Math.abs(discrete - integral),
          `since=${since}h T=${total}h：逐拍 ${discrete} vs 积分 ${integral} 差超过 0.11×秒`,
        ).toBeLessThanOrEqual(0.11);
        if (spans.length > 1) boundaryCells += 1;
        cells += 1;
      }
    }
    expect(cells, "逐拍积分格数下限").toBe(12);
    expect(boundaryCells, "跨档格数下限").toBeGreaterThanOrEqual(6);
  });

  it("OT-6c 产品路径：8h 内跨过稳定门槛，在线逐拍与离线整段的灵石差 ≤0.1", () => {
    const since = T0 - 5.9 * H; // 第 6 分钟进入稳定（×1.05）
    const offlineRun = (): number => {
      fresh();
      seedSuppressed("heifeng", since, 5);
      vi.setSystemTime(T0 + 8 * H);
      const out = settleSuppressedRegions(8 * 3600, NO_DROPS);
      expect(out, "前提：整段结算发生了").not.toBeNull();
      return toNum(useResourcesStore().spiritStone);
    };
    // 在线：逐拍推进假时钟，第 361 拍起才吃到稳定档
    fresh();
    seedSuppressed("heifeng", since, 5);
    for (let i = 0; i < 8 * 3600; i += 1) {
      vi.setSystemTime(T0 + (i + 1) * 1000);
      settleSuppressedRegions(1, NO_DROPS);
    }
    const online = toNum(useResourcesStore().spiritStone);
    const offline = offlineRun();
    expect(online, "前提：黑风林 8h 的灵石不是 0").toBeGreaterThan(1_000);
    expect(
      Math.abs(online - offline),
      `OT-6c 灵石：在线 ${online} vs 离线 ${offline}`,
    ).toBeLessThanOrEqual(0.1);
    // 分段时间线的闭式：8h 中 0.1h 混乱 + 7.9h 稳定
    const spans = spansOf(5.9, 0, 8, 5);
    expect(spans.length, "前提：8h 窗口确实跨了一次门槛").toBe(2);
    const effective = spans.reduce((sum, span) => sum + span.hours * span.mult, 0) / 8;
    const base = toNum(suppressRateFor("heifeng")!.stonePerHour);
    expectRel(offline, base * 8 * effective, 1e-9, "OT-6c 离线灵石闭式");
  });

  it("OT-6d 正常档：无门槛落在窗口内时，灵石 = 基础速率 × 时长 × 段末档（逐位不变）", () => {
    fresh();
    seedSuppressed("heifeng", T0 - 30 * H, 5); // 守土 30h：繁盛，窗口内无门槛
    vi.setSystemTime(T0 + 8 * H);
    const out = settleSuppressedRegions(8 * 3600, NO_DROPS)!;
    const base = toNum(suppressRateFor("heifeng")!.stonePerHour);
    expect(spansOf(30, 0, 8, 5).length, "前提：旧口径只有一段").toBe(1);
    expectRel(toNum(out.stone), base * 8 * 1.1, 1e-9, "OT-6d 繁盛档灵石");
  });
});

// =====================================================================================
// OT-7 · TL-6a：镇守道韵的复合时间线
// =====================================================================================

interface TimelineCell {
  entries: { id: string; since: number }[];
  dtSec: number;
  lowSec: number;
  lowRate: number;
  richRate: number;
}

/** 产品在 [startMs, endMs] 上该发的道韵（按复聚 deadline ∪ 充盈跨线点分段） */
function expectedDaoExp(cell: TimelineCell, startMs: number): number {
  const start = startMs;
  const endMs = start + cell.dtSec * 1000;
  const endOf = new Map<string, number>();
  for (const entry of cell.entries) {
    const deadline = regionReviveAt(entry.id);
    endOf.set(entry.id, Math.min(endMs, deadline ?? endMs));
  }
  const marks = [...new Set(endOf.values())]
    .filter((at) => at > start && at < endMs)
    .sort((a, b) => a - b);
  const richFromMs = start + Math.min(Math.max(0, cell.lowSec), cell.dtSec) * 1000;
  const points = [...marks];
  if (richFromMs > start && richFromMs < endMs) points.push(richFromMs);
  points.push(endMs);
  points.sort((a, b) => a - b);
  let exp = 0;
  let cursor = start;
  for (const at of points) {
    if (at <= cursor) continue;
    const hours = (at - cursor) / (HOUR * 1000);
    let count = 0;
    for (const end of endOf.values()) if (end > cursor) count += 1;
    const rate = cursor < richFromMs ? cell.lowRate : cell.richRate;
    exp += rate * suppressionExpRate(count) * hours;
    cursor = at;
  }
  return exp;
}

function runTimeline(cell: TimelineCell): { exp: number; stone: number; revived: string[] } {
  fresh();
  const player = usePlayerStore();
  player.major = MAX_MAJOR;
  player.sub = SUB_LEVELS - 1;
  useResourcesStore().qi = 0;
  seedSuppressedList(cell.entries);
  vi.setSystemTime(T0 + cell.dtSec * 1000);
  const out = settleSuppressedRegions(cell.dtSec, NO_DROPS, {
    lowSec: cell.lowSec,
    lowRate: cell.lowRate,
    richRate: cell.richRate,
  });
  expect(out, "前提：有镇压时整段结算不为 null").not.toBeNull();
  return { exp: toNum(out!.expGain), stone: toNum(out!.stone), revived: out!.revived };
}

describe("不变量 OT-7：TL-6a 镇守道韵 = 各段 rate × suppressionExpRate(在镇区数) × 小时", () => {
  it("OT-7a 复聚 deadline × 充盈跨线 × 低水位秒数的全网格闭式", () => {
    const entriesPool = [
      [{ id: "heifeng", since: T0 - 1 * H }],
      [
        { id: "heifeng", since: T0 - 1 * H },
        { id: "qingyun", since: T0 - 2 * H },
      ],
      [
        { id: "heifeng", since: T0 - 1 * H },
        { id: "qingyun", since: T0 - 2 * H },
        { id: "guzhanchang", since: T0 - 3 * H },
        { id: "moyuan", since: T0 - 4 * H },
        { id: "wudaoya", since: T0 - 5 * H },
      ],
    ];
    const dtPool = [1, 4, 8];
    const lowFracs = [0, 0.25, 0.5, 0.75, 1, 1.5];
    const lowRate = 100;
    const richRate = 115; // 与 QI_RICH_BONUS 同形，但本组只验分段代数
    let checked = 0;
    let crossing = 0;
    const monotoneGroups: number[][] = [];
    for (const entries of entriesPool) {
      for (const dtSec of dtPool) {
        const group: number[] = [];
        for (const frac of lowFracs) {
          const cell: TimelineCell = {
            entries,
            dtSec,
            lowSec: frac * dtSec,
            lowRate,
            richRate,
          };
          // 期望必须在结算前算（结算会把复聚写回状态）
          fresh();
          const player = usePlayerStore();
          player.major = MAX_MAJOR;
          player.sub = SUB_LEVELS - 1;
          useResourcesStore().qi = 0;
          seedSuppressedList(entries);
          const expected = expectedDaoExp(cell, T0);
          const got = runTimeline(cell);
          expectRel(got.exp, expected, 1e-9, `OT-7a dt=${dtSec}h lowFrac=${frac} 道韵`);
          expect(got.stone, "前提：灵石也在发").toBeGreaterThan(0);
          if (0 < cell.lowSec && cell.lowSec < dtSec) crossing += 1;
          group.push(got.exp);
          checked += 1;
        }
        monotoneGroups.push(group);
      }
    }
    expect(checked, "道韵格数下限").toBeGreaterThanOrEqual(50);
    expect(crossing, "跨线格数下限").toBeGreaterThanOrEqual(20);
    // 低水位秒数越多，道韵越少（低档 < 充盈档）——每个 (区组, dt) 一条单调链
    let monotoneChecks = 0;
    for (const group of monotoneGroups) {
      for (let index = 1; index < group.length; index += 1) {
        expect(
          group[index]!,
          "OT-7a：低水位占比上升时道韵不得上升（低档速率更低）",
        ).toBeLessThanOrEqual(group[index - 1]! + 1e-9);
        monotoneChecks += 1;
      }
    }
    expect(monotoneChecks, "单调链检查数下限").toBeGreaterThanOrEqual(15);
  });

  it("OT-7b 任意切分不重不漏：一次整段 = 两次分段之和", () => {
    const lowRate = 100;
    const richRate = 115;
    const entries = [
      { id: "heifeng", since: T0 - 1 * H },
      { id: "qingyun", since: T0 - 2 * H },
    ];
    const dtSec = 8 * 3600;
    const lowSec = 3 * 3600;
    const single = ((): number => {
      fresh();
      seedSuppressedList(entries);
      const player = usePlayerStore();
      player.major = MAX_MAJOR;
      player.sub = SUB_LEVELS - 1;
      useResourcesStore().qi = 0;
      vi.setSystemTime(T0 + dtSec * 1000);
      return toNum(
        settleSuppressedRegions(dtSec, NO_DROPS, { lowSec, lowRate, richRate })!.expGain,
      );
    })();
    const splitAt = 5 * 3600;
    fresh();
    const player = usePlayerStore();
    player.major = MAX_MAJOR;
    player.sub = SUB_LEVELS - 1;
    useResourcesStore().qi = 0;
    seedSuppressedList(entries);
    vi.setSystemTime(T0 + splitAt * 1000);
    const first = settleSuppressedRegions(splitAt, NO_DROPS, {
      lowSec: Math.min(lowSec, splitAt),
      lowRate,
      richRate,
    })!;
    vi.setSystemTime(T0 + dtSec * 1000);
    const second = settleSuppressedRegions(dtSec - splitAt, NO_DROPS, {
      lowSec: Math.max(0, lowSec - splitAt),
      lowRate,
      richRate,
    })!;
    const split = toNum(first.expGain) + toNum(second.expGain);
    expect(single, "前提：一次整段确实发了道韵").toBeGreaterThan(0);
    expectRel(split, single, 1e-9, "OT-7b 分段之和");

    // 无时间线（在线口径）的分段同样可加：两段各用当拍速率
    fresh();
    seedSuppressedList(entries);
    const p = usePlayerStore();
    p.major = MAX_MAJOR;
    p.sub = SUB_LEVELS - 1;
    useResourcesStore().qi = 0;
    vi.setSystemTime(T0 + splitAt * 1000);
    const onlineFirst = settleSuppressedRegions(splitAt, NO_DROPS)!;
    vi.setSystemTime(T0 + dtSec * 1000);
    const onlineSecond = settleSuppressedRegions(dtSec - splitAt, NO_DROPS)!;
    const pOnline = usePlayerStore();
    expectRel(
      toNum(onlineFirst.expGain) + toNum(onlineSecond.expGain),
      toNum(pOnline.exp),
      1e-9,
      "OT-7b 在线口径的两段之和 = exp 账",
    );
  });

  it("OT-7c 在线逐拍 vs 离线整段：末境 3.5h 窗口的道韵相对差 ≤1e-3", () => {
    const seed = (): number => {
      fresh();
      const player = usePlayerStore();
      player.major = MAX_MAJOR;
      player.sub = SUB_LEVELS - 1;
      useResourcesStore().qi = 0;
      seedSuppressed("heifeng", T0 - 1 * H, 5);
      const crossSec = (player.qiCapValue * QI_RICH_THRESHOLD_RATIO) / player.qiRegenPerSec;
      expect(crossSec, "前提：充盈线不贴窗口起点").toBeGreaterThan(0);
      return Math.round(crossSec * 2);
    };
    const seconds = seed();
    // 在线：逐拍取当拍水位（含修炼与灵气更新，与 engine.advance 同序）
    for (let i = 0; i < seconds; i += 1) {
      vi.setSystemTime(T0 + (i + 1) * 1000);
      const player = usePlayerStore();
      const resources = useResourcesStore();
      routeCultGain(mulN(gn(player.cultPerSec), 1));
      resources.setQi(resources.qi + player.qiRegenPerSec, player.qiCapValue);
      settleSuppressedRegions(1, NO_DROPS);
    }
    const online = toNum(usePlayerStore().exp);
    // 离线：同一初态、整段一次
    seed();
    vi.setSystemTime(T0 + seconds * 1000);
    const offline = toNum(settleOffline(T0 + seconds * 1000)!.exp);
    expect(online, "前提：在线确实拿到了镇守道韵").toBeGreaterThan(0);
    expect(
      Math.abs(offline - online) / online,
      `OT-7c 道韵：在线 ${online} vs 离线 ${offline}（旧实现整段按段末水位，会偏高）`,
    ).toBeLessThan(1e-3);
  });
});

// =====================================================================================
// OT-8 · TL-6a：复聚 deadline 落在窗口内
// =====================================================================================

describe("不变量 OT-8：复聚 deadline 落在窗口内时先发收益再复聚、不重复", () => {
  it("OT-8a deadline 截断：段内到点之前仍归玩家，之后不再产出；复聚只发生一次", () => {
    // 两处地界：deadline 分别在窗口第 3h / 6h（since = deadline − 72h）
    const deadlineOf = (hoursFromStart: number): number => T0 + hoursFromStart * H;
    const entries = [
      { id: "heifeng", since: deadlineOf(3) - 72 * H },
      { id: "qingyun", since: deadlineOf(6) - 72 * H },
    ];
    const cell: TimelineCell = {
      entries,
      dtSec: 8 * 3600,
      lowSec: 2 * 3600,
      lowRate: 100,
      richRate: 115,
    };
    fresh();
    const player = usePlayerStore();
    player.major = MAX_MAJOR;
    player.sub = SUB_LEVELS - 1;
    useResourcesStore().qi = 0;
    seedSuppressedList(entries);
    const expected = expectedDaoExp(cell, T0);
    const got = runTimeline(cell);
    expectRel(got.exp, expected, 1e-9, "OT-8a 复聚截断下的道韵");
    expect(got.exp, "段内到点之前的收益不得被一句「回来已够钟」抹掉").toBeGreaterThan(0);
    expect(got.revived.sort(), "两处 deadline 都在窗口内，应都归来").toEqual([
      "heifeng",
      "qingyun",
    ]);
    expect(usePlayerStore().suppressedRegions.slice().sort(), "复聚后镇压应松开").toEqual([]);
    // 复聚只发生一次：再结算零时长不再报同一批归来
    const again = settleSuppressedRegions(0, NO_DROPS);
    expect(again?.revived ?? [], "已复聚的地界不得重复报归来").toEqual([]);

    // 不重复：在第一个 deadline 之前切开，两次之和 = 一次整段
    const lowRate = 100;
    const richRate = 115;
    const single = got.exp;
    const splitAt = 2 * 3600;
    fresh();
    const p2 = usePlayerStore();
    p2.major = MAX_MAJOR;
    p2.sub = SUB_LEVELS - 1;
    useResourcesStore().qi = 0;
    seedSuppressedList(entries);
    vi.setSystemTime(T0 + splitAt * 1000);
    const first = settleSuppressedRegions(splitAt, NO_DROPS, {
      lowSec: Math.min(cell.lowSec, splitAt),
      lowRate,
      richRate,
    })!;
    vi.setSystemTime(T0 + 8 * H);
    const second = settleSuppressedRegions(8 * 3600 - splitAt, NO_DROPS, {
      lowSec: Math.max(0, cell.lowSec - splitAt),
      lowRate,
      richRate,
    })!;
    expectRel(
      toNum(first.expGain) + toNum(second.expGain),
      single,
      1e-9,
      "OT-8a 跨 deadline 的分段",
    );
  });

  it("OT-8b deadline 恰在窗口末端：半开区间 —— 整段仍归玩家、复聚不发生", () => {
    const since = T0 + 8 * H - 72 * H; // deadline = T0+8h
    fresh();
    const player = usePlayerStore();
    player.major = MAX_MAJOR;
    player.sub = SUB_LEVELS - 1;
    useResourcesStore().qi = 0;
    seedSuppressed("heifeng", since, 5);
    expect(regionReviveAt("heifeng"), "前提：deadline 恰在窗口末端").toBe(T0 + 8 * H);
    vi.setSystemTime(T0 + 8 * H);
    const out = settleSuppressedRegions(8 * 3600, NO_DROPS, {
      lowSec: 0,
      lowRate: 100,
      richRate: 115,
    })!;
    expect(out.revived, "deadline 恰在 now 时不算「超过 72h」，不归还不重复").toEqual([]);
    expect(player.suppressedRegions, "仍镇压").toContain("heifeng");
    // 满 8h × 0.08（单区）的充盈档道韵
    expectRel(toNum(out.expGain), 115 * 0.08 * 8, 1e-9, "OT-8b 末端 deadline 的整段道韵");
  });
});

// =====================================================================================
// OT-9 · TL-6b：历练修为两截与各层上限
// =====================================================================================

describe("不变量 OT-9：TL-6b 历练修为的两截、每胜线性与层上限", () => {
  it("OT-9a 每胜线性 / 两截闭合 / 每截用自己的层上限", () => {
    fresh();
    const rates = readRates(3, 0, 0);
    const player = usePlayerStore();
    const mods = player.finalStats.mods;
    const coef =
      EXPLORE_MODES.normal.rewardMult *
      (1 + modOf(mods, "expGain")) *
      (1 + Math.min(1, Math.max(0, modOf(mods, "doubleDropRate"))));
    const battleExp = (wins: number, rate: number): number =>
      toNum(
        expFromSecs(
          rates.expReq,
          BATTLE_EXP_SECS * wins * coef,
          rate,
          INSTANT_EXP_LAYER_CAP * wins,
        ),
      );
    const winsPool = [0.25, 1, 3, 7, 100, 1234.5];
    const ratePool = [rates.low, rates.rich, 1e9, 1.15e9];
    let linearity = 0;
    let capped = 0;
    for (const wins of winsPool) {
      for (const rate of ratePool) {
        const perWin = battleExp(1, rate);
        expectRel(
          battleExp(wins, rate),
          wins * perWin,
          1e-12,
          `OT-9a w=${wins} rate=${rate} 每胜线性`,
        );
        const cap = toNum(rates.expReq) * INSTANT_EXP_LAYER_CAP * wins;
        expect(battleExp(wins, rate), "OT-9a 层上限随胜场线性放大").toBeLessThanOrEqual(
          cap * (1 + 1e-12) + 1e-9,
        );
        if (battleExp(wins, rate) < cap * (1 - 1e-9)) capped += 1;
        linearity += 1;
      }
    }
    expect(linearity, "每胜线性格数下限").toBeGreaterThanOrEqual(24);
    expect(capped, "未触顶格数下限（触顶格由上限断言覆盖）").toBeGreaterThanOrEqual(10);

    // 两截：时间和 = 满档上界；不触顶时与时间加权同值
    const wins = 11;
    const crossSec = 69.385;
    const simSec = 324;
    const lowWins = wins * (crossSec / simSec);
    expect(lowWins + (wins - lowWins), "两截胜场之和不得丢场").toBe(wins);
    const split = battleExp(lowWins, rates.low) + battleExp(wins - lowWins, rates.rich);
    const allRich = battleExp(wins, rates.rich);
    expect(split, "两截之和不得超过整段按充盈档的上界").toBeLessThanOrEqual(allRich + 1e-9);
    expect(split, "两截之和不得超过总层上限").toBeLessThanOrEqual(
      toNum(rates.expReq) * INSTANT_EXP_LAYER_CAP * wins + 1e-9,
    );
    // 本格不触顶：等于「时间加权 × 每胜基础修为」
    const basePerWin = (rate: number): number => rate * BATTLE_EXP_SECS * coef;
    expectRel(
      split,
      lowWins * basePerWin(rates.low) + (wins - lowWins) * basePerWin(rates.rich),
      1e-9,
      "OT-9a 两截时间加权",
    );
    // f = 0 / 1 的端点回到单段
    expect(battleExp(wins, rates.rich)).toBe(allRich);
    expect(battleExp(0, rates.low) + battleExp(wins, rates.rich), "空截不产修为").toBe(allRich);
  });

  it("OT-9b 离散在线（每 12s 一胜）与连续时间线的差 ≤ 一胜的修为", () => {
    fresh();
    const rates = readRates(3, 0, 0);
    const player = usePlayerStore();
    const mods = player.finalStats.mods;
    const coef =
      EXPLORE_MODES.normal.rewardMult *
      (1 + modOf(mods, "expGain")) *
      (1 + Math.min(1, Math.max(0, modOf(mods, "doubleDropRate"))));
    const battleExp = (wins: number, rate: number): number =>
      toNum(
        expFromSecs(
          rates.expReq,
          BATTLE_EXP_SECS * wins * coef,
          rate,
          INSTANT_EXP_LAYER_CAP * wins,
        ),
      );
    // 一胜最多值多少：两档里较大的那个（每胜 = min(速率×12s×系数, 层上限)）
    const perWinMax = Math.max(battleExp(1, rates.low), battleExp(1, rates.rich));
    let cells = 0;
    let withBoundary = 0;
    for (const wins of [5, 11, 40, 400]) {
      for (const crossSec of [6, 12, 60, 300.5]) {
        const simSec = 324;
        const continuousLow = wins * (crossSec / simSec);
        const continuous =
          battleExp(continuousLow, rates.low) + battleExp(wins - continuousLow, rates.rich);
        // 离散口径：wins 场在窗口内均匀分布 → 交叉点前的胜场 = floor(cross / (simSec/wins))
        const discreteLow = Math.min(wins, Math.floor((crossSec * wins) / simSec));
        const discrete =
          battleExp(discreteLow, rates.low) + battleExp(wins - discreteLow, rates.rich);
        expect(
          Math.abs(discrete - continuous),
          `OT-9b wins=${wins} cross=${crossSec}s：离散 ${discrete} vs 连续 ${continuous} 超过一胜`,
        ).toBeLessThanOrEqual(perWinMax * 1.000_001 + 1e-9);
        if (discreteLow > 0 && discreteLow < wins) withBoundary += 1;
        cells += 1;
      }
    }
    expect(cells, "离散对照格数下限").toBe(16);
    expect(withBoundary, "跨线格数下限").toBeGreaterThanOrEqual(8);
  });

  it("OT-9c 产品路径差量法：qi=0 起步与开局满档，相减只剩普通战的时间线", () => {
    const DT = 360; // 6 分钟：> OFFLINE_MIN_SECONDS，跨线点落在历练窗口内
    const SIM_SEC = DT * 0.9; // 挂机折扣后的实际历练窗口
    const run = (qiStart: number): { wins: number; boss: number; sessionExp: number } => {
      fresh();
      const game = useGameStore();
      const player = usePlayerStore();
      const adventure = useAdventureStore();
      const now = T0;
      vi.setSystemTime(now);
      game.markStarted();
      game.lastActiveAt = now - DT * 1000;
      game.totalPlaySec = 3_600;
      player.major = 3;
      player.sub = 0;
      useResourcesStore().setQi(qiStart, player.qiCapValue);
      adventure.setSession({
        regionId: "qingyun",
        mode: "normal",
        startedAt: game.lastActiveAt,
        endsAt: game.lastActiveAt + 999 * H,
        nextBattleAt: game.lastActiveAt + EXPLORE_BATTLE_INTERVAL * 1000,
        wins: 0,
        losses: 0,
        events: 0,
        stoneGain: gn(0),
        expGain: gn(0),
        itemGain: 0,
        wudaoGain: 0,
        dustGain: 0,
      });
      vi.setSystemTime(now);
      const summary = settleOffline(now)!;
      return {
        wins: summary.wins,
        boss: summary.bossBattles,
        sessionExp: toNum(adventure.session?.expGain ?? gn(0)),
      };
    };
    const zero = run(0);
    const rich = run(1e9); // 开局已满 → 整段充盈档
    expect(zero.wins, "前提：这一小段确实打赢了几场").toBeGreaterThan(0);
    expect(zero.wins, "前提：两次结算的普通战胜场相同").toBe(rich.wins);
    expect(zero.boss, "前提：首领战也一致").toBe(rich.boss);

    fresh();
    // 与 run() 同一只天时：修速/回速都随 totalPlaySec 变
    useGameStore().totalPlaySec = 3_600;
    const rates = readRates(3, 0, 0);
    const mods = usePlayerStore().finalStats.mods;
    const coef =
      EXPLORE_MODES.normal.rewardMult *
      (1 + modOf(mods, "expGain")) *
      (1 + Math.min(1, Math.max(0, modOf(mods, "doubleDropRate"))));
    const battleExp = (wins: number, rate: number): number =>
      toNum(
        expFromSecs(
          rates.expReq,
          BATTLE_EXP_SECS * wins * coef,
          rate,
          INSTANT_EXP_LAYER_CAP * wins,
        ),
      );
    const crossSec = rates.richAt / rates.regen;
    expect(crossSec, "前提：充盈线落在历练窗口内且不贴边").toBeGreaterThan(SIM_SEC * 0.2);
    expect(crossSec, "前提：充盈线落在历练窗口内且不贴边").toBeLessThan(SIM_SEC * 0.8);
    const allRich = battleExp(zero.wins, rates.rich);
    const lowWins = zero.wins * (crossSec / SIM_SEC);
    const expected = battleExp(lowWins, rates.low) + battleExp(zero.wins - lowWins, rates.rich);
    const derived = zero.sessionExp - rich.sessionExp + allRich;
    expect(
      Math.abs(derived - expected) / expected,
      `OT-9c 历练修为：时间线期望 ${expected}，产品差量 ${derived}`,
    ).toBeLessThan(1e-6);
    expect(
      (allRich - expected) / allRich,
      "OT-9c 样例必须让旧口径（整段段末）明显偏高，判据才有判别力",
    ).toBeGreaterThan(0.005);
  });
});

// =====================================================================================
// OT-10 · TL-6c：任期装备运气按 24h 切段
// =====================================================================================

describe("不变量 OT-10：TL-6c suppressionTenureSpans 按整日边界切段、逐段取 luck", () => {
  it("OT-10a 覆盖 / 不重叠 / luck 单调且封顶 / 边界只来自 since+k×24h", () => {
    // 封顶值从产品口径取：镇守满 8 天后 suppressionEquipmentLuck 恒为 0.8
    const luckCap = suppressionEquipmentLuck(0, 8 * 24 * H);
    const sinceHours = [0, 0.5, 6, 12, 23.9, 24, 24.1, 47.5, 288];
    const startHours = [0, 1, 5];
    const lengths = [0.5, 4, 6, 8, 12, 24, 48];
    let cells = 0;
    let multiSpan = 0;
    let cappedSpans = 0;
    for (const since of sinceHours) {
      for (const start of startHours) {
        for (const length of lengths) {
          const sinceMs = T0 - since * H;
          const startMs = T0 + start * H;
          const endMs = startMs + length * H;
          const spans = suppressionTenureSpans(sinceMs, startMs, endMs);
          const where = `since=${since}h start=${start}h len=${length}h`;
          if (!(length > 0)) {
            expect(spans, `${where}：零长度窗口应无段`).toEqual([]);
            continue;
          }
          const hours = spans.reduce((sum, span) => sum + span.hours, 0);
          expectRel(hours, length, 1e-12, `${where} 分段时长之和`);
          let cursor = startMs;
          for (let index = 0; index < spans.length; index += 1) {
            const span = spans[index]!;
            expect(span.hours, `${where}：第 ${index} 段时长 >0`).toBeGreaterThan(0);
            expect(span.luck, `${where}：第 ${index} 段 luck 必须等于该段起点的任期档`).toBe(
              suppressionEquipmentLuck(sinceMs, cursor),
            );
            expect(span.luck, `${where}：luck 封顶`).toBeLessThanOrEqual(luckCap + 1e-12);
            if (index > 0) {
              expect(span.luck, `${where}：任期 luck 只能升不能降`).toBeGreaterThanOrEqual(
                spans[index - 1]!.luck - 1e-12,
              );
            }
            if (Math.abs(span.luck - luckCap) < 1e-12) cappedSpans += 1;
            cursor += span.hours * H;
          }
          expectRel((endMs - cursor) / H, 0, 1e-12, `${where} 段尾落在窗口末端`);
          if (spans.length > 1) multiSpan += 1;
          cells += 1;
        }
      }
    }
    expect(cells, "任期格数下限").toBeGreaterThanOrEqual(150);
    expect(multiSpan, "跨日格数下限").toBeGreaterThanOrEqual(40);
    expect(cappedSpans, "封顶格数下限").toBeGreaterThan(0);

    // 边界只来自 since + k×24h：窗口 [since+23h, since+25h] 在整日边界处切成 1h + 1h
    const sinceMs = T0 - 100 * H;
    const spans = suppressionTenureSpans(sinceMs, sinceMs + 23 * H, sinceMs + 25 * H);
    expect(spans.length, "恰在整日边界切成两段").toBe(2);
    expect(spans[0]!.hours, "第一段 1h").toBe(1);
    expect(spans[1]!.hours, "第二段 1h").toBe(1);
    expect(spans[0]!.luck, "第一段仍属第 0 天：+0").toBe(0);
    expect(spans[1]!.luck, "第二段从第 1 天起：+0.1").toBe(0.1);
  });

  it("OT-10b 件数闭式：跨日窗口 4 件、不跨日仍 3 件（定值随机源）", () => {
    const countOf = (spans: { hours: number; luck: number }[]): number =>
      spans.reduce((sum, span) => {
        const exact = 0.4 * span.hours;
        const whole = Math.floor(exact);
        return sum + whole + (exact - whole > 0.5 ? 1 : 0);
      }, 0);
    const crossSpans = suppressionTenureSpans(T0 - 20 * H, T0, T0 + 8 * H);
    const noCrossSpans = suppressionTenureSpans(T0 - 4 * H, T0, T0 + 8 * H);
    expect(crossSpans.length, "前提：8h 窗口在正中间跨过第 1 个整日").toBe(2);
    expect(noCrossSpans.length, "前提：不跨日窗口只有一段").toBe(1);
    expect(countOf(crossSpans), "跨日两段各 2 件").toBe(4);
    expect(countOf(noCrossSpans), "不跨日整段 3 件（旧口径逐位不变）").toBe(3);

    // 产品路径：同一组窗口的装备件数
    const equipCount = (sinceMs: number): number => {
      fresh();
      seedSuppressed("heifeng", sinceMs, 5);
      vi.setSystemTime(T0 + 8 * H);
      const out = settleSuppressedRegions(8 * 3600, HALF)!;
      return out.equipment.length;
    };
    expect(equipCount(T0 - 20 * H), "OT-10b 跨日窗口 4 件").toBe(4);
    expect(equipCount(T0 - 4 * H), "OT-10b 不跨日窗口 3 件").toBe(3);
    // 件数与「各段期望件数之和」同源
    expect(countOf(suppressionTenureSpans(T0 - 20 * H, T0, T0 + 8 * H))).toBe(4);
  });

  it("OT-10c 坏起点与零长窗口：since=NaN → 单段 luck 0；end≤start → 空", () => {
    const nanSpans = suppressionTenureSpans(Number.NaN, T0, T0 + 6 * H);
    expect(nanSpans.length, "坏起点不切段").toBe(1);
    expect(nanSpans[0]!.hours, "坏起点按整段小时数").toBe(6);
    expect(nanSpans[0]!.luck, "坏起点 luck 记 0，不造 NaN").toBe(0);
    expect(suppressionTenureSpans(T0 - 24 * H, T0, T0), "零长窗口").toEqual([]);
    expect(suppressionTenureSpans(T0 - 24 * H, T0 + H, T0), "反向窗口").toEqual([]);
    expect(
      suppressionTenureSpans(Number.POSITIVE_INFINITY, T0, T0 + 6 * H),
      "非有限起点同样按 luck 0 兜底",
    ).toEqual([{ hours: 6, luck: 0 }]);
  });
});

// =====================================================================================
// OT-11 · 早退分支：正常档逐位不变
// =====================================================================================

describe("不变量 OT-11：无跨线 / 无跨档 / 不跨日时，读数与单段旧口径逐位相同", () => {
  it("OT-11a 修炼不跨线：离线修为 = 低档速率 × 整段", () => {
    fresh();
    const probe = readRates(3, 0, 0);
    const qi0 = 0.2 * probe.richAt;
    const seconds = 30; // 跨线时刻约 55s > 30s，整段低档
    fresh();
    seedPlayer({ major: 3, sub: 0, qi: qi0 });
    const rates = readRates(3, 0, qi0);
    expect((rates.richAt - qi0) / rates.regen, "前提：跨线时刻落在窗口之外").toBeGreaterThan(
      seconds,
    );
    const got = offlineExp(seconds);
    expect(got, "OT-11a 不跨线时修为逐位等于单段").toBe(rates.low * seconds);
  });

  it("OT-11b 镇压不带时间线：道韵/灵石/物产/件数都走单段旧口径", () => {
    fresh();
    const player = usePlayerStore();
    player.major = 3;
    player.sub = 0;
    useResourcesStore().qi = 0;
    seedSuppressed("heifeng", T0 - 30 * H, 5); // 单段繁盛
    const cultRate = player.cultPerSec;
    vi.setSystemTime(T0 + 1 * H);
    const out = settleSuppressedRegions(3600, NO_DROPS)!;
    // 道韵 = 修速 × 0.08（单区） × 1h
    // 单区道韵速率 = suppressionExpRate(1)（产品口径，不另抄常数）
    expectRel(toNum(out.expGain), cultRate * suppressionExpRate(1), 1e-12, "OT-11b 道韵");
    // 灵石 = 基础速率 × 1h × 繁盛 1.1
    const base = toNum(suppressRateFor("heifeng")!.stonePerHour);
    expectRel(toNum(out.stone), base * 1.1, 1e-12, "OT-11b 灵石");
    // 物产 = floor(perHour × 1h × 1.1)
    const def = suppressYield("heifeng")!;
    expect(
      out.resources.reduce((sum, row) => sum + row.amount, 0),
      "OT-11b 物产",
    ).toBe(Math.floor(def.perHour * 1.1 + 1e-9));
    // 任期单段：no-drops 下 0 件；件数闭式与旧口径一致
    expect(out.equipment.length, "OT-11b 无掉落").toBe(0);
    expect(suppressionTenureSpans(T0 - 30 * H, T0, T0 + H).length, "OT-11b 单段").toBe(1);
  });

  it("OT-11c 不跨日：任期单段且 luck = 段末档（旧口径逐位）", () => {
    let checked = 0;
    for (const sinceHours of [0.5, 4, 12]) {
      const sinceMs = T0 - sinceHours * H;
      const spans = suppressionTenureSpans(sinceMs, T0, T0 + 6 * H);
      expect(spans.length, `since=${sinceHours}h 6h 窗口不应跨日`).toBe(1);
      expect(spans[0]!.hours).toBe(6);
      expect(spans[0]!.luck).toBe(suppressionEquipmentLuck(sinceMs, T0));
      expect(spans[0]!.luck).toBe(suppressionEquipmentLuck(sinceMs, T0 + 6 * H));
      checked += 1;
    }
    expect(checked, "不跨日格数").toBe(3);
  });
});
