/**
 * 资源账 · 负余额与无穷灵气不许过修形（F64 属性化）
 *
 * ## 历史缺陷（commit 152de767 的 F64）
 *
 * `stores/resources.ts` 的修形只做 `gn()` 归一，而 `gn()` 只保证尾数有限、
 * **不保证非负**：坏档写 `spiritStone:{m:-100,e:0}` 或 `qi:-50`，修形后原样保留。
 * 于是界面长期显示负余额，所有「够不够」判定失真；`qi:1e308` 也能过修形，
 * 下一拍结算把灵气算成无穷。修复给灵石/灵气各加了下界，并给灵气按
 * 「标称容量 × 积余倍数」封顶（与 `setQi` / `clampQi` 同一口径）。
 *
 * ## 旧实现为什么红
 *
 * 随机输入里只要出现一次负灵石、负灵气或超上限灵气，下面几条断言就红：
 *
 * ```text
 *   修形后灵石尾数 m finite 且 ≥ 0（GNum 的指数可以很大 —— 见下方口径）；
 *   修形后灵气 finite 且落在 [0, qiCap(major, sub) × QI_BANK_MULT]；
 *   灵草五品与页 / 尘 / 矿石 / 悟道同属一本资源账，修形后 finite 非负。
 * ```
 *
 * 旧实现把负值原样留下（`toNum` 负、`qi` 负），`1e308` 也只被 `gn()` 换了个
 * 写法 —— 三条分支全部当场点名。
 *
 * ## 口径
 *
 * 期望上界不抄实现里的中间值：用 `qiCap(major, sub)` 与 `QI_BANK_MULT` 现算，
 * 与修形站声明的那条公式同源。随机输入覆盖合法值 / 负数 / 零 / ±1e308 /
 * NaN / ±Infinity / 字符串 / 对象 / 半成品 GNum；`major` / `sub` 也由生成器给出，
 * 避免「容量上界」每次都落在同一个值上。失败时装置给出种子与最小反例。
 *
 * 断言只钉**尾数**非负有限，不钉 `toNum(spiritStone)` 有限：GNum 本来就能表示
 * 远超 double 的灵石（合法大数 `toNum` 会溢出成 Infinity）。而
 * `{m:1,e:Infinity}` 这类**指数**非有限的坏形仍会穿过 `gn()` —— 那是
 * `docs/verification/invariants.md` 的 CX-2 已登记的反例（仅内存路径可达），
 * 不在 F64 的「负余额」口径内，本属性不把它算进来。
 */
import { describe, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { gn, toNum } from "@/utils/gnum";
import { HERB_GRADES } from "@/data/herbGrades";
import { QI_BANK_MULT, SUB_LEVELS } from "@/data/constants";
import { MAX_MAJOR } from "@/data/realms";
import { qiCap } from "@/core/formulas";
import { assertProperty, int, pick } from "@/test/propertyHarness";

interface ResourcesCase {
  major: number;
  sub: number;
  stone: unknown;
  qi: unknown;
  herbs: Record<string, unknown>;
  ore: unknown;
  page: unknown;
  dust: unknown;
  wudao: unknown;
}

/** 一份坏值池 —— 负数、非有限、数字类坏形与合法值混排 */
const BAD_NUMBERS: readonly unknown[] = [
  -1,
  -0.5,
  -1e308,
  Number.NEGATIVE_INFINITY,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  1e308,
  "12",
  "x",
  null,
  undefined,
  {},
  [],
  true,
];

const GNUM_BAD: readonly unknown[] = [
  { m: -1, e: 0 },
  { m: -100, e: 2 },
  { m: -1e308, e: 1e308 },
  { m: Number.NaN, e: 0 },
  { m: 1, e: Number.POSITIVE_INFINITY },
  { m: 1e308, e: 1e308 },
  { m: "5", e: 0 },
  { m: 1 },
  {},
  [],
];

/** 大概率是坏值，小概率是合法值 —— 合法值用来防「一律归零」的假绿 */
function rawNum(rng: () => number, max = 1_000_000): unknown {
  if (rng() < 0.35) return int(rng, 0, max);
  return pick(rng, BAD_NUMBERS);
}

function rawStone(rng: () => number): unknown {
  const roll = rng();
  if (roll < 0.35) return gn(int(rng, 0, 1_000_000));
  if (roll < 0.75) return pick(rng, GNUM_BAD);
  return pick(rng, BAD_NUMBERS);
}

function genResources(rng: () => number): ResourcesCase {
  const herbs: Record<string, unknown> = {};
  for (const grade of HERB_GRADES) herbs[String(grade)] = rawNum(rng, 500);
  return {
    major: int(rng, 0, MAX_MAJOR),
    sub: int(rng, 0, SUB_LEVELS - 1),
    stone: rawStone(rng),
    qi: rawNum(rng, 100_000),
    herbs,
    ore: rawNum(rng, 1000),
    page: rawNum(rng, 1000),
    dust: rawNum(rng, 1000),
    wudao: rawNum(rng, 1000),
  };
}

/** 输入里这份灵石是否是负值（用于反空转断言，不参与判定） */
function looksNegativeStone(raw: unknown): boolean {
  if (typeof raw === "number") return raw < 0;
  if (raw && typeof raw === "object" && "m" in raw) {
    const m = (raw as { m?: unknown }).m;
    return typeof m === "number" && m < 0;
  }
  return false;
}

/** 收缩：先只留一种坏资源，再把其余字段归零 —— 最小反例应是一处坏值，不是整张表 */
function shrinkResources(
  input: ResourcesCase,
  stillFails: (candidate: ResourcesCase) => boolean,
): ResourcesCase[] {
  const clean: ResourcesCase = {
    major: 0,
    sub: 0,
    stone: { m: 0, e: 0 },
    qi: 0,
    herbs: {},
    ore: 0,
    page: 0,
    dust: 0,
    wudao: 0,
  };
  const candidates: ResourcesCase[] = [
    { ...clean, stone: { m: -1, e: 0 } },
    { ...clean, stone: { m: -100, e: 2 } },
    { ...clean, qi: -1 },
    { ...clean, qi: 1e308 },
    { ...clean, qi: Number.POSITIVE_INFINITY },
    { ...clean, herbs: { 1: -1 } },
    { ...clean, ore: -1 },
    { ...clean, major: input.major, sub: input.sub, qi: 1e308 },
  ];
  return candidates.filter(stillFails);
}

describe("资源账修形 · 负余额与超上限灵气", () => {
  it("F64 · 任意坏值：灵石非负、灵气 ≤ 容量×积余，材料非负", () => {
    let sawNegativeStone = false;
    let sawNegativeQi = false;
    let sawOverCapQi = false;
    expect(() =>
      assertProperty<ResourcesCase>({
        name: "resources.sanitize 负资源与灵气上限",
        seed: 0x64f64,
        runs: 48,
        gen: genResources,
        shrink: shrinkResources,
        check: ({ major, sub, stone, qi, herbs, ore, page, dust, wudao }) => {
          resetPinia();
          const player = usePlayerStore();
          player.major = major;
          player.sub = sub;

          if (looksNegativeStone(stone)) sawNegativeStone = true;
          if (typeof qi === "number" && qi < 0) sawNegativeQi = true;

          const resources = useResourcesStore();
          resources.spiritStone = stone as never;
          resources.qi = qi as never;
          resources.herbs = herbs as never;
          resources.ore = ore as never;
          resources.page = page as never;
          resources.dust = dust as never;
          resources.wudao = wudao as never;

          try {
            resources.sanitize();
          } catch (e) {
            return `resources.sanitize 对坏资源抛错 —— ${(e as Error).message}`;
          }

          /*
           * 只判尾数：合法灵石可以是 1e616，`toNum` 溢出成 Infinity 是 GNum 的
           * 设计（见 invariants.md CX-2 对指数坏形的登记）。
           */
          const fixedM = resources.spiritStone.m;
          if (!Number.isFinite(fixedM) || fixedM < 0) {
            return `灵石 ${String(stone)} 修形后尾数 m=${fixedM} —— 负/非有限余额必须归零`;
          }
          if (toNum(resources.spiritStone) < 0) {
            return `灵石 ${String(stone)} 修形后 toNum 为负 —— 负余额在机制里等于赊账`;
          }

          const fixedQi = resources.qi;
          if (!Number.isFinite(fixedQi) || fixedQi < 0) {
            return `灵气 ${String(qi)} 修形后为 ${fixedQi} —— 负/非有限灵气必须归零`;
          }
          const bankCap = qiCap(major, sub) * QI_BANK_MULT;
          if (typeof qi === "number" && Number.isFinite(qi) && qi > bankCap) {
            sawOverCapQi = true;
          }
          if (fixedQi > bankCap + 1e-9) {
            return `灵气 ${String(qi)} 修形后为 ${fixedQi}，超过容量上界 ${bankCap}`;
          }

          for (const grade of HERB_GRADES) {
            const value = resources.herbs[grade];
            if (!Number.isFinite(value) || value < 0) {
              return `灵草 ${grade} 品 ${String(herbs[String(grade)])} 修形后为 ${value}`;
            }
          }
          const smalls = {
            ore: resources.ore,
            page: resources.page,
            dust: resources.dust,
            wudao: resources.wudao,
          };
          for (const [key, value] of Object.entries(smalls)) {
            if (!Number.isFinite(value) || value < 0) {
              return `${key}=${String(value)} 修形后为 ${value} —— 材料账不许为负/非有限`;
            }
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawNegativeStone || sawNegativeQi, "随机输入没走到负资源 —— F64 的下界分支会空转").toBe(
      true,
    );
    expect(sawOverCapQi, "随机输入没走到超上限灵气 —— F64 的上界分支会空转").toBe(true);
  });
});
