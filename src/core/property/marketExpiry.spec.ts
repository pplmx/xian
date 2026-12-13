/**
 * 坊市购买 —— 跨过换货窗口的那一瞬，不许替玩家买下他没看过的那件。
 *
 * ## 历史缺陷（commit 63858bce）
 *
 * 货架与悬赏板都按 `idx` 认货，而 `sync` 在跨过刷新窗口时**整架换新**。
 * 换新那一瞬点下「购买」，扣的是屏幕上那格的价，成交的却是同号的新货：
 * 灵石照扣、装备品质还按新的 `(stockedAt, idx)` 再生 —— 与屏幕上的标价、品相全对不上。
 *
 * 修复让 `buy` 先比对换新前后的数组：换新即返回 `expired`，灵石不扣、货不入袋、
 * 旧架那格不动。
 *
 * 本属性用随机格号与余额模拟「屏幕上还是旧架、窗口已过」的瞬间：
 * 旧实现返回 `ok` 并扣钱，新实现必须返回 `expired` 且一枚灵石不动。
 */
import { expect, describe, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { useMarketStore } from "@/stores/market";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { resetSaveReader } from "@/core/singleWriter";
import { MARKET_SLOTS } from "@/data/market";
import { gn, toNum } from "@/utils/gnum";
import { assertProperty, int } from "@/test/propertyHarness";

interface BuyCase {
  idx: number;
  stones: number;
}

function setupShop(stones: number): void {
  setActivePinia(createPinia());
  // saveReader 是模块级 ref，不随 pinia 重置；只读页会让 sync 整个不换货
  resetSaveReader();
  const player = usePlayerStore();
  player.initCharacter("坊市探针", { roots: [] } as never);
  useResourcesStore().addStone(gn(stones));
}

describe("坊市 · 换货瞬间不成交", () => {
  it("屏幕上是旧架、窗口已过时，buy 必须返回 expired 且不扣灵石（旧实现：照买新货）", () => {
    expect(() =>
      assertProperty<BuyCase>({
        name: "坊市跨窗口购买不成交",
        runs: 20,
        gen: (rng) => ({
          idx: int(rng, 0, MARKET_SLOTS - 1),
          stones: int(rng, 1e6, 1e9),
        }),
        check: ({ idx, stones }) => {
          setupShop(stones);
          const market = useMarketStore();
          const resources = useResourcesStore();
          market.sync(Date.now());
          if (market.stock.length === 0) return "货架没有生成 —— 判据空转";

          const oldShelf = market.stock;
          const oldSlot = oldShelf.find((s) => s.idx === idx);
          if (!oldSlot) return `旧架上没有第 ${idx} 格 —— 判据空转`;
          // 屏幕上画的还是这架旧货，但刷新窗口已经过了
          market.stockedAt = 0;
          const beforeStone = toNum(resources.spiritStone);

          const result = market.buy(idx);
          if (market.stock === oldShelf) {
            return "货架没有换新 —— 这条属性要量的瞬间没有发生";
          }
          if (result !== "expired") {
            return `跨窗口购买返回「${result}」，应拒绝成交 —— 玩家会买到没看过的那件`;
          }
          if (toNum(resources.spiritStone) !== beforeStone) {
            return "跨窗口购买扣了灵石 —— 货没成交，钱却付了";
          }
          if (oldSlot.sold) return "旧架那格被标成售罄 —— 玩家没买到的货消失了";
          return null;
        },
      }),
    ).not.toThrow();
  });
});
