/**
 * 宗门 / 弟子 · 跨档与离线的**数值域**（F43）
 *
 * ## 本组与既有判据的分工
 *
 * `src/core/fuzz/apprenticeRosterFuzz.spec.ts` 已守：派活→归来的账、收割幂等、
 * 出发档结算、坏档形状（等级/羁绊/任务/跨世之缘落在合法区间）、寻宝取丹单调、
 * 收徒价格与槽位。它**没有守任务里那枚「出发境界」的数值域** ——
 * sanitize 只检查 `rewardMajor` 是有限数，负值与超界值原样留下。
 *
 * ## 缺陷
 *
 * `stores/apprentice.ts` 的 sanitize 对 `task.rewardMajor` 的判据是：
 *
 * ```ts
 * rewardMajor: typeof rm === "number" && Number.isFinite(rm) ? rm : undefined
 * ```
 *
 * 而它是**收割时的结算境界**：`collectFinished` 把它交给
 * `apprenticeSpoils(archId, spec, rewardMajor, level)`，历练门类走
 * `stoneByTier(major, 3 + level)` —— 指数按 `major` 膨胀。于是一份导入档
 * （导入门槛只要求 player/game 是对象，`tier.rewardMajor` 随便写）写
 * `1_000_000_000`，修形后原样保留，一趟冒险归来就把灵石抬到 `e≈2.8e8`：
 *
 * ```text
 * 入口：解包附录 A（见下）→ engine.start() → sanitizeOfflineInputs()
 * 期望：rewardMajor 夹回 [0, MAX_MAJOR]，一趟的灵石与最高合法境界同量级
 * 实际：rewardMajor=1000000000，apprenticeSpoils 给 { m:2.49, e:278753601 }
 *       → toNum()=Infinity（UI 的差额/换算读到 Infinity）
 * ```
 *
 * 同族的既有判据都把它当缺陷处理过：背包里 `level:-20` 的坏件曾让强化倒赚
 * 3411 灵石（F8）、坊市负价曾让买货进账（F29）。「坏档能凭空造出资源」是
 * 本仓判定缺陷的标准之一，不是可接受的口径。
 *
 * ## 最小输入（解包附录 A）
 *
 * ```text
 * apprentice = { apprentices: [ { uid:"u", archId:"ap_lingtong", level:1, bond:0,
 *   task:{ spec:"adventure", startAt:0, finishAt:0, rewardMajor:1e9 } } ], rebirthKarma:0 }
 * ```
 *
 * ## 期望的修法（待 Lead 批准后落地）
 *
 * `sanitize()` 里把 `rewardMajor` 夹回 `[0, MAX_MAJOR]` 的整数（与
 * `player.sanitize()` 对 major 的同一条口径）；正常写入口
 * （`dispatch` 记 `usePlayerStore().major`）本来就只产生合法值，故这是纯修形。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { bootStores, installStorage } from "@/test/specKit";
import { dropPendingWrites, persistConfig } from "@/utils/storage";
import { saveReader } from "@/core/singleWriter";
import { sanitizeOfflineInputs } from "@/core/offline";
import { useApprenticeStore } from "@/stores/apprentice";
import { useResourcesStore } from "@/stores/resources";
import { apprenticeSpoils, type OwnedApprentice } from "@/core/apprenticeService";
import { toNum } from "@/utils/gnum";
import { MAX_MAJOR } from "@/data/realms";

/** 把一份分片按导入路径的形态写进 storage（persist 插件随后会水合它） */
function seedSlice(id: string, slice: unknown): void {
  localStorage.setItem(persistConfig(id).key, JSON.stringify(slice));
}

function sliceWithTask(task: Record<string, unknown>): unknown {
  return {
    apprentices: [{ uid: "u_test", archId: "ap_lingtong", level: 1, bond: 0, task }],
    rebirthKarma: 0,
  };
}

function firstTask(): NonNullable<OwnedApprentice["task"]> {
  const appr = useApprenticeStore().apprentices[0];
  expect(appr, "修形后弟子整位丢了 —— 这条判据的前提没了").toBeTruthy();
  expect(appr!.task, "修形后任务被整块作废 —— 这条判据的前提没了").toBeTruthy();
  return appr!.task!;
}

beforeEach(() => {
  installStorage();
  dropPendingWrites();
  bootStores();
  saveReader.value = false;
});

describe("F43 · 弟子任务的「出发境界」必须落在境界域内", () => {
  it("rewardMajor=1e9 的坏档：修形后夹回 MAX_MAJOR，收割不出现 Infinity", () => {
    seedSlice(
      "apprentice",
      sliceWithTask({ spec: "adventure", startAt: 0, finishAt: 0, rewardMajor: 1e9 }),
    );
    sanitizeOfflineInputs();
    const task = firstTask();
    expect(
      task.rewardMajor,
      "出发境界越界：收割按它算 stoneByTier，修形后仍是 1e9",
    ).toBeLessThanOrEqual(MAX_MAJOR);

    const spoils = apprenticeSpoils("ap_lingtong", "adventure", task.rewardMajor!, 1);
    expect(toNum(spoils.stone!), "一趟的灵石已大到 toNum 溢出为 Infinity").toBeLessThan(1e30);
    // 与「最高合法境界」同账，不留给坏档一个更大的口子
    expect(spoils).toEqual(apprenticeSpoils("ap_lingtong", "adventure", MAX_MAJOR, 1));
  });

  it("rewardMajor=-3 的坏档：修形后不为负（负档会被 stoneByTier 夹成第一档，静默改账）", () => {
    seedSlice(
      "apprentice",
      sliceWithTask({ spec: "adventure", startAt: 0, finishAt: 0, rewardMajor: -3 }),
    );
    sanitizeOfflineInputs();
    expect(firstTask().rewardMajor).toBeGreaterThanOrEqual(0);
  });

  it("rewardMajor=NaN 的内存坏值：修形丢掉该字段（回落当前境界），不写成 0 也不放过", () => {
    // JSON 里没有 NaN（持久化会写成 null），故这一路只在内存里构造：
    // 修形是唯一入口，它必须把任何非有限值一并收掉，而不是只挡 1e9。
    seedSlice(
      "apprentice",
      sliceWithTask({ spec: "adventure", startAt: 0, finishAt: 0, rewardMajor: 3 }),
    );
    sanitizeOfflineInputs();
    useApprenticeStore().apprentices[0]!.task!.rewardMajor = Number.NaN;
    sanitizeOfflineInputs();
    expect(firstTask().rewardMajor).toBeUndefined();
    // 回落到当前境界（0）时，一趟仍然只有合法量级
    const spoils = apprenticeSpoils("ap_lingtong", "adventure", firstTask().rewardMajor ?? 0, 1);
    expect(toNum(spoils.stone!)).toBeLessThan(1e30);
  });

  it("真实链路：坏档收割到账的灵石是有界的（不是只看字段，看流水）", () => {
    seedSlice(
      "apprentice",
      sliceWithTask({
        spec: "adventure",
        startAt: 0,
        finishAt: Date.now() - 60_000,
        rewardMajor: 1e9,
      }),
    );
    sanitizeOfflineInputs();
    const reaped = useApprenticeStore().collectFinished(Date.now(), 0);
    expect(reaped, "坏任务没有收割 —— 判据的前提没了").toHaveLength(1);
    const stone = useResourcesStore().spiritStone;
    expect(toNum(stone), `一趟冒险带回 ${JSON.stringify(stone)}，换算是 Infinity`).toBeLessThan(
      1e30,
    );
  });

  it("守卫：合法的 rewardMajor 原样保留（修形不是一律改成当前境界）", () => {
    seedSlice(
      "apprentice",
      sliceWithTask({ spec: "herb", startAt: 100, finishAt: 200, rewardMajor: 7 }),
    );
    sanitizeOfflineInputs();
    const task = firstTask();
    expect(task.rewardMajor).toBe(7);
    expect(task.startAt).toBe(100);
    expect(task.finishAt).toBe(200);
  });

  it("守卫：老档没有 rewardMajor 时仍留 undefined（收割回退当前境界，不补造）", () => {
    seedSlice("apprentice", sliceWithTask({ spec: "herb", startAt: 100, finishAt: 200 }));
    sanitizeOfflineInputs();
    expect(firstTask().rewardMajor).toBeUndefined();
  });
});
