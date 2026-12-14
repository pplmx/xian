/**
 * 悬赏贡器 × 真实装备实例 —— 按所交之品现算价，货、账、共鸣三处必须对得上
 *
 * ## 与既有判据的分工（先读）
 *
 * ```text
 * core/bountyEconomics.spec     三档价格带：材料/丹药/贡器，7 个 major × 9 个品质
 * core/fuzz/bountyFuzz.spec     板生成、原子性、四路账目、B16 换版竞态、B17 坏丹单、只读不换版
 * core/equipSetAffixFuzz.spec   共鸣随机装配、词条转移
 * core/equipSet.spec            正向（每件 set 指向真实定义）/ 反向（每套凑得齐）
 * ```
 *
 * 它们各自钉住一个点。本文件把「**贡器单 × 真实装备实例**」这个交叉铺开：
 *
 *   A 交一柄**引擎生成的真实实例**（任意模板/品质/阶/词条/封存）→ 灵石与器尘等于
 *     `equipBountyReward(实交之阶, 实交品质 rank)`；只扣这一件；已交不能再交。
 *   B 价带在所有 31 个阶 × 9 个品质上成立（既有判据只抽查 7 个境界）；器尘 = base + rank。
 *   C **面板说可交 ⇒ store 一定交得掉；说不可交 ⇒ 一物不动**。两处读同一份 holdings
 *     是本项目的明规（marketOverview 的注释：「避免亮着可交、点进去却缺货」），
 *     但既有判据是手写样例；这里用随机库存 × 随机板把它铺开。
 *   D 坏档 `target` 归一为 1（本轮修的 B-C）：面板不再要两件而只扣一件。
 *   E 三条登记边界：已装备件不进候选、`claim()` 的贡器分支是视图已绕开的旧路径、
 *     `bountyStatus` 注释说「最高阶」而实现数件数（不改变 target=1 后的结果）。
 *
 * 固定种子；真 store + 真引擎生成。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { mulberry32, RandomService } from "@/utils/random";
import { gnZero, toNum } from "@/utils/gnum";
import { resetPinia } from "@/test/specKit";
import { resetSaveReader } from "@/core/singleWriter";
import { useBountyStore } from "@/stores/bounty";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useInventoryStore } from "@/stores/inventory";
import { generateBounty, equipBountyReward } from "@/core/bountyService";
import { bountyStatus } from "@/core/marketOverview";
import { activeSets, setCounts, setHookMods } from "@/core/equipSet";
import { generateEquipment } from "@/core/equipGen";
import { stoneByTier } from "@/core/formulas";
import { EQUIPMENT_TEMPLATES } from "@/data/equipment";
import { EQUIP_SETS } from "@/data/equipSets";
import { AFFIXES } from "@/data/affixes";
import { QUALITIES, qualityDef } from "@/data/qualities";
import {
  BOUNTY_EQUIP_DUST_BASE,
  BOUNTY_EQUIP_STONE_BASE,
  BOUNTY_EQUIP_STONE_PER_RANK,
  type BountyKind,
  type BountySlot,
} from "@/data/bounty";
import { MARKET_EQUIP_STONE_BASE, MARKET_EQUIP_STONE_PER_RANK } from "@/data/market";
import type { EquipmentInstance } from "@/types";

const SEED = 20260816;

let bounty: ReturnType<typeof useBountyStore>;
let player: ReturnType<typeof usePlayerStore>;
let res: ReturnType<typeof useResourcesStore>;
let inv: ReturnType<typeof useInventoryStore>;

function rngOf(seed: number): RandomService {
  return new RandomService(mulberry32(seed));
}

/** 一份随机板：bountyAt 取「此刻」，claim 内部的 sync 不会换版 */
function freshBoard(): void {
  const now = Date.now();
  bounty.orders = generateBounty(player.major, now);
  bounty.bountyAt = now;
}

function slotOf(kind: BountyKind): BountySlot {
  const slot = bounty.orders.find((o) => o.kind === kind);
  expect(slot, `这一版没有 ${kind} 单`).toBeTruthy();
  return slot!;
}

function holdings() {
  return {
    herbs: res.herb,
    ore: res.ore,
    pills: inv.pills,
    bagTiers: inv.bagItems.map((item) => item.tier),
  };
}

function snapshot(): string {
  return JSON.stringify({
    herbs: res.herbs,
    ore: res.ore,
    dust: res.dust,
    wudao: res.wudao,
    stone: toNum(res.spiritStone),
    pills: inv.pills,
    items: inv.items.map((it) => it.uid).sort(),
  });
}

beforeEach(() => {
  resetPinia();
  resetSaveReader();
  player = usePlayerStore();
  player.initCharacter("市客", { roots: [] } as never);
  player.major = 6;
  bounty = useBountyStore();
  res = useResourcesStore();
  inv = useInventoryStore();
});

describe("贡器账 · 交出的是引擎生成的真实实例", () => {
  it("任意模板/品质/阶/词条/封存：灵石与器尘按实交之品现算，只扣这一件", () => {
    const rng = rngOf(SEED);
    for (let round = 0; round < 60; round += 1) {
      freshBoard();
      const slot = slotOf("equip");
      // 订单门槛 = 本境；交的件必须够格（eq.tier ≥ slot.tier），含更高阶的件
      const tier = Math.min(31, slot.tier + Math.floor(rng.next() * Math.max(1, 32 - slot.tier)));
      const inst = generateEquipment(tier, rng, {
        minQualityRank: Math.floor(rng.next() * QUALITIES.length),
      });
      // 封存与词条都是真实实例的字段；封存不参与贡器价（价只读阶与品质 rank）
      if (inst.affixes.length > 0 && rng.chance(0.5)) {
        inst.sealedAffixIds = [inst.affixes[0]!.id];
      }
      inv.addEquipment(inst);
      // 包里放一件「不该被顺手收走」的对照件
      const keep = generateEquipment(1 + Math.floor(rng.next() * 31), rng);
      inv.addEquipment(keep);

      const expected = equipBountyReward(inst.tier, qualityDef(inst.quality).rank);
      const before = {
        stone: toNum(res.spiritStone),
        dust: res.dust,
        count: inv.items.length,
        set: setCounts(inv.equippedItems),
        hooks: JSON.stringify(setHookMods(inv.equippedItems)),
      };
      expect(bounty.claimEquip(slot.idx, inst.uid), `round=${round}:够格的真实兵刃被拒`).toBe("ok");
      // 大数库的加减与 toNum 之间有 1e-12 相对量级的舍入，按相对误差比
      const gotStone = toNum(res.spiritStone) - before.stone;
      expect(gotStone / toNum(expected.stone), "贡器赏格没按实交之阶现算").toBeCloseTo(1, 6);
      expect(res.dust - before.dust, "器尘没按实交品质 rank 现算").toBe(expected.dust);
      expect(inv.findItem(inst.uid), "交出的兵刃还在包里").toBeUndefined();
      expect(inv.findItem(keep.uid), "没点选的对照件被顺手收走").toBeDefined();
      expect(inv.items.length, "包位没减一件").toBe(before.count - 1);
      expect(slot.claimed, "交完没盖已交").toBe(true);
      expect(setCounts(inv.equippedItems), "交出包内件改动了已装备的共鸣件数").toEqual(before.set);
      expect(JSON.stringify(setHookMods(inv.equippedItems)), "共鸣 mods 被改动").toBe(before.hooks);
      // 已交的单不能再交，也不能再扣一件
      expect(bounty.claimEquip(slot.idx, keep.uid), "已交的单又成交了一次").toBe("claimed");
      expect(inv.findItem(keep.uid)).toBeDefined();
    }
  });

  it("未装备的套件交出去：已穿戴的共鸣件数/激活/mods 不受影响（包内件本就不参与共鸣）", () => {
    // 找一套有两件能同时穿上的模板（不同槽）
    const pair = EQUIP_SETS.map((set) => {
      const tpls = EQUIPMENT_TEMPLATES.filter((t) => t.set === set.id);
      const seen = new Set<string>();
      const chosen: typeof tpls = [];
      for (const t of tpls) {
        if (chosen.length >= Math.max(2, set.required)) break;
        if (seen.has(t.slot)) continue;
        seen.add(t.slot);
        chosen.push(t);
      }
      return { set, chosen };
    }).find((x) => x.chosen.length >= Math.max(2, x.set.required))!;
    expect(pair, "没有一套凑得齐的共鸣（数据前提变了）").toBeTruthy();

    const worn = pair.chosen.slice(0, Math.max(2, pair.set.required)).map((tpl, i) => {
      const inst: EquipmentInstance = {
        uid: `worn_${i}`,
        templateId: tpl.id,
        quality: "fine",
        tier: 3,
        level: 0,
        affixes: [],
      };
      inv.addEquipment(inst);
      inv.equip(inst.uid, tpl.slot);
      return inst;
    });
    const activeBefore = activeSets(inv.equippedItems).map((s) => s.id);
    expect(activeBefore, `已穿 ${worn.length} 件却没激活 ${pair.set.id}`).toContain(pair.set.id);
    const hooksBefore = JSON.stringify(setHookMods(inv.equippedItems));

    // 第三件同套模板放进包里，再走贡器交掉
    const thirdTpl = EQUIPMENT_TEMPLATES.find(
      (t) => t.set === pair.set.id && !worn.some((w) => w.templateId === t.id),
    )!;
    const bagItem: EquipmentInstance = {
      uid: "bag_set_piece",
      templateId: thirdTpl.id,
      quality: "fine",
      tier: 3,
      level: 0,
      affixes: [{ id: AFFIXES[0]!.id, roll: 0.5 }],
      sealedAffixIds: [AFFIXES[0]!.id],
    };
    inv.addEquipment(bagItem);
    freshBoard();
    const slot = slotOf("equip");
    slot.tier = 1;
    expect(bounty.claimEquip(slot.idx, bagItem.uid)).toBe("ok");
    expect(inv.findItem(bagItem.uid)).toBeUndefined();
    expect(
      inv.equippedItems.map((e) => e.uid),
      "交出包内套件把已穿的件弄丢了",
    ).toEqual(worn.map((w) => w.uid));
    expect(
      activeSets(inv.equippedItems).map((s) => s.id),
      "共鸣激活被包内件影响",
    ).toEqual(activeBefore);
    expect(JSON.stringify(setHookMods(inv.equippedItems))).toBe(hooksBefore);
  });
});

describe("价带 · 全部 31 阶 × 9 品质", () => {
  it("贡器赏恒 > 0、恒 < 同阶同品质坊市购入价；器尘 = base + rank", () => {
    for (let tier = 1; tier <= 31; tier += 1) {
      for (let rank = 0; rank < QUALITIES.length; rank += 1) {
        const reward = equipBountyReward(tier, rank);
        const buy = stoneByTier(tier, MARKET_EQUIP_STONE_BASE + rank * MARKET_EQUIP_STONE_PER_RANK);
        expect(toNum(reward.stone), `tier=${tier} rank=${rank}:贡器赏为零`).toBeGreaterThan(0);
        expect(
          toNum(reward.stone),
          `tier=${tier} rank=${rank}:贡器赏不低于购入价（买来交悬赏可套利）`,
        ).toBeLessThan(toNum(buy));
        expect(reward.dust).toBe(BOUNTY_EQUIP_DUST_BASE + rank);
        // 赏格公式与常量同源，不是另一份手抄
        expect(toNum(reward.stone)).toBeCloseTo(
          toNum(stoneByTier(tier, BOUNTY_EQUIP_STONE_BASE + rank * BOUNTY_EQUIP_STONE_PER_RANK)),
          6,
        );
      }
      // 阶越高赏越高 —— 同品质下不许倒挂
      if (tier > 1)
        expect(toNum(equipBountyReward(tier, 0).stone)).toBeGreaterThan(
          toNum(equipBountyReward(tier - 1, 0).stone),
        );
    }
  });
});

describe("面板读数 × store 成交 · 随机库存下的同一份真值", () => {
  it("ready ⇒ 一定交得掉；not ready ⇒ 一物不动；成交后单变已交", () => {
    const rng = rngOf(SEED + 2);
    for (let round = 0; round < 60; round += 1) {
      resetPinia();
      resetSaveReader();
      player = usePlayerStore();
      player.initCharacter("市客", { roots: [] } as never);
      player.major = Math.floor(rng.next() * 21);
      bounty = useBountyStore();
      res = useResourcesStore();
      inv = useInventoryStore();
      freshBoard();

      // 随机库存：每种资源 0 / 差一点 / 刚好 / 富余
      const herbTotal = Math.floor(rng.next() * 80);
      for (const g of [1, 2, 3, 4, 5] as const) {
        res.herbs[g] = Math.floor(rng.next() * (herbTotal / 5 + 1));
      }
      res.ore = Math.floor(rng.next() * 60);
      res.dust = Math.floor(rng.next() * 40);
      res.wudao = Math.floor(rng.next() * 20);
      for (const pill of ["p_huichun", "p_juling", "p_ningyuan"]) {
        inv.pills[pill] = Math.floor(rng.next() * 6);
      }
      for (let i = 0; i < Math.floor(rng.next() * 5); i += 1) {
        inv.addEquipment(generateEquipment(1 + Math.floor(rng.next() * 31), rng));
      }

      for (const order of bounty.orders) {
        const status = bountyStatus(order, holdings());
        const before = snapshot();
        if (status.ready) {
          if (order.kind === "equip") {
            const candidate = inv.bagItems.find((e) => e.tier >= order.tier);
            expect(candidate, "面板说贡器可交，包里却没有够格件").toBeTruthy();
            expect(
              bounty.claimEquip(order.idx, candidate!.uid),
              `round=${round}:面板 ready 但 claimEquip 失败`,
            ).toBe("ok");
          } else {
            expect(
              bounty.claim(order.idx),
              `round=${round}/${order.kind}:面板 ready 但 claim 失败`,
            ).toBe("ok");
          }
          expect(order.claimed, "成交后单没盖已交").toBe(true);
          expect(bountyStatus(order, holdings()).ready, "已交的单仍报可交").toBe(false);
          // 成交后资源不为负、且不出现 NaN
          expect(res.herb).toBeGreaterThanOrEqual(0);
          expect(res.ore).toBeGreaterThanOrEqual(0);
          expect(res.dust).toBeGreaterThanOrEqual(0);
          expect(res.wudao).toBeGreaterThanOrEqual(0);
          expect(Number.isFinite(toNum(res.spiritStone))).toBe(true);
        } else {
          const result =
            order.kind === "equip"
              ? bounty.claimEquip(order.idx, inv.bagItems[0]?.uid ?? "")
              : bounty.claim(order.idx);
          expect(result, `round=${round}/${order.kind}:面板说不可交却成交了`).not.toBe("ok");
          expect(snapshot(), `round=${round}/${order.kind}:失败路径动了账/货`).toBe(before);
        }
      }
    }
  });
});

describe("B-C 回归 · 坏档贡器单的数量位归一为 1", () => {
  it("equip 单 target=2 / 999 / NaN 都修成 1；材料单的定义域不动；一件即可交", () => {
    bounty.orders = [
      {
        idx: 0,
        kind: "equip",
        kindId: "",
        target: 2,
        tier: 0,
        reward: gnZero(),
        extra: 0,
        claimed: false,
      },
      {
        idx: 1,
        kind: "equip",
        kindId: "",
        target: 999,
        tier: 2,
        reward: gnZero(),
        extra: 0,
        claimed: false,
      },
      {
        idx: 2,
        kind: "equip",
        kindId: "",
        target: Number.NaN,
        tier: 1,
        reward: gnZero(),
        extra: 0,
        claimed: false,
      },
      {
        idx: 3,
        kind: "herb",
        kindId: "herb",
        target: 5,
        tier: 0,
        reward: gnZero(),
        extra: 0,
        claimed: false,
      },
    ] as never;
    bounty.sanitize();
    // 修形后再开一版：bountyAt=0 的老板会被 claim 里的 sync 当成过期换新
    bounty.bountyAt = Date.now();
    expect(bounty.orders.filter((o) => o.kind === "equip").map((o) => o.target)).toEqual([1, 1, 1]);
    expect(bounty.orders.find((o) => o.kind === "herb")?.target, "材料单的定义域被误改").toBe(5);

    // 一件够格件 → 面板即可交，且只扣一件
    const inst = generateEquipment(3, rngOf(SEED));
    inv.addEquipment(inst);
    const slot = bounty.orders.find((o) => o.kind === "equip" && o.tier === 2)!;
    expect(bountyStatus(slot, holdings()).ready, "一件够格件却报不可交").toBe(true);
    expect(bounty.claimEquip(slot.idx, inst.uid)).toBe("ok");
    expect(inv.findItem(inst.uid)).toBeUndefined();
  });
});

describe("登记边界（可达 = 导入/内部调用；不改产品）", () => {
  it("E1 已装备件不在贡器候选里：claimEquip 认 uid 也返回 missing，不悄悄扒走穿戴件", () => {
    freshBoard();
    const slot = slotOf("equip");
    slot.tier = 1;
    const inst = generateEquipment(3, rngOf(SEED + 3));
    inv.addEquipment(inst);
    inv.equip(inst.uid, "weapon");
    expect(
      inv.bagItems.some((e) => e.uid === inst.uid),
      "穿戴件仍在 bagItems 里",
    ).toBe(false);
    expect(holdings().bagTiers.length, "穿戴件被算进了贡器候选").toBe(0);
    expect(bountyStatus(slot, holdings()).ready, "只有穿戴件也报可交").toBe(false);
    expect(bounty.claimEquip(slot.idx, inst.uid)).toBe("missing");
    expect(inv.findItem(inst.uid), "穿戴件被拿走了").not.toBeUndefined();
    expect(
      inv.equippedItems.some((e) => e.uid === inst.uid),
      "穿戴件被卸下了",
    ).toBe(true);
  });

  it("E2 claimEquip 只认贡器单：对材料/丹药单返回 missing，不跨门类交货", () => {
    freshBoard();
    const inst = generateEquipment(3, rngOf(SEED + 4));
    inv.addEquipment(inst);
    for (const kind of ["herb", "ore", "pill"] as const) {
      expect(bounty.claimEquip(slotOf(kind).idx, inst.uid), `${kind} 单被贡器接口交掉了`).toBe(
        "missing",
      );
      expect(inv.findItem(inst.uid)).toBeDefined();
    }
  });

  it("E3 旧路径：store 的 claim() 对贡器单会顺手交走行囊第一件够格件 —— 视图已改走点选接口", () => {
    freshBoard();
    const slot = slotOf("equip");
    slot.tier = 1;
    const first = generateEquipment(1, rngOf(SEED + 5));
    const best = generateEquipment(31, rngOf(SEED + 6), { minQualityRank: 8 });
    inv.addEquipment(first);
    inv.addEquipment(best);
    // 登记现状：MarketView.claimBounty 对 equip 单一律打开点选弹窗、绝不调 claim()，
    // 故这条分支当前不可达；一旦出现第二个调用方，就会重现「悄悄拿走心头好」。
    expect(bounty.claim(slot.idx), "旧路径行为变了 —— 视图的绕行理由需重看").toBe("ok");
    expect(inv.findItem(first.uid), "被顺手交走的不是行囊第一件").toBeUndefined();
    expect(inv.findItem(best.uid), "点选的那件反而还在").toBeDefined();
  });

  it("E4 bountyStatus 的注释说「最高阶」而实现数件数 —— 本批不修，记一笔", () => {
    freshBoard();
    const slot = slotOf("equip");
    slot.tier = 0;
    // 两件够格件（1 阶与 31 阶）：实现返回 ready 只说明「至少一件够格」，
    // 并不关心最高阶是哪件；`holdings.bagTiers` 也只给阶列表。
    inv.addEquipment(generateEquipment(1, rngOf(SEED + 7)));
    inv.addEquipment(generateEquipment(31, rngOf(SEED + 8)));
    expect(bountyStatus(slot, holdings()).ready).toBe(true);
    expect(bountyStatus(slot, holdings()).shortText).toBeNull();
  });
});
