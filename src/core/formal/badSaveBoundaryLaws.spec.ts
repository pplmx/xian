/**
 * 形式化验证 · B51–B59 坏档边界域的修形后置条件、不动点与父版本差分（BR 组）
 *
 * ## 为什么单开一组（与既有判据的分工）
 *
 * `src/core/fuzz/saveBoundaryB51B59.spec.ts` 把 B51–B58 逐条钉成了**定向回归**：
 * 每条给一份最小坏档 + 一次旧实现注入，证明「旧实现留坏值、现实现修回」。它是
 * 判别力的证据，但不是定义域的证据 —— 它没有回答：
 *
 * ```text
 * B51  严格布尔的合法输出域有多大？七个 flag 在 16 种坏值上是否都会落成 boolean？
 * B52  道侣态「要么 null、要么完整对象」能否机械判定？对象里的每个字段落在哪？
 * B53  修为 / 寿元的后置条件（非负、有限、归一）在哪些输入上成立、哪些只是兜底？
 * B55  「旧档补账只一次」在 2 次加载上的代数形式是什么？坏值首修成 0 后还会不会补？
 * B56  `frac` 的键集是否恒为三键？值域是否恒在 [0,1)？整片写成数字/字符串呢？
 * B57  `learned` / `pills` 的「0 键」在 0.5、5e-324、负数、超上限上分别怎么落？
 * B58  夹取后 `cultPerSec` 是否恒有限？坏倍率下 `finalStats` 的修炼项是多少？
 * B59  忆战 GNum 的尾数 / 指数落域、法宝等级落域，以及消费侧 `formatGN` / `toNum`
 *      在修复前后各读出什么？
 * ```
 *
 * B59 的定向回归在 `saveEnvelopeShapeFuzz.spec.ts`（F37 的后续），故本组不与它重复
 * 定性用例，而是把「修形后的值域」摊成显式有限集逐格断言。与既有 formal 组的分工：
 *
 * ```text
 * SA-2/SA-3  17 分片 × 顶层字段 × 34 坏值：全函数性 + 幂等（不判语义域）
 * SA-5~SA-9  资源 / 境界 / 钻研 / 道痕 / buff 的**旧**后置条件（B51–B59 之前）
 * 本组        B51–B59 新收紧的九类字段：显式定义域 + 后置条件 + 不动点 + 父版本差分
 * ```
 *
 * ## 判据（BR-1~BR-10）
 *
 *   BR-1  B51 布尔 flag：`game.started`、`endgame.{endgameTutorialSeen,
 *        daoFruitTutorialSeen,resourceDialogSeen,soulTutorialSeen}`、`lore.seeded`
 *        修形后恒为严格 boolean，且严格 `true` 当且仅当输入严格 `true`；
 *        `inventory.seenSeeded` 修形后恒为 `true`（坏 truthy 走一次播种）。
 *        （来源 `stores/{game,endgame,lore,inventory}.ts`，见各 describe 的注释）
 *   BR-2  `game.saveVersion` 落在整数域 `[0, SAVE_VERSION]`：有限数取整后夹、
 *        非有限 / 非数字回 `SAVE_VERSION`；0/1/2 原样；修形幂等。
 *   BR-3  `player.bond` 二分：`null` 或合法对象；falsy 非对象（0/false/""/NaN/[]…）
 *        → null；认不得的 `daoluId` → null；留下的对象逐字段落域（stage ∈
 *        `STAGE_ORDER`、三维 ∈ [0,100]、计数字段为非负整数、两个布尔、事件 id 已知、
 *        `pendingEventId` 为 null 或已知、`intentPending` 为布尔）。
 *   BR-4  `player.exp` / `player.age` 后置条件：exp.m 有限非负、m=0 ⇒ e=0、|m|<10；
 *        age 有限且 ≥0；非有限 age 回 `START_AGE`；二者修形幂等。
 *   BR-5  `reincarnation.insight` 的一次性迁移：首修后 `insightSettled === true`，
 *        二次修形 / 二次加载不再按历世次数补账；字段缺失或显式 0 的未决旧档
 *        仍补一次 `legacyInsightOf(count)`；坏值（-1 / NaN / 字符串）首修 0 且不补。
 *   BR-6  `dongfu.frac`：修形后键集**恰为** `{herb,ore,wudao}`，值恒在 `[0,1)`；
 *        整片写成数字 / 字符串 / 数组 / 缺键 / 多余键都按白名单重建；正常值逐字保留。
 *   BR-7  `cultivation.learned` / `inventory.pills`：键为已知 gongfa / pill id，
 *        值为正整数（learned 另夹到 `maxLevel`），floor 后为 0 的键一律丢弃；
 *        0.5 / 5e-324 / 负数不再留下 0 键；修形幂等。
 *   BR-8  `linggen.growthMult` 夹到 `[0.5,4.5]`，非有限回 1；夹取后 `cultPerSec`
 *        有限且为正；修形幂等。另证父版本 1e308 会把 `cultPerSec` 顶成 Infinity。
 *   BR-9  忆战快照 `MarkReplay`：三维 GNum 归一且指数夹到 `[-300,300]`（`toNum`
 *        有限、`formatGN` 落回科学计数形式），法宝 `level` 为 `[0,9]` 整数；
 *        形状不可消费的 replay 整栏丢弃、道痕保留；修形幂等。
 *   BR-10 B51–B59 父版本差分：B51/B52/B53/B55/B56/B57/B58/B59 八个已修缺陷标签
 *        （B54 仍按 §9 登记、未修，无新旧差分）的最小反例在父版本判据（逐字转录自
 *        HEAD^）上违反 BR-1~BR-9 的后置条件，在现实现上修回合法值。
 *
 * ## 定义域（显式有限集，均带数量下限断言）
 *
 * ```text
 * BR-1     7 个 flag × 16 个坏值 = 112 格 × 2 次修形 + 1 组混合向量
 * BR-2     26 个版本号值 × 2 次修形
 * BR-3     12 个 falsy/坏形状 + 22 个「合法对象 × 单字段坏值」= 34 格
 * BR-4     exp 29 值 + age 16 值 + 6×6 交叉 = 81 格 × 2 次修形
 * BR-5     7 个历世数 × 16 个 insight 值 × 2 个迁移标记 = 224 格；
 *          另 8 格做「重新加载」二次修形 + 2 组真持久化重载
 * BR-6     20 个 frac 坏形 × 2 次修形
 * BR-7     learned 46 格 + pills 46 格 × 2 次修形 = 184
 * BR-8     21 个倍率值 × 2 次修形 + 2 个父/现对照的 cultPerSec 读数
 * BR-9     GNum 域 29 值 × 3 轴 + 6³ 交叉 + 法宝等级 13 值 + replay 整栏 14 形
 * BR-10    8 个已修缺陷标签 / 十余条最小反例 × {父版本判据, 现实现}
 * ```
 *
 * ## 父版本判据的转录方式
 *
 * spec 不依赖运行时 `git`（与 B62 同一纪律）：`HEAD^`（`2a003bff`）里「不修 / 旧夹法」
 * 的那几行逐字转录为本地函数，每条注了父版本文件与行号；等价性由
 * `git show HEAD^:src/stores/*.ts` 逐字对照。差分只比「同一份输入在两边的输出」，
 * 不执行父版本源码。
 *
 * 运行：`bun run test -- src/core/formal/badSaveBoundaryLaws.spec.ts`。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { DaoMark, ElementId, GNum, LinggenProfile, MarkReplay, StatMods } from "@/types";
import { bootStores, resetPinia } from "@/test/specKit";
import { resetSaveWorld, seedSlice } from "@/test/fuzzKit";
import { sanitizeOfflineInputs } from "@/core/offline";
import { START_AGE } from "@/data/constants";
import { GONGFA, gongfaDef } from "@/data/gongfa";
import { PILLS, pillDef } from "@/data/pills";
import { DAOLU, STAGE_ORDER } from "@/data/daolu";
import { BOND_EVENTS } from "@/data/bondEvents";
import { ARTIFACT_MAX_LEVEL, ARTIFACTS } from "@/data/artifacts";
import { SAVE_VERSION, dropPendingWrites } from "@/utils/storage";
import { gn, gnZero, toNum } from "@/utils/gnum";
import { formatGN } from "@/utils/format";
import { baseCultPerSec } from "@/core/formulas";
import { computeFinalStats } from "@/core/statsCalc";
import { snapFromReplay } from "@/core/endgameService";
import { legacyInsightOf } from "@/data/samsara";
import { useCultivationStore } from "@/stores/cultivation";
import { useDongfuStore } from "@/stores/dongfu";
import { useEndgameStore } from "@/stores/endgame";
import { useGameStore } from "@/stores/game";
import { useInventoryStore } from "@/stores/inventory";
import { useLoreStore } from "@/stores/lore";
import { usePlayerStore } from "@/stores/player";

// ---------------------------------------------------------------------------
// 0. 公共夹具
// ---------------------------------------------------------------------------

/** 键序无关的严格快照：NaN / ±Infinity / -0 / undefined 各编成哨兵 */
function canon(value: unknown): unknown {
  const round = (x: unknown): unknown => {
    if (typeof x === "number") {
      if (Number.isNaN(x)) return "NaN";
      if (x === Infinity) return "Infinity";
      if (x === -Infinity) return "-Infinity";
      if (Object.is(x, -0)) return "-0";
      return x;
    }
    if (x === undefined) return "undefined";
    if (Array.isArray(x)) return x.map(round);
    if (x !== null && typeof x === "object") {
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(x as Record<string, unknown>).sort()) {
        out[key] = round((x as Record<string, unknown>)[key]);
      }
      return out;
    }
    return x;
  };
  return round(value);
}

const canonJson = (value: unknown): string => JSON.stringify(canon(value));

function patch(store: { $patch: (payload: never) => void }, fields: Record<string, unknown>): void {
  store.$patch(fields as never);
}

function pick(store: unknown, key: string): unknown {
  return (store as Record<string, unknown>)[key];
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** 一个 GNum 的「良构」判据：m 有限、非零时 |m|<10（GN-1 的弱良构，指数另判） */
function gnumWellFormed(value: unknown): value is GNum {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const g = value as { m?: unknown; e?: unknown };
  if (!isFiniteNumber(g.m) || !isFiniteNumber(g.e)) return false;
  if (g.m === 0) return g.e === 0;
  return Math.abs(g.m) < 10;
}

beforeEach(() => {
  resetPinia();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// BR-1  B51 · 布尔 flag 收成严格布尔
// ---------------------------------------------------------------------------

/**
 * B51 的七个 flag。
 *
 * 来源：
 *   - `stores/game.ts:29-36`（`started.value = started.value === true`）
 *   - `stores/endgame.ts:371-382`（四个一次性教学标记）
 *   - `stores/inventory.ts:178-183`（`seenSeeded`）
 *   - `stores/lore.ts:269-272`（`seeded`）
 *
 * `seenSeeded` 与其余六个的**后置条件不同**：`inventory.sanitize` 在收成 false 之后
 * 立刻走「首次播种」分支并把标记置 true，故修形后恒为 true；其余六个原样保留
 * 严格 true 语义。
 */
interface FlagCase {
  label: string;
  source: string;
  get: () => unknown;
  set: (value: unknown) => void;
  alwaysTrue: boolean;
}

function flagCases(): FlagCase[] {
  const game = useGameStore();
  const endgame = useEndgameStore();
  const inventory = useInventoryStore();
  const lore = useLoreStore();
  const simple = (
    label: string,
    source: string,
    store: unknown,
    key: string,
    alwaysTrue = false,
  ): FlagCase => ({
    label,
    source,
    get: () => pick(store, key),
    set: (value: unknown) => patch(store as { $patch: (payload: never) => void }, { [key]: value }),
    alwaysTrue,
  });
  return [
    simple("game.started", "stores/game.ts:29-36", game, "started"),
    simple(
      "endgame.endgameTutorialSeen",
      "stores/endgame.ts:371-382",
      endgame,
      "endgameTutorialSeen",
    ),
    simple(
      "endgame.daoFruitTutorialSeen",
      "stores/endgame.ts:371-382",
      endgame,
      "daoFruitTutorialSeen",
    ),
    simple(
      "endgame.resourceDialogSeen",
      "stores/endgame.ts:371-382",
      endgame,
      "resourceDialogSeen",
    ),
    simple("endgame.soulTutorialSeen", "stores/endgame.ts:371-382", endgame, "soulTutorialSeen"),
    simple("lore.seeded", "stores/lore.ts:269-272", lore, "seeded"),
    simple("inventory.seenSeeded", "stores/inventory.ts:178-180", inventory, "seenSeeded", true),
  ];
}

const BAD_BOOLEAN_VALUES: readonly unknown[] = [
  true,
  false,
  1,
  0,
  -0,
  "true",
  "false",
  "",
  "yes",
  null,
  undefined,
  [],
  {},
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
];

const SOURCES = [useGameStore, useEndgameStore, useInventoryStore, useLoreStore];

function sanitizeSources(): void {
  for (const use of SOURCES) use().sanitize();
}

describe("BR-1 · B51 布尔 flag 修形后严格 boolean", () => {
  it("7 flag × 16 坏值：输出恒为 boolean；seenSeeded 恒 true，其余严格 true 当且仅当输入 true", () => {
    const flags = flagCases();
    expect(flags.length, "B51 flag 清单数量").toBeGreaterThanOrEqual(7);
    expect(BAD_BOOLEAN_VALUES.length, "布尔坏值域").toBeGreaterThanOrEqual(16);

    let cells = 0;
    for (const bad of BAD_BOOLEAN_VALUES) {
      for (const flag of flags) flag.set(bad);
      sanitizeSources();
      for (const flag of flags) {
        const out = flag.get();
        expect(typeof out, `${flag.label} 修形后应是 boolean（输入 ${String(bad)}）`).toBe(
          "boolean",
        );
        if (flag.alwaysTrue) {
          expect(out, `${flag.label} 修形后应恒为 true（播种分支）`).toBe(true);
        } else {
          expect(out, `${flag.label} 严格 true 当且仅当输入严格 true`).toBe(bad === true);
        }
        cells += 1;
      }
    }
    expect(cells, "BR-1 实际扫描格数").toBeGreaterThanOrEqual(7 * 16);
  });

  it("混合向量 + 二次修形：每个 flag 各取一种坏值，修形后不动", () => {
    const flags = flagCases();
    const mixed: readonly unknown[] = ["yes", 1, "false", [], null, {}, Number.NaN];
    flags.forEach((flag, index) => flag.set(mixed[index % mixed.length]));
    sanitizeSources();
    const first = flags.map((flag) => canon(flag.get()));
    for (const out of first) expect(typeof out).toBe("boolean");
    sanitizeSources();
    const second = flags.map((flag) => canon(flag.get()));
    expect(second, "二次修形后 flag 逐字相等").toEqual(first);
  });
});

// ---------------------------------------------------------------------------
// BR-2  B51 · game.saveVersion 的整数域
// ---------------------------------------------------------------------------

/**
 * 来源 `stores/game.ts:37-44`：
 *
 * ```ts
 * saveVersion.value = Math.min(SAVE_VERSION, asNonNegInt(saveVersion.value, SAVE_VERSION));
 * ```
 *
 * `asNonNegInt` 的语义（`utils/saveShape.ts:36-38`）是「有限数 floor 后 max 0，
 * 非有限回兜底」，故值域恰为 `[0, SAVE_VERSION]` 的整数；`0/1` 是旧档纪元，
 * 迁移脚本据此判代，修形不动它们。
 */
const SAVE_VERSION_VALUES: readonly unknown[] = [
  -1e308,
  -5,
  -1,
  -0,
  0,
  0.4,
  0.9,
  1,
  1.5,
  1.7,
  2,
  2.5,
  2.999,
  3,
  8,
  1e308,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
  "2",
  "1",
  null,
  undefined,
  true,
  {},
  [],
];

describe("BR-2 · B51 game.saveVersion 只落 [0, SAVE_VERSION] 的整数", () => {
  it("26 个版本号值：输出恒为整数且在域内；0/1/2 原样；二次修形相等", () => {
    expect(SAVE_VERSION_VALUES.length).toBeGreaterThanOrEqual(26);
    expect(Number.isInteger(SAVE_VERSION), "SAVE_VERSION 自身是整数").toBe(true);
    const game = useGameStore();
    let cells = 0;
    for (const raw of SAVE_VERSION_VALUES) {
      patch(game, { saveVersion: raw });
      game.sanitize();
      const out = game.saveVersion;
      expect(Number.isInteger(out), `saveVersion=${String(raw)} 修形后应是整数`).toBe(true);
      expect(out, `saveVersion=${String(raw)} 修形后应 ≥0`).toBeGreaterThanOrEqual(0);
      expect(out, `saveVersion=${String(raw)} 修形后应 ≤SAVE_VERSION`).toBeLessThanOrEqual(
        SAVE_VERSION,
      );
      if (Object.is(raw, 0) || raw === 1 || raw === 2) expect(out, "合法纪元原样").toBe(raw);
      if (Object.is(raw, -0)) {
        expect(out, "-0 收成 +0（整数域里没有负零）").toBe(0);
        expect(Object.is(out, -0), "-0 不应保留").toBe(false);
      }
      if (raw === 2.5 || raw === 2.999) expect(out, "小数版本取整").toBe(2);
      if (raw === -5) expect(out, "负版本夹回 0").toBe(0);
      if (raw === 1e308) expect(out, "超大版本夹回上限").toBe(SAVE_VERSION);
      if (!isFiniteNumber(raw)) expect(out, "非有限 / 非数字回 SAVE_VERSION").toBe(SAVE_VERSION);
      game.sanitize();
      expect(game.saveVersion, "二次修形相等").toBe(out);
      cells += 1;
    }
    expect(cells, "BR-2 实际扫描格数").toBeGreaterThanOrEqual(26);
  });
});

// ---------------------------------------------------------------------------
// BR-3  B52 · player.bond 的对象 / null 二分与字段后置条件
// ---------------------------------------------------------------------------

/** `BondState` 的后置条件（形状判据与 `stores/player.ts:1093-1159` 的写回一致） */
function bondPostconditionOk(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const b = value as Record<string, unknown>;
  if (typeof b.daoluId !== "string" || !DAOLU.some((d) => d.id === b.daoluId)) return false;
  if (!STAGE_ORDER.includes(b.stage as never)) return false;
  for (const key of ["fate", "trust", "accord"] as const) {
    const v = b[key];
    if (!isFiniteNumber(v) || v < 0 || v > 100) return false;
  }
  for (const key of ["shared", "opportunities", "nextEventAt"] as const) {
    const v = b[key];
    if (!isFiniteNumber(v) || v < 0 || !Number.isInteger(v)) return false;
  }
  if (!isFiniteNumber(b.metAt) || b.metAt < 0) return false;
  if (typeof b.fallen !== "boolean" || typeof b.departed !== "boolean") return false;
  if (!Array.isArray(b.doneEvents)) return false;
  if (b.doneEvents.some((id) => typeof id !== "string" || !BOND_EVENTS.some((e) => e.id === id)))
    return false;
  if (
    b.pendingEventId !== null &&
    b.pendingEventId !== undefined &&
    (typeof b.pendingEventId !== "string" || !BOND_EVENTS.some((e) => e.id === b.pendingEventId))
  )
    return false;
  if (typeof b.intentPending !== "boolean") return false;
  if (b.intent !== null && (typeof b.intent !== "object" || Array.isArray(b.intent))) return false;
  if (b.intentPending === true && b.intent === null) return false;
  return true;
}

function goodBond(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    daoluId: DAOLU[0]!.id,
    stage: "met",
    fate: 30,
    trust: 20,
    accord: 10,
    shared: 2,
    metAt: 1_000,
    fallen: false,
    departed: false,
    doneEvents: [],
    pendingEventId: null,
    opportunities: 1,
    nextEventAt: 3,
    lastKind: null,
    intent: null,
    intentPending: false,
    ...overrides,
  };
}

describe("BR-3 · B52 player.bond 要么 null、要么完整对象", () => {
  it("12 个 falsy / 坏形状 → null；18 个合法对象 × 单字段坏值 → 字段落域", () => {
    const player = usePlayerStore();
    const badShapes: readonly unknown[] = [
      0,
      -0,
      false,
      "",
      Number.NaN,
      null,
      undefined,
      [],
      "met",
      42,
      true,
      JSON.parse('{"toString":null}'),
    ];
    let cells = 0;
    for (const raw of badShapes) {
      patch(player, { bond: raw });
      player.sanitize();
      expect(player.bond, `bond=${JSON.stringify(canon(raw))} 应收成 null`).toBeNull();
      cells += 1;
    }
    expect(cells, "BR-3 坏形状格数").toBeGreaterThanOrEqual(12);

    const variants: readonly Record<string, unknown>[] = [
      goodBond(),
      goodBond({ daoluId: "dl_ghost" }),
      goodBond({ stage: "ghost" }),
      goodBond({ fate: Number.NaN }),
      goodBond({ fate: 1e308 }),
      goodBond({ fate: -5 }),
      goodBond({ trust: 150 }),
      goodBond({ accord: -1 }),
      goodBond({ shared: 3.7 }),
      goodBond({ shared: -3 }),
      goodBond({ shared: Number.NaN }),
      goodBond({ metAt: Number.NaN }),
      goodBond({ fallen: 1 }),
      goodBond({ fallen: "true" }),
      goodBond({ departed: 1 }),
      goodBond({ doneEvents: [BOND_EVENTS[0]!.id, "be_ghost"] }),
      goodBond({ pendingEventId: "be_ghost" }),
      goodBond({ pendingEventId: BOND_EVENTS[0]!.id }),
      goodBond({ opportunities: -1 }),
      goodBond({ nextEventAt: 1.5 }),
      goodBond({ intentPending: true }),
      goodBond({ intent: JSON.parse('{"toString":null}'), intentPending: true }),
    ];
    for (const raw of variants) {
      patch(player, { bond: raw });
      player.sanitize();
      const out = player.bond as Record<string, unknown> | null;
      if (out === null) {
        // 只有「认不得的 daoluId」允许落成 null，且这是 B52 的既有口径
        expect(raw.daoluId, "只有未知 daoluId 才作废整条道侣态").toBe("dl_ghost");
      } else {
        expect(bondPostconditionOk(out), `bond 后置条件：${JSON.stringify(canon(raw))}`).toBe(true);
      }
      player.sanitize();
      expect(canonJson(player.bond), "二次修形是坏形域上的不动点").toBe(canonJson(out));
      cells += 1;
    }
    expect(cells, "BR-3 总格数").toBeGreaterThanOrEqual(30);

    // 正常档逐字保留（合法值是修形的不动点）
    const valid = goodBond({ stage: "confidant", fate: 60, trust: 50, accord: 40 });
    patch(player, { bond: valid });
    player.sanitize();
    expect(player.bond, "合法道侣态原样保留").toEqual(valid);
  });
});

// ---------------------------------------------------------------------------
// BR-4  B53 · player.exp / age 的后置条件
// ---------------------------------------------------------------------------

/**
 * 来源 `stores/player.ts:999-1012`：
 *
 * ```ts
 * const fixedExp = gn(exp.value);
 * exp.value = fixedExp.m < 0 ? gnZero() : fixedExp;
 * if (Number.isFinite(age.value)) age.value = Math.max(0, age.value);
 * else age.value = START_AGE;
 * ```
 *
 * 后置条件只到 `gn` 能保证的那一半：m 有限、非负、非零时 |m|<10、m=0 ⇒ e=0。
 * **不**断言 `e` 为整数 —— `gn` 对有限的小数指数原样透传（`{m:1,e:1.5}` → e=1.5），
 * 这是 GN/CX-2 的既有边界，B53 只修负值，不在本轮把指数域一并收紧（§6.16 登记）。
 */
const EXP_VALUES: readonly unknown[] = [
  { m: 0, e: 0 },
  { m: 1, e: 0 },
  { m: 1.5, e: 3 },
  { m: -1, e: 0 },
  { m: -5, e: 3 },
  { m: -1e308, e: 0 },
  { m: 1, e: 18 },
  { m: 12, e: 5 },
  { m: 0.5, e: 2 },
  { m: Number.NaN, e: 0 },
  { m: Number.POSITIVE_INFINITY, e: 0 },
  { m: Number.NEGATIVE_INFINITY, e: 0 },
  { m: 1, e: Number.NaN },
  { m: 1, e: Number.POSITIVE_INFINITY },
  { m: 1, e: 1e308 },
  { m: 1, e: 1.5 },
  { m: 5e-324, e: 0 },
  { m: 1, e: -324 },
  0,
  123.5,
  -42,
  1e308,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  "garbage",
  null,
  undefined,
  [],
  {},
];

const AGE_VALUES: readonly unknown[] = [
  -1e308,
  -5,
  -0,
  0,
  0.5,
  16,
  17.25,
  1e308,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
  "20",
  null,
  undefined,
  true,
  {},
];

describe("BR-4 · B53 player.exp 非负有限 / age 非负有限", () => {
  it("29 个 exp 值 + 16 个 age 值：后置条件成立，且二次修形相等", () => {
    expect(EXP_VALUES.length).toBeGreaterThanOrEqual(29);
    expect(AGE_VALUES.length).toBeGreaterThanOrEqual(16);
    const player = usePlayerStore();
    let cells = 0;
    for (const raw of EXP_VALUES) {
      patch(player, { exp: raw });
      player.sanitize();
      const out = player.exp as GNum;
      const fixed = gn(raw as never);
      // 后置条件只到 gn 能保证的那一半：m 有限非负、m=0 ⇒ e=0、非零时 |m|<10。
      // e 的整数性不在 B53 的写回里（gn 透传小数 / 非有限指数，见 §6.16 的边界）。
      expect(isFiniteNumber(out.m), `exp=${JSON.stringify(canon(raw))} 的 m 有限`).toBe(true);
      expect(out.m, "exp.m 非负").toBeGreaterThanOrEqual(0);
      if (out.m === 0) expect(out.e, "零只有 {0,0}").toBe(0);
      else expect(Math.abs(out.m), "非零尾数归一（|m|<10）").toBeLessThan(10);
      expect(out, "负尾数归零，其余取 gn 归一值").toEqual(fixed.m < 0 ? gnZero() : fixed);
      const rawObject =
        raw !== null && typeof raw === "object" && !Array.isArray(raw)
          ? (raw as { e?: unknown })
          : undefined;
      const rawE = rawObject?.e;
      const rawNonFiniteE = typeof rawE === "number" && !Number.isFinite(rawE) && out.m !== 0;
      if (rawNonFiniteE) {
        // 边界（CX-2 同族）：非有限指数不经 B53 修形，只在内存直注入路径可达；
        // JSON 落盘把 NaN / ±Infinity 折成 null，故真实存档走不到。
        expect(Number.isFinite(out.e), "非有限指数原样保留（已登记边界）").toBe(false);
      } else {
        expect(Number.isFinite(out.e), "有限指数的输入输出仍有限").toBe(true);
        if (typeof rawE === "number" && Number.isInteger(rawE)) {
          expect(Number.isInteger(out.e), "整数指数仍为整数").toBe(true);
        }
      }
      player.sanitize();
      expect(canonJson(player.exp), "二次修形相等").toBe(canonJson(out));
      cells += 1;
    }
    for (const raw of AGE_VALUES) {
      patch(player, { age: raw });
      player.sanitize();
      const out = player.age;
      expect(isFiniteNumber(out), `age=${String(raw)} 修形后应有限`).toBe(true);
      expect(out, "age ≥ 0").toBeGreaterThanOrEqual(0);
      if (!isFiniteNumber(raw)) expect(out, "非有限 age 回出生年龄").toBe(START_AGE);
      if (isFiniteNumber(raw) && raw >= 0 && !Object.is(raw, -0)) {
        expect(out, "非负 age 原样").toBe(raw);
      }
      if (Object.is(raw, -0)) {
        expect(out, "-0 收成 +0").toBe(0);
        expect(Object.is(out, -0), "-0 不应保留").toBe(false);
      }
      if (isFiniteNumber(raw) && raw < 0) expect(out, "负 age 归零").toBe(0);
      player.sanitize();
      expect(player.age, "二次修形相等").toBe(out);
      cells += 1;
    }
    // 6×6 交叉：两个字段的修形互不串扰
    for (const exp of EXP_VALUES.slice(0, 6)) {
      for (const age of AGE_VALUES.slice(0, 6)) {
        patch(player, { exp, age });
        player.sanitize();
        expect(gnumWellFormed(player.exp) && isFiniteNumber(player.age) && player.age >= 0).toBe(
          true,
        );
        cells += 1;
      }
    }
    expect(cells, "BR-4 实际扫描格数").toBeGreaterThanOrEqual(81);
  });
});

// ---------------------------------------------------------------------------
// BR-5  B55 · insightSettled 与「旧档补账只一次」
// ---------------------------------------------------------------------------

const INSIGHT_VALUES: readonly unknown[] = [
  undefined,
  0,
  -0,
  -1,
  -1e9,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
  "42",
  null,
  true,
  {},
  [],
  5,
  14,
  2.5,
];

const COUNT_VALUES: readonly number[] = [0, 1, 2, 3, 7, 79, 1000];

/** 契约模型：首修按「有效非零数保留 / 未决旧档的 0 或缺栏补一次 / 其余归零」 */
function expectedFirstInsight(raw: unknown, count: number, settled: boolean): number {
  const numeric = typeof raw === "number" && Number.isFinite(raw);
  if (numeric && (raw !== 0 || settled || count === 0)) return Math.max(0, raw);
  if (!settled && count > 0 && (raw === undefined || raw === 0)) return legacyInsightOf(count);
  return 0;
}

function baseReincarnation(
  count: number,
  insight: unknown,
  insightSettled: unknown,
): Record<string, unknown> {
  return {
    count,
    daoFruit: 0,
    talents: [],
    heritage: [],
    insight,
    insightSettled,
    lives: [],
    vow: null,
    trial: null,
    bonds: [],
    heritageUses: {},
    peakMajor: 0,
  };
}

describe("BR-5 · B55 reincarnation.insight 的一次性迁移", () => {
  it("7 历世 × 16 insight × 2 迁移标记：首修落定标记，二次修形不再补账", () => {
    expect(COUNT_VALUES.length).toBeGreaterThanOrEqual(7);
    expect(INSIGHT_VALUES.length).toBeGreaterThanOrEqual(16);
    const player = usePlayerStore();
    let cells = 0;
    for (const count of COUNT_VALUES) {
      for (const raw of INSIGHT_VALUES) {
        for (const settled of [false, true]) {
          patch(player, { reincarnation: baseReincarnation(count, raw, settled) });
          player.sanitize();
          const first = player.reincarnation;
          const expected = expectedFirstInsight(raw, count, settled);
          expect(
            first.insight,
            `count=${count} insight=${String(raw)} settled=${settled} 首修`,
          ).toBe(expected);
          expect(first.insightSettled, "首修后迁移标记恒为 true").toBe(true);
          // 同一份内存上再修一次：已落定的 0 不会被 insightOnLoad 二次补账
          player.sanitize();
          expect(player.reincarnation.insight, "二次修形不再补账").toBe(expected);
          cells += 1;
        }
      }
    }
    expect(cells, "BR-5 实际扫描格数").toBeGreaterThanOrEqual(7 * 16 * 2);

    // 契约表：坏值首修 0 且不补；旧档的 0 / 缺栏仍补一次
    const table: ReadonlyArray<[count: number, raw: unknown, settled: boolean, expected: number]> =
      [
        [3, -1, false, 0],
        [3, undefined, false, legacyInsightOf(3)],
        [3, 0, false, legacyInsightOf(3)],
        [0, 0, false, 0],
        [3, 0, true, 0],
        [3, 5, false, 5],
        [3, Number.NaN, false, 0],
        [3, "42", false, 0],
      ];
    for (const [count, raw, settled, expected] of table) {
      patch(player, { reincarnation: baseReincarnation(count, raw, settled) });
      player.sanitize();
      expect(player.reincarnation.insight, "契约表").toBe(expected);
    }
  });

  it("重新加载：把首修后的 reincarnation 原样写回新 store，再修一次不补账", () => {
    const player = usePlayerStore();
    const cases: ReadonlyArray<[count: number, raw: unknown]> = [
      [3, -1],
      [3, undefined],
      [3, 0],
      [79, -1],
      [1000, 0],
      [3, 5],
      [7, Number.NaN],
      [2, 0],
    ];
    for (const [count, raw] of cases) {
      patch(player, { reincarnation: baseReincarnation(count, raw, false) });
      player.sanitize();
      const first = player.reincarnation;
      const persisted = JSON.parse(JSON.stringify(player.$state.reincarnation)) as Record<
        string,
        unknown
      >;
      resetPinia();
      const reloaded = usePlayerStore();
      patch(reloaded, { reincarnation: persisted });
      reloaded.sanitize();
      expect(reloaded.reincarnation.insight, `重新加载后 insight 不补账（${String(raw)}）`).toBe(
        first.insight,
      );
      expect(reloaded.reincarnation.insightSettled, "标记随档走").toBe(true);
    }
  });

  it("真持久化重载（seedSlice → 真 Pinia 水合 → 17 站修形）：坏值不会在第二世补出宿慧", () => {
    // 坏档：insight=-1、count=3。父版本首修改写 0，第二次加载时 insightOnLoad(0,3) 补 42。
    resetSaveWorld();
    seedSlice("player", { reincarnation: { count: 3, insight: -1 } });
    bootStores();
    sanitizeOfflineInputs();
    const first = usePlayerStore().reincarnation;
    expect(first.insight, "首修把 -1 归零").toBe(0);
    expect(first.insightSettled, "首修落定标记").toBe(true);

    dropPendingWrites();
    seedSlice("player", JSON.parse(JSON.stringify(usePlayerStore().$state)) as unknown);
    bootStores();
    sanitizeOfflineInputs();
    const second = usePlayerStore().reincarnation;
    expect(second.insight, "第二世不再补 42").toBe(0);
    expect(second.insightSettled).toBe(true);

    // 缺栏旧档：仍补一次 count×14，第二次加载不再叠加
    resetSaveWorld();
    seedSlice("player", { reincarnation: { count: 3 } });
    bootStores();
    sanitizeOfflineInputs();
    expect(usePlayerStore().reincarnation.insight, "缺栏旧档补一次").toBe(legacyInsightOf(3));
    const snapshot = JSON.parse(JSON.stringify(usePlayerStore().$state)) as Record<string, unknown>;
    dropPendingWrites();
    seedSlice("player", snapshot);
    bootStores();
    sanitizeOfflineInputs();
    expect(usePlayerStore().reincarnation.insight, "第二次加载不叠加").toBe(legacyInsightOf(3));
  });
});

// ---------------------------------------------------------------------------
// BR-6  B56 · dongfu.frac 的键集与值域
// ---------------------------------------------------------------------------

const FRAC_VALUES: readonly unknown[] = [
  7.5,
  0,
  -1,
  "x",
  "0.5",
  null,
  undefined,
  [],
  [0.5],
  true,
  JSON.parse('{"toString":null}'),
  {},
  { herb: 0.5 },
  { herb: 0.5, ore: 0.25, wudao: 0.75 },
  { herb: 1, ore: 0, wudao: 0.999 },
  { herb: 1.7, ore: -0.5, wudao: 3.5 },
  { herb: Number.NaN, ore: Number.POSITIVE_INFINITY, wudao: Number.NEGATIVE_INFINITY },
  { herb: "0.4", ore: true, wudao: null },
  { herb: 0.25, ore: 0.5, wudao: 0.75, extra: 0.5 },
  { herb: 5e-324, ore: 0.5, wudao: 0.5 },
];

const FRAC_KEYS = ["herb", "ore", "wudao"] as const;

function expectedFrac(raw: unknown): Record<string, number> {
  const record =
    raw !== null && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const out: Record<string, number> = {};
  for (const key of FRAC_KEYS) {
    const value = record[key];
    out[key] = typeof value === "number" && Number.isFinite(value) && value > 0 ? value % 1 : 0;
  }
  return out;
}

describe("BR-6 · B56 dongfu.frac 键集恒为三键、值域恒在 [0,1)", () => {
  it("20 个 frac 坏形：按白名单重建、值域 [0,1)、多余的键丢弃、正常值逐字保留", () => {
    expect(FRAC_VALUES.length).toBeGreaterThanOrEqual(16);
    const dongfu = useDongfuStore();
    let cells = 0;
    for (const raw of FRAC_VALUES) {
      patch(dongfu, { frac: raw });
      dongfu.sanitize();
      const out = dongfu.frac as Record<string, number>;
      expect(Object.keys(out).sort(), `frac=${JSON.stringify(canon(raw))} 键集`).toEqual([
        "herb",
        "ore",
        "wudao",
      ]);
      for (const key of FRAC_KEYS) {
        const value = out[key];
        expect(isFiniteNumber(value), `${key} 应有限`).toBe(true);
        expect(value, `${key} ≥ 0`).toBeGreaterThanOrEqual(0);
        expect(value, `${key} < 1`).toBeLessThan(1);
      }
      expect(out, `frac=${JSON.stringify(canon(raw))} 的期望值`).toEqual(expectedFrac(raw));
      dongfu.sanitize();
      expect(canonJson(dongfu.frac), "二次修形相等").toBe(canonJson(out));
      cells += 1;
    }
    expect(cells, "BR-6 实际扫描格数").toBeGreaterThanOrEqual(20);
    // 正常档逐字保留
    patch(dongfu, { frac: { herb: 0.5, ore: 0.25, wudao: 0.75 } });
    dongfu.sanitize();
    expect(dongfu.frac, "合法零头原样保留").toEqual({ herb: 0.5, ore: 0.25, wudao: 0.75 });
  });
});

// ---------------------------------------------------------------------------
// BR-7  B57 · learned / pills 的「0 键清除」
// ---------------------------------------------------------------------------

const LEVEL_VALUES: readonly unknown[] = [
  0.5,
  5e-324,
  0,
  -1,
  -0.5,
  1,
  1.9,
  3,
  9,
  10,
  100,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
  "3",
  null,
  true,
  [],
  {},
];

const CONTAINER_VALUES: readonly unknown[] = [null, undefined, [], "x", 7.5, true];

function expectedLearned(record: unknown): Record<string, number> {
  const raw =
    record !== null && typeof record === "object" && !Array.isArray(record)
      ? (record as Record<string, unknown>)
      : {};
  const out: Record<string, number> = {};
  for (const [id, value] of Object.entries(raw)) {
    if (!isFiniteNumber(value)) continue;
    const def = gongfaDef(id);
    if (!def) continue;
    const level = Math.min(Math.floor(Math.max(0, value)), def.maxLevel ?? 9);
    if (level > 0) out[id] = level;
  }
  return out;
}

function expectedPills(record: unknown): Record<string, number> {
  const raw =
    record !== null && typeof record === "object" && !Array.isArray(record)
      ? (record as Record<string, unknown>)
      : {};
  const out: Record<string, number> = {};
  for (const [id, value] of Object.entries(raw)) {
    if (!isFiniteNumber(value)) continue;
    const count = Math.floor(Math.max(0, value));
    if (count > 0 && pillDef(id)) out[id] = count;
  }
  return out;
}

describe("BR-7 · B57 learned / pills 先 floor 再判，0 键首修即丢", () => {
  it("learned：2 个已知功法 × 19 值 + 未知 id / 整块坏形，键集与值域机械落域", () => {
    expect(LEVEL_VALUES.length).toBeGreaterThanOrEqual(18);
    const cultivation = useCultivationStore();
    const ids = [GONGFA[0]!.id, "x_tianyan"]; // 主修上限 9、秘术上限 3
    expect(
      ids.every((id) => gongfaDef(id) !== undefined),
      "夹具 id 必须存在",
    ).toBe(true);
    let cells = 0;
    for (const id of ids) {
      for (const value of LEVEL_VALUES) {
        const raw = { [id]: value };
        patch(cultivation, { learned: raw });
        cultivation.sanitize();
        const out = cultivation.learned as Record<string, number>;
        expect(out, `learned[${id}]=${String(value)}`).toEqual(expectedLearned(raw));
        for (const [key, level] of Object.entries(out)) {
          expect(Number.isInteger(level), "等级为整数").toBe(true);
          expect(level, "无 0 键").toBeGreaterThan(0);
          const def = gongfaDef(key);
          expect(def, "键必须是已登记功法").toBeTruthy();
          expect(level, "不超过 maxLevel").toBeLessThanOrEqual(def!.maxLevel ?? 9);
        }
        cultivation.sanitize();
        expect(canonJson(cultivation.learned), "二次修形相等").toBe(canonJson(out));
        cells += 1;
      }
    }
    for (const [id, value] of [
      ["m_ghost", 5],
      ["x_tianyan", 5],
    ] as const) {
      const raw = { [id]: value };
      patch(cultivation, { learned: raw });
      cultivation.sanitize();
      expect(cultivation.learned, `未知 id ${id} 丢弃、超上限钳到 3`).toEqual(expectedLearned(raw));
      cells += 1;
    }
    for (const raw of CONTAINER_VALUES) {
      patch(cultivation, { learned: raw });
      cultivation.sanitize();
      expect(cultivation.learned, "整块坏形收成空表").toEqual({});
      cells += 1;
    }
    expect(cells, "BR-7 learned 格数").toBeGreaterThanOrEqual(46);
  });

  it("pills：2 味已知丹药 × 19 值 + 未知 id / 整块坏形，0 键首修即丢", () => {
    const inventory = useInventoryStore();
    const ids = [PILLS[0]!.id, PILLS[1]!.id];
    expect(
      ids.every((id) => pillDef(id) !== undefined),
      "夹具 id 必须存在",
    ).toBe(true);
    let cells = 0;
    for (const id of ids) {
      for (const value of LEVEL_VALUES) {
        const raw = { [id]: value };
        patch(inventory, { pills: raw });
        inventory.sanitize();
        const out = inventory.pills as Record<string, number>;
        expect(out, `pills[${id}]=${String(value)}`).toEqual(expectedPills(raw));
        for (const [key, count] of Object.entries(out)) {
          expect(Number.isInteger(count), "件数为整数").toBe(true);
          expect(count, "无 0 键").toBeGreaterThan(0);
          expect(pillDef(key), "键必须是已登记丹药").toBeTruthy();
        }
        inventory.sanitize();
        expect(canonJson(inventory.pills), "二次修形相等").toBe(canonJson(out));
        cells += 1;
      }
    }
    for (const [id, value] of [
      ["p_ghost", 5],
      [PILLS[0]!.id, 1.9],
    ] as const) {
      const raw = { [id]: value };
      patch(inventory, { pills: raw });
      inventory.sanitize();
      expect(inventory.pills, `未知 id 丢弃 / 小数取整`).toEqual(expectedPills(raw));
      cells += 1;
    }
    for (const raw of CONTAINER_VALUES) {
      patch(inventory, { pills: raw });
      inventory.sanitize();
      expect(inventory.pills, "整块坏形收成空表").toEqual({});
      cells += 1;
    }
    expect(cells, "BR-7 pills 格数").toBeGreaterThanOrEqual(46);
    // 阳性对照：1.9 枚实际落成 1 枚，而不是整键消失
    patch(inventory, { pills: { [PILLS[0]!.id]: 1.9 } });
    inventory.sanitize();
    expect(inventory.pills[PILLS[0]!.id], "1.9 → 1").toBe(1);
  });
});

// ---------------------------------------------------------------------------
// BR-8  B58 · linggen.growthMult 夹取后 cultPerSec 有限
// ---------------------------------------------------------------------------

const GROWTH_VALUES: readonly unknown[] = [
  0.5,
  0.6,
  1,
  1.2,
  4,
  4.5,
  5,
  0.1,
  0,
  -1,
  -1e308,
  1e308,
  Number.NEGATIVE_INFINITY,
  Number.POSITIVE_INFINITY,
  Number.NaN,
  "2",
  null,
  undefined,
  {},
  [],
  true,
];

function linggenWith(growthMult: unknown): LinggenProfile {
  return {
    roots: [{ element: "fire" as ElementId, aptitude: 30 }],
    gradeName: "凡灵根",
    growthMult: growthMult as number,
  };
}

/** 与 `player.cultPerSec` 同源的纯函数读数：`baseCultPerSec × max(0.05, 1+修炼项)` */
function cultPerSecAt(major: number, sub: number, linggenMult: number): number {
  const stats = computeFinalStats({
    major,
    sub,
    linggenMult,
    modSources: [] as StatMods[],
    sourceNames: [],
    equipFlats: { attack: gnZero(), defense: gnZero(), maxHp: gnZero() },
    daoFruit: 0,
    qiRich: false,
  });
  return baseCultPerSec(major, sub) * Math.max(0.05, 1 + (stats.mods.cultivationSpeed ?? 0));
}

describe("BR-8 · B58 growthMult ∈ [0.5,4.5] 且 cultPerSec 有限", () => {
  it("21 个倍率值：夹取后有限、域内原样，cultPerSec 有限为正，二次修形相等", () => {
    expect(GROWTH_VALUES.length).toBeGreaterThanOrEqual(20);
    const player = usePlayerStore();
    let cells = 0;
    for (const raw of GROWTH_VALUES) {
      patch(player, { major: 7, sub: 0, linggen: linggenWith(raw) });
      player.sanitize();
      const mult = player.linggen?.growthMult;
      expect(isFiniteNumber(mult), `growthMult=${String(raw)} 应有限`).toBe(true);
      expect(mult, "≥0.5").toBeGreaterThanOrEqual(0.5);
      expect(mult, "≤4.5").toBeLessThanOrEqual(4.5);
      if (isFiniteNumber(raw)) {
        expect(mult, "有限值夹到 [0.5,4.5]").toBe(Math.min(4.5, Math.max(0.5, raw)));
      } else {
        expect(mult, "非有限回 1").toBe(1);
      }
      expect(Number.isFinite(player.cultPerSec), "cultPerSec 有限").toBe(true);
      expect(player.cultPerSec, "cultPerSec 为正").toBeGreaterThan(0);
      player.sanitize();
      expect(player.linggen?.growthMult, "二次修形相等").toBe(mult);
      cells += 1;
    }
    expect(cells, "BR-8 实际扫描格数").toBeGreaterThanOrEqual(21);
    // 正常灵根产出域 [0.6,4.0] 原样保留
    for (const value of [0.6, 1.2, 4]) {
      patch(player, { major: 7, sub: 0, linggen: linggenWith(value) });
      player.sanitize();
      expect(player.linggen?.growthMult, `正常倍率 ${value} 原样`).toBe(value);
    }
  });

  it("父版本对照：未夹取的 1e308 让修炼项溢出，cultPerSec 变 Infinity", () => {
    // 父版本 stores/player.ts:1237 的 growthMult 写回是
    //   Number.isFinite(rawLinggen.growthMult) ? rawLinggen.growthMult : 1
    expect(isFiniteNumber(1e308)).toBe(true);
    const parentMult = 1e308;
    expect(parentMult, "父版本保留坏倍率（不满足 ≤4.5）").toBeGreaterThan(4.5);
    const parentCult = cultPerSecAt(7, 0, parentMult);
    expect(Number.isFinite(parentCult), "父版本 cultPerSec 溢出").toBe(false);
    expect(cultPerSecAt(7, 0, 4.5), "夹取后同一读数有限").toBeLessThan(Number.POSITIVE_INFINITY);
  });
});

// ---------------------------------------------------------------------------
// BR-9  B59 · 忆战快照的 GNum 与法宝等级
// ---------------------------------------------------------------------------

interface ReplayGnumCase {
  label: string;
  value: unknown;
  /** undefined = 形状认不出，整个 replay 丢弃 */
  expected?: GNum;
  /** 精确期望之外还要核的契约：指数夹到哪一端 */
  clamp?: number;
}

const REPLAY_GNUM_CASES: readonly ReplayGnumCase[] = [
  { label: "规范形", value: { m: 1.5, e: 3 }, expected: { m: 1.5, e: 3 } },
  { label: "零", value: { m: 0, e: 0 }, expected: { m: 0, e: 0 } },
  { label: "零带坏指数", value: { m: 0, e: 5 }, expected: { m: 0, e: 0 } },
  { label: "负尾数", value: { m: -3.5, e: 2 }, expected: { m: -3.5, e: 2 } },
  { label: "未归一 12e5", value: { m: 12, e: 5 }, expected: { m: 1.2, e: 6 } },
  { label: "未归一 0.5e2", value: { m: 0.5, e: 2 }, expected: { m: 5, e: 1 } },
  { label: "小数指数 3.7", value: { m: 2, e: 3.7 }, expected: { m: 2, e: 3 } },
  { label: "次正规尾数", value: { m: 5e-324, e: 0 }, expected: { m: 5, e: -300 } },
  { label: "指数上溢", value: { m: 1, e: 1e308 }, clamp: 300 },
  { label: "指数下溢", value: { m: 1, e: -1e308 }, clamp: -300 },
  { label: "指数 999", value: { m: 1, e: 999 }, clamp: 300 },
  { label: "指数 -999", value: { m: 1, e: -999 }, clamp: -300 },
  { label: "指数 301", value: { m: 1, e: 301 }, clamp: 300 },
  { label: "指数 -301", value: { m: 1, e: -301 }, clamp: -300 },
  { label: "巨大未归一", value: { m: 1e308, e: 1e308 }, clamp: 300 },
  { label: "缺尾数", value: { e: 0 } },
  { label: "缺指数", value: { m: 1 } },
  { label: "尾数非数字", value: { m: "1", e: 0 } },
  { label: "尾数 NaN", value: { m: Number.NaN, e: 0 } },
  { label: "尾数 Infinity", value: { m: Number.POSITIVE_INFINITY, e: 0 } },
  { label: "指数 NaN", value: { m: 1, e: Number.NaN } },
  { label: "指数 Infinity", value: { m: 1, e: Number.POSITIVE_INFINITY } },
  { label: "指数 -Infinity", value: { m: 1, e: Number.NEGATIVE_INFINITY } },
  { label: "null", value: null },
  { label: "undefined", value: undefined },
  { label: "字符串", value: "gnum" },
  { label: "数组", value: [] },
  { label: "空对象", value: {} },
  { label: "转原始值炸弹", value: JSON.parse('{"toString":null}') },
];

const ARTIFACT_LEVEL_CASES: ReadonlyArray<[label: string, level: unknown, expected?: number]> = [
  ["0", 0, 0],
  ["1", 1, 1],
  ["3", 3, 3],
  ["9", 9, 9],
  ["10 夹到 9", 10, 9],
  ["1e308 夹到 9", 1e308, 9],
  ["-5 归 0", -5, 0],
  ["3.7 → 3", 3.7, 3],
  ["-0.5 归 0", -0.5, 0],
  ["NaN → 整栏丢弃", Number.NaN],
  ["Infinity → 整栏丢弃", Number.POSITIVE_INFINITY],
  ["字符串 → 整栏丢弃", "3"],
  ["null → 整栏丢弃", null],
];

function validReplay(overrides: Partial<MarkReplay> = {}): MarkReplay {
  return {
    mods: {},
    attack: gn(1),
    defense: gn(1),
    maxHp: gn(1),
    speed: 100,
    skills: [],
    artifacts: [{ defId: ARTIFACTS[0]!.id, level: 3 }],
    pactId: null,
    ...overrides,
  };
}

function markWithReplay(replay: unknown): DaoMark {
  return {
    life: 1,
    daoPathId: null,
    targetId: "trial_x",
    targetName: "试炼",
    cleared: true,
    rounds: 3,
    buildName: "构筑",
    powerText: "战力",
    at: 1_000,
    replay: replay as MarkReplay,
  };
}

/** 真 store 修形：注入一枚道痕后跑 `endgame.sanitize()`，读回 replay */
function sanitizedReplay(replay: unknown): MarkReplay | undefined {
  const endgame = useEndgameStore();
  patch(endgame, { marks: [markWithReplay(replay)] });
  endgame.sanitize();
  const mark = endgame.marks[0];
  expect(mark, "道痕本身必须保留").toBeTruthy();
  return mark!.replay;
}

function replayGnumPostOk(out: GNum): boolean {
  if (!gnumWellFormed(out)) return false;
  if (out.m !== 0 && (!Number.isInteger(out.e) || out.e < -300 || out.e > 300)) return false;
  return Number.isFinite(toNum(out));
}

describe("BR-9 · B59 忆战 GNum 归一 / 指数夹域与法宝等级 0..9", () => {
  it("三维 GNum 域 29 值 × 3 轴：归一、指数 ∈ [-300,300]、toNum 有限、坏形状整栏丢弃", () => {
    expect(REPLAY_GNUM_CASES.length).toBeGreaterThanOrEqual(28);
    let cells = 0;
    for (const entry of REPLAY_GNUM_CASES) {
      for (const axis of ["attack", "defense", "maxHp"] as const) {
        const replay = validReplay({ [axis]: entry.value } as Partial<MarkReplay>);
        const out = sanitizedReplay(replay);
        if (entry.expected === undefined && entry.clamp === undefined) {
          expect(out, `${axis}=${entry.label} 应让整栏作废`).toBeUndefined();
          cells += 1;
          continue;
        }
        expect(out, `${axis}=${entry.label} 应留下`).toBeTruthy();
        const value = out![axis];
        expect(replayGnumPostOk(value), `${axis}=${entry.label} 后置条件`).toBe(true);
        if (entry.expected !== undefined) {
          expect(value, `${axis}=${entry.label} 精确值`).toEqual(entry.expected);
        }
        if (entry.clamp !== undefined) {
          expect(value.e, `${axis}=${entry.label} 指数夹到 ${entry.clamp}`).toBe(entry.clamp);
          expect(Math.abs(value.m) < 10, "尾数仍归一").toBe(true);
        }
        // 二次修形：把修形后的 replay 重新注入再修一次，逐字相等
        const again = sanitizedReplay(out);
        expect(canonJson(again), `${axis}=${entry.label} 二次修形相等`).toBe(canonJson(out));
        cells += 1;
      }
    }
    expect(cells, "BR-9 GNum 轴格数").toBeGreaterThanOrEqual(29 * 3);
  });

  it("6 个合法 GNum 交叉 6³：三维各自落域、组合不互相顶掉", () => {
    const domain = [
      { m: 1, e: 0 },
      { m: 1.5, e: 3 },
      { m: 12, e: 5 },
      { m: 1, e: 1e308 },
      { m: 1, e: -1e308 },
      { m: 0, e: 0 },
    ];
    let cells = 0;
    for (const attack of domain) {
      for (const defense of domain) {
        for (const maxHp of domain) {
          const out = sanitizedReplay(validReplay({ attack, defense, maxHp }));
          expect(out, "合法三维应留下").toBeTruthy();
          for (const axis of ["attack", "defense", "maxHp"] as const) {
            expect(replayGnumPostOk(out![axis]), `${axis} 后置条件`).toBe(true);
          }
          cells += 1;
        }
      }
    }
    expect(cells, "BR-9 三维交叉格数").toBe(216);
  });

  it("法宝等级 13 值：有限数夹到 [0,9] 整数，非数字 / 非有限整栏丢弃", () => {
    expect(ARTIFACT_LEVEL_CASES.length).toBeGreaterThanOrEqual(13);
    let cells = 0;
    for (const [label, level, expected] of ARTIFACT_LEVEL_CASES) {
      const out = sanitizedReplay(
        validReplay({ artifacts: [{ defId: ARTIFACTS[0]!.id, level }] as MarkReplay["artifacts"] }),
      );
      if (expected === undefined) {
        expect(out, `level=${label} 应让整栏作废`).toBeUndefined();
      } else {
        expect(out, `level=${label} 应留下`).toBeTruthy();
        expect(out!.artifacts[0]!.level, `level=${label}`).toBe(expected);
        expect(Number.isInteger(out!.artifacts[0]!.level), "等级为整数").toBe(true);
        expect(out!.artifacts[0]!.level, "≥0").toBeGreaterThanOrEqual(0);
        expect(out!.artifacts[0]!.level, "≤ARTIFACT_MAX_LEVEL").toBeLessThanOrEqual(
          ARTIFACT_MAX_LEVEL,
        );
      }
      cells += 1;
    }
    expect(cells, "BR-9 法宝等级格数").toBeGreaterThanOrEqual(13);
    expect(ARTIFACT_MAX_LEVEL, "法宝等级上限").toBe(9);
  });

  it("整栏形状 14 形：认不出的 replay 丢弃但道痕保留；合法 replay 逐字保留", () => {
    const badReplays: readonly unknown[] = [
      null,
      undefined,
      "replay",
      [],
      {},
      validReplay({ mods: null as unknown as StatMods }),
      validReplay({ mods: [] as unknown as StatMods }),
      validReplay({ speed: Number.NaN }),
      validReplay({ skills: "x" as unknown as MarkReplay["skills"] }),
      validReplay({ skills: [null] as unknown as MarkReplay["skills"] }),
      validReplay({ artifacts: "x" as unknown as MarkReplay["artifacts"] }),
      validReplay({ artifacts: [{}] as unknown as MarkReplay["artifacts"] }),
      validReplay({
        artifacts: [{ defId: 3, level: 1 }] as unknown as MarkReplay["artifacts"],
      }),
      validReplay({ attack: null as unknown as GNum }),
    ];
    expect(badReplays.length).toBeGreaterThanOrEqual(14);
    for (const replay of badReplays) {
      const out = sanitizedReplay(replay);
      expect(out, `replay=${JSON.stringify(canon(replay))?.slice(0, 40)} 应丢弃`).toBeUndefined();
    }
    const good = validReplay({
      mods: { attackPct: 0.1 },
      artifacts: [{ defId: ARTIFACTS[0]!.id, level: 3 }],
    });
    const out = sanitizedReplay(good);
    expect(out, "合法 replay 保留").toEqual(good);
  });

  it("消费侧：夹取后 formatGN / toNum 读得下去；父版本同一输入读出 e1e+308 与 Infinity", () => {
    const out = sanitizedReplay(validReplay({ attack: { m: 1, e: 1e308 } }));
    expect(out).toBeTruthy();
    expect(formatGN(out!.attack), "夹取后是正常科学计数").toMatch(/^1\.00e\d+$/);
    expect(Number.isFinite(toNum(out!.attack)), "toNum 有限").toBe(true);
    const snap = snapFromReplay("当年的你", out!);
    expect(Number.isFinite(toNum(snap.attack)), "快照攻击有限").toBe(true);
    expect(snap.artifacts?.[0]?.level, "快照法宝等级在域内").toBe(3);

    // 父版本（HEAD^）的 sanitizeMarkReplay 原样透传，同一读法给出坏读数
    const parentReplay = validReplay({ attack: { m: 1, e: 1e308 } });
    expect(toNum(parentReplay.attack), "父版本 toNum 是 Infinity").toBe(Number.POSITIVE_INFINITY);
    expect(formatGN(parentReplay.attack), "父版本 formatGN 拼出 e1e+308").toContain("e1e+308");
  });
});

// ---------------------------------------------------------------------------
// BR-10  B51–B59 父版本差分（等价判据逐字转录）
// ---------------------------------------------------------------------------

/** 父版本 `stores/game.ts:26-39`：sanitize 体不碰 started / saveVersion */
const parentGameFlag = (value: unknown): unknown => value;

/** 父版本 `stores/endgame.ts:352-382`：四个教学标记不在 sanitize 里 */
const parentEndgameFlag = (value: unknown): unknown => value;

/** 父版本 `stores/lore.ts:268-271`：seeded 不在 sanitize 里 */
const parentLoreFlag = (value: unknown): unknown => value;

/** 父版本 `stores/player.ts:958-959`：exp 只归一、age 只兜非有限 */
function parentExp(value: unknown): GNum {
  return gn(value as never);
}
function parentAge(value: unknown): number {
  return Number.isFinite(value) ? (value as number) : START_AGE;
}

/** 父版本 `stores/player.ts:1162`：insight 走旧的 insightOnLoad */
function parentInsight(raw: unknown, count: number): number {
  const numeric = typeof raw === "number" && Number.isFinite(raw);
  if (numeric && (raw !== 0 || count === 0)) return Math.max(0, raw);
  return legacyInsightOf(count);
}

/** 父版本 `stores/player.ts:1237`：growthMult 只判有限 */
function parentGrowthMult(raw: unknown): number {
  return isFiniteNumber(raw) ? raw : 1;
}

/** 父版本 `stores/cultivation.ts:54-56`：先判 lv>0 再 floor */
function parentLearnedLevel(value: number, maxLevel: number): number | null {
  return value > 0 ? Math.min(Math.floor(value), maxLevel) : null;
}

/** 父版本 `stores/inventory.ts:143-145`：先判 n>0 再 floor */
function parentPillCount(value: number): number | null {
  return value > 0 ? Math.floor(value) : null;
}

/** 父版本 `stores/dongfu.ts:135-151`：展开现有键再逐个夹，不重建白名单 */
function parentFrac(raw: unknown): Record<string, unknown> {
  const next: Record<string, unknown> = { ...(raw as Record<string, unknown>) };
  for (const key of Object.keys(next)) {
    const value = next[key];
    next[key] = isFiniteNumber(value) && value > 0 ? value % 1 : 0;
  }
  return next;
}

/** 父版本 `stores/endgame.ts:195-233`：gnumLike 只判有限，整块原样返回 */
function parentReplay(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const replay = raw as Partial<MarkReplay>;
  const gnumLike = (value: unknown): boolean => {
    if (!value || typeof value !== "object") return false;
    const g = value as { m?: unknown; e?: unknown };
    return (
      typeof g.m === "number" &&
      Number.isFinite(g.m) &&
      typeof g.e === "number" &&
      Number.isFinite(g.e)
    );
  };
  if (!replay.mods || typeof replay.mods !== "object" || Array.isArray(replay.mods))
    return undefined;
  if (!gnumLike(replay.attack) || !gnumLike(replay.defense) || !gnumLike(replay.maxHp))
    return undefined;
  if (typeof replay.speed !== "number" || !Number.isFinite(replay.speed)) return undefined;
  if (
    !Array.isArray(replay.skills) ||
    replay.skills.some((skill) => !skill || typeof skill !== "object")
  )
    return undefined;
  if (!Array.isArray(replay.artifacts)) return undefined;
  if (
    replay.artifacts.some(
      (artifact) =>
        !artifact ||
        typeof artifact !== "object" ||
        typeof artifact.defId !== "string" ||
        typeof artifact.level !== "number" ||
        !Number.isFinite(artifact.level),
    )
  )
    return undefined;
  return raw;
}

describe("BR-10 · B51–B59 父版本差分", () => {
  it("八个已修缺陷标签 / 十余条最小反例：父版本判据违反后置条件，现实现修回合法值", () => {
    const covered = new Set<string>();
    // B51 started / saveVersion / 教学标记 / seeded
    expect(typeof parentGameFlag("yes"), "父版本 started 原样留下非布尔").not.toBe("boolean");
    expect(Number.isInteger(parentGameFlag(1.5)), "父版本 version=1.5 不是整数").toBe(false);
    expect(typeof parentEndgameFlag(1), "父版本教学标记原样留下数字").not.toBe("boolean");
    expect(typeof parentLoreFlag("false"), "父版本 seeded 原样留下字符串").not.toBe("boolean");

    const game = useGameStore();
    patch(game, { started: "yes", saveVersion: 1.5 });
    game.sanitize();
    expect(typeof game.started, "现实现 started 是 boolean").toBe("boolean");
    expect(game.started, "非 true 的 started 收成 false").toBe(false);
    expect(Number.isInteger(game.saveVersion), "现实现版本号是整数").toBe(true);
    expect(game.saveVersion, "1.5 → 1").toBe(1);

    const endgame = useEndgameStore();
    patch(endgame, { endgameTutorialSeen: 1 });
    endgame.sanitize();
    expect(endgame.endgameTutorialSeen, "现实现教学标记收成 false").toBe(false);

    const lore = useLoreStore();
    patch(lore, { seeded: "false" });
    lore.sanitize();
    expect(lore.seeded, "现实现 seeded 收成 false").toBe(false);

    const inventory = useInventoryStore();
    patch(inventory, { seenSeeded: 1 });
    inventory.sanitize();
    expect(typeof inventory.seenSeeded, "现实现 seenSeeded 是 boolean").toBe("boolean");
    expect(inventory.seenSeeded, "坏 truthy 走一次播种后置 true").toBe(true);
    expect(typeof parentGameFlag(1), "父版本 seenSeeded 仍是数字").toBe("number");
    covered.add("B51");

    // B52 bond：0 在父版本里既不是 null 也不是对象
    expect(parentGameFlag(0), "父版本 bond=0 原样").toBe(0);
    const player = usePlayerStore();
    patch(player, { bond: 0 });
    player.sanitize();
    expect(player.bond, "现实现 bond=0 → null").toBeNull();
    covered.add("B52");

    // B53 exp / age：负值在父版本原样
    expect(parentExp({ m: -5, e: 3 }).m, "父版本 exp.m 仍为负").toBe(-5);
    expect(parentAge(-5), "父版本 age 仍为负").toBe(-5);
    patch(player, { exp: { m: -5, e: 3 }, age: -5 });
    player.sanitize();
    expect(player.exp, "现实现负修为归零").toEqual(gnZero());
    expect(player.age, "现实现负寿元归零").toBe(0);
    covered.add("B53");

    // B55 insight：父版本首修 0，第二次加载补 42
    expect(parentInsight(-1, 3), "父版本首修 -1 → 0").toBe(0);
    expect(parentInsight(0, 3), "父版本二次加载 0 → 42").toBe(42);
    patch(player, { reincarnation: baseReincarnation(3, -1, false) });
    player.sanitize();
    const firstInsight = player.reincarnation.insight;
    player.sanitize();
    expect(firstInsight, "现实现首修 0").toBe(0);
    expect(player.reincarnation.insight, "现实现二次不补").toBe(0);
    expect(player.reincarnation.insightSettled).toBe(true);
    covered.add("B55");

    // B56 frac：父版本把整片数字展开成 {}，三键消失
    expect(Object.keys(parentFrac(7.5)), "父版本 frac=7.5 丢光三键").toEqual([]);
    const dongfu = useDongfuStore();
    patch(dongfu, { frac: 7.5 });
    dongfu.sanitize();
    expect(Object.keys(dongfu.frac).sort(), "现实现重建三键").toEqual(["herb", "ore", "wudao"]);
    covered.add("B56");

    // B57 learned / pills：父版本留下 0 键
    expect(parentLearnedLevel(0.5, 9), "父版本 learned 留下 0 级键").toBe(0);
    expect(parentPillCount(0.5), "父版本 pills 留下 0 件键").toBe(0);
    const cultivation = useCultivationStore();
    patch(cultivation, { learned: { [GONGFA[0]!.id]: 0.5 } });
    cultivation.sanitize();
    expect(cultivation.learned, "现实现首修即丢 0 级键").toEqual({});
    patch(inventory, { pills: { [PILLS[0]!.id]: 0.5 } });
    inventory.sanitize();
    expect(inventory.pills, "现实现首修即丢 0 件键").toEqual({});
    covered.add("B57");

    // B58 growthMult：父版本不夹；父版本读数溢出，现实现有限
    expect(parentGrowthMult(1e308), "父版本 growthMult 原样").toBe(1e308);
    expect(Number.isFinite(parentGrowthMult(1e308)), "父版本倍率有限但越界").toBe(true);
    expect(
      Number.isFinite(cultPerSecAt(7, 0, parentGrowthMult(1e308))),
      "父版本 cultPerSec 溢出",
    ).toBe(false);
    patch(player, { major: 7, sub: 0, linggen: linggenWith(1e308) });
    player.sanitize();
    expect(player.linggen?.growthMult, "现实现夹到 4.5").toBe(4.5);
    expect(Number.isFinite(player.cultPerSec), "现实现 cultPerSec 有限").toBe(true);
    covered.add("B58");

    // B59 replay：父版本原样透传 → toNum Infinity、法宝等级越界；现实现夹域
    const parentBadReplay = parentReplay(
      validReplay({
        attack: { m: 1, e: 1e308 },
        artifacts: [{ defId: ARTIFACTS[0]!.id, level: 1e308 }],
      }),
    ) as MarkReplay;
    expect(toNum(parentBadReplay.attack), "父版本 toNum 是 Infinity").toBe(
      Number.POSITIVE_INFINITY,
    );
    expect(parentBadReplay.artifacts[0]!.level, "父版本法宝等级越界").toBe(1e308);
    const out = sanitizedReplay(
      validReplay({
        attack: { m: 1, e: 1e308 },
        artifacts: [{ defId: ARTIFACTS[0]!.id, level: 1e308 }],
      }),
    );
    expect(out?.attack.e, "现实现指数夹到 300").toBe(300);
    expect(out?.artifacts[0]?.level, "现实现法宝等级夹到 9").toBe(9);
    covered.add("B59");
    expect(covered.size, "BR-10 覆盖的已修缺陷标签数").toBeGreaterThanOrEqual(8);
  });
});
