/**
 * 坏档里的道号 —— `sanitize()` 修了十几个字段，不许唯独漏掉 name。
 *
 * ## 历史缺陷（commit 7edef765）
 *
 * 往存档里塞 `name: 12345`，顶栏照原样印出「玄一 12345 炼气·一层」；
 * 对象进来印成 `[object Object]`；超长串把顶栏顶穿（`setName` 裁到
 * `PLAYER_NAME_MAX`，读档这条路不裁）。修复在 `sanitize()` 里把 name 规整成
 * 字符串、去空白、裁长度；坏值回落到默认道号而不是空串。
 *
 * 旧实现不碰 name：数字 / 对象 / 超长串原样留在 store 里，本属性当场红。
 */
import { describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { usePlayerStore, PLAYER_NAME_MAX } from "@/stores/player";
import { assertProperty, pick } from "@/test/propertyHarness";

interface NameCase {
  raw: unknown;
  label: string;
}

const CASES: NameCase[] = [
  { raw: 12345, label: "数字" },
  { raw: null, label: "null" },
  { raw: undefined, label: "undefined" },
  { raw: true, label: "布尔" },
  { raw: {}, label: "对象" },
  { raw: ["道", "号"], label: "数组" },
  { raw: "   ", label: "全空白" },
  { raw: "\t\n ", label: "控制字符" },
  { raw: "白 云", label: "合法名" },
  { raw: "  白 云  ", label: "带首尾空白" },
  { raw: "x".repeat(PLAYER_NAME_MAX + 40), label: "超长串" },
  { raw: "道".repeat(PLAYER_NAME_MAX), label: "恰好上限" },
];

describe("坏档 · 道号 sanitize", () => {
  it("随机坏值：sanitize 后一定是非空、不超长的字符串（旧实现：原样保留）", () => {
    expect(() =>
      assertProperty<NameCase>({
        name: "player.sanitize 道号形",
        runs: 36,
        gen: (rng) => pick(rng, CASES),
        check: ({ raw, label }) => {
          setActivePinia(createPinia());
          const player = usePlayerStore();
          const fallback = player.name;
          (player as unknown as { name: unknown }).name = raw;
          player.sanitize();
          const got = player.name;
          const trimmed = typeof raw === "string" ? raw.trim() : "";
          const expected = trimmed ? trimmed.slice(0, PLAYER_NAME_MAX) : fallback;
          if (typeof got !== "string") {
            return (
              `${label}（${JSON.stringify(raw)}）进来后，name 仍不是字符串` +
              `（实际 ${typeof got}）—— 顶栏会把它当**真名**印出去`
            );
          }
          if (got.length === 0) return `${label} 进来后道号变成空串 —— 顶栏那一格会塌掉`;
          if (got.length > PLAYER_NAME_MAX) {
            return `${label} 进来后道号 ${got.length} 字，超过上限 ${PLAYER_NAME_MAX} —— 会把顶栏顶穿`;
          }
          if (got !== expected) {
            return `${label}（${JSON.stringify(raw)}）应规整成「${expected}」，实际「${got}」`;
          }
          if (!trimmed && got !== fallback) {
            return `坏值没有回落到默认道号「${fallback}」`;
          }
          return null;
        },
      }),
    ).not.toThrow();
  });
});
