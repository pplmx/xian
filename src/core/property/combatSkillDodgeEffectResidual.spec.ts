/**
 * 战斗技能 · 闪避只免主伤害，接触类附加效果必须跟着命中走（F79 属性化）
 *
 * ## 历史缺陷（commit 80c71bdd，第三十七批搜出）
 *
 * ```text
 * combat.ts strike()  被闪避 → return（只免掉主伤害）
 * combat.ts act()     在 strike() 返回后无条件结算 multi/stun/drain/shield/bleed
 * ```
 *
 * 于是同一记技能先写「却被你身形一晃避开」，下一行又写「在你身上撕开裂口」；
 * 闪避流凭空吃一段不可躲的暗伤、被闪避的吸血照样反哺、被闪避的震慑仍然定身。
 * 修复让 `strike` 返回是否命中，`act` 只在命中后结算 **bleed / drain / stun**；
 * `shield` 是自身起盾、`multi` 是逐段独立，两者不看命中门。
 *
 * ## 旧实现红点
 *
 * 第一组把随机源钉成恒 0（每记必闪）：旧实现下 bleed 仍扣血并落字、drain 仍落
 * 「反哺自身」、stun 仍掐掉玩家那一手 —— 三条各自点名；第二组是「命中时照常结算」
 * 的守卫（旧实现也绿，防的是把效果一起删掉）；第三组钉住 shield / multi 不跟命中门。
 *
 * ## 输入空间
 *
 * - 技能：敌人库 141 条技能里全部 bleed / drain / stun（真实名字与倍率），
 *   只把 `rate` 改成 1 保证每回合都放这一条；
 * - 战斗：随机回合数 2~5、随机敌攻 100~400；命中组再随机玩家闪避 0~0.3；
 * - 随机源：闪避组恒 0（必闪），命中组恒 0.4（必中，且震慑的 50% 判定成立），
 *   multi 组用调用序列（主段闪、后续段中）。
 *
 * 固定种子由 `assertProperty` 从属性名派生；收缩把回合数、技能下标与敌攻调小。
 */
import { describe, expect, it } from "vite-plus/test";
import { resolveCombat } from "@/core/combat";
import { RandomService } from "@/utils/random";
import { gn, toNum } from "@/utils/gnum";
import { ENEMIES } from "@/data/enemies";
import { assertProperty, float, int } from "@/test/propertyHarness";
import type { CombatantSnap, CombatResult, CombatSkill } from "@/types";

type ContactEffect = "bleed" | "drain" | "stun";

interface ContactSkill {
  effect: ContactEffect;
  skill: CombatSkill;
  enemyName: string;
}

/** 敌人库里的全部接触类技能（真实数据，不是手写夹具） */
const CONTACT: ContactSkill[] = [];
for (const enemy of ENEMIES) {
  for (const skill of enemy.skills) {
    if (skill.effect === "bleed" || skill.effect === "drain" || skill.effect === "stun") {
      CONTACT.push({ effect: skill.effect, skill, enemyName: enemy.name });
    }
  }
}

function player(dodgeRate: number): CombatantSnap {
  return {
    name: "试验者",
    icon: "x",
    isPlayer: true,
    speed: 1,
    attack: gn(2000),
    defense: gn(0),
    maxHp: gn(100_000),
    mods: { dodgeRate },
    skills: [],
  };
}

function battle(
  contact: ContactSkill,
  opts: { dodgeRate: number; rng: RandomService; rounds: number; enemyAttack: number },
): CombatResult {
  const enemy: CombatantSnap = {
    name: `毒物·${contact.enemyName}`,
    icon: "x",
    isPlayer: false,
    speed: 100,
    attack: gn(opts.enemyAttack),
    defense: gn(0),
    maxHp: gn(100_000),
    mods: {},
    // rate=1：每回合都放这一条，闪避/命中的判断才只由随机源决定
    skills: [{ ...contact.skill, rate: 1 }],
  };
  return resolveCombat(player(opts.dodgeRate), enemy, opts.rng, { maxRounds: opts.rounds });
}

function hasLine(result: CombatResult, needle: string): boolean {
  return result.log.some((line) => line.text.includes(needle));
}

describe("F79 · 被闪避的技能不结算接触类附加效果", () => {
  it("必闪：bleed 不扣血、drain 不落反哺、stun 不掐玩家那一手", () => {
    expect(() =>
      assertProperty<{ skill: number; rounds: number; enemyAttack: number }>({
        name: "被闪避的接触类技能不结算",
        runs: 24,
        gen: (rng) => ({
          skill: int(rng, 0, CONTACT.length - 1),
          rounds: int(rng, 2, 5),
          enemyAttack: int(rng, 100, 400),
        }),
        check: ({ skill, rounds, enemyAttack }) => {
          if (CONTACT.length === 0) return "敌人库里没有接触类技能 —— 判据空转";
          const contact = CONTACT[skill];
          if (!contact) return "技能下标越界 —— 判据空转";
          const result = battle(contact, {
            dodgeRate: 0.95,
            rng: new RandomService(() => 0),
            rounds,
            enemyAttack,
          });
          if (result.stats!.player.dodges === 0) {
            return "恒 0 随机源下这一记没有被闪避 —— 夹具前提不成立";
          }
          if (contact.effect === "bleed") {
            if (toNum(result.stats!.enemy.dealt) !== 0) {
              return `闪避了【${contact.skill.name}】，却仍被「暗伤迸发」扣血（${toNum(result.stats!.enemy.dealt)}）—— 闪避只免掉了主伤害`;
            }
            if (hasLine(result, "撕开裂口")) {
              return "战报先写「避开」又写「撕开裂口」—— 两行自相矛盾";
            }
            return null;
          }
          if (contact.effect === "drain") {
            if (hasLine(result, "反哺自身")) {
              return `闪避了【${contact.skill.name}】，战报却仍写「反哺自身」—— 吸血不认命中`;
            }
            return null;
          }
          if (result.stats!.player.stunnedTurns > 0) {
            return `闪避了【${contact.skill.name}】，玩家仍被定住 ${result.stats!.player.stunnedTurns} 手`;
          }
          if (toNum(result.stats!.enemy.taken) === 0) {
            return "玩家被震慑技掐掉了所有出手 —— 被闪避的震慑仍生效";
          }
          return null;
        },
        shrink: (input, stillFails) => {
          const out: { skill: number; rounds: number; enemyAttack: number }[] = [];
          if (input.rounds > 2 && stillFails({ ...input, rounds: 2 })) {
            out.push({ ...input, rounds: 2 });
          }
          if (input.enemyAttack > 100 && stillFails({ ...input, enemyAttack: 100 })) {
            out.push({ ...input, enemyAttack: 100 });
          }
          if (input.skill > 0 && stillFails({ ...input, skill: 0 })) {
            out.push({ ...input, skill: 0 });
          }
          return out;
        },
      }),
    ).not.toThrow();
  });

  it("命中时三种接触类效果仍照常结算（防「把效果一起删了」）", () => {
    expect(() =>
      assertProperty<{ skill: number; rounds: number; enemyAttack: number; dodgeRate: number }>({
        name: "命中的接触类技能照常结算",
        runs: 24,
        gen: (rng) => ({
          skill: int(rng, 0, CONTACT.length - 1),
          rounds: int(rng, 2, 4),
          enemyAttack: int(rng, 100, 400),
          dodgeRate: float(rng, 0, 0.3),
        }),
        check: ({ skill, rounds, enemyAttack, dodgeRate }) => {
          if (CONTACT.length === 0) return "敌人库里没有接触类技能 —— 判据空转";
          const contact = CONTACT[skill];
          if (!contact) return "技能下标越界 —— 判据空转";
          const result = battle(contact, {
            dodgeRate,
            // 0.4 对 dodgeRate ≤ 0.3 必中；对震慑的 50% 判定又成立
            rng: new RandomService(() => 0.4),
            rounds,
            enemyAttack,
          });
          if (result.stats!.player.dodges !== 0) {
            return `闪避 ${dodgeRate} 配恒 0.4 随机源竟出现了闪避 —— 夹具前提不成立`;
          }
          if (contact.effect === "bleed") {
            if (toNum(result.stats!.enemy.dealt) <= 0) return "命中的 bleed 不造成额外伤害";
            if (!hasLine(result, "撕开裂口")) return "命中的 bleed 没有落战报";
            return null;
          }
          if (contact.effect === "drain") {
            if (!hasLine(result, "反哺自身")) return "命中的 drain 没有落「反哺自身」";
            return null;
          }
          if (result.stats!.player.stunnedTurns === 0) {
            return "命中的震慑没有让玩家损失回合";
          }
          return null;
        },
        shrink: (input, stillFails) => {
          const out: {
            skill: number;
            rounds: number;
            enemyAttack: number;
            dodgeRate: number;
          }[] = [];
          if (input.rounds > 2 && stillFails({ ...input, rounds: 2 })) {
            out.push({ ...input, rounds: 2 });
          }
          if (input.enemyAttack > 100 && stillFails({ ...input, enemyAttack: 100 })) {
            out.push({ ...input, enemyAttack: 100 });
          }
          if (input.skill > 0 && stillFails({ ...input, skill: 0 })) {
            out.push({ ...input, skill: 0 });
          }
          if (input.dodgeRate > 0 && stillFails({ ...input, dodgeRate: 0 })) {
            out.push({ ...input, dodgeRate: 0 });
          }
          return out;
        },
      }),
    ).not.toThrow();
  });

  it("shield 是自身起盾、multi 逐段独立：两者都不看命中门（边界，不是缺陷）", () => {
    expect(() =>
      assertProperty<{ kind: number; rounds: number; enemyAttack: number }>({
        name: "shield 与 multi 不跟命中门",
        runs: 16,
        gen: (rng) => ({
          kind: int(rng, 0, 1),
          rounds: int(rng, 2, 4),
          enemyAttack: int(rng, 100, 400),
        }),
        check: ({ kind, rounds, enemyAttack }) => {
          if (CONTACT.length === 0) return "敌人库里没有接触类技能 —— 判据空转";
          const source = CONTACT.find((c) => c.effect === "bleed") ?? CONTACT[0];
          if (!source) return "技能下标越界 —— 判据空转";
          if (kind === 0) {
            const result = battle(
              { ...source, skill: { ...source.skill, effect: "shield" } },
              {
                dodgeRate: 0.95,
                rng: new RandomService(() => 0),
                rounds,
                enemyAttack,
              },
            );
            if (!hasLine(result, "灵光化盾")) {
              return "主伤害被闪避后，技能自带的护盾也一起被取消了 —— shield 与是否命中无关";
            }
            if (toNum(result.stats!.enemy.shieldAbsorbed) <= 0) {
              return "护盾没有吸收到玩家的伤害 —— 起盾没生效";
            }
            return null;
          }
          // multi：第 1 次掷技、第 2 次主段闪避、之后各段命中
          let call = 0;
          const scripted = (): number => {
            call += 1;
            return call <= 2 ? 0 : 0.99;
          };
          const result = battle(
            { ...source, skill: { ...source.skill, effect: "multi" } },
            {
              dodgeRate: 0.95,
              rng: new RandomService(scripted),
              rounds,
              enemyAttack,
            },
          );
          if (result.stats!.player.dodges === 0) return "主段没有被闪避 —— 夹具前提不成立";
          if (toNum(result.stats!.enemy.dealt) <= 0) {
            return "主段被闪避后，后续多段也被一并取消 —— 与「逐段独立」的修复口径不符";
          }
          return null;
        },
        shrink: (input, stillFails) => {
          const out: { kind: number; rounds: number; enemyAttack: number }[] = [];
          if (input.rounds > 2 && stillFails({ ...input, rounds: 2 })) {
            out.push({ ...input, rounds: 2 });
          }
          if (input.enemyAttack > 100 && stillFails({ ...input, enemyAttack: 100 })) {
            out.push({ ...input, enemyAttack: 100 });
          }
          if (input.kind > 0 && stillFails({ ...input, kind: 0 })) {
            out.push({ ...input, kind: 0 });
          }
          return out;
        },
      }),
    ).not.toThrow();
  });
});
