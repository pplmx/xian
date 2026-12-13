/**
 * 装备实例 · 坏档修形的输入空间（F8 回归）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * `badSaveFuzz.spec` 守的是 `player.sanitize()` 的九个持久化字段；
 * `importCorruption.spec` 守的是**分片级**坏法（`items: "x"`、`equipped: 5`）。
 * 两者都到不了「`items` 是数组、但数组里的**每一件装备**字段烂了」这一层 ——
 * 而 `stores/inventory.ts` 的 `sanitize()` 以前只筛 uid / templateId，实例字段
 * （affixes / sealedAffixIds / level / tier / invested / reforgeCount）一个都不修。
 *
 * 输入空间：导入信封里的 `inventory.items[*]` 任意 JSON 形状。导入门槛
 * （`utils/storage.ts:736`）只校验 `data.player` 与 `data.game` 是对象，
 * `engine.start()` 的 `sanitizeOfflineInputs()` 会调 `inventory.sanitize()`；
 * 这是本仓明示支持的「接受半损坏档、由 sanitize 修成形」路径（F2 同口径）。
 *
 * 修形前可观察的四个面（旧行为，均为本轮实测）：
 *
 *   ① 形状面 `affixes:null` / `[null]` / `"x"`：
 *      `resolveEquipStats` 抛 `instance.affixes is not iterable`，
 *      `reforgeCost/sealCost/sealCapacity` 抛 `reading 'length'`。
 *      `InventoryView.vue:865` 的 `upgradeRows = computed(() => equipUpgrades(inventory))`
 *      是**行囊页渲染路径**，逐件 `equippablePower → resolveEquipStats` ——
 *      一进背包即白屏；重铸面板另走 `reforgeCost/reforgeAffixPool`。
 *   ② `sealedAffixIds: 5`：`new Set(5)` / `.length` 抛错，重铸面板崩；
 *      字符串或重复项则把重铸价按「幻影封存数」抬高。
 *   ③ 数值面 `level:-20`：`upgradeCost` 的 `(1 + level * 0.5)` 变负，
 *      `upgradeEquipmentAll` 一次从 -20 连强到 10，**倒赚 3411.45 灵石**
 *      （另 24 为一次性成就，不计入本条）；`level:1e9` 且无 invested 时
 *      `enhanceInvested` 按 level 逐级循环（1e5≈64ms、1e6≈458ms），分解/详情页卡死。
 *   ④ 读数面 `invested.dust:NaN` → `salvageOf().dust = NaN`，分解预告与回执印 NaN
 *      （实扣被资源账的有限数保护吞掉，未毒化存档，故只算读数不实）。
 *
 * 修复：`stores/inventory.ts` 的 `sanitize()` 逐件规范化（见该文件注释）。
 * 本文件在修复前除「合法件过修形不变」守卫外全红；修复后全绿。老档「没有 invested 时按标价补算、
 * 带折扣的旧档会多退一点」是 `core/salvage.ts` 文件头明写的既有边界，**不写成缺陷**，
 * 这里只钉住修形后的返还仍是有限非负数（见末条守卫）。
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { setActivePinia, createPinia } from "pinia";
import { bootStores, installStorage } from "@/test/specKit";
import { importSaveText } from "@/core/save";
import { sanitizeOfflineInputs } from "@/core/offline";
import { clearAllSave, dropPendingWrites } from "@/utils/storage";
import { useInventoryStore } from "@/stores/inventory";
import { useResourcesStore } from "@/stores/resources";
import { equipUpgrades } from "@/core/equipBest";
import { equipUpgradeCost, equipLevelCap, upgradeEquipmentAll } from "@/core/forge";
import { reforgeAffixPool, reforgeCost, sealCost } from "@/core/reforge";
import { salvageOf } from "@/core/salvage";
import { resolveEquipStats } from "@/core/equipGen";
import { AFFIXES } from "@/data/affixes";
import { gn, gnZero, toNum } from "@/utils/gnum";
import type { EquipmentInstance } from "@/types";

/** 一份包着坏 inventory 的合法信封（导入门槛只看 player/game 是对象） */
function envelope(items: unknown[]): string {
  return JSON.stringify({
    game: "xuanshu",
    version: 2,
    exportedAt: Date.now(),
    data: {
      game: { started: true },
      player: { major: 3 },
      inventory: { items, equipped: {}, pills: {}, artifacts: [], equippedArtifacts: [] },
    },
  });
}

const goodItem = (uid: string): EquipmentInstance => ({
  uid,
  templateId: "w_zhuqing",
  quality: "excellent",
  tier: 3,
  level: 2,
  affixes: [
    { id: "atk1", roll: 0.5 },
    { id: "def1", roll: 0.4 },
  ],
  sealedAffixIds: ["atk1"],
  invested: { dust: 12, stone: gn(345) },
  reforgeCount: 2,
});

function importAndSanitize(items: unknown[]): ReturnType<typeof useInventoryStore> {
  const err = importSaveText(envelope(items));
  expect(err, "这份坏档应当通过导入门槛（player/game 仍是对象）").toBeNull();
  bootStores();
  sanitizeOfflineInputs();
  return useInventoryStore();
}

beforeEach(() => {
  vi.unstubAllGlobals();
  installStorage();
  dropPendingWrites();
  clearAllSave();
  setActivePinia(createPinia());
});

describe("F8-A 形状面：修形后背包页/重铸面板不许抛", () => {
  it("affixes:null 的那一件：行囊页渲染路径与重铸/封存成本都可读", () => {
    const inv = importAndSanitize([
      { ...goodItem("bad-affixes"), affixes: null },
      goodItem("good"),
    ]);
    const item = inv.findItem("bad-affixes");
    expect(item, "修形应把这件修真，而不是整件丢掉").toBeDefined();
    expect(Array.isArray(item!.affixes), "affixes 应被修成数组").toBe(true);

    // 行囊页（InventoryView.vue:865）每次渲染都算这个 —— 以前在 affixes:null 上抛
    expect(() => equipUpgrades(inv), "行囊页渲染路径仍在抛错").not.toThrow();
    expect(() => resolveEquipStats(item!), "器评帖解析仍在抛错").not.toThrow();
    expect(() => reforgeCost(item!), "重铸价仍在抛错").not.toThrow();
    expect(() => sealCost(item!), "封存价仍在抛错").not.toThrow();
    expect(() => reforgeAffixPool(item!), "重铸候选池仍在抛错").not.toThrow();
  });

  it("affixes 里混进 null / 未知 id / NaN roll：只留可用词条，战力是有限数", () => {
    const inv = importAndSanitize([
      {
        ...goodItem("mixed"),
        affixes: [
          null,
          { id: "ghost", roll: 0.5 },
          { id: "atk1", roll: Number.NaN },
          { id: "def1", roll: 0.4 },
          { id: "def1", roll: 0.9 },
        ],
      },
    ]);
    const item = inv.findItem("mixed")!;
    expect(
      item.affixes.map((a) => a.id),
      "只该留下认识且不重复的 id",
    ).toEqual(["atk1", "def1"]);
    for (const a of item.affixes) {
      expect(Number.isFinite(a.roll), `${a.id} 的掷点不是有限数`).toBe(true);
      expect(a.roll).toBeGreaterThanOrEqual(0);
      expect(a.roll).toBeLessThanOrEqual(1);
    }
    const power = resolveEquipStats(item).flats;
    expect(Number.isFinite(toNum(power.attack))).toBe(true);
  });

  it("sealedAffixIds:5 / 字符串 / 重复 / 不在身的 id：修成 affixes 的子集", () => {
    const inv = importAndSanitize([
      { ...goodItem("seal-num"), sealedAffixIds: 5 },
      { ...goodItem("seal-bad"), sealedAffixIds: ["atk1", "atk1", "ghost", 7] },
    ]);
    for (const uid of ["seal-num", "seal-bad"]) {
      const item = inv.findItem(uid)!;
      const sealed = item.sealedAffixIds ?? [];
      expect(Array.isArray(sealed), `${uid} 的封存表应被修成数组`).toBe(true);
      expect(new Set(sealed).size, `${uid} 的封存表应去重`).toBe(sealed.length);
      for (const id of sealed) {
        expect(
          AFFIXES.some((a) => a.id === id),
          `${uid} 封存了不存在的 ${id}`,
        ).toBe(true);
        expect(
          item.affixes.some((a) => a.id === id),
          `${uid} 封存了不在身的 ${id}`,
        ).toBe(true);
      }
      expect(() => reforgeCost(item), `${uid} 重铸价仍在抛错`).not.toThrow();
      expect(() => reforgeAffixPool(item), `${uid} 重铸池仍在抛错`).not.toThrow();
    }
  });
});

describe("F8-B 数值面：坏档不许铸资源、不许冻结", () => {
  it("level:-20 的件：连强不能变成负花费（旧行为倒赚 3411.45 灵石）", () => {
    const inv = importAndSanitize([{ ...goodItem("neg"), level: -20 }]);
    const res = useResourcesStore();
    res.addSmall("dust", 1_000_000);
    res.$patch({ spiritStone: gnZero() });
    const item = inv.findItem("neg")!;
    expect(item.level, "负等级应被夹回非负").toBeGreaterThanOrEqual(0);

    const out = upgradeEquipmentAll("neg");
    expect(toNum(out.stone), "一次连强的灵石账不许为负（负即倒赚）").toBeGreaterThanOrEqual(0);
    expect(toNum(res.spiritStone), "灵石不该凭空变多").toBe(0);
  });

  it("level:1e9 / 字符串 level：修形后落在强化上限内且是整数", () => {
    const inv = importAndSanitize([
      { ...goodItem("huge"), level: 1e9 },
      { ...goodItem("str"), level: "3" },
    ]);
    const cap = equipLevelCap();
    for (const uid of ["huge", "str"]) {
      const item = inv.findItem(uid)!;
      expect(Number.isInteger(item.level), `${uid} 的等级应修成整数`).toBe(true);
      expect(item.level, `${uid} 的等级超过当前强化上限 ${cap}`).toBeLessThanOrEqual(cap);
      expect(item.level).toBeGreaterThanOrEqual(0);
      // 分解返还走 enhanceInvested：没有 invested 时会按 level 逐级累加，
      // 因此修形后这一步必须是有界的（旧档无 invested 是合法形态）。
      expect(() => salvageOf(item), `${uid} 的分解返还仍在按 level 死循环`).not.toThrow();
    }
  });

  it("tier:NaN 与 tier:0：修形后是正整数，重铸价不许为 0", () => {
    const inv = importAndSanitize([
      { ...goodItem("tier-nan"), tier: Number.NaN },
      { ...goodItem("tier-zero"), tier: 0 },
    ]);
    for (const uid of ["tier-nan", "tier-zero"]) {
      const item = inv.findItem(uid)!;
      expect(Number.isInteger(item.tier), `${uid} 的阶数应修成整数`).toBe(true);
      expect(item.tier, `${uid} 的阶数应至少为 1`).toBeGreaterThanOrEqual(1);
      const cost = reforgeCost(item)!;
      expect(toNum(cost.stone), `${uid} 的重铸价不该为 0（免费重铸）`).toBeGreaterThan(0);
    }
  });

  it("invested:NaN / invested 坏形：分解返还仍是有限非负数", () => {
    const inv = importAndSanitize([
      { ...goodItem("inv-nan"), invested: { dust: Number.NaN, stone: { m: Number.NaN, e: 0 } } },
      { ...goodItem("inv-str"), invested: "x" },
    ]);
    for (const uid of ["inv-nan", "inv-str"]) {
      const sal = salvageOf(inv.findItem(uid)!);
      expect(Number.isFinite(sal.dust), `${uid} 的分解器灵尘不是有限数`).toBe(true);
      expect(sal.dust).toBeGreaterThanOrEqual(0);
      const stone = toNum(sal.stone);
      expect(Number.isFinite(stone), `${uid} 的分解灵石不是有限数`).toBe(true);
      expect(stone).toBeGreaterThanOrEqual(0);
    }
  });

  it("（守卫）合法件过一遍修形不改身份：词条/封存/等级/投入/重铸次数原样", () => {
    const before = goodItem("good");
    const inv = importAndSanitize([before]);
    const after = inv.findItem("good")!;
    expect(after.affixes).toEqual(before.affixes);
    expect(after.sealedAffixIds).toEqual(before.sealedAffixIds);
    expect(after.level).toBe(before.level);
    expect(after.tier).toBe(before.tier);
    expect(after.reforgeCount).toBe(before.reforgeCount);
    expect(after.invested?.dust).toBe(before.invested!.dust);
    expect(toNum(after.invested!.stone)).toBeCloseTo(toNum(before.invested!.stone), 6);
    // 成本函数与合法件同源可读
    expect(equipUpgradeCost("good")).not.toBeNull();
  });
});
