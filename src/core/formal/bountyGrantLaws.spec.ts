/**
 * 形式化验证 · 悬赏板（订单定义域 / 交货守恒 / 贡器 / 换版边界）
 *
 * 既有判据的分工:
 *   · `core/bountyEconomics.spec` 只量「售出价 < 悬赏价 < 购入价」这条带子（常量关系）；
 *   · `stores/bounty.spec` 从合法板出发、每类单走一步；
 *   · `core/fuzz/bountyFuzz` 从坏档与坏输入对抗搜索，并登记 B16/B17。
 *
 * 这一份补的是**全域 + 守恒等式**：
 *
 *   BT-1 订单定义域：21 境 × 7 个换版窗口 × 4 张单。四类各一张、单号 0..3、
 *        募材/募丹/贡器的目标、价、添头逐字段由数据现算；换版窗口内丹 id 稳定、
 *        跨窗口按池长轮转。
 *   BT-2 交货守恒（材料/丹药）：库存 × 已交的有限枚举。交得起时**恰好扣 target、
 *        恰好发 reward（丹药另加 extra 悟道）**；交不起 / 已交 / 单号不存在时账上
 *        一物不动。「发赏守恒」在这里是等式，不是「变多了」。
 *   BT-3 贡器守恒：`claimEquip` 点选是唯一成交路径；`claim()` 对贡器单只答
 *        「要挑一件（needsPick）」或「一件够格的都没有（nobag）」，绝不自动交件
 *        （B75 之前它会顺走行囊第一件）。只按**实际交出的那件**（阶 + 品质）结算；
 *        不够门槛拒收且不动账；赏格严格低于同阶同档的坊市购入价、高于摆摊寄卖价
 *        —— 这条价差是「交贡器无套利」的完整形式。
 *   BT-4 换版边界：窗口内不换、正好到点换；换版后旧单号判 expired、账不动的**单次**
 *        原子性（批量的非原子性是 B16，边界，见 boundaryLaws.spec）。
 *   BT-5 坏档修形：坏单丢弃 / 字段夹回 / 单号重排连续 / 负赏归零 / 幂等；
 *        合法板（21 境）经修形是恒等。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { resetSaveReader } from "@/core/singleWriter";
import { useBountyStore } from "@/stores/bounty";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useInventoryStore } from "@/stores/inventory";
import { gn, cmp, mulN, sub, toNum } from "@/utils/gnum";
import { salePills, consignPrice } from "@/core/marketService";
import { bountyRemainingSec, equipBountyReward, generateBounty } from "@/core/bountyService";
import { stoneByTier } from "@/core/formulas";
import { qualityDef, QUALITIES } from "@/data/qualities";
import { pillDef } from "@/data/pills";
import {
  BOUNTY_MAT_TARGET,
  BOUNTY_MAT_UNIT_AMOUNT,
  BOUNTY_PILL_COUNT,
  BOUNTY_PILL_REWARD_FACTOR,
  BOUNTY_PILL_WUDAO,
  BOUNTY_REFRESH_SECONDS,
  BOUNTY_SLOTS,
  type BountySlot,
} from "@/data/bounty";
import { MARKET_EQUIP_STONE_BASE, MARKET_EQUIP_STONE_PER_RANK } from "@/data/market";
import type { GNum } from "@/types";

const T0 = 1_700_000_000_000;
const WINDOW = BOUNTY_REFRESH_SECONDS * 1000;
const MAJORS = Array.from({ length: 21 }, (_, i) => i);
/** 覆盖「0 窗口首日 / 窗口末毫秒 / 跨多个窗口 / 真实墙钟」四类 now */
const NOWS = [0, 1, WINDOW, WINDOW - 1, WINDOW * 7 + 123, T0, T0 + WINDOW * 3];

function freshStore(major = 0): void {
  setActivePinia(createPinia());
  resetSaveReader();
  const player = usePlayerStore();
  player.initCharacter("形式化", { roots: [] } as never);
  if (major !== 0) player.$patch({ major });
  useResourcesStore().addStone(gn(1e6));
}

function expectDelta(delta: GNum, expected: GNum, what: string): void {
  const got = toNum(delta);
  const want = toNum(expected);
  const tolerance = Math.abs(want) * 1e-9 + 1e-12;
  expect(Math.abs(got - want), `${what}:实际 ${got} ≠ 期望 ${want}`).toBeLessThanOrEqual(tolerance);
}

function resourcesState(): string {
  return JSON.stringify(useResourcesStore().$state);
}

function inventoryState(): string {
  const inventory = useInventoryStore();
  return JSON.stringify({ pills: inventory.pills, bag: inventory.bagItems.map((i) => i.uid) });
}

function orderOf(board: BountySlot[], kind: BountySlot["kind"]): BountySlot {
  const found = board.find((o) => o.kind === kind);
  expect(found, `板上缺 ${kind} 单`).toBeDefined();
  return found!;
}

describe("不变量 BT-1:订单定义域（21 境 × 7 个换版窗口）", () => {
  it("BT-1 四类各一张、单号 0..3；目标/赏格/添头逐项由数据现算", () => {
    let checked = 0;
    for (const major of MAJORS) {
      for (const now of NOWS) {
        const board = generateBounty(major, now);
        expect(board.length, `第 ${major} 境/now=${now} 的单数`).toBe(BOUNTY_SLOTS);
        expect(
          board.map((o) => o.idx),
          "单号应连续 0..n-1（claim 按单号 find）",
        ).toEqual([0, 1, 2, 3]);
        expect(board.map((o) => o.kind).sort(), "四类应各一张，不许缺类/重复").toEqual([
          "equip",
          "herb",
          "ore",
          "pill",
        ]);
        for (const order of board) {
          expect(order.claimed, "新板不该有已交单").toBe(false);
          expect(order.kindId, "kindId 应是字符串").toBeTypeOf("string");
          expect(order.extra, "添头应是非负整数").toBeGreaterThanOrEqual(0);
          expect(Number.isFinite(order.reward.m), "赏格尾数应有限").toBe(true);
          expect(Number.isFinite(toNum(order.reward)), "赏格应有限").toBe(true);
          expect(order.reward.m, "赏格不应为负").toBeGreaterThanOrEqual(0);
        }

        // 募材：灵草与玄铁同量同价（同一份 matReward；交草比交铁便宜时就会只剩一条单）
        const herb = orderOf(board, "herb");
        const ore = orderOf(board, "ore");
        const expectedMat = stoneByTier(major, BOUNTY_MAT_TARGET * BOUNTY_MAT_UNIT_AMOUNT);
        for (const order of [herb, ore]) {
          expect(order.target, "募材数量应由 BOUNTY_MAT_TARGET 现算").toBe(BOUNTY_MAT_TARGET);
          expect(order.tier, "募材单不设器阶门槛").toBe(0);
          expect(cmp(order.reward, expectedMat), "募材赏格与档位不同源").toBe(0);
          expect(order.extra, "募材没有添头").toBe(0);
        }
        expect(cmp(herb.reward, ore.reward), "灵草与玄铁赏格应同源").toBe(0);

        // 募丹：只从「现境界拿得到、且有丹方石耗」的池里取，价 = 石耗 × 3 × 1.8
        const pill = orderOf(board, "pill");
        const salePool = salePills(major);
        expect(
          salePool.some((p) => p.id === pill.kindId),
          `第 ${major} 境募丹 ${pill.kindId} 越过可售池`,
        ).toBe(true);
        const def = pillDef(pill.kindId);
        expect(def, `未知募丹 id ${pill.kindId}`).toBeDefined();
        expect(def!.recipe?.stoneBase, "募丹没有丹方石耗").not.toBeNull();
        expect(pill.target, "募丹数量").toBe(BOUNTY_PILL_COUNT);
        expect(pill.tier, "募丹单不设器阶门槛").toBe(0);
        expect(pill.extra, "募丹添头 = 悟道点").toBe(BOUNTY_PILL_WUDAO);
        expect(
          cmp(
            pill.reward,
            mulN(gn(def!.recipe!.stoneBase!), BOUNTY_PILL_COUNT * BOUNTY_PILL_REWARD_FACTOR),
          ),
          "募丹赏格与丹方不同源",
        ).toBe(0);

        // 贡器：门槛 = 本境；reward 只是占位（交货时按实交之品现算）
        const equip = orderOf(board, "equip");
        expect(equip.kindId, "贡器单没有 kindId").toBe("");
        expect(equip.target, "贡器单一件起收").toBe(1);
        expect(equip.tier, "贡器门槛应取本境").toBe(major);
        expect(equip.extra, "贡器没有添头").toBe(0);
        expect(cmp(equip.reward, gn(0)), "贡器占位赏应为 0（价在交货时现算）").toBe(0);
        checked += 4;
      }
    }
    // 21 境 × 7 个 now × 4 张单
    expect(checked).toBeGreaterThanOrEqual(21 * 7 * 4);
  });

  it("BT-1b 换版窗口内丹 id 稳定，跨窗口按池长轮转；倒计时到点归零", () => {
    let checked = 0;
    for (const major of [0, 5, 9, 20]) {
      const pool = salePills(major).map((p) => p.id);
      expect(pool.length, `第 ${major} 境可售池为空`).toBeGreaterThan(0);
      for (let w = 0; w < pool.length * 2; w += 1) {
        const start = w * WINDOW;
        const end = (w + 1) * WINDOW - 1;
        const atStart = orderOf(generateBounty(major, start), "pill").kindId;
        const atEnd = orderOf(generateBounty(major, end), "pill").kindId;
        expect(atEnd, `第 ${major} 境第 ${w} 窗口末的募丹与窗口首不同`).toBe(atStart);
        expect(atStart, `第 ${major} 境第 ${w} 窗口的募丹不在轮转位上`).toBe(pool[w % pool.length]);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(4 * 2 * 6);
    // 倒计时：整窗、到点 0、过期不为负
    for (const at of [0, T0, T0 + 12345]) {
      expect(bountyRemainingSec(at, at), "上版整窗").toBeCloseTo(BOUNTY_REFRESH_SECONDS, 6);
      expect(bountyRemainingSec(at, at + WINDOW - 1), "末毫秒仍应为正").toBeGreaterThan(0);
      expect(bountyRemainingSec(at, at + WINDOW), "到点应归零").toBe(0);
      expect(bountyRemainingSec(at, at + WINDOW + 1), "过期不得为负").toBe(0);
    }
  });
});

describe("不变量 BT-2:材料/丹药交货守恒（库存 × 已交的有限枚举）", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    freshStore();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("BT-2 交不起 / 已交 / 单号不存在：账上一物不动，单不盖已交", () => {
    const bounty = useBountyStore();
    const resources = useResourcesStore();
    const inventory = useInventoryStore();
    bounty.sync(Date.now());
    const orders = {
      herb: orderOf(bounty.orders, "herb"),
      ore: orderOf(bounty.orders, "ore"),
      pill: orderOf(bounty.orders, "pill"),
    };
    let checked = 0;
    for (const kind of ["herb", "ore", "pill"] as const) {
      const order = orders[kind];
      for (const stock of [0, order.target - 1]) {
        for (const claimed of [false, true]) {
          order.claimed = claimed;
          if (kind === "herb") resources.$patch({ herbs: { 1: stock, 2: 0, 3: 0, 4: 0, 5: 0 } });
          else if (kind === "ore") resources.$patch({ ore: stock });
          else inventory.pills = { [order.kindId]: stock };
          const resBefore = resourcesState();
          const invBefore = inventoryState();
          const result = bounty.claim(order.idx);
          if (claimed) {
            expect(result, "已交的单应判 claimed").toBe("claimed");
          } else {
            expect(result, "交不起应判 insufficient").toBe("insufficient");
          }
          expect(resourcesState(), `${kind}/${stock}/${claimed} 失败改了资源账`).toBe(resBefore);
          expect(inventoryState(), `${kind}/${stock}/${claimed} 失败改了背包`).toBe(invBefore);
          expect(order.claimed, "失败不得盖已交").toBe(claimed);
          checked += 1;
        }
      }
    }
    // 单号不存在
    const resBefore = resourcesState();
    expect(bounty.claim(99), "未知单号应判 missing").toBe("missing");
    expect(resourcesState(), "missing 不得改资源账").toBe(resBefore);
    checked += 1;
    expect(checked).toBeGreaterThanOrEqual(13);
  });

  it("BT-2b 成交时的账目等式：恰好扣 target、恰好发 reward + extra", () => {
    let checked = 0;
    for (const kind of ["herb", "ore", "pill"] as const) {
      for (const surplus of [0, 3]) {
        freshStore();
        vi.setSystemTime(T0);
        const bounty = useBountyStore();
        const resources = useResourcesStore();
        const inventory = useInventoryStore();
        bounty.sync(Date.now());
        const order = orderOf(bounty.orders, kind);
        const stock = order.target + surplus;
        if (kind === "herb") resources.$patch({ herbs: { 1: stock, 2: 0, 3: 0, 4: 0, 5: 0 } });
        else if (kind === "ore") resources.$patch({ ore: stock });
        else inventory.pills = { [order.kindId]: stock };
        const stoneBefore = resources.spiritStone;
        const wudaoBefore = resources.wudao;
        expect(bounty.claim(order.idx), `${kind} 应成交`).toBe("ok");
        expectDelta(sub(resources.spiritStone, stoneBefore), order.reward, `${kind} 赏格`);
        if (kind === "herb") {
          expect(resources.herb, "灵草恰扣 target").toBe(surplus);
        } else if (kind === "ore") {
          expect(resources.ore, "玄铁恰扣 target").toBe(surplus);
        } else {
          expect(inventory.pills[order.kindId] ?? 0, "丹药恰扣 target").toBe(surplus);
          expect(resources.wudao - wudaoBefore, "募丹添头恰为悟道 extra").toBe(order.extra);
          expect(resources.herb, "募丹不得动灵草").toBe(0);
        }
        expect(order.claimed, "成交后应盖已交").toBe(true);
        // 再交一次：不扣第二份
        const resAfter = resourcesState();
        const invAfter = inventoryState();
        expect(bounty.claim(order.idx), "已交的单再交应判 claimed").toBe("claimed");
        expect(resourcesState(), "重复交不得改资源").toBe(resAfter);
        expect(inventoryState(), "重复交不得扣货").toBe(invAfter);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(6);
  });

  it("BT-2c 灵草跨五品：只扣到 target，低品先扣，高品能留则留", () => {
    freshStore();
    vi.setSystemTime(T0);
    const bounty = useBountyStore();
    const resources = useResourcesStore();
    bounty.sync(Date.now());
    const order = orderOf(bounty.orders, "herb");
    const cases: Array<{ dist: Record<1 | 2 | 3 | 4 | 5, number> }> = [
      // 低品不够，必须动到 3 品；4/5 品原样
      { dist: { 1: 10, 2: 10, 3: 10, 4: 2, 5: 1 } },
      // 低品够，3 品以后原样
      { dist: { 1: 20, 2: 20, 3: 1, 4: 1, 5: 1 } },
      // 只有高品：也得扣得动（跨档汇总口径）
      { dist: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 40 } },
    ];
    let checked = 0;
    for (const { dist } of cases) {
      order.claimed = false;
      resources.$patch({ herbs: { ...dist } });
      const total = Object.values(dist).reduce((a, b) => a + b, 0);
      const before = { ...resources.herbs };
      expect(bounty.claim(order.idx), "灵草足够应成交").toBe("ok");
      expect(resources.herb, "恰扣 target").toBe(total - order.target);
      let low = 0;
      for (const grade of [1, 2, 3, 4, 5] as const) {
        const after = resources.herbs[grade];
        expect(after, `第 ${grade} 品草不减反增`).toBeLessThanOrEqual(before[grade]);
        if (low >= order.target) expect(after, "低品已够时高品应原样").toBe(before[grade]);
        low += before[grade];
      }
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(3);
  });
});

describe("不变量 BT-3:贡器守恒（点选成交 / 自动轨只拒绝）", () => {
  function equipItem(uid: string, tier: number, quality: (typeof QUALITIES)[number]["id"]) {
    return { uid, templateId: "w_zhuqing", quality, tier, level: 0, affixes: [] };
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("BT-3 门槛 / 空包 / 已交 / 非贡器单：拒绝时账上一物不动", () => {
    let checked = 0;
    for (const major of [0, 3, 9]) {
      freshStore(major);
      const bounty = useBountyStore();
      const inventory = useInventoryStore();
      bounty.sync(Date.now());
      const equip = orderOf(bounty.orders, "equip");
      expect(equip.tier, "贡器门槛取本境").toBe(major);
      // 空包
      expect(bounty.claim(equip.idx), "空包应判 nobag").toBe("nobag");
      expect(bounty.claimEquip(equip.idx, "ghost"), "未知 uid 应判 missing").toBe("missing");
      // 不够门槛（境界 0 时门槛为 0，没有更低阶可造 → 跳过该支）
      if (major > 0) {
        inventory.addEquipment(equipItem("low", major - 1, "divine"));
        const resBefore = resourcesState();
        const invBefore = inventoryState();
        expect(bounty.claimEquip(equip.idx, "low"), "不够门槛应判 insufficient").toBe(
          "insufficient",
        );
        expect(bounty.claim(equip.idx), "自动取件无够格件应判 nobag").toBe("nobag");
        expect(resourcesState(), "拒收不得改资源").toBe(resBefore);
        expect(inventoryState(), "拒收不得扣件").toBe(invBefore);
        expect(equip.claimed, "拒收不得盖已交").toBe(false);
        checked += 4;
      }
      // 非贡器单：claimEquip 找错门类
      const herb = orderOf(bounty.orders, "herb");
      expect(bounty.claimEquip(herb.idx, "ghost"), "非贡器单应判 missing").toBe("missing");
      // 单号不存在
      expect(bounty.claim(99), "未知单号应判 missing").toBe("missing");
      expect(bounty.claimEquip(99, "ghost"), "未知单号应判 missing").toBe("missing");
      checked += 6;
    }
    expect(checked).toBeGreaterThanOrEqual(20);
  });

  it("BT-3b 成交按实交之品的阶与品质结算；赏格低于同档购入、高于寄卖", () => {
    let checked = 0;
    for (const major of [0, 3, 9]) {
      for (const [uid, tier, quality] of [
        ["exact", major, "mortal"],
        ["higher", major + 3, "earth"],
        ["max", 20, "divine"],
      ] as const) {
        freshStore(major);
        const bounty = useBountyStore();
        const inventory = useInventoryStore();
        const resources = useResourcesStore();
        bounty.sync(Date.now());
        const equip = orderOf(bounty.orders, "equip");
        inventory.addEquipment(
          equipItem(uid, tier as number, quality as (typeof QUALITIES)[number]["id"]),
        );
        const rank = qualityDef(quality).rank;
        const want = equipBountyReward(tier as number, rank);
        const stoneBefore = resources.spiritStone;
        const dustBefore = resources.dust;
        expect(bounty.claimEquip(equip.idx, uid), "点选够格件应成交").toBe("ok");
        expectDelta(sub(resources.spiritStone, stoneBefore), want.stone, "贡器灵石赏");
        expect(resources.dust - dustBefore, "贡器器尘赏").toBe(want.dust);
        expect(resources.dust - dustBefore, "器尘 = 基础 + 品质档").toBe(2 + rank);
        expect(inventory.findItem(uid), "贡出即离包").toBeUndefined();
        expect(equip.claimed, "成交后应盖已交").toBe(true);
        // 赏格带：严格低于同阶同档的坊市购入价，严格高于同阶同档的寄卖价
        const buy = stoneByTier(
          tier as number,
          MARKET_EQUIP_STONE_BASE + rank * MARKET_EQUIP_STONE_PER_RANK,
        );
        expect(cmp(want.stone, buy), "贡器赏不低于购入价（可搬砖）").toBeLessThan(0);
        expect(
          cmp(want.stone, consignPrice(tier as number, rank)),
          "贡器赏不高于寄卖价",
        ).toBeGreaterThan(0);
        checked += 6;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(50);
  });

  it("BT-3c 自动轨已关闭：claim() 只答「要挑一件」，两件够格件都留守", () => {
    freshStore(5);
    const bounty = useBountyStore();
    const inventory = useInventoryStore();
    const resources = useResourcesStore();
    bounty.sync(Date.now());
    const equip = orderOf(bounty.orders, "equip");
    inventory.addEquipment(equipItem("low", 3, "divine"));
    inventory.addEquipment(equipItem("ok1", 5, "fine"));
    inventory.addEquipment(equipItem("ok2", 6, "earth"));
    const resBefore = resourcesState();
    const invBefore = inventoryState();
    expect(bounty.claim(equip.idx), "有可交件时应答「要挑一件」而不是顺手交").toBe("needsPick");
    expect(resourcesState(), "拒绝不得改资源").toBe(resBefore);
    expect(inventoryState(), "拒绝不得扣任何兵刃").toBe(invBefore);
    expect(equip.claimed, "拒绝不得盖已交").toBe(false);
    // 点选轨仍是唯一成交路径：只交点到的那件
    const want = equipBountyReward(5, qualityDef("fine").rank);
    const stoneBefore = resources.spiritStone;
    const dustBefore = resources.dust;
    expect(bounty.claimEquip(equip.idx, "ok1"), "点选够格件应成交").toBe("ok");
    expect(inventory.findItem("low"), "不够格的不得被取走").toBeDefined();
    expect(inventory.findItem("ok1"), "点选件应离包").toBeUndefined();
    expect(inventory.findItem("ok2"), "未点选的够格件应留着").toBeDefined();
    expectDelta(sub(resources.spiritStone, stoneBefore), want.stone, "点选成交的赏格");
    expect(resources.dust - dustBefore, "点选成交的器尘").toBe(want.dust);
    const checked = 9;
    expect(checked).toBeGreaterThanOrEqual(5);
  });

  it("BT-3d 赏格随阶与品质严格上升（9 档 × 3 阶）：不存在低价档反超", () => {
    let checked = 0;
    const tiers = [1, 10, 20, 32];
    for (const tier of tiers) {
      let prevStone = -1;
      let prevDust = -1;
      for (const quality of QUALITIES) {
        const reward = equipBountyReward(tier, quality.rank);
        expect(toNum(reward.stone), `第 ${tier} 层 rank${quality.rank} 赏格未上升`).toBeGreaterThan(
          prevStone,
        );
        expect(reward.dust, "器尘 = 2 + 品质档").toBe(2 + quality.rank);
        expect(reward.dust).toBeGreaterThan(prevDust);
        prevStone = toNum(reward.stone);
        prevDust = reward.dust;
        checked += 1;
      }
    }
    // 阶上升：同一品质档的赏格逐阶严格上升
    for (const quality of QUALITIES) {
      let prev = -1;
      for (const tier of [1, 2, 5, 10, 20, 32]) {
        const got = toNum(equipBountyReward(tier, quality.rank).stone);
        expect(got, `rank${quality.rank} 的阶 ${tier} 赏格未上升`).toBeGreaterThan(prev);
        prev = got;
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(tiers.length * QUALITIES.length + QUALITIES.length * 6);
  });
});

describe("不变量 BT-4:换版边界与单次原子性", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    freshStore();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("BT-4 窗口内不换版；claim 自己踩到换版当刻即 expired，账不动", () => {
    const bounty = useBountyStore();
    const resources = useResourcesStore();
    bounty.sync(T0);
    const board = bounty.orders;
    const at = bounty.bountyAt;
    expect(at, "上版时刻取调用时刻").toBe(T0);
    expect(board.length).toBe(BOUNTY_SLOTS);

    // 窗口内（最后一毫秒）不换版
    bounty.sync(at + WINDOW - 1);
    expect(bounty.orders, "窗口内不该换版").toBe(board);
    expect(bounty.bountyAt).toBe(at);

    // 正好到点：这一次 claim 自己会先 sync 换版 → 旧单号 expired，账一物不动
    resources.addSmall("herb", 100);
    resources.addSmall("ore", 100);
    vi.setSystemTime(at + WINDOW);
    const resBefore = resourcesState();
    const invBefore = inventoryState();
    expect(bounty.claim(0), "无法在旧单所属的版本上成交，应判 expired").toBe("expired");
    expect(resourcesState(), "expired 不得改资源账").toBe(resBefore);
    expect(inventoryState(), "expired 不得改背包").toBe(invBefore);
    expect(bounty.orders, "claim 内的 sync 已把板换新").not.toBe(board);
    expect(bounty.bountyAt, "换版时刻应更新").toBe(at + WINDOW);
    expect(bounty.orders.length, "新板仍四张").toBe(BOUNTY_SLOTS);
    expect(
      bounty.orders.every((o) => o.claimed === false),
      "新板不应继承已交",
    ).toBe(true);
    expect(bountyRemainingSec(bounty.bountyAt, at + WINDOW), "换版当刻倒计时回满").toBeCloseTo(
      BOUNTY_REFRESH_SECONDS,
      6,
    );
  });

  it("BT-4b 窗口内正常成交；换版后同一调用落到新板上（单次原子、批量不原子）", () => {
    // 窗口内：照常成交
    const bounty = useBountyStore();
    const resources = useResourcesStore();
    bounty.sync(T0);
    const board = bounty.orders;
    const herb = orderOf(board, "herb");
    resources.addSmall("herb", 100);
    const stoneBefore = resources.spiritStone;
    expect(bounty.claim(herb.idx), "窗口内应成交").toBe("ok");
    expectDelta(sub(resources.spiritStone, stoneBefore), herb.reward, "窗口内成交的赏格");
    // 换版当刻再点一次：旧单号 expired；第二次点的是新板
    vi.setSystemTime(T0 + WINDOW);
    expect(bounty.claim(0), "换版当刻第一单应 expired").toBe("expired");
    const newBoard = bounty.orders;
    expect(newBoard, "第一单已把板换新").not.toBe(board);
    expect(newBoard[0], "新板第 0 单是另一个对象").not.toBe(board[0]);
    expect(newBoard[0]!.claimed, "新板不得继承旧单的已交").toBe(false);
    expect(newBoard.length, "新板仍四张").toBe(BOUNTY_SLOTS);
  });
});

describe("不变量 BT-5:坏档修形的闭合与幂等", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    freshStore();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("BT-5 坏单丢弃 / 字段夹回 / 单号连续 / 负赏归零 / 幂等；合法板恒等", () => {
    const bounty = useBountyStore();
    let checked = 0;
    const bad: unknown[] = [
      { kind: "bogus", kindId: "x", target: 1, tier: 0, reward: gn(1), extra: 0, claimed: false },
      { idx: 0, kindId: "herb", target: 1, tier: 0, reward: gn(1), extra: 0, claimed: false }, // 缺 kind
      null,
      "not an object",
      42,
      {
        kind: "herb",
        kindId: 7,
        target: 0,
        tier: -5,
        reward: { m: -3, e: 2 },
        extra: -2,
        claimed: 1,
      },
      {
        kind: "ore",
        kindId: "ore",
        target: 2.7,
        tier: 1.9,
        reward: { m: NaN, e: 0 },
        extra: 2.7,
        claimed: "true",
      },
      {
        kind: "pill",
        kindId: "nope",
        target: -3,
        tier: NaN,
        reward: gn(-1),
        extra: NaN,
        claimed: true,
      },
      { kind: "equip", kindId: "", target: 1, tier: 3.9, reward: "x", extra: 0, claimed: false },
      { kind: "herb", kindId: "herb", target: 1, tier: 0, reward: {}, extra: 0, claimed: false },
      // 重号：修形要重排成 0..n-1
      {
        idx: 0,
        kind: "herb",
        kindId: "herb",
        target: 1,
        tier: 0,
        reward: gn(1),
        extra: 0,
        claimed: false,
      },
      {
        idx: 0,
        kind: "ore",
        kindId: "ore",
        target: 1,
        tier: 0,
        reward: gn(1),
        extra: 0,
        claimed: false,
      },
      {
        idx: 0,
        kind: "pill",
        kindId: "nope",
        target: 1,
        tier: 0,
        reward: gn(1),
        extra: 0,
        claimed: false,
      },
    ];
    bounty.orders = bad as unknown as BountySlot[];
    bounty.bountyAt = -7;
    bounty.sanitize();
    expect(bounty.bountyAt, "上版时刻应夹回非负").toBeGreaterThanOrEqual(0);
    expect(bounty.orders.length, "坏单应被丢弃").toBeGreaterThan(0);
    for (const order of bounty.orders) {
      expect(["herb", "ore", "pill", "equip"], `未知门类：${order.kind}`).toContain(order.kind);
      expect(order.kindId, "kindId 应修成字符串").toBeTypeOf("string");
      expect(Number.isInteger(order.target), "target 应修成整数").toBe(true);
      expect(order.target, "target 至少 1").toBeGreaterThanOrEqual(1);
      expect(Number.isInteger(order.tier), "tier 应修成整数").toBe(true);
      expect(order.tier).toBeGreaterThanOrEqual(0);
      expect(Number.isInteger(order.extra), "extra 应修成整数").toBe(true);
      expect(order.extra).toBeGreaterThanOrEqual(0);
      expect(order.reward.m, "负赏必须归零（与 F29 同一口径）").toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(order.reward.e), "赏格指数应有限").toBe(true);
      expect(typeof order.claimed).toBe("boolean");
      checked += 1;
    }
    expect(
      bounty.orders.map((o) => o.idx),
      "单号应重排为 0..n-1",
    ).toEqual(bounty.orders.map((_, i) => i));
    const once = JSON.parse(JSON.stringify(bounty.orders));
    const atOnce = bounty.bountyAt;
    bounty.sanitize();
    expect(bounty.orders, "修形不是幂等的").toEqual(once);
    expect(bounty.bountyAt).toBe(atOnce);

    // 合法板（21 境）经修形是恒等
    for (const major of MAJORS) {
      freshStore(major);
      const b = useBountyStore();
      const board = generateBounty(major, T0);
      b.orders = board;
      b.bountyAt = T0;
      b.sanitize();
      expect(b.orders, `第 ${major} 境合法板被修形改动`).toEqual(board);
      expect(b.bountyAt).toBe(T0);
      checked += 4;
    }
    expect(checked).toBeGreaterThan(20);
  });
});
