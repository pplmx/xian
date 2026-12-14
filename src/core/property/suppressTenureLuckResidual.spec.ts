/**
 * TL-6c · 离线镇守装备运气按「任期时间线」结算（种子化属性）
 *
 * ## 历史缺陷（commit `2214edfb` 修复，第三十一组搜出）
 *
 * 老镇压区镇守满一天，该区掉落装备的运气 +0.1（封顶 +0.8）。在线逐拍取当拍
 * 档位；旧离线整段只拿「归来时刻」的任期算一个档乘整段 —— 跨日之前掉的那几件
 * 也按归来时的运气发。定值夹具 8h 窗口在正中间跨过第 1 个整日：旧 3 件 → 新 4 件。
 *
 * 修法：`suppressionTenureSpans` 按 `suppressedSince + k × 24h` 把窗口切开，
 * 每段用段内的 `hours` 与 `luck` 生成装备；窗口不跨日时只有一段。
 *
 * ## 属性（任期跨日处的拆法不变）
 *
 * ```text
 * 同一份镇压状态、同一个随机源种子、同一段总时长：
 *   一次整段结算的装备清单（名字 / 品质 / 是否回收 / 器铭）
 *     = 在任期满一天的那一刻切一刀、两段各用一个同种子随机源的清单拼接。
 * 两个窗口的任期切段与生成顺序完全相同，故这份清单必须逐件相等；旧实现整段
 * 用段末档，第一段也按 +0.1 的运气发，清单当场分叉。
 * ```
 *
 * 为什么切点正好落在任期满一天的那一刻、且只比装备：`settleSuppressedRegions`
 * 的兴衰档位同样以 24h 为门槛，窗口正好结束在门槛上时它会按新档算整窗
 * —— 那是接口「单钟」口径的既有边界（与 B85 属性里切在门槛前一秒是同一回事）。
 * 本属性只声明**任期运气**这条线：装备生成只按任期切段，整段与切段必须逐件相同。
 *
 * ## 输入空间
 *
 * ```text
 * 地界      44 处里随机一处（装备品质窗口随层级）
 * 总时长    8h..12h；切点取总时长的 40%..60%（两段各 ≥ 3.2h，装备件数 > 0）
 * 切点      让「切点」正好是守土满 24h 的时刻（任期第 1 天，+0.1）
 * 随机源    每次检查用 mulberry32 的独立 `RandomService`；整段与两段同种子
 * 随机种子  由属性名派生（`assertProperty`），失败可单文件复现
 * ```
 *
 * ## 运行
 *
 * `bun run test -- src/core/property/suppressTenureLuckResidual.spec.ts`
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { REGIONS } from "@/data/regions";
import { SECS_PER_DAY } from "@/data/constants";
import { RandomService, mulberry32 } from "@/utils/random";
import { assertProperty, float, int, shrinkNumbers } from "@/test/propertyHarness";
import { resetSuppressYieldCarry, settleSuppressedRegions } from "../suppress";
import { useAdventureStore } from "@/stores/adventure";
import { usePlayerStore } from "@/stores/player";
import type { SuppressedYield } from "../suppress";

type EquipmentRow = SuppressedYield["equipment"][number];

const T0 = 1_700_000_000_000;
const DAY_MS = SECS_PER_DAY * 1000;

interface Input {
  regionIndex: number;
  durSec: number;
  splitFrac: number;
  campaignSeed: number;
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

/**
 * 装备清单的可比较形状。
 *
 * 不含器铭：器铭只由 uid 决定（见 `core/inscription` 文件头），而 uid 里的时间串
 * 取自「生成那一刻」—— 整段在归来时刻生成、切段在两段各自的时刻生成，器铭本就不
 * 是任期时间线的一部分。也不比是否入包：那取自行囊容量。
 */
function signature(list: EquipmentRow[]): string {
  return list
    .map((e) => `${e.name}|${e.quality}|${e.recycled === true ? "recycled" : "bagged"}`)
    .join("\n");
}

/** 一次整段结算：窗口 [T0, T0 + durSec] */
function settleWhole(
  regionId: string,
  sinceMs: number,
  durSec: number,
  campaignSeed: number,
): EquipmentRow[] {
  fresh(regionId, sinceMs);
  vi.setSystemTime(T0 + durSec * 1000);
  const out = settleSuppressedRegions(durSec, new RandomService(mulberry32(campaignSeed)));
  if (!out) throw new Error("整段结算返回 null —— 夹具没造出镇压中状态");
  return out.equipment;
}

/** 在 cutSec 处切一刀：两段各用一个同种子随机源，按顺序拼接 */
function settleSplit(
  regionId: string,
  sinceMs: number,
  durSec: number,
  cutSec: number,
  campaignSeed: number,
): EquipmentRow[] {
  fresh(regionId, sinceMs);
  const service = new RandomService(mulberry32(campaignSeed));
  vi.setSystemTime(T0 + cutSec * 1000);
  const first = settleSuppressedRegions(cutSec, service);
  if (!first) throw new Error("第一段结算返回 null —— 夹具没造出镇压中状态");
  vi.setSystemTime(T0 + durSec * 1000);
  const second = settleSuppressedRegions(durSec - cutSec, service);
  if (!second) throw new Error("第二段结算返回 null —— 夹具没造出镇压中状态");
  return [...first.equipment, ...second.equipment];
}

beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("TL-6c · 离线镇守装备运气按任期时间线结算", () => {
  it("任期跨日那一刻切一刀：整段与两段的装备清单逐件相等（旧实现整段用段末档）", () => {
    expect(() =>
      assertProperty<Input>({
        name: "TL-6c 离线镇守装备运气按任期时间线结算",
        runs: 12,
        gen: (rng) => ({
          regionIndex: int(rng, 0, REGIONS.length - 1),
          durSec: int(rng, 8 * 3600, 12 * 3600),
          splitFrac: float(rng, 0.4, 0.6),
          campaignSeed: int(rng, 1, 0x7fff_ffff),
        }),
        check: (input) => {
          const regionIndex = Math.floor(input.regionIndex);
          const durSec = Math.min(12 * 3600, Math.max(8 * 3600, Math.floor(input.durSec)));
          const splitFrac = input.splitFrac;
          const campaignSeed = Math.floor(input.campaignSeed);
          const region = REGIONS[Math.min(REGIONS.length - 1, Math.max(0, regionIndex))]!;
          const splitSec = Math.min(
            Math.round(durSec * 0.6),
            Math.max(Math.round(durSec * 0.4), Math.round(durSec * splitFrac)),
          );
          if (splitSec <= 0 || splitSec >= durSec) {
            return `切点不在窗口内：splitSec=${splitSec}、durSec=${durSec}`;
          }
          /* 让切点正好是守土满 24h 的时刻（任期第 1 天，luck +0.1） */
          const sinceMs = T0 + splitSec * 1000 - DAY_MS;
          const whole = settleWhole(region.id, sinceMs, durSec, campaignSeed);
          const split = settleSplit(region.id, sinceMs, durSec, splitSec, campaignSeed);
          /* 防空转：8h 以上窗口至少出 2 件（0.4 件/时），空清单不构成比较 */
          if (whole.length < 2) {
            return `整段只出 ${whole.length} 件装备（${region.id}，${durSec}s）—— 判据空转`;
          }
          const a = signature(whole);
          const b = signature(split);
          if (a !== b) {
            return (
              `整段装备清单与跨日切段不一致：\n整段 ${JSON.stringify(whole)}\n` +
              `切段 ${JSON.stringify(split)}\n—— 跨日前那几件也按归来时的任期运气发了`
            );
          }
          return null;
        },
        /* 收缩候选必须仍落在生成器的定义域里（见 B84 spec 的同段说明） */
        shrink: (input, stillFails) =>
          shrinkNumbers(
            input,
            ["regionIndex", "durSec", "splitFrac", "campaignSeed"],
            (candidate) =>
              Number.isInteger(candidate.regionIndex) &&
              candidate.regionIndex >= 0 &&
              candidate.regionIndex < REGIONS.length &&
              Number.isInteger(candidate.durSec) &&
              candidate.durSec >= 8 * 3600 &&
              candidate.durSec <= 12 * 3600 &&
              Number.isFinite(candidate.splitFrac) &&
              candidate.splitFrac >= 0.4 &&
              candidate.splitFrac <= 0.6 &&
              Number.isInteger(candidate.campaignSeed) &&
              candidate.campaignSeed >= 1 &&
              stillFails(candidate),
          ),
      }),
    ).not.toThrow();
  });
});
