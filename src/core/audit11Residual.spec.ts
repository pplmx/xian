/**
 * 第十一轮审计（任务/成就/收藏/历世）残留：
 * D1 灵兽跨世清零、D2 结缘时刻两本账、D3 转世天赋记新世道历、
 * D4 旧档无时刻账目计数、D5 主线赏格预览按新境、D6 往生期间挂起引擎。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { readSource } from "@/test/readSource";
import { usePlayerStore } from "@/stores/player";
import { useQuestsStore } from "@/stores/quests";
import { useUiStore } from "@/stores/ui";
import { collect } from "./progress";
import { prepareReincarnation, confirmReincarnation } from "./reincarnation";
import { rollLinggen } from "./linggenGen";
import { RandomService, mulberry32 } from "@/utils/random";
import { PETS } from "@/data/pets";
import { START_AGE } from "@/data/constants";
import { chronicleLegacyCount } from "@/ui/lifeChronicle";
import { useCultivationStore } from "@/stores/cultivation";
import { syncLearnedGongfa } from "./gongfaService";

const petId = PETS[0]!.id;

function seedPlayer(): void {
  useUiStore();
  usePlayerStore().initCharacter("旧名", rollLinggen(new RandomService(mulberry32(11))));
}

describe("D1 灵兽随皮囊散去", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("rebirth 清掉 petId / 收录 / 相伴 / 时刻，旧兽不能再唤回", () => {
    seedPlayer();
    const player = usePlayerStore();
    const quests = useQuestsStore();
    player.age = 20;
    collect("pet", petId);
    expect(player.setPet(petId), "前提：结缘后可唤伴").toBeNull();
    player.rebirth(rollLinggen(new RandomService(mulberry32(12))));
    expect(player.petId, "灵兽槽未清").toBeNull();
    expect(quests.collections.pet, "收录表仍留着旧兽").toEqual([]);
    expect(quests.petCompanions, "相伴名录仍留着旧兽").toEqual([]);
    expect(quests.petMoments, "结缘时刻仍留着旧兽").toEqual({});
    expect(quests.collectedMoment[`pet:${petId}`], "图鉴道历仍留着旧兽").toBeUndefined();
    expect(quests.collectedAt[`pet:${petId}`], "新得时刻仍留着旧兽").toBeUndefined();
    expect(player.setPet(petId), "旧兽仍能被唤回").not.toBeNull();
  });
});

describe("D2 结缘时刻两本账对齐", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("收录即写 petMoments；首次唤伴不覆盖更早的收录时刻", () => {
    seedPlayer();
    const player = usePlayerStore();
    const quests = useQuestsStore();
    player.age = 20;
    collect("pet", petId);
    expect(quests.petMoments[petId], "收录时未同步结缘时刻").toEqual({ life: 1, age: 20 });
    player.age = 50;
    expect(player.setPet(petId)).toBeNull();
    expect(quests.petMoments[petId], "唤伴把结缘时刻改晚了").toEqual({ life: 1, age: 20 });
    expect(quests.collectedMoment[`pet:${petId}`]).toEqual({ life: 1, age: 20 });
  });
});

describe("B-backfill 旧档补账不编当前道历", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("syncLearnedGongfa 补录功法，但不写 collectedMoment", () => {
    seedPlayer();
    const quests = useQuestsStore();
    useCultivationStore().learn("m_taixuan");
    expect(syncLearnedGongfa(), "旧功法未补录").toBe(1);
    expect(quests.collections.gongfa).toContain("m_taixuan");
    expect(quests.collectedMoment["gongfa:m_taixuan"], "旧档补录写进了当前道历").toBeUndefined();
  });
});

describe("D3 转世所得天赋记在新世道历", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("confirm 后的 talent collectedMoment 指向新世/起始岁", () => {
    seedPlayer();
    const player = usePlayerStore();
    const quests = useQuestsStore();
    player.reincarnation = { ...player.reincarnation, count: 1 };
    player.age = 40;
    const view = prepareReincarnation();
    const id = view.talentChoices[0]!;
    confirmReincarnation(id, null, view.nameDraft);
    const moment = quests.collectedMoment[`talent:${id}`];
    expect(moment, "天赋未入图鉴").toBeDefined();
    expect(moment!.life, "天赋道历仍记在旧世").toBe(player.reincarnation.count + 1);
    expect(moment!.age).toBe(player.age);
    expect(player.age, "新世应从起始岁开始").toBe(START_AGE);
  });
});

describe("D4 旧档无时刻的账也计入「早年」", () => {
  it("owned 清单里缺时刻的条目计入 legacyCount", () => {
    const n = chronicleLegacyCount({
      collectionMoments: {},
      titleMoments: {},
      petMoments: {},
      lives: [],
      lifeNow: 1,
      owned: {
        collections: { pet: [petId], equip: ["w_zhuqing"] },
        titles: ["t_x"],
        pets: [petId],
      },
    });
    expect(n, "缺时刻的 4 笔未计入").toBe(4);
  });

  it("旧档缺早期记录时，灵根/足迹写最早可测世，不冒称第一世/首世", () => {
    const legacy = readSource("src/views/LegacyView.vue");
    expect(legacy).toContain("第 {{ linggenSpread.first?.index }} 世");
    expect(legacy).not.toContain("第一世 {{ linggenSpread.first?.average");
    const footprint = readSource("src/ui/lifeFootprint.ts");
    expect(footprint).not.toContain("比首世");
    expect(footprint).toContain("比起点深");
    const pace = readSource("src/ui/lifePace.ts");
    expect(pace).not.toContain("比首世");
    expect(pace).toContain("比起点");
  });

  it("LegacyView 把三份 owned 清单交给 chronicleLegacyCount", () => {
    const src = readSource("src/views/LegacyView.vue");
    expect(src).toContain("collections: quests.collections");
    expect(src).toContain("titles: quests.titlesOwned");
    expect(src).toContain("pets: quests.petCompanions");
  });
});

describe("D5/D6 主线预览层级与往生暂停", () => {
  it("首页主线赏格按目标境界折实，不再用当前层预览", () => {
    const home = readSource("src/views/HomeView.vue");
    expect(home).toContain("const mainRewardTier");
    expect(home).toContain("rewardTextAtTier(mainQuest.reward, mainRewardTier)");
    expect(home).toContain('cond.type === "realm"');
  });

  it("ReincarnationDialog 打开期间暂停引擎，且只恢复自己挂起的那一次", () => {
    const src = readSource("src/components/character/ReincarnationDialog.vue");
    expect(src).toContain("function syncDialogPause()");
    expect(src).toContain("engine.pause()");
    expect(src).toContain("pausedByDialog");
    expect(src).toContain("watch([view, () => ui.deathDialog], syncDialogPause");
  });
});
