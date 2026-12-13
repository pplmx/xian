/**
 * 启动修形链 · 一处修形抛错会打断整条链，并存掉这一段离线收益（F46）
 *
 * ## 这条链为什么值得单独搜
 *
 * F42 把 `settleReturn` 挪到 `engine.start()` 之后，理由写在 `App.vue:388-394`：
 * 「引擎先把档修成可用形状，这一拍才结算」。这个前提只有一句话，却承担了
 * 整个启动链的安全：`settleReturn` 直接读 market / bounty / apprentice 的持久化状态，
 * 而它没有任何自己的兜底。
 *
 * 前提的脆弱处在于 `sanitizeOfflineInputs()`（`core/offline.ts:905-923`）：
 * 它是**一串直调**，依次跑 17 个 store 的 `sanitize()`，没有逐 store 兜底。
 * 任何一个 store 抛错，后面的 store 就都不再修形；`engine.start()` 的 catch
 * 把异常吞进诊断后继续往下走 —— 于是 `settleReturn` 在**半修形**的档上执行，
 * F42 的坏形状（`market.consign` / `bounty.orders` / `apprentice.apprentices`
 * 为 null）依旧能让它抛错、再次打断 onMounted。
 *
 * ## 输入空间
 *
 * `player.secretRealm.foe` ∈ {null, 数字, 字符串, 布尔,
 *   对象但 `attack` / `defense` / `maxHp` 为 null 或空对象, 缺 `skills`}
 * × `market.consign` ∈ {null, `[]`}
 * × 离线 2 小时（`game.lastActiveAt = now - 2h`）
 * × 合法 `foe`（反空转：修形不许把好敌人也丢掉）。
 *
 * ## 发现（F46，HEAD 2143849c 上实测）
 *
 * 1. **`foe` 非对象 → 整条修形链中断。** `stores/player.ts:907-909` 只判了
 *    `foe !== undefined`，随后直接 `"maxHp" in foe`。`foe: null`（或数字、字符串）
 *    时 `in` 运算符抛 `TypeError: Cannot use 'in' operator to search for 'maxHp' in null`。
 *    `player` 是修形链的第一站，所以 player 之外 16 个 store 的修形全部没跑。
 * 2. **代价是这一段离线收益被永久存掉。** `engine.start()` 的 try 把
 *    `sanitizeOfflineInputs()` 与 `settleOffline()` 包在同一段里：修形抛错后
 *    `settleOffline` 从未执行，而 `game.stampActive(now)` 已把 `lastActiveAt`
 *    推平到当下 —— 这段缺席之后再也不会补。实测 2 小时离线：合法档修为
 *    +1,513,505，`foe: null` 档 **+0**。每次重开都重演。
 * 3. **`foe` 是对象、但数值快照坏掉时过检。** 校验只要求 `"maxHp" in foe` /
 *    `"attack" in foe` 且 `typeof === "object"`，而 `typeof null === "object"`。
 *    `foe.attack = null` 的档被原样留下；历练页的秘境卡在渲染期调用
 *    `secretLayerPreview` → `previewRngFor` 读 `foe.attack.m`，抛
 *    `Cannot read properties of null (reading 'm')`。
 * 4. **F42 可经此复发。** `foe: null` + `market.consign: null` 同时进档：
 *    `engine.start()` 不抛（异常被吞），随后 `settleReturn` 抛
 *    `consign.value is not iterable` —— onMounted 再次在中途结束，
 *    `overlaysReady` 永远为 false（离线归来/际遇/突破/往生等九个浮层都不挂载），
 *    只读横幅、全局键鼠监听与字体后浮层加载也一并跳过。
 *
 * ## 修法（本批已按 Lead 授权落地）
 *
 * - `player.sanitize()` 对 `foe` 的修形口径应与 `sanitizeMarkReplay` / `sanitizeVoidWorld`
 *   一致：要么修成消费侧读得下去的 `CombatantSnap`（name / attack / defense / maxHp
 *   是可读 GNum、speed 有限、skills 是数组），**要么整栏作废**（`foe = undefined`）。
 *   作废是代码里已有的合法态：`secretLayerPreview` 给「莫测」占位，实战时现掷
 *   （`fightSecretLayer` 的 `state.foe ?? secretLayerFoe(...)`）。
 *   校验与作废落在 `stores/player.ts` 的 `foeShapeOk`，与 `stores/endgame.ts` 的
 *   `sanitizeMarkReplay` / `sanitizeVoidWorld` 同一写法。
 * - `sanitizeOfflineInputs()` 改为 17 站逐站 try/catch：失败的那一站记 `{store, error}`
 *   后继续下一站，链尾经 `recordRuntimeDiagnostic`（info=`sanitize.store`）统一报一次，
 *   不静默吞、也不再让单站失败把 `settleOffline` 一起带走。
 *
 * 运行：`bun run test -- src/core/fuzz/startupRepairFuzz.spec.ts`
 */
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { bootStores, installStorage, stubBrowserApis } from "@/test/specKit";
import { dropPendingWrites, persistConfig } from "@/utils/storage";
import { engine } from "@/core/engine";
import { sanitizeOfflineInputs } from "@/core/offline";
import { settleReturn } from "@/composables/useReturnSettle";
import { fightSecretLayer, secretLayerFoe, secretLayerPreview } from "@/core/secretRealm";
import { mulberry32, RandomService } from "@/utils/random";
import { toNum } from "@/utils/gnum";
import { useDiagStore } from "@/stores/diag";
import { useGameStore } from "@/stores/game";
import { useMarketStore } from "@/stores/market";
import { usePlayerStore } from "@/stores/player";
import { useQuestsStore } from "@/stores/quests";
import { SECRET_REALMS } from "@/data/secretRealms";
import type { SecretRealmState } from "@/core/secretRealm";

const REALM_ID = SECRET_REALMS[0]!.id;
const OFFLINE_HOURS = 2;

/** 把一份分片按导入路径的形态写进存储（persist 插件随后会水合它） */
function seedSlice(id: string, slice: unknown): void {
  localStorage.setItem(persistConfig(id).key, JSON.stringify(slice));
}

/** 在境的秘境状态 —— 只写修形会读到的字段，其余按默认值水合 */
function inRealm(foe: unknown): Record<string, unknown> {
  return {
    realmId: REALM_ID,
    enteredAt: 1,
    layer: 1,
    wins: 0,
    losses: 0,
    spoils: [],
    rules: [],
    carriedHpPct: 1,
    finished: false,
    foe,
  };
}

/** 2 小时前离开、已开局的档 —— 回来这一拍本应走 settleOffline */
function seedOfflineGame(foe: unknown): void {
  seedSlice("game", {
    started: true,
    lastActiveAt: Date.now() - OFFLINE_HOURS * 3_600_000,
    totalPlaySec: 0,
  });
  seedSlice("player", { major: 3, sub: 0, exp: { m: 1, e: 3 }, secretRealm: inRealm(foe) });
}

/** 导入门槛会接受、水合后原样落进 foe 的坏形状 */
const BAD_FOES: Array<{ label: string; foe: unknown }> = [
  { label: "null", foe: null },
  { label: "数字", foe: 5 },
  { label: "字符串", foe: "影" },
  { label: "布尔", foe: true },
  {
    label: "attack/defense/maxHp 为 null",
    foe: { name: "影", attack: null, defense: null, maxHp: null, speed: 1, skills: [], mods: {} },
  },
  {
    label: "attack 为空对象",
    foe: { name: "影", attack: {}, defense: {}, maxHp: {}, speed: 1, skills: [], mods: {} },
  },
];

beforeEach(() => {
  installStorage();
  dropPendingWrites();
  stubBrowserApis();
});

afterEach(() => {
  engine.stop();
});

describe("F46 · 秘境仇敌快照：修形要么修成可用、要么整栏作废", () => {
  for (const { label, foe } of BAD_FOES) {
    it(`foe 是${label}：sanitizeOfflineInputs 不许抛`, () => {
      seedOfflineGame(foe);
      bootStores();
      expect(
        () => sanitizeOfflineInputs(),
        "一处坏 foe 抛错会让 17 个 store 的修形全部停在 player —— 后面 16 站都没修",
      ).not.toThrow();
      const state = usePlayerStore().secretRealm;
      expect(state, "秘境状态本身是合法的，只有 foe 这一栏坏").not.toBeNull();
      expect(
        state?.foe,
        "读不下去的 foe 应当整栏作废（界面有「莫测」占位、实战会现掷），不许原样留着",
      ).toBeUndefined();
    });
  }

  it("坏 foe 过检之后，历练页的秘境卡预览不许在渲染期抛错", () => {
    seedSlice("player", {
      major: 3,
      sub: 0,
      secretRealm: inRealm({
        name: "影",
        attack: null,
        defense: null,
        maxHp: null,
        speed: 1,
        skills: [],
        mods: {},
      }),
    });
    bootStores();
    sanitizeOfflineInputs();
    const state = usePlayerStore().secretRealm!;
    expect(
      () => secretLayerPreview(state),
      "SecretRealmCard 的 preview computed 会走这条路径；抛错就是历练页渲染失败",
    ).not.toThrow();
    // 坏快照被作废之后，预览退回「莫测」而不是白给一个胜算档
    const preview = secretLayerPreview(usePlayerStore().secretRealm!);
    expect(preview.foe, "坏 foe 应当被作废 —— 否则空 GNum 会被当成无血敌人白判胜").toBeNull();
    expect(preview.rate, "没有可读的仇敌快照时，胜算只该是「莫测」").toBe(0);
  });

  it("坏 foe 作废之后，实战现掷一个真敌人，既不抛也不白判胜", () => {
    seedSlice("game", { started: true, lastActiveAt: 1, totalPlaySec: 0 });
    seedSlice("player", {
      major: 3,
      sub: 0,
      secretRealm: inRealm({
        name: "影",
        attack: {},
        defense: {},
        maxHp: {},
        speed: 1,
        skills: [],
        mods: {},
      }),
    });
    bootStores();
    sanitizeOfflineInputs();
    const player = usePlayerStore();
    expect(player.secretRealm?.foe, "空 GNum 的 foe 不该留下").toBeUndefined();
    expect(
      () => fightSecretLayer(),
      "实战走 state.foe ?? secretLayerFoe 现掷，读不下去的档不该抛",
    ).not.toThrow();
    // 打赢/打输都行；关键是这一场是拿真快照打的，战后状态仍可读
    const after = player.secretRealm;
    if (after) expect(() => secretLayerPreview(after)).not.toThrow();
  });

  it("反空转：合法 foe 修形后原样保留，预览仍可用", () => {
    seedSlice("game", { started: true, lastActiveAt: 1, totalPlaySec: 0 });
    seedSlice("player", { major: 3, sub: 0, exp: { m: 1, e: 3 } });
    bootStores();
    const player = usePlayerStore();
    const valid = secretLayerFoe(
      { realmId: REALM_ID, layer: 1 } as unknown as SecretRealmState,
      new RandomService(mulberry32(7)),
    ).snap;
    player.secretRealm = { ...(inRealm(valid) as unknown as SecretRealmState) };
    sanitizeOfflineInputs();
    expect(player.secretRealm, "秘境界面本身是合法的，修形不该把整块秘境作废").not.toBeNull();
    expect(player.secretRealm?.foe, "合法 foe 被修形丢掉了 —— 玩家会白丢已掷定的敌人").toEqual(
      valid,
    );
    expect(() => secretLayerPreview(player.secretRealm!)).not.toThrow();
  });
});

describe("F46 · 修形链的异常传播：一处失败不该存掉整段离线收益", () => {
  it("foe 坏掉时，2 小时离线的修为仍要入账", () => {
    seedOfflineGame(null);
    bootStores();
    const before = toNum(usePlayerStore().exp);
    engine.start();
    const after = toNum(usePlayerStore().exp);
    expect(
      after,
      "修形在 player 就抛了，settleOffline 被跳过；而 lastActiveAt 已被推平 —— 这段离线收益再也补不回来",
    ).toBeGreaterThan(before);
  });

  it("F42 的坏形状仍能让 settleReturn 抛错：修形链不能被第一站打断", () => {
    seedOfflineGame(null);
    seedSlice("market", { stock: [], stockedAt: 0, consign: null });
    bootStores();
    engine.start();
    expect(
      () => settleReturn(Date.now()),
      "engine.start 吞掉修形异常后，settleReturn 在未修形的 market 上抛错，" +
        "onMounted 再次在中途结束（F42 的症状复发）",
    ).not.toThrow();
    expect(
      useMarketStore().consign,
      "market 的修形根本没轮到 —— consign 仍是存档里的 null",
    ).toEqual([]);
  });

  it("故障注入：只把 foe 抹成 undefined，同一条链路就恢复（根因就是那一处守卫）", () => {
    seedOfflineGame(5);
    seedSlice("market", { stock: [], stockedAt: 0, consign: null });
    bootStores();
    const player = usePlayerStore();
    // 注入「修形成功」的样子：把不可读的 foe 作废后，重跑同一条启动链
    (player.secretRealm as { foe?: unknown }).foe = undefined;
    expect(() => sanitizeOfflineInputs()).not.toThrow();
    expect(() => settleReturn(Date.now())).not.toThrow();
    expect(useMarketStore().consign).toEqual([]);
    expect(useGameStore().started).toBe(true);
  });

  it("单站抛错不打断整条链：player 抛一次，market/quests 等后续站仍被修形", () => {
    seedSlice("market", { stock: [], stockedAt: 0, consign: null });
    seedSlice("quests", { titlesOwned: "ti_daozu" });
    bootStores();
    const player = usePlayerStore();
    const original = player.sanitize;
    player.sanitize = () => {
      throw new Error("模拟 player 修形失败");
    };
    try {
      expect(
        () => sanitizeOfflineInputs(),
        "一站抛错不许冒出去 —— 冒出去就轮到 engine.start 吞掉、后面十六站全不修",
      ).not.toThrow();
    } finally {
      player.sanitize = original;
    }
    expect(useMarketStore().consign, "market 的修形排在 player 之后，必须照跑").toEqual([]);
    expect(Array.isArray(useQuestsStore().titlesOwned), "quests 的修形也必须照跑").toBe(true);
    const recorded = useDiagStore().errors.filter((entry) => entry.info === "sanitize.store");
    expect(recorded, "链尾要统一报一次，不许静默吞").toHaveLength(1);
    expect(recorded[0]!.message, "报错要写清是哪一站失败").toContain("player");
  });
});
