/**
 * 启动顺序 · 损坏存档必须先修形，再做「归来一拍」的结算（F42）
 *
 * ## 缺陷
 *
 * `App.vue` 的 onMounted 是**同一个回调**：
 *
 * ```text
 * App.vue:367   const settled = settleReturn(Date.now());   ← 先结算
 * App.vue:391   if (!saveReader.value) engine.start();      ← 后启动（第一步才是 sanitizeOfflineInputs）
 * ```
 *
 * `core/engine.ts:62` 的 `sanitizeOfflineInputs()` 是读档修形的**唯一入口**
 * （`stores/market.ts` 的文件头也写着「每次启动都会经 sanitizeOfflineInputs 跑一遍」），
 * 而 `settleReturn` 直接读三份**持久化**状态：
 *
 * ```text
 * market.collectConsign  for (const p of consign.value)   ← consign 为 null 直接抛
 * market.sync            stock.value.length
 * bounty.sync            orders.value.length
 * apprentice.sync        apprentices.value.length
 * apprentice.collectFinished  appr.task
 * ```
 *
 * 导入门槛只要求 `data.player` / `data.game` 是 object（`utils/storage.ts:736`），
 * `preflightScan` 也只验证分片能 `JSON.parse`。于是一份**结构坏但可解析**的存档
 * （手改档 / 旧版本写坏的备份）能把 `null` 带进来；settleReturn 在修形之前抛错，
 * 把整个 onMounted 回调打断 —— `engine.start()` 不再执行：修形、离线结算与心跳
 * 全部停摆。页面还在，但游戏冻结；刷新则原样重演。
 *
 * ## 最小输入（真实导入路径，已实测被接受）
 *
 * ```json
 * {"game":"xuanshu","version":2,"exportedAt":1,"data":{
 *   "game":{"started":true},"player":{"major":0,"name":"测试"},
 *   "market":{"stock":[],"stockedAt":0,"consign":null}}}
 * ```
 *
 * `importSaveText` 返回 `null`（通过），重载后 market 水合出 `consign === null`；
 * 启动那拍抛 `TypeError: consign.value is not iterable`。
 *
 * ## 修法（本批已按 Lead 授权落地）
 *
 * 把 `settleReturn` 整块挪到 `engine.start()` 之后：引擎先跑 `sanitizeOfflineInputs()`
 * 把档修成可用形状，这一拍才结算。只读页不启引擎，但启动流程现在会先跑一次内存修形
 * （B34 的 `repairReaderSaveShape()`）；即便修形没跑成，`settleReturn` 内四道
 * `saveReader` 闸也会让它在未修形状态上直接返回（本文件最后一条守着这一档）。
 *
 * ## 判据分工
 *
 * - `App.vue` 源码顺序：`engine.start()` 必须先于 `settleReturn(Date.now())`
 *   （旧实现上红 —— 故障注入记录见文末）；
 * - 引擎前提：`engine.start()` 内先 `sanitizeOfflineInputs()`，且引擎自身**不调用**
 *   `settleReturn`（修法不会造成重复结算）；
 * - 危险事实：未修形时 `settleReturn` 确实会抛（这正是不许把它排在引擎前面的原因）；
 * - 修法后链路：先 `sanitizeOfflineInputs()` 再 `settleReturn`，五种坏切片都不抛；
 * - 反空转：修形之后真的会结算（到期寄卖入账、弟子归来），不是把功能关掉。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { bootStores, installStorage } from "@/test/specKit";
import { readSource } from "@/test/readSource";
import { stripComments } from "@/test/stripComments";
import { dropPendingWrites, persistConfig } from "@/utils/storage";
import { settleReturn } from "@/composables/useReturnSettle";
import { sanitizeOfflineInputs } from "@/core/offline";
import { saveReader } from "@/core/singleWriter";
import { useApprenticeStore } from "@/stores/apprentice";
import { useMarketStore } from "@/stores/market";
import { useBountyStore } from "@/stores/bounty";

const APP = "src/App.vue";
const ENGINE = "src/core/engine.ts";

/** 把一份分片按导入路径的形态写进 storage（persist 插件随后会水合它） */
function seedSlice(id: string, slice: unknown): void {
  localStorage.setItem(persistConfig(id).key, JSON.stringify(slice));
}

beforeEach(() => {
  installStorage();
  // 待写队列是模块级状态：上一个用例的写盘会从 `getItem` 抢先读到，必须清掉
  dropPendingWrites();
  bootStores();
  saveReader.value = false;
});

describe("F42 · 修形必须早于归来结算（App.vue 启动顺序）", () => {
  it("引擎在归来结算之前启动：engine.start() 的下标必须小于 settleReturn(Date.now())", () => {
    const src = stripComments(readSource(APP));
    const startAt = src.indexOf("engine.start()");
    const settleAt = src.indexOf("settleReturn(Date.now())");
    expect(startAt, "App.vue 不再调用 engine.start() —— 判据的前提没了，该跟着改").toBeGreaterThan(
      -1,
    );
    expect(settleAt, "App.vue 不再调用 settleReturn(Date.now()) —— 判据的前提没了").toBeGreaterThan(
      -1,
    );
    expect(
      startAt,
      "归来结算排在了引擎启动之前：损坏存档会在 sanitizeOfflineInputs() 修形前被收割，" +
        "抛错会打断 onMounted，engine.start() 不再执行（心跳与离线结算全停）",
    ).toBeLessThan(settleAt);
  });

  it("前提：engine.start() 先修形，且引擎自己不做归来结算（不会重复结算）", () => {
    const src = stripComments(readSource(ENGINE));
    const startBody = src.slice(src.indexOf("start(): void {"), src.indexOf("game.stampActive"));
    expect(startBody, "引擎启动体里没有 sanitizeOfflineInputs() —— 顺序修法失去前提").toContain(
      "sanitizeOfflineInputs()",
    );
    expect(startBody.indexOf("sanitizeOfflineInputs()"), "修形没有排在离线结算之前").toBeLessThan(
      startBody.indexOf("settleOffline("),
    );
    expect(
      src.includes("settleReturn"),
      "engine.start() 自己调用了 settleReturn —— 挪到引擎之后会重复结算，先报告再改",
    ).toBe(false);
  });

  it("危险事实：未修形时 market.consign=null 的坏切片会让 settleReturn 直接抛", () => {
    seedSlice("market", { stock: [], stockedAt: 0, consign: null });
    useMarketStore();
    expect(
      () => settleReturn(Date.now()),
      "若这里变绿，说明 settleReturn 已自带修形 —— 顺序判据可以放宽，但不要默默删掉本文件",
    ).toThrow(/consign\.value is not iterable/);
  });

  /*
   * 修法后的真实链路：引擎先 sanitizeOfflineInputs()，再 settleReturn。
   * 每一份坏切片都是导入门槛会接受、水合后会落成 null / 坏元素的形状。
   */
  const corruptSlices: Array<{ name: string; id: string; slice: unknown }> = [
    {
      name: "market.consign = null",
      id: "market",
      slice: { stock: [], stockedAt: 0, consign: null },
    },
    {
      name: "market.stock = null",
      id: "market",
      slice: { stock: null, stockedAt: 0, consign: [] },
    },
    { name: "bounty.orders = null", id: "bounty", slice: { orders: null, bountyAt: 0 } },
    {
      name: "apprentice.apprentices = null",
      id: "apprentice",
      slice: { apprentices: null, rebirthKarma: 0 },
    },
    {
      name: "apprentice.apprentices = [null]",
      id: "apprentice",
      slice: { apprentices: [null], rebirthKarma: 0 },
    },
  ];

  for (const c of corruptSlices) {
    it(`先修形再结算：${c.name} 不抛`, () => {
      seedSlice(c.id, c.slice);
      sanitizeOfflineInputs();
      expect(() => settleReturn(Date.now())).not.toThrow();
    });
  }

  it("反空转：修形之后这一拍真的会结算（到期寄卖入账、弟子归来）", () => {
    seedSlice("market", {
      stock: [],
      stockedAt: 0,
      consign: [
        {
          slot: 0,
          tier: 1,
          qualityRank: 0,
          price: { m: 1, e: 3 },
          finishAt: Date.now() - 60_000,
          name: "旧铁剑",
        },
      ],
    });
    seedSlice("apprentice", {
      apprentices: [
        {
          uid: "apt_test_1",
          archId: "ap_lingtong",
          level: 1,
          bond: 0,
          task: { spec: "herb", startAt: 0, finishAt: Date.now() - 60_000, rewardMajor: 0 },
        },
      ],
      rebirthKarma: 0,
    });
    sanitizeOfflineInputs();
    const out = settleReturn(Date.now());
    expect(out.sold, "到期寄卖没有入账 —— 修法把结算关掉了").toContain("旧铁剑");
    expect(out.reaped, "完工的弟子没有归来 —— 修法把结算关掉了").toHaveLength(1);
    expect(useMarketStore().consign, "已收割的寄卖还留在格子里").toHaveLength(0);
    expect(useApprenticeStore().apprentices[0]!.task, "已收割的差事还挂在弟子身上").toBeNull();
  });

  it("只读页的兜底：修形没跑成时，四道 store 闸让坏档也不抛、不结算", () => {
    /*
     * App.vue 的只读页启动现在会先跑一次内存修形(B34)，故这条守的是**修形失败 /
     * 没跑成**那一档：四道 store 闸自己拦下 sync 与收割，坏档不许抛、不许结算。
     */
    seedSlice("market", {
      stock: null,
      stockedAt: 0,
      consign: [
        {
          slot: 0,
          tier: 1,
          qualityRank: 0,
          price: { m: 1, e: 3 },
          finishAt: Date.now() - 60_000,
          name: "旧铁剑",
        },
      ],
    });
    seedSlice("bounty", { orders: null, bountyAt: 0 });
    seedSlice("apprentice", { apprentices: null, rebirthKarma: 0 });
    saveReader.value = true;
    const out = settleReturn(Date.now());
    expect(out.sold, "只读页不许通报已自售").toEqual([]);
    expect(out.reaped, "只读页不许通报弟子归来").toEqual([]);
    expect(useMarketStore().consign, "只读页不许收割寄卖").toHaveLength(1);
    expect(useBountyStore().orders).toBeNull();
  });
});
