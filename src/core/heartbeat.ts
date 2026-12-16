/**
 * 心跳信号 —— 给「按墙钟过期、但要随引擎 1s 心跳重算」的只读派生量用。
 *
 * `game.totalPlaySec` 每 `ACTIVE_STAMP_MS`（5 秒）才盖章一次：拿它当响应式依赖，
 * 在身之卦这类「15 分钟 / 30 分钟」的过期判定在墙上到期后最多 5 秒内仍非空
 * （`activeDivination` 仍真、`divinationMods` 仍加属性；界面倒计时已归零）。
 * 引擎每拍（`TICK_MS`=1s）在这里敲一下，过期判定读它即可按秒重算。
 *
 * 语义与 `gameNow()` 同一条：暂停时引擎不敲、时间也不走，两者一起冻结。
 */
import { ref } from "vue";

const tick = ref(0);

/** 引擎每拍调用一次（见 core/engine.ts 的 tick） */
export function beatHeartbeat(): void {
  tick.value += 1;
}

/** 供 computed 读：读它会订阅每拍变化 */
export function heartbeatSeq(): number {
  return tick.value;
}
