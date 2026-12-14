/**
 * 形式化验证 · 技能命中门 × 附加效果（F79，SH 组）
 *
 * ## 为什么单开一组（与既有判据的分工）
 *
 * F79 的定向回归在 `src/core/fuzz/combatSkillHitFuzz.spec.ts`：它给每个效果一条
 * 最小复现，证明「修前红、修后绿」。那不是定义域的证据 —— 它没有回答：
 *
 * ```text
 * 命中门本身的值域      dodgeRate / accuracy / 掷值 → 命中，是否恰为
 *                      min(0.95, max(0, dodgeRate - accuracy)) 这条闭式？
 * 六个效果 × 命中/闪避   哪些结算该跟着命中门走，哪些不该？
 * multi                 被闪避的**某一段**会不会取消其余段？逐段是否各掷一次？
 * ```
 *
 * 本组把这三点摊成显式有限域逐格断言，并用**语义随机源**（按概率值识别掷骰点，
 * 而不是按调用序号）造出「主段闪避、后段命中」这类精确组合；调用序号的写法
 * 会把实现里的抽取顺序固化成判据，抽取顺序一变就红，而契约没变。
 *
 * ## 不变量（SH-1~SH-4）
 *
 * ```text
 * SH-1  命中门闭式：闪避率 = min(0.95, max(0, dodgeRate - accuracy))；
 *       一次普通攻击的 dodges / missedHits 恰为 [掷值 < 闪避率]。
 *       来源 core/combat.ts:354-377。定义域 4 dodgeRate × 3 accuracy × 5 掷值 = 60 格。
 * SH-2  接触类附加效果（bleed / drain / stun）只在**命中**时结算：
 *       闪避 ⇒ 不扣暗伤、不吸血、不定身，且战报里不出现结算行；
 *       命中 ⇒ 仍照常结算（与无效果基线逐项比较）。
 *       来源 core/combat.ts:634-673。定义域 3 效果 × 2 命中态 = 6 格。
 * SH-3  shield 是自身起盾，**不看命中**：主段闪避与命中两种情况下都起盾、都吸收伤害。
 *       来源 core/combat.ts:655-657。定义域 2 格。
 * SH-4  multi 逐段独立：每一段各掷一次闪避；主段被闪避不取消后两段，
 *       后段被闪避也不撤销主段。伤害恰在「至少一段命中」时为正。
 *       来源 core/combat.ts:650-653。定义域 2^3 条三段命中向量 × 3 段 = 24 格。
 * ```
 *
 * 状态：SH-1~SH-4 全部已证，未发现新反例。
 * 运行：`bun run test -- src/core/formal/skillHitLaws.spec.ts`。
 */
import { describe, expect, it } from "vite-plus/test";
import { resolveCombat } from "@/core/combat";
import { RandomService } from "@/utils/random";
import { gn, toNum } from "@/utils/gnum";
import type { CombatantSnap, CombatResult, CombatSkill, StatMods } from "@/types";

/** 闪避封顶 —— 与 core/combat.ts:354-377 的 `Math.min(0.95, …)` 同一个数（判据核它） */
const DODGE_CAP = 0.95;

function side(
  name: string,
  isPlayer: boolean,
  skills: CombatSkill[],
  opts: {
    attack?: number;
    maxHp?: number;
    speed?: number;
    mods?: StatMods;
  } = {},
): CombatantSnap {
  return {
    name,
    icon: "x",
    isPlayer,
    speed: opts.speed ?? 10,
    attack: gn(opts.attack ?? 100),
    defense: gn(0),
    maxHp: gn(opts.maxHp ?? 100_000),
    mods: opts.mods ?? {},
    skills,
  };
}

/**
 * 语义随机源：按**概率值**认掷骰点，而不是按调用序号。
 *
 * 本组只关心三种抽取：
 *   · 技能触发 `chance(rate)`      —— rate=1，恒真；
 *   · 闪避 `chance(dodgeRate)`     —— 依次取 `rolls` 队列（每段一次）；
 *   · stun 附加效果 `chance(0.5)`  —— 取 `stunRoll`；
 *   · 其余（暴击 0.05 / 连击 0 / 反击 0 / 震慑 0）一律假，伤害浮动取 0。
 * 这样「第几段闪避」由向量决定，不依赖实现里 `rng` 的抽取位置。
 */
class HitScript extends RandomService {
  private readonly rolls: boolean[];
  private readonly stunRoll: boolean;
  dodgeDraws = 0;

  constructor(rolls: boolean[], stunRoll = true) {
    super(() => 0.5);
    this.rolls = [...rolls];
    this.stunRoll = stunRoll;
  }

  override chance(p: number): boolean {
    if (p >= 1) return true;
    if (p <= 0) return false;
    if (Math.abs(p - DODGE_CAP) < 1e-12) {
      this.dodgeDraws += 1;
      return this.rolls.shift() ?? false;
    }
    if (Math.abs(p - 0.5) < 1e-12) return this.stunRoll;
    return false;
  }

  override float(_min: number, _max: number): number {
    return 0;
  }

  override next(): number {
    return 0.5;
  }
}

/** 敌人先手（speed 100 > 1）的一条技能；玩家无技能、气血厚到不会被一回合打死 */
function battle(
  effect: CombatSkill["effect"] | undefined,
  rng: RandomService,
  opts: { playerDodge?: number; enemyAccuracy?: number; maxRounds?: number } = {},
): CombatResult {
  return resolveCombat(
    side("试验者", true, [], {
      attack: 2000,
      maxHp: 100_000,
      speed: 1,
      mods: { dodgeRate: opts.playerDodge ?? DODGE_CAP },
    }),
    side("毒物", false, [{ name: "毒技", mult: 1.4, rate: 1, effect }], {
      attack: 200,
      maxHp: 100_000,
      speed: 100,
      mods: { accuracy: opts.enemyAccuracy ?? 0 },
    }),
    rng,
    { maxRounds: opts.maxRounds ?? 1 },
  );
}

function dodged(result: CombatResult): number {
  return result.stats!.player.dodges;
}

describe("不变量 SH-1:命中门 = min(封顶, max(0, dodgeRate - accuracy))", () => {
  it("4 档闪避 × 3 档命中 × 5 个掷值：dodges / missedHits 恰等于掷值 < 闪避率", () => {
    const rates = [0, 0.3, DODGE_CAP, 1];
    const accuracies = [0, 0.2, DODGE_CAP];
    const rolls = [0, 0.29, 0.94, 0.96, 0.99];
    let checked = 0;

    for (const rate of rates) {
      for (const accuracy of accuracies) {
        const dodge = Math.min(DODGE_CAP, Math.max(0, rate - accuracy));
        for (const roll of rolls) {
          const result = battle(undefined, new RandomService(() => roll), {
            playerDodge: rate,
            enemyAccuracy: accuracy,
          });
          const want = roll < dodge ? 1 : 0;
          expect(
            dodged(result),
            `dodgeRate=${rate} accuracy=${accuracy} roll=${roll}：闪避率应为 ${dodge}`,
          ).toBe(want);
          expect(result.stats!.enemy.missedHits, "出手落空数应与闪避数一一对应").toBe(want);
          checked += 1;
        }
      }
    }
    expect(checked, "定义域下限：4 × 3 × 5").toBeGreaterThanOrEqual(60);
  });

  it("封顶与命中抵扣的边界：dodgeRate=1 不会满闪；accuracy 按百分点相减且不为负", () => {
    // rate=1 − accuracy=0 → 0.95：0.94 闪、0.96 不闪（若没有封顶，0.96 也该闪）
    const cappedHit = battle(undefined, new RandomService(() => 0.94), {
      playerDodge: 1,
      enemyAccuracy: 0,
    });
    expect(cappedHit.stats!.player.dodges, "封顶 0.95，掷 0.94 该闪").toBe(1);
    const cappedMiss = battle(undefined, new RandomService(() => 0.96), {
      playerDodge: 1,
      enemyAccuracy: 0,
    });
    expect(cappedMiss.stats!.player.dodges, "封顶 0.95，掷 0.96 不该闪").toBe(0);
    const offset = battle(undefined, new RandomService(() => 0.4), {
      playerDodge: 0.95,
      enemyAccuracy: 0.5,
    });
    expect(offset.stats!.player.dodges, "0.95 − 0.5 = 0.45，掷 0.4 该闪").toBe(1);
    const nonNeg = battle(undefined, new RandomService(() => 0.01), {
      playerDodge: 0.2,
      enemyAccuracy: 0.5,
    });
    expect(nonNeg.stats!.player.dodges, "0.2 − 0.5 夹到 0，掷 0.01 也不该闪").toBe(0);
  });
});

describe("不变量 SH-2:接触类效果只在命中时结算", () => {
  it("bleed / drain / stun × 命中/闪避：闪避不结算，命中仍结算", () => {
    const cases = ["bleed", "drain", "stun"] as const;
    let checked = 0;

    for (const effect of cases) {
      /*
       * drain 的「回血」只有在缺气血时才看得见：第 1 回合敌人满血开打，
       * 第 2 回合玩家已先打过它一记。故 drain 跑两回合、两回合都注入命中态；
       * 其余效果一回合足够。
       */
      const rounds = effect === "drain" ? 2 : 1;
      const landedRolls = effect === "drain" ? [false, false] : [false];
      const missedRolls = effect === "drain" ? [true, true] : [true];
      // 基线：同一条随机流、同一条技能但无附加效果 —— 用来把「主伤害」扣干净
      const plainLanded = battle(undefined, new HitScript(landedRolls), { maxRounds: rounds });
      const plainDodged = battle(undefined, new HitScript(missedRolls), { maxRounds: rounds });

      const landed = battle(effect, new HitScript(landedRolls), { maxRounds: rounds });
      const missed = battle(effect, new HitScript(missedRolls), { maxRounds: rounds });
      expect(dodged(landed), `${effect}：夹具前提是主段命中`).toBe(0);
      expect(dodged(missed), `${effect}：夹具前提是主段被闪避`).toBeGreaterThan(0);

      if (effect === "bleed") {
        expect(toNum(missed.stats!.enemy.dealt), "被闪避的 bleed 仍扣了暗伤").toBe(0);
        expect(
          missed.log.some((l) => l.text.includes("撕开裂口")),
          "被闪避的 bleed 仍在战报里撕开裂口",
        ).toBe(false);
        expect(toNum(landed.stats!.enemy.dealt), "命中的 bleed 没有额外暗伤").toBeGreaterThan(
          toNum(plainLanded.stats!.enemy.dealt),
        );
        expect(
          landed.log.some((l) => l.text.includes("撕开裂口")),
          "命中的 bleed 没有落字",
        ).toBe(true);
      }

      if (effect === "drain") {
        expect(toNum(missed.stats!.enemy.healed), "被闪避的 drain 仍回了血").toBe(0);
        expect(
          missed.log.some((l) => l.text.includes("反哺自身")),
          "被闪避的 drain 仍在战报里回血",
        ).toBe(false);
        expect(toNum(landed.stats!.enemy.healed), "命中的 drain 没有回血").toBeGreaterThan(
          toNum(plainLanded.stats!.enemy.healed),
        );
        expect(
          landed.log.some((l) => l.text.includes("反哺自身")),
          "命中的 drain 没有落字",
        ).toBe(true);
      }

      if (effect === "stun") {
        expect(missed.stats!.player.stunnedTurns, "被闪避的 stun 仍定身").toBe(0);
        expect(
          toNum(missed.stats!.enemy.taken),
          "玩家被闪避的 stun 定住，没能出手",
        ).toBeGreaterThan(0);
        expect(landed.stats!.player.stunnedTurns, "命中的 stun 没有定身").toBe(1);
        expect(toNum(landed.stats!.enemy.taken), "被定身的玩家仍打出了伤害").toBe(0);
        expect(
          landed.stats!.player.stunnedTurns,
          "命中的 stun 与未命中的对照（基线）读数相同",
        ).toBeGreaterThan(plainLanded.stats!.player.stunnedTurns);
      }

      // 闪避态与「无附加效果」在同一掷序下必须逐项相同：命中门之外没有第二条路
      expect(toNum(missed.stats!.enemy.dealt), `${effect}：闪避态多打出了伤害`).toBe(
        toNum(plainDodged.stats!.enemy.dealt),
      );
      checked += 2;
    }
    expect(checked, "定义域下限：3 效果 × 2 命中态").toBeGreaterThanOrEqual(6);
  });

  it("stun 的 0.5 二掷仍生效：命中但掷不中时不结算", () => {
    // 命中主段，但 `chance(0.5)` 判假 —— 定身是「命中之后二掷」，不是必中
    const noStun = battle("stun", new HitScript([false], false));
    expect(dodged(noStun), "夹具前提：主段命中").toBe(0);
    expect(noStun.stats!.player.stunnedTurns, "二掷判假仍定身").toBe(0);
    expect(toNum(noStun.stats!.enemy.taken), "未被定身却没有出手").toBeGreaterThan(0);
  });
});

describe("不变量 SH-3:shield 是自身起盾，不看命中", () => {
  it("主段闪避与命中两种情况下都起盾、都吸收伤害", () => {
    let checked = 0;
    for (const dodgeInput of [true, false]) {
      const result = battle("shield", new HitScript([dodgeInput]));
      expect(dodged(result), "夹具前提与注入向量一致").toBe(dodgeInput ? 1 : 0);
      expect(
        toNum(result.stats!.enemy.shieldAbsorbed),
        `dodge=${dodgeInput}：自身护盾没有吸收任何伤害`,
      ).toBeGreaterThan(0);
      expect(
        result.log.some((l) => l.text.includes("护体凝起")),
        `dodge=${dodgeInput}：起盾没有落字`,
      ).toBe(true);
      checked += 1;
    }
    expect(checked, "定义域下限：2 种命中态").toBeGreaterThanOrEqual(2);
  });
});

describe("不变量 SH-4:multi 逐段独立掷闪避", () => {
  it("2^3 条三段向量：dodges 等于真值个数，技能命中行等于假值个数，伤害与「至少一段命中」同真", () => {
    // 穷举三位命中向量（true = 该段被闪避）：主段闪避不取消后续段，后段闪避也不撤销主段
    const patterns: boolean[][] = Array.from({ length: 8 }, (_, mask) => [
      (mask & 1) !== 0,
      (mask & 2) !== 0,
      (mask & 4) !== 0,
    ]);
    let checked = 0;

    for (const pattern of patterns) {
      const rng = new HitScript(pattern);
      const result = battle("multi", rng);
      const wantDodges = pattern.filter(Boolean).length;
      const wantHits = pattern.length - wantDodges;
      const skillHitLines = result.log.filter(
        (l) => l.text.includes("施展") && l.text.includes("击中"),
      ).length;

      expect(dodged(result), `向量 ${pattern.join(",")} 的闪避段数`).toBe(wantDodges);
      expect(rng.dodgeDraws, "三段各掷一次闪避（主段 + 两段追打）").toBe(3);
      expect(skillHitLines, `向量 ${pattern.join(",")} 的技能命中行数`).toBe(wantHits);
      expect(
        toNum(result.stats!.enemy.dealt) > 0,
        `向量 ${pattern.join(",")}：伤害应与「至少一段命中」同真`,
      ).toBe(wantHits > 0);
      checked += 3;
    }
    expect(checked, "定义域下限：2^3 向量 × 3 段").toBeGreaterThanOrEqual(24);
  });
});
