/**
 * 第九轮生命周期审计残余：D1 暂停所有权、D2 只读页跨零点、D3 席位横幅闩锁、D4 清档回滚。
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { readSource } from "@/test/readSource";
import { useQuestsStore } from "@/stores/quests";
import { saveReader, resetSaveReader } from "@/core/singleWriter";
import { rolloverDailyIfNeeded } from "./progress";
import { clearAllSave, storageKey } from "@/utils/storage";

describe("D1 暂停所有权归 SettingsView 一处", () => {
  it("所有暂停/恢复走 syncEnginePause；卸载兜底 resume；迟到读档不再挂起", () => {
    const src = readSource("src/views/SettingsView.vue");
    expect(src).toContain("function syncEnginePause()");
    expect(src).toContain("importReading.value = true");
    expect(src).toContain("if (settingsDisposed)");
    expect(src).toContain("settingsDisposed = true;");
    const at = src.indexOf("function closeImport()");
    const body = src.slice(at, at + 400);
    expect(body, "关导入框时可能把还开着的重置框放行").not.toContain("engine.resume()");
    expect(body).toContain("syncEnginePause()");
  });
});

describe("D2 只读页日号冻结在打开快照", () => {
  it("useToday 在 saveReader 为真时冻结日号，翻只读后也冻住", () => {
    const src = readSource("src/composables/useToday.ts");
    expect(src).toContain("saveReader.value ? clock.day.value : null");
    expect(src).toContain("frozenDay.value = clock.day.value");
    expect(src).toContain("frozenDay.value ?? clock.day.value");
  });
});

describe("D2 只读页跨零点不写日课账", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    resetSaveReader();
  });

  it("saveReader 为真时 rolloverDailyIfNeeded 不改 quests.daily", () => {
    const quests = useQuestsStore();
    quests.daily = { date: "2000-1-1", base: {}, done: [], doneTiers: {} };
    saveReader.value = true;
    try {
      rolloverDailyIfNeeded();
      expect(quests.daily.date, "只读页跨零点仍改了日课账").toBe("2000-1-1");
    } finally {
      resetSaveReader();
    }
    rolloverDailyIfNeeded();
    expect(quests.daily.date, "写者页应正常换期").not.toBe("2000-1-1");
  });
});

describe("D3 席位空出横幅不闩死", () => {
  it("每拍按当下结论更新 writerFreed，只在翻转时提示", () => {
    const app = readSource("src/App.vue");
    expect(app).toContain("writerFreed.value = free;");
    expect(app).toContain("if (free && !was)");
    const at = app.indexOf("function startWriterWatch()");
    const body = app.slice(at, at + 700);
    expect(body, "探到空出后仍停表").not.toContain("clearInterval(writerWatch)");
  });
});

describe("欢迎页导入 · 读文件失败必须有回执", () => {
  it("WelcomeView 的 FileReader 挂了 onerror 并提示", () => {
    const src = readSource("src/views/WelcomeView.vue");
    expect(src).toContain("reader.onerror = () => {");
    expect(src).toContain("这个文件读不出来,换一个再试");
  });
});

describe("第十轮观察收口 · 欢迎页转场定时器 / 往生文案", () => {
  it("WelcomeView 卸载时清掉 2.5s 转场定时器，重复确认不叠表", () => {
    const src = readSource("src/views/WelcomeView.vue");
    expect(src).toContain("let startTimer");
    expect(src).toContain("clearTimeout(startTimer)");
    expect(src).toContain("onUnmounted");
  });

  it("RebirthDialog 不再绝对地说「功法回一层」", () => {
    const src = readSource("src/components/character/RebirthDialog.vue");
    expect(src).toContain("未带走的功法回一层");
    expect(src).not.toContain("放得下什么：功法回一层");
  });
});

describe("D4 清档半途失败恢复已删分片", () => {
  it("removeItem 对某片抛错时，clearAllSave 返回 false 且已删分片恢复", () => {
    const disk = new Map<string, string>([
      [storageKey("player"), "player-old"],
      [storageKey("game"), "game-old"],
    ]);
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => disk.get(k) ?? null,
      setItem: (k: string, v: string) => void disk.set(k, v),
      removeItem: (k: string) => {
        if (k === storageKey("game")) throw new Error("denied");
        disk.delete(k);
      },
      key: (i: number) => [...disk.keys()][i] ?? null,
      get length() {
        return disk.size;
      },
      clear: () => disk.clear(),
    });
    try {
      expect(clearAllSave(), "某片删不掉却报成功").toBe(false);
      expect(disk.get(storageKey("player")), "已删的 player 分片没有恢复").toBe("player-old");
      expect(disk.get(storageKey("game"))).toBe("game-old");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
