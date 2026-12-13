/**
 * 形式化验证 · 坊市（价格 / 买 / 卖 / 寄卖生命周期）
 *
 * 既有判据的分工:
 *   · `stores/market.spec` 用固定夹具守编排（sync 换货、buy 次序、寄卖自售、修形）；
 *   · `core/marketStock.spec` 用一两个固定 `(major, 种子, stockedAt)` 守「同架不撞款、
 *     预览即购买、旧档 seedShift 视为 0」；
 *   · `core/marketArbitrage.spec` 只量三条腿的**常量关系**；
 *   · `core/fuzz/marketLedgerFuzz` / `marketSanitizeFuzz` 从**坏输入**对抗搜索。
 *
 * 这一份补的是它们都没覆盖的那一层：**把定义域整段跑完**，并给出守恒等式。
 *
 *   MK-1 货架全域：21 境 × 12 个种子 × 每架 6 格。每一格的价格都由「内容现算」——
 *        丹药 = 丹方石耗 × 2.5、材料 = stoneByTier(境, 6) × 12、装备 = 品质档现算；
 *        装备格还要满足「预览 = 购得」与「同架不撞款」。
 *   MK-2 买入的 动作 × 结果 有限枚举（3 种货 × 6 种结果）：成功时**扣款恰为标价、
 *        到货恰为标称数量**；失败时账上一物不动。「钱货两讫」不是抽查一个格子。
 *   MK-3 即时售出守恒：全部 77 味可售丹 × 库存 0/1/2，材料按五品草与玄铁 × 21 境 ×
 *        库存边界。售出价恒低于同境购入价（无搬砖），且**卖掉的数量恰好是标称数量**。
 *   MK-4 坏档修形的闭合与幂等（含 F29 的负价归零）：修完的货架 / 寄卖各自落回定义域，
 *        再修一次逐字段不变；合法货架经修形是**恒等**（21 境 × 2 个种子）。
 *   MK-5 寄卖生命周期：入格 / 两格满 / 到期边界（finishAt−1、finishAt、finishAt+1）/
 *        逐笔入账 / 重复收割 / 空出的格号回收。**每一笔寄卖一生只入账一次**。
 *
 * 与 `marketSanitizeFuzz` 的区别：那里问的是「坏字段会不会换货」，这里问的是
 * 「修形后的状态是否落在定义域内、以及它是不是幂等」——两条不同的可判定性。
 *
 * 边界（不在本文件断言，见 `boundaryLaws.spec.ts` 的 B15 与 invariants.md §6）：
 * 坏档把寄卖格号写成非连续值时，下一次寄卖会与既有格重号 —— 只影响柜面行，
 * `collectConsign` 仍逐笔入账、不吞钱。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { resetSaveReader } from "@/core/singleWriter";
import { useMarketStore } from "@/stores/market";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useInventoryStore } from "@/stores/inventory";
import { useQuestsStore } from "@/stores/quests";
import { checkAchievements } from "@/core/progress";
import { add, cmp, gn, mulN, sub, toNum } from "@/utils/gnum";
import { RandomService, mulberry32 } from "@/utils/random";
import {
  consignPrice,
  generateMarketStock,
  marketEquipInstance,
  materialSellPrice,
  pillSellPrice,
  salePills,
} from "@/core/marketService";
import { stoneByTier } from "@/core/formulas";
import { qualityDef } from "@/data/qualities";
import { PILLS, pillDef } from "@/data/pills";
import {
  MARKET_CONSIGN_SECONDS,
  MARKET_CONSIGN_SLOTS,
  MARKET_EQUIP_STONE_BASE,
  MARKET_EQUIP_STONE_PER_RANK,
  MARKET_MAT_COUNT,
  MARKET_MAT_STONE_UNITS,
  MARKET_PILL_MARKUP,
  MARKET_REFRESH_SECONDS,
  MARKET_SLOTS,
  type ConsignPost,
  type MarketEquipSlot,
  type MarketSlot,
} from "@/data/market";
import type { GNum } from "@/types";

/** 固定墙钟：坊市按墙钟判换货，用例用假时钟把边界钉在毫秒上 */
const T0 = 1_700_000_000_000;
const MAJORS = Array.from({ length: 21 }, (_, i) => i);
/** 12 个种子覆盖「六格偏材料 / 偏装备 / 混排」三类货架的形态 */
const SEEDS = [1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233];
const SELLABLE_PILLS = PILLS.filter((p) => p.recipe?.stoneBase != null);
const UNSELLABLE_PILLS = PILLS.filter((p) => !p.recipe?.stoneBase);
type HerbGrades = Record<1 | 2 | 3 | 4 | 5, number>;

function freshStore(): void {
  setActivePinia(createPinia());
  resetSaveReader();
  usePlayerStore().initCharacter("形式化", { roots: [] } as never);
  // 先把「初窥仙途」这类按境界自动解锁的成就结掉（它会往灵石账上加一笔）。
  // 否则第一次 track() 会在被测动作中间入账，污染「扣款 = 标价」这条等式。
  checkAchievements();
}

function fund(amount = 1e6): void {
  useResourcesStore().addStone(gn(amount));
}

function resourceState(): string {
  return JSON.stringify(useResourcesStore().$state);
}

function bagState(): string {
  const inventory = useInventoryStore();
  return JSON.stringify({
    pills: inventory.pills,
    bag: inventory.bagItems.map((it) => it.uid),
    equipped: inventory.equipped,
  });
}

/** 收支偏离：`delta` 与 `expected` 的相对误差 ≤1e-9（GNum 末位差在 1e-12 量级） */
function expectDelta(delta: GNum, expected: GNum, what: string): void {
  const got = toNum(delta);
  const want = toNum(expected);
  const tolerance = Math.abs(want) * 1e-9 + 1e-12;
  expect(Math.abs(got - want), `${what}:实际 ${got} ≠ 期望 ${want}`).toBeLessThanOrEqual(tolerance);
}

/** `marketEquipInstance` 的 uid 每次再生（不进存档、不进渲染），比对时剔掉 */
function stripUid(inst: {
  templateId: string;
  quality: string;
  tier: number;
  level: number;
  affixes: unknown[];
}) {
  return {
    templateId: inst.templateId,
    quality: inst.quality,
    tier: inst.tier,
    level: inst.level,
    affixes: inst.affixes,
  };
}

function legalEquipSlot(
  idx: number,
  opts: { tier?: number; minQualityRank?: number; seedShift?: number; price?: GNum } = {},
): MarketEquipSlot {
  return {
    kind: "equipment",
    idx,
    tier: opts.tier ?? 1,
    minQualityRank: opts.minQualityRank ?? 0,
    ...(opts.seedShift !== undefined ? { seedShift: opts.seedShift } : {}),
    price: opts.price ?? gn(100),
    sold: false,
  };
}

describe("不变量 MK-1:货架全域（21 境 × 12 种子 × 每架 6 格）", () => {
  it("MK-1 每一格结构合法，且价格 = 内容现算；装备预览即购得、同架不撞款", () => {
    let checked = 0;
    for (const major of MAJORS) {
      // 可售丹药池：货架与悬赏募丹共用，穷举境界时它必须非空（否则丹药格是死位）
      expect(salePills(major).length, `第 ${major} 境没有可售丹药`).toBeGreaterThan(0);
      for (const seed of SEEDS) {
        const now = T0 + seed * 7_200_001;
        const stock = generateMarketStock(
          major,
          new RandomService(mulberry32(seed * 2_654_435_761 + major)),
          now,
        );
        expect(stock.stockedAt, "上货时刻应取调用时刻").toBe(now);
        expect(stock.goods.length, `第 ${major} 境/种子 ${seed} 的格数`).toBe(MARKET_SLOTS);
        // 格号恰好是 0..5：buy 按格号 find，缺号/重号都会让某格永不露面
        expect(stock.goods.map((g) => g.idx).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5]);

        const pillIds = new Set<string>();
        const equipKeys = new Set<string>();
        for (const slot of stock.goods) {
          expect(slot.price.m, `第 ${major} 境第 ${slot.idx} 格标价非正`).toBeGreaterThan(0);
          expect(Number.isFinite(toNum(slot.price)), "标价非有限").toBe(true);
          expect(slot.sold, "新上货不该有已售格").toBe(false);

          if (slot.kind === "pill") {
            const def = pillDef(slot.pillId);
            expect(def, `未知丹 id ${slot.pillId}`).toBeDefined();
            expect(def!.recipe?.stoneBase, `货架丹药 ${slot.pillId} 没有丹方石耗`).not.toBeNull();
            expect(
              salePills(major).some((p) => p.id === slot.pillId),
              "丹药越过境界池",
            ).toBe(true);
            expect(slot.count, "丹药格数量应为正").toBeGreaterThan(0);
            // 价 = 丹方石耗 × 2.5（与悬赏/售出同一口径的「购入腿」）
            expect(
              cmp(slot.price, mulN(gn(def!.recipe!.stoneBase!), MARKET_PILL_MARKUP)),
              `第 ${major} 境丹药价与丹方不同源`,
            ).toBe(0);
            // 同架不摆两格同一味丹（生成器用 usedPills 去重）
            expect(pillIds.has(slot.pillId), `丹药 ${slot.pillId} 同架重复`).toBe(false);
            pillIds.add(slot.pillId);
          } else if (slot.kind === "material") {
            expect(["herb", "ore"]).toContain(slot.matId);
            expect(slot.count, "材料格应是标称份数").toBe(MARKET_MAT_COUNT);
            // 价 = stoneByTier(境, 6) × 12（进货单位与出售单位同源，见 marketArbitrage）
            expect(
              cmp(slot.price, mulN(stoneByTier(major, MARKET_MAT_STONE_UNITS), MARKET_MAT_COUNT)),
              `第 ${major} 境材料价与档位不同源`,
            ).toBe(0);
          } else {
            expect(slot.tier, "装备格层级应取当前境界").toBe(major);
            expect(Number.isInteger(slot.minQualityRank)).toBe(true);
            expect(slot.minQualityRank).toBeGreaterThanOrEqual(0);
            expect(slot.minQualityRank).toBeLessThanOrEqual(8);
            if (slot.seedShift !== undefined) {
              expect(Number.isInteger(slot.seedShift), "seedShift 非整数").toBe(true);
              expect(slot.seedShift).toBeGreaterThanOrEqual(0);
              expect(slot.seedShift).toBeLessThan(MARKET_SLOTS);
            }
            // 预览 = 购得：同一 (stockedAt, idx, seedShift) 再生同一件，且可重复
            const first = marketEquipInstance(slot, stock.stockedAt);
            const second = marketEquipInstance(slot, stock.stockedAt);
            expect(stripUid(second), "同参数两次再生不是同一件").toEqual(stripUid(first));
            const rank = qualityDef(first.quality).rank;
            expect(rank, "再生品相低于标价下限").toBeGreaterThanOrEqual(slot.minQualityRank);
            expect(first.tier, "再生层级与格不符（层级 0 由引擎钳到 1）").toBe(
              Math.max(1, slot.tier),
            );
            // 价 = 按**实际品质档**现算（不是按下限）——这正是「买→贡器」无套利的前提
            expect(
              cmp(
                slot.price,
                stoneByTier(
                  slot.tier,
                  MARKET_EQUIP_STONE_BASE + rank * MARKET_EQUIP_STONE_PER_RANK,
                ),
              ),
              `第 ${major} 境第 ${slot.idx} 格标价与实物品相不同源`,
            ).toBe(0);
            const key = `${first.templateId}:${first.quality}`;
            expect(equipKeys.has(key), `同架两格同一件（${key}）`).toBe(false);
            equipKeys.add(key);
          }
          checked += 1;
        }
      }
    }
    // 21 × 12 × 6 = 1512 格
    expect(checked).toBeGreaterThanOrEqual(1512);
  });

  it("MK-1b 旧档无 seedShift 的装备格与 shift=0 同一件（预览/购买零迁移）", () => {
    freshStore();
    const now = T0 + 7;
    const stock = generateMarketStock(0, new RandomService(mulberry32(77)), now);
    let checked = 0;
    for (const slot of stock.goods) {
      if (slot.kind !== "equipment") continue;
      // 模拟旧档：JSON 落盘再读回，undefined 键消失
      const roundTripped = JSON.parse(JSON.stringify(slot)) as MarketEquipSlot;
      expect(roundTripped, "JSON 往返改变了装备格").toEqual(slot);
      expect(stripUid(marketEquipInstance(roundTripped, now)), "旧档装备再生不是同一件").toEqual(
        stripUid(marketEquipInstance({ ...slot, seedShift: 0 } as MarketEquipSlot, now)),
      );
      checked += 1;
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe("不变量 MK-2:买入的 动作 × 结果 有限枚举", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("MK-2 成功时扣款恰为标价、到货恰为标称；已售罄再买不再扣", () => {
    let checked = 0;

    // 材料
    freshStore();
    fund();
    {
      const market = useMarketStore();
      const resources = useResourcesStore();
      market.stock = [
        {
          kind: "material",
          idx: 0,
          matId: "herb",
          count: MARKET_MAT_COUNT,
          price: gn(86.4),
          sold: false,
        },
      ];
      market.stockedAt = T0;
      const before = resources.spiritStone;
      expect(market.buy(0), "材料应买下").toBe("ok");
      expectDelta(sub(before, resources.spiritStone), gn(86.4), "材料扣款");
      expect(resources.herb, "材料到货数量").toBe(MARKET_MAT_COUNT);
      expect(market.stock[0]!.sold, "买下后应标售罄").toBe(true);
      const after = resources.spiritStone;
      expect(market.buy(0), "售罄格再买应被拒").toBe("sold");
      expect(cmp(resources.spiritStone, after), "被拒后不得再扣").toBe(0);
      checked += 5;
    }

    // 丹药
    freshStore();
    fund();
    {
      const market = useMarketStore();
      const resources = useResourcesStore();
      const inventory = useInventoryStore();
      const pillId = SELLABLE_PILLS[0]!.id;
      market.stock = [{ kind: "pill", idx: 0, pillId, count: 2, price: gn(30), sold: false }];
      market.stockedAt = T0;
      const before = resources.spiritStone;
      expect(market.buy(0), "丹药应买下").toBe("ok");
      expectDelta(sub(before, resources.spiritStone), gn(30), "丹药扣款");
      expect(inventory.pills[pillId], "丹药到货数量").toBe(2);
      expect(market.stock[0]!.sold).toBe(true);
      checked += 5;
    }

    // 装备：挑一件再生品相 < 4 的（避免触发品质成就，那笔灵石会混进账里）
    freshStore();
    fund();
    {
      const market = useMarketStore();
      const resources = useResourcesStore();
      const inventory = useInventoryStore();
      const base = legalEquipSlot(0, { tier: 1 });
      const rank = qualityDef(marketEquipInstance(base, T0).quality).rank;
      expect(rank, "前提：装备格再生品相应低于品质成就门槛").toBeLessThan(4);
      const price = stoneByTier(1, MARKET_EQUIP_STONE_BASE + rank * MARKET_EQUIP_STONE_PER_RANK);
      market.stock = [{ ...base, price }];
      market.stockedAt = T0;
      const before = resources.spiritStone;
      expect(market.buy(0), "装备应买下").toBe("ok");
      expectDelta(sub(before, resources.spiritStone), price, "装备扣款");
      expect(inventory.bagItems.length, "装备入包").toBe(1);
      expect(market.stock[0]!.sold).toBe(true);
      checked += 5;
    }

    // 装备 · 行囊满：不得先扣钱
    freshStore();
    fund();
    {
      const market = useMarketStore();
      const resources = useResourcesStore();
      const inventory = useInventoryStore();
      for (let i = 0; i < 130; i += 1) {
        inventory.addEquipment({
          uid: `fill-${i}`,
          templateId: "w_zhuqing",
          quality: "mortal",
          tier: 1,
          level: 0,
          affixes: [],
        });
      }
      expect(inventory.bagFull, "前提：行囊应已满").toBe(true);
      market.stock = [{ ...legalEquipSlot(0, { price: gn(1) }) }];
      market.stockedAt = T0;
      const stoneBefore = resources.spiritStone;
      const bagBefore = bagState();
      expect(market.buy(0), "满包应拒绝装备").toBe("bagfull");
      expect(cmp(resources.spiritStone, stoneBefore), "满包不得扣款").toBe(0);
      expect(bagState(), "满包不得改背包").toBe(bagBefore);
      checked += 3;
    }

    // 失败三路：poor / missing / expired，账上必须一物不动
    const failures: Array<{ name: string; idx: number; want: string; setup: () => void }> = [
      {
        name: "poor",
        idx: 0,
        want: "poor",
        setup: () => {
          const market = useMarketStore();
          market.stock = [
            { kind: "material", idx: 0, matId: "herb", count: 12, price: gn(1e9), sold: false },
          ];
          market.stockedAt = T0;
        },
      },
      {
        name: "missing",
        idx: 99,
        want: "missing",
        setup: () => {
          const market = useMarketStore();
          market.stock = [
            { kind: "material", idx: 0, matId: "herb", count: 12, price: gn(1), sold: false },
          ];
          market.stockedAt = T0;
        },
      },
      {
        name: "expired",
        idx: 0,
        want: "expired",
        setup: () => {
          const market = useMarketStore();
          market.stock = [
            { kind: "material", idx: 0, matId: "herb", count: 12, price: gn(1), sold: false },
          ];
          // 已过换货窗口：buy 内的 sync 会整架换新 → 点下去的是另一格货
          market.stockedAt = T0 - MARKET_REFRESH_SECONDS * 1000;
        },
      },
    ];
    for (const { name, idx, want, setup } of failures) {
      freshStore();
      fund();
      setup();
      const market = useMarketStore();
      const resBefore = resourceState();
      const bagBefore = bagState();
      const questsBefore = JSON.stringify(useQuestsStore().$state);
      expect(market.buy(idx), `${name} 的结果码`).toBe(want);
      expect(resourceState(), `${name} 不得改资源账`).toBe(resBefore);
      expect(bagState(), `${name} 不得改背包`).toBe(bagBefore);
      expect(JSON.stringify(useQuestsStore().$state), `${name} 不得记任务计数`).toBe(questsBefore);
      checked += 5;
    }
    expect(checked).toBeGreaterThanOrEqual(30);
  });

  it("MK-2b 换货边界到毫秒：窗口内照买；正好到点即判 expired 且不改账", () => {
    let checked = 0;
    for (const offset of [-1, 0, 1]) {
      freshStore();
      fund();
      const market = useMarketStore();
      const resources = useResourcesStore();
      market.stock = [
        { kind: "material", idx: 0, matId: "herb", count: 12, price: gn(1), sold: false },
      ];
      market.stockedAt = T0;
      vi.setSystemTime(T0 + MARKET_REFRESH_SECONDS * 1000 + offset);
      const stoneBefore = resources.spiritStone;
      const result = market.buy(0);
      if (offset < 0) {
        expect(result, "窗口内最后 1ms 应照买").toBe("ok");
        expectDelta(sub(stoneBefore, resources.spiritStone), gn(1), "窗内扣款");
        expect(resources.herb, "窗内到货").toBe(12);
      } else {
        expect(result, `跨窗（偏移 ${offset}ms）应判 expired`).toBe("expired");
        expect(cmp(resources.spiritStone, stoneBefore), "跨窗不得扣款").toBe(0);
        expect(resources.herb, "跨窗不得到货").toBe(0);
      }
      checked += 1;
    }
    expect(checked).toBe(3);
  });
});

describe("不变量 MK-3:即时售出守恒（全部可售丹 × 全境界材料）", () => {
  beforeEach(() => {
    freshStore();
    fund();
  });

  it("MK-3 77 味可售丹 × 库存 0/1/2：卖出恰减 1 枚、恰入 1.2×丹方石耗", () => {
    const market = useMarketStore();
    const inventory = useInventoryStore();
    const resources = useResourcesStore();
    let checked = 0;
    for (const pill of SELLABLE_PILLS) {
      for (const stock of [0, 1, 2]) {
        inventory.pills = { [pill.id]: stock };
        const stoneBefore = resources.spiritStone;
        const result = market.sellPill(pill.id);
        if (stock === 0) {
          expect(result, `${pill.id} 无库存应拒售`).toBe(false);
          expect(cmp(resources.spiritStone, stoneBefore), "拒售不得改账").toBe(0);
          expect(inventory.pills[pill.id], "拒售不得扣丹").toBe(0);
        } else {
          expect(result, `${pill.id} 有库存应售出`).toBe(true);
          expect(inventory.pills[pill.id] ?? 0, "卖出恰减 1 枚").toBe(stock - 1);
          expectDelta(
            sub(resources.spiritStone, stoneBefore),
            pillSellPrice(pill.id),
            `${pill.id} 售出价`,
          );
        }
        checked += 1;
      }
    }
    expect(SELLABLE_PILLS.length, "可售丹池不能为空").toBeGreaterThanOrEqual(77);
    expect(checked).toBeGreaterThanOrEqual(77 * 3);
  });

  it("MK-3b 无丹方的事件丹没有价：有库存也不许卖", () => {
    const market = useMarketStore();
    const inventory = useInventoryStore();
    const resources = useResourcesStore();
    let checked = 0;
    for (const pill of UNSELLABLE_PILLS) {
      inventory.pills = { [pill.id]: 3 };
      const stoneBefore = resources.spiritStone;
      expect(market.sellPill(pill.id), `${pill.id} 无丹方却可按价卖`).toBe(false);
      expect(inventory.pills[pill.id], "拒售不得扣丹").toBe(3);
      expect(cmp(resources.spiritStone, stoneBefore), "拒售不得改账").toBe(0);
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(UNSELLABLE_PILLS.length);
  });

  it("MK-3c 材料：五品草跨档扣 12 株（低→高）、玄铁扣 12；售出价 = 3 档 × 12", () => {
    const market = useMarketStore();
    const resources = useResourcesStore();
    let checked = 0;
    const distributions: HerbGrades[] = [
      { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      { 1: 11, 2: 0, 3: 0, 4: 0, 5: 0 },
      { 1: 12, 2: 0, 3: 0, 4: 0, 5: 0 },
      { 1: 7, 2: 5, 3: 0, 4: 0, 5: 3 },
      { 1: 0, 2: 0, 3: 0, 4: 0, 5: 13 },
      { 1: 0, 2: 7, 3: 0, 4: 0, 5: 5 },
    ];
    for (const major of MAJORS) {
      for (const dist of distributions) {
        resources.$patch({ herbs: { ...dist } });
        const total = Object.values(dist).reduce((a, b) => a + b, 0);
        const gradesBefore = { ...resources.herbs };
        const stoneBefore = resources.spiritStone;
        const result = market.sellMaterial("herb", major);
        if (total < MARKET_MAT_COUNT) {
          expect(result, `第 ${major} 境总数 ${total} 不足却售出`).toBe(false);
          expect(resources.herbs, "拒售不得改草账").toEqual(gradesBefore);
          expect(cmp(resources.spiritStone, stoneBefore), "拒售不得改灵石").toBe(0);
        } else {
          expect(result, `第 ${major} 境总数 ${total} 够却拒售`).toBe(true);
          expect(resources.herb, "恰扣 12 株").toBe(total - MARKET_MAT_COUNT);
          // 逐档：只减不增，且只有当低档不够时才会动高档
          let low = 0;
          for (const grade of [1, 2, 3, 4, 5] as const) {
            const before = gradesBefore[grade];
            const after = resources.herbs[grade];
            expect(after, `第 ${grade} 品草不减反增`).toBeLessThanOrEqual(before);
            if (low >= MARKET_MAT_COUNT) expect(after, "低档已够时高档应原样").toBe(before);
            low += before;
          }
          expectDelta(
            sub(resources.spiritStone, stoneBefore),
            materialSellPrice(major),
            `第 ${major} 境材料售出价`,
          );
        }
        // 玄铁：同一份账，独立一格
        resources.$patch({ ore: total });
        const oreBefore = resources.ore;
        const stoneOre = resources.spiritStone;
        const oreResult = market.sellMaterial("ore", major);
        if (total < MARKET_MAT_COUNT) {
          expect(oreResult).toBe(false);
          expect(resources.ore, "玄铁拒售不得改账").toBe(oreBefore);
        } else {
          expect(oreResult).toBe(true);
          expect(resources.ore, "玄铁恰扣 12").toBe(oreBefore - MARKET_MAT_COUNT);
          expectDelta(
            sub(resources.spiritStone, stoneOre),
            materialSellPrice(major),
            `第 ${major} 境玄铁售出价`,
          );
        }
        checked += 2;
      }
    }
    // 21 境 × 6 种分布 × 2 种材料
    expect(checked).toBeGreaterThanOrEqual(21 * 6 * 2);
  });
});

describe("不变量 MK-4:坏档修形的闭合、幂等与负价归零（F29 的守恒面）", () => {
  beforeEach(() => {
    freshStore();
    fund();
  });

  it("MK-4 20 种坏货架 / 9 种坏寄卖：修完落回定义域，再修一次逐字段不变", () => {
    const market = useMarketStore();
    let checked = 0;
    const badSlots: unknown[] = [
      { kind: "bogus", idx: 0, price: gn(1), sold: false }, // 认不得的门类
      { idx: 0, price: gn(1), sold: false }, // 缺 kind
      null,
      "not an object",
      42,
      { kind: "pill", idx: 0, pillId: "nope", count: 1, price: gn(1), sold: false },
      { kind: "pill", idx: -3, pillId: SELLABLE_PILLS[0]!.id, count: 0, price: gn(1), sold: 1 },
      {
        kind: "pill",
        idx: 0,
        pillId: SELLABLE_PILLS[0]!.id,
        count: -5,
        price: gn(-7),
        sold: false,
      },
      { kind: "material", idx: 0, matId: "wood", count: 12, price: gn(1), sold: false },
      { kind: "material", idx: 0, matId: "herb", count: 0, price: { m: -100, e: 0 }, sold: false },
      { kind: "material", idx: 0, matId: "ore", count: 3.7, price: { m: -1, e: 5 }, sold: false },
      {
        kind: "equipment",
        idx: 0,
        tier: -3,
        minQualityRank: -1,
        seedShift: 99,
        price: { m: -0.5, e: 2 },
        sold: true,
      },
      { kind: "equipment", idx: 0, tier: 3.9, minQualityRank: 12, seedShift: 1.5, price: gn(1) },
      { kind: "equipment", idx: 0, tier: 1, minQualityRank: 0, price: { m: NaN, e: 0 } },
      { kind: "equipment", idx: 0, tier: 1, minQualityRank: 0, price: { m: Infinity, e: 0 } },
      { kind: "equipment", idx: 0, tier: 1, minQualityRank: 0, price: "cheap" },
      // 重号：修形要重排成唯一格号
      { kind: "material", idx: 0, matId: "herb", count: 12, price: gn(1), sold: false },
      { kind: "material", idx: 0, matId: "ore", count: 12, price: gn(1), sold: false },
      { kind: "pill", idx: 0, pillId: SELLABLE_PILLS[0]!.id, count: 1, price: gn(1), sold: false },
      { kind: "pill", idx: 0, pillId: SELLABLE_PILLS[0]!.id, count: 1, price: gn(1), sold: false },
    ];
    market.stock = badSlots as unknown as MarketSlot[];
    market.stockedAt = -1;
    market.sanitize();
    expect(market.stockedAt, "上货时刻应夹回非负").toBeGreaterThanOrEqual(0);
    expect(market.stock.length, "全是坏格时才应清空").toBeGreaterThan(0);
    const idxSeen = new Set<number>();
    for (const slot of market.stock) {
      expect(["pill", "material", "equipment"]).toContain(slot.kind);
      expect(Number.isInteger(slot.idx), "格号应为整数").toBe(true);
      expect(slot.idx).toBeGreaterThanOrEqual(0);
      expect(idxSeen.has(slot.idx), `修形后格号重复：${slot.idx}`).toBe(false);
      idxSeen.add(slot.idx);
      expect(Number.isFinite(slot.price.m), "标价尾数非有限").toBe(true);
      expect(Number.isFinite(slot.price.e), "标价指数非有限").toBe(true);
      expect(slot.price.m, "负价必须归零（F29）").toBeGreaterThanOrEqual(0);
      if (slot.price.m === 0) expect(slot.price.e, "零价必须是 {0,0}").toBe(0);
      expect(typeof slot.sold).toBe("boolean");
      if (slot.kind === "pill") {
        expect(pillDef(slot.pillId), `修形后仍是未知丹 id：${slot.pillId}`).toBeDefined();
        expect(slot.count).toBeGreaterThanOrEqual(1);
      } else if (slot.kind === "material") {
        expect(["herb", "ore"]).toContain(slot.matId);
        expect(slot.count).toBeGreaterThanOrEqual(1);
      } else {
        expect(slot.tier).toBeGreaterThanOrEqual(0);
        expect(slot.minQualityRank).toBeGreaterThanOrEqual(0);
        if (slot.seedShift !== undefined) {
          expect(Number.isInteger(slot.seedShift)).toBe(true);
          expect(slot.seedShift).toBeGreaterThanOrEqual(0);
          expect(slot.seedShift).toBeLessThan(MARKET_SLOTS);
        }
      }
      checked += 1;
    }
    // 修形幂等：再修一次逐字段不变
    const once = JSON.parse(JSON.stringify(market.stock)) as MarketSlot[];
    market.sanitize();
    expect(market.stock, "修形不是幂等的").toEqual(once);

    // 坏寄卖：坏形状丢弃、时刻/格号夹回、价格归零，且幂等
    market.consign = [
      { slot: -3, tier: -1, qualityRank: -1, price: { m: -5, e: 0 }, finishAt: 5, name: 7 },
      { slot: 0, tier: 1, qualityRank: 0, price: gn(10), finishAt: -5, name: "过期负时刻" },
      { slot: 1, tier: 2.7, qualityRank: 8.9, price: gn(-1), finishAt: 12.5, name: "" },
      null,
      { tier: 1, qualityRank: 0, price: gn(1), finishAt: 3 }, // 缺 finishAt
      { slot: -1, tier: 0, qualityRank: 0, price: {}, finishAt: 1, name: 3 },
      { slot: 0, tier: 1, qualityRank: 0, price: gn(10), finishAt: NaN, name: "坏时刻" },
      { slot: 0, tier: 1, qualityRank: 0, price: gn(10), finishAt: "soon", name: "坏时刻2" },
      { slot: 5, tier: 1, qualityRank: 0, price: { m: -3, e: 2 }, finishAt: 9, name: "超格" },
    ] as unknown as ConsignPost[];
    market.sanitize();
    const slots = new Set<number>();
    // 坏档一次带回超过两笔寄卖时，「格号唯一」不再成立（B15，见 boundaryLaws.spec）
    // —— 这里只断言「每笔落回 [0, 格数)」；唯一性只在合法规模（≤2 笔）下要求。
    for (const post of market.consign) {
      expect(Number.isInteger(post.slot), "寄卖格号应为整数").toBe(true);
      expect(post.slot).toBeGreaterThanOrEqual(0);
      expect(post.slot).toBeLessThan(MARKET_CONSIGN_SLOTS);
      if (market.consign.length <= MARKET_CONSIGN_SLOTS) {
        expect(slots.has(post.slot), "两笔以内的寄卖格号应唯一").toBe(false);
      }
      slots.add(post.slot);
      expect(Number.isInteger(post.finishAt), "到期时刻应为整数").toBe(true);
      expect(post.finishAt).toBeGreaterThanOrEqual(0);
      expect(post.price.m, "寄卖负价必须归零").toBeGreaterThanOrEqual(0);
      expect(post.tier).toBeGreaterThanOrEqual(0);
      expect(post.qualityRank).toBeGreaterThanOrEqual(0);
      expect(typeof post.name).toBe("string");
      checked += 1;
    }
    const consignOnce = JSON.parse(JSON.stringify(market.consign));
    market.sanitize();
    expect(market.consign, "寄卖修形不是幂等的").toEqual(consignOnce);
    expect(checked).toBeGreaterThan(14);
  });

  it("MK-4b 合法货架（21 境 × 2 种子）经修形是恒等，合法寄卖同理", () => {
    let checked = 0;
    for (const major of MAJORS) {
      for (const seed of [7, 99]) {
        const stock = generateMarketStock(
          major,
          new RandomService(mulberry32(seed * 31 + major)),
          T0 + seed,
        );
        freshStore();
        const market = useMarketStore();
        market.stock = stock.goods;
        market.stockedAt = stock.stockedAt;
        market.consign = [
          {
            slot: 0,
            tier: major,
            qualityRank: 3,
            price: consignPrice(major, 3),
            finishAt: stock.stockedAt + MARKET_CONSIGN_SECONDS * 1000,
            name: "合法寄卖",
          },
        ];
        const stockBefore = JSON.parse(JSON.stringify(market.stock));
        const consignBefore = JSON.parse(JSON.stringify(market.consign));
        market.sanitize();
        expect(market.stock, `第 ${major} 境合法货架被修形改动了`).toEqual(stockBefore);
        expect(market.consign, `第 ${major} 境合法寄卖被修形改动了`).toEqual(consignBefore);
        expect(market.stockedAt, "合法上货时刻被修形改动").toBe(stock.stockedAt);
        checked += 2;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(21 * 2 * 2);
  });
});

describe("不变量 MK-5:寄卖生命周期（到期边界 × 逐笔入账 × 格号回收）", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("MK-5 入格定价、两格满、离包即定；到期边界恰为 finishAt", () => {
    freshStore();
    fund();
    const market = useMarketStore();
    const inventory = useInventoryStore();
    inventory.addEquipment({
      uid: "s1",
      templateId: "w_zhuqing",
      quality: "fine",
      tier: 3,
      level: 0,
      affixes: [],
    });
    inventory.addEquipment({
      uid: "s2",
      templateId: "w_zhuqing",
      quality: "earth",
      tier: 5,
      level: 0,
      affixes: [],
    });
    let checked = 0;
    expect(market.consignEquip("s1", T0), "第一格应成功").toBe("ok");
    // 未知件：未满格时才走得到这一支（满格的判断在更前面）
    expect(market.consignEquip("nope", T0), "未知件应拒").toBe("missing");
    expect(market.consignEquip("s2", T0), "第二格应成功").toBe("ok");
    expect(market.consign.length, "寄卖格数上限").toBe(MARKET_CONSIGN_SLOTS);
    expect(
      market.consign.map((p) => p.slot),
      "格号应 0..n-1",
    ).toEqual([0, 1]);
    expect(inventory.findItem("s1"), "寄卖即离包").toBeUndefined();
    expect(inventory.findItem("s2"), "寄卖即离包").toBeUndefined();
    // 定价 = consignPrice(阶, 品质档)；两笔不同档必须不同价
    const fine = market.consign.find((p) => p.tier === 3)!;
    expect(cmp(fine.price, consignPrice(3, qualityDef("fine").rank)), "寄卖价与品质档不同源").toBe(
      0,
    );
    expect(
      toNum(market.consign.find((p) => p.tier === 5)!.price),
      "更高品质档的寄卖价应更高",
    ).toBeGreaterThan(toNum(fine.price));
    for (const post of market.consign) {
      expect(post.finishAt, "寄卖时长应为 2400s").toBe(T0 + MARKET_CONSIGN_SECONDS * 1000);
      checked += 1;
    }
    // 满格拒收：第三件不进格、不离包
    inventory.addEquipment({
      uid: "s3",
      templateId: "w_zhuqing",
      quality: "fine",
      tier: 1,
      level: 0,
      affixes: [],
    });
    expect(market.consignEquip("s3", T0), "两格满后应拒收").toBe("full");
    expect(inventory.findItem("s3"), "拒收不得离包").toBeDefined();

    // 到期边界：finishAt-1 不入账、finishAt 入账、之后不再重复入账
    const resources = useResourcesStore();
    const first = market.consign[0]!;
    const second = market.consign[1]!;
    const before = resources.spiritStone;
    expect(market.collectConsign(first.finishAt - 1), "未到时不入账").toEqual([]);
    expect(cmp(resources.spiritStone, before), "未到时不得改账").toBe(0);
    const credits = market.collectConsign(first.finishAt);
    expect(credits, "到点应结清两笔").toEqual([first.name, second.name]);
    expectDelta(sub(resources.spiritStone, before), add(first.price, second.price), "两笔寄卖入账");
    expect(market.consign, "结清后寄卖表应清空").toEqual([]);
    const after = resources.spiritStone;
    expect(market.collectConsign(first.finishAt + 1), "重复收割应空").toEqual([]);
    expect(cmp(resources.spiritStone, after), "重复收割不得入账").toBe(0);
    checked += 6;
    expect(checked).toBeGreaterThanOrEqual(6);
  });

  it("MK-5b 一笔先到期：只结到期的，余下格号回收为 0，总额只计一次", () => {
    freshStore();
    fund();
    const market = useMarketStore();
    const inventory = useInventoryStore();
    const resources = useResourcesStore();
    inventory.addEquipment({
      uid: "a",
      templateId: "w_zhuqing",
      quality: "fine",
      tier: 2,
      level: 0,
      affixes: [],
    });
    inventory.addEquipment({
      uid: "b",
      templateId: "w_zhuqing",
      quality: "earth",
      tier: 4,
      level: 0,
      affixes: [],
    });
    expect(market.consignEquip("a", T0)).toBe("ok");
    expect(market.consignEquip("b", T0)).toBe("ok");
    // 人为把两笔的到期时刻拆开：a 先到，b 后到
    const later = T0 + MARKET_CONSIGN_SECONDS * 1000 * 2;
    market.consign = market.consign.map((p, i) => ({
      ...p,
      finishAt: i === 0 ? T0 + 5000 : later,
    }));
    const [a, b] = market.consign;
    let checked = 0;
    const stone0 = resources.spiritStone;
    const credits = market.collectConsign(a!.finishAt);
    expect(credits, "只结先到期的那一笔").toEqual([a!.name]);
    expectDelta(sub(resources.spiritStone, stone0), a!.price, "先到期一笔的入账");
    expect(market.consign.length, "未到期的仍留着").toBe(1);
    expect(market.consign[0]!.slot, "余下格号回收为 0").toBe(0);
    expect(market.consign[0]!.finishAt, "余下那笔的到期时刻不变").toBe(b!.finishAt);
    // 提前收割未来那笔：不得入账
    const stone1 = resources.spiritStone;
    expect(market.collectConsign(later - 1)).toEqual([]);
    expect(cmp(resources.spiritStone, stone1), "未到期不得入账").toBe(0);
    // 到点后恰入账一次
    const stone2 = resources.spiritStone;
    expect(market.collectConsign(later)).toEqual([b!.name]);
    expectDelta(sub(resources.spiritStone, stone2), b!.price, "后到期一笔的入账");
    expect(market.consign).toEqual([]);
    const stone3 = resources.spiritStone;
    expect(market.collectConsign(later + 1)).toEqual([]);
    expect(cmp(resources.spiritStone, stone3), "同一笔不得二次入账").toBe(0);
    checked += 6;
    expect(checked).toBeGreaterThanOrEqual(6);
  });

  it("MK-5c 收款名与笔数同源：收割返回的名字数恰等于到期笔数", () => {
    let checked = 0;
    for (let n = 0; n < MARKET_CONSIGN_SLOTS; n += 1) {
      freshStore();
      vi.setSystemTime(T0);
      fund();
      const inventory = useInventoryStore();
      const market = useMarketStore();
      for (let i = 0; i < n; i += 1) {
        inventory.addEquipment({
          uid: `m${i}`,
          templateId: "w_zhuqing",
          quality: "fine",
          tier: 2,
          level: 0,
          affixes: [],
        });
        expect(market.consignEquip(`m${i}`, T0)).toBe("ok");
      }
      const due = T0 + MARKET_CONSIGN_SECONDS * 1000;
      const credits = market.collectConsign(due);
      expect(credits.length, `${n} 笔到期应回 ${n} 个名字`).toBe(n);
      expect(market.consign.length).toBe(0);
      checked += 1;
    }
    expect(checked).toBe(MARKET_CONSIGN_SLOTS);
  });
});
