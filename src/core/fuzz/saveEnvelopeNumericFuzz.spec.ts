/**
 * 整档信封 · 坏数字形状（F69 / F70 与 B54–B58 的搜猎与回归）
 *
 * ## 为什么补这一组
 *
 * `saveEnvelopeFuzz.spec.ts` 用 32 个 `HOSTILE` 形状覆盖 17 片，但数字类坏形只到
 * `1e308` / `1e15` 这些**数**；没有对象形态（`{"toString":null}`）、没有 `"1e999"`
 * 这种**字符串数字**、没有 own `__proto__` / 深嵌套。20,000 组 × 4 种子的临时 probe
 * 把这三类补进形状空间后，在坊市与洞府两站搜出残留修形缺口：
 *
 * - **F69** `stores/market.ts` 的 stock / consign 用裸 `Number(...)` 转存档字段：
 *   对象形态（如 `{"toString":null}`）在 `Number()` 里抛
 *   `TypeError: Cannot convert object to primitive value`，整站修形失败；坏 count
 *   原样留在货架上，点买时 `acquirePill` 的 `Math.floor` 再抛一次，且灵石已扣。
 *   `"1e999"` / `"Infinity"` 则被 `Math.max(1, Math.floor(Number(...)))` 修成
 *   `Infinity`：货架显示 ∞；买丹药扣钱无货；买材料把 Infinity 件灵草写进资源账。
 *   同文件已有 `asNonNegInt` / `asPrice`，只有这几处绕开了它们。
 * - **F70** `stores/dongfu.ts` 只遍历 `veinPoints` 现有键做「有限非负」检查，不重建
 *   已知 VeinId 白名单：整片写成 `{m:1e308,e:1e308}` 时多余键被留下、已知键缺失，
 *   引擎 `totalOf` 把 1e308 + 1e308 求和成 `Infinity`，`investInfo` 判「灵脉容量已尽」
 *   —— 灵脉投点永久不可用。
 *
 * B54–B58 见 `docs/verification/property-tests.md` 的第三十一批。其中 B55–B58
 * 已在后续轮次收紧（见 `saveBoundaryB51B59.spec.ts` 的定向回归）；本文件末尾只留
 * B54 的登记用例（`collectedAt` 微小正数首修留 0 键、二次修才删，与 dongfuBuildFuzz
 * 的 B13 红线同一写法：只守现状，不把它写成期望契约）。B55 的旧口径也在该用例里
 * 留了一条对照 —— 旧实现会把首修的 0 补成 `count × 14`，现实现不再补。
 *
 * ## 形状空间
 *
 * 数字型坏值：±0、±0.5、2^53±1、1e308、Number.MAX_VALUE、1e-323、`"1e999"`、
 * `"Infinity"`、`" 42 "`、`"0x10"`、日期串、own `{"toString":null}`、
 * `{"toString":{},"valueOf":{}}`、`{"constructor":{"prototype":…}}`、
 * own `__proto__`、深嵌套、超长字符串、数组、null/undefined/布尔。
 *
 * ## 运行
 *
 * `bun run test -- src/core/fuzz/saveEnvelopeNumericFuzz.spec.ts`
 */
/* oxlint-disable no-console -- 故障注入的旧行为要打出来作证据 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { bootStores } from "@/test/specKit";
import { resetSaveWorld } from "@/test/fuzzKit";
import { importSaveText } from "@/core/save";
import { sanitizeOfflineInputs } from "@/core/offline";
import { mulberry32 } from "@/utils/random";
import { toNum } from "@/utils/gnum";
import { insightOnLoad } from "@/data/samsara";
import { useMarketStore } from "@/stores/market";
import { useDongfuStore } from "@/stores/dongfu";
import { useDiagStore } from "@/stores/diag";
import { useResourcesStore } from "@/stores/resources";
import { useInventoryStore } from "@/stores/inventory";
import { usePlayerStore } from "@/stores/player";
import { useQuestsStore } from "@/stores/quests";
import { EQUIPMENT_TEMPLATES } from "@/data/equipment";
import { QUALITIES } from "@/data/qualities";
import { VEINS } from "@/data/veins";
import { MARKET_MAT_COUNT } from "@/data/market";

const VEIN_IDS = VEINS.map((v) => v.id);
const MAX_TEMPLATE_TIER = Math.max(...EQUIPMENT_TEMPLATES.map((t) => t.tier));
const MAX_QUALITY_RANK = QUALITIES.length - 1;

/** 只是"能过导入门槛"的最小信封：缺什么分片按各 store 默认值水合 */
function loadEnvelope(data: Record<string, unknown>, installSanitize?: () => void): void {
  resetSaveWorld();
  const err = importSaveText(
    JSON.stringify({ game: "xuanshu", version: 2, exportedAt: Date.now(), data }),
  );
  expect(err, "夹具失效：这份档应当能导入").toBeNull();
  bootStores();
  // 故障注入：换成旧实现，由 sanitizeOfflineInputs 的逐站 try/catch 包住
  installSanitize?.();
  sanitizeOfflineInputs();
}

/** 断言的失败摘要要能接受任意坏值（对象/Infinity 都可能） */
function shown(v: unknown): string {
  return JSON.stringify(v) ?? String(v);
}

function stationErrors(): string[] {
  return useDiagStore()
    .errors.filter((e) => e.info === "sanitize.store")
    .map((e) => e.message);
}

function marketEnvelope(stock: unknown[], consign: unknown[] = []): Record<string, unknown> {
  const now = Date.now();
  return {
    game: { started: true },
    player: { major: 3 },
    resources: { spiritStone: { m: 1000, e: 0 } },
    market: { stockedAt: now, stock, consign },
  };
}

function scanNonFinite(value: unknown, path: string, out: string[]): void {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) out.push(path);
    return;
  }
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    value.forEach((v, i) => scanNonFinite(v, `${path}[${i}]`, out));
    return;
  }
  for (const [k, v] of Object.entries(value)) scanNonFinite(v, `${path}.${k}`, out);
}

function badValues(): string[] {
  const out: string[] = [];
  scanNonFinite(useMarketStore().$state, "market", out);
  scanNonFinite(useResourcesStore().$state, "resources", out);
  scanNonFinite(useInventoryStore().$state, "inventory", out);
  scanNonFinite(useDongfuStore().$state, "dongfu", out);
  return out;
}

function marketInvariantIssues(): string[] {
  const issues: string[] = [];
  const market = useMarketStore();
  for (let i = 0; i < market.stock.length; i += 1) {
    const slot = market.stock[i]!;
    if (slot.kind === "pill" || slot.kind === "material") {
      const count = slot.count;
      if (!Number.isInteger(count) || count < 1 || count > MARKET_MAT_COUNT) {
        issues.push(`stock[${i}].count=${shown(count)}`);
      }
    } else if (slot.kind === "equipment") {
      if (!Number.isInteger(slot.tier) || slot.tier < 0 || slot.tier > MAX_TEMPLATE_TIER) {
        issues.push(`stock[${i}].tier=${shown(slot.tier)}`);
      }
      if (
        !Number.isInteger(slot.minQualityRank) ||
        slot.minQualityRank < 0 ||
        slot.minQualityRank > MAX_QUALITY_RANK
      ) {
        issues.push(`stock[${i}].minQualityRank=${shown(slot.minQualityRank)}`);
      }
    } else {
      issues.push(`stock[${i}].kind=${shown((slot as { kind?: unknown }).kind)}`);
    }
    if (!Number.isFinite(toNum(slot.price))) issues.push(`stock[${i}].price 非有限`);
  }
  for (let i = 0; i < market.consign.length; i += 1) {
    const post = market.consign[i]!;
    if (!Number.isInteger(post.slot) || post.slot < 0) issues.push(`consign[${i}].slot`);
    if (!Number.isInteger(post.tier) || post.tier < 0 || post.tier > MAX_TEMPLATE_TIER) {
      issues.push(`consign[${i}].tier=${shown(post.tier)}`);
    }
    if (
      !Number.isInteger(post.qualityRank) ||
      post.qualityRank < 0 ||
      post.qualityRank > MAX_QUALITY_RANK
    ) {
      issues.push(`consign[${i}].qualityRank=${shown(post.qualityRank)}`);
    }
    if (!Number.isFinite(toNum(post.price))) issues.push(`consign[${i}].price 非有限`);
  }
  return issues;
}

function veinInvariantIssues(): string[] {
  const issues: string[] = [];
  const dongfu = useDongfuStore();
  const points = dongfu.veinPoints as unknown as Record<string, unknown>;
  const keys = Object.keys(points).sort();
  const expected = [...VEIN_IDS].sort();
  if (keys.join(",") !== expected.join(",")) {
    issues.push(`veinPoints keys=[${keys.join(",")}]`);
  }
  let total = 0;
  for (const id of VEIN_IDS) {
    const v = points[id];
    if (!Number.isInteger(v) || (v as number) < 0) {
      issues.push(`veinPoints.${id}=${shown(v)}`);
    } else {
      total += v as number;
    }
  }
  if (!Number.isFinite(total)) issues.push(`veinPoints total=${shown(total)}`);
  if (!Number.isFinite(dongfu.veinTotal)) issues.push(`veinTotal=${String(dongfu.veinTotal)}`);
  for (const [key, value] of Object.entries(dongfu.veinMods)) {
    if (typeof value === "number" && !Number.isFinite(value)) issues.push(`veinMods.${key}`);
  }
  return issues;
}

/** 会经 JSON 存活的坏数字形状（含对象与字符串数字） */
const HOSTILE_NUMBERS: readonly unknown[] = [
  undefined,
  null,
  true,
  0,
  -0,
  0.5,
  -0.5,
  -1,
  2 ** 53 + 1,
  1e308,
  -1e308,
  Number.MAX_VALUE,
  5e-324,
  "",
  "0",
  "-1",
  "1e999",
  "-1e999",
  "Infinity",
  "-Infinity",
  "0x10",
  " 42 ",
  "2025-12-14T12:00:00.000Z",
  "x",
  "x".repeat(2048),
  [],
  [null],
  [1, "x"],
  {},
  { m: 1, e: 2 },
  { m: -1, e: 1 },
  { a: null },
  { a: { b: { c: null } } },
  JSON.parse('{"toString":null}'),
  JSON.parse('{"toString":{},"valueOf":{}}'),
  JSON.parse('{"__proto__":{"polluted":true}}'),
];

function pick<T>(rng: () => number, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)]!;
}
function rnd(rng: () => number, n: number): number {
  return Math.floor(rng() * n);
}

const PROPERTY_SEEDS = [20251215, 20251216, 20251217, 20251218];
const PROPERTY_RUNS = 300; // 4 × 300 = 1,200 组，正式套件 ≤5,000 组

describe("整档坏数字形状 fuzz · F69/F70", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    resetSaveWorld();
  });

  it("F69：坏 count 对象不再让 market 整站抛错，买货也不抛且货账两清", () => {
    const bad = JSON.parse('{"toString":null}') as unknown;
    loadEnvelope(
      marketEnvelope([
        { kind: "pill", idx: 0, pillId: "p_huichun", count: bad, price: { m: 1, e: 0 } },
      ]),
    );
    expect(stationErrors(), "market 站不该再抛错").toEqual([]);
    const market = useMarketStore();
    expect((market.stock[0] as unknown as { count?: unknown }).count, "坏 count 回安全默认 1").toBe(
      1,
    );
    const stoneBefore = toNum(useResourcesStore().spiritStone);
    expect(() => market.buy(0), "坏 count 不该让购买路径抛错").not.toThrow();
    expect(useInventoryStore().pills.p_huichun, "付了钱就要拿到药").toBe(1);
    expect(toNum(useResourcesStore().spiritStone), "只扣标价 1 石").toBe(stoneBefore - 1);
  });

  it("F69：'1e999' / 'Infinity' 不再修成 Infinity；买材料不把 Infinity 写进资源账", () => {
    loadEnvelope(
      marketEnvelope(
        [
          { kind: "pill", idx: 0, pillId: "p_huichun", count: "1e999", price: { m: 1, e: 0 } },
          { kind: "material", idx: 1, matId: "herb", count: "Infinity", price: { m: 1, e: 0 } },
          {
            kind: "equipment",
            idx: 2,
            tier: "1e999",
            minQualityRank: "1e999",
            seedShift: 0,
            price: { m: 1, e: 0 },
          },
        ],
        [
          {
            slot: "1e999",
            tier: "1e999",
            qualityRank: "1e999",
            price: { m: 1, e: 0 },
            finishAt: Date.now() + 1000,
            name: "试寄",
          },
        ],
      ),
    );
    expect(stationErrors(), "market 站不该再抛错").toEqual([]);
    expect(marketInvariantIssues(), "所有格子的数值都要落回有限整数区间").toEqual([]);
    expect(badValues(), "修形后不许留 NaN/Infinity").toEqual([]);
    expect(useDongfuStore().veinTotal).toBe(0);

    const market = useMarketStore();
    expect(() => market.buy(1), "买材料不该抛错").not.toThrow();
    expect(useResourcesStore().herbs[1], "材料件数有限，资源账才有界").toBeGreaterThan(0);
    expect(Number.isFinite(useResourcesStore().herbs[1])).toBe(true);
    expect(useInventoryStore().pills.p_huichun ?? 0, "未买丹药格").toBe(0);
  });

  it("F69 故障注入：旧实现（裸 Number）在同一输入上抛错 / 修出 Infinity", () => {
    const bad = JSON.parse('{"toString":null}') as unknown;
    const oldMarketSanitize = (): void => {
      const market = useMarketStore();
      const stock = (market.stock as unknown[]).map((raw) => {
        const r = raw as Record<string, unknown>;
        const count = Math.max(1, Math.floor(Number(r.count) || 1));
        return { ...r, count };
      });
      market.stock = stock as never;
    };
    loadEnvelope(
      marketEnvelope([
        { kind: "pill", idx: 0, pillId: "p_huichun", count: bad, price: { m: 1, e: 0 } },
      ]),
      () => {
        useMarketStore().sanitize = oldMarketSanitize;
      },
    );
    const failure = stationErrors().join("\n");
    console.log("F69 旧实现站失败:", failure);
    expect(failure, "旧 Number() 在对象 count 上抛 TypeError").toContain(
      "Cannot convert object to primitive value",
    );

    const oldInfinity = (): void => {
      const market = useMarketStore();
      const stock = (market.stock as unknown[]).map((raw) => {
        const r = raw as Record<string, unknown>;
        return { ...r, count: Math.max(1, Math.floor(Number(r.count) || 1)) };
      });
      market.stock = stock as never;
    };
    loadEnvelope(
      marketEnvelope([
        { kind: "material", idx: 0, matId: "herb", count: "1e999", price: { m: 1, e: 0 } },
      ]),
      () => {
        useMarketStore().sanitize = oldInfinity;
      },
    );
    const market = useMarketStore();
    const oldCount = (market.stock[0] as unknown as { count?: unknown }).count;
    console.log("F69 旧实现 count=", oldCount);
    expect(oldCount, "旧实现把 '1e999' 修成 Infinity").toBe(Infinity);
  });

  it("F70：veinPoints 重建已知键白名单，未知键不再把 veinTotal 顶成 Infinity", () => {
    loadEnvelope({
      game: { started: true },
      player: { major: 3 },
      dongfu: { veinPoints: { m: 1e308, e: 1e308 } },
    });
    expect(stationErrors(), "dongfu 站不该抛错").toEqual([]);
    expect(veinInvariantIssues(), "灵脉点数要落回已知键的有限整数").toEqual([]);
    expect(useDongfuStore().veinTotal, "veinTotal 有限").toBe(0);

    // 合法投点原样保留，不被白名单重建吞掉
    loadEnvelope({
      game: { started: true },
      player: { major: 3 },
      dongfu: { veinPoints: { gather: 5, craft: 2 } },
    });
    const dongfu = useDongfuStore();
    expect(dongfu.veinPoints.gather).toBe(5);
    expect(dongfu.veinPoints.craft).toBe(2);
    expect(dongfu.veinTotal).toBe(7);
  });

  it("F70 故障注入：旧实现只检查组内已有键，同一输入留下 Infinity", () => {
    const oldVeinSanitize = (): void => {
      const dongfu = useDongfuStore();
      const next = { ...dongfu.veinPoints } as Record<string, unknown>;
      for (const id of Object.keys(next)) {
        const value = next[id];
        if (typeof value !== "number" || !Number.isFinite(value) || value < 0) next[id] = 0;
      }
      dongfu.veinPoints = next as never;
    };
    loadEnvelope(
      {
        game: { started: true },
        player: { major: 3 },
        dongfu: { veinPoints: { m: 1e308, e: 1e308 } },
      },
      () => {
        useDongfuStore().sanitize = oldVeinSanitize;
      },
    );
    const dongfu = useDongfuStore();
    console.log(
      "F70 旧实现 veinPoints=",
      JSON.stringify(dongfu.veinPoints),
      "veinTotal=",
      dongfu.veinTotal,
    );
    expect(dongfu.veinTotal, "旧实现把 m/e 也计入总点数 → Infinity").toBe(Infinity);
  });

  it("属性：4 种子 × 300 组坏数字形状，market/dongfu 不抛错、不产非有限值", () => {
    const failures: string[] = [];
    for (const seed of PROPERTY_SEEDS) {
      const rng = mulberry32(seed);
      for (let i = 0; i < PROPERTY_RUNS; i += 1) {
        if (rng() < 0.55) {
          const kind = pick(rng, ["pill", "material", "equipment"] as const);
          const slot: Record<string, unknown> = { idx: rnd(rng, 6), kind };
          if (kind === "pill") {
            slot.pillId = "p_huichun";
            slot.count = pick(rng, HOSTILE_NUMBERS);
          } else if (kind === "material") {
            slot.matId = pick(rng, ["herb", "ore"] as const);
            slot.count = pick(rng, HOSTILE_NUMBERS);
          } else {
            slot.tier = pick(rng, HOSTILE_NUMBERS);
            slot.minQualityRank = pick(rng, HOSTILE_NUMBERS);
            slot.seedShift = pick(rng, HOSTILE_NUMBERS);
          }
          slot.price = pick(rng, [
            { m: 1, e: 0 },
            { m: -1, e: 0 },
            { m: 1e308, e: 1e308 },
            JSON.parse('{"toString":null}'),
            "1e999",
          ]);
          slot.sold = pick(rng, [false, true, "x", null]);
          const consign = [
            {
              slot: pick(rng, HOSTILE_NUMBERS),
              tier: pick(rng, HOSTILE_NUMBERS),
              qualityRank: pick(rng, HOSTILE_NUMBERS),
              price: pick(rng, [{ m: 1, e: 0 }, { m: -1, e: 0 }, "1e999"]),
              finishAt: Date.now() + 1000,
              name: pick(rng, ["试寄", {}, "x".repeat(2048)]),
            },
          ];
          loadEnvelope(marketEnvelope([slot], consign));
          const label = `seed=${seed} i=${i} slot=${JSON.stringify(slot).slice(0, 160)}`;
          if (stationErrors().length > 0) failures.push(`${label} 站失败: ${stationErrors()[0]}`);
          const invariant = marketInvariantIssues();
          if (invariant.length > 0) failures.push(`${label} 不变量: ${invariant.join(" | ")}`);
          const weird = badValues();
          if (weird.length > 0) failures.push(`${label} 非有限: ${weird.join(" | ")}`);
          const market = useMarketStore();
          if (market.stock.length > 0) {
            try {
              market.buy(market.stock[0]!.idx);
            } catch (e) {
              failures.push(`${label} buy 抛错: ${(e as Error).message}`);
            }
            const after = badValues();
            if (after.length > 0) failures.push(`${label} 买后非有限: ${after.join(" | ")}`);
          }
        } else {
          const points: Record<string, unknown> = {};
          for (const id of VEIN_IDS) {
            if (rng() < 0.7) points[id] = pick(rng, HOSTILE_NUMBERS);
          }
          if (rng() < 0.5)
            points[pick(rng, ["m", "e", "__proto__", "constructor", "extra"])] = pick(
              rng,
              HOSTILE_NUMBERS,
            );
          loadEnvelope({
            game: { started: true },
            player: { major: 3 },
            dongfu: { veinPoints: points },
          });
          const label = `seed=${seed} i=${i} points=${JSON.stringify(points).slice(0, 160)}`;
          if (stationErrors().length > 0) failures.push(`${label} 站失败: ${stationErrors()[0]}`);
          const invariant = veinInvariantIssues();
          if (invariant.length > 0) failures.push(`${label} 不变量: ${invariant.join(" | ")}`);
        }
        if (failures.length >= 8) break;
      }
      if (failures.length >= 8) break;
    }
    expect(failures, `坏数字形状 fuzz 失败:\n${failures.join("\n")}`).toEqual([]);
  }, 120_000);

  it("B54 登记 / B55 已修：collectedAt 首修留 0 键；insight=-1 二次修不再补账", () => {
    loadEnvelope({
      game: { started: true },
      player: { major: 3 },
      quests: {
        collections: { equip: [EQUIPMENT_TEMPLATES[0]!.id] },
        collectedAt: { [`equip:${EQUIPMENT_TEMPLATES[0]!.id}`]: 0.5 },
      },
    });
    const quests = useQuestsStore();
    const key = `equip:${EQUIPMENT_TEMPLATES[0]!.id}`;
    expect(quests.collectedAt[key], "B54：首修留 0 键").toBe(0);
    sanitizeOfflineInputs();
    expect(quests.collectedAt[key], "B54：二次修才删").toBeUndefined();

    /*
     * B55 的旧口径仍可从 `insightOnLoad` 直接读到：0 + 3 世 = 42。旧实现把坏值
     * 首修成的 0 当成「跨版本老档」，二次修就补出这 42 点；现实现用落盘标记
     * `insightSettled` 把迁移判定钉在第一次修形，二次修不再补。
     */
    expect(insightOnLoad(0, 3), "B55 旧口径：0 + count>0 补 3×14").toBe(42);
    loadEnvelope({
      game: { started: true },
      player: { major: 3, reincarnation: { count: 3, insight: -1 } },
    });
    const player = usePlayerStore();
    expect(player.reincarnation.insight, "B55：首修 0").toBe(0);
    expect(player.reincarnation.insightSettled, "B55：迁移已决").toBe(true);
    sanitizeOfflineInputs();
    expect(player.reincarnation.insight, "B55：二次修仍是 0（旧实现会是 42）").toBe(0);
  });
});
