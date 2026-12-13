/**
 * 形式化验证 · 道途卡面的数字承诺与规则字段一一对应
 *
 * ## 为什么补这一份
 *
 * `daoPathCoverage.spec` 已守「章法里的百分数能在该道途自己的数值里找到」，`daoPathFuzz`
 * 已守「长生道的护盾效率是空头承诺（F35）」。两份判据的接缝还在：
 *
 * ```text
 *   找到了一个同值的数   ≠   这个数对应那个字段
 *   文案写「护盾上限提升至 65%」而 rules 是 shieldCapRatio: 0.65  ✓
 *   文案写「治疗与护盾效率 +50%」而 healMult: 1.5                 ✗ 数值找得到，字段没有
 * ```
 *
 * 道途**一世只能选一次**，卡面数字就是决策依据。这一份把「每一句话 ↔ 每一个字段」
 * 写成显式映射表，并双向核对：文案里的每个百分数都被某个字段认领；每个数值字段都被
 * 某句话披露（唯一例外是长生道的 `perRounds`，它披露在章法里）。
 *
 * ## 判据（12 条新不变量中的 DP-1~DP-2）
 *
 *   DP-1 映射完备：8 条道途 × 全部 `ruleText` 行。每个百分数出现处必须被某条显式
 *        claim 认领；每个 claim 的数值必须真的等于对应字段按语义换算出的数；
 *        `rules` 里每个数值叶子必须被 `ruleText` 或登记过的章法 claim 覆盖。
 *        语义有四种：加成型 `+X%`、倍率型 `+ (m−1)×100%`、反向代价型
 *        （`damageReduction` 为负时文案写「受到伤害 +10%」）、回合上限型
 *        （35 相对 50 写「-30%」）。
 *   DP-2 长生道边界：`healMult` 是**倍率**，只能承诺治疗；`shieldCapRatio` 是**上限**，
 *        文案必须写「提升至 65%」而不是「+65%」或「护盾效率 +50%」。四个行为探针
 *        证明这两个承诺的边界：healMult 放大治疗（阳性）但不放大护盾收益（阴性）；
 *        shieldCapRatio 0.65 的护盾吸收严格高于 0.25 / 默认 0.5。章法里的
 *        `perRounds` 四个数也在这一条里逐一核对。
 *
 * ## 与既有判据的分工
 *
 * 不重跑 `daoPathCoverage` 的「数在不在」与 `daoPathFuzz` 的八道合并代数；这一份只钉
 * **语义对应关系与边界**。产品源码、既有 spec 均未修改。
 */
import { describe, expect, it } from "vite-plus/test";
import type { CombatantSnap, CombatRules, DaoPathId } from "@/types";
import { DAO_PATHS } from "@/data/endgame";
import { MAX_COMBAT_ROUNDS, SHIELD_CAP_RATIO } from "@/data/constants";
import { resolveCombat } from "@/core/combat";
import { mulberry32, RandomService } from "@/utils/random";
import { gn, toNum } from "@/utils/gnum";

/** 一条「文案百分数 ↔ 规则字段」的认领 */
interface Claim {
  /** `rules` 内的叶子路径，如 `playerExtraMods.critRate` */
  leaf: string;
  /** 数值 → 卡面百分数的换算语义 */
  kind: "pct" | "mult" | "inversePct" | "rounds";
  /** 在 `ruleText` 的哪一行 */
  textIndex: number;
  /** 卡面上写出的百分数（带符号；`受到伤害 +10%` 记 +10） */
  percent: number;
}

/**
 * 8 条道途的完整认领表。
 *
 * `Record<DaoPathId, …>` 是编译期完备性判据：`DaoPathId` 多一支而这里少一条，`vue-tsc`
 * 立即报错。三个尚未建机制的数值（剑道四层、杀伐逐胜、借势反击）不在 `rules` 里，
 * 由 `daoPathCoverage` 的 `PATH_CONSTANTS` 管，这里不重复登记。
 */
const CLAIMS = {
  sword: [
    { leaf: "playerExtraMods.critRate", kind: "pct", textIndex: 0, percent: 10 },
    { leaf: "playerExtraMods.critDamage", kind: "pct", textIndex: 0, percent: 30 },
    { leaf: "playerExtraMods.armorPen", kind: "pct", textIndex: 1, percent: 15 },
    { leaf: "playerExtraMods.damageReduction", kind: "inversePct", textIndex: 2, percent: 10 },
  ],
  zhenyue: [
    { leaf: "playerExtraMods.shieldOnStart", kind: "pct", textIndex: 0, percent: 18 },
    { leaf: "playerExtraMods.shieldPower", kind: "pct", textIndex: 0, percent: 14 },
    { leaf: "playerExtraMods.damageBonus", kind: "pct", textIndex: 1, percent: -10 },
  ],
  longevity: [
    { leaf: "healMult", kind: "mult", textIndex: 0, percent: 50 },
    { leaf: "shieldCapRatio", kind: "pct", textIndex: 1, percent: 65 },
    { leaf: "enemyHpMult", kind: "mult", textIndex: 2, percent: 10 },
  ],
  fate: [
    { leaf: "playerExtraMods.critRate", kind: "pct", textIndex: 0, percent: 8 },
    { leaf: "enemyExtraMods.critRate", kind: "pct", textIndex: 0, percent: 8 },
    { leaf: "playerExtraMods.dodgeRate", kind: "pct", textIndex: 1, percent: 6 },
    { leaf: "enemyExtraMods.dodgeRate", kind: "pct", textIndex: 1, percent: 6 },
  ],
  slaughter: [
    { leaf: "playerAtkMult", kind: "mult", textIndex: 0, percent: 25 },
    { leaf: "enemyAtkMult", kind: "mult", textIndex: 1, percent: 15 },
    { leaf: "maxRounds", kind: "rounds", textIndex: 2, percent: -30 },
  ],
  lianzhu: [
    { leaf: "playerExtraMods.comboRate", kind: "pct", textIndex: 0, percent: 15 },
    { leaf: "playerExtraMods.comboDamage", kind: "pct", textIndex: 0, percent: 30 },
    { leaf: "playerExtraMods.speed", kind: "pct", textIndex: 1, percent: 8 },
    { leaf: "enemyHpMult", kind: "mult", textIndex: 2, percent: 5 },
  ],
  jieshi: [
    { leaf: "playerExtraMods.counterRate", kind: "pct", textIndex: 0, percent: 20 },
    { leaf: "playerExtraMods.counterDamage", kind: "pct", textIndex: 0, percent: 50 },
    { leaf: "playerExtraMods.damageReduction", kind: "inversePct", textIndex: 1, percent: -13 },
    { leaf: "enemyHpMult", kind: "mult", textIndex: 2, percent: 18 },
  ],
  xuehe: [
    { leaf: "playerExtraMods.lowHpDamage", kind: "pct", textIndex: 0, percent: 30 },
    { leaf: "playerExtraMods.lifesteal", kind: "pct", textIndex: 1, percent: 5 },
    { leaf: "playerExtraMods.executeDamage", kind: "pct", textIndex: 2, percent: 20 },
    { leaf: "enemyHpMult", kind: "mult", textIndex: 3, percent: 10 },
  ],
} satisfies Record<DaoPathId, readonly Claim[]>;

/** 只披露在章法里的数值叶子 —— 目前只有长生道的 `perRounds`，由 DP-2 逐数核对 */
const DEEP_TEXT_ONLY = {
  longevity: [
    "perRounds.interval",
    "perRounds.playerHealPct",
    "perRounds.playerShieldPct",
    "perRounds.enemyAtkGrowth",
  ],
} satisfies Partial<Record<DaoPathId, readonly string[]>>;

const EPS = 1e-9;

function leafValue(rules: CombatRules, path: string): number {
  let cursor: unknown = rules;
  for (const key of path.split(".")) {
    if (cursor === null || typeof cursor !== "object") return Number.NaN;
    cursor = (cursor as Record<string, unknown>)[key];
  }
  return typeof cursor === "number" ? cursor : Number.NaN;
}

/** 字段值 → 卡面百分数（带符号，见文件头四种语义） */
function expectedPercent(kind: Claim["kind"], value: number): number {
  switch (kind) {
    case "pct":
      return value * 100;
    case "mult":
      return (value - 1) * 100;
    case "inversePct":
      return -value * 100;
    case "rounds":
      return (value / MAX_COMBAT_ROUNDS - 1) * 100;
  }
}

interface PercentOccurrence {
  /** 卡面写法（含符号），用于报错 */
  raw: string;
  /** 解析后的带符号百分数 */
  value: number;
}

/** 一行文案里的全部百分数（半角/全角负号都认） */
function occurrences(line: string): PercentOccurrence[] {
  const out: PercentOccurrence[] = [];
  for (const match of line.matchAll(/([+−-]?)(\d+(?:\.\d+)?)\s*%/g)) {
    const sign = match[1] === "-" || match[1] === "−" ? -1 : 1;
    out.push({ raw: match[0], value: sign * Number(match[2]) });
  }
  return out;
}

/** `rules` 里的全部数值叶子（含嵌套对象；数组/字符串不进） */
function numericLeaves(rules: CombatRules): string[] {
  const out: string[] = [];
  const walk = (node: Record<string, unknown>, prefix: string): void => {
    for (const [key, value] of Object.entries(node)) {
      if (typeof value === "number") out.push(prefix + key);
      else if (value !== null && typeof value === "object" && !Array.isArray(value))
        walk(value as Record<string, unknown>, `${prefix}${key}.`);
    }
  };
  walk(rules as unknown as Record<string, unknown>, "");
  return out.sort();
}

describe("DP-1 · 道途 ruleText 的每个百分数都对应一个规则字段，反之亦然", () => {
  it("每个 claim 的数值 = 对应字段按语义换算；每个百分数出现处都被认领；每个数值叶子都被披露", () => {
    const offenders: string[] = [];
    let claimChecks = 0;
    let occurrenceChecks = 0;
    let leafChecks = 0;

    for (const path of DAO_PATHS) {
      const claims = CLAIMS[path.id];

      // ① 字段 → 文案：每个 claim 都能在自己的那一行找到同一个数
      for (const claim of claims) {
        const value = leafValue(path.rules, claim.leaf);
        claimChecks += 1;
        if (!Number.isFinite(value)) {
          offenders.push(`${path.name}: claim 指向不存在的字段 ${claim.leaf}`);
          continue;
        }
        const expected = expectedPercent(claim.kind, value);
        const line = path.ruleText[claim.textIndex] ?? "";
        const hit = occurrences(line).some((occ) => Math.abs(occ.value - expected) < EPS);
        if (!hit) {
          offenders.push(
            `${path.name}: ${claim.leaf}=${value} 按 ${claim.kind} 应写 ${expected}%，` +
              `第 ${claim.textIndex} 行「${line}」里没有`,
          );
        }
      }

      // ② 文案 → 字段：每个百分数出现处都必须有 claim 认领（不许有野生数字）
      for (const [lineIndex, line] of path.ruleText.entries()) {
        for (const occ of occurrences(line)) {
          occurrenceChecks += 1;
          const claimed = claims.some(
            (claim) =>
              claim.textIndex === lineIndex &&
              Math.abs(expectedPercent(claim.kind, leafValue(path.rules, claim.leaf)) - occ.value) <
                EPS,
          );
          if (!claimed)
            offenders.push(`${path.name}: 第 ${lineIndex} 行出现未认领的「${occ.raw}」`);
        }
      }

      // ③ 字段 → 披露：每个数值叶子要么在 ruleText 的 claim 里，要么登记为章法披露
      const rulesOnly =
        (DEEP_TEXT_ONLY as Partial<Record<DaoPathId, readonly string[]>>)[path.id] ?? [];
      for (const leaf of numericLeaves(path.rules)) {
        leafChecks += 1;
        const claimed = claims.some((claim) => claim.leaf === leaf) || rulesOnly.includes(leaf);
        if (!claimed) offenders.push(`${path.name}: 数值字段 ${leaf} 没有任何文案披露`);
      }
      // 登记表不许指向不存在的叶子（否则就是给漏洞开后门）
      for (const leaf of rulesOnly) {
        if (!numericLeaves(path.rules).includes(leaf))
          offenders.push(`${path.name}: DEEP_TEXT_ONLY 登记了不存在的叶子 ${leaf}`);
      }
    }

    expect(
      offenders.slice(0, 10),
      `道途卡面与规则字段对不上（共 ${offenders.length} 条）: ${offenders.join(" / ")}`,
    ).toEqual([]);
    expect(claimChecks, "claim 太少 —— 判据会空转").toBeGreaterThan(20);
    expect(occurrenceChecks, "一个百分数都没扫到 —— 判据会空转").toBeGreaterThan(20);
    expect(leafChecks, "一个数值叶子都没扫到 —— 判据会空转").toBeGreaterThan(25);
  });
});

const seeded = (seed = 42): RandomService => new RandomService(mulberry32(seed));

/** DP-2 的行为探针计数 —— 每跑一场受控战斗 +1，末尾断言它确实跑过 */
let dp2Probes = 0;

describe("DP-2 · 长生道：治疗/护盾边界（倍率 vs 上限）", () => {
  const longevity = DAO_PATHS.find((p) => p.id === "longevity")!;

  it("文案口径：治疗是倍率（+50%），护盾是上限（提升至 65%），不许再写「护盾效率」", () => {
    const text = [...longevity.ruleText, ...longevity.deepText].join("\n");
    expect(text, "长生道又承诺了不存在的「护盾效率」").not.toContain("护盾效率");
    expect(text, "治疗那一半仍应保留").toContain("治疗效率 +50%");
    expect(longevity.rules.healMult, "healMult 不是 1.5 倍").toBeCloseTo(1.5, 12);
    expect(longevity.rules.shieldCapRatio, "护盾上限不是 0.65").toBeCloseTo(0.65, 12);
    // 倍率语义：+50% 来自 (1.5−1)×100，不是把 1.5 直接印成 150%
    expect(occurrences(longevity.ruleText[0]!).map((o) => o.value)).toContain(50);
    // 绝对语义：65% 就是上限本身，不是 +65%
    expect(longevity.ruleText[1]).toContain("护盾上限提升至 65%");
    expect(CLAIMS.longevity.find((c) => c.leaf === "healMult")!.kind).toBe("mult");
    expect(CLAIMS.longevity.find((c) => c.leaf === "shieldCapRatio")!.kind).toBe("pct");
  });

  it("章法里的 perRounds 四个数逐一对应（中文数词「五」= 5）", () => {
    const perRounds = longevity.rules.perRounds!;
    expect(perRounds, "长生印的周期规则不见了").toMatchObject({
      interval: 5,
      playerHealPct: 0.04,
      playerShieldPct: 0.04,
      enemyAtkGrowth: 0.06,
    });
    const [deep0, deep1] = longevity.deepText;
    expect(deep0, "章法没写每几回合").toContain("每五回合");
    expect(deep0, "章法没写回血比例").toContain("恢复 4% 气血");
    expect(deep0, "章法没写护盾比例").toContain("凝 4% 护盾");
    expect(deep1, "章法没写敌方攻势增幅").toContain("+6%");
    // 与 rules 的数值对齐（不是只对字符串）
    expect(perRounds.interval).toBe(5);
    expect(perRounds.playerHealPct * 100).toBeCloseTo(4, 9);
    expect(perRounds.playerShieldPct * 100).toBeCloseTo(4, 9);
    expect(perRounds.enemyAtkGrowth * 100).toBeCloseTo(6, 9);
  });

  /** 受控木桩战：同一快照 + 同一种子，只换一条规则 */
  const tank = (maxHp: number): CombatantSnap => ({
    name: "测道者",
    icon: "user",
    isPlayer: true,
    attack: gn(1),
    defense: gn(0),
    maxHp: gn(maxHp),
    speed: 1,
    mods: {},
    skills: [],
  });
  const wall = (attack: number, maxHp: number): CombatantSnap => ({
    name: "木桩",
    icon: "user",
    isPlayer: false,
    attack: gn(attack),
    defense: gn(0),
    maxHp: gn(maxHp),
    speed: 0.5,
    mods: {},
    skills: [],
  });
  const run = (maxHp: number, attack: number, rules: CombatRules) =>
    resolveCombat(tank(maxHp), wall(attack, 1e9), seeded(42), rules);

  it("healMult 放大治疗（阳性）但不放大护盾收益（阴性）", () => {
    // 只回血：healMult 1.5 必须比 1 回得多
    const healOnly = (healMult: number): CombatRules => ({
      maxRounds: 20,
      healMult,
      perRounds: { interval: 5, playerHealPct: 0.04, playerShieldPct: 0, enemyAtkGrowth: 0 },
    });
    const healLo = run(100_000, 1_000, healOnly(1));
    const healHi = run(100_000, 1_000, healOnly(1.5));
    dp2Probes += 2;
    expect(healLo.rounds, "探针没打满回合 —— 量不到治疗").toBe(20);
    expect(healHi.rounds, "探针没打满回合 —— 量不到治疗").toBe(20);
    expect(
      toNum(healHi.stats!.player.healed),
      "healMult=1.5 没有放大治疗 —— 卡面的 +50% 是空头",
    ).toBeGreaterThan(toNum(healLo.stats!.player.healed));
    expect(healHi.playerHpPct).toBeGreaterThan(healLo.playerHpPct);

    // 只给盾：healMult 不该影响护盾吸收与战果
    const shieldOnly = (healMult: number): CombatRules => ({
      maxRounds: 20,
      healMult,
      shieldCapRatio: 0.65,
      perRounds: { interval: 1, playerHealPct: 0, playerShieldPct: 0.5, enemyAtkGrowth: 0 },
    });
    const shieldLo = run(100_000, 1_000, shieldOnly(1));
    const shieldHi = run(100_000, 1_000, shieldOnly(1.5));
    dp2Probes += 2;
    expect(
      toNum(shieldHi.stats!.player.shieldAbsorbed),
      "healMult 影响了护盾吸收 —— 卡面就不能只写「治疗效率」",
    ).toBe(toNum(shieldLo.stats!.player.shieldAbsorbed));
    expect(shieldHi.playerHpPct, "healMult 改变了只给盾那一场的战果").toBe(shieldLo.playerHpPct);
  });

  it("shieldCapRatio 是上限：0.65 的护盾吸收严格高于 0.25 与默认 0.5", () => {
    const shieldOnly = (cap: number | undefined): CombatRules => ({
      maxRounds: 20,
      shieldCapRatio: cap,
      perRounds: { interval: 1, playerHealPct: 0, playerShieldPct: 1, enemyAtkGrowth: 0 },
    });
    const low = run(1_000, 1_000, shieldOnly(0.25));
    const high = run(1_000, 1_000, shieldOnly(0.65));
    const plain = run(1_000, 1_000, shieldOnly(SHIELD_CAP_RATIO));
    dp2Probes += 3;
    expect(
      toNum(high.stats!.player.shieldAbsorbed),
      "0.65 的护盾上限没有比 0.25 吸收更多",
    ).toBeGreaterThan(toNum(low.stats!.player.shieldAbsorbed));
    expect(
      toNum(high.stats!.player.shieldAbsorbed),
      "0.65 的护盾上限没有比默认 0.5 吸收更多",
    ).toBeGreaterThan(toNum(plain.stats!.player.shieldAbsorbed));
  });

  it("反空转：八条道途的卡面都有数字，claim 表也非空", () => {
    let routeTextsWithPercent = 0;
    for (const path of DAO_PATHS) {
      if (occurrences(path.ruleText.join("\n")).length > 0) routeTextsWithPercent += 1;
      expect(CLAIMS[path.id].length, `${path.name} 在 claim 表里是空的`).toBeGreaterThan(0);
    }
    expect(routeTextsWithPercent, "没有一条道途的卡面带数字 —— 判据会空转").toBeGreaterThan(6);
    expect(dp2Probes, "DP-2 的受控战斗探针没跑全 —— 边界判据会空转").toBeGreaterThan(6);
  });
});
