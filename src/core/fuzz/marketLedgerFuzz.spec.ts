/**
 * 坊市 · 价格定义域与寄卖生命周期（第七组 F29 回归）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * 坊市线已有 `marketStock.spec`（生成这一瞬）、`marketExpiry.spec`（换货窗口）、
 * `marketSanitizeFuzz.spec`（货架读档修形与 `seedShift`）、`marketArbitrage.spec`
 * （同档三条腿不成环）、`readOnlySettle.spec`（只读页不按墙钟结算）。它们各自守一段。
 *
 * 漏掉的是两件事：
 *
 *   ① **价格的符号**。`utils/saveShape.asPrice` 只修「是不是 GNum 形状」，不修符号；
 *      而引擎的 `pay` 把负额当**加账**处理（实测 `spendStone(gn(-100))` 返回 true、
 *      余额 0 → 100）。于是导入一个 `price:{m:-100,e:0}` 的货架格，
 *      `market.buy(0)` 既拿到货、又拿到灵石 —— 买货反而进账（F29）。
 *   ② **寄卖的状态机**。两格、到期自售、逐笔入账、重复收割不重复发钱、格号回收；
 *      这些只在 `stores/market.spec` 的合法路径上测过一两步，没有在
 *      「一格到期、一格未到期」「同价多笔」「坏档桩」这些组合上对过账。
 *
 * ## 输入空间
 *
 * 货架：`(kind ∈ pill/material/equipment) × price ∈ {正, 0, 负, NaN, ∞, "x", {}}`
 * × `stockedAt ∈ {刚刚, 已过窗口}`；寄卖：`(slot ∈ 0..3) × (finishAt ∈ {-∞, -1, 0,
 * now-1, now, now+1, now+2400s, +∞}) × (price ∈ {正, 负, 0, 坏}) × (name ∈ {串, 非串})`。
 *
 * ## 已排除的误报（写在这里，免得下一轮重走）
 *
 * **「低境买材料、升两境后卖出，名义价 ×1.8」不是套利。** 货架价 `stoneByTier(买时境界)`
 * 与卖价 `stoneByTier(卖时境界)` 走同一把尺；把两边都折回「买时境界的购买力」后，
 * 比值恒为 `MARKET_SELL_MAT_STONE_UNITS / MARKET_MAT_STONE_UNITS = 0.5` —— 玩家
 * 只是把石头换成了**未来档位的一半价值**，净亏一半。跨档的名义倍数恰好是
 * `STONE_TIER_GROWTH^Δ`，与「持有现金跨档贬值」同一件事；不是资源凭空变多。
 * 判据见下方「跨档材料」那一条。
 *
 * **只读页上买/卖在内存里成功** 是 `docs/development.md` 记过的设计
 * （「只读页的操作在内存里都成功，只是不落盘」，有常驻横幅说明），不是本组缺陷；
 * 本组只守**按墙钟自动发生**的结算（`collectConsign`）在只读页不发生。
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { installStorage, bootStores, settleRewards } from "@/test/specKit";
import { importSaveText } from "@/core/save";
import { clearAllSave, dropPendingWrites } from "@/utils/storage";
import { resetSaveReader, saveReader } from "@/core/singleWriter";
import { useMarketStore } from "@/stores/market";
import { useResourcesStore } from "@/stores/resources";
import { useInventoryStore } from "@/stores/inventory";
import { usePlayerStore } from "@/stores/player";
import { asPrice } from "@/utils/saveShape";
import { equipmentTemplate } from "@/data/equipment";
import { consignPrice, materialSellPrice } from "@/core/marketService";
import { stoneByTier } from "@/core/formulas";
import {
  MARKET_CONSIGN_SECONDS,
  MARKET_CONSIGN_STONE_BASE,
  MARKET_CONSIGN_STONE_PER_RANK,
  MARKET_EQUIP_STONE_BASE,
  MARKET_EQUIP_STONE_PER_RANK,
  MARKET_MAT_COUNT,
  MARKET_MAT_STONE_UNITS,
  MARKET_SELL_MAT_STONE_UNITS,
} from "@/data/market";
import { STONE_TIER_GROWTH } from "@/data/constants";
import { gn, toNum } from "@/utils/gnum";

function envelope(data: Record<string, unknown>): string {
  return JSON.stringify({ game: "xuanshu", version: 2, exportedAt: Date.now(), data });
}

function importAndSanitize(data: Record<string, unknown>): void {
  const err = importSaveText(envelope(data));
  expect(err, `导入被拒绝：${err ?? ""}`).toBeNull();
  bootStores();
  usePlayerStore().sanitize();
  useInventoryStore().sanitize();
  useMarketStore().sanitize();
}

const PILL_ID = "p_jvqisan";

describe("坊市 · 价格的符号不许被修形成赚钱口（F29）", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    installStorage();
    dropPendingWrites();
    clearAllSave();
    resetSaveReader();
  });

  it("asPrice 的输入空间：负尾数 / 非有限 / 非数字一律归零，正价原样", () => {
    const bad = [
      gn(-1),
      gn(-1e9),
      { m: Number.NaN, e: 0 },
      { m: 1, e: Number.POSITIVE_INFINITY },
      { m: "5", e: 0 },
      null,
      {},
      [],
    ];
    for (const raw of bad) {
      expect(toNum(asPrice(raw)), `坏价没有被归零：${JSON.stringify(raw)}`).toBe(0);
    }
    const good = [gn(0), gn(1), gn(123.5), { m: 3, e: 4 }];
    for (const raw of good) {
      expect(toNum(asPrice(raw))).toBeCloseTo(toNum(raw as never), 6);
    }
  });

  it("负价货架：买下三格都不许让灵石变多（材料 / 丹药 / 装备）", () => {
    importAndSanitize({
      game: { started: true },
      player: { major: 0 },
      market: {
        stockedAt: Date.now(),
        consign: [],
        stock: [
          {
            kind: "material",
            idx: 0,
            matId: "ore",
            count: 3,
            price: { m: -100, e: 0 },
            sold: false,
          },
          { kind: "pill", idx: 1, pillId: PILL_ID, count: 1, price: { m: -7, e: 1 }, sold: false },
          {
            kind: "equipment",
            idx: 2,
            tier: 0,
            minQualityRank: 0,
            price: { m: -2, e: 2 },
            sold: false,
          },
          { kind: "material", idx: 3, matId: "herb", count: 3, price: { m: 5, e: 2 }, sold: false },
        ],
      },
    });

    const market = useMarketStore();
    const resources = useResourcesStore();
    const inventory = useInventoryStore();
    /*
     * 先把成就与主线推满：拾得第一件装备会触发成就赏（灵石），那是**另一本账**，
     * 与本条要量的「买货价格」无关。不清掉它，+24 会被误读成负价套利。
     */
    settleRewards();
    resources.spiritStone = gn(0);

    for (const slot of market.stock) {
      expect(toNum(slot.price), `修形后仍有负价：idx ${slot.idx}`).toBeGreaterThanOrEqual(0);
    }
    // 正价原样 —— 修形不是把整架价格抹平
    expect(toNum(market.stock.find((s) => s.idx === 3)!.price)).toBe(500);

    expect(market.buy(0), "材料买不成").toBe("ok");
    expect(market.buy(1), "丹药买不成").toBe("ok");
    expect(market.buy(2), "装备买不成").toBe("ok");
    expect(toNum(resources.spiritStone), "买货反而让灵石变多了").toBe(0);
    expect(inventory.pills[PILL_ID], "丹药没入包").toBe(1);
    expect(inventory.bagItems, "装备没入包").toHaveLength(1);
  });

  it("负价寄卖桩：到期收割只许入账 0，不许倒扣灵石", () => {
    const now = Date.now();
    importAndSanitize({
      game: { started: true },
      player: { major: 1 },
      market: {
        stockedAt: now,
        stock: [],
        consign: [
          {
            slot: 0,
            tier: 1,
            qualityRank: 0,
            price: { m: -50, e: 0 },
            finishAt: now - 1000,
            name: "负价剑",
          },
        ],
      },
    });
    const market = useMarketStore();
    const resources = useResourcesStore();
    resources.spiritStone = gn(10);
    const before = toNum(resources.spiritStone);
    const credits = market.collectConsign(now);
    expect(credits).toEqual(["负价剑"]);
    expect(toNum(resources.spiritStone), "负价把玩家的灵石扣走了").toBe(before);
    expect(market.consign).toEqual([]);
  });

  it("正价不受影响：修形后按原价扣、原价收", () => {
    const now = Date.now();
    importAndSanitize({
      game: { started: true },
      player: { major: 0 },
      market: {
        stockedAt: now,
        stock: [
          { kind: "material", idx: 0, matId: "ore", count: 3, price: { m: 25, e: 1 }, sold: false },
        ],
        consign: [
          {
            slot: 0,
            tier: 1,
            qualityRank: 0,
            price: { m: 7, e: 1 },
            finishAt: now - 1,
            name: "好剑",
          },
        ],
      },
    });
    const market = useMarketStore();
    const resources = useResourcesStore();
    resources.spiritStone = gn(300);
    expect(market.buy(0)).toBe("ok");
    expect(toNum(resources.spiritStone), "正价没有按 250 扣").toBe(50);
    market.collectConsign(now);
    expect(toNum(resources.spiritStone), "正价寄卖没有按 70 入账").toBe(120);
  });
});

describe("坊市 · 寄卖状态机（两格 / 到期 / 逐笔入账 / 重复收割）", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    installStorage();
    dropPendingWrites();
    clearAllSave();
    resetSaveReader();
    bootStores();
    const player = usePlayerStore();
    player.major = 3;
    useMarketStore().sanitize();
  });

  /** 造两件可寄卖的背包装备 */
  function seedBag(count: number): string[] {
    const inventory = useInventoryStore();
    const uids: string[] = [];
    for (let i = 0; i < count; i += 1) {
      const uid = `bag-${i}`;
      inventory.addEquipment({
        uid,
        templateId: "w_zhuqing",
        quality: "mortal",
        tier: 3,
        level: 0,
        affixes: [],
      });
      uids.push(uid);
    }
    return uids;
  }

  it("两格满后拒收；离包即定；到期自售只入账一次", () => {
    const [a, b, c] = seedBag(3);
    const market = useMarketStore();
    const inventory = useInventoryStore();
    const resources = useResourcesStore();
    const t = Date.now();
    expect(market.consignEquip(a!, t)).toBe("ok");
    expect(market.consignEquip(b!, t)).toBe("ok");
    expect(market.consignEquip(c!, t), "两格满了还能再寄").toBe("full");
    expect(inventory.findItem(a!), "寄卖品还在包里").toBeUndefined();

    // 每格都是「这一件」的数：价 = consignPrice(tier, qualityRank)，到点 = t + 2400s
    for (const p of market.consign) {
      expect(toNum(p.price)).toBe(toNum(consignPrice(p.tier, p.qualityRank)));
      expect(p.finishAt).toBe(t + MARKET_CONSIGN_SECONDS * 1000);
      expect(p.name).toBeTypeOf("string");
    }
    resources.spiritStone = gn(0);
    const total = market.consign.reduce((sum, p) => sum + toNum(p.price), 0);

    expect(market.collectConsign(t + MARKET_CONSIGN_SECONDS * 1000 - 1), "没到时辰也卖").toEqual(
      [],
    );
    expect(toNum(resources.spiritStone)).toBe(0);
    expect(market.consign, "没到时辰就清格").toHaveLength(2);

    const credits = market.collectConsign(t + MARKET_CONSIGN_SECONDS * 1000);
    const soldName = equipmentTemplate("w_zhuqing")!.name;
    expect(credits, "两笔寄卖没各报一次售出").toEqual([soldName, soldName]);
    expect(toNum(resources.spiritStone), "两笔只入了一部分").toBeCloseTo(total, 6);
    expect(market.consign).toEqual([]);

    // 重复收割不重复发钱
    expect(market.collectConsign(t + MARKET_CONSIGN_SECONDS * 1000 + 1)).toEqual([]);
    expect(toNum(resources.spiritStone)).toBeCloseTo(total, 6);
  });

  it("一格先到期：先到的那格入账，后到的那格回收格号 0，仍可续卖", () => {
    const [a, b] = seedBag(2);
    const market = useMarketStore();
    const resources = useResourcesStore();
    const t = Date.now();
    market.consignEquip(a!, t);
    market.consignEquip(b!, t);
    // 坏档/时钟：让第一格先到、第二格未到
    const posts = market.consign.map((p, i) => ({
      ...p,
      finishAt: i === 0 ? t - 1 : t + 60_000,
    }));
    market.consign = posts as never;
    resources.spiritStone = gn(0);
    const credits = market.collectConsign(t);
    expect(credits).toHaveLength(1);
    expect(toNum(resources.spiritStone)).toBeCloseTo(toNum(posts[0]!.price), 6);
    expect(market.consign, "未到期那格被一起清了").toHaveLength(1);
    expect(market.consign[0]!.slot, "剩下的格子没有回收成 0").toBe(0);

    // 续卖：格号不该与剩下的那格撞
    const [c] = seedBag(1);
    expect(market.consignEquip(c!, t)).toBe("ok");
    expect(new Set(market.consign.map((p) => p.slot)).size).toBe(market.consign.length);
  });

  it("坏档寄卖桩：只留可收割的对象，金额不为负、到期才入账", () => {
    const now = Date.now();
    const market = useMarketStore();
    market.consign = [
      null,
      0,
      "寄卖",
      [],
      {},
      { slot: 0, tier: 1, qualityRank: 0, price: gn(10), name: "缺时辰" },
      { slot: 0, tier: 1, qualityRank: 0, price: gn(10), finishAt: "x", name: "坏时辰" },
      { slot: 0, tier: 1, qualityRank: 0, price: gn(-10), finishAt: now - 1, name: "负价" },
      { slot: 7, tier: 1, qualityRank: 0, price: gn(10), finishAt: now + 60_000, name: "远格" },
    ] as never;
    market.sanitize();
    for (const p of market.consign) {
      expect(p && typeof p === "object" && !Array.isArray(p)).toBe(true);
      expect(Number.isFinite(p.finishAt), "留下了一个读不出时辰的桩").toBe(true);
      expect(p.finishAt).toBeGreaterThanOrEqual(0);
      expect(toNum(p.price), "留下了一个负价桩").toBeGreaterThanOrEqual(0);
      expect(p.name).toBeTypeOf("string");
    }
    expect(market.consign.map((p) => p.name)).toEqual(["负价", "远格"]);
    const resources = useResourcesStore();
    resources.spiritStone = gn(5);
    const before = toNum(resources.spiritStone);
    market.collectConsign(now);
    expect(toNum(resources.spiritStone), "坏档寄卖扣了石").toBeGreaterThanOrEqual(before);
    expect(market.consign.every((p) => p.finishAt > now)).toBe(true);
  });

  it("只读页：到期寄卖不自动入账（闸在 store 里）", () => {
    const [a] = seedBag(1);
    const market = useMarketStore();
    const resources = useResourcesStore();
    const t = Date.now();
    market.consignEquip(a!, t);
    market.consign = market.consign.map((p) => ({ ...p, finishAt: t - 1 }));
    resources.spiritStone = gn(0);
    saveReader.value = true;
    expect(market.collectConsign(t)).toEqual([]);
    expect(toNum(resources.spiritStone)).toBe(0);
    expect(market.consign).toHaveLength(1);
    saveReader.value = false;
    expect(market.collectConsign(t)).toHaveLength(1);
  });
});

describe("坊市 · 价格口径的边界（不另计反例）", () => {
  it("同档寄卖价恒低于购入价（逐 tier × rank，用真函数而非只对常量）", () => {
    const bad: string[] = [];
    for (let tier = 0; tier <= 20; tier += 1) {
      for (let rank = 0; rank <= 8; rank += 1) {
        const sell = toNum(consignPrice(tier, rank));
        const buy = toNum(
          stoneByTier(tier, MARKET_EQUIP_STONE_BASE + rank * MARKET_EQUIP_STONE_PER_RANK),
        );
        if (!(sell < buy)) bad.push(`tier${tier} rank${rank}: 寄卖 ${sell} ≥ 购入 ${buy}`);
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
    // 反空转：价随境界与品质都增长
    expect(toNum(consignPrice(5, 3))).toBeGreaterThan(toNum(consignPrice(3, 3)));
    expect(toNum(consignPrice(5, 3))).toBeGreaterThan(toNum(consignPrice(5, 0)));
  });

  it("同档材料卖价 = 买价的一半；跨档的名义 ×1.9^Δ 折回购买力后仍是一半", () => {
    for (let major = 0; major <= 20; major += 1) {
      const buy = toNum(stoneByTier(major, MARKET_MAT_STONE_UNITS)) * MARKET_MAT_COUNT;
      const sell = toNum(materialSellPrice(major));
      expect(sell, `第 ${major} 境同档卖出不该高于买入`).toBeLessThan(buy);
      expect(sell / buy).toBeCloseTo(MARKET_SELL_MAT_STONE_UNITS / MARKET_MAT_STONE_UNITS, 12);
    }
    /*
     * 跨档的「名义套利」是误报：买在第 m 境、卖在第 m+Δ 境，名义比是
     * 0.5 × STONE_TIER_GROWTH^Δ；把两边都折回买入时境界的购买力（除以同一个
     * STONE_TIER_GROWTH^Δ）后仍是 0.5 —— 玩家亏一半，没有凭空生资源。
     */
    for (const m of [1, 3, 8, 14]) {
      for (const delta of [1, 2, 5]) {
        const buy = toNum(stoneByTier(m, MARKET_MAT_STONE_UNITS)) * MARKET_MAT_COUNT;
        const sellLater = toNum(materialSellPrice(m + delta));
        const growth = STONE_TIER_GROWTH ** delta;
        expect(sellLater / buy, `Δ=${delta} 的名义比不是 0.5×growth^Δ`).toBeCloseTo(
          0.5 * growth,
          10,
        );
        expect(sellLater / growth / buy, `Δ=${delta} 折回购买力后不是一半`).toBeCloseTo(0.5, 10);
      }
    }
  });

  it("寄卖价与购入价的常量口径：基础/每档都低于同品质的购入档", () => {
    for (let rank = 0; rank <= 8; rank += 1) {
      const sellUnits = MARKET_CONSIGN_STONE_BASE + rank * MARKET_CONSIGN_STONE_PER_RANK;
      const buyUnits = MARKET_EQUIP_STONE_BASE + rank * MARKET_EQUIP_STONE_PER_RANK;
      expect(sellUnits, `rank ${rank} 寄卖档不低于购入档`).toBeLessThan(buyUnits);
    }
  });
});
