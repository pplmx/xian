/**
 * 法宝祭炼 / 装备共鸣 · 价目、事务、卷首总账与 hook 的反向搜猎（第二十组）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * 法宝侧已有 `artifactSoulSaveFuzz`（坏档元素字段）、`artifactPlanFuzz`（席位计划 vs
 * store 实动）、`artifactEffects` / `artifactLadder` / `artifactGrowth`（数值与阶梯）、
 * `artifactWudaoSink`（炼化算不算进出口）。它们都没有把这三件事摊开问：
 *
 * ```text
 *   ① 祭炼价目 `artifactUpCost`：任意「法宝 × 等级 × 余额」下，卡面价与真扣是不是
 *      同一份公式？到顶是不是真的没有下一重？
 *   ② 审计模型 `economySim` 里那件「练满一件法宝」的悟道点开销，是不是落在
 *      真实品质表的值域里（m3..m8 恰为 rank3..rank8 全价；m9 起呢）？
 *   ③ 共鸣的反向：卸下一件后 hook 词条是否立刻撤掉；并进快照的 hooks 是否恰好
 *      等于「所有已激活套」的并集（不能多、不能少）。
 * ```
 *
 * ## 输入空间
 *
 * ```text
 *   法宝：ARTIFACTS 全 49 件 × level 0..ARTIFACT_MAX_LEVEL（含坏档越界）
 *   余额：cost × {0, 1, 1.5}（恰好够 / 差一点 / 多一半）
 *   审计：major 0..MAX_MAJOR；每件的全价按 `artifactUpCost` 实算（不抄公式）
 *   共鸣：随机「不撞槽」的 0..4 件装配（模板带 set）× 卸下最后一件
 * ```
 *
 * ## 发现
 *
 * `docs/verification/property-tests.md` 第二十节的 F 条：审计模型把**境界序号**
 * 当**品质序**传给「练满一件法宝」的公式，m9 起越过品质表（rank 0..8）——
 * m20 报 4745 悟道点，而真实可达的神品全价是 2307。此处的回归先在旧实现上红。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import {
  ARTIFACTS,
  ARTIFACT_MAX_LEVEL,
  ARTIFACT_SLOT_UNLOCK_MAJOR,
  ARTIFACT_UP_STONE_TIER,
  ARTIFACT_UP_WUDAO_BASE,
} from "@/data/artifacts";
import { qualityDef } from "@/data/qualities";
import { MAX_MAJOR } from "@/data/realms";
import { gongfaUpCost, stoneByTier } from "@/core/formulas";
import { gn } from "@/utils/gnum";
import { auditEra } from "@/core/economySim";
import { artifactUpCost, upgradeArtifact } from "@/core/forge";
import { artifactDeskSummary } from "@/core/artifactDesk";
import { toNum } from "@/utils/gnum";
import { mulberry32 } from "@/utils/random";
import { useInventoryStore } from "@/stores/inventory";
import { useResourcesStore } from "@/stores/resources";
import { usePlayerStore } from "@/stores/player";
import {
  ASTRAL_SET_SHIELD,
  PRIMORDIAL_SET_SHIELD,
  PRIMORDIAL_SET_SHIELD_POWER,
  SUNDER_SET_ARMOR_PEN,
  THORNS_SET_COUNTER_DAMAGE,
  THORNS_SET_COUNTER_RATE,
  activeSets,
  setCounts,
  setHookMods,
} from "@/core/equipSet";
import { EQUIP_SETS } from "@/data/equipSets";
import { EQUIPMENT_TEMPLATES, equipmentTemplate } from "@/data/equipment";
import type { EquipmentInstance, EquipSlot } from "@/types";

type Rng = () => number;

function pick<T>(rng: Rng, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)]!;
}

/** 祭炼价目的独立复算（不引 forge 的实现，只引数据常数与公式） */
function referenceCost(def: (typeof ARTIFACTS)[number], level: number) {
  return {
    wudao: Math.ceil(
      ARTIFACT_UP_WUDAO_BASE * Math.pow(1.6, level) * (1 + qualityDef(def.quality).rank * 0.3),
    ),
    stone: stoneByTier(def.fromTier, ARTIFACT_UP_STONE_TIER * (1 + level)),
  };
}

/** 某品质序「一件法宝练满」的悟道点全价 —— 用真实法宝跑 artifactUpCost，不抄公式 */
function fullPriceByRank(): Map<number, number> {
  const inventory = useInventoryStore();
  const out = new Map<number, number>();
  for (const def of ARTIFACTS) {
    const rank = qualityDef(def.quality).rank;
    if (out.has(rank)) continue;
    let sum = 0;
    for (let level = 0; level < ARTIFACT_MAX_LEVEL; level += 1) {
      inventory.artifacts = [{ defId: def.id, level }];
      sum += artifactUpCost(def.id)!.wudao;
    }
    out.set(rank, sum);
  }
  return out;
}

beforeEach(() => setActivePinia(createPinia()));

describe("法宝祭炼 · 价目 = 数据常数复算，真扣 = 卡面价", () => {
  it("全 49 件 × 0..9 重：artifactUpCost 与独立复算逐字段相等，到顶为 null", () => {
    const inventory = useInventoryStore();
    let priced = 0;
    for (const def of ARTIFACTS) {
      for (let level = 0; level <= ARTIFACT_MAX_LEVEL; level += 1) {
        inventory.artifacts = [{ defId: def.id, level }];
        const cost = artifactUpCost(def.id);
        if (level >= ARTIFACT_MAX_LEVEL) {
          expect(cost, `${def.name} 满重还能再炼`).toBeNull();
          continue;
        }
        const want = referenceCost(def, level);
        expect(cost!.wudao, `${def.name} ${level} 重悟道价`).toBe(want.wudao);
        expect(toNum(cost!.stone), `${def.name} ${level} 重灵石价`).toBeCloseTo(
          toNum(want.stone),
          6,
        );
        expect(cost!.wudao).toBeGreaterThan(0);
        expect(toNum(cost!.stone)).toBeGreaterThan(0);
        priced += 1;
      }
    }
    expect(priced, "反空转：真的给价过不少格").toBe(ARTIFACTS.length * ARTIFACT_MAX_LEVEL);
    // 等级轴单调：越炼越贵（同一件）
    for (const def of ARTIFACTS) {
      for (let level = 0; level < ARTIFACT_MAX_LEVEL - 1; level += 1) {
        inventory.artifacts = [{ defId: def.id, level }];
        const lo = artifactUpCost(def.id)!;
        inventory.artifacts = [{ defId: def.id, level: level + 1 }];
        const hi = artifactUpCost(def.id)!;
        expect(hi.wudao, `${def.name} ${level}→${level + 1} 悟道价没涨`).toBeGreaterThan(lo.wudao);
        expect(toNum(hi.stone)).toBeGreaterThan(toNum(lo.stone));
      }
    }
  });

  it("随机「法宝 × 等级 × 余额」：付得起则级 +1 且两笔代价扣足；付不起 / 到顶一格不动", () => {
    let upgraded = 0;
    let refused = 0;
    for (let seed = 1; seed <= 40; seed += 1) {
      setActivePinia(createPinia());
      const rng = mulberry32(seed);
      const inventory = useInventoryStore();
      const resources = useResourcesStore();
      usePlayerStore().major = 10;
      const def = pick(rng, ARTIFACTS);
      const level = Math.floor(rng() * (ARTIFACT_MAX_LEVEL + 1));
      inventory.artifacts = [{ defId: def.id, level }];
      const cost = artifactUpCost(def.id);
      const mode = pick(rng, ["全付", "差一点", "恰好"]);
      if (cost) {
        const factor = mode === "全付" ? 1.5 : mode === "恰好" ? 1 : 0.5;
        resources.wudao = Math.max(0, Math.round(cost.wudao * factor));
        resources.spiritStone = gn(toNum(cost.stone) * factor);
      } else {
        resources.wudao = 1_000_000;
        resources.spiritStone = gn(1e12);
      }
      const wudaoBefore = resources.wudao;
      const stoneBefore = toNum(resources.spiritStone);
      const ok = upgradeArtifact(def.id);
      const expectedOk = !!cost && wudaoBefore >= cost.wudao && stoneBefore >= toNum(cost.stone);
      expect(ok, `${def.name} ${level} 重 ${mode}`).toBe(expectedOk);
      if (expectedOk) {
        expect(inventory.artifacts[0]!.level, `${def.name} 炼后等级`).toBe(level + 1);
        expect(wudaoBefore - resources.wudao, `${def.name} 悟道实扣`).toBe(cost!.wudao);
        const spentStone = stoneBefore - toNum(resources.spiritStone);
        const wantStone = toNum(cost!.stone);
        expect(
          Math.abs(spentStone - wantStone) / Math.max(1, wantStone),
          `${def.name} 灵石实扣`,
        ).toBeLessThan(1e-9);
        upgraded += 1;
      } else {
        expect(inventory.artifacts[0]!.level, `${def.name} 被拒后等级动了`).toBe(level);
        expect(resources.wudao, `${def.name} 被拒后悟道点动了`).toBe(wudaoBefore);
        expect(toNum(resources.spiritStone), `${def.name} 被拒后灵石动了`).toBe(stoneBefore);
        refused += 1;
      }
    }
    expect(upgraded, "反空转：真的炼成过").toBeGreaterThan(3);
    expect(refused, "反空转：真的被拒过").toBeGreaterThan(10);
  });

  it("卷首总账的可炼/欠料/满重，是同一批 artifactUpCost 事实的归并", () => {
    const inventory = useInventoryStore();
    const resources = useResourcesStore();
    inventory.artifacts = ARTIFACTS.map((a) => ({ defId: a.id, level: 0 }));
    // 只给一件的料：其余全部欠料
    resources.wudao = 0;
    resources.spiritStone = gn(0);
    const facts = inventory.artifacts.map((a) => {
      const cost = artifactUpCost(a.defId);
      return {
        equipped: false,
        hasUpgrade: cost !== null,
        affordable: !!cost && resources.wudao >= cost.wudao && resources.hasStone(cost.stone),
      };
    });
    const summary = artifactDeskSummary(facts, 2);
    expect(summary.total).toBe(ARTIFACTS.length);
    expect(summary.ready).toBe(0);
    expect(summary.short).toBe(ARTIFACTS.length);
    expect(summary.maxed).toBe(0);
    expect(summary.ready + summary.short + summary.maxed).toBe(summary.total);
    // 把一件炼到顶：它从「欠料」移到「满重」
    const first = inventory.artifacts[0]!;
    inventory.artifacts = inventory.artifacts.map((a) =>
      a.defId === first.defId ? { ...a, level: ARTIFACT_MAX_LEVEL } : a,
    );
    const maxedSummary = artifactDeskSummary(
      inventory.artifacts.map((a) => {
        const cost = artifactUpCost(a.defId);
        return {
          equipped: false,
          hasUpgrade: cost !== null,
          affordable: !!cost && resources.wudao >= cost.wudao,
        };
      }),
      2,
    );
    expect(maxedSummary.maxed).toBe(1);
    expect(maxedSummary.short).toBe(ARTIFACTS.length - 1);
  });
});

describe("法宝祭炼 · 审计模型里的「练满一件」必须是品质表里的一个真实全价", () => {
  it("m3..m20：economySim 报出的每件全价不得越过神品（rank8）全价；m3..m8 恰为 rank=major", () => {
    setActivePinia(createPinia());
    const totals = fullPriceByRank();
    const maxRank = Math.max(...totals.keys());
    const maxTotal = totals.get(maxRank)!;
    // 审计模型自己的口径：wudaoSinkEra = GONGFA_UPS_PER_ERA×gongfaUpCost(2,3+m) + 法宝项 + 8。
    // 两项内部常数不手抄：用 m0 / m1 两个「法宝还没开」的境界解出来（artifactUps=0）。
    const sinkEra = (major: number): number => {
      const era = auditEra(major);
      const flow = era.flows.find((f) => f.resource === "wudao")!;
      const amortize = Math.max(era.eraHours, 2);
      return flow.sinkPerHour * amortize;
    };
    // m0/m1 的 eraHours 都短于摊销下限 2h，否则下面的反解不成立
    expect(auditEra(0).eraHours).toBeLessThan(2);
    expect(auditEra(1).eraHours).toBeLessThan(2);
    const g3 = gongfaUpCost(2, 3);
    const g4 = gongfaUpCost(2, 4);
    const gongfaUps = (sinkEra(1) - sinkEra(0)) / (g4 - g3);
    const fixedPart = sinkEra(0) - gongfaUps * g3;
    expect(gongfaUps, "审计模型的功法进修笔数反解失败 —— 口径变了，先核源").toBeCloseTo(6, 9);
    expect(fixedPart, "审计模型的固定尾项反解失败 —— 口径变了，先核源").toBeCloseTo(8, 9);

    const artifactPart = (major: number): number =>
      sinkEra(major) - (gongfaUps * gongfaUpCost(2, 3 + major) + fixedPart);
    // 一期练满几件：解锁当境 1 件、之后 2 件（见 economySim 注释）
    const upsOf = (major: number): number =>
      major < ARTIFACT_SLOT_UNLOCK_MAJOR ? 0 : Math.min(2, major - ARTIFACT_SLOT_UNLOCK_MAJOR + 1);
    /** 一件的模型价必须是某个真实品质的全价（允许 1 件 / 2 件两档） */
    const realizable = (major: number): boolean => {
      const ups = upsOf(major);
      return [...totals.values()].some(
        (total) => Math.abs(artifactPart(major) - total * ups) < 1e-6,
      );
    };

    const bad: string[] = [];
    for (let major = ARTIFACT_SLOT_UNLOCK_MAJOR; major <= MAX_MAJOR; major += 1) {
      const ups = upsOf(major);
      const per = artifactPart(major) / ups;
      if (per > maxTotal + 1e-6) {
        bad.push(
          `m${major}: 每件 ${per.toFixed(0)} 悟道点 > 神品全价 ${maxTotal}（品质表只到 rank ${maxRank}）`,
        );
      }
      // m3..m8：rank=major 的那一档全价，逐位对（这一段本来就是对的，防以后漂）
      if (major <= maxRank && totals.has(major)) {
        expect(artifactPart(major), `m${major} 每件全价`).toBeCloseTo(totals.get(major)! * ups, 6);
      }
    }
    expect(bad, `审计模型把境界序号当品质序，越过了品质表：\n${bad.join("\n")}`).toEqual([]);

    // 全价本身也必须在值域内：m9 起若落在表外，上面已经点名；这里再钉一次可读出性
    for (let major = ARTIFACT_SLOT_UNLOCK_MAJOR; major <= MAX_MAJOR; major += 1) {
      expect(realizable(major), `m${major} 的模型价不是任何一个真实品质的全价`).toBe(true);
    }
  });
});

describe("装备共鸣 · 激活 = 件数达标；hook 词条严格等于激活套的并集（含反向卸下）", () => {
  /** 带套的模板（同槽只留第一件用） */
  const SET_TEMPLATES = EQUIPMENT_TEMPLATES.filter((t) => t.set);
  const ALL_SLOTS = [...new Set(SET_TEMPLATES.map((t) => t.slot))] as EquipSlot[];

  function instance(templateId: string, uid: string): EquipmentInstance {
    const template = equipmentTemplate(templateId)!;
    return {
      uid,
      templateId,
      quality: "mortal",
      tier: template.tier,
      level: 0,
      affixes: [],
      sealedAffixIds: [],
      reforgeCount: 0,
    };
  }

  const HOOK_MODS: Record<string, Record<string, number>> = {
    astral: { shieldOnStart: ASTRAL_SET_SHIELD },
    sunder: { armorPen: SUNDER_SET_ARMOR_PEN },
    thorns: { counterRate: THORNS_SET_COUNTER_RATE, counterDamage: THORNS_SET_COUNTER_DAMAGE },
    primordial: {
      shieldOnStart: PRIMORDIAL_SET_SHIELD,
      shieldPower: PRIMORDIAL_SET_SHIELD_POWER,
    },
  };

  it("随机 0..4 件不撞槽装配：激活套 ↔ 件数 ≥ required；hook mods = 激活套并集", () => {
    let activated = 0;
    for (let seed = 1; seed <= 80; seed += 1) {
      const rng = mulberry32(seed);
      const slots = [...ALL_SLOTS].sort(() => rng() - 0.5).slice(0, Math.floor(rng() * 5));
      const equipped = slots.map((slot, i) => {
        const pool = SET_TEMPLATES.filter((t) => t.slot === slot);
        return instance(pick(rng, pool).id, `u${i}`);
      });
      const counts = setCounts(equipped);
      const wantActive = EQUIP_SETS.filter((s) => (counts.get(s.id) ?? 0) >= s.required)
        .map((s) => s.id)
        .sort();
      const gotActive = activeSets(equipped)
        .map((s) => s.id)
        .sort();
      expect(gotActive, `seed=${seed} 激活套`).toEqual(wantActive);
      // 并进快照的 hook 词条 = 激活套 hook 的并集（同键相加）
      const wantMods: Record<string, number> = {};
      for (const def of EQUIP_SETS) {
        if (!wantActive.includes(def.id)) continue;
        for (const [key, value] of Object.entries(HOOK_MODS[def.hook] ?? {})) {
          wantMods[key] = (wantMods[key] ?? 0) + value;
        }
      }
      const gotMods = setHookMods(equipped) as Record<string, number | undefined>;
      for (const key of Object.keys(wantMods)) {
        expect(gotMods[key] ?? 0, `seed=${seed} hook 词条 ${key}`).toBeCloseTo(wantMods[key]!, 10);
      }
      for (const key of Object.keys(gotMods)) {
        if (gotMods[key] === undefined) continue;
        expect(wantMods[key], `seed=${seed} 多出了未激活套的 ${key}`).toBeDefined();
      }
      if (wantActive.length > 0) {
        activated += 1;
        // 反向：任卸一件，该套的激活状态必须重新按「卸后件数 ≥ required」算
        const victim = pick(rng, equipped);
        const set = equipmentTemplate(victim.templateId)!.set;
        const after = equipped.filter((it) => it.uid !== victim.uid);
        const countsAfter = setCounts(after);
        const stillActive =
          (countsAfter.get(set!) ?? 0) >= EQUIP_SETS.find((s) => s.id === set)!.required;
        expect(
          activeSets(after).some((s) => s.id === set),
          `seed=${seed} 卸下一件后 ${set} 的激活状态与件数不符`,
        ).toBe(stillActive);
      }
    }
    expect(activated, "反空转：真的凑成过套装").toBeGreaterThan(10);
  });
});
