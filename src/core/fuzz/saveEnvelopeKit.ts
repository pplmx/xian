/**
 * 整档信封坏形 spec 的共用夹具 —— 只做链路与读数，不替调用方断言。
 *
 * 收：「信封 → `importSaveText` → `bootStores` → 可选旧实现注入 → 逐站修形」、
 * 站失败读数、坏值安全展示、种子化取项、递归扫非有限数。导入是否通过、哪一站失败、
 * 失败文案都是各文件的判据；断言仍留在调用方。坏值池、生成器、种子、阈值不进夹具。
 */
import { bootStores } from "@/test/specKit";
import { resetSaveWorld } from "@/test/fuzzKit";
import { importSaveText } from "@/core/save";
import { sanitizeOfflineInputs } from "@/core/offline";
import { useDiagStore } from "@/stores/diag";

/**
 * 真导入链：信封 → `importSaveText` → `bootStores` → 可选旧实现注入 → 17 站修形。
 * 注入在水合之后、修形之前，与既有 fuzz 同一时序；导入错误原样返回，成功返回 null。
 */
export function importSanitizeAndBoot(
  data: Record<string, unknown>,
  install?: () => void,
): string | null {
  resetSaveWorld();
  const err = importSaveText(
    JSON.stringify({ game: "xuanshu", version: 2, exportedAt: Date.now(), data }),
  );
  if (err !== null) return err;
  bootStores();
  install?.();
  sanitizeOfflineInputs();
  return null;
}

/** `sanitizeOfflineInputs` 里逐站失败的信息（`info === "sanitize.store"` 的那些） */
export function stationErrors(): string[] {
  return useDiagStore()
    .errors.filter((e) => e.info === "sanitize.store")
    .map((e) => e.message);
}

/** 坏值的安全展示：JSON 可能抛（循环引用 / 强制转原始值炸弹） */
export function shown(v: unknown): string {
  try {
    return JSON.stringify(v) ?? String(v);
  } catch {
    return `[${typeof v}]`;
  }
}

/** [0, n) 整数 —— 与 `mulberry32` 的 0..1 输出同口径 */
export function rnd(rng: () => number, n: number): number {
  return Math.floor(rng() * n);
}

/** 从数组里取一项 —— 与 `propertyHarness` 的 `pick` 同口径 */
export function pick<T>(rng: () => number, arr: readonly T[]): T {
  return arr[rnd(rng, arr.length)]!;
}

/** 深拷贝（JSON 口径，与坏档信封同形） */
export function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

/** 递归扫非有限数收进 `out`；`seen` 用于有共享引用的状态图（扫 `$state` 时必须传） */
export function scanNonFinite(
  value: unknown,
  path: string,
  out: string[],
  seen?: Set<unknown>,
): void {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) out.push(path);
    return;
  }
  if (!value || typeof value !== "object") return;
  if (seen) {
    if (seen.has(value)) return;
    seen.add(value);
  }
  if (Array.isArray(value)) {
    value.forEach((v, i) => scanNonFinite(v, `${path}[${i}]`, out, seen));
    return;
  }
  for (const [k, v] of Object.entries(value)) scanNonFinite(v, `${path}.${k}`, out, seen);
}
