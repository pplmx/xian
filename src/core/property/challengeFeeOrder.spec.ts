/**
 * 挑战书 —— 先校验世界，再扣道源。
 *
 * ## 历史缺陷（commit f830ee85）
 *
 * `undertakeChallenge` 原先先 `spendDaoSource(15)`、再 `celestialWorldDef(draft.worldId)`；
 * `worldId` 非法时静默扣 15 道源，既不结算也不回滚。修复把世界校验提前到扣费之前
 * （与远征「先校验后扣费」的范式一致）。
 *
 * 本属性用随机非法世界 id 反复立约：必须返回 null 且道源一枚不少。
 * 旧实现里每次都会少 15 枚 —— 玩家点错一次就白扔一笔不可再生资源。
 */
import { expect, describe, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { undertakeChallenge } from "@/core/challenge";
import { usePlayerStore } from "@/stores/player";
import { useEndgameStore } from "@/stores/endgame";
import { assertProperty, int } from "@/test/propertyHarness";

function celestialPlayer(): void {
  setActivePinia(createPinia());
  const player = usePlayerStore();
  player.initCharacter("挑战书探针", { roots: [] } as never);
  // 真仙期：endgameUnlocked() 要求 major >= 9
  for (let m = 0; m < 9; m += 1) {
    for (let s = 0; s < 9; s += 1) player.advanceRealm();
    player.advanceRealm();
  }
  useEndgameStore().chooseDao("sword");
}

interface BadWorldCase {
  worldId: string;
  stones: number;
}

describe("挑战书 · 非法世界不扣道源", () => {
  it("worldId 不存在时返回 null 且道源不变（旧实现：先扣 15 再失败）", () => {
    expect(() =>
      assertProperty<BadWorldCase>({
        name: "挑战书先校验世界再扣费",
        runs: 20,
        gen: (rng) => ({
          worldId: `missing_world_${int(rng, 0, 1e9)}`,
          stones: int(rng, 30, 10_000),
        }),
        check: ({ worldId, stones }) => {
          celestialPlayer();
          const endgame = useEndgameStore();
          endgame.addDaoSource(stones);
          const before = endgame.daoSource;
          const result = undertakeChallenge(
            { worldId, mutatorIds: [], pactId: null, name: "非法世界" },
            { ok: true, difficulty: "", viable: 0, reward: 45 },
          );
          if (result !== null) return `非法世界「${worldId}」仍返回了战果 —— 判据空转`;
          if (endgame.daoSource !== before) {
            return (
              `非法世界「${worldId}」扣了 ${before - endgame.daoSource} 道源 —— ` +
              "没有结算、也没有回滚"
            );
          }
          return null;
        },
      }),
    ).not.toThrow();
  });
});
