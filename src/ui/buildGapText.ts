import { formatPercent } from "@/utils/format";

/**
 * 流派契合缺口：不为正缺口显示「尚差 0%」。
 * 先看一位小数；仍舍入成 0 的极小缺口写「<0.1%」，其余沿用整数百分比。
 */
export function buildGapPercent(gap: number): string {
  const g = Math.max(0, gap);
  if (g <= 0) return "0%";
  if (formatPercent(g, 0) !== "0%") return formatPercent(g, 0);
  const one = formatPercent(g, 1);
  return one === "0.0%" || one === "0%" ? "<0.1%" : one;
}
