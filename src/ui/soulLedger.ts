/**
 * 器魂账的零态出口 —— 「可凝」的分母会归零，分式不能照拼。
 *
 * ## 复现（第七轮第 55 节）
 *
 * 真仙后开册，把最后一件可凝法器入炉（`refineEquipment` 明确「原器即毁」）
 * 或把行囊里的法器全部上锁 / 穿戴：`soulOverview` 给 `refinableCount = 0`，
 * 而卷首 fact 与账格 total 直拼它，屏上出现：
 *
 * ```text
 *   散 0 缕 · 凝 0/0 件        ← 章首
 *   凝 · 可凝 · 0/0 · 件       ← 账格（LedgerTally 的 hasTotal 只把空串当「没有分母」）
 * ```
 *
 * 同页另三处（门径摘要、凝炼台正文、账格 detail）都已按 `refinableCount > 0`
 * 分支过 —— 这里把同一条口径收成两个纯函数，视图不再各写一遍：
 * 可凝为 0 时章首只报闲置数，账格的 `total` 传空串交给 `LedgerTally` 隐藏分母。
 */

interface RefineCounts {
  affordableRefines: number;
  refinableCount: number;
}

/** 非有限值 / 负数一律按 0 —— 坏档不该在卷首拼出 `NaN/3` 这种值 */
function count(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

/** 卷首那一句「散 N 缕 · 凝 N/M 件」；可凝为 0 时不拼分母，也不说「暂无」以外的话。 */
export function soulGatewayFact(idleCount: number, overview: RefineCounts): string {
  const idle = count(idleCount);
  const refinable = count(overview.refinableCount);
  if (refinable <= 0) return `散 ${idle} 缕 · 暂无可凝`;
  return `散 ${idle} 缕 · 凝 ${count(overview.affordableRefines)}/${refinable} 件`;
}

/**
 * 账格 `total` —— 0 时给空串。
 *
 * 空串是 `LedgerTally` 认的「没有分母」（`hasTotal = total !== ""`），
 * 于是这一格只报「可凝 0 件」+ detail「行囊暂无带形意的法器」，不出现 `/0`。
 */
export function soulRefineTallyTotal(refinableCount: number): number | "" {
  const refinable = count(refinableCount);
  return refinable > 0 ? refinable : "";
}
