/**
 * 形式化验证 · 规则披露（`gateRuleSummary` 的字段覆盖、恒等边界与穷举组合）
 *
 * ## 为什么补这一份
 *
 * `gateRuleSummary` 的契约是「CombatRules 里**每个生效字段**都要摊成一行，与结算同源」。
 * 既有判据 `gateRuleText.spec` 只钉八门的具体数值串与几个秘境；`combatStateLaws` 钉结算；
 * 两者的接缝 —— **接口字段集合与派生行集合是否同构** —— 没有机械判据。新增
 * `enemyExtraMods` / `shieldCapRatio` 时，漏一行不会让任何既有用例变红；玩家看到的是
 * 「这一门只需要打」而结算里敌人词条与护盾上限都已生效（做了的没说）。
 *
 * ## 判据（12 条新不变量中的 GC-1~GC-3）
 *
 *   GC-1 字段覆盖：`CombatRules` 的 10 个字段逐一有派生。编译期键表保证「接口多一个
 *        字段、这里少一行键」立即被 `vue-tsc` 拦住；运行时再对每个字段的最小样本
 *        断言派生串**恰好等于**该字段的那一行。另对 8 门 + 18 秘境的真实规则表逐字段
 *        核对：把该字段单独喂回 `gateRuleSummary` 得到的片段，必须出现在整串里。
 *   GC-2 恒等边界：乘区 =1、词条全零、`shieldCapRatio` = 默认 0.5 时**不产生任何一行**
 *        （宁可空串，也不印「攻势 +0%」这种噪音）；空规则 `{}` 恰好是空串。
 *        三个「显式写默认值仍会印」的字段（`maxRounds=50`、`playerStartHpPct=1`、
 *        `perRounds` 全零）单独登记为边界 B29，不算反例：它们说的是事实，不是空承诺。
 *   GC-3 穷举组合：10 个字段 × {缺失, 恒等, 生效} 的完整笛卡尔积 **3^10 = 59,049** 条规则。
 *        对每条断言：每个生效字段的派生片段都在串里；串里没有 `NaN` / `undefined`；
 *        除 GC-2 登记的三条边界行外，没有任何字段在恒等态下贡献文字；全缺失时为空串。
 *
 * ## 与既有判据的分工
 *
 * `gateRuleText.spec` 守具体门的文案数字；这一份守**字段集合的完备性与边界代数**。
 * 不重写它的八门字符串。产品源码、既有 spec 均未修改。
 */
import { describe, expect, it } from "vite-plus/test";
import type { CombatRules, StatMods } from "@/types";
import { GATES } from "@/data/qimen";
import { SECRET_REALMS } from "@/data/secretRealms";
import { MAX_COMBAT_ROUNDS, SHIELD_CAP_RATIO } from "@/data/constants";
import { gateRuleSummary } from "@/core/gateRuleText";

/** `CombatRules` 的字段键 —— 用 `Required` 把可选字段也纳入，避免漏掉任何一支 */
type FieldKey = keyof Required<CombatRules>;

interface StateSpec {
  /** 只含该字段的最小规则（用来验证「这一行只由这个字段产生」） */
  rules: CombatRules;
  /** 该字段在生效态下的完整派生串；恒等态下为 null（不产生任何一行） */
  segment: string | null;
}

/**
 * 生效样本 —— `satisfies` 的映射类型是编译期完备性判据：
 * `CombatRules` 将来新增第 11 个字段时，这里缺一个键，`vue-tsc` 立刻报错。
 */
const FIELD_CASES = {
  maxRounds: { rules: { maxRounds: 20 }, segment: "回合上限 20" },
  playerAtkMult: { rules: { playerAtkMult: 1.15 }, segment: "攻势 +15%" },
  enemyAtkMult: { rules: { enemyAtkMult: 1.2 }, segment: "敌方攻势 +20%" },
  enemyHpMult: { rules: { enemyHpMult: 1.15 }, segment: "敌方气血 +15%" },
  healMult: { rules: { healMult: 0.65 }, segment: "治疗 -35%" },
  shieldCapRatio: { rules: { shieldCapRatio: 0.7 }, segment: "护盾上限 70%" },
  playerExtraMods: {
    rules: { playerExtraMods: { critRate: 0.1 } },
    segment: "额外 暴击率 +10%",
  },
  enemyExtraMods: {
    rules: { enemyExtraMods: { dodgeRate: 0.12 } },
    segment: "敌方额外 闪避 +12%",
  },
  playerStartHpPct: { rules: { playerStartHpPct: 0.85 }, segment: "以 85% 气血开战" },
  perRounds: {
    rules: {
      perRounds: { interval: 5, playerHealPct: 0.04, playerShieldPct: 0.04, enemyAtkGrowth: 0.06 },
    },
    segment: "每 5 回合 · 回 4% 气血 · 护盾 4% · 敌方攻势 +6%",
  },
} satisfies { [K in FieldKey]: StateSpec };

/** 恒等样本 —— 同样用映射类型钉住字段全集 */
const IDENTITY_STATES = {
  maxRounds: { rules: { maxRounds: MAX_COMBAT_ROUNDS }, segment: `回合上限 ${MAX_COMBAT_ROUNDS}` },
  playerAtkMult: { rules: { playerAtkMult: 1 }, segment: null },
  enemyAtkMult: { rules: { enemyAtkMult: 1 }, segment: null },
  enemyHpMult: { rules: { enemyHpMult: 1 }, segment: null },
  healMult: { rules: { healMult: 1 }, segment: null },
  shieldCapRatio: { rules: { shieldCapRatio: SHIELD_CAP_RATIO }, segment: null },
  playerExtraMods: { rules: { playerExtraMods: { critRate: 0 } }, segment: null },
  enemyExtraMods: { rules: { enemyExtraMods: { dodgeRate: 0 } }, segment: null },
  playerStartHpPct: { rules: { playerStartHpPct: 1 }, segment: "以 100% 气血开战" },
  perRounds: {
    rules: { perRounds: { interval: 5, playerHealPct: 0, playerShieldPct: 0, enemyAtkGrowth: 0 } },
    segment: "每 5 回合",
  },
} satisfies { [K in FieldKey]: StateSpec };

const FIELD_KEYS = Object.keys(FIELD_CASES) as FieldKey[];

/** 合并若干「只含一个字段」的最小规则 —— 字段互不重叠，故浅合并即可 */
function mergeSingles(list: CombatRules[]): CombatRules {
  return Object.assign({}, ...list) as CombatRules;
}

/** 该规则里语义上生效的字段（与结算是否有变化同口径） */
function activeFields(rules: CombatRules): Array<[FieldKey, unknown]> {
  const out: Array<[FieldKey, unknown]> = [];
  const push = (key: FieldKey, active: boolean): void => {
    if (active) out.push([key, (rules as Record<string, unknown>)[key]]);
  };
  push("maxRounds", rules.maxRounds != null);
  push("playerAtkMult", rules.playerAtkMult != null && rules.playerAtkMult !== 1);
  push("enemyAtkMult", rules.enemyAtkMult != null && rules.enemyAtkMult !== 1);
  push("enemyHpMult", rules.enemyHpMult != null && rules.enemyHpMult !== 1);
  push("healMult", rules.healMult != null && rules.healMult !== 1);
  push("shieldCapRatio", rules.shieldCapRatio != null && rules.shieldCapRatio !== SHIELD_CAP_RATIO);
  const modsActive = (mods: StatMods | undefined): boolean =>
    mods != null && Object.values(mods).some((v) => typeof v === "number" && v !== 0);
  push("playerExtraMods", modsActive(rules.playerExtraMods));
  push("enemyExtraMods", modsActive(rules.enemyExtraMods));
  push("playerStartHpPct", rules.playerStartHpPct != null);
  push("perRounds", rules.perRounds != null);
  return out;
}

describe("GC-1 · CombatRules 每个生效字段必有派生", () => {
  it("10 个字段逐一有且仅有自己那一行（编译期键表 + 运行时隔离样本）", () => {
    let checked = 0;
    for (const key of FIELD_KEYS) {
      const { rules, segment } = FIELD_CASES[key];
      const summary = gateRuleSummary(rules);
      expect(summary, `${key} 的生效样本没有派生出行`).toBe(segment);
      checked += 1;
    }
    // 防空转：映射类型若退化成 never/any，这里至少还能数出 10 个字段
    expect(checked).toBe(FIELD_KEYS.length);
    expect(checked, "CombatRules 的字段数不应少于 10 个").toBeGreaterThan(9);
  });

  it("派生对取值敏感：正值 / 负值 / 零值各给各的说法", () => {
    const cases: ReadonlyArray<[CombatRules, string]> = [
      [{ playerAtkMult: 0.9 }, "攻势 -10%"],
      [{ enemyAtkMult: 0.8 }, "敌方攻势 -20%"],
      [{ healMult: 1.5 }, "治疗 +50%"],
      [{ shieldCapRatio: 0 }, "不得使用护盾"],
      [
        { perRounds: { interval: 3, playerHealPct: 0.06, playerShieldPct: 0, enemyAtkGrowth: 0 } },
        "每 3 回合 · 回 6% 气血",
      ],
      [
        {
          perRounds: { interval: 4, playerHealPct: 0, playerShieldPct: 0, enemyAtkGrowth: 0.1 },
        },
        "每 4 回合 · 敌方攻势 +10%",
      ],
    ];
    for (const [rules, expected] of cases) {
      expect(gateRuleSummary(rules), JSON.stringify(rules)).toBe(expected);
    }
    // 零词条 / 零分量不该被印成「回 0% 气血」「敌方攻势 +0%」
    expect(
      gateRuleSummary({
        perRounds: { interval: 3, playerHealPct: 0.06, playerShieldPct: 0, enemyAtkGrowth: 0 },
      }),
    ).not.toContain("护盾");
    expect(
      gateRuleSummary({
        perRounds: { interval: 3, playerHealPct: 0.06, playerShieldPct: 0, enemyAtkGrowth: 0 },
      }),
    ).not.toContain("敌方攻势");
  });

  it("8 门 + 18 秘境的真实规则表：每个生效字段的隔离片段都出现在整串里", () => {
    const sources: Array<{ name: string; rules: CombatRules }> = [
      ...GATES.map((g) => ({ name: `八门/${g.id}`, rules: g.rules })),
      ...SECRET_REALMS.map((r) => ({ name: `秘境/${r.id}`, rules: r.rules })),
    ];
    let fieldsChecked = 0;
    let sourcesWithRules = 0;
    for (const { name, rules } of sources) {
      const summary = gateRuleSummary(rules);
      const active = activeFields(rules);
      if (active.length === 0) continue;
      sourcesWithRules += 1;
      expect(summary, `${name}: 有生效字段却整串为空`).not.toBe("");
      for (const [key, value] of active) {
        const fragment = gateRuleSummary({ [key]: value } as CombatRules);
        expect(fragment, `${name}: ${key} 的隔离片段为空`).not.toBe("");
        expect(summary, `${name}: 整串里找不到 ${key} 的派生「${fragment}」`).toContain(fragment);
        // 数据域：perRounds 出现时至少一项真的在动（全零只印周期，属边界 B29）
        if (key === "perRounds") {
          const p = value as NonNullable<CombatRules["perRounds"]>;
          expect(
            Math.max(p.playerHealPct, p.playerShieldPct, p.enemyAtkGrowth),
            `${name}: perRounds 全零 —— 只印周期不印任何变化`,
          ).toBeGreaterThan(0);
        }
        fieldsChecked += 1;
      }
    }
    expect(sourcesWithRules, "26 份规则表一份生效字段都没有 —— 判据会空转").toBeGreaterThan(20);
    expect(fieldsChecked, "真实规则表的字段覆盖数太少 —— 判据会空转").toBeGreaterThan(50);
  });
});

describe("GC-2 · 恒等值与空规则的边界", () => {
  it("空规则 / 恒等规则不产生任何一行", () => {
    expect(gateRuleSummary({})).toBe("");
    let checked = 0;
    for (const key of FIELD_KEYS) {
      const { rules, segment } = IDENTITY_STATES[key];
      const summary = gateRuleSummary(rules);
      if (segment === null) {
        expect(summary, `${key} 处于恒等态却印了「${summary}」`).toBe("");
      } else {
        // 三条「显式写默认值仍会印」的边界（B29）：说的是事实，不是空承诺
        expect(summary, `${key} 的默认值行与登记不一致`).toBe(segment);
      }
      checked += 1;
    }
    // 空词条 / 全零词条都是恒等元，不会凑出「额外 」的空行
    const silent: CombatRules = {
      playerAtkMult: 1,
      enemyAtkMult: 1,
      enemyHpMult: 1,
      healMult: 1,
      shieldCapRatio: SHIELD_CAP_RATIO,
      playerExtraMods: { critRate: 0, speed: 0 },
      enemyExtraMods: { dodgeRate: 0 },
    };
    expect(gateRuleSummary(silent), "全恒等规则应得空串").toBe("");
    checked += 1;
    expect(checked, "恒等边界检查数不足").toBeGreaterThan(10);
  });

  it("边界 B29：显式写成的默认值仍会被印出来（登记，不是反例）", () => {
    expect(gateRuleSummary({ maxRounds: MAX_COMBAT_ROUNDS })).toBe(`回合上限 ${MAX_COMBAT_ROUNDS}`);
    expect(gateRuleSummary({ playerStartHpPct: 1 })).toBe("以 100% 气血开战");
    expect(
      gateRuleSummary({
        perRounds: { interval: 5, playerHealPct: 0, playerShieldPct: 0, enemyAtkGrowth: 0 },
      }),
    ).toBe("每 5 回合");
  });
});

describe("GC-3 · 10 个字段 × 3 态 = 59,049 条规则的穷举", () => {
  it("每个生效字段都在串里；恒等态不贡献文字；无 NaN/undefined", () => {
    const states = ["absent", "identity", "active"] as const;
    const total = states.length ** FIELD_KEYS.length;
    const offenders: string[] = [];
    let checked = 0;

    for (let code = 0; code < total; code += 1) {
      let rest = code;
      const singles: CombatRules[] = [];
      const expectedSegments: string[] = [];
      let activeCount = 0;

      for (const key of FIELD_KEYS) {
        const state = states[rest % states.length]!;
        rest = Math.floor(rest / states.length);
        if (state === "absent") continue;
        const spec = state === "identity" ? IDENTITY_STATES[key] : FIELD_CASES[key];
        singles.push(spec.rules);
        if (spec.segment !== null) expectedSegments.push(spec.segment);
        if (state === "active") activeCount += 1;
      }

      const rules = mergeSingles(singles);
      const summary = gateRuleSummary(rules);
      if (/NaN|undefined/.test(summary))
        offenders.push(`code=${code}: 含 NaN/undefined「${summary}」`);
      if (activeCount === 0 && expectedSegments.length === 0 && summary !== "")
        offenders.push(`code=${code}: 无任何字段却印出「${summary}」`);
      for (const segment of expectedSegments) {
        if (!summary.includes(segment))
          offenders.push(`code=${code}: 缺「${segment}」，实得「${summary}」`);
      }
      if (summary !== "" && expectedSegments.length === 0)
        offenders.push(`code=${code}: 不应有文字，实得「${summary}」`);
      checked += 1;
    }

    expect(offenders.slice(0, 10), `穷举发现 ${offenders.length} 条违例`).toEqual([]);
    expect(checked, "笛卡尔积没有跑满").toBe(total);
    expect(checked, "穷举规模低于登记下限").toBeGreaterThan(50_000);
  });
});
