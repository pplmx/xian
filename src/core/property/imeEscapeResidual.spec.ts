/**
 * 浮层 · 输入法组字中的 Esc 不关浮层（F51 属性化）
 *
 * ## 为什么把固定样例改写成属性
 *
 * 反例搜猎（`src/core/fuzz/overlayStackFuzz.spec.ts`）用两组手挑事件
 * （`isComposing: true` 与 Safari 的 `keyCode: 229`）钉过这条修复。本文件把
 * 「栈深 × 顶层可关性 × 按键 × 组字状态」摊成固定种子的属性：期望值由
 * `modalStack` 的公开契约现算，按键则遍历普通键 / 普通 Esc / 两种输入法事件。
 *
 * ## 旧实现为什么红
 *
 * 旧 `BaseModal` 的模块级 keydown 只判 `e.key === "Escape"`，没有前置的
 * `e.isComposing || e.keyCode === 229`。中文输入法里按 Esc 是取消组字（草稿还没
 * 上屏），浏览器照样派发 keydown —— 于是浮层跟着关掉、输入一起丢。本属性的
 * 随机输入里只要出现「组字中 + 栈非空 + 顶层可关」（生成器保证会走到），
 * 旧实现就关掉了顶层并 `preventDefault`，与「让给输入法」的期望当场不符。
 *
 * ## 口径
 *
 * - 组字中的任何键都不许动浮层、也不许吞掉浏览器的默认行为；
 * - 非 Esc 键不管；
 * - 普通 Esc：只关最上面那一层，可关才 `preventDefault`，栈空 / 顶层不可关则让回浏览器。
 *
 * 期望值按 `closeTopModal()` 返回 `true` 当且仅当关掉了可关的顶层来现算，
 * 不复述某一条手写事件。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { ModalEntry } from "@/ui/modalStack";
import { assertProperty, int, pick } from "@/test/propertyHarness";

interface EscCase {
  stack: { closable: boolean }[];
  key: string;
  isComposing: boolean;
  keyCode: number;
}

const KEYS = ["Escape", "Escape", "Escape", "Enter", "Process", "Esc"] as const;
const KEY_CODES = [27, 27, 27, 0, 13, 229] as const;

let handler: ((event: KeyboardEvent) => void) | undefined;
let stack: typeof import("@/ui/modalStack");

beforeEach(async () => {
  handler = undefined;
  /*
   * BaseModal 的 keydown 监听挂在**模块 scope**（见该文件的注释）；要在 import 之前
   * 把 window 桩好、并重置模块登记，才能拿到这个监听。这与浮层栈 fuzz 同一手法。
   */
  vi.resetModules();
  vi.stubGlobal("window", {
    addEventListener: (type: string, fn: (event: KeyboardEvent) => void) => {
      if (type === "keydown") handler = fn;
    },
  });
  await import("@/components/common/BaseModal.vue");
  stack = await import("@/ui/modalStack");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("浮层 · Esc 的输入法口径", () => {
  it("任意栈形状 × 任意按键：组字中让回输入法，普通 Esc 只关顶层（旧实现：组字中也关）", () => {
    let sawIme = false;
    let sawEscapeClose = false;
    let sawBlocked = false;
    let sawEmpty = false;

    expect(() =>
      assertProperty<EscCase>({
        name: "BaseModal Esc 输入法让位",
        seed: 0x51b0_6c3,
        runs: 60,
        gen: (rng) => {
          const depth = int(rng, 0, 3);
          const stackShape = Array.from({ length: depth }, () => ({ closable: rng() < 0.7 }));
          return {
            stack: stackShape,
            key: pick(rng, KEYS),
            isComposing: rng() < 0.35,
            keyCode: pick(rng, KEY_CODES),
          };
        },
        check: (c) => {
          if (!handler) return "BaseModal 的模块级 Esc 监听没有注册 —— 判据失效";
          const entries: ModalEntry[] = c.stack.map((s) => ({
            closable: s.closable,
            close: vi.fn(),
          }));
          for (const entry of entries) stack.pushModal(entry);

          const preventDefault = vi.fn();
          const event = {
            key: c.key,
            isComposing: c.isComposing,
            keyCode: c.keyCode,
            preventDefault,
          } as unknown as KeyboardEvent;

          try {
            handler(event);

            const ime = c.isComposing || c.keyCode === 229;
            const isEsc = c.key === "Escape";
            const top = entries[entries.length - 1];
            const shouldClose = isEsc && !ime && top !== undefined && top.closable;
            const shouldPrevent = shouldClose;

            if (ime) sawIme = true;
            if (isEsc && !ime) {
              if (!top) sawEmpty = true;
              else if (!top.closable) sawBlocked = true;
              else sawEscapeClose = true;
            }

            if (shouldPrevent !== (preventDefault.mock.calls.length === 1)) {
              return (
                `${JSON.stringify({ key: c.key, isComposing: c.isComposing, keyCode: c.keyCode, stack: c.stack })}：` +
                `preventDefault 应${shouldPrevent ? "" : "不"}发生，实际调用 ${preventDefault.mock.calls.length} 次`
              );
            }

            for (let i = 0; i < entries.length; i += 1) {
              const expected = shouldClose && i === entries.length - 1 ? 1 : 0;
              const actual = (entries[i]!.close as ReturnType<typeof vi.fn>).mock.calls.length;
              if (actual !== expected) {
                return (
                  `${JSON.stringify({ key: c.key, isComposing: c.isComposing, keyCode: c.keyCode, stack: c.stack })}：` +
                  `第 ${i} 层 close 应调用 ${expected} 次，实际 ${actual} 次` +
                  (ime && actual > 0 ? " —— 组字中的 Esc 把浮层关了，草稿一起丢" : "")
                );
              }
            }
            return null;
          } finally {
            for (const entry of entries) stack.removeModal(entry);
          }
        },
        shrink: (c, stillFails) => {
          const out: EscCase[] = [];
          for (let i = c.stack.length - 1; i >= 0; i -= 1) {
            const next = { ...c, stack: c.stack.filter((_, j) => j !== i) };
            if (stillFails(next)) out.push(next);
          }
          for (const next of [
            { ...c, key: "Escape" },
            { ...c, isComposing: true },
            { ...c, keyCode: 229 },
            { ...c, keyCode: 27 },
            { ...c, stack: c.stack.map(() => ({ closable: true })) },
          ]) {
            if (stillFails(next)) out.push(next);
          }
          return out;
        },
      }),
    ).not.toThrow();

    expect(sawIme, "随机输入没有一次输入法事件 —— 旧实现的红点没被走到").toBe(true);
    expect(sawEscapeClose, "随机输入没有一次普通 Esc 关掉顶层 —— 正向分支空转").toBe(true);
    expect(sawBlocked, "随机输入没有一次顶层不可关 —— 让回浏览器的分支空转").toBe(true);
    expect(sawEmpty, "随机输入没有一次空栈 —— 空栈分支空转").toBe(true);
  });
});
