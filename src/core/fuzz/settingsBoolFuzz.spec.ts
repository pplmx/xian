/**
 * 设置 / 音频 / 导航 · 坏值与「同屏两说」的对抗搜猎（F41）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * `settingsSanitize.spec` 守了音量 / 主题 / 战报倍速 / smartKeep / 一次性迁移，
 * 但它的「布尔项」那一条**只喂了两个字段**（`installNoticeDismissed` / `dndEvents`）。
 * 而 settings store 里共有 **七个**布尔开关。本文件把七个都灌一遍坏形状，问的是：
 *
 * ```text
 *   坏档里写着 "false"（字符串）时，游戏该把它当「关」还是当「开」？
 * ```
 *
 * 实测（F41，修复前）：`musicOn / sfxOn / hapticsOn / reduceMotion / privacyAccepted`
 * 五项**原样透传**。于是设置页同一屏出现两种说法：
 *
 * ```text
 *   settingsDesk.active = Number("off") + Number("off") = NaN
 *     → 章首「俱静」（SettingsView.vue:59 的三元只看 active===2/1）
 *   soundDesk.label 用 truthy 判断 → 「乐 50 · 音 70」 / 行内「开 · 50」
 * ```
 *
 * 另外 `router/guard.ts` 的 `privacyAccepted` 只做 truthy 判定 —— 字符串
 * `"no"` 也算已同意，欢迎页的隐私勾选被整页绕过。可达路径与既有坏档组同一套：
 * import / localStorage 只校验 JSON（`utils/storage.ts` 的 serializer 就是 JSON.parse），
 * 启动时 `sanitizeOfflineInputs` 是唯一修形口。
 *
 * ## 输入空间
 *
 * - 设置项 × 坏形状（字符串 / 数字 / null / 数组 / NaN / ±Infinity / 越界），
 *   以及「修形是幂等的」这条固定点性质；
 * - `soundDesk` 的 4 种开关组合 × 音量坏值（NaN/±Inf/越界）—— 同屏读数不许互相打脸；
 * - 导航：路由名集合 ↔ 玄枢册目、七个分册页传给 `useRouteTab` 的章节常量 ↔ 册目、
 *   寻册结果 `to` 的可解析性（`?tab=` 必须是该册真实分册）、空查询 / 全角 / 多词；
 * - 音频：`noteBeats` 对任意字符串都必须给正有限拍数（非法串兜底 1）。
 *
 * ## 结论
 *
 * F41 是真缺陷（已修：五项布尔在 sanitize 里收成 `=== true`，与既有两项同纪律）。
 * 导航与音频这一侧没有新反例，交付的是「两处必须说同一句话」的守卫
 * （路由 ↔ 册目、分册页常量 ↔ 册目、寻册链接 ↔ 分册 id）。
 */
import { describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { useSettingsStore } from "@/stores/settings";
import { soundDesk } from "@/ui/settingsDesk";
import { noteBeats } from "@/core/audio";
import {
  NAVIGATION_ENTRIES,
  NAVIGATION_SECTIONS,
  navigationPositionOf,
  INVENTORY_CHAPTERS,
  COLLECTION_CHAPTERS,
  CODEX_CHAPTERS,
  CELESTIAL_CHAPTERS,
  TITLES_CHAPTERS,
  LEGACY_CHAPTERS,
  MARKET_CHAPTERS,
} from "@/ui/navigation";
import {
  atlasJumpIndex,
  atlasSearchResults,
  isAtlasShortcut,
  atlasSearchStatusOf,
} from "@/ui/atlas";
import { readSource } from "@/test/readSource";

const store = () => useSettingsStore();

/** 坏形状池：一个值只进一个字段，逐项核 */
const BAD_VALUES: readonly unknown[] = [
  "false",
  "true",
  "off",
  0,
  1,
  -1,
  null,
  undefined,
  [],
  {},
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
];

describe("F41 · 七个布尔开关都要收成真布尔（坏档不许一值两读）", () => {
  const BOOLEANS = [
    "musicOn",
    "sfxOn",
    "hapticsOn",
    "reduceMotion",
    "privacyAccepted",
    "installNoticeDismissed",
    "dndEvents",
  ] as const;

  it("字符串 / 数字 / null / 数组一律归 false（与既有两项同一条纪律）", () => {
    for (const key of BOOLEANS) {
      for (const bad of BAD_VALUES) {
        setActivePinia(createPinia());
        const s = store();
        (s as unknown as Record<string, unknown>)[key] = bad;
        s.sanitize();
        expect(
          typeof (s as unknown as Record<string, unknown>)[key],
          `${key} = ${JSON.stringify(bad)} 修形后仍不是布尔 —— 消费方会按 truthy 各读各的`,
        ).toBe("boolean");
        expect(
          (s as unknown as Record<string, unknown>)[key],
          `${key} = ${JSON.stringify(bad)} 修形后没归 false`,
        ).toBe(false);
      }
    }
  });

  it("合法真布尔不许被改动（修形不是「一律归 false」）", () => {
    setActivePinia(createPinia());
    const s = store();
    s.musicOn = false;
    s.sfxOn = true;
    s.hapticsOn = false;
    s.reduceMotion = true;
    s.privacyAccepted = true;
    s.sanitize();
    expect([s.musicOn, s.sfxOn, s.hapticsOn, s.reduceMotion, s.privacyAccepted]).toEqual([
      false,
      true,
      false,
      true,
      true,
    ]);
  });

  it("坏 musicOn / sfxOn 修形之后,章首与声道行不再互相打脸", () => {
    setActivePinia(createPinia());
    const s = store();
    s.musicOn = "off" as never;
    s.sfxOn = "off" as never;
    s.sanitize();
    const desk = soundDesk(s.musicOn, s.musicVol, s.sfxOn, s.sfxVol);
    /*
     * 修复前：active = Number("off")+Number("off") = NaN → 章首三元落到「俱静」，
     * 而 label 因 truthy 写「乐 50 · 音 70」—— 同一屏两句话。
     */
    expect(Number.isFinite(desk.active), "soundDesk.active 不是有限数 —— 章首读数会落进兜底").toBe(
      true,
    );
    expect(desk.active).toBe(0);
    expect(desk.quiet).toBe(true);
    expect(desk.label).toBe("乐静 · 音静");
  });

  it("privacyAccepted 坏值不会绕过路由守卫（守卫读的是同一枚布尔）", () => {
    setActivePinia(createPinia());
    const s = store();
    s.privacyAccepted = "no" as never;
    s.sanitize();
    // router/guard.ts: `if (toName === "create" && ctx.privacyAccepted) return true;`
    expect(s.privacyAccepted, '字符串 "no" 被当成「已同意隐私」').toBe(false);
    // 源码层再核一次：守卫没有另写一套 truthy 判定（它只读 ctx 里的这一枚）
    expect(readSource("src/router/guard.ts")).toContain("ctx.privacyAccepted");
  });
});

describe("设置修形 · 固定点与坏值边界（防回退）", () => {
  function dirty(): ReturnType<typeof useSettingsStore> {
    setActivePinia(createPinia());
    const s = store();
    s.musicVol = Number.NaN;
    s.sfxVol = Number.POSITIVE_INFINITY;
    s.battleSpeed = 3 as never;
    s.theme = "sepia" as never;
    s.lastExportAt = -5;
    s.decomposeRanks = [0, Number.NaN, "1" as never, 2.5, 99];
    s.smartKeep = null as never;
    return s;
  }

  function snapshot(s: ReturnType<typeof useSettingsStore>) {
    return {
      musicVol: s.musicVol,
      sfxVol: s.sfxVol,
      battleSpeed: s.battleSpeed,
      theme: s.theme,
      lastExportAt: s.lastExportAt,
      decomposeRanks: [...s.decomposeRanks],
      smartKeep: { ...s.smartKeep },
    };
  }

  it("修形是幂等的：跑第二遍结果与第一遍逐字段相等", () => {
    const s = dirty();
    s.sanitize();
    const once = snapshot(s);
    s.sanitize();
    expect(snapshot(s)).toEqual(once);
  });

  it("修形后的每个字段都落在可消费区间里", () => {
    const s = dirty();
    s.sanitize();
    expect(s.musicVol).toBeGreaterThanOrEqual(0);
    expect(s.musicVol).toBeLessThanOrEqual(100);
    // asFiniteNumber 的语义：NaN / ±Infinity 走兜底默认值（不是夹到端点）
    expect(s.sfxVol).toBe(70);
    expect([1, 2, 4]).toContain(s.battleSpeed);
    expect(["auto", "light", "dark"]).toContain(s.theme);
    expect(Number.isFinite(s.lastExportAt) && s.lastExportAt >= 0).toBe(true);
    expect(s.decomposeRanks.every((n) => typeof n === "number" && Number.isFinite(n))).toBe(true);
    expect(s.smartKeep.minQuality).toBeGreaterThanOrEqual(0);
    expect(s.smartKeep.minQuality).toBeLessThanOrEqual(8);
    expect(s.smartKeep.minTier).toBeGreaterThanOrEqual(0);
    expect(s.smartKeep.minTier).toBeLessThanOrEqual(32);
    for (const key of [
      "enabled",
      "junkBelowLine",
      "keepCoreAffix",
      "keepComboPiece",
      "keepPerfectRolls",
      "keepSetPiece",
    ] as const) {
      expect(typeof s.smartKeep[key], `smartKeep.${key} 不是布尔`).toBe("boolean");
    }
  });

  it("音量坏值一律有限且夹在 0~100（非有限→默认值、越界→夹住）", () => {
    for (const [input, want] of [
      [Number.NaN, 50],
      [Number.NEGATIVE_INFINITY, 50],
      [Number.POSITIVE_INFINITY, 50],
      [-20, 0],
      [999, 100],
    ] as const) {
      setActivePinia(createPinia());
      const s = store();
      s.musicVol = input;
      s.sanitize();
      expect(s.musicVol, `musicVol=${String(input)}`).toBe(want);
    }
  });
});

describe("soundDesk · 4 种开关组合 × 坏音量，读数不许自相矛盾", () => {
  const VOLUMES = [0, 50, 100, Number.NaN, Number.POSITIVE_INFINITY, -3, 1e9];
  it("active ∈ 0..2 且 quiet ⇔ active=0；level ∈ [0,1]；label 与开关逐位一致", () => {
    for (const musicOn of [false, true]) {
      for (const sfxOn of [false, true]) {
        for (const v of VOLUMES) {
          const desk = soundDesk(musicOn, v, sfxOn, v);
          expect(desk.active).toBe(Number(musicOn) + Number(sfxOn));
          expect(desk.quiet).toBe(desk.active === 0);
          expect(desk.level).toBeGreaterThanOrEqual(0);
          expect(desk.level).toBeLessThanOrEqual(1);
          expect(Number.isFinite(desk.music)).toBe(true);
          expect(Number.isFinite(desk.sfx)).toBe(true);
          expect(desk.label.includes("乐静")).toBe(!musicOn);
          expect(desk.label.includes("音静")).toBe(!sfxOn);
        }
      }
    }
  });
});

describe("导航 · 「册目 / 分册 / 寻册链接」三处必须说同一句话", () => {
  it("路由表 = 玄枢册目 + 建号页/欢迎页（不多不少）", () => {
    const routerSrc = readSource("src/router/index.ts");
    const routes = new Set([...routerSrc.matchAll(/name:\s*"([a-z-]+)"/g)].map((m) => m[1]!));
    const nav = new Set(NAVIGATION_ENTRIES.map((e) => e.name));
    expect([...routes].sort()).toEqual([...nav, "create", "welcome"].sort());
  });

  it("七个分册页传给 useRouteTab 的章节常量 = 册目里的那一份（默认册也必须在其中）", () => {
    const PAIRS: readonly [string, readonly { id: string }[], string][] = [
      ["src/views/MarketView.vue", MARKET_CHAPTERS, "market"],
      ["src/views/RealmCodexView.vue", CODEX_CHAPTERS, "codex"],
      ["src/views/InventoryView.vue", INVENTORY_CHAPTERS, "inventory"],
      ["src/views/CollectionView.vue", COLLECTION_CHAPTERS, "collection"],
      ["src/views/CelestialView.vue", CELESTIAL_CHAPTERS, "celestial"],
      ["src/views/TitlesView.vue", TITLES_CHAPTERS, "titles"],
      ["src/views/LegacyView.vue", LEGACY_CHAPTERS, "legacy"],
    ];
    for (const [file, chapters, entryName] of PAIRS) {
      const src = readSource(file);
      // 第二个实参可以是字面量，也可以是 `worldRun ? "exped" : "dao"` 这种三元
      const call = /useRouteTab\(\s*(\w+)\s*,\s*([^)]+?)\s*\)/.exec(src);
      expect(call, `${file} 没有按「章节常量 + 默认册」调用 useRouteTab`).not.toBeNull();
      const fallbacks = [...call![2]!.matchAll(/"([a-z][a-z0-9-]*)"/g)].map((m) => m[1]!);
      expect(fallbacks.length, `${file} 的默认册读不出字面量`).toBeGreaterThan(0);
      for (const fallback of fallbacks) {
        expect(
          chapters.map((c) => c.id),
          `${file} 的默认册 ${fallback} 不在章节里`,
        ).toContain(fallback);
      }
      const entry = NAVIGATION_ENTRIES.find((e) => e.name === entryName)!;
      expect(
        chapters.map((c) => c.id),
        `${entryName} 页内分册与玄枢册目分叉 —— 寻册会静默落回默认册`,
      ).toEqual(entry.chapters.map((c) => c.id));
    }
  });

  it("寻册结果的每条 to 都能被路由 + 分册页解析（空查询 / 全角 / 多词）", () => {
    const queries = [
      "",
      "   ",
      "人物",
      "背包",
      "存档",
      "天机 道果",
      "ＢＵＩＬＤ",
      "周易",
      "灵兽",
      "not-a-book",
      ...NAVIGATION_ENTRIES.map((e) => e.label),
    ];
    for (const query of queries) {
      const results = atlasSearchResults(query);
      expect(new Set(results.map((r) => r.key)).size, `「${query}」寻出重复结果`).toBe(
        results.length,
      );
      for (const result of results) {
        const entry = NAVIGATION_ENTRIES.find((e) => e.name === result.entry.name)!;
        expect(entry, `寻册结果指向不存在的册:${result.entry.name}`).toBeTruthy();
        if (result.chapter) {
          expect(
            entry.chapters.some((c) => c.id === result.chapter!.id),
            `${entry.name} 的寻册结果带着不属于它的分册 ${result.chapter.id}`,
          ).toBe(true);
          expect(result.to).toBe(`${entry.to}?tab=${encodeURIComponent(result.chapter.id)}`);
        } else {
          expect(result.to, `${entry.name} 的整册结果没有指向自己的路由`).toBe(entry.to);
        }
      }
    }
    expect(atlasSearchResults("   "), "空白查询不该给结果").toEqual([]);
    expect(
      atlasSearchResults("ＢＵＩＬＤ").some((r) => r.entry.name === "build"),
      "全角输入没有被 NFKC 归一 —— 玩家按不出半角就搜不到",
    ).toBe(true);
    for (const entry of NAVIGATION_ENTRIES) {
      expect(
        atlasSearchResults(entry.label).some((r) => r.entry.name === entry.name),
        `按册名「${entry.label}」寻不到 ${entry.name}`,
      ).toBe(true);
    }
  });

  it("卷次/册次双向可查；未入册的路由给 undefined 而不是瞎猜", () => {
    for (const section of NAVIGATION_SECTIONS) {
      for (const entry of section.entries) {
        const pos = navigationPositionOf(entry.name);
        expect(pos?.entry.name).toBe(entry.name);
        expect(pos?.section.id).toBe(section.id);
        expect(pos?.entry.sectionLabel).toBe(section.label);
      }
    }
    expect(navigationPositionOf(undefined)).toBeUndefined();
    expect(navigationPositionOf(Symbol("x"))).toBeUndefined();
    expect(navigationPositionOf("create")).toBeUndefined();
  });

  it("五卷快引的键盘游标：循环 / Home / End / 未知键不动 / 0 卷给 -1", () => {
    for (let count = 1; count <= 7; count += 1) {
      for (let i = 0; i < count; i += 1) {
        expect(atlasJumpIndex(i, "ArrowLeft", count)).toBe((i - 1 + count) % count);
        expect(atlasJumpIndex(i, "ArrowRight", count)).toBe((i + 1) % count);
        expect(atlasJumpIndex(i, "Home", count)).toBe(0);
        expect(atlasJumpIndex(i, "End", count)).toBe(count - 1);
        expect(atlasJumpIndex(i, "Enter", count)).toBe(i);
      }
      expect(atlasJumpIndex(Number.NaN, "ArrowRight", count)).toBe(count === 1 ? 0 : 1);
      expect(atlasJumpIndex(-9, "Home", count)).toBe(0);
      expect(atlasJumpIndex(99, "End", count)).toBe(count - 1);
    }
    expect(atlasJumpIndex(0, "ArrowRight", 0)).toBe(-1);
  });

  it("寻册游标播报的序号被夹在 1..total，且带分册名", () => {
    const results = atlasSearchResults("周易");
    expect(results.length).toBeGreaterThan(0);
    const text = atlasSearchStatusOf(results[0], 99, results.length);
    expect(text).toContain(`第 ${results.length}/${results.length} 处`);
    expect(text).toContain("回车前往");
    expect(atlasSearchStatusOf(undefined, 0, 0)).toBe("");
  });

  it("快捷键：Ctrl/⌘ + K 认，Alt 与裸 k 不认；提示跟平台走", () => {
    const k = (init: Partial<KeyboardEvent>) =>
      isAtlasShortcut({ key: "k", ctrlKey: false, metaKey: false, altKey: false, ...init });
    expect(k({ ctrlKey: true })).toBe(true);
    expect(k({ metaKey: true })).toBe(true);
    expect(k({ key: "K", ctrlKey: true })).toBe(true);
    expect(k({})).toBe(false);
    expect(k({ ctrlKey: true, altKey: true })).toBe(false);
  });
});

describe("音频 · 时值换算对任意字符串都给正有限拍数", () => {
  it("合法记法按 4/分母 × 附点算；非法串兜底 1 拍", () => {
    for (const den of [1, 2, 4, 8, 16, 32]) {
      expect(noteBeats(`${den}n`)).toBe(4 / den);
      expect(noteBeats(`${den}n.`)).toBe((4 / den) * 1.5);
    }
    const junk = ["", "n", "x", "4t", "0n", "-4n", "1.5n", "999n", "4n "];
    for (const s of junk) {
      const beats = noteBeats(s);
      expect(Number.isFinite(beats) && beats > 0, `noteBeats("${s}") = ${beats}`).toBe(true);
    }
  });
});
