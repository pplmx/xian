/**
 * 法宝池 —— 49 件,拥有被动属性与自动触发的主动神通
 *
 * ## 数值写的是「凡品零重基线」,不是玩家会看到的数
 *
 * 每件的 passive / active.effect 是算式里的**第一个因子**,品阶与祭炼两条放大
 * 由 artifactValue 施加(见那里的注释)。所以写着 30% 的那一件,若它是仙品,
 * 玩家拿到手就是 ×2.61 之后的数 —— desc 与 effect 描述的是基线,不是面板。
 *
 * ## 品阶(quality)是神话名头,也是稀缺标签 —— 不由掉落层机械排
 *
 * 品阶同时管两件事:掉落权重(core/loot.artifactDropWeight)与数值倍率
 * (artifactQualityMult)。但它**不**再跟着 fromTier 走一条不降的阶梯:
 * 名头该多重就多重 —— 混沌钟、造化玉碟、盘古斧(混沌开天斧)、鸿蒙尺、神魔镜,
 * 生而神品;掉落层(fromTier)只决定「初见窗口」,稀缺由品质权重兜底。
 *
 *   凡 12(t1-12)· 良 6(t13-18)· 精 4(t21-23)· 灵 6(t23-27)
 *   · 玄 6(t28-29)· 地 5(t30-31)· 天 3(t30/32)· 仙 2(t32)· 神 5(t19/20/31/32)
 *
 * 天品那一件是后补的:此前九档里唯独它空着,而 ui/qualityTier 早已把
 * 「天品起盖阴文小章」当正常档在用 —— 对玩家来说那是地品与仙品之间的一段空路。
 *
 * ## 名头给品相与稀缺,不给越窗的强度
 *
 * 换品阶时基底按 旧倍率/新倍率 重校,面板数值不变(混沌钟:精品×1.265 → 神品×3.082,
 * 基底同步 ÷2.436)。于是早窗的神品仍是「这一窗该有的强度」—— 神品的意义在举世罕见
 * 与顶格品相,不在 t19 就送一件吊打全图的神兵(见 loot.spec「重排不动强度」)。
 *
 * ## 为什么凡品占着头十二阶
 *
 * 凡品是**基线档**:表里写的数就是它的零重值 —— 那十二件的力量由基准值自己逐级
 * 抬升(回血 12% → 削弱 30%),不需要品质再抬一层。从第十三阶起才用品质表达稀缺。
 * 另有两条压力把这条曲线钉在这里(loot.spec 的「品阶阶梯」盯着它们):
 *
 *   一 神品要稀缺:它在每个界域的掉落池里都只占个位数百分比,否则「神品」二字
 *      没有信息量,挂在它上面的倍率也就失去了意义;
 *   二 池子仍要以近阶之物为主:掉落权重是「品质越差越常见」×「越贴近当前层级越重」。
 *      标签诚实化之后,人间界的旧物大批落在凡品上(权重 100,是神品的十三倍),
 *      故就近窗口也跟着收紧到「同阶 ×21」(见 loot.ARTIFACT_NEAR_BONUS)——
 *      两处一起调,「混沌海多半掉混沌海之物」才依旧成立。
 *
 * ## 封顶类效果:品阶买的是「更早到顶」,不是更高的顶
 *
 * 破甲/削弱有 50% 的顶、净念有九成的顶、吸命的回补不超过打出去的那一份 ——
 * 这几个顶是**规则与平衡边界**,不随品阶浮动(理由写在 ARTIFACT_WEAKEN_CAP 那一段)。
 * 于是高品阶的那几件零重就在顶:神鞭(玄品)破甲零重 50.2%、无相念珠(地品)净念
 * 零重 134% 被截到九成、神魔镜(神品)回补零重就吃满十成 —— 它们之后祭炼只涨被动。
 * 这不是漏乘:把无相念珠的标签压回凡品,它要炼到第 4 重才摸到九成。
 */
import type { AnyStatKey, ArtifactDef, ArtifactEffect, QualityId, StatMods } from "@/types";
import { formatPercent } from "@/utils/format";
import { qualityDef } from "./qualities";

function f(
  id: string,
  name: string,
  quality: QualityId,
  fromTier: number,
  desc: string,
  passive: StatMods,
  activeName: string,
  activeDesc: string,
  interval: number,
  effect: ArtifactEffect,
  icon = "sparkles",
): ArtifactDef {
  return {
    id,
    name,
    desc,
    icon,
    quality,
    fromTier,
    passive,
    active: { name: activeName, desc: activeDesc, interval, effect },
  };
}

export const ARTIFACTS: ArtifactDef[] = [
  f(
    "af_muyu",
    "墨玉葫芦",
    "mortal",
    1,
    "装过仙酿的葫芦,酒气化作生机",
    { maxHpPct: 0.05 },
    "琼浆",
    "每 4 回合葫芦倾出一线墨泉,回复 12% 生命",
    4,
    { type: "heal", pctMaxHp: 0.12 },
    "flask",
  ),
  f(
    "af_lihuo",
    "离火珠",
    "mortal",
    2,
    "内封一点离火之精",
    { attackPct: 0.05 },
    "焚天",
    "每 3 回合喷吐真火,造成 220% 攻击伤害",
    3,
    { type: "damage", mult: 2.2 },
    "flame",
  ),
  f(
    "af_xuantian",
    "玄天镜",
    "mortal",
    3,
    "镜光所照,邪魔退避",
    { defensePct: 0.06 },
    "镜光护体",
    "每 4 回合镜面生辉,映出一层 18% 生命护盾",
    4,
    { type: "shield", pctMaxHp: 0.18 },
    "shield",
  ),
  f(
    "af_fuyao",
    "缚妖索",
    "mortal",
    4,
    "捆过大妖的绳索,妖气犹存",
    { speed: 0.05 },
    "缚妖",
    "每 4 回合束缚敌人,其攻击降低 20%",
    4,
    { type: "weaken", pct: 0.2 },
    "link",
  ),
  f(
    "af_leiyin",
    "雷音锤",
    "mortal",
    5,
    "锤落有雷音滚滚",
    { critRate: 0.03 },
    "雷击",
    "每 3 回合降下雷霆,造成 260% 攻击伤害",
    3,
    { type: "damage", mult: 2.6 },
    "zap",
  ),
  f(
    "af_yujing",
    "玉净瓶",
    "mortal",
    6,
    "瓶中甘露,可涤荡伤痕",
    { maxHpPct: 0.08, qiRegen: 0.06, overhealShield: 0.3 },
    "甘露",
    "每 4 回合瓶中甘露自生,回复 20% 生命",
    4,
    { type: "heal", pctMaxHp: 0.2 },
    "flask",
  ),
  f(
    "af_bagua",
    "八卦炉",
    "mortal",
    7,
    "炉中真火昼夜不熄",
    { attackPct: 0.08, alchemyYield: 0.1 },
    "炉火纯青",
    "每 3 回合喷出三昧真火,造成 300% 攻击伤害",
    3,
    { type: "damage", mult: 3.0 },
    "flame",
  ),
  f(
    "af_dinghai",
    "定海珠",
    "mortal",
    8,
    "一珠定四海,风浪不兴",
    { defensePct: 0.08, damageReduction: 0.04 },
    "定海",
    "每 4 回合珠光定海,托起 22% 生命护盾",
    4,
    { type: "shield", pctMaxHp: 0.22 },
    "droplets",
  ),
  f(
    "af_youming",
    "幽冥幡",
    "mortal",
    9,
    "幡动之处,阴风怒号",
    { damageBonus: 0.06, lowHpDamage: 0.1 },
    "摄魂",
    "每 4 回合摄敌心魂,其攻击降低 25%",
    4,
    { type: "weaken", pct: 0.25 },
    "ghost",
  ),
  f(
    "af_qianji",
    "千机伞",
    "mortal",
    10,
    "伞骨千机,开合皆杀阵",
    { dodgeRate: 0.05, defensePct: 0.06, shieldPower: 0.08 },
    "伞阵",
    "每 4 回合伞骨千机齐张,撑开 26% 生命护盾",
    4,
    { type: "shield", pctMaxHp: 0.26 },
    "umbrella",
  ),
  f(
    "af_zhenyue",
    "镇岳印",
    "mortal",
    11,
    "大印如山,落下时天地都沉了沉",
    { attackPct: 0.175 },
    "镇岳",
    "每 3 回合大印镇压,造成 340% 攻击伤害",
    3,
    { type: "damage", mult: 3.4 },
    "mountain",
  ),
  f(
    "af_shehun",
    "摄魂铃",
    "mortal",
    12,
    "铃声入耳,神魂欲裂",
    { critDamage: 0.175 },
    "摄魂音",
    "每 4 回合铃音慑敌,其攻击降低 30%",
    4,
    { type: "weaken", pct: 0.3 },
    "bell",
  ),
  f(
    "af_xingpan",
    "周天星盘",
    "fine",
    13,
    "推演周天,窥探命数",
    // 推演得见的,自然打得中 —— 这是本池里唯一带命中的法宝,专治幻影(见 SpecialKey accuracy)
    { luck: 0.06, cultivationSpeed: 0.06, accuracy: 0.06 },
    "星辉",
    "每 4 回合引星辉入体,回复 24% 生命",
    4,
    { type: "heal", pctMaxHp: 0.24 },
    "star",
  ),
  f(
    "af_chixiao",
    "赤霄鼎",
    "fine",
    14,
    "鼎中可炼万物,亦可炼敌",
    { attackPct: 0.12, maxHpPct: 0.08 },
    "鼎炼",
    "每 3 回合鼎压四方,造成 380% 攻击伤害",
    3,
    { type: "damage", mult: 3.8 },
    "flame",
  ),
  f(
    "af_bishui",
    "碧水珠",
    "fine",
    15,
    "珠内自有一方碧海",
    { maxHpPct: 0.216, qiRegen: 0.18 },
    "碧波",
    "每 4 回合碧波洗身,回复 28% 生命",
    4,
    { type: "heal", pctMaxHp: 0.28 },
    "droplets",
  ),
  f(
    "af_shiling",
    "噬灵幡",
    "fine",
    16,
    "幡面绣着无数张开的口",
    { damageBonus: 0.1, lifesteal: 0.04 },
    "噬灵",
    "每 3 回合幡卷灵力,造成 400% 攻击伤害",
    3,
    { type: "damage", mult: 4.0 },
    "ghost",
  ),
  f(
    "af_taixu",
    "太虚镜",
    "fine",
    17,
    "照见太虚,万法无所遁形",
    { defensePct: 0.216, damageReduction: 0.093 },
    "太虚照影",
    "每 4 回合太虚垂幕,拢住 32% 生命护盾",
    4,
    { type: "shield", pctMaxHp: 0.32 },
    "shield",
  ),
  f(
    "af_zhanxian",
    "斩仙飞刀",
    "fine",
    18,
    "刀出请君入瓮,仙人亦难幸免",
    { critRate: 0.06, critDamage: 0.25 },
    "斩仙",
    "每 3 回合飞刀取首,造成 460% 攻击伤害",
    3,
    { type: "damage", mult: 4.6 },
    "sword",
  ),
  f(
    "af_hundun",
    "混沌钟",
    "divine",
    19,
    "钟声荡开,时光都慢了半拍",
    { attackPct: 0.0521, defensePct: 0.0521, maxHpPct: 0.0521 },
    "混沌钟鸣",
    "每 3 回合钟镇万物,造成 205% 攻击伤害",
    3,
    { type: "damage", mult: 2.05 },
    "bell",
  ),
  f(
    "af_zaohua",
    "造化玉碟",
    "divine",
    20,
    "记载造化至理的残碟",
    { cultivationSpeed: 0.0923, breakthroughRate: 0.0185, luck: 0.0369 },
    "造化",
    // pctMaxHp 取 0.164:基底 × 神品倍率 3.082 ≈ 原 0.4 × 精品倍率 1.265(神通 -0.1% 内,与其它重排件同级)
    "每 4 回合造化加身,回复 16.4% 生命",
    4,
    { type: "heal", pctMaxHp: 0.164 },
    "star",
  ),

  // ============ 仙界及以上法宝(tier 21+)============
  f(
    "af_xianding",
    "仙鼎",
    "excellent",
    23,
    "一鼎仙火不熄,药气缭绕可愈百伤",
    { maxHpPct: 0.18, qiRegen: 0.18 },
    "仙火回春",
    "每 4 回合仙火护主,回复 42.4% 生命",
    4,
    { type: "heal", pctMaxHp: 0.424 },
    "flask",
  ),
  f(
    "af_xianqin",
    "仙琴",
    "excellent",
    23,
    "琴音出则万籁寂,敌势为之一挫",
    { attackPct: 0.06, luck: 0.04 },
    "摄心",
    "每 4 回合琴音摄神,打断敌人这一手",
    4,
    { type: "stun" },
    "scroll",
  ),
  f(
    "af_shenzhong",
    "神钟",
    "profound",
    28,
    "钟声一响,神域同震",
    { defensePct: 0.132, damageReduction: 0.076 },
    "神钟护体",
    "每 4 回合神钟自成壁垒,获得 25.5% 生命护盾",
    4,
    { type: "shield", pctMaxHp: 0.255 },
    "bell",
  ),
  f(
    "af_shenbian",
    "神鞭",
    "profound",
    28,
    "一鞭抽落星辰,余响三日不绝",
    { attackPct: 0.07, speed: 0.05 },
    "裂星",
    "每 4 回合挥鞭裂其护体,余下回合敌人防御降低 30%",
    4,
    { type: "sunder", pct: 0.3 },
    "wand",
  ),
  f(
    "af_hundunfu",
    "混沌开天斧",
    "divine",
    31,
    "一切尚未开始时,它便在此",
    { attackPct: 0.058, armorPen: 0.0435 },
    "开天",
    "每 3 回合开天一击,造成 274% 攻击伤害",
    3,
    { type: "damage", mult: 2.74 },
    "axe",
  ),
  f(
    "af_benyuanzhu",
    "本源珠",
    "earth",
    31,
    "珠中一界,自成生灭",
    { cultivationSpeed: 0.138, maxHpPct: 0.104 },
    "本源滋养",
    "每 4 回合本源涌动,回复 33.2% 生命",
    4,
    { type: "heal", pctMaxHp: 0.332 },
    "gem",
  ),
  // 高界补两件:法宝位只有两个,一个界域若只给两件,「带上就完事」——取舍就没有了
  f(
    "af_xianjian",
    "青锋仙剑",
    "spirit",
    23,
    "剑光过处,仙庭无声",
    { attackPct: 0.142, critRate: 0.071 },
    "斩尘",
    "每 3 回合剑气纵横,造成 490% 攻击伤害",
    3,
    { type: "damage", mult: 4.9 },
    "sword",
  ),
  f(
    "af_yunwen",
    "云纹仙印",
    "spirit",
    23,
    "印上云纹流动,身随云走",
    { speed: 0.073, dodgeRate: 0.059 },
    "云行",
    "每 4 回合踏云掠影,获得 27.7% 生命护盾",
    4,
    { type: "shield", pctMaxHp: 0.277 },
    "wind",
  ),
  f(
    "af_zhenshen",
    "镇神印",
    "profound",
    28,
    "一印落下,神域皆静",
    { damageReduction: 0.05, maxHpPct: 0.07 },
    "镇神",
    "每 4 回合镇压四方,定住敌人这一手",
    4,
    { type: "stun" },
    "gem",
  ),
  f(
    "af_shenlei",
    "神雷珠",
    "profound",
    28,
    "珠内藏一道不散的神雷",
    { attackPct: 0.127, damageBonus: 0.127 },
    "雷殛",
    "每 3 回合引雷加身,造成 477% 攻击伤害",
    3,
    { type: "damage", mult: 4.77 },
    "zap",
  ),
  f(
    "af_qinglian",
    "混沌青莲",
    "earth",
    31,
    "莲开于混沌未判之时,不染不灭",
    { cultivationSpeed: 0.113, qiRegen: 0.113 },
    "莲开",
    "每 4 回合青莲护身,获得 24.9% 生命护盾",
    4,
    { type: "shield", pctMaxHp: 0.249 },
    "leaf",
  ),
  f(
    "af_xujiesuo",
    "虚界梭",
    "earth",
    31,
    "一梭穿虚,来去皆不留痕",
    { luck: 0.06, dropRate: 0.06, explorationSpeed: 0.06 },
    "虚空挪移",
    /*
     * `pct` 0.2 → 0.24:0.2 × 地品倍率 1.924 = 0.385,低于 t25 玉京道印的 0.420 ——
     * t31 的法宝比 t25 的还弱。0.24 × 1.924 = 0.462,既高于 t25、又在 0.5 封顶之下。
     */
    "每 4 回合挪移虚界,敌人伤害降低 24%",
    4,
    { type: "weaken", pct: 0.24 },
    "sparkles",
  ),

  // ============ 仙界初段(21-25 阶)============
  // 与装备同一条理由:仙界原本四件法宝全在 23 阶,刚飞升的真仙一路上捡到的东西
  // 与「过仙门者方称仙人」毫无关系。此为仙界两端补上本界域的名目与手艺。
  f(
    "af_yunhai",
    "云海幡",
    "excellent",
    21,
    "幡一展,周身便是过仙门那一日的云海",
    { dodgeRate: 0.057, speed: 0.071 },
    "云障",
    "每 4 回合云海四合,获得 30% 生命护盾",
    4,
    { type: "shield", pctMaxHp: 0.3 },
    "cloud",
  ),
  f(
    "af_xinggui",
    "星轨盘",
    "excellent",
    22,
    "盘上星轨自行转动,转一圈便是一劫",
    { accuracy: 0.063, critRate: 0.032 },
    "星陨",
    "每 3 回合引星陨落,造成 529% 攻击伤害",
    3,
    { type: "damage", mult: 5.29 },
    "star",
  ),
  f(
    "af_xuanxu",
    "玄虚拂尘",
    "spirit",
    24,
    "拂尘一扬,扫落的不只是尘",
    { attackPct: 0.06, damageBonus: 0.05 },
    "拂尘",
    "每 3 回合扫落敌人气机,造成 230% 攻击伤害并回复其中 60%",
    3,
    { type: "drain", mult: 2.3, healPct: 0.6 },
    "wind",
  ),
  f(
    "af_yujingyin",
    "玉京道印",
    "spirit",
    25,
    "玉京山上的一枚旧印,落印处仙兵皆伏",
    { defensePct: 0.07, shieldPower: 0.08 },
    "玉京",
    /*
     * `pct` 0.21 → 0.29:0.21 × 灵品倍率 1.449 = 0.304,与 t12 摄魂铃(凡品,
     * 0.3 × 1.0 = 0.30)**几乎相同** —— 相差 13 层,效果却没变,玩家换这件等于白换。
     * 这正是 artifactGrowth 那段注释描述的问题在 weaken 族上的翻版
     * (那一族不要求增长率是因为有封顶,但「同族同级差要能看出来」仍成立)。
     * 0.29 × 1.449 = 0.420,与 t12 的 0.30 拉开,又仍在 0.5 封顶之下。
     */
    "每 4 回合玉京垂护,敌人伤害降低 29%",
    4,
    { type: "weaken", pct: 0.29 },
    "gem",
  ),

  // ============ 神界初段(26-29 阶)============
  f(
    "af_shenyuling",
    "神域令旗",
    "spirit",
    26,
    "旗出则一方神域随旗而动",
    { attackPct: 0.184, speed: 0.132 },
    "神域",
    "每 3 回合神域压落,造成 519% 攻击伤害",
    3,
    { type: "damage", mult: 5.19 },
    "shield",
  ),
  f(
    "af_yunshengu",
    "陨神战鼓",
    "spirit",
    27,
    "鼓面蒙的是陨神之皮,一响便摄人心神",
    { damageBonus: 0.06, critDamage: 0.12 },
    "战鼓",
    "每 3 回合鼓声催战,造成 250% 攻击伤害并回复其中 50%",
    3,
    { type: "drain", mult: 2.5, healPct: 0.5 },
    "bell",
  ),
  f(
    "af_wanshendeng",
    "万神灯",
    "profound",
    28,
    "灯里燃的是万神殿堂聚了万年的香火",
    { maxHpPct: 0.07, regenPerRound: 0.01 },
    "香火",
    "每 4 回合香火回照,回复 33.9% 生命",
    4,
    { type: "heal", pctMaxHp: 0.339 },
    "flame",
  ),
  f(
    "af_diquefu",
    "帝阙神符",
    "profound",
    29,
    "符上只有一个字,却是帝阙之下九千级天阶的凭据",
    /*
     * 原值是 `{ breakthroughRate: 0.123, luck: 0.145 }` —— 而装备池里
     * `breakthroughRate` 的上限是 0.06,这一条被动等于「+12.3% 突破成功率」,
     * 比任何一件装备都强一倍。`breakthroughRate` 是直接加在突破成功率上的
     * (见 core/breakthrough),不是衰减型词条,所以这个越界能在实际判定里兑现。
     *
     * 收到 0.055(略低于装备上限),把省下的预算挪给 `luck` —— 符还是那枚符,
     * 「帝阙之下九千级天阶的凭据」这层意思靠幸运与护盾,不靠硬提突破率。
     */
    { breakthroughRate: 0.055, luck: 0.14 },
    "帝威",
    "每 4 回合帝威加身,获得 27% 生命护盾",
    4,
    { type: "shield", pctMaxHp: 0.27 },
    "scroll",
  ),

  // ============ 混沌海(30-32 阶)============
  f(
    "af_zhenlingfan",
    "真灵幡",
    "earth",
    30,
    "幡上真灵浮沉,似是徘徊又似在守着什么",
    { cultivationSpeed: 0.117, qiRegen: 0.134 },
    "真灵",
    "每 4 回合真灵回照,回复 31.3% 生命",
    4,
    { type: "heal", pctMaxHp: 0.313 },
    "ghost",
  ),
  /*
   * 鸿蒙尺的主动原与混沌开天斧**同名同为「开天」**,说明也只差两个百分点
   * (208% / 210% 攻击伤害)—— 两件神品同时在身时,战斗里读到的是同一个招式。
   * 而它的名头说的是「一尺量的是天地未判时的长短」:**量**,不是**劈**。
   *
   * 故换成它自己的话:一尺量过,敌人出手就被量短了一截 → 削弱(weaken)。
   * 与开天斧的纯伤害错开成一攻一削,两件神品终于讲得出分别。
   *
   * 数值:削弱族最深处原为虚界梭(t31 地品)0.385,神品须不低于它,又须低于顶
   * 0.5(留祭炼空间)。0.16 × 神品倍率 3.082 = **0.493**,两边都守得住。
   * 破甲(0.462)不行 —— 同族的神鞭(t28 玄品)零重就在 0.5 的顶上,会被判据
   * 拦成「深处反而更浅」(artifactLadder 当场红),那是判据对、取值错。
   */
  f(
    "af_hongmengchi",
    "鸿蒙尺",
    "divine",
    31,
    "一尺量的是天地未判时的长短",
    { armorPen: 0.0435, damageBonus: 0.0435 },
    "量天",
    "每 4 回合以尺量其出手,余下回合敌人攻击降低 16%",
    4,
    { type: "weaken", pct: 0.16 },
    "wand",
  ),
  f(
    "af_benyuanlian",
    "本源莲台",
    "immortal",
    32,
    "莲台托着一点本源,任劫火也烧不动",
    { defensePct: 0.104, damageReduction: 0.05 },
    "本源",
    "每 4 回合本源护持,获得 19.5% 生命护盾",
    4,
    { type: "shield", pctMaxHp: 0.195 },
    "leaf",
  ),
  /*
   * 高品阶法宝此前各只有**一件**:`immortal` 只有本源莲台、`heaven` 只有归墟混沌盏
   * (`earth` 五件、`divine` 五件)。摸到仙界之后,本境界的法宝池只有一个选项 ——
   * 与「每境都有新东西」是同一类问题,只是发生在法宝上。
   *
   * 补三件:一件仙品、两件天品。节拍分散(3 回合 / 4 回合 / 随身常在),
   * 免得把 `usage.md` 记的节拍分布压偏。
   */
  f(
    "af_yaochi",
    "本源玉液",
    "immortal",
    32,
    "本源的一勺水,倒进谁的杯里,谁的杯子就成了宝器",
    { cultivationSpeed: 0.14, regenPerRound: 0.012 },
    "玉液",
    "每 4 回合玉液自生,回复 30% 气血并解除一层减益",
    4,
    { type: "heal", pctMaxHp: 0.3 },
    "droplets",
  ),
  f(
    "af_tiangu",
    "神鼓雷音",
    "heaven",
    32,
    "鼓声一响,天地同频 —— 听得见的人,出手也跟着快了",
    { attackPct: 0.1, speed: 0.06 },
    "雷音",
    "每 3 回合擂鼓,造成 330% 攻击伤害并回复其中 45%",
    3,
    { type: "drain", mult: 3.3, healPct: 0.45 },
    "zap",
  ),
  f(
    "af_zhaoyaojing",
    "照真古镜",
    "heaven",
    30,
    "镜面磨了三千年,照什么都是原形",
    { accuracy: 0.06, critRate: 0.02 },
    "照影",
    "每 4 回合照影,余下回合敌人防御降低 50%",
    4,
    { type: "sunder", pct: 0.5 },
    "circle-dot",
  ),
  f(
    "af_shenmojing",
    "神魔镜",
    "divine",
    32,
    "镜里照出的是魔,镜外站着的是神",
    { accuracy: 0.06, damageBonus: 0.05 },
    "神魔",
    "每 3 回合神魔噬影,造成 260% 攻击伤害并回复其中 60%",
    3,
    { type: "drain", mult: 2.6, healPct: 0.6 },
    "circle-dot",
  ),

  /*
   * 第一件防身型法宝。
   *
   * 前面 32 件全在回答「我怎么打你」,没有一件回答「我扛得住你的阴招」。
   * 而震慑是玩家唯一无从招架的状态(十三种敌人会摄魂,中了就是白丢一回合),
   * 战后分析还会明说「N 个回合被震慑打断,节奏尽失」—— 报了病因,却无药可抓。
   * interval 记 1:它不是「每 N 回合出手」,而是随身常在(见 combat.tryStun)。
   */
  f(
    "af_wuxiangzhu",
    "无相念珠",
    "earth",
    31,
    "一串旧念珠,珠子已被摩得发亮",
    { damageReduction: 0.05, maxHpPct: 0.06 },
    "定念",
    "受慑时以七成概率当场挣脱,那一手照出",
    1,
    { type: "purge", pct: 0.7 },
    "circle-dot",
  ),
  /*
   * 天品:九档里此前**唯独这一档**是空的(见文件头的分布表)。
   * 对玩家来说,那是从地品一路炼上来、在仙品之前撞上的一段空路 ——
   * 而 ui/qualityTier 早已把「天品起盖阴文小章」当正常档在用。
   *
   * ## 为什么挂在数组末尾,而不是按 fromTier 排进混沌海那一段
   *
   * 自检夹具 `scripts/lib/fullArtifactFixture.ts` 按**数组下标**分配祭炼等级
   * ((index + 4) % 10),并靠这个偏移让"回翻窗首卡炼化后恰好越过窗界"。
   * 在中间插一件会让它之后每一件的等级整体错位,那个"恰好"就不再成立 ——
   * 实测正是这么把 195 档的法宝改序判据撞红的。挂末尾,下标与等级都不动。
   *
   * 排序本身不靠数组位置:界面按「品质降序 → 祭炼高低 → 名」现排。
   */
  f(
    "af_guixuzhan",
    "归墟混沌盏",
    "heaven",
    31,
    "盏底盛着归墟的一线暗流,饮尽了,连名字也留不下",
    { damageBonus: 0.07, maxHpPct: 0.1 },
    "归墟",
    "每 3 回合倾盏,造成 300% 攻击伤害并回复其中 40%",
    3,
    { type: "drain", mult: 3.0, healPct: 0.4 },
    "flask",
  ),
];

const BY_ID = new Map(ARTIFACTS.map((x) => [x.id, x]));

export function artifactDef(id: string): ArtifactDef | undefined {
  return BY_ID.get(id);
}

/** 法宝每级对被动/主动数值的增幅 */
export const ARTIFACT_LEVEL_BONUS = 0.08;
export const ARTIFACT_MAX_LEVEL = 9;
export const ARTIFACT_UP_WUDAO_BASE = 6;
export const ARTIFACT_UP_STONE_TIER = 40;

/**
 * 单项效果的封顶 —— 数值只写在这里,战斗与界面文案都读它。
 *
 * 从前这几个上限各写在 combat.ts 的分支里(0.5 / 0.9 / 1),而界面上的神通说明
 * 是**手写死的基线文案**:祭炼到九重时,战斗按 ×1.72 算,卡片上印的还是原来的数
 * (实测玄虚拂尘:说明「造成 230% 攻击伤害」,真打出去是 395.6%)。
 * 故把上限收成一份,由同一处给出「某等级下真正生效的数值」(见 artifactValue)。
 *
 * ## 顶是绝对的:品阶只改变「多早到顶」
 *
 * 两个顶是**规则**:回补不超过打出去的那一份(1.0)、挣脱概率最高九成
 * (「再高也不该等于免疫」)。规则不随品阶浮动 —— 一件地品的无相念珠零重就顶在
 * 九成(×1.92 之后的 134% 被截掉),神魔镜的回补零重就吃满十成。这不是漏乘:
 * 品阶买的是更早到顶(把念珠的标签压回凡品,它要炼到第 4 重才摸到九成)。
 *
 * 破甲/削弱的 50% 是**平衡顶**,不是规则:一个法宝位最多把敌手的护甲或攻势砍掉
 * 一半 —— 与修士自己的减伤带同一量级(玩家侧 damageReduction 软顶 0.55、
 * 硬顶 MITIGATION_CAP 0.75),再往上,一件法宝就把敌人变成木桩。故一样定死,
 * 也正因为定死,高品阶的破甲件零重就在顶上,祭炼只涨它的被动。
 */
export const ARTIFACT_WEAKEN_CAP = 0.5;
export const ARTIFACT_SUNDER_CAP = 0.5;
export const ARTIFACT_PURGE_CAP = 0.9;
export const ARTIFACT_DRAIN_HEAL_CAP = 1;

/**
 * 品阶对法宝数值的放大指数。
 *
 * 与装备那条(EQUIP_QUALITY_FLAT_EXP = 1.8)刻意分开:法宝只占两个槽位、是**第二来源**,
 * 同一条陡梯挂上去,「先看构筑、再攒一件好的」会变成「先看抽到几件神品」。
 * 0.5 的指数把品质倍率(凡 1.0 → 神 9.5)开方成 1.0 → 3.08:每高一档约 ×1.14,
 * 同一件法宝,神品约等于凡品的三个 —— 品阶拉开了台阶,却没盖过「越深的地界越强」这条主轴。
 */
export const ARTIFACT_QUALITY_EXP = 0.5;

/** 品质倍率(凡品 1.0 → 神品 ≈3.08;`quality` 倍率的开方,见 ARTIFACT_QUALITY_EXP) */
export function artifactQualityMult(quality: QualityId): number {
  return Math.pow(qualityDef(quality).mult, ARTIFACT_QUALITY_EXP);
}

/**
 * 祭炼等级的形状收口:非有限值按 0、负数归 0、超过上限夹回、再取整。
 *
 * 以前是 `Math.floor(level || 0)` —— 对「坏档里被写成对象 / 字符串」的 level
 * 会得到 NaN,于是卡片印「祭炼 NaN/9 重」、被动行印 NaN（F53）。
 * 这是**纯函数的定义域守卫**,合法 0..9 与旧实现逐位等价（见 fuzz 的守卫）;
 * 持久化那一侧仍由 `inventory.sanitize()` 把存档修成形。
 */
function safeLevel(level: number): number {
  if (!Number.isFinite(level)) return 0;
  return Math.max(0, Math.min(ARTIFACT_MAX_LEVEL, Math.floor(level)));
}

/** 祭炼等级带来的效果倍率(越界等级钳回 0..上限) */
export function artifactLevelMult(level: number): number {
  return 1 + safeLevel(level) * ARTIFACT_LEVEL_BONUS;
}

export interface ArtifactValue {
  /** 被动(凡品零重基线 × 品阶 × 祭炼) */
  passive: StatMods;
  /** 神通(同一倍率,并含封顶) */
  active: ArtifactEffectValues;
}

export interface ArtifactEffectValues {
  /** 主体数值(伤害倍率 / 生命百分比 / 削弱破甲比例,小数口径) */
  amount: number;
  /** 吸命的回血比例(只有 drain 有) */
  heal?: number;
}

/**
 * 法宝数值的**唯一出口**:
 *
 *   基础值 × 品阶倍率(def.quality) × 祭炼倍率(level)
 *
 * 表里的 passive / active.effect 是**凡品零重基线** —— 算式里的第一个因子,
 * 不是玩家会看到的数(见文件头)。两条放大只在这里做一次:属性汇总、背包卡片、
 * 图鉴、战斗、构筑模拟读的都是这一份,谁也不会自己再乘一遍。
 *
 * 从前这两条乘法散在四处(属性汇总 store/inventory、背包卡片、图鉴、构筑模拟),
 * 谁改了增幅率都得改四回 —— 漏掉的那一处就会安静地说错话。
 */
export function artifactValue(def: ArtifactDef, level = 0): ArtifactValue {
  const mult = artifactQualityMult(def.quality) * artifactLevelMult(level);
  const passive: StatMods = {};
  for (const k in def.passive) {
    const key = k as keyof StatMods;
    passive[key] = (def.passive[key] ?? 0) * mult;
  }
  return { passive, active: effectValuesAt(def.active.effect, mult) };
}

/**
 * 某倍率下神通**真正生效**的数值(含封顶)。
 *
 * 只有 artifactValue 会调它 —— 战斗与文案读同一份结果,「显示的数字」与
 * 「打出来的数字」不可能再分叉。
 */
function effectValuesAt(eff: ArtifactEffect, mult: number): ArtifactEffectValues {
  switch (eff.type) {
    case "damage":
      return { amount: eff.mult * mult };
    case "drain":
      return {
        amount: eff.mult * mult,
        heal: Math.min(ARTIFACT_DRAIN_HEAL_CAP, eff.healPct * mult),
      };
    case "heal":
    case "shield":
      return { amount: eff.pctMaxHp * mult };
    case "weaken":
      return { amount: Math.min(ARTIFACT_WEAKEN_CAP, eff.pct * mult) };
    case "sunder":
      return { amount: Math.min(ARTIFACT_SUNDER_CAP, eff.pct * mult) };
    case "purge":
      return { amount: Math.min(ARTIFACT_PURGE_CAP, eff.pct * mult) };
    case "stun":
      // 震慑没有数值 —— 它掐掉的是敌手那一手,不是打掉多少血
      return { amount: 0 };
  }
}

/** 中文成数(净念写的是「七成」而不是「70%」,缩放后得换同一个字的说法) */
const CHENG_WORDS = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十"] as const;

/**
 * 法宝神通在某祭炼等级下的说明。
 *
 * 做法是**把原说明里的数值换掉**,而不是另写一份模板:文案的措辞(「云海四合」
 * 「扫落敌人气机」)是手写的,只有数字会随品阶与祭炼变。**凡品零重**时结果与原
 * 说明逐字相同 —— 这条由 artifactEffects.spec 守着(它就是拿 desc 与 effect 对账的);
 * 品阶高于凡品的那几件,零重就与 desc 不同,那正是这套算法的意思。
 */
export function artifactActiveText(def: ArtifactDef, level = 0): string {
  const values = artifactValue(def, level).active;
  const eff = def.active.effect;
  if (eff.type === "stun") return def.active.desc;
  if (eff.type === "purge") {
    const cheng =
      CHENG_WORDS[
        Math.max(0, Math.min(CHENG_WORDS.length - 1, Math.round(values.amount * 10) - 1))
      ]!;
    return def.active.desc.replace(/[一二三四五六七八九十]成/, `${cheng}成`);
  }
  // 主体数值:吸命有两个百分数(打出的、回补的),其余只有一个
  const pct = formatPercent(values.amount);
  let text = def.active.desc.replace(/(\d+(?:\.\d+)?)\s*%/, pct);
  if (eff.type === "drain" && values.heal !== undefined) {
    text = text.replace(/(回复其中\s*)(\d+(?:\.\d+)?)\s*%/, `$1${formatPercent(values.heal)}`);
  }
  return text;
}

/** 法宝祭炼等级的说法 —— 「阶」是区域层级与装备层级的词,这里另立一名免得两件事混作一件 */
export function artifactLevelLabel(level: number): string {
  return `祭炼 ${safeLevel(level)}/${ARTIFACT_MAX_LEVEL} 重`;
}

/** 某类效果的封顶(没有封顶的返回 undefined)—— 与 effectValuesAt 用的是同一批常数 */
function effectCap(eff: ArtifactEffect): number | undefined {
  switch (eff.type) {
    case "weaken":
      return ARTIFACT_WEAKEN_CAP;
    case "sunder":
      return ARTIFACT_SUNDER_CAP;
    case "purge":
      return ARTIFACT_PURGE_CAP;
    default:
      return undefined;
  }
}

export interface ArtifactNextLevelGain {
  /** 目标重数(即 level + 1) */
  level: number;
  /** 各被动项的现值 → 下一重值 */
  passive: { key: AnyStatKey; from: number; to: number }[];
  /** 神通主体数值;震慑没有数值,故为 null */
  active: { from: number; to: number; capped: boolean } | null;
  /** 吸命的回补比例(只有吸命有) */
  heal?: { from: number; to: number; capped: boolean };
}

/**
 * 祭炼到下一重,具体能多拿多少。
 *
 * 炼化按钮此前只报代价(悟道点 × 灵石),收益留给玩家自己按 ×1.08 心算 ——
 * 而「值不值」正是按下之前要想清楚的事。这里把下一重的账算好交给界面:
 * 被动逐项、神通主体、吸命的回补,顶上封顶的也标出来(再炼也不会更多了)。
 * 已至满重返回 null。
 */
export function artifactNextLevelGain(def: ArtifactDef, level = 0): ArtifactNextLevelGain | null {
  const lv = safeLevel(level);
  if (lv >= ARTIFACT_MAX_LEVEL) return null;
  const next = lv + 1;
  const now = artifactValue(def, lv);
  const later = artifactValue(def, next);
  const from = now.active;
  const to = later.active;
  const passive = Object.keys(def.passive).map((k) => {
    const key = k as AnyStatKey;
    return { key, from: now.passive[key] ?? 0, to: later.passive[key] ?? 0 };
  });
  const cap = effectCap(def.active.effect);
  return {
    level: next,
    passive,
    active:
      def.active.effect.type === "stun"
        ? null
        : {
            from: from.amount,
            to: to.amount,
            capped: cap !== undefined && to.amount >= cap - 1e-9,
          },
    heal:
      to.heal === undefined
        ? undefined
        : { from: from.heal ?? 0, to: to.heal, capped: to.heal >= ARTIFACT_DRAIN_HEAL_CAP - 1e-9 },
  };
}

/**
 * 法宝位:开局 1 位,元婴(第 3 大境界)起再开 1 位。
 *
 * 这条规则此前写在两处(界面的槽位显示、切换构筑时的截断),数字各写各的;
 * 界面还会把门槛写成「元婴境开启第二法宝位」——境界改名或门槛挪动,文案就撒谎。
 * 故门槛与上限一并放这里,两边都读同一份。
 */
export const ARTIFACT_SLOT_UNLOCK_MAJOR = 3;
export const ARTIFACT_MAX_SLOTS = 2;

/** 某大境界下可用几个法宝位 */
export function artifactSlotsFor(major: number): number {
  return major >= ARTIFACT_SLOT_UNLOCK_MAJOR ? ARTIFACT_MAX_SLOTS : 1;
}
