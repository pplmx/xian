/**
 * 行军一指(gateRuleSummary)—— 八门 CombatRules 摊成一行,与结算同源
 *
 * 每个门都带一份真实生效的 CombatRules,但选门/图鉴界面一度只给定性 desc。此处
 * 锁:① 具体门的数值串正确;② 任何生效字段都要有一行(漏一个字段就是又在藏数值)。
 */
import { describe, it, expect } from "vite-plus/test";
import { GATES } from "@/data/qimen";
import { SECRET_REALMS } from "@/data/secretRealms";
import { gateRuleSummary } from "./gateRuleText";

describe("行军一指 · 八门数值摊开", () => {
  /** 一行一门:八门的结算派生串 —— 每一串都必须与那一门自己的 CombatRules 对齐 */
  const SUMMARIES: ReadonlyArray<[gate: string, text: string]> = [
    ["xiu", "每 3 回合 · 回 6% 气血 · 敌方攻势 +5%"],
    ["sheng", "攻势 -5% · 治疗 +40%"],
    ["shang", "攻势 +15% · 以 85% 气血开战"],
    ["du", "攻势 -10% · 敌方攻势 -10%"],
    ["jing9", "敌方气血 +8% · 额外 暴击率 +8%"],
    ["si", "攻势 +25% · 敌方攻势 +20% · 敌方气血 +15% · 回合上限 20"],
    ["jing7", "攻势 +20% · 回合上限 15"],
    ["kai", "敌方攻势 -5% · 治疗 +25%"],
  ];

  it("按门对齐结算派生串(休/生/伤/杜/景/死/惊/开)", () => {
    for (const [gate, text] of SUMMARIES) {
      const rules = GATES.find((g) => g.id === gate)!.rules;
      expect(gateRuleSummary(rules), `门 ${gate} 的派生串`).toBe(text);
    }
  });

  it("每个生效字段都要落到文案,不许漏藏数值", () => {
    for (const g of GATES) {
      const summary = gateRuleSummary(g.rules);
      expect(summary.length).toBeGreaterThan(0);
      // 逐个生效字段都在摘要里出现对应数值片段
      if (g.rules.playerAtkMult != null && g.rules.playerAtkMult !== 1)
        expect(summary).toContain("攻势");
      if (g.rules.enemyAtkMult != null && g.rules.enemyAtkMult !== 1)
        expect(summary).toContain("敌方攻势");
      if (g.rules.enemyHpMult != null && g.rules.enemyHpMult !== 1)
        expect(summary).toContain("敌方气血");
      if (g.rules.healMult != null && g.rules.healMult !== 1) expect(summary).toContain("治疗");
      if (g.rules.playerStartHpPct != null) expect(summary).toContain("气血开战");
      if (g.rules.maxRounds != null) expect(summary).toContain("回合上限");
    }
  });

  it("秘境本境之则也摊开敌方词条与护盾上限", () => {
    const wanyao = SECRET_REALMS.find((r) => r.id === "sr_wanyao")!;
    const wanyaoText = gateRuleSummary(wanyao.rules);
    expect(wanyaoText, "万妖谷不能整行为空").not.toBe("");
    expect(wanyaoText).toContain("敌方额外");
    expect(wanyaoText).toContain("连击");
    const wuxiang = SECRET_REALMS.find((r) => r.id === "sr_wuxiang")!;
    expect(gateRuleSummary(wuxiang.rules)).toContain("不得使用护盾");
    const chiyan = SECRET_REALMS.find((r) => r.id === "sr_chiyan")!;
    expect(gateRuleSummary(chiyan.rules)).toContain("护盾上限 70%");
    // 默认 0.5 不再印成承诺
    const tiebi = SECRET_REALMS.find((r) => r.id === "sr_tiebi")!;
    expect(gateRuleSummary(tiebi.rules)).not.toContain("护盾上限");
  });

  it("无生效字段返回空串(防御:不给空白凑行)", () => {
    expect(gateRuleSummary({})).toBe("");
    expect(gateRuleSummary({ playerAtkMult: 1, healMult: 1 }) as string).toBe("");
  });
});
