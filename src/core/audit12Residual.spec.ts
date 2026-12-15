/**
 * 第十二轮审计（设置/主题/音频/键盘/导航）残留 D1~D7 的源判据与纯函数回归。
 */
import { describe, expect, it } from "vite-plus/test";
import { readSource } from "@/test/readSource";
import { reducedMotionActive } from "@/ui/motionPrefs";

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
