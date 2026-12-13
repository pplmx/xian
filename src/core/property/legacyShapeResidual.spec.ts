/**
 * 历世归档 · 三张持久化表的元素修形（F26 / F27 / F28 属性化）
 *
 * ## 为什么把固定样例改写成属性
 *
 * 反例搜猎里分别用了 `lives: [null, {index:1}]`、`bonds: [null]`、
 * `petMoments: null` 三组最小坏档。本文件把「表里放什么」交给固定种子：
 * 空表、对象、数字、字符串、数组、缺字段 / 坏字段 / 半合法的混排都按随机长度生成，
 * 断言的不变量与手写样例相同：
 *
 * ```text
 *   修形后留下的每个元素都可消费；坏值丢掉、好值逐字段留下、不补造；
 *   历世页 / 行年 / 宿缘重逢 / 名号页的取数不抛。
 * ```
 *
 * ## 旧实现为什么红
 *
 * - **F26**：旧 `lives` 只判 `Array.isArray`，元素原样透传。`null` 让
 *   `[...lives].sort((a,b) => b.index - a.index)` 与 `lifeEpitaph` 抛错。
 * - **F27**：旧 `bonds` 同上；`bonds: [null]` 让 `destinedCandidate` 的
 *   `stageIndex(r.stage)` 与 BondDialog 的历世同行行抛错。
 * - **F28**：旧 `quests.sanitize()` 从不碰 `petMoments`。写成 `null` 后名号页
 *   `petMoments[def.id]` 与修仙录 `Object.entries(petMoments)` 抛错。
 *
 * ## 口径
 *
 * 修形只做「可消费」这一条底线：坏元素丢掉，好元素逐字段规整；没有记录不许补造。
 * 期望值按**修形函数的公开口径**从输入现算，不复述手写样例。
 */
import { describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { usePlayerStore } from "@/stores/player";
import { useQuestsStore } from "@/stores/quests";
import { buildLifeChronicle } from "@/ui/lifeChronicle";
import { lifeFootprint } from "@/ui/lifeFootprint";
import { lifeLinggenSpread } from "@/ui/lifeLinggenSpread";
import { lifePace } from "@/ui/lifePace";
import { lifeEpitaph } from "@/core/lifeEpitaph";
import { codexMomentText } from "@/ui/codexMoment";
import { destinedCandidate } from "@/core/daoluService";
import { DAOLU, ENDING_NAMES, STAGE_NAMES, STAGE_ORDER } from "@/data/daolu";
import { assertProperty, int, pick } from "@/test/propertyHarness";

const DAOLU_ID = DAOLU[0]!.id;
const STAGES = [...STAGE_ORDER];
const ENDINGS = Object.keys(ENDING_NAMES);
const PETS = ["pet_qingyu", "pet_huoque"];

function isLifeRecord(v: unknown): boolean {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const index = (v as { index?: unknown }).index;
  return typeof index === "number" && Number.isFinite(index) && index >= 1;
}

function isBondRecord(v: unknown): boolean {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const rec = v as { daoluId?: unknown; stage?: unknown; ending?: unknown };
  return (
    typeof rec.daoluId === "string" &&
    (STAGE_ORDER as readonly string[]).includes(rec.stage as string) &&
    typeof rec.ending === "string" &&
    Object.prototype.hasOwnProperty.call(ENDING_NAMES, rec.ending)
  );
}

/** 一份合法的 `LifeRecord`；字段随机化，避免只核对同一行 */
function goodLife(rng: () => number): Record<string, unknown> {
  return {
    index: int(rng, 1, 20),
    major: int(rng, 0, 20),
    realmLabel: pick(rng, ["凡人", "金丹老祖", "元婴大能", "化神真人"]),
    age: int(rng, 0, 500),
    themeId: rng() < 0.5 ? "lt_lishi" : null,
    themeResult: pick(rng, ["done", "unfinished", "broken", null] as const),
    insight: int(rng, 0, 300),
    trialId: null,
    at: int(rng, 0, 2_000_000_000_000),
    linggen: { gradeName: "凡灵根", roots: [{ element: "fire", aptitude: 50 }] },
  };
}

const LIFE_JUNK: unknown[] = [
  null,
  0,
  "先世",
  [],
  {},
  true,
  { index: 0 },
  { index: 1.5 },
  { index: Number.NaN },
  { index: Number.POSITIVE_INFINITY },
  { index: "2" },
  { index: 7, realmLabel: 123, themeId: {}, themeResult: "nope", age: "x" },
];

function genLives(rng: () => number): { lives: unknown[] } {
  const length = int(rng, 0, 7);
  const lives: unknown[] = [];
  for (let i = 0; i < length; i += 1) {
    lives.push(rng() < 0.45 ? goodLife(rng) : pick(rng, LIFE_JUNK));
  }
  return { lives: lives as unknown[] };
}

function shrinkLives(
  input: { lives: unknown[] },
  stillFails: (candidate: { lives: unknown[] }) => boolean,
) {
  const out: { lives: unknown[] }[] = [];
  for (let i = 0; i < input.lives.length; i += 1) {
    out.push({ lives: [...input.lives.slice(0, i), ...input.lives.slice(i + 1)] });
  }
  return out.filter((candidate) => stillFails(candidate));
}

function shrinkBonds(
  input: { bonds: unknown[] },
  stillFails: (candidate: { bonds: unknown[] }) => boolean,
) {
  const out: { bonds: unknown[] }[] = [];
  for (let i = 0; i < input.bonds.length; i += 1) {
    out.push({ bonds: [...input.bonds.slice(0, i), ...input.bonds.slice(i + 1)] });
  }
  return out.filter((candidate) => stillFails(candidate));
}

function bonusBond(rng: () => number): Record<string, unknown> {
  return {
    daoluId: rng() < 0.5 ? DAOLU_ID : pick(rng, DAOLU).id,
    name: pick(rng, ["青霓", "赵燕", "木烟", ""]),
    stage: pick(rng, STAGES),
    ending: pick(rng, ENDINGS),
    shared: int(rng, 0, 30),
  };
}

const BOND_JUNK: unknown[] = [
  null,
  0,
  "同行",
  [],
  {},
  { daoluId: 42, stage: "pledged", ending: "perished", shared: 1 },
  { daoluId: DAOLU_ID, stage: "nope", ending: "perished", shared: 1 },
  { daoluId: DAOLU_ID, stage: "pledged", ending: "nope", shared: 1 },
  { daoluId: DAOLU_ID, stage: "pledged", ending: "perished", shared: Number.NaN },
];

function genBonds(rng: () => number): { bonds: unknown[] } {
  const length = int(rng, 0, 6);
  const bonds: unknown[] = [];
  for (let i = 0; i < length; i += 1) {
    bonds.push(rng() < 0.5 ? bonusBond(rng) : pick(rng, BOND_JUNK));
  }
  return { bonds };
}

type Moment = { life: number; age: number };

/** 与 `quests.sanitize` 的 petMoments 口径同一份判据：只看对象里的 life */
function keptMoment(v: unknown): Moment | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const raw = v as { life?: unknown; age?: unknown };
  const life = typeof raw.life === "number" && Number.isFinite(raw.life) ? raw.life : 0;
  const age = typeof raw.age === "number" && Number.isFinite(raw.age) ? raw.age : 0;
  if (life < 1) return null;
  return { life: Math.floor(life), age: Math.floor(age) };
}

interface MomentCase {
  companions: string[];
  raw: unknown;
}

function genMoments(rng: () => number): MomentCase {
  const companions = PETS.filter(() => rng() < 0.7);
  const variant = int(rng, 0, 5);
  if (variant === 0) return { companions, raw: null };
  if (variant === 1) return { companions, raw: pick(rng, [42, "x", true]) };
  if (variant === 2) return { companions, raw: [] };
  const raw: Record<string, unknown> = {};
  for (const id of PETS) {
    const roll = int(rng, 0, 7);
    if (roll === 0) raw[id] = null;
    else if (roll === 1) raw[id] = {};
    else if (roll === 2) raw[id] = { life: 0, age: 9 };
    else if (roll === 3) raw[id] = { life: "3", age: "4" };
    else if (roll === 4) raw[id] = { life: Number.NaN, age: 1 };
    else raw[id] = { life: int(rng, 1, 5), age: int(rng, 0, 80) };
  }
  raw["pet_unknown"] = { life: 2, age: 3 };
  return { companions, raw };
}

describe("历世归档 · 坏形状修形后可消费、不补造", () => {
  it("F26 · 任意元素的 lives：留下的都是可排序、可回照的对象，好记录逐字段保留", () => {
    let sawJunk = false;
    expect(() =>
      assertProperty<{ lives: unknown[] }>({
        name: "player.sanitize lives 元素修形",
        seed: 0x26f26,
        runs: 40,
        gen: genLives,
        shrink: shrinkLives,
        check: ({ lives }) => {
          if (lives.some((v) => !isLifeRecord(v))) sawJunk = true;
          setActivePinia(createPinia());
          const player = usePlayerStore();
          player.reincarnation.lives = lives as never;
          player.sanitize();

          const kept = player.reincarnation.lives;
          const expectedIndexes = lives
            .filter(isLifeRecord)
            .map((v) => Math.floor((v as { index: number }).index));
          if (kept.length !== expectedIndexes.length) {
            return (
              `修形留下 ${kept.length} 条，可消费的输入是 ${expectedIndexes.length} 条 —— ` +
              `坏元素没有被丢光或好元素被误删`
            );
          }

          let surfaces: string | null = null;
          try {
            const rows = [...kept].sort((a, b) => b.index - a.index);
            for (const record of rows) {
              if (!record || typeof record !== "object" || Array.isArray(record)) {
                surfaces = "历世履历里留下了一个不是对象的元素";
                break;
              }
              if (!Number.isInteger(record.index) || record.index < 1) {
                surfaces = `修形后的世序不是正整数：${String(record.index)}`;
                break;
              }
              if (lifeEpitaph(record) === undefined) {
                surfaces = "lifeEpitaph 读不出";
                break;
              }
            }
            lifeFootprint(kept);
            lifePace(kept);
            lifeLinggenSpread(kept);
            buildLifeChronicle({
              collectionMoments: {},
              titleMoments: {},
              petMoments: {},
              lives: kept,
              lifeNow: 2,
            });
          } catch (e) {
            surfaces = `历世页取数抛错 —— ${(e as Error).message}`;
          }
          if (surfaces) return surfaces;

          const expected = [...expectedIndexes].sort((a, b) => a - b);
          const actual = kept.map((l) => l.index).sort((a, b) => a - b);
          if (JSON.stringify(actual) !== JSON.stringify(expected)) {
            return `留下的世序 ${JSON.stringify(actual)} 与输入里可消费的 ${JSON.stringify(expected)} 不同`;
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawJunk, "随机输入没有一次坏元素 —— F26 的修形分支会空转").toBe(true);
  });

  it("F27 · 任意元素的 bonds：只留阶段/结局/人名可读的记录，宿缘重逢不抛", () => {
    let sawJunk = false;
    expect(() =>
      assertProperty<{ bonds: unknown[] }>({
        name: "player.sanitize bonds 元素修形",
        seed: 0x27f27,
        runs: 40,
        gen: genBonds,
        shrink: shrinkBonds,
        check: ({ bonds }) => {
          if (bonds.some((v) => !isBondRecord(v))) sawJunk = true;
          setActivePinia(createPinia());
          const player = usePlayerStore();
          player.reincarnation.bonds = bonds as never;
          player.sanitize();

          const kept = player.reincarnation.bonds;
          if (!Array.isArray(kept)) return "修形后的 bonds 不是数组";
          const expected = bonds.filter(isBondRecord).length;
          if (kept.length !== expected) {
            return `修形留下 ${kept.length} 条，可消费的输入是 ${expected} 条`;
          }

          let surfaces: string | null = null;
          try {
            for (const bond of kept) {
              if (!bond || typeof bond !== "object" || Array.isArray(bond)) {
                surfaces = "历世同行里留下了一个不是对象的元素";
                break;
              }
              if (!STAGE_NAMES[bond.stage]) {
                surfaces = `未知的历世同行阶段：${String(bond.stage)}`;
                break;
              }
              if (!ENDING_NAMES[bond.ending]) {
                surfaces = `未知的历世同行结局：${String(bond.ending)}`;
                break;
              }
              if (typeof bond.name !== "string" || !Number.isFinite(bond.shared)) {
                surfaces = "历世同行的 name / shared 读不出";
                break;
              }
            }
            for (const terrain of ["mountain", "forest"]) {
              destinedCandidate(kept, [terrain], 6);
            }
          } catch (e) {
            surfaces = `宿缘重逢 / 同行行取数抛错 —— ${(e as Error).message}`;
          }
          if (surfaces) return surfaces;

          const expectedKeys = bonds.filter(isBondRecord).map((v) => {
            const rec = v as { daoluId: string; stage: string; ending: string };
            return `${rec.daoluId}|${rec.stage}|${rec.ending}`;
          });
          const actualKeys = kept.map((b) => `${b.daoluId}|${b.stage}|${b.ending}`);
          if (JSON.stringify(actualKeys) !== JSON.stringify(expectedKeys)) {
            return `留下的同行记录与输入里可消费的不同：${JSON.stringify(actualKeys)}`;
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawJunk, "随机输入没有一次坏元素 —— F27 的修形分支会空转").toBe(true);
  });

  it("F28 · 任意形状的 petMoments：修成可索引对象，不补造，名号页/行年不抛", () => {
    let sawBadShape = false;
    expect(() =>
      assertProperty<MomentCase>({
        name: "quests.sanitize petMoments 修形",
        seed: 0x28f28,
        runs: 40,
        gen: genMoments,
        check: ({ companions, raw }) => {
          if (!raw || typeof raw !== "object" || Array.isArray(raw)) sawBadShape = true;
          setActivePinia(createPinia());
          const quests = useQuestsStore();
          quests.petCompanions = [...companions];
          quests.petMoments = raw as never;
          quests.sanitize();

          const moments = quests.petMoments;
          if (!moments || typeof moments !== "object" || Array.isArray(moments)) {
            return `petMoments 修形后不是可索引对象（实际 ${JSON.stringify(moments)}）`;
          }

          const source = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
          const expected: Record<string, Moment> = {};
          for (const id of companions) {
            const moment = keptMoment((source as Record<string, unknown>)[id]);
            if (moment) expected[id] = moment;
          }
          if (JSON.stringify(moments) !== JSON.stringify(expected)) {
            return (
              `修形结果 ${JSON.stringify(moments)} 与「只留 companion 且 life≥1」的 ` +
              `${JSON.stringify(expected)} 不同 —— 可能补造了时刻或没清掉坏值`
            );
          }
          if (Object.prototype.hasOwnProperty.call(moments, "pet_unknown")) {
            return "给不在 companion 表里的灵兽补造了时刻";
          }

          let surfaces: string | null = null;
          try {
            for (const id of companions) codexMomentText(moments[id]);
            buildLifeChronicle({
              collectionMoments: {},
              titleMoments: {},
              petMoments: moments,
              lives: [],
              lifeNow: 1,
            });
          } catch (e) {
            surfaces = `名号页 / 行年取数抛错 —— ${(e as Error).message}`;
          }
          if (surfaces) return surfaces;
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawBadShape, "随机输入没有一次非对象 petMoments —— F28 的 null/数组分支会空转").toBe(
      true,
    );
  });
});
