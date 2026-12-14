/**
 * 修炼进度 · 钻研余数、转世世数与境界号的三道域（F65 / F66 / F68 属性化）
 *
 * ## 历史缺陷（commit 152de767 的 F63–F68 一批）
 *
 * - **F65** `lore.studyFrac` 从前只挡非有限值。负值让藏经阁永远攒不到 0.001、
 *   整门钻研停摆（实测 1h 后仍 -999999999.75）；`1e9` 让下一拍直接把一张
 *   0.5 掌握的丹方喂满。修成与洞府 `frac` 同口径的 `[0,1)`。
 * - **F66** `reincarnation.count = 1e308` 过修形后原样保留，`insightOnLoad`
 *   按 `count × 14` 折出 Infinity，宿慧阶段与资质地板读数失真。修成
 *   有限非负整数并夹到 `MAX_REINCARNATION_COUNT = 1000`。
 * - **F68** `player.sanitize` 对 major/sub 只判有限与下界、没取整。
 *   `major:0.5` 过修形后 `realmDef(0.5)` 取到 undefined，`realm` / `realmName` /
 *   `subName` / `expReq` / `finalStats` / `celestialStats` 在渲染期整片抛
 *   TypeError。修成先 `Math.floor` 再夹 `[0, MAX_MAJOR]` / `[0, SUB_LEVELS-1]`。
 *
 * ## 旧实现为什么红
 *
 * ```text
 *   F65  负 studyFrac 修形后仍为负 → 第一条断言（0 ≤ f < 1）当场红；
 *        1e9 修形后仍 ≥1 → 同一条红。
 *   F66  count=1e308 修形后仍非整数/越上限 → 「有限非负整数且 ≤ 1000」红；
 *        `count × 14` 仍为 Infinity → 宿慧读数断言红。
 *   F68  0.5 修形后仍是 0.5 → 「整数」红；旧实现下访问 `player.realm` /
 *        `realmName` / `finalStats` 抛 TypeError → 消费侧断言红。
 * ```
 *
 * ## 口径
 *
 * 三个属性的期望值都按**修形函数的公开口径**从输入现算，不抄 store 的中间值：
 *
 * ```text
 *   钻研余数   finite 且 > 0 → raw % 1；其余 → 0
 *   世数       finite → min(1000, max(0, floor(raw)))；其余 → 0
 *   境界号     finite → min(MAX_MAJOR, max(0, floor(raw)))；其余 → 0
 * ```
 *
 * `MAX_REINCARNATION_COUNT` 没有导出（`stores/player.ts:112`），这里按该常量
 * 的注释断言 1000；若以后上限调整，这条断言与 store 会一起红，是该回来改的
 * 唯一一处。失败时装置给出种子与最小反例。
 */
import { describe, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { usePlayerStore } from "@/stores/player";
import { useLoreStore } from "@/stores/lore";
import { useDongfuStore } from "@/stores/dongfu";
import { studyTick } from "@/core/loreService";
import { SUB_LEVELS } from "@/data/constants";
import { MAX_MAJOR } from "@/data/realms";
import { assertProperty, int, pick } from "@/test/propertyHarness";

/** F66 的上限；与 stores/player.ts 的 MAX_REINCARNATION_COUNT 同值 */
const MAX_REINCARNATION_COUNT = 1000;

const BAD_NUMBERS: readonly unknown[] = [
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
  1e308,
  -1e308,
  "7",
  "x",
  null,
  undefined,
  {},
  [],
  true,
];

/** 一半合法值、一半坏值 —— 合法值用来防「一律归零」的假绿 */
function rawFraction(rng: () => number): unknown {
  if (rng() < 0.35) return int(rng, 0, 999) / 1000; // [0, 0.999]
  if (rng() < 0.55) return -int(rng, 1, 1_000_000) + rng(); // 负值
  if (rng() < 0.75) return 1 + int(rng, 0, 999) / 1000; // ≥1
  return pick(rng, BAD_NUMBERS);
}

function rawCount(rng: () => number): unknown {
  if (rng() < 0.35) return int(rng, 0, 20);
  if (rng() < 0.6) return int(rng, 1001, 1_000_000);
  if (rng() < 0.75) return int(rng, 1, 20) + 0.5; // 小数
  return pick(rng, BAD_NUMBERS);
}

function rawMajor(rng: () => number): unknown {
  const roll = rng();
  if (roll < 0.3) return int(rng, 0, MAX_MAJOR);
  if (roll < 0.55) return int(rng, 0, MAX_MAJOR) + 0.5;
  if (roll < 0.7) return -int(rng, 1, 1_000_000) + rng();
  return pick(rng, BAD_NUMBERS);
}

function rawSub(rng: () => number): unknown {
  const roll = rng();
  if (roll < 0.3) return int(rng, 0, SUB_LEVELS - 1);
  if (roll < 0.55) return int(rng, 0, SUB_LEVELS - 1) + 0.25;
  if (roll < 0.7) return -int(rng, 1, 1_000_000) + rng();
  return pick(rng, BAD_NUMBERS);
}

/** 修形站对钻研余数的公开口径 */
function expectedStudyFrac(raw: unknown): number {
  return typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? raw % 1 : 0;
}

/** 修形站对世数的公开口径 */
function expectedCount(raw: unknown): number {
  return typeof raw === "number" && Number.isFinite(raw)
    ? Math.min(MAX_REINCARNATION_COUNT, Math.max(0, Math.floor(raw)))
    : 0;
}

/** 修形站对境界号的公开口径 */
function expectedMajor(raw: unknown): number {
  return typeof raw === "number" && Number.isFinite(raw)
    ? Math.min(MAX_MAJOR, Math.max(0, Math.floor(raw)))
    : 0;
}

/** F65 收缩：把余数试成更小的负数 / 0 / 1 附近 */
function shrinkFraction(
  _input: { raw: unknown },
  stillFails: (candidate: { raw: unknown }) => boolean,
): { raw: unknown }[] {
  return [-1, -0.5, 0, 1, 1.5, 1e9, Number.NaN, Number.POSITIVE_INFINITY]
    .map((raw) => ({ raw }))
    .filter(stillFails);
}

/** F66 收缩：世数先试小整数，再试越界 / 小数 / 非有限 */
function shrinkCount(
  _input: { raw: unknown },
  stillFails: (candidate: { raw: unknown }) => boolean,
): { raw: unknown }[] {
  return [0, 1, -1, 1.5, MAX_REINCARNATION_COUNT, MAX_REINCARNATION_COUNT + 1, 1e308, Number.NaN]
    .map((raw) => ({ raw }))
    .filter(stillFails);
}

/** F68 收缩：major / sub 各自往边界与坏值试一遍 */
function shrinkRealm(
  input: { major: unknown; sub: unknown },
  stillFails: (candidate: { major: unknown; sub: unknown }) => boolean,
): { major: unknown; sub: unknown }[] {
  const candidates: { major: unknown; sub: unknown }[] = [
    { major: 0, sub: 0 },
    { major: 0.5, sub: 0 },
    { major: -1, sub: 0 },
    { major: MAX_MAJOR + 1, sub: 0 },
    { major: Number.NaN, sub: 0 },
    { major: input.major, sub: 0.5 },
    { major: input.major, sub: -1 },
    { major: input.major, sub: SUB_LEVELS },
    { major: input.major, sub: Number.NaN },
  ];
  return candidates.filter(stillFails);
}

describe("修炼进度修形 · 钻研余数 / 世数 / 境界号", () => {
  it("F65 · 任意坏值：studyFrac 修成 [0,1)，非有限/负值归零、≥1 取小数部分", () => {
    let sawNegative = false;
    let sawOverOne = false;
    expect(() =>
      assertProperty<{ raw: unknown }>({
        name: "lore.sanitize studyFrac 域",
        seed: 0x65f65,
        runs: 48,
        gen: (rng) => ({ raw: rawFraction(rng) }),
        shrink: shrinkFraction,
        check: ({ raw }) => {
          if (typeof raw === "number" && raw < 0) sawNegative = true;
          if (typeof raw === "number" && Number.isFinite(raw) && raw >= 1) sawOverOne = true;

          resetPinia();
          const lore = useLoreStore();
          lore.studyFrac = raw as never;
          try {
            lore.sanitize();
          } catch (e) {
            return `lore.sanitize 对坏钻研余数抛错 —— ${(e as Error).message}`;
          }
          const fixed = lore.studyFrac;
          if (typeof fixed !== "number" || !Number.isFinite(fixed)) {
            return `studyFrac=${String(raw)} 修形后为 ${String(fixed)}`;
          }
          if (fixed < 0 || fixed >= 1) {
            return `studyFrac=${String(raw)} 修形后不在 [0,1)：${fixed}`;
          }
          const expected = expectedStudyFrac(raw);
          if (Math.abs(fixed - expected) > 1e-12) {
            return `studyFrac=${String(raw)} 修形后 ${fixed}，按公开口径应为 ${expected}`;
          }

          // 二次修形不许再动 —— 修形站是幂等的
          lore.sanitize();
          if (Math.abs(lore.studyFrac - fixed) > 1e-12) {
            return `二次修形把 studyFrac 从 ${fixed} 改成 ${lore.studyFrac}`;
          }

          // 消费侧：藏经阁有等级时，一拍只加这一拍的钻研量，不许把负余数背下去
          const dongfu = useDongfuStore();
          dongfu.levels = { ...dongfu.levels, library: 1 };
          try {
            studyTick(3600);
          } catch (e) {
            return `studyTick 抛错 —— ${(e as Error).message}`;
          }
          const afterTick = lore.studyFrac;
          if (!Number.isFinite(afterTick) || afterTick < -1e-9 || afterTick > 1 + 1e-9) {
            return `studyTick 后 studyFrac=${afterTick} 越出 [0,1]`;
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawNegative, "随机输入没走到负钻研余数 —— F65 的停摆分支会空转").toBe(true);
    expect(sawOverOne, "随机输入没走到 ≥1 的钻研余数 —— F65 的喂满分支会空转").toBe(true);
  });

  it("F66 · 任意坏值：reincarnation.count 是 0..1000 的整数，宿慧读数有限", () => {
    let sawHuge = false;
    expect(() =>
      assertProperty<{ raw: unknown }>({
        name: "player.sanitize reincarnation.count 上限",
        seed: 0x66f66,
        runs: 40,
        gen: (rng) => ({ raw: rawCount(rng) }),
        shrink: shrinkCount,
        check: ({ raw }) => {
          if (typeof raw === "number" && Number.isFinite(raw) && raw > MAX_REINCARNATION_COUNT) {
            sawHuge = true;
          }
          resetPinia();
          const player = usePlayerStore();
          player.reincarnation = { ...player.reincarnation, count: raw as never };
          try {
            player.sanitize();
          } catch (e) {
            return `player.sanitize 对坏世数抛错 —— ${(e as Error).message}`;
          }
          const fixed = player.reincarnation.count;
          const expected = expectedCount(raw);
          if (!Number.isInteger(fixed) || fixed < 0 || fixed > MAX_REINCARNATION_COUNT) {
            return `count=${String(raw)} 修形后为 ${fixed} —— 应为 0..${MAX_REINCARNATION_COUNT} 的整数`;
          }
          if (fixed !== expected) {
            return `count=${String(raw)} 修形后 ${fixed}，按公开口径应为 ${expected}`;
          }
          if (!Number.isFinite(player.reincarnation.insight)) {
            return `count=${fixed} 时 insight=${player.reincarnation.insight} —— 宿慧读数必须有限`;
          }
          if (!Number.isFinite(fixed * 14)) {
            return `count=${fixed} 时 count×14 溢出 —— 旧实现 1e308 的路径`;
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawHuge, "随机输入没走到超过上限的世数 —— F66 的 Infinity 分支会空转").toBe(true);
  });

  it("F68 · 任意坏值：major/sub 为域内整数，六处境界 computed 不抛", () => {
    let sawFraction = false;
    expect(() =>
      assertProperty<{ major: unknown; sub: unknown }>({
        name: "player.sanitize major/sub 取整与夹取",
        seed: 0x68f68,
        runs: 48,
        gen: (rng) => ({ major: rawMajor(rng), sub: rawSub(rng) }),
        shrink: shrinkRealm,
        check: ({ major, sub }) => {
          if (typeof major === "number" && !Number.isInteger(major)) sawFraction = true;
          resetPinia();
          const player = usePlayerStore();
          player.major = major as never;
          player.sub = sub as never;
          try {
            player.sanitize();
          } catch (e) {
            return `player.sanitize 对坏境界号抛错 —— ${(e as Error).message}`;
          }
          const fixedMajor = player.major;
          const fixedSub = player.sub;
          if (!Number.isInteger(fixedMajor) || fixedMajor < 0 || fixedMajor > MAX_MAJOR) {
            return `major=${String(major)} 修形后为 ${fixedMajor} —— 应为 0..${MAX_MAJOR} 的整数`;
          }
          if (!Number.isInteger(fixedSub) || fixedSub < 0 || fixedSub >= SUB_LEVELS) {
            return `sub=${String(sub)} 修形后为 ${fixedSub} —— 应为 0..${SUB_LEVELS - 1} 的整数`;
          }
          if (fixedMajor !== expectedMajor(major)) {
            return `major=${String(major)} 修形后 ${fixedMajor}，按公开口径应为 ${expectedMajor(major)}`;
          }
          if (fixedSub !== expectedSub(sub)) {
            return `sub=${String(sub)} 修形后 ${fixedSub}，按公开口径应为 ${expectedSub(sub)}`;
          }
          try {
            const realm = player.realm;
            const realmName = player.realmName;
            const subName = player.subName;
            const expReq = player.expReq;
            const finalStats = player.finalStats;
            const celestialStats = player.celestialStats;
            const qiCapValue = player.qiCapValue;
            if (!realm || typeof realm.name !== "string") return "realm.name 读不出来";
            if (typeof realmName !== "string" || !realmName.includes("·")) {
              return `realmName=${String(realmName)} 不是「境界·层」`;
            }
            if (typeof subName !== "string" || !subName) return "subName 读不出来";
            if (!expReq || !Number.isFinite(expReq.m) || !Number.isFinite(expReq.e)) {
              return "expReq 不是可读的 GNum";
            }
            if (!finalStats || typeof finalStats !== "object") return "finalStats 读不出来";
            if (!celestialStats || typeof celestialStats !== "object") {
              return "celestialStats 读不出来";
            }
            if (!Number.isFinite(qiCapValue)) return `qiCapValue=${String(qiCapValue)} 不是有限数`;
          } catch (e) {
            return `境界 computed 在 major=${fixedMajor}/sub=${fixedSub} 时抛错 —— ${(e as Error).message}`;
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawFraction, "随机输入没走到小数境界号 —— F68 的取整分支会空转").toBe(true);
  });
});

/** 修形站对 sub 的公开口径 */
function expectedSub(raw: unknown): number {
  return typeof raw === "number" && Number.isFinite(raw)
    ? Math.min(SUB_LEVELS - 1, Math.max(0, Math.floor(raw)))
    : 0;
}
