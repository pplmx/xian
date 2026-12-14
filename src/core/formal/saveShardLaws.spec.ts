/**
 * 形式化验证 · 存档分片（有限域全枚举）
 *
 * 这一份把「从外部读回来的数据」当成一个**总函数**来验：
 * 形状修复、迁移、导入门槛、导出快照，每一个都在有限值域上全枚举，
 * 并用计数下限防止空集假绿。
 *
 * 与既有判据的分工（不重复、不冲突）：
 *   · `src/utils/saveShape.spec.ts` 钉 asPrice / asNonNegInt 的代表性契约；
 *     这里补的是**全值域 × 全组合**（含 7 个库转出函数与迁移的笛卡尔积）。
 *   · `src/core/saveRoundTrip.spec.ts` 走真 Pinia + 真持久化插件的端到端往返；
 *     这里验的是它下面那层「纯函数 + 快照」的边界，不重复起 store。
 */
import { describe, expect, it, beforeEach, afterEach, vi } from "vite-plus/test";
import type { GNum } from "@/types";
import {
  asArray,
  asFiniteNumber,
  asNonNegInt,
  asNumberRecord,
  asObjectOrNull,
  asPrice,
  asRecord,
  asRecordOf,
  asStringArray,
} from "@/utils/saveShape";
import { encryptSave, readSaveText } from "@/utils/crypto";
import {
  LEGACY_GAME_ID,
  PERSISTED_STORES,
  SAVE_VERSION,
  buildExportSnapshot,
  dropPendingWrites,
  migrateInventorySlice,
  migrateResourcesSlice,
  storageKey,
  validateImportPayload,
} from "@/utils/storage";
import { cmp, gn, gnZero } from "@/utils/gnum";

/** 一个「什么坏形状都有」的有限值域：原始值、数组、对象、GNum 半成品 */
const VALUES: unknown[] = [
  undefined,
  null,
  0,
  -0,
  1,
  -1,
  1.5,
  -1.5,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
  "",
  "abc",
  "3",
  true,
  false,
  [],
  [1],
  ["a", "b"],
  [null, "a", 2, undefined],
  [1.5, -2, Number.NaN],
  {},
  { a: 1 },
  { a: Number.NaN, b: "x", c: 2 },
  { "1": 3, "2": -1 },
  { m: 1, e: 2 },
  { m: 0, e: 0 },
  { m: Number.NaN, e: 1 },
  { m: 2, e: "3" },
  { save: { m: 1, e: 2 } },
];

function isWellFormedGN(v: GNum): boolean {
  return Number.isFinite(v.m) && Number.isFinite(v.e) && Number.isInteger(v.e);
}

function isValidPriceShape(v: unknown): boolean {
  if (v === null || typeof v !== "object" || !("m" in v) || !("e" in v)) return false;
  const { m, e } = v as { m: unknown; e: unknown };
  return typeof m === "number" && typeof e === "number" && Number.isFinite(m) && Number.isFinite(e);
}

describe("存档形状修复 · 全值域总函数", () => {
  it("S1 asPrice：坏形状恒归零，好形状恒保数值，结果恒良构", () => {
    let checked = 0;
    for (const v of VALUES) {
      const out = asPrice(v);
      expect(
        isWellFormedGN(out),
        `asPrice(${JSON.stringify(v)}) 不良构：${JSON.stringify(out)}`,
      ).toBe(true);
      if (isValidPriceShape(v)) {
        expect(cmp(out, gn(v as GNum))).toBe(0);
      } else {
        expect(out, `坏形状 ${JSON.stringify(v)} 未归零`).toEqual(gnZero());
      }
      checked += 1;
    }
    expect(checked, "asPrice 值域为空").toBeGreaterThanOrEqual(30);
  });

  it("S2 asNonNegInt：有限数取 floor 并夹回 0，其余用兜底；三个兜底都试", () => {
    let checked = 0;
    for (const fallback of [0, 7, -3]) {
      for (const v of VALUES) {
        const sanitized = asNonNegInt(v, fallback);
        const expected = Number.isFinite(v) ? Math.max(0, Math.floor(v as number)) : fallback;
        expect(sanitized, `asNonNegInt(${JSON.stringify(v)}, ${fallback})`).toBe(expected);
        if (Number.isFinite(v)) expect(sanitized).toBeGreaterThanOrEqual(0);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(90);
  });

  it("S3 asFiniteNumber：有限数保留/夹下限，非有限数用兜底（下限也作用于兜底）", () => {
    let checked = 0;
    for (const fallback of [0, 25]) {
      for (const min of [undefined, 0, 10]) {
        for (const v of VALUES) {
          const out = asFiniteNumber(v, fallback, min);
          const base = typeof v === "number" && Number.isFinite(v) ? v : fallback;
          const expected = min === undefined ? base : Math.max(min, base);
          expect(out, `asFiniteNumber(${JSON.stringify(v)},${fallback},${min})`).toBe(expected);
          checked += 1;
        }
      }
    }
    expect(checked).toBeGreaterThanOrEqual(170);
  });

  it("S4 asArray：非数组用兜底，数组滤掉 null/undefined 再交给 isValid", () => {
    const fallback = ["fb"];
    const isNumber = (x: unknown): boolean => typeof x === "number" && Number.isFinite(x);
    let checked = 0;
    for (const v of VALUES) {
      expect(asArray(v, fallback)).toEqual(
        Array.isArray(v) ? v.filter((x) => x !== null && x !== undefined) : fallback,
      );
      expect(asArray(v, fallback, isNumber)).toEqual(
        Array.isArray(v)
          ? v.filter((x) => x !== null && x !== undefined).filter(isNumber)
          : fallback,
      );
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(30);
  });

  it("S5 asStringArray：只留字符串；asRecord / asObjectOrNull 拒绝数组与原始值", () => {
    let checked = 0;
    for (const v of VALUES) {
      expect(asStringArray(v)).toEqual(
        Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [],
      );
      const rec = asRecord(v);
      expect(Array.isArray(rec)).toBe(false);
      if (Array.isArray(v) || v === null || typeof v !== "object") {
        expect(rec).toEqual({});
        expect(asObjectOrNull(v)).toBeNull();
      } else {
        expect(rec).toBe(v);
        expect(asObjectOrNull(v)).toBe(v);
      }
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(30);
  });

  it("S6 asRecordOf / asNumberRecord：逐值过滤，非有限与坏值不得漏进结果", () => {
    const isPositive = (x: unknown): boolean => typeof x === "number" && x > 0;
    let checked = 0;
    for (const v of VALUES) {
      const filtered = asRecordOf<number>(v, isPositive);
      for (const [k, val] of Object.entries(filtered)) {
        expect(isPositive(val), `asRecordOf 漏进了坏值 ${k}=${val}`).toBe(true);
      }
      const nums = asNumberRecord(v);
      for (const [k, val] of Object.entries(nums)) {
        expect(Number.isFinite(val), `asNumberRecord 漏进了非有限值 ${k}=${val}`).toBe(true);
      }
      const clipped = asNumberRecord(v, 0);
      for (const clippedValue of Object.values(clipped))
        expect(clippedValue).toBeGreaterThanOrEqual(0);
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(30);
  });
});

describe("存档迁移 · 笛卡尔积全枚举 + 幂等", () => {
  const ABSENT = Symbol("absent");

  it("S7 migrateInventorySlice：48 种 v1/v2 形状组合，输出形状与幂等成立", () => {
    const legacyValues = [ABSENT, "", "art1", null, 1, true, ["art1"], { x: 1 }] as const;
    const newValues = [ABSENT, [], ["art2"], null, "x", [1, 2]] as const;
    let checked = 0;
    for (const legacy of legacyValues) {
      for (const next of newValues) {
        const input: Record<string, unknown> = { marker: 42 };
        if (legacy !== ABSENT) input.equippedArtifact = legacy;
        if (next !== ABSENT) input.equippedArtifacts = next;

        const out = migrateInventorySlice(input);
        const again = migrateInventorySlice(out);

        expect("equippedArtifact" in out, "旧字段必须被清掉").toBe(false);
        expect(out.marker, "其它字段必须原样保留").toBe(42);
        if (next === ABSENT) {
          const expected = typeof legacy === "string" && legacy ? [legacy] : [];
          expect(out.equippedArtifacts).toEqual(expected);
        } else {
          expect(out.equippedArtifacts).toEqual(next);
        }
        expect(again, `migrateInventorySlice 不幂等：${JSON.stringify(input)}`).toEqual(out);
        checked += 1;
      }
    }
    expect(checked, "v1/v2 组合数不足").toBeGreaterThanOrEqual(48);
  });

  it("S8 migrateResourcesSlice：81 种旧草/新五品组合，输出恒为 5 档非负整数", () => {
    const herbValues = [ABSENT, undefined, 0, 42, -5, 1.9, Number.NaN, Infinity, "7"] as const;
    const herbRecords = [
      ABSENT,
      {},
      { 1: 3, 3: 7 },
      { "2": -1 },
      { 1: Number.NaN },
      { 1: 1.9 },
      { 5: "x" },
      null,
      { 1: 2, 2: 3, 3: 4, 4: 5, 5: 6 },
    ] as const;
    let checked = 0;
    for (const herb of herbValues) {
      for (const herbs of herbRecords) {
        const input: Record<string, unknown> = {
          marker: "keep",
          herbExchangeUsed: 120,
          herbExchangeRealm: 2,
        };
        if (herb !== ABSENT) input.herb = herb;
        if (herbs !== ABSENT) input.herbs = herbs;

        const out = migrateResourcesSlice(input);
        const expected: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
        if (herbs !== ABSENT && herbs !== null && typeof herbs === "object") {
          for (const k of [1, 2, 3, 4, 5]) {
            const v = (herbs as Record<string, unknown>)[String(k)];
            if (typeof v === "number" && Number.isFinite(v) && v >= 0) expected[k] = Math.floor(v);
          }
        }
        if (typeof herb === "number" && Number.isFinite(herb) && herb > 0) {
          expected[1] = (expected[1] ?? 0) + Math.floor(herb);
        }

        expect("herb" in out).toBe(false);
        expect("herbExchangeUsed" in out).toBe(false);
        expect("herbExchangeRealm" in out).toBe(false);
        expect(out.marker).toBe("keep");
        expect(out.herbs).toEqual(expected);
        for (const val of Object.values(out.herbs as Record<string, number>)) {
          expect(Number.isInteger(val) && val >= 0).toBe(true);
        }
        expect(migrateResourcesSlice(out), "resources 迁移不幂等").toEqual(out);
        checked += 1;
      }
    }
    expect(checked, "灵草组合数不足").toBeGreaterThanOrEqual(80);
  });
});

describe("导入门槛 · 接受集与错误集都是全枚举", () => {
  it("S9 validateImportPayload：6×7×8 组合的接受谓词逐项核对", () => {
    const games = ["xuanshu", LEGACY_GAME_ID, "other", undefined, null, 42];
    const versions = [undefined, null, -1, 0, 1, SAVE_VERSION, SAVE_VERSION + 1];
    const datas: unknown[] = [
      undefined,
      null,
      {},
      { player: {} },
      { game: {} },
      { player: {}, game: {} },
      { player: [], game: [] },
      { player: null, game: null },
    ];
    let checked = 0;
    for (const game of games) {
      for (const version of versions) {
        for (const data of datas) {
          const payload = { game, version, data };
          const error = validateImportPayload(payload);
          /*
           * 关键分片只有 game(F49):它决定 started,sanitize 修不出来;
           * player 缺栏 / null / 对象都能进(修成默认角色),字符串 / 数字不行。
           */
          const gameShard =
            typeof data === "object" && data !== null
              ? (data as Record<string, unknown>).game
              : undefined;
          const playerShard =
            typeof data === "object" && data !== null
              ? (data as Record<string, unknown>).player
              : undefined;
          const accepted =
            (game === "xuanshu" || game === LEGACY_GAME_ID) &&
            typeof version === "number" &&
            version <= SAVE_VERSION &&
            typeof data === "object" &&
            data !== null &&
            typeof gameShard === "object" &&
            gameShard !== null &&
            (playerShard === undefined || playerShard === null || typeof playerShard === "object");
          expect(
            error === null,
            `接受谓词不符：${JSON.stringify(payload)} → ${String(error)}`,
          ).toBe(accepted);
          if (error !== null) expect(error.length, "拒绝时必须给得出人话").toBeGreaterThan(0);
          checked += 1;
        }
      }
    }
    expect(checked, "导入门槛组合数不足").toBeGreaterThanOrEqual(300);
  });

  it("S10 明文与密文都要能原样回到 payload（50 组 JSON 往返）", () => {
    const gnums: GNum[] = [gnZero(), gn(1), gn(-1), gn(1e300), gn(Number.MIN_VALUE)];
    let checked = 0;
    for (const game of ["xuanshu", LEGACY_GAME_ID]) {
      for (const version of [1, SAVE_VERSION]) {
        for (const gnum of gnums) {
          for (const nested of [{}, { a: [1, "中文", null] }, { deep: { x: true } }]) {
            const payload = {
              game,
              version,
              exportedAt: 1767225600000 + checked,
              data: { player: { exp: gnum }, game: nested },
            };
            const plain = JSON.stringify(payload);
            const cipher = encryptSave(plain);
            expect(cipher.startsWith("U2FsdGVkX1"), "密文必须带 Salted__ 头").toBe(true);
            expect(readSaveText(cipher), "密文解回明文必须逐字节相等").toBe(plain);
            expect(JSON.parse(readSaveText(cipher))).toEqual(payload);
            // 明文兼容路径：readSaveText 必须原样返回
            expect(readSaveText(plain)).toBe(plain);
            checked += 1;
          }
        }
      }
    }
    expect(checked, "存档往返样本不足").toBeGreaterThanOrEqual(50);
  });
});

describe("导出快照 · 分片清单与缺片报告", () => {
  let disk: Map<string, string>;

  beforeEach(() => {
    disk = new Map();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => disk.get(k) ?? null,
      setItem: (k: string, v: string) => void disk.set(k, v),
      removeItem: (k: string) => void disk.delete(k),
      clear: () => disk.clear(),
      key: (i: number) => [...disk.keys()][i] ?? null,
      get length() {
        return disk.size;
      },
    });
    dropPendingWrites();
  });

  afterEach(() => {
    dropPendingWrites();
    vi.unstubAllGlobals();
  });

  it("S11 有坏片：好片进 data，坏片进 skipped，快照仍是一份可导入的档", () => {
    const good = ["game", "player", "resources"] as const;
    for (const id of good) {
      disk.set(storageKey(id), encryptSave(JSON.stringify({ id, n: 1 })));
    }
    disk.set(storageKey("inventory"), "{ 这不是 JSON");

    const snap = buildExportSnapshot();
    expect(snap.payload.game).toBe("xuanshu");
    expect(snap.payload.version).toBe(SAVE_VERSION);
    expect(Object.keys(snap.payload.data).sort()).toEqual([...good].sort());
    expect(snap.skipped).toEqual(["inventory"]);
    expect(snap.payload.skipped).toEqual(["inventory"]);
    expect(validateImportPayload(snap.payload)).toBeNull();
    expect(disk.get(storageKey("game")), "导出不许改动盘上的分片").not.toBeUndefined();
  });

  it("S12 全部分片都在：data 覆盖清单里的每一片，skipped 为空且不写多余字段", () => {
    for (const id of PERSISTED_STORES) {
      disk.set(storageKey(id), encryptSave(JSON.stringify({ shard: id })));
    }
    const snap = buildExportSnapshot();
    expect(Object.keys(snap.payload.data).sort()).toEqual([...PERSISTED_STORES].sort());
    expect(snap.skipped).toEqual([]);
    expect("skipped" in snap.payload, "没有缺片时不该挂一个空 skipped 字段").toBe(false);
    expect(validateImportPayload(snap.payload)).toBeNull();
    expect(Object.keys(snap.payload.data).length).toBeGreaterThanOrEqual(17);
  });

  it("S13 空存储：data 为空、缺 game 时被导入门槛明确拒绝", () => {
    const snap = buildExportSnapshot();
    expect(snap.payload.data).toEqual({});
    expect(snap.skipped).toEqual([]);
    /*
     * 关键分片只有 game:缺 player 仍可导入(读档修成默认角色,见 F49),
     * 缺 game 则永远停在欢迎页 —— started 不是修形修得出来的字段。
     */
    expect(validateImportPayload(snap.payload)).toContain("game");
  });
});
