/**
 * 历世 / 传承 · 归档的坏形状、继承的边界，与三张道历表（第七组 F26–F28 回归）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * 历世这条线的既有判据很密：`samsara.spec` 守阶位与宿慧折算；`reincarnationConfirm.spec`
 * 守转世交割（归零、带走、连点不重发、从哪一境都不抛）；`reincarnationPreviewFuzz`
 * （F17–F19）守预告与交割同源，并把 `vow` 的坏形状补进了 `player.sanitize`；
 * `lifeFootprint` / `lifePace` / `lifeLinggenSpread` / `lifeChronicle` 各自有纯函数判据。
 *
 * 它们都从**合法归档**出发。漏掉的是 `player.sanitize()` 对归档本身的态度：
 *
 * ```text
 *   reincarnation.lives   只判 Array.isArray，元素一个都不修
 *   reincarnation.bonds   同上（历世同行 / 宿缘重逢都读它）
 *   quests.petMoments     是持久化表，sanitize 从不碰它（titleMoments 修了、它没修）
 * ```
 *
 * 于是一份半损坏档（本仓明示接受、由 sanitize 修成形，口径同 F2 / FX-5 / FX-12）
 * 可以让三个消费面在渲染期抛错：
 *
 * ```text
 *   LegacyView.vue:1376        [...lives].sort((a,b) => b.index - a.index)
 *   LegacyView.vue:1378        .map(l => … l.themeId …)
 *   core/daoluService.ts:158   history.filter(r => stageIndex(r.stage) …)
 *   BondDialog.vue:389         STAGE_NAMES[r.stage] / r.name
 *   TitlesView.vue:771         quests.petMoments[def.id]
 *   ui/lifeChronicle.ts        Object.entries(petMoments) / Object.entries(titleMoments)
 * ```
 *
 * 本组补三件事：
 *
 *   ① 坏档进得来：`lives` / `bonds` / `petMoments` 的任意 JSON 形状，修形后每个
 *      留下的元素都必须是**可消费的对象**（消费字段可读），且三处消费面不抛；
 *   ② 不补造：没有记录的世、没有时刻的灵兽，修形后仍然没有 —— 不许编出 `at`、
 *      不许给灵兽补一个「第 1 世 · 0 岁」；
 *   ③ 合法归档逐字段不变，空缺栏合法。
 *
 * 另带一组传承边界：`heritageUses` / `peakMajor` / `trial` 的坏值只修形、不产生额外效果
 * （八个传承的轴必须有界平直，见 `data/heritage` 的红线）。
 *
 * ## 输入空间
 *
 * `lives`：`null / 数 / 串 / 数组 / 缺 index / index 为 0 或小数或非数 / 字段全坏`，
 * 叠加合法记录若干；`bonds`：同上 + `stage` / `ending` / `daoluId` 坏值；
 * `petMoments`：`null / 数组 / 数 / 串 / 值不是对象 / life=0 / age 非数`；
 * `heritageUses`：任意键值（未知 id、负数、小数、字符串、1e9）；
 * `peakMajor`：越界 / 负 / 非数。
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { installStorage, bootStores } from "@/test/specKit";
import { importSaveText } from "@/core/save";
import { clearAllSave, dropPendingWrites } from "@/utils/storage";
import { resetSaveReader } from "@/core/singleWriter";
import { usePlayerStore } from "@/stores/player";
import { useQuestsStore } from "@/stores/quests";
import { useInventoryStore } from "@/stores/inventory";
import { useLoreStore } from "@/stores/lore";
import { useCultivationStore } from "@/stores/cultivation";
import { buildLifeChronicle, chronicleLegacyCount } from "@/ui/lifeChronicle";
import { lifeFootprint } from "@/ui/lifeFootprint";
import { lifePace } from "@/ui/lifePace";
import { lifeLinggenSpread } from "@/ui/lifeLinggenSpread";
import { lifeEpitaph } from "@/core/lifeEpitaph";
import { codexMomentText } from "@/ui/codexMoment";
import { destinedCandidate } from "@/core/daoluService";
import { DAOLU, ENDING_NAMES, STAGE_NAMES, STAGE_ORDER } from "@/data/daolu";
import { MAX_MAJOR } from "@/data/realms";
import { HERITAGE_DEFS } from "@/data/heritage";
import {
  artifactSlotBonus,
  birthMajorFloor,
  carriesAllLore,
  craftGuaranteeCrafts,
  hasTalentChoiceBonus,
  keepsAllGongfa,
} from "@/core/heritageEffects";
import { activeLifeTrial, lifeTrialRules } from "@/core/lifeTrialService";
import { lifeForge } from "@/core/heritageForge";

/** 一份包着导入数据的合法信封（门槛只要求 data.player / data.game 是对象） */
function envelope(data: Record<string, unknown>): string {
  return JSON.stringify({ game: "xuanshu", version: 2, exportedAt: Date.now(), data });
}

/**
 * 走真实导入链路：envelope → importSaveText 落盘 → 重建 store 水合 → 启动那套 sanitize。
 *
 * 与 `importCorruption.spec` 同一条夹具：不是直接给 store 赋值，而是让
 * 「导入 → 落盘 → 水合 → 修形」四个环节都真的跑一遍。
 */
function importAndBoot(data: Record<string, unknown>): void {
  const err = importSaveText(envelope(data));
  expect(err, `导入被拒绝：${err ?? ""}`).toBeNull();
  bootStores();
  /** 与 `core/offline.ts` 的 sanitizeOfflineInputs 同口径、同顺序里与本组有关的那几个 */
  usePlayerStore().sanitize();
  useInventoryStore().sanitize();
  useLoreStore().sanitize();
  useCultivationStore().sanitize();
  useQuestsStore().sanitize();
}

/** 历世页/行年/名号页三个面的取数——任一抛错或读到坏值都算红 */
function readLegacySurfaces(): void {
  const player = usePlayerStore();
  const quests = useQuestsStore();
  const lives = player.reincarnation.lives;

  /* LegacyView 的 lifeRows 表达式：先按世序倒排，再逐行取回照 */
  const rows = [...lives].sort((a, b) => b.index - a.index);
  for (const record of rows) {
    expect(typeof record, "历世履历里留下了一个不是对象的元素").toBe("object");
    expect(lifeEpitaph(record), "回照读不出却抛了").toBeTypeOf("string");
  }
  lifeFootprint(lives);
  lifePace(lives);
  lifeLinggenSpread(lives);
  buildLifeChronicle({
    collectionMoments: quests.collectedMoment,
    titleMoments: quests.titleMoments,
    petMoments: quests.petMoments,
    lives,
    lifeNow: player.reincarnation.count + 1,
  });
  chronicleLegacyCount({
    collectionMoments: quests.collectedMoment,
    titleMoments: quests.titleMoments,
    petMoments: quests.petMoments,
    lives,
    lifeNow: player.reincarnation.count + 1,
  });

  /* 宿缘重逢：历练里每场 6% 概率走这一支 */
  for (const terrain of ["mountain", "forest"]) {
    destinedCandidate(player.reincarnation.bonds, [terrain], player.major);
  }

  /* BondDialog 的历世同行行：结局名与阶段名都要查得到 */
  for (const bond of player.reincarnation.bonds) {
    expect(typeof bond, "历世同行里留下了一个不是对象的元素").toBe("object");
    expect(STAGE_NAMES[bond.stage], `未知的历世同行阶段:${String(bond.stage)}`).toBeTypeOf(
      "string",
    );
    expect(ENDING_NAMES[bond.ending], `未知的历世同行结局:${String(bond.ending)}`).toBeTypeOf(
      "string",
    );
    expect(bond.name).toBeTypeOf("string");
    expect(Number.isFinite(bond.shared)).toBe(true);
  }

  /* 名号页的灵兽道历 */
  for (const id of quests.petCompanions) {
    codexMomentText(quests.petMoments[id]);
  }
}

describe("历世 · 坏档归档的形状与消费面", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    installStorage();
    dropPendingWrites();
    clearAllSave();
    resetSaveReader();
  });

  it("F26 坏档 lives:留下的一律是可消费对象,历世履历/行年/足迹不抛", () => {
    const goodLife = {
      index: 2,
      major: 3,
      realmLabel: "元婴大能",
      age: 88,
      themeId: "lt_lishi",
      themeResult: "done",
      insight: 12,
      trialId: null,
      at: 1_700_000_000_000,
      linggen: { gradeName: "真灵根", roots: [{ element: "fire", aptitude: 63 }] },
    };
    importAndBoot({
      game: { started: true },
      player: {
        major: 4,
        reincarnation: {
          count: 3,
          lives: [
            null,
            0,
            "先世",
            [],
            {},
            { index: 0 },
            { index: 1.5 },
            { index: "2" },
            { index: 7, realmLabel: 123, themeId: {}, themeResult: "nope", age: "x" },
            goodLife,
          ],
        },
      },
    });

    const lives = usePlayerStore().reincarnation.lives;
    expect(lives.length, "合法的那一世必须留下").toBeGreaterThanOrEqual(2);
    for (const record of lives) {
      expect(record && typeof record === "object" && !Array.isArray(record)).toBe(true);
      expect(Number.isInteger(record.index), `index 修完不是整数:${String(record.index)}`).toBe(
        true,
      );
      expect(record.index).toBeGreaterThanOrEqual(1);
      expect(record.realmLabel).toBeTypeOf("string");
      expect(Number.isFinite(record.age)).toBe(true);
      expect(record.themeId === null || typeof record.themeId === "string").toBe(true);
      expect([null, "done", "unfinished", "broken"]).toContain(record.themeResult);
      expect(Number.isFinite(record.insight)).toBe(true);
      expect(Number.isFinite(record.at)).toBe(true);
      expect(lifeEpitaph(record)).toBeTypeOf("string");
    }
    const kept = lives.find((l) => l.index === 2)!;
    expect(kept.major, "合法字段不该被清掉").toBe(3);
    expect(kept.realmLabel).toBe("元婴大能");
    expect(kept.themeResult).toBe("done");
    expect(kept.linggen?.gradeName).toBe("真灵根");

    expect(() => readLegacySurfaces()).not.toThrow();
  });

  it("F27 坏档 bonds:历世同行与宿缘重逢只认可消费的记录", () => {
    const daoluId = DAOLU[0]!.id;
    const goodBond = {
      daoluId,
      name: "青霓",
      stage: "pledged",
      ending: "perished",
      shared: 7,
    };
    importAndBoot({
      game: { started: true },
      player: {
        major: 3,
        reincarnation: {
          count: 2,
          bonds: [
            null,
            0,
            "同行",
            [],
            {},
            { daoluId: 42, stage: "pledged", ending: "perished", shared: 1 },
            { daoluId, stage: "nope", ending: "perished", shared: 1 },
            { daoluId, stage: "pledged", ending: "nope", shared: 1 },
            { daoluId, stage: "pledged", ending: "perished", shared: 1 },
            goodBond,
          ],
        },
      },
    });

    const bonds = usePlayerStore().reincarnation.bonds;
    expect(bonds, "合法的那一段同行必须留下").toHaveLength(2);
    for (const bond of bonds) {
      expect(bond && typeof bond === "object" && !Array.isArray(bond)).toBe(true);
      expect(bond.daoluId).toBeTypeOf("string");
      expect(STAGE_ORDER).toContain(bond.stage);
      expect(Object.keys(ENDING_NAMES)).toContain(bond.ending);
      expect(bond.name).toBeTypeOf("string");
      expect(Number.isFinite(bond.shared), "共历次数读不出").toBe(true);
      expect(bond.shared).toBeGreaterThanOrEqual(0);
    }
    const kept = bonds.find((b) => b.shared === 7)!;
    expect(kept).toMatchObject(goodBond);

    expect(() => readLegacySurfaces()).not.toThrow();
  });

  it("F28 坏档 petMoments:修成可索引的对象,名号页与行年都读得下去", () => {
    importAndBoot({
      game: { started: true },
      player: { major: 1 },
      quests: {
        petCompanions: ["pet_qingyu"],
        collections: { pet: ["pet_qingyu"] },
        petMoments: null,
      },
    });

    const quests = useQuestsStore();
    expect(quests.petMoments, "petMoments 没有修成对象").toEqual({});
    // 名号页第 771 行的取数：对象可索引，缺时刻时照实说「早年收录」
    expect(() => codexMomentText(quests.petMoments["pet_qingyu"])).not.toThrow();
    expect(codexMomentText(quests.petMoments["pet_qingyu"])).toBe("早年收录");

    /*
     * 不补造：修形只清坏值，不给这只灵兽编一个时刻 —— 与 titleMoments 同一口径。
     * 连「补一个第 1 世 · 0 岁」也判红。
     */
    expect(quests.petMoments).not.toHaveProperty("pet_qingyu");
    expect(() => readLegacySurfaces()).not.toThrow();
  });

  it("petMoments 里的坏值被丢、好值逐字段留下（不重排、不补造）", () => {
    importAndBoot({
      game: { started: true },
      player: { major: 1 },
      quests: {
        petCompanions: ["pet_qingyu", "pet_chihuoque"],
        petMoments: {
          pet_qingyu: { life: 2, age: 33 },
          pet_chihuoque: { life: 0, age: 9 },
          pet_unknown: { life: 1, age: 1 },
        },
      },
    });
    const quests = useQuestsStore();
    expect(quests.petMoments).toEqual({ pet_qingyu: { life: 2, age: 33 } });
  });

  it("合法归档逐字段不变：修形不是改档", () => {
    const lives = [
      {
        index: 1,
        major: 2,
        realmLabel: "金丹老祖",
        age: 120,
        themeId: "lt_lishi",
        themeResult: "unfinished",
        insight: 9,
        trialId: null,
        at: 1_700_000_000_000,
        linggen: { gradeName: "凡灵根", roots: [{ element: "water", aptitude: 40 }] },
      },
      {
        index: 2,
        major: 4,
        realmLabel: "化神真人",
        age: 300,
        themeId: null,
        themeResult: null,
        insight: 20,
        trialId: "lt_qingming",
        at: 1_700_100_000_000,
      },
    ];
    const bonds = [
      { daoluId: DAOLU[0]!.id, name: "青霓", stage: "daolv", ending: "accompanied", shared: 12 },
    ];
    importAndBoot({
      game: { started: true },
      player: {
        major: 5,
        reincarnation: {
          count: 2,
          lives,
          bonds,
          peakMajor: 9,
          heritageUses: { danxin: 2 },
        },
      },
      quests: {
        petCompanions: ["pet_qingyu"],
        petMoments: { pet_qingyu: { life: 3, age: 41 } },
      },
    });
    const player = usePlayerStore();
    expect(player.reincarnation.lives, "合法历世被改写了").toEqual(lives);
    expect(player.reincarnation.bonds, "合法历世同行被改写了").toEqual(bonds);
    expect(player.reincarnation.peakMajor).toBe(9);
    expect(useQuestsStore().petMoments).toEqual({ pet_qingyu: { life: 3, age: 41 } });
  });

  it("缺栏/空数组合法：没有历世就是没有，不编一行", () => {
    importAndBoot({ game: { started: true }, player: { major: 0 } });
    const player = usePlayerStore();
    expect(player.reincarnation.lives).toEqual([]);
    expect(player.reincarnation.bonds).toEqual([]);
    expect(useQuestsStore().petMoments).toEqual({});
    expect(() => readLegacySurfaces()).not.toThrow();
    expect(
      buildLifeChronicle({
        collectionMoments: {},
        titleMoments: {},
        petMoments: {},
        lives: [],
        lifeNow: 1,
      }),
    ).toEqual([]);
  });

  /*
   * 任意坏形状 × 三张归档表：不要求「修得像样」，只要求「修形跑得完、消费面不抛」。
   * 每个变体单独一条，坏法一眼看得见（与 importCorruption 的夹具同规）。
   */
  const NASTY_TABLES: { name: string; value: unknown }[] = [
    { name: "null", value: null },
    { name: "数字", value: 42 },
    { name: "字符串", value: "x" },
    { name: "布尔", value: true },
    { name: "空数组", value: [] },
    { name: "元素全垃圾的数组", value: [null, 0, "x", [], {}, true] },
    { name: "对象", value: { a: null, b: 1, c: "x" } },
  ];
  for (const variant of NASTY_TABLES) {
    it(`坏形状「${variant.name}」:修形不抛,消费面不抛`, () => {
      importAndBoot({
        game: { started: true },
        player: {
          major: 2,
          reincarnation: { count: 1, lives: variant.value, bonds: variant.value },
        },
        quests: { petCompanions: ["pet_qingyu"], petMoments: variant.value },
      });
      expect(() => readLegacySurfaces()).not.toThrow();
    });
  }
});

describe("传承 · 坏值只修形，八个轴仍然有界平直", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    installStorage();
    dropPendingWrites();
    clearAllSave();
    resetSaveReader();
  });

  it("heritageUses / peakMajor / trial 的坏值不放大也不锁死", () => {
    importAndBoot({
      game: { started: true },
      player: {
        major: 3,
        reincarnation: {
          count: 2,
          heritage: ["danxin", "dubu", "yuanying"],
          heritageUses: {
            danxin: 1e9,
            dubu: -3,
            yuanying: "7",
            nope: 5,
          },
          peakMajor: 1e9,
          trial: { trialId: "trial_removed", at: "x", paid: -5 },
        },
      },
    });
    const player = usePlayerStore();
    const uses = player.reincarnation.heritageUses;
    expect(uses.danxin, "浴火丹心每世上限 3 炉").toBe(3);
    expect(uses.dubu ?? 0, "负用量是坏值 → 丢掉（等于这一世还没用过）").toBe(0);
    expect(uses.yuanying, "字符串数字会被 Number 转成 7 再钳").toBe(1);
    expect(uses.nope, "未知传承 id 必须被丢").toBeUndefined();
    expect(player.reincarnation.peakMajor).toBeLessThanOrEqual(MAX_MAJOR);
    expect(player.reincarnation.peakMajor).toBeGreaterThanOrEqual(0);

    // 认不出的契 = 没有契：不生效、也不抛
    expect(activeLifeTrial()).toBeNull();
    expect(lifeTrialRules()).toBeUndefined();
    expect(lifeForge(player.major), "gate 2/3 都已锻过 —— 这一世没有新传承可悟").toBeNull();

    // 八个传承的效果各自有界：不许随次数/世数缩放
    const owned = player.reincarnation.heritage;
    expect([0, 1]).toContain(birthMajorFloor(owned));
    expect([0, 1]).toContain(artifactSlotBonus(owned));
    expect([0, 3]).toContain(craftGuaranteeCrafts(owned));
    expect(typeof hasTalentChoiceBonus(owned)).toBe("boolean");
    expect(typeof keepsAllGongfa(owned)).toBe("boolean");
    expect(typeof carriesAllLore(owned)).toBe("boolean");
    // 反空转：传承表本身不是空的，且每个 id 都能被查出来
    expect(HERITAGE_DEFS.length).toBeGreaterThanOrEqual(8);
    expect(new Set(player.reincarnation.heritage).size).toBe(owned.length);
  });
});
