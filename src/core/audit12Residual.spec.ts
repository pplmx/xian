/**
 * 第十二轮审计（设置/主题/音频/键盘/导航）残留 D1~D7 的源判据与纯函数回归。
 */
import { describe, expect, it, vi } from "vite-plus/test";
import { readSource } from "@/test/readSource";
import { reducedMotionActive } from "@/ui/motionPrefs";
import { safeAudioVolume } from "@/core/audio";

describe("D1/D2 减少动效覆盖浮层与 JS 演出", () => {
  it("App 把 reduce-motion 挂到 html 上，覆盖 Teleport 浮层", () => {
    const app = readSource("src/App.vue");
    expect(app).toContain('classList.toggle("reduce-motion"');
    expect(app).toContain("settings.reduceMotion");
  });

  it("reducedMotionActive：设置开或系统 reduce 任一为真", () => {
    expect(reducedMotionActive(true)).toBe(true);
    expect(reducedMotionActive(false)).toBe(false);
  });

  it("灵根鉴定、开场传送门、世界卷轴都读减少动效", () => {
    const reveal = readSource("src/components/common/SpiritRootReveal.vue");
    expect(reveal).toContain("reducedMotionActive(settings.reduceMotion)");
    const welcome = readSource("src/views/WelcomeView.vue");
    expect(welcome).toContain("reducedMotionActive(settings.reduceMotion)");
    const veil = readSource("src/components/common/WorldTransitionVeil.vue");
    expect(veil).toContain("reducedMotionActive(useSettingsStore().reduceMotion)");
    expect(veil.indexOf('playSfx("worldRise")'), "减少动效把世界越界那一声也静音了").toBeLessThan(
      veil.indexOf("reducedMotionActive("),
    );
  });
});

describe("D3 键盘激活按钮也解锁音频", () => {
  it("App 在 Enter/Space 的按钮激活上调用 unlockAudio/playSfx", () => {
    const app = readSource("src/App.vue");
    expect(app).toContain("function onAudioKeydown");
    expect(app).toContain('e.key !== "Enter" && e.key !== " "');
    expect(app).toContain('window.addEventListener("keydown", onAudioKeydown)');
    expect(app).toContain('window.removeEventListener("keydown", onAudioKeydown)');
  });
});

describe("D4 音频失败有回执并入诊断", () => {
  it("init/start 失败都调用 reportAudioFailure（notify + recordRuntimeDiagnostic）", () => {
    const audio = readSource("src/core/audio.ts");
    expect(audio).toContain('reportAudioFailure("audio.init", err)');
    expect(audio).toContain('reportAudioFailure("audio.start", err)');
    expect(audio).toContain("recordRuntimeDiagnostic({ info, message: summarizeError(err) })");
    expect(audio).toContain('notify("音频未能加载，本次没有声音；下次交互会再试", "warn")');
    expect(audio).toMatch(/T\.start\(\)\s*\.then\(\(\) => \{\s*audioFailureNotified = false;/);
  });
});

describe("D5/D6/D7 设置与导航文案/指针", () => {
  it("触感主读数在减少动效时不再说「轻震」", () => {
    const settings = readSource("src/views/SettingsView.vue");
    expect(settings).toContain("开 · 减少动效中，触感暂关");
    expect(settings).not.toContain('{{ settings.hapticsOn ? "开 · 稀有报喜轻震" : "关" }}');
  });

  it("返回按钮 aria-label 不出现「返回返回」", () => {
    const header = readSource("src/components/common/FolioPageHeader.vue");
    expect(header).toContain("backLabel === '返回' ? '返回'");
  });

  it("桌面书脊只在精细指针上显示快捷键", () => {
    const spine = readSource("src/components/common/DesktopSpine.vue");
    expect(spine).toContain('useMediaQuery("(pointer: fine)")');
    expect(spine).toContain('v-if="finePointer"');
    expect(spine).toContain("finePointer ? `打开玄枢图寻册(${shortcutHint})`");
  });
});

describe("第十二轮边界收口：B1 设备偏好键 / B7 音量 NaN", () => {
  it("safeAudioVolume：NaN/Infinity/非数字落 0，超界夹到 [0,1]", () => {
    expect(safeAudioVolume(Number.NaN)).toBe(0);
    expect(safeAudioVolume(Number.POSITIVE_INFINITY)).toBe(0);
    expect(safeAudioVolume("0.5")).toBe(0);
    expect(safeAudioVolume(-1)).toBe(0);
    expect(safeAudioVolume(2)).toBe(1);
    expect(safeAudioVolume(0.4)).toBe(0.4);
  });

  it("boot-theme 与 swSeenVersion 不属存档键域", async () => {
    const storage = await import("@/utils/storage");
    const disk = new Map<string, string>([
      ["xuanshu.boot-theme", "dark"],
      ["xuanshu.swSeenVersion", "v2"],
      [storage.storageKey("player"), "player-old"],
      ["blog.draft", "keep"],
    ]);
    const removeItem = (k: string) => void disk.delete(k);
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => disk.get(k) ?? null,
      setItem: (k: string, v: string) => void disk.set(k, v),
      removeItem,
      key: (i: number) => [...disk.keys()][i] ?? null,
      get length() {
        return disk.size;
      },
      clear: () => disk.clear(),
    });
    try {
      expect(storage.clearAllSave()).toBe(true);
      expect(disk.get("xuanshu.boot-theme"), "清档把首帧主题锁也清了").toBe("dark");
      expect(disk.get("xuanshu.swSeenVersion"), "清档把更新提示记账也清了").toBe("v2");
      expect(disk.has(storage.storageKey("player"))).toBe(false);
      expect(disk.get("blog.draft")).toBe("keep");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("第十二轮边界收口：B3 设置写入口径 / B5 玄枢图当前项", () => {
  it("设置页不再说「即时写入」，改说自动保存", () => {
    const settings = readSource("src/views/SettingsView.vue");
    expect(settings).not.toContain("改动即时写入本机设置");
    expect(settings).toContain("改动会自动保存到本机设置");
  });

  it("玄枢图搜索结果的 aria-current 与 data 标记同源", () => {
    const atlas = readSource("src/components/common/NavigationAtlas.vue");
    expect(atlas).toContain(":aria-current=\"isCurrentResult(result) ? 'page' : undefined\"");
  });
});
