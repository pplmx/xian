/**
 * 坊市售灵草：置灰条件、按钮文案与结算必须读同一份口径。
 *
 * 旧实现（RED）:按钮 `:disabled="!resources.hasSmall('herb', MARKET_MAT_COUNT)"` 只认
 * **当前品阶**；而文案 `herbSellShort` 与 `stores/market.sellMaterial` 都按五档汇总 Σ。
 * 升级后攒下的旧品阶草会让按钮灰着、且不显示「尚差」，点不得而账上其实卖得掉。
 *
 * 本用例把三处钉在一起：跨品阶 12 株凡品 → 按钮可点、不报差、真成交且扣对。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { readSource } from "@/test/readSource";
import { MARKET_MAT_COUNT } from "@/data/market";
import { materialSellPrice } from "@/core/marketService";
import { useMarketStore } from "@/stores/market";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { toNum } from "@/utils/gnum";

describe("坊市售灵草 · 跨品阶的置灰/文案/结算同源", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("12 株凡品、当前境界已升到灵品：按钮可点、不报差、成交并扣对", () => {
    const player = usePlayerStore();
    const resources = useResourcesStore();
    const market = useMarketStore();
    player.major = 5; // 当前草品 = 灵品（2）
    resources.grantHerbs(MARKET_MAT_COUNT, 1); // 五档合计 12，全在凡品
    const stoneBefore = toNum(resources.spiritStone);

    expect(resources.herb).toBe(MARKET_MAT_COUNT);
    expect(resources.herbOf(1)).toBe(MARKET_MAT_COUNT);
    expect(resources.herbOf(2)).toBe(0);

    const view = readSource("src/views/MarketView.vue");
    // 旧实现的红点：这里的 disabled 只认当前品阶
    expect(view, "售灵草的置灰条件必须读与文案同源的缺口").toContain(
      ':disabled="herbSellShort > 0"',
    );
    expect(view, "不许再用当前品阶的 hasSmall('herb') 当置灰条件").not.toContain(
      ":disabled=\"!resources.hasSmall('herb', MARKET_MAT_COUNT)\"",
    );
    expect(view, "缺口与结算同读汇总株数").toContain("materialSellShortfall(resources.herb)");
    // 文案：缺口为 0 → 不显示「尚差」，按钮可点
    expect(Math.max(0, MARKET_MAT_COUNT - resources.herb)).toBe(0);

    // 结算：跨档汇总真扣
    expect(market.sellMaterial("herb", player.major)).toBe(true);
    expect(resources.herb).toBe(0);
    expect(resources.herbOf(1)).toBe(0);
    expect(resources.herbOf(2)).toBe(0);
    expect(toNum(resources.spiritStone) - stoneBefore).toBeCloseTo(
      toNum(materialSellPrice(player.major)),
      6,
    );
  });

  it("缺口函数：够则 0、不够按真实缺口报，且非有限/负库存不炸", async () => {
    // 旧实现只有视图里的一行 Math.max；现在收成 core 的单源函数
    const { materialSellShortfall } = await import("@/core/marketService");
    expect(materialSellShortfall(12, 12)).toBe(0);
    expect(materialSellShortfall(13, 12)).toBe(0);
    expect(materialSellShortfall(5, 12)).toBe(7);
    expect(materialSellShortfall(0, 12)).toBe(12);
    expect(materialSellShortfall(Number.NaN, 12)).toBe(12);
    expect(materialSellShortfall(-3, 12)).toBe(12);
  });
});
