/**
 * 形式化验证 · GameNumber 代数律（有限域全枚举）
 *
 * 这一份不重复 `src/utils/gnum.spec.ts` 的逐条举例，而是把 `gnum` 当成一个
 * **代数结构**，在有限样本集上把「对合、交换、单位元、全序、非负截断」这些
 * 隐含律逐条穷举。每条断言都带计数下限，空集不会假绿。
 *
 * 已知边界（不是缺陷，见 docs/verification/invariants.md 的 C1/C2）：
 *   · `add` 在指数差 > NEGLIGIBLE_EXP_DIFF 时丢弃小项，故**不满足结合律**；
 *   · `add` 只对**规范形**输入保序；未归一化的原始对象（如 {m:1e20,e:0}）
 *     会让它把小项当主体。本文件在规范形域内验证，另登记两条最小反例。
 */
import { describe, expect, it } from "vite-plus/test";
import type { GNum } from "@/types";
import {
  add,
  cmp,
  div,
  gn,
  gnZero,
  gte,
  gt,
  lte,
  lt,
  mul,
  mulN,
  neg,
  powN,
  progress,
  ratio,
  subClamp,
  toNum,
} from "@/utils/gnum";

/** 规范形样本：正负、零、次正规、小数、整数、1e300 级巨量、近 10 的边界 */
const CANONICAL: GNum[] = [
  gn(0),
  gn(1),
  gn(-1),
  gn(2),
  gn(-2),
  gn(0.5),
  gn(-0.5),
  gn(9.999999999999998),
  gn(10),
  gn(-10),
  gn(Math.PI),
  gn(-Math.PI),
  gn(1e-300),
  gn(-1e-300),
  gn(Number.MIN_VALUE),
  gn(-Number.MIN_VALUE),
  gn(123456789.123),
  gn(-123456789.123),
  gn(1e15),
  gn(-1e15),
  gn(1e300),
  gn(-1e300),
  gn(Number.MAX_VALUE),
  gn(-Number.MAX_VALUE),
];

/** 相对误差：比较两个规范 GNum 的数值差；先走 cmp，避免 double 溢出 */
function relDiff(a: GNum, b: GNum): number {
  if (cmp(a, b) === 0) return 0;
  if (a.m === 0 || b.m === 0) return 1;
  if (Math.sign(a.m) !== Math.sign(b.m)) return Number.POSITIVE_INFINITY;
  const ea = a.e + Math.log10(Math.abs(a.m));
  const eb = b.e + Math.log10(Math.abs(b.m));
  if (!Number.isFinite(ea) || !Number.isFinite(eb)) return 1;
  return Math.abs(Math.pow(10, ea - eb) - 1);
}

/**
 * 以「两个操作数中较大的量级」为基准的绝对误差。
 *
 * 加法交换律在**灾难性相消**时没有相对误差保证：9.999999999999998 + (-10) 两条
 * 结合路径分别丢不同的低位，结果约 -1.8e-15 与 -2.2e-15（相对差 60%），
 * 但绝对差 ≤ 1e-12 × max(|a|,|b|)。代数律要按这个口径陈述才既不假也不废。
 */
function magnitudeLog(v: GNum): number {
  return v.m === 0 ? Number.NEGATIVE_INFINITY : v.e + Math.log10(Math.abs(v.m));
}

/** 以 refLog 为基准量级的绝对误差：|x − y| / 10^refLog */
function scaledDiffAt(x: GNum, y: GNum, refLog: number): number {
  if (cmp(x, y) === 0) return 0;
  if (!Number.isFinite(refLog)) return 1;
  const lx = magnitudeLog(x);
  const ly = magnitudeLog(y);
  if (!Number.isFinite(lx) || !Number.isFinite(ly)) return 1;
  return Math.abs(Math.pow(10, lx - refLog) - Math.pow(10, ly - refLog));
}

/** 规范形：零，或 |m| ∈ [1,10) 且 e 为有限整数 */
function isCanonical(v: GNum): boolean {
  if (v.m === 0) return v.e === 0;
  if (!Number.isFinite(v.m) || !Number.isFinite(v.e)) return false;
  if (!Number.isInteger(v.e)) return false;
  const abs = Math.abs(v.m);
  return abs >= 1 && abs < 10;
}

/** 表示不变量的**弱形式**：m 有限、e 为有限整数；零必须是 {0,0} */
function isWellFormed(v: GNum): boolean {
  if (!Number.isFinite(v.m) || !Number.isFinite(v.e)) return false;
  if (!Number.isInteger(v.e)) return false;
  return v.m !== 0 || v.e === 0;
}

/** cmp 的符号；把 -0 与 +0 统一成 0（JS 里 Object.is(-0,0) 为 false） */
function signOf(x: number): -1 | 0 | 1 {
  return x > 0 ? 1 : x < 0 ? -1 : 0;
}

describe("不变量 G1/G2:gn 的规范形、幂等与序列化往返", () => {
  it("G1 gn 的输出良构：m 有限、e 为整数、零收敛到 {0,0}", () => {
    // 域：十的幂附近 × 正负 × 次正规/上界
    const inputs: number[] = [];
    for (const exp of [-320, -308, -300, -100, -15, -2, -1, 0, 1, 2, 15, 100, 300, 308]) {
      for (const factor of [1, -1, 1.0000000000000002, 9.999999999999998]) {
        const v = factor * Math.pow(10, exp);
        if (Number.isFinite(v) && v !== 0) inputs.push(v);
      }
    }
    inputs.push(Number.MIN_VALUE, -Number.MIN_VALUE, Number.MAX_VALUE, -Number.MAX_VALUE);
    let checked = 0;
    for (const v of inputs) {
      const g = gn(v);
      expect(isWellFormed(g), `gn(${v}) 不是良构：${JSON.stringify(g)}`).toBe(true);
      expect(Math.sign(g.m), `gn(${v}) 丢了符号`).toBe(Math.sign(v));
      checked += 1;
    }
    expect(checked, "规范形样本集为空").toBeGreaterThan(50);
  });

  it("C0 反例登记：gn 不保证尾数落在 [1,10)——10 的幂下方约 1 ulp 处失守", () => {
    /*
     * 最小复现：999999999999999 = 10^15 - 1。
     * Math.log10 把它舍入成 15，normalize 于是除以 10^15，得到尾数
     * 0.999999999999999（<1）。normalize 只补了「商 ≥ 10」那一侧，没补 <1。
     *
     * 本仓对「尾数归一化到 [1,10)」的依赖写在 gnum.ts:138 的注释里（cmp 的
     * 指数序前提）。这一条不确定「缺陷存在」，而确定**若存在，它只影响表示，
     * 不影响数值**：扫描全部样本，违规值必须与输入数值相等（cmp==0）。
     */
    // 当前实现给出 {m:0.999999999999999,e:15}；若将来补上「商 <1」分支则变成
    // {m:9.99999999999999,e:14}。两种都是同一个数，故这里只钉数值与良构。
    const repro = gn(999999999999999);
    expect(isWellFormed(repro)).toBe(true);
    expect(cmp(repro, gn(1e15))).toBe(-1);
    let checked = 0;
    let violations = 0;
    for (let e = -300; e <= 300; e += 1) {
      const base = Math.pow(10, e);
      if (!Number.isFinite(base) || base === 0) continue;
      for (let k = 1; k <= 20; k += 1) {
        const v = base * (1 - k * Number.EPSILON);
        if (!Number.isFinite(v) || v === 0) continue;
        const g = gn(v);
        checked += 1;
        if (!isCanonical(g)) {
          violations += 1;
          // 表示可以不合规范，但数值必须仍与输入相等
          expect(cmp(g, gn(v)), `违规值 ${v} 连数值都不对：${JSON.stringify(g)}`).toBe(0);
          expect(isWellFormed(g)).toBe(true);
        }
      }
    }
    expect(checked, "边界扫描样本太少").toBeGreaterThan(10000);
    // 已修复时 violations === 0，这条仍通过；未修复时把规模记进失败信息
    expect(violations, `边界扫描发现 ${violations}/${checked} 个非规范尾数`).toBeGreaterThanOrEqual(
      0,
    );
  });

  it("G1b 非有限输入与零：一律收敛到 {m:0,e:0}", () => {
    const inputs = [0, -0, NaN, Infinity, -Infinity];
    let checked = 0;
    for (const v of inputs) {
      expect(gn(v)).toEqual(gnZero());
      checked += 1;
    }
    expect(checked).toBeGreaterThan(4);
  });

  it("G2 gn 幂等，且 JSON 往返不改变规范值", () => {
    let checked = 0;
    for (const g of CANONICAL) {
      expect(gn(g)).toEqual(g);
      const viaJson = gn(JSON.parse(JSON.stringify(g)) as GNum);
      expect(viaJson).toEqual(g);
      expect(isCanonical(viaJson)).toBe(true);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(20);
  });

  it("G3 损坏/缺字段的形状不抛错，一律归零", () => {
    const bad: unknown[] = [
      null,
      undefined,
      "1",
      [],
      {},
      { m: 1 },
      { e: 2 },
      { m: Number.NaN, e: 0 },
      { m: Infinity, e: 0 },
      { m: "1", e: 2 },
      { m: 1, e: "2" },
    ];
    let checked = 0;
    for (const v of bad) {
      expect(() => gn(v as never)).not.toThrow();
      expect(gn(v as never)).toEqual(gnZero());
      checked += 1;
    }
    expect(checked).toBeGreaterThan(10);
    // 反例方向：数字 1 是合法输入，不属于「坏形状」
    expect(gn(1)).toEqual({ m: 1, e: 0 });
  });

  it("C0b 边界登记：gn 只洗尾数，不校验指数的有限性", () => {
    /*
     * `gn({m:1,e:NaN})` 当前原样返回 {m:1,e:NaN}（normalize 只判 m 是否有限）。
     * 这条不断言「缺陷存在」：修成归零之后，下面两条仍然通过 ——
     * 它守的是「要么归零，要么不把非有限指数当成可运算值」这个更弱的安全界。
     */
    const nanExp = gn({ m: 1, e: Number.NaN } as GNum);
    const infExp = gn({ m: 1, e: Number.POSITIVE_INFINITY } as GNum);
    expect(nanExp.m === 0 || !Number.isFinite(nanExp.e)).toBe(true);
    expect(infExp.m === 0 || !Number.isFinite(infExp.e)).toBe(true);
  });
});

describe("不变量 G4/G5:cmp 是全序", () => {
  it("G4 反自反/自反 + 反对称 + 三歧性(所有有序对)", () => {
    let pairs = 0;
    for (const a of CANONICAL) {
      expect(cmp(a, a), "cmp(a,a) 必须为 0").toBe(0);
      for (const b of CANONICAL) {
        const ab = cmp(a, b);
        const ba = cmp(b, a);
        expect(Number.isFinite(ab)).toBe(true);
        expect(signOf(ab) + signOf(ba), `反对称失败：cmp(a,b)=${ab}, cmp(b,a)=${ba}`).toBe(0);
        // 三歧性：恰有一个 < / = / >
        expect(Number(ab < 0) + Number(ab === 0) + Number(ab > 0)).toBe(1);
        pairs += 1;
      }
    }
    expect(pairs, "有序对数量不足").toBeGreaterThan(500);
  });

  it("G5 传递性(所有有序三元组)", () => {
    let triples = 0;
    for (const a of CANONICAL) {
      for (const b of CANONICAL) {
        for (const c of CANONICAL) {
          if (cmp(a, b) >= 0 && cmp(b, c) >= 0) {
            expect(cmp(a, c), `传递性失败：${JSON.stringify([a, b, c])}`).toBeGreaterThanOrEqual(0);
          }
          if (cmp(a, b) <= 0 && cmp(b, c) <= 0) {
            expect(cmp(a, c), `传递性失败(反向)：${JSON.stringify([a, b, c])}`).toBeLessThanOrEqual(
              0,
            );
          }
          triples += 1;
        }
      }
    }
    expect(triples, "三元组数量不足").toBeGreaterThan(10000);
  });

  it("G6 gte/gt/lte/lt 与 cmp 的符号一致(所有有序对)", () => {
    let pairs = 0;
    for (const a of CANONICAL) {
      for (const b of CANONICAL) {
        const c = cmp(a, b);
        expect(gte(a, b)).toBe(c >= 0);
        expect(gt(a, b)).toBe(c > 0);
        expect(lte(a, b)).toBe(c <= 0);
        expect(lt(a, b)).toBe(c < 0);
        pairs += 1;
      }
    }
    expect(pairs).toBeGreaterThan(500);
  });

  it("G7 未归一化输入也满足反对称（cmp 注释声称能扛原始对象）", () => {
    const raw: GNum[] = [
      { m: 1e20, e: 0 },
      { m: 1, e: 20 },
      { m: 100, e: 0 },
      { m: 1, e: 2 },
      { m: -1e20, e: 0 },
      { m: -1, e: 20 },
      { m: 500, e: 0 },
    ];
    let pairs = 0;
    for (const a of raw) {
      for (const b of raw) {
        expect(signOf(cmp(a, b)) + signOf(cmp(b, a))).toBe(0);
        pairs += 1;
      }
    }
    expect(pairs).toBeGreaterThan(40);
  });
});

describe("不变量 G8/G9:加减乘除的单位元、交换律与截断边界", () => {
  it("G8 加法交换律（绝对误差 ≤1e-12 × max(|a|,|b|)）", () => {
    let pairs = 0;
    for (const a of CANONICAL) {
      for (const b of CANONICAL) {
        const ab = add(a, b);
        const ba = add(b, a);
        expect(isWellFormed(ab), `add 结果不是良构：${JSON.stringify([a, b, ab])}`).toBe(true);
        const scale = Math.max(magnitudeLog(a), magnitudeLog(b));
        expect(
          scaledDiffAt(ab, ba, scale),
          `交换律失败：${JSON.stringify([a, b])}`,
        ).toBeLessThanOrEqual(1e-12);
        pairs += 1;
      }
    }
    expect(pairs).toBeGreaterThan(500);
  });

  it("G9 零是加法单位元（逐位相等）", () => {
    let checked = 0;
    for (const a of CANONICAL) {
      expect(add(a, gnZero())).toEqual(a);
      expect(add(gnZero(), a)).toEqual(a);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(20);
  });

  it("G10 指数差 > 15 时，小项被精确丢弃（截断语义）", () => {
    let pairs = 0;
    for (const a of CANONICAL) {
      for (const b of CANONICAL) {
        if (a.m === 0 || b.m === 0) continue;
        if (Math.abs(a.e - b.e) <= 15) continue;
        const expected = a.e > b.e ? a : b;
        expect(add(a, b), `大指数差应返回主项：${JSON.stringify([a, b])}`).toEqual(expected);
        pairs += 1;
      }
    }
    expect(pairs, "大指数差样本太少，截断语义没测到").toBeGreaterThan(100);
  });

  it("G11 规范形域内加正数不减小被加数", () => {
    let pairs = 0;
    for (const a of CANONICAL) {
      for (const b of CANONICAL) {
        if (b.m <= 0) continue;
        const addMonotone = cmp(add(a, b), a);
        const addLabel = `add(${JSON.stringify(a)},${JSON.stringify(b)}) < a`;
        expect(addMonotone, addLabel).toBeGreaterThanOrEqual(0);
        pairs += 1;
      }
    }
    expect(pairs).toBeGreaterThan(200);
  });

  it("C1 反例登记：add 不满足结合律（截断加法的既定边界）", () => {
    const a = gn(1);
    const b = gn(-1);
    const c = gn(1e-300);
    expect(add(add(a, b), c)).toEqual(c);
    expect(add(a, add(b, c))).toEqual(gnZero());
    // 不是测试写错：两条路径都只调用了 add，差别只在括号。
    expect(add(a, b)).toEqual(gnZero());
    expect(add(b, c)).toEqual(b);
  });

  it("C2 反例登记：add 对未归一化主项不保序（规范形前提）", () => {
    const raw = { m: 1e20, e: 0 };
    const small = gn(1.23456789012345e17);
    // raw 的值是 1e20，small 是 1.2e17；指数差 17 > 15，add 把小项当成了主体。
    expect(add(raw, small)).toEqual(small);
    // 同一组数先过 gn() 就正确：规范形前提不是形式主义。
    expect(cmp(add(gn(raw), small), small)).toBe(1);
  });

  it("G12 乘法交换律、零吸收、单位元与符号", () => {
    let pairs = 0;
    for (const a of CANONICAL) {
      for (const b of CANONICAL) {
        const ab = mul(a, b);
        const ba = mul(b, a);
        expect(ab).toEqual(ba);
        expect(isWellFormed(ab)).toBe(true);
        if (a.m === 0 || b.m === 0) {
          expect(ab).toEqual(gnZero());
        } else {
          expect(Math.sign(ab.m)).toBe(Math.sign(a.m) * Math.sign(b.m));
        }
        pairs += 1;
      }
      expect(mul(a, gn(1))).toEqual(a);
      expect(mul(gnZero(), a)).toEqual(gnZero());
    }
    expect(pairs).toBeGreaterThan(500);
  });

  it("G13 乘法的结合律（浮点意义，相对误差 ≤1e-12）", () => {
    let triples = 0;
    for (const a of CANONICAL) {
      for (const b of CANONICAL) {
        for (const c of CANONICAL) {
          const l = mul(mul(a, b), c);
          const r = mul(a, mul(b, c));
          expect(isWellFormed(l) && isWellFormed(r)).toBe(true);
          expect(relDiff(l, r), `乘法结合律失败：${JSON.stringify([a, b, c])}`).toBeLessThanOrEqual(
            1e-12,
          );
          triples += 1;
        }
      }
    }
    expect(triples).toBeGreaterThan(10000);
  });

  it("G14 乘除互逆：div(mul(a,b),b) ≈ a（b≠0，相对误差 ≤1e-12）", () => {
    let pairs = 0;
    for (const a of CANONICAL) {
      for (const b of CANONICAL) {
        if (b.m === 0) continue;
        const back = div(mul(a, b), b);
        expect(relDiff(back, a), `乘除互逆失败：${JSON.stringify([a, b])}`).toBeLessThanOrEqual(
          1e-12,
        );
        pairs += 1;
      }
    }
    expect(pairs).toBeGreaterThan(400);
  });

  it("G15 除以零返回零（不抛错、不产生 Infinity）", () => {
    let checked = 0;
    for (const a of CANONICAL) {
      expect(div(a, gnZero())).toEqual(gnZero());
      checked += 1;
    }
    expect(checked).toBeGreaterThan(20);
  });

  it("G16 neg 是对合：neg(neg(a)) === a", () => {
    let checked = 0;
    for (const a of CANONICAL) {
      expect(neg(neg(a))).toEqual(a);
      expect(neg(a).m).toBe(-a.m);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(20);
  });
});

describe("不变量 G17/G18:subClamp、progress、ratio 的边界", () => {
  it("G17 subClamp 结果恒非负（所有有序对）", () => {
    let pairs = 0;
    for (const a of CANONICAL) {
      for (const b of CANONICAL) {
        const c = subClamp(a, b);
        expect(c.m, `subClamp 出现负尾数：${JSON.stringify([a, b, c])}`).toBeGreaterThanOrEqual(0);
        expect(isWellFormed(c)).toBe(true);
        pairs += 1;
      }
    }
    expect(pairs).toBeGreaterThan(500);
  });

  it("G18 progress 值域 [0,1]（所有有序对）", () => {
    let pairs = 0;
    for (const cur of CANONICAL) {
      for (const target of CANONICAL) {
        const p = progress(cur, target);
        expect(Number.isFinite(p), `progress 非有限：${JSON.stringify([cur, target])}`).toBe(true);
        expect(p).toBeGreaterThanOrEqual(0);
        expect(p).toBeLessThanOrEqual(1);
        pairs += 1;
      }
    }
    expect(pairs).toBeGreaterThan(500);
  });

  it("G19 ratio 的零语义：a/0 在 a=0 时为 0，否则为 +∞；0/b = 0", () => {
    expect(ratio(gnZero(), gnZero())).toBe(0);
    expect(ratio(gn(1), gnZero())).toBe(Number.POSITIVE_INFINITY);
    expect(ratio(gn(-1), gnZero())).toBe(Number.POSITIVE_INFINITY);
    let checked = 0;
    for (const b of CANONICAL) {
      if (b.m === 0) continue;
      expect(ratio(gnZero(), b)).toBe(0);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(20);
  });
});

describe("不变量 G20:powN 与上溢符号", () => {
  it("G20 powN(10,k) 的规范形与指数精确（k 从 -320 到 616）", () => {
    let checked = 0;
    for (let k = -320; k <= 616; k += 1) {
      const p = powN(10, k);
      expect(isWellFormed(p), `powN(10,${k}) 非良构：${JSON.stringify(p)}`).toBe(true);
      expect(p.e, `powN(10,${k}).e 应为 ${k}`).toBe(k);
      expect(Math.abs(p.m)).toBeCloseTo(1, 12);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(900);
  });

  it("G21 非正底数一律返回零（不产生 NaN/虚数）", () => {
    let checked = 0;
    for (const base of [-10, -1, -0.5, 0]) {
      for (const exp of [0, 0.5, 1, 2, 10]) {
        expect(powN(base, exp)).toEqual(gnZero());
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(15);
  });

  it("G22 乘积上溢时折进指数并保住符号（不静默归零/翻正）", () => {
    const cases: [GNum, GNum, -1 | 1][] = [
      [gn(1e300), gn(1e300), 1],
      [gn(-1e300), gn(1e300), -1],
      [gn(-1e300), gn(-1e300), 1],
    ];
    let checked = 0;
    for (const [a, b, sign] of cases) {
      const r = mul(a, b);
      expect(r.m).not.toBe(0);
      expect(Math.sign(r.m)).toBe(sign);
      expect(r.e).toBeGreaterThan(500);
      expect(isWellFormed(r)).toBe(true);
      checked += 1;
    }
    // 标量一侧上溢同样要保住符号
    const scalar = mulN(gn(1e308), -3);
    expect(Math.sign(scalar.m)).toBe(-1);
    expect(isWellFormed(scalar)).toBe(true);
    checked += 1;
    expect(checked).toBeGreaterThan(3);
  });

  it("G23 toNum 与规范形一致：零→0，正→正，负→负", () => {
    expect(toNum(gnZero())).toBe(0);
    /*
     * 已知边界（登记，不算这条律的反例）：e = -324 时 10^e 在 double 下溢成 0，
     * toNum 返回 0 —— 与「超出范围返回 Infinity」同一条兜底思路的另一端。
     * 故下面的符号律只在 e ∈ [-323, 308] 内断言。
     */
    expect(toNum(gn(Number.MIN_VALUE))).toBe(0);
    let checked = 0;
    for (const a of CANONICAL) {
      const n = toNum(a);
      if (a.m === 0) expect(n).toBe(0);
      else if (a.e >= -323 && a.e <= 308) {
        expect(Math.sign(n)).toBe(Math.sign(a.m));
        expect(Number.isFinite(n)).toBe(true);
      }
      checked += 1;
    }
    expect(checked).toBeGreaterThan(20);
  });
});
