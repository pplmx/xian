/**
 * 秘境入口代价 · 越往后不许越便宜 —— 属性版。
 *
 * ## 历史缺陷（commit caeb4d22 / docs/development.md:23503）
 *
 * `entryCostOf` 两支写法:灵石走 `stoneByTier(tierOfMajor(major), …)` 按层级指数放大,
 * 道源走 `def.cost.daoSource` —— **一个常数**。真仙(tier 21)→ 道祖(tier 32)
 * 灵石是 ×1165,而道源纹丝不动;同一处天界秘境越往后越便宜,到道祖时
 * 一笔 90 道源的入场费只占当世收入 0.1%。
 *
 * 属性换两条独立轴:
 *   ① 所有秘境(major 递增)代价不许下降;层级真的变高时必须变贵;
 *   ② 每处道源秘境,从门槛境到最高境的代价之比必须 > 1 且 ≤ 6 —— 旧实现恒为 1。
 */
import { expect, describe, it } from "vite-plus/test";
import { SECRET_REALMS, type SecretRealmDef } from "@/data/secretRealms";
import { MAX_MAJOR } from "@/data/realms";
import { entryCostOf, entryCostText, tierOfMajor } from "../secretRealm";
import { toNum } from "@/utils/gnum";
import { assertProperty, int, shrinkNumbers } from "@/test/propertyHarness";

const DAO_REALMS = SECRET_REALMS.filter(
  (def): def is SecretRealmDef & { cost: { daoSource: number } } => "daoSource" in def.cost,
);

/** 入口代价折成可比较的正数(两币种不可直接相加,但各自只在本支内比较) */
function costAt(def: SecretRealmDef, major: number): number {
  const c = entryCostOf(def, major);
  return c.kind === "stone" ? toNum(c.stone) : c.daoSource;
}

describe("秘境入口 · 代价随境界不降", () => {
  it("任意秘境、任意相邻境界:代价不许下降;层级变高时必须更贵", () => {
    expect(() =>
      assertProperty<{ realmIndex: number; major: number }>({
        name: "秘境代价随 major 单调不降、跨层必涨",
        runs: 120,
        gen: (rng) => ({
          realmIndex: int(rng, 0, SECRET_REALMS.length - 1),
          major: int(rng, 0, MAX_MAJOR - 1),
        }),
        check: ({ realmIndex, major }) => {
          const def = SECRET_REALMS[realmIndex]!;
          const lo = Math.max(def.minMajor, major);
          const hi = Math.min(MAX_MAJOR, lo + 1);
          if (hi <= lo) return null;
          const before = costAt(def, lo);
          const after = costAt(def, hi);
          if (!(Number.isFinite(before) && Number.isFinite(after))) {
            return `${def.id} 在境 ${lo}→${hi} 的代价不是有限数:${before} → ${after}`;
          }
          const tierBefore = tierOfMajor(lo);
          const tierAfter = tierOfMajor(hi);
          if (tierAfter > tierBefore && !(after > before)) {
            return (
              `${def.id}:层级 ${tierBefore} → ${tierAfter}(境 ${lo}→${hi}),` +
              `而入口代价没有变贵:${before} → ${after}`
            );
          }
          if (after < before) {
            return `${def.id}:境 ${lo}→${hi} 的入口代价反而下降:${before} → ${after}`;
          }
          return null;
        },
        shrink: (input, stillFails) => shrinkNumbers(input, ["realmIndex", "major"], stillFails),
      }),
    ).not.toThrow();
  });

  it("道源秘境:最高境代价 / 门槛境代价 ∈ (1,6] —— 旧实现恒为常数,比值为 1", () => {
    expect(() =>
      assertProperty<{ realmIndex: number }>({
        name: "daoSourceCostAt 随境界缩放",
        runs: DAO_REALMS.length,
        gen: (() => {
          let i = 0;
          return () => ({ realmIndex: (i++ % DAO_REALMS.length) as number });
        })(),
        check: ({ realmIndex }) => {
          const def = DAO_REALMS[realmIndex]!;
          const base = costAt(def, def.minMajor);
          const top = costAt(def, MAX_MAJOR);
          if (!(base > 0)) return `${def.id}:门槛境代价为 ${base},判据会空转`;
          const ratio = top / base;
          if (!(ratio > 1)) {
            return `${def.id}:门槛境(${def.minMajor})${base} → 最高境 ${top},代价没有随境界抬高`;
          }
          if (ratio > 6) {
            return `${def.id}:门槛境 ${base} → 最高境 ${top},涨幅 ×${ratio.toFixed(2)} 超过 6 倍`;
          }
          return null;
        },
        shrink: (input, stillFails) => shrinkNumbers(input, ["realmIndex"], stillFails),
      }),
    ).not.toThrow();
  });

  it("代价文案与结算同源:文案里的数字 == entryCostOf 的数(不允许两本账)", () => {
    expect(() =>
      assertProperty<{ realmIndex: number; major: number }>({
        name: "entryCostText 与 entryCostOf 同源",
        runs: 80,
        gen: (rng) => ({
          realmIndex: int(rng, 0, SECRET_REALMS.length - 1),
          major: int(rng, 0, MAX_MAJOR),
        }),
        check: ({ realmIndex, major }) => {
          const def = SECRET_REALMS[realmIndex]!;
          const c = entryCostOf(def, major);
          const text = entryCostText(def, major);
          if (c.kind === "daoSource" && !text.includes(String(c.daoSource))) {
            return `${def.id} 境 ${major}:文案「${text}」不含道源数 ${c.daoSource}`;
          }
          if (c.kind === "stone" && toNum(c.stone) > 0 && !text.includes("灵石")) {
            return `${def.id} 境 ${major}:灵石代价的文案「${text}」没有灵石单位`;
          }
          return null;
        },
        shrink: (input, stillFails) => shrinkNumbers(input, ["realmIndex", "major"], stillFails),
      }),
    ).not.toThrow();
  });
});
