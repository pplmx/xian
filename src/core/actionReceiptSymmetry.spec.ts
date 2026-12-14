/**
 * 「三条失败都有话说，成功那条没有」—— 这个形状在本仓出现过两次。
 *
 * ## 由来（第 191 轮）
 *
 * 上一轮修了市场购入（`MarketView.buySlot`）。这一轮按同一条线扫，
 * **收徒是同一个形状**:
 *
 * ```ts
 * function doRecruit(): void {
 *   const r = appr.recruit(player.major);
 *   if (r === "full") notify(`槽位已满…`, "warn");
 *   else if (r === "poor") notify("灵石不足,收徒不成", "warn");
 *   // ← 成功那条没有
 * }
 * ```
 *
 * 实测:点「收徒 6,114 石」后页面变了（多一名弟子），而 toast 是空的。
 *
 * ## 为什么这个形状会重复
 *
 * 写这类函数时，人的注意力在**失败路径**上（那才是要想清楚的地方:
 * 灵石不够说什么、槽位满了说什么）。成功路径看起来「界面上自然就变了」，
 * 于是被漏掉。
 *
 * 但对玩家来说恰好相反:成功是他**付了钱**的那一次。失败还有界面上的
 * 禁灰与差额作为线索，成功则只有「某处多了点什么」。
 *
 * ## 这条判据守什么
 *
 * 扫全仓所有「按结果码分支 + notify」的函数:若它列出了**两个以上**失败码分支
 * 却没有任何成功码分支，就点名。
 *
 * 只认 `r === "…"` 这种可机械识别的形状 —— 判据不追求覆盖所有反馈形态,
 * 它只挡这个已经重复过两次的具体形状。
 *
 * ## 故障注入
 *
 * 删掉 `ApprenticeView.doRecruit` 的 `else if (r === "ok")` 分支 → 当场点名那个函数。
 * 把 `FAILURE_CODES` 清空 → 「地基」那条红（它认不出形状了）。
 *
 * ## 第六轮补的两个死角（为何这份判据当初没抓住悬赏交货）
 *
 * 一 码表漏了两条本仓真在用的失败码：`insufficient`（悬赏/贡器：货不够）与
 *    `nobag`（贡器：一件够格的都没有）。`claimBounty` 当时只有 `expired` 被认出来，
 *    于是「写了两条失败分支」这条前提不成立，它整条被跳过。
 * 二 函数体按「缩进后的第一个 `}`」切，遇到**嵌套块**就截断。`claimBounty` 的
 *    分支落在前面那个 `if (…equip) { … }` 之后，截断后一条码都扫不到。
 *    现改为按花括号配对切，并补一条「嵌套块之后的分支也要读到」的地基。
 *
 * 两个死角合起来的后果正是实测：逐单交货 / 贡器交付的成交路**一直没有回执**，
 * 而 `claimBounty` 与 `deliverPicked` 两处都被这条判据漏过（第六轮修，见
 * `core/bountyReceipt.spec`）。
 */
import { describe, expect, it } from "vite-plus/test";
import { walkFiles, isSourceFile, readSource } from "@/test/readSource";
import { stripComments } from "@/test/stripComments";

/** 明确表示失败的返回码 */
const FAILURE_CODES = new Set([
  "poor",
  "full",
  "bagfull",
  "expired",
  "sold",
  "missing",
  "absent",
  "none",
  "blocked",
  "capped",
  "locked",
  "cooling",
  "dead",
  // 第六轮补：悬赏 / 贡器的失败码（此前漏在码表外，见文件头）
  "insufficient",
  "nobag",
  "needsPick",
  "claimed",
]);

interface Finding {
  file: string;
  fn: string;
  failures: string[];
}

/**
 * 按**花括号配对**切函数体。
 *
 * 旧写法是 `/function … \{([\s\S]*?)\n\s*\}/`：非贪婪地在「缩进后的第一个 `}`」
 * 收手 —— 函数里有 `if (…) { … }` 就先截断在那里。实测 `claimBounty` 的
 * 三条结果码分支全在嵌套块之后，整条被漏扫（第六轮）。
 */
function functionBodies(src: string): { fn: string; body: string }[] {
  const out: { fn: string; body: string }[] = [];
  for (const m of src.matchAll(/function (\w+)\([^)]*\)[^{]*\{/g)) {
    const start = m.index! + m[0].length;
    let depth = 1;
    let i = start;
    for (; i < src.length && depth > 0; i += 1) {
      if (src[i] === "{") depth += 1;
      else if (src[i] === "}") depth -= 1;
    }
    out.push({ fn: m[1]!, body: src.slice(start, i - 1) });
  }
  return out;
}

/**
 * 找出「有 ≥2 条失败码分支、但没有任何成功码分支」的函数。
 *
 * 成功码取 `ok` —— 本仓的返回码命名基本一致（`buy` / `recruit` / `consign` 都是）。
 * 不把「非失败码」一律当成功:那样会误判 `missing` 之类的变体。
 */
function findOneSidedReceipts(src: string, file: string): Finding[] {
  const out: Finding[] = [];
  for (const { fn, body } of functionBodies(src)) {
    const codes = [...body.matchAll(/r\s*===\s*"([\w]+)"/g)].map((x) => x[1]!);
    if (codes.length === 0) continue;
    const failures = [...new Set(codes.filter((c) => FAILURE_CODES.has(c)))];
    const successes = codes.filter((c) => c === "ok");
    if (failures.length >= 2 && successes.length === 0) {
      out.push({ file, fn, failures });
    }
  }
  return out;
}

describe("「失败都有话说，成功没有」这个形状", () => {
  it("扫到了足够多的分支函数（防空转）", () => {
    let scanned = 0;
    for (const f of walkFiles("src", isSourceFile)) {
      const src = stripComments(readSource(f));
      scanned += [...src.matchAll(/r\s*===\s*"\w+"/g)].length;
    }
    expect(scanned, "一个结果码分支都没扫到 —— 判据空转").toBeGreaterThan(10);
  });

  it("没有任何函数只给失败发回执", () => {
    const findings: Finding[] = [];
    for (const f of walkFiles("src", isSourceFile)) {
      const src = stripComments(readSource(f));
      findings.push(...findOneSidedReceipts(src, f.replace(/^.*\/src\//, "src/")));
    }
    expect(
      findings,
      "这些函数列了两条以上失败码，却没有一条成功码 —— " +
        "玩家付了钱/花了资源的那一次反倒没有回执。" +
        "（这个形状已经在市场购入与收徒上各出现一次）:" +
        findings.map((x) => `${x.file} ${x.fn}() 只有 ${x.failures.join("/")}`).join(" / "),
    ).toEqual([]);
  });

  it("判据自己认得出这个形状（地基）", () => {
    const bad = `
      function doThing(): void {
        const r = svc.go();
        if (r === "poor") notify("没钱", "warn");
        else if (r === "full") notify("满了", "warn");
      }`;
    expect(findOneSidedReceipts(bad, "x").length, "认不出「只给失败发回执」").toBe(1);

    const good = `
      function doThing(): void {
        const r = svc.go();
        if (r === "poor") notify("没钱", "warn");
        else if (r === "full") notify("满了", "warn");
        else if (r === "ok") notify("成了", "success");
      }`;
    expect(findOneSidedReceipts(good, "x").length, "把写了成功分支的也报出来").toBe(0);

    // 只有一条失败分支的不算:那不是这个形状，可能是别的意思
    const oneFailure = `
      function doThing(): void {
        const r = svc.go();
        if (r === "poor") notify("没钱", "warn");
      }`;
    expect(findOneSidedReceipts(oneFailure, "x").length, "一条失败也算 —— 太宽").toBe(0);

    /*
     * 第六轮地基:分支落在**嵌套块之后**时也必须读到。
     * 旧写法在这里截断,`doThing` 会被当成「没有码」跳过 —— 正是 `claimBounty`
     * 被漏过的原因(装备单先开点选窗,return 之后的交货分支全在块外)。
     */
    const afterNestedBlock = `
      function doThing(idx: number): void {
        const slot = board.find((o) => o.idx === idx);
        if (slot && slot.kind === "equip") {
          pick.value = idx;
          return;
        }
        const r = svc.go();
        if (r === "insufficient") notify("货不够", "warn");
        else if (r === "expired") notify("换新单了", "warn");
      }`;
    const nested = findOneSidedReceipts(afterNestedBlock, "x");
    expect(nested.length, "嵌套块之后的分支被截断了 —— 这个形状会继续漏").toBe(1);
    expect(nested[0]!.fn).toBe("doThing");

    // 新码表本身也要认得出:insufficient / nobag 是失败码,不是中性词
    for (const code of ["insufficient", "nobag", "needsPick", "claimed"]) {
      expect(FAILURE_CODES.has(code), `失败码表漏了 ${code}`).toBe(true);
    }
  });
});
