/**
 * 宗门 / 道侣 · 道侣意图的坏档修形（F59）与门庭 uid 的坏档边界（B48）（第十九组）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * 道侣线的既有 fuzz 已覆盖两段：`bondSaveFuzz`（`pendingEventId` / `doneEvents` 的
 * 悬空指针，F12）与 `bondFollowupFuzz`（历尽后的读数、殒落后的意图回应）。它们都把
 * `intent` 当作**合法结构**来造；`player.sanitize()` 对 `intent` 的判据也只有两项：
 *
 * ```ts
 * b.intent && Array.isArray(b.intent.sparks) && typeof b.intent.wish === "string"
 *   ? b.intent : null
 * ```
 *
 * 而消费侧读的字段不止这两项：
 *
 * ```text
 *   data/bondIntent.willSpeak   intent.responses.filter(...)
 *   data/bondIntent.respondTo   intent.responses.filter(...)
 *   BondDialog                  intent.responses.length / .map(...)
 * ```
 *
 * 于是一份可导入的坏档（导入门槛只要求 `data.player` 是对象）写 `responses: null`
 * 就能过修形；`speakIntent` 由 `maybeEncounter` 在**每场历练战斗**之后调用，
 * 第 761 行的 `.filter` 当场抛 TypeError，整段战斗结算从那一行中断（F12/F42 同族）。
 *
 * F59 的修法：按「形状不对整块作废」的既有口径（与 `breakthroughPrep` / `divination`
 * 相同），把 intent 的**全部字段**验一遍 —— 任一坏形状（responses 不是数组 / sparks
 * 含未知值 / ripeness 或 raised 非有限数 / settled 非布尔 / wish/line 非字符串）→ 清空，
 * 让她重新酝酿；合法意图原样保留。
 *
 * ## 输入空间
 *
 * ```text
 *   意图：wish/line ∈ {合法串, 缺失, 数字} × sparks ∈ {[], 合法, null, 未知串, 非数组}
 *        × responses ∈ {[], 合法, null, 数字, 字符串, 对象} × ripeness/raised ∈ {0, 有限, NaN, 串}
 *        × settled ∈ {true, false, 1, undefined} × daoluId ∈ {合法, 缺失, 空串}
 *   关系：{met, together} × {在世, 殒落, 已离开} × pending / 无 pending
 * ```
 *
 * 随机 120 组坏/好混合形状，全部走**真导入链路**（`importSaveText` → 水合 →
 * `sanitizeOfflineInputs`），再逐个调用四个消费入口。
 *
 * ## 结论
 *
 * F59 是真缺陷（坏档可达，非正常游玩），已修并留回归；合法意图不被误杀。
 * 宗门（弟子/门庭）这条线复查：F43（`rewardMajor` 夹回境界域）已修，
 * `apprenticeRosterFuzz` 覆盖派活/归来/收徒/坏形状，无新的数值缺口；
 * 只剩一条坏档边界 **B48**：重复 `uid` 原样保留，`dispatch(uid)` 只命中第一位，
 * 第二位在界面列表里与第一位共用同一个 key（登记不修：正常写入口 `nextUid` 不会撞，
 * 且没有资源影响）。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { bootFreshWorld, importSaveAndBoot } from "@/test/fuzzKit";
import { sanitizeOfflineInputs } from "@/core/offline";
import {
  brewingIntent,
  currentBond,
  pendingIntent,
  respondIntent,
  sparkIntent,
  speakIntent,
} from "@/core/daoluService";
import { DAOLU } from "@/data/daolu";
import { mulberry32 } from "@/utils/random";
import { usePlayerStore } from "@/stores/player";
import { useApprenticeStore } from "@/stores/apprentice";

const DAOLU_ID = DAOLU[0]!.id;

function legalBond(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    daoluId: DAOLU_ID,
    stage: "together",
    fate: 40,
    trust: 25,
    accord: 30,
    shared: 1,
    metAt: 1,
    fallen: false,
    departed: false,
    doneEvents: [],
    pendingEventId: null,
    opportunities: 999,
    nextEventAt: 0,
    lastKind: null,
    intentPending: false,
    ...over,
  };
}

function legalIntent(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    daoluId: DAOLU_ID,
    wish: "往北那条路,我想去看看。",
    line: "她忽然停下。",
    ripeness: 2,
    sparks: ["shared"],
    raised: 1,
    responses: [],
    settled: false,
    ...over,
  };
}

/** 走真导入链路：信封 → 落盘 → 重建 store 水合 → 启动修形 */
function importBond(bond: Record<string, unknown>): void {
  const err = importSaveAndBoot({
    game: { started: true },
    player: { major: 10, bond },
  });
  expect(err, "夹具失效：这份信封应通过导入门槛").toBeNull();
  sanitizeOfflineInputs();
}

function expectServicesSafe(): void {
  expect(() => speakIntent(), "speakIntent：每场历练后都会走这一条").not.toThrow();
  expect(() => respondIntent("accept"), "respondIntent：界面上点回应").not.toThrow();
  expect(() => respondIntent("ignore")).not.toThrow();
  expect(() => sparkIntent("shared")).not.toThrow();
  expect(() => pendingIntent()).not.toThrow();
  expect(() => brewingIntent()).not.toThrow();
  expect(() => currentBond()).not.toThrow();
}

beforeEach(bootFreshWorld);

describe("F59 · 意图的坏形状必须在修形时整块作废", () => {
  it("responses:null —— 修形前 speakIntent 抛 TypeError（最小复现）", () => {
    importBond({
      ...legalBond({
        intent: legalIntent({ responses: null }),
        intentPending: false,
      }),
    });
    // 修形后整块作废：宁可她重新酝酿，也不让坏值进消费侧
    expect(usePlayerStore().bond!.intent, "responses=null 未被作废").toBeNull();
    expectServicesSafe();
  });

  it("responses 是数字/字符串/对象，与 sparks 坏形状、NaN 酝酿度一起被作废", () => {
    const shapes: Record<string, unknown>[] = [
      legalIntent({ responses: 3 }),
      legalIntent({ responses: "accept,refuse" }),
      legalIntent({ responses: { accept: true } }),
      legalIntent({ sparks: null }),
      legalIntent({ sparks: [123] as unknown }),
      legalIntent({ sparks: ["not-a-spark"] }),
      legalIntent({ ripeness: Number.NaN }),
      legalIntent({ ripeness: "2" }),
      legalIntent({ raised: Number.POSITIVE_INFINITY }),
      legalIntent({ raised: null }),
      legalIntent({ settled: "false" }),
      legalIntent({ wish: 42 }),
      legalIntent({ line: null }),
      legalIntent({ daoluId: "" }),
    ];
    for (const [index, intent] of shapes.entries()) {
      importBond({ ...legalBond({ intent, intentPending: true }) });
      expect(
        usePlayerStore().bond!.intent,
        `第 ${index} 种坏形状未被作废：${JSON.stringify(intent)}`,
      ).toBeNull();
      // 意图被作废时「待回应」标志必须一起清掉（否则下一枚合法意图一出生就被当成已开口）
      expect(pendingIntent(), `第 ${index} 种坏形状仍被当成待回应`).toBeNull();
      expect(usePlayerStore().bond!.intentPending, "意图已作废但 intentPending 还亮着").toBe(false);
      expectServicesSafe();
    }
  });

  it("守卫：合法意图原样保留（不是把所有旧档都清空）", () => {
    importBond({
      ...legalBond({
        intent: legalIntent({ responses: ["accept", "ignore"], sparks: ["shared", "omen"] }),
        intentPending: true,
      }),
    });
    const intent = usePlayerStore().bond!.intent;
    expect(intent, "合法意图被误杀了").not.toBeNull();
    expect(intent!.responses).toEqual(["accept", "ignore"]);
    expect(intent!.sparks).toEqual(["shared", "omen"]);
    expect(intent!.ripeness).toBe(2);

    // 合法意图仍可回应：回应记进 responses、待回应标志清掉
    const after = respondIntent("refuse");
    expect(after, "合法意图回应失败").not.toBeNull();
    const bond = usePlayerStore().bond!;
    expect(bond.intent!.responses).toEqual(["accept", "ignore", "refuse"]);
    expect(bond.intentPending).toBe(false);
    expectServicesSafe();
  });

  it("随机 120 组坏/好混合形状：修形后要么为空、要么每个字段都合法，消费侧全不抛", () => {
    const r = mulberry32(0x19_0501);
    const RUNS = 120;
    const fails: string[] = [];
    let kept = 0;
    let dropped = 0;

    const anyOf = <T>(arr: readonly T[]): T => arr[Math.floor(r() * arr.length)]!;
    for (let i = 0; i < RUNS; i += 1) {
      // 一半刻意造成合法形状：保证「合法意图不许被误杀」这一半真的被测到
      if (r() < 0.5) {
        importBond({
          ...legalBond({
            intent: legalIntent({
              ripeness: 0.5 + r() * 2,
              sparks: [anyOf(["shared", "supported", "crossed", "omen"])],
              responses: [anyOf(["accept", "refuse", "ignore"])],
            }),
            intentPending: anyOf([true, false]),
          }),
        });
        const legal = usePlayerStore().bond?.intent;
        if (!legal) {
          fails.push(`#${i} 合法意图被误杀`);
        } else {
          kept += 1;
        }
        expectServicesSafe();
        continue;
      }
      const shape: Record<string, unknown> = {
        daoluId: anyOf([DAOLU_ID, "", 7, undefined]),
        wish: anyOf(["想去看", "", 42, undefined]),
        line: anyOf(["她忽然停下。", null, 3]),
        ripeness: anyOf([2, 0, Number.NaN, Number.POSITIVE_INFINITY, "2", undefined]),
        sparks: anyOf([[], ["shared"], ["shared", "omen"], null, [42], ["nope"], "shared"]),
        raised: anyOf([0, 3, Number.NaN, -1, "1", undefined]),
        responses: anyOf([[], ["accept"], ["accept", "ignore"], null, 2, "accept", { a: 1 }]),
        settled: anyOf([false, true, 1, "false", undefined]),
      };
      importBond({
        ...legalBond({ intent: shape, intentPending: anyOf([true, false]) }),
      });
      const bond = usePlayerStore().bond;
      if (!bond) {
        fails.push(`#${i} 整份道侣状态被丢了 —— 坏意图不该连坐关系本身`);
        continue;
      }
      const intent = bond.intent;
      if (intent) {
        kept += 1;
        if (typeof intent.wish !== "string" || typeof intent.line !== "string") {
          fails.push(`#${i} 留下了非字符串 wish/line`);
        }
        if (!Array.isArray(intent.sparks) || !Array.isArray(intent.responses)) {
          fails.push(`#${i} 留下了非数组 sparks/responses`);
        } else if (
          !intent.sparks.every((s) => ["shared", "supported", "crossed", "omen"].includes(s)) ||
          !intent.responses.every((x) => ["accept", "refuse", "ignore"].includes(x))
        ) {
          fails.push(`#${i} 留下了非法枚举值`);
        }
        if (!Number.isFinite(intent.ripeness) || intent.ripeness < 0) {
          fails.push(`#${i} 留下了非法 ripeness=${String(intent.ripeness)}`);
        }
        if (!Number.isFinite(intent.raised) || intent.raised < 0) {
          fails.push(`#${i} 留下了非法 raised=${String(intent.raised)}`);
        }
        if (typeof intent.settled !== "boolean") {
          fails.push(`#${i} 留下了非布尔 settled`);
        }
      } else {
        dropped += 1;
      }
      expectServicesSafe();
    }

    expect(fails.slice(0, 6), "随机意图形状修形后仍有坏值").toEqual([]);
    // 防空转：两种结论都必须真的出现过，否则这条用例只测了其中一半
    expect(kept, "一组合法意图都没留下 —— 修形变成了无脑清空").toBeGreaterThan(0);
    expect(dropped, "一组坏形状都没作废 —— 修形没在起作用").toBeGreaterThan(0);
  });
});

describe("B48 边界 · 门庭坏档的重复 uid（未修）", () => {
  it("两条弟子同 uid 都保留：dispatch(uid) 只派得动第一位，第二位没有任何入口", () => {
    const err = importSaveAndBoot({
      game: { started: true },
      player: { major: 5 },
      apprentice: {
        apprentices: [
          { uid: "dup", archId: "ap_lingtong", level: 1, bond: 0, task: null },
          { uid: "dup", archId: "ap_lingtong", level: 1, bond: 0, task: null },
        ],
        rebirthKarma: 0,
      },
    });
    expect(err).toBeNull();
    sanitizeOfflineInputs();
    const store = useApprenticeStore();
    expect(store.apprentices.length, "两条弟子应都还在（坏档不整份丢）").toBe(2);
    expect(
      store.apprentices.map((a) => a.uid),
      "B48 的读数变了：uid 已被去重 —— 若已修，请更新本条边界",
    ).toEqual(["dup", "dup"]);

    expect(store.dispatch("dup", "herb", 1000)).toBe(true);
    const tasks = store.apprentices.map((a) => a.task?.spec ?? null);
    expect(tasks, "dispatch 按 uid 只命中第一位 —— 第二位在界面上点不动").toEqual(["herb", null]);
    // 正常写入口不会撞：uid 由 Date.now + 模块自增序号生成
    expect(store.dispatch("dup", "ore", 1000), "同一位弟子不该被重复派活").toBe(false);
  });
});
