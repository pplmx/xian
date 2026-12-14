/**
 * 形式化验证 · 渡劫目标境的值域与单一来源（B81）
 *
 * ## 来源
 *
 * B81：末境（`major = MAX_MAJOR`）且小境满时，`tribulationTargetMajor` 仍返回
 * `MAX_MAJOR + 1`，`currentTribulationPlan` 会按一个不存在的下一境取天时池 / 劫型 /
 * 波次。修在 `src/core/tribulationTargetMajor`：目标境夹回 `MAX_MAJOR`，末境大关
 * 退化为「打本境的劫」。
 *
 * ## 方法
 *
 *   FB-3  目标境闭式：可达域 `major ∈ [0, MAX_MAJOR]` × `isMajorStep ∈ {false, true}`
 *         的 42 格上，目标境恰为 `min(MAX_MAJOR, major + step)` —— 落在境界表下标域内、
 *         不低于当前境、只在末境大关处退化为本境。
 *   FB-4  计划同源：40 个游戏日 × 21 境 × 2 个小境档 = 1,680 格上，
 *         `currentTribulationPlan` 的劫型恰为「夹取后目标境」的劫型
 *         （`tribulationKindFor(target, todayWeather(target).id)`），计划四维准备度、
 *         期望率与决策档都落在各自的值域内；另按日核对末境大关与末境小境满的劫型
 *         相同（退化为本境劫，而不是不存在的下一境）。
 *
 * ## 定义域与边界
 *
 * `major` 的下界取读档后置条件 SA-6：`sanitize` 把 `major` 夹到 `[0, MAX_MAJOR]`
 * （`src/stores/player.ts` 的 `major.value = min(MAX_MAJOR, max(0, floor(...)))`），
 * `advanceRealm` 也只向上推进。故负的 `major` 不在可达域 —— 函数对负输入不夹下界，
 * 这是登记在 `docs/verification/invariants.md` 的域外形状，不是产品反例。
 * `isMajorStep` 取 `sub ≥ SUB_LEVELS − 1`，本文件只取两端（不判满 / 判满）。
 *
 * 状态：FB-3 / FB-4 已证；未发现新反例。
 * 运行：`bun run test -- src/core/formal/tribulationTargetLaws.spec.ts`。
 */
import { describe, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { resetSaveReader } from "@/core/singleWriter";
import { useGameStore } from "@/stores/game";
import { usePlayerStore } from "@/stores/player";
import { useUiStore } from "@/stores/ui";
import { MAX_MAJOR, REALMS } from "@/data/realms";
import { SUB_LEVELS } from "@/data/constants";
import { TRIBULATIONS } from "@/data/tribulations";
import {
  currentTribulationPlan,
  tribulationKindFor,
  tribulationTargetMajor,
} from "@/core/tribulationDecision";
import { todayWeather } from "@/core/weather";

const DAY = 86_400;
const DAYS = 40;
const VERDICTS = ["danger", "hard", "ok", "easy"] as const;

function initPlayer(): ReturnType<typeof usePlayerStore> {
  resetPinia();
  resetSaveReader();
  useUiStore();
  const player = usePlayerStore();
  player.initCharacter("探针", { roots: [] } as never);
  return player;
}

describe("不变量 FB-3：目标境闭式与末境退化", () => {
  it("42 格：target = min(MAX_MAJOR, major + step)，恒在境界表下标域内且不退到当前境之前", () => {
    const player = initPlayer();
    let checked = 0;

    for (let major = 0; major <= MAX_MAJOR; major += 1) {
      for (const step of [false, true]) {
        player.major = major;
        player.sub = step ? SUB_LEVELS - 1 : 0;
        expect(player.isMajorStep, `major=${major} step=${step}：夹具前提不成立`).toBe(step);
        const target = tribulationTargetMajor(player);
        const want = Math.min(MAX_MAJOR, major + (step ? 1 : 0));
        expect(target, `major=${major} step=${step}：目标境不是夹取闭式`).toBe(want);
        expect(target, "目标境越出境界表下标域").toBeGreaterThanOrEqual(0);
        expect(target, "目标境越出境界表下标域").toBeLessThanOrEqual(MAX_MAJOR);
        expect(REALMS[target], `目标境 ${target} 在境界表里不存在`).toBeDefined();
        expect(target, "目标境退到了当前境之前").toBeGreaterThanOrEqual(major);
        if (!step) {
          expect(target, "非大关的目标境应就是当前境").toBe(major);
        } else if (major < MAX_MAJOR) {
          expect(target, "大关的目标境应是下一境").toBe(major + 1);
        } else {
          expect(target, "末境大关只允许退化为本境").toBe(major);
        }
        checked += 1;
      }
    }

    // 末境大关：目标境恰为本境，不再指向第 22 个不存在的境界
    player.major = MAX_MAJOR;
    player.sub = 0;
    const atMaxPlain = tribulationTargetMajor(player);
    player.sub = SUB_LEVELS - 1;
    const atMaxStep = tribulationTargetMajor(player);
    expect(atMaxPlain, "末境非大关不应越界").toBe(MAX_MAJOR);
    expect(atMaxStep, "末境大关仍指向不存在的下一境").toBe(MAX_MAJOR);
    expect(atMaxStep, "末境大关与本境不是同一个目标境").toBe(atMaxPlain);

    expect(checked, "定义域下限：21 境 × 2 个小境档").toBeGreaterThanOrEqual(42);
  });
});

describe("不变量 FB-4：计划劫型只从夹取后的目标境取（单一来源）", () => {
  it("1,680 格：plan.kind = 目标境劫型；末境大关 = 末境小境满；计划各字段在值域内", () => {
    const player = initPlayer();
    const game = useGameStore();
    const weatherSeen = new Set<string>();
    let cells = 0;
    let maxRealmPairs = 0;

    for (let day = 0; day < DAYS; day += 1) {
      game.totalPlaySec = day * DAY + 123;

      for (let major = 0; major <= MAX_MAJOR; major += 1) {
        for (const step of [false, true]) {
          player.major = major;
          player.sub = step ? SUB_LEVELS - 1 : 0;
          const target = tribulationTargetMajor(player);
          const weather = todayWeather(target);
          weatherSeen.add(weather.id);
          expect(target, `d${day} m${major}：目标境越界`).toBeLessThanOrEqual(MAX_MAJOR);

          const plan = currentTribulationPlan(player);
          expect(plan.kind, `d${day} m${major} step=${step}：劫型不是夹取后目标境的劫型`).toBe(
            tribulationKindFor(target, weather.id),
          );
          expect(plan.def.id, "计划的劫型与劫定义不是同一份").toBe(plan.kind);
          expect(
            TRIBULATIONS.some((def) => def.id === plan.kind),
            "劫型不在劫表里",
          ).toBe(true);
          expect(Number.isFinite(plan.expectedRate), "期望率不是有限数").toBe(true);
          expect(plan.expectedRate, "期望率越出 (0, 1]").toBeGreaterThan(0);
          expect(plan.expectedRate, "期望率越出 (0, 1]").toBeLessThanOrEqual(1);
          for (const [dim, tier] of Object.entries(plan.prep)) {
            expect(Number.isInteger(tier), `${dim} 准备度不是整数`).toBe(true);
            expect(tier, `${dim} 准备度越出 0..3`).toBeGreaterThanOrEqual(0);
            expect(tier, `${dim} 准备度越出 0..3`).toBeLessThanOrEqual(3);
          }
          expect(VERDICTS).toContain(plan.verdict);
          cells += 1;
        }
      }

      // 末境：大关与小境满都应打本境的劫（同一个目标境 -> 同一个劫型）
      player.major = MAX_MAJOR;
      player.sub = 0;
      const plain = currentTribulationPlan(player);
      player.sub = SUB_LEVELS - 1;
      const atStep = currentTribulationPlan(player);
      expect(atStep.kind, `d${day}：末境大关按不存在的下一境取了劫型`).toBe(plain.kind);
      maxRealmPairs += 1;
    }

    expect(cells, "定义域下限：40 日 × 21 境 × 2 档").toBeGreaterThanOrEqual(1_680);
    expect(maxRealmPairs, "末境对照日数下限").toBeGreaterThanOrEqual(40);
    expect(
      weatherSeen.size,
      "天时没有扫出多样性 —— 同源判据在单一天时上可能空转",
    ).toBeGreaterThanOrEqual(10);
  });
});
