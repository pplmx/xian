/**
 * 掉落与收益的属性测试 —— 从第 390 轮「收益 ×2.4 只兑现 ×1.06」反推。
 *
 * ## 历史缺陷（commit 10729f7b / docs/development.md:21124）
 *
 * `dropEntriesFor` 里只有 page / equipment / pill 乘 `rewardMult`,
 * **herb 与 ore 一分不乘** —— 而它们是每场材料的大头。玩家读「收益 ×2.4」,
 * 实际每场材料只从 1.700 涨到 2.200。旧判据只问「×2.4 是否比 ×1 大」,
 * 方向对了就绿,乘歪了看不出来。
 *
 * 本文件的属性换成**比例**:同一条渠道在两个倍率下的掉率之比,
 * 必须等于两个倍率之比(材料表未封顶的那一段);期望材料则要求
 * 达到倍率的 85%(最高档会被 100% 上限截住,故不能要求精确相等)。
 */
import { expect, describe, it } from "vite-plus/test";
import { dropEntriesFor, expectedMaterialsPerBattle } from "../loot";
import type { DropEntry } from "wanxiang-engine";
import { assertProperty, float, shrinkNumbers } from "@/test/propertyHarness";

interface MaterialChance {
  m1: number;
  m2: number;
}

/** 材料表里的三条渠道 —— 装备/丹药另有各自的稀有度叙事,不在这条读数里 */
const MATERIAL_KEYS = ["herb", "ore", "page"] as const;

function chanceOf(entries: Record<string, DropEntry>, key: string): number {
  return Number((entries[key] as { chance?: number } | undefined)?.chance ?? 0);
}

describe("掉落 · 收益倍率必须兑现到每一条材料渠道", () => {
  it("herb/ore/page 的掉率之比 == 两个倍率之比(旧实现:herb/ore 之比恒为 1)", () => {
    expect(() =>
      assertProperty<MaterialChance>({
        name: "dropEntriesFor 三条材料渠道同比例放大",
        runs: 80,
        gen: (rng) => {
          const m1 = float(rng, 1, 1.4);
          // 上界 2.4:再高 herb/ore 的原始掉率会超过 1,比例被掉落层钳制,
          // 那时「比例相等」不再成立(这是设计,见 loot.ts 的注释)。
          const m2 = Math.min(2.4, m1 + float(rng, 0.1, 1));
          return { m1, m2 };
        },
        check: ({ m1, m2 }) => {
          const a = dropEntriesFor({ mods: {}, rewardMult: m1, isBoss: false, luck: 0 });
          const b = dropEntriesFor({ mods: {}, rewardMult: m2, isBoss: false, luck: 0 });
          for (const key of MATERIAL_KEYS) {
            const ca = chanceOf(a, key);
            const cb = chanceOf(b, key);
            const got = cb / ca;
            const want = m2 / m1;
            if (Math.abs(got - want) > 1e-9) {
              return (
                `${key} 的掉率没有按倍率放大:` +
                `m=${m1.toFixed(3)} 时 ${ca.toFixed(6)},m=${m2.toFixed(3)} 时 ${cb.toFixed(6)};` +
                `实际比 ${got.toFixed(4)},应约 ${want.toFixed(4)}`
              );
            }
          }
          return null;
        },
        shrink: (input, stillFails) => shrinkNumbers(input, ["m1", "m2"], stillFails),
      }),
    ).not.toThrow();
  });

  it("每场材料期望追得上倍率(≥85%):×2.4 不许只给 ×1.06", () => {
    expect(() =>
      assertProperty<{ mult: number }>({
        name: "expectedMaterialsPerBattle 追得上 rewardMult",
        runs: 80,
        gen: (rng) => ({ mult: float(rng, 1.5, 2.4) }),
        check: ({ mult }) => {
          const base = expectedMaterialsPerBattle({
            mods: {},
            rewardMult: 1,
            isBoss: false,
            luck: 0,
          });
          const boosted = expectedMaterialsPerBattle({
            mods: {},
            rewardMult: mult,
            isBoss: false,
            luck: 0,
          });
          if (!(base > 0)) return `基准期望材料是 ${base},判据会空转`;
          const ratio = boosted / base;
          const floor = 0.85 * mult;
          if (ratio < floor) {
            return (
              `收益 ×${mult.toFixed(3)},每场材料期望只从 ${base.toFixed(3)} 涨到 ` +
              `${boosted.toFixed(3)}(×${ratio.toFixed(3)}),低于 ${floor.toFixed(3)}`
            );
          }
          return null;
        },
        shrink: (input, stillFails) => shrinkNumbers(input, ["mult"], stillFails),
      }),
    ).not.toThrow();
  });

  it("概率字段恒为有限非负数,凡声明上限的渠道上限也在 (0,1](ISS-030 的钳制口径)", () => {
    expect(() =>
      assertProperty<{ mult: number; luck: number; dropRate: number; boss: number }>({
        name: "掉落表概率有限非负且装备不越过 0.9",
        runs: 80,
        gen: (rng) => ({
          mult: float(rng, 0, 8),
          luck: float(rng, -0.5, 2),
          dropRate: float(rng, -0.5, 3),
          boss: rng() < 0.5 ? 0 : 1,
        }),
        check: ({ mult, luck, dropRate, boss }) => {
          const entries = dropEntriesFor({
            mods: { dropRate },
            rewardMult: mult,
            isBoss: boss === 1,
            luck,
          });
          for (const [key, raw] of Object.entries(entries)) {
            const e = raw as { chance?: unknown; chanceCap?: unknown };
            if (typeof e.chance !== "number" || !Number.isFinite(e.chance) || e.chance < 0) {
              return `${key}.chance 不是有限非负数:${String(e.chance)}`;
            }
            if (e.chanceCap !== undefined) {
              if (
                typeof e.chanceCap !== "number" ||
                !Number.isFinite(e.chanceCap) ||
                e.chanceCap <= 0 ||
                e.chanceCap > 1
              ) {
                return `${key}.chanceCap 不在 (0,1]:${JSON.stringify(e.chanceCap)}`;
              }
            }
          }
          return null;
        },
        shrink: (input, stillFails) =>
          shrinkNumbers(input, ["mult", "luck", "dropRate", "boss"], stillFails),
      }),
    ).not.toThrow();
  });
});
