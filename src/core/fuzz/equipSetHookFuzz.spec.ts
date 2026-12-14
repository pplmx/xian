/**
 * 装备共鸣 · 文案承诺 × 真实结算 × 随机装配（F77 回归）
 *
 * ## 与既有判据的分工
 *
 * 共鸣这条线已有的判据很密:
 *
 * ```text
 * equipSet.spec            正向定义：每件带 set 的装备指向真套、每套件数够、hook 不共享
 * equipSetReachability     反向可达：每套凑得齐
 * formal/equipResonanceLaws 全枚举 288 单件 + 41,616 二元组合 + 四件装配的 hook mods
 * fuzz/equipSetAffixFuzz   激活集合 / 件数 / 词条转移的随机对账
 * fuzz/artifactForgeResonanceFuzz 法宝共鸣与套装 hook 的叠加
 * ```
 *
 * 它们都从「实现在算什么」这一侧出发。**没有一条问过：玩家在装备详情里读到的那句
 * `effectDesc`，与这一套真正并进战斗的东西是不是同一件事。** 于是混沌共鸣留下了
 * 一处玩家可见的自相矛盾:
 *
 * ```text
 * data/equipSets   混沌共鸣 effectDesc =「开战即回一口本源灵气,不必从枯处起手」
 *                  注释还写着「改挂 primordial：开战即回本境灵气上限的一截……
 *                  比一层护盾更值」
 * core/equipSet    primordial = { shieldOnStart: 0.10, shieldPower: 0.15 }
 * core/combat      只把它读成开战护盾 + 持盾增伤；战斗里**没有灵气这条资源**
 * ```
 *
 * 最小复现：穿 `w_kaifu` + `h_hundunguan`（混沌套任意两件）→ 快照里是
 * `shieldOnStart:0.1 / shieldPower:0.15`，战报首行「灵光护体,凝起一层护盾」，
 * 灵气一分没动。F77 修复后文案改读「本源盾/有盾增伤」，本文件第一条判据守住
 * 「共鸣文案不许承诺战斗里兑现不了的资源」。
 *
 * ## 输入空间
 *
 * - 装配：5 套 × 各自 required 件数的随机组合（含跨套、同槽顶替），
 *   以及 288 件模板里的随机合法件；
 * - 结算：随机装配 → `buildPlayerSnap()` 的 mods 与面板 `finalStats.mods` 的差；
 * - 战斗：每个 hook 一条专门的最小战斗（铁壁 / 星斗 / 仙甲 / 神铠 / 混沌）；
 * - 词条：随机 `planTransfer` 前后，件数/激活集合不变；
 * - 边界：一键换装按单件战力换件，可能拆散已激活共鸣（B76）。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { mulberry32 } from "@/utils/random";
import { gn, toNum } from "@/utils/gnum";
import { useInventoryStore } from "@/stores/inventory";
import { usePlayerStore } from "@/stores/player";
import { buildPlayerSnap } from "@/core/playerSnap";
import { resolveCombat } from "@/core/combat";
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
import { AFFIXES } from "@/data/affixes";
import { QUALITIES } from "@/data/qualities";
import { planTransfer } from "@/core/affixTransfer";
import { equipAllBest, equipSetCombo } from "@/core/equipBest";
import { RandomService } from "@/utils/random";
import type { CombatantSnap, EquipmentInstance, EquipSlot, StatMods } from "@/types";

type Rng = () => number;
const pick = <T>(rng: Rng, arr: readonly T[]): T => arr[Math.floor(rng() * arr.length)]!;

/** 一件合法装备：模板 + 品质 + 只落在部位/品质门槛内的词条 */
function randItem(rng: Rng, uid: string, templateId?: string): EquipmentInstance {
  const template = templateId ? equipmentTemplate(templateId)! : pick(rng, EQUIPMENT_TEMPLATES);
  const quality = pick(rng, QUALITIES);
  const affixPool = AFFIXES.filter(
    (a) =>
      (a.slots === undefined || a.slots.includes(template.slot)) &&
      (a.minRank === undefined || quality.rank >= a.minRank),
  );
  const [lo, hi] = quality.affixes;
  const want = lo + Math.floor(rng() * (hi - lo + 1));
  return {
    uid,
    templateId: template.id,
    quality: quality.id,
    tier: template.tier,
    level: 0,
    affixes: [...affixPool]
      .sort(() => rng() - 0.5)
      .slice(0, Math.min(want, affixPool.length))
      .map((a) => ({ id: a.id, roll: Math.round(rng() * 1000) / 1000 })),
  };
}

/** 按模板列表铺一套「同槽只留后装」的装配表（与 store.equip 同语义） */
function wear(uidToTemplate: readonly [string, string][]): EquipmentInstance[] {
  const inv = useInventoryStore();
  const items = uidToTemplate.map(([uid, templateId]) => randItem(mulberry32(1), uid, templateId));
  inv.items = items;
  const equipped: Partial<Record<EquipSlot, string>> = {};
  for (const it of items) equipped[equipmentTemplate(it.templateId)!.slot] = it.uid;
  inv.equipped = equipped;
  return items;
}

/** 五套的 hook 常数表 —— 与 core/equipSet 的 SET_HOOK_MODS 逐键对应 */
const HOOK_MODS: Record<string, StatMods> = {
  astral: { shieldOnStart: ASTRAL_SET_SHIELD },
  sunder: { armorPen: SUNDER_SET_ARMOR_PEN },
  thorns: { counterRate: THORNS_SET_COUNTER_RATE, counterDamage: THORNS_SET_COUNTER_DAMAGE },
  primordial: {
    shieldOnStart: PRIMORDIAL_SET_SHIELD,
    shieldPower: PRIMORDIAL_SET_SHIELD_POWER,
  },
};

describe("装备共鸣 · 文案承诺与真实结算同源（F77）", () => {
  beforeEach(resetPinia);
  /*
   * 共鸣的结算通道只有 combat 侧那几个词条键（护盾/破甲/反击/保命）。
   * 文案里一旦出现**战斗里根本不存在的资源**，玩家照着字面配装就会落空，
   * 而这是纯文案问题：没有一条判据会因为「文案说灵气」而红。
   *
   * 只列「共鸣机制不可能兑现」的资源；「气血」「护盾」等战斗内资源不在此列。
   */
  const UNAVAILABLE_IN_COMBAT = ["灵气", "修为", "灵石", "寿元", "修炼速度", "掉落"] as const;

  it("每套共鸣的 effectDesc 不承诺战斗里兑现不了的资源", () => {
    const bad: string[] = [];
    for (const set of EQUIP_SETS) {
      const words = UNAVAILABLE_IN_COMBAT.filter((w) => set.effectDesc.includes(w));
      if (words.length > 0) {
        bad.push(`${set.name}(${set.id}) 的文案说「${words.join("、")}」，而它只走 ${set.hook}`);
      }
    }
    expect(bad, "共鸣文案承诺了战斗里没有的资源 —— 玩家按字面配装会落空").toEqual([]);
  });

  it("primordial 的数值只以盾与增伤两条通道结算（文案改了也别改出第三条）", () => {
    const set = EQUIP_SETS.find((s) => s.hook === "primordial")!;
    expect(set, "primordial 套不见了 —— 本条空转").toBeDefined();
    expect(set.effectDesc, "改文案时把「本源盾」这层意思丢掉，玩家就不知道它给什么").toContain(
      "盾",
    );
    expect(set.effectDesc).not.toContain("灵气");
    const mods = setHookMods(
      wear([
        ["p0", "w_kaifu"],
        ["p1", "h_hundunguan"],
      ]),
    );
    expect(mods.shieldOnStart, "混沌套实际并进快照的仍是盾，文案必须说盾").toBeCloseTo(
      PRIMORDIAL_SET_SHIELD,
      12,
    );
  });
});

describe("装备共鸣 · 随机装配的快照同源", () => {
  beforeEach(resetPinia);

  it("快照里的共鸣词条 = setHookMods；面板(finalStats)没有这层，差量就是它", () => {
    const rng = mulberry32(0xf17f00d);
    let checked = 0;
    let activated = 0;
    for (let trial = 0; trial < 160; trial += 1) {
      const allSlots = [...new Set(EQUIPMENT_TEMPLATES.map((t) => t.slot))];
      const used = new Set<EquipSlot>();
      const chosen: [string, string][] = [];
      // 一半先塞一套；其余随机补件 —— 保证「激活 / 未激活」两种局面都被扫到
      if (rng() < 0.6) {
        const set = pick(rng, EQUIP_SETS);
        const pieces = EQUIPMENT_TEMPLATES.filter((t) => t.set === set.id).sort(() => rng() - 0.5);
        for (const t of pieces) {
          if (chosen.length >= set.required) break;
          if (used.has(t.slot)) continue;
          used.add(t.slot);
          chosen.push([`uid_${chosen.length}`, t.id]);
        }
      }
      for (const slot of [...allSlots].sort(() => rng() - 0.5)) {
        if (chosen.length >= 1 + Math.floor(rng() * 8)) break;
        if (used.has(slot)) continue;
        const pool = EQUIPMENT_TEMPLATES.filter((t) => t.slot === slot)!;
        used.add(slot);
        chosen.push([`uid_${chosen.length + 100}`, pick(rng, pool).id]);
      }
      const items = wear(chosen);
      const equipped = items;
      const player = usePlayerStore();
      const snap = buildPlayerSnap();
      const expected = setHookMods(equipped) as Record<string, number>;
      for (const [key, value] of Object.entries(expected)) {
        const delta =
          ((snap.mods as Record<string, number>)[key] ?? 0) -
          ((player.finalStats.mods as Record<string, number>)[key] ?? 0);
        expect(
          Math.abs(delta - value),
          `第 ${trial} 组:${key} 在快照里应是面板 + ${value}，实际差 ${delta}`,
        ).toBeLessThanOrEqual(Math.max(1e-12, Math.abs(value) * 1e-12));
      }
      // 未激活的套不许漏进快照
      const activeHooks = new Set(activeSets(equipped).map((s) => s.hook));
      for (const [hook, mods] of Object.entries(HOOK_MODS)) {
        if (activeHooks.has(hook as never)) continue;
        for (const key of Object.keys(mods)) {
          if (key in expected) continue;
          const delta =
            ((snap.mods as Record<string, number>)[key] ?? 0) -
            ((player.finalStats.mods as Record<string, number>)[key] ?? 0);
          expect(delta, `第 ${trial} 组:未激活的 ${hook} 却把 ${key} 并进了快照`).toBeCloseTo(
            0,
            12,
          );
        }
      }
      checked += 1;
      if (Object.keys(expected).length > 0) activated += 1;
    }
    expect(checked, "160 组随机装配一组都没跑 —— 判据空转").toBe(160);
    expect(activated, "160 组里一套共鸣都没激活 —— 只测到了空装配").toBeGreaterThan(30);
  });
});

/** 战斗用的中性快照：只带指定 mods，避免其它系统把读数搅浑 */
function fighter(
  name: string,
  isPlayer: boolean,
  mods: StatMods,
  o: {
    attack?: number;
    defense?: number;
    maxHp?: number;
    speed?: number;
  } = {},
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

const half = (): RandomService => new RandomService(() => 0.5);

describe("装备共鸣 · 五个 hook 在真实战斗里都看得见", () => {
  beforeEach(resetPinia);

  it("铁壁：致命一击后保留 1 点气血，战报有那一行", () => {
    const item = wear([
      ["a", "w_xuantie"],
      ["b", "h_xuantie"],
    ]);
    const snap = buildPlayerSnap();
    const p = {
      ...snap,
      attack: gn(1),
      defense: gn(0),
      maxHp: gn(100),
      mods: setHookMods(item),
      speed: 10,
    };
    const e = fighter("木桩", false, {}, { attack: 1000, maxHp: 1e9, speed: 10 });
    const result = resolveCombat(p, e, half(), { maxRounds: 3 });
    expect(p.ironwallBrace, "两件铁壁在身，快照却没带保命标记").toBe(true);
    expect(
      result.log.some((l) => l.text.includes("铁壁共鸣")),
      "致命伤那一记没有触发铁壁 —— 战报里找不到保命那一行",
    ).toBe(true);
  });

  it("星斗 / 混沌：开战凝盾；混沌还要带 shieldPower", () => {
    const star = wear([
      ["a", "h_xingchen"],
      ["b", "b_xingluo"],
    ]);
    const starMods = setHookMods(star);
    expect(starMods.shieldOnStart, "星斗的 5% 开战盾没进 mods").toBeCloseTo(ASTRAL_SET_SHIELD, 12);
    const starBattle = resolveCombat(
      { ...buildPlayerSnap(), mods: starMods, attack: gn(1) },
      fighter("木桩", false, {}, { attack: 1, maxHp: 1e9 }),
      half(),
      { maxRounds: 1 },
    );
    expect(
      starBattle.log.some((l) => l.t === "shield" && l.text.includes("灵光护体")),
      "星斗的开战盾没有落成战报里的那一行",
    ).toBe(true);

    const chaos = wear([
      ["a", "w_kaifu"],
      ["b", "h_hundunguan"],
    ]);
    const chaosMods = setHookMods(chaos) as Record<string, number>;
    expect(chaosMods.shieldOnStart, "混沌的开战盾没进 mods").toBeCloseTo(PRIMORDIAL_SET_SHIELD, 12);
    expect(chaosMods.shieldPower, "混沌的持盾增伤没进 mods").toBeCloseTo(
      PRIMORDIAL_SET_SHIELD_POWER,
      12,
    );
    const withShield = resolveCombat(
      fighter("p", true, { shieldOnStart: 0.1, shieldPower: 0.15 }, { attack: 1000, speed: 100 }),
      fighter("e", false, {}, { attack: 1, defense: 900, maxHp: 1e9, speed: 1 }),
      half(),
      { maxRounds: 1 },
    );
    const noPower = resolveCombat(
      fighter("p", true, { shieldOnStart: 0.1 }, { attack: 1000, speed: 100 }),
      fighter("e", false, {}, { attack: 1, defense: 900, maxHp: 1e9, speed: 1 }),
      half(),
      { maxRounds: 1 },
    );
    expect(
      toNum(withShield.stats!.enemy.taken),
      "有盾且带 shieldPower 的伤害没有更高 —— 混沌的增伤没生效",
    ).toBeGreaterThan(toNum(noPower.stats!.enemy.taken));
  });

  it("仙甲：破甲让高防目标的受创更高（同一随机流）", () => {
    const p0 = fighter("p", true, {}, { attack: 1000, speed: 100 });
    const p1 = fighter("p", true, { armorPen: SUNDER_SET_ARMOR_PEN }, { attack: 1000, speed: 100 });
    const e = fighter("e", false, {}, { attack: 1, defense: 1200, maxHp: 1e9, speed: 1 });
    const withSunder = resolveCombat(p1, e, half(), { maxRounds: 1 });
    const without = resolveCombat(p0, e, half(), { maxRounds: 1 });
    expect(
      toNum(withSunder.stats!.enemy.taken),
      "仙甲破甲没有让伤害变高 —— 12% armorPen 没进减伤公式",
    ).toBeGreaterThan(toNum(without.stats!.enemy.taken));
  });

  it("神铠：反震按 counterRate 随机触发，没有它时一次都不该有", () => {
    const thorns = {
      counterRate: THORNS_SET_COUNTER_RATE,
      counterDamage: THORNS_SET_COUNTER_DAMAGE,
    };
    const countCounters = (mods: StatMods): number => {
      let n = 0;
      for (let seed = 1; seed <= 60; seed += 1) {
        const result = resolveCombat(
          fighter("p", true, mods, { attack: 1, maxHp: 1e9, speed: 1 }),
          fighter("e", false, {}, { attack: 100, maxHp: 1e9, speed: 100 }),
          new RandomService(mulberry32(seed)),
          { maxRounds: 6 },
        );
        n += result.log.filter((l) => l.text.includes("顺势反击")).length;
      }
      return n;
    };
    expect(countCounters(thorns), "神铠的反震在 60 个种子上一记都没触发").toBeGreaterThan(0);
    expect(countCounters({}), "不带神铠却出现了反击 —— 有别的来源混进判据").toBe(0);
  });
});

describe("装备共鸣 · 词条转移不改变共鸣", () => {
  const sortedEntries = (counts: Map<string, number>): [string, number][] =>
    [...counts.entries()].sort(([a], [b]) => a.localeCompare(b));

  it("随机转移前后，两件的套归属与激活集合逐项不变", () => {
    const rng = mulberry32(0xf17a11f);
    let trials = 0;
    for (let i = 0; i < 120; i += 1) {
      const source = randItem(rng, `s${i}`);
      const target = randItem(rng, `t${i}`);
      if (source.affixes.length === 0) continue;
      const affixId = pick(rng, source.affixes).id;
      const check = planTransfer(source, target, affixId, null, false);
      if (!check.ok) continue;
      trials += 1;
      const before = new Map([
        ["s", setCounts([source])],
        ["t", setCounts([target])],
      ]);
      const afterSource = setCounts([check.plan.source]);
      const afterTarget = setCounts([check.plan.target]);
      expect(sortedEntries(afterSource), "转移改动了源件的套件数").toEqual(
        sortedEntries(before.get("s")!),
      );
      expect(sortedEntries(afterTarget), "转移改动了目标件的套件数").toEqual(
        sortedEntries(before.get("t")!),
      );
    }
    expect(trials, "随机输入里没有一次成立的转移 —— 判据空转").toBeGreaterThan(20);
  });
});

describe("边界 B76 · 一键换装按单件战力，可能拆散已激活共鸣", () => {
  beforeEach(resetPinia);

  /** 一套已激活的星斗 + 一件更强的同槽非套件 */
  function setup(): { strongerHead: string } {
    const inv = useInventoryStore();
    const stronger = EQUIPMENT_TEMPLATES.filter(
      (t) => t.slot === "head" && !t.set && t.tier >= 20,
    ).sort((a, b) => b.tier - a.tier)[0]!;
    inv.items = [
      {
        uid: "star-head",
        templateId: "h_xingchen",
        quality: "fine",
        tier: 8,
        level: 0,
        affixes: [],
      },
      {
        uid: "star-body",
        templateId: "b_xingluo",
        quality: "fine",
        tier: 14,
        level: 0,
        affixes: [],
      },
      {
        uid: "better-head",
        templateId: stronger.id,
        quality: "fine",
        tier: stronger.tier,
        level: 0,
        affixes: [],
      },
    ];
    inv.equipped = { head: "star-head", body: "star-body" };
    return { strongerHead: stronger.id };
  }

  it("一键换装拆散星斗；「穿齐共鸣」不降级，于是没有一键恢复的路", () => {
    setup();
    const inv = useInventoryStore();
    expect(activeSets(inv.equippedItems).map((s) => s.id)).toEqual(["s_xingdou"]);
    const changed = equipAllBest(inv);
    expect(changed, "一键换装把那件更强的头换上了").toBeGreaterThan(0);
    expect(inv.equipped.head, "更强的非套头没有上身 —— 夹具前提不成立").toBe("better-head");
    expect(
      activeSets(inv.equippedItems).map((s) => s.id),
      "一键换装之后星斗仍然激活 —— 那这条边界不成立",
    ).toEqual([]);
    // 「穿齐某套」按文档是「已穿更强的不动」，故不会为了共鸣降级
    const restore = equipSetCombo(inv, "s_xingdou");
    expect(restore, "穿齐共鸣在必须降级时作出了降级 —— 与「绝不降级」的文档相反").toBe(0);
    expect(activeSets(inv.equippedItems).map((s) => s.id)).toEqual([]);
  });
});
