/**
 * 成就品质读数 —— 历史最高不该被分解、转世或清包抹掉。
 *
 * ## 历史缺陷（commit 01692e39）
 *
 * 成就谱上「天品或更高 / 仙品或更高 / 神品」那几行的进度条读的是
 * `inventory.items` 里**此刻**最高的那件（藏珍与名号两页各写了一遍 reduce）。
 * 分解会 `inventory.removeEquipment(uid)` 把那一件拿掉：
 *
 * ```text
 * 得一件神品 → 进度 8/8 → 分解掉它 → 进度掉回 0/8
 * ```
 *
 * 而已解锁的成就不掉回，于是同一屏出现「✓ 已达成」与「0% 尚未达成」并存。
 * 修复把「记着的那一份」与「此刻看到的那一份」折成只增不减的读数
 * （`core/qualityPeak` 的 `mergeQualityPeak` / `highestOf`）。
 *
 * 旧读法等价于 `highestOf(当前背包)`：每分解掉一件，读数就可能回落。
 * 本文件用随机拾得/分解序列把这条性质写成「任意序列都不许回落」。
 */
import { expect, describe, it } from "vite-plus/test";
import { qualityDef } from "@/data/qualities";
import { mergeQualityPeak, highestOf } from "../qualityPeak";
import { assertProperty, int } from "@/test/propertyHarness";

const MAX_RANK = qualityDef("divine").rank;

interface PickDissolve {
  picks: number[];
  dissolves: number;
}

/** 数组收缩：先删一半，再逐个删尾 —— 失败的最小反例仍是一串拾得/分解。 */
function shrinkPicks(
  input: PickDissolve,
  stillFails: (candidate: PickDissolve) => boolean,
): PickDissolve[] {
  const out: PickDissolve[] = [];
  if (input.picks.length > 1) {
    const half = input.picks.slice(0, Math.max(1, Math.ceil(input.picks.length / 2)));
    const candidate = { ...input, picks: half, dissolves: Math.min(input.dissolves, half.length) };
    if (stillFails(candidate)) out.push(candidate);
  }
  if (input.picks.length > 0) {
    const shorter = input.picks.slice(0, -1);
    const candidate = {
      picks: shorter,
      dissolves: Math.min(input.dissolves, shorter.length),
    };
    if (stillFails(candidate)) out.push(candidate);
  }
  return out;
}

describe("成就品质读数 · 拾得序列只增不减", () => {
  it("拾得并分解之后，读数仍等于历史最高（旧实现：分解即回落）", () => {
    expect(() =>
      assertProperty<PickDissolve>({
        name: "品质读数在分解后不回落",
        runs: 80,
        gen: (rng) => {
          const picks = Array.from({ length: int(rng, 1, 8) }, () => int(rng, 0, MAX_RANK));
          return { picks, dissolves: int(rng, 0, picks.length) };
        },
        check: ({ picks, dissolves }) => {
          let peak = 0;
          for (const rank of picks) {
            const next = mergeQualityPeak(peak, rank);
            if (next < peak) return `拾得第 ${rank} 档后读数从 ${peak} 回落到 ${next}`;
            if (next < rank) return `拾得第 ${rank} 档后读数只有 ${next}，低于本次拾得`;
            peak = next;
          }

          /*
           * 分解掉 `dissolves` 件：这几件的品质从「此刻背包」里消失。
           * 旧读法只看当前背包，读数会掉到剩下的最高档；新读数必须仍停在峰值。
           */
          for (let i = 0; i < dissolves; i += 1) {
            const next = mergeQualityPeak(peak, 0);
            if (next !== peak) {
              return `分解第 ${i + 1} 件后读数从 ${peak} 掉到 ${next}（「曾得过」被抹掉）`;
            }
            peak = next;
          }

          const expected = Math.max(0, ...picks);
          if (peak !== expected) return `读数 ${peak} 与历史最高 ${expected} 不一致`;
          return null;
        },
        shrink: shrinkPicks,
      }),
    ).not.toThrow();
  });

  it("坏值一律夹回合法档位，不印出第 99 档（旧实现没有这道折法）", () => {
    expect(() =>
      assertProperty<{ peak: number; current: number }>({
        name: "品质读数把坏值夹回合法档位",
        runs: 80,
        gen: (rng) => {
          const weird = [Number.NaN, Number.POSITIVE_INFINITY, -1e9, 1e9, -3.7, 4.2];
          const peak = rng() < 0.5 ? int(rng, 0, MAX_RANK) : weird[int(rng, 0, weird.length - 1)]!;
          const current =
            rng() < 0.5 ? int(rng, 0, MAX_RANK) : weird[int(rng, 0, weird.length - 1)]!;
          return { peak, current };
        },
        check: ({ peak, current }) => {
          const clamp = (v: number): number =>
            Number.isFinite(v) ? Math.min(MAX_RANK, Math.max(0, Math.trunc(v))) : 0;
          const got = mergeQualityPeak(peak, current);
          const want = Math.max(clamp(peak), clamp(current));
          if (!Number.isInteger(got)) return `读数不是整数档位：${got}`;
          if (got < 0 || got > MAX_RANK) return `读数越出 0~${MAX_RANK}：${got}`;
          if (got !== want)
            return `merge(${String(peak)}, ${String(current)}) = ${got}，应 ${want}`;
          if (highestOf([]) !== 0) return "空表的读数不是 0 —— 会把「一件没有」印成别的档";
          const ranks = [peak, current];
          if (highestOf(ranks) !== want)
            return `highestOf 与 merge 折法不一致：${highestOf(ranks)}`;
          return null;
        },
      }),
    ).not.toThrow();
  });
});
