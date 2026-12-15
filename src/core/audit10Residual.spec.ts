/**
 * 第十轮审计（开场 / 转世 / 突破）残留：
 * D1 往生三程可退出、D2 转世清旧世离线回执、D3 坏 createProfile 不崩、
 * D4 突破失败不印「→ 同境」、D5 道号留白占位符不再显示新草稿。
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { readSource } from "@/test/readSource";
import { useGameStore } from "@/stores/game";
import { usePlayerStore } from "@/stores/player";
import { useUiStore } from "@/stores/ui";
import { prepareReincarnation, confirmReincarnation } from "./reincarnation";
import { rollLinggen } from "./linggenGen";
import { RandomService, mulberry32 } from "@/utils/random";
import { clipName, nameLength, NAME_MAX } from "@/utils/nameLimit";

describe("D1 往生三程有退回本世的入口", () => {
  it("回照与择生两程都有 cancelRebirth 按钮，只收预览不落账", () => {
    const src = readSource("src/components/character/ReincarnationDialog.vue");
    const cancels = src.match(/data-reincarnation-cancel/g) ?? [];
    expect(cancels.length, "两程未各放一枚退回按钮").toBeGreaterThanOrEqual(2);
    expect(src).toContain("function cancelRebirth()");
    expect(src).toContain("ui.reincarnation = null;");
  });
});

describe("D2 转世收起旧世的离线回执", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("confirmReincarnation 后 ui.offlineSummary 为 null", () => {
    const rng = new RandomService(mulberry32(1010));
    const player = usePlayerStore();
    const ui = useUiStore();
    player.initCharacter("旧名", rollLinggen(rng));
    const view = prepareReincarnation();
    ui.offlineSummary = { exp: 123, ageYears: 1 } as never;
    confirmReincarnation(null, null, view.nameDraft);
    expect(ui.offlineSummary, "新世仍挂着旧世的离线回执").toBeNull();
  });

  it("源码在 confirmReincarnation 内调用 showOfflineSummary(null)", () => {
    const src = readSource("src/core/reincarnation.ts");
    expect(src).toContain("showOfflineSummary(null)");
  });
});

describe("D3 坏 createProfile 由 sanitize 丢弃", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("对象但缺 roots/growthMult 的建号草稿被清空，CreateView 会重掷", () => {
    const game = useGameStore();
    game.createProfile = { gradeName: "玄灵根" } as never;
    game.sanitize();
    expect(game.createProfile, "坏草稿仍留在 createProfile").toBeNull();
  });

  it("合法草稿原样保留", () => {
    const game = useGameStore();
    const rng = new RandomService(mulberry32(2026));
    const good = rollLinggen(rng);
    game.createProfile = good;
    game.sanitize();
    expect(game.createProfile).toEqual(good);
  });
});

describe("B11 缺 exportedAt 的档：确认框与导入判同一结论", () => {
  it("缺 exportedAt 时 inspect 仍给底细（exportedAt=null），导入校验也放行", async () => {
    const { inspectImportText, importRejectReason } = await import("./save");
    const text = JSON.stringify({
      game: "xuanshu",
      version: 1,
      data: { player: { name: "无时间", major: 1, sub: 0 }, game: { started: true } },
    });
    expect(importRejectReason(text), "导入校验拒绝了缺 exportedAt 的档").toBeNull();
    const info = inspectImportText(text);
    expect(info, "确认框把缺 exportedAt 的档挡在门外").not.toBeNull();
    expect(info!.exportedAt).toBeNull();
    const settings = readSource("src/views/SettingsView.vue");
    expect(settings).toContain('v-if="importInspect.exportedAt !== null"');
  });
});

describe("B12 坏片提示跨重启保留，直到玩家确认", () => {
  it("remember → recall 往返；forget 后清空；值不是数组时回空", async () => {
    const { rememberCorruptedNotice, recallCorruptedNotice, forgetCorruptedNotice } =
      await import("@/utils/storage");
    const disk = new Map<string, string>();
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
      rememberCorruptedNotice(["player", "quests", "player"]);
      expect(recallCorruptedNotice()).toEqual(["player", "quests"]);
      forgetCorruptedNotice();
      expect(recallCorruptedNotice()).toEqual([]);
      disk.set("xuanshu.notice.corrupt", JSON.stringify({ bad: true }));
      expect(recallCorruptedNotice()).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("main 合并上次提示，设置页确认时清掉持久记录", async () => {
    const main = readSource("src/main.ts");
    expect(main).toContain("recallCorruptedNotice()");
    expect(main).toContain("rememberCorruptedNotice(corruptNotice)");
    const settings = readSource("src/views/SettingsView.vue");
    expect(settings).toContain("forgetCorruptedNotice()");
    expect(settings).toContain("acknowledgeCorrupted()");
  });
});

describe("B11 残余：player 非对象原始值必须置 critical", () => {
  it("player=5 时校验拒绝，inspect 标 missingCritical=true", async () => {
    const { inspectImportText, importRejectReason } = await import("./save");
    const text = JSON.stringify({
      game: "xuanshu",
      version: 1,
      exportedAt: 1,
      data: { player: 5, game: { started: true } },
    });
    expect(importRejectReason(text), "校验应拒绝 player 原始值").not.toBeNull();
    const info = inspectImportText(text);
    expect(info, "inspect 应仍摊开底细").not.toBeNull();
    expect(info!.missingCritical, "确认框没有标 critical，按钮仍可点").toBe(true);
    expect(info!.skipped).toContain("player");
  });

  it("skipped 自报 game 但 data.game 有效：不因元数据禁用确认框", async () => {
    const { inspectImportText, importRejectReason } = await import("./save");
    const text = JSON.stringify({
      game: "xuanshu",
      version: 1,
      exportedAt: 1,
      skipped: ["game"],
      data: { player: { name: "正常人", major: 1, sub: 0 }, game: { started: true } },
    });
    expect(importRejectReason(text), "校验应放行").toBeNull();
    const info = inspectImportText(text);
    expect(info).not.toBeNull();
    expect(info!.missingCritical, "实际 game 有效却被 skipped 元数据判死").toBe(false);
  });
});

describe("B10 残余：构筑名/挑战名同样按码点", () => {
  it("core/store 用 clipName，Build/Trial 不再用 UTF-16 maxlength", () => {
    const service = readSource("src/core/loadoutService.ts");
    expect(service).toContain("clipName(name.trim(), NAME_MAX)");
    expect(service, "构筑名还按 UTF-16 slice").not.toContain("slice(0, NAME_MAX)");
    const store = readSource("src/stores/loadouts.ts");
    expect(store).toContain("clipName(l.name.trim(), NAME_MAX)");
    const build = readSource("src/views/BuildView.vue");
    expect(build).not.toContain(':maxlength="NAME_MAX"');
    expect(build).toContain("saveName = clipName(saveName)");
    const trial = readSource("src/components/celestial/TrialPanel.vue");
    expect(trial).not.toContain(':maxlength="NAME_MAX"');
    expect(trial).toContain("draft.name = clipName(draft.name)");
  });
});

describe("D4/D5 突破结果与道号占位符", () => {
  it("突破失败只印当前境，不再印「同境 → 同境」；成功仍印前后境", () => {
    const src = readSource("src/components/cultivation/BreakthroughResultDialog.vue");
    expect(src).toContain('<template v-if="view.success">');
    expect(src).toContain("{{ view.fromLabel }}");
    const at = src.indexOf('<template v-if="view.success">');
    const body = src.slice(at, at + 350);
    expect(body).toContain("→");
    expect(body).toContain("view.toLabel");
  });

  it("道号输入框占位符说清留白沿用旧号，不再显示新草稿", () => {
    const src = readSource("src/components/character/ReincarnationDialog.vue");
    expect(src).toContain("留白沿用「${player.name || '旧号'}」");
    expect(src, "占位符又变回新草稿").not.toContain(':placeholder="view.nameDraft"');
  });
});

describe("B10 道号按码点计数与裁剪", () => {
  it("emoji 按一个字算：10 个裁成 8 个完整码点，不切代理对", () => {
    const raw = "😀".repeat(10);
    const clipped = clipName(raw);
    expect(nameLength(clipped), "裁剪后不是 8 个字").toBe(NAME_MAX);
    expect(
      [...clipped].every((c) => c === "😀"),
      "代理对被切成了半个字符",
    ).toBe(true);
    expect(nameLength(raw), "计数口径应等于码点数").toBe(10);
  });

  it("player.setName 用同一码点裁剪", () => {
    setActivePinia(createPinia());
    const player = usePlayerStore();
    player.initCharacter("旧名", rollLinggen(new RandomService(mulberry32(7))));
    player.setName("😀".repeat(10));
    expect(nameLength(player.name)).toBe(NAME_MAX);
    expect(player.name).toBe("😀".repeat(NAME_MAX));
  });

  it("建号页与转世页不再用 UTF-16 maxlength，且计数读 PLAYER_NAME_MAX", () => {
    const create = readSource("src/views/CreateView.vue");
    expect(create).not.toContain(':maxlength="PLAYER_NAME_MAX"');
    expect(create).toContain("clipName(name)");
    expect(create).toContain("nameLength(name.value.trim())");
    expect(create).toContain("${length} / ${PLAYER_NAME_MAX} 字");
    const reinc = readSource("src/components/character/ReincarnationDialog.vue");
    expect(reinc).not.toContain(':maxlength="NAME_MAX"');
    expect(reinc).toContain("nameDraft = clipName(nameDraft)");
    expect(reinc).toContain("最多 ${NAME_MAX} 字");
  });
});
