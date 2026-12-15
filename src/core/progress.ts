/**
 * 进度服务 —— 计数器 / 成就 / 主线任务 / 每日任务 / 奖励发放
 * 所有系统通过 track() 汇报行为,由此统一驱动成就与任务
 */
import type {
  AchvCond,
  AchievementDef,
  CollectionCategory,
  CounterKey,
  RewardBundle,
} from "@/types";
import { gte } from "@/utils/gnum";
import { todayStr } from "@/utils/time";
import { formatGN } from "@/utils/format";
import { ACHIEVEMENTS } from "@/data/achievements";
import { MAIN_QUESTS } from "@/data/quests";
import { LIFESPAN_CRITICAL_RATIO } from "@/data/constants";
import { titleDef } from "@/data/titles";
import { modsText } from "@/data/statNames";
import { qualityDef } from "@/data/qualities";
import { pillDef } from "@/data/pills";
import { stoneByTier } from "./formulas";
import { dailyShapeOf, dailyStateOf, dailyTaskDef, settleDailies } from "./engineDailies";
import { saveReader } from "./singleWriter";
import { advanceMainChain, mainQuestDefById } from "./engineChain";
import {
  achievementIdsOf,
  achievementStateOf,
  scanAchievements,
  unlockAchievementById,
} from "./engineUnlocks";
import { usePlayerStore } from "@/stores/player";
import { codexMomentOfPlayer } from "@/ui/codexMoment";
import { useQuestsStore } from "@/stores/quests";
import { useResourcesStore } from "@/stores/resources";
import { useInventoryStore } from "@/stores/inventory";
import type { GoalCond, GoalEnv } from "wanxiang-engine";
import { evalGoal } from "wanxiang-engine";
import { notify } from "./notify";
import { achievementSealOf } from "@/ui/achievementSeal";

/**
 * 本作的条件 → 库的条件。
 *
 * `custom` 里的 `realm_<大阶>_<小阶>` 是本作"修到某一层"的写法,翻成库的位阶型;
 * 其余自定义键(寿元、灵石这类状态)在库里仍是"交给作品判"。
 */
export function toGoalCond(cond: AchvCond): GoalCond | null {
  switch (cond.type) {
    case "counter":
      return { type: "counter", key: cond.key, value: cond.value };
    case "realm":
      return { type: "position", major: cond.major };
    case "quality":
      return null;
    case "custom": {
      const m = /^realm_(\d+)_(\d+)$/.exec(cond.key);
      if (m) return { type: "position", major: Number(m[1]), sub: Number(m[2]) };
      return { type: "custom", key: cond.key };
    }
  }
}

/**
 * 本作的环境:计数、境界、自定义键 —— 库向这里提问,而不是自己去翻存档。
 *
 * `custom` 目前一律返回 false:本作还没有"一次性外部事实"型的条件键;
 * 等哪天真有(如"是否已渡过某劫"),从这里接上即可,判据那边一行不用改。
 */
export function goalEnv(): GoalEnv {
  const quests = useQuestsStore();
  const player = usePlayerStore();
  return {
    counter: (key) => quests.counter(key as CounterKey),
    level: () => player.major,
    subLevel: () => player.sub,
    custom: () => false,
  };
}

/** 玩家当前所处的等效掉落层级 */
export function playerTier(): number {
  const player = usePlayerStore();
  return Math.min(20, player.major * 2 + 1 + (player.sub >= 5 ? 1 : 0));
}

/**
 * 丹药入账漏斗 —— 生产掉落 / 购买 / 炼制 / 弟子带回 / 奖励共用。
 *
 * 背包里的丹与丹方录里的「已录」是同一笔获得事实,不能各写各的:
 * 只进背包会让图鉴一直盖着「???」,只进图鉴又会让玩家看得见却吃不到。
 */
export function acquirePill(id: string, count = 1): boolean {
  const n = Math.floor(count);
  if (!pillDef(id) || !Number.isFinite(count) || n <= 0) return false;
  useInventoryStore().addPill(id, n);
  collect("pill", id);
  return true;
}

export function grantReward(bundle: RewardBundle, quiet = false): string[] {
  const resources = useResourcesStore();
  const quests = useQuestsStore();
  /*
   * 道历读数在这里取一次,作为参数传给 quests —— 那三个记录函数原本自己
   * `usePlayerStore()`,于是 `quests 与 player` 互相依赖。传快照之后
   * quests 不再 import player,环就断了(见 stores/quests.ts 末尾的说明)。
   */
  const moment = codexMomentOfPlayer(usePlayerStore());
  const lines: string[] = [];
  if (bundle.stoneTier) {
    const v = stoneByTier(playerTier(), bundle.stoneTier);
    resources.addStone(v);
    lines.push("灵石");
  }
  if (bundle.wudao) {
    resources.addSmall("wudao", bundle.wudao);
    lines.push(`悟道点×${bundle.wudao}`);
  }
  if (bundle.herb) {
    resources.addSmall("herb", bundle.herb);
    lines.push(`灵草×${bundle.herb}`);
  }
  if (bundle.ore) {
    resources.addSmall("ore", bundle.ore);
    lines.push(`玄铁×${bundle.ore}`);
  }
  if (bundle.page) {
    resources.addSmall("page", bundle.page);
    lines.push(`残页×${bundle.page}`);
  }
  if (bundle.dust) {
    resources.addSmall("dust", bundle.dust);
    lines.push(`器灵尘×${bundle.dust}`);
  }
  if (bundle.pillId && acquirePill(bundle.pillId, 1)) {
    lines.push(`丹药「${pillDef(bundle.pillId)!.name}」`);
  }
  if (bundle.titleId && titleDef(bundle.titleId)) {
    if (quests.ownTitle(bundle.titleId, moment)) {
      lines.push(`名号「${titleDef(bundle.titleId)!.name}」`);
      /*
       * 名号要说清它给了什么。29 个称号**全部带 mods**,而原先这一行只报名字 ——
       * 称号价值的一半在加成上,玩家拿到手却读不到。
       *
       * 而名号页是**要专门去翻**的:刚打完一场只看到一行「获得名号」,不会立刻想到
       * 「我去名号页看看它加了什么」;等想起来,那一刻已经过去了。
       *
       * 加成文案走 modsText —— 与装备词条、buff 同一口径,不在这里另拼一份百分数。
       */
      if (!quiet) {
        const t = titleDef(bundle.titleId)!;
        const bonus = modsText(t.mods);
        notify(`获得名号「${t.name}」${bonus ? ` —— ${bonus}` : ""}`, "rare");
      }
    }
  }
  return lines;
}

/**
 * 一份奖励在指定掉落层级下的入账文案 —— 与 grantReward 同一套换算,
 * 界面标的是实发额(灵石随层级折实,不是写死的固定数)。
 */
export function rewardTextAtTier(bundle: RewardBundle | undefined, tier: number): string {
  if (!bundle) return "";
  const parts: string[] = [];
  if (bundle.stoneTier) parts.push(`灵石 ${formatGN(stoneByTier(tier, bundle.stoneTier))}`);
  if (bundle.wudao) parts.push(`悟道点×${bundle.wudao}`);
  if (bundle.herb) parts.push(`灵草×${bundle.herb}`);
  if (bundle.ore) parts.push(`玄铁×${bundle.ore}`);
  if (bundle.page) parts.push(`残页×${bundle.page}`);
  if (bundle.dust) parts.push(`器灵尘×${bundle.dust}`);
  if (bundle.pillId && pillDef(bundle.pillId))
    parts.push(`丹药「${pillDef(bundle.pillId)!.name}」`);
  if (bundle.titleId && titleDef(bundle.titleId))
    parts.push(`名号「${titleDef(bundle.titleId)!.name}」`);
  return parts.join(" · ");
}

/** 此刻的入账文案:掉落层级取玩家当前等效层级 */
export function rewardText(bundle: RewardBundle | undefined): string {
  return rewardTextAtTier(bundle, playerTier());
}

/**
 * 条件是否达成 —— **成就与任务的唯一判据**。
 *
 * 导出是为了让界面上的「进度文案」(见 core/questProgress)读同一份判断:
 * 显示"还差 3 个敌人"与实际能不能领赏,不许各算各的。
 *
 * 比较本身已搬进公共库(见 packages/engine 的 goals.evalGoal):库只认"环境",
 * 不认识本作的存档;本文件负责把本作的计数、境界与自定义键翻成库的三问。
 */
export function evalCond(cond: AchvCond): boolean {
  // 品质成就由 checkQuality 显式触发(不与等级同路),故不走通用判据
  if (cond.type === "quality") return false;
  const goal = toGoalCond(cond);
  return goal !== null && evalGoal(goal, goalEnv());
}

/**
 * 解开一枚成就并报喜 —— **去重由库的登记簿管**("只登记一次"),
 * 状态型成就每拍都会来敲一次门,重复发奖正是这层要挡住的事。
 */
function unlockAchievement(id: string): void {
  const quests = useQuestsStore();
  const out = unlockAchievementById(achievementStateOf(quests.achieved), id);
  if (!out.unlocked || !out.def) return;
  quests.setAchieved(achievementIdsOf(out.state));
  announceAchievement(out.def);
}

/** 发奖 + 报喜(顺序与迁移前一致:先发赏,再提示) */
function announceAchievement(def: AchievementDef): void {
  if (def.reward) {
    useQuestsStore().recordAchievedTier(def.id, playerTier());
    // quiet=false:配称号的成就让「获得名号」真实报喜,不再因硬吞 true 而永远死码
    grantReward(def.reward, false);
  }
  /*
   * 品质型成就带上它那一档的印 —— 与拾得那件装备本身的提示同一分量
   * (见 ui/achievementSeal):「神物自晦」的条件就是"获得一件神品装备",
   * 从前它的提示却与「初有积蓄」同款,比那件装备本身轻一整个量级。
   * 其余成就没有品阶这回事,`achievementSealOf` 给 undefined —— 退回原样。
   */
  notify(`成就达成「${def.name}」`, "rare", achievementSealOf(def));
}

/** 检查所有可自动判定的成就 */
export function checkAchievements(): void {
  const quests = useQuestsStore();
  const out = scanAchievements(achievementStateOf(quests.achieved), (def) => {
    if (def.cond.type === "quality") return false;
    /**
     * custom 分两种:
     * - `realm_<major>_<sub>`:状态可判,这里直接判(此前被一并跳过,于是这条分支成了死代码,
     *   「炼气圆满」那类成就根本无人解锁);
     * - 其余状态型键(lifespanLow / lifespan10k / stone1m):由 checkStateAchievements 显式触发。
     */
    if (def.cond.type === "custom" && !/^realm_\d+_\d+$/.test(def.cond.key)) return false;
    return evalCond(def.cond);
  });
  if (out.newly.length === 0) return;
  quests.setAchieved(achievementIdsOf(out.state));
  for (const def of out.newly) announceAchievement(def);
}

/** 品质成就(获得装备时显式调用) */
export function checkQualityAchievement(rank: number): void {
  const quests = useQuestsStore();
  /*
   * 先记峰值,再判成就 —— 峰值是**只增不减**的那份读数(见 core/qualityPeak):
   * 拾得时抬升,分解、转世、清空背包都不让它回落。
   * 记在这里而不是拾取处:凡是"见过这一档"的路径都从这一处过,
   * 两个调用点就是两本账(与 player 的 notePeak 同一条纪律)。
   */
  quests.noteQualityPeak(rank);
  for (const def of ACHIEVEMENTS) {
    if (def.cond.type === "quality" && !quests.hasAchieved(def.id) && rank >= def.cond.rank) {
      unlockAchievement(def.id);
    }
  }
}

/** 特判成就 */
export function checkCustomAchievement(key: string): void {
  const quests = useQuestsStore();
  for (const def of ACHIEVEMENTS) {
    if (def.cond.type === "custom" && def.cond.key === key && !quests.hasAchieved(def.id)) {
      unlockAchievement(def.id);
    }
  }
}

/** 周期检查(寿元/灵石等状态型成就) */
export function checkStateAchievements(): void {
  // 全成就补扫:realm / counter 成就是累计事实,满足了就该解锁。它们原本只会在
  // track()/trackRealm() 两个行为触发点被求值;老档/导入档在境界已高、又再没触发
  // 计数时,低境界成就就永远锁着 —— 引擎周期恰好调用本函数,在这里重放一次即自愈。
  checkAchievements();
  // 称号回填:14 顶境界称号是事后补挂到既有成就 reward.titleId 上的;老档/导入档在补挂前已达成,
  // 成就早解锁、重扫只挑「未解锁」→ 称号永久拿不到(展示「未」却永不可得)。这里幂等补齐:
  // 凡已达成且带称号的成就,缺则补佩(ownTitle 自带幂等,不会重复计)。
  {
    const quests = useQuestsStore();
    const moment = codexMomentOfPlayer(usePlayerStore());
    for (const a of ACHIEVEMENTS) {
      if (a.reward?.titleId && quests.hasAchieved(a.id)) quests.ownTitle(a.reward.titleId, moment);
    }
  }
  // 主线任务同根:也只在这些触发点被推进;补扫一并推进,免得老档卡在早该完成的一步
  checkMainQuest();
  const player = usePlayerStore();
  const resources = useResourcesStore();
  if (player.lifespanRatio <= LIFESPAN_CRITICAL_RATIO && player.lifespanRatio > 0)
    checkCustomAchievement("lifespanLow");
  if (player.lifespanMax >= 10000) checkCustomAchievement("lifespan10k");
  if (gte(resources.spiritStone, { m: 1, e: 6 })) checkCustomAchievement("stone1m");
  // 品质成就在「获得装备」时显式触发(loot witness);老档/从坊市买的高品装备若之后再没
  // 碰上同档,会永久锁着。周期自愈按「身上现有最高品质」重放一次(realm/counter 已自愈,
  // 唯独这档漏了,见 progress.ts:224-237 注释的姊妹关系)。
  const inv = useInventoryStore();
  let maxRank = 0;
  for (const it of inv.items) {
    const r = qualityDef(it.quality).rank;
    if (r > maxRank) maxRank = r;
  }
  if (maxRank > 0) checkQualityAchievement(maxRank);
}

function checkMainQuest(): void {
  const quests = useQuestsStore();
  /**
   * 一次结算可以连推多节(玩家一口气满足后面几节是常事),守卫是 5 节 ——
   * 顺序与迁移前一致:逐节"发赏 → 提示",再把下标一次落账(见 core/engineChain)。
   */
  const done = (node: { id: string }): boolean => {
    const def = mainQuestDefById(node.id);
    return def !== undefined && evalCond(def.cond);
  };
  /*
   * 撞上「一次最多 5 节」的守卫时**接着推**，而不是把剩下的留到下一次。
   *
   * 那个 5 是防「条件恒真」导致一帧跳完整条链的守卫，不是配额。可它此前同时是
   * 每次结算的上限，而结算的触发点是「计数器变了 / 突破 / 读档」这类**事件**，
   * 不是每帧。于是一个境界到顶的玩家 —— 境界不再动，计数器也未必再动 ——
   * 再也等不到第二次结算:实测 `主线 28/32` 一直停在那里，末四条主线的赏格
   * （灵石与悟道点）一分未发，而页面上还挂着一条早就过去的「突破至神王境」。
   *
   * 修法保留守卫（每轮仍是 5 节，防恒真），只是**一轮里推到底**:
   * 真出恒真事故时那个 `capped` 仍会打印，而正常存档不必等下一次事件。
   */
  let index = quests.mainIdx;
  for (let round = 0; round < 64; round += 1) {
    const out = advanceMainChain(index, done);
    for (const def of out.advanced) {
      grantReward(def.reward, true);
      notify(`任务完成「${def.name}」`, "success");
    }
    if (out.index === index) break;
    index = out.index;
    if (out.capped) {
      // 守卫是为了挡住"条件恒真"这类内容事故,不该静默:说一句,好查
      console.warn(
        "[进度] 主线一次结算撞上限,请检查条件是否恒真:",
        out.index,
        MAIN_QUESTS[out.index]?.id,
      );
    }
    if (out.atEnd) break;
  }
  if (index !== quests.mainIdx) quests.setMainIndex(index);
}

function checkDaily(): void {
  const quests = useQuestsStore();
  // 一次结算"达成且本期没领过"的(顺序即 DAILY_TASKS 顺序),先记账再发赏 ——
  // 发赏若又牵动 track,重新进来也认得出"已经领过"了
  // 满级玩家那一档要换板(「每日破境」对他们是做不到的),故带上当前状态
  // 当日板块由换期那一刻定住：当天先领常规板再突破到满级，不切到满级板再领 d_soul
  const settled = settleDailies(
    dailyStateOf(quests.daily),
    quests.counters,
    quests.daily.apex ?? usePlayerStore().atMaxRealm,
  );
  if (settled.settled.length === 0) return;
  const tier = playerTier();
  quests.setDailyState(dailyShapeOf(settled.state));
  quests.recordDailyTiers(
    settled.settled.map((row) => row.task.id),
    tier,
  );
  for (const row of settled.settled) {
    const def = dailyTaskDef(row.task.id);
    if (!def) continue;
    grantReward(def.reward, true);
    notify(`日课已成「${def.name}」`, "success");
  }
}

/** 每日重置(引擎在日期变化时调用) */
export function rolloverDailyIfNeeded(): void {
  // 只读页不写档：跨零点改 quests.daily 会被写盘闸拦下，还会误报「这一步没有保存」（D2）
  if (saveReader.value) return;
  const quests = useQuestsStore();
  const today = todayStr();
  if (quests.daily.date !== today) {
    // 满级那一档的日课板不同(见 dailyTasksFor),换期时也要按当前状态挑板
    quests.rolloverDaily(today, usePlayerStore().atMaxRealm);
  }
}

/** 统一行为汇报入口 */
export function track(key: CounterKey, n = 1): void {
  const quests = useQuestsStore();
  /*
   * 先换期、再记数、再结算。
   *
   * 心跳的周期换期每 30s 才跑一次，而玩家的动作（服丹 / 强化 / 炼丹…）与
   * 战斗结算随时会调 `track`。跨过本地零点后的第一笔 `track` 若不先翻日，
   * `checkDaily` 会拿昨日日课板结算：昨日的「差 1 次」被今天这一次动作补完并
   * 发赏；随后周期换期把基准快照成含这笔增量的计数，今日进度反被抹成 0。
   *
   * 换期必须在 `inc` 之前：基准要停在上一日结束时的计数，本次增量才计入今日。
   */
  rolloverDailyIfNeeded();
  quests.inc(key, n);
  checkAchievements();
  checkMainQuest();
  checkDaily();
}

/** 境界成就(突破后调用) */
export function trackRealm(): void {
  const player = usePlayerStore();
  const quests = useQuestsStore();
  for (const def of ACHIEVEMENTS) {
    if (
      def.cond.type === "realm" &&
      !quests.hasAchieved(def.id) &&
      player.major >= def.cond.major
    ) {
      unlockAchievement(def.id);
    }
  }
  // 小层也走这里:realm_<major>_<sub> 型成就要在「修至本境圆满」那一刻就解锁
  checkAchievements();
  checkMainQuest();
}

export function collect(category: CollectionCategory, id: string): void {
  useQuestsStore().collect(category, id, codexMomentOfPlayer(usePlayerStore()));
}

/** 某条目是否已入图鉴 —— 给补账逻辑判断迁移是否已经完成 */
export function isCollected(category: CollectionCategory, id: string): boolean {
  return useQuestsStore().collections[category].includes(id);
}
