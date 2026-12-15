/**
 * 响应式的「本地日号」—— 跨零点自动换题。
 *
 * 今日天道按本地日历翻页（与日课/洞府巡游同一套）；若视图只在挂载时读一次
 * `new Date()`，页面开着过夜会继续停在昨日：做完昨日的人看见「今日已成」，
 * 没做的人还能应战昨日那题并记到昨日。这里用秒级/半分钟级时钟推动日号，
 * 任何消费它的 computed 都会在跨日时重新求值；`enginePaused` 时沿用
 * `useNow` 的冻结语义（重置/导入确认期间不切题）。
 */
import { computed, ref, type ComputedRef, type Ref } from "vue";
import { useNow } from "./useNow";
import { dayOfLocalMs } from "@/utils/time";

export interface TodayClock {
  day: ComputedRef<number>;
  stop: () => void;
}

/** 可独立起停的日钟（供测试与非常规挂载点使用） */
export function createTodayClock(intervalMs = 30_000, initialMs = Date.now()): TodayClock {
  const now = ref(initialMs);
  const timer = setInterval(() => {
    now.value = Date.now();
  }, intervalMs);
  return {
    day: computed(() => dayOfLocalMs(now.value)),
    stop: () => clearInterval(timer),
  };
}

/** 组件用日钟：跟随 useNow 的挂载/卸载与暂停守卫 */
export function useToday(intervalMs = 30_000): ComputedRef<number> {
  const now: Ref<number> = useNow(intervalMs);
  return computed(() => dayOfLocalMs(now.value));
}
