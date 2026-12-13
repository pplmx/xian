/**
 * 战斗规则的两处「两本账」修复。
 *
 * ## 闪避上限（commit 08dbce3f）
 *
 * 同一个「闪避」概念在两处各算一遍：
 *
 * ```text
 * src/core/combat.ts             Math.max(0, dodgeRate - accuracy)      ← 无上限
 * packages/engine/src/combat.ts  Math.min(0.95, dodgeRate - accuracy)   ← 封顶 95%
 * ```

 * 玩家实际走宿主那一条，于是「堆闪避」在两条路上结论不同：宿主给 100% 落空，
 * 库只给 95%。修复把宿主侧也封到 0.95 —— 留 5% 窗口，堆闪避是强路，不是无敌路。
 *
 * 属性把闪避堆到 500%、敌方命中 0：**必须有攻击打中**。
 * 旧实现里敌方一次都打不中（`hitsLanded === 0`）。
 *
 * ## 先手判定（commit 86a30bc7）
 *
 * 旧写法 `pSpeed = 1 + modOf(pEff.mods, "speed")`、`eSpeed = eEff.speed` ——
 * 玩家侧是「词条倍率（基准 1）」、敌人侧是「速度绝对值」。敌人身上的 speed
 * **词条**（追风契「敌方速度 +20%」）从来没进过先手判定。
 * 修复后两侧同一个口径：`基础速度 × (1 + speed 词条)`。
 *
 * 属性给两侧同一基础速度 1、随机词条 p/e：先手应恰好是 `p >= e`。
 * 旧实现里玩家侧 `1 + p` 恒 ≥ 敌人侧 1（p ≥ 0 时），于是敌人词条再高也先手。
 */
import { expect, describe, it } from "vite-plus/test";
import type { CombatantSnap } from "@/types";
import { gn, toNum } from "@/utils/gnum";
import { mulberry32, RandomService } from "@/utils/random";
import { resolveCombat } from "../combat";
import { assertProperty, float, int } from "@/test/propertyHarness";

function snap(partial: Partial<CombatantSnap> & Pick<CombatantSnap, "isPlayer">): CombatantSnap {
  return {
    name: partial.isPlayer ? "试招道人" : "试招傀影",
    icon: "user",
    attack: gn(30),
    defense: gn(15),
    maxHp: gn(400),
    speed: 1,
    mods: {},
    skills: [],
    ...partial,
  };
}

interface DodgeBatch {
  dodgeRate: number;
  seed: number;
}

describe("闪避封顶 · 95% 的窗口不许被堆穿", () => {
  it("闪避 500%、敌方命中 0 时，仍必须有攻击打中（旧实现：一次不中）", () => {
    expect(() =>
      assertProperty<DodgeBatch>({
        name: "宿主侧闪避封顶在 95%",
        runs: 20,
        gen: (rng) => ({
          dodgeRate: float(rng, 1, 8),
          seed: int(rng, 1, 2 ** 31 - 1),
        }),
        check: ({ dodgeRate, seed }) => {
          let hits = 0;
          let misses = 0;
          for (let i = 0; i < 8; i += 1) {
            const player = snap({
              isPlayer: true,
              attack: gn(10),
              defense: gn(5000),
              maxHp: gn(1e6),
              speed: 1,
              mods: { dodgeRate },
            });
            const enemy = snap({
              isPlayer: false,
              attack: gn(300),
              defense: gn(1e6),
              maxHp: gn(1e6),
              speed: 0.5,
              mods: { accuracy: 0 },
            });
            const result = resolveCombat(
              player,
              enemy,
              new RandomService(mulberry32((seed + i * 3571) >>> 0)),
            );
            hits += result.stats!.enemy.hitsLanded;
            misses += result.stats!.enemy.missedHits;
          }
          if (hits + misses < 100) {
            return `敌方出手次数只有 ${hits + misses} —— 判据空转`;
          }
          if (misses === 0) return "一次都没闪掉 —— 闪避根本没有生效";
          if (hits === 0) {
            return (
              `闪避 ${(dodgeRate * 100).toFixed(0)}%、命中 0 时敌方 ${misses} 次出手全部落空 —— ` +
              "宿主侧没有 95% 上限，堆闪避等于无敌"
            );
          }
          return null;
        },
      }),
    ).not.toThrow();
  });
});

interface SpeedCase {
  playerSpeedMod: number;
  enemySpeedMod: number;
  seed: number;
}

describe("先手判定 · 两侧同一把尺", () => {
  it("同基础速度下，先手恰好是速度词条更高的一方（旧实现：敌人词条不参与）", () => {
    expect(() =>
      assertProperty<SpeedCase>({
        name: "先手判定比较双方的基础速度×词条",
        runs: 60,
        gen: (rng) => ({
          playerSpeedMod: float(rng, -0.5, 1.5),
          enemySpeedMod: float(rng, -0.5, 1.5),
          seed: int(rng, 1, 2 ** 31 - 1),
        }),
        check: ({ playerSpeedMod, enemySpeedMod, seed }) => {
          const player = snap({
            isPlayer: true,
            attack: gn(100),
            defense: gn(100),
            maxHp: gn(5000),
            speed: 1,
            mods: { speed: playerSpeedMod },
          });
          const enemy = snap({
            isPlayer: false,
            attack: gn(50),
            defense: gn(50),
            maxHp: gn(5000),
            speed: 1,
            mods: { speed: enemySpeedMod },
          });
          const result = resolveCombat(player, enemy, new RandomService(mulberry32(seed)));
          const p = result.firstMove;
          if (!p) return "战果没有带出先手判定 —— 判据空转";
          const want = playerSpeedMod >= enemySpeedMod;
          if (p.playerFirst !== want) {
            return (
              `玩家速度词条 ${playerSpeedMod.toFixed(3)}、敌方 ${enemySpeedMod.toFixed(3)}，` +
              `先手却是 ${p.playerFirst ? "玩家" : "敌方"}（按同一口径应为 ${want ? "玩家" : "敌方"}）`
            );
          }
          // 读出的两个速度也得同源：基础 1 × (1 + 词条)
          if (Math.abs(toNum(gn(p.playerSpeed)) - (1 + playerSpeedMod)) > 1e-9) {
            return `玩家速度读数 ${p.playerSpeed} 与 1+${playerSpeedMod} 不一致`;
          }
          if (Math.abs(toNum(gn(p.enemySpeed)) - (1 + enemySpeedMod)) > 1e-9) {
            return `敌方速度读数 ${p.enemySpeed} 与 1+${enemySpeedMod} 不一致`;
          }
          return null;
        },
      }),
    ).not.toThrow();
  });
});
