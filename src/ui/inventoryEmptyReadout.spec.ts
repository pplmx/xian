/**
 * 行囊清单读数：空清单不许拼出「现看 1–0」。
 *
 * 旧实现（RED）：`itemListHint` 无条件拼 `现看 ${start+1}–${shown}`；空背包
 * `start=shown=0`，于是首行读数变成「0 件 · 现看 1–0」，下面还另写着「行囊空空」。
 * 读数与真实区间相反（下界 1、上界 0），是玩家可见的假数字。
 *
 * 现在读数收进 `ui/inventoryDesk.inventoryListHint`，`shown===0` 时只报件数。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { readSource } from "@/test/readSource";
import { INVENTORY_RENDER_BATCH, inventoryWindow } from "@/core/inventoryRender";
import { inventoryListHint } from "@/ui/inventoryDesk";

describe("行囊清单读数 · 空清单不再拼 1–0", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("空窗口：旧公式的原料确实是 start=0 / shown=0", () => {
    const page = inventoryWindow([], INVENTORY_RENDER_BATCH);
    expect(page).toEqual({ visible: [], start: 0, shown: 0, hidden: 0 });
    // 旧实现无条件拼出来的读数
    expect(`现看 ${page.start + 1}–${page.shown}`).toBe("现看 1–0");
  });

  it("空清单只报件数，不报区间", () => {
    expect(inventoryListHint({ total: 0, start: 0, shown: 0, scope: "all", newItemCount: 0 })).toBe(
      "0 件",
    );
    expect(inventoryListHint({ total: 0, start: 0, shown: 0, scope: "new", newItemCount: 0 })).toBe(
      "0 件本次新得",
    );
  });

  it("非空清单仍报真实区间（含新得提示）", () => {
    // 清单非空但本拍还没放出任何一件（窗口 limit=0 的异常入参）也不许印 1–0
    expect(inventoryListHint({ total: 5, start: 0, shown: 0, scope: "all", newItemCount: 0 })).toBe(
      "5 件",
    );
    expect(inventoryListHint({ total: 3, start: 0, shown: 3, scope: "all", newItemCount: 0 })).toBe(
      "3 件 · 现看 1–3",
    );
    expect(inventoryListHint({ total: 3, start: 0, shown: 3, scope: "all", newItemCount: 2 })).toBe(
      "3 件 · 新得 2 件先列 · 现看 1–3",
    );
    expect(inventoryListHint({ total: 3, start: 0, shown: 3, scope: "new", newItemCount: 2 })).toBe(
      "3 件本次新得 · 现看 1–3",
    );
  });

  it("视图确实接上单源函数，不再自己拼 range", () => {
    const view = readSource("src/views/InventoryView.vue");
    expect(view).toContain("inventoryListHint({");
    expect(view).not.toContain("const range = `现看 ${itemPage.value.start + 1}");
  });
});
