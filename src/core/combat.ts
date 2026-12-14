/**
 * 自动战斗解算 —— 预先解算完整战报,UI 负责按节奏播放
 */
import type {
  CombatantSnap,
  CombatLogEntry,
  CombatResult,
  CombatRules,
  CombatSideStats,
  EnemyDef,
  FoeOrigin,
  FoeOriginPart,
  GNum,
  QualityId,
  StatMods,
} from "@/types";
import type { RandomService } from "@/utils/random";
import { add, gnZero, mulN, ratio, subClamp, gnMin, gnMax, isZero } from "@/utils/gnum";
import { formatGN } from "@/utils/format";
import {
  CRIT_BASE,
  CRIT_DMG_BASE,
  DAMAGE_VARIANCE,
  FULL_HP_THRESHOLD,
  LOW_HP_THRESHOLD,
  MAX_COMBAT_ROUNDS,
  MITIGATION_CAP,
  MITIGATION_K,
  SHIELD_CAP_RATIO,
  COMBAT_ATK_BASE,
  COMBAT_DEF_BASE,
  COMBAT_HP_BASE,
} from "@/data/constants";
import { artifactValue } from "@/data/artifacts";
import { modOf } from "./statsCalc";
import { enemyGearFactor, powerScale } from "./formulas";

interface Fighter {
  snap: CombatantSnap;
  hp: GNum;
  shield: GNum;
  stunned: boolean;
  weaken: number;
  /** 攻势渐涨系数(长生印规则下敌方递增) */
  atkRamp: number;
  /** 破甲:本场余下回合里防御按此比例下降(0~0.5) */
  defSunder: number;
  /** 组合技已触发次数(每场限量) */
  comboUses: number;
  stats: CombatSideStats;
}

function emptyStats(): CombatSideStats {
  return {
    dealt: gnZero(),
    taken: gnZero(),
    pierceTaken: gnZero(),
    biggestHitTaken: gnZero(),
    healed: gnZero(),
    shieldAbsorbed: gnZero(),
    dodges: 0,
    missedHits: 0,
    hitsLanded: 0,
    counters: 0,
    combos: 0,
    crits: 0,
    skillCasts: 0,
    artifactProcs: 0,
    stunnedTurns: 0,
  };
}

/**
 * 凡界敌人的加成来源 —— 与天界的判定同一条纪律:生成方写明,战后分析照读。
 *
 * 两件事相乘:层级补偿(敌人按这一层的装备水平补齐)与危地
 * (出行方式 × 地界凶险 × 灵兽之性 × 区域事件,由调用方先乘成一个数)。
 * 知道得更细的调用方(历练)可以传入更细的 origin,把「危地」摊成它的四项来源。
 */
export function mortalFoeOrigin(tier: number, dangerMult: number): FoeOrigin {
  return mortalFoeOriginFromParts(tier, [{ label: "危地", ratio: dangerMult }]);
}

/**
 * 按**已经摊开**的几件事组装来源:层级补偿排在最前(它不是玩家的选择,却是最大的一项),
 * 其余各项由调用方按自己知道的粒度给。总倍率一律由各项相乘得出 ——
 * 手写一个总数再手写一份明细,两者迟早对不上,而这类对不上没人看得出来。
 */
export function mortalFoeOriginFromParts(
  tier: number,
  situation: readonly FoeOriginPart[],
): FoeOrigin {
  const gear = enemyGearFactor(tier);
  const parts: FoeOriginPart[] = [];
  if (gear !== 1) parts.push({ label: "层级补偿", ratio: gear });
  for (const p of situation) if (p.ratio !== 1) parts.push({ ...p });
  const ratio = parts.reduce((acc, p) => acc * p.ratio, 1);
  const damageBonus = parts.reduce((sum, p) => sum + Math.max(0, p.damageBonus ?? 0), 0);
  const damageReduction = parts.reduce((sum, p) => sum + Math.max(0, p.damageReduction ?? 0), 0);
  return {
    label: parts.map((p) => p.label).join(" · "),
    ratio,
    damageBonus,
    damageReduction,
    parts,
    // 报了病因也要给方向:加成全在敌人那一侧的三维上,解法自然也在自己这一侧。
    // 反向的账(敌人比这一层该有的还薄)也照实说 —— 占了便宜却不说,玩家会以为自己看错了
    note:
      parts.length === 0
        ? "此敌没有额外加成 —— 你遇到的就是它自己。"
        : ratio > 1
          ? "加成的都是敌人的三维:把自己的三围补到这一层该有的样子,或换更浅的出行方式,它自会收窄。"
          : "此敌比这一层该有的还薄 —— 这一场你占着便宜。",
  };
}

/**
 * 依据敌人模板与区域层级构建敌方快照。
 * `origin` 是这只敌人加成的**来源说明书**:不传则按实际乘过的两件事自动拆开,
 * 知道得更细的调用方(历练)传进来的是摊开到四项的那一份。
 */
export function makeEnemySnap(
  def: EnemyDef,
  tier: number,
  dangerMult: number,
  origin?: FoeOrigin,
): CombatantSnap {
  const scale = powerScale(tier);
  const gear = enemyGearFactor(tier) * dangerMult;
  const mods: StatMods = { ...def.mods };
  // 来源账不只写给战后看:境界压制等判定附带的增伤减伤必须真的落进本场快照
  if (origin?.damageBonus) mods.damageBonus = (mods.damageBonus ?? 0) + origin.damageBonus;
  if (origin?.damageReduction)
    mods.damageReduction = (mods.damageReduction ?? 0) + origin.damageReduction;
  return {
    name: def.name,
    icon: def.icon,
    isPlayer: false,
    origin: origin ?? mortalFoeOrigin(tier, dangerMult),
    attack: mulN(scale, COMBAT_ATK_BASE * def.atkMult * gear),
    defense: mulN(scale, COMBAT_DEF_BASE * def.defMult * gear),
    maxHp: mulN(scale, COMBAT_HP_BASE * def.hpMult * gear),
    speed: def.speed,
    mods,
    skills: def.skills.map((s) => ({ name: s.name, mult: s.mult, rate: s.rate, effect: s.effect })),
    phases: def.phases,
    archetype: def.archetype,
  };
}

/** 防御减伤比例(0 ~ MITIGATION_CAP) */
function mitigation(defense: GNum, attack: GNum, armorPen: number): number {
  const def = mulN(defense, Math.max(0, 1 - armorPen));
  const denom = add(def, mulN(attack, MITIGATION_K));
  return Math.min(MITIGATION_CAP, ratio(def, denom));
}

/** 规则附加词条:同键相加 */
function mergeAdd(base: StatMods, extra: StatMods): StatMods {
  const out: StatMods = { ...base };
  for (const k in extra) {
    const key = k as keyof StatMods;
    out[key] = (out[key] ?? 0) + (extra[key] ?? 0);
  }
  return out;
}

/**
 * 闪避判定的硬顶（0.95）—— 与库那一侧同一个数。
 *
 * 满闪避会让「谁先手」之外的整场战斗失去意义（敌方一次都打不中，战报读起来像坏了），
 * 留 5% 窗口：堆闪避仍是强路，但不是无敌路。玩家侧实测可达 87%、扣掉命中约 20%
 * 后净闪避约 67%，平时摸不到这道顶，它守的是极端堆叠。
 *
 * 宿主与库两处的一致性由 `core/dodgeCap.spec.ts` 钉着。
 */
export const DODGE_CAP = 0.95;

/**
 * 净闪避（0 ~ DODGE_CAP）—— 受方闪避减去攻方命中。
 *
 * 结算（strike）与天机预览（previewFight）共用这一处：预览曾经直接印数据表里的
 * `dodgeRate` 裸值，带命中的玩家会看到偏高的闪避；现在两边同读这一个函数，
 * 改公式时不会只改一处。
 */
export function netDodgeChance(defenderMods: StatMods, attackerMods: StatMods): number {
  return Math.min(
    DODGE_CAP,
    Math.max(0, modOf(defenderMods, "dodgeRate") - modOf(attackerMods, "accuracy")),
  );
}

/**
 * 预览用：先把 CombatRules 的附加词条并进双方，再算净闪避 —— 与 resolveCombat
 * 里 pEff/eEff 的合并口径一致（世界/契约可能给敌方加闪避，也可能给玩家加命中）。
 */
export function dodgeChanceWithRules(
  defender: CombatantSnap,
  attacker: CombatantSnap,
  rules?: CombatRules,
): number {
  const dMods = rules?.enemyExtraMods
    ? mergeAdd(defender.mods, rules.enemyExtraMods)
    : defender.mods;
  const aMods = rules?.playerExtraMods
    ? mergeAdd(attacker.mods, rules.playerExtraMods)
    : attacker.mods;
  return netDodgeChance(dMods, aMods);
}

export function resolveCombat(
  pSnap: CombatantSnap,
  eSnap: CombatantSnap,
  rng: RandomService,
  rules?: CombatRules,
): CombatResult {
  // 规则注入:道途与特殊世界只改参数,不改逻辑
  /*
   * 无论是否传 rules，都从浅拷贝开始：`resolveCombat` 会消耗铁壁、写回 Boss
   * 相位的 modChanges/skillChanges；无 rules 时直接把入参当工作副本，会悄悄
   * 改写调用方快照（B78）。浅拷贝只复制顶层与 mods，技能/法宝数组共享只读。
   */
  const pEff: CombatantSnap = {
    ...pSnap,
    mods: { ...pSnap.mods },
    ...(rules
      ? {
          attack: mulN(pSnap.attack, rules.playerAtkMult ?? 1),
          mods: rules.playerExtraMods ? mergeAdd(pSnap.mods, rules.playerExtraMods) : pSnap.mods,
        }
      : {}),
  };
  const eEff: CombatantSnap = {
    ...eSnap,
    mods: { ...eSnap.mods },
    ...(rules
      ? {
          attack: mulN(eSnap.attack, rules.enemyAtkMult ?? 1),
          maxHp: mulN(eSnap.maxHp, rules.enemyHpMult ?? 1),
          mods: rules.enemyExtraMods ? mergeAdd(eSnap.mods, rules.enemyExtraMods) : eSnap.mods,
        }
      : {}),
  };
  const maxRounds = rules?.maxRounds ?? MAX_COMBAT_ROUNDS;
  const healMult = rules?.healMult ?? 1;
  const shieldCap = rules?.shieldCapRatio ?? SHIELD_CAP_RATIO;

  const p: Fighter = {
    snap: pEff,
    hp: mulN(pEff.maxHp, rules?.playerStartHpPct ?? 1),
    shield: gnZero(),
    stunned: false,
    weaken: 0,
    atkRamp: 1,
    defSunder: 0,
    comboUses: 0,
    stats: emptyStats(),
  };
  const e: Fighter = {
    snap: eEff,
    hp: { ...eEff.maxHp },
    shield: gnZero(),
    stunned: false,
    weaken: 0,
    atkRamp: 1,
    defSunder: 0,
    comboUses: 0,
    stats: emptyStats(),
  };
  const log: CombatLogEntry[] = [];

  const hpPct = (f: Fighter): number => Math.max(0, Math.min(1, ratio(f.hp, f.snap.maxHp)));
  const push = (
    t: CombatLogEntry["t"],
    side: CombatLogEntry["side"],
    text: string,
    dmg?: GNum,
    quality?: QualityId,
  ): void => {
    log.push({
      t,
      side,
      text,
      dmg: dmg ? formatGN(dmg) : undefined,
      php: hpPct(p),
      ehp: hpPct(e),
      // 只有法宝出手那几行带品阶 —— 其余行不许凭空多一个字段(见 types 的注释)
      ...(quality ? { quality } : {}),
    });
  };

  /**
   * 震慑落地前的最后一道门:受方若带着「净念」法宝,有机会当场挣脱。
   *
   * 三个落点(词条 stunRate、法宝震慑、敌人神通震慑)都走这里 —— 一处漏了,
   * 净念就变成「只挡某一种摄魂」的半成品,而玩家从界面上看不出差别。
   * 挣脱概率取自受方自己的法宝,与出手的一方无关。
   */
  const tryStun = (target: Fighter): boolean => {
    const owned = (target.snap.artifacts ?? []).find((o) => o.def.active.effect.type === "purge");
    // 上限 0.9 写在 data/artifacts 里:留一丝「摄魂也不是吃素的」——再高也不该等于免疫
    if (owned && rng.chance(artifactValue(owned.def, owned.level).active.amount)) {
      target.stats.artifactProcs += 1;
      const who = target.snap.isPlayer ? "你" : `【${target.snap.name}】`;
      push(
        "proc",
        target.snap.isPlayer ? "p" : "e",
        `${who}的【${owned.def.name}】灵光一照,摄魂之力散于无形。`,
      );
      return false;
    }
    target.stunned = true;
    return true;
  };

  /** 护体灵光有极限:护盾总量不超过最大生命的一定比例(默认一半,可被世界规则覆盖) */
  const gainShield = (f: Fighter, amount: GNum): void => {
    f.shield = gnMin(add(f.shield, amount), mulN(f.snap.maxHp, shieldCap));
  };

  // 开战护盾
  for (const f of [p, e]) {
    const pct = modOf(f.snap.mods, "shieldOnStart");
    if (pct > 0) {
      gainShield(f, mulN(f.snap.maxHp, pct));
      push("shield", f.snap.isPlayer ? "p" : "e", `${f.snap.name}灵光护体,凝起一层护盾。`);
    }
  }
  push("info", "sys", `你与【${eSnap.name}】狭路相逢!`);

  /**
   * 结算一次伤害,返回**护盾实际吸收的量**。
   *
   * 原来只返回 `boolean`(护盾是否恰好被打光),而玄罡反震只认那一个点 ——
   * 于是它在罡盾流手上几乎从不触发(见下方 `xuangang` 的注释)。
   * 返回吸收量之后,反震可以按「盾替你挡了多少」来定,不必赌「盾破的那一刹那」。
   */
  const applyDamage = (
    attacker: Fighter | null,
    target: Fighter,
    dmg: GNum,
    bypassShield = false,
  ): GNum => {
    let remain = { ...dmg };
    let absorbed: GNum = { m: 0, e: 0 };
    if (!bypassShield && !isZero(target.shield)) {
      absorbed = gnMin(target.shield, remain);
      target.shield = subClamp(target.shield, absorbed);
      remain = subClamp(remain, absorbed);
      target.stats.shieldAbsorbed = add(target.stats.shieldAbsorbed, absorbed);
    }
    target.hp = subClamp(target.hp, remain);
    // Phase 31 S5:铁壁共鸣 —— 近致命伤首次保命(保留 1 点气血,一次性)
    if (isZero(target.hp) && target.snap.ironwallBrace && target.snap.isPlayer) {
      target.snap.ironwallBrace = false;
      target.hp = { m: 1, e: 0 };
      push("proc", "p", `${target.snap.name}气血将尽,铁壁共鸣铮然作响——性命保住了!`);
    }
    // 遥测
    target.stats.taken = add(target.stats.taken, dmg);
    if (bypassShield) target.stats.pierceTaken = add(target.stats.pierceTaken, dmg);
    target.stats.biggestHitTaken = gnMax(target.stats.biggestHitTaken, dmg);
    if (attacker) {
      attacker.stats.dealt = add(attacker.stats.dealt, dmg);
      attacker.stats.hitsLanded += 1;
    }
    return absorbed;
  };

  /** 治疗:受治疗效率规则影响;溢出部分按「溢疗成盾」转化为护盾 */
  const healSelf = (f: Fighter, rawAmount: GNum): void => {
    let amount = healMult === 1 ? rawAmount : mulN(rawAmount, healMult);
    // 组合技·枯泽回春:濒死时治疗增幅,但灵光护盾随之消散一半(有得有失)
    const kuze = f.snap.comboArt === "kuze" && hpPct(f) < LOW_HP_THRESHOLD;
    if (kuze) amount = mulN(amount, 1.5);
    const missing = subClamp(f.snap.maxHp, f.hp);
    const applied = gnMin(missing, amount);
    f.hp = add(f.hp, applied);
    f.stats.healed = add(f.stats.healed, applied);
    if (kuze && !isZero(f.shield)) f.shield = mulN(f.shield, 0.5);
    const conv = modOf(f.snap.mods, "overhealShield");
    if (conv > 0) {
      const overflow = subClamp(amount, applied);
      if (!isZero(overflow)) gainShield(f, mulN(overflow, conv));
    }
  };

  const strike = (
    attacker: Fighter,
    target: Fighter,
    mult: number,
    label: string,
    round: number,
    opts: {
      isSkill?: boolean;
      pierce?: boolean;
      skipFollowups?: boolean;
      skipCounter?: boolean;
    } = {},
  ): boolean => {
    const aMods = attacker.snap.mods;
    const tMods = target.snap.mods;
    const aName = attacker.snap.isPlayer ? "你" : `【${attacker.snap.name}】`;
    const tName = target.snap.isPlayer ? "你" : `【${target.snap.name}】`;
    const side = attacker.snap.isPlayer ? "p" : "e";

    /*
     * 闪避判定 —— 命中先按百分点抵掉闪避，再封顶 0.95。
     * 公式与天机预览共用 netDodgeChance，理由与封顶见那里的注释。
     */
    const dodge = netDodgeChance(tMods, aMods);
    if (rng.chance(dodge)) {
      target.stats.dodges += 1;
      attacker.stats.missedHits += 1;
      push("dodge", side, `${aName}施展${label},却被${tName}身形一晃避开。`);
      return false;
    }

    let factor = mult * (1 + modOf(aMods, "damageBonus")) * (1 - attacker.weaken);
    if (round === 1) factor *= 1 + modOf(aMods, "firstStrike");
    if (hpPct(target) < LOW_HP_THRESHOLD) factor *= 1 + modOf(aMods, "executeDamage");
    // 流派条件:背水 / 锋芒 / 罡盾
    const selfPct = hpPct(attacker);
    if (selfPct < LOW_HP_THRESHOLD) factor *= 1 + modOf(aMods, "lowHpDamage");
    else if (selfPct > FULL_HP_THRESHOLD) factor *= 1 + modOf(aMods, "fullHpDamage");
    if (!isZero(attacker.shield)) factor *= 1 + modOf(aMods, "shieldPower");
    factor *= 1 + rng.float(-DAMAGE_VARIANCE, DAMAGE_VARIANCE);

    const isCrit = rng.chance(CRIT_BASE + modOf(aMods, "critRate"));
    if (isCrit) {
      factor *= 1 + CRIT_DMG_BASE + modOf(aMods, "critDamage");
      attacker.stats.crits += 1;
    }

    const effDefense =
      target.defSunder > 0
        ? mulN(target.snap.defense, Math.max(0.2, 1 - target.defSunder))
        : target.snap.defense;
    const red = mitigation(effDefense, attacker.snap.attack, modOf(aMods, "armorPen"));
    // 真伤:无视护盾与一切减伤词条(防御减免仍计一半)
    let taken: number;
    if (opts.pierce) {
      taken = 1;
      factor *= 1 - red * 0.5;
    } else {
      taken = 1 - modOf(tMods, "damageReduction");
      if (hpPct(target) < LOW_HP_THRESHOLD) taken -= modOf(tMods, "lowHpReduction");
      factor *= 1 - red;
    }
    factor *= Math.max(0.1, taken);

    const dmg = mulN(attacker.snap.attack, Math.max(0.02, factor) * attacker.atkRamp);
    const shieldAbsorbed = applyDamage(attacker, target, dmg, opts.pierce);

    const verb = opts.isSkill ? `施展【${label}】` : `祭出${label}`;
    if (isCrit) {
      push("crit", side, `${aName}${verb},会心一击!${tName}受创甚重。`, dmg);
    } else {
      push(opts.isSkill ? "skill" : "atk", side, `${aName}${verb},击中${tName}。`, dmg);
    }

    /*
     * 组合技·玄罡反震:**护盾每承受一次打击,就震出一道罡气**(每场限两次)。
     *
     * 原来的触发条件是「护盾被击破的刹那」(`isZero(target.shield)`),而罡盾流
     * 只有 `shieldOnStart 0.4` 一层盾、被打光后不再生。能打光它的多是单段高伤 ——
     * 那种场合罡盾流本来就撑不住,**「盾破」那一刻往往就是败局已定**。
     * 实测五个天界里这条组合技的增益是 `0/0/0/-3/-13`,一个正增益都没有
     * (见 `core/comboArtValue.spec`)。
     *
     * 改成「护盾挡住伤害就反震」:
     * - 不必赌「盾破的那一刹那」,盾还在的时候就能换到伤害
     * - 与「罡盾」这个主题一致 —— 护盾本身就该有反击的意味
     * - 每场限两次没变,所以不会变成无上限的输出引擎
     *
     * 反震量按**这次被盾挡掉的伤害**折算(0.9 倍),而不是凭空一个固定值 ——
     * 挡得多就震得狠,挡不住(真伤穿透)就一点都震不出来。
     */
    if (
      target.snap.comboArt === "xuangang" &&
      target.comboUses < 2 &&
      !isZero(shieldAbsorbed) &&
      !isZero(target.hp)
    ) {
      target.comboUses += 1;
      push("proc", target.snap.isPlayer ? "p" : "e", `${tName}罡盾硬撼,碎光化作反震之力!`);
      strike(
        target,
        attacker,
        1.8 * (1 + modOf(target.snap.mods, "counterDamage")),
        "玄罡反震",
        round,
        {
          skipFollowups: true,
          skipCounter: true,
        },
      );
      if (isZero(attacker.hp)) return true;
    }

    // 吸血
    const ls = modOf(aMods, "lifesteal");
    if (ls > 0) {
      healSelf(attacker, mulN(dmg, ls));
    }
    // 反击(锋反词条增幅反击威力):多段攻击的每一段都可能挨反击
    if (!opts.skipCounter && !isZero(target.hp) && rng.chance(modOf(tMods, "counterRate"))) {
      target.stats.counters += 1;
      push("proc", target.snap.isPlayer ? "p" : "e", `${tName}顺势反击!`);
      strike(target, attacker, 0.5 * (1 + modOf(tMods, "counterDamage")), "反击", round, {
        skipFollowups: true,
        skipCounter: true,
      });
    }
    /*
     * 气势再盛,也轮不到死人出手。
     *
     * 反击是**同一记 strike 里**插进来的:上面那次 `strike(target, attacker)` 可能
     * 已经把出手方打死,而本函数还会接着判追击 / 连击 / 震慑,`act` 也会接着结算
     * 技能附加效果(含 drain 治疗)。于是出现过「先被反击打到 0 血 → 追击打死敌人
     * → 吸血把自己救回 → 判胜」的完整链条:战报里 php 已经 0,下一行又活了。
     *
     * 同一道门在玄罡反震分支里早就有(`if (isZero(attacker.hp)) return;`),
     * 这里漏了 —— 死不是可继续行动的状态,补上与那条同口径。
     */
    if (isZero(attacker.hp)) return true;
    if (opts.skipFollowups) return true;
    // 组合技·锋连诀:满血会心必接一记追击(每场限一次)
    if (
      isCrit &&
      attacker.snap.comboArt === "fenglian" &&
      attacker.comboUses < 1 &&
      !isZero(target.hp)
    ) {
      attacker.comboUses += 1;
      attacker.stats.combos += 1;
      push("proc", side, `${aName}锋芒未敛,剑势连绵——锋连诀!`);
      strike(attacker, target, 0.7 * (1 + modOf(aMods, "comboDamage")), "锋连诀", round, {
        skipFollowups: true,
        skipCounter: true,
      });
    }
    // 连击(连环词条增幅追击威力)
    if (!isZero(target.hp) && rng.chance(modOf(aMods, "comboRate"))) {
      attacker.stats.combos += 1;
      strike(attacker, target, 0.6 * (1 + modOf(aMods, "comboDamage")), "追击", round, {
        skipFollowups: true,
        skipCounter: true,
      });
    }
    // 连击追打也可能被反震打死：0 血的一方不该再震慑（B77）
    if (isZero(attacker.hp)) return true;
    // 震慑
    if (!isZero(target.hp) && rng.chance(modOf(aMods, "stunRate"))) {
      if (tryStun(target)) push("proc", side, `${tName}被震得气血翻涌,一时难以动弹!`);
    }
    return true;
  };

  const act = (self: Fighter, foe: Fighter, round: number): void => {
    if (isZero(self.hp) || isZero(foe.hp)) return;
    const name = self.snap.isPlayer ? "你" : `【${self.snap.name}】`;
    const side = self.snap.isPlayer ? "p" : "e";

    // 震慑跳过 —— 必须在回合回复与法宝自动触发**之前**。
    // 震慑的语义是「这一手被掐掉」:被震慑者这一回合该什么都不做。
    // 放在后面的话,被震慑者照样回血(regenPerRound)、照样放开法宝
    // (伤害/吸命/护盾/治疗/破甲……),只是少了那一记普通攻击 ——
    // 与「震慑不是文案,它掐掉对方那一手」的设计承诺相悖。
    if (self.stunned) {
      self.stunned = false;
      self.stats.stunnedTurns += 1;
      push("info", side, `${name}气血逆涌,这一招被生生打断。`);
      return;
    }

    // 回合回复
    const regen = modOf(self.snap.mods, "regenPerRound");
    if (regen > 0 && hpPct(self) < 1) {
      healSelf(self, mulN(self.snap.maxHp, regen));
    }
    // 法宝自动触发(元婴起可佩两件)
    for (const owned of self.snap.artifacts ?? []) {
      if (isZero(foe.hp)) return;
      const art = owned.def;
      const eff = art.active.effect;
      // 净念是随身被动,由 tryStun 在受慑的那一刻接管 —— 不走「每 N 回合出手」的节拍
      if (eff.type === "purge") continue;
      if (round % art.active.interval !== 0) continue;
      self.stats.artifactProcs += 1;
      // 数值取自 artifactValue —— 界面上的神通说明读的是同一个函数,不会各说各话
      const values = artifactValue(art, owned.level).active;
      if (eff.type === "damage") {
        const dmgAmt = mulN(self.snap.attack, values.amount);
        applyDamage(self, foe, dmgAmt);
        push(
          "proc",
          side,
          `${name}的【${art.name}】自行出手——${art.active.name}!`,
          dmgAmt,
          art.quality,
        );
      } else if (eff.type === "drain") {
        // 吸命:伤害与回复是同一件事的两面 —— 打出多少,按比例补回自身
        const dmgAmt = mulN(self.snap.attack, values.amount);
        applyDamage(self, foe, dmgAmt);
        const returned = mulN(dmgAmt, values.heal ?? 0);
        healSelf(self, returned);
        push(
          "proc",
          side,
          `${name}的【${art.name}】吸取敌手精血——${art.active.name}!`,
          dmgAmt,
          art.quality,
        );
      } else if (eff.type === "shield") {
        gainShield(self, mulN(self.snap.maxHp, values.amount));
        push("shield", side, `【${art.name}】灵光大盛,护盾加身。`, undefined, art.quality);
      } else if (eff.type === "heal") {
        healSelf(self, mulN(self.snap.maxHp, values.amount));
        push("heal", side, `【${art.name}】洒下灵光,${name}伤势恢复。`, undefined, art.quality);
      } else if (eff.type === "stun") {
        if (tryStun(foe)) {
          push(
            "proc",
            side,
            `【${art.name}】摄住${foe.snap.isPlayer ? "你" : `【${foe.snap.name}】`}的心神,那一手没能出。`,
            undefined,
            art.quality,
          );
        }
      } else if (eff.type === "sunder") {
        foe.defSunder = Math.max(foe.defSunder, values.amount);
        push(
          "proc",
          side,
          `【${art.name}】${art.active.name},${foe.snap.isPlayer ? "你的" : `【${foe.snap.name}】的`}护体被撕开一道口子。`,
          undefined,
          art.quality,
        );
      } else {
        // 与 sunder 同策略:多件削弱法宝同回合触发时取最强,不 after-write-wins ——
        // 否则把弱的排在装备栏后面会让它覆盖强的、越加越弱,而两行词条都亮着
        foe.weaken = Math.max(foe.weaken, values.amount);
        push(
          "proc",
          side,
          `【${art.name}】发威,${foe.snap.isPlayer ? "你" : `【${foe.snap.name}】`}的攻势被削弱了。`,
          undefined,
          art.quality,
        );
      }
    }
    if (isZero(foe.hp)) return;
    // 选择技能
    let mult = 1;
    let label = self.snap.isPlayer ? "一记攻势" : "一记爪击";
    let isSkill = false;
    let effect: string | undefined;
    for (const sk of self.snap.skills) {
      if (rng.chance(sk.rate)) {
        mult = sk.mult;
        label = sk.name;
        isSkill = true;
        effect = sk.effect;
        self.stats.skillCasts += 1;
        break;
      }
    }
    /*
     * 命中门：`strike` 返回「这一记有没有落在身上」。
     *
     * 接触类附加效果（bleed / drain / stun）必须跟着这一记走 —— 闪避只免主伤害
     * 而不免暗伤，战报会先写「避开」又写「撕开裂口」，且闪避流凭空吃一段不可躲的
     * 伤害。修复前的复现见 fuzz/combatSkillHitFuzz.spec（F79）。
     *
     * `shield` 是自身起盾，与是否命中无关；`multi` 是多段攻击，逐段各自掷闪避，
     * 故这两条不看 `landed`（后者的「逐段独立」由同一文件的边界用例钉住）。
     */
    const landed = strike(self, foe, mult, label, round, {
      isSkill,
      pierce: effect === "pierce",
    });
    /*
     * 技能命中后,出手方自己也可能已经不在了(反击 / 玄罡反震)。附加效果里的
     * drain 治疗会把 0 血救回、shield 会凭空多一层盾 —— 死亡之后不该再有这些。
     * 与上面 strike 内的那道门同口径,只是这一处在**整次出手之后**再看一眼。
     */
    if (isZero(self.hp)) return;
    // 技能附加效果
    if (effect && !isZero(foe.hp)) {
      if (effect === "multi") {
        // 多段:两次 45% 追打,每段均可能挨反击
        for (let i = 0; i < 2 && !isZero(foe.hp) && !isZero(self.hp); i += 1) {
          strike(self, foe, mult * 0.45, label, round, { isSkill: true, skipFollowups: true });
        }
      } else if (effect === "shield") {
        gainShield(self, mulN(self.snap.maxHp, 0.1));
        push("shield", side, `${name}的【${label}】灵光化盾,护体凝起。`);
      } else if (landed && effect === "stun" && rng.chance(0.5)) {
        tryStun(foe);
      } else if (landed && effect === "drain") {
        healSelf(self, mulN(self.snap.maxHp, 0.06));
        // 与法宝段同一条纪律:改了气血/护盾就要有一行说得出发生了什么。
        // 此前 drain / shield / bleed 三种技能附加效果只结算不落字 —— 战报里
        // 气血与护盾会莫名增减(bleed 的伤害甚至不在任何一行里)。
        push("heal", side, `${name}的【${label}】反哺自身,伤势稍愈。`);
      } else if (landed && effect === "bleed") {
        const wound = mulN(self.snap.attack, 0.3);
        applyDamage(self, foe, wound);
        push(
          "proc",
          side,
          `${name}的【${label}】在${foe.snap.isPlayer ? "你" : `【${foe.snap.name}】`}身上撕开裂口,暗伤迸发。`,
          wound,
        );
      }
    }
  };

  let rounds = 0;
  // 先手判定:一条阈值,不是连续收益 —— 两个数都要留着给战后分析(见 CombatResult.firstMove)
  /*
   * 两侧同一个口径:**基础速度 × (1 + speed 词条)**。
   *
   * 此前写的是 `pSpeed = 1 + modOf(pEff.mods, "speed")`、`eSpeed = eEff.speed` ——
   * 两边意头完全不同:玩家侧是「词条倍率(基准 1)」,敌人侧是「速度的绝对值」,
   * `1.08 >= 1.2` 这种比较没有意义。而敌人身上的 `speed` **词条**从来没进过先手判定
   * —— 追风契写「敌方速度 +20%」(`enemyExtraMods: { speed: 0.2 }`),那个 0.2 被并进
   * `eEff.mods.speed` 之后就没人读了,契约卖 1.9 倍道源却一个字都不改战局。
   *
   * 修这条的前提是**先把快照约定统一**:`core/playerSnap` / `buildSim` / `buildSearch`
   * 三处原本写 `speed: 1 + mods.speed`,把词条折进了快照,而 `makeSnap` 的敌人快照
   * 是纯基础值 —— 两套约定并存,先手判定再怎么改都会有一侧算两遍或一次都不算。
   * 现在三处都改成基础值 `speed: 1`,词条统一由这里乘一次,与库那份
   * `statNum(c, speed) * (1 + mod(c.mods, "speed"))` 同形。
   *
   * 平手时仍是玩家先(`>=`,不是 `>`),这条确定性不动。
   */
  const pSpeed = pEff.speed * (1 + modOf(pEff.mods, "speed"));
  const eSpeed = eEff.speed * (1 + modOf(eEff.mods, "speed"));
  const pFirst = pSpeed >= eSpeed;
  const perRounds = rules?.perRounds;
  /** 这条规则在这一场触发了几次 —— 与 `e.atkRamp` 同步累加,战后如实带出 */
  let perRoundsProcs = 0;
  // Phase 30.7: Boss 阶段系统 + 机制家族
  let phaseIdx = -1;
  const bossPhases = eSnap.phases ?? [];
  const bossMods: StatMods = { ...eEff.mods };
  const bossSkills = [...eEff.skills];
  eEff.mods = bossMods;
  eEff.skills = bossSkills;

  const applyPhaseTransition = (): void => {
    const hpRatio = hpPct(e);
    let nextIdx = -1;
    for (let i = 0; i < bossPhases.length; i += 1) {
      if (hpRatio <= bossPhases[i]!.hpThreshold) nextIdx = i;
    }
    if (nextIdx > phaseIdx) {
      for (let i = phaseIdx + 1; i <= nextIdx; i += 1) {
        const ph = bossPhases[i]!;
        if (ph.modChanges) Object.assign(bossMods, ph.modChanges);
        if (ph.skillChanges) {
          bossSkills.length = 0;
          bossSkills.push(...ph.skillChanges);
        }
        if (ph.label) push("info", "e", `【${eSnap.name}】${ph.label}!`);
      }
      phaseIdx = nextIdx;
    }
  };

  for (let round = 1; round <= maxRounds; round += 1) {
    rounds = round;
    // Boss 阶段检测(在每回合开始前触发)
    if (bossPhases.length > 0 && !isZero(e.hp)) applyPhaseTransition();
    // 长生印:每隔若干回合玩家得一枚印记(恢复+护盾),敌人攻势渐涨
    if (perRounds && round % perRounds.interval === 0 && !isZero(p.hp) && !isZero(e.hp)) {
      healSelf(p, mulN(p.snap.maxHp, perRounds.playerHealPct));
      gainShield(p, mulN(p.snap.maxHp, perRounds.playerShieldPct));
      e.atkRamp += perRounds.enemyAtkGrowth;
      perRoundsProcs += 1;
      /*
       * 战报这一句只在**第一次**触发时给全,之后压成短句 —— 这条规则在长战里
       * 会触发七八次,每次都印一整句会把战报淹掉(实测 6 回合的对局触发 3 次,
       * 12 回合的触发 5 次以上)。次数与最终倍率由 `CombatResult.atkRamp` 带出,
       * 战后分析那一行才是玩家该读的汇总。
       */
      push(
        "heal",
        "p",
        perRoundsProcs === 1
          ? `岁月为你加冕——长生印生效,气血与护盾俱增;敌人杀意亦涨。`
          : `长生印再凝一层(第 ${perRoundsProcs} 次),看来这一战要拖久了。`,
      );
    }
    const order: [Fighter, Fighter][] = pFirst
      ? [
          [p, e],
          [e, p],
        ]
      : [
          [e, p],
          [p, e],
        ];
    for (const [self, foe] of order) {
      act(self, foe, round);
      if (isZero(p.hp) || isZero(e.hp)) break;
    }
    if (isZero(p.hp) || isZero(e.hp)) break;
  }

  let win: boolean;
  if (isZero(e.hp) && !isZero(p.hp)) {
    win = true;
    push("win", "sys", `【${eSnap.name}】轰然倒地,魂飞魄散。此战,你胜了。`);
  } else if (isZero(p.hp)) {
    win = false;
    push("lose", "sys", "你气血耗尽,身负重伤,含恨败退……");
  } else {
    // 回合耗尽:你是猎手,拖不死对方即是无功而返(防「不死但杀不动」流躺赢)
    win = false;
    push("lose", "sys", `鏖战多时仍未能建功,【${eSnap.name}】遁走,你无功而返。`);
  }
  return {
    win,
    log,
    rounds,
    playerHpPct: hpPct(p),
    // 敌人加成的来源随战报带走 —— 战后分析不必回头去猜这一场是怎么变难的
    foeOrigin: eSnap.origin,
    // 先手判定如实带出:这是条阈值(见 CombatResult.firstMove 的注释),战后分析据此讲清「差多少」
    firstMove: { playerFirst: pFirst, playerSpeed: pSpeed, enemySpeed: eSpeed },
    /*
     * 「每隔 N 回合」把敌人攻势抬到了几倍 —— 此前 `atkRamp` 乘进了伤害却从不带出,
     * 玩家只能从战报里一句「敌人杀意亦涨」去猜。只有在真有这条规则时才给字段。
     */
    ...(perRounds && perRoundsProcs > 0
      ? { atkRamp: { procs: perRoundsProcs, factor: e.atkRamp } }
      : {}),
    stats: { player: p.stats, enemy: e.stats },
  };
}

/** 战力估算用:双方快照的简化胜率(离线结算取样) */
export function sampleWinRate(
  pSnap: CombatantSnap,
  eSnap: CombatantSnap,
  rng: RandomService,
  samples = 3,
  rules?: CombatRules,
): number {
  let wins = 0;
  for (let i = 0; i < samples; i += 1) {
    if (resolveCombat(pSnap, eSnap, rng, rules).win) wins += 1;
  }
  const table = [0.08, 0.4, 0.72, 0.93];
  // 表是 4 档胜率,须按"胜的比例"取档,不能按胜的**个数**取 —— 否则 samples 一
  // 变,同一胜率的取值就漂(2/2 本应是顶档却被当成 2/3)。旧实现写死 samples===3,
  // 参数是个谎言;凡是升 samples 的新调用方都会悄悄虚报/漏报胜率。
  const frac = wins / samples;
  return table[Math.min(table.length - 1, Math.round(frac * (table.length - 1)))]!;
}

/**
 * 取样的**原始胜率比例**(0..1,不套 0.08 保底)—— 专供离线历练结算。
 *
 * 为什么离线不能用带保底的 `sampleWinRate`:
 *   它对「三取样全负」仍保底 0.08。离线按「战斗场数 × 胜率」整段折算,而场数随
 *   挂机时长膨胀(12 小时可上万战)—— 打不过的号 × 海量场次,8% 也能积出上百"胜",
 *   从而按 region.tier 掉高阶装备(实测 major3 挂仙界 12h 净得 6 件高阶件)。
 *
 *   离线的历练收益必须"打得过"才给:取样全负(打不过)就取到 0,没有胜场就没有掉落。
 *   (远征等长线内容仍用带 0.08 保底的 `sampleWinRate`,那里节奏不同、不构成批量白嫖。)
 */
export function sampleWinRateRaw(
  pSnap: CombatantSnap,
  eSnap: CombatantSnap,
  rng: RandomService,
  samples = 3,
  rules?: CombatRules,
): number {
  let wins = 0;
  for (let i = 0; i < samples; i += 1) {
    if (resolveCombat(pSnap, eSnap, rng, rules).win) wins += 1;
  }
  return samples > 0 ? wins / samples : 0;
}

/**
 * 胜算档文案 —— 单一事实源。
 *
 * 远征天机(expedition.previewFight)与秘境预览(secretRealm)都用同一组档位,
 * 曾各写一份:改一档、不改另一处,两面文案就对不上了。故抽成一处,阈值与措辞
 * 都钉在这里(0.9/0.6/0.35 → 四档字样)。
 */
export function winTextForRate(rate: number): string {
  return rate >= 0.9
    ? "胜算在握"
    : rate >= 0.6
      ? "约有七成胜算"
      : rate >= 0.35
        ? "五五之数,凶险参半"
        : "凶多吉少";
}

/**
 * 通关率档索引(0.85/0.6/0.4/0.15 → 0..4)。
 *
 * 档位是多个模块的公共事实(战力对比、远征难度、修士实验室换装推演都要按档
 * 前后比较),故连数字带措辞都抽到一处:比较逻辑用 `clearRateRank` 拿档位索引,
 * 展示用 `clearRateText` 拿当档字眼 —— 两者同源,不会各说各话。
 */
export function clearRateRank(rate: number): number {
  return rate >= 0.85 ? 4 : rate >= 0.6 ? 3 : rate >= 0.4 ? 2 : rate >= 0.15 ? 1 : 0;
}

/**
 * 通关率档文案 —— 单一事实源(0.85/0.6/0.4/0.15 → 五档)。
 *
 * 世界对比(compare.rateText)、远征难度(expedition.celestialForecast)与修士实验室
 * (lab)共用同一组阈值与档词,曾各写一份、顶档还各用一个近义词(稳操胜券/胜券
 * 在望),改一档就两面脱节。故抽成一处,阈值与措辞都钉在这里。
 */
export function clearRateText(rate: number): string {
  return ["九死一生", "凶险", "胜负各半", "略占上风", "稳操胜券"][clearRateRank(rate)]!;
}
