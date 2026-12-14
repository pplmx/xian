/**
 * 坊市与灵脉 · 坏数值不许穿过修形（F69 / F70 属性化）
 *
 * ## 历史缺陷（commit 3abb9565 的 F69 / F70）
 *
 * - **F69** `stores/market.ts` 的货架 / 寄卖修形用
 *   `Math.max(1, Math.floor(Number("count" in raw ? raw.count : 1) || 1))` 这类写法
 *   转存档字段，同文件已有 `asNonNegInt` / `asPrice` 却绕开了它们。对象值
 *   `{"toString":null}` 让 `Number()` 抛 `Cannot convert object to primitive value`，
 *   货架整片未修形；`"1e999"` 不挡 Infinity，货架 count/tier 修成 `Infinity`，
 *   买丹药被拒收、买材料把 `resources.herbs[1]` 写成 Infinity。
 *   修法：件数 `asNonNegInt` 并夹到一摞，阶位 / 品相夹到数据表上限，价格先
 *   `asPrice` 再要求 `toNum` 有限（否则归零）；寄卖的 slot 同样收形。
 * - **F70** `stores/dongfu.ts` 的灵脉只遍历 `veinPoints` 现有键做「有限非负」检查，
 *   未知键 `m/e` 被留下、已知 VeinId 缺失；引擎 `totalOf` 求和得
 *   `veinTotal=Infinity`，投点从此永久判「容量已尽」。修法：按 `VEINS` 白名单
 *   重建 `Record<VeinId, number>`，缺失补 0、未知丢弃，值夹到防溢上界。
 *
 * ## 旧实现为什么红
 *
 * ```text
 *   F69  对象 count 让旧 sanitize 抛错 → 「修形不抛」当场红；
 *        "1e999" / 1e308 让旧 count / tier 成为 Infinity 或越出数据表上限
 *        → 「件数是 1..一摞、阶位 ≤ 最大 tier」红。
 *   F70  整片写成 {m:1e308,e:1e308} 时旧实现留下两个未知键并求和成 Infinity
 *        → 「键集恰为 VEINS、总和 finite」红；随后 `investVeinIn` 判「容量已尽」
 *        → 「总点数 < 100 时还能投」也红。
 * ```
 *
 * ## 口径
 *
 * 期望值全部来自数据表与公开判定：一摞件数取 `MARKET_MAT_COUNT`、阶位上限取
 * `EQUIPMENT_TEMPLATES` 的最大 tier、品相上限取 `QUALITIES.length - 1`；
 * 灵脉「还能不能投」直接调引擎公开的 `investVeinIn`。失败时装置给出种子与
 * 最小反例。
 */
import { describe, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { useMarketStore } from "@/stores/market";
import { useDongfuStore } from "@/stores/dongfu";
import { PILLS } from "@/data/pills";
import { EQUIPMENT_TEMPLATES } from "@/data/equipment";
import { QUALITIES } from "@/data/qualities";
import { MARKET_MAT_COUNT, MARKET_SLOTS, MARKET_CONSIGN_SLOTS } from "@/data/market";
import { VEINS } from "@/data/veins";
import { VEIN_TOTAL_CAPACITY } from "@/data/constants";
import { investVeinIn, veinStateOf } from "@/core/engineVeins";
import { toNum } from "@/utils/gnum";
import { assertProperty, int, pick } from "@/test/propertyHarness";

const PILL_IDS = PILLS.map((p) => p.id);
const MAX_EQUIP_TIER = Math.max(...EQUIPMENT_TEMPLATES.map((t) => t.tier));
const MAX_QUALITY_RANK = QUALITIES.length - 1;
const VEIN_IDS = VEINS.map((v) => v.id);

const BAD_INT: readonly unknown[] = [
  -3,
  -0.5,
  0,
  0.5,
  1e9,
  1e308,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  "5",
  "1e999",
  "x",
  null,
  {},
  { toString: null },
  true,
];

const BAD_PRICE: readonly unknown[] = [
  { m: -1, e: 0 },
  { m: -100, e: 2 },
  { m: 1, e: Number.POSITIVE_INFINITY },
  { m: 1e308, e: 1e308 },
  { m: 0, e: 0 },
  "x",
  null,
  {},
];

function rawInt(rng: () => number, min: number, max: number): unknown {
  return rng() < 0.45 ? int(rng, min, max) : pick(rng, BAD_INT);
}

function rawPrice(rng: () => number): unknown {
  return rng() < 0.45 ? { m: int(rng, 0, 1000), e: int(rng, 0, 3) } : pick(rng, BAD_PRICE);
}

function rawSlot(rng: () => number, idx: number): Record<string, unknown> {
  const kind = pick(rng, ["pill", "material", "equipment"] as const);
  const common = {
    idx,
    sold: rng() < 0.5 ? rng() < 0.5 : pick(rng, [1, "yes", null]),
  };
  if (kind === "pill") {
    return {
      kind,
      ...common,
      pillId: rng() < 0.85 ? pick(rng, PILL_IDS) : pick(rng, ["ghost", 5, null]),
      count: rawInt(rng, 1, MARKET_MAT_COUNT),
      price: rawPrice(rng),
    };
  }
  if (kind === "material") {
    return {
      kind,
      ...common,
      matId: pick(rng, ["herb", "ore", "leather"]),
      count: rawInt(rng, 1, MARKET_MAT_COUNT),
      price: rawPrice(rng),
    };
  }
  return {
    kind,
    ...common,
    tier: rawInt(rng, 0, MAX_EQUIP_TIER),
    minQualityRank: rawInt(rng, 0, MAX_QUALITY_RANK),
    seedShift: rng() < 0.6 ? rawInt(rng, 0, MARKET_SLOTS - 1) : undefined,
    price: rawPrice(rng),
  };
}

interface MarketCase {
  stock: unknown[];
  consign: unknown[];
}

function genMarket(rng: () => number): MarketCase {
  const stock: unknown[] = [];
  const length = int(rng, 1, 3);
  for (let i = 0; i < length; i += 1) stock.push(rawSlot(rng, i));
  const consign: unknown[] = [];
  const posts = int(rng, 0, 2);
  for (let i = 0; i < posts; i += 1) {
    consign.push({
      finishAt: rng() < 0.8 ? int(rng, 0, 1e9) : pick(rng, [-1, Number.NaN, "x", null]),
      slot: rawInt(rng, 0, MARKET_CONSIGN_SLOTS - 1),
      tier: rawInt(rng, 0, MAX_EQUIP_TIER),
      qualityRank: rawInt(rng, 0, MAX_QUALITY_RANK),
      price: rawPrice(rng),
      name: rng() < 0.7 ? "旧剑" : pick(rng, [5, null, {}]),
    });
  }
  return { stock, consign };
}

interface VeinCase {
  raw: unknown;
}

function genVein(rng: () => number): VeinCase {
  const roll = rng();
  if (roll < 0.12) return { raw: pick(rng, [{ m: 1e308, e: 1e308 }, "x", null, [], 5, {}]) };
  const points: Record<string, unknown> = {};
  if (roll < 0.35) {
    // 整片写成 GNum 形状：两个未知键都在，且「有限非负」
    points.m = 1e308;
    points.e = 1e308;
  }
  for (const id of VEIN_IDS) {
    const r = rng();
    if (r < 0.35) continue; // 缺键
    if (r < 0.75) points[id] = int(rng, 0, 30);
    else if (r < 0.9) points[id] = int(rng, 0, 60);
    else points[id] = pick(rng, BAD_INT);
  }
  if (roll >= 0.85) {
    // 未知键 + 已知键同现：修形必须只留白名单
    points.__proto__like = 1e308;
    points.ghost = Number.POSITIVE_INFINITY;
  }
  return { raw: points };
}

/** F69 收缩：只留一格货，逐个字段换成最小的坏形 */
function shrinkMarket(
  input: MarketCase,
  stillFails: (candidate: MarketCase) => boolean,
): MarketCase[] {
  const slot = (input.stock[0] ?? {}) as Record<string, unknown>;
  const pill = (patch: Record<string, unknown>): MarketCase => ({
    stock: [
      {
        kind: "pill",
        idx: 0,
        pillId: PILL_IDS[0],
        count: 1,
        price: { m: 1, e: 0 },
        sold: false,
        ...patch,
      },
    ],
    consign: [],
  });
  const candidates: MarketCase[] = [
    { stock: [], consign: [] },
    { stock: [slot], consign: [] },
    pill({ count: { toString: null } }),
    pill({ count: "1e999" }),
    pill({ count: -1 }),
    pill({ price: { m: 1, e: Number.POSITIVE_INFINITY } }),
    {
      stock: [
        {
          kind: "equipment",
          idx: 0,
          tier: "1e999",
          minQualityRank: Number.POSITIVE_INFINITY,
          price: { m: 1, e: 0 },
          sold: false,
        },
      ],
      consign: input.consign.slice(0, 1),
    },
  ];
  return candidates.filter(stillFails);
}

/** F70 收缩：先试整片 GNum / 空对象 / 单个未知键 */
function shrinkVein(input: VeinCase, stillFails: (candidate: VeinCase) => boolean): VeinCase[] {
  return [
    { raw: { m: 1e308, e: 1e308 } },
    { raw: {} },
    { raw: { gather: -1 } },
    { raw: { ghost: Number.POSITIVE_INFINITY } },
    { raw: input.raw },
  ].filter(stillFails);
}

describe("坊市与灵脉修形 · 坏数值不许穿过去", () => {
  it("F69 · 任意货架 / 寄卖：修形不抛，件数与阶位落在数据表域内", () => {
    let sawObjectCount = false;
    let sawHugeCount = false;
    expect(() =>
      assertProperty<MarketCase>({
        name: "market.sanitize 货架与寄卖数值",
        seed: 0x69f69,
        runs: 48,
        gen: genMarket,
        shrink: shrinkMarket,
        check: ({ stock: rawStock, consign: rawConsign }) => {
          for (const slot of rawStock) {
            const count = (slot as { count?: unknown }).count;
            if (count && typeof count === "object") sawObjectCount = true;
            if (
              (typeof count === "string" && count === "1e999") ||
              (typeof count === "number" && count > MARKET_MAT_COUNT * 1000)
            ) {
              sawHugeCount = true;
            }
          }

          resetPinia();
          const market = useMarketStore();
          market.stock = rawStock as never;
          market.consign = rawConsign as never;
          market.stockedAt = Date.now();
          try {
            market.sanitize();
          } catch (e) {
            return `market.sanitize 对坏货架抛错 —— ${(e as Error).message}`;
          }

          const indexes = new Set<number>();
          for (const slot of market.stock) {
            if (!Number.isInteger(slot.idx) || slot.idx < 0) {
              return `货架 idx=${String(slot.idx)} 不是非负整数`;
            }
            if (indexes.has(slot.idx)) return `货架 idx=${slot.idx} 重复，第二件从不露面`;
            indexes.add(slot.idx);
            const price = toNum(slot.price);
            if (!Number.isFinite(price) || price < 0) {
              return `货架 idx=${slot.idx} 价格为 ${price} —— 坏价必须归零`;
            }
            if (slot.kind === "pill" || slot.kind === "material") {
              if (
                !Number.isInteger(slot.count) ||
                slot.count < 1 ||
                slot.count > MARKET_MAT_COUNT
              ) {
                return `货架 idx=${slot.idx} count=${String(slot.count)} 不在 1..${MARKET_MAT_COUNT}`;
              }
            }
            if (slot.kind === "equipment") {
              if (!Number.isInteger(slot.tier) || slot.tier < 0 || slot.tier > MAX_EQUIP_TIER) {
                return `货架 idx=${slot.idx} tier=${String(slot.tier)} 越出数据表上限 ${MAX_EQUIP_TIER}`;
              }
              if (
                !Number.isInteger(slot.minQualityRank) ||
                slot.minQualityRank < 0 ||
                slot.minQualityRank > MAX_QUALITY_RANK
              ) {
                return `货架 idx=${slot.idx} minQualityRank=${String(slot.minQualityRank)} 越出 ${MAX_QUALITY_RANK}`;
              }
              if (
                slot.seedShift !== undefined &&
                (!Number.isInteger(slot.seedShift) ||
                  slot.seedShift < 0 ||
                  slot.seedShift >= MARKET_SLOTS)
              ) {
                return `货架 idx=${slot.idx} seedShift=${String(slot.seedShift)} 越出 0..${MARKET_SLOTS - 1}`;
              }
            }
          }

          for (const post of market.consign) {
            if (
              !Number.isInteger(post.slot) ||
              post.slot < 0 ||
              post.slot >= MARKET_CONSIGN_SLOTS
            ) {
              return `寄卖 slot=${String(post.slot)} 越出 0..${MARKET_CONSIGN_SLOTS - 1}`;
            }
            if (!Number.isInteger(post.tier) || post.tier < 0 || post.tier > MAX_EQUIP_TIER) {
              return `寄卖 tier=${String(post.tier)} 越出 0..${MAX_EQUIP_TIER}`;
            }
            if (
              !Number.isInteger(post.qualityRank) ||
              post.qualityRank < 0 ||
              post.qualityRank > MAX_QUALITY_RANK
            ) {
              return `寄卖 qualityRank=${String(post.qualityRank)} 越出 0..${MAX_QUALITY_RANK}`;
            }
            if (!Number.isFinite(toNum(post.price)) || toNum(post.price) < 0) {
              return `寄卖价为 ${toNum(post.price)}`;
            }
            if (!Number.isInteger(post.finishAt) || post.finishAt < 0) {
              return `寄卖 finishAt=${String(post.finishAt)} 不是非负整数`;
            }
          }

          try {
            market.buy(0);
          } catch (e) {
            return `market.buy(0) 在修形后的货架上抛错 —— ${(e as Error).message}`;
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawObjectCount, "随机输入没走到对象件数 —— F69 的 Number() 抛错分支会空转").toBe(true);
    expect(sawHugeCount, "随机输入没走到超大件数 —— F69 的 Infinity 分支会空转").toBe(true);
  });

  it("F70 · 任意灵脉账：键集恰为 VEINS、总和有限，未满时仍可投点", () => {
    let sawUnknownKey = false;
    expect(() =>
      assertProperty<VeinCase>({
        name: "dongfu.sanitize 灵脉白名单",
        seed: 0x70f70,
        runs: 48,
        gen: genVein,
        shrink: shrinkVein,
        check: ({ raw }) => {
          if (raw && typeof raw === "object" && !Array.isArray(raw)) {
            const known = new Set<string>(VEIN_IDS);
            if (Object.keys(raw).some((key) => !known.has(key))) sawUnknownKey = true;
          }

          resetPinia();
          const dongfu = useDongfuStore();
          dongfu.veinPoints = raw as never;
          try {
            dongfu.sanitize();
          } catch (e) {
            return `dongfu.sanitize 对坏灵脉账抛错 —— ${(e as Error).message}`;
          }

          const keys = Object.keys(dongfu.veinPoints).sort();
          const expectedKeys = [...VEIN_IDS].sort();
          if (keys.length !== expectedKeys.length || keys.some((k, i) => k !== expectedKeys[i])) {
            return `灵脉键集为 [${keys.join(",")}]，应为 [${expectedKeys.join(",")}]`;
          }
          let total = 0;
          for (const id of VEIN_IDS) {
            const value = dongfu.veinPoints[id];
            if (!Number.isInteger(value) || value < 0) {
              return `灵脉 ${id}=${String(value)} 不是非负整数`;
            }
            total += value;
          }
          if (!Number.isFinite(total)) return `灵脉总点数 ${total} 不是有限数`;
          const veinTotal = dongfu.veinTotal;
          if (!Number.isFinite(veinTotal)) {
            return `veinTotal=${veinTotal} —— 未知键被算进总和，投点将永久判容量已尽`;
          }
          if (veinTotal !== total) {
            return `veinTotal=${veinTotal} 与逐脉求和 ${total} 不同源`;
          }

          const state = veinStateOf(dongfu.veinPoints, dongfu.veinMain);
          const lowest = VEIN_IDS.reduce((best, id) =>
            dongfu.veinPoints[id] < dongfu.veinPoints[best] ? id : best,
          );
          const outcome = investVeinIn(state, lowest, { major: 99, tier: 9 });
          if (total < VEIN_TOTAL_CAPACITY && !outcome.can) {
            return `总点数 ${total} < ${VEIN_TOTAL_CAPACITY}，但投 ${lowest} 被拒（${outcome.reason}）`;
          }
          try {
            const mods = dongfu.veinMods;
            const discount = dongfu.insightDiscount;
            if (!mods || typeof mods !== "object") return "veinMods 读不出来";
            for (const [key, value] of Object.entries(mods)) {
              if (!Number.isFinite(value)) return `veinMods.${key}=${String(value)} 非有限`;
            }
            if (!Number.isFinite(discount) || discount < 0 || discount > 0.5) {
              return `insightDiscount=${String(discount)} 不在 [0,0.5]`;
            }
          } catch (e) {
            return `灵脉 computed 抛错 —— ${(e as Error).message}`;
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawUnknownKey, "随机输入没走到未知灵脉键 —— F70 的白名单分支会空转").toBe(true);
  });
});
