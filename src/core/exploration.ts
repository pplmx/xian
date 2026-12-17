/**
 * 历练服务 —— 历练会话 / 遭遇循环 / 战斗与事件调度
 */
import type {
  AdventureSession,
  CombatRules,
  EventDef,
  ExploreMode,
  FoeOrigin,
  RegionDef,
} from "@/types";
import { rng } from "@/utils/random";
import { add, gn, gnZero } from "@/utils/gnum";
import { formatGN } from "@/utils/format";
import { enemyDef } from "@/data/enemies";
import { regionDef } from "@/data/regions";
import {
  EVENT_AUTO_RESOLVE_SECONDS,
  EXPLORE_BATTLE_INTERVAL,
  EXPLORE_EVENT_CHANCE,
  EXPLORE_MODES,
  EXPLORE_TRIP_MIN_BATTLES,
} from "@/data/constants";
import { mansionEventLuck } from "./astronomy";
import type { LastBattleView, StatMods } from "@/types";
import { makeEnemySnap, mortalFoeOriginFromParts, resolveCombat } from "./combat";
import { applyRealmPressure, realmPressure, type RealmPressure } from "./realmPressure";
import { petDef } from "@/data/pets";
import type { RegionEventId } from "./regionEvent";
import { mergeRules } from "./gauntlet";
import { suppressRateLine } from "./suppress";
import { regionRecallFor } from "./worldMemory";
import { sessionHaulText, sessionRecordText } from "@/ui/adventureText";
import { lifeTrialEnemyTierBonus, lifeTrialRules } from "./lifeTrialService";
import { buildPlayerSnap } from "./playerSnap";
import { currentDaoRules } from "./endgameService";
import { afterWin } from "./loot";
import { autoResolveEvent, pickEventFor, type EventResolution } from "./eventEngine";
import { eventDef } from "@/data/events";
import { eventTierDef, eventTierOf } from "./eventTier";
import { modOf } from "./statsCalc";
import { ENGINE_WORLD } from "./engineWorld";
import { track } from "./progress";
import { usePlayerStore } from "@/stores/player";
import { useAdventureStore } from "@/stores/adventure";
import { useCultivationStore } from "@/stores/cultivation";
import { useSettingsStore } from "@/stores/settings";
import { checkSuppression, memorialLine, MEMORIAL_CHANCE } from "./suppress";
import {
  recordLoss,
  isNemesis,
  markAvenged,
  ghostOf,
  ghostTitle,
  ghostLeadIn,
  ECHO_GHOST_CHANCE,
} from "./worldMemory";
import { personalityEffects } from "./petPersonality";
import { exploreDurationSec, explorationSpeedMult } from "./explorationPlan";
import { petVow } from "@/data/petVows";
import { notify } from "./notify";
// 连胜与宿敌各有一个 recordLoss,一个管连胜清空、一个管宿敌(败北阈值):
// 前者来自 Phase 28 前期玩法(earlyGameService),后者来自世界记忆(worldMemory),
// 这里都走别名,免得互相遮蔽
import {
  recordWin as recordStreakWin,
  recordLoss as recordStreakLoss,
  isRetreating,
} from "./earlyGameService";
import { regionEventDef } from "./regionEvent";
import { noteEnemy } from "./loreService";
import { noteTaboo } from "./samsaraService";
import { useInventoryStore } from "@/stores/inventory";
import { useLoreStore } from "@/stores/lore";
import { isFirstSight } from "@/ui/firstSight";
import {
  advanceRoute,
  canEnterRegion,
  currentWorldBias,
  entryBlockReason,
  placeContent,
} from "./mortalWorldService";
import { terrainOf } from "./mortalIdentity";
import {
  advanceBond,
  candidatesFor,
  destinedCandidate,
  meet,
  offerBondEvent,
  sparkIntent,
  speakIntent,
} from "./daoluService";

/**
 * 该区域这一世能否进入。
 *
 * 判据本体已收进 mortalWorldService.canEnterRegion —— 界面按钮与这里
 * 必须共用同一个谓词。曾经界面自己按 adventure.unlocked 算了一套,
 * 于是路线上未轮到的地界按钮亮着却进不来(玩家反馈「显示了进入按钮
 * 但依旧进不去」)。判据只留一份,分叉才不会重来
 */
function routeAllows(regionId: string): boolean {
  return canEnterRegion(regionId);
}

export function startExploration(regionId: string, mode: ExploreMode): boolean {
  const adventure = useAdventureStore();
  const player = usePlayerStore();
  const region = regionDef(regionId);
  /*
   * 已殁不该再出门 —— 但**拒绝要让玩家看见**。
   *
   * 这一句原先与 `!region` 并在一起静默 `return false`,恰好与下面那句注释
   * 「拒绝必须让玩家看见 —— 静默 return false 在界面上等同于『点了没反应』」
   * 自相矛盾:实测已死存档(夹具 `player.dead = true`)在历练页点「出发」,
   * 模式窗照开、选完一档后什么都不发生 —— 不进军、不报错、弹窗也不关。
   */
  if (!region) return false;
  if (player.dead) {
    notify("此身已殁,当先往生再来", "warn");
    return false;
  }
  // Phase 28 闭关禁令:闭关期间不得外出历练(与 startRetreat 的互斥守卫配对,双向互斥)
  if (isRetreating()) {
    notify("你正在闭关静修,心无旁骛,暂勿外出历练", "warn");
    return false;
  }
  // 拒绝必须让玩家看见 —— 静默 return false 在界面上等同于「点了没反应」
  if (adventure.session) {
    notify("你正在历练途中,先了结眼下这一程", "warn");
    return false;
  }
  if (!routeAllows(regionId)) {
    notify(entryBlockReason(regionId) ?? `${region.name}此时去不得`, "warn");
    return false;
  }
  // 踏入一处新地界 —— 眼前是没走过的路,她可能有话要说
  offerBondEvent("enterPlace");
  const now = Date.now();
  const modeDef = EXPLORE_MODES[mode];
  /*
   * 时长与间隔都走 core/explorationPlan 的同一份实现 —— 出行模式窗要报
   * 「这一趟多久、几场」,若两边各算一遍,改了灵兽性格或历练速度就会各说各话。
   */
  const durationSec = exploreDurationSec(mode, player.petId);
  const cadenceSec = EXPLORE_BATTLE_INTERVAL / explorationSpeedMult(player.finalStats.mods);
  const session: AdventureSession = {
    regionId,
    mode,
    startedAt: now,
    endsAt: now + durationSec * 1000,
    nextBattleAt: now + cadenceSec * 1000,
    wins: 0,
    losses: 0,
    events: 0,
    stoneGain: gnZero(),
    dustGain: 0,
    expGain: gnZero(),
    itemGain: 0,
    wudaoGain: 0,
  };
  adventure.setSession(session);
  /*
   * 起新一程前把上一个地界的战报清掉。
   *
   * 战局面板读的是 `adventure.lastBattle`,而它只在**打到一场**时才被写 ——
   * 不清就会留着上一趟的敌人与胜负。实测:刚出发、一场未打的面板上写着
   * 「胜 0 场」却配着另一只敌人的完整战报、胜败结论与「本战所得」——
   * 这一趟的账和上一趟的战果并排挂在同一屏,玩家分不清哪个是真的。
   *
   * 「最近一战」这一格本来就是**这一程**的上下文:新一程开始,它就该是空的,
   * 让「搜寻猎物中」如实说话。跨趟的战史另有去处(宿敌账、认知层、行年)。
   */
  adventure.recordBattle(null);
  // 起新一程前清掉历史遗留的待处理事件。
  // 正常情况下事件只能挂在「正在进行的会话」上(stopExploration/afterEventResolved 都会清),
  // 但损坏存档里可能出现「会话被 sanitize 修成 null、pendingEventId 却仍是合法串」的形态 ——
  // 若不清,这一程开打后 tickExploration 会拿旧事件(错误区域/层级的 tier)去 autoResolve 一次,
  // 或阻塞新事件。归零后这程从干净状态开始。
  adventure.setPendingEvent(null, Date.now());
  notify(`你动身前往${region.name},开始${modeDef.name}`, "info");
  // Phase 31 A2:出发时低频判定区域事件(妖潮等,30~120 分钟)
  const ev = player.rollRegionEvent(region);
  if (ev) {
    // 界域化的叫法:人间界是「妖潮/商队遇袭」,混沌海是「凶兽潮/掠夺者」
    const def = regionEventDef(ev.eventId, player.major);
    notify(`${region.name}风云突变——${def?.name ?? "异象"}!`, "warn");
  }
  // Phase 31.4 区域凭吊:重访已镇压之地,低概率世界说起你的旧事
  if (player.suppressedRegions.includes(region.id) && rng.chance(MEMORIAL_CHANCE)) {
    const line = memorialLine(region.id, player);
    if (line) notify(line, "info");
  }
  return true;
}

export function stopExploration(reason: "manual" | "defeat" | "complete"): void {
  const adventure = useAdventureStore();
  const s = adventure.session;
  if (!s) return;
  const region = regionDef(s.regionId);
  adventure.setSession(null);
  adventure.setPendingEvent(null, 0);
  const counted = s.wins + s.losses >= EXPLORE_TRIP_MIN_BATTLES || reason === "complete";
  if (counted) {
    track("explores");
  }
  // 总结带上这一趟的实际所得 —— 战斗 afterWin 与际遇结算写进同一份会话账。
  // 战绩报「胜/负」两本账:只报胜场时,「胜 2 场」分不出是两战全胜还是九战两胜,
  // 而这恰恰是「这趟值不值得再来」与「胜+负 ≥3 才算走过一趟」要看的数。
  const record = sessionRecordText(s);
  const haul = sessionHaulText({
    stone: formatGN(s.stoneGain),
    exp: formatGN(s.expGain),
    wudaoGain: s.wudaoGain,
    itemGain: s.itemGain,
    dustGain: s.dustGain,
  });
  if (reason === "complete") {
    notify(`此行${region?.name ?? ""}历练圆满,${record},际遇 ${s.events} 次;${haul}`, "success");
  } else if (reason === "defeat") {
    notify(`你身负重伤,不得不中断历练归来疗伤;此行${record},${haul}`, "warn");
  } else {
    notify(`你收拾行囊,提前结束了这次历练;此行${record},${haul}`, "info");
  }
  /*
   * 同一份账再留一页 —— 提示条只停 2.6 秒(还常与成就/日课/任务挤在一起),
   * 而四小时「长线云游」的全部结果就是那样飘过去的。错过之后页面上再没有任何
   * 地方能看回来,而「这一趟值不值再来 / 我算不算走完一次历练」正是要回看的两个问题。
   *
   * 记的是**结账那一刻**的事实:会话对象下一行就被清空了,事后再想重算这些数
   * 已经无从算起(灵石与修为是逐场累计的)。故落盘,且纯读、不进任何结算。
   */
  adventure.setLastTrip({
    regionName: region?.name ?? "",
    reason,
    at: Date.now(),
    battles: s.wins + s.losses,
    record,
    haul,
    events: s.events,
    counted,
  });
}

/**
 * 战斗危险因子 —— 在线/离线唯一实现(HYP-015:同源,禁内联复刻)。
 *   base        = 历练模式倍率(normal 1 / deep 1.45 / risky 2.1)
 *   地域差值    = 1 + (region.danger - 1) × 0.05(层级越险,敌越强)
 *   灵兽性格    = petEff.dangerMult(好战 1.15 更高,谨慎 0.95 更低)
 *   区域事件    = regEventDanger(妖潮更险),无事件为 1
 * 四者相乘。离线曾漏后两项 —— 灵兽「好战/谨慎」与妖潮离线毫无作用。
 */
export function dangerFactorFor(
  modeDangerMult: number,
  regionDanger: number,
  petDangerMult: number,
  eventDanger: number,
): number {
  return modeDangerMult * (1 + (regionDanger - 1) * 0.05) * petDangerMult * eventDanger;
}

/**
 * 这一场敌人的加成**逐项摊开** —— 与 dangerFactorFor 同一批输入、同一份乘法,
 * 只是把「危地」这个笼统的数还给它的四项来源:出行方式 / 地界凶险 / 灵兽之性 / 区域事件。
 *
 * 总数未必等于玩家在界面上一眼看懂的东西:一个 ×1.45 的「深入探寻」与
 * 一个 ×1.45 的「妖潮」是两件事,前者能改(换寻常游历),后者只能等。
 */
export function explorationFoeDanger(o: {
  tier: number;
  targetMinRealm: number;
  playerMajor: number;
  mode: ExploreMode;
  regionDanger: number;
  petId: string | null;
  eventId: RegionEventId | null;
}): { total: number; origin: FoeOrigin } {
  const modeMult = EXPLORE_MODES[o.mode].dangerMult;
  const pet = personalityEffects(o.petId);
  const evDef = o.eventId ? regionEventDef(o.eventId, usePlayerStore().major) : undefined;
  const eventMult = evDef?.dangerMult ?? 1;
  const pressure = realmPressure(o.playerMajor, o.targetMinRealm);
  const total =
    dangerFactorFor(modeMult, o.regionDanger, pet.dangerMult, eventMult) * pressure.enemyScale;
  const petName = o.petId ? petDef(o.petId)?.name : undefined;
  const origin = applyRealmPressure(
    mortalFoeOriginFromParts(o.tier, [
      { label: EXPLORE_MODES[o.mode].name, ratio: modeMult },
      { label: "地界凶险", ratio: 1 + (o.regionDanger - 1) * 0.05 },
      { label: petName ? `${petName}之性` : "灵兽之性", ratio: pet.dangerMult },
      { label: evDef?.name ?? "区域事件", ratio: eventMult },
    ]),
    pressure,
  );
  return { total, origin };
}

/**
 * 选地卡片上的一行敌情 —— 只含**与出行方式无关**的部分:
 * 层级补偿(这一层该有的装备水平)与地界凶险(含当前的区域事件)。
 * 出行方式与灵兽之性等到出行那一刻再摊开(那时玩家才做得了选择)。
 */
export function regionFoeOrigin(region: RegionDef): FoeOrigin {
  const player = usePlayerStore();
  const ev = player.currentRegionEvent(region.id);
  const evDef = ev ? regionEventDef(ev.eventId, player.major) : undefined;
  return applyRealmPressure(
    mortalFoeOriginFromParts(region.tier, [
      { label: "地界凶险", ratio: 1 + (region.danger - 1) * 0.05 },
      { label: evDef?.name ?? "区域事件", ratio: evDef?.dangerMult ?? 1 },
    ]),
    realmPressure(player.major, region.minRealm),
  );
}

/** 选地卡片与出行弹窗共用同一份压制账,不再各自拿 major 比 minRealm。 */
export function regionRealmPressure(region: RegionDef): RealmPressure {
  return realmPressure(usePlayerStore().major, region.minRealm);
}

/**
 * 历练战斗规则 —— 在线/离线唯一实现(与 dangerFactorFor 同一条判据:HYP-015,
 * 同一件事两处算法必漏一处,抽成一个函数)。道途规则 × 本世逆旅契。
 * 从前只有在线合并逆旅契,离线结算(普通战/boss战)只带 currentDaoRules,
 * 「孤行/疾行/残躯/逆锋」四契的加难在本世最大的时段(离线挂机)里完全不生效。
 */
export function explorationRules(): CombatRules | undefined {
  /*
   * 两份来源，逐层合并:**道途规则 × 逆旅契**。
   *
   * ## 世界规则不在这里 —— 这是有意的
   *
   * 生成器每世产出一条「世界规则」（ruleId / ruleName / rules），
   * 而它**刻意不进战斗**:
   *
   * ```text
   *    mortalFateNotInCombat.spec   「凡界命数不改写历练战斗」
   *    worldSemantics.spec          界面上那句「其律尚未显化于历练」必须是真话
   * ```
   *
   * 第 512 轮我曾把它合进来（以为那是一处「装配点没接」的缺口），
   * 两条判据当场红了 —— 它们守的正是「不要接」。故退回。
   *
   * 那条规则目前的作用面是世界详情页与新颖度判据
   * （见生成器 spec 那张「世代 / 世界规则」表），**不改写任何一场战斗**。
   */
  return mergeRules(currentDaoRules(), lifeTrialRules());
}

/**
 * 距挑战区域之主还差几胜 —— 界面提示与 runBattle 的首领判定共用这一个函数。
 *
 * 从前门槛 10 只写在 runBattle 里,战斗页因此说不出"还差几胜";
 * 若界面自己再写一个 10,调门槛的那一刻提示就会开始撒谎。
 *
 * @returns null = 此地之主已被击败(不再有首领);0 = 下一战即是首领
 */
export function winsUntilRegionBoss(wins: number, cleared: boolean): number | null {
  // 门槛与节奏由库的副本系统回答(见 core/engineWorld 的 bossProgress / bossRhythm),
  // 界面提示、在线判定与离线自动挑战都问这一处 —— 谁也不许再自己比一遍
  return ENGINE_WORLD.dungeons.winsUntilBoss(wins, cleared);
}

/** 战斗遭遇(含首领判定) */
function runBattle(now: number): void {
  const adventure = useAdventureStore();
  const cultivation = useCultivationStore();
  const player = usePlayerStore();
  const s = adventure.session;
  if (!s) return;
  const region = regionDef(s.regionId);
  if (!region) return;
  const modeDef = EXPLORE_MODES[s.mode];

  /**
   * 区域之主的门槛按**这一地界的累计胜场**算,不是"这一趟的连胜"。
   *
   * 从前读的是 s.wins(本趟胜场),而战败会结束整趟 —— 于是难模式里输一场就全赔,
   * 涉险(危险 ×2.1)几乎永远见不到首领、下一片地界也就永远不开(玩家实测)。
   * 叩门资格该是"对这一地界熟到什么程度",不是"一趟不输"。
   */
  const bossDue =
    winsUntilRegionBoss(adventure.winsIn(region.id), adventure.cleared.includes(region.id)) === 0;
  // 敌群与首领取自**本世路线节点**,不是 REGIONS ——
  // 同一处地界放进不同世界,遇到的就该是不同的东西
  const content = placeContent(region.id);
  const eDefId = bossDue ? content.boss : rng.pick([...content.enemies]);
  const eDef = enemyDef(eDefId);
  if (!eDef) return;

  // Phase 31.4 宿敌残魂:已雪耻宿敌低概率(3%)以历史形态再现(纯叙事)
  let ghostLead = "";
  const ghost = rng.chance(ECHO_GHOST_CHANCE) ? ghostOf(player.nemeses, eDef.id) : null;
  if (ghost) {
    ghostLead = ghostLeadIn(ghost);
    notify(ghostLead, "info");
  }

  // Phase 31 S4:灵兽性格修正危险(好战更高,谨慎更低)
  const regEv = usePlayerStore().currentRegionEvent(region.id);
  // 危险因子与它的来源说明书一次算出来:两处各乘一遍,迟早有一个悄悄变了
  const { total: dangerFactor, origin: foeOrigin } = explorationFoeDanger({
    tier: region.tier,
    targetMinRealm: region.minRealm,
    playerMajor: player.major,
    mode: s.mode,
    regionDanger: region.danger,
    petId: player.petId,
    eventId: regEv?.eventId ?? null,
  });
  const pSnap = buildPlayerSnap();
  /*
   * 异途契（第 506 轮）：本世每一场的敌人层级 +N。
   *
   * 它必须在这里生效 —— `makeEnemySnap` 用 tier 算三维曲线，
   * 抬层级等于换一只敌人，而不只是乘一个倍率。
   *
   * 层级上限由 `makeEnemySnap` 自己夹（见那里的注释），故这里直接加。
   */
  const enemyTier = region.tier + lifeTrialEnemyTierBonus();
  const eSnap = makeEnemySnap(eDef, enemyTier, dangerFactor, foeOrigin);
  // 道途在世,一切战斗皆循此规则
  // 逆旅契:本世签下的契对每一场历练战斗生效(道果的非效率出口)
  const result = resolveCombat(pSnap, eSnap, rng, explorationRules());
  // Phase 32.5:「独行」之誓看的是有没有真的祭出法宝,不是有没有法宝在身
  if (useInventoryStore().equippedArtifacts.length > 0) noteTaboo("artifact");

  maybeEncounter(s.regionId);
  // 战斗情境 → 关系事件:首胜之后是「刀下」,濒死之际是「重伤」
  if (result.win) {
    if (s.wins === 0) offerBondEvent("firstVictory");
  } else {
    offerBondEvent("nearDeath");
  }
  const view: LastBattleView = {
    enemyName: ghost ? ghostTitle(ghost) : eDef.name,
    enemyIcon: eDef.icon,
    enemyId: eDef.id,
    isBoss: Boolean(eDef.isBoss),
    result,
    at: now,
    /*
     * 初见判定必须在**记照面之前**取 —— 下面那句 noteEnemy 会把照面次数 +1,
     * 之后界面再查就永远是 false 了(见 ui/firstSight 的文件头)。
     */
    firstSight: isFirstSight(useLoreStore().enemySeenOf(eDef.id)),
  };
  adventure.recordBattle(view);
  track("battles");
  // Phase 32.5:交过手才谈得上认识它 —— 这份认知随神魂转世不灭
  noteEnemy(eDef.id, result.win);

  if (result.win) {
    track("kills");
    // 累计胜场:区域之主的门槛认它(见上面那段)——战败结束整趟,但这份进度不清零
    adventure.addRegionWins(region.id);
    // Phase 28 连胜:再下一城,3/5/10 档发放只管奖(见 earlyGameService.recordWin)。
    // 档位赏的灵石与悟道一起写进本趟会话账,不能只报战斗掉落、漏掉同场发的赏。
    const streakReward = recordStreakWin();
    // Phase 31 A2:区域事件掉落修正(妖潮/古墓/商队更丰)
    const regReward = regEv ? (regionEventDef(regEv.eventId)?.rewardMult ?? 1) : 1;
    const drops = afterWin(
      region,
      modeDef.rewardMult * regReward,
      Boolean(eDef.isBoss),
      currentWorldBias(),
    );
    // 战报带上这一场的掉落明细:线上一向只数件数、把 lines 丢掉,玩家看不到自己得了什么
    adventure.recordBattle({ ...view, loot: drops.lines });
    // 会话账目直接取 afterWin 的**真实入账**(灵石/修为/实物件数),
    // 不再自己按 stoneByTier 另算一份 —— 那份漏了福缘、区域事件与首领倍率,与行囊对不上
    adventure.setSession({
      ...s,
      wins: s.wins + 1,
      stoneGain: add(add(s.stoneGain, drops.stone), gn(streakReward?.stone ?? 0)),
      expGain: add(s.expGain, drops.exp),
      itemGain: s.itemGain + drops.items,
      wudaoGain: s.wudaoGain + drops.wudao + (streakReward?.wudao ?? 0),
      dustGain: s.dustGain + drops.dust,
      nextBattleAt: nextBattleTime(now),
    });
    if (eDef.isBoss) {
      track("bossKills");
      clearRegionAndUnlockNext(region.id);
    }

    // Phase 30: 更新区域统计并判定镇压
    const damageTakenPct = 1 - result.playerHpPct;
    player.updateRegionStats(region.id, result.win, result.rounds, damageTakenPct);
    player.recordRegionWin(region.id);
    // 取得镇压资格即永久:「镇压过就不必再镇压」。
    // 首次达成时自动转为收益态;此后收不收收益由玩家自行开关(见 AdventureView 的切换)。
    const suppressed = checkSuppression(player, region.id);
    if (suppressed && !player.suppressQualified.includes(region.id)) {
      player.markSuppressQualified(region.id);
      player.suppressRegion(region.id);
      notify(
        `你已彻底镇压${region.name},此后将自动产出:${suppressRateLine(region.id, regionRecallFor(region.id, player).prosperity)}`,
        "rare",
      );
    }

    // Phase 30.9 S2: 击中宿敌 → 雪耻
    if (isNemesis(player.nemeses, eDef.id)) {
      player.setNemeses(markAvenged(player.nemeses, eDef.id, now));
      notify(`【雪耻】宿敌${eDef.name}已被斩于剑下!`, "rare");
    }
  } else {
    // Phase 31 S4:灵兽护主 —— 慢稳/谨慎的灵兽(lossReduction>0)在危急时低概率
    // 护住这一击:免于重伤、不计败绩、历练继续(「失败率下降」落到实处)。
    // 好战型 lossReduction=0,恒不触发,与无灵兽行为一致
    if (rng.chance(personalityEffects(player.petId).lossReduction)) {
      adventure.setSession({ ...s, nextBattleAt: nextBattleTime(now) });
      // 报出是哪一只挡的,并附它自己的那一句(见 data/petVows)——
      // 「灵兽机警」四个字认不出是谁;护主是这一只做过的事,就该署它的名
      const petName = player.petId ? (petDef(player.petId)?.name ?? "") : "";
      const vow = petVow(player.petId);
      const who = petName ? `「${petName}」` : "灵兽";
      notify(`${who}机警,替你挡开了这一击,历练继续${vow ? ` —— ${vow}` : ""}`, "info");
      return;
    }
    cultivation.addBuff("injury", now);
    adventure.setSession({ ...s, losses: s.losses + 1 });

    // Phase 28 连胜:真正的败北清空连胜(灵兽护住的那次不在此列)
    recordStreakLoss();
    // Phase 30.9 S2: 记录败北,达到阈值标记宿敌
    const { list, becameNemesis } = recordLoss(player.nemeses, eDef.id, eDef.name, region.id, now);
    if (becameNemesis) {
      player.setNemeses(list);
      notify(`【宿敌】你已在${eDef.name}手下败北三次——此敌已成你的宿敌!`, "warn");
    } else {
      player.setNemeses(list);
    }
    stopExploration("defeat");
  }
}

/** 一次历练遭遇里,相遇发生的概率 */
const MEET_CHANCE = 0.06;

/**
 * 途中可能遇见一个人。
 *
 * 相遇是**世界里的事**:她偏好的地貌须在这一世的路线上。
 * 世界不同 → 路径不同 → 遇见谁不同 —— 轮回与世界生成由此连上。
 *
 * 注意这里只推进关系,不发放任何东西
 */
function maybeEncounter(regionId: string): void {
  const player = usePlayerStore();
  const w = useAdventureStore().mortalWorld;
  if (!w) return;
  const bond = player.bond;
  if (bond) {
    // 已相识:并肩走过一段险路,缘分与信任增长,契合另算
    if (!bond.fallen && rng.chance(MEET_CHANCE)) {
      advanceBond({ fate: 3, trust: 2, shared: true });
      // 又一次并肩 —— 她心里那件事又近了一点
      sparkIntent("shared");
    }
    // 她想说的时候就说,不必等世界给一个情境位
    speakIntent();
    return;
  }
  if (!rng.chance(MEET_CHANCE)) return;
  const terrains = w.chain.map((p) => terrainOf(p.fromId));
  // 宿缘优先:上一世走得深的人有机会再遇,但绝不保证
  const destined = destinedCandidate(player.reincarnation.bonds, terrains, player.major);
  const pool = destined ? [destined] : candidatesFor(terrains, player.major);
  if (pool.length === 0) return;
  const here = regionDef(regionId);
  // 同地貌的人更可能在此处照面
  const local = here
    ? pool.filter((d) => d.terrains.length === 0 || d.terrains.includes(terrainOf(regionId)))
    : pool;
  const pick = (local.length > 0 ? local : pool)[
    rng.int(0, (local.length > 0 ? local : pool).length - 1)
  ]!;
  meet(pick.id);
}

/**
 * 标记区域首领已清并连锁解锁后续区域(在线/离线共用)。
 *
 * `bondOps` 由调用方传：**离线**整段时不替玩家抽道侣待决事件、不推进意图发酵
 * （见 daoluService.gainBondOpportunities 与 offlineModeReward.spec：离线只攒机会点）。
 * 在线默认 true，仍走 offerBondEvent("bossDefeated")/sparkIntent("omen")。
 */
export function clearRegionAndUnlockNext(regionId: string, bondOps = true): void {
  const adventure = useAdventureStore();
  if (!adventure.markCleared(regionId)) return;
  const region = regionDef(regionId);
  notify(`你击败了${region?.name ?? ""}之主!`, "rare");
  if (bondOps) {
    // 击破首领 —— 打开了本不该开的地方
    offerBondEvent("bossDefeated");
    // 也可能翻出与她未了之事有关的东西
    if (rng.chance(0.5)) sparkIntent("omen");
  }
  // 本世路线推进:通过这一段,下一段自开
  const nextPlace = advanceRoute(regionId);
  if (nextPlace) notify(`此世前路已明——${nextPlace}`, "rare");
  // 前置已靖 → 此地已开:与读档补票同一把尺子(见 stores/adventure.applyUnlockClosure)
  for (const id of adventure.applyUnlockClosure()) {
    notify(`新的历练之地已开放——${regionDef(id)?.name ?? ""}`, "rare");
  }
}

function nextBattleTime(now: number): number {
  const player = usePlayerStore();
  // 间隔的唯一出处(与 startExploration、出行模式窗的规模账、离线结算同一份)
  return now + (EXPLORE_BATTLE_INTERVAL / explorationSpeedMult(player.finalStats.mods)) * 1000;
}

/**
 * 一次遭遇里出际遇的概率 —— **在线 Tick 与离线结算共用这一份口径**。
 *
 * 从前两边各写一遍:在线加自身福缘,离线也加自身福缘;星象接进来时只改了在线,
 * 于是同一天同一地,离线挂机算出的事件数比在线少一成。故抽成一处,
 * 让"所见即所算"有地方可钉(见 astronomy.spec 的在线/离线同源一条)。
 */
export function exploreEventChance(
  regionId: string,
  mods: StatMods,
  totalPlaySec: number,
  /** 区域事件自带的触发率修正（古墓开启 ×1.5）；调用方从 active event 取（B1） */
  eventMult = 1,
): number {
  return (
    EXPLORE_EVENT_CHANCE *
    (1 + modOf(mods, "eventLuck") + mansionEventLuck(regionId, totalPlaySec)) *
    eventMult
  );
}

/** 每 Tick 推进历练(由引擎调用) */
/**
 * 三档各报各的名 —— 正常路径与遇事勿扰共用。
 * 勿扰只拦「阻塞的弹窗」,不拦稀有档的宣布:机缘/奇缘是千分之几的稀有度,
 * 被自动结清却毫无知觉 = 稀有度在体感上等于零。弹窗不给,名号要给。
 * 档名与颜色取自 core/eventTier,不在这里另写一份判据。
 */
function announceEventTier(ev: EventDef): void {
  const tier = eventTierDef(eventTierOf(ev.id));
  if (tier.id === "jiyuan") notify(`千载难逢 —— 机缘「${ev.title}」`, "rare");
  else if (tier.id === "qiyuan") notify(`缘分再续 —— 「${ev.title}」`, "info");
}

/**
 * 自动结算后的通报:名号 + 实得清点。
 *
 * 超时与遇事勿扰两条自动结算路都不弹窗,但奖励是实打实入账的 ——
 * 若只进账不吭声,玩家对着变多/变少的资源只会纳闷"刚才是怎么回事"(见
 * AGENTS.md「让看不见的机制可见」)。这里把 EventResolution 的逐条效果(与手动
 * 弹窗里的"收益清点"同一份 lines)报成一条通知;无事发生(全 skipped)则不打扰。
 */
function announceAutoResolution(ev: EventDef, res: EventResolution | null): void {
  if (!res) {
    // 查无此定义(内容改名后旧存档残留):只报名字,不编清点
    announceEventTier(ev);
    return;
  }
  announceEventTier(ev);
  if (res.lines.length > 0) notify(`${ev.title}:${res.lines.join("、")}`, "info");
}

export function tickExploration(now: number, totalPlaySec: number): void {
  const adventure = useAdventureStore();
  const player = usePlayerStore();
  const s = adventure.session;
  if (!s || player.dead) return;

  /*
   * 到点收尾排在**事件之前**判 —— 这一条从前排在事件之后,于是有一个死结:
   *
   *   际遇最多阻塞 `EVENT_AUTO_RESOLVE_SECONDS`(120 秒),而陌上那一段的收尾
   *   只看 `endsAt`。若一趟只剩 30 秒时撞上际遇,`now >= endsAt` 会成立,
   *   可那行在事件分支的 `return` 之下 —— 永远走不到。实测:倒计时走到
   *   「余 00分00秒」,而弹窗还写着「逾时默选 · 余 01分39秒」,这一趟就这么
   *   僵着:不收尾、不出「上一程」、也不能再交兵。
   *
   * 收尾要认的是「时间到了」,不是「手上没有事」—— 玩家等的正是这一程的结账。
   * 故把它提到最前:到点就结账,并把还挂着的事件按超时同一条路当场结清
   * (奖励照拿,只是不再等他点)。
   */
  if (now >= s.endsAt) {
    if (adventure.pendingEventId) {
      const pid = adventure.pendingEventId;
      const res = autoResolveEvent(pid, regionDef(s.regionId)?.tier ?? 1);
      adventure.setPendingEvent(null, now);
      const curEv = eventDef(pid);
      if (res && curEv) announceAutoResolution(curEv, res);
      const cur = adventure.session;
      if (cur) adventure.setSession({ ...cur, events: cur.events + 1 });
    }
    stopExploration("complete");
    return;
  }

  // 待处理事件:阻塞战斗;超时自动按默认选项处理
  if (adventure.pendingEventId) {
    if (now - adventure.pendingEventSince > EVENT_AUTO_RESOLVE_SECONDS * 1000) {
      const region = regionDef(s.regionId);
      const pid = adventure.pendingEventId;
      const res = autoResolveEvent(pid, region?.tier ?? 1);
      adventure.setPendingEvent(null, now);
      const curEv = eventDef(pid);
      if (res && curEv) announceAutoResolution(curEv, res);
      const cur = adventure.session;
      if (cur)
        adventure.setSession({ ...cur, events: cur.events + 1, nextBattleAt: nextBattleTime(now) });
    }
    return;
  }

  if (now >= s.nextBattleAt) {
    const region = regionDef(s.regionId);
    if (!region) return;
    const activeEv = player.currentRegionEvent(region.id);
    const eventMult = activeEv
      ? (regionEventDef(activeEv.eventId, player.major)?.eventMult ?? 1)
      : 1;
    if (
      rng.chance(exploreEventChance(region.id, player.finalStats.mods, totalPlaySec, eventMult))
    ) {
      // 事件标签同样走本世内容
      const ev = pickEventFor({ ...region, eventTags: [...placeContent(region.id).eventTags] });
      if (ev && useSettingsStore().dndEvents) {
        /*
         * 遇事勿扰(玩家反馈「手动关闭际遇事件触发」)关闭弹窗:
         * 撞见际遇/机缘/奇缘时按超时同一条路(默认好愿)当场结清 ——
         * 奖励照拿、不卡手、也不把这一 Tick 的战斗窗口吞掉。
         * 勿扰只拦「阻塞的弹窗」:稀有档的宣布照念(announceEventTier),
         * 别把千分之几的机缘/奇缘连名号一起吞掉。
         */
        const res = autoResolveEvent(ev.id, region.tier);
        announceAutoResolution(ev, res);
        const cur = adventure.session;
        if (cur)
          adventure.setSession({
            ...cur,
            events: cur.events + 1,
            nextBattleAt: nextBattleTime(now),
          });
        return;
      }
      if (ev) {
        adventure.setPendingEvent(ev.id, now);
        // 三档各报各的名(与勿扰路径共用 helper,档名颜色取自 core/eventTier)
        announceEventTier(ev);
        return;
      }
    }
    runBattle(now);
  }
}

/** 玩家在事件弹窗中做出选择后调用 */
export function afterEventResolved(now: number): void {
  const adventure = useAdventureStore();
  adventure.setPendingEvent(null, now);
  const s = adventure.session;
  if (s) {
    adventure.setSession({ ...s, events: s.events + 1, nextBattleAt: nextBattleTime(now) });
  }
}
