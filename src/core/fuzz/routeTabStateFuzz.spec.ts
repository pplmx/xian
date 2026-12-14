/**
 * 路由 / 分册状态 · 反例搜猎（第十六组第一个模块）
 *
 * ## 为什么是这一组
 *
 * 既有的导航判据守的是**静态同源**：日课去处带不带 `?tab=`（`dailyRouteTab.spec`）、
 * 七页章节常量与玄枢册目是否逐项相等、寻册结果的 `to` 能不能被解析
 * （`settingsBoolFuzz.spec`）。而 `useRouteTab` 是**运行时状态机**：地址 ↔ 选中册
 * 两条 watch 互为回声，却没有任何一条用例真的跑过它（全仓只有源码级
 * `toMatch(/route\.query\.tab/)`）。这一组把它的状态空间摊开：
 *
 * ```text
 *   地址上的 tab       合法 / 非法 / 空串 / 重复键(数组) / 合法 + 额外参数
 *   变化来源           本页换册 / 外部导航到同页 / 导航到别的分册页 / 导航到无分册页
 *   历史               切册用 replace 还是 push（浏览器返回该退一页还是退一册）
 * ```
 *
 * ## 搜出来的真缺陷（F50，已修）
 *
 * **来源页停在非默认分册时，目的页的 `?tab=` 会被旧页的默认册覆盖。**
 *
 * `App.vue` 的 RouterView 是 `<Transition mode="out-in">`：路由切换后旧页在离场动画
 * 里**仍挂载**，它的 `route.query.tab` 监听照常触发；旧页把 `tab` 置回自己的默认册，
 * 第二个 watch 随即对**新路由**执行 `router.replace({ ...route.query, tab: 旧默认册 })`。
 *
 * 最小复现（就是下面第一条回归）：`/inventory?tab=pill` → 玄枢图寻「试炼」
 * （`/celestial?tab=trial`）→ 实际落点 `/celestial?tab=equip`；`equip` 不是天界分册，
 * 于是静默落回默认「道途」。与第 185 轮修的「把玩家送到书的封面」同一类：
 * 链接说了去哪一册，落点却不在那一册。
 *
 * 修法：创建时记下 `route.name`，两处 watch 先核「还是本页吗」，离场页不再回写。
 *
 * ## 输入空间与判定
 *
 * - 合法册 → 选中态跟随；本页换册 → 地址用 replace 跟随（历史不增步）；
 * - 非法 / 重复键 → 退回默认册，不抛、不伪造地址；
 * - 离场页 → **不许写**目的页地址（有 tab 保留、无 tab 不新增）；
 * - 返回键 `goBack` 的 `history.state` 坏形状 → 恰好一个出口（back 或 push）。
 *
 * ## 边界（不是缺陷，登记为 B39）
 *
 * 地址里已是默认册（或重复键退到默认册）时，非法值留在地址栏不改写：页面读数
 * 与地址唯一的分歧只在这个值本身，刷新仍落默认册，不跳页、不伪造 —— 故不修。
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createApp, nextTick, type App as VueApp } from "vue";
import { createMemoryHistory, createRouter, type Router } from "vue-router";
import { useRouteTab } from "@/composables/useRouteTab";
import { goBack } from "@/router/goBack";
import { CELESTIAL_CHAPTERS, INVENTORY_CHAPTERS } from "@/ui/navigation";

/** 与 InventoryView 的默认册一致（见该视图的 useRouteTab 调用） */
const INV_FALLBACK = "equip";

interface Harness {
  router: Router;
  app: VueApp;
}

function harness(): Harness {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/home", name: "home", component: { render: () => null } },
      { path: "/inventory", name: "inventory", component: { render: () => null } },
      { path: "/celestial", name: "celestial", component: { render: () => null } },
    ],
  });
  const app = createApp({ render: () => null });
  app.use(router);
  return { router, app };
}

/**
 * 把 Vue 的微任务与路由的导航链排空，**等到地址连续几轮不再变化**。
 *
 * `useRouteTab` 的换册是 `void router.replace(...)` —— 调用点拿不到它的 promise。
 * 固定轮数在这里很危险：等少了，缺陷还没把地址改坏就去断言（假绿）；等多了，又
 * 白白拖慢每一条。故按「连续 4 轮地址不动」收口，上限 200 轮（≈200ms）兜住慢机。
 */
async function settle(router: Router): Promise<void> {
  let last = "";
  let stable = 0;
  for (let i = 0; i < 200 && stable < 4; i += 1) {
    await nextTick();
    await new Promise<void>((resolve) => setTimeout(resolve, 1));
    const now = router.currentRoute.value.fullPath;
    if (now === last) stable += 1;
    else {
      last = now;
      stable = 0;
    }
  }
}

/** 在给定路由上创建本页的分册态（等价于视图 setup 里那一句） */
async function mountTab(
  h: Harness,
  path: string,
  chapters: typeof INVENTORY_CHAPTERS | typeof CELESTIAL_CHAPTERS,
  fallback: string,
): Promise<ReturnType<typeof useRouteTab>> {
  await h.router.push(path);
  await h.router.isReady();
  const tab = h.app.runWithContext(() => useRouteTab(chapters, fallback as never));
  await nextTick();
  return tab;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("F50 · 离场页不许回写目的页的分册", () => {
  it("来源页停在非默认册 → 目的页的 ?tab= 原样保留（玄枢图寻册的最小复现）", async () => {
    const h = harness();
    const tab = await mountTab(h, "/inventory?tab=pill", INVENTORY_CHAPTERS, INV_FALLBACK);
    expect(tab.value, "前提：来源页确实停在非默认册").toBe("pill");

    // 玄枢图寻「试炼」、Apex 去处、资源去向都是这种带 ?tab= 的跳转
    await h.router.push("/celestial?tab=trial");
    await settle(h.router);

    expect(
      h.router.currentRoute.value.fullPath,
      "旧页（丹药册）把自己的默认册 equip 回写到了新页地址 —— " +
        "equip 不是天界分册，玩家点「试炼」会静默落在「道途」",
    ).toBe("/celestial?tab=trial");
  });

  it("跳去没有分册的页时，也不许把旧页默认册塞进它的地址", async () => {
    const h = harness();
    await mountTab(h, "/inventory?tab=pill", INVENTORY_CHAPTERS, INV_FALLBACK);

    await h.router.push("/home");
    await settle(h.router);

    expect(
      h.router.currentRoute.value.fullPath,
      "旧页把 ?tab=equip 写进了首页地址 —— 首页没有分册，这个参数只是噪音，却会被复制/收藏带走",
    ).toBe("/home");
  });

  it("对照：来源页停在默认册时，目的页本来就保留（缺陷只在「旧册 ≠ 旧页默认册」时触发）", async () => {
    const h = harness();
    const tab = await mountTab(h, "/inventory?tab=equip", INVENTORY_CHAPTERS, INV_FALLBACK);
    expect(tab.value).toBe("equip");

    await h.router.push("/celestial?tab=trial");
    await settle(h.router);

    expect(h.router.currentRoute.value.fullPath).toBe("/celestial?tab=trial");
  });
});

describe("本页换册 · 双向同步与历史语义不变", () => {
  it("点签改选中态，地址跟着走；地址用 replace，浏览器返回退一页而不是退一册", async () => {
    const h = harness();
    await h.router.push("/home");
    await h.router.push("/inventory");
    await h.router.isReady();
    const tab = h.app.runWithContext(() => useRouteTab(INVENTORY_CHAPTERS, INV_FALLBACK as never));
    await nextTick();

    tab.value = "pill";
    await settle(h.router);
    expect(h.router.currentRoute.value.fullPath, "换册没写进地址，刷新会丢").toBe(
      "/inventory?tab=pill",
    );

    tab.value = "material";
    await settle(h.router);
    expect(h.router.currentRoute.value.fullPath).toBe("/inventory?tab=material");

    h.router.go(-1);
    await settle(h.router);
    expect(
      h.router.currentRoute.value.name,
      "换册用了 push —— 浏览器返回会一册一册地倒，而不是退出这一页",
    ).toBe("home");
  });

  it("外部导航到同一页的合法分册：选中态跟随", async () => {
    const h = harness();
    const tab = await mountTab(h, "/inventory", INVENTORY_CHAPTERS, INV_FALLBACK);
    expect(tab.value).toBe(INV_FALLBACK);

    await h.router.push("/inventory?tab=artifact");
    await settle(h.router);
    expect(tab.value).toBe("artifact");
  });

  it("换册保留地址上的其它参数（不被 {...route.query} 之外的写法吞掉）", async () => {
    const h = harness();
    const tab = await mountTab(
      h,
      "/inventory?tab=pill&from=atlas",
      INVENTORY_CHAPTERS,
      INV_FALLBACK,
    );
    tab.value = "material";
    await settle(h.router);
    const query = h.router.currentRoute.value.query;
    expect(query.tab).toBe("material");
    expect(query.from, "别的参数被换册吞掉了").toBe("atlas");
  });
});

describe("坏地址 · 非法 / 空 / 重复键一律退默认册，且不伪造地址", () => {
  it("非法值（非默认册时）→ 退默认册并把地址归一", async () => {
    const h = harness();
    const tab = await mountTab(h, "/inventory?tab=pill", INVENTORY_CHAPTERS, INV_FALLBACK);

    await h.router.push("/inventory?tab=nope");
    await settle(h.router);
    expect(tab.value).toBe(INV_FALLBACK);
    expect(h.router.currentRoute.value.query.tab).toBe(INV_FALLBACK);
  });

  it("地址写坏而选中册本来就是默认册 → 不改写地址（边界 B39：不伪造，也不跳页）", async () => {
    const h = harness();
    const tab = await mountTab(h, "/inventory?tab=equip", INVENTORY_CHAPTERS, INV_FALLBACK);

    await h.router.push("/inventory?tab=nope");
    await settle(h.router);
    expect(tab.value).toBe(INV_FALLBACK);
    expect(
      h.router.currentRoute.value.query.tab,
      "唯一允许的「页面与地址不一致」：值本身是坏的，页面照默认册读，刷新仍落默认册",
    ).toBe("nope");
  });

  it("重复键（?tab=a&tab=b → 数组）不抛、退默认册", async () => {
    const h = harness();
    const tab = await mountTab(h, "/inventory?tab=equip", INVENTORY_CHAPTERS, INV_FALLBACK);

    await h.router.push("/inventory?tab=pill&tab=artifact");
    await settle(h.router);
    expect(Array.isArray(h.router.currentRoute.value.query.tab)).toBe(true);
    expect(INVENTORY_CHAPTERS.map((c) => c.id)).toContain(tab.value);
    expect(tab.value).toBe(INV_FALLBACK);
  });

  it("空串 / 纯数字串也退默认册", async () => {
    const h = harness();
    const tab = await mountTab(h, "/inventory?tab=pill", INVENTORY_CHAPTERS, INV_FALLBACK);

    await h.router.push("/inventory?tab=");
    await settle(h.router);
    expect(tab.value).toBe(INV_FALLBACK);

    await h.router.push("/inventory?tab=2026");
    await settle(h.router);
    expect(tab.value).toBe(INV_FALLBACK);
  });
});

describe("返回键 · history.state 的坏形状只会有一个出口", () => {
  function fakeRouter(): { back: ReturnType<typeof vi.fn>; push: ReturnType<typeof vi.fn> } {
    return { back: vi.fn(), push: vi.fn() };
  }

  const STATES: readonly unknown[] = [
    null,
    undefined,
    {},
    { back: null },
    { back: "" },
    { back: 0 },
    { back: false },
    { back: "/celestial" },
    { back: "/inventory?tab=pill" },
  ];

  it("state 的每种坏形状：有真来路才 back，否则恰好 push 一次", () => {
    for (const state of STATES) {
      vi.stubGlobal("window", { history: { state } });
      const r = fakeRouter();
      goBack(r as never, { name: "home" });
      const hasBack = Boolean((state as { back?: unknown } | null | undefined)?.back);
      if (hasBack) {
        expect(r.back, `${JSON.stringify(state)} 有来路却没退`).toHaveBeenCalledTimes(1);
        expect(r.push, `${JSON.stringify(state)} 既有来路又 push`).not.toHaveBeenCalled();
      } else {
        expect(
          r.back,
          `${JSON.stringify(state)} 没来路却 back —— 会退出站外`,
        ).not.toHaveBeenCalled();
        expect(r.push, `${JSON.stringify(state)} 没来路又没兜底`).toHaveBeenCalledTimes(1);
      }
      vi.unstubAllGlobals();
    }
  });

  it("固定种子伪随机形状：出口唯一，且不抛", () => {
    let seed = 0x5eed_1a7;
    const next = (): number => {
      seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
      return seed / 2 ** 32;
    };
    const pool = [null, undefined, "", "/home", "/celestial?tab=trial", 0, false, {}, []];
    for (let i = 0; i < 40; i += 1) {
      const back = pool[Math.floor(next() * pool.length)];
      const state = next() < 0.2 ? null : { back };
      vi.stubGlobal("window", { history: { state } });
      const r = fakeRouter();
      expect(() => goBack(r as never, { name: "home" })).not.toThrow();
      expect(
        r.back.mock.calls.length + r.push.mock.calls.length,
        "一次 goBack 必须恰好走一个出口",
      ).toBe(1);
      vi.unstubAllGlobals();
    }
  });
});
