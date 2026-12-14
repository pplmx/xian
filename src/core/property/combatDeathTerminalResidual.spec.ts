/**
 * 战斗结算 · 阵亡即终局（F58 属性化）
 *
 * ## 历史缺陷（commit c5084cec 的 F58）
 *
 * `strike()` 的结构是「命中 → 吸血 → 挨反击 → 追击/连击/震慑」。反击是**同一记
 * strike 里嵌套进来的另一次 strike**，它可能把出手方打死；而后面几段只看目标死没死，
 * 不看自己。实测链条：
 *
 * ```text
 *   第 3 行 php=0（玩家被反击击杀）
 *   → 第 4 行「你祭出追击」php=0 仍出手
 *   → 追击的吸血把玩家从 0 血救回
 *   → 判胜（php 0.157）
 * ```
 *
 * 修复是两处同口径的死亡门：反击分支之后 `if (isZero(attacker.hp)) return;`，
 * `act` 里整次出手之后、技能附加效果（含 `drain` 治疗）之前
 * `if (isZero(self.hp)) return;`。玄罡反震分支本来就有这道门。
 *
 * ## 旧实现为什么红
 *
 * 旧实现里「死侧仍能出手 / 被自己的效果救回来 / 产出胜局」是这三条不变量的反面。
 * 本属性的输入空间按旧缺陷的形状偏置：玩家起始气血 ≤20%、敌人 `counterRate` ≥0.6、
 * 玩家带连击与吸血、技能含 `drain`，随机 80 场。旧实现在其中若干场就会出现
 * 「php 0 之后还有己方行」或「php 0 之后又大于 0」或「死侧判胜」，本属性当场红。
 *
 * ## 不变量（只看对外战报与结果，不读内部 Fighter）
 *
 * ```text
 *   ① 某一侧第一次出现 0 血之后，战报里不再出现该侧的行动行
 *   ② 0 血之后该侧的气血百分比不再回升（不许被吸血 / drain / 治疗救活）
 *   ③ 玩家 0 血的时候不许判胜；终局 playerHpPct 必须为 0
 * ```
 *
 * 反空转：随机输入必须真的打到「玩家被反击击杀」的形状（战报里出现
 * `side==="e"` 且文本含「反击」的行、随后 php=0），否则属性只是在测「没人死」。
 */
import { describe, expect, it } from "vite-plus/test";
import { resolveCombat } from "@/core/combat";
import { gn } from "@/utils/gnum";
import { mulberry32, RandomService } from "@/utils/random";
import { assertProperty, int, pick } from "@/test/propertyHarness";
import type { CombatantSnap, CombatLogEntry, CombatSkill, StatMods } from "@/types";

type Rng = () => number;

interface DeathCase {
  seed: number;
  startHpPct: number;
  player: {
    attack: number;
    maxHp: number;
    speed: number;
    counterRate: number;
    comboRate: number;
    lifesteal: number;
    skills: CombatSkill[];
  };
  enemy: { attack: number; maxHp: number; speed: number; counterRate: number };
  rules: { maxRounds: number; healMult: number; shieldCapRatio: number };
}

const EFFECTS = ["drain", "multi", "shield", "bleed", "pierce", "stun"] as const;

function genDeathCase(rng: Rng): DeathCase {
  const playerSkills: CombatSkill[] = [];
  // 必带一个高触发率的 drain 技能：修复前「整次出手之后、附加效果之前」那道门漏了，
  // drain 的治疗正是把 0 血救回的一条路。
  playerSkills.push({
    name: "回元式",
    mult: 1.2 + rng(),
    rate: 1,
    effect: "drain",
  });
  for (let i = int(rng, 0, 1); i > 0; i -= 1) {
    playerSkills.push({
      name: "变式",
      mult: 1 + rng() * 2,
      rate: rng(),
      effect: pick(rng, EFFECTS),
    });
  }
  return {
    seed: int(rng, 1, 0x7fff_ffff),
    startHpPct: pick(rng, [0.01, 0.02, 0.05, 0.1, 0.2]),
    player: {
      attack: int(rng, 10, 60),
      maxHp: int(rng, 60, 200),
      speed: int(rng, 0, 3),
      counterRate: rng() * 0.3,
      comboRate: rng() < 0.7 ? 0.4 + rng() * 0.6 : 0,
      lifesteal: 0.2 + rng() * 0.6,
      skills: playerSkills,
    },
    enemy: {
      attack: int(rng, 400, 2500),
      maxHp: int(rng, 200, 2000),
      speed: int(rng, 0, 2),
      counterRate: 0.6 + rng() * 0.4,
    },
    rules: {
      maxRounds: int(rng, 1, 6),
      healMult: 0.5 + rng() * 1.5,
      shieldCapRatio: 0.2 + rng() * 0.6,
    },
  };
}

function makeSnap(
  name: string,
  isPlayer: boolean,
  attack: number,
  maxHp: number,
  speed: number,
  mods: StatMods,
  skills: CombatSkill[] = [],
): CombatantSnap {
  return {
    name,
    icon: isPlayer ? "user" : "sword",
    isPlayer,
    attack: gn(attack),
    defense: gn(0),
    maxHp: gn(maxHp),
    speed,
    mods,
    skills,
  };
}

/** 第一次出现该侧气血为 0 的行号（-1 = 没死） */
function firstZero(log: readonly CombatLogEntry[], field: "php" | "ehp"): number {
  return log.findIndex((row) => row[field] === 0);
}

function runDeathCase(input: DeathCase) {
  const p = makeSnap(
    "试剑道人",
    true,
    input.player.attack,
    input.player.maxHp,
    input.player.speed,
    {
      counterRate: input.player.counterRate,
      comboRate: input.player.comboRate,
      lifesteal: input.player.lifesteal,
    },
    input.player.skills,
  );
  const e = makeSnap("影煞", false, input.enemy.attack, input.enemy.maxHp, input.enemy.speed, {
    counterRate: input.enemy.counterRate,
  });
  return resolveCombat(p, e, new RandomService(mulberry32(input.seed)), {
    playerStartHpPct: input.startHpPct,
    maxRounds: input.rules.maxRounds,
    healMult: input.rules.healMult,
    shieldCapRatio: input.rules.shieldCapRatio,
  });
}

function checkResult(result: ReturnType<typeof resolveCombat>): string | null {
  const pZero = firstZero(result.log, "php");
  if (pZero >= 0) {
    const later = result.log.slice(pZero + 1);
    const ownRows = later.filter((row) => row.side === "p");
    if (ownRows.length > 0) {
      return (
        `玩家在第 ${pZero} 行气血归零后仍有 ${ownRows.length} 行己方行动：` +
        `「${ownRows[0]!.text}」—— 阵亡不是可继续行动的状态`
      );
    }
    const revived = later.find((row) => row.php > 0);
    if (revived) {
      return (
        `玩家第 ${pZero} 行气血归零后，第 ${result.log.indexOf(revived)} 行 php 又回到 ` +
        `${revived.php} —— 0 血被吸血/治疗救回`
      );
    }
    if (result.win) return `玩家第 ${pZero} 行已 0 血，最终仍被判胜 —— 死侧产出了胜局`;
    if (result.playerHpPct > 0) {
      return `玩家已出现 0 血行，终局 playerHpPct 却是 ${result.playerHpPct} —— 复活`;
    }
  }

  const eZero = firstZero(result.log, "ehp");
  if (eZero >= 0) {
    const later = result.log.slice(eZero + 1);
    const ownRows = later.filter((row) => row.side === "e");
    if (ownRows.length > 0) {
      return `敌人在第 ${eZero} 行气血归零后仍有 ${ownRows.length} 行行动：「${ownRows[0]!.text}」`;
    }
    const revived = later.find((row) => row.ehp > 0);
    if (revived) {
      return `敌人第 ${eZero} 行气血归零后，第 ${result.log.indexOf(revived)} 行 ehp 又回到 ${revived.ehp}`;
    }
  }
  return null;
}

/** 收缩：缩小回合上限 / 起始气血 / 敌人攻击 / 技能条数；顺序固定 */
function shrinkDeathCase(input: DeathCase, stillFails: (c: DeathCase) => boolean): DeathCase[] {
  const out: DeathCase[] = [];
  for (const maxRounds of [1, Math.trunc(input.rules.maxRounds / 2), input.rules.maxRounds - 1]) {
    if (maxRounds >= 1 && maxRounds !== input.rules.maxRounds) {
      const next = { ...input, rules: { ...input.rules, maxRounds } };
      if (stillFails(next)) out.push(next);
    }
  }
  for (const startHpPct of [0.01, input.startHpPct / 2, input.startHpPct - 0.01]) {
    if (startHpPct > 0 && startHpPct < input.startHpPct) {
      const next = { ...input, startHpPct };
      if (stillFails(next)) out.push(next);
    }
  }
  for (let i = 0; i < input.player.skills.length; i += 1) {
    const skills = input.player.skills.filter((_, j) => j !== i);
    const next = { ...input, player: { ...input.player, skills } };
    if (stillFails(next)) out.push(next);
  }
  for (const attack of [400, Math.trunc(input.enemy.attack / 2)]) {
    if (attack < input.enemy.attack) {
      const next = { ...input, enemy: { ...input.enemy, attack } };
      if (stillFails(next)) out.push(next);
    }
  }
  return out;
}

describe("F58 · 阵亡即终局", () => {
  it("随机低血+高反击+连击吸血：0 血之后不再行动、不被救回、不产出胜局", () => {
    let sawZero = false;
    let sawCounterDeath = false;
    expect(() =>
      assertProperty<DeathCase>({
        name: "combat 阵亡终局",
        seed: 0x58c0_1e5,
        runs: 80,
        gen: genDeathCase,
        check: (input) => {
          const result = runDeathCase(input);
          const reason = checkResult(result);
          if (reason !== null) return reason;
          // 观察侧（不参与判定）：这一组是否真的打出了死亡 / 被反击打死
          const pZero = firstZero(result.log, "php");
          const eZero = firstZero(result.log, "ehp");
          if (pZero >= 0 || eZero >= 0) sawZero = true;
          if (
            pZero >= 0 &&
            result.log[pZero]!.side === "e" &&
            result.log[pZero]!.text.includes("反击")
          ) {
            sawCounterDeath = true;
          }
          return null;
        },
        shrink: shrinkDeathCase,
      }),
    ).not.toThrow();
    expect(sawZero, "随机 80 场没有一方阵亡 —— 属性没测到死亡").toBe(true);
    expect(
      sawCounterDeath,
      "随机输入没有走到「玩家被反击击杀」的形状 —— 这不是 F58 的原始反例",
    ).toBe(true);
  });
});
