/**
 * 际遇与掉落给的丹药，要跟得上玩家此刻的境界。
 *
 * ## 两个历史缺陷
 *
 * ① `fe461c48`「境界 20 抽际遇丹药时 37% 拿到灵品及以下」——
 *    `randomEventPill` 的权重是 `100/(1+品阶rank×2)`，只按品阶降权、不看玩家在哪一境。
 *    实修后的权重再乘 `1/(1+max(0, major-minRealm)×0.5)`。
 * ② `68d6a510`「掉落丹药 52% 是过时品阶」—— 同一个 `pillDropWeight` 在
 *    `core/loot` 的 `randomDropPill` 上漏了境界差衰减。第 67 轮只改了际遇那条路。
 *
 * ## 为什么这里有「全局 rng」这一个坎
 *
 * 两条路都读 `@/utils/random` 的单例 `rng`，函数本身不收随机源参数，故
 * `Math.random` 打桩影响不到它（单例在模块加载时就抓走了函数引用）。
 * 本属性只在本用例的执行期内把单例的底层 `rand` 换成固定种子的 mulberry32，
 * 结束后**无条件还原**；这样同一种子下的抽样可复现，也能让旧实现当场红。
 *
 * 旧实现没有境界差衰减：同一串随机数下境界 20 的低品阶会多于高品阶
 * （实测 400 抽约 157 高 / 245 低）；本属性要求 `高 >= 低`。
 */
import { describe, expect, it } from "vite-plus/test";
import { rng, mulberry32 } from "@/utils/random";
import { PILLS } from "@/data/pills";
import { qualityDef } from "@/data/qualities";
import { randomEventPill } from "../eventEngine";
import { randomDropPill } from "../loot";
import { assertProperty, int } from "@/test/propertyHarness";

/** 高品阶的地板：地品（rank 5）；低品阶的天花板：玄品（rank 4） */
const HIGH_FLOOR = qualityDef("earth").rank;
const LOW_CEIL = qualityDef("profound").rank;

interface Counts {
  high: number;
  low: number;
  sampled: number;
}

function countByQuality(ids: Array<string | null>): Counts {
  let high = 0;
  let low = 0;
  let sampled = 0;
  for (const id of ids) {
    if (!id) continue;
    const def = PILLS.find((p) => p.id === id);
    if (!def) continue;
    sampled += 1;
    const rank = qualityDef(def.quality).rank;
    if (rank >= HIGH_FLOOR) high += 1;
    else if (rank <= LOW_CEIL) low += 1;
  }
  return { high, low, sampled };
}

const GLOBAL_RNG = rng as unknown as { rand: () => number };

/** 把全局随机源的底层函数临时换成固定种子 —— 结束时无条件还原 */
function withSeededGlobalRng<T>(seed: number, run: () => T): T {
  const saved = GLOBAL_RNG.rand;
  GLOBAL_RNG.rand = mulberry32(seed);
  try {
    return run();
  } finally {
    GLOBAL_RNG.rand = saved;
  }
}

describe("际遇丹药 · 给的丹要跟得上境界", () => {
  it("境界 20 真抽：高品阶不少于低品阶（旧实现：无境界差衰减）", () => {
    expect(() =>
      assertProperty<{ seed: number }>({
        name: "randomEventPill 境界差衰减",
        runs: 4,
        gen: (rng) => ({ seed: int(rng, 1, 0x7fffffff) }),
        check: ({ seed }) => {
          const ids = withSeededGlobalRng(seed, () =>
            Array.from({ length: 400 }, () => randomEventPill(20)),
          );
          const { high, low, sampled } = countByQuality(ids);
          if (sampled < 200) {
            return `400 抽里只有 ${sampled} 枚落进品阶桶 —— 池子或函数有问题，判据会空转`;
          }
          if (high < low) {
            return (
              `境界 20 抽了 400 次：高品阶 ${high} 枚、低品阶 ${low} 枚 —— ` +
              "过时的丹占掉了多数；这正是第 67 轮「37% 拿到灵品及以下」"
            );
          }
          return null;
        },
      }),
    ).not.toThrow();
  });

  it("掉落丹药同样按境界收窄（旧实现：同一把钥匙漏了第二处）", () => {
    expect(() =>
      assertProperty<{ seed: number }>({
        name: "randomDropPill 境界差衰减",
        runs: 4,
        gen: (rng) => ({ seed: int(rng, 1, 0x7fffffff) }),
        check: ({ seed }) => {
          const ids = withSeededGlobalRng(seed, () =>
            Array.from({ length: 400 }, () => randomDropPill(20)),
          );
          const { high, low, sampled } = countByQuality(ids);
          if (sampled < 200) {
            return `400 抽里只有 ${sampled} 枚落进品阶桶 —— 掉落池或函数有问题`;
          }
          if (high < low) {
            return (
              `境界 20 掉了 400 次：高品阶 ${high} 枚、低品阶 ${low} 枚 —— ` +
              "过时的丹占掉了多数；第 68 轮量到的是 52%"
            );
          }
          return null;
        },
      }),
    ).not.toThrow();
  });
});
