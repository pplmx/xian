/**
 * 道痕忆战 · `replay` 的形状修形（F37 属性化）
 *
 * ## 为什么把固定样例改写成属性
 *
 * 反例搜猎的最小输入是 `marks:[{targetId:"chiyan", replay:{}}]`：`sanitize()`
 * 只筛 `targetId`，`replay:{}` 原样保留，点「忆战」在 `r.artifacts.map` 处抛
 * TypeError。本文件把「一条道痕的 replay 是什么形状」交给固定种子：合法快照、
 * 缺字段、坏字段、非对象、数组、字符串、null，以及合法/坏形状混排的多条道痕。
 * 断言：
 *
 * ```text
 *   修形只丢 replay、不丢整条道痕；
 *   形状不全的 replay 一律作废，忆战退回「年代久远」而不是抛错；
 *   合法 replay 不误伤，忆战仍能打出结果。
 * ```
 *
 * ## 旧实现为什么红
 *
 * `stores/endgame.ts` 的 `sanitize()` 从前不碰 `replay`（只有
 * `typeof targetId === "string"` 一道门）。随机输入里任何一条
 * `replay:{}` / `replay:{artifacts:[]}` / 坏字段快照都会让
 * `replayMark()` 的 `snapFromReplay` 读到 undefined 并抛 TypeError；
 * 「留着的每条 replay 都可忆战」这条属性当场点名。
 *
 * 合法 replay 的判定按 `sanitizeMarkReplay` 的公开口径从输入现算（mods 为对象、
 * 三维是 `{m,e}` 有限数、speed 有限、skills 是对象数组、artifacts 每项
 * `defId:string + level:finite`），不另抄一份快照样例。
 */
import { describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { gn } from "@/utils/gnum";
import type { DaoMark } from "@/types";
import { usePlayerStore } from "@/stores/player";
import { useEndgameStore } from "@/stores/endgame";
import { replayMark } from "@/core/endgameService";
import { ARTIFACTS } from "@/data/artifacts";
import { assertProperty, int, pick } from "@/test/propertyHarness";

const ARTIFACT_IDS = ARTIFACTS.map((a) => a.id);

interface ReplayCase {
  replays: unknown[];
  /** 与 replays 一一对应：按修形口径这一条是否该保留 */
  valid: boolean[];
}

function gnum(rng: () => number) {
  return gn(int(rng, 0, 10_000));
}

function validReplay(rng: () => number): Record<string, unknown> {
  const artifacts: { defId: string; level: number }[] = [];
  const artifactCount = int(rng, 0, 2);
  for (let i = 0; i < artifactCount; i += 1) {
    artifacts.push({ defId: pick(rng, ARTIFACT_IDS), level: int(rng, 0, 9) });
  }
  return {
    mods: {},
    attack: gnum(rng),
    defense: gnum(rng),
    maxHp: gnum(rng),
    speed: int(rng, 1, 4),
    skills: rng() < 0.5 ? [] : [{ name: "试剑", mult: 1.4, rate: 0.2 }],
    artifacts,
    pactId: null,
  };
}

/** 把一份合法快照改坏一处；返回值按公开修形口径不合法 */
function corruptReplay(rng: () => number, base: Record<string, unknown>): unknown {
  switch (int(rng, 0, 15)) {
    case 0:
      return null;
    case 1:
      return "not-a-replay";
    case 2:
      return [];
    case 3:
      return {};
    case 4:
      return { artifacts: [] };
    case 5:
      return { ...base, speed: "1" };
    case 6:
      return { ...base, speed: Number.NaN };
    case 7:
      return { ...base, attack: { m: 10 } };
    case 8:
      return { ...base, defense: { m: 10, e: "2" } };
    case 9:
      return { ...base, maxHp: null };
    case 10:
      return { ...base, skills: "x" };
    case 11:
      return { ...base, skills: [null] };
    case 12:
      return { ...base, artifacts: [{ defId: 42, level: 1 }] };
    case 13:
      return { ...base, artifacts: [{ defId: pick(rng, ARTIFACT_IDS), level: Number.NaN }] };
    case 14:
      return { ...base, artifacts: "x" };
    default:
      return { ...base, mods: [] };
  }
}

function genReplayCase(rng: () => number): ReplayCase {
  const replays: unknown[] = [];
  const valid: boolean[] = [];
  const length = int(rng, 1, 5);
  for (let i = 0; i < length; i += 1) {
    const base = validReplay(rng);
    if (rng() < 0.45) {
      replays.push(base);
      valid.push(true);
    } else {
      replays.push(corruptReplay(rng, base));
      valid.push(false);
    }
  }
  return { replays, valid };
}

function shrink(input: ReplayCase, stillFails: (candidate: ReplayCase) => boolean): ReplayCase[] {
  const out: ReplayCase[] = [];
  for (let i = 0; i < input.replays.length; i += 1) {
    out.push({
      replays: [...input.replays.slice(0, i), ...input.replays.slice(i + 1)],
      valid: [...input.valid.slice(0, i), ...input.valid.slice(i + 1)],
    });
  }
  for (let i = 0; i < input.replays.length; i += 1) {
    if (input.valid[i]) continue;
    out.push({
      replays: input.replays.map((r, j) => (j === i ? {} : r)),
      valid: input.valid.map((v, j) => (j === i ? false : v)),
    });
  }
  return out.filter((candidate) => stillFails(candidate));
}

describe("道痕忆战 · 坏 replay 修形后消费侧不抛", () => {
  it("F37 · 任意 replay 形状：坏的就丢、好的留下，忆战不抛", () => {
    let sawValid = false;
    let sawBad = false;
    expect(() =>
      assertProperty<ReplayCase>({
        name: "endgame.sanitize marks[*].replay 修形",
        seed: 0x37f37,
        runs: 32,
        gen: genReplayCase,
        shrink,
        check: (input) => {
          if (input.replays.some((_, i) => input.valid[i])) sawValid = true;
          if (input.replays.some((_, i) => !input.valid[i])) sawBad = true;

          setActivePinia(createPinia());
          const player = usePlayerStore();
          player.initCharacter("测痕者", {
            roots: [],
            gradeName: "凡灵根",
            growthMult: 1,
          });
          player.major = 12;
          const endgame = useEndgameStore();
          const base = {
            life: 1,
            daoPathId: "sword",
            targetName: "赤炎天",
            cleared: true,
            rounds: 30,
            buildName: "锋芒流",
            powerText: "100",
            at: 1,
          };
          endgame.marks = input.replays.map((replay, i) => {
            return {
              ...base,
              life: i + 1,
              targetId: "chiyan",
              replay,
            } as unknown as DaoMark;
          });

          try {
            endgame.sanitize();
          } catch (e) {
            return `sanitize 对坏 replay 抛错 —— ${(e as Error).message}`;
          }
          if (endgame.marks.length !== input.replays.length) {
            return (
              `修形留下 ${endgame.marks.length} 条道痕，输入 ${input.replays.length} 条 —— ` +
              `坏 replay 只该丢那一栏，不该丢整条痕`
            );
          }

          for (let i = 0; i < endgame.marks.length; i += 1) {
            const mark = endgame.marks[i]!;
            if (mark.targetId !== "chiyan") {
              return `第 ${i} 条道痕的 targetId 被修形改掉（${String(mark.targetId)}）`;
            }
            if (input.valid[i]) {
              if (!mark.replay) {
                return `第 ${i} 条合法 replay 被修形误删 —— 忆战会退成「年代久远」`;
              }
              let result: unknown;
              try {
                result = replayMark(mark);
              } catch (e) {
                return `第 ${i} 条合法 replay 忆战抛错 —— ${(e as Error).message}`;
              }
              if (result === null) return `第 ${i} 条合法 replay 忆战返回空`;
            } else {
              if (mark.replay !== undefined) {
                return `第 ${i} 条坏 replay 没有被丢掉（${JSON.stringify(mark.replay)}）`;
              }
              let result: unknown;
              try {
                result = replayMark(mark);
              } catch (e) {
                return `第 ${i} 条坏 replay 忆战抛错 —— ${(e as Error).message}`;
              }
              if (result !== null) return `第 ${i} 条坏 replay 不该能重打`;
            }
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawValid, "随机输入没有一次合法 replay —— 修形是否误删没有被验证").toBe(true);
    expect(sawBad, "随机输入没有一次坏 replay —— F37 的修形分支会空转").toBe(true);
  });
});
