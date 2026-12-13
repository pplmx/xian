/**
 * 形式化验证 · 战斗状态（回合上限 / 护盾 / 吸血边界）
 *
 * `resolveCombat` 是个纯函数式的解算器：给定双方快照与随机源，预先算出整场战报。
 * 它的内部状态（hp / shield / atkRamp / defSunder）**只通过战报与遥测暴露**，所以
 * 这里证的不是「代码里那个变量对不对」，而是**每一场结算都必须满足的可观察契约**：
 *
 *   CB1 回合数在 [1, maxRounds] 内（默认 50，规则可覆盖）；maxRounds=1 时恰为 1
 *   CB2 终局分类完整：末条是 win/lose；win ⇒ 玩家气血 > 0；!win ⇒ 末条是 lose
 *   CB3 战报每一行的 php/ehp ∈ [0,1]（战报是玩家反复看的那一屏，越界直接穿帮）
 *   CB4 遥测非负有限、计数为整数；护盾吸收 ≤ 总承伤；真伤承伤 ≤ 总承伤；单次最大承伤 ≤ 总承伤
 *   CB5 护盾硬上限：开场护盾被夹到 maxHp × capRatio；capRatio=0 时吸收恒为 0
 *   CB6 治疗守恒（吸血边界）：healed ≤ dealt × lifesteal × healMult，且 ≤ 初始缺失 + 总承伤
 *
 * 定义域是 4 种玩家强度 × 4 种敌档 × 6 个种子 × 9 组规则 = 864 场；
 * 每场都跑完，且统计被检查的战报行数 —— 防止「一场都没打」的空集假绿。
 */
import { beforeAll, describe, expect, it } from "vite-plus/test";
import type { CombatantSnap, CombatResult, CombatRules } from "@/types";
import { enemyDef } from "@/data/enemies";
import { MAX_COMBAT_ROUNDS } from "@/data/constants";
import { cmp, gn, toNum } from "@/utils/gnum";
import { mulberry32, RandomService } from "@/utils/random";
import { playerSnap } from "@/test/specKit";
import { makeEnemySnap, resolveCombat } from "@/core/combat";

const seeded = (seed: number): RandomService => new RandomService(mulberry32(seed));

const PLAYER_POWERS = [0.5, 1, 2, 10];
const ENEMIES: { label: string; snap: CombatantSnap }[] = [
  { label: "e_wolf@1", snap: makeEnemySnap(enemyDef("e_wolf")!, 1, 1) },
  { label: "e_wolf@5x2", snap: makeEnemySnap(enemyDef("e_wolf")!, 5, 2) },
  { label: "e_hmdemon@10", snap: makeEnemySnap(enemyDef("e_hmdemon")!, 10, 1) },
  { label: "e_hmdemon@20x2", snap: makeEnemySnap(enemyDef("e_hmdemon")!, 20, 2) },
];
const SEEDS = [1, 2, 3, 4, 5, 6];
const RULE_SETS: { label: string; rules?: CombatRules }[] = [
  { label: "default" },
  { label: "maxRounds=1", rules: { maxRounds: 1 } },
  { label: "maxRounds=3", rules: { maxRounds: 3 } },
  { label: "maxRounds=7", rules: { maxRounds: 7 } },
  { label: "maxRounds=15", rules: { maxRounds: 15 } },
  { label: "maxRounds=25", rules: { maxRounds: 25 } },
  { label: "startHp=0.3", rules: { playerStartHpPct: 0.3 } },
  { label: "enemyHpX3", rules: { enemyHpMult: 3 } },
  { label: "healX0.5", rules: { healMult: 0.5 } },
];

interface GridRow {
  label: string;
  rules?: CombatRules;
  result: CombatResult;
}

/** 864 场只解算一次；四条不变量共享同一份结果 */
const GRID: GridRow[] = [];

beforeAll(() => {
  for (const power of PLAYER_POWERS) {
    for (const enemy of ENEMIES) {
      for (const seed of SEEDS) {
        for (const ruleSet of RULE_SETS) {
          GRID.push({
            label: `p${power}/${enemy.label}/s${seed}/${ruleSet.label}`,
            rules: ruleSet.rules,
            result: resolveCombat(playerSnap(power), enemy.snap, seeded(seed), ruleSet.rules),
          });
        }
      }
    }
  }
});

describe("不变量 CB1/CB2:回合上限与终局分类", () => {
  it("CB1 rounds ∈ [1, maxRounds]；maxRounds=1 时恰为 1；默认上限是 50", () => {
    expect(GRID.length).toBe(
      PLAYER_POWERS.length * ENEMIES.length * SEEDS.length * RULE_SETS.length,
    );
    expect(MAX_COMBAT_ROUNDS).toBe(50);
    let checked = 0;
    for (const { label, rules, result } of GRID) {
      const maxRounds = rules?.maxRounds ?? MAX_COMBAT_ROUNDS;
      expect(Number.isInteger(result.rounds), `${label} 回合数不是整数`).toBe(true);
      expect(result.rounds, `${label} 回合数下界`).toBeGreaterThanOrEqual(1);
      expect(result.rounds, `${label} 超过回合上限 ${maxRounds}`).toBeLessThanOrEqual(maxRounds);
      if (rules?.maxRounds === 1) expect(result.rounds, `${label} 上限为 1 时回合数`).toBe(1);
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(800);
  });

  it("CB2 末条是 win/lose；win ⇒ 玩家气血 > 0；!win ⇒ 末条 lose", () => {
    let checked = 0;
    for (const { label, result } of GRID) {
      const last = result.log[result.log.length - 1];
      expect(last, `${label} 战报为空`).toBeDefined();
      expect(["win", "lose"], `${label} 末条不是胜负：${last!.t}`).toContain(last!.t);
      expect(result.playerHpPct, `${label} 气血百分比越界`).toBeGreaterThanOrEqual(0);
      expect(result.playerHpPct, `${label} 气血百分比越界`).toBeLessThanOrEqual(1);
      if (result.win) {
        expect(last!.t, `${label} 胜局末条应为 win`).toBe("win");
        expect(result.playerHpPct, `${label} 胜局玩家气血必须 > 0`).toBeGreaterThan(0);
      } else {
        expect(last!.t, `${label} 负局末条应为 lose`).toBe("lose");
      }
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(800);
  });

  it("CB3 战报每一行的 php / ehp 都在 [0,1]", () => {
    let lines = 0;
    for (const { label, result } of GRID) {
      for (const [index, entry] of result.log.entries()) {
        expect(Number.isFinite(entry.php), `${label} 第 ${index} 行 php 非有限`).toBe(true);
        expect(Number.isFinite(entry.ehp), `${label} 第 ${index} 行 ehp 非有限`).toBe(true);
        expect(entry.php, `${label} 第 ${index} 行 php 为负`).toBeGreaterThanOrEqual(0);
        expect(entry.php, `${label} 第 ${index} 行 php 超过 1`).toBeLessThanOrEqual(1);
        expect(entry.ehp, `${label} 第 ${index} 行 ehp 为负`).toBeGreaterThanOrEqual(0);
        expect(entry.ehp, `${label} 第 ${index} 行 ehp 超过 1`).toBeLessThanOrEqual(1);
        lines += 1;
      }
    }
    expect(lines).toBeGreaterThanOrEqual(5000);
  });
});

describe("不变量 CB4:遥测守恒与上界", () => {
  it("CB4 遥测非负有限；护盾吸收 ≤ 总承伤；真伤承伤 ≤ 总承伤；单次最大 ≤ 总承伤", () => {
    let checked = 0;
    for (const { label, result } of GRID) {
      expect(result.stats, `${label} 缺少战斗遥测`).toBeDefined();
      for (const [side, stats] of [
        ["player", result.stats!.player],
        ["enemy", result.stats!.enemy],
      ] as const) {
        for (const key of [
          "dealt",
          "taken",
          "pierceTaken",
          "biggestHitTaken",
          "healed",
          "shieldAbsorbed",
        ] as const) {
          const combatValue = toNum(stats[key]);
          expect(Number.isFinite(combatValue), `${label}/${side} 的 ${key} 非有限`).toBe(true);
          expect(combatValue, `${label}/${side} 的 ${key} 为负`).toBeGreaterThanOrEqual(0);
        }
        for (const key of [
          "dodges",
          "missedHits",
          "hitsLanded",
          "counters",
          "combos",
          "crits",
          "skillCasts",
          "artifactProcs",
          "stunnedTurns",
        ] as const) {
          expect(Number.isInteger(stats[key]), `${label}/${side} 的 ${key} 不是整数`).toBe(true);
          expect(stats[key], `${label}/${side} 的 ${key} 为负`).toBeGreaterThanOrEqual(0);
        }
        expect(
          cmp(stats.shieldAbsorbed, stats.taken),
          `${label}/${side} 护盾吸收超过总承伤`,
        ).toBeLessThanOrEqual(0);
        expect(
          cmp(stats.pierceTaken, stats.taken),
          `${label}/${side} 真伤承伤超过总承伤`,
        ).toBeLessThanOrEqual(0);
        expect(
          cmp(stats.biggestHitTaken, stats.taken),
          `${label}/${side} 单次最大承伤超过总承伤`,
        ).toBeLessThanOrEqual(0);
        expect(cmp(stats.healed, gn(0)), `${label}/${side} 治疗量为负`).toBeGreaterThanOrEqual(0);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(1600);
  });
});

describe("不变量 CB5:护盾硬上限", () => {
  const shielded: CombatantSnap = {
    ...playerSnap(1),
    mods: { shieldOnStart: 0.5 },
    skills: [],
  };
  const wolf = makeEnemySnap(enemyDef("e_wolf")!, 3, 1);
  const maxHp = toNum(shielded.maxHp);

  it("CB5 任意 capRatio：护盾吸收 ≤ maxHp × capRatio；capRatio=0 时吸收恒 0", () => {
    let checked = 0;
    let maxAbsorbed = 0;
    for (const cap of [0, 0.1, 0.25, 0.5, 1, 2]) {
      for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
        const result = resolveCombat(shielded, wolf, seeded(seed), { shieldCapRatio: cap });
        const absorbed = toNum(result.stats!.player.shieldAbsorbed);
        expect(Number.isFinite(absorbed)).toBe(true);
        expect(absorbed, `capRatio=${cap} 时护盾吸收超过上限 ${maxHp * cap}`).toBeLessThanOrEqual(
          maxHp * cap + 1e-9,
        );
        if (cap === 0) expect(absorbed, "capRatio=0 时护盾仍吸收了伤害").toBe(0);
        maxAbsorbed = Math.max(maxAbsorbed, absorbed);
        checked += 1;
      }
    }
    // 防「护盾根本没生效」的空集假绿：正上限下至少要真的吃进过伤害
    expect(maxAbsorbed, "所有场景都没吃到护盾，CB5 未真正被检验").toBeGreaterThan(0);
    expect(checked).toBeGreaterThanOrEqual(48);
  });
});

describe("不变量 CB6:吸血与治疗守恒", () => {
  const maxHp = 1000;
  const lifestealPlayer: CombatantSnap = {
    name: "吸血桩",
    icon: "user",
    isPlayer: true,
    attack: gn(100),
    defense: gn(10),
    maxHp: gn(maxHp),
    speed: 1,
    mods: { lifesteal: 0.5 },
    skills: [],
  };
  /** 高气血木桩：保证 50 回合内打不完，治疗有足够回合发生 */
  const dummy: CombatantSnap = {
    name: "木桩",
    icon: "user",
    isPlayer: false,
    attack: gn(5),
    defense: gn(5),
    maxHp: gn(5000),
    speed: 0.5,
    mods: {},
    skills: [],
  };

  it("CB6 healed ≤ dealt × lifesteal × healMult，且 ≤ 初始缺失 + 总承伤", () => {
    let checked = 0;
    let maxHealed = 0;
    for (const startPct of [0.25, 0.5, 1]) {
      for (const healMult of [1, 0.5]) {
        for (const seed of [1, 2, 3, 4, 5, 6]) {
          const result = resolveCombat(lifestealPlayer, dummy, seeded(seed), {
            playerStartHpPct: startPct,
            healMult,
          });
          const dealt = toNum(result.stats!.player.dealt);
          const taken = toNum(result.stats!.player.taken);
          const healed = toNum(result.stats!.player.healed);
          const missing = (1 - startPct) * maxHp;
          expect(healed).toBeGreaterThanOrEqual(0);
          expect(
            healed,
            `吸血治疗超过「造成伤害 × 吸血率」：${healed} > ${dealt * 0.5 * healMult}`,
          ).toBeLessThanOrEqual(dealt * 0.5 * healMult * (1 + 1e-9) + 1e-9);
          expect(
            healed,
            `治疗超过「初始缺失 + 总承伤」：${healed} > ${missing + taken}`,
          ).toBeLessThanOrEqual(missing + taken + 1e-9);
          expect(result.playerHpPct).toBeLessThanOrEqual(1);
          maxHealed = Math.max(maxHealed, healed);
          checked += 1;
        }
      }
    }
    expect(maxHealed, "所有场景都没有发生治疗，吸血边界未真正被检验").toBeGreaterThan(0);
    expect(checked).toBeGreaterThanOrEqual(36);
  });

  it("CB6b 无吸血时治疗恒为 0；吸血为 0 是真正的零（不会退化成固定回复）", () => {
    const noLifesteal: CombatantSnap = { ...lifestealPlayer, mods: {} };
    let checked = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const result = resolveCombat(noLifesteal, dummy, seeded(seed), { playerStartHpPct: 0.25 });
      expect(result.stats!.player.healed.m, `无吸血却产生了治疗：seed ${seed}`).toBe(0);
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(6);
  });
});
