/**
 * 形式化验证 · `powN` 非整数指数的误差界（U-3）
 *
 * 上一轮登记了 U-3：整数指数与规范形已证（GN-10 只覆盖 `powN(10,k)`），
 * 而 `powN(base, exp)` 对**任意**底数与实数指数没有可靠误差界，只有「数值差不多对」
 * 的既有用例。这一份把误差界证到可判定的形式 —— 关键是把「真值」换成**精确有理数**，
 * 而不是另一个浮点实现。
 *
 * ## 方法：IEEE754 精确有理数 + 整数开方
 *
 * `powN` 的实现是（`gnum.ts:112-117`）：
 *
 *     total = exp * log10(base)          // double
 *     e     = floor(total)
 *     result = normalize(pow(10, total - e), e)
 *
 * 于是能测的是「`powN(base, exp)` 与数学真值 `base^exp` 的相对误差」。当
 * `base` 是 double（本就是二进制有理数 `n/d`）、`exp = p/2^m` 是二进制有理数时，
 * `base^exp = (n^p/d^p)^(1/2^m)` 是一个**可精确算到任意位的有理数**：用 BigInt 求
 * `n^p、d^p`，再对整数做 `m` 次整数平方根（每次先乘 `10^(q·S)` 保精度），
 * 即以 S=30 位十进制精度得到真值 —— 比被测误差（~1e-16）高 14 个数量级，
 * 不是第二个浮点实现的近似。
 *
 * 指数分母只取 `q = 2^m`（m≤3）：**只有二进制有理数指数才能被 double 精确表示**，
 * 所以 `1/3`、`1/10` 这类指数被排除在精确测度域之外（见 §6 的 U-3 边界）——
 * 它们的「真值」会随 double 对 `p/q` 的舍入而变，测出来的误差里混着指数本身的舍入。
 *
 * ## 推导：为什么「统一常数界」不存在
 *
 * 令 `L = log10(base)`（实数）、`L̂ = fl(log10(base))`（double），`T = exp·L`
 * （即结果十进制量级）。实现里用的是 `t = fl(exp·L̂)`，于是
 *
 *     |t − T| ≤ |T|·(k_log + 1)·u ,  u = 2^-53 , k_log = log10 的相对误差(以 ulp 计)
 *     relErr = |10^t / 10^T − 1| ≤ ln10·|t − T| + k_pow·u
 *            ≤ u·( ln10·(k_log+1)·|T| + k_pow )
 *
 * 误差随 `|T|`（结果的十进制指数）**线性增长**，不是常数：`L̂ ≠ L` 对一个无理
 * `log10(base)` 必然成立，两者之差被 `exp` 放大，`exp → ∞` 时相对误差无界。
 * 本文件用 `u·(9.3·|T| + 5)`（= k_log≤3、k_mul≤1、k_pow≤2、normalize≤2 的推导值，
 * 9.3 = ln10·(3+1)，常数项 5 留 1u 余量）作上界，实测最大比值 4.7 落在界内（PW-1）。
 *
 * 反方向的边界同样重要：**产品里 `base ≠ 10` 的调用点全传整数指数**
 * （`formulas.ts:66,139,165`、`tierScale.ts:53,60`、`packages/engine/src/realms.ts`
 * 的 `seg.early/seg.late/l`、`equipment.ts:346` 的 `t-1`），而**非整数指数只出现在
 * `mul`/`mulN` 的上溢兜底与引擎大数 `pow` 适配器里，且底数恒为 10**
 * （`gnum.ts:88,99`、`engineNumeric.ts:39`；后者当前引擎代码未调用）。base=10 时
 * `log10(10) = 1` 是 double 精确值，`total = exp·1` 精确、`floor` 与差值精确，
 * 误差只剩 `pow(10, frac)` 本身 —— 于是在产品的可达域上误差是**常数界**
 * （实测 ≤0.76u，PW-3 断言 ≤2u，覆盖到 |T|=616，即 `GNum.e` 的可达上限）。
 * 换句话说：不可统一常数界存在于 `powN` 的一般定义域，不在玩家的数值路径上；
 * 而整数指数那条路（如建筑造价 `powN(2.3, level)`、境界层 `powN(1.32, l)`）
 * 仍随指数缓慢增长，只是指数有上限（79 级 / 21 境 / 32 层），误差 ≤ 1e-14 量级。
 */
import { describe, expect, it } from "vite-plus/test";
import { cmp, powN } from "@/utils/gnum";
import {
  BUILDING_COST_GROWTH,
  COMBAT_MAJOR_GROWTH,
  COMBAT_SUB_GROWTH,
  EXP_MAJOR_GROWTH,
  EXP_SUB_GROWTH,
  LATE_COMBAT_GROWTH,
  LATE_EXP_GROWTH,
  STONE_TIER_GROWTH,
} from "@/data/constants";

/** 双精度单位舍入（round-to-nearest） */
const U = 2 ** -53;
/** 参考值的十进制有效位数 —— 比被测误差（~1e-16）高 14 个数量级 */
const REF_DIGITS = 30;
/** 相对误差的定点精度:1e-28 足以分辨 0.01u */
const ERR_SCALE = 10n ** 28n;

interface Rat {
  n: bigint;
  d: bigint;
}

/** 正 double → 精确有理数 n/d（按 IEEE754 位段拆，不做任何近似） */
function doubleToRat(x: number): Rat {
  if (!(x > 0) || !Number.isFinite(x)) throw new Error(`doubleToRat 只接受正有限数:${x}`);
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, x);
  const hi = view.getUint32(0);
  const lo = view.getUint32(4);
  const expBits = (hi >>> 20) & 0x7ff;
  let mant = (BigInt(hi & 0xfffff) << 32n) | BigInt(lo);
  let exp2: number;
  if (expBits === 0) {
    // 次正规数:没有隐含前导 1
    exp2 = -1074;
  } else {
    mant |= 1n << 52n;
    exp2 = expBits - 1075;
  }
  if (exp2 >= 0) return { n: mant << BigInt(exp2), d: 1n };
  // 约分:尾数的尾部零与 2 的负幂抵消。不约分的话 10 会变成 {5629499534213120, 2^49},
  // 开方数被白白放大 100 倍位宽（实测参考值计算从 ~1ms 涨到 ~860ms）
  let num = mant;
  let denShift = -exp2;
  let trailing = 0;
  while ((num & 1n) === 0n && trailing < denShift) {
    num >>= 1n;
    trailing += 1;
  }
  denShift -= trailing;
  return { n: num, d: 1n << BigInt(denShift) };
}

/** 整数平方根 floor(√n)，Newton 迭代；初值取 2^ceil(bits/2) 保证从上界收敛 */
function isqrt(n: bigint): bigint {
  if (n < 2n) return n;
  const bits = n.toString(16).length * 4;
  let x = 1n << BigInt(Math.ceil(bits / 2));
  let y = (x + n / x) >> 1n;
  while (y < x) {
    x = y;
    y = (x + n / x) >> 1n;
  }
  return x;
}

/** 指数必须是 2^-m 的整数倍（m ≤ 3），否则 p/q 不能被 double 精确表示 */
function exponentQuartet(exp: number): number {
  for (const m of [0, 1, 2, 3]) {
    if (Number.isInteger(exp * 2 ** m)) return m;
  }
  throw new Error(`指数 ${exp} 不是 1/8 的整数倍，无法用精确有理数作参考`);
}

/**
 * `(base.n/base.d)^(p/q)` 的精确参考，q = 2^m。
 *
 * `V^q = base^p`，故 `V = (bn·bd^(q−1))^(1/q) / bd`；把被开方数放大
 * `10^(q·S)` 再做整数开方，得到 S 位十进制有效数字（相对误差 < 10^-S）。
 * p<0 时用 `base^(p/q) = 1/base^(|p|/q)`：对正幂的结果取倒数。
 */
function exactPowRoot(base: Rat, p: number, m: number): Rat {
  const P = BigInt(Math.abs(p));
  const bn = base.n ** P;
  const bd = base.d ** P;
  const q = 2 ** m;
  const M = bn * bd ** BigInt(q - 1);
  let root = M * 10n ** BigInt(q * REF_DIGITS);
  for (let i = 0; i < m; i += 1) root = isqrt(root);
  // V = root / (bd·10^S)；p<0 时取倒数（别交换分子分母——那会把 bd 抬进开方数，
  // 同精度下慢两个数量级）
  return p < 0
    ? { n: bd * 10n ** BigInt(REF_DIGITS), d: root }
    : { n: root, d: bd * 10n ** BigInt(REF_DIGITS) };
}

/** GNum（m×10^e）→ 精确有理数；用于把被测结果写成分子/分母 */
function gnumToRat(g: { m: number; e: number }): Rat {
  const r = doubleToRat(g.m);
  return g.e >= 0
    ? { n: r.n * 10n ** BigInt(g.e), d: r.d }
    : { n: r.n, d: r.d * 10n ** BigInt(-g.e) };
}

/**
 * `powN(base, exp)` 相对数学真值 `base^exp` 的相对误差,以及模型的量级参数
 * `T = |exp · log10(base)|`（实现里 `total` 的绝对值）。
 */
function measurePow(base: number, exp: number): { err: number; T: number } {
  const m = exponentQuartet(exp);
  const p = Math.round(exp * 2 ** m);
  const ref = exactPowRoot(doubleToRat(base), p, m);
  const got = gnumToRat(powN(base, exp));
  // got/ref − 1 = (got.n·ref.d − got.d·ref.n) / (got.d·ref.n)
  const left = got.n * ref.d;
  const right = got.d * ref.n;
  const diff = left > right ? left - right : right - left;
  const err = Number((diff * ERR_SCALE) / right) / 1e28;
  return { err, T: Math.abs(exp * Math.log10(base)) };
}

/** 产品里真正喂给 powN 的底数(见文件头的调用点清单) */
const PRODUCT_BASES = [
  COMBAT_SUB_GROWTH,
  STONE_TIER_GROWTH,
  BUILDING_COST_GROWTH,
  COMBAT_MAJOR_GROWTH,
  LATE_COMBAT_GROWTH,
  EXP_MAJOR_GROWTH,
  EXP_SUB_GROWTH,
  LATE_EXP_GROWTH,
];

/** 一般域样本:小有理数底(可达大 |T| 且参考便宜)+ 产品实际用到的底 */
function generalGrid(): { base: number; exp: number }[] {
  const smallRational = [8, 32, 2.25, 5.0625, 1.5625, 0.5625, 0.125];
  const out: { base: number; exp: number }[] = [];
  for (const base of smallRational) {
    for (let p = -1700; p <= 1700; p += 113) if (p !== 0) out.push({ base, exp: p / 2 });
  }
  for (const base of PRODUCT_BASES) {
    for (let p = -840; p <= 840; p += 61) if (p !== 0) out.push({ base, exp: p / 2 });
  }
  // 分母 4 的非整数指数（1/4 的奇数倍）
  for (const base of [8, 2.25, BUILDING_COST_GROWTH, EXP_MAJOR_GROWTH]) {
    for (let p = -25; p <= 25; p += 2) out.push({ base, exp: p / 4 });
  }
  return out;
}

/**
 * 产品可达域:每个调用点的底数 × 它真能取到的整数指数区间。
 *
 * 指数上界来自代码本身 —— 层内 0..8(SUB_LEVELS)、地界层级 1..32、
 * 洞府等级 0..79(economyLaws 的 79 级)、大境界 0..20(21 境)。
 */
const PRODUCT_REACHABLE: { base: number; maxExp: number; where: string }[] = [
  { base: COMBAT_SUB_GROWTH, maxExp: 8, where: "formulas.ts:66 / tierScale.ts:60" },
  { base: STONE_TIER_GROWTH, maxExp: 31, where: "formulas.ts:139" },
  { base: BUILDING_COST_GROWTH, maxExp: 79, where: "formulas.ts:165" },
  { base: COMBAT_MAJOR_GROWTH, maxExp: 20, where: "tierScale.ts:53" },
  { base: LATE_COMBAT_GROWTH, maxExp: 20, where: "tierScale.ts:53" },
  { base: EXP_MAJOR_GROWTH, maxExp: 20, where: "engineWorld.ts:137 → realms.ts:295" },
  { base: EXP_SUB_GROWTH, maxExp: 8, where: "engineWorld.ts:140 → realms.ts:349" },
  { base: LATE_EXP_GROWTH, maxExp: 20, where: "engineWorld.ts:139 → realms.ts:295" },
];

interface Reading {
  base: number;
  exp: number;
  err: number;
  T: number;
}

/** 网格测量结果缓存:两个用例共用同一批读数,不重复算 BigInt 开方 */
let cachedReadings: Reading[] | undefined;
function readings(): Reading[] {
  cachedReadings ??= generalGrid().map(({ base, exp }) => ({
    base,
    exp,
    ...measurePow(base, exp),
  }));
  return cachedReadings;
}

const maxBy = (rows: Reading[], pick: (r: Reading) => number): number =>
  rows.reduce((m, r) => Math.max(m, pick(r)), 0);

describe("powN 非整数指数误差界(U-3)", () => {
  it("PW-1 一般域:相对误差 ≤ u·(9.3|T| + 5),界由 log10/pow 的 ulp 乘指数推导", () => {
    const rows = readings();
    const offenders = rows
      .filter((r) => r.err > U * (9.3 * r.T + 5))
      .map((r) => `${r.base}^${r.exp} T=${r.T.toFixed(1)} err=${r.err.toExponential(2)}`);
    expect(rows.length, "网格为空,这条用例没测到东西").toBeGreaterThan(250);
    expect(
      rows.filter((r) => !Number.isInteger(r.exp)).length,
      "非整数指数样本太少,证不到 U-3",
    ).toBeGreaterThan(150);
    expect(offenders, `这些样本超出推导界:${offenders.slice(0, 8).join("；")}`).toEqual([]);
    // 界要够紧才有意义:实测最大比值(相对 u(|T|+1))约 4.8,若某个实现突然变差这里会先红
    const worstRatio = Math.max(...rows.map((r) => r.err / (U * (r.T + 1))));
    expect(worstRatio).toBeGreaterThan(0.5);
    expect(worstRatio).toBeLessThan(9);
  });

  it("PW-2 不存在统一常数界:误差随 |log10 结果| 增长,大数量级下打穿 100u", () => {
    const rows = readings();
    const tiny = rows.filter((r) => r.T <= 2);
    const huge = rows.filter((r) => r.T >= 200);
    expect(tiny.length, "小量级样本为空").toBeGreaterThan(20);
    expect(huge.length, "大量级样本为空").toBeGreaterThan(30);
    const tinyMax = maxBy(tiny, (r) => r.err);
    const hugeMax = maxBy(huge, (r) => r.err);
    // 小量级误差是 ulp 级的
    expect(tinyMax, "小量级误差不该超过 8u").toBeLessThan(8 * U);
    // 大量级明显越过任何「常数 ulp 界」
    expect(hugeMax, "大量级误差没越过 100u —— 网格没覆盖到足够大的 |T|").toBeGreaterThan(100 * U);
    // 同一套底数与指数族里,误差随量级增长两个数量级以上
    expect(hugeMax / Math.max(tinyMax, U)).toBeGreaterThan(100);

    // 斜率:relErr/u 与 |T| 同阶（线性放大），故界必须带 |T| 项
    const worstLarge = huge.reduce((m, r) => (r.err > m.err ? r : m), huge[0]!);
    const slope = worstLarge.err / (U * worstLarge.T);
    expect(slope, "大量级误差斜率不足 1u/十倍 —— 与「随量级线性增长」不符").toBeGreaterThan(1);
    expect(slope, "斜率超过 9.3u/十倍 —— PW-1 的界就站不住了").toBeLessThan(9.3);
  });

  it("PW-3 产品可达的非整数路径(base=10)是常数界 ≤2u,与量级无关", () => {
    // 产品的非整数指数调用点(mul/mulN 上溢兜底 gnum.ts:88,99;引擎大数 pow 适配器
    // engineNumeric.ts:39 当前未调用)底数恒为 10。
    // 指数取 1/8 的奇数倍,|T| 一直覆盖到 616 —— GNum.e 的可达上限。
    const exps = [
      -4927, -4001, -3201, -1601, -641, -101, -41, -9, -3, -1, 1, 3, 9, 41, 101, 641, 1601, 3201,
      4001, 4927,
    ].map((p) => p / 8);
    const rows = exps.map((exp) => ({ base: 10, exp, ...measurePow(10, exp) }));
    const offenders = rows
      .filter((r) => r.err > 2 * U)
      .map((r) => `10^${r.exp} err=${r.err.toExponential(2)}`);
    expect(rows.length).toBeGreaterThan(15);
    expect(Math.max(...rows.map((r) => r.T)), "没测到 |T|>600 的可达上限").toBeGreaterThan(600);
    expect(offenders, `base=10 的误差越过 2u:${offenders.join("；")}`).toEqual([]);
    // 与量级无关:最大 |T| 处的误差不比最小 |T| 处大一个数量级以上
    const small = rows.filter((r) => r.T < 2);
    const large = rows.filter((r) => r.T > 500);
    expect(large.length).toBeGreaterThan(3);
    expect(maxBy(large, (r) => r.err)).toBeLessThan(
      Math.max(10 * maxBy(small, (r) => r.err), 2 * U),
    );
  });

  it("PW-5 产品可达域:每个调用点的底数 × 真实指数区间,相对误差 ≤1e-14", () => {
    const rows: { where: string; exp: number; err: number; T: number }[] = [];
    for (const { base, maxExp, where } of PRODUCT_REACHABLE) {
      for (let exp = 0; exp <= maxExp; exp += 1) {
        rows.push({ where, exp, ...measurePow(base, exp) });
      }
    }
    const offenders = rows
      .filter((r) => r.err > 1e-14)
      .map((r) => `${r.where} exp=${r.exp} err=${r.err.toExponential(2)}`);
    // 形式化的规模界同样要覆盖这些点
    const beyondModel = rows
      .filter((r) => r.err > U * (9.3 * r.T + 5))
      .map((r) => `${r.where} exp=${r.exp} err=${r.err.toExponential(2)}`);
    expect(rows.length, "可达域样本为空").toBeGreaterThan(200);
    expect(offenders, `可达域误差越过 1e-14:${offenders.slice(0, 8).join("；")}`).toEqual([]);
    expect(beyondModel, `可达域样本超出推导界:${beyondModel.slice(0, 8).join("；")}`).toEqual([]);
    // 常数项证据:这些点上误差与 |T| 同量级放大,但 T 本身被指数上界压住
    const maxT = Math.max(...rows.map((r) => r.T));
    expect(maxT, "可达域 |T| 太小 —— 上界枚举写错了").toBeGreaterThan(25);
  });

  it("PW-4 指数单调:底数>1 不减、<1 不增,跨十进制阶边界也不倒序", () => {
    const bases = [10, 2.3, 1.9, 24, 1.15, 0.7, 0.5625, 8, 1.5625];
    let checks = 0;
    let boundaryNear = 0;
    const inversions: string[] = [];
    for (const base of bases) {
      const increasing = base > 1;
      let prev = powN(base, -60);
      for (let k = -239; k <= 2400; k += 1) {
        const exp = k / 4;
        const cur = powN(base, exp);
        checks += 1;
        const sign = cmp(cur, prev);
        if (increasing ? sign < 0 : sign > 0) {
          inversions.push(`${base} 在 exp=${exp} 处倒序`);
        }
        // total 落在整数附近 = 正跨十进制阶,e = floor(total) 会跳一档
        const t = exp * Math.log10(base);
        if (Math.abs(t - Math.round(t)) < 5e-3) boundaryNear += 1;
        prev = cur;
      }
    }
    expect(checks, "单调性检查数为 0").toBeGreaterThan(20000);
    expect(boundaryNear, "没扫到阶边界附近,单调性没测到最容易错的点").toBeGreaterThan(300);
    expect(inversions, `powN 在指数上倒序:${inversions.slice(0, 5).join("；")}`).toEqual([]);
  });
});
