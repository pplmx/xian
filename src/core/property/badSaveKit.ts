/**
 * 坏档属性 spec 的共用小工具 —— 只收「与具体字段无关」的传动，不含断言。
 *
 * 收：复位 pinia 建 store、`try { store.sanitize() } catch` 转成一句失败原因、
 * 「非负整数 / 有限数」几句固定文案的判词。断言（`expect`）、种子、`runs`、
 * 坏值池、收缩候选、每条失败原因的正文都留在各文件；夹具不替调用方断言。
 */
import { resetPinia } from "@/test/specKit";

/** 收缩器签名 —— 与 `propertyHarness` 的 `shrink` 同一口径，省掉每个函数四行签名 */
export type Shrink<T> = (input: T, stillFails: (candidate: T) => boolean) => T[];

/** 复位 pinia → 建 store → 按 `setup` 灌坏值 → 修形；抛错返回失败原因，否则返回 store */
export function sanitize<S extends { sanitize(): void }>(
  use: () => S,
  prefix: string,
  setup: (store: S) => void,
): S | string {
  resetPinia();
  const store = use();
  setup(store);
  try {
    store.sanitize();
  } catch (e) {
    return `${prefix} —— ${(e as Error).message}`;
  }
  return store;
}

/** 跑一段可能抛错的修形 / 消费，抛错时返回 `<prefix> —— <message>`，否则 null */
export function thrown(prefix: string, body: () => void): string | null {
  try {
    body();
  } catch (e) {
    return `${prefix} —— ${(e as Error).message}`;
  }
  return null;
}

/** 非负整数判词 —— 文案与手写分支同形：`<label>=<value> 不是非负整数` */
export function nonNegInt(label: string, value: unknown): string | null {
  return Number.isInteger(value) && (value as number) >= 0
    ? null
    : `${label}=${String(value)} 不是非负整数`;
}

/** 有限数判词 —— 文案与手写分支同形：`<label>=<value> 不是有限数` */
export function finite(label: string, value: unknown): string | null {
  return Number.isFinite(value) ? null : `${label}=${String(value)} 不是有限数`;
}
