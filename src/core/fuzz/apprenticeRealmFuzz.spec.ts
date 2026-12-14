/**
 * 宗门 / 弟子 · 跨档矩阵、转世凝缘与门庭队列
 *
 * ## 与既有判据的分工（先读）
 *
 * ```text
 * core/apprenticeService.spec   天赋/品质倍率、寻宝取丹单调、差事时长与通报
 * stores/apprentice.spec        白送弟子、派活/忙闲、收割与升级、坏位丢弃、转世清零
 * core/fuzz/apprenticeRosterFuzz 派活编排/归来账/收徒价格/坏档值域（起始弟子为主）
 * core/fuzz/apprenticeCrossSave   rewardMajor 的**数值域**（1e9 / -3 / NaN / 真实链路）
 * ```
 *
 * 它们各自钉住一个点。本文件补三块**状态更密**的输入空间：
 *
 *   A **跨档矩阵**：12 个弟子原型 × 5 个门类 × 等级 {1,7,19,20} × (出发档, 归来档)
 *     五组。既有编排判据主要用 starter（寻宝灵童）与一个门类；这里把「原型 × 门类 ×
 *     等级 × 出发档 × 归来档」摊开，核每一笔到账都等于**出发档**那一份 spoils。
 *   B **转世凝缘**：任意羁绊向量（含 1e9 级坏值）→ 只有真传才凝一缘，新世 starter
 *     一次性带回、连续 sync 不重复。既有 store 用例是手写两三个数。
 *   C **门庭队列**：任意在途/闲置组合（含归期打平）下，卷首读数与值日簿必须同一份真值；
 *     外加两条旧登记边界（duplicate uid、finishAt < startAt）—— 第三十六批已收紧进
 *     读档修形，这里留下新口径回归。
 *
 * 固定种子；全部纯函数 + 真 store。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { mulberry32, RandomService } from "@/utils/random";
import { resetPinia } from "@/test/specKit";
import { resetSaveReader } from "@/core/singleWriter";
import { useApprenticeStore } from "@/stores/apprentice";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useInventoryStore } from "@/stores/inventory";
import {
  APPRENTICES,
  APPRENTICE_MAX_LEVEL,
  BOND_TRUECODE_MIN,
  STARTER_APPRENTICE,
} from "@/data/apprentices";
import { herbGradeOfMajor } from "@/data/herbGrades";
import { pillDef } from "@/data/pills";
import {
  apprenticeOverview,
  apprenticeRoster,
  apprenticeSpoils,
  apprenticeTaskSeconds,
  apprenticeTaskProgress,
  taskDone,
  type OwnedApprentice,
} from "@/core/apprenticeService";
import { toNum } from "@/utils/gnum";

const SEED = 20260815;
const SPECS = ["herb", "ore", "adventure", "seek", "study"] as const;
const LEVELS = [1, 7, 19, APPRENTICE_MAX_LEVEL] as const;
/** 出发档 → 归来档：升境、降境（转世前）、同级、跨两品灵草 */
const REALM_PAIRS = [
  [0, 9],
  [9, 0],
  [2, 14],
  [14, 2],
  [20, 1],
] as const;

let a: ReturnType<typeof useApprenticeStore>;
let player: ReturnType<typeof usePlayerStore>;
let res: ReturnType<typeof useResourcesStore>;
let inv: ReturnType<typeof useInventoryStore>;

function rngOf(seed: number): RandomService {
  return new RandomService(mulberry32(seed));
}
function pick<T>(rng: RandomService, arr: readonly T[]): T {
  return arr[Math.floor(rng.next() * arr.length)]!;
}

beforeEach(() => {
  resetPinia();
  resetSaveReader();
  player = usePlayerStore();
  player.initCharacter("门庭", { roots: [] } as never);
  a = useApprenticeStore();
  res = useResourcesStore();
  inv = useInventoryStore();
});

describe("跨档矩阵 · 12 原型 × 5 门类 × 等级 × (出发档, 归来档)", () => {
  it("每一趟的到账 = `apprenticeSpoils(原型, 门类, 出发档, 出发等级)`，与归来档无关", () => {
    let n = 0;
    for (const arch of APPRENTICES) {
      for (const spec of SPECS) {
        for (const level of LEVELS) {
          for (const [depart, ret] of REALM_PAIRS) {
            n += 1;
            player.major = depart;
            const row: OwnedApprentice = {
              uid: `u${n}`,
              archId: arch.id,
              level,
              bond: 0,
              task: null,
            };
            a.apprentices = [row];
            const now = 1_000_000 + n;
            expect(a.dispatch(row.uid, spec, now), `${arch.id}/${spec}:派不出去`).toBe(true);
            const task = row.task!;
            expect(task.rewardMajor, `${arch.id}/${spec}:出发档没锁进任务`).toBe(depart);
            const expected = apprenticeSpoils(arch.id, spec, depart, level);

            const grade = herbGradeOfMajor(depart);
            const gradeOther = herbGradeOfMajor(ret);
            const before = {
              stone: toNum(res.spiritStone),
              herbAtGrade: res.herbOf(grade),
              herbAtReturn: res.herbOf(gradeOther),
              ore: res.ore,
              dust: res.dust,
              wudao: res.wudao,
              pill: expected.pillId ? (inv.pills[expected.pillId] ?? 0) : 0,
            };

            // 差一毫秒不许收；归来时人已在别的境界
            player.major = ret;
            expect(a.collectFinished(task.finishAt - 1, ret)).toEqual([]);
            const reaped = a.collectFinished(task.finishAt, ret);
            expect(reaped, `${arch.id}/${spec}/Lv${level}/${depart}→${ret}:到点没收`).toHaveLength(
              1,
            );
            expect(reaped[0]!.spoils, "收割的 spoils 与纯函数不同源").toEqual(expected);

            if (expected.herb) {
              expect(
                res.herbOf(grade) - before.herbAtGrade,
                `${arch.id}/${spec}:灵草没落到出发档那一品`,
              ).toBe(expected.herb);
              if (grade !== gradeOther)
                expect(res.herbOf(gradeOther), "灵草漏进了归来档").toBe(before.herbAtReturn);
            }
            if (expected.ore) expect(res.ore - before.ore).toBe(expected.ore);
            if (expected.dust) expect(res.dust - before.dust).toBe(expected.dust);
            if (expected.wudao) expect(res.wudao - before.wudao).toBe(expected.wudao);
            if (expected.stone)
              expect(res.spiritStone ? toNum(res.spiritStone) - before.stone : 0).toBeCloseTo(
                toNum(expected.stone),
                6,
              );
            if (expected.pillId) {
              expect(
                (inv.pills[expected.pillId] ?? 0) - before.pill,
                `${arch.id}/${spec}:丹药枚数`,
              ).toBe(expected.pillCount ?? 1);
              expect(
                pillDef(expected.pillId)?.minRealm,
                "寻宝越过出发档境界门",
              ).toBeLessThanOrEqual(depart);
            }
            // 一趟一份履历：等级封顶 +1、羁绊 +1、任务清空
            expect(row.level).toBe(Math.min(APPRENTICE_MAX_LEVEL, level + 1));
            expect(row.bond).toBe(1);
            expect(row.task).toBeNull();
          }
        }
      }
    }
    expect(n, "矩阵没有真的跑满（空集会假绿）").toBe(
      APPRENTICES.length * SPECS.length * LEVELS.length * REALM_PAIRS.length,
    );
  });
});

describe("转世凝缘 · 任意羁绊向量", () => {
  const JUNK_KARMA = [0, -5, 37, 99, 100, 101, 1e9, Number.NaN] as const;

  it("只有教出真传（≥100 趟）才凝一缘；新世 starter 一次性带回，连续 sync 不重复", () => {
    const rng = rngOf(SEED);
    for (let round = 0; round < 40; round += 1) {
      const count = 1 + Math.floor(rng.next() * 4);
      const bonds = Array.from({ length: count }, () =>
        Math.floor(pick(rng, [0, 1, 9, 10, 59, 60, 99, 100, 101, 1000, 1e9])),
      );
      a.apprentices = bonds.map((bond, i) => ({
        uid: `k${round}_${i}`,
        archId: pick(rng, APPRENTICES).id,
        level: 1 + Math.floor(rng.next() * APPRENTICE_MAX_LEVEL),
        bond,
        task: null,
      }));
      a.rebirthKarma = pick(rng, JUNK_KARMA) as never;
      expect(() => a.sanitize(), "坏 karma / 大羁绊让修形抛错").not.toThrow();
      expect(a.rebirthKarma).toBeGreaterThanOrEqual(0);
      expect(a.rebirthKarma).toBeLessThanOrEqual(BOND_TRUECODE_MIN);

      const maxBond = Math.max(...bonds);
      a.resetForRebirth();
      expect(a.apprentices, "转世没把弟子清空").toEqual([]);
      const karma = maxBond >= BOND_TRUECODE_MIN ? BOND_TRUECODE_MIN : 0;
      expect(a.rebirthKarma, "凝缘阈值/封顶不对").toBe(karma);

      a.sync();
      expect(a.apprentices, "新世不是恰好一名 starter").toHaveLength(1);
      expect(a.apprentices[0]!.archId).toBe(STARTER_APPRENTICE);
      expect(a.apprentices[0]!.bond, "starter 没带回那一丝缘").toBe(karma);
      expect(a.rebirthKarma, "缘不是一次性").toBe(0);
      const firstUid = a.apprentices[0]!.uid;
      a.sync();
      a.sync();
      expect(a.apprentices, "连续 sync 复制了 starter").toHaveLength(1);
      expect(a.apprentices[0]!.uid).toBe(firstUid);
    }
  });
});

describe("门庭队列 · 任意在途/闲置组合", () => {
  it("卷首读数与值日簿同一份真值：候差在前、在途按归期升序、最近归来是同一人", () => {
    const rng = rngOf(SEED + 1);
    for (let round = 0; round < 60; round += 1) {
      const count = Math.floor(rng.next() * 8);
      const now = 5_000_000;
      const rows: OwnedApprentice[] = Array.from({ length: count }, (_, i) => {
        const away = rng.chance(0.55);
        const startAt = now - Math.floor(rng.next() * 2_000_000);
        // 归期量化到少数几档，制造大量「打平」——排序的稳定兜底最容易在这里分叉
        const finishAt = away ? startAt + (Math.floor(rng.next() * 4) + 1) * 600_000 : 0;
        return {
          uid: `q${round}_${i}`,
          archId: pick(rng, APPRENTICES).id,
          level: 1 + Math.floor(rng.next() * APPRENTICE_MAX_LEVEL),
          bond: Math.floor(rng.next() * 200),
          task: away
            ? {
                spec: pick(rng, SPECS),
                startAt,
                finishAt,
                rewardMajor: Math.floor(rng.next() * 21),
              }
            : null,
        };
      });
      a.apprentices = rows;
      const awayRows = rows.filter((r) => r.task);
      const overview = apprenticeOverview(rows);
      const roster = apprenticeRoster(rows);

      expect(overview.total).toBe(rows.length);
      expect(overview.idle).toBe(rows.length - awayRows.length);
      expect(overview.away).toBe(awayRows.length);
      expect(overview.away + overview.idle).toBe(overview.total);
      expect(roster, "值日簿丢行/复制行").toHaveLength(rows.length);
      expect(new Set(roster.map((r) => r.apprentice.uid)).size).toBe(rows.length);

      // 候差在前：第一个 away 之后不许再出现 idle
      const firstAway = roster.findIndex((r) => r.away);
      if (firstAway >= 0)
        expect(
          roster.slice(firstAway).every((r) => r.away),
          "候差混进了在途段之后",
        ).toBe(true);

      // 在途按归期升序；同归期保持原收录序
      const awayOrder = roster.filter((r) => r.away).map((r) => r.apprentice);
      for (let i = 1; i < awayOrder.length; i += 1) {
        const prev = awayOrder[i - 1]!;
        const cur = awayOrder[i]!;
        expect(cur.task!.finishAt, "在途段归期倒挂").toBeGreaterThanOrEqual(prev.task!.finishAt);
        if (cur.task!.finishAt === prev.task!.finishAt)
          expect(rows.indexOf(prev), "同归期没按原收录序稳定").toBeLessThan(rows.indexOf(cur));
      }

      if (awayRows.length > 0) {
        const minFinish = Math.min(...awayRows.map((r) => r.task!.finishAt));
        expect(overview.nextReturnAt, "最近归期与值日簿不同源").toBe(minFinish);
        const first = awayOrder[0]!;
        expect(first.task!.finishAt, "卷首最近归来不是值日簿第一人").toBe(overview.nextReturnAt);
        expect(first.task!.spec).toBe(overview.nextReturnSpec);
        // overview 的「最近归来」必须真的存在于门庭里，而不是自己算一个数
        expect(rows.some((r) => r.task?.finishAt === overview.nextReturnAt)).toBe(true);
      } else {
        expect(overview.nextReturnAt).toBeNull();
        expect(overview.nextReturnSpec).toBeNull();
      }

      // 进度：恒在 0..1，已完工恒 1，未完工恒 <1；完工判定与进度同一口径
      for (const row of rows) {
        if (!row.task) continue;
        const progress = apprenticeTaskProgress(row.task, now);
        expect(Number.isFinite(progress)).toBe(true);
        expect(progress).toBeGreaterThanOrEqual(0);
        expect(progress).toBeLessThanOrEqual(1);
        const done = taskDone(row, now);
        if (row.task.finishAt <= now) {
          expect(done, "过了归期却没判完工").toBe(true);
          expect(progress, "完了却没报满").toBe(1);
        } else {
          expect(done, "没到归期就判完工").toBe(false);
          expect(progress, "没到归期就报满").toBeLessThan(1);
        }
      }
    }
  });
});

describe("坏档队列的两条边界（B73/B74，第三十六批已修）", () => {
  it("B-A 同 uid 只留首条：去重后人人派得动；同 archId 不同 uid 保留", () => {
    a.apprentices = [
      { uid: "dup", archId: "ap_luanniao", level: 1, bond: 0, task: null },
      { uid: "dup", archId: "ap_yaotong", level: 1, bond: 0, task: null },
      { uid: "twin", archId: "ap_luanniao", level: 1, bond: 0, task: null },
    ] as never;
    a.sanitize();
    // 只按 uid 去重（保留首条）；同 archId 不同 uid 是两份独立家业，不去重
    expect(a.apprentices).toHaveLength(2);
    expect(a.apprentices.map((x) => x.uid)).toEqual(["dup", "twin"]);
    expect(a.apprentices.filter((x) => x.archId === "ap_luanniao")).toHaveLength(2);

    expect(a.dispatch("dup", "herb", 1), "第一人派不出去").toBe(true);
    expect(a.apprentices[0]!.task).not.toBeNull();
    expect(a.dispatch("dup", "ore", 2), "同 uid 只该剩一条，已忙则派不动").toBe(false);
    // 去重之后另一人（不同 uid）派得动 —— 旧实现下第二人永远只能看着
    const twin = a.apprentices.find((x) => x.uid === "twin")!;
    expect(twin.task, "第二人初始应闲置").toBeNull();
    expect(a.dispatch("twin", "ore", 2)).toBe(true);
    expect(twin.task?.spec).toBe("ore");
  });

  it("B-B 倒序归期按本门标准时长重排：不立即完工，走完仍是出发档那一份账", () => {
    a.apprentices = [
      {
        uid: "backwards",
        archId: "ap_luanniao",
        level: 1,
        bond: 0,
        task: { spec: "adventure", startAt: 9e15, finishAt: 0, rewardMajor: 2 },
      },
    ] as never;
    a.sanitize();
    const row = a.apprentices[0]!;
    const task = row.task!;
    const spanMs = apprenticeTaskSeconds("adventure") * 1000;
    expect(task.finishAt, "倒序应重排成 startAt + 历练标准时长").toBe(9e15 + spanMs);
    expect(taskDone(row, 9e15), "修形后出发时刻仍当场完工").toBe(false);
    expect(apprenticeTaskProgress(task, 9e15), "修形后出发时刻进度应为 0").toBe(0);

    const before = toNum(res.spiritStone);
    const expected = apprenticeSpoils("ap_luanniao", "adventure", 2, 1);
    const reaped = a.collectFinished(9e15 + spanMs, 2);
    expect(reaped).toHaveLength(1);
    // 走完这一趟仍是出发档那一份账 —— 修形没有把它变成白拿
    expect(toNum(res.spiritStone) - before).toBeCloseTo(toNum(expected.stone!), 6);
  });
});
