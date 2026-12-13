/**
 * 离线结算 · 已过期的 buff 不许补贴整段离线。
 *
 * ## 历史缺陷（commit f66fbc7f）
 *
 * 在线每 tick 会即时清算过期 buff；离线单次结算却直接读 `finalStats.mods` 拿产出，
 * 于是一颗**在结算时早已过期**的修炼加成会对整段离线全程生效。
 * 实测：过期聚灵（+50% 修速）挂进 buffs 后，60 秒离线修为 128.7，而无 buff 是 89.7。
 * 修复在 `settleOffline` 读产出之前先 `pruneBuffs(nowMs)`。
 *
 * 本属性随机化离线时长与 buff 的「陈旧程度」，两支各起一份 Pinia、共享同一枚 `now`：
 * 过期分支的修为增量必须与无 buff 分支逐位相同。旧实现下过期分支恒大于无 buff 分支。
 */
import { describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { useGameStore } from "@/stores/game";
import { usePlayerStore } from "@/stores/player";
import { useCultivationStore } from "@/stores/cultivation";
import { useUiStore } from "@/stores/ui";
import { settleOffline } from "../offline";
import { toNum } from "@/utils/gnum";
import { assertProperty, int } from "@/test/propertyHarness";

/** 一颗在结算时已过期的修炼 buff；`ageSec` 从挂上那一刻算起 */
function offlineExp(input: { now: number; gapSec: number; ageSec: number | null }): number {
  setActivePinia(createPinia());
  useUiStore();
  const game = useGameStore();
  const player = usePlayerStore();
  const cultivation = useCultivationStore();
  game.markStarted();
  game.lastActiveAt = input.now - input.gapSec * 1000;
  player.initCharacter("离线探针", { roots: [] } as never);
  if (input.ageSec !== null) {
    // buff_juling 时长 1800s；ageSec > 1800 表示它在结算时已经过期
    cultivation.addBuff("buff_juling", input.now - input.ageSec * 1000);
  }
  const before = toNum(player.exp);
  settleOffline(input.now);
  return toNum(player.exp) - before;
}

describe("离线结算 · 过期 buff 不补贴整段离线", () => {
  it("随机离线时长 × buff 陈旧度：过期分支与无 buff 分支修为相同（旧实现：全程加成）", () => {
    expect(() =>
      assertProperty<{ gapSec: number; ageSec: number }>({
        name: "settleOffline 先剪过期 buff",
        runs: 10,
        gen: (rng) => ({
          // 30~300 秒：短离，事件/战斗尚未介入，读数只由修速这一项决定
          gapSec: int(rng, 30, 300),
          // 1801 秒起都已在结算时过期（buff 时长 1800s）
          ageSec: int(rng, 1801, 100_000),
        }),
        check: ({ gapSec, ageSec }) => {
          const now = Date.now();
          const withExpired = offlineExp({ now, gapSec, ageSec });
          const withoutBuff = offlineExp({ now, gapSec, ageSec: null });
          if (!(withExpired > 0) || !(withoutBuff > 0)) {
            return `夹具没有产出修为（有 buff ${withExpired}、无 buff ${withoutBuff}）—— 判据会空转`;
          }
          if (Math.abs(withExpired - withoutBuff) > 1e-6) {
            return (
              `离府 ${gapSec} 秒、buff 已挂 ${ageSec} 秒（早已过期）：` +
              `有 buff 修为 +${withExpired.toFixed(6)}，无 buff +${withoutBuff.toFixed(6)} —— ` +
              "过期加成仍在补贴离线产出；在线每 tick 都会清算，离线这条单次路径漏了"
            );
          }
          return null;
        },
      }),
    ).not.toThrow();
  });
});
