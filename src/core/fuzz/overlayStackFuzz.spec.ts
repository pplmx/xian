/**
 * 浮层栈 / Esc / 快捷键让位 · 反例搜猎（第十六组第二个模块）
 *
 * ## 为什么是这一组
 *
 * `src/ui/modalStack.ts` 是「最上面那一层」的唯一出处，两个消费者：BaseModal 的
 * 模块级 Esc 监听、ExitConfirmDialog 的安卓返回键。`modalStack.spec` 守了它的五条
 * 主干（只关最上层 / 空栈 / 不可关挡住下层 / 中间层移除 / 重复移除），但它是**手写
 * 样例**：栈序、可关性、关的时机三者的组合空间没有系统性地走过。这一组换成
 * 「固定种子操作序列 + 参考模型」对拍，再补 Esc 监听的**行为面** —— 后一半此前全是
 * 源码级断言（`uiLayering.spec` 只核「Esc 走 closeTopModal」）。
 *
 * ## 输入空间
 *
 * ```text
 *   栈操作   push / remove(任意层) / 中途改 closable / closeTop × 随机序列
 *   Esc 时机 栈空 / 可关顶层 / 不可关顶层 / 输入法组字中(isComposing) / Safari 末键(keyCode 229)
 *   快捷键   Ctrl·⌘+K 在浮层打开时让位（既有 atlas.spec 已守，这里不重复）
 * ```
 *
 * ## 搜出来的真缺陷（F51，已修）
 *
 * **输入法组字中按 Esc 会把浮层关掉。** BaseModal 的模块级 keydown 只判了
 * `e.key === "Escape"`，没有判 `isComposing`。中文输入法里按 Esc 是取消组字，
 * 浏览器照样派发 keydown（macOS Chrome/Safari：`key:"Escape", isComposing:true`；
 * Safari 的末键还可能以 `isComposing:false, keyCode:229` 派发）。于是玩家在玄枢图
 * 寻册、转世道号、试炼起名这些浮层输入框里取消组字，浮层跟着关掉、草稿一起丢。
 *
 * 同一功能的另一处早有这条口径：`NavigationAtlas.onSearchKeydown` 写着
 * 「中文输入法选字时的回车/方向键属于组合输入，不能拿来翻册」，`docs/design.md:501`
 * 也写同一句 —— 只剩 BaseModal 这处窗口监听漏了。修法是一行前置判断。
 *
 * ## 边界（不是缺陷）
 *
 * - **同一层重复压栈**：模块本身不查重（`BaseModal` 不会重复压：`watch(open)` 只在
 *   变 true 时压一次，变 false / 卸载各移除一次）。外部若真双压，一次 Esc 只关最上面
 *   那一份、另一份会留在栈里让「有浮层」恒为真 —— 这是 API 使用边界，不修模块。
 * - **不可关顶层 + 安卓返回键**：`ExitConfirmDialog` 在 `closeTopModal()` 返回 false
 *   后继续走「回根页 / 开暂别确认」，于是必须作答的结果框（离线归来、突破结果）
 *   上面会再叠一层「暂别修行」。栈的文档说不可关层「挡住这一下返回」—— 两个消费者
 *   对 false 的解释不一致。只在原生返回键上可达（Web 无此键），需真机验证，
 *   本轮登记不修（见 docs/verification/invariants.md 的 B40）。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  closeTopModal,
  hasOpenModal,
  pushModal,
  removeModal,
  type ModalEntry,
} from "@/ui/modalStack";
import { readSource } from "@/test/readSource";
import { stripComments } from "@/test/stripComments";

/** 固定种子 LCG —— 同一份输入序列每次都一样，失败可复算 */
function lcg(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) >>> 0;
    return state / 2 ** 32;
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

/** 本文件压过的层 —— 某条用例中途失败时也要把模块级单例清干净，否则下一条读到别人的栈 */
const tracked: ModalEntry[] = [];
afterEach(() => {
  for (const entry of tracked.splice(0)) removeModal(entry);
});

function track(entry: ModalEntry): ModalEntry {
  pushModal(entry);
  tracked.push(entry);
  return entry;
}

describe("浮层栈 · 随机操作序列对拍参考模型", () => {
  it("栈序、顶层、不可关挡住下层：三条在任意序列下都与模型一致", () => {
    const rand = lcg(0x0f17_5ca1);
    const ROUNDS = 24;
    const OPS = 36;

    for (let round = 0; round < ROUNDS; round += 1) {
      const model: { entry: ModalEntry; closable: boolean }[] = [];
      let synthetic = 0;
      const callCount = (entry: ModalEntry): number =>
        (entry.close as unknown as ReturnType<typeof vi.fn>).mock.calls.length;

      const newEntry = (closable: boolean): ModalEntry => {
        const close = vi.fn();
        const entry: ModalEntry = { closable, close };
        tracked.push(entry);
        return entry;
      };

      for (let step = 0; step < OPS; step += 1) {
        const pick = rand();
        if (pick < 0.42 || model.length === 0) {
          // 压一层：真不可关的 30%（必须作答的结果框）
          const closable = rand() >= 0.3;
          const entry = newEntry(closable);
          pushModal(entry);
          model.push({ entry, closable });
          synthetic += 1;
        } else if (pick < 0.68) {
          const i = Math.floor(rand() * model.length);
          removeModal(model[i]!.entry);
          model.splice(i, 1);
        } else if (pick < 0.82) {
          // 宿主中途改可关性（ModalEntry 的注释明确允许）
          const i = Math.floor(rand() * model.length);
          const closable = rand() < 0.5;
          model[i]!.closable = closable;
          model[i]!.entry.closable = closable;
        } else {
          const top = model[model.length - 1];
          const before = new Map(model.map((m) => [m.entry, callCount(m.entry)]));
          const result = closeTopModal();
          expect(result, `第 ${round} 轮第 ${step} 步：closeTopModal 的返回值与模型不符`).toBe(
            top ? top.closable : false,
          );
          for (const m of model) {
            const expected =
              (before.get(m.entry) ?? 0) + (m.entry === top?.entry && result ? 1 : 0);
            expect(callCount(m.entry), "关到了不是最上面的那一层 —— 玩家会看见别的窗消失").toBe(
              expected,
            );
          }
        }

        expect(hasOpenModal(), "hasOpenModal 与栈的实际长度不符 —— 全局命令的让位会失效").toBe(
          model.length > 0,
        );
        // 关掉的那层由「宿主」负责移除（BaseModal 在 watch(open) 的 false 分支做），
        // 故模型里继续留着它 —— 这也正是「同一层被再关一次」这条路径的输入。
      }

      // 清理：本轮的层全部出栈，栈回到空
      for (const m of model) removeModal(m.entry);
      expect(hasOpenModal()).toBe(false);
      expect(synthetic).toBeGreaterThan(0);
    }
  });

  it("同一层重复移除是幂等的（卸载路径走两次不会少关下面的层）", () => {
    const a: ModalEntry = { closable: true, close: vi.fn() };
    const b: ModalEntry = { closable: true, close: vi.fn() };
    track(a);
    track(b);
    removeModal(b);
    removeModal(b);
    expect(closeTopModal(), "重复移除把下面一层带走了").toBe(true);
    expect(a.close).toHaveBeenCalledTimes(1);
    expect(b.close).not.toHaveBeenCalled();
    removeModal(a);
    expect(hasOpenModal()).toBe(false);
  });

  it("关闭动作里再压一层（确认框套确认框）：新层成为顶层，下一次才轮到它", () => {
    /*
     * 边界：`close` 是宿主回调，完全可能在关闭当口同步打开另一扇浮层。
     * 这里钉的是栈的顺序 —— 新层压在最上面，next Esc 关的是它。
     */
    const inner: ModalEntry = { closable: true, close: vi.fn() };
    const outer: ModalEntry = { closable: true, close: vi.fn() };
    outer.close = vi.fn(() => {
      pushModal(inner);
      tracked.push(inner);
    });
    track(outer);

    expect(closeTopModal()).toBe(true);
    expect(outer.close).toHaveBeenCalledTimes(1);
    expect(inner.close, "关外层时把刚压进来的内层也关了").not.toHaveBeenCalled();
    expect(closeTopModal()).toBe(true);
    expect(inner.close).toHaveBeenCalledTimes(1);
    removeModal(outer);
    removeModal(inner);
  });
});

describe("Esc · 模块级监听的输入空间", () => {
  type EscStack = typeof import("@/ui/modalStack");
  let handler: ((event: KeyboardEvent) => void) | undefined;
  let stack: EscStack;
  let pushed: ModalEntry[] = [];

  beforeEach(async () => {
    handler = undefined;
    pushed = [];
    /*
     * BaseModal 的 keydown 监听挂在**模块 scope**（只许一份，见该文件的注释），
     * 故要在 import 之前把 window 桩好、并重置模块登记，才能拿到这个监听。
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
    for (const entry of pushed) stack.removeModal(entry);
    vi.unstubAllGlobals();
  });

  function push(closable = true): ModalEntry {
    const entry: ModalEntry = { closable, close: vi.fn() };
    stack.pushModal(entry);
    pushed.push(entry);
    return entry;
  }

  function pressEsc(init: { isComposing?: boolean; keyCode?: number; key?: string } = {}): {
    event: { preventDefault: ReturnType<typeof vi.fn> };
  } {
    expect(handler, "BaseModal 的模块级 Esc 监听没有注册 —— 判据失效").toBeTypeOf("function");
    const preventDefault = vi.fn();
    const event = {
      key: "Escape",
      isComposing: false,
      keyCode: 27,
      preventDefault,
      ...init,
    } as unknown as KeyboardEvent;
    handler!(event);
    return { event: { preventDefault } };
  }

  it("普通 Esc：关最上面那层，并 preventDefault（浏览器不再吃这一下）", () => {
    const lower = push();
    const upper = push();
    const { event } = pressEsc();
    expect(upper.close).toHaveBeenCalledTimes(1);
    expect(lower.close).not.toHaveBeenCalled();
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
  });

  it("栈空 / 顶层不可关：让回浏览器，不 preventDefault", () => {
    expect(pressEsc().event.preventDefault, "栈空时空按 Esc 被吞了").not.toHaveBeenCalled();

    const blocked = push(false);
    expect(pressEsc().event.preventDefault).not.toHaveBeenCalled();
    expect(blocked.close, "不可关的层被 Esc 关了").not.toHaveBeenCalled();
  });

  it("输入法组字中的 Esc 属于输入法：不关浮层、不 preventDefault（F51 回归）", () => {
    /*
     * macOS Chrome/Safari：取消组字的 Esc 以 key:"Escape", isComposing:true 派发。
     * 不挡这一下，玄枢图/转世道号/试炼起名这些输入框里取消组字会把浮层一起关掉。
     */
    const entry = push();
    const { event } = pressEsc({ isComposing: true });
    expect(entry.close, "组字中的 Esc 把浮层关了 —— 输入的草稿跟着丢").not.toHaveBeenCalled();
    expect(event.preventDefault).not.toHaveBeenCalled();

    // 组字结束之后，同一枚 Esc 才轮到浮层
    const after = pressEsc({ isComposing: false });
    expect(entry.close).toHaveBeenCalledTimes(1);
    expect(after.event.preventDefault).toHaveBeenCalledTimes(1);
  });

  it("Safari 的末键口径（isComposing=false, keyCode 229）同样让给输入法（F51 回归）", () => {
    const entry = push();
    const { event } = pressEsc({ isComposing: false, keyCode: 229 });
    expect(entry.close, "keyCode 229 的 Esc 仍被当成关窗命令").not.toHaveBeenCalled();
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it("非 Esc 键完全不管", () => {
    const entry = push();
    pressEsc({ key: "Enter" });
    pressEsc({ key: "Process" });
    expect(entry.close).not.toHaveBeenCalled();
  });

  it("同一条 compose 口径：浮层 Esc 与寻册输入框必须读同一件事（源码层）", () => {
    /*
     * 行为用例只能证明「现在挡了」。这一条守两处**同源**：哪天有人把 BaseModal 的
     * 判断删掉、或把寻册的 isComposing 删掉，两处口径就分家了 —— 而它们服务的是
     * 同一个输入框（玄枢图搜索框就在 BaseModal 里）。
     */
    const modal = stripComments(readSource("src/components/common/BaseModal.vue"));
    expect(modal, "BaseModal 的 Esc 不判 isComposing —— 组字中会关浮层").toContain("isComposing");
    expect(modal, "Safari 末键的 229 口径丢了").toMatch(/keyCode\s*===\s*229/);

    const atlas = stripComments(readSource("src/components/common/NavigationAtlas.vue"));
    expect(atlas, "寻册输入框不再让字给输入法 —— 回车/方向键会抢作翻册").toContain(
      "event.isComposing",
    );
  });
});
