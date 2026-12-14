/**
 * 虚界与在途远征 · 消费侧真正读到的形状才算数（F73 / F74 属性化）
 *
 * ## 历史缺陷（commit a7362ad1 的 F71–F74 一批）
 *
 * - **F73** `stores/endgame.ts` 的 `sanitizeVoidWorld` 从前只验 `foes[].name`：
 *   `foes:[{name:"虚影"}]` 这类最小虚界能过修形，随后天界页远征预估与进层在
 *   `worldFoeSnap` / `previewFight` 的 `shape.skills.map` 抛
 *   `Cannot read properties of undefined (reading 'map')`。修法：按消费侧真正读到的
 *   `WorldFoeShape` 全形逐只验证（含 guardian / routes 每节点 / rules 里参与乘法的
 *   数值），任一只读不出来就把整块世界作废（`voidWorld=null`），界面回「虚门待窥」。
 * - **F74** 同文件 `worldRun` 修形用 `{...run}` 原样透传 `sealedMods`：
 *   `sealedMods.attackPct={"toString":null}` 过修形，fate 玩家点下一步时
 *   `chooseRouteNode → fightStep → runSnap → stackedMods` 用对象做乘法，当场抛
 *   `Cannot convert object to primitive value`；字符串/对象值还会退化成 NaN 词条。
 *   修法：新增 `sanitizeStatMods`，只留「有限数字」的键；整块没有可读词条就丢字段。
 *
 * ## 旧实现为什么红
 *
 * ```text
 *   F73  随机破坏 `foes[0].skills` / `atkR` / `mods` / `routes[i][j]` 任一处，
 *        旧浅层修形都会留下半截世界 → 本文件对每只敌调 `worldFoeSnap`，
 *        第一条（skills 缺失）就抛 reading 'map'，当场红。
 *   F74  `sealedMods.attackPct` 写成对象 → 旧实现原样留着，`runSnap → stackedMods`
 *        用对象做乘法抛 ToPrimitive；即使不抛，非有限值也会让词条变 NaN。
 *        本文件既断言「修形后的词条值全是有限数字」，也真调 `chooseRouteNode(0)`
 *        走同一条消费链。
 * ```
 *
 * ## 口径
 *
 * 虚界的合法输入取自**真数据** `CELESTIAL_WORLDS[0]`（深拷贝后把 id 改成 "void"），
 * 不手写一份「看起来合法」的世界；坏形状则从同一份真世界逐路径破坏，保证只差这一处。
 * 世界作废时，在途的虚界远征必须一并作废 —— 层与敌源都是对着不存在的世界算的。
 * 失败时装置给出种子与最小反例。
 */
import { describe, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { useEndgameStore } from "@/stores/endgame";
import { chooseRouteNode, expeditionForecastFoes } from "@/core/expedition";
import { worldFoeSnap } from "@/core/gauntlet";
import { stackedMods } from "@/core/daoDepth";
import { CELESTIAL_WORLDS } from "@/data/endgame";
import { gn } from "@/utils/gnum";
import type { CelestialWorldDef, WorldRunState } from "@/types";
import { assertProperty, int, pick } from "@/test/propertyHarness";

const BASE_WORLD = CELESTIAL_WORLDS[0]!.id;

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

const BAD_VALUES: readonly unknown[] = [
  undefined,
  null,
  5,
  "",
  "x",
  {},
  [],
  [{ name: "虚影" }],
  Number.NaN,
  Number.POSITIVE_INFINITY,
  -1,
  { toString: null },
];

/** 从真世界某条路径往外破坏一层 —— 每次只改一处，坏形状与合法世界只差这一点 */
function corrupt(rng: () => number, world: Record<string, unknown>): void {
  const path = int(rng, 0, 12);
  const bad = pick(rng, BAD_VALUES);
  const foes = world.foes as Record<string, unknown>[];
  const guardian = world.guardian as Record<string, unknown>;
  const routes = world.routes as Record<string, unknown>[][];
  switch (path) {
    case 0:
      foes[0]!.skills = bad;
      break;
    case 1:
      foes[0]!.atkR = bad;
      break;
    case 2:
      foes[0]!.icon = bad;
      break;
    case 3:
      foes[0]!.mods = bad;
      break;
    case 4:
      foes[0]!.name = bad;
      break;
    case 5:
      guardian.skills = bad;
      break;
    case 6:
      routes[0]![0]!.foe = bad;
      break;
    case 7:
      routes[1]![1]!.bonus = bad;
      break;
    case 8:
      routes[2] = bad as never;
      break;
    case 9:
      world.rules = bad;
      break;
    case 10:
      world.ruleText = bad;
      break;
    case 11:
      world.fights = bad;
      break;
    default:
      world.name = bad;
      break;
  }
}

interface WorldCase {
  world: unknown;
}

function genWorld(rng: () => number): WorldCase {
  const roll = rng();
  if (roll < 0.12) return { world: pick(rng, [null, "x", [], {}, 5]) };
  const world = clone(CELESTIAL_WORLDS[0]!) as unknown as Record<string, unknown>;
  world.id = "void";
  if (rng() < 0.25) return { world }; // 合法虚界：修形必须原样留下
  const times = int(rng, 1, 3);
  for (let i = 0; i < times; i += 1) corrupt(rng, world);
  return { world };
}

interface SealedCase {
  sealed: unknown;
  worldId: string;
}

const SEALED_BAD: readonly unknown[] = [
  { attackPct: { toString: null } },
  { attackPct: "0.1" },
  { attackPct: Number.NaN },
  { attackPct: Number.POSITIVE_INFINITY },
  { attackPct: 0.1, defensePct: {} },
  { attackPct: {} },
  "x",
  null,
  [],
  5,
  {},
];

function genSealed(rng: () => number): SealedCase {
  const sealed =
    rng() < 0.3
      ? pick(rng, [{ attackPct: 0.1 }, { attackPct: -0.25, defensePct: 0.12 }, { critRate: 0.2 }])
      : pick(rng, SEALED_BAD);
  return { sealed, worldId: BASE_WORLD };
}

function validRun(worldId: string, sealed: unknown): WorldRunState {
  return {
    worldId,
    pactId: null,
    gateId: null,
    layer: 0,
    bonus: 0,
    rows: [],
    carriedHpPct: 1,
    totalRounds: 0,
    winStacks: 0,
    starFavor: 1,
    sealedMods: sealed as never,
  } as WorldRunState;
}

const REF = { attack: gn(1), defense: gn(1), maxHp: gn(1) };

function assertFoeConsumable(shape: unknown): string | null {
  if (!shape || typeof shape !== "object" || Array.isArray(shape)) return "敌形不是对象";
  const foe = shape as Record<string, unknown>;
  if (typeof foe.name !== "string" || !foe.name) return "敌形 name 不是非空字符串";
  if (typeof foe.icon !== "string") return "敌形 icon 不是字符串";
  for (const key of ["atkR", "defR", "hpR", "speed"] as const) {
    const value = foe[key];
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
      return `敌形 ${key}=${String(value)} 不是有限非负数`;
    }
  }
  if (!Array.isArray(foe.skills)) return "敌形 skills 不是数组";
  for (const rawSkill of foe.skills) {
    const skill = rawSkill as Record<string, unknown>;
    if (typeof skill.name !== "string") return "敌形 skills[].name 不是字符串";
    for (const key of ["mult", "rate"] as const) {
      const value = skill[key];
      if (typeof value !== "number" || !Number.isFinite(value)) {
        return `敌形 skills[].${key}=${String(value)} 不是有限数`;
      }
    }
  }
  if (foe.mods !== undefined) {
    if (!foe.mods || typeof foe.mods !== "object" || Array.isArray(foe.mods)) {
      return "敌形 mods 不是对象";
    }
    for (const [key, value] of Object.entries(foe.mods as Record<string, unknown>)) {
      if (typeof value !== "number" || !Number.isFinite(value)) {
        return `敌形 mods.${key}=${String(value)} 不是有限数`;
      }
    }
  }
  try {
    worldFoeSnap(shape as never, REF as never);
  } catch (e) {
    return `worldFoeSnap 抛错 —— ${(e as Error).message}`;
  }
  return null;
}

/** F73 收缩：先试固定 null / 最小虚界，再回溯到「真世界只坏一处」 */
function shrinkWorld(input: WorldCase, stillFails: (candidate: WorldCase) => boolean): WorldCase[] {
  const base = clone(CELESTIAL_WORLDS[0]!) as unknown as Record<string, unknown>;
  base.id = "void";
  const noSkills = clone(base);
  ((noSkills.foes as Record<string, unknown>[])[0] as Record<string, unknown>).skills = undefined;
  return [
    { world: null },
    { world: { id: "void", name: "虚界" } },
    { world: noSkills },
    { world: input.world },
  ].filter(stillFails);
}

/** F74 收缩：只留一个对象词条 */
function shrinkSealed(
  input: SealedCase,
  stillFails: (candidate: SealedCase) => boolean,
): SealedCase[] {
  return [
    { sealed: undefined, worldId: input.worldId },
    { sealed: {}, worldId: input.worldId },
    { sealed: { attackPct: { toString: null } }, worldId: input.worldId },
    { sealed: { attackPct: Number.NaN }, worldId: input.worldId },
    { sealed: input.sealed, worldId: input.worldId },
  ].filter(stillFails);
}

describe("虚界与在途远征 · 修形后消费不崩", () => {
  it("F73 · 任意虚界坏形：要么整块作废并作废在途远征，要么每只敌都可消费", () => {
    let sawRetained = false;
    let sawDropped = false;
    expect(() =>
      assertProperty<WorldCase>({
        name: "endgame.sanitize 虚界敌形全验证",
        seed: 0x73f73,
        runs: 40,
        gen: genWorld,
        shrink: shrinkWorld,
        check: ({ world: raw }) => {
          resetPinia();
          const endgame = useEndgameStore();
          endgame.voidWorld = raw as never;
          endgame.worldRun = validRun("void", undefined);
          try {
            endgame.sanitize();
          } catch (e) {
            return `endgame.sanitize 对坏虚界抛错 —— ${(e as Error).message}`;
          }

          const world = endgame.voidWorld as CelestialWorldDef | null;
          if (world === null) {
            sawDropped = true;
            if (endgame.worldRun !== null) {
              return "虚界已作废，但 worldId='void' 的在途远征还留着";
            }
            return null;
          }
          sawRetained = true;
          if (world.id !== "void") return `留下的虚界 id=${String(world.id)}`;
          if (typeof world.name !== "string" || !world.name) return "虚界 name 不是非空字符串";
          if (!world.rules || typeof world.rules !== "object" || Array.isArray(world.rules)) {
            return "虚界 rules 不是对象";
          }
          if (
            !Array.isArray(world.ruleText) ||
            world.ruleText.length === 0 ||
            world.ruleText.some((line) => typeof line !== "string")
          ) {
            return "虚界 ruleText 不是非空字符串数组";
          }
          if (!Array.isArray(world.foes) || world.foes.length === 0) return "虚界 foes 为空";
          if (!Array.isArray(world.routes) || world.routes.length !== 3) {
            return "虚界 routes 不是三层";
          }
          for (const row of world.routes) {
            if (!Array.isArray(row) || row.length < 2) return "虚界 routes 某层不足两个节点";
            for (const node of row.slice(0, 2)) {
              if (!Number.isFinite(node.bonus)) return "路线节点 bonus 不是有限数";
              if (node.rules !== undefined) {
                if (!node.rules || typeof node.rules !== "object" || Array.isArray(node.rules)) {
                  return "路线节点 rules 不是对象";
                }
              }
              const problem = assertFoeConsumable(node.foe);
              if (problem) return `路线节点：${problem}`;
            }
          }
          try {
            const shapes = expeditionForecastFoes(world);
            for (const shape of shapes) {
              const problem = assertFoeConsumable(shape);
              if (problem) return `远征预估敌源：${problem}`;
            }
          } catch (e) {
            return `expeditionForecastFoes 抛错 —— ${(e as Error).message}`;
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawRetained, "随机输入没走到「合法虚界被留下」—— 修形可能把好世界也作废").toBe(true);
    expect(sawDropped, "随机输入没走到「坏虚界整块作废」—— F73 的分支会空转").toBe(true);
  });

  it("F74 · 任意 sealedMods 坏形：只留有限数字词条，下一步战斗不抛", () => {
    let sawBomb = false;
    let sawRetainedRun = false;
    expect(() =>
      assertProperty<SealedCase>({
        name: "endgame.sanitize sealedMods 词条",
        seed: 0x74f74,
        runs: 40,
        gen: genSealed,
        shrink: shrinkSealed,
        check: ({ sealed, worldId }) => {
          if (sealed && typeof sealed === "object" && !Array.isArray(sealed)) {
            if (
              Object.values(sealed as Record<string, unknown>).some(
                (v) => v !== null && typeof v === "object",
              )
            ) {
              sawBomb = true;
            }
          }
          resetPinia();
          const endgame = useEndgameStore();
          endgame.daoPath = "fate";
          endgame.worldRun = validRun(worldId, sealed);
          try {
            endgame.sanitize();
          } catch (e) {
            return `endgame.sanitize 对坏 sealedMods 抛错 —— ${(e as Error).message}`;
          }
          const run = endgame.worldRun;
          if (!run) return "合法天界的在途远征被修形丢了";
          sawRetainedRun = true;
          const fixed = run.sealedMods;
          if (fixed !== undefined) {
            if (!fixed || typeof fixed !== "object" || Array.isArray(fixed)) {
              return "修形后 sealedMods 不是对象";
            }
            for (const [key, value] of Object.entries(fixed)) {
              if (typeof value !== "number" || !Number.isFinite(value)) {
                return `sealedMods.${key}=${String(value)} 不是有限数`;
              }
            }
            try {
              const stacked = stackedMods({}, fixed, 1);
              for (const [key, value] of Object.entries(stacked)) {
                if (!Number.isFinite(value)) return `stackedMods.${key}=${String(value)} 非有限`;
              }
            } catch (e) {
              return `stackedMods 抛错 —— ${(e as Error).message}`;
            }
          }
          try {
            chooseRouteNode(0);
          } catch (e) {
            return `chooseRouteNode(0) 抛错 —— ${(e as Error).message}`;
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawBomb, "随机输入没走到对象词条 —— F74 的 ToPrimitive 分支会空转").toBe(true);
    expect(sawRetainedRun, "随机输入没有一次保留在途远征 —— 消费链没被走到").toBe(true);
  });
});
