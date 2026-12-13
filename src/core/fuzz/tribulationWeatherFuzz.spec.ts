/**
 * 渡劫 / 天时 · 「等一天值不值」读的是谁的天时（F16 回归）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * 这条线上已经有三道判据：
 *
 * ```text
 *   tribulationWeatherParity.spec   预览 currentTribulationPlan 与结算 runTribulation
 *                                   取天时用的是同一个境界（目标境）
 *   tribPanelWeatherMajor.spec      渡劫面板 TribulationPanel 的今日天时改读
 *                                   tribTargetMajor —— 旧写法 todayWeather(player.major)
 *                                   在跨界三步（8/13/17）会取到旧界池
 *   tribulationWaitPayoff.spec      「等一天」的数学必须走 buildTribulationPlan
 * ```
 *
 * 但它们没有覆盖**破境卡上另一条同样按天时算的行**：`BreakthroughCard.vue` 的
 * `waitPayoff`（「等 N 天可到某档」）。修复前它写的是：
 *
 * ```text
 *   const todayId = todayWeather(player.major).id;
 *   const future  = upcomingWeather(6, player.major) …
 * ```
 *
 * 而同一张卡片的「此劫」一格与真正的结算都按 `targetMajor = major + 1` 取天时。
 * 只有在跨界三步（player.major = 8 / 13 / 17）两个境界才会落进不同界域的池子：
 * 那时「今日」与「未来六天」全部来自**旧界**，而玩家今天真去渡劫，撞的是新界的劫与
 * 新界的天时。这跟 `tribPanelWeatherMajor.spec` 修掉的是同一个形状，只是那一次
 * 只修了面板，没修破境卡。
 *
 * ## 输入空间
 *
 * `(major ∈ {8,13,17} 且 sub = 9, 游戏日 totalPlaySec, 灵根, 词条)`。
 * 天时与劫型都是确定性的，故所有用例不依赖随机源。
 *
 * ## 结论
 *
 * F16 已修（`waitPayoff` 改读 `tribulationTargetMajor(player)`）。修复前的红用例
 * 是：同一张卡上「此劫」按新界报 thunder/0.2781，「等一天」按旧界报
 * ironbody/0.2906，未来六天全是只在人间界才会出现的天时。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { stripComments } from "@/test/stripComments";
import { readSource } from "@/test/readSource";
import { MAX_MAJOR } from "@/data/realms";
import { SUB_LEVELS } from "@/data/constants";
import { useGameStore } from "@/stores/game";
import { usePlayerStore } from "@/stores/player";
import {
  todayWeather,
  upcomingWeather,
  weatherDef,
  WEATHERS,
  WORLD_WEATHERS,
  type WeatherId,
} from "@/core/weather";
import {
  buildTribulationPlan,
  currentStatGuard,
  currentTribulationPlan,
  currentTribulationRelief,
  tribulationKindFor,
} from "@/core/tribulationDecision";

const CARD = stripComments(readSource("src/components/cultivation/BreakthroughCard.vue"));
const BOUNDARIES = [8, 13, 17] as const;

/** `waitPayoff` 那一段 computed 的源码 —— 只核这一行，不误伤同一文件里小境成功率那处 */
function waitPayoffSource(): string {
  const start = CARD.indexOf("const waitPayoff = computed");
  const end = CARD.indexOf("const breakthroughBuffRows", start);
  expect(start, "找不到 waitPayoff computed —— 判据的前提变了").toBeGreaterThan(-1);
  expect(end, "找不到 waitPayoff 之后的下一段 —— 判据的前提变了").toBeGreaterThan(start);
  return CARD.slice(start, end);
}

function initPlayer(): ReturnType<typeof usePlayerStore> {
  const player = usePlayerStore();
  player.initCharacter("测试道友", {
    gradeName: "凡灵根",
    growthMult: 1,
    roots: [{ element: "fire", aptitude: 50 }],
  } as never);
  useGameStore().markStarted();
  return player;
}

function atBoundary(major: number): ReturnType<typeof usePlayerStore> {
  const player = initPlayer();
  player.major = major;
  player.sub = SUB_LEVELS - 1;
  return player;
}

/** 某一天里旧界与目标界的天时是否已经分叉（跨界三步上必然能找到） */
function findSplitDay(major: number): { day: number; oldId: WeatherId; newId: WeatherId } | null {
  const game = useGameStore();
  for (let day = 0; day < 120; day += 1) {
    game.totalPlaySec = day * 86400 + 123;
    const oldId = todayWeather(major).id;
    const newId = todayWeather(major + 1).id;
    if (oldId !== newId) return { day, oldId, newId };
  }
  return null;
}

/** 按旧界天时算出的那一套（修复前的 `waitPayoff` 口径） */
function planFromOldWorld(
  player: ReturnType<typeof usePlayerStore>,
  major: number,
  oldId: WeatherId,
) {
  const target = major + 1;
  const kind = tribulationKindFor(target, oldId);
  return buildTribulationPlan(
    target,
    player.finalStats.mods,
    kind,
    currentTribulationRelief(player, kind),
    weatherDef(oldId)!.tribulationMult,
    currentStatGuard(player),
  );
}

describe("渡劫 / 天时 · 破境卡的「等一天」按哪个界域取天时", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("F16 · 「等一天值不值」按目标境界（新界域）取今日与未来天时", () => {
    const block = waitPayoffSource();
    expect(
      block,
      "破境卡仍用 todayWeather(player.major) —— 跨界三步（8/13/17）会取到旧界的池子，" +
        "同一屏的「此劫」与结算却按目标界取，两行报两套天时",
    ).not.toMatch(/todayWeather\(\s*player\.major\s*\)/);
    expect(
      block,
      "未来预告仍用 upcomingWeather(6, player.major) —— 旧界的未来六天在目标界根本不会发生",
    ).not.toMatch(/upcomingWeather\(\s*6,\s*player\.major\s*\)/);
    expect(
      block,
      "waitPayoff 没有按目标境界取天时（todayWeather/upcomingWeather 都对 targetMajor）",
    ).toMatch(/todayWeather\(\s*targetMajor\s*\)/);
    expect(block).toMatch(/upcomingWeather\(\s*6,\s*targetMajor\s*\)/);
  });

  it("F16 前提：跨界三步上，旧界与目标界的天时/未来确实不同 —— 这条判据没有失去对象", () => {
    for (const major of BOUNDARIES) {
      const split = findSplitDay(major);
      expect(split, `major=${major}: 120 个游戏日里旧界与目标界的天时从未分叉`).not.toBeNull();
      const oldPool = new Set(upcomingWeather(6, major).map((w) => w.id));
      const newPool = new Set(upcomingWeather(6, major + 1).map((w) => w.id));
      const newPoolIds =
        major + 1 <= 8
          ? new Set(WEATHERS.map((w) => w.id))
          : new Set(
              (WORLD_WEATHERS as Record<string, { id: string }[]>)[
                major + 1 <= 13 ? "immortal" : major + 1 <= 17 ? "god" : "chaos"
              ]!.map((w) => w.id),
            );
      expect(
        [...oldPool].some((id) => !newPoolIds.has(id)),
        `major=${major}: 旧界的未来六天全部落在目标界的池里 —— 两套预告无从分叉`,
      ).toBe(true);
      expect(newPool.size, "目标界未来六天为空 —— 判据在空表上跑").toBeGreaterThan(0);
    }
  });

  it("F16 前提：跨界三步的「此劫」都按目标境取天时（8→9 / 13→14 / 17→18）", () => {
    const player = initPlayer();
    for (const major of BOUNDARIES) {
      player.major = major;
      player.sub = SUB_LEVELS - 1;
      const split = findSplitDay(major)!;
      useGameStore().totalPlaySec = split.day * 86400 + 123;
      const target = major + 1;
      const plan = currentTribulationPlan(player);
      expect(plan.kind, `major=${major}:「此劫」没有按目标境取天时 —— 这条缺陷的对照侧也坏了`).toBe(
        tribulationKindFor(target, todayWeather(target).id),
      );

      const kind = tribulationKindFor(target, todayWeather(target).id);
      const expected = buildTribulationPlan(
        target,
        player.finalStats.mods,
        kind,
        currentTribulationRelief(player, kind),
        weatherDef(todayWeather(target).id)!.tribulationMult,
        currentStatGuard(player),
      );
      expect(
        plan.expectedRate,
        `major=${major}:「此劫」的把握与同一套目标境参数算出的不同`,
      ).toBeCloseTo(expected.expectedRate, 12);
    }
  });

  it("F16 旧实现复现：三个跨界步上，按旧界天时算出的「今日」都与真正会渡的不同", () => {
    for (const major of BOUNDARIES) {
      const player = atBoundary(major);
      const split = findSplitDay(major)!;
      useGameStore().totalPlaySec = split.day * 86400 + 123;

      const correct = currentTribulationPlan(player);
      const oldPlan = planFromOldWorld(player, major, split.oldId);
      expect(
        split.oldId,
        `major=${major}: 旧界与目标界的今日天时相同 —— 这条复现没有对象`,
      ).not.toBe(split.newId);
      expect(
        oldPlan.kind !== correct.kind || oldPlan.expectedRate !== correct.expectedRate,
        `major=${major}: 按旧界天时算出的劫型与把握恰好与目标界相同 —— 失去反例`,
      ).toBe(true);
    }
  });

  it("守卫：末境（MAX_MAJOR）之外没有「目标境」越界，且末境不参与这条判据", () => {
    const player = atBoundary(MAX_MAJOR);
    // 末境没有下一境，跨界比较的对象不存在；这条守卫只防夹具把 MAX_MAJOR 用在边界表里
    expect(player.major + 1 > MAX_MAJOR).toBe(true);
    expect(BOUNDARIES.every((m) => m + 1 <= MAX_MAJOR)).toBe(true);
    expect(todayWeather(MAX_MAJOR).id.length).toBeGreaterThan(0);
  });
});
