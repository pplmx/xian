/**
 * 形式化验证 · 第二十三轮审计修复（道侣系统 BondDialog / daoluService，A23 组）
 *
 * 来源：`docs/verification/copy-vs-settlement.md` §一百六十七（第二十三轮 UI 同源审计）
 * 的 D23-1~D23-4；产品修复落在 `4d94ae12`。本文件只做形式化与登记，不修改任何产品源码。
 *
 * A23-1  D23-1 足迹/际遇常态门：
 *        BondDialog 外层 `section[data-bond-now]` 的 `v-if` 含
 *        `(!bond.fallen && !bond.departed && (latestFootprintLine || eventShort !== null))`，
 *        子节点 `data-bond-footprint` 为 `!herIntent && latestFootprintLine`、
 *        `data-bond-event-gap` 为 `eventShort !== null`。模型枚举 4 态
 *        （待决 / 常态 / 已殁 / 已离）× 4 组合（足迹空/非空 × 际遇 null/数值）= 16 格：
 *        旧门 `herIntent || pendingEvent || lastEventText` 在常态 4 格全假，新门在
 *        常态 3 格为真（足迹非空或际遇非 null）；待决态两门 4 格皆真；已殁/已离 8 格
 *        新门全假。真 Pinia + 真 `useBondOverview` 4 个 Witness 与模型一致。
 * A23-2  D23-2 离线首领胜不替玩家抽道侣待决：
 *        `clearRegionAndUnlockNext(regionId, bondOps = true)`；离线 `offline.ts`
 *        调用传 `false`，在线（`exploration.ts` 默认参数）仍为 `true`。
 *        受控真 Pinia：离线 2h 首领胜（`bossWins=1`、`cleared` 含 qingyun）时
 *        `pendingEventId` 仍 null、`intent.ripeness` 0.5 不变、`sparks` 仍空，
 *        机会点只走 `gainBondOpportunities` 6→8；同夹具在线默认调用抽到
 *        `pendingEventId="be_relic"`、ripeness 0.5→0.5+0.35/1.35、sparks=["omen"]；
 *        显式传 `false` 与离线同效。生产源（≥500 文件）去注释扫描
 *        `clearRegionAndUnlockNext(` 恰 3 处（声明 + 在线调用 + 离线调用）/ 2 文件。
 * A23-3  D23-3 预览与 aria 报钳后增量：
 *        fate/trust/accord=95 时真 Pinia `previewBondChoice("be_lead","accompany")`
 *        `outcome` = 8/19/4、`after` = 100/100/99，真 `advanceBond` 结果同 `after`；
 *        从真实 SFC 抽取的 `deltasOf` 报 `+5/+5/+4`，`eventChoiceLabel` aria 同值；
 *        `intentPreviews` 的 `after` 经 `clampPercent`，`intentChoiceLabel`/`deltasOf`
 *        同值。事件 7 事件 × 3 选项 × 2 起始三维 = 42 格 × 3 维 = 126 个增量读数，
 *        意图 3 回应 × 5 起始三维 = 15 格 × 3 维 = 45 个读数，逐格与
 *        `advanceBond`/`respondIntent` 真结算核对。
 * A23-4  D23-4 已殁/已离不再承诺下一阶：
 *        `fall()` / `part()` / `departed=true` 三态下 `nextGateHint()` 为 null，
 *        `advanceBond`/`chooseBondEvent`（及 `previewBondChoice`/`offerBondEvent`）拒；
 *        在世未至顶为对照非 null；模板「三衡」头、「共历」行、`meterAria` 在殁/离
 *        分支出「人已不在，此缘已尽」/「人已离去，此缘已止」/「此缘已止」，
 *        不再说「最高阶」。模板 4 态 × 2 文本槽 = 8 格，`meterAria`
 *        4 态 × 3 刻度 × 3 取值 = 36 格，运行期 3 终态 × 3 拒接 = 9 格。
 *
 * ## 定义域与未证边界
 *
 * - A23-1：模板只解析 SFC AST 并求值其 `v-if` 表达式（不挂载 DOM / 不执行渲染）；
 *   4 态模型为合法 Bond 值域中的代表状态，不枚举任意 Bond 坏档；4 组合是
 *   足迹/际遇两读数的布尔有效域，不是任意字符串内容。
 * - A23-2：战斗与随机源受控（`sampleWinRateRaw=0.5`、`resolveCombat` 恒胜、
 *   `rng.chance` 恒真、`rng.weighted` 取首项），只证「离线开关不触发道侣侧、
 *   在线默认触发」这条状态转移，不证战斗数值与事件权重本身；离线夹具固定
 *   qingyun 9 胜 + 2h + 洞府按默认 0 级，不枚举任意离线时长/区域。
 * - A23-3：SFC 函数经 TypeScript 语法树抽取函数声明后以 `ts.transpileModule`
 *   求值（不挂载组件、不算 DOM）；`playerLean` 固定为 null（无行为计数），
 *   事件网格 2 个起始三维（95/95/95 与 0/0/0）不枚举全 101³ 整数域；
 *   意图网格 5 个起始三维（95/95/95、0/0/0、100/100/100、50/50/50、99/99/99）
 *   不枚举任意 `responses` 历史。
 * - A23-4：`meterAria` 以抽取的 SFC 函数对 4 态 × 3 刻度 × 3 值求值；
 *   模板分支以 AST 条件求值 + 文本槽核对，不执行 DOM；`departed=true` 由夹具
 *   直接写入（与 `chooseBondEvent` 的 `leaves` 分支同一字段），不枚举所有离开路径。
 * - 本组在定义域内全部通过，**未发现新反例**；不变量编码为 A23-1~A23-4 共 4 条，
 *   计入清单 371 → 375（formal 文件 58 → 59）。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { parse as parseSfc } from "vue/compiler-sfc";
import { ROOT, isSourceFile, readSource, walkFiles } from "@/test/readSource";
import { resetPinia } from "@/test/specKit";
import { stripComments } from "@/test/stripComments";
import { gn } from "@/utils/gnum";
import { clampPercent } from "@/utils/unitRatio";
import { rng } from "@/utils/random";
import { EXPLORE_BATTLE_INTERVAL } from "@/data/constants";
import { BOND_EVENTS, bondEventDef, resolveChoice, type BondChoice } from "@/data/bondEvents";
import {
  respondTo,
  sparkDelta,
  type BondIntent,
  type IntentAftermath,
  type IntentResponse,
} from "@/data/bondIntent";
import { STAGE_NAMES, daoluDef } from "@/data/daolu";
import {
  advanceBond,
  chooseBondEvent,
  currentBond,
  fall,
  nextGateHint,
  offerBondEvent,
  part,
  previewBondChoice,
  respondIntent,
  type BondGateHint,
  type BondState,
} from "@/core/daoluService";
import { clearRegionAndUnlockNext, winsUntilRegionBoss } from "@/core/exploration";
import { settleOffline } from "@/core/offline";
import { useAdventureStore } from "@/stores/adventure";
import { useGameStore } from "@/stores/game";
import { usePlayerStore } from "@/stores/player";
import { useBondOverview } from "@/composables/useBondOverview";

// 受控战斗：离线首领胜分支需要真 settleOffline 走到 bossWins=1。
vi.mock("@/core/combat", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/core/combat")>();
  return {
    ...mod,
    sampleWinRateRaw: () => 0.5,
    resolveCombat: () => ({ win: true, log: [], rounds: 5, playerHpPct: 0.5 }),
  };
});

const DIALOG = "src/components/character/BondDialog.vue";
const prodFiles = (): string[] => walkFiles(join(ROOT, "src"), isSourceFile);
const strip = (rel: string): string => stripComments(readSource(rel));

let spies: Array<{ mockRestore: () => void }> = [];

beforeEach(() => {
  resetPinia();
  spies = [
    vi.spyOn(rng, "next").mockReturnValue(0.5),
    vi.spyOn(rng, "chance").mockReturnValue(true),
    vi.spyOn(rng, "int").mockImplementation(((a: number) => a) as never),
    vi.spyOn(rng, "float").mockImplementation(((a: number) => a) as never),
    vi.spyOn(rng, "pick").mockImplementation(((arr: readonly unknown[]) => arr[0]) as never),
    vi.spyOn(rng, "weighted").mockImplementation(((arr: readonly unknown[]) => arr[0]) as never),
  ];
});

afterEach(() => {
  for (const spy of spies) spy.mockRestore();
  vi.useRealTimers();
});

// =====================================================================================
// 共用夹具与 SFC / 模板抽取工具
// =====================================================================================

interface Triple {
  fate: number;
  trust: number;
  accord: number;
}

function seedBond(over: Partial<BondState> = {}) {
  resetPinia();
  const player = usePlayerStore();
  const base: BondState = {
    daoluId: "dl_qingli",
    stage: "confidant",
    fate: 60,
    trust: 60,
    accord: 60,
    shared: 24,
    metAt: 0,
    fallen: false,
    departed: false,
    doneEvents: [],
    pendingEventId: null,
    opportunities: 0,
    nextEventAt: 6,
    intentPending: false,
    intent: null,
    ...over,
  };
  player.setBond(base);
  return player;
}

const qiIntent = (over: Partial<BondIntent> = {}): BondIntent => ({
  daoluId: "dl_qingli",
  wish: "寻找十年前失踪的师尊",
  line: "她忽然停下:「往北那条路……我想去看看。」",
  ripeness: 1.2,
  sparks: ["shared"],
  raised: 0,
  responses: [],
  settled: false,
  ...over,
});

/** 取出 SFC 的全部 <script> 文本（两段式也合并）。 */
function scriptOf(vue: string): string {
  return [...vue.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1] ?? "").join("\n");
}

/** 只抽取指定顶层函数声明原文。 */
function extractFunctions(vue: string, names: readonly string[]): string {
  const script = scriptOf(vue);
  const sf = ts.createSourceFile(
    "BondDialog.ts",
    script,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const parts: string[] = [];
  for (const st of sf.statements) {
    if (!ts.isFunctionDeclaration(st)) continue;
    const nm = st.name?.text;
    if (nm && names.includes(nm)) parts.push(script.slice(st.getStart(sf), st.end));
  }
  return parts.join("\n");
}

/** 抽取名为 name 的 const 声明里第一个箭头函数原文。 */
function extractArrow(vue: string, name: string): string {
  const script = scriptOf(vue);
  const sf = ts.createSourceFile(
    "BondDialog.ts",
    script,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  let out = "";
  for (const st of sf.statements) {
    if (!ts.isVariableStatement(st)) continue;
    for (const decl of st.declarationList.declarations) {
      if (!ts.isIdentifier(decl.name) || decl.name.text !== name || !decl.initializer) continue;
      const find = (node: ts.Node): ts.ArrowFunction | null => {
        if (ts.isArrowFunction(node)) return node;
        let hit: ts.ArrowFunction | null = null;
        ts.forEachChild(node, (child) => {
          if (!hit) hit = find(child);
        });
        return hit;
      };
      const arrow = find(decl.initializer);
      if (arrow) out = script.slice(arrow.getStart(sf), arrow.end);
    }
  }
  return out;
}

const transpile = (code: string): string =>
  ts.transpileModule(code, {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None },
  }).outputText;

interface DeltaRow {
  key: string;
  label: string;
  value: string;
  tone: string;
}

interface PreviewLike {
  outcome: Triple;
  after: Triple;
  leaves: boolean;
  perishes: boolean;
  perilSafe: boolean | null;
}

interface DialogFns {
  deltasOf: (outcome: Triple, after?: Triple) => DeltaRow[];
  intentChoiceLabel: (label: string, preview: IntentAftermath, after: Triple) => string;
  eventChoiceLabel: (label: string, preview: PreviewLike | null) => string;
  meterAria: (label: string, value: number, key: "fate" | "trust" | "accord") => string;
}

function loadDialogFns(
  bond: { value: Triple | null },
  gateHint: { value: BondGateHint | null },
): DialogFns {
  const code = extractFunctions(readSource(DIALOG), [
    "signed",
    "deltaTone",
    "deltasOf",
    "intentPreviewNote",
    "intentChoiceLabel",
    "eventChoiceLabel",
    "meterAria",
  ]);
  expect(code, "BondDialog 里 7 个函数声明应全部抽取到").toContain("function meterAria(");
  const js = transpile(
    `function __build(bond, gateHint, clampPercent) {\n${code}\nreturn { deltasOf, intentChoiceLabel, eventChoiceLabel, meterAria };\n}`,
  );
  const build = new Function(`${js}\nreturn __build;`)() as unknown as (
    b: { value: Triple | null },
    g: { value: BondGateHint | null },
    c: (v: number) => number,
  ) => DialogFns;
  return build(bond, gateHint, clampPercent);
}

interface IntentPreviewRow {
  id: IntentResponse;
  label: string;
  preview: IntentAftermath;
  after: Triple;
}

function loadIntentPreviews(
  bondDef: { value: ReturnType<typeof daoluDef> | null },
  herIntent: { value: BondIntent | null },
  bond: { value: Triple | null },
): IntentPreviewRow[] {
  const arrow = extractArrow(readSource(DIALOG), "intentPreviews");
  expect(arrow, "intentPreviews 箭头函数应抽取到").toContain("clampPercent");
  const js = transpile(`const __fn = ${arrow};`);
  const choices: ReadonlyArray<{ id: IntentResponse; label: string }> = [
    { id: "accept", label: "与她同去" },
    { id: "refuse", label: "婉言谢绝" },
    { id: "ignore", label: "不作声" },
  ];
  const fn = new Function(
    "bondDef",
    "herIntent",
    "INTENT_CHOICES",
    "respondTo",
    "bond",
    "clampPercent",
    `${js}\nreturn __fn;`,
  ) as unknown as (
    d: { value: ReturnType<typeof daoluDef> | null },
    i: { value: BondIntent | null },
    c: ReadonlyArray<{ id: IntentResponse; label: string }>,
    r: typeof respondTo,
    b: { value: Triple | null },
    cp: (v: number) => number,
  ) => () => IntentPreviewRow[];
  return fn(bondDef, herIntent, choices, respondTo, bond, clampPercent)();
}

type TplProp = {
  type?: number;
  name?: string;
  exp?: { content?: string } | null;
  value?: string | { content?: string } | null;
};
type TplNode = {
  type?: number;
  tag?: string;
  props?: TplProp[];
  children?: TplNode[];
  content?: { content?: string } | string;
};

const templateAst = (): TplNode => {
  const parsed = parseSfc(readSource(DIALOG), { filename: "BondDialog.vue" });
  return parsed.descriptor.template?.ast as unknown as TplNode;
};

const hasAttr = (node: TplNode, name: string): boolean =>
  (node.props ?? []).some((p) => p.type === 6 && p.name === name);

const attr = (node: TplNode, name: string): string => {
  const p = (node.props ?? []).find((x) => x.type === 6 && x.name === name);
  if (!p) return "";
  if (typeof p.value === "string") return p.value;
  return p.value?.content ?? "";
};

const directive = (node: TplNode, name: string): string =>
  (node.props ?? []).find((p) => p.type === 7 && p.name === name)?.exp?.content ?? "";

const findAll = (node: TplNode, pred: (n: TplNode) => boolean, out: TplNode[] = []): TplNode[] => {
  if (pred(node)) out.push(node);
  for (const child of node.children ?? []) findAll(child, pred, out);
  return out;
};

const findOne = (node: TplNode, pred: (n: TplNode) => boolean): TplNode | undefined =>
  findAll(node, pred)[0];

function evalExpr<T = unknown>(expr: string, names: string[], args: unknown[]): T {
  const fn = new Function(...names, `return (${expr});`) as unknown as (...a: unknown[]) => T;
  return fn(...args);
}

function textOf(node: TplNode): string {
  let out = "";
  for (const child of node.children ?? []) {
    if (child.type === 2 && typeof child.content === "string") out += child.content;
    else if (child.type === 5 && child.content && typeof child.content === "object") {
      out += child.content.content ?? "";
    } else if (child.type === 1) out += textOf(child);
  }
  return out;
}

function norm(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

// =====================================================================================
// A23-1 · D23-1 足迹/际遇常态门
// =====================================================================================

describe("不变量 A23-1：D23-1 BondDialog 外层门覆盖常态足迹/际遇", () => {
  it("SFC AST：bond-now 条件含常态臂，足迹/际遇子门同源；4 态 × 4 组合 = 16 格模型旧门常态全假、新门 3 格真", () => {
    const ast = templateAst();
    const now = findOne(ast, (n) => n.type === 1 && hasAttr(n, "data-bond-now"));
    expect(now, "data-bond-now section 应存在").toBeDefined();
    const gate = directive(now!, "if");
    const normalized = norm(gate);
    expect(normalized).toContain(
      "(!bond.fallen && !bond.departed && (latestFootprintLine || eventShort !== null))",
    );
    expect(normalized).not.toBe("herIntent || pendingEvent || lastEventText");
    expect(normalized.startsWith("herIntent || pendingEvent || lastEventText ||")).toBe(true);

    const footprint = findOne(now!, (n) => n.type === 1 && hasAttr(n, "data-bond-footprint"));
    const gap = findOne(now!, (n) => n.type === 1 && hasAttr(n, "data-bond-event-gap"));
    expect(footprint, "data-bond-footprint 应存在").toBeDefined();
    expect(gap, "data-bond-event-gap 应存在").toBeDefined();
    expect(norm(directive(footprint!, "if"))).toBe("!herIntent && latestFootprintLine");
    expect(norm(directive(gap!, "if"))).toBe("eventShort !== null");

    const newGate = (ctx: {
      herIntent: boolean;
      pendingEvent: boolean;
      lastEventText: boolean;
      bond: { fallen: boolean; departed: boolean };
      latestFootprintLine: string;
      eventShort: number | null;
    }): boolean =>
      Boolean(
        evalExpr<unknown>(
          gate,
          [
            "herIntent",
            "pendingEvent",
            "lastEventText",
            "bond",
            "latestFootprintLine",
            "eventShort",
          ],
          [
            ctx.herIntent,
            ctx.pendingEvent,
            ctx.lastEventText,
            ctx.bond,
            ctx.latestFootprintLine,
            ctx.eventShort,
          ],
        ),
      );
    const oldGate = (herIntent: boolean, pendingEvent: boolean, lastEventText: boolean): boolean =>
      herIntent || pendingEvent || lastEventText;

    let cells = 0;
    let normalOldFalse = 0;
    let normalNewTrue = 0;
    let normalOldTrue = 0;
    let deadNewFalse = 0;
    let pendingBothTrue = 0;
    const states = ["pending", "normal", "fallen", "departed"] as const;
    const combos = [
      { foot: "", gap: null },
      { foot: "你又注意到她仍在留意「十年前失踪的师尊」这件事。", gap: null },
      { foot: "", gap: 6 },
      { foot: "你又注意到她仍在留意「十年前失踪的师尊」这件事。", gap: 0 },
    ] as const;
    for (const state of states) {
      for (const combo of combos) {
        const ctx = {
          herIntent: false,
          pendingEvent: state === "pending",
          lastEventText: false,
          bond: { fallen: state === "fallen", departed: state === "departed" },
          latestFootprintLine: combo.foot,
          eventShort: combo.gap,
        };
        const n = newGate(ctx);
        const o = oldGate(ctx.herIntent, ctx.pendingEvent, ctx.lastEventText);
        cells += 1;
        if (state === "normal") {
          if (!o) normalOldFalse += 1;
          if (n) normalNewTrue += 1;
          if (o) normalOldTrue += 1;
          expect(o, "旧门在常态必须恒假").toBe(false);
          expect(n).toBe(combo.foot !== "" || combo.gap !== null);
        }
        if (state === "fallen" || state === "departed") {
          if (!n) deadNewFalse += 1;
          expect(n, "殁/离新门恒假").toBe(false);
          expect(o).toBe(false);
        }
        if (state === "pending") {
          if (n && o) pendingBothTrue += 1;
          expect(n).toBe(true);
          expect(o).toBe(true);
        }
      }
    }
    expect(cells).toBe(16);
    expect(normalOldFalse).toBe(4);
    expect(normalNewTrue).toBe(3);
    expect(normalOldTrue).toBe(0);
    expect(deadNewFalse).toBe(8);
    expect(pendingBothTrue).toBe(4);
  });

  it("真 Pinia + 真 useBondOverview 4 个 Witness：常态足迹/际遇非空且旧门假、新门真；殁/离两值清空新门假", () => {
    const ast = templateAst();
    const now = findOne(ast, (n) => n.type === 1 && hasAttr(n, "data-bond-now"));
    const gate = directive(now!, "if");
    const evalGate = (ctx: {
      herIntent: boolean;
      pendingEvent: boolean;
      lastEventText: boolean;
      bond: { fallen: boolean; departed: boolean };
      latestFootprintLine: string;
      eventShort: number | null;
    }): boolean =>
      Boolean(
        evalExpr<unknown>(
          gate,
          [
            "herIntent",
            "pendingEvent",
            "lastEventText",
            "bond",
            "latestFootprintLine",
            "eventShort",
          ],
          [
            ctx.herIntent,
            ctx.pendingEvent,
            ctx.lastEventText,
            ctx.bond,
            ctx.latestFootprintLine,
            ctx.eventShort,
          ],
        ),
      );

    // 常态
    seedBond({
      stage: "confidant",
      opportunities: 0,
      nextEventAt: 6,
      pendingEventId: null,
      intentPending: false,
      intent: qiIntent({ ripeness: 1.2 }),
    });
    const ovNormal = useBondOverview();
    expect(ovNormal.latestFootprintLine.value).not.toBe("");
    expect(ovNormal.eventShort.value).toBe(6);
    expect(ovNormal.herIntent.value).toBeNull();
    expect(ovNormal.pendingEvent.value).toBeNull();
    const normalCtx = {
      herIntent: !!ovNormal.herIntent.value,
      pendingEvent: !!ovNormal.pendingEvent.value,
      lastEventText: false,
      bond: { fallen: false, departed: false },
      latestFootprintLine: ovNormal.latestFootprintLine.value,
      eventShort: ovNormal.eventShort.value,
    };
    expect(evalGate(normalCtx)).toBe(true);
    expect(normalCtx.herIntent || normalCtx.pendingEvent || normalCtx.lastEventText).toBe(false);

    // 待决态
    seedBond({
      stage: "confidant",
      opportunities: 6,
      nextEventAt: 6,
      pendingEventId: "be_lead",
      intentPending: false,
      intent: qiIntent({ ripeness: 1.2 }),
    });
    const ovPending = useBondOverview();
    expect(ovPending.pendingEvent.value?.id).toBe("be_lead");
    expect(ovPending.eventShort.value).toBeNull();
    expect(ovPending.herIntent.value).toBeNull();
    expect(
      evalGate({
        herIntent: !!ovPending.herIntent.value,
        pendingEvent: !!ovPending.pendingEvent.value,
        lastEventText: false,
        bond: { fallen: false, departed: false },
        latestFootprintLine: ovPending.latestFootprintLine.value,
        eventShort: ovPending.eventShort.value,
      }),
    ).toBe(true);

    // 已殁 / 已离
    for (const state of ["fallen", "departed"] as const) {
      seedBond({
        stage: "confidant",
        opportunities: 0,
        nextEventAt: 6,
        pendingEventId: null,
        intentPending: false,
        fallen: state === "fallen",
        departed: state === "departed",
        intent: qiIntent({ ripeness: 1.2 }),
      });
      const ov = useBondOverview();
      expect(ov.latestFootprintLine.value, `${state} 足迹读数为空`).toBe("");
      expect(ov.eventShort.value, `${state} 际遇读数为空`).toBeNull();
      expect(ov.herIntent.value).toBeNull();
      expect(ov.pendingEvent.value).toBeNull();
      expect(
        evalGate({
          herIntent: !!ov.herIntent.value,
          pendingEvent: !!ov.pendingEvent.value,
          lastEventText: false,
          bond: { fallen: state === "fallen", departed: state === "departed" },
          latestFootprintLine: ov.latestFootprintLine.value,
          eventShort: ov.eventShort.value,
        }),
      ).toBe(false);
    }
  });
});

// =====================================================================================
// A23-2 · D23-2 离线首领胜不抽道侣待决
// =====================================================================================

describe("不变量 A23-2：D23-2 离线首领胜不替玩家抽道侣待决，在线默认仍触发", () => {
  it("真 Pinia 受控离线 2h 首领胜：bossWins=1/cleared 含 qingyun，pendingEventId 仍 null、ripeness 0.5 不变、机会点 6→8", () => {
    const now = 1_800_000_000_000;
    vi.setSystemTime(now);
    const H = 3_600_000;
    const game = useGameStore();
    const player = usePlayerStore();
    const adv = useAdventureStore();
    game.markStarted();
    game.lastActiveAt = now - 2 * H;
    game.totalPlaySec = 123_456;
    player.initCharacter("formal23", { roots: [] } as never);
    player.major = 20;
    player.sub = 9;
    adv.addRegionWins("qingyun", 9);
    adv.setSession({
      regionId: "qingyun",
      mode: "normal",
      startedAt: game.lastActiveAt,
      endsAt: now,
      nextBattleAt: game.lastActiveAt + EXPLORE_BATTLE_INTERVAL * 1000,
      wins: 0,
      losses: 0,
      events: 0,
      stoneGain: gn(0),
      expGain: gn(0),
      itemGain: 0,
      wudaoGain: 0,
      dustGain: 0,
    });
    player.setBond({
      daoluId: "dl_qingli",
      stage: "confidant",
      fate: 60,
      trust: 60,
      accord: 60,
      shared: 24,
      metAt: 0,
      fallen: false,
      departed: false,
      doneEvents: [],
      pendingEventId: null,
      opportunities: 6,
      nextEventAt: 6,
      intentPending: false,
      intent: qiIntent({ ripeness: 0.5, sparks: [] }),
    });
    // 夹具前提：下一战即首领，且机会点已到门槛（在线会抽事件）
    expect(winsUntilRegionBoss(adv.winsIn("qingyun"), adv.cleared.includes("qingyun"))).toBe(1);
    const summary = settleOffline(now);
    expect(summary).not.toBeNull();
    expect(summary!.bossWins).toBe(1);
    expect(summary!.bossBattles).toBe(1);
    expect(adv.cleared).toContain("qingyun");
    const b = player.bond!;
    expect(b.pendingEventId, "离线不替玩家抽待决").toBeNull();
    expect(b.intent!.ripeness, "离线不推进意图发酵").toBeCloseTo(0.5, 10);
    expect(b.intent!.sparks, "离线不追加 omen").toEqual([]);
    expect(b.opportunities, "离线只补机会点 6→8").toBe(8);
    // 同一夹具在在线默认臂会抽待决（见下一条），说明这不是「池子空/门槛不到」
    expect(b.opportunities).toBeGreaterThanOrEqual(b.nextEventAt);
    expect(
      BOND_EVENTS.some(
        (e) =>
          e.triggers.includes("bossDefeated") &&
          !b.doneEvents.includes(e.id) &&
          ["met", "known", "together", "confidant", "pledged", "daolv"].indexOf(b.stage) >=
            e.minStageIndex,
      ),
    ).toBe(true);
  });

  it("在线默认 bondOps=true 仍 offerBondEvent(bossDefeated)/sparkIntent(omen)；显式 false 与离线同效（3 运行场景）", () => {
    // 在线默认
    const player = seedBond({
      stage: "confidant",
      opportunities: 6,
      nextEventAt: 6,
      pendingEventId: null,
      intentPending: false,
      intent: qiIntent({ ripeness: 0.5, sparks: [] }),
    });
    const adv = useAdventureStore();
    clearRegionAndUnlockNext("qingyun");
    expect(adv.cleared).toContain("qingyun");
    expect(player.bond!.pendingEventId).toBe("be_relic");
    expect(player.bond!.opportunities).toBe(7);
    const cautiousTemper = daoluDef("dl_qingli")!.temper;
    expect(player.bond!.intent!.ripeness).toBeCloseTo(0.5 + sparkDelta("omen", cautiousTemper), 10);
    expect(player.bond!.intent!.sparks).toEqual(["omen"]);

    // 显式 false
    const p2 = seedBond({
      stage: "confidant",
      opportunities: 6,
      nextEventAt: 6,
      pendingEventId: null,
      intentPending: false,
      intent: qiIntent({ ripeness: 0.5, sparks: [] }),
    });
    const adv2 = useAdventureStore();
    clearRegionAndUnlockNext("qingyun", false);
    expect(adv2.cleared).toContain("qingyun");
    expect(p2.bond!.pendingEventId).toBeNull();
    expect(p2.bond!.opportunities).toBe(6);
    expect(p2.bond!.intent!.ripeness).toBeCloseTo(0.5, 10);
    expect(p2.bond!.intent!.sparks).toEqual([]);
  });

  it("源码与全扫：签名 bondOps=true、offline 传 false、在线默认调用；生产源 ≥500 文件去注释恰 3 处 / 2 文件", () => {
    const exploration = strip("src/core/exploration.ts");
    const offline = strip("src/core/offline.ts");
    expect(exploration).toContain(
      "export function clearRegionAndUnlockNext(regionId: string, bondOps = true): void {",
    );
    expect(exploration).toContain("if (bondOps) {");
    expect(exploration).toContain("clearRegionAndUnlockNext(region.id);");
    expect(offline).toContain("clearRegionAndUnlockNext(region.id, false);");
    // 道侣副作用确在 if (bondOps) 块内：去除该块后函数体不再出现两处调用
    const fnStart = exploration.indexOf("export function clearRegionAndUnlockNext");
    expect(fnStart).toBeGreaterThanOrEqual(0);
    const open = exploration.indexOf("{", fnStart);
    let depth = 0;
    let fnEnd = -1;
    for (let i = open; i < exploration.length; i += 1) {
      if (exploration[i] === "{") depth += 1;
      else if (exploration[i] === "}") {
        depth -= 1;
        if (depth === 0) {
          fnEnd = i + 1;
          break;
        }
      }
    }
    expect(fnEnd).toBeGreaterThan(open);
    const body = exploration.slice(fnStart, fnEnd);
    const guardStart = body.indexOf("if (bondOps) {");
    const guardOpen = body.indexOf("{", guardStart);
    let gDepth = 0;
    let guardEnd = -1;
    for (let i = guardOpen; i < body.length; i += 1) {
      if (body[i] === "{") gDepth += 1;
      else if (body[i] === "}") {
        gDepth -= 1;
        if (gDepth === 0) {
          guardEnd = i + 1;
          break;
        }
      }
    }
    const guard = body.slice(guardStart, guardEnd);
    expect(guard).toContain('offerBondEvent("bossDefeated")');
    expect(guard).toContain('sparkIntent("omen")');
    const outside = body.slice(0, guardStart) + body.slice(guardEnd);
    expect(outside).not.toContain("offerBondEvent");
    expect(outside).not.toContain("sparkIntent");

    const files = prodFiles();
    expect(files.length).toBeGreaterThanOrEqual(500);
    const callFiles: string[] = [];
    let calls = 0;
    for (const abs of files) {
      const code = stripComments(readFileSync(abs, "utf8"));
      const hits = code.match(/clearRegionAndUnlockNext\(/g)?.length ?? 0;
      if (hits > 0) {
        calls += hits;
        callFiles.push(abs.slice(ROOT.length + 1));
      }
    }
    expect(calls).toBe(3);
    expect(callFiles.sort()).toEqual(["src/core/exploration.ts", "src/core/offline.ts"]);
  });
});

// =====================================================================================
// A23-3 · D23-3 预览与 aria 报钳后增量
// =====================================================================================

describe("不变量 A23-3：D23-3 预览与 aria 报钳后实际增量", () => {
  it("三维 95 时 true previewBondChoice be_lead/accompany outcome 8/19/4、after 100/100/99；真 advanceBond 同值；SFC deltasOf +5/+5/+4，aria 同值", () => {
    const def = daoluDef("dl_qingli")!;
    const ev = bondEventDef("be_lead")!;
    const ch = ev.choices.find((c) => c.id === "accompany")!;
    const pureOutcome = resolveChoice(def, ch, null);
    expect(pureOutcome.fate).toBe(8);
    expect(pureOutcome.trust).toBe(19);
    expect(pureOutcome.accord).toBe(4);

    seedBond({
      stage: "confidant",
      fate: 95,
      trust: 95,
      accord: 95,
      shared: 24,
      pendingEventId: "be_lead",
    });
    const preview = previewBondChoice("be_lead", "accompany");
    expect(preview).not.toBeNull();
    expect(preview!.outcome.fate).toBe(8);
    expect(preview!.outcome.trust).toBe(19);
    expect(preview!.outcome.accord).toBe(4);
    expect(preview!.after.fate).toBe(100);
    expect(preview!.after.trust).toBe(100);
    expect(preview!.after.accord).toBe(99);
    expect(preview!.after.shared).toBe(25);
    expect(preview!.after.stage).toBe("daolv");

    const next = advanceBond({
      fate: preview!.outcome.fate,
      trust: preview!.outcome.trust,
      accord: preview!.outcome.accord,
      shared: true,
    });
    expect(next).not.toBeNull();
    expect(next!.fate).toBe(100);
    expect(next!.trust).toBe(100);
    expect(next!.accord).toBe(99);
    expect(next!.fate).toBe(preview!.after.fate);
    expect(next!.trust).toBe(preview!.after.trust);
    expect(next!.accord).toBe(preview!.after.accord);
    expect(next!.shared).toBe(preview!.after.shared);

    const before: Triple = { fate: 95, trust: 95, accord: 95 };
    const fns = loadDialogFns({ value: before }, { value: null });
    const rows = fns.deltasOf(preview!.outcome, preview!.after);
    expect(rows.map((r) => r.key)).toEqual(["fate", "trust", "accord"]);
    expect(rows.map((r) => r.value)).toEqual(["+5", "+5", "+4"]);
    expect(rows.map((r) => r.tone)).toEqual(["is-up", "is-up", "is-up"]);
    // 与未见钳的裸增量对照：旧读法确会报 +8/+19/+4
    const rawRows = fns.deltasOf(preview!.outcome);
    expect(rawRows.map((r) => r.value)).toEqual(["+8", "+19", "+4"]);

    const aria = fns.eventChoiceLabel("陪她进去", preview);
    expect(aria).toBe("陪她进去。缘分+5，信任+5，契合+4。");
    for (const r of rows) expect(aria).toContain(r.value);
  });

  it("事件 7 事件 × 3 选项 × 2 起始三维 = 42 格（126 维）：preview.after = 真 advanceBond 结果 = deltasOf/aria 同值", () => {
    const choices: Array<{ evId: string; ch: BondChoice }> = BOND_EVENTS.flatMap((ev) =>
      ev.choices.map((ch) => ({ evId: ev.id, ch })),
    );
    expect(choices.length).toBe(21);
    const starts: Triple[] = [
      { fate: 95, trust: 95, accord: 95 },
      { fate: 0, trust: 0, accord: 0 },
    ];
    let cells = 0;
    let dimChecks = 0;
    let clampedCells = 0;
    let ariaChecks = 0;
    for (const start of starts) {
      for (const { evId, ch } of choices) {
        const before: Triple = { ...start };
        seedBond({
          stage: "confidant",
          fate: start.fate,
          trust: start.trust,
          accord: start.accord,
          shared: 24,
          pendingEventId: evId,
        });
        const preview = previewBondChoice(evId, ch.id);
        expect(preview, `${evId}/${ch.id} preview 应非空`).not.toBeNull();
        const p = preview!;
        // 1) 真 preview.after 与真 advanceBond（同一选项 outcome）逐维相等
        const player = usePlayerStore();
        const next = advanceBond({
          fate: p.outcome.fate,
          trust: p.outcome.trust,
          accord: p.outcome.accord,
          shared: true,
        });
        expect(next, `${evId}/${ch.id} advanceBond`).not.toBeNull();
        const after = player.bond!;
        expect(after.fate).toBe(p.after.fate);
        expect(after.trust).toBe(p.after.trust);
        expect(after.accord).toBe(p.after.accord);
        expect(after.shared).toBe(p.after.shared);

        // 2) 显示读数与 aria 都按 after − before
        const fns = loadDialogFns({ value: before }, { value: null });
        const rows = fns.deltasOf(p.outcome, p.after);
        const expected = (k: keyof Triple): number => p.after[k] - before[k];
        const signedText = (v: number): string => (v > 0 ? `+${v}` : `${v}`);
        expect(rows[0]!.value).toBe(signedText(expected("fate")));
        expect(rows[1]!.value).toBe(signedText(expected("trust")));
        expect(rows[2]!.value).toBe(signedText(expected("accord")));
        const aria = fns.eventChoiceLabel(ch.label, p);
        const m = /缘分([+-]?\d+)，信任([+-]?\d+)，契合([+-]?\d+)/.exec(aria);
        expect(m, `${evId}/${ch.id} aria 格式`).not.toBeNull();
        expect(m![1]).toBe(rows[0]!.value);
        expect(m![2]).toBe(rows[1]!.value);
        expect(m![3]).toBe(rows[2]!.value);
        ariaChecks += 1;

        if (
          p.after.fate !== before.fate + p.outcome.fate ||
          p.after.trust !== before.trust + p.outcome.trust ||
          p.after.accord !== before.accord + p.outcome.accord
        ) {
          clampedCells += 1;
        }
        cells += 1;
        dimChecks += 3;
      }
    }
    expect(cells).toBe(42);
    expect(dimChecks).toBe(126);
    expect(ariaChecks).toBe(42);
    expect(clampedCells).toBeGreaterThanOrEqual(20);
  });

  it("意图 3 回应 × 5 起始三维 = 15 格（45 维）：intentPreviews after 经 clampPercent，aria 同值，真 respondIntent 落库同值", () => {
    const def = daoluDef("dl_qingli")!;
    expect(def).toBeDefined();
    const starts: Triple[] = [
      { fate: 95, trust: 95, accord: 95 },
      { fate: 0, trust: 0, accord: 0 },
      { fate: 100, trust: 100, accord: 100 },
      { fate: 50, trust: 50, accord: 50 },
      { fate: 99, trust: 99, accord: 99 },
    ];
    const responses: Array<{ id: IntentResponse; label: string }> = [
      { id: "accept", label: "与她同去" },
      { id: "refuse", label: "婉言谢绝" },
      { id: "ignore", label: "不作声" },
    ];
    let cells = 0;
    let dimChecks = 0;
    let ariaChecks = 0;
    let clampedCells = 0;
    for (const start of starts) {
      for (const choice of responses) {
        const player = seedBond({
          stage: "together",
          fate: start.fate,
          trust: start.trust,
          accord: start.accord,
          shared: 4,
          pendingEventId: null,
          intentPending: true,
          intent: qiIntent({ ripeness: 0.9, responses: [] }),
        });
        const before: Triple = { ...start };
        const bondRef = { value: { ...start } };
        const defRef = { value: daoluDef("dl_qingli") };
        const intentRef = { value: player.bond!.intent! };
        const rows = loadIntentPreviews(defRef, intentRef, bondRef);
        expect(rows.length).toBe(3);
        const row = rows.find((r) => r.id === choice.id)!;
        expect(row, `${choice.id} 应在 intentPreviews`).toBeDefined();
        const pure = respondTo(def!, player.bond!.intent!, choice.id);
        expect(row.preview.fate).toBe(pure.fate);
        expect(row.preview.trust).toBe(pure.trust);
        expect(row.preview.accord).toBe(pure.accord);
        expect(row.after.fate).toBe(clampPercent(start.fate + pure.fate));
        expect(row.after.trust).toBe(clampPercent(start.trust + pure.trust));
        expect(row.after.accord).toBe(clampPercent(start.accord + pure.accord));
        // 真 respondIntent 落库（state 由同一份 intentPending/intent）
        const outcome = respondIntent(choice.id);
        expect(outcome, `${choice.id} respondIntent`).not.toBeNull();
        const afterStore = player.bond!;
        expect(afterStore.fate).toBe(row.after.fate);
        expect(afterStore.trust).toBe(row.after.trust);
        expect(afterStore.accord).toBe(row.after.accord);

        const fns = loadDialogFns({ value: before }, { value: null });
        const deltas = fns.deltasOf(row.preview, row.after);
        const exp = (k: keyof Triple): string => {
          const v = row.after[k] - start[k];
          return v > 0 ? `+${v}` : `${v}`;
        };
        expect(deltas.map((d) => d.value)).toEqual([exp("fate"), exp("trust"), exp("accord")]);
        const aria = fns.intentChoiceLabel(choice.label, row.preview, row.after);
        const m = /缘分([+-]?\d+)，信任([+-]?\d+)，契合([+-]?\d+)/.exec(aria);
        expect(m).not.toBeNull();
        expect(m![1]).toBe(deltas[0]!.value);
        expect(m![2]).toBe(deltas[1]!.value);
        expect(m![3]).toBe(deltas[2]!.value);
        if (
          row.after.fate !== start.fate + pure.fate ||
          row.after.trust !== start.trust + pure.trust ||
          row.after.accord !== start.accord + pure.accord
        ) {
          clampedCells += 1;
        }
        cells += 1;
        dimChecks += 3;
        ariaChecks += 1;
      }
    }
    expect(cells).toBe(15);
    expect(dimChecks).toBe(45);
    expect(ariaChecks).toBe(15);
    expect(clampedCells).toBeGreaterThanOrEqual(6);
  });

  it("源码与全扫：clampPercent 写入 intentPreviews.after、双路 deltasOf 传 after、aria 读 after；生产源 ≥500 文件去注释 deltasOf 恰 3 处", () => {
    const view = strip(DIALOG);
    expect(view).toContain("fate: clampPercent((now?.fate ?? 0) + preview.fate)");
    expect(view).toContain("trust: clampPercent((now?.trust ?? 0) + preview.trust)");
    expect(view).toContain("accord: clampPercent((now?.accord ?? 0) + preview.accord)");
    expect(view).toContain("deltasOf(p.preview.outcome, p.preview.after)");
    expect(view).toContain("deltasOf(r.preview, {");
    expect(view).toContain(':aria-label="eventChoiceLabel(p.choice.label, p.preview)"');
    expect(view).toContain(':aria-label="intentChoiceLabel(r.label, r.preview, r.after)"');
    expect(view).toContain(
      'const d = (k: "fate" | "trust" | "accord"): number => preview.after[k] - (now?.[k] ?? 0);',
    );
    expect(view).toContain(
      'const d = (k: "fate" | "trust" | "accord"): number => after[k] - (now?.[k] ?? 0);',
    );

    const files = prodFiles();
    expect(files.length).toBeGreaterThanOrEqual(500);
    let calls = 0;
    const callFiles: string[] = [];
    for (const abs of files) {
      const code = stripComments(readFileSync(abs, "utf8"));
      const hits = code.match(/deltasOf\(/g)?.length ?? 0;
      if (hits > 0) {
        calls += hits;
        callFiles.push(abs.slice(ROOT.length + 1));
      }
    }
    expect(calls).toBe(3);
    expect(callFiles).toEqual([DIALOG]);
  });
});

// =====================================================================================
// A23-4 · D23-4 已殁/已离不再承诺下一阶
// =====================================================================================

describe("不变量 A23-4：D23-4 已殁/已离后 nextGateHint 为 null，写入拒绝，文案改口", () => {
  it("fall()/part()/departed 三终态 × 3 拒接 API = 9 格：nextGateHint null、advanceBond/chooseBondEvent 拒绝；在世未至顶为对照", () => {
    // 在世对照：未至顶 nextGateHint 非空
    seedBond({
      stage: "confidant",
      fate: 70,
      trust: 70,
      accord: 70,
      shared: 30,
      pendingEventId: "be_lead",
    });
    expect(nextGateHint(), "在世未至顶应给出下一阶").not.toBeNull();
    expect(advanceBond({ trust: 5 })).not.toBeNull();

    let cells = 0;
    // 终态 1：fall()
    const pFall = seedBond({
      stage: "confidant",
      fate: 70,
      trust: 70,
      accord: 70,
      shared: 30,
      pendingEventId: "be_lead",
    });
    expect(nextGateHint()).not.toBeNull();
    fall();
    expect(pFall.bond!.fallen).toBe(true);
    expect(nextGateHint()).toBeNull();
    expect(advanceBond({ fate: 10 })).toBeNull();
    expect(chooseBondEvent("be_lead", "accompany")).toBeNull();
    expect(previewBondChoice("be_lead", "accompany")).toBeNull();
    expect(offerBondEvent("bossDefeated")).toBeNull();
    cells += 3;

    // 终态 2：part() → 关系清空
    seedBond({
      stage: "confidant",
      fate: 70,
      trust: 70,
      accord: 70,
      shared: 30,
      pendingEventId: "be_lead",
    });
    const rec = part();
    expect(rec).not.toBeNull();
    expect(currentBond()).toBeNull();
    expect(nextGateHint()).toBeNull();
    expect(advanceBond({ fate: 10 })).toBeNull();
    expect(chooseBondEvent("be_lead", "accompany")).toBeNull();
    cells += 3;

    // 终态 3：departed=true（事件 leave 后写同一字段）
    seedBond({
      stage: "confidant",
      fate: 70,
      trust: 70,
      accord: 70,
      shared: 30,
      departed: true,
      pendingEventId: "be_lead",
    });
    expect(nextGateHint()).toBeNull();
    expect(advanceBond({ fate: 10 })).toBeNull();
    expect(chooseBondEvent("be_lead", "accompany")).toBeNull();
    cells += 3;
    expect(cells).toBe(9);

    // 在世已至最高阶：nextGateHint 也为 null，但新门是「已至最高阶」不是殁/离
    seedBond({ stage: "daolv", fate: 100, trust: 100, accord: 100, shared: 40 });
    expect(nextGateHint()).toBeNull();
    expect(advanceBond({ fate: 1 })).not.toBeNull();
  });

  it("模板 AST 4 态 × 2 文本槽 = 8 格：殁/离分支印「此缘已尽/此缘已止」，不再说最高阶；meterAria 4 态 × 3 刻度 × 3 值 = 36 格", () => {
    const ast = templateAst();
    const nextNodes = findAll(ast, (n) => {
      if (n.type !== 1) return false;
      return attr(n, "class").split(/\s+/).includes("bond-meters__next");
    });
    expect(nextNodes.length).toBe(3);
    const shared = findOne(
      ast,
      (n) => n.type === 1 && attr(n, "class").split(/\s+/).includes("bond-shared"),
    );
    expect(shared, "bond-shared 应存在").toBeDefined();
    const sharedEms = (shared!.children ?? []).filter((n) => n.type === 1 && n.tag === "em");
    expect(sharedEms.length).toBe(3);

    type BranchCtx = {
      bond: { fallen: boolean; departed: boolean };
      gateHint: { stage: keyof typeof STAGE_NAMES; shortfall: { shared: number } } | null;
    };
    const branchAt = (nodes: TplNode[], ctx: BranchCtx): number => {
      for (let i = 0; i < nodes.length; i += 1) {
        const n = nodes[i]!;
        const expIf = directive(n, "if");
        const expElseIf = directive(n, "else-if");
        if (expIf && evalExpr<boolean>(expIf, ["bond", "gateHint"], [ctx.bond, ctx.gateHint]))
          return i;
        if (
          expElseIf &&
          evalExpr<boolean>(expElseIf, ["bond", "gateHint"], [ctx.bond, ctx.gateHint])
        )
          return i;
        if ((n.props ?? []).some((p) => p.type === 7 && p.name === "else")) return i;
      }
      return -1;
    };
    const states: Array<{ name: string; ctx: BranchCtx }> = [
      { name: "fallen", ctx: { bond: { fallen: true, departed: false }, gateHint: null } },
      { name: "departed", ctx: { bond: { fallen: false, departed: true }, gateHint: null } },
      { name: "aliveTop", ctx: { bond: { fallen: false, departed: false }, gateHint: null } },
      {
        name: "aliveGate",
        ctx: {
          bond: { fallen: false, departed: false },
          gateHint: { stage: "confidant", shortfall: { shared: 2 } },
        },
      },
    ];
    let slotChecks = 0;
    let cells = 0;
    for (const { ctx } of states) {
      const hi = branchAt(nextNodes, ctx);
      const si = branchAt(sharedEms, ctx);
      cells += 2;
      if (ctx.bond.fallen || ctx.bond.departed) {
        expect(hi, "殁/离走分支 1").toBe(1);
        const expr = textOf(nextNodes[1]!);
        const txt = evalExpr<string>(expr, ["bond"], [ctx.bond]);
        expect(txt).toBe(ctx.bond.fallen ? "人已不在，此缘已尽" : "人已离去，此缘已止");
        expect(txt).not.toContain("最高阶");
        expect(si, "共历行殁/离分支").toBe(1);
        expect(norm(textOf(sharedEms[1]!))).toBe("此缘已止");
        slotChecks += 2;
      } else if (ctx.gateHint === null) {
        expect(hi, "在世至顶走分支 2").toBe(2);
        expect(norm(textOf(nextNodes[2]!))).toBe("已至此世最高阶");
        expect(si, "共历行在世至顶分支").toBe(2);
        expect(norm(textOf(sharedEms[2]!))).toBe("此世已行至最高阶");
        slotChecks += 2;
      } else {
        expect(hi, "在世未至顶走分支 0").toBe(0);
        expect(norm(textOf(nextNodes[0]!))).toContain("下一阶 · ");
        expect(textOf(nextNodes[0]!)).toContain("STAGE_NAMES[gateHint.stage]");
        expect(si, "共历行在世未至顶分支").toBe(0);
        expect(textOf(sharedEms[0]!)).toContain("下一阶尚差");
        slotChecks += 2;
      }
    }
    expect(cells).toBe(8);
    expect(slotChecks).toBe(8);

    // 模板源码另外钉住两处静态文案与 gateHint 计算门
    const view = strip(DIALOG);
    expect(view).toContain("if (!b || b.fallen || b.departed) return null;");
    expect(view).toContain('"人已不在，此缘已尽"');
    expect(view).toContain('"人已离去，此缘已止"');
    expect(view).toContain("此缘已止");
    expect(view).toContain("此世已行至最高阶");

    // meterAria：4 态 × 3 刻度 × 3 值 = 36 格
    const labels: Array<{ label: string; key: "fate" | "trust" | "accord" }> = [
      { label: "缘分", key: "fate" },
      { label: "信任", key: "trust" },
      { label: "契合", key: "accord" },
    ];
    const values = [0, 70, 100];
    let ariaCells = 0;
    let ariaDeadNoTop = 0;
    for (const { name } of states) {
      const bondVal =
        name === "fallen"
          ? { fate: 70, trust: 70, accord: 70, fallen: true, departed: false }
          : name === "departed"
            ? { fate: 70, trust: 70, accord: 70, fallen: false, departed: true }
            : { fate: 70, trust: 70, accord: 70, fallen: false, departed: false };
      const gate: BondGateHint | null =
        name === "aliveGate"
          ? {
              stage: "confidant",
              lacking: ["共历太少"],
              target: { fate: 65, trust: 60, accord: 55, shared: 3 },
              shortfall: { fate: 0, trust: 0, accord: 15, shared: 2 },
            }
          : null;
      const fns = loadDialogFns({ value: bondVal }, { value: gate });
      for (const { label, key } of labels) {
        for (const value of values) {
          const text = fns.meterAria(label, value, key);
          ariaCells += 1;
          if (name === "fallen" || name === "departed") {
            expect(text).toBe(`${label} ${value}，此缘已止`);
            expect(text).not.toContain("最高阶");
            ariaDeadNoTop += 1;
          } else if (name === "aliveTop") {
            expect(text).toBe(`${label} ${value}，已至此世最高阶`);
          } else {
            const shortfall = gate!.shortfall[key];
            expect(text).toBe(
              shortfall > 0
                ? `${label} ${value}，距下一阶尚差 ${shortfall}`
                : `${label} ${value}，已够下一阶`,
            );
          }
        }
      }
    }
    expect(ariaCells).toBe(36);
    expect(ariaDeadNoTop).toBe(18);
  });
});
