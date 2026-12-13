/**
 * 紫微斗数 —— 12 个宫位 · 14 主星(象义取用)
 *
 * **先说清楚这不是排盘**:紫微斗数本当以生辰起五行局、再安紫微诸星。
 * 游戏内没有生辰(且不该为了一门术数去追问玩家生日),故此门只取
 * **十二宫所主**与**十四主星的星性**,按灵根与轮回归属安星。
 * 是取象义,不是排命盘 —— 与网文一脉单列、不攀经书是同一条规矩。
 *
 * 与周易的分工(两门不可互相顶替):
 * - 周易问卦:一时之机 —— 主动、有代价、随机、有时限(十几分钟到半个时辰);
 * - 紫微命格:一世之格 —— 被动、无代价、随转世重算、常驻而势弱(底色)。
 *
 * 数值刻意比卦更低:命是底色,不是外挂。
 */
import type { StatMods } from "@/types";

export type PalaceId =
  | "ming"
  | "xiongdi"
  | "fuqi"
  | "zinv"
  | "caibo"
  | "jie"
  | "qianyi"
  | "jiaoyou"
  | "guanlu"
  | "tianzhai"
  | "fude"
  | "fumu";

export interface PalaceDef {
  id: PalaceId;
  /** 宫名 */
  name: string;
  /** 此宫所主(一句话) */
  domain: string;
  /** 落在此宫之星,给哪一路属性 */
  channel: string;
  /** 此宫在游戏里管什么 */
  use: string;
}

/** 十二宫 —— 依紫微斗数通行宫序(命宫起,逆布十二宫) */
export const PALACES: PalaceDef[] = [
  {
    id: "ming",
    name: "命宫",
    domain: "一身之根本,性之所出",
    channel: "修行",
    use: "修行速度与根基",
  },
  { id: "xiongdi", name: "兄弟宫", domain: "同气与助力", channel: "同道", use: "师承与道侣之助" },
  { id: "fuqi", name: "夫妻宫", domain: "相与与契合", channel: "因缘", use: "道侣缘分之厚薄" },
  { id: "zinv", name: "子女宫", domain: "生生与所养", channel: "灵兽", use: "灵兽与洞府所养" },
  { id: "caibo", name: "财帛宫", domain: "财之所聚", channel: "财货", use: "灵石与掉落之丰" },
  { id: "jie", name: "疾厄宫", domain: "身之强弱与所忌", channel: "道躯", use: "气血与抗劫" },
  { id: "qianyi", name: "迁移宫", domain: "行止与远游", channel: "行旅", use: "历练之速" },
  { id: "jiaoyou", name: "交友宫", domain: "朋辈与部从", channel: "人脉", use: "际遇与机缘之数" },
  { id: "guanlu", name: "官禄宫", domain: "功业与名位", channel: "征伐", use: "战阵攻伐之利" },
  { id: "tianzhai", name: "田宅宫", domain: "所居与所积", channel: "洞府", use: "洞府产出与积蓄" },
  { id: "fude", name: "福德宫", domain: "福泽与心之所安", channel: "福缘", use: "气运与心魔之扰" },
  { id: "fumu", name: "父母宫", domain: "所承与所受", channel: "传承", use: "道统与传承之厚" },
];

export interface StarDef {
  id: string;
  name: string;
  /** 星性:紫微为帝、天机为智…… */
  nature: string;
  /** 一句星义 */
  gist: string;
  /** 此星所与之力 */
  mods: StatMods;
}

function star(id: string, name: string, nature: string, gist: string, mods: StatMods): StarDef {
  return { id, name, nature, gist, mods };
}

/** 十四主星 —— 依紫微斗数所传十四正曜 */
export const STARS: StarDef[] = [
  star("ziwei", "紫微", "帝座", "帝星居中而驭众,主尊贵与统摄。", {
    breakthroughRate: 0.02,
    cultivationSpeed: 0.02,
  }),
  star("tianji", "天机", "智谋", "机变善谋,主思虑与巧思。", { cultivationSpeed: 0.03 }),
  star("taiyang", "太阳", "光明", "普照无私,主名声与外显。", { damageBonus: 0.02, luck: 0.02 }),
  star("wuqu", "武曲", "刚毅", "财帛之曜,主刚决与实利。", { attackPct: 0.02, dropRate: 0.02 }),
  star("tiantong", "天同", "和乐", "福星柔和,主安泰与滋养。", { maxHpPct: 0.03 }),
  star("lianzhen", "廉贞", "严明", "化为囚气,主约束与规矩。", {
    damageReduction: 0.02,
    defensePct: 0.02,
  }),
  star("tianfu", "天府", "库藏", "南斗令星,主蓄积与安稳。", { dropRate: 0.02, maxHpPct: 0.02 }),
  star("taiyin", "太阴", "柔润", "月之精,主内敛与灵气之养。", { qiRegen: 0.03 }),
  star("tanlang", "贪狼", "多欲", "欲望之星,主进取与所求之广。", { luck: 0.03 }),
  star("jumen", "巨门", "口舌", "主言语与辨析,亦主争议。", { critRate: 0.02, luck: 0.01 }),
  star("tianxiang", "天相", "辅弼", "印星辅佐,主协和与成事。", { defensePct: 0.03 }),
  star("tianliang", "天梁", "荫庇", "荫星,主救护与逢凶化吉。", { tribulationResist: 0.03 }),
  star("qisha", "七杀", "肃杀", "将星肃杀,主威权与决断。", { attackPct: 0.03 }),
  star("pojun", "破军", "破旧", "破而后立,主开路与开创。", { speed: 0.02, damageBonus: 0.02 }),
];
