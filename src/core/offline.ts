/**
 * 离线结算 —— 「归来」系统
 * 与在线 Tick 共用同一套公式,按封顶时长折算收益
 */
import { lifeTrialEnemyTierBonus } from "./lifeTrialService";
import type { EnemyDef, EventDef, OfflineSummary, SmallResourceId } from "@/types";
import { add, gn, gnZero, isZero, mulN, sub } from "@/utils/gnum";
import {
  formatDuration,
  formatGN,
  formatYears,
  yearsDeltaShown,
  yearsLeftShown,
} from "@/utils/format";
import { rng } from "@/utils/random";
import { regionDef } from "@/data/regions";
import { enemyDef } from "@/data/enemies";
import { expiredBuffNames as expiredBuffNamesOf } from "./engineBuffs";
import {
  AGE_YEARS_PER_HOUR,
  BATTLE_EXP_SECS,
  EQUIP_DROP_CHANCE,
  EXPLORE_BATTLE_INTERVAL,
  EXPLORE_MODES,
  INSTANT_EXP_LAYER_CAP,
  LIFESPAN_CRITICAL_RATIO,
  LIFESPAN_WARN_RATIO,
  OFFLINE_BOSS_REWARD_MULT,
  OFFLINE_EFFICIENCY,
  OFFLINE_CAP_HOURS,
  OFFLINE_MODAL_MIN_SECONDS,
  PAGE_DROP_CHANCE,
  PILL_DROP_CHANCE,
  ARTIFACT_DROP_CHANCE,
  QI_RICH_THRESHOLD_RATIO,
} from "@/data/constants";
import { makeEnemySnap, resolveCombat, sampleWinRateRaw } from "./combat";
import { buildPlayerSnap } from "./playerSnap";
import { generateEquipment } from "./equipGen";
import { inscriptionFor } from "./inscription";
import {
  HERB_COUNT_MEAN,
  HERB_DROP_CHANCE,
  ORE_COUNT_MEAN,
  ORE_DROP_CHANCE,
  acquireArtifact,
  acquireEquipment,
  afterWin,
  randomDropArtifact,
  randomDropPill,
} from "./loot";
import { autoResolveEvent, regionEventPoolFor, type EventResolution } from "./eventEngine";
import {
  clearRegionAndUnlockNext,
  exploreEventChance,
  explorationFoeDanger,
  explorationRules,
  stopExploration,
  winsUntilRegionBoss,
} from "./exploration";
import { regionEventDef } from "./regionEvent";
import { currentWorldBias, placeContent } from "./mortalWorldService";
import { biasChanceMult, biasOfflineNote } from "./mortalBias";
import { clamp, planIdle } from "wanxiang-engine";
import { expFromSecs, stoneByTier } from "./formulas";
import { checkSuppression, settleSuppressedRegions, suppressRateLine } from "./suppress";
import { harvestMaterials, noteEnemy, noteEnemyMany, studyTick } from "./loreService";
import { gainBondOpportunities } from "./daoluService";
import { noteTaboo, vowResult } from "./samsaraService";
import {
  isNemesis,
  markAvenged,
  recordLossBatch,
  NEMESIS_THRESHOLD,
  regionRecallFor,
} from "./worldMemory";
import { recordWinStreakBatch, streakRewardText } from "./earlyGameService";
import { modOf } from "./statsCalc";
import { personalityEffects } from "./petPersonality";
import { acquirePill, track } from "./progress";
import { equipmentTemplate } from "@/data/equipment";
import { herbGradeOfMajor } from "@/data/herbGrades";
import { tierMajor } from "./tierScale";
import { usePlayerStore } from "@/stores/player";
import { routeCultGain, routeQiGain } from "@/stores/apexCultivation";
import { useResourcesStore } from "@/stores/resources";
import { useDongfuStore } from "@/stores/dongfu";
import { useCultivationStore } from "@/stores/cultivation";
import { useAdventureStore } from "@/stores/adventure";
import { useGameStore } from "@/stores/game";
import { useLoreStore } from "@/stores/lore";
import { useInventoryStore } from "@/stores/inventory";
import { showOfflineSummary } from "./uiPort";
import { useQuestsStore } from "@/stores/quests";
import { useEndgameStore } from "@/stores/endgame";
import { useLoadoutsStore } from "@/stores/loadouts";
import { useSettingsStore } from "@/stores/settings";
import { useDiagStore } from "@/stores/diag";
import { usePacingTelemetry } from "@/stores/pacingTelemetry";
import { useMarketStore } from "@/stores/market";
import { useBountyStore } from "@/stores/bounty";
import { useApprenticeStore } from "@/stores/apprentice";
import { recordRuntimeDiagnostic, summarizeError } from "./diagnostics";
import { SECS_PER_HOUR, MS_PER_SEC } from "@/data/constants";

/**
 * 离线事件兜底池:世界标签不命中公共事件池时的默认通用际遇。
 * 一律取无代价、可幂等自动结算的 general 事件(在线在绝大多数字段地界也能遇到)。
 *
 * **必须是「与境界无关」的那几条**(没有 maxRealm,见 data/events 的境界带):
 * 兜底池直接绕过了 regionEventPoolFor 的境界带,若在这里塞一条写上上限的事件,
 * 高阶玩家离线就会撞见低阶的际遇 —— 比如凡俗药园(上限金丹)落到道祖的离线账里。
 * eventRealmBand.spec 守着这条(兜底池里不许出现带 maxRealm 的事件)。
 */
export const DEFAULT_OFFLINE_EVENT_IDS = [
  "ev_spring",
  "ev_night_talk",
  "ev_falling_star",
  "ev_old_man",
];

/**
 * 在线有取舍的事件效果类(身份/永久构筑):离线的自动结算**不得替玩家拍板**。
 * 灵兽认主(pet)、习得功法(gongfa)、收下法宝(artifact)、加寿元(lifespan)
 * 在线都默许玩家亲手取舍 —— 缺席几小时回来发现灵兽/功法/古宝变了,比少拿点收益难受得多。
 * 放行的是与默认通用池同族的:资源/修为/材料/丹药/装备/时效 buff(offlineScope 红线段言里
 * 唯一受保护的是玩家分片,这里按「无拍板后果」一刀切,连法宝这类收进囊中的也不替做)。
 */
const OFFLINE_SAFE_EFFECTS = new Set([
  "stone",
  "exp",
  "material",
  "equipment",
  "pill",
  "buff",
  "nothing",
]);
function isOfflineSafeEvent(ev: EventDef): boolean {
  return ev.choices.every((c) =>
    c.outcomes.every((o) => o.effects.every((e) => OFFLINE_SAFE_EFFECTS.has(e.type))),
  );
}

/**
 * 结算离线收益
 * @param nowMs 当前时间戳
 */
export function settleOffline(nowMs: number): OfflineSummary | null {
  const game = useGameStore();
  const player = usePlayerStore();
  const resources = useResourcesStore();
  const dongfu = useDongfuStore();
  const cultivation = useCultivationStore();
  const adventure = useAdventureStore();
  const endgameStore = useEndgameStore();
  const inventory = useInventoryStore();

  if (!game.started || player.dead) return null;
  const dtSec = Math.max(0, (nowMs - game.lastActiveAt) / 1000);
  if (dtSec < 1) return null;

  /**
   * 寿元可能在缺席途中走尽(见 property-tests 的 B86)。
   *
   * 在线每一拍是「先生成这一拍 → 再 `addAge` → 最后 `checkDeath`」,到点即停;
   * 离线整段若把缺席时长全结给它,寿终之后的那几个小时还在修行 —— 同一段现实
   * 时间,开着页面已经入轮回,关掉页面却多拿一截。故先把可结算窗口截到「油尽
   * 灯枯那一刻」,再按同一刻判死;正常档(余生够长)窗口仍是整段,读数逐位不变。
   */
  const yearsLeft = player.lifespanMax - player.age;
  const lifespanSec = Number.isFinite(yearsLeft)
    ? (Math.max(0, yearsLeft) / AGE_YEARS_PER_HOUR) * SECS_PER_HOUR
    : dtSec;
  /** 这一夜真正能修行的秒数:寿终之后的时间不再结算 */
  const settleSec = Math.min(dtSec, lifespanSec);
  // 坏档(年岁/寿限非有限)不在这里判死 —— 那条由玩家的 sanitize 修形负责
  const diedInAbsence = Number.isFinite(yearsLeft) && dtSec >= lifespanSec;

  /**
   * 结算前先清算已过期 buff:离线期 finalStats.mods 会被本段全部产出引用,
   * 若 buff 已过期末清算,已过期的修炼/掉落加成会对整段离线全程生效(在线每 tick 即时清算,
   * 离线单次结算必须在这里先剪枝)。已在当下过期即不再计;恰在途中过期的按整段生效(远轻于全程漏删)。
   *
   * 先拍一张"离线期间到期的状态"的账,再剪:剪掉之后 buff 名字就再也取不到了。
   * 归来明账的数必须与剪枝同源 —— 玩家得知道是哪个增益在闭关期间散了,
   * 否则"修为怎么变慢了"又要猜 (见 AGENTS.md「让看不见的机制可见」)。
   */
  const expiredBuffList: string[] = expiredBuffNamesOf(
    cultivation.buffs,
    game.lastActiveAt, // 离线开始时仍在效、但到现在已到期 = 闭关期间散的
    nowMs,
  );
  cultivation.pruneBuffs(nowMs);

  /**
   * 离线分两条账:**被动修行不限时**,产出与派遣受洞府上限约束。
   *
   * 玩家反馈:「很长时间不登录,灵气/修为也不变化。」查下来是离线上限把时间切掉了 ——
   * 而放置游戏的核心承诺恰恰是"你不在时仍在修行"。故拆开:
   *   · 修为与灵气:按**真实离线时长**全额结算(不打折、不封顶)——
   *     修行是身体自己在做的事,不该因为你没开 App 就白丢;
   *   · 材料产出 / 藏经阁钻研 / 历练 / 镇压:仍受洞府上限(8/12/24/48/72 小时)约束,
   *     并保留 0.9 的挂机折扣 —— 这些是"要经营的东西",洞府等级买的就是它们。
   * 修为不封顶不会撑爆后面的境界:修为只是"积余",境界仍要一关一关亲手突破,
   * 而灵气另有 10 倍容量的银行顶兜着(见 resources.setQi)。
   *
   * 两条账都以「寿元走尽那一刻」为硬边界(见上面的 lifespanSec):寿终之后不再修行。
   */
  /**
   * 时长账交给公共库算(见 core/engineWorld 的闲置模块):
   * 上限(洞府买的就是它)、效率(挂机折扣)、步数与余量各是各的数,
   * 混在一个表达式里就说不清"超出的那部分到底没算哪一档"。
   */
  const idle = planIdle(settleSec * 1000, {
    stepMs: 1000,
    capMs: dongfu.offlineCapHours * SECS_PER_HOUR * MS_PER_SEC,
    efficiency: OFFLINE_EFFICIENCY,
  });
  const capSec = idle.cappedMs / 1000;
  const effSec = idle.effectiveMs / 1000;
  const notes: string[] = [];
  // 挂机折扣是**恒有的**(每天离线都按 9 折折算材料/钻研/历练),不是封顶才发生的事;
  // 只在超限时提一句,绝大多数短离拿到 9 折产出却以为"少了点什么",就把机制藏起来了。
  // 超限时在同一句里续上封顶明细,不另起一行。
  if (diedInAbsence) {
    notes.push(
      `离府 ${formatDuration(dtSec)}:寿元在途中走尽(第 ${formatDuration(settleSec)} 便油尽灯枯)` +
        `—— 修为、灵气、材料与历练都只结到那一刻,此后已无从修行`,
    );
  } else if (effSec > 0) {
    if (idle.overflowMs > 1000) {
      const capHours = dongfu.offlineCapHours;
      const idx = (OFFLINE_CAP_HOURS as readonly number[]).indexOf(capHours);
      const nextCap =
        idx >= 0 && idx < OFFLINE_CAP_HOURS.length - 1 ? OFFLINE_CAP_HOURS[idx + 1]! : null;
      notes.push(
        `离府 ${formatDuration(dtSec)}:修为与灵气按时长全额入账;` +
          `材料、钻研与历练按 ${OFFLINE_EFFICIENCY * 10} 折挂机、受洞府上限(${capHours} 小时)约束,超出的 ${formatDuration(dtSec - capSec)} 未计入` +
          (nextCap ? ` —— 洞府升一级可提到 ${nextCap} 小时` : " —— 洞府已至最高档"),
      );
    } else {
      notes.push(
        `离府 ${formatDuration(dtSec)}:修为与灵气全额入账;材料、钻研与历练各按 ` +
          `${OFFLINE_EFFICIENCY * 10} 折挂机折算`,
      );
    }
  }
  const equipmentGained: OfflineSummary["equipment"] = [];
  /** 离线期间装备折算:器灵尘(含自动回收、满包与腾位旧件)与同源的折算件数 */
  const recycled = { dust: 0, equipment: 0 };
  const eventReceipts: OfflineSummary["eventReceipts"] = [];
  const collectEventReceipt = (res: EventResolution | null): void => {
    if (!res) return;
    equipmentGained.push(...res.equipment);
    recycled.dust += res.recycledDust;
    recycled.equipment += res.recycledEquipment;
    if (res.notableLines.length === 0) return;
    const same = eventReceipts.find(
      (r) =>
        r.title === res.title &&
        r.tier === res.eventTier &&
        r.lines.join("\n") === res.notableLines.join("\n"),
    );
    if (same) same.count += 1;
    else
      eventReceipts.push({
        title: res.title,
        tier: res.eventTier,
        lines: res.notableLines,
        count: 1,
      });
  };

  // ---- 修炼 ----
  const expBefore = { ...player.exp };
  // 熔真所得要在总结里报出来:满级时修为不进 exp,只看 exp 会写「修为 +0」
  const daoSourceBefore = endgameStore.daoSource;
  const qiBefore = resources.qi;
  const qiRegenRate = player.qiRegenPerSec;
  const qiRegen = qiRegenRate * settleSec;
  /**
   * 灵气充盈的 `cultivationSpeed +15%`(见 data/constants 的 QI_RICH_BONUS)是
   * **看水位**的速率:在线逐拍取当拍水位,离线若只取开局那一刻,整段都按未充盈的
   * 速率结算(见 property-tests 的 B84)。灵气只涨不落 → 充盈档最多跨一次;
   * 故在「跨过充盈线」那一刻把这一段切成两截,各用当时的速率。
   *
   * 速率仍由 `player.cultPerSec` 一处给出(不在这里另写一遍公式):跨线后先把
   * 水位推进到充盈线,让同一份 computed 读到充盈档,再结后一截;灵气本身仍在
   * 下面统一入账(这里只为取速率,不改变最终值)。未跨线时只有一截,读数与
   * 从前逐位相同。
   */
  const richAt = player.qiCapValue * QI_RICH_THRESHOLD_RATIO;
  const rawSecToRich = player.qiRich
    ? 0
    : qiRegenRate > 0
      ? (richAt - qiBefore) / qiRegenRate
      : settleSec;
  /**
   * 段内跨过充盈线的时刻(秒,从缺席起点算);`+∞` = 这一整段都未充盈。
   *
   * 它是三个消费者共用的时间线:修炼(本段)、镇守道韵(`capSec` 段末窗口)、
   * 历练修为(`simSec` 段首窗口)。三处窗口不同、跨线时刻相同,故只在这里算一次,
   * 各窗口再用 `lowSecInWindow` 折出自己那一段的低水位秒数。
   * 坏档(水位 / 回复速率非有限)退回「整段一档」的旧口径,不在这里造出 NaN 结算。
   */
  const richFromSec =
    Number.isFinite(rawSecToRich) && rawSecToRich < settleSec
      ? Math.max(0, rawSecToRich)
      : Number.POSITIVE_INFINITY;
  const secToRich = Number.isFinite(richFromSec) ? richFromSec : settleSec;
  /**
   * 窗口 `[fromSec, fromSec + lenSec]`(都从缺席起点算)里仍按低水位速率结算的秒数。
   * 灵气只涨不落 → 窗口要么全低、要么全高、要么从跨线点切成两截。
   */
  const lowSecInWindow = (fromSec: number, lenSec: number): number =>
    Math.min(Math.max(richFromSec - fromSec, 0), Math.max(0, lenSec));
  /**
   * 两个速率的读数点与下面的切分同源:切分前水位仍低;把水位推到充盈线之后,
   * 同一份 `player.cultPerSec` 才读到 +15%。未跨线/开局已充盈时只有一截,
   * 另一档不会被任何窗口用到。
   */
  const cultRateLow = player.cultPerSec;
  if (secToRich > 0) {
    // 满级之后这一笔走大道熔真(见 core/apexCultivation);回来时的「所得」照旧记
    routeCultGain(mulN(gn(player.cultPerSec), secToRich));
    /*
     * 探测点**直接落在充盈线上**,不走 `qiBefore + regen × secToRich` 的往返:
     * 先除后乘不保证回到 `richAt` 之上 —— 默认 210 格里 146 格会落低 1 ulp,
     * 于是 `player.qiRich` 仍读 false,后一截整段按低水位速率结算,白丢
     * `QI_RICH_BONUS`(见 property-tests 的 B84 残余)。这里只为取速率,灵气本身
     * 仍在下面统一入账;充盈线是标称容量的一半,永远在 `setQi` 的积余上限之内。
     */
    if (secToRich < settleSec) resources.setQi(richAt, player.qiCapValue);
  }
  const cultRateRich = player.cultPerSec;
  if (secToRich < settleSec) {
    routeCultGain(mulN(gn(player.cultPerSec), settleSec - secToRich));
  }

  // ---- 灵气 ----
  resources.setQi(qiBefore + qiRegen, player.qiCapValue);
  // 满级且已存满:这一夜的灵气溢出也入炉(见 stores/apexCultivation)
  routeQiGain(qiBefore, qiRegen);

  // ---- 建筑产出 ----
  const herbBefore = resources.herb;
  const oreBefore = resources.ore;
  const pageBefore = resources.page;
  const dustBefore = resources.dust;
  const wudaoBefore = resources.wudao;
  // 灵石基准与修为/材料/悟道同点起账:都锚在建筑产出与镇压收益**之前**,否则
  // 归来卷轴的「灵石 +X」会漏掉镇压诸域被动入账(修为/材料/悟道却都算进去了)。
  const stoneBefore = { ...resources.spiritStone };
  for (const [key, whole] of Object.entries(dongfu.produce(effSec))) {
    resources.addSmall(key as SmallResourceId, whole as number);
  }

  // ---- 藏经阁被动钻研(与在线同源,只是 dt 不同) ----
  studyTick(effSec);

  // ---- 镇压区域被动收益(豁免离线效率折扣,是统治该区域的补偿;但仍受洞府离线上限约束) ----
  // 之前误传完整 dtSec:镇压收益绕过 mansion 离线封顶,洞府离线等级对"镇压力"玩家几乎失效。
  // 折扣豁免只豁免 0.9 效率,不平白豁免洞府离线上限本身
  /*
   * 镇压窗口是可结算段的**最后 capSec 秒** —— 正常档就是「归来前最后 capSec 秒」,
   * 寿尽时是「寿尽前最后 capSec 秒」。它接在修炼段末尾(不是段首),而镇守道韵的
   * 速率看灵气水位,故把同一份充盈时间线按这个窗口折成低水位秒数传进去;不传的话
   * 整段会按段末(此刻)的 `player.cultPerSec` 算(见 property-tests 的 TL-6)。
   *
   * 窗口的**终点**同样跟着可结算段走:寿元在缺席途中走尽时,能算的是
   * `[寿尽 − capSec, 寿尽]` —— 若仍按归来时刻倒推,寿终之后的那几个小时也会被算
   * 进去,且归来越晚、窗口在兴衰 / 复聚时间线上的位置越偏(见 property-tests 的
   * B86 残余)。正常档不传终点,仍锚在归来时刻,读数逐位不变。
   */
  const suppressEndMs = diedInAbsence ? game.lastActiveAt + settleSec * 1000 : undefined;
  const cultTimeline = {
    lowSec: lowSecInWindow(settleSec - capSec, capSec),
    lowRate: cultRateLow,
    richRate: cultRateRich,
  };
  const suppressYield = settleSuppressedRegions(capSec, rng, cultTimeline, suppressEndMs);
  /**
   * 妖气复聚要写进**归来卷轴**的账目,不能只靠一条提示条。
   *
   * 刚回来的玩家眼前是这扇卷轴(弹窗),提示条正在跟它抢注意力;而"我靖过的地界
   * 怎么旧主又回来了"是这一屏最需要被解释的事 —— 写在这里,顺手把"该怎么办"
   * 一起给(再历一程即可复靖),免得玩家把它当成丢档或 bug。
   */
  if (suppressYield && suppressYield.revived.length > 0) {
    const names = suppressYield.revived.map((id) => regionDef(id)?.name ?? id);
    const head = names.slice(0, 3).join("、");
    const tail = names.length > 3 ? ` 等 ${names.length} 处` : "";
    notes.push(`妖气复聚:${head}${tail}的旧主归来 —— 再历一程即可复靖`);
  }
  if (suppressYield && !isZero(suppressYield.stone)) {
    const extra = suppressYield.resources.map((r) => `${r.name} +${r.amount}`).join(" · ");
    const dao = isZero(suppressYield.expGain)
      ? ""
      : ` · 道韵修为 +${formatGN(suppressYield.expGain)}`;
    notes.push(
      `镇压诸域仍有余韵(镇守收益免 0.9 挂机折扣):灵石 +${formatGN(suppressYield.stone)}${extra ? ` · ${extra}` : ""}${dao}`,
    );
    equipmentGained.push(...suppressYield.equipment);
    recycled.dust += suppressYield.recycledDust;
    recycled.equipment += suppressYield.recycledEquipment;
  }

  // ---- 历练挂机 ----
  let battles = 0;
  let wins = 0;
  let events = 0;
  /**
   * 这趟历练记进会话的账(与在线 runBattle 同一本):
   * 普通战按估算的胜负两本,首领战胜败各记一场 —— 在线首领也在同一条
   * runBattle 路,胜走 wins+1、败走 losses+1。从前只写 wins 不写 losses,
   * 挂一夜回来「此行胜 2 场」判不出打过 5 场,提前收手时连
   * 「胜+负 ≥3 才算走过一趟」的门槛都过不去。
   */
  let sessionWins = 0;
  let sessionLosses = 0;
  /** 本段普通战之外的区域之主战;归来卷轴的胜负与经历场次必须把它算进去 */
  let bossFights = 0;
  let bossWins = 0;
  /**
   * 这一夜挂在哪一处地界 —— 给归来卷轴取景用(见 OfflineSummary.region)。
   *
   * 在会话分支里填,不在 `if (session)` 之外查一次:没有在途历练时就是 null,
   * 那表示「这一夜只是闭关,不在任何一片地上」—— 而「闭关」与「在雪岭挂机」
   * 是两件事,卷轴不该给前者也配一张地景。
   */
  let regionIdentity: OfflineSummary["region"] = null;
  const session = adventure.session;
  /**
   * 挂机期间这趟历练的所得(灵石/修为/实物)。
   *
   * 折进会话总账 —— 玩家挂了一夜再回来接着打时,战斗页上的「本次所得」不该把离线段漏掉。
   * 离线本来就按期望值整段结算,这里记的也是同一份数(不是另算一套)。
   */
  const trip = { stone: gnZero(), exp: gnZero(), items: 0, wudao: 0, dust: 0 };
  if (session) {
    const region = regionDef(session.regionId);
    /*
     * 名字与图标一并带上,不只给图标 —— 卷轴要在画旁边写出地名。
     * 坏档(地界 id 认不出)时 region 为 undefined,身份就留空:
     * 宁可这一夜不配景,也不画一片「不知哪里」的山。
     */
    if (region) regionIdentity = { name: region.name, icon: region.icon };
    /**
     * 离线历练的收益以「打不打得过」为准,而不是区域境界门槛(minRealm)。
     * 能打过高阶副本、掉高阶装备,本就合理(获取代价在线在场);漏洞只在
     * 打不过却靠离线白拿 —— 那是 `sampleWinRate` 的 0.08 保底 × 海量挂机场次
     * 积出的虚假胜场(见 combat.sampleWinRateRaw 的说明)。故离线结算用**原始
     * 取样胜率**:取样全负(打不过)胜场即 0、无掉落;真打得过的号(哪怕越阶)
     * 照常结算。在线越界挑战的自由与此同源,一并保留。
     */
    if (region) {
      const modeDef = EXPLORE_MODES[session.mode];
      // 普通战/首领战共用一份镇压回执(suppressRateLine 单源):玩家要算得出这一区挂一夜值多少。
      const claimSuppression = (): void => {
        if (!checkSuppression(player, region.id)) return;
        if (player.suppressQualified.includes(region.id)) return;
        player.markSuppressQualified(region.id);
        player.suppressRegion(region.id);
        notes.push(
          `你已彻底镇压${region.name},此后将自动产出:${suppressRateLine(region.id, regionRecallFor(region.id, player).prosperity)}`,
        );
      };
      // 宿敌账(与在线逐场同源):批败够阈值报一次新宿敌,打赢账上的宿敌即当场雪耻。
      const recordEnemyLosses = (enemy: { id: string; name: string }, times: number): void => {
        const { list, becameNemesis } = recordLossBatch(
          player.nemeses,
          enemy.id,
          enemy.name,
          region.id,
          nowMs,
          times,
        );
        player.setNemeses(list);
        if (!becameNemesis) return;
        notes.push(`【宿敌】你已在${enemy.name}手下败北${NEMESIS_THRESHOLD}次——此敌已成你的宿敌!`);
      };
      const avengeEnemy = (enemy: { id: string; name: string }): void => {
        if (!isNemesis(player.nemeses, enemy.id)) return;
        player.setNemeses(markAvenged(player.nemeses, enemy.id, nowMs));
        notes.push(`【雪耻】宿敌${enemy.name}已被斩于剑下!`);
      };
      // 与在线同源:区域事件(妖潮/古墓/商队)同时改两件事 —— 危险(dangerMult)与加丰(rewardMult)。
      // 危险侧此前已接进离线;奖励侧漏了的话,事件就只剩「更难」没有「更丰」——
      // 在线 afterWin 每次取胜都乘 rewardMult,离线这里读同一份 regionEventDef,一次读两用
      const regEvent = player.currentRegionEvent(region.id);
      const regionEventReward = regEvent ? (regionEventDef(regEvent.eventId)?.rewardMult ?? 1) : 1;
      const remainSec = Math.max(0, (session.endsAt - (nowMs - dtSec * 1000)) / 1000);
      // 与材料/钻研同款 0.9 挂机折扣(设计注释与披露都自称历练打折,见离线头部与归来卷轴)
      // —— 从前只封顶不打折,历练遭遇/战斗/胜利比设计意图高约 11%。
      const simSec = Math.min(effSec, remainSec);
      const mods = player.finalStats.mods;
      const { total: dangerFactor, origin: foeOrigin } = explorationFoeDanger({
        tier: region.tier,
        targetMinRealm: region.minRealm,
        playerMajor: player.major,
        mode: session.mode,
        regionDanger: region.danger,
        petId: player.petId,
        eventId: regEvent?.eventId ?? null,
      });
      // 与在线同源:同一份战斗快照/道途规则/随机源,普通战与首领战只差对手
      const fightFoe = (foe: EnemyDef) =>
        resolveCombat(
          buildPlayerSnap(),
          makeEnemySnap(foe, region.tier + lifeTrialEnemyTierBonus(), dangerFactor, foeOrigin),
          rng,
          explorationRules(),
        );
      const speed = 1 + modOf(mods, "explorationSpeed");
      const encounters = Math.floor((simSec / EXPLORE_BATTLE_INTERVAL) * speed);
      // 与在线同源:同一个 exploreEventChance(含今日星象之利)——
      // 从前离线漏了星象,同一天同一地会比在线少算一成际遇
      events = Math.round(
        encounters *
          exploreEventChance(
            region.id,
            mods,
            game.totalPlaySec,
            regEvent ? (regionEventDef(regEvent.eventId)?.eventMult ?? 1) : 1,
          ),
      );
      // 事件只实际结算 40 个封顶(见下方 evCap / 结账)。battles 必须对「真正会结算的
      // 事件数」取差,而不是对全量估算取差 —— 否则 events 估到 >40 时,超额那十几场
      // 遭遇既没当事件结、也没当战斗结,凭空蒸发;非事即战就闭合不上了。
      events = Math.min(events, 40);
      battles = Math.max(0, encounters - events);

      if (battles > 0) {
        /**
         * 破题与在线同源:在线每交一次手,只要身上祭着法宝就 noteTaboo('artifact')
         * ——「独行」看的是有没有真的祭出,不是有没有法宝在身。
         * 离线这一整段用的正是含法宝被动的 buildPlayerSnap(),从前却从不记这一笔:
         * 挂机打赢几十场回来,「整世未祭一件法宝」的题还立着,两套账。
         * noteTaboo 幂等(破一次即止),整段记一次与在线逐场记等价。
         */
        if (inventory.equippedArtifacts.length > 0) {
          const vowBefore = vowResult();
          noteTaboo("artifact");
          // 归来卷轴再说一声:破题 toast 在结算途中就飘过去了,玩家多半没看见
          if (vowBefore !== "broken" && vowResult() === "broken") {
            notes.push("【破题】离线这一程祭着法宝出手,「独行」之誓没能说到底");
          }
        }
        // 与在线同源:敌群取自本世路线节点
        const mobId = rng.pick([...placeContent(region.id).enemies]);
        const mobDef = enemyDef(mobId);
        // 与在线同源:道途规则 × 本世逆旅契(explorationRules)一并生效——
        // 从前离线只带 currentDaoRules,四张逆旅契的加难在本世最大时段里落空
        const winRate = mobDef
          ? sampleWinRateRaw(
              buildPlayerSnap(),
              makeEnemySnap(
                mobDef,
                region.tier + lifeTrialEnemyTierBonus(),
                dangerFactor,
                foeOrigin,
              ),
              rng,
              3,
              explorationRules(),
            )
          : 0.3;
        // 打不过(取样全负、胜率贴 0):这一程零胜、零掉落。玩家挂机时既赢不了,
        // 也就不该按 region.tier 凭空掉高阶装备。给句说明,免得满屏"失利"看不明。
        if (winRate === 0) {
          notes.push(`此地之敌远胜于你,离线切磋无一胜绩,未得收获`);
          // 事件同样是这一程的产出渠道:若只清战斗掉落，事件仍会按高阶区域发装备，
          // 「打不过 → 零收获」就只是半句话。把这段遭遇全数还原成战斗，
          // 既不留事件收益，也让归来卷轴的场次仍与真实时间闭合。
          events = 0;
          battles = encounters;
        }
        wins = Math.round(battles * winRate);
        // 会话两本账:普通战按估算的胜负场整批入账
        sessionWins += wins;
        sessionLosses += battles - wins;

        // 灵石与修为 —— 与在线 afterWin 同源:取胜奖励乘区域事件加丰倍率(rewardMult)
        // 福缘(doubleDropRate)也同源:在线每战掷一次翻倍、期望 ×(1+p);
        // 离线按期望值计入(doubleMult),与 winRate 的期望结算一致,词条不再对离线失效
        const doubleMult = 1 + Math.min(1, Math.max(0, modOf(mods, "doubleDropRate")));
        /*
         * 本世资源偏向也要进**普通战**这条离线账。
         *
         * 上一版只把偏向接进了 afterWin —— 离线只有首领战走 afterWin,占大头的是
         * 这里按期望整段结算的普通战:结果「矿脉深厚」在离线只对首领生效,卷轴却
         * 写着「离线已计入」。与在线同一处乘区,才是真的同源。
         */
        const bias = currentWorldBias();
        /*
         * 乘法仍按**原来那串因子从左往右**取(结合序不变,读数逐位相同),只把长前缀提出来:
         * 不提的话每条算式都被版心拆成七八行,而且同一串「场数 × 模式 × 事件」在四处各写一遍。
         * 灵兽性格的掉落运气也只取一次(纯函数,与逐件取同值)。
         */
        const stoneBase = 10 * wins * modeDef.rewardMult * regionEventReward;
        const pageBase = wins * PAGE_DROP_CHANCE * 1.5 * modeDef.rewardMult * regionEventReward;
        const equipBase = wins * EQUIP_DROP_CHANCE * modeDef.rewardMult * regionEventReward;
        const luckMod = modOf(mods, "luck");
        const petDropLuck = personalityEffects(player.petId).dropLuck;
        const dropLuck = luckMod + petDropLuck;
        const stoneGain = stoneByTier(
          region.tier,
          stoneBase *
            (1 + modOf(mods, "spiritStoneGain")) *
            doubleMult *
            biasChanceMult(bias, "stone"),
        );
        resources.addStone(stoneGain);
        /**
         * 修为与在线 afterWin 同源(同一把尺子、同一个结算函数):
         * 秒数与层上限一并随场数线性放大,故「N 场」恒等于「N 次单场」——
         * 离线不会偷跑,也不会因为整段结算而被封顶吃掉(见 formulas.expFromSecs)。
         *
         * 每一场按**自己那一刻**的修速结算:离线走到这里时灵气已入账,
         * `player.cultPerSec` 是段末水位 —— 段内跨过充盈线时,整段按段末速率会把
         * 跨线前那几场也算成 +15%(见 property-tests 的 TL-6)。胜场在时间上均匀
         * (每 EXPLORE_BATTLE_INTERVAL 秒一场),故按跨线时刻把这批胜场分成两截,
         * 各截用自己的速率与自己的层上限;未跨线时只有一截,读数与旧口径逐位相同。
         */
        const battleExp = (winCount: number, rate: number) =>
          expFromSecs(
            player.expReq,
            BATTLE_EXP_SECS *
              winCount *
              modeDef.rewardMult *
              regionEventReward *
              (1 + modOf(mods, "expGain")) *
              doubleMult,
            rate,
            INSTANT_EXP_LAYER_CAP * winCount,
          );
        // 历练窗口从缺席起点开始(与上面 simSec 的取法同源:在途 session 从段首开始走)
        const lowBattleSec = lowSecInWindow(0, simSec);
        const lowWins = simSec > 0 ? wins * (lowBattleSec / simSec) : wins;
        const expGain = add(
          battleExp(lowWins, cultRateLow),
          battleExp(wins - lowWins, cultRateRich),
        );
        routeCultGain(expGain);
        trip.stone = add(trip.stone, stoneGain);
        trip.exp = add(trip.exp, expGain);
        // 材料 —— 离线也会撞见新灵材,只是次数封顶,免得回来一屏 toast
        // 与在线掉落表同源：命中率先钳到 [0,1]（长线云游/妖潮可把概率顶过 1），
        // 再乘平均份数与福缘期望（D1）
        const herbChance = Math.min(
          1,
          HERB_DROP_CHANCE * modeDef.rewardMult * regionEventReward * biasChanceMult(bias, "herb"),
        );
        const oreChance = Math.min(
          1,
          ORE_DROP_CHANCE * modeDef.rewardMult * regionEventReward * biasChanceMult(bias, "ore"),
        );
        const herbGain = Math.round(wins * herbChance * HERB_COUNT_MEAN * doubleMult);
        const oreGain = Math.round(wins * oreChance * ORE_COUNT_MEAN * doubleMult);
        // 灵草与在线同源按**产地**(region.tier)定品:addSmall 会落到玩家当前境界那档,
        // 越阶/低阶开采会与在线打架 —— 故显式 grantHerbs(数量, 产地品阶)。
        resources.grantHerbs(herbGain, herbGradeOfMajor(tierMajor(region.tier)));
        resources.addSmall("ore", oreGain);
        harvestMaterials(region.tier, "herb", herbGain);
        harvestMaterials(region.tier, "ore", oreGain);
        // 残页与在线同源:在线判 rng.chance(PAGE_DROP_CHANCE × rewardMult)、出 n=1..2(均值 1.5);
        // rewardMult = mode × reg —— 离线按其期望整段结算,mode/区域/福缘倍率照收(与灵石修为同源)
        resources.addSmall(
          "page",
          Math.round(pageBase * doubleMult * biasChanceMult(bias, "page")),
        );
        const battleDust = Math.round(wins * 0.3 * doubleMult);
        resources.addSmall("dust", battleDust);
        trip.dust += battleDust;
        // 装备:最多实际生成 6 件,其余折算为器灵尘(掉落数与在线同源,乘模式倍率 × 事件加丰 × 福缘 ——
        // 在线 afterWin 把 mode×regReward 全折进 rewardMult 参数,这里缺了 modeDef.rewardMult,
        // 「深入探寻 / 涉险求机」的 +40% / +90% 就对离线装备掉落完全落空,与灵石/修为两行不同源)
        const equipCount = Math.round(equipBase * (1 + modOf(mods, "dropRate")) * doubleMult);
        const realCount = Math.min(6, equipCount);
        for (let i = 0; i < realCount; i += 1) {
          // 灵兽性格同样管离线掉落:贪宝更易稀出,谨慎稍稍寻常(与在线 afterWin 同源)
          const inst = generateEquipment(region.tier, rng, { luck: dropLuck });
          const res = acquireEquipment(inst, { quiet: true });
          // 所得清单如实记下每一件产出:入包与否都列,未入包(自动回收/满包化尘)标注回收;
          // 器灵尘按 acquire 返回值记账,不再依赖对行囊作 findItem 二次判定。
          equipmentGained.push({
            name: equipmentTemplate(inst.templateId)?.name ?? "未知",
            quality: inst.quality,
            recycled: !res.bagged,
            inscription: inscriptionFor(inst)?.title,
          });
          recycled.dust += res.dust;
          recycled.equipment += res.recycled;
          trip.dust += res.dust;
        }
        trip.items += realCount;
        if (equipCount > realCount) {
          const dust = (equipCount - realCount) * 4;
          resources.addSmall("dust", dust);
          // 并入「回收化尘」对账,归账弹窗才不少报实收(此前只在 note 定性、无数字可核)
          recycled.dust += dust;
          trip.dust += dust;
          recycled.equipment += equipCount - realCount;
          notes.push(`另有 ${equipCount - realCount} 件寻常之物,已折作器灵尘`);
        }
        if (wins < battles) notes.push(`有 ${battles - wins} 战失利,幸而全身而退`);
        track("kills", wins);
        track("battles", battles);
        // Codex + region stats used to be online-only. Offline kills then never
        // counted toward suppression (20 fights) or enemy lore — hang long enough
        // and the Adventure page and 界域志 quietly drift from the ledger.
        if (mobId) noteEnemyMany(mobId, wins, battles - wins);
        /**
         * 连胜与在线同源:在线逐场 recordWin/recordLoss,跨过 3/5/10 档即发赏格、
         * 败一场归零。离线整段结算从前完全不碰 `winStreak` —— 挂一夜连胜数字纹丝不动,
         * 赏格也从不发放,战斗页那句「再连胜 N 场可得…」在离线时成了空话。
         * 这里按「胜场接上、败场收尾」的同一顺序整批结算。
         */
        for (const reward of recordWinStreakBatch(wins, battles - wins)) {
          trip.stone = add(trip.stone, gn(reward.stone));
          trip.wudao += reward.wudao;
          notes.push(`途中${streakRewardText(reward.streak, reward.stone, reward.wudao)}`);
        }
        /**
         * 丹药与法宝 —— 与在线 afterWin 同源的两条掉落通道,离线普通战此前整段缺席:
         * 挂一夜的期望丹药/法宝数恒为 0,而同样时长在线打下来是
         * wins × PILL_DROP_CHANCE × 倍率 / wins × ARTIFACT_DROP_CHANCE × (1+luck)。
         * 按期望折算「这一趟出几枚/几件」;概率先钳到 [0,1](ISS-030 同一道封顶);
         * 福缘翻倍不作用于这两条(在线也掷在 doubled 循环之外);法宝只入囊,
         * 祭炼由玩家亲手决定(addArtifact 本就不自动装配)。
         */
        const pillChance = clamp(
          PILL_DROP_CHANCE * modeDef.rewardMult * regionEventReward * biasChanceMult(bias, "pill"),
          0,
          1,
        );
        const pillCount = Math.round(wins * pillChance);
        for (let i = 0; i < pillCount; i += 1) {
          const pillId = randomDropPill(player.major);
          if (!pillId) break;
          acquirePill(pillId, 1);
          trip.items += 1;
        }
        if (pillCount > 0) notes.push(`途中拾得丹药 ${pillCount} 枚`);
        const artifactChance = clamp(ARTIFACT_DROP_CHANCE * (1 + luckMod + petDropLuck), 0, 1);
        const artifactCount = Math.round(wins * artifactChance);
        for (let i = 0; i < artifactCount; i += 1) {
          const artId = randomDropArtifact(region.tier);
          if (!artId) break;
          const gained = acquireArtifact(artId, true);
          if (!gained.line) break;
          trip.wudao += gained.wudao;
          if (gained.added) trip.items += 1;
          notes.push(`途中拾得${gained.line}`);
        }
        /**
         * 道侣机会点与在线同源:在线首个胜场与败北各走一次 offerBondEvent,机会点随之 +1;
         * 离线整段一个都不攒,「走得多才有机会」在挂机时成了空话。这里按在线情境数
         * 整段补记(胜一回 + 败一回,至多两回),不替玩家抽事件、不碰缘分/信任/契合。
         */
        gainBondOpportunities((wins > 0 ? 1 : 0) + (battles > wins ? 1 : 0));
        /**
         * 宿敌账与在线同源:在线每败一场走一次 recordLoss,达到三次即标记宿敌;
         * 离线整段结算没有「哪一场」,但败了几场是确定的,按整批入账。
         * 从前这里整段漏记 —— 挂机被打死几回不算宿敌,征战录永远空白,
         * 而图鉴与区域账都已经记了这些败场。
         */
        if (mobId && mobDef && battles > wins) recordEnemyLosses(mobDef, battles - wins);
        /**
         * 雪耻与在线同源:在线打赢一位仍在账上的宿敌,当场清账并播报。
         * 离线整段结算里这一段净胜为正,就等于在它手下赢过。
         * 从前只补败北不补雪耻,挂机把它打回去几十次,征战录仍写着「尚为宿敌」。
         */
        if (wins > 0 && mobDef) {
          avengeEnemy(mobDef);
          const sampleFight = fightFoe(mobDef);
          const takenPct = Math.max(0, 1 - sampleFight.playerHpPct);
          player.applyRegionWinBatch(region.id, wins, sampleFight.rounds, takenPct);
          claimSuppression();
        }
      }
      // 事件按默认选项自动结算
      const evCap = Math.min(events, 40);
      // 与在线同源:事件也取自本世路线节点(regionEventPoolFor 尊重世界标签/境界门槛/once),
      // 敌群早就走 placeContent 了,事件不能再用硬编码通用池另算一套。
      // 机缘/奇缘那类带代价选择的不做离线替选(在线可拒,离线不能替玩家拍板),
      // 故不用 pickEventFor 的完整分支;空池时兜底默认通用际遇
      const worldEventTags = [...placeContent(region.id).eventTags];
      let offlineEventPool = regionEventPoolFor({ ...region, eventTags: worldEventTags })
        .filter(isOfflineSafeEvent)
        .map((ev) => ev.id);
      if (offlineEventPool.length === 0) offlineEventPool = DEFAULT_OFFLINE_EVENT_IDS;
      for (let i = 0; i < evCap; i += 1) {
        if (adventure.pendingEventId) {
          collectEventReceipt(autoResolveEvent(adventure.pendingEventId, region.tier));
          adventure.setPendingEvent(null, nowMs);
        } else {
          collectEventReceipt(autoResolveEvent(rng.pick(offlineEventPool), region.tier));
        }
      }
      // 事件只实际结算了 evCap 个;events 此前按全程估算,超额部分只是"路上料到"、
      // 并非真实经历。总结与旅途记录若按全量上报,玩家会看到「际会 3456 次」
      // 而实际只结算了 40 次——把 count 收敛为真实经历再写进 summary 与 session
      events = evCap;
      /**
       * 离线自动挑战区域首领(收益折损,胜则连锁解锁)。
       *
       * 门槛与在线同源:读**这一地界的累计胜场**(本趟胜场并进去之后再判),
       * 而不是"这一段离线结算里赢了几场"—— 否则难模式(胜率低)在离线也见不到首领。
       */
      adventure.addRegionWins(region.id, wins);
      // 与在线同一个判据:门槛与节奏都由库的副本系统回答(见 winsUntilRegionBoss)
      if (
        battles > 0 &&
        winsUntilRegionBoss(adventure.winsIn(region.id), adventure.cleared.includes(region.id)) ===
          0
      ) {
        const bossDef = enemyDef(placeContent(region.id).boss);
        if (bossDef) {
          bossFights += 1;
          // 在线每场（含首领）都记 battles；离线首领此前只记 kills/bossKills（D6）
          track("battles");
          const bossResult = fightFoe(bossDef);
          noteEnemy(bossDef.id, bossResult.win);
          if (bossResult.win) {
            bossWins += 1;
            // 首领战奖励同样并入事件加丰倍率(在线 boss 也是 mode×regReward,离线再叠收益折损)
            const drops = afterWin(
              region,
              modeDef.rewardMult * OFFLINE_BOSS_REWARD_MULT * regionEventReward,
              true,
              currentWorldBias(),
            );
            trip.stone = add(trip.stone, drops.stone);
            trip.exp = add(trip.exp, drops.exp);
            trip.items += drops.items;
            trip.wudao += drops.wudao;
            trip.dust += drops.dust;
            // 首领掉落的装备/回收也要进归来账（D2）
            for (const g of drops.equipment ?? []) equipmentGained.push(g);
            recycled.dust += drops.recycledDust ?? 0;
            recycled.equipment += drops.recycledEquipment ?? 0;
            track("kills");
            track("bossKills");
            // 首领胜也是会话里的一场胜(与在线 runBattle 同口径)
            sessionWins += 1;
            const bossTakenPct = Math.max(0, 1 - bossResult.playerHpPct);
            player.updateRegionStats(region.id, true, bossResult.rounds, bossTakenPct);
            player.recordRegionWin(region.id);
            claimSuppression();
            clearRegionAndUnlockNext(region.id, false);
            notes.push(`挂单之间,你已将【${bossDef.name}】斩于剑下(离线战果,收益折损)`);
            // 首领胜也是一场胜:连胜照推,跨过赏格档照发(与在线 runBattle 同一本账)
            for (const reward of recordWinStreakBatch(1, 0)) {
              trip.stone = add(trip.stone, gn(reward.stone));
              trip.wudao += reward.wudao;
              notes.push(`斩将之后${streakRewardText(reward.streak, reward.stone, reward.wudao)}`);
            }
            avengeEnemy(bossDef);
          } else {
            // 首领败也是败:连胜归零,与在线「非胜即清」同一条
            recordWinStreakBatch(0, 1);
            // 首领败也是会话里的一场负
            sessionLosses += 1;
            recordEnemyLosses(bossDef, 1);
            notes.push(`曾遭遇区域之主【${bossDef.name}】,惜败而退,需再蓄力`);
          }
        }
      }
      // 会话推进 —— 先合并本段战果，再决定续行或收尾（D4：收尾也要读到这段账）
      // 际遇会把收益实时叠进当前会话;必须以这份最新账为底,
      // 再并入整段战斗的 trip,否则拿进入循环前的旧 session 展开会把际遇覆盖掉。
      const current = adventure.session ?? session;
      adventure.setSession({
        ...current,
        wins: current.wins + sessionWins,
        losses: current.losses + sessionLosses,
        events: current.events + events,
        // 挂机所得计入这趟总账(与在线同一份会话字段,回来接着打的数才是整趟的数)
        stoneGain: add(current.stoneGain, trip.stone),
        expGain: add(current.expGain, trip.exp),
        itemGain: current.itemGain + trip.items,
        wudaoGain: current.wudaoGain + trip.wudao,
        dustGain: current.dustGain + trip.dust,
        // 与在线 nextBattleTime 同源:速度加成要除以 speed,否则恢复后首战被拖慢一拍
        nextBattleAt: nowMs + (EXPLORE_BATTLE_INTERVAL * 1000) / speed,
      });
      if (simSec >= remainSec) {
        // 与在线走满同一条收尾：写 lastTrip、清 pendingEvent、记 explores（D4）
        stopExploration("complete");
        notes.push(`${region.name}之行圆满结束`);
      }
    }
  }

  // ---- 寿元流逝(不受离线上限约束,但只走到寿尽那一刻) ----
  const ageBefore = player.age;
  player.addAge((settleSec / SECS_PER_HOUR) * AGE_YEARS_PER_HOUR);
  /**
   * 判死与在线 `checkDeath` 同一条:年岁到寿限即死,不多不少。
   * 死讯不必在这里弹 —— `engine.start()` 的「已死存档补开往生卷」那一段会接住
   * (`deathAnnounced` 是内存态,离线判死等同于「寿终时没开着页面」那种情形)。
   */
  if (diedInAbsence) player.markDead();

  // ---- Buff 过期 ----
  cultivation.pruneBuffs(nowMs);

  const summary: OfflineSummary = {
    seconds: dtSec,
    // 满级之后修为不进 exp 而进道源(见 stores/apexCultivation),两笔分开报
    daoSource: Math.max(0, useEndgameStore().daoSource - daoSourceBefore),
    cappedSeconds: capSec,
    capped: settleSec > capSec + 1,
    exp: sub(player.exp, expBefore),
    stone: sub(resources.spiritStone, stoneBefore),
    qi: Math.round(resources.qi - qiBefore),
    herb: resources.herb - herbBefore,
    ore: resources.ore - oreBefore,
    page: resources.page - pageBefore,
    dust: resources.dust - dustBefore,
    wudao: resources.wudao - wudaoBefore,
    ageYears: yearsDeltaShown(ageBefore, player.age),
    battles,
    wins,
    bossBattles: bossFights,
    bossWins,
    events,
    equipment: equipmentGained,
    recycledDust: recycled.dust,
    recycledEquipment: recycled.equipment,
    eventReceipts,
    region: regionIdentity,
    notes,
  };
  /*
   * 满级之后不能再说「可尝试突破」—— 突破不可能发生(破境卡整张都不渲染)。
   * 那时这一幕的主角是**熔真**:这一夜的余修炼成了道源,该说的是这个。
   */
  if (player.expFull)
    notes.push(player.atMaxRealm ? "修为已至大道尽头,余修尽数熔作道源" : "修为已至圆满,可尝试突破");
  if (summary.ageYears > 0) notes.push(`闭关期间寿元流逝 ${summary.ageYears} 载`);
  if (expiredBuffList.length > 0) notes.push(`闭关期间增益到期:${expiredBuffList.join("、")}`);
  /**
   * **寿元告警** —— 修为与灵气现在不限时(见上面那段),所以"挂得越久收益越多"，
   * 但寿元是按现实时间走的:一次长缺席可能把你直接送到油尽灯枯的边上。
   * 只报"流逝了几年"不够 —— 玩家要的是"我还剩几年、危不危险"。
   * 阈值沿用全局告警线(LIFESPAN_WARN_RATIO),与顶栏那条同源。
   */
  // 寿终已经发生:不再说「将尽」—— 往生卷有自己的话(见上面 diedInAbsence 那条)
  if (!diedInAbsence && player.lifespanRatio < LIFESPAN_WARN_RATIO) {
    const remainYears = yearsLeftShown(player.age, player.lifespanMax);
    notes.push(
      player.lifespanRatio <= LIFESPAN_CRITICAL_RATIO
        ? `寿元将尽:仅余 ${remainYears} 载(寿限 ${formatYears(player.lifespanMax)})—— 再等下去就是油尽灯枯,届时入轮回`
        : `寿元已薄:仅余 ${remainYears} 载(寿限 ${formatYears(player.lifespanMax)})—— 该安排突破了,或早做轮回的打算`,
    );
  }

  /**
   * 在途的一次性内容**原样冻结** —— 这一点玩家看不见,得说一句。
   *
   * 秘境与远征都不会在缺席期间偷偷推进(见 offlineScope.spec:离线只动 exp/age/bond),
   * 但玩家回来只看到一屏资源,很容易以为「我不在的时候那趟远征是不是黄了」。
   * 故凡有在途内容,归来卷轴上就明说一句:它还等着你。
   */
  if (player.secretRealm) notes.push("秘境之行原样留着 —— 层数、气血与规则都未变,回来接着走");
  if (endgameStore.worldRun) notes.push("那趟远征仍在途 —— 层数与战绩原样留着,回来接着走");

  // 这一世的「资源偏向」在离线里也乘了(同一处 afterWin):卷轴说一声,别让那点多出来的玄铁没有来历
  const biasNote = biasOfflineNote(currentWorldBias(), summary.battles + summary.bossBattles);
  if (biasNote) notes.push(biasNote);

  if (dtSec >= OFFLINE_MODAL_MIN_SECONDS) {
    track("offlineClaims");
    showOfflineSummary(summary);
  }
  /**
   * 结算即盖章 —— 这件事原本留给调用方(engine 结算完紧跟一句 game.stampActive(now)),
   * 但那是一条**只能靠自觉**的契约:谁新增一个调用点忘了盖章,同一段时间就会被结算两遍。
   * 盖章放在这里,「离了多久」与「已经算过」就永远是同一个事实。
   * (engine 那两处仍然会再盖一次 —— 幂等,不影响。)
   */
  game.stampActive(nowMs);
  return summary;
}

/**
 * 读档兜底:把各 store 的形状修回可用值。
 *
 * 从前只有 player/resources/lore/dongfu 四处 —— 其余八个分片若被写坏,
 * 会在**渲染期**抛出(如 cultivation.gongfaBranch 为 null 时的 Object.entries),
 * 玩家看到的是白屏。见 storeResilience.spec:逐个字段灌 undefined 的红线。
 *
 * ## 逐站兜底(不是逐站自治)
 *
 * 这十七站是**同一条链**:market / bounty / apprentice 的修形是 `settleReturn`
 * 的前置(`App.vue` 的启动顺序判据就建立在这句话上)。而任何一站的 sanitize 都可能
 * 因为一个没料到的形状抛错 —— player 曾因 `secretRealm.foe: null` 在 `in` 运算符上
 * 抛 TypeError(F46)。抛错若直接冒出去,`engine.start()` 只会把它吞进诊断,后面
 * 十六站全部不修形,`settleReturn` 又在半修形的档上抛错、再次打断 onMounted。
 *
 * 故每一站独立 try/catch:失败的那一站跳过,其余照跑;链尾统一报一次(诊断通道 +
 * console.warn),不静默吞。修形失败的 store 保持原状 —— 它本来就是坏档,
 * 「少修一片」远好过「一片都不修」。
 */
export function sanitizeOfflineInputs(): void {
  const failures: Array<{ store: string; error: unknown }> = [];
  const sanitize = (store: string, run: () => void): void => {
    try {
      run();
    } catch (error) {
      failures.push({ store, error });
    }
  };
  sanitize("player", () => usePlayerStore().sanitize());
  sanitize("resources", () => useResourcesStore().sanitize());
  sanitize("lore", () => useLoreStore().sanitize());
  // 洞府等级非法会把离线封顶小时算成 NaN,收益全线 NaN
  sanitize("dongfu", () => useDongfuStore().sanitize());
  sanitize("cultivation", () => useCultivationStore().sanitize());
  sanitize("inventory", () => useInventoryStore().sanitize());
  sanitize("quests", () => useQuestsStore().sanitize());
  sanitize("adventure", () => useAdventureStore().sanitize());
  sanitize("endgame", () => useEndgameStore().sanitize());
  sanitize("loadouts", () => useLoadoutsStore().sanitize());
  sanitize("settings", () => useSettingsStore().sanitize());
  sanitize("game", () => useGameStore().sanitize());
  sanitize("diag", () => useDiagStore().sanitize());
  sanitize("pacing", () => usePacingTelemetry().sanitize());
  sanitize("market", () => useMarketStore().sanitize());
  sanitize("bounty", () => useBountyStore().sanitize());
  sanitize("apprentice", () => useApprenticeStore().sanitize());
  if (failures.length === 0) return;
  /*
   * 链尾只报一次:逐站弹 toast 会在一次启动里刷屏。进的是**现有诊断通道**
   * (设置页可查、随导出存档一起走),再补一行 console.warn 给开发面。
   */
  const detail = failures
    .map(({ store, error }) => `${store}: ${summarizeError(error)}`)
    .join("; ");
  console.warn(`[读档修形] ${failures.length} 个分片修形失败,其余照常修形:`, detail);
  recordRuntimeDiagnostic({
    info: "sanitize.store",
    message: detail,
    route: typeof location === "undefined" ? "" : location.hash,
  });
}
