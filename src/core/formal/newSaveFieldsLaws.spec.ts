/**
 * 形式化验证 · 新增落盘字段的修形域、同期换期幂等与父版本差分（NF 组，F85 / F86 / B92）
 *
 * ## 由来与分工
 *
 * fuzz31（`src/core/fuzz/newSaveFieldsFuzz.spec.ts`）在新增的三处落盘字段上搜出并修复了
 * 三条缺陷（F85 / F86）与一条边界收紧（B92）：
 *
 * ```text
 *   F85  stores/quests.ts 的 rolloverDaily 无条件把 doneTiers 置 {}：同一期（库原样返回
 *        上一期账）调用也会清掉已成行的达成层级，done 仍在而 doneTiers 丢了。
 *   F86  stores/player.ts 的 insightOnSave 以 `marker === true` 判已决：非布尔坏标记
 *        （1 / "true" / {} / [] / null / 0 …）被当成未决旧档，insight 为 0 / 缺栏时
 *        凭空补出 count×14 宿慧。
 *   B92  stores/quests.ts 的 doneTiers 修形只筛 `> 0`：小数 1.5 / 0.5 与越界 1e308
 *        原样进档，已成行文案出现「灵石 33.1」或指数套指数的读数。
 * ```
 *
 * fuzz31 给的是定向回归与旧实现注入；本文件把它们扩成**显式命题 + 有限定义域全枚举 +
 * 父版本判据差分**，并把 `doneTiers` / `insightSettled` / `heritageUses` 三处落盘字段
 * 与整条 `sanitizeOfflineInputs()` 的不动点收进正式清单。与既有 formal 组的分工：
 *
 * ```text
 *   SF-8/SF-9   heritageUses 在 F71–F74 时代的形状闭合（字符串数字兼容、上限 3/1、
 *               未知 id 丢弃、二次修形不动点）
 *   BR-5        insight 一次性迁移（B55 的 `insightSettled` 标记：首修落 true、
 *               二次加载不再补账）
 *   DR-4/DR-5   日课先换期与每期独立（仓库库的 rollover 幂等与跨零点基准快照）
 *   本组        F85 同期换期对 doneTiers 的保留条件、F86 标记四态（缺 / false / true /
 *               非布尔坏值）与坏 raw 的落域、B92 的 floor + (0,20] 夹取、
 *               heritageUses 更细的 Number 语义与整链不动点，以及三条父版本差分
 * ```
 *
 * ## 判据（NF-1~NF-10）
 *
 * ```text
 *   NF-1  F85 同期幂等：`rolloverDaily(period = daily.date)` 在同一期下是空操作。
 *         良形域（`doneTiers` 键 ⊆ `done`，即 sanitize 的后置条件）上 `date` / `base` /
 *         `done` / `doneTiers` 四字段逐字保留；`done` 非空时任何输入都保留 `doneTiers`；
 *         `done` 为空时旧 `doneTiers` 被清空（良形域里它本就只能是 {}）。重复调用幂等。
 *   NF-2  F85 换期才清：`period !== daily.date` 时 `date = period`、`done = []`、
 *         `doneTiers = {}`、`base = 当前 counters 的快照`（有限数原样、非有限数记 0、
 *         键集与 counters 相同），且 counters 本身不被改写；再调同一新期幂等。
 *   NF-3  B92 doneTiers 修形域：修形后键 ⊆ `done`，值恒为 `[1,20]` 的整数；
 *         有限数字先取 `max(0, x)` 再 `floor` 再封顶 20，小于 1 者丢弃；
 *         非有限 / 非数字 / 布尔 / 对象 / 数组 / `null` / `undefined` / 字符串 /
 *         转原始值炸弹一律丢弃；非 `done` id 丢弃；`done` 重复 id 不影响；
 *         顶层坏形状（含数组 / 标量 / 转原始值炸弹 / 带 own 原型键的对象）落 `{}`；
 *         二次修形逐字相等。
 *   NF-4  F86 未决态（缺标记 / 严格 `false`）：仅当 raw 为缺栏 / 0 且 `count > 0`
 *         补一次 `legacyInsightOf(count)`（count 先夹到 `[0,1000]` 整数）；
 *         有限正 raw 原样保留；负 / 非有限 / 非数字 / `null` 归 0 且不补账；
 *         首修后 `insightSettled === true`，二次 / 三次修形不再补（不叠加）。
 *   NF-5  F86 已决态（严格 `true` / 存在但非 boolean 的坏标记）：一律不补账；
 *         有限非负 raw 原样保留（含小数、1e308），缺栏 / 负 / 非有限 / 非数字归 0；
 *         输出 `insightSettled === true`；二次修形是逐字不动点。
 *   NF-6  heritageUses 闭合：只留已知传承 id；数值兼容字符串数字（`Number` 语义，
 *         含空白 / 十六进制 / 科学计数），`floor` 后 >0；`danxin` 上限 3、其余 1；
 *         对象 / 数组 / 布尔 / 非有限 / 负数 / 未知 id / own `__proto__` / `constructor`
 *         一律丢弃且不污染原型；混合记录逐键落域；二次修形逐字相等。
 *   NF-7  整链 `sanitizeOfflineInputs()` 不动点：真导入链 `importSaveAndBoot →
 *         sanitizeOfflineInputs` 在目标字段上二次 / 三次修形快照相等（旧档缺栏只补一次、
 *         坏标记不补、doneTiers 夹域、heritageUses 闭合），17 站零失败。
 *   NF-8  F85 父版本差分：ff0d9c20 的 rolloverDaily 无条件 `doneTiers: {}`，同一期下
 *         丢已成行层级；现实现同期保留。真换期两者一致（差分定位在同期分支）。
 *   NF-9  F86 父版本差分：ff0d9c20 的 `insightSettled === true` 判据在坏标记 + raw 0 /
 *         缺栏 + count>0 时补出 count×14；现实现按已决落 0。差分恰落在坏标记域，
 *         缺 / false / true 与有效 raw 上父版与现实现一致。
 *   NF-10 B92 父版本差分：ff0d9c20 的 doneTiers 修形只筛 `> 0`，0.5 / 1.5 / 20.9 /
 *         21 / 1e308 等原样或越界留下；现实现逐格 floor + (0,20] 夹取。其余坏值两者一致。
 * ```
 *
 * ## 定义域（显式有限集，均带数量下限断言）
 *
 * ```text
 * NF-1   6 个期号 × 4 个 base 模板 × 5 个日课状态 × 2 个日课板 = 240 格
 *        （良形 192 格做全保留；stale_tier 48 格做空 done 清 tier 边界）；每格再调一次
 * NF-2   6 个跨期对 × 5 个 counters 形状 × 4 个日课状态 × 2 个日课板 = 240 格；
 *        每格二次调用幂等
 * NF-3   38 个值 × 4 个 done 集合 = 152 格 + 12 个顶层形状 = 164 格；每格 × 2 次修形
 * NF-4   17 个 raw × 12 个 count × 2 个未决标记 = 408 格；每格 × 2 次修形
 * NF-5   17 个标记（true + 16 坏值）× 16 个 raw × 4 个 count = 1,088 格；每格 × 2 次修形
 * NF-6   8 个已知 id × 48 个值 + 5 个未知 id × 10 个值 + 12 个顶层形状 + 10 个混合记录
 *        = 456 格；每格 × 2 次修形
 * NF-7   6 个 doneTiers 形状 × 8 个宿慧状态 × 6 个 heritageUses 形状 = 288 组真导入链；
 *        每组 3 次修形快照
 * NF-8   同期 3 期 × 4 状态 × 2 板 = 24 格（父版丢 tier 18 格）+ 换期 3 对 × 4 状态 × 2 板 = 24 格
 * NF-9   19 个标记 × 7 个 raw × 3 个 count = 399 格（父/现差分 + 现实现四态模型）
 * NF-10  38 个值 × 2 个 done 集合 = 76 格 + 12 个顶层形状 = 88 格
 * ```
 *
 * ## 父版本判据的转录方式
 *
 * 与 `fixLegacyDiffLaws.spec.ts` / `badSaveBoundaryLaws.spec.ts` 同一做法：spec 不依赖
 * 运行时 `git`。`HEAD^`（ff0d9c20）的 `stores/quests.ts:356-367,148-156` 与
 * `stores/player.ts:139-146,1231` 里决定判据的几行逐字转录为本地函数（`parentRolloverDaily`
 * / `parentInsightOnSave` / `parentDoneTiers`），注上父版本行号；同一份输入喂给旧判据与
 * 现实现的真 store，比较输出。父版本等价性由 `git show HEAD^:src/stores/*.ts` 逐字对照。
 *
 * 产品源码、既有 spec 均未修改；判据全部走公开导出函数与真 Pinia / 真导入链。
 * 运行：`bun run test -- src/core/formal/newSaveFieldsLaws.spec.ts`。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { importSaveAndBoot, resetSaveWorld } from "@/test/fuzzKit";
import { sanitizeOfflineInputs } from "@/core/offline";
import { useDiagStore } from "@/stores/diag";
import { usePlayerStore } from "@/stores/player";
import { useQuestsStore } from "@/stores/quests";
import { HERITAGE_DEFS } from "@/data/heritage";
import { legacyInsightOf } from "@/data/samsara";
import { asNumberRecord } from "@/utils/saveShape";
import { dailyShapeOf, dailyStateOf, rolloverDailyBoard } from "@/core/engineDailies";

type QuestsStore = ReturnType<typeof useQuestsStore>;
type PlayerStore = ReturnType<typeof usePlayerStore>;
type DailyState = QuestsStore["daily"];

// ---------------------------------------------------------------------------
// 0. 公共夹具
// ---------------------------------------------------------------------------

/** 键序无关的严格快照：NaN / ±Infinity / -0 / undefined 各编成哨兵（null 原型防原型键） */
function canon(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canon);
  if (typeof value === "number") {
    if (Number.isNaN(value)) return { $number: "NaN" };
    if (value === Number.POSITIVE_INFINITY) return { $number: "Infinity" };
    if (value === Number.NEGATIVE_INFINITY) return { $number: "-Infinity" };
    if (Object.is(value, -0)) return { $number: "-0" };
    return value;
  }
  if (value === undefined) return { $undefined: true };
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = Object.create(null);
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = canon((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

const canonJson = (value: unknown): string => JSON.stringify(canon(value));

/** 坏值安全标签（转原始值炸弹对象直接 String() 会抛） */
function shown(value: unknown): string {
  if (
    value === null ||
    typeof value === "number" ||
    typeof value === "string" ||
    typeof value === "boolean" ||
    typeof value === "undefined"
  ) {
    return String(value);
  }
  try {
    return JSON.stringify(value) ?? "[object]";
  } catch {
    return `[${typeof value}]`;
  }
}

const BOMB = (): unknown => JSON.parse('{"toString":null}');

function setDaily(quests: QuestsStore, value: unknown): void {
  quests.daily = value as unknown as DailyState;
}

function setReinc(player: PlayerStore, value: unknown): void {
  player.reincarnation = value as unknown as PlayerStore["reincarnation"];
}

/** 独立参考：count 修形（有限数 floor 后夹 [0,1000]，其余 0） */
const MAX_REINCARNATION_COUNT = 1000;
function refCount(raw: unknown): number {
  return typeof raw === "number" && Number.isFinite(raw)
    ? Math.min(MAX_REINCARNATION_COUNT, Math.max(0, Math.floor(raw)))
    : 0;
}

/**
 * 独立语义模型：insight 修形。
 * 有效 raw（有限数）正值原样保留；未决旧档只在 raw 缺栏 / 0 且 count>0 时补一次；
 * 其余（负 / 非有限 / 非数字 / 已决的 0 或缺栏）归 0。
 */
function refInsight(raw: unknown, count: number, settled: boolean): number {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) return raw;
  if (!settled && count > 0 && (raw === undefined || raw === 0)) return legacyInsightOf(count);
  return 0;
}

/** 独立参考：doneTiers 修形（有限数 max(0) → floor → 封顶 20，>0 才留；非 done 丢弃） */
function refDoneTier(raw: unknown): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  const clamped = Math.min(20, Math.floor(Math.max(0, raw)));
  return clamped > 0 ? clamped : null;
}

function refDoneTiers(raw: unknown, done: readonly string[]): Record<string, number> {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, number> = {};
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!done.includes(id)) continue;
    const tier = refDoneTier(value);
    if (tier !== null) out[id] = tier;
  }
  return out;
}

/** 独立参考：counters 快照（有限数原样，非有限记 0，键集与 counters 相同） */
function refSnapshot(counters: Record<string, unknown>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(counters)) {
    out[key] = typeof value === "number" && Number.isFinite(value) ? value : 0;
  }
  return out;
}

const KNOWN_HERITAGE_IDS = HERITAGE_DEFS.map((d) => d.id);
const KNOWN_HERITAGE_ID_SET = new Set(KNOWN_HERITAGE_IDS);
/** 独立期望：丹心（浴火丹心）本世 3 炉必成，其余传承每世 1 次（见 data/heritage + core/heritageEffects） */
const HERITAGE_CAP: Record<string, number> = Object.fromEntries(
  KNOWN_HERITAGE_IDS.map((id) => [id, id === "danxin" ? 3 : 1]),
);

/** 独立语义模型：heritageUses 修形（Number 语义兼容字符串数字；非有限/负数/对象丢弃） */
function refHeritageUses(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (raw === null || typeof raw !== "object") return out;
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!KNOWN_HERITAGE_ID_SET.has(id)) continue;
    const numeric =
      typeof value === "number"
        ? value
        : typeof value === "string" && value.trim() !== ""
          ? Number(value)
          : Number.NaN;
    const nonNeg =
      typeof numeric === "number" && Number.isFinite(numeric) ? Math.max(0, numeric) : 0;
    const count = Math.floor(nonNeg);
    if (count > 0) out[id] = Math.min(count, HERITAGE_CAP[id] ?? 1);
  }
  return out;
}

function assertHeritageDomain(uses: Record<string, number>, label: string): void {
  for (const [id, value] of Object.entries(uses)) {
    expect(KNOWN_HERITAGE_ID_SET.has(id), `${label}: heritageUses 含未知 id ${id}`).toBe(true);
    expect(Number.isInteger(value), `${label}: ${id} 的值不是整数`).toBe(true);
    expect(value, `${label}: ${id} 的值不为正`).toBeGreaterThan(0);
    expect(value, `${label}: ${id} 的值超上限`).toBeLessThanOrEqual(HERITAGE_CAP[id] ?? 1);
  }
}

function snapshotTargets(quests: QuestsStore, player: PlayerStore): string {
  return canonJson({
    daily: quests.daily,
    counters: quests.counters,
    reincarnation: {
      count: player.reincarnation.count,
      insight: player.reincarnation.insight,
      insightSettled: player.reincarnation.insightSettled,
      heritageUses: player.reincarnation.heritageUses,
    },
  });
}

beforeEach(() => {
  resetPinia();
});

// ---------------------------------------------------------------------------
// 1. F85：同期换期幂等（NF-1）与真换期清 tier / 基准=当前 counters（NF-2）
// ---------------------------------------------------------------------------

/** 同期换期的显式测试网格：6 期号 × 4 base × 5 状态 × 2 板 */
const PERIODS = ["", "1999-12-31", "2026-01-01", "2026-02-28", "2026-12-15", "2027-01-01"];
const BASE_TEMPLATES: ReadonlyArray<() => Record<string, number>> = [
  () => ({}),
  () => ({ kills: 0 }),
  () => ({ kills: 3 }),
  () => ({ kills: 15, explores: 2, upgrades: 1 }),
];
const SAME_PERIOD_STATES: ReadonlyArray<{
  label: string;
  wellFormed: boolean;
  build: (date: string, base: Record<string, number>) => Record<string, unknown>;
}> = [
  {
    label: "done_single",
    wellFormed: true,
    build: (date, base) => ({
      date,
      base,
      done: ["d_kill"],
      doneTiers: { d_kill: 1 },
    }),
  },
  {
    label: "done_two",
    wellFormed: true,
    build: (date, base) => ({
      date,
      base,
      done: ["d_kill", "d_up"],
      doneTiers: { d_kill: 5, d_up: 20 },
    }),
  },
  {
    label: "done_duplicate",
    wellFormed: true,
    build: (date, base) => ({
      date,
      base,
      done: ["d_kill", "d_kill"],
      doneTiers: { d_kill: 3 },
    }),
  },
  {
    label: "done_empty",
    wellFormed: true,
    build: (date, base) => ({ date, base, done: [], doneTiers: {} }),
  },
  {
    label: "stale_tier_without_done",
    wellFormed: false,
    build: (date, base) => ({ date, base, done: [], doneTiers: { d_kill: 9 } }),
  },
];

describe("不变量 NF-1:F85 同期 rolloverDaily 幂等，良形档三字段全保留", () => {
  it("6 期号 × 4 base × 5 状态 × 2 日课板：同期空操作、done 非空保留 doneTiers、空 done 清旧 tier、二次调用幂等", () => {
    let wellFormedCells = 0;
    let staleCells = 0;
    let preservedTierCells = 0;
    for (const date of PERIODS) {
      for (const makeBase of BASE_TEMPLATES) {
        for (const template of SAME_PERIOD_STATES) {
          for (const atMaxRealm of [false, true]) {
            resetPinia();
            const quests = useQuestsStore();
            const base = makeBase();
            const input = template.build(date, base);
            quests.counters = { kills: 99, explores: 4 } as unknown as QuestsStore["counters"];
            setDaily(quests, input);
            const before = canonJson(input);
            const beforeTiers = canonJson((input as { doneTiers?: unknown }).doneTiers);

            quests.rolloverDaily(date, atMaxRealm);
            const afterOnce = canonJson(quests.daily);

            if (template.wellFormed) {
              expect(afterOnce, `${template.label}: 同期换期改动了良形档`).toBe(before);
              expect(quests.daily.date, `${template.label}: date 未保留`).toBe(date);
              expect(quests.daily.base, `${template.label}: base 未保留`).toEqual(base);
              expect(quests.daily.doneTiers, `${template.label}: doneTiers 未保留`).toEqual(
                (input as { doneTiers: Record<string, number> }).doneTiers,
              );
              if ((input as { done: string[] }).done.length > 0) {
                expect(canonJson(quests.daily.doneTiers), `${template.label}: tier 丢失`).toBe(
                  beforeTiers,
                );
                preservedTierCells += 1;
              }
              wellFormedCells += 1;
            } else {
              expect(quests.daily.date, "空 done 同期：date 应保留").toBe(date);
              expect(quests.daily.base, "空 done 同期：base 应保留").toEqual(base);
              expect(quests.daily.done, "空 done 同期：done 保持空").toEqual([]);
              expect(quests.daily.doneTiers, "空 done 同期：旧 doneTiers 应清空").toEqual({});
              staleCells += 1;
            }

            quests.rolloverDaily(date, atMaxRealm);
            expect(canonJson(quests.daily), `${template.label}: 二次同期调用不幂等`).toBe(
              afterOnce,
            );
          }
        }
      }
    }
    expect(wellFormedCells, "良形同期扫描格数下限").toBeGreaterThanOrEqual(192);
    expect(wellFormedCells, "良形同期格数应为 6×4×4×2").toBe(192);
    expect(staleCells, "空 done 旧 tier 边界格数").toBe(48);
    expect(preservedTierCells, "非空 done 保留 tier 的实际扫描格数").toBeGreaterThanOrEqual(144);
  }, 60_000);
});

describe("不变量 NF-2:F85 换期才清 doneTiers，base 快照当前 counters", () => {
  it("6 个跨期对 × 5 counters 形状 × 4 状态 × 2 板：真换期清空、基准快照、counters 不变、二次幂等", () => {
    const pairs: ReadonlyArray<readonly [string, string]> = [
      ["2026-12-15", "2026-12-16"],
      ["2026-12-15", "2027-01-01"],
      ["2026-12-15", ""],
      ["", "2026-12-15"],
      ["2026-02-28", "2026-03-01"],
      ["2026-12-31", "2027-01-01"],
    ];
    const counterCases: ReadonlyArray<{ label: string; value: Record<string, unknown> }> = [
      { label: "empty", value: {} },
      { label: "single", value: { kills: 15 } },
      { label: "mixed_keys", value: { kills: 0, explores: 4, upgrades: 2 } },
      {
        label: "non_finite",
        value: {
          kills: Number.NaN,
          explores: Number.POSITIVE_INFINITY,
          upgrades: Number.NEGATIVE_INFINITY,
          pages: -0,
        },
      },
      { label: "huge", value: { kills: 1e308, explores: 1.5 } },
    ];
    const rolloverStates: ReadonlyArray<{
      label: string;
      build: (date: string) => Record<string, unknown>;
    }> = [
      {
        label: "done_single",
        build: (date) => ({ date, base: { kills: 1 }, done: ["d_kill"], doneTiers: { d_kill: 1 } }),
      },
      {
        label: "done_two",
        build: (date) => ({
          date,
          base: {},
          done: ["d_kill", "d_up"],
          doneTiers: { d_kill: 5, d_up: 20 },
        }),
      },
      {
        label: "done_empty",
        build: (date) => ({ date, base: {}, done: [], doneTiers: {} }),
      },
      {
        label: "stale_tier",
        build: (date) => ({ date, base: { kills: 2 }, done: [], doneTiers: { d_kill: 7 } }),
      },
    ];
    let cells = 0;
    let nonEmptyBaseCells = 0;
    for (const [oldDate, newPeriod] of pairs) {
      expect(newPeriod, "跨期对必须是真换期").not.toBe(oldDate);
      for (const counterCase of counterCases) {
        for (const template of rolloverStates) {
          for (const atMaxRealm of [false, true]) {
            resetPinia();
            const quests = useQuestsStore();
            const input = template.build(oldDate);
            const counters = { ...counterCase.value };
            setDaily(quests, input);
            quests.counters = counters as unknown as QuestsStore["counters"];
            const countersBefore = canonJson(quests.counters);
            const expectedBase = refSnapshot(counters);

            quests.rolloverDaily(newPeriod, atMaxRealm);
            const label = `${oldDate}→${newPeriod}/${template.label}/${counterCase.label}/max=${String(
              atMaxRealm,
            )}`;

            expect(quests.daily.date, `${label}: date`).toBe(newPeriod);
            expect(quests.daily.done, `${label}: done 应清空`).toEqual([]);
            expect(quests.daily.doneTiers, `${label}: doneTiers 应清空`).toEqual({});
            expect(canon(quests.daily.base), `${label}: base 应等于当前 counters 快照`).toEqual(
              canon(expectedBase),
            );
            expect(canonJson(quests.counters), `${label}: counters 被改写`).toBe(countersBefore);
            expect(quests.daily.base, `${label}: base 应是独立快照而非 counters 引用`).not.toBe(
              quests.counters,
            );
            if (Object.keys(expectedBase).length > 0) nonEmptyBaseCells += 1;

            quests.rolloverDaily(newPeriod, atMaxRealm);
            expect(quests.daily.done, `${label}: 二次换期后 done 漂移`).toEqual([]);
            expect(quests.daily.doneTiers, `${label}: 二次换期后 doneTiers 漂移`).toEqual({});
            expect(canon(quests.daily.base), `${label}: 二次换期后 base 漂移`).toEqual(
              canon(expectedBase),
            );
            cells += 1;
          }
        }
      }
    }
    expect(cells, "真换期扫描格数下限").toBeGreaterThanOrEqual(240);
    expect(cells, "真换期格数应为 6×5×4×2").toBe(240);
    expect(nonEmptyBaseCells, "非空基准快照应有足够样本").toBeGreaterThanOrEqual(180);
  }, 60_000);
});

// ---------------------------------------------------------------------------
// 2. B92：doneTiers 修形域（NF-3）
// ---------------------------------------------------------------------------

const DONE_TIER_VALUES: readonly unknown[] = [
  0,
  -0,
  0.5,
  5e-324,
  1,
  1.5,
  1.9,
  2,
  2.9,
  19,
  19.9,
  20,
  20.9,
  21,
  21.5,
  100,
  1e308,
  Number.MAX_VALUE,
  -1,
  -20.5,
  -1e308,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
  "1",
  "20",
  "1.5",
  "x",
  "",
  null,
  undefined,
  true,
  false,
  {},
  { toString: null },
  [1],
  [20],
  BOMB(),
];

const DONE_SETS: ReadonlyArray<{
  label: string;
  done: string[];
  includeUp: boolean;
}> = [
  { label: "d_kill_only", done: ["d_kill"], includeUp: false },
  { label: "d_up_only", done: ["d_up"], includeUp: false },
  { label: "both", done: ["d_kill", "d_up"], includeUp: true },
  { label: "duplicate_done", done: ["d_kill", "d_kill"], includeUp: false },
];

const DONE_TIER_TOP_SHAPES: ReadonlyArray<{ label: string; present: boolean; value?: unknown }> = [
  { label: "missing", present: false },
  { label: "null", present: true, value: null },
  { label: "array", present: true, value: [5] },
  { label: "string", present: true, value: "5" },
  { label: "number", present: true, value: 5 },
  { label: "boolean", present: true, value: true },
  { label: "bomb", present: true, value: BOMB() },
  {
    label: "proto_keys",
    present: true,
    value: JSON.parse('{"__proto__": 5, "constructor": 7, "d_kill": 2}'),
  },
  { label: "normal", present: true, value: { d_kill: 5, d_up: 2 } },
  { label: "fractional_and_huge", present: true, value: { d_kill: 1.5, d_up: 1e308 } },
  { label: "ghost_only", present: true, value: { ghost: 5 } },
  { label: "nested_array", present: true, value: { d_kill: [5], d_up: { v: 2 } } },
];

function assertDoneTierDomain(quests: QuestsStore, label: string): void {
  const tiers = quests.daily.doneTiers;
  expect(tiers, `${label}: doneTiers 不是对象`).toBeDefined();
  expect(Array.isArray(tiers), `${label}: doneTiers 是数组`).toBe(false);
  expect(tiers !== null && typeof tiers === "object", `${label}: doneTiers 不是平面对象`).toBe(
    true,
  );
  for (const [id, tier] of Object.entries(tiers ?? {})) {
    expect(quests.daily.done.includes(id), `${label}: 非 done id ${id} 留在 doneTiers`).toBe(true);
    expect(Number.isInteger(tier), `${label}: ${id} 的 tier 不是整数`).toBe(true);
    expect(tier, `${label}: ${id} 的 tier 不大于 0`).toBeGreaterThan(0);
    expect(tier, `${label}: ${id} 的 tier 超过 20`).toBeLessThanOrEqual(20);
  }
}

describe("不变量 NF-3:B92 doneTiers 修形域（floor、夹 (0,20]、非 done/坏值丢弃、幂等）", () => {
  it("38 个值 × 4 个 done 集合 + 12 个顶层形状：逐格落域、精确期望、二次修形不动点", () => {
    let valueCells = 0;
    let topCells = 0;
    let flooredCells = 0;
    let cappedCells = 0;
    let droppedCells = 0;
    for (const value of DONE_TIER_VALUES) {
      for (const doneCase of DONE_SETS) {
        resetPinia();
        const quests = useQuestsStore();
        const raw: Record<string, unknown> = { d_kill: value, ghost: 5 };
        if (doneCase.includeUp) raw.d_up = 2;
        setDaily(quests, {
          date: "2026-12-15",
          base: {},
          done: [...doneCase.done],
          doneTiers: raw,
        });
        const expected = refDoneTiers(raw, doneCase.done);
        const label = `value=${shown(value)}/${doneCase.label}`;

        expect(() => quests.sanitize(), `${label}: 修形抛出`).not.toThrow();
        assertDoneTierDomain(quests, label);
        expect(canon(quests.daily.doneTiers), `${label}: 修形结果`).toEqual(canon(expected));
        expect(quests.daily.doneTiers?.ghost, `${label}: 非 done id 未丢弃`).toBeUndefined();
        expect(quests.daily.done, `${label}: done 被改写`).toEqual(doneCase.done);

        const afterFirst = canonJson(quests.daily);
        quests.sanitize();
        expect(canonJson(quests.daily), `${label}: 二次修形漂移`).toBe(afterFirst);

        if (typeof value === "number" && Number.isFinite(value) && value >= 1 && value < 20) {
          if (!Number.isInteger(value)) flooredCells += 1;
        }
        if (typeof value === "number" && Number.isFinite(value) && value > 20) cappedCells += 1;
        if (typeof value !== "number" || !Number.isFinite(value) || value < 1) droppedCells += 1;
        valueCells += 1;
      }
    }
    for (const shape of DONE_TIER_TOP_SHAPES) {
      resetPinia();
      const quests = useQuestsStore();
      const daily: Record<string, unknown> = {
        date: "2026-12-15",
        base: {},
        done: ["d_kill", "d_up"],
      };
      if (shape.present) daily.doneTiers = shape.value;
      setDaily(quests, daily);
      const label = `top=${shape.label}`;
      expect(() => quests.sanitize(), `${label}: 修形抛出`).not.toThrow();
      assertDoneTierDomain(quests, label);
      expect(canon(quests.daily.doneTiers), `${label}: 顶层形状修形结果`).toEqual(
        canon(refDoneTiers(shape.present ? shape.value : undefined, ["d_kill", "d_up"])),
      );
      const afterFirst = canonJson(quests.daily);
      quests.sanitize();
      expect(canonJson(quests.daily), `${label}: 二次修形漂移`).toBe(afterFirst);
      topCells += 1;
    }
    expect(valueCells, "doneTiers 值域扫描格数下限").toBeGreaterThanOrEqual(150);
    expect(valueCells, "值域格数应为 38×4").toBe(DONE_TIER_VALUES.length * DONE_SETS.length);
    expect(topCells, "顶层形状格数下限").toBeGreaterThanOrEqual(12);
    expect(topCells, "顶层形状格数").toBe(DONE_TIER_TOP_SHAPES.length);
    expect(flooredCells, "小数 floor 样本不得为空").toBeGreaterThan(0);
    expect(cappedCells, "越界封顶样本不得为空").toBeGreaterThan(0);
    expect(droppedCells, "坏值丢弃样本不得为空").toBeGreaterThan(0);
  }, 60_000);
});

// ---------------------------------------------------------------------------
// 3. F86：insightSettled 四态（NF-4 未决 / NF-5 已决）
// ---------------------------------------------------------------------------

const RAW_INSIGHTS: ReadonlyArray<{ label: string; present: boolean; value?: unknown }> = [
  { label: "missing", present: false },
  { label: "undefined", present: true, value: undefined },
  { label: "0", present: true, value: 0 },
  { label: "-0", present: true, value: -0 },
  { label: "1", present: true, value: 1 },
  { label: "7", present: true, value: 7 },
  { label: "42", present: true, value: 42 },
  { label: "1.5", present: true, value: 1.5 },
  { label: "1e308", present: true, value: 1e308 },
  { label: "-1", present: true, value: -1 },
  { label: "NaN", present: true, value: Number.NaN },
  { label: "Infinity", present: true, value: Number.POSITIVE_INFINITY },
  { label: "-Infinity", present: true, value: Number.NEGATIVE_INFINITY },
  { label: "str42", present: true, value: "42" },
  { label: "null", present: true, value: null },
  { label: "true", present: true, value: true },
  { label: "bomb", present: true, value: BOMB() },
];

const UNRESOLVED_MARKERS: ReadonlyArray<{
  label: string;
  present: boolean;
  value?: unknown;
}> = [
  { label: "missing", present: false },
  { label: "false", present: true, value: false },
];

const UNRESOLVED_COUNTS: readonly unknown[] = [
  0,
  1,
  3,
  7,
  1000,
  1e308,
  -1,
  2.9,
  Number.NaN,
  "3",
  null,
  Number.POSITIVE_INFINITY,
];

const BAD_MARKERS: readonly unknown[] = [
  1,
  0,
  -1,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
  "true",
  "false",
  "x",
  "",
  " ",
  null,
  {},
  [],
  BOMB(),
  [1],
];

const SETTLED_MARKERS: ReadonlyArray<{ label: string; value: unknown }> = [
  { label: "true", value: true },
  ...BAD_MARKERS.map((value, index) => ({ label: `bad#${index}`, value })),
];

const SETTLED_COUNTS: readonly unknown[] = [0, 3, 1000, 1e308];

describe("不变量 NF-4:F86 未决四态之缺/false，只补一次且二次修形不叠加", () => {
  it("2 个未决标记 × 17 个 raw × 12 个 count = 408 格：补账仅一次、有效 raw 保留、坏 raw 归 0、幂等", () => {
    let cells = 0;
    let toppedCells = 0;
    let preservedCells = 0;
    let zeroedCells = 0;
    for (const marker of UNRESOLVED_MARKERS) {
      for (const rawCase of RAW_INSIGHTS) {
        for (const rawCount of UNRESOLVED_COUNTS) {
          resetPinia();
          const player = usePlayerStore();
          const raw: Record<string, unknown> = { count: rawCount };
          if (rawCase.present) raw.insight = rawCase.value;
          if (marker.present) raw.insightSettled = marker.value;
          setReinc(player, raw);

          const countRef = refCount(rawCount);
          const rawInsight = rawCase.present ? rawCase.value : undefined;
          const expected = refInsight(rawInsight, countRef, false);
          player.sanitize();
          const label = `${marker.label}/${rawCase.label}/count=${String(rawCount)}`;

          expect(player.reincarnation.count, `${label}: count 修形`).toBe(countRef);
          expect(player.reincarnation.insight, `${label}: insight 修形`).toBe(expected);
          expect(player.reincarnation.insightSettled, `${label}: 首修后应为已决`).toBe(true);

          player.sanitize();
          expect(player.reincarnation.insight, `${label}: 二次修形不得叠加补账`).toBe(expected);
          expect(player.reincarnation.insightSettled, `${label}: 二次标记`).toBe(true);
          player.sanitize();
          expect(player.reincarnation.insight, `${label}: 三次修形不动点`).toBe(expected);

          if (expected === legacyInsightOf(countRef) && countRef > 0 && expected > 0)
            toppedCells += 1;
          if (typeof rawInsight === "number" && Number.isFinite(rawInsight) && rawInsight > 0)
            preservedCells += 1;
          if (expected === 0 && rawInsight !== 0 && rawInsight !== undefined) zeroedCells += 1;
          cells += 1;
        }
      }
    }
    expect(cells, "未决域扫描格数下限").toBeGreaterThanOrEqual(408);
    expect(cells, "未决域格数应为 2×17×12").toBe(408);
    expect(toppedCells, "补账分支没有被走到").toBeGreaterThan(0);
    expect(preservedCells, "有效正 raw 保留分支没有被走到").toBeGreaterThan(0);
    expect(zeroedCells, "坏 raw 归 0 分支没有被走到").toBeGreaterThan(0);
  }, 60_000);
});

describe("不变量 NF-5:F86 已决四态之 true 与非布尔坏标记，不补账且保留有效 raw", () => {
  it("17 个标记（true + 16 坏值）× 16 个 raw × 4 个 count = 1,088 格：坏标记按已决、有效 raw 保留、坏 raw 归 0、幂等", () => {
    const rawCases = RAW_INSIGHTS.filter((r) => r.label !== "true");
    let cells = 0;
    let preservedCells = 0;
    let zeroedCells = 0;
    let badMarkerNoTopUpCells = 0;
    for (const marker of SETTLED_MARKERS) {
      for (const rawCase of rawCases) {
        for (const rawCount of SETTLED_COUNTS) {
          resetPinia();
          const player = usePlayerStore();
          const raw: Record<string, unknown> = {
            count: rawCount,
            insightSettled: marker.value,
          };
          if (rawCase.present) raw.insight = rawCase.value;
          setReinc(player, raw);

          const countRef = refCount(rawCount);
          const rawInsight = rawCase.present ? rawCase.value : undefined;
          const expected = refInsight(rawInsight, countRef, true);
          player.sanitize();
          const label = `marker=${marker.label}/${rawCase.label}/count=${String(rawCount)}`;

          expect(player.reincarnation.count, `${label}: count 修形`).toBe(countRef);
          expect(player.reincarnation.insight, `${label}: 已决档不得补账`).toBe(expected);
          expect(player.reincarnation.insightSettled, `${label}: 首修后应为已决`).toBe(true);

          player.sanitize();
          expect(player.reincarnation.insight, `${label}: 二次修形漂移`).toBe(expected);
          expect(player.reincarnation.insightSettled, `${label}: 二次标记`).toBe(true);

          if (typeof rawInsight === "number" && Number.isFinite(rawInsight) && rawInsight > 0) {
            preservedCells += 1;
          }
          if (expected === 0 && rawInsight !== 0 && rawInsight !== undefined) zeroedCells += 1;
          if (
            marker.label !== "true" &&
            (rawInsight === 0 || rawInsight === undefined) &&
            countRef > 0
          ) {
            badMarkerNoTopUpCells += 1;
          }
          cells += 1;
        }
      }
    }
    expect(cells, "已决域扫描格数下限").toBeGreaterThanOrEqual(1080);
    expect(cells, "已决域格数应为 17×16×4").toBe(1088);
    expect(preservedCells, "有效正 raw 保留分支没有被走到").toBeGreaterThan(0);
    expect(zeroedCells, "坏 raw 归 0 分支没有被走到").toBeGreaterThan(0);
    expect(
      badMarkerNoTopUpCells,
      "坏标记 + 0/缺栏 + count>0 的 F86 修复域没有被走到",
    ).toBeGreaterThan(0);
  }, 60_000);
});

// ---------------------------------------------------------------------------
// 4. heritageUses 形状闭合（NF-6）
// ---------------------------------------------------------------------------

const HERITAGE_VALUE_CASES: readonly unknown[] = [
  0,
  -0,
  0.5,
  5e-324,
  1,
  2,
  3,
  4,
  9,
  1.9,
  2.9,
  3.9,
  1e9,
  1e308,
  Number.MAX_SAFE_INTEGER,
  Number.MAX_VALUE,
  -1,
  -0.5,
  -1e308,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
  "",
  " ",
  " 2 ",
  "2",
  "2.9",
  "0.5",
  "1e999",
  "-1",
  "-0",
  "0x10",
  "0b11",
  "1e2",
  "Infinity",
  "NaN",
  "\t2\n",
  "+2",
  "007",
  "3.9",
  null,
  true,
  false,
  {},
  [],
  [3],
  [3, 4],
  BOMB(),
];

const UNKNOWN_HERITAGE_IDS = ["ghost", "", "__proto__", "constructor", "toString"];
const UNKNOWN_HERITAGE_VALUES: readonly unknown[] = [
  undefined,
  1,
  "2",
  5,
  -1,
  0,
  null,
  {},
  [],
  "0x10",
];

const HERITAGE_TOP_SHAPES: ReadonlyArray<{ label: string; value: unknown }> = [
  { label: "undefined", value: undefined },
  { label: "null", value: null },
  { label: "array", value: [2] },
  { label: "string", value: "2" },
  { label: "number", value: 2 },
  { label: "boolean", value: true },
  { label: "bomb", value: BOMB() },
  {
    label: "proto_keys",
    value: JSON.parse('{"__proto__": 5, "constructor": 9, "danxin": "2"}'),
  },
  { label: "normal", value: { danxin: 2, yuanying: 1 } },
  { label: "mixed", value: { danxin: "2.9", yuanying: 9, shouzhuo: -1, ghost: 3 } },
  { label: "fraction", value: { danxin: 0.5, yuanying: 1.5, shouzhuo: 2 } },
  { label: "empty", value: {} },
];

const HERITAGE_MIXED_CASES: readonly Record<string, unknown>[] = [
  { danxin: 2, yuanying: 9, shouzhuo: -1, ghost: 3 },
  { danxin: "2", yuanying: "0x10", baihuang: "0.5", tonggan: " 1 " },
  { danxin: 4, yuanying: 0, baihuang: 0.5, tonggan: 1e308 },
  { danxin: " 2.9 ", yuanying: "1e999", shouzhuo: "Infinity", daotong: "-1" },
  { danxin: NaN, yuanying: Infinity, shouzhuo: -Infinity, dubu: 3 },
  { danxin: null, yuanying: {}, shouzhuo: [], daotong: true, daoben: false },
  { danxin: BOMB(), yuanying: [3], shouzhuo: " ", dubu: "\t2\n" },
  JSON.parse('{"__proto__": 5, "constructor": 9, "danxin": "2"}') as Record<string, unknown>,
  JSON.parse('{"__proto__": 2, "danxin": 4, "daoben": 9}') as Record<string, unknown>,
  { a: 1, b: 2, c: 3 },
];

describe("不变量 NF-6:heritageUses 闭合（字符串数字/对象/负数/未知 id/原型键、幂等）", () => {
  it("8 个已知 id × 48 值 + 5 个未知 id × 10 值 + 12 个顶层 + 10 个混合 = 456 格：逐格落域、精确期望、二次修形不动点", () => {
    resetPinia();
    const player = usePlayerStore();
    let knownCells = 0;
    let unknownCells = 0;
    let topCells = 0;
    let mixedCells = 0;
    let stringNumberCells = 0;
    let cappedCells = 0;
    let protoKeyCells = 0;

    const check = (raw: unknown, label: string): void => {
      setReinc(player, {
        count: 3,
        insight: 0,
        insightSettled: true,
        heritageUses: raw,
      });
      const expected = refHeritageUses(raw);
      player.sanitize();
      const actual = player.reincarnation.heritageUses;
      expect(canon(actual), `${label}: heritageUses 修形结果`).toEqual(canon(expected));
      assertHeritageDomain(actual, label);
      expect(Object.getPrototypeOf(actual), `${label}: 输出原型被污染`).toBe(Object.prototype);
      expect(
        Object.prototype.hasOwnProperty.call(actual, "__proto__"),
        `${label}: own __proto__ 留在了输出里`,
      ).toBe(false);
      expect(
        Object.prototype.hasOwnProperty.call(actual, "constructor"),
        `${label}: own constructor 留在了输出里`,
      ).toBe(false);
      const afterFirst = canonJson(actual);
      player.sanitize();
      expect(canonJson(player.reincarnation.heritageUses), `${label}: 二次修形漂移`).toBe(
        afterFirst,
      );
    };

    for (const id of KNOWN_HERITAGE_IDS) {
      for (const value of HERITAGE_VALUE_CASES) {
        const raw = { [id]: value };
        check(raw, `known=${id}/value=${shown(value)}`);
        if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) {
          stringNumberCells += 1;
        }
        if (
          typeof value === "number" &&
          Number.isFinite(value) &&
          value > (HERITAGE_CAP[id] ?? 1)
        ) {
          cappedCells += 1;
        }
        knownCells += 1;
      }
    }
    for (const id of UNKNOWN_HERITAGE_IDS) {
      for (const value of UNKNOWN_HERITAGE_VALUES) {
        const raw: Record<string, unknown> = {};
        Object.defineProperty(raw, id, {
          value,
          enumerable: true,
          writable: true,
          configurable: true,
        });
        check(raw, `unknown=${id}/value=${shown(value)}`);
        unknownCells += 1;
        if (id === "__proto__" || id === "constructor") protoKeyCells += 1;
      }
    }
    for (const shape of HERITAGE_TOP_SHAPES) {
      check(shape.value, `top=${shape.label}`);
      topCells += 1;
    }
    for (const raw of HERITAGE_MIXED_CASES) {
      check(raw, `mixed=${canonJson(raw)}`);
      mixedCells += 1;
      if (Object.prototype.hasOwnProperty.call(raw, "__proto__")) protoKeyCells += 1;
    }
    expect(knownCells, "已知传承 id 扫描格数下限").toBeGreaterThanOrEqual(384);
    expect(knownCells, "已知 id 格数应为 8×48").toBe(
      KNOWN_HERITAGE_IDS.length * HERITAGE_VALUE_CASES.length,
    );
    expect(unknownCells, "未知 id 扫描格数下限").toBeGreaterThanOrEqual(50);
    expect(unknownCells, "未知 id 格数应为 5×10").toBe(
      UNKNOWN_HERITAGE_IDS.length * UNKNOWN_HERITAGE_VALUES.length,
    );
    expect(topCells, "顶层形状格数").toBe(HERITAGE_TOP_SHAPES.length);
    expect(mixedCells, "混合记录格数").toBe(HERITAGE_MIXED_CASES.length);
    expect(stringNumberCells, "字符串数字兼容样本不得为空").toBeGreaterThan(0);
    expect(cappedCells, "超上限钳制样本不得为空").toBeGreaterThan(0);
    expect(protoKeyCells, "own 原型键样本不得为空").toBeGreaterThan(0);
  }, 60_000);
});

// ---------------------------------------------------------------------------
// 5. 整链 sanitize 幂等（NF-7）与 F85 / F86 / B92 父版本差分（NF-8~NF-10）
// ---------------------------------------------------------------------------

const DONE_TIER_FORMS: ReadonlyArray<{
  label: string;
  apply: (daily: Record<string, unknown>) => void;
}> = [
  { label: "missing", apply: () => undefined },
  { label: "null", apply: (d) => (d.doneTiers = null) },
  { label: "empty", apply: (d) => (d.doneTiers = {}) },
  { label: "fraction_huge", apply: (d) => (d.doneTiers = { d_kill: 1.5, d_up: 1e308, ghost: 5 }) },
  {
    label: "string_null_ghost",
    apply: (d) => (d.doneTiers = { d_kill: "5", d_up: null, ghost: 1 }),
  },
  {
    label: "proto_keys",
    apply: (d) => (d.doneTiers = JSON.parse('{"__proto__": 5, "constructor": 7, "d_kill": 2}')),
  },
];

const REINC_FORMS: ReadonlyArray<{
  label: string;
  apply: (reinc: Record<string, unknown>) => void;
}> = [
  { label: "legacy_missing", apply: () => undefined },
  {
    label: "old_false_zero",
    apply: (r) => {
      r.insight = 0;
      r.insightSettled = false;
    },
  },
  {
    label: "settled_true_zero",
    apply: (r) => {
      r.insight = 0;
      r.insightSettled = true;
    },
  },
  {
    label: "bad_one_zero",
    apply: (r) => {
      r.insight = 0;
      r.insightSettled = 1;
    },
  },
  {
    label: "bad_str_keep42",
    apply: (r) => {
      r.insight = 42;
      r.insightSettled = "true";
    },
  },
  {
    label: "bad_obj_negative",
    apply: (r) => {
      r.insight = -1;
      r.insightSettled = {};
    },
  },
  {
    label: "bad_array_missing_raw",
    apply: (r) => {
      r.count = 1e308;
      r.insightSettled = [];
    },
  },
  {
    label: "missing_marker_keep7",
    apply: (r) => {
      r.insight = 7;
    },
  },
];

const HERITAGE_FORMS: ReadonlyArray<{
  label: string;
  apply: (reinc: Record<string, unknown>) => void;
}> = [
  { label: "missing", apply: () => undefined },
  { label: "null", apply: (r) => (r.heritageUses = null) },
  {
    label: "mixed_strings",
    apply: (r) =>
      (r.heritageUses = { danxin: "2", yuanying: 9, ghost: 4, shouzhuo: { toString: null } }),
  },
  {
    label: "fraction_hex",
    apply: (r) => (r.heritageUses = { danxin: 1.5, yuanying: "0x10", ghost: 3 }),
  },
  {
    label: "proto_keys",
    apply: (r) =>
      (r.heritageUses = JSON.parse('{"__proto__": 5, "constructor": 9, "danxin": "2"}')),
  },
  { label: "overcap", apply: (r) => (r.heritageUses = { danxin: 4, baihuang: true }) },
];

describe("不变量 NF-7:整链 sanitizeOfflineInputs 在目标字段上是不动点", () => {
  it("6 个 doneTiers 形状 × 8 个宿慧状态 × 6 个 heritageUses 形状 = 288 组真导入链：17 站零失败、域闭合、二次/三次快照相等", () => {
    let cells = 0;
    let legacyTopUps = 0;
    let clampedTierCells = 0;
    let stringNumericCells = 0;
    let badMarkerZeroCells = 0;
    for (const doneForm of DONE_TIER_FORMS) {
      for (const reincForm of REINC_FORMS) {
        for (const heritageForm of HERITAGE_FORMS) {
          const daily: Record<string, unknown> = {
            date: "2026-12-15",
            base: { kills: 2 },
            done: ["d_kill", "d_up"],
          };
          doneForm.apply(daily);
          const reinc: Record<string, unknown> = { count: 3 };
          reincForm.apply(reinc);
          heritageForm.apply(reinc);
          const label = `${doneForm.label}/${reincForm.label}/${heritageForm.label}`;

          resetSaveWorld();
          const err = importSaveAndBoot({
            game: { started: true },
            quests: { daily },
            player: { major: 3, reincarnation: reinc },
          });
          expect(err, `${label}: 合法信封被导入门槛拒绝`).toBeNull();
          sanitizeOfflineInputs();
          const failures = useDiagStore()
            .errors.filter((error) => error.info === "sanitize.store")
            .map((error) => error.message);
          expect(failures, `${label}: 17 站修形有站点失败`).toEqual([]);

          const quests = useQuestsStore();
          const player = usePlayerStore();
          assertDoneTierDomain(quests, label);
          const tiers = quests.daily.doneTiers ?? {};
          assertHeritageDomain(player.reincarnation.heritageUses, label);
          expect(player.reincarnation.insightSettled, `${label}: 标记应恒为 true`).toBe(true);
          expect(Number.isFinite(player.reincarnation.insight), `${label}: insight 非有限`).toBe(
            true,
          );
          expect(player.reincarnation.insight, `${label}: insight 为负`).toBeGreaterThanOrEqual(0);
          expect(Number.isInteger(player.reincarnation.count), `${label}: count 非整数`).toBe(true);
          expect(player.reincarnation.count, `${label}: count 越界`).toBeLessThanOrEqual(1000);
          expect(Number.isInteger(tiers.d_kill ?? 1), `${label}: d_kill tier 非整数`).toBe(true);

          if (reincForm.label === "legacy_missing" && doneForm.label === "missing") {
            expect(player.reincarnation.insight, `${label}: 旧档应补一次 42`).toBe(
              legacyInsightOf(3),
            );
          }
          if (reincForm.label === "bad_one_zero") {
            expect(player.reincarnation.insight, `${label}: 坏标记不应补账`).toBe(0);
          }

          const first = snapshotTargets(quests, player);
          sanitizeOfflineInputs();
          expect(snapshotTargets(quests, player), `${label}: 二次整链修形漂移`).toBe(first);
          sanitizeOfflineInputs();
          expect(snapshotTargets(quests, player), `${label}: 三次整链修形漂移`).toBe(first);

          if (doneForm.label === "fraction_huge") {
            expect(quests.daily.doneTiers, `${label}: 1.5→1 / 1e308→20 / ghost 丢弃`).toEqual({
              d_kill: 1,
              d_up: 20,
            });
            clampedTierCells += 1;
          }
          if (heritageForm.label === "mixed_strings") {
            expect(player.reincarnation.heritageUses, `${label}: heritageUses 闭合`).toEqual({
              danxin: 2,
              yuanying: 1,
            });
            stringNumericCells += 1;
          }
          if (player.reincarnation.insight === legacyInsightOf(3)) legacyTopUps += 1;
          if (reincForm.label === "bad_one_zero") badMarkerZeroCells += 1;
          cells += 1;
        }
      }
    }
    expect(cells, "整链交叉格数下限").toBeGreaterThanOrEqual(288);
    expect(cells, "整链格数应为 6×8×6").toBe(
      DONE_TIER_FORMS.length * REINC_FORMS.length * HERITAGE_FORMS.length,
    );
    expect(legacyTopUps, "旧档补一次分支没有被走到").toBeGreaterThan(0);
    expect(clampedTierCells, "doneTiers 夹取分支没有被走到").toBeGreaterThan(0);
    expect(stringNumericCells, "heritageUses 字符串数字分支没有被走到").toBeGreaterThan(0);
    expect(badMarkerZeroCells, "坏标记不补账分支没有被走到").toBeGreaterThan(0);
  }, 120_000);
});

// ---------------------------------------------------------------------------
// 6. 父版本差分（ff0d9c20 = HEAD^）：F85 / F86 / B92
// ---------------------------------------------------------------------------

/**
 * 父版本 `src/stores/quests.ts:356-367`（ff0d9c20）的 rolloverDaily 逐字转录：
 * 无条件 `doneTiers: {}`。
 */
function parentRolloverDaily(
  prev: DailyState,
  counters: QuestsStore["counters"],
  period: string,
  atMaxRealm: boolean,
): DailyState {
  return {
    ...dailyShapeOf(rolloverDailyBoard(dailyStateOf(prev), counters, period, atMaxRealm)),
    doneTiers: {},
  };
}

/**
 * 父版本 `src/stores/player.ts:139-146,1231`（ff0d9c20）的 insightOnSave 逐字转录：
 * 调用点以 `r?.insightSettled === true` 决定 settled 布尔。
 */
function parentInsightOnSave(raw: unknown, count: number, settled: boolean): number {
  const numeric = typeof raw === "number" && Number.isFinite(raw);
  if (numeric && (raw !== 0 || settled || count === 0)) return Math.max(0, raw);
  if (!settled && count > 0 && (raw === undefined || raw === 0)) return legacyInsightOf(count);
  return 0;
}

/**
 * 父版本 `src/stores/quests.ts:148-156`（ff0d9c20）的 doneTiers 修形逐字转录：
 * 只筛 done 与 `tier > 0`，无 floor、无 20 上限。
 */
function parentDoneTiers(raw: unknown, done: readonly string[]): Record<string, number> {
  return Object.fromEntries(
    Object.entries(asNumberRecord(raw, 0)).filter(([id, tier]) => done.includes(id) && tier > 0),
  );
}

describe("不变量 NF-8:F85 父版本差分（同期换期清空 doneTiers → 现实现保留）", () => {
  it("同期 24 格中父版 18 格丢 tier、现实现全保留；换期 24 格两者一致（差分定位在同期分支）", () => {
    const dates = ["", "2026-01-01", "2026-12-15"];
    const states: ReadonlyArray<{
      label: string;
      done: string[];
      doneTiers: Record<string, number>;
    }> = [
      { label: "single", done: ["d_kill"], doneTiers: { d_kill: 1 } },
      { label: "two", done: ["d_kill", "d_up"], doneTiers: { d_kill: 5, d_up: 20 } },
      { label: "one_tier", done: ["d_kill"], doneTiers: { d_kill: 20 } },
      { label: "empty", done: [], doneTiers: {} },
    ];
    let samePeriodCells = 0;
    let currentPreserved = 0;
    let parentLostTier = 0;
    for (const date of dates) {
      for (const state of states) {
        for (const atMaxRealm of [false, true]) {
          resetPinia();
          const quests = useQuestsStore();
          const prev = {
            date,
            base: { kills: 2 },
            done: [...state.done],
            doneTiers: { ...state.doneTiers },
          };
          setDaily(quests, prev);
          quests.counters = { kills: 9 } as unknown as QuestsStore["counters"];
          const parent = parentRolloverDaily(
            prev as unknown as DailyState,
            quests.counters,
            date,
            atMaxRealm,
          );
          if (canonJson(parent.doneTiers) !== canonJson(prev.doneTiers)) parentLostTier += 1;

          quests.rolloverDaily(date, atMaxRealm);
          expect(canonJson(quests.daily), `${state.label}: 现实现同期未保留`).toEqual(
            canonJson(prev),
          );
          currentPreserved += 1;
          samePeriodCells += 1;
        }
      }
    }

    const rolloverStates: ReadonlyArray<{
      label: string;
      done: string[];
      doneTiers: Record<string, number>;
    }> = [
      { label: "single", done: ["d_kill"], doneTiers: { d_kill: 1 } },
      { label: "two", done: ["d_kill", "d_up"], doneTiers: { d_kill: 5, d_up: 20 } },
      { label: "empty", done: [], doneTiers: {} },
      { label: "stale", done: [], doneTiers: { d_kill: 7 } },
    ];
    const pairs: ReadonlyArray<readonly [string, string]> = [
      ["2026-12-15", "2026-12-16"],
      ["2026-12-31", "2027-01-01"],
      ["", "2026-12-15"],
    ];
    let rolloverCells = 0;
    let rolloverAgree = 0;
    for (const [oldDate, newPeriod] of pairs) {
      for (const state of rolloverStates) {
        for (const atMaxRealm of [false, true]) {
          resetPinia();
          const quests = useQuestsStore();
          const prev = {
            date: oldDate,
            base: { kills: 2 },
            done: [...state.done],
            doneTiers: { ...state.doneTiers },
          };
          setDaily(quests, prev);
          quests.counters = { kills: 9 } as unknown as QuestsStore["counters"];
          const parent = parentRolloverDaily(
            prev as unknown as DailyState,
            quests.counters,
            newPeriod,
            atMaxRealm,
          );
          quests.rolloverDaily(newPeriod, atMaxRealm);
          const { apex, ...currentCore } = quests.daily;
          expect(canonJson(currentCore), `${state.label}: 换期后父/现应一致`).toEqual(
            canonJson(parent),
          );
          expect(apex, `${state.label}: 换期后应记录当日板块`).toBe(atMaxRealm);
          rolloverAgree += 1;
          rolloverCells += 1;
        }
      }
    }
    expect(samePeriodCells, "同期差分格数下限").toBeGreaterThanOrEqual(24);
    expect(samePeriodCells, "同期格数应为 3×4×2").toBe(24);
    expect(currentPreserved, "现实现同期保留格数").toBe(samePeriodCells);
    expect(parentLostTier, "父版本同期丢 tier 的格数").toBeGreaterThanOrEqual(18);
    expect(parentLostTier, "父版本丢 tier 格数应为 3 非空状态 × 3 期 × 2 板").toBe(18);
    expect(rolloverCells, "换期差分格数下限").toBeGreaterThanOrEqual(24);
    expect(rolloverAgree, "换期父/现一致格数").toBe(rolloverCells);
  }, 60_000);
});

describe("不变量 NF-9:F86 父版本差分（坏标记按未决补账 → 现实现按已决落 0）", () => {
  it("19 个标记 × 7 个 raw × 3 个 count = 399 格：现实现合四态模型；父/现差分恰为坏标记 + 0/缺栏 + count>0 的 96 格", () => {
    const markers: ReadonlyArray<{ label: string; present: boolean; value?: unknown }> = [
      ...UNRESOLVED_MARKERS,
      { label: "true", present: true, value: true },
      ...BAD_MARKERS.map((value, index) => ({
        label: `bad#${index}`,
        present: true,
        value,
      })),
    ];
    const raws: ReadonlyArray<{ label: string; present: boolean; value?: unknown }> = [
      { label: "missing", present: false },
      { label: "undefined", present: true, value: undefined },
      { label: "0", present: true, value: 0 },
      { label: "42", present: true, value: 42 },
      { label: "-1", present: true, value: -1 },
      { label: "str42", present: true, value: "42" },
      { label: "null", present: true, value: null },
    ];
    const counts: readonly unknown[] = [0, 3, 1e308];
    let cells = 0;
    let parentDiffCells = 0;
    let expectedDiffCells = 0;
    for (const marker of markers) {
      for (const rawCase of raws) {
        for (const rawCount of counts) {
          resetPinia();
          const player = usePlayerStore();
          const raw: Record<string, unknown> = { count: rawCount };
          if (rawCase.present) raw.insight = rawCase.value;
          if (marker.present) raw.insightSettled = marker.value;
          setReinc(player, raw);
          player.sanitize();
          const label = `marker=${marker.label}/raw=${rawCase.label}/count=${String(rawCount)}`;

          const rawInsight = rawCase.present ? rawCase.value : undefined;
          const countRef = refCount(rawCount);
          const markerValue = marker.present ? marker.value : undefined;
          const settled = markerValue !== undefined && markerValue !== false;
          const expected = refInsight(rawInsight, countRef, settled);
          expect(player.reincarnation.insight, `${label}: 现实现合四态模型`).toBe(expected);
          expect(player.reincarnation.insightSettled, `${label}: 现实现恒已决`).toBe(true);

          const parentSettled = markerValue === true;
          const parent = parentInsightOnSave(rawInsight, countRef, parentSettled);
          if (parent !== expected) parentDiffCells += 1;
          if (
            marker.present &&
            typeof markerValue !== "boolean" &&
            (rawInsight === undefined || rawInsight === 0) &&
            countRef > 0
          ) {
            expectedDiffCells += 1;
          }
          expect(parent, `${label}: 父版判据仅在 F86 修复域可与现实现不同`).toBe(
            parent !== expected ? legacyInsightOf(countRef) : expected,
          );
          cells += 1;
        }
      }
    }
    expect(cells, "父/现差分扫描格数下限").toBeGreaterThanOrEqual(399);
    expect(cells, "差分格数应为 19×7×3").toBe(399);
    expect(expectedDiffCells, "F86 修复域格数下限").toBeGreaterThanOrEqual(90);
    expect(parentDiffCells, "父版本实际差异格数").toBe(expectedDiffCells);
  }, 60_000);
});

describe("不变量 NF-10:B92 父版本差分（只筛 >0 留小数/越界 → 现实现 floor + 夹 (0,20]）", () => {
  it("38 个值 × 2 个 done 集合 + 12 个顶层形状 = 88 格：现实现逐格落域；父版至少在 0.5/1.5/20.9/21/1e308 等格违反", () => {
    const values = DONE_TIER_VALUES;
    const doneSets: ReadonlyArray<{ label: string; done: string[] }> = [
      { label: "both", done: ["d_kill", "d_up"] },
      { label: "d_kill_only", done: ["d_kill"] },
    ];
    let cells = 0;
    let parentViolationCells = 0;
    let parentAgreeCells = 0;
    for (const value of values) {
      for (const doneCase of doneSets) {
        resetPinia();
        const quests = useQuestsStore();
        const raw: Record<string, unknown> = { d_kill: value, d_up: 2, ghost: 5 };
        setDaily(quests, {
          date: "2026-12-15",
          base: {},
          done: [...doneCase.done],
          doneTiers: raw,
        });
        const parent = parentDoneTiers(raw, doneCase.done);
        quests.sanitize();
        const current = quests.daily.doneTiers ?? {};
        assertDoneTierDomain(quests, `value=${shown(value)}/${doneCase.label}`);
        expect(canon(current), `value=${shown(value)}/${doneCase.label}: 现实现落域`).toEqual(
          canon(refDoneTiers(raw, doneCase.done)),
        );
        const parentValid = Object.entries(parent).every(
          ([id, tier]) =>
            doneCase.done.includes(id) && Number.isInteger(tier) && tier > 0 && tier <= 20,
        );
        if (parentValid) {
          expect(canon(parent), `value=${shown(value)}/${doneCase.label}: 父/现本应一致`).toEqual(
            canon(current),
          );
          parentAgreeCells += 1;
        } else {
          parentViolationCells += 1;
        }
        cells += 1;
      }
    }
    for (const shape of DONE_TIER_TOP_SHAPES) {
      resetPinia();
      const quests = useQuestsStore();
      const daily: Record<string, unknown> = {
        date: "2026-12-15",
        base: {},
        done: ["d_kill", "d_up"],
      };
      if (shape.present) daily.doneTiers = shape.value;
      setDaily(quests, daily);
      const raw = shape.present ? shape.value : undefined;
      const parent = parentDoneTiers(raw, ["d_kill", "d_up"]);
      quests.sanitize();
      const current = quests.daily.doneTiers ?? {};
      assertDoneTierDomain(quests, `top=${shape.label}`);
      expect(canon(current), `top=${shape.label}: 现实现落域`).toEqual(
        canon(refDoneTiers(raw, ["d_kill", "d_up"])),
      );
      const parentValid = Object.entries(parent).every(
        ([id, tier]) =>
          ["d_kill", "d_up"].includes(id) && Number.isInteger(tier) && tier > 0 && tier <= 20,
      );
      if (parentValid) {
        expect(canon(parent), `top=${shape.label}: 父/现本应一致`).toEqual(canon(current));
        parentAgreeCells += 1;
      } else {
        parentViolationCells += 1;
      }
      cells += 1;
    }
    expect(cells, "父/现差分扫描格数下限").toBeGreaterThanOrEqual(88);
    expect(cells, "差分格数应为 38×2+12").toBe(
      values.length * doneSets.length + DONE_TIER_TOP_SHAPES.length,
    );
    expect(parentViolationCells, "父版本违反值域格数").toBe(25);
    expect(parentAgreeCells, "父/现一致的正常值格数").toBeGreaterThan(0);
  }, 60_000);
});
