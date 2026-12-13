/**
 * 虚界修形 · `endgame.voidWorld` 的形状（F38 属性化）
 *
 * ## 为什么把固定样例改写成属性
 *
 * 反例搜猎的最小输入是 `voidWorld:{id:"void",name:"残界"}`：`sanitize()` 只判
 * object，天界页的 `voidWorld.foes.map` 与 `expeditionForecastFoes` 在渲染 /
 * 预估时抛错。本文件把「虚界缺哪一块」交给固定种子：合法生成世界、缺 id /
 * 名字 / 敌池 / 路线 / 界主 / 规则、数值坏、整块非对象，以及「在途虚界远征」
 * 两条分支。断言：
 *
 * ```text
 *   形状不全一律作废（null），消费侧读不到半截世界；
 *   合法生成的虚界不误伤，预估不抛；
 *   虚界被作废时，世界都没了，在途的虚界远征也一并作废。
 * ```
 *
 * 合法输入取自**真生成器** `generateCandidate(VOID_WORLD_SEEDS[*])`，不手写一份
 * 「看起来合法」的世界；坏形状则从同一份合法世界逐字段破坏，保证只差这一处。
 *
 * ## 旧实现为什么红
 *
 * `stores/endgame.ts` 从前只把 `voidWorld` 过 `asObjectOrNull`：`{}` / 缺 foes /
 * 缺 routes 的值全部保留。属性要求「坏虚界修成 null 且 `resolveWorld("void")`
 * 读不到」——随机输入里只要出现任一坏形状，旧实现当场点名。
 */
import { describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import type { CelestialWorldDef } from "@/types";
import { useEndgameStore } from "@/stores/endgame";
import { resolveWorld, expeditionForecastFoes } from "@/core/expedition";
import { VOID_WORLD_SEEDS } from "@/data/voidWorldSeeds";
import { generateCandidate } from "@/core/worldGen";
import { assertProperty, int, pick } from "@/test/propertyHarness";

const SEEDS = VOID_WORLD_SEEDS.map((entry) => entry[0]);

interface VoidCase {
  raw: unknown;
  /** 这份输入是否应当修形后保留 */
  valid: boolean;
  /** 是否同时挂着一条虚界在途远征 */
  withRun: boolean;
}

function generatedWorld(rng: () => number): CelestialWorldDef {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const world = generateCandidate(pick(rng, SEEDS));
    if (world) return world;
  }
  throw new Error("虚界种子池里连续 8 个种子都生成不出世界 —— 池子坏了，先查 worldGen");
}

/** 从一份合法世界上破坏一处；返回值按公开修形口径不合法 */
function corruptWorld(rng: () => number, base: CelestialWorldDef): unknown {
  switch (int(rng, 0, 15)) {
    case 0:
      return null;
    case 1:
      return "void";
    case 2:
      return [];
    case 3:
      return {};
    case 4:
      return { ...base, id: "not-void" };
    case 5:
      return { ...base, name: "" };
    case 6:
      return { ...base, name: 42 };
    case 7:
      return { ...base, anchorTier: Number.NaN };
    case 8:
      return { ...base, fights: 0 };
    case 9:
      return { ...base, ruleText: [] };
    case 10:
      return { ...base, rules: [] };
    case 11:
      return { ...base, foes: [] };
    case 12:
      return { ...base, foes: [{}] };
    case 13:
      return { ...base, guardian: { name: "残界之主" } };
    case 14:
      return { ...base, routes: base.routes.slice(0, 2) };
    default:
      return {
        ...base,
        // 路线节点缺敌源 —— 页面读 node.foe.name 时会取到 undefined
        routes: base.routes.map((row, i) =>
          i === 0 ? [{ ...row[0]!, foe: undefined }, row[1]!] : row,
        ),
      };
  }
}

function genVoidCase(rng: () => number): VoidCase {
  const withRun = rng() < 0.6;
  if (rng() < 0.4) return { raw: generatedWorld(rng), valid: true, withRun };
  return { raw: corruptWorld(rng, generatedWorld(rng)), valid: false, withRun };
}

function shrink(input: VoidCase, stillFails: (candidate: VoidCase) => boolean): VoidCase[] {
  const candidates: VoidCase[] = [
    { raw: null, valid: false, withRun: input.withRun },
    { raw: {}, valid: false, withRun: input.withRun },
    { raw: input.raw, valid: input.valid, withRun: false },
    { raw: input.raw, valid: input.valid, withRun: true },
  ];
  return candidates.filter((candidate) => stillFails(candidate));
}

function voidRun() {
  return {
    worldId: "void",
    pactId: null,
    gateId: null,
    layer: 0,
    bonus: 0,
    rows: [],
    carriedHpPct: 1,
    totalRounds: 0,
    winStacks: 0,
    starFavor: 1,
  };
}

describe("虚界修形 · 坏形状一律作废，消费侧读不到半截世界", () => {
  it("F38 · 任意 voidWorld 形状：坏的置 null、好的保留，在途虚界远征同步作废", () => {
    let sawValid = false;
    let sawBad = false;
    let sawBadRun = false;
    expect(() =>
      assertProperty<VoidCase>({
        name: "endgame.sanitize voidWorld 修形",
        seed: 0x38f38,
        runs: 56,
        gen: genVoidCase,
        shrink,
        check: (input) => {
          if (input.valid) sawValid = true;
          else {
            sawBad = true;
            if (input.withRun) sawBadRun = true;
          }

          setActivePinia(createPinia());
          const endgame = useEndgameStore();
          endgame.voidWorld = input.raw as CelestialWorldDef;
          endgame.worldRun = input.withRun ? (voidRun() as never) : null;

          try {
            endgame.sanitize();
          } catch (e) {
            return `sanitize 对坏虚界抛错 —— ${(e as Error).message}`;
          }

          if (input.valid) {
            if (!endgame.voidWorld) {
              return "合法生成的虚界被修形误删 —— 天界页会回到「虚门待窥」";
            }
            const world = resolveWorld("void");
            if (!world) return "合法虚界在修形后仍读不到";
            try {
              expeditionForecastFoes(world);
            } catch (e) {
              return `合法虚界的远征预估抛错 —— ${(e as Error).message}`;
            }
            if (input.withRun && !endgame.worldRun) {
              return "合法虚界仍在，在途远征却被作废";
            }
            return null;
          }

          if (endgame.voidWorld !== null) {
            return `坏虚界没有被置 null（${JSON.stringify(endgame.voidWorld)}）—— 会把半截世界交给页面`;
          }
          if (resolveWorld("void") !== undefined) {
            return "消费侧 resolveWorld('void') 仍读得到一个半截世界";
          }
          if (input.withRun && endgame.worldRun !== null) {
            return "虚界已被作废，在途的虚界远征却还留着 —— 它会对着不存在的层 / 敌源继续算";
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawValid, "随机输入没有一次合法虚界 —— 修形是否误删没有被验证").toBe(true);
    expect(sawBad, "随机输入没有一次坏虚界 —— F38 的修形分支会空转").toBe(true);
    expect(sawBadRun, "随机输入没有一次「坏虚界 + 在途远征」—— 连带作废没有被验证").toBe(true);
  });
});
