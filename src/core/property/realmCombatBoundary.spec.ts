/**
 * 边界与 NaN · 越界输入不许被静默钳成一个「看起来正常」的答案。
 *
 * ## 两个历史缺陷
 *
 * ① `c1a54d1f`「sampleWinRate 取样数超表长越界」(RIL bug-hunt F3)
 *    `table[Math.min(samples, wins)]` 里表只有 4 档,一旦 `samples ≥ 4` 且全胜,
 *    索引正好等于表长,取到 `undefined` → 非空断言吃掉 → **NaN**,
 *    再顺着离线收益 / 远征结算一路传出去。
 *
 * ② `46fe12d1`「到了大道尽头就别说还有下一境」(6 处同族)
 *    `realmDef(major + 1)` 与 `SUB_NAMES[sub]` 两头都 `Math.min` 到边界:
 *    末境上 `major + 1` 不报错、悄悄回绕成末境自己,`nextSub = 0` 拼成
 *    「混沌道祖·一层」。玩家已在圆满,界面却写着「下一境 一层」。
 *
 * 属性一:samples 取到 4~20、且每场都赢时,胜率仍是有限数且在 [0,1]。
 * 属性二:枚举所有 (major, sub),末境圆满的 targetLabel 必须是 null;
 * 未到顶时必须是可读的下一境(不能提前说尽头)。
 */
import { expect, beforeEach, describe, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import type { CombatantSnap } from "@/types";
import { gn } from "@/utils/gnum";
import { mulberry32, RandomService } from "@/utils/random";
import { enemyDef } from "@/data/enemies";
import { MAX_MAJOR } from "@/data/realms";
import { SUB_LEVELS } from "@/data/constants";
import { makeEnemySnap, sampleWinRate } from "../combat";
import { breakthroughInfo } from "../breakthrough";
import { usePlayerStore } from "@/stores/player";
import { assertProperty, int, shrinkNumbers } from "@/test/propertyHarness";

function seeded(seed = 1): RandomService {
  return new RandomService(mulberry32(seed));
}

function playerSnap(power: number): CombatantSnap {
  return {
    name: "边界探针",
    icon: "user",
    isPlayer: true,
    attack: gn(30 * power),
    defense: gn(15 * power),
    maxHp: gn(400 * power),
    speed: 1,
    mods: {},
    skills: [{ name: "试剑", mult: 1.6, rate: 0.25 }],
  };
}

describe("战斗取样 · 档位索引不许越界成 NaN", () => {
  it("samples=4..20 且全胜时,胜率仍有限且落在 [0,1](旧实现:NaN)", () => {
    const wolf = enemyDef("e_wolf")!;
    expect(() =>
      assertProperty<{ samples: number; seed: number }>({
        name: "sampleWinRate 取样数越界",
        runs: 40,
        gen: (rng) => ({ samples: int(rng, 4, 20), seed: int(rng, 1, 1_000_000) }),
        check: ({ samples, seed }) => {
          const rate = sampleWinRate(
            playerSnap(1000),
            makeEnemySnap(wolf, 1, 1),
            seeded(seed),
            samples,
          );
          if (!Number.isFinite(rate)) {
            return `samples=${samples} 时胜率是 ${rate} —— 档位索引越界,NaN 会一路传进离线/远征结算`;
          }
          if (rate < 0 || rate > 1) {
            return `samples=${samples} 时胜率 ${rate} 落在 [0,1] 之外`;
          }
          return null;
        },
        shrink: (input, stillFails) => shrinkNumbers(input, ["samples", "seed"], stillFails),
      }),
    ).not.toThrow();
  });
});

describe("突破边界 · 到顶就没有下一境", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("枚举所有 (major, sub):末境圆满 targetLabel 为 null,其余非空(旧实现被钳成末境一层)", () => {
    expect(() =>
      assertProperty<{ major: number; sub: number }>({
        name: "breakthroughInfo 末境没有下一境",
        runs: (MAX_MAJOR + 1) * SUB_LEVELS,
        gen: (() => {
          let i = 0;
          return () => {
            const major = Math.floor(i / SUB_LEVELS) % (MAX_MAJOR + 1);
            const sub = i % SUB_LEVELS;
            i += 1;
            return { major, sub };
          };
        })(),
        check: ({ major, sub }) => {
          setActivePinia(createPinia());
          const player = usePlayerStore();
          player.major = major;
          player.sub = sub;
          const atMax = major === MAX_MAJOR && sub === SUB_LEVELS - 1;
          const info = breakthroughInfo();
          if (atMax) {
            if (info.targetLabel !== null) {
              return (
                `末境圆满却给出下一境「${info.targetLabel}」—— ` +
                `旧实现把 major+1 静默钳回末境,再拼成「末境·一层」`
              );
            }
            if (info.ready) return `末境圆满仍认为可突破`;
            return null;
          }
          if (info.targetLabel === null) {
            return `境 ${major}·${sub} 未到顶,却提前说没有下一境`;
          }
          return null;
        },
        shrink: (input, stillFails) => shrinkNumbers(input, ["major", "sub"], stillFails),
      }),
    ).not.toThrow();
  });

  it("判定「到顶」本身与 major/sub 的合法边界一致(不许 NaN 绕过)", () => {
    setActivePinia(createPinia());
    const player = usePlayerStore();
    player.major = MAX_MAJOR;
    player.sub = SUB_LEVELS - 1;
    expect(player.atMaxRealm, "末境圆满没有被判成 atMaxRealm").toBe(true);
    player.sub = SUB_LEVELS - 2;
    expect(player.atMaxRealm, "末境倒数第二层被误判成 atMaxRealm").toBe(false);
  });
});
