/**
 * 确定性种子 · 押道源的战斗卖的是「重打同一场」。
 *
 * ## 历史缺陷（commit ad9d3569）
 *
 * `challengeTrial` / `replayMark` / `rewriteMark` 的注释承诺
 * 「重打当年之战(同界同契同变数)」「还原当年那一局」,实现却喂共享 `rng` 单例 ——
 * 全局随机流被任何别的动作推进,同一场连打两次战报都不一样,承诺落空。
 * 修法是按「目标 id × 世号」派生固定种子(`seedOf`),同一场永远同一串数。
 *
 * 属性一:`seedOf` 对同一 (id, life) 恒同,且输出是合法 uint32;不同输入不撞。
 * 属性二:试炼连打两次,胜负 / 胜场 / 回合必须逐位相同 —— 旧实现第二局
 * 接着用被推进过的全局流,这三项会变。
 */
import { expect, beforeEach, describe, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { usePlayerStore } from "@/stores/player";
import { useEndgameStore } from "@/stores/endgame";
import { challengeTrial } from "../endgameService";
import { seedOf } from "../trialForecast";
import { TRIALS } from "@/data/endgame";
import { assertProperty, int, pick, shrinkNumbers } from "@/test/propertyHarness";

/** 一个真仙期的玩家 —— 试炼要跃过锚点层级 */
function celestialPlayer(): void {
  const player = usePlayerStore();
  player.initCharacter("确定性探针", { roots: [] } as never);
  for (let m = 0; m < 9; m += 1) {
    for (let s = 0; s < 9; s += 1) player.advanceRealm();
    player.advanceRealm();
  }
  const endgame = useEndgameStore();
  endgame.chooseDao("sword");
  endgame.addDaoSource(1_000_000);
}

describe("确定性种子 · 同一场永远同一串数", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("seedOf:同一 (目标 id, 世号) 恒同,且是 uint32;随机不同输入不撞", () => {
    const ids = ["qisha", "yixian", "tianjie", "lingxu", "wudao", ""];
    expect(() =>
      assertProperty<{ id: string; life: number; otherId: string; otherLife: number }>({
        name: "seedOf 确定性",
        runs: 80,
        gen: (rng) => ({
          id: pick(rng, ids) + String(int(rng, 0, 9)),
          life: int(rng, 0, 999),
          otherId: pick(rng, ids) + String(int(rng, 0, 9)),
          otherLife: int(rng, 0, 999),
        }),
        check: ({ id, life, otherId, otherLife }) => {
          const a = seedOf(id, life);
          const b = seedOf(id, life);
          if (a !== b) return `seedOf(${JSON.stringify(id)}, ${life}) 两次不同:${a} / ${b}`;
          if (!Number.isInteger(a) || a < 0 || a > 0xffffffff) {
            return `seedOf 输出不是 uint32:${a}`;
          }
          if (id !== otherId || life !== otherLife) {
            const other = seedOf(otherId, otherLife);
            if (other === a) {
              return `不同输入 (${JSON.stringify(id)},${life}) 与 (${JSON.stringify(otherId)},${otherLife}) 撞了同一个种子 ${a}`;
            }
          }
          return null;
        },
        shrink: (input, stillFails) => shrinkNumbers(input, ["life", "otherLife"], stillFails),
      }),
    ).not.toThrow();
  });

  it("试炼连打两次:胜负 / 胜场 / 回合逐位相同(旧实现:共享全局 rng,第二局会漂)", () => {
    expect(() =>
      assertProperty<{ trialIndex: number }>({
        name: "challengeTrial 同局可复现",
        runs: Math.min(6, TRIALS.length),
        gen: (() => {
          let i = 0;
          return () => ({ trialIndex: i++ % TRIALS.length });
        })(),
        check: ({ trialIndex }) => {
          setActivePinia(createPinia());
          celestialPlayer();
          const endgame = useEndgameStore();
          const trial = TRIALS[trialIndex]!;
          endgame.addDaoSource(1_000_000);
          const first = challengeTrial(trial.id);
          if (!first) return `${trial.name}:第一次挑战没有结果 —— 夹具无效`;
          endgame.addDaoSource(1_000_000);
          const second = challengeTrial(trial.id);
          if (!second) return `${trial.name}:第二次挑战没有结果 —— 夹具无效`;
          const a = {
            cleared: first.report.cleared,
            won: first.report.fightsWon,
            rounds: first.report.totalRounds,
          };
          const b = {
            cleared: second.report.cleared,
            won: second.report.fightsWon,
            rounds: second.report.totalRounds,
          };
          if (JSON.stringify(a) !== JSON.stringify(b)) {
            return (
              `${trial.name}:同一场连打两次结果不同 —— ` +
              `第一次 ${JSON.stringify(a)},第二次 ${JSON.stringify(b)};` +
              `押道源买的是「同界同契同变数」,随机流不该被别的动作推进`
            );
          }
          return null;
        },
        shrink: (input, stillFails) => shrinkNumbers(input, ["trialIndex"], stillFails),
      }),
    ).not.toThrow();
  });
});
