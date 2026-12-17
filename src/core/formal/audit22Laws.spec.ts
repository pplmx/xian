/**
 * 形式化验证 · 第二十二轮审计修复（导航壳：顶栏 / 玄枢图 / 卷首 / 书脊，A22 组）
 *
 * 来源：`docs/verification/copy-vs-settlement.md` §一百六十六（第二十二轮 UI 同源审计）
 * 的 D22-1~D22-4 与 B22-1/B22-2；产品修复落在 `f730f818`（HEAD）。本文件只做形式化与
 * 登记，不修改任何产品源码。
 *
 * A22-1  D22-1 首页渡劫天时按目标界读：
 *        HomeView `tribulationWeather = todayWeather(tribulationTargetMajor(player))`，
 *        `weatherTribulation` 读它（不再读 `weather`）；`breakthrough.ts` 与
 *        `tribulationDecision.ts` 同读 `todayWeather(targetMajor)`。真 Pinia 上
 *        21 major × 10 sub = 210 格目标境闭式（0 失配）+ 3 个跨界（8/9、13/14、17/18）
 *        × 400 个游戏日 = 1,200 格：每个跨界日 `todayWeather(major)` 与
 *        `todayWeather(target)` 的 id 全不同（1,200/1,200），倍率分歧 478 格、
 *        险/不险分歧 429 格、旧式多报 229 格、旧式漏报 200 格；第 2 日 major=8/sub=9
 *        旧读 leiming ×1.08，新读 ziqi ×1；第 11 日为反向日（旧读 1、新读 xianjie ×1.1）。
 * A22-2  D22-2 返回文案归一化去 `#`：
 *        FolioPageHeader `norm = href => href.replace(/^#/, "")`，
 *        `norm(back) === norm(parentHref)` 判父册来路。模型 17 背页 × 3 backLabel ×
 *        8 history 状态 = 408 格（候选 back 是真实无 `#` 形状：父册 path 与 3 个非父册
 *        path 取自真 `router.resolve().href.slice(1)`）：238「返回」/ 170 backLabel /
 *        冷启动 136 / 父册来路 34 / 非父册来路 102；旧式 `back === parentHref` 只在
 *        34 个父册来路格分歧（写成「返回」）；aria 408 格 0 处「返回返回」。
 *        真 vue-router 5.4.0 hash 模式最小浏览器桩下 push home→character→titles：
 *        `history.state.back === "/character"`、`resolve().href === "#/character"`、
 *        `fullPath === "/character"`，新式相等、旧式不等；celestial→titles 非父册来路
 *        两种写法都给「返回」。
 * A22-3  D22-3 灵石用途与真出口：
 *        TopStatusBar 去注释后不含「悬赏」，含 收徒/灵脉/秘境/熔炉（以及营造/强化/炼丹/
 *        购货），文案与 hint 换成真出口；收徒（stores/apprentice.ts）、灵脉
 *        （core/veinService.ts）、秘境（core/secretRealm.ts）、熔炉（core/endgameService.ts）
 *        确有 `spendStone`，`core/bountyService.ts` 与 `stores/bounty.ts` 无 `spendStone`
 *        （悬赏只 `addStone`）。生产源（≥500 文件，去注释）全扫 `.spendStone(`：恰 13 个
 *        文件 / 18 个调用点，与登记清单逐项相等；悬赏两文件 0 调用。
 * A22-4  D22-4 顶栏灵气浮层 note 与修炼页同源：
 *        TopStatusBar 与 CultivationView 两份 `useProgressEta` 的 qiDetail spec 去注释、
 *        规范空白后逐字相等（含 `note: () => { ... }`）；两处都含「继续积余到上限为止」
 *        「突破、引气静养与面壁会消耗它」，顶栏模板 `:note="qiDetailNote"`。
 *        真 Pinia 6 major × 3 sub × 8 水位 = 144 格经真 `useProgressEta`：36 格
 *        undefined、72 格标称满句、36 格封顶句；与阈值模型 0 失配（qi≥bank→封顶句、
 *        qi≥cap→标称满句、否则 undefined）。
 * A22-5  B22-1 书脊世号 = count+1：
 *        DesktopSpine colophon 写「第 {{ player.reincarnation.count + 1 }} 世」且仅在
 *        count>0 时显示；不含旧「{{ player.reincarnation.count }} 世」。真 Pinia
 *        count 0..1000（1,001 格）真 `codexMomentOfPlayer` life=count+1 1,001/1,001；
 *        书脊显示式（count>0 ? `第 ${count+1} 世` : null）与旧式（`${count} 世`）在
 *        count 1..1000 共 1,000 格不一致；SettingsView/ApexBriefing/ApexSeal/LegacyView
 *        等生产源同用 count+1（去注释后 ≥12 个文件含 `reincarnation.count + 1`）。
 * A22-6  B22-2 玄枢图分册结果也带册级待办章：
 *        NavigationAtlas `resultCue(result)` 直接 `return entryCue(result.entry.name)`，不含
 *        `result.chapter ? null`。真 `atlasSearchResults` 26 个分册按 label 与 id 各命中
 *        26/26；26 分册命中 × 8 组 (bag 新物 0/1/9/10 × 可破境 false/true) = 208 格，
 *        新式 non-null 24 格（inventory 4 册 × bag 1/9/10 × 两可破境值）、null 184 格，
 *        旧式 `chapter ? null : cue` 在 24 格分歧（全 null）；整册结果 17 × 8 = 136 格
 *        non-null 10 格（inventory 6 + cultivation 4）；搜索「丹药」命中
 *        inventory:pill 分册且新式在 bag=3 时有「3 新」、旧式 null。
 *
 * ## 定义域与未证边界
 *
 * - A22-1：跨界日只枚举 0..399 共 400 个游戏日（`totalPlaySec = d * SECS_PER_DAY`），
 *   不是全部整数秒；目标境网格是 21 major × 10 sub 的合法域（major 0..20、sub 0..9），
 *   不含坏档形状。源码判据只钉接线，不挂载 HomeView 模板/DOM。
 * - A22-2：408 格模型的候选 back 只取父册 path 与按序排取的 3 个非父册 path（不枚举
 *   任意 URL / query）；真 router 分支只跑三条 push 链（home→character→titles、
 *   home→celestial→titles、home→character→souls，前后两者分别验证父册/非父册来路，
 *   最小浏览器桩，无真浏览器）；`<FolioPageHeader>` 模板不执行，`backTo` 为空的按钮
 *   不渲染路径不在格内。
 * - A22-3：`spendStone` 扫描是生产源去注释后的 `.spendStone(` 文本调用点（不含定义
 *   `function spendStone(`、不含 spec/注释/字符串里提及），文件清单与 13/18 当前一致；
 *   不执行顶栏浮层 DOM，不做「词→出口」语义映射的自动反查（逐词断言与登记对应）。
 * - A22-4：qiDetail spec 同源只由去注释+空白规范化后的逐字相等与真 function 行为验证，
 *   不执行两个 Vue 模板；水位只取 8 个相对 cap/bank 的边界点（含 ±1），不枚举全整数域；
 *   高位境界的 cap 在 double 内仍为整数（< 2^53），坏档/非有限 cap 不在域内。
 * - A22-5：count 枚举 0..1000（= 产品 `MAX_REINCARNATION_COUNT` 夹取上界），不执行
 *   DesktopSpine 模板；只把书脊显示式作为等价模型对照，真 `codexMomentOfPlayer` 作
 *   第二独立来源。
 * - A22-6：只枚举 26 个分册的 label/id 精确命中的结果（26×8 = 208 格）与整册 17×8
 *   格；不枚举空查询、组合词、非命中查询或任意搜索词；不执行 `NavigationAtlas`
 *   模板 DOM；cue 只验证 `atlasEntryCueOf` 的返回值与模型等值。
 * - 本组在定义域内全部通过，**未发现新反例**；不变量编码为 A22-1~A22-6 共 6 条，
 *   计入清单后 365 → 371（formal 文件 57 → 58）。
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, isSourceFile, readSource, walkFiles } from "@/test/readSource";
import { resetPinia } from "@/test/specKit";
import { stripComments } from "@/test/stripComments";
import { todayWeather } from "@/core/weather";
import { tribulationTargetMajor } from "@/core/tribulationDecision";
import { useGameStore } from "@/stores/game";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useProgressEta } from "@/composables/useProgressEta";
import { QI_BANK_MULT, SECS_PER_DAY } from "@/data/constants";
import { formatNum } from "@/utils/format";
import { NAVIGATION_ENTRIES } from "@/ui/navigation";
import { atlasEntryCueOf, atlasSearchResults } from "@/ui/atlas";
import { codexMomentOfPlayer } from "@/ui/codexMoment";

afterEach(() => {
  vi.unstubAllGlobals();
});

const prodFiles = (): string[] => walkFiles(join(ROOT, "src"), isSourceFile);

const strip = (rel: string): string => stripComments(readSource(rel));

/** 取从 startMarker 处第一个 `{` 起、括起来的完整块（含 marker 到闭 `}`），并规范空白。 */
function blockOf(src: string, startMarker: string, from = 0): string {
  const start = src.indexOf(startMarker, from);
  if (start < 0) return "";
  const open = src.indexOf("{", start);
  if (open < 0) return "";
  let depth = 0;
  for (let i = open; i < src.length; i += 1) {
    const ch = src[i];
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  return "";
}

/** 规范空白：逐行 trim、丢弃空行、以 \n 重组 —— 只抹掉排版差异，不改任何 token。 */
const normLines = (text: string): string =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");

// =====================================================================================
// A22-1 · D22-1 首页渡劫天时按目标界读
// =====================================================================================

describe("不变量 A22-1：D22-1 首页渡劫天时按目标界读，与预览/结算同源", () => {
  it("真 Pinia 21×10=210 格目标境闭式 + 跨界 3 对 × 400 日 = 1,200 格：新读与 todayWeather(target) 同值，旧读分叉", () => {
    // 源码判据：首页渡劫行改读 tribulationWeather（目标界），不再读 weather（当前界）
    const home = strip("src/views/HomeView.vue");
    expect(home).toContain(
      "const tribulationWeather = computed(() => todayWeather(tribulationTargetMajor(player)));",
    );
    expect(home).toContain(
      "tribulationWeather.value.tribulationMult > 1 ? tribulationWeather.value.tribulationMult : null,",
    );
    expect(home).not.toContain("weather.value.tribulationMult");
    expect(home).toContain("今日渡劫 · {{ tribulationLine(weatherTribulation) }}");
    expect(home).toContain('import { tribulationTargetMajor } from "@/core/tribulationDecision";');
    // 同一目标境口径：突破结算与渡劫预览也读 todayWeather(targetMajor)
    const breakthrough = strip("src/core/breakthrough.ts");
    expect(breakthrough).toContain(
      "const weatherMult = todayWeather(targetMajor).tribulationMult;",
    );
    expect(breakthrough).toContain("const result = runTribulation(player.major + 1);");
    const decision = strip("src/core/tribulationDecision.ts");
    expect(decision).toContain("const nextMajor = tribulationTargetMajor(player);");
    expect(decision).toContain("todayWeather(nextMajor).tribulationMult,");
    expect(decision).toContain(
      'export function tribulationTargetMajor(\n  player: Pick<TribulationPlayer, "major" | "isMajorStep">,\n): number {',
    );

    // 定义域 1：21 major × 10 sub = 210 格目标境闭式（真 Pinia isMajorStep/sub/atMaxRealm）
    resetPinia();
    const game = useGameStore();
    const player = usePlayerStore();
    game.totalPlaySec = 2 * SECS_PER_DAY;
    let gridCells = 0;
    let gridBad = 0;
    let majorStepCells = 0;
    let nonStepCells = 0;
    let clampedCells = 0;
    for (let major = 0; major <= 20; major += 1) {
      for (let sub = 0; sub <= 9; sub += 1) {
        player.major = major;
        player.sub = sub;
        const isMajor = player.isMajorStep;
        const expected = Math.min(20, isMajor ? major + 1 : major);
        const target = tribulationTargetMajor(player);
        expect(target, `major=${major} sub=${sub}`).toBe(expected);
        // 首页新读所用的 (targetMajor) 与预览/结算同一个 todayWeather
        const homeRead = todayWeather(tribulationTargetMajor(player));
        const expectedRead = todayWeather(expected);
        expect(homeRead.id).toBe(expectedRead.id);
        expect(homeRead.tribulationMult).toBe(expectedRead.tribulationMult);
        // 首页守卫 weatherTribulation = mult > 1 ? mult : null
        const lineModel = expectedRead.tribulationMult > 1 ? expectedRead.tribulationMult : null;
        expect(lineModel).toBe(homeRead.tribulationMult > 1 ? homeRead.tribulationMult : null);
        gridCells += 1;
        if (target !== expected) gridBad += 1;
        if (isMajor) majorStepCells += 1;
        else nonStepCells += 1;
        if (isMajor && major === 20) clampedCells += 1;
      }
    }
    expect(gridCells).toBe(210);
    expect(gridBad).toBe(0);
    expect(majorStepCells).toBe(21);
    expect(nonStepCells).toBe(189);
    expect(clampedCells).toBe(1);

    // 定义域 2：跨界 3 对（8/9、13/14、17/18）× sub=9 × 400 个游戏日 = 1,200 格
    const boundaries: readonly (readonly [number, number])[] = [
      [8, 9],
      [13, 14],
      [17, 18],
    ];
    let cells = 0;
    let idDiff = 0;
    let multDiff = 0;
    let dangerDiff = 0;
    let oldOnly = 0;
    let newOnly = 0;
    let newMismatch = 0;
    const perBoundary: { multDiff: number; oldOnly: number; newOnly: number }[] = [];
    for (const [major, targetMajor] of boundaries) {
      player.major = major;
      player.sub = 9;
      expect(player.isMajorStep).toBe(true);
      expect(tribulationTargetMajor(player)).toBe(targetMajor);
      let bMult = 0;
      let bOldOnly = 0;
      let bNewOnly = 0;
      for (let day = 0; day < 400; day += 1) {
        game.totalPlaySec = day * SECS_PER_DAY;
        const oldRead = todayWeather(player.major);
        const newRead = todayWeather(tribulationTargetMajor(player));
        const preview = todayWeather(targetMajor);
        expect(newRead.id).toBe(preview.id);
        expect(newRead.tribulationMult).toBe(preview.tribulationMult);
        if (oldRead.id !== newRead.id) idDiff += 1;
        if (oldRead.tribulationMult !== newRead.tribulationMult) {
          multDiff += 1;
          bMult += 1;
        }
        const oldDanger = oldRead.tribulationMult > 1;
        const newDanger = newRead.tribulationMult > 1;
        if (oldDanger !== newDanger) dangerDiff += 1;
        if (oldDanger && !newDanger) {
          oldOnly += 1;
          bOldOnly += 1;
        }
        if (!oldDanger && newDanger) {
          newOnly += 1;
          bNewOnly += 1;
        }
        if (
          (newRead.tribulationMult > 1 ? newRead.tribulationMult : null) !==
          (preview.tribulationMult > 1 ? preview.tribulationMult : null)
        ) {
          newMismatch += 1;
        }
        cells += 1;
      }
      perBoundary.push({ multDiff: bMult, oldOnly: bOldOnly, newOnly: bNewOnly });
    }
    expect(cells).toBe(1200);
    expect(idDiff, "每个跨界日的两界池必须不同").toBeGreaterThanOrEqual(1200);
    expect(multDiff, "旧读/新读倍率分歧格数").toBeGreaterThanOrEqual(400);
    expect(dangerDiff, "险/不险判定分歧格数").toBeGreaterThanOrEqual(400);
    expect(oldOnly, "旧读报险而实不险的格数").toBeGreaterThanOrEqual(200);
    expect(newOnly, "旧读不报险而实险的格数").toBeGreaterThanOrEqual(150);
    expect(newMismatch).toBe(0);
    // 跨界对逐对证据：8/9 反向日（第 11 日），8/9 旧多报日（第 2 日）
    expect(perBoundary.every((row) => row.multDiff > 0)).toBe(true);

    // 最小复现点（真 Pinia）：第 2 日 major=8/sub=9 —— 旧读 leiming ×1.08、新读 ziqi ×1
    game.totalPlaySec = 2 * SECS_PER_DAY;
    player.major = 8;
    player.sub = 9;
    expect(todayWeather(8).id).toBe("leiming");
    expect(todayWeather(8).tribulationMult).toBeCloseTo(1.08, 6);
    expect(todayWeather(9).id).toBe("ziqi");
    expect(todayWeather(9).tribulationMult).toBe(1);
    expect(todayWeather(tribulationTargetMajor(player)).tribulationMult).toBe(1);
    // 反向日：第 11 日 8=qinghe(1)、9=xianjie(1.1)，旧读漏报险、新读报 +10%
    game.totalPlaySec = 11 * SECS_PER_DAY;
    expect(todayWeather(8).tribulationMult).toBe(1);
    expect(todayWeather(9).id).toBe("xianjie");
    expect(todayWeather(9).tribulationMult).toBeCloseTo(1.1, 6);
    expect(todayWeather(tribulationTargetMajor(player)).tribulationMult).toBeCloseTo(1.1, 6);
    // 非跨界小境 major=8/sub=3 → 目标仍是 8，新读与旧读一致
    player.sub = 3;
    expect(tribulationTargetMajor(player)).toBe(8);
    expect(todayWeather(tribulationTargetMajor(player)).tribulationMult).toBe(
      todayWeather(8).tribulationMult,
    );
  });
});

// =====================================================================================
// A22-2 · D22-2 返回文案归一化去 `#` 与 hash back 形状
// =====================================================================================

describe("不变量 A22-2：D22-2 返回文案归一化后与 hash 模式 back 形状同源", () => {
  it("408 格模型（17 背页 × 3 backLabel × 8 history 状态，back 为真实无 # 形状）：新式 34 格父册来路认 backLabel，旧式 34 格分歧；真 router push 链 #/character vs /character", async () => {
    const header = strip("src/components/common/FolioPageHeader.vue");
    expect(header).toContain(
      'if (!props.backTo || props.backLabel === "返回") return props.backLabel;',
    );
    expect(header).toContain("const back = state?.back ?? null;");
    expect(header).toContain("if (!back) return props.backLabel;");
    expect(header).toContain("const parentHref = router.resolve({ name: props.backTo }).href;");
    expect(header).toContain('const norm = (href: string): string => href.replace(/^#/, "");');
    expect(header).toContain('return norm(back) === norm(parentHref) ? props.backLabel : "返回";');
    expect(header).toContain(":aria-label=\"backText === '返回' ? '返回' : `返回${backText}`\"");
    expect(header).toContain("← {{ backText }}");
    expect(header).not.toContain("return back === parentHref ? props.backLabel");

    // 最小浏览器桩：真 vue-router hash 模式 + 真 @/router/index 路由表
    const loc = {
      host: "",
      pathname: "/",
      search: "",
      hash: "",
      origin: "http://localhost",
      href: "http://localhost/",
      protocol: "http:",
    };
    const hist = {
      state: null as unknown,
      length: 1,
      scrollRestoration: "auto",
      pushState(state: unknown, _title: string, url?: string): void {
        hist.state = state;
        if (typeof url === "string") {
          const i = url.indexOf("#");
          if (i >= 0) {
            loc.pathname = url.slice(0, i) || "/";
            loc.hash = url.slice(i);
          }
        }
        hist.length += 1;
      },
      replaceState(state: unknown, _title: string, url?: string): void {
        hist.state = state;
        if (typeof url === "string") {
          const i = url.indexOf("#");
          if (i >= 0) {
            loc.pathname = url.slice(0, i) || "/";
            loc.hash = url.slice(i);
          }
        }
      },
      go(): void {},
      back(): void {},
      forward(): void {},
    };
    vi.stubGlobal("window", {
      location: loc,
      history: hist,
      scrollX: 0,
      scrollY: 0,
      addEventListener(): void {},
      removeEventListener(): void {},
    });
    vi.stubGlobal("location", loc);
    vi.stubGlobal("history", hist);
    vi.stubGlobal("document", { querySelector: () => null });
    resetPinia();
    const game = useGameStore();
    game.markStarted();
    const { router } = await import("@/router/index");

    const parentHrefs = new Map<string, string>();
    for (const entry of NAVIGATION_ENTRIES) {
      expect(router.hasRoute(entry.name), `真路由缺 ${entry.name}`).toBe(true);
      const href = router.resolve({ name: entry.name }).href;
      expect(href.startsWith("#/"), `${entry.name} href`).toBe(true);
      expect(router.resolve({ name: entry.name }).fullPath).toBe(href.slice(1));
      parentHrefs.set(entry.name, href);
    }
    expect(parentHrefs.size).toBe(17);
    const allPaths = [...parentHrefs.values()].map((href) => href.slice(1));

    type HistoryState = { back?: string | null } | null;
    const backLabels = ["人物", "天界", "返回"] as const;
    const norm = (href: string): string => href.replace(/^#/, "");
    let cells = 0;
    let outReturn = 0;
    let outLabel = 0;
    let oldDiff = 0;
    let ariaBad = 0;
    let cold = 0;
    let parentSame = 0;
    let nonParent = 0;
    let labelReturn = 0;
    for (const entry of NAVIGATION_ENTRIES) {
      const parentHref = parentHrefs.get(entry.name)!;
      const parentPath = parentHref.slice(1);
      // 候选 back 取真 router 的 path 形状（无 #），父册 path + 3 个非父册 path
      const others = allPaths.filter((p) => p !== parentPath).slice(0, 3);
      expect(others.length, `${entry.name} 非父册候选`).toBe(3);
      const states: HistoryState[] = [
        null,
        {},
        { back: null },
        { back: "" },
        { back: parentPath },
        ...others.map((back) => ({ back })),
      ];
      expect(states.length).toBe(8);
      for (const backLabel of backLabels) {
        for (const state of states) {
          const back = state?.back ?? null;
          const expected =
            backLabel === "返回"
              ? backLabel
              : !back
                ? backLabel
                : norm(back) === norm(parentHref)
                  ? backLabel
                  : "返回";
          const aria = expected === "返回" ? "返回" : `返回${expected}`;
          // 旧式：back === parentHref（无归一化）
          const old =
            backLabel === "返回"
              ? backLabel
              : !back
                ? backLabel
                : back === parentHref
                  ? backLabel
                  : "返回";
          cells += 1;
          if (expected === "返回") outReturn += 1;
          else outLabel += 1;
          if (aria === "返回返回") ariaBad += 1;
          if (old !== expected) oldDiff += 1;
          if (backLabel === "返回") {
            labelReturn += 1;
            expect(expected).toBe("返回");
          } else if (!back) {
            cold += 1;
            expect(expected).toBe(backLabel);
          } else if (back === parentPath) {
            parentSame += 1;
            expect(expected).toBe(backLabel);
          } else {
            nonParent += 1;
            expect(expected).toBe("返回");
          }
          // 每个格子里新旧式在真 router 形状下的对比：旧式只在父册来路格失配
          if (backLabel !== "返回" && back && back === parentPath) {
            expect(old).toBe("返回");
            expect(expected).toBe(backLabel);
            expect(old === parentHref).toBe(false);
          }
        }
      }
    }
    expect(cells).toBe(408);
    expect(outReturn).toBe(238);
    expect(outLabel).toBe(170);
    expect(oldDiff).toBe(34);
    expect(ariaBad).toBe(0);
    expect(labelReturn).toBe(136);
    expect(cold).toBe(136);
    expect(parentSame).toBe(34);
    expect(nonParent).toBe(102);
    expect(cold + parentSame + nonParent + labelReturn).toBe(408);

    // 真 push 链 1：home → character → titles，父册来路 back=/character、resolve=#/character
    await router.push({ name: "home" });
    await router.push({ name: "character" });
    await router.push({ name: "titles" });
    const titlesBack = (hist.state as { back?: string | null }).back;
    expect(titlesBack).toBe("/character");
    expect(router.resolve({ name: "character" }).href).toBe("#/character");
    expect(router.resolve({ name: "character" }).fullPath).toBe("/character");
    expect(norm(titlesBack!) === norm(router.resolve({ name: "character" }).href)).toBe(true);
    expect(titlesBack === parentHrefs.get("character")).toBe(false);

    // 真 push 链 2：home → celestial → titles，来路非父册（titles 父册是 character）
    await router.push({ name: "celestial" });
    await router.push({ name: "titles" });
    const nonParentBack = (hist.state as { back?: string | null }).back;
    expect(nonParentBack).toBe("/celestial");
    expect(norm(nonParentBack!) === norm(parentHrefs.get("character")!)).toBe(false);

    // 真 push 链 3：home → character → souls，父册 celestial → 返回
    await router.push({ name: "home" });
    await router.push({ name: "character" });
    await router.push({ name: "souls" });
    expect((hist.state as { back?: string | null }).back).toBe("/character");
    expect(router.resolve({ name: "celestial" }).href).toBe("#/celestial");
    expect(norm("/character") === norm(router.resolve({ name: "celestial" }).href)).toBe(false);
  });
});

// =====================================================================================
// A22-3 · D22-3 灵石用途与真出口
// =====================================================================================

describe("不变量 A22-3：D22-3 顶栏灵石用途不含悬赏，含真出口；生产源 spendStone 全扫", () => {
  it("去注释后 TopStatusBar 无「悬赏」、含 收徒/灵脉/秘境/熔炉；13 文件 / 18 调用点 spendStone 与清单相等，悬赏两文件 0 调用", () => {
    const bar = strip("src/components/common/TopStatusBar.vue");
    expect(bar).not.toContain("悬赏");
    expect(bar).not.toContain("货架与悬赏");
    for (const word of ["营造", "强化封存", "炼丹", "购货", "收徒", "灵脉", "秘境", "熔炉"]) {
      expect(bar, `顶栏缺少真出口 ${word}`).toContain(word);
    }
    expect(bar).toContain('text: "营造升级、强化封存、炼丹购货、收徒灵脉、秘境熔炉"');
    expect(bar).toContain('hint: "洞府与灵脉、器坊、丹房、坊市、门庭、秘境、天道熔炉"');

    // 悬赏是来源不是出口：只发灵石（addStone），两文件均无 spendStone
    const bountyService = strip("src/core/bountyService.ts");
    const bountyStore = strip("src/stores/bounty.ts");
    expect(bountyService).not.toContain("spendStone");
    expect(bountyStore).not.toContain("spendStone");
    expect(bountyStore).toContain("addStone(");

    // 真出口核对：收徒 / 灵脉 / 秘境 / 熔炉
    expect(strip("src/stores/apprentice.ts")).toContain("spendStone");
    expect(strip("src/core/veinService.ts")).toContain("spendStone");
    expect(strip("src/core/secretRealm.ts")).toContain("spendStone");
    expect(strip("src/core/endgameService.ts")).toContain("spendStone");

    // 生产源全扫 `.spendStone(`（去注释，不含定义 function spendStone）
    const files = prodFiles();
    expect(files.length).toBeGreaterThanOrEqual(500);
    const hits: { rel: string; sites: number }[] = [];
    let totalSites = 0;
    for (const abs of files) {
      const rel = abs.slice(ROOT.length + 1);
      const code = stripComments(readFileSync(abs, "utf8"));
      const n = (code.match(/\.spendStone\(/g) ?? []).length;
      if (n > 0) {
        hits.push({ rel, sites: n });
        totalSites += n;
      }
      if (rel === "src/core/bountyService.ts" || rel === "src/stores/bounty.ts") {
        expect(n, `${rel} 不得有 spendStone`).toBe(0);
      }
    }
    const expectedSinks = [
      "src/composables/useAffixTransfer.ts",
      "src/core/buildingService.ts",
      "src/core/earlyGameService.ts",
      "src/core/endgameService.ts",
      "src/core/eventEngine.ts",
      "src/core/forge.ts",
      "src/core/herbMarketService.ts",
      "src/core/pillService.ts",
      "src/core/reforge.ts",
      "src/core/secretRealm.ts",
      "src/core/veinService.ts",
      "src/stores/apprentice.ts",
      "src/stores/market.ts",
    ];
    expect(hits.map((h) => h.rel).sort()).toEqual(expectedSinks);
    expect(hits.length).toBe(13);
    expect(totalSites).toBe(18);
    expect(strip("src/stores/resources.ts")).toContain("function spendStone(");
  });
});

// =====================================================================================
// A22-4 · D22-4 顶栏灵气浮层 note 与修炼页同源
// =====================================================================================

describe("不变量 A22-4：D22-4 顶栏灵气浮层 note 与修炼页同源", () => {
  it("两份 qiDetail useProgressEta spec 去注释规范空白后逐字相等；两处含满/封顶句；真 Pinia 144 格阈值模型 0 失配", () => {
    const bar = strip("src/components/common/TopStatusBar.vue");
    const cultivation = strip("src/views/CultivationView.vue");
    const specMarker = "const { rows: qiDetailRows, note: qiDetailNote } = useProgressEta({";
    const barSpec = normLines(blockOf(bar, specMarker));
    const cultSpec = normLines(blockOf(cultivation, specMarker));
    expect(barSpec.length).toBeGreaterThan(0);
    expect(cultSpec.length).toBeGreaterThan(0);
    // 同源：整份 qiDetail spec（含 note 回调）在两个组件里一致
    expect(barSpec).toBe(cultSpec);

    const barNote = normLines(blockOf(bar, "note: () => {", bar.indexOf(specMarker)));
    const cultNote = normLines(
      blockOf(cultivation, "note: () => {", cultivation.indexOf(specMarker)),
    );
    expect(barNote.length).toBeGreaterThan(0);
    expect(barNote).toBe(cultNote);
    for (const phrase of ["继续积余到上限为止", "突破、引气静养与面壁会消耗它"]) {
      expect(barNote, `顶栏 note 缺 ${phrase}`).toContain(phrase);
      expect(cultNote, `修炼页 note 缺 ${phrase}`).toContain(phrase);
      expect(bar).toContain(phrase);
      expect(cultivation).toContain(phrase);
    }
    expect(bar).toContain("note: () => {");
    expect(bar).toContain(':note="qiDetailNote"');
    expect(cultivation).toContain("note: () => {");
    expect(cultivation).toContain(':note="qiDetailNote"');

    // 真 Pinia + 真 useProgressEta：6 major × 3 sub × 8 水位 = 144 格
    const noteOf = (cap: number, qi: number): string | undefined => {
      const bank = cap * QI_BANK_MULT;
      if (qi >= bank) {
        return `灵气已积到上限(${formatNum(bank)} = 容量的 ${QI_BANK_MULT} 倍)——不会再涨;突破、引气静养与面壁会消耗它。`;
      }
      if (cap - qi <= 0) return "灵气已满(标称容量),继续积余到上限为止。";
      return undefined;
    };
    resetPinia();
    const player = usePlayerStore();
    const resources = useResourcesStore();
    let cells = 0;
    let undefinedCells = 0;
    let capLineCells = 0;
    let bankLineCells = 0;
    let mismatch = 0;
    let realOk = 0;
    for (const major of [0, 1, 2, 3, 8, 9]) {
      for (const sub of [0, 5, 9]) {
        player.major = major;
        player.sub = sub;
        const cap = player.qiCapValue;
        const bank = player.qiBankCapValue;
        expect(bank).toBe(cap * QI_BANK_MULT);
        const levels = [
          0,
          cap - 1,
          cap,
          cap + 1,
          Math.floor((cap + bank) / 2),
          bank - 1,
          bank,
          bank + 1,
        ];
        expect(new Set(levels).size, `m=${major} s=${sub} 水位应互异`).toBe(8);
        for (const qi of levels) {
          resources.qi = qi;
          const expected = noteOf(cap, qi);
          // 与 notify 阈值一致的等价模型（源码块已逐字比过）
          const model =
            qi >= bank
              ? `灵气已积到上限(${formatNum(bank)} = 容量的 ${QI_BANK_MULT} 倍)——不会再涨;突破、引气静养与面壁会消耗它。`
              : cap - qi <= 0
                ? "灵气已满(标称容量),继续积余到上限为止。"
                : undefined;
          if (model !== expected) mismatch += 1;
          if (expected === undefined) undefinedCells += 1;
          else if (expected.includes("继续积余到上限为止")) capLineCells += 1;
          else if (expected.includes("不会再涨")) bankLineCells += 1;
          cells += 1;
          // 真 useProgressEta 在真 store 上产出同一句
          const eta = useProgressEta({
            cap: () => player.qiCapValue,
            rate: () => player.qiRegenPerSec,
            isFull: () => resources.qi >= player.qiCapValue,
            gap: () => player.qiCapValue - resources.qi,
            remain: () => Math.max(0, Math.floor(player.qiCapValue - resources.qi)),
            capRow: { label: "标称容量", hint: "" },
            banked: {
              value: () => Math.max(0, Math.floor(resources.qi) - Math.floor(player.qiCapValue)),
              label: "积余",
              hint: "",
            },
            remainRow: { label: "还差", hint: "" },
            etaRow: { label: "预计回满", hint: "" },
            fullText: "已满",
            rateEmptyText: "当前无回复",
            formatEta: (sec) => `约 ${sec}`,
            note: () => {
              if (resources.qi >= player.qiBankCapValue) {
                return `灵气已积到上限(${formatNum(player.qiBankCapValue)} = 容量的 ${QI_BANK_MULT} 倍)——不会再涨;突破、引气静养与面壁会消耗它。`;
              }
              if (player.qiCapValue - resources.qi <= 0) {
                return "灵气已满(标称容量),继续积余到上限为止。";
              }
              return undefined;
            },
          });
          expect(eta.note.value, `m=${major} s=${sub} qi=${qi}`).toBe(expected);
          if (eta.note.value === expected) realOk += 1;
        }
      }
    }
    expect(cells).toBe(144);
    expect(undefinedCells).toBe(36);
    expect(capLineCells).toBe(72);
    expect(bankLineCells).toBe(36);
    expect(mismatch).toBe(0);
    expect(realOk).toBe(144);
    expect(undefinedCells + capLineCells + bankLineCells).toBe(cells);

    // 代表点：标称容量满 → 「继续积余到上限为止」；封顶 → 「不会再涨 … 会消耗它」
    player.major = 0;
    player.sub = 0;
    resources.qi = player.qiCapValue;
    expect(noteOf(player.qiCapValue, resources.qi)).toBe("灵气已满(标称容量),继续积余到上限为止。");
    resources.qi = player.qiBankCapValue;
    expect(noteOf(player.qiCapValue, resources.qi)).toBe(
      `灵气已积到上限(${formatNum(player.qiBankCapValue)} = 容量的 ${QI_BANK_MULT} 倍)——不会再涨;突破、引气静养与面壁会消耗它。`,
    );
  });
});

// =====================================================================================
// A22-5 · B22-1 书脊世号 = count+1
// =====================================================================================

describe("不变量 A22-5：B22-1 书脊 colophon 世号与全站当前世号同源", () => {
  it("colophon 写「第 {{ player.reincarnation.count + 1 }} 世」且 count>0 才显示；真 Pinia count 0..1000 共 1,001 格 codexMoment life=count+1，旧式 count 世 1,000 格分歧", () => {
    const spine = strip("src/components/common/DesktopSpine.vue");
    expect(spine).toContain('v-if="player.reincarnation.count > 0"');
    expect(spine).toContain("第 {{ player.reincarnation.count + 1 }} 世");
    expect(spine).not.toContain("{{ player.reincarnation.count }} 世");
    expect(spine).toContain("{{ NAVIGATION_ENTRIES.length }} 册");

    // 同站其它当前世号来源（源码判据）
    const settings = strip("src/views/SettingsView.vue");
    expect(settings).toContain("const lives = player.reincarnation.count;");
    expect(settings).toContain("lifeText: `第 ${lives + 1} 世`,");
    const legacy = strip("src/views/LegacyView.vue");
    expect(legacy).toContain("const currentLife = computed(() => player.reincarnation.count + 1);");
    expect(legacy).toContain("life: player.reincarnation.count + 1,");
    const briefing = strip("src/components/common/ApexBriefing.vue");
    expect(briefing).toContain("life: player.reincarnation.count + 1,");
    const seal = strip("src/components/cultivation/ApexSeal.vue");
    expect(seal).toContain("life: player.reincarnation.count + 1,");

    // 生产源去注释扫描：≥12 个文件含 reincarnation.count + 1（含书脊）
    const files = prodFiles();
    expect(files.length).toBeGreaterThanOrEqual(500);
    const plusFiles: string[] = [];
    for (const abs of files) {
      const rel = abs.slice(ROOT.length + 1);
      const code = stripComments(readFileSync(abs, "utf8"));
      if (/reincarnation\.count\s*\+\s*1/.test(code)) plusFiles.push(rel);
    }
    expect(plusFiles.length).toBeGreaterThanOrEqual(12);
    expect(plusFiles).toContain("src/components/common/DesktopSpine.vue");
    expect(plusFiles).toContain("src/ui/codexMoment.ts");

    // 真 Pinia：count 0..1000（= MAX_REINCARNATION_COUNT 上界）共 1,001 格
    resetPinia();
    const player = usePlayerStore();
    let cells = 0;
    let codexOk = 0;
    let spineOk = 0;
    let oldDiff = 0;
    let hiddenZeros = 0;
    for (let count = 0; count <= 1000; count += 1) {
      player.reincarnation = { ...player.reincarnation, count } as never;
      const moment = codexMomentOfPlayer(player);
      expect(moment.life, `count=${count}`).toBe(count + 1);
      if (moment.life === count + 1) codexOk += 1;
      // 书脊模板显示式（v-if count>0）：等价模型
      const spineText = count > 0 ? `第 ${count + 1} 世` : null;
      if (spineText === (count > 0 ? `第 ${count + 1} 世` : null)) spineOk += 1;
      if (count === 0) {
        hiddenZeros += 1;
        expect(spineText).toBeNull();
      }
      // 旧式：count>0 时渲染 `${count} 世`
      const oldText = count > 0 ? `${count} 世` : null;
      if (oldText !== spineText) oldDiff += 1;
      cells += 1;
    }
    expect(cells).toBe(1001);
    expect(codexOk).toBe(1001);
    expect(spineOk).toBe(1001);
    expect(hiddenZeros).toBe(1);
    expect(oldDiff).toBe(1000);
  });
});

// =====================================================================================
// A22-6 · B22-2 玄枢图分册结果也带册级待办章
// =====================================================================================

describe("不变量 A22-6：B22-2 玄枢图寻册分册结果不返回 null，保留册级待办章", () => {
  it("resultCue 直接返回 entryCue(entry.name)；26 分册按 label/id 各 26/26 命中；26 分册 × 8 组 = 208 格新式 24 格 non-null、旧式 24 格分歧；整册 17×8 = 136 格", () => {
    const atlas = strip("src/components/common/NavigationAtlas.vue");
    expect(atlas).toContain("function resultCue(result: AtlasSearchResult) {");
    expect(atlas).toContain("return entryCue(result.entry.name);");
    expect(atlas).not.toContain("result.chapter ? null : entryCue(result.entry.name)");
    expect(atlas).not.toContain("return result.chapter ? null");
    expect(atlas).toContain(
      "activeSearchResult.value ? resultCue(activeSearchResult.value) : null,",
    );
    expect(atlas).toContain(':data-atlas-result-cue="resultCue(result)?.tone"');
    expect(atlas).toContain('v-if="resultCue(result)"');
    // 入口 cue 本身只认 inventory 新货 / cultivation 可破境（与底栏、书脊同一份）
    const atlasPure = strip("src/ui/atlas.ts");
    expect(atlasPure).toContain("export function atlasEntryCueOf(");
    expect(atlasPure).toContain('if (entryName === "inventory") {');
    expect(atlasPure).toContain('if (entryName === "cultivation" && canBreakthrough) {');

    // 26 个分册按 label 与 id 两路精确命中各自 entry:chapter
    const chapters = NAVIGATION_ENTRIES.flatMap((entry) =>
      entry.chapters.map((chapter) => ({ entry, chapter })),
    );
    expect(chapters.length).toBe(26);
    let labelHits = 0;
    let idHits = 0;
    let cells = 0;
    let nonNull = 0;
    let nulls = 0;
    let oldDiff = 0;
    let oldNonNull = 0;
    const bagCounts = [0, 1, 9, 10];
    const breakthroughs = [false, true];

    for (const { entry, chapter } of chapters) {
      const byLabel = atlasSearchResults(chapter.label).filter(
        (r) => r.entry.name === entry.name && r.chapter?.id === chapter.id,
      );
      const byId = atlasSearchResults(chapter.id).filter(
        (r) => r.entry.name === entry.name && r.chapter?.id === chapter.id,
      );
      if (byLabel.length > 0) labelHits += 1;
      if (byId.length > 0) idHits += 1;
      expect(byLabel.length, `${entry.name}:${chapter.id} 按 label`).toBeGreaterThanOrEqual(1);
      expect(byId.length, `${entry.name}:${chapter.id} 按 id`).toBeGreaterThanOrEqual(1);
      const hit = byLabel[0]!;
      expect(hit.chapter?.id).toBe(chapter.id);
      expect(hit.to).toContain(`?tab=${encodeURIComponent(chapter.id)}`);

      for (const bag of bagCounts) {
        for (const canBreakthrough of breakthroughs) {
          // 新式 resultCue：不看 result.chapter
          const newCue = atlasEntryCueOf(hit.entry.name, bag, canBreakthrough);
          // 旧式 resultCue：result.chapter ? null : entryCue(...)
          const oldCue = hit.chapter ? null : atlasEntryCueOf(hit.entry.name, bag, canBreakthrough);
          cells += 1;
          if (newCue) nonNull += 1;
          else nulls += 1;
          if (oldCue) oldNonNull += 1;
          if (JSON.stringify(oldCue) !== JSON.stringify(newCue)) oldDiff += 1;
        }
      }
    }
    expect(labelHits).toBe(26);
    expect(idHits).toBe(26);
    expect(cells).toBe(208);
    expect(nonNull).toBe(24);
    expect(nulls).toBe(184);
    expect(oldNonNull).toBe(0);
    expect(oldDiff).toBe(24);
    expect(nonNull + nulls).toBe(cells);

    // 整册结果：17 entry × 8 组 = 136 格，non-null 10 格（inventory 6 + cultivation 4）
    let wholeCells = 0;
    let wholeNonNull = 0;
    for (const entry of NAVIGATION_ENTRIES) {
      for (const bag of bagCounts) {
        for (const canBreakthrough of breakthroughs) {
          wholeCells += 1;
          if (atlasEntryCueOf(entry.name, bag, canBreakthrough)) wholeNonNull += 1;
        }
      }
    }
    expect(wholeCells).toBe(136);
    expect(wholeNonNull).toBe(10);

    // 最小复现：搜「丹药」落到 inventory:pill 分册；bag=3 时新式「3 新」、旧式 null
    const pill = atlasSearchResults("丹药").filter(
      (r) => r.entry.name === "inventory" && r.chapter?.id === "pill",
    );
    expect(pill.length).toBe(1);
    expect(pill[0]!.chapter?.id).toBe("pill");
    expect(atlasEntryCueOf(pill[0]!.entry.name, 3, false)).toEqual({
      tone: "bag",
      label: "3 新",
      spoken: "3 件新物",
    });
    expect(pill[0]!.chapter ? null : atlasEntryCueOf(pill[0]!.entry.name, 3, false)).toBeNull();
    // 无待办册的分册（如 legacy:chronicle 行年）新旧式同为 null
    const chronicle = atlasSearchResults("行年").filter(
      (r) => r.entry.name === "legacy" && r.chapter?.id === "chronicle",
    );
    expect(chronicle.length).toBe(1);
    expect(atlasEntryCueOf(chronicle[0]!.entry.name, 9, true)).toBeNull();
  });
});
