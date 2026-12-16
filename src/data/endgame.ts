/** 真仙终局数据 —— 道途 / 特殊规则世界 / 天道试炼 / 天道熔炉 */
import type {
  CelestialWorldDef,
  DaoPathDef,
  TrialDef,
  WorldFoeShape,
  WorldRouteNode,
} from "@/types";
import { RESOURCE_LABELS } from "@/data/resourceNames";
import { STAT_NAMES } from "@/data/statNames";
import { formatSignedPercent } from "@/utils/format";

// ============ 道途:此道在世,一切战斗皆循此规则 ============

/**
 * 镇岳道的三个数 —— 卡面 `ruleText` 与 `rules` 同读这一处。
 *
 * 起因:卡面曾写「自身造成伤害 -12%」,而 `rules.damageBonus` 是 **-0.1**。
 * 差两个百分点,没人会红 —— 直到「章法里的数必须能在实现里找到」那条判据
 * 把两个数分别扫出来比对(见 core/daoPathCoverage.spec)。
 * 与洞府卡面那条同一条纪律:卡面与闸门读同一枚数。
 */
const ZHENYUE_OPEN_SHIELD = 0.16;
const ZHENYUE_SHIELD_POWER = 0.12;
const ZHENYUE_DAMAGE_COST = -0.1;

export const DAO_PATHS: DaoPathDef[] = [
  {
    id: "sword",
    name: "剑道",
    seal: "剑",
    desc: "一剑破万法。极致的锋锐,换走厚重的余地",
    ruleText: ["暴击率 +10%,暴击伤害 +35%", "攻击无视敌方 15% 防御", "自身受到伤害 +10%"],
    rules: {
      playerExtraMods: { critRate: 0.1, critDamage: 0.35, armorPen: 0.15, damageReduction: -0.1 },
    },
    /*
     * 两处「层」是**两个不同的量**,此前都叫「剑意 N 层」:
     *   · 剑意纯度:道途够纯才给的,0~4 层,上限由判据条数决定(天界页显示);
     *   · 蓄势层:远征里每胜一场 +1,没有上限(远征在途面板显示)。
     * 玩家在同一作里读到两个同名不同量的数 —— 故一处叫「剑意」,一处叫「蓄势」。
     * 名称与上限都随下面 `core/daoDepth` 的常量走。
     */
    deepText: [
      "剑意:道途越纯,剑意越盛——主流派成形、不涉副体系、法宝不过一件、不修回血之术,至多四层,每层伤害 +4%、暴击率 +2%",
      "蓄势:远征每胜一场,蓄势再添一层(与剑意不同,它没有上限,只看这一趟赢了几场)",
    ],
  },
  {
    /*
     * 镇岳道 —— 护盾流的终局之路。
     *
     * 补它的理由:构筑判定只认六种形状(core/buildSim 的 BUILD_PROFILES),
     * 其中罡盾流的核心是起手给盾与盾的厚度;而七条道途里没有一条打这张牌 ——
     * 剑道甚至带 damageReduction -0.1,对它是反向的。走罡盾流到终局的玩家
     * 七选一,每一条都等于把构筑的一半丢掉。判据见 core/daoPathCoverage.spec。
     */
    id: "zhenyue",
    name: "镇岳道",
    seal: "岳",
    desc: "以身为岳,先立于不败。护持越厚,反击的余地越大",
    /*
     * 词条名走 `STAT_NAMES`,不另起「护盾强度」这种自造名 —— 那个键在本仓叫
     * **罡盾增伤**,而它的机制是「身上有盾时伤害 ×1.14」,**盾的厚度一点没变**
     * (`core/combat.ts:380`)。玩家读到「护盾强度 +14%」会以为盾更厚,
     * 按错的模型去选一条一世只能选一次的路。
     */
    ruleText: [
      `起手获得护盾 ${formatSignedPercent(ZHENYUE_OPEN_SHIELD).replace("+", "")},有盾时${STAT_NAMES.shieldPower} ${formatSignedPercent(ZHENYUE_SHIELD_POWER)}`,
      `自身造成伤害 ${formatSignedPercent(ZHENYUE_DAMAGE_COST)}`,
    ],
    rules: {
      playerExtraMods: {
        shieldOnStart: ZHENYUE_OPEN_SHIELD,
        shieldPower: ZHENYUE_SHIELD_POWER,
        // 代价:护持换走锋芒 —— 与剑道「锋锐换厚重」正相反的一条路
        damageBonus: ZHENYUE_DAMAGE_COST,
      },
    },
    /*
     * 这一段此前承诺了两套**代码里不存在**的机制:「岳意四层(每层护盾强度 +6%、
     * 减伤 +2%)」与「远征每胜一场岳势再添一层」。
     *
     * 查证:`core/daoDepth.ts` 只有剑道的 `SWORD_LAYER_MODS` 与 sword/slaughter 两套
     * 逐胜叠层;`core/expedition.ts` 的 `perWinMods()` 对 zhenyue 返回 undefined;
     * `core/playerSnap.ts` 的纯度并入只认 `daoPath === "sword"`。即两套都没建。
     * 而道途**一世只能选一次**(`chooseDao` 见非空即拒),卡上这两行是决策依据。
     *
     * 更要命的是它连数都没对上:镇岳道只有 3 条纯度判据(主流派成形 / 无副体系 /
     * 法宝不过一件),却写「至多四层」—— 那是照抄剑道四条后的残留。
     *
     * 现在改成只写 `rules` 里**已兑现**的那两件(起手盾 + 有盾增伤 + 代价),
     * 与卡面 `ruleText` 同源。要恢复层数机制的话,先建机制再加文案。
     */
    deepText: [
      `岳意:开战即有护盾,持盾时${STAT_NAMES.shieldPower} ${formatSignedPercent(ZHENYUE_SHIELD_POWER)} —— 护持越稳,打出去的越重`,
      `以厚重换锋芒:自身造成伤害 ${formatSignedPercent(ZHENYUE_DAMAGE_COST)}。这一道不求速胜,求的是站到最后`,
    ],
  },
  {
    id: "longevity",
    name: "长生道",
    seal: "寿",
    desc: "不争一时之胜,只求万世长存",
    /*
     * 只承诺实现里真有的那一半：`healMult` 在 `core/combat.ts` 只乘 `healSelf`
     *（吸血 / 回复 / 法宝治疗），护盾量（开战盾 / 技能盾 / 长生印盾）一处都没乘。
     * 从前写「治疗与护盾效率 +50%」，护盾那一半是空头承诺（F35）；
     * 与 `gateRuleText` 对 healMult 的叫法（「治疗」）对齐。
     */
    ruleText: ["治疗效率 +50%", "护盾上限提升至 65%", "一切敌人生命 +10%"],
    rules: {
      healMult: 1.5,
      shieldCapRatio: 0.65,
      /*
       * 代价从 +20% 收到 +10%。
       *
       * 实测(6 构筑 × 5 世界 × 4 局 = 120 组):敌血 +20% 时长生道通过 57/120,
       * 而**无道途基线是 72/120** —— 一条「一世只能选一次」的路,选了反而净亏 15 场。
       * 它的收益(治疗 ×1.5、护盾上限 65%、长生印回血给盾)都是**慢热型**,
       * 而敌血 +20% 恰好把慢热最需要的回合数吃掉了:拖得越久,那一倍血量越难磨完。
       * 收到 +10% 后通过 77/120(净 +5),与它「不争一时之胜」的定位相符 —— 略赚,
       * 但远不如镇岳道(+29)那种直接加厚的路,仍是一个有取舍的选择。
       */
      enemyHpMult: 1.1,
      perRounds: { interval: 5, playerHealPct: 0.04, playerShieldPct: 0.04, enemyAtkGrowth: 0.06 },
    },
    deepText: [
      "长生印:每五回合得一印,恢复 4% 气血、凝 4% 护盾——越拖越强",
      "印生杀意:敌人攻势亦随之每印 +6%。长生不怕鏖战,最怕爆发",
    ],
  },
  {
    id: "fate",
    name: "天机道",
    seal: "机",
    desc: "窥破天机,亦被天机所窥。胜负交予概率",
    ruleText: ["敌我双方暴击率 +8%", "敌我双方闪避 +6%", "战局大起大落"],
    rules: {
      playerExtraMods: { critRate: 0.08, dodgeRate: 0.06 },
      enemyExtraMods: { critRate: 0.08, dodgeRate: 0.06 },
    },
    deepText: [
      "天机透视:远征启程前,可窥见敌人招式明细与此战胜算",
      "契约与路线的凶险,于你不再是未知数",
    ],
  },
  {
    id: "slaughter",
    name: "杀伐道",
    seal: "杀",
    desc: "以战证道。你我皆利刃,先断者输",
    ruleText: ["自身攻击 +25%", "一切敌人攻击 +15%", "战斗回合上限 -30%"],
    rules: { playerAtkMult: 1.25, enemyAtkMult: 1.15, maxRounds: 35 },
    deepText: [
      "杀意:远征每胜一场,伤害 +5%,层层递进",
      "速战之赏:远征总回合越短,道源加成越高(至多 +25%)",
    ],
  },
  {
    id: "lianzhu",
    name: "连珠道",
    seal: "珠",
    desc: "一击连着一击,流水不复,断者自乱",
    ruleText: ["己方连击率 +15%,连击伤害 +30%", "己方先手判定 +8%", "敌人生命 +5%"],
    rules: {
      /*
       * 代价从 +10% 收到 +5%。实测通过 65/120,而无道途基线 72/120 —— 净亏 7 场。
       * 连珠的收益(连击率/连击伤害/速度)全是**概率型**:多打一下、快一点,
       * 而敌血 +10% 是**确定型**的加厚。概率收益撞上确定代价,长期就是亏。
       * 收到 +5% 后通过 80/120(净 +8),与它「流水不争先」的定位相符。
       */
      playerExtraMods: { comboRate: 0.15, comboDamage: 0.3, speed: 0.08 },
      enemyHpMult: 1.05,
    },
    deepText: [
      "珠连:连击一旦起手便成势,每一记都更快、更密 —— 连击流的核心在这条道才真正成型",
      "流水不争先,争的是滔滔不绝;怕的是一瞬的爆发",
    ],
  },
  {
    id: "jieshi",
    name: "借势道",
    seal: "借",
    desc: "他强由他强,我借其势,反手一击。以守为攻,不先出手",
    /*
     * 「受击反伤 +20%」读不成概率:那个 20% 是**触发概率**(`rng.chance(counterRate)`),
     * 而「反伤强度 +50%」是反击威力。两处都改用 `STAT_NAMES` 的叫法
     * (反击概率 / 反击威力),不让玩家把它读成「反伤 +20% 伤害」。
     */
    ruleText: [
      `受击时 ${STAT_NAMES.counterRate} 18%,${STAT_NAMES.counterDamage} +50%`,
      "自身受到伤害 -13%",
      "敌人生命 +18%",
    ],
    rules: {
      playerExtraMods: { counterRate: 0.18, counterDamage: 0.5, damageReduction: 0.13 },
      enemyHpMult: 1.18,
    },
    /*
     * 原文写「凡敌攻我,**必**被我收势反掷 —— 敌人攻得越急,反得越狠」——
     * 两个绝对断言都与实现相反:
     *   · 反击是 `rng.chance(counterRate)` 的 20%,不是「必」;
     *   · 反击伤害是固定 `0.5 × (1 + counterDamage) × 反击方自己的攻击`
     *     (`core/combat.ts:448/406`),**与敌人打了多疼无关**。
     * 玩家照「越凶的敌人我越吃香」去挑高危险度地界会吃亏 —— 故按实现改写。
     */
    deepText: [
      "借势:凡敌攻我,有机可乘时收势反掷 —— 反的是你自己的力,不看敌人打得多急",
      "不先出手,最怕一击制敌的爆发;借的是势,还的是刀",
    ],
  },
  {
    id: "xuehe",
    name: "血河道",
    seal: "血",
    desc: "残血见真章。以血换血,越残越凶",
    ruleText: [
      "气血越低攻击越凶(低血伤害 +30%)",
      "造成伤害的 5% 化作气血",
      "对残血之敌斩杀 +20%",
      "敌人生命 +10%",
    ],
    rules: {
      /*
       * 代价从 +22% 收到 +10%。实测通过 65/120,而无道途基线 72/120 ——
       * 「越残越凶」这条路本该是高风险高回报,却先净亏 7 场:
       * 残血流最需要的是**快速把对手压到残血**,而 +22% 生命直接推远那个临界点,
       * 于是玩家在变强之前先被磨死。收到 +10% 后通过 80/120(净 +8)。
       */
      playerExtraMods: { lowHpDamage: 0.3, lifesteal: 0.05, executeDamage: 0.2 },
      enemyHpMult: 1.1,
    },
    deepText: [
      "血河:行将残败时反而才是你最强的时候 —— 残血愈战愈勇,吸血回命",
      "不敢残,就不配走这条道;最怕一击被人带走",
    ],
  },
];

export function daoPathDef(id: string): DaoPathDef | undefined {
  return DAO_PATHS.find((d) => d.id === id);
}

// ============ 天界敌人形状(相对玩家属性的比例) ============

function shape(
  name: string,
  icon: string,
  atkR: number,
  defR: number,
  hpR: number,
  speed: number,
  skills: WorldFoeShape["skills"],
  mods?: WorldFoeShape["mods"],
): WorldFoeShape {
  return { name, icon, atkR, defR, hpR, speed, skills, mods };
}

/** 路线节点构造 */
function node(
  id: string,
  name: string,
  desc: string,
  foe: WorldFoeShape,
  bonus: number,
  riskText: string,
  rules?: WorldRouteNode["rules"],
): WorldRouteNode {
  return { id, name, desc, foe, bonus, riskText, rules };
}

// ============ 特殊规则世界 ============

export const CELESTIAL_WORLDS: CelestialWorldDef[] = [
  {
    id: "chiyan",
    name: "赤炎天",
    seal: "炎",
    anchorTier: 22,
    desc: "天穹燃烧,雷火贯体。此界只问一件事:你扛得住几击?",
    ruleText: ["敌人攻击 +38%", "真伤横行,烈焰炙烤(治疗 -35%)", "回合上限 32(拖字诀必败)"],
    rules: { enemyAtkMult: 1.38, maxRounds: 32, healMult: 0.65, enemyExtraMods: { critRate: 0.1 } },
    entryCost: 20,
    fights: 6,
    healBetweenPct: 0.5,
    foes: [
      shape("赤炎狱卒", "flame", 0.74, 0.42, 0.95, 1.1, [
        { name: "狱火贯心", mult: 1.6, rate: 0.45, effect: "pierce" },
      ]),
      shape("焚天巨魔", "skull", 0.84, 0.4, 1.15, 1.0, [
        { name: "焚天重锤", mult: 2.2, rate: 0.35 },
      ]),
    ],
    guardian: shape("赤炎天主", "flame", 0.86, 0.5, 1.8, 1.1, [
      { name: "天火贯体", mult: 1.8, rate: 0.4, effect: "pierce" },
      { name: "烈焰焚世", mult: 2.4, rate: 0.25 },
    ]),
    routes: [
      [
        node(
          "cy_fire",
          "火海",
          "烈焰滔天,狱卒当道",
          shape("狱火统领", "flame", 0.82, 0.42, 1.0, 1.1, [
            { name: "狱火燎原", mult: 2.0, rate: 0.4 },
          ]),
          8,
          "高爆发",
        ),
        node(
          "cy_ash",
          "灰烬径",
          "余烬无声,真伤蚀骨",
          shape("烬灰行者", "skull", 0.76, 0.4, 0.95, 1.0, [
            { name: "烬蚀", mult: 1.5, rate: 0.5, effect: "pierce" },
          ]),
          12,
          "真伤连绵",
        ),
      ],
      [
        node(
          "cy_hell",
          "炎狱",
          "巨魔守关,一锤定音",
          shape("焚天巨魔", "skull", 0.88, 0.4, 1.2, 1.0, [
            { name: "焚天重锤", mult: 2.3, rate: 0.35 },
          ]),
          10,
          "重击高爆",
        ),
        node(
          "cy_lava",
          "熔浆道",
          "足下皆熔浆,步步失血",
          shape("熔浆魔蛟", "flame", 0.8, 0.44, 1.1, 1.05, [
            { name: "熔浆噬体", mult: 1.4, rate: 0.45, effect: "bleed" },
          ]),
          14,
          "持续流血",
          { healMult: 0.8 },
        ),
      ],
      [
        node(
          "cy_sky",
          "天火台",
          "天火倾落,避无可避",
          shape("天火使者", "flame", 0.9, 0.46, 1.15, 1.15, [
            { name: "天火倾世", mult: 2.1, rate: 0.4 },
          ]),
          12,
          "爆发密集",
        ),
        node(
          "cy_heart",
          "焚心路",
          "心火内燃,会心频频",
          shape(
            "焚心魔",
            "ghost",
            0.84,
            0.42,
            1.05,
            1.1,
            [{ name: "焚心一击", mult: 1.8, rate: 0.4 }],
            { critRate: 0.25 },
          ),
          16,
          "敌方高会心",
        ),
      ],
    ],
    rewardDaoSource: 60,
  },
  {
    id: "xingyun",
    name: "星陨天",
    seal: "星",
    anchorTier: 23,
    desc: "星斗倾颓,陨石如雨。此界以星象为刀,逼你于天威之下寻一线生机",
    ruleText: [
      "星陨密集,回合紧迫(上限 26 回合)",
      "敌借星威,出手更重(敌人攻击 +25%)、会心频发(敌方会心率 +15%)",
      "星光灼身,回气受挫(治疗效率 -25%)",
      "天威之下,重装与反震反得其道(我方会心率 +10%、会心伤害 +50%)",
    ],
    rules: {
      enemyAtkMult: 1.25,
      healMult: 0.75,
      maxRounds: 26,
      playerExtraMods: { critRate: 0.1, critDamage: 0.5 },
      enemyExtraMods: { critRate: 0.15 },
    },
    entryCost: 20,
    fights: 6,
    healBetweenPct: 0.5,
    foes: [
      shape("陨星甲士", "star", 0.78, 0.5, 1.5, 1.2, [
        { name: "陨星连坠", mult: 1.0, rate: 0.6, effect: "multi" },
      ]),
      shape("星尘妖灵", "sparkles", 0.8, 0.47, 1.35, 1.3, [
        { name: "星屑穿体", mult: 1.6, rate: 0.4, effect: "pierce" },
      ]),
    ],
    guardian: shape("星陨天主", "star", 0.85, 0.55, 2.2, 1.25, [
      { name: "星坠乾坤", mult: 1.9, rate: 0.35 },
      { name: "星屑乱舞", mult: 1.0, rate: 0.6, effect: "multi" },
    ]),
    routes: [
      [
        node(
          "xy_meteor",
          "陨星原",
          "陨石如雨,一段段砸落",
          shape("坠星魔", "star", 0.8, 0.5, 1.4, 1.2, [
            { name: "坠星连砸", mult: 1.0, rate: 0.62, effect: "multi" },
          ]),
          8,
          "多段密集",
        ),
        node(
          "xy_dust",
          "星尘谷",
          "尘沙蔽目,星芒穿铁",
          shape("星尘枭", "sparkles", 0.78, 0.45, 1.3, 1.25, [
            { name: "星芒贯体", mult: 1.6, rate: 0.42, effect: "pierce" },
          ]),
          12,
          "真伤穿透",
        ),
      ],
      [
        node(
          "xy_pit",
          "陨坑",
          "坑底星髓,力沉一击",
          shape("星髓傀儡", "star", 0.9, 0.52, 1.5, 1.1, [
            { name: "星髓重击", mult: 2.1, rate: 0.35 },
          ]),
          10,
          "重击高爆",
        ),
        node(
          "xy_nova",
          "星璇",
          "星漩涡流,魂被吸走",
          shape("星璇虚灵", "ghost", 0.82, 0.46, 1.4, 1.2, [
            { name: "星璇噬魂", mult: 1.5, rate: 0.45, effect: "drain" },
          ]),
          14,
          "敌人吸血",
          { healMult: 0.75 },
        ),
      ],
      [
        node(
          "xy_ruin",
          "陨灭殿",
          "星斗尽陨,余威仍炽",
          shape("陨灭星君", "star", 0.88, 0.5, 1.6, 1.25, [
            { name: "陨星齐坠", mult: 2.0, rate: 0.4 },
          ]),
          12,
          "强敌当关",
        ),
        node(
          "xy_shine",
          "星辉径",
          "星光乍现,会心如雨",
          shape(
            "星辉圣使",
            "sparkles",
            0.84,
            0.46,
            1.35,
            1.3,
            [{ name: "星辉贯日", mult: 1.7, rate: 0.4, effect: "pierce" }],
            { critRate: 0.25 },
          ),
          16,
          "敌方高会心",
        ),
      ],
    ],
    rewardDaoSource: 65,
    starTied: true,
  },
  {
    id: "wanren",
    name: "万刃天",
    seal: "刃",
    anchorTier: 25,
    desc: "亿万飞刃永不停歇。每一段锋芒,都是反击者的粮",
    /*
     * 三条文案的来历（第 425 轮）。
     *
     * 原来第 ③ 条写的是「受击反制收益极高」——而 `rules` 里**什么都没有**，
     * 玩家照它去堆反击率会发现完全没用。核对结果：
     *
     * ```text
     *   ① 敌人皆为多段连击且血厚如山   → foes 的 shape 里 hpR 1.7、skills 全带 multi，兑现
     *   ② 速攻在此撞墙                → 同上：血厚 1.7 倍，速攻打不穿，兑现
     *   ③ 受击反制收益极高            → rules 里没有，也不打算有
     * ```
     *
     * **③ 的处置是改文案，不是补实现。** 当时试过给它补 `playerExtraMods`
     * （`counterRate: 0.3` / `counterDamage: 0.6`，与「借势天」同一套键），
     * 但 `daoPathCoverage` 立刻红：「剑道(76 vs 基线 77)」——降到 0.2/0.4 仍然红。
     * 终局五天的平衡是紧的，往任何一个世界加一条玩家增益都会牵动七条道途的通过数。
     * 故退回改文案：③ 改成 `rules` 里真的有的那一条（敌方会心率 +10%）。
     *
     * 前两句原本也是纯形容（「血厚如山」「速攻在此撞墙」），一并补上数 ——
     * 那两个数不是新设的，`hpR 1.7` 与 `speed 1.25~1.35` 本来就在 foes 的 shape 里，
     * 只是没写到界面上。判据（`celestialRuleTruth`）要求每个世界至少一条带数的规则：
     * 「血厚如山」这种话，玩家读不出「厚多少」，也就没法判断自己打不打得动。
     */
    ruleText: [
      "敌人皆为多段连击，且血厚（生命 ×1.7）",
      "快攻在此撞墙 —— 多段连击磨得掉速攻的锐气",
      "敌方会心率 +10% —— 挨得多了，总有一下更重",
    ],
    rules: { enemyExtraMods: { critRate: 0.1 } },
    entryCost: 20,
    fights: 6,
    healBetweenPct: 0.5,
    foes: [
      shape("千刃傀儡", "sword", 0.78, 0.55, 1.7, 1.25, [
        { name: "千刃连斩", mult: 1.0, rate: 0.7, effect: "multi" },
      ]),
      shape("刃风妖灵", "wind", 0.82, 0.5, 1.55, 1.35, [
        { name: "刃风乱舞", mult: 0.95, rate: 0.65, effect: "multi" },
      ]),
    ],
    guardian: shape("万刃天主", "sword", 0.85, 0.6, 2.8, 1.3, [
      { name: "万刃归宗", mult: 1.1, rate: 0.7, effect: "multi" },
      { name: "刃雨倾天", mult: 1.8, rate: 0.2 },
    ]),
    routes: [
      [
        node(
          "wr_array",
          "千刃阵",
          "刃阵连绵,段段夺命",
          shape("千刃阵灵", "sword", 0.8, 0.55, 1.6, 1.25, [
            { name: "千刃连斩", mult: 1.0, rate: 0.72, effect: "multi" },
          ]),
          8,
          "多段密集",
        ),
        node(
          "wr_gale",
          "风刃谷",
          "刃随风走,虚影难觅",
          shape(
            "风刃妖灵",
            "wind",
            0.8,
            0.5,
            1.45,
            1.4,
            [{ name: "风刃乱舞", mult: 0.9, rate: 0.65, effect: "multi" }],
            {
              dodgeRate: 0.2,
            },
          ),
          12,
          "多段且闪避",
        ),
      ],
      [
        node(
          "wr_forge",
          "傀儡工坊",
          "铁躯如山,久拆方倒",
          shape("铸刃傀儡", "sword", 0.75, 0.62, 2.1, 1.15, [
            { name: "碎骨拳", mult: 1.2, rate: 0.5 },
          ]),
          10,
          "厚血消耗",
        ),
        node(
          "wr_rain",
          "刃雨原",
          "刃雨骤落,一波致命",
          shape("刃雨妖主", "wind", 0.9, 0.5, 1.5, 1.3, [
            { name: "刃雨倾盆", mult: 2.0, rate: 0.4 },
          ]),
          14,
          "爆发骤袭",
        ),
      ],
      [
        node(
          "wr_hall",
          "归宗殿",
          "万刃朝宗,连击不休",
          shape("归宗刃卫", "sword", 0.85, 0.58, 1.9, 1.3, [
            { name: "万刃朝宗", mult: 1.05, rate: 0.7, effect: "multi" },
          ]),
          12,
          "多段强化",
        ),
        node(
          "wr_still",
          "静刃庭",
          "刃静无声,一顿封喉",
          shape("静刃守卫", "moon", 0.82, 0.55, 1.7, 1.2, [
            { name: "静刃封喉", mult: 1.6, rate: 0.45, effect: "stun" },
          ]),
          16,
          "频繁震慑",
        ),
      ],
    ],
    rewardDaoSource: 66,
  },
  {
    id: "wusheng",
    name: "无生天",
    seal: "寂",
    anchorTier: 29,
    desc: "此界拒绝生机。治疗近乎无效,唯有向死而生者能行",
    /*
     * 第三行原写「护盾上限减半」,而 `shieldCapRatio` 是 **0.25** —— 那是四分之一,
     * 不是一半(默认 0.5 → 0.25 才是「减半」,这里是从默认再压到四分之一)。
     * 文案照抄的是「相对默认减半」的心算,而玩家读到的只能是「上限 = 25% 气血」。
     * 改成报绝对值,与 `ruleText` 其余两行的口径一致(它们也都报绝对值)。
     */
    ruleText: ["治疗效率 -70%", "护盾上限 25%", "敌人攻击 +15%"],
    rules: {
      healMult: 0.3,
      shieldCapRatio: 0.25,
      enemyAtkMult: 1.15,
      enemyExtraMods: { critRate: 0.1 },
    },
    entryCost: 20,
    fights: 6,
    healBetweenPct: 0.5,
    foes: [
      shape("寂灭僧", "ghost", 0.85, 0.45, 1.0, 1.0, [
        { name: "寂灭指", mult: 1.6, rate: 0.4, effect: "pierce" },
      ]),
      shape("枯骨行者", "skull", 0.82, 0.5, 1.1, 0.95, [
        { name: "枯荣一叹", mult: 1.5, rate: 0.4, effect: "bleed" },
      ]),
    ],
    guardian: shape("无生天主", "ghost", 0.95, 0.52, 1.9, 1.05, [
      { name: "无生劫", mult: 2.0, rate: 0.35 },
      { name: "生机断绝", mult: 1.4, rate: 0.3, effect: "bleed" },
    ]),
    routes: [
      [
        node(
          "ws_temple",
          "寂灭堂",
          "梵音断生,指劲穿盾",
          shape("寂灭尊者", "ghost", 0.87, 0.45, 1.05, 1.0, [
            { name: "寂灭指", mult: 1.65, rate: 0.42, effect: "pierce" },
          ]),
          8,
          "真伤穿透",
        ),
        node(
          "ws_wood",
          "枯荣林",
          "枯枝缠身,血尽方休",
          shape("枯荣树妖", "leaf", 0.8, 0.5, 1.2, 0.9, [
            { name: "枯藤绞杀", mult: 1.45, rate: 0.45, effect: "bleed" },
          ]),
          12,
          "流血消耗",
        ),
      ],
      [
        node(
          "ws_cliff",
          "断生崖",
          "崖风如刀,一击夺魄",
          shape("断生崖主", "mountain", 0.92, 0.48, 1.1, 1.0, [
            { name: "断生一击", mult: 2.1, rate: 0.38 },
          ]),
          10,
          "高攻爆发",
        ),
        node(
          "ws_swamp",
          "无返沼",
          "沼气噬魂,长于吸髓",
          shape("噬魂沼灵", "ghost", 0.82, 0.46, 1.15, 0.95, [
            { name: "噬魂", mult: 1.5, rate: 0.45, effect: "drain" },
          ]),
          14,
          "敌人吸血",
          { healMult: 0.7 },
        ),
      ],
      [
        node(
          "ws_gate",
          "灭度门",
          "门后无生,唯有一战",
          shape("灭度明王", "skull", 0.95, 0.5, 1.25, 1.05, [
            { name: "灭度金身", mult: 2.0, rate: 0.4 },
          ]),
          12,
          "强敌当关",
        ),
        node(
          "ws_void",
          "空寂台",
          "身影空寂,出手落空",
          shape(
            "空寂行者",
            "moon",
            0.85,
            0.44,
            1.05,
            1.2,
            [{ name: "空寂掌", mult: 1.6, rate: 0.4 }],
            { dodgeRate: 0.28 },
          ),
          16,
          "高闪避",
        ),
      ],
    ],
    rewardDaoSource: 74,
  },
  {
    id: "wuxiang",
    name: "无相天",
    seal: "影",
    anchorTier: 32,
    desc: "万物无相,出手落空。此界嘲笑一切依赖招式衔接的道",
    /*
     * 文案与实现对齐（第 425 轮）。
     *
     * 核过的对照：
     *
     * ```text
     *   ① 敌人闪避极高   → foes 的 mods 里 dodgeRate 0.35 / 0.30，兑现
     *   ② 敌人出手极快   → foes 的 speed 1.5 / 1.45（对照赤炎天 1.1 / 1.0），兑现
     *   ③ 概率与稳定的对决 → 这是对 ① + ② 的**形容**，不另指机制
     *   ④ rules 里的 enemyExtraMods.critRate 0.12 → 三条文案都没提
     * ```
     *
     * 第 ④ 条是「做了的没说」：它真的在生效（敌方会心 +12%），
     * 而玩家读那三句推不出来。这一界主打「打得中 / 打得快」，
     * 会心正是同一件事的第三支 —— 补进第 ③ 句。
     *
     * 三句都改成**带数的**：原第 ③ 句「概率与稳定的对决」是纯形容，
     * 而界面上该给的是「我在跟什么赌」。
     */
    /*
     * 三句都改成**带数的**，但数只取 `rules` 里那几个 —— 第 425 轮。
     *
     * 原本第 ③ 句「概率与稳定的对决」是纯形容；而 `rules` 里那条
     * `enemyExtraMods.critRate` 一直生效、三句都没提（做了的没说）。
     *
     * 闪避 35% 与速度 1.5 写在 `foes` 上，不是 `rules` —— 故文案里**不写那两个数**：
     * `dataTextAudit` 的规矩是「文案里的百分比必须在 `rules` 里找得到」，
     * 而闪避不在 `rules`。写进去会把那条判据逼成假红（实测如此）。
     * 那两件事改用**相对说法**（「极高」「极快」）并保留原意 ——
     * 它们本来就是 shape 上的属性，玩家在战斗日志里看得到结果。
     */
    ruleText: [
      "敌人闪避极高 —— 打得中是前提",
      "敌人出手极快 —— 抢不过就得多挨几轮",
      "敌方会心率 +12% —— 挨一下也可能吃重",
    ],
    rules: { enemyExtraMods: { critRate: 0.12 } },
    entryCost: 20,
    fights: 6,
    healBetweenPct: 0.5,
    foes: [
      shape("无相魅影", "ghost", 0.85, 0.38, 0.85, 1.5, [{ name: "影袭", mult: 1.6, rate: 0.35 }], {
        dodgeRate: 0.35,
      }),
      shape(
        "虚空游者",
        "cloud",
        0.82,
        0.4,
        0.95,
        1.45,
        [{ name: "虚空一击", mult: 1.8, rate: 0.3 }],
        { dodgeRate: 0.3 },
      ),
    ],
    guardian: shape(
      "无相天主",
      "moon",
      0.95,
      0.45,
      1.75,
      1.5,
      [{ name: "无相神通", mult: 1.9, rate: 0.35, effect: "stun" }],
      {
        dodgeRate: 0.35,
      },
    ),
    routes: [
      [
        node(
          "wx_mist",
          "雾影径",
          "雾深影乱,十击九空",
          shape(
            "雾影魅",
            "cloud",
            0.8,
            0.38,
            0.9,
            1.5,
            [{ name: "雾影袭", mult: 1.5, rate: 0.38 }],
            { dodgeRate: 0.4 },
          ),
          12,
          "极高闪避",
        ),
        node(
          "wx_thunder",
          "惊雷道",
          "雷光坦荡,硬撼而过",
          shape("惊雷武尊", "zap", 0.92, 0.44, 1.05, 1.3, [
            { name: "惊雷贯顶", mult: 2.1, rate: 0.4 },
          ]),
          8,
          "正面高爆发",
        ),
      ],
      [
        node(
          "wx_gallery",
          "幻相廊",
          "幻象摄神,步步惊魂",
          shape(
            "幻相灵",
            "moon",
            0.84,
            0.4,
            0.95,
            1.4,
            [{ name: "摄神幻光", mult: 1.6, rate: 0.4, effect: "stun" }],
            { dodgeRate: 0.25 },
          ),
          10,
          "震慑频发",
        ),
        node(
          "wx_rift",
          "虚空隙",
          "空隙藏刃,段段袭来",
          shape(
            "隙间刃灵",
            "wind",
            0.8,
            0.42,
            1.0,
            1.45,
            [{ name: "隙间连袭", mult: 0.95, rate: 0.6, effect: "multi" }],
            {
              dodgeRate: 0.2,
            },
          ),
          14,
          "多段且难缠",
        ),
      ],
      [
        node(
          "wx_none",
          "无相门",
          "至虚至无,唯稳者过",
          shape(
            "无相护法",
            "ghost",
            0.86,
            0.42,
            1.0,
            1.5,
            [{ name: "无相掌", mult: 1.7, rate: 0.38 }],
            { dodgeRate: 0.42 },
          ),
          16,
          "闪避近半",
        ),
        node(
          "wx_form",
          "有相门",
          "有相有形,力大身沉",
          shape("有相金刚", "mountain", 0.9, 0.5, 1.35, 1.1, [
            { name: "金刚碎岳", mult: 2.0, rate: 0.4 },
          ]),
          10,
          "厚血高攻",
        ),
      ],
    ],
    rewardDaoSource: 82,
  },
];

export function celestialWorldDef(id: string): CelestialWorldDef | undefined {
  return CELESTIAL_WORLDS.find((w) => w.id === id);
}

// ============ 天道试炼(极限 Build 挑战) ============

export const TRIALS: TrialDef[] = [
  {
    id: "qisha",
    name: "七杀试炼",
    seal: "七",
    anchorTier: 23,
    desc: "七场连战,不得换装,场场增强。记录你最快的杀伐",
    ruleText: ["连战 7 场,敌人逐场增强", "场间仅恢复三成气血", "追求最少总回合"],
    rules: {},
    entryCost: 15,
    fights: 7,
    healBetweenPct: 0.3,
    escalation: 1.07,
    rewardDaoSource: 52,
  },
  {
    id: "yixian",
    name: "一线试炼",
    seal: "悬",
    anchorTier: 26,
    desc: "开局气血仅余三成半。向死而生者的主场",
    ruleText: ["每场开局仅 35% 气血", "连战 4 场", "濒死者的证道之地"],
    rules: { playerStartHpPct: 0.35 },
    entryCost: 15,
    fights: 4,
    healBetweenPct: 1,
    escalation: 1.05,
    rewardDaoSource: 38,
  },
  {
    id: "wuhui",
    name: "无回试炼",
    seal: "断",
    anchorTier: 30,
    desc: "此地一切治疗无效。不靠回复,你还剩什么?",
    ruleText: ["治疗完全无效", "连战 5 场", "场间不恢复"],
    rules: { healMult: 0 },
    entryCost: 15,
    fights: 5,
    healBetweenPct: 0,
    escalation: 1.04,
    rewardDaoSource: 54,
  },
  {
    id: "zhaoying",
    name: "照影试炼",
    seal: "照",
    anchorTier: 28,
    desc: "一念照影,对手借你的力回敬。出手越密,吃回越多",
    /*
     * 「反伤 +120%」把威力写成了伤害 —— 那个键是 `counterDamage`(反击威力),
     * 而 40% 是 `counterRate`(触发概率)。两个数一个概率一个乘法,
     * 都写成「+N%」会让玩家读成「每次挨打都回 120% 伤害」。
     */
    ruleText: [
      `敌人反震极高(${STAT_NAMES.counterRate} 40% · ${STAT_NAMES.counterDamage} +120%)`,
      "敌兵会心亦频",
      "连战 5 场",
    ],
    rules: { enemyExtraMods: { counterRate: 0.4, counterDamage: 1.2, critRate: 0.1 } },
    entryCost: 15,
    fights: 5,
    healBetweenPct: 0.8,
    escalation: 1.06,
    rewardDaoSource: 42,
  },
  {
    id: "jinglei",
    name: "惊雷试炼",
    seal: "惊",
    anchorTier: 29,
    desc: "天雷封界,敌如惊雷而至。攻短而凶,抢在雷落前破阵",
    ruleText: ["敌方攻击 +15%", "回合上限 40", "连战 5 场"],
    rules: { enemyAtkMult: 1.15, maxRounds: 40 },
    entryCost: 15,
    fights: 5,
    healBetweenPct: 0.6,
    escalation: 1.06,
    rewardDaoSource: 46,
  },
  {
    id: "zhuifeng",
    name: "追云试炼",
    seal: "追",
    anchorTier: 25,
    desc: "云巅罡风如刀,敌影若即若离。以快打快,失之毫厘便即溃败",
    ruleText: ["敌方先手判定 +20% · 闪避 +10%", "连战 4 场", "以快打快"],
    rules: { enemyExtraMods: { speed: 0.2, dodgeRate: 0.1 } },
    entryCost: 15,
    fights: 4,
    healBetweenPct: 0.7,
    escalation: 1.06,
    rewardDaoSource: 40,
  },
  {
    id: "juejing",
    name: "绝境试炼",
    seal: "绝",
    anchorTier: 27,
    desc: "敌如饿虎相逼,尖牙利爪撕开甲胄。背水一战,无路可退",
    ruleText: ["敌方攻击 +12% · 破防 +25%", "回合上限 42", "背水一战"],
    rules: { enemyAtkMult: 1.12, enemyExtraMods: { armorPen: 0.25 }, maxRounds: 42 },
    entryCost: 15,
    fights: 5,
    healBetweenPct: 0.55,
    escalation: 1.06,
    rewardDaoSource: 47,
  },
  {
    id: "xiaomo",
    name: "消磨试炼",
    seal: "磨",
    anchorTier: 24,
    desc: "敌身披重甲、饮血而战 —— 你磨不动它,它却越战越回。攻不破,便输在磨",
    ruleText: ["敌方护甲 +20% · 吸血 +12%", "连战 5 场", "消耗战"],
    rules: { enemyExtraMods: { defensePct: 0.2, lifesteal: 0.12 } },
    entryCost: 15,
    fights: 5,
    healBetweenPct: 0.5,
    escalation: 1.05,
    rewardDaoSource: 48,
  },
  /*
   * 试炼的层级此前只铺了 23~30 八档,而 tier>=20 的地域覆盖 20~32 ——
   * 也就是说**刚入天界那三档(20/21/22)与混沌海终局那两档(31/32)没有试炼**。
   * 补两个端点,让每一个玩到天界的层数都有对应的证道入口。
   */
  {
    id: "chengxin",
    name: "澄心试炼",
    seal: "澄",
    anchorTier: 21,
    desc: "敌不还手,只是站着。你要在回合数耗完之前破开它的护持 —— 破不开,便是你自己还不够利",
    /*
     * 文案写的是**回合数耗完之前**,不是「限时破防」这类含糊说法:
     * 这条试炼没有设 `maxRounds`,真正卡住玩家的是「攻击力不足以在回合上限内削完血」,
     * 而回合上限来自 `core/combat` 的兜底 `MAX_COMBAT_ROUNDS`。写成「限时」会让人
     * 以为有额外计时,写「几次出手内」也不对 —— 连击与额外出手都会多加回合。
     */
    ruleText: ["敌方不攻击,护甲 +45%", "连战 5 场", "回合数耗尽即判负"],
    rules: { enemyExtraMods: { defensePct: 0.45 }, enemyAtkMult: 0 },
    entryCost: 15,
    fights: 5,
    healBetweenPct: 0.6,
    escalation: 1.05,
    rewardDaoSource: 45,
  },
  {
    id: "zhongmo",
    name: "终末试炼",
    seal: "末",
    anchorTier: 31,
    desc: "场场都是界主,不得歇一口气。走到这一步的人,已无须再证明什么 —— 只须走完",
    ruleText: ["连战 8 场,场场界主强度", "场间不恢复", "最后一程的证道"],
    rules: {},
    entryCost: 15,
    fights: 8,
    healBetweenPct: 0,
    escalation: 1.08,
    rewardDaoSource: 60,
  },
];

export function trialDef(id: string): TrialDef | undefined {
  return TRIALS.find((t) => t.id === id);
}

/** 试炼敌人形状(通用) */
export const TRIAL_FOES: WorldFoeShape[] = [
  shape("天道傀影", "user", 0.5, 0.45, 0.9, 1.1, [{ name: "天道一击", mult: 1.7, rate: 0.35 }]),
  shape("心魔化身", "ghost", 0.54, 0.42, 0.85, 1.2, [
    { name: "心魔噬道", mult: 1.6, rate: 0.35, effect: "drain" },
  ]),
];

/** 天道变数敌池:四天机制敌混编,防单一流派对中庸敌通吃 */
export const MUTATION_FOES: WorldFoeShape[] = [
  CELESTIAL_WORLDS[0]!.foes[0]!,
  CELESTIAL_WORLDS[1]!.foes[0]!,
  CELESTIAL_WORLDS[3]!.foes[0]!,
  CELESTIAL_WORLDS[2]!.foes[0]!,
  TRIAL_FOES[0]!,
  TRIAL_FOES[1]!,
];

// ============ 天道熔炉(闲置资源 → 道源) ============

export interface FurnaceRate {
  resource: "ore" | "page" | "herb" | "dust";
  name: string;
  /** 多少资源换 1 道源 */
  per: number;
}

export const FURNACE_RATES: FurnaceRate[] = [
  { resource: "ore", name: RESOURCE_LABELS.ore, per: 25 },
  { resource: "page", name: RESOURCE_LABELS.page, per: 15 },
  { resource: "herb", name: RESOURCE_LABELS.herb, per: 60 },
  { resource: "dust", name: RESOURCE_LABELS.dust, per: 80 },
];

/** 灵石献祭:每份消耗按玩家层级折算的灵石数量(在服务层用 stoneByTier 计算) */
export const FURNACE_STONE_TIER_AMOUNT = 300;
export const FURNACE_STONE_DAO_SOURCE = 5;

/** 道源凝道果:数值成长唯一出口,受道果软上限约束 */
export const DAO_SOURCE_PER_FRUIT = 100;

/**
 * 远征行程:0 ~ ROUTE_LAYERS-1 为「重」层择路,ROUTE_LAYERS 为界主层。
 *
 * 层号就是规则本身(择路函数只认 0..2、界主判定认 3),故把它抽成常数:
 * 界面上的「三重」、行程点列、以及越界守卫都读同一份,改行程不必四处找数字。
 */
export const EXPEDITION_ROUTE_LAYERS = 3;
export const EXPEDITION_GUARDIAN_LAYER = EXPEDITION_ROUTE_LAYERS;

/**
 * 一趟远征的**总场数** = 入界 1 场 + 各重择路 + 界主 1 场。
 *
 * 此前 `core/expedition` 里写的是裸常数 `const RUN_FIGHTS = 5`,而同一件事
 * 在视图里写成 `EXPEDITION_ROUTE_LAYERS + 2` —— 两本账。层数从 3 改成 4 那天,
 * 界面会显示「四重」,而速战之赏仍按 5 场折算(通道被悄悄放宽 20%),
 * 两个数还都能自洽,没有任何门会红。
 */
export const EXPEDITION_RUN_FIGHTS = EXPEDITION_ROUTE_LAYERS + 2;
