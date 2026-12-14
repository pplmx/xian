/** 玩家状态 —— 境界 / 修为 / 寿元 / 灵根 / 最终属性汇总 */
import { defineStore } from "pinia";
import { NAME_MAX } from "@/utils/nameLimit";
import { computed, ref } from "vue";
import type {
  CombatantSnap,
  FinalStats,
  GNum,
  LinggenProfile,
  NemesisRecord,
  SpiritRoot,
  StatMods,
} from "@/types";
import { gn, gnZero, add, gte, mulN, progress, subClamp } from "@/utils/gnum";
import { persistConfig } from "@/utils/storage";
import { codexMomentOfPlayer } from "@/ui/codexMoment";
import { realmDef, realmLabel, worldOf, SUB_NAMES, MAX_MAJOR } from "@/data/realms";
import { ELEMENTS } from "@/data/linggen";
import { themeLegacyMods } from "@/core/themeMods";
import { clampPeakMajor, notePeakMajor } from "@/core/peakRealm";
import { SUB_LEVELS, START_AGE } from "@/data/constants";
import { QI_BANK_MULT, QI_RICH_THRESHOLD_RATIO } from "@/data/constants";
import { insightOnLoad, type LifeRecord, type LifeVow } from "@/data/samsara";
import { lifeTrialDef, type LifeTrialState } from "@/data/lifeTrials";
import { titleDef } from "@/data/titles";
import { COMPANION_SYSTEM } from "@/core/engineWorld";
import { mentorDef } from "@/data/mentors";
import { talentDef } from "@/data/talents";
import { heritageDef, type HeritageId } from "@/data/heritage";
import { baseCultPerSec, baseQiRegen, expRequirement, qiCap } from "@/core/formulas";
import { computeFinalStats, mergeMods, modOf } from "@/core/statsCalc";
import { todayWeather } from "@/core/weather";
import { readingFromState, readingMods } from "@/core/divination";
import {
  asArray,
  asFiniteNumber,
  asNumberRecord,
  asObjectOrNull,
  asRecord,
  asStringArray,
} from "@/utils/saveShape";
import { SECRET_LAYERS, SECRET_MAX_LOSSES, SECRET_REALMS, SECRET_RULES } from "@/data/secretRealms";
import { DAOLU, ENDING_NAMES, STAGE_ORDER } from "@/data/daolu";
import { BOND_EVENTS } from "@/data/bondEvents";
import { RESPONSE_NAMES, SPARK_NAMES } from "@/data/bondIntent";
import { regionDef } from "@/data/regions";
import { petDef } from "@/data/pets";
import { fateChart, fateMods, fateSeed } from "@/core/fate";
import type { FortuneChoice } from "@/core/fortuneChain";
import { useInventoryStore } from "./inventory";
import { useCultivationStore } from "./cultivation";
import { useDongfuStore } from "./dongfu";
import { useResourcesStore } from "./resources";
import { useQuestsStore } from "./quests";
import { useEndgameStore } from "./endgame";
import { useGameStore } from "./game";
import { gameNow } from "@/core/enginePause";
import { birthMajorFloor, craftGuaranteeCrafts } from "@/core/heritageEffects";
import { lifeThemeDef } from "@/data/lifeThemes";
import { liveRegionEvent, rollNewRegionEvent } from "@/core/regionEvent";
import { rng } from "@/utils/random";

/**
 * 道号至多八个字 —— `NAME_MAX` 的别名。
 *
 * 定义已挪到 `utils/nameLimit`(那里同时管构筑名、挑战书名、转世名号草稿 ——
 * 它们是同一件事的不同场合)。这里保留这个别名,因为第 37 轮建立的调用方
 * 已经在读它,再改一遍接口的收益不抵风险。
 */
export const PLAYER_NAME_MAX = NAME_MAX;

/**
 * 意图形状校验 —— 与 `breakthroughPrep` / `divination` 同一条口径:
 * 整块形状不对就作废,不把坏值放进消费侧。
 *
 * `sparks` / `responses` 的合法值取自数据层自己的名字表,不在这里另抄一份,
 * 否则数据加一种经历、修形就会把它当成坏值静默丢掉。
 */
const INTENT_SPARKS = new Set(Object.keys(SPARK_NAMES));
const INTENT_RESPONSES = new Set(Object.keys(RESPONSE_NAMES));

function intentShapeOk(raw: unknown): boolean {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const intent = raw as Record<string, unknown>;
  if (typeof intent.daoluId !== "string" || intent.daoluId.length === 0) return false;
  if (typeof intent.wish !== "string" || typeof intent.line !== "string") return false;
  const ripeness = intent.ripeness;
  const raised = intent.raised;
  if (typeof ripeness !== "number" || !Number.isFinite(ripeness) || ripeness < 0) return false;
  if (typeof raised !== "number" || !Number.isFinite(raised) || raised < 0) return false;
  if (typeof intent.settled !== "boolean") return false;
  if (
    !Array.isArray(intent.sparks) ||
    !intent.sparks.every((s) => typeof s === "string" && INTENT_SPARKS.has(s))
  )
    return false;
  if (
    !Array.isArray(intent.responses) ||
    !intent.responses.every((r) => typeof r === "string" && INTENT_RESPONSES.has(r))
  )
    return false;
  return true;
}

/**
 * 轮回世数上界 —— 只防派生值溢出，不改写玩法。
 *
 * 宿慧顶阶「百世老修」的门槛是 1100，旧档按每世 14 点折算，79 世即已到顶；
 * 取 1000（约 12.7 倍）作为可解释上限：既容纳任何可玩履历，也保证
 * `legacyInsightOf(count) = count × 14` 不会溢出成 Infinity（1e308 世曾让
 * 读档修形后的 insight 变 Infinity，整条宿慧/资质地板读数失真）。
 */
const MAX_REINCARNATION_COUNT = 1000;

/**
 * 灵根成长倍率的合法域（B58）。
 *
 * `rollLinggen` 的真实产出域是 `[0.6, 4.0]`（单根 40 资质 0.6；混沌满资质 4.0），
 * 而 `linggenGen.spec` 对随机产出的上界断言是 4.5。正常档的倍率一律落在这里，
 * 修形只在坏档域夹：`1e308` 会把 `computeFinalStats` 的修炼项顶成 Infinity
 * （软阈值之后仍约 5e307），`cultPerSec` 随即变 Infinity —— 面板读数与结算
 * （`gn(Infinity)` 归零）各说一套，修为永远不涨。
 */
const LINGGEN_GROWTH_MIN = 0.5;
const LINGGEN_GROWTH_MAX = 4.5;

/**
 * 读档宿慧的迁移信号 —— 「旧档补折算」只发生一次（B55）。
 *
 * `insightOnLoad` 把「字段已建但值为 0」也当成跨版本老档，按 `count × 14` 补账；
 * 坏档 `insight:-1` 首修被写成 0，二次读档就凭空多出 `count × 14` 宿慧（42/14000
 * 这类数）。但「字段缺失」在 store 这一层已经看不出来：持久化插件把缺栏深合并成
 * 默认值，旧档的 `insight` 与显式的 `insight: 0` 到达 sanitize 时一模一样。
 *
 * 故迁移信号落成一个持久化标记 `reincarnation.insightSettled`：第一次修形无论
 * 补没补账都把它置 true，此后读档只认「已决」——坏值（含被修成 0 的坏值）不再被
 * 二次补账；未决档里的 0 / 缺栏则仍按旧口径补一次，老玩家不掉档。
 */
function insightOnSave(raw: unknown, count: number, settled: boolean): number {
  const numeric = typeof raw === "number" && Number.isFinite(raw);
  if (numeric && (raw !== 0 || settled || count === 0)) return Math.max(0, raw);
  /*
   * 未决 + 旧档的 0 / 缺栏：按历世次数折一次。非数字 / 负数 / 非有限是坏值，
   * 归 0 且**不补账**（同一次修形里标记已落定，二次读档也补不出来）。
   */
  if (!settled && count > 0 && (raw === undefined || raw === 0)) return insightOnLoad(0, count);
  return 0;
}

/** 留白时的默认道号 —— 建号页承诺的就是这一个名字（只在本模块内用，故不导出） */
const DEFAULT_PLAYER_NAME = "无名散修";

export const usePlayerStore = defineStore(
  "player",
  () => {
    const inventory = useInventoryStore();
    const cultivation = useCultivationStore();
    const dongfu = useDongfuStore();
    const resources = useResourcesStore();
    const endgame = useEndgameStore();

    /*
     * 默认道号 —— 玩家留白不填时的落名（建号页那句「留白不填，便以『无名散修』入卷」）。
     * 提升到常量:读档 sanitize 与初始值两处都读它，免得两处各写一份字面量。
     */
    const name = ref(DEFAULT_PLAYER_NAME);
    const linggen = ref<LinggenProfile | null>(null);
    const major = ref(0);
    const sub = ref(0);
    const exp = ref<GNum>(gnZero());
    const age = ref(START_AGE);
    const lifespanBonusYears = ref(0);
    const titleId = ref<string | null>(null);
    const petId = ref<string | null>(null);
    const dead = ref(false);
    /**
     * 轮回(Phase 32.5 重构)。
     *
     * count 从此只是历史计数,不再承担成长职责;
     * insight(宿慧)才是分阶依据,lives 是历世履历,vow 是这一世立下的题。
     * 注意 insight 只存「过去发生过的事」(历世阅历 + 已达成的命题);
     * 由认知折算的那一份是现量,每次从 lore store 实时算(见 core/samsaraService.ts)。
     */
    const reincarnation = ref({
      count: 0,
      daoFruit: 0,
      talents: [] as string[],
      /** 宿命传承(ISS-302):跨世永久的能力位,随神魂不灭 */
      heritage: [] as string[],
      /**
       * 本世各传承效果已用掉几次(每世重置)。
       *
       * 「每世一次」类效果(渡劫豁免 / 失败保料 / 首炉必成)的用量账:跨世不带,
       * 故在 rebirth 里清空;落进存档是为了刷新页面不白嫖(见 sanitizeHeritageUses)。
       */
      heritageUses: {} as Record<string, number>,
      insight: 0,
      /**
       * 宿慧迁移是否已决（B55）。
       *
       * 缺栏老档的 `insight` 会被持久化插件补成 0，与「真的是 0」不可分辨；
       * 修形据这个标记决定「还要不要按历世次数补一次」，并在第一次修形后置 true。
       * 默认 false：旧档水合时拿到 false，于是补一次；此后永远不再补。
       */
      insightSettled: false,
      lives: [] as import("@/data/samsara").LifeRecord[],
      vow: null as import("@/data/samsara").LifeVow | null,
      /** 这一世签下的逆旅契(道果的第一个非效率出口);转世时清空 */
      trial: null as LifeTrialState | null,
      /**
       * 历世的关系履历(Phase 33.8)。
       *
       * 跨轮回**只留历史,不留人**:下一世不会自动带回同一个道侣,
       * 但「曾与谁走到哪一步」会记在这里,并成为宿缘重逢的依据
       */
      bonds: [] as import("@/core/daoluService").BondRecord[],
      /**
       * 历世到过的最远一境(见 core/peakRealm)。
       *
       * 与 `major` 是两件事:`major` 转世即折回起点,决定你**此刻能做什么**;
       * 这个数只增不减,只用来**读** —— 界域志上那一行因此说得出「曾至」。
       * 合并成一个字段就等于让门槛跟着历史放宽,那是另一套游戏。
       */
      peakMajor: 0,
    });

    /**
     * 这一世的关系(Phase 33.8)。
     *
     * 与 reincarnation.bonds 分开:那是历史,这是当下。
     * 转世时清空 —— 人不跨世继承
     */
    const bond = ref<import("@/core/daoluService").BondState | null>(null);

    // Phase 28 前期玩法状态
    const eventChains = ref<import("@/types").EventChainState>({}); // 奇遇连锁进度(链路实装见 RIL)
    const winStreak = ref(0); // 当前连胜数
    const lastCaveEventDay = ref(0); // 上次洞府巡游日期

    // Phase 30 区域镇压(每个区域独立统计)
    const regionStats = ref<Record<string, import("@/core/suppress").RegionStats>>({});
    const suppressedRegions = ref<string[]>([]);
    /**
     * 镇压资格(取得即永久,随世界记忆跨世保留)。
     *
     * 「镇压过就镇压过」:一旦对某地区域取得过绝对优势,此后随时可把它切回收益态,
     * 不必再打满二十场重新证明一遍。收益是否正在收取是另一件事(见 suppressedRegions)。
     */
    const suppressQualified = ref<string[]>([]);
    /** 镇压时间戳:区域 → 镇压开始的时刻(供复苏判定) */
    const suppressedSince = ref<Record<string, number>>({});

    // Phase 31 师承:凡界修行者的额外成长思想(跨世保留)
    const mentor = ref<import("@/data/mentors").MentorId | null>(null);

    // Phase 31 A2 区域动态事件(单区域内一次一个,自动过期)
    const regionEvent = ref<import("@/core/regionEvent").RegionEventState | null>(null);

    // Phase 31 S3 短期秘境(一次性内容容器,进行中状态)
    const secretRealm = ref<import("@/core/secretRealm").SecretRealmState | null>(null);

    /** Phase 34.3 问卦所得之卦(一世一时之象,过期自散;转世不带) */
    const divination = ref<import("@/core/divination").DivinationState | null>(null);

    /**
     * 突破准备(静坐/聚气丹)—— **付费的一次性加成必须存进档**。
     *
     * 原先它是 earlyGameService 的模块态:聚气丹花掉 80 灵石换来 +5%,
     * 玩家一刷新页面就没了 —— 顿悟/巡游丢状态无所谓(那是免费的提示),
     * 花钱买的一次性加成丢了就是吞了玩家的资源。
     */
    const breakthroughPrep = ref<import("@/core/earlyGameService").BreakthroughPrepState | null>(
      null,
    );

    /**
     * 上次顿悟的时刻 —— 这是**频次闸**,必须随档。
     *
     * 顿悟给悟道点(真货币),原先冷却挂在模块上:刷新一次页面冷却归零,
     * 变成「重开页面刷顿悟」。闸门跨世保留(它不是本世进度,是速率限制)。
     */
    const enlightenmentAt = ref(0);

    // Phase 31.1 机缘链:机缘选择记忆(取/弃),影响师承推荐与未来同类机缘
    const fortuneChoices = ref<Record<string, FortuneChoice>>({});

    // Phase 30.9 世界记忆
    /** 宿敌列表(同一敌人败我 ≥3 次) */
    const nemeses = ref<import("@/types").NemesisRecord[]>([]);
    /** 区域总胜场(供兴衰状态派生;regionStats 已有近似数据,但保持独立统计纯胜场) */
    const regionWins = ref<Record<string, number>>({});

    // ---------- 境界 ----------
    const realm = computed(() => realmDef(major.value));
    const realmName = computed(() => realmLabel(major.value, sub.value));
    const world = computed(() => worldOf(major.value));
    const worldName = computed(() => world.value.name);
    const subName = computed(() => SUB_NAMES[Math.min(sub.value, SUB_NAMES.length - 1)]!);
    const expReq = computed(() => expRequirement(major.value, sub.value));
    const expProgress = computed(() => progress(exp.value, expReq.value));
    const expFull = computed(() => gte(exp.value, expReq.value));
    /** 修为积余:越过当前突破需求的部分(卡境期间继续累积,突破时随境界带走) */
    const expOverflow = computed(() => subClamp(exp.value, expReq.value));
    const isMajorStep = computed(() => sub.value >= SUB_LEVELS - 1);
    const atMaxRealm = computed(() => major.value >= MAX_MAJOR && sub.value >= SUB_LEVELS - 1);

    // ---------- 属性汇总 ----------
    const talentMods = computed<StatMods[]>(() =>
      reincarnation.value.talents.map((id) => talentDef(id)?.mods ?? {}),
    );
    const titleMods = computed<StatMods>(() =>
      titleId.value ? (titleDef(titleId.value)?.mods ?? {}) : {},
    );
    const mentorMods = computed<StatMods>(() => {
      if (!mentor.value) return {};
      return mentorDef(mentor.value)?.mods ?? {};
    });
    const petMods = computed<StatMods>(() => {
      if (!petId.value) return {};
      // 灵兽园等级(beastMult)与「安抚灵兽」类 buff(beastPct)都放大灵兽效果;
      // buffMods 只依赖 cultivation 自身,不兜回本 computed,无循环
      const buffPct = 1 + modOf(cultivation.buffMods, "beastPct");
      const scaled: StatMods = {};
      // "这只灵兽带哪些词条"由库的伙伴系统回答(见 core/engineWorld 的 COMPANION_SYSTEM)
      const base = COMPANION_SYSTEM.modsOf(petId.value);
      for (const k in base) {
        const key = k as keyof StatMods;
        scaled[key] = (base[key] ?? 0) * dongfu.beastMult * buffPct;
      }
      return scaled;
    });

    /** 当天天时(Phase 31 A1)作为环境 mod 源并入最终属性:
     * 灵雨修炼/灵气、赤阳伤害、月蚀福缘/掉落、雷鸣攻伐/渡劫抗性 ——
     * 战斗/掉落/渡劫均读 finalStats.mods,故并入即可全链路生效,无需各自接线 */
    // 天时按本 store 的境界取 —— 不必让 weather 反过来读 player
    const weatherMods = computed<StatMods>(() => todayWeather(major.value).mods);

    /**
     * 在身之卦:与天时同法并入最终属性。
     * 卦是"此一时的时机",故走环境通道,不动根基数值;过期即散。
     *
     * 过期要随时间自散,故借修行时长(引擎每秒推进)作依赖 ——
     * 否则 computed 只会记住第一次算出的结果,卦会一直留在身上。
     */
    const activeDivination = computed(() => {
      // 读一次心跳:过期判定要随引擎推进被重新计算(见 engine 的 addPlayTime)
      void useGameStore().totalPlaySec;
      const state = divination.value;
      return state && state.expiresAt > gameNow() ? state : null;
    });
    const divinationMods = computed<StatMods>(() => {
      const state = activeDivination.value;
      if (!state) return {};
      const reading = readingFromState(state);
      return reading ? readingMods(reading) : {};
    });

    /**
     * 本世命格(紫微十二宫):由灵根与转世数确定性推出,不落状态、不耗时日。
     * 一世不变,转世重算 —— 与"一时之卦"分工明确。
     */
    const chart = computed(() => fateChart(fateSeed(linggen.value, reincarnation.value.count)));
    const fateModsValue = computed<StatMods>(() => fateMods(chart.value));
    /**
     * 已达成命题的永久战斗词条（第 525 轮）。
     *
     * 来源是 `reincarnation.lives` 里 `themeResult === "done"` 的那几世 ——
     * 与转世页「走到底过的题不再重复出现」那个 `done` 集合同一个字段，不另存一份。
     */
    const themeModsValue = computed<StatMods>(() => themeLegacyMods(reincarnation.value.lives));

    const qiCapValue = computed(() => {
      // 聚灵阵(qiCapMult)与「修复阵法」类 buff(qiCapPct)都能抬高灵气上限
      const buffPct = 1 + modOf(cultivation.buffMods, "qiCapPct");
      return Math.floor(qiCap(major.value, sub.value) * dongfu.qiCapMult * buffPct);
    });
    const qiRich = computed(() => resources.qi >= qiCapValue.value * QI_RICH_THRESHOLD_RATIO);
    /** 灵气积余上限(标称容量 × 积余倍数):卡境期间灵气可存到此处 */
    const qiBankCapValue = computed(() => qiCapValue.value * QI_BANK_MULT);

    const finalStats = computed<FinalStats>(() =>
      computeFinalStats({
        major: major.value,
        sub: sub.value,
        linggenMult: linggen.value?.growthMult ?? 1,
        modSources: [
          inventory.equipMods,
          cultivation.gongfaMods,
          cultivation.buffMods,
          dongfu.buildingMods,
          dongfu.veinMods,
          titleMods.value,
          mentorMods.value,
          petMods.value,
          weatherMods.value,
          divinationMods.value,
          fateModsValue.value,
          themeModsValue.value,
          ...talentMods.value,
        ],
        // 名字与上面一一对应 —— 面板的「来源明细」直接读它们,不再另起一套说法
        sourceNames: [
          "装备",
          "功法",
          "丹药与增益",
          "洞府建筑",
          "灵脉",
          "称号",
          "师承",
          "灵兽",
          "天时",
          "在身之卦",
          "命格",
          "本世命题",
          ...reincarnation.value.talents.map((id) => `天赋·${talentDef(id)?.name ?? id}`),
        ],
        /** 凡界的平铺三维:**装备给的攻防血就是从这里进来的**(见 core/statsCalc) */
        equipFlats: inventory.equipFlats,
        daoFruit: reincarnation.value.daoFruit,
        qiRich: qiRich.value,
      }),
    );

    /**
     * 写照/画像用的「长期」属性:只含转世恒定源(装备/功法/洞府/灵脉/称号/师承/灵兽/命格/天赋),
     * 排除 buff/天时/在身之卦 等瞬态 —— 免得写照「流派」被一卦或一日天时顶起又回落
     * (写照自称「历史归纳」,不该随瞬态进进出出)。
     */
    const permanentMods = computed<StatMods>(() =>
      mergeMods([
        inventory.equipMods,
        cultivation.gongfaMods,
        dongfu.buildingMods,
        dongfu.veinMods,
        titleMods.value,
        mentorMods.value,
        petMods.value,
        fateModsValue.value,
        ...talentMods.value,
      ]),
    );

    /**
     * 天界口径属性(Phase 33.3)——凡界装备照常计入天界。
     *
     * 器魂是**叠加**上去的一层,不替换凡器:equipMods(凡界装备)与 soulMods(器魂)各自
     * 独立成源一并纳入(见下方 modSources),同键按 mergeModsDetailed 递减 —— 凝了器魂
     * 不抹凡器,未凝也不「压到器魂容量」。曾有一度「二选一 / forgeSoul 兜底 / 压容量」
     * 的旧口径,Phase 33 已是加性;此处与实现对齐,不再提废弃名词。
     *
     * 功法、洞府、称号、师承、灵兽、天赋皆属修士自身之道,不受此约束
     */
    const celestialStats = computed<FinalStats>(() => {
      return computeFinalStats({
        major: major.value,
        sub: sub.value,
        linggenMult: linggen.value?.growthMult ?? 1,
        modSources: [
          /**
           * 天界这一侧:**凡界装备照常作数**(词条与平铺三维都算),器魂是**叠加**上去的。
           *
           * 从前这里是二选一:凝了器魂就用器魂替换掉凡器,没凝就把凡器词条压到容量。
           * 那套做法把玩家在天界的绝对强度抹平了 —— 一身神品与一身凡品打同一个守关者,
           * 结果一模一样,基础属性在天界等于不存在。
           *
           * 现在改回来:攻防血到哪儿都是最核心的属性,一切额外判定都**建立在它之上**
           * (天界的差别落在敌人一侧:道之理解会看破你的厚度,境界压制会对低境者增伤 ——
           * 见 core/gauntlet.celestialJudgement)。
           */
          inventory.equipMods,
          endgame.activeSouls.length > 0 ? endgame.soulMods : {},
          cultivation.gongfaMods,
          cultivation.buffMods,
          dongfu.buildingMods,
          dongfu.veinMods,
          titleMods.value,
          mentorMods.value,
          petMods.value,
          weatherMods.value,
          divinationMods.value,
          fateModsValue.value,
          themeModsValue.value,
          ...talentMods.value,
        ],
        sourceNames: [
          "凡界装备",
          "器魂",
          "功法",
          "丹药与增益",
          "洞府建筑",
          "灵脉",
          "称号",
          "师承",
          "灵兽",
          "天时",
          "在身之卦",
          "命格",
          "本世命题",
          ...reincarnation.value.talents.map((id) => `天赋·${talentDef(id)?.name ?? id}`),
        ],
        /** 平铺三维也照常作数:它就是「基础属性」本身 */
        equipFlats: inventory.equipFlats,
        daoFruit: reincarnation.value.daoFruit,
        qiRich: qiRich.value,
      });
    });

    /** 修为增速(每秒) */
    const cultPerSec = computed(
      () =>
        baseCultPerSec(major.value, sub.value) *
        Math.max(0.05, 1 + modOf(finalStats.value.mods, "cultivationSpeed")),
    );
    const qiRegenPerSec = computed(
      () => baseQiRegen(major.value) * Math.max(0.05, 1 + modOf(finalStats.value.mods, "qiRegen")),
    );

    // ---------- 寿元 ----------
    const lifespanMax = computed(() => {
      const base = realm.value.lifespanYears;
      return Math.floor(
        base * (1 + modOf(finalStats.value.mods, "lifespanPct")) + lifespanBonusYears.value,
      );
    });
    const lifespanRatio = computed(() =>
      Math.max(0, 1 - age.value / Math.max(1, lifespanMax.value)),
    );

    // ---------- 动作 ----------
    function initCharacter(newName: string, profile: LinggenProfile): void {
      name.value = newName;
      linggen.value = profile;
      major.value = 0;
      sub.value = 0;
      exp.value = gnZero();
      age.value = START_AGE;
      lifespanBonusYears.value = 0;
      dead.value = false;
    }

    /**
     * 增加修为 —— **不封顶**。
     *
     * 修为是可累积的:卡在某一境(等突破、等灵气、渡劫失败)时,修为仍继续增长,
     * 越过当前需求的部分存为「积余」。突破成功时只扣去当时的那一份需求,
     * 积余带入下一境 —— 等待因此不是浪费,而是把后面的指数级开销先垫上。
     */
    function gainExp(v: GNum): void {
      exp.value = add(exp.value, v);
    }

    function loseExpPct(pct: number): void {
      exp.value = subClamp(exp.value, mulN(exp.value, pct));
    }

    function advanceRealm(): void {
      // 先记下「刚走完的这一境」的需求:突破只该扣这一份,积余随境界带走
      const spent = expReq.value;
      if (isMajorStep.value) {
        if (major.value < MAX_MAJOR) {
          major.value += 1;
          sub.value = 0;
        }
      } else {
        sub.value += 1;
      }
      exp.value = subClamp(exp.value, spent);
      notePeak();
    }

    /**
     * 记一笔「历世到过这里」(见 core/peakRealm)。
     *
     * 在 `advanceRealm` 里顺手记,而不是让突破那侧另调一次:境界只在这一处上去,
     * 两个调用点就是两本账 —— 迟早有一处忘了记,而界域志会安静地少一行。
     */
    function notePeak(): void {
      const next = notePeakMajor(reincarnation.value.peakMajor, major.value);
      if (!next.raised) return;
      reincarnation.value = { ...reincarnation.value, peakMajor: next.peak };
    }

    /**
     * 年岁与寿元:只拒**非有限值**,不拒符号 ——
     * 年岁来自 tick 的 dt(已在上游夹过),寿元来自丹与际遇(调用方保证为正)。
     * 但坏档或上游算错时,一次 NaN 就会把这两条永久污染:age 变 NaN 后「寿元将尽」
     * 永远不成立、也不会再老;lifespanBonusYears 变 NaN 则面板与判定一起失真。
     */
    function addAge(years: number): void {
      if (!Number.isFinite(years)) return;
      age.value += years;
    }

    function addLifespan(years: number): void {
      if (!Number.isFinite(years)) return;
      lifespanBonusYears.value += years;
    }

    /**
     * 改道号/名号(非建号流程专用;转世重拟名号用)。
     *
     * 裁到 `PLAYER_NAME_MAX` —— 这是公开接口,不能指望每个调用方都记得先裁。
     * 全空白时保留原名(不存空串):顶栏那行是每一页都看得见的,空名字等于一片空白。
     */
    function setName(newName: string): void {
      const trimmed = newName.trim();
      if (!trimmed) return;
      name.value = trimmed.slice(0, PLAYER_NAME_MAX);
    }

    function setTitle(id: string | null): void {
      titleId.value = id;
    }

    /**
     * 灵兽槽的拥有凭据:`quests.collections.pet`。`sanitize` 与 `setPet` 共用这一处。
     *
     * 三态而不是布尔:收录表**缺栏**(undefined)是极老档 —— 那时还没有收录表，
     * 不替玩家做主(放行);整栏坏形状(非对象 / pet 非数组)按「未拥有」读，
     * 与 sanitize 原来的清空口径一致。目录里没有的 id 由调用方先过 `petDef`。
     */
    function petOwnedState(id: string): boolean | null {
      const raw: unknown = useQuestsStore().collections;
      if (raw === undefined) return null;
      const ownedPet =
        raw && typeof raw === "object" && !Array.isArray(raw)
          ? (raw as { pet?: unknown }).pet
          : null;
      if (ownedPet === undefined) return null;
      return asStringArray(ownedPet).includes(id);
    }

    /**
     * 唤来 / 暂别灵兽;返回 null 表示已生效，否则是拒绝原因。
     *
     * 与 sanitize 同一道拥有性守卫(B82):`quests.collections.pet` 才是拥有凭据。
     * 从前这里直写 petId，越权/坏档直写进来的 id 能白拿灵兽词条与性格，
     * 直到下一次读档 sanitize 才被清掉 —— 中间那一整局都是白拿。
     *
     * 事件发放的顺序必须是**先 collect 再 setPet**(见 core/eventEngine)：
     * 收进收录表才算结缘。收录表缺栏的极老档放行(与 sanitize 同一口径，
     * 不替老档做决定)。暂别永远放行 —— 置空不需要拥有凭据。
     */
    function setPet(id: string | null): string | null {
      if (id === null) {
        petId.value = null;
        return null;
      }
      if (!petDef(id)) return "此间没有这只灵兽";
      if (petOwnedState(id) === false) return "尚未与它结缘 —— 先让它愿意追随你";
      petId.value = id;
      // 唤作伴便入册:灵兽册「相伴中/曾相伴」档从这里记(见 ui/codex 灵兽册)
      /*
       * 道历读数由本 store 给(第几世 + 这一世活到几岁),quests 不必再读 player。
       *
       * **调 `codexMomentOfPlayer` 而不是手写一份**:那个函数是"第几世·几岁"的
       * 唯一定义处,手抄一遍等于埋一个分叉点 —— 它哪天改了算法(比如给寿命加个
       * 上限),这里不会跟着变,而两处的读数从此不一致。
       */
      useQuestsStore().recordPetCompanion(id, codexMomentOfPlayer(usePlayerStore()));
      return null;
    }

    function addTalent(id: string): void {
      if (!reincarnation.value.talents.includes(id)) {
        reincarnation.value = {
          ...reincarnation.value,
          talents: [...reincarnation.value.talents, id],
        };
      }
    }

    /** 宿命传承(ISS-302):永久持有,跨世不清零。重复锻造会被忽略 */
    function addHeritage(id: string): void {
      if (!reincarnation.value.heritage.includes(id)) {
        reincarnation.value = {
          ...reincarnation.value,
          heritage: [...reincarnation.value.heritage, id],
        };
      }
    }

    /**
     * 消耗一次「每世一次」的传承效果(渡劫豁免 / 失败保料 / 首炉必成)。
     *
     * 只在**持有该传承、且本世还没用满**时返回 true 并记账 —— 调用方据此决定
     * 「这一下要不要照常结算损失」;返回 false 就照旧。
     */
    function consumeHeritageUse(id: string, max = 1): boolean {
      if (!reincarnation.value.heritage.includes(id)) return false;
      const used = reincarnation.value.heritageUses[id] ?? 0;
      if (used >= max) return false;
      reincarnation.value = {
        ...reincarnation.value,
        heritageUses: { ...reincarnation.value.heritageUses, [id]: used + 1 },
      };
      return true;
    }

    /**
     * 形状修复:本世命题只保留「认得的题 + 完整快照 + 布尔破题」。
     *
     * `vow.base` 是 `vowProgress` 做「本世增量」的基准；缺它时 `deltaSince` 会收到
     * `undefined` 的 base 对象、当场抛 `reading '<counter>'`，转世准备与历世页一起崩
     * （见 2026-12 反例搜猎 F19）。缺 base / 题 id 认不出 / 快照不是有限非负数 ——
     * 与 `bond.intent`、`breakthroughPrep` 同一口径:整块作废，不猜。
     */
    function sanitizeVow(raw: unknown): LifeVow | null {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
      const v = raw as Partial<LifeVow> & { base?: unknown };
      if (typeof v.themeId !== "string" || !lifeThemeDef(v.themeId)) return null;
      if (!v.base || typeof v.base !== "object" || Array.isArray(v.base)) return null;
      const branchBase = v.baseBranches;
      const avengeBase = v.baseAvenged;
      if (
        (branchBase !== undefined && (!Number.isFinite(branchBase) || branchBase < 0)) ||
        (avengeBase !== undefined && (!Number.isFinite(avengeBase) || avengeBase < 0)) ||
        (v.broken !== undefined && typeof v.broken !== "boolean")
      ) {
        return null;
      }
      return {
        themeId: v.themeId,
        at: asFiniteNumber(v.at, 0, 0),
        base: asNumberRecord(v.base, 0) as LifeVow["base"],
        baseBranches: asFiniteNumber(branchBase, 0, 0),
        baseAvenged: asFiniteNumber(avengeBase, 0, 0),
        broken: v.broken === true,
      };
    }

    /**
     * 形状修复:本世逆旅契只保留「认得的契 + 可读的记账」。
     *
     * `reincarnation.trial` 在 `sanitize()` 里一直是 `r?.trial ?? null` —— 原样透传。
     * 而它同时是**是否已立契**的闸:认不出的 id(手改档 / 半损坏档 / 后续版本删改了
     * 契 id)在 `lifeTrialService` 里被当成"已签",于是 `canSignLifeTrial()` 全 false、
     * `signLifeTrial()` 只回一句「此生已有契在身」;而 `activeLifeTrial()` 又认不得,
     * 契的战斗规则一条也不生效。界面同屏写「可补契」、价签照印「N 道果」,按钮却全禁用
     * —— 道果的第一个出口整世锁死。
     *
     * 口径与 `bond.pendingEventId` / 幽灵 `titleId` / `heritage` 一致:认不得的 id
     * 不当作拥有凭据,整块作废(不补造一份"看起来签过"的契)。
     */
    function sanitizeLifeTrial(raw: unknown): LifeTrialState | null {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
      const t = raw as Partial<LifeTrialState>;
      if (typeof t.trialId !== "string" || !lifeTrialDef(t.trialId)) return null;
      return {
        trialId: t.trialId,
        at: asFiniteNumber(t.at, 0, 0),
        paid: asFiniteNumber(t.paid, 0, 0),
      };
    }

    /**
     * 形状修复:历世归档只保留「对象 + 世序可读」的记录,消费字段逐项修成形。
     *
     * `LegacyView` 的 `lifeRows` 先按 `index` 倒排、再逐行读 `themeId` / `realmLabel`;
     * `lifeFootprint` / `lifePace` / `lifeLinggenSpread` 与「行年」也从同一份归档取数。
     * 一个 null / 数字 / 数组元素就会让排序与回照在渲染期抛错 —— 判据见
     * `src/core/fuzz/legacyArchiveFuzz.spec.ts` 的 F26。
     *
     * 口径与 `sanitizeVow` 一致:坏的就丢,**不补造** —— 没有记过的世不会凭空多一行。
     */
    function sanitizeLives(raw: unknown): LifeRecord[] {
      if (!Array.isArray(raw)) return [];
      const out: LifeRecord[] = [];
      for (const value of raw) {
        if (!value || typeof value !== "object" || Array.isArray(value)) continue;
        const rec = value as Partial<LifeRecord>;
        if (!Number.isFinite(rec.index) || (rec.index as number) < 1) continue;
        out.push({
          index: Math.floor(rec.index as number),
          major: Math.max(0, Math.floor(asFiniteNumber(rec.major, 0))),
          realmLabel: typeof rec.realmLabel === "string" ? rec.realmLabel : "",
          age: Math.max(0, asFiniteNumber(rec.age, 0)),
          themeId: typeof rec.themeId === "string" ? rec.themeId : null,
          themeResult:
            rec.themeResult === "done" ||
            rec.themeResult === "unfinished" ||
            rec.themeResult === "broken"
              ? rec.themeResult
              : null,
          insight: Math.max(0, asFiniteNumber(rec.insight, 0)),
          trialId: typeof rec.trialId === "string" ? rec.trialId : null,
          ...(rec.linggen && typeof rec.linggen === "object" ? { linggen: rec.linggen } : {}),
          at: asFiniteNumber(rec.at, 0),
        });
      }
      return out;
    }

    /**
     * 形状修复:历世同行只留下「阶段 / 结局 / 人名都能读」的对象记录。
     *
     * 两处消费面:`BondDialog` 的「历世同行」逐行查 `STAGE_NAMES[r.stage]` 与
     * `ENDING_NAMES[r.ending]`;`core/daoluService.destinedCandidate` 在历练的宿缘分支
     * 里 `history.filter(r => stageIndex(r.stage))`。null / 未知阶段会让这两处在渲染
     * 或战斗里抛错 —— 丢坏记录,不替她编一段同行（判据 F27）。
     */
    function sanitizeBonds(raw: unknown): import("@/core/daoluService").BondRecord[] {
      if (!Array.isArray(raw)) return [];
      const out: import("@/core/daoluService").BondRecord[] = [];
      for (const value of raw) {
        if (!value || typeof value !== "object" || Array.isArray(value)) continue;
        const rec = value as Partial<import("@/core/daoluService").BondRecord>;
        if (typeof rec.daoluId !== "string") continue;
        if (!(STAGE_ORDER as readonly string[]).includes(rec.stage as string)) continue;
        if (
          typeof rec.ending !== "string" ||
          !Object.prototype.hasOwnProperty.call(ENDING_NAMES, rec.ending)
        ) {
          continue;
        }
        out.push({
          daoluId: rec.daoluId,
          name: typeof rec.name === "string" ? rec.name : "",
          stage: rec.stage as import("@/core/daoluService").BondRecord["stage"],
          ending: rec.ending as import("@/core/daoluService").BondRecord["ending"],
          shared: Math.max(0, Math.floor(asFiniteNumber(rec.shared, 0))),
        });
      }
      return out;
    }

    /** 形状修复:传承用量只保留「认识的 id + 正整数次」 */
    function sanitizeHeritageUses(raw: unknown): Record<string, number> {
      const src = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
      const out: Record<string, number> = {};
      for (const [id, n] of Object.entries(src)) {
        if (!heritageDef(id)) continue;
        /*
         * 只认真正的有限数字 —— **不许用 `Number(n)`**。
         *
         * 坏档/手改档可以把 own `{"toString":null}` 写成某一门传承的用量；`Number()`
         * 对它会抛 `TypeError: Cannot convert object to primitive value`。player 是
         * `sanitizeOfflineInputs()` 的**第一站**，这一抛不是「少修一个字段」：
         * 整站被 try/catch 跳过，后面的 linggen / nemeses / regionStats 全保留坏形状
         * （与 F69 的 market 裸 `Number` 同一形状；F71）。
         *
         * 字符串数字仍按旧口径接受（历史档常把计数写成 "7"）；对象/数组/布尔等
         * 非原始数字一律视为未使用并丢键。正整数按各传承上限钳；先取整再判 > 0，
         * 避免 0.5 这种值首修留下 0 键、二次修才删的漂移（B57 同一形状）。
         */
        const numeric =
          typeof n === "number" ? n : typeof n === "string" && n.trim() !== "" ? Number(n) : NaN;
        const v = Math.floor(asFiniteNumber(numeric, 0, 0));
        // 按各传承上限钳(丹心 3 炉、其余每世一次):毁档超限可永久锁死保底,须自愈归位
        const max = craftGuaranteeCrafts([id as HeritageId]) || 1;
        if (v > 0) out[id] = Math.min(v, max);
      }
      return out;
    }

    /**
     * 凝出道果。
     *
     * 与 spendDaoFruit 对称:非有限值(坏档、上游算错)一律不写 —— 一旦把 NaN 加进余额,
     * 此后所有「余额 < 价」与「余额 - 价」都会失效,直到下次读档被 sanitize 修回来。
     */
    function addDaoFruit(n: number): void {
      if (!Number.isFinite(n) || n <= 0) return;
      reincarnation.value = { ...reincarnation.value, daoFruit: reincarnation.value.daoFruit + n };
    }

    /**
     * 花掉道果。
     *
     * 余额**真的减少** —— 不是记一笔「已花费」了事。
     * 道果此前只进不出,任何固定定价终将被无上限的余额淹没(见 core/fruitOutlets.ts),
     * 所以出口必须让余额下降,「积累 → 判断 → 花费」才成立
     *
     * @returns 余额不足时返回 false,不做任何改动
     */
    function spendDaoFruit(n: number): boolean {
      if (!(n > 0) || reincarnation.value.daoFruit < n) return false;
      reincarnation.value = { ...reincarnation.value, daoFruit: reincarnation.value.daoFruit - n };
      return true;
    }

    /** 签下这一世的逆旅契(null 为解除) */
    function setLifeTrial(trial: import("@/data/lifeTrials").LifeTrialState | null): void {
      reincarnation.value = { ...reincarnation.value, trial };
    }

    function setBond(b: import("@/core/daoluService").BondState | null): void {
      // 老存档的 bond 可能缺 34.0 新增的机会点字段,补默认值
      bond.value = b
        ? {
            ...b,
            doneEvents: b.doneEvents ?? [],
            opportunities: b.opportunities ?? 0,
            nextEventAt: b.nextEventAt ?? 0,
            pendingEventId: b.pendingEventId ?? null,
            lastKind: b.lastKind ?? null,
          }
        : null;
    }

    /** 把一世的关系结局记入履历(只记事,不给任何资源) */
    function recordBond(r: import("@/core/daoluService").BondRecord): void {
      reincarnation.value = { ...reincarnation.value, bonds: [...reincarnation.value.bonds, r] };
    }

    /** 记入宿慧(历世阅历与达成的命题都走这里) */
    function addInsight(n: number): void {
      if (!(n > 0)) return;
      reincarnation.value = { ...reincarnation.value, insight: reincarnation.value.insight + n };
    }

    /** 立下这一世的题(null 为不立题) */
    function setVow(vow: import("@/data/samsara").LifeVow | null): void {
      reincarnation.value = { ...reincarnation.value, vow };
    }

    /** 破题:犯了忌讳。不扣任何东西,只是这一世的话没说到底 */
    function breakVow(): void {
      const cur = reincarnation.value.vow;
      if (!cur || cur.broken) return;
      reincarnation.value = { ...reincarnation.value, vow: { ...cur, broken: true } };
    }

    /** 归档一世履历 */
    function recordLife(rec: import("@/data/samsara").LifeRecord): void {
      reincarnation.value = { ...reincarnation.value, lives: [...reincarnation.value.lives, rec] };
    }

    function markDead(): void {
      dead.value = true;
    }

    /** 转世重置(保留天赋/道果/转世次数) */
    function rebirth(newLinggen: LinggenProfile): void {
      reincarnation.value = {
        ...reincarnation.value,
        count: reincarnation.value.count + 1,
        heritageUses: {},
      };
      linggen.value = newLinggen;
      major.value = birthMajorFloor(reincarnation.value.heritage);
      sub.value = 0;
      exp.value = gnZero();
      age.value = START_AGE;
      lifespanBonusYears.value = 0;
      dead.value = false;
      // 新的一世:本世进程全部清零。
      // 连胜/当日巡游属于「这一世」的当下进度;秘境是进行中的一次性内容
      // (其门槛 minMajor≥3 本就是境界限制,新世 major=0 理应推倒重来)。
      // 保留跨世:镇压/区域兴衰(「成长改变世界」的世界记忆,见 DEC-003)、
      // 机缘选择记忆(fortuneChoices,「世界记得你的选择」)、奇缘(eventChains)
      winStreak.value = 0;
      lastCaveEventDay.value = 0;
      secretRealm.value = null;
      regionEvent.value = null;
      // 卦是此一时的时机,不是"我是谁":转世即散
      divination.value = null;
      // 突破准备也随这一世散去(下一世要重新备)
      breakthroughPrep.value = null;
      // 外物随皮囊散去:灵兽、洞府建筑、灵脉投资都是「我拥有多少」,不是「我是谁」
      petId.value = null;
      dongfu.resetForRebirth();
      // 镇压权益同样随皮囊散去(妖气复聚):旧世压下的远境(多为高阶)若跨世,
      // 新世炼气仍在按旧阶位派发高阶装备/灵石,数值当场爆炸(玩家实报
      // 「低境界刷低副本掉远超当前的装备」)。这属于「我拥有多少」而非「我是谁」;
      // 世界记忆(regionStats 战绩、区域兴衰)仍随神魂不灭,「世界记得你」的叙事不丢。
      // suppressQualified(永久资格令)也是经济权柄,不随世走 —— 否则新世一键把
      // 旧世高阶远境切回收益态,爆炸换个入口又回来。读档只修形状、不按境界反删:
      // 低境凭战力镇压高境是合法战果(见 sanitize)。
      suppressedRegions.value = [];
      suppressedSince.value = {};
      suppressQualified.value = [];
    }

    /**
     * 秘境仇敌快照的读档校验 —— 与 `sanitizeMarkReplay` / `sanitizeVoidWorld` 同一口径:
     * 消费侧读得下去才留,读不下去的整栏作废。
     *
     * 消费侧是 `secretLayerPreview` → `previewRngFor`(读 `attack.m` / `defense.m` /
     * `maxHp.m`)与 `fightSecretLayer` → `resolveCombat`(读 `skills` / `speed` /
     * `mods`)。作废是**已有的合法态**:`foe` 是可选字段,预览给「莫测」占位、
     * 实战用 `state.foe ?? secretLayerFoe(...)` 现掷。
     *
     * 此前只判 `foe !== undefined` 与 `"maxHp" in foe`:
     * - `foe: null` / 数字 / 字符串在 `in` 运算符上直接抛 TypeError,而 `player`
     *   是 `sanitizeOfflineInputs()` 的第一站 —— 一处抛错,后面 16 个 store 全部
     *   不修形,同一 try 里的 `settleOffline()` 也一并跳过(整段离线收益被存掉,F46);
     * - `typeof null === "object"`,所以 `attack: null` 之类的快照能过检被留下,
     *   历练页的秘境卡渲染期读 `foe.attack.m` 抛错;空 GNum(`{}`)过检后则被
     *   当成「无血无攻」的敌人,预览与实战都白判胜。
     */
    function foeShapeOk(raw: unknown): raw is CombatantSnap {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
      const foe = raw as Partial<CombatantSnap>;
      const gnumOk = (v: unknown): boolean => {
        if (!v || typeof v !== "object") return false;
        const shaped = v as { m?: unknown; e?: unknown };
        return (
          typeof shaped.m === "number" &&
          Number.isFinite(shaped.m) &&
          typeof shaped.e === "number" &&
          Number.isFinite(shaped.e)
        );
      };
      return (
        typeof foe.name === "string" &&
        gnumOk(foe.attack) &&
        gnumOk(foe.defense) &&
        gnumOk(foe.maxHp) &&
        typeof foe.speed === "number" &&
        Number.isFinite(foe.speed) &&
        !!foe.mods &&
        typeof foe.mods === "object" &&
        !Array.isArray(foe.mods) &&
        Array.isArray(foe.skills) &&
        foe.skills.every((skill) => !!skill && typeof skill === "object")
      );
    }

    /** 存档修复 */
    function sanitize(): void {
      /*
       * 道号 —— `sanitize()` 修了十几个字段，唯独没修它。
       *
       * 坏档里塞一个 `name: 12345`，顶栏就照原样印出「玄一 12345 炼气·一层」；
       * 对象会印成 `[object Object]`，超长串会把顶栏顶穿（`setName` 裁到
       * `PLAYER_NAME_MAX`，而读档这条路不裁）。
       *
       * 与其余字段同一条判据:坏值回落到**默认道号**而不是空串 ——
       * 空串会让顶栏那一格塌掉，而「不是名字的东西」比「一眼看出没起名」更糟。
       */
      {
        const raw: unknown = name.value;
        const text = typeof raw === "string" ? raw.trim() : "";
        name.value = text ? text.slice(0, PLAYER_NAME_MAX) : DEFAULT_PLAYER_NAME;
      }
      /*
       * 修为是累计量，负值不是「欠修为」而是坏值（B53）：负尾数归零，正常档的
       * 正 GNum 经 gn 归一后逐字段不变。寿元同理 —— 负数会让「油尽灯枯」判定
       * 提前；非有限值仍回出生年龄（既有口径，坏档不应从负岁数开始）。
       */
      const fixedExp = gn(exp.value);
      exp.value = fixedExp.m < 0 ? gnZero() : fixedExp;
      if (Number.isFinite(age.value)) age.value = Math.max(0, age.value);
      else age.value = START_AGE;
      /*
       * 境界只从下界兜,不上限会怎样:手改档/旧 bug 把 major 推过 MAX_MAJOR,下游
       * qiCap/expReq/power 全按它 powN 指数化 → Infinity → 战斗双方 hp 变 NaN、
       * 突破被「已至大道尽头」软锁。sanitize 既要防负数,也要把越界夹回合法区间。
       *
       * 还必须是整数:境界号是 `REALMS` / `SUB_NAMES` 的下标,0.5 会让
       * `realmDef(0.5)` 取到 undefined —— 顶栏、人物页、修炼页读
       * `realm.name` / `layers` 时当场抛 TypeError。写入口只写整数,故这是
       * 坏档/手改档才走得到的路（与 `reincarnation.count` 同一条取整口径）。
       */
      major.value = Number.isFinite(major.value)
        ? Math.min(MAX_MAJOR, Math.max(0, Math.floor(major.value)))
        : 0;
      sub.value = Number.isFinite(sub.value)
        ? Math.min(SUB_LEVELS - 1, Math.max(0, Math.floor(sub.value)))
        : 0;
      // 寿元加算:lifespanMax = floor(base×(1+pct) + 此栏),写坏(字符串/NaN)会让它变 NaN,
      // 而引擎死亡判据 `age < lifespanMax` 恒为 false → 下一拍即「油尽灯枯」。坏档必死,必须修回
      lifespanBonusYears.value = asFiniteNumber(lifespanBonusYears.value, 0);
      // Phase 32.5:旧存档没有宿慧/履历/命题三项,按转世次数折算补齐,不让老玩家凭空掉档
      const r = reincarnation.value;
      /*
       * 世数只增不减，但坏档能把 1e308 写进来：`insightOnLoad` 会按
       * `count × 14` 折出 Infinity，宿慧阶段与资质地板从此全是无穷读数。
       * 修成有限非负整数并夹到可解释上限（见 MAX_REINCARNATION_COUNT）。
       */
      const count = Number.isFinite(r?.count)
        ? Math.min(MAX_REINCARNATION_COUNT, Math.max(0, Math.floor(r!.count)))
        : 0;
      // 旧存档没有卦象一栏(Phase 34.3);形状不对的直接作废,不让坏数据进属性汇总
      if (divination.value) {
        const d = divination.value;
        const ok =
          Array.isArray(d.lines) &&
          d.lines.length === 6 &&
          Array.isArray(d.changingAt) &&
          typeof d.expiresAt === "number" &&
          !!readingFromState(d);
        // 已过期的卦是死纪录:computed 只把它藏起,但 shiftTimedState 仍会一次次给它的
        // expiresAt 加时间(移而不崩)。sanitize 直接把过期卦作废,清掉陈态再走。
        if (!ok || d.expiresAt <= gameNow()) divination.value = null;
      }
      // 旧存档没有突破准备一栏(Phase 34.6);形状不对的直接作废
      if (breakthroughPrep.value) {
        const p = breakthroughPrep.value;
        const ok =
          Number.isFinite(p.bonus) &&
          Number.isFinite(p.readyAt) &&
          (p.kind === "meditate" || p.kind === "pill");
        if (!ok) breakthroughPrep.value = null;
      }
      // 旧存档没有顿悟冷却一栏(Phase 34.6):0 = 从未顿悟,合法
      if (!Number.isFinite(enlightenmentAt.value) || enlightenmentAt.value < 0)
        enlightenmentAt.value = 0;
      /**
       * 秘境状态修形(Phase 34.9):它现在真的会进档(以前是进不去的骨架)。
       * 层数越界会让「第 99 层」直接结算通关,携带气血越界会把战斗开局算成 NaN —— 故逐项夹回。
       */
      if (secretRealm.value) {
        const sr = secretRealm.value;
        const known = SECRET_REALMS.some((r) => r.id === sr.realmId);
        if (!known) {
          secretRealm.value = null;
        } else {
          // 已掷定敌人原样保留(预览==实战须同源,往返不裂);缺/坏则不补——
          // 战时兜底现掷,这里不留死值(校验见 foeShapeOk)。
          const { foe } = sr;
          const foeOk = foeShapeOk(foe);
          secretRealm.value = {
            realmId: sr.realmId,
            enteredAt: asFiniteNumber(sr.enteredAt, Date.now(), 0),
            layer: Math.min(SECRET_LAYERS, Math.max(1, Math.floor(asFiniteNumber(sr.layer, 1, 1)))),
            wins: Math.floor(asFiniteNumber(sr.wins, 0, 0)),
            losses: Math.min(SECRET_MAX_LOSSES, Math.floor(asFiniteNumber(sr.losses, 0, 0))),
            spoils: asStringArray(sr.spoils),
            rules: asStringArray(sr.rules).filter((t) => SECRET_RULES.some((r) => r.text === t)),
            carriedHpPct: Math.min(1, asFiniteNumber(sr.carriedHpPct, 1, 0.05)),
            finished: sr.finished === true,
            foe: foeOk ? foe : undefined,
          };
        }
      }
      /**
       * 道侣状态修形(Phase 34.10):三维是 0~100 的钳制量(advanceBond 里夹过),
       * 但坏档能绕过写入口。若 trust 被改成 NaN,门槛判定(nextGateHint)与履历都会跟着算歪。
       *
       * 道侣态要么是一个完整对象，要么是「无道侣」的 null（B52）：
       * `bond:0` / `false` / `""` 过修形曾是原值：消费方一部分 `if (bond)` 守卫、
       * 一部分直接读 `bond.stage`，falsy 非对象正是「两种读法都成立」的坏形状。
       */
      bond.value = asObjectOrNull<import("@/core/daoluService").BondState>(bond.value);
      if (bond.value) {
        const b = bond.value;
        const known = DAOLU.some((d) => d.id === b.daoluId);
        if (!known) {
          bond.value = null;
        } else {
          const clamp100 = (v: unknown, fallback = 0): number =>
            Math.min(100, asFiniteNumber(v, fallback, 0));
          /*
           * 共同事件的指针只许指向真实存在的 id。
           *
           * `pendingEventId` 是道侣线的闸门：`offerBondEvent` 只看它非空就不再抽
           * 下一件（见 core/daoluService）。悬空 id（手改档、或后续版本删改了事件
           * id）会让「待决事件」既点不出来、又不让新事件进来 —— 这一世的道侣线
           * 静默停摆，界面上还落回「此刻没有未了之言」。
           * 同批把 doneEvents 也收成已知 id；未知 id 本身无害，但留着就是第二本账。
           */
          const knownEvent = (id: string): boolean => BOND_EVENTS.some((e) => e.id === id);
          const intentOk = intentShapeOk(b.intent);
          bond.value = {
            ...b,
            stage: STAGE_ORDER.includes(b.stage) ? b.stage : "met",
            fate: clamp100(b.fate),
            trust: clamp100(b.trust),
            accord: clamp100(b.accord),
            shared: Math.floor(asFiniteNumber(b.shared, 0, 0)),
            metAt: asFiniteNumber(b.metAt, Date.now(), 0),
            fallen: b.fallen === true,
            departed: b.departed === true,
            doneEvents: asStringArray(b.doneEvents).filter(knownEvent),
            opportunities: Math.floor(asFiniteNumber(b.opportunities, 0, 0)),
            nextEventAt: Math.floor(asFiniteNumber(b.nextEventAt, 0, 0)),
            pendingEventId:
              typeof b.pendingEventId === "string" && knownEvent(b.pendingEventId)
                ? b.pendingEventId
                : null,
            /*
             * 意图作废时，「她正等你回应」也必须一起清掉：否则下一枚合法意图
             * 被经历催生出来的瞬间就会被 `pendingIntent` 当成「已开口」，
             * 而 `speakIntent` 根本没跑过（raised=0）。
             */
            intentPending: intentOk && b.intentPending === true,
            /*
             * 意图结构复杂且由经历催生:形状不对就整块作废,让她重新酝酿。
             *
             * 此前只验了 `sparks` 是数组、`wish` 是字符串 —— `responses` 写成
             * null / 数字 / 字符串都能过检,而 `willSpeak` 与 `respondTo` 都直接
             * `intent.responses.filter(...)`:`speakIntent` 由 `maybeEncounter`
             * 在**每场历练战斗**后调用,一份可导入的坏档会让整段结算从那一行
             * 抛 TypeError(同 F12/F42 的「坏档打断一条链」家族)。
             *
             * 故按「形状不对整块作废」的既有口径把**全部字段**验一遍:
             * 宁可她重新酝酿,也不让坏值进消费侧。
             */
            intent: intentOk ? b.intent : null,
          };
        }
      }
      /**
       * 区域动态事件:它靠 endsAt 自己过期(currentRegionEvent 里比较)。
       * 坏了就有两种结果 —— endsAt=NaN 永不失效,或者负值当场失效,故按「认不出就清掉」处理。
       */
      if (regionEvent.value) {
        const ev = regionEvent.value;
        const regionOk = !!regionDef(ev.regionId);
        const endsAt = asFiniteNumber(ev.endsAt, 0, 0);
        if (!regionOk || endsAt <= 0) regionEvent.value = null;
        else regionEvent.value = { ...ev, endsAt };
      }
      /**
       * 镇压权益只做**形状修复**,不按当前境界反删。
       *
       * 低境界修士凭高战力镇压高境界地界是合法战果;读档若按 minRealm 过滤,
       * 玩家一刷新就会看到「镇压没了」。转世清空由 rebirth 负责,读档不能越权代做。
       */
      const knownRegionId = (id: unknown): id is string =>
        typeof id === "string" && regionDef(id) !== undefined;
      suppressedRegions.value = [
        ...new Set(asStringArray(suppressedRegions.value).filter(knownRegionId)),
      ];
      suppressQualified.value = [
        ...new Set(asStringArray(suppressQualified.value).filter(knownRegionId)),
      ];
      const rawSince =
        typeof suppressedSince.value === "object" && suppressedSince.value !== null
          ? suppressedSince.value
          : {};
      const knownSince = Object.fromEntries(
        Object.entries(rawSince)
          .filter(([id]) => knownRegionId(id))
          .map(([id, at]) => [id, asFiniteNumber(at, 0, 0)] as const)
          .filter(([, at]) => at > 0),
      );
      const suppressedAt = Date.now();
      for (const id of suppressedRegions.value) {
        // 旧档可能只存了「正在镇压」而没有起点。若就此放手,复聚判定会拿
        // 更早的战斗时间当钟,刷新一次便把镇压收走。缺起点时以本次读档为起点。
        if (!knownSince[id]) knownSince[id] = suppressedAt;
        if (!suppressQualified.value.includes(id)) suppressQualified.value.push(id);
      }
      suppressedSince.value = Object.fromEntries(
        Object.entries(knownSince).filter(([id]) => suppressedRegions.value.includes(id)),
      );
      reincarnation.value = {
        count,
        daoFruit: Number.isFinite(r?.daoFruit) ? Math.max(0, r.daoFruit) : 0,
        talents: Array.isArray(r?.talents)
          ? [...new Set(r.talents)].filter(
              (id): id is string => typeof id === "string" && !!talentDef(id),
            )
          : [],
        heritage: Array.isArray(r?.heritage)
          ? [...new Set(r.heritage)].filter(
              (id): id is string => typeof id === "string" && !!heritageDef(id),
            )
          : [],
        insight: insightOnSave(r?.insight, count, r?.insightSettled === true),
        // 第一次修形落定迁移信号：补过 / 判断过之后，二次读档不再补（B55）
        insightSettled: true,
        lives: sanitizeLives(r?.lives),
        vow: sanitizeVow(r?.vow),
        trial: sanitizeLifeTrial(r?.trial),
        bonds: sanitizeBonds(r?.bonds),
        heritageUses: sanitizeHeritageUses(r?.heritageUses),
        /*
         * 历世足迹:只增不减,且**不许低于当下这一境**。
         *
         * 老存档没有这一栏(读成 0),而玩家可能已经站在元婴上 —— 若就地补 0,
         * 界域志会把他此刻这一境说成「未至」。与 major 取大者,一次补齐。
         */
        peakMajor: Math.max(clampPeakMajor(r?.peakMajor), clampPeakMajor(major.value)),
      };
      /*
       * 灵兽槽：**存在**还不够，还得**已拥有**。与下面称号那条同一纪律 ——
       * `quests.collections.pet` 才是拥有凭据(发放事件先 collect 再 setPet)，
       * 而词条、性格、名号页、历练掉落都只信 petId:越权/坏档直写进来的 id 会
       * 白拿灵兽词条与性格(如金乌鸟 25% 攻击 + 疾行)，名号页还会同时出现
       * 「相伴:金乌鸟」与本行「??? 尚未结缘」。
       *
       * 收录表**缺栏**(undefined)视为极老档:那时还没有收录表，不替玩家丢伙伴。
       * 其余坏形状(整栏非对象 / pet 非数组)按「未拥有」清空 —— `asStringArray`
       * 负责把值归一，不在坏值上直接调方法。
       *
       * 顺序同称号那条:`sanitizeOfflineInputs()` 先 player 后 quests，此刻读到的
       * 还是存档原值，故不能用 store 上已经修好的形状。
       */
      // 拥有性口径与 `setPet` 共用 `petOwnedState`(缺栏老档放行)——
      // 两处各写一遍就会在坏形状上分叉。
      if (petId.value != null && (!petDef(petId.value) || petOwnedState(petId.value) === false))
        petId.value = null;
      // Ghost title: titleMods already fall back to {}, but the worn name
      // still shows and load/equip paths treat the id as real — wipe it.
      if (titleId.value != null && !titleDef(titleId.value)) titleId.value = null;
      // 佩戴未拥有的称号:结算仍把 mods 并入面板,名号页三态又锁死没有「卸下」——
      // 与幽灵 id 同纪律,把越权/坏档直写进来的 titleId 清掉,让「佩/藏/未」回到真实。
      //
      // 读的是**归一后的**拥有表:`sanitizeOfflineInputs()` 先跑 player、后跑 quests,
      // 此刻 titlesOwned 还是存档原值 —— 字符串的 includes 是子串匹配(把
      // `"ti_daozu"` 当成拥有凭据),对象 / null 则直接抛错、让整条修形链中断。
      if (
        titleId.value != null &&
        !asStringArray(useQuestsStore().titlesOwned).includes(titleId.value)
      )
        titleId.value = null;
      if (mentor.value != null && !mentorDef(mentor.value)) mentor.value = null;

      /*
       * 下面这些也是**落盘字段**，但 sanitize 长期只修了「会白屏的那一半」。
       *
       * importCorruption 已经接受 `player: null` 这类半损坏档（设计口径：接受、
       * 由本函数修成形）；storeResilience 又只断言「sanitize 跑得完、可 JSON
       * 序列化」，不检查字段是否修回。于是坏档/手改档把这些值带进来后：
       *   · linggen 无 roots → 事件元素条件 `.roots.some` 抛错；
       *   · nemeses / eventChains / regionStats 为 null → 历练页、奇缘榜、
       *     镇压进度下标抛错；nemeses 为 null 还会让 settleOffline 的败场记账抛错；
       *   · dead 为字符串 "false" → 真值，被当成已陨落；
       *   · winStreak / lastCaveEventDay 为串 → NaN 静默失效。
       * 修形口径与其余字段一致：坏值回到安全默认，不删玩家已得的记录。
       */
      const rawLinggen = linggen.value as LinggenProfile | null | undefined;
      if (rawLinggen === null || rawLinggen === undefined) {
        // 缺栏（旧档/坏档）与显式 null 同义：无灵根是合法中性态
        linggen.value = null;
      } else {
        const rawRoots = (rawLinggen as { roots?: unknown }).roots;
        if (!Array.isArray(rawRoots)) {
          linggen.value = null;
        } else {
          linggen.value = {
            roots: rawRoots.filter((r): r is SpiritRoot => {
              if (!r || typeof r !== "object") return false;
              const root = r as Partial<SpiritRoot>;
              /*
               * 元素必须是 `data/linggen` 登记过的 id —— 只判 string 不够:
               * 一份手改/导入档把 "bogus" 带进来后,人物页的 `ELEMENTS[root.element]`
               * 与渡劫预览的 `ELEMENT_AFFINITY[el]` 都取到 undefined,
               * 渲染/结算当场抛 TypeError。口径与 `ui/lifeLinggen.ts` 的
               * 「认不得的五行 id 只丢那一枚」、以及 `ui/elementGains.ts`
               * 的跳过一致:只清坏值,不改认得的那些。
               */
              return (
                typeof root.element === "string" &&
                Object.prototype.hasOwnProperty.call(ELEMENTS, root.element) &&
                typeof root.aptitude === "number" &&
                Number.isFinite(root.aptitude)
              );
            }),
            gradeName: typeof rawLinggen.gradeName === "string" ? rawLinggen.gradeName : "凡灵根",
            /*
             * 成长倍率只夹坏档域（B58）：正常灵根落在 [0.6,4.0]（`rollLinggen`），
             * `1e308` 会把 `cultPerSec` 顶成 Infinity —— 面板报无穷、结算归零。
             */
            growthMult: Number.isFinite(rawLinggen.growthMult)
              ? Math.min(LINGGEN_GROWTH_MAX, Math.max(LINGGEN_GROWTH_MIN, rawLinggen.growthMult))
              : 1,
          };
        }
      }
      dead.value = dead.value === true;
      const chains = asNumberRecord(eventChains.value);
      eventChains.value = Object.fromEntries(
        Object.entries(chains).map(([id, stage]) => [id, Math.floor(stage)] as const),
      );
      winStreak.value = Math.max(0, Math.floor(asFiniteNumber(winStreak.value, 0, 0)));
      lastCaveEventDay.value = Math.max(
        0,
        Math.floor(asFiniteNumber(lastCaveEventDay.value, 0, 0)),
      );
      const rawStats = asRecord<unknown>(regionStats.value);
      const nextStats: Record<string, import("@/core/suppress").RegionStats> = {};
      for (const [id, raw] of Object.entries(rawStats)) {
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
        const st = raw as Partial<import("@/core/suppress").RegionStats>;
        nextStats[id] = {
          totalFights: Math.floor(asFiniteNumber(st.totalFights, 0, 0)),
          avgRounds: asFiniteNumber(st.avgRounds, 0, 0),
          avgDamageTakenPct: Math.min(1, asFiniteNumber(st.avgDamageTakenPct, 0, 0)),
          consecutiveWins: Math.floor(asFiniteNumber(st.consecutiveWins, 0, 0)),
          lastUpdateAt: asFiniteNumber(st.lastUpdateAt, 0, 0),
        };
      }
      regionStats.value = nextStats;
      const choices = asRecord<unknown>(fortuneChoices.value);
      const nextChoices: Record<string, FortuneChoice> = {};
      for (const [id, v] of Object.entries(choices)) {
        if (v === "take" || v === "leave") nextChoices[id] = v;
      }
      fortuneChoices.value = nextChoices;
      nemeses.value = asArray<NemesisRecord>(nemeses.value, [], (raw) => {
        if (!raw || typeof raw !== "object") return false;
        const n = raw as Partial<NemesisRecord>;
        return (
          typeof n.enemyId === "string" &&
          typeof n.enemyName === "string" &&
          typeof n.regionId === "string" &&
          Number.isFinite(n.lossCount)
        );
      }).map((n) => ({
        enemyId: n.enemyId,
        enemyName: n.enemyName,
        regionId: n.regionId,
        lossCount: Math.max(1, Math.floor(n.lossCount)),
        ...(Number.isFinite(n.avengedAt) ? { avengedAt: n.avengedAt } : {}),
      }));
      regionWins.value = Object.fromEntries(
        Object.entries(asNumberRecord(regionWins.value, 0))
          .map(([id, n]) => [id, Math.floor(n)] as const)
          .filter(([, n]) => n > 0),
      );
    }

    // Phase 28 前期玩法动作
    /**
     * 奇缘进度 = 已走完的程数(0 未起,等于该链条长度即已了)。
     * 推进与断绝都只是"把它设到哪一程",故只留这一个写入口。
     */
    function setEventChain(chainId: string, stage: number): void {
      // 允许负值:断缘用负哨兵(见 chainProgressRows.broken),与正常推进的档位区分
      eventChains.value = { ...eventChains.value, [chainId]: Math.floor(stage) };
    }

    function incrementWinStreak(): void {
      winStreak.value += 1;
    }

    function resetWinStreak(): void {
      winStreak.value = 0;
    }

    function markCaveEventToday(day: number): void {
      lastCaveEventDay.value = day;
    }

    // Phase 30 区域镇压操作
    function updateRegionStats(
      regionId: string,
      win: boolean,
      rounds: number,
      damageTakenPct: number,
    ): void {
      const current = regionStats.value[regionId] ?? {
        consecutiveWins: 0,
        totalFights: 0,
        avgRounds: 0,
        avgDamageTakenPct: 0,
        lastUpdateAt: Date.now(),
      };

      const newStats = {
        consecutiveWins: win ? current.consecutiveWins + 1 : 0,
        totalFights: current.totalFights + 1,
        avgRounds: current.avgRounds * 0.7 + rounds * 0.3,
        avgDamageTakenPct: current.avgDamageTakenPct * 0.7 + damageTakenPct * 0.3,
        lastUpdateAt: Date.now(),
      };

      regionStats.value = { ...regionStats.value, [regionId]: newStats };
    }

    /**
     * Apply N identical wins in one write. EMA matches N calls of updateRegionStats:
     * avg' = avg * 0.7^n + x * (1 - 0.7^n). Also bumps regionWins (world memory).
     */
    function applyRegionWinBatch(
      regionId: string,
      n: number,
      rounds: number,
      damageTakenPct: number,
    ): void {
      const count = Math.floor(n);
      if (count <= 0) return;
      const current = regionStats.value[regionId] ?? {
        consecutiveWins: 0,
        totalFights: 0,
        avgRounds: 0,
        avgDamageTakenPct: 0,
        lastUpdateAt: Date.now(),
      };
      const decay = 0.7 ** count;
      regionStats.value = {
        ...regionStats.value,
        [regionId]: {
          consecutiveWins: current.consecutiveWins + count,
          totalFights: current.totalFights + count,
          avgRounds: current.avgRounds * decay + rounds * (1 - decay),
          avgDamageTakenPct: current.avgDamageTakenPct * decay + damageTakenPct * (1 - decay),
          lastUpdateAt: Date.now(),
        },
      };
      regionWins.value = {
        ...regionWins.value,
        [regionId]: (regionWins.value[regionId] ?? 0) + count,
      };
    }

    function suppressRegion(regionId: string): void {
      if (!suppressedRegions.value.includes(regionId)) {
        suppressedRegions.value = [...suppressedRegions.value, regionId];
        suppressedSince.value = { ...suppressedSince.value, [regionId]: Date.now() };
      }
    }

    /** 记下镇压资格(幂等) —— 资格一旦取得便不再失,故与收益开关分开存 */
    function markSuppressQualified(regionId: string): void {
      if (!suppressQualified.value.includes(regionId)) {
        suppressQualified.value = [...suppressQualified.value, regionId];
      }
    }

    function unsuppressRegion(regionId: string): void {
      suppressedRegions.value = suppressedRegions.value.filter((id) => id !== regionId);
      const next = { ...suppressedSince.value };
      delete next[regionId];
      suppressedSince.value = next;
      // 重置连胜计数
      if (regionStats.value[regionId]) {
        regionStats.value = {
          ...regionStats.value,
          [regionId]: { ...regionStats.value[regionId]!, consecutiveWins: 0 },
        };
      }
    }

    // ---------- Phase 30.9 世界记忆 ----------
    /** 记录一次净胜(用于区域兴衰的累计胜场) */
    function recordRegionWin(regionId: string): void {
      regionWins.value = { ...regionWins.value, [regionId]: (regionWins.value[regionId] ?? 0) + 1 };
    }

    /** 记录一条宿敌(由 worldMemory.recordLoss 提供) */
    function setNemeses(list: import("@/types").NemesisRecord[]): void {
      nemeses.value = list;
    }

    // ---------- Phase 31 师承 ----------
    /** 拜入师门(一经确立,不再更改;转世保留) */
    function adoptMentor(id: import("@/data/mentors").MentorId): void {
      if (mentor.value !== null) return;
      mentor.value = id;
    }

    // ---------- Phase 31 A2 区域事件 ----------
    function setRegionEvent(ev: import("@/core/regionEvent").RegionEventState | null): void {
      regionEvent.value = ev;
    }

    /**
     * 当前生效的区域事件(过期顺手清掉)—— 编排落在 store:
     * 「读自己的 state → 调 core 的纯函数 liveRegionEvent → 过期就写回 null」。
     * 判断本身在 core/regionEvent,本层只管状态怎么动。
     */
    function currentRegionEvent(
      regionId: string,
    ): import("@/core/regionEvent").RegionEventState | null {
      const cur = regionEvent.value;
      const live = liveRegionEvent(cur, regionId, gameNow());
      if (!live && cur && cur.regionId === regionId) regionEvent.value = null;
      return live;
    }

    /** 低频尝试为某区域生成一次事件(引擎周期调用);掷法在 core,写回在本层 */
    function rollRegionEvent(
      region: import("@/types").RegionDef,
    ): import("@/core/regionEvent").RegionEventState | null {
      const next = rollNewRegionEvent(region, gameNow(), regionEvent.value, rng);
      if (next) regionEvent.value = next;
      return next;
    }

    // ---------- Phase 31 S3 短期秘境 ----------
    function setSecretRealm(state: import("@/core/secretRealm").SecretRealmState | null): void {
      secretRealm.value = state;
    }

    // ---------- Phase 34.3 问卦 ----------
    function setDivination(state: import("@/core/divination").DivinationState | null): void {
      divination.value = state;
    }

    // ---------- Phase 28 突破准备 ----------
    function setBreakthroughPrep(
      state: import("@/core/earlyGameService").BreakthroughPrepState | null,
    ): void {
      breakthroughPrep.value = state;
    }

    function setEnlightenmentAt(t: number): void {
      enlightenmentAt.value = Number.isFinite(t) ? Math.max(0, t) : 0;
    }

    // ---------- Phase 31.1 机缘链 ----------
    function setFortuneChoices(choices: Record<string, FortuneChoice>): void {
      fortuneChoices.value = choices;
    }

    /**
     * Slide wall-clock timestamps that would otherwise expire during engine.pause.
     * Hexagram / region event / breakthrough sit / enlightenment cooldown.
     */
    function shiftTimedState(pausedMs: number): void {
      if (pausedMs <= 0) return;
      if (divination.value) {
        divination.value = {
          ...divination.value,
          expiresAt: divination.value.expiresAt + pausedMs,
        };
      }
      if (regionEvent.value) {
        regionEvent.value = { ...regionEvent.value, endsAt: regionEvent.value.endsAt + pausedMs };
      }
      if (breakthroughPrep.value) {
        breakthroughPrep.value = {
          ...breakthroughPrep.value,
          readyAt: breakthroughPrep.value.readyAt + pausedMs,
        };
      }
      if (enlightenmentAt.value > 0) enlightenmentAt.value += pausedMs;
      // Duration clocks (held time / revival / prosperity idle) use "since"
      // stamps. If they stay put, a pause eats revive hours and inflates 已守.
      const nextSince: Record<string, number> = {};
      for (const [id, at] of Object.entries(suppressedSince.value)) {
        nextSince[id] = typeof at === "number" && at > 0 ? at + pausedMs : at;
      }
      suppressedSince.value = nextSince;
      const nextStats: Record<string, (typeof regionStats.value)[string]> = {};
      for (const [id, st] of Object.entries(regionStats.value)) {
        nextStats[id] = {
          ...st,
          lastUpdateAt: st.lastUpdateAt > 0 ? st.lastUpdateAt + pausedMs : st.lastUpdateAt,
        };
      }
      regionStats.value = nextStats;
    }

    return {
      name,
      linggen,
      major,
      sub,
      exp,
      age,
      lifespanBonusYears,
      titleId,
      petId,
      dead,
      reincarnation,
      eventChains,
      winStreak,
      lastCaveEventDay,
      regionStats,
      suppressedRegions,
      suppressQualified,
      suppressedSince,
      nemeses,
      regionWins,
      mentor,
      regionEvent,
      secretRealm,
      divination,
      breakthroughPrep,
      enlightenmentAt,
      fortuneChoices,
      realm,
      realmName,
      world,
      worldName,
      subName,
      expReq,
      expProgress,
      expFull,
      expOverflow,
      isMajorStep,
      atMaxRealm,
      qiCapValue,
      qiBankCapValue,
      qiRich,
      finalStats,
      celestialStats,
      permanentMods,
      activeDivination,
      divinationMods,
      fateChart: chart,
      fateMods: fateModsValue,
      cultPerSec,
      qiRegenPerSec,
      lifespanMax,
      lifespanRatio,
      initCharacter,
      gainExp,
      loseExpPct,
      advanceRealm,
      notePeak,
      addAge,
      addLifespan,
      setTitle,
      setPet,
      addTalent,
      addHeritage,
      consumeHeritageUse,
      addDaoFruit,
      addInsight,
      bond,
      setBond,
      recordBond,
      spendDaoFruit,
      setLifeTrial,
      setVow,
      breakVow,
      recordLife,
      markDead,
      setName,
      rebirth,
      sanitize,
      setEventChain,
      incrementWinStreak,
      resetWinStreak,
      markCaveEventToday,
      updateRegionStats,
      applyRegionWinBatch,
      suppressRegion,
      unsuppressRegion,
      markSuppressQualified,
      recordRegionWin,
      setNemeses,
      adoptMentor,
      setRegionEvent,
      currentRegionEvent,
      rollRegionEvent,
      setSecretRealm,
      setDivination,
      setBreakthroughPrep,
      setEnlightenmentAt,
      setFortuneChoices,
      shiftTimedState,
    };
  },
  { persist: persistConfig("player") },
);

/**
 * 玩家 store 的实例类型 —— 本店的命名类型,消费者从本模块 import,
 * 不在调用处裸用 ReturnType<typeof usePlayerStore> 去拼。
 */
export type PlayerStore = ReturnType<typeof usePlayerStore>;
