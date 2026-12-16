/**
 * 第十四轮审计（存档/导入导出/重置/离线归来）已修项 D3~D7 的源判据。
 */
import { describe, expect, it, vi } from "vite-plus/test";
import { readSource } from "@/test/readSource";
import { importSaveText } from "./save";

describe("D6 离线首领也记 battles", () => {
  it("offline 首领战 track(battles) 与在线同源", () => {
    const src = readSource("src/core/offline.ts");
    const at = src.indexOf("bossFights += 1;");
    expect(at).toBeGreaterThan(0);
    expect(src.slice(at, at + 160)).toContain('track("battles")');
  });
});

describe("D3/D4 离线会话账与收尾", () => {
  it("trip 累计 dust 并写入 session.dustGain", () => {
    const src = readSource("src/core/offline.ts");
    expect(src).toContain("items: 0, wudao: 0, dust: 0");
    expect(src).toContain("dustGain: current.dustGain + trip.dust");
    expect(src).toContain("trip.dust += battleDust");
    expect(src).toContain("trip.dust += res.dust");
    expect(src).toContain("trip.dust += drops.dust");
  });

  it("走满时长先合并本段会话再 stopExploration('complete')", () => {
    const src = readSource("src/core/offline.ts");
    expect(src).toContain('stopExploration("complete")');
    expect(src).toContain("stopExploration,");
    expect(src, "stopExploration 在合并会话之前调用，lastTrip 会读旧会话").not.toMatch(
      /if \(simSec >= remainSec\) \{\s*stopExploration\(/,
    );
    expect(src).toMatch(
      /adventure\.setSession\(\{\s*\.\.\.current,[\s\S]*?\}\);\s*if \(simSec >= remainSec\)/,
    );
  });
});

describe("D7 导入不删坏档备份与坏片提示", () => {
  it("clearOwnedSaveKeys 支持 keepCorrupt；导入成功/失败都保留 corrupt.* 与 notice.corrupt", () => {
    const src = readSource("src/utils/storage.ts");
    expect(src).toContain("function clearOwnedSaveKeys(keepCorrupt = false)");
    expect(src).toContain("clearOwnedSaveKeys(true)");
    expect(src).toContain('!key.startsWith("corrupt.")');
    expect(src).toContain("${SAVE_PREFIX}notice.corrupt");
    expect(src).toContain("function hasSaveKeyLeftover(keepCorrupt = false)");
    expect(src).toContain("hasSaveKeyLeftover(keepCorrupt)");
  });
});

describe("D1/D2 离线材料倍率与首领掉落账", () => {
  it("离线灵草/玄铁按命中率×均量×模式×区域事件×福缘，与在线常量同源", () => {
    const loot = readSource("src/core/loot.ts");
    expect(loot).toContain("export const HERB_DROP_CHANCE = 0.5");
    expect(loot).toContain("export const ORE_DROP_CHANCE = 0.35");
    expect(loot).toContain("HERB_DROP_CHANCE * rewardMult");
    expect(loot).toContain("ORE_DROP_CHANCE * rewardMult");
    const offline = readSource("src/core/offline.ts");
    expect(offline).toContain("HERB_DROP_CHANCE *");
    expect(offline).toContain("ORE_DROP_CHANCE *");
    expect(offline).toContain("HERB_COUNT_MEAN");
    expect(offline).toContain("ORE_COUNT_MEAN");
    expect(offline).toContain("const herbChance = Math.min(");
    expect(offline).toContain("const oreChance = Math.min(");
    expect(offline).toMatch(/HERB_DROP_CHANCE \*[^\n]*modeDef\.rewardMult/);
    expect(offline).toMatch(/ORE_DROP_CHANCE \*[^\n]*modeDef\.rewardMult/);
  });

  it("首领 afterWin 的装备/回收进归来账", () => {
    const loot = readSource("src/core/loot.ts");
    expect(loot).toContain(
      "equipment?: { name: string; quality: QualityId; recycled: boolean; inscription?: string }[]",
    );
    expect(loot).toContain("recycledEquipment += acquired.recycled");
    const offline = readSource("src/core/offline.ts");
    expect(offline).toContain("for (const g of drops.equipment ?? []) equipmentGained.push(g)");
    expect(offline).toContain("recycled.dust += drops.recycledDust ?? 0");
    expect(offline).toContain("recycled.equipment += drops.recycledEquipment ?? 0");
  });
});

describe("D8 清档回滚失败回执", () => {
  it("removeItem 与恢复 setItem 双失败：clearAllSave=false 且 rollbackFailed=true", async () => {
    const storage = await import("@/utils/storage");
    const disk = new Map<string, string>([
      [storage.storageKey("player"), "old-player"],
      [storage.storageKey("game"), "old-game"],
    ]);
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => disk.get(k) ?? null,
      setItem: () => {
        throw new Error("quota");
      },
      removeItem: (k: string) => {
        if (k.endsWith("player")) disk.delete(k);
        else throw new Error("denied");
      },
      key: (i: number) => [...disk.keys()][i] ?? null,
      get length() {
        return disk.size;
      },
      clear: () => disk.clear(),
    });
    try {
      expect(storage.clearAllSave(), "清档失败却回报成功").toBe(false);
      expect(storage.clearSaveRollbackFailed(), "旧档已丢却仍报「清档没有执行」").toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("SettingsView 区分「没有执行」与「旧档未能恢复」", () => {
    const view = readSource("src/views/SettingsView.vue");
    expect(view).toContain("clearSaveRollbackFailed()");
    expect(view).toContain("清档失败，且旧档未能恢复");
    expect(view).toContain("清档没有执行 —— 浏览器拒绝改动存档");
  });
});

describe("D9 只读页导出/暂停不误报", () => {
  it("导出记账与 pause/resume 都先让开只读页", () => {
    const view = readSource("src/views/SettingsView.vue");
    expect(view).toContain("if (!err && !saveReader.value) settings.lastExportAt = Date.now()");
    expect(view).toContain("if (settingsDisposed || saveReader.value) return;");
    expect(view).toContain("if (!saveReader.value) engine.resume();");
  });
});

describe("第十四轮边界 B2 只读页导入/重置置灰", () => {
  it("导入/清档按钮置灰并提示回主标签页，函数内也守只读", () => {
    const view = readSource("src/views/SettingsView.vue");
    expect(view).toContain(':disabled="saveReader"');
    expect(view).toContain("可导出备份；导入与清档请回到主标签页操作");
    expect(view).toContain("function openReset(): void {\n  if (saveReader.value) return;");
    expect(view).toContain("function triggerImport(): void {\n  if (saveReader.value) return;");
  });
});

describe("第十四轮边界 B3 导入后首帧主题", () => {
  it("导入带夜间设置的档后，boot-theme 同步为 dark", async () => {
    const storage = await import("@/utils/storage");
    const disk = new Map<string, string>([["xuanshu.boot-theme", "light"]]);
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => disk.get(k) ?? null,
      setItem: (k: string, v: string) => void disk.set(k, v),
      removeItem: (k: string) => void disk.delete(k),
      key: (i: number) => [...disk.keys()][i] ?? null,
      get length() {
        return disk.size;
      },
      clear: () => disk.clear(),
    });
    try {
      const payload = JSON.stringify({
        game: "xuanshu",
        version: storage.SAVE_VERSION,
        exportedAt: 0,
        data: { game: { started: false }, settings: { theme: "dark" } },
      });
      expect(importSaveText(payload), "导入失败").toBeNull();
      expect(disk.get("xuanshu.boot-theme"), "导入后首帧仍按旧主题").toBe("dark");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("第十四轮边界 B1/B4/B5", () => {
  it("重置清单披露本机设置会恢复默认", () => {
    const view = readSource("src/views/SettingsView.vue");
    expect(view).toContain('<dt class="text-ink-soft">本机设置</dt>');
    expect(view).toContain("主题、音量、触感等恢复默认");
  });

  it("离线镇压收益注明免 0.9 挂机折扣", () => {
    const offline = readSource("src/core/offline.ts");
    expect(offline).toContain("镇压诸域仍有余韵(镇守收益免 0.9 挂机折扣)");
  });

  it("导出返回语义注释与实现一致", () => {
    const src = readSource("src/core/savePlatform.ts");
    expect(src).toContain("失败返回错误提示,成功返回 null（不完整导出返回 incomplete 警告）");
    expect(src).not.toContain("成功返回提示,失败返回 null");
  });
});

describe("D5 满级修为入口（loot/eventEngine 已收口）", () => {
  it("afterWin 与际遇修为走 routeCultGain；suppress 暂留后续收口", () => {
    for (const file of ["src/core/loot.ts", "src/core/eventEngine.ts"]) {
      const src = readSource(file);
      expect(src, `${file} 仍直接 gainExp`).not.toContain("player.gainExp(");
      expect(src).toContain("routeCultGain(");
    }
  });
});
