/**
 * 区域镇压系统 —— Phase 30.1
 *
 * 当玩家对某区域形成绝对优势后,该区域从主动玩法退出,变成被动收益源。
 * 核心理念:"成长改变世界",而非"世界永远跟着你缩放"。
 */

import { usePlayerStore, type PlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { RESOURCE_LABELS } from "@/data/resourceNames";
import { regionDef } from "@/data/regions";
import { stoneByTier } from "@/core/formulas";
import { generateEquipment } from "@/core/equipGen";
import { acquireEquipment } from "@/core/loot";
import { rng, type RandomService } from "@/utils/random";
import { gnZero, add, isZero, mulN, gn } from "@/utils/gnum";
import { formatGN } from "@/utils/format";
import type { GNum, QualityId, RegionRecall } from "@/types";
import { equipmentTemplate } from "@/data/equipment";
import { inscriptionFor } from "./inscription";
import { prosperitySpans, prosperityYieldMult } from "./worldMemory";
import { regionReviveAt, settleRegionRevivals } from "./regionRevival";
import { AGE_YEARS_PER_HOUR, MS_PER_SEC, SECS_PER_HOUR } from "@/data/constants";

/** 区域统计数据(使用指数移动平均) */
export interface RegionStats {
  totalFights: number;
  avgRounds: number; // 指数移动平均回合数
  avgDamageTakenPct: number; // 指数移动平均受伤百分比
  consecutiveWins: number;
  lastUpdateAt: number;
}

/** 镇压判定阈值(界面也用它写规则说明,避免两处各写一套数字) */
export const SUPPRESS_THRESHOLDS = {
  minWins: 20, // 最少胜场(updateRegionStats 只在胜场分支写入,败场不入区域账)
  maxAvgRounds: 3, // 平均回合数上限
  maxAvgDamageTaken: 0.1, // 平均受伤百分比上限 10%
};

/** 镇压收益(每小时基础倍率) */
const SUPPRESS_YIELD_PER_HOUR = {
  stoneMultiplier: 150, // 灵石倍率
  equipmentChance: 0.4, // 装备掉落概率
};

/** 镇守道韵:每镇压一区,每小时按挂机修速 +8% 给修为;总封顶 +40%(5 区满) */
export const SUPPRESS_EXP_PER_REGION = 0.08;
export const SUPPRESS_EXP_MAX = 0.4;

/** 老镇压区的装备成长:镇满一天,该区掉落的装备运气 +0.1,封顶 +0.8 */
export const SUPPRESS_EQUIP_LUCK_CAP = 0.8;
export const SUPPRESS_EQUIP_LUCK_PER_DAY = 0.1;

/** 镇守道韵的挂机加成:每镇压一区 +8%,封顶 +40% —— 纯函数,便于断言 */
export function suppressionExpRate(count: number): number {
  return Math.min(count * SUPPRESS_EXP_PER_REGION, SUPPRESS_EXP_MAX);
}

const MS_PER_DAY = 86_400_000;

/** 老镇压区的装备运气:镇满一天 +0.1,封顶 +0.8 —— 纯函数,便于断言 */
export function suppressionEquipmentLuck(sinceMs: number, nowMs: number): number {
  const days = Math.floor(Math.max(0, nowMs - sinceMs) / MS_PER_DAY);
  return Math.min(SUPPRESS_EQUIP_LUCK_CAP, days * SUPPRESS_EQUIP_LUCK_PER_DAY);
}

/** 一段镇压窗口在任期时间线上的位置(见 `suppressionTenureSpans`) */
export interface TenureSpan {
  /** 这一段的小时数 */
  hours: number;
  /** 这一段的装备运气(与 `suppressionEquipmentLuck` 同口径) */
  luck: number;
}

/**
 * 把 `[startMs, endMs]` 按「镇守满一天 +0.1」的整日边界切成任期时间线 —— 纯函数。
 *
 * 在线每拍取当拍的运气档位;离线整段若只取归来时刻(段末一档)乘整段,
 * 跨日之前掉落的那几件也会按归来时的运气发 —— 与 B84/B85 同一处形状。
 * 装备掉落按时间是均匀的,故按各段小时数分配期望件数、每段用自己的档位生成;
 * 窗口不跨日时只有一段,读数与段末一档逐位相同。
 *
 * `sinceMs` 非有限(坏档)时整段运气记 0,不在这里造出 NaN。
 */
export function suppressionTenureSpans(
  sinceMs: number,
  startMs: number,
  endMs: number,
): TenureSpan[] {
  const start = Math.min(startMs, endMs);
  const totalMs = endMs - start;
  if (!Number.isFinite(totalMs) || totalMs <= 0) return [];
  // 与 settleSuppressedRegions 里 `hours` 同一除法写法:不跨日时逐位相等
  const hoursOf = (ms: number): number => ms / (SECS_PER_HOUR * MS_PER_SEC);
  if (!Number.isFinite(sinceMs)) return [{ hours: hoursOf(totalMs), luck: 0 }];
  const spans: TenureSpan[] = [];
  let cursor = start;
  while (cursor < endMs) {
    /*
     * 下一个整日边界。`days` 由 cursor 向下取整,故 `nextDay > cursor` 恒成立 ——
     * 循环至少推进一段,不会死循环;窗口正好落在边界上时是「从这一刻起升一档」。
     */
    const days = Math.max(0, Math.floor((cursor - sinceMs) / MS_PER_DAY));
    const nextDay = sinceMs + (days + 1) * MS_PER_DAY;
    /*
     * 坏档(|sinceMs| 极大)时 `sinceMs + 整日` 可能因浮点精度算回同一个数 ——
     * 那时把剩余窗口整段收尾,宁可少切一段,也不能让归来结算死循环。
     */
    const end = nextDay > cursor ? Math.min(endMs, nextDay) : endMs;
    spans.push({ hours: hoursOf(end - cursor), luck: suppressionEquipmentLuck(sinceMs, cursor) });
    cursor = end;
  }
  return spans;
}

/**
 * 地界物产 —— 灵石之外,按地界气质给一份次级产出。
 *
 * 为什么要有它:只给灵石的话,"镇压哪几处"退化成"挑层级最高的那几处",
 * 没有取舍。接上物产后,火域出矿、林区出草、秘境出残页、天界以上出尘,
 * 于是「我这一世缺什么,就镇守哪一片」才成为真问题。
 *
 * 取值按标签优先表逐条匹配(与地界自身标签顺序无关,保证确定),
 * 产量随层级线性放大(灵材是小标量,不跟着灵石做指数)。
 */
type SuppressResource = "herb" | "ore" | "page" | "dust";

const YIELD_BY_TAG: { tag: string; resource: SuppressResource; perHour: number }[] = [
  { tag: "forest", resource: "herb", perHour: 6 },
  { tag: "water", resource: "herb", perHour: 5 },
  { tag: "ice", resource: "herb", perHour: 4 },
  { tag: "fire", resource: "ore", perHour: 4 },
  { tag: "thunder", resource: "ore", perHour: 3 },
  { tag: "mountain", resource: "ore", perHour: 3 },
  { tag: "ruin", resource: "page", perHour: 2 },
  { tag: "sword", resource: "page", perHour: 2 },
  { tag: "dark", resource: "dust", perHour: 2 },
  { tag: "sky", resource: "dust", perHour: 2 },
  { tag: "immortal", resource: "dust", perHour: 3 },
  { tag: "god", resource: "page", perHour: 3 },
  { tag: "chaos", resource: "dust", perHour: 4 },
];

/** 某地界的物产(无匹配标签则无次级产出) */
export function suppressYield(
  regionId: string,
): { id: SuppressResource; name: string; perHour: number } | null {
  const region = regionDef(regionId);
  if (!region) return null;
  const hit = YIELD_BY_TAG.find((y) => region.eventTags.includes(y.tag));
  if (!hit) return null;
  // 层级越高,同一物产的产出越丰(线性,不参与灵石的指数口径)
  const perHour = Math.round(hit.perHour * (1 + region.tier * 0.15));
  return { id: hit.resource, name: RESOURCE_LABELS[hit.resource], perHour };
}

/**
 * 判定玩家是否已镇压某区域
 * 条件:≥20 战,平均回合 ≤3,平均受伤 ≤10%
 */
export function checkSuppression(player: PlayerStore, regionId: string): boolean {
  if (player.suppressedRegions.includes(regionId)) return false;

  const p = suppressionProgress(player.regionStats[regionId]);
  return p.winsOk && p.roundsOk && p.damageOk;
}

/**
 * 镇压资格进度 —— 三条判据各差多少,给界面直接把未达标项指出来。
 *
 * 从前三条阈值(20 战 / 均≤3 回合 / 均受伤≤10%)只活在 checkSuppression 里,
 * 玩家只看到「能不能镇压」这个结果,看不到自己卡在哪一项上 —— 打够了场数却总压不住时,
 * 唯一的解释渠道是去读源码。纯函数:吃 stats,不碰 store,便于断言。
 */
export interface SuppressionProgress {
  wins: number;
  needWins: number;
  /** 指数移动平均回合数;无战绩时为 Infinity(界面据此不显示假平均值) */
  avgRounds: number;
  maxAvgRounds: number;
  /** 指数移动平均受伤百分比(0~1,界面乘 100 显示);无战绩时为 1 */
  avgDamagePct: number;
  maxAvgDamagePct: number;
  winsOk: boolean;
  roundsOk: boolean;
  damageOk: boolean;
  /** 是否已有战绩可谈平均值 */
  hasStats: boolean;
  /** 三条判据是否全部满足(不含「是否已镇压」) */
  qualified: boolean;
}

export function suppressionProgress(stats: RegionStats | undefined): SuppressionProgress {
  // totalFights 字段名沿用(改名要迁存档),但它只装胜场:updateRegionStats 就位于
  // 在线 result.win 分支内(一败即中止这趟历练,败场走不到区域账),离线也只记 wins
  const wins = Math.max(0, stats?.totalFights ?? 0);
  const hasStats = wins > 0;
  const avgRounds = stats ? stats.avgRounds : Number.POSITIVE_INFINITY;
  const avgDamagePct = stats ? stats.avgDamageTakenPct : 1;
  const winsOk = wins >= SUPPRESS_THRESHOLDS.minWins;
  const roundsOk = avgRounds <= SUPPRESS_THRESHOLDS.maxAvgRounds;
  const damageOk = avgDamagePct <= SUPPRESS_THRESHOLDS.maxAvgDamageTaken;
  return {
    wins,
    needWins: SUPPRESS_THRESHOLDS.minWins,
    avgRounds,
    maxAvgRounds: SUPPRESS_THRESHOLDS.maxAvgRounds,
    avgDamagePct,
    maxAvgDamagePct: SUPPRESS_THRESHOLDS.maxAvgDamageTaken,
    winsOk,
    roundsOk,
    damageOk,
    hasStats,
    qualified: winsOk && roundsOk && damageOk,
  };
}

/** 某地界镇压产出的每小时速率(灵石 + 物产)—— 界面与结算共用这一份口径 */
export interface SuppressRate {
  stonePerHour: GNum;
  resource: { id: SuppressResource; name: string; perHour: number } | null;
}

/**
 * 某地界**基础**镇压速率(未乘兴衰系数;繁荣度加成由界面另行叠加展示)。
 *
 * 从前历练页自己写了一份 stoneByTier(tier, 150) 并注释「= SUPPRESS_YIELD_PER_HOUR.stoneMultiplier」,
 * 调常数的那一刻界面就开始撒谎。速率只留这一份实现。
 */
export function suppressRateFor(regionId: string): SuppressRate | null {
  const region = regionDef(regionId);
  if (!region) return null;
  return {
    stonePerHour: stoneByTier(region.tier, SUPPRESS_YIELD_PER_HOUR.stoneMultiplier),
    resource: suppressYield(regionId),
  };
}

/**
 * 镇压产出行文案:灵石/时 × 物产,乘兴衰系数 —— 界面与「镇压达成」回执共用一份。
 *
 * 从前这段只活在 AdventureView 里,镇压达成那一瞬间的 toast 却只喊一句「自动产出」,
 * 成就时刻恰恰是玩家唯一听不到数字的地方。抽出这份单源实现,两处都报数,
 * 也免得界面一处、回执一处各写一套格式。
 */
export function suppressRateLine(regionId: string, prosperity: RegionRecall["prosperity"]): string {
  const rate = suppressRateFor(regionId);
  if (!rate) return "—";
  const mult = prosperityYieldMult(prosperity);
  const stone = `${formatGN(mulN(rate.stonePerHour, mult))}灵石/时`;
  if (!rate.resource) return stone;
  const perHour = Math.max(1, Math.round(rate.resource.perHour * mult));
  return `${stone} · ${rate.resource.name}${perHour}/时`;
}

/**
 * 物产入账的浮点容差。
 *
 * 余数由 3600 拍量级的加法累出来,误差在 1e-12 上下;而真实余数与 1 的最小
 * 间隔是 1/3600 ≈ 2.8e-4 —— 两者差三个数量级,故 1e-9 不会把「差一点」当成满 1。
 */
const YIELD_EPS = 1e-9;

/**
 * 物产按**累计余数**入账(纯函数)—— 在线逐拍与离线整段共用这一份口径。
 *
 * ## 为什么必须累计
 *
 * 在线心跳 `TICK_MS = 1000`,`settleSuppressedRegions(dt≈1)` 里
 * `hours = 1/3600`,而物产是 2~23/时:逐拍各自 `floor` 恒为 0 —— 开着页面挂
 * 一小时,回执上承诺的「灵草 9/时」一份也拿不到;只有 `dt > 120s` 的离线整段
 * 才按 `floor(perHour × 小时)` 发。同一段时长,开/关页面两种结果。
 *
 * 现在把每拍的精确产出累进余数,**满 1 才入账**;于是
 *
 * ```text
 * 在线 3600 × 1s   = floor(Σ perHour/3600) = floor(perHour)
 * 离线 3600s       = floor(perHour × 1)     = floor(perHour)
 * ```
 *
 * 两者同量,且不会重复发:余数只保留小数部分,下一拍接着攒。
 *
 * 离线整段的**口径未变**:一段全新的结算余数为 0,`floor(0 + 总量)` 与从前
 * `floor(总量)` 逐位相同。
 *
 * @param carry 这一段之前留下的不足 1 份的余数(调用方按「地界 × 物产」保存)
 */
export function yieldWithCarry(
  perHour: number,
  hours: number,
  mult: number,
  carry: number,
): { amount: number; carry: number } {
  const exact = perHour * hours * mult;
  const kept = Number.isFinite(carry) ? Math.max(0, carry) : 0;
  if (!Number.isFinite(exact) || exact <= 0) return { amount: 0, carry: kept };
  const next = kept + exact;
  const amount = Math.floor(next + YIELD_EPS);
  return { amount, carry: Math.max(0, next - amount) };
}

/**
 * 物产余数(模块态)—— 键是「地界|物产」。
 *
 * 为什么留在内存而不是存档字段:余数恒 <1 份,只影响「下一次满 1 是哪一拍」;
 * 刷新页面后下一段归来结算会从时间戳重算整段(见 core/offline 的 dt 口径),
 * 最多丢掉不足 1 份的零头 —— 与离线那道 `floor` 自己的零头同一量级,
 * 不会重复发放。它在存档里没有位置,也不该有。
 */
const YIELD_CARRY = new Map<string, number>();

/**
 * 测试隔离钩子:清空物产余数。
 *
 * `YIELD_CARRY` 是模块态,不随 pinia 重置而清 —— 不每例清一次,上一个用例的
 * 零头会把下一个用例的整数读数顶高一格(见 deadExportAudit 的登记)。
 */
export function resetSuppressYieldCarry(): void {
  YIELD_CARRY.clear();
}

/**
 * 结算已镇压区域的被动收益(每小时产出灵石和装备)
 * 由 GameEngine 每 tick 调用
 * 返回累计收益(供离线结算展示)
 */
export interface SuppressedYield {
  stone: GNum;
  /** 镇守道韵:这一段镇压折算的修为点数(与挂机同源,见 SUPPRESS_EXP_PER_REGION) */
  expGain: GNum;
  equipment: { name: string; quality: QualityId; recycled?: boolean; inscription?: string }[];
  /** 装备折算产生的器灵尘(含自动回收、满包与腾位旧件) */
  recycledDust: number;
  /** 实际折算掉的装备件数 */
  recycledEquipment: number;
  /** 各地界的物产累计(灵草/玄铁/残页/器灵尘) */
  resources: { id: SuppressResource; name: string; amount: number }[];
  /**
   * 这一段时间里妖气复聚的地界(见 core/regionRevival)。
   *
   * 跟着收益一起回给调用方,是为了让**归来卷轴**能把这件事写进账目 ——
   * 刚回来的玩家看的是那一屏,而提示条正在跟它抢注意力(实测:归来时卷轴是弹窗)。
   */
  revived: string[];
}

/**
 * 镇守道韵的段内修速时间线(灵气充盈两档)。
 *
 * 离线整段是在灵气入账**之后**调用本函数的,`player.cultPerSec` 读到的是段末水位;
 * 段内若跨过充盈线(50% 标称容量),整段按段末速率就把跨线前那几秒也按 +15% 算
 * —— 与 B84 同一处形状。灵气只涨不落,故最多跨一次:段首 `lowSec` 秒走 `lowRate`,
 * 其余走 `richRate`。在线逐拍不传(1 秒一拍只有一个速率)。
 */
export interface SuppressCultTimeline {
  /** 段首起仍按低水位速率结算的秒数 */
  lowSec: number;
  /** 低水位速率 */
  lowRate: number;
  /** 充盈速率 */
  richRate: number;
}

/**
 * 结算已镇压区域的被动收益(与 `SuppressedYield` 同一本账;在线每拍、离线整段
 * 都从这个入口走,窗口只是长短不同)。
 *
 * @param windowEndMs 结算窗口的墙钟终点(毫秒);缺省 = 此刻。
 *   离线结算在「寿元于缺席途中走尽」时传**油尽灯枯那一刻** —— 修行在那一刻停了,
 *   窗口就不该按归来时刻再往前挪:同一份余寿,3 小时与 73 小时之后回来该结出
 *   同一笔产出(见 property-tests 的 B86 残余)。未来时刻会被夹回此刻。
 */
export function settleSuppressedRegions(
  dt: number,
  service: RandomService = rng,
  cultTimeline?: SuppressCultTimeline,
  windowEndMs?: number,
): SuppressedYield | null {
  const player = usePlayerStore();
  const resources = useResourcesStore();

  const total: SuppressedYield = {
    stone: gnZero(),
    expGain: gnZero(),
    equipment: [],
    recycledDust: 0,
    recycledEquipment: 0,
    resources: [],
    revived: [],
  };
  const now = Date.now();
  /*
   * 窗口终点:正常是「此刻」;寿尽在缺席途中时,调用方给的是寿尽那一刻。
   * 夹回 `now` 是一道防御 —— 坏账给了未来时刻也不许凭空多发。
   * 复聚仍按 `now` 判:妖气归来的钟属于世界,不随玩家寿终而停。
   */
  const windowEnd =
    typeof windowEndMs === "number" && Number.isFinite(windowEndMs)
      ? Math.min(now, windowEndMs)
      : now;

  /*
   * 妖气复聚是**一个时刻**,不是「这一整段算不算」。离线结算会把最长 72 小时的
   * `capSec` 一次传进来(`core/offline.ts` 的 `settleSuppressedRegions(capSec)`),
   * 复聚 deadline 完全可能落在段内 —— 若先复聚再发收益,段内到点**之前**那几十
   * 小时也会被一句「回来时已经够钟」整段抹掉:同一段时长,开着页面与关掉页面
   * 两种结果(见 property-tests 的 F80)。
   *
   * 故顺序是:**先按每处地界的 deadline 截出可结算窗口发收益,再复聚**。
   * 在线 1s 拍里窗口就是整拍;只有跨过 deadline 的那一拍会截到 deadline 为止
   * (最多少算一拍,换来与离线整段同量)。
   *
   * 「没有镇压」的早退仍要先跑复聚 —— 判定收在 core/regionRevival 一处:
   * 它同时管「镇压松动」与「旧主归来」,且已靖却没镇压的地界(旧主同样该归来)
   * 一份镇压都没有,若让早退挡在前面,那条路永远走不到。
   */
  const active = [...player.suppressedRegions];
  if (active.length === 0) {
    total.revived = settleRegionRevivals(now);
    // 既没有镇压收益、也没有复聚可说,才是"这一段时间什么也没发生"
    return total.revived.length > 0 ? total : null;
  }

  /**
   * 结算窗口在**墙钟**上的起点:在线是上一拍,离线整段是「窗口终点 − 封顶时长」
   * (与 core/offline 发收益用的 capSec 同一段;窗口终点见上面的 `windowEnd`)。
   */
  const segmentStart = windowEnd - dt * 1000;
  /** 每处地界能算到哪一刻:复聚 deadline 与窗口终点取早(没有 deadline 就是终点) */
  const endOf = new Map<string, number>();
  for (const regionId of active) {
    endOf.set(regionId, Math.min(windowEnd, regionReviveAt(regionId) ?? windowEnd));
  }

  // ---- 镇守道韵:同源挂机曲线(cultPerSec × 有效小时),每镇压一区 +8%,封顶 +40% ----
  // 复聚按 deadline 把这一段落切成若干段,每段的在镇区数不同 —— 逐段累加,
  // 与在线「每一拍按当时的在镇区数算」同一口径。
  /*
   * 段内修速只有在「灵气跨过充盈线」时变一次(见 SuppressCultTimeline):与复聚
   * deadline 是两个独立的时间线,故在每段里再按跨线点切一次。在线逐拍不传时间线,
   * 下面 rate 直接读当拍的 `player.cultPerSec`,与从前逐位相同。
   */
  const rateTimeline =
    cultTimeline && Number.isFinite(cultTimeline.lowSec)
      ? { ...cultTimeline, lowSec: Math.min(Math.max(0, dt), Math.max(0, cultTimeline.lowSec)) }
      : null;
  const richFromMs = rateTimeline ? segmentStart + rateTimeline.lowSec * MS_PER_SEC : Infinity;
  let expGain = gnZero();
  let cursor = segmentStart;
  let remaining = active.length;
  /** 记入一段时间窗的道韵收益(这段窗内速率与在镇区数都各是一个档) */
  const addDaoGain = (fromMs: number, toMs: number): void => {
    if (toMs <= fromMs) return;
    const hours = (toMs - fromMs) / (SECS_PER_HOUR * MS_PER_SEC);
    const rate =
      rateTimeline === null
        ? player.cultPerSec
        : fromMs < richFromMs
          ? rateTimeline.lowRate
          : rateTimeline.richRate;
    expGain = add(expGain, mulN(gn(rate), suppressionExpRate(remaining) * hours));
  };
  for (const end of [...endOf.values()].sort((a, b) => a - b)) {
    if (end > cursor) {
      // 跨线点落在这一截里时切成两半:前低后高
      const splitAt = richFromMs > cursor && richFromMs < end ? richFromMs : end;
      addDaoGain(cursor, splitAt);
      addDaoGain(splitAt, end);
      cursor = end;
    }
    remaining -= 1;
  }
  if (!isZero(expGain)) {
    player.gainExp(expGain);
    total.expGain = add(total.expGain, expGain);
  }

  for (const regionId of active) {
    const region = regionDef(regionId);
    if (!region) continue;
    // 这一段里该地界实际被镇压了多久(复聚之后到归来之间不再产出)
    const hours = Math.max(
      0,
      ((endOf.get(regionId) ?? windowEnd) - segmentStart) / (SECS_PER_HOUR * MS_PER_SEC),
    );
    if (hours <= 0) continue;

    // Phase 30.9:长期安稳 → 灵脉渐复(收益 99%);繁盛 → 商旅(100%)
    //
    // 兴衰档位在一整段里可能跨档(守土 6h / 24h):在线逐拍取当拍档位,离线若只取
    // 段末一档,跨档之前那一段会按新档补发(见 property-tests 的 B85)。故按档位
    // 把窗口切开,逐段取自己的倍率 —— 时间与倍率是线性的,合成一个有效倍率即可;
    // 没有跨档时只有一段,读数与从前逐位相同。
    const spans = prosperitySpans(
      {
        totalWins: player.regionStats[regionId]?.totalFights ?? 0,
        hasSuppressed: true,
        suppressedAt: player.suppressedSince[regionId],
        lastActivityAt: player.regionStats[regionId]?.lastUpdateAt ?? windowEnd,
      },
      segmentStart,
      endOf.get(regionId) ?? windowEnd,
    );
    const yieldMult =
      spans.length === 1
        ? spans[0]!.mult
        : spans.reduce((acc, span) => acc + span.hours * span.mult, 0) / hours;

    // 灵石产出:基础倍率 × 区域阶位 × 时间 × 兴衰微调
    const stoneYield = stoneByTier(
      region.tier,
      SUPPRESS_YIELD_PER_HOUR.stoneMultiplier * hours * yieldMult,
    );
    resources.addStone(stoneYield);
    total.stone = add(total.stone, stoneYield);

    // 物产:按地界气质给一份次级产出(灵材是小标量,随层级线性增长)
    const yieldDef = suppressYield(regionId);
    if (yieldDef) {
      const key = `${regionId}|${yieldDef.id}`;
      const step = yieldWithCarry(yieldDef.perHour, hours, yieldMult, YIELD_CARRY.get(key) ?? 0);
      YIELD_CARRY.set(key, step.carry);
      const amount = step.amount;
      if (amount > 0) {
        resources.addSmall(yieldDef.id, amount);
        const row = total.resources.find((r) => r.id === yieldDef.id);
        if (row) row.amount += amount;
        else total.resources.push({ id: yieldDef.id, name: yieldDef.name, amount });
      }
    }

    /*
     * 老镇压区:镇守满一天,该区掉落的装备运气 +0.1(封顶 +0.8) —— 镇的越久,
     * 出的越不只是粉尘。
     *
     * 任期在窗口内会跨日:在线每拍取当拍档位,离线整段若拿归来时刻一档乘整段,
     * 跨日前那几小时也按归来时的运气发(见 property-tests 的 TL-6)。故按任期
     * 时间线逐段取档,各段用自己的期望件数生成;窗口不跨日时只有一段,读数与
     * 段末一档逐位相同。
     */
    const sinceMs = player.suppressedSince[regionId];
    const tenureSpans =
      sinceMs === undefined
        ? [{ hours, luck: 0 }]
        : suppressionTenureSpans(sinceMs, segmentStart, endOf.get(regionId) ?? windowEnd);
    for (const span of tenureSpans) {
      // 次数期望结算(0.4件/h × 时长)。不能用 Math.random()<equipChance:
      // hours>2.5 时概率>1 恒真,离线一晚上每区只掉 1 件,与在线 0.4/h 的线性产出
      // 差出好几倍。拆成「整数件 + 零头概率」:hours<1 时与原概率判定等价,长时离线才对齐
      const equipChance = SUPPRESS_YIELD_PER_HOUR.equipmentChance * span.hours;
      // 零头与装备生成走同一个可注入随机源:从前这里裸调 Math.random(生成装备却用 rng),
      // 测试只能去 mock 全局 Math.random,而 rng 在构造时就把原函数抓走了 —— 注入才是可测的那条路
      const equipCount =
        Math.floor(equipChance) + (service.chance(equipChance - Math.floor(equipChance)) ? 1 : 0);
      for (let i = 0; i < equipCount; i += 1) {
        // 不传 minQualityRank(哪怕 0):镇压产出也要走品质窗口 —— 高阶远境被妖气复聚清除后,
        // 本世炼气仍在按低阶位派发,窗口让低阶镇守不掉带外高品(与 afterWin 同一纪律)。
        const equip = generateEquipment(region.tier, service, {
          luck: span.luck,
        });
        const res = acquireEquipment(equip, { quiet: true }); // quiet=true 避免镇压收益刷屏
        // 所得清单如实记下每一件产出:入包与否都列,未入包(自动回收/满包化尘)标注回收
        total.equipment.push({
          name: equipmentTemplate(equip.templateId)?.name ?? "未知",
          quality: equip.quality,
          recycled: !res.bagged,
          // 与拾得提示、详情页、图鉴同一份器铭(见 core/inscription)
          inscription: inscriptionFor(equip)?.title,
        });
        total.recycledDust += res.dust;
        total.recycledEquipment += res.recycled;
      }
    }
  }

  // 收益结完之后才复聚:代价是「旧主归来」,不是「段内到点之前也白干」
  total.revived = settleRegionRevivals(now);

  return total;
}

// ============ 区域凭吊叙事(Phase 31.4)============

/** 凭吊触发概率(低,4%) */
export const MEMORIAL_CHANCE = 0.04;

/**
 * 待念:进入已被你镇压的区域时,低概率触发一段"世界记得你"的叙事。
 * 纯文案,无奖励无属性。
 */
export function memorialLine(
  regionId: string,
  player: PlayerStore,
  now: number = Date.now(),
): string | null {
  const since = player.suppressedSince[regionId];
  if (since === undefined) return null;
  const region = regionDef(regionId);
  if (!region) return null;
  // Same stick as lifespan: 1 real hour = AGE_YEARS_PER_HOUR years.
  // The old divisor 31_536_000 ms (~8.76h) made a ten-hour sit read as "一载"
  // while the character aged ten years.
  const years = Math.max(1, Math.floor(((now - since) / 3_600_000) * AGE_YEARS_PER_HOUR));
  return [
    `行至${region.name},山道两侧立着两块石碑——一块刻着你的道号,另一块是空的。`,
    `你镇压此地已逾${years}载,此方妖邪至今不敢再聚。`,
    `守道的山民见你,愣了愣,拱手道:「是你。上回一别,已是多年。」`,
  ].join("");
}
