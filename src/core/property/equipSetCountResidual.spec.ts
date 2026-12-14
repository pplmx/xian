/**
 * 装备共鸣 · 件数与激活判定同源（F54 属性化）
 *
 * ## 为什么把固定样例改写成属性
 *
 * 反例搜猎（`src/core/fuzz/equipSetAffixFuzz.spec.ts`）用「只戴一件玄铁重剑」与
 * 「同槽两件」两组手挑装配钉过件数。本文件把装配摊开：任意模板（含未知 id）、
 * 任意件数、同槽重复、同套多件混排。期望值按 `loadoutOf` 的公开语义
 * （同槽后装顶掉前者）从输入现算，不另抄一份算法。
 *
 * ## 旧实现为什么红
 *
 * 旧 `setCounts()` 从引擎 `resolveLoadout().sets` 投影，而库的 `sets` 只报
 * **已达 required** 的套（`packages/engine/src/equipment.ts` 的 `if (active.length > 0)`）。
 * 于是只戴 1 件两件套时详情页读成 0（`EquipmentDetailDialog.vue` 的 `?? 0`），
 * 与本屏 `resonanceGap` 的「还差 1 件」互相打脸。本属性的随机输入里只要出现
 * 「有件但未达 required」的套（生成器保证会走到），旧实现的件数表就缺这一键，
 * 与按槽位现算的模型当场不符。
 *
 * ## 口径
 *
 * `setCounts` 只回答件数：按槽位去重（同槽后装顶掉前者）、只数有 `set` 的模板；
 * 「哪些套真的激活」仍由 `activeSets` 走引擎判。两条性质一起核：件数与激活集合
 * 必须指向同一份装配。
 */
import { describe, expect, it } from "vite-plus/test";
import { EQUIPMENT_TEMPLATES, equipmentTemplate } from "@/data/equipment";
import { EQUIP_SETS } from "@/data/equipSets";
import { activeSets, setCounts } from "@/core/equipSet";
import { assertProperty, int, pick } from "@/test/propertyHarness";
import type { EquipmentInstance } from "@/types";

interface LoadoutCase {
  entries: { templateId: string }[];
}

const TEMPLATE_IDS = EQUIPMENT_TEMPLATES.map((t) => t.id);
const SET_TEMPLATE_IDS = EQUIPMENT_TEMPLATES.filter((t) => t.set).map((t) => t.id);

/** 按 `loadoutOf` 的语义重算件数：同槽后装顶掉前者，再按套计件 */
function modelCounts(entries: { templateId: string }[]): Map<string, number> {
  const bySlot = new Map<string, string>();
  for (const entry of entries) {
    const template = equipmentTemplate(entry.templateId);
    if (template) bySlot.set(template.slot, entry.templateId);
  }
  const counts = new Map<string, number>();
  for (const templateId of bySlot.values()) {
    const set = equipmentTemplate(templateId)?.set;
    if (!set) continue;
    counts.set(set, (counts.get(set) ?? 0) + 1);
  }
  return counts;
}

function toInstances(entries: { templateId: string }[]): EquipmentInstance[] {
  return entries.map((entry, i) => {
    const template = equipmentTemplate(entry.templateId);
    return {
      uid: `eq_${i}`,
      templateId: entry.templateId,
      quality: "mortal",
      tier: template?.tier ?? 1,
      level: 0,
      affixes: [],
    };
  });
}

describe("装备共鸣 · 件数与激活集合", () => {
  it("任意装配：件数按槽位现算，激活集合 = 件数达 required 的套（旧实现：未达 required 的套读成 0）", () => {
    let sawIncomplete = false;
    let sawActive = false;
    let sawSameSlot = false;
    let sawSingle = false;

    expect(() =>
      assertProperty<LoadoutCase>({
        name: "setCounts 按槽位计件",
        seed: 0x54c0_3a7,
        runs: 60,
        gen: (rng) => {
          const count = int(rng, 1, 7);
          const entries: { templateId: string }[] = [];
          for (let i = 0; i < count; i += 1) {
            const roll = rng();
            if (roll < 0.1) {
              entries.push({ templateId: "missing_template" });
            } else if (roll < 0.9) {
              // 偏向带套的模板：否则随机七件里可能一套都凑不全，判据空转
              entries.push({ templateId: pick(rng, SET_TEMPLATE_IDS) });
            } else {
              entries.push({ templateId: pick(rng, TEMPLATE_IDS) });
            }
          }
          return { entries };
        },
        check: ({ entries }) => {
          const model = modelCounts(entries);
          const equipped = toInstances(entries);

          const got = setCounts(equipped);
          for (const [setId, want] of model) {
            const actual = got.get(setId) ?? 0;
            if (actual !== want) {
              return (
                `套 ${setId} 的件数应为 ${want}，实际 ${actual} —— ` +
                `件数表与「按槽位现算」不同源（未达 required 的套会被读成 0）`
              );
            }
            if (actual < 1) return `套 ${setId} 有件却报 ${actual} 件`;
          }
          for (const setId of got.keys()) {
            if (!model.has(setId)) {
              return `件数表凭空多出套 ${setId} —— 该装配里没有它的件`;
            }
          }

          const activeIds = activeSets(equipped)
            .map((set) => set.id)
            .sort();
          const expectedActive = EQUIP_SETS.filter(
            (set) => (model.get(set.id) ?? 0) >= set.required,
          )
            .map((set) => set.id)
            .sort();
          if (JSON.stringify(activeIds) !== JSON.stringify(expectedActive)) {
            return (
              `激活集合与件数不符：件数表 ${JSON.stringify(Object.fromEntries(model))}，` +
              `应为 ${JSON.stringify(expectedActive)}，实际 ${JSON.stringify(activeIds)}`
            );
          }

          // 反空转标记：这三支分别对应「未达 required」「达 required」「同槽顶掉」
          for (const set of EQUIP_SETS) {
            const n = model.get(set.id) ?? 0;
            if (n > 0 && n < set.required) sawIncomplete = true;
            if (n >= set.required) sawActive = true;
            if (n === 1) sawSingle = true;
          }
          const slots = entries
            .map((entry) => equipmentTemplate(entry.templateId)?.slot)
            .filter((slot) => slot !== undefined);
          if (new Set(slots).size < slots.length) sawSameSlot = true;

          return null;
        },
        shrink: (c, stillFails) => {
          const out: LoadoutCase[] = [];
          for (let i = c.entries.length - 1; i >= 0; i -= 1) {
            const next = { ...c, entries: c.entries.filter((_, j) => j !== i) };
            if (stillFails(next)) out.push(next);
          }
          for (const next of [
            { ...c, entries: [{ templateId: "missing_template" }] },
            { ...c, entries: [{ templateId: c.entries[0]!.templateId }] },
          ]) {
            if (stillFails(next)) out.push(next);
          }
          return out;
        },
      }),
    ).not.toThrow();

    expect(sawIncomplete, "随机装配没有一次「有件但未达 required」—— 旧实现的红点没被走到").toBe(
      true,
    );
    expect(sawActive, "随机装配没有一次真的激活共鸣 —— 激活分支空转").toBe(true);
    expect(sawSingle, "随机装配没有一次「只戴一件共鸣件」—— 详情页 1/2 的场景空转").toBe(true);
    expect(sawSameSlot, "随机装配没有一次同槽重复 —— 同槽顶掉分支空转").toBe(true);
  });
});
