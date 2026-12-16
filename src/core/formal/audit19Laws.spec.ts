/**
 * Formal verification of round-19 audit fixes (codex / divination / heartbeat, A19 group)
 *
 * ## Source
 *
 * `docs/verification/copy-vs-settlement.md` §一百六十三 records round-19 UI audit
 * D19-1~D19-4 and boundaries B19-1~B19-3, fixed in `d9f3643f`:
 *   D19-1  `RealmCodexView` renders `drawLines(reading)` reversed (top line = 上爻),
 *          so 泰 (上坤下乾) is drawn first line yin, last line yang.
 *   D19-2  `CODEX_CHAPTERS` classics/xiang/qimen descriptions and keywords no
 *          longer claim 残页 / 九星 / 天时; `atlasSearchResults` follows them.
 *   D19-3  `goAdventure` passes `world=<favoredWorldId>`;
 *          `AdventureView` onMounted reads `route.query.world`, calls `chooseMode`
 *          for a reachable region of that world, otherwise toasts 尚未行至.
 *   D19-4  `RealmCodexView` says 「命格之力取主星全量」「命盘随转世重排」;
 *          `fateMods` is the full-star merge, unchanged across 4 real linggen
 *          profiles × 12 lives.
 *   B19-1  `readingOfLines` rejects `changingAt` outside 1..6, non-integer, or
 *          duplicated; legal readings keep `changing = changingAt.length` and the
 *          flipped 之卦. `readingFromState` goes through the same guard.
 *   B19-2  `core/heartbeat` bumps once per engine tick; `activeDivination` reads
 *          `heartbeatSeq()` so an expired hexagram clears on the next 1s beat
 *          even when `game.totalPlaySec` (5s stamp) has not moved. Paused/not-started
 *          ticks return before `beatHeartbeat()`.
 *   B19-3  伤门 desc contains 「残血时按实际气血」 and `rules.playerStartHpPct = 0.85`;
 *          `withCarriedHp` is `min(startCap, carriedHpPct)` in every grid cell.
 *
 * ## Method
 *
 *   A19-1  64 HEXAGRAMS × 64 changing subsets = 4,096 cells of the real
 *          `readingOfLines` + `drawLines`: after reversal every row matches the
 *          top-to-bottom line and 动 marker; direct (unreversed) drawing mismatches
 *          4,032 cells / 56 base hexagrams; 8 symmetric hexagrams. 泰 (上坤下乾)
 *          first shown line yin, last shown line yang. 549 production sources scanned.
 *   A19-2  CODEX_CHAPTERS three chapters exact description/keyword sets; old words
 *          absent from navigation, atlas and data tables (CLASSICS/GATES/MANSIONS);
 *          real `atlasSearchResults` on 3 old words + 15 chapter description/keyword
 *          queries; 549 production sources scanned for old/new literals.
 *   A19-3  Real Pinia `canEnterRegion` / `suppressedRegions` model over 4 worlds ×
 *          5 unlock sets × 4 suppression sets = 80 cells: 20 cells have a
 *          reachable target region (first such region selected), 60 toast cells.
 *          28-day star cycle maps 7 days to each world. 549 sources scanned for the
 *          query wiring and absence of the old parameterless push.
 *   A19-4  4 real `rollLinggen` profiles (seeds 1/2/3/5: 天灵根 / 真灵根 / 变异灵根
 *          / 杂灵根) × 12 lives = 48 cells: 12 palaces, 14 unique stars, 13 mod keys,
 *          per-key value within 1e-12 of `mergeMods(STARS.mods)` (max diff
 *          6.938893903907228e-18), 39 palace layouts / 14 lords; 48 real-Pinia
 *          `player.fateMods` cells equal direct `fateMods(fateChart(fateSeed(...)))`.
 *          549 sources scanned for the two copy sentences.
 *   A19-5  Legal domain: 4 line vectors × 64 subsets = 256 cells all non-null,
 *          `changing = changingAt.length`, changingAt preserved, static changed null
 *          (4 cells), flipped 之卦 matches an independent reference (252 cells).
 *          Illegal domain: 280 cells all null — 40 single bad values × 4, 204
 *          invalid pairs (grid -1..7² minus valid distinct 1..6 pairs) × 4, 36
 *          multi-value arrays (duplicate/out-of-range/length 3/4/7) × 4; the old
 *          unvalidated transcription returns non-null on all 280. readingFromState
 *          spot cells [7] / [1,1,1] null, [1] → 升. 549 sources scanned.
 *   A19-6  Real engine + manually invoked interval callback: 3 ticks before
 *          started → 0 beats; 4 started ticks → +4; engine.pause() + 10 ticks → +0;
 *          engine.resume() + 1 tick → +1; totalPlaySec = 5s. Real Pinia
 *          activeDivination: expired + beatHeartbeat → null / mods {}; not-expired
 *          + beat stays active; expired without beat stays cached until
 *          totalPlaySec bumps. 549 sources scanned for wiring.
 *   A19-7  6 base rule shapes × 21 carriedHpPct values (0..1 / 0.05) = 126 cells of
 *          real `withCarriedHp`: 0 mismatches; 伤门 base 3 cap / 17 carried / 1 equal;
 *          0.4→0.4, 0.85→0.85, 1→0.85; gateRuleSummary = 「攻势 +15% · 以 85% 气血开战」.
 *          8 gates, only 伤门 carries playerStartHpPct. 549 sources scanned.
 *
 * ## Boundaries
 *
 *   - A19-1 validates the view's reverse expression delivered into template order,
 *     not a mounted Vue component; no DOM or CSS rendering is executed. It also
 *     does not enumerate lines outside the 8 real trigram vectors.
 *   - A19-2 is a finite 3-chapter / 3-old-word / 15-query check plus source text
 *     scan (comments stripped); it does not prove semantic relevance of a keyword,
 *     only that the old three words are absent from the three chapters and that
 *     the new description/keywords round-trip to the real `?tab=` route.
 *   - A19-3 model fixes `mortalWorld=null` (so `canEnterRegion` is exactly the
 *     `unlocked` list), 5 unlock sets and 4 suppression sets; it does not enumerate
 *     arbitrary route/lifecycle timing, does not mount AdventureView or execute
 *     `chooseMode` / DOM; `chooseMode`'s retreat guard is source-pinned only.
 *   - A19-4 uses 4 real generated linggen profiles × 12 lives, not all possible
 *     linggen; per-key tolerance is 1e-12 (observed max diff 6.94e-18), so "same
 *     value" is up to floating-point association, not bitwise JSON key order.
 *     Vue text rendering is source-pinned, not mounted.
 *   - A19-5 illegal pair grid is -1..7 × -1..7 (invalid pairs only) plus 9 multi
 *     arrays; it is not all JS numbers/strings/objects. `state.changing` is not
 *     validated by `readingFromState` (only `changingAt` is); the returned
 *     `changing` is derived from `changingAt.length`, and no production consumer
 *     reads `DivinationState.changing`. Legal `lines` domain is 4 vectors, not all
 *     2^6 bit vectors.
 *   - A19-6 ticks are driven by invoking the stubbed interval callback with a fake
 *     `Date.now`, not real wall-clock timing; it proves the beat call ordering and
 *     computed invalidation in this environment, not browser timer drift or
 *     visibilitychange behavior (covered by existing engineTick.spec).
 *   - A19-7 `withCarriedHp` grid covers 6 base shapes × 21 carried values; carried
 *     values outside [0,1] / non-finite are out of domain. Preview vs real fight
 *     call sites are source-pinned, not a full combat simulation.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { ROOT, isSourceFile, readSource, walkFiles } from "@/test/readSource";
import { resetPinia } from "@/test/specKit";
import { drawLines, readingFromState, readingOfLines } from "@/core/divination";
import { beatHeartbeat, heartbeatSeq } from "@/core/heartbeat";
import { setEnginePaused } from "@/core/enginePause";
import { engine } from "@/core/engine";
import { mergeMods } from "@/core/statsCalc";
import { fateChart, fateMods, fateSeed } from "@/core/fate";
import { gateRuleSummary } from "@/core/gateRuleText";
import { withCarriedHp } from "@/core/expedition";
import { favoredWorld, todayMansion } from "@/core/astronomy";
import { rollLinggen } from "@/core/linggenGen";
import { canEnterRegion } from "@/core/mortalWorldService";
import { RandomService, mulberry32 } from "@/utils/random";
import { HEXAGRAMS, TRIGRAMS, trigramOfLines } from "@/data/yijing";
import { CLASSICS } from "@/data/classics";
import { GATES, QIMEN_PALACE_COUNT } from "@/data/qimen";
import { MANSIONS } from "@/data/xiangxiu";
import { STARS, PALACES } from "@/data/ziwei";
import { REGIONS } from "@/data/regions";
import { WORLDS, worldDef, worldOf } from "@/data/realms";
import { CODEX_CHAPTERS } from "@/ui/navigation";
import { atlasSearchResults } from "@/ui/atlas";
import { usePlayerStore } from "@/stores/player";
import { useAdventureStore } from "@/stores/adventure";
import { useGameStore } from "@/stores/game";
import { useUiStore } from "@/stores/ui";
import { useDiagStore } from "@/stores/diag";
import type { LinggenProfile, WorldId } from "@/types";

const codeWithoutComments = (source: string): string =>
  source
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "");

const productionSources = (): string[] => walkFiles(join(ROOT, "src"), isSourceFile);

const readProduction = (): { files: number; code: Map<string, string> } => {
  const files = productionSources();
  const code = new Map<string, string>();
  for (const file of files) {
    code.set(file.slice(ROOT.length + 1), codeWithoutComments(readFileSync(file, "utf8")));
  }
  return { files: files.length, code };
};

const countIn = (code: Map<string, string>, literal: string): number => {
  let total = 0;
  for (const source of code.values()) total += source.split(literal).length - 1;
  return total;
};

const countFile = (code: Map<string, string>, path: string, literal: string): number =>
  (code.get(path) ?? "").split(literal).length - 1;

const allSubsets = (): number[][] => {
  const subsets: number[][] = [];
  for (let mask = 0; mask < 64; mask += 1) {
    const subset: number[] = [];
    for (let i = 0; i < 6; i += 1) if (mask & (1 << i)) subset.push(i + 1);
    subsets.push(subset);
  }
  return subsets;
};

const trigramOf = (lines: [number, number, number]) => trigramOfLines(lines);

const oldReading = (
  lines: number[],
  changingAt: number[],
): { hexagramName: string; changedName: string | null; changing: number } | null => {
  const lower = trigramOf([lines[0]!, lines[1]!, lines[2]!]);
  const upper = trigramOf([lines[3]!, lines[4]!, lines[5]!]);
  if (!lower || !upper) return null;
  const hexagram = HEXAGRAMS.find((x) => x.upper === upper.id && x.lower === lower.id);
  if (!hexagram) return null;
  let changedName: string | null = null;
  if (changingAt.length > 0) {
    const flipped = lines.map((v, i) => (changingAt.includes(i + 1) ? (v ? 0 : 1) : v));
    const cl = trigramOf([flipped[0]!, flipped[1]!, flipped[2]!]);
    const cu = trigramOf([flipped[3]!, flipped[4]!, flipped[5]!]);
    if (cl && cu) {
      changedName = HEXAGRAMS.find((x) => x.upper === cu.id && x.lower === cl.id)?.name ?? null;
    }
  }
  return { hexagramName: hexagram.name, changedName, changing: changingAt.length };
};

const makeDivination = (now: number, expiresAt: number) => ({
  hexagram: "乾",
  upper: "qian" as const,
  lower: "qian" as const,
  changed: null,
  changing: 0,
  changingAt: [] as number[],
  lines: [1, 1, 1, 1, 1, 1],
  castAt: now,
  expiresAt,
});

beforeEach(() => {
  resetPinia();
});

afterEach(() => {
  resetPinia();
  setEnginePaused(false);
});

// =====================================================================================
// A19-1 · D19-1 drawLines bottom-up contract + view reversal
// =====================================================================================

describe("不变量 A19-1：D19-1 卦画自下而上、视图翻转后首行上爻", () => {
  it("64 卦 × 64 动爻组合 = 4,096 格：翻转后逐行与实爻/动标记一致，直画 4,032 格错位；泰首阴末阳；549 源扫描", () => {
    const subsets = allSubsets();
    expect(HEXAGRAMS.length).toBe(64);
    expect(new Set(HEXAGRAMS.map((x) => x.name)).size).toBe(64);
    expect(TRIGRAMS.length).toBe(8);

    let cells = 0;
    let newMismatch = 0;
    let oldMismatch = 0;
    let oldBaseMismatch = 0;
    let symmetricHexagrams = 0;

    for (const hex of HEXAGRAMS) {
      const lower = TRIGRAMS.find((t) => t.id === hex.lower)!;
      const upper = TRIGRAMS.find((t) => t.id === hex.upper)!;
      const lines = [...lower.lines, ...upper.lines];
      const baseReading = readingOfLines(lines, []);
      expect(baseReading).not.toBeNull();
      expect(baseReading!.hexagram.name).toBe(hex.name);
      expect(baseReading!.upper.id).toBe(hex.upper);
      expect(baseReading!.lower.id).toBe(hex.lower);

      const baseDrawn = drawLines(baseReading!);
      let baseBad = false;
      for (let i = 0; i < 6; i += 1) {
        const topDown = lines[5 - i] ? "▬▬▬" : "▬ ▬";
        if (baseDrawn[i] !== topDown) baseBad = true;
      }
      if (baseBad) oldBaseMismatch += 1;
      if (lines.every((value, i) => value === lines[5 - i])) symmetricHexagrams += 1;

      for (const subset of subsets) {
        cells += 1;
        const reading = readingOfLines(lines, subset);
        expect(reading).not.toBeNull();
        const bottomUp = drawLines(reading!);
        const shown = [...bottomUp].reverse();
        let newBad = false;
        let oldBad = false;
        for (let i = 0; i < 6; i += 1) {
          const bottomIndex = 5 - i;
          const bar = lines[bottomIndex] ? "▬▬▬" : "▬ ▬";
          const expected = subset.includes(bottomIndex + 1) ? `${bar} ○ 动` : bar;
          if (shown[i] !== expected) newBad = true;
          if (bottomUp[i] !== expected) oldBad = true;
        }
        if (newBad) newMismatch += 1;
        if (oldBad) oldMismatch += 1;
      }
    }

    expect(cells).toBe(4096);
    expect(newMismatch).toBe(0);
    expect(oldMismatch).toBe(4032);
    expect(oldBaseMismatch).toBe(56);
    expect(symmetricHexagrams).toBe(8);
    // Of the 64 changing subsets only 8 are inversion-symmetric.
    let symmetricSubsets = 0;
    for (const subset of subsets) {
      const set = new Set(subset);
      if (subset.every((at) => set.has(7 - at))) symmetricSubsets += 1;
    }
    expect(symmetricSubsets).toBe(8);

    const tai = readingOfLines([1, 1, 1, 0, 0, 0], [])!;
    expect(tai.hexagram.name).toBe("泰");
    expect(tai.upper.name).toBe("坤");
    expect(tai.lower.name).toBe("乾");
    expect(tai.upper.symbol).toBe("☷");
    expect(tai.lower.symbol).toBe("☰");
    const bottomUp = drawLines(tai);
    expect(bottomUp[0]).toBe("▬▬▬");
    expect(bottomUp[5]).toBe("▬ ▬");
    const shown = [...bottomUp].reverse();
    expect(shown[0]).toContain("▬ ▬");
    expect(shown[5]).toContain("▬▬▬");

    const view = readSource("src/views/RealmCodexView.vue");
    expect(view).toContain("[...drawLines(currentReading.value)].reverse()");
    expect(view).toContain('v-for="(bar, i) in drawnLines"');
    expect(view).not.toContain("column-reverse");

    const { files, code } = readProduction();
    expect(files).toBeGreaterThanOrEqual(500);
    expect(files).toBe(549);
    expect(countIn(code, "drawLines(")).toBe(2);
    expect(countIn(code, "[...drawLines(currentReading.value)].reverse()")).toBe(1);
    expect(countIn(code, 'v-for="(bar, i) in drawnLines"')).toBe(1);
    expect(countIn(code, "column-reverse")).toBe(0);
  });
});

// =====================================================================================
// A19-2 · D19-2 CODEX_CHAPTERS copy + atlasSearchResults old/new words
// =====================================================================================

describe("不变量 A19-2：D19-2 分册说明与册内内容同源、旧词空新词命中", () => {
  it("3 分册描述/关键词精确；旧三词在导航/图册/数据表缺席；寻册 3 旧词 + 15 新词；549 源扫描", () => {
    const chapter = (id: string) => CODEX_CHAPTERS.find((c) => c.id === id)!;
    const classics = chapter("classics");
    const xiang = chapter("xiang");
    const qimen = chapter("qimen");

    expect(classics.description).toBe("境界原典与出处");
    expect([...classics.keywords]).toEqual(["典籍", "原典", "出处", "古籍"]);
    expect(xiang.description).toBe("值日之宿与所利界域");
    expect([...xiang.keywords]).toEqual(["星象", "值日", "星图", "所利"]);
    expect(qimen.description).toBe("八门、九宫与择门");
    expect([...qimen.keywords]).toEqual(["奇门", "八门", "九宫", "择门"]);

    for (const ch of [classics, xiang, qimen]) {
      const haystack = `${ch.label} ${ch.description} ${ch.keywords.join(" ")}`;
      for (const oldWord of ["残页", "九星", "天时"]) {
        expect(haystack).not.toContain(oldWord);
      }
    }

    const dataText = JSON.stringify({ CLASSICS, GATES, MANSIONS });
    for (const oldWord of ["残页", "九星", "天时"]) {
      expect(dataText).not.toContain(oldWord);
    }
    expect(CLASSICS.length).toBe(11);
    expect(GATES.length).toBe(8);
    expect(QIMEN_PALACE_COUNT).toBe(9);
    expect(MANSIONS.length).toBe(28);

    expect(atlasSearchResults("残页")).toEqual([]);
    expect(atlasSearchResults("九星")).toEqual([]);
    const oldTiming = atlasSearchResults("天时");
    expect(oldTiming.length).toBe(1);
    expect(oldTiming[0]!.entry.name).toBe("home");
    expect(oldTiming[0]!.to).toBe("/");
    expect(oldTiming.some((r) => r.entry.name === "codex")).toBe(false);

    let queries = 0;
    let hits = 0;
    for (const ch of [classics, xiang, qimen]) {
      for (const query of [...ch.keywords, ch.description]) {
        queries += 1;
        const results = atlasSearchResults(query);
        if (results.length === 1 && results[0]!.to === `/codex?tab=${ch.id}`) hits += 1;
        expect(results).toMatchObject([{ to: `/codex?tab=${ch.id}` }]);
      }
    }
    expect(queries).toBe(15);
    expect(hits).toBe(15);

    const view = readSource("src/views/RealmCodexView.vue");
    expect(view).toContain("CLASSICS.length");
    expect(view).toContain("MANSIONS.length");
    expect(view).toContain("QIMEN_PALACE_COUNT");

    const { files, code } = readProduction();
    expect(files).toBeGreaterThanOrEqual(500);
    expect(files).toBe(549);
    for (const oldDescription of ["功法名目与残页", "天时、星图与星象", "八门、九星与择门"]) {
      expect(countIn(code, oldDescription)).toBe(0);
    }
    expect(countIn(code, "境界原典与出处")).toBe(1);
    expect(countIn(code, "值日之宿与所利界域")).toBe(1);
    expect(countIn(code, "八门、九宫与择门")).toBe(1);
    expect(countFile(code, "src/ui/navigation.ts", "残页")).toBe(0);
    expect(countFile(code, "src/ui/navigation.ts", "九星")).toBe(0);
    expect(countFile(code, "src/ui/navigation.ts", "天时")).toBe(1);
  });
});

// =====================================================================================
// A19-3 · D19-3 star-codex goAdventure world query + AdventureView mount branch
// =====================================================================================

describe("不变量 A19-3：D19-3 星象跳转带 world、历练页按可进入/未行至两路", () => {
  it("真 Pinia 4 界 × 5 解锁 × 4 镇压 = 80 格：20 命中首处可进地界 / 60 落入尚未行至；28 日四界各 7 日；549 源扫描", () => {
    const worldIds = WORLDS.map((w) => w.id);
    expect(worldIds).toEqual(["mortal", "immortal", "god", "chaos"]);

    const regionIds = REGIONS.map((r) => r.id);
    const regionsByWorld = new Map<WorldId, string[]>();
    for (const world of WORLDS) {
      regionsByWorld.set(
        world.id,
        REGIONS.filter((r) => worldOf(r.minRealm).id === world.id).map((r) => r.id),
      );
    }
    expect([...regionsByWorld.values()].map((ids) => ids.length)).toEqual([20, 10, 8, 6]);
    expect(regionIds.length).toBe(44);

    let cells = 0;
    let hitCells = 0;
    let toastCells = 0;
    for (const world of WORLDS) {
      const worldRegionIds = regionsByWorld.get(world.id)!;
      const first = worldRegionIds[0]!;
      const unlocks: string[][] = [
        [],
        [first],
        [...worldRegionIds],
        regionIds.filter((id) => !worldRegionIds.includes(id)),
        [...regionIds],
      ];
      const suppressions: string[][] = [[], [first], [...worldRegionIds], [...regionIds]];
      for (const unlocked of unlocks) {
        for (const suppressed of suppressions) {
          cells += 1;
          resetPinia();
          useAdventureStore().unlocked = [...unlocked];
          usePlayerStore().suppressedRegions = [...suppressed];
          const hit = REGIONS.find(
            (r) =>
              worldOf(r.minRealm).id === world.id &&
              canEnterRegion(r.id) &&
              !usePlayerStore().suppressedRegions.includes(r.id),
          );
          const expected = worldRegionIds.find(
            (id) => unlocked.includes(id) && !suppressed.includes(id),
          );
          if (expected) {
            hitCells += 1;
            expect(hit?.id).toBe(expected);
            expect(hit ? worldOf(hit.minRealm).id : null).toBe(world.id);
          } else {
            toastCells += 1;
            expect(hit).toBeUndefined();
            expect(WORLDS.some((w) => w.id === world.id)).toBe(true);
            expect(worldDef(world.id).name.length).toBeGreaterThan(0);
          }
        }
      }
    }
    expect(cells).toBe(80);
    expect(hitCells).toBe(20);
    expect(toastCells).toBe(60);

    // The 28-day mansion cycle spreads 7 days to each of the 4 favored worlds.
    const dayCounts = new Map<WorldId, number>();
    for (let day = 0; day < 28; day += 1) {
      const favored = favoredWorld(todayMansion(day * 86_400));
      dayCounts.set(favored, (dayCounts.get(favored) ?? 0) + 1);
    }
    expect([...dayCounts.values()]).toEqual([7, 7, 7, 7]);

    const codex = readSource("src/views/RealmCodexView.vue");
    expect(codex).toContain(
      'void router.push({ path: "/adventure", query: { world: favoredWorldId.value } });',
    );
    expect(codex).toContain(
      "const favoredWorldId = computed(() => favoredWorld(todayMansion(game.totalPlaySec)));",
    );

    const adventure = readSource("src/views/AdventureView.vue");
    expect(adventure).toContain("const world = route.query.world;");
    expect(adventure).toContain('if (typeof world === "string") {');
    expect(adventure).toContain("worldOf(r.minRealm).id === world");
    expect(adventure).toContain("canEnterRegion(r.id)");
    expect(adventure).toContain("!player.suppressedRegions.includes(r.id)");
    expect(adventure).toContain("if (hit) chooseMode(hit);");
    expect(adventure).toContain("尚未行至,先去别处历练");
    expect(adventure).toContain("WORLDS.some((w) => w.id === world)");
    expect(adventure).toContain("onMounted(() => {");
    expect(adventure).not.toContain('void router.push("/adventure")');

    const { files, code } = readProduction();
    expect(files).toBeGreaterThanOrEqual(500);
    expect(files).toBe(549);
    expect(countIn(code, "query: { world: favoredWorldId.value }")).toBe(1);
    expect(countIn(code, "const world = route.query.world;")).toBe(1);
    expect(countIn(code, "if (hit) chooseMode(hit);")).toBe(1);
    expect(countIn(code, "尚未行至,先去别处历练")).toBe(1);
    expect(countIn(code, 'push({ path: "/adventure"')).toBe(2);
    expect(countIn(code, 'void router.push("/adventure")')).toBe(0);
  });
});

// =====================================================================================
// A19-4 · D19-4 RealmCodex wording + fateMods full-star invariance
// =====================================================================================

describe("不变量 A19-4：D19-4 命格之力取主星全量、转世只换盘；48 格 fateMods 同值", () => {
  it("4 真实灵根 × 12 世 = 48 格：12 宫 14 星、13 词条逐键与全星 merge 等值（最大 6.94e-18）、39 布局 14 命主；真 Pinia 48 格；549 源扫描", () => {
    expect(PALACES.length).toBe(12);
    expect(STARS.length).toBe(14);
    const profiles: LinggenProfile[] = [1, 2, 3, 5].map((seed) =>
      rollLinggen(new RandomService(mulberry32(seed))),
    );
    expect(profiles.map((p) => p.gradeName)).toEqual(["天灵根", "真灵根", "变异灵根", "杂灵根"]);

    const reference = mergeMods(STARS.map((s) => s.mods));
    const referenceKeys = Object.keys(reference).sort();
    expect(referenceKeys.length).toBe(13);

    const player = usePlayerStore();
    let cells = 0;
    let maxDiff = 0;
    const shapes = new Set<string>();
    const lords = new Set<string>();
    const exactJson = new Set<string>();

    for (const profile of profiles) {
      for (let count = 0; count < 12; count += 1) {
        const chart = fateChart(fateSeed(profile, count));
        expect(chart.palaces.length).toBe(12);
        const starIds = chart.palaces.flatMap((p) => p.stars.map((s) => s.id));
        expect(starIds.length).toBe(14);
        expect(new Set(starIds).size).toBe(14);

        const mods = fateMods(chart);
        expect(Object.keys(mods).sort()).toEqual(referenceKeys);
        for (const key of referenceKeys) {
          const diff = Math.abs(
            (mods[key as keyof typeof mods] as number) -
              (reference[key as keyof typeof reference] as number),
          );
          if (diff > maxDiff) maxDiff = diff;
          expect(diff).toBeLessThanOrEqual(1e-12);
        }
        shapes.add(chart.palaces.map((p) => p.stars.map((s) => s.id).join("+")).join("|"));
        lords.add(chart.lord.id);
        exactJson.add(JSON.stringify(mods));

        player.linggen = profile;
        player.reincarnation.count = count;
        expect(JSON.stringify(player.fateMods)).toBe(JSON.stringify(mods));
        cells += 1;
      }
    }

    expect(cells).toBe(48);
    expect(shapes.size).toBe(39);
    expect(lords.size).toBe(14);
    expect(exactJson.size).toBe(38);
    expect(maxDiff).toBeGreaterThan(0);
    expect(maxDiff).toBeLessThanOrEqual(1e-15);

    const view = readSource("src/views/RealmCodexView.vue");
    expect(view).toContain("命格之力取主星全量");
    expect(view).toContain("命盘随转世重排");
    expect(view).toContain("const fateModsText = computed(() => modsText(player.fateMods));");
    expect(view).not.toContain("转世重算,力薄为底色");
    const fateSource = readSource("src/core/fate.ts");
    expect(fateSource).toContain(
      "mergeMods(chart.palaces.flatMap((p) => p.stars.map((s) => s.mods)))",
    );

    const { files, code } = readProduction();
    expect(files).toBeGreaterThanOrEqual(500);
    expect(files).toBe(549);
    expect(countIn(code, "命格之力取主星全量")).toBe(1);
    expect(countIn(code, "命盘随转世重排")).toBe(1);
    expect(countIn(code, "转世重算,力薄为底色")).toBe(0);
    expect(
      countIn(code, "mergeMods(chart.palaces.flatMap((p) => p.stars.map((s) => s.mods)))"),
    ).toBe(1);
  });
});

// =====================================================================================
// A19-5 · B19-1 changingAt 1..6 unique validation
// =====================================================================================

describe("不变量 A19-5：B19-1 changingAt 1..6 且唯一，越界/重复返回 null", () => {
  it("合法 4 爻形 × 64 动爻集 = 256 格仍成卦；非法 40+204+36=280 格全 null（旧式 280 全非空）；readingFromState 三例；549 源扫描", () => {
    const lineSets = [
      [1, 1, 1, 0, 0, 0],
      [0, 0, 0, 0, 0, 0],
      [1, 1, 1, 1, 1, 1],
      [0, 1, 0, 1, 1, 0],
    ];
    const subsets = allSubsets();
    expect(subsets.length).toBe(64);

    let legalCells = 0;
    let staticCells = 0;
    let changedCells = 0;
    for (const lines of lineSets) {
      for (const subset of subsets) {
        legalCells += 1;
        const reading = readingOfLines(lines, subset);
        expect(reading).not.toBeNull();
        expect(reading!.changing).toBe(subset.length);
        expect(reading!.changingAt).toEqual(subset);
        expect(reading!.lines).toEqual(lines);
        expect(oldReading(lines, subset)?.changing).toBe(subset.length);
        if (subset.length === 0) {
          staticCells += 1;
          expect(reading!.changed).toBeNull();
        } else {
          changedCells += 1;
          const flipped = lines.map((v, i) => (subset.includes(i + 1) ? (v ? 0 : 1) : v));
          const cl = trigramOf([flipped[0]!, flipped[1]!, flipped[2]!]);
          const cu = trigramOf([flipped[3]!, flipped[4]!, flipped[5]!]);
          expect(cl).toBeDefined();
          expect(cu).toBeDefined();
          const expected = HEXAGRAMS.find((x) => x.upper === cu!.id && x.lower === cl!.id);
          expect(reading!.changed?.name).toBe(expected?.name);
        }
      }
    }
    expect(legalCells).toBe(256);
    expect(staticCells).toBe(4);
    expect(changedCells).toBe(252);

    const badSingles = [-3, -1, 0, 1.5, 6.5, 7, 100, NaN, Infinity, -Infinity];
    const invalidPairs: [number, number][] = [];
    for (let a = -1; a <= 7; a += 1) {
      for (let b = -1; b <= 7; b += 1) {
        const valid =
          Number.isInteger(a) &&
          Number.isInteger(b) &&
          a >= 1 &&
          a <= 6 &&
          b >= 1 &&
          b <= 6 &&
          a !== b;
        if (!valid) invalidPairs.push([a, b]);
      }
    }
    const badMulti: number[][] = [
      [1, 1, 1],
      [1, 2, 1],
      [1, 2, 3, 1],
      [1, 2, 3, 4, 5, 1],
      [1, 1, 1, 1, 1, 1],
      [0, 1, 2, 3, 4, 5],
      [7, 1, 2, 3, 4, 5],
      [1, 2, 3, 4, 5, 6, 7],
      [1, 2, 3, 3, 4, 5],
    ];
    expect(badSingles.length).toBe(10);
    expect(invalidPairs.length).toBe(51);
    expect(badMulti.length).toBe(9);

    let singleCells = 0;
    let pairCells = 0;
    let multiCells = 0;
    let oldNonNull = 0;
    for (const lines of lineSets) {
      for (const value of badSingles) {
        singleCells += 1;
        expect(readingOfLines(lines, [value])).toBeNull();
        if (oldReading(lines, [value]) !== null) oldNonNull += 1;
      }
      for (const pair of invalidPairs) {
        pairCells += 1;
        expect(readingOfLines(lines, pair)).toBeNull();
        if (oldReading(lines, pair) !== null) oldNonNull += 1;
      }
      for (const many of badMulti) {
        multiCells += 1;
        expect(readingOfLines(lines, many)).toBeNull();
        if (oldReading(lines, many) !== null) oldNonNull += 1;
      }
    }
    expect(singleCells).toBe(40);
    expect(pairCells).toBe(204);
    expect(multiCells).toBe(36);
    expect(singleCells + pairCells + multiCells).toBe(280);
    expect(oldNonNull).toBe(280);

    const base = {
      upper: "kun" as const,
      lower: "qian" as const,
      changing: 1,
      changingAt: [7],
      lines: [1, 1, 1, 0, 0, 0],
    };
    expect(readingFromState(base)).toBeNull();
    expect(readingFromState({ ...base, changing: 3, changingAt: [1, 1, 1] })).toBeNull();
    const validFromState = readingFromState({ ...base, changing: 1, changingAt: [1] });
    expect(validFromState?.changed?.name).toBe("升");
    expect(validFromState?.changing).toBe(1);
    // Boundary: state.changing itself is not validated; output changing is derived from changingAt.
    const mismatched = readingFromState({ ...base, changing: 3, changingAt: [1] });
    expect(mismatched?.changing).toBe(1);
    expect(mismatched?.changed?.name).toBe("升");

    const source = readSource("src/core/divination.ts");
    expect(source).toContain(
      "if (changingAt.some((at) => !Number.isInteger(at) || at < 1 || at > 6)) return null;",
    );
    expect(source).toContain("if (new Set(changingAt).size !== changingAt.length) return null;");
    expect(source).toContain("if (lines.length !== 6) return null;");

    const { files, code } = readProduction();
    expect(files).toBeGreaterThanOrEqual(500);
    expect(files).toBe(549);
    expect(
      countIn(
        code,
        "if (changingAt.some((at) => !Number.isInteger(at) || at < 1 || at > 6)) return null;",
      ),
    ).toBe(1);
    expect(countIn(code, "if (new Set(changingAt).size !== changingAt.length) return null;")).toBe(
      1,
    );
  });
});

// =====================================================================================
// A19-6 · B19-2 1s heartbeat + activeDivination + pause no-beat
// =====================================================================================

describe("不变量 A19-6：B19-2 秒级心跳敲拍、activeDivination 依赖、过期即散、暂停不敲", () => {
  let clock = 1_700_000_000_000;
  let intervalCb: (() => void) | null = null;
  const noop = (): void => undefined;

  const tick = (count: number): void => {
    for (let i = 0; i < count; i += 1) {
      clock += 1000;
      intervalCb?.();
    }
  };

  beforeEach(() => {
    clock = 1_700_000_000_000;
    intervalCb = null;
    vi.useFakeTimers();
    vi.spyOn(Date, "now").mockImplementation(() => clock);
    vi.stubGlobal("document", {
      visibilityState: "visible",
      addEventListener: noop,
      removeEventListener: noop,
    });
    vi.stubGlobal("window", {
      setInterval: (fn: () => void) => {
        intervalCb = fn;
        return 1;
      },
      clearInterval: noop,
      addEventListener: noop,
      removeEventListener: noop,
    });
    resetPinia();
    useUiStore();
    useDiagStore();
    setEnginePaused(false);
  });

  afterEach(() => {
    engine.stop();
    setEnginePaused(false);
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    intervalCb = null;
  });

  it("beatHeartbeat 每拍 +1；真 Pinia 过期且心跳一拍即 null/mods {}，未过期仍非空；totalPlaySec 仍可触发；引擎未开局/暂停不敲；549 源扫描", () => {
    const seq0 = heartbeatSeq();
    beatHeartbeat();
    expect(heartbeatSeq() - seq0).toBe(1);
    beatHeartbeat();
    expect(heartbeatSeq() - seq0).toBe(2);

    // Real Pinia computed: expired state stays cached until heartbeatSeq bumps.
    setEnginePaused(false);
    clock = 1_700_000_000_000;
    const player = usePlayerStore();
    const game = useGameStore();
    player.setDivination(makeDivination(clock, clock + 1000));
    expect(player.activeDivination).not.toBeNull();
    expect(Object.keys(player.divinationMods).length).toBe(2);
    clock += 500;
    beatHeartbeat();
    expect(player.activeDivination).not.toBeNull();
    clock += 501;
    expect(player.activeDivination, "no beat yet: computed keeps cached value").not.toBeNull();
    beatHeartbeat();
    expect(player.activeDivination).toBeNull();
    expect(player.divinationMods).toEqual({});

    // Not-expired hexagram survives a beat.
    clock += 10_000;
    player.setDivination(makeDivination(clock, clock + 5000));
    expect(player.activeDivination).not.toBeNull();
    clock += 1000;
    beatHeartbeat();
    expect(player.activeDivination).not.toBeNull();
    expect(Object.keys(player.divinationMods).length).toBe(2);

    // The legacy totalPlaySec dependency still invalidates the computed.
    player.setDivination(makeDivination(clock, clock + 1000));
    expect(player.activeDivination).not.toBeNull();
    clock += 1001;
    expect(player.activeDivination).not.toBeNull();
    game.addPlayTime(1);
    expect(player.activeDivination).toBeNull();

    // Engine: no beat before started or while paused; one beat per started tick.
    resetPinia();
    useUiStore();
    useDiagStore();
    setEnginePaused(false);
    clock = 1_700_000_000_000;
    const activeGame = useGameStore();
    const beforeStart = heartbeatSeq();
    engine.start();
    tick(3);
    const notStarted = heartbeatSeq();
    expect(notStarted - beforeStart).toBe(0);
    activeGame.markStarted();
    tick(4);
    expect(heartbeatSeq() - notStarted).toBe(4);
    engine.pause();
    const pausedAt = heartbeatSeq();
    tick(10);
    expect(heartbeatSeq() - pausedAt).toBe(0);
    engine.resume();
    tick(1);
    expect(heartbeatSeq() - pausedAt).toBe(1);
    expect(activeGame.totalPlaySec).toBe(5);

    const heartbeatSource = readSource("src/core/heartbeat.ts");
    expect(heartbeatSource).toContain("tick.value += 1;");
    expect(heartbeatSource).toContain("return tick.value;");
    const playerSource = readSource("src/stores/player.ts");
    expect(playerSource).toContain("void heartbeatSeq();");
    const engineSource = readSource("src/core/engine.ts");
    expect(engineSource).toContain("if (enginePaused.value) {");
    expect(engineSource).toContain("this.lastTickAt = now;\n    beatHeartbeat();");
    expect(engineSource.indexOf("if (enginePaused.value)")).toBeLessThan(
      engineSource.indexOf("beatHeartbeat();"),
    );

    const { files, code } = readProduction();
    expect(files).toBeGreaterThanOrEqual(500);
    expect(files).toBe(549);
    expect(countIn(code, "beatHeartbeat();")).toBe(1);
    expect(countIn(code, "void heartbeatSeq();")).toBe(1);
    expect(countIn(code, "tick.value += 1;")).toBe(1);
    expect(countIn(code, "return tick.value;")).toBe(1);
    expect(countIn(code, 'import { beatHeartbeat } from "./heartbeat";')).toBe(1);
    expect(countIn(code, 'import { heartbeatSeq } from "@/core/heartbeat";')).toBe(1);
    expect(countIn(code, "heartbeatSeq")).toBe(3);
    expect(countIn(code, "beatHeartbeat")).toBe(3);
  });
});

// =====================================================================================
// A19-7 · B19-3 伤门 desc + playerStartHpPct 0.85 + withCarriedHp min
// =====================================================================================

describe("不变量 A19-7：B19-3 伤门文案写明残血按实际，withCarriedHp 取 min", () => {
  it("8 门唯伤门带 0.85；6 基准 × 21 携带 = 126 格 min 全等（伤门 3 上限 / 17 残血 / 1 相等）；0.4→0.4、1→0.85；549 源扫描", () => {
    expect(GATES.length).toBe(8);
    const withStart = GATES.filter((g) => g.rules.playerStartHpPct != null);
    expect(withStart.map((g) => g.id)).toEqual(["shang"]);
    const shang = GATES.find((g) => g.id === "shang")!;
    expect(shang.desc).toContain("残血时按实际气血");
    expect(shang.rules.playerStartHpPct).toBe(0.85);
    expect(shang.rules.playerAtkMult).toBe(1.15);
    expect(gateRuleSummary(shang.rules)).toBe("攻势 +15% · 以 85% 气血开战");

    const bases = [
      undefined,
      shang.rules,
      { playerStartHpPct: 0.3 },
      { playerStartHpPct: 0 },
      { playerStartHpPct: 1 },
      { playerStartHpPct: 0.85, playerAtkMult: 1.15 },
    ];
    const carriedValues = Array.from({ length: 21 }, (_, i) => Number((i * 0.05).toFixed(2)));
    let cells = 0;
    let mismatch = 0;
    let shangCap = 0;
    let shangCarried = 0;
    let shangEqual = 0;
    for (const base of bases) {
      for (const carriedHpPct of carriedValues) {
        cells += 1;
        const out = withCarriedHp(base, { carriedHpPct } as Parameters<typeof withCarriedHp>[1]);
        const cap = base?.playerStartHpPct ?? 1;
        if (out.playerStartHpPct !== Math.min(cap, carriedHpPct)) mismatch += 1;
        if (base === shang.rules) {
          if (carriedHpPct > 0.85) shangCap += 1;
          else if (carriedHpPct < 0.85) shangCarried += 1;
          else shangEqual += 1;
        }
      }
    }
    expect(cells).toBe(126);
    expect(mismatch).toBe(0);
    // Values 0.90, 0.95, 1.00 hit the 0.85 cap; 0.85 ties; 0..0.80 (17) carry.
    expect(shangCap).toBe(3);
    expect(shangCarried).toBe(17);
    expect(shangEqual).toBe(1);

    const run = (carriedHpPct: number) => ({ carriedHpPct }) as Parameters<typeof withCarriedHp>[1];
    expect(withCarriedHp(shang.rules, run(0.4)).playerStartHpPct).toBe(0.4);
    expect(withCarriedHp(shang.rules, run(0.85)).playerStartHpPct).toBe(0.85);
    expect(withCarriedHp(shang.rules, run(1)).playerStartHpPct).toBe(0.85);
    expect(withCarriedHp({ playerStartHpPct: 0.3 }, run(0.9)).playerStartHpPct).toBe(0.3);
    expect(withCarriedHp(undefined, run(0.4)).playerStartHpPct).toBe(0.4);

    const qimenSource = readSource("src/data/qimen.ts");
    expect(qimenSource).toContain("残血时按实际气血");
    expect(qimenSource).toContain("playerStartHpPct: 0.85");
    const expeditionSource = readSource("src/core/expedition.ts");
    expect(expeditionSource).toContain("Math.min(startCap, run.carriedHpPct)");
    expect(expeditionSource).toContain("const fightRules = withCarriedHp(baseRules, run);");
    expect(expeditionSource).toContain(
      "const fightRules = world && run ? withCarriedHp(rules, run) : rules;",
    );

    const { files, code } = readProduction();
    expect(files).toBeGreaterThanOrEqual(500);
    expect(files).toBe(549);
    expect(countIn(code, "残血时按实际气血")).toBe(1);
    expect(countIn(code, "playerStartHpPct: 0.85")).toBe(1);
    expect(countIn(code, "Math.min(startCap, run.carriedHpPct)")).toBe(1);
    expect(countIn(code, "withCarriedHp(")).toBe(3);
  });
});
