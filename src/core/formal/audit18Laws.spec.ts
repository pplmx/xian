/**
 * Formal verification of round-18 audit fixes (alchemy / cave / lifespan, A18 group)
 *
 * ## Source
 *
 * Round-18 audit D1~D3 fixed in `15116ae3`:
 *   D1 `HerbShopDialog` uses `top`; `BrewingDialog.openHerbShop` clears `detailId`
 *      before emitting `open-herb-shop`.
 *   D2 `BrewingDialog` keeps `detailId` + computed `detailRow` instead of a row
 *      snapshot.
 *   D3 `keptHerbOnFail(herb, skill, craftSalvage)` shared by `useBrewing` and
 *      `engineCraft`; floor association and [0, herb] clamp live in one function.
 *
 * B1/B2 are rechecked boundaries from `docs/verification/copy-vs-settlement.md`
 * §一百五十六~一百五十八, not new defects.
 *
 * ## Method
 *
 *   A18-1  D3: grid herb 0..600 (601) × skill {0..100, 78.26086956521738} (102) ×
 *          craftSalvage -1.5..2.0 step 0.05 (71) = 4,352,442 cells, calling the real
 *          `keptHerbOnFail`. Range/integer/clamp/divergences against the two old
 *          expressions. Actual recipe domain: 77 recipes × exp 0..40000 step 20
 *          (2001) × craftSalvage 0..1.4 step 0.05 (29) = 4,468,233 cells using real
 *          `recipeCraft` / `skillLevelFromExp` / `weightedSkill`. Real Pinia +
 *          real `useBrewing` + real `runCraft` on `p_xingchi` (herb 46, skill
 *          78.26086956521738, craftSalvage 0.6) aligns preview 31 with engine 31,
 *          while the old UI expression gives 32.
 *   A18-2  D2: 40-cell equivalent model (4 recipe herb counts × 5 initial herb
 *          states × 2 refill actions): old snapshot is stale in 16 cells; new
 *          `detailId`+computed gives fresh `shortHerb`/`shortText`. 8 real-Pinia
 *          `useBrewing` + `buyHerbs` cells confirm the stale old row and the fresh
 *          recomputed row. Source scan over 548 production files.
 *   A18-3  D1: 5-state/14-transition reachable liveness model for old and new
 *          flows: old has 1 state with detail+herb open where visual top != stack
 *          top; new has 0. Real `modalStack` calls confirm closeTopModal closes
 *          the stack top. 548 production-source scan of top/z/focus/clear wiring.
 *   A18-4  B1: real Pinia `craftPillBatch(id, -3/0/1)` still opens one furnace and
 *          consumes one batch; count=5 opens 5; UI only passes `PILL_BATCH=5`.
 *          548 production-source scan.
 *   A18-5  B2: 7 veins × 2 phases (no main / first investment) = 14 real-Pinia
 *          `veinCap` states (+1 no-stone gate): before first investment every cap
 *          is 30; after first investment that vein is main with cap 70 and the
 *          other six are 30. Card reads `veinCap` and prints `cap(v.id)`.
 *
 * ## Boundaries
 *
 *   - A18-1 grid is a finite grid (not all IEEE-754 doubles); actual-recipe domain
 *     fixes skill weights to the two derived sets + overrides and exp to 20-point
 *     steps, mod to 0.05 steps. No DOM; real Pinia fixtures use real store APIs
 *     but `useBrewing()` is outside a component setup (same as existing
 *     `useBrewing.spec`), which only emits a Vue lifecycle warning.
 *   - A18-2 model is a 4-recipe × 5-state × 2-action finite projection, not every
 *     herb count; real Pinia covers 8 cells. Vue templates are source-pinned, not
 *     mounted.
 *   - A18-3 model actions are restricted to visible-top transitions; DOM z-index
 *     tie-breaking is assumed from template order (herb dialog before BrewingDialog;
 *     detail BaseModal later inside BrewingDialog). Real modalStack covers stack
 *     order, not actual rendering.
 *   - B1/B2 are registered boundaries: `count<=1` behavior is unchanged B26; the
 *     no-main 30 cap is engine `capOf` semantics, not a promise of an eventual
 *     70 cap before investing. UI reachability and non-main cap are checked by
 *     source scan; no browser walk.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { weightedSkill } from "wanxiang-engine";
import { ROOT, isSourceFile, readSource, walkFiles } from "@/test/readSource";
import { resetPinia } from "@/test/specKit";
import { craftPillBatch, PILL_BATCH } from "@/core/pillService";
import { keptHerbOnFail, pillCraftCost, salvageRatio } from "@/core/pillCraftNumbers";
import { spentOf } from "@/core/engineCraft";
import { runCraft } from "@/core/engineCraft";
import { buyHerbs } from "@/core/herbMarketService";
import { craftability } from "@/core/craftability";
import { investVein, veinCap } from "@/core/veinService";
import { useBrewing } from "@/composables/useBrewing";
import { PILLS, pillDef } from "@/data/pills";
import { recipeCraft, skillLevelFromExp, SKILL_IDS } from "@/data/crafting";
import { VEINS } from "@/data/veins";
import {
  VEIN_BATCH,
  VEIN_MAIN_CAPACITY,
  VEIN_SIDE_CAP,
  VEIN_TOTAL_CAPACITY,
  VEIN_UNLOCK_MAJOR,
} from "@/data/constants";
import { EQUIPMENT_TEMPLATES } from "@/data/equipment";
import { useCultivationStore } from "@/stores/cultivation";
import { useDongfuStore } from "@/stores/dongfu";
import { useInventoryStore } from "@/stores/inventory";
import { useLoreStore } from "@/stores/lore";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { gn } from "@/utils/gnum";
import { RandomService } from "@/utils/random";
import { closeTopModal, pushModal, removeModal, type ModalEntry } from "@/ui/modalStack";

const codeWithoutComments = (source: string): string =>
  source
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "");

const productionSources = (): string[] => walkFiles(join(ROOT, "src"), isSourceFile);

const oldEngineExpression = (herb: number, skill: number, craftSalvage: number): number =>
  Math.min(herb, Math.floor(herb * salvageRatio(skill) * (1 + craftSalvage)));

const oldUiExpression = (herb: number, skill: number, craftSalvage: number): number =>
  Math.min(herb, Math.floor(herb * (salvageRatio(skill) * (1 + craftSalvage))));

beforeEach(() => {
  resetPinia();
});

afterEach(() => {
  resetPinia();
});

// =====================================================================================
// A18-1 · D3 keptHerbOnFail: range / floor / clamp / old-expression divergences
// =====================================================================================

describe("不变量 A18-1：D3 炸炉保料 keptHerbOnFail 同式、取整与夹取", () => {
  it("4,352,442 格网格：结果恒整数且在 [0, herb]，上夹 herb / 下夹 0；旧两式只差结合顺序", () => {
    const herbs = Array.from({ length: 601 }, (_, i) => i);
    const skills = [...Array.from({ length: 101 }, (_, i) => i), 78.26086956521738];
    const mods = Array.from({ length: 71 }, (_, i) => (i - 30) / 20);

    let cells = 0;
    let nonInteger = 0;
    let outOfRange = 0;
    let eqHerb = 0;
    let eqZero = 0;
    let oldEngineDiff = 0;
    let oldUiDiff = 0;
    let oldEngineUiDiff = 0;

    for (const herb of herbs) {
      for (const skill of skills) {
        for (const mod of mods) {
          cells += 1;
          const kept = keptHerbOnFail(herb, skill, mod);
          if (!Number.isInteger(kept)) nonInteger += 1;
          if (kept < 0 || kept > herb) outOfRange += 1;
          if (kept === herb) eqHerb += 1;
          if (kept === 0) eqZero += 1;
          const oldEngine = oldEngineExpression(herb, skill, mod);
          const oldUi = oldUiExpression(herb, skill, mod);
          if (kept !== oldEngine) oldEngineDiff += 1;
          if (kept !== oldUi) oldUiDiff += 1;
          if (oldEngine !== oldUi) oldEngineUiDiff += 1;
        }
      }
    }

    expect(cells).toBe(4352442);
    expect(nonInteger).toBe(0);
    expect(outOfRange).toBe(0);
    expect(eqHerb).toBe(415842);
    expect(eqZero).toBe(706505);
    expect(oldEngineDiff).toBe(612000);
    expect(oldUiDiff).toBe(612479);
    expect(oldEngineUiDiff).toBe(490);

    // Explicit boundaries: both directions of association-order divergence.
    expect(keptHerbOnFail(46, 78.26086956521738, 0.6)).toBe(31);
    expect(oldUiExpression(46, 78.26086956521738, 0.6)).toBe(32);
    expect(oldEngineExpression(46, 78.26086956521738, 0.6)).toBe(31);
    expect(keptHerbOnFail(25, 0, 0.4)).toBe(7);
    expect(oldUiExpression(25, 0, 0.4)).toBe(6);
    expect(keptHerbOnFail(576, 98.52216748768471, 1.4)).toBe(576);
    expect(keptHerbOnFail(46, 78.26086956521738, -1.35)).toBe(0);
    expect(oldEngineExpression(46, 78.26086956521738, -1.35)).toBe(-8);
    expect(oldUiExpression(46, 78.26086956521738, -1.35)).toBe(-7);
  });

  it("4,468,233 格实际配方域：77 配方 × exp 0..40000/20 × craftSalvage 0..1.4/0.05；新式与旧引擎式 0 分歧，与旧界面式 1,739 分歧", () => {
    const recipeDefs = PILLS.filter((p) => p.recipe !== undefined);
    expect(recipeDefs.length).toBe(77);

    const exps = Array.from({ length: 2001 }, (_, i) => i * 20);
    const levels = exps.map((e) => skillLevelFromExp(e));
    const mods = Array.from({ length: 29 }, (_, i) => i / 20);

    let cells = 0;
    let badRange = 0;
    let eqHerb = 0;
    let eqZero = 0;
    let oldEngineDiff = 0;
    let oldUiDiff = 0;

    for (const def of recipeDefs) {
      const herb = def.recipe!.herb;
      const skills = recipeCraft(def)!.skills as Record<string, number | undefined>;
      for (let ei = 0; ei < exps.length; ei += 1) {
        const skill = weightedSkill(skills, () => levels[ei]!);
        for (const mod of mods) {
          cells += 1;
          const kept = keptHerbOnFail(herb, skill, mod);
          if (!Number.isInteger(kept) || kept < 0 || kept > herb) badRange += 1;
          if (kept === herb) eqHerb += 1;
          if (kept === 0) eqZero += 1;
          if (kept !== oldEngineExpression(herb, skill, mod)) oldEngineDiff += 1;
          if (kept !== oldUiExpression(herb, skill, mod)) oldUiDiff += 1;
        }
      }
    }

    expect(cells).toBe(4468233);
    expect(badRange).toBe(0);
    expect(eqHerb).toBe(1089190);
    expect(eqZero).toBe(17);
    expect(oldEngineDiff).toBe(0);
    expect(oldUiDiff).toBe(1739);

    // A concrete actual-recipe divergence: p_huichun (6 herbs), exp=660 gives
    // skill 52.38095238095238, mod 0.4 -> new 2, old UI 3.
    const huichun = recipeDefs.find((def) => def.id === "p_huichun")!;
    const skill = weightedSkill(
      recipeCraft(huichun)!.skills as Record<string, number | undefined>,
      () => skillLevelFromExp(660),
    );
    expect(skill).toBe(52.38095238095238);
    expect(keptHerbOnFail(6, skill, 0.4)).toBe(2);
    expect(oldUiExpression(6, skill, 0.4)).toBe(3);
  });

  it("真 Pinia + 真 useBrewing + 真 runCraft：p_xingchi（46 草 / exp 2160 / 护料 0.6）预览 31 = 引擎保料 31，旧界面式仍 32", () => {
    const ID = "p_xingchi";
    const player = usePlayerStore();
    player.major = 10;

    const lore = useLoreStore();
    lore.addRecipeMastery(ID, 1);
    for (const mid of recipeCraft(pillDef(ID)!)!.materials) lore.advanceLore(mid, 3);
    // exp 2160 -> skill 78.26086956521739; the actual weighted value is 78.26086956521738.
    for (const skillId of SKILL_IDS) lore.addSkillExp(skillId, 2160);

    const inventory = useInventoryStore();
    const template = EQUIPMENT_TEMPLATES.find((t) => t.slot === "necklace")!;
    const added = inventory.addEquipment({
      uid: "a18-sal2-necklace",
      templateId: template.id,
      quality: "divine",
      tier: 1,
      level: 0,
      affixes: [{ id: "sal2", roll: 0 }],
    });
    expect(added).toBe(true);
    inventory.equip("a18-sal2-necklace", "necklace");
    useCultivationStore().addBuff("buff_dingxin", Date.now());

    const playerMods = player.finalStats.mods;
    const craftSalvage = playerMods.craftSalvage ?? 0;
    expect(craftSalvage).toBeCloseTo(0.6, 12);

    const able = craftability(ID)!;
    expect(able.skill).toBe(78.26086956521738);
    const cost = pillCraftCost(ID)!;
    expect(cost.herb).toBe(46);

    const { recipes } = useBrewing();
    const row = recipes.value.find((r) => r.def.id === ID)!;
    expect(row).toBeDefined();
    expect(row.keptHerb).toBe(31);
    expect(row.keptHerb).toBe(keptHerbOnFail(cost.herb, able.skill, craftSalvage));
    expect(oldUiExpression(cost.herb, able.skill, craftSalvage)).toBe(32);
    expect(oldEngineExpression(cost.herb, able.skill, craftSalvage)).toBe(31);

    const out = runCraft(ID, { pillId: ID, canPay: true }, new RandomService(() => 0.999999));
    expect(out.fired).toBe(true);
    expect(out.succeeded).toBe(false);
    const spent = spentOf(out, "herb") as number;
    const engineKept = cost.herb - spent;
    expect(engineKept).toBe(31);
    expect(engineKept).toBe(row.keptHerb);
    expect(spent).toBe(15);

    // Source: both production callers use the single helper; no duplicate formula.
    const numbersSource = readSource("src/core/pillCraftNumbers.ts");
    expect(numbersSource).toContain(
      "const kept = Math.floor(herb * salvageRatio(skill) * (1 + craftSalvage));",
    );
    expect(numbersSource).toContain("return Math.min(herb, Math.max(0, kept));");
    const useBrewingSource = readSource("src/composables/useBrewing.ts");
    expect(useBrewingSource).toContain("keptHerbOnFail(cost.herb, able.skill, craftSalvage)");
    expect(useBrewingSource).not.toContain(
      "Math.min(cost.herb, Math.floor(cost.herb * salvageFraction))",
    );
    const engineSource = readSource("src/core/engineCraft.ts");
    expect(engineSource).toContain("keptHerbOnFail(");
    expect(engineSource).not.toContain("salvageRatio");
    expect(engineSource).not.toContain("Math.floor(");

    const files = productionSources();
    expect(files.length).toBeGreaterThanOrEqual(500);
    let scanned = 0;
    const keptCalls: string[] = [];
    let oldUiLiteral = 0;
    let snapshotRef = 0;
    for (const file of files) {
      scanned += 1;
      const code = codeWithoutComments(readFileSync(file, "utf8"));
      const matches = code.match(/keptHerbOnFail\(/g) ?? [];
      if (matches.length > 0) keptCalls.push(`${file.slice(ROOT.length + 1)}:${matches.length}`);
      oldUiLiteral +=
        code.split("Math.min(cost.herb, Math.floor(cost.herb * salvageFraction))").length - 1;
      snapshotRef += code.split("ref<BrewRecipeRow").length - 1;
    }
    expect(scanned).toBe(files.length);
    expect(scanned).toBeGreaterThanOrEqual(500);
    expect(keptCalls.length).toBe(3);
    expect(keptCalls).toEqual(
      expect.arrayContaining([
        "src/core/pillCraftNumbers.ts:1",
        "src/composables/useBrewing.ts:1",
        "src/core/engineCraft.ts:1",
      ]),
    );
    expect(oldUiLiteral).toBe(0);
    expect(snapshotRef).toBe(0);
  });
});

// =====================================================================================
// A18-2 · D2 detailId + computed freshness
// =====================================================================================

describe("不变量 A18-2：D2 配方详情只存 detailId、行从当前 recipes 现读", () => {
  it("40 格模型：开详情→补草 16 格旧快照 stale；真 Pinia 8 格 row.shortHerb 由 true→false、shortText→null、旧行仍 true；548 源扫描", () => {
    // Equivalent model: four representative recipe herb counts × five initial herb
    // levels × two refill amounts.
    const costs = [4, 6, 46, 576];
    let modelCells = 0;
    let beforeShort = 0;
    let afterShort = 0;
    let oldStale = 0;
    for (const cost of costs) {
      const initials = new Set([0, Math.floor(cost / 2), cost - 1, cost, cost + 1]);
      for (const initial of initials) {
        for (const add of [1, cost]) {
          modelCells += 1;
          const before = initial < cost;
          const after = initial + add < cost;
          if (before) beforeShort += 1;
          if (after) afterShort += 1;
          // Old snapshot freezes `before`; fixed computed returns `after`.
          if (before !== after) oldStale += 1;
        }
      }
    }
    expect(modelCells).toBe(40);
    expect(beforeShort).toBe(24);
    expect(afterShort).toBe(8);
    expect(oldStale).toBe(16);

    // Real Pinia: four recipes × initial {0, cost-1} = 8 cells.
    const ids = ["p_jvqisan", "p_huichun", "p_xingchi", "p_kaitian"];
    let piniaCells = 0;
    for (const id of ids) {
      const cost = pillCraftCost(id)!;
      for (const initial of [0, cost.herb - 1]) {
        resetPinia();
        const lore = useLoreStore();
        lore.addRecipeMastery(id, 1);
        for (const mid of recipeCraft(pillDef(id)!)!.materials) lore.advanceLore(mid, 3);
        const resources = useResourcesStore();
        resources.addStone(gn(1e15));
        resources.grantHerbs(initial, cost.herbGrade);

        const { recipes } = useBrewing();
        const oldRow = recipes.value.find((r) => r.def.id === id)!;
        expect(oldRow.shortHerb).toBe(true);
        expect(oldRow.shortText).not.toBeNull();

        const bought = buyHerbs(cost.herbGrade, cost.herb);
        expect(bought.ok).toBe(true);

        const freshRow = recipes.value.find((r) => r.def.id === id)!;
        expect(freshRow).not.toBe(oldRow);
        expect(freshRow.shortHerb).toBe(false);
        expect(freshRow.shortText).toBeNull();
        expect(freshRow.shortStone).toBe(false);
        // The old row is a dead object: it still reports short after buying.
        expect(oldRow.shortHerb).toBe(true);
        expect(oldRow.shortText).not.toBeNull();
        piniaCells += 1;
      }
    }
    expect(piniaCells).toBe(8);

    const dialog = readSource("src/components/inventory/BrewingDialog.vue");
    expect(dialog).toContain("const detailId = ref<string | null>(null)");
    expect(dialog).toContain("const detailRow = computed(");
    expect(dialog).toContain(
      "detailId.value === null ? null : (recipeRows.value.get(detailId.value) ?? null)",
    );
    expect(dialog).toContain("detailId.value = row.def.id;");
    expect(dialog).toContain('detailId.value = null;\n  emit("open-herb-shop")');
    expect(dialog).not.toContain("ref<BrewRecipeRow");
    expect(dialog).not.toContain("detailRow.value = row");
    expect(dialog).toContain("const recipeRows = computed(() => new Map(recipes.value");
    expect(dialog.split(':disabled="detailRow.shortHerb || detailRow.shortStone"').length - 1).toBe(
      2,
    );
    expect(dialog).toContain("detailRow.shortText");
    expect(dialog).toContain("detailRow.keptHerb");

    const files = productionSources();
    expect(files.length).toBeGreaterThanOrEqual(500);
    let scanned = 0;
    let snapshotRef = 0;
    let detailIdDecl = 0;
    let detailRowComputed = 0;
    let rowLookup = 0;
    let detailClears = 0;
    for (const file of files) {
      scanned += 1;
      const code = codeWithoutComments(readFileSync(file, "utf8"));
      snapshotRef += code.split("ref<BrewRecipeRow").length - 1;
      detailIdDecl += code.split("const detailId = ref<string | null>(null)").length - 1;
      detailRowComputed += code.split("const detailRow = computed(").length - 1;
      rowLookup += code.split("recipeRows.value.get(detailId.value)").length - 1;
      detailClears += code.split("detailId.value = null;").length - 1;
    }
    expect(scanned).toBe(files.length);
    expect(scanned).toBeGreaterThanOrEqual(500);
    expect(snapshotRef).toBe(0);
    expect(detailIdDecl).toBe(1);
    expect(detailRowComputed).toBe(1);
    expect(rowLookup).toBe(1);
    expect(detailClears).toBe(5);
  });
});

// =====================================================================================
// A18-3 · D1 layering: HerbShopDialog top + openHerbShop clears detailId
// =====================================================================================

describe("不变量 A18-3：D1 灵草坊 top 层与打开前清 detailId", () => {
  it("5 状态 / 14 转移存活模型：旧流程有 1 态视觉顶层≠栈顶层（CDM），新流程 0；真 modalStack 验证关的是栈顶", () => {
    const initial = () => ({
      craftOpen: false,
      detailOpen: false,
      marketOpen: false,
      stack: [] as string[],
    });
    const clone = (s: ReturnType<typeof initial>) => ({ ...s, stack: [...s.stack] });

    type State = ReturnType<typeof initial>;
    function transition(s: State, action: string, mode: "old" | "new"): State | null {
      const t = clone(s);
      const top = () => t.stack[t.stack.length - 1] ?? "none";
      switch (action) {
        case "openCraft":
          if (s.craftOpen || s.marketOpen) return null;
          t.craftOpen = true;
          t.stack.push("list");
          return t;
        case "openHerbFromPage":
          if (s.craftOpen || s.detailOpen || s.marketOpen) return null;
          t.marketOpen = true;
          t.stack.push("herb");
          return t;
        case "openDetail":
          if (top() !== "list") return null;
          t.detailOpen = true;
          t.stack.push("detail");
          return t;
        case "openHerbFromDetail":
          if (top() !== "detail") return null;
          if (mode === "old") {
            t.marketOpen = true;
            t.stack.push("herb");
            return t;
          }
          t.detailOpen = false;
          t.stack = t.stack.filter((layer) => layer !== "detail");
          t.marketOpen = true;
          t.stack.push("herb");
          return t;
        case "craftOne":
        case "craftMany":
          if (top() !== "detail") return null;
          t.detailOpen = false;
          t.stack = t.stack.filter((layer) => layer !== "detail");
          return t;
        case "closeTop": {
          const k = top();
          if (k === "none") return null;
          t.stack.pop();
          if (k === "herb") t.marketOpen = false;
          else if (k === "detail") t.detailOpen = false;
          else if (k === "list") t.craftOpen = false;
          return t;
        }
        case "closeCraft":
          if (top() !== "list") return null;
          t.craftOpen = false;
          t.stack.pop();
          return t;
        case "closeHerb":
          if (top() !== "herb") return null;
          t.marketOpen = false;
          t.stack.pop();
          return t;
        case "closeDetail":
          if (top() !== "detail") return null;
          t.detailOpen = false;
          t.stack.pop();
          return t;
        default:
          return null;
      }
    }

    const actions = [
      "openCraft",
      "openHerbFromPage",
      "openDetail",
      "openHerbFromDetail",
      "craftOne",
      "craftMany",
      "closeTop",
      "closeCraft",
      "closeHerb",
      "closeDetail",
    ];
    const keyOf = (s: State) => JSON.stringify(s);
    function enumerate(mode: "old" | "new") {
      const start = initial();
      const seen = new Map([[keyOf(start), start]]);
      const queue = [start];
      let transitions = 0;
      while (queue.length > 0) {
        const cur = queue.shift()!;
        for (const action of actions) {
          const next = transition(cur, action, mode);
          if (!next) continue;
          transitions += 1;
          const k = keyOf(next);
          if (!seen.has(k)) {
            seen.set(k, next);
            queue.push(next);
          }
        }
      }
      return { states: [...seen.values()], transitions };
    }
    // Visual top on tie: detail BaseModal renders later (inside BrewingDialog,
    // after HerbShopDialog) so when both top modals are open detail is on top.
    const visualTop = (s: State): string => {
      if (s.detailOpen && s.marketOpen) return "detail";
      if (s.marketOpen) return "herb";
      if (s.detailOpen) return "detail";
      if (s.craftOpen) return "list";
      return "none";
    };
    const summarize = (mode: "old" | "new") => {
      const r = enumerate(mode);
      const mismatches = r.states.filter(
        (s) => visualTop(s) !== (s.stack.length ? s.stack[s.stack.length - 1] : "none"),
      );
      const both = r.states.filter((s) => s.detailOpen && s.marketOpen);
      return {
        states: r.states.length,
        transitions: r.transitions,
        mismatches: mismatches.length,
        both: both.length,
      };
    };
    expect(summarize("old")).toEqual({ states: 5, transitions: 14, mismatches: 1, both: 1 });
    expect(summarize("new")).toEqual({ states: 5, transitions: 14, mismatches: 0, both: 0 });

    // Real modalStack: old order pushes herb while detail stays open, so the
    // stack top is herb even though detail visually covers it; new order clears
    // detail before pushing herb and the stack top matches what is visible.
    const closed: string[] = [];
    const entries: ModalEntry[] = [];
    const makeEntry = (name: string): ModalEntry => {
      const entry: ModalEntry = {
        closable: true,
        close: () => {
          closed.push(name);
          removeModal(entry);
        },
      };
      entries.push(entry);
      return entry;
    };
    try {
      const list = makeEntry("list");
      const detail = makeEntry("detail");
      pushModal(list);
      pushModal(detail);
      const herbOld = makeEntry("herb-old");
      pushModal(herbOld);
      expect(closeTopModal()).toBe(true);
      expect(closed).toEqual(["herb-old"]);

      removeModal(detail);
      const herbNew = makeEntry("herb-new");
      pushModal(herbNew);
      expect(closeTopModal()).toBe(true);
      expect(closed).toEqual(["herb-old", "herb-new"]);
    } finally {
      for (const entry of entries) removeModal(entry);
    }

    const shop = readSource("src/components/inventory/HerbShopDialog.vue");
    expect(shop).toContain('<BaseModal :open="open" title="灵草坊" top @close="emit(\'close\')">');
    const dialog = readSource("src/components/inventory/BrewingDialog.vue");
    const listModal = dialog.match(/<BaseModal[^>]*title="开炉炼丹"[^>]*>/)?.[0] ?? "";
    expect(listModal.length).toBeGreaterThan(0);
    expect(listModal).not.toMatch(/\btop\b/);
    const detailModal = dialog.match(/<BaseModal[^>]*:open="detailRow !== null"[^>]*>/)?.[0] ?? "";
    expect(detailModal.length).toBeGreaterThan(0);
    expect(detailModal).toMatch(/\btop\b/);
    expect(dialog).toContain('@click="openHerbShop"');
    expect(dialog).toContain("function openHerbShop(): void {");
    expect(dialog).toContain('detailId.value = null;\n  emit("open-herb-shop")');
    const page = readSource("src/views/InventoryView.vue");
    expect(page).toContain('@open-herb-shop="marketOpen = true"');
    expect(page.indexOf("<HerbShopDialog")).toBeLessThan(page.indexOf("<BrewingDialog"));
    const base = readSource("src/components/common/BaseModal.vue");
    expect(base).toContain(":class=\"props.top ? 'z-60' : 'z-50'\"");
    expect(base).toContain("pushModal(entry)");
    const stack = readSource("src/ui/modalStack.ts");
    expect(stack).toContain("const top = activeModals[activeModals.length - 1];");
    expect(stack).toContain("if (!top?.closable) return false;");
    expect(stack).toContain("top.close();");

    const files = productionSources();
    expect(files.length).toBeGreaterThanOrEqual(500);
    let scanned = 0;
    let herbTop = 0;
    let zClass = 0;
    let openHerbFn = 0;
    let openHerbClick = 0;
    let herbEvent = 0;
    for (const file of files) {
      scanned += 1;
      const code = codeWithoutComments(readFileSync(file, "utf8"));
      herbTop += code.split('title="灵草坊" top').length - 1;
      zClass += code.split("props.top ? 'z-60' : 'z-50'").length - 1;
      openHerbFn += code.split("function openHerbShop()").length - 1;
      openHerbClick += code.split('@click="openHerbShop"').length - 1;
      herbEvent += code.split("open-herb-shop").length - 1;
    }
    expect(scanned).toBe(files.length);
    expect(scanned).toBeGreaterThanOrEqual(500);
    expect(herbTop).toBe(1);
    expect(zClass).toBe(1);
    expect(openHerbFn).toBe(1);
    expect(openHerbClick).toBe(1);
    expect(herbEvent).toBe(3);
  });
});

// =====================================================================================
// A18-4 · B1 recheck: craftPillBatch count <= 1 still opens one furnace
// =====================================================================================

describe("不变量 A18-4：B1 复核 craftPillBatch(count<=1) 仍开一炉（既有 B26 边界）", () => {
  it("真 Pinia：count -3 / 0 / 1 各开 1 炉并扣一份料；count 5 开 5 炉；UI 只传 PILL_BATCH=5", () => {
    expect(PILL_BATCH).toBe(5);
    const ID = "p_jvqisan";
    const cost = pillCraftCost(ID)!;
    expect(cost.herb).toBe(4);

    const setup = () => {
      resetPinia();
      const lore = useLoreStore();
      lore.addRecipeMastery(ID, 1);
      for (const mid of recipeCraft(pillDef(ID)!)!.materials) lore.advanceLore(mid, 3);
      const resources = useResourcesStore();
      resources.grantHerbs(100, cost.herbGrade);
      resources.addStone(gn(1e12));
      return resources;
    };

    let boundaryCells = 0;
    for (const count of [-3, 0, 1]) {
      const resources = setup();
      const before = resources.herbOf(cost.herbGrade);
      const out = craftPillBatch(ID, count);
      expect(out.rounds).toBe(1);
      expect(resources.herbOf(cost.herbGrade)).toBe(before - cost.herb);
      boundaryCells += 1;
    }
    expect(boundaryCells).toBe(3);

    const resources = setup();
    const before = resources.herbOf(cost.herbGrade);
    const out5 = craftPillBatch(ID, 5);
    expect(out5.rounds).toBe(5);
    expect(resources.herbOf(cost.herbGrade)).toBe(before - cost.herb * 5);

    const service = readSource("src/core/pillService.ts");
    expect(service).toContain("if (count <= 1) {\n    const first = craftPill(id);");
    const brew = readSource("src/composables/useBrewing.ts");
    expect(brew).toContain("craftPillBatch(id, PILL_BATCH)");

    const files = productionSources();
    expect(files.length).toBeGreaterThanOrEqual(500);
    let scanned = 0;
    let craftBatchCalls = 0;
    let useBatchCalls = 0;
    let countLeOne = 0;
    let uiBatchCall = 0;
    for (const file of files) {
      scanned += 1;
      const code = codeWithoutComments(readFileSync(file, "utf8"));
      craftBatchCalls += code.split("craftPillBatch(").length - 1;
      useBatchCalls += code.split("usePillBatch(").length - 1;
      countLeOne += code.split("if (count <= 1)").length - 1;
      uiBatchCall += code.split("craftPillBatch(id, PILL_BATCH)").length - 1;
    }
    expect(scanned).toBe(files.length);
    expect(scanned).toBeGreaterThanOrEqual(500);
    expect(craftBatchCalls).toBe(2);
    expect(useBatchCalls).toBe(2);
    expect(countLeOne).toBe(2);
    expect(uiBatchCall).toBe(1);
  });
});

// =====================================================================================
// A18-5 · B2 recheck: vein cap 30 before main selection, 70 once invested
// =====================================================================================

describe("不变量 A18-5：B2 复核未定主脉时单脉上限 30、首投后主脉 70（引擎既定规则）", () => {
  it("7 条脉 × 2 阶段 = 14 格真 Pinia + 1 格灵石不足不认主；卡片读 veinCap 而非另算", () => {
    expect(VEIN_UNLOCK_MAJOR).toBe(2);
    expect(VEIN_SIDE_CAP).toBe(30);
    expect(VEIN_MAIN_CAPACITY).toBe(70);
    expect(VEIN_TOTAL_CAPACITY).toBe(100);
    expect(VEINS.length).toBe(7);

    const ids = VEINS.map((v) => v.id);
    let phaseCells = 0;
    let beforeThirty = 0;
    let afterMainSeventy = 0;
    let afterSideThirty = 0;
    for (const target of ids) {
      resetPinia();
      const player = usePlayerStore();
      player.major = VEIN_UNLOCK_MAJOR;
      useResourcesStore().addStone(gn(1e12));
      const dongfu = useDongfuStore();
      expect(dongfu.veinMain).toBeNull();
      for (const id of ids) {
        expect(veinCap(id)).toBe(30);
        beforeThirty += 1;
      }
      expect(investVein(target)).toBe(true);
      expect(dongfu.veinMain).toBe(target);
      expect(veinCap(target)).toBe(70);
      afterMainSeventy += 1;
      for (const other of ids.filter((id) => id !== target)) {
        expect(veinCap(other)).toBe(30);
        afterSideThirty += 1;
      }
      phaseCells += 2;
    }
    expect(phaseCells).toBe(14);
    expect(beforeThirty).toBe(49);
    expect(afterMainSeventy).toBe(7);
    expect(afterSideThirty).toBe(42);

    // No-stone gate: a failed first investment must not set main or change cap.
    resetPinia();
    usePlayerStore().major = VEIN_UNLOCK_MAJOR;
    const gateDongfu = useDongfuStore();
    expect(investVein("gather")).toBe(false);
    expect(gateDongfu.veinMain).toBeNull();
    expect(veinCap("gather")).toBe(30);

    const card = readSource("src/components/dongfu/VeinInvestCard.vue");
    expect(card).toContain("function cap(veinId: VeinId): number {");
    expect(card).toContain("return veinCap(veinId);");
    expect(card).toContain("{{ currentLevel(v.id) }}/{{ cap(v.id) }}");
    expect(card).toContain("{{ VEIN_SIDE_CAP }} 点");
    expect(card).toContain("{{ VEIN_MAIN_CAPACITY }} 点");
    const service = readSource("src/core/veinService.ts");
    expect(service).toContain(
      "return veinCapOf(veinStateOf(dongfu.veinPoints, dongfu.veinMain), id);",
    );
    expect(VEIN_BATCH).toBe(5);

    const files = productionSources();
    expect(files.length).toBeGreaterThanOrEqual(500);
    let scanned = 0;
    let veinCapCount = 0;
    let cardCapCall = 0;
    for (const file of files) {
      scanned += 1;
      const code = codeWithoutComments(readFileSync(file, "utf8"));
      veinCapCount += code.split("veinCap(").length - 1;
      cardCapCall += code.split("cap(v.id)").length - 1;
    }
    expect(scanned).toBe(files.length);
    expect(scanned).toBeGreaterThanOrEqual(500);
    expect(veinCapCount).toBe(2);
    expect(cardCapCall).toBe(1);
  });
});
