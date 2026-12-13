/**
 * 试炼 · 首通读数与「门数」这件内容事实（D3）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * 试炼的数值面已经很密：`trialForecast.spec` 逐门比对预览与真打、
 * `property/trialResidual.spec` 守「重复通关不重复发赏」、`trialAxisTruth.spec`
 * 与 `trialDocListing.spec` 守锚点层级与手册、`trialUnlockBind` / `trialRouteBind` /
 * `trialGoalBind` / `trialItemBind` 守道途章法的四处绑定。它们量的是**机制**。
 *
 * 漏掉的是「试炼有几门」这件内容事实在**别处的几份副本**：
 *
 *   D3a  门印名录的 `aria-label` 写死「八场天道试炼」，而 `TRIALS` 已是十门
 *        （commit 64989ac9 补了 `chengxin` / `zhongmo` 两个端点）。读屏用户听到的
 *        场次与门印数对不上。
 *
 *   D3b  `core/apex` 的终局印记 hint 写「八门试炼与四程挑战书」——化神玩家在
 *        混沌道祖的印记里读到的是一个过时的数。
 *
 *   D3c  桌面档门印谱的 CSS 用 `nth-child(n + 5)` 把上分隔线清零，这是「八枚
 *        恰好一排」的写法；十枚时 `repeat(8)` 的第二行（第 9、10 枚）没有上分隔线，
 *        而同一份文件在手机四列与 200% 两列用的是「从第二行起都有线」的规则。
 *        这一条不是改数字就能修好的：**它把「当时正好八门」写进了版式**。
 *
 * ## 输入空间
 *
 * 门数 N ∈ {列数, 2×列数, 2×列数+2}（4~48 枚）× 三档断点（390 / 960+ / 200%）。
 * 性质：**首行无上分隔线、第二行起每一行都有**；行首无左分隔线、行内每格都有。
 * 这套规则与 N 无关 —— 内容增删时版式判据不该跟着红。
 *
 * ## 另外守一条内容轴
 *
 * 首通赏与门票的关系（`rewardDaoSource > entryCost`）是「押道源去打值不值」的
 * 唯一依据；门数、锚点层级、连战场数这些数据事实在增删内容时最容易漂。
 *
 * ## 已登记但未修的边界（见 property-tests.md）
 *
 * `stores/endgame.sanitize` 对 `trialRecords` 只校验 `clears` 是有限数，不校验
 * `bestRounds`：坏档 `{clears:1, bestRounds:"x"}` 会印出「最佳 NaN 回合」，
 * 且 `recordTrial` 的 `Math.min(NaN, rounds)` 永远修不回来。属坏档形状，
 * 本轮只登记（同口径见 F2 / F8 / F12 / F19）。
 */
import { describe, expect, it } from "vite-plus/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { TRIALS } from "@/data/endgame";
import { TRIAL_TOTAL } from "@/core/apex";

const PANEL = readFileSync(
  resolve(__dirname, "../../components/celestial/TrialPanel.vue"),
  "utf-8",
);
const APEX = readFileSync(resolve(__dirname, "../../core/apex.ts"), "utf-8");
const CSS = readFileSync(resolve(__dirname, "../../styles/pages/celestial.css"), "utf-8");

/** 中文数字只到 99 —— 试炼门数在这个量级内，够用且能读懂旧的「八」 */
const CN_DIGITS: Record<string, number> = {
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
};
function cnNumber(text: string): number | null {
  const m = text.match(/^([一二三四五六七八九十]+)/);
  if (!m) return null;
  const s = m[1]!;
  if (s === "十") return 10;
  const ten = s.indexOf("十");
  if (ten >= 0) {
    const head = s.slice(0, ten);
    const tail = s.slice(ten + 1);
    return (head ? CN_DIGITS[head]! : 1) * 10 + (tail ? CN_DIGITS[tail]! : 0);
  }
  return CN_DIGITS[s] ?? null;
}

describe("D3a · 门印名录的无障碍名与门数同源", () => {
  it("`aria-label` 不许写死门数：必须读 TRIALS.length", () => {
    const tag = PANEL.match(/<div[^>]*class="celestial-trial-roster"[^>]*>/s)?.[0];
    expect(tag, "找不到门印名录的开启标签 —— 判据要跟着改名").toBeDefined();
    const expr = (tag!.match(/:aria-label="([^"]*)"/) ?? tag!.match(/aria-label="([^"]*)"/))?.[1];
    expect(expr, "门印名录没有 aria-label").toBeDefined();
    /*
     * 允许两种写法：插值读数据（同源），或字面量门数与数据相等（会随内容增删变陈旧，
     * 但至少当下不撒谎）。旧写法「八场天道试炼」两种都不是 —— TRIALS 是十门。
     */
    const exprText = expr!;
    const derived = /TRIALS\.length/.test(exprText);
    const literal = cnNumber(exprText);
    if (!derived) {
      expect(
        literal,
        `aria-label「${expr}」写死了门数，而 TRIALS 有 ${TRIALS.length} 门 —— 读屏会听到错的场次`,
      ).toBe(TRIALS.length);
    }
    // 两种写法都必须说明这是天道试炼（判据不是只看数字）
    expect(exprText).toContain("天道试炼");
  });
});

describe("D3b · 终局印记的试炼门数不写死", () => {
  it("apex 的 trial 去处 hint 不带过时的门数", () => {
    const hint = APEX.match(/id: "trial",[\s\S]{0,200}?hint: "([^"]*)"/)?.[1];
    expect(hint, "找不到 apex 的试炼去处 hint").toBeDefined();
    /*
     * 不带数字最省事：这句要说的是「还有八门/十门可打」这件事，不是那个数本身。
     * 与第 352 轮「能不带数字就不带」同一条写法。
     */
    expect(hint, `hint「${hint}」里的门数会随内容增删变成假话`).not.toMatch(
      /[一二三四五六七八九十]+门试炼|门试炼[^。]*\d+\s*门|\d+\s*门试炼/,
    );
    expect(hint, "但必须仍然说清这是天道试炼").toContain("天道试炼");
  });
});

/* ---------- CSS 规则求值：把「门数 × 断点」当作输入空间 ---------- */

interface CssRule {
  media: string;
  selector: string;
  decls: string;
  order: number;
}

function extractRules(source: string): CssRule[] {
  const clean = source.replace(/\/\*[\s\S]*?\*\//g, "");
  const out: CssRule[] = [];
  let order = 0;
  const walk = (text: string, media: string): void => {
    let idx = 0;
    while (idx < text.length) {
      const open = text.indexOf("{", idx);
      if (open < 0) return;
      const selector = text.slice(idx, open).trim();
      let depth = 0;
      let end = open;
      for (let j = open; j < text.length; j += 1) {
        if (text[j] === "{") depth += 1;
        else if (text[j] === "}") {
          depth -= 1;
          if (depth === 0) {
            end = j;
            break;
          }
        }
      }
      const body = text.slice(open + 1, end);
      if (selector.startsWith("@media")) walk(body, selector);
      else if (selector.startsWith("@")) walk(body, media); // @layer / @supports 透传
      else out.push({ media, selector, decls: body, order: order++ });
      idx = end + 1;
    }
  };
  walk(clean, "");
  return out;
}

const RULES = extractRules(CSS);

function mediaMatches(media: string, width: number): boolean {
  if (!media) return true;
  const mins = [...media.matchAll(/min-width:\s*(\d+)px/g)].map((m) => Number(m[1]));
  const maxs = [...media.matchAll(/max-width:\s*(\d+)px/g)].map((m) => Number(m[1]));
  return mins.every((v) => width >= v) && maxs.every((v) => width <= v);
}

/** `nth-child(a n + b)` / `nth-child(n + b)` / `nth-child(-n + b)` 的匹配 */
function nthMatcher(expr: string): (index: number) => boolean {
  const e = expr.trim();
  const plain = Number(e);
  if (Number.isFinite(plain)) return (i) => i === plain;
  const m = e.match(/^([+-]?\d*)n(?:\s*([+-])\s*(\d+))?$/);
  if (!m) throw new Error(`不会解析 nth-child 表达式:${expr}`);
  const a = m[1] === "" ? 1 : m[1] === "-" ? -1 : m[1] === "+" ? 1 : Number(m[1]);
  const b = m[2] ? (m[2] === "-" ? -1 : 1) * Number(m[3]) : 0;
  return (i) => {
    const n = (i - b) / a;
    return Number.isInteger(n) && n >= 0;
  };
}

/** 某条规则是否命中「门印」的第 index 格（只看 .celestial-trial-seal，忽略 is-* 变体） */
function sealRuleMatches(selector: string, index: number): boolean {
  const sel = selector.replace(/\s+/g, "");
  if (sel.startsWith(".celestial-trial-seal::") || sel.includes(".is-")) return false;
  if (sel === ".celestial-trial-seal") return true;
  const nth = sel.match(/^\.celestial-trial-seal:nth-child\(([^)]+)\)$/);
  if (!nth) return false;
  return nthMatcher(nth[1]!)(index);
}

function declaration(decls: string, property: string): string | null {
  const m = decls.match(new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;]+)`));
  return m ? m[1]!.trim() : null;
}

/** 在某个视口宽度下求第 index 格（1 起）的 border-top / border-left */
function sealBorder(index: number, width: number): { top: number; left: number } {
  let top = 0;
  let left = 0;
  for (const rule of RULES) {
    if (!mediaMatches(rule.media, width)) continue;
    if (!sealRuleMatches(rule.selector, index)) continue;
    const t = declaration(rule.decls, "border-top");
    if (t !== null) top = Number.parseFloat(t) || 0;
    const l = declaration(rule.decls, "border-left");
    if (l !== null) left = Number.parseFloat(l) || 0;
  }
  return { top, left };
}

/** 门印谱在某个视口宽度下的列数（`grid-template-columns: repeat(N, …)`） */
function rosterColumns(width: number): number {
  let cols = 0;
  for (const rule of RULES) {
    if (!mediaMatches(rule.media, width)) continue;
    if (rule.selector.replace(/\s+/g, "") !== ".celestial-trial-roster") continue;
    const tpl = declaration(rule.decls, "grid-template-columns");
    if (!tpl) continue;
    const repeat = tpl.match(/repeat\(\s*(\d+)/);
    cols = repeat ? Number(repeat[1]) : tpl.split(/\s+/).length;
  }
  return cols;
}

describe("D3c · 门印谱分隔线：任意门数都得铺成「行与行分得开」", () => {
  it("目录与数据同源：TRIAL_TOTAL 就是 TRIALS.length", () => {
    expect(TRIAL_TOTAL).toBe(TRIALS.length);
    expect(TRIALS.length).toBeGreaterThan(0);
  });

  it("首行无上框、第二行起每行都有；行首无左框、行内每格都有（三档断点 × 多种门数）", () => {
    const breakpoints = [
      { name: "390 手机四列", width: 390 },
      { name: "1280 桌面", width: 1280 },
      { name: "200% 缩放两列", width: 250 },
    ];
    for (const bp of breakpoints) {
      const cols = rosterColumns(bp.width);
      expect(cols, `${bp.name}:取不到门印谱的列数`).toBeGreaterThan(1);
      for (const count of [cols, cols * 2, cols * 2 + 2]) {
        for (let i = 1; i <= count; i += 1) {
          const row = Math.ceil(i / cols);
          const border = sealBorder(i, bp.width);
          if (row === 1) {
            expect(border.top, `${bp.name} ${count} 门:首行第 ${i} 格不该有上分隔线`).toBe(0);
          } else {
            expect(
              border.top,
              `${bp.name} ${count} 门:第 ${row} 行第 ${i} 格与上一行之间没有分隔线 —— ` +
                `版式规则把「当时正好 ${cols} 门」写死了`,
            ).toBeGreaterThan(0);
          }
          const rowStart = (i - 1) % cols === 0;
          if (rowStart) {
            expect(border.left, `${bp.name} ${count} 门:行首第 ${i} 格不该有左分隔线`).toBe(0);
          } else {
            expect(border.left, `${bp.name} ${count} 门:行内第 ${i} 格缺左分隔线`).toBeGreaterThan(
              0,
            );
          }
        }
      }
    }
  });

  it("反差：这套求值器真的会看规则 —— 把门数写死的那一档会被点名", () => {
    /*
     * 把「首行分隔线」这条性质换到当前数据上反验：10 门、8 列时第 9 格属于第 2 行。
     * 只要第 9 格的上框为 0，上面那条判据就必然红 —— 这里直接把这两个事实对出来，
     * 防止哪天求值器变成恒真。
     */
    const cols = rosterColumns(1280);
    expect(cols).toBeGreaterThan(1);
    const row2First = cols + 1;
    expect(Math.ceil(row2First / cols)).toBe(2);
    expect(
      sealBorder(row2First, 1280).top,
      "第 2 行首格的上分隔线为 0 —— 与上一行糊在一起",
    ).toBeGreaterThan(0);
  });
});

describe("内容轴 · 首通赏与门票的关系", () => {
  it("门数、id、锚点层级互异；首通赏必须高于门票（押道源去打要值）", () => {
    const ids = new Set(TRIALS.map((t) => t.id));
    expect(ids.size, "试炼 id 有重复").toBe(TRIALS.length);
    expect(new Set(TRIALS.map((t) => t.name)).size, "试炼名有重复").toBe(TRIALS.length);
    expect(
      new Set(TRIALS.map((t) => t.anchorTier)).size,
      "两门试炼锚在同一层级 —— 那一层的玩家只有一种考法",
    ).toBe(TRIALS.length);

    for (const trial of TRIALS) {
      expect(trial.entryCost, `${trial.id}:门票必须为正`).toBeGreaterThan(0);
      expect(
        trial.rewardDaoSource,
        `${trial.id}:首通赏 ${trial.rewardDaoSource} 不高于门票 ${trial.entryCost} —— 打赢反而亏`,
      ).toBeGreaterThan(trial.entryCost);
      expect(trial.fights, `${trial.id}:连战场数必须为正`).toBeGreaterThan(0);
      expect(trial.escalation, `${trial.id}:逐场增强必须 > 1`).toBeGreaterThan(1);
      expect(trial.healBetweenPct, `${trial.id}:场间恢复必须在 0~1`).toBeGreaterThanOrEqual(0);
      expect(trial.healBetweenPct, `${trial.id}:场间恢复必须在 0~1`).toBeLessThanOrEqual(1);
      expect(trial.ruleText.length, `${trial.id}:规则行不许空`).toBeGreaterThan(0);
    }
  });
});
