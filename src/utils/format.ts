/**
 * 统一数值格式化 —— 中文单位 + 科学计数法兜底
 */
import type { GNum } from "@/types";
import { gn, toNum } from "./gnum";
import { SECS_PER_DAY, SECS_PER_HOUR, SECS_PER_MINUTE } from "@/data/constants";

/** 每 4 个数量级一个中文单位 */
const UNITS = ["万", "亿", "兆", "京", "垓", "秭", "穰", "沟", "涧", "正", "载", "极"] as const;

/** 格式化大数:1,234 → 12.35万 → 1.235亿 → 1.24e52 */
export function formatGN(v: GNum | number): string {
  const g = typeof v === "number" ? gn(v) : v;
  if (g.m === 0) return "0";
  if (g.m < 0) return "-" + formatGN({ m: -g.m, e: g.e });
  if (g.e < 4) {
    const n = toNum(g);
    if (n < 1000) {
      if (n < 100 && !Number.isInteger(n)) {
        // 0.04 显示成 0.04、0.004 也应收着——任何正收益都不该因为太细碎而显示成 0。
        // 位数随数量级抬升(0.04→2 位,0.004→3 位),封顶 6 位,杜绝 0.0000000001 刷屏
        const tiny =
          n > 0 && n < 0.1
            ? n.toFixed(Math.max(2, Math.min(6, 1 - Math.floor(Math.log10(n)))))
            : n.toFixed(1);
        return trimZero(tiny);
      }
      // 与 <100 档(四舍五入)一致,不再向下取整:999.6 显示 1000 而非 999
      return String(Math.round(n));
    }
    return Math.floor(n).toLocaleString("en-US");
  }
  const unitIdx = Math.floor(g.e / 4) - 1;
  if (unitIdx >= UNITS.length) {
    // 科学计数兜底:mantissa 四舍五入到 10.00 时进位(9.99…e52 → 1.00e53),
    // 不许拼出 10.00e52 这种非归一化尾数 —— 与 formatExact 的进位回归同一条纪律
    const m = g.m.toFixed(2);
    if (m === "10.00") return `1.00e${g.e + 1}`;
    return `${m}e${g.e}`;
  }
  const value = g.m * Math.pow(10, g.e - (unitIdx + 1) * 4);
  return trimZero(fixedByMag(value)) + UNITS[unitIdx];
}

function fixedByMag(v: number): string {
  if (v < 10) return v.toFixed(3);
  if (v < 100) return v.toFixed(2);
  if (v < 1000) return v.toFixed(1);
  return String(Math.floor(v));
}

function trimZero(s: string): string {
  return s.includes(".") ? s.replace(/\.?0+$/, "") : s;
}

/**
 * 一个数用了哪个量级单位（0 = 万、1 = 亿、2 = 兆 …）；不到万返回 -1。
 *
 * 与 `formatGN` 内部那套 `unitIdx` 同一条口径 —— 但它藏在函数里，
 * 这里要把「用了哪个单位」单独问出来，供 `formatAlongside` 对齐用。
 */
function unitIndexOf(v: GNum | number): number {
  const g = typeof v === "number" ? gn(v) : v;
  if (g.m === 0 || g.e < 4) return -1;
  return Math.min(Math.floor(g.e / 4) - 1, UNITS.length - 1);
}

/** 按指定单位格式化（`unitIdx` 为 -1 时退回 `formatGN`） */
function formatAtUnit(v: GNum | number, unitIdx: number): string {
  if (unitIdx < 0) return formatGN(v);
  const g = typeof v === "number" ? gn(v) : v;
  const shown = g.m * Math.pow(10, g.e - (unitIdx + 1) * 4);
  return trimZero(fixedByMag(shown)) + UNITS[unitIdx];
}

/**
 * 把一对数（分子 / 分母）格式化成**同一量级单位**。
 *
 * ## 它修的是什么
 *
 * 修炼页「本境修为」那一行曾经渲染成:
 *
 * ```text
 *   14.56亿 / 29.69兆
 * ```
 *
 * 两个数各自调 `formatGN`，各自按自己的数量级选单位，于是跨了量级。
 * 玩家要回答「我还差多少」，得先知道 1 兆 = 10000 亿 —— 而这不是一闪而过的
 * 边界情况:那个境界里分子 1.456e9、分母 2.969e13，比例 1:20390，
 * **99.99% 的时间都停在这个跨量级上**。
 *
 * 本仓 `AGENTS.md` 说「给决策前把数字摊开」。反过来说，摊开了却要读者自己换算，
 * 等于没摊开 —— 同一行里的两个数用两套单位，是「两本账」在**呈现**上的那一面。
 *
 * ## 只在两段都带单位、且单位不同时才对齐
 *
 * ```text
 *   1.456e9 / 2.969e13   亿 vs 兆   → 都用亿:14.56亿 / 29690亿
 *   40 / 80              都没单位   → 各自格式化（本来就一样）
 *   1200 / 3400          都没单位   → 同上，不动
 *   5000 / 3e13          一个没单位 → 各自格式化（分子接近 0，玩家看进度条即可）
 * ```
 *
 * 第四种情况刻意不动:硬把 5000 写成「0兆」是**更糟**的读数。
 * 对齐能解决的是"两段都够大、却各选各的单位"这一类，不是所有情况。
 */
export function formatFollowing(value: GNum | number, reference: GNum | number): string {
  const a = unitIndexOf(reference);
  const b = unitIndexOf(value);
  // 只有两段都带单位、且不同时才对齐；其余一律保持原有格式化
  if (a >= 0 && b >= 0 && a !== b) return formatAtUnit(value, Math.min(a, b));
  return formatGN(value);
}

/** 格式化普通数字(整数展示) */
export function formatNum(n: number): string {
  return formatGN(gn(n));
}

/** 速率:xx/秒 */
export function formatRate(v: GNum | number): string {
  // 与 formatPercent/formatDuration 同一口径:非有限值给占位,不静默印成「0/秒」
  const finite =
    typeof v === "number" ? Number.isFinite(v) : Number.isFinite(v.m) && Number.isFinite(v.e);
  if (!finite) return NOT_AVAILABLE;
  return `${formatGN(v)}/秒`;
}

/**
 * 精确值 —— 把缩写拆回完整数字,并每三位加分隔。
 *
 * 为什么要它:缩写是为了排版,不是为了读数。到了「京 / 垓」那一段,
 * formatGN 只给三四位有效数字,于是**增长直接看不见** ——
 * 12.3521京 与 12.3544京 都显示成「12.35京」,玩家盯着屏幕只觉得数字不动。
 * 详情里要给出的是"它现在到底是几",故这里还原完整位数。
 *
 * 两条诚实约束:
 *   一 GNum 的尾数来自 JS number(约 15~16 位有效数字),**再往后不是精度而是量级** ——
 *      所以超过 24 位(约 8 位中文单位)时不再堆零,改用 `1.2345×10^21` 这种写法;
 *   二 有效数字只留 15 位,剩下的补 0,并明确标注"尾数为有效数字,其后是量级"。
 */
export function formatExact(v: GNum | number): string {
  const g = gn(v);
  if (g.m === 0) return "0";
  const sign = g.m < 0 ? "-" : "";
  const abs = Math.abs(g.m);
  // 15 位有效数字的尾数字符串;尾数可能正好进位跨过 10(如 9.999…998 → 10),
  // 此时等价于 1×10^(e+1):指数上抬、尾数额定置 1 —— 否则整数位会小一个量级
  // (999.999…998 会被显示成 99.9 的错位)。
  let mantissa = abs.toPrecision(15);
  let e = g.e;
  if (Number(mantissa) >= 10) {
    mantissa = "1";
    e += 1;
  }
  const width = e + 1; // 整数位数:值 = 1.x × 10^e → 小数点在第 e+1 位后
  if (width > 24) {
    // 太长:不假装有那么多位精度,退回科学计数
    const m = mantissa.replace(/\.?0+$/, "");
    return `${sign}${m}×10^${e}`;
  }
  // 15 位有效数字的尾数(去点、去尾零),例如 1.25 → "125"
  const digits = mantissa.replace(".", "").replace(/0+$/, "") || "0";
  let intPart: string;
  let fracPart = "";
  if (width >= 1) {
    if (width >= digits.length) intPart = digits.padEnd(width, "0");
    else {
      intPart = digits.slice(0, width);
      fracPart = digits.slice(width);
    }
  } else {
    // 0 < |值| < 1:整数 0,小数里小数点后先垫 (-e-1 = -width) 个零再放尾数
    intPart = "0";
    fracPart = "0".repeat(-width) + digits;
  }
  return sign + (fracPart ? `${group(intPart)}.${fracPart}` : group(intPart));
}

/** 科学计数法(给"这个数有多大"一个一眼可比的写法) */
export function formatScientific(v: GNum | number): string {
  const g = gn(v);
  if (g.m === 0) return "0";
  // toPrecision(4) 可能把尾数进位跨过 10(9.9996 → 10):此时应归位 1×10^(e+1),
  // 否则排出「10×10^5」这种指数重复的错位(与 formatExact 同源进位问题)。
  const mantissa = g.m.toPrecision(4);
  if (Number(mantissa) >= 10) return `1×10^${g.e + 1}`;
  return `${mantissa.replace(/\.?0+$/, "")}×10^${g.e}`;
}

/** 每三位加分隔(负数原样带符号) */
function group(digits: string): string {
  const sign = digits.startsWith("-") ? "-" : "";
  const body = sign ? digits.slice(1) : digits;
  return sign + body.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** 数值非法时的统一占位(避免界面出现 NaN%/Infinity%) */
const NOT_AVAILABLE = "--";

/** 百分比:0.125 → 12.5%;非法值(NaN/Infinity)显示 -- */
export function formatPercent(x: number, dp = 1): string {
  if (!Number.isFinite(x)) return NOT_AVAILABLE;
  const v = x * 100;
  // x 有限但 x*100 上溢(约 1e306 以上)时,v 会变 Infinity —— 同样要给占位,不能吐「Infinity%」
  if (!Number.isFinite(v)) return NOT_AVAILABLE;
  /*
   * -0.001% 这类**四舍五入之后仍然是零**的值,不该显示成「-0%」吓人。
   *
   * 这里看的是取整之后的结果,不是取整之前的量级 —— 从前写的是
   * `Math.abs(v) < 10^-dp`,那个阈值把「该进位到 1%」的值也一起清零了:
   * dp=0 时阈值是 1,于是 0.9% 也走这一支,印成「0%」。而 0.9% 四舍五入就是 1%,
   * 抹掉它等于凭空否定一次真实的收益(道果边际在软上限后就落在这个量级)。
   */
  const rounded = Number(v.toFixed(dp));
  if (rounded === 0) return "0%";
  const s = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(dp);
  return `${trimZero(s)}%`;
}

/** 带符号的比率:正数显 +,负数沿用 formatPercent 自带的 −,避免拼出「+-15%」 */
export function formatSignedPercent(x: number, dp = 1): string {
  return x > 0 ? `+${formatPercent(x, dp)}` : formatPercent(x, dp);
}

/** 时长:秒 → 中文可读;非法值(NaN/Infinity)显示 -- */
export function formatDuration(totalSec: number): string {
  if (!Number.isFinite(totalSec)) return NOT_AVAILABLE;
  const sec = Math.max(0, Math.floor(totalSec));
  const d = Math.floor(sec / SECS_PER_DAY);
  const h = Math.floor((sec % SECS_PER_DAY) / SECS_PER_HOUR);
  const m = Math.floor((sec % SECS_PER_HOUR) / SECS_PER_MINUTE);
  const s = sec % 60;
  /*
   * 末位为 0 的那一段不写。
   *
   * 此前是拼死的 `${d}天${h}小时` / `${h}小时${m}分` / `${m}分${s}秒`,
   * 于是所有整分钟时长都读作「30分0秒」、整小时读作「2小时0分」——
   * 而这在内容里随处可见:一炷香 1800 秒、一盏茶 600 秒、一刻 900 秒,
   * 丹药与 buff 的时长、趟数、打坐收益全都落在整分钟上。
   * 「0 秒」不是精度,是把一个整数说成了两段。
   */
  if (d > 0) return h > 0 ? `${d}天${h}小时` : `${d}天`;
  if (h > 0) return m > 0 ? `${h}小时${m}分` : `${h}小时`;
  if (m > 0) return s > 0 ? `${m}分${s}秒` : `${m}分`;
  return `${s}秒`;
}

/**
 * 倒计时 —— 与 formatDuration 同义,但**逐位定宽**。
 *
 * 状态面板里的每一枚状态胶囊都在倒计时,而 formatDuration 的宽度会随数值变:
 * 「9分59秒」(6 字)下一秒变「10分0秒」,再下一秒变「10分1秒」——
 * 胶囊是 nowrap 的,宽度一涨一缩,同一行里后面的胶囊整排跟着左右跳,
 * 于是玩家看到的就是「状态信息一直在抖」。
 *
 * 定宽的做法:分钟/秒一律补零到两位,不足一分钟也写「00分SS秒」,
 * 于是**同一量级内**每一秒的文本宽度完全相同(逐位替换,不换行不回流)。
 * 数字本身另由 .tabular(tabular-nums)保证等宽,两者合起来才真的不动。
 */
export function formatCountdown(totalSec: number): string {
  if (!Number.isFinite(totalSec)) return NOT_AVAILABLE;
  const sec = Math.max(0, Math.floor(totalSec));
  const pad2 = (n: number): string => String(n).padStart(2, "0");
  const d = Math.floor(sec / SECS_PER_DAY);
  const h = Math.floor((sec % SECS_PER_DAY) / SECS_PER_HOUR);
  const m = Math.floor((sec % SECS_PER_HOUR) / SECS_PER_MINUTE);
  const s = sec % 60;
  if (d > 0) return `${d}天${pad2(h)}时`;
  if (h > 0) return `${pad2(h)}时${pad2(m)}分`;
  return `${pad2(m)}分${pad2(s)}秒`;
}

/**
 * Integer years the HUD shows. Same stick as the top bar (`age/max`)
 * and the reincarnation scroll — fractional age is real for death, but
 * every player-facing year count floors. Round would make a 36-minute
 * absence report「流逝 1 载」while the bar still reads the old integer.
 */
export function yearsShown(y: number): number {
  if (!Number.isFinite(y) || y <= 0) return 0;
  return Math.floor(y);
}

/** How many integer years the counter advanced (never negative). */
export function yearsDeltaShown(before: number, after: number): number {
  return Math.max(0, yearsShown(after) - yearsShown(before));
}

/** Remaining integer years implied by the HUD pair `age / max`. */
export function yearsLeftShown(age: number, lifespanMax: number): number {
  return Math.max(0, yearsShown(lifespanMax) - yearsShown(age));
}

/**
 * 顶栏那一对「年龄 / 寿元」。
 *
 * 两侧必须用同一套缩写。此前左边走原数、右边走「寿元年数展示」:到了寿元以亿计的
 * 境界,同一行会读成「1234567/1000亿载」—— 两个量纲并排,眼睛会把它当成「还早」。
 * 单位只在末尾写一次,两侧都只出数字;万/亿从一万岁起才启用(与 formatYears 同一条界)。
 */
export function lifespanPair(age: number, lifespanMax: number): { age: string; max: string } {
  const short = (y: number): string => {
    const n = yearsShown(y);
    return n >= 10000 ? formatNum(n) : String(n);
  };
  return { age: short(age), max: short(lifespanMax) };
}

/** 寿元年数展示 */
export function formatYears(y: number): string {
  const n = yearsShown(y);
  if (n >= 10000) return formatNum(n) + "载";
  return `${n}载`;
}

/**
 * 小数字 → 汉字(4 → 四,21 → 二十一)。
 *
 * 用途只有一个:**页面上写「四界二十一境」「六十四卦」这类数量时,数字得从来源数出来**,
 * 而不是手打。手打的数字在内容增长那天就变成谎话(加了第 5 个界域,文案还写四界),
 * 且没有任何地方会因此报错。
 *
 * 只做到 9999:此范围之外说明这个数字不该以汉字出现,原样返回阿拉伯数字更诚实。
 */
export function cnNumber(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 9999) return String(n);
  const DIGITS = "零一二三四五六七八九";
  const UNITS = ["", "十", "百", "千"];
  if (n < 10) return DIGITS[n]!;
  const str = String(n);
  const len = str.length;
  let out = "";
  let pendingZero = false;
  for (let i = 0; i < len; i++) {
    const digit = Number(str[i]);
    if (digit === 0) {
      pendingZero = true;
      continue;
    }
    if (pendingZero && out) out += DIGITS[0];
    pendingZero = false;
    // 十、十二、十四……前导的「一」不成词
    if (!(len === 2 && i === 0 && digit === 1)) out += DIGITS[digit];
    out += UNITS[len - 1 - i];
  }
  return out;
}
