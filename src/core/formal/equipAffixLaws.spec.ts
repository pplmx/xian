/**
 * 形式化验证 · 装备（强化预演 / 投入账本 / 分解折算 / 洗练与词条域）
 *
 * 既有判据的分工:
 *   · `economyLaws.spec` 的 EC-3/EC-4 守 `upgradeCost` 本身在 level × tier × 品质 ×
 *     折扣四维上的单调与夹取（纯函数，已证）；
 *   · `core/salvage.spec` 守「返还 ≈ 八成的散点」与单点等价；`core/reforge.spec`
 *     守重铸/封存的若干行为；`core/equipGen.spec` 守词条条数与不重复的统计面；
 *   · `core/fuzz/inventorySanitizeFuzz` 从坏档搜索。
 *
 * 这一份补的是**账本与状态的代数**：
 *
 *   EQ-1 连强预演 = 真扣：F23（第六组 FX-16）「预演与真扣不同账」在装备侧的对应命题。资源
 *        （尘 × 灵石）取边界网格，逐格核对 `planEquipmentUpgradeAll` 与
 *        `upgradeEquipmentAll` 的 count / dust / stone / ended / 终态等级与账本。
 *   EQ-2 强化投入账本 = 标价累加：32 层 × 9 档 × 0..上限级，账本与逐级
 *        `upgradeCost` 之和逐项相等；带账本的件原样返回自己的账。
 *   EQ-3 折算不增：分解返还只由 (品质, 等级, 账本) 决定，与词条/封存/重铸次数/
 *        上锁无关；强化那一份返还恒低于投入（0.8），「强化再拆」不构成套利。
 *   EQ-4 封存代数：词条数 0..9 × 全部 2^n 个封存子集 × 4 个阶。成本、可重掷位、
 *        封满判定都是 folklore —— 这里把它们写成闭式并全枚举。
 *   EQ-5 洗练状态转移（真 store）：封存的原样保留、品质/阶/强化等级/账本不动、
 *        重铸计数 +1、词条落在品质区间内且唯一、掷点 ∈ [0,1)。
 *   EQ-6 词条域：32 层 × 种子 × 有无品质下限。掉落词条必须都满足部位/品质门槛，
 *        并且都能被「洗练池」再抽到（掉落域 ⊆ 可洗域）——否则玩家会遇到
 *        「掉出来却永远洗不回来」的词条。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { checkAchievements } from "@/core/progress";
import { resetSaveReader } from "@/core/singleWriter";
import { useInventoryStore } from "@/stores/inventory";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { add, cmp, gn, gnZero, mulN, sub, toNum } from "@/utils/gnum";
import { RandomService, mulberry32 } from "@/utils/random";
import { stoneByTier, upgradeCost } from "@/core/formulas";
import {
  equipLevelCap,
  planEquipmentUpgradeAll,
  upgradeEquipment,
  upgradeEquipmentAll,
} from "@/core/forge";
import {
  effectiveReforgeRollFloor,
  reforgeableAffixIds,
  reforgeAffixPool,
  reforgeCost,
  reforgeEquipment,
  sealAffix,
  sealCapacity,
  sealCost,
  unsealAffix,
} from "@/core/reforge";
import { enhanceInvested, salvageOf } from "@/core/salvage";
import { generateEquipment } from "@/core/equipGen";
import { AFFIXES, affixDef } from "@/data/affixes";
import { EQUIPMENT_TEMPLATES, equipmentTemplate } from "@/data/equipment";
import { QUALITIES, qualityDef } from "@/data/qualities";
import {
  DECOMPOSE_DUST,
  DECOMPOSE_REFUND_RATE,
  REFORGE_DUST_BASE,
  REFORGE_SEAL_LOAD,
  REFORGE_STONE_BASE,
  SEAL_STONE_BASE,
} from "@/data/constants";
import type { AffixRoll, EquipmentInstance, GNum, QualityId } from "@/types";

const TIERS = Array.from({ length: 32 }, (_, i) => i + 1);
const RANKS = Array.from({ length: 9 }, (_, i) => i);
// 装备上限由洞府炼器台抬高；模块级取一次默认上限（每个用例内 freshStore 后仍可复算）
setActivePinia(createPinia());
const CAP = equipLevelCap();
const TEMPLATE_ID = "w_zhuqing";
const TEMPLATE = equipmentTemplate(TEMPLATE_ID);
const SLOT = TEMPLATE!.slot;

function freshStore(): void {
  setActivePinia(createPinia());
  resetSaveReader();
  usePlayerStore().initCharacter("形式化", { roots: [] } as never);
  // 先结掉按境界自动解锁的成就（会往灵石账上加一笔），免得污染「实扣 = 标价」
  checkAchievements();
}

function item(over: Partial<EquipmentInstance> = {}): EquipmentInstance {
  return {
    uid: "u",
    templateId: TEMPLATE_ID,
    quality: "earth",
    tier: 3,
    level: 0,
    affixes: [],
    ...over,
  };
}

function rolls(ids: readonly string[], roll = 0.5): AffixRoll[] {
  return ids.map((id) => ({ id, roll }));
}

/** 某档品质下、够得着本模板的词条 id（按池序，确定、可复现） */
function poolIdsFor(quality: QualityId): string[] {
  return reforgeAffixPool(item({ quality })).map((a) => a.id);
}

function expectDeltaClose(delta: GNum, expected: GNum, what: string): void {
  const got = toNum(delta);
  const want = toNum(expected);
  const tolerance = Math.abs(want) * 1e-9 + 1e-12;
  expect(Math.abs(got - want), `${what}:实际 ${got} ≠ 期望 ${want}`).toBeLessThanOrEqual(tolerance);
}

/** 从 `start` 开始的逐级造价（折扣 0 —— 玩家无减耗时 forgeDiscount 恒为 0） */
function costsFrom(start: number, tier: number, rank: number, count = CAP - start) {
  const rows = [];
  for (let i = 0; i < count && start + i < CAP; i += 1) {
    rows.push(upgradeCost(start + i, tier, rank, 0));
  }
  return rows;
}

describe("不变量 EQ-1:连强预演 = 真扣（资源边界网格）", () => {
  beforeEach(() => {
    freshStore();
  });

  it("EQ-1 尘 × 灵石 × 起始等级 × 阶 × 品质 的边界网格：预演与真扣逐项相等", () => {
    let checked = 0;
    const profiles = [
      "huge/huge",
      "exact1/huge",
      "exact2/huge",
      "short1/huge",
      "zero/huge",
      "huge/exact1",
      "huge/exact2",
      "huge/zero",
    ] as const;

    for (const tier of [1, 5, 15, 32]) {
      for (const rank of RANKS.filter((r) => [0, 4, 8].includes(r))) {
        const quality = QUALITIES[rank]!.id;
        for (const start of [0, 1, CAP - 1, CAP]) {
          for (const profile of profiles) {
            freshStore();
            const inventory = useInventoryStore();
            const resources = useResourcesStore();
            const costs = costsFrom(start, tier, rank);
            const totalDust = costs.reduce((sum, c) => sum + c.dust, 0);
            let totalStone = gnZero();
            for (const c of costs) totalStone = add(totalStone, c.stone);
            const [dustMode, stoneMode] = profile.split("/") as [
              "huge" | "exact1" | "exact2" | "zero",
              "huge" | "exact1" | "exact2" | "zero",
            ];
            const dust =
              dustMode === "zero"
                ? 0
                : dustMode === "exact1"
                  ? (costs[0]?.dust ?? 0)
                  : dustMode === "exact2"
                    ? (costs[0]?.dust ?? 0) + (costs[1]?.dust ?? 0)
                    : totalDust + 1_000_000;
            const stone =
              stoneMode === "zero"
                ? gnZero()
                : stoneMode === "exact1"
                  ? (costs[0]?.stone ?? gnZero())
                  : stoneMode === "exact2"
                    ? add(costs[0]?.stone ?? gnZero(), costs[1]?.stone ?? gnZero())
                    : add(totalStone, mulN(costs.at(-1)?.stone ?? gn(1), 20));
            inventory.addEquipment(item({ quality, tier, level: start, affixes: [] }));
            if (dust > 0) resources.addSmall("dust", dust);
            if (cmp(stone, gnZero()) > 0) resources.addStone(stone);
            const dustBefore = resources.dust;
            const stoneBefore = resources.spiritStone;

            const plan = planEquipmentUpgradeAll("u");
            const got = upgradeEquipmentAll("u");
            const after = inventory.findItem("u")!;

            if (start >= CAP) {
              expect(plan, "已到上限时预演应为 null").toBeNull();
              expect(got.count, "已到上限时真扣应为 0").toBe(0);
              expect(got.ended, "已到上限的结果码").toBe("unchanged");
              expect(after.level, "已到上限不得升级").toBe(CAP);
              expect(resources.dust, "已到上限不得耗尘").toBe(dustBefore);
              expect(cmp(resources.spiritStone, stoneBefore), "已到上限不得耗灵石").toBe(0);
              checked += 1;
              continue;
            }
            expect(plan, "未到上限时预演不应为 null").not.toBeNull();
            if (plan!.count === 0) {
              // 预演说一步都走不了：真扣必须什么都不做（结果码是 unchanged 而非 broke）
              expect(got.count, "预演 0 步时真扣应 0 步").toBe(0);
              expect(got.ended).toBe("unchanged");
              expect(after.level).toBe(start);
              expect(resources.dust, "预演 0 步不得耗尘").toBe(dustBefore);
              expect(cmp(resources.spiritStone, stoneBefore), "预演 0 步不得耗灵石").toBe(0);
              checked += 1;
              continue;
            }
            // 预演与真扣的四个读数 + 终态等级必须一致
            expect(got.count, `tier=${tier} rank=${rank} start=${start} ${profile} 步数`).toBe(
              plan!.count,
            );
            expect(got.dust, "尘账").toBe(plan!.dust);
            expect(cmp(got.stone, plan!.stone), "灵石账").toBe(0);
            expect(got.ended, "收手原因").toBe(plan!.ended);
            expect(after.level, "终态等级").toBe(plan!.toLevel);
            expect(after.level, "终态等级 = 起始 + 步数").toBe(start + got.count);
            // 账本 = 这几次逐级标价之和（无 invested 的初始件）
            let wantDust = 0;
            let wantStone = gnZero();
            for (const c of costs.slice(0, got.count)) {
              wantDust += c.dust;
              wantStone = add(wantStone, c.stone);
            }
            expect(after.invested?.dust, "账本尘 = 标价累加").toBe(wantDust);
            expect(cmp(after.invested?.stone ?? gnZero(), wantStone), "账本灵石 = 标价累加").toBe(
              0,
            );
            // 步数 ≤2 时不会有日常「每日炼制」入账插进账里，可直接核收支
            if (got.count <= 2) {
              expect(dustBefore - resources.dust, "尘的实扣").toBe(plan!.dust);
              expectDeltaClose(sub(stoneBefore, resources.spiritStone), plan!.stone, "灵石的实扣");
            }
            checked += 1;
          }
        }
      }
    }
    // 4 阶 × 3 档 × 4 起始 × 8 资源画像
    expect(checked).toBeGreaterThanOrEqual(4 * 3 * 4 * 8);
  });

  it("EQ-1b 满级 10 连强：预演报满级，真扣停在满级，账本等于十级标价之和", () => {
    freshStore();
    const inventory = useInventoryStore();
    const resources = useResourcesStore();
    resources.addSmall("dust", 10_000_000);
    resources.addStone(gn(1e12));
    inventory.addEquipment(item({ tier: 3, level: 0, affixes: [] }));
    const plan = planEquipmentUpgradeAll("u")!;
    const got = upgradeEquipmentAll("u");
    const after = inventory.findItem("u")!;
    expect(plan.count, "满资源应能连强到上限").toBe(CAP);
    expect(plan.ended).toBe("max");
    expect(got.count).toBe(CAP);
    expect(got.ended).toBe("max");
    expect(after.level).toBe(CAP);
    expect(upgradeEquipment("u"), "已到上限再点应被拒").toBe(false);
    let wantDust = 0;
    let wantStone = gnZero();
    for (const c of costsFrom(0, 3, qualityDef("earth").rank)) {
      wantDust += c.dust;
      wantStone = add(wantStone, c.stone);
    }
    expect(after.invested?.dust).toBe(wantDust);
    expect(cmp(after.invested?.stone ?? gnZero(), wantStone)).toBe(0);
    expect(planEquipmentUpgradeAll("u"), "满级后预演应为 null").toBeNull();
  });
});

describe("不变量 EQ-2:强化投入账本 = 标价累加（全域）", () => {
  it("EQ-2 32 层 × 9 档 × 0..上限级：老档按标价补算，逐级累加逐位相等", () => {
    let checked = 0;
    for (const tier of TIERS) {
      for (const rank of RANKS) {
        let dustSum = 0;
        let stoneSum = gnZero();
        let prevDust = -1;
        let prevStone = gnZero();
        for (let level = 0; level <= CAP; level += 1) {
          const spent = enhanceInvested(item({ tier, level, quality: QUALITIES[rank]!.id }));
          expect(spent.dust, `第 ${tier} 层 rank${rank} 第 ${level} 级账本尘`).toBe(dustSum);
          expect(
            cmp(spent.stone, stoneSum),
            `第 ${tier} 层 rank${rank} 第 ${level} 级账本灵石`,
          ).toBe(0);
          // 逐级非减；每升一级尘严格增、灵石严格增
          expect(spent.dust, "账本尘应随等级不降").toBeGreaterThanOrEqual(prevDust);
          expect(cmp(spent.stone, prevStone), "账本灵石应随等级不降").toBeGreaterThanOrEqual(0);
          if (level > 0) {
            expect(spent.dust, "升一级后账本尘应更大").toBeGreaterThan(prevDust);
            expect(cmp(spent.stone, prevStone), "升一级后账本灵石应更大").toBeGreaterThan(0);
          }
          prevDust = spent.dust;
          prevStone = spent.stone;
          const cost = upgradeCost(level, tier, rank, 0);
          dustSum += cost.dust;
          stoneSum = add(stoneSum, cost.stone);
          checked += 1;
        }
      }
    }
    expect(checked).toBeGreaterThanOrEqual(32 * 9 * (CAP + 1));
  });

  it("EQ-2b 件上记着账就以账为准（原样返回，不与标价重算打架）", () => {
    let checked = 0;
    const booked = [
      { dust: 0, stone: gnZero() },
      { dust: 123, stone: gn(456) },
      { dust: 1_000_000, stone: gn(1e9) },
    ];
    for (const tier of TIERS) {
      for (const value of booked) {
        const spent = enhanceInvested(item({ tier, level: 5, quality: "earth", invested: value }));
        expect(spent.dust, "账本尘应原样返回").toBe(value.dust);
        expect(cmp(spent.stone, value.stone), "账本灵石应原样返回").toBe(0);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(32 * 3);
  });
});

describe("不变量 EQ-3:分解折算不增（全域）", () => {
  it("EQ-3 9 档 × 4 阶 × 0..上限级：返还的强化那份恒为 0.8×投入，且严格低于投入", () => {
    let checked = 0;
    for (const quality of QUALITIES) {
      const rank = quality.rank;
      const base = DECOMPOSE_DUST[rank]!;
      for (const tier of [1, 5, 16, 32]) {
        let prevDust = -1;
        let prevStone = gnZero();
        for (let level = 0; level <= CAP; level += 1) {
          const invested = enhanceInvested(item({ tier, level, quality: quality.id }));
          const booked = item({ tier, level, quality: quality.id, invested });
          const got = salvageOf(booked);
          const wantDust = base + Math.floor(invested.dust * DECOMPOSE_REFUND_RATE);
          const wantStone = mulN(invested.stone, DECOMPOSE_REFUND_RATE);
          expect(got.dust, `rank${rank}/tier${tier}/${level} 返还尘`).toBe(wantDust);
          expect(cmp(got.stone, wantStone), `rank${rank}/tier${tier}/${level} 返还灵石`).toBe(0);
          // 「强化再拆」不套利：强化那一份返还 ≤ 投入，且缺口 = 2 成
          const refundDust = got.dust - base;
          expect(refundDust, "强化返还尘不得超过投入").toBeLessThanOrEqual(invested.dust);
          expect(cmp(got.stone, invested.stone), "强化返还灵石不得超过投入").toBeLessThanOrEqual(0);
          if (invested.dust > 0) {
            expect(invested.dust - refundDust, "练过的件拆了必有亏损").toBeGreaterThan(0);
            expect(cmp(invested.stone, got.stone), "练过的件拆了必有灵石亏损").toBeGreaterThan(0);
          }
          // 等级上升，返还非减（底材那份不变，只随投入涨）
          expect(got.dust, "返还尘应随等级不降").toBeGreaterThanOrEqual(prevDust);
          expect(cmp(got.stone, prevStone), "返还灵石应随等级不降").toBeGreaterThanOrEqual(0);
          prevDust = got.dust;
          prevStone = got.stone;
          checked += 1;
        }
      }
    }
    expect(checked).toBeGreaterThanOrEqual(9 * 4 * (CAP + 1));
  });

  it("EQ-3b 返还只由 (品质, 等级, 账本) 决定：词条/封存/重铸次数/上锁都不进公式", () => {
    const ids = AFFIXES.slice(0, 3).map((a) => a.id);
    let checked = 0;
    for (const quality of QUALITIES) {
      for (const level of [0, 1, 5, CAP]) {
        const invested = enhanceInvested(item({ quality: quality.id, level }));
        const variants: EquipmentInstance[] = [
          item({ quality: quality.id, level, invested }),
          item({
            quality: quality.id,
            level,
            invested,
            affixes: rolls(ids),
            sealedAffixIds: [ids[0]!],
          }),
          item({
            quality: quality.id,
            level,
            invested,
            affixes: rolls(ids),
            sealedAffixIds: [ids[0]!, ids[1]!],
            reforgeCount: 7,
          }),
          item({ quality: quality.id, level, invested, affixes: rolls([ids[2]!]), locked: true }),
        ];
        const want = salvageOf(variants[0]!);
        for (const variant of variants.slice(1)) {
          const got = salvageOf(variant);
          expect(got.dust, "词条/封存/重铸次数改动了返还尘").toBe(want.dust);
          expect(cmp(got.stone, want.stone), "词条/封存/重铸次数改动了返还灵石").toBe(0);
          checked += 1;
        }
      }
    }
    expect(checked).toBeGreaterThanOrEqual(9 * 4 * 3);
  });
});

describe("不变量 EQ-4:封存代数（2^n 子集全枚举 × 4 阶）", () => {
  it("EQ-4 词条数 0..9 × 全部封存子集：成本闭式、可重掷位、封满判定全枚举", () => {
    const ids = AFFIXES.slice(0, 9).map((a) => a.id);
    let checked = 0;
    for (const tier of [1, 9, 20, 32]) {
      for (let n = 0; n <= 9; n += 1) {
        const affixes = rolls(ids.slice(0, n));
        for (let mask = 0; mask < 1 << n; mask += 1) {
          const sealed = affixes.filter((_, i) => (mask & (1 << i)) !== 0).map((a) => a.id);
          const inst = item({ tier, quality: "earth", affixes, sealedAffixIds: sealed });
          const sealedCount = sealed.length;
          // 「至少留一个可重掷位」：容量 = max(0, 词条数 - 1)，不是词条数本身
          expect(sealCapacity(inst), "封存容量").toBe(Math.max(0, n - 1));
          // 可重掷位 = 词条 - 封存
          expect(reforgeableAffixIds(inst).length, "可重掷位数量").toBe(n - sealedCount);
          // 全封存 ⇒ 不能再炼；0 词条 ⇒ 能炼（重铸的用途正是从零出词条）
          const cost = reforgeCost(inst);
          const frozen = n > 0 && sealedCount === n;
          expect(cost === null, `n=${n} s=${sealedCount} 的封满判定`).toBe(frozen);
          if (cost) {
            const load = 1 + sealedCount * REFORGE_SEAL_LOAD;
            expect(cost.dust, "重铸尘 = round(30 × 负荷)").toBe(
              Math.round(REFORGE_DUST_BASE * load),
            );
            expect(
              cmp(cost.stone, stoneByTier(tier, REFORGE_STONE_BASE * load)),
              "重铸灵石 = stoneByTier(阶, 40 × 负荷)",
            ).toBe(0);
            expect(cost.dust, "重铸尘应为正").toBeGreaterThan(0);
            expect(cost.stone.m, "重铸灵石应为正").toBeGreaterThan(0);
          }
          // 封存成本：第 s+1 次封存 = stoneByTier(阶, 200 × (s+1))，封满返回 null
          const sCost = sealCost(inst);
          const sealFrozen = sealedCount >= sealCapacity(inst);
          expect(sCost === null, `n=${n} s=${sealedCount} 的封满判定（封存）`).toBe(sealFrozen);
          if (sCost) {
            expect(
              cmp(sCost, stoneByTier(tier, SEAL_STONE_BASE * (sealedCount + 1))),
              "封存灵石与常数不同源",
            ).toBe(0);
            expect(sCost.m, "封存灵石应为正").toBeGreaterThan(0);
          }
          // 单调：封得越多越贵（尘与灵石同向），封满前每一档严格增
          if (cost) {
            if (sealedCount > 0) {
              const fewer = item({
                tier,
                quality: "earth",
                affixes,
                sealedAffixIds: sealed.slice(0, sealedCount - 1),
              });
              const cheaper = reforgeCost(fewer)!;
              expect(cost.dust, "多封一条后重铸尘应变贵").toBeGreaterThan(cheaper.dust);
              expect(cmp(cost.stone, cheaper.stone), "多封一条后重铸灵石应变贵").toBeGreaterThan(0);
            }
          }
          checked += 1;
        }
      }
    }
    // 4 阶 × Σ_{n=0..9} 2^n = 4 × 1023 = 4092
    expect(checked).toBeGreaterThanOrEqual(4092);
  });

  it("EQ-4b 封存动作（真 store）：付费恰为价签、同一 id 不重复封、封满拒收且不扣款", () => {
    freshStore();
    const inventory = useInventoryStore();
    const resources = useResourcesStore();
    resources.addSmall("dust", 1000);
    resources.addStone(gn(1e6));
    const ids = AFFIXES.slice(0, 3).map((a) => a.id);
    inventory.addEquipment(item({ tier: 1, level: 0, affixes: rolls(ids) }));
    let checked = 0;
    for (let i = 0; i < ids.length - 1; i += 1) {
      const inst = inventory.findItem("u")!;
      const cost = sealCost(inst);
      expect(cost, "未封满时应有价签").not.toBeNull();
      const stoneBefore = resources.spiritStone;
      expect(sealAffix("u", ids[i]!), `第 ${i + 1} 次封存应成功`).toBe(true);
      expectDeltaClose(sub(stoneBefore, resources.spiritStone), cost!, "封存扣款");
      expect(inventory.findItem("u")!.sealedAffixIds, "封存表应记上").toEqual(ids.slice(0, i + 1));
      checked += 1;
    }
    // 封满：再有词条也封不进去，且不得扣款
    const full = inventory.findItem("u")!;
    expect(sealCost(full), "封满时不应有价签").toBeNull();
    const stoneBefore = resources.spiritStone;
    expect(sealAffix("u", ids[ids.length - 1]!), "封满后再封应被拒").toBe(false);
    expect(cmp(resources.spiritStone, stoneBefore), "封满被拒不得扣款").toBe(0);
    // 同一 id 重复封：拒，不扣款
    expect(sealAffix("u", ids[0]!), "同一 id 重复封应被拒").toBe(false);
    expect(cmp(resources.spiritStone, stoneBefore), "重复封不得扣款").toBe(0);
    // 不在件上的 id：拒
    expect(sealAffix("u", "no_such_affix"), "不存在的词条应被拒").toBe(false);
    // 解锁免费、不退款，回到可重掷位
    expect(unsealAffix("u", ids[0]!)).toBe(true);
    expect(cmp(resources.spiritStone, stoneBefore), "解锁不得退/扣款").toBe(0);
    expect(reforgeableAffixIds(inventory.findItem("u")!).length).toBeGreaterThan(0);
    expect(unsealAffix("u", ids[0]!), "未封存时解锁应是 no-op").toBe(false);
    checked += 6;
    expect(checked).toBeGreaterThanOrEqual(8);
  });

  it("EQ-4c 掷点保底：铭纹 + 器谱合成后在 [0, 0.45] 内，双轴单调且封顶", () => {
    let checked = 0;
    const capValue = 0.45;
    for (const inscribe of [0, 10, 25, 50, 75, 100, 150, -5, NaN]) {
      for (const mastery of [0, 0.1, 0.5, 0.75, 1, 2, -1, NaN]) {
        const floor = effectiveReforgeRollFloor(inscribe, mastery);
        expect(Number.isFinite(floor), "保底掷点不得为 NaN").toBe(true);
        expect(floor).toBeGreaterThanOrEqual(0);
        expect(floor).toBeLessThanOrEqual(capValue);
        checked += 1;
      }
    }
    // 双轴单调：其余不变时，提高铭纹/掌握度不得降低保底
    for (const mastery of [0, 0.25, 0.5, 1]) {
      let prev = -1;
      for (const inscribe of [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]) {
        const floor = effectiveReforgeRollFloor(inscribe, mastery);
        expect(floor, "铭纹上升时保底不应下降").toBeGreaterThanOrEqual(prev);
        prev = floor;
        checked += 1;
      }
    }
    for (const inscribe of [0, 30, 60, 100]) {
      let prev = -1;
      for (const mastery of [0, 0.2, 0.4, 0.6, 0.8, 1]) {
        const floor = effectiveReforgeRollFloor(inscribe, mastery);
        expect(floor, "器谱上升时保底不应下降").toBeGreaterThanOrEqual(prev);
        prev = floor;
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(72 + 44 + 24);
  });
});

describe("不变量 EQ-5:洗练状态转移（真 store，两轮）", () => {
  beforeEach(() => {
    freshStore();
  });

  it("EQ-5 9 档 × 封存 0/1/满前一位 × 两轮：封存不动、品质/阶/级/账本不动、词条落域", () => {
    let checked = 0;
    for (const quality of QUALITIES) {
      const [minCount, maxCount] = quality.affixes;
      const ids = poolIdsFor(quality.id);
      expect(ids.length, `${quality.id} 的可洗池为空`).toBeGreaterThan(0);
      const n = Math.min(maxCount, ids.length);
      const sealCounts = n >= 2 ? [0, 1, n - 1] : n === 1 ? [0] : [0];
      for (const sealCount of sealCounts) {
        freshStore();
        const inventory = useInventoryStore();
        const resources = useResourcesStore();
        resources.addSmall("dust", 1_000_000);
        resources.addStone(gn(1e9));
        const affixes = rolls(ids.slice(0, n));
        const sealed = ids.slice(0, sealCount);
        const invested = { dust: 123, stone: gn(456) };
        inventory.addEquipment(
          item({
            quality: quality.id,
            tier: 3,
            level: 3,
            affixes,
            sealedAffixIds: sealed,
            invested,
          }),
        );
        for (let roundId = 1; roundId <= 2; roundId += 1) {
          const before = inventory.findItem("u")!;
          const cost = reforgeCost(before);
          expect(cost, "留有一个可重掷位时应有价签").not.toBeNull();
          const dustBefore = resources.dust;
          const stoneBefore = resources.spiritStone;
          expect(reforgeEquipment("u"), `第 ${roundId} 轮重铸应成功`).toBe(true);
          const after = inventory.findItem("u")!;
          // 状态：品质 / 阶 / 强化等级 / 账本一概不动，重铸计数 +1
          expect(after.quality).toBe(before.quality);
          expect(after.tier).toBe(before.tier);
          expect(after.level).toBe(before.level);
          expect(after.invested?.dust, "重铸不得改强化账本").toBe(123);
          expect(cmp(after.invested?.stone ?? gnZero(), gn(456)), "重铸不得改灵石账本").toBe(0);
          expect(after.reforgeCount, "重铸计数 +1").toBe(roundId);
          // 封存的原样保留（id + 掷点逐字段相同）
          const sealedBefore = before.affixes.filter((a) => sealed.includes(a.id));
          const sealedAfter = after.affixes.filter((a) => sealed.includes(a.id));
          expect(sealedAfter, "封存词条被重铸改动").toEqual(sealedBefore);
          expect(after.sealedAffixIds ?? [], "封存表被重铸改动").toEqual(sealed);
          // 词条域：条数在品质区间内（合法件）、不少于封存+1、id 唯一且真、掷点在 [0,1)
          expect(after.affixes.length, "重铸后条数应落在品质区间").toBeGreaterThanOrEqual(
            Math.max(minCount, sealCount + 1),
          );
          expect(after.affixes.length, "重铸后条数应落在品质区间").toBeLessThanOrEqual(maxCount);
          const seen = new Set<string>();
          for (const roll of after.affixes) {
            expect(seen.has(roll.id), `重复词条 ${roll.id}`).toBe(false);
            seen.add(roll.id);
            const def = affixDef(roll.id);
            expect(def, `未知词条 ${roll.id}`).toBeDefined();
            expect(roll.roll, "掷点应 ∈ [0,1)").toBeGreaterThanOrEqual(0);
            expect(roll.roll, "掷点应 ∈ [0,1)").toBeLessThan(1);
            if (def!.slots !== undefined) expect(def!.slots).toContain(SLOT);
            if (def!.minRank !== undefined)
              expect(quality.rank, "词条越过品质门槛").toBeGreaterThanOrEqual(def!.minRank);
          }
          // 账：尘精确、灵石在 GNum 末位精度内
          expect(dustBefore - resources.dust, "重铸尘应恰为价签").toBe(cost!.dust);
          expectDeltaClose(sub(stoneBefore, resources.spiritStone), cost!.stone, "重铸灵石");
          checked += 1;
        }
      }
    }
    expect(checked).toBeGreaterThanOrEqual(9 * 2 * 2);
  });

  it("EQ-5b 0 词条凡品可重铸（空词条不是全封存）；全封存则拒且不动账", () => {
    // 0 词条：价签非 null，洗出至少一条
    freshStore();
    const inventory = useInventoryStore();
    const resources = useResourcesStore();
    resources.addSmall("dust", 1_000_000);
    resources.addStone(gn(1e6));
    inventory.addEquipment(item({ quality: "mortal", affixes: [] }));
    expect(reforgeCost(inventory.findItem("u")!), "0 词条不应被判全封存").not.toBeNull();
    expect(reforgeEquipment("u"), "0 词条的件应能洗出一条").toBe(true);
    expect(inventory.findItem("u")!.affixes.length).toBeGreaterThanOrEqual(1);
    // 全封存：价签 null、动作拒、资源与件原样
    freshStore();
    const inventory2 = useInventoryStore();
    const resources2 = useResourcesStore();
    resources2.addSmall("dust", 1_000_000);
    resources2.addStone(gn(1e6));
    const ids = poolIdsFor("earth").slice(0, 2);
    inventory2.addEquipment(item({ quality: "earth", affixes: rolls(ids), sealedAffixIds: ids }));
    const before = JSON.parse(JSON.stringify(inventory2.findItem("u")));
    const dustBefore = resources2.dust;
    const stoneBefore = resources2.spiritStone;
    expect(reforgeCost(inventory2.findItem("u")!), "全封存时应无价签").toBeNull();
    expect(reforgeEquipment("u"), "全封存时应拒绝").toBe(false);
    expect(JSON.parse(JSON.stringify(inventory2.findItem("u"))), "被拒后件不得变动").toEqual(
      before,
    );
    expect(resources2.dust, "被拒后不得扣尘").toBe(dustBefore);
    expect(cmp(resources2.spiritStone, stoneBefore), "被拒后不得扣灵石").toBe(0);
  });
});

describe("不变量 EQ-6:词条域（掉落 ⊆ 可洗，且都够得着本件）", () => {
  it("EQ-6 32 层 × 16 种子 × 有无品质下限：条数/唯一/部位/门槛/掷点/层级全合法", () => {
    let checked = 0;
    const options: Array<{ minQualityRank?: number }> = [{}, { minQualityRank: 4 }];
    for (const tier of TIERS) {
      for (let seed = 1; seed <= 16; seed += 1) {
        for (const opts of options) {
          const inst = generateEquipment(
            tier,
            new RandomService(mulberry32(seed * 7_919 + tier)),
            opts,
          );
          const quality = qualityDef(inst.quality);
          const [minCount, maxCount] = quality.affixes;
          expect(inst.level, "掉落件从 0 级开始").toBe(0);
          expect(inst.tier, "层级应被钳到 ≥1").toBe(Math.max(1, tier));
          if (opts.minQualityRank !== undefined)
            expect(quality.rank, "品质下限未生效").toBeGreaterThanOrEqual(opts.minQualityRank);
          expect(inst.affixes.length, "条数应落在品质区间").toBeGreaterThanOrEqual(minCount);
          expect(inst.affixes.length, "条数应落在品质区间").toBeLessThanOrEqual(maxCount);
          const seen = new Set<string>();
          const template = equipmentTemplate(inst.templateId);
          expect(template, `未知模板 ${inst.templateId}`).toBeDefined();
          for (const roll of inst.affixes) {
            expect(seen.has(roll.id), `重复词条 ${roll.id}`).toBe(false);
            seen.add(roll.id);
            const def = affixDef(roll.id);
            expect(def, `未知词条 ${roll.id}`).toBeDefined();
            expect(roll.roll, "掷点 ∈ [0,1)").toBeGreaterThanOrEqual(0);
            expect(roll.roll, "掷点 ∈ [0,1)").toBeLessThan(1);
            if (def!.slots !== undefined)
              expect(def!.slots, "词条部位与本件不符").toContain(template!.slot);
            if (def!.minRank !== undefined)
              expect(quality.rank, "词条越过品质门槛").toBeGreaterThanOrEqual(def!.minRank);
          }
          // 掉落域 ⊆ 可洗域：掉出来的每条都得能在重铸池里再抽到
          const pool = reforgeAffixPool(inst);
          expect(pool.length, "可洗池为空").toBeGreaterThan(0);
          const poolIds = new Set(pool.map((a) => a.id));
          for (const roll of inst.affixes) {
            expect(poolIds.has(roll.id), `掉落词条 ${roll.id} 不在可洗池里`).toBe(true);
          }
          // 封存会把它从池里拿走
          if (inst.affixes.length > 0) {
            const sealedId = inst.affixes[0]!.id;
            const sealedInst = { ...inst, sealedAffixIds: [sealedId] };
            const sealedPool = reforgeAffixPool(sealedInst).map((a) => a.id);
            expect(sealedPool.includes(sealedId), "封存词条仍留在可洗池").toBe(false);
            expect(sealedPool.length, "封存后池子仍应非空").toBeGreaterThan(0);
          }
          checked += 1;
        }
      }
    }
    expect(checked).toBeGreaterThanOrEqual(32 * 16 * 2);
    // 池子对全部模板都非空：洗练入口不是死路
    let templateChecked = 0;
    for (const template of EQUIPMENT_TEMPLATES) {
      const inst = item({ templateId: template.id, quality: "divine", tier: template.tier });
      expect(reforgeAffixPool(inst).length, `${template.id} 的可洗池为空`).toBeGreaterThan(0);
      templateChecked += 1;
    }
    expect(templateChecked).toBe(EQUIPMENT_TEMPLATES.length);
  });
});
