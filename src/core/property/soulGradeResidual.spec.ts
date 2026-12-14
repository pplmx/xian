/**
 * 器魂 · 坏档里缺 `grade` / 非数 `grade` / 非字符串 `fromName`（F52 属性化）
 *
 * ## 为什么把固定样例改写成属性
 *
 * 反例搜猎（`src/core/fuzz/artifactSoulSaveFuzz.spec.ts`）已经用一组手挑的
 * `souls[*]` 钉过「缺 grade 让器魂页抛错」。本文件补的是「换任意一组器魂形状，
 * 修形后的每一个元素都可消费」这一层：坏值、缺字段、半合法混排按固定种子生成，
 * 期望值按 `stores/endgame.ts` 修形的公开口径从输入现算，不重复手写样例。
 *
 * ## 旧实现为什么红
 *
 * 旧 `endgame.sanitize()` 对器魂只筛 `typeof uid === "string"`：
 *
 * ```text
 *   souls[*].grade 缺失 / 字符串 / NaN  → 原样保留
 *   souls[*].fromName 非字符串          → 原样保留
 * ```
 *
 * 而 `soulGradeDef(grade)` 先 `Math.min/max` 再下标取表 —— NaN 穿过两道钳制后
 * 得到 `SOUL_GRADES[NaN] === undefined`，于是 `soulName()` / `soulMods()` /
 * `soulOverview()` 读 `.name` / `.mult` 时抛 TypeError。本属性的随机输入里，
 * 只要有一枚器魂缺 grade（生成器保证会走到），旧实现就在消费侧抛错。
 *
 * ## 口径
 *
 * 修形只要求「留下的元素可消费、合法字段不丢、坏值不补造」：
 * `grade → 0..5 的有限整数`、`fromName → string`；`type` 认不得也保留
 * （`soulName` / `soulModsFor` 对未知类型有兜底，删掉等于没收玩家已凝的形意）。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { useEndgameStore } from "@/stores/endgame";
import { SOUL_GRADES, SOUL_TYPES, soulMods, soulName, type SoulInstance } from "@/data/souls";
import { soulOverview } from "@/core/soulOverview";
import { asNonNegInt } from "@/utils/saveShape";
import { assertProperty, int, pick } from "@/test/propertyHarness";

interface SoulCase {
  souls: unknown[];
  equipped: unknown[];
}

const KNOWN_TYPES: string[] = SOUL_TYPES.map((t) => t.id);
const TYPE_VALUES: unknown[] = [...KNOWN_TYPES, "bogus_type", 42, null, undefined];
const FROM_NAME_VALUES: unknown[] = ["玄铁重剑", "", 42, null, {}, ["剑"], undefined];
/** 一半合法、一半坏形状 —— 坏形状里必须覆盖缺省与 NaN，那正是旧实现的红点 */
const GRADE_VALUES: unknown[] = [
  0,
  1,
  2,
  3,
  4,
  5,
  undefined,
  null,
  "3",
  {},
  [],
  NaN,
  Infinity,
  -Infinity,
  -4,
  2.7,
  1e9,
];

function genSoul(rng: () => number, index: number): unknown {
  const roll = rng();
  if (roll < 0.12) return pick(rng, [null, 0, "魂", [], true] as const);
  const uid = rng() < 0.85 ? `s${index}` : pick(rng, [42, null, undefined, {}] as const);
  const type = pick(rng, TYPE_VALUES);
  const grade = pick(rng, GRADE_VALUES);
  const fromName = pick(rng, FROM_NAME_VALUES);
  return { uid, type, grade, fromName };
}

/** 修形口径：`asNonNegInt` 后夹到器魂阶表上限 */
function expectedGrade(raw: unknown): number {
  return Math.min(SOUL_GRADES.length - 1, asNonNegInt(raw, 0));
}

function isKeptSoul(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && typeof (v as { uid?: unknown }).uid === "string";
}

beforeEach(() => {
  setActivePinia(createPinia());
});

describe("器魂 · 坏档元素修形", () => {
  it("任意坏形状：修形后每枚器魂的 grade/fromName 都可消费，消费侧不抛不 NaN（旧实现：原样透传）", () => {
    let sawUnsafeGrade = false;
    let sawBadFromName = false;
    let sawUnknownType = false;
    let sawGhostEquipped = false;

    expect(() =>
      assertProperty<SoulCase>({
        name: "endgame.sanitize 器魂元素形",
        seed: 0x52a0_1e5,
        runs: 40,
        gen: (rng) => {
          setActivePinia(createPinia());
          const count = int(rng, 1, 4);
          const souls = Array.from({ length: count }, (_, i) => genSoul(rng, i));
          const uids = souls.filter(isKeptSoul).map((s) => String((s as { uid: unknown }).uid));
          const equipped = uids.filter(() => rng() < 0.6);
          if (rng() < 0.4) equipped.push(pick(rng, ["ghost", 42, null] as const) as string);
          return { souls, equipped };
        },
        check: ({ souls, equipped }) => {
          const endgame = useEndgameStore();
          (endgame as unknown as { souls: unknown }).souls = souls;
          (endgame as unknown as { equippedSouls: unknown }).equippedSouls = equipped;
          endgame.sanitize();

          const kept = souls.filter(isKeptSoul);
          if (kept.length !== endgame.soulList.length) {
            return `留下的器魂数不对：输入 ${kept.length} 枚可消费，修形后 ${endgame.soulList.length} 枚`;
          }

          for (let i = 0; i < kept.length; i += 1) {
            const raw = kept[i]!;
            const got = endgame.soulList[i]!;
            const rawGrade = raw.grade;
            if (rawGrade !== expectedGrade(rawGrade)) sawUnsafeGrade = true;
            if (typeof raw.fromName !== "string") sawBadFromName = true;
            if (typeof raw.type === "string" && !KNOWN_TYPES.includes(raw.type))
              sawUnknownType = true;

            if (got.uid !== raw.uid) {
              return `第 ${i} 枚器魂的 uid 被改了：${String(raw.uid)} → ${String(got.uid)}`;
            }
            if (!Number.isInteger(got.grade) || got.grade < 0 || got.grade >= SOUL_GRADES.length) {
              return `第 ${i} 枚器魂（grade=${String(rawGrade)}）修形后仍是 ${String(got.grade)} —— 阶表取到 undefined`;
            }
            if (got.grade !== expectedGrade(rawGrade)) {
              return `第 ${i} 枚器魂 grade=${String(rawGrade)} 应修成 ${expectedGrade(rawGrade)}，实际 ${got.grade}`;
            }
            if (typeof got.fromName !== "string") {
              return `第 ${i} 枚器魂 fromName 不是字符串（${typeof got.fromName}）`;
            }
            if (got.fromName !== (typeof raw.fromName === "string" ? raw.fromName : "")) {
              return `第 ${i} 枚器魂 fromName 应规整成 ${JSON.stringify(typeof raw.fromName === "string" ? raw.fromName : "")}，实际 ${JSON.stringify(got.fromName)}`;
            }
            if (got.type !== raw.type) {
              return `第 ${i} 枚器魂的 type 被改了：${String(raw.type)} → ${String(got.type)} —— 未知类型原本保留`;
            }

            try {
              const name = soulName(got);
              if (typeof name !== "string" || name.includes("undefined") || name.includes("NaN")) {
                return `第 ${i} 枚器魂的器名读成 ${name}`;
              }
              const mods = soulMods(got);
              const bad = Object.entries(mods).filter(([, v]) => !Number.isFinite(v));
              if (bad.length > 0) return `第 ${i} 枚器魂的词条不是有限数：${JSON.stringify(bad)}`;
            } catch (error) {
              return (
                `第 ${i} 枚器魂（grade=${String(rawGrade)}）在消费侧抛错：` +
                `${error instanceof Error ? error.message : String(error)}`
              );
            }
          }

          const mods = endgame.soulMods as unknown as Record<string, number | undefined>;
          const badMods = Object.entries(mods).filter(
            ([, v]) => v !== undefined && !Number.isFinite(v),
          );
          if (badMods.length > 0) {
            return `天界器魂合计出现非有限值：${JSON.stringify(badMods)}`;
          }

          try {
            const overview = soulOverview({
              activeSouls: endgame.activeSouls,
              soulList: endgame.soulList,
              items: [],
              equippedUids: new Set<string>(),
              daoSource: 0,
            });
            if (!Number.isFinite(overview.totalDepth)) {
              return `器魂页卷首总账是 ${overview.totalDepth}`;
            }
          } catch (error) {
            return `器魂页卷首在坏档上抛错：${error instanceof Error ? error.message : String(error)}`;
          }

          if (equipped.some((id) => typeof id === "string" && !kept.some((s) => s.uid === id))) {
            sawGhostEquipped = true;
          }

          // 修形幂等：同一份坏档再跑一次，读数不许变（只清坏值，不补造记录）
          const before = JSON.stringify(endgame.soulList);
          endgame.sanitize();
          if (JSON.stringify(endgame.soulList) !== before) {
            return "器魂修形不是幂等的 —— 第二次 sanitize 改动了同一份输入";
          }
          return null;
        },
        shrink: (c, stillFails) => {
          const out: SoulCase[] = [];
          for (let i = c.souls.length - 1; i >= 0; i -= 1) {
            const next = { ...c, souls: c.souls.filter((_, j) => j !== i) };
            if (stillFails(next)) out.push(next);
          }
          const simplified = c.souls.map((s) =>
            s && typeof s === "object"
              ? {
                  ...(s as Record<string, unknown>),
                  grade: undefined,
                  fromName: 42,
                  type: "fengmang",
                }
              : s,
          );
          for (const next of [
            { ...c, souls: simplified },
            { ...c, equipped: [] as unknown[] },
          ]) {
            if (stillFails(next)) out.push(next);
          }
          return out;
        },
      }),
    ).not.toThrow();

    expect(sawUnsafeGrade, "随机输入没有一枚坏 grade —— 旧实现的红点没被走到").toBe(true);
    expect(sawBadFromName, "随机输入没有一枚非字符串 fromName —— 修形分支空转").toBe(true);
    expect(sawUnknownType, "随机输入没有一枚未知 type —— 「保留形意」的分支空转").toBe(true);
    expect(sawGhostEquipped, "随机输入没有一次悬空 equippedSouls —— 幽灵槽分支空转").toBe(true);
  });

  it("消费侧不读坏值：合法 0..5 阶逐位不变，未知类型仍能读出器名（守形，不补造）", () => {
    const endgame = useEndgameStore();
    const valid: SoulInstance[] = [
      { uid: "a", type: "fengmang", grade: 5, fromName: "玄铁重剑" },
      { uid: "b", type: "muze", grade: 0, fromName: "" },
      { uid: "c", type: "bogus_type" as SoulInstance["type"], grade: 2, fromName: "无相念珠" },
    ];
    endgame.souls = valid;
    endgame.sanitize();
    expect(endgame.soulList, "合法器魂过修形后不该被改动").toEqual(valid);
    expect(soulName(valid[2]!), "未知类型也要读得出器名，而不是 undefined").toBe("凝实·器魂");
  });
});
