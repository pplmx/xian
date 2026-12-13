/**
 * 同品阶灵兽不许一只在每个词条上都压过另一只。
 *
 * ## 历史缺陷（commit eeed3858）
 *
 * 灵兽强弱判据此前只守**跨品阶**（高品不弱于低品），同品阶内部从没被查过。
 * 逐条比下来抓到两对严格支配：
 *
 * ```text
 * 鲲鹏（神品）   历练 25 · 际遇 12 · 闪避 8   ← 被海蜃鲸（36 / 22 / 9）逐条压过
 * 玄冥玄武（神品）防御 18 · 气血 18 · 减伤 8   ← 被镇岳尊（28 / 28 / 14）逐条压过
 * ```
 *
 * 灵兽位只有一个，被全面压过的那只没有存在理由。修复后同档各有强项。
 * 旧数据上本属性会点名那两对。
 */
import { expect, describe, it } from "vite-plus/test";
import { PETS } from "@/data/pets";
import { QUALITIES, qualityDef } from "@/data/qualities";
import type { PetDef } from "@/types";
import { assertProperty, int } from "@/test/propertyHarness";

/** 粗略预算：Σ|词条数值| —— 只用来量同档之间的落差，不参与战斗 */
function petBudget(pet: PetDef): number {
  return Object.values(pet.mods).reduce((sum, v) => sum + Math.abs(Number(v ?? 0)), 0);
}

function sameQuality(rank: number): PetDef[] {
  return PETS.filter((p) => qualityDef(p.quality).rank === rank);
}

describe("灵兽同档 · 一只不弱于另一只的每一个词条", () => {
  it("同品阶内没有严格支配对（旧实现：鲲鹏与玄冥玄武被逐条压过）", () => {
    expect(() =>
      assertProperty<{ rank: number }>({
        name: "同品阶灵兽没有严格支配对",
        runs: QUALITIES.length * 4,
        gen: (rng) => ({ rank: int(rng, 0, QUALITIES.length - 1) }),
        check: ({ rank }) => {
          const group = sameQuality(rank);
          if (group.length < 2) return null;
          for (const stronger of group) {
            for (const weaker of group) {
              if (weaker.id === stronger.id) continue;
              const keys = Object.keys(weaker.mods) as (keyof typeof weaker.mods)[];
              if (keys.length === 0) continue;
              // 强者的词条必须覆盖弱者的全部词条
              if (!keys.every((k) => stronger.mods[k] !== undefined)) continue;
              const allGe = keys.every(
                (k) => Number(stronger.mods[k] ?? 0) >= Number(weaker.mods[k] ?? 0) - 1e-9,
              );
              const anyGt = keys.some(
                (k) => Number(stronger.mods[k] ?? 0) > Number(weaker.mods[k] ?? 0) + 1e-9,
              );
              if (allGe && anyGt) {
                return (
                  `${weaker.name}（预算 ${petBudget(weaker).toFixed(2)}）被同品阶的 ` +
                  `${stronger.name}（${petBudget(stronger).toFixed(2)}）在每个词条上压过 —— ` +
                  "灵兽位只有一个，它没有存在理由"
                );
              }
            }
          }
          return null;
        },
      }),
    ).not.toThrow();

    // 防空转：真的量到了若干同档对
    const pairs = QUALITIES.reduce((sum, q) => {
      const n = sameQuality(q.rank).length;
      return sum + (n * (n - 1)) / 2;
    }, 0);
    expect(pairs, "同品阶灵兽对太少，判据在空转").toBeGreaterThan(100);
  });
});
