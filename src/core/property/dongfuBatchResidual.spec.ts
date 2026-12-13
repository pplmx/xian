/**
 * 洞府连升 · 预演与逐级真扣必须是同一本账（F23 属性化）
 *
 * ## 为什么把固定样例改写成属性
 *
 * 反例搜猎里最小的那一组是「聚灵阵 0 级、150 石」：单看每一级都付得起，
 * 加起来付不起，旧预演报 2 级 / 198 石，真按只升 1 级 / 60 石。本文件不再写死
 * 150 这个数，而是把余额放在**两级都单看付得起、合计付不起**的区间里随机取：
 *
 * ```text
 *   第二级费用 ≤ 余额 < 第一级 + 第二级
 * ```
 *
 * 建筑、当前等级与连升步数也随机化；旧实现只要在这个区间里就必然把第二级
 * 也算进来，而真按只升一级。
 *
 * ## 旧实现为什么红
 *
 * `buildingUpgradeBatchCost` 每一级都拿**当前余额**判 `hasStone / hasSmall`，
 * 不递减前面几级已模拟花掉的石与铁。上面的输入保证余额覆盖第二级单看，
 * 于是旧预演报 `levels ≥ 2`，而 `buildingUpgradeN` 逐级真扣后只升 1 级。
 *
 * ## 判定
 *
 * 同一初态上：预演只读（不改等级 / 石 / 铁），级数与总账逐字段等于真按。
 * 夹具额外断言预演到的就是 1 级 —— 这是输入空间划出来的边界，不是产品承诺；
 * 它让「旧实现红」不是碰运气，而是由生成器的区间保证。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import type { BuildingId } from "@/types";
import { buildingDef } from "@/data/buildings";
import { buildingUpgradeInfoOf } from "@/core/engineFacilities";
import { toNum, gn } from "@/utils/gnum";
import { resetPinia } from "@/test/specKit";
import { useDongfuStore } from "@/stores/dongfu";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { buildingUpgradeBatchCost, buildingUpgradeN } from "@/core/buildingService";
import { assertProperty, int, pick, shrinkNumbers } from "@/test/propertyHarness";

/** 洞府 0 级时其余建筑的辖限：`(0 + 1) × BUILDING_LEVELS_PER_MANSION = 5` */
const CAP = 5;
/** 只取 1 境就能建的几座；排除 mansion（它的费用/上限是另一套） */
const BUILDINGS_OK: BuildingId[] = ["array", "alchemy", "field", "library"];

function stoneCostOf(id: BuildingId, level: number): number {
  const info = buildingUpgradeInfoOf(id, { [id]: level, mansion: 0 }, 2);
  const amount = info.costs.find((c) => c.key === "stone")?.amount;
  return amount === undefined ? 0 : toNum(amount as never);
}

interface BatchCase {
  id: BuildingId;
  level: number;
  count: number;
  /** [0,1)：把余额放在第二级费用与两级费用和之间 */
  fraction: number;
}

describe("洞府连升 · 预演不虚报付不起的级数", () => {
  beforeEach(resetPinia);

  it("F23 · 随机边界余额：预演级数/灵石/玄铁 = 逐级真扣，且预演只读", () => {
    expect(() =>
      assertProperty<BatchCase>({
        name: "buildingUpgradeBatchCost 递减模拟余额",
        seed: 0x23f23,
        runs: 32,
        gen: (rng) => ({
          id: pick(rng, BUILDINGS_OK),
          level: int(rng, 0, 3),
          count: int(rng, 2, 8),
          fraction: rng(),
        }),
        shrink: (input, stillFails) => shrinkNumbers(input, ["level", "count"], stillFails),
        check: (input) => {
          const { id, level, count, fraction } = input;
          const def = buildingDef(id);
          if (!def) return `建筑 ${id} 不在数据表里`;
          if (Math.min(def.maxLevel, CAP) < level + 2) {
            return `夹具：${id} 在 ${level} 级时不足两级可升（cap=${Math.min(def.maxLevel, CAP)}）`;
          }

          resetPinia();
          const player = usePlayerStore();
          player.major = 2;
          const dongfu = useDongfuStore();
          dongfu.levels = { ...dongfu.levels, mansion: 0, [id]: level };
          const resources = useResourcesStore();
          resources.ore = 1_000_000;

          const first = stoneCostOf(id, level);
          const second = stoneCostOf(id, level + 1);
          if (!(first > 0) || !(second > first)) {
            return `夹具：${id} ${level}→${level + 1} 的费用不能构成递增边界（${first} / ${second}）`;
          }

          /*
           * 余额落在 [second, first + second)：
           *   单看第一级付得起、单看第二级也付得起、两级合计付不起。
           * 这正是旧实现「只拿当前余额判每一级」会虚报的区间。
           */
          const stone = Math.ceil(second) + Math.floor(fraction * Math.max(1, Math.floor(first)));
          if (stone < second || stone >= first + second) {
            return `夹具：生成的余额 ${stone} 不在 [${second}, ${first + second})`;
          }
          resources.spiritStone = gn(stone);

          const before = {
            level: dongfu.levels[id] ?? 0,
            stone: toNum(resources.spiritStone),
            ore: resources.ore,
          };
          const preview = buildingUpgradeBatchCost(id, count);
          const afterPreview = {
            level: dongfu.levels[id] ?? 0,
            stone: toNum(resources.spiritStone),
            ore: resources.ore,
          };
          if (JSON.stringify(before) !== JSON.stringify(afterPreview)) {
            return (
              `预演动了 store：${JSON.stringify(before)} → ${JSON.stringify(afterPreview)} —— ` +
              `它应当只算不花`
            );
          }

          const actual = buildingUpgradeN(id, count);
          if (preview.levels !== 1) {
            return (
              `余额 ${stone}（一级 ${first} / 二级 ${second}）时预演报 ${preview.levels} 级 —— ` +
              `两级单看都付得起，但合计 ${first + second} 付不起，只该报 1 级`
            );
          }
          if (actual.levelsGained !== preview.levels) {
            return (
              `预演 ${preview.levels} 级，真按 ${actual.levelsGained} 级 —— ` +
              `按钮上的级数与实际不符`
            );
          }
          if (Math.abs(toNum(preview.stone) - toNum(actual.stone)) > 1e-6) {
            return `预演总价 ${toNum(preview.stone)} 石，真扣 ${toNum(actual.stone)} 石`;
          }
          if (preview.ore !== actual.ore) {
            return `预演总铁 ${preview.ore}，真扣 ${actual.ore}`;
          }
          if ((dongfu.levels[id] ?? 0) !== level + actual.levelsGained) {
            return `真按后等级 ${String(dongfu.levels[id])}，应为 ${level + actual.levelsGained}`;
          }
          if (toNum(resources.spiritStone) < 0 || resources.ore < 0) {
            return "真按后资源出现负数";
          }
          return null;
        },
      }),
    ).not.toThrow();
  });
});
