/**
 * B85 · 离线镇压按「兴衰档位」时间线积分（种子化属性）
 *
 * ## 历史缺陷（commit `cf448c45` 修复，第三十一组搜出）
 *
 * 区域兴衰三档（混乱 ×1.0 / 稳定 ×1.05 / 繁盛 ×1.1）按**守土时长**在 6h / 24h
 * 进位。在线逐拍取当拍档位；旧离线整段只拿「归来时刻」那一档乘整段 —— 8h 的段
 * 若在第 6 小时跨进稳定，旧实现从第 1 秒起就按稳定档发，比在线多约 3.24 灵石。
 * 修法：`prosperitySpans` 按档位表自己的 `at.hours` 把窗口切开，逐段取段内档位，
 * 合成一个有效倍率（时间 × 倍率是线性的）。
 *
 * ## 属性（拆法不变）
 *
 * ```text
 * 同一段总时长、同一份镇压状态，一次整段结算与「在跨档前一秒切一刀再结」的灵石
 * 合计相对差 ≤ 5e-5。差的只有跨档那一秒（整段把它记进新档，切分把它留给旧档），
 * 其余部分必须逐位对得上 —— 旧实现整段用段末档，差 1%~4%，当场红。
 * ```
 *
 * 为什么切在「跨档前一秒」而不是正好跨档：`settleSuppressedRegions` 的接口只有
 * 「窗口终点那一刻」的钟，窗口正好结束在门槛上时它会按新档算整窗（这是它作为
 * 大 dt 结算器的既有口径）。切在门槛前一秒让两段的窗口内部至多含一秒歧义，
 * 而整段结算的时间线积分没有歧义 —— 于是「一次结」与「切一刀结」才可比。
 *
 * ## 输入空间
 *
 * ```text
 * 地界      44 处里随机一处（灵石基准随层级指数放大，不手抄 id/速率）
 * 总时长    2h..8h（跨过 6h 稳定门槛要留出前后两段）
 * 切点      总时长的 20%..80% 处，且让「切点 + 1 秒」正好是守土满 6h 的时刻
 * 胜场      5（< 30，不走计数档；只让守土时长那一路决定档位）
 * 随机种子  由属性名派生（`assertProperty`），失败可单文件复现
 * ```
 *
 * 旧实现红点：整段按归来时刻的稳定档，切分第一段按混乱档 —— 灵石差 ≈ 5% × 第一段。
 *
 * ## 运行
 *
 * `bun run test -- src/core/property/offlineProsperityCrossResidual.spec.ts`
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { REGIONS } from "@/data/regions";
import { RandomService } from "@/utils/random";
import { toNum } from "@/utils/gnum";
import { assertProperty, float, int, shrinkNumbers } from "@/test/propertyHarness";
import { resetSuppressYieldCarry, settleSuppressedRegions } from "../suppress";
import { STABLE_HOURS } from "../worldMemory";
import { useAdventureStore } from "@/stores/adventure";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";

const T0 = 1_700_000_000_000;
const H = 3600_000;
const STABLE_MS = STABLE_HOURS * H;
/** 常 false 的随机源：装备掉落不进本账（本属性只量灵石这条线性时间线） */
const NO_DROPS = new RandomService(() => 0.999_999);

interface Input {
  regionIndex: number;
  durSec: number;
  splitFrac: number;
}

/** 造一处「已靖且镇压中」的地界；胜场 5 只走守土时长那一路 */
function seedSuppressed(regionId: string, sinceMs: number): void {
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

function fresh(regionId: string, sinceMs: number): void {
  resetPinia();
  resetSuppressYieldCarry();
  vi.setSystemTime(T0);
  seedSuppressed(regionId, sinceMs);
}

/** 一次整段结算：窗口 [T0, T0 + durSec] */
function settleWhole(regionId: string, sinceMs: number, durSec: number): number {
  fresh(regionId, sinceMs);
  vi.setSystemTime(T0 + durSec * 1000);
  const out = settleSuppressedRegions(durSec, NO_DROPS);
  if (!out) throw new Error("整段结算返回 null —— 夹具没造出镇压中状态");
  return toNum(useResourcesStore().spiritStone);
}

/** 在 cutSec 处切一刀：两段共享同一份初态与同一个钟的推进 */
function settleSplit(regionId: string, sinceMs: number, durSec: number, cutSec: number): number {
  fresh(regionId, sinceMs);
  vi.setSystemTime(T0 + cutSec * 1000);
  const first = settleSuppressedRegions(cutSec, NO_DROPS);
  if (!first) throw new Error("第一段结算返回 null —— 夹具没造出镇压中状态");
  vi.setSystemTime(T0 + durSec * 1000);
  const second = settleSuppressedRegions(durSec - cutSec, NO_DROPS);
  if (!second) throw new Error("第二段结算返回 null —— 夹具没造出镇压中状态");
  return toNum(useResourcesStore().spiritStone);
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

describe("B85 · 离线镇压按兴衰档位时间线积分", () => {
  it("一次整段 = 跨档前一秒切一刀（旧实现整段按段末一档）", () => {
    expect(() =>
      assertProperty<Input>({
        name: "B85 离线镇压按兴衰档位时间线积分",
        runs: 12,
        gen: (rng) => ({
          regionIndex: int(rng, 0, REGIONS.length - 1),
          durSec: int(rng, 2 * 3600, 8 * 3600),
          splitFrac: float(rng, 0.2, 0.8),
        }),
        check: (input) => {
          const regionIndex = Math.floor(input.regionIndex);
          const durSec = Math.min(8 * 3600, Math.max(2 * 3600, Math.floor(input.durSec)));
          const splitFrac = input.splitFrac;
          const region = REGIONS[Math.min(REGIONS.length - 1, Math.max(0, regionIndex))]!;
          const splitSec = Math.min(
            Math.round(durSec * 0.8),
            Math.max(Math.round(durSec * 0.2), Math.round(durSec * splitFrac)),
          );
          /*
           * 让切点 + 1 秒正好是守土满 6h：切点前一秒起，切点后段内部才跨档。
           * since 只落在 6h 门槛这一个时间线上；任期（24h）与复聚（72h）都在窗外。
           */
          const sinceMs = T0 + splitSec * 1000 - STABLE_MS;
          const cutSec = splitSec - 1;
          if (cutSec <= 0) return `切点太靠前：splitSec=${splitSec}`;
          const whole = settleWhole(region.id, sinceMs, durSec);
          const split = settleSplit(region.id, sinceMs, durSec, cutSec);
          if (!(whole > 0)) return `整段灵石为 0（${region.id}）—— 判据空转`;
          if (relClose(whole, split) > 5e-5) {
            return (
              `一次整段 ${whole} ≠ 跨档前一秒切一刀 ${split}（相对差 ` +
              `${relClose(whole, split).toExponential(2)}）—— 兴衰档位没有按时间线切段`
            );
          }
          return null;
        },
        /* 收缩候选必须仍落在生成器的定义域里（见 B84 spec 的同段说明） */
        shrink: (input, stillFails) =>
          shrinkNumbers(
            input,
            ["regionIndex", "durSec", "splitFrac"],
            (candidate) =>
              Number.isInteger(candidate.regionIndex) &&
              candidate.regionIndex >= 0 &&
              candidate.regionIndex < REGIONS.length &&
              Number.isInteger(candidate.durSec) &&
              candidate.durSec >= 2 * 3600 &&
              candidate.durSec <= 8 * 3600 &&
              Number.isFinite(candidate.splitFrac) &&
              candidate.splitFrac >= 0.2 &&
              candidate.splitFrac <= 0.8 &&
              stillFails(candidate),
          ),
      }),
    ).not.toThrow();
  });
});
