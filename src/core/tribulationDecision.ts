/**
 * 天劫决策服务(Phase 32.0,32.1 口径统一)
 *
 * 从"堆成功率"变为"降低风险结构":
 *   - 劫型派生(境界 + 今日天时,确定性)
 *   - 准备度多维评估(首轮护持 / 恢复 / 抗性 / 爆发)
 *   - 风险识别(这套构筑面对此劫的短板)
 *   - 决策建议(给出信息,不给指令;保留"冲不冲")
 *
 * 词条→降级为工具(单一维度解法),不直接单点堆成功率。
 *
 * 口径纪律(32.1):本文件的度量函数是天劫数学的唯一来源。
 * UI 预览(buildTribulationPlan)与实际结算(breakthrough.runTribulation)
 * 必须调用同一批函数——凡是 UI 里算进星级的词条,结算里必须同样吃到,
 * 反之亦然。任何"前端显示一套、结算另一套"都属于欺骗玩家。
 */
import type { FinalStats, LinggenProfile, StatMods } from "@/types";
import { modOf } from "./statsCalc";
import {
  tribulationDef,
  TRIBULATIONS,
  type TribulationDef,
  type TribulationKind,
} from "@/data/tribulations";
import { NO_RELIEF, type TribulationRelief } from "@/data/linggenAffinity";
import { rootElements, tribulationRelief } from "./linggenAffinity";
import { todayWeather } from "./weather";
import {
  COMBAT_DEF_BASE,
  COMBAT_HP_BASE,
  TRIBULATION_BASE_WAVES,
  TRIBULATION_DIFFICULTY_CAP_MAJOR,
  TRIB_WORLD_STEP_STAT_FOLD,
  TRIB_DAMAGE_REDUCTION_CAP,
  TRIB_DEF_RESIST_CAP,
  TRIB_DEF_RESIST_PER_SURPLUS,
  TRIB_HP_GUARD_CAP,
  TRIB_HP_GUARD_PER_SURPLUS,
  TRIB_LOW_HP_REDUCTION_CAP,
  TRIB_LOW_HP_TRIGGER,
  TRIB_RESIST_CAP,
} from "@/data/constants";
import { realmScale, tribulationWaveDamage } from "./formulas";
import { isWorldEntry, MAX_MAJOR } from "@/data/realms";
import { mulberry32 } from "@/utils/random";
import { toNum } from "@/utils/gnum";

export interface TribulationPlan {
  kind: TribulationKind;
  def: TribulationDef;
  /** 劫名 + 一句话 */
  title: string;
  desc: string;
  /** 期望渡过率(0.25~0.95);仅作决策档输入,不对外显示为概率 */
  expectedRate: number;
  /** 四维准备度 0~3(差/中/良/优) */
  prep: {
    guard: number; // 首轮护持
    sustain: number; // 恢复
    resist: number; // 天劫抗性
    burst: number; // 爆发(应对短劫)
  };
  /** 风险点(人类可读) */
  risks: string[];
  /** 决策档:高风险 / 中等 / 可渡 / 稳渡 */
  verdict: "danger" | "hard" | "ok" | "easy";
  advice: string;
}

const VERDICT_LABEL: Record<TribulationPlan["verdict"], string> = {
  danger: "高风险",
  hard: "中等",
  ok: "可渡",
  easy: "稳渡",
};

export function verdictLabel(v: TribulationPlan["verdict"]): string {
  return VERDICT_LABEL[v];
}

/**
 * 派生本次劫型(境界 × 今日天时 → 确定性)。
 *
 * ## 天时必须**整串**参与派生
 *
 * 原来是:
 *
 * ```ts
 * const seed = targetMajor * 31 + (todayWeather(targetMajor).id.charCodeAt(0) - 96) * 7;
 * ```
 *
 * 只取了天时 id 的**第一个字符**。而 id 是按拼音起的,于是三对天时的首字母相同:
 *
 * ```text
 *   人间界   lingyu / leiming      → 'l'
 *   仙界     xianyu / xianjie      → 'x'
 *   神界     shenhui / shenwei     → 's'
 * ```
 *
 * 「首字母相同」在这里不是"概率上接近",而是**逐位相同**:种子的第一项一模一样,
 * 后面的 `mulberry32` 拿到同一个种子就吐出同一串数,劫型**恒等**。实测全表
 * 360 个天时对里 79 对(21.9%)落成同一个劫型 —— 等于这几对天时在「渡劫撞什么劫」
 * 这件事上从来没有区别,而 `desc` 把它们写成了不同的事。
 *
 * 第二个后果更扎心:`todayWeather` 的池子现在每一条都抽得到(见 `weather.ts` 的
 * `pickMortalWeather`),于是"天时"这条维度本该给渡劫带来真实的择日空间 ——
 * 而首字母哈希把它削掉了一截。
 *
 * ## 为什么是 FNV-1a 而不是"再乘一个大数"
 *
 * 任天堂式 `h * 31 + c` 这类多项式散列对本作够用,但它对"前缀相同、长度不同"的串
 * 仍然偏弱。FNV-1a 逐字符异或再乘,前缀相同的串在**第一个不同的字符**处分道,
 * 而且它在仓里已经有一份实现口径(`core/inscription` 的 `hashString`)——
 * 这里按同一个形状写,不引第二个散列族。
 *
 * 派生规则本身仍是**确定性的**:同一 (境界, 天时) 恒得同一劫型,
 * `heavenInsightPreview` 与「预览 === 结算」那几条判据的地基没有动。
 */
function weatherSeedOf(weatherId: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < weatherId.length; i += 1) {
    h = Math.imul(h ^ weatherId.charCodeAt(i), 0x01000193);
  }
  return h >>> 0;
}

/**
 * 32 位整数收尾（avalanche）。
 *
 * FNV-1a 的**中间**结果对高位敏感、对低位偏弱,而紧邻的输入（`lingyu` / `leiming`
 * 这类只差几个字符的串）异或进同一个境界数之后,低位的差异会被 `mulberry32` 的
 * 第一次取模吃掉。收尾一步把每一位都摊到全部 32 位上,分桶才真的均匀 ——
 * 实测 21 境 × 全池 117 个 (境界, 天时) 组合,收尾前分桶 20/25/26/23/23,
 * 收尾后 25/22/22/24/24。
 *
 * 常数取自 murmur3 的 fmix32,与仓里 `ui/flashTier` 无关的另一族,本文件自用。
 */
function avalanche32(h: number): number {
  let x = h >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return x >>> 0;
}

/** 派生本次劫型(境界 × 今日天时 → 确定性) */
export function rollTribulation(targetMajor: number): TribulationKind {
  return tribulationKindFor(targetMajor, todayWeather(targetMajor).id);
}

/**
 * 劫型的**纯**派生:给境界与天时 id,回劫型。不读 store。
 *
 * 抽出来有两个用处,都不是"多做一层":
 *
 * - 判据能直接问「这两个天时在同一境上给的是不是同一个劫」,不必先建 Pinia
 *   再把 `totalPlaySec` 摆到某一天(`${major}:${weatherId}` 是同一个函数,
 *   走 store 只是多一步取天时）。`tribulationKindSpread.spec` 因此是纯逻辑用例。
 * - 劫型与天时的对应关系成了**可枚举**的一张表 —— 「今天为什么是这一劫」不必
 *   先造出一份存档才能复算。
 */
export function tribulationKindFor(targetMajor: number, weatherId: string): TribulationKind {
  /*
   * 境界与天时**各自**先进一次散列,再异或 —— 而不是像原来那样把两者塞进同一个
   * 算术式（`major * 31 + …`）。塞进一个式子里时,境界那一项会把天时那一项
   * 整体平移;散列之后异或,两边的关系是"任意两个天时在任意境界上都相当于
   * 一次独立抽签",这正是「天时是一条真维度」该有的样子。
   */
  const seed = avalanche32(Math.imul(targetMajor + 1, 0x9e3779b1) ^ weatherSeedOf(weatherId));
  const rng = mulberry32(seed);
  const idx = Math.floor(rng() * TRIBULATIONS.length);
  return TRIBULATIONS[idx]!.id;
}

// ---------- 共享度量(UI 与结算的唯一口径) ----------

/**
 * 三维折算的结果:防御折出的抗性、气血折出的开劫水位。
 * 两者都是**加法项**,且各自有绝对上限(见 data/constants 的那段注释)。
 */
export interface TribStatGuard {
  resist: number;
  guard: number;
}

export const NO_STAT_GUARD: TribStatGuard = { resist: 0, guard: 0 };

/**
 * 把三维折成天劫认的两样 —— 血厚防高允许硬抗一部分。
 *
 * 尺子是「本境裸修为」:realmScale × COMBAT_*_BASE,与 statsCalc 的
 * baseCombatStats 同源,所以"超出多少倍"这句话在任何境界都成立、且不会随
 * 曲线调整悄悄变形。裸修为及以下拿不到折算,超出部分按常数线性折算后封顶。
 */
export function statGuardOf(raw: {
  defense: number;
  maxHp: number;
  major: number;
  sub: number;
}): TribStatGuard {
  const scale = toNum(realmScale(raw.major, raw.sub));
  const bareDef = scale * COMBAT_DEF_BASE;
  const bareHp = scale * COMBAT_HP_BASE;
  // 规整到 9 位:除法会留下 1e-17 这样的尾巴,裸修为该是干净的 0,不是"白送一点点"
  const surplus = (value: number, bare: number) =>
    bare > 0 ? Math.max(0, Number((value / bare - 1).toFixed(9))) : 0;
  const defSurplus = surplus(raw.defense, bareDef);
  const hpSurplus = surplus(raw.maxHp, bareHp);
  return {
    resist: Math.min(TRIB_DEF_RESIST_CAP, defSurplus * TRIB_DEF_RESIST_PER_SURPLUS),
    guard: Math.min(TRIB_HP_GUARD_CAP, hpSurplus * TRIB_HP_GUARD_PER_SURPLUS),
  };
}

/**
 * 界膜那一劫认不认血肉(= 三维折算的折扣)。
 *
 * 界内各关 1(照常折算);界末那一关取 TRIB_WORLD_STEP_STAT_FOLD
 * (0 = 不认,见 constants 那段注释里的理由)。判据只在**目标境界**上成立 ——
 * 目标是不是某个界域的第一境,决定了这一步是不是"破壁而出"。
 */
export function statFoldAt(targetMajor: number): number {
  return isWorldEntry(targetMajor) ? TRIB_WORLD_STEP_STAT_FOLD : 1;
}

/**
 * 渡劫这一层读到的玩家形状 —— 由调用方给(视图 / 结算各握着 player),本层不读 store。
 * 只声明用得到的几样:三维折算读 defense/maxHp、灵根通道读 linggen、计划读 major/sub/mods。
 */
export interface TribulationPlayer {
  major: number;
  sub: number;
  isMajorStep: boolean;
  finalStats: Pick<FinalStats, "defense" | "maxHp" | "mods">;
  linggen: LinggenProfile | null;
}

/**
 * 当前玩家的三维折算 —— 预览(currentTribulationPlan)与结算(runTribulation)共用这一个入口。
 *
 * 折叠在这里做,而不是在 waveDamage / trace 里各做一次:这是**读数的唯一入口**,
 * 界面摊开的「防御折算 X% · 气血折算 Y%」与实际结算吃到的就是同一个数。
 * 若在结算侧另折一次而界面上照旧显示原值,玩家会看到"护持明明写着 35%,却像没有"。
 */
export function currentStatGuard(player: TribulationPlayer): TribStatGuard {
  const raw = statGuardOf({
    defense: toNum(player.finalStats.defense),
    maxHp: toNum(player.finalStats.maxHp),
    major: player.major,
    sub: player.sub,
  });
  const nextMajor = tribulationTargetMajor(player);
  const fold = statFoldAt(nextMajor);
  return { resist: raw.resist * fold, guard: raw.guard * fold };
}

/** 天劫总波次 */
export function tribulationWaves(targetMajor: number): number {
  return TRIBULATION_BASE_WAVES + Math.min(targetMajor, TRIBULATION_DIFFICULTY_CAP_MAJOR);
}

/** 准备度分档阈值:四维共用一张表,改这里 UI 与结算同时跟进 */
export const PREP_THRESHOLDS = {
  guard: [0.08, 0.25, 0.4],
  sustain: [0.02, 0.04, 0.07],
  resist: [0.08, 0.2, 0.32],
  burst: [0.15, 0.35, 0.55],
} as const;

export type PrepDimension = keyof typeof PREP_THRESHOLDS;

/** 某一维的准备度星级 0~3(差/中/良/优) */
export function prepTier(dim: PrepDimension, value: number): number {
  const t = PREP_THRESHOLDS[dim];
  if (value >= t[2]) return 3;
  if (value >= t[1]) return 2;
  if (value >= t[0]) return 1;
  return 0;
}

/**
 * 裂魂"爆发削劫"的减免表,下标即 prep.burst 星级。
 *
 * 用星级而非独立阈值查表,是为了让 UI 显示的那颗星就是结算读的那个数——
 * 一旦两边各用一条线(例如 UI 0.35 / 结算 0.40),中间就会出现
 * "看起来够、算起来不够"的欺骗区间。
 */
export const SOULREND_BURST_RELIEF = [0, 0.08, 0.18, 0.3] as const;

/** 爆发度量(prep.burst 与结算共用) */
export function burstScore(mods: StatMods): number {
  return modOf(mods, "critRate") + modOf(mods, "damageBonus") * 0.5;
}

/**
 * 劫型折扣的回拉:向常态(1)靠拢多少。
 *
 * 只回拉"折扣"(base<1),不放大"加成"(base>1)——
 * 灵根解开的是这道劫特意关掉的那扇门,不是普涨。
 */
function easeDiscount(base: number, restore: number): number {
  return Math.max(base, base + (1 - base) * Math.min(1, Math.max(0, restore)));
}

/**
 * 裂魂劫的有效爆发档。
 *
 * 灵根只能把"已经有的攻势"再推一档,推不动零:
 * 无爆发词条者拿不到任何减免。这条是放大你的选择,不是白送减伤。
 */
export function effectiveBurstTier(mods: StatMods, relief: TribulationRelief = NO_RELIEF): number {
  const base = prepTier("burst", burstScore(mods));
  if (base <= 0) return 0;
  return Math.min(3, base + relief.burstTierBonus);
}

/**
 * 结算口径的天劫抗性 —— waveDamage 与渡劫账 UI 共用同一份,界面不许另抄一个数。
 *
 * 三条约束都叠在这一个数里:减伤本身封顶 TRIB_DAMAGE_REDUCTION_CAP、折算成的抗性
 * 与词条抗性同受 TRIB_RESIST_CAP 上限、三维折算(防御→抗性)同处一项。曾有一版
 * 界面行漏了减伤折算与上限,读起来偏乐观/偏悲观,跟结算各走一头 —— 那正是要根治的病。
 */
export function settlementResist(
  mods: StatMods,
  relief: TribulationRelief,
  stat: TribStatGuard,
): number {
  const reduction = tribReduction(mods);
  return Math.min(
    TRIB_RESIST_CAP,
    modOf(mods, "tribulationResist") + reduction * relief.reductionToResist + stat.resist,
  );
}

/**
 * 结算真正会读的减伤 —— 渡劫账那一行与 waveDamage 都取这一处。
 *
 * 导出它是因为界面要**显示**这个数:此前界面自己 `Math.min(0.6, …)` 了一遍,
 * 与结算成了同一个数字的两份副本(常数一动就分家)。
 */
export function tribReduction(mods: StatMods): number {
  return Math.min(TRIB_DAMAGE_REDUCTION_CAP, modOf(mods, "damageReduction"));
}

/** 同上:濒危减伤结算会读的那一档,界面照抄它而不是再封一次顶 */
export function tribLowHpReduction(mods: StatMods): number {
  return Math.min(TRIB_LOW_HP_REDUCTION_CAP, modOf(mods, "lowHpReduction"));
}

/** 每波恢复量(prep.sustain 与结算共用;吸血按三成折算为持续恢复) */
export function sustainScore(
  mods: StatMods,
  def: TribulationDef,
  relief: TribulationRelief = NO_RELIEF,
): number {
  return (
    (modOf(mods, "regenPerRound") + modOf(mods, "lifesteal") * 0.3) *
    easeDiscount(def.healMult, relief.healRestore)
  );
}

/** 起始护持水位(1 = 满血;护盾按劫型倍率折算) */
export function guardScore(
  mods: StatMods,
  def: TribulationDef,
  relief: TribulationRelief = NO_RELIEF,
): number {
  return modOf(mods, "shieldOnStart") * easeDiscount(def.shieldMult, relief.shieldRestore);
}

/**
 * 劫型波形:第 wave 波相对基础伤害的倍率(含 dmgMult)。
 *
 * 灵根的"卸力"不做减伤——削掉的起手伤害要平摊回后续波次,总量守恒。
 * 它改变的是"这道劫要求你怎么活下来":
 * 从"首轮必须扛住爆发"变为"可以靠续航磨过去"。
 */
export function waveMultiplier(
  def: TribulationDef,
  wave: number,
  waves: number,
  relief: TribulationRelief = NO_RELIEF,
): number {
  if (def.waveShape !== "frontLoaded") return def.dmgMult;
  // 重压:起手两击雷霆万钧,其后转缓——总量相近,但把压力全压在开局
  const FRONT = 2;
  const cut = (1.7 - 1.0) * Math.min(1, Math.max(0, relief.frontLoadEase));
  if (wave <= FRONT) return def.dmgMult * (1.7 - cut);
  const spread = waves > FRONT ? (cut * FRONT) / (waves - FRONT) : 0;
  return def.dmgMult * (0.8 + spread);
}

/**
 * 某一劫的波形读数(供 UI 摊开)——天威本身,不含任何免疫/减伤/护持/恢复。
 *
 * 两个自变量都在同一行公式里:
 *   单波 = 0.15 + 0.02×境界 + 0.03×第几道   ← 逐道加重
 *   波次 = 3 + 境界                          ← 境界越深道数越多
 * 所以"同一次渡劫越靠后越重"与"不同境界的劫不一样重"都是这条公式的直接后果,
 * 不是错觉。摊出来玩家才知道该把护持留到哪一段、恢复要撑多少道。
 */
export function tribulationWaveSpan(
  def: TribulationDef,
  targetMajor: number,
  weatherMult = 1,
): {
  waves: number;
  first: number;
  last: number;
  min: number;
  max: number;
  total: number;
  heaviestWave: number;
} {
  const waves = tribulationWaves(targetMajor);
  let first = 0;
  let last = 0;
  let min = Number.POSITIVE_INFINITY;
  let max = 0;
  let total = 0;
  let heaviestWave = 1;
  for (let w = 1; w <= waves; w += 1) {
    const v =
      tribulationWaveDamage(targetMajor, w, 0) * waveMultiplier(def, w, waves) * weatherMult;
    if (w === 1) first = v;
    if (w === waves) last = v;
    min = Math.min(min, v);
    if (v > max) {
      max = v;
      heaviestWave = w;
    }
    total += v;
  }
  return { waves, first, last, min, max, total, heaviestWave };
}

/** 单波实际伤害(占最大生命比例);UI 与结算共用 */
export function waveDamage(
  def: TribulationDef,
  mods: StatMods,
  targetMajor: number,
  wave: number,
  hpLeft: number,
  relief: TribulationRelief = NO_RELIEF,
  weatherMult = 1,
  stat: TribStatGuard = NO_STAT_GUARD,
): number {
  const reduction = tribReduction(mods);
  const resist = settlementResist(mods, relief, stat);
  const lowHpRed = tribLowHpReduction(mods);
  const waves = tribulationWaves(targetMajor);
  let dmg =
    tribulationWaveDamage(targetMajor, wave, resist) *
    (1 - reduction) *
    waveMultiplier(def, wave, waves, relief);
  // 裂魂:攻势足者可硬生生削去几分劫威(减免按 prep.burst 星级查表,UI 星级即结算输入)
  if (def.id === "soulrend") dmg *= 1 - SOULREND_BURST_RELIEF[effectiveBurstTier(mods, relief)]!;
  // 天时(雷鸣日渡劫更难,tribulationMult>1):预览与结算共用同一乘数,审计基线不传则默认 1
  dmg *= weatherMult;
  /*
   * 濒危减伤(背水路数)在气血垂危时同样护持渡劫。
   *
   * 按**跨阈值拆分**计,不是「波前水位低于 0.3 就整击打折」——
   * 后者有个方向相反的副作用:多一点点护持/回血把波前水位抬到阈值以上,
   * 这一击就吃满伤害,于是**加防御反而更凶**。实测最小反例:
   * 雷鸣劫 5 波、`lowHpReduction: 0.16`,加 `shieldOnStart: 0.02` 后
   * 从「活下来剩 1.9%」变成「第 5 波坠劫」（F55）。
   *
   * 拆分口径：阈值以上的那一段伤害全吃，只有打在阈值以下的那一段乘
   * `1 - lowHpRed`。它对 hpLeft 与 lowHpRed 都单调（阈上斜率为 1，
   * 阈下斜率为 0 或 1-lowHpRed），且完全落在阈值以下时与旧口径逐值相同；
   * 只有「一击跨阈值」的少数场景略偏易，那是把旧口径的悬崖改成斜坡的必然代价。
   */
  if (lowHpRed > 0) {
    const aboveThreshold = Math.max(0, hpLeft - TRIB_LOW_HP_TRIGGER);
    dmg = Math.min(dmg, aboveThreshold) + Math.max(0, dmg - aboveThreshold) * (1 - lowHpRed);
  }
  return dmg;
}

export interface TribulationTrace {
  survived: boolean;
  /** 终局水位(存活为正,失败为负) */
  hpLeft: number;
  /** 全程最低水位——险过与稳过的分界,决策档以此为准 */
  minHp: number;
  /** 阵亡波次(存活为 0) */
  fellAt: number;
}

/**
 * 期望值推演(无随机浮动)。
 * 结算 runTribulation 在此之上叠加 ±15% 波动,数学主干完全一致。
 */
export function traceTribulation(
  def: TribulationDef,
  mods: StatMods,
  targetMajor: number,
  relief: TribulationRelief = NO_RELIEF,
  weatherMult = 1,
  stat: TribStatGuard = NO_STAT_GUARD,
): TribulationTrace {
  const waves = tribulationWaves(targetMajor);
  const regen = sustainScore(mods, def, relief);
  // 开劫水位 = 满血 + 护持词条(受劫型 shieldMult 修正)+ 气血折算(三维那一半)
  let hpLeft = 1 + guardScore(mods, def, relief) + stat.guard;
  let minHp = hpLeft;
  for (let w = 1; w <= waves; w += 1) {
    hpLeft =
      hpLeft - waveDamage(def, mods, targetMajor, w, hpLeft, relief, weatherMult, stat) + regen;
    if (hpLeft < minHp) minHp = hpLeft;
    if (hpLeft <= 0) return { survived: false, hpLeft, minHp, fellAt: w };
  }
  return { survived: true, hpLeft, minHp, fellAt: 0 };
}

/**
 * 坠劫者的决策档输入。
 *
 * 关键:必须以"撑到第几道雷"为主、"最后差多少"为辅。
 * 若只看终局跌破深度,会得出荒谬结论——补强之后多扛了一波,
 * 而那一波伤害更重、跌得更深,评分反而下降(星级越高越"差")。
 * 撑得更久永远是更好的结果,这条单调性由 tribulationSpace.spec.ts 把守。
 *
 * 值域恒 < 0.45,即坠劫必为 danger 档:死就是死,差多远由风险行说明。
 */
function failedRate(trace: TribulationTrace, waves: number): number {
  const progress = trace.fellAt / (waves + 1);
  const shortfall = Math.max(0, 1 + trace.hpLeft); // 跌破深度的补数(hpLeft 为负)
  return Math.min(0.44, Math.max(0.25, 0.2 + progress * 0.18 + shortfall * 0.05));
}

/**
 * 生成突破前的渡劫计划(信息层,不替玩家决定)
 * kind 可注入(测试/固定劫型);默认按境界×天时派生
 * relief 为灵根解法通道;缺省即"无灵根之利"的基线
 */
export function buildTribulationPlan(
  targetMajor: number,
  mods: StatMods,
  kindIn?: TribulationKind,
  relief: TribulationRelief = NO_RELIEF,
  weatherMult = 1,
  stat: TribStatGuard = NO_STAT_GUARD,
): TribulationPlan {
  const kind = kindIn ?? rollTribulation(targetMajor);
  const def = tribulationDef(kind);

  // 四维准备度(词条 → 维度;均为"这道劫下如何"的解读)
  const prep = {
    guard: prepTier("guard", guardScore(mods, def, relief) + stat.guard),
    sustain: prepTier("sustain", sustainScore(mods, def, relief)),
    // 抗性这一维直接读结算口径(settlementResist)—— 结算是什么它就是什么;
    // 曾把「雷鸣减伤按半成折算」算进星里而结算从不吃它,幻影随口径统一抹掉
    resist: prepTier("resist", settlementResist(mods, relief, stat)),
    burst: effectiveBurstTier(mods, relief),
  };

  // 决策档以"全程最低水位"为准:险过与稳过必须分得开,
  // 否则所有幸存者都挤在同一档,玩家只能靠堆满四维来跨线。
  const trace = traceTribulation(def, mods, targetMajor, relief, weatherMult, stat);
  const expectedRate = trace.survived
    ? Math.min(0.95, 0.55 + Math.min(1, trace.minHp / 0.45) * 0.4)
    : failedRate(trace, tribulationWaves(targetMajor));

  let verdict: TribulationPlan["verdict"] = "ok";
  if (expectedRate < 0.45) verdict = "danger";
  else if (expectedRate < 0.6) verdict = "hard";
  else if (expectedRate < 0.8) verdict = "ok";
  else verdict = "easy";

  return {
    kind,
    def,
    title: `${def.name}之劫`,
    desc: def.desc,
    expectedRate,
    prep,
    risks: riskLines(def, prep, trace, relief),
    verdict,
    advice: adviceFor(verdict),
  };
}

/** 建议档:只给方向,不替玩家决定(建议按档位给,信息已由风险行承载) */
function adviceFor(verdict: TribulationPlan["verdict"]): string {
  switch (verdict) {
    case "danger":
      return "凶多吉少。可先练恢复/护持,或等待更顺的天时;若决意一试,备好丹药。";
    case "hard":
      return "尚有一线。补一补最弱的一维(见主要风险),此劫可渡。";
    case "ok":
      return "此劫对你不算难。若求稳,可待灵雨/清和天;若寻刺激,现在便可一试。";
    case "easy":
      return "稳渡在望。若非雷鸣破盾之流,尽可放心引劫。";
  }
}

/**
 * 风险识别:哪个维度最弱,即"主要风险点"
 *
 * 灵根已解开的那条通道不再报警——若仍照报,玩家会去补一个
 * 自己天生就不缺的短板,那等于把"牌面"变成了噪音。
 */
function riskLines(
  def: TribulationDef,
  prep: { guard: number; sustain: number; resist: number; burst: number },
  trace: TribulationTrace,
  relief: TribulationRelief = NO_RELIEF,
): string[] {
  const risks: string[] = [];
  // 劫型专属短板优先:它才是"今天这一劫"的信息
  if (def.id === "counterflow" && prep.sustain >= 1 && relief.healRestore <= 0)
    risks.push("逆流:治疗恢复大减,恢复流在此劫失效");
  if (def.id === "thunder" && prep.guard >= 1 && relief.reductionToResist <= 0)
    risks.push("雷鸣:雷光破盾,护持打折");
  if (def.id === "ironbody" && prep.guard >= 2 && relief.shieldRestore <= 0)
    risks.push("铁躯:钝压碾盾,护体灵光几乎无用");
  if (def.id === "heavyrush" && prep.guard <= 1 && relief.frontLoadEase <= 0)
    risks.push("重压:起手两击极重,首轮护持不足恐当场坠劫");
  if (def.id === "soulrend" && prep.burst <= 1) risks.push("裂魂:攻势不足,削不动劫威");
  // 通用短板
  if (prep.guard <= 1) risks.push("首轮承伤压力较大(护持不足)");
  if (prep.sustain <= 1) risks.push("恢复能力一般(久战易被拖垮)");
  if (prep.resist <= 1) risks.push("此劫抗性不足(天罚直伤偏高)");
  if (!trace.survived) risks.push(`推演于第 ${trace.fellAt} 道天雷不支`);
  if (risks.length === 0) risks.push("准备周全,未见明显破绽");
  return risks.slice(0, 3);
}

/**
 * 当前玩家灵根在此劫型下解开的通道。
 *
 * 预览(currentTribulationPlan)与结算(breakthrough.runTribulation)
 * 都必须经这一个入口取 relief——否则又会出现"看的一套、算的一套"。
 */
export function currentTribulationRelief(
  player: TribulationPlayer,
  kind: TribulationKind,
): TribulationRelief {
  return tribulationRelief(rootElements(player.linggen?.roots), kind);
}

/**
 * 「此刻这一劫打的是哪一境」—— **全仓唯一一处**。
 *
 * ```text
 *   大关（sub 满）  major + 1   渡的是下一境的劫
 *   小境          major        打的是本境的劫
 * ```
 *
 * ## 为什么它值得一个具名函数
 *
 * 这个三目曾经在四处各写一遍:core 两处、渡劫面板两处。第 370 轮那个 bug
 * 正是这么来的 —— 面板里 `tribTargetMajor` 写对了，而同一个文件里另一处
 * 还在用 `player.major`，于是那一屏的天时与结算不是同一个境界。
 *
 * 结果型判据（「两个数相等」）只在有人跑它的那几条路径上有效;表达式一旦散开，
 * 新增的第五条路径不会被任何结果判据覆盖。故把成因也收掉。
 *
 * 判据见 `core/tribTargetMajorSingleSource.spec`（含自证:注释里的提及不算违规）。
 */
export function tribulationTargetMajor(
  player: Pick<TribulationPlayer, "major" | "isMajorStep">,
): number {
  /*
   * 目标境夹在 `MAX_MAJOR` 之内（B81）：末境小境满时 `major + 1` 会指到 21，
   * 而 `REALMS` / `SUB_NAMES` 都把它当越界下标钳回末境 —— 于是计划函数按一个
   * 不存在的境界取天时池与波次。产品侧 `BreakthroughCard` 的 tribPlan 与
   * `TribulationPanel` 都在 `atMaxRealm` 处拦下，故这条守的是纯函数自己的契约：
   * 目标境不出境界表。末境上它退化成「打本境的劫」；「还有没有下一境」仍由
   * 界面读 `atMaxRealm` 判断，这里不替它做第二个到顶判断。
   *
   * 夹在这一处而不是 `currentTribulationPlan`：`currentStatGuard`、面板与卡
   * 都从同一个入口取目标境，只夹一处才不会有第五条路径漏掉
   * (见 `tribTargetMajorSingleSource.spec`)。
   */
  return Math.min(MAX_MAJOR, player.isMajorStep ? player.major + 1 : player.major);
}

/** 供 UI:当前玩家(含天时、灵根)的渡劫计划
 * 渡劫难度随天时(雷鸣日+8%):预览乘入 todayWeather().tribulationMult,
 * 与结算 runTribulation 同源(见 breakthrough.ts),预览与实算不可能分叉 */
export function currentTribulationPlan(player: TribulationPlayer): TribulationPlan {
  const nextMajor = tribulationTargetMajor(player);
  const kind = rollTribulation(nextMajor);
  return buildTribulationPlan(
    nextMajor,
    player.finalStats.mods,
    kind,
    currentTribulationRelief(player, kind),
    todayWeather(nextMajor).tribulationMult,
    currentStatGuard(player),
  );
}
