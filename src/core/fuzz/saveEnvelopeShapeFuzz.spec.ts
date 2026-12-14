/**
 * 整档信封 · 新形状族 fuzz（F71–F74 与 B59 的搜猎与回归）
 *
 * ## 为什么再补一组（与既有两组的输入空间分工）
 *
 * 第二十一组（`saveEnvelopeFuzz.spec.ts`）的坏值止于「数 / 字符串 / 简单对象」；
 * 第二十二组（`saveEnvelopeNumericFuzz.spec.ts`）把同一个字段换成数字类坏形
 * （`{"toString":null}`、`"1e999"`、own `__proto__`）。两组都只改**一个字段的值**，
 * 都没有把下列形状写成**成体系的生成器**：
 *
 * ```text
 * 嵌套数组      [[{}]] / [null, [], {}] / 数组里再套对象（消费侧 for…of、属性键、.map）
 * 原型键        own __proto__ / constructor.prototype（JSON.parse 才造得出 own 属性）
 * 超长字符串    4k~64k，含 NUL / 换行；名称、日期、配方键都可能被撑爆
 * 日期串        2025-12-14T12:00:00.000Z / 0000-00-00 / 9999-…
 * 同键重复      同一 uid/defId/idx 在数组里出现多份且各带不同坏值
 * 半成品 GNum   {m:1} / {m:1,e:"2"} / {m:null,e:null} / {m:1e308,e:1e308}
 * 跨分片交叉    称号/灵兽/构筑/器魂/虚界/远征/收录表两处共读同一事实，一处坏一处好
 * 转原始值炸弹  {"toString":null} —— 出现处：Number()、String()、属性键、+ / *
 * 重复 JSON 键  同一分片 / 同一字段在信封原文出现两次（解析器取末次）
 * ```
 *
 * 本组把上面十类写成种子化生成器，走与第二十一/二十二组**完全相同**的真实链：
 * `importSaveText → bootStores → sanitizeOfflineInputs`，断言修形不抛、状态里无
 * NaN/Infinity、资源账非负且 qi≤bank、major/sub 整数、关键字段落回设计域、
 * 第二次修形不破坏不变量、第三/四次修形收敛到不动点，再读全部 store 的 computed
 * 与 views 使用的 core 纯函数。
 *
 * ## 本批搜出并修复的缺陷（F71–F74）
 *
 * - **F71** `stores/player.ts` 的 `sanitizeHeritageUses` 用裸 `Number(n)`：
 *   `heritageUses.danxin = {"toString":null}` 时抛
 *   `TypeError: Cannot convert object to primitive value`。player 是修形链**第一站**，
 *   整站跳过 → player 后续字段（linggen / nemeses / regionStats …）全部不修形。
 * - **F72** `stores/loadouts.ts` 的 sanitize 只查外层：`subGongfa` 元素、
 *   `equipment` 槽值、`artifactIds` 元素、`name`/`mainGongfa` 的类型都没查。
 *   坏档进档后点「切换构筑」，`applyLoadout` 在 `cultivation.learned[g]` 用对象
 *   当属性键抛同一 TypeError。
 * - **F73** `stores/endgame.ts` 的 `sanitizeVoidWorld` 只验 `foes[].name` /
 *   `guardian.name` / `routes` 行列数：`foes:[{name:"虚影"}]` 的最小虚界能过修形，
 *   随后 `worldFoeSnap` / `previewFight` 在 `shape.skills.map` 抛 TypeError
 *   （天界页远征预估与进层同路径）。
 * - **F74** 同文件 worldRun 修形 `{...run}` 原样透传 `sealedMods`：
 *   `sealedMods.attackPct = {"toString":null}` 过修形，fate 在途远征下一步
 *   `chooseRouteNode` 经 `runSnap → stackedMods` 抛同一 TypeError；非对象值还会
 *   退化成 NaN 词条。
 *
 * ## 已修（B59）
 *
 * `sanitizeMarkReplay` 只验 m/e 有限、artifact level 有限：`{m:1e308,e:1e308}` 与
 * `level:1e308` 过修形后，`replayMark` 会打出 `dmg:"4.27e1e+308"` 这类量级失真的
 * 读数（不抛、忆战无奖励）。现修形只在坏档域收：三维 GNum 归一并把指数夹到
 * `[-300,300]`、法宝等级夹回 `0..ARTIFACT_MAX_LEVEL`，正常快照（尾数 `[1,10)`、
 * 整数指数、等级已由持有表夹过）逐字段不变。`replayMark` 的格式化随输入落回
 * `"1.83e299"` 这类有限读数。
 *
 * ## 故障注入
 *
 * 四条修复各有「旧实现原样装回」：F71 的裸 `Number(n)`、F72 的只查外层 filter、
 * F73 的浅层 `sanitizeVoidWorld`、F74 的 `{...run}` 透传 —— 同一输入在旧实现下
 * 必抛，在新实现下不抛且形状被修回。回归用例的判别力由此可执行地证明。
 *
 * ## 正式回归规模（≤5,000 组）
 *
 * ```text
 * 种子   20261201 / 20261202 / 20261203 / 20261204
 * 组数   4 × 500 = 2,000 组（另加定向用例；搜猎期 8 种子 × 10,000 = 80,000 组）
 * 探针   每次 17 片 $state 全量扫非有限值 + 关键不变量 + 消费侧 computed/纯函数；
 *        每 10 组做一次「修形两次 → 三次」的收敛比对
 * ```
 *
 * 运行：`bun run test -- src/core/fuzz/saveEnvelopeShapeFuzz.spec.ts`
 */
/* oxlint-disable no-console -- 故障注入的旧行为要打出来作证据 */
import { describe, expect, it } from "vite-plus/test";
import { bootStores } from "@/test/specKit";
import { resetSaveWorld } from "@/test/fuzzKit";
import { importSaveText } from "@/core/save";
import { sanitizeOfflineInputs } from "@/core/offline";
import { generateEquipment } from "@/core/equipGen";
import { RandomService, mulberry32 } from "@/utils/random";
import { gn } from "@/utils/gnum";
import { chainLedger } from "@/ui/chainLedger";
import { lifeLinggenSpread } from "@/ui/lifeLinggenSpread";
import { CHAINS } from "@/data/chains";
import { EQUIP_SLOT_NAMES, EQUIPMENT_TEMPLATES } from "@/data/equipment";
import { TITLES } from "@/data/titles";
import { PETS } from "@/data/pets";
import { MATERIALS } from "@/data/materials";
import { ARTIFACTS } from "@/data/artifacts";
import { GONGFA } from "@/data/gongfa";
import { EVENTS } from "@/data/events";
import { CELESTIAL_WORLDS } from "@/data/endgame";
import { ACHIEVEMENTS } from "@/data/achievements";
import { VEINS } from "@/data/veins";
import { QUALITIES } from "@/data/qualities";
import { MARKET_MAT_COUNT } from "@/data/market";
import { cultivatorProfile, currentDaoNarrative } from "@/core/identity";
import { markRules, replayMark, snapFromReplay } from "@/core/endgameService";
import { legacyComparisons } from "@/core/compare";
import { lifeEpitaph } from "@/core/lifeEpitaph";
import { choiceUnavailableReason } from "@/core/eventEngine";
import { toNum } from "@/utils/gnum";
import { ARTIFACT_MAX_LEVEL } from "@/data/artifacts";
import { asArray } from "@/utils/saveShape";
import { heritageDef, type HeritageId } from "@/data/heritage";
import { craftGuaranteeCrafts } from "@/core/heritageEffects";
import type { CelestialWorldDef, Loadout } from "@/types";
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
import { previewFight, chooseRouteNode, expeditionForecastFoes } from "@/core/expedition";
import { applyLoadout } from "@/core/loadoutService";
import { gongfaDef } from "@/data/gongfa";
import { worldFoeSnap } from "@/core/gauntlet";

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

/** 每片可被改坏的嵌套路径（比第二十一/二十二组更深一层） */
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
    "linggen.roots.0",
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
    "reincarnation.heritageUses.danxin",
    "reincarnation.insight",
    "reincarnation.lives",
    "reincarnation.lives.0",
    "reincarnation.lives.0.index",
    "reincarnation.lives.0.linggen",
    "reincarnation.vow",
    "reincarnation.vow.base",
    "reincarnation.trial",
    "reincarnation.trial.trialId",
    "reincarnation.bonds",
    "reincarnation.bonds.0",
    "reincarnation.bonds.0.stage",
    "reincarnation.bonds.0.ending",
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
    "regionStats.qingyun",
    "regionStats.qingyun.totalFights",
    "suppressedRegions",
    "suppressQualified",
    "suppressedSince",
    "suppressedSince.qingyun",
    "mentor",
    "regionEvent",
    "secretRealm",
    "breakthroughPrep",
    "enlightenmentAt",
    "fortuneChoices",
    "nemeses",
    "nemeses.0",
    "nemeses.0.enemyId",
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
    "clearedAt.qingyun",
    "revived",
    "regionWins",
    "regionWins.qingyun",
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
    "lastBattle.loot.0",
    "lastTrip",
    "eventMemories",
    "eventMemories.ev_jade_slip",
  ],
  inventory: [
    "items",
    "items.0",
    "items.0.uid",
    "items.0.templateId",
    "items.0.level",
    "items.0.affixes",
    "items.0.affixes.0",
    "equipped",
    "equipped.weapon",
    "pills",
    "pills.p_huichun",
    "artifacts",
    "artifacts.0",
    "artifacts.0.defId",
    "artifacts.0.level",
    "equippedArtifacts",
    "seenUids",
    "seenSeeded",
  ],
  cultivation: [
    "learned",
    "learned.m_taixuan",
    "mainGongfa",
    "subGongfa",
    "subGongfa.0",
    "buffs",
    "buffs.0",
    "buffs.0.defId",
    "buffs.0.endsAt",
    "gongfaBranch",
    "daoNotes",
  ],
  quests: [
    "counters",
    "counters.explores",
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
    "collections.equip.0",
    "collectedAt",
    "collectedAt.equip",
    "collectedMoment",
    "collectedMoment.equip",
    "titleMoments",
    "petMoments",
    "petCompanions",
    "lastCollectionViewAt",
  ],
  endgame: [
    "daoPath",
    "daoSource",
    "worldClears",
    "worldClears.w_qingyun",
    "trialRecords",
    "trialRecords.qisha",
    "trialRecords.qisha.clears",
    "trialRecords.qisha.bestRounds",
    "marks",
    "marks.0",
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
    "marks.0.replay.attack",
    "marks.0.replay.attack.m",
    "marks.0.replay.artifacts",
    "marks.0.replay.skills",
    "worldRun",
    "worldRun.worldId",
    "worldRun.layer",
    "worldRun.carriedHpPct",
    "worldRun.starFavor",
    "worldRun.rows",
    "worldRun.rows.0",
    "worldRun.sealedMods",
    "worldRun.sealedMods.attackPct",
    "voidWorld",
    "voidWorld.foes",
    "voidWorld.foes.0",
    "voidWorld.foes.0.skills",
    "voidWorld.foes.0.name",
    "voidWorld.guardian",
    "voidWorld.guardian.skills",
    "voidWorld.routes",
    "voidWorld.routes.0",
    "voidWorld.routes.0.0",
    "voidWorld.routes.0.0.foe",
    "dailyDoneDay",
    "milestones",
    "milestones.0",
    "milestones.0.id",
    "milestones.0.life",
    "milestones.0.at",
    "records",
    "records.fastest_world",
    "records.fastest_world.value",
    "records.fastest_world.note",
    "souls",
    "souls.0",
    "souls.0.uid",
    "souls.0.grade",
    "souls.0.type",
    "equippedSouls",
    "equippedSouls.0",
    "endgameTutorialSeen",
    "daoFruitTutorialSeen",
    "resourceDialogSeen",
  ],
  lore: [
    "materialLore",
    "materialLore.m_lingcao",
    "materialSeen",
    "recipeLore",
    "recipeLore.p_huichun",
    "blueprintLore",
    "skillExp",
    "skillExp.alchemy",
    "enemyLore",
    "enemySeen",
    "equipLore",
    "equipLore.good",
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
    "frac.ore",
    "frac.wudao",
    "veinMain",
    "veinPoints",
    "veinPoints.gather",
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
    "stock.0.minQualityRank",
    "stockedAt",
    "consign",
    "consign.0",
    "consign.0.slot",
    "consign.0.tier",
    "consign.0.qualityRank",
  ],
  bounty: [
    "orders",
    "orders.0",
    "orders.0.kind",
    "orders.0.kindId",
    "orders.0.target",
    "orders.0.tier",
    "orders.0.reward",
    "orders.0.extra",
    "orders.0.claimed",
    "bountyAt",
  ],
  apprentice: [
    "apprentices",
    "apprentices.0",
    "apprentices.0.uid",
    "apprentices.0.archId",
    "apprentices.0.level",
    "apprentices.0.bond",
    "apprentices.0.task",
    "apprentices.0.task.spec",
    "apprentices.0.task.startAt",
    "apprentices.0.task.finishAt",
    "apprentices.0.task.rewardMajor",
    "rebirthKarma",
  ],
  loadouts: [
    "list",
    "list.0",
    "list.0.id",
    "list.0.name",
    "list.0.mainGongfa",
    "list.0.equipment",
    "list.0.equipment.weapon",
    "list.0.subGongfa",
    "list.0.subGongfa.0",
    "list.0.artifactIds",
    "list.0.artifactIds.0",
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
    "decomposeRanks.0",
    "smartKeep",
    "smartKeep.minQuality",
    "privacyAccepted",
    "theme",
    "lastExportAt",
    "installNoticeDismissed",
    "dndEvents",
  ],
  resources: ["spiritStone", "qi", "herbs", "herbs.1", "herbs.5", "ore", "page", "dust", "wudao"],
  game: [
    "started",
    "createdAt",
    "lastActiveAt",
    "totalPlaySec",
    "createRerolls",
    "createProfile",
    "saveVersion",
  ],
  diag: [
    "errors",
    "errors.0",
    "errors.0.message",
    "errors.0.info",
    "errors.0.count",
    "errors.0.at",
  ],
  pacing: ["events", "events.0", "events.0.type", "events.0.at", "enabled"],
};

const CLASSIC: readonly unknown[] = [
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

/** 嵌套数组：数组套数组、数组里再套对象/空槽 */
const NESTED_ARRAYS: readonly unknown[] = [
  [[]],
  [[null]],
  [[{}]],
  [[[1]]],
  [[[{}]]],
  [{ a: [{}] }],
  [null, [], {}],
  [[1, "x", null]],
  [{ m: { e: {} } }],
  JSON.parse('[{"__proto__":{"polluted":true}}]'),
  JSON.parse('[[{"constructor":{"prototype":{"polluted":true}}}]]'),
];

/** own `__proto__` / `constructor` 键（JSON.parse 才造得出 own 属性） */
const PROTO_KEYS: readonly unknown[] = [
  JSON.parse('{"__proto__":{"polluted":true}}'),
  JSON.parse('{"__proto__":null}'),
  JSON.parse('{"__proto__":[]}'),
  JSON.parse('{"__proto__":"x"}'),
  JSON.parse('{"__proto__":{"m":1e308,"e":1e308}}'),
  JSON.parse('{"constructor":{"prototype":{"polluted":true}}}'),
  JSON.parse('{"constructor":null}'),
  JSON.parse('{"__proto__":{"toString":null}}'),
];

/** 超长 / 控制字符 / 不可见字符 */
const LONG_STRINGS: readonly unknown[] = [
  "x".repeat(4096),
  "玄".repeat(8192),
  "\u0000".repeat(1024),
  "a\n\u0000".repeat(512),
  "x".repeat(65536),
];

/** 日期串与伪时间戳 */
const DATE_STRINGS: readonly unknown[] = [
  "2025-12-14T12:00:00.000Z",
  "2025-12-14",
  "0000-00-00",
  "9999-12-31T23:59:59.999Z",
  "2025/12/14 12:00",
  "1970-01-01T00:00:00Z",
];

/** 半成品 GNum 与伪 GNum */
const GNUM_HALVES: readonly unknown[] = [
  { m: 1 },
  { e: 2 },
  { m: 1, e: "2" },
  { m: "1", e: 2 },
  { m: null, e: null },
  { m: 1e308, e: 308 },
  { m: 0, e: 1e308 },
  { m: -0, e: 0 },
  { m: 5e-324, e: -323 },
  { m: 1e308, e: -1e308 },
  { m: -1, e: 0 },
  [1, 2],
  "1e999",
  "Infinity",
];

/** 强制转原始值会抛 TypeError 的对象 */
const COERCION_BOMBS: readonly unknown[] = [
  JSON.parse('{"toString":null}'),
  JSON.parse('{"toString":{},"valueOf":{}}'),
  JSON.parse('{"toString":null,"valueOf":null}'),
];

type Family =
  | "classic"
  | "nested"
  | "proto"
  | "long"
  | "date"
  | "gnum"
  | "coerce"
  | "cross"
  | "dup"
  | "raw";

function rnd(rng: () => number, n: number): number {
  return Math.floor(rng() * n);
}
function pick<T>(rng: () => number, arr: readonly T[]): T {
  return arr[rnd(rng, arr.length)]!;
}
function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

const familyHits = new Map<string, number>();

function pickShape(rng: () => number): { family: Family; value: unknown } {
  const r = rng();
  const hit = (family: Family, value: unknown): { family: Family; value: unknown } => {
    familyHits.set(family, (familyHits.get(family) ?? 0) + 1);
    return { family, value };
  };
  if (r < 0.14) return hit("nested", pick(rng, NESTED_ARRAYS));
  if (r < 0.26) return hit("proto", pick(rng, PROTO_KEYS));
  if (r < 0.34) return hit("long", pick(rng, LONG_STRINGS));
  if (r < 0.44) return hit("date", pick(rng, DATE_STRINGS));
  if (r < 0.62) return hit("gnum", pick(rng, GNUM_HALVES));
  if (r < 0.74) return hit("coerce", pick(rng, COERCION_BOMBS));
  return hit("classic", pick(rng, CLASSIC));
}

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

function getPath(root: unknown, path: string): unknown {
  let cur: unknown = root;
  for (const part of path.split(".")) {
    if (!cur || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

interface Mutation {
  slice: SliceId;
  path?: string;
  value: unknown;
}

function goodFoe(name: string): Record<string, unknown> {
  return {
    name,
    icon: "void",
    atkR: 1,
    defR: 1,
    hpR: 1,
    speed: 1,
    skills: [{ name: "虚击", rate: 0.2, mult: 1.2 }],
    mods: {},
  };
}
function goodNode(id: string): Record<string, unknown> {
  return { id, name: `节点${id}`, desc: "虚界节点", foe: goodFoe(`敌${id}`), bonus: 0 };
}

/** 用真实 API 攒一份「富状态」基档 */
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
  player.suppressedSince = { qingyun: now - 1000 };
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
  player.titleId = TITLES[0]!.id;
  player.reincarnation = {
    ...player.reincarnation,
    count: 3,
    peakMajor: 7,
    daoFruit: 5,
    insight: 70,
    talents: ["t_jianxin"],
    heritage: ["danxin"],
    heritageUses: { danxin: 1 },
    vow: {
      themeId: "lt_jindan",
      at: now - 1000,
      base: {},
      baseBranches: 0,
      baseAvenged: 0,
      broken: false,
    },
    trial: { trialId: "tr_gu", at: now - 1000, paid: 24 },
    bonds: [
      {
        daoluId: "dl_qingli",
        name: "沈青璃",
        stage: "known",
        ending: "parted",
        shared: 2,
      },
    ],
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
  inventory.addArtifact(ARTIFACTS[1]!.id);
  const rng = new RandomService(mulberry32(1));
  inventory.addEquipment(generateEquipment(3, rng));
  inventory.addPill("p_huichun", 2);
  inventory.equippedArtifacts = ["af_muyu"];

  const cultivation = useCultivationStore();
  cultivation.learn("m_taixuan");
  cultivation.addBuff("buff_juling", now);
  const subGongfa = GONGFA.find((g) => g.type !== "main")!.id;
  cultivation.learn(subGongfa);
  cultivation.subGongfa = [subGongfa];

  const quests = useQuestsStore();
  const equipId = EQUIPMENT_TEMPLATES[0]!.id;
  const titleId = TITLES[0]!.id;
  const petId = PETS[0]!.id;
  quests.counters = { explores: 10 } as never;
  quests.achieved = [ACHIEVEMENTS[0]!.id];
  quests.achievedTiers = { [ACHIEVEMENTS[0]!.id]: 1 };
  quests.collections = {
    equip: [equipId],
    gongfa: ["m_taixuan"],
    pill: ["p_huichun"],
    artifact: ["af_muyu"],
    pet: [petId],
    event: [EVENTS[0]!.id],
    talent: ["t_jianxin"],
  };
  quests.titlesOwned = [titleId];
  quests.petCompanions = [petId];
  quests.collectedAt = { [`equip:${equipId}`]: now - 1000, [`pet:${petId}`]: now - 2000 };
  quests.collectedMoment = {
    [`equip:${equipId}`]: { life: 1, age: 20 },
    [`pet:${petId}`]: { life: 1, age: 20 },
  };
  quests.titleMoments = { [titleId]: { life: 1, age: 20 } };
  quests.petMoments = { [petId]: { life: 1, age: 20 } };

  const lore = useLoreStore();
  lore.advanceLore(MATERIALS[0]!.id, 1);
  lore.addRecipeMastery("p_huichun", 0.5);
  lore.equipLore = {
    [equipId]: { q: 2, t: 1, u: 1 },
  } as never;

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
  endgame.addSoul({ uid: "soul_2", type: "sword" as never, grade: 2, fromName: "赤霄剑" });
  endgame.equippedSouls = ["soul_1"];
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
  endgame.voidWorld = {
    id: "void",
    name: "虚界",
    seal: "虚",
    desc: "虚界",
    anchorTier: 1,
    entryCost: 10,
    rewardDaoSource: 2,
    fights: 3,
    healBetweenPct: 0.1,
    ruleText: ["规则"],
    rules: {},
    foes: [goodFoe("虚影")],
    guardian: goodFoe("守界者"),
    routes: [
      [goodNode("a"), goodNode("b")],
      [goodNode("c"), goodNode("d")],
      [goodNode("e"), goodNode("f")],
    ],
  } as never;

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
  adventure.eventMemories = {
    [EVENTS[0]!.id]: {
      eventId: EVENTS[0]!.id,
      times: 2,
      lastAt: now - 1000,
      lastChoiceIdx: 0,
    },
  } as never;

  const loadouts = useLoadoutsStore();
  loadouts.list = [
    {
      id: "l1",
      name: "试装",
      seal: "剑",
      mainGongfa: "m_taixuan",
      subGongfa: [subGongfa],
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

/** 同键重复：把基档里某个实体数组复制多份，可选地把其中一份改坏 */
interface DupTarget {
  slice: SliceId;
  path: string;
  /** 该数组里每一份要一并改坏的字段（相对元素） */
  fields: string[];
}
const DUP_TARGETS: readonly DupTarget[] = [
  { slice: "inventory", path: "items", fields: ["level", "uid"] },
  { slice: "inventory", path: "artifacts", fields: ["level", "defId"] },
  { slice: "endgame", path: "souls", fields: ["grade", "uid"] },
  { slice: "endgame", path: "marks", fields: ["at", "targetId"] },
  { slice: "endgame", path: "milestones", fields: ["at", "id"] },
  { slice: "cultivation", path: "buffs", fields: ["endsAt", "defId"] },
  { slice: "market", path: "stock", fields: ["count", "idx"] },
  { slice: "bounty", path: "orders", fields: ["target", "idx"] },
  { slice: "apprentice", path: "apprentices", fields: ["level", "uid"] },
  { slice: "loadouts", path: "list", fields: ["id", "name"] },
  { slice: "player", path: "nemeses", fields: ["lossCount", "enemyId"] },
  { slice: "player", path: "reincarnation.lives", fields: ["at", "index"] },
  { slice: "player", path: "reincarnation.bonds", fields: ["shared", "daoluId"] },
  { slice: "quests", path: "collections.equip", fields: [] },
];

/** 跨分片交叉坏值：两片共读同一个事实时，一处坏一处好（或两处各坏） */
function crossMutations(rng: () => number): Mutation[] {
  const both = (): { family: Family; value: unknown } => pickShape(rng);
  const a = both();
  const b = both();
  const cases: Array<Mutation[]> = [
    // 称号：佩着的 id 与拥有表各写一处
    [
      { slice: "player", path: "titleId", value: a.value },
      { slice: "quests", path: "titlesOwned", value: b.value },
    ],
    // 灵兽：佩着的 id 与收录表
    [
      { slice: "player", path: "petId", value: a.value },
      { slice: "quests", path: "collections.pet", value: b.value },
    ],
    // 道侣：当前关系与历世同行
    [
      { slice: "player", path: "bond", value: a.value },
      { slice: "player", path: "reincarnation.bonds", value: b.value },
    ],
    // 传承记账：已知 id + 强制转原始值的值（F71 的同族）
    [
      {
        slice: "player",
        path: "reincarnation.heritageUses",
        value: { danxin: pick(rng, COERCION_BOMBS) },
      },
      { slice: "player", path: "reincarnation.heritage", value: b.value },
    ],
    // 装备：行囊与佩戴槽互为悬空
    [
      { slice: "inventory", path: "items", value: a.value },
      { slice: "inventory", path: "equipped", value: b.value },
    ],
    // 构筑快照 vs 行囊/功法/法宝
    [
      { slice: "loadouts", path: "list", value: a.value },
      { slice: "inventory", path: "artifacts", value: b.value },
    ],
    // 器魂持有池 vs 装配表
    [
      { slice: "endgame", path: "souls", value: a.value },
      { slice: "endgame", path: "equippedSouls", value: b.value },
    ],
    // 虚界 vs 虚界远征
    [
      { slice: "endgame", path: "voidWorld", value: a.value },
      { slice: "endgame", path: "worldRun", value: b.value },
    ],
    // 已靖地界 vs 复聚表 vs 镇压权益
    [
      { slice: "adventure", path: "cleared", value: a.value },
      { slice: "adventure", path: "revived", value: b.value },
      { slice: "player", path: "suppressedRegions", value: pickShape(rng).value },
    ],
    // 收录表 vs 首次收录时刻
    [
      { slice: "quests", path: "collections", value: a.value },
      { slice: "quests", path: "collectedAt", value: b.value },
    ],
    // 功法：已学表 / 主修 / 辅修三处互指
    [
      { slice: "cultivation", path: "learned", value: a.value },
      { slice: "cultivation", path: "mainGongfa", value: b.value },
      { slice: "cultivation", path: "subGongfa", value: pickShape(rng).value },
    ],
    // 洞府等级 vs 灵脉点数 vs 资源灵气上限
    [
      { slice: "dongfu", path: "levels", value: a.value },
      { slice: "dongfu", path: "veinPoints", value: b.value },
      { slice: "resources", path: "qi", value: pickShape(rng).value },
    ],
    // 坊市货架 vs 寄卖
    [
      { slice: "market", path: "stock", value: a.value },
      { slice: "market", path: "consign", value: b.value },
    ],
    // 悬赏单 vs 行囊/丹药
    [
      { slice: "bounty", path: "orders", value: a.value },
      { slice: "inventory", path: "pills", value: b.value },
    ],
    // 弟子任务 vs 玩家境界
    [
      { slice: "apprentice", path: "apprentices", value: a.value },
      { slice: "player", path: "major", value: pick(rng, [0, 3, 7, 20, 1e9, -1, 0.5]) },
    ],
    // 天界纪录 vs 试炼记录
    [
      { slice: "endgame", path: "records", value: a.value },
      { slice: "endgame", path: "trialRecords", value: b.value },
    ],
    // 伤害天花板：灵根成长 + 修为 + 灵气
    [
      { slice: "player", path: "linggen.growthMult", value: pick(rng, [1e308, -1, 1e-323, "x"]) },
      { slice: "player", path: "exp", value: pickShape(rng).value },
      { slice: "resources", path: "spiritStone", value: pickShape(rng).value },
    ],
    // 事件记忆 vs 奇缘链 / 机缘选择
    [
      { slice: "adventure", path: "eventMemories", value: a.value },
      { slice: "player", path: "eventChains", value: b.value },
      { slice: "player", path: "fortuneChoices", value: pickShape(rng).value },
    ],
  ];
  return pick(rng, cases);
}

function generateMutations(seed: number, index: number, base: Record<string, unknown>): Mutation[] {
  const rng = mulberry32((seed + index * 0x9e3779b1) | 0);
  const slices = Object.keys(PATHS) as SliceId[];
  const mutations: Mutation[] = [];
  if (index < slices.length) {
    const slice = slices[index]!;
    const path = pick(rng, PATHS[slice]);
    const shape = pickShape(rng);
    return [{ slice, path, value: shape.value }];
  }
  const roll = rng();
  if (roll < 0.2) {
    familyHits.set("cross", (familyHits.get("cross") ?? 0) + 1);
    return crossMutations(rng);
  }
  if (roll < 0.36) {
    familyHits.set("dup", (familyHits.get("dup") ?? 0) + 1);
    const target = pick(rng, DUP_TARGETS);
    const arr = getPath(base[target.slice], target.path);
    if (Array.isArray(arr) && arr.length > 0) {
      const copies = Array.from({ length: 2 + rnd(rng, 3) }, () => clone(pick(rng, arr)));
      for (const copy of copies) {
        if (!copy || typeof copy !== "object") continue;
        if (rng() < 0.6 && target.fields.length > 0) {
          setPath(copy as Record<string, unknown>, pick(rng, target.fields), pickShape(rng).value);
        }
      }
      return [{ slice: target.slice, path: target.path, value: copies }];
    }
    return [{ slice: "resources", path: "qi", value: -1 }];
  }
  if (roll < 0.52) {
    familyHits.set("whole", (familyHits.get("whole") ?? 0) + 1);
    const n = 1 + rnd(rng, 3);
    for (let i = 0; i < n; i += 1) {
      const slice = pick(rng, slices);
      if (slice === "game") {
        // game 必须仍是对象（导入门槛），整片坏形只取对象/数组
        mutations.push({ slice, value: pick(rng, [{}, [], { started: "x" }]) });
        continue;
      }
      let value = pickShape(rng).value;
      if (slice === "player" && (value === null || typeof value !== "object")) value = null;
      mutations.push({ slice, value });
    }
    return mutations;
  }
  const n = 1 + rnd(rng, 6);
  for (let i = 0; i < n; i += 1) {
    const slice = pick(rng, slices);
    mutations.push({ slice, path: pick(rng, PATHS[slice]), value: pickShape(rng).value });
  }
  return mutations;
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

function shown(v: unknown): string {
  try {
    return JSON.stringify(v) ?? String(v);
  } catch {
    return `[${typeof v}]`;
  }
}

/** 资源账 / 境界号 / 关键字段的定值不变量（I23） */
function coreInvariantIssues(): string[] {
  const issues: string[] = [];
  const player = usePlayerStore();
  const resources = useResourcesStore();
  if (!Number.isInteger(player.major) || player.major < 0)
    issues.push(`major=${shown(player.major)}`);
  if (!Number.isInteger(player.sub) || player.sub < 0) issues.push(`sub=${shown(player.sub)}`);
  const qiCap = player.qiBankCapValue;
  if (!Number.isFinite(resources.qi) || resources.qi < 0) issues.push(`qi=${shown(resources.qi)}`);
  if (Number.isFinite(qiCap) && resources.qi > qiCap) {
    issues.push(`qi=${shown(resources.qi)} > bank=${shown(qiCap)}`);
  }
  if (resources.spiritStone.m < 0 || !Number.isFinite(resources.spiritStone.m)) {
    issues.push(`spiritStone=${shown(resources.spiritStone)}`);
  }
  for (const grade of [1, 2, 3, 4, 5] as const) {
    const v = resources.herbs[grade];
    if (!Number.isFinite(v) || v < 0) issues.push(`herbs.${grade}=${shown(v)}`);
  }
  for (const key of ["ore", "page", "dust", "wudao"] as const) {
    const v = resources[key];
    if (!Number.isFinite(v) || v < 0) issues.push(`${key}=${shown(v)}`);
  }
  const lore = useLoreStore();
  if (!(lore.studyFrac >= 0 && lore.studyFrac < 1))
    issues.push(`studyFrac=${shown(lore.studyFrac)}`);
  const count = player.reincarnation.count;
  if (!Number.isInteger(count) || count < 0) issues.push(`reincarnation.count=${shown(count)}`);
  if (!Number.isFinite(player.reincarnation.insight) || player.reincarnation.insight < 0) {
    issues.push(`reincarnation.insight=${shown(player.reincarnation.insight)}`);
  }
  const endgame = useEndgameStore();
  for (let i = 0; i < endgame.marks.length; i += 1) {
    const m = endgame.marks[i]!;
    for (const key of ["life", "rounds", "at"] as const) {
      if (!Number.isInteger(m[key]) || m[key] < 0)
        issues.push(`marks[${i}].${key}=${shown(m[key])}`);
    }
    for (const key of ["targetName", "buildName", "powerText"] as const) {
      if (typeof m[key] !== "string") issues.push(`marks[${i}].${key} 非字符串`);
    }
    if (typeof m.cleared !== "boolean") issues.push(`marks[${i}].cleared 非布尔`);
  }
  for (const [id, r] of Object.entries(endgame.trialRecords)) {
    if (!Number.isInteger(r.clears) || r.clears < 0) issues.push(`trialRecords.${id}.clears`);
    if (!Number.isInteger(r.bestRounds) || r.bestRounds < 0)
      issues.push(`trialRecords.${id}.bestRounds`);
  }
  const dongfu = useDongfuStore();
  const veinKeys = Object.keys(dongfu.veinPoints).sort().join(",");
  const veinExpected = VEINS.map((v) => v.id)
    .sort()
    .join(",");
  if (veinKeys !== veinExpected) issues.push(`veinPoints keys=${veinKeys}`);
  if (!Number.isFinite(dongfu.veinTotal)) issues.push(`veinTotal=${shown(dongfu.veinTotal)}`);
  const market = useMarketStore();
  for (let i = 0; i < market.stock.length; i += 1) {
    const slot = market.stock[i]!;
    if (slot.kind === "pill" || slot.kind === "material") {
      if (!Number.isInteger(slot.count) || slot.count < 1 || slot.count > MARKET_MAT_COUNT) {
        issues.push(`market.stock[${i}].count=${shown(slot.count)}`);
      }
    }
    if (!Number.isFinite(toNum(slot.price))) issues.push(`market.stock[${i}].price 非有限`);
  }
  for (let i = 0; i < market.consign.length; i += 1) {
    const post = market.consign[i]!;
    if (!Number.isInteger(post.slot) || post.slot < 0) issues.push(`consign[${i}].slot`);
    if (
      !Number.isInteger(post.tier) ||
      post.tier > Math.max(...EQUIPMENT_TEMPLATES.map((t) => t.tier))
    ) {
      issues.push(`consign[${i}].tier=${shown(post.tier)}`);
    }
    if (post.qualityRank < 0 || post.qualityRank > QUALITIES.length - 1) {
      issues.push(`consign[${i}].qualityRank=${shown(post.qualityRank)}`);
    }
  }
  const inventory = useInventoryStore();
  const uids = new Set(inventory.items.map((it) => it.uid));
  if (uids.size !== inventory.items.length) issues.push(`items uid 重复`);
  for (const [slot, uid] of Object.entries(inventory.equipped)) {
    if (typeof uid !== "string" || !uids.has(uid)) issues.push(`equipped.${slot} 悬空`);
  }
  const artifactIds = new Set(inventory.artifacts.map((a) => a.defId));
  if (artifactIds.size !== inventory.artifacts.length) issues.push(`artifacts defId 重复`);
  if (inventory.equippedArtifacts.some((id) => !artifactIds.has(id))) {
    issues.push(`equippedArtifacts 悬空`);
  }
  const soulUids = new Set(endgame.souls.map((s) => s.uid));
  if (endgame.equippedSouls.some((uid) => !soulUids.has(uid))) {
    issues.push(`equippedSouls 悬空`);
  }
  if (endgame.equippedSouls.length > 3) issues.push(`equippedSouls 超槽`);
  return issues;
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
  const loadouts = useLoadoutsStore();

  grab("player.realm", () => player.realm);
  grab("player.realmName", () => player.realmName);
  grab("player.subName", () => player.subName);
  grab("player.expReq", () => player.expReq);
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
  grab("inventory.newItems", () => inventory.newItems);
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
  grab("endgame.activeSouls", () => endgame.activeSouls);
  grab("quests.currentMainQuest", () => quests.currentMainQuest);
  grab("quests.hasCollectionNew", () => quests.hasCollectionNew);
  grab("quests.daily", () => quests.daily);
  grab("lore.masteredMaterialCount", () => lore.masteredMaterialCount);
  grab("lore.knownRecipeCount", () => lore.knownRecipeCount);
  grab("market.stock", () => market.stock.length);
  grab("market.consign", () => market.consign.length);
  grab("bounty.orders", () => bounty.orders.length);
  grab("apprentice.apprentices", () => apprentice.apprentices.length);
  grab("loadouts.list", () => loadouts.list.length);
  for (const l of loadouts.list) {
    grab(`applyLoadout(${l.id})`, () => applyLoadout(l.id));
  }
  grab("voidWorld.wolfSnap", () => {
    if (!endgame.voidWorld) return;
    const ref = { attack: gn(1), defense: gn(1), maxHp: gn(1) };
    for (const shape of expeditionForecastFoes(endgame.voidWorld)) {
      worldFoeSnap(shape, ref as never);
    }
  });

  grab("cultivatorProfile", () => cultivatorProfile(endgame.marks));
  grab("currentDaoNarrative", () => currentDaoNarrative());
  grab("legacyComparisons", () => legacyComparisons(endgame.marks));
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
  for (let i = 0; i < endgame.marks.length; i += 1) {
    grab(`markRules[${i}]`, () => markRules(endgame.marks[i]!));
  }
  return issues;
}

/** 严格口径：NaN / ±Infinity / -0 / undefined 都要能区分（不落 JSON 的折叠里） */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (typeof value === "number") {
    if (Number.isNaN(value)) return { $number: "NaN" };
    if (value === Number.POSITIVE_INFINITY) return { $number: "Infinity" };
    if (value === Number.NEGATIVE_INFINITY) return { $number: "-Infinity" };
    if (Object.is(value, -0)) return { $number: "-0" };
    return value;
  }
  if (value === undefined) return { $undefined: true };
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = canonical((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

function snapshotAll(): string {
  const out: Record<string, unknown> = {};
  for (const [slice, use] of Object.entries(STORES)) {
    out[slice] = canonical((use as () => { $state: unknown })().$state);
  }
  return JSON.stringify(out);
}

function stationErrors(): string[] {
  return useDiagStore()
    .errors.filter((e) => e.info === "sanitize.store")
    .map((e) => e.message);
}

interface CaseResult {
  issues: string[];
  station: string[];
}

function runCase(data: Record<string, unknown>, checkFixpoint: boolean): CaseResult {
  resetSaveWorld();
  const issues: string[] = [];
  let station: string[] = [];
  try {
    const err = importSaveText(
      JSON.stringify({ game: "xuanshu", version: 2, exportedAt: Date.now(), data }),
    );
    if (err !== null) return { issues: [`import rejected: ${err}`], station };
  } catch (e) {
    return { issues: [`import threw: ${(e as Error).message}`], station };
  }
  try {
    bootStores();
  } catch (e) {
    return { issues: [`boot threw: ${(e as Error).message}`], station };
  }
  try {
    sanitizeOfflineInputs();
  } catch (e) {
    issues.push(`sanitize threw: ${(e as Error).message}`);
  }
  station = stationErrors();
  if (station.length > 0) issues.push(`station failed: ${station.join(" | ")}`);
  for (const [name, use] of Object.entries(STORES)) {
    try {
      scanNumbers((use as () => { $state: unknown })().$state, name, issues, new Set());
    } catch (e) {
      issues.push(`${name}.$state: ${(e as Error).message}`);
    }
  }
  try {
    issues.push(...coreInvariantIssues());
  } catch (e) {
    issues.push(`invariants threw: ${(e as Error).message}`);
  }
  try {
    issues.push(...consumerIssues());
  } catch (e) {
    issues.push(`consumer probe threw: ${(e as Error).message}`);
  }
  // 修形幂等：第二次修形不得再报站失败 / 不得破坏不变量。
  let snapshot2: string | null = null;
  try {
    sanitizeOfflineInputs();
  } catch (e) {
    issues.push(`sanitize#2 threw: ${(e as Error).message}`);
  }
  const station2 = stationErrors();
  if (station2.length > station.length) issues.push(`station#2 failed: ${station2.join(" | ")}`);
  try {
    issues.push(...coreInvariantIssues().map((s) => `after#2 ${s}`));
  } catch (e) {
    issues.push(`invariants#2 threw: ${(e as Error).message}`);
  }
  if (checkFixpoint) {
    snapshot2 = snapshotAll();
    try {
      sanitizeOfflineInputs();
    } catch (e) {
      issues.push(`sanitize#3 threw: ${(e as Error).message}`);
    }
    const snapshot3 = snapshotAll();
    if (snapshot2 !== snapshot3) issues.push(`修形未收敛：第三次修形仍改变 $state`);
  }
  return { issues, station };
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
    .map((m) => `${m.slice}${m.path ? `.${m.path}` : ""}=${shown(m.value)}`)
    .join(" ; ");
}

// ---------------------------------------------------------------------------
// 夹具与旧实现（故障注入用）
// ---------------------------------------------------------------------------

/** 真实导入链：信封 → importSaveText → bootStores → 可选故障注入 → 17 站修形 */
function loadEnvelope(data: Record<string, unknown>, install?: () => void): string[] {
  resetSaveWorld();
  const err = importSaveText(
    JSON.stringify({ game: "xuanshu", version: 2, exportedAt: Date.now(), data }),
  );
  expect(err, "夹具失效：这份坏档应当通过导入门槛").toBeNull();
  bootStores();
  install?.();
  sanitizeOfflineInputs();
  return stationErrors();
}

/** 父版本 `player.ts` 的 `sanitizeHeritageUses` 逐字转录（裸 Number） */
function oldSanitizeHeritageUses(raw: unknown): Record<string, number> {
  const src = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const out: Record<string, number> = {};
  for (const [id, n] of Object.entries(src)) {
    if (!heritageDef(id)) continue;
    const v = Number(n);
    const max = craftGuaranteeCrafts([id as HeritageId]) || 1;
    if (Number.isFinite(v) && v > 0) out[id] = Math.min(Math.floor(v), max);
  }
  return out;
}

/** 父版本 `loadouts.ts` 的 sanitize 逐字转录（只查外层） */
function oldLoadoutSanitize(): void {
  const store = useLoadoutsStore();
  store.list = asArray<Loadout>(store.list).filter(
    (l) =>
      l !== null &&
      typeof l === "object" &&
      typeof l.id === "string" &&
      l.equipment !== null &&
      typeof l.equipment === "object" &&
      !Array.isArray(l.equipment) &&
      Array.isArray(l.subGongfa) &&
      Array.isArray(l.artifactIds),
  );
}

/** 父版本 `applyLoadout` 里读 subGongfa 的那三行逐字转录（对象属性键会抛） */
function oldLoadoutSubCrash(loadout: Loadout): void {
  const cultivation = useCultivationStore();
  const wantedSubs = [...new Set(loadout.subGongfa)];
  const validSubs = wantedSubs.filter((g) => gongfaDef(g)?.type !== "main");
  validSubs.filter((g) => cultivation.learned[g]);
}

/** 父版本 `sanitizeVoidWorld` 的通过条件逐字转录（浅层：只认名字与行列数） */
function oldShallowVoidWorld(raw: unknown): CelestialWorldDef | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const w = raw as CelestialWorldDef;
  if (w.id !== "void" || typeof w.name !== "string" || !w.name) return null;
  if (typeof w.seal !== "string" || typeof w.desc !== "string") return null;
  if (
    !Number.isFinite(w.anchorTier) ||
    !Number.isFinite(w.entryCost) ||
    !Number.isFinite(w.rewardDaoSource) ||
    !Number.isFinite(w.fights) ||
    w.fights <= 0 ||
    !Number.isFinite(w.healBetweenPct)
  )
    return null;
  if (!Array.isArray(w.ruleText) || w.ruleText.length === 0) return null;
  if (w.ruleText.some((line) => typeof line !== "string")) return null;
  if (!w.rules || typeof w.rules !== "object" || Array.isArray(w.rules)) return null;
  if (!Array.isArray(w.foes) || w.foes.length === 0) return null;
  if (w.foes.some((f) => !f || typeof f !== "object" || typeof f.name !== "string")) return null;
  if (
    !w.guardian ||
    typeof w.guardian !== "object" ||
    typeof w.guardian.name !== "string" ||
    !Array.isArray(w.guardian.skills)
  )
    return null;
  if (!Array.isArray(w.routes) || w.routes.length !== 3) return null;
  for (const row of w.routes) {
    if (!Array.isArray(row) || row.length < 2) return null;
    for (const n of row) {
      if (!n || typeof n !== "object" || !n.foe || typeof n.foe.name !== "string") return null;
    }
  }
  return w;
}

const BOMB = (): unknown => JSON.parse('{"toString":null}');

function minimalVoidWorld(): Record<string, unknown> {
  return {
    id: "void",
    name: "虚界",
    seal: "虚",
    desc: "虚界",
    anchorTier: 1,
    entryCost: 10,
    rewardDaoSource: 2,
    fights: 3,
    healBetweenPct: 0.1,
    ruleText: ["规则"],
    rules: {},
    foes: [{ name: "虚影" }],
    guardian: { name: "守界者", skills: [] },
    routes: [
      [{ foe: { name: "虚影" } }, { foe: { name: "虚影" } }],
      [{ foe: { name: "虚影" } }, { foe: { name: "虚影" } }],
      [{ foe: { name: "虚影" } }, { foe: { name: "虚影" } }],
    ],
  };
}

function badLoadoutData(): Record<string, unknown> {
  const data = clone(makeBase());
  const loadouts = data.loadouts as Record<string, unknown>;
  loadouts.list = [
    {
      id: "l1",
      name: 12345,
      seal: {},
      mainGongfa: {},
      subGongfa: [BOMB(), "m_taixuan"],
      artifactIds: [BOMB()],
      equipment: { weapon: BOMB(), bogusSlot: "x" },
    },
  ];
  return data;
}

function sealedRunData(): Record<string, unknown> {
  const data = clone(makeBase());
  const endgame = data.endgame as Record<string, unknown>;
  endgame.daoPath = "fate";
  const run = clone(endgame.worldRun as Record<string, unknown>);
  run.worldId = "void";
  run.layer = 1;
  run.sealedMods = { attackPct: BOMB() };
  endgame.worldRun = run;
  return data;
}

// ---------------------------------------------------------------------------
// F71：修形链第一站的单键转原始值炸弹
// ---------------------------------------------------------------------------

describe("整档新形状 fuzz · F71–F74", () => {
  it("F71：heritageUses 坏值不再让 player 站抛错，下游字段照常修形", () => {
    const data = {
      game: { started: true },
      player: {
        major: 3,
        reincarnation: { count: 3, heritageUses: { danxin: BOMB() } },
        nemeses: "x",
      },
    };
    const errors = loadEnvelope(data);
    expect(errors, "player 站不该再抛错").toEqual([]);
    const player = usePlayerStore();
    expect(player.reincarnation.heritageUses, "坏转换值该被丢掉，不是原样留着").toEqual({});
    expect(player.nemeses, "第一站没抛，后面的字段才修得到").toEqual([]);
    sanitizeOfflineInputs();
    expect(player.reincarnation.heritageUses, "二次修形仍是不动点").toEqual({});
  });

  it("F71 故障注入：旧实现（裸 Number）在同一输入上让第一站抛错", () => {
    const errors = loadEnvelope(
      {
        game: { started: true },
        player: {
          major: 3,
          reincarnation: { count: 3, heritageUses: { danxin: BOMB() } },
          nemeses: "x",
        },
      },
      () => {
        const player = usePlayerStore();
        const rawUses = player.reincarnation.heritageUses;
        player.sanitize = (): void => {
          oldSanitizeHeritageUses(rawUses);
        };
      },
    );
    console.log("F71 旧实现站失败:", errors.join(" | "));
    expect(errors.join("\n"), "旧 Number() 在对象值上抛 TypeError").toContain(
      "Cannot convert object to primitive value",
    );
    expect(usePlayerStore().nemeses, "旧实现整站跳过，下游字段保持坏值").toBe("x");
  });

  // -------------------------------------------------------------------------
  // F72：构筑快照只查外层
  // -------------------------------------------------------------------------

  it("F72：构筑快照逐项修形，applyLoadout 对坏 list 不抛", () => {
    const errors = loadEnvelope(badLoadoutData());
    expect(errors, "loadouts 站不该抛错").toEqual([]);
    const store = useLoadoutsStore();
    expect(store.list, "坏 list 要整条留下并经修形").toHaveLength(1);
    const loadout = store.list[0]!;
    expect(typeof loadout.name, "name 必须是字符串").toBe("string");
    expect(loadout.mainGongfa, "非字符串 mainGongfa 置 null").toBeNull();
    expect(loadout.subGongfa.every((g) => typeof g === "string")).toBe(true);
    expect(loadout.subGongfa, "对象元素被丢；已学且非 main 类的保留").toEqual(["m_taixuan"]);
    expect(loadout.artifactIds.every((a) => typeof a === "string")).toBe(true);
    expect(loadout.artifactIds).toEqual([]);
    for (const [slot, uid] of Object.entries(loadout.equipment)) {
      expect(Object.prototype.hasOwnProperty.call(EQUIP_SLOT_NAMES, slot), `未知槽位 ${slot}`).toBe(
        true,
      );
      expect(typeof uid).toBe("string");
    }
    expect(() => applyLoadout("l1"), "切换构筑不该抛错").not.toThrow();
  });

  it("F72 故障注入：旧 sanitize（只查外层）下 applyLoadout 仍抛", () => {
    const errors = loadEnvelope(badLoadoutData(), () => {
      useLoadoutsStore().sanitize = oldLoadoutSanitize;
    });
    expect(errors, "旧 sanitize 自己不抛").toEqual([]);
    const list = useLoadoutsStore().list;
    console.log("F72 旧实现 list:", JSON.stringify(list.map((l) => l.subGongfa)));
    expect(list[0]!.subGongfa[0], "旧实现把对象留在 subGongfa").toEqual(BOMB());
    expect(
      () => oldLoadoutSubCrash(list[0]!),
      "旧 applyLoadout 用对象当属性键读 learned，抛 TypeError",
    ).toThrow("Cannot convert object to primitive value");
  });

  // -------------------------------------------------------------------------
  // F73：虚界只验名字
  // -------------------------------------------------------------------------

  it("F73：形状不全的虚界整块作废，远征预估消费不会崩", () => {
    const data = clone(makeBase());
    const endgame = data.endgame as Record<string, unknown>;
    endgame.voidWorld = minimalVoidWorld();
    const errors = loadEnvelope(data);
    expect(errors, "endgame 站不该抛错").toEqual([]);
    const store = useEndgameStore();
    expect(store.voidWorld, "缺 skills 的最小虚界整块作废").toBeNull();
    expect(store.worldRun, "虚界没了，在途虚界远征也一并作废").toBeNull();
    expect(() => {
      if (store.voidWorld) {
        const ref = { attack: gn(1), defense: gn(1), maxHp: gn(1) };
        for (const shape of expeditionForecastFoes(store.voidWorld)) {
          worldFoeSnap(shape, ref as never);
        }
      }
    }, "界面消费路径不该再读到半截世界").not.toThrow();
  });

  it("F73 兼容真实世界数据：真实天界换 id 成虚界后不被误杀", () => {
    const data = clone(makeBase());
    const endgame = data.endgame as Record<string, unknown>;
    endgame.voidWorld = { ...clone(CELESTIAL_WORLDS[0]!), id: "void" };
    const errors = loadEnvelope(data);
    expect(errors, "endgame 站不该抛错").toEqual([]);
    const store = useEndgameStore();
    expect(
      store.voidWorld,
      "由真实 WorldFoeShape/WorldRouteNode 组成的世界必须留下",
    ).not.toBeNull();
    const ref = { attack: gn(1), defense: gn(1), maxHp: gn(1) };
    expect(() => {
      for (const shape of expeditionForecastFoes(store.voidWorld!)) {
        worldFoeSnap(shape, ref as never);
      }
    }).not.toThrow();
  });

  it("F73 故障注入：旧浅层修形留下半截虚界，worldFoeSnap/previewFight 抛错", () => {
    const data = clone(makeBase());
    const endgamePart = data.endgame as Record<string, unknown>;
    endgamePart.daoPath = "fate";
    endgamePart.voidWorld = minimalVoidWorld();
    let rawWorld: unknown;
    loadEnvelope(data, () => {
      const endgame = useEndgameStore();
      rawWorld = endgame.voidWorld;
      const original = endgame.sanitize.bind(endgame);
      endgame.sanitize = (): void => {
        original();
        const kept = oldShallowVoidWorld(rawWorld);
        if (kept) endgame.voidWorld = kept;
      };
    });
    const store = useEndgameStore();
    expect(store.voidWorld, "旧实现把最小虚界留下了").not.toBeNull();
    const ref = { attack: gn(1), defense: gn(1), maxHp: gn(1) };
    let worldSnapError = "";
    try {
      worldFoeSnap(expeditionForecastFoes(store.voidWorld!)[0]!, ref as never);
    } catch (e) {
      worldSnapError = (e as Error).message;
    }
    console.log("F73 旧实现 worldFoeSnap:", worldSnapError);
    expect(worldSnapError).toContain("map");
    let previewError = "";
    try {
      previewFight(expeditionForecastFoes(store.voidWorld!)[0]!, undefined, undefined as never, {
        worldId: "void",
        pactId: null,
        gateId: null,
      });
    } catch (e) {
      previewError = (e as Error).message;
    }
    expect(previewError).toContain("map");
  });

  // -------------------------------------------------------------------------
  // F74：worldRun 原样透传 sealedMods
  // -------------------------------------------------------------------------

  it("F74：sealedMods 按词条修形，fate 远征下一步不抛", () => {
    const errors = loadEnvelope(sealedRunData());
    expect(errors, "endgame 站不该抛错").toEqual([]);
    const endgame = useEndgameStore();
    expect(endgame.worldRun, "虚界与远征都应保留").not.toBeNull();
    expect(endgame.worldRun?.sealedMods, "坏对象词条被清掉").toBeUndefined();
    expect(() => chooseRouteNode(0), "下一步战斗不该因坏 sealedMods 抛错").not.toThrow();
  });

  it("F74 故障注入：旧实现原样透传 sealedMods，chooseRouteNode 抛错", () => {
    let rawSealed: unknown;
    loadEnvelope(sealedRunData(), () => {
      const endgame = useEndgameStore();
      rawSealed = endgame.worldRun?.sealedMods;
      const original = endgame.sanitize.bind(endgame);
      endgame.sanitize = (): void => {
        original();
        if (endgame.worldRun && rawSealed !== undefined) {
          endgame.worldRun = { ...endgame.worldRun, sealedMods: rawSealed as never };
        }
      };
    });
    expect(useEndgameStore().worldRun?.sealedMods, "旧实现留下了坏词条").toEqual({
      attackPct: BOMB(),
    });
    expect(() => chooseRouteNode(0), "旧实现 runSnap→stackedMods 用对象做乘法抛 TypeError").toThrow(
      "Cannot convert object to primitive value",
    );
  });

  // -------------------------------------------------------------------------
  // B59：坏档域夹回，正常快照不动
  // -------------------------------------------------------------------------

  it("B59：极端 GNum / 超大法宝等级在修形时夹回，replayMark 输出有限格式化", () => {
    const data = clone(makeBase());
    const endgamePart = data.endgame as Record<string, unknown>;
    const marks = clone(endgamePart.marks as unknown[]);
    const first = marks[0] as Record<string, unknown>;
    const replay = first.replay as Record<string, unknown>;
    replay.attack = { m: 1e308, e: 1e308 };
    replay.defense = { m: 1e308, e: 1e308 };
    replay.maxHp = { m: 1e308, e: 1e308 };
    replay.artifacts = [{ defId: "af_muyu", level: 1e308 }];
    first.replay = replay;
    endgamePart.marks = marks;
    const errors = loadEnvelope(data);
    expect(errors, "修形不把这类值当坏值丢掉").toEqual([]);
    const mark = useEndgameStore().marks[0]!;
    expect(mark.replay?.attack, "非归一 GNum 归一并夹到 e300").toEqual({ m: 1, e: 300 });
    expect(mark.replay?.defense).toEqual({ m: 1, e: 300 });
    expect(mark.replay?.maxHp).toEqual({ m: 1, e: 300 });
    expect(mark.replay?.artifacts[0]?.level, "法宝等级夹回持有表上限").toBe(ARTIFACT_MAX_LEVEL);
    expect(Number.isFinite(toNum(mark.replay!.attack)), "toNum 应有限").toBe(true);
    const snap = snapFromReplay("忆战", mark.replay!);
    expect(snap.attack).toEqual({ m: 1, e: 300 });
    // 正常快照（第二枚道痕仍是 gn(10)）逐字段不变
    expect(useEndgameStore().marks[1]!.replay?.attack, "正常快照不该被改").toEqual({
      m: 1,
      e: 1,
    });
    const result = replayMark(mark);
    expect(result, "反例世界应在，忆战应能重打").not.toBeNull();
    expect(
      result!.report.rows.every((row) => Number.isFinite(row.hpLeftPct)),
      "血量比应有限",
    ).toBe(true);
    const dmgs = result!.report.rows
      .flatMap((row) => (row.logs ?? []).map((log) => log.dmg))
      .filter((dmg): dmg is string => dmg !== undefined);
    expect(dmgs.length, "忆战战报应有伤害读数").toBeGreaterThan(0);
    for (const dmg of dmgs) {
      expect(dmg, `dmg="${dmg}" 不是有限格式化（旧实现会拼出 e1e+308）`).toMatch(
        /^-?\d+(?:\.\d+)?(?:[万亿兆京垓秭穰沟涧正载极]|e\d+)?$/,
      );
    }
  });

  it("B59 故障注入：旧实现原样保留极端 GNum，replayMark 打出 e1e+308", () => {
    const data = clone(makeBase());
    const endgamePart = data.endgame as Record<string, unknown>;
    const marks = clone(endgamePart.marks as unknown[]);
    const first = marks[0] as Record<string, unknown>;
    const replay = first.replay as Record<string, unknown>;
    replay.attack = { m: 1e308, e: 1e308 };
    replay.defense = { m: 1e308, e: 1e308 };
    replay.maxHp = { m: 1e308, e: 1e308 };
    replay.artifacts = [{ defId: "af_muyu", level: 1e308 }];
    first.replay = replay;
    endgamePart.marks = marks;
    let rawReplay: unknown;
    const errors = loadEnvelope(data, () => {
      const endgame = useEndgameStore();
      rawReplay = clone(endgame.marks[0]!.replay);
      const original = endgame.sanitize.bind(endgame);
      endgame.sanitize = (): void => {
        original();
        if (rawReplay) {
          endgame.marks = endgame.marks.map((m, i) =>
            i === 0 ? { ...m, replay: clone(rawReplay) as never } : m,
          );
        }
      };
    });
    expect(errors).toEqual([]);
    const mark = useEndgameStore().marks[0]!;
    expect(mark.replay?.attack, "旧实现：非归一 GNum 原样").toEqual({ m: 1e308, e: 1e308 });
    expect(mark.replay?.artifacts[0]?.level, "旧实现：法宝等级不夹上限").toBe(1e308);
    expect(Number.isFinite(toNum(mark.replay!.attack)), "旧实现：toNum 溢出").toBe(false);
    const dmgs =
      replayMark(mark)
        ?.report.rows.flatMap((row) => (row.logs ?? []).map((log) => log.dmg))
        .filter((dmg): dmg is string => dmg !== undefined) ?? [];
    expect(
      dmgs.some((dmg) => /e\d+e\+?\d+/.test(dmg)),
      `旧实现应打出量级失真的读数：${JSON.stringify(dmgs)}`,
    ).toBe(true);
  });

  // -------------------------------------------------------------------------
  // 重复 JSON 键：解析器取末次，链上不崩
  // -------------------------------------------------------------------------

  it("重复 JSON 键：同一分片 / 同一字段出现两次时按末次解析，修形链不崩", () => {
    const text = `{"game":"xuanshu","version":2,"exportedAt":${Date.now()},"data":{
      "game":{"started":true},
      "player":{"major":0,"major":7,"sub":0},
      "player":{"major":7,"sub":2},
      "resources":{"qi":-5,"qi":10}
    }}`;
    resetSaveWorld();
    expect(importSaveText(text), "重复键仍是合法 JSON").toBeNull();
    bootStores();
    sanitizeOfflineInputs();
    expect(stationErrors(), "重复键不该让任何一站抛错").toEqual([]);
    expect(usePlayerStore().major, "末次 player.major 生效").toBe(7);
    expect(useResourcesStore().qi, "末次 qi 生效且修形后非负").toBe(10);
  });

  // -------------------------------------------------------------------------
  // 属性：种子化生成器 ≤5,000 组
  // -------------------------------------------------------------------------

  const PROPERTY_SEEDS = [20261201, 20261202, 20261203, 20261204] as const;
  const PROPERTY_RUNS = 500; // 4 × 500 = 2,000 组

  it(`属性：${PROPERTY_SEEDS.length} 种子 × ${PROPERTY_RUNS} 组新形状，修形不抛且收敛`, () => {
    const base = makeBase();
    const touched = new Set<SliceId>();
    const failures = new Map<string, { count: number; sample: string; minimal: string }>();
    const seenFamilies = new Set<string>();
    for (const seed of PROPERTY_SEEDS) {
      for (let i = 0; i < PROPERTY_RUNS; i += 1) {
        const mutations = generateMutations(seed, i, base);
        for (const m of mutations) touched.add(m.slice);
        for (const family of familyHits.keys()) seenFamilies.add(family);
        const { issues } = runCase(buildData(base, mutations), i % 10 === 0);
        if (issues.length === 0) continue;
        for (const issue of issues) {
          const sig = issue
            .replace(/\d+/g, "N")
            .replace(/\(.*\)/g, "()")
            .slice(0, 160);
          const known = failures.get(sig);
          if (known) {
            known.count += 1;
            continue;
          }
          if (failures.size >= 8) continue;
          const minimal = minimize(
            mutations,
            (candidate) => runCase(buildData(base, candidate), true).issues.length > 0,
          );
          failures.set(sig, {
            count: 1,
            sample: `seed=${seed} i=${i} ${label(mutations)}`,
            minimal: label(minimal),
          });
        }
      }
    }
    const detail = [...failures.entries()]
      .map(([sig, f]) => `×${f.count} ${sig}\n  样本 ${f.sample}\n  最小 ${f.minimal}`)
      .join("\n");
    expect(touched.size, "17 个持久化分片都要被覆盖到").toBe(17);
    for (const family of ["classic", "nested", "proto", "long", "date", "gnum", "coerce"]) {
      expect(seenFamilies.has(family), `形状族 ${family} 必须有样本`).toBe(true);
    }
    for (const family of ["cross", "dup", "whole"]) {
      expect(seenFamilies.has(family), `组合族 ${family} 必须有样本`).toBe(true);
    }
    expect(detail, `整档新形状 fuzz 失败（${failures.size} 类）:\n${detail}`).toBe("");
  }, 600_000);
});
