/**
 * 所知服务(Phase 32.3)—— 认知怎么长、技艺怎么长
 *
 * 设计要点:知识不靠点击"学习"按钮获得。
 * 它来自照面(采到过)、来自动手(炼过/砸过)、来自失手(炸过炉)、来自交手(打过/被打过)、
 * 来自藏经阁的日夜翻检。因此这里没有一个叫 unlock() 的函数——只有 encounter / note / study。
 */
import type { PillDef } from "@/types";
import { rng } from "@/utils/random";
import {
  LORE_MAX,
  materialDef,
  materialsNearRank,
  type MaterialBucket,
  type MaterialDef,
} from "@/data/materials";
import { recipeCraft, type SkillId } from "@/data/crafting";
import { pillDef, PILLS } from "@/data/pills";
import { enemyDef } from "@/data/enemies";
import { bearableRank } from "./craftability";
import { recipeReachable } from "./recipeGate";
import { softChance } from "wanxiang-engine";
import { useLoreStore } from "@/stores/lore";
import { useDongfuStore } from "@/stores/dongfu";
import { useInventoryStore } from "@/stores/inventory";
import { usePlayerStore } from "@/stores/player";
import { notify } from "./notify";
import { collect } from "./progress";

/** 认知层 1→2 所需的照面次数 */
export const SEEN_FOR_NATURE = 4;
/**
 * 藏经阁每级每小时推进的丹方掌握度。
 *
 * 原值 0.006 是按"只补熟旧存档折算下来那几张半生方子"定的。自 studyTick 兼管
 * 求索新方之后,它扛的是整条丹方获取线——按旧值,一级藏经阁翻出一张方子要四十
 * 余个时辰,再读通它又是一百四十个,高阶丹依旧等同于拿不到。故按新职能重定。
 *
 * 现值下:六级藏经阁约三个时辰翻出一张新方,再五个时辰把它读通。
 */
export const STUDY_MASTERY_PER_HOUR = 0.05;
/**
 * 翻出一张全新丹方所需的钻研量。
 *
 * 比读熟一张(0→1)省力得多 —— 听说有这么一张方子,与真把它读通,本就是两回事。
 * 但也绝非唾手可得:一级藏经阁要熬四十来个时辰才翻得出一张。
 */
export const NEW_RECIPE_COST = 0.25;
/** 新翻到的方子只是"抄下来了",火候节点仍全靠猜 */
export const NEW_RECIPE_START = 0.15;
/** 藏经阁翻得动的上限:够得着的,再往上够一阶 */
export const STUDY_REACH_OVER = 1;

// 档位与门槛住在 core/loreThresholds(单独一份,免得与 stores/lore 绕成环);这里转出,
// 调用方与用例的 import 一行不用改
import { ENEMY_LORE_LOSS_WEIGHT, ENEMY_LORE_MAX } from "./loreThresholds";
import { SECS_PER_HOUR } from "@/data/constants";
export {
  ENEMY_LORE_BOSS_THRESHOLDS,
  ENEMY_LORE_LOSS_WEIGHT,
  ENEMY_LORE_MAX,
  ENEMY_LORE_STAGE_NAMES,
  ENEMY_LORE_THRESHOLDS,
} from "./loreThresholds";

// ============ 认知检定(纯函数,可独立测试) ============

/**
 * 辨识一味未知灵材的概率。
 * 材料阶位越高越难认,识材技艺越高越容易,照面次数给一点保底——
 * 见得够多,再迟钝的人也总有认出来的一天。
 *
 * 那份"见得多了概率涨"的曲线走库的软保底原语(见 packages/engine 的 pity):
 * 每多一次照面 +3%,最多 +35%,概率夹在 [4%, 90%] —— 涨幅封顶这一条很重要,
 * 不封顶的话到了后期概率会被抬到 1,等于把"越看越眼熟"改写成"第 N 次必认出"。
 */
export function discernChance(rank: number, discernLevel: number, seen: number): number {
  const base = 0.2 + discernLevel / 260 - (rank - 1) * 0.018;
  return softChance(base, seen, { step: 0.03, cap: 0.35, floor: 0.04, ceil: 0.9 });
}

/**
 * 从"知道它叫什么"到"知道它什么性子"的概率。
 * 这一步吃的是专业技艺:草木问辨药,金石问锻打。
 */
export function natureChance(
  rank: number,
  discernLevel: number,
  craftLevel: number,
  seen: number,
): number {
  if (seen < SEEN_FOR_NATURE) return 0;
  const base = 0.1 + discernLevel / 500 + craftLevel / 300 - (rank - 1) * 0.015;
  // 门槛之后才开始涨:所以传进去的是"越过门槛之后见过几次"
  return softChance(base, seen - SEEN_FOR_NATURE, {
    step: 0.02,
    cap: 0.25,
    floor: 0.02,
    ceil: 0.75,
  });
}

// ============ 服务 ============

/** 该材料的"专业技艺":草木看辨药,金石看锻打 */
function craftSkillOf(def: MaterialDef): SkillId {
  return def.bucket === "herb" ? "herbLore" : "smithing";
}

/**
 * 与一味灵材照面。采集、掉落、事件都应调用。
 * 只推进到第 2 层——第 3 层"已通用"必须靠真正用它做过东西,见 noteMaterialUsed。
 * @returns 本次是否推进了认知层
 */
export function encounterMaterial(id: string, quiet = false): boolean {
  const def = materialDef(id);
  if (!def) return false;
  const lore = useLoreStore();
  lore.markSeen(id);

  const stage = lore.loreOf(id);
  if (stage >= 2) return false;

  const seen = lore.seenOf(id);
  const discernLv = lore.skillLevel("discern");
  const hit =
    stage === 0
      ? rng.chance(discernChance(def.rank, discernLv, seen))
      : rng.chance(natureChance(def.rank, discernLv, lore.skillLevel(craftSkillOf(def)), seen));
  if (!hit) {
    // 没认出来也不算白看:识材技艺照长,只是长得慢
    lore.addSkillExp("discern", 0.6);
    return false;
  }

  lore.advanceLore(id, stage + 1);
  lore.addSkillExp("discern", 4 + def.rank * 1.5);
  if (stage === 1) lore.addSkillExp(craftSkillOf(def), 3 + def.rank);
  if (!quiet) {
    notify(stage === 0 ? `辨出一味灵材:「${def.name}」` : `已知「${def.name}」药性`, "rare");
  }
  return true;
}

/**
 * 采集/掉落时抽一味当前层级会撞见的灵材并推进认知。
 * 这是把既有的 `herb+3` 标量掉落接进认知体系的钩子:数量照旧进标量库存,
 * 但"你到底采到了什么"从此有了答案。
 */
export function rollFieldMaterial(tier: number, bucket?: MaterialBucket): MaterialDef | null {
  const pool = materialsNearRank(Math.max(1, Math.ceil(tier / 2)), bucket);
  if (pool.length === 0) return null;
  // 低阶材料更常见,但高阶材料永远有一线机会撞见
  return rng.weighted(pool, (x) => 1 / x.rank);
}

/** 采集一批材料:抽出具体是什么并推进认知(静默,避免刷屏) */
export function harvestMaterials(tier: number, bucket: MaterialBucket, times = 1): void {
  for (let i = 0; i < Math.min(3, times); i += 1) {
    const def = rollFieldMaterial(tier, bucket);
    if (def) encounterMaterial(def.id, true);
  }
}

/** 真正用一味材料做过东西 —— 唯一能推到"已通用"的途径 */
export function noteMaterialUsed(id: string, succeeded: boolean): void {
  const def = materialDef(id);
  if (!def) return;
  const lore = useLoreStore();
  lore.markSeen(id);
  if (lore.loreOf(id) !== 2) return;
  // 上手过才谈得上"通用";失败反而记得更牢
  const chance = succeeded ? 0.22 : 0.34;
  if (!rng.chance(chance)) return;
  if (lore.advanceLore(id, LORE_MAX)) {
    lore.addSkillExp(craftSkillOf(def), 6 + def.rank * 2);
    notify(`已通晓「${def.name}」的用法`, "rare");
  }
}

/**
 * 炼器(强化/重铸)算作"上手过"一味矿材 —— 矿石进「通晓」的渠道。
 *
 * 玩家反馈:「识材部分矿物无法达到通晓」「大量强化装备或重铸却看不见熟练度提升」。
 * 根因:通晓(第 3 层)只由 noteMaterialUsed 可达,而它此前只在炼丹路径被调,
 * 炼器从不登记 —— 矿石永远卡在 2 层,锻造技艺也原地踏步。
 * 这里当作「这批料里有一味被真上手」:取一件与装备层级相称的矿石登记(判据与
 * 丹药同源),并像炼丹那样按次给锻造技艺经验 —— 熟练度开始看得见地涨。
 */
export function noteSmithingUsed(tier: number, succeeded: boolean): void {
  const pool = materialsNearRank(Math.max(1, Math.ceil(tier / 2)), "ore");
  if (pool.length === 0) return;
  const def = rng.pick(pool);
  const lore = useLoreStore();
  lore.addSkillExp("smithing", (succeeded ? 10 : 6) * (1 + def.rank * 0.35));
  noteMaterialUsed(def.id, succeeded);
}

/**
 * 与一头敌人交手 —— 敌人认知的唯一来源(Phase 32.5)。
 *
 * 认知层不给任何属性,它给的是"知道它会怎么打":
 * 遭遇与战报界面据此逐层揭示元素、招式、残血变阵(见 ui/enemyLore.ts)。
 * 这份认知随神魂转世不灭 —— 第五世的你确实已经知道哪头妖物残血才发狂。
 *
 * 累计与升档交给库的图鉴层(见 core/engineCodex):本作只给"败绩算几次"与两张门槛表。
 * @returns 本次是否推进了认知层
 */
export function noteEnemy(enemyId: string, win: boolean): boolean {
  const def = enemyDef(enemyId);
  if (!def) return false;
  const lore = useLoreStore();
  // 照面计数仍由 store 记(口径只有一处);"够门槛了吗"交给库的图鉴层判定
  lore.markEnemySeen(enemyId, win ? 1 : ENEMY_LORE_LOSS_WEIGHT);
  const step = lore.advanceEnemyLoreIfDue(enemyId);
  if (!step.advanced) return false;

  if (step.stageIndex >= ENEMY_LORE_MAX) notify(`你已洞悉「${def.name}」的路数`, "rare");
  else if (step.stageIndex === 2) notify(`你摸清了「${def.name}」惯用的招式`, "info");
  return true;
}

/**
 * 整段照面一次入账(离线整段结算用)。
 *
 * 照面权重与单场 `noteEnemy` 同式:胜 +1、负 +`ENEMY_LORE_LOSS_WEIGHT`。
 * 升档循环到不再够门槛为止,toast 最多一声(报最高档),避免挂一夜弹几十条。
 */
export function noteEnemyMany(enemyId: string, wins: number, losses: number): boolean {
  const def = enemyDef(enemyId);
  if (!def) return false;
  const seen =
    Math.max(0, Math.floor(wins)) + Math.max(0, Math.floor(losses)) * ENEMY_LORE_LOSS_WEIGHT;
  if (seen <= 0) return false;
  const lore = useLoreStore();
  // 照面计数仍由 store 记(口径只有一处);"够门槛了吗"交给库的图鉴层判定
  lore.markEnemySeen(enemyId, seen);
  let advanced = false;
  let lastStage = 0;
  for (;;) {
    const step = lore.advanceEnemyLoreIfDue(enemyId);
    if (!step.advanced) break;
    advanced = true;
    lastStage = step.stageIndex;
  }
  if (!advanced) return false;

  if (lastStage >= ENEMY_LORE_MAX) notify(`你已洞悉「${def.name}」的路数`, "rare");
  else if (lastStage === 2) notify(`你摸清了「${def.name}」惯用的招式`, "info");
  return true;
}

/**
 * 研读丹方(典籍、奇缘、事件都走这里)。
 *
 * 一张方子只要开始读,就该同时进入丹方录 —— 知道它叫什么、有没有见过成品,
 * 与知不知道药方是两本账。把它们在同一写入点落账,藏经阁翻书与奇缘授方
 * 才不会各自漏收录。
 */
export function studyRecipe(id: string, amount: number, legacy = false): number {
  const mastery = useLoreStore().addRecipeMastery(id, amount);
  if (mastery > 0) collect("pill", id, legacy);
  return mastery;
}

/** 研读器谱 */
export function studyBlueprint(id: string, amount: number): number {
  return useLoreStore().addBlueprintMastery(id, amount);
}

/** 藏经阁翻检的当刻概况 —— 研究与 studyTick 同一优先序读数,不另造口径 */
export interface StudyEta {
  library: number;
  /** 此刻正读通哪张方子(null = 都在手,谈不到补熟) */
  readingId: string | null;
  /** 下一件事是新方,还是先把某张读通 */
  nextIsNew: boolean;
  /** 距下一件事的秒数(按现值估算;「无可翻」为 0) */
  nextInSec: number;
}

function etaOf(lib: number, id: string | null, isNew: boolean, sec: number): StudyEta {
  return { library: lib, readingId: id, nextIsNew: isNew, nextInSec: sec };
}

/** 已知未通方子里最生的那一张(studyEta / studyStepOnce 共用同一扫描) */
function lowestStudyTarget(recipeLore: Record<string, number>): string | null {
  let lowest = 1;
  let target: string | null = null;
  for (const [id, v] of Object.entries(recipeLore))
    if (v > 0 && v < 1 && v < lowest) [lowest, target] = [v, id];
  return target;
}

/**
 * 藏经阁此刻离「下一件事」还有多远。
 *
 * 被动翻检全程无进度条:玩家只知道某天突然翻出一张方子,不知道它快到了。
 * 这里的读数与 studyTick 完全同序 —— 先补最生的那张、都读通了才求索新方 ——
 * 只做减法所列的除法,不掺自己的估计。藏经阁未建时返回 null(无事可报)。
 */
export function studyEta(): StudyEta | null {
  const dongfu = useDongfuStore();
  const libLv = dongfu.levels.library;
  if (libLv <= 0) return null;
  const lore = useLoreStore();
  const ratePerSec = (libLv * STUDY_MASTERY_PER_HOUR) / SECS_PER_HOUR;
  if (!(ratePerSec > 0)) return null;

  const target = lowestStudyTarget(lore.recipeLore);
  // studyFrac 里的余量先抵掉:还没喂出去的钻研,可以先喘口气
  const frac = lore.studyFrac;
  if (target !== null) {
    const room = 1 - lore.recipeMastery(target);
    return etaOf(libLv, target, false, Math.max(0, room - frac) / ratePerSec);
  }
  // 都在手了 —— 求索新的那张
  const found = studiableRecipes(usePlayerStore().major, (id) => lore.recipeMastery(id))[0];
  if (!found) {
    // 够得着的都已到手,再积也无书可翻(与 studyTick 的 studyFrac 清零同一判据)
    return etaOf(libLv, null, false, 0);
  }
  return etaOf(libLv, null, true, Math.max(0, NEW_RECIPE_COST - frac) / ratePerSec);
}

/**
 * 藏经阁此刻翻得到的方子 —— 按阶位从低到高,先易后难。
 *
 * 两道限制都不是"解锁开关"(那是 Phase 32.3 废掉的旧口径):
 * 准入境界说的是这张方子写给谁看,阶位上限说的是你现在读不读得懂。
 * 够一够能到的高一阶也收进来,免得境界卡在半途时架上无书可读。
 */
export function studiableRecipes(major: number, masteryOf: (id: string) => number): PillDef[] {
  const ceiling = bearableRank(major) + STUDY_REACH_OVER;
  const gate = { major, ceiling };
  const rankOf = (p: PillDef): number => recipeCraft(p)?.rank ?? Number.MAX_SAFE_INTEGER;
  return PILLS.filter(
    (p) =>
      p.recipe &&
      masteryOf(p.id) <= 0 &&
      // 两道门槛收在 core/recipeGate 一处:境界 + 阶位,与「不看炉子等级」这条口径同源
      recipeReachable({ minRealm: p.minRealm, rank: rankOf(p) }, gate),
  ).sort((a, b) => rankOf(a) - rankOf(b) || a.minRealm - b.minRealm);
}

/** 从当前可学而未得的方子里随机授一张,并记入丹方录 */
export function discoverRecipe(mastery: number): PillDef | null {
  const lore = useLoreStore();
  const found = studiableRecipes(usePlayerStore().major, (id) => lore.recipeMastery(id));
  if (found.length === 0) return null;
  const def = rng.pick(found);
  studyRecipe(def.id, mastery);
  return def;
}

/**
 * 藏经阁被动钻研:每次心跳先补熟手头的方子,都读通了才向外求索。
 * 放着不管也在长学问——这是本体系与放置节奏的接缝,不需要玩家点任何按钮。
 * 在线与离线共用此函数,只是 dtSec 不同。
 *
 * 「翻出新方子」这一支是丹方的唯一持续来源。少了它,开局播种的那几张
 * 就是玩家这辈子会的全部——高阶丹会全部沦为看得见炼不出的死内容。
 */
export function studyTick(dtSec: number): void {
  const dongfu = useDongfuStore();
  const libLv = dongfu.levels.library;
  if (libLv <= 0 || dtSec <= 0) return;
  const lore = useLoreStore();
  lore.studyFrac += (libLv * STUDY_MASTERY_PER_HOUR * dtSec) / SECS_PER_HOUR;
  /*
   * 一口吃完整袋。在线一拍只攒进 ~1e-4 的量,而离线整段(`core/offline` 一次
   * `studyTick(effSec)`)能攒进几十份 —— 若仍只做「一件」,`studyFrac` 会远大于 1。
   * 而 `stores/lore` 的修形把 `studyFrac` 当 [0,1) 的累加器(`%1`):归来后玩家
   * 若很快重开,整数部分会被截掉,钻研进度就真丢了(见 property-tests 的 F82)。
   *
   * 故按在线「一拍一件」的口径循环推进到交不出东西为止;步数上界只与方子数有关
   * (每张最多翻出一次 + 读通一次,浮点贴近 1 时可能多一步),不随 dt 增长。
   */
  const stepCap = PILLS.length * 3 + 8;
  for (let i = 0; i < stepCap; i += 1) {
    if (!studyStepOnce()) return;
  }
}

/**
 * 藏经阁的一步 —— 与在线的一拍完全同构:要么读熟手头最生的那张,要么翻出一张新方。
 * 交不出东西(余数不够/无书可翻)返回 false。`studyTick` 用循环把大 dt 摊成若干步。
 */
function studyStepOnce(): boolean {
  const lore = useLoreStore();
  if (lore.studyFrac < 0.001) return false;

  // 先专精:挑一张已知但未通的方子,专补最生的那张
  const target = lowestStudyTarget(lore.recipeLore);
  if (target !== null) {
    // 贴着这张方子还差的量吃,不整袋倒光:临近完成的方子(如 0.999)吃不下全部
    // studyFrac 时,超出的部分留在 studyFrac 里,下一步继续喂下一张最生的方子,
    // 而不是 clamp 到 1 后把整段钻研连同溢出一起归零(那是进度蒸发)
    const room = 1 - lore.recipeMastery(target);
    const gain = Math.min(room, lore.studyFrac);
    lore.studyFrac -= gain;
    const after = lore.addRecipeMastery(target, gain);
    // 读通要有一声:钻研把 mastery 喂到 1 的那一拍报方名 —— 与翻出新方/灵材通晓/
    // 敌人洞悉同族,完成不静默(挂机几小时的那声「成了」不许吞)
    if (after >= 1) {
      const def = pillDef(target);
      if (def) notify(`丹方已通晓:「${def.name}」火候节点烂熟于心`, "rare");
    }
    return true;
  }

  // 手头的都读通了,才谈得上求索新方
  if (lore.studyFrac < NEW_RECIPE_COST) return false;
  const found = studiableRecipes(usePlayerStore().major, (id) => lore.recipeMastery(id))[0];
  if (!found) {
    // 够得着的方子都已在手,再积也无书可翻
    lore.studyFrac = 0;
    return false;
  }
  lore.studyFrac -= NEW_RECIPE_COST;
  studyRecipe(found.id, NEW_RECIPE_START);
  notify(`藏经阁中翻出一张丹方:「${found.name}」`, "rare");
  return true;
}

/** 入门修士都会的三张方子 —— 不会做这几样,连炉都开不了 */
const STARTER_RECIPES = ["p_jvqisan", "p_jvqidan", "p_huichun"] as const;
/** 旧存档折算:过去按等级门槛"能炼"的方子,折成半生不熟的掌握度 */
const LEGACY_MASTERY = 0.7;
/**
 * 开局技艺底子(约合熟练度 25「入门」)。
 *
 * 会背三张方子的人,不可能没碰过炉子。若从零技艺起步,首炉聚气散把握不足两成,
 * 五炉炸四炉——那不叫"知识决定成败",那叫劝退。给个底子,让第一炉是搏一把,
 * 而不是必输。
 */
const STARTER_SKILL_EXP = 200;
const STARTER_SKILLS: readonly SkillId[] = [
  "discern",
  "herbLore",
  "pairing",
  "condense",
  "temper",
  "nurture",
  "flame",
];

/**
 * 播种入门认知(幂等)。
 *
 * 两件事:新号得到三张入门方子;旧存档把过去凭丹炉等级能炼的方子折算成掌握度——
 * 折成 0.7 而非 1,因为旧口径下"能炼"只代表够级,并不代表真的懂。
 */
export function seedLoreIfNeeded(): void {
  const lore = useLoreStore();
  // 旧档可能已有丹药或掌握度,却是在「获得即收录」之前写的。补收必须放在
  // seeded 早退之前:真实的旧档早已播种过,不补这一遍就永远漏录。
  for (const [id, count] of Object.entries(useInventoryStore().pills)) {
    if (count > 0 && pillDef(id)) collect("pill", id, true);
  }
  for (const p of PILLS) {
    if (p.recipe && lore.recipeMastery(p.id) > 0) studyRecipe(p.id, 0, true);
  }
  if (lore.seeded) return;
  const dongfu = useDongfuStore();
  const player = usePlayerStore();

  for (const id of STARTER_RECIPES) {
    if (lore.recipeMastery(id) <= 0) studyRecipe(id, 1);
  }
  /*
   * 补账读的是 `alchemyLevel <= 炉子等级`,**与「藏经阁翻方」刻意不同**。
   *
   * 这里容易看成一个矛盾(同一字段,两处两种读法),但它不是:
   * `recipeCraft` 把 `alchemyLevel` 读作**阶位**(这张方子有多难,给当下的翻方算上限),
   * 而这一段是**旧口径的一次性迁移** —— 它要补的是「旧版游戏里,凭丹炉够级就能炼、
   * 却没有被记成掌握度的那些方子」。旧版的门槛就是炉子等级,所以这一处必须按旧口径算。
   *
   * 反过来改(让它与 `studiableRecipes` 同一条判据)会把**当前境界够得着的新方子**
   * 一并折成 0.7 掌握度 —— 那等于白送,`loreService.spec` 的
   * 「金丹期挂机终能翻出灵乳的方子」当场打红:它断言补账之后该方仍是 0。
   */
  for (const p of PILLS) {
    if (!p.recipe) continue;
    const legacyReachable =
      (p.alchemyLevel ?? 1) <= dongfu.alchemyLevel && p.minRealm <= player.major;
    if (legacyReachable && lore.recipeMastery(p.id) <= 0) studyRecipe(p.id, LEGACY_MASTERY, true);
  }
  // 入门方子里的药必然见过,否则新号连第一炉都开不出来
  for (const id of STARTER_RECIPES) {
    const def = pillDef(id);
    const craft = def ? recipeCraft(def) : null;
    for (const mid of craft?.materials ?? []) lore.advanceLore(mid, 1);
  }
  // 底子只补差额:老存档若已练出真本事,不该被这行重置或白送
  for (const id of STARTER_SKILLS) {
    const lack = STARTER_SKILL_EXP - lore.expOf(id);
    if (lack > 0) lore.addSkillExp(id, lack);
  }
  lore.seeded = true;
}
