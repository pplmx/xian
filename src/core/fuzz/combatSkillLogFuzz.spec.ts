/**
 * 战斗技能附加效果 · 战报必须读得出来（B19）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * `core/combat` 的六种技能附加效果（`pierce / multi / stun / drain / shield / bleed`）
 * 在 `core/fuzz/combatFuzz.spec` 里只对账**遥测与遥测**：双方 dealt/taken 相等、
 * 闪避/会心/反击行数等于计数器。它没有问「这一笔伤害有没有一行战报」。
 * `combatLogEvents.spec` 守的是普通命中/会心/闪避/相位四类文本 —— 四类都发生在
 * `strike()` 内部；**技能附加效果发生在 `strike()` 之后**，不在它的覆盖里。
 *
 * 于是三处漏记：
 *
 * ```text
 *   effect: "bleed"   额外造成 30% 攻击的伤害（dealt/taken 照记），战报里没有一行
 *   effect: "shield"  给自己加 10% 气血的护盾，战报里没有一行
 *   effect: "drain"   回复 6% 气血，战报里没有一行
 * ```
 *
 * 对照 `artifactEffects` 的同名效果：法宝的 damage / drain / shield / heal 全部先
 * `push` 一行再结算（见 `combat.ts` 的法宝段）。**同一类结算，法宝说得出、技能说不出**
 * —— 这不是「战报要短」，是两种写法并存。
 *
 * ## 可观察的后果（固定夹具实测）
 *
 * 用 `rng ≡ 0.5` 让技能 100% 命中、不暴击、不闪避，玩家技能 mult=1.2、攻击 100：
 *
 * ```text
 *   bleed   玩家侧 dealt=300，而带伤害的战报行只加得出 240（差额 60 完全没写）
 *   shield  被击中 4 次、护盾吸掉 200，战报每行都印「击中你 dmg=100」，而气血一点没掉
 *   drain   healed=100，战报没有任何治疗行
 * ```
 *
 * ## 期望 / 实际
 *
 * 期望：战报行里的伤害与 `stats.dealt` 对得上；技能效果改变的护盾 / 治疗也有一行。
 * 实际：bleed 的伤害凭空出现（HP 列会掉，但没有任何一行给出原因）；shield / drain
 * 的状态变化完全不可见。玩家读到的是「挨了打却不掉血」或「莫名少了一截血」。
 *
 * ## 结论
 *
 * 真缺陷（最小复现不可再小：一名带 bleed 技能的玩家对一名无技能木桩打两回合）。
 * 修复方向：在 `combat.ts` 的技能附加效果分支里，与法宝分支同一写法补 `push`
 * （bleed 行带 `dmg`，shield/heal 行带对应事件类型）；不改随机流、不改数值。
 */
import { describe, expect, it } from "vite-plus/test";
import { resolveCombat } from "@/core/combat";
import { RandomService } from "@/utils/random";
import { gn, toNum } from "@/utils/gnum";
import { ENEMIES } from "@/data/enemies";
import type { CombatantSnap, CombatLogEntry } from "@/types";

/** 无任何词条 / 法宝的探针快照；速度相同，固定先手 */
function snap(name: string, isPlayer: boolean, skills: CombatantSnap["skills"]): CombatantSnap {
  return {
    name,
    icon: "x",
    isPlayer,
    speed: 10,
    attack: gn(100),
    defense: gn(0),
    maxHp: gn(100_000),
    mods: {},
    skills,
  };
}

/** rng 恒 0.5：技能 rate=1 必中，会心 / 闪避 / 反击 / 连击 / 震慑全部不触发 */
const half = (): RandomService => new RandomService(() => 0.5);

/** 战报行上的伤害是格式化后的字符串；本夹具都是整数，直接取数即可（防白屏用 Number） */
function dmgOf(entry: CombatLogEntry): number | null {
  if (entry.dmg === undefined) return null;
  const n = Number(entry.dmg.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

function battle(effect: "bleed" | "shield" | "drain" | "multi" | "pierce" | undefined) {
  const p = snap("试验者", true, [{ name: "毒牙", mult: 1.2, rate: 1, effect }]);
  const e = snap("木桩", false, []);
  return resolveCombat(p, e, half(), { maxRounds: 2 });
}

describe("战斗技能 · 附加效果的战报与遥测对账（B19）", () => {
  it("玩家侧战报行上的伤害之和等于 dealt —— 多段 / 真伤成立，bleed 的额外伤害不能凭空出现", () => {
    const failures: string[] = [];
    for (const effect of ["multi", "pierce", "bleed"] as const) {
      const result = battle(effect);
      const lineDamage = result.log
        .filter((entry) => entry.side === "p")
        .reduce((sum, entry) => sum + (dmgOf(entry) ?? 0), 0);
      const dealt = toNum(result.stats!.player.dealt);
      if (Math.abs(lineDamage - dealt) > 1e-6) {
        failures.push(
          `effect=${effect}: 战报行伤害合计 ${lineDamage.toFixed(1)} ≠ dealt ${dealt.toFixed(1)}` +
            `（差额 ${(dealt - lineDamage).toFixed(1)} 没有写进任何一行）`,
        );
      }
    }
    expect(failures, `技能附加效果造成的伤害必须出现在战报里：\n${failures.join("\n")}`).toEqual(
      [],
    );
  });

  it("shield / drain 改变护盾或气血时，战报要有一行说得出发生了什么", () => {
    const shield = battle("shield");
    expect(
      toNum(shield.stats!.player.shieldAbsorbed),
      "夹具前提：护盾确实吸收过伤害，否则本条在空转",
    ).toBeGreaterThan(0);
    expect(
      shield.log.some((entry) => entry.t === "shield"),
      "技能给自己加的护盾没有任何一行战报 —— 玩家只看到挨打却不掉血",
    ).toBe(true);

    const drain = battle("drain");
    expect(
      toNum(drain.stats!.player.healed),
      "夹具前提：drain 确实回复过气血，否则本条在空转",
    ).toBeGreaterThan(0);
    expect(
      drain.log.some((entry) => entry.side === "p" && entry.t === "heal"),
      "技能吸取气血没有任何一行战报 —— 玩家只看到气血莫名多了一截",
    ).toBe(true);
  });

  it("敌方技能同样落字：玩家侧的 taken 与敌方战报行对得上", () => {
    const p = snap("试验者", true, []);
    const e = snap("毒物", false, [{ name: "尸毒", mult: 1.4, rate: 1, effect: "bleed" }]);
    const result = resolveCombat(p, e, half(), { maxRounds: 2 });
    const enemyLineDamage = result.log
      .filter((entry) => entry.side === "e")
      .reduce((sum, entry) => sum + (dmgOf(entry) ?? 0), 0);
    expect(
      enemyLineDamage,
      "敌方 bleed 的伤害也要有一行 —— 伤害与战报两侧同源，不只玩家侧",
    ).toBeCloseTo(toNum(result.stats!.enemy.dealt), 6);
    expect(
      result.log.some(
        (entry) => entry.side === "e" && entry.t === "proc" && entry.dmg !== undefined,
      ),
      "敌方 bleed 的 proc 行要带伤害",
    ).toBe(true);
  });

  it("数据前提：真实敌人库里至少有一处 bleed 技能（这条缺陷不是只存在于夹具里）", () => {
    // 只做静态数据前提，不重复 contentDensity 的覆盖面 —— 取一处点名即可。
    const bleed = ENEMIES.filter((e) => e.skills.some((s) => s.effect === "bleed"));
    expect(bleed.length, "技能 bleed 已从敌人库消失 —— 本组可直接降级为纯夹具边界").toBeGreaterThan(
      0,
    );
  });
});
