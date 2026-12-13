/**
 * 组合技的触发条件 —— 两条「规则读了像没读」的修复。
 *
 * ## 玄罡反震（commit 0f235eed）
 *
 * 旧实现只在 `isZero(target.shield)` —— **护盾恰好被打光的那一刹那**触发。
 * 罡盾流只有 `shieldOnStart 0.4` 一层盾、打光不再生，而能打光它的多是单段高伤：
 * 「盾破」那一刻往往就是败局已定。实测五界增益 0/0/0/-3/-13，一个正增益都没有。
 *
 * 修复后「护盾每挡住一次伤害就震」：盾还在时就能换到伤害。
 * 属性构造一个**盾永远打不穿**的战斗：只要本场有伤害被盾吸收，就必须出现「玄罡反震」。
 * 旧实现里这种战斗一次都不会触发。
 *
 * ## 锋连诀（commit d6f62d55）
 *
 * 旧条件三重：会心 + `selfPct > 0.9` + 每场一次。那个「> 0.9」意味着只要挨超过
 * 一成伤害就永远触发不了，而战斗第一回合就会掉血 —— 它只在开局头一两回合有窗口。
 * 修复去掉满血限制（保留会心与每场一次）。
 *
 * 属性找「第一次会心发生在已掉血之后」的战斗：这种战斗里锋连诀必须接上。
 * 旧实现里第一次会心就是唯一一次会心窗口，而它已不在满血，故永远不会触发。
 */
import { expect, describe, it } from "vite-plus/test";
import type { CombatantSnap } from "@/types";
import { gn, toNum } from "@/utils/gnum";
import { mulberry32, RandomService } from "@/utils/random";
import { resolveCombat } from "../combat";
import { assertProperty, float, int } from "@/test/propertyHarness";

const SHIELD_CAP = 0.5;
const SHIELD_ON_START = 0.4;

function snap(partial: Partial<CombatantSnap> & Pick<CombatantSnap, "isPlayer">): CombatantSnap {
  return {
    name: partial.isPlayer ? "罡盾道人" : "试招木桩",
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

interface ShieldCase {
  maxHp: number;
  playerAttack: number;
  enemyAttack: number;
  seed: number;
}

describe("玄罡反震 · 盾挡住一次就该震一次", () => {
  it("盾从未被打穿、但确实吸收了伤害时，战报必须出现反震（旧实现：0 次）", () => {
    expect(() =>
      assertProperty<ShieldCase>({
        name: "玄罡反震在护盾吸收伤害时触发",
        runs: 40,
        gen: (rng) => ({
          maxHp: float(rng, 1e6, 2e6),
          playerAttack: float(rng, 5, 30),
          enemyAttack: float(rng, 100, 500),
          seed: int(rng, 1, 2 ** 31 - 1),
        }),
        check: ({ maxHp, playerAttack, enemyAttack, seed }) => {
          const player = snap({
            isPlayer: true,
            attack: gn(playerAttack),
            defense: gn(5000 + enemyAttack * 10),
            maxHp: gn(maxHp),
            speed: 1,
            mods: { shieldOnStart: SHIELD_ON_START },
            comboArt: "xuangang",
          });
          const enemy = snap({
            isPlayer: false,
            attack: gn(enemyAttack),
            defense: gn(10000),
            maxHp: gn(1e7),
            speed: 0.5,
          });
          const result = resolveCombat(player, enemy, new RandomService(mulberry32(seed)));
          const absorbed = toNum(result.stats!.player.shieldAbsorbed);
          const capacity = Math.min(SHIELD_ON_START, SHIELD_CAP) * maxHp;

          if (!(absorbed > 0)) {
            return `本场没有任何伤害被护盾吸收（吸收 ${absorbed}）—— 前提没建立`;
          }
          if (absorbed >= capacity) {
            return `护盾已被打穿（吸收 ${absorbed.toFixed(0)} ≥ 容量 ${capacity.toFixed(0)}）—— 前提没建立`;
          }
          const procs = result.log.filter((e) => e.text.includes("玄罡反震")).length;
          if (procs === 0) {
            return (
              `护盾吸收了 ${absorbed.toFixed(0)}（容量 ${capacity.toFixed(0)}，从未打穿），` +
              "却一次玄罡反震都没有 —— 盾挡住了也换不回伤害"
            );
          }
          return null;
        },
      }),
    ).not.toThrow();
  });
});

interface FenglianCase {
  playerAttack: number;
  enemyAttack: number;
  enemyMaxHp: number;
  seed: number;
}

describe("锋连诀 · 会心即接追击，不再看满血", () => {
  it("第一次会心发生在掉血之后时，也必须出现锋连诀（旧实现：满血限制把它挡死）", () => {
    expect(() =>
      assertProperty<FenglianCase>({
        name: "锋连诀在非满血会心时触发",
        runs: 30,
        gen: (rng) => ({
          playerAttack: float(rng, 100, 300),
          enemyAttack: float(rng, 2000, 4000),
          enemyMaxHp: float(rng, 20000, 50000),
          seed: int(rng, 1, 2 ** 31 - 1),
        }),
        check: ({ playerAttack, enemyAttack, enemyMaxHp, seed }) => {
          // 气血 = 敌方三到四击的量：第一击后掉到 90% 以下，但不至于当场被打死
          const playerMaxHp = enemyAttack * 3.5;
          let premise = 0;
          for (let i = 0; i < 6; i += 1) {
            const player = snap({
              isPlayer: true,
              attack: gn(playerAttack),
              defense: gn(0),
              maxHp: gn(playerMaxHp),
              speed: 0.8,
              mods: { critRate: 0.95, critDamage: 0.5 },
              comboArt: "fenglian",
            });
            const enemy = snap({
              isPlayer: false,
              attack: gn(enemyAttack),
              defense: gn(150),
              maxHp: gn(enemyMaxHp),
              speed: 1.2,
            });
            const result = resolveCombat(
              player,
              enemy,
              new RandomService(mulberry32((seed + i * 6151) >>> 0)),
            );
            // 第一次玩家会心：此前没有会心，故旧实现的 comboUses 必然仍是 0
            const firstCrit = result.log.find((e) => e.t === "crit" && e.side === "p");
            if (!firstCrit) continue;
            // 掉血之后才会心、且对手没被这一击打死 —— 旧实现在这里永远不触发
            if (firstCrit.php >= 0.9 || firstCrit.ehp <= 0) continue;
            premise += 1;
            const procs = result.log.filter((e) => e.text.includes("锋连诀")).length;
            if (procs === 0) {
              return (
                `第一次会心发生在气血 ${(firstCrit.php * 100).toFixed(1)}%（非满血），` +
                `对手还剩 ${(firstCrit.ehp * 100).toFixed(1)}% 气血，却没有接上锋连诀`
              );
            }
          }
          if (premise === 0) {
            return "一批战斗里没有「掉血后会心且对手存活」的场景 —— 判据失去判别力";
          }
          return null;
        },
      }),
    ).not.toThrow();
  });
});
