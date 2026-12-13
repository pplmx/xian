/**
 * 称号 —— 由成就解锁,可佩戴一枚
 *
 * ## 境界称号是一条**不降的荣誉阶梯**
 *
 * 每一大境界都有一顶(见 core/titleLadder.spec 的第一条:缺了谁就点名)。
 * 既是阶梯,数值就不能回落 —— 但此前它是断的:
 *   元婴大能(境3)0.3 < 金丹老祖(境2)0.4;
 *   万道之祖(境20,证道混沌道祖!)0.4 < 开天神魔(境19)0.6。
 * 玩家换上后一境的称号,却发现它更弱 —— 荣誉就成了笑话。
 *
 * 故按**境界 +0.02 预算一档**重排(修补取保守方向:只抬低于阶梯的,
 * 已经发到玩家手上的称号一律不削弱),每顶保留自己的属性构成 ——
 * 渡劫行者照旧给天劫抗性、破界入神照旧给攻血,身份感不动,只是分量跟着境界走。
 */
import type { TitleDef } from "@/types";

function ti(id: string, name: string, desc: string, mods: TitleDef["mods"]): TitleDef {
  return { id, name, desc, mods };
}

export const TITLES: TitleDef[] = [
  ti("ti_churu", "初入仙途", "踏出修行第一步", { cultivationSpeed: 0.02 }),
  ti("ti_lianqi", "炼气修士", "炼气境修至圆满", { cultivationSpeed: 0.03 }),
  ti("ti_zhuji", "筑基真人", "筑就大道之基", { cultivationSpeed: 0.04, maxHpPct: 0.03 }),
  ti("ti_jindan", "金丹老祖", "丹成之日,山呼海啸", { cultivationSpeed: 0.05, attackPct: 0.04 }),
  ti("ti_yuanying", "元婴大能", "元婴一出,谁与争锋", {
    cultivationSpeed: 0.085,
    breakthroughRate: 0.015,
  }),
  ti("ti_slayer", "百兽辟易", "斩妖除魔数百计", { attackPct: 0.06 }),
  ti("ti_wanfa", "一剑破万法", "击败十位区域之主", { attackPct: 0.08, critRate: 0.02 }),
  ti("ti_tianjiao", "天命之人", "获得一件天品以上装备", { luck: 0.05, dropRate: 0.04 }),
  ti("ti_baolian", "百炼成钢", "强化装备百次", { defensePct: 0.06 }),
  ti("ti_danwang", "丹道圣手", "炼丹百炉不辍", { alchemyYield: 0.1 }),
  ti("ti_zhuanshi", "轮回行者", "历经一次轮回", { cultivationSpeed: 0.05, expGain: 0.05 }),
  ti("ti_changsheng", "万古长生", "寿元逾万载", { lifespanPct: 0.1 }),
  // ---- 境界称号:每一大境界一顶 ----
  // 每个境界都得有一顶可戴的荣誉(与「每境有新功法/新丹方」同一条理由):
  // 只有 0~3 与 9/14/20 有称号时,中间十余境过完连个名字都没留下。
  ti("ti_huashen", "化神真人", "神念离体而不散,可同时照看三件事", {
    cultivationSpeed: 0.055,
    qiRegen: 0.055,
  }),
  ti("ti_lianxu", "炼虚道君", "把杂念一层层炼干净,剩下的那点才叫神", {
    cultivationSpeed: 0.055,
    damageReduction: 0.035,
  }),
  ti("ti_heti", "合体真君", "身与道不再分家,抬手便是道的形状", {
    cultivationSpeed: 0.07,
    maxHpPct: 0.06,
  }),
  ti("ti_dacheng", "大乘尊者", "路已经走完,只等天上那一声", {
    cultivationSpeed: 0.075,
    attackPct: 0.065,
  }),
  ti("ti_dujie", "渡劫行者", "九道雷都劈过了,还站在这里", {
    cultivationSpeed: 0.08,
    tribulationResist: 0.065,
  }),
  // ---- 界域里程碑称号(扩界)----
  ti("ti_zhenxian", "得证仙位", "飞升仙界,证得真仙", { cultivationSpeed: 0.065, qiRegen: 0.065 }),
  ti("ti_xuanxian", "玄仙真人", "仙骨换过一副,凡俗的伤再也留不住", {
    cultivationSpeed: 0.085,
    luck: 0.055,
  }),
  ti("ti_jinxian", "金仙道尊", "火烧水淹都试过,这具身没留下痕迹", {
    cultivationSpeed: 0.07,
    damageBonus: 0.06,
  }),
  ti("ti_taiyi", "太乙上人", "百家法门看下来,原是同一处源头", {
    cultivationSpeed: 0.14,
    breakthroughRate: 0.02,
  }),
  ti("ti_daluo", "大罗真人", "三界之内,已无一处去不得", {
    cultivationSpeed: 0.085,
    maxHpPct: 0.06,
  }),
  /*
   * 这一顶挂在神人境(境 14)的成就「神光照世」下,而**「神域之主」是神王的身份**
   * (realms.ts 的神王 lore 明写「神域之主为神王」,任务 q_shenwang 也叫这个名)。
   * 此前它叫「神域之主」,于是玩家在名号谱上先以神人境自称神域之主,
   * 翻两格又读到神王自称同一句 —— 同一页上先自称、再被别人自称。
   * 名分归还神王,这一顶按它自己的成就改名。
   */
  ti("ti_shenren", "破界入神", "踏过天门那一日,仙籍上便抹去了名字", {
    attackPct: 0.095,
    maxHpPct: 0.08,
  }),
  ti("ti_shenjiang", "天罚神将", "执的兵器自己会选主,选定了便不换", {
    cultivationSpeed: 0.09,
    critRate: 0.025,
  }),
  ti("ti_shenwang", "神王御宇", "一方神域既立,诏令不必落地便已成真", {
    cultivationSpeed: 0.09,
    defensePct: 0.07,
  }),
  ti("ti_shendi", "神帝独尊", "诸神各据一方,此刻皆抬头看向同处", {
    cultivationSpeed: 0.095,
    damageReduction: 0.045,
  }),
  ti("ti_hundunling", "混沌真灵", "身有终而灵无始,混沌里那点从没灭过", {
    cultivationSpeed: 0.095,
    qiRegen: 0.095,
  }),
  ti("ti_hundunshenmo", "开天神魔", "神与魔在身内对峙,谁也吞不下谁", {
    cultivationSpeed: 0.11,
    attackPct: 0.085,
  }),
  // 全境之极的那一顶就是最重的:玩家走完 21 境,佩戴的该是分量最深的一顶
  ti("ti_daozu", "万道之祖", "道在名前,而名字已不必再说", {
    cultivationSpeed: 0.18,
    breakthroughRate: 0.04,
  }),
];

const BY_ID = new Map(TITLES.map((x) => [x.id, x]));

export function titleDef(id: string): TitleDef | undefined {
  return BY_ID.get(id);
}
