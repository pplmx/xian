/**
 * 装备共鸣 · 玩家读到的那句机制文案 ↔ 真正并进战斗的词条（F77 属性化）
 *
 * ## 历史缺陷（commit 80c71bdd，第三十七批搜出）
 *
 * ```text
 * data/equipSets.ts  混沌共鸣 effectDesc =「开战即回一口本源灵气,不必从枯处起手」
 *                    注释还写着「开战即回本境灵气上限的一截……比一层护盾更值」
 * core/equipSet.ts   primordial = { shieldOnStart: 0.10, shieldPower: 0.15 }
 * core/combat.ts     只读作开战护盾与持盾增伤；战斗里没有灵气这条资源
 * ```
 *
 * 玩家照着「回灵气」配装，拿到的是盾与持盾增伤 —— 这句承诺在战斗里兑现不了，
 * 而任何既有判据都不会因为「文案说灵气」而红。修复把文案改成「开战即凝一层本源盾,
 * 护体未破时攻势更盛」，并注明两条数值通道。
 *
 * ## 旧实现红点
 *
 * - 第一组「五套共鸣只说自己结算的机制」：旧 `effectDesc` 含「灵气」（战斗里没有
 *   这条资源），且混沌的文案不含「盾」—— 两处都当场点名；
 * - 第二组「混沌的随机装配」：旧文案说灵气、结算给盾，文本断言红；结算部分的
 *   `shieldOnStart / shieldPower` 与开战护盾战报在旧实现里本来就是对的（守卫面）。
 *
 * ## 输入空间
 *
 * - 遍历顺序：五套共鸣的随机起点（每轮都全查，起点只决定谁先被点名）；
 * - 混沌装配：混沌套模板按**槽位**随机抽 2..全部件（槽位不重复，否则同槽顶掉），
 *   件数不足 2 时不算激活；每轮再随机一条战斗种子；
 * - 战斗：随机种子下打一回合，开战护盾那一行必须真的落在战报里。
 *
 * 固定种子由 `assertProperty` 从属性名派生，失败信息带种子与最小反例。
 */
import { describe, expect, it } from "vite-plus/test";
import { EQUIPMENT_TEMPLATES, equipmentTemplate } from "@/data/equipment";
import { EQUIP_SETS, type EquipSetDef } from "@/data/equipSets";
import {
  ASTRAL_SET_SHIELD,
  PRIMORDIAL_SET_SHIELD,
  PRIMORDIAL_SET_SHIELD_POWER,
  SUNDER_SET_ARMOR_PEN,
  THORNS_SET_COUNTER_DAMAGE,
  THORNS_SET_COUNTER_RATE,
  setCounts,
  setHookMods,
} from "@/core/equipSet";
import { resolveCombat } from "@/core/combat";
import { mulberry32, RandomService } from "@/utils/random";
import { gn } from "@/utils/gnum";
import { assertProperty, int } from "@/test/propertyHarness";
import type { CombatantSnap, EquipmentInstance } from "@/types";

/** 某套共鸣的首批「不同槽位」件 —— 只用来把这一套真的装配起来 */
function piecesOfSet(setId: string, count: number): EquipmentInstance[] {
  const used = new Set<string>();
  const items: EquipmentInstance[] = [];
  for (const tpl of EQUIPMENT_TEMPLATES) {
    if (tpl.set !== setId) continue;
    if (used.has(tpl.slot)) continue;
    used.add(tpl.slot);
    items.push({
      uid: `${setId}_${items.length}`,
      templateId: tpl.id,
      quality: "mortal",
      tier: tpl.tier,
      level: 0,
      affixes: [],
    });
    if (items.length >= count) break;
  }
  return items;
}

/** 每套共鸣「文案必须说到的机制词」与「结算真正给出的词条」 */
interface Channel {
  words: readonly string[];
  keys: Readonly<Record<string, number>>;
}

const CHANNEL: Record<EquipSetDef["hook"], Channel> = {
  // 铁壁是保命钩子，不走 mods（见 core/equipSet 的 SET_HOOK_MODS）
  ironwall: { words: ["气血"], keys: {} },
  astral: { words: ["护体"], keys: { shieldOnStart: ASTRAL_SET_SHIELD } },
  sunder: { words: ["护甲"], keys: { armorPen: SUNDER_SET_ARMOR_PEN } },
  thorns: {
    words: ["反震"],
    keys: { counterRate: THORNS_SET_COUNTER_RATE, counterDamage: THORNS_SET_COUNTER_DAMAGE },
  },
  primordial: {
    words: ["盾"],
    keys: { shieldOnStart: PRIMORDIAL_SET_SHIELD, shieldPower: PRIMORDIAL_SET_SHIELD_POWER },
  },
};

/**
 * 共鸣机制兑现不了的资源 —— 战斗里根本没有灵气 / 修为 / 灵石 / 寿元 / 修炼速度 /
 * 掉落这几件事，文案写它们就是一句玩家照着配装会落空的承诺。
 * 「气血」「护盾」等战斗内资源不在此列。
 */
const UNAVAILABLE_IN_COMBAT = ["灵气", "修为", "灵石", "寿元", "修炼速度", "掉落"] as const;

function checkOneSet(set: EquipSetDef): string | null {
  const channel = CHANNEL[set.hook];
  const promised = UNAVAILABLE_IN_COMBAT.filter((word) => set.effectDesc.includes(word));
  if (promised.length > 0) {
    return (
      `${set.name}(${set.id}) 的文案承诺了「${promised.join("、")}」，` +
      `而它只走 ${set.hook} 那条战斗通道（战斗里没有这些资源）`
    );
  }
  const missing = channel.words.filter((word) => !set.effectDesc.includes(word));
  if (missing.length > 0) {
    return (
      `${set.name}(${set.id}) 的文案没有说清它给的机制：` +
      `「${set.effectDesc}」里找不到「${missing.join("、")}」`
    );
  }
  const items = piecesOfSet(set.id, set.required);
  if (items.length < set.required) {
    return `${set.name} 拼不出 ${set.required} 件不同槽位的模板 —— 判据会空转`;
  }
  if ((setCounts(items).get(set.id) ?? 0) < set.required) {
    return `${set.name} 的 ${set.required} 件没有落在不同槽位上 —— 夹具拼错了`;
  }
  const mods = setHookMods(items) as Record<string, number>;
  for (const [key, expected] of Object.entries(channel.keys)) {
    const actual = mods[key];
    if (actual === undefined || Math.abs(actual - expected) > 1e-12) {
      return (
        `${set.name} 文案说的机制与结算不同源：` +
        `${key} 应为 ${expected}，实际 ${actual === undefined ? "缺失" : actual}`
      );
    }
  }
  const extra = Object.keys(mods).filter((key) => channel.keys[key] === undefined);
  if (extra.length > 0) {
    return `${set.name} 的结算多出了文案没说的通道：${extra.join("、")}`;
  }
  return null;
}

describe("装备共鸣 · 文案只说真正结算的机制（F77）", () => {
  it("五套共鸣逐套对账：文案不许承诺战斗里没有的资源，机制词与 hook 词条一致", () => {
    expect(() =>
      assertProperty<{ offset: number }>({
        name: "共鸣文案只承诺真正结算的机制",
        runs: 20,
        gen: (rng) => ({ offset: int(rng, 0, EQUIP_SETS.length - 1) }),
        check: ({ offset }) => {
          if (EQUIP_SETS.length < 5) return `只量到 ${EQUIP_SETS.length} 套共鸣 —— 判据空转`;
          for (let i = 0; i < EQUIP_SETS.length; i += 1) {
            const set = EQUIP_SETS[(offset + i) % EQUIP_SETS.length]!;
            const reason = checkOneSet(set);
            if (reason) return reason;
          }
          return null;
        },
        // 旧实现上任意起点都会失败；收缩只把起点挪到 0
        shrink: (input, stillFails) => {
          const out: { offset: number }[] = [];
          for (let offset = 0; offset < input.offset; offset += 1) {
            if (stillFails({ offset })) out.push({ offset });
          }
          return out;
        },
      }),
    ).not.toThrow();
  });
});

/** 混沌套的模板 —— 按槽位分组，保证随机抽到的件不会互相顶掉 */
const PRIMORDIAL_BY_SLOT: string[][] = (() => {
  const groups = new Map<string, string[]>();
  for (const tpl of EQUIPMENT_TEMPLATES) {
    if (tpl.set !== "s_hundunjia") continue;
    const group = groups.get(tpl.slot) ?? [];
    group.push(tpl.id);
    groups.set(tpl.slot, group);
  }
  return [...groups.values()];
})();

function fighter(
  name: string,
  isPlayer: boolean,
  mods: Record<string, number>,
  o: { attack?: number; defense?: number; maxHp?: number; speed?: number } = {},
): CombatantSnap {
  return {
    name,
    icon: "x",
    isPlayer,
    speed: o.speed ?? 10,
    attack: gn(o.attack ?? 1000),
    defense: gn(o.defense ?? 0),
    maxHp: gn(o.maxHp ?? 100_000),
    mods,
    skills: [],
  };
}

describe("混沌共鸣 · 随机装配下「本源盾」真的在战斗里（F77）", () => {
  it("任意 2..N 件混沌装配：文案说盾、结算给盾、开战战报里有那一行", () => {
    expect(() =>
      assertProperty<{ templateIds: string[]; battleSeed: number }>({
        name: "混沌共鸣随机装配的盾与文案同源",
        runs: 16,
        gen: (rng) => {
          const slots = [...PRIMORDIAL_BY_SLOT];
          // Fisher–Yates：保证随机的是槽位顺序，且同一固定种子每次一样
          for (let i = slots.length - 1; i > 0; i -= 1) {
            const j = int(rng, 0, i);
            const tmp = slots[i]!;
            slots[i] = slots[j]!;
            slots[j] = tmp;
          }
          const count = int(rng, 2, slots.length);
          const templateIds = slots.slice(0, count).map((group) => group[0]!);
          return { templateIds, battleSeed: int(rng, 1, 2_000_000_000) };
        },
        check: ({ templateIds, battleSeed }) => {
          const set = EQUIP_SETS.find((s) => s.hook === "primordial")!;
          if (!set.effectDesc.includes("盾")) {
            return `混沌共鸣的结算是一层本源盾，文案里却没有「盾」：「${set.effectDesc}」`;
          }
          if (set.effectDesc.includes("灵气")) {
            return "混沌共鸣的文案又写回了灵气 —— 战斗里没有这条资源，玩家会照着配装落空";
          }
          const items: EquipmentInstance[] = templateIds.map((id, i) => {
            const tpl = equipmentTemplate(id);
            if (!tpl) throw new Error(`模板 ${id} 不存在`);
            return {
              uid: `primordial_${i}`,
              templateId: id,
              quality: "mortal",
              tier: tpl.tier,
              level: 0,
              affixes: [],
            };
          });
          if ((setCounts(items).get(set.id) ?? 0) !== templateIds.length) {
            return "随机装配的同槽件互相顶掉了 —— 夹具没有造出应有的件数";
          }
          if (items.length < set.required) {
            return `只抽到 ${items.length} 件混沌件，不足以激活 —— 判据会空转`;
          }
          const mods = setHookMods(items) as Record<string, number>;
          if (Math.abs((mods.shieldOnStart ?? 0) - PRIMORDIAL_SET_SHIELD) > 1e-12) {
            return `混沌装配没并进 shieldOnStart：实际 ${mods.shieldOnStart ?? "缺失"}`;
          }
          if (Math.abs((mods.shieldPower ?? 0) - PRIMORDIAL_SET_SHIELD_POWER) > 1e-12) {
            return `混沌装配没并进 shieldPower：实际 ${mods.shieldPower ?? "缺失"}`;
          }
          const player = fighter("试验者", true, { ...mods }, { attack: 1000, speed: 100 });
          const enemy = fighter(
            "木桩",
            false,
            {},
            { attack: 1, defense: 900, maxHp: 1e9, speed: 1 },
          );
          const result = resolveCombat(player, enemy, new RandomService(mulberry32(battleSeed)), {
            maxRounds: 1,
          });
          const shieldLine = result.log.some(
            (line) => line.t === "shield" && line.text.includes("灵光护体"),
          );
          if (!shieldLine) return "开战护盾没有落成战报里的一行 —— 盾的结算没接上";
          return null;
        },
        shrink: (input, stillFails) => {
          const out: { templateIds: string[]; battleSeed: number }[] = [];
          for (let i = input.templateIds.length - 1; i >= 0; i -= 1) {
            if (input.templateIds.length <= 2) break;
            const templateIds = input.templateIds.filter((_, j) => j !== i);
            const candidate = { templateIds, battleSeed: input.battleSeed };
            if (stillFails(candidate)) out.push(candidate);
          }
          const zeroSeed = { templateIds: input.templateIds, battleSeed: 0 };
          if (input.battleSeed !== 0 && stillFails(zeroSeed)) out.push(zeroSeed);
          return out;
        },
      }),
    ).not.toThrow();
  });
});
