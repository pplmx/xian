/**
 * 形式化验证 · 弟子队列修形的定义域与不动点（B73 / B74，AP 组）
 *
 * ## 为什么单开一组（与既有判据的分工）
 *
 * B73/B74 的定向回归在 `stores/apprentice.spec.ts` 与 `fuzz/apprenticeRealmFuzz`
 * （真导入链）。它们给的是最小坏档与旧实现注入；这一份补**修形后置条件在显式
 * 有限域上的全枚举**，以及「正常档是恒等」这条容易被坏档用例忽略的一半：
 *
 * ```text
 * B73  uid 一一对应：合法行按 uid 只留首条、缺 uid 补新号且不与已收撞车；
 *      同 archId 不同 uid 不去重（两份独立家业）；修形幂等、每个 uid 派得动。
 * B74  finishAt > startAt 且 finishAt ≤ startAt + MAX_TASK_MS；
 *      倒序/零时长按本门标准时长重排（不坍成零时长），超长夹回最长一趟。
 * 正常档  合法写入的字段逐项不变（sanitize 是恒等），二次修形仍不动。
 * ```
 *
 * 来源：`stores/apprentice.ts:102-181` 的 sanitize；`MAX_TASK_MS` 由
 * `APPRENTICE_TASKS` 现算（本文件同样从数据表现算，不另抄数字）。
 *
 * ## 不变量（AP-1~AP-3）
 *
 * ```text
 * AP-1  修形后 uid 唯一、非空、类型为 string；坏 arch 整位丢弃；
 *       同 archId 不同 uid 保留；修形是幂等不动点；每个 uid 都派得动。
 *       定义域 9 类坏队列（含重复/缺号/空串/非字符串/坏原型/同原型双人）。
 * AP-2  任务时刻后置条件：startAt = max(0, floor(输入))；finishAt 为整数、
 *       严格大于 startAt、不超过 startAt + MAX_TASK_MS；倒序/零时长恰重排到
 *       startAt + 本门标准时长；超长恰夹到上限；其余保持不变。
 *       定义域 5 门类 × 4 个 startAt × 8 种 finishAt 形状 = 160 格。
 * AP-3  正常档恒等：all spec / 等级上界 / 羁绊 / 出发境界 / 标准时长 的合法队列
 *       修形后逐字段不变，二次修形仍不动。定义域 9 条合法记录。
 * ```
 *
 * 状态：AP-1~AP-3 全部已证，未发现新反例。
 * 运行：`bun run test -- src/core/formal/apprenticeSanitizeLaws.spec.ts`。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { useApprenticeStore } from "@/stores/apprentice";
import { apprenticeTaskSeconds, type OwnedApprentice } from "@/core/apprenticeService";
import { APPRENTICES, APPRENTICE_MAX_LEVEL, APPRENTICE_TASKS } from "@/data/apprentices";
import { MAX_MAJOR } from "@/data/realms";

const ARCH_A = APPRENTICES[0]!.id;
const ARCH_B = APPRENTICES[1]!.id;
/** 与 stores/apprentice.ts:75 同一推导：最长一趟的毫秒数 */
const MAX_TASK_MS = Math.max(...APPRENTICE_TASKS.map((t) => t.seconds)) * 1000;

beforeEach(resetPinia);

function clean(raw: unknown[]): OwnedApprentice[] {
  const store = useApprenticeStore();
  store.apprentices = raw as unknown as OwnedApprentice[];
  store.sanitize();
  return store.apprentices;
}

function base(uid: unknown, archId = ARCH_A): Record<string, unknown> {
  return { uid, archId, level: 1, bond: 0, task: null };
}

describe("不变量 AP-1:修形后 uid 一一对应，坏原型整位丢弃", () => {
  it("9 类坏队列：uid 唯一非空、同原型不同 uid 保留、修形幂等、每个 uid 派得动", () => {
    const cases: { label: string; raw: unknown[]; kept: number }[] = [
      { label: "同 uid ×2", raw: [base("a"), base("a")], kept: 1 },
      { label: "同 uid ×3 + 异 uid", raw: [base("a"), base("b"), base("a"), base("a")], kept: 2 },
      { label: "同 uid + 缺号", raw: [base("a"), base(undefined)], kept: 2 },
      { label: "两条缺号", raw: [base(undefined), base(undefined)], kept: 2 },
      { label: "同原型不同 uid", raw: [base("a", ARCH_A), base("b", ARCH_A)], kept: 2 },
      { label: "空串 uid", raw: [base("", ARCH_A), base("a", ARCH_B)], kept: 2 },
      {
        label: "非字符串 uid",
        raw: [base(42 as unknown as string, ARCH_A), base("a", ARCH_B)],
        kept: 2,
      },
      { label: "坏原型", raw: [base("a", ARCH_A), base("b", "arch_nope")], kept: 1 },
      {
        label: "缺号 + 重复号混排",
        raw: [base(undefined, ARCH_B), base("x", ARCH_A), base("x", ARCH_B)],
        kept: 2,
      },
    ];
    let checked = 0;

    for (const { label, raw, kept } of cases) {
      const once = clean(raw);
      expect(once.length, `${label}：保留条数`).toBe(kept);
      expect(new Set(once.map((a) => a.uid)).size, `${label}：uid 不唯一`).toBe(once.length);
      for (const appr of once) {
        expect(typeof appr.uid, `${label}：uid 类型`).toBe("string");
        expect(appr.uid.length, `${label}：uid 不得为空`).toBeGreaterThan(0);
        expect(
          APPRENTICES.some((x) => x.id === appr.archId),
          `${label}：留下了坏原型 ${appr.archId}`,
        ).toBe(true);
      }
      if (label === "同原型不同 uid") {
        expect(new Set(once.map((a) => a.archId)).size, "同原型不去重").toBe(1);
        expect(once.map((a) => a.uid).sort(), "两份独立家业的 uid 都在").toEqual(["a", "b"]);
      }

      // 幂等：修形输出再修形不动（缺号补出的新 uid 已落进队列）
      const twice = clean(once as unknown[]);
      expect(twice, `${label}：修形不是不动点`).toEqual(once);

      // 可派发：每个 uid 都能派出去；同一个人不会被派第二次
      const store = useApprenticeStore();
      for (const appr of store.apprentices) {
        expect(store.dispatch(appr.uid, "herb", 0), `${label}：${appr.uid} 派不动`).toBe(true);
        expect(store.dispatch(appr.uid, "herb", 0), `${label}：忙着的又被派了一次`).toBe(false);
        expect(
          store.apprentices.filter((a) => a.uid === appr.uid).length,
          `${label}：dispatch 认人应唯一`,
        ).toBe(1);
      }
      checked += 1;
    }
    expect(checked, "定义域下限：9 类坏队列").toBeGreaterThanOrEqual(9);
  });
});

describe("不变量 AP-2:任务时刻的有限域后置条件（B74）", () => {
  it("5 门类 × 4 个 startAt × 8 种 finishAt：重排/夹取/保持三支恰与闭式一致", () => {
    const startAts = [0, 1234, 1_000_000_000_000, -2500];
    let checked = 0;

    for (const taskDef of APPRENTICE_TASKS) {
      const stdMs = apprenticeTaskSeconds(taskDef.spec) * 1000;
      for (const startAt of startAts) {
        const shapes = [
          startAt - 1,
          startAt,
          startAt + 1,
          startAt + stdMs,
          startAt + stdMs + 1,
          startAt + MAX_TASK_MS,
          startAt + MAX_TASK_MS + 1,
          startAt + MAX_TASK_MS * 10,
        ];
        for (const finishAt of shapes) {
          const [out] = clean([
            {
              uid: `u_${taskDef.spec}_${startAt}_${finishAt}`,
              archId: ARCH_A,
              level: 1,
              bond: 0,
              task: { spec: taskDef.spec, startAt, finishAt, rewardMajor: 0 },
            },
          ]);
          const task = out!.task!;
          const wantStart = Math.max(0, Math.floor(startAt));
          const rawFinish = Math.max(0, Math.floor(finishAt));
          const wantFinish =
            rawFinish <= wantStart
              ? wantStart + stdMs
              : Math.min(rawFinish, wantStart + MAX_TASK_MS);

          expect(task.startAt, `${taskDef.spec}/${startAt}/${finishAt}：startAt`).toBe(wantStart);
          expect(task.finishAt, `${taskDef.spec}/${startAt}/${finishAt}：finishAt 闭式`).toBe(
            wantFinish,
          );
          expect(Number.isInteger(task.startAt), "startAt 必须是整数").toBe(true);
          expect(Number.isInteger(task.finishAt), "finishAt 必须是整数").toBe(true);
          expect(task.finishAt, "finishAt 必须严格晚于 startAt").toBeGreaterThan(task.startAt);
          expect(task.finishAt, "finishAt 不得超过最长一趟").toBeLessThanOrEqual(
            task.startAt + MAX_TASK_MS,
          );
          // 倒序/零时长不得坍成零时长任务（那会读档即判完工）
          if (rawFinish <= wantStart) {
            expect(task.finishAt - task.startAt, "倒序任务应按本门标准时长重排").toBe(stdMs);
          }
          // 超长恰夹在上限，不是随手取一个更小的数
          if (rawFinish > wantStart + MAX_TASK_MS) {
            expect(task.finishAt - task.startAt, "超长归期应恰夹到上限").toBe(MAX_TASK_MS);
          }
          checked += 1;
        }
      }
    }
    expect(checked, "定义域下限：5 × 4 × 8").toBeGreaterThanOrEqual(160);
  });
});

describe("不变量 AP-3:正常档是修形的恒等（不白改玩家队列）", () => {
  it("合法队列逐字段不变，二次修形仍不动", () => {
    const specs = APPRENTICE_TASKS.map((t) => t.spec);
    const legal: OwnedApprentice[] = specs.map((spec, i) => {
      const startAt = 10_000 + i * 1_000;
      return {
        uid: `legal_${i}`,
        archId: i % 2 === 0 ? ARCH_A : ARCH_B,
        level: i === 0 ? APPRENTICE_MAX_LEVEL : 1,
        bond: i,
        task: {
          spec,
          startAt,
          finishAt: startAt + apprenticeTaskSeconds(spec) * 1000,
          rewardMajor: i === 0 ? MAX_MAJOR : i,
        },
      };
    });
    legal.push(
      { uid: "legal_idle", archId: ARCH_A, level: 1, bond: 0, task: null },
      { uid: "legal_rare", archId: ARCH_B, level: APPRENTICE_MAX_LEVEL, bond: 3, task: null },
      {
        uid: "legal_noMajor",
        archId: ARCH_A,
        level: 2,
        bond: 1,
        task: {
          spec: "herb",
          startAt: 500,
          finishAt: 500 + apprenticeTaskSeconds("herb") * 1000,
        },
      },
      { uid: "legal_zeroStart", archId: ARCH_B, level: 1, bond: 0, task: null },
    );
    const before = JSON.parse(JSON.stringify(legal)) as OwnedApprentice[];
    const after = clean(legal as unknown[]);
    expect(after, "正常档被修形改动了").toEqual(before);
    expect(clean(after as unknown[]) as unknown[], "二次修形不是不动点").toEqual(after);
    expect(after.length, "正常档的条数不得变").toBe(before.length);
    expect(legal.length, "定义域下限：5 门类 + 4 条边界合法记录").toBeGreaterThanOrEqual(9);
  });
});
