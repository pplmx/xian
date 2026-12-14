/**
 * 道痕与试炼记录 · 修形后每个字段都要能被消费（F63 / F67 属性化）
 *
 * ## 历史缺陷（commit 152de767 的 F63–F68 一批）
 *
 * - **F63** `stores/endgame.ts` 的道痕修形只筛 `targetId`，其余字段原样透传。
 *   坏档把 `buildName` 写成对象后，`cultivatorProfile`（CelestialView / LegacyView
 *   的 computed）在 `m.buildName.includes("·")` 抛 TypeError；把
 *   `context.mutatorIds` 写成对象后，忆战/重写的 `markRules` 在 `for…of` 抛
 *   `object is not iterable`。修：数值收有限非负整数、文本收字符串、
 *   `cleared === true`、`mutatorIds` 收字符串数组、`daoPathId` 只留认得的道途。
 * - **F67** `endgame.trialRecords` 只校验 `clears` 有限。`bestRounds` 写成对象后，
 *   下一次通关的 `Math.min(prev.bestRounds, rounds)` 把 NaN 写进存档；`clears`
 *   为负又让首通赏永远发不出来。修：两个数各自夹成有限非负整数，坏
 *   `bestRounds` 落 0 作「无可用最好成绩」哨兵，`recordTrial` 遇到 0 用本次回合数
 *   覆盖，不再把纪录钉死在 0。
 *
 * ## 旧实现为什么红
 *
 * ```text
 *   F63  随机输入里只要有一条 buildName / targetName / powerText 是对象，
 *        旧实现原样留下 → `cultivatorProfile` 抛 `includes is not a function`；
 *        `mutatorIds` 是对象 → `markRules` 抛 `object is not iterable`。
 *        本文件还把「修形不许整条丢道痕」写成断言：数字/文本坏掉只回安全默认。
 *   F67  `{clears:1, bestRounds:{}}` 过旧修形后，一次 `recordTrial` 写回
 *        `bestRounds: NaN` → 「两个数都是有限非负整数」当场红。
 *        负 clears 也被夹回 0，首通赏不再被吞。
 * ```
 *
 * ## 口径
 *
 * 期望值不抄修形后的 store 字段，而按修形站的公开口径从输入现算：
 * `targetId` 是字符串的道痕留下（坏字段回默认），其余元素丢掉；
 * `clears` 读得出（有限数）的记录留下，坏的整条丢。失败时装置给出种子与最小反例。
 */
import { describe, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { useEndgameStore } from "@/stores/endgame";
import { cultivatorProfile } from "@/core/identity";
import { markRules } from "@/core/endgameService";
import { DAO_PATHS, TRIALS, daoPathDef } from "@/data/endgame";
import type { DaoMark } from "@/types";
import { assertProperty, int, pick } from "@/test/propertyHarness";

const DAO_PATH_IDS = DAO_PATHS.map((d) => d.id);
const TRIAL_IDS = TRIALS.map((t) => t.id);

const BAD_TEXT: readonly unknown[] = [5, null, undefined, {}, [], true, Number.NaN];
const BAD_NUMBER: readonly unknown[] = [
  -1,
  -0.5,
  0.5,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
  1e308,
  "3",
  null,
  {},
  [],
];
const BAD_MUTATORS: readonly unknown[] = [
  {},
  { 0: "x" },
  "x",
  5,
  null,
  [1, "ok", null],
  ["ok", "ok2"],
  [],
];

function text(rng: () => number, valid: string): unknown {
  return rng() < 0.75 ? valid : pick(rng, BAD_TEXT);
}

function count(rng: () => number): unknown {
  return rng() < 0.6 ? int(rng, 0, 20) : pick(rng, BAD_NUMBER);
}

function rawMark(rng: () => number): Record<string, unknown> {
  return {
    life: count(rng),
    daoPathId:
      rng() < 0.55
        ? pick(rng, DAO_PATH_IDS)
        : pick(rng, [...DAO_PATH_IDS, null, "ghost", 5] as unknown[]),
    targetId: rng() < 0.9 ? pick(rng, ["chiyan", "qisha", "wuxiang"]) : pick(rng, [5, null, {}]),
    targetName: text(rng, "赤炎天"),
    cleared: rng() < 0.6 ? rng() < 0.5 : pick(rng, ["yes", 0, 1, null]),
    rounds: count(rng),
    buildName: text(rng, "剑修·破军"),
    powerText: text(rng, "战力 1.2 万"),
    at: count(rng),
    context:
      rng() < 0.35
        ? undefined
        : {
            worldId: rng() < 0.8 ? "chiyan" : 5,
            mutatorIds: pick(rng, BAD_MUTATORS),
            ...(rng() < 0.3 ? { gateId: 7 } : {}),
          },
  };
}

interface MarksCase {
  marks: unknown[];
}

function genMarks(rng: () => number): MarksCase {
  const length = int(rng, 6, 9);
  return { marks: Array.from({ length }, () => rawMark(rng)) };
}

/** 修形站会留下的道痕数：只要求 targetId 是字符串 */
function expectedMarkCount(raw: unknown[]): number {
  return raw.filter(
    (m) =>
      !!m &&
      typeof m === "object" &&
      !Array.isArray(m) &&
      typeof (m as { targetId?: unknown }).targetId === "string",
  ).length;
}

interface RecordsCase {
  records: unknown;
  trialId: string;
  rounds: number;
}

function rawRecord(rng: () => number): unknown {
  const variant = int(rng, 0, 7);
  if (variant === 0) return { clears: int(rng, 0, 8), bestRounds: int(rng, 0, 80) };
  if (variant === 1) return { clears: -int(rng, 1, 5), bestRounds: int(rng, 0, 80) };
  if (variant === 2) return { clears: int(rng, 0, 5), bestRounds: {} };
  if (variant === 3) return { clears: int(rng, 0, 5), bestRounds: 1e308 };
  if (variant === 4) return { clears: int(rng, 0, 5), bestRounds: -1.5 };
  if (variant === 5) return { clears: "3", bestRounds: 4 };
  if (variant === 6) return pick(rng, [null, [], "x", 5, true]);
  return { clears: int(rng, 1, 3), bestRounds: int(rng, 1, 5), extra: () => 1 };
}

function genRecords(rng: () => number): RecordsCase {
  const roll = rng();
  let records: unknown;
  if (roll < 0.15) {
    records = pick(rng, [null, [], "x", 5]);
  } else {
    records = {};
    const length = int(rng, 0, 5);
    for (let i = 0; i < length; i += 1) {
      const id = rng() < 0.85 ? pick(rng, TRIAL_IDS) : pick(rng, ["ghost", "__bad__"]);
      (records as Record<string, unknown>)[id] = rawRecord(rng);
    }
  }
  return {
    records,
    trialId: pick(rng, TRIAL_IDS),
    rounds: int(rng, 1, 60),
  };
}

/** F63 收缩：先只留一枚道痕，再把它逐字段还原成安全默认 —— 最小反例应只有一处坏字段 */
function shrinkMarks(input: MarksCase, stillFails: (candidate: MarksCase) => boolean): MarksCase[] {
  const first = input.marks[0];
  const minimal = (patch: Record<string, unknown>): MarksCase => ({
    marks: [{ targetId: "chiyan", ...patch }],
  });
  const candidates: MarksCase[] = [
    { marks: [] },
    minimal({}),
    { marks: input.marks.slice(0, 1) },
    minimal({ buildName: {} }),
    minimal({ context: { mutatorIds: {} } }),
    minimal({ life: -1 }),
    minimal({ rounds: {} }),
    minimal({ cleared: "yes" }),
    minimal({ daoPathId: "ghost" }),
    minimal({ targetName: 5 }),
    minimal({ powerText: null }),
    minimal({ at: Number.NaN }),
  ];
  if (first && typeof first === "object" && !Array.isArray(first)) {
    candidates.push({ marks: [{ ...(first as Record<string, unknown>) }] });
  }
  return candidates.filter(stillFails);
}

/** F67 收缩：只留一条坏记录，两数各自取最小的坏形 */
function shrinkRecords(
  input: RecordsCase,
  stillFails: (candidate: RecordsCase) => boolean,
): RecordsCase[] {
  const id = input.trialId;
  const candidates: RecordsCase[] = [
    { records: {}, trialId: id, rounds: 1 },
    { records: { [id]: { clears: 1, bestRounds: {} } }, trialId: id, rounds: 1 },
    { records: { [id]: { clears: -1, bestRounds: 3 } }, trialId: id, rounds: 1 },
    { records: input.records, trialId: id, rounds: 1 },
  ];
  return candidates.filter(stillFails);
}

describe("道痕与试炼记录 · 字段可消费", () => {
  it("F63 · 任意道痕字段坏形：修形后逐字段可读，画像与忆战规则都不抛", () => {
    let sawBadBuildName = false;
    let sawBadMutators = false;
    expect(() =>
      assertProperty<MarksCase>({
        name: "endgame.sanitize 道痕逐字段修形",
        seed: 0x63f63,
        runs: 40,
        gen: genMarks,
        shrink: shrinkMarks,
        check: ({ marks: raw }) => {
          const rawBuildNames = raw
            .filter((m) => !!m && typeof m === "object" && !Array.isArray(m))
            .map((m) => (m as { buildName?: unknown }).buildName);
          if (rawBuildNames.some((name) => name !== undefined && typeof name !== "string")) {
            sawBadBuildName = true;
          }
          const rawMutators = raw
            .filter((m) => !!m && typeof m === "object" && !Array.isArray(m))
            .map((m) => (m as { context?: { mutatorIds?: unknown } }).context?.mutatorIds);
          if (rawMutators.some((ids) => ids !== undefined && !Array.isArray(ids))) {
            sawBadMutators = true;
          }

          resetPinia();
          const endgame = useEndgameStore();
          endgame.marks = raw as never;
          try {
            endgame.sanitize();
          } catch (e) {
            return `endgame.sanitize 对坏道痕抛错 —— ${(e as Error).message}`;
          }
          const marks = endgame.marks;
          const expected = expectedMarkCount(raw);
          if (marks.length !== expected) {
            return `修形后 ${marks.length} 条道痕，应为 ${expected} 条 —— 坏字段只回默认，不丢整条`;
          }
          for (const mark of marks) {
            if (typeof mark.targetId !== "string") return "留下的道痕 targetId 不是字符串";
            if (!Number.isInteger(mark.life) || mark.life < 0) {
              return `道痕 life=${String(mark.life)} 不是非负整数`;
            }
            if (!Number.isInteger(mark.rounds) || mark.rounds < 0) {
              return `道痕 rounds=${String(mark.rounds)} 不是非负整数`;
            }
            if (!Number.isInteger(mark.at) || mark.at < 0) {
              return `道痕 at=${String(mark.at)} 不是非负整数`;
            }
            if (typeof mark.cleared !== "boolean") return "道痕 cleared 不是布尔";
            for (const key of ["targetName", "buildName", "powerText"] as const) {
              if (typeof mark[key] !== "string") return `道痕 ${key} 不是字符串`;
            }
            if (mark.daoPathId !== null && !daoPathDef(mark.daoPathId)) {
              return `道痕 daoPathId=${String(mark.daoPathId)} 不是认得的道途`;
            }
            if (mark.context !== undefined) {
              const ids = mark.context.mutatorIds;
              if (!Array.isArray(ids) || ids.some((id) => typeof id !== "string")) {
                return "道痕 context.mutatorIds 不是字符串数组";
              }
            }
            try {
              markRules(mark as DaoMark);
            } catch (e) {
              return `markRules 抛错 —— ${(e as Error).message}`;
            }
          }
          try {
            cultivatorProfile(marks);
          } catch (e) {
            return `cultivatorProfile 抛错 —— ${(e as Error).message}`;
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawBadBuildName, "随机输入没走到坏 buildName —— F63 的画像分支会空转").toBe(true);
    expect(sawBadMutators, "随机输入没走到坏 mutatorIds —— F63 的忆战分支会空转").toBe(true);
  });

  it("F67 · 任意试炼记录坏形：两个计数可读写，recordTrial 不写回 NaN", () => {
    let sawBadBestRounds = false;
    expect(() =>
      assertProperty<RecordsCase>({
        name: "endgame.sanitize 试炼记录两数",
        seed: 0x67f67,
        runs: 48,
        gen: genRecords,
        shrink: shrinkRecords,
        check: ({ records: raw, trialId, rounds }) => {
          if (raw && typeof raw === "object" && !Array.isArray(raw)) {
            for (const value of Object.values(raw)) {
              const best = (value as { bestRounds?: unknown } | null)?.bestRounds;
              if (best !== undefined && (typeof best !== "number" || !Number.isFinite(best))) {
                sawBadBestRounds = true;
              }
            }
          }

          resetPinia();
          const endgame = useEndgameStore();
          endgame.trialRecords = raw as never;
          try {
            endgame.sanitize();
          } catch (e) {
            return `endgame.sanitize 对坏试炼记录抛错 —— ${(e as Error).message}`;
          }
          for (const [id, record] of Object.entries(endgame.trialRecords)) {
            if (!Number.isInteger(record.clears) || record.clears < 0) {
              return `${id}.clears=${String(record.clears)} 不是非负整数`;
            }
            if (!Number.isInteger(record.bestRounds) || record.bestRounds < 0) {
              return `${id}.bestRounds=${String(record.bestRounds)} 不是非负整数`;
            }
          }

          const before = endgame.trialRecords[trialId];
          endgame.recordTrial(trialId, rounds);
          const written = endgame.trialRecords[trialId];
          if (!written) return `recordTrial(${trialId}) 没写回记录`;
          if (!Number.isInteger(written.clears) || written.clears < 0) {
            return `recordTrial 后 ${trialId}.clears=${String(written.clears)} 不是非负整数`;
          }
          if (!Number.isInteger(written.bestRounds) || written.bestRounds < 0) {
            return `recordTrial 后 ${trialId}.bestRounds=${String(written.bestRounds)} 不是非负整数`;
          }
          const expectedClears = (before?.clears ?? 0) + 1;
          if (written.clears !== expectedClears) {
            return `${trialId}.clears 应为 ${expectedClears}，实际 ${written.clears}`;
          }
          const expectedBest =
            before && before.bestRounds > 0 ? Math.min(before.bestRounds, rounds) : rounds;
          if (written.bestRounds !== expectedBest) {
            return `${trialId}.bestRounds 应为 ${expectedBest}，实际 ${written.bestRounds}`;
          }
          if (!Number.isFinite(endgame.totalClears)) {
            return `totalClears=${endgame.totalClears} 不是有限数`;
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawBadBestRounds, "随机输入没走到坏 bestRounds —— F67 的 NaN 分支会空转").toBe(true);
  });
});
