/**
 * 坊市价格 · 负尾数不是「便宜」，是坏值（F29 属性化）
 *
 * ## 为什么把固定样例改写成属性
 *
 * 反例搜猎的最小输入是货架 `price: {m:-100,e:0}`：旧 `asPrice` 只修形状不修符号，
 * 负价原样穿过修形；`buy` 里 `spendStone(负额)` 被引擎按**加账**处理（实测余额
 * 0 → 100），货照给。本文件把 `price` 的 JSON 形状当随机输入，覆盖正 / 零 / 负 /
 * 非有限 / 非数字，断言两件事：
 *
 * 1. 修形后价格非负：负尾数与坏形状一律归零，正价原样；
 * 2. 消费侧：拿着 0 灵石买这一格，**余额绝不允许变多**（旧实现会进账）。
 *
 * ## 旧实现为什么红
 *
 * 旧 `asPrice` 只判 `m/e` 是不是有限数字，`m < 0` 直接 `gn({m,e})` 保留。
 * 生成器只要抽到负尾数，上面两条都会红；旧 `buy` 把负价当加账，消费侧那条会
 * 报出「买货反而让灵石变多」。
 */
import { describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { resetSaveReader } from "@/core/singleWriter";
import { useMarketStore } from "@/stores/market";
import { useResourcesStore } from "@/stores/resources";
import { toNum, gn } from "@/utils/gnum";
import { asPrice } from "@/utils/saveShape";
import { assertProperty, int, pick } from "@/test/propertyHarness";

/** 一份可能坏掉的 GNum 形状；负尾数、非有限、非数字都在里面 */
function rawPrice(rng: () => number): unknown {
  const variant = int(rng, 0, 8);
  if (variant === 0) return { m: -int(rng, 1, 1_000_000), e: int(rng, 0, 6) };
  if (variant === 1) return { m: int(rng, 0, 1_000_000), e: int(rng, 0, 6) };
  if (variant === 2) return { m: 0, e: int(rng, 0, 6) };
  if (variant === 3) return { m: Number.NaN, e: 0 };
  if (variant === 4) return { m: 1, e: Number.POSITIVE_INFINITY };
  if (variant === 5) return { m: "5", e: 0 };
  if (variant === 6) return pick(rng, [null, undefined, {}, [], 42, "100"]);
  return { m: int(rng, -100, 100), e: int(rng, -2, 2) };
}

function validPrice(v: unknown): number {
  if (!v || typeof v !== "object" || Array.isArray(v)) return 0;
  const raw = v as { m?: unknown; e?: unknown };
  if (typeof raw.m !== "number" || typeof raw.e !== "number") return 0;
  if (!Number.isFinite(raw.m) || !Number.isFinite(raw.e)) return 0;
  if (raw.m < 0) return 0;
  return toNum(gn({ m: raw.m, e: raw.e }));
}

describe("坊市价格 · 符号修形与消费侧", () => {
  it("F29 · 任意价格：修形后非负、正价原样，0 灵石买货不会变富", () => {
    let sawNegative = false;
    expect(() =>
      assertProperty<{ raw: unknown }>({
        name: "market asPrice 负尾数归零",
        seed: 0x29f29,
        runs: 56,
        gen: (rng) => ({ raw: rawPrice(rng) }),
        check: ({ raw }) => {
          if (
            raw &&
            typeof raw === "object" &&
            !Array.isArray(raw) &&
            typeof (raw as { m?: unknown }).m === "number" &&
            (raw as { m: number }).m < 0
          ) {
            sawNegative = true;
          }
          const expected = validPrice(raw);
          const fixed = toNum(asPrice(raw));
          if (fixed !== expected) {
            return (
              `price=${JSON.stringify(raw)} 修形后为 ${fixed}，应为 ${expected} —— ` +
              (expected === 0 ? "负尾数 / 坏形状必须归零" : "正价应原样保留")
            );
          }

          setActivePinia(createPinia());
          resetSaveReader();
          const market = useMarketStore();
          market.stock = [
            {
              kind: "material",
              idx: 0,
              matId: "ore",
              count: 1,
              price: raw,
              sold: false,
            },
          ] as never;
          market.stockedAt = Date.now();
          market.sanitize();

          const slot = market.stock[0];
          if (!slot) return "修形把这一格整个丢了 —— 判据失去对象";
          const price = toNum(slot.price);
          if (price < 0) return `修形后货架仍有负价 ${price}`;
          if (price !== expected) {
            return `货架修形后的价 ${price} 与 asPrice 的 ${expected} 不同源`;
          }

          const resources = useResourcesStore();
          resources.spiritStone = gn(0);
          market.buy(0);
          if (toNum(resources.spiritStone) > 0) {
            return (
              `0 灵石买下这格后余额变成 ${toNum(resources.spiritStone)} —— ` +
              `负价被引擎当成了加账，买货反而进账`
            );
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawNegative, "随机输入没有一次负尾数 —— F29 的分支会空转").toBe(true);
  });
});
