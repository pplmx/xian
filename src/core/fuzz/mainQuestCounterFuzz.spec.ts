/**
 * 主线任务链与计数器 · 全链可达、发赏守恒、读档幂等（第八组补充）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * 主线这条线已有 `engineChain.spec`（链本身的守卫/顺序/越界）、`engineChainParity`
 * （与迁移前 while 口径逐节对账）、`dailySettleOrder`（先结算再换期）、
 * `achievementDailyFuzz`（满级替代日课与计数器可达性）、`achievementStartupSelfHeal`
 * （启动补扫境界成就/称号）。它们各自的题目都很清楚，但都从**一两个手写状态**出发：
 *
 *   · 32 节链的**每一节都真的可达吗**？条件里有没有类型/键写错、被前一节吃掉？
 *   · 一次结算从第 i 节推到第 j 节时，**发出的赏是不是恰好等于这 j−i 节的面值之和**？
 *     （不多发、不漏发、不按错误的 tier 折实）
 *   · 读档修形之后 `mainIdx` 还停在原地吗？完成后（下标 == length）会不会被钳回末节
 *     又重发一次终章赏（第 166 轮修过的那个形状）？
 *   · 坏档把 `mainIdx` / 计数器写成 NaN、负数、小数、超界时，修形落点是否定义良好？
 *
 * ## 输入空间
 *
 * `(major ∈ 0..20, sub ∈ 0..9) × (计数器向量 ∈ {0, 阈值−1, 阈值, 大量}) ×
 * (mainIdx ∈ {-3, NaN, 1.9, 31, 32, 99}) × (成就表 ∈ {空, 全达成})`；
 * 随机 120 组跑「真结算 → 差量对账」，外加 32 节链的逐节可达性归纳。
 *
 * ## 结论
 *
 * 未发现新缺陷；本文件交付三组守卫与一条边界登记：
 *
 *   B18（边界，未修）满级**换板当天**能多领一条日课。日课板在 `atMaxRealm` 时把
 *   「每日破境」换成「每日凝魂」；若玩家当天先以 19 境领完常规日课、随后突破到
 *   20 境圆满，同一天里满级板新增的 `d_soul` 仍可结算 —— 那一天实际拿到 9 条赏。
 *   一次性（每档只有一次跨越），值 6 悟道；不修，登记在本文件与验证文档。
 *
 * 其余为守卫：32 节逐节可达；发赏差量 = 链上各节面值之和；完成态读档幂等
 * （不重发终章赏）；坏档 mainIdx / 计数器落回定义域。
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { ACHIEVEMENTS } from "@/data/achievements";
import { DAILY_TASKS, MAIN_QUESTS, dailyTasksFor, type DailyTaskDef } from "@/data/quests";
import { MAX_MAJOR } from "@/data/realms";
import { SUB_LEVELS } from "@/data/constants";
import { checkStateAchievements, evalCond, track } from "@/core/progress";
import { advanceMainChain, MAIN_CHAIN_MAX_STEPS } from "@/core/engineChain";
import { stoneByTier } from "@/core/formulas";
import { settleDailies } from "@/core/engineDailies";
import { todayStr } from "@/utils/time";
import { mulberry32 } from "@/utils/random";
import { toNum } from "@/utils/gnum";
import { usePlayerStore } from "@/stores/player";
import { useQuestsStore } from "@/stores/quests";
import { useResourcesStore } from "@/stores/resources";

function freshPlayer(major = 0, sub = 0): ReturnType<typeof usePlayerStore> {
  const player = usePlayerStore();
  player.initCharacter("测试道友", { roots: [] } as never);
  player.major = major;
  player.sub = sub;
  return player;
}

/** 把成就表全标成已达成：隔离主线发赏，避免成就赏污染差量 */
function muteAchievements(): void {
  useQuestsStore().achieved = ACHIEVEMENTS.map((a) => a.id);
}

/** 日课当期全领掉：隔离日课发赏（track 会顺带结算日课） */
function muteDailies(): void {
  const quests = useQuestsStore();
  quests.daily = { date: todayStr(), base: {}, done: DAILY_TASKS.map((t) => t.id) };
}

/** 某一段计数器的定义：把一条主线条件翻成它对玩家状态的最小要求 */
interface Requirement {
  major: number;
  sub: number;
  counters: Record<string, number>;
}

const EMPTY_REQ = (): Requirement => ({ major: 0, sub: 0, counters: {} });

function applyRequirement(req: Requirement, index: number): Requirement {
  const next: Requirement = { ...req, counters: { ...req.counters } };
  const cond = MAIN_QUESTS[index]!.cond;
  if (cond.type === "realm") next.major = Math.max(next.major, cond.major);
  else if (cond.type === "counter") {
    next.counters[cond.key] = Math.max(next.counters[cond.key] ?? 0, cond.value);
  } else if (cond.type === "custom") {
    const m = /^realm_(\d+)_(\d+)$/.exec(cond.key);
    if (m) {
      const major = Number(m[1]);
      const sub = Number(m[2]);
      if (major > next.major || (major === next.major && sub > next.sub)) {
        next.major = major;
        next.sub = sub;
      }
    }
  }
  return next;
}

describe("主线链 · 32 节逐节可达与内容契约", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("每一节都有可达状态：按链序累积条件后，链至少推得动这一节", () => {
    const unreachable: string[] = [];
    let req = EMPTY_REQ();
    for (let i = 0; i < MAIN_QUESTS.length; i += 1) {
      req = applyRequirement(req, i);
      freshPlayer(req.major, req.sub);
      const quests = useQuestsStore();
      quests.counters = { ...req.counters };
      quests.mainIdx = 0;
      const done = (node: { id: string }): boolean => {
        const def = MAIN_QUESTS.find((q) => q.id === node.id);
        return def !== undefined && evalCond(def.cond);
      };
      // 链一次最多推 5 节（守卫），走到这一节要按真实结算那样多轮推进
      let at = 0;
      for (let round = 0; round < MAIN_QUESTS.length; round += 1) {
        const out = advanceMainChain(at, done);
        if (out.index === at) break;
        at = out.index;
        if (out.atEnd) break;
      }
      if (at < i + 1) {
        unreachable.push(`第 ${i + 1} 节 ${MAIN_QUESTS[i]!.id} 在累积条件后仍不可达（停在 ${at}）`);
      }
    }
    expect(unreachable, "主线有走不到的节 —— 链上的条件写错了或与前一节冲突").toEqual([]);
  });

  it("链的内容事实：境界目标单调、同键计数阈值单调、赏格非空", () => {
    let lastMajor = -1;
    let lastCustom: [number, number] = [-1, -1];
    const lastCounter: Record<string, number> = {};
    const bad: string[] = [];
    for (const [i, q] of MAIN_QUESTS.entries()) {
      if (q.cond.type === "realm") {
        if (q.cond.major < lastMajor) bad.push(`${i} ${q.id}: 境界目标回落`);
        lastMajor = Math.max(lastMajor, q.cond.major);
      } else if (q.cond.type === "counter") {
        const prev = lastCounter[q.cond.key] ?? -1;
        if (q.cond.value <= prev)
          bad.push(`${i} ${q.id}: ${q.cond.key} 阈值不升（${prev}→${q.cond.value}）`);
        lastCounter[q.cond.key] = q.cond.value;
      } else if (q.cond.type === "custom") {
        const m = /^realm_(\d+)_(\d+)$/.exec(q.cond.key);
        if (m) {
          const pair: [number, number] = [Number(m[1]), Number(m[2])];
          if (pair[0] < lastCustom[0] || (pair[0] === lastCustom[0] && pair[1] < lastCustom[1])) {
            bad.push(`${i} ${q.id}: 小境界目标回落`);
          }
          lastCustom = pair;
        } else {
          bad.push(`${i} ${q.id}: custom 键 ${q.cond.key} 不是 realm_a_b —— evalCond 恒假`);
        }
      } else {
        bad.push(`${i} ${q.id}: 主线条件类型 ${q.cond.type} 不是链能判定的类型`);
      }
      const reward = q.reward;
      const total =
        (reward.stoneTier ?? 0) +
        (reward.wudao ?? 0) +
        (reward.herb ?? 0) +
        (reward.ore ?? 0) +
        (reward.page ?? 0) +
        (reward.dust ?? 0);
      if (total <= 0) bad.push(`${i} ${q.id}: 赏格为空`);
      if (
        reward.stoneTier !== undefined &&
        !(Number.isFinite(reward.stoneTier) && reward.stoneTier > 0)
      ) {
        bad.push(`${i} ${q.id}: stoneTier 不是正数`);
      }
    }
    expect(bad).toEqual([]);
    // 防空转：链确实覆盖到末境，否则「逐节可达」只是在浅段打转
    expect(MAIN_QUESTS.length, "主线链比守卫短").toBeGreaterThan(MAIN_CHAIN_MAX_STEPS);
    expect(MAIN_QUESTS.at(-1)!.cond).toMatchObject({ type: "realm", major: MAX_MAJOR });
  });
});

describe("主线发赏 · 差量守恒与读档幂等", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("真实路径：一次 track 推进 j−i 节，到账恰等于这 j−i 节面值之和", () => {
    const bad: string[] = [];
    let advancedRounds = 0;
    let completedRounds = 0;
    const cappedWarnings: unknown[][] = [];
    // 「撞上限要能说出来」：富档一次推 32 节必然撞到 5 节守卫，这些警告是契约的一部分
    const warn = vi
      .spyOn(console, "warn")
      .mockImplementation((...args) => void cappedWarnings.push(args));
    const rnd = mulberry32(0x51a1);
    for (let round = 0; round < 120; round += 1) {
      setActivePinia(createPinia());
      // 每 20 轮安排一组「富档」：保证样本里确实有走到链尾的局，防空转
      const rich = round % 20 === 19;
      const major = rich ? MAX_MAJOR : Math.floor(rnd() * (MAX_MAJOR + 1));
      const sub = rich ? SUB_LEVELS - 1 : Math.floor(rnd() * SUB_LEVELS);
      freshPlayer(major, sub);
      muteAchievements();
      muteDailies();
      const quests = useQuestsStore();
      quests.counters = rich
        ? {
            explores: 1,
            kills: 10,
            equipsGained: 5,
            gongfaLearned: 3,
            buildingUpgrades: 5,
            pillsCrafted: 5,
            bossKills: 999,
            upgrades: 20,
          }
        : {
            explores: Math.floor(rnd() * 3),
            kills: Math.floor(rnd() * 40),
            equipsGained: Math.floor(rnd() * 8),
            gongfaLearned: Math.floor(rnd() * 5),
            buildingUpgrades: Math.floor(rnd() * 8),
            pillsCrafted: Math.floor(rnd() * 8),
            bossKills: Math.floor(rnd() * 30),
            upgrades: Math.floor(rnd() * 30),
          };
      const resources = useResourcesStore();
      const before = {
        idx: quests.mainIdx,
        stone: toNum(resources.spiritStone),
        wudao: resources.wudao,
        herb: resources.herb,
        ore: resources.ore,
        page: resources.page,
        dust: resources.dust,
      };
      checkStateAchievements();
      const after = quests.mainIdx;
      const tier = Math.min(20, major * 2 + 1 + (sub >= 5 ? 1 : 0));
      const expected = { stone: 0, wudao: 0, herb: 0, ore: 0, page: 0, dust: 0 };
      for (const q of MAIN_QUESTS.slice(before.idx, after)) {
        if (q.reward.stoneTier) expected.stone += toNum(stoneByTier(tier, q.reward.stoneTier));
        expected.wudao += q.reward.wudao ?? 0;
        expected.herb += q.reward.herb ?? 0;
        expected.ore += q.reward.ore ?? 0;
        expected.page += q.reward.page ?? 0;
        expected.dust += q.reward.dust ?? 0;
      }
      const actual = {
        stone: toNum(resources.spiritStone) - before.stone,
        wudao: resources.wudao - before.wudao,
        herb: resources.herb - before.herb,
        ore: resources.ore - before.ore,
        page: resources.page - before.page,
        dust: resources.dust - before.dust,
      };
      const near = (a: number, b: number): boolean =>
        Math.abs(a - b) <= Math.max(1e-6, Math.abs(b) * 1e-9);
      if (!near(actual.stone, expected.stone)) {
        bad.push(
          `round ${round} (major ${major}/${sub}): 灵石 ${actual.stone} ≠ ${expected.stone}`,
        );
      }
      for (const key of ["wudao", "herb", "ore", "page", "dust"] as const) {
        if (actual[key] !== expected[key]) {
          bad.push(`round ${round}: ${key} ${actual[key]} ≠ ${expected[key]}`);
        }
      }
      if (after > before.idx) advancedRounds += 1;
      if (after === MAIN_QUESTS.length) completedRounds += 1;
    }
    warn.mockRestore();
    expect(bad.slice(0, 5), "主线发出的赏与链上各节面值之和不符").toEqual([]);
    // 防空转：随机样本里必须既有「推进了」也有「走到底」的局
    expect(advancedRounds, "120 组随机状态没有一组推进主线 —— 判据在空转").toBeGreaterThan(20);
    expect(completedRounds, "120 组随机状态没有一组走到链尾").toBeGreaterThan(0);
    expect(cappedWarnings.length, "撞上限时没有一句提示 —— capped 静默了").toBeGreaterThan(0);
  });

  it("完成态读档：mainIdx 保持 length（不钳回末节），补扫不再重发终章赏", () => {
    freshPlayer(MAX_MAJOR, SUB_LEVELS - 1);
    muteAchievements();
    muteDailies();
    const quests = useQuestsStore();
    quests.counters = {
      explores: 1,
      kills: 10,
      equipsGained: 5,
      gongfaLearned: 3,
      buildingUpgrades: 5,
      pillsCrafted: 5,
      bossKills: 999,
      upgrades: 20,
    };
    // 一次推 32 节会反复撞「5 节」守卫并打印诊断 —— 这条用例只关心账，不关心那句提示
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    playTrack();
    expect(quests.mainIdx, "富状态没有走到链尾").toBe(MAIN_QUESTS.length);
    // 先跑一次启动补扫（把境界成就的称号补齐），再取快照 —— 之后每次重扫都必须不动
    checkStateAchievements();
    const stone = toNum(useResourcesStore().spiritStone);
    const titles = [...quests.titlesOwned].sort();
    const achieved = [...quests.achieved].sort();

    // 「读档」：先后跑 player / quests 的修形，再跑两次启动补扫
    usePlayerStore().sanitize();
    quests.sanitize();
    expect(quests.mainIdx, "完成态在修形里被钳回末节 —— 下一次补扫会重发终章赏").toBe(
      MAIN_QUESTS.length,
    );
    checkStateAchievements();
    checkStateAchievements();
    expect(toNum(useResourcesStore().spiritStone), "完成态补扫重复发了终章赏").toBe(stone);
    expect([...quests.titlesOwned].sort(), "补扫改动了称号表").toEqual(titles);
    expect([...quests.achieved].sort(), "补扫改动了成就表").toEqual(achieved);
    warn.mockRestore();
  });

  it("坏档 mainIdx / 计数器：修形落回定义域，且修形本身不发赏", () => {
    freshPlayer(3, 0);
    const quests = useQuestsStore();
    for (const [input, expected] of [
      [Number.NaN, 0],
      [-3, 0],
      [1.9, 1],
      [31, 31],
      [32, 32],
      [999, MAIN_QUESTS.length],
    ] as const) {
      quests.mainIdx = input;
      quests.counters = { kills: -5, explores: Number.NaN, bogus: 2 } as never;
      quests.daily = { date: "", base: {}, done: [] };
      useResourcesStore().spiritStone = { m: 0, e: 0 } as never;
      quests.sanitize();
      expect(quests.mainIdx, `mainIdx=${input} 的修形落点不是 ${expected}`).toBe(expected);
      expect(quests.counters.kills, "负计数没夹回 0").toBe(0);
      expect(quests.counters.explores ?? 0, "NaN 计数没夹回 0").toBe(0);
      expect(toNum(useResourcesStore().spiritStone), "修形期间发了赏").toBe(0);
    }
  });

  /** 真实路径的推进：与 product 一样经 track（含成就/日课结算） */
  function playTrack(): void {
    track("kills", 0);
  }
});

describe("日课计数 · 满级换板当天（B18 边界）", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("同日先领常规板再满级：满级新增的那一条仍可结算（现状，登记为边界）", () => {
    const counters = {
      kills: 20,
      pillsUsed: 2,
      explores: 2,
      pillsCrafted: 3,
      upgrades: 4,
      breakthroughs: 3,
      bossKills: 2,
      equipsGained: 3,
      soulsRefined: 2,
    };
    const period = "2026-12-14";
    const regular = settleDailies({ period, base: {}, claimed: [] }, counters, false);
    expect(
      regular.settled.map((s) => s.task.id),
      "常规板不是 8 条",
    ).toEqual(dailyTasksFor(false).map((t) => t.id));
    const afterRegular = { period, base: {}, claimed: [...regular.state.claimed] };
    // 当天突破到满级：板从「每日破境」换成「每日凝魂」
    const apex = settleDailies(afterRegular, counters, true);
    const substituted: DailyTaskDef[] = dailyTasksFor(true).filter(
      (t) => !dailyTasksFor(false).some((r) => r.id === t.id),
    );
    expect(
      substituted.map((t) => t.id),
      "满级板没有替换掉 d_break",
    ).toEqual(["d_soul"]);
    expect(
      apex.settled.map((s) => s.task.id),
      "换板当天满级新增的日课没有再结算 —— 若这是修好的，请同步更新 B18 登记",
    ).toEqual(["d_soul"]);
    // 量化影响：这一天一共 9 条（常规 8 + 满级新增 1），一次性
    const total = regular.settled.length + apex.settled.length;
    expect(total, "换板当天实际领到的日课条数").toBe(dailyTasksFor(false).length + 1);
  });
});
