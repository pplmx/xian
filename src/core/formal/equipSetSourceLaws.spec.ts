/**
 * 形式化验证 · 装备共鸣「文案承诺 ↔ 真实通道」（F77，ES 组）
 *
 * ## 为什么单开一组（与既有判据的分工）
 *
 * 共鸣的既有判据都站在**实现侧**：`equipSet.spec` 守定义与 hook 独一份、
 * `equipResonanceLaws.spec` 枚举 hook mods、`equipSetHookFuzz` 做随机装配对账。
 * 缺的是**玩家读到的那句话**与**战斗真正读的通道**是否同一件事：
 *
 * ```text
 * 混沌共鸣 effectDesc（修前）「开战即回一口本源灵气」 → 承诺 qi
 * 实际通道                primordial: shieldOnStart + shieldPower → 护盾/增伤
 * 战斗资源                战斗里没有「灵气」这条资源 → 承诺永远兑现不了
 * ```
 *
 * ## 不变量（ES-1~ES-2）
 *
 * ```text
 * ES-1  「一句话 ↔ 一组通道」是集合相等：混沌共鸣 effectDesc 认领的机制集合
 *       必须恰等于 `setHookMods` 并进快照的键集合；且这两条通道在战斗里可观察
 *       （开战起盾、持盾时攻势更盛）。来源 data/equipSets.ts:87-100、
 *       core/equipSet.ts:35-95、core/playerSnap.ts:58。
 *       定义域：文本认领 × 通道键（2 条）× 战斗对照（持盾增伤 ±）2 格 = 4 格。
 * ES-2  五套共鸣的件数定义域：0..required+1 件时，激活与否恰由件数阈值决定；
 *       激活 → setHookMods 的键恰为文案认领的通道；未激活 → 空。
 *       文案认领的每个通道都必须在 combat.ts 里被读（铁壁是快照标记 ironwallBrace）。
 *       来源 core/equipSet.ts:97-142、core/playerSnap.ts:58/81。
 *       定义域 4 套 × 4 个件数 + 星斗 2 件 = 19 格；另 6 个通道键 × 源码各读一次。
 * ```
 *
 * 状态：ES-1~ES-2 全部已证，未发现新反例。
 * 运行：`bun run test -- src/core/formal/equipSetSourceLaws.spec.ts`。
 */
import { describe, expect, it } from "vite-plus/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { resetPinia } from "@/test/specKit";
import { useInventoryStore } from "@/stores/inventory";
import { buildPlayerSnap } from "@/core/playerSnap";
import { resolveCombat } from "@/core/combat";
import { activeSets, setCounts, setHookMods } from "@/core/equipSet";
import { EQUIPMENT_TEMPLATES, equipmentTemplate } from "@/data/equipment";
import { EQUIP_SETS, type EquipSetDef } from "@/data/equipSets";
import { RandomService } from "@/utils/random";
import { gn, toNum } from "@/utils/gnum";
import type { CombatantSnap, EquipmentInstance, EquipSlot, StatMods } from "@/types";

const CHAOS_SET = "s_hundunjia";

/**
 * 每套共鸣的「文案认领」表 —— 手写的是**承诺**，判据核的是产品是否兑现。
 * 文案改了而通道没改（或通道改了文案没改）都要在这里过一遍。
 */
const TEXT_CLAIMS: Record<EquipSetDef["hook"], { patterns: RegExp[]; channels: string[] }> = {
  ironwall: { patterns: [/保留 1 点气血/], channels: ["ironwallBrace"] },
  astral: { patterns: [/星光护体/], channels: ["shieldOnStart"] },
  sunder: { patterns: [/护甲|破甲/], channels: ["armorPen"] },
  thorns: { patterns: [/反震/], channels: ["counterRate", "counterDamage"] },
  primordial: { patterns: [/本源盾/, /攻势/], channels: ["shieldOnStart", "shieldPower"] },
};

function itemOf(templateId: string, uid: string): EquipmentInstance {
  const template = equipmentTemplate(templateId)!;
  return {
    uid,
    templateId,
    quality: "mortal",
    tier: template.tier,
    level: 0,
    affixes: [],
  };
}

/** 一套共鸣的前 count 件（模板表里各占不同槽位） */
function piecesOf(setId: string, count: number): EquipmentInstance[] {
  return EQUIPMENT_TEMPLATES.filter((t) => t.set === setId)
    .slice(0, count)
    .map((t, i) => itemOf(t.id, `${setId}_${i}`));
}

/** 把一套装穿进真 inventory（与 fuzz/equipSetHookFuzz 的 wear 同语义：同槽只留后装） */
function wear(pieces: EquipmentInstance[]): void {
  const inv = useInventoryStore();
  inv.items = pieces;
  const equipped: Partial<Record<EquipSlot, string>> = {};
  for (const piece of pieces) {
    const slot = equipmentTemplate(piece.templateId)!.slot;
    equipped[slot] = piece.uid;
  }
  inv.equipped = equipped;
}

function modKeys(mods: StatMods): string[] {
  return Object.keys(mods).sort();
}

function snapOfPlayer(): CombatantSnap {
  return buildPlayerSnap();
}

describe("不变量 ES-1:混沌共鸣的文案认领与 hook 通道同源", () => {
  it("文案认领 {本源盾, 攻势} = setHookMods 的 {shieldOnStart, shieldPower}；修前的「灵气」不是战斗资源", () => {
    resetPinia();
    const chaos = EQUIP_SETS.find((s) => s.id === CHAOS_SET)!;
    expect(chaos.hook, "混沌共鸣的 hook").toBe("primordial");

    const pieces = piecesOf(CHAOS_SET, chaos.required);
    expect(
      activeSets(pieces).some((s) => s.id === CHAOS_SET),
      "两件应激活混沌共鸣",
    ).toBe(true);
    const hookMods = setHookMods(pieces);
    let checked = 0;

    // 真装配点：buildPlayerSnap 把 setHookMods 并进快照，两条通道都要到
    wear(pieces);
    const snap = snapOfPlayer();
    for (const key of Object.keys(hookMods) as (keyof StatMods)[]) {
      expect(
        (snap.mods as Record<string, number>)[key as string] ?? 0,
        `快照里没有 ${String(key)} —— 共鸣没有走到装配点`,
      ).toBe((hookMods as Record<string, number>)[key as string]!);
      checked += 1;
    }

    // 文案认领的机制集合必须恰等于通道键集合
    const claims = TEXT_CLAIMS[chaos.hook];
    for (const pattern of claims.patterns) {
      expect(chaos.effectDesc, `文案没有认领 ${pattern}`).toMatch(pattern);
    }
    expect(chaos.effectDesc, "文案又承诺了战斗里没有的灵气资源").not.toMatch(/灵气|\bqi\b/);
    expect(
      claims.channels.slice().sort(),
      "文案认领与实现通道不是同一组（F77 的集合相等形式）",
    ).toEqual(modKeys(hookMods));

    // 可观察：战报首行起盾；有 shieldPower 的一侧同一记的伤害更高
    const enemy: CombatantSnap = {
      name: "试刀石",
      icon: "x",
      isPlayer: false,
      speed: 100,
      attack: gn(500),
      defense: gn(0),
      maxHp: gn(1e9),
      mods: {},
      skills: [],
    };
    const withPower = resolveCombat(snap, enemy, new RandomService(() => 0.5), { maxRounds: 1 });
    const stripped: CombatantSnap = { ...snap, mods: { ...snap.mods } };
    delete (stripped.mods as Record<string, number>).shieldPower;
    const withoutPower = resolveCombat(stripped, enemy, new RandomService(() => 0.5), {
      maxRounds: 1,
    });
    expect(
      withPower.log.some((l) => l.text.includes("灵光护体")),
      "开战盾没有落字 —— shieldOnStart 通道没接进战斗",
    ).toBe(true);
    expect(toNum(withPower.stats!.player.shieldAbsorbed), "开战盾没有吸收伤害").toBeGreaterThan(0);
    expect(
      toNum(withPower.stats!.player.dealt),
      "持盾增伤没有生效 —— shieldPower 不是可观察通道",
    ).toBeGreaterThan(toNum(withoutPower.stats!.player.dealt));
    checked += 2;
    expect(checked, "定义域下限：2 条通道 + 起盾/增伤两个观察点").toBeGreaterThanOrEqual(4);
  });
});

describe("不变量 ES-2:五套共鸣的件数定义域与通道可读性", () => {
  it("0..required+1 件：激活阈值、setCounts 与 hook mods 恰好对应文案认领", () => {
    let checked = 0;
    for (const set of EQUIP_SETS) {
      const templates = EQUIPMENT_TEMPLATES.filter((t) => t.set === set.id);
      expect(templates.length, `${set.name} 的套件不足 ${set.required} 件`).toBeGreaterThanOrEqual(
        set.required,
      );
      const maxCount = Math.min(templates.length, set.required + 1);
      for (let count = 0; count <= maxCount; count += 1) {
        const pieces = piecesOf(set.id, count);
        const active = activeSets(pieces).some((s) => s.id === set.id);
        expect(active, `${set.name} 戴 ${count} 件时激活态`).toBe(count >= set.required);
        expect(setCounts(pieces).get(set.id) ?? 0, `${set.name} 戴 ${count} 件的读数`).toBe(count);

        // 铁壁是快照标记（不走 mods），其余四套是并入快照的通道
        const expectedKeys = active
          ? TEXT_CLAIMS[set.hook].channels.filter((c) => c !== "ironwallBrace").sort()
          : [];
        expect(modKeys(setHookMods(pieces)), `${set.name} 戴 ${count} 件的 hook mods`).toEqual(
          expectedKeys,
        );
        checked += 1;

        // 铁壁的真实装配点：playerSnap 物化 ironwallBrace
        if (set.hook === "ironwall" && (count === set.required || count === set.required - 1)) {
          resetPinia();
          wear(pieces);
          expect(snapOfPlayer().ironwallBrace, `${set.name} 戴 ${count} 件的 ironwallBrace`).toBe(
            count >= set.required,
          );
        }
      }
    }

    // 每套文案认领的每个通道都必须在 combat.ts 里被读（铁壁在 applyDamage 读快照字段）
    const combatSrc = readFileSync(resolve(__dirname, "../combat.ts"), "utf8");
    const allChannels = new Set(EQUIP_SETS.flatMap((s) => TEXT_CLAIMS[s.hook].channels));
    for (const channel of allChannels) {
      expect(combatSrc.includes(channel), `combat.ts 从不读通道 ${channel} —— 认领是空头`).toBe(
        true,
      );
    }
    expect(allChannels.size, "通道键数量下限").toBeGreaterThanOrEqual(6);
    expect(new Set(EQUIP_SETS.map((s) => s.hook)).size, "五套的机制钩子必须独一份").toBe(
      EQUIP_SETS.length,
    );
    expect(checked, "定义域下限：4 套 × 4 件 + 星斗 0..2 件").toBeGreaterThanOrEqual(19);
  });
});
