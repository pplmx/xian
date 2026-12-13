/**
 * 坊市货架 · 读档修形之后还是不是同一架货
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * `marketStock.spec` 守的是「生成这一瞬」：同架不撞款、同参数逐位一致、旧档无
 * `seedShift` 视为 0。`marketExpiry.spec` 守的是「跨换货窗口那一下」。两者都在
 * **同一个页面生命周期**里跑。
 *
 * 而货架是落盘的（`stores/market` 的 `persistConfig("market")`），每次启动
 * `engine.start()` 都会先跑 `sanitizeOfflineInputs()` —— 其中包含
 * `useMarketStore().sanitize()`。也就是说，**玩家刷新一次页面**，货架就会过一遍
 * 修形。修形若丢掉某一格的身份字段，屏幕上那件货会换人，而标价还按旧货算。
 *
 * 这组用例补三件事：
 *   ① 生成时「标价 = 品相档」对每一格都成立（同源性，此前没有判据直接量价格）；
 *   ② 读档修形对合法货架只该修坏字段，不许改动一件合法货的任何字段；
 *   ③ 撞款重滚的 `seedShift` 必须一起落盘、一起回来（F1；修复见
 *      `stores/market.ts` 的 sanitize，登记在 `docs/verification/property-tests.md`）。
 *
 * ## 已知夹具
 *
 * `STOCKED_AT = 1_700_000_073_000`（种子 73、境界 0）这一架里，2 号装备槽
 * 与 1 号槽撞款，于是生成器把 `seedShift` 抬到 1、重滚成另一件。这是本组用例的
 * 最小输入：只看 `(major, rng 种子, stockedAt)` 三个数就能复现，不依赖真随机。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { resetSaveReader } from "@/core/singleWriter";
import { useMarketStore } from "@/stores/market";
import { useResourcesStore } from "@/stores/resources";
import { generateMarketStock, marketEquipInstance } from "@/core/marketService";
import { stoneByTier } from "@/core/formulas";
import {
  MARKET_EQUIP_STONE_BASE,
  MARKET_EQUIP_STONE_PER_RANK,
  type MarketEquipSlot,
} from "@/data/market";
import { qualityDef } from "@/data/qualities";
import { RandomService, mulberry32 } from "@/utils/random";
import { gn, toNum } from "@/utils/gnum";

/** 经扫描命中的最小货架：境界 0、种子 73、这一秒上货，2 号装备槽撞款重滚过 */
const STOCKED_AT = 1_700_000_073_000;
const SEED = 73;
const SHIFTED_IDX = 2;

function shelfOf(major = 0, seed = SEED, now = STOCKED_AT) {
  return generateMarketStock(major, new RandomService(mulberry32(seed)), now);
}

/** 某格装备按当前存档字段能再生成的那一件（预览与购买共用同一支） */
function instanceOf(goods: ReturnType<typeof shelfOf>["goods"], idx: number) {
  const slot = goods.find((g) => g.kind === "equipment" && g.idx === idx) as
    | MarketEquipSlot
    | undefined;
  return slot ? { slot, inst: marketEquipInstance(slot, STOCKED_AT) } : null;
}

function equipKey(goods: ReturnType<typeof shelfOf>["goods"], idx: number): string | null {
  const hit = instanceOf(goods, idx);
  return hit ? `${hit.inst.templateId}:${hit.inst.quality}` : null;
}

/** 把一架上货装进 store，模拟「水合之后、启动修形」的那一瞬 */
function hydrate(goods: ReturnType<typeof shelfOf>["goods"], stockedAt = STOCKED_AT): void {
  const market = useMarketStore();
  market.stock = goods as never;
  market.stockedAt = stockedAt;
}

describe("坊市货架 · 读档修形不许换货", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    resetSaveReader();
  });

  it("装进货架前的同一件：生成器一瞬里标价与品相同源", () => {
    // 扫描 500 架，按每一格真实的品质档重算标价；同时数出撞款重滚的槽，
    // 防止判据只量到「没重滚过」的简单情形。
    let equipSlots = 0;
    let shiftedSlots = 0;
    const bad: string[] = [];
    for (let round = 0; round < 500; round += 1) {
      const major = round % 21;
      const now = 1_700_000_000_000 + round * 7_200_000;
      const goods = generateMarketStock(major, new RandomService(mulberry32(round)), now).goods;
      for (const g of goods) {
        if (g.kind !== "equipment") continue;
        equipSlots += 1;
        if ((g.seedShift ?? 0) > 0) shiftedSlots += 1;
        const rank = qualityDef(marketEquipInstance(g, now).quality).rank;
        const expected = toNum(
          stoneByTier(g.tier, MARKET_EQUIP_STONE_BASE + rank * MARKET_EQUIP_STONE_PER_RANK),
        );
        if (Math.abs(toNum(g.price) - expected) > 1e-9 * expected) {
          bad.push(
            `第 ${round} 轮 ${major} 境 idx${g.idx}: 标价 ${toNum(g.price)}，` +
              `${rank} 档应为 ${expected}`,
          );
        }
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
    // 防空转：必须真量到装备槽与至少一个重滚槽，否则这条判据只是在空表上跑
    expect(equipSlots, "样本里没有装备槽").toBeGreaterThan(300);
    expect(shiftedSlots, "样本里没有撞款重滚的槽 —— 撞款概率变了?").toBeGreaterThan(0);
  });

  it("回归 F1：同一架货经 sanitize 前后，装备格身份、标价与再生结果逐项不变", () => {
    /*
     * F1 的回归口径：`seedShift` 是装备格身份的一部分（生成侧 0..MARKET_SLOTS-1
     * 的整数偏移，预览/购买用 `marketEquipInstance` 同一支再生）。修形漏掉它时，
     * 这一格会退回 shift=0 的另一件：与别的槽撞成同款、标价仍按旧品相档。
     *
     * 这里不只看 `seedShift` 字段本身，而是把**修形前后的再生结果**逐项对齐：
     * templateId / quality / 铭名与词条 / price / seedShift 任何一项变了都算红。
     */
    const goods = shelfOf().goods;
    const shifted = instanceOf(goods, SHIFTED_IDX);
    expect(shifted, "夹具失效：这一架里 2 号槽不是撞款重滚的装备").not.toBeNull();
    expect(shifted!.slot.seedShift, "夹具失效：2 号槽 seedShift 不是 1").toBe(1);

    hydrate(goods);
    const market = useMarketStore();
    market.sanitize();

    const after = market.stock as ReturnType<typeof shelfOf>["goods"];
    for (const beforeSlot of goods) {
      if (beforeSlot.kind !== "equipment") continue;
      const afterSlot = after.find((g) => g.kind === "equipment" && g.idx === beforeSlot.idx) as
        | MarketEquipSlot
        | undefined;
      expect(afterSlot, `修形把 idx${beforeSlot.idx} 整个丢了`).toBeDefined();
      expect(afterSlot!.seedShift ?? 0, `idx${beforeSlot.idx} 的 seedShift 丢了`).toBe(
        beforeSlot.seedShift ?? 0,
      );
      expect(JSON.stringify(afterSlot!.price), `idx${beforeSlot.idx} 的标价变了`).toBe(
        JSON.stringify(beforeSlot.price),
      );
      const instanceBefore = marketEquipInstance(beforeSlot, STOCKED_AT);
      const instanceAfter = marketEquipInstance(afterSlot!, STOCKED_AT);
      expect(
        {
          templateId: instanceAfter.templateId,
          quality: instanceAfter.quality,
          affixes: instanceAfter.affixes,
        },
        `idx${beforeSlot.idx} 修形后再生出了另一件`,
      ).toEqual({
        templateId: instanceBefore.templateId,
        quality: instanceBefore.quality,
        affixes: instanceBefore.affixes,
      });

      // 标价仍须等于这一格此刻的真实品相档
      const rank = qualityDef(instanceAfter.quality).rank;
      const expected = toNum(
        stoneByTier(afterSlot!.tier, MARKET_EQUIP_STONE_BASE + rank * MARKET_EQUIP_STONE_PER_RANK),
      );
      expect(toNum(afterSlot!.price), `idx${beforeSlot.idx} 标价与品相档对不上`).toBeCloseTo(
        expected,
        6,
      );
    }

    // 同一架货里不许出现两格同名同品（F1 不修时 idx2 会与 idx0 撞成 b_mabu:fine）
    const keys = after.filter((g) => g.kind === "equipment").map((g) => equipKey(after, g.idx));
    expect(new Set(keys).size, `修形后货架出现同款同品：${keys.join("、")}`).toBe(keys.length);
  });

  it("坏 seedShift 不许进存档修形：非整数/负数/超上限一律丢弃", () => {
    // 生成侧只会写 0..MARKET_SLOTS-1 的整数（见 core/marketService.buildSlot），
    // 修形只保留这个域；坏值退回旧档口径 shift=0，不要让它去索引奇怪的种子。
    for (const bad of [1.5, -1, 99, "1", null, Number.NaN, Number.POSITIVE_INFINITY]) {
      const goods = shelfOf().goods.map((g) =>
        g.kind === "equipment" && g.idx === SHIFTED_IDX
          ? ({ ...g, seedShift: bad } as unknown as typeof g)
          : g,
      );
      hydrate(goods);
      const market = useMarketStore();
      market.sanitize();
      const slot = market.stock.find(
        (g) => g.kind === "equipment" && g.idx === SHIFTED_IDX,
      ) as MarketEquipSlot;
      expect(slot.seedShift ?? 0, `坏 seedShift ${String(bad)} 被保留进了修形结果`).toBe(0);
      // 退回 shift=0 后仍是确定的一件，不抛错
      expect(() => marketEquipInstance(slot, STOCKED_AT)).not.toThrow();
    }
  });

  it("读档修形对合法货架只该动坏字段：除 seedShift 外逐字段不变", () => {
    // 这一条是正例：给一个**没有**撞款重滚的货架（另一颗种子），修形前后整架逐位相等。
    // 它挡住「修形顺手改了 tier/price/sold/idx」这一类回归 —— 那是比丢 seedShift 更大的事。
    const goods = shelfOf(0, 11).goods;
    const before = JSON.stringify(goods);
    hydrate(goods);
    useMarketStore().sanitize();
    expect(JSON.stringify(useMarketStore().stock)).toBe(before);
  });

  it("坏档寄卖超格不吞钱：修形后每一笔到期寄卖仍按原价入账", () => {
    /*
     * 边界（坏档）：`MARKET_CONSIGN_SLOTS = 2`，正常写入不会超过 2 笔；坏档/手改档
     * 可以塞进 4 笔。sanitize 会把第 3/4 笔的格号钳在 1，于是界面上出现「4/2 格」、
     * 两笔同号（展示层会叠）。但**钱不能少**：collectConsign 必须逐笔入账，
     * 不能因为格号重复就只给一笔。这条守的是「修形可以难看，不许吞资源」。
     */
    const market = useMarketStore();
    const resources = useResourcesStore();
    const now = Date.now();
    const posts = [
      { slot: 0, name: "甲", price: gn(10) },
      { slot: 1, name: "乙", price: gn(20) },
      { slot: 2, name: "丙", price: gn(30) },
      { slot: 3, name: "丁", price: gn(40) },
    ].map((p) => ({
      ...p,
      tier: 0,
      qualityRank: 0,
      finishAt: now - 1000,
    }));
    market.consign = posts as never;
    market.sanitize();
    const stoneBefore = toNum(resources.spiritStone);
    const credits = market.collectConsign(now);
    const gained = toNum(resources.spiritStone) - stoneBefore;
    expect(credits.sort()).toEqual(["丁", "丙", "乙", "甲"]);
    expect(gained, "四笔到期寄卖只入账了一部分").toBeCloseTo(100, 6);
    expect(market.consign, "到期寄卖没有清空").toEqual([]);
  });
});
