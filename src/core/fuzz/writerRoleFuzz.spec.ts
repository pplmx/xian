/**
 * 多标签 / 单写者席位 · 反例搜猎（第十六组第三个模块）
 *
 * ## 为什么是这一组
 *
 * 「设置 / 音频 / 多标签」里，前两样已被 `settingsBoolFuzz.spec` 搜过（七个布尔开关、
 * 音量坏值、`soundDesk` 四组合、`noteBeats`）；**多标签**这一侧只有
 * `singleWriter.spec` 的八个手写样例，它们按「浏览器会怎么答」分条写，却没有把
 * 「答的时机」当输入：回调早到 / 迟到 / 卡住 / 超时后才到 / 丢弃，配上
 * `saveWriterFree` 的 `query` 坏形状。这一组换成时机矩阵对拍参考模型。
 *
 * ## 输入空间
 *
 * ```text
 *   locks.request 的回调   同步 granted / 同步 null / 100ms 后 null / 超时后 null /
 *                         超时后 granted / 永不回调 / 没有 LockManager
 *   locks.query 的答复     held 有/无本锁 · pending 有/无本锁 · 空对象 · 键缺失 · 炸 / 没有 query
 *   判定之后             reader 不许翻回 writer；迟到结论必须连写盘一起封掉
 * ```
 *
 * ## 边界（不是缺陷，登记为 B41）
 *
 * 迟到的只读翻转只完成了一半收尾：`blockSaveWrites()` 封住了盘（不会两页互相覆盖），
 * 但 `App.vue` 的 `saveReader` 是**挂载时读一次**——挂载后才翻成只读的页面仍会跑
 * 引擎心跳（内存数字往前走、盘上一片不写），也不会启动「另一处已关闭」的 3 秒探测。
 * 可达性依赖 `locks.request` 回调晚于 500ms 才回（模块注释自己承认这会发生）。
 * 修复落点：`App.vue` 里把「只读分支」改成 `watch(saveReader, …)`，翻转后
 * `engine.stop()` + 起 `writerWatch`。本轮只登记，不动产品。
 *
 * ## 误报排除
 *
 * - **没有 LockManager 时 fail-open**（照旧能写）是文件头写明的取舍，不是漏判。
 * - **问不出席位就答 false**（宁可不提示也不让玩家白刷新）同理。
 * - `query()` 返回 `{held: undefined}` 时代码用 `?? []` 兜住，不抛 —— 已覆盖。
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { readSource } from "@/test/readSource";
import {
  SAVE_WRITER_LOCK,
  acquireSaveWriterRole,
  resetSaveReader,
  saveReader,
  saveWriterFree,
  type LockLike,
} from "@/core/singleWriter";
import type { ExportPayload } from "@/utils/storage";

type LockCallback = (lock: unknown) => Promise<void> | void;

/** 一把「受理请求但先扣着回调」的锁 —— 由用例决定它什么时候、以什么结论答复 */
function heldLocks(): {
  locks: LockLike;
  answer: (lock: unknown) => void;
  asked: () => boolean;
} {
  let callback: LockCallback | undefined;
  return {
    locks: {
      request: (_name, _options, cb) => {
        callback = cb;
        return Promise.resolve(null);
      },
    },
    answer: (lock) => {
      expect(callback, "acquireSaveWriterRole 根本没向锁服务请求").toBeTypeOf("function");
      void callback!(lock);
    },
    asked: () => callback !== undefined,
  };
}

/** 等微任务与假时钟上的队列一起排空 */
async function settle(ms = 0): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
}

afterEach(() => {
  resetSaveReader();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("写者席位 · 回调时机的矩阵", () => {
  it("同步 granted：本页是写者", async () => {
    const locks: LockLike = {
      request: async (_name, _options, cb) => {
        await cb({ name: SAVE_WRITER_LOCK });
      },
    };
    expect(await acquireSaveWriterRole(locks)).toBe(true);
    expect(saveReader.value).toBe(false);
  });

  it("同步 null：本页只读", async () => {
    const locks: LockLike = {
      request: async (_name, _options, cb) => {
        await cb(null);
      },
    };
    expect(await acquireSaveWriterRole(locks)).toBe(false);
    expect(saveReader.value).toBe(true);
  });

  it("100ms 后 null（超时之前）：等结论，不提前按写者放行", async () => {
    vi.useFakeTimers();
    const { locks, answer } = heldLocks();
    let result: boolean | undefined;
    void acquireSaveWriterRole(locks).then((value) => {
      result = value;
    });
    await settle(100);
    expect(result, "结论还没来就提前放行").toBeUndefined();

    answer(null);
    await settle(0);
    expect(result).toBe(false);
    expect(saveReader.value).toBe(true);
  });

  it("超时后 granted：按 fail-open 先当写者，迟到的好消息不改结论", async () => {
    vi.useFakeTimers();
    const { locks, answer } = heldLocks();
    let result: boolean | undefined;
    void acquireSaveWriterRole(locks).then((value) => {
      result = value;
    });
    await settle(800);
    expect(result, "超时后没 fail-open —— 启动会挂在锁上").toBe(true);
    expect(saveReader.value).toBe(false);

    answer({ name: SAVE_WRITER_LOCK });
    await settle(0);
    expect(saveReader.value, "迟到的 granted 把写者翻成了只读").toBe(false);
    expect(result).toBe(true);
  });

  it("超时后 null：先把结论收回成只读，且不许再翻回写者", async () => {
    vi.useFakeTimers();
    const { locks, answer } = heldLocks();
    let result: boolean | undefined;
    void acquireSaveWriterRole(locks).then((value) => {
      result = value;
    });
    await settle(800);
    expect(result).toBe(true);
    expect(saveReader.value, "此刻还不是只读（fail-open 的代价）").toBe(false);

    answer(null);
    await settle(0);
    expect(saveReader.value, "迟到的 null 没把写者身份收回来 —— 两页会各写各的").toBe(true);

    await settle(10_000);
    expect(saveReader.value, "只读结论被后续时钟/微任务翻回写者").toBe(true);
    expect(result).toBe(true);
  });

  it("永不回调：500ms 后按写者处理，不把启动挂死", async () => {
    vi.useFakeTimers();
    const stuck: LockLike = { request: () => new Promise(() => undefined) };
    let result: boolean | undefined;
    void acquireSaveWriterRole(stuck).then((value) => {
      result = value;
    });
    await settle(499);
    expect(result).toBeUndefined();
    await settle(2);
    expect(result, "探测卡住时没有 fail-open").toBe(true);
    expect(saveReader.value).toBe(false);
  });

  it("没有 LockManager：fail-open（老内核照旧能玩）", async () => {
    expect(await acquireSaveWriterRole(undefined)).toBe(true);
    expect(saveReader.value).toBe(false);
  });
});

describe("席位空出探测 · query 的坏形状", () => {
  it("持锁 / 排队都算没空出来；别的锁与键缺失不影响", async () => {
    const cases: readonly [{ [key: string]: unknown }, boolean][] = [
      [{ held: [{ name: SAVE_WRITER_LOCK }], pending: [] }, false],
      [{ held: [], pending: [{ name: SAVE_WRITER_LOCK }] }, false],
      [{ held: [{ name: SAVE_WRITER_LOCK }], pending: [{ name: SAVE_WRITER_LOCK }] }, false],
      [{ held: [{ name: "someone-else" }], pending: [] }, true],
      [{ held: [], pending: [] }, true],
      [{}, true],
      [{ held: undefined, pending: undefined }, true],
      [{ held: [{ name: SAVE_WRITER_LOCK }, { name: SAVE_WRITER_LOCK }] }, false],
    ];
    for (const [reply, free] of cases) {
      const locks = { request: async () => null, query: async () => reply } as LockLike;
      expect(await saveWriterFree(locks), `${JSON.stringify(reply)} 的结论不对`).toBe(free);
    }
  });

  it("问不出来一律 false —— 不能让玩家白刷新", async () => {
    vi.stubGlobal("navigator", undefined);
    expect(await saveWriterFree(undefined), "没有 LockManager").toBe(false);

    expect(await saveWriterFree({ request: async () => null }), "没有 query").toBe(false);
    expect(
      await saveWriterFree({
        request: async () => null,
        query: async () => {
          throw new Error("query 炸了");
        },
      }),
      "query 抛错",
    ).toBe(false);
    expect(
      await saveWriterFree({
        request: async () => null,
        query: async () => null as never,
      }),
      "query 返回 null",
    ).toBe(false);
  });

  it("固定种子伪随机 held/pending：结论 = 「本锁不在任何一份清单里」", async () => {
    const names = [SAVE_WRITER_LOCK, "someone-else", "", undefined];
    let seed = 0x51a7_e5;
    const next = (): number => {
      seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
      return seed / 2 ** 32;
    };
    const make = (): { name?: string }[] =>
      Array.from({ length: Math.floor(next() * 4) }, () => ({
        name: names[Math.floor(next() * 4)],
      }));
    for (let round = 0; round < 40; round += 1) {
      const held = make();
      const pending = make();
      const expected = ![...held, ...pending].some((l) => l?.name === SAVE_WRITER_LOCK);
      const locks = {
        request: async () => null,
        query: async () => ({ held, pending }),
      } as LockLike;
      expect(await saveWriterFree(locks), `第 ${round} 轮伪造的锁清单结论不对`).toBe(expected);
    }
  });
});

describe("迟到只读的收尾 · 必须连写盘一起封住（不只是翻一个 ref）", () => {
  it("超时后迟到 null：已排队的写入不落盘、导入被拒、清档报失败", async () => {
    /*
     * 用 resetModules 拿一份**全新**的 storage 模块：`writesBlocked` 是模块级单例，
     * 没有复位钩子（产品里一页只翻一次只读），直接拔静态实例会污染别的用例。
     */
    vi.resetModules();
    vi.useFakeTimers();
    const disk = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => disk.get(k) ?? null,
      setItem: (k: string, v: string) => void disk.set(k, v),
      removeItem: (k: string) => void disk.delete(k),
      clear: () => disk.clear(),
      key: () => null,
      length: 0,
    });

    const storage = await import("@/utils/storage");
    const writer = await import("@/core/singleWriter");
    const blocked: string[] = [];
    storage.onBlockedSaveWrite((key) => blocked.push(key));

    const { locks, answer } = heldLocks();
    let result: boolean | undefined;
    void writer.acquireSaveWriterRole(locks).then((value) => {
      result = value;
    });
    await settle(800);
    expect(result).toBe(true);

    const key = storage.storageKey("game");
    // 超时 fail-open 之后、迟到结论之前，玩家已经操作了一笔（进了待写队列）
    storage.persistConfig("game").storage.setItem(key, "{}");
    expect(disk.has(key), "写者页的写入本来就该等 5 秒批刷").toBe(false);

    answer(null);
    await settle(0);
    expect(writer.saveReader.value).toBe(true);

    // 队列必须被丢弃：否则 5 秒后的批刷会把只读页的旧状态盖到写者档上
    await settle(6000);
    expect(disk.has(key), "迟到只读之后，已排队的写入还是落盘了").toBe(false);

    // 之后的直写路径（导入/清档）同样不许绕过
    storage.persistConfig("player").storage.setItem(storage.storageKey("player"), "{}");
    expect(disk.has(storage.storageKey("player"))).toBe(false);
    expect(blocked.length, "拦下写入却没通报 —— 玩家不知道这一步没保存").toBeGreaterThan(0);
    expect(storage.clearAllSave(), "只读页清档返回了成功").toBe(false);
    expect(() => storage.applyImportPayload({} as ExportPayload)).toThrow(/只读/);
  });
});

describe("B41：迟到只读在 App 侧补收尾", () => {
  it("watch(saveReader) 翻只读后停引擎、补修形并起席位探测", () => {
    const app = readSource("src/App.vue");
    expect(app, "App 仍只读一次 saveReader").toContain("watch(saveReader");
    const at = app.indexOf("function onLateReadonly");
    expect(at, "找不到迟到只读的收尾函数").toBeGreaterThan(0);
    const body = app.slice(at, at + 400);
    expect(body).toContain("engine.stop()");
    expect(body).toContain("repairReaderSaveShape()");
    expect(body).toContain("startWriterWatch()");
    expect(app, "只读页未起席位探测").toContain("startWriterWatch()");
  });
});
