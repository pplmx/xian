/**
 * 边界登记 · 既有未证项的可判定部分（B13 / B15 / B16 与装备老档口径）
 *
 * 这三条不是本轮三个证明组里的「新不变量」，而是 `docs/verification/property-tests.md`
 * 已登记、但**没有被形式化断言**的边界。这里只做两件事：
 *   ① 把其中可判定的那一半变成机械判据（现状是红的就保留红的事实，不修产品源码）；
 *   ② 把「不可判定的那一半为什么不可判定 / 为什么只影响坏档」写成前提。
 *
 *   BL-1（B13，灵脉修形，已被 F-new3 收紧）：`dongfu.sanitize()` 从前只把非有限/
 *        负数归零、不取整，于是持久化 `insightPoints=3.7` 时参悟折扣按 3.7 算
 *        （0.0148），而点数汇总与每点效果按 `floor(3.7)=3` 算（0.012），两个读数不同源。
 *        F-new3 把修形改为**按已知 `VeinId` 白名单重建、值取有限非负整数、未知键丢弃**
 *        （单值另加防溢上界；不按游容量 100 封顶 —— 那半边仍是 B13），持久化坏值不再
 *        能带着小数进内存 —— 下面断言的是收紧后的口径；纯函数 `insightDiscountOf`
 *        对分数入参的 floor 分歧仍在（运行期直接喂分数时可达），故保留 0..200 点扫描
 *        作为该纯函数的边界。
 *   BL-2（B15，寄卖格号）：坏档一笔 `slot=1` 时，下一次寄卖算出的格号与既有格重号；
 *        一次带回 ≥3 笔寄卖时修形本身也会把尾部夹成同号（货架那一路会重排成唯一格号，
 *        两处口径不同）。**但 `collectConsign` 仍逐笔入账**——重号只影响柜面行。
 *   BL-3（B16，一键交换版）：`claim` 只保证「这一次调用」要么落在它看到的那一版、
 *        要么返回 `expired`。一批 N 次调用不构成原子批：第一单把板换新后，后续单
 *        看到的 `before` 就是新板，会替玩家交掉他没看过的货。修复应在视图侧
 *        （`MarketView.claimAllAuto` 先记板引用），门店层无处可判——本仓只登记。
 *   BL-4（换版守卫的空板缺口）：`buy` 的 `expired` 守卫要求 `before.length > 0`。
 *        货架为空（首次进店尚未 sync、或坏档清空）时 sync 会在同一次调用里上货并成交
 *        —— 玩家没看过这架货。界面在空货架不渲染购买入口，故不可达，只登记。
 *   BL-5（装备老档口径）：「折算不增」在**有账本**时成立（EQ-3 已全域证明）；无账本
 *        的老档按标价补算，遇到 `forgeDiscount > 20%` 的装束时，退回的八成高于实付
 *        的 `max(0.4,1-d)` 成 —— 这是 `core/salvage.ts` 文件头写明的老档口径。
 *        产品每次强化都写 `invested`，只有读旧档 / 手改档删掉该字段才走得到。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { resetSaveReader } from "@/core/singleWriter";
import { useDongfuStore } from "@/stores/dongfu";
import { useMarketStore } from "@/stores/market";
import { useBountyStore } from "@/stores/bounty";
import { useInventoryStore } from "@/stores/inventory";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { add, cmp, gn, gnZero, sub, toNum } from "@/utils/gnum";
import { insightDiscountOf, INSIGHT_DISCOUNT_PER_POINT } from "@/data/veins";
import { upgradeCost } from "@/core/formulas";
import { enhanceInvested, salvageOf } from "@/core/salvage";
import { upgradeEquipment } from "@/core/forge";
import { BOUNTY_REFRESH_SECONDS } from "@/data/bounty";
import { MARKET_REFRESH_SECONDS, MARKET_CONSIGN_SECONDS } from "@/data/market";
import { qualityDef } from "@/data/qualities";
import type { ConsignPost } from "@/data/market";
import type { EquipmentInstance } from "@/types";

const T0 = 1_700_000_000_000;
const WINDOW_MS = BOUNTY_REFRESH_SECONDS * 1000;

function freshStore(major = 0): void {
  setActivePinia(createPinia());
  resetSaveReader();
  const player = usePlayerStore();
  player.initCharacter("边界登记", { roots: [] } as never);
  if (major !== 0) player.$patch({ major });
  useResourcesStore().addStone(gn(1e6));
}

describe("边界登记 BL-1（B13，已被 F-new3 收紧）：灵脉点数按白名单重建并取整", () => {
  it("BL-1 sanitize 把坏值取整、丢弃未知键；修形后折扣与点数汇总同源", () => {
    setActivePinia(createPinia());
    resetSaveReader();
    const dongfu = useDongfuStore();
    // 坏档形状：两点各写成 3.7，另带一个白名单之外的键
    dongfu.$patch({
      veinPoints: { ...dongfu.veinPoints, gather: 3.7, insight: 3.7, ghost: 99 },
    } as never);
    dongfu.sanitize();
    // F-new3 的收紧：值取有限非负整数，未知键丢弃
    expect(dongfu.veinPoints.insight, "小数应取整").toBe(3);
    expect(dongfu.veinPoints.gather).toBe(3);
    expect(Object.hasOwn(dongfu.veinPoints, "ghost"), "白名单外的键应丢弃").toBe(false);

    // 修形后三个读数同源：折扣按 3、汇总 3+3、每点效果按 3
    expect(dongfu.insightDiscount, "修形后折扣 = 3 × 每点").toBeCloseTo(
      3 * INSIGHT_DISCOUNT_PER_POINT,
      12,
    );
    expect(dongfu.veinTotal, "已投总点数").toBe(3 + 3);
    expect(dongfu.veinMods.cultivationSpeed, "每点效果按 3 点缩放（3 × 0.4%）").toBeCloseTo(
      3 * 0.004,
      12,
    );

    /*
     * 纯函数那一半的边界仍在：`insightDiscountOf` 对分数入参直接按分数算，而引擎的
     * 汇总/每点效果按 floor 算 —— 运行期若绕过修形直接喂分数，两个读数仍会分家。
     * 读档链已由 F-new3 把持久化小数夹成整数，故这只是纯函数入口的边界。
     */
    expect(insightDiscountOf(3.7), "分数入参按分数算").not.toBeCloseTo(insightDiscountOf(3), 12);

    // 折扣单调、非负、封顶 0.5（坏点数值不会把它推成无穷）
    let checked = 0;
    let previous = -1;
    for (let points = 0; points <= 200; points += 1) {
      const discountValue = insightDiscountOf(points);
      expect(discountValue).toBeGreaterThanOrEqual(previous);
      expect(discountValue).toBeGreaterThanOrEqual(0);
      expect(discountValue).toBeLessThanOrEqual(0.5);
      previous = discountValue;
      checked += 1;
    }
    expect(insightDiscountOf(-50), "负点数应夹到 0").toBe(0);
    expect(insightDiscountOf(1e6), "封顶 0.5").toBe(0.5);
    expect(checked).toBeGreaterThanOrEqual(201);
  });
});

describe("边界登记 BL-2（B15）：寄卖重号只影响柜面行，不吞钱", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    freshStore();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("BL-2 坏档 slot=1 → 下一次寄卖重号；一次带回 3 笔时修形也重号；但两笔都入账", () => {
    const market = useMarketStore();
    const inventory = useInventoryStore();
    const resources = useResourcesStore();
    // 坏档：单笔寄卖写成非连续格号 1（上限 2）
    market.consign = [
      { slot: 1, tier: 1, qualityRank: 0, price: gn(10), finishAt: T0 + 1000, name: "旧笔" },
    ] as ConsignPost[];
    inventory.addEquipment({
      uid: "n1",
      templateId: "w_zhuqing",
      quality: "fine",
      tier: 1,
      level: 0,
      affixes: [],
    });
    expect(market.consignEquip("n1", T0), "新的寄卖仍应成功").toBe("ok");
    // 第一笔占 1 → max(slot+1)=2 → 夹到 1：两笔重号（现状）
    expect(
      market.consign.map((p) => p.slot),
      "坏档后下一次寄卖会重号（B15 现状）",
    ).toEqual([1, 1]);
    // 但两笔到期都被结算：金额不吞
    const before = resources.spiritStone;
    const expected = add(market.consign[0]!.price, market.consign[1]!.price);
    const credits = market.collectConsign(T0 + MARKET_CONSIGN_SECONDS * 1000 + 1);
    expect(credits.length, "重号不吞笔数").toBe(2);
    expect(toNum(sub(resources.spiritStone, before)), "两笔寄卖价之和应入账").toBeCloseTo(
      toNum(expected),
      6,
    );
    expect(market.consign, "到期后应清空").toEqual([]);

    // 一次带回 3 笔（坏档）时，修形自身也会把尾部夹成同号；货架那一路则会重排成唯一格号
    freshStore();
    const market2 = useMarketStore();
    market2.consign = [
      { slot: 0, tier: 1, qualityRank: 0, price: gn(1), finishAt: T0 + 1, name: "a" },
      { slot: 0, tier: 1, qualityRank: 0, price: gn(1), finishAt: T0 + 1, name: "b" },
      { slot: 0, tier: 1, qualityRank: 0, price: gn(1), finishAt: T0 + 1, name: "c" },
    ] as ConsignPost[];
    market2.stock = [
      { kind: "material", idx: 0, matId: "herb", count: 12, price: gn(1), sold: false },
      { kind: "material", idx: 0, matId: "ore", count: 12, price: gn(1), sold: false },
      { kind: "material", idx: 0, matId: "herb", count: 12, price: gn(1), sold: false },
    ];
    market2.sanitize();
    expect(
      market2.stock.map((s) => s.idx),
      "货架修形会重排成唯一格号",
    ).toEqual([0, 1, 2]);
    expect(
      new Set(market2.consign.map((p) => p.slot)).size,
      "寄卖修形对 ≥3 笔不保证唯一（B15 现状）",
    ).toBeLessThan(3);
    // 三笔仍逐笔入账
    const res2 = useResourcesStore();
    const before2 = res2.spiritStone;
    expect(market2.collectConsign(T0 + 10).length, "三笔都应被收割").toBe(3);
    expect(toNum(sub(res2.spiritStone, before2)), "三笔之和应入账").toBeCloseTo(3, 6);
  });
});

describe("边界登记 BL-3（B16）：一键交的换版竞态——单次原子、批量不原子", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    freshStore();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("BL-3 换版当刻第一单 expired，第二单在新板上成交（B16 现状）", () => {
    const bounty = useBountyStore();
    const resources = useResourcesStore();
    bounty.sync(T0);
    const board = bounty.orders;
    resources.addSmall("ore", 100);
    resources.addSmall("herb", 100);
    // 拨到换版当刻：第一次 claim 自己触发 sync，整版换新
    vi.setSystemTime(T0 + WINDOW_MS);
    const stoneBefore = resources.spiritStone;
    expect(bounty.claim(0), "第一单应判 expired").toBe("expired");
    expect(bounty.orders, "板已被第一单换新").not.toBe(board);
    expect(cmp(resources.spiritStone, stoneBefore), "expired 不得改账").toBe(0);
    // 第二单：before 就是新板，所以照常成交 —— 玩家没看过这张单
    const newOrder = bounty.orders[1]!;
    expect(newOrder, "第二单来自新板").not.toBe(board[1]);
    const resBefore = JSON.stringify(resources.$state);
    const result = bounty.claim(1);
    expect(result, "第二单会在新板上成交（B16 现状）").toBe("ok");
    expect(newOrder.claimed, "新板第二单被盖了已交").toBe(true);
    // 扣的是玩家手里的货、赏的是新单面值：账确实动了
    expect(JSON.stringify(resources.$state)).not.toBe(resBefore);
    expect(toNum(sub(resources.spiritStone, stoneBefore)), "赏格应为新单面值").toBeCloseTo(
      toNum(newOrder.reward),
      6,
    );
    // 单次调用的守卫本身是成立的：它只保证「要么自己那一版、要么 expired」
    // —— 所以修复点不在门店层（见 property-tests.md 的 B16）。
    expect(bounty.orders.length).toBe(4);
  });
});

describe("边界登记 BL-4：换版守卫的空板缺口（界面不可达）", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    freshStore();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("BL-4 空货架首购：sync 在同一次 buy 里上货并成交（before.length===0 跳过 expired 守卫）", () => {
    const market = useMarketStore();
    const resources = useResourcesStore();
    expect(market.stock.length, "前提：空货架").toBe(0);
    expect(market.stockedAt).toBe(0);
    const stoneBefore = resources.spiritStone;
    const result = market.buy(0);
    // 现状：货架为空时守卫不触发 → 在同一调用里上货 + 成交
    expect(result, "空板首购会在新架成交（现状）").toBe("ok");
    expect(market.stockedAt, "同一次 buy 内已上货").toBe(T0);
    expect(market.stock.length, "货架已被填满").toBeGreaterThan(0);
    expect(toNum(sub(stoneBefore, resources.spiritStone)), "钱确实被扣了").toBeGreaterThan(0);
    // 不可达理由：界面在空货架不渲染购买入口；这条仅登记守卫的「空板」缺口。
    expect(MARKET_REFRESH_SECONDS, "货架换货周期应是常量（判据非空转）").toBeGreaterThan(0);
    expect(MARKET_CONSIGN_SECONDS).toBeGreaterThan(0);
  });
});

describe("边界登记 BL-5：无账本老档 + 折扣 > 20% 时，折算高于实付", () => {
  it("BL-5 老档按标价补算：0.8 × 标价 > max(0.4, 1−d) × 标价（d=0.5 时 1.6 倍）", () => {
    const tier = 3;
    const rank = qualityDef("earth").rank;
    const level = 5;
    const discount = 0.5;
    // 老档：件上没有 invested，按 level 逐级标价补算（core/salvage 文件头的既有口径）
    const legacy: EquipmentInstance = {
      uid: "old",
      templateId: "w_zhuqing",
      quality: "earth",
      tier,
      level,
      affixes: [],
    };
    const formula = enhanceInvested(legacy);
    let paidDust = 0;
    let paidStone = gnZero();
    for (let i = 0; i < level; i += 1) {
      const c = upgradeCost(i, tier, rank, discount);
      paidDust += c.dust;
      paidStone = add(paidStone, c.stone);
    }
    const refund = salvageOf(legacy);
    const base = salvageOf({ ...legacy, level: 0, invested: { dust: 0, stone: gnZero() } }).dust;
    // 现状：返还按标价的八成，而实付只有标价的一半（折扣 0.5）
    expect(refund.dust - base, "老档返还尘按标价八成").toBe(Math.floor(formula.dust * 0.8));
    expect(refund.dust - base, "老档返还尘高于实付（B-EQ 边界现状）").toBeGreaterThan(paidDust);
    expect(cmp(refund.stone, paidStone), "老档返还灵石高于实付（边界现状）").toBeGreaterThan(0);
    // 产品路径每次强化都写 invested —— 所以这条只在读旧档/手改档删掉字段时可达
    freshStore();
    const inventory = useInventoryStore();
    const resources = useResourcesStore();
    resources.addSmall("dust", 1_000_000);
    inventory.addEquipment({ ...legacy, uid: "u", level: 0 });
    expect(upgradeEquipment("u"), "产品路径强化一次应成功").toBe(true);
    expect(inventory.findItem("u")!.level, "等级 +1").toBe(1);
    expect(
      inventory.findItem("u")!.invested,
      "产品路径会写账本（故「折算不增」在 EQ-3 的域内成立）",
    ).toBeDefined();
    expect(toNum(resources.spiritStone)).toBeGreaterThan(0);
    void gnZero;
  });
});
