/**
 * 形式化验证 · 构筑 / 虚界 / 远征 / 传承用量的形状族修形后置条件（SF 组，F71–F74）
 *
 * ## 为什么单开一组（与既有判据的分工）
 *
 * `sanitizeTotalLaws.spec.ts` 已把「17 分片 × 顶层字段 × 坏值」的修形全函数性与幂等
 * 证到 4,760 格，但它只灌**单字段的标量坏值**；`saveEnvelopeShapeFuzz.spec.ts` 反向
 * 搜的是「整档信封里的形状族」，命中 F71–F74 后留下的是**定性的回归用例**。两份都
 * 没有把「这类坏形状空间有多大、修形器的值域到底长什么样」写成可枚举的后置条件：
 *
 * ```text
 * F71  heritageUses 的坏值域（对象 / 数组 / 字符串数字 / 超上限 / 未知 id …）？
 * F72  构筑快照逐字段修形后，list 的每个元素 / 槽位 / 辅修表究竟落在什么域？
 * F73  虚界修形后的「要么 null、要么可被 worldFoeSnap 消费」能否机械判定？
 * F74  worldRun.sealedMods 的键值域，与 chooseRouteNode / runSnap 的全函数性？
 * ```
 *
 * 本文件把这四问摊成显式的**有限定义域**，逐格断言修形后的后置条件，并把 F71–F74
 * 的最小反例做成「父版本判据违反 ←→ 现实现修回」的差分。
 *
 * ## 判据（SF-1~SF-10）
 *
 *   SF-1  loadouts.sanitize 结构闭合：任意坏形 list 修形后，每个元素是对象、
 *        `id` 非空字符串、`name` 非空且已裁到 NAME_MAX、`seal` 字符串、
 *        `mainGongfa` 为字符串或 null、`subGongfa`/`artifactIds` 为**字符串数组且唯一**、
 *        `equipment` 的键必须是真实 `EquipSlot`、值必须是非空字符串。
 *        （来源 `stores/loadouts.ts:31-66`；定义域见 §1）
 *   SF-2  loadouts.sanitize 幂等：同一坏形域二次修形后与一次修形**严格内存相等**
 *        （canon 编码 NaN / ±Infinity / -0 / undefined，不靠 JSON 折叠）。
 *   SF-3  applyLoadout 全函数：对任意修形后的 list，逐个元素调用与未知 id 调用都不抛，
 *        已有 id 返回 true、未知 id 返回 false。
 *   SF-4  虚界二分：endgame.sanitize 后 `voidWorld` 要么 null，要么满足
 *        `WorldFoeShape` / `WorldRouteNode` / 世界标量的全形，且
 *        `expeditionForecastFoes → worldFoeSnap → previewFight` 三条消费路径不抛。
 *        （来源 `stores/endgame.ts:127-284`）
 *   SF-5  虚界幂等 + 真实世界兼容：同一坏形域二次修形逐字相等；5 个真实
 *        `CELESTIAL_WORLDS` 换 `id:"void"` 后必须原样保留且可消费（不误杀）。
 *   SF-6  worldRun 闭合：修形后要么 null，要么 `worldId` 可解析、`layer` ∈
 *        [0, EXPEDITION_GUARDIAN_LAYER] 整数、`carriedHpPct` ∈ [0.05, 1]、
 *        `bonus`/`totalRounds`/`winStacks` 为整数、`starFavor` ∈ [1, 上限]；
 *        `sealedMods` 若在，必须每个 own 键的值都是**有限数字**（无可读词条则丢字段）。
 *        （来源 `stores/endgame.ts:61-77,397-440`）
 *   SF-7  消费侧全函数：修形后的 run 在 fate 道途下，`previewFight`（即 runSnap 的
 *        `stackedMods` 路径）与 `chooseRouteNode` 对任意 sealedMods 坏形都不抛。
 *   SF-8  heritageUses 闭合：只含已知传承 id 与**有限非负整数**；正整数按各传承上限
 *        钳（丹心 3、其余 1）；字符串数字按 Number 语义兼容；对象 / 数组 / 布尔 /
 *        非有限值 / 未知 id 一律丢弃。
 *        （来源 `stores/player.ts:749-775`、`core/heritageEffects.ts:52-54`）
 *   SF-9  heritageUses 幂等：同一坏形域二次 `player.sanitize()` 后该字段逐字相等。
 *   SF-10 F71–F74 父版本差分：父版本（3abb9565）的四个判据逐字转录，同一份最小反例
 *        在旧判据上违反 SF-1 / SF-4 / SF-6 / SF-8 或让消费侧抛错，在现实现上修回。
 *
 * ## 定义域（显式有限集，均带数量下限断言）
 *
 * ```text
 * SF-1/2  ~2,600 个构筑坏形：7 个字段的边际坏值 + 5×2×3×4×3×7 字段交叉 + 列表级坏形
 * SF-3    修形后 list 的每个元素 × 1 次 + 未知 id，≥1,400 次 applyLoadout
 * SF-4/5  ~540 个虚界坏形（5 个真实世界的边际变异 × foe/guardian/routes 交叉 + 整块坏形）
 * SF-6    ~120 个 worldRun 坏形（16 种 sealedMods × {void, 真实界, 认不得} + 数值字段坏值）
 * SF-7    ~44 个「修形后仍有 run」的格 × previewFight 5 个预测敌 + chooseRouteNode 1 次
 * SF-8/9  8 个已知传承 × 42 个值 + 未知 id + 整块记录坏形，共 ~340 格 × 两次修形
 * SF-10   4 条最小反例 × {父版本判据, 现实现}
 * ```
 *
 * ## 父版本判据的转录方式
 *
 * spec 不依赖运行时 `git`（B62 的同一纪律）：F71 的裸 `Number`、F72 的只查外层 filter、
 * F73 的浅层虚界验证、F74 的 `{...run}` 原样透传都逐字转录自父提交
 * `3abb9565`，注释里注明父版本文件与行号；等价性由那几行源码逐字对照。
 *
 * 运行：`bun run test -- src/core/formal/shapeFamilyLaws.spec.ts`。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import type {
  CelestialWorldDef,
  CombatRules,
  Loadout,
  StatMods,
  WorldFoeShape,
  WorldRouteNode,
  WorldRunState,
} from "@/types";
import {
  CELESTIAL_WORLDS,
  EXPEDITION_GUARDIAN_LAYER,
  EXPEDITION_ROUTE_LAYERS,
  celestialWorldDef,
} from "@/data/endgame";
import { STAR_FAVOR_REWARD_MULT } from "@/core/astronomy";
import { EQUIP_SLOT_NAMES } from "@/data/equipment";
import { GONGFA, gongfaDef } from "@/data/gongfa";
import { HERITAGE_DEFS, heritageDef, type HeritageId } from "@/data/heritage";
import { craftGuaranteeCrafts } from "@/core/heritageEffects";
import { applyLoadout } from "@/core/loadoutService";
import {
  chooseRouteNode,
  expeditionForecastFoes,
  previewFight,
  type FightPreview,
  type StepOutcome,
} from "@/core/expedition";
import { worldFoeSnap } from "@/core/gauntlet";
import { stackedMods } from "@/core/daoDepth";
import { mulberry32, RandomService } from "@/utils/random";
import { asArray, asFiniteNumber, asObjectOrNull } from "@/utils/saveShape";
import { NAME_MAX } from "@/utils/nameLimit";
import { gn } from "@/utils/gnum";
import { useCultivationStore } from "@/stores/cultivation";
import { useEndgameStore } from "@/stores/endgame";
import { useLoadoutsStore } from "@/stores/loadouts";
import { usePlayerStore } from "@/stores/player";

// ---------------------------------------------------------------------------
// 0. 公共夹具
// ---------------------------------------------------------------------------

/** 强制转原始值的对象 —— F69/F71/F72/F74 共用的同一形状 */
const BOMB = (): unknown => JSON.parse('{"toString":null}');

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** `clone` 不能复制 undefined（JSON.stringify(undefined) 返回 undefined）；
 *  坏形域里 undefined 是合法输入，故单开一个保留它的版本。 */
const cloneCase = <T>(v: T): T => (v === undefined ? v : clone(v));

/** 显式坏值全集（标量族） */
const BAD_VALUES: unknown[] = [
  undefined,
  null,
  0,
  1,
  -1,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
  "",
  "x",
  "7",
  true,
  false,
  [],
  [1],
  {},
  BOMB(),
];

/**
 * 严格内存编码 —— 幂等比较用。
 *
 * `JSON.stringify` 把 NaN / ±Infinity 都折成 null、把 -0 折成 0、把 undefined 键丢掉，
 * 恰好会把「第一次留 NaN、第二次换成 0」误判成幂等（与 SA-3 同一口径）。
 */
function canon(value: unknown, seen = new Set<unknown>()): string {
  if (value === undefined) return "undefined";
  if (value === null) return "null";
  switch (typeof value) {
    case "number":
      if (Number.isNaN(value)) return "NaN";
      if (value === Number.POSITIVE_INFINITY) return "Infinity";
      if (value === Number.NEGATIVE_INFINITY) return "-Infinity";
      if (Object.is(value, -0)) return "-0";
      return String(value);
    case "string":
      return JSON.stringify(value);
    case "boolean":
      return value ? "true" : "false";
    case "bigint":
      return `${value}n`;
    case "symbol":
      return String(value);
    case "function":
      return "function";
  }
  if (seen.has(value)) return "[cycle]";
  seen.add(value);
  if (Array.isArray(value)) return `[${value.map((v) => canon(v, seen)).join(",")}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canon(obj[k], seen)}`)
    .join(",")}}`;
}

function emptyLinggen(): never {
  return { roots: [] } as never;
}

/** 起一份干净 store，并把玩家放到一个能参与天界战斗的境界 */
function freshPlayer(major = 12): void {
  resetPinia();
  const player = usePlayerStore();
  player.initCharacter("形状形式化", emptyLinggen());
  player.major = major;
}

/** 真实三维护持参照（worldFoeSnap 的 ref 参数；只要求形状，不要求量级） */
const REF_STATS = { attack: gn(1000), defense: gn(1000), maxHp: gn(10000) } as never;

const RNG_SEED = 20261214;

/** 坏形赋值的唯一入口：直接 `as never` 会把属性读成 `never` 类型（TS 控制流），
 *  通过 `unknown` 转型保留 `CelestialWorldDef | null` / `WorldRunState | null`。 */
function setVoidWorld(store: ReturnType<typeof useEndgameStore>, raw: unknown): void {
  store.voidWorld = raw as CelestialWorldDef | null;
}

function setWorldRun(store: ReturnType<typeof useEndgameStore>, raw: unknown): void {
  store.worldRun = raw as WorldRunState | null;
}

// ---------------------------------------------------------------------------
// 1. 构筑快照的坏形域（SF-1~SF-3）
// ---------------------------------------------------------------------------

const EQUIP_SLOTS = Object.keys(EQUIP_SLOT_NAMES) as (keyof typeof EQUIP_SLOT_NAMES)[];
const REAL_MAIN = GONGFA.find((g) => g.type === "main")!.id;
const REAL_SUB = (GONGFA.find((g) => g.type !== "main") ?? GONGFA[0]!).id;

/**
 * 手工登记的「修形器输出键全集」—— 与各 interface 做双向类型级检查。
 *
 * 新增一个字段而忘了登记时，`bun run type-check` 会在这里报错：这比在运行时
 * 猜「哪些字段该被修」可靠（与第 456 轮「清单型判据守清单、反向扫描守产品」是同一个形状）。
 */
const LOADOUT_KEYS = [
  "id",
  "name",
  "seal",
  "mainGongfa",
  "subGongfa",
  "artifactIds",
  "equipment",
] as const satisfies readonly (keyof Loadout)[];
const LOADOUT_KEYS_COMPLETE: Exclude<keyof Loadout, (typeof LOADOUT_KEYS)[number]> extends never
  ? true
  : never = true;

const FOE_KEYS = [
  "name",
  "icon",
  "atkR",
  "defR",
  "hpR",
  "speed",
  "skills",
  "mods",
] as const satisfies readonly (keyof WorldFoeShape)[];
const FOE_KEYS_COMPLETE: Exclude<keyof WorldFoeShape, (typeof FOE_KEYS)[number]> extends never
  ? true
  : never = true;

const ROUTE_NODE_KEYS = [
  "id",
  "name",
  "desc",
  "foe",
  "rules",
  "bonus",
  "riskText",
] as const satisfies readonly (keyof WorldRouteNode)[];
const ROUTE_NODE_KEYS_COMPLETE: Exclude<
  keyof WorldRouteNode,
  (typeof ROUTE_NODE_KEYS)[number]
> extends never
  ? true
  : never = true;

/** `sanitizeCombatRules` 收的标量字段（来源 `stores/endgame.ts:79-125`） */
const RULE_SCALARS = [
  "maxRounds",
  "playerAtkMult",
  "enemyAtkMult",
  "enemyHpMult",
  "healMult",
  "shieldCapRatio",
  "playerStartHpPct",
] as const satisfies readonly (keyof CombatRules)[];
type RuleScalar = Exclude<keyof CombatRules, "playerExtraMods" | "enemyExtraMods" | "perRounds">;
const RULE_SCALARS_COMPLETE: Exclude<RuleScalar, (typeof RULE_SCALARS)[number]> extends never
  ? true
  : never = true;

const RULE_PER_ROUND_KEYS = [
  "interval",
  "playerHealPct",
  "playerShieldPct",
  "enemyAtkGrowth",
] as const;
type PerRoundKey = keyof NonNullable<CombatRules["perRounds"]>;
const RULE_PER_ROUND_KEYS_COMPLETE: Exclude<
  PerRoundKey,
  (typeof RULE_PER_ROUND_KEYS)[number]
> extends never
  ? true
  : never = true;

interface LoadoutCase {
  label: string;
  raw: unknown;
}

function loadoutOf(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "ok",
    name: "基准构筑",
    seal: "道",
    mainGongfa: null,
    subGongfa: [],
    artifactIds: [],
    equipment: {},
    ...over,
  };
}

function loadoutFieldCases(): LoadoutCase[] {
  const cases: LoadoutCase[] = [];
  const push = (label: string, over: Record<string, unknown>): void => {
    cases.push({ label, raw: [loadoutOf(over)] });
  };
  for (const value of [BOMB(), 42, "", "ok", "ok"]) {
    push(`id=${canon(value).slice(0, 24)}`, { id: value });
  }
  for (const value of [BOMB(), 42, "", null, "织云", " 裁掉我  "]) {
    push(`name=${canon(value).slice(0, 24)}`, { name: value });
  }
  for (const value of BAD_VALUES) push(`seal=${canon(value).slice(0, 24)}`, { seal: value });
  for (const value of [BOMB(), 42, "", null, REAL_MAIN, REAL_SUB]) {
    push(`mainGongfa=${canon(value).slice(0, 24)}`, { mainGongfa: value });
  }
  for (const value of [
    BOMB(),
    "not-array",
    [BOMB(), REAL_SUB],
    [42],
    [],
    [REAL_SUB, REAL_SUB, ""],
    [null, undefined, REAL_SUB],
  ]) {
    push(`subGongfa=${canon(value).slice(0, 24)}`, { subGongfa: value });
  }
  for (const value of [BOMB(), "not-array", [BOMB(), "af_muyu"], [], ["af_muyu", "af_muyu"]]) {
    push(`artifactIds=${canon(value).slice(0, 24)}`, { artifactIds: value });
  }
  for (const value of [
    BOMB(),
    null,
    [],
    "not-object",
    { weapon: BOMB() },
    { weapon: 42 },
    { weapon: "" },
    { weapon: "u1" },
    { ghost: "u1" },
    { weapon: "u1", body: 42 },
    { weapon: "u1", body: "u2" },
  ]) {
    push(`equipment=${canon(value).slice(0, 24)}`, { equipment: value });
  }
  // 列表级坏形：整个 list 不是数组
  for (const value of BAD_VALUES) {
    cases.push({ label: `list=${canon(value).slice(0, 24)}`, raw: value });
  }
  // 多元素列表：保留一条好构筑，混入坏元素 / 重复 id
  cases.push({
    label: "mixed elements",
    raw: [
      loadoutOf(),
      null,
      42,
      "str",
      [],
      { ...loadoutOf(), id: "" },
      { ...loadoutOf(), id: "dup" },
      { ...loadoutOf(), id: "dup", name: BOMB() },
    ],
  });
  return cases;
}

function loadoutCrossCases(): LoadoutCase[] {
  const names = [BOMB(), 12345, "", " 长名构筑 ", null];
  const seals = [BOMB(), "道"];
  const mains = [BOMB(), REAL_MAIN, null];
  const subs = [[BOMB(), REAL_SUB], [42], [], [REAL_SUB, REAL_SUB]];
  const arts = [[BOMB(), "af_muyu"], [], ["af_muyu", "af_muyu"]];
  const equips: unknown[] = [
    { weapon: BOMB() },
    { weapon: 42 },
    { weapon: "" },
    { weapon: "u1" },
    { ghost: "u1" },
    [],
    BOMB(),
  ];
  const cases: LoadoutCase[] = [];
  for (const name of names)
    for (const seal of seals)
      for (const mainGongfa of mains)
        for (const subGongfa of subs)
          for (const artifactIds of arts)
            for (const equipment of equips) {
              cases.push({
                label: `cross name=${canon(name)} seal=${canon(seal)} main=${canon(
                  mainGongfa,
                )} sub=${canon(subGongfa)} art=${canon(artifactIds)} equip=${canon(equipment)}`,
                raw: [loadoutOf({ name, seal, mainGongfa, subGongfa, artifactIds, equipment })],
              });
            }
  return cases;
}

const LOADOUT_DOMAIN: LoadoutCase[] = [...loadoutFieldCases(), ...loadoutCrossCases()];

function sanitizeLoadoutRaw(raw: unknown): Loadout[] {
  const loadouts = useLoadoutsStore();
  loadouts.list = raw as Loadout[];
  loadouts.sanitize();
  return loadouts.list;
}

/** SF-1 的后置条件 —— 构筑元素 / 槽位 / 辅修表的类型域 */
function expectLoadoutShape(list: Loadout[]): void {
  expect(Array.isArray(list), "修形后的 list 不是数组").toBe(true);
  for (const [index, loadout] of list.entries()) {
    const where = `list[${index}]`;
    expect(loadout !== null && typeof loadout === "object", `${where} 不是对象`).toBe(true);
    expect(Array.isArray(loadout), `${where} 是数组`).toBe(false);
    expect(typeof loadout.id, `${where}.id 不是字符串`).toBe("string");
    expect(loadout.id.length, `${where}.id 是空串`).toBeGreaterThan(0);
    expect(typeof loadout.name, `${where}.name 不是字符串`).toBe("string");
    expect(loadout.name, `${where}.name 是空串`).not.toBe("");
    expect(loadout.name, `${where}.name 未 trim`).toBe(loadout.name.trim());
    expect(loadout.name.length, `${where}.name 超过 NAME_MAX`).toBeLessThanOrEqual(NAME_MAX);
    expect(typeof loadout.seal, `${where}.seal 不是字符串`).toBe("string");
    expect(
      loadout.mainGongfa === null || typeof loadout.mainGongfa === "string",
      `${where}.mainGongfa 既不是字符串也不是 null`,
    ).toBe(true);
    for (const field of ["subGongfa", "artifactIds"] as const) {
      const values = loadout[field];
      expect(Array.isArray(values), `${where}.${field} 不是数组`).toBe(true);
      for (const value of values) {
        expect(typeof value, `${where}.${field} 的元素不是字符串`).toBe("string");
      }
      expect(new Set(values).size, `${where}.${field} 有重复条目`).toBe(values.length);
    }
    expect(Array.isArray(loadout.equipment), `${where}.equipment 是数组`).toBe(false);
    for (const [slot, uid] of Object.entries(loadout.equipment)) {
      expect(
        Object.prototype.hasOwnProperty.call(EQUIP_SLOT_NAMES, slot),
        `${where}.equipment 含未知槽位 ${slot}`,
      ).toBe(true);
      expect(typeof uid, `${where}.equipment.${slot} 不是字符串`).toBe("string");
      expect((uid as string).length, `${where}.equipment.${slot} 是空串`).toBeGreaterThan(0);
    }
  }
}

// ---------------------------------------------------------------------------
// 2. 虚界的坏形域（SF-4 / SF-5）
// ---------------------------------------------------------------------------

interface WorldCase {
  label: string;
  raw: unknown;
}

function realFoeTemplate(): WorldFoeShape {
  return clone(CELESTIAL_WORLDS[0]!.foes[0]!);
}

function realGuardianTemplate(): WorldFoeShape {
  return clone(CELESTIAL_WORLDS[0]!.guardian);
}

function realNodeTemplate(): WorldRouteNode {
  return clone(CELESTIAL_WORLDS[0]!.routes[0]![0]!);
}

function realRoutesTemplate(): [WorldRouteNode, WorldRouteNode][] {
  return clone(CELESTIAL_WORLDS[0]!.routes);
}

/** 以真实世界为骨架、id 换成 void 的合法虚界 */
function validVoidWorld(): CelestialWorldDef {
  return { ...clone(CELESTIAL_WORLDS[0]!), id: "void" };
}

function voidWorldOf(patch: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...validVoidWorld(), ...patch } as unknown as Record<string, unknown>;
}

const FOE_VARIANTS: unknown[] = [
  realFoeTemplate(),
  { name: "虚影" },
  { name: "虚影", skills: [] },
  { ...realFoeTemplate(), name: "" },
  { ...realFoeTemplate(), icon: 42 },
  { ...realFoeTemplate(), atkR: Number.NaN },
  { ...realFoeTemplate(), atkR: -1 },
  { ...realFoeTemplate(), defR: Number.POSITIVE_INFINITY },
  { ...realFoeTemplate(), hpR: "1" },
  { ...realFoeTemplate(), speed: undefined },
  { ...realFoeTemplate(), skills: undefined },
  { ...realFoeTemplate(), skills: [{ name: "试击" }] },
  { ...realFoeTemplate(), skills: [{ name: "试击", mult: 1, rate: 0.5, effect: 42 }] },
  { ...realFoeTemplate(), mods: { attackPct: BOMB() } },
  { ...realFoeTemplate(), mods: null },
];

const GUARDIAN_VARIANTS: unknown[] = [
  realGuardianTemplate(),
  { name: "守界者", skills: [] },
  { name: "守界者" },
  null,
  { ...realGuardianTemplate(), skills: "x" },
];

const ROUTES_VARIANTS: unknown[] = [
  realRoutesTemplate(),
  [],
  realRoutesTemplate().slice(0, EXPEDITION_ROUTE_LAYERS - 1),
  [...realRoutesTemplate(), realRoutesTemplate()[0]],
  [[realNodeTemplate()], ...realRoutesTemplate().slice(1)],
  [
    [
      { ...realNodeTemplate(), foe: { name: "虚影" } },
      { ...realNodeTemplate(), bonus: Number.NaN },
    ],
    ...realRoutesTemplate().slice(1),
  ],
  [
    [{ ...realNodeTemplate(), rules: BOMB() }, realNodeTemplate()],
    ...realRoutesTemplate().slice(1),
  ],
  [[null, realNodeTemplate()], ...realRoutesTemplate().slice(1)],
];

function worldFieldCases(): WorldCase[] {
  const cases: WorldCase[] = [];
  const push = (label: string, raw: unknown): void => {
    cases.push({ label, raw });
  };
  for (const value of BAD_VALUES) push(`whole=${canon(value).slice(0, 24)}`, value);
  // 显式列出每个字段的坏值（label 带上字段名，不靠拆串猜键）
  for (const [field, values] of Object.entries({
    id: [undefined, "chiyan", 42],
    name: ["", 42],
    seal: [42],
    desc: [42],
    anchorTier: [Number.NaN, Number.POSITIVE_INFINITY, 0, -1],
    entryCost: [Number.NaN, Number.NEGATIVE_INFINITY],
    rewardDaoSource: [Number.NaN],
    fights: [0, Number.NaN, 0.5],
    healBetweenPct: [Number.NaN],
    ruleText: [[], [1]],
    rules: [null, [], {}, BOMB(), { nonsense: BOMB() }],
    foes: [[], ["x"]],
    guardian: [null, { name: "守界者" }],
    routes: [[], realRoutesTemplate().slice(0, EXPEDITION_ROUTE_LAYERS - 1)],
  }) as [string, unknown[]][]) {
    for (const value of values) {
      push(`${field}=${canon(value).slice(0, 24)}`, voidWorldOf({ [field]: value }));
    }
  }
  // 全形交叉：敌 / 界主 / 路线各自坏，其他字段合法
  for (const foe of FOE_VARIANTS) {
    for (const guardian of GUARDIAN_VARIANTS) {
      for (const routes of ROUTES_VARIANTS) {
        push(
          `cross foe=${canon(foe).slice(0, 32)} guardian=${canon(guardian).slice(
            0,
            16,
          )} routes=${canon(routes).slice(0, 24)}`,
          voidWorldOf({
            foes: [foe],
            guardian,
            routes,
          }),
        );
      }
    }
  }
  // 接受分支的正向样本：真实世界 + 只动「不应被误杀」的字段
  for (const world of CELESTIAL_WORLDS) {
    push(`real ${world.id}`, { ...clone(world), id: "void" });
  }
  push("starTied true", voidWorldOf({ starTied: true }));
  push("starTied false", voidWorldOf({ starTied: false }));
  push(
    "rebuilt baseline",
    voidWorldOf({
      foes: [realFoeTemplate()],
      guardian: realGuardianTemplate(),
      routes: realRoutesTemplate(),
    }),
  );
  push("cosmetic rules junk", voidWorldOf({ rules: { nonsense: BOMB() } }));
  push(
    "cosmetic foe mods junk",
    voidWorldOf({
      foes: [{ ...realFoeTemplate(), mods: { attackPct: BOMB() } }],
      guardian: realGuardianTemplate(),
      routes: realRoutesTemplate(),
    }),
  );
  push(
    "extreme numeric foe",
    voidWorldOf({
      foes: [{ ...realFoeTemplate(), atkR: 1e308, defR: 1e308, hpR: 1e308, speed: 1e308 }],
      guardian: realGuardianTemplate(),
      routes: realRoutesTemplate(),
    }),
  );
  push(
    "complete perRounds",
    voidWorldOf({
      rules: {
        perRounds: { interval: 5, playerHealPct: 0.1, playerShieldPct: 0.1, enemyAtkGrowth: 0.2 },
      },
    }),
  );
  push(
    "partial perRounds",
    voidWorldOf({
      rules: { perRounds: { interval: 5, playerHealPct: 0.1 } },
    }),
  );
  return cases;
}

const WORLD_DOMAIN: WorldCase[] = worldFieldCases();

function expectFoeShape(foe: WorldFoeShape, where: string): void {
  expect(
    foe !== null && typeof foe === "object" && !Array.isArray(foe),
    `${where} 不是敌形对象`,
  ).toBe(true);
  expect(typeof foe.name, `${where}.name 不是字符串`).toBe("string");
  expect(foe.name, `${where}.name 为空`).not.toBe("");
  expect(typeof foe.icon, `${where}.icon 不是字符串`).toBe("string");
  for (const ratio of ["atkR", "defR", "hpR", "speed"] as const) {
    expect(typeof foe[ratio], `${where}.${ratio} 不是数字`).toBe("number");
    expect(Number.isFinite(foe[ratio]), `${where}.${ratio} 非有限`).toBe(true);
    expect(foe[ratio], `${where}.${ratio} 为负`).toBeGreaterThanOrEqual(0);
  }
  expect(Array.isArray(foe.skills), `${where}.skills 不是数组`).toBe(true);
  for (const [index, skill] of foe.skills.entries()) {
    expect(typeof skill.name, `${where}.skills[${index}].name 不是字符串`).toBe("string");
    expect(Number.isFinite(skill.mult), `${where}.skills[${index}].mult 非有限`).toBe(true);
    expect(Number.isFinite(skill.rate), `${where}.skills[${index}].rate 非有限`).toBe(true);
    expect(
      skill.effect === undefined || typeof skill.effect === "string",
      `${where}.skills[${index}].effect 类型不对`,
    ).toBe(true);
  }
  if (foe.mods !== undefined) {
    expect(foe.mods !== null && typeof foe.mods === "object", `${where}.mods 不是对象`).toBe(true);
    expect(Array.isArray(foe.mods), `${where}.mods 是数组`).toBe(false);
    for (const [key, value] of Object.entries(foe.mods)) {
      expect(typeof value, `${where}.mods.${key} 不是数字`).toBe("number");
      expect(Number.isFinite(value), `${where}.mods.${key} 非有限`).toBe(true);
    }
  }
}

/** SF-4 的后置条件：要么 null（调用方判），要么世界全形可被消费 */
function expectWorldShape(world: CelestialWorldDef): void {
  expect(world.id, "虚界 id 不是 void").toBe("void");
  expect(typeof world.name, "虚界 name 不是字符串").toBe("string");
  expect(world.name, "虚界 name 为空").not.toBe("");
  expect(typeof world.seal, "虚界 seal 不是字符串").toBe("string");
  expect(typeof world.desc, "虚界 desc 不是字符串").toBe("string");
  expect(Number.isFinite(world.anchorTier), "anchorTier 非有限").toBe(true);
  expect(Number.isFinite(world.entryCost), "entryCost 非有限").toBe(true);
  expect(Number.isFinite(world.rewardDaoSource), "rewardDaoSource 非有限").toBe(true);
  expect(Number.isFinite(world.fights), "fights 非有限").toBe(true);
  expect(world.fights, "fights 非正").toBeGreaterThan(0);
  expect(Number.isFinite(world.healBetweenPct), "healBetweenPct 非有限").toBe(true);
  expect(Array.isArray(world.ruleText), "ruleText 不是数组").toBe(true);
  expect(world.ruleText.length, "ruleText 为空").toBeGreaterThan(0);
  for (const line of world.ruleText) expect(typeof line, "ruleText 含非字符串").toBe("string");
  expect(world.rules !== null && typeof world.rules === "object", "rules 不是对象").toBe(true);
  expect(Array.isArray(world.rules), "rules 是数组").toBe(false);
  expect(Array.isArray(world.foes), "foes 不是数组").toBe(true);
  expect(world.foes.length, "foes 为空").toBeGreaterThan(0);
  for (const [index, foe] of world.foes.entries()) expectFoeShape(foe, `foes[${index}]`);
  expectFoeShape(world.guardian, "guardian");
  expect(Array.isArray(world.routes), "routes 不是数组").toBe(true);
  expect(world.routes.length, "routes 层数不对").toBe(EXPEDITION_ROUTE_LAYERS);
  world.routes.forEach((row, rowIndex) => {
    expect(Array.isArray(row), `routes[${rowIndex}] 不是数组`).toBe(true);
    expect(row.length, `routes[${rowIndex}] 不足两个节点`).toBeGreaterThanOrEqual(2);
    row.forEach((node, nodeIndex) => {
      const where = `routes[${rowIndex}][${nodeIndex}]`;
      expect(node !== null && typeof node === "object", `${where} 不是对象`).toBe(true);
      expect(typeof node.id, `${where}.id 不是字符串`).toBe("string");
      expect(typeof node.name, `${where}.name 不是字符串`).toBe("string");
      expect(typeof node.desc, `${where}.desc 不是字符串`).toBe("string");
      expect(typeof node.riskText, `${where}.riskText 不是字符串`).toBe("string");
      expect(Number.isFinite(node.bonus), `${where}.bonus 非有限`).toBe(true);
      expectFoeShape(node.foe, `${where}.foe`);
      if (node.rules !== undefined) {
        expect(
          node.rules !== null && typeof node.rules === "object",
          `${where}.rules 不是对象`,
        ).toBe(true);
      }
    });
  });
}

/** 消费侧：预测敌源 → worldFoeSnap（F73 的崩溃点）→ 全部招式可读 */
function expectWorldConsumable(world: CelestialWorldDef): void {
  expectWorldShape(world);
  const shapes = expeditionForecastFoes(world);
  expect(shapes.length, "预测敌源层数不对").toBe(EXPEDITION_ROUTE_LAYERS + 2);
  for (const [index, shape] of shapes.entries()) {
    const snap = worldFoeSnap(shape, REF_STATS);
    expect(typeof snap.name, `worldFoeSnap[${index}].name 不是字符串`).toBe("string");
    expect(typeof snap.icon, `worldFoeSnap[${index}].icon 不是字符串`).toBe("string");
    expect(Array.isArray(snap.skills), `worldFoeSnap[${index}].skills 不是数组`).toBe(true);
    for (const skill of snap.skills) {
      expect(Number.isFinite(skill.mult), "worldFoeSnap 招式倍率非有限").toBe(true);
      expect(Number.isFinite(skill.rate), "worldFoeSnap 招式概率非有限").toBe(true);
    }
  }
}

// ---------------------------------------------------------------------------
// 3. worldRun 的坏形域（SF-6 / SF-7）
// ---------------------------------------------------------------------------

const REAL_WORLD_ID = CELESTIAL_WORLDS[0]!.id;

interface SealedCase {
  label: string;
  raw: unknown;
  /** 修形后 sealedMods 应缺席（无可读词条） */
  absent: boolean;
  /** 修形后 sealedMods 应存在但没有 own 键（__proto__ 边界，只守现状） */
  emptyOwn?: boolean;
  expected?: Record<string, number>;
}

const SEALED_CASES: SealedCase[] = [
  { label: "undefined", raw: undefined, absent: true },
  { label: "null", raw: null, absent: true },
  { label: "string", raw: "x", absent: true },
  { label: "number", raw: 42, absent: true },
  { label: "array", raw: [], absent: true },
  { label: "empty object", raw: {}, absent: true },
  { label: "bomb value", raw: { attackPct: BOMB() }, absent: true },
  { label: "bomb whole", raw: BOMB(), absent: true },
  { label: "NaN value", raw: { attackPct: Number.NaN }, absent: true },
  { label: "Infinity value", raw: { attackPct: Number.POSITIVE_INFINITY }, absent: true },
  { label: "numeric string", raw: { attackPct: "5" }, absent: true },
  { label: "valid finite", raw: { attackPct: 5 }, absent: false, expected: { attackPct: 5 } },
  {
    label: "valid + junk",
    raw: { attackPct: 5, dodgeRate: BOMB() },
    absent: false,
    expected: { attackPct: 5 },
  },
  {
    label: "two finite",
    raw: { attackPct: 1e308, dodgeRate: -0.5 },
    absent: false,
    expected: { attackPct: 1e308, dodgeRate: -0.5 },
  },
  {
    label: "constructor key",
    raw: JSON.parse('{"constructor":1}'),
    absent: false,
    expected: { constructor: 1 },
  },
  { label: "own __proto__", raw: JSON.parse('{"__proto__":5}'), absent: false, emptyOwn: true },
];

interface RunCase {
  label: string;
  run: unknown;
  /** 需要 store 里先有一份合法虚界（worldId === "void" 时） */
  voidWorld: "valid" | "bad" | "none";
}

function runOf(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    worldId: "void",
    pactId: null,
    gateId: null,
    layer: 1,
    bonus: 0,
    rows: [],
    carriedHpPct: 1,
    totalRounds: 0,
    winStacks: 0,
    starFavor: 1,
    sealedMods: { attackPct: 5 },
    ...over,
  };
}

function runDomain(): RunCase[] {
  const cases: RunCase[] = [];
  for (const value of [null, undefined, 0, "x", [], true, {}]) {
    cases.push({ label: `whole=${canon(value)}`, run: value, voidWorld: "valid" });
  }
  for (const worldId of ["void", REAL_WORLD_ID, "", "nope", 42, null]) {
    for (const sealed of SEALED_CASES) {
      cases.push({
        label: `worldId=${canon(worldId)} sealed=${sealed.label}`,
        run: runOf({ worldId, sealedMods: sealed.raw }),
        voidWorld: worldId === "void" ? "valid" : "none",
      });
    }
  }
  const numericBad: Array<[string, Record<string, unknown>]> = [
    ["layer=-1", { layer: -1 }],
    ["layer=3.7", { layer: 3.7 }],
    ["layer=99", { layer: 99 }],
    ["layer=NaN", { layer: Number.NaN }],
    ["carriedHpPct=-1", { carriedHpPct: -1 }],
    ["carriedHpPct=2", { carriedHpPct: 2 }],
    ["carriedHpPct=NaN", { carriedHpPct: Number.NaN }],
    ["bonus=NaN", { bonus: Number.NaN }],
    ["bonus=1e308", { bonus: 1e308 }],
    ["totalRounds=NaN", { totalRounds: Number.NaN }],
    ["winStacks=-3", { winStacks: -3 }],
    ["starFavor=0", { starFavor: 0 }],
    ["starFavor=1e6", { starFavor: 1e6 }],
    ["starFavor=NaN", { starFavor: Number.NaN }],
    ["pactId=42", { pactId: 42 }],
    ["gateId=BOMB", { gateId: BOMB() }],
    ["rows=string", { rows: "x" }],
  ];
  for (const [label, over] of numericBad) {
    cases.push({ label, run: runOf(over), voidWorld: "valid" });
  }
  cases.push({
    label: "void world missing",
    run: runOf(),
    voidWorld: "bad",
  });
  cases.push({
    label: "void world invalid shape",
    run: runOf(),
    voidWorld: "none",
  });
  return cases;
}

const RUN_DOMAIN: RunCase[] = runDomain();

function expectRunShape(run: WorldRunState, voidWorld: CelestialWorldDef | null): void {
  const worldOk = run.worldId === "void" ? voidWorld !== null : !!celestialWorldDef(run.worldId);
  expect(worldOk, `run.worldId=${canon(run.worldId)} 解析不到世界`).toBe(true);
  expect(Number.isInteger(run.layer), "run.layer 不是整数").toBe(true);
  expect(run.layer, "run.layer 越界").toBeGreaterThanOrEqual(0);
  expect(run.layer, "run.layer 越界").toBeLessThanOrEqual(EXPEDITION_GUARDIAN_LAYER);
  expect(Number.isInteger(run.bonus), "run.bonus 不是整数").toBe(true);
  expect(Number.isFinite(run.carriedHpPct), "run.carriedHpPct 非有限").toBe(true);
  expect(run.carriedHpPct, "run.carriedHpPct 越界").toBeGreaterThanOrEqual(0.05);
  expect(run.carriedHpPct, "run.carriedHpPct 越界").toBeLessThanOrEqual(1);
  expect(Number.isInteger(run.totalRounds), "run.totalRounds 不是整数").toBe(true);
  expect(run.totalRounds, "run.totalRounds 为负").toBeGreaterThanOrEqual(0);
  expect(Number.isInteger(run.winStacks), "run.winStacks 不是整数").toBe(true);
  expect(run.winStacks, "run.winStacks 为负").toBeGreaterThanOrEqual(0);
  expect(Number.isFinite(run.starFavor), "run.starFavor 非有限").toBe(true);
  expect(run.starFavor, "run.starFavor 越界").toBeGreaterThanOrEqual(1);
  expect(run.starFavor, "run.starFavor 越界").toBeLessThanOrEqual(STAR_FAVOR_REWARD_MULT);
  expect(run.pactId === null || typeof run.pactId === "string", "run.pactId 类型不对").toBe(true);
  expect(
    run.gateId === undefined || run.gateId === null || typeof run.gateId === "string",
    "run.gateId 类型不对",
  ).toBe(true);
  expect(Array.isArray(run.rows), "run.rows 不是数组").toBe(true);
  if (run.sealedMods !== undefined) {
    expect(
      run.sealedMods !== null && typeof run.sealedMods === "object",
      "run.sealedMods 不是对象",
    ).toBe(true);
    expect(Array.isArray(run.sealedMods), "run.sealedMods 是数组").toBe(false);
    for (const [key, value] of Object.entries(run.sealedMods)) {
      expect(typeof value, `run.sealedMods.${key} 不是数字`).toBe("number");
      expect(Number.isFinite(value), `run.sealedMods.${key} 非有限`).toBe(true);
    }
  }
}

// ---------------------------------------------------------------------------
// 4. heritageUses 的坏形域（SF-8 / SF-9）
// ---------------------------------------------------------------------------

const HERITAGE_IDS = HERITAGE_DEFS.map((h) => h.id);

interface ValueCase {
  raw: unknown;
  /** 修形前语义上的次数：null = 丢弃，正整数 = 取整后再按各传承上限钳 */
  count: number | null;
}

const HERITAGE_VALUE_CASES: ValueCase[] = [
  { raw: 1, count: 1 },
  { raw: 2, count: 2 },
  { raw: 3, count: 3 },
  { raw: 4, count: 3 },
  { raw: 9, count: 9 },
  { raw: 1e9, count: 1e9 },
  { raw: 1e308, count: 1e308 },
  { raw: Number.MAX_SAFE_INTEGER, count: Number.MAX_SAFE_INTEGER },
  { raw: 1.9, count: 1 },
  { raw: 2.9, count: 2 },
  { raw: 0, count: null },
  { raw: -0, count: null },
  { raw: -1, count: null },
  { raw: -1.9, count: null },
  { raw: -1e308, count: null },
  { raw: Number.MIN_VALUE, count: null },
  { raw: Number.NaN, count: null },
  { raw: Number.POSITIVE_INFINITY, count: null },
  { raw: Number.NEGATIVE_INFINITY, count: null },
  { raw: "1", count: 1 },
  { raw: "2", count: 2 },
  { raw: "3", count: 3 },
  { raw: "7", count: 7 },
  { raw: " 2 ", count: 2 },
  { raw: "01", count: 1 },
  { raw: "1e2", count: 100 },
  { raw: "0x10", count: 16 },
  { raw: "1.9", count: 1 },
  { raw: "0.5", count: null },
  { raw: "0", count: null },
  { raw: "", count: null },
  { raw: "   ", count: null },
  { raw: "abc", count: null },
  { raw: "Infinity", count: null },
  { raw: "1e999", count: null },
  { raw: true, count: null },
  { raw: false, count: null },
  { raw: null, count: null },
  { raw: undefined, count: null },
  { raw: [], count: null },
  { raw: [1], count: null },
  { raw: {}, count: null },
  { raw: { valueOf: null }, count: null },
  { raw: BOMB(), count: null },
];

interface HeritageCase {
  label: string;
  raw: unknown;
  expected: Record<string, number>;
}

function heritageCap(id: string): number {
  return craftGuaranteeCrafts([id as HeritageId]) || 1;
}

function heritageDomain(): HeritageCase[] {
  const cases: HeritageCase[] = [];
  for (const id of HERITAGE_IDS) {
    const cap = heritageCap(id);
    for (const value of HERITAGE_VALUE_CASES) {
      cases.push({
        label: `${id}=${canon(value.raw).slice(0, 24)}`,
        raw: { [id]: value.raw },
        expected: value.count === null ? {} : { [id]: Math.min(value.count, cap) },
      });
    }
  }
  for (const id of ["", "unknown", "__proto__", "constructor", "danxin2", "DANXIN", "forEach"]) {
    cases.push({
      label: `unknown id ${JSON.stringify(id)}`,
      raw: { [id]: 2 },
      expected: {},
    });
  }
  for (const raw of [undefined, null, 42, "x", true, [], ["danxin"], BOMB(), {}]) {
    cases.push({ label: `whole=${canon(raw).slice(0, 24)}`, raw, expected: {} });
  }
  cases.push({
    label: "own __proto__ + danxin",
    raw: JSON.parse('{"__proto__":3,"danxin":2}'),
    expected: { danxin: 2 },
  });
  cases.push({
    label: "mixed known/unknown",
    raw: { danxin: 2, shouzhuo: "1", unknown: 5, constructor: 4 },
    expected: { danxin: 2, shouzhuo: 1 },
  });
  cases.push({
    label: "all known ids",
    raw: Object.fromEntries(HERITAGE_IDS.map((id) => [id, 1])),
    expected: Object.fromEntries(HERITAGE_IDS.map((id) => [id, 1])),
  });
  return cases;
}

const HERITAGE_DOMAIN: HeritageCase[] = heritageDomain();

function expectHeritageUsesShape(uses: Record<string, number>): void {
  for (const [id, value] of Object.entries(uses)) {
    expect(heritageDef(id), `heritageUses 含未知传承 id ${id}`).toBeDefined();
    expect(typeof value, `heritageUses.${id} 不是数字`).toBe("number");
    expect(Number.isFinite(value), `heritageUses.${id} 非有限`).toBe(true);
    expect(Number.isInteger(value), `heritageUses.${id} 不是整数`).toBe(true);
    expect(value, `heritageUses.${id} 非正`).toBeGreaterThan(0);
    expect(value, `heritageUses.${id} 超过该传承上限`).toBeLessThanOrEqual(heritageCap(id));
  }
}

// ---------------------------------------------------------------------------
// 5. 父版本判据的逐字转录（3abb9565；SF-10 用）
// ---------------------------------------------------------------------------

/** 父版本 `stores/player.ts:749-760` 的 `sanitizeHeritageUses`（裸 `Number(n)`） */
function oldSanitizeHeritageUses(raw: unknown): Record<string, number> {
  const src = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const out: Record<string, number> = {};
  for (const [id, n] of Object.entries(src)) {
    if (!heritageDef(id)) continue;
    const v = Number(n);
    const max = craftGuaranteeCrafts([id as HeritageId]) || 1;
    if (Number.isFinite(v) && v > 0) out[id] = Math.min(Math.floor(v), max);
  }
  return out;
}

/** 父版本 `stores/loadouts.ts:16-33` 的 sanitize（只查外层） */
function oldLoadoutSanitize(raw: unknown): Loadout[] {
  return asArray<Loadout>(raw).filter(
    (l) =>
      l !== null &&
      typeof l === "object" &&
      typeof l.id === "string" &&
      l.equipment !== null &&
      typeof l.equipment === "object" &&
      !Array.isArray(l.equipment) &&
      Array.isArray(l.subGongfa) &&
      Array.isArray(l.artifactIds),
  );
}

/** 父版本 `core/loadoutService.ts:96-98` 的三行（对象当属性键 → ToPrimitive 抛） */
function oldApplyLoadoutSubs(loadout: Loadout): void {
  const cultivation = useCultivationStore();
  const wantedSubs = [...new Set(loadout.subGongfa)];
  const validSubs = wantedSubs.filter((g) => gongfaDef(g)?.type !== "main");
  validSubs.filter((g) => cultivation.learned[g]);
}

/** 父版本 `stores/endgame.ts:91-127` 的 `sanitizeVoidWorld`（浅层：只验敌名/界主技能数组） */
function oldShallowVoidWorld(raw: unknown): CelestialWorldDef | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const w = raw as CelestialWorldDef;
  if (w.id !== "void" || typeof w.name !== "string" || !w.name) return null;
  if (typeof w.seal !== "string" || typeof w.desc !== "string") return null;
  if (
    !Number.isFinite(w.anchorTier) ||
    !Number.isFinite(w.entryCost) ||
    !Number.isFinite(w.rewardDaoSource) ||
    !Number.isFinite(w.fights) ||
    w.fights <= 0 ||
    !Number.isFinite(w.healBetweenPct)
  )
    return null;
  if (!Array.isArray(w.ruleText) || w.ruleText.length === 0) return null;
  if (w.ruleText.some((line) => typeof line !== "string")) return null;
  if (!w.rules || typeof w.rules !== "object" || Array.isArray(w.rules)) return null;
  if (!Array.isArray(w.foes) || w.foes.length === 0) return null;
  if (w.foes.some((f) => !f || typeof f !== "object" || typeof f.name !== "string")) return null;
  if (
    !w.guardian ||
    typeof w.guardian !== "object" ||
    typeof w.guardian.name !== "string" ||
    !Array.isArray(w.guardian.skills)
  )
    return null;
  if (!Array.isArray(w.routes) || w.routes.length !== EXPEDITION_ROUTE_LAYERS) return null;
  for (const row of w.routes) {
    if (!Array.isArray(row) || row.length < 2) return null;
    for (const node of row) {
      if (!node || typeof node !== "object" || !node.foe || typeof node.foe.name !== "string")
        return null;
    }
  }
  return w;
}

/** 父版本 `stores/endgame.ts:237-268` 的 worldRun 修形（`{...run}` 原样透传 sealedMods） */
function oldWorldRunSanitize(
  raw: unknown,
  voidWorld: CelestialWorldDef | null,
): WorldRunState | null {
  const run = asObjectOrNull<WorldRunState>(raw);
  if (!run) return null;
  const worldOk = run.worldId === "void" ? voidWorld !== null : !!celestialWorldDef(run.worldId);
  if (!worldOk) return null;
  return {
    ...run,
    pactId: typeof run.pactId === "string" ? run.pactId : null,
    gateId: typeof run.gateId === "string" ? run.gateId : null,
    layer: Math.min(
      EXPEDITION_GUARDIAN_LAYER,
      Math.max(0, Math.floor(asFiniteNumber(run.layer, 0, 0))),
    ),
    bonus: Math.floor(asFiniteNumber(run.bonus, 0, 0)),
    rows: asArray<WorldRunState["rows"][number]>(
      run.rows,
      [],
      (r) => !!r && typeof (r as { foeName?: unknown }).foeName === "string",
    ),
    carriedHpPct: Math.min(1, asFiniteNumber(run.carriedHpPct, 1, 0.05)),
    totalRounds: Math.floor(asFiniteNumber(run.totalRounds, 0, 0)),
    winStacks: Math.floor(asFiniteNumber(run.winStacks, 0, 0)),
    starFavor: Math.min(STAR_FAVOR_REWARD_MULT, asFiniteNumber(run.starFavor, 1, 1)),
  };
}

// ---------------------------------------------------------------------------
// SF-1：构筑快照修形后的元素 / 槽位 / 辅修表类型域
// ---------------------------------------------------------------------------

describe("SF-1 · loadouts.sanitize 的结构闭合（F72）", () => {
  beforeEach(resetPinia);

  it("任意坏形 list 修形后，元素 / 槽位 / 辅修表的类型合法", () => {
    // 防空集假绿：槽位表与交叉域的基数下限
    expect(EQUIP_SLOTS.length, "EquipSlot 太少，夹具已失效").toBeGreaterThanOrEqual(7);
    expect(LOADOUT_DOMAIN.length, "构筑坏形域退化了").toBeGreaterThanOrEqual(2500);
    expect(LOADOUT_KEYS_COMPLETE).toBe(true);
    let checked = 0;
    for (const item of LOADOUT_DOMAIN) {
      let list: Loadout[] = [];
      expect(() => {
        list = sanitizeLoadoutRaw(item.raw);
      }, item.label).not.toThrow();
      expectLoadoutShape(list);
      checked += 1;
    }
    expect(checked, "实际扫描的构筑坏形数").toBeGreaterThanOrEqual(2500);
  });
});

// ---------------------------------------------------------------------------
// SF-2：构筑修形幂等
// ---------------------------------------------------------------------------

describe("SF-2 · loadouts.sanitize 幂等（坏形域上的不动点）", () => {
  beforeEach(resetPinia);

  it("同一坏形连修两次，list 严格内存相等", () => {
    let checked = 0;
    for (const item of LOADOUT_DOMAIN) {
      const first = sanitizeLoadoutRaw(item.raw);
      const second = sanitizeLoadoutRaw(first);
      expect(canon(second), `${item.label} 二次修形漂移`).toBe(canon(first));
      checked += 1;
    }
    expect(checked, "幂等扫描的构筑坏形数").toBeGreaterThanOrEqual(2500);
  });
});

// ---------------------------------------------------------------------------
// SF-3：applyLoadout 对修形后的 list 全函数
// ---------------------------------------------------------------------------

describe("SF-3 · applyLoadout 对任意修形后 list 不抛（F72 消费侧）", () => {
  beforeEach(resetPinia);

  it("逐个元素与未知 id 调用都不抛，返回值与存在性一致", () => {
    let shapes = 0;
    let calls = 0;
    let survived = 0;
    for (const item of LOADOUT_DOMAIN) {
      const list = sanitizeLoadoutRaw(item.raw);
      shapes += 1;
      for (const loadout of list) {
        let applied = false;
        expect(
          () => {
            applied = applyLoadout(loadout.id);
          },
          `${item.label} → applyLoadout(${JSON.stringify(loadout.id)})`,
        ).not.toThrow();
        expect(applied, "已修形的构筑 id 应当能被找到").toBe(true);
        calls += 1;
        survived += 1;
      }
      let missing = true;
      expect(() => {
        missing = applyLoadout("__形状形式化_不存在的构筑__");
      }, `${item.label} → 未知 id`).not.toThrow();
      expect(missing, "未知 id 应返回 false").toBe(false);
      calls += 1;
    }
    // 防空集假绿：至少 1,400 条元素真的被修形留了下来并走了 applyLoadout
    expect(shapes, "实际扫描的构筑坏形数").toBeGreaterThanOrEqual(2500);
    expect(survived, "修形后留下来的构筑元素").toBeGreaterThanOrEqual(1400);
    expect(calls, "applyLoadout 调用次数").toBeGreaterThanOrEqual(1400);
  });
});

// ---------------------------------------------------------------------------
// SF-4：虚界要么 null、要么全形可被消费
// ---------------------------------------------------------------------------

describe("SF-4 · voidWorld 修形后的二分与消费可读性（F73）", () => {
  beforeEach(resetPinia);

  it("要么 null，要么 foes/guardian/routes 全形且 worldFoeSnap/previewFight 不抛", () => {
    expect(CELESTIAL_WORLDS.length, "真实世界表退化了").toBeGreaterThanOrEqual(5);
    expect(WORLD_DOMAIN.length, "虚界坏形域退化了").toBeGreaterThanOrEqual(500);
    expect(RULE_SCALARS_COMPLETE).toBe(true);
    expect(RULE_PER_ROUND_KEYS_COMPLETE).toBe(true);
    expect(FOE_KEYS_COMPLETE).toBe(true);
    expect(ROUTE_NODE_KEYS_COMPLETE).toBe(true);

    const player = usePlayerStore();
    player.initCharacter("形状形式化", emptyLinggen());
    const endgame = useEndgameStore();
    endgame.daoPath = "fate";

    let scanned = 0;
    let nulled = 0;
    let kept = 0;
    let consumptions = 0;
    for (const item of WORLD_DOMAIN) {
      setVoidWorld(endgame, cloneCase(item.raw));
      endgame.worldRun = null;
      expect(() => {
        endgame.sanitize();
      }, item.label).not.toThrow();
      const world = endgame.voidWorld;
      scanned += 1;
      if (!world) {
        nulled += 1;
        continue;
      }
      kept += 1;
      expectWorldConsumable(world);
      // F73 的第二条崩溃路径：previewFight 直接 shape.skills.map
      for (const shape of expeditionForecastFoes(world)) {
        let preview: FightPreview | null = null;
        expect(() => {
          preview = previewFight(shape, undefined, new RandomService(mulberry32(RNG_SEED)), {
            worldId: "void",
            pactId: null,
            gateId: null,
          });
        }, `${item.label} → previewFight`).not.toThrow();
        expect(preview, "previewFight 对留下的虚界应返回读数").not.toBeNull();
        consumptions += 1;
      }
    }
    expect(scanned, "实际扫描的虚界坏形数").toBe(WORLD_DOMAIN.length);
    expect(nulled + kept, "二分计数应等于扫描总数").toBe(scanned);
    expect(kept, "真实世界 + 合法变体应至少留下这么多").toBeGreaterThanOrEqual(
      CELESTIAL_WORLDS.length,
    );
    expect(consumptions, "worldFoeSnap + previewFight 的消费次数").toBeGreaterThanOrEqual(30);
  });
});

// ---------------------------------------------------------------------------
// SF-5：虚界修形幂等 + 真实世界兼容
// ---------------------------------------------------------------------------

describe("SF-5 · voidWorld 幂等与真实世界兼容（F73 反向守卫）", () => {
  beforeEach(resetPinia);

  it("同一坏形连修两次逐字相等；5 个真实世界换 id 后原样保留", () => {
    const endgame = useEndgameStore();
    let checked = 0;
    let kept = 0;
    for (const item of WORLD_DOMAIN) {
      setVoidWorld(endgame, cloneCase(item.raw));
      endgame.worldRun = null;
      endgame.sanitize();
      const first = canon(endgame.voidWorld);
      if (endgame.voidWorld) kept += 1;
      endgame.sanitize();
      expect(canon(endgame.voidWorld), `${item.label} 二次修形漂移`).toBe(first);
      checked += 1;
    }
    expect(checked, "幂等扫描的虚界坏形数").toBe(WORLD_DOMAIN.length);
    expect(kept, "接受分支不能为空").toBeGreaterThanOrEqual(CELESTIAL_WORLDS.length);

    // 真实世界兼容：生成器产出的世界换 id 成 void 后必须原样留下，不得误杀
    let accepted = 0;
    for (const world of CELESTIAL_WORLDS) {
      setVoidWorld(endgame, { ...clone(world), id: "void" });
      endgame.worldRun = null;
      endgame.sanitize();
      const got = endgame.voidWorld;
      expect(got, `真实世界 ${world.id} 被误杀`).not.toBeNull();
      expect(got!.name, `${world.id}.name 被改写`).toBe(world.name);
      expect(got!.seal, `${world.id}.seal 被改写`).toBe(world.seal);
      expect(got!.desc, `${world.id}.desc 被改写`).toBe(world.desc);
      expect(got!.anchorTier, `${world.id}.anchorTier 被改写`).toBe(world.anchorTier);
      expect(got!.entryCost, `${world.id}.entryCost 被改写`).toBe(world.entryCost);
      expect(got!.rewardDaoSource, `${world.id}.rewardDaoSource 被改写`).toBe(
        world.rewardDaoSource,
      );
      expect(got!.fights, `${world.id}.fights 被改写`).toBe(world.fights);
      expect(got!.healBetweenPct, `${world.id}.healBetweenPct 被改写`).toBe(world.healBetweenPct);
      expect(got!.ruleText, `${world.id}.ruleText 被改写`).toEqual(world.ruleText);
      expect(got!.foes.length, `${world.id}.foes 数量被改写`).toBe(world.foes.length);
      expect(got!.guardian.name, `${world.id}.guardian.name 被改写`).toBe(world.guardian.name);
      expect(got!.routes.length, `${world.id}.routes 层数被改写`).toBe(world.routes.length);
      for (const [rowIndex, row] of world.routes.entries()) {
        for (const [nodeIndex, node] of row.entries()) {
          const fixed = got!.routes[rowIndex]![nodeIndex]!;
          expect(fixed.foe.name, `${world.id} 路线节点的敌名被改写`).toBe(node.foe.name);
          expect(fixed.bonus, `${world.id} 路线节点的 bonus 被改写`).toBe(node.bonus);
          expect(fixed.id, `${world.id} 路线节点 id 被改写`).toBe(node.id);
        }
      }
      expect(got!.starTied, `${world.id}.starTied 被改写`).toBe(
        world.starTied === true ? true : undefined,
      );
      expectWorldConsumable(got!);
      accepted += 1;
    }
    expect(accepted, "兼容扫描的真实世界数").toBe(CELESTIAL_WORLDS.length);
  });
});

// ---------------------------------------------------------------------------
// SF-6：worldRun 闭合与 sealedMods 的键值域
// ---------------------------------------------------------------------------

describe("SF-6 · worldRun 数值域与 sealedMods 只含有限数字（F74）", () => {
  beforeEach(resetPinia);

  it("任意坏形 worldRun 修形后落在定义域；sealedMods 无可读词条则丢字段", () => {
    expect(SEALED_CASES.length, "sealedMods 坏形域退化了").toBeGreaterThanOrEqual(16);
    expect(RUN_DOMAIN.length, "worldRun 坏形域退化了").toBeGreaterThanOrEqual(100);
    let scanned = 0;
    let kept = 0;
    for (const item of RUN_DOMAIN) {
      const endgame = useEndgameStore();
      setVoidWorld(
        endgame,
        item.voidWorld === "valid"
          ? clone(validVoidWorld())
          : item.voidWorld === "bad"
            ? { id: "void" }
            : null,
      );
      setWorldRun(endgame, cloneCase(item.run));
      expect(() => {
        endgame.sanitize();
      }, item.label).not.toThrow();
      const run = endgame.worldRun;
      scanned += 1;
      if (!run) continue;
      kept += 1;
      expectRunShape(run, endgame.voidWorld);
    }
    expect(scanned, "实际扫描的 worldRun 坏形数").toBe(RUN_DOMAIN.length);
    expect(kept, "接受分支不能为空").toBeGreaterThanOrEqual(30);

    // sealedMods 的精确期望：有限数字保留、其余丢弃；__proto__ 只守现状
    const values: Record<string, string> = {};
    for (const sealed of SEALED_CASES) {
      const endgame = useEndgameStore();
      setVoidWorld(endgame, clone(validVoidWorld()));
      setWorldRun(endgame, runOf({ sealedMods: cloneCase(sealed.raw) }));
      endgame.sanitize();
      const run = endgame.worldRun;
      expect(run, `${sealed.label}：合法虚界下 run 不该被作废`).not.toBeNull();
      const modes = run!.sealedMods;
      if (sealed.absent) {
        expect(modes, `${sealed.label}：无可读词条应整块丢字段`).toBeUndefined();
      } else if (sealed.emptyOwn) {
        /*
         * B65（只守现状）：own `__proto__` 是有限数字，`sanitizeStatMods` 的 any 标志
         * 置真，但 `out["__proto__"] = 5` 走的是原型 setter、写不进 own 键 ——
         * 结果字段存在却为空对象。消费侧 `stackedMods` 空转，不抛也不改数值。
         */
        expect(modes !== undefined, `${sealed.label}：字段应仍在`).toBe(true);
        expect(Object.keys(modes ?? {}), `${sealed.label}：不应有 own 键`).toEqual([]);
      } else {
        expect(canon(modes), `${sealed.label}：修形结果不符`).toBe(canon(sealed.expected));
        expect(Object.keys(modes ?? {}).length, `${sealed.label}：空字段应被丢掉`).toBeGreaterThan(
          0,
        );
      }
      values[sealed.label] = canon(modes);
    }
    expect(Object.keys(values).length, "sealedMods 精确期望格数").toBe(SEALED_CASES.length);
  });
});

// ---------------------------------------------------------------------------
// SF-7：runSnap / chooseRouteNode 全函数
// ---------------------------------------------------------------------------

describe("SF-7 · 修形后的 run 在 fate 道途下 previewFight 与 chooseRouteNode 不抛", () => {
  it("sealedMods × 世界 × 数值坏值，消费侧全部全函数", () => {
    let cases = 0;
    let kept = 0;
    let previews = 0;
    let choices = 0;
    const totalityDomain: RunCase[] = [];
    for (const sealed of SEALED_CASES) {
      for (const worldId of ["void", REAL_WORLD_ID]) {
        totalityDomain.push({
          label: `totality worldId=${worldId} sealed=${sealed.label}`,
          run: runOf({ worldId, sealedMods: cloneCase(sealed.raw) }),
          voidWorld: worldId === "void" ? "valid" : "none",
        });
      }
    }
    for (const item of RUN_DOMAIN) if (item.voidWorld !== "bad") totalityDomain.push(item);

    for (const item of totalityDomain) {
      freshPlayer();
      const endgame = useEndgameStore();
      endgame.daoPath = "fate";
      setVoidWorld(endgame, item.voidWorld === "valid" ? clone(validVoidWorld()) : null);
      setWorldRun(endgame, cloneCase(item.run));
      expect(() => {
        endgame.sanitize();
      }, `${item.label}：修形`).not.toThrow();
      const run = endgame.worldRun;
      cases += 1;
      if (!run) continue;
      kept += 1;
      const world =
        run.worldId === "void" ? endgame.voidWorld : (celestialWorldDef(run.worldId) ?? null);
      expect(world, `${item.label}：留下的 run 解析不到世界`).not.toBeNull();
      for (const shape of expeditionForecastFoes(world!)) {
        let preview: FightPreview | null = null;
        expect(() => {
          preview = previewFight(shape, undefined, new RandomService(mulberry32(RNG_SEED)), {
            worldId: run.worldId,
            pactId: run.pactId,
            gateId: run.gateId ?? null,
          });
        }, `${item.label}：previewFight（runSnap → stackedMods）`).not.toThrow();
        expect(preview, `${item.label}：previewFight 应返回读数`).not.toBeNull();
        previews += 1;
      }
      let outcome: StepOutcome | null = null;
      expect(() => {
        outcome = chooseRouteNode(0);
      }, `${item.label}：chooseRouteNode`).not.toThrow();
      expect(
        outcome === null || typeof outcome === "object",
        `${item.label}：chooseRouteNode 返回值形状不对`,
      ).toBe(true);
      choices += 1;
    }
    expect(cases, "消费侧全函数扫描的格数").toBeGreaterThanOrEqual(40);
    expect(kept, "修形后仍有 run 的格数").toBeGreaterThanOrEqual(30);
    expect(previews, "previewFight 消费次数").toBeGreaterThanOrEqual(150);
    expect(choices, "chooseRouteNode 调用次数").toBeGreaterThanOrEqual(30);
  });
});

// ---------------------------------------------------------------------------
// SF-8：heritageUses 闭合
// ---------------------------------------------------------------------------

describe("SF-8 · heritageUses 只含已知传承 id 与有限非负整数（F71）", () => {
  beforeEach(resetPinia);

  it("字符串数字兼容、对象/数组/布尔丢弃、超限钳回", () => {
    expect(HERITAGE_IDS.length, "传承表退化了").toBeGreaterThanOrEqual(8);
    expect(HERITAGE_DOMAIN.length, "heritageUses 坏形域退化了").toBeGreaterThanOrEqual(300);
    const player = usePlayerStore();
    player.initCharacter("形状形式化", emptyLinggen());
    let checked = 0;
    for (const item of HERITAGE_DOMAIN) {
      player.reincarnation = {
        ...player.reincarnation,
        heritageUses: cloneCase(item.raw) as Record<string, number>,
      };
      expect(() => {
        player.sanitize();
      }, item.label).not.toThrow();
      const uses = player.reincarnation.heritageUses;
      expectHeritageUsesShape(uses);
      expect(canon(uses), `${item.label}：修形结果不符`).toBe(canon(item.expected));
      checked += 1;
    }
    expect(checked, "实际扫描的 heritageUses 坏形数").toBeGreaterThanOrEqual(300);

    // 口径显式化：字符串数字兼容 / 对象丢弃 / 各传承上限
    const probe = (raw: unknown): Record<string, number> => {
      player.reincarnation = {
        ...player.reincarnation,
        heritageUses: raw as Record<string, number>,
      };
      player.sanitize();
      return player.reincarnation.heritageUses;
    };
    expect(probe({ danxin: "2" }), "字符串数字应兼容").toEqual({ danxin: 2 });
    expect(probe({ shouzhuo: 7 }), "非丹心传承每世上限 1").toEqual({ shouzhuo: 1 });
    expect(probe({ danxin: 4 }), "丹心上限 3").toEqual({ danxin: 3 });
    expect(probe({ danxin: BOMB() }), "对象值应丢弃而不是抛错").toEqual({});
    expect(probe({ danxin: [3] }), "数组值应丢弃").toEqual({});
  });
});

// ---------------------------------------------------------------------------
// SF-9：heritageUses 幂等
// ---------------------------------------------------------------------------

describe("SF-9 · heritageUses 修形幂等（坏形域上的不动点）", () => {
  beforeEach(resetPinia);

  it("同一坏形连修两次，heritageUses 逐字相等", () => {
    const player = usePlayerStore();
    player.initCharacter("形状形式化", emptyLinggen());
    let checked = 0;
    for (const item of HERITAGE_DOMAIN) {
      player.reincarnation = {
        ...player.reincarnation,
        heritageUses: cloneCase(item.raw) as Record<string, number>,
      };
      player.sanitize();
      const first = canon(player.reincarnation.heritageUses);
      player.sanitize();
      const second = canon(player.reincarnation.heritageUses);
      expect(second, `${item.label} 二次修形漂移`).toBe(first);
      expect(second, `${item.label} 二次修形结果不符`).toBe(canon(item.expected));
      expectHeritageUsesShape(player.reincarnation.heritageUses);
      checked += 1;
    }
    expect(checked, "幂等扫描的 heritageUses 坏形数").toBeGreaterThanOrEqual(300);
  });
});

// ---------------------------------------------------------------------------
// SF-10：F71–F74 父版本差分
// ---------------------------------------------------------------------------

describe("SF-10 · F71–F74 最小反例：父版本判据失败、现实现通过", () => {
  beforeEach(resetPinia);

  it("F71：裸 Number 在对象值上抛错；现实现丢键且不抛", () => {
    const minimal = { danxin: BOMB() };
    expect(
      () => oldSanitizeHeritageUses(minimal),
      "父版本判据应抛 ToPrimitive —— 否则这条反例不再判别",
    ).toThrow(/Cannot convert object to primitive value/);

    const player = usePlayerStore();
    player.initCharacter("形状形式化", emptyLinggen());
    player.reincarnation = {
      ...player.reincarnation,
      heritageUses: clone(minimal) as Record<string, number>,
    };
    // F71 的后果：player 是链上第一站，抛错会让整站跳过，下游字段保持坏形
    player.nemeses = "x" as never;
    expect(() => player.sanitize(), "现实现修形不应抛").not.toThrow();
    expect(player.reincarnation.heritageUses, "对象值应丢键").toEqual({});
    expect(player.nemeses, "第一站没抛，下游字段才修得到").toEqual([]);
    expectHeritageUsesShape(player.reincarnation.heritageUses);
  });

  it("F72：只查外层的旧 sanitize 留下对象元素，旧 applyLoadout 抛错；现实现收形", () => {
    const minimal = [
      loadoutOf({
        name: 12345,
        seal: {},
        mainGongfa: {},
        subGongfa: [BOMB(), REAL_SUB],
        artifactIds: [BOMB()],
        equipment: { weapon: BOMB(), bogusSlot: "x" },
      }),
    ];
    const oldList = oldLoadoutSanitize(minimal);
    expect(oldList.length, "父版本只查外层会把整条留下").toBe(1);
    // 违反 SF-1 的后置条件：name 与 subGongfa 元素不是字符串
    expect(typeof oldList[0]!.name, "父版本不修 name").not.toBe("string");
    expect(
      oldList[0]!.subGongfa.some((value) => typeof value !== "string"),
      "父版本把对象留在 subGongfa",
    ).toBe(true);
    expect(
      () => oldApplyLoadoutSubs(oldList[0]!),
      "父版本 applyLoadout 用对象当属性键读 learned，抛 TypeError",
    ).toThrow(/Cannot convert object to primitive value/);

    const list = sanitizeLoadoutRaw(minimal);
    expectLoadoutShape(list);
    expect(list, "修形后仍应留下这一条（外层形状合法）").toHaveLength(1);
    const fixed = list[0]!;
    expect(fixed.name, "数字 name 应回默认名").toBe("无名构筑");
    expect(fixed.seal, "对象 seal 应回默认印").toBe("道");
    expect(fixed.mainGongfa, "对象 mainGongfa 应置 null").toBeNull();
    expect(fixed.subGongfa, "对象元素应丢弃、真功法保留").toEqual([REAL_SUB]);
    expect(fixed.artifactIds, "对象法宝 id 应丢弃").toEqual([]);
    expect(Object.keys(fixed.equipment), "未知槽位应丢弃").toEqual([]);
    let applied = false;
    expect(() => {
      applied = applyLoadout(fixed.id);
    }, "现实现 applyLoadout 不应抛").not.toThrow();
    expect(applied).toBe(true);
  });

  it("F73：浅层虚界验证留下半截世界，worldFoeSnap 抛 map；现实现整块作废", () => {
    const minimal = {
      id: "void",
      name: "虚界",
      seal: "虚",
      desc: "虚界",
      anchorTier: 1,
      entryCost: 10,
      rewardDaoSource: 2,
      fights: 3,
      healBetweenPct: 0.1,
      ruleText: ["规则"],
      rules: {},
      foes: [{ name: "虚影" }],
      guardian: { name: "守界者", skills: [] },
      routes: [
        [{ foe: { name: "虚影" } }, { foe: { name: "虚影" } }],
        [{ foe: { name: "虚影" } }, { foe: { name: "虚影" } }],
        [{ foe: { name: "虚影" } }, { foe: { name: "虚影" } }],
      ],
    };
    const oldWorld = oldShallowVoidWorld(clone(minimal));
    expect(oldWorld, "父版本浅层验证会留下最小虚界").not.toBeNull();
    expect(
      () => worldFoeSnap(expeditionForecastFoes(oldWorld!)[0]!, REF_STATS),
      "父版本 worldFoeSnap 在 shape.skills.map 处抛错",
    ).toThrow(/map/);

    const endgame = useEndgameStore();
    setVoidWorld(endgame, clone(minimal));
    setWorldRun(endgame, runOf({ worldId: "void" }));
    expect(() => endgame.sanitize(), "现实现修形不应抛").not.toThrow();
    expect(endgame.voidWorld, "形状不全的虚界整块作废").toBeNull();
    expect(endgame.worldRun, "虚界没了，在途的虚界远征也一并作废").toBeNull();
  });

  it("F74：{...run} 透传 sealedMods，runSnap 用对象做乘法抛错；现实现丢字段", () => {
    const minimal = runOf({ sealedMods: { attackPct: BOMB() } });
    const voidWorld = clone(validVoidWorld());
    const oldRun = oldWorldRunSanitize(clone(minimal), voidWorld);
    expect(oldRun, "父版本会把 run 留下").not.toBeNull();
    expect(canon(oldRun!.sealedMods), "父版本原样透传坏词条").toBe(canon({ attackPct: BOMB() }));
    expect(
      () => stackedMods({}, oldRun!.sealedMods as StatMods, 1),
      "父版本 runSnap 的 stackedMods 在对象乘法处抛错",
    ).toThrow(/Cannot convert object to primitive value/);

    freshPlayer();
    const endgame = useEndgameStore();
    endgame.daoPath = "fate";
    setVoidWorld(endgame, voidWorld);
    setWorldRun(endgame, clone(minimal));
    expect(() => endgame.sanitize(), "现实现修形不应抛").not.toThrow();
    const run = endgame.worldRun;
    expect(run, "合法虚界下的 run 应留下").not.toBeNull();
    expect(run!.sealedMods, "不可读词条应整块丢字段").toBeUndefined();
    expectRunShape(run!, endgame.voidWorld);
    expect(() => {
      previewFight(
        endgame.voidWorld!.foes[0]!,
        undefined,
        new RandomService(mulberry32(RNG_SEED)),
        { worldId: "void", pactId: null, gateId: null },
      );
    }, "现实现 previewFight（runSnap）不应抛").not.toThrow();
    let outcome: StepOutcome | null = null;
    expect(() => {
      outcome = chooseRouteNode(0);
    }, "现实现 chooseRouteNode 不应抛").not.toThrow();
    expect(outcome === null || typeof outcome === "object").toBe(true);
  });
});
