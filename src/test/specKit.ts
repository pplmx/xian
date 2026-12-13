/**
 * 用例夹具的共用栈 —— 同一段夹具在多个 spec 里各抄一份时,收到这里。
 *
 * ## 为什么值得收
 *
 * 审计发现 `src/core/` 下有 11 组**逐字相同**的本地夹具函数(启动 pinia 与持久化、
 * 桩浏览器 API、造战斗快照、列 spec 文件、内存 localStorage、列 .vue…)——
 * 它们不是"长得像",是复制粘贴出来的同一份。各自演化一步,就会变成
 * 「同一件事在测试侧也有两本账」:一处修了,另一处继续按旧前提造数据。
 *
 * 与 `src/test/readSource.ts` 同一个思路:把**约定**(怎么启动、怎么桩、扫什么根)
 * 收进一处,调用点只写「用哪个夹具」。
 *
 * ## 边界
 *
 * 只收「多份逐字相同、且与具体被测对象无关」的夹具。判断性的东西不进来 ——
 * 那些是各 spec 的题目;把它们收进来等于让判据住进夹具里。
 */
import { readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { vi } from "vite-plus/test";
import { createApp } from "vue";
import { createPinia, setActivePinia } from "pinia";
import piniaPluginPersistedstate from "pinia-plugin-persistedstate";
import type { CombatantSnap } from "@/types";
import { gn } from "@/utils/gnum";
import { ACHIEVEMENTS } from "@/data/achievements";
import { MAIN_QUESTS } from "@/data/quests";
import { useResourcesStore } from "@/stores/resources";
import { useQuestsStore } from "@/stores/quests";

const ROOT = resolve(__dirname, "../..");

/**
 * 起一份干净的 pinia —— 每个用例前重置时逐字相同的那一句。
 *
 * 直接写成 `beforeEach(resetPinia)`:比一段三行的 `beforeEach(() => { setActivePinia(createPinia()); })`
 * 少两行,且「重置」这件事只有一种写法 —— 哪天要换掉 pinia 的初始化方式,改这里一处。
 */
export function resetPinia(): void {
  setActivePinia(createPinia());
}

/** 真 pinia + 真持久化插件:让「落盘 → 水合」这条路完整跑起来 */
export function bootStores(): void {
  const pinia = createPinia();
  pinia.use(piniaPluginPersistedstate);
  createApp({ render: () => null }).use(pinia);
  setActivePinia(pinia);
}

/** 一份能进存档的内存 localStorage */
export function installStorage(): void {
  const disk = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => disk.get(k) ?? null,
    setItem: (k: string, v: string) => void disk.set(k, v),
    removeItem: (k: string) => void disk.delete(k),
    clear: () => disk.clear(),
    key: () => null,
    length: 0,
  });
}

/** 最小的 document / window 桩:让启动自愈那几条能跑,且不需要真 DOM */
export function stubBrowserApis(): void {
  const noop = (): void => undefined;
  vi.stubGlobal("document", {
    visibilityState: "visible",
    addEventListener: noop,
    removeEventListener: noop,
  });
  vi.stubGlobal("window", {
    setInterval: () => 1,
    clearInterval: noop,
    addEventListener: noop,
    removeEventListener: noop,
  });
}

/** 造一个玩家侧战斗快照 —— 攻击/防御/气血同比例,便于跨用例比较强弱 */
export function playerSnap(power: number): CombatantSnap {
  return {
    name: "测试道人",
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

/** 列出 `src/` 下的全部 spec(绝对路径、已排序) —— 静态扫描型判据的输入 */
export function specFiles(dir = join(ROOT, "src")): string[] {
  return collectFiles(dir, (name) => name.endsWith(".spec.ts")).sort();
}

/** 列出某目录下的全部 `.vue`(跳过 node_modules / tp) —— 界面扫描型判据的输入 */
export function collectVue(dir: string, out: string[] = []): string[] {
  return collectFiles(dir, (name) => name.endsWith(".vue"), out, true);
}

function collectFiles(
  dir: string,
  accept: (name: string) => boolean,
  out: string[] = [],
  skipNodeModules = false,
): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (skipNodeModules && (entry.name === "node_modules" || entry.name === "tp")) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) collectFiles(full, accept, out, skipNodeModules);
    else if (accept(entry.name)) out.push(full);
  }
  return out;
}

/** 给资源账发一笔够用的药草与灵石 —— 炼丹类用例的公共前置 */
export function giveMaterials(): void {
  const resources = useResourcesStore();
  resources.addSmall("herb", 400);
  resources.addStone({ m: 1, e: 9 });
}

/** 把成就与主线推到末态 —— 奖励/回执类用例的公共前置 */
export function settleRewards(): void {
  const quests = useQuestsStore();
  quests.$patch({ achieved: ACHIEVEMENTS.map((a) => a.id), mainIdx: MAIN_QUESTS.length - 1 });
}
