/**
 * 弟子寻机缘 · 等级只许抬,不许降 —— 属性版。
 *
 * ## 历史缺陷（commit 6c685381 / docs/development.md:21213）
 *
 * `pickSeekPill` 原先取 `src[(level * 7) % src.length]` —— 在池长上循环取模。
 * 池子按强度递增排,等级一涨可能绕回池头:境 10 下 Lv13 给真仙丹(minRealm 9),
 * Lv14 给定心丹(minRealm 4),Lv20 又落回凡品;20 级里 8 级是退步。
 *
 * 本属性把**每个境界 × 每个等级**都走一遍,分别看两条轴:
 *   ① 品阶档位;② 准入境界(minRealm)。
 * 两者都必须随等级单调不降 —— 旧实现在这两条轴上都会退。
 */
import { expect, describe, it } from "vite-plus/test";
import { apprenticeSpoils } from "../apprenticeService";
import { pillDef } from "@/data/pills";
import { QUALITIES } from "@/data/qualities";
import { APPRENTICE_MAX_LEVEL } from "@/data/apprentices";
import { MAX_MAJOR } from "@/data/realms";
import { assertProperty, shrinkNumbers } from "@/test/propertyHarness";

/** 品阶名 → 档位序号;认不出按最低档(与实现同一口径) */
function qualityRank(quality: string | undefined): number {
  const i = QUALITIES.findIndex((q) => q.id === quality);
  return i < 0 ? 0 : i;
}

function seekPillAt(major: number, level: number): { id: string; minRealm: number; rank: number } {
  const spoils = apprenticeSpoils("ap_lingtong", "seek", major, level);
  const id = spoils.pillId;
  if (!id) throw new Error(`境 ${major} Lv${level}:寻机缘没有给丹`);
  const def = pillDef(id);
  if (!def) throw new Error(`境 ${major} Lv${level}:取到不存在的丹 ${id}`);
  return { id, minRealm: def.minRealm, rank: qualityRank(def.quality) };
}

/** 枚举所有境界一次;关闭状态里递增,故每次运行拿到下一个境界 */
function majorsOnce(): () => { major: number } {
  let cursor = 0;
  return () => {
    const major = cursor % (MAX_MAJOR + 1);
    cursor += 1;
    return { major };
  };
}

describe("弟子寻机缘 · 升级不许把丹扳回去", () => {
  it("品阶档位随等级单调不降(旧实现有 8/20 级是退步)", () => {
    expect(() =>
      assertProperty<{ major: number }>({
        name: "apprenticeSeekPill 品阶随等级单调不降",
        runs: MAX_MAJOR + 1,
        gen: majorsOnce(),
        check: ({ major }) => {
          let prev = seekPillAt(major, 1);
          for (let level = 2; level <= APPRENTICE_MAX_LEVEL; level += 1) {
            const cur = seekPillAt(major, level);
            if (cur.rank < prev.rank) {
              return (
                `境 ${major}:Lv${level - 1} 给 ${prev.id}(档 ${prev.rank}) → ` +
                `Lv${level} 给 ${cur.id}(档 ${cur.rank}),升级反而退档`
              );
            }
            prev = cur;
          }
          return null;
        },
        shrink: (input, stillFails) => shrinkNumbers(input, ["major"], stillFails),
      }),
    ).not.toThrow();
  });

  it("准入境界随等级单调不降(旧实现 Lv13→Lv14 从 minRealm 9 掉到 4)", () => {
    expect(() =>
      assertProperty<{ major: number }>({
        name: "apprenticeSeekPill minRealm 随等级单调不降",
        runs: MAX_MAJOR + 1,
        gen: majorsOnce(),
        check: ({ major }) => {
          let prev = seekPillAt(major, 1);
          for (let level = 2; level <= APPRENTICE_MAX_LEVEL; level += 1) {
            const cur = seekPillAt(major, level);
            if (cur.minRealm < prev.minRealm) {
              return (
                `境 ${major}:Lv${level - 1} 给 ${prev.id}(minRealm ${prev.minRealm}) → ` +
                `Lv${level} 给 ${cur.id}(minRealm ${cur.minRealm}),高等级拿到更低境界的丹`
              );
            }
            prev = cur;
          }
          return null;
        },
        shrink: (input, stillFails) => shrinkNumbers(input, ["major"], stillFails),
      }),
    ).not.toThrow();
  });

  it("境界门不许破:任意等级拿到的丹 minRealm 恒 ≤ 当前境界;且同一输入确定", () => {
    expect(() =>
      assertProperty<{ major: number }>({
        name: "apprenticeSeekPill 境界门与确定性",
        runs: MAX_MAJOR + 1,
        gen: majorsOnce(),
        check: ({ major }) => {
          for (let level = 1; level <= APPRENTICE_MAX_LEVEL; level += 1) {
            const a = seekPillAt(major, level);
            const b = seekPillAt(major, level);
            if (a.id !== b.id) return `境 ${major} Lv${level}:两次取到不同丹 ${a.id} / ${b.id}`;
            if (a.minRealm > major) {
              return `境 ${major} Lv${level}:取到 minRealm ${a.minRealm} 的丹 ${a.id},越过了境界门`;
            }
          }
          return null;
        },
        shrink: (input, stillFails) => shrinkNumbers(input, ["major"], stillFails),
      }),
    ).not.toThrow();
  });
});
