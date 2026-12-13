/**
 * 转世预告 · 只算不改的三条读数，与坏 vow 的修形（F17 / F18 / F19 属性化）
 *
 * ## 为什么把固定样例改写成属性
 *
 * 反例搜猎（`src/core/fuzz/reincarnationPreviewFuzz.spec.ts`）已经用几组手挑输入钉过
 * 这三条缺陷；本文件补的是「换一组境界 / 存量宿慧 / 认知表 / 传承，预告仍然等于
 * 确认后的真值」这一层。输入空间由固定种子生成，失败时装置会给出原始与最小反例。
 *
 * ## 旧实现为什么红
 *
 * - **F17**：旧 `knownMaterials` 是 `carryLorePreview(stageAfter)`，只数阶位上限，
 *   没读 `carriesAllLore`。持真仙道痕（`daoben`）时确认后认得全部灵材，预告仍报
 *   阶位上限 —— 随机输入里只要带 `daoben` 就必红。
 * - **F18**：旧 `insightAfter` 是 `totalInsight() + review.insightGained`，
 *   没算确认时 `carryLore` 补认灵材折的现量宿慧；`stageName` / `toNextStage`
 *   也按这个偏小的数算。凡 `carryLoreInsight(carryStage, allLore) > 0` 的输入都红。
 * - **F19**：旧 `player.sanitize()` 把 `reincarnation.vow` 原样放回（`r?.vow ?? null`）。
 *   缺 `base` 的 vow 会让 `vowProgress()` 抛 `Cannot read properties of undefined`。
 *   本属性随机生成坏形状，要求修形后一律为 null 且消费侧不抛。
 *
 * ## 历史最小样例（只作对照，不当作输入的替代）
 *
 * F17：真仙首世转世，预告 0 味 / 实际 16 味；F18：存量 85 时预告 95 / 实际 107；
 * F19：导入 `vow: { themeId: "lt_lishi" }` 后转世准备崩。上面的生成器覆盖整段
 * 境界与宿慧区间，不依赖这三个点。
 */
import { describe, expect, it, vi } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { gn } from "@/utils/gnum";
import { prepareReincarnation, confirmReincarnation } from "@/core/reincarnation";
import { currentStage, totalInsight, vowProgress } from "@/core/samsaraService";
import { nextStageAfter } from "@/data/samsara";
import { MATERIALS } from "@/data/materials";
import { HERITAGE_DEFS } from "@/data/heritage";
import { LIFE_THEMES } from "@/data/lifeThemes";
import { useGameStore } from "@/stores/game";
import { useUiStore } from "@/stores/ui";
import { usePlayerStore } from "@/stores/player";
import { useLoreStore } from "@/stores/lore";
import { useResourcesStore } from "@/stores/resources";
import {
  assertProperty,
  bool,
  int,
  pick,
  shrinkNumbers,
  type PropertyOptions,
} from "@/test/propertyHarness";

/*
 * 转世要重掷本世之界，每掷一次会跑门禁重试；本文件只核对预告字段与交割真值，
 * 与换到哪一方天地无关 —— 与 `reincarnationPreviewFuzz` 同一处理。
 */
vi.mock("@/core/mortalWorldService", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/core/mortalWorldService")>();
  return { ...mod, rerollMortalWorld: () => null };
});

const HERITAGE_IDS = HERITAGE_DEFS.map((h) => h.id);

interface PreviewCase {
  major: number;
  insight: number;
  heritage: string[];
  known: Record<string, number>;
}

/** 一份能走到 `prepareReincarnation` / `confirmReincarnation` 的真实 store 夹具 */
function initLorePlayer(c: PreviewCase): void {
  setActivePinia(createPinia());
  useGameStore().markStarted();
  useUiStore();
  const player = usePlayerStore();
  player.initCharacter("属性道友", {
    gradeName: "凡灵根",
    growthMult: 1,
    roots: [{ element: "fire", aptitude: 50 }],
  } as never);
  player.major = c.major;
  player.sub = 0;
  player.age = 100;
  player.exp = gn(10_000);
  player.reincarnation.count = 0;
  player.reincarnation.insight = c.insight;
  player.reincarnation.daoFruit = 0;
  player.reincarnation.heritage = c.heritage as never;
  player.reincarnation.lives = [];
  player.reincarnation.bonds = [];
  useResourcesStore().spiritStone = gn(10_000);
  useLoreStore().materialLore = { ...c.known };
}

/** 认知层 ≥1 的灵材数 —— 与 `carryLore` 写认知用的是同一本账 */
function knownMaterials(): number {
  const lore = useLoreStore();
  return MATERIALS.filter((m) => (lore.materialLore[m.id] ?? 0) >= 1).length;
}

function genPreviewCase(rng: () => number): PreviewCase {
  const heritage = HERITAGE_IDS.filter(() => rng() < 0.18);
  // 约三分之一带真仙道痕 —— F17 的 allLore 分支必须被走到，不能空转
  if (int(rng, 0, 2) === 0) heritage.push("daoben");
  const known: Record<string, number> = {};
  for (const m of MATERIALS) {
    if (rng() < 0.07) known[m.id] = int(rng, 1, 3);
  }
  return {
    major: int(rng, 0, 20),
    // 40~1300 覆盖五个轮回阶；只取低段会让 carryLoreInsight 恒为 0
    insight: int(rng, 40, 1300),
    heritage: [...new Set(heritage)],
    known,
  };
}

const PREVIEW_OPTS = {
  runs: 28,
  gen: genPreviewCase,
  shrink: (input: PreviewCase, stillFails: (candidate: PreviewCase) => boolean) =>
    shrinkNumbers(input, ["major", "insight"], stillFails),
} satisfies Pick<PropertyOptions<PreviewCase>, "runs" | "gen" | "shrink">;

describe("转世预告 · 预告读数必须等于交割后的真值", () => {
  it("F17 · 来世认得的灵材数 = 确认后实际的认知层 ≥1 的灵材数（含真仙道痕）", () => {
    let sawAllLore = false;
    expect(() =>
      assertProperty<PreviewCase>({
        ...PREVIEW_OPTS,
        name: "prepareReincarnation knownMaterials 等于交割真值",
        seed: 0x17f17,
        check: (input) => {
          initLorePlayer(input);
          const view = prepareReincarnation();
          confirmReincarnation(null, null);
          const actual = knownMaterials();
          if (view.heritageGained === "daoben" || input.heritage.includes("daoben")) {
            sawAllLore = true;
            if (view.knownMaterials !== MATERIALS.length) {
              return (
                `持真仙道痕时预告只报 ${view.knownMaterials} 味，` +
                `全带口径应为 ${MATERIALS.length} 味 —— 弹窗会把「所有灵材」说成阶位上限`
              );
            }
          }
          if (view.knownMaterials !== actual) {
            return (
              `预告 ${view.knownMaterials} 味，确认后实际认得 ${actual} 味 —— ` +
              `预告与交割读的不是同一份认知`
            );
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawAllLore, "随机输入没有一次带真仙道痕 —— F17 的分支会空转").toBe(true);
  });

  it("F18 · 回照后的宿慧 / 下一阶差额 / 阶名 = 确认后的 totalInsight 与阶段", () => {
    expect(() =>
      assertProperty<PreviewCase>({
        ...PREVIEW_OPTS,
        name: "prepareReincarnation 宿慧读数与 confirm 同源",
        seed: 0x18f18,
        check: (input) => {
          initLorePlayer(input);
          const view = prepareReincarnation();
          confirmReincarnation(null, null);

          /*
           * 三条读数在原实现里各写一遍：`insightAfter` 少算了 carryLoreInsight，
           * `stageName` 由这个偏小的数取阶，`toNextStage` 也按它算差额。
           * 这里逐条对确认后的真值，任一条分叉都点名。
           */
          const actual = totalInsight();
          if (view.insightAfter !== actual) {
            return (
              `预告回照后 ${view.insightAfter} 宿慧，确认后 ${actual} —— ` +
              `差额恰是补认灵材折的现量宿慧，预告漏了它`
            );
          }
          const next = nextStageAfter(actual);
          const expectedToNext = next ? next.insight - actual : null;
          if (view.toNextStage !== expectedToNext) {
            return (
              `预告「下一阶尚差 ${String(view.toNextStage)}」，` +
              `按确认后的 ${actual} 应为 ${String(expectedToNext)}`
            );
          }
          const expectedStage = currentStage().name;
          if (view.stageName !== expectedStage) {
            return `预告阶名「${view.stageName}」，确认后是「${expectedStage}」`;
          }
          return null;
        },
      }),
    ).not.toThrow();
  });
});

interface VowCase {
  raw: unknown;
  expectValid: boolean;
  label: string;
}

/** 合法 vow 的所有字段都是真 store 会写出来的形状 */
function validVow(rng: () => number): Record<string, unknown> {
  return {
    themeId: pick(rng, LIFE_THEMES).id,
    at: int(rng, 0, 2_000_000_000),
    base: { explores: int(rng, 0, 200), kills: int(rng, 0, 500) },
    baseBranches: int(rng, 0, 10),
    baseAvenged: int(rng, 0, 10),
    broken: bool(rng),
  };
}

function genVowCase(rng: () => number): VowCase {
  if (rng() < 0.35) return { raw: validVow(rng), expectValid: true, label: "合法 vow" };

  const raw = validVow(rng);
  const corrupt = int(rng, 0, 10);
  switch (corrupt) {
    case 0:
      delete raw.themeId;
      return { raw, expectValid: false, label: "缺 themeId" };
    case 1:
      raw.themeId = "lt_no_such_theme";
      return { raw, expectValid: false, label: "题 id 认不出" };
    case 2:
      delete raw.base;
      return { raw, expectValid: false, label: "缺 base" };
    case 3:
      raw.base = pick(rng, ["x", [], 42, null, true]);
      return { raw, expectValid: false, label: "base 不是对象" };
    case 4:
      raw.baseBranches = pick(rng, [-1, Number.NaN, Number.POSITIVE_INFINITY, "3", {}]);
      return { raw, expectValid: false, label: "baseBranches 坏值" };
    case 5:
      raw.baseAvenged = pick(rng, [-5, Number.NaN, Number.NEGATIVE_INFINITY, "x"]);
      return { raw, expectValid: false, label: "baseAvenged 坏值" };
    case 6:
      raw.broken = pick(rng, ["yes", 1, null, {}]);
      return { raw, expectValid: false, label: "broken 非布尔" };
    case 7:
      return {
        raw: pick(rng, [null, undefined, "vow", 42, true, [], [{ themeId: "lt_lishi" }]]),
        expectValid: false,
        label: "整块非对象",
      };
    case 8:
      raw.themeId = pick(rng, [42, null, {}, []]);
      return { raw, expectValid: false, label: "themeId 非字符串" };
    case 9:
      return {
        raw: { themeId: "lt_lishi", base: { explores: 0 }, at: "x" },
        expectValid: true,
        label: "缺可选字段",
      };
    default:
      return { raw: { themeId: "lt_lishi" }, expectValid: false, label: "只给题 id" };
  }
}

describe("坏 vow · 修形后消费侧永远不抛", () => {
  it("F19 · 任意 JSON 形状的 vow：坏则 null、好则保留，vowProgress 不抛", () => {
    let sawValid = false;
    let sawBad = false;
    expect(() =>
      assertProperty<VowCase>({
        name: "player.sanitize 修形 reincarnation.vow",
        seed: 0x19f19,
        runs: 48,
        gen: genVowCase,
        shrink: (input, stillFails) => {
          if (input.expectValid) return [];
          const minimal = [{ raw: null, expectValid: false, label: "null" }];
          return minimal.filter((candidate) => stillFails(candidate));
        },
        check: ({ raw, expectValid, label }) => {
          setActivePinia(createPinia());
          const player = usePlayerStore();
          player.reincarnation.vow = raw as never;
          player.sanitize();

          const kept = player.reincarnation.vow;
          if (expectValid) {
            sawValid = true;
            if (!kept) return `${label}：形状完整的 vow 被修形误删`;
          } else {
            sawBad = true;
            if (kept !== null) return `${label}：坏 vow 没有被作废（${JSON.stringify(kept)}）`;
          }

          let progress: unknown;
          try {
            progress = vowProgress();
          } catch (e) {
            return `${label}：vowProgress 抛错 —— ${(e as Error).message}`;
          }
          if (!expectValid && progress !== null) {
            return `${label}：坏 vow 已被作废，vowProgress 却仍报出进度（${JSON.stringify(progress)}）`;
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawValid, "随机输入没有一次合法 vow —— 修形是否误删没有被验证").toBe(true);
    expect(sawBad, "随机输入没有一次坏 vow —— F19 的分支没有走到").toBe(true);
  });
});
