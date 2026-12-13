/**
 * 装备期望 · 与掉落表同源（F39 属性化）
 *
 * ## 为什么把固定样例改写成属性
 *
 * 反例搜猎只举了 `doubleDropRate ∈ {0.1,0.2,0.5}` 三档。本文件把
 * 「模式倍率 × 掉落词条 × 福缘 × 资源偏向」都交给固定种子，并**从掉落表本身**
 * 推期望值（`dropEntriesFor` 的 equipment 条目 + `scalesWithAttempts`），
 * 不另抄一份公式：
 *
 * ```text
 *   每场期望件数 = 钳到 0.9 的命中率 × 基础 attempts × (1 + clamp(doubleDropRate))
 *   「约 N 场一件」= max(1, round1(1 / 每场期望件数))
 * ```
 *
 * 随机奖励倍率会同时把命中率推过 0.9 上限、也推出 0，故「钳制」「null」两条
 * 分支都真的被走到。
 *
 * ## 旧实现为什么红
 *
 * `core/loot.ts` 的 `expectedEquipmentBattlesPerPiece` 从前只算
 * `chance = EQUIP_DROP_CHANCE × rewardMult × (1 + dropRate)`，漏了
 * `doubleDropRate` 这一项；而同一张掉落表的 equipment 条目是
 * `scalesWithAttempts: true`，`afterWin` 在福缘场以 `countMult: doubled` 掷表，
 * 也就是**多抽一次**。于是卡上的「约 N 场一件」比实际疏
 * 8%~49%。随机输入里只要 `doubleDropRate > 0` 且未被 0.9 上限 / 下限 1
 * 抹平，旧实现的期望值就比表口径大，属性当场点名。
 */
import { describe, expect, it } from "vite-plus/test";
import type { StatMods } from "@/types";
import { dropEntriesFor, expectedEquipmentBattlesPerPiece } from "@/core/loot";
import { modOf } from "@/core/statsCalc";
import { BIAS_POOL } from "@/core/mortalBias";
import { assertProperty, float, int, pick, shrinkNumbers } from "@/test/propertyHarness";

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const round1 = (v: number): number => Math.round(v * 10) / 10;

interface LootCase {
  rewardMult: number;
  dropRate: number;
  doubleDropRate: number;
  bias?: string;
}

function genLootCase(rng: () => number): LootCase {
  const variant = int(rng, 0, 3);
  return {
    rewardMult: variant === 0 ? pick(rng, [0, 0.5, 1, 1.4, 1.9, 2.4]) : float(rng, 0, 3),
    dropRate: variant === 1 ? pick(rng, [-0.8, 0, 0.3, 1, 2]) : float(rng, -0.8, 4),
    doubleDropRate: variant === 2 ? pick(rng, [0, 0.1, 0.2, 0.5, 1]) : float(rng, 0, 1),
    bias: rng() < 0.3 ? undefined : pick(rng, BIAS_POOL),
  };
}

describe("装备期望 · 「约 N 场一件」必须认福缘多抽的那一次", () => {
  it("F39 · 任意倍率 / 福缘 / 偏向：期望值与掉落表逐位一致", () => {
    let sawFuyuan = false;
    let sawCapped = false;
    let sawNull = false;
    expect(() =>
      assertProperty<LootCase>({
        name: "expectedEquipmentBattlesPerPiece 与掉落表同源",
        seed: 0x39f39,
        runs: 64,
        gen: genLootCase,
        shrink: (input, stillFails) =>
          shrinkNumbers(input, ["rewardMult", "dropRate", "doubleDropRate"], stillFails),
        check: (input) => {
          const mods = {
            dropRate: input.dropRate,
            doubleDropRate: input.doubleDropRate,
          } as StatMods;

          const preview = expectedEquipmentBattlesPerPiece({
            mods,
            rewardMult: input.rewardMult,
            isBoss: false,
          });

          const entry = dropEntriesFor({
            mods,
            rewardMult: input.rewardMult,
            bias: input.bias,
            isBoss: false,
            luck: 0,
          }).equipment as {
            chance: number;
            chanceCap?: number;
            attempts?: number;
            scalesWithAttempts?: boolean;
          };
          const chance = clamp(entry.chance, 0, entry.chanceCap ?? 1);
          const p = clamp(modOf(mods, "doubleDropRate"), 0, 1);
          const attempts = Math.max(0, Math.floor(entry.attempts ?? 1));
          const expectedAttempts = entry.scalesWithAttempts ? attempts * (1 + p) : attempts;
          const perBattle = chance * expectedAttempts;

          if (!(perBattle > 0)) {
            sawNull = true;
            return preview === null
              ? null
              : `命中率为 0 时应给 null，实际给了「约 ${preview} 场一件」（不编「无穷场」）`;
          }

          if (input.doubleDropRate > 0 && perBattle > 0) sawFuyuan = true;
          if (chance >= (entry.chanceCap ?? 1) - 1e-9) sawCapped = true;

          const want = Math.max(1, round1(1 / perBattle));
          if (preview !== want) {
            return (
              `倍率 ${input.rewardMult} / dropRate ${input.dropRate} / ` +
              `doubleDropRate ${input.doubleDropRate}：卡上写「约 ${String(preview)} 场一件」，` +
              `掉落表口径是 ${want} —— 装备期望漏了福缘多抽的那一次`
            );
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawFuyuan, "随机输入没有一次福缘 > 0 —— F39 的分支会空转").toBe(true);
    expect(sawCapped, "随机输入没有一次命中率顶到 0.9 上限 —— 钳制分支会空转").toBe(true);
    expect(sawNull, "随机输入没有一次命中率为 0 —— null 分支会空转").toBe(true);
  });
});
