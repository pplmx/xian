/**
 * 响应式的「本地日号」—— 跨零点自动换题。
 *
 * 今日天道按本地日历翻页（与日课/洞府巡游同一套）；若视图只在挂载时读一次
 * `new Date()`，页面开着过夜会继续停在昨日：做完昨日的人看见「今日已成」，
 * 没做的人还能应战昨日那题并记到昨日。这里把下一次本地零点算成一次性
 * 定时器（而不是 30 秒轮询）：零点一到就换题，窗口从 ≤30s 收到 1 个 tick，
 * 平时也不反复触发消费方的 computed。
 */
import { computed, onUnmounted, ref, type ComputedRef } from "vue";
import { dayOfLocalMs, nextLocalMidnightMs } from "@/utils/time";

export interface TodayClock {
  day: ComputedRef<number>;
  stop: () => void;
}

/**
 * 可独立起停的日钟。`start` 用一次性定时器等到下一个本地零点，触发后
 * 刷新日号并重排到再下一个零点；`visibilitychange` 恢复可见时补一次对齐
 * （后台标签页的定时器可能被浏览器延后）。
 */
export function createTodayClock(initialMs = Date.now()): TodayClock {
  const now = ref(initialMs);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tick = (): void => {
    now.value = Date.now();
  };
  const arm = (): void => {
    if (timer !== undefined) clearTimeout(timer);
    const target = nextLocalMidnightMs(now.value);
    const delay = Math.max(1000, target - Date.now());
    timer = setTimeout(() => {
      tick();
      arm();
    }, delay);
  };
  const onVisible = (): void => {
    if (typeof document !== "undefined" && !document.hidden) tick();
  };
  arm();
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisible);
  return {
    day: computed(() => dayOfLocalMs(now.value)),
    stop: () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      if (typeof document !== "undefined")
        document.removeEventListener("visibilitychange", onVisible);
    },
  };
}

/** 组件用日钟：挂载起表、卸载收表 */
export function useToday(): ComputedRef<number> {
  const clock = createTodayClock();
  onUnmounted(() => clock.stop());
  return clock.day;
}
