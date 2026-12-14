/**
 * 整档信封 · 随机坏形状 fuzz（F63–F68 的搜猎与回归）
 *
 * ## 为什么补这一组（与既有 fuzz 的分工）
 *
 * `src/core/fuzz/` 现有 57 份 spec 大多守住**一个分片里的一个字段族**。它们各自
 * 证明了「这一片被写坏时，这个消费面不炸」，却没有一份把**整份 17 片存档信封**
 * 当成随机坏形状的输入：导入 → 水合 17 站 → 逐站修形 → 关键消费。
 * 一份手改档案可以同时把若干片写成烂形，而修形链是**按站顺序**跑的
 * （`core/offline.ts:918`），前一站的修形可能读到后一站尚未修形的值。
 *
 * 本文件用「真实 API 攒一份富状态基档 → 固定种子随机改坏若干个分片/嵌套字段 →
 * 走 `importSaveText → bootStores → sanitizeOfflineInputs` 真链路 → 读所有 store
 * 的现成 computed、再调 views 实际使用的 core 纯函数」搜残留修形与消费崩溃。
 *
 * ## 输入空间
 *
 * ```text
 * 17 个持久化分片 × 随机形状:
 *   null / boolean / 数字(含 ±1e308、1e15、-1) / 空串 / "x" / "NaN" / 数组 /
 *   {m:…,e:…} 半成品 GNum / 嵌套坏对象
 * 路径: 顶层字段 + 真实基档里存在的嵌套路径(数组模板元素、reincarnation/bond/
 *   marks/trialRecords/worldRun/stock/orders/…)
 * 每例改坏 1~4 处;每片至少覆盖一次(前 17 例按分片轮转)
 * ```
 *
 * ## 本批搜出并修复的缺陷
 *
 * - F63 坏档 `endgame.marks` 只校验 `targetId`: `buildName` 写成对象时
 *   `cultivatorProfile`（CelestialView / LegacyView 的 computed）抛
 *   `m.buildName.includes is not a function`；`context.mutatorIds` 写成对象时
 *   忆战/重写的 `markRules` 在 `for…of` 抛 `object is not iterable`。
 * - F64 `resources.spiritStone` 的负 GNum 与 `qi` 负值过修形后原样保留；
 *   `qi` 也没有上界（积余应到 `qiCap × QI_BANK_MULT`）。
 * - F65 `lore.studyFrac` 只挡非有限值：负值让藏经阁钻研永久停摆，1e9 让下一拍
 *   直接喂满一张方子。
 * - F66 `reincarnation.count = 1e308` 时 `insightOnLoad` 折出 Infinity。
 * - F67 `trialRecords.bestRounds` 未校验：下一次通关把 NaN 写进存档；
 *   `clears` 为负又会让首通赏永远发不出来。
 *
 * ## 故障注入与最小化
 *
 * 末条用例把 `endgame.sanitize` 换回**只筛 targetId 的旧修形**，确认两个消费
 * 崩溃在旧实现下会红；再用同一套 `minimize()` 把三处改坏缩到一处
 * （`endgame.marks.0.buildName`）—— 失败最小化不是口头承诺，是可运行的判据。
 *
 * 运行：`bun run test -- src/core/fuzz/saveEnvelopeFuzz.spec.ts`
 */
/* oxlint-disable no-console -- 搜猎进度与最小化失败摘要是给人看的 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { bootStores } from "@/test/specKit";
import { resetSaveWorld } from "@/test/fuzzKit";
import { importSaveText } from "@/core/save";
import { sanitizeOfflineInputs } from "@/core/offline";
import { generateEquipment } from "@/core/equipGen";
import { RandomService, mulberry32 } from "@/utils/random";
import { gn } from "@/utils/gnum";
import { chainLedger } from "@/ui/chainLedger";
import { CHAINS } from "@/data/chains";
import { EQUIPMENT_TEMPLATES } from "@/data/equipment";
import { TITLES } from "@/data/titles";
import { PETS } from "@/data/pets";
import { MATERIALS } from "@/data/materials";
import { cultivatorProfile, currentDaoNarrative } from "@/core/identity";
import { markRules } from "@/core/endgameService";
import { legacyComparisons } from "@/core/compare";
import { lifeEpitaph } from "@/core/lifeEpitaph";
import { lifeLinggenSpread } from "@/ui/lifeLinggenSpread";
import { choiceUnavailableReason } from "@/core/eventEngine";
import { studyTick } from "@/core/loreService";
import { useGameStore } from "@/stores/game";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useLoreStore } from "@/stores/lore";
import { useDongfuStore } from "@/stores/dongfu";
import { useCultivationStore } from "@/stores/cultivation";
import { useInventoryStore } from "@/stores/inventory";
import { useQuestsStore } from "@/stores/quests";
import { useAdventureStore } from "@/stores/adventure";
import { useEndgameStore } from "@/stores/endgame";
import { useLoadoutsStore } from "@/stores/loadouts";
import { useSettingsStore } from "@/stores/settings";
import { useDiagStore } from "@/stores/diag";
import { usePacingTelemetry } from "@/stores/pacingTelemetry";
import { useMarketStore } from "@/stores/market";
import { useBountyStore } from "@/stores/bounty";
import { useApprenticeStore } from "@/stores/apprentice";
import type { DaoMark } from "@/types";

const STORES = {
  player: usePlayerStore,
  resources: useResourcesStore,
  lore: useLoreStore,
  dongfu: useDongfuStore,
  cultivation: useCultivationStore,
  inventory: useInventoryStore,
  quests: useQuestsStore,
  adventure: useAdventureStore,
  endgame: useEndgameStore,
  loadouts: useLoadoutsStore,
  settings: useSettingsStore,
  game: useGameStore,
  diag: useDiagStore,
  pacing: usePacingTelemetry,
  market: useMarketStore,
  bounty: useBountyStore,
  apprentice: useApprenticeStore,
} as const;
type SliceId = keyof typeof STORES;

/** 每片可被改坏的嵌套路径（真实基档里存在的形状；数组用 `.0` 取模板元素） */
const PATHS: Record<SliceId, string[]> = {
  player: [
    "name",
    "major",
    "sub",
    "exp",
    "age",
    "lifespanBonusYears",
    "titleId",
    "petId",
    "dead",
    "linggen",
    "linggen.roots",
    "linggen.roots.0.element",
    "linggen.roots.0.aptitude",
    "linggen.gradeName",
    "linggen.growthMult",
    "reincarnation",
    "reincarnation.count",
    "reincarnation.daoFruit",
    "reincarnation.talents",
    "reincarnation.heritage",
    "reincarnation.heritageUses",
    "reincarnation.insight",
    "reincarnation.lives",
    "reincarnation.vow",
    "reincarnation.trial",
    "reincarnation.bonds",
    "reincarnation.peakMajor",
    "bond",
    "bond.daoluId",
    "bond.stage",
    "bond.fate",
    "bond.trust",
    "bond.accord",
    "bond.shared",
    "bond.metAt",
    "bond.fallen",
    "bond.departed",
    "bond.doneEvents",
    "bond.opportunities",
    "bond.nextEventAt",
    "bond.pendingEventId",
    "bond.intentPending",
    "bond.intent",
    "eventChains",
    "winStreak",
    "lastCaveEventDay",
    "regionStats",
    "suppressedRegions",
    "suppressQualified",
    "suppressedSince",
    "mentor",
    "regionEvent",
    "secretRealm",
    "breakthroughPrep",
    "enlightenmentAt",
    "fortuneChoices",
    "nemeses",
    "regionWins",
  ],
  adventure: [
    "unlocked",
    "mortalWorld",
    "mortalWorldHistory",
    "mortalBiasHistory",
    "mortalCleared",
    "cleared",
    "clearedAt",
    "revived",
    "regionWins",
    "session",
    "session.regionId",
    "session.mode",
    "session.startedAt",
    "session.endsAt",
    "session.nextBattleAt",
    "session.wins",
    "session.losses",
    "session.events",
    "session.stoneGain",
    "session.expGain",
    "session.itemGain",
    "session.wudaoGain",
    "session.dustGain",
    "pendingEventId",
    "pendingEventSince",
    "seenOnceEvents",
    "lastBattle",
    "lastBattle.loot",
    "lastTrip",
    "eventMemories",
  ],
  inventory: [
    "items",
    "items.0",
    "items.0.uid",
    "items.0.templateId",
    "items.0.level",
    "items.0.affixes",
    "equipped",
    "equipped.weapon",
    "pills",
    "artifacts",
    "artifacts.0.defId",
    "artifacts.0.level",
    "equippedArtifacts",
    "seenUids",
    "seenSeeded",
  ],
  cultivation: [
    "learned",
    "mainGongfa",
    "subGongfa",
    "buffs",
    "buffs.0.defId",
    "buffs.0.endsAt",
    "gongfaBranch",
    "daoNotes",
  ],
  quests: [
    "counters",
    "peakQualityRank",
    "achieved",
    "achievedTiers",
    "mainIdx",
    "daily",
    "daily.date",
    "daily.base",
    "daily.done",
    "titlesOwned",
    "collections",
    "collections.equip",
    "collectedAt",
    "collectedMoment",
    "titleMoments",
    "petMoments",
    "petCompanions",
    "lastCollectionViewAt",
  ],
  endgame: [
    "daoPath",
    "daoSource",
    "worldClears",
    "trialRecords",
    "trialRecords.qisha.clears",
    "trialRecords.qisha.bestRounds",
    "marks",
    "marks.0.targetId",
    "marks.0.targetName",
    "marks.0.cleared",
    "marks.0.rounds",
    "marks.0.life",
    "marks.0.at",
    "marks.0.buildName",
    "marks.0.powerText",
    "marks.0.daoPathId",
    "marks.0.context",
    "marks.0.context.mutatorIds",
    "marks.0.replay",
    "worldRun",
    "worldRun.worldId",
    "worldRun.layer",
    "worldRun.carriedHpPct",
    "worldRun.starFavor",
    "worldRun.rows",
    "dailyDoneDay",
    "milestones",
    "records",
    "souls",
    "souls.0.uid",
    "souls.0.grade",
    "equippedSouls",
    "endgameTutorialSeen",
    "daoFruitTutorialSeen",
    "resourceDialogSeen",
  ],
  lore: [
    "materialLore",
    "materialSeen",
    "recipeLore",
    "blueprintLore",
    "skillExp",
    "enemyLore",
    "enemySeen",
    "equipLore",
    "equipLore.good.q",
    "equipLore.good.t",
    "equipLore.good.u",
    "studyFrac",
    "seeded",
  ],
  dongfu: [
    "levels",
    "levels.mansion",
    "levels.library",
    "frac",
    "frac.herb",
    "veinMain",
    "veinPoints",
    "veinPoints.insight",
  ],
  market: [
    "stock",
    "stock.0",
    "stock.0.kind",
    "stock.0.idx",
    "stock.0.count",
    "stock.0.price",
    "stock.0.seedShift",
    "stock.0.tier",
    "stockedAt",
    "consign",
    "consign.0",
  ],
  bounty: [
    "orders",
    "orders.0",
    "orders.0.kind",
    "orders.0.target",
    "orders.0.tier",
    "orders.0.reward",
    "orders.0.claimed",
    "bountyAt",
  ],
  apprentice: [
    "apprentices",
    "apprentices.0.archId",
    "apprentices.0.level",
    "apprentices.0.bond",
    "apprentices.0.task",
    "apprentices.0.task.spec",
    "apprentices.0.task.rewardMajor",
    "rebirthKarma",
  ],
  loadouts: [
    "list",
    "list.0",
    "list.0.id",
    "list.0.name",
    "list.0.equipment",
    "list.0.subGongfa",
    "list.0.artifactIds",
  ],
  settings: [
    "sfxOn",
    "musicOn",
    "musicVol",
    "sfxVol",
    "reduceMotion",
    "hapticsOn",
    "battleSpeed",
    "decomposeRanks",
    "smartKeep",
    "smartKeep.minQuality",
    "privacyAccepted",
    "theme",
    "lastExportAt",
    "installNoticeDismissed",
    "dndEvents",
  ],
  resources: ["spiritStone", "qi", "herbs", "herbs.1", "ore", "page", "dust", "wudao"],
  game: [
    "started",
    "createdAt",
    "lastActiveAt",
    "totalPlaySec",
    "createRerolls",
    "createProfile",
    "saveVersion",
  ],
  diag: ["errors"],
  pacing: ["events", "enabled"],
};

/** 会经 JSON.stringify 存活的恶意值（Infinity/NaN 在导入重编码时会变 null） */
const HOSTILE: unknown[] = [
  null,
  true,
  false,
  0,
  -1,
  1,
  -1.5,
  0.5,
  1e308,
  -1e308,
  1e15,
  9007199254740992,
  "",
  "x",
  "null",
  "3",
  "NaN",
  "-1",
  "qingyun",
  [],
  [null],
  ["x"],
  [1, "x", null],
  [{}],
  {},
  { m: 1, e: 2 },
  { m: -1, e: 1 },
  { m: 1e308, e: 1e308 },
  { a: null },
  { a: { b: null } },
  { uid: null },
  { id: "x" },
];

/*
 * 5,000 组按 4 个 shard 并行：同一条整档链路、不同的随机种子区间。
 * 单文件 5,000 组在单个 worker 上约 96s，且 RSS 接近 Node 堆上限；
 * 拆成 4 个 1,250 组的 spec 后，Vitest 用 4 个 worker 并发跑，
 * 整套测试墙钟约减半。FUZZ_RUNS/FUZZ_SHARDS 保留给临时单跑。
 */
const SHARDS = Math.max(1, Number(process.env.FUZZ_SHARDS ?? 4));
const SHARD = Math.min(SHARDS - 1, Math.max(0, Number(process.env.FUZZ_SHARD ?? 0)));
const SEED = 20251214 + SHARD * 100003;
const RUNS = Number(process.env.FUZZ_RUNS ?? Math.ceil(5000 / SHARDS));

function rnd(rng: () => number, n: number): number {
  return Math.floor(rng() * n);
}
function pick<T>(rng: () => number, arr: readonly T[]): T {
  return arr[rnd(rng, arr.length)]!;
}
function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

/** 支持 "a.b.0.c" 的值写入；不存在的中间节点补成对象/数组 */
function setPath(root: Record<string, unknown>, path: string, value: unknown): void {
  const parts = path.split(".");
  let cur: unknown = root;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const key = parts[i]!;
    const container = cur as Record<string, unknown>;
    let next = container[key];
    if (!next || typeof next !== "object") {
      next = /^\d+$/.test(parts[i + 1]!) ? [] : {};
      container[key] = next;
    }
    if (Array.isArray(next)) {
      const idx = Number(parts[i + 1]);
      if (!Number.isInteger(idx)) return;
      let node = next[idx];
      if (!node || typeof node !== "object") {
        node = /^\d+$/.test(parts[i + 2] ?? "") ? [] : {};
        next[idx] = node;
      }
      cur = node;
      i += 1;
    } else {
      cur = next;
    }
  }
  (cur as Record<string, unknown>)[parts.at(-1)!] = value;
}

interface Mutation {
  slice: SliceId;
  /** 缺省 = 整片替换；有值 = 只改这一条路径 */
  path?: string;
  value: unknown;
}

/** 用真实 API 攒一份「富状态」基档；每个用例再从它深拷并改坏 */
function makeBase(): Record<string, unknown> {
  resetSaveWorld();
  bootStores();
  const now = Date.now();
  const game = useGameStore();
  game.markStarted();
  game.lastActiveAt = now - 3_600_000;

  const player = usePlayerStore();
  player.major = 7;
  player.sub = 2;
  player.linggen = {
    roots: [{ element: "fire", aptitude: 30 }],
    gradeName: "火灵根",
    growthMult: 1.2,
  } as never;
  player.setBond({
    daoluId: "dl_qingli",
    stage: "met",
    fate: 20,
    trust: 20,
    accord: 20,
    shared: 1,
    metAt: now - 86_400_000,
    fallen: false,
    departed: false,
    doneEvents: [],
    opportunities: 1,
    nextEventAt: 0,
    pendingEventId: null,
    intentPending: false,
    intent: null,
  } as never);
  player.regionStats = {
    qingyun: {
      totalFights: 3,
      avgRounds: 5,
      avgDamageTakenPct: 0.2,
      consecutiveWins: 1,
      lastUpdateAt: now,
    },
  };
  player.nemeses = [
    { enemyId: "e_qingyun", enemyName: "测试宿敌", regionId: "qingyun", lossCount: 3 },
  ];
  player.eventChains = { ch_x: 1 };
  player.fortuneChoices = { ft_ok: "take" };
  player.suppressedRegions = ["qingyun"];
  player.suppressQualified = ["qingyun"];
  player.secretRealm = {
    realmId: "sr_kurong",
    enteredAt: now - 1000,
    layer: 1,
    wins: 0,
    losses: 0,
    spoils: [],
    rules: [],
    carriedHpPct: 1,
    finished: false,
  } as never;
  player.breakthroughPrep = { kind: "meditate", bonus: 0.05, readyAt: now } as never;
  player.regionEvent = {
    regionId: "qingyun",
    eventId: "yaochao",
    endsAt: now + 3_600_000,
  } as never;
  player.reincarnation = {
    ...player.reincarnation,
    count: 3,
    peakMajor: 7,
    lives: [
      {
        index: 1,
        major: 5,
        realmLabel: "化神",
        age: 300,
        themeId: null,
        themeResult: null,
        insight: 70,
        at: now - 1000,
        linggen: {
          gradeName: "真灵根",
          roots: [{ element: "water", aptitude: 60 }],
        },
      },
    ],
  } as never;

  const inventory = useInventoryStore();
  inventory.addArtifact("af_muyu");
  const rng = new RandomService(mulberry32(1));
  inventory.addEquipment(generateEquipment(3, rng));
  inventory.addPill("p_huichun", 2);

  const cultivation = useCultivationStore();
  cultivation.learn("m_taixuan");
  cultivation.addBuff("buff_juling", now);

  const adventure = useAdventureStore();
  adventure.setSession({
    regionId: "qingyun",
    mode: "normal",
    startedAt: now - 60_000,
    endsAt: now + 3_600_000,
    nextBattleAt: now + 1000,
    wins: 1,
    losses: 0,
    events: 0,
    stoneGain: gn(1),
    expGain: gn(1),
    itemGain: 0,
    wudaoGain: 0,
    dustGain: 0,
  });
  adventure.addRegionWins("qingyun", 2);
  adventure.setLastTrip({
    regionName: "青云山麓",
    reason: "manual",
    at: now,
    battles: 3,
    record: "二胜一负",
    haul: "灵石若干",
    events: 0,
    counted: false,
  } as never);
  adventure.lastBattle = {
    enemyName: "青狼",
    enemyIcon: "wolf",
    isBoss: false,
    result: { win: true, rounds: 3 },
    at: now,
    loot: ["灵石"],
  } as never;

  const quests = useQuestsStore();
  const equipId = EQUIPMENT_TEMPLATES[0]!.id;
  const titleId = TITLES[0]!.id;
  const petId = PETS[0]!.id;
  quests.collections = {
    ...quests.collections,
    equip: [equipId],
    pet: [petId],
  };
  quests.titlesOwned = [titleId];
  quests.petCompanions = [petId];
  quests.collectedAt = { [`equip:${equipId}`]: now - 1000 };
  quests.titleMoments = { [titleId]: { life: 1, age: 20 } };
  quests.petMoments = { [petId]: { life: 1, age: 20 } };

  const lore = useLoreStore();
  lore.advanceLore(MATERIALS[0]!.id, 1);
  lore.addRecipeMastery("p_huichun", 0.5);

  const endgame = useEndgameStore();
  endgame.daoPath = "sword";
  endgame.worldClears = { w_qingyun: 1 };
  endgame.trialRecords = { qisha: { clears: 1, bestRounds: 9 } };
  endgame.records = { fastest_world: { value: 30, life: 1, note: "青云" } };
  endgame.milestones = [{ id: "first_qisha", life: 1, at: now - 1000 }];
  for (let i = 0; i < 5; i += 1) {
    endgame.addMark({
      life: 1,
      daoPathId: "sword",
      targetId: "qisha",
      targetName: "七杀试炼",
      cleared: true,
      rounds: 5 + i,
      buildName: "试剑",
      powerText: "十",
      at: now - 5000 + i,
      replay: {
        attack: gn(10),
        defense: gn(10),
        maxHp: gn(100),
        speed: 1,
        mods: {},
        skills: [],
        artifacts: [],
      },
      context: { mutatorIds: [] },
    } as never);
  }
  endgame.addSoul({ uid: "soul_1", type: "sword" as never, grade: 1, fromName: "青竹剑" });
  endgame.worldRun = {
    worldId: "void",
    pactId: null,
    gateId: null,
    layer: 1,
    bonus: 0,
    rows: [],
    carriedHpPct: 1,
    totalRounds: 0,
    winStacks: 0,
    starFavor: 1,
  } as never;

  const loadouts = useLoadoutsStore();
  loadouts.list = [
    {
      id: "l1",
      name: "试装",
      seal: "剑",
      mainGongfa: "m_taixuan",
      subGongfa: [],
      artifactIds: ["af_muyu"],
      equipment: {},
    },
  ];

  const apprentice = useApprenticeStore();
  apprentice.sync();
  const market = useMarketStore();
  market.sync(now);
  const bounty = useBountyStore();
  bounty.sync(now);

  const data: Record<string, unknown> = {};
  for (const [slice, use] of Object.entries(STORES)) {
    data[slice] = clone((use as () => { $state: unknown })().$state);
  }
  return data;
}

function generateMutations(index: number): Mutation[] {
  const rng = mulberry32(SEED + index * 2654435761);
  const slices = Object.keys(PATHS) as SliceId[];
  /*
   * 前 17 例按分片轮转，保证「17 片每片至少被改坏一次」不是靠随机撞上；
   * 其余按 1~4 处随机组合。
   */
  if (index < slices.length) {
    const slice = slices[index]!;
    const path = pick(rng, PATHS[slice]);
    return [{ slice, path, value: pick(rng, HOSTILE) }];
  }
  const mutations: Mutation[] = [];
  if (rng() < 0.12) {
    const n = 1 + rnd(rng, 5);
    for (let i = 0; i < n; i += 1) {
      const slice = pick(rng, slices);
      if (slice === "game") continue;
      let value = pick(rng, HOSTILE);
      // 导入门槛要求 game 是对象、player 只能是对象或 null；其余分片任意
      if (slice === "player" && (value === null || typeof value !== "object")) value = null;
      mutations.push({ slice, value });
    }
  } else {
    const n = 1 + rnd(rng, 4);
    for (let i = 0; i < n; i += 1) {
      const slice = pick(rng, slices);
      mutations.push({ slice, path: pick(rng, PATHS[slice]), value: pick(rng, HOSTILE) });
    }
  }
  return mutations.length > 0 ? mutations : [{ slice: "resources", path: "qi", value: -1 }];
}

function buildData(base: Record<string, unknown>, mutations: Mutation[]): Record<string, unknown> {
  const data = clone(base);
  for (const m of mutations) {
    if (m.path === undefined) {
      data[m.slice] = clone(m.value);
      continue;
    }
    if (!data[m.slice] || typeof data[m.slice] !== "object") data[m.slice] = {};
    setPath(data[m.slice] as Record<string, unknown>, m.path, clone(m.value));
  }
  return data;
}

function scanNumbers(value: unknown, path: string, issues: string[], seen: Set<unknown>): void {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) issues.push(`${path}=${String(value)}`);
    return;
  }
  if (!value || typeof value !== "object") return;
  if (seen.has(value)) return;
  seen.add(value);
  if (Array.isArray(value)) {
    value.forEach((v, i) => scanNumbers(v, `${path}[${i}]`, issues, seen));
    return;
  }
  for (const [k, v] of Object.entries(value)) scanNumbers(v, `${path}.${k}`, issues, seen);
}

/** 消费侧：读 store 上现成的 computed、再调 views 真正使用的 core 纯函数 */
function consumerIssues(): string[] {
  const issues: string[] = [];
  const grab = (name: string, body: () => unknown): void => {
    try {
      void body();
    } catch (e) {
      issues.push(`${name}: ${(e as Error).message}`);
    }
  };
  const player = usePlayerStore();
  const adventure = useAdventureStore();
  const inventory = useInventoryStore();
  const cultivation = useCultivationStore();
  const dongfu = useDongfuStore();
  const endgame = useEndgameStore();
  const quests = useQuestsStore();
  const lore = useLoreStore();
  const market = useMarketStore();
  const bounty = useBountyStore();
  const apprentice = useApprenticeStore();

  grab("player.realmName", () => player.realmName);
  grab("player.finalStats", () => player.finalStats);
  grab("player.celestialStats", () => player.celestialStats);
  grab("player.fateMods", () => player.fateMods);
  grab("player.cultPerSec", () => player.cultPerSec);
  grab("player.qiRegenPerSec", () => player.qiRegenPerSec);
  grab("player.qiBankCapValue", () => player.qiBankCapValue);
  grab("player.lifespanMax", () => player.lifespanMax);
  grab("player.lifespanRatio", () => player.lifespanRatio);
  grab("adventure.currentRegion", () => adventure.currentRegion);
  grab("adventure.sessionActive", () => adventure.sessionActive);
  grab("inventory.equipMods", () => inventory.equipMods);
  grab("inventory.equipFlats", () => inventory.equipFlats);
  grab("inventory.bagItems", () => inventory.bagItems);
  grab("inventory.currentArtifacts", () => inventory.currentArtifacts);
  grab("cultivation.gongfaMods", () => cultivation.gongfaMods);
  grab("cultivation.buffMods", () => cultivation.buffMods);
  grab("cultivation.activeBuffs", () => cultivation.activeBuffs);
  grab("cultivation.mainSkill", () => cultivation.mainSkill);
  grab("dongfu.buildingMods", () => dongfu.buildingMods);
  grab("dongfu.veinMods", () => dongfu.veinMods);
  grab("dongfu.offlineCapHours", () => dongfu.offlineCapHours);
  grab("dongfu.buildingLevelCap", () => dongfu.buildingLevelCap);
  grab("endgame.soulMods", () => endgame.soulMods);
  grab("endgame.totalClears", () => endgame.totalClears);
  grab("endgame.marksFull", () => endgame.marksFull);
  grab("quests.currentMainQuest", () => quests.currentMainQuest);
  grab("quests.hasCollectionNew", () => quests.hasCollectionNew);
  grab("lore.masteredMaterialCount", () => lore.masteredMaterialCount);
  grab("lore.knownRecipeCount", () => lore.knownRecipeCount);
  grab("market.stock", () => market.stock.length);
  grab("bounty.orders", () => bounty.orders.length);
  grab("apprentice.apprentices", () => apprentice.apprentices.length);

  grab("cultivatorProfile", () => cultivatorProfile(endgame.marks));
  grab("currentDaoNarrative", () => currentDaoNarrative());
  grab("legacyComparisons", () => legacyComparisons(endgame.marks));
  for (let i = 0; i < endgame.marks.length; i += 1) {
    grab(`markRules[${i}]`, () => markRules(endgame.marks[i]!));
  }
  grab("lifeLinggenSpread", () => lifeLinggenSpread(player.reincarnation.lives));
  for (const life of player.reincarnation.lives) {
    grab("lifeEpitaph", () => lifeEpitaph(life));
  }
  grab("chainLedger", () =>
    chainLedger(CHAINS, player.eventChains, { reachable: new Set<string>() }),
  );
  grab("choiceUnavailableReason", () =>
    choiceUnavailableReason(
      { label: "灵根选项", cond: { type: "element", el: "fire" } } as never,
      1,
    ),
  );
  return issues;
}

/** 修形后的定值断言（只覆盖本批 F63–F68 修出来的字段，不替未修的 flag 背书） */
function fixedFieldIssues(): string[] {
  const issues: string[] = [];
  const endgame = useEndgameStore();
  for (let i = 0; i < endgame.marks.length; i += 1) {
    const m = endgame.marks[i]!;
    for (const key of ["life", "rounds", "at"] as const) {
      const v = m[key];
      if (!Number.isInteger(v) || v < 0) issues.push(`marks[${i}].${key}=${String(v)}`);
    }
    for (const key of ["targetName", "buildName", "powerText"] as const) {
      if (typeof m[key] !== "string") issues.push(`marks[${i}].${key} 非字符串`);
    }
    if (typeof m.cleared !== "boolean") issues.push(`marks[${i}].cleared 非布尔`);
    if (m.context !== undefined) {
      if (!Array.isArray(m.context.mutatorIds)) {
        issues.push(`marks[${i}].context.mutatorIds 非数组`);
      } else if (m.context.mutatorIds.some((id) => typeof id !== "string")) {
        issues.push(`marks[${i}].context.mutatorIds 含非字符串`);
      }
    }
  }
  for (const [id, r] of Object.entries(endgame.trialRecords)) {
    if (!Number.isInteger(r.clears) || r.clears < 0) issues.push(`trialRecords.${id}.clears`);
    if (!Number.isInteger(r.bestRounds) || r.bestRounds < 0)
      issues.push(`trialRecords.${id}.bestRounds`);
  }
  const lore = useLoreStore();
  if (!(lore.studyFrac >= 0 && lore.studyFrac < 1)) issues.push(`studyFrac=${lore.studyFrac}`);
  const player = usePlayerStore();
  if (!Number.isInteger(player.reincarnation.count) || player.reincarnation.count < 0)
    issues.push(`reincarnation.count=${player.reincarnation.count}`);
  if (!Number.isFinite(player.reincarnation.insight))
    issues.push(`reincarnation.insight=${String(player.reincarnation.insight)}`);

  const resources = useResourcesStore();
  if (resources.spiritStone.m < 0 || !Number.isFinite(resources.spiritStone.m))
    issues.push(`spiritStone=${JSON.stringify(resources.spiritStone)}`);
  if (!Number.isFinite(resources.qi) || resources.qi < 0) issues.push(`qi=${resources.qi}`);
  const qiCap = usePlayerStore().qiBankCapValue;
  if (Number.isFinite(qiCap) && resources.qi > qiCap) {
    issues.push(`qi=${resources.qi} > qiBankCapValue=${qiCap}`);
  }
  for (const grade of [1, 2, 3, 4, 5] as const) {
    const v = resources.herbs[grade];
    if (!Number.isFinite(v) || v < 0) issues.push(`herbs.${grade}=${v}`);
  }
  for (const key of ["ore", "page", "dust", "wudao"] as const) {
    const v = resources[key];
    if (!Number.isFinite(v) || v < 0) issues.push(`${key}=${v}`);
  }
  return issues;
}

function runCase(data: Record<string, unknown>, oldMarkSanitize = false): string[] {
  resetSaveWorld();
  const issues: string[] = [];
  let importErr: string | null;
  try {
    importErr = importSaveText(
      JSON.stringify({ game: "xuanshu", version: 2, exportedAt: Date.now(), data }),
    );
  } catch (e) {
    return [`import threw: ${(e as Error).message}`];
  }
  if (importErr !== null) return [`import rejected: ${importErr}`];
  try {
    bootStores();
  } catch (e) {
    return [`boot threw: ${(e as Error).message}`];
  }
  if (oldMarkSanitize) {
    const endgame = useEndgameStore();
    endgame.sanitize = (): void => {
      endgame.marks = (endgame.marks as unknown[]).filter(
        (raw): raw is DaoMark =>
          !!raw && typeof raw === "object" && typeof (raw as DaoMark).targetId === "string",
      );
    };
  }
  try {
    sanitizeOfflineInputs();
  } catch (e) {
    issues.push(`sanitize threw: ${(e as Error).message}`);
  }
  const station = useDiagStore().errors.filter((e) => e.info === "sanitize.store");
  if (station.length > 0) {
    issues.push(`station failed: ${station.map((e) => e.message).join(" | ")}`);
  }
  for (const [name, use] of Object.entries(STORES)) {
    try {
      scanNumbers(use().$state, name, issues, new Set());
    } catch (e) {
      issues.push(`${name}.$state: ${(e as Error).message}`);
    }
  }
  try {
    issues.push(...fixedFieldIssues());
  } catch (e) {
    issues.push(`fixedFieldIssues threw: ${(e as Error).message}`);
  }
  try {
    issues.push(...consumerIssues());
  } catch (e) {
    issues.push(`consumerIssues threw: ${(e as Error).message}`);
  }
  return issues;
}

function minimize(mutations: Mutation[], fails: (m: Mutation[]) => boolean): Mutation[] {
  let current = [...mutations];
  let changed = true;
  while (changed) {
    changed = false;
    for (const m of current) {
      const next = current.filter((x) => x !== m);
      if (next.length > 0 && fails(next)) {
        current = next;
        changed = true;
      }
    }
  }
  return current;
}

function label(mutations: Mutation[]): string {
  return mutations
    .map((m) => `${m.slice}${m.path ? `.${m.path}` : ""}=${JSON.stringify(m.value)}`)
    .join(" ; ");
}

function loadEnvelope(data: Record<string, unknown>): void {
  resetSaveWorld();
  const err = importSaveText(
    JSON.stringify({ game: "xuanshu", version: 2, exportedAt: Date.now(), data }),
  );
  expect(err, "夹具失效：这份坏档应当通过导入门槛").toBeNull();
  bootStores();
  sanitizeOfflineInputs();
}

const badMark = (i: number, over: Record<string, unknown> = {}): Record<string, unknown> => ({
  life: 1,
  daoPathId: "sword",
  targetId: "qisha",
  targetName: "七杀试炼",
  cleared: true,
  rounds: 5 + i,
  buildName: "试剑",
  powerText: "十",
  at: 100 + i,
  replay: {
    attack: gn(1),
    defense: gn(1),
    maxHp: gn(1),
    speed: 1,
    mods: {},
    skills: [],
    artifacts: [],
  },
  context: { mutatorIds: [] },
  ...over,
});

describe("坏档信封 fuzz · F63–F68", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    resetSaveWorld();
  });

  it("F63：marks 逐字段修形后两条消费都不抛；坏 buildName / mutatorIds 被修掉", () => {
    loadEnvelope({
      game: { started: true },
      player: { major: 7 },
      endgame: {
        marks: Array.from({ length: 5 }, (_, i) =>
          badMark(i, i === 0 ? { buildName: {}, context: { mutatorIds: {} } } : {}),
        ),
      },
    });
    const endgame = useEndgameStore();
    expect(endgame.marks).toHaveLength(5);
    expect(endgame.marks[0]!.buildName, "坏 buildName 应回空串").toBe("");
    expect(endgame.marks[0]!.context?.mutatorIds, "坏 mutatorIds 应回空数组").toEqual([]);
    expect(() => cultivatorProfile(endgame.marks)).not.toThrow();
    for (const mark of endgame.marks) expect(() => markRules(mark)).not.toThrow();
  });

  it("F63 故障注入：旧 marks 修形（只筛 targetId）下两个消费仍会抛", () => {
    const data = {
      game: { started: true },
      player: { major: 7 },
      endgame: {
        marks: Array.from({ length: 5 }, (_, i) =>
          badMark(i, i === 0 ? { buildName: {}, context: { mutatorIds: {} } } : {}),
        ),
      },
    };
    const issues = runCase(data, true);
    expect(issues.join("\n")).toContain(
      "cultivatorProfile: m.buildName.includes is not a function",
    );
    expect(issues.join("\n")).toContain("markRules[0]: object is not iterable");
  });

  it("失败最小化：旧修形下把三处改坏缩到 buildName 一处", () => {
    const base = makeBase();
    const mutations: Mutation[] = [
      { slice: "endgame", path: "marks.0.buildName", value: {} },
      { slice: "endgame", path: "marks.0.rounds", value: "x" },
      { slice: "player", path: "major", value: -1 },
    ];
    const fails = (candidate: Mutation[]): boolean =>
      runCase(buildData(base, candidate), true).some((issue) =>
        issue.startsWith("cultivatorProfile:"),
      );
    expect(fails(mutations), "夹具失效：旧修形下这条输入应触发消费崩溃").toBe(true);
    const minimal = minimize(mutations, fails);
    expect(minimal).toHaveLength(1);
    expect(minimal[0]!.slice).toBe("endgame");
    expect(minimal[0]!.path).toBe("marks.0.buildName");
  });

  it("F64：负灵石/负灵气归零，超上限灵气夹回 qiBankCapValue", () => {
    loadEnvelope({
      game: { started: true },
      player: { major: 3 },
      resources: { spiritStone: { m: -100, e: 0 }, qi: -50 },
    });
    const resources = useResourcesStore();
    expect(resources.spiritStone, "负灵石应归零").toEqual({ m: 0, e: 0 });
    expect(resources.qi, "负灵气应归零").toBe(0);

    loadEnvelope({
      game: { started: true },
      player: { major: 3 },
      resources: { qi: 1e9 },
    });
    const player = usePlayerStore();
    const cap = player.qiBankCapValue;
    expect(cap, "夹具失效：灵气积余上限应读得出来").toBeGreaterThan(0);
    expect(resources.qi).toBeLessThanOrEqual(cap);
    expect(resources.qi).toBeGreaterThanOrEqual(0);
  });

  it("F65：负 studyFrac 不再永久停摆，1e9 不再一键喂满", () => {
    for (const raw of [-1e9, 1e9]) {
      loadEnvelope({
        game: { started: true },
        player: { major: 3 },
        dongfu: { levels: { library: 5 } },
        lore: { studyFrac: raw, recipeLore: { p_huichun: 0.5 } },
      });
      const lore = useLoreStore();
      expect(lore.studyFrac, `${raw} 应夹回 [0,1)`).toBe(0);
      studyTick(3600);
      expect(lore.studyFrac).toBeGreaterThanOrEqual(0);
      expect(lore.studyFrac).toBeLessThan(1);
      expect(lore.recipeLore.p_huichun, "一小时只该长到正常钻研量，不是一键满").toBeGreaterThan(
        0.5,
      );
      expect(lore.recipeLore.p_huichun).toBeLessThan(1);
    }
  });

  it("F66：count 被夹成有限非负整数，insight 不再 Infinity", () => {
    loadEnvelope({
      game: { started: true },
      player: { major: 3, reincarnation: { count: 1e308, insight: 0 } },
    });
    const player = usePlayerStore();
    expect(Number.isInteger(player.reincarnation.count)).toBe(true);
    expect(player.reincarnation.count).toBeLessThanOrEqual(1000);
    expect(Number.isFinite(player.reincarnation.insight)).toBe(true);
    expect(player.reincarnation.insight).toBeGreaterThanOrEqual(0);
  });

  it("F68：小数 major/sub 先取整，境界相关 computed 不再取到 undefined", () => {
    loadEnvelope({
      game: { started: true },
      player: { major: 0.5, sub: 0.5 },
    });
    const player = usePlayerStore();
    expect(player.major, "小数 major 应取整").toBe(0);
    expect(player.sub, "小数 sub 应取整").toBe(0);
    for (const name of [
      "realm",
      "realmName",
      "subName",
      "expReq",
      "finalStats",
      "celestialStats",
    ] as const) {
      expect(() => void player[name], `${name} 不该在坏档下抛错`).not.toThrow();
    }
  });

  it("F67：坏 bestRounds 归 0 且 clears 保留；下一次通关写回真实回合数", () => {
    loadEnvelope({
      game: { started: true },
      player: { major: 7 },
      endgame: { trialRecords: { qisha: { clears: 2, bestRounds: {} } } },
    });
    const endgame = useEndgameStore();
    expect(endgame.trialRecords.qisha).toEqual({ clears: 2, bestRounds: 0 });
    endgame.recordTrial("qisha", 8);
    expect(endgame.trialRecords.qisha).toEqual({ clears: 3, bestRounds: 8 });
  });

  it(`${RUNS} 组固定种子整档坏形状：不抛、不 NaN/Infinity、不产负资源`, () => {
    const base = makeBase();
    const touched = new Set<SliceId>();
    const failure: string[] = [];
    for (let i = 0; i < RUNS; i += 1) {
      if (process.env.FUZZ_DEBUG === "1" && i % 100 === 0) console.log(`fuzz ${i}/${RUNS}`);
      const mutations = generateMutations(i);
      for (const m of mutations) touched.add(m.slice);
      const issues = runCase(buildData(base, mutations));
      if (issues.length > 0) {
        const minimal = minimize(
          mutations,
          (candidate) => runCase(buildData(base, candidate)).length > 0,
        );
        failure.push(`seed=${SEED}+${i} ${label(minimal)}\n  ${issues.slice(0, 6).join("\n  ")}`);
        if (failure.length >= 5) break;
      }
    }
    expect(touched.size, "17 个持久化分片都要被随机坏形状覆盖到").toBe(17);
    expect(failure, `整档 fuzz 失败（已最小化）:\n${failure.join("\n")}`).toEqual([]);
  }, 180_000);
});
