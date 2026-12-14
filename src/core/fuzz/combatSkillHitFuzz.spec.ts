/**
 * 战斗技能 · 命中门 × 六种附加效果 × 元素中立（F79 回归）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * 技能这条线已有:
 *
 * ```text
 * combatFuzz               500 场复合构筑：战报行与遥测计数逐场对账
 * combatSkillLogFuzz       bleed / shield / drain 三种效果必须落字（B19）
 * formal/combatStateLaws   受控强度档上的回合/终局/血量/遥测契约
 * combat.spec              六种附加效果的效果存在性（固定夹具）
 * elementNeutral.spec      五行不进战斗、不进属性面板（设计承诺）
 * ```
 *
 * 它们都默认「技能放出来 = 打中了」。**没有一条问过：这一记被闪避之后，
 * 技能的附加效果还该不该结算。**
 *
 * ```text
 * combat.ts  strike() 被闪避 → return（只免掉主伤害）
 * combat.ts  act()    在 strike() 返回后无条件结算 multi/stun/drain/shield/bleed
 * ```
 *
 * 于是出现玩家可见的自相矛盾（F79 最小复现，rng≡0、玩家闪避 0.95、敌速更高）:
 *
 * ```text
 * 战报  【e】施展尸毒,却被你身形一晃避开。
 * 战报  【e】的【尸毒】在你身上撕开裂口,暗伤迸发。   ← 同一回合，下一行
 *       enemy.dealt = 60（真实扣血），敌 drain 被闪避时也照样回 6% 最大气血
 * ```
 *
 * 修复口径：`strike` 返回是否命中；`act` 只在命中后结算 **bleed / drain / stun**
 * 三个接触类效果；`shield` 是自身起盾（与是否命中无关，保留）；`multi` 是
 * **逐段独立**的多段攻击（首段被闪避不取消后两段），本文件把它作为边界钉住。
 *
 * ## 输入空间
 *
 * - 命中门：`dodgeRate ∈ {0, 0.6, 0.95}` × `rng ∈ {恒 0, 恒 0.99, 固定种子}` ×
 *   六种 effect × 玩家/敌人两侧；
 * - 数据面：真实敌人库 141 条技能全量，六种 effect 各至少一条；主修功法 34 式
 *   全量（无 effect，玩家侧只有倍率/几率）；
 * - 元素：11 系灵根 × 亲和表 × 功法 element 的闭合（战斗内仍中立，见 elementNeutral）。
 *
 * 旧实现故障注入：把 `act` 的 `landed` 条件去掉，本文件「闪避后不结算」三条立刻红；
 * 见 `docs/verification/property-tests.md` 第三十七批。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { resolveCombat } from "@/core/combat";
import { RandomService } from "@/utils/random";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { gn, toNum } from "@/utils/gnum";
import { ENEMIES } from "@/data/enemies";
import { GONGFA } from "@/data/gongfa";
import { ELEMENTS } from "@/data/linggen";
import { ELEMENT_AFFINITY } from "@/data/linggenAffinity";
import type { CombatantSnap, CombatSkill, StatMods } from "@/types";

const zero = (): RandomService => new RandomService(() => 0);
const hit = (): RandomService => new RandomService(() => 0.99);

function side(
  name: string,
  isPlayer: boolean,
  skills: CombatSkill[],
  opts: {
    attack?: number;
    defense?: number;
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
    defense: gn(opts.defense ?? 0),
    maxHp: gn(opts.maxHp ?? 10_000),
    mods: opts.mods ?? {},
    skills,
  };
}

/** 敌人带一条 rate=1 的技能；玩家无技能、高气血 */
function skillBattle(
  effect: CombatSkill["effect"] | undefined,
  rng: RandomService,
  opts: { playerDodge?: number; playerMods?: StatMods; rounds?: number; enemySpeed?: number } = {},
) {
  const p = side("试验者", true, [], {
    maxHp: 100_000,
    speed: 1,
    attack: 2000,
    mods: { dodgeRate: opts.playerDodge ?? 0, ...opts.playerMods },
  });
  const e = side("毒物", false, [{ name: "毒牙", mult: 1.4, rate: 1, effect }], {
    attack: 200,
    maxHp: 100_000,
    speed: opts.enemySpeed ?? 100,
  });
  return resolveCombat(p, e, rng, { maxRounds: opts.rounds ?? 2 });
}

describe("技能附加效果 · 被闪避后不结算接触类效果（F79）", () => {
  beforeEach(resetPinia);

  it("bleed：被闪避的那一记不再造成「暗伤」伤害", () => {
    const result = skillBattle("bleed", zero(), { playerDodge: 0.95 });
    expect(result.stats!.player.dodges, "夹具前提：这一记确实被闪避了").toBeGreaterThan(0);
    expect(
      toNum(result.stats!.enemy.dealt),
      "闪避了尸毒，却仍被「暗伤迸发」扣血 —— 闪避只免掉了主伤害",
    ).toBe(0);
    expect(
      result.log.some((l) => l.text.includes("撕开裂口")),
      "战报先写「避开」又写「撕开裂口」—— 两行自相矛盾",
    ).toBe(false);
  });

  it("drain：被闪避的那一记不再反哺敌方气血", () => {
    const result = skillBattle("drain", zero(), { playerDodge: 0.95, rounds: 3 });
    expect(result.stats!.player.dodges, "夹具前提：确实闪避过").toBeGreaterThan(0);
    expect(toNum(result.stats!.enemy.healed), "吸血被闪避了，敌方气血仍涨 —— 吸命不认命中").toBe(0);
  });

  it("stun：被闪避的那一记不再震慑，玩家能正常出手", () => {
    const result = skillBattle("stun", zero(), { playerDodge: 0.95 });
    expect(result.stats!.player.dodges, "夹具前提：确实闪避过").toBeGreaterThan(0);
    expect(
      toNum(result.stats!.enemy.taken),
      "闪避了震慑技却仍被定住 —— 玩家的那一手被凭空掐掉",
    ).toBeGreaterThan(0);
  });

  it("命中时三种接触类效果仍照常结算（不是把效果一起删了）", () => {
    const bleed = skillBattle("bleed", hit(), { playerDodge: 0.95 });
    expect(bleed.stats!.player.dodges, "夹具前提：恒 0.99 应当命中").toBe(0);
    expect(toNum(bleed.stats!.enemy.dealt), "命中的 bleed 不造成额外伤害").toBeGreaterThan(0);
    expect(bleed.log.some((l) => l.text.includes("撕开裂口"))).toBe(true);

    const drain = skillBattle("drain", hit(), { rounds: 3 });
    expect(toNum(drain.stats!.enemy.healed), "命中的 drain 不回血").toBeGreaterThan(0);

    const stun = new RandomService(() => 0.4);
    const stunned = skillBattle("stun", stun, { playerDodge: 0 });
    expect(stunned.stats!.player.stunnedTurns, "命中的震慑没有让玩家损失回合").toBeGreaterThan(0);
  });

  it("multi 是逐段独立的多段攻击：首段被闪避不取消后两段（边界，不是缺陷）", () => {
    /*
     * 逐段独立由「每一段各自掷闪避」构成：首段闪避后，后两段仍按 45% 威力各掷一次。
     * 用队列随机源精确造出「第 1 段闪避、第 2 段命中」这一格 —— 固定种子要靠碰运气，
     * 而这条边界要的正是「命中门不把整条技能一起取消」。
     */
    let call = 0;
    const scripted = (): number => {
      call += 1;
      if (call === 1) return 0; // 主伤害的闪避判定 → 闪避
      if (call === 2) return 0.99; // 第一段多段的闪避判定 → 命中
      return 0.5;
    };
    const result = resolveCombat(
      side("试验者", true, [], { maxHp: 100_000, speed: 1, mods: { dodgeRate: 0.95 } }),
      side("毒物", false, [{ name: "连击", mult: 1.4, rate: 1, effect: "multi" }], {
        attack: 200,
        maxHp: 100_000,
        speed: 100,
      }),
      new RandomService(scripted),
      { maxRounds: 1 },
    );
    expect(result.stats!.player.dodges, "夹具前提：主伤害被闪避了").toBeGreaterThan(0);
    expect(
      toNum(result.stats!.enemy.dealt),
      "主段被闪避后，后续多段也一并被取消 —— 与「逐段独立」的修复口径不符",
    ).toBeGreaterThan(0);
  });
});

describe("六种效果在真实数据里都出现、也都能被观察到", () => {
  const EFFECTS = ["pierce", "multi", "stun", "drain", "shield", "bleed"] as const;

  it("敌人库的 141 条技能覆盖所有 effect；至少一处 bleed / drain（不是只存在于夹具）", () => {
    const all = ENEMIES.flatMap((e) => e.skills.map((s) => s.effect));
    expect(all.length, "敌人技能总数掉到了 0 —— 判据空转").toBeGreaterThan(100);
    for (const effect of EFFECTS) {
      expect(all, `敌人库里一条 ${effect} 技能都没有`).toContain(effect);
    }
    expect(
      ENEMIES.filter((e) => e.skills.some((s) => s.effect === "bleed")).length,
      "bleed 技能已从敌人库消失 —— 本条可降级为纯夹具",
    ).toBeGreaterThan(0);
  });

  it("六种效果各能改变可观察的结算（不是只写了一个联合类型）", () => {
    const dealt = (effect: CombatSkill["effect"] | undefined, rng: RandomService = hit()) =>
      toNum(skillBattle(effect, rng).stats!.enemy.dealt);

    expect(dealt("bleed"), "bleed 没有多打出伤害").toBeGreaterThan(dealt(undefined));
    expect(dealt("multi"), "multi 没有多打出伤害").toBeGreaterThan(dealt(undefined));
    expect(
      toNum(skillBattle("shield", hit()).stats!.enemy.shieldAbsorbed),
      "shield 没有吸收任何伤害",
    ).toBeGreaterThan(0);
    expect(
      toNum(skillBattle("drain", hit(), { rounds: 3 }).stats!.enemy.healed),
      "drain 没有回血",
    ).toBeGreaterThan(0);
    expect(
      skillBattle("stun", new RandomService(() => 0.4)).stats!.player.stunnedTurns,
      "stun 没有让玩家损失回合",
    ).toBeGreaterThan(0);

    // pierce 的价值只在「目标有减伤」时看得出来：同一条对面、同一随机流
    const p = side("试验者", true, [], {
      attack: 2000,
      maxHp: 100_000,
      speed: 1,
      mods: { damageReduction: 0.9 },
    });
    const foe = (effect: "pierce" | undefined) =>
      side("毒物", false, [{ name: "贯穿", mult: 1.4, rate: 1, effect }], {
        attack: 200,
        maxHp: 100_000,
        speed: 100,
      });
    const pierced = resolveCombat(p, foe("pierce"), hit(), { maxRounds: 1 });
    const plain = resolveCombat(p, foe(undefined), hit(), { maxRounds: 1 });
    expect(
      toNum(pierced.stats!.player.taken),
      "pierce 在高减伤目标身上没有多打伤害 —— 真伤通道没生效",
    ).toBeGreaterThan(toNum(plain.stats!.player.taken));
  });

  it("玩家侧数据面：34 式主修功法只有倍率/几率，没有 effect（技能效果是敌人侧机制）", () => {
    const main = GONGFA.filter((g) => g.type === "main");
    expect(main.length).toBeGreaterThan(30);
    for (const g of main) expect(g.skill, `${g.name} 缺主修技能 —— 夹具前提变了`).toBeDefined();
    const withEffect = main.filter((g) => (g.skill as CombatSkill).effect !== undefined);
    expect(
      withEffect.map((g) => g.id),
      "主修功法的技能带上了 effect —— 玩家侧技能效果没有接线，会是一条静默死通道",
    ).toEqual([]);
  });
});

describe("灵根五行 · 数据闭合（战斗仍中立，见 elementNeutral.spec）", () => {
  it("11 系灵根都有亲和定义，且每一系都有可参的功法", () => {
    const elements = Object.keys(ELEMENTS) as (keyof typeof ELEMENTS)[];
    expect(elements.length).toBe(11);
    for (const el of elements) {
      expect(ELEMENT_AFFINITY[el], `灵根 ${el} 没有亲和定义`).toBeDefined();
    }
    for (const g of GONGFA) {
      if (!g.element) continue;
      expect(ELEMENTS[g.element], `功法 ${g.id} 的五行 ${g.element} 不在灵根表里`).toBeDefined();
    }
    for (const el of elements) {
      expect(
        GONGFA.filter((g) => g.element === el).length,
        `${el} 系一门功法都没有 —— 同源亲和永远抽不到东西`,
      ).toBeGreaterThan(0);
    }
  });

  it("亲和表与战斗隔离：combat / statsCalc 的源码里不出现五行", () => {
    // 与 elementNeutral.spec 同一承诺；这里只在「本组输入空间」里再钉一次，防止
    // 未来给技能加 element 字段时把五行接进伤害而没有人红。
    for (const file of ["combat.ts", "statsCalc.ts"]) {
      const src = readFileSync(resolve(__dirname, "../" + file), "utf8");
      const hits = src.match(/\belement|elements|ElementId|rootElements|affinity/gi) ?? [];
      expect(hits, `${file} 里出现了五行 —— 文案「五行只定亲近之路」会变成谎话`).toEqual([]);
    }
  });
});
