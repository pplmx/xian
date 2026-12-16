/**
 * 形式化验证 · 第十五轮审计修复与第十四轮 D5 部分收口（A15 组）
 *
 * ## 来源
 *
 * 第十五轮「市集 / 师徒 UI 同源审计」（`docs/verification/copy-vs-settlement.md`
 * §一百三十~§一百三十三）修复了两条真缺陷与四条边界；本组把其中 D1 / D2 / B1 / B6
 * 的修复从 `src/core/audit15Residual.spec.ts` 的源码子串扩成显式命题 + 有限域全枚举。
 * 第十四轮 D5 的三处满级修为入口此前只收口了 `loot` / `eventEngine` 两处
 * （`353842ca`，`suppress.ts` 按未证边界保留），本组一并形式化：
 *
 * ```text
 *   8db5f011  B6 mentorAffinityBand 按两位小数舍入后判档；mentorVerdict 共用；
 *                Lead 并行收口 mentorAffinityText（与 band 同一次舍入）、
 *                MentorDialog 数值/aria 走 mentorAffinityText、is-qing/is-cinnabar 按 band 判色
 *   769b10b5  D1 案头一令水位文案与存底格同口径（「存量 · 水位 N」），不再用裸斜杠
 *   769b10b5  D2 市集摊签：行囊满写「行囊已满 · 尚差 N 格」，双缺时写灵石短差；
 *                Lead 并行收口 bagShort 改读 inventory.bagItems.length（不把已装备件算入）
 *   769b10b5  B1 悬赏空板市桥图改「赏 空着」；Lead 并行补 bountiesAllClaimed
 *                区分空板与已交完（「赏 已交完」）
 *   353842ca  D5 部分：loot.afterWin / eventEngine 的修为改走 routeCultGain；
 *                suppress 第三处仍 player.gainExp（未证边界）；layeringAudit 基线 165
 * ```
 *
 * ## 方法
 *
 * 只做形式化与登记，不修改任何产品源码。各命题定义域：
 *
 * ```text
 *   A15-1  B6 档位函数：201 个两位小数落点 + 5,001 点稠密网格（整数参考，避开半分位）
 *                + 题给边界 14 点 + 4 师承可达分数并集 61,740 个分数格（clamp 后含重复）
 *   A15-2  B6 同源：真 mentorVerdict 4 师承 × 各键计数 10 值 = 22,000 格；
 *                评语与档位、显示文本与档位逐格一致；源码判据钉同一函数/同一次舍入
 *   A15-3  D1 案头一令与四门存底：15^4 = 50,625 个库存态 → 47,882 唯一目标、
 *                29,292 非灵石目标行；两处文案都写「存量 · 水位 N」且无裸斜杠
 *   A15-4  D2 摊签差额：真 Pinia 32 格（已装备 0..3 × 超载 -2..+5）验证 bagShort 读
 *                bagItems；摊签三元式模型 216 格（行囊满 18 格必报差额/灵石短差）；
 *                真 market.buy 8 格核对文案分支与结果码同序
 *   A15-5  B1 悬赏空板/已交完：0..4 单共 31 种 claimed 形状 × 2 持有态 = 62 格；
 *                空板 → 章首「空着」/市桥图「赏 空着」；全交完 →「已交完」/「赏 已交完」
 *   A15-6  D5 loot/eventEngine：源码判据 10 条 + 真 Pinia 24 格（4 际遇 secs × 2 境界、
 *                4 模式 × 2 首领 × 2 境界）＋ max 150 连拍 1 组；满级 exp 不动/道源入账
 *   A15-7  D5 边界与分层：core 185 个模块重算 store 引用处数 = 165（基线 165）；
 *                suppress.ts 仍恰 1 处 player.gainExp(expGain) 且未接 routeCultGain
 *   A15-8  观测边界（B2，不改产品）：只读/空货架空态 5 持有态 × 5 时刻 = 25 格，
 *                实得「可买 0 / 0 件」「换货 00分00秒」「一架未动」与 0 秒换新文案
 * ```
 *
 * ## 定义域与边界
 *
 * - B6 的 `mentorAffinityText` / `mentorAffinityBand` 同用
 *   `Math.round(affinity * 100) / 100`；JS `Math.round` 对精确半分位朝 +∞ 舍入，
 *   故 `0.205 → 0.21 相合` 而 `-0.205 → -0.20 平平`（显示与档位一致，非分歧）。
 *   非有限入参属域外形状。`mentorVerdict` 把 affinity 夹在 `[-1, 1]`；可达域枚举用
 *   「各师承权重的计数 0..600 分数并集」为超集，真实计数上限未另建模。
 * - D1 的模型网格只覆盖 `apprenticeDispatchPlan` 四参 15 值；令面走 `formatGN`，
 *   存底格走裸数（原审计只要求不再以裸斜杠并列，未要求两处同一数字格式）；
 *   唯一非灵石目标行在网格内恒满足 `stock < waterline`，故 `formatGN` 与裸数逐字相同。
 *   非唯一目标（同分）与灵石兜底目标走另一分支，本组计其格数但不声称水位口径。
 * - D2 的 `bagShort` 只在 `inventory.bagFull` 为真时被模板取用；域内超载覆盖
 *   `bagItems = BAG_CAPACITY - 2 .. +5`。`inventory.bagFull` 的口径（已装备不占位）
 *   由 `engineHolding` 既有判据负责，本组只证 `bagShort` 不再混入已装备件。
 *   摊签模型的 216 格是模板三元式的等价转录（不执行 Vue 模板渲染）。
 * - B1 的 62 格用 `marketOverview` 真函数 + `bountyDeskFields` 真函数；市桥图分支按
 *   `MarketArcade` 的三元式转录。`bounty.orders` 保留已交单由 `claim` 只置
 *   `claimed=true` 的源码事实给出。
 * - D5 的行为域固定 `player.initCharacter(..., { roots: [] })`、`track("events")` 隔离
 *   首次计数奖励，满级 `major = MAX_MAJOR / sub = SUB_LEVELS - 1`、非满级 `major = 3`；
 *   断言 `doubleDropRate` / `expGain` 词条为 0（`doubled = 1`）。`suppress.ts` 的满级
 *   镇守修为仍走 `player.gainExp`，本组只登记不证其满级行为（未证边界，不改产品）。
 *   core 其余 `player.gainExp` 调用（`earlyGameService.ts` 1 处、`pillService.ts` 2 处）
 *   不在 D5 三处入口范围内。
 * - B2 是第十五轮登记未修的观测边界：只读页不换架（`market.sync` 首行
 *   `if (saveReader.value) return;`），空货架在只读/坏档态长期呈现 `0 / 0` 与 0 秒换新；
 *   本组只证空态读数与源码，不证 DOM 渲染、不修产品。
 */

import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, readSource } from "@/test/readSource";
import { formatCountdown, formatGN } from "@/utils/format";
import { gn, toNum } from "@/utils/gnum";
import {
  MENTOR_WEIGHTS,
  mentorAffinityBand,
  mentorAffinityText,
  mentorVerdict,
} from "@/core/mentorService";
import { MENTORS } from "@/data/mentors";
import { apprenticeDispatchPlan } from "@/core/apprenticeService";
import { DISPATCH_NEED_TARGET } from "@/data/apprentices";
import { RESOURCE_LABELS } from "@/data/resourceNames";
import { bountyDeskFields } from "@/ui/marketBounty";
import { marketOverview, type MarketHoldings } from "@/core/marketOverview";
import { marketRemainingSec } from "@/core/marketService";
import type { BountySlot } from "@/data/bounty";
import type { MarketEquipSlot } from "@/data/market";
import { BAG_CAPACITY, BATTLE_EXP_SECS, INSTANT_EXP_LAYER_CAP, SUB_LEVELS } from "@/data/constants";
import { MAX_MAJOR } from "@/data/realms";
import type { EquipmentInstance, EquipSlot, EventDef } from "@/types";
import { useInventoryStore } from "@/stores/inventory";
import { useMarketStore } from "@/stores/market";
import { useResourcesStore } from "@/stores/resources";
import { usePlayerStore } from "@/stores/player";
import { useEndgameStore } from "@/stores/endgame";
import { track } from "@/core/progress";
import { resolveEventChoice } from "@/core/eventEngine";
import { afterWin } from "@/core/loot";
import { APEX_CULT_TO_DAO_RATIO, resetApexCultRemainder } from "@/core/apexCultivation";
import { expFromSecs } from "@/core/formulas";
import { regionDef } from "@/data/regions";
import { modOf } from "@/core/statsCalc";

const stripHtmlComments = (s: string): string => s.replace(/<!--[\s\S]*?-->/g, "");
const stripJsComments = (s: string): string =>
  s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
const expectRel = (got: number, want: number, tol: number, label: string): void => {
  const scale = Math.max(1, Math.abs(want));
  expect(Math.abs(got - want), label).toBeLessThanOrEqual(scale * tol);
};

beforeEach(() => {
  resetApexCultRemainder();
});

// =====================================================================================
// A15-1 · B6 mentorAffinityBand：按两位小数舍入后判档
// =====================================================================================

describe("不变量 A15-1：B6 mentorAffinityBand 按两位小数舍入后判档", () => {
  it("题给边界：0.2027 / 0.1976 判平平、0.205 判相合、-0.2027 平平、-0.206 相悖；显示文本与档位同一次舍入", () => {
    const cases: Array<[number, string, string]> = [
      [0.2027, "0.20", "平平"],
      [0.1976, "0.20", "平平"],
      [0.205, "0.21", "相合"],
      [-0.2027, "-0.20", "平平"],
      [-0.206, "-0.21", "相悖"],
      [-0.205, "-0.20", "平平"],
      [0.2049, "0.20", "平平"],
      [0.2051, "0.21", "相合"],
      [-0.2049, "-0.20", "平平"],
      [-0.2051, "-0.21", "相悖"],
      [0.2, "0.20", "平平"],
      [-0.2, "-0.20", "平平"],
      [0.21, "0.21", "相合"],
      [-0.21, "-0.21", "相悖"],
    ];
    for (const [x, text, band] of cases) {
      expect(mentorAffinityText(x), `display ${x}`).toBe(text);
      expect(mentorAffinityBand(x), `band ${x}`).toBe(band);
      const shown = Number(text);
      const fromText = shown > 0.2 ? "相合" : shown < -0.2 ? "相悖" : "平平";
      expect(fromText, `text→band ${x}`).toBe(band);
    }
    expect(cases.length).toBeGreaterThanOrEqual(14);
  });

  it("两位小数全值域 201 个落点：档位只由舍入后的展示值决定（80 相合 / 41 平平 / 80 相悖）", () => {
    let n = 0;
    const dist: Record<string, number> = { 相合: 0, 平平: 0, 相悖: 0 };
    let displayMismatch = 0;
    for (let k = -100; k <= 100; k += 1) {
      const x = k / 100;
      const expected = k > 20 ? "相合" : k < -20 ? "相悖" : "平平";
      const band = mentorAffinityBand(x);
      if (band !== expected) displayMismatch += 1;
      if (Number(mentorAffinityText(x)) !== x) displayMismatch += 1;
      dist[band] = (dist[band] ?? 0) + 1;
      n += 1;
    }
    expect(n).toBe(201);
    expect(displayMismatch).toBe(0);
    expect(dist).toEqual({ 相合: 80, 平平: 41, 相悖: 80 });
  });

  it("5,001 点稠密网格（步长 0.0004，避开精确半分位）对整数参考零偏差", () => {
    let n = 0;
    let mismatch = 0;
    const dist: Record<string, number> = { 相合: 0, 平平: 0, 相悖: 0 };
    for (let j = 0; j <= 5000; j += 1) {
      const x = (j - 2500) / 2500;
      // x*100 = (j-2500)/25；半步位需 j-2500 ≡ 12.5 (mod 25)，整数域不可达
      const rounded = Math.floor((2 * j - 4975) / 50);
      const expected = rounded > 20 ? "相合" : rounded < -20 ? "相悖" : "平平";
      const band = mentorAffinityBand(x);
      if (band !== expected) mismatch += 1;
      const shown = Number(mentorAffinityText(x));
      const fromText = shown > 0.2 ? "相合" : shown < -0.2 ? "相悖" : "平平";
      if (fromText !== band) mismatch += 1;
      dist[band] = (dist[band] ?? 0) + 1;
      n += 1;
    }
    expect(n).toBe(5001);
    expect(mismatch).toBe(0);
    expect(dist).toEqual({ 相合: 1988, 平平: 1025, 相悖: 1988 });
  });

  it("可达分数并集 61,740 格（4 师承 × 计数 0..600）：显示与档位零分歧", () => {
    const perMentor: Record<string, number> = {};
    let total = 0;
    let displayMismatch = 0;
    let bandDisplayMismatch = 0;
    for (const mentor of MENTORS) {
      const weights = MENTOR_WEIGHTS[mentor.id];
      const keys = Object.keys(weights);
      let scores = new Set<number>([0]);
      for (const key of keys) {
        const w10 = Math.round((weights[key] ?? 0) * 10);
        const next = new Set<number>();
        for (const s of scores) {
          for (let c = 0; c <= 600; c += 1) next.add(s + w10 * c);
        }
        scores = next;
      }
      let totalSq = 0;
      for (const key of keys) totalSq += (weights[key] ?? 0) ** 2;
      const denom = Math.max(1, Math.sqrt(totalSq) * 50);
      perMentor[mentor.id] = scores.size;
      for (const s10 of scores) {
        const affinity = Math.max(-1, Math.min(1, s10 / 10 / denom));
        const rounded = Math.round(affinity * 100) / 100;
        const shown = Number(mentorAffinityText(affinity));
        if (shown !== rounded) displayMismatch += 1;
        const band = mentorAffinityBand(affinity);
        const fromText = shown > 0.2 ? "相合" : shown < -0.2 ? "相悖" : "平平";
        if (band !== fromText) bandDisplayMismatch += 1;
        total += 1;
      }
    }
    expect(perMentor).toEqual({
      swordsman: 24581,
      alchemist: 8389,
      arraymaster: 10189,
      hunter: 18581,
    });
    expect(total).toBe(61740);
    expect(displayMismatch).toBe(0);
    expect(bandDisplayMismatch).toBe(0);
  });
});

// =====================================================================================
// A15-2 · B6 mentorVerdict 与 MentorDialog 源同源
// =====================================================================================

describe("不变量 A15-2：B6 mentorVerdict 与 MentorDialog 共用 mentorAffinityBand / mentorAffinityText", () => {
  it("源码判据：同一次舍入、同一档位函数、色类按 band 判、无裸 0.2 比较", () => {
    const svc = readSource("src/core/mentorService.ts");
    const svcCode = stripJsComments(svc);
    expect(svcCode).toContain("export function mentorAffinityText(affinity: number): string");
    expect(svcCode).toContain("return (Math.round(affinity * 100) / 100).toFixed(2);");
    expect(svcCode).toContain(
      "export function mentorAffinityBand(affinity: number): MentorAffinityBand",
    );
    expect(svcCode).toContain("const shown = Math.round(affinity * 100) / 100;");
    expect((svcCode.match(/Math\.round\(affinity \* 100\) \/ 100/g) ?? []).length).toBe(2);
    expect((svcCode.match(/mentorAffinityBand\(/g) ?? []).length).toBe(2);
    expect(svcCode).toContain("const band = mentorAffinityBand(affinity);");
    expect(svcCode).toContain('if (band === "相合")');
    expect(svcCode).toContain('} else if (band === "相悖")');
    expect(svcCode).not.toContain("affinity > 0.2");
    expect(svcCode).not.toContain("affinity < -0.2");

    const dialog = readSource("src/components/character/MentorDialog.vue");
    expect(dialog).toContain("mentorAffinityBand,");
    expect(dialog).toContain("mentorAffinityText,");
    expect(dialog).toContain("mentorAffinityBand(mentorVer.value?.affinity ?? 0)");
    expect(dialog).toContain("'is-qing': affinityBand === '相合'");
    expect(dialog).toContain("'is-cinnabar': affinityBand === '相悖'");
    expect((dialog.match(/mentorAffinityText\(mentorVer\.affinity\)/g) ?? []).length).toBe(2);
    expect(dialog).not.toContain("mentorVer.affinity.toFixed(2)");
    expect(dialog).not.toContain("mentorVer.affinity > 0.2");
    expect(dialog).not.toContain("mentorVer.affinity < -0.2");
    expect(dialog).toContain("data-mentor-affinity");
  });

  it("真 mentorVerdict 22,000 格：评语、显示文本、档位逐格一致；旧裸阈值 166 格会与档位打架", () => {
    const VALUES = [0, 1, 2, 3, 5, 10, 12, 20, 50, 100];
    const combos = (keys: string[]): Array<Record<string, number>> => {
      let acc: Array<Record<string, number>> = [{}];
      for (const key of keys) {
        acc = acc.flatMap((base) => VALUES.map((v) => ({ ...base, [key]: v })));
      }
      return acc;
    };
    let cells = 0;
    let lineMismatch = 0;
    let textBandMismatch = 0;
    let oldRawClassMismatch = 0;
    const dist: Record<string, number> = { 相合: 0, 平平: 0, 相悖: 0 };
    for (const mentor of MENTORS) {
      const keys = Object.keys(MENTOR_WEIGHTS[mentor.id]);
      for (const counters of combos(keys)) {
        const verdict = mentorVerdict(mentor.id, (k) => counters[k] ?? 0);
        if (!verdict) {
          lineMismatch += 1;
          continue;
        }
        const band = mentorAffinityBand(verdict.affinity);
        const expectedLine =
          band === "相合"
            ? mentor.narrative.aligned
            : band === "相悖"
              ? mentor.narrative.unaligned
              : "师尊不语,只是静静看着你。";
        if (verdict.line !== expectedLine) lineMismatch += 1;
        const shown = Number(mentorAffinityText(verdict.affinity));
        const fromText = shown > 0.2 ? "相合" : shown < -0.2 ? "相悖" : "平平";
        if (band !== fromText) textBandMismatch += 1;
        if (
          verdict.affinity > 0.2 !== (band === "相合") ||
          verdict.affinity < -0.2 !== (band === "相悖")
        ) {
          oldRawClassMismatch += 1;
        }
        dist[band] = (dist[band] ?? 0) + 1;
        cells += 1;
      }
    }
    expect(cells).toBe(22000);
    expect(lineMismatch).toBe(0);
    expect(textBandMismatch).toBe(0);
    expect(oldRawClassMismatch).toBe(166);
    expect(dist).toEqual({ 相合: 12623, 平平: 7792, 相悖: 1585 });
  });

  it("可达样本：bossKills=12 → 0.2027 类显示 0.20 且判平平；加一味丹药 → 0.1976 类同样 0.20/平平", () => {
    const high = mentorVerdict("swordsman", (k) => (k === "bossKills" ? 12 : 0));
    const low = mentorVerdict("swordsman", (k) =>
      k === "bossKills" ? 12 : k === "pillsCrafted" ? 1 : 0,
    );
    expect(high, "swordsman 可达").not.toBeNull();
    expect(low, "swordsman 可达").not.toBeNull();
    expect(high!.affinity).toBeGreaterThan(0.2);
    expect(mentorAffinityText(high!.affinity)).toBe("0.20");
    expect(mentorAffinityBand(high!.affinity)).toBe("平平");
    expect(high!.line).toBe("师尊不语,只是静静看着你。");
    expect(low!.affinity).toBeGreaterThan(0.19);
    expect(low!.affinity).toBeLessThan(0.2);
    expect(mentorAffinityText(low!.affinity)).toBe("0.20");
    expect(mentorAffinityBand(low!.affinity)).toBe("平平");
    expect(low!.line).toBe("师尊不语,只是静静看着你。");
    expect(mentorVerdict(null, () => 0)).toBeNull();
  });
});

// =====================================================================================
// A15-3 · D1 令面水位文案与存底格同口径（源判据 + 无裸斜杠 + 模型网格）
// =====================================================================================

describe("不变量 A15-3：D1 案头一令与四门存底都写「存量 · 水位 N」，不出现裸斜杠", () => {
  it("源码判据：令面与存底两处同口径读 row.stock / row.waterline", () => {
    const view = readSource("src/views/ApprenticeView.vue");
    const noHtml = stripHtmlComments(view);
    const at = noHtml.indexOf("const dispatchOrderNote = computed");
    expect(at, "定位不到 dispatchOrderNote").toBeGreaterThan(0);
    const dispatchBlock = noHtml.slice(at, at + 700);
    expect(dispatchBlock).toContain("${formatGN(row.stock)} · 水位 ${formatGN(row.waterline)}");
    expect(dispatchBlock).toContain("row.sourceText");
    expect(dispatchBlock).not.toContain("${formatGN(row.stock)}/${formatGN(row.waterline)}");
    expect(dispatchBlock).toMatch(/\? 水位| · 水位/);

    const depotCell = noHtml.match(/apprentice-depot__value[\s\S]{0,400}/)?.[0] ?? "";
    expect(depotCell, "定位不到存底格").not.toBe("");
    expect(depotCell).toContain("{{ row.stock }}<small> · 水位 {{ row.waterline }}</small>");
    expect(depotCell).not.toMatch(/\{\{\s*row\.stock\s*\}\}\s*<small>\s*\//);
    expect(depotCell).toContain("row.waterline");
    expect(noHtml).not.toContain("${formatGN(row.stock)}/${formatGN(row.waterline)}");

    // 去掉 HTML 注释后，waterline 只在令面与存底两处出现；两处都不许用斜杠相连
    expect((noHtml.match(/waterline/g) ?? []).length).toBe(2);
    const slashPairs = noHtml.match(
      /row\.(?:stock|waterline)[\s\S]{0,80}\/[\s\S]{0,80}row\.(?:stock|waterline)/g,
    );
    expect(slashPairs ?? []).toHaveLength(0);
    expect((noHtml.match(/ · 水位 /g) ?? []).length).toBe(2);
  });

  it("50,625 个库存态 → 29,292 令面/存底文案对：同读 row 两字段、无斜杠、水位源与目标源一致", () => {
    const VALS = [0, 1, 5, 9, 10, 19, 20, 29, 30, 31, 100, 360, 999, 1000, 2000];
    let states = 0;
    let uniqueTargets = 0;
    let tieStates = 0;
    let resourceTargets = 0;
    let fallbackTargets = 0;
    let rowChecks = 0;
    let rowWaterlineMismatch = 0;
    let noteMismatch = 0;
    let depotMismatch = 0;
    let slashes = 0;
    let waterlineMismatch = 0;
    let targetOverflow = 0;
    let targetFormatDiff = 0;
    for (const herb of VALS) {
      for (const ore of VALS) {
        for (const wudao of VALS) {
          for (const dust of VALS) {
            states += 1;
            const plan = apprenticeDispatchPlan({ herb, ore, wudao, dust });
            for (const row of plan.rows) {
              rowChecks += 1;
              if (row.resource !== null && row.waterline !== DISPATCH_NEED_TARGET[row.resource]) {
                rowWaterlineMismatch += 1;
              }
            }
            if (!plan.target) {
              tieStates += 1;
              continue;
            }
            uniqueTargets += 1;
            const row = plan.rows.find((r) => r.spec === plan.target);
            if (!row) {
              noteMismatch += 1;
              continue;
            }
            if (row.resource === null) {
              fallbackTargets += 1;
              continue;
            }
            resourceTargets += 1;
            const sourceText = RESOURCE_LABELS[row.resource];
            const note = `${sourceText} ${formatGN(row.stock)} · 水位 ${formatGN(row.waterline)} · 四门缺度最高；落印即齐发。`;
            const depot = `${row.stock} · 水位 ${row.waterline}`;

            const prefix = `${sourceText} `;
            const mid = " · 水位 ";
            const suffix = " · 四门缺度最高；落印即齐发。";
            if (!note.startsWith(prefix) || !note.endsWith(suffix)) noteMismatch += 1;
            const body = note.slice(prefix.length, note.length - suffix.length);
            const parts = body.split(mid);
            if (parts.length !== 2) noteMismatch += 1;
            else {
              if (parts[0] !== formatGN(row.stock)) noteMismatch += 1;
              if (parts[1] !== formatGN(row.waterline)) noteMismatch += 1;
            }
            const depotParts = depot.split(mid);
            if (depotParts.length !== 2) depotMismatch += 1;
            else {
              if (depotParts[0] !== String(row.stock)) depotMismatch += 1;
              if (depotParts[1] !== String(row.waterline)) depotMismatch += 1;
            }
            if (note.includes("/") || depot.includes("/")) slashes += 1;
            if (row.waterline !== DISPATCH_NEED_TARGET[row.resource]) waterlineMismatch += 1;
            if (row.stock > row.waterline) targetOverflow += 1;
            if (
              String(row.stock) !== formatGN(row.stock) ||
              String(row.waterline) !== formatGN(row.waterline)
            ) {
              targetFormatDiff += 1;
            }
          }
        }
      }
    }
    expect(states).toBe(50625);
    expect(uniqueTargets).toBe(47882);
    expect(tieStates).toBe(2743);
    expect(fallbackTargets).toBe(18590);
    expect(resourceTargets).toBe(29292);
    expect(rowChecks).toBe(50625 * 4);
    expect(rowWaterlineMismatch).toBe(0);
    expect(noteMismatch).toBe(0);
    expect(depotMismatch).toBe(0);
    expect(slashes).toBe(0);
    expect(waterlineMismatch).toBe(0);
    expect(targetOverflow).toBe(0);
    expect(targetFormatDiff).toBe(0);
  });
});

// =====================================================================================
// A15-4 · D2 市集摊签差额：bagShort 读 bagItems，行囊满必报差额/灵石短差
// =====================================================================================

const mkEquip = (uid: string): EquipmentInstance => ({
  uid,
  templateId: "b_qingyun",
  quality: "mortal",
  tier: 3,
  level: 0,
  affixes: [],
});

describe("不变量 A15-4：D2 市集摊签 bagShort = max(1, bagItems − BAG_CAPACITY + 1)，行囊满必报差额/灵石短差", () => {
  it("源码判据：bagShort 只读 bagItems、BAG_CAPACITY 来自常量，行囊满/双缺/买入分支齐全", () => {
    const view = readSource("src/views/MarketView.vue");
    expect(view).toContain('import { BAG_CAPACITY, SECS_PER_HOUR } from "@/data/constants";');
    expect(view).toContain("function stoneShort(cost: GNum): number");
    expect(view).toContain("return Math.max(0, toNum(cost) - toNum(resources.spiritStone));");
    expect(view).toContain("function bagShort(): number");
    expect(view).toContain("return Math.max(1, inventory.bagItems.length - BAG_CAPACITY + 1);");
    const at = view.indexOf("function bagShort(): number");
    const bagBlock = view.slice(at, at + 180);
    expect(bagBlock).not.toContain("inventory.items.length");
    expect(view).toContain("时辰一到自会换新；买不起或行囊满，都在摊签上列出差额。");
    expect(view).toContain("`行囊已满 · 尚差 ${bagShort()} 格`");
    expect(view).toContain("`行囊已满 · 尚差 ${formatGN(stoneShort(slot.price))} 石`");
    expect(view).toContain('slot.kind === "equipment" && inventory.bagFull');
    expect(view).toContain("(slot.kind === 'equipment' && inventory.bagFull)");
    expect(view).toContain("!resources.hasStone(slot.price)");
    expect(view).toContain('@click="buySlot(slot.idx)"');
  });

  it("真 Pinia 32 格（已装备 0..3 × 超载 -2..+5）：bagShort 恰为超载格数，旧式在 18 格高估已装备数", () => {
    const SLOTS: EquipSlot[] = ["weapon", "head", "body", "wrist"];
    let cells = 0;
    let fullCells = 0;
    let formulaCells = 0;
    let legacyOverCountCells = 0;
    for (let worn = 0; worn <= 3; worn += 1) {
      for (let extra = -2; extra <= 5; extra += 1) {
        setActivePinia(createPinia());
        const inv = useInventoryStore();
        const bagCount = BAG_CAPACITY + extra;
        const items: EquipmentInstance[] = [];
        for (let i = 0; i < bagCount; i += 1) items.push(mkEquip(`bag-${i}`));
        const equipped: Partial<Record<EquipSlot, string>> = {};
        for (let i = 0; i < worn; i += 1) {
          const uid = `worn-${i}`;
          items.push(mkEquip(uid));
          equipped[SLOTS[i]!] = uid;
        }
        inv.items = items;
        inv.equipped = equipped;
        expect(inv.bagItems.length, "bagItems 只数未装备件").toBe(bagCount);
        expect(inv.items.length, "items 含已装备件").toBe(bagCount + worn);
        expect(inv.bagFull, "满包判据不含已装备件").toBe(extra >= 0);
        cells += 1;
        const uiBagShort = Math.max(1, inv.bagItems.length - BAG_CAPACITY + 1);
        const expected = Math.max(1, extra + 1);
        if (uiBagShort === expected) formulaCells += 1;
        const legacy = Math.max(1, inv.items.length - BAG_CAPACITY + 1);
        if (extra >= 0) fullCells += 1;
        if (worn > 0 && extra >= 0 && legacy !== uiBagShort) {
          legacyOverCountCells += 1;
          expect(legacy - uiBagShort, "旧式高估量 = 已装备件数").toBe(worn);
        }
      }
    }
    expect(cells).toBe(32);
    expect(fullCells).toBe(24);
    expect(formulaCells).toBe(32);
    expect(legacyOverCountCells).toBe(18);
  });

  it("摊签三元式模型 216 格：行囊满 18 格全部写「行囊已满 · 尚差 …」，9 格报格数 / 9 格报灵石短差", () => {
    const KINDS = ["equipment", "material", "pill"] as const;
    const BAG_SHORTS = [1, 2, 3];
    const STONE_SHORTS = [1, 60, 9999];
    let cells = 0;
    let soldCells = 0;
    let bagFullCells = 0;
    let slotDiffCells = 0;
    let stoneDiffCells = 0;
    let buyCells = 0;
    let poorNonBagCells = 0;
    let disabledCells = 0;
    let mismatch = 0;
    for (const sold of [false, true]) {
      for (const kind of KINDS) {
        for (const bagFull of [false, true]) {
          for (const hasStone of [false, true]) {
            for (const bagShort of BAG_SHORTS) {
              for (const stoneShort of STONE_SHORTS) {
                const label = sold
                  ? "已售"
                  : kind === "equipment" && bagFull
                    ? hasStone
                      ? `行囊已满 · 尚差 ${bagShort} 格`
                      : `行囊已满 · 尚差 ${formatGN(stoneShort)} 石`
                    : hasStone
                      ? "购入"
                      : `尚差 ${formatGN(stoneShort)} 石`;
                const disabled = sold || (kind === "equipment" && bagFull) || !hasStone;
                if (sold) {
                  soldCells += 1;
                  if (label !== "已售") mismatch += 1;
                } else if (kind === "equipment" && bagFull) {
                  bagFullCells += 1;
                  if (!label.startsWith("行囊已满 · 尚差 ") || !label.includes("尚差")) {
                    mismatch += 1;
                  }
                  if (hasStone) {
                    slotDiffCells += 1;
                    if (!label.endsWith(`${bagShort} 格`)) mismatch += 1;
                  } else {
                    stoneDiffCells += 1;
                    if (!label.endsWith(`${formatGN(stoneShort)} 石`)) mismatch += 1;
                  }
                } else if (hasStone) {
                  buyCells += 1;
                  if (label !== "购入") mismatch += 1;
                } else {
                  poorNonBagCells += 1;
                  if (label !== `尚差 ${formatGN(stoneShort)} 石`) mismatch += 1;
                }
                if (disabled === (label === "购入")) mismatch += 1;
                if (disabled) disabledCells += 1;
                cells += 1;
              }
            }
          }
        }
      }
    }
    expect(cells).toBe(216);
    expect(soldCells).toBe(108);
    expect(bagFullCells).toBe(18);
    expect(slotDiffCells).toBe(9);
    expect(stoneDiffCells).toBe(9);
    expect(buyCells).toBe(45);
    expect(poorNonBagCells).toBe(45);
    expect(disabledCells).toBe(171);
    expect(mismatch).toBe(0);
  });

  it("真 market.buy 8 格：已售 > 行囊满 > 付不起 > 成交 的顺序与摊签文案同序", () => {
    const labelToCode = (label: string): string => {
      if (label === "已售") return "sold";
      if (label.startsWith("行囊已满")) return "bagfull";
      if (label === "购入") return "ok";
      return "poor";
    };
    let cells = 0;
    for (const sold of [false, true]) {
      for (const bagFull of [false, true]) {
        for (const rich of [false, true]) {
          setActivePinia(createPinia());
          const inv = useInventoryStore();
          const res = useResourcesStore();
          const market = useMarketStore();
          const items: EquipmentInstance[] = [];
          const bagCount = bagFull ? BAG_CAPACITY : BAG_CAPACITY - 1;
          for (let i = 0; i < bagCount; i += 1) items.push(mkEquip(`b-${i}`));
          inv.items = items;
          inv.equipped = {};
          res.spiritStone = gn(rich ? 1000 : 0);
          const slot: MarketEquipSlot = {
            kind: "equipment",
            idx: 0,
            tier: 1,
            minQualityRank: 0,
            price: gn(100),
            sold,
          };
          market.stock = [slot];
          market.stockedAt = Date.now();
          const hasStone = res.hasStone(gn(100));
          const stoneShort = Math.max(0, toNum(gn(100)) - toNum(res.spiritStone));
          const label = sold
            ? "已售"
            : bagFull
              ? hasStone
                ? `行囊已满 · 尚差 1 格`
                : `行囊已满 · 尚差 ${formatGN(stoneShort)} 石`
              : hasStone
                ? "购入"
                : `尚差 ${formatGN(stoneShort)} 石`;
          const beforeStone = toNum(res.spiritStone);
          const code = market.buy(0);
          const expected = sold ? "sold" : bagFull ? "bagfull" : hasStone ? "ok" : "poor";
          expect(code, `sold=${sold} bagFull=${bagFull} rich=${rich}`).toBe(expected);
          expect(labelToCode(label), "文案分支与结算结果码同序").toBe(code);
          if (code !== "ok") expect(toNum(res.spiritStone), "未成交不扣款").toBe(beforeStone);
          cells += 1;
        }
      }
    }
    expect(cells).toBe(8);
  });
});

// =====================================================================================
// A15-5 · B1 悬赏空板与章首同词（含已交完分支）
// =====================================================================================

describe("不变量 A15-5：B1 市桥图零态与章首同词（空板「空着」/ 全交完「已交完」）", () => {
  it("源码判据：市桥图三态、bountiesAllClaimed 默认 false、章首/册口/市桥图同读一份市况", () => {
    const view = readSource("src/views/MarketView.vue");
    const arcade = readSource("src/components/market/MarketArcade.vue");
    expect(arcade).toContain("bountiesAllClaimed?: boolean");
    expect(arcade).toContain('{ active: "shelf", bountiesAllClaimed: false }');
    expect(arcade).toContain('"赏 空着"');
    expect(arcade).toContain('"赏 已交完"');
    expect(arcade).not.toContain('"赏 已尽"');
    expect(arcade).toMatch(/bountiesTotal > 0[\s\S]{0,160}bountiesAllClaimed[\s\S]{0,80}赏 已交完/);
    expect(view).toContain(
      "const bountyDesk = computed(() => bountyDeskFields(marketPulse.value, bounty.orders.length));",
    );
    expect(view).toContain(':bounties="marketPulse.claimableBounties"');
    expect(view).toContain(':bounties-total="marketPulse.openBounties"');
    expect(view).toMatch(
      /:bounties-all-claimed="\s*bounty\.orders\.length > 0 && bounty\.orders\.every\(\(order\) => order\.claimed\)\s*"/,
    );
    expect(view).toContain(':score-label="bountyDesk.label"');
    expect(view).toContain(':score-value="bountyDesk.value"');
    expect(view).toContain(':score-suffix="bountyDesk.suffix"');
  });

  it("31 种订单形状 × 2 持有态 = 62 格：空板 2 格写「空着」、全交完 8 格写「已交完」、未交完 52 格报计数", () => {
    const ORDER = (idx: number, claimed: boolean): BountySlot => ({
      idx,
      kind: "herb",
      kindId: "herb",
      target: 30,
      tier: 0,
      reward: gn(100),
      extra: 0,
      claimed,
    });
    const HOLDINGS: MarketHoldings[] = [
      { herbs: 0, ore: 0, pills: {}, bagTiers: [] },
      { herbs: 30, ore: 20, pills: { p_jvqidan: 3 }, bagTiers: [3, 4] },
    ];
    let cells = 0;
    let emptyCells = 0;
    let allClaimedCells = 0;
    let openCells = 0;
    let zeroWordMismatch = 0;
    let openMismatch = 0;
    for (const holdings of HOLDINGS) {
      for (let n = 0; n <= 4; n += 1) {
        for (let mask = 0; mask < 1 << n; mask += 1) {
          const orders: BountySlot[] = [];
          for (let i = 0; i < n; i += 1) orders.push(ORDER(i, ((mask >> i) & 1) === 1));
          const overview = marketOverview([], orders, holdings, 0);
          const head = bountyDeskFields(overview, orders.length);
          const allClaimed = orders.length > 0 && orders.every((order) => order.claimed);
          const arcadeText =
            overview.openBounties > 0
              ? `赏 ${overview.claimableBounties}/${overview.openBounties}`
              : allClaimed
                ? "赏 已交完"
                : "赏 空着";
          cells += 1;
          if (arcadeText.includes("已尽")) zeroWordMismatch += 1;
          if (orders.length === 0) {
            emptyCells += 1;
            if (
              head.label !== "悬赏" ||
              head.value !== "空着" ||
              !head.suffix.includes("待换榜") ||
              !head.detail.includes("悬赏板空着") ||
              arcadeText !== "赏 空着"
            ) {
              zeroWordMismatch += 1;
            }
          } else if (allClaimed) {
            allClaimedCells += 1;
            if (
              head.label !== "本榜" ||
              head.value !== "已交完" ||
              !head.suffix.includes("换榜后可再接") ||
              !head.detail.includes("已交完") ||
              arcadeText !== "赏 已交完"
            ) {
              zeroWordMismatch += 1;
            }
          } else {
            openCells += 1;
            if (
              head.label !== "可交" ||
              head.value !== overview.claimableBounties ||
              head.suffix !== ` / ${overview.openBounties} 单` ||
              head.tallyValue !== overview.claimableBounties ||
              head.total !== overview.openBounties ||
              arcadeText !== `赏 ${overview.claimableBounties}/${overview.openBounties}`
            ) {
              openMismatch += 1;
            }
          }
        }
      }
    }
    expect(cells).toBe(62);
    expect(emptyCells).toBe(2);
    expect(allClaimedCells).toBe(8);
    expect(openCells).toBe(52);
    expect(zeroWordMismatch).toBe(0);
    expect(openMismatch).toBe(0);
  });
});

// =====================================================================================
// A15-6 · D5 部分：loot / eventEngine 无 player.gainExp，走 routeCultGain
// =====================================================================================

const mkExpEvent = (secs: number): EventDef => ({
  id: "ev_test_a15_exp",
  title: "测试",
  text: "",
  tags: ["general"],
  weight: 1,
  choices: [
    {
      label: "受",
      outcomes: [{ weight: 1, text: "得", effects: [{ type: "exp", secs }] }],
    },
  ],
});

const freshPlayer = (maxRealm: boolean): ReturnType<typeof usePlayerStore> => {
  setActivePinia(createPinia());
  resetApexCultRemainder();
  const player = usePlayerStore();
  player.initCharacter("A15 验证", { roots: [] } as never);
  track("events");
  player.major = maxRealm ? MAX_MAJOR : 3;
  player.sub = maxRealm ? SUB_LEVELS - 1 : 0;
  player.exp = gn(7);
  return player;
};

describe("不变量 A15-6：D5 部分收口——loot.afterWin 与 eventEngine 修为入口走 routeCultGain", () => {
  it("源码判据：两文件都 import routeCultGain、恰 1 次调用、无 player.gainExp(，实参就是 expFromSecs 的结果", () => {
    const loot = readSource("src/core/loot.ts");
    const eventEngine = readSource("src/core/eventEngine.ts");
    for (const [name, src] of [
      ["loot.ts", loot],
      ["eventEngine.ts", eventEngine],
    ] as const) {
      expect(src, `${name} import`).toContain(
        'import { routeCultGain } from "@/stores/apexCultivation";',
      );
      expect(src, `${name} 仍直接 player.gainExp`).not.toContain("player.gainExp(");
      expect(src, `${name} 仍直接 .gainExp(`).not.toMatch(/\.gainExp\(/);
      expect((src.match(/routeCultGain\(/g) ?? []).length, `${name} 调用次数`).toBe(1);
    }
    const flatLoot = loot.replace(/\s+/g, " ");
    const flatEvent = eventEngine.replace(/\s+/g, " ");
    expect(flatLoot).toContain(
      "const exp = expFromSecs(player.expReq, expSecs, player.cultPerSec, INSTANT_EXP_LAYER_CAP); routeCultGain(exp);",
    );
    expect(flatEvent).toContain(
      "const v = expFromSecs(player.expReq, effect.secs, player.cultPerSec, INSTANT_EXP_LAYER_CAP); routeCultGain(v);",
    );
  });

  it("eventEngine 8 格（secs 60/3600/1e6/1e9 × 非满/满级）：非满加 exp，满级 exp 不动、道源按议定比例入账", () => {
    let cells = 0;
    let maxCells = 0;
    let maxPositive = 0;
    let mismatch = 0;
    for (const secs of [60, 3600, 1e6, 1e9]) {
      for (const maxRealm of [false, true]) {
        const player = freshPlayer(maxRealm);
        const beforeExp = toNum(player.exp);
        const beforeDao = useEndgameStore().daoSource;
        const expReq = toNum(player.expReq);
        const v = expFromSecs(player.expReq, secs, player.cultPerSec, INSTANT_EXP_LAYER_CAP);
        const vNum = toNum(v);
        resolveEventChoice(mkExpEvent(secs), 0, 20);
        const afterExp = toNum(player.exp);
        const afterDao = useEndgameStore().daoSource;
        cells += 1;
        if (maxRealm) {
          maxCells += 1;
          const expectedDao = Math.floor((vNum / expReq) * APEX_CULT_TO_DAO_RATIO);
          if (afterExp !== beforeExp) mismatch += 1;
          if (afterDao - beforeDao !== expectedDao) mismatch += 1;
          if (expectedDao > 0) maxPositive += 1;
        } else {
          if (afterDao - beforeDao !== 0) mismatch += 1;
          expectRel(afterExp - beforeExp, vNum, 1e-9, `非满级 exp 增量 secs=${secs}`);
        }
      }
    }
    expect(cells).toBe(8);
    expect(maxCells).toBe(4);
    expect(maxPositive).toBe(3);
    expect(mismatch).toBe(0);
  });

  it("afterWin 16 格（4 模式 × 首领两态 × 非满/满级）：非满 exp 增量同源，满级 exp 不动", () => {
    const region = regionDef("qingyun")!;
    let cells = 0;
    let maxCells = 0;
    let mismatch = 0;
    for (const rewardMult of [1, 1.4, 1.9, 2.4]) {
      for (const isBoss of [false, true]) {
        for (const maxRealm of [false, true]) {
          const player = freshPlayer(maxRealm);
          expect(modOf(player.finalStats.mods, "doubleDropRate"), "双倍词条为 0").toBe(0);
          expect(modOf(player.finalStats.mods, "expGain"), "修为词条为 0").toBe(0);
          const beforeExp = toNum(player.exp);
          const beforeDao = useEndgameStore().daoSource;
          const expReq = toNum(player.expReq);
          const expSecs = BATTLE_EXP_SECS * rewardMult * (isBoss ? 4 : 1);
          const v = expFromSecs(player.expReq, expSecs, player.cultPerSec, INSTANT_EXP_LAYER_CAP);
          const vNum = toNum(v);
          afterWin(region, rewardMult, isBoss);
          const afterExp = toNum(player.exp);
          const afterDao = useEndgameStore().daoSource;
          cells += 1;
          if (maxRealm) {
            maxCells += 1;
            const expectedDao = Math.floor((vNum / expReq) * APEX_CULT_TO_DAO_RATIO);
            if (afterExp !== beforeExp) mismatch += 1;
            if (afterDao - beforeDao !== expectedDao) mismatch += 1;
          } else {
            if (afterDao - beforeDao !== 0) mismatch += 1;
            expectRel(
              afterExp - beforeExp,
              vNum,
              1e-9,
              `afterWin 非满级 exp 增量 m=${rewardMult} boss=${isBoss}`,
            );
          }
        }
      }
    }
    expect(cells).toBe(16);
    expect(maxCells).toBe(8);
    expect(mismatch).toBe(0);
  });

  it("满级 afterWin 150 连拍：exp 始终原地不动，余数累积恰好熔出 floor(150 × 每拍贡献) 枚道源", () => {
    const region = regionDef("qingyun")!;
    const player = freshPlayer(true);
    const beforeExp = toNum(player.exp);
    const beforeDao = useEndgameStore().daoSource;
    const expReq = toNum(player.expReq);
    const v = expFromSecs(player.expReq, BATTLE_EXP_SECS, player.cultPerSec, INSTANT_EXP_LAYER_CAP);
    const vNum = toNum(v);
    const K = 150;
    for (let i = 0; i < K; i += 1) afterWin(region, 1, false);
    const expectedDao = Math.floor(K * (vNum / expReq) * APEX_CULT_TO_DAO_RATIO);
    expect(toNum(player.exp)).toBe(beforeExp);
    expect(expectedDao, "150 拍确实足以熔出至少一枚 -> 断言非空转").toBeGreaterThanOrEqual(1);
    expect(useEndgameStore().daoSource - beforeDao).toBe(expectedDao);
  });
});

// =====================================================================================
// A15-7 · D5 边界：suppress 仍保留 player.gainExp；layeringAudit 基线 163
// =====================================================================================

describe("不变量 A15-7：D5 未收口的 suppress 边界与 layeringAudit 引用基线 165", () => {
  it("suppress.ts 恰 1 处 player.gainExp(expGain)，未 import routeCultGain（登记未证边界）", () => {
    const suppress = readSource("src/core/suppress.ts");
    expect(suppress).toContain("player.gainExp(expGain);");
    expect((suppress.match(/player\.gainExp\(/g) ?? []).length).toBe(1);
    expect(suppress).not.toContain("routeCultGain");
    expect(suppress).not.toContain("@/stores/apexCultivation");
    const layering = readSource("src/core/layeringAudit.spec.ts");
    expect(layering).toContain("suppress.ts 的第三处");
    expect(layering).toContain("loot.afterWin 与 eventEngine");
  });

  it("core 185 个模块按 layeringAudit 同正则重算引用处数 = 165，且基线常量已写 165", () => {
    const layering = readSource("src/core/layeringAudit.spec.ts");
    expect(layering).toContain("const CORE_STORE_SITES = 165;");
    const stateful = layering.slice(
      layering.indexOf("const STATEFUL_CORE = new Set<string>(["),
      layering.indexOf("]);", layering.indexOf("const STATEFUL_CORE = new Set<string>([")),
    );
    expect(stateful).toContain('"loot.ts"');
    expect(stateful).toContain('"eventEngine.ts"');
    expect(stateful).toContain('"suppress.ts"');
    const coreDir = join(ROOT, "src/core");
    const modules = readdirSync(coreDir).filter(
      (f) => f.endsWith(".ts") && !f.endsWith(".spec.ts"),
    );
    const re = /from\s+"@\/stores\/[A-Za-z]+"/g;
    let sites = 0;
    let modulesWithStore = 0;
    const perStore: Record<string, number> = {};
    for (const file of modules) {
      const hits = readFileSync(join(coreDir, file), "utf8").match(re) ?? [];
      if (hits.length > 0) modulesWithStore += 1;
      sites += hits.length;
      for (const hit of hits) {
        const store = hit.replace(/^.*@\/stores\//, "").replace(/"$/, "");
        perStore[store] = (perStore[store] ?? 0) + 1;
      }
    }
    expect(modules.length).toBeGreaterThanOrEqual(180);
    expect(modulesWithStore).toBeGreaterThanOrEqual(45);
    expect(sites).toBe(165);
    expect(perStore.apexCultivation).toBe(6);
    expect(perStore.player).toBeGreaterThan(30);
    // loot / eventEngine 的 store import 里各含 1 处 apexCultivation
    for (const file of ["loot.ts", "eventEngine.ts"]) {
      const src = readFileSync(join(coreDir, file), "utf8");
      expect((src.match(re) ?? []).filter((h) => h.includes("apexCultivation")).length).toBe(1);
    }
  });
});

// =====================================================================================
// A15-8 · A15 相关观测边界（B2）：只读 / 空货架空态的 0 / 0 与 0 秒换新
// =====================================================================================

describe("不变量 A15-8：B2 只读/空货架与普通空货架的零态口径", () => {
  it("源码判据：空货架零态文案与只读页不换架守卫都在", () => {
    const view = readSource("src/views/MarketView.vue");
    const marketStore = readSource("src/stores/market.ts");
    expect(view).toContain('score-label="可买"');
    expect(view).toContain(':score-suffix="`/ ${marketPulse.goodsTotal} 件`"');
    expect(view).toContain(
      ":meta=\"saveReader ? '只读' : `换货 ${formatCountdown(remainingSec)}`\"",
    );
    expect(view).toContain(': "一架未动"');
    expect(view).toContain("本页只读 —— 货架空着，回主标签页换货。");
    expect(view).toContain("货架空着 —— 时辰一到自会换新。");
    expect(view).toContain('title: "这一市暂无现成可做"');
    expect(view).toContain("detail: `下一架货在 ${formatCountdown(remainingSec.value)} 后换新`");
    expect(view).toContain(
      "const remainingSec = computed(() => marketRemainingSec(market.stockedAt, now.value));",
    );
    expect(view).toContain("market.sync(Date.now());");
    expect(marketStore).toContain("if (saveReader.value) return;");
  });

  it("5 持有态 × 5 时刻 = 25 格：空货架读数为 0 / 0、换货 00分00秒、一架未动与 0 秒换新", () => {
    const HOLDINGS: MarketHoldings[] = [
      { herbs: 0, ore: 0, pills: {}, bagTiers: [] },
      { herbs: 30, ore: 20, pills: { p_jvqidan: 3 }, bagTiers: [3, 4] },
      { herbs: 1000000, ore: 250000, pills: { p_jvqidan: 99 }, bagTiers: [1, 2, 3, 4, 5] },
      { herbs: 1, ore: 0, pills: {}, bagTiers: [] },
      { herbs: 0, ore: 0, pills: { p_jvqidan: 1 }, bagTiers: [5] },
    ];
    const NOW = [7_200_000, 7_200_001, 1_700_000_000_000, 1_800_000_000_000, 9_999_999_999_999];
    let cells = 0;
    let zeroMismatch = 0;
    let remainingMismatch = 0;
    let zeroSlashShapes = 0;
    let zeroSecondShapes = 0;
    for (const holdings of HOLDINGS) {
      for (const now of NOW) {
        const overview = marketOverview([], [], holdings, 0);
        const remaining = marketRemainingSec(0, now);
        cells += 1;
        if (
          overview.goodsTotal !== 0 ||
          overview.availableGoods !== 0 ||
          overview.openBounties !== 0 ||
          overview.claimableBounties !== 0 ||
          overview.autoClaimableBounties !== 0 ||
          overview.consignCount !== 0
        ) {
          zeroMismatch += 1;
        }
        if (remaining !== 0) remainingMismatch += 1;
        const head = `可买 ${overview.availableGoods} / ${overview.goodsTotal} 件`;
        const meta = `换货 ${formatCountdown(remaining)}`;
        const shelfDetail =
          overview.goodsTotal - overview.availableGoods > 0
            ? `已售罄 ${overview.goodsTotal - overview.availableGoods} 件`
            : "一架未动";
        const leadTitle = "这一市暂无现成可做";
        const leadDetail = `下一架货在 ${formatCountdown(remaining)} 后换新`;
        const shelfEmpty = "货架空着 —— 时辰一到自会换新。";
        if (head === "可买 0 / 0 件") zeroSlashShapes += 1;
        if (meta === "换货 00分00秒") zeroSecondShapes += 1;
        if (
          head !== "可买 0 / 0 件" ||
          meta !== "换货 00分00秒" ||
          shelfDetail !== "一架未动" ||
          leadTitle !== "这一市暂无现成可做" ||
          leadDetail !== "下一架货在 00分00秒 后换新" ||
          shelfEmpty !== "货架空着 —— 时辰一到自会换新。"
        ) {
          zeroMismatch += 1;
        }
      }
    }
    expect(cells).toBe(25);
    expect(zeroMismatch).toBe(0);
    expect(remainingMismatch).toBe(0);
    expect(zeroSlashShapes).toBe(25);
    expect(zeroSecondShapes).toBe(25);
    expect(formatCountdown(0)).toBe("00分00秒");
  });
});
