/**
 * 形式化验证 · 第十一轮审计修复：D1–D4 / B-apex / B-backfill（PR / PM / NT / LC / AX / BK 组）
 *
 * ## 来源
 *
 * 第十一轮审计修了转世账、灵兽结缘时刻、天赋道历、旧账计数与日课旧档板块：
 *
 * ```text
 *   efd5e776  fix(samsara): 第十一轮审计 D1~D6
 *   D1        player.rebirth 调 quests.resetPetsForRebirth：转世后灵兽槽 / 收录 /
 *             相伴名录 / 结缘时刻 / 图鉴 pet:* 道历一起清；旧兽不能再被 setPet 唤回
 *   D2        quests.collect("pet") 即写 petMoments；recordPetCompanion 不覆盖更早的
 *             结缘时刻；sanitize 对「收录时刻 ↔ 结缘时刻」单向缺失时互相补齐
 *   D3        reincarnation.confirmReincarnation 把 collect("talent") 移到
 *             player.rebirth 之后：转世所得天赋的道历记在新世 / 起始岁
 *   D4        ui/lifeChronicle.chronicleLegacyCount 收 owned 三份清单，缺时刻的
 *             在册条目也计入「早年所得」；LegacyView 传三份 owned
 *   26790f37  fix(daily/achievement): D7 / B-apex
 *   B-apex    engineDailies.apexOfDaily 三态：显式 apex 布尔 > 旧档按 done 反推
 *             （d_soul → 满级板、d_break → 常规板）> 当下 atMaxRealm；checkDaily 与
 *             首页 dailyRowsOf 改读它
 *   191320ca  fix(codex): B-backfill
 *   B-backfill quests.collect / ownTitle 接受 null 时刻（旧档补录不写道历）；
 *             progress.collect(category, id, legacy) 的 legacy 传给 store；
 *             syncLearnedGongfa / seedLoreIfNeeded 的旧丹旧方 / checkStateAchievements
 *             的称号回填都传 legacy/null，新获得仍记当前道历
 * ```
 *
 * ## 方法
 *
 * 本组只做形式化与登记，不改产品源码。既有 `audit11Residual.spec.ts` /
 * `dailyBoardSwitch.spec.ts` 只给代表性回归样例；这里把六组命题扩成显式有限定义域
 * 全枚举 + 独立参考模型 / 真 Pinia 状态转移，共 16 条不变量：
 *
 * ```text
 *   PR-1 / PR-2  转世灵兽清零与旧兽拒绝（44 只灵兽 × 多重场景）
 *   PM-1 / PM-2  收纳即写结缘时刻、唤伴不覆盖更早时刻、幂等；PM-3 sanitize 双向补齐
 *   NT-1         转世所得每枚天赋记新世 / 起始岁，旧天赋与非天赋道历不动
 *   LC-1 / LC-2  chronicleLegacyCount 计入 owned 缺时刻条目；与年谱分区、LegacyView 接线
 *   AX-1 / AX-2 / AX-3  apexOfDaily 三态全枚举、sanitize 布尔保留、日课列表与结算同源
 *   BK-1 ~ BK-5  collect / ownTitle / progress.collect 的 null 语义与三条旧档补录入口
 * ```
 *
 * ## 定义域与边界
 *
 * - 枚举域都是显式声明的小集合（44 只灵兽、9 个日课 token、7 个图鉴类、29 枚称号等），
 *   每格都跑真实现并对独立参考模型；每个用例断言实际枚举数 ≥ 下限。
 * - D2 的 sanitize 只对仍在 `collections.pet` 里的灵兽做补齐；`petMoments` 仍先按
 *   `petCompanions` 剪枝 —— 不在相伴名录的孤儿结缘时刻不会反向补进图鉴（既有剪枝口径）。
 * - D1 的清零域是 `petId` / `collections.pet` / `petCompanions` / `petMoments` /
 *   `collectedMoment` 的 `pet:*` 键；`collectedAt` 的 `pet:*` 键留到下一次 sanitize
 *   才随 keptKeys 清掉，不在 D1 的清理字段清单里（见 docs 未证边界）。
 * - B-apex 旧档同时含 `d_soul` 与 `d_break` 时 `d_soul` 优先判满级板（注释的固定次序）；
 *   显式 `apex` 布尔总是压过 done 与当下状态。
 * - B-backfill 补录的 `collectedAt` 仍记写入时刻（图鉴「新得」界），「不写时刻」专指
 *   世界内道历 `collectedMoment` / `titleMoments`；旧档补录的 `lore.seeded` 路径以
 *   `seeded=true` 隔离，新档播种入门方子仍按新获得记当前道历。
 * - D3 规格只替换 `rerollMortalWorld`（与本命题无关的换界生成），并断言真转世流程里
 *   所有实际发出的天赋；抽取分布本身由既有判据守，不在本组重证。
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { readSource } from "@/test/readSource";
import { resetSaveReader } from "@/core/singleWriter";
import { usePlayerStore } from "@/stores/player";
import { useQuestsStore } from "@/stores/quests";
import { useUiStore } from "@/stores/ui";
import { useCultivationStore } from "@/stores/cultivation";
import { useInventoryStore } from "@/stores/inventory";
import { useLoreStore } from "@/stores/lore";
import { useResourcesStore } from "@/stores/resources";
import { PETS, petDef } from "@/data/pets";
import { TITLES, titleDef } from "@/data/titles";
import { PILLS, pillDef } from "@/data/pills";
import { GONGFA, gongfaDef } from "@/data/gongfa";
import { TALENTS, talentDef } from "@/data/talents";
import { EVENTS, eventDef } from "@/data/events";
import { ARTIFACTS, artifactDef } from "@/data/artifacts";
import { EQUIPMENT_TEMPLATES, equipmentTemplate } from "@/data/equipment";
import { ACHIEVEMENTS } from "@/data/achievements";
import { APEX_DAILY_SUBSTITUTE, DAILY_TASKS, MAIN_QUESTS, dailyTasksFor } from "@/data/quests";
import { apexOfDaily, dailyRowsOf, dailyStateOf } from "@/core/engineDailies";
import {
  collect as progressCollect,
  grantReward,
  track,
  checkStateAchievements,
} from "@/core/progress";
import { syncLearnedGongfa } from "@/core/gongfaService";
import { seedLoreIfNeeded } from "@/core/loreService";
import { prepareReincarnation, confirmReincarnation } from "@/core/reincarnation";
import { rollLinggen } from "@/core/linggenGen";
import { RandomService, mulberry32 } from "@/utils/random";
import { START_AGE } from "@/data/constants";
import { todayStr } from "@/utils/time";
import { buildLifeChronicle, chronicleLegacyCount, type ChronicleInput } from "@/ui/lifeChronicle";
import type { CodexMoment } from "@/ui/codexMoment";
import type { CollectionCategory } from "@/types";

/*
 * 转世流程会掷本世之界（生成门最多试 3 × 200 个种子）；D3 只关心天赋道历的写入次序，
 * 与换哪张地图无关。只把重掷换成直通，其余 reincarnation 逻辑仍跑真实现。
 */
vi.mock("@/core/mortalWorldService", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/core/mortalWorldService")>();
  return { ...mod, rerollMortalWorld: () => null };
});

const EQUIP_A = EQUIPMENT_TEMPLATES[0]!.id;
const PILL_A = PILLS[0]!.id;
const GONGFA_A = GONGFA[0]!.id;
const ARTIFACT_A = ARTIFACTS[0]!.id;
const EVENT_A = EVENTS[0]!.id;
const TALENT_A = TALENTS[0]!.id;
const TALENT_B = TALENTS[1]!.id;
const PET_A = PETS[0]!.id;
const PET_B = PETS[1]!.id;
const TITLE_A = TITLES[0]!.id;
const TITLE_B = TITLES[1]!.id;

/** 全部七类图鉴各取一个真实 id；来源数据缺失会在本组开头直接红。 */
const OTHER_COLLECTION_IDS: { cat: Exclude<CollectionCategory, "pet">; id: string }[] = [
  { cat: "equip", id: EQUIP_A },
  { cat: "gongfa", id: GONGFA_A },
  { cat: "pill", id: PILL_A },
  { cat: "artifact", id: ARTIFACT_A },
  { cat: "event", id: EVENT_A },
  { cat: "talent", id: TALENT_A },
];

/** 七个图鉴类各取两个真实 id —— BK-1 / BK-3 的跨类定义域。 */
const CATEGORY_SAMPLES: { cat: CollectionCategory; ids: [string, string] }[] = [
  { cat: "equip", ids: [EQUIPMENT_TEMPLATES[0]!.id, EQUIPMENT_TEMPLATES[1]!.id] },
  { cat: "gongfa", ids: [GONGFA[0]!.id, GONGFA[1]!.id] },
  { cat: "pill", ids: [PILLS[0]!.id, PILLS[1]!.id] },
  { cat: "artifact", ids: [ARTIFACTS[0]!.id, ARTIFACTS[1]!.id] },
  { cat: "pet", ids: [PETS[0]!.id, PETS[1]!.id] },
  { cat: "event", ids: [EVENTS[0]!.id, EVENTS[1]!.id] },
  { cat: "talent", ids: [TALENTS[0]!.id, TALENTS[1]!.id] },
];

function freshPinia(): void {
  setActivePinia(createPinia());
  resetSaveReader();
}

/** 真 Pinia + 已建号玩家；每个场景一份干净世界。 */
function freshWorld(seed = 1): {
  player: ReturnType<typeof usePlayerStore>;
  quests: ReturnType<typeof useQuestsStore>;
} {
  freshPinia();
  useUiStore();
  const player = usePlayerStore();
  player.initCharacter("探针", rollLinggen(new RandomService(mulberry32(seed))));
  const quests = useQuestsStore();
  return { player, quests };
}

function assertReferencesExist(): void {
  expect(petDef(PET_A), "PETS 样本失效").toBeDefined();
  expect(petDef(PET_B), "PETS 样本失效").toBeDefined();
  expect(titleDef(TITLE_A), "TITLES 样本失效").toBeDefined();
  expect(titleDef(TITLE_B), "TITLES 样本失效").toBeDefined();
  expect(pillDef(PILL_A), "PILLS 样本失效").toBeDefined();
  expect(gongfaDef(GONGFA_A), "GONGFA 样本失效").toBeDefined();
  expect(artifactDef(ARTIFACT_A), "ARTIFACTS 样本失效").toBeDefined();
  expect(eventDef(EVENT_A), "EVENTS 样本失效").toBeDefined();
  expect(talentDef(TALENT_A), "TALENTS 样本失效").toBeDefined();
  expect(talentDef(TALENT_B), "TALENTS 样本失效").toBeDefined();
  expect(equipmentTemplate(EQUIP_A), "EQUIPMENT_TEMPLATES 样本失效").toBeDefined();
  expect(PETS.length, "灵兽表过小").toBeGreaterThanOrEqual(40);
  expect(TITLES.length, "称号表过小").toBeGreaterThanOrEqual(25);
  expect(GONGFA.length, "功法表过小").toBeGreaterThanOrEqual(40);
  expect(PILLS.length, "丹药表过小").toBeGreaterThanOrEqual(70);
}

/**
 * 把 `quests.collections` 等字段重置为一份干净状态（PM-3 的矩阵复用同一只 Pinia）。
 */
function resetQuestState(quests: ReturnType<typeof useQuestsStore>): void {
  quests.collections = {
    equip: [],
    gongfa: [],
    pill: [],
    artifact: [],
    pet: [],
    event: [],
    talent: [],
  };
  quests.collectedAt = {};
  quests.collectedMoment = {};
  quests.titleMoments = {};
  quests.petMoments = {};
  quests.petCompanions = [];
  quests.titlesOwned = [];
  quests.achieved = [];
  quests.achievedTiers = {};
  quests.mainIdx = 0;
  quests.daily = { date: "", base: {}, done: [], doneTiers: {} };
  quests.counters = {};
  quests.lastCollectionViewAt = 1;
  quests.peakQualityRank = 0;
}

function nonPetKeys(map: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(map).filter(([key]) => !key.startsWith("pet:")));
}

function refSanitizeMoment(raw: unknown): CodexMoment | null {
  if (!raw || typeof raw !== "object") return null;
  const shaped = raw as { life?: unknown; age?: unknown };
  const life =
    typeof shaped.life === "number" && Number.isFinite(shaped.life) ? Math.max(0, shaped.life) : 0;
  const age =
    typeof shaped.age === "number" && Number.isFinite(shaped.age) ? Math.max(0, shaped.age) : 0;
  if (life < 1) return null;
  return { life: Math.floor(life), age: Math.floor(age) };
}

describe("不变量 PR：D1 转世灵兽清零与旧兽拒绝", () => {
  beforeEach(() => {
    assertReferencesExist();
  });

  it("PR-1：44 只灵兽单宠 + 5 组多宠 —— rebirth 清空五处灵兽账，其他图鉴与称号不动", () => {
    const failures: string[] = [];
    let checked = 0;

    const checkCleared = (
      label: string,
      world: ReturnType<typeof freshWorld>,
      petIds: string[],
    ) => {
      const { player, quests } = world;
      const moment: CodexMoment = { life: 1, age: 6 };
      for (const { cat, id } of OTHER_COLLECTION_IDS) {
        if (!quests.collect(cat, id, moment)) failures.push(`${label}：非灵兽图鉴 ${cat} 预置失败`);
      }
      if (!quests.ownTitle(TITLE_A, moment)) failures.push(`${label}：称号预置失败`);
      for (const petId of petIds) {
        if (!quests.collect("pet", petId, moment))
          failures.push(`${label}：灵兽 ${petId} 收录失败`);
      }
      if (petIds.length > 0 && player.setPet(petIds[petIds.length - 1]!) !== null) {
        failures.push(`${label}：灵兽 ${petIds[petIds.length - 1]} 唤伴失败`);
      }
      {
        const beforeOther: Record<string, string[]> = {};
        for (const { cat } of OTHER_COLLECTION_IDS) beforeOther[cat] = [...quests.collections[cat]];
        const beforeNonPet = nonPetKeys(quests.collectedMoment);
        const beforeNonPetAt = nonPetKeys(quests.collectedAt);
        const beforeTitles = [...quests.titlesOwned];
        const beforeTitleMoments = { ...quests.titleMoments };
        const beforeCounters = { ...quests.counters };

        player.rebirth(rollLinggen(new RandomService(mulberry32(900 + checked))));

        if (player.petId !== null) failures.push(`${label}：rebirth 后 petId 未清`);
        if (quests.collections.pet.length !== 0) failures.push(`${label}：collections.pet 未清`);
        if (quests.petCompanions.length !== 0) failures.push(`${label}：petCompanions 未清`);
        if (Object.keys(quests.petMoments).length !== 0) failures.push(`${label}：petMoments 未清`);
        const leftoverPet = Object.keys(quests.collectedMoment).filter((key) =>
          key.startsWith("pet:"),
        );
        if (leftoverPet.length !== 0) {
          failures.push(`${label}：collectedMoment 仍留 pet:* ${leftoverPet.join(",")}`);
        }
        for (const { cat } of OTHER_COLLECTION_IDS) {
          if (JSON.stringify(quests.collections[cat]) !== JSON.stringify(beforeOther[cat])) {
            failures.push(`${label}：其他图鉴类 ${cat} 被转世改动`);
          }
        }
        if (JSON.stringify(nonPetKeys(quests.collectedMoment)) !== JSON.stringify(beforeNonPet)) {
          failures.push(`${label}：非 pet 图鉴道历被转世改动`);
        }
        if (JSON.stringify(nonPetKeys(quests.collectedAt)) !== JSON.stringify(beforeNonPetAt)) {
          failures.push(`${label}：非 pet 收录时刻被转世改动`);
        }
        if (JSON.stringify(quests.titlesOwned) !== JSON.stringify(beforeTitles)) {
          failures.push(`${label}：titlesOwned 被转世改动`);
        }
        if (JSON.stringify(quests.titleMoments) !== JSON.stringify(beforeTitleMoments)) {
          failures.push(`${label}：titleMoments 被转世改动`);
        }
        if (JSON.stringify(quests.counters) !== JSON.stringify(beforeCounters)) {
          failures.push(`${label}：counters 被转世改动`);
        }
        if (Object.keys(beforeNonPet).length !== OTHER_COLLECTION_IDS.length) {
          failures.push(`${label}：非 pet 道历样本数量不对`);
        }
      }
      checked += 1;
    };

    for (let i = 0; i < PETS.length; i += 1) {
      const petId = PETS[i]!.id;
      const world = freshWorld(1000 + i);
      world.player.age = 20 + (i % 30);
      world.player.reincarnation = { ...world.player.reincarnation, count: i % 4 };
      checkCleared(`单宠 #${i} ${petId}`, world, [petId]);
    }
    for (const count of [0, 2, 5, 12, PETS.length]) {
      const world = freshWorld(2000 + count);
      world.player.age = 30;
      const petIds = PETS.slice(0, count).map((p) => p.id);
      checkCleared(`多宠 ${count}`, world, petIds);
    }

    expect(failures.slice(0, 20), `PR-1 失败 ${failures.length} 条`).toEqual([]);
    expect(checked, "PR-1 枚举规模下限：44 单宠 + 5 多宠").toBeGreaterThanOrEqual(49);
  });

  it("PR-2：44 只灵兽 —— 转世后旧兽与未收录兽均被 setPet 拒绝，重新结缘后可再唤", () => {
    const failures: string[] = [];
    let checked = 0;
    for (let i = 0; i < PETS.length; i += 1) {
      const petId = PETS[i]!.id;
      const other = PETS[(i + 7) % PETS.length]!.id;
      const world = freshWorld(3000 + i);
      const { player, quests } = world;
      player.age = 24;
      progressCollect("pet", petId);
      if (player.setPet(petId) !== null) {
        failures.push(`#${i}：前提唤伴 ${petId} 失败`);
        checked += 1;
        continue;
      }
      player.rebirth(rollLinggen(new RandomService(mulberry32(3500 + i))));

      const oldReason = player.setPet(petId);
      if (typeof oldReason !== "string" || oldReason.length === 0) {
        failures.push(`#${i}：转世后旧兽 ${petId} 未被拒绝或拒绝原因为空`);
      }
      if (player.petId !== null) failures.push(`#${i}：被拒的旧兽仍写进槽位`);
      if (quests.petCompanions.length !== 0 || Object.keys(quests.petMoments).length !== 0) {
        failures.push(`#${i}：被拒的旧兽改写了相伴册 / 时刻`);
      }
      if (player.setPet(null) !== null || player.petId !== null) {
        failures.push(`#${i}：暂别在转世后不生效`);
      }
      const otherReason = player.setPet(other);
      if (typeof otherReason !== "string" || otherReason.length === 0) {
        failures.push(`#${i}：未收录的 ${other} 未被拒绝`);
      }
      if (player.petId !== null) failures.push(`#${i}：未收录兽写进了槽位`);

      const newLife = player.reincarnation.count + 1;
      if (!quests.collect("pet", petId, { life: newLife, age: 33 })) {
        failures.push(`#${i}：转世后重新结缘 ${petId} 失败`);
      }
      if (player.setPet(petId) !== null) failures.push(`#${i}：重新结缘后唤伴 ${petId} 仍被拒`);
      if (player.petId !== petId) failures.push(`#${i}：重新结缘后槽位不是 ${petId}`);
      if (JSON.stringify(quests.petCompanions) !== JSON.stringify([petId])) {
        failures.push(`#${i}：重新结缘后相伴册不是单条 ${petId}`);
      }
      const moment = quests.petMoments[petId];
      if (!moment || moment.life !== newLife || moment.age !== 33) {
        failures.push(`#${i}：重新结缘时刻不是新世 33 岁`);
      }
      checked += 1;
    }
    expect(failures.slice(0, 20), `PR-2 失败 ${failures.length} 条`).toEqual([]);
    expect(checked, "PR-2 枚举规模下限：44 只灵兽").toBeGreaterThanOrEqual(44);
  });
});

describe("不变量 PM：D2 结缘时刻同源", () => {
  beforeEach(() => {
    assertReferencesExist();
  });

  it("PM-1：44 只灵兽 × 3 个玩家道历 —— collect(pet) 同时写 collectedMoment 与 petMoments，重复收录不改写", () => {
    const moments: CodexMoment[] = [
      { life: 1, age: 0 },
      { life: 2, age: 17 },
      { life: 5, age: 43 },
    ];
    const failures: string[] = [];
    let checked = 0;
    for (let i = 0; i < PETS.length; i += 1) {
      const petId = PETS[i]!.id;
      for (const moment of moments) {
        const world = freshWorld(4000 + checked);
        const { player, quests } = world;
        player.reincarnation = { ...player.reincarnation, count: moment.life - 1 };
        player.age = moment.age;
        progressCollect("pet", petId);
        const key = `pet:${petId}`;
        if (!quests.collections.pet.includes(petId)) failures.push(`#${i}：pet 未入收录`);
        if (JSON.stringify(quests.collectedMoment[key]) !== JSON.stringify(moment)) {
          failures.push(`#${i}：collectedMoment 时刻不对`);
        }
        if (JSON.stringify(quests.petMoments[petId]) !== JSON.stringify(moment)) {
          failures.push(`#${i}：petMoments 未随收录写入同一时刻`);
        }
        const before = JSON.stringify({
          c: quests.collections.pet,
          cm: quests.collectedMoment,
          pm: quests.petMoments,
        });
        player.reincarnation = { ...player.reincarnation, count: moment.life + 3 };
        player.age = moment.age + 20;
        progressCollect("pet", petId);
        const second = quests.collect("pet", petId, { life: 99, age: 99 });
        if (second !== false) failures.push(`#${i}：重复收录返回 true`);
        if (
          JSON.stringify({
            c: quests.collections.pet,
            cm: quests.collectedMoment,
            pm: quests.petMoments,
          }) !== before
        ) {
          failures.push(`#${i}：重复收录改写了时刻 / 收录表`);
        }
        checked += 1;
      }
    }
    expect(failures.slice(0, 20), `PM-1 失败 ${failures.length} 条`).toEqual([]);
    expect(checked, "PM-1 枚举规模下限：44 × 3").toBeGreaterThanOrEqual(132);
  });

  it("PM-2：44 只灵兽 × 三形态 —— recordPetCompanion 不覆盖更早时刻，setPet 不再把结缘时刻改晚", () => {
    const m1: CodexMoment = { life: 1, age: 8 };
    const m2: CodexMoment = { life: 3, age: 20 };
    const failures: string[] = [];
    let checked = 0;
    for (let i = 0; i < PETS.length; i += 1) {
      const petId = PETS[i]!.id;

      // 形态一：直接连记两次 —— 首记入册，二记不改时刻
      {
        freshPinia();
        const quests = useQuestsStore();
        quests.recordPetCompanion(petId, m1);
        quests.recordPetCompanion(petId, m2);
        if (JSON.stringify(quests.petCompanions) !== JSON.stringify([petId])) {
          failures.push(`#${i}：recordPetCompanion 重复记册`);
        }
        if (JSON.stringify(quests.petMoments[petId]) !== JSON.stringify(m1)) {
          failures.push(`#${i}：recordPetCompanion 覆盖了更早的结缘时刻`);
        }
        quests.recordPetCompanion("", m2);
        if (JSON.stringify(quests.petMoments[petId]) !== JSON.stringify(m1)) {
          failures.push(`#${i}：空 id 改写了时刻`);
        }
        checked += 1;
      }

      // 形态二：20 岁收录、50 岁才首次唤伴 —— 结缘时刻仍是 20 岁那一刻
      {
        const world = freshWorld(5000 + i);
        const { player, quests } = world;
        player.reincarnation = { ...player.reincarnation, count: 1 };
        player.age = 20;
        progressCollect("pet", petId);
        player.age = 50;
        if (player.setPet(petId) !== null) failures.push(`#${i}：前提唤伴失败`);
        if (JSON.stringify(quests.petMoments[petId]) !== JSON.stringify({ life: 2, age: 20 })) {
          failures.push(`#${i}：唤伴把收录时刻改晚了`);
        }
        if (
          JSON.stringify(quests.collectedMoment[`pet:${petId}`]) !==
          JSON.stringify({ life: 2, age: 20 })
        ) {
          failures.push(`#${i}：收录时刻被唤伴改写`);
        }
        if (JSON.stringify(quests.petCompanions) !== JSON.stringify([petId])) {
          failures.push(`#${i}：唤伴未入册`);
        }
        checked += 1;
      }

      // 形态三：旧档已有更早的 petMoments —— collect 与 setPet 都保留它，不覆写
      {
        const world = freshWorld(6000 + i);
        const { player, quests } = world;
        player.reincarnation = { ...player.reincarnation, count: 2 };
        player.age = 30;
        quests.petMoments = { [petId]: { life: 1, age: 10 } };
        progressCollect("pet", petId);
        if (
          JSON.stringify(quests.collectedMoment[`pet:${petId}`]) !==
          JSON.stringify({ life: 3, age: 30 })
        ) {
          failures.push(`#${i}：collect 未写当前收录时刻`);
        }
        if (JSON.stringify(quests.petMoments[petId]) !== JSON.stringify({ life: 1, age: 10 })) {
          failures.push(`#${i}：collect 覆盖了旧档更早的结缘时刻`);
        }
        if (player.setPet(petId) !== null) failures.push(`#${i}：前提唤伴失败`);
        if (JSON.stringify(quests.petMoments[petId]) !== JSON.stringify({ life: 1, age: 10 })) {
          failures.push(`#${i}：setPet 覆盖了旧档更早的结缘时刻`);
        }
        checked += 1;
      }
    }
    expect(failures.slice(0, 20), `PM-2 失败 ${failures.length} 条`).toEqual([]);
    expect(checked, "PM-2 枚举规模下限：44 × 3").toBeGreaterThanOrEqual(132);
  });

  it("PM-3：sanitize 双向补齐（576 格 + 8 未知 id 格）且二次修形不动", () => {
    freshPinia();
    const quests = useQuestsStore();
    const momentStates: { label: string; state: string; value: unknown }[] = [
      { label: "absent", state: "absent", value: undefined },
      { label: "valid1", state: "valid1", value: { life: 1, age: 20 } },
      { label: "valid2", state: "valid2", value: { life: 3, age: 33 } },
      { label: "life0", state: "life0", value: { life: 0, age: 20 } },
      { label: "badNumber", state: "badNumber", value: { life: "x", age: 20 } },
      { label: "ageClamped", state: "ageClamped", value: { life: 2, age: -5 } },
    ];
    const failures: string[] = [];
    let checked = 0;
    const pets = PETS.slice(0, 4).map((p) => p.id);

    for (const petId of pets) {
      for (const codex of momentStates) {
        for (const petState of momentStates) {
          for (const collected of [false, true]) {
            for (const companion of [false, true]) {
              resetQuestState(quests);
              const key = `pet:${petId}`;
              quests.collections = {
                equip: [EQUIP_A],
                gongfa: [],
                pill: [],
                artifact: [],
                pet: collected ? [petId] : [],
                event: [],
                talent: [],
              };
              quests.collectedMoment = {
                [`equip:${EQUIP_A}`]: { life: 2, age: 8 },
                ...(codex.state === "absent" ? {} : { [key]: codex.value as never }),
              };
              quests.petCompanions = companion ? [petId] : [];
              quests.petMoments =
                petState.state === "absent" ? {} : { [petId]: petState.value as never };
              quests.sanitize();

              // 独立参考：先按 companion 剪枝 petMoments；再按 keptKeys 修形 collectedMoment；
              // 最后对 collections.pet 里的 id 做「缺哪边补哪边」。
              const prunedPet = new Map<string, CodexMoment>();
              if (companion) {
                const m = refSanitizeMoment(petState.value);
                if (m) prunedPet.set(petId, m);
              }
              const expectedCodex = new Map<string, CodexMoment>();
              expectedCodex.set(`equip:${EQUIP_A}`, { life: 2, age: 8 });
              if (collected) {
                const m = refSanitizeMoment(codex.value);
                if (m) expectedCodex.set(key, m);
              }
              if (collected) {
                const fromCodex = expectedCodex.get(key);
                const fromPet = prunedPet.get(petId);
                if (fromCodex && !fromPet) prunedPet.set(petId, { ...fromCodex });
                if (fromPet && !fromCodex) expectedCodex.set(key, { ...fromPet });
              }
              const expectedPetMoments = Object.fromEntries(prunedPet.entries());
              const expectedCollectedMoment = Object.fromEntries(expectedCodex.entries());

              const actualPetMoments = JSON.parse(JSON.stringify(quests.petMoments));
              const actualCollectedMoment = JSON.parse(JSON.stringify(quests.collectedMoment));
              if (JSON.stringify(actualPetMoments) !== JSON.stringify(expectedPetMoments)) {
                failures.push(
                  `${petId}/${codex.label}/${petState.label}/c=${collected}/comp=${companion}：petMoments ${JSON.stringify(actualPetMoments)} ≠ ${JSON.stringify(expectedPetMoments)}`,
                );
              }
              if (
                JSON.stringify(actualCollectedMoment) !== JSON.stringify(expectedCollectedMoment)
              ) {
                failures.push(
                  `${petId}/${codex.label}/${petState.label}/c=${collected}/comp=${companion}：collectedMoment ${JSON.stringify(actualCollectedMoment)} ≠ ${JSON.stringify(expectedCollectedMoment)}`,
                );
              }
              if (JSON.stringify(quests.collections.equip) !== JSON.stringify([EQUIP_A])) {
                failures.push(`${petId}：其他图鉴类被 sanitize 改动`);
              }

              // 二次修形：相同相关字段、仍等于参考模型
              const snap1 = JSON.stringify({
                collections: quests.collections,
                companions: quests.petCompanions,
                petMoments: quests.petMoments,
                collectedMoment: quests.collectedMoment,
              });
              quests.sanitize();
              const snap2 = JSON.stringify({
                collections: quests.collections,
                companions: quests.petCompanions,
                petMoments: quests.petMoments,
                collectedMoment: quests.collectedMoment,
              });
              if (snap1 !== snap2) {
                failures.push(`${petId}/${codex.label}/${petState.label}：sanitize 非幂等`);
              }
              if (
                JSON.stringify(JSON.parse(JSON.stringify(quests.petMoments))) !==
                  JSON.stringify(expectedPetMoments) ||
                JSON.stringify(JSON.parse(JSON.stringify(quests.collectedMoment))) !==
                  JSON.stringify(expectedCollectedMoment)
              ) {
                failures.push(`${petId}/${codex.label}/${petState.label}：二次修形偏离参考`);
              }
              checked += 1;
            }
          }
        }
      }
    }

    // 未知 id：三张灵兽相关表都要被现有白名单修形丢掉
    for (const shape of [
      {
        collections: ["nope-pet"],
        companions: ["nope-pet"],
        petMoments: { "nope-pet": { life: 1, age: 2 } },
      },
      {
        collections: [PET_A, "nope-pet"],
        companions: ["nope-pet"],
        petMoments: { "nope-pet": { life: 1, age: 2 } },
      },
    ]) {
      for (const collected of [false, true]) {
        for (const companion of [false, true]) {
          resetQuestState(quests);
          quests.collections.pet = collected ? [...shape.collections] : [];
          quests.petCompanions = companion ? [...shape.companions] : [];
          quests.petMoments = { ...shape.petMoments } as never;
          quests.collectedMoment = {
            "pet:nope-pet": { life: 1, age: 2 },
            [`equip:${EQUIP_A}`]: { life: 1, age: 1 },
          };
          quests.collections.equip = [EQUIP_A];
          quests.sanitize();
          if (JSON.stringify(quests.collections.pet).includes("nope-pet"))
            failures.push("未知灵兽 id 留在了 collections.pet");
          if (JSON.stringify(quests.petCompanions).includes("nope-pet"))
            failures.push("未知灵兽 id 留在了 petCompanions");
          if (Object.keys(quests.petMoments).some((id) => id === "nope-pet"))
            failures.push("未知灵兽 id 留在了 petMoments");
          if (Object.keys(quests.collectedMoment).some((k) => k === "pet:nope-pet"))
            failures.push("未知灵兽 id 留在了 collectedMoment");
          checked += 1;
        }
      }
    }

    expect(failures.slice(0, 20), `PM-3 失败 ${failures.length} 条`).toEqual([]);
    expect(checked, "PM-3 枚举规模下限：4 × 6 × 6 × 2 × 2 + 8").toBeGreaterThanOrEqual(584);
  });
});

describe("不变量 NT：D3 转世天赋记新世道历", () => {
  beforeEach(() => {
    assertReferencesExist();
  });

  it("NT-1：32 格转世 —— 所有实际发出的天赋记新世/起始岁，旧天赋与旧档道历不动", () => {
    const oldCounts = [0, 1, 4, 9];
    const oldMajors = [0, 2, 4, 7];
    const oldAges = [17, 45];
    const failures: string[] = [];
    let checked = 0;
    let gainedTotal = 0;

    for (const oldCount of oldCounts) {
      for (const oldMajor of oldMajors) {
        for (const oldAge of oldAges) {
          const world = freshWorld(7000 + checked);
          const { player, quests } = world;
          player.reincarnation = {
            ...player.reincarnation,
            count: oldCount,
            talents: [TALENT_A, TALENT_B],
          };
          player.major = oldMajor;
          player.sub = 0;
          player.age = oldAge;
          quests.collections.talent = [TALENT_A, TALENT_B];
          quests.collections.equip = [EQUIP_A];
          const oldMoment = { life: oldCount + 1, age: oldAge };
          quests.collectedMoment = {
            [`talent:${TALENT_A}`]: oldMoment,
            [`talent:${TALENT_B}`]: oldMoment,
            [`equip:${EQUIP_A}`]: { life: 1, age: 2 },
          };

          const view = prepareReincarnation();
          const chosen = view.talentChoices[0] ?? null;
          const gained = [...view.extraTalents];
          if (chosen && view.talentChoices.includes(chosen)) gained.push(chosen);
          confirmReincarnation(chosen, null, view.nameDraft);

          const newLife = player.reincarnation.count + 1;
          if (player.reincarnation.count !== oldCount + 1) {
            failures.push(`c=${oldCount}：转世次数未 +1`);
          }
          if (player.age !== START_AGE)
            failures.push(`c=${oldCount}/m=${oldMajor}：年龄不是起始岁`);
          if (newLife === oldCount + 1) failures.push(`c=${oldCount}：新世号仍等于旧世号`);
          for (const id of gained) {
            const moment = quests.collectedMoment[`talent:${id}`];
            if (!moment || moment.life !== newLife || moment.age !== START_AGE) {
              failures.push(
                `c=${oldCount}/m=${oldMajor}/a=${oldAge}：天赋 ${id} 道历 ${JSON.stringify(moment)} ≠ 新世 ${newLife} / ${START_AGE}`,
              );
            }
            if (!quests.collections.talent.includes(id)) {
              failures.push(`c=${oldCount}/m=${oldMajor}：天赋 ${id} 未入图鉴`);
            }
            if (!player.reincarnation.talents.includes(id)) {
              failures.push(`c=${oldCount}/m=${oldMajor}：天赋 ${id} 未入宿慧`);
            }
            gainedTotal += 1;
          }
          if (
            JSON.stringify(quests.collectedMoment[`talent:${TALENT_A}`]) !==
            JSON.stringify(oldMoment)
          ) {
            failures.push(`c=${oldCount}：旧天赋 ${TALENT_A} 的道历被转世改动`);
          }
          if (
            JSON.stringify(quests.collectedMoment[`talent:${TALENT_B}`]) !==
            JSON.stringify(oldMoment)
          ) {
            failures.push(`c=${oldCount}：旧天赋 ${TALENT_B} 的道历被转世改动`);
          }
          if (
            JSON.stringify(quests.collectedMoment[`equip:${EQUIP_A}`]) !==
            JSON.stringify({ life: 1, age: 2 })
          ) {
            failures.push(`c=${oldCount}：非天赋图鉴道历被转世改动`);
          }
          if (gained.length === 0) failures.push(`c=${oldCount}/m=${oldMajor}：未发出任何天赋`);
          checked += 1;
        }
      }
    }

    const src = readSource("src/core/reincarnation.ts");
    const rebirthAt = src.indexOf("player.rebirth(view.nextLinggen);");
    const collectAt = src.indexOf('for (const id of gained) collect("talent", id);');
    if (rebirthAt < 0) failures.push("reincarnation.ts 缺少 player.rebirth 调用");
    if (collectAt < 0) failures.push("reincarnation.ts 缺少天赋 collect 调用");
    if (rebirthAt >= 0 && collectAt >= 0 && collectAt <= rebirthAt) {
      failures.push("天赋 collect 仍在 rebirth 之前（D3 次序回退）");
    }

    expect(failures.slice(0, 20), `NT-1 失败 ${failures.length} 条`).toEqual([]);
    expect(checked, "NT-1 枚举规模下限：4 历世 × 4 境界 × 2 年龄").toBeGreaterThanOrEqual(32);
    expect(gainedTotal, "NT-1 发出天赋总数下限").toBeGreaterThanOrEqual(32);
  });
});

describe("不变量 LC：D4 旧档缺时刻账目计数", () => {
  beforeEach(() => {
    assertReferencesExist();
  });

  it("LC-1：2,187 格矩阵 + 45 个坏值形 + 孤儿条目 —— chronicleLegacyCount 与参考公式逐格相等", () => {
    const collectionEntries = [
      { cat: "equip", id: EQUIP_A },
      { cat: "pill", id: PILL_A },
      { cat: "pet", id: PET_A },
    ];
    const titleEntries = [TITLE_A, TITLE_B];
    const petEntries = [PET_A, PET_B];
    const stateNames = ["missing", "valid", "invalid"] as const;
    const failures: string[] = [];
    let checked = 0;

    // 3^7 = 2,187：collection 3 条 + title 2 条 + pet 2 条，每条三态
    const totalEntries = collectionEntries.length + titleEntries.length + petEntries.length;
    const combos = 3 ** totalEntries;
    for (let code = 0; code < combos; code += 1) {
      let n = code;
      const ownedCollections: Record<string, string[]> = { equip: [], pill: [], pet: [] };
      const ownedTitles: string[] = [];
      const ownedPets: string[] = [];
      const collectionMoments: Record<string, unknown> = {};
      const titleMoments: Record<string, unknown> = {};
      const petMoments: Record<string, unknown> = {};
      let expected = 0;
      for (let idx = 0; idx < totalEntries; idx += 1) {
        const state = stateNames[n % 3]!;
        n = Math.floor(n / 3);
        if (state !== "valid") expected += 1;
        const moment =
          state === "valid"
            ? { life: 1 + (idx % 3), age: 4 + idx }
            : state === "missing"
              ? undefined
              : idx % 2 === 0
                ? { life: 0, age: 4 }
                : null;
        if (idx < collectionEntries.length) {
          const entry = collectionEntries[idx]!;
          ownedCollections[entry.cat]!.push(entry.id);
          if (state !== "missing") collectionMoments[`${entry.cat}:${entry.id}`] = moment;
        } else if (idx < collectionEntries.length + titleEntries.length) {
          const id = titleEntries[idx - collectionEntries.length]!;
          ownedTitles.push(id);
          if (state !== "missing") titleMoments[id] = moment;
        } else {
          const id = petEntries[idx - collectionEntries.length - titleEntries.length]!;
          ownedPets.push(id);
          if (state !== "missing") petMoments[id] = moment;
        }
      }
      const actual = chronicleLegacyCount({
        collectionMoments: collectionMoments as never,
        titleMoments: titleMoments as never,
        petMoments: petMoments as never,
        lives: [],
        lifeNow: 1,
        owned: {
          collections: ownedCollections,
          titles: ownedTitles,
          pets: ownedPets,
        },
      });
      if (actual !== expected) {
        failures.push(`LC-1 code=${code}：count ${actual} ≠ ${expected}`);
      }
      checked += 1;
    }

    // 坏值形态：三张表 × 14 个值；owned 条目在表里「有键」时只计一次
    const shapes: { label: string; value: unknown }[] = [
      { label: "undefined", value: undefined },
      { label: "null", value: null },
      { label: "zero", value: 0 },
      { label: "string", value: "bad" },
      { label: "array", value: [] },
      { label: "emptyObject", value: {} },
      { label: "life0", value: { life: 0, age: 1 } },
      { label: "lifeNeg", value: { life: -1, age: 1 } },
      { label: "ageNeg", value: { life: 1, age: -1 } },
      { label: "lifeNaN", value: { life: Number.NaN, age: 1 } },
      { label: "ageInf", value: { life: 1, age: Number.POSITIVE_INFINITY } },
      { label: "missingAge", value: { life: 1 } },
      { label: "fraction", value: { life: 1.9, age: 4.9 } },
      { label: "valid", value: { life: 3, age: 0 } },
    ];
    const refValid = (value: unknown): boolean => {
      if (!value || typeof value !== "object") return false;
      const v = value as { life?: unknown; age?: unknown };
      if (typeof v.life !== "number" || !Number.isFinite(v.life)) return false;
      if (typeof v.age !== "number" || !Number.isFinite(v.age)) return false;
      return Math.trunc(v.life) >= 1 && Math.trunc(v.age) >= 0;
    };
    for (const shape of shapes) {
      for (const kind of ["collection", "title", "pet"] as const) {
        const collectionMoments: Record<string, unknown> = {};
        const titleMoments: Record<string, unknown> = {};
        const petMoments: Record<string, unknown> = {};
        const ownedEntry: ChronicleInput["owned"] = {
          collections: kind === "collection" ? { equip: [EQUIP_A] } : {},
          titles: kind === "title" ? [TITLE_A] : [],
          pets: kind === "pet" ? [PET_A] : [],
        };
        if (kind === "collection") collectionMoments[`equip:${EQUIP_A}`] = shape.value;
        if (kind === "title") titleMoments[TITLE_A] = shape.value;
        if (kind === "pet") petMoments[PET_A] = shape.value;
        const actual = chronicleLegacyCount({
          collectionMoments: collectionMoments as never,
          titleMoments: titleMoments as never,
          petMoments: petMoments as never,
          lives: [],
          lifeNow: 1,
          owned: ownedEntry,
        });
        const expected = refValid(shape.value) ? 0 : 1;
        if (actual !== expected) {
          failures.push(`${shape.label}/${kind}：count ${actual} ≠ ${expected}`);
        }
        checked += 1;
      }
    }

    // 孤儿坏值（不在 owned 里）+ 无 owned 口径：只数表内坏值、不数表外缺键
    const orphanInput = {
      collectionMoments: {
        [`equip:${EQUIP_A}`]: { life: 1, age: 2 },
        "equip:ghost": null,
        "pill:ghost": { life: 0, age: 1 },
      },
      titleMoments: {
        [TITLE_A]: { life: 2, age: 3 },
        [TITLE_B]: { life: 1, age: -1 },
      },
      petMoments: {
        [PET_A]: undefined,
        [PET_B]: { life: 1, age: 2 },
      },
      lives: [],
      lifeNow: 1,
    };
    const orphanExpected = 4;
    if (chronicleLegacyCount(orphanInput as never) !== orphanExpected) {
      failures.push("孤儿坏值计数不对");
    }
    checked += 1;
    const ownedExpected = 4 + 3; // 缺失 3 笔 owned（collection/title/pet 各一）
    const ownedInput = {
      ...orphanInput,
      owned: {
        collections: { equip: [EQUIP_A, "ghost-own"] },
        titles: [TITLE_A, "ghost-title"],
        pets: [PET_A, "ghost-pet"],
      },
    };
    if (chronicleLegacyCount(ownedInput as never) !== ownedExpected) {
      failures.push("owned 缺键计数不对");
    }
    checked += 1;

    expect(failures.slice(0, 20), `LC-1 失败 ${failures.length} 条`).toEqual([]);
    expect(checked, "LC-1 枚举规模下限：2,187 + 42 + 2").toBeGreaterThanOrEqual(2231);
  });

  it("LC-2：2,187 格真 Pinia 分区 —— 旧账数 + 年谱行数 = 在册笔数；LegacyView 交三份 owned", () => {
    freshPinia();
    const quests = useQuestsStore();
    const failures: string[] = [];
    let checked = 0;
    const stateNames = ["missing", "valid", "invalid"] as const;

    // 七笔在册账：图鉴 equip / pill / pet、称号 2、灵兽相伴 2（PETS[0] 同时在图鉴与相伴册）
    const titles = [TITLE_A, TITLE_B];
    const pets = [PET_A, PET_B];
    const combos = 3 ** 7;
    for (let code = 0; code < combos; code += 1) {
      let n = code;
      const states = stateNames.map(() => "missing");
      for (let i = 0; i < 7; i += 1) {
        states[i] = stateNames[n % 3]!;
        n = Math.floor(n / 3);
      }
      const [equipState, pillState, petCodexState, title0State, title1State, petAState, petBState] =
        states as (typeof stateNames)[number][];
      const momentOf = (state: (typeof stateNames)[number], idx: number) =>
        state === "valid"
          ? { life: 1 + (idx % 2), age: 5 + idx * 3 }
          : state === "invalid"
            ? { life: 0, age: 2 }
            : undefined;
      const setIf = (obj: Record<string, unknown>, key: string, value: unknown, state: string) => {
        if (state !== "missing") obj[key] = value;
      };
      const collectedMoment: Record<string, unknown> = {};
      const titleMoments: Record<string, unknown> = {};
      const petMoments: Record<string, unknown> = {};
      setIf(collectedMoment, `equip:${EQUIP_A}`, momentOf(equipState!, 0), equipState!);
      setIf(collectedMoment, `pill:${PILL_A}`, momentOf(pillState!, 1), pillState!);
      setIf(collectedMoment, `pet:${PET_A}`, momentOf(petCodexState!, 2), petCodexState!);
      setIf(titleMoments, TITLE_A, momentOf(title0State!, 3), title0State!);
      setIf(titleMoments, TITLE_B, momentOf(title1State!, 4), title1State!);
      setIf(petMoments, PET_A, momentOf(petAState!, 5), petAState!);
      setIf(petMoments, PET_B, momentOf(petBState!, 6), petBState!);

      quests.collections = {
        equip: [EQUIP_A],
        gongfa: [],
        pill: [PILL_A],
        artifact: [],
        pet: [PET_A],
        event: [],
        talent: [],
      };
      quests.titlesOwned = [...titles];
      quests.petCompanions = [...pets];
      quests.collectedMoment = collectedMoment as never;
      quests.titleMoments = titleMoments as never;
      quests.petMoments = petMoments as never;

      const validCount = states.filter((s) => s === "valid").length;
      const expectedLegacy = 7 - validCount;
      const legacy = chronicleLegacyCount({
        collectionMoments: quests.collectedMoment,
        titleMoments: quests.titleMoments,
        petMoments: quests.petMoments,
        lives: [],
        lifeNow: 1,
        owned: {
          collections: quests.collections,
          titles: quests.titlesOwned,
          pets: quests.petCompanions,
        },
      });
      if (legacy !== expectedLegacy) {
        failures.push(`code=${code}：legacy ${legacy} ≠ ${expectedLegacy}`);
      }
      const rows = buildLifeChronicle({
        collectionMoments: quests.collectedMoment,
        titleMoments: quests.titleMoments,
        petMoments: quests.petMoments,
        lives: [],
        lifeNow: 1,
      }).filter((row) => row.kind !== "life");
      if (rows.length !== validCount) {
        failures.push(`code=${code}：年谱行 ${rows.length} ≠ 有效时刻 ${validCount}`);
      }
      if (legacy + rows.length !== 7) {
        failures.push(`code=${code}：分区不闭合 legacy+rows=${legacy + rows.length} ≠ 7`);
      }
      const withoutOwned = chronicleLegacyCount({
        collectionMoments: quests.collectedMoment,
        titleMoments: quests.titleMoments,
        petMoments: quests.petMoments,
        lives: [],
        lifeNow: 1,
      });
      const invalidPresent = states.filter((s) => s === "invalid").length;
      if (withoutOwned !== invalidPresent) {
        failures.push(`code=${code}：无 owned 口径 ${withoutOwned} ≠ 表内坏值 ${invalidPresent}`);
      }
      checked += 1;
    }

    const legacyView = readSource("src/views/LegacyView.vue");
    const wiringChecks = [
      "chronicleLegacyCount({",
      "collections: quests.collections",
      "titles: quests.titlesOwned",
      "pets: quests.petCompanions",
    ];
    let wiringHits = 0;
    for (const snippet of wiringChecks) {
      if (legacyView.includes(snippet)) wiringHits += 1;
      else failures.push(`LegacyView 缺少接线片段：${snippet}`);
    }

    expect(failures.slice(0, 20), `LC-2 失败 ${failures.length} 条`).toEqual([]);
    expect(checked, "LC-2 枚举规模下限：3^7").toBeGreaterThanOrEqual(2187);
    expect(wiringHits, "LegacyView 三份 owned 接线检查数").toBeGreaterThanOrEqual(4);
  });
});

describe("不变量 AX：B-apex 当日板块三态", () => {
  beforeEach(() => {
    assertReferencesExist();
  });

  it("AX-1：9 个日课 token 的全部 512 个子集 × 2 atMaxRealm × 3 apex 态 = 3,072 格", () => {
    const ids = [...DAILY_TASKS.map((t) => t.id), APEX_DAILY_SUBSTITUTE.id];
    const subsets: string[][] = [];
    for (let mask = 0; mask < 1 << ids.length; mask += 1) {
      subsets.push(ids.filter((_, idx) => (mask & (1 << idx)) !== 0));
    }
    const failures: string[] = [];
    let checked = 0;
    let explicitTrue = 0;
    let explicitFalse = 0;
    let legacySoul = 0;
    let legacyBreak = 0;
    let legacyBoth = 0;
    let fallbackTrue = 0;
    let fallbackFalse = 0;
    for (const apex of [undefined, false, true] as const) {
      for (const done of subsets) {
        for (const atMax of [false, true]) {
          const daily = apex === undefined ? { done } : { done, apex };
          const got = apexOfDaily(daily, atMax);
          const hasSoul = done.includes("d_soul");
          const hasBreak = done.includes("d_break");
          const expected = apex !== undefined ? apex : hasSoul ? true : hasBreak ? false : atMax;
          if (got !== expected) {
            failures.push(
              `apex=${String(apex)} done=${done.join(",")} atMax=${atMax}：${got} ≠ ${expected}`,
            );
          }
          if (apex === true) explicitTrue += 1;
          else if (apex === false) explicitFalse += 1;
          else if (hasSoul) {
            legacySoul += 1;
            if (hasBreak) legacyBoth += 1;
          } else if (hasBreak) legacyBreak += 1;
          else if (atMax) fallbackTrue += 1;
          else fallbackFalse += 1;
          checked += 1;
        }
      }
    }
    expect(failures.slice(0, 20), `AX-1 失败 ${failures.length} 条`).toEqual([]);
    expect(checked, "AX-1 枚举规模下限：512 × 2 × 3").toBeGreaterThanOrEqual(3072);
    expect(explicitTrue, "显式 true 格数").toBe(1024);
    expect(explicitFalse, "显式 false 格数").toBe(1024);
    expect(legacySoul, "旧档 d_soul 反推格数").toBeGreaterThanOrEqual(512);
    expect(legacyBoth, "同时含 d_soul/d_break 的优先格数").toBeGreaterThanOrEqual(256);
    expect(legacyBreak, "旧档仅 d_break 反推格数").toBeGreaterThanOrEqual(256);
    expect(fallbackTrue, "回退 atMaxRealm=true 格数").toBeGreaterThanOrEqual(128);
    expect(fallbackFalse, "回退 atMaxRealm=false 格数").toBeGreaterThanOrEqual(128);
  });

  it("AX-2：sanitize 只保留 boolean apex，坏值丢弃后回退旧档反推（80 格）", () => {
    freshPinia();
    const quests = useQuestsStore();
    const apexValues: { label: string; value: unknown }[] = [
      { label: "true", value: true },
      { label: "false", value: false },
      { label: "undefined", value: undefined },
      { label: "null", value: null },
      { label: "zero", value: 0 },
      { label: "one", value: 1 },
      { label: "strTrue", value: "true" },
      { label: "strFalse", value: "false" },
      { label: "object", value: {} },
      { label: "array", value: [] },
    ];
    const doneShapes = [[], ["d_break"], ["d_soul"], ["d_soul", "d_break"]];
    const failures: string[] = [];
    let checked = 0;
    for (const { label, value } of apexValues) {
      for (const done of doneShapes) {
        for (const atMax of [false, true]) {
          resetQuestState(quests);
          quests.daily = {
            date: "2026-01-01",
            base: {},
            done: [...done],
            apex: value as never,
            doneTiers: {},
          };
          quests.sanitize();
          const isBool = typeof value === "boolean";
          if (isBool) {
            if (quests.daily.apex !== value) {
              failures.push(`${label}/${done.join(",")}：boolean apex 未保留`);
            }
          } else if (quests.daily.apex !== undefined) {
            failures.push(`${label}/${done.join(",")}：非 boolean apex 未丢弃`);
          }
          const expected = isBool
            ? (value as boolean)
            : done.includes("d_soul")
              ? true
              : done.includes("d_break")
                ? false
                : atMax;
          const got = apexOfDaily(quests.daily, atMax);
          if (got !== expected) {
            failures.push(`${label}/${done.join(",")}/atMax=${atMax}：${got} ≠ ${expected}`);
          }
          checked += 1;
        }
      }
    }
    expect(failures.slice(0, 20), `AX-2 失败 ${failures.length} 条`).toEqual([]);
    expect(checked, "AX-2 枚举规模下限：10 × 4 × 2").toBeGreaterThanOrEqual(80);
  });

  it("AX-3：日课列表 1,024 格按 apexOfDaily 选板；两处旧档错位结算不误领；源码同源", () => {
    const ids = [...DAILY_TASKS.map((t) => t.id), APEX_DAILY_SUBSTITUTE.id];
    const subsets: string[][] = [];
    for (let mask = 0; mask < 1 << ids.length; mask += 1) {
      subsets.push(ids.filter((_, idx) => (mask & (1 << idx)) !== 0));
    }
    const failures: string[] = [];
    let checked = 0;
    let differs = 0;
    for (const done of subsets) {
      for (const atMax of [false, true]) {
        const daily = { date: "2026-01-01", base: {}, done };
        const inferred = apexOfDaily(daily, atMax);
        const rows = dailyRowsOf(dailyStateOf(daily), {}, inferred);
        const expectedIds = dailyTasksFor(inferred)
          .map((t) => t.id)
          .sort();
        const gotIds = rows.map((r) => r.id).sort();
        if (JSON.stringify(gotIds) !== JSON.stringify(expectedIds)) {
          failures.push(`done=${done.join(",")}/atMax=${atMax}：列表板不对`);
        }
        if (rows.some((r) => r.id === APEX_DAILY_SUBSTITUTE.id) !== inferred) {
          failures.push(`done=${done.join(",")}/atMax=${atMax}：d_soul 出现与板块不符`);
        }
        if (rows.some((r) => r.id === "d_break") !== !inferred) {
          failures.push(`done=${done.join(",")}/atMax=${atMax}：d_break 出现与板块不符`);
        }
        if (rows.length !== 8) failures.push(`done=${done.join(",")}：日课行数不是 8`);
        if (inferred !== atMax) differs += 1;
        checked += 1;
      }
    }
    expect(differs, "旧档反推与当下状态不同的格数下限").toBeGreaterThanOrEqual(384);

    // 真结算：checkDaily 必须读 apexOfDaily 而不是 daily.apex ?? atMaxRealm
    {
      const world = freshWorld(8100);
      const { player, quests } = world;
      player.major = 20;
      player.sub = 9;
      // 隔离奖励通道：成就与主线都已结算完，唯一可能改 wudao 的只剩 checkDaily 的日课赏
      quests.achieved = ACHIEVEMENTS.map((a) => a.id);
      quests.mainIdx = MAIN_QUESTS.length;
      quests.counters = { soulsRefined: 1 };
      quests.daily = { date: todayStr(), base: {}, done: ["d_break"], doneTiers: {} };
      const beforeWudao = useResourcesStore().wudao;
      track("kills", 1);
      if (JSON.stringify(quests.daily.done) !== JSON.stringify(["d_break"])) {
        failures.push(`满级旧档 d_break 板被误判：done=${JSON.stringify(quests.daily.done)}`);
      }
      if (useResourcesStore().wudao !== beforeWudao) {
        failures.push("满级旧档 d_break 板仍结算了 d_soul 的赏");
      }
      checked += 1;
    }
    {
      const world = freshWorld(8200);
      const { player, quests } = world;
      player.major = 0;
      player.sub = 0;
      quests.achieved = ACHIEVEMENTS.map((a) => a.id);
      quests.mainIdx = MAIN_QUESTS.length;
      quests.counters = { breakthroughs: 5 };
      quests.daily = { date: todayStr(), base: {}, done: ["d_soul"], doneTiers: {} };
      const beforeWudao = useResourcesStore().wudao;
      track("kills", 1);
      if (JSON.stringify(quests.daily.done) !== JSON.stringify(["d_soul"])) {
        failures.push(`非满级旧档 d_soul 板被误判：done=${JSON.stringify(quests.daily.done)}`);
      }
      if (useResourcesStore().wudao !== beforeWudao) {
        failures.push("非满级旧档 d_soul 板仍结算了 d_break 的赏");
      }
      checked += 1;
    }

    const home = readSource("src/views/HomeView.vue");
    const progress = readSource("src/core/progress.ts");
    if (!home.includes("apexOfDaily(quests.daily, player.atMaxRealm)")) {
      failures.push("首页日课未读 apexOfDaily");
    }
    if (!progress.includes("apexOfDaily(quests.daily, usePlayerStore().atMaxRealm)")) {
      failures.push("checkDaily 未读 apexOfDaily");
    }
    if (/quests\.daily\.apex\s*\?\?/.test(home) || /quests\.daily\.apex\s*\?\?/.test(progress)) {
      failures.push("旧式 daily.apex ?? atMaxRealm 仍在");
    }
    checked += 2;

    expect(failures.slice(0, 20), `AX-3 失败 ${failures.length} 条`).toEqual([]);
    expect(checked, "AX-3 枚举规模下限：1,024 列表格 + 2 结算 + 2 源码").toBeGreaterThanOrEqual(
      1028,
    );
  });
});

describe("不变量 BK：B-backfill 旧档补录不写道历", () => {
  beforeEach(() => {
    assertReferencesExist();
  });

  it("BK-1：7 个图鉴类 × 2 id × 3 时刻 = 42 格 —— null 不写道历、非 null 写当前时刻、重复收录不改写", () => {
    const moments: (CodexMoment | null)[] = [null, { life: 1, age: 20 }, { life: 4, age: 37 }];
    const failures: string[] = [];
    let checked = 0;
    for (const { cat, ids } of CATEGORY_SAMPLES) {
      for (const id of ids) {
        for (const moment of moments) {
          freshPinia();
          const quests = useQuestsStore();
          const key = `${cat}:${id}`;
          if (quests.collect(cat, id, moment) !== true) failures.push(`${key}：首次收录返回 false`);
          if (!quests.collections[cat].includes(id)) failures.push(`${key}：未进收录表`);
          if (!(quests.collectedAt[key]! > 0)) failures.push(`${key}：未记 collectedAt`);
          if (moment === null) {
            if (key in quests.collectedMoment)
              failures.push(`${key}：legacy 补录写了 collectedMoment`);
            if (cat === "pet" && id in quests.petMoments) {
              failures.push(`${key}：legacy 补录写了 petMoments`);
            }
          } else {
            if (JSON.stringify(quests.collectedMoment[key]) !== JSON.stringify(moment)) {
              failures.push(`${key}：已收录条目未写当前道历`);
            }
            if (cat === "pet" && JSON.stringify(quests.petMoments[id]) !== JSON.stringify(moment)) {
              failures.push(`${key}：灵兽收录未同写 petMoments`);
            }
          }
          if (cat !== "pet" && Object.keys(quests.petMoments).length !== 0) {
            failures.push(`${key}：非灵兽收录写了 petMoments`);
          }
          const before = JSON.stringify({
            c: quests.collections[cat],
            cm: quests.collectedMoment,
            pm: quests.petMoments,
          });
          if (quests.collect(cat, id, { life: 9, age: 99 }) !== false) {
            failures.push(`${key}：重复收录返回 true`);
          }
          if (
            JSON.stringify({
              c: quests.collections[cat],
              cm: quests.collectedMoment,
              pm: quests.petMoments,
            }) !== before
          ) {
            failures.push(`${key}：重复收录改写时刻`);
          }
          checked += 1;
        }
      }
    }

    // 旧档补录为 null 时若该键已有真实时刻，不擦也不覆盖
    for (const { cat, ids } of CATEGORY_SAMPLES) {
      for (const id of ids) {
        freshPinia();
        const quests = useQuestsStore();
        const key = `${cat}:${id}`;
        const existing = { life: 2, age: 11 };
        quests.collectedMoment = { [key]: existing };
        if (cat === "pet") quests.petMoments = { [id]: existing };
        if (quests.collect(cat, id, null) !== true) failures.push(`${key}：旧档补录返回 false`);
        if (JSON.stringify(quests.collectedMoment[key]) !== JSON.stringify(existing)) {
          failures.push(`${key}：legacy 补录擦掉了已有 collectedMoment`);
        }
        if (cat === "pet" && JSON.stringify(quests.petMoments[id]) !== JSON.stringify(existing)) {
          failures.push(`${key}：legacy 补录擦掉了已有 petMoments`);
        }
        checked += 1;
      }
    }

    expect(failures.slice(0, 20), `BK-1 失败 ${failures.length} 条`).toEqual([]);
    expect(checked, "BK-1 枚举规模下限：7×2×3 + 7×2").toBeGreaterThanOrEqual(56);
  });

  it("BK-2：29 枚称号 × 6 情形 = 174 格 —— ownTitle(null) 不写时刻，已有称号的时刻不被改写", () => {
    freshPinia();
    const quests = useQuestsStore();
    const oldMoment: CodexMoment = { life: 1, age: 7 };
    const newMoment: CodexMoment = { life: 3, age: 22 };
    const failures: string[] = [];
    let checked = 0;
    for (const title of TITLES) {
      const id = title.id;

      resetQuestState(quests);
      if (quests.ownTitle(id, null) !== true) failures.push(`${id}：absent+null 返回 false`);
      if (!quests.titlesOwned.includes(id)) failures.push(`${id}：absent+null 未入册`);
      if (id in quests.titleMoments) failures.push(`${id}：absent+null 写了时刻`);
      checked += 1;

      resetQuestState(quests);
      if (quests.ownTitle(id, newMoment) !== true) failures.push(`${id}：absent+moment 返回 false`);
      if (JSON.stringify(quests.titleMoments[id]) !== JSON.stringify(newMoment)) {
        failures.push(`${id}：absent+moment 未写时刻`);
      }
      checked += 1;

      resetQuestState(quests);
      quests.titlesOwned = [id];
      quests.titleMoments = { [id]: oldMoment };
      if (quests.ownTitle(id, null) !== false) failures.push(`${id}：已有+null 返回 true`);
      if (JSON.stringify(quests.titleMoments[id]) !== JSON.stringify(oldMoment)) {
        failures.push(`${id}：已有+null 改写了时刻`);
      }
      if (JSON.stringify(quests.titlesOwned) !== JSON.stringify([id])) {
        failures.push(`${id}：已有+null 重复入册`);
      }
      checked += 1;

      resetQuestState(quests);
      quests.titlesOwned = [id];
      quests.titleMoments = { [id]: oldMoment };
      if (quests.ownTitle(id, newMoment) !== false) failures.push(`${id}：已有+moment 返回 true`);
      if (JSON.stringify(quests.titleMoments[id]) !== JSON.stringify(oldMoment)) {
        failures.push(`${id}：已有+moment 覆盖了旧时刻`);
      }
      checked += 1;

      resetQuestState(quests);
      quests.titlesOwned = [id];
      if (quests.ownTitle(id, newMoment) !== false)
        failures.push(`${id}：缺时刻已有+moment 返回 true`);
      if (id in quests.titleMoments) failures.push(`${id}：缺时刻已有+moment 补造了时刻`);
      checked += 1;

      resetQuestState(quests);
      quests.titlesOwned = [id];
      if (quests.ownTitle(id, null) !== false) failures.push(`${id}：缺时刻已有+null 返回 true`);
      if (id in quests.titleMoments) failures.push(`${id}：缺时刻已有+null 写了时刻`);
      checked += 1;
    }
    expect(failures.slice(0, 20), `BK-2 失败 ${failures.length} 条`).toEqual([]);
    expect(checked, "BK-2 枚举规模下限：29 × 6").toBeGreaterThanOrEqual(174);
  });

  it("BK-3：progress.collect 的 legacy 开关（7 类 × 2 id × 3 玩家道历 × 3 模式 = 126 格）", () => {
    const world = freshWorld(8500);
    const { player, quests } = world;
    const playerStates = [
      { count: 0, age: 0 },
      { count: 2, age: 23 },
      { count: 7, age: 41.9 },
    ];
    const modes = [
      { label: "legacy=true", legacy: true as boolean | undefined },
      { label: "legacy=false", legacy: false as boolean | undefined },
      { label: "default", legacy: undefined as boolean | undefined },
    ];
    const failures: string[] = [];
    let checked = 0;
    for (const { cat, ids } of CATEGORY_SAMPLES) {
      for (const id of ids) {
        for (const state of playerStates) {
          for (const mode of modes) {
            resetQuestState(quests);
            player.reincarnation = { ...player.reincarnation, count: state.count };
            player.age = state.age;
            const key = `${cat}:${id}`;
            if (mode.legacy === undefined) progressCollect(cat, id);
            else progressCollect(cat, id, mode.legacy);
            const isLegacy = mode.legacy === true;
            if (!quests.collections[cat].includes(id)) failures.push(`${key}：未收录`);
            if (!(quests.collectedAt[key]! > 0)) failures.push(`${key}：无 collectedAt`);
            if (isLegacy) {
              if (key in quests.collectedMoment)
                failures.push(`${key}：legacy 写了 collectedMoment`);
              if (cat === "pet" && id in quests.petMoments) {
                failures.push(`${key}：legacy 写了 petMoments`);
              }
            } else {
              const expected = { life: state.count + 1, age: Math.floor(state.age) };
              if (JSON.stringify(quests.collectedMoment[key]) !== JSON.stringify(expected)) {
                failures.push(
                  `${key}/${mode.label}：道历 ${JSON.stringify(quests.collectedMoment[key])} ≠ ${JSON.stringify(expected)}`,
                );
              }
              if (
                cat === "pet" &&
                JSON.stringify(quests.petMoments[id]) !== JSON.stringify(expected)
              ) {
                failures.push(`${key}/${mode.label}：petMoments 不同源`);
              }
            }
            checked += 1;
          }
        }
      }
    }
    expect(failures.slice(0, 20), `BK-3 失败 ${failures.length} 条`).toEqual([]);
    expect(checked, "BK-3 枚举规模下限：7 × 2 × 3 × 3").toBeGreaterThanOrEqual(126);
  });

  it("BK-4：旧档物品补录 —— syncLearnedGongfa 92 格 + seedLoreIfNeeded 旧丹 99 / 旧方 77 格不写道历", () => {
    const failures: string[] = [];
    let checked = 0;

    for (const gongfa of GONGFA) {
      freshPinia();
      const quests = useQuestsStore();
      useCultivationStore().learned = { [gongfa.id]: 1 };
      const repaired = syncLearnedGongfa();
      if (repaired !== 1) failures.push(`功法 ${gongfa.id}：补录数 ${repaired} ≠ 1`);
      if (!quests.collections.gongfa.includes(gongfa.id)) {
        failures.push(`功法 ${gongfa.id}：未补入图鉴`);
      }
      if (`gongfa:${gongfa.id}` in quests.collectedMoment) {
        failures.push(`功法 ${gongfa.id}：旧档补录写进了当前道历`);
      }
      if (syncLearnedGongfa() !== 0) failures.push(`功法 ${gongfa.id}：二次补录不幂等`);
      checked += 1;
    }

    for (const pill of PILLS) {
      freshPinia();
      const quests = useQuestsStore();
      const lore = useLoreStore();
      lore.seeded = true;
      useInventoryStore().pills = { [pill.id]: 1 };
      const beforeCount = Object.keys(quests.collections.pill).length;
      seedLoreIfNeeded();
      if (!quests.collections.pill.includes(pill.id)) {
        failures.push(`旧丹 ${pill.id}：未补入丹方录`);
      }
      if (`pill:${pill.id}` in quests.collectedMoment) {
        failures.push(`旧丹 ${pill.id}：旧档补录写进了当前道历`);
      }
      if (Object.keys(quests.collections.pill).length !== beforeCount + 1) {
        failures.push(`旧丹 ${pill.id}：补录多收了别的丹`);
      }
      checked += 1;
    }

    for (const pill of PILLS.filter((p) => p.recipe)) {
      freshPinia();
      const quests = useQuestsStore();
      const lore = useLoreStore();
      lore.seeded = true;
      lore.recipeLore = { [pill.id]: 0.5 };
      seedLoreIfNeeded();
      if (!quests.collections.pill.includes(pill.id)) {
        failures.push(`旧方 ${pill.id}：未补入丹方录`);
      }
      if (`pill:${pill.id}` in quests.collectedMoment) {
        failures.push(`旧方 ${pill.id}：旧档补录写进了当前道历`);
      }
      checked += 1;
    }

    // 已收录且带真实时刻的丹不被旧档补录擦除
    for (const pill of PILLS.slice(0, 4)) {
      freshPinia();
      const quests = useQuestsStore();
      const lore = useLoreStore();
      lore.seeded = true;
      useInventoryStore().pills = { [pill.id]: 1 };
      quests.collections.pill = [pill.id];
      quests.collectedMoment = { [`pill:${pill.id}`]: { life: 2, age: 9 } };
      seedLoreIfNeeded();
      if (
        JSON.stringify(quests.collectedMoment[`pill:${pill.id}`]) !==
        JSON.stringify({ life: 2, age: 9 })
      ) {
        failures.push(`旧丹 ${pill.id}：补录擦掉了已有道历`);
      }
      checked += 1;
    }

    expect(failures.slice(0, 20), `BK-4 失败 ${failures.length} 条`).toEqual([]);
    const recipeCount = PILLS.filter((p) => p.recipe).length;
    expect(checked, "BK-4 枚举规模下限：功法 + 旧丹 + 旧方 + 4").toBeGreaterThanOrEqual(
      GONGFA.length + PILLS.length + recipeCount + 4,
    );
    expect(checked, "BK-4 总格数下限").toBeGreaterThanOrEqual(270);
  });

  it("BK-5：29 枚称号回填不写时刻、旧称号时刻不动；新发称号仍记当前道历", () => {
    const rewardAch = ACHIEVEMENTS.filter((a) => a.reward?.titleId);
    const rewardTitles = rewardAch.map((a) => a.reward!.titleId!);
    const allAchieved = ACHIEVEMENTS.map((a) => a.id);
    const failures: string[] = [];
    let checked = 0;

    for (const target of rewardTitles) {
      const world = freshWorld(9000 + checked);
      const { player, quests } = world;
      player.reincarnation = { ...player.reincarnation, count: 2 };
      player.age = 41;
      const others = rewardTitles.filter((id) => id !== target);
      const existingMoments = Object.fromEntries(
        others.map((id, idx) => [id, { life: 1 + (idx % 3), age: 10 + idx }]),
      );
      quests.achieved = [...allAchieved];
      quests.titlesOwned = [...others];
      quests.titleMoments = existingMoments as never;
      checkStateAchievements();
      if (!quests.titlesOwned.includes(target)) failures.push(`回填 ${target}：未补进称号表`);
      if (target in quests.titleMoments) {
        failures.push(`回填 ${target}：旧档补录写进了当前道历`);
      }
      if (JSON.stringify(quests.titleMoments) !== JSON.stringify(existingMoments)) {
        failures.push(`回填 ${target}：已有称号道历被改动`);
      }
      if (quests.titlesOwned.length !== rewardTitles.length) {
        failures.push(`回填 ${target}：称号表数量不对`);
      }
      // 幂等：再扫一次不再改
      const snap = JSON.stringify({ owned: quests.titlesOwned, moments: quests.titleMoments });
      checkStateAchievements();
      if (JSON.stringify({ owned: quests.titlesOwned, moments: quests.titleMoments }) !== snap) {
        failures.push(`回填 ${target}：二次补扫非幂等`);
      }
      checked += 1;
    }

    // 已入册但缺时刻的称号：回填不替它补造
    for (const omitIdx of [0, 1, 2]) {
      const world = freshWorld(9300 + omitIdx);
      const { quests, player } = world;
      player.age = 41;
      const omitted = rewardTitles[omitIdx]!;
      const moments = Object.fromEntries(
        rewardTitles
          .filter((id) => id !== omitted)
          .map((id, idx) => [id, { life: 1, age: 5 + idx }]),
      );
      quests.achieved = [...allAchieved];
      quests.titlesOwned = [...rewardTitles];
      quests.titleMoments = moments as never;
      checkStateAchievements();
      if (omitted in quests.titleMoments) {
        failures.push(`已有缺时刻称号 ${omitted}：补扫补造了时刻`);
      }
      if (JSON.stringify(quests.titleMoments) !== JSON.stringify(moments)) {
        failures.push(`已有缺时刻称号 ${omitted}：其他时刻被改动`);
      }
      checked += 1;
    }

    // 新发称号（grantReward）仍记当前道历
    for (const title of TITLES) {
      const world = freshWorld(9500 + checked);
      const { player, quests } = world;
      player.reincarnation = { ...player.reincarnation, count: 2 };
      player.age = 37;
      grantReward({ stoneTier: 10, titleId: title.id }, true);
      if (!quests.titlesOwned.includes(title.id)) failures.push(`新发 ${title.id}：未入册`);
      const moment = quests.titleMoments[title.id];
      if (!moment || moment.life !== 3 || moment.age !== 37) {
        failures.push(`新发 ${title.id}：道历 ${JSON.stringify(moment)} ≠ 第 3 世 37 岁`);
      }
      checked += 1;
    }

    expect(failures.slice(0, 20), `BK-5 失败 ${failures.length} 条`).toEqual([]);
    expect(rewardTitles.length, "带称号奖励的成就数量下限").toBeGreaterThanOrEqual(25);
    expect(checked, "BK-5 枚举规模下限：29 + 3 + 29").toBeGreaterThanOrEqual(61);
  });
});
