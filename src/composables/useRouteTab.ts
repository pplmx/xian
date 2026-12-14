import { ref, watch, type Ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import type { NavigationChapter } from "@/ui/navigation";

function tabFromQuery(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/**
 * 分册选中态与 `?tab=` 共用一条路。
 *
 * 玄枢图可以直接把「周易」「灵兽」「悬赏」寻到分册,页面内换签后地址也要跟着走;
 * 否则刷新或从历史返回时又会落回第一册。分册清单由 navigation.ts 提供,这里只做
 * 查询串与选中态的薄接线。
 */
export function useRouteTab<const C extends readonly NavigationChapter[]>(
  chapters: C,
  fallback: C[number]["id"],
): Ref<C[number]["id"]> {
  type Tab = C[number]["id"];
  const route = useRoute();
  const router = useRouter();
  /**
   * 创建这个分册态时所在的那一页 —— **离场页不许回写查询串**。
   *
   * 路由切换时当前页不会立刻卸载(App 的 RouterView 是 `<Transition mode="out-in">`,
   * 旧页在离场动画里一直挂载),它的 `route.query.tab` 监听照常触发。若不加这道门,
   * 旧页会把「自己只剩默认册」这件事写回**新页**的地址:
   *
   * ```text
   *   /inventory?tab=pill  →  点玄枢图寻「试炼」（/celestial?tab=trial）
   *   旧页监听把 tab 置回 equip  →  watch(tab) 对**新路由** replace 成 ?tab=equip
   *   而 equip 不是天界分册 —— 静默落回默认「道途」,玩家点的是「试炼」
   * ```
   *
   * 故两处 watch 都先核「还是本页吗」。同页内换册(`route.name` 不变)照旧双向同步。
   */
  const ownRouteName = route.name;
  const allowed = new Set(chapters.map((chapter) => chapter.id));
  const fromQuery = tabFromQuery(route.query.tab);
  const tab = ref<Tab>((allowed.has(fromQuery) ? fromQuery : fallback) as Tab) as Ref<Tab>;

  watch(
    () => route.query.tab,
    (value) => {
      if (route.name !== ownRouteName) return;
      const next = tabFromQuery(value);
      // 回到无 query 的分册页(或地址里的 tab 写坏)时也要回默认册;
      // 否则从「奇门」点回 /codex 会继续停在奇门,与地址和导航落点不一致。
      tab.value = (allowed.has(next) ? next : fallback) as Tab;
    },
  );

  watch(tab, (next) => {
    if (route.name !== ownRouteName) return;
    if (tabFromQuery(route.query.tab) === next) return;
    void router.replace({
      query: {
        ...route.query,
        tab: next,
      },
    });
  });

  return tab;
}
