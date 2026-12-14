/**
 * 法宝与器魂 · 坏档修形的输入空间
 *
 * ## 为什么补这一组
 *
 * 装备实例那一侧已有 `inventorySanitizeFuzz`（F8）：`stores/inventory.sanitize()`
 * 逐件把 affixes / level / tier / invested 修成形。而同一个 store 里的**法宝**、
 * 以及 `stores/endgame` 里的**器魂**，修形只做到「数组形状 + id 认得」这一层：
 *
 * ```text
 * stores/inventory.ts:147   artifacts = asArray(…, a => typeof a.defId === "string" && !!artifactDef)
 * stores/endgame.ts:240     souls     = asArray(…, s => typeof s.uid === "string")
 * ```
 *
 * 两者都只筛「是不是这一件」，数组元素**自己身上的字段**一个都不修。而它们都
 * 直接进结算：
 *
 * ```text
 * 法宝 level → artifactValue(def, level).passive → inventory.equipMods
 *            → player.finalStats（每一页都读）
 * 器魂 grade → soulModsFor(type, grade).mult → endgame.soulMods
 *            → player.celestialStats / soulOverview / SoulsView 排序
 * ```
 *
 * 本文件把「数组形状对、元素字段坏」这一层铺成输入空间，并钉住三件事：
 * 修形后不抛、结算读数是有限数、同一件法宝不能靠重复 id 拿两份被动。
 *
 * 导入门槛（`utils/storage.ts`）只校验 `data.player` / `data.game` 是对象；
 * `sanitizeOfflineInputs()` 是唯一修形口 —— 与 F2 / F8 / F26 同一条可达路径。
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { setActivePinia, createPinia } from "pinia";
import { bootStores, installStorage } from "@/test/specKit";
import { importSaveText } from "@/core/save";
import { sanitizeOfflineInputs } from "@/core/offline";
import { clearAllSave, dropPendingWrites } from "@/utils/storage";
import { useInventoryStore } from "@/stores/inventory";
import { useEndgameStore } from "@/stores/endgame";
import { usePlayerStore } from "@/stores/player";
import { soulMods, soulName, type SoulInstance } from "@/data/souls";
import { soulOverview } from "@/core/soulOverview";
import { artifactLevelLabel } from "@/data/artifacts";
import { toNum } from "@/utils/gnum";

function envelope(patch: { inventory?: unknown; endgame?: unknown; player?: unknown }): string {
  return JSON.stringify({
    game: "xuanshu",
    version: 2,
    exportedAt: Date.now(),
    data: {
      game: { started: true },
      player: patch.player ?? { major: 9 },
      inventory: patch.inventory ?? {
        items: [],
        equipped: {},
        pills: {},
        artifacts: [],
        equippedArtifacts: [],
      },
      endgame: patch.endgame ?? {},
    },
  });
}

function importAndSanitize(patch: { inventory?: unknown; endgame?: unknown; player?: unknown }) {
  const err = importSaveText(envelope(patch));
  expect(err, "这份坏档应当通过导入门槛（player/game 仍是对象）").toBeNull();
  bootStores();
  sanitizeOfflineInputs();
  return {
    inventory: useInventoryStore(),
    endgame: useEndgameStore(),
    player: usePlayerStore(),
  };
}

beforeEach(() => {
  vi.unstubAllGlobals();
  installStorage();
  dropPendingWrites();
  clearAllSave();
  setActivePinia(createPinia());
});

describe("法宝 · 祭炼等级的形状", () => {
  it("level 是对象/字符串/负数/超大数：修形后是有限非负整数，被动不出 NaN", () => {
    const { inventory, player } = importAndSanitize({
      inventory: {
        items: [],
        equipped: {},
        pills: {},
        artifacts: [
          { defId: "af_muyu", level: {} },
          { defId: "af_lihuo", level: "x" },
          { defId: "af_xuantian", level: -20 },
          { defId: "af_fuyao", level: 1e9 },
        ],
        equippedArtifacts: ["af_muyu", "af_lihuo", "af_xuantian", "af_fuyao"],
      },
      player: { major: 9 },
    });
    for (const art of inventory.artifacts) {
      expect(
        Number.isInteger(art.level) && art.level >= 0 && art.level <= 9,
        `法宝 ${art.defId} 的祭炼等级仍是 ${String(art.level)}`,
      ).toBe(true);
    }
    expect(inventory.artifacts.length, "四件合法法宝应全部留下").toBe(4);
    const passives = Object.values(inventory.equipMods);
    expect(
      passives.every((v) => v === undefined || Number.isFinite(v)),
      `法宝被动出现非有限值：${JSON.stringify(inventory.equipMods)}`,
    ).toBe(true);
    expect(
      Number.isFinite(toNum(player.finalStats.maxHp)) &&
        Number.isFinite(toNum(player.finalStats.attack)),
      `面板三维被法宝被动毒成非有限数：maxHp=${JSON.stringify(player.finalStats.maxHp)}`,
    ).toBe(true);
  });

  it("祭炼等级的读数：不出现 NaN 重", () => {
    for (const level of [undefined, {}, "x", -1, 1e9, Number.NaN]) {
      const text = artifactLevelLabel(level as number);
      expect(text, `artifactLevelLabel(${JSON.stringify(level)}) = ${text}`).not.toContain("NaN");
    }
  });
});

describe("法宝 · 同一件不许占两席（坏档重复 id）", () => {
  it("artifacts 重复 defId：修形后只留一件，被动不翻倍", () => {
    const single = importAndSanitize({
      inventory: {
        items: [],
        equipped: {},
        pills: {},
        artifacts: [{ defId: "af_muyu", level: 0 }],
        equippedArtifacts: ["af_muyu"],
      },
      player: { major: 9 },
    });
    const base = Number(single.inventory.equipMods.maxHpPct ?? 0);
    expect(base).toBeGreaterThan(0);

    const doubled = importAndSanitize({
      inventory: {
        items: [],
        equipped: {},
        pills: {},
        artifacts: [
          { defId: "af_muyu", level: 0 },
          { defId: "af_muyu", level: 0 },
        ],
        equippedArtifacts: ["af_muyu", "af_muyu"],
      },
      player: { major: 9 },
    });
    expect(doubled.inventory.artifacts.length, "同一件法宝在持有表里出现了两次").toBe(1);
    expect(doubled.inventory.equippedArtifacts, "同一件法宝在随身表里占了两席").toEqual([
      "af_muyu",
    ]);
    expect(
      Number(doubled.inventory.equipMods.maxHpPct ?? 0),
      "重复 id 让同一件法宝的被动被计了两遍",
    ).toBeCloseTo(base, 12);
  });
});

describe("器魂 · 元素字段的形状", () => {
  const badSouls: unknown[] = [
    { uid: "s1", type: "fengmang" }, // 缺 grade
    { uid: "s2", type: "gangdun", grade: "x" },
    { uid: "s3", type: "unknown-type", grade: 2 },
    { uid: "s4", type: "fanzhen", grade: 99 },
    { uid: "s5", type: "lianji", grade: -1, fromName: null },
  ];

  it("缺 grade / 非数 grade：修形后名字与词条都可读（不抛、不出 NaN）", () => {
    const { endgame } = importAndSanitize({
      endgame: { souls: badSouls, equippedSouls: ["s1", "s2"] },
      player: { major: 9 },
    });
    for (const soul of endgame.soulList) {
      expect(
        Number.isInteger(soul.grade) && soul.grade >= 0,
        `器魂 ${soul.uid} 的品阶仍是 ${String(soul.grade)}`,
      ).toBe(true);
    }
    expect(() => endgame.soulList.map((s) => soulName(s)), "器魂名在渲染期抛错").not.toThrow();
    expect(() => endgame.soulList.map((s) => soulMods(s)), "器魂词条在渲染期抛错").not.toThrow();
  });

  it("修形后装备中的器魂合计词条是有限数", () => {
    const { endgame } = importAndSanitize({
      endgame: { souls: badSouls, equippedSouls: ["s1", "s2", "s3"] },
      player: { major: 9 },
    });
    const mods = Object.values(endgame.soulMods);
    expect(
      mods.every((v) => v === undefined || Number.isFinite(v)),
      `器魂合计词条出现非有限值：${JSON.stringify(endgame.soulMods)}`,
    ).toBe(true);
  });

  it("器魂页卷首总账在坏档上也读得出来", () => {
    const { endgame } = importAndSanitize({
      endgame: { souls: badSouls, equippedSouls: ["s1"] },
      player: { major: 9 },
    });
    expect(() =>
      soulOverview({
        activeSouls: endgame.activeSouls,
        soulList: endgame.soulList,
        items: [],
        equippedUids: new Set<string>(),
        daoSource: 20,
      }),
    ).not.toThrow();
  });

  it("全合法器魂过修形后逐字不变（修形只清坏值，不补造）", () => {
    const good: SoulInstance = {
      uid: "ok",
      type: "gangdun",
      grade: 3,
      fromName: "玄铁冠",
    };
    const { endgame } = importAndSanitize({
      endgame: { souls: [good], equippedSouls: ["ok"] },
      player: { major: 9 },
    });
    expect(endgame.soulList).toEqual([good]);
    expect(endgame.equippedSouls).toEqual(["ok"]);
  });
});
