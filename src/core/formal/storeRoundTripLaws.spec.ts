/**
 * 形式化验证 · 持久化 store 的字段级往返(U-2)
 *
 * 既有 `src/core/saveRoundTrip.spec.ts` 证的是**分片级**端到端:导出 → 清档 →
 * 导入之后,每片分片对得上、几处关键状态还在。它没有回答「17 个持久化 store 的
 * **每一个** `$state` 字段是不是都完好地穿过了这条链路」—— 一个字段若在序列化
 * 时被丢掉、或水合时被 `$patch` 的深合并吃掉,分片级对账仍可能是绿的。
 *
 * 这一份补的正是那一层,链路全部用真件:
 *
 *   · 真 `pinia` + 真 `pinia-plugin-persistedstate`(不是手搓 setItem/getItem);
 *   · 真 `persistConfig` → `SAVE_SERIALIZER` → 节流队列 → `flushSaveWrites`
 *     → `encryptSave` 落盘;读回时走 `readSaveText` 解密,读完再 `JSON.parse`;
 *   · 真 `sanitizeOfflineInputs()`(引擎启动时那一条读档修形链,`core/offline`),
 *     让「规范态」的定义与产品同源,而不是测试自己猜。
 *
 * 三条不变量(见 docs/verification/invariants.md 的 RT-1~RT-3):
 *
 *   RT-1 序列化覆盖:每个 store 落盘内容里的键集恰等于 `$state` 的键集,
 *        且每个字段的值与内存里的规范态逐字段相等;
 *   RT-2 水合还原:丢掉整棵旧 pinia 重建 + 插件从磁盘水合之后,
 *        `$state` 每个字段与 RT-1 的规范态逐字段相等;
 *   RT-3 读档修形是幂等的:水合后再跑一遍 `sanitizeOfflineInputs()`,
 *        没有任何字段变化 —— 即「规范态」是读档链的不动点,合法存档不会被读档
 *        静默改掉。
 *
 * ## 覆盖面与防假绿
 *
 * 每个 store 的每个顶层字段都会被扰动一次(数字 ±1、字符串追加、布尔取反、
 * 数组/对象逐叶子递归),再按公开 API 播一批**真结构**(法宝 / 丹药 / 功法 /
 * 配方熟练 / 历练战绩 / 成就 / 洞府级数 / 坊市货架 / 悬赏板 / 弟子 / 遥测 …),
 * 让嵌套容器的元素形状也真正过一次水合。用例断言 store 数与字段数下限,
 * 并统计「嵌套容器内的叶子」数量 —— 种子若失效(数据 id 改了、API 变了),
 * 那个数会塌下来,用例会红,而不是空转成绿。
 *
 * ## 仍未覆盖的边界(不是缺陷)
 *
 *   · 空容器:探针态里仍是 `[]` / `{}` 的容器,其**元素形状**没有样本可扰动,
 *     只验了「空容器往返仍是空容器」。哪些是空的随种子而变,故不写死清单,
 *     只统计非空容器数并留下限(见 §6 的 RT 边界条目)。
 *   · `undefined` 与 `NaN`/`Infinity`:JSON 链路本身有损(`undefined` 键被丢、
 *     `NaN`→`null`)。规范态由 `sanitize` 产出,不含这些值;`gn()` 的坏形状
 *     归一已由 GN-1/GN-3 独立守着,这里不重复。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { createApp, nextTick } from "vue";
import piniaPluginPersistedstate from "pinia-plugin-persistedstate";
import type { Loadout } from "@/types";
import {
  PERSISTED_STORES,
  clearAllSave,
  dropPendingWrites,
  flushSaveWrites,
  storageKey,
} from "@/utils/storage";
import { readSaveText } from "@/utils/crypto";
import { sanitizeOfflineInputs } from "@/core/offline";
import { REGIONS } from "@/data/regions";
import { TRIALS } from "@/data/endgame";
import { ACHIEVEMENTS } from "@/data/achievements";
import { ARTIFACTS } from "@/data/artifacts";
import { GONGFA } from "@/data/gongfa";
import { PILLS } from "@/data/pills";
import { TALENTS } from "@/data/talents";
import { HERITAGE_DEFS } from "@/data/heritage";
import { SKILLS } from "@/data/crafting";
import { usePlayerStore } from "@/stores/player";
import { useInventoryStore } from "@/stores/inventory";
import { useLoreStore } from "@/stores/lore";
import { useCultivationStore } from "@/stores/cultivation";
import { useResourcesStore } from "@/stores/resources";
import { useSettingsStore } from "@/stores/settings";
import { useGameStore } from "@/stores/game";
import { useAdventureStore } from "@/stores/adventure";
import { useQuestsStore } from "@/stores/quests";
import { useDongfuStore } from "@/stores/dongfu";
import { useLoadoutsStore } from "@/stores/loadouts";
import { useEndgameStore } from "@/stores/endgame";
import { useMarketStore } from "@/stores/market";
import { useDiagStore } from "@/stores/diag";
import { usePacingTelemetry } from "@/stores/pacingTelemetry";
import { useBountyStore } from "@/stores/bounty";
import { useApprenticeStore } from "@/stores/apprentice";

/** 只取 `$state` 的键值视图:各 store 的 `$state` 是具体对象类型,没有字符串索引签名 */
interface StoreLike {
  $state: object;
}

function stateOf(store: StoreLike): Record<string, unknown> {
  return store.$state as Record<string, unknown>;
}

/** 分片键(PERSISTED_STORES 的项)→ 建 store 的入口。pacing 的分片键与 store id 不同 */
const HOOKS: Record<string, () => StoreLike> = {
  game: useGameStore,
  player: usePlayerStore,
  resources: useResourcesStore,
  inventory: useInventoryStore,
  cultivation: useCultivationStore,
  dongfu: useDongfuStore,
  adventure: useAdventureStore,
  quests: useQuestsStore,
  settings: useSettingsStore,
  loadouts: useLoadoutsStore,
  endgame: useEndgameStore,
  lore: useLoreStore,
  pacing: usePacingTelemetry,
  diag: useDiagStore,
  market: useMarketStore,
  bounty: useBountyStore,
  apprentice: useApprenticeStore,
};

/** 一份能进存档的内存 localStorage —— 真 localStorage 的形状,内容可枚举 */
function installStorage(): Map<string, string> {
  const disk = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => disk.get(k) ?? null,
    setItem: (k: string, v: string) => void disk.set(k, v),
    removeItem: (k: string) => void disk.delete(k),
    clear: () => disk.clear(),
    key: () => null,
    length: 0,
  });
  return disk;
}

function bootStores(): void {
  const pinia = createPinia();
  pinia.use(piniaPluginPersistedstate);
  // pinia 装进 app 之后插件才从「待安装」队列真正生效
  createApp({ render: () => null }).use(pinia);
  setActivePinia(pinia);
}

/**
 * 键序无关的规范化快照。
 *
 * 不能拿 `JSON.stringify` 直接比:`$patch` 深合并会改变对象键序(本文件实证:
 * `player.reincarnation` 水合前后键序不同、值相同),键序不是存档的一部分。
 * 同时按 JSON 语义把 `undefined`/`NaN` 收敛成「序列化之后的样子」—— 那正是
 * 磁盘里能读回来的东西。
 */
function canon(v: unknown): unknown {
  const round = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(round);
    if (x !== null && typeof x === "object") {
      const out: Record<string, unknown> = {};
      for (const k of Object.keys(x as Record<string, unknown>).sort()) {
        out[k] = round((x as Record<string, unknown>)[k]);
      }
      return out;
    }
    return x;
  };
  const json = v === undefined ? null : JSON.parse(JSON.stringify(v));
  return round(json);
}

const canonJson = (v: unknown): string => JSON.stringify(canon(v));

/** 同类型的「另一个值」:数字 ±1、字符串加尾、布尔取反、容器逐叶子递归 */
function nudge(v: unknown): unknown {
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return v;
    if (v === 0) return 1;
    if (Number.isInteger(v) && Math.abs(v) < 2 ** 40) return v + 1;
    return v + 0.5;
  }
  if (typeof v === "string") return v === "" ? "rt" : `${v}x`;
  if (typeof v === "boolean") return !v;
  if (v === null || v === undefined) return v;
  if (Array.isArray(v)) return v.map(nudge);
  if (typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) out[k] = nudge(val);
    return out;
  }
  return v;
}

/**
 * 用公开 API 播真结构 —— 让嵌套容器的**元素形状**也过一遍水合。
 *
 * 全部 id 从数据表取首项,不写死字面量:数据表增删不会让这里静默失配,
 * 只会跟着变。
 */
function seedNestedState(): void {
  const now = 1_700_000_000_000;
  const player = usePlayerStore();
  player.major = 7;
  player.reincarnation = { ...player.reincarnation, daoFruit: 9 };
  player.addTalent(TALENTS[0]!.id);
  player.addHeritage(HERITAGE_DEFS[0]!.id);

  useGameStore().markStarted();
  useResourcesStore().addSmall("herb", 42);

  const inventory = useInventoryStore();
  inventory.addPill(PILLS[0]!.id, 3);
  inventory.addArtifact(ARTIFACTS[0]!.id);

  const lore = useLoreStore();
  lore.addRecipeMastery(PILLS[0]!.id, 0.4);
  lore.addSkillExp(SKILLS[0]!.id, 12);

  useCultivationStore().learn(GONGFA[0]!.id);
  useAdventureStore().addRegionWins(REGIONS[0]!.id, 3);

  const quests = useQuestsStore();
  quests.inc("kills", 5);
  quests.setAchieved([ACHIEVEMENTS[0]!.id]);

  useEndgameStore().recordTrial(TRIALS[0]!.id, 7);

  const loadout: Loadout = {
    id: "rt_loadout",
    name: "往返构筑",
    seal: "回",
    mainGongfa: null,
    subGongfa: [],
    artifactIds: [ARTIFACTS[0]!.id],
    equipment: {},
  };
  useLoadoutsStore().add(loadout);

  useApprenticeStore().sync();
  useBountyStore().sync(now);
  useMarketStore().sync(now);
  useDiagStore().record({ info: "formal", message: "store round-trip seed" });
  usePacingTelemetry().record("click", "modal", "store-round-trip");
  useSettingsStore().sfxOn = !useSettingsStore().sfxOn;
}

/** 逐叶子数:叶子数(原语 + 空容器)、非空容器数、非空容器内的叶子数 */
function countShape(v: unknown): {
  leaves: number;
  nonEmptyContainers: number;
  nestedLeaves: number;
} {
  const acc = { leaves: 0, nonEmptyContainers: 0, nestedLeaves: 0 };
  const walk = (x: unknown, nested: boolean): void => {
    if (Array.isArray(x) || (x !== null && typeof x === "object")) {
      const entries = Array.isArray(x) ? x : Object.values(x as Record<string, unknown>);
      if (entries.length === 0) {
        acc.leaves += 1;
        return;
      }
      acc.nonEmptyContainers += 1;
      for (const e of entries) walk(e, true);
      return;
    }
    acc.leaves += 1;
    if (nested) acc.nestedLeaves += 1;
  };
  walk(v, false);
  return acc;
}

describe("持久化 store 字段级往返 · 真 Pinia + 真 persistedstate + 真落盘", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    installStorage();
    dropPendingWrites();
    clearAllSave();
    bootStores();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("分片清单里的每个 store 都有对应的建店入口(新增分片不会静默漏测)", () => {
    const unmapped = PERSISTED_STORES.filter((id) => !HOOKS[id]);
    const listed: readonly string[] = PERSISTED_STORES;
    const stale = Object.keys(HOOKS).filter((id) => !listed.includes(id));
    expect(unmapped, `这些分片没有建店入口,字段级往返测不到:${unmapped.join("、")}`).toEqual([]);
    expect(stale, `HOOKS 里列着已不在清单里的分片:${stale.join("、")}`).toEqual([]);
  });

  it("写入 → 序列化 → 拆掉整棵旧 pinia 重建 → 水合:每个字段逐字段相等", async () => {
    // ① 记下默认态(用于最后证明「种子/扰动真的改过东西」,防止测了个寂寞)
    const defaults: Record<string, string> = {};
    for (const id of PERSISTED_STORES) defaults[id] = canonJson(stateOf(HOOKS[id]!()));

    // ② 每个 store 的每个顶层字段都扰动一次,再播真结构
    let nudgedFields = 0;
    for (const id of PERSISTED_STORES) {
      const state = stateOf(HOOKS[id]!());
      for (const k of Object.keys(state)) {
        state[k] = nudge(state[k]);
        nudgedFields += 1;
      }
    }
    seedNestedState();

    // ③ 走产品自己的读档修形链,得到「规范态」—— 往返必须保住的就是它
    sanitizeOfflineInputs();
    const canonical: Record<string, Record<string, unknown>> = {};
    for (const id of PERSISTED_STORES) {
      canonical[id] = canon(stateOf(HOOKS[id]!())) as Record<string, unknown>;
    }

    // ③b 抗「测了个寂寞」:规范态必须真的不同于默认态(扰动 + 种子生效了)
    let changedFields = 0;
    for (const id of PERSISTED_STORES) {
      const before = JSON.parse(defaults[id]!) as Record<string, unknown>;
      for (const [k, v] of Object.entries(canonical[id]!)) {
        if (canonJson(before[k]) !== canonJson(v)) changedFields += 1;
      }
    }
    expect(changedFields, "规范态与默认态完全相同 —— 扰动与种子都没生效").toBeGreaterThan(50);

    // ④ 真落盘:插件订阅(微任务)→ 节流队列 → 加密写 localStorage
    await nextTick();
    flushSaveWrites();

    const stored: Record<string, Record<string, unknown>> = {};
    const missing: string[] = [];
    for (const id of PERSISTED_STORES) {
      const raw = localStorage.getItem(storageKey(id));
      if (raw === null) {
        missing.push(id);
        continue;
      }
      stored[id] = JSON.parse(readSaveText(raw)) as Record<string, unknown>;
    }
    expect(missing, `这些分片没落盘,后面的水合无从谈起:${missing.join("、")}`).toEqual([]);

    // RT-1:落盘键集 = $state 键集,每个字段值相等
    const serializeMismatch: string[] = [];
    let checkedFields = 0;
    let checkedLeaves = 0;
    let nestedLeaves = 0;
    let nonEmptyContainers = 0;
    for (const id of PERSISTED_STORES) {
      const disk = stored[id]!;
      const mem = canonical[id]!;
      const diskKeys = Object.keys(disk).sort();
      const memKeys = Object.keys(mem).sort();
      if (diskKeys.join(",") !== memKeys.join(",")) {
        serializeMismatch.push(
          `${id} 键集不同:磁盘=[${diskKeys.join(",")}] 内存=[${memKeys.join(",")}]`,
        );
      }
      for (const k of memKeys) {
        checkedFields += 1;
        const shape = countShape(mem[k]);
        checkedLeaves += shape.leaves;
        nestedLeaves += shape.nestedLeaves;
        nonEmptyContainers += shape.nonEmptyContainers;
        if (canonJson(mem[k]) !== canonJson(disk[k])) {
          serializeMismatch.push(`${id}.${k} 落盘值与内存态不同`);
        }
      }
    }
    expect(
      serializeMismatch,
      `序列化丢了/改了字段:${serializeMismatch.slice(0, 10).join("；")}`,
    ).toEqual([]);
    expect(PERSISTED_STORES.length, "分片清单为空,这条用例没测到东西").toBeGreaterThanOrEqual(17);
    expect(checkedFields, "逐字段检查数为 0 —— 枚举逻辑坏了").toBeGreaterThan(120);
    expect(nudgedFields, "没有被扰动的字段,等于只测了默认态").toBeGreaterThan(120);
    expect(checkedLeaves, "叶子样本太少,覆盖不到嵌套值").toBeGreaterThan(200);
    expect(nestedLeaves, "嵌套容器内的叶子为 0 —— 真结构种子没生效").toBeGreaterThan(100);
    expect(nonEmptyContainers, "非空容器为 0 —— 只测了平坦标量").toBeGreaterThan(35);

    // ⑤ 拆掉整棵旧 pinia(内存态归零),新建 pinia + 插件从磁盘水合
    bootStores();

    // RT-2:水合后每个字段相等
    const hydrateMismatch: string[] = [];
    for (const id of PERSISTED_STORES) {
      const state = canon(stateOf(HOOKS[id]!())) as Record<string, unknown>;
      for (const [k, want] of Object.entries(canonical[id]!)) {
        if (canonJson(want) !== canonJson(state[k])) {
          hydrateMismatch.push(
            `${id}.${k}:规范态=${canonJson(want)} 水合后=${canonJson(state[k])}`,
          );
        }
      }
    }
    expect(
      hydrateMismatch,
      `水合没还原这些字段:${hydrateMismatch.slice(0, 10).join("；")}`,
    ).toEqual([]);

    // RT-3:读档链的修形是幂等的 —— 合法存档不该被读档静默改掉
    sanitizeOfflineInputs();
    const churn: string[] = [];
    for (const id of PERSISTED_STORES) {
      const state = canon(stateOf(HOOKS[id]!())) as Record<string, unknown>;
      for (const [k, want] of Object.entries(canonical[id]!)) {
        if (canonJson(want) !== canonJson(state[k])) {
          churn.push(`${id}.${k}:规范态=${canonJson(want)} 再修形=${canonJson(state[k])}`);
        }
      }
    }
    expect(churn, `规范态不是读档修形的不动点:${churn.slice(0, 10).join("；")}`).toEqual([]);
  });
});
