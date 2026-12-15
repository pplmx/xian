/**
 * 形式化验证 · B10 / B11 / B12：码点裁名、导入检视与坏片提示（NL / IM / CN 组）
 *
 * 本组把三项既有收口从「代表性回归样例」扩成显式命题 + 有限定义域全枚举：
 *
 * ```text
 *   B10  src/utils/nameLimit.ts 的 clipName / nameLength 与 stores/player.ts 的 setName
 *   B11  src/core/save.ts 的 inspectImportText / importRejectReason
 *   B12  src/utils/storage.ts 的 rememberCorruptedNotice / recallCorruptedNotice /
 *        forgetCorruptedNotice
 * ```
 *
 * 判据（NL-1~NL-4 / IM-1~IM-4 / CN-1~CN-3，共 11 条）：
 *
 * ```text
 *   NL-1  clipName 裁出的是原串的**码点前缀**：长度恰为 refClipCount(n, max)，
 *         结果码点数 ≤ max（max > 0 时），且不切开合法代理对（well-formed 输入输出仍
 *         well-formed；UTF-16 切口不落在合法代理对中间）；max 为 NaN 时按 0 处理
 *   NL-2  nameLength 与独立码点扫描器、`[...s].length`、`s.length − 合法代理对数`
 *         三者一致；孤立代理（lone surrogate）逐码元计 1
 *   NL-3  clipName 幂等（clip(clip(s, m), m) = clip(s, m)）；max ≤ 0 与 NaN 一律 `""`；
 *         max ≥ 码点数（含 Infinity）饱和为原串；默认参数 = NAME_MAX = 8；
 *         PLAYER_NAME_MAX 是 NAME_MAX 的别名
 *   NL-4  player.setName 同口径：先 trim，全空白保留原名（不存空串）；否则
 *         name = clipName(trimmed, PLAYER_NAME_MAX)，同样满足码点数 ≤ 8、码点前缀、
 *         不切代理对；裁后无首尾空白的名字二次调用不动
 *   IM-1  exportedAt 缺失或坏值不拒：inspect 仍返回结果且 exportedAt=null；有限数字
 *         原样保留（含 0 / 负数 / 小数 / 1e308）；JSON 溢出 ±1e400 解析为 ±Infinity
 *         后归 null；导出时间不改变 inspect 的其他字段，也不改变导入裁定
 *   IM-2  data.player 原始值（5 / "bad" / 0 / false / "" 等）→ missingCritical=true、
 *         skipped 含 player、importRejectReason 恰为「存档缺少关键数据(player)」；
 *         player 缺栏 / null / 对象 / 数组 → missingCritical=false 且导入放行（缺栏与
 *         null 仍在 skipped 点名）；此域上 missingCritical ⇔ 导入拒绝
 *   IM-3  无 declared skipped 的 6×10×20×3 载荷矩阵上，两条路同判：
 *         importRejectReason === null ⇔ inspect 非空 && !tooNew && !missingCritical
 *         （inspect 为空 ⇔ 导入拒绝；tooNew 与缺片各自由同一字段解释）
 *   IM-4  missingCritical 以**实际 data** 判定而非 skipped 元数据：
 *         gameMissing = typeof data.game !== "object" || data.game === null，
 *         missingCritical = gameMissing || playerPrimitive；declared skipped 只影响
 *         展示用 skipped 清单（声明项先于推断缺失、去重保序）。skipped 声明 game 而
 *         data.game 有效 → missingCritical=false、skipped 仍含 game、导入放行；
 *         skipped 声明与实际冲突不改变导入裁定
 *   CN-1  remember → recall 往返：输出 = 去重保序（首次出现次序）后的输入；空输入不写
 *         不擦；再次 remember 是替换不是合并；重复 remember 幂等
 *   CN-2  recall 坏值回空：缺键 / 空串 / 非法 JSON / 截断 JSON / 非数组 JSON 一律 []；
 *         数组中非字符串元素被丢弃、字符串元素按原序保留（空串是字符串保留）；
 *         read 侧不去重（写入侧 remember 已去重）；读存储抛错或无 localStorage 时回 []
 *   CN-3  forget 只删 `xuanshu.notice.corrupt`，幂等且不碰其他键；forget 后可重新
 *         remember；setItem / removeItem 抛错不抛给调用方（保留旧提示或维持空态）；
 *         无 localStorage 时三个入口都不抛
 * ```
 *
 * 未证边界（详见 docs/verification/invariants.md 第四十一组与 §8）：
 *
 * ```text
 *   · setName 的「先 trim 再 clip」在首裁结果以空白结尾时不是不动点：
 *     "abcdefg hijk" → "abcdefg " → 再 setName 得 "abcdefg"（第二次 trim 吃掉尾部空白）；
 *     这是既有 trim-before-clip 语义，本组只证单次调用契约，不把它冒充幂等。
 *   · 按码点裁剪不是按 grapheme cluster 裁剪：ZWJ 家庭 emoji 等字素簇可能在码点边界
 *     被切开（输出仍是合法码点、不切代理对）；契约口径是码点。
 *   · max 为非 number（字符串 / 对象）属类型外调用，不在本组命题内。
 *   · B11 载荷域是 JSON 文本可达值（NaN / undefined 不可表示；±Infinity 仅经 1e400
 *     这类溢出实参产生，已在 exportedAt 上单独覆盖）。
 *   · B12 的 writesBlocked 写闸属模块态，本 spec 不调用 blockSaveWrites 以避免污染
 *     同文件后续用例；写闸由 storage 的只读页路径与既有判据负责。
 * ```
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { clipName, nameLength, NAME_MAX } from "@/utils/nameLimit";
import { PLAYER_NAME_MAX, usePlayerStore } from "@/stores/player";
import { rollLinggen } from "@/core/linggenGen";
import { RandomService, mulberry32 } from "@/utils/random";
import { importRejectReason, inspectImportText } from "@/core/save";
import {
  LEGACY_GAME_ID,
  PERSISTED_STORES,
  SAVE_PREFIX,
  SAVE_VERSION,
  forgetCorruptedNotice,
  recallCorruptedNotice,
  rememberCorruptedNotice,
} from "@/utils/storage";

function expectNoFailures(failures: string[], label: string): void {
  expect(failures.slice(0, 20), `${label}（共 ${failures.length} 条不符）`).toEqual([]);
}

// ---------------------------------------------------------------------------
// B10：码点口径的参考模型与输入语料
// ---------------------------------------------------------------------------

function isHighSurrogate(unit: number): boolean {
  return unit >= 0xd800 && unit <= 0xdbff;
}

function isLowSurrogate(unit: number): boolean {
  return unit >= 0xdc00 && unit <= 0xdfff;
}

/** 独立码点扫描器（不复用 `[...s]`）：合法代理对合成一个码点，孤立代理各计一个码元。 */
function refCodePoints(text: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const unit = text.charCodeAt(i);
    if (isHighSurrogate(unit) && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (isLowSurrogate(next)) {
        out.push(text.slice(i, i + 2));
        i += 1;
        continue;
      }
    }
    out.push(text.charAt(i));
  }
  return out;
}

function hasLoneSurrogate(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    const unit = text.charCodeAt(i);
    if (isHighSurrogate(unit)) {
      if (i + 1 < text.length && isLowSurrogate(text.charCodeAt(i + 1))) {
        i += 1;
        continue;
      }
      return true;
    }
    if (isLowSurrogate(unit)) return true;
  }
  return false;
}

function refClipCount(codePointCount: number, max: number): number {
  if (Number.isNaN(max) || max <= 0) return 0;
  return Math.min(codePointCount, Math.floor(max));
}

function refClip(text: string, max: number): string {
  const tokens = refCodePoints(text);
  return tokens.slice(0, refClipCount(tokens.length, max)).join("");
}

const NAME_TOKENS = ["a", "玄", "😀", "\uD83D", "\uDE00"] as const;

function tokenProduct(maxLen: number): string[] {
  const all: string[] = [""];
  let level: string[] = [""];
  for (let len = 1; len <= maxLen; len += 1) {
    const next: string[] = [];
    for (const prefix of level) {
      for (const token of NAME_TOKENS) next.push(prefix + token);
    }
    all.push(...next);
    level = next;
  }
  return all;
}

const CURATED_NAME_STRINGS = [
  "",
  "a",
  "abcdefghij",
  "玄枢录",
  "玄枢录一二三四五六七八九十",
  "😀",
  "😀".repeat(8),
  "😀".repeat(10),
  "a😀b😀c😀d😀e",
  "𠀀".repeat(10),
  "𝐀𝐁𝐂𝐃𝐄",
  "👨‍👩‍👧".repeat(3),
  "e\u0301".repeat(10),
  "🇨🇳".repeat(6),
  "\u0000\uD83D\uDE00\uFFFF",
  "\uD83D",
  "\uDE00",
  "a\uD83Db",
  "\uDE00\uD83D",
  "\uD83D\uD83D\uDE00",
  "\uD83D\uDE00\uD83D",
  " 玄枢录 ",
  "😀 玄枢录 😀",
  "abcdefg hijk",
  "护士".repeat(10),
];

/**
 * 5 个 token 的所有 0..4 元拼接（781 条序列 / 696 个唯一串，`😀` 与高+低两个 token
 * 会拼出同一串）+ 25 条代表性语料，去重后共 713 条全量扫描。
 */
const B10_STRINGS = [...new Set([...tokenProduct(4), ...CURATED_NAME_STRINGS])];

const B10_MAXES: { label: string; max: number }[] = [
  { label: "-Infinity", max: -Infinity },
  { label: "-1e308", max: -1e308 },
  { label: "-100", max: -100 },
  { label: "-1", max: -1 },
  { label: "-0.5", max: -0.5 },
  { label: "-0", max: -0 },
  { label: "0", max: 0 },
  { label: "0.5", max: 0.5 },
  { label: "0.9", max: 0.9 },
  { label: "1", max: 1 },
  { label: "1.5", max: 1.5 },
  { label: "7", max: 7 },
  { label: "7.9", max: 7.9 },
  { label: "8", max: 8 },
  { label: "8.9", max: 8.9 },
  { label: "9", max: 9 },
  { label: "10", max: 10 },
  { label: "20", max: 20 },
  { label: "100", max: 100 },
  { label: "1e308", max: 1e308 },
  { label: "Infinity", max: Infinity },
  { label: "NaN", max: NaN },
];

describe("B10 码点裁名与名字长度（NL）", () => {
  it("NL-1 clipName 是码点前缀、长度受 max 约束且不切代理对", () => {
    const failures: string[] = [];
    let scanned = 0;
    let positiveBoundCells = 0;
    let wellFormedOutputCells = 0;

    for (const text of B10_STRINGS) {
      const tokens = refCodePoints(text);
      const n = tokens.length;
      const inputWellFormed = !hasLoneSurrogate(text);
      for (const { label, max } of B10_MAXES) {
        scanned += 1;
        const out = clipName(text, max);
        const k = refClipCount(n, max);
        const want = tokens.slice(0, k).join("");
        if (out !== want) {
          failures.push(
            `prefix 不符 text=${JSON.stringify(text)} max=${label}: got ${JSON.stringify(out)} want ${JSON.stringify(want)}`,
          );
        }
        if (nameLength(out) !== k) {
          failures.push(
            `码点数不符 text=${JSON.stringify(text)} max=${label}: ${nameLength(out)} ≠ ${k}`,
          );
        }
        if (!text.startsWith(out)) {
          failures.push(`非 UTF-16 前缀 text=${JSON.stringify(text)} max=${label}`);
        }
        const cut = out.length;
        if (
          cut > 0 &&
          cut < text.length &&
          isHighSurrogate(text.charCodeAt(cut - 1)) &&
          isLowSurrogate(text.charCodeAt(cut))
        ) {
          failures.push(`切口落在代理对中间 text=${JSON.stringify(text)} max=${label}`);
        }
        if (inputWellFormed) {
          if (hasLoneSurrogate(out)) {
            failures.push(`合法输入产生了孤立代理 text=${JSON.stringify(text)} max=${label}`);
          } else {
            wellFormedOutputCells += 1;
          }
        }
        if (max > 0) {
          positiveBoundCells += 1;
          if (nameLength(out) > max) {
            failures.push(`码点数 ${nameLength(out)} > max ${label}`);
          }
        } else if (out !== "") {
          failures.push(`max=${label} 非正却未裁空 text=${JSON.stringify(text)}`);
        }
      }
    }

    expect(B10_STRINGS.length, "名字语料少于下限").toBeGreaterThanOrEqual(700);
    expect(scanned, "NL-1 扫描格数少于下限").toBeGreaterThanOrEqual(15000);
    expect(positiveBoundCells, "max>0 格数少于下限").toBeGreaterThanOrEqual(9500);
    expect(wellFormedOutputCells, "合法输入格数少于下限").toBeGreaterThanOrEqual(2500);
    expectNoFailures(failures, "NL-1 失败");
  });

  it("NL-2 nameLength 与独立码点计数 / [...s].length 同口径", () => {
    const failures: string[] = [];
    let withPairs = 0;
    let withLone = 0;
    let plainAscii = 0;

    for (const text of B10_STRINGS) {
      const tokens = refCodePoints(text);
      const pairCount = tokens.filter((token) => token.length === 2).length;
      const expected = tokens.length;
      if (pairCount > 0) withPairs += 1;
      if (hasLoneSurrogate(text)) withLone += 1;
      if (text.length === expected) plainAscii += 1;
      if (nameLength(text) !== expected) {
        failures.push(
          `nameLength 不符 text=${JSON.stringify(text)}: ${nameLength(text)} ≠ ${expected}`,
        );
      }
      // nameLength 的实现就是 `[...s]` 逐码点；这里逐字对齐那条口径。
      // oxlint-disable-next-line typescript/no-misused-spread
      if ([...text].length !== expected) {
        failures.push(`[...s].length 不符 text=${JSON.stringify(text)}`);
      }
      if (text.length - pairCount !== expected) {
        failures.push(`UTF-16 长度折算不符 text=${JSON.stringify(text)}`);
      }
    }

    expect(B10_STRINGS.length).toBeGreaterThanOrEqual(700);
    expect(withPairs, "含代理对的语料少于下限").toBeGreaterThanOrEqual(400);
    expect(withLone, "含孤立代理的语料少于下限").toBeGreaterThanOrEqual(550);
    expect(plainAscii, "无代理对的语料少于下限").toBeGreaterThanOrEqual(250);
    expectNoFailures(failures, "NL-2 失败");
  });

  it("NL-3 幂等、max≤0 空串、默认参数与饱和", () => {
    const failures: string[] = [];
    let scanned = 0;
    let idempotentCells = 0;
    let zeroCells = 0;
    let saturatedCells = 0;
    let defaultCells = 0;

    for (const text of B10_STRINGS) {
      const n = refCodePoints(text).length;
      const dflt = clipName(text);
      defaultCells += 1;
      if (dflt !== clipName(text, NAME_MAX)) {
        failures.push(`默认参数 ≠ clipName(text, NAME_MAX) text=${JSON.stringify(text)}`);
      }
      if (dflt !== refClip(text, NAME_MAX)) {
        failures.push(`默认裁剪不符 text=${JSON.stringify(text)}`);
      }
      if (nameLength(dflt) !== Math.min(n, NAME_MAX)) {
        failures.push(`默认裁剪码点数不符 text=${JSON.stringify(text)}`);
      }
      for (const { label, max } of B10_MAXES) {
        scanned += 1;
        const out = clipName(text, max);
        if (clipName(out, max) !== out) {
          failures.push(`clipName 不幂等 text=${JSON.stringify(text)} max=${label}`);
        } else {
          idempotentCells += 1;
        }
        if (Number.isNaN(max) || max <= 0) {
          zeroCells += 1;
          if (out !== "") {
            failures.push(`max=${label} 未裁空 text=${JSON.stringify(text)}`);
          }
        }
        if (max >= n) {
          saturatedCells += 1;
          if (out !== text) {
            failures.push(`max=${label} ≥ n=${n} 未饱和为原串 text=${JSON.stringify(text)}`);
          }
        }
      }
    }

    expect(NAME_MAX).toBe(8);
    expect(PLAYER_NAME_MAX).toBe(NAME_MAX);
    expect(defaultCells).toBe(B10_STRINGS.length);
    expect(scanned).toBeGreaterThanOrEqual(15000);
    expect(zeroCells, "max≤0 / NaN 格数少于下限").toBeGreaterThanOrEqual(5600);
    expect(idempotentCells).toBe(scanned);
    expect(saturatedCells, "饱和格数少于下限").toBeGreaterThanOrEqual(6500);
    expectNoFailures(failures, "NL-3 失败");
  });

  it("NL-4 player.setName 同口径：trim、全空白保留原名、码点裁剪与不切代理对", () => {
    setActivePinia(createPinia());
    const player = usePlayerStore();
    const profile = rollLinggen(new RandomService(mulberry32(7)));
    const baselines = ["旧名", "😀基"];
    const inputs = [
      "",
      "   ",
      "\t\n",
      "\u3000",
      "新名",
      " 新名 ",
      "😀".repeat(10),
      "😀".repeat(8),
      "a😀b😀c😀d😀e",
      "玄枢录一二三四五六七八九十",
      "  😀  ",
      "𠀀".repeat(10),
      "e\u0301".repeat(10),
      "👨‍👩‍👧".repeat(3),
      "abcdefg hijk",
      "abc defg h",
      "  a  b  ",
      "\uD83D",
      "a\uD83Db",
      "\uDE00\uD83D",
      "护士护士护士护士护士",
      "  long name with spaces  ",
    ];
    const failures: string[] = [];
    let scanned = 0;
    let blankKept = 0;
    let clipped = 0;
    let stableIdempotent = 0;
    let whitespaceBoundary = 0;

    for (const baseline of baselines) {
      for (const input of inputs) {
        scanned += 1;
        player.initCharacter(baseline, profile);
        player.setName(input);
        const trimmed = input.trim();
        if (trimmed === "") {
          blankKept += 1;
          if (player.name !== baseline) {
            failures.push(
              `全空白输入未保留原名 input=${JSON.stringify(input)}: ${JSON.stringify(player.name)} ≠ ${JSON.stringify(baseline)}`,
            );
          }
          continue;
        }
        clipped += 1;
        const want = refClip(trimmed, PLAYER_NAME_MAX);
        if (player.name !== want) {
          failures.push(
            `setName 结果不符 input=${JSON.stringify(input)}: got ${JSON.stringify(player.name)} want ${JSON.stringify(want)}`,
          );
        }
        if (player.name !== clipName(trimmed, PLAYER_NAME_MAX)) {
          failures.push(`setName 未复用 clipName 口径 input=${JSON.stringify(input)}`);
        }
        if (nameLength(player.name) > PLAYER_NAME_MAX) {
          failures.push(`setName 结果超上限 input=${JSON.stringify(input)}`);
        }
        if (!trimmed.startsWith(player.name)) {
          failures.push(`setName 结果不是 trimmed 的前缀 input=${JSON.stringify(input)}`);
        }
        const cut = player.name.length;
        if (
          cut > 0 &&
          cut < trimmed.length &&
          isHighSurrogate(trimmed.charCodeAt(cut - 1)) &&
          isLowSurrogate(trimmed.charCodeAt(cut))
        ) {
          failures.push(`setName 切开了代理对 input=${JSON.stringify(input)}`);
        }
        if (!hasLoneSurrogate(trimmed) && hasLoneSurrogate(player.name)) {
          failures.push(`setName 产生了孤立代理 input=${JSON.stringify(input)}`);
        }
        if (player.name === player.name.trim()) {
          stableIdempotent += 1;
          const before = player.name;
          player.setName(player.name);
          if (player.name !== before) {
            failures.push(`setName 对已规范名不是不动点 input=${JSON.stringify(input)}`);
          }
        } else {
          whitespaceBoundary += 1;
        }
      }
    }

    expect(scanned, "NL-4 调用格数少于下限").toBeGreaterThanOrEqual(40);
    expect(blankKept, "全空白格数少于下限").toBeGreaterThanOrEqual(8);
    expect(clipped, "裁剪格数少于下限").toBeGreaterThanOrEqual(30);
    expect(stableIdempotent, "稳定幂等格数少于下限").toBeGreaterThanOrEqual(25);
    expect(whitespaceBoundary, "应以空白结尾的裁后边界样本缺失").toBeGreaterThanOrEqual(2);
    expectNoFailures(failures, "NL-4 失败");
  });
});

// ---------------------------------------------------------------------------
// B11：导入检视与导入裁定
// ---------------------------------------------------------------------------

interface PayloadFields {
  game?: unknown;
  version?: unknown;
  data?: unknown;
  exportedAt?: unknown;
  skipped?: unknown;
  rawExportedAtToken?: string;
}

function payloadText(fields: PayloadFields): string {
  const { rawExportedAtToken, ...rest } = fields;
  const obj: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(rest)) {
    if (value !== undefined) obj[key] = value;
  }
  if (rawExportedAtToken !== undefined) {
    const base = JSON.stringify(obj);
    return `{"exportedAt":${rawExportedAtToken}${base === "{}" ? "" : `,${base.slice(1)}`}`;
  }
  return JSON.stringify(obj);
}

const BASE_SAVES: { label: string; fields: PayloadFields; accepted: boolean }[] = [
  {
    label: "有效档 xuanshu",
    fields: {
      game: "xuanshu",
      version: SAVE_VERSION,
      data: { game: { started: true }, player: { name: "张三", major: 2, sub: 3 } },
    },
    accepted: true,
  },
  {
    label: "旧标识档",
    fields: {
      game: LEGACY_GAME_ID,
      version: 1,
      data: { game: { started: true }, player: { name: "李四", major: 1, sub: 0 } },
    },
    accepted: true,
  },
  {
    label: "缺 player 档",
    fields: { game: "xuanshu", version: SAVE_VERSION, data: { game: { started: true } } },
    accepted: true,
  },
  {
    label: "player=5",
    fields: {
      game: "xuanshu",
      version: 1,
      data: { game: { started: true }, player: 5 },
    },
    accepted: false,
  },
  {
    label: 'player="bad"',
    fields: {
      game: "xuanshu",
      version: 1,
      data: { game: { started: true }, player: "bad" },
    },
    accepted: false,
  },
  {
    label: "缺 data 段",
    fields: { game: "xuanshu", version: SAVE_VERSION },
    accepted: false,
  },
];

const EXPORTED_AT_VARIANTS: {
  label: string;
  value?: unknown;
  raw?: string;
  expected: number | null;
}[] = [
  { label: "absent", expected: null },
  { label: "null", value: null, expected: null },
  { label: "0", value: 0, expected: 0 },
  { label: "-1", value: -1, expected: -1 },
  { label: "1.5", value: 1.5, expected: 1.5 },
  { label: "1700000000000", value: 1_700_000_000_000, expected: 1_700_000_000_000 },
  { label: "1e308", value: 1e308, expected: 1e308 },
  { label: '"1700000000000"', value: "1700000000000", expected: null },
  { label: '"bad"', value: "bad", expected: null },
  { label: "true", value: true, expected: null },
  { label: "false", value: false, expected: null },
  { label: "{}", value: {}, expected: null },
  { label: "[]", value: [], expected: null },
  { label: "1e400(raw)", raw: "1e400", expected: null },
  { label: "-1e400(raw)", raw: "-1e400", expected: null },
];

describe("B11 导入检视与导入裁定（IM）", () => {
  it("IM-1 exportedAt 缺失/坏值不拒且 exportedAt=null，其他字段与导入裁定不变", () => {
    const failures: string[] = [];
    let scanned = 0;
    let acceptedCells = 0;
    let rejectedCells = 0;
    let nullExportCells = 0;
    let finiteExportCells = 0;
    const comparedFields = [
      "name",
      "realmLabel",
      "version",
      "tooNew",
      "skipped",
      "missingCritical",
    ] as const;

    for (const base of BASE_SAVES) {
      const baseText = payloadText(base.fields);
      const baseline = inspectImportText(baseText);
      if (baseline === null) {
        failures.push(`${base.label}: 缺 exportedAt 的基线 inspects 竟然为 null`);
        continue;
      }
      const baselineReject = importRejectReason(baseText);
      if (base.accepted && baselineReject !== null) {
        failures.push(`${base.label}: 基线应通过导入校验，实际 ${baselineReject}`);
      }
      if (!base.accepted && baselineReject === null) {
        failures.push(`${base.label}: 基线应被导入校验拒绝`);
      }
      if (baseline.exportedAt !== null) {
        failures.push(`${base.label}: 缺 exportedAt 基线应为 null`);
      }

      for (const variant of EXPORTED_AT_VARIANTS) {
        scanned += 1;
        const text =
          variant.raw !== undefined
            ? payloadText({ ...base.fields, rawExportedAtToken: variant.raw })
            : payloadText({ ...base.fields, exportedAt: variant.value });
        const info = inspectImportText(text);
        if (info === null) {
          failures.push(`${base.label} + exportedAt=${variant.label}: inspect 返回 null`);
          continue;
        }
        if (!Object.is(info.exportedAt, variant.expected)) {
          failures.push(
            `${base.label} + exportedAt=${variant.label}: exportedAt=${String(info.exportedAt)} ≠ ${String(variant.expected)}`,
          );
        }
        if (variant.expected === null) nullExportCells += 1;
        else finiteExportCells += 1;
        for (const field of comparedFields) {
          if (JSON.stringify(info[field]) !== JSON.stringify(baseline[field])) {
            failures.push(
              `${base.label} + exportedAt=${variant.label}: 字段 ${field} 随 exportedAt 改变`,
            );
          }
        }
        const reject = importRejectReason(text);
        if (reject !== baselineReject) {
          failures.push(`${base.label} + exportedAt=${variant.label}: 导入裁定随 exportedAt 改变`);
        }
        if (base.accepted) {
          acceptedCells += 1;
          if (reject !== null || info.missingCritical) {
            failures.push(`${base.label} + exportedAt=${variant.label}: 合法档被拒或标 critical`);
          }
        } else {
          rejectedCells += 1;
          if (reject === null || !info.missingCritical) {
            failures.push(`${base.label} + exportedAt=${variant.label}: 缺片/原始值档未与校验同判`);
          }
        }
      }
    }

    expect(scanned, "IM-1 扫描格数少于下限").toBeGreaterThanOrEqual(90);
    expect(acceptedCells, "合法档格数少于下限").toBeGreaterThanOrEqual(45);
    expect(rejectedCells, "拒绝档格数少于下限").toBeGreaterThanOrEqual(30);
    expect(nullExportCells, "exportedAt=null 格数少于下限").toBeGreaterThanOrEqual(60);
    expect(finiteExportCells, "exportedAt 有限数字格数少于下限").toBeGreaterThanOrEqual(18);
    expectNoFailures(failures, "IM-1 失败");
  });

  it("IM-2 data.player 原始值 → missingCritical=true 且与 importRejectReason 同判", () => {
    const playerShapes: { label: string; present: boolean; value?: unknown }[] = [
      { label: "absent", present: false },
      { label: "null", present: true, value: null },
      { label: "0", present: true, value: 0 },
      { label: "-1", present: true, value: -1 },
      { label: "1.5", present: true, value: 1.5 },
      { label: "5", present: true, value: 5 },
      { label: "1e308", present: true, value: 1e308 },
      { label: '""', present: true, value: "" },
      { label: '"bad"', present: true, value: "bad" },
      { label: "true", present: true, value: true },
      { label: "false", present: true, value: false },
      { label: "plain object", present: true, value: { name: "x", major: 1, sub: 0 } },
      { label: "empty object", present: true, value: {} },
      { label: "empty array", present: true, value: [] },
      { label: "array [1]", present: true, value: [1] },
    ];
    const gameIds = ["xuanshu", LEGACY_GAME_ID];
    const versions = [1, SAVE_VERSION];
    const exportedAts = [undefined, 1_700_000_000_000];
    const failures: string[] = [];
    let scanned = 0;
    let primitiveCells = 0;
    let targetCells = 0;
    let acceptedCells = 0;

    for (const shape of playerShapes) {
      const rawValue = shape.present ? shape.value : undefined;
      const playerPrimitive =
        rawValue !== undefined && rawValue !== null && typeof rawValue !== "object";
      const playerInSkipped =
        rawValue === undefined || rawValue === null || typeof rawValue !== "object";
      for (const gameId of gameIds) {
        for (const version of versions) {
          for (const exportedAt of exportedAts) {
            scanned += 1;
            const data = shape.present
              ? { game: { started: true }, player: shape.value }
              : { game: { started: true } };
            const text = payloadText({ game: gameId, version, data, exportedAt });
            const info = inspectImportText(text);
            const reject = importRejectReason(text);
            if (info === null) {
              failures.push(`player=${shape.label}: inspect 返回 null`);
              continue;
            }
            if (info.missingCritical !== playerPrimitive) {
              failures.push(
                `player=${shape.label}: missingCritical=${info.missingCritical} 应为 ${playerPrimitive}`,
              );
            }
            if (info.skipped.includes("player") !== playerInSkipped) {
              failures.push(`player=${shape.label}: skipped 是否点名 player 不符`);
            }
            if (playerPrimitive) {
              primitiveCells += 1;
              if (shape.label === "5" || shape.label === '"bad"') targetCells += 1;
              if (reject !== "存档缺少关键数据(player)") {
                failures.push(`player=${shape.label}: 导入拒绝信息不符: ${String(reject)}`);
              }
            } else {
              acceptedCells += 1;
              if (reject !== null) {
                failures.push(`player=${shape.label}: 非原始值却被导入拒绝`);
              }
            }
            if ((reject !== null) !== info.missingCritical) {
              failures.push(`player=${shape.label}: 导入拒绝与 missingCritical 不同判`);
            }
          }
        }
      }
    }

    expect(scanned, "IM-2 扫描格数少于下限").toBeGreaterThanOrEqual(120);
    expect(primitiveCells, "原始值格数少于下限").toBeGreaterThanOrEqual(60);
    expect(targetCells, '5 / "bad" 格数少于下限').toBeGreaterThanOrEqual(16);
    expect(acceptedCells, "非原始值格数少于下限").toBeGreaterThanOrEqual(40);
    expectNoFailures(failures, "IM-2 失败");
  });

  it("IM-3 无 skipped 元数据的载荷矩阵上 inspect 与 importRejectReason 同判", () => {
    const gameAxis: { label: string; value: unknown }[] = [
      { label: '"xuanshu"', value: "xuanshu" },
      { label: "LEGACY_GAME_ID", value: LEGACY_GAME_ID },
      { label: '"other"', value: "other" },
      { label: '"Xuanshu"', value: "Xuanshu" },
      { label: "5", value: 5 },
      { label: "absent", value: undefined },
    ];
    const versionAxis: { label: string; value: unknown }[] = [
      { label: "absent", value: undefined },
      { label: "null", value: null },
      { label: '"1"', value: "1" },
      { label: "0", value: 0 },
      { label: "1", value: 1 },
      { label: "SAVE_VERSION", value: SAVE_VERSION },
      { label: "1.5", value: 1.5 },
      { label: "-1", value: -1 },
      { label: "SAVE_VERSION+1", value: SAVE_VERSION + 1 },
      { label: "SAVE_VERSION+2", value: SAVE_VERSION + 2 },
    ];
    const dataAxis: { label: string; value: unknown }[] = [
      { label: "absent", value: undefined },
      { label: "null", value: null },
      { label: "5", value: 5 },
      { label: '"bad"', value: "bad" },
      { label: "true", value: true },
      { label: "[]", value: [] },
      { label: "{}", value: {} },
      { label: "{game:null}", value: { game: null } },
      { label: "{game:5}", value: { game: 5 } },
      { label: '{game:"bad"}', value: { game: "bad" } },
      { label: "{game:[]}", value: { game: [] } },
      { label: "{game:{started:true}}", value: { game: { started: true } } },
      { label: "{game,player:null}", value: { game: { started: true }, player: null } },
      { label: "{game,player:5}", value: { game: { started: true }, player: 5 } },
      { label: '{game,player:"bad"}', value: { game: { started: true }, player: "bad" } },
      { label: "{game,player:[]}", value: { game: { started: true }, player: [] } },
      {
        label: "{game,player:{name:x}}",
        value: { game: { started: true }, player: { name: "x", major: 1, sub: 0 } },
      },
      { label: "{player:{name:x}}", value: { player: { name: "x" } } },
      { label: "{game:null,player:5}", value: { game: null, player: 5 } },
      { label: "{game:{},player:false}", value: { game: {}, player: false } },
    ];
    const exportedAtAxis: { label: string; value: unknown }[] = [
      { label: "absent", value: undefined },
      { label: "number", value: 1_700_000_000_000 },
      { label: '"bad"', value: "bad" },
    ];
    const nonObjectTexts = ["", "  ", "not json", "{", "null", "[]", "5", '"text"', "true"];
    const failures: string[] = [];
    let scanned = 0;
    let nullInspections = 0;
    let tooNewCells = 0;
    let criticalCells = 0;
    let acceptedCells = 0;
    let missingExportCells = 0;

    for (const game of gameAxis) {
      for (const version of versionAxis) {
        for (const data of dataAxis) {
          for (const exportedAt of exportedAtAxis) {
            scanned += 1;
            const text = payloadText({
              game: game.value,
              version: version.value,
              data: data.value,
              exportedAt: exportedAt.value,
            });
            const info = inspectImportText(text);
            const reject = importRejectReason(text);
            const canImport = info !== null && !info.tooNew && !info.missingCritical;
            if (exportedAt.label === "absent") missingExportCells += 1;
            if ((reject === null) !== canImport) {
              failures.push(
                `game=${game.label} version=${version.label} data=${data.label} exportedAt=${exportedAt.label}: inspect→${canImport ? "可导" : "阻塞"}，importRejectReason=${String(reject)}`,
              );
            }
            if (info === null) {
              nullInspections += 1;
              if (reject === null) {
                failures.push(
                  `game=${game.label} version=${version.label}: inspect=null 但导入放行`,
                );
              }
            } else {
              if (info.tooNew) tooNewCells += 1;
              if (info.missingCritical) criticalCells += 1;
              if (canImport) acceptedCells += 1;
              if (exportedAt.label === "absent") {
                if (info.exportedAt !== null) {
                  failures.push("缺 exportedAt 却给了非 null 展示值");
                }
              }
            }
          }
        }
      }
    }

    for (const text of nonObjectTexts) {
      scanned += 1;
      if (inspectImportText(text) !== null) {
        failures.push(`非对象/坏文本被 inspect 放行: ${JSON.stringify(text)}`);
      }
      if (importRejectReason(text) === null) {
        failures.push(`非对象/坏文本被导入放行: ${JSON.stringify(text)}`);
      }
    }

    expect(scanned, "IM-3 扫描格数少于下限").toBeGreaterThanOrEqual(3600);
    expect(nullInspections, "inspect=null 格数少于下限").toBeGreaterThanOrEqual(1000);
    expect(tooNewCells, "tooNew 格数少于下限").toBeGreaterThanOrEqual(100);
    expect(criticalCells, "critical 格数少于下限").toBeGreaterThanOrEqual(100);
    expect(acceptedCells, "可导入格数少于下限").toBeGreaterThanOrEqual(100);
    expect(missingExportCells, "缺 exportedAt 子域格数少于下限").toBeGreaterThanOrEqual(1200);
    expectNoFailures(failures, "IM-3 失败");
  });

  it("IM-4 missingCritical 以实际 data 判定，declared skipped 仅用于展示清单", () => {
    const skippedAxis: { label: string; present: boolean; value?: unknown }[] = [
      { label: "absent", present: false },
      { label: "null", present: true, value: null },
      { label: "[]", present: true, value: [] },
      { label: '["game"]', present: true, value: ["game"] },
      { label: '["player"]', present: true, value: ["player"] },
      { label: '["game","player"]', present: true, value: ["game", "player"] },
      { label: '["quests","inventory"]', present: true, value: ["quests", "inventory"] },
      { label: '["game","game","player"]', present: true, value: ["game", "game", "player"] },
      { label: '[5,null,"game",true]', present: true, value: [5, null, "game", true] },
      { label: '"game"', present: true, value: "game" },
      { label: '{"0":"game"}', present: true, value: { 0: "game" } },
      { label: '[{"x":1},"player"]', present: true, value: [{ x: 1 }, "player"] },
    ];
    const dataAxis: { label: string; value: unknown }[] = [
      { label: "absent", value: undefined },
      { label: "null", value: null },
      { label: "5", value: 5 },
      { label: '"bad"', value: "bad" },
      { label: "true", value: true },
      { label: "[]", value: [] },
      { label: "{}", value: {} },
      { label: "{game:null}", value: { game: null } },
      { label: "{game:5}", value: { game: 5 } },
      { label: "{game:[]}", value: { game: [] } },
      { label: "{game:{started:true}}", value: { game: { started: true } } },
      { label: "{game,player:null}", value: { game: { started: true }, player: null } },
      { label: "{game,player:5}", value: { game: { started: true }, player: 5 } },
      { label: '{game,player:"bad"}', value: { game: { started: true }, player: "bad" } },
      { label: "{game,player:[]}", value: { game: { started: true }, player: [] } },
      { label: "{game,player:{}}", value: { game: { started: true }, player: {} } },
      { label: "{player:{}}", value: { player: {} } },
    ];
    const versions = [1, SAVE_VERSION + 1];
    const exportedAts = [undefined, 1_700_000_000_000];
    const failures: string[] = [];
    let scanned = 0;
    let criticalCells = 0;
    let cleanCells = 0;
    let tooNewCells = 0;
    let contradictoryCells = 0;
    let contradictoryAcceptedCells = 0;
    let declaredGameMissingCells = 0;

    for (const skipped of skippedAxis) {
      const rawSkipped = skipped.present ? skipped.value : undefined;
      const declaredSkipped = Array.isArray(rawSkipped)
        ? rawSkipped.filter((id): id is string => typeof id === "string")
        : [];
      for (const data of dataAxis) {
        const effData =
          typeof data.value === "object" && data.value !== null
            ? (data.value as Record<string, unknown>)
            : undefined;
        const gameValue = effData === undefined ? undefined : effData.game;
        const playerValue = effData === undefined ? undefined : effData.player;
        const gameMissing = typeof gameValue !== "object" || gameValue === null;
        const playerPrimitive =
          playerValue !== undefined && playerValue !== null && typeof playerValue !== "object";
        const expectedCritical = gameMissing || playerPrimitive;
        const inferredMissing: string[] = [];
        if (typeof playerValue !== "object" || playerValue === null) inferredMissing.push("player");
        if (typeof gameValue !== "object" || gameValue === null) inferredMissing.push("game");
        const expectedSkipped = [...new Set([...declaredSkipped, ...inferredMissing])];
        for (const version of versions) {
          const expectedTooNew = version > SAVE_VERSION;
          for (const exportedAt of exportedAts) {
            scanned += 1;
            const text = payloadText({
              game: "xuanshu",
              version,
              data: data.value,
              exportedAt,
              ...(skipped.present ? { skipped: skipped.value } : {}),
            });
            const info = inspectImportText(text);
            const reject = importRejectReason(text);
            if (info === null) {
              failures.push(`skipped=${skipped.label} data=${data.label}: inspect 返回 null`);
              continue;
            }
            if (info.missingCritical !== expectedCritical) {
              failures.push(
                `skipped=${skipped.label} data=${data.label} version=${version}: missingCritical=${info.missingCritical} 应为 ${expectedCritical}`,
              );
            }
            if (JSON.stringify(info.skipped) !== JSON.stringify(expectedSkipped)) {
              failures.push(
                `skipped=${skipped.label} data=${data.label}: inspect.skipped=${JSON.stringify(info.skipped)} 应为 ${JSON.stringify(expectedSkipped)}`,
              );
            }
            if (info.tooNew !== expectedTooNew) {
              failures.push(
                `skipped=${skipped.label} data=${data.label} version=${version}: tooNew 不符`,
              );
            }
            const expectedExportedAt = exportedAt === undefined ? null : exportedAt;
            if (!Object.is(info.exportedAt, expectedExportedAt)) {
              failures.push(`skipped=${skipped.label} data=${data.label}: exportedAt 不符`);
            }
            if ((reject !== null) !== (expectedTooNew || expectedCritical)) {
              failures.push(
                `skipped=${skipped.label} data=${data.label} version=${version}: 导入裁定=${String(reject)} 与 tooNew/critical 不同判`,
              );
            }
            if (expectedTooNew) tooNewCells += 1;
            if (expectedCritical) criticalCells += 1;
            else cleanCells += 1;
            const declaresGame = declaredSkipped.includes("game");
            if (declaresGame && gameMissing) declaredGameMissingCells += 1;
            if (declaresGame && !gameMissing && !playerPrimitive) {
              contradictoryCells += 1;
              if (info.missingCritical !== false) {
                failures.push(`skipped 声明 game 且 data.game 有效: missingCritical 应为 false`);
              }
              if (!info.skipped.includes("game")) {
                failures.push("skipped 声明 game 应从展示清单保留");
              }
              if (!expectedTooNew) {
                contradictoryAcceptedCells += 1;
                if (reject !== null) {
                  failures.push("skipped 声明 game 且 data.game 有效: 导入应放行");
                }
              }
            }
          }
        }
      }
    }

    expect(scanned, "IM-4 扫描格数少于下限").toBeGreaterThanOrEqual(800);
    expect(criticalCells, "critical 格数少于下限").toBeGreaterThanOrEqual(200);
    expect(cleanCells, "非 critical 格数少于下限").toBeGreaterThanOrEqual(100);
    expect(tooNewCells, "tooNew 格数少于下限").toBeGreaterThanOrEqual(100);
    expect(
      contradictoryCells,
      "skipped 声明 game 但 data.game 有效格数少于下限",
    ).toBeGreaterThanOrEqual(60);
    expect(
      contradictoryAcceptedCells,
      "skipped 声明 game 但 data.game 有效且版本合法格数少于下限",
    ).toBeGreaterThanOrEqual(30);
    expect(
      declaredGameMissingCells,
      "skipped 声明 game 且实际缺 game 格数少于下限",
    ).toBeGreaterThanOrEqual(50);
    expectNoFailures(failures, "IM-4 失败");
  });
});

// ---------------------------------------------------------------------------
// B12：坏片提示的持久化往返
// ---------------------------------------------------------------------------

const NOTICE_KEY = `${SAVE_PREFIX}notice.corrupt`;

interface StorageLog {
  sets: string[];
  removes: string[];
}

function makeLocalStorage(
  disk: Map<string, string>,
  opts: {
    getThrows?: boolean;
    setThrows?: boolean;
    removeThrows?: boolean;
    log?: StorageLog;
  } = {},
): Record<string, unknown> {
  return {
    getItem(key: string): string | null {
      if (opts.getThrows) throw new Error("getItem failed");
      return disk.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      opts.log?.sets.push(key);
      if (opts.setThrows) throw new Error("setItem failed");
      disk.set(key, value);
    },
    removeItem(key: string): void {
      opts.log?.removes.push(key);
      if (opts.removeThrows) throw new Error("removeItem failed");
      disk.delete(key);
    },
    key(index: number): string | null {
      return [...disk.keys()][index] ?? null;
    },
    get length(): number {
      return disk.size;
    },
    clear(): void {
      disk.clear();
    },
  };
}

function dedupStrings(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

describe("B12 坏片提示持久化（CN）", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("CN-1 remember/recall 往返、去重保序、替换与空输入不擦", () => {
    const allStores = [...PERSISTED_STORES];
    const lists: { label: string; ids: string[] }[] = [
      { label: "empty", ids: [] },
      { label: "single", ids: ["player"] },
      { label: "adjacent duplicate", ids: ["player", "quests", "player"] },
      { label: "non-adjacent duplicate", ids: ["a", "b", "a", "c", "b"] },
      { label: "all same", ids: ["player", "player", "player"] },
      { label: "all persisted stores", ids: allStores },
      { label: "reversed stores", ids: [...allStores].reverse() },
      { label: "doubled reversed stores", ids: [...allStores, ...allStores].reverse() },
      { label: "mixed order", ids: ["quests", "player", "quests", "inventory"] },
      { label: "unicode", ids: ["玄", "😀", "玄", "a"] },
      { label: "empty string id", ids: ["", "a", "", "b"] },
      { label: "repeated pair", ids: ["x", "y", "x", "y", "x"] },
    ];
    const failures: string[] = [];
    let scanned = 0;
    let nonEmptyCases = 0;
    let dedupCases = 0;

    for (const { label, ids } of lists) {
      const disk = new Map<string, string>();
      vi.stubGlobal("localStorage", makeLocalStorage(disk));
      rememberCorruptedNotice(ids);
      scanned += 1;
      const expected = dedupStrings(ids);
      if (ids.length === 0) {
        if (recallCorruptedNotice().length !== 0) {
          failures.push(`${label}: 空输入后 recall 非空`);
        }
        if (disk.has(NOTICE_KEY)) {
          failures.push(`${label}: 空输入不应写盘`);
        }
        continue;
      }
      nonEmptyCases += 1;
      if (expected.length < ids.length) dedupCases += 1;
      if (JSON.stringify(recallCorruptedNotice()) !== JSON.stringify(expected)) {
        failures.push(
          `${label}: recall=${JSON.stringify(recallCorruptedNotice())} 应为 ${JSON.stringify(expected)}`,
        );
      }
      const stored = disk.get(NOTICE_KEY);
      if (stored !== JSON.stringify(expected)) {
        failures.push(`${label}: 落盘内容 ${String(stored)} 应为 ${JSON.stringify(expected)}`);
      }
      // 替换语义：第二次 remember 覆盖而不是合并
      const next = ["next", "next", "quests"];
      rememberCorruptedNotice(next);
      if (JSON.stringify(recallCorruptedNotice()) !== JSON.stringify(["next", "quests"])) {
        failures.push(`${label}: 再次 remember 未覆盖旧清单`);
      }
      // 重复 remember 幂等
      rememberCorruptedNotice(next);
      if (JSON.stringify(recallCorruptedNotice()) !== JSON.stringify(["next", "quests"])) {
        failures.push(`${label}: 重复 remember 不幂等`);
      }
    }

    // 空输入不擦已有提示
    const disk = new Map<string, string>();
    vi.stubGlobal("localStorage", makeLocalStorage(disk));
    rememberCorruptedNotice(["player"]);
    rememberCorruptedNotice([]);
    scanned += 1;
    if (JSON.stringify(recallCorruptedNotice()) !== JSON.stringify(["player"])) {
      failures.push("remember([]) 擦掉了已有提示");
    }

    expect(PERSISTED_STORES.length, "真实分片数少于下限").toBeGreaterThanOrEqual(17);
    expect(scanned, "CN-1 用例数少于下限").toBeGreaterThanOrEqual(12);
    expect(nonEmptyCases, "非空用例数少于下限").toBeGreaterThanOrEqual(10);
    expect(dedupCases, "含重复用例数少于下限").toBeGreaterThanOrEqual(4);
    expect(NOTICE_KEY).toBe("xuanshu.notice.corrupt");
    expectNoFailures(failures, "CN-1 失败");
  });

  it("CN-2 recall 坏值回空、字符串过滤与存储读异常", () => {
    const rawCases: { label: string; raw: string | null; expected: string[] }[] = [
      { label: "missing key", raw: null, expected: [] },
      { label: "empty string", raw: "", expected: [] },
      { label: "not json", raw: "not json", expected: [] },
      { label: "truncated array", raw: '["player",', expected: [] },
      { label: "null", raw: "null", expected: [] },
      { label: "number", raw: "5", expected: [] },
      { label: "string", raw: '"player"', expected: [] },
      { label: "boolean", raw: "true", expected: [] },
      { label: "object", raw: '{"0":"player"}', expected: [] },
      { label: "empty array", raw: "[]", expected: [] },
      { label: "numbers", raw: "[1,2,3]", expected: [] },
      { label: "booleans and null", raw: "[true,false,null]", expected: [] },
      { label: "objects and arrays", raw: '[{"id":"player"},["player"]]', expected: [] },
      { label: "empty string element kept", raw: '[""]', expected: [""] },
      { label: "valid strings", raw: '["player","quests"]', expected: ["player", "quests"] },
      {
        label: "mixed filtered in order",
        raw: '["player",1,null,{"a":1},["x"],true,"quests",""]',
        expected: ["player", "quests", ""],
      },
      {
        label: "read side does not dedup",
        raw: '["a","a","b"]',
        expected: ["a", "a", "b"],
      },
      { label: "unicode strings", raw: JSON.stringify(["玄", "😀"]), expected: ["玄", "😀"] },
      { label: "null element", raw: "[null]", expected: [] },
      { label: "stringified number kept", raw: '["0"]', expected: ["0"] },
    ];
    const failures: string[] = [];
    let scanned = 0;

    for (const c of rawCases) {
      const disk = new Map<string, string>();
      if (c.raw !== null) disk.set(NOTICE_KEY, c.raw);
      vi.stubGlobal("localStorage", makeLocalStorage(disk));
      scanned += 1;
      const got = recallCorruptedNotice();
      if (JSON.stringify(got) !== JSON.stringify(c.expected)) {
        failures.push(
          `${c.label}: recall=${JSON.stringify(got)} 应为 ${JSON.stringify(c.expected)}`,
        );
      }
    }

    // 读存储抛错 → []
    vi.stubGlobal("localStorage", makeLocalStorage(new Map(), { getThrows: true }));
    scanned += 1;
    let thrown = false;
    let got: string[] = ["x"];
    try {
      got = recallCorruptedNotice();
    } catch {
      thrown = true;
    }
    if (thrown || got.length !== 0) {
      failures.push("getItem 抛错时 recall 应回 [] 且不抛");
    }

    // 无 localStorage 全局 → []
    vi.stubGlobal("localStorage", undefined);
    scanned += 1;
    let absentThrown = false;
    let absentGot: string[] = ["x"];
    try {
      absentGot = recallCorruptedNotice();
    } catch {
      absentThrown = true;
    }
    if (absentThrown || absentGot.length !== 0) {
      failures.push("无 localStorage 时 recall 应回 [] 且不抛");
    }

    expect(rawCases.length, "CN-2 坏值用例数少于下限").toBeGreaterThanOrEqual(20);
    expect(scanned, "CN-2 扫描数少于下限").toBeGreaterThanOrEqual(22);
    expectNoFailures(failures, "CN-2 失败");
  });

  it("CN-3 forget 只删提示键、幂等，写读删异常均不抛", () => {
    const failures: string[] = [];
    const otherKeys: Record<string, string> = {
      "xuanshu.player": '{"name":"x"}',
      "xuanshu.game": '{"started":true}',
      "corrupt.xuanshu.player": "garbage",
      "yunyin.player": "legacy",
      unrelated: "value",
    };
    const disk = new Map<string, string>([
      [NOTICE_KEY, JSON.stringify(["player"])],
      ...Object.entries(otherKeys),
    ]);
    const log: StorageLog = { sets: [], removes: [] };
    vi.stubGlobal("localStorage", makeLocalStorage(disk, { log }));
    let ops = 0;

    forgetCorruptedNotice();
    ops += 1;
    if (recallCorruptedNotice().length !== 0) {
      failures.push("forget 后 recall 非空");
    }
    if (disk.has(NOTICE_KEY)) failures.push("forget 后提示键仍在");
    if (log.removes.length === 0 || log.removes.some((key) => key !== NOTICE_KEY)) {
      failures.push("forget 触碰了非提示键");
    }
    for (const [key, value] of Object.entries(otherKeys)) {
      if (disk.get(key) !== value) failures.push(`forget 改动了其他键 ${key}`);
    }

    // 重复 forget 幂等
    forgetCorruptedNotice();
    ops += 1;
    if (recallCorruptedNotice().length !== 0) failures.push("重复 forget 后 recall 非空");

    // forget 后可重新 remember，且只写提示键
    rememberCorruptedNotice(["quests", "quests", "player"]);
    ops += 1;
    if (JSON.stringify(recallCorruptedNotice()) !== JSON.stringify(["quests", "player"])) {
      failures.push("forget 后 remember 未生效");
    }
    if (log.sets.length === 0 || log.sets.some((key) => key !== NOTICE_KEY)) {
      failures.push("remember 触碰了非提示键");
    }
    for (const [key, value] of Object.entries(otherKeys)) {
      if (disk.get(key) !== value) failures.push(`remember 改动了其他键 ${key}`);
    }

    // setItem 抛错：不抛、不落盘、旧提示保留
    const disk2 = new Map<string, string>();
    vi.stubGlobal("localStorage", makeLocalStorage(disk2, { setThrows: true }));
    ops += 1;
    let setThrew = false;
    try {
      rememberCorruptedNotice(["player"]);
    } catch {
      setThrew = true;
    }
    if (setThrew || disk2.has(NOTICE_KEY) || recallCorruptedNotice().length !== 0) {
      failures.push("setItem 抛错时 remember 应静默且不落盘");
    }
    disk2.set(NOTICE_KEY, JSON.stringify(["player"]));
    ops += 1;
    try {
      rememberCorruptedNotice(["quests"]);
    } catch {
      setThrew = true;
    }
    if (setThrew || JSON.stringify(recallCorruptedNotice()) !== JSON.stringify(["player"])) {
      failures.push("setItem 抛错时旧提示应保留且不抛");
    }

    // getItem 抛错 → []
    vi.stubGlobal("localStorage", makeLocalStorage(new Map(), { getThrows: true }));
    ops += 1;
    let getThrew = false;
    let gotAfterGetThrow: string[] = ["x"];
    try {
      gotAfterGetThrow = recallCorruptedNotice();
    } catch {
      getThrew = true;
    }
    if (getThrew || gotAfterGetThrow.length !== 0) {
      failures.push("getItem 抛错时 recall 应回 [] 且不抛");
    }

    // removeItem 抛错：不抛、旧提示保留
    const disk3 = new Map<string, string>([[NOTICE_KEY, JSON.stringify(["player"])]]);
    vi.stubGlobal("localStorage", makeLocalStorage(disk3, { removeThrows: true }));
    ops += 1;
    let removeThrew = false;
    try {
      forgetCorruptedNotice();
    } catch {
      removeThrew = true;
    }
    if (removeThrew || JSON.stringify(recallCorruptedNotice()) !== JSON.stringify(["player"])) {
      failures.push("removeItem 抛错时 forget 应静默且旧提示保留");
    }

    // 无 localStorage：remember / forget / recall 均不抛
    vi.stubGlobal("localStorage", undefined);
    ops += 1;
    let absentThrew = false;
    let absentRecall: string[] = ["x"];
    try {
      rememberCorruptedNotice(["player"]);
      forgetCorruptedNotice();
      absentRecall = recallCorruptedNotice();
    } catch {
      absentThrew = true;
    }
    if (absentThrew || absentRecall.length !== 0) {
      failures.push("无 localStorage 时三个入口应静默且 recall 回 []");
    }

    expect(ops, "CN-3 操作场景数少于下限").toBeGreaterThanOrEqual(8);
    expectNoFailures(failures, "CN-3 失败");
  });
});
