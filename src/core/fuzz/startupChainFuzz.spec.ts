/**
 * 启动链 · 逐站修形隔离之后,结算链还剩哪些口子(F48/F49 + B34–B38)
 *
 * ## 为什么补这一组
 *
 * F46 把 `sanitizeOfflineInputs()` 改成 17 站逐个 try/catch,并写下三条承诺:
 * 「单站失败不打断整条链」「失败站保持原状」「任意一次修形失败不再连坐整段离线结算」
 * (`core/offline.ts` 文件头、commit 5afa7bed、invariants I14-1/I14-3)。
 * 前两条由 `startupRepairFuzz.spec` 守着;第三条没有任何判据 —— 而它守的正是
 * **隔离之后,谁来兜住"半修形"的档**。本文件把这条 link 拆成两段:
 *
 * ```text
 * 修形链尾  →  settleOffline(engine.start 里同一段 try)  →  game.stampActive(now)
 * 修形链尾  →  settleReturn(App.vue 的 onMounted,没有 try)
 * ```
 *
 * 判据不是「再跑一遍 F46 的坏形状」,而是用**故障注入**把"任意一站 sanitize 抛错"
 * 这个定义域真正走一遍:哪些站失败只会少修一片,哪些站失败会把结算一起带走。
 *
 * ## 输入空间
 *
 * ```text
 * 17 站 × sanitize 抛错(vi.spyOn 注入,一次一站)
 *   × 该站状态是否被结算消费(settleOffline / settleReturn)
 *   × 2h 离线归来(game.lastActiveAt = now - 2h,修为基准 1000)
 *   × 无注入对照组(同形状由真 sanitize 修好:修为 +1,513,505)
 * ```
 *
 * 另外覆盖四条「读档链的旁路」(导入 / 导出两段是修复前的旧读数):
 * ```text
 * 导入     : 盘上 game 分片为合法 JSON null(坏档,preflightScan 不隔离)
 *            → 本作自己导出的备份 skipped=[];inspectImportText 判关键分片缺失;
 *              欢迎页 importSaveText 接受;重载后 started=false,导入角色进不去
 * 导出     : 启动隔离掉的坏分片(preflightScan → corrupt.*)不进 skipped
 *            → B35 已修:导出点名该片,数据仍不含坏片,原文留在 corrupt.*
 * 多标签   : 只读页跳过 engine.start → 整条 sanitize 链不跑,坏档在渲染期抛
 *            → B34 已修:只读页也跑一次内存修形,写盘闸照挡,通报静音
 * 可见性   : hidden/beforeunload 时先盖章再刷盘;盘上最多落后一个盖章周期(B37)
 * ```
 *
 * ## 本文件记录的结论(详见 docs/verification/property-tests.md 第十五组)
 *
 * - B36(原 F47,边界·潜在):逐站隔离只保护修形链;`settleOffline` 消费的站一旦失败,
 *   整段离线收益仍被跳过,而 `engine.start` 随后仍 `stampActive(now)` —— F46 的
 *   「收益永久丢失」原样保留。`I14-3` 目前对"任一站"不成立。
 * - F48 真缺陷(潜在,已修):`settleReturn` 原先在 App.vue 的 onMounted 里没有 try;
 *   market/bounty/apprentice 任一站修形失败 → F42 症状(回调中断)复发。现由
 *   try/catch + `settle.return` 诊断兜住,onMounted 继续。
 * - F49 真缺陷(可达·坏档,已修):导入两个入口对同一份文件结论相反;且本作能导出
 *   「设置页拒收」的备份。`game:null` 接受后并不存在"由 sanitize 修成形"。现口径:
 *   game 严格要求对象且非 null;player 维持可修(缺栏/null → 默认角色)。
 * - B34 已修:只读页(多标签后来者)也跑一次 `repairReaderSaveShape()`(纯内存),
 *   坏档不再在渲染期抛;修形引起的「写入被拦下」经静音开关吞掉,不误报成玩家操作。
 * - B35 已修:被隔离进 `corrupt.*` 的坏分片在导出时点名进 `skipped`,数据仍不含坏片。
 * - B37 观测边界:hidden/beforeunload 的盖章不保证与同一拍 flush 同批落盘。
 * - B38 边界:F49 只把 game 的 null/非对象判无效;`game:{}` / `game:[]` 仍是
 *   「对象」,两个入口都接受,导入后同样 `started=false` 停在欢迎页。
 *
 * ## 当前 17 站的自然形 Robustness(反空转)
 *
 * 同一轮另用两套生成器搜过:默认态 1,445 个(字段/嵌套路径 × 14 种坏 JSON 形状)
 * 与富状态 2,436 个(带真实历练会话/弟子/坊市/悬赏/背包/法宝),**没有任何一站
 * 的 sanitize 自然抛错**。故 B36/F48 是「等下一个 F46 类 bug 就复发」的潜在缺陷,
 * 本文件用故障注入把它们钉在可复现的最小输入上;若将来某站真的自己抛错,
 * 这两条会先红。
 *
 * 运行:`bun run test -- src/core/fuzz/startupChainFuzz.spec.ts`
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { nextTick } from "vue";
import { bootStores, installStorage } from "@/test/specKit";
import { readSource } from "@/test/readSource";
import { stripComments } from "@/test/stripComments";
import {
  blockSaveWrites,
  buildExportSnapshot,
  clearAllSave,
  dropPendingWrites,
  onBlockedSaveWrite,
  PERSISTED_STORES,
  persistConfig,
  prepareLocalSave,
  storageKey,
} from "@/utils/storage";
import { readSaveText } from "@/utils/crypto";
import { engine } from "@/core/engine";
import { sanitizeOfflineInputs } from "@/core/offline";
import { settleReturn } from "@/composables/useReturnSettle";
import {
  exportSaveSnapshot,
  importSaveText,
  inspectImportText,
  repairReaderSaveShape,
} from "@/core/save";
import { resetSaveReader, saveReader } from "@/core/singleWriter";
import { useGameStore } from "@/stores/game";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useLoreStore } from "@/stores/lore";
import { useDongfuStore } from "@/stores/dongfu";
import { useCultivationStore } from "@/stores/cultivation";
import { useInventoryStore } from "@/stores/inventory";
import { useQuestsStore } from "@/stores/quests";
import { useAdventureStore } from "@/stores/adventure";
import { useEndgameStore } from "@/stores/endgame";
import { useLoadoutsStore } from "@/stores/loadouts";
import { useSettingsStore } from "@/stores/settings";
import { useDiagStore } from "@/stores/diag";
import { usePacingTelemetry } from "@/stores/pacingTelemetry";
import { useMarketStore } from "@/stores/market";
import { useBountyStore } from "@/stores/bounty";
import { useApprenticeStore } from "@/stores/apprentice";
import { toNum } from "@/utils/gnum";
import { flushSaveWrites } from "@/utils/storage";
import { ACTIVE_STAMP_MS } from "@/data/constants";

const OFFLINE_HOURS = 2;

/** 把一份分片按导入路径的形态写进存储(persist 插件随后会水合它) */
function seedSlice(id: string, slice: unknown): void {
  localStorage.setItem(persistConfig(id).key, JSON.stringify(slice));
}

/** 2 小时前离开、已开局的档 —— 回来这一拍本应走 settleOffline */
function seedOffline(hours = OFFLINE_HOURS): void {
  seedSlice("game", {
    started: true,
    lastActiveAt: Date.now() - hours * 3_600_000,
    totalPlaySec: 0,
  });
  seedSlice("player", { major: 3, sub: 0, exp: { m: 1, e: 3 } });
}

/**
 * 修形链的 17 站,按 `core/offline.ts` 的调用顺序。
 *
 * 顺序本身是判据的一部分:一站失败后,**排在它后面**的站仍要照跑 —— F46 的
 * 缺陷正是「player 首站失败,后 16 站全不修」。
 */
const STATIONS = [
  { label: "player", use: usePlayerStore },
  { label: "resources", use: useResourcesStore },
  { label: "lore", use: useLoreStore },
  { label: "dongfu", use: useDongfuStore },
  { label: "cultivation", use: useCultivationStore },
  { label: "inventory", use: useInventoryStore },
  { label: "quests", use: useQuestsStore },
  { label: "adventure", use: useAdventureStore },
  { label: "endgame", use: useEndgameStore },
  { label: "loadouts", use: useLoadoutsStore },
  { label: "settings", use: useSettingsStore },
  { label: "game", use: useGameStore },
  { label: "diag", use: useDiagStore },
  { label: "pacing", use: usePacingTelemetry },
  { label: "market", use: useMarketStore },
  { label: "bounty", use: useBountyStore },
  { label: "apprentice", use: useApprenticeStore },
] as const;

/** 只读消费侧(nemeses / lastBattle.loot 是坏档白屏的两条真实读法) */
function consumerErrors(): string[] {
  const player = usePlayerStore();
  const adventure = useAdventureStore();
  const errors: string[] = [];
  try {
    player.nemeses.filter((n) => n.lossCount >= 3);
  } catch (e) {
    errors.push(`nemeses.filter: ${(e as Error).message}`);
  }
  try {
    // 故意走真实战报模板的读法:lastBattle 为空也应当由调用方兜住(这里只做探针)
    (adventure.lastBattle!.loot as unknown as unknown[]).map((x) => x);
  } catch (e) {
    errors.push(`lastBattle.loot.map: ${(e as Error).message}`);
  }
  return errors;
}

beforeEach(() => {
  vi.unstubAllGlobals();
  installStorage();
  dropPendingWrites();
  clearAllSave();
  resetSaveReader();
  /*
   * engine.start() 需要的浏览器面:只桩到能跑,不模拟时序。
   * setInterval 返回 1 只为让 engine.stop() 有东西可清。
   */
  vi.stubGlobal("document", {
    visibilityState: "visible",
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  });
  vi.stubGlobal("window", {
    setInterval: () => 1,
    clearInterval: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    setTimeout: () => 1,
    clearTimeout: () => undefined,
  });
});

afterEach(() => {
  engine.stop();
  vi.restoreAllMocks();
  resetSaveReader();
});

describe("F46 隔离矩阵 · 一次只让一站 sanitize 抛错", () => {
  for (const target of STATIONS) {
    it(`${target.label} 抛错:链不断、其余 16 站照修、诊断报出站名`, () => {
      seedOffline();
      bootStores();
      const calls: string[] = [];
      for (const station of STATIONS) {
        const store = station.use();
        const original = store.sanitize;
        if (station.label === target.label) {
          store.sanitize = () => {
            throw new Error(`injected:${station.label}`);
          };
        } else {
          store.sanitize = () => {
            calls.push(station.label);
            original.call(store);
          };
        }
      }
      expect(
        () => sanitizeOfflineInputs(),
        "一站抛错不许冒出去 —— 冒出去 engine.start 只会吞掉,后面十几站全不修",
      ).not.toThrow();
      const expectedLater = STATIONS.map((s) => s.label).filter((l) => l !== target.label);
      expect(calls, "失败站之后的每一站都必须照跑(顺序也不许乱)").toEqual(expectedLater);
      const recorded = useDiagStore().errors.filter((e) => e.info === "sanitize.store");
      expect(recorded, "链尾要统一报一次,不许静默吞").toHaveLength(1);
      expect(recorded[0]!.message, "报文必须点名失败的那一站").toContain(target.label);
      expect(recorded[0]!.message, "诊断里要带原始异常,便于定位").toContain(
        `injected:${target.label}`,
      );
    });
  }

  it("修形链的隔离是幂等的:同一站连续失败两次,诊断只累计次数不刷屏", () => {
    seedOffline();
    bootStores();
    const player = usePlayerStore();
    player.sanitize = () => {
      throw new Error("injected:player");
    };
    sanitizeOfflineInputs();
    sanitizeOfflineInputs();
    const recorded = useDiagStore().errors.filter((e) => e.info === "sanitize.store");
    expect(recorded, "同一类失败只该有一条诊断记录").toHaveLength(1);
    expect(recorded[0]!.count, "第二次失败应累计在同一行").toBe(2);
  });
});

describe("B36(原 F47) · 修形失败与离线结算之间没有隔离(现状钉住)", () => {
  it("cultivation 修形失败时,settleOffline 连坐、lastActiveAt 仍被推平", () => {
    seedOffline();
    seedSlice("cultivation", { buffs: null });
    bootStores();
    const cultivation = useCultivationStore();
    vi.spyOn(cultivation, "sanitize").mockImplementation(() => {
      throw new Error("injected:cultivation");
    });
    const player = usePlayerStore();
    const before = toNum(player.exp);
    engine.start();
    const after = toNum(player.exp);
    /*
     * 现状(缺陷):engine.start 的 catch 把 settleOffline 的异常吞掉,后面的
     * `game.stampActive(now)` 照跑 —— 这段离线收益永久丢失,与 F46 的症状相同。
     * 修好后本条要改成 `toBeGreaterThan(before)`;改登记时同步 I14-3 的措辞。
     */
    expect(after, "现状:结算被连坐,2h 修为 +0").toBe(before);
    const game = useGameStore();
    expect(
      Date.now() - game.lastActiveAt,
      "现状:lastActiveAt 已被推平到当下,这段缺席再也补不回来",
    ).toBeLessThan(60_000);
    const diag = useDiagStore().errors.filter((e) => e.info === "sanitize.store");
    expect(diag, "至少要在诊断里留下是哪一站把结算带走的").toHaveLength(1);
  });

  it("对照:同样的坏形状由真 sanitize 修好后,2h 离线修为照常入账", () => {
    seedOffline();
    seedSlice("cultivation", { buffs: null });
    bootStores();
    const player = usePlayerStore();
    const before = toNum(player.exp);
    engine.start();
    const after = toNum(player.exp);
    expect(after, "反空转:坏 buffs 不是缺陷本身,修好它就应该有收益").toBeGreaterThan(before);
    expect(useGameStore().started, "对照组的引擎必须真的启动").toBe(true);
  });
});

describe("F48 · settleReturn 自带兜底,半修形档不再打断 onMounted", () => {
  it("market 修形失败时 settleReturn 抛错,且抛的正是 F42 那条", () => {
    seedOffline();
    seedSlice("market", { stock: [], stockedAt: 0, consign: null });
    bootStores();
    const market = useMarketStore();
    vi.spyOn(market, "sanitize").mockImplementation(() => {
      throw new Error("injected:market");
    });
    engine.start();
    const game = useGameStore();
    expect(game.started, "engine.start 本身不会抛 —— 异常被它自己的 catch 吞了").toBe(true);
    let error: unknown = null;
    try {
      settleReturn(Date.now());
    } catch (e) {
      error = e;
    }
    /*
     * 行为层:settleReturn 本身仍会抛 —— 兜底在 App.vue 的调用点(F48 的边界:
     * "归来一拍"是页面生命周期,不该让每个调用方各自 copy 一份 try)。
     * 这条异常必须被 App 的 try/catch 接住;源码层判据见下一条。
     * 若哪天把兜底下沉进 settleReturn 本身,这里会绿 —— 同步删掉 App 的重复兜底。
     */
    expect(String(error), "半修形档仍能让 settleReturn 抛 —— 正是 App 需要兜底的原因").toContain(
      "consign.value is not iterable",
    );
    const diag = useDiagStore().errors.filter((e) => e.info === "sanitize.store");
    expect(diag, "失败站在诊断里应留名").toHaveLength(1);
  });

  it("回归:App.vue 的 settleReturn 在 try 内,catch 记 settle.return 并通报一次(旧实现红)", () => {
    const src = stripComments(readSource("src/App.vue"));
    const callAt = src.indexOf("settleReturn(Date.now())");
    expect(callAt, "App.vue 不再调用 settleReturn(Date.now()) —— 判据前提没了").toBeGreaterThan(-1);
    const tryAt = src.lastIndexOf("try {", callAt);
    const catchAt = src.indexOf("} catch (err)", callAt);
    expect(
      tryAt,
      "归来结算没有包在 try 里 —— 旧的 F42 现场:一处抛错打断整个 onMounted",
    ).toBeGreaterThan(-1);
    expect(catchAt, "归来结算没有对应的 catch —— 异常会冒出去打断 onMounted").toBeGreaterThan(
      callAt,
    );
    const catchBody = src.slice(catchAt, catchAt + 1200);
    expect(catchBody, "兜底必须进现有诊断通道(设置页可查、随导出走)").toContain(
      "recordRuntimeDiagnostic",
    );
    expect(catchBody, "诊断来源要能单独筛出来").toContain('info: "settle.return"');
    expect(catchBody, "兜底之后玩家要知道这一拍没结完").toContain("ui.toast");
  });

  it("对照:市场分片被真 sanitize 修好后,settleReturn 不抛", () => {
    seedOffline();
    seedSlice("market", { stock: [], stockedAt: 0, consign: null });
    bootStores();
    engine.start();
    expect(() => settleReturn(Date.now())).not.toThrow();
    expect(useMarketStore().consign, "清了").toEqual([]);
  });
});

describe("F49 · 导入两个入口同判:game 严格、player 维持可修", () => {
  /** 盘上 game 分片是**合法 JSON null** 的坏档:preflightScan 不隔离,导出也认为读得出来 */
  function seedNullGameSave(): void {
    localStorage.setItem(persistConfig("game").key, "null");
    localStorage.setItem(
      persistConfig("player").key,
      JSON.stringify({ major: 7, name: "旧人", sub: 0, exp: { m: 1, e: 3 } }),
    );
  }

  it("game:null 的坏档导出不再是「完整备份」,两个入口同判拒收", () => {
    seedNullGameSave();
    const snapshot = exportSaveSnapshot();
    const payload = JSON.parse(readSaveText(snapshot.text)) as {
      data: Record<string, unknown>;
      skipped?: string[];
    };
    /*
     * 导出层:一张 game:null 的档若声称完整,玩家会把它当成唯一保险带走 ——
     * 而它导入后永远停在欢迎页(started 不是修形修得出来的字段)。
     * 故 game 不可用时不写进 data,并在 skipped 里点名。
     */
    expect(snapshot.skipped, "game:null 必须让导出如实报缺片").toEqual(["game"]);
    expect(payload.data, "不可用的 game 分片不该装进备份").not.toHaveProperty("game");
    expect(payload.skipped, "缺片事实要随备份文件一起走").toEqual(["game"]);

    const inspect = inspectImportText(snapshot.text);
    expect(inspect?.missingCritical, "缺 game = 无法导入:started 修不回来").toBe(true);
    expect(inspect?.skipped).toContain("game");

    const err = importSaveText(snapshot.text);
    expect(err, "欢迎页与设置页必须同一结论:拒收").toContain("game");
    expect(
      localStorage.getItem(persistConfig("player").key),
      "被拒的导入不许动本机现有存档",
    ).not.toBeNull();
  });

  it("player:null 仍可导入:显式点名 skipped,但不置灰(修成默认角色)", () => {
    localStorage.setItem(persistConfig("game").key, JSON.stringify({ started: true }));
    localStorage.setItem(persistConfig("player").key, "null");
    const snapshot = exportSaveSnapshot();
    expect(snapshot.skipped, "player:null 仍随备份走,但要让玩家知道角色那块回默认").toEqual([
      "player",
    ]);
    const payload = JSON.parse(readSaveText(snapshot.text)) as { data: Record<string, unknown> };
    expect(payload.data.player, "player:null 原样保留,由读档修形救成默认角色").toBeNull();
    const inspect = inspectImportText(snapshot.text);
    expect(inspect?.skipped, "确认框要点名角色会回默认").toContain("player");
    expect(inspect?.missingCritical, "player 不是关键分片,不许把整份档挡在门外").toBe(false);
    expect(importSaveText(snapshot.text), "这份备份应当可以导入").toBeNull();
    bootStores();
    expect(useGameStore().started, "game 分片在,导入后应当直接进游戏(默认角色 + 其余分片)").toBe(
      true,
    );
    expect(usePlayerStore().major, "角色回默认,但游戏能进").toBe(0);
  });

  it("B38 现状:game:{} 这种「对象但没有 started」的坏档仍被两个入口接受", () => {
    const text = JSON.stringify({
      game: "xuanshu",
      version: 2,
      exportedAt: 1,
      data: { game: {}, player: { major: 7 } },
    });
    /*
     * F49 只把 null / 非对象判无效;`{}` 仍是对象,故设置页与欢迎页都放行。
     * 但 `started` 仍是 false —— 导入成功、重载回欢迎页,角色在盘上却进不去。
     * 与 F49 同因(门槛只看 typeof,不看这份档能不能开局),登记 B38 不修:
     * 彻底收口要判 `game.started === true`(或从 player 反推),属新设计决策。
     */
    expect(importSaveText(text), "现状:欢迎页接受这份 game:{} 的备份").toBeNull();
    expect(inspectImportText(text)?.missingCritical, "现状:设置页也不判它缺关键分片").toBe(false);
    bootStores();
    expect(
      useGameStore().started,
      "现状:导入成功却仍是未开局 —— 角色在盘上不可达,建号会覆盖它",
    ).toBe(false);
    expect(usePlayerStore().major).toBe(7);
  });
});

describe("B35 · 启动隔离掉的坏分片要进导出 skipped(已修)", () => {
  it("inventory 坏 JSON 被隔离:导出点名 skipped,数据里没有坏片,原文留在 corrupt.*", () => {
    const corruptRaw = "{坏掉的 JSON";
    localStorage.setItem(persistConfig("game").key, JSON.stringify({ started: true }));
    localStorage.setItem(persistConfig("player").key, JSON.stringify({ major: 3 }));
    localStorage.setItem(storageKey("inventory"), corruptRaw);
    const corrupted = prepareLocalSave();
    expect(corrupted, "启动扫描要先隔离坏分片").toContain("inventory");
    expect(localStorage.getItem(`corrupt.${storageKey("inventory")}`), "原文要留在备份键").toBe(
      corruptRaw,
    );
    const snapshot = buildExportSnapshot();
    expect(
      snapshot.skipped,
      "隔离掉的分片必须进 skipped —— 只看主键的导出会少一片却声称完整",
    ).toEqual(["inventory"]);
    expect(snapshot.payload.skipped, "缺片事实要随备份文件一起走").toEqual(["inventory"]);
    expect(snapshot.payload.data, "备份数据里不许掺坏片").not.toHaveProperty("inventory");
    expect(localStorage.getItem(`corrupt.${storageKey("inventory")}`), "隔离原文仍留本机").toBe(
      corruptRaw,
    );
    /*
     * 导出的声明要与导入确认框同一口径:玩家把这份备份带回来时,得先知道背包那块
     * 已经丢了 —— 而它不是关键分片,不能把整份备份挡在门外(与 F49 的 game 相对)。
     */
    const inspect = inspectImportText(exportSaveSnapshot().text);
    expect(inspect?.skipped, "导入确认框要点名背包会回默认").toContain("inventory");
    expect(inspect?.missingCritical, "背包缺失不是关键分片").toBe(false);
  });

  it("正常档 skipped 为空 —— 没有隔离记录就不许报缺片", () => {
    localStorage.setItem(persistConfig("game").key, JSON.stringify({ started: true }));
    localStorage.setItem(persistConfig("player").key, JSON.stringify({ major: 3 }));
    const snapshot = buildExportSnapshot();
    expect(snapshot.skipped, "正常档被报缺片会让玩家以为备份坏了").toEqual([]);
    expect("skipped" in snapshot.payload, "空 skipped 不该写进备份文件").toBe(false);
  });

  it("隔离后主键又被写者写回默认档,导出仍点名 —— 原始内容不在备份里", () => {
    localStorage.setItem(storageKey("inventory"), "{坏掉的 JSON");
    expect(prepareLocalSave(), "前提:坏片先被隔离").toContain("inventory");
    // 写者 5s 刷盘窗口里把修形后的默认背包落回主键:只看主键就会以为这片完好
    localStorage.setItem(storageKey("inventory"), JSON.stringify({ items: [] }));
    const snapshot = buildExportSnapshot();
    expect(snapshot.skipped, "备份里这份背包是默认值,不是玩家的原始内容").toEqual(["inventory"]);
    expect(snapshot.payload.data, "可解析的当前分片仍随备份走").toHaveProperty("inventory");
  });

  it("改名前的 corrupt.yunyin.* 不算本版缺片 —— 只认当前前缀的隔离", () => {
    localStorage.setItem(persistConfig("game").key, JSON.stringify({ started: true }));
    localStorage.setItem("corrupt.yunyin.inventory", "{更名前那份坏档");
    expect(
      buildExportSnapshot().skipped,
      "旧前缀的备份属于上一版存档;当前分片没坏,不许把这一版备份说成缺片",
    ).toEqual([]);
  });
});

describe("可见性 / 卸载 · 盖章必须落在刷盘之前", () => {
  /** 捕获引擎注册到 document/window 上的处理器(只收 addEventListener,不模拟其它 API) */
  function captureHandlers(): {
    doc: Record<string, Array<() => void>>;
    win: Record<string, Array<() => void>>;
    docObj: { visibilityState: string };
  } {
    const doc: Record<string, Array<() => void>> = {};
    const win: Record<string, Array<() => void>> = {};
    // 处理函数里读的是全局 document.visibilityState —— 必须让 docObj 就是被桩的那个对象
    const docObj = {
      visibilityState: "visible",
      addEventListener: (type: string, fn: () => void) => {
        (doc[type] ??= []).push(fn);
      },
      removeEventListener: () => undefined,
    };
    vi.stubGlobal("document", docObj);
    vi.stubGlobal("window", {
      setInterval: () => 1,
      clearInterval: () => undefined,
      addEventListener: (type: string, fn: () => void) => {
        (win[type] ??= []).push(fn);
      },
      removeEventListener: () => undefined,
      setTimeout: () => 1,
      clearTimeout: () => undefined,
    });
    return { doc, win, docObj };
  }

  it("hidden 时先 stampActive 再 flush —— 盘上的 lastActiveAt 不落后于内存", async () => {
    vi.unstubAllGlobals();
    installStorage();
    dropPendingWrites();
    const env = captureHandlers();
    seedSlice("game", { started: true, lastActiveAt: Date.now(), totalPlaySec: 0 });
    seedSlice("player", { major: 3, sub: 0, exp: { m: 1, e: 3 } });
    bootStores();
    engine.start();
    const player = usePlayerStore();
    player.name = "切后台前改的名字";
    await nextTick();
    const game = useGameStore();
    const now = Date.now();
    env.docObj.visibilityState = "hidden";
    for (const fn of env.doc.visibilitychange ?? []) fn();
    const storedPlayer = JSON.parse(
      readSaveText(localStorage.getItem(persistConfig("player").key)!),
    ) as { name: string };
    const firstGame = JSON.parse(
      readSaveText(localStorage.getItem(persistConfig("game").key)!),
    ) as { lastActiveAt: number };
    expect(storedPlayer.name, "切后台要把待刷队列写出去").toBe("切后台前改的名字");
    /*
     * 本次 flush 只写走**已经在队列里**的分片。hidden 里刚做的 stampActive 还要
     * 经 persist 插件订阅(Vue 调度器,异步)才进队列 —— 盘上这枚盖章来自上一次
     * 变更,最多落后一个 ACTIVE_STAMP_MS(5s)。方向是安全的:下次归来把这 ≤5s
     * 算作离线(多给一点挂机收益),不会把缺席算进游玩时长。登记见 B37。
     */
    expect(firstGame.lastActiveAt, "盘上的盖章不许跑到内存前面").toBeLessThanOrEqual(
      game.lastActiveAt,
    );
    expect(now - firstGame.lastActiveAt, "最多落后一个盖章周期").toBeLessThanOrEqual(
      ACTIVE_STAMP_MS + 1_000,
    );
    // 页面没被冻死时,订阅会在下一拍把队列排上,5s 的节流定时器照常落盘
    await nextTick();
    flushSaveWrites();
    const storedGame = JSON.parse(
      readSaveText(localStorage.getItem(persistConfig("game").key)!),
    ) as { lastActiveAt: number };
    expect(
      Math.abs(storedGame.lastActiveAt - game.lastActiveAt),
      "下一拍再刷盘时,hidden 的盖章必须落进去(不会永久丢)",
    ).toBeLessThanOrEqual(1);
  });

  it("beforeunload 同样先盖章再刷盘", async () => {
    vi.unstubAllGlobals();
    installStorage();
    dropPendingWrites();
    const env = captureHandlers();
    seedSlice("game", { started: true, lastActiveAt: Date.now(), totalPlaySec: 0 });
    seedSlice("player", { major: 3, sub: 0, exp: { m: 1, e: 3 } });
    bootStores();
    engine.start();
    const player = usePlayerStore();
    player.name = "离开前改的名字";
    await nextTick();
    for (const fn of env.win.beforeunload ?? []) fn();
    const storedPlayer = JSON.parse(
      readSaveText(localStorage.getItem(persistConfig("player").key)!),
    ) as { name: string };
    const storedGame = JSON.parse(
      readSaveText(localStorage.getItem(persistConfig("game").key)!),
    ) as { lastActiveAt: number };
    const game = useGameStore();
    expect(storedPlayer.name, "卸载前要把待刷队列写出去").toBe("离开前改的名字");
    // 同 hidden:本次 flush 写不到刚 stamp 的那一枚,但它方向安全且只差一个周期
    expect(storedGame.lastActiveAt).toBeLessThanOrEqual(game.lastActiveAt);
    expect(Date.now() - storedGame.lastActiveAt).toBeLessThanOrEqual(ACTIVE_STAMP_MS + 1_000);
  });
});

/*
 * B34 的回归放在**文件末尾**:第三条会打开只读页的写盘总闸(`blockSaveWrites()` 不可逆),
 * 后续用例若还指望写盘就会全红 —— 故本组必须是最后一段,别在它后面追加用例。
 */
describe("B34 · 只读页也跑一次内存修形(已修)", () => {
  /** 盘上「可解析但形状坏」的三片 —— 只读页此前一次修形都不跑 */
  function seedBadReaderSave(): void {
    seedSlice("game", { started: true, lastActiveAt: Date.now(), totalPlaySec: 0 });
    seedSlice("player", { major: 3, sub: 0, nemeses: null, linggen: null });
    seedSlice("adventure", { lastBattle: { loot: "x" } });
  }

  /** 本作键域里 17 个分片的盘上原文 —— 只读页的修形不许动它一个字节 */
  function diskSnapshot(): Record<string, string | null> {
    const snap: Record<string, string | null> = {};
    for (const id of PERSISTED_STORES) snap[id] = localStorage.getItem(storageKey(id));
    return snap;
  }

  it("同一份坏档:reader 修形后渲染不抛,writer 对照仍修形", () => {
    seedBadReaderSave();
    bootStores();
    saveReader.value = true;
    expect(consumerErrors(), "只读页对未修形的坏字段会在渲染期抛 —— 白屏").not.toHaveLength(0);

    const before = diskSnapshot();
    repairReaderSaveShape();
    expect(consumerErrors(), "只读页只需要修内存:修形后必须能安全浏览这份快照").toEqual([]);
    expect(diskSnapshot(), "修形自己不改盘(写盘闸在,也不许靠它)").toEqual(before);

    // writer 对照:盘上同一份坏档,engine.start() 的第一步仍是同一条修形链
    dropPendingWrites();
    bootStores();
    resetSaveReader();
    engine.start();
    expect(consumerErrors(), "writer 的修形行为不许被 B34 改动").toEqual([]);
  });

  it("接线:reader 分支走专用入口、writer 分支仍是 engine.start();入口内静音通报", () => {
    const app = stripComments(readSource("src/App.vue"));
    expect(app, "只读页没有走内存修形入口 —— B34 复发").toMatch(
      /saveReader\.value\)\s*\{\s*repairReaderSaveShape\(\)/,
    );
    expect(app, "写者分支不再启动引擎 —— writer 行为被改了").toMatch(
      /else\s*\{\s*engine\.start\(\)/,
    );
    const save = stripComments(readSource("src/core/save.ts"));
    expect(save, "只读页修形没有静音「写入被拦下」的通报 —— 会被误报成玩家操作没保存").toMatch(
      /export function repairReaderSaveShape\(\)[^}]*withBlockedSaveNoticeMuted\(\s*sanitizeOfflineInputs\s*\)/,
    );
  });

  it("生产路径:写盘闸拦住修形写入,且不弹「本页只读」,盘上一个字节不动", async () => {
    seedBadReaderSave();
    bootStores();
    saveReader.value = true;
    // main.ts 在只读页先 blockSaveWrites(),App 才挂载 —— 这里与之一致
    blockSaveWrites();
    const before = diskSnapshot();
    const notices: string[] = [];
    const off = onBlockedSaveWrite((key) => notices.push(key));
    try {
      repairReaderSaveShape();
      // persist 插件把修形后的 store 状态排进写盘队列(异步)—— 等它真的撞上闸
      await nextTick();
      flushSaveWrites();
      expect(consumerErrors(), "修形仍要生效:闸只挡写盘,不挡内存").toEqual([]);
      expect(notices, "启动修形不是玩家的操作:不许报成「这一步没有保存」").toEqual([]);
      expect(diskSnapshot(), "只读页的修形不许动盘上的存档").toEqual(before);
    } finally {
      off();
    }
  });
});
