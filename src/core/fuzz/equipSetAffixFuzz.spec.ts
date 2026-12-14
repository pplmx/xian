/**
 * 装备共鸣与词条转移 · 两个「按规则重排」的输入空间
 *
 * ## 为什么是这两块
 *
 * 装备侧已有 `equipSet.spec`（正向：每件带 set 的装备指向真实定义）、
 * `equipSetReachability.spec`（反向：每套凑得齐）、`reforgeSealFuzz`（重铸与封存）。
 * 还有两条规则没被**随机组合**问过：
 *
 * ```text
 * 共鸣：任意「不撞槽」的已装备集合 × 每套 required   → 激活的套 / 并进快照的 mods
 * 转移：任意「源件 + 目标件 + 落位 + 是否封存」      → 计划本身是否自洽（词条守恒、封存守恒、价非负）
 * ```
 *
 * 前者的判据此前只有手写组合；后者 `affixTransfer.spec` 是固定样例，
 * `affixTransferUnique` 只钉「同 id 不重复」。本文件把这两个输入空间铺开，
 * 用固定种子随机搜反例；每条都带反空转前提（至少有一组真激活 / 真成立）。
 */
import { describe, expect, it } from "vite-plus/test";
import { mulberry32 } from "@/utils/random";
import { AFFIXES, affixDef } from "@/data/affixes";
import { EQUIPMENT_TEMPLATES, equipmentTemplate } from "@/data/equipment";
import { EQUIP_SETS } from "@/data/equipSets";
import { QUALITIES, qualityDef } from "@/data/qualities";
import {
  PRIMORDIAL_SET_SHIELD,
  PRIMORDIAL_SET_SHIELD_POWER,
  SUNDER_SET_ARMOR_PEN,
  THORNS_SET_COUNTER_DAMAGE,
  THORNS_SET_COUNTER_RATE,
  ASTRAL_SET_SHIELD,
  activeSets,
  setCounts,
  setHookMods,
} from "@/core/equipSet";
import {
  expectedRollsToHit,
  planTransfer,
  targetBlock,
  transferLandings,
} from "@/core/affixTransfer";
import { resolveEquipStats } from "@/core/equipGen";

import { toNum } from "@/utils/gnum";
import type { AffixRoll, EquipmentInstance, EquipSlot, StatMods } from "@/types";

type Rng = () => number;

function pick<T>(rng: Rng, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)]!;
}

/** 一件合法装备：模板 + 品质 + 只落在部位/品质门槛内的词条 */
function randEquipment(rng: Rng, uid: string, slot?: EquipSlot): EquipmentInstance {
  const pool = slot ? EQUIPMENT_TEMPLATES.filter((t) => t.slot === slot) : EQUIPMENT_TEMPLATES;
  const template = pick(rng, pool);
  // 品质窗口不参与词条合法性（引擎只按 minRank 判），但 tier 要高过品质窗口下沿才像正常件
  const quality = pick(rng, QUALITIES);
  const affixPool = AFFIXES.filter(
    (a) =>
      (a.slots === undefined || a.slots.includes(template.slot)) &&
      (a.minRank === undefined || quality.rank >= a.minRank),
  );
  const [lo, hi] = quality.affixes;
  const want = lo + Math.floor(rng() * (hi - lo + 1));
  const shuffled = [...affixPool].sort(() => rng() - 0.5);
  const affixes: AffixRoll[] = shuffled.slice(0, Math.min(want, shuffled.length)).map((a) => ({
    id: a.id,
    roll: Math.round(rng() * 1000) / 1000,
  }));
  const sealedAffixIds = affixes.filter(() => rng() < 0.3).map((a) => a.id);
  return {
    uid,
    templateId: template.id,
    quality: quality.id,
    tier: template.tier,
    level: 0,
    affixes,
    sealedAffixIds,
    reforgeCount: 0,
  };
}

/** 已装备件：同槽最多一件，模拟真实装配表 */
function randEquipped(rng: Rng): EquipmentInstance[] {
  const allSlots = [...new Set(EQUIPMENT_TEMPLATES.map((t) => t.slot))].filter(
    (s) => s !== "artifact",
  );
  const out: EquipmentInstance[] = [];
  const usedSlots = new Set<EquipSlot>();

  const pushTemplate = (template: (typeof EQUIPMENT_TEMPLATES)[number]): void => {
    if (usedSlots.has(template.slot)) return;
    usedSlots.add(template.slot);
    const quality = pick(rng, QUALITIES);
    const affixPool = AFFIXES.filter(
      (a) =>
        (a.slots === undefined || a.slots.includes(template.slot)) &&
        (a.minRank === undefined || quality.rank >= a.minRank),
    );
    const [lo, hi] = quality.affixes;
    const want = lo + Math.floor(rng() * (hi - lo + 1));
    out.push({
      uid: `eq_${out.length}`,
      templateId: template.id,
      quality: quality.id,
      tier: template.tier,
      level: 0,
      affixes: [...affixPool]
        .sort(() => rng() - 0.5)
        .slice(0, Math.min(want, affixPool.length))
        .map((a) => ({ id: a.id, roll: 0.5 })),
    });
  };

  /*
   * 四分之三的组合先塞一套共鸣的 required 件 —— 否则 240 组随机槽位里
   * 触发共鸣的只有十来组，反空转阈值只能压低（那是判据自己让步）。
   */
  if (rng() < 0.75) {
    const set = pick(rng, EQUIP_SETS);
    const pieces = EQUIPMENT_TEMPLATES.filter((t) => t.set === set.id).sort(() => rng() - 0.5);
    for (const template of pieces) {
      if (
        out.filter((it) => equipmentTemplate(it.templateId)?.set === set.id).length >= set.required
      )
        break;
      pushTemplate(template);
    }
  }
  const n = 1 + Math.floor(rng() * 6);
  for (const slot of [...allSlots].sort(() => rng() - 0.5)) {
    if (out.length >= n) break;
    const pool = EQUIPMENT_TEMPLATES.filter((t) => t.slot === slot);
    pushTemplate(pick(rng, pool));
  }
  return out;
}

function manualSetCounts(equipped: readonly EquipmentInstance[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const it of equipped) {
    const set = equipmentTemplate(it.templateId)?.set;
    if (!set) continue;
    counts.set(set, (counts.get(set) ?? 0) + 1);
  }
  return counts;
}

function expectedHookMods(activeIds: readonly string[]): StatMods {
  const out: Record<string, number> = {};
  const add = (mods: StatMods): void => {
    for (const [k, v] of Object.entries(mods)) {
      if (typeof v === "number") out[k] = (out[k] ?? 0) + v;
    }
  };
  for (const id of activeIds) {
    switch (EQUIP_SETS.find((s) => s.id === id)?.hook) {
      case "astral":
        add({ shieldOnStart: ASTRAL_SET_SHIELD });
        break;
      case "sunder":
        add({ armorPen: SUNDER_SET_ARMOR_PEN });
        break;
      case "thorns":
        add({ counterRate: THORNS_SET_COUNTER_RATE, counterDamage: THORNS_SET_COUNTER_DAMAGE });
        break;
      case "primordial":
        add({
          shieldOnStart: PRIMORDIAL_SET_SHIELD,
          shieldPower: PRIMORDIAL_SET_SHIELD_POWER,
        });
        break;
      default:
        // ironwall 是保命钩子，不走 mods
        break;
    }
  }
  return out as StatMods;
}

describe("装备共鸣 · 随机装配集合", () => {
  const onePiece = (templateId: string): EquipmentInstance => ({
    uid: templateId,
    templateId,
    quality: "mortal",
    tier: equipmentTemplate(templateId)!.tier,
    level: 0,
    affixes: [],
  });

  /*
   * 最小反例（F54）：只戴一件共鸣件时，详情页读 `setCounts(...).get(setId) ?? 0`。
   * 引擎的 `resolveLoadout().sets` **只报已达 required 的套**，于是这一件读成 0，
   * 而同文件的注释写着「未佩戴时也照实显示 1/2，让玩家在按下装备之前就看得见差几件」。
   */
  it("只戴一件共鸣件：件数报 1，不是 0（详情页「1/2」的回归）", () => {
    const one = [onePiece("w_xuantie")];
    expect(activeSets(one)).toEqual([]);
    expect(setCounts(one).get("s_tiebi"), "只戴一件玄铁重剑，铁壁件数应报 1").toBe(1);
    const two = [...one, onePiece("h_xuantie")];
    expect(setCounts(two).get("s_tiebi")).toBe(2);
  });

  it("同槽两件只算后装的那件（与装配表、激活判定同一语义）", () => {
    // 玄铁冠(头·铁壁) 与 星辰冠(头·星斗) 同槽：后装顶掉前者
    const both = [onePiece("w_xuantie"), onePiece("h_xuantie"), onePiece("h_xingchen")];
    expect(setCounts(both).get("s_tiebi"), "同槽被顶掉的头冠不该继续计数").toBe(1);
    expect(setCounts(both).get("s_xingdou")).toBe(1);
    expect(activeSets(both).map((s) => s.id)).toEqual([]);
  });

  it("激活的套 = 件数达 required 的套；并进快照的 mods 与激活集合同源", () => {
    const rng = mulberry32(0x5e7f00d);
    let activatedTrials = 0;
    for (let trial = 0; trial < 240; trial += 1) {
      const equipped = randEquipped(rng);
      const counts = manualSetCounts(equipped);
      const expected = EQUIP_SETS.filter((s) => (counts.get(s.id) ?? 0) >= s.required).map(
        (s) => s.id,
      );
      const active = activeSets(equipped).map((s) => s.id);
      expect(
        active.sort(),
        `第 ${trial} 组的激活套与件数不符：${JSON.stringify({ counts, active })}`,
      ).toEqual([...expected].sort());

      const engineCounts = setCounts(equipped);
      for (const [id, n] of counts) {
        expect(engineCounts.get(id), `第 ${trial} 组的 ${id} 件数不同源`).toBe(n);
      }

      const got = setHookMods(equipped) as Record<string, number>;
      const want = expectedHookMods(expected) as Record<string, number>;
      expect(got, `第 ${trial} 组的共鸣 mods 与激活集合不同源`).toEqual(want);
      if (expected.length > 0) activatedTrials += 1;
    }
    expect(activatedTrials, "240 组里一组共鸣都没触发 —— 这条判据空转").toBeGreaterThan(20);
  });

  it("单件增减只影响它所属那一套的激活（同一件在不同槽不串套）", () => {
    const rng = mulberry32(0x5e7f00e);
    for (let trial = 0; trial < 120; trial += 1) {
      const equipped = randEquipped(rng);
      const before = activeSets(equipped).map((s) => s.id);
      const freeSlotTemplates = EQUIPMENT_TEMPLATES.filter(
        (t) => t.set && !equipped.some((it) => equipmentTemplate(it.templateId)?.slot === t.slot),
      );
      if (freeSlotTemplates.length === 0) continue;
      const extraTemplate = pick(rng, freeSlotTemplates);
      const extra: EquipmentInstance = {
        uid: "extra",
        templateId: extraTemplate.id,
        quality: "mortal",
        tier: extraTemplate.tier,
        level: 0,
        affixes: [],
      };
      const after = activeSets([...equipped, extra]).map((s) => s.id);
      const countsAfter = manualSetCounts([...equipped, extra]);
      const expectedAfter = EQUIP_SETS.filter(
        (s) => (countsAfter.get(s.id) ?? 0) >= s.required,
      ).map((s) => s.id);
      expect(after.sort()).toEqual([...expectedAfter].sort());
      // 未达 required 的套不会因为「多了一件别套」被激活
      for (const id of before) expect(after).toContain(id);
    }
  });
});

/** 一组合法的转移请求里，源/目标各是什么 */
interface TransferTrial {
  source: EquipmentInstance;
  target: EquipmentInstance;
  affixId: string;
  replaceId: string | null;
  seal: boolean;
}

function randTransferTrial(rng: Rng, index: number): TransferTrial | null {
  const source = randEquipment(rng, `src_${index}`);
  if (source.affixes.length === 0) return null;
  const target = randEquipment(rng, `dst_${index}`);
  const affixId = pick(rng, source.affixes).id;
  const replaceId = target.affixes.length > 0 && rng() < 0.5 ? pick(rng, target.affixes).id : null;
  return { source, target, affixId, replaceId, seal: rng() < 0.5 };
}

function affixIds(it: EquipmentInstance): string[] {
  return it.affixes.map((a) => a.id);
}

describe("词条转移 · 随机输入空间", () => {
  it("成立的计划自洽：词条守恒、封存守恒、价非负且是有限数", () => {
    const rng = mulberry32(0x7a4e5);
    let okTrials = 0;
    let blockedTrials = 0;
    for (let trial = 0; trial < 500; trial += 1) {
      const t = randTransferTrial(rng, trial);
      if (!t) continue;
      const check = planTransfer(t.source, t.target, t.affixId, t.replaceId, t.seal);
      if (!check.ok) {
        blockedTrials += 1;
        continue;
      }
      okTrials += 1;
      const { plan } = check;
      const srcIds = affixIds(t.source);
      const dstIds = affixIds(t.target);
      const moved = srcIds.indexOf(t.affixId);

      // ① 源件只少这一条，其余逐位不变
      expect(affixIds(plan.source)).toEqual(srcIds.filter((id) => id !== t.affixId));
      expect(plan.source.affixes.map((a) => a.roll)).toEqual(
        t.source.affixes.filter((a) => a.id !== t.affixId).map((a) => a.roll),
      );
      expect(plan.moved).toEqual(t.source.affixes[moved]);

      // ② 目标：新增则 +1，顶替则件数不变、被顶那条消失；同 id 不重复
      const ids = affixIds(plan.target);
      expect(new Set(ids).size, `目标出现重复词条：${ids.join(",")}`).toBe(ids.length);
      if (t.replaceId === null) {
        expect(ids).toEqual([...dstIds, t.affixId]);
      } else {
        expect(ids.length).toBe(dstIds.length);
        expect(ids).toEqual(dstIds.map((id) => (id === t.replaceId ? t.affixId : id)));
      }
      // 未超品质词条上限
      expect(plan.target.affixes.length).toBeLessThanOrEqual(
        qualityDef(t.target.quality).affixes[1],
      );

      // ③ 封存表是落地后词条的子集
      const seals = plan.target.sealedAffixIds ?? [];
      expect(new Set(seals).size).toBe(seals.length);
      for (const id of seals) expect(ids).toContain(id);
      for (const id of plan.source.sealedAffixIds ?? []) {
        expect(affixIds(plan.source)).toContain(id);
      }

      // ④ 价：灵石非负有限、尘是整数，封存那一笔与「不封存」口径只差 sealStone
      expect(Number.isFinite(toNum(plan.cost.stone))).toBe(true);
      expect(toNum(plan.cost.stone)).toBeGreaterThanOrEqual(0);
      expect(Number.isInteger(plan.cost.dust)).toBe(true);
      expect(plan.cost.dust).toBeGreaterThanOrEqual(0);
      const noSeal = planTransfer(t.source, t.target, t.affixId, t.replaceId, false);
      expect(noSeal.ok).toBe(true);
      if (noSeal.ok) {
        expect(toNum(plan.cost.stone)).toBeGreaterThanOrEqual(toNum(noSeal.plan.cost.stone));
        expect(plan.cost.dust).toBe(noSeal.plan.cost.dust);
        if (plan.sealMode === "paid") {
          expect(plan.cost.sealStone).not.toBeNull();
          const summed = toNum(noSeal.plan.cost.stone) + toNum(plan.cost.sealStone!);
          expect(
            Math.abs(toNum(plan.cost.stone) - summed),
            `封存那一笔没有加进总价：${toNum(plan.cost.stone)} vs ${summed}`,
          ).toBeLessThanOrEqual(Math.max(1, Math.abs(summed)) * 1e-12);
        } else {
          expect(plan.cost.sealStone).toBeNull();
        }
      }

      // ⑤ 计划结果是消费侧读得下去的形状
      expect(() => resolveEquipStats(plan.source)).not.toThrow();
      expect(() => resolveEquipStats(plan.target)).not.toThrow();
    }
    expect(okTrials, "500 次随机请求里没有一次成立 —— 判据空转").toBeGreaterThan(30);
    expect(blockedTrials, "500 次随机请求里没有一次被挡 —— 只测到了顺利路径").toBeGreaterThan(10);
  });

  it("落位清单：成立项在前、replaceId 不重复；能接的件至少有一条成立落位", () => {
    const rng = mulberry32(0x7a4e6);
    let checked = 0;
    for (let trial = 0; trial < 300; trial += 1) {
      const t = randTransferTrial(rng, trial);
      if (!t) continue;
      const block = targetBlock(t.source, t.target, t.affixId);
      const landings = transferLandings(t.source, t.target, t.affixId);
      expect(landings.length).toBeGreaterThan(0);
      const seen = new Set<string | null>();
      let passedOk = true;
      for (const row of landings) {
        expect(seen.has(row.replaceId), "落位清单出现重复项").toBe(false);
        seen.add(row.replaceId);
        if (row.check.ok) expect(passedOk, "成立项排在被挡项之后").toBe(true);
        else passedOk = false;
        if (row.replaceId !== null) {
          // 落位必须真是目标上的词条
          expect(affixIds(t.target)).toContain(row.replaceId);
        }
      }
      if (block === null) {
        expect(
          landings.some((r) => r.check.ok),
          `targetBlock 说能接，而落位清单没有一条成立（${t.affixId} → ${t.target.templateId}）`,
        ).toBe(true);
      }
      checked += 1;
    }
    expect(checked).toBeGreaterThan(100);
  });

  it("期望洗练次数：能落的词条是 ≥1 的有限数；不能落的是 Infinity", () => {
    const rng = mulberry32(0x7a4e7);
    for (let trial = 0; trial < 100; trial += 1) {
      const inst = randEquipment(rng, `exp_${trial}`);
      const template = equipmentTemplate(inst.templateId)!;
      const quality = qualityDef(inst.quality);
      for (const def of AFFIXES) {
        const fit =
          (def.slots === undefined || def.slots.includes(template.slot)) &&
          (def.minRank === undefined || quality.rank >= def.minRank);
        const rolls = expectedRollsToHit(inst, def.id, []);
        if (fit) {
          expect(Number.isFinite(rolls), `${def.id} 在 ${xp(inst)} 上应可洗出`).toBe(true);
          expect(rolls).toBeGreaterThanOrEqual(1);
        } else {
          expect(rolls, `${def.id} 在 ${xp(inst)} 上不该可洗出`).toBe(Infinity);
        }
      }
    }
    function xp(it: EquipmentInstance): string {
      return `${equipmentTemplate(it.templateId)?.name}(${affixDef(it.affixes[0]?.id ?? "")?.name ?? "无词条"})`;
    }
  });
});
