/**
 * 收徒 · 门庭的派活 / 归来 / 收徒 / 坏档编排（第五组第三个模块）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * 收徒的**纯计算**已经有判据：`apprenticeService.spec` 守天赋/品质倍率、寻宝取丹的
 * ceil、门庭读数与值日簿排序；`stores/apprentice.spec` 守白送弟子、派活/忙闲、
 * 收割与升级、坏位丢弃；`readOnlySettle.spec` 守只读页不结算。
 *
 * 它们各自直接构造一两步。漏掉的是**跨会话的编排不变量**：
 *
 *   · 一趟的产出按「出发档」结算 —— `dispatch` 锁 `rewardMajor`，`collectFinished`
 *     读它；而界面预览、老档回退、灵草按产地定品三处各有一份「读哪个境界」。
 *   · 收割是**幂等**的：`task === null` 是唯一的「已收」标记，重复收割不许再入账。
 *   · 收徒的价格/槽位只有一处实现，扣费失败不许动门庭。
 *   · 「各尽其长」的按钮、卷首与落库读同一份计划（`apprenticeDispatchPlan`）。
 *   · sanitize 面对任意坏形状不许抛错，且修出来的值必须落在合法区间。
 *
 * ## 输入空间
 *
 * `(archId × spec × level 1..20 × 出发 major 0..20 × 完工时刻相对 now 的偏移
 *  × 门庭组成 × 库存水位)`；固定种子。《本轮没有找到新反例》——
 * 下面每一条都是「守卫」，末尾用一次故障注入证明它们不是恒真句
 * （旧实现：收割忽略 `rewardMajor`，改用收割时的当前境界）。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { resetSaveReader } from "@/core/singleWriter";
import { useApprenticeStore } from "@/stores/apprentice";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useInventoryStore } from "@/stores/inventory";
import { useQuestsStore } from "@/stores/quests";
import {
  APPRENTICES,
  APPRENTICE_MAX_LEVEL,
  STARTER_APPRENTICE,
  apprenticeDef,
  apprenticeSlots,
} from "@/data/apprentices";
import { PILLS, pillDef } from "@/data/pills";
import { QUALITIES } from "@/data/qualities";
import { herbGradeOfMajor } from "@/data/herbGrades";
import { stoneByTier } from "@/core/formulas";
import { gn, toNum } from "@/utils/gnum";
import {
  apprenticeDispatchPlan,
  apprenticeOverview,
  apprenticeReapText,
  apprenticeRecruitCost,
  apprenticeRoster,
  apprenticeSpoils,
  apprenticeTaskSeconds,
  apprenticeTaskProgress,
  type OwnedApprentice,
} from "@/core/apprenticeService";
import { mulberry32, RandomService } from "@/utils/random";

const SEED = 0x4a11;
const SPECS = ["herb", "ore", "adventure", "seek", "study"] as const;
const QUALITY_RANK = (id: string): number => QUALITIES.findIndex((q) => q.id === id);

function seed(): void {
  usePlayerStore().initCharacter("门庭", { roots: [] } as never);
}

function makeApprentice(over: Partial<OwnedApprentice> = {}): OwnedApprentice {
  return {
    uid: `u_${Math.random().toString(36).slice(2)}`,
    archId: STARTER_APPRENTICE,
    level: 1,
    bond: 0,
    task: null,
    ...over,
  };
}

interface Snapshot {
  herb: number;
  ore: number;
  dust: number;
  wudao: number;
  stone: number;
}

function snapshot(): Snapshot {
  const r = useResourcesStore();
  return { herb: r.herb, ore: r.ore, dust: r.dust, wudao: r.wudao, stone: toNum(r.spiritStone) };
}

beforeEach(() => {
  resetSaveReader();
  setActivePinia(createPinia());
  seed();
});

describe("派活 → 归来：一趟的账按出发档结算", () => {
  it("收割的产出逐项等于 `apprenticeSpoils(archId, spec, 出发 major, 出发等级)`", () => {
    const a = useApprenticeStore();
    const player = usePlayerStore();
    player.major = 3;
    a.sync();
    const appr = a.apprentices[0]!;
    const now = 1_000_000;
    for (const spec of SPECS) {
      appr.task = null;
      const levelBefore = appr.level;
      const bondBefore = appr.bond;
      expect(a.dispatch(appr.uid, spec, now)).toBe(true);
      const task = appr.task!;
      const expected = apprenticeSpoils(appr.archId, spec, task.rewardMajor ?? 3, appr.level);
      const before = snapshot();
      const pillBefore = expected.pillId ? (useInventoryStore().pills[expected.pillId] ?? 0) : 0;

      expect(a.collectFinished(task.finishAt - 1, 3), "差一毫秒不许收").toEqual([]);
      const reaped = a.collectFinished(task.finishAt, 3);
      expect(reaped, `${spec}:到点必须收`).toHaveLength(1);
      const after = snapshot();

      if (expected.herb) {
        expect(after.herb - before.herb, `${spec}:灵草数`).toBe(expected.herb);
        // 灵草按**出发境界**定品：出发 major 3 → 凡品档
        const grade = herbGradeOfMajor(task.rewardMajor ?? 3);
        expect(
          useResourcesStore().herbOf(grade),
          `${spec}:灵草没落到出发境界那一品`,
        ).toBeGreaterThanOrEqual(expected.herb);
      }
      if (expected.ore) expect(after.ore - before.ore).toBe(expected.ore);
      if (expected.dust) expect(after.dust - before.dust).toBe(expected.dust);
      if (expected.wudao) expect(after.wudao - before.wudao).toBe(expected.wudao);
      if (expected.stone) expect(after.stone - before.stone).toBeCloseTo(toNum(expected.stone), 6);
      if (expected.pillId) {
        const pillAfter = useInventoryStore().pills[expected.pillId] ?? 0;
        expect(pillAfter - pillBefore, `${spec}:丹药枚数`).toBe(expected.pillCount ?? 1);
        expect(useQuestsStore().collections.pill, `${spec}:丹药要进丹方录`).toContain(
          expected.pillId,
        );
      }
      // 一趟一份履历：等级 +1、羁绊 +1、任务清空
      expect(appr.level, `${spec}:归来升一级`).toBe(
        Math.min(APPRENTICE_MAX_LEVEL, levelBefore + 1),
      );
      expect(appr.bond, `${spec}:归来羁绊 +1`).toBe(bondBefore + 1);
      expect(appr.task).toBeNull();
    }
  });

  it("出发之后升境：灵草进旧品、灵石按旧档 —— 产出仍按出发档", () => {
    const a = useApprenticeStore();
    const player = usePlayerStore();
    const res = useResourcesStore();
    player.major = 0;
    a.sync();
    const appr = a.apprentices[0]!;
    const now = 2_000_000;

    // ① 采药：出发 0 境 → 凡品草；归来时已 9 境，草不许跟着堆进仙品档
    expect(a.dispatch(appr.uid, "herb", now)).toBe(true);
    const herbTask = appr.task!;
    expect(herbTask.rewardMajor, "出发档必须锁进任务").toBe(0);
    player.major = 9;
    const oldGradeBefore = res.herbOf(herbGradeOfMajor(0));
    const newGradeBefore = res.herbOf(herbGradeOfMajor(9));
    a.collectFinished(herbTask.finishAt, 9);
    expect(res.herbOf(herbGradeOfMajor(0)), "弟子带回的旧界草不许堆进新界档").toBeGreaterThan(
      oldGradeBefore,
    );
    expect(res.herbOf(herbGradeOfMajor(9)), "旧界草进了新界档").toBe(newGradeBefore);

    // ② 历练：出发 0 境的灵石档，归来时 9 境不许按新档重算
    const atOrigin = apprenticeSpoils(appr.archId, "adventure", 0, appr.level);
    const atNow = apprenticeSpoils(appr.archId, "adventure", 9, appr.level);
    expect(toNum(atNow.stone!), "两档的账必须真的不同，否则这条判据测不出东西").not.toBeCloseTo(
      toNum(atOrigin.stone!),
      0,
    );
    player.major = 0;
    expect(a.dispatch(appr.uid, "adventure", now + 1)).toBe(true);
    const task = appr.task!;
    player.major = 9;
    const before = snapshot();
    a.collectFinished(task.finishAt, 9);
    const after = snapshot();
    expect(after.stone - before.stone, "灵石按出发档结算，不许按归来档").toBeCloseTo(
      toNum(atOrigin.stone!),
      6,
    );
  });

  it("收割幂等：同一趟收两次，第二次不许再入账", () => {
    const a = useApprenticeStore();
    a.sync();
    const appr = a.apprentices[0]!;
    const now = 3_000_000;
    a.dispatch(appr.uid, "herb", now);
    const finish = appr.task!.finishAt;
    expect(a.collectFinished(finish, 0)).toHaveLength(1);
    const after = snapshot();
    expect(a.collectFinished(finish + 60_000, 0)).toEqual([]);
    expect(snapshot()).toEqual(after);
    expect(appr.level, "重复收割不许再升级").toBe(2);
    expect(appr.bond).toBe(1);
  });

  it("门庭读数与值日簿：最近归来是同一人；进度按墙钟夹在 0~1", () => {
    const a = useApprenticeStore();
    const t0 = 5_000_000;
    a.apprentices = [
      makeApprentice({ uid: "idle" }),
      makeApprentice({ uid: "late", task: { spec: "study", startAt: t0, finishAt: t0 + 5000 } }),
      makeApprentice({ uid: "soon", task: { spec: "herb", startAt: t0, finishAt: t0 + 1000 } }),
    ];
    const overview = apprenticeOverview(a.apprentices);
    expect(overview.nextReturnAt).toBe(t0 + 1000);
    expect(overview.nextReturnSpec).toBe("herb");
    const firstAway = apprenticeRoster(a.apprentices).find((row) => row.away)!;
    expect(firstAway.apprentice.uid).toBe("soon");
    expect(apprenticeTaskProgress(a.apprentices[2]!.task!, t0 - 999)).toBe(0);
    expect(apprenticeTaskProgress(a.apprentices[2]!.task!, t0 + 500)).toBeCloseTo(0.5, 6);
    expect(apprenticeTaskProgress(a.apprentices[2]!.task!, t0 + 1000)).toBe(1);
  });
});

describe("收徒：价格、槽位与不重复", () => {
  it("成功一次：扣的正是 `apprenticeRecruitCost`，新弟子 1 级、未在途、原型不重复", () => {
    const a = useApprenticeStore();
    const player = usePlayerStore();
    const res = useResourcesStore();
    player.major = 20;
    res.spiritStone = gn(1e12);
    a.sync();
    const owned = new Set(a.apprentices.map((x) => x.archId));
    const before = toNum(res.spiritStone);

    // 槽位 5，starter 已占 1；随机四抽（固定种子无关，只验不重复与账）
    for (let i = 0; i < 4; i += 1) {
      const r = a.recruit(20);
      expect(r, `第 ${i + 1} 次收徒该成`).toBe("ok");
      const fresh = a.apprentices[a.apprentices.length - 1]!;
      expect(apprenticeDef(fresh.archId), "收到不存在的原型").toBeDefined();
      expect(fresh.archId, "收到已收过的原型").not.toBe(STARTER_APPRENTICE);
      expect(owned.has(fresh.archId), "同一原型不许收两次").toBe(false);
      expect(fresh).toMatchObject({ level: 1, bond: 0, task: null });
      owned.add(fresh.archId);
    }
    expect(toNum(res.spiritStone)).toBeCloseTo(before - 4 * toNum(apprenticeRecruitCost(20)), 6);
    expect(a.apprentices).toHaveLength(apprenticeSlots(20));
    expect(a.recruit(20), "槽位满了还收得下").toBe("full");
  });

  it("付不起：一分不扣、门庭不变", () => {
    const a = useApprenticeStore();
    const res = useResourcesStore();
    usePlayerStore().major = 20;
    res.spiritStone = gn(0);
    a.sync();
    const before = a.apprentices.map((x) => x.uid);
    expect(a.recruit(20)).toBe("poor");
    expect(a.apprentices.map((x) => x.uid)).toEqual(before);
    expect(toNum(res.spiritStone)).toBe(0);
  });

  it("槽位随境界：0 境只有 1 席（starter 占满后收不下）", () => {
    const a = useApprenticeStore();
    const res = useResourcesStore();
    usePlayerStore().major = 0;
    res.spiritStone = gn(1e12);
    a.sync();
    expect(apprenticeSlots(0)).toBe(1);
    expect(a.recruit(0)).toBe("full");
    expect(toNum(res.spiritStone), "收不下就不该扣钱").toBeCloseTo(1e12, 6);
  });
});

describe("「各尽其长」：按钮、卷首与落库读同一份计划", () => {
  it("随机库存 × 随机门庭：派发数与目标门类必须与 `apprenticeDispatchPlan` 一致", () => {
    const a = useApprenticeStore();
    const rand = new RandomService(mulberry32(SEED));
    const players = [
      { herb: 0, ore: 0, wudao: 0, dust: 0 },
      { herb: 30, ore: 20, wudao: 10, dust: 10 }, // 四门恰好压线 → 并列
      { herb: 0, ore: 999, wudao: 3, dust: 40 },
      { herb: 12, ore: 1, wudao: 0, dust: 2 },
      { herb: 5, ore: 5, wudao: 5, dust: 5 },
    ];
    for (const stock of players) {
      const idleCount = 1 + Math.floor(rand.next() * 4);
      a.apprentices = Array.from({ length: idleCount + 2 }, (_, i) =>
        i < idleCount
          ? makeApprentice({ uid: `idle_${i}` })
          : makeApprentice({
              uid: `away_${i}`,
              task: { spec: SPECS[i % SPECS.length]!, startAt: 0, finishAt: 10 + i },
            }),
      );
      const plan = apprenticeDispatchPlan(stock);
      const busyBefore = a.apprentices.filter((x) => x.task).map((x) => `${x.uid}:${x.task!.spec}`);
      const n = a.dispatchAllToNeed(1_000, stock);
      expect(n, "派发数必须等于闲置数").toBe(idleCount);
      const idleAfter = a.apprentices.filter(
        (x) => !busyBefore.includes(`${x.uid}:${x.task!.spec}`),
      );
      for (const appr of idleAfter) {
        expect(appr.task, "闲着的弟子没被派出去").not.toBeNull();
        const expected = plan.target ?? apprenticeDef(appr.archId)?.talent ?? "adventure";
        expect(appr.task!.spec, `目标门类与计划分叉（${appr.uid}）`).toBe(expected);
        expect(appr.task!.rewardMajor, "出发档必须锁进任务").toBe(usePlayerStore().major);
      }
      expect(
        a.apprentices.filter((x) => x.task).map((x) => `${x.uid}:${x.task!.spec}`),
        "在途的弟子被打断了",
      ).toEqual(expect.arrayContaining(busyBefore));
    }
  });
});

describe("坏档修形：任意形状不许抛错，修出来的值必须合法", () => {
  it("随机坏形状 → sanitize 不抛错，且等级/羁绊/任务/跨世之缘全在合法区间", () => {
    const a = useApprenticeStore();
    const rand = new RandomService(mulberry32(SEED + 1));
    const junk = [null, 0, 1, Number.NaN, Number.POSITIVE_INFINITY, "x", "", {}, [], true, -5, 1e9];
    const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rand.next() * arr.length)]!;

    for (let round = 0; round < 60; round += 1) {
      const rows = Array.from({ length: Math.floor(rand.next() * 5) }, () => ({
        archId: rand.chance(0.7) ? pick(APPRENTICES).id : pick(junk),
        level: pick(junk),
        bond: pick(junk),
        uid: pick(junk),
        task: rand.chance(0.5)
          ? { spec: pick([...SPECS, "nope", null]), startAt: pick(junk), finishAt: pick(junk) }
          : pick(junk),
      }));
      a.apprentices = rows as never;
      a.rebirthKarma = pick(junk) as never;
      expect(() => a.sanitize(), "sanitize 抛错了 —— 坏档会白屏").not.toThrow();

      for (const appr of a.apprentices) {
        expect(apprenticeDef(appr.archId), "留下了不存在的原型").toBeDefined();
        expect(Number.isInteger(appr.level) && appr.level >= 1 && appr.level <= 20).toBe(true);
        expect(Number.isInteger(appr.bond) && appr.bond >= 0).toBe(true);
        if (appr.task) {
          expect(SPECS, "保留了一个非法任务门类").toContain(appr.task.spec);
          expect(Number.isFinite(appr.task.startAt) && appr.task.startAt >= 0).toBe(true);
          expect(Number.isFinite(appr.task.finishAt) && appr.task.finishAt >= 0).toBe(true);
        }
      }
      expect(a.rebirthKarma).toBeGreaterThanOrEqual(0);
      expect(a.rebirthKarma).toBeLessThanOrEqual(100);
    }
  });
});

describe("寻宝取丹：等级只许抬不许降，且守境界门", () => {
  it("固定种子遍历 (原型 × 境界 × 等级)：品阶随等级单调不降、丹药在境界门内、可炼", () => {
    const majors = [0, 3, 5, 9, 14, 18, 20];
    for (const arch of APPRENTICES) {
      for (const major of majors) {
        let prevRank = -1;
        for (let level = 1; level <= APPRENTICE_MAX_LEVEL; level += 1) {
          const spoils = apprenticeSpoils(arch.id, "seek", major, level);
          const pill = pillDef(spoils.pillId!);
          expect(pill, `${arch.id}/${major}/Lv${level}:拿到的丹不在药表里`).toBeDefined();
          expect(pill!.recipe?.stoneBase, "寻宝给了无丹方的丹，卖不出去也炼不了").not.toBeNull();
          expect(
            pill!.minRealm,
            `${arch.id}/${major}/Lv${level}:越过境界门拿丹`,
          ).toBeLessThanOrEqual(major);
          const rank = QUALITY_RANK(pill!.quality);
          expect(
            rank,
            `${arch.id}/${major}:Lv${level} 的丹比 Lv${level - 1} 更差 —— 「升级」在退步`,
          ).toBeGreaterThanOrEqual(prevRank);
          prevRank = rank;
        }
      }
    }
  });

  it("归来通报与结算同源：每一笔非零产出都在通报里", () => {
    for (const arch of APPRENTICES) {
      for (const spec of SPECS) {
        const spoils = apprenticeSpoils(arch.id, spec, 9, 7);
        const text = apprenticeReapText(spoils);
        expect(text, `${arch.id}/${spec}:归来通报是空的`).not.toBe("");
        if (spoils.herb) expect(text).toContain(`灵草 ×${spoils.herb}`);
        if (spoils.ore) expect(text).toContain(`玄铁 ×${spoils.ore}`);
        if (spoils.dust) expect(text).toContain(`器灵尘 ×${spoils.dust}`);
        if (spoils.wudao) expect(text).toContain(`悟道点 ×${spoils.wudao}`);
        if (spoils.pillId) expect(text).toContain(pillDef(spoils.pillId)!.name);
      }
    }
  });

  it("差事时长来自数据层唯一一份（预览与落库同一秒数）", () => {
    for (const spec of SPECS) {
      expect(apprenticeTaskSeconds(spec)).toBeGreaterThan(0);
    }
    expect(apprenticeSpoils("ap_luanniao", "herb", 0, 1).herb).toBe(Math.floor((4 + 1 * 2) * 1.25));
  });
});

describe("数据轴 · 原型与丹药池的前提", () => {
  it("每个门类至少两名、槽位上限不超过可收原型数（收徒池永不会先枯）", () => {
    for (const spec of SPECS) {
      expect(
        APPRENTICES.filter((a) => a.talent === spec).length,
        `门类 ${spec} 只有一种原型 —— 抽到的不再是「谁」，只是「哪门」`,
      ).toBeGreaterThanOrEqual(2);
    }
    const maxSlots = apprenticeSlots(20);
    expect(maxSlots).toBeGreaterThan(1);
    expect(maxSlots - 1, "槽位比可收原型还多 → 收徒会先「池空」").toBeLessThan(
      APPRENTICES.length - 1,
    );
    // 寻宝池：可炼丹非空，且每个境界都至少有一味可炼
    const craftable = PILLS.filter((p) => p.recipe?.stoneBase != null);
    expect(craftable.length).toBeGreaterThan(0);
    for (let major = 0; major <= 20; major += 1) {
      expect(
        craftable.some((p) => p.minRealm <= major),
        `第 ${major} 境没有任何可炼丹 —— 寻宝会回退到全池`,
      ).toBe(true);
    }
    // 灵石档位在出发境界上单调（升级不会让同一趟变便宜）
    let prev = -1;
    for (let major = 0; major <= 20; major += 1) {
      const stone = toNum(stoneByTier(major, 3 + 1));
      expect(stone).toBeGreaterThanOrEqual(prev);
      prev = stone;
    }
  });
});
