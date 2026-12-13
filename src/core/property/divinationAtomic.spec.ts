/**
 * 问卦的原子性 —— 摇卦抛错时,悟道点一点都不能少。
 *
 * ## 由来（第 266 轮,`4ddd95d3`）
 *
 * `core/divinationService.ts` 原本是「先扣费、后办事」:
 *
 * ```ts
 * resources.spendSmall("wudao", DIVINATION_COST);
 * const reading = drawHexagram(rand);
 * ```
 *
 * 而 `drawHexagram` 里有一条断言:「摇卦失败:六爻未成卦」。今天诚实输入走不到它
 * （`castLines` 必然给六个 0/1）,但它是断言不是保证 —— 哪天 `castLines` 或卦表变了,
 * 那一抛就发生在扣费之后:玩家少了悟道点、没拿到卦。第 266 轮把两行换了顺序。
 *
 * ## 为什么这条能写成行为属性（而登记表原判「公开输入不可达」）
 *
 * 登记表说的「不可达」只对**诚实的随机源**成立;`askDivination(rand)` 的
 * `RandomService` 是公开参数,一个 `chance()` 抛错的实现**类型合法**,也正好精确
 * 模拟「摇卦在扣费之后失败」。故本属性不伪造卦象,只给摇卦一个会失败的随机源:
 *
 *   任意注入点抛错 ⇒ 悟道点余额不变、卦象状态为空、异常照常上抛;
 *   不抛错 ⇒ 恰好扣 `DIVINATION_COST`、卦在身、返回成卦。
 *
 * 旧实现（先扣后摇）在第一条上当红:异常抛出时余额已经少了 `DIVINATION_COST`。
 * 这比源码层「两行的 indexOf 谁在前」更贴近契约 —— 它测的是行为,不是写法。
 */
import { describe, expect, it } from "vite-plus/test";
import { RandomService, mulberry32 } from "@/utils/random";
import { DIVINATION_COST } from "@/data/constants";
import { askDivination } from "../divinationService";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { resetPinia } from "@/test/specKit";
import { assertProperty, int, shrinkNumbers } from "@/test/propertyHarness";

/** 三钱六爻共 18 次 `chance` 调用 —— 在这之前任一抛错,摇卦都不该成卦 */
const CAST_CALLS = 18;

interface Case {
  /** 起始悟道点 */
  wudao: number;
  /** 第几次 `chance` 调用抛错;0 = 永不抛错 */
  failAt: number;
  /** 随机源种子(只用于「不抛错」那条路的卦形) */
  seed: number;
}

/** 一个在第 `failAt` 次 `chance` 调用抛错的随机源 —— 类型与诚实随机源完全相同 */
function falteringSeed(seed: number, rawFailAt: number): RandomService {
  const rand = new RandomService(mulberry32(seed));
  const failAt = Math.trunc(rawFailAt);
  if (failAt <= 0) return rand;
  let calls = 0;
  rand.chance = (): boolean => {
    calls += 1;
    if (calls === failAt) throw new Error("探针:摇卦中途失败");
    return false;
  };
  return rand;
}

/** 把 catch 到的 unknown 变成可读文本(直接 String 会被 lint 按 no-base-to-string 拦) */
function describeError(error: unknown): string {
  return error instanceof Error ? error.message : JSON.stringify(error);
}

describe("问卦 · 摇卦失败不许扣悟道点", () => {
  it("任意失败点:余额不变、无卦在身、异常上抛", () => {
    expect(() =>
      assertProperty<Case>({
        name: "问卦原子性",
        runs: 40,
        gen: (rng) => ({
          wudao: int(rng, 0, DIVINATION_COST * 4),
          failAt: int(rng, 0, CAST_CALLS),
          seed: int(rng, 1, 0x7fffffff),
        }),
        shrink: (input, stillFails) => {
          const out = shrinkNumbers(input, ["wudao", "failAt", "seed"], stillFails);
          // 失败点越大,越接近「正常摇完」;先试最小的失败点
          if (input.failAt > 1) {
            const next = { ...input, failAt: 1 };
            if (stillFails(next)) out.push(next);
          }
          return out;
        },
        check: (input) => {
          resetPinia();
          const resources = useResourcesStore();
          const player = usePlayerStore();
          resources.addSmall("wudao", input.wudao);
          const before = resources.wudao;
          let thrown: unknown = null;
          try {
            askDivination(falteringSeed(input.seed, input.failAt));
          } catch (error) {
            thrown = error;
          }
          const after = resources.wudao;
          const failAt = Math.trunc(input.failAt);
          if (before < DIVINATION_COST) {
            // 悟道点不足时连摇都不摇 —— 拒绝不许扣钱、不许留状态
            if (thrown) return `悟道点不足却抛了错:${describeError(thrown)}`;
            if (after !== before) return `悟道点不足的拒绝扣了钱:${before} → ${after}`;
            if (player.activeDivination) return "悟道点不足却留下了卦象";
            return null;
          }
          if (failAt <= 0) {
            if (thrown) return `不抛错的那条路反而抛了:${describeError(thrown)}`;
            if (after !== before - DIVINATION_COST) {
              return `成卦一次应恰好扣 ${DIVINATION_COST} 点:${before} → ${after}`;
            }
            if (!player.activeDivination) return "扣了悟道点却没留下卦象";
            return null;
          }
          if (!thrown) {
            return `第 ${failAt} 次摇爻抛错,却没有任何异常上抛 —— 失败被吞了`;
          }
          if (after !== before) {
            return (
              `摇卦抛错时悟道点被白扣:${before} → ${after}(少了 ${before - after} 点)` +
              " —— 旧实现先扣费后摇卦,钱已扣、卦未成"
            );
          }
          if (player.activeDivination) {
            return "摇卦抛错却留下了半张卦 —— 没付钱的卦不能进状态";
          }
          return null;
        },
      }),
    ).not.toThrow();
  });
});
