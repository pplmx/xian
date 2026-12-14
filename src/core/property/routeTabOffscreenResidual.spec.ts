/**
 * 分册路由 · 离场页不许回写目的页的 `?tab=`（F50 属性化）
 *
 * ## 为什么把固定样例改写成属性
 *
 * 反例搜猎（`src/core/fuzz/routeTabStateFuzz.spec.ts`）用「/inventory?tab=pill →
 * /celestial?tab=trial」这一组手挑跳转钉过旧页回写。本文件把「本页初始册 ×
 * 本页换册序列 × 两次离场目标」摊成固定种子：合法册 / 非法值 / 缺省 / 空串随机混排，
 * 期望值按 `tabFromQuery` 与分册清单现算，不重复样例。
 *
 * ## 旧实现为什么红
 *
 * 旧 `useRouteTab` 的两处 watch 都不核「还是本页吗」。路由切换时旧页在
 * `<Transition mode="out-in">` 的离场动画里仍挂载，它的 `route.query.tab` 监听照常
 * 触发：旧页把 `tab` 置回自己的默认册，第二个 watch 随即对**新路由**执行
 * `router.replace({ ...route.query, tab: 旧默认册 })`。于是目的页的 `?tab=` 被
 * 覆盖（玄枢图寻「试炼」静默落回「道途」）。本属性的随机序列里每一次离场都带
 * 一个「不属于来源页」的 tab（生成器保证），旧实现因此必然写一次目的页地址。
 *
 * ## 测试装置为什么把 watch 变成同步
 *
 * 产品里的 `watch` 默认 pre-flush；真实回归用真 router + `await` 才能观测。
 * 属性装置是同步的（`assertProperty` 的 `check` 返回 string | null），故这里把
 * `vue` 的 `watch` 换成 `watchSyncEffect` 语义的垫片：依赖仍由真 `reactive`
 * 追踪、回调仍是产品源码，只有「什么时候 flush」从微任务提前到变更当场。
 * 缺陷的因果顺序不变 —— 路由名字先变、查询串再变，旧页的监听在后一步触发。
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { effectScope } from "vue";
import { INVENTORY_CHAPTERS } from "@/ui/navigation";
import { assertProperty, int, pick } from "@/test/propertyHarness";

const OWN_NAME = "inventory";
const FALLBACK = "equip";
const ALLOWED = new Set<string>(INVENTORY_CHAPTERS.map((c) => c.id));
const JUNK_TABS = [null, "", "bogus", "trial", "dao", "exped", "marks"] as const;

interface Step {
  name: string;
  tab: string | null;
}

interface Scenario {
  initialTab: string | null;
  samePageTabs: (string | null)[];
  destinations: Step[];
}

/** 由 mock 工厂注入的响应式路由与 `replace` 记录 */
const rig = vi.hoisted(() => ({
  route: null as null | { name: string; query: Record<string, unknown> },
  calls: [] as { query: Record<string, unknown> }[],
}));

vi.mock("vue", async (importOriginal) => {
  const actual = await importOriginal<typeof import("vue")>();
  /*
   * watch → 同步 flush：初跑只记初值（真 watch 默认不是 immediate），
   * 之后每次依赖变化当场回调。产品源码一字未改，只换了 flush 时机。
   */
  const watchShim = (
    source: (() => unknown) | { value: unknown },
    callback: (value: unknown) => void,
  ): (() => void) => {
    const read = typeof source === "function" ? source : () => source.value;
    let primed = false;
    return actual.watchSyncEffect(() => {
      const value = read();
      if (!primed) {
        primed = true;
        return;
      }
      callback(value);
    });
  };
  return { ...actual, watch: watchShim };
});

vi.mock("vue-router", async () => {
  const { reactive } = await vi.importActual<typeof import("vue")>("vue");
  // 工厂被提升到模块顶部，不能读 `OWN_NAME` 这类尚未初始化的顶层常量
  const route = reactive({ name: "inventory", query: {} as Record<string, unknown> });
  rig.route = route as unknown as { name: string; query: Record<string, unknown> };
  return {
    useRoute: () => route,
    useRouter: () => ({
      replace: (arg: { query: Record<string, unknown> }) => {
        rig.calls.push(arg);
      },
    }),
  };
});

// 必须排在 vi.mock 之后：产品模块导入时才会挂到上面的垫片上
import { useRouteTab } from "@/composables/useRouteTab";

function tabQuery(tab: string | null): Record<string, unknown> {
  return tab === null ? {} : { tab };
}

function expectedTab(tab: string | null): string {
  return tab !== null && ALLOWED.has(tab) ? tab : FALLBACK;
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("分册路由 · 离场页不回写", () => {
  it("本页换册照常跟随；离场后不许写目的页地址（旧实现：把旧默认册写过去）", () => {
    let sawSamePageSwitch = false;
    let sawSamePageWrite = false;
    let sawLeave = false;
    let sawJunkInitial = false;

    expect(() =>
      assertProperty<Scenario>({
        name: "useRouteTab 离场页不回写",
        seed: 0x50e0_7d4,
        runs: 48,
        gen: (rng) => {
          const samePageTabs = Array.from({ length: int(rng, 0, 2) }, () =>
            rng() < 0.7 ? pick(rng, INVENTORY_CHAPTERS).id : pick(rng, JUNK_TABS),
          );
          const destinations = Array.from({ length: int(rng, 1, 2) }, () => ({
            name: rng() < 0.55 ? "celestial" : "home",
            tab: pick(rng, JUNK_TABS),
          }));
          return {
            initialTab: rng() < 0.5 ? pick(rng, INVENTORY_CHAPTERS).id : pick(rng, JUNK_TABS),
            samePageTabs,
            destinations,
          };
        },
        check: ({ initialTab, samePageTabs, destinations }) => {
          const route = rig.route;
          if (!route) return "vue-router 垫片没有注入响应式路由 —— 判据失效";
          route.name = OWN_NAME;
          route.query = tabQuery(initialTab);
          rig.calls.length = 0;
          if (initialTab === null || !ALLOWED.has(initialTab)) sawJunkInitial = true;

          const scope = effectScope();
          const tab = scope.run(() => useRouteTab(INVENTORY_CHAPTERS, FALLBACK as never));
          if (!tab) {
            scope.stop();
            return "useRouteTab 没有返回选中态 ref —— 判据失效";
          }
          try {
            if (tab.value !== expectedTab(initialTab)) {
              return (
                `初始地址 ?tab=${String(initialTab)} 应落 ${expectedTab(initialTab)}，实际 ${tab.value}` +
                " —— 同页的地址→选中态同步断了"
              );
            }

            for (const next of samePageTabs) {
              if (next !== null) sawSamePageSwitch = true;
              const before = rig.calls.length;
              const previous = tab.value;
              route.query = tabQuery(next);
              if (tab.value !== expectedTab(next)) {
                return (
                  `本页换册 ?tab=${String(next)} 应落 ${expectedTab(next)}，实际 ${tab.value}` +
                  " —— 同页内换册的同步被离场守卫误伤"
                );
              }
              /*
               * 非法 / 缺省查询串会把选中态退回默认册；此时第二处 watch 必须真的
               * 落一次地址（本页内允许写）。这一支同时证明垫片下的第二处 watch 是活的 ——
               * 否则「离场不写」可能只是因为它根本没跑。
               */
              const invalid = next === null || !ALLOWED.has(next);
              if (invalid && previous !== expectedTab(next)) {
                if (rig.calls.length === before) {
                  return "同页内退回默认册时没有回写地址 —— 第二处 watch 没有跑，离场判据会假绿";
                }
                sawSamePageWrite = true;
              }
            }

            for (const dest of destinations) {
              sawLeave = true;
              const before = rig.calls.length;
              // 路由切换：名字与查询串一起变（旧页此刻仍在离场动画里挂载）
              route.name = dest.name;
              route.query = tabQuery(dest.tab);
              if (rig.calls.length > before) {
                return (
                  `离场到 ${dest.name}（?tab=${String(dest.tab)}）时旧页回写了目的页地址：` +
                  `${JSON.stringify(rig.calls.slice(before))} —— 目的页的分册会被旧默认册覆盖`
                );
              }
            }
            return null;
          } finally {
            scope.stop();
          }
        },
        shrink: (c, stillFails) => {
          const out: Scenario[] = [];
          for (let i = c.samePageTabs.length - 1; i >= 0; i -= 1) {
            const next = { ...c, samePageTabs: c.samePageTabs.filter((_, j) => j !== i) };
            if (stillFails(next)) out.push(next);
          }
          if (c.destinations.length > 1) {
            const next = { ...c, destinations: [c.destinations[0]!] };
            if (stillFails(next)) out.push(next);
          }
          for (const next of [
            { ...c, initialTab: null },
            { ...c, samePageTabs: [] as (string | null)[] },
            { ...c, destinations: [{ name: "home", tab: null }] },
          ] as Scenario[]) {
            if (stillFails(next)) out.push(next);
          }
          return out;
        },
      }),
    ).not.toThrow();

    expect(sawSamePageSwitch, "随机输入没有一次同页换册 —— 正向同步分支空转").toBe(true);
    expect(
      sawSamePageWrite,
      "同页内退回默认册的写地址分支没有走到 —— 第二处 watch 未被证明是活的",
    ).toBe(true);
    expect(sawLeave, "随机输入没有一次离场 —— 旧实现的红点没被走到").toBe(true);
    expect(sawJunkInitial, "随机输入没有一次坏初始 tab —— 退回默认册的分支空转").toBe(true);
  });
});
