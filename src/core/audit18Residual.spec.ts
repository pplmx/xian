/**
 * 第十八轮审计（洞府/灵脉/炼丹/技艺）已修项 D1~D3 的回归。
 */
import { afterEach, describe, expect, it } from "vite-plus/test";
import { readSource } from "@/test/readSource";
import { resetPinia } from "@/test/specKit";
import { keptHerbOnFail } from "./pillCraftNumbers";

afterEach(() => {
  resetPinia();
});

describe("D1 灵草坊在炼丹弹窗之上", () => {
  it("灵草坊用 top 层；打开灵草坊先收起配方详情", () => {
    const shop = readSource("src/components/inventory/HerbShopDialog.vue");
    expect(shop, "灵草坊仍被同层或 detail(top) 压住").toContain('title="灵草坊" top');
    const dialog = readSource("src/components/inventory/BrewingDialog.vue");
    expect(dialog).toContain("function openHerbShop()");
    expect(dialog).toContain('emit("open-herb-shop")');
    expect(dialog).toContain('detailId.value = null;\n  emit("open-herb-shop")');
  });
});

describe("D2 配方详情随 store 重算，不再存快照", () => {
  it("detailId + computed 从当前 recipes 现读", () => {
    const dialog = readSource("src/components/inventory/BrewingDialog.vue");
    expect(dialog).toContain("const detailId = ref<string | null>(null)");
    expect(dialog, "仍存点开当刻的行快照").not.toContain("ref<BrewRecipeRow | null>");
    expect(dialog).toContain("const detailRow = computed(");
    expect(dialog).toContain("recipes.value.map((row) => [row.def.id, row])");
  });
});

describe("D3 炉前保料与炸炉实算同一算式", () => {
  it("同一 skill/投入/护料下，预览与引擎取整逐值一致", () => {
    const cases: [number, number, number][] = [
      [46, 78.26086956521738, 0.6],
      [576, 98.50746268656717, 1.4],
      [6, 20, 0],
      [4, 0, 0],
      [100, 100, 2],
    ];
    for (const [herb, skill, mod] of cases) {
      const kept = keptHerbOnFail(herb, skill, mod);
      expect(kept).toBeGreaterThanOrEqual(0);
      expect(kept).toBeLessThanOrEqual(herb);
      expect(kept).toBe(
        Math.min(
          herb,
          Math.max(0, Math.floor(herb * (0.2 + 0.3 * Math.min(1, skill / 100)) * (1 + mod))),
        ),
      );
    }
    expect(keptHerbOnFail(46, 78.26086956521738, 0.6)).toBe(31);
    expect(keptHerbOnFail(576, 98.50746268656717, 1.4)).toBe(576);
    expect(keptHerbOnFail(6, 20, 0)).toBe(1);
  });

  it("useBrewing 与 engineCraft 都调同一枚 keptHerbOnFail", () => {
    expect(readSource("src/composables/useBrewing.ts")).toContain("keptHerbOnFail(cost.herb");
    expect(readSource("src/core/engineCraft.ts")).toContain("keptHerbOnFail(");
  });
});
