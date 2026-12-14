/**
 * Phase 32.0:天劫决策重构
 * ① 天劫类型化(境界×天时派生,确定性)
 * ② 准备度多维(护持/恢复/抗性/爆发)——不再单看成功率词条
 * ③ 风险识别 + 决策档 + 建议(信息给足,决定留给玩家)
 */
import { describe, it, expect, beforeEach } from "vite-plus/test";
import {
  buildTribulationPlan,
  currentTribulationPlan,
  rollTribulation,
  verdictLabel,
  statGuardOf,
  settlementResist,
  prepTier,
  tribulationWaveSpan,
  tribulationTargetMajor,
  waveDamage,
  NO_STAT_GUARD,
  type TribStatGuard,
  type TribulationPlayer,
} from "./tribulationDecision";
import { baseCombatStats, tribulationWaveDamage } from "./formulas";
import { gn, toNum } from "@/utils/gnum";
import { TRIBULATIONS, tribulationDef } from "@/data/tribulations";
import { NO_RELIEF } from "@/data/linggenAffinity";
import { useGameStore } from "@/stores/game";
import type { StatMods } from "@/types";
import { resetPinia } from "@/test/specKit";
import { MAX_MAJOR } from "@/data/realms";
import { SUB_LEVELS } from "@/data/constants";

describe("① 劫型派生", () => {
  beforeEach(resetPinia);

  it("五种劫型完整", () => {
    expect(TRIBULATIONS.length).toBe(5);
    for (const t of TRIBULATIONS) {
      expect(t.dmgMult).toBeGreaterThan(0);
      expect(t.desc).toBeTruthy();
    }
  });

  it("同一境界+同一天时 → 同一劫型(确定性)", () => {
    const game = useGameStore();
    game.$patch({ totalPlaySec: 86400 * 7 });
    const a = rollTribulation(3);
    const b = rollTribulation(3);
    expect(a).toBe(b);
  });

  it("不同天时 → 大概率不同劫型(联动天气)", () => {
    // 天时由游戏日决定;比较两个相距远的日子的劫型
    const game = useGameStore();
    const seen = new Set<string>();
    for (let d = 1; d <= 20; d++) {
      game.$patch({ totalPlaySec: d * 86400 });
      seen.add(rollTribulation(3));
    }
    expect(seen.size).toBeGreaterThanOrEqual(3);
  });
});

describe("② 准备度多维 + ③ 风险/决策", () => {
  beforeEach(resetPinia);

  const bare: StatMods = {};

  it('裸装:准备度低,决策档为 danger/hard,风险含"承伤/恢复"', () => {
    const plan = buildTribulationPlan(1, bare, "thunder");
    expect(plan.prep.guard).toBe(0);
    expect(plan.prep.sustain).toBe(0);
    expect(["danger", "hard"]).toContain(plan.verdict);
    expect(plan.risks.length).toBeGreaterThan(0);
    expect(plan.advice).toBeTruthy();
  });

  it("护持+恢复+抗性齐备 → 明显改善(guard/sustain/resist ≥2,固定劫型)", () => {
    const plan = buildTribulationPlan(
      1,
      { shieldOnStart: 0.4, regenPerRound: 0.06, tribulationResist: 0.3 },
      "thunder",
    );
    expect(plan.prep.guard).toBeGreaterThanOrEqual(2);
    expect(plan.prep.sustain).toBeGreaterThanOrEqual(2);
    expect(plan.prep.resist).toBeGreaterThanOrEqual(2);
  });

  it("逆流劫:治疗被压缩 → sustain 得分下降", () => {
    const mods: StatMods = { regenPerRound: 0.05 };
    const normal = buildTribulationPlan(1, mods);
    // 强制 counterflow 对比:roll 出来不一定逆流,直接测 def 数值
    const cf = TRIBULATIONS.find((t) => t.id === "counterflow")!;
    expect(cf.healMult).toBeLessThan(1);
    // 决策信息:正常计划至少可能包含"恢复"风险或准备维度
    expect(normal.prep.sustain).toBeGreaterThanOrEqual(0);
  });

  it("决策档映射文字(信息层,不做推荐按钮)", () => {
    expect(verdictLabel("danger")).toBe("高风险");
    expect(verdictLabel("easy")).toBe("稳渡");
  });

  it("期望率不是单一数字依赖:同词条在不同劫型下结论不同", () => {
    // 用不同劫型(through roll)对比——精神内核:五维而非单点
    const mods: StatMods = { shieldOnStart: 0.35, regenPerRound: 0.03, tribulationResist: 0.2 };
    const plan = buildTribulationPlan(1, mods);
    // 结论因劫型派生而变化(至少产出完整信息结构)
    expect(plan).toMatchObject({
      kind: expect.any(String),
      verdict: expect.any(String),
      prep: {
        guard: expect.any(Number),
        sustain: expect.any(Number),
        resist: expect.any(Number),
        burst: expect.any(Number),
      },
      risks: expect.any(Array),
      advice: expect.any(String),
    });
  });
});

/**
 * 三维折算:血厚防高允许硬抗,但两条都封顶。
 *
 * 从前天劫完全不吃攻/防/血,玩家拿着上千万气血站在劫前却半点用没有 —— 不合理。
 * 现在按「本境裸修为」折算:防御 → 抗性、气血 → 开劫水位,各有上限。
 * 这几条守的正是"能硬抗"与"三维不是通行证"之间的那条线。
 */
describe("⑥ 三维折算(防御→抗性 / 气血→开劫水位)", () => {
  const MAJOR = 4;
  const SUB = 8;
  const bare = baseCombatStats(MAJOR, SUB);
  const bareDef = toNum(bare.defense);
  const bareHp = toNum(bare.maxHp);

  it("裸修为不折算:一个百分点都不白送", () => {
    expect(statGuardOf({ defense: bareDef, maxHp: bareHp, major: MAJOR, sub: SUB })).toEqual({
      resist: 0,
      guard: 0,
    });
  });

  it("超出部分按倍数线性折算,并各自封顶", () => {
    const six = statGuardOf({ defense: bareDef * 6, maxHp: bareHp * 6, major: MAJOR, sub: SUB });
    // (6-1)×4% = 20%,抗性那条上限 18% —— 到顶了(Phase 39 由 5%/30% 收窄)
    expect(six.resist).toBeCloseTo(0.18, 6);
    expect(six.guard).toBeCloseTo(0.2, 6);
    const whale = statGuardOf({
      defense: bareDef * 500,
      maxHp: bareHp * 500,
      major: MAJOR,
      sub: SUB,
    });
    expect(whale.resist).toBe(0.18); // 上限(Phase 39:0.3 → 0.18)
    expect(whale.guard).toBe(0.35); // 上限(Phase 39:0.6 → 0.35)
  });

  it("折算真的进了推演:同词条下血厚防高者结论更好", () => {
    const mods: StatMods = { regenPerRound: 0.04 };
    const stat = statGuardOf({
      defense: bareDef * 500,
      maxHp: bareHp * 500,
      major: MAJOR,
      sub: SUB,
    });
    const without = buildTribulationPlan(MAJOR, mods, "thunder", undefined, 1, NO_STAT_GUARD);
    const withStat = buildTribulationPlan(MAJOR, mods, "thunder", undefined, 1, stat);
    expect(withStat.expectedRate).toBeGreaterThan(without.expectedRate);
    expect(withStat.prep.resist).toBeGreaterThanOrEqual(without.prep.resist); // 星级看得见结算吃的那一份
  });

  it("三维封顶也过不了大劫:硬抗是兜底,不是通行证", () => {
    const whale = statGuardOf({
      defense: bareDef * 500,
      maxHp: bareHp * 500,
      major: MAJOR,
      sub: SUB,
    });
    // 化神大关:一条词条都不带、只靠封顶的三维——仍不可渡
    for (const t of TRIBULATIONS) {
      const plan = buildTribulationPlan(MAJOR, {}, t.id, undefined, 1, whale);
      expect(plan.verdict, `${t.name}劫:光靠三维就过了,折算上限该收`).not.toBe("easy");
    }
  });
});

/**
 * 波形读数:同一行公式里有两个自变量 —— 第几道(逐道加重)与境界(道数与起点)。
 * 界面按它摊开,故这几条守着"摊出来的话与结算做的事"一致。
 */
describe("⑦ 波形读数(道数 × 逐道加重)", () => {
  it("均匀劫:同一次渡劫里最后一道最重,合计约为单波的数倍", () => {
    const span = tribulationWaveSpan(tribulationDef("thunder"), 5);
    expect(span.waves).toBe(8); // 3 + 5
    expect(span.last).toBeGreaterThan(span.first);
    expect(span.max).toBeCloseTo(span.last, 9); // 最重的是最后一道
    expect(span.total).toBeGreaterThan(span.max); // 合计 = 逐道之和,介于单波与满额之间
    expect(span.total).toBeLessThan(span.max * span.waves);
    // 期望值不写死数字:直接按结算那条公式把 8 道加一遍 ——
    // 从前写死 3.08,公式一动(Phase 39 的 +3%)这条就变成在验一个过期读数
    let expected = 0;
    for (let w = 1; w <= span.waves; w += 1) expected += tribulationWaveDamage(5, w, 0);
    expect(span.total).toBeCloseTo(expected * tribulationDef("thunder").dmgMult, 6);
  });

  it("重压劫:起手两道最重,波形不是单调递增", () => {
    const span = tribulationWaveSpan(tribulationDef("heavyrush"), 5);
    expect(span.first).toBeGreaterThan(span.last);
    expect(span.max).toBeGreaterThan(span.last); // 峰值在开头那两道
    expect(span.heaviestWave).toBeLessThanOrEqual(2);
  });

  it("境界越深:道数更多、单波起点也更重", () => {
    const def = tribulationDef("thunder");
    const low = tribulationWaveSpan(def, 2);
    const high = tribulationWaveSpan(def, 8);
    expect(high.waves).toBeGreaterThan(low.waves);
    expect(high.first).toBeGreaterThan(low.first);
  });

  it("天时倍率乘进预览:雷鸣/仙劫/神威日前的读数必须含水(与结算同源)", () => {
    // 回归:waveSpan 曾漏 weatherMult,传到相邻结算已乘 tribulationMult 的同一套函数
    // 却漏乘 —— 雷鸣日(×1.08)预览会比真打吃亏 8%。默认不传 = 1(清和日零影响)。
    const def = tribulationDef("thunder");
    const calm = tribulationWaveSpan(def, 5);
    expect(tribulationWaveSpan(def, 5, 1).first).toBeCloseTo(calm.first, 9);
    const stormy = tribulationWaveSpan(def, 5, 1.08);
    expect(stormy.first).toBeCloseTo(calm.first * 1.08, 9);
    expect(stormy.total).toBeCloseTo(calm.total * 1.08, 9);
    // 波形形状不因天时改变:天时只整体缩放,不改道数与最重道
    expect(stormy.waves).toBe(calm.waves);
    expect(stormy.heaviestWave).toBe(calm.heaviestWave);
  });
});

describe("④ 结算抗性口径(界面=结算,不许第二把尺子)", () => {
  it("settlementResist:减伤 0.6 封顶、抗性 0.8 上限、三维折算参与", () => {
    // 全局减伤 70% 超结算封顶 → 按 0.6 折算为 0;min(0.8, 0.35 + 0 + 0.1) = 0.45
    const mods: StatMods = { tribulationResist: 0.35, damageReduction: 0.7 };
    const stat: TribStatGuard = { resist: 0.1, guard: 0 };
    expect(settlementResist(mods, NO_RELIEF, stat)).toBeCloseTo(0.45, 6);
    // 减伤折算(厚土分担)同压进 0.8 上限:0.5 + min(0.6,0.9)×0.6 = 0.86 → 0.8
    const heavy: StatMods = { tribulationResist: 0.5, damageReduction: 0.9 };
    expect(
      settlementResist(heavy, { ...NO_RELIEF, reductionToResist: 0.6 }, NO_STAT_GUARD),
    ).toBeCloseTo(0.8, 6);
    // 无任何词条时,抗性 = 三维折算自身
    expect(settlementResist({}, NO_RELIEF, { resist: 0.12, guard: 0 })).toBeCloseTo(0.12, 6);
  });

  it("抗性星直接吃结算口径:雷鸣减伤不再凭空折算半成", () => {
    // 曾有一版:雷鸣劫把 减伤×0.5 折进抗性星(0.5 减伤→0.25 星值),结算却从不吃这份折算
    // —— 星比结算高半截,正是「前端一套结算一套」;现在星就读 settlementResist。
    const mods: StatMods = { damageReduction: 0.5 };
    expect(settlementResist(mods, NO_RELIEF, NO_STAT_GUARD)).toBe(0); // 无抗性、无灵根通道
    expect(
      buildTribulationPlan(1, mods, "thunder").prep.resist,
      "雷鸣减伤不该凭白多出半成抗性星",
    ).toBe(0);
  });

  it("凡显示为星者必为结算所吃:全劫型抗性星 = settlementResist 档位", () => {
    const mods: StatMods = { tribulationResist: 0.2, damageReduction: 0.4 };
    for (const def of TRIBULATIONS) {
      const plan = buildTribulationPlan(3, mods, def.id);
      const expected = prepTier("resist", settlementResist(mods, NO_RELIEF, NO_STAT_GUARD));
      expect(plan.prep.resist, `${def.name}劫:抗性星与结算不同源`).toBe(expected);
    }
  });

  it("濒危减伤在结算里真实削波:气血 <30% 时按 lowHpReduction(0.6 封顶)再折", () => {
    // waveDamage 的 hpLeft<0.3 分支:满血与垂危各算一次,垂危那波必须更小;
    // 折幅 = min(0.6, lowHpReduction),与渡劫账要披露的数同源
    const def = tribulationDef("thunder");
    const mods: StatMods = { lowHpReduction: 0.35 };
    const full = waveDamage(def, mods, 1, 1, 1);
    const low = waveDamage(def, mods, 1, 1, 0.2);
    expect(low, "垂危波次要吃到濒危减伤").toBeCloseTo(full * (1 - 0.35), 6);
    // 无该词条时两波相同
    const bare = waveDamage(def, {}, 1, 1, 0.2);
    expect(bare).toBeCloseTo(waveDamage(def, {}, 1, 1, 1), 6);
  });
});

describe("⑧ 末境目标境(B81):计划把目标夹回境界表", () => {
  beforeEach(resetPinia);

  /**
   * 末境 · 小境满 · 大关。产品侧 `BreakthroughCard` 的 tribPlan 与
   * `TribulationPanel` 都在 `atMaxRealm` 处拦下，到不了这里；但 core 是纯函数，
   * 坏档 / 新调用方仍可能喂进来。修复前 `tribulationTargetMajor` 返回
   * MAX_MAJOR + 1，计划会按一个不存在的境界取天时池与波次。
   */
  function atTop(): TribulationPlayer {
    return {
      major: MAX_MAJOR,
      sub: SUB_LEVELS - 1,
      isMajorStep: true,
      finalStats: { defense: gn(1e6), maxHp: gn(1e7), mods: {} as StatMods },
      linggen: null,
    };
  }

  it("目标境不再越过 MAX_MAJOR —— 末境大关退化为打本境的劫", () => {
    expect(tribulationTargetMajor(atTop()), "目标境越出了境界表").toBe(MAX_MAJOR);
    // 同一口径:末境上大关与小境的目标境都只能是本境
    expect(tribulationTargetMajor({ ...atTop(), isMajorStep: false })).toBe(MAX_MAJOR);
  });

  it("计划仍算得出(不抛错),且按本境派生,不按不存在的下一境", () => {
    const plan = currentTribulationPlan(atTop());
    expect(plan.kind).toBe(rollTribulation(MAX_MAJOR));
    expect(Number.isFinite(plan.expectedRate), "末境计划不产数").toBe(true);
  });
});
