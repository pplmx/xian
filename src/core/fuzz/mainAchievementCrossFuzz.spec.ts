/**
 * 主线 / 成就 · 跨档（换算层级）与发赏差量（第十九组）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * 这条线已有 `mainQuestCounterFuzz`（32 节可达、发赏差量、坏档 mainIdx、满级换板 B18）、
 * `achievementDailyFuzz`（日课可达性）、`achievementStartupSelfHeal`（老档补扫）、
 * `engineChain` / `engineUnlocks`（库侧骨架）。它们都从**内存里的状态**出发，用
 * `checkStateAchievements` 推进一次，没有把「跨档」的两件事放在一起问：
 *
 * ```text
 *   ① 一次结算连推 k 节主线 / 连解 n 枚成就时，发出的赏是不是恰好等于
 *      它们面值之和？—— 而且「面值」按哪一档折实？
 *   ② 这个档位（playerTier）是有台阶的：major×2+1，sub≥5 再 +1，封顶 20。
 *      成就在哪一档解锁，成就页的「实发额」就必须记哪一档；
 *      一次结算跨过档位时，同一笔赏里的每一节是否用了**同一档**？
 *   ③ 把这份状态**真导出、真导入**回来，已发过的赏会不会再发一遍？
 * ```
 *
 * 输入空间：
 *
 * ```text
 *   (major ∈ 0..20, sub ∈ 0..9) × (mainIdx ∈ 0..31) × (目标节数 ∈ 0..32)
 *   × (计数器 ∈ {0, 阈值−1, 阈值, 阈值+10}) × (成就表 ∈ {空, 随机子集, 全达成})
 *   × (日课 ∈ {空, 本期全领})；外加真导出 → 真导入的往返。
 * ```
 *
 * ## 结论
 *
 * 未发现新的资源侧缺陷。三组守卫：主线发赏差量、成就发赏按解锁档、导出/导入后
 * 不重发。登记一条边界：**B47** `achievedTiers` 的修形只过滤「非正」，不夹档位 ——
 * 坏档写 `1e9` 会让成就页把灵石印成 `2.27e278753602`（显示层，无资源影响）。
 * 「连推多节时早期主线也按当前高档折实」经核**不是缺陷**：与 `rewardText` 同参，
 * 成就页/首页预览也按当前档显示，属设计口径（误报，排除）。
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { nextTick } from "vue";
import { bootFreshWorld, importSaveAndBoot } from "@/test/fuzzKit";
import { bootStores } from "@/test/specKit";
import { ACHIEVEMENTS } from "@/data/achievements";
import { DAILY_TASKS, MAIN_QUESTS } from "@/data/quests";
import { MAX_MAJOR } from "@/data/realms";
import { SUB_LEVELS } from "@/data/constants";
import { checkStateAchievements, playerTier, rewardTextAtTier } from "@/core/progress";
import { stoneByTier } from "@/core/formulas";
import { buildExportSnapshot } from "@/utils/storage";
import { importSaveText } from "@/core/save";
import { sanitizeOfflineInputs } from "@/core/offline";
import { toNum } from "@/utils/gnum";
import { mulberry32 } from "@/utils/random";
import { todayStr } from "@/utils/time";
import { useGameStore } from "@/stores/game";
import { usePlayerStore } from "@/stores/player";
import { useQuestsStore } from "@/stores/quests";
import { useResourcesStore } from "@/stores/resources";

/** 一笔奖励在给定掉落层级下的面值（与 grantReward 同一条换算） */
function bundleValue(
  bundle: {
    stoneTier?: number;
    wudao?: number;
    herb?: number;
    ore?: number;
    page?: number;
    dust?: number;
  },
  tier: number,
) {
  return {
    stone: bundle.stoneTier ? toNum(stoneByTier(tier, bundle.stoneTier)) : 0,
    wudao: bundle.wudao ?? 0,
    herb: bundle.herb ?? 0,
    ore: bundle.ore ?? 0,
    page: bundle.page ?? 0,
    dust: bundle.dust ?? 0,
  };
}

interface Snapshot {
  stone: number;
  wudao: number;
  herb: number;
  ore: number;
  page: number;
  dust: number;
}

function resourcesNow(): Snapshot {
  const resources = useResourcesStore();
  return {
    stone: toNum(resources.spiritStone),
    wudao: resources.wudao,
    herb: resources.herb,
    ore: resources.ore,
    page: resources.page,
    dust: resources.dust,
  };
}

function delta(after: Snapshot, before: Snapshot): Snapshot {
  return {
    stone: after.stone - before.stone,
    wudao: after.wudao - before.wudao,
    herb: after.herb - before.herb,
    ore: after.ore - before.ore,
    page: after.page - before.page,
    dust: after.dust - before.dust,
  };
}

function closeNumber(actual: number, expected: number): boolean {
  // GNum 的乘加与逐笔入账的浮点尾差；1e-6 相对界远小于任何一枚面值
  return Math.abs(actual - expected) <= 1e-6 * Math.max(1, Math.abs(expected));
}

function initPlayer(): void {
  const player = usePlayerStore();
  player.initCharacter("测试道友", { roots: [] } as never);
  useGameStore().markStarted();
}

/** 隔离日课：本期全部领过 */
function muteDailies(): void {
  const quests = useQuestsStore();
  quests.daily = {
    date: todayStr(),
    base: {},
    done: DAILY_TASKS.map((task) => task.id),
  };
}

beforeEach(bootFreshWorld);

describe("主线 · 一次结算连推多节的发赏差量", () => {
  it("连推 k 节发出的赏恰好等于这 k 节面值之和，且用同一个当前档位折实", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const r = mulberry32(0x19_0421);
    const RUNS = 80;
    const fails: string[] = [];
    let advancedTotal = 0;
    let multiRuns = 0;

    for (let i = 0; i < RUNS; i += 1) {
      initPlayer();
      muteDailies();
      const player = usePlayerStore();
      const quests = useQuestsStore();
      // 成就全达成：隔离成就赏，只留下主线这一条流水
      quests.achieved = ACHIEVEMENTS.map((a) => a.id);

      player.major = Math.floor(r() * (MAX_MAJOR + 1));
      player.sub = Math.floor(r() * SUB_LEVELS);
      const startIdx = Math.floor(r() * MAIN_QUESTS.length);
      quests.mainIdx = startIdx;
      const target = startIdx + Math.floor(r() * (MAIN_QUESTS.length - startIdx + 1));

      /*
       * 把「第 target 节之前」的条件一次性满足：计数取阈值，境界取最大需求。
       * 链只能按顺序推进，故这些条件足以让它在这次结算里连推多节。
       */
      let needMajor = player.major;
      let needSub = player.sub;
      for (let j = 0; j < target; j += 1) {
        const cond = MAIN_QUESTS[j]!.cond;
        if (cond.type === "counter") {
          quests.counters = {
            ...quests.counters,
            [cond.key]: Math.max(quests.counter(cond.key), cond.value),
          };
        } else if (cond.type === "realm") {
          needMajor = Math.max(needMajor, cond.major);
        } else if (cond.type === "custom") {
          const m = /^realm_(\d+)_(\d+)$/.exec(cond.key);
          if (m) {
            const major = Number(m[1]);
            const sub = Number(m[2]);
            if (major > needMajor) {
              needMajor = major;
              needSub = sub;
            } else if (major === needMajor) {
              needSub = Math.max(needSub, sub);
            }
          }
        }
      }
      player.major = Math.min(MAX_MAJOR, needMajor);
      player.sub = Math.min(SUB_LEVELS - 1, needSub);

      const tier = playerTier();
      const before = resourcesNow();
      checkStateAchievements();
      const after = resourcesNow();

      const advanced = MAIN_QUESTS.slice(startIdx, quests.mainIdx);
      advancedTotal += advanced.length;
      if (advanced.length >= 2) multiRuns += 1;
      const expected = { stone: 0, wudao: 0, herb: 0, ore: 0, page: 0, dust: 0 };
      for (const def of advanced) {
        const v = bundleValue(def.reward, tier);
        expected.stone += v.stone;
        expected.wudao += v.wudao;
        expected.herb += v.herb;
        expected.ore += v.ore;
        expected.page += v.page;
        expected.dust += v.dust;
      }
      const got = delta(after, before);
      const label = `#${i} major=${player.major} sub=${player.sub} tier=${tier} mainIdx ${startIdx}→${quests.mainIdx}`;
      if (!closeNumber(got.stone, expected.stone)) {
        fails.push(`${label} 灵石差 ${got.stone} ≠ ${expected.stone}`);
      }
      for (const key of ["wudao", "herb", "ore", "page", "dust"] as const) {
        if (got[key] !== expected[key]) {
          fails.push(`${label} ${key} 差 ${got[key]} ≠ ${expected[key]}`);
        }
      }
      if (quests.mainIdx < startIdx || quests.mainIdx > MAIN_QUESTS.length) {
        fails.push(`${label} 主线下标越界`);
      }
    }

    expect(fails.slice(0, 8), "主线连推的发赏差量对不上").toEqual([]);
    expect(advancedTotal, "一次都没推进 —— 这条判据在空转").toBeGreaterThan(40);
    expect(multiRuns, "没有一次连推 ≥2 节 —— 差量只测了单节").toBeGreaterThan(5);
    warn.mockRestore();
  });
});

describe("成就 · 发赏按解锁那一档，重复扫描不重发", () => {
  it("随机境界/计数器下：新解成就的档位、面值与实发三处同源", () => {
    const r = mulberry32(0x19_0422);
    const RUNS = 60;
    const fails: string[] = [];
    let unlockedTotal = 0;
    let richRuns = 0;

    for (let i = 0; i < RUNS; i += 1) {
      initPlayer();
      muteDailies();
      const player = usePlayerStore();
      const quests = useQuestsStore();
      quests.mainIdx = MAIN_QUESTS.length; // 隔离主线
      player.major = Math.floor(r() * (MAX_MAJOR + 1));
      player.sub = Math.floor(r() * SUB_LEVELS);

      // 一部分成就已达成，剩下这批里再随机触发计数器
      quests.achieved = ACHIEVEMENTS.filter(() => r() < 0.2).map((a) => a.id);
      for (const def of ACHIEVEMENTS) {
        if (def.cond.type !== "counter") continue;
        if (r() < 0.5) continue;
        const value = def.cond.value;
        const pick = [0, Math.max(0, value - 1), value, value + 10][Math.floor(r() * 4)]!;
        quests.counters = { ...quests.counters, [def.cond.key]: pick };
      }
      // 不让状态型（寿元/灵石）成就把样本搅浑：两者都清到不会触发的值
      player.lifespanBonusYears = 0;
      useResourcesStore().spiritStone = { m: 1, e: 3 };

      const tier = playerTier();
      const before = resourcesNow();
      const beforeAchieved = new Set(quests.achieved);
      checkStateAchievements();
      const after = resourcesNow();
      const newly = ACHIEVEMENTS.filter(
        (a) => !beforeAchieved.has(a.id) && quests.achieved.includes(a.id),
      );
      unlockedTotal += newly.length;
      if (newly.length >= 3) richRuns += 1;

      const expected = { stone: 0, wudao: 0, herb: 0, ore: 0, page: 0, dust: 0 };
      for (const def of newly) {
        if (!def.reward) continue;
        const v = bundleValue(def.reward, tier);
        expected.stone += v.stone;
        expected.wudao += v.wudao;
        expected.herb += v.herb;
        expected.ore += v.ore;
        expected.page += v.page;
        expected.dust += v.dust;
        if (quests.achievedTiers[def.id] !== tier) {
          fails.push(
            `#${i} ${def.id} 记录档 ${String(quests.achievedTiers[def.id])} ≠ 解锁档 ${tier}`,
          );
        }
      }
      const got = delta(after, before);
      const label = `#${i} major=${player.major} sub=${player.sub} tier=${tier} newly=${newly.length}`;
      if (!closeNumber(got.stone, expected.stone)) {
        fails.push(`${label} 灵石差 ${got.stone} ≠ ${expected.stone}`);
      }
      for (const key of ["wudao", "herb", "ore", "page", "dust"] as const) {
        if (got[key] !== expected[key]) {
          fails.push(`${label} ${key} 差 ${got[key]} ≠ ${expected[key]}`);
        }
      }

      // 周期自愈再扫一次：已达成的一枚都不许重发
      const before2 = resourcesNow();
      checkStateAchievements();
      const again = delta(resourcesNow(), before2);
      if (Object.values(again).some((v) => v !== 0)) {
        fails.push(`${label} 第二次补扫又发了赏 ${JSON.stringify(again)}`);
      }
    }

    expect(fails.slice(0, 8), "成就发赏/档位/幂等对不上").toEqual([]);
    expect(unlockedTotal, "一枚成就都没解锁 —— 这条判据在空转").toBeGreaterThan(60);
    expect(richRuns, "没有一次同拍解锁 ≥3 枚 —— 连解场景没覆盖").toBeGreaterThan(3);
  });
});

describe("跨档 · 真导出 → 真导入：成就/档位/主线下标原样回来，且不重发", () => {
  it("已达成、已记档、已推进的状态往返后逐项相等，补扫零入账", async () => {
    initPlayer();
    muteDailies();
    const player = usePlayerStore();
    const quests = useQuestsStore();
    player.major = 12;
    player.sub = 7;
    quests.counters = { kills: 320, explores: 12, bossKills: 11 };
    quests.mainIdx = 9;
    // 先自愈到一个不动点：导出的是「该发的都发过」的状态
    checkStateAchievements();
    const tier = playerTier();
    const achievedBefore = [...quests.achieved].sort();
    const tiersBefore = { ...quests.achievedTiers };
    const mainBefore = quests.mainIdx;
    const countersBefore = { ...quests.counters };
    const resourcesBefore = resourcesNow();

    /*
     * pinia 的持久化订阅在微任务里落队；先让一拍再导出，
     * 否则读到的是「上一拍的状态」—— 那是测试节奏问题，不是产品问题。
     */
    await nextTick();
    // 真导出（含落盘 flush / 读己所写）→ 真导入（清空旧档、逐片写回）
    const snapshot = buildExportSnapshot();
    expect(snapshot.skipped, "夹具失效：一份正常档导出不该缺片").toEqual([]);
    const err = importSaveText(JSON.stringify(snapshot.payload));
    expect(err, "夹具失效：自己导出的档必须能自己导入").toBeNull();
    bootStores();
    sanitizeOfflineInputs();

    const quests2 = useQuestsStore();
    expect([...quests2.achieved].sort(), "成就表往返后变了").toEqual(achievedBefore);
    expect(quests2.achievedTiers, "成就的达成档位往返后变了").toEqual(tiersBefore);
    expect(quests2.mainIdx, "主线下标往返后变了").toBe(mainBefore);
    expect(quests2.counters, "计数器往返后变了").toEqual(countersBefore);
    expect(quests2.achievedTiers["a_k300"] ?? null, "样本里应有一枚带档位的成就").not.toBeNull();
    expect(quests2.achievedTiers["a_k300"]).toBe(tier);

    const resourcesAfter = resourcesNow();
    for (const key of ["stone", "wudao", "herb", "ore", "page", "dust"] as const) {
      expect(resourcesAfter[key], `导入后 ${key} 与导出前不一致`).toBe(resourcesBefore[key]);
    }

    // 启动补扫（周期自愈）在导入档上再跑一次：已达成的一枚都不许重发
    const before = resourcesNow();
    checkStateAchievements();
    const again = delta(resourcesNow(), before);
    expect(again, "导入后补扫重发了已发过的赏").toEqual({
      stone: 0,
      wudao: 0,
      herb: 0,
      ore: 0,
      page: 0,
      dust: 0,
    });
  });
});

describe("B47 边界 · 成就达成档位的修形只过滤非正，不夹档位（未修）", () => {
  it("坏档写 1e9 / 1.7 会原样留下：成就页按它折出天文数字的灵石（显示层）", () => {
    importSaveAndBoot({
      game: { started: true },
      player: { major: 10 },
      quests: {
        achieved: ["a_k1000", "a_q4", "a_r0"],
        mainIdx: 0,
        achievedTiers: { a_k1000: 1e9, a_q4: 1.7, a_r0: -3 },
      },
    });
    sanitizeOfflineInputs();
    const quests = useQuestsStore();
    // 负档被过滤（t > 0），这是修形已经做了的那一半
    expect(quests.achievedTiers["a_r0"]).toBeUndefined();
    // 超界/小数原样保留 —— 正是 B47 登记的那一半
    expect(quests.achievedTiers["a_k1000"]).toBe(1e9);
    expect(quests.achievedTiers["a_q4"]).toBe(1.7);
    // 把成就表补成全达成、主线推到末态，隔离「补扫解锁别的成就/主线」的赏
    quests.achieved = ACHIEVEMENTS.map((a) => a.id);
    quests.mainIdx = MAIN_QUESTS.length;

    const reward = ACHIEVEMENTS.find((a) => a.id === "a_k1000")!.reward!;
    const text = rewardTextAtTier(reward, quests.achievedTiers["a_k1000"]!);
    expect(text, "天文数字的档位仍然印出了灵石（不是空文案）").toContain("灵石");
    expect(
      Number.isFinite(toNum(stoneByTier(1e9, reward.stoneTier!))),
      "B47 的读数变了：1e9 档已不再溢出 —— 若已修，请更新本条边界",
    ).toBe(false);
    // 未修的理由：只影响「成就页显示的实发额」，资源一分不动（无写入口会写这个档位）
    const before = resourcesNow();
    checkStateAchievements();
    expect(resourcesNow()).toEqual(before);
  });
});

describe("误报排除 · 连推多节时早期主线也按当前档折实（设计，不是缺陷）", () => {
  it("同一笔结算里每一节都用同一个 playerTier，与 rewardText 的预览同参", () => {
    initPlayer();
    muteDailies();
    const player = usePlayerStore();
    const quests = useQuestsStore();
    quests.achieved = ACHIEVEMENTS.map((a) => a.id);
    player.major = 20;
    player.sub = 9;
    const counters: Record<string, number> = {};
    for (const def of MAIN_QUESTS) {
      if (def.cond.type === "counter") {
        counters[def.cond.key] = Math.max(counters[def.cond.key] ?? 0, def.cond.value);
      }
    }
    quests.counters = counters;
    quests.mainIdx = 0;
    const tier = playerTier();
    expect(tier).toBe(20);

    const before = resourcesNow();
    checkStateAchievements();
    const after = resourcesNow();
    const advanced = MAIN_QUESTS.slice(0, quests.mainIdx);
    expect(advanced.length, "前提失效：高境号没有连推主线").toBeGreaterThan(5);

    // 每一节（含最前面的 q_start）都按当前 tier=20 折实，而不是按它「原本该在」的低档
    const expectedStone = advanced.reduce(
      (sum, def) => sum + bundleValue(def.reward, tier).stone,
      0,
    );
    expect(delta(after, before).stone).toBeCloseTo(expectedStone, 6);
    // 与界面预览同一参：rewardText 也用 playerTier()，不是写死的低档数
    expect(rewardTextAtTier(MAIN_QUESTS[0]!.reward, tier)).not.toBe(
      rewardTextAtTier(MAIN_QUESTS[0]!.reward, 1),
    );
  });
});
