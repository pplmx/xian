/**
 * 第十轮审计（开场 / 转世 / 突破）残留：
 * D1 往生三程可退出、D2 转世清旧世离线回执、D3 坏 createProfile 不崩、
 * D4 突破失败不印「→ 同境」、D5 道号留白占位符不再显示新草稿。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { readSource } from "@/test/readSource";
import { useGameStore } from "@/stores/game";
import { usePlayerStore } from "@/stores/player";
import { useUiStore } from "@/stores/ui";
import { prepareReincarnation, confirmReincarnation } from "./reincarnation";
import { rollLinggen } from "./linggenGen";
import { RandomService, mulberry32 } from "@/utils/random";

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
