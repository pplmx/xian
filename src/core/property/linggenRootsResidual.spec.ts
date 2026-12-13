/**
 * 灵根五行 · 坏档里的 element 必须落在 `ELEMENTS` 的定义域（F30 属性化）
 *
 * ## 为什么把固定样例改写成属性
 *
 * 反例搜猎的最小输入是 `roots: [{element:"bogus"},{element:"fire"}]`。本文件把
 * 「根数组里放什么」当随机输入：合法 ElementId、未登记串、非字符串元素、非对象、
 * 缺 / 坏 aptitude，以及「roots 不是数组」与「linggen 整块不是对象」两种坏形状。
 * 断言修形后的每一个根都能被人物页与渡劫预览消费，且合法根一枚不丢。
 *
 * ## 旧实现为什么红
 *
 * 旧 `player.sanitize()` 只判 `typeof element === "string"`，不判是不是
 * `ElementId`；`"bogus"` 修形后原样留下，人物页的 `ELEMENTS[root.element]` 与
 * 渡劫预览的 `ELEMENT_AFFINITY[el]` 取到 undefined，渲染 / 结算当场抛 TypeError。
 * 随机输入里只要混入未登记串，旧实现的「全部根都在定义域内」就红。
 *
 * ## 判定
 *
 * 与 `ui/lifeLinggen.ts` 的「认不得的五行 id 只丢那一枚」同一口径：
 * 期望值按该口径从输入现算；再跑四条真实消费侧（rootElements / tendencyLines /
 * elementGains / currentTribulationRelief），要求不抛。
 */
import { describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import type { LinggenProfile } from "@/types";
import { usePlayerStore } from "@/stores/player";
import { ELEMENTS } from "@/data/linggen";
import { TRIBULATIONS } from "@/data/tribulations";
import { rootElements, tendencyLines } from "@/core/linggenAffinity";
import { currentTribulationRelief } from "@/core/tribulationDecision";
import { elementGains } from "@/ui/elementGains";
import { assertProperty, int, pick } from "@/test/propertyHarness";

const ELEMENT_IDS = Object.keys(ELEMENTS);

interface RootsCase {
  linggen: unknown;
}

function validRoot(rng: () => number): Record<string, unknown> {
  return { element: pick(rng, ELEMENT_IDS), aptitude: int(rng, 0, 100) };
}

function genLinggen(rng: () => number): RootsCase {
  const variant = int(rng, 0, 6);
  if (variant === 0) return { linggen: null };
  if (variant === 1) return { linggen: pick(rng, [42, "x", true, []]) };
  const roots: unknown[] = [];
  const count = int(rng, 0, 5);
  for (let i = 0; i < count; i += 1) {
    const roll = int(rng, 0, 7);
    if (roll <= 2) roots.push(validRoot(rng));
    else if (roll === 3) roots.push({ element: "bogus", aptitude: 50 });
    else if (roll === 4) roots.push({ element: 42, aptitude: 50 });
    else if (roll === 5) roots.push({ element: "fire", aptitude: Number.NaN });
    else if (roll === 6) roots.push({ element: "water", aptitude: "60" });
    else roots.push(pick(rng, [null, 17, "fire", [], {}]));
  }
  const linggen: Record<string, unknown> = {
    roots,
    gradeName: pick(rng, ["凡灵根", "真灵根", "变异灵根", 42]),
    growthMult: pick(rng, [1, 1.8, 2.14, Number.NaN, "x"]),
  };
  if (variant === 2) linggen.roots = "not-an-array";
  return { linggen };
}

function expectedRoots(linggen: unknown): { element: string; aptitude: number }[] {
  if (!linggen || typeof linggen !== "object" || Array.isArray(linggen)) return [];
  const rawRoots = (linggen as { roots?: unknown }).roots;
  if (!Array.isArray(rawRoots)) return [];
  return rawRoots.filter((r): r is { element: string; aptitude: number } => {
    if (!r || typeof r !== "object") return false;
    const root = r as { element?: unknown; aptitude?: unknown };
    return (
      typeof root.element === "string" &&
      Object.prototype.hasOwnProperty.call(ELEMENTS, root.element) &&
      typeof root.aptitude === "number" &&
      Number.isFinite(root.aptitude)
    );
  });
}

/** 这份输入里有没有「字符串但不是 ElementId」的根 —— 反空转用，不看修形结果 */
function hasUnknownElement(linggen: unknown): boolean {
  if (!linggen || typeof linggen !== "object" || Array.isArray(linggen)) return false;
  const rawRoots = (linggen as { roots?: unknown }).roots;
  if (!Array.isArray(rawRoots)) return false;
  return rawRoots.some((r) => {
    if (!r || typeof r !== "object") return false;
    const element = (r as { element?: unknown }).element;
    return typeof element === "string" && !Object.prototype.hasOwnProperty.call(ELEMENTS, element);
  });
}

describe("灵根五行 · 坏档 element 的定义域", () => {
  it("F30 · 任意 roots：修形后每根都在 ELEMENTS 域内，四条消费侧不抛", () => {
    let sawUnknown = false;
    expect(() =>
      assertProperty<RootsCase>({
        name: "player.sanitize linggen element 定义域",
        seed: 0x30f30,
        runs: 48,
        gen: genLinggen,
        check: ({ linggen }) => {
          if (hasUnknownElement(linggen)) sawUnknown = true;
          setActivePinia(createPinia());
          const player = usePlayerStore();
          (player as unknown as Record<string, unknown>).linggen = linggen;
          player.sanitize();

          const readLinggen = (): LinggenProfile | null =>
            (player as unknown as { linggen: LinggenProfile | null }).linggen;
          const expected = expectedRoots(linggen);
          const kept = readLinggen()?.roots ?? [];
          if (kept.length !== expected.length) {
            return (
              `修形留下 ${kept.length} 枚根，按定义域应留 ${expected.length} 枚 —— ` +
              `认不得的 id 只丢那一枚，合法根不许连带丢掉`
            );
          }
          for (let i = 0; i < kept.length; i += 1) {
            const root = kept[i]!;
            if (!Object.prototype.hasOwnProperty.call(ELEMENTS, root.element)) {
              return `修形后仍留下未登记的五行 id「${String(root.element)}」—— 消费侧会取到 undefined`;
            }
            if (!Number.isFinite(root.aptitude)) {
              return `修形后 ${root.element} 的 aptitude 不是有限数`;
            }
            if (root.element !== expected[i]!.element || root.aptitude !== expected[i]!.aptitude) {
              return `第 ${i} 枚根修形后与输入的可消费口径不同`;
            }
          }

          let surfaces: string | null = null;
          try {
            const elements = rootElements(readLinggen()?.roots);
            tendencyLines(elements);
            elementGains(elements);
            for (const def of TRIBULATIONS) {
              currentTribulationRelief(player as never, def.id);
            }
          } catch (e) {
            surfaces = `人物页 / 渡劫预览取数抛错 —— ${(e as Error).message}`;
          }
          if (surfaces) return surfaces;
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawUnknown, "随机输入没有一次未登记的五行 id —— F30 的分支会空转").toBe(true);
  });
});
