/**
 * 战斗 · 连击追打之后的死亡门（B77 属性化）
 *
 * ## 历史缺陷（commit 7e3ea169，第三十九批登记、第四十批收尾）
 *
 * `core/combat.ts` 的 `strike()` 在「连击追击」之后、震慑判定之前少一道
 * `if (isZero(attacker.hp)) return true;`。于是出现这样一条链：
 *
 * ```text
 *   敌方在自己的回合里先出手
 *   → 普通一击被玩家护盾吃下，玄罡反震回敬第一记
 *   → 连击追击再被护盾吃下，玄罡反震回敬第二记 —— 敌方自己被打到 0 血
 *   → 旧实现仍走到震慑判定，把「你被震得气血翻涌」落在玩家身上
 * ```
 *
 * 同文件此前已有三处同口径死亡门（反击之后、整次出手之后、技能附加效果之前），
 * 唯独连击追击这一处漏了。产品数据里没有敌方 `stunRate`（`data/enemies.ts` 与全部
 * `enemyExtraMods` 来源都没有），所以这条缺陷在正常路径不可达；本属性守的是
 * `strike()` 自身的契约：**0 血的一方不该再出手，包括追击之后的震慑**。
 *
 * ## 旧实现红点
 *
 * 两条属性的输入空间都把「追打里被反震打死」做成必然形状（见下），旧实现会在
 * 0 血那一行之后多出一行同侧「被震得气血翻涌」；新实现在死亡门处返回。两条属性
 * 互为镜像：一条是敌方在自己的回合里追打，一条是玩家在自己的回合里追打 ——
 * `strike()` 是双方共用的，修复也必须是双方共用的。
 *
 * ## 输入空间
 *
 * ```text
 * 追击方     攻击 20~120（它的连击与震慑都来自这里）
 * 反震方     攻击 20~120（玄罡两记反震的伤害都由它决定，与护盾吸收量无关）
 * 双方气血   各自 = 对方攻击 × hpScale（3.04~3.08）
 * 固定形状   追击方 comboRate/stunRate = 1；反震方 shieldOnStart = 1 + comboArt = xuangang
 * 随机       追击方/反震方攻击、hpScale、战斗随机种子
 * ```
 *
 * 为什么 hpScale 落在 `(2.97, 3.24)` 这一段：
 *
 * - 单记反震（含会心）最多 `1.8 × 1.5 × 1.1 = 2.97` 倍反震方攻击，所以**第一记
 *   反震绝不会提前打死追击方**（早死就绕过了 B77 的漏门，属性会空转）；
 * - 两记反震最少 `2 × 1.8 × 0.9 = 3.24` 倍，所以**第二记必定打死**；
 * - 反震方护盾 = 自身气血 × 0.5 ≥ 1.52 倍追击方攻击，大于普攻（≤1.1 倍）
 *   与追击（≤0.66 倍）之和，两记都能被护盾吸收，第二记反震才触发。
 *
 * 追击方再带 `critRate: -0.05` 抵消 `CRIT_BASE`：会心是另一条与 B77 无关的
 * 随机支路，普攻若会心会一次打光护盾，第二记反震就不触发。这条输入空间量的是
 * 死亡门，故把会心这条支路收掉 —— 与 fuzz 夹具把 `stunRate` 钉成 1 是同一纪律。
 *
 * ## 与既有判据的分工
 *
 * `combatDeathTerminalResidual.spec.ts`（F58）守的是「反击打死出手方之后」的死亡门
 * （玩家 0 血之后仍追击、吸血复活、判胜）；本文件守的是它旁边漏掉的那一处：
 * **玄罡反震在追击里打死出手方之后的震慑**，且两侧镜像都测。两者输入空间不重叠。
 *
 * 固定种子由 `assertProperty` 从属性名派生；收缩向更小的攻击、`hpScale=3.04`、
 * 更小的种子走，失败信息带原始反例与最小反例。
 */
import { describe, expect, it } from "vite-plus/test";
import { resolveCombat } from "@/core/combat";
import { gn } from "@/utils/gnum";
import { mulberry32, RandomService } from "@/utils/random";
import { assertProperty, int } from "@/test/propertyHarness";
import type { CombatantSnap, CombatLogEntry, CombatResult, StatMods } from "@/types";

type Side = "p" | "e";

interface PursuitDeathCase {
  /** 追击方攻击 —— 连击与震慑都来自它 */
  attack: number;
  /** 反震方攻击 —— 玄罡两记反震的伤害基准 */
  reflectAttack: number;
  /** 双方气血 = 对方攻击 × 本倍数，必须落在 (2.97, 3.24) */
  hpScale: number;
  /** 战斗随机种子 */
  seed: number;
}

/** 追击方：自己的回合里连击 100%、震慑 100%（数据里不存在的形状，正是 B77 的最小形状） */
const PURSUER_MODS: StatMods = { comboRate: 1, stunRate: 1, critRate: -0.05 };
/** 反震方：开场满盾 + 玄罡反震（每场至多两记） */
const REFLECTOR_MODS: StatMods = { shieldOnStart: 1 };

function battle(pursuerSide: Side, c: PursuitDeathCase): CombatResult {
  const pursuer: CombatantSnap = {
    name: pursuerSide === "e" ? "连击靶子" : "试验者",
    icon: "user",
    isPlayer: pursuerSide === "p",
    attack: gn(c.attack),
    defense: gn(0),
    maxHp: gn(c.reflectAttack * c.hpScale),
    speed: 2,
    mods: { ...PURSUER_MODS },
    skills: [],
  };
  const reflector: CombatantSnap = {
    name: pursuerSide === "e" ? "试验者" : "罡盾靶子",
    icon: "user",
    isPlayer: pursuerSide === "p" ? false : true,
    attack: gn(c.reflectAttack),
    defense: gn(0),
    maxHp: gn(c.attack * c.hpScale),
    speed: 1,
    mods: { ...REFLECTOR_MODS },
    comboArt: "xuangang",
    skills: [],
  };
  return resolveCombat(
    pursuerSide === "p" ? pursuer : reflector,
    pursuerSide === "e" ? pursuer : reflector,
    new RandomService(mulberry32(c.seed)),
  );
}

/** 返回 null = 成立；返回字符串 = 这条随机输入上的不变量被破坏 */
function checkPursuitDeath(pursuerSide: Side, c: PursuitDeathCase): string | null {
  const result = battle(pursuerSide, c);
  const hpOf = (row: CombatLogEntry): number => (pursuerSide === "e" ? row.ehp : row.php);
  const death = result.log.findIndex((row) => hpOf(row) === 0);
  if (death < 0) return "追击方没有被反震打死 —— 夹具前提失效，属性会空转";
  if (!result.log[death]!.text.includes("玄罡反震")) {
    return `0 血那一行不是玄罡反震（「${result.log[death]!.text}」）—— 输入空间跑偏了`;
  }
  const after = result.log.slice(death + 1).filter((row) => row.side === pursuerSide);
  if (after.length > 0) {
    return (
      `0 血的追击方仍在行动：${after.length} 行，首行「${after[0]!.text}」` +
      `（旧实现少了连击追击之后的死亡门）`
    );
  }
  // 反空转：本场必须真的发生「连击追击 + 两记反震」，否则测的不是 B77 的形状
  const combos = pursuerSide === "e" ? result.stats?.enemy.combos : result.stats?.player.combos;
  if ((combos ?? 0) < 1) return "本场没有连击追击 —— 属性空转";
  const reflects = result.log.filter((row) => row.text.includes("罡盾硬撼")).length;
  if (reflects < 2) return `只反震了 ${reflects} 次 —— 没有走到「追打里被反震」这一步`;
  if (pursuerSide === "e" && !result.win) return "敌方被打死之后却判了败";
  if (pursuerSide === "p" && result.win) return "玩家被打死之后却判了胜";
  return null;
}

function genCase(rng: () => number): PursuitDeathCase {
  return {
    attack: int(rng, 20, 120),
    reflectAttack: int(rng, 20, 120),
    hpScale: 3.04 + rng() * 0.04,
    seed: int(rng, 1, 0xffff_ffff),
  };
}

function shrinkCase(
  input: PursuitDeathCase,
  stillFails: (candidate: PursuitDeathCase) => boolean,
): PursuitDeathCase[] {
  const out: PursuitDeathCase[] = [];
  const push = (patch: Partial<PursuitDeathCase>): void => {
    const candidate = { ...input, ...patch };
    if (stillFails(candidate)) out.push(candidate);
  };
  push({ hpScale: 3.04 });
  if (input.attack > 20) push({ attack: 20 });
  if (input.reflectAttack > 20) push({ reflectAttack: 20 });
  if (input.seed > 1) push({ seed: 1 });
  if (input.attack > 21) push({ attack: Math.max(20, Math.trunc(input.attack / 2)) });
  if (input.reflectAttack > 21) {
    push({ reflectAttack: Math.max(20, Math.trunc(input.reflectAttack / 2)) });
  }
  return out;
}

describe("B77 · 连击追打之后的死亡门（两侧镜像）", () => {
  it("敌方在自己的连击追击里被玄罡反震打死之后，不再落任何敌方行", () => {
    expect(() =>
      assertProperty<PursuitDeathCase>({
        name: "B77 敌方追打被反震致死后不再行动",
        runs: 24,
        gen: genCase,
        check: (input) => checkPursuitDeath("e", input),
        shrink: shrinkCase,
      }),
    ).not.toThrow();
  });

  it("玩家在自己的连击追击里被玄罡反震打死之后，不再落任何玩家行", () => {
    expect(() =>
      assertProperty<PursuitDeathCase>({
        name: "B77 玩家追打被反震致死后不再行动",
        runs: 24,
        gen: genCase,
        check: (input) => checkPursuitDeath("p", input),
        shrink: shrinkCase,
      }),
    ).not.toThrow();
  });
});
