/**
 * 轮回阶段(Phase 32.5)—— 第一世与第二十世的实质区别
 *
 * ## 为什么不按次数分阶
 *
 * 轮回次数是一个计数器,计数器只会让第 N 世变成"又刷了一遍"。
 * 分阶的依据是「宿慧」——前世带下来的所知所历:认得多少味药、通几张方、
 * 见过多高的天、把哪些命题走到了底。两个都轮回了十次的人,
 * 一个通读了炼丹全谱,一个只是反复冲境界,他们下一世睁眼时看见的世界不该一样。
 *
 * ## 每一阶开的是"知道什么",不是"加多少"
 *
 * 阶段能力全是信息与知识层:认得材料、看得见敌人机制、读得懂天数、自选命题。
 * 属性收益仍走道果与天赋的老路(见 core/formulas.ts),此处一分不加 ——
 * 这是本 Phase 的核心取舍:永久继承的重心从「+攻击」移到「你知道什么」。
 */

/** 一阶轮回所开的见识 */
export interface SamsaraStageDef {
  /** 阶序 0 起 */
  index: number;
  id: string;
  name: string;
  /** 这一阶的处境(玩家可见) */
  desc: string;
  /** 踏入此阶所需宿慧 */
  insight: number;
  /** 转世睁眼时即认得的灵材阶位上限(0 表示一概不识) */
  knownMaterialRank: number;
  /** 战前看得见敌人机制(交手过的敌人,认知层门槛下调一档) */
  enemyInsight: boolean;
  /** 天数可窥:天劫与终局规则的细节提前可见 */
  heavenInsight: boolean;
  /** 命题自选:不再是抽三取一,而是从全部已开命题里挑 */
  themeFreeChoice: boolean;
  /** 转世时可留一门功法层数不折半("你记得这门功法是怎么练的") */
  keepOneGongfa: boolean;
}

function s(
  index: number,
  id: string,
  name: string,
  insight: number,
  desc: string,
  caps: Partial<Omit<SamsaraStageDef, "index" | "id" | "name" | "insight" | "desc">>,
): SamsaraStageDef {
  return {
    index,
    id,
    name,
    desc,
    insight,
    knownMaterialRank: caps.knownMaterialRank ?? 0,
    enemyInsight: caps.enemyInsight ?? false,
    heavenInsight: caps.heavenInsight ?? false,
    themeFreeChoice: caps.themeFreeChoice ?? false,
    keepOneGongfa: caps.keepOneGongfa ?? false,
  };
}

export const SAMSARA_STAGES: SamsaraStageDef[] = [
  s(0, "st_first", "初入轮回", 0, "前尘尽散,你只带着一具新的皮囊和一片空白。所见皆是初见。", {}),
  s(1, "st_mortal", "熟知凡间", 90, "凡间的草木你已叫得出名字。田埂上那株青芝,你上一世采过。", {
    knownMaterialRank: 2,
  }),
  s(
    2,
    "st_xiuxian",
    "熟知修仙界",
    260,
    "哪片林子里的东西会绕后,哪头妖物残血才发狂——你交过手,你记得。",
    {
      knownMaterialRank: 4,
      enemyInsight: true,
    },
  ),
  s(
    3,
    "st_heaven",
    "熟知天界",
    600,
    "天劫落下前的那点征兆,你辨得出来。道途的规矩,你也见过几轮了。",
    {
      knownMaterialRank: 6,
      enemyInsight: true,
      heavenInsight: true,
    },
  ),
  s(
    4,
    "st_ancient",
    "百世老修",
    1100,
    '你已不是"重新开始的人",而是带着百世记忆重新投胎的存在。这一世要做什么,由你自己定。',
    {
      knownMaterialRank: 9,
      enemyInsight: true,
      heavenInsight: true,
      themeFreeChoice: true,
      keepOneGongfa: true,
    },
  ),
];

/**
 * 非有限宿慧折成 0 —— 两个阶段函数共用这一处口径。
 *
 * 坏档(手改档 / 旧 bug)里可能出现 NaN 或 ±Infinity。`insightOnSave` 与
 * `clampMap` 会在读档时把它们夹回有限数，正常路径到不了这里；但两个纯函数
 * 在同一个输入上必须说同一句话：`stageAt` 曾按第 0 阶读，而 `nextStageAfter`
 * 返回 null(读作「已至顶阶」)—— 一低一高，同一个数被解释成两种阶段。
 *
 * 保守的一侧是第 0 阶，不是顶阶：阶位门控的全是**增给**玩家的东西
 * (knownMaterialRank / enemyInsight / heavenInsight / themeFreeChoice /
 * keepOneGongfa)，把 NaN 读成顶阶等于凭一个非法值白拿满阶见识与选择。
 * 负无穷也落第 0 阶(它本来就低于首阶门槛)，故三种非有限值同一归属。
 */
function finiteInsight(insight: number): number {
  return Number.isFinite(insight) ? insight : 0;
}

/** 宿慧折算到该阶(取不超过宿慧的最高一阶；非有限宿慧按第 0 阶) */
export function stageAt(insight: number): SamsaraStageDef {
  const at = finiteInsight(insight);
  let out = SAMSARA_STAGES[0]!;
  for (const st of SAMSARA_STAGES) {
    if (at >= st.insight) out = st;
  }
  return out;
}

/** 下一阶(已在顶阶时返回 null；非有限宿慧按第 0 阶之后的第 1 阶) */
export function nextStageAfter(insight: number): SamsaraStageDef | null {
  const at = finiteInsight(insight);
  return SAMSARA_STAGES.find((st) => st.insight > at) ?? null;
}

// ============ 这一世的存根 ============

/**
 * 本世立下的命题。
 *
 * base 是开世时对跨世累计计数器取的快照,判定时取差值 —— 「本世斩敌 400」
 * 说的是这一世的 400,不是把上一世的战绩一并算进来(见 core/samsaraService.ts)。
 */
export interface LifeVow {
  /** 命题 id(见 data/lifeThemes.ts) */
  themeId: string;
  /** 开世时刻 */
  at: number;
  /** 开世时的计数器快照 */
  base: Partial<Record<import("@/types").CounterKey, number>>;
  /** 开世时已择定的悟道分支数 */
  baseBranches: number;
  /** 开世时已雪耻的宿敌数 */
  baseAvenged: number;
  /** 已犯忌讳(破题)。破题不扣任何东西,只是这一世的话没说到底 */
  broken: boolean;
}

/** 一世的履历 —— 转世时归档,是「修行画像」里那一行行过往 */
export interface LifeRecord {
  /** 第几世(1 起) */
  index: number;
  /** 终点大境界 */
  major: number;
  /** 终点境界名 */
  realmLabel: string;
  /** 终寿 */
  age: number;
  /** 本世立的题;未立题为 null */
  themeId: string | null;
  /** 命题结局 */
  themeResult: "done" | "unfinished" | "broken" | null;
  /** 本世所得宿慧 */
  insight: number;
  /** 本世签下的逆旅契;未签为 null(老存档无此字段) */
  trialId?: string | null;
  /**
   * 本世持用的灵根(转世归档时快照,修仙录的历世履历据此回望每世牌面)。
   *
   * 只在归档这一刻取一份浅拷贝 —— 转世后 `player.linggen` 已经换成来世那一副,
   * 与它同源的引用会把每一世的灵根都改写成最新那世(见 core/reincarnation 的
   * recordLife 调用点)。老存档没有这一栏,读出来是 undefined,界面按空处理。
   */
  linggen?: { gradeName: string; roots: import("@/types").SpiritRoot[] };
  /** 归档时刻 */
  at: number;
}

// ============ 宿慧的构成 ============
//
// 每一项都对应"你真的做过什么",没有一项能靠挂机自然增长。

/** 一世阅历 = (终点大境界 + 1) × 此系数 —— 走得越远的一世,留下的记忆越厚 */
export const INSIGHT_PER_LIFE_REALM = 2;
/** 认得一味灵材(认知层 ≥1) */
export const INSIGHT_PER_MATERIAL = 3;
/** 通晓一味灵材的用法(认知层 = 3),在认得的基础上再计 */
export const INSIGHT_PER_MATERIAL_MASTERED = 5;
/** 通晓一张丹方(掌握度 = 1) */
export const INSIGHT_PER_RECIPE = 4;
/**
 * 读通一张器谱(掌握度 = 1)。
 *
 * 器谱按装备模板分开记,总数远多于丹方,且每张都要长期重铸才读得通;
 * 单张只计 1 点,既承认这份所知,又不会让单世刷满器谱就顶到「百世老修」。
 */
export const INSIGHT_PER_BLUEPRINT = 1;
/** 九项技艺熟练度之和(0~900)除以此数计入 */
export const INSIGHT_SKILL_DIV = 20;
/** 洞悉一种敌人(敌人认知层 = 3) */
export const INSIGHT_PER_ENEMY = 2;

/**
 * 旧存档折算:每一次已有的转世按此计阅历。
 *
 * 取值相当于"走到金丹,顺带把半条命题走完了"。这个数字有一道两难:
 * 折低了,转世十次的老玩家睁眼仍是「初入轮回」,凭空掉档;
 * 折高了,等于替他们补上从未真正走过的路。14 偏向前者的下限 ——
 * 老玩家至少落在「熟知凡间」,再往上得靠本体系里实打实攒出来的所知。
 */
export const INSIGHT_LEGACY_PER_LIFE = 14;

/** 旧存档折算:转世次数换算成的宿慧(迁移与显示共用一个口径,见 stores/player.ts 的 sanitize) */
export function legacyInsightOf(count: number): number {
  return Math.max(0, count) * INSIGHT_LEGACY_PER_LIFE;
}

/**
 * 读档时的存量宿慧口径。
 *
 * 新档的 `insight: 0` 是合法值;但字段已建立、玩家又已经转过世时,这个 0
 * 说明存档跨过了新体系上线,必须按历世次数补折算。缺失、坏值走同一条补账路。
 * 读档入口只认这里,避免显示、迁移与后续审计各算各的。
 */
export function insightOnLoad(raw: unknown, count: number): number {
  const safeCount = Number.isFinite(count) ? Math.max(0, count) : 0;
  const valid = typeof raw === "number" && Number.isFinite(raw);
  if (valid && (raw !== 0 || safeCount === 0)) return Math.max(0, raw);
  return legacyInsightOf(safeCount);
}

/**
 * 多少宿慧折一点灵根资质地板。
 *
 * 与旧口径(转世次数 × 5)取较大值,见 core/samsaraService.ts 的 aptitudeFloorNow ——
 * 次数从此只是保底,真正把地板抬上去的是这些世攒下的所知。
 * 不给次数口径封顶:资质本就硬封顶 100(见 core/linggenGen.ts),
 * 第十九世即已顶满,这本就是一条短线维度,不值得为凸显宿慧而让老玩家掉档。
 */
export const INSIGHT_PER_APTITUDE = 12;
