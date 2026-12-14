/**
 * 大道熔真 —— 引擎侧接线。
 *
 * ## 为什么单独一个文件
 *
 * `core/` 有一条分层纪律:core 模块对 store 的依赖要逐一点名,且**只许减**
 * (`core/layeringAudit.spec` 守着)。熔真的**算法**是纯的(折算率、余数累积、
 * 多久出一枚),不该为了读两个 store 就把一个新名字加进那份名单。
 *
 * 故拆成两半:
 *   · `core/apexCultivation` —— 纯函数,不 import 任何 store,可直接测;
 *   · 本文件 —— 唯一一处把「这一拍修为」接到「哪个 store 收钱」上的地方。
 *
 * 这也让三处调用点(在线心跳、离线折算、逐场历练)只认一个入口,不必各自
 * 判断满级 —— 判断只在这里做一次。
 */
import { usePlayerStore } from "@/stores/player";
import { useEndgameStore } from "@/stores/endgame";
import { notify } from "@/core/notify";
import { apexCultivationTick, apexQiTick } from "@/core/apexCultivation";
import { formatGN } from "@/utils/format";
import { toNum } from "@/utils/gnum";
import type { GNum } from "@/types";

/**
 * 引擎侧入口:满级就让这一拍修为走熔炉,否则照常涨。
 *
 * 与 `player.gainExp` 是**二选一**:同一笔修为要么进 `exp`(未满级),
 * 要么进道源(已满级),不会两边都记 —— 否则一份修为换两份产出。
 *
 * 入参是 GNum(与 `gainExp` 同一个形状),三处调用点(在线心跳、离线折算、
 * 逐场历练)都直接换掉 `player.gainExp(...)` 即可,不必各自判断满级。
 */
export function routeCultGain(gained: GNum): void {
  const player = usePlayerStore();
  if (!player.atMaxRealm) {
    player.gainExp(gained);
    return;
  }
  // 满级之后:这一拍修为就地入炉。定标用当前境界的修为需求(与进度条同一份)
  const expReq = toNum(player.expReq);
  const daoSource = apexCultivationTick(toNum(gained), expReq);
  if (daoSource <= 0) return;
  useEndgameStore().addDaoSource(daoSource);
  /*
   * 通报走 formatGN,并且**只在真的熔出一枚时说** —— 每秒弹一次提示会把
   * 整个屏幕糊住。这里 22 天才一枚,频率天然够低。
   */
  notify(`大道熔真:这一炉余修炼作道源 +${formatGN(daoSource)}`, "success");
}

/**
 * 满级之后:灵气**存满溢出**的那部分也入炉。
 *
 * 为什么只在存满时算:未满级时灵气是给突破与疗伤用的资源,把它算成产出等于
 * 凭空多给一份 —— 同一笔灵气会既付掉突破、又换成道源。只有满级之后、
 * `qiBankCap` 已经顶住,新回的那些灵气才是**真的没有去处**。
 *
 * 入参是「这一拍本来回了多少」,不是前后差值 —— 存满之后 `setQi` 会把值
 * 钳在同一个数上,差值恒为 0(第一版就是这么写的,于是**永远产不出**,
 * 而单测如果只验「没存满时不产」还会全绿)。
 *
 * **这一拍跨过 bank 顶时会自己算出「填满之后还剩多少」**:在线每拍只差
 * 最后一点点时,`setQi` 会把这一拍超出容量的零头直接钳掉;离线整段
 * (`core/offline` 一次传 `regen = 速率 × 离线秒数`)更是只有开局那个值可判 ——
 * 若仍按「开局未满 → 整段不产」,离线归来的灵气会先被填满、后面几十小时的
 * 溢出却一枚道源也不入炉(同一段时长,开着页面与关掉页面两种结果)。
 * 故溢出量取 `max(0, before + regen − bankCap)`:未满级早退不变、已满级
 * 逐拍口径不变,只有「本拍/本段刚好跨过上限」这一档从 0 变成真实溢出。
 *
 * 与修为那条同一个入口(引擎心跳),不另起计时线。
 *
 * @param before 这一拍之前的灵气
 * @param regen  这一拍本该回多少
 */
export function routeQiGain(before: number, regen: number): void {
  const player = usePlayerStore();
  if (!player.atMaxRealm) return;
  if (!Number.isFinite(regen) || regen <= 0) return;
  if (!Number.isFinite(before)) return;
  const bankCap = player.qiBankCapValue;
  // 只有越过 `qiBankCap` 的那部分才是真溢出 —— 未满的那一截还留着疗伤。
  // 夹上界 `regen`:坏档若把 `before` 留在 bank 顶之上,也不许多算这一段的回复量之外的灵气。
  const overflow = Math.min(regen, Math.max(0, before + regen - bankCap));
  if (overflow <= 0) return;
  // 分母取 `qiBankCap`(灵气真正的天花板),不是标称容量 —— 后者差一个数量级
  const daoSource = apexQiTick(overflow, bankCap);
  if (daoSource <= 0) return;
  useEndgameStore().addDaoSource(daoSource);
  notify(`大道熔真:灵气满溢炼作道源 +${formatGN(daoSource)}`, "success");
}
