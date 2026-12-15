/**
 * 减少动效的统一判据：设置页开关或系统 `prefers-reduced-motion`，任一为真即算。
 *
 * CSS 的 `.reduce-motion *` 只压得住 App 外壳的后代；Teleport 到 body 的浮层与
 * JS 驱动的开场演出必须自己来问这一句（第十二轮审计 D1/D2）。
 */
export function reducedMotionActive(reduceSetting: boolean): boolean {
  if (reduceSetting) return true;
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}
