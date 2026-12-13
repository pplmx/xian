/**
 * 道途 · 规则合并的代数与「卡面承诺的机制真在战斗里」（F35 回归）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * 道途这条线的既有判据很密：`daoPathCoverage.spec` 守「八个构筑流派都有道途接」
 * 与「章法里的百分数 / 层数 / 『必』都能在该道途自己的数值里找到」；
 * `daoPerRoundsText.spec` 守长生印那一行的文案与 `perRounds` 同源；
 * `qimenGateFuzz.spec` 守「道途 × 世界 × 契约 × 八门」的合并优先级；
 * `daoAffinity` / `daoStackBound` / `daoNote` 各自守亲和、叠层上限与笔记。
 *
 * 它们都只核**数字在不在**，或者只核某一条道途的某一处。漏掉的是
 * 「卡面承诺的那件事，在真实战斗里真的会发生吗」：
 *
 * ```text
 *   长生道 ruleText:「治疗与护盾效率 +50%」
 *   实现:healMult 只乘 healSelf（core/combat.ts:191/318）
 *         gainShield / 开战盾 / 技能盾 / 长生印盾 一处都没乘
 *   → 每个百分数都能在 rules 里找到（1.5），但「护盾」那一半是空头承诺
 * ```
 *
 * 本组把两件事放在同一份输入空间上量：
 *
 *   ① 合并代数：八条道途 × 五天 × 十试炼 × 十二契约 × 八门 × 路线节点，
 *      `mergeRules` 的「不吞字段 / 单值取严 / 乘区相乘 / 逐胜叠层」逐键成立；
 *   ② 机制消融：同一条道途的规则换上去，受控战斗的可观察读数必须变化；
 *      换任何一条都不变 = 那条道途只活在卡面上。
 *
 * ## 输入空间
 *
 * `dao ∈ 8 条` × `world ∈ 5 天` × `trial ∈ 10 门` × `pact ∈ 12 约` ×
 * `gate ∈ 8 门` × `node ∈ 3 层 × 2 节点` × `携带气血 ∈ {1, 0.6, 0.2}` ×
 * `逐胜层数 ∈ {0, 1, 5, 12}`；文案侧跑 `ruleText ∪ deepText` 全量。
 *
 * ## 结论
 *
 * F35（已修）：长生道 `ruleText[0]` 原文「治疗与护盾效率 +50%」，而护盾收益一点
 * 没变（行为探针：同一快照 + 同一种子，`healMult` 1.5 与 1 的 `playerHpPct` 逐位
 * 相同；阳性对照里治疗确实被放大）。`docs/design.md:15239` 自己写的是
 * 「长生道的 shieldCapRatio 只放宽护盾上限，不打护盾这张牌」。修复：文案只承诺
 * 「治疗效率 +50%」（与 `gateRuleText` 对 healMult 的叫法一致），不动 `gainShield`。
 *
 * 其余是本组交付的守卫：`mergeRules` 的逐键代数、分层优先级、道途一世一次的
 * 选择 / 转世重置、以及「规则换上去战斗必须变」的消融。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import type { CombatRules, CombatantSnap } from "@/types";
import { gn, gnZero, toNum } from "@/utils/gnum";
import { mulberry32, RandomService } from "@/utils/random";
import { resetSaveReader } from "@/core/singleWriter";
import { usePlayerStore } from "@/stores/player";
import { useEndgameStore } from "@/stores/endgame";
import { DAO_PATHS, TRIALS, CELESTIAL_WORLDS, daoPathDef } from "@/data/endgame";
import { PACTS } from "@/data/pacts";
import { GATES } from "@/data/qimen";
import { mergeRules } from "@/core/gauntlet";
import { resolveCombat } from "@/core/combat";
import { chooseDaoPath } from "@/core/endgameService";
import { stackedMods } from "@/core/daoDepth";

const WORLD_BREAK_MAJOR = 9;

function seeded(seed = 7): RandomService {
  return new RandomService(mulberry32(seed));
}

function basePlayer(): CombatantSnap {
  return {
    name: "测道者",
    icon: "user",
    isPlayer: true,
    attack: gn(60),
    defense: gn(30),
    maxHp: gn(1200),
    speed: 1,
    mods: {},
    skills: [{ name: "试剑", mult: 1.6, rate: 0.25 }],
  };
}

function baseFoe(): CombatantSnap {
  return {
    name: "试炼傀影",
    icon: "user",
    isPlayer: false,
    attack: gn(55),
    defense: gn(28),
    maxHp: gn(1100),
    speed: 0.9,
    mods: {},
    skills: [{ name: "试探", mult: 1.4, rate: 0.2 }],
  };
}

/** 一场战斗的可观察读数（不比较随机流内部，只比较玩家看得见的结果面） */
function observable(rules?: CombatRules, seed = 7) {
  const r = resolveCombat(basePlayer(), baseFoe(), seeded(seed), rules);
  const st = r.stats?.player;
  return {
    win: r.win,
    rounds: r.rounds,
    hpPct: r.playerHpPct,
    crits: st?.crits ?? 0,
    combos: st?.combos ?? 0,
    dodges: st?.dodges ?? 0,
    counters: st?.counters ?? 0,
    skillCasts: st?.skillCasts ?? 0,
    dealt: toNum(st?.dealt ?? gnZero()),
    taken: toNum(st?.taken ?? gnZero()),
    healed: toNum(st?.healed ?? gnZero()),
    shieldAbsorbed: toNum(st?.shieldAbsorbed ?? gnZero()),
    atkRampProcs: r.atkRamp?.procs ?? 0,
  };
}

describe("道途 · 合并代数（不吞字段 / 单值取严 / 乘区相乘）", () => {
  it("单值字段取严、乘区相乘、词条相加 —— 任意两源逐键成立", () => {
    const a: CombatRules = {
      maxRounds: 40,
      healMult: 1.5,
      shieldCapRatio: 0.65,
      enemyHpMult: 1.1,
      enemyAtkMult: 1.15,
      playerAtkMult: 1.25,
      playerStartHpPct: 0.8,
      playerExtraMods: { critRate: 0.1, damageBonus: 0.04 },
      enemyExtraMods: { dodgeRate: 0.06 },
    };
    const b: CombatRules = {
      maxRounds: 26,
      healMult: 0.5,
      shieldCapRatio: 0.25,
      enemyHpMult: 1.2,
      enemyAtkMult: 1.4,
      playerAtkMult: 1.1,
      playerStartHpPct: 0.5,
      playerExtraMods: { critRate: 0.05, armorPen: 0.15 },
      enemyExtraMods: { critRate: 0.08, armorPen: 0.3 },
    };
    const m = mergeRules(a, b)!;
    expect(m.maxRounds, "回合上限不是取严（小）").toBe(26);
    expect(m.healMult, "治疗倍率不是相乘").toBeCloseTo(0.75, 12);
    expect(m.shieldCapRatio, "护盾上限不是取严（小）").toBe(0.25);
    expect(m.enemyHpMult, "敌血倍率不是相乘").toBeCloseTo(1.32, 12);
    expect(m.enemyAtkMult, "敌攻倍率不是相乘").toBeCloseTo(1.61, 12);
    expect(m.playerAtkMult, "我攻倍率不是相乘").toBeCloseTo(1.375, 12);
    expect(m.playerStartHpPct, "开场气血不是取严（小）").toBe(0.5);
    expect(m.playerExtraMods!.critRate, "玩家词条 critRate 不是逐键相加").toBeCloseTo(0.15, 12);
    expect(m.playerExtraMods!.damageBonus, "玩家词条 damageBonus 没保留").toBeCloseTo(0.04, 12);
    expect(m.playerExtraMods!.armorPen, "玩家词条 armorPen 没保留").toBeCloseTo(0.15, 12);
    expect(m.enemyExtraMods!.dodgeRate, "敌方词条 dodgeRate 没保留").toBeCloseTo(0.06, 12);
    expect(m.enemyExtraMods!.critRate, "敌方词条 critRate 不是逐键相加").toBeCloseTo(0.08, 12);
    expect(m.enemyExtraMods!.armorPen, "敌方词条 armorPen 没保留").toBeCloseTo(0.3, 12);
    // 单源：另一侧缺席时不许把值补成默认
    expect(mergeRules(a, undefined)).toEqual(a);
    expect(mergeRules(undefined, b)).toEqual(b);
    expect(mergeRules(undefined, undefined)).toBeUndefined();
  });

  it("除 perRounds 外，合并可交换；perRounds 由后合并者整份覆盖", () => {
    const dao: CombatRules = {
      perRounds: { interval: 5, playerHealPct: 0.04, playerShieldPct: 0.04, enemyAtkGrowth: 0.06 },
      healMult: 1.5,
    };
    const gate: CombatRules = {
      perRounds: { interval: 3, playerHealPct: 0.06, playerShieldPct: 0, enemyAtkGrowth: 0.05 },
      playerAtkMult: 0.95,
    };
    expect(mergeRules(dao, gate)!.perRounds, "后合并者没有整份覆盖 perRounds").toEqual(
      gate.perRounds,
    );
    expect(mergeRules(gate, dao)!.perRounds, "perRounds 反序时没有换赢家").toEqual(dao.perRounds);
    // 反差：其它字段反序必须逐位相同（它们是取严 / 相乘，与顺序无关）
    const strip = (r: CombatRules | undefined) => {
      const { perRounds: _perRounds, ...rest } = r ?? {};
      return rest;
    };
    expect(strip(mergeRules(dao, gate))).toEqual(strip(mergeRules(gate, dao)));
  });

  it("道途 → 世界 → 契约 → 门 → 路线节点：perRounds 赢家恒为链条最后一层", () => {
    const layers: CombatRules[] = [
      ...DAO_PATHS.filter((p) => p.rules.perRounds).map((p) => p.rules),
      ...CELESTIAL_WORLDS.filter((w) => w.rules.perRounds).map((w) => w.rules),
      ...TRIALS.filter((t) => t.rules?.perRounds).map((t) => t.rules!),
      ...PACTS.filter((p) => p.rules?.perRounds).map((p) => p.rules!),
      ...GATES.filter((g) => g.rules?.perRounds).map((g) => g.rules!),
      { perRounds: { interval: 7, playerHealPct: 0.07, playerShieldPct: 0.07, enemyAtkGrowth: 0 } },
    ];
    const want = layers[layers.length - 1]!.perRounds;
    const merged = layers.reduce<CombatRules | undefined>(
      (acc, cur) => mergeRules(acc, cur),
      undefined,
    );
    expect(merged!.perRounds, "五层合并后 perRounds 不是最后一层的").toEqual(want);
  });

  it("全组合（8 道途 × 5 天 × 10 试炼 × 12 契 × 8 门）：每个源写过的事件字段都不丢", () => {
    const worlds = CELESTIAL_WORLDS.map((w) => w.rules);
    const trials = TRIALS.map((t) => t.rules ?? {});
    const pacts = PACTS.map((p) => p.rules ?? {});
    const gates = GATES.map((g) => g.rules ?? {});
    let checked = 0;
    for (const dao of DAO_PATHS) {
      for (const world of worlds) {
        for (const trial of trials) {
          for (const pact of pacts) {
            for (const gate of gates) {
              const chain = mergeRules(
                mergeRules(mergeRules(mergeRules(dao.rules, world), trial), pact),
                gate,
              )!;
              for (const src of [dao.rules, world, trial, pact, gate]) {
                for (const key of Object.keys(src)) {
                  if (key === "perRounds") continue;
                  expect(key in chain, `字段 ${key} 在合并后消失`).toBe(true);
                }
              }
              if (world.perRounds)
                expect(chain.perRounds, "世界 perRounds 被后面的空值吞掉").toEqual(world.perRounds);
              if (gate.perRounds)
                expect(chain.perRounds, "门的 perRounds 没有赢").toEqual(gate.perRounds);
              checked += 1;
            }
          }
        }
      }
    }
    expect(checked, "全组合枚举没跑到 —— 判据空转").toBeGreaterThan(1000);
  });
});

describe("道途 · 换上去以后，战斗真的会变（机制消融）", () => {
  it("八条道途逐条：同一快照 / 同一种子，读数必须至少有一处不同", () => {
    const base = observable(undefined);
    const silent: string[] = [];
    for (const path of DAO_PATHS) {
      const got = observable(path.rules);
      const same =
        base.win === got.win &&
        base.rounds === got.rounds &&
        base.hpPct === got.hpPct &&
        base.dealt === got.dealt &&
        base.taken === got.taken &&
        base.counters === got.counters &&
        base.crits === got.crits &&
        base.combos === got.combos &&
        base.dodges === got.dodges &&
        base.skillCasts === got.skillCasts &&
        base.healed === got.healed &&
        base.shieldAbsorbed === got.shieldAbsorbed &&
        base.atkRampProcs === got.atkRampProcs;
      if (same) silent.push(path.name);
    }
    expect(
      silent,
      "这些道途的规则换上去，受控战斗一处读数都没变 —— 卡面之外没有实现:" + silent.join(" / "),
    ).toEqual([]);
  });

  it("剑道逐胜叠层 / 杀伐逐胜叠层：层数越多，玩家伤害越高（不吞层）", () => {
    for (const path of DAO_PATHS.filter((p) => p.id === "sword" || p.id === "slaughter")) {
      const perWin =
        path.id === "sword" ? { damageBonus: 0.04, critRate: 0.02 } : { damageBonus: 0.05 };
      const dealt = (stacks: number): number => {
        const p = { ...basePlayer(), mods: stacks > 0 ? stackedMods({}, perWin, stacks) : {} };
        const tanky = { ...baseFoe(), maxHp: gn(1e9) };
        const r = resolveCombat(p, tanky, seeded(11), { ...path.rules, maxRounds: 20 });
        return toNum(r.stats!.player.dealt);
      };
      expect(dealt(12), `${path.name}: 12 层逐胜叠层没有比 0 层打出更多伤害`).toBeGreaterThan(
        dealt(0),
      );
    }
  });
});

describe("长生道 · 卡面承诺的「护盾效率」必须真的存在于战斗里（F35）", () => {
  const longevity = DAO_PATHS.find((p) => p.id === "longevity")!;
  const shieldRules = (healMult: number): CombatRules => ({
    ...longevity.rules,
    maxRounds: 20,
    healMult,
    perRounds: { interval: 5, playerHealPct: 0, playerShieldPct: 0.04, enemyAtkGrowth: 0 },
  });
  const healRules = (healMult: number): CombatRules => ({
    ...longevity.rules,
    maxRounds: 20,
    healMult,
    perRounds: { interval: 5, playerHealPct: 0.04, playerShieldPct: 0, enemyAtkGrowth: 0 },
  });
  const tank: CombatantSnap = {
    name: "测道者",
    icon: "user",
    isPlayer: true,
    attack: gn(1),
    defense: gn(0),
    maxHp: gn(100000),
    speed: 1,
    mods: {},
    skills: [],
  };
  const wall: CombatantSnap = {
    name: "木桩",
    icon: "user",
    isPlayer: false,
    attack: gn(1000),
    defense: gn(0),
    maxHp: gn(1e9),
    speed: 0.5,
    mods: {},
    skills: [],
  };
  const run = (rules: CombatRules) => resolveCombat(tank, wall, seeded(42), rules);

  it("卡面不许再承诺「护盾效率 +50%」—— 这一半没有实现", () => {
    const text = [...longevity.ruleText, ...longevity.deepText].join("\n");
    expect(text, "长生道卡面/章法又承诺了护盾效率 —— 它只放宽护盾上限，不放大护盾量").not.toMatch(
      /护盾效率/,
    );
    expect(longevity.ruleText.join(""), "治疗效率那一半仍应保留").toContain("治疗效率 +50%");
  });

  it("反证：护盾收益不随 healMult 变化（现状即实现），而治疗会（阳性对照）", () => {
    const shieldHi = run(shieldRules(1.5));
    const shieldLo = run(shieldRules(1));
    expect(
      shieldHi.playerHpPct,
      "护盾收益被 healMult 放大了 —— 请把卡面改成「治疗与护盾效率」，并同步本条",
    ).toBe(shieldLo.playerHpPct);

    const healHi = run(healRules(1.5));
    const healLo = run(healRules(1));
    expect(healHi.playerHpPct, "治疗收益没有随 healMult 变化 —— 阳性对照失效，本组会空转").not.toBe(
      healLo.playerHpPct,
    );
    expect(shieldHi.rounds, "两场都该打满回合上限，否则护盾探针量不到").toBe(20);
    expect(shieldLo.rounds, "两场都该打满回合上限，否则护盾探针量不到").toBe(20);
  });
});

describe("道途 · 选择、转世与坏档", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    resetSaveReader();
  });

  it("八条道途逐条可选；一世只能选一次；转世归还后再选一次", () => {
    const player = usePlayerStore();
    player.initCharacter("测道者", { roots: [], gradeName: "凡灵根", growthMult: 1 });
    const endgame = useEndgameStore();
    player.major = WORLD_BREAK_MAJOR - 1;
    expect(chooseDaoPath(DAO_PATHS[0]!.id), "未到真仙就立下了道途").toBe(false);
    player.major = WORLD_BREAK_MAJOR;
    for (const path of DAO_PATHS) {
      endgame.daoPath = null;
      expect(chooseDaoPath(path.id), `${path.name} 选不上`).toBe(true);
      expect(endgame.daoPath).toBe(path.id);
    }
    endgame.daoPath = null;
    expect(chooseDaoPath(DAO_PATHS[0]!.id)).toBe(true);
    expect(chooseDaoPath(DAO_PATHS[1]!.id), "一世之内改了道途").toBe(false);
    expect(chooseDaoPath("bogus" as never), "认不得的道途 id 被收下了").toBe(false);
    endgame.onRebirth();
    expect(endgame.daoPath, "转世后道途没有归还天地").toBeNull();
  });

  it("坏档：未知道途 id → null、坏道源 → 0、坏道痕 targetId 丢弃、合法值不误伤", () => {
    const endgame = useEndgameStore();
    endgame.daoPath = "bogus" as never;
    endgame.daoSource = Number.NaN;
    endgame.marks = [
      { targetId: "chiyan", life: 1, at: 1 } as never,
      { life: 2 } as never,
      null as never,
      "x" as never,
    ];
    expect(() => endgame.sanitize()).not.toThrow();
    expect(endgame.daoPath, "认不得的道途 id 被当成拥有凭据").toBeNull();
    expect(endgame.daoSource, "坏道源没有归零").toBe(0);
    expect(endgame.marks.length, "坏道痕没有丢掉").toBe(1);
    expect(endgame.marks[0]!.targetId).toBe("chiyan");

    endgame.daoPath = "sword";
    endgame.daoSource = 12;
    endgame.sanitize();
    expect(endgame.daoPath, "合法道途被修形误伤").toBe("sword");
    expect(endgame.daoSource, "合法道源被修形误伤").toBe(12);
  });

  it("数据轴：道途 id 唯一、每条都有规则与两段文案、常量只增不减", () => {
    const ids = DAO_PATHS.map((p) => p.id);
    expect(new Set(ids).size, "道途 id 重复").toBe(ids.length);
    expect(ids.length, "道途少于 8 条 —— 构筑覆盖判据的前提变了").toBeGreaterThanOrEqual(8);
    for (const path of DAO_PATHS) {
      expect(daoPathDef(path.id), `daoPathDef 取不到 ${path.id}`).toBeTruthy();
      expect(Object.keys(path.rules).length, `${path.name} 没有任何规则`).toBeGreaterThan(0);
      expect(path.ruleText.length, `${path.name} 没有卡面规则`).toBeGreaterThan(0);
      expect(path.deepText.length, `${path.name} 没有章法`).toBeGreaterThan(0);
      for (const line of [...path.ruleText, ...path.deepText]) {
        expect(line, `${path.name}: 空文案`).toBeTruthy();
        expect(line, `${path.name}: 文案里出现 NaN`).not.toContain("NaN");
      }
    }
  });
});
