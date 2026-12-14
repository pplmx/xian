/**
 * 状态(增益 / 减益)对库的接入 —— 内容(`data/buffs`)仍住在本作,库只给骨架。
 *
 * 换算只在这一处:
 *   · 内容表写的是**秒**,而运行时时钟与存档都是**毫秒**(`Date.now()`),故建库时声明
 *     `clock: 'ms'` —— 库里的 `endsAt` 就是存档里的 `endsAt`,不再各处 ×1000;
 *   · 存档里的键叫 `defId`,库里叫 `id`(换名要动所有老档,不值当),进出口各转一次。
 *
 * 读取口径:**问的是"此刻还算不算数"**(库的 `active`,到期即散),而不是"列表里有没有" ——
 * 列表里那些已经过期、还没被心跳剪掉的,不该继续算进属性(见 ISS-231)。
 */
import type { AnyStatKey, BuffDef, BuffInstance, StatMods, StatSourceRow } from "@/types";
import type { BuffInstance as EngineBuffInstance } from "wanxiang-engine";
import { createBuffSystem } from "wanxiang-engine";
import { BUFFS, buffDef } from "@/data/buffs";
import { PILLS } from "@/data/pills";

/**
 * 可消耗增益的时长上限 —— **单颗时长的 2 倍**。
 *
 * 起因(ISS-232):丹药的叠法是"加上"(`'extend'`),吃得比时长勤就能攒 ——
 * 实测 20 分钟一颗、连吃 24 小时后还剩 12 小时;10 分钟一颗则剩 48 小时。
 * 那等于把"限时加速"按材料成本换成了"半常驻",而"什么时候吃"这个决策随之消失
 * (最优解永远是"能多勤就多勤"),连"药效过去"这个节拍也感受不到了。
 *
 * 现在给**凡丹药能给的增益**加上这条上限:最长只能攒到"一次服药的两倍时长",
 * 到顶之后再服只延续到上限 —— "连吃两颗把时间顶满"的顺手感还在,囤积则被封在一次服药节奏之内。
 * 上限是**明说的**(界面上写着"至多 X"),不是暗改。
 *
 * 口径写在装配这一层、由数据推导,而不是逐个 def 手写:新增一味丹只要在 `data/pills` 里挂上
 * `buffId`,上限自动生效 —— 少一处"记得改"的地方。判据见 `core/consumableBuffCap.spec.ts`。
 */
export const CONSUMABLE_BUFF_CAP_MULT = 2;

/** 凡能被丹药施加的增益 id —— 上限只对它们生效(事件祝福 / 闭关 / 惩罚不在此列) */
const CONSUMABLE_BUFF_IDS = new Set(PILLS.map((p) => p.buffId).filter((id): id is string => !!id));

const BUFFS_SYSTEM = createBuffSystem<StatMods>({
  defs: BUFFS.map((d) => ({
    id: d.id,
    durationSec: d.durationSec,
    kind: d.kind,
    mods: d.mods,
    // 丹药能吃出"囤"的那一类才封顶;其余状态的时长由内容或事件决定,不该被这里改口径
    maxDurationSec: CONSUMABLE_BUFF_IDS.has(d.id)
      ? d.durationSec * CONSUMABLE_BUFF_CAP_MULT
      : undefined,
  })),
  clock: "ms",
});

/** 某条增益的时长上限(秒);不受上限管的返回 `undefined` */
export function buffCapSec(defId: string): number | undefined {
  const def = buffDef(defId);
  return def && CONSUMABLE_BUFF_IDS.has(defId)
    ? def.durationSec * CONSUMABLE_BUFF_CAP_MULT
    : undefined;
}

/**
 * 弹窗「已叠 N 份」—— 由剩余时长归出这一串状态是几颗堆起来的。
 *
 * 丹药增益的叠法是"加上"(extend),同一时刻连服两颗,剩余 = 2× 单颗时长;
 * 所以 `ceil(剩余 ÷ 单颗)` 就是份数,封顶在「至多可攒」倍数。只对有上限的
 * (丹药增益)报数:闭关/重伤/事件祝福不走叠法,报个数反而是错的。
 */
export function buffStackCount(defId: string, remainSec: number): number {
  const cap = buffCapSec(defId);
  const def = buffDef(defId);
  if (cap === undefined || !def || def.durationSec <= 0) return 1;
  return Math.min(CONSUMABLE_BUFF_CAP_MULT, Math.max(1, Math.ceil(remainSec / def.durationSec)));
}

/** 本作存的键是 `defId`,库里叫 `id`:`endsAt` 是同一个数,只换个键名 */
const toEngine = (list: readonly BuffInstance[]): EngineBuffInstance[] =>
  list.map((b) => ({ id: b.defId, endsAt: b.endsAt }));
const fromEngine = (list: readonly EngineBuffInstance[]): BuffInstance[] =>
  list.map((i) => ({ defId: i.id, endsAt: i.endsAt }));

/**
 * 施加一条状态:**同一状态重复施加时叠时长,不是刷新**。
 *
 * 旧写法 `Math.max(旧到期, now + 时长)` 等价于刷新:增益还剩 20 分钟时再服同一味丹,
 * 那 20 分钟被清零重算,药力白丢。库的默认口径 `'extend'` 把新时长加到**剩余时长**上;
 * 已过期(离线 / 坏档残留)的实例以 `now` 为基准,不把负剩余叠进来。
 *
 * 查无此定义时**原样返回同一个数组** —— 旧实现是静默返回:内容改名后老档里的 id
 * 不该让存档炸,也不该被当成"施加成功"。
 */
export function applyBuff(
  list: readonly BuffInstance[],
  defId: string,
  now: number,
): BuffInstance[] {
  const applied = BUFFS_SYSTEM.apply(toEngine(list), defId, now);
  return applied.applied ? fromEngine(applied.instances) : (list as BuffInstance[]);
}

/** 剪掉过期状态:返回新列表与"有没有变化"(没变化时调用方不必改 ref) */
export function pruneBuffList(
  list: readonly BuffInstance[],
  now: number,
): { list: BuffInstance[]; changed: boolean } {
  const pruned = BUFFS_SYSTEM.prune(toEngine(list), now);
  return { list: fromEngine(pruned.instances), changed: pruned.removed > 0 };
}

/** 清除负面状态(本作口径:分类为 `injury` 的那些,含心魔) */
export function clearNegativeBuffList(list: readonly BuffInstance[]): BuffInstance[] {
  return fromEngine(BUFFS_SYSTEM.clear(toEngine(list), "injury").instances);
}

/**
 * 一段区间内到期的状态名(去重,顺序即出现序)。
 *
 * 归来明账 / 在线掉速提示共用这一份 —— 过期名必须在剪枝**之前**收:
 * 剪掉之后 BuffInstance 就没了,名字再也取不回(见 AGENTS.md「让看不见的机制可见」)。
 *
 * @param startMs 区间起点(含):`endsAt > startMs` 才算"这段期间才散"。传 -Infinity
 *                即不管它什么时候挂的,只要现在已到期都算。
 * @param nowMs   区间终点(含):`endsAt <= nowMs`。
 */
export function expiredBuffNames(
  list: readonly BuffInstance[],
  startMs: number,
  nowMs: number,
): string[] {
  const names = new Set<string>();
  for (const buff of list) {
    if (buff.endsAt > startMs && buff.endsAt <= nowMs) {
      const def = buffDef(buff.defId);
      if (def) names.add(def.name);
    }
  }
  return [...names];
}

/**
 * BuffDialog「现效合计」行的原料:这个词条里**还有别的来源在供**(叠加或对冲),
 * 单颗自己的数已经讲不清"我实际吃到多少"了,亮出来才值得一行。
 *
 * @param own    这一颗/这个状态自己的 mods
 * @param merged 此刻所有在效状态合并后的真值(与人物页「丹药与增益」行同源)
 */
export function buffStackHints(
  own: StatMods,
  merged: StatMods,
): { key: AnyStatKey; owned: number; total: number }[] {
  const rows: { key: AnyStatKey; owned: number; total: number }[] = [];
  for (const k of Object.keys(own)) {
    const key = k as AnyStatKey;
    const owned = own[key] ?? 0;
    // merged 里没有这个键 = 没有"别的来源"的证据(null 会被 `?? 0` 误报成"现效合计 0%")
    const total = merged[key];
    if (total === undefined || Math.abs(total - owned) < 1e-6) continue;
    rows.push({ key, owned, total });
  }
  return rows;
}

/**
 * 「现效合计」行的**有效**原料 —— 取 finalStats 里「丹药与增益」那一行。
 *
 * `buffStackHints` 拿到的 `merged` 若是 `cultivation.buffMods`，那只是 buff 之间的
 * 第一次合并；它作为一个来源进 finalStats 后还要过跨来源递减与软顶，故
 * `buffMods` 不等于人物页「丹药与增益」行。这里直接把那一行交给它，两处便同源。
 *
 * 读不到那一行就**不出这一段**（返回空），不退回 `buffMods` —— 宁可不显示，
 * 也不在同一屏上留第二本账。
 */
export function buffContributionHints(
  own: StatMods,
  breakdown: readonly StatSourceRow[],
): { key: AnyStatKey; owned: number; total: number }[] {
  const row = breakdown.find((r) => r.name === "丹药与增益");
  return row ? buffStackHints(own, row.mods) : [];
}

/**
 * 主屏状态胶囊的「叠 N」角标:同刻还有几份状态与它共享至少一条词条。
 *
 * `others` 是"除了自己之外"的在效状态 —— 含自己才拿 1 是"只有我",
 * 若把自身也塞进来就会把自己数进去(调用方得先滤掉)。
 * 与 BuffDialog 的「现效合计」同一台账:弹窗报合并后的真值,胶囊报"在叠的份数"。
 */
export function buffStackSize(own: StatMods, others: readonly StatMods[]): number {
  if (Object.keys(own).length === 0) return 1;
  let n = 1;
  for (const other of others) {
    const shares = Object.keys(other).some((k) => (own[k as AnyStatKey] ?? 0) !== 0);
    if (shares) n += 1;
  }
  return n;
}

/**
 * 此刻再服一次,这一颗会被上限怎么对待 —— 给"服药"那条路用。
 *
 *   `full`    已经顶到上限:一点也加不上去,这一颗**白费**;
 *   `partial` 加上去会越过上限:只延续到顶,剩余的那一截被削掉;
 *   `none`    不受影响,足额兑现。
 *
 * 为什么要在界面上说:上限是"相对服药那一刻"封的,于是贴着上限连服时,
 * 每一颗实际只延续几十秒 —— 玩家看到的是"药吃了,时间几乎没动",若不说清楚,
 * 下一个结论就是"这游戏坏了"。容差 0.5 秒:剩余时间以毫秒在走,差半秒不算到顶。
 */
export type BuffOverflow = "none" | "partial" | "full";

export function buffOverflowOf(
  list: readonly BuffInstance[],
  defId: string,
  now: number,
): BuffOverflow {
  const def = buffDef(defId);
  const cap = buffCapSec(defId);
  if (!def || cap === undefined) return "none";
  const remain = BUFFS_SYSTEM.remainingSec(toEngine(list), defId, now);
  if (remain >= cap - 0.5) return "full";
  return remain + def.durationSec > cap ? "partial" : "none";
}

/** 一条生效中的状态:内容定义(带名字 / 图标)+ 实例 + 还剩多少秒 */
export interface ActiveBuff {
  def: BuffDef;
  instance: BuffInstance;
  remainingSec: number;
}

/**
 * 此刻真正生效的状态(顺序即实例顺序):过期的散掉、认不出的跳过,每条带上定义与剩余秒数。
 * 属性汇总、"还在不在"与界面胶囊都用它 —— 与库的 `active` 同一判据。
 */
export function activeBuffsOf(list: readonly BuffInstance[], now: number): ActiveBuff[] {
  const out: ActiveBuff[] = [];
  for (const view of BUFFS_SYSTEM.active(toEngine(list), now)) {
    const def = buffDef(view.def.id);
    if (def) {
      out.push({
        def,
        instance: { defId: view.instance.id, endsAt: view.instance.endsAt },
        remainingSec: view.remainingSec,
      });
    }
  }
  return out;
}
