/**
 * 装备重铸 / 封存 · 自动重铸的状态机与账目（F 组后的常规守卫）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * 重铸这条线的既有判据很密：`reforge.spec` 守价目与「条数重掷」、`reforgeAuto.spec`
 * 用固定 rng 守四种停法、`engineReforgeParity.spec` 对账迁移前后的逐位一致、
 * `inventorySanitizeFuzz` 守坏档字段、`reforgeBudget.spec` 守预算行。
 * 它们没有把**封存 / 解封 / 重铸 / 自动重铸 / 修形**放在同一条随机状态机上量：
 *
 * - 封存项在重铸里原样保留（id 与 roll 都不许动），每次重铸至少补一条新的；
 * - 封存表永远是词条表的子集，且不超过「至少留一个可重掷位」的容量；
 * - 每次成功动作的扣费恰等于动作前读到的 `reforgeCost` / `sealCost`；
 * - 自动重铸的 `rolls` 与 `reforgeCount` 增量一致，停因分类与账目自洽。
 *
 * ## 输入空间
 *
 * `(品质 ∈ 9 档) × (tier ∈ 1..12) × (词条 ∈ 0..4 条，按部位/品质门槛从真实池抽) ×
 *  (封存子集) × 动作 ∈ {封存, 解封, 重铸, 修形}`；自动重铸另加
 * `(目标 ∈ 真池 / 池外) × (minRoll ∈ [0,1))` 与 `maxRolls ∈ 1..6`。
 * 全部走真 store 与真扣费，不用 mock 价目。
 *
 * ## 结论
 *
 * 本轮**没有新反例**（400 步状态机与 160 组自动重铸全绿）。这里交付的是守卫，
 * 不是「又找到一条缺陷」。另登记一条边界：重铸会计入 `upgrades` 计数器，
 * 而成就 / 主线 / 日课把它写成「强化装备」—— 见本文件末尾那条口径守卫与
 * `docs/verification/property-tests.md` 的 B20。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { useInventoryStore } from "@/stores/inventory";
import { useResourcesStore } from "@/stores/resources";
import { useLoreStore } from "@/stores/lore";
import { useDongfuStore } from "@/stores/dongfu";
import { useQuestsStore } from "@/stores/quests";
import {
  autoReforge,
  reforgeAffixPool,
  reforgeCost,
  reforgeEquipment,
  reforgeableAffixIds,
  refRoleMatches,
  sealAffix,
  sealCapacity,
  sealCost,
  unsealAffix,
} from "@/core/reforge";
import { achievementProgressRows } from "@/core/achievementProgress";
import { ACHIEVEMENTS } from "@/data/achievements";
import { AFFIXES } from "@/data/affixes";
import { EQUIPMENT_TEMPLATES, equipmentTemplate } from "@/data/equipment";
import { MAIN_QUESTS, DAILY_TASKS } from "@/data/quests";
import { QUALITIES } from "@/data/qualities";
import { gte, gn, toNum } from "@/utils/gnum";
import { mulberry32 } from "@/utils/random";
import { todayStr } from "@/utils/time";
import type { EquipmentInstance } from "@/types";

/** 把发放侧全部静音：本文件量的是扣费，不是成就 / 主线 / 日课赏格 */
function silenceRewards(): void {
  useQuestsStore().$patch({
    achieved: ACHIEVEMENTS.map((a) => a.id),
    mainIdx: MAIN_QUESTS.length,
    /*
     * 日期要用「今天」：`track()` 在记数前先换期（fuzz30），昨日 / 假日期会被
     * 换成今日并清空 `done`，于是「全静音」失效、重铸第 3 次起把 d_up 的 12 尘发出来。
     */
    daily: { date: todayStr(), base: {}, done: DAILY_TASKS.map((t) => t.id) },
    counters: { upgrades: 9_999 },
  });
}

function freshItem(uid: string, r: () => number): EquipmentInstance {
  const template = equipmentTemplate("w_zhuqing")!;
  const quality = QUALITIES[Math.floor(r() * QUALITIES.length)]!;
  const pool = AFFIXES.filter(
    (a) =>
      (a.slots === undefined || a.slots.includes(template.slot)) &&
      (a.minRank === undefined || quality.rank >= a.minRank),
  );
  const affixes: EquipmentInstance["affixes"] = [];
  const used = new Set<string>();
  for (let i = 0; i < Math.floor(r() * 5); i += 1) {
    const def = pool[Math.floor(r() * pool.length)]!;
    if (used.has(def.id)) continue;
    used.add(def.id);
    affixes.push({ id: def.id, roll: r() });
  }
  const capacity = Math.max(0, affixes.length - 1);
  const sealed: string[] = [];
  for (const affix of affixes) {
    if (sealed.length >= capacity) break;
    if (r() < 0.35) sealed.push(affix.id);
  }
  return {
    uid,
    templateId: template.id,
    quality: quality.id,
    tier: 1 + Math.floor(r() * 12),
    level: 0,
    affixes,
    sealedAffixIds: sealed,
    reforgeCount: 0,
  };
}

function checkShape(inst: EquipmentInstance, label: string, fails: string[]): void {
  const ids = inst.affixes.map((a) => a.id);
  if (new Set(ids).size !== ids.length) fails.push(`${label}: 词条 id 重复 ${ids.join(",")}`);
  const sealed = inst.sealedAffixIds ?? [];
  if (new Set(sealed).size !== sealed.length) fails.push(`${label}: 封存表重复`);
  for (const id of sealed) if (!ids.includes(id)) fails.push(`${label}: 封存了不在身的 ${id}`);
  if (sealed.length > sealCapacity(inst))
    fails.push(`${label}: 封存 ${sealed.length} 超过容量 ${sealCapacity(inst)}`);
}

/** 重铸两组的共同前置：干净 pinia + 够用的灵石/器灵尘 + 隔离成就与主线赏 */
function resetForge(): void {
  setActivePinia(createPinia());
  useLoreStore();
  useDongfuStore();
  const res = useResourcesStore();
  res.spiritStone = gn(1e12);
  res.dust = 1e9;
  silenceRewards();
}
describe("重铸 / 封存 · 随机状态机", () => {
  beforeEach(resetForge);

  it("封存原样保留、扣费精确、至少一条新词条、容量与唯一性都不越界", () => {
    const r = mulberry32(20261214);
    const inventory = useInventoryStore();
    const resources = useResourcesStore();
    inventory.items = [freshItem("a", r), freshItem("b", r)];
    const fails: string[] = [];
    let seals = 0;
    let reforges = 0;
    let unseals = 0;

    for (let step = 0; step < 400; step += 1) {
      const live = inventory.items[Math.floor(r() * inventory.items.length)]!;
      const kind = r();
      if (kind < 0.25) {
        const candidates = reforgeableAffixIds(live);
        if (candidates.length === 0) continue;
        const id = candidates[Math.floor(r() * candidates.length)]!;
        const cost = sealCost(live);
        const beforeStone = resources.spiritStone;
        const ok = sealAffix(live.uid, id);
        if (!ok || !cost) continue;
        seals += 1;
        const after = inventory.findItem(live.uid)!;
        if (!(after.sealedAffixIds ?? []).includes(id))
          fails.push(`#${step}: 封存后表里没有 ${id}`);
        const spent = toNum(beforeStone) - toNum(resources.spiritStone);
        if (Math.abs(spent - toNum(cost)) > 1)
          fails.push(`#${step}: 封存扣费 ${spent} ≠ 价目 ${toNum(cost)}`);
      } else if (kind < 0.34) {
        const sealed = live.sealedAffixIds ?? [];
        if (sealed.length === 0) continue;
        const id = sealed[Math.floor(r() * sealed.length)]!;
        const ok = unsealAffix(live.uid, id);
        if (!ok) continue;
        unseals += 1;
        if ((inventory.findItem(live.uid)!.sealedAffixIds ?? []).includes(id))
          fails.push(`#${step}: 解封后仍在封存表里`);
      } else if (kind < 0.9) {
        const cost = reforgeCost(live);
        if (!cost) continue;
        const sealedBefore = (live.sealedAffixIds ?? []).map((id) => ({
          id,
          roll: live.affixes.find((a) => a.id === id)!.roll,
        }));
        const beforeStone = resources.spiritStone;
        const beforeDust = resources.dust;
        const beforeCount = live.reforgeCount ?? 0;
        const ok = reforgeEquipment(live.uid, true);
        if (!ok) continue;
        reforges += 1;
        const after = inventory.findItem(live.uid)!;
        if ((after.reforgeCount ?? 0) !== beforeCount + 1)
          fails.push(`#${step}: reforgeCount 未 +1`);
        const spentStone = toNum(beforeStone) - toNum(resources.spiritStone);
        if (Math.abs(spentStone - toNum(cost.stone)) > 1)
          fails.push(`#${step}: 重铸灵石 ${spentStone} ≠ 价目 ${toNum(cost.stone)}`);
        if (beforeDust - resources.dust !== cost.dust)
          fails.push(`#${step}: 重铸器灵尘 ${beforeDust - resources.dust} ≠ 价目 ${cost.dust}`);
        for (const sealed of sealedBefore) {
          const kept = after.affixes.find((a) => a.id === sealed.id);
          if (!kept) fails.push(`#${step}: 重铸弄丢封存 ${sealed.id}`);
          else if (kept.roll !== sealed.roll)
            fails.push(`#${step}: 重铸改了封存 ${sealed.id} 的掷点`);
        }
        if (after.affixes.length <= sealedBefore.length)
          fails.push(`#${step}: 重铸没有补出新词条（${after.affixes.length} 条）`);
      } else {
        inventory.sanitize();
      }
      for (const item of inventory.items) checkShape(item, `#${step} ${item.uid}`, fails);
      if (fails.length > 6) break;
    }

    expect(seals, "状态机没有走到封存 —— 守卫在空转").toBeGreaterThan(10);
    expect(reforges, "状态机没有走到重铸 —— 守卫在空转").toBeGreaterThan(20);
    expect(unseals, "状态机没有走到解封 —— 守卫在空转").toBeGreaterThan(5);
    expect(fails, fails.slice(0, 6).join("\n")).toEqual([]);
  });
});

describe("自动重铸 · 账目与停因", () => {
  beforeEach(resetForge);

  it("rolls 等于 reforgeCount 增量，灵石与器灵尘恰为逐次价目之和", () => {
    const r = mulberry32(991122);
    const inventory = useInventoryStore();
    const resources = useResourcesStore();
    const fails: string[] = [];
    let reachable = 0;
    let budgetStops = 0;

    for (let run = 0; run < 160; run += 1) {
      const item = freshItem(`u${run}`, r);
      inventory.items = [item];
      resources.spiritStone = gn(1e12);
      resources.dust = 1e9;
      const pool = reforgeAffixPool(item);
      const targets = [];
      for (let k = 0; k < 1 + Math.floor(r() * 2); k += 1) {
        const def =
          r() < 0.8 && pool.length > 0
            ? pool[Math.floor(r() * pool.length)]!
            : AFFIXES[Math.floor(r() * AFFIXES.length)]!;
        targets.push({ affixId: def.id, ...(r() < 0.5 ? { minRoll: r() } : {}) });
      }
      const maxRolls = 1 + Math.floor(r() * 6);
      const beforeStone = resources.spiritStone;
      const beforeDust = resources.dust;
      const beforeCount = item.reforgeCount ?? 0;
      const out = autoReforge(item.uid, targets, maxRolls);
      const after = inventory.findItem(item.uid)!;
      const label = `run=${run} q=${item.quality} n=${item.affixes.length} sealed=${(item.sealedAffixIds ?? []).length} max=${maxRolls} stop=${out.stop}`;
      if (out.rolls !== (after.reforgeCount ?? 0) - beforeCount)
        fails.push(`${label}: rolls=${out.rolls} ≠ reforgeCount 增量`);
      const spentStone = toNum(beforeStone) - toNum(resources.spiritStone);
      if (Math.abs(spentStone - toNum(out.stone)) > 1)
        fails.push(`${label}: 灵石账 ${spentStone} ≠ 报数 ${toNum(out.stone)}`);
      if (beforeDust - resources.dust !== out.dust)
        fails.push(`${label}: 尘账 ${beforeDust - resources.dust} ≠ 报数 ${out.dust}`);
      if (out.stop === "target") {
        reachable += 1;
        if (!refRoleMatches(after, targets)) fails.push(`${label}: 报 target 但当前词条未命中目标`);
      }
      if (out.stop === "budget") {
        budgetStops += 1;
        if (out.rolls !== maxRolls) fails.push(`${label}: budget 停法的 rolls 不是预算`);
      }
      if (out.stop === "unreachable" || out.stop === "frozen") {
        if (out.rolls !== 0 || out.dust !== 0 || !gte(gn(0), out.stone))
          fails.push(`${label}: 未洗却报了花费`);
      }
      if (out.stop === "unreachable") {
        if (refRoleMatches(after, targets)) fails.push(`${label}: 报 unreachable 但已有命中`);
        const ids = new Set(pool.map((a) => a.id));
        if (targets.some((t) => ids.has(t.affixId) && (t.minRoll ?? 0) < 1))
          fails.push(`${label}: 报 unreachable 但目标在真实池里且门槛可达`);
      }
      if (fails.length > 6) break;
    }

    expect(reachable, "160 组里一次都没洗到目标 —— 停因分类在空转").toBeGreaterThan(20);
    expect(budgetStops, "160 组里一次都没撞预算 —— 停因分类在空转").toBeGreaterThan(10);
    expect(fails, fails.slice(0, 6).join("\n")).toEqual([]);
  });
});

describe("词条池 · 重铸候选与引擎同口径", () => {
  it("封存项永不进池；池里每一条都过部位与品质门槛", () => {
    const r = mulberry32(7);
    const inventory = useInventoryStore();
    let checked = 0;
    for (let i = 0; i < 80; i += 1) {
      const item = freshItem(`p${i}`, r);
      inventory.items = [item];
      const template = equipmentTemplate(item.templateId)!;
      const quality = QUALITIES.find((q) => q.id === item.quality)!;
      const sealed = new Set(item.sealedAffixIds ?? []);
      const pool = reforgeAffixPool(item);
      for (const id of sealed) {
        expect(
          pool.some((a) => a.id === id),
          `封存 ${id} 不该出现在重铸池里`,
        ).toBe(false);
      }
      for (const def of pool) {
        if (def.slots !== undefined)
          expect(def.slots, `${def.id} 的部位与模板不符`).toContain(template.slot);
        if (def.minRank !== undefined)
          expect(quality.rank, `${def.id} 的品质门槛与这件不符`).toBeGreaterThanOrEqual(
            def.minRank,
          );
        checked += 1;
      }
    }
    expect(checked, "池子一条都没扫到 —— 判据在空转").toBeGreaterThan(100);
    expect(EQUIPMENT_TEMPLATES.length).toBeGreaterThan(1);
  });
});

describe("边界（已登记，不改产品）：重铸计入 upgrades，而文案写「强化装备」", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    useLoreStore();
    useDongfuStore();
    const res = useResourcesStore();
    res.spiritStone = gn(1e12);
    res.dust = 1e9;
  });

  /*
   * B20：这不是数值错误，是**同一枚计数器的两种说法**。
   * `core/reforge.ts` 成功重铸时 `track("upgrades")`；`data/counterText.ts` 把
   * upgrades 叫「淬炼装备」，而成就要 `a_up30` / 主线 `q_upgrade20` / 日课 `d_up`
   * 三处都写成「强化装备」。于是只重铸、从不强化的人也能推进这三处。
   * 本用例钉住的是「现状接线」：若哪天把 track 从重铸里拿走，它变红，
   * 提醒回来同步 B20 与那三处文案 —— 修复方向由 Lead 决定（改文案或改计数）。
   */
  it("一次成功重铸让 upgrades +1，并使「累计强化 30 次」的成就进度前进", () => {
    const inventory = useInventoryStore();
    inventory.items = [
      {
        uid: "edge",
        templateId: "w_zhuqing",
        quality: "excellent",
        tier: 3,
        level: 0,
        affixes: [
          { id: "atk1", roll: 0.5 },
          { id: "def1", roll: 0.5 },
        ],
        reforgeCount: 0,
      },
    ];
    const quests = useQuestsStore();
    const before = quests.counter("upgrades");
    expect(reforgeEquipment("edge", true), "前提：这次重铸要成功，否则本条在空转").toBe(true);
    expect(quests.counter("upgrades")).toBe(before + 1);
    const row = achievementProgressRows(ACHIEVEMENTS, {
      achieved: quests.achieved,
      counters: quests.counters,
      major: 5,
      maxQualityRank: 0,
    }).find((r) => r.def.id === "a_up30")!;
    expect(row.def.desc, "文案写的是「强化」").toContain("强化");
    expect(row.label, "而重铸也把它推进了 —— 文案与计数口径不一致").toBe("1 / 30");
  });
});
