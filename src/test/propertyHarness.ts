/**
 * 属性测试的最小装置 —— 固定种子、可复现、失败时给种子与最小反例。
 *
 * 本仓已有 `src/utils/random.ts` 的 `mulberry32`,这里不另造随机源:
 * 同一个属性名 + 同一个基础种子得到同一串输入,故单独重跑该文件即可复现。
 *
 * ## 为什么不用 fast-check
 *
 * 本目录的约定是**不新增依赖**(package.json 不在本任务范围)。装置只保留三件事:
 *
 *   ① 种子化生成 —— `mulberry32(基础种子)` 逐次喂给 `gen`;
 *   ② 判别 —— `check` 返回 null 表示通过,返回字符串表示失败原因;
 *   ③ 收缩 —— `shrink` 给出「更小」的候选,反复取第一个仍然失败的,直到不动。
 *
 * 失败信息里同时给出**原始反例**与**收缩后的反例**、种子、第几次运行与原因。
 * 种子固定,故把 `runs` 调大不会改变第 N 次失败的输入。
 */

import { mulberry32 } from "@/utils/random";

export interface PropertyOptions<T> {
  /** 属性名(也参与种子派生) */
  name: string;
  /** 生成一次输入;rng 是固定种子的 mulberry32 */
  gen: (rng: () => number) => T;
  /** 返回 null = 通过;返回字符串 = 失败原因 */
  check: (input: T) => string | null;
  /** 可选:给出更小的候选;装置会反复收缩直到不动 */
  shrink?: (input: T, stillFails: (candidate: T) => boolean) => T[];
  /** 运行次数,默认 60 */
  runs?: number;
  /** 基础种子,默认由属性名派生(固定) */
  seed?: number;
}

export interface Counterexample<T> {
  seed: number;
  run: number;
  input: T;
  minimal: T;
  reason: string;
}

/** 稳定字符串散列 —— 属性名 → 基础种子;同名每次一样 */
function seedOfName(name: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < name.length; i += 1) {
    h = Math.imul(h ^ name.charCodeAt(i), 0x01000193);
  }
  return h >>> 0;
}

/** 找反例;找不到返回 null。纯函数,不依赖测试框架。 */
function findCounterexample<T>(opts: PropertyOptions<T>): Counterexample<T> | null {
  const seed = opts.seed ?? seedOfName(opts.name);
  const runs = opts.runs ?? 60;
  const rng = mulberry32(seed);
  for (let run = 0; run < runs; run += 1) {
    const input = opts.gen(rng);
    const reason = opts.check(input);
    if (reason === null) continue;
    let minimal = input;
    if (opts.shrink) {
      const stillFails = (candidate: T): boolean => opts.check(candidate) !== null;
      for (let step = 0; step < 128; step += 1) {
        const candidates = opts.shrink(minimal, stillFails);
        if (candidates.length === 0) break;
        minimal = candidates[0]!;
      }
    }
    return { seed, run, input, minimal, reason };
  }
  return null;
}

/** 失败信息统一格式 —— 种子、运行序号、原始/最小反例、原因都在里面 */
function formatCounterexample<T>(name: string, c: Counterexample<T>): string {
  const show = (v: unknown): string => {
    try {
      return JSON.stringify(v, (_k, value) => (value === undefined ? "«undefined»" : value));
    } catch {
      return String(v);
    }
  };
  return [
    `属性失败:${name}`,
    `种子:${c.seed}(mulberry32) · 第 ${c.run + 1} 次输入`,
    `反例:${show(c.input)}`,
    `最小反例:${show(c.minimal)}`,
    `原因:${c.reason}`,
    `复现:cd /workspace/xian && bun run test -- src/core/property`,
  ].join("\n");
}

/** 断言属性成立;失败时抛出带种子与最小反例的错误。 */
export function assertProperty<T>(opts: PropertyOptions<T>): void {
  const failure = findCounterexample(opts);
  if (failure) throw new Error(formatCounterexample(opts.name, failure));
}

/** [min, max] 闭区间整数 */
export function int(rng: () => number, min: number, max: number): number {
  return Math.floor(rng() * (max - min + 1)) + min;
}

/** [min, max) 浮点数 */
export function float(rng: () => number, min: number, max: number): number {
  return rng() * (max - min) + min;
}

/** 从数组里取一项(空数组调用方保证不会发生) */
export function pick<T>(rng: () => number, arr: readonly T[]): T {
  return arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))]!;
}

/** 布尔 */
export function bool(rng: () => number): boolean {
  return rng() < 0.5;
}

/**
 * 数值收缩:把每个数字字段向「更小 / 更接近边界」的方向试一遍。
 *
 * 只处理扁平的 `Record<string, number>` 输入;数组类属性各自写自己的收缩。
 * 顺序固定(按 keys 给定顺序、每个字段先 0 后减半),故最小反例可复现。
 */
export function shrinkNumbers<T>(
  input: T,
  keys: readonly (keyof T)[],
  stillFails: (candidate: T) => boolean,
): T[] {
  const out: T[] = [];
  for (const key of keys) {
    const value = input[key] as unknown;
    if (typeof value !== "number" || !Number.isFinite(value) || value === 0) continue;
    const candidates = [0, Math.trunc(value / 2), value - 1, value - 0.5].filter(
      (v) => Number.isFinite(v) && v !== value,
    );
    for (const candidate of candidates) {
      const next = { ...(input as object), [key]: candidate } as T;
      if (stillFails(next)) out.push(next);
    }
  }
  return out;
}
