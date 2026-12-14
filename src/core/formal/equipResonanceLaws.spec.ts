/**
 * 形式化验证 · 装备共鸣的件数与激活集合（有限域全枚举）
 *
 * F54 修的是「件数只从引擎的已激活集合投影」——未达 required 的套被读成 0。
 * `src/core/property/equipSetCountResidual.spec.ts` 用固定种子随机样本覆盖；
 * 本文件把装配空间取成显式有限集：**全部单件 + 全部二元组合**逐格跑完。
 *
 *   RS-1  `setCounts` = 按槽位去重后的真实件数；`activeSets` = 件数达 required 的套
 *         （来源 `core/equipSet.ts:118-165`）。定义域：288 个模板的全单件 + 全部
 *         41,616 个二元无序组合。
 *   RS-2  `setHookMods` = 已激活套各自 hook 常数的逐键之和（同一键相加、不互相顶掉），
 *         且与 `activeSets` 同源（来源 `core/equipSet.ts:55-80`）。定义域：同上的
 *         单件 / 二元组合 + 每套 required 两侧的边界装配。
 *
 * 状态：RS-1 / RS-2 已证（本文件 2 条）。
 * 运行：`bun run test -- src/core/formal`。
 */
import { describe, expect, it } from "vite-plus/test";
import { EQUIPMENT_TEMPLATES, equipmentTemplate } from "@/data/equipment";
import type { EquipSetDef } from "@/data/equipSets";
import {
  ASTRAL_SET_SHIELD,
  EQUIP_SETS,
  PRIMORDIAL_SET_SHIELD,
  PRIMORDIAL_SET_SHIELD_POWER,
  SUNDER_SET_ARMOR_PEN,
  THORNS_SET_COUNTER_DAMAGE,
  THORNS_SET_COUNTER_RATE,
  activeSets,
  equipSetDef,
  setCounts,
  setHookMods,
} from "@/core/equipSet";
import type { EquipmentInstance, StatMods } from "@/types";

const TEMPLATES = EQUIPMENT_TEMPLATES;
const TEMPLATE_IDS = TEMPLATES.map((t) => t.id);

function instanceOf(templateId: string, index: number): EquipmentInstance {
  const template = equipmentTemplate(templateId);
  return {
    uid: `rs_${index}`,
    templateId,
    quality: "mortal",
    tier: template?.tier ?? 1,
    level: 0,
    affixes: [],
  };
}

/** 独立模型：同槽后装顶掉前者，再按套计件（与 `loadoutOf` 的公开语义一致） */
function modelCounts(equipped: readonly EquipmentInstance[]): Map<string, number> {
  const bySlot = new Map<string, EquipmentInstance>();
  for (const item of equipped) {
    const template = equipmentTemplate(item.templateId);
    if (template) bySlot.set(template.slot, item);
  }
  const counts = new Map<string, number>();
  for (const item of bySlot.values()) {
    const set = equipmentTemplate(item.templateId)?.set;
    if (!set) continue;
    counts.set(set, (counts.get(set) ?? 0) + 1);
  }
  return counts;
}

function expectedActiveIds(counts: Map<string, number>): string[] {
  return EQUIP_SETS.filter((set) => (counts.get(set.id) ?? 0) >= set.required)
    .map((set) => set.id)
    .sort();
}

function actualActiveIds(equipped: EquipmentInstance[]): string[] {
  return activeSets(equipped)
    .map((set) => set.id)
    .sort();
}

/** hook → 常数表（独立模型；与 `core/equipSet` 的 SET_HOOK_MODS 同值不同写法） */
const HOOK_MODS: Record<EquipSetDef["hook"], StatMods> = {
  ironwall: {},
  astral: { shieldOnStart: ASTRAL_SET_SHIELD },
  sunder: { armorPen: SUNDER_SET_ARMOR_PEN },
  thorns: { counterRate: THORNS_SET_COUNTER_RATE, counterDamage: THORNS_SET_COUNTER_DAMAGE },
  primordial: { shieldOnStart: PRIMORDIAL_SET_SHIELD, shieldPower: PRIMORDIAL_SET_SHIELD_POWER },
};

function expectedHookMods(active: readonly EquipSetDef[]): StatMods {
  const out: Record<string, number> = {};
  for (const set of active) {
    for (const [key, raw] of Object.entries(HOOK_MODS[set.hook])) {
      out[key] = (out[key] ?? 0) + (raw ?? 0);
    }
  }
  return out as StatMods;
}

/** 全套装配对：`i === j` 含同模板两件（同槽，后装顶掉前者） */
function forEachPair(visit: (a: string, b: string, index: number) => void): number {
  let count = 0;
  for (let i = 0; i < TEMPLATE_IDS.length; i += 1) {
    for (let j = i; j < TEMPLATE_IDS.length; j += 1) {
      visit(TEMPLATE_IDS[i]!, TEMPLATE_IDS[j]!, count);
      count += 1;
    }
  }
  return count;
}

describe("不变量 RS-1：件数与激活集合同源（F54）", () => {
  it("288 个单件 + 41,616 个二元组合：setCounts 按槽位现算，activeSets = 达 required 的套", () => {
    let checked = 0;
    let sawIncomplete = false;
    let sawActive = false;
    let sawSameSlot = false;

    // 数据前提：模板挂的 set 必须都有定义（否则件数有、激活永远没有）
    for (const template of TEMPLATES) {
      if (!template.set) continue;
      expect(
        equipSetDef(template.set),
        `模板 ${template.id} 的套 ${template.set} 无定义`,
      ).toBeDefined();
    }

    for (let i = 0; i < TEMPLATE_IDS.length; i += 1) {
      const equipped = [instanceOf(TEMPLATE_IDS[i]!, 0)];
      const model = modelCounts(equipped);
      const counts = setCounts(equipped);
      expect(counts, `单件 ${TEMPLATE_IDS[i]} 的件数表与模型不符`).toEqual(model);
      expect(actualActiveIds(equipped), `单件 ${TEMPLATE_IDS[i]} 的激活集合与件数不符`).toEqual(
        expectedActiveIds(model),
      );
      for (const [setId, count] of model) {
        if (count < (equipSetDef(setId)?.required ?? Number.POSITIVE_INFINITY))
          sawIncomplete = true;
      }
      checked += 1;
    }

    checked += forEachPair((a, b, index) => {
      const equipped = [instanceOf(a, index * 2), instanceOf(b, index * 2 + 1)];
      const model = modelCounts(equipped);
      const counts = setCounts(equipped);
      expect(counts, `${a} + ${b} 的件数表与按槽位现算的模型不符（F54）`).toEqual(model);
      for (const [setId, count] of counts) {
        expect(count, `套 ${setId} 报出 0 件`).toBeGreaterThanOrEqual(1);
        if (count < (equipSetDef(setId)?.required ?? Number.POSITIVE_INFINITY))
          sawIncomplete = true;
      }
      const expected = expectedActiveIds(model);
      expect(actualActiveIds(equipped), `${a} + ${b} 的激活集合与件数不符`).toEqual(expected);
      if (expected.length > 0) sawActive = true;
      if (equipmentTemplate(a)?.slot === equipmentTemplate(b)?.slot) sawSameSlot = true;
    });

    expect(checked).toBe(
      TEMPLATE_IDS.length + (TEMPLATE_IDS.length * (TEMPLATE_IDS.length + 1)) / 2,
    );
    expect(checked).toBeGreaterThan(41000);
    expect(sawIncomplete, "定义域没有覆盖到「有件但未达 required」的一格").toBe(true);
    expect(sawActive, "定义域没有覆盖到「恰好激活」的一格").toBe(true);
    expect(sawSameSlot, "定义域没有覆盖到同槽两件的一格").toBe(true);
  });
});

describe("不变量 RS-2：共鸣 hook 的数值合并与激活集合同源", () => {
  it("单件 / 二元组合：setHookMods = 已激活套常数逐键之和；铁壁不贡献数值词条", () => {
    let checked = 0;
    let sawNoNumericHook = false;
    let sawOnlyOneActive = false;

    // hook 必须两两不同：两套共用一个 hook 时，第二套的机制与第一套重复
    const hooks = EQUIP_SETS.map((set) => set.hook);
    expect(new Set(hooks).size, "有共鸣套共用同一个 hook（第二套只剩名字）").toBe(hooks.length);

    for (let i = 0; i < TEMPLATE_IDS.length; i += 1) {
      const equipped = [instanceOf(TEMPLATE_IDS[i]!, 0)];
      const active = activeSets(equipped);
      expect(setHookMods(equipped), `单件 ${TEMPLATE_IDS[i]} 的 hook 数值与激活集合不符`).toEqual(
        expectedHookMods(active),
      );
      checked += 1;
    }

    checked += forEachPair((a, b, index) => {
      const equipped = [instanceOf(a, index * 2), instanceOf(b, index * 2 + 1)];
      const active = activeSets(equipped);
      const got = setHookMods(equipped);
      expect(got, `${a} + ${b} 的 hook 数值与激活集合不同源`).toEqual(expectedHookMods(active));
      if (active.length > 0 && active.every((set) => set.hook === "ironwall")) {
        expect(got).toEqual({});
        sawNoNumericHook = true;
      }
      // 现数据全部套都是「2 件、分布在 3 个槽」：两套同时激活需要 4 个不同槽位，
      // 而一件装备只能占一个槽 —— 单件 / 二元装配里最多一套生效（见 §6.13 B46）
      expect(
        active.length,
        `${a} + ${b} 同时激活了两套共鸣（需要 4 个不同槽位）`,
      ).toBeLessThanOrEqual(1);
      if (active.length === 1) sawOnlyOneActive = true;
    });

    // 每套 required 两侧：差一件不激活、恰好 required 件激活
    const bySet = new Map<string, Map<string, string>>();
    for (const template of TEMPLATES) {
      if (!template.set) continue;
      const slots = bySet.get(template.set) ?? new Map<string, string>();
      if (!slots.has(template.slot)) slots.set(template.slot, template.id);
      bySet.set(template.set, slots);
    }
    for (const def of EQUIP_SETS) {
      const slots = [...(bySet.get(def.id) ?? new Map<string, string>()).values()];
      expect(slots.length, `套 ${def.id} 的模板槽位少于 required`).toBeGreaterThanOrEqual(
        def.required,
      );
      const short = slots
        .slice(0, Math.max(0, def.required - 1))
        .map((templateId, i) => instanceOf(templateId, 9000 + i));
      expect(actualActiveIds(short), `套 ${def.id} 差一件时不应激活`).not.toContain(def.id);
      const exact = slots
        .slice(0, def.required)
        .map((templateId, i) => instanceOf(templateId, 9100 + i));
      expect(actualActiveIds(exact), `套 ${def.id} 恰好 required 件时应激活`).toContain(def.id);
      expect(setHookMods(exact), `套 ${def.id} 的 hook 数值与激活状态不同源`).toEqual(
        expectedHookMods(activeSets(exact)),
      );
      checked += 2;
    }

    // 四件装配：星斗 {头,身} + 混沌 {武器,头}，后装的头冠把星斗的头挤掉 ——
    // 混沌恰好两件生效、星斗只剩一件，setHookMods 只能报混沌的那一份
    const four = [
      instanceOf("h_xingchen", 9200),
      instanceOf("b_xingluo", 9201),
      instanceOf("w_kaifu", 9202),
      instanceOf("h_hundunguan", 9203),
    ];
    const fourActive = activeSets(four);
    expect(fourActive.map((set) => set.id)).toEqual(["s_hundunjia"]);
    expect(setHookMods(four)).toEqual({
      shieldOnStart: PRIMORDIAL_SET_SHIELD,
      shieldPower: PRIMORDIAL_SET_SHIELD_POWER,
    });
    expect(setHookMods(four).shieldOnStart).toBeLessThan(ASTRAL_SET_SHIELD + PRIMORDIAL_SET_SHIELD);
    checked += 1;

    expect(checked).toBe(
      TEMPLATE_IDS.length +
        (TEMPLATE_IDS.length * (TEMPLATE_IDS.length + 1)) / 2 +
        EQUIP_SETS.length * 2 +
        1,
    );
    expect(checked).toBeGreaterThan(41000);
    expect(sawNoNumericHook, "定义域没有覆盖到「纯机制、无数值词条」的激活套").toBe(true);
    expect(sawOnlyOneActive, "定义域没有覆盖到任何一套激活").toBe(true);
  });
});
