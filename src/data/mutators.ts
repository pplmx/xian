/** 天道变数(Phase 21)—— 随机规则池,每次试炼抽取数条组合;主题标签供世界语义审计(Phase 25) */
import type { MutatorDef } from "@/types";

/** 变数主题轴:生成世界时须语义聚焦,不许大杂烩 */
export type MutatorTheme = "survival" | "tempo" | "lethality" | "evasion" | "endurance";

/**
 * 变数 → 语义主题。**每一条 `MUTATORS` 都必须在这里登记** —— 见文件底的
 * `MUTATOR_THEME_GAPS`(防空转)与 `core/mortalIdentity.spec` 的集合相等判据。
 */
export const MUTATOR_THEMES: Record<string, MutatorTheme> = {
  heal_down: "survival",
  shield_thin: "survival",
  foe_dodge: "evasion",
  time_tight: "tempo",
  blood_surge: "lethality",
  foe_bulk: "endurance",
  killing_air: "lethality",
  heaven_wrath: "lethality",
  foe_onslaught: "lethality",
  time_thinning: "tempo",
  /*
   * 下面七条是补登记的:它们从 Phase 21 起就在 `MUTATORS` 里,却一直没进主题表,
   * 而 `worldIdentity` 对未登记的 id 走 `?? "survival"` 静默兜底 —— 于是凡界
   * 凡抽到它们,世界名都叫「生机断绝」,而正文「命数」写着「敌人防御 +25%」。
   * 实测 240 座凡界里 94 座(39.2%)落进这一档,同一屏两句话互相打脸。
   *
   * 分轴口径:看这一条**把玩家的压力加在哪个轴**,不是看它写了哪个数值。
   *   · 加在敌人出手频率上(连击 / 速度)→ tempo
   *   · 加在敌人每一击的伤害上(会心 / 破防 / 吸血)→ lethality
   *   · 加在敌人的耐久上(防御)→ endurance
   *   · 濒死翻盘是求生轴的镜像,仍归 survival(它逼你在残血前收尾)
   */
  foe_combo: "tempo",
  foe_swift: "tempo",
  foe_wrath: "lethality",
  foe_leech: "lethality",
  foe_penetrate: "lethality",
  foe_iron: "endurance",
  foe_rear: "survival",
  foe_evade_plus: "evasion",
  mirror_image: "evasion",
  heal_scarce: "survival",
};

/** 主题 → 界名意象 */
export const THEME_IDENTITY: Record<MutatorTheme, string> = {
  survival: "生机断绝",
  tempo: "天时如刀",
  lethality: "杀气沸腾",
  evasion: "虚影幢幢",
  endurance: "磐石难移",
};

function mu(id: string, name: string, text: string, rules: MutatorDef["rules"]): MutatorDef {
  return { id, name, text, rules };
}

export const MUTATORS: MutatorDef[] = [
  mu("heal_down", "生机凋敝", "治疗效率 -75%", { healMult: 0.25 }),
  mu("shield_thin", "盾薄如纸", "护盾上限 25%", { shieldCapRatio: 0.25 }),
  mu("foe_dodge", "敌影幢幢", "敌人闪避 +25%", { enemyExtraMods: { dodgeRate: 0.25 } }),
  mu("time_tight", "天时紧迫", "回合上限 32", { maxRounds: 32 }),
  mu("blood_surge", "血气翻涌", "敌我暴击伤害皆 +60%", {
    playerExtraMods: { critDamage: 0.6 },
    enemyExtraMods: { critDamage: 0.6 },
  }),
  mu("foe_bulk", "敌体魁伟", "敌人生命 +28%", { enemyHpMult: 1.28 }),
  mu("killing_air", "杀气盈天", "敌我攻击皆 +25%", { playerAtkMult: 1.25, enemyAtkMult: 1.25 }),
  mu("heaven_wrath", "天罚加身", "敌人暴击率 +15%", { enemyExtraMods: { critRate: 0.15 } }),
  mu("foe_onslaught", "敌势如潮", "敌人攻击 +18%", { enemyAtkMult: 1.18 }),
  mu("time_thinning", "天时流尽", "回合上限 30", { maxRounds: 30 }),
  mu("foe_rear", "垂死反扑", "敌人气血垂危时攻势 +50%", { enemyExtraMods: { lowHpDamage: 0.5 } }),
  mu("foe_swift", "逐影之势", "敌人先手判定 +25%", { enemyExtraMods: { speed: 0.25 } }),
  mu("foe_wrath", "煞气冲天", "敌人会心 +12%", { enemyExtraMods: { critRate: 0.12 } }),
  mu("foe_leech", "饥渴之爪", "敌人吸血 +15%", { enemyExtraMods: { lifesteal: 0.15 } }),
  mu("foe_iron", "铜皮铁骨", "敌人防御 +25%", { enemyExtraMods: { defensePct: 0.25 } }),
  mu("foe_combo", "连击如潮", "敌人连击率 +18%", { enemyExtraMods: { comboRate: 0.18 } }),
  mu("foe_penetrate", "破甲难防", "敌人破防 +30%", { enemyExtraMods: { armorPen: 0.3 } }),
  /*
   * 主题分布此前很不均:lethality 7 条、tempo 4、survival 3、endurance 2,
   * 而 **evasion 只有 1 条**(`foe_dodge`)。补三条把最薄的两个轴填厚一点 ——
   * 主题轴决定凡界世界名的意象,一个轴只有一条时,抽到那一条的世界翻来覆去都叫同一个名字。
   */
  mu("foe_evade_plus", "虚影重重", "敌人闪避 +12%,我方闪避 -6%", {
    enemyExtraMods: { dodgeRate: 0.12 },
    playerExtraMods: { dodgeRate: -0.06 },
  }),
  mu("mirror_image", "镜花水月", "敌我闪避皆 +12%", {
    playerExtraMods: { dodgeRate: 0.12 },
    enemyExtraMods: { dodgeRate: 0.12 },
  }),
  mu("heal_scarce", "药石无灵", "治疗效率 -40%,我方气血上限 -12%", {
    healMult: 0.6,
    playerExtraMods: { maxHpPct: -0.12 },
  }),
];

export function mutatorDef(id: string): MutatorDef | undefined {
  return MUTATORS.find((m) => m.id === id);
}

/**
 * 没登记主题的变数 —— 正常是**空数组**,非空就是数据漏登记。
 *
 * 为什么要有这个导出:主题表此前**允许静默漏登记**,而漏登记的后果不是报错,
 * 是玩家读到一句对不上的世界名(`?? "survival"` 把所有未登记的都叫「生机断绝」)。
 * 这类「集合该相等却只是子集」的缺陷,只能靠一条集合相等的判据守住;
 * 判据要的那份差集就由这个函数算,不在 spec 里另写一遍集合运算。
 */
export function mutatorsWithoutTheme(): MutatorDef[] {
  return MUTATORS.filter((m) => MUTATOR_THEMES[m.id] === undefined);
}
