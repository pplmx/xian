/**
 * 悬赏交货的成功回执 —— 数额必须是 store 实际入账的那一份。
 *
 * ## 由来（第六轮 UI 同源审计）
 *
 * `MarketView.claimBounty` 只给 `insufficient / nobag / expired` 三句话，
 * `deliverPicked` 只给 `insufficient / expired` 两句 —— **成交那一条都没有回执**。
 * 玩家交掉灵草 / 丹药 / 整件兵刃（贡器不可逆），屏幕上只有「已交」与资源数字变化；
 * 这与第 190 轮判过的「购入成功没有话」是同一个形状。
 *
 * 判据 `actionReceiptSymmetry.spec` 当时没抓住它，原因有二（本轮已一并补上）：
 * 一 `FAILURE_CODES` 只列了 `poor/full/...`，没有 `insufficient / nobag`，
 *    于是 `claimBounty` 只被算成「一条失败分支」；
 * 二 它按「缩进后的第一个 `}`」切函数体，遇到嵌套块就截断 —— `claimBounty`
 *    的分支落在截断之后，连一条都扫不到。
 *
 * ## 这条判据守什么
 *
 * 一 store：`claimWithReceipt` / `claimEquipWithReceipt` 回的数额 = 账上实际增量
 *    （材料/丹药/贡器三条路各一条），失败时为零；
 * 二 视图：两条成功分支都读 store 的回执数（`formatGN(r.stone)`），不许另行推算、
 *    更不许写死数字；
 * 三 旧出口 `claim` / `claimEquip` 的返回码不变（调用方与既有 fuzz 都还认它）。
 */
import { describe, expect, it, beforeEach } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { readSource } from "@/test/readSource";
import { stripComments } from "@/test/stripComments";
import { useBountyStore } from "@/stores/bounty";
import { useResourcesStore } from "@/stores/resources";
import { useInventoryStore } from "@/stores/inventory";
import { equipBountyReward } from "@/core/bountyService";
import { qualityDef } from "@/data/qualities";
import { gn, toNum } from "@/utils/gnum";
import type { BountySlot } from "@/data/bounty";

const VIEW = "src/views/MarketView.vue";
const NOW = 1_700_000_000_000;

/** 一张自造的四类板（赏格取可辨识的不同值，数额错位会当场红） */
function board(): BountySlot[] {
  return [
    {
      idx: 0,
      kind: "herb",
      kindId: "",
      target: 3,
      tier: 0,
      reward: gn(111),
      extra: 0,
      claimed: false,
    },
    {
      idx: 1,
      kind: "ore",
      kindId: "",
      target: 5,
      tier: 0,
      reward: gn(222),
      extra: 0,
      claimed: false,
    },
    {
      idx: 2,
      kind: "pill",
      kindId: "p_jvqidan",
      target: 2,
      tier: 0,
      reward: gn(333),
      extra: 7,
      claimed: false,
    },
    {
      idx: 3,
      kind: "equip",
      kindId: "",
      target: 1,
      tier: 6,
      reward: gn(0),
      extra: 0,
      claimed: false,
    },
  ];
}

const EQUIP = {
  uid: "eq_receipt",
  templateId: "w_zhuqing",
  quality: "excellent" as const,
  tier: 6,
  level: 0,
  affixes: [],
  reforgeCount: 0,
};

function setup(): { stone: number; herb: number; ore: number; wudao: number } {
  setActivePinia(createPinia());
  const bounty = useBountyStore();
  bounty.orders = board();
  bounty.bountyAt = Date.now();
  const res = useResourcesStore();
  res.addSmall("herb", 10);
  res.addSmall("ore", 10);
  res.addSmall("wudao", 0);
  useInventoryStore().addPill("p_jvqidan", 5);
  useInventoryStore().addEquipment(EQUIP);
  return {
    stone: toNum(res.spiritStone),
    herb: res.herb,
    ore: res.ore,
    wudao: res.wudao,
  };
}

describe("悬赏交货 · store 回执 = 实际入账", () => {
  beforeEach(() => {
    void NOW;
  });

  it("灵草单：回执灵石 = 账上增量，扣货 = 单上的 target", () => {
    const before = setup();
    const res = useResourcesStore();
    const bounty = useBountyStore();
    const r = bounty.claimWithReceipt(0);
    expect(r.code).toBe("ok");
    expect(toNum(r.stone), "回执必须报单上赏格").toBeCloseTo(111, 6);
    expect(toNum(res.spiritStone) - before.stone, "回执数额 ≠ 实际入账").toBeCloseTo(
      toNum(r.stone),
      6,
    );
    expect(before.herb - res.herb, "扣货数不对").toBe(3);
    expect(r.dust).toBe(0);
    expect(r.wudao).toBe(0);
  });

  it("丹药单：灵石与悟道添头都进回执，且都等于实际入账", () => {
    const before = setup();
    const res = useResourcesStore();
    const bounty = useBountyStore();
    const r = bounty.claimWithReceipt(2);
    expect(r.code).toBe("ok");
    expect(toNum(r.stone)).toBe(333);
    expect(r.wudao, "丹药添头没进回执").toBe(7);
    expect(toNum(res.spiritStone) - before.stone).toBeCloseTo(toNum(r.stone), 6);
    expect(res.wudao - before.wudao).toBe(r.wudao);
  });

  it("贡器单：回执的石与尘都等于实际入账，且只按实交之品现算", () => {
    const before = setup();
    const res = useResourcesStore();
    const bounty = useBountyStore();
    const want = equipBountyReward(EQUIP.tier, qualityDef(EQUIP.quality).rank);
    const r = bounty.claimEquipWithReceipt(3, EQUIP.uid);
    expect(r.code).toBe("ok");
    expect(toNum(r.stone)).toBe(toNum(want.stone));
    expect(r.dust).toBe(want.dust);
    expect(toNum(res.spiritStone) - before.stone).toBeCloseTo(toNum(r.stone), 6);
    expect(res.dust - 0).toBe(r.dust);
    expect(
      useInventoryStore().bagItems.some((it) => it.uid === EQUIP.uid),
      "交出的兵刃还留在行囊",
    ).toBe(false);
  });

  it("失败时回执为零：已交的单再交，账上一分不动", () => {
    const before = setup();
    const bounty = useBountyStore();
    const res = useResourcesStore();
    expect(bounty.claimWithReceipt(0).code).toBe("ok");
    const stone = toNum(res.spiritStone);
    const herb = res.herb;
    const again = bounty.claimWithReceipt(0);
    expect(again.code).toBe("claimed");
    expect(toNum(again.stone), "失败回执说发了灵石").toBe(0);
    expect(again.dust).toBe(0);
    expect(again.wudao).toBe(0);
    expect(toNum(res.spiritStone)).toBeCloseTo(stone, 6);
    expect(res.herb).toBe(herb);
    void before;
  });

  it("旧出口 claim / claimEquip 的返回码不变（调用方与 fuzz 仍认字符串）", () => {
    setup();
    const bounty = useBountyStore();
    expect(bounty.claim(1)).toBe("ok");
    expect(bounty.claim(1)).toBe("claimed");
    expect(bounty.claimEquip(3, EQUIP.uid)).toBe("ok");
    expect(bounty.claimEquip(3, EQUIP.uid)).toBe("claimed");
  });
});

describe("悬赏交货 · 视图两条成功分支读 store 回执", () => {
  const src = stripComments(readSource(VIEW));

  it("前提：两条路都走带回执的出口（防空转）", () => {
    expect(src.length, "MarketView 读出来是空的 —— 路径变了").toBeGreaterThan(1000);
    expect(src, "逐单交货没走 claimWithReceipt").toContain("bounty.claimWithReceipt(");
    expect(src, "贡器交付没走 claimEquipWithReceipt").toContain("bounty.claimEquipWithReceipt(");
  });

  it("claimBounty 的 ok 分支有回执，回执数由 store 的 r 现算", () => {
    expect(src, "逐单交货成交后仍没有一句回执").toMatch(
      /else if \(r\.code === "ok"\)\s*notify\(bountyReceiptText\(r\)/,
    );
    expect(src, "回执没读 r.stone —— 数额不是 store 的实际入账").toMatch(
      /function bountyReceiptText\(r: BountyReceipt\)[\s\S]{0,400}formatGN\(r\.stone\)/,
    );
  });

  it("deliverPicked 的 ok 分支有回执，且读 r.stone / r.dust", () => {
    expect(src, "贡器成交后仍没有一句回执").toMatch(
      /else if \(r\.code === "ok"\)[\s\S]{0,200}equipBountyReceiptText\(/,
    );
    expect(src, "贡器回执没读 r.stone / r.dust").toMatch(
      /function equipBountyReceiptText\(name: string, r: BountyReceipt\)[\s\S]{0,400}formatGN\(r\.stone\)[\s\S]{0,120}r\.dust/,
    );
  });
});
