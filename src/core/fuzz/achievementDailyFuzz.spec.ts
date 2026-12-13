/**
 * 成就 / 任务计数 · 满级替代日课与「成功」类日课的可达性（F14 / F15 回归）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * 日课与成就这条线的既有判据很密：`engineDailyParity` 对账「按计数增量结算」搬进库
 * 之后一位不差；`dailySettleOrder` 守「先结算再换期」；`achievementStartupSelfHeal`
 * 守老档补扫；`apexCultivation.spec` 守「满级那一档不含突破类目标」。
 *
 * 但它们都只问到**形状**，没有问「满级玩家真能推动这个计数器吗」：
 *
 *   `d_trib`（上一版满级替代日课）的注释说选它是因为「满级玩家仍会为天界试炼与远征
 *   渡劫」，而全仓唯一的 `track("tribulations")` 在 `attemptBreakthrough` 的成功分支
 *   里——那个函数在 `atMaxRealm` 时连 `ready` 都过不了（第一道门直接 return null）。
 *
 * `apexCultivation.spec` 的守卫写的是「源码里要有 `track("<counterKey>")`」，
 * 字符串确实在；**它没有问这行代码在满级时走不走得到**。这是「判据守的是字符串，
 * 不是产品」的又一个实例。修复把替代项换成 `soulsRefined`（器魂页凝炼，不看境界），
 * 并把这条守卫补成「有 track 点 + 入口不读 atMaxRealm」。
 *
 * 另一处是 `d_break`：上一版描述写「今日尝试突破 2 次」，而它读的 `breakthroughs`
 * 只在突破**成功**时累加；两次失败之后日课仍是 0/2。修复二选一，取「改描述」——
 * 与计数器同源，且不动成就「累计突破」的成功口径。
 *
 * ## 输入空间
 *
 * `(境界, 是否满级, 当日计数器向量, 日课日期/基准/已领, 凝魂入口的真实动作)`.
 * 本文件用真 store、真凝魂入口与真日课板（`settleDailies`），不另写一份结算逻辑。
 *
 * ## 结论
 *
 * F14 / F15 已修；下面的用例在修复前分别红在：
 * `d_trib` 的 counter 永远 0、`d_break` 的 desc 写着「尝试」而失败不计数。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { MAX_MAJOR } from "@/data/realms";
import { SUB_LEVELS } from "@/data/constants";
import { SOUL_REFINE_COST } from "@/data/souls";
import { DAILY_TASKS, dailyTasksFor } from "@/data/quests";
import { dailyRouteOf } from "@/ui/dailyRoutes";
import { dailyStateOf, rolloverDailyBoard, settleDailies } from "@/core/engineDailies";
import { attemptBreakthrough, breakthroughInfo } from "@/core/breakthrough";
import { refineEquipment } from "@/core/soulService";
import { canRefine } from "@/core/soulForge";
import { generateEquipment } from "@/core/equipGen";
import { RandomService, mulberry32 } from "@/utils/random";
import { useEndgameStore } from "@/stores/endgame";
import { useGameStore } from "@/stores/game";
import { useInventoryStore } from "@/stores/inventory";
import { usePlayerStore } from "@/stores/player";
import { useQuestsStore } from "@/stores/quests";
import { readSource } from "@/test/readSource";
import { stripComments } from "@/test/stripComments";

const BREAKTHROUGH = stripComments(readSource("src/core/breakthrough.ts"));
const SOUL_SERVICE = readSource("src/core/soulService.ts");

function initPlayer(): ReturnType<typeof usePlayerStore> {
  const player = usePlayerStore();
  player.initCharacter("测试道友", {
    gradeName: "凡灵根",
    growthMult: 1,
    roots: [{ element: "fire", aptitude: 50 }],
  } as never);
  useGameStore().markStarted();
  return player;
}

function atMaxRealm(): ReturnType<typeof usePlayerStore> {
  const player = initPlayer();
  player.major = MAX_MAJOR;
  player.sub = SUB_LEVELS - 1;
  player.exp = { m: 1, e: 20 };
  return player;
}

/** 一件能凝出器魂的满级装备 —— 词条来自真实生成器，不手改 affixes */
function refinableEquipment(): { uid: string } {
  const inventory = useInventoryStore();
  for (let seed = 1; seed < 50; seed += 1) {
    const inst = generateEquipment(MAX_MAJOR, new RandomService(mulberry32(seed)));
    if (!canRefine(inst)) continue;
    if (inventory.addEquipment(inst)) return inst;
  }
  throw new Error("生成不出可凝炼的装备 —— 夹具失效");
}

describe("成就 / 任务计数 · 日课可达性", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("F14 依据：满级无法突破，故 tribulations 不是满级可达来源", () => {
    atMaxRealm();
    const info = breakthroughInfo();
    expect(info.ready, "满级时突破被放行了 —— 这条缺陷的修复前提变了").toBe(false);
    expect(info.reason).toContain("大道尽头");
    expect(attemptBreakthrough(), "满级时突破入口应当拒绝").toBeNull();

    const trackAt = BREAKTHROUGH.indexOf('track("tribulations")');
    const attemptAt = BREAKTHROUGH.indexOf("export function attemptBreakthrough");
    const readyGuardAt = BREAKTHROUGH.indexOf("if (!info.ready)");
    expect(trackAt, '全仓没有 track("tribulations")').toBeGreaterThan(-1);
    expect(attemptAt, "找不到 attemptBreakthrough").toBeGreaterThan(-1);
    expect(trackAt, 'track("tribulations") 挪出了突破入口').toBeGreaterThan(attemptAt);
    expect(readyGuardAt, "attemptBreakthrough 的 ready 门没了").toBeGreaterThan(-1);
    expect(readyGuardAt, "ready 门排在 tribulations 累加之后 —— 前提变了").toBeLessThan(trackAt);
  });

  it("F14 · 满级替代日课「每日凝魂」能被满级玩家真推动", () => {
    atMaxRealm();
    const task = dailyTasksFor(true).find((t) => t.id === "d_soul");
    expect(task, "满级日课里没有 d_soul —— 替代项被换走了").toBeDefined();
    expect(task!.counterKey).toBe("soulsRefined");
    expect(
      dailyTasksFor(true).every((t) => (t.counterKey as string) !== "tribulations"),
      "满级日课又读回了只有突破成功才能推动的 tribulations",
    ).toBe(true);

    // 真的走一次凝魂入口（满级不设门槛），而不是只断源码里有 track 字符串
    useEndgameStore().addDaoSource(SOUL_REFINE_COST);
    const inst = refinableEquipment();
    expect(SOUL_SERVICE, "凝魂入口没有 track soulsRefined").toContain('track("soulsRefined")');
    expect(SOUL_SERVICE, "凝魂入口自己读了 atMaxRealm —— 满级玩家又做不掉了").not.toContain(
      "atMaxRealm",
    );
    expect(refineEquipment(inst.uid), "满级玩家应能凝魂").toBe(true);
    expect(useQuestsStore().counter(task!.counterKey)).toBe(1);

    const settled = settleDailies(
      dailyStateOf({ date: "2026-01-01", base: {}, done: [] }),
      useQuestsStore().counters,
      true,
    );
    expect(
      settled.settled.map((row) => row.task.id),
      "满级玩家凝出器魂后，替代日课应当结算",
    ).toContain(task!.id);

    expect(dailyRouteOf(task!.counterKey)?.route, "凝魂日课要指向器魂页").toBe("/souls");
  });

  it("F15 · 「每日破境」的描述与计数器同源：成功 2 次才完成，失败不算", () => {
    const dBreak = DAILY_TASKS.find((t) => t.id === "d_break")!;
    expect(dBreak.desc, "描述仍在说「尝试」，而计数器只数成功").not.toContain("尝试");
    expect(dBreak.desc, "描述要写清是成功").toContain("成功");
    expect(dBreak.counterKey).toBe("breakthroughs");

    const state = dailyStateOf({ date: "2026-01-01", base: {}, done: [] });
    const ok = settleDailies(state, { breakthroughs: 2 }, false);
    expect(
      ok.settled.map((row) => row.task.id),
      "成功两次应当完成",
    ).toContain("d_break");

    const failed = settleDailies(state, { breakthroughFails: 2 }, false);
    expect(
      failed.settled.map((row) => row.task.id),
      "描述已改为「成功」，失败两次就不该结算",
    ).not.toContain("d_break");
  });

  it("守卫：日课结算幂等 —— 同一天连算两次不会重复发赏，换期同一天不吞进度", () => {
    const task = DAILY_TASKS.find((t) => t.counterKey === "kills")!;
    const counters = { kills: task.target + 5, explores: 3, pillsUsed: 1 };
    const state = dailyStateOf({ date: "2026-01-01", base: {}, done: [] });

    const first = settleDailies(state, counters, false);
    expect(first.settled.map((row) => row.task.id)).toContain(task.id);
    const second = settleDailies(first.state, counters, false);
    expect(second.settled, "同一天第二次结算又发了一遍").toEqual([]);

    const rolled = rolloverDailyBoard(first.state, counters, "2026-01-02");
    expect(rolled.period).toBe("2026-01-02");
    expect(rolled.claimed, "换期要清空本期领取记录").toEqual([]);
    expect(rolled.base, "换期把此刻计数器记成本期基准").toMatchObject(counters);
    const again = rolloverDailyBoard(rolled, { kills: 999 }, "2026-01-02");
    expect(again, "同一期重复换期应原样返回（幂等），不能吞掉当天进度").toBe(rolled);
  });

  it("守卫：每一条日课的目标值边界 —— target-1 不结算，target 结算", () => {
    for (const task of DAILY_TASKS) {
      const base = dailyStateOf({ date: "2026-01-01", base: {}, done: [] });
      const below = settleDailies(base, { [task.counterKey]: task.target - 1 }, false);
      expect(
        below.settled.map((row) => row.task.id),
        `${task.name} 差 1 就结算了`,
      ).not.toContain(task.id);

      const at = settleDailies(base, { [task.counterKey]: task.target }, false);
      expect(
        at.settled.map((row) => row.task.id),
        `${task.name} 达标却没结算`,
      ).toContain(task.id);
    }
  });
});
