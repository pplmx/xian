/**
 * TL-6a · 离线镇守道韵按「灵气充盈」时间线结算（种子化属性）
 *
 * ## 历史缺陷（commit `2214edfb` 修复，第三十一组搜出）
 *
 * 离线整段是在灵气入账**之后**才走镇压道韵的，旧实现那一次调用里的
 * `player.cultPerSec` 读到的是段末水位 —— 段内若跨过充盈线（50% 标称容量），
 * 整段都按 +15% 的段末速率发。末境 12,625s 窗口实测：在线 18,051,904,639,148.6
 * vs 离线 19,255,263,270,472.4（+6.67%）。
 *
 * 修法：`settleSuppressedRegions` 收一个 `SuppressCultTimeline`，先按复聚
 * deadline 切、再按灵气跨线点切；在线逐拍不传时间线，仍直接读当拍速率。
 *
 * ## 属性
 *
 * ```text
 * 末境（修炼修为走大道熔真、不进 exp，故 exp 增量只剩镇守道韵）+ 一处镇压，
 * 同一段时长：`settleOffline` 的 exp 增量 = 在线逐拍（1 秒一拍，逐拍取当拍水位）
 * 的 exp 增量，相对误差 ≤ 5e-3。旧实现整段按段末水位，偏高约 8%~13%。
 * ```
 *
 * ## 输入空间
 *
 * ```text
 * 聚灵阵      0..12 级（`array` 每级抬高灵气标称容量 → 跨线秒数随等级增长）
 * n           从缺席起点到灵气跨过 50% 线的秒数，20..min(120, floor(跨线基准)-1)
 * postFactor  跨线后时长 = n × postFactor，1.5..3（充盈段占窗口 1/3 以上）
 * 随机种子    由属性名派生（`assertProperty`），失败可单文件复现
 * ```
 *
 * 与 B84 用同一个「跨线前整秒数」参数化：任意比例的起手水位会让
 * `setQi(qi0 + regen × secToRich)` 的浮点回舍有一半概率落在充盈线下方 1 ulp，
 * 整段读到低档（B84 的 1 ulp 残余；并行修复见 property-tests 第四十六批，
 * 回归在 `src/core/fuzz/productionChunkingFuzz.spec.ts`；不在本属性的覆盖声明里）。
 *
 * ## 运行
 *
 * `bun run test -- src/core/property/suppressCultTimelineResidual.spec.ts`
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { MAX_MAJOR } from "@/data/realms";
import { QI_RICH_THRESHOLD_RATIO, SUB_LEVELS } from "@/data/constants";
import { RandomService } from "@/utils/random";
import { gn, mulN, toNum } from "@/utils/gnum";
import { assertProperty, float, int, shrinkNumbers } from "@/test/propertyHarness";
import { settleOffline } from "../offline";
import { resetSuppressYieldCarry, settleSuppressedRegions } from "../suppress";
import { routeCultGain } from "@/stores/apexCultivation";
import { useAdventureStore } from "@/stores/adventure";
import { useDongfuStore } from "@/stores/dongfu";
import { useGameStore } from "@/stores/game";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";

const T0 = 1_700_000_000_000;
const H = 3600_000;
const PLAY_SEC = 3600;
/** 常 false 的随机源：装备掉落不进本账（本属性只量道韵这条线性时间线） */
const NO_DROPS = new RandomService(() => 0.999_999);

interface Input {
  arrayLevel: number;
  nRaw: number;
  postFactor: number;
}

/** 造一处「已靖且镇压中」的地界（守土 1h：兴衰与复聚都在窗外） */
function seedSuppressed(regionId: string): void {
  const sinceMs = T0 - H;
  const player = usePlayerStore();
  const adventure = useAdventureStore();
  player.suppressedRegions = [regionId];
  player.suppressQualified = [regionId];
  player.suppressedSince = { [regionId]: sinceMs } as typeof player.suppressedSince;
  player.regionStats = {
    [regionId]: {
      totalFights: 5,
      avgRounds: 2,
      avgDamageTakenPct: 0.02,
      consecutiveWins: 5,
      lastUpdateAt: sinceMs,
    },
  } as typeof player.regionStats;
  adventure.cleared = [regionId];
  adventure.unlocked = [regionId];
  adventure.clearedAt = { [regionId]: sinceMs } as typeof adventure.clearedAt;
}

/** 末境的一处镇压 + 「离充盈线还有 n 秒」的水位 */
function seed(arrayLevel: number, n: number): void {
  resetPinia();
  resetSuppressYieldCarry();
  vi.setSystemTime(T0);
  const game = useGameStore();
  game.markStarted();
  game.totalPlaySec = PLAY_SEC;
  game.lastActiveAt = T0;
  const player = usePlayerStore();
  /*
   * 末境（`sub` 满）让修炼修为走大道熔真、不进 exp，exp 增量只剩镇守道韵。
   * 聚灵阵只抬高标称容量，用来扫不同的跨线秒数（不另写 qiCap 公式）。
   */
  player.major = MAX_MAJOR;
  player.sub = SUB_LEVELS - 1;
  useDongfuStore().setLevel("array", Math.max(0, Math.min(12, arrayLevel)));
  const qiCap = player.qiCapValue;
  const richAt = qiCap * QI_RICH_THRESHOLD_RATIO;
  useResourcesStore().setQi(richAt - player.qiRegenPerSec * n, qiCap);
  seedSuppressed("heifeng");
}

/** 跨线基准：从 0 水位回复到充盈线要多少秒 */
function crossBaseOf(arrayLevel: number): number {
  resetPinia();
  const player = usePlayerStore();
  player.major = MAX_MAJOR;
  player.sub = SUB_LEVELS - 1;
  useDongfuStore().setLevel("array", Math.max(0, Math.min(12, arrayLevel)));
  return (player.qiCapValue * QI_RICH_THRESHOLD_RATIO) / player.qiRegenPerSec;
}

/** 在线逐拍：镜像 `engine.advance` 的修为 / 灵气 / 镇压三行（1 秒一拍） */
function onlineGain(seconds: number): { exp: number; qi: number } {
  const player = usePlayerStore();
  const res = useResourcesStore();
  const before = toNum(player.exp);
  for (let i = 0; i < seconds; i += 1) {
    routeCultGain(mulN(gn(player.cultPerSec), 1));
    res.setQi(res.qi + player.qiRegenPerSec, player.qiCapValue);
    settleSuppressedRegions(1, NO_DROPS);
  }
  return { exp: toNum(player.exp) - before, qi: res.qi };
}

function relClose(a: number, b: number): number {
  return Math.abs(a - b) / Math.max(1, Math.abs(a), Math.abs(b));
}

beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("TL-6a · 离线镇守道韵按灵气充盈时间线结算", () => {
  it("末境一处镇压：离线道韵 = 在线逐拍（旧实现整段按段末水位，偏高）", () => {
    expect(() =>
      assertProperty<Input>({
        name: "TL-6a 离线镇守道韵按灵气时间线结算",
        runs: 10,
        gen: (rng) => ({
          arrayLevel: int(rng, 0, 12),
          nRaw: int(rng, 20, 120),
          postFactor: float(rng, 1.5, 3),
        }),
        check: (input) => {
          const arrayLevel = Math.floor(Math.max(0, Math.min(12, input.arrayLevel)));
          const nRaw = Math.floor(input.nRaw);
          const postFactor = input.postFactor;
          const crossBase = crossBaseOf(arrayLevel);
          const maxN = Math.max(20, Math.floor(crossBase) - 1);
          const n = Math.min(maxN, Math.max(20, nRaw));
          if (n >= crossBase) return `夹具没造出段内跨线：n=${n} 跨线基准=${crossBase}`;
          const seconds = n + Math.max(10, Math.round(n * postFactor));

          seed(arrayLevel, n);
          const online = onlineGain(seconds);

          seed(arrayLevel, n);
          vi.setSystemTime(T0 + seconds * 1000);
          const summary = settleOffline(T0 + seconds * 1000);
          if (!summary) return `离府 ${seconds}s 却返回 null —— 夹具没造出有效档`;
          const off = toNum(summary.exp);

          if (!(online.exp > 0)) return `在线道韵为 0 —— 判据空转`;
          if (relClose(online.exp, off) > 5e-3) {
            return (
              `离线道韵 ${off} ≠ 在线逐拍 ${online.exp}（相对差 ` +
              `${relClose(online.exp, off).toExponential(2)}）—— 整段仍按段末水位结算`
            );
          }
          return null;
        },
        /* 收缩候选必须仍落在生成器的定义域里（见 B84 spec 的同段说明） */
        shrink: (input, stillFails) =>
          shrinkNumbers(
            input,
            ["arrayLevel", "nRaw", "postFactor"],
            (candidate) =>
              Number.isInteger(candidate.arrayLevel) &&
              candidate.arrayLevel >= 0 &&
              candidate.arrayLevel <= 12 &&
              Number.isInteger(candidate.nRaw) &&
              candidate.nRaw >= 20 &&
              candidate.nRaw <= 120 &&
              Number.isFinite(candidate.postFactor) &&
              candidate.postFactor >= 1.5 &&
              candidate.postFactor <= 3 &&
              stillFails(candidate),
          ),
      }),
    ).not.toThrow();
  });
});
