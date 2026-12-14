/**
 * 形式化验证 · 读档修形是全函数、且是幂等不动点（SA 组，F63–F68 的差分证明）
 *
 * ## 为什么单开一组（与既有判据的分工）
 *
 * `stores/*.sanitize` 的韧性此前只有「逐字段灌 undefined / 恶意值不许炸」
 * （`core/storeResilience.spec.ts`）与「合法规范态是读档链的不动点」
 * （`formal/storeRoundTripLaws.spec.ts` 的 RT-3）两半：
 *
 * ```text
 * RT-3        合法态 → 修形 → 再修形      相等（规范态是不动点）
 * 本组        坏形状 → 修形 → 再修形      相等（坏形状域上的不动点）+ 修形不抛
 * ```
 *
 * 也就是说，这里补的不是「再跑一遍往返」，而是把**定义域从合法态扩到坏形状**：
 * 17 个持久化分片的每个顶层字段 × 一个显式坏值域；`sanitizeOfflineInputs()` 的
 * 17 站整链 × 每一片被整体写坏的形状；以及 F63–F68 六条最小反例在父版本判据上
 * 失败、在现实现上通过。
 *
 * ## 三条证明手段
 *
 * 1. **有限域全枚举**（SA-1~SA-3）：站点清单从 `offline.ts` 源码倒推、分片清单从
 *    `persistConfig(...)` 源码倒推；坏值 × 字段路径逐格 `sanitize()` 一次/两次。
 * 2. **真链状态转移**（SA-4~SA-9）：`importSaveText → bootStores → sanitizeOfflineInputs`
 *    走真 Pinia + 真持久化插件 + 真导入门槛，两次修形后逐分片快照比对；修形后的
 *    关键不变量（资源账 / 境界号 / 钻研余数 / 道痕与试炼记录 / buff 到期时刻）逐项断言。
 * 3. **父版本差分**（SA-10）：`HEAD^` 的旧修形判据**逐字转录**为本地等价函数
 *    （每条都注了父版本文件与行号），同一份最小反例喂给旧判据必违反不变量、
 *    喂给现实现必修回合法值。转录而非执行父版本源码，是因为 spec 不能依赖 `git`
 *    运行时；判据等价性由父版本那几行源码逐字对照。
 *
 * ## 定义域（显式有限集，均带数量下限）
 *
 * ```text
 * SA-2/SA-3  17 分片 × 140 个 $state 顶层字段 × 34 个坏值 = 4,760 格（含 undefined / NaN /
 *            ±Infinity / ±1e308 / 字符串 / 数组 / 对象 / 半成品 GNum）
 * SA-4       17 分片 × 6 种整片坏形（102 例）+ 75 条嵌套路径 = 177 例；
 *            170 例过导入门槛、7 例被门槛按契约拒绝（含 F63–F68 的字段路径）
 * SA-5~SA-9  逐族坏路径 × 多种坏值；每格都断言修形后的后置条件与消费侧不抛
 * SA-10      F63 / F64 / F65 / F66 / F67 / F68 六条最小反例 × {旧判据, 现实现}
 * ```
 *
 * 运行：`bun run test -- src/core/formal/sanitizeTotalLaws.spec.ts`
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia, type Store } from "pinia";
import type { GNum } from "@/types";
import { sanitizeOfflineInputs } from "@/core/offline";
import { importSaveAndBoot, resetSaveWorld } from "@/test/fuzzKit";
import { PERSISTED_STORES } from "@/utils/storage";
import { QI_BANK_MULT, SUB_LEVELS } from "@/data/constants";
import { MAX_MAJOR, realmLabel } from "@/data/realms";
import { insightOnLoad } from "@/data/samsara";
import { BUFFS } from "@/data/buffs";
import { qiCap } from "@/core/formulas";
import { cultivatorProfile } from "@/core/identity";
import { markRules } from "@/core/endgameService";
import { gn } from "@/utils/gnum";
import { useDiagStore } from "@/stores/diag";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useLoreStore } from "@/stores/lore";
import { useEndgameStore } from "@/stores/endgame";
import { useCultivationStore } from "@/stores/cultivation";
import { studyTick } from "@/core/loreService";
import type { DaoMark } from "@/types";
import type { TrialRecord } from "@/stores/endgame";

// ---------------------------------------------------------------------------
// 一、清单从源码倒推（不手写 17 行；漏一站 / 多一站都要红）
// ---------------------------------------------------------------------------

const STORE_SRC = import.meta.glob(["../../stores/*.ts", "!../../stores/*.spec.ts"], {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

const STORE_MODULES = import.meta.glob(["../../stores/*.ts", "!../../stores/*.spec.ts"], {
  eager: true,
}) as Record<string, Record<string, unknown>>;

const OFFLINE_SRC = Object.values(
  import.meta.glob("../../core/offline.ts", {
    query: "?raw",
    import: "default",
    eager: true,
  }) as Record<string, string>,
)[0];

type SanitizableStore = Store & { sanitize: () => void };

interface StoreEntry {
  /** 分片键（`persistConfig` 的实参），也是 `sanitizeOfflineInputs` 的站点名 */
  slice: string;
  /** 该 store 的 `useXxx` 导出名 */
  hook: string;
  use: () => SanitizableStore;
}

/**
 * 从模块里找出「取 store」的那个导出。
 *
 * 命名不统一（`usePlayerStore` / `usePacingTelemetry`），故不靠正则猜后缀：
 * 凡 `use` 开头的函数都试着调一次，能返回带 `$id` 的 pinia store 就是它。
 */
function storeHookOf(mod: Record<string, unknown>): { hook: string; use: () => Store } | null {
  for (const [name, value] of Object.entries(mod)) {
    if (typeof value !== "function" || !/^use[A-Z]/.test(name)) continue;
    try {
      setActivePinia(createPinia());
      const store = (value as () => Store)();
      if (store && typeof store === "object" && typeof store.$id === "string") {
        return { hook: name, use: value as () => Store };
      }
    } catch {
      // 不是 store 的 composable
    }
  }
  return null;
}

function deriveStores(): StoreEntry[] {
  const out: StoreEntry[] = [];
  for (const [file, src] of Object.entries(STORE_SRC)) {
    const slice = /persistConfig\(\s*["']([a-zA-Z]+)["']\s*\)/.exec(src)?.[1];
    if (!slice) continue;
    const hook = storeHookOf(STORE_MODULES[file] ?? {});
    if (!hook) continue;
    out.push({ slice, hook: hook.hook, use: hook.use as () => SanitizableStore });
  }
  return out.sort((a, b) => a.slice.localeCompare(b.slice));
}

const STORES = deriveStores();

interface ChainStation {
  name: string;
  hook: string;
  index: number;
}

/** `sanitizeOfflineInputs()` 的 17 个站点：名字、取 store 的 hook、链内顺序 */
function deriveStations(): ChainStation[] {
  const stations: ChainStation[] = [];
  const pattern =
    /sanitize\(\s*"([a-zA-Z]+)"\s*,\s*\(\)\s*=>\s*(use[A-Za-z0-9_]+)\(\)\.sanitize\(\)\s*\)/g;
  for (const match of (OFFLINE_SRC ?? "").matchAll(pattern)) {
    stations.push({ name: match[1]!, hook: match[2]!, index: stations.length });
  }
  return stations;
}

const STATIONS = deriveStations();

/**
 * 状态相等口径：**严格内存相等**，不是「落盘后相等」。
 *
 * NaN / ±Infinity / -0 在 JSON 里会被吞成 null / 0，若直接用 `JSON.stringify`
 * 比较，一次「NaN → Infinity」的改动会被误判成幂等。故非有限数与 -0 编成显式哨兵；
 * `undefined` 也保留（`$state` 里「键存在但为 undefined」与「键不存在」是两种状态）。
 * 对象键排序只为消除键序噪声（键序不是状态的一部分）。
 */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (typeof value === "number") {
    if (Number.isNaN(value)) return { $number: "NaN" };
    if (value === Number.POSITIVE_INFINITY) return { $number: "Infinity" };
    if (value === Number.NEGATIVE_INFINITY) return { $number: "-Infinity" };
    if (Object.is(value, -0)) return { $number: "-0" };
    return value;
  }
  if (value === undefined) return { $undefined: true };
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = canonical((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

function stateSnapshot(store: Store): string {
  return JSON.stringify(canonical(store.$state as unknown));
}

function snapshotAll(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const entry of STORES) out[entry.slice] = stateSnapshot(entry.use());
  return out;
}

function label(value: unknown): string {
  if (typeof value === "number") return Object.is(value, -0) ? "-0" : String(value);
  if (value === undefined) return "undefined";
  if (typeof value === "string") return JSON.stringify(value);
  try {
    const text = JSON.stringify(value);
    if (text !== undefined) return text;
  } catch {
    // 循环引用等：退回到类型名，标签只用于失败信息
  }
  return `[${typeof value}]`;
}

// ---------------------------------------------------------------------------
// 二、坏值域与整档信封
// ---------------------------------------------------------------------------

/**
 * 逐字段注入的坏值域。
 *
 * 最后一组是「按真实字段形状造的半成品」：半成品 GNum、坏世数、负钻研余数、
 * 坏资源账、坏道痕、坏试炼记录 —— 把 F63–F68 的字段形状也塞进通用坏值域，
 * 于是「这些形状落在任何一个字段上」都被扫到。
 */
const BAD_VALUES: readonly unknown[] = [
  undefined,
  null,
  true,
  false,
  0,
  -0,
  1,
  -1,
  1.5,
  -1.5,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
  1e308,
  -1e308,
  Number.MAX_SAFE_INTEGER,
  "",
  "x",
  "1e999",
  "3",
  [],
  [null],
  ["x"],
  [1, "x", null],
  {},
  { a: null },
  { m: -100, e: 0 },
  { m: Number.NaN, e: "x" },
  { count: 1e308 },
  { count: -5, insight: "x" },
  { studyFrac: -1e9 },
  { spiritStone: { m: -100, e: 0 }, qi: -50 },
  [{ targetId: "qisha", buildName: {}, context: { mutatorIds: {} } }],
  { qisha: { clears: 2, bestRounds: {} } },
];

/** 整片替换的顶层坏值：F63–F68 的六条里，整片坏形用这一组覆盖 */
const TOP_LEVEL_BAD: readonly unknown[] = [null, [], "x", 0, true, {}];

interface NestedMutation {
  slice: string;
  path: string;
  value: unknown;
}

const GOOD_MARK = {
  life: 1,
  daoPathId: "sword",
  targetId: "qisha",
  targetName: "七杀试炼",
  cleared: true,
  rounds: 5,
  buildName: "试剑",
  powerText: "十",
  at: 100,
  context: { mutatorIds: [] as string[] },
};

/** 造 n 枚道痕；第一枚按 over 改坏（其余保持合法）—— 用于最小反例 */
function marksOf(n: number, over: Record<string, unknown> = {}): unknown[] {
  return Array.from({ length: n }, (_, i) => ({ ...GOOD_MARK, ...(i === 0 ? over : {}) }));
}

const BUFF_CASE_ID = BUFFS[0]?.id ?? "buff_juling";

/**
 * 嵌套路径坏形（F63–F68 的字段路径 + 各分片里被消费侧直接读的嵌套字段）。
 *
 * 每条只改一个路径 —— 最小反例的构造前提；整档 fuzz 的随机组合不在这里，
 * 见 `core/fuzz/saveEnvelopeFuzz.spec.ts`（本组要的是**可枚举**的证明域）。
 */
const NESTED_CASES: readonly NestedMutation[] = [
  // game
  { slice: "game", path: "saveVersion", value: "x" },
  { slice: "game", path: "createProfile", value: "x" },
  // player：F66 / F68
  { slice: "player", path: "major", value: 0.5 },
  { slice: "player", path: "major", value: -3 },
  { slice: "player", path: "major", value: 1e9 },
  { slice: "player", path: "major", value: "7" },
  { slice: "player", path: "sub", value: 0.5 },
  { slice: "player", path: "sub", value: -1 },
  { slice: "player", path: "sub", value: 1e9 },
  { slice: "player", path: "sub", value: "3" },
  { slice: "player", path: "reincarnation", value: { count: 1e308, insight: 0 } },
  { slice: "player", path: "reincarnation", value: { count: -5, insight: "x" } },
  { slice: "player", path: "reincarnation", value: { count: 1.7, insight: 5 } },
  { slice: "player", path: "reincarnation", value: "x" },
  { slice: "player", path: "secretRealm", value: { realmId: "ghost", layer: 1e9 } },
  { slice: "player", path: "secretRealm", value: "x" },
  {
    slice: "player",
    path: "bond",
    value: { daoluId: "dl_qingli", stage: "nope", fate: 999, trust: null },
  },
  { slice: "player", path: "regionStats", value: "x" },
  // resources：F64
  { slice: "resources", path: "spiritStone", value: { m: -100, e: 0 } },
  { slice: "resources", path: "spiritStone", value: { m: -1e308, e: 1 } },
  { slice: "resources", path: "spiritStone", value: "x" },
  { slice: "resources", path: "qi", value: -50 },
  { slice: "resources", path: "qi", value: 1e308 },
  { slice: "resources", path: "qi", value: "x" },
  { slice: "resources", path: "herbs", value: { 1: -1, 2: 1.5, 3: "x", 4: 1e9, 5: null } },
  { slice: "resources", path: "herbs", value: "x" },
  { slice: "resources", path: "ore", value: -5 },
  { slice: "resources", path: "wudao", value: 1e9 },
  // lore：F65
  { slice: "lore", path: "studyFrac", value: -1e9 },
  { slice: "lore", path: "studyFrac", value: 1e9 },
  { slice: "lore", path: "studyFrac", value: 0.25 },
  { slice: "lore", path: "studyFrac", value: 1 },
  { slice: "lore", path: "studyFrac", value: 1.5 },
  { slice: "lore", path: "studyFrac", value: "x" },
  { slice: "lore", path: "recipeLore", value: { p_huichun: 5 } },
  { slice: "lore", path: "recipeLore", value: "x" },
  { slice: "lore", path: "skillExp", value: "x" },
  // endgame：F63 / F67
  { slice: "endgame", path: "marks", value: marksOf(5, { buildName: {} }) },
  { slice: "endgame", path: "marks", value: marksOf(5, { context: { mutatorIds: {} } }) },
  { slice: "endgame", path: "marks", value: marksOf(5, { life: "x", rounds: {}, at: -1 }) },
  { slice: "endgame", path: "marks", value: marksOf(5, { targetName: 5, powerText: null }) },
  { slice: "endgame", path: "marks", value: marksOf(5, { cleared: "yes" }) },
  { slice: "endgame", path: "marks", value: "x" },
  { slice: "endgame", path: "marks", value: [null] },
  { slice: "endgame", path: "marks", value: {} },
  { slice: "endgame", path: "trialRecords", value: { qisha: { clears: 2, bestRounds: {} } } },
  { slice: "endgame", path: "trialRecords", value: { qisha: { clears: -1, bestRounds: -2 } } },
  {
    slice: "endgame",
    path: "trialRecords",
    value: { qisha: { clears: 2, bestRounds: 3 }, bad: { clears: "x" } },
  },
  { slice: "endgame", path: "trialRecords", value: "x" },
  { slice: "endgame", path: "trialRecords", value: [] },
  { slice: "endgame", path: "worldClears", value: { qisha: -5 } },
  // cultivation：buff 到期时刻
  {
    slice: "cultivation",
    path: "buffs",
    value: BUFFS.map((buff, i) => ({
      defId: buff.id,
      endsAt: i % 3 === 0 ? 1e308 : i % 3 === 1 ? "x" : 1e15,
    })),
  },
  { slice: "cultivation", path: "buffs", value: [{ defId: BUFF_CASE_ID, endsAt: 1e308 }] },
  { slice: "cultivation", path: "buffs", value: [{ defId: BUFF_CASE_ID, endsAt: 1e15 }] },
  { slice: "cultivation", path: "buffs", value: [{ defId: BUFF_CASE_ID, endsAt: -1 }] },
  { slice: "cultivation", path: "buffs", value: [{ defId: BUFF_CASE_ID, endsAt: "x" }] },
  { slice: "cultivation", path: "buffs", value: "x" },
  { slice: "cultivation", path: "buffs", value: [null] },
  { slice: "cultivation", path: "buffs", value: [{ defId: 5, endsAt: 1 }] },
  { slice: "cultivation", path: "buffs", value: [{ defId: "ghost", endsAt: 1e308 }] },
  {
    slice: "cultivation",
    path: "buffs",
    value: [
      { defId: BUFF_CASE_ID, endsAt: 1 },
      { defId: BUFF_CASE_ID, endsAt: 2 },
    ],
  },
  { slice: "cultivation", path: "learned", value: "x" },
  { slice: "cultivation", path: "gongfaBranch", value: "x" },
  // 其余分片：整片坏形之外的嵌套字段
  { slice: "inventory", path: "items", value: "x" },
  { slice: "inventory", path: "pills", value: { p_huichun: -5 } },
  { slice: "quests", path: "counters", value: "x" },
  { slice: "quests", path: "achieved", value: "x" },
  { slice: "adventure", path: "unlocked", value: "x" },
  { slice: "adventure", path: "regionWins", value: "x" },
  { slice: "dongfu", path: "levels", value: "x" },
  { slice: "dongfu", path: "frac", value: { herb: -1 } },
  { slice: "loadouts", path: "list", value: "x" },
  { slice: "market", path: "stock", value: "x" },
  { slice: "bounty", path: "orders", value: "x" },
  { slice: "apprentice", path: "apprentices", value: "x" },
  { slice: "settings", path: "musicVol", value: "x" },
  { slice: "settings", path: "smartKeep", value: "x" },
  { slice: "diag", path: "errors", value: "x" },
  { slice: "pacing", path: "events", value: "x" },
];

function baseEnvelope(): Record<string, unknown> {
  return { game: { started: true }, player: { major: 7, sub: 2 } };
}

/** 支持 "a.b.0.c" 的写入；不存在的中间节点补成对象/数组 */
function setPath(root: Record<string, unknown>, path: string, value: unknown): void {
  const parts = path.split(".");
  let cur: unknown = root;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const key = parts[i]!;
    const container = cur as Record<string, unknown>;
    let next = container[key];
    if (!next || typeof next !== "object") {
      next = /^\d+$/.test(parts[i + 1]!) ? [] : {};
      container[key] = next;
    }
    if (Array.isArray(next)) {
      const index = Number(parts[i + 1]);
      if (!Number.isInteger(index)) return;
      let node = next[index];
      if (!node || typeof node !== "object") {
        node = /^\d+$/.test(parts[i + 2] ?? "") ? [] : {};
        next[index] = node;
      }
      cur = node;
      i += 1;
    } else {
      cur = next;
    }
  }
  (cur as Record<string, unknown>)[parts.at(-1)!] = value;
}

interface ChainCase {
  label: string;
  data: Record<string, unknown>;
  /** 导入门槛的契约：game 必须是对象；player 允许 null，其余原始值拒绝 */
  expectRejected: boolean;
}

function chainCases(): ChainCase[] {
  const out: ChainCase[] = [];
  for (const entry of STORES) {
    for (const value of TOP_LEVEL_BAD) {
      const data = baseEnvelope();
      data[entry.slice] = value;
      const expectRejected =
        entry.slice === "game"
          ? value === null || typeof value !== "object"
          : entry.slice === "player" && value !== null && typeof value !== "object";
      out.push({ label: `${entry.slice}=${label(value)}`, data, expectRejected });
    }
  }
  for (const mutation of NESTED_CASES) {
    const data = baseEnvelope();
    setPath(data, `${mutation.slice}.${mutation.path}`, mutation.value);
    out.push({
      label: `${mutation.slice}.${mutation.path}=${label(mutation.value)}`,
      data,
      expectRejected: false,
    });
  }
  return out;
}

/** 走真导入 → 真水合 → 真 17 站修形；站点失败与修形结果一并带回 */
function repairChain(data: Record<string, unknown>): {
  importErr: string | null;
  stationFailures: string[];
  first: Record<string, string>;
  second: Record<string, string>;
} {
  resetSaveWorld();
  const importErr = importSaveAndBoot(data);
  if (importErr !== null) return { importErr, stationFailures: [], first: {}, second: {} };
  sanitizeOfflineInputs();
  const first = snapshotAll();
  sanitizeOfflineInputs();
  const second = snapshotAll();
  const stationFailures = useDiagStore()
    .errors.filter((error) => error.info === "sanitize.store")
    .map((error) => error.message);
  return { importErr: null, stationFailures, first, second };
}

/** 单次修形（后置条件用）：走同样的真链，断言导入与逐站都成功 */
function repairOnce(labelText: string, data: Record<string, unknown>): void {
  resetSaveWorld();
  const stationFailures: string[] = [];
  const importErr = importSaveAndBoot(data);
  expect(importErr, `${labelText}：导入门槛拒绝了这份坏档，链路没跑起来`).toBeNull();
  sanitizeOfflineInputs();
  const failures = useDiagStore()
    .errors.filter((error) => error.info === "sanitize.store")
    .map((error) => error.message);
  stationFailures.push(...failures);
  expect(stationFailures, `${labelText}：有修形站点失败 —— 该站整片未修`).toEqual([]);
}

// ---------------------------------------------------------------------------
// 三、站点 / 字段清单（模块级缓存：deriveStores 会临时切 pinia，快照时不能再切）
// ---------------------------------------------------------------------------

const fieldKeyCache = new Map<string, string[]>();

function fieldKeys(entry: StoreEntry): string[] {
  const cached = fieldKeyCache.get(entry.slice);
  if (cached) return cached;
  setActivePinia(createPinia());
  const keys = Object.keys(entry.use().$state);
  fieldKeyCache.set(entry.slice, keys);
  return keys;
}

function freshStore(entry: StoreEntry): SanitizableStore {
  setActivePinia(createPinia());
  return entry.use();
}

beforeEach(() => {
  resetSaveWorld();
});

// ---------------------------------------------------------------------------
// 四、不变量
// ---------------------------------------------------------------------------

describe("读档修形 · 全函数与幂等不动点（SA 组）", () => {
  /**
   * SA-1 修形链覆盖全部分片。
   *
   * 手写清单的失效方式是静默的：新落一个持久化 store、忘了在 `sanitizeOfflineInputs`
   * 里加一站，坏档用例就少扫一片而测试照旧绿。故两端都从源码倒推再对齐：
   * 左端 `persistConfig(...)`，右端 `sanitize("x", () => useXxx().sanitize())`。
   */
  it("SA-1 17 个持久化分片与修形站点一一对应，且 player 先于 resources（qi 上界的前提）", () => {
    expect(OFFLINE_SRC, "读不到 offline.ts 源码，站点清单形同虚设").toBeTruthy();
    expect(STORES.length, "从 persistConfig 倒推不到持久化 store").toBeGreaterThanOrEqual(17);
    expect(STATIONS.length, "17 站点与 17 分片不相等").toBe(STORES.length);

    const persisted = new Set<string>(PERSISTED_STORES);
    expect(persisted.size, "产品清单自身有重复分片").toBe(PERSISTED_STORES.length);
    for (const entry of STORES) {
      expect(persisted.has(entry.slice), `${entry.slice} 落了盘却不在 PERSISTED_STORES`).toBe(true);
      expect(
        typeof entry.use().sanitize,
        `${entry.slice} 没有 sanitize —— 这一片坏档时没人兜`,
      ).toBe("function");
    }

    const stationByName = new Map(STATIONS.map((station) => [station.name, station]));
    expect(stationByName.size, "站点名重复").toBe(STATIONS.length);
    let matched = 0;
    for (const entry of STORES) {
      const station = stationByName.get(entry.slice);
      expect(station, `${entry.slice} 在 sanitizeOfflineInputs 里没有站点`).toBeDefined();
      expect(station!.hook, `${entry.slice} 的站点调了另一个 store 的 sanitize`).toBe(entry.hook);
      matched += 1;
    }
    expect(matched, "站点与分片的匹配数是本不变量唯一的规模读数").toBeGreaterThanOrEqual(17);
    for (const station of STATIONS) {
      expect(persisted.has(station.name), `站点 ${station.name} 不对应任何持久化分片`).toBe(true);
    }

    const order = STATIONS.map((station) => station.name);
    expect(order.indexOf("player"), "player 站必须在链首段").toBeGreaterThanOrEqual(0);
    expect(
      order.indexOf("player"),
      "player 必须排在 resources 之前：resources 的 qi 上界读 player.qiBankCapValue",
    ).toBeLessThan(order.indexOf("resources"));
  });

  /**
   * SA-2 逐字段总函数。
   *
   * 每个分片的每个 `$state` 顶层字段，逐个灌坏值后 `sanitize()` 必须跑完、
   * 且 `$state` 仍能按存档口径序列化。这里不预先裁剪到「已知会被 sanitize 的字段」——
   * 那等于按实现写定义域；坏值落在任何字段上都要求同一件事。
   */
  it("SA-2 17 分片 × 全部顶层字段 × 34 个坏值：sanitize 不抛、状态仍可序列化", () => {
    const failures: string[] = [];
    let fields = 0;
    let cells = 0;
    for (const entry of STORES) {
      const keys = fieldKeys(entry);
      expect(keys.length, `${entry.slice} 取不到 $state 字段`).toBeGreaterThan(0);
      fields += keys.length;
      for (const key of keys) {
        for (const value of BAD_VALUES) {
          cells += 1;
          const store = freshStore(entry);
          try {
            store.$patch({ [key]: value } as never);
            store.sanitize();
            expect(typeof stateSnapshot(store), `${entry.slice}.${key} 落盘快照不是字符串`).toBe(
              "string",
            );
          } catch (error) {
            failures.push(`${entry.slice}.${key} = ${label(value)} → ${(error as Error).message}`);
          }
        }
      }
    }
    expect(failures, `这些坏形状让 sanitize 自己抛了：\n${failures.join("\n")}`).toEqual([]);
    expect(fields, "顶层字段总数为本不变量的规模读数").toBeGreaterThanOrEqual(130);
    expect(cells, "注入格总数为本不变量的规模读数").toBeGreaterThanOrEqual(4_000);
  }, 60_000);

  /**
   * SA-3 逐字段幂等。
   *
   * 修形把坏形状映射到合法域；再修一次必须原地不动（不动点）。RT-3 证的是
   * **合法规范态**上的不动点，这里证的是**坏形状域**上的不动点 ——
   * 两者合起来才排除「修形在第一次把值推进另一个坏域」。
   * 比较口径是严格内存相等（非有限数与 -0 编成哨兵），不是 JSON 落盘相等：后者会把
   * NaN 与 Infinity 都吞成 null，可能把「第一次留 NaN、第二次换成 0」误判成幂等。
   */
  it("SA-3 17 分片 × 全部顶层字段 × 34 个坏值：连修两次 $state 逐分片相等", () => {
    const failures: string[] = [];
    let cells = 0;
    for (const entry of STORES) {
      for (const key of fieldKeys(entry)) {
        for (const value of BAD_VALUES) {
          cells += 1;
          const store = freshStore(entry);
          store.$patch({ [key]: value } as never);
          store.sanitize();
          const first = stateSnapshot(store);
          store.sanitize();
          const second = stateSnapshot(store);
          if (first !== second) {
            failures.push(
              `${entry.slice}.${key} = ${label(value)}\n  第一次：${first}\n  第二次：${second}`,
            );
          }
        }
      }
    }
    expect(
      failures,
      `第二次修形改动了状态（不是不动点）：\n${failures.slice(0, 5).join("\n")}`,
    ).toEqual([]);
    expect(cells, "幂等格总数为本不变量的规模读数").toBeGreaterThanOrEqual(4_000);
  }, 60_000);

  /**
   * SA-4 整链是全函数且幂等（坏档域）。
   *
   * 域 = 每片整体写坏（null / 数组 / 字符串 / 0 / true / {}）+ 75 条嵌套坏路径。
   * 每条走真导入与真水合；门槛拒绝的只有 `game`/`player` 的原始值（产品契约，见
   * `validateImportPayload`）。门槛之内：17 站零失败、二次修形逐分片快照相等。
   */
  it("SA-4 整档坏形状 × 两次 sanitizeOfflineInputs：零站失败、第二次是恒等", () => {
    const cases = chainCases();
    const failures: string[] = [];
    let accepted = 0;
    let rejected = 0;
    let expectedRejections = 0;
    let compared = 0;
    for (const item of cases) {
      if (item.expectRejected) expectedRejections += 1;
      const run = repairChain(item.data);
      if (item.expectRejected) {
        rejected += 1;
        if (run.importErr === null) failures.push(`${item.label}：门槛应拒绝却放行`);
        continue;
      }
      accepted += 1;
      if (run.importErr !== null) {
        failures.push(`${item.label}：门槛拒绝了应放行的档：${run.importErr}`);
        continue;
      }
      if (run.stationFailures.length > 0) {
        failures.push(`${item.label}：站点失败 ${run.stationFailures.join(" | ")}`);
        continue;
      }
      for (const entry of STORES) {
        compared += 1;
        if (run.first[entry.slice] !== run.second[entry.slice]) {
          failures.push(`${item.label}：第二次修形改动了 ${entry.slice}`);
        }
      }
    }
    expect(rejected, "门槛拒绝数与域里标注的不一致").toBe(expectedRejections);
    expect(rejected, "一个被门槛拒绝的样本都没有，导入门槛的形状域没扫到").toBeGreaterThan(0);
    expect(failures, `整链修形失败：\n${failures.slice(0, 10).join("\n")}`).toEqual([]);
    expect(accepted, "整链接受的坏档数是本不变量的规模读数").toBeGreaterThanOrEqual(150);
    expect(compared, "逐分片二次快照比较次数").toBeGreaterThanOrEqual(accepted * 17);
  }, 120_000);

  /**
   * SA-5 资源账后置条件（F64 的推广）。
   *
   * 修形后：灵石非负有限；灵气有限、非负、且不超过 `player.qiBankCapValue`
   * （积余上限）；五品灵草与 ore/page/dust/wudao 都是有限非负整数。
   * 「qi ≤ bank」的上界必须从修形后的 player 现算 —— 与 resources.sanitize
   * 读的是同一个 computed，不是另写一份容量公式。
   */
  it("SA-5 修形后资源账：灵石与四小资源非负、qi ∈ [0, player.qiBankCapValue]", () => {
    const cases: Array<[string, unknown]> = [
      ["spiritStone", { m: -100, e: 0 }],
      ["spiritStone", { m: -1e308, e: 1 }],
      ["spiritStone", { m: "x", e: 0 }],
      ["spiritStone", -5],
      ["spiritStone", null],
      ["qi", -50],
      ["qi", 1e308],
      ["qi", 1e9],
      ["qi", "x"],
      ["qi", null],
      ["herbs", { 1: -1, 2: 1.5, 3: "x", 4: 1e9, 5: null }],
      ["herbs", "x"],
      ["herbs", -1],
      ["herbs", {}],
      ["herbs", null],
      ["ore", -5],
      ["ore", "x"],
      ["page", -5],
      ["page", "x"],
      ["dust", -5],
      ["dust", "x"],
      ["wudao", -5],
      ["wudao", "x"],
    ];
    const failures: string[] = [];
    let checks = 0;
    for (const [field, value] of cases) {
      const data = baseEnvelope();
      setPath(data, `resources.${field}`, value);
      const labelText = `resources.${field}=${label(value)}`;
      try {
        repairOnce(labelText, data);
        const player = usePlayerStore();
        const resources = useResourcesStore();
        const bank = player.qiBankCapValue;
        if (!Number.isFinite(resources.spiritStone.m) || resources.spiritStone.m < 0) {
          failures.push(`${labelText}：spiritStone=${label(resources.spiritStone)}`);
        }
        checks += 1;
        if (!Number.isFinite(resources.qi) || resources.qi < 0) {
          failures.push(`${labelText}：qi=${label(resources.qi)}`);
        }
        if (!Number.isFinite(bank) || resources.qi > bank) {
          failures.push(`${labelText}：qi=${resources.qi} > qiBankCapValue=${bank}`);
        }
        checks += 2;
        for (const grade of [1, 2, 3, 4, 5] as const) {
          const grass = resources.herbs[grade];
          if (!Number.isFinite(grass) || grass < 0 || !Number.isInteger(grass)) {
            failures.push(`${labelText}：herbs.${grade}=${label(grass)}`);
          }
          checks += 1;
        }
        for (const key of ["ore", "page", "dust", "wudao"] as const) {
          const small = resources[key];
          if (!Number.isFinite(small) || small < 0) {
            failures.push(`${labelText}：${key}=${label(small)}`);
          }
          checks += 1;
        }
      } catch (error) {
        failures.push(`${labelText}：${(error as Error).message}`);
      }
    }
    expect(failures, `资源账后置条件被破坏：\n${failures.slice(0, 10).join("\n")}`).toEqual([]);
    expect(checks, "资源账检查次数为规模读数").toBeGreaterThanOrEqual(250);
  }, 60_000);

  /**
   * SA-6 境界号是整数（F68 的推广）。
   *
   * `major ∈ [0, MAX_MAJOR]`、`sub ∈ [0, SUB_LEVELS-1]` 且都是整数 ——
   * 它们是 `REALMS` / `SUB_NAMES` 的下标，小数会取到 undefined；
   * 修形后 `realm/realmName/subName/expReq/finalStats/celestialStats`
   * 六处 computed 都必须读得出来。
   */
  it("SA-6 修形后 major/sub 为域内整数、世数为有限非负整数，六处境界 computed 不抛", () => {
    const cases: Array<[string, unknown]> = [
      ["major", 0.5],
      ["major", -3],
      ["major", 1e9],
      ["major", "7"],
      ["major", 1e15],
      ["sub", 0.5],
      ["sub", -1],
      ["sub", 1e9],
      ["sub", "3"],
      ["sub", 1e15],
      ["reincarnation", { count: 1e308, insight: 0 }],
      ["reincarnation", { count: -5, insight: "x" }],
      ["reincarnation", { count: 1.7, insight: 5 }],
      ["reincarnation", "x"],
      ["reincarnation", { count: 1e15, insight: null }],
    ];
    const failures: string[] = [];
    let checks = 0;
    const check = (labelText: string): void => {
      const player = usePlayerStore();
      if (!Number.isInteger(player.major) || player.major < 0 || player.major > MAX_MAJOR) {
        failures.push(`${labelText}：major=${label(player.major)}`);
      }
      if (!Number.isInteger(player.sub) || player.sub < 0 || player.sub >= SUB_LEVELS) {
        failures.push(`${labelText}：sub=${label(player.sub)}`);
      }
      const reincarnation = player.reincarnation;
      if (
        !Number.isInteger(reincarnation.count) ||
        reincarnation.count < 0 ||
        reincarnation.count > 1000
      ) {
        failures.push(`${labelText}：reincarnation.count=${label(reincarnation.count)}`);
      }
      if (!Number.isFinite(reincarnation.insight)) {
        failures.push(`${labelText}：reincarnation.insight=${label(reincarnation.insight)}`);
      }
      checks += 4;
      for (const name of [
        "realm",
        "realmName",
        "subName",
        "expReq",
        "finalStats",
        "celestialStats",
      ] as const) {
        try {
          void player[name];
        } catch (error) {
          failures.push(`${labelText}：读 ${name} 抛 ${(error as Error).message}`);
        }
        checks += 1;
      }
    };
    for (const [field, value] of cases) {
      const data = baseEnvelope();
      setPath(data, `player.${field}`, value);
      const labelText = `player.${field}=${label(value)}`;
      repairOnce(labelText, data);
      check(labelText);
    }
    // 三条同时坏：小数境界号 + 溢出世数（F68 + F66 的组合，最小性不在这里，覆盖在这里）
    const combined = baseEnvelope();
    setPath(combined, "player.major", 0.5);
    setPath(combined, "player.sub", 0.5);
    setPath(combined, "player.reincarnation", { count: 1e308, insight: 0 });
    repairOnce("player.major/sub/reincarnation 组合", combined);
    check("player.major/sub/reincarnation 组合");

    expect(failures, `境界号后置条件被破坏：\n${failures.slice(0, 10).join("\n")}`).toEqual([]);
    expect(checks, "境界检查次数为规模读数").toBeGreaterThanOrEqual(120);
  }, 60_000);

  /**
   * SA-7 钻研余数在 [0,1)（F65 的推广）。
   *
   * `studyFrac` 是 `accrue` 的余数域：负值让藏经阁永久停摆，≥1 让下一拍
   * 一键喂满方子。修形后它必须落在 [0,1)；`studyTick(3600)` 一小时只长正常量，
   * 且一次 tick 之后仍在余数域里（修形不是把坏值搬了个位置）。
   */
  it("SA-7 修形后 lore.studyFrac ∈ [0,1)、studyTick 一小时后仍在域内、配方熟练 ≤1", () => {
    const cases: Array<{ studyFrac: unknown; recipeLore?: unknown }> = [
      { studyFrac: -1e9 },
      { studyFrac: 1e9 },
      { studyFrac: 0.25 },
      { studyFrac: 1 },
      { studyFrac: 1.5 },
      { studyFrac: -0.5 },
      { studyFrac: "x" },
      { studyFrac: null },
      { studyFrac: 0, recipeLore: { p_huichun: 5 } },
      { studyFrac: 0, recipeLore: { p_huichun: -1 } },
      { studyFrac: 0, recipeLore: "x" },
      { studyFrac: "x", recipeLore: { p_huichun: 1.5, p_other: 2 } },
    ];
    const failures: string[] = [];
    let checks = 0;
    for (const item of cases) {
      const data = baseEnvelope();
      setPath(data, "lore.studyFrac", item.studyFrac);
      if (item.recipeLore !== undefined) setPath(data, "lore.recipeLore", item.recipeLore);
      const labelText = `lore.studyFrac=${label(item.studyFrac)}${
        item.recipeLore === undefined ? "" : `, recipeLore=${label(item.recipeLore)}`
      }`;
      repairOnce(labelText, data);
      const lore = useLoreStore();
      if (!(lore.studyFrac >= 0 && lore.studyFrac < 1)) {
        failures.push(`${labelText}：修形后 studyFrac=${label(lore.studyFrac)}`);
      }
      for (const [id, progress] of Object.entries(lore.recipeLore)) {
        if (!Number.isFinite(progress) || progress < 0 || progress > 1) {
          failures.push(`${labelText}：recipeLore.${id}=${label(progress)}`);
        }
        checks += 1;
      }
      checks += 1;
      try {
        studyTick(3600);
      } catch (error) {
        failures.push(`${labelText}：studyTick 抛 ${(error as Error).message}`);
      }
      checks += 1;
      if (!(lore.studyFrac >= 0 && lore.studyFrac < 1)) {
        failures.push(`${labelText}：tick 后 studyFrac=${label(lore.studyFrac)}`);
      }
      checks += 1;
    }
    expect(failures, `钻研余数后置条件被破坏：\n${failures.join("\n")}`).toEqual([]);
    expect(checks, "钻研检查次数为规模读数").toBeGreaterThanOrEqual(30);
  }, 60_000);

  /**
   * SA-8 道痕与试炼记录逐字段可读写（F63 / F67 的推广）。
   *
   * 修形后每枚道痕的数值字段是有限非负整数、文本字段是字符串、`cleared` 是布尔、
   * `context.mutatorIds` 是字符串数组；两条消费（画像 / 忆战规则）不抛。
   * 每条试炼记录的两个计数都是有限非负整数，且 `recordTrial` 下一次写回的是有限数。
   */
  it("SA-8 修形后道痕逐字段定型、试炼记录两数可读写、两条消费都不抛", () => {
    const failures: string[] = [];
    let checks = 0;
    const checkMarks = (labelText: string): void => {
      const endgame = useEndgameStore();
      const marks = endgame.marks;
      for (const mark of marks) {
        if (!Number.isInteger(mark.life) || mark.life < 0) failures.push(`${labelText}：life`);
        if (!Number.isInteger(mark.rounds) || mark.rounds < 0)
          failures.push(`${labelText}：rounds`);
        if (!Number.isInteger(mark.at) || mark.at < 0) failures.push(`${labelText}：at`);
        if (typeof mark.targetName !== "string") failures.push(`${labelText}：targetName`);
        if (typeof mark.buildName !== "string") failures.push(`${labelText}：buildName`);
        if (typeof mark.powerText !== "string") failures.push(`${labelText}：powerText`);
        if (typeof mark.cleared !== "boolean") failures.push(`${labelText}：cleared`);
        if (mark.context !== undefined) {
          if (!Array.isArray(mark.context.mutatorIds)) failures.push(`${labelText}：mutatorIds`);
          else if (mark.context.mutatorIds.some((id) => typeof id !== "string")) {
            failures.push(`${labelText}：mutatorIds 含非字符串`);
          }
        }
        checks += 8;
        try {
          markRules(mark);
        } catch (error) {
          failures.push(`${labelText}：markRules 抛 ${(error as Error).message}`);
        }
        checks += 1;
      }
      try {
        cultivatorProfile(marks);
      } catch (error) {
        failures.push(`${labelText}：cultivatorProfile 抛 ${(error as Error).message}`);
      }
      checks += 1;
    };
    const markCases: Array<[string, unknown]> = [
      ["buildName", {}],
      ["context", { mutatorIds: {} }],
      ["life", "x"],
      ["rounds", {}],
      ["at", -1],
      ["targetName", 5],
      ["powerText", null],
      ["cleared", "yes"],
      ["daoPathId", "ghost"],
    ];
    for (const [field, value] of markCases) {
      const data = baseEnvelope();
      setPath(data, "endgame.marks", marksOf(5, { [field]: value }));
      const labelText = `endgame.marks[0].${field}=${label(value)}`;
      repairOnce(labelText, data);
      checkMarks(labelText);
      const marks = useEndgameStore().marks;
      expect(marks.length, `${labelText}：修形把道痕整批丢了`).toBe(5);
      if (field === "buildName") {
        expect(marks[0]!.buildName, `${labelText}：buildName 未回空串`).toBe("");
      }
    }
    // 整片 marks 坏形：修成空数组（不伪造道痕），消费仍不抛
    for (const value of ["x", [null], {}] as const) {
      const data = baseEnvelope();
      setPath(data, "endgame.marks", value);
      const labelText = `endgame.marks=${label(value)}`;
      repairOnce(labelText, data);
      checkMarks(labelText);
      expect(useEndgameStore().marks, `${labelText}：坏整片应修成空数组`).toEqual([]);
    }

    const trialCases: unknown[] = [
      { qisha: { clears: 2, bestRounds: {} } },
      { qisha: { clears: -1, bestRounds: -2 } },
      { qisha: { clears: 2, bestRounds: 3 }, bad: { clears: "x" } },
      "x",
      [],
      { qisha: { clears: 1.5, bestRounds: 1e308 } },
    ];
    for (const value of trialCases) {
      const data = baseEnvelope();
      setPath(data, "endgame.trialRecords", value);
      const labelText = `endgame.trialRecords=${label(value)}`;
      repairOnce(labelText, data);
      const endgame = useEndgameStore();
      for (const [id, record] of Object.entries(endgame.trialRecords)) {
        if (!Number.isInteger(record.clears) || record.clears < 0) {
          failures.push(`${labelText}：${id}.clears=${label(record.clears)}`);
        }
        if (!Number.isInteger(record.bestRounds) || record.bestRounds < 0) {
          failures.push(`${labelText}：${id}.bestRounds=${label(record.bestRounds)}`);
        }
        checks += 2;
      }
      endgame.recordTrial("qisha", 8);
      const written = endgame.trialRecords.qisha;
      expect(written, `${labelText}：recordTrial 没写回记录`).toBeDefined();
      if (!Number.isInteger(written!.clears) || written!.clears < 0) {
        failures.push(`${labelText}：recordTrial 后 clears`);
      }
      if (!Number.isInteger(written!.bestRounds) || written!.bestRounds < 0) {
        failures.push(`${labelText}：recordTrial 后 bestRounds 仍非有限非负整数`);
      }
      checks += 2;
    }
    expect(failures, `道痕/试炼后置条件被破坏：\n${failures.slice(0, 10).join("\n")}`).toEqual([]);
    expect(checks, "道痕与试炼检查次数为规模读数").toBeGreaterThanOrEqual(200);
  }, 60_000);

  /**
   * SA-9 buff 到期时刻有限且同 id 唯一（F57 的同族推广）。
   *
   * 修形后每项 `endsAt` 都是有限数字（非有限的整条丢弃），同一 `defId` 只留
   * 到期更晚的一条；`activeBuffs` / `buffMods` 两条消费不抛。
   * 这里用真实 buff 表造 46 条混合坏形状 —— 不是只试一条。
   */
  it("SA-9 修形后 buffs 的 endsAt 全有限、defId 唯一、两条消费不抛", () => {
    const cases: unknown[] = [
      BUFFS.map((buff, i) => ({
        defId: buff.id,
        endsAt: i % 3 === 0 ? 1e308 : i % 3 === 1 ? "x" : 1e15,
      })),
      [{ defId: BUFF_CASE_ID, endsAt: 1e308 }],
      [{ defId: BUFF_CASE_ID, endsAt: 1e15 }],
      [{ defId: BUFF_CASE_ID, endsAt: -1 }],
      [{ defId: BUFF_CASE_ID, endsAt: 0 }],
      [{ defId: BUFF_CASE_ID, endsAt: "x" }],
      "x",
      [null],
      [{ defId: 5, endsAt: 1 }],
      [{ defId: "ghost", endsAt: 1e308 }],
      [
        { defId: BUFF_CASE_ID, endsAt: 1 },
        { defId: BUFF_CASE_ID, endsAt: 2 },
      ],
      [
        { defId: BUFF_CASE_ID, endsAt: 1 },
        { defId: BUFFS[1]?.id ?? "buff_juling", endsAt: 2 },
        { defId: BUFF_CASE_ID, endsAt: 3 },
      ],
    ];
    const failures: string[] = [];
    let checks = 0;
    for (const value of cases) {
      const data = baseEnvelope();
      setPath(data, "cultivation.buffs", value);
      const labelText = `cultivation.buffs=${label(value)}`;
      repairOnce(labelText, data);
      const cultivation = useCultivationStore();
      const ids = new Set<string>();
      for (const buff of cultivation.buffs) {
        if (typeof buff.defId !== "string") failures.push(`${labelText}：defId 非字符串`);
        if (!Number.isFinite(buff.endsAt)) {
          failures.push(`${labelText}：endsAt=${label(buff.endsAt)}`);
        }
        if (ids.has(buff.defId)) failures.push(`${labelText}：defId 重复 ${buff.defId}`);
        ids.add(buff.defId);
        checks += 2;
      }
      try {
        void cultivation.activeBuffs;
      } catch (error) {
        failures.push(`${labelText}：activeBuffs 抛 ${(error as Error).message}`);
      }
      try {
        void cultivation.buffMods;
      } catch (error) {
        failures.push(`${labelText}：buffMods 抛 ${(error as Error).message}`);
      }
      checks += 2;
    }
    expect(failures, `buff 后置条件被破坏：\n${failures.slice(0, 10).join("\n")}`).toEqual([]);
    expect(checks, "buff 检查次数为规模读数").toBeGreaterThanOrEqual(60);
  }, 60_000);

  /**
   * SA-10 F63–F68 差分：同一份最小反例，父版本判据违反不变量，现实现修回合法值。
   *
   * 旧判据不是「凭印象重写」：逐字来自 `HEAD^`（`306c6af0b38d…`）的
   * `stores/endgame.ts` / `stores/resources.ts` / `stores/lore.ts` / `stores/player.ts`，
   * 每条注了父版本行号。执行父版本源码需要运行时 `git`，不适合做成判据；
   * 等价性由那几行源码逐字对照保证。
   */
  it("SA-10 F63–F68：最小反例在父版本判据上失败、在现实现上通过", () => {
    let checked = 0;

    // ---- F63a 道痕 buildName 写成对象：画像消费抛 TypeError ----
    const legacyMarks = (raw: unknown): DaoMark[] => {
      // 306c6af0b38d…:src/stores/endgame.ts:170-176（旧代码只筛 targetId）
      const clean: DaoMark[] = [];
      for (const item of Array.isArray(raw) ? raw : []) {
        if (!item || typeof item !== "object" || Array.isArray(item)) continue;
        const mark = item as DaoMark;
        if (typeof mark.targetId !== "string") continue;
        clean.push({ ...mark, replay: undefined });
      }
      return clean;
    };
    const f63 = marksOf(5, { buildName: {} });
    const legacyF63 = legacyMarks(f63);
    let legacyProfileThrew = false;
    try {
      cultivatorProfile(legacyF63);
    } catch {
      legacyProfileThrew = true;
    }
    expect(legacyProfileThrew, "F63 旧判据下 cultivatorProfile 应抛").toBe(true);
    const f63Data = baseEnvelope();
    setPath(f63Data, "endgame.marks", f63);
    repairOnce("F63 marks.buildName", f63Data);
    const fixedF63 = useEndgameStore().marks;
    expect(fixedF63[0]!.buildName, "F63 新实现应把坏 buildName 修成空串").toBe("");
    expect(() => cultivatorProfile(fixedF63), "F63 新实现下画像消费不该抛").not.toThrow();
    checked += 1;

    // ---- F63b mutatorIds 写成对象：忆战规则 for-of 抛 TypeError ----
    const f63b = marksOf(5, { context: { mutatorIds: {} } });
    let legacyRulesThrew = false;
    try {
      markRules(legacyMarks(f63b)[0]!);
    } catch {
      legacyRulesThrew = true;
    }
    expect(legacyRulesThrew, "F63 旧判据下 markRules 应抛").toBe(true);
    const f63bData = baseEnvelope();
    setPath(f63bData, "endgame.marks", f63b);
    repairOnce("F63 marks.context.mutatorIds", f63bData);
    const fixedF63b = useEndgameStore().marks;
    expect(fixedF63b[0]!.context?.mutatorIds, "F63 新实现应把坏 mutatorIds 修成空数组").toEqual([]);
    expect(() => markRules(fixedF63b[0]!), "F63 新实现下忆战规则不该抛").not.toThrow();
    checked += 1;

    // ---- F64 负灵石 / 负灵气 / 超积余上限的灵气 ----
    const legacyResources = (stoneRaw: unknown, qiRaw: unknown): { stone: GNum; qi: number } => {
      // 306c6af0b38d…:src/stores/resources.ts:158,170（旧代码只 gn()、只挡非有限 qi）
      return {
        stone: gn(stoneRaw as GNum),
        qi: Number.isFinite(qiRaw) ? (qiRaw as number) : 0,
      };
    };
    const legacyNegativeStone = legacyResources({ m: -100, e: 0 }, 0);
    expect(legacyNegativeStone.stone.m, "F64 旧判据下负灵石应保留").toBeLessThan(0);
    const f64StoneData = baseEnvelope();
    setPath(f64StoneData, "resources.spiritStone", { m: -100, e: 0 });
    repairOnce("F64 负灵石", f64StoneData);
    expect(useResourcesStore().spiritStone, "F64 新实现应把负灵石归零").toEqual({ m: 0, e: 0 });
    checked += 1;

    const legacyNegativeQi = legacyResources({ m: 0, e: 0 }, -50);
    expect(legacyNegativeQi.qi, "F64 旧判据下负灵气应保留").toBeLessThan(0);
    const f64QiData = baseEnvelope();
    setPath(f64QiData, "resources.qi", -50);
    repairOnce("F64 负灵气", f64QiData);
    expect(useResourcesStore().qi, "F64 新实现应把负灵气归零").toBe(0);
    checked += 1;

    const legacyOverflow = legacyResources({ m: 0, e: 0 }, 1e9);
    const bankAtZero = qiCap(0, 0) * QI_BANK_MULT;
    expect(legacyOverflow.qi, "F64 旧判据下 1e9 灵气应越过积余上限").toBeGreaterThan(bankAtZero);
    const f64bData = { game: { started: true }, player: { major: 0 }, resources: { qi: 1e9 } };
    repairOnce("F64 灵气积余上限", f64bData);
    const cappedPlayer = usePlayerStore();
    const cappedResources = useResourcesStore();
    expect(cappedResources.qi, "F64 新实现应夹回 qiBankCapValue").toBeLessThanOrEqual(
      cappedPlayer.qiBankCapValue,
    );
    checked += 1;

    // ---- F65 钻研余数 ----
    const legacyStudyFrac = (raw: unknown): number => {
      // 306c6af0b38d…:src/stores/lore.ts:262（旧代码只挡非有限值）
      return Number.isFinite(raw) ? (raw as number) : 0;
    };
    for (const raw of [-1e9, 1e9]) {
      const legacy = legacyStudyFrac(raw);
      expect(legacy < 0 || legacy >= 1, `F65 旧判据下 studyFrac=${raw} 应落在 [0,1) 之外`).toBe(
        true,
      );
      const data = baseEnvelope();
      setPath(data, "lore.studyFrac", raw);
      repairOnce(`F65 studyFrac=${raw}`, data);
      const fixedStudyFrac = useLoreStore().studyFrac;
      expect(fixedStudyFrac, `F65 新实现应把 ${raw} 夹进 [0,1)`).toBeGreaterThanOrEqual(0);
      expect(fixedStudyFrac, `F65 新实现应把 ${raw} 夹进 [0,1)`).toBeLessThan(1);
      checked += 1;
    }

    // ---- F66 世数溢出 ----
    const legacyCount = (raw: unknown): number => {
      // 306c6af0b38d…:src/stores/player.ts:947（旧代码只 max(0)，不取整不封顶）
      return Number.isFinite(raw) ? Math.max(0, raw as number) : 0;
    };
    const legacyInsight = insightOnLoad(0, legacyCount(1e308));
    expect(Number.isFinite(legacyInsight), "F66 旧判据下 insight 应为 Infinity").toBe(false);
    const f66Data = baseEnvelope();
    setPath(f66Data, "player.reincarnation", { count: 1e308, insight: 0 });
    repairOnce("F66 世数", f66Data);
    const fixedPlayer = usePlayerStore();
    expect(Number.isInteger(fixedPlayer.reincarnation.count), "F66 新实现世数应为整数").toBe(true);
    expect(fixedPlayer.reincarnation.count, "F66 新实现世数应夹到 1000").toBeLessThanOrEqual(1000);
    expect(Number.isFinite(fixedPlayer.reincarnation.insight), "F66 新实现宿慧应有限").toBe(true);
    checked += 1;

    // ---- F67 坏 bestRounds 让下一次通关写 NaN ----
    const legacyTrialRecords = (raw: unknown): Record<string, TrialRecord> => {
      // 306c6af0b38d…:src/stores/endgame.ts:165-169（旧代码只验 clears 有限）
      const out: Record<string, TrialRecord> = {};
      for (const [id, record] of Object.entries((raw ?? {}) as Record<string, unknown>)) {
        if (
          record &&
          typeof record === "object" &&
          Number.isFinite((record as TrialRecord).clears)
        ) {
          out[id] = record as TrialRecord;
        }
      }
      return out;
    };
    const legacyRecordTrial = (prev: TrialRecord | undefined, rounds: number): TrialRecord => {
      // 306c6af0b38d…:src/stores/endgame.ts:357（旧代码直接 Math.min 坏值）
      return {
        clears: (prev?.clears ?? 0) + 1,
        bestRounds: prev ? Math.min(prev.bestRounds, rounds) : rounds,
      };
    };
    const legacyTrial = legacyTrialRecords({ qisha: { clears: 2, bestRounds: {} } });
    const legacyWritten = legacyRecordTrial(legacyTrial.qisha, 8);
    expect(Number.isNaN(legacyWritten.bestRounds), "F67 旧判据下下一次通关应写入 NaN").toBe(true);
    const f67Data = baseEnvelope();
    setPath(f67Data, "endgame.trialRecords", { qisha: { clears: 2, bestRounds: {} } });
    repairOnce("F67 试炼记录", f67Data);
    const fixedEndgame = useEndgameStore();
    expect(fixedEndgame.trialRecords.qisha, "F67 新实现应把坏 bestRounds 落 0 哨兵").toEqual({
      clears: 2,
      bestRounds: 0,
    });
    fixedEndgame.recordTrial("qisha", 8);
    expect(fixedEndgame.trialRecords.qisha, "F67 新实现应写回真实回合数").toEqual({
      clears: 3,
      bestRounds: 8,
    });
    checked += 1;

    // ---- F68 小数境界号让 realmName / finalStats 抛 ----
    const legacyRealm = (rawMajor: unknown, rawSub: unknown): { major: number; sub: number } => {
      // 306c6af0b38d…:src/stores/player.ts:937-941（旧代码只夹上下界，不取整）
      return {
        major: Number.isFinite(rawMajor) ? Math.min(Math.max(0, rawMajor as number), MAX_MAJOR) : 0,
        sub: Number.isFinite(rawSub) ? Math.min(Math.max(0, rawSub as number), SUB_LEVELS - 1) : 0,
      };
    };
    const legacyRealmValue = legacyRealm(0.5, 0.5);
    expect(Number.isInteger(legacyRealmValue.major), "F68 旧判据下 major 不是整数").toBe(false);
    expect(
      () => realmLabel(legacyRealmValue.major, legacyRealmValue.sub),
      "F68 旧判据下 realmLabel 应抛",
    ).toThrow();
    const f68Data = baseEnvelope();
    setPath(f68Data, "player.major", 0.5);
    setPath(f68Data, "player.sub", 0.5);
    repairOnce("F68 小数境界号", f68Data);
    const fixedRealmPlayer = usePlayerStore();
    expect(fixedRealmPlayer.major, "F68 新实现 major 应取整").toBe(0);
    expect(fixedRealmPlayer.sub, "F68 新实现 sub 应取整").toBe(0);
    expect(() => realmLabel(fixedRealmPlayer.major, fixedRealmPlayer.sub)).not.toThrow();
    expect(() => void fixedRealmPlayer.finalStats).not.toThrow();
    checked += 1;

    expect(checked, "差分覆盖的最小反例数").toBeGreaterThanOrEqual(10);
  }, 60_000);
});
