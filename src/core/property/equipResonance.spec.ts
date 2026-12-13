/**
 * 装备共鸣 —— 五套必须是五种机制，不是同一句文案换五个名字。
 *
 * ## 历史缺陷（commit daf13c61）
 *
 * 此前五套共鸣只挂两个 hook：
 *
 * ```text
 * 铁壁（2 阶） = 神铠（28 阶）  → 都是「致命伤首次保留 1 点气血」
 * 星斗（8 阶） = 仙甲（23 阶） = 混沌（31 阶） → 都是「开战 +5% 最大气血盾」
 * ```
 *
 * 玩家越到后期凑齐一套越难，拿到的却和早期一模一样，套名就只剩名字。
 * 修复后五套各挂独一份的 hook，且后段三套经 `setHookMods` 真的并进快照词条。
 *
 * 旧数据上「hook 唯一」当场红（3 个 astral + 2 个 ironwall），
 * 「每套产出不同的 mods」也红（凡 astral 的签名完全相同）。
 *
 * ## 另一处相邻缺陷（commit 115ecd3f）
 *
 * 288 个装备模板里 18 个没有 `fixedMods`，其中 14 个是 tier 1~4 的入门装（合理），
 * 另外 4 个是 tier 5 / 6 / 13：「越用力绷得越紧」「坚韧异常」「压得住心神」
 * 「腰背自生一股力」—— 描述许诺了特色，面板上只有基础属性。旧数据上本属性点名那四件。
 */
import { expect, describe, it } from "vite-plus/test";
import { EQUIP_SETS } from "@/data/equipSets";
import { EQUIPMENT_TEMPLATES } from "@/data/equipment";
import type { EquipmentInstance, EquipmentTemplate } from "@/types";
import { assertProperty } from "@/test/propertyHarness";
import { setHookMods } from "../equipSet";

/** 用同套模板拼出「够触发共鸣」的已装备件 —— 只选不同槽位，避免槽位互相顶掉 */
function equippedOfSet(setId: string, required: number): EquipmentInstance[] {
  const takenSlots = new Set<string>();
  const chosen: EquipmentTemplate[] = [];
  for (const tpl of EQUIPMENT_TEMPLATES) {
    if (tpl.set !== setId) continue;
    if (takenSlots.has(tpl.slot)) continue;
    takenSlots.add(tpl.slot);
    chosen.push(tpl);
    if (chosen.length >= required) break;
  }
  if (chosen.length < required) return [];
  return chosen.map((tpl, i) => ({
    uid: `set_${setId}_${i}`,
    templateId: tpl.id,
    quality: "mortal",
    tier: tpl.tier,
    level: 0,
    affixes: [],
  }));
}

/** mods 的稳定签名 —— 键排序后逐项列出，用来比「是不是同一种机制」 */
function signature(mods: Record<string, number | undefined>): string {
  return Object.keys(mods)
    .sort()
    .map((k) => `${k}=${mods[k]}`)
    .join(",");
}

describe("装备共鸣 · 每一套都得是自己的机制", () => {
  it("不同共鸣组不许共用同一个机制钩子（旧数据：astral ×3、ironwall ×2）", () => {
    expect(() =>
      assertProperty<{ sets: typeof EQUIP_SETS }>({
        name: "不同共鸣组不共用机制钩子",
        runs: 20,
        gen: () => ({ sets: EQUIP_SETS }),
        check: ({ sets }) => {
          if (sets.length < 5) return `只量到 ${sets.length} 套共鸣 —— 判据空转`;
          const offenders: string[] = [];
          for (let i = 0; i < sets.length; i += 1) {
            for (let j = i + 1; j < sets.length; j += 1) {
              const a = sets[i]!;
              const b = sets[j]!;
              if (a.hook === b.hook) {
                offenders.push(`${a.name} 与 ${b.name} 共用 hook「${a.hook}」`);
              }
            }
          }
          if (offenders.length > 0) {
            return "两套共鸣挂同一个机制 —— 后凑齐的那套只剩名字：" + offenders.join("、");
          }
          if (new Set(sets.map((s) => s.hook)).size !== sets.length) {
            return "hook 去重后数量与共鸣组数不一致";
          }
          return null;
        },
      }),
    ).not.toThrow();
  });

  it("每套经 setHookMods 产出互不相同的词条（铁壁是保命钩子，可为空）", () => {
    expect(() =>
      assertProperty<{ sets: typeof EQUIP_SETS }>({
        name: "每套共鸣产出互不相同的词条",
        runs: 20,
        gen: () => ({ sets: EQUIP_SETS }),
        check: ({ sets }) => {
          const rows = sets.map((set) => {
            const equipped = equippedOfSet(set.id, set.required);
            const mods = equipped.length ? (setHookMods(equipped) as Record<string, number>) : {};
            return { set, equipped: equipped.length, mods, sig: signature(mods) };
          });

          const broken = rows.filter((r) => !r.equipped);
          if (broken.length > 0) {
            return (
              "有些共鸣组拼不出两件 —— 判据会空转：" + broken.map((r) => r.set.name).join("、")
            );
          }

          const ironwall = rows.find((r) => r.set.hook === "ironwall");
          if (ironwall && ironwall.sig !== "") {
            return `铁壁共鸣走的是保命钩子，不该并进 mods，却得到 ${ironwall.sig}`;
          }

          const active = rows.filter((r) => r.set.hook !== "ironwall");
          if (active.length < 4) return `可产出 mods 的共鸣组只有 ${active.length} 套 —— 判据空转`;
          for (const row of active) {
            if (!row.sig) {
              return `${row.set.name}（hook=${row.set.hook}）没有产出任何词条 —— 机制没接上`;
            }
          }
          if (new Set(active.map((r) => r.sig)).size !== active.length) {
            return (
              "两套共鸣产出完全相同的词条 —— 玩家凑齐了另一套却拿到同一个效果：" +
              rows.map((r) => `${r.set.name}=[${r.sig}]`).join(" · ")
            );
          }
          return null;
        },
      }),
    ).not.toThrow();
  });
});

describe("装备模板 · 高阶不许只有基础属性", () => {
  it("tier ≥ 5 的模板都有至少一条固有词条（旧数据：四件高阶装裸奔）", () => {
    expect(() =>
      assertProperty<{ templates: typeof EQUIPMENT_TEMPLATES }>({
        name: "高阶装备模板必须有固有词条",
        runs: 20,
        gen: () => ({ templates: EQUIPMENT_TEMPLATES }),
        check: ({ templates }) => {
          const HIGH_TIER = 5;
          const high = templates.filter((t) => t.tier >= HIGH_TIER);
          if (high.length <= 100) return `高阶模板只有 ${high.length} 件 —— 判据在空转`;
          const bare = high
            .filter((t) => Object.keys(t.fixedMods ?? {}).length === 0)
            .map((t) => `${t.name}（${t.slot} t${t.tier}）：${t.desc}`);
          if (bare.length > 0) {
            return (
              `tier ≥ ${HIGH_TIER} 的装备只有基础属性，描述里的特色没有兑现：` + bare.join("、")
            );
          }
          return null;
        },
      }),
    ).not.toThrow();
  });
});
