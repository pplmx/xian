/**
 * 丹方与丹药的属性测试 —— 定价、增益强度、技艺门槛。
 *
 * 对应的三个历史缺陷:
 *
 *  ① `fff3dacf`「两味 buff 丹的价钱是旧的」(docs/development.md:27626)
 *     御风丹(境 6)售 70,而更低境界最贵的 buff 丹是 216;安神丹(境 12)售 150,
 *     而境 11 是 660 —— 名字沿用了旧 id,价钱没跟着境界抬。
 *
 *  ② `84224b85`「高阶丹反而更弱的三处」(docs/development.md 未收录,commit 为证)
 *     护心丹(境 1,减伤 15%)高于神威丹(境 15,12%)与神将丹(境 15,10%);
 *     金刚液(境 2,开盾 10%)低于罡气散(境 1,15%)。
 *
 *  ③ `0445d33b`「找到一味永远炼不出来的丹」(docs/development.md:27011)
 *     金仙道体丹要求炼丹术 11 级,而丹房上限 10 —— 从写下的那一刻就是死内容。
 *
 * 属性都是全表枚举(输入只是旋转起点),因为这三类缺陷的判别力来自
 * 「任意两味之间的偏序」,随机抽样会漏掉唯一那一对。
 */
import { expect, describe, it } from "vite-plus/test";
import { PILLS } from "@/data/pills";
import { buffDef } from "@/data/buffs";
import { BUILDINGS } from "@/data/buildings";
import { assertProperty, int, shrinkNumbers } from "@/test/propertyHarness";

/** 可炼(buff)丹按境界升序;同境界按价格升序,保证全序稳定 */
function buffPillsByRealm() {
  return PILLS.filter((p) => p.kind === "buff" && p.recipe)
    .map((p) => ({
      id: p.id,
      name: p.name,
      realm: p.minRealm,
      stone: p.recipe?.stoneBase ?? 0,
    }))
    .sort((a, b) => a.realm - b.realm || a.stone - b.stone || a.id.localeCompare(b.id));
}

/** 所有 buff 词条 → 带该词条的丹(按境界升序) */
function statLadders() {
  const byStat = new Map<string, { name: string; realm: number; value: number }[]>();
  for (const p of PILLS) {
    if (p.kind !== "buff" || !p.buffId) continue;
    const b = buffDef(p.buffId);
    if (!b) continue;
    for (const [stat, value] of Object.entries(b.mods)) {
      if (typeof value !== "number") continue;
      const list = byStat.get(stat) ?? [];
      list.push({ name: p.name, realm: p.minRealm, value });
      byStat.set(stat, list);
    }
  }
  for (const list of byStat.values()) list.sort((a, b) => a.realm - b.realm || a.value - b.value);
  return [...byStat.entries()].sort(([a], [b]) => a.localeCompare(b));
}

/** 经文档明确豁免的三味(见 docs/alchemy.md;与 pillValue.spec 同一张名单) */
const LAW_J_EXEMPT = new Set(["造化丹", "定心丹", "本源丹"]);
/** 豁免按「名字里含这番丹名」算 —— 大乘造化丹 / 小造化丹都算造化丹那一族 */
function isLawJExempt(name: string): boolean {
  return [...LAW_J_EXEMPT].some((exempt) => name.includes(exempt));
}

describe("丹方定价 · buff 丹是同一族,价要随境界走", () => {
  it("任意一味的价格不低于更低境界最贵 buff 丹的一半(旧实现:御风 70 / 安神 150)", () => {
    expect(() =>
      assertProperty<{ offset: number }>({
        name: "buff 丹价格阶梯",
        runs: 12,
        gen: (rng) => ({ offset: int(rng, 0, 11) }),
        check: ({ offset }) => {
          const pills = buffPillsByRealm();
          /*
           * 只在**同一境界内**换顺序 —— 跨境界的先后不能动:这条属性量的就是
           * 「后面的境界不能比前面便宜」,把整张表旋转一圈会把境 0 排到境 20 后面,
           * 那不是产品缺陷,是输入造错了。
           */
          const groups = new Map<number, typeof pills>();
          for (const p of pills) {
            const list = groups.get(p.realm) ?? [];
            list.push(p);
            groups.set(p.realm, list);
          }
          let maxBelow = 0;
          for (const realm of [...groups.keys()].sort((a, b) => a - b)) {
            const list = groups.get(realm)!;
            const k = list.length > 0 ? offset % list.length : 0;
            for (const p of [...list.slice(k), ...list.slice(0, k)]) {
              if (maxBelow > 0 && p.stone * 2 < maxBelow) {
                return (
                  `${p.name}(境 ${p.realm})售 ${p.stone},而更低境界最贵的 buff 丹是 ${maxBelow};` +
                  `只要一半都不到 —— 名字沿用了旧 id、价钱没跟着境界抬`
                );
              }
            }
            maxBelow = Math.max(maxBelow, ...list.map((p) => p.stone));
          }
          return null;
        },
        shrink: (input, stillFails) => shrinkNumbers(input, ["offset"], stillFails),
      }),
    ).not.toThrow();
  });
});

describe("丹药强度 · 同一词条不许高阶更弱", () => {
  it("任意两味带同一词条的丹:高境界的数值不低于低境界(旧实现:减伤/开盾倒挂)", () => {
    const ladders = statLadders();
    expect(() =>
      assertProperty<{ statIndex: number }>({
        name: "法则 J 同一词条单调不降",
        runs: ladders.length,
        gen: (() => {
          let i = 0;
          return () => ({ statIndex: i++ % ladders.length });
        })(),
        check: ({ statIndex }) => {
          const [stat, ladder] = ladders[statIndex]!;
          for (let i = 0; i < ladder.length; i += 1) {
            for (let j = i + 1; j < ladder.length; j += 1) {
              const lo = ladder[i]!;
              const hi = ladder[j]!;
              if (hi.realm <= lo.realm) continue;
              if (isLawJExempt(hi.name) || isLawJExempt(lo.name)) continue;
              if (hi.value + 1e-12 < lo.value) {
                return (
                  `${stat}:${hi.name}(境 ${hi.realm},${(hi.value * 100).toFixed(0)}%)` +
                  `反而弱于更低境界的 ${lo.name}(境 ${lo.realm},${(lo.value * 100).toFixed(0)}%)`
                );
              }
            }
          }
          return null;
        },
        shrink: (input, stillFails) => shrinkNumbers(input, ["statIndex"], stillFails),
      }),
    ).not.toThrow();
  });
});

describe("丹药技艺门槛 · 丹方要真的够得着", () => {
  it("任意丹方的 alchemyLevel 不超过丹房 maxLevel(旧实现:金仙道体丹 11 > 10)", () => {
    const alchemy = BUILDINGS.find((b) => b.id === "alchemy");
    const max = (alchemy as { maxLevel?: number } | undefined)?.maxLevel;
    if (typeof max !== "number" || max <= 0) {
      throw new Error("建筑表里的丹房没有 maxLevel —— 属性会空转");
    }
    expect(() =>
      assertProperty<{ offset: number }>({
        name: "丹方技艺门槛不超过丹房上限",
        runs: 12,
        gen: (rng) => ({ offset: int(rng, 0, 11) }),
        check: ({ offset }) => {
          const recipes = PILLS.filter((p) => p.recipe);
          const rotated = [...recipes.slice(offset), ...recipes.slice(0, offset)];
          for (const p of rotated) {
            const need = p.alchemyLevel ?? 0;
            if (need > max) {
              return `${p.name}(境 ${p.minRealm})需炼丹术 ${need} 级,而丹房最高 ${max} 级 —— 永远炼不出来`;
            }
          }
          return null;
        },
        shrink: (input, stillFails) => shrinkNumbers(input, ["offset"], stillFails),
      }),
    ).not.toThrow();
  });
});
