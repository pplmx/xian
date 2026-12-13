/**
 * 运行时帧预算判定 —— 判据的**判据**。
 *
 * 这一份专治一类退化:判定写在脚本里、只能靠正则扫文本验。实测踩过两次 ——
 * 前面加 `false && ` 让条件恒假、把 `failures.push(...)` 换成一行注释,
 * 两次旧判据都照样绿。抽成纯函数之后,「哪种读数该红」直接由用例回答。
 */
import { describe, expect, it } from "vite-plus/test";
import { judgePerf, type PerfBudget, type FrameStats } from "./perfBudget";

const BUDGET: PerfBudget = {
  maxFrameMs: 100,
  longFramesMax: 2,
  interactiveMaxFrameMs: 300,
  scrollMaxFrameMs: 50,
};

const frame = (max: number, over50ms = 0, frames = 180): FrameStats => ({
  frames,
  max,
  p95: max,
  median: 17,
  over50ms,
});

const reading = (patch: Partial<Parameters<typeof judgePerf>[0]> = {}) => ({
  name: "inventory",
  max: 17,
  over50ms: 0,
  interactive: null as FrameStats | null,
  ...patch,
});

type Reading = Parameters<typeof judgePerf>[0];

/**
 * 一行一例:[读数, 该吐几条, 必含片段, 精确消息]。
 *
 * `count` 钉住"短路 / 不参与"那几档;`contains` 钉住报的是哪一件;
 * **消息形态本身也是契约的那几档**(崩溃 / 页面异常 / 深清单)必须用 `exact`
 * 做 `toEqual` 精确匹配 —— 多一条噪音或消息变形都要红,不许退成 `toContain`。
 */
const CASES: ReadonlyArray<
  [reading: Reading, count: number, contains: string[], exact?: string[]]
> = [
  // 静置段
  [reading(), 0, []],
  [reading({ max: 140 }), 1, ["最差帧 140ms"]],
  [reading({ over50ms: 5 }), 1, ["长帧"]],
  [reading({ crashed: "RENDERER_CRASH", max: 999 }), 1, [], ["inventory: 崩溃 (RENDERER_CRASH)"]],
  [reading({ errors: ["TypeError: x"], max: 999 }), 1, [], ["inventory: 页面异常 (TypeError: x)"]],
  // 交互段 —— 从前采样器在交互开始前就停了,「翻批/开弹窗卡不卡」从来没被量过
  [reading({ interactive: frame(400) }), 1, ["交互段最差帧 400ms"]],
  [reading({ interactive: frame(267, 8) }), 0, []],
  [reading({ interactive: null }), 0, []],
  [reading({ interactive: frame(0, 0, 0) }), 0, []],
  // 同样 267ms:按静置判是红的(>100),按交互判是绿的(≤300)—— 两段各有各的预算
  [reading({ max: 267 }), 1, ["最差帧 267ms"]],
  [reading({ interactive: frame(267) }), 0, []],
  // 滚动段单独成段:交互段那几拍尖峰(100~267ms)会掩盖滚动的小成本
  [reading({ scroll: frame(120) }), 1, ["滚动段最差帧 120ms"]],
  [reading({ scroll: frame(17) }), 0, []],
  [reading({ scroll: null }), 0, []],
  [reading({ scroll: frame(0, 0, 0) }), 0, []],
  // 同样 100ms:按滚动判红(>50),按交互判绿(≤300)—— 不许合并成一档
  [reading({ scroll: frame(100) }), 1, ["滚动段最差帧 100ms"]],
  [reading({ interactive: frame(100) }), 0, []],
  // 深清单 DOM
  [
    reading({ peakDom: [{ label: "法宝全册峰值", nodes: 1200, limit: 1100 }] }),
    1,
    [],
    ["inventory: 法宝全册峰值 DOM 1200 > 1100"],
  ],
  [reading({ peakDom: [{ label: "x", nodes: 1100, limit: 1100 }] }), 0, []],
  [
    reading({
      peakDom: [
        { label: "A", nodes: 9, limit: 1 },
        { label: "B", nodes: 2, limit: 1 },
        { label: "C", nodes: 1, limit: 1 },
      ],
    }),
    2,
    [],
  ],
];

/** gate=false 时只报崩溃与异常 —— 非参与视图不该因帧率被拦 */
const GATED_OFF: ReadonlyArray<[reading: Reading, count: number, contains: string[]]> = [
  [reading({ max: 999 }), 0, []],
  [reading({ crashed: "X" }), 1, ["崩溃"]],
];

describe("运行时帧预算 · 判定表", () => {
  it("静置 / 交互 / 滚动 / 深清单各按自己的预算判定", () => {
    for (const [input, count, contains, exact] of CASES) {
      const out = judgePerf(input, BUDGET);
      expect(out, `读数 ${input.name} 的条数`).toHaveLength(count);
      if (exact) expect(out, `读数 ${input.name} 的消息形态`).toEqual(exact);
      for (const piece of contains) expect(out.join("\n"), input.name).toContain(piece);
    }
  });

  it("gate=false 时帧率不参与,崩溃仍拦", () => {
    for (const [input, count, contains] of GATED_OFF) {
      const out = judgePerf(input, BUDGET, false);
      expect(out, `读数 ${input.name} 的条数`).toHaveLength(count);
      for (const piece of contains) expect(out.join("\n"), input.name).toContain(piece);
    }
  });
});
