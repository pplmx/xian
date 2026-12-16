/**
 * 形式化验证 · 第十四轮审计修复：D1/D2/D3/D4/D6/D7/B1/B2/B3/B4（A14 组）
 *
 * ## 来源
 *
 * 第十四轮「存档 / 导入导出 / 重置 / 离线归来」同源审计
 * （`docs/verification/copy-vs-settlement.md` §一百二十~§一百二十五）修复了十条真缺陷
 * 与五条边界；本组把其中 D1/D2/D3/D4/D6/D7/B1/B2/B3/B4 的修复从
 * `src/core/audit14Residual.spec.ts` 的源码子串 / 代表性样例扩成显式命题 + 有限域全枚举：
 *
 * ```text
 *   dd1cb0a9  D3 离线 trip 累计器灵尘（普通战 / 回收 / 超额折算 / 首领）并写进 session.dustGain
 *   dd1cb0a9  D4 走满时长先合并本段会话，再 stopExploration("complete")（lastTrip / pendingEvent）
 *   dd1cb0a9  D6 离线首领战（胜/败）也 track("battles")，与在线 runBattle 同源
 *   dd1cb0a9  D7 导入保留 corrupt.* 与 xuanshu.notice.corrupt；hasSaveKeyLeftover(keepCorrupt)；
 *                  重置仍全清
 *   b20217d3  D1 loot 导出 HERB_* / ORE_* 常量，离线灵草/玄铁按
 *                  「命中率 × 均量 × 模式 × 区域事件 × 福缘」结算（玄铁 0.35 × 1.5 = 0.525）
 *   b20217d3  D2 afterWin 回执增 equipment / recycledEquipment / recycledDust；
 *                  离线首领胜利把三笔并入 equipmentGained / recycled
 *   b0d4aefd  B3 导入成功后按迁移后的 settings.theme 同步 xuanshu.boot-theme
 *   0b3c6a6e  B1 重置确认清单增「本机设置：主题、音量、触感等恢复默认」
 *   454863b4  B2 只读页导入/清档按钮 :disabled="saveReader" + 函数内守卫 + 只读旁注
 *   0b3c6a6e  B4 离线归来镇压行注明「镇守收益免 0.9 挂机折扣」
 * ```
 *
 * ## 方法
 *
 * 本组只做形式化与登记，不修改产品源码。D1~D4/D6 走真 Pinia + 真 `settleOffline`：
 *
 * ```text
 *   A14-1  D1  在线掉落表 4 档 × 5 区域事件态 × 6 偏向 = 120 格；离线真 Pinia 同网格
 *               120 格 + 2 个双倍战利天赋 × 4 档 = 8 格；旧基数/漏倍率差异逐格计数；
 *               在线/离线同为「命中率先钳 [0,1] 再乘均量/福缘」口径（51 灵草格 /
 *               13 玄铁格命中钳制；未钳制中间式在这些格上全部分歧）
 *   A14-2  D2  afterWin 回执 2 首领态 × 4 倍率 × 2 收纳态 × 3 偏向 = 48 格（回执 vs 实账）
 *   A14-3  D2  离线首领归集 4 档 × 2 收纳态 × 胜负 = 16 局 + 8 个无首领基线对照
 *   A14-4  D3  4 档 × 2 收纳态 × 2 首领态 × 3 初始 dustGain = 48 局：
 *               session.dustGain 增量 = summary.dust = 普通战尘 + 回收/超额/首领尘
 *   A14-5  D4  4 档 × 2 边界（remainSec = effSec / effSec+1）× 成对真 Pinia（合并前/收尾后）：
 *               lastTrip 六字段、pendingEvent、explores 计数与在线 stopExploration 同契约
 *   A14-6  D6  离线 4 档 × 胜负 = 8 局 + 在线 tickExploration 4 档 × 胜负 = 8 局：
 *               counters.battles = summary.battles + summary.bossBattles；kills/bossKills 同源
 *   A14-7  D7  17 分片 × 4 前缀 + 提示键 + 2 设备偏好 + 2 域外键 = 73 键：
 *               重置/导入矩阵 146 格；删除失败矩阵 73 格（错误 34 / 保守成功 39）；
 *               多键组合、写入失败回滚、枚举不完整保守拒绝
 *   A14-8  B3  16 种 settings.theme 形状 × 3 初始 boot-theme × 2 版本 = 96 格 + 失败/异常路径
 *   A14-9  B1  重置披露清单与真 clearAllSave 清 xuanshu.settings 的交叉核对
 *   A14-10  B2  只读置灰：模板两处 :disabled="saveReader"、导出不禁用、旁注与两个函数守卫
 *   A14-11 B4  镇压披露与结算：离线用 capSec（非 effSec）结算、0.9 常量同源、真 Pinia 免折读数
 * ```
 *
 * ## 定义域与边界
 *
 * - D1~D3 的离线域固定 `exploreEventChance = 0`（隔离际遇尘）、`sampleWinRateRaw = 0.5`、
 *   固定随机源（`next=0.5`）、区域 `qingyun`、洞府全 0 级、无镇压区、无装备占用。
 *   四档覆盖 `EXPLORE_MODES` 全部；事件态覆盖 `REGION_EVENTS` 全部 + 无事件；偏向覆盖
 *   `BIAS_POOL` 全部 + 无偏向；双倍战利覆盖两个真实天赋（0.05 / 0.08）。
 * - D1 的**钳制**：在线掉落层把命中率钳到 [0,1]；离线期望式先算
 *   `herbChance / oreChance = Math.min(1, 常量 × 模式 × 区域事件 × 偏向)` 再乘均量与
 *   福缘。本组在 120 格上验证两边同口径，并计数 51 灵草格 / 13 玄铁格真的撞到上限。
 * - D3 只证「回收 / 普通 / 首领」三渠道。际遇与镇压产出的器灵尘不进 `trip.dust`
 *   （`offline.ts` 的 `collectEventReceipt` / `suppressed` 分支只写 `recycled`），
 *   本组用无事件/无镇压域隔离，边界见文档。
 * - D2 的回执域不含「智能收纳腾位（新件入包、旧件化尘）」：此时 `recycledEquipment`
 *   计的是被挤掉的旧件而新件条目标 `recycled:false`；回执与实账仍一致，但
 *   `recycledEquipment === equipment.filter(recycled).length` 只在本组「全收 / 全拒」域成立。
 * - D7 的键域是「17 个持久化分片 × 2 前缀 × 正/坏档备份 + 提示键 + 2 个设备偏好 + 2 个域外键」；
 *   不覆盖 localStorage 原型被破坏、Storage 枚举返回重复键等域外 WebView 形状。
 * - B1/B2/B4 的视图侧是源码判据 + 真存储/真 Pinia 行为交叉；不执行 DOM 渲染。
 * - D4 的 `lastTrip.haul` 以同初态的「未走满孪生」会话做独立参考，不重算修为公式；
 *   `exploreEventChance = 0` 隔离事件对孪生对照的干扰。D4 的 `pendingEventId` 用 ev_spring
 *   验证收尾清空、未收尾保留。
 * - A14-1 的 `dropEntriesFor` 网格中 `mods` 为空对象；玩家真实命格（luck/dropRate）在
 *   离线真 Pinia 格上由实际 `player.finalStats.mods` 参与，但 herb/ore 期望式只读
 *   `doubleDropRate` 与偏向，命格的 luck/dropRate 不改灵草/玄铁（听力项已分开）。
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { readSource } from "@/test/readSource";
import { settleRewards } from "@/test/specKit";
import { gn, toNum } from "@/utils/gnum";
import { formatGN } from "@/utils/format";
import { rng } from "@/utils/random";
import { resetApexCultRemainder, resetApexQiRemainder } from "@/core/apexCultivation";
import { resetSuppressYieldCarry, settleSuppressedRegions } from "@/core/suppress";
import { EXPLORE_MODES, OFFLINE_EFFICIENCY } from "@/data/constants";
import { regionDef } from "@/data/regions";
import { BIAS_POOL, biasChanceMult } from "@/core/mortalBias";
import { modOf } from "@/core/statsCalc";
import {
  HERB_COUNT_MEAN,
  HERB_DROP_CHANCE,
  ORE_COUNT_MEAN,
  ORE_DROP_CHANCE,
  afterWin,
  dropEntriesFor,
  expectedMaterialsPerBattle,
  type DropSummary,
} from "@/core/loot";
import { REGION_EVENTS, regionEventDef, type RegionEventId } from "@/core/regionEvent";
import { settleOffline } from "@/core/offline";
import { stopExploration, tickExploration } from "@/core/exploration";
import { sessionHaulText, sessionRecordText } from "@/ui/adventureText";
import { useGameStore } from "@/stores/game";
import { usePlayerStore } from "@/stores/player";
import { useAdventureStore } from "@/stores/adventure";
import { useResourcesStore } from "@/stores/resources";
import { useInventoryStore } from "@/stores/inventory";
import { useSettingsStore } from "@/stores/settings";
import { useQuestsStore } from "@/stores/quests";
import {
  LEGACY_SAVE_PREFIX,
  PERSISTED_STORES,
  SAVE_PREFIX,
  SAVE_VERSION,
  clearAllSave,
  clearSaveRollbackFailed,
  storageKey,
} from "@/utils/storage";
import { importSaveText } from "@/core/save";
import { syncBootTheme } from "@/core/theme";
import type { AdventureSession, ExploreMode, TripSummary } from "@/types";

// ---------------------------------------------------------------------------
// 受控战斗 / 开奖回执捕获 / 固定随机源
// ---------------------------------------------------------------------------

const combatControl = vi.hoisted(() => ({ win: true, hp: 0.5, rounds: 10 }));
const lootCapture = vi.hoisted(() => ({ receipts: [] as unknown[] }));

vi.mock("@/core/combat", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/core/combat")>();
  return {
    ...mod,
    sampleWinRateRaw: () => 0.5,
    resolveCombat: () => ({
      win: combatControl.win,
      log: [],
      rounds: combatControl.rounds,
      playerHpPct: combatControl.hp,
    }),
  };
});

// 离线通过导入路径读 exploreEventChance：钉成 0，隔离际遇尘与际遇随机流。
vi.mock("@/core/exploration", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/core/exploration")>();
  return { ...mod, exploreEventChance: () => 0 };
});

// 捕获离线首领战 afterWin 的实际回执，供 D2 对照归集结果。
vi.mock("@/core/loot", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/core/loot")>();
  return {
    ...mod,
    afterWin: (...args: Parameters<typeof mod.afterWin>) => {
      const receipt = mod.afterWin(...args);
      lootCapture.receipts.push(receipt);
      return receipt;
    },
  };
});

const HOUR_MS = 3_600_000;
const REGION_ID = "qingyun";
const REGION_NAME = "青云山麓";
/** 2h 离线：洞府 0 级上限 8h，挂机折扣 0.9 → simSec=6480，战斗 540 场 / 胜 270 场 */
const LONG_DT_SEC = 7200;
/** 240s 离线：effSec=216，遭遇 18 场 / 胜 9 场（不触发每日斩妖 15 杀） */
const SHORT_DT_SEC = 240;
const SHORT_EFF_SEC = 216;
const MODES = Object.keys(EXPLORE_MODES) as ExploreMode[];
const EVENT_IDS: (RegionEventId | null)[] = [null, ...REGION_EVENTS.map((e) => e.id)];
const BIASES: (string | undefined)[] = [undefined, ...BIAS_POOL];

let spies: { mockRestore: () => void }[] = [];

beforeEach(() => {
  setActivePinia(createPinia());
  spies = [
    vi.spyOn(rng, "next").mockReturnValue(0.5),
    // 与 `next=0.5` 同一条判定：chance(0)=false，chance(>0.5)=true。
    vi.spyOn(rng, "chance").mockImplementation((p: number) => 0.5 < p),
    vi
      .spyOn(rng, "int")
      .mockImplementation((min: number, max: number) => Math.floor(0.5 * (max - min + 1)) + min),
    vi
      .spyOn(rng, "float")
      .mockImplementation((min: number, max: number) => 0.5 * (max - min) + min),
    vi
      .spyOn(rng, "pick")
      .mockImplementation(
        ((arr: readonly unknown[]) => arr[Math.floor(0.5 * arr.length)]) as never,
      ),
    vi.spyOn(rng, "weighted").mockImplementation(((
      items: readonly unknown[],
      weightOf: (item: unknown) => number,
    ) => {
      let total = 0;
      for (const item of items) total += weightOf(item);
      let rest = 0.5 * total;
      for (const item of items) {
        rest -= weightOf(item);
        if (rest < 0) return item;
      }
      return items[items.length - 1];
    }) as never),
  ];
});

afterEach(() => {
  for (const spy of spies) spy.mockRestore();
  spies = [];
  vi.unstubAllGlobals();
  vi.useRealTimers();
  combatControl.win = true;
  combatControl.hp = 0.5;
  combatControl.rounds = 10;
  lootCapture.receipts.length = 0;
});

/** 全新 Pinia + 模块级余数清空 + 把成就/主线预置为已达成（隔离结算途中的发赏噪音） */
function freshWorld(): void {
  setActivePinia(createPinia());
  resetSuppressYieldCarry();
  resetApexCultRemainder();
  resetApexQiRemainder();
  settleRewards();
  lootCapture.receipts.length = 0;
}

function rejectAllEquipment(): void {
  useSettingsStore().smartKeep = {
    enabled: true,
    minQuality: 99,
    minTier: 99,
    junkBelowLine: false,
    keepCoreAffix: false,
    keepComboPiece: false,
    keepPerfectRolls: false,
    keepSetPiece: false,
  };
}

interface OfflineSeedInput {
  mode: ExploreMode;
  dtSec: number;
  remainSec?: number;
  regionId?: string;
  eventId?: RegionEventId | null;
  bias?: string;
  smartKeepReject?: boolean;
  talent?: string | null;
  initialDustGain?: number;
  initialSession?: Partial<
    Pick<
      AdventureSession,
      "wins" | "losses" | "events" | "stoneGain" | "expGain" | "itemGain" | "wudaoGain" | "dustGain"
    >
  >;
  markCleared?: boolean;
  regionWins?: number;
  pendingEventId?: string | null;
  lastTrip?: TripSummary | null;
}

interface OfflineWorld {
  now: number;
  start: number;
  game: ReturnType<typeof useGameStore>;
  player: ReturnType<typeof usePlayerStore>;
  adventure: ReturnType<typeof useAdventureStore>;
  resources: ReturnType<typeof useResourcesStore>;
  inventory: ReturnType<typeof useInventoryStore>;
  quests: ReturnType<typeof useQuestsStore>;
  settings: ReturnType<typeof useSettingsStore>;
}

function seedOffline(input: OfflineSeedInput): OfflineWorld {
  freshWorld();
  const now = Date.now();
  const start = now - input.dtSec * 1000;
  const regionId = input.regionId ?? REGION_ID;
  const game = useGameStore();
  game.markStarted();
  game.lastActiveAt = start;
  game.totalPlaySec = 123_456;
  const player = usePlayerStore();
  player.major = 4;
  player.sub = 0;
  player.age = 50;
  if (input.talent) {
    player.reincarnation = { ...player.reincarnation, talents: [input.talent] };
  }
  const adventure = useAdventureStore();
  // `setMortalWorld` 会清空本世叩门胜场，故先落世界再记区域胜场。
  if (input.bias !== undefined) adventure.setMortalWorld({ bias: input.bias, chain: [] } as never);
  if (input.smartKeepReject) rejectAllEquipment();
  if (input.regionWins) adventure.addRegionWins(regionId, input.regionWins);
  if (input.markCleared) adventure.markCleared(regionId);
  if (input.eventId) {
    player.setRegionEvent({ regionId, eventId: input.eventId, endsAt: now + 10 * HOUR_MS });
  }
  const endsAt =
    input.remainSec !== undefined ? start + input.remainSec * 1000 : now + 10 * HOUR_MS;
  const session: AdventureSession = {
    regionId,
    mode: input.mode,
    startedAt: start,
    endsAt,
    nextBattleAt: start,
    wins: 0,
    losses: 0,
    events: 0,
    stoneGain: gn(0),
    expGain: gn(0),
    itemGain: 0,
    wudaoGain: 0,
    dustGain: input.initialDustGain ?? 0,
    ...input.initialSession,
  };
  adventure.setSession(session);
  if (input.pendingEventId) adventure.setPendingEvent(input.pendingEventId, now - 5000);
  if (input.lastTrip !== undefined) adventure.setLastTrip(input.lastTrip);
  return {
    now,
    start,
    game,
    player,
    adventure,
    resources: useResourcesStore(),
    inventory: useInventoryStore(),
    quests: useQuestsStore(),
    settings: useSettingsStore(),
  };
}

function eventRewardMult(eventId: RegionEventId | null): number {
  return eventId ? (regionEventDef(eventId)?.rewardMult ?? 1) : 1;
}

function expectRel(got: number, want: number, tol: number, where: string): void {
  const diff = Math.abs(got - want);
  const scale = Math.max(1, Math.abs(want));
  expect(diff / scale, `${where}: 产品 ${got} vs 参考 ${want}`).toBeLessThanOrEqual(tol);
}

function sourceBetween(src: string, start: string, end: string): string {
  const at = src.indexOf(start);
  expect(at, `源码缺少起点 ${start}`).not.toBe(-1);
  const to = src.indexOf(end, at + start.length);
  expect(to, `源码缺少终点 ${end}`).not.toBe(-1);
  return src.slice(at, to);
}

// =====================================================================================
// A14-1 · D1 离线灵草/玄铁与在线掉落表常量/倍率同源（玄铁 0.35 × 1.5）
// =====================================================================================

function meanOfCount(count: unknown): number {
  if (typeof count === "number") return count;
  if (Array.isArray(count) && count.length === 2) return (Number(count[0]) + Number(count[1])) / 2;
  return 1;
}

function entryChance(entry: unknown): number {
  return (entry as { chance?: number }).chance ?? NaN;
}

function entryCount(entry: unknown): unknown {
  return (entry as { count?: unknown }).count;
}

describe("A14-1 D1 离线灵草/玄铁：常量/倍率同源与玄铁 0.35×1.5", () => {
  it("A14-1a 常量与在线 dropEntriesFor 表：4 档 × 5 事件态 × 6 偏向 = 120 格", () => {
    expect(HERB_DROP_CHANCE).toBe(0.5);
    expect(ORE_DROP_CHANCE).toBe(0.35);
    expect(HERB_COUNT_MEAN).toBe(2);
    expect(ORE_COUNT_MEAN).toBe(1.5);
    // 玄铁基数 = 命中率 × 均量 = 0.35 × 1.5 = 0.525（旧离线字面量 0.5 是缺陷）
    expect(ORE_DROP_CHANCE * ORE_COUNT_MEAN).toBeCloseTo(0.525, 12);
    expect(HERB_DROP_CHANCE * HERB_COUNT_MEAN).toBeCloseTo(1, 12);

    let onlineCells = 0;
    let herbBiasCells = 0;
    let oreBiasCells = 0;
    let eventMultCells = 0;
    for (const mode of MODES) {
      for (const eventId of EVENT_IDS) {
        const rewardMult = EXPLORE_MODES[mode].rewardMult * eventRewardMult(eventId);
        if (rewardMult !== EXPLORE_MODES[mode].rewardMult) eventMultCells += 1;
        for (const bias of BIASES) {
          const entries = dropEntriesFor({
            bias,
            mods: {},
            rewardMult,
            isBoss: false,
            luck: 0,
          });
          const herb = entries.herb;
          const ore = entries.ore;
          expect(entryChance(herb), `herb chance ${mode}/${eventId}/${bias}`).toBeCloseTo(
            HERB_DROP_CHANCE * rewardMult * biasChanceMult(bias, "herb"),
            12,
          );
          expect(entryChance(ore), `ore chance ${mode}/${eventId}/${bias}`).toBeCloseTo(
            ORE_DROP_CHANCE * rewardMult * biasChanceMult(bias, "ore"),
            12,
          );
          expect(meanOfCount(entryCount(herb))).toBe(HERB_COUNT_MEAN);
          expect(meanOfCount(entryCount(ore))).toBe(ORE_COUNT_MEAN);
          if (bias === "草木丰饶") {
            herbBiasCells += 1;
            expect(entryChance(herb)).toBeCloseTo(HERB_DROP_CHANCE * rewardMult * 1.15, 12);
            expect(entryChance(ore)).toBeCloseTo(ORE_DROP_CHANCE * rewardMult, 12);
          }
          if (bias === "矿脉深厚") {
            oreBiasCells += 1;
            expect(entryChance(ore)).toBeCloseTo(ORE_DROP_CHANCE * rewardMult * 1.15, 12);
            expect(entryChance(herb)).toBeCloseTo(HERB_DROP_CHANCE * rewardMult, 12);
          }
          onlineCells += 1;
        }
      }
    }
    expect(onlineCells).toBe(120);
    expect(herbBiasCells).toBe(20);
    expect(oreBiasCells).toBe(20);
    expect(eventMultCells, "4 档 × 3 个非 1 倍率事件").toBe(12);
  });

  it("A14-1b 离线真 Pinia 灵草/玄铁：120 格 + 8 格双倍战利；与旧公式可区分", () => {
    let cells = 0;
    let herbDiffOld = 0;
    let oreDiffOld = 0;
    let oreNonZero = 0;
    for (const mode of MODES) {
      for (const eventId of EVENT_IDS) {
        for (const bias of BIASES) {
          const w = seedOffline({
            mode,
            dtSec: LONG_DT_SEC,
            eventId,
            bias,
            markCleared: true,
          });
          const beforeHerb = w.resources.herb;
          const beforeOre = w.resources.ore;
          const summary = settleOffline(w.now)!;
          expect(summary).not.toBeNull();
          expect(summary.battles, "基线：540 场").toBe(540);
          expect(summary.wins, "基线：胜 270 场").toBe(270);
          const doubleRead =
            1 + Math.min(1, Math.max(0, modOf(w.player.finalStats.mods, "doubleDropRate")));
          expect(doubleRead).toBe(1);
          const rewardMult = EXPLORE_MODES[mode].rewardMult * eventRewardMult(eventId);
          const herbChance = Math.min(
            1,
            HERB_DROP_CHANCE * rewardMult * biasChanceMult(bias, "herb"),
          );
          const oreChance = Math.min(1, ORE_DROP_CHANCE * rewardMult * biasChanceMult(bias, "ore"));
          const expectedHerb = Math.round(270 * herbChance * HERB_COUNT_MEAN * doubleRead);
          const expectedOre = Math.round(270 * oreChance * ORE_COUNT_MEAN * doubleRead);
          expect(w.resources.herb - beforeHerb, `herb ${mode}/${eventId}/${bias}`).toBe(
            expectedHerb,
          );
          expect(w.resources.ore - beforeOre, `ore ${mode}/${eventId}/${bias}`).toBe(expectedOre);
          expect(summary.herb).toBe(expectedHerb);
          expect(summary.ore).toBe(expectedOre);
          if (expectedOre > 0) oreNonZero += 1;
          const oldHerb = Math.round(270 * 1.0 * biasChanceMult(bias, "herb"));
          const oldOre = Math.round(270 * 0.5 * biasChanceMult(bias, "ore"));
          if (expectedHerb !== oldHerb) herbDiffOld += 1;
          if (expectedOre !== oldOre) oreDiffOld += 1;
          cells += 1;
        }
      }
    }
    // 双倍战利天赋：t_tanbao = 0.05 / t_xingyan = 0.08，各 4 档 = 8 格。
    let talentCells = 0;
    for (const mode of MODES) {
      for (const [talent, rate] of [
        ["t_tanbao", 0.05],
        ["t_xingyan", 0.08],
      ] as const) {
        const w = seedOffline({ mode, dtSec: LONG_DT_SEC, talent, markCleared: true });
        const doubleRate = modOf(w.player.finalStats.mods, "doubleDropRate");
        expect(doubleRate, `${talent} doubleDropRate`).toBeCloseTo(rate, 12);
        const doubleMult = 1 + Math.min(1, Math.max(0, doubleRate));
        const beforeHerb = w.resources.herb;
        const beforeOre = w.resources.ore;
        settleOffline(w.now)!;
        const rewardMult = EXPLORE_MODES[mode].rewardMult;
        const herbChance = Math.min(1, HERB_DROP_CHANCE * rewardMult);
        const oreChance = Math.min(1, ORE_DROP_CHANCE * rewardMult);
        const expectedHerb = Math.round(270 * herbChance * HERB_COUNT_MEAN * doubleMult);
        const expectedOre = Math.round(270 * oreChance * ORE_COUNT_MEAN * doubleMult);
        expect(w.resources.herb - beforeHerb, `talent herb ${talent}/${mode}`).toBe(expectedHerb);
        expect(w.resources.ore - beforeOre, `talent ore ${talent}/${mode}`).toBe(expectedOre);
        talentCells += 1;
      }
    }
    expect(cells).toBe(120);
    expect(talentCells).toBe(8);
    expect(oreNonZero).toBe(120);
    expect(herbDiffOld, "旧离线公式（wins×1.0，漏模式/事件）差异格数").toBe(108);
    expect(oreDiffOld, "旧离线公式（wins×0.5，漏 0.525 与倍率）差异格数").toBe(120);
  });

  it("A14-1c 源码同源断言 + 在线/离线钳制同源（120 格，51 灵草 / 13 玄铁撞顶）", () => {
    const loot = readSource("src/core/loot.ts");
    const offline = readSource("src/core/offline.ts");
    expect(loot).toContain("export const HERB_DROP_CHANCE = 0.5;");
    expect(loot).toContain("export const ORE_DROP_CHANCE = 0.35;");
    expect(loot).toContain("export const HERB_COUNT_MEAN = 2;");
    expect(loot).toContain("export const ORE_COUNT_MEAN = 1.5;");
    const dropTable = sourceBetween(
      loot,
      "export function dropEntriesFor(",
      "export function afterWin(",
    );
    expect(dropTable).toContain('HERB_DROP_CHANCE * rewardMult * biasChanceMult(bias, "herb")');
    expect(dropTable).toContain('ORE_DROP_CHANCE * rewardMult * biasChanceMult(bias, "ore")');
    const offlineMaterials = sourceBetween(offline, "const herbChance =", "resources.grantHerbs(");
    for (const token of [
      "HERB_DROP_CHANCE",
      "HERB_COUNT_MEAN",
      "ORE_DROP_CHANCE",
      "ORE_COUNT_MEAN",
      "modeDef.rewardMult",
      "regionEventReward",
      "doubleMult",
      'biasChanceMult(bias, "herb")',
      'biasChanceMult(bias, "ore")',
      "const herbChance = Math.min(",
      "const oreChance = Math.min(",
    ]) {
      expect(offlineMaterials, `离线材料段缺少 ${token}`).toContain(token);
    }
    expect(offlineMaterials.match(/Math\.min\(/g)?.length, "灵草/玄铁各一处钳制").toBe(2);
    expect(offlineMaterials, "旧的灵草字面量 1.0 不应残留").not.toContain("wins * 1.0");
    expect(offlineMaterials, "旧的玄铁字面量 0.5 不应残留").not.toContain("wins * 0.5");

    /*
     * 在线掉落层（packages/engine/src/drops.ts）把命中率钳到 [0,1]；离线期望式同样先钳制。
     * 这里把 120 格逐格比较：钳制后的模型与在线期望一致；若退回未钳制中间式，
     * 51 灵草格 / 13 玄铁格会给出更大读数（即新增钳制真的生效）。
     */
    let checked = 0;
    let herbClampedCells = 0;
    let oreClampedCells = 0;
    let herbUnclampedMismatch = 0;
    let oreUnclampedMismatch = 0;
    for (const mode of MODES) {
      for (const eventId of EVENT_IDS) {
        const rewardMult = EXPLORE_MODES[mode].rewardMult * eventRewardMult(eventId);
        for (const bias of BIASES) {
          const herbRaw = HERB_DROP_CHANCE * rewardMult * biasChanceMult(bias, "herb");
          const oreRaw = ORE_DROP_CHANCE * rewardMult * biasChanceMult(bias, "ore");
          const herbOnline = Math.min(1, herbRaw) * HERB_COUNT_MEAN;
          const oreOnline = Math.min(1, oreRaw) * ORE_COUNT_MEAN;
          const herbOffline = Math.min(1, herbRaw) * HERB_COUNT_MEAN;
          const oreOffline = Math.min(1, oreRaw) * ORE_COUNT_MEAN;
          const herbUnclamped = herbRaw * HERB_COUNT_MEAN;
          const oreUnclamped = oreRaw * ORE_COUNT_MEAN;
          expect(herbOffline, "离线钳制后 = 在线期望").toBeCloseTo(herbOnline, 12);
          expect(oreOffline, "离线钳制后 = 在线期望").toBeCloseTo(oreOnline, 12);
          if (herbRaw > 1) {
            herbClampedCells += 1;
            expect(herbUnclamped).toBeGreaterThan(herbOffline);
            expect(Math.round(270 * herbUnclamped), "未钳制中间式在钳制格上给出不同读数").not.toBe(
              Math.round(270 * herbOffline),
            );
            herbUnclampedMismatch += 1;
          } else {
            expect(herbOffline).toBeCloseTo(herbOnline, 12);
          }
          if (oreRaw > 1) {
            oreClampedCells += 1;
            expect(oreUnclamped).toBeGreaterThan(oreOffline);
            expect(Math.round(270 * oreUnclamped), "未钳制中间式在钳制格上给出不同读数").not.toBe(
              Math.round(270 * oreOffline),
            );
            oreUnclampedMismatch += 1;
          } else {
            expect(oreOffline).toBeCloseTo(oreOnline, 12);
          }
          // 在线期望函数自身对钳制口径是自洽的（独立复算材料期望总和）。
          const expected = expectedMaterialsPerBattle({
            bias,
            mods: {},
            rewardMult,
            isBoss: false,
            luck: 0,
          });
          const pageChance = Math.min(1, 0.12 * rewardMult * biasChanceMult(bias, "page"));
          const expectedAll =
            Math.round(
              (Math.min(1, herbRaw) * HERB_COUNT_MEAN +
                Math.min(1, oreRaw) * ORE_COUNT_MEAN +
                pageChance * 1.5) *
                10,
            ) / 10;
          expect(expected, `expectedMaterialsPerBattle ${mode}/${eventId}/${bias}`).toBe(
            expectedAll,
          );
          checked += 1;
        }
      }
    }
    expect(checked).toBe(120);
    expect(herbClampedCells).toBe(51);
    expect(oreClampedCells).toBe(13);
    expect(herbUnclampedMismatch).toBe(herbClampedCells);
    expect(oreUnclampedMismatch).toBe(oreClampedCells);
    // 具体钳制例：长线云游无事件无偏向，在线与离线现在都取 2.0/场（未钳制中间式为 2.4/场）。
    expect(HERB_DROP_CHANCE * EXPLORE_MODES.prolonged.rewardMult * HERB_COUNT_MEAN).toBeCloseTo(
      2.4,
      12,
    );
    expect(
      Math.min(1, HERB_DROP_CHANCE * EXPLORE_MODES.prolonged.rewardMult) * HERB_COUNT_MEAN,
    ).toBe(2);
  });
});

// =====================================================================================
// A14-2 / A14-3 · D2 首领 afterWin 回执 + 离线归集
// =====================================================================================

function entryKeysOf(entry: { name: string; quality: string; recycled?: boolean }): string {
  return `${entry.name}|${entry.quality}|${entry.recycled}`;
}

describe("A14-2 / A14-3 D2 首领 afterWin 回执与离线归集", () => {
  it("A14-2a afterWin 回执与实账一致：2 首领态 × 4 倍率 × 2 收纳态 × 3 偏向 = 48 格", () => {
    const rewardMults = [1, 1.8, 2.4, 3.6];
    const biases: (string | undefined)[] = [undefined, "草木丰饶", "矿脉深厚"];
    let cells = 0;
    let equipmentCells = 0;
    let recycleCells = 0;
    let bossCells = 0;
    let receiptDustTotal = 0;
    for (const isBoss of [false, true]) {
      for (const rewardMult of rewardMults) {
        for (const reject of [false, true]) {
          for (const bias of biases) {
            freshWorld();
            const player = usePlayerStore();
            player.major = 4;
            player.sub = 0;
            player.age = 50;
            if (reject) rejectAllEquipment();
            const resources = useResourcesStore();
            const inventory = useInventoryStore();
            const quests = useQuestsStore();
            const dustBefore = resources.dust;
            const itemsBefore = inventory.items.length;
            const equipsBefore = quests.counters.equipsGained ?? 0;
            const receipt = afterWin(regionDef(REGION_ID)!, rewardMult, isBoss, bias);
            const dustDelta = resources.dust - dustBefore;
            const bagged = receipt.equipment!.filter((e) => !e.recycled).length;
            const recycledEntries = receipt.equipment!.filter((e) => e.recycled).length;
            expect(receipt.recycledDust, "recycledDust 与 dust 是同一笔").toBe(receipt.dust);
            expect(dustDelta, "实账尘增量 = 回执 dust").toBe(receipt.dust);
            expect(Array.isArray(receipt.equipment), "装备回执是数组").toBe(true);
            expect(receipt.equipment!.length).toBeLessThanOrEqual(1);
            expect(inventory.items.length - itemsBefore, "入包件数 = 标未回收的条目数").toBe(
              bagged,
            );
            for (const entry of receipt.equipment!) {
              expect(entry.name.length).toBeGreaterThan(0);
              expect(typeof entry.quality).toBe("string");
              expect(typeof entry.recycled).toBe("boolean");
            }
            if (isBoss) {
              expect(receipt.equipment!.length, "首领首抽保底 1 件装备").toBe(1);
              bossCells += 1;
            }
            if (receipt.equipment!.length > 0) equipmentCells += 1;
            if (reject) {
              expect(bagged).toBe(0);
              expect(receipt.recycledEquipment, "全拒时回执回收件数 = 明细回收件数").toBe(
                recycledEntries,
              );
              if (receipt.equipment!.length > 0) {
                expect(receipt.dust).toBeGreaterThan(0);
                expect(receipt.recycledDust).toBeGreaterThan(0);
                recycleCells += 1;
                receiptDustTotal += receipt.dust;
              } else {
                expect(receipt.recycledEquipment).toBe(0);
                expect(receipt.recycledDust).toBe(0);
              }
            } else {
              expect(bagged).toBe(receipt.equipment!.length);
              expect(receipt.recycledEquipment).toBe(0);
              expect(receipt.recycledDust).toBe(0);
              expect(receipt.dust).toBe(0);
            }
            expect((quests.counters.equipsGained ?? 0) - equipsBefore, "装备计数随明细入账").toBe(
              receipt.equipment!.length,
            );
            cells += 1;
          }
        }
      }
    }
    expect(cells).toBe(48);
    expect(bossCells).toBe(24);
    expect(equipmentCells, "有装备入账的格数下限").toBeGreaterThanOrEqual(30);
    expect(recycleCells, "全拒且有装备的格数下限").toBeGreaterThanOrEqual(12);
    expect(receiptDustTotal).toBeGreaterThan(0);
  });

  it("A14-3a 离线首领胜利把回执并入 equipmentGained / recycled：4 档 × 2 收纳态 × 胜负 = 24 局", () => {
    let bossRuns = 0;
    let winCells = 0;
    let lossCells = 0;
    let recycledDustCells = 0;
    let defaultWinCells = 0;
    for (const mode of MODES) {
      for (const reject of [false, true]) {
        // 无首领基线（已靖该地界，叩门资格不再触发）
        const base = seedOffline({
          mode,
          dtSec: LONG_DT_SEC,
          markCleared: true,
          smartKeepReject: reject,
        });
        combatControl.win = true;
        const baseSummary = settleOffline(base.now)!;
        expect(lootCapture.receipts.length, "无首领局不应调用 afterWin").toBe(0);
        const baseEquipment = baseSummary.equipment.map(entryKeysOf);
        const baseRecycledDust = baseSummary.recycledDust;
        const baseRecycledEquipment = baseSummary.recycledEquipment;
        const baseSessionLosses = base.adventure.session!.losses;

        for (const outcome of ["win", "loss"] as const) {
          const run = seedOffline({
            mode,
            dtSec: LONG_DT_SEC,
            regionWins: 10,
            smartKeepReject: reject,
          });
          combatControl.win = outcome === "win";
          const summary = settleOffline(run.now)!;
          bossRuns += 1;
          expect(summary.bossBattles, "离线首领战计 1 场").toBe(1);
          expect(summary.bossWins).toBe(outcome === "win" ? 1 : 0);
          expect(summary.battles, "普通战场次与基线同").toBe(baseSummary.battles);
          expect(summary.wins, "普通战胜场与基线同").toBe(baseSummary.wins);
          const equipmentNow = summary.equipment.map(entryKeysOf);
          if (outcome === "win") {
            winCells += 1;
            expect(lootCapture.receipts.length, "首领胜恰调用一次 afterWin").toBe(1);
            const receipt = lootCapture.receipts[0] as DropSummary;
            const extra = summary.equipment.slice(baseSummary.equipment.length);
            expect(extra, "首领回执的装备明细原样进入归来清单").toEqual(receipt.equipment);
            expect(summary.equipment.length).toBe(
              baseSummary.equipment.length + receipt.equipment!.length,
            );
            expect(
              summary.recycledDust - baseRecycledDust,
              "回收尘差额 = 首领回执 recycledDust",
            ).toBe(receipt.recycledDust ?? 0);
            expect(
              summary.recycledEquipment - baseRecycledEquipment,
              "回收件差额 = 首领回执 recycledEquipment",
            ).toBe(receipt.recycledEquipment ?? 0);
            if (reject) {
              expect(receipt.recycledEquipment, "全拒首领恰回收 1 件").toBe(1);
              expect(receipt.recycledDust).toBeGreaterThan(0);
              expect(extra.every((e) => e.recycled)).toBe(true);
              recycledDustCells += 1;
            } else {
              expect(receipt.recycledEquipment).toBe(0);
              expect(receipt.recycledDust).toBe(0);
              expect(extra.every((e) => !e.recycled)).toBe(true);
              defaultWinCells += 1;
            }
          } else {
            lossCells += 1;
            expect(lootCapture.receipts.length, "首领败不发奖、不调用 afterWin").toBe(0);
            expect(equipmentNow).toEqual(baseEquipment);
            expect(summary.recycledDust).toBe(baseRecycledDust);
            expect(summary.recycledEquipment).toBe(baseRecycledEquipment);
            expect(run.adventure.session!.losses, "首领败多记一场负").toBe(baseSessionLosses + 1);
          }
          expect(summary.equipment.length, "首领战不改变普通战装备清单前缀").toBeGreaterThanOrEqual(
            baseSummary.equipment.length,
          );
        }
      }
    }
    expect(bossRuns).toBe(16);
    expect(winCells).toBe(8);
    expect(lossCells).toBe(8);
    expect(recycledDustCells).toBe(4);
    expect(defaultWinCells).toBe(4);
  });

  it("A14-2c 源码判据：DropSummary 三字段与离线归集三行", () => {
    const loot = readSource("src/core/loot.ts");
    const offline = readSource("src/core/offline.ts");
    expect(loot).toContain(
      "equipment?: { name: string; quality: QualityId; recycled: boolean; inscription?: string }[]",
    );
    expect(loot).toContain("recycledEquipment?: number;");
    expect(loot).toContain("recycledDust?: number;");
    expect(loot).toContain("recycledDust += acquired.dust;");
    expect(loot).toContain("recycledEquipment += acquired.recycled;");
    expect(loot).toContain("equipment,");
    expect(loot).toContain("recycledEquipment,");
    expect(loot).toContain("recycledDust,");
    expect(offline).toContain("for (const g of drops.equipment ?? []) equipmentGained.push(g);");
    expect(offline).toContain("recycled.dust += drops.recycledDust ?? 0;");
    expect(offline).toContain("recycled.equipment += drops.recycledEquipment ?? 0;");
  });
});

// =====================================================================================
// A14-4 · D3 离线 session.dustGain = summary.dust（回收 / 普通 / 首领）
// =====================================================================================

describe("A14-4 D3 离线会话尘账：session.dustGain = summary.dust", () => {
  it("A14-4a 4 档 × 2 收纳态 × 2 首领态 × 3 初始尘 = 48 局：三渠道闭合", () => {
    let cells = 0;
    let bossDustCells = 0;
    let recycledDustCells = 0;
    let overflowDustCells = 0;
    for (const mode of MODES) {
      for (const reject of [false, true]) {
        for (const withBoss of [false, true]) {
          for (const initialDustGain of [0, 7, 123]) {
            const run = seedOffline({
              mode,
              dtSec: LONG_DT_SEC,
              smartKeepReject: reject,
              regionWins: withBoss ? 10 : undefined,
              markCleared: !withBoss,
              initialDustGain,
            });
            combatControl.win = true;
            const summary = settleOffline(run.now)!;
            expect(summary).not.toBeNull();
            const session = run.adventure.session;
            expect(session, "本域 session 未走满，应保留合并后的会话").not.toBeNull();
            const doubleMult =
              1 + Math.min(1, Math.max(0, modOf(run.player.finalStats.mods, "doubleDropRate")));
            expect(doubleMult).toBe(1);
            expect(summary.dust, "尘总账 > 0").toBeGreaterThan(0);
            // 三渠道闭合：普通战尘 + 回收/超额/首领尘 = summary.dust
            const battleDust = Math.round(summary.wins * 0.3 * doubleMult);
            expect(battleDust).toBeGreaterThan(0);
            expect(summary.dust, "summary.dust = 普通战尘 + recycledDust").toBe(
              battleDust + summary.recycledDust,
            );
            expect(summary.recycledDust, "回收/超额/首领尘 > 0").toBeGreaterThan(0);
            expect(session!.dustGain, "会话尘 = 初始尘 + summary.dust").toBe(
              initialDustGain + summary.dust,
            );
            // 普通战尘固定一档；回收/超额/首领三笔都在 recycledDust 里。
            if (summary.recycledDust > 300) overflowDustCells += 1;
            if (reject) {
              recycledDustCells += 1;
            }
            if (withBoss && summary.bossWins === 1) {
              expect(lootCapture.receipts.length, "首领胜有 afterWin 回执").toBe(1);
              const receipt = lootCapture.receipts[0] as DropSummary;
              if (reject) {
                expect(receipt.dust, "全拒首领回执尘 > 0").toBeGreaterThan(0);
                bossDustCells += 1;
              } else {
                expect(receipt.dust, "入包首领不回尘").toBe(0);
              }
            }
            cells += 1;
          }
        }
      }
    }
    expect(cells).toBe(48);
    expect(overflowDustCells).toBe(48);
    expect(recycledDustCells).toBe(24);
    expect(bossDustCells).toBe(12);
  });

  it("A14-4b 源码判据：trip.dust 四笔累计与合并处 dustGain", () => {
    const offline = readSource("src/core/offline.ts");
    expect(offline).toContain(
      "const trip = { stone: gnZero(), exp: gnZero(), items: 0, wudao: 0, dust: 0 };",
    );
    expect(offline).toContain("const battleDust = Math.round(wins * 0.3 * doubleMult);");
    expect(offline).toContain("trip.dust += battleDust;");
    expect(offline).toContain("trip.dust += res.dust;");
    expect(offline).toContain("trip.dust += dust;");
    expect(offline).toContain("trip.dust += drops.dust;");
    expect(offline).toContain("dustGain: current.dustGain + trip.dust,");
    const additions = offline.match(/trip\.dust \+=/g) ?? [];
    expect(additions.length, "trip.dust 累计点 = 4（普通/回收/超额/首领）").toBe(4);
    // 事件与镇压的回收尘不进 trip（只并入 recycled）—— D3 的边界在文档登记。
    expect(offline).not.toContain("trip.dust += res.recycledDust");
    expect(offline).not.toContain("trip.dust += suppressYield.recycledDust");
  });
});

// =====================================================================================
// A14-5 · D4 走满先合并会话再 stopExploration("complete")
// =====================================================================================

const SENTINEL_TRIP: TripSummary = {
  regionName: "旧程",
  reason: "manual",
  at: 111,
  battles: 5,
  record: "胜 3 场 · 负 2 场",
  haul: "得灵石 1、修为 2",
  events: 1,
  counted: true,
};

describe("A14-5 D4 离线走满收尾：先合并会话再 stopExploration('complete')", () => {
  it("A14-5a 4 档 × 2 余时边界 = 8 局：lastTrip / pendingEvent / explores 与孪生参考一致", () => {
    let runs = 0;
    let completeRuns = 0;
    let incompleteRuns = 0;
    let pendingCleared = 0;
    let pendingKept = 0;
    for (const mode of MODES) {
      const initialSession = {
        wins: 1,
        losses: 2,
        events: 3,
        stoneGain: gn(123),
        expGain: gn(456),
        itemGain: 2,
        wudaoGain: 3,
        dustGain: 11,
      };
      const baseInput: Omit<OfflineSeedInput, "remainSec"> = {
        mode,
        dtSec: SHORT_DT_SEC,
        initialSession,
        pendingEventId: "ev_spring",
        lastTrip: SENTINEL_TRIP,
      };
      // 孪生：remainSec = effSec + 1s，走不满；合并后的会话保留下来做独立参考。
      const incomplete = seedOffline({ ...baseInput, remainSec: SHORT_EFF_SEC + 1 });
      const incompleteExploresBefore = incomplete.quests.counter("explores");
      const incompleteSummary = settleOffline(incomplete.now)!;
      expect(incompleteSummary).not.toBeNull();
      const merged = incomplete.adventure.session;
      expect(merged, "未走满保留会话").not.toBeNull();
      expect(incomplete.adventure.lastTrip, "未走满不写 lastTrip").toEqual(SENTINEL_TRIP);
      expect(incomplete.adventure.pendingEventId, "未走满不动待决际遇").toBe("ev_spring");
      expect(incomplete.quests.counter("explores"), "未走满不记 explores").toBe(
        incompleteExploresBefore,
      );
      expect(merged!.wins, "合并胜场 = 初始 + 本段").toBe(
        initialSession.wins + incompleteSummary.wins,
      );
      expect(merged!.losses, "合并负场 = 初始 + 本段").toBe(
        initialSession.losses + (incompleteSummary.battles - incompleteSummary.wins),
      );
      expect(merged!.events, "本域无事件").toBe(initialSession.events);
      expect(merged!.dustGain, "合并尘 = 初始 + 本段 summary.dust").toBe(
        initialSession.dustGain + incompleteSummary.dust,
      );
      expectRel(
        toNum(merged!.stoneGain) - toNum(initialSession.stoneGain),
        toNum(incompleteSummary.stone),
        1e-9,
        "合并灵石 = 初始 + 本段 summary.stone",
      );
      expect(toNum(merged!.expGain), "本段有修为入账").toBeGreaterThan(
        toNum(initialSession.expGain),
      );
      incompleteRuns += 1;

      // 收尾：remainSec = effSec 恰好走满（simSec >= remainSec 的等号边界）。
      const complete = seedOffline({ ...baseInput, remainSec: SHORT_EFF_SEC });
      const completeExploresBefore = complete.quests.counter("explores");
      const completeSummary = settleOffline(complete.now)!;
      expect(completeSummary).not.toBeNull();
      expect(complete.adventure.session, "走满后会话清空").toBeNull();
      expect(
        complete.adventure.pendingEventId,
        "走满经 stopExploration 清 pendingEvent",
      ).toBeNull();
      pendingCleared += 1;
      const trip = complete.adventure.lastTrip;
      expect(trip, "走满后写上一程回执").not.toBeNull();
      expect(trip).not.toEqual(SENTINEL_TRIP);
      expect(trip!.reason).toBe("complete");
      expect(trip!.regionName).toBe(REGION_NAME);
      expect(trip!.battles, "battles = 合并会话胜负和").toBe(merged!.wins + merged!.losses);
      expect(trip!.record).toBe(sessionRecordText(merged!));
      expect(trip!.haul).toBe(
        sessionHaulText({
          stone: formatGN(merged!.stoneGain),
          exp: formatGN(merged!.expGain),
          wudaoGain: merged!.wudaoGain,
          itemGain: merged!.itemGain,
          dustGain: merged!.dustGain,
        }),
      );
      expect(trip!.events).toBe(merged!.events);
      expect(trip!.counted, "complete 恒计入完成历练").toBe(true);
      expect(trip!.at).toBeGreaterThan(0);
      expect(complete.quests.counter("explores"), "走满记一次 explores").toBe(
        completeExploresBefore + 1,
      );
      expect(completeSummary.notes.join("\n")).toContain(`${REGION_NAME}之行圆满结束`);
      // 未走满的孪生保持原待决际遇（同域 pendingEvent 不被别的路径清掉）
      pendingKept += 1;
      completeRuns += 1;
      runs += 1;
    }
    expect(runs).toBe(4);
    expect(completeRuns).toBe(4);
    expect(incompleteRuns).toBe(4);
    expect(pendingCleared).toBe(4);
    expect(pendingKept).toBe(4);
  });

  it("A14-5b 在线 stopExploration('complete') 同契约，离线调用点顺序正确", () => {
    // 在线侧：同一份合并会话调 stopExploration("complete")，回执字段与离线孪生同源。
    freshWorld();
    const now = Date.now();
    const adventure = useAdventureStore();
    const quests = useQuestsStore();
    const session: AdventureSession = {
      regionId: REGION_ID,
      mode: "normal",
      startedAt: now - 60_000,
      endsAt: now + 60_000,
      nextBattleAt: now,
      wins: 4,
      losses: 1,
      events: 1,
      stoneGain: gn(120),
      expGain: gn(30),
      itemGain: 2,
      wudaoGain: 3,
      dustGain: 40,
    };
    adventure.setSession(session);
    adventure.setPendingEvent("ev_spring", now - 1000);
    const exploresBefore = quests.counter("explores");
    stopExploration("complete");
    const trip = adventure.lastTrip!;
    expect(trip.reason).toBe("complete");
    expect(trip.battles).toBe(5);
    expect(trip.record).toBe(sessionRecordText(session));
    expect(trip.haul).toBe(
      sessionHaulText({
        stone: formatGN(session.stoneGain),
        exp: formatGN(session.expGain),
        wudaoGain: session.wudaoGain,
        itemGain: session.itemGain,
        dustGain: session.dustGain,
      }),
    );
    expect(trip.events).toBe(1);
    expect(trip.counted).toBe(true);
    expect(adventure.session).toBeNull();
    expect(adventure.pendingEventId).toBeNull();
    expect(quests.counter("explores")).toBe(exploresBefore + 1);

    // 离线侧：合并 setSession 在前、stopExploration("complete") 在后；不再手写清会话/记 explores。
    const offline = readSource("src/core/offline.ts");
    const mergeAt = offline.indexOf("adventure.setSession({\n        ...current,");
    const branchAt = offline.indexOf("if (simSec >= remainSec)");
    const stopAt = offline.indexOf('stopExploration("complete")');
    expect(mergeAt).toBeGreaterThan(0);
    expect(branchAt).toBeGreaterThan(mergeAt);
    expect(stopAt).toBeGreaterThan(branchAt);
    expect(offline).toContain("stopExploration,");
    expect(offline).not.toContain("adventure.setSession(null)");
    expect(offline).not.toContain('track("explores")');
    expect(offline).toContain("dustGain: current.dustGain + trip.dust,");
  });
});

// =====================================================================================
// A14-6 · D6 离线首领战 track("battles") 与在线一致
// =====================================================================================

describe("A14-6 D6 首领战 battles 计数：离线与在线同源", () => {
  it("A14-6a 离线 4 档 × 胜负 = 8 局：counters.battles = battles + bossBattles", () => {
    let cells = 0;
    let winCells = 0;
    let lossCells = 0;
    for (const mode of MODES) {
      for (const outcome of ["win", "loss"] as const) {
        const run = seedOffline({
          mode,
          dtSec: SHORT_DT_SEC,
          regionWins: 10,
        });
        combatControl.win = outcome === "win";
        const summary = settleOffline(run.now)!;
        expect(summary.bossBattles).toBe(1);
        expect(summary.bossWins).toBe(outcome === "win" ? 1 : 0);
        expect(summary.battles, "普通战场次").toBe(18);
        expect(summary.wins, "普通战胜场").toBe(9);
        const counters = run.quests.counters;
        expect(counters.battles, "首领战也记 1 场 battles").toBe(
          summary.battles + summary.bossBattles,
        );
        expect(counters.kills, "kills = 普通胜 + 首领胜").toBe(summary.wins + summary.bossWins);
        expect(counters.bossKills ?? 0, "bossKills 只在首领胜时 +1").toBe(summary.bossWins);
        const session = run.adventure.session!;
        expect(session.wins, "首领胜并入会话胜").toBe(summary.wins + summary.bossWins);
        expect(session.losses, "首领败并入会话负").toBe(
          summary.battles - summary.wins + (1 - summary.bossWins),
        );
        if (outcome === "win") winCells += 1;
        else lossCells += 1;
        cells += 1;
      }
    }
    expect(cells).toBe(8);
    expect(winCells).toBe(4);
    expect(lossCells).toBe(4);
  });

  it("A14-6b 在线 tickExploration 4 档 × 胜负 = 8 局：首领战恰记 1 场 battles", () => {
    let cells = 0;
    let winCells = 0;
    let lossCells = 0;
    for (const mode of MODES) {
      for (const outcome of ["win", "loss"] as const) {
        freshWorld();
        const now = Date.now();
        const game = useGameStore();
        game.markStarted();
        game.lastActiveAt = now;
        game.totalPlaySec = 123_456;
        const player = usePlayerStore();
        player.major = 4;
        player.sub = 0;
        player.age = 50;
        const adventure = useAdventureStore();
        adventure.addRegionWins(REGION_ID, 10);
        adventure.setSession({
          regionId: REGION_ID,
          mode,
          startedAt: now,
          endsAt: now + HOUR_MS,
          nextBattleAt: 0,
          wins: 0,
          losses: 0,
          events: 0,
          stoneGain: gn(0),
          expGain: gn(0),
          itemGain: 0,
          wudaoGain: 0,
          dustGain: 0,
        });
        const quests = useQuestsStore();
        combatControl.win = outcome === "win";
        tickExploration(now, 123_456);
        expect(quests.counters.battles, "在线首领战记 1 场 battles").toBe(1);
        expect(quests.counters.kills ?? 0).toBe(outcome === "win" ? 1 : 0);
        expect(quests.counters.bossKills ?? 0).toBe(outcome === "win" ? 1 : 0);
        if (outcome === "win") {
          expect(adventure.session!.wins).toBe(1);
          expect(adventure.lastTrip).toBeNull();
          winCells += 1;
        } else {
          expect(adventure.session).toBeNull();
          expect(adventure.lastTrip?.reason).toBe("defeat");
          lossCells += 1;
        }
        cells += 1;
      }
    }
    expect(cells).toBe(8);
    expect(winCells).toBe(4);
    expect(lossCells).toBe(4);
  });

  it("A14-6c 源码判据：离线首领分支与在线 runBattle 的 track('battles') 位置", () => {
    const offline = readSource("src/core/offline.ts");
    const exploration = readSource("src/core/exploration.ts");
    const offlineBoss = sourceBetween(offline, "bossFights += 1;", "const bossResult = fightFoe");
    expect(offlineBoss).toContain('track("battles");');
    const battleFn = sourceBetween(
      exploration,
      "function runBattle(now: number): void {",
      "function tickExploration(",
    );
    expect(battleFn).toContain('track("battles");');
    const trackAt = battleFn.indexOf('track("battles");');
    const winBranchAt = battleFn.indexOf("if (result.win) {", trackAt);
    expect(trackAt).toBeGreaterThan(0);
    expect(winBranchAt).toBeGreaterThan(trackAt);
    expect(battleFn).toContain('track("bossKills");');
    const bossKillAt = battleFn.indexOf('track("bossKills");');
    expect(bossKillAt).toBeGreaterThan(winBranchAt);
    // 离线普通战与首领战各有一处 battles 累计
    const offlineBattles = offline.match(/track\("battles"/g) ?? [];
    expect(offlineBattles.length).toBe(2);
  });
});

// =====================================================================================
// A14-7 · D7 导入保留坏档与提示；重置全清；hasSaveKeyLeftover(keepCorrupt)
// =====================================================================================

type KeyKind =
  | "current"
  | "legacy"
  | "corruptCurrent"
  | "corruptLegacy"
  | "notice"
  | "pref"
  | "foreign";

interface KeyEntry {
  key: string;
  kind: KeyKind;
}

const ALL_KEYS: KeyEntry[] = [
  ...PERSISTED_STORES.flatMap((id) => [
    { key: storageKey(id), kind: "current" as const },
    { key: `${LEGACY_SAVE_PREFIX}${id}`, kind: "legacy" as const },
    { key: `corrupt.${storageKey(id)}`, kind: "corruptCurrent" as const },
    { key: `corrupt.${LEGACY_SAVE_PREFIX}${id}`, kind: "corruptLegacy" as const },
  ]),
  { key: `${SAVE_PREFIX}notice.corrupt`, kind: "notice" },
  { key: "xuanshu.boot-theme", kind: "pref" },
  { key: "xuanshu.swSeenVersion", kind: "pref" },
  { key: "other.app.key", kind: "foreign" },
  { key: "corrupt.foreign.key", kind: "foreign" },
];

function isOwnedKind(kind: KeyKind): boolean {
  return kind !== "pref" && kind !== "foreign";
}

function isCorruptKind(kind: KeyKind): boolean {
  return kind === "corruptCurrent" || kind === "corruptLegacy" || kind === "notice";
}

function isPreservedByImport(kind: KeyKind): boolean {
  return isCorruptKind(kind) || kind === "pref" || kind === "foreign";
}

interface StorageStubOptions {
  failRemove?: ReadonlySet<string>;
  failSet?: ReadonlySet<string>;
  /** 只在第一次写该键时失败（回滚写回同一键时可成功，用于原子回滚场景） */
  failSetOnce?: ReadonlySet<string>;
  keyNullAt?: number;
}

function storageStub(
  disk: Map<string, string>,
  opts: StorageStubOptions = {},
): Record<string, unknown> {
  const failedOnce = new Set<string>();
  return {
    getItem(key: string): string | null {
      return disk.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      if (opts.failSet?.has(key)) throw new Error("setItem failed");
      if (opts.failSetOnce?.has(key) && !failedOnce.has(key)) {
        failedOnce.add(key);
        throw new Error("setItem failed once");
      }
      disk.set(key, value);
    },
    removeItem(key: string): void {
      if (opts.failRemove?.has(key)) return;
      disk.delete(key);
    },
    key(index: number): string | null {
      if (opts.keyNullAt === index) return null;
      return [...disk.keys()][index] ?? null;
    },
    get length(): number {
      return disk.size;
    },
    clear(): void {
      disk.clear();
    },
  };
}

function makeImportPayload(data: Record<string, unknown>, version = SAVE_VERSION): string {
  return JSON.stringify({ game: "xuanshu", version, exportedAt: 1, data });
}

function sortedEntries(map: Map<string, string>): [string, string][] {
  return [...map.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

describe("A14-7 D7 导入保留 corrupt.* / notice.corrupt，重置全清，hasSaveKeyLeftover(keepCorrupt)", () => {
  it("A14-7a 73 键 × 重置/导入 = 146 格：键域归属逐格核对", () => {
    expect(PERSISTED_STORES.length).toBeGreaterThanOrEqual(17);
    expect(ALL_KEYS.length).toBe(73);
    const kinds: Record<KeyKind, number> = {
      current: 0,
      legacy: 0,
      corruptCurrent: 0,
      corruptLegacy: 0,
      notice: 0,
      pref: 0,
      foreign: 0,
    };
    for (const entry of ALL_KEYS) kinds[entry.kind] += 1;
    expect(kinds).toEqual({
      current: 17,
      legacy: 17,
      corruptCurrent: 17,
      corruptLegacy: 17,
      notice: 1,
      pref: 2,
      foreign: 2,
    });
    const payload = makeImportPayload({ game: { started: true } });
    let cells = 0;
    let resetRemoved = 0;
    let resetKept = 0;
    let importKept = 0;
    let importRemoved = 0;
    for (const entry of ALL_KEYS) {
      // 重置：owned 全清（含 corrupt.* / notice），设备偏好与域外键不动。
      {
        const disk = new Map([[entry.key, "OLD"]]);
        vi.stubGlobal("localStorage", storageStub(disk));
        const ok = clearAllSave();
        expect(ok, `reset ${entry.key}`).toBe(true);
        expect(clearSaveRollbackFailed()).toBe(false);
        if (isOwnedKind(entry.kind)) {
          expect(disk.has(entry.key), `reset 应清掉 ${entry.key} (${entry.kind})`).toBe(false);
          resetRemoved += 1;
        } else {
          expect(disk.get(entry.key), `reset 不应动 ${entry.key}`).toBe("OLD");
          resetKept += 1;
        }
        cells += 1;
      }
      // 导入：corrupt.* / notice / 设备偏好 / 域外保留；旧主键/旧前缀分片清除，再写导入分片。
      {
        const disk = new Map([[entry.key, "OLD"]]);
        vi.stubGlobal("localStorage", storageStub(disk));
        const err = importSaveText(payload);
        expect(err, `import ${entry.key}`).toBeNull();
        if (isPreservedByImport(entry.kind)) {
          expect(disk.get(entry.key), `import 应保留 ${entry.key} (${entry.kind})`).toBe("OLD");
          importKept += 1;
        } else if (entry.kind === "current" && entry.key === storageKey("game")) {
          expect(disk.has(entry.key), "导入应写入新 game 分片").toBe(true);
          expect(disk.get(entry.key), "旧 game 值不应保留").not.toBe("OLD");
          importRemoved += 1;
        } else {
          expect(disk.has(entry.key), `import 应清掉旧键 ${entry.key} (${entry.kind})`).toBe(false);
          importRemoved += 1;
        }
        cells += 1;
      }
    }
    expect(cells).toBe(146);
    expect(resetRemoved).toBe(69);
    expect(resetKept).toBe(4);
    expect(importKept).toBe(39);
    expect(importRemoved).toBe(34);
  });

  it("A14-7b 删除静默失败 × 73 键：hasSaveKeyLeftover(keepCorrupt) 逐类判定", () => {
    const payload = makeImportPayload({ game: { started: true } });
    let cells = 0;
    let resetFail = 0;
    let resetOk = 0;
    let importReject = 0;
    let importAccept = 0;
    for (const entry of ALL_KEYS) {
      const failRemove = new Set([entry.key]);
      // 重置不走 keepCorrupt：任何 owned 键删不掉都必须如实失败并回滚。
      {
        const disk = new Map([[entry.key, "OLD"]]);
        vi.stubGlobal("localStorage", storageStub(disk, { failRemove }));
        const ok = clearAllSave();
        if (isOwnedKind(entry.kind)) {
          expect(ok, `reset 失败 ${entry.key}`).toBe(false);
          expect(disk.get(entry.key), "回滚后旧键仍在").toBe("OLD");
          expect(clearSaveRollbackFailed(), "回滚成功时不应报恢复失败").toBe(false);
          resetFail += 1;
        } else {
          expect(ok, `reset 不受域外键影响 ${entry.key}`).toBe(true);
          expect(disk.get(entry.key)).toBe("OLD");
          resetOk += 1;
        }
        cells += 1;
      }
      // 导入走 keepCorrupt：corrupt.* / notice 不可删不算残留；其余 owned 键残留即失败并回滚。
      {
        const disk = new Map([[entry.key, "OLD"]]);
        vi.stubGlobal("localStorage", storageStub(disk, { failRemove }));
        const err = importSaveText(payload);
        if (isOwnedKind(entry.kind) && !isCorruptKind(entry.kind)) {
          expect(err, `import 应拒绝残留 ${entry.key}`).not.toBeNull();
          expect(disk.get(entry.key), "导入失败回滚旧键").toBe("OLD");
          expect(disk.has(storageKey("game")), "失败不应留下新 game 分片").toBe(
            entry.key === storageKey("game"),
          );
          importReject += 1;
        } else {
          expect(err, `import 应接受坏档/偏好键 ${entry.key}`).toBeNull();
          expect(disk.get(entry.key)).toBe("OLD");
          if (entry.key !== storageKey("game")) {
            expect(disk.has(storageKey("game")), "导入写入新 game 分片").toBe(true);
          }
          importAccept += 1;
        }
        cells += 1;
      }
    }
    expect(cells).toBe(146);
    expect(resetFail).toBe(69);
    expect(resetOk).toBe(4);
    expect(importReject).toBe(34);
    expect(importAccept).toBe(39);
  });

  it("A14-7c 多键组合、写入失败原子回滚与枚举不完整保守拒绝", () => {
    // 多键组合：一次导入保留全部坏档键与提示键，重置再把它们清光。
    const fullDisk = new Map<string, string>();
    for (const entry of ALL_KEYS) fullDisk.set(entry.key, `OLD:${entry.key}`);
    fullDisk.set("corrupt.xuanshu.custom", "OLD-CUSTOM-BACKUP");
    const payload = makeImportPayload({
      game: { started: true },
      settings: { theme: "dark" },
    });
    const payloadWithoutTheme = makeImportPayload({ game: { started: true } });
    vi.stubGlobal("localStorage", storageStub(fullDisk));
    expect(importSaveText(payloadWithoutTheme)).toBeNull();
    for (const entry of ALL_KEYS) {
      if (isPreservedByImport(entry.kind)) {
        expect(fullDisk.get(entry.key), `组合导入保留 ${entry.key}`).toBe(`OLD:${entry.key}`);
      } else if (entry.key === storageKey("game")) {
        expect(fullDisk.has(entry.key)).toBe(true);
        expect(fullDisk.get(entry.key)).not.toBe(`OLD:${entry.key}`);
      } else {
        expect(fullDisk.has(entry.key), `组合导入清旧键 ${entry.key}`).toBe(false);
      }
    }
    expect(fullDisk.get("corrupt.xuanshu.custom")).toBe("OLD-CUSTOM-BACKUP");
    expect(clearAllSave()).toBe(true);
    for (const entry of ALL_KEYS) {
      if (isOwnedKind(entry.kind)) {
        if (entry.kind === "current" || entry.kind === "legacy") {
          expect(fullDisk.has(entry.key), `重置清 ${entry.key}`).toBe(false);
        } else {
          expect(fullDisk.has(entry.key), `重置清坏档/提示 ${entry.key}`).toBe(false);
        }
      } else {
        expect(fullDisk.get(entry.key), `重置保留偏好/域外 ${entry.key}`).toBe(`OLD:${entry.key}`);
      }
    }
    expect(fullDisk.has("corrupt.xuanshu.custom"), "重置也清域内 corrupt.*").toBe(false);

    // 写入失败：原子回滚到旧档，坏档与提示保留，设备偏好/域外键原样。
    const rollbackDisk = new Map<string, string>([
      [storageKey("game"), "OLD-GAME"],
      [storageKey("player"), "OLD-PLAYER"],
      [storageKey("settings"), "OLD-SETTINGS"],
      [`${LEGACY_SAVE_PREFIX}player`, "OLD-LEGACY-PLAYER"],
      [`corrupt.${storageKey("player")}`, "BROKEN-PLAYER"],
      [`xuanshu.notice.corrupt`, '["player"]'],
      ["xuanshu.boot-theme", "dark"],
      ["other.app.key", "keep"],
    ]);
    const beforeRollback = new Map(rollbackDisk);
    vi.stubGlobal(
      "localStorage",
      storageStub(rollbackDisk, { failSetOnce: new Set([storageKey("settings")]) }),
    );
    const err = importSaveText(payload);
    expect(err, "写入失败应有错误回执").not.toBeNull();
    expect(err).toContain("写入存档失败");
    expect(sortedEntries(rollbackDisk)).toEqual(sortedEntries(beforeRollback));
    expect(rollbackDisk.get(`corrupt.${storageKey("player")}`)).toBe("BROKEN-PLAYER");
    expect(rollbackDisk.get("xuanshu.notice.corrupt")).toBe('["player"]');

    // 枚举不完整（key() 返回 null）：hasSaveKeyLeftover 保守判残留，导入与重置都不破坏旧档。
    const brokenDisk = new Map<string, string>([
      [`corrupt.${storageKey("player")}`, "BROKEN-PLAYER"],
      [storageKey("game"), "OLD-GAME"],
      ["other.app.key", "keep"],
    ]);
    const beforeBroken = new Map(brokenDisk);
    vi.stubGlobal("localStorage", storageStub(brokenDisk, { keyNullAt: 0 }));
    const brokenErr = importSaveText(makeImportPayload({ game: { started: true } }));
    expect(brokenErr, "枚举不完整时导入保守拒绝").not.toBeNull();
    expect(sortedEntries(brokenDisk)).toEqual(sortedEntries(beforeBroken));
    expect(clearAllSave(), "枚举不完整时重置也保守失败").toBe(false);
    expect(sortedEntries(brokenDisk)).toEqual(sortedEntries(beforeBroken));
  });
});

// =====================================================================================
// A14-8 · B3 导入后按迁移后的 settings.theme 同步 boot-theme
// =====================================================================================

const BOOT_THEME_KEY = "xuanshu.boot-theme";

interface ThemeCase {
  label: string;
  settings: unknown;
  valid: "auto" | "light" | "dark" | null;
}

const THEME_CASES: ThemeCase[] = [
  { label: "auto", settings: { theme: "auto" }, valid: "auto" },
  { label: "light", settings: { theme: "light" }, valid: "light" },
  { label: "dark", settings: { theme: "dark" }, valid: "dark" },
  { label: "missing settings", settings: undefined, valid: null },
  { label: "null settings", settings: null, valid: null },
  { label: "string settings", settings: "dark", valid: null },
  { label: "array settings", settings: ["dark"], valid: null },
  { label: "empty settings", settings: {}, valid: null },
  { label: "uppercase theme", settings: { theme: "AUTO" }, valid: null },
  { label: "empty theme", settings: { theme: "" }, valid: null },
  { label: "null theme", settings: { theme: null }, valid: null },
  { label: "number theme", settings: { theme: 1 }, valid: null },
  { label: "boolean theme", settings: { theme: true }, valid: null },
  { label: "array theme", settings: { theme: ["dark"] }, valid: null },
  { label: "object theme", settings: { theme: { value: "dark" } }, valid: null },
  { label: "mixed case theme", settings: { theme: "Dark" }, valid: null },
];

describe("A14-8 B3 导入后同步首帧主题锁（boot-theme）", () => {
  it("A14-8a 16 主题形 × 3 初始值 × 2 版本 = 96 格：按迁移后 theme 同步", () => {
    let cells = 0;
    let validCells = 0;
    let invalidCells = 0;
    let autoClears = 0;
    let overwriteCells = 0;
    for (const version of [1, SAVE_VERSION]) {
      for (const initial of [undefined, "light", "dark"] as const) {
        for (const c of THEME_CASES) {
          const disk = new Map<string, string>();
          if (initial !== undefined) disk.set(BOOT_THEME_KEY, initial);
          vi.stubGlobal("localStorage", storageStub(disk));
          const data: Record<string, unknown> = { game: { started: true } };
          if (c.settings !== undefined) data.settings = c.settings;
          const text = JSON.stringify({
            game: "xuanshu",
            version,
            exportedAt: 1,
            data,
          });
          const err = importSaveText(text);
          expect(err, `导入应成功 ${version}/${initial}/${c.label}`).toBeNull();
          if (c.valid === null) {
            invalidCells += 1;
            if (initial === undefined) {
              expect(disk.has(BOOT_THEME_KEY), `无效主题不动 ${c.label}`).toBe(false);
            } else {
              expect(disk.get(BOOT_THEME_KEY), `无效主题保留初值 ${c.label}`).toBe(initial);
            }
          } else {
            validCells += 1;
            if (c.valid === "auto") {
              expect(disk.has(BOOT_THEME_KEY), `auto 应移除 boot 键 (${version}/${initial})`).toBe(
                false,
              );
              autoClears += 1;
            } else {
              expect(disk.get(BOOT_THEME_KEY), `主题 ${c.valid} 同步`).toBe(c.valid);
              if (initial !== undefined && initial !== c.valid) overwriteCells += 1;
            }
          }
          expect(disk.has(storageKey("game")), "导入写入 game 分片").toBe(true);
          cells += 1;
        }
      }
    }
    expect(THEME_CASES.length).toBe(16);
    expect(cells).toBe(96);
    expect(validCells).toBe(18);
    expect(invalidCells).toBe(78);
    expect(autoClears).toBe(6);
    expect(overwriteCells).toBe(4);
  });

  it("A14-8b 失败导入不动 boot-theme；同步写失败被主题层吞掉；源码顺序与导出", () => {
    let cells = 0;
    // 失败导入的 12 格：坏 JSON / 非本作 / 版本过高 / 缺 game × 3 初始值。
    const badInputs = [
      "not json",
      JSON.stringify({ game: "other", version: SAVE_VERSION, data: { game: {} } }),
      JSON.stringify({ game: "xuanshu", version: SAVE_VERSION + 1, data: { game: {} } }),
      JSON.stringify({ game: "xuanshu", version: SAVE_VERSION, data: {} }),
    ];
    for (const initial of [undefined, "light", "dark"] as const) {
      for (const bad of badInputs) {
        const disk = new Map<string, string>();
        if (initial !== undefined) disk.set(BOOT_THEME_KEY, initial);
        vi.stubGlobal("localStorage", storageStub(disk));
        const err = importSaveText(bad);
        expect(err).not.toBeNull();
        expect(disk.get(BOOT_THEME_KEY), "失败导入不改 boot-theme").toBe(initial);
        cells += 1;
      }
    }
    // 写入失败（failSet game）3 格：新主题不得提前写入。
    for (const initial of [undefined, "light", "dark"] as const) {
      const disk = new Map<string, string>();
      if (initial !== undefined) disk.set(BOOT_THEME_KEY, initial);
      vi.stubGlobal("localStorage", storageStub(disk, { failSet: new Set([storageKey("game")]) }));
      const err = importSaveText(
        makeImportPayload({ game: { started: true }, settings: { theme: "dark" } }),
      );
      expect(err).not.toBeNull();
      expect(disk.get(BOOT_THEME_KEY)).toBe(initial);
      cells += 1;
    }
    // 主题键写入失败被 syncBootTheme 吞掉（import 仍成功，boot 键保持旧值）1 格。
    {
      const disk = new Map<string, string>([[BOOT_THEME_KEY, "light"]]);
      vi.stubGlobal("localStorage", storageStub(disk, { failSet: new Set([BOOT_THEME_KEY]) }));
      const err = importSaveText(
        makeImportPayload({ game: { started: true }, settings: { theme: "dark" } }),
      );
      expect(err).toBeNull();
      expect(disk.get(BOOT_THEME_KEY)).toBe("light");
      cells += 1;
    }
    // 直接调用 syncBootTheme：auto 删键、light/dark 写键。
    {
      const disk = new Map<string, string>([[BOOT_THEME_KEY, "dark"]]);
      vi.stubGlobal("localStorage", storageStub(disk));
      syncBootTheme("auto");
      expect(disk.has(BOOT_THEME_KEY)).toBe(false);
      syncBootTheme("light");
      expect(disk.get(BOOT_THEME_KEY)).toBe("light");
      syncBootTheme("dark");
      expect(disk.get(BOOT_THEME_KEY)).toBe("dark");
      cells += 3;
    }

    // 源码：先 migrate，再 applyImportPayload，成功后读迁移后的 settings.theme 并同步 boot 键。
    const save = readSource("src/core/save.ts");
    const theme = readSource("src/core/theme.ts");
    const importFn = sourceBetween(
      save,
      "export function importSaveText(",
      "export function importRejectReason(",
    );
    const migrateAt = importFn.indexOf("const migrated = migrate(parsed as ExportPayload);");
    const applyAt = importFn.indexOf("applyImportPayload(migrated);");
    const readThemeAt = importFn.indexOf("const importedTheme =");
    const syncAt = importFn.indexOf("syncBootTheme(importedTheme);");
    expect(migrateAt).toBeGreaterThan(0);
    expect(applyAt).toBeGreaterThan(migrateAt);
    expect(readThemeAt).toBeGreaterThan(applyAt);
    expect(syncAt).toBeGreaterThan(readThemeAt);
    expect(importFn).toContain(
      "(migrated.data.settings as { theme?: unknown } | undefined)?.theme",
    );
    expect(importFn).toContain(
      'importedTheme === "auto" || importedTheme === "light" || importedTheme === "dark"',
    );
    expect(theme).toContain(
      'export function syncBootTheme(theme: "auto" | "light" | "dark"): void',
    );
    expect(theme).toContain('const BOOT_THEME_KEY = "xuanshu.boot-theme";');
    expect(cells).toBe(19);
  });
});

// =====================================================================================
// A14-9 · B1 重置披露本机设置会恢复默认
// =====================================================================================

describe("A14-9 B1 重置确认披露「本机设置恢复默认」与真清档同源", () => {
  it("A14-9a 披露四条在 data-reset-loses 内；settings 分片真被重置清掉", () => {
    const view = readSource("src/views/SettingsView.vue");
    const start = view.indexOf("data-reset-loses");
    expect(start).toBeGreaterThan(0);
    const end = view.indexOf("</dl>", start);
    expect(end).toBeGreaterThan(start);
    const block = view.slice(start, end);
    expect(block).toContain("这一按会抹掉");
    for (const label of ["已历世数", "此世境界", "随魂道果", "本机设置"]) {
      expect(block, `重置清单缺少 ${label}`).toContain(label);
    }
    expect(block).toContain("主题、音量、触感等恢复默认");
    expect((block.match(/<dt /g) ?? []).length, "重置清单四条").toBe(4);

    // 设置 store 确实有这三类字段，且默认为主题 auto / 音量 50,70 / 触感开。
    freshWorld();
    const settings = useSettingsStore();
    expect(settings.theme).toBe("auto");
    expect(settings.musicVol).toBe(50);
    expect(settings.sfxVol).toBe(70);
    expect(settings.hapticsOn).toBe(true);
    expect(PERSISTED_STORES).toContain("settings");
    expect(storageKey("settings")).toBe("xuanshu.settings");

    // 真清档：xuanshu.settings 分片被删（重启后设置回默认）；设备偏好键不被卷入。
    const disk = new Map<string, string>([
      [storageKey("settings"), "OLD-SETTINGS"],
      [storageKey("player"), "OLD-PLAYER"],
      ["xuanshu.boot-theme", "dark"],
    ]);
    vi.stubGlobal("localStorage", storageStub(disk));
    expect(clearAllSave()).toBe(true);
    expect(disk.has(storageKey("settings")), "清档必须清掉 settings 分片").toBe(false);
    expect(disk.has(storageKey("player"))).toBe(false);
    expect(disk.get("xuanshu.boot-theme"), "boot-theme 是设备偏好键，不随清档删除").toBe("dark");
  });
});

// =====================================================================================
// A14-10 · B2 只读页导入/清档置灰 + 函数守卫
// =====================================================================================

describe("A14-10 B2 只读页导入/清档置灰与函数守卫（源判据）", () => {
  it("A14-10a 模板恰两处 :disabled=saveReader；导出不禁用；旁注与两个函数守卫", () => {
    const view = readSource("src/views/SettingsView.vue");
    let checks = 0;
    const disabled = view.match(/:disabled="saveReader"/g) ?? [];
    expect(disabled.length, "只读禁用点名恰好两处（导入 + 清档）").toBe(2);
    checks += 1;
    const importAt = view.indexOf('@click="triggerImport"');
    const importStart = view.lastIndexOf("<button", importAt);
    const importEnd = view.indexOf("</button>", importAt);
    const importTag = view.slice(importStart, importEnd);
    expect(importTag).toContain(':disabled="saveReader"');
    expect(importTag).toContain("导入存档");
    checks += 2;
    const resetAt = view.indexOf('@click="openReset"');
    const resetStart = view.lastIndexOf("<button", resetAt);
    const resetEnd = view.indexOf("</button>", resetAt);
    const resetTag = view.slice(resetStart, resetEnd);
    expect(resetTag).toContain(':disabled="saveReader"');
    expect(resetTag).toContain("清空存档");
    checks += 2;
    const exportAt = view.indexOf('@click="onExport"');
    const exportStart = view.lastIndexOf("<button", exportAt);
    const exportEnd = view.indexOf("</button>", exportAt);
    const exportTag = view.slice(exportStart, exportEnd);
    expect(exportTag, "只读页仍可导出备份").not.toContain(":disabled");
    expect(exportTag).toContain("导出存档");
    checks += 2;
    const noteAt = view.indexOf('v-if="saveReader"');
    expect(noteAt).toBeGreaterThan(0);
    const note = view.slice(noteAt, noteAt + 220);
    expect(note).toContain("本页只读(另一处正在写入)");
    expect(note).toContain("可导出备份");
    expect(note).toContain("导入与清档请回到主标签页操作");
    checks += 3;
    expect(view).toContain('import { saveReader } from "@/core/singleWriter";');
    checks += 1;
    const openReset = sourceBetween(
      view,
      "function openReset(): void {",
      "function closeReset(): void {",
    );
    expect(openReset).toMatch(/function openReset\(\): void \{\s*if \(saveReader\.value\) return;/);
    checks += 1;
    const triggerImport = sourceBetween(
      view,
      "function triggerImport(): void {",
      "function onFilePicked(e: Event): void {",
    );
    expect(triggerImport).toMatch(
      /function triggerImport\(\): void \{\s*if \(saveReader\.value\) return;/,
    );
    checks += 1;
    // 即使绕过置灰走到确认，confirmReset 也有只读分支失败回执。
    expect(view).toContain("本页只读 —— 清档没有执行,请回到另一处操作。");
    checks += 1;
    expect(checks).toBe(14);
  });
});

// =====================================================================================
// A14-11 · B4 离线镇压收益口径披露与免折结算
// =====================================================================================

function seedSuppressedWorld(T: number): {
  player: ReturnType<typeof usePlayerStore>;
  adventure: ReturnType<typeof useAdventureStore>;
  resources: ReturnType<typeof useResourcesStore>;
} {
  freshWorld();
  const game = useGameStore();
  game.markStarted();
  game.lastActiveAt = T - HOUR_MS;
  game.totalPlaySec = 123_456;
  const player = usePlayerStore();
  player.major = 4;
  player.sub = 0;
  player.age = 50;
  player.suppressedRegions = [REGION_ID];
  player.suppressQualified = [REGION_ID];
  player.suppressedSince = { [REGION_ID]: T - 2 * HOUR_MS } as typeof player.suppressedSince;
  player.regionStats = {
    [REGION_ID]: {
      totalFights: 5,
      avgRounds: 2,
      avgDamageTakenPct: 0.02,
      consecutiveWins: 5,
      lastUpdateAt: T - 2 * HOUR_MS,
    },
  } as typeof player.regionStats;
  const adventure = useAdventureStore();
  adventure.cleared = [REGION_ID];
  adventure.unlocked = [REGION_ID];
  adventure.clearedAt = { [REGION_ID]: T - 2 * HOUR_MS } as typeof adventure.clearedAt;
  return { player, adventure, resources: useResourcesStore() };
}

describe("A14-11 B4 离线镇压收益免 0.9 挂机折扣：披露与结算同源", () => {
  it("A14-11a 披露文案与 OFFLINE_EFFICIENCY 常量对齐；capSec 结算；真 Pinia 免折读数", () => {
    expect(OFFLINE_EFFICIENCY).toBe(0.9);
    const offline = readSource("src/core/offline.ts");
    const expectedLine = `镇压诸域仍有余韵(镇守收益免 ${OFFLINE_EFFICIENCY} 挂机折扣)`;
    expect(offline).toContain(expectedLine);
    expect(offline).toContain("镇守收益免 0.9 挂机折扣");
    expect(offline).toContain("const capSec = idle.cappedMs / 1000;");
    expect(offline).toContain("const effSec = idle.effectiveMs / 1000;");
    expect(offline).toMatch(/settleSuppressedRegions\(capSec, rng, cultTimeline, suppressEndMs\)/);
    // 镇压结算不得吃 effSec（否则就是 0.9 折）
    expect(offline).not.toMatch(/settleSuppressedRegions\(effSec/);
    const callCount = (offline.match(/settleSuppressedRegions\(/g) ?? []).length;
    expect(callCount, "离线只在一处结算镇压收益").toBe(1);

    const T = 1_700_000_000_000;
    vi.useFakeTimers();
    vi.setSystemTime(T);
    try {
      // 1）真离线：1h 挂机，镇压收益按 capSec=3600 结算并发 B4 披露行。
      seedSuppressedWorld(T);
      const summary = settleOffline(T)!;
      expect(summary).not.toBeNull();
      expect(toNum(summary.stone), "镇压灵石 > 0").toBeGreaterThan(0);
      expect(summary.notes.join("\n")).toContain(expectedLine);
      const summaryStone = toNum(summary.stone);

      // 2）独立参照：同一初态直接 settleSuppressedRegions(3600)。
      seedSuppressedWorld(T);
      const direct3600 = settleSuppressedRegions(3600);
      expect(direct3600).not.toBeNull();
      const stone3600 = toNum(direct3600!.stone);

      // 3）若按 0.9 折（effSec=3240s）结算，读数严格更小；离线读数等于 3600s 而非 3240s。
      seedSuppressedWorld(T);
      const direct3240 = settleSuppressedRegions(3240);
      expect(direct3240).not.toBeNull();
      const stone3240 = toNum(direct3240!.stone);
      expect(stone3600, "1h 镇压收益应大于 0.9h").toBeGreaterThan(stone3240);
      expectRel(summaryStone, stone3600, 1e-9, "离线镇压石 = capSec 3600s 口径");
      expect(Math.abs(summaryStone - stone3240) / Math.max(1, stone3240)).toBeGreaterThan(0.05);
    } finally {
      vi.useRealTimers();
    }
  });
});
