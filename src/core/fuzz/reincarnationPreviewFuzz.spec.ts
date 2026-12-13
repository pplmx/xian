/**
 * 转世 / 道果 · 预告与交割：三条只算不改的数，确认之后对得上吗（F17–F19 回归）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * `reincarnationConfirm.spec` 已经把最重的那次副作用钉住了：归零、带走、连点不重发、
 * 从哪一境转世都不抛错，以及「道果 / 宿慧 / 阶名 / 名号」30 组随机状态下
 * 预告与结算逐条相同。`reincarnationViewFields` 又守了 view 上不许有死字段。
 *
 * 但它此前把 `player.reincarnation.insight`（纯存量）当作「宿慧总量」，而玩家在弹窗上
 * 读到的「回照后共有 X 宿慧」「下一阶尚差 N 宿慧」是 `totalInsight()` —— 存量 + 由认知
 * 实时折算的现量。`confirmReincarnation` 还有一步 `carryLore(...)`：按补认前的阶位把
 * 「睁眼即认得」的灵材补到认知层 1，每补一味道具就多 3 点现量宿慧。修复前预告这两处
 * 都没把它算进去（F18）；修后 `insightAfter` 是确认后的真实 `totalInsight()`，
 * 而「按哪一阶补认」由预告与交割共用同一个 `stageForCarry` 式子。
 *
 * 同一段预告里还有第三个字段 `knownMaterials`：它此前按阶位上限数「来世认得几味」，
 * 没读 `carriesAllLore`（真仙道痕）—— 拥有它时实际是全部灵材，预告仍是阶位上限（F17）。
 *
 * 第三处是坏档：`player.sanitize()` 修了 reincarnation 的次数 / 道果 / 天赋 / 传承 /
 * 宿慧 / 履历 / 传承用量，却把 `vow` 原样放回。`vow` 是落盘字段，而
 * `vowProgress()` 会读 `vow.base[metric.key]`；缺 `base` 时直接抛
 * `Cannot read properties of undefined`，转世准备（`prepareReincarnation` → `reviewLastLife`）
 * 与历世页的 computed 一起崩（F19）。修后 sanitize 只保留形状完整的 vow，坏则 null；
 * `countersDelta` 另加 `base ?? {}` 防御。
 *
 * ## 输入空间
 *
 * `(major, 存量宿慧/reincarnation.insight, lore 认知表, heritage 含不含 daoben,
 *   vow 的 JSON 形状)`。前两组用真 store 与真 `prepareReincarnation` /
 * `confirmReincarnation`；坏档走「导入信封 → 启动修形」的既有路径（F2/F8/F12 同口径）。
 *
 * ## 结论
 *
 * F17 / F18 / F19 已修。修复前的红用例分别是：预告 0 味 / 实际 16 味；
 * 预告 95 / 实际 107、尚差 165 / 153、阶名「熟知凡间」/「熟知修仙界」；
 * `vowProgress()` 抛 `reading 'explores'`。
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { bootStores, installStorage } from "@/test/specKit";
import { importSaveText } from "@/core/save";
import { sanitizeOfflineInputs } from "@/core/offline";
import { clearAllSave, dropPendingWrites } from "@/utils/storage";
import { useGameStore } from "@/stores/game";
import { useUiStore } from "@/stores/ui";
import { usePlayerStore } from "@/stores/player";
import { useLoreStore } from "@/stores/lore";
import { useResourcesStore } from "@/stores/resources";
import { gn } from "@/utils/gnum";
import { prepareReincarnation, confirmReincarnation } from "@/core/reincarnation";
import { beginLife, currentStage, totalInsight, vowProgress } from "@/core/samsaraService";
import { MATERIALS } from "@/data/materials";
import { nextStageAfter } from "@/data/samsara";

/*
 * 转世要重掷本世之界，每掷一次要跑门禁重试（最多 200 轮）；本文件核对的是
 * 预告字段与交割后的真值，与换到哪一方天地无关。与 reincarnationConfirm.spec 同一处理。
 */
vi.mock("@/core/mortalWorldService", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/core/mortalWorldService")>();
  return { ...mod, rerollMortalWorld: () => null };
});

function initPlayer(major: number, insight: number): ReturnType<typeof usePlayerStore> {
  const game = useGameStore();
  game.markStarted();
  const player = usePlayerStore();
  player.initCharacter("测试道友", {
    gradeName: "凡灵根",
    growthMult: 1,
    roots: [{ element: "fire", aptitude: 50 }],
  } as never);
  player.major = major;
  player.sub = 0;
  player.age = 100;
  player.exp = gn(10_000);
  player.reincarnation.count = 0;
  player.reincarnation.insight = insight;
  player.reincarnation.daoFruit = 0;
  player.reincarnation.heritage = [];
  useResourcesStore().spiritStone = gn(10_000);
  return player;
}

function knownMaterials(): number {
  const lore = useLoreStore();
  return MATERIALS.filter((m) => (lore.materialLore[m.id] ?? 0) >= 1).length;
}

function envelope(player: Record<string, unknown>): string {
  return JSON.stringify({
    game: "xuanshu",
    version: 2,
    exportedAt: Date.now(),
    data: { game: { started: true }, player },
  });
}

describe("转世 / 道果 · 预告与交割", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    // 轮回视图经 uiPort 递给 ui store：不建它，sink 没接上，prepare 等于白准备
    useUiStore();
  });

  it("守卫：合法 vow 过修形后仍在，且能被读取", () => {
    const player = initPlayer(3, 0);
    player.reincarnation.vow = null;
    expect(vowProgress()).toBeNull();
    beginLife("lt_lishi");
    const progress = vowProgress();
    expect(progress, "合法 vow 应当有进度").not.toBeNull();
    expect(progress!.need, "lt_lishi 的目标应为 60 场历练").toBe(60);
    expect(progress!.cur).toBe(0);

    player.sanitize();
    expect(usePlayerStore().reincarnation.vow?.themeId, "合法 vow 被修形误删").toBe("lt_lishi");
    expect(vowProgress()?.need).toBe(60);
  });

  /**
   * F19：坏档的 `vow` 现在由 sanitize 修形；缺 base / 题 id 认不出 / 快照坏 /
   * broken 非布尔 —— 整块作废，`vowProgress` 不再抛错。
   */
  it("F19 · 任意形状的持久化 vow 都不该让 vowProgress 抛错", () => {
    const player = initPlayer(3, 0);
    const badVows: unknown[] = [
      { themeId: "lt_lishi" }, // 缺 base —— 修复前正是这里崩
      { themeId: "lt_no_such_theme", base: {} },
      { themeId: "lt_lishi", base: "x" },
      { themeId: "lt_lishi", base: {}, baseBranches: -1 },
      { themeId: "lt_lishi", base: {}, baseAvenged: Number.NaN },
      { themeId: "lt_lishi", base: {}, broken: "yes" },
      { themeId: 42, base: {} },
      null,
      "vow",
      [],
    ];
    for (const vow of badVows) {
      player.reincarnation.vow = vow as never;
      player.sanitize();
      expect(player.reincarnation.vow, `坏 vow 没被作废：${JSON.stringify(vow)}`).toBeNull();
      expect(
        () => vowProgress(),
        `坏 vow 让 vowProgress 抛错：${JSON.stringify(vow)}`,
      ).not.toThrow();
      expect(vowProgress()).toBeNull();
    }
  });

  it("F19 导入链：缺 base 的 vow 在启动修形后变成 null，转世准备不再抛错", () => {
    installStorage();
    dropPendingWrites();
    clearAllSave();
    setActivePinia(createPinia());
    const err = importSaveText(
      envelope({
        major: 3,
        reincarnation: { vow: { themeId: "lt_lishi" } },
      }),
    );
    expect(err, "这份坏档应通过导入门槛（player 仍是对象）").toBeNull();
    bootStores();
    useUiStore();
    usePlayerStore().sanitize();
    sanitizeOfflineInputs();
    expect(usePlayerStore().reincarnation.vow, "修形后坏 vow 应被清掉").toBeNull();
    expect(() => vowProgress()).not.toThrow();
    expect(vowProgress()).toBeNull();
    expect(() => prepareReincarnation(), "转世准备不应再被坏 vow 打崩").not.toThrow();
  });

  /**
   * F17：真仙首世转世会锻出 `daoben`（真仙道痕，认知按最高档全带），
   * `confirmReincarnation` 在 `carryLore(stage, carriesAllLore(heritage))` 里真的把
   * 全部灵材补到认知层 1；预告现在也按同一份 heritageAfter / all 口径数
   * `knownMaterials`，不再出现「来世认得 0 味」与「道痕：所有灵材」并存。
   */
  it("F17 · 转世预告的「认得 N 味灵材」按真仙道痕的全带口径算", () => {
    initPlayer(9, 0);
    const view = prepareReincarnation();
    expect(view.heritageGained, "major=9 首世转世应锻出 daoben").toBe("daoben");
    expect(view.knownMaterials, "真仙道痕全带：来世认得全部灵材").toBe(MATERIALS.length);
    confirmReincarnation(null, null);
    const actual = knownMaterials();
    expect(actual, "确认后应认得全部灵材").toBe(MATERIALS.length);
    expect(
      view.knownMaterials,
      `预告 ${view.knownMaterials} 味、实际 ${actual} 味 —— 应与同一弹窗的道痕说明一致`,
    ).toBe(actual);
  });

  it("F17 守卫：已持真仙道痕时，预告同样按全带口径算", () => {
    const player = initPlayer(4, 0);
    player.reincarnation.heritage = ["daoben"];
    const view = prepareReincarnation();
    expect(view.knownMaterials, "已持 daoben 时来世应认得全部灵材").toBe(MATERIALS.length);
    confirmReincarnation(null, null);
    expect(knownMaterials()).toBe(MATERIALS.length);
  });

  /**
   * F18：预告的 `insightAfter` / `toNextStage` / 阶名按确认后的真实 `totalInsight()`
   * 算（含 `carryLore` 补认灵材折的现量），且「按哪一阶补认」与 confirm 共用
   * 同一个「补认前」式子，不会被补认后的总额再抬高一次。
   */
  it("F18 · 「回照后共有 X 宿慧」应与确认后的 totalInsight() 一致", () => {
    initPlayer(4, 85);
    const view = prepareReincarnation();
    confirmReincarnation(null, null);
    expect(
      view.insightAfter,
      "预告只算存量；确认时 carryLore 补认的灵材会折现量宿慧，总额应已计入",
    ).toBe(totalInsight());
  });

  it("F18 · 「下一阶尚差 N 宿慧」按真实宿慧（含补认）算", () => {
    initPlayer(4, 85);
    const view = prepareReincarnation();
    confirmReincarnation(null, null);
    const next = nextStageAfter(totalInsight());
    expect(next, "夹具应当还离下一阶有距离").not.toBeNull();
    expect(view.toNextStage, "预告应把补认的现量宿慧计入，不能把下一阶距离报大").toBe(
      next!.insight - totalInsight(),
    );
  });

  it("F18 · 回照后的阶名/阶迁按真实宿慧（补认可跨阶）", () => {
    initPlayer(4, 245); // 245 + lifeInsight(4)=10 → 255（阶 1）；补认 4 味 +12 → 267（阶 2）
    const view = prepareReincarnation();
    confirmReincarnation(null, null);
    expect(view.stageName, "预告应报出补认后的真实阶名").toBe(currentStage().name);
    expect(view.stageAdvanced, "补认跨阶也算阶迁").toBe(true);
  });

  it("F18 回归：预告与确认后的总额差为 0，且补认确实发生", () => {
    const fixtures: [number, number][] = [
      [4, 85],
      [4, 245],
      [9, 0],
    ];
    for (const [major, insight] of fixtures) {
      setActivePinia(createPinia());
      useUiStore();
      initPlayer(major, insight);
      const knownBefore = knownMaterials();
      const view = prepareReincarnation();
      confirmReincarnation(null, null);
      const newly = knownMaterials() - knownBefore;
      expect(newly, `major=${major} insight=${insight}: 夹具应补认至少一味灵材`).toBeGreaterThan(0);
      expect(
        totalInsight() - view.insightAfter,
        `major=${major} insight=${insight}: 预告与真实总额仍有差额`,
      ).toBe(0);
      expect(
        view.knownMaterials,
        `major=${major} insight=${insight}: 预告的灵材数应等于确认后实际数`,
      ).toBe(knownMaterials());
    }
  });

  it("守卫：没有新灵材可补认时，预告与确认后的总额一致", () => {
    initPlayer(0, 0); // 阶 0：knownMaterialRank=0，carryLore 不补认任何灵材
    const view = prepareReincarnation();
    confirmReincarnation(null, null);
    expect(knownMaterials(), "阶 0 不该补认灵材").toBe(0);
    expect(view.insightAfter, "没有补认时预告应等于真实总额").toBe(totalInsight());
  });
});
