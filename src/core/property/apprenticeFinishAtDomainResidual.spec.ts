/**
 * 收徒任务 · 归期必须落在「出发之后、最长一趟之内」（B74 属性化）
 *
 * ## 历史缺陷（commit 80c71bdd，第三十五批登记、第三十六批修）
 *
 * ```text
 * stores/apprentice.ts 的 sanitize 只做 Math.max(0, floor(finishAt))
 * · finishAt ≤ startAt：taskDone 立刻为真、进度报 1，坏档白拿一趟
 * · finishAt: 1e15：把一名弟子锁上数十年
 * ```
 *
 * 修复：非正时长按**本门标准时长**重排 `startAt + apprenticeTaskSeconds(spec) × 1000`；
 * 超长归期夹到 `startAt + MAX_TASK_MS`（`MAX_TASK_MS` 由 `APPRENTICE_TASKS` 现算）。
 * 正常档（`startAt + 现行标准时长`，含落在 MAX 以内的任意合法时长）逐字段不变。
 *
 * ## 旧实现红点
 *
 * 倒序 / 零时长档：旧实现 `finishAt ≤ startAt`，本组「时长 > 0」与「出发时刻不判
 * 完工」两条同时红；超长档：旧实现把 1e15 原样留下，本组「时长 ≤ MAX_TASK_MS」红。
 *
 * ## 输入空间
 *
 * - 门类：五个任务各一（标准时长 1800~5400 秒）；
 * - `startAt`：0 / 过去 / 未来 / 接近 2^53 的大数 / 负数 / 非整数；
 * - `finishAt`：倒序、零时长、短于一站、恰好一站、略超一站、远超 MAX、MAX 内随机；
 * - 真 store：`resetPinia()` 后塞一行 `apprentices`，`sanitize()` 后读回。
 *
 * 固定种子由 `assertProperty` 从属性名派生；收缩把两枚时刻与门类下标调小。
 */
import { describe, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { APPRENTICE_TASKS } from "@/data/apprentices";
import { apprenticeTaskProgress, apprenticeTaskSeconds, taskDone } from "@/core/apprenticeService";
import { useApprenticeStore } from "@/stores/apprentice";
import { assertProperty, int, shrinkNumbers } from "@/test/propertyHarness";

const MAX_TASK_MS = Math.max(...APPRENTICE_TASKS.map((task) => task.seconds)) * 1000;
const BASE = 1_700_000_000_000;

interface B74Input {
  spec: number;
  startAt: number;
  finishAt: number;
}

/** 出发时刻的几种坏形状（负、浮点、接近 2^53） */
function startAtOf(rng: () => number): number {
  switch (int(rng, 0, 5)) {
    case 0:
      return 0;
    case 1:
      return BASE + int(rng, 0, 1_000_000);
    case 2:
      return BASE - int(rng, 0, 1_000_000);
    case 3:
      return 9_000_000_000_000_000 + int(rng, 0, 1000);
    case 4:
      return -int(rng, 1, 1_000_000);
    default:
      return BASE + int(rng, 0, 1_000_000) + 0.75;
  }
}

/** 归期的几种坏形状：倒序、零、短、标准、略超、远超、MAX 内随机 */
function finishAtOf(rng: () => number, startAt: number, standardMs: number): number {
  switch (int(rng, 0, 6)) {
    case 0:
      return startAt - int(rng, 1, 1_000_000);
    case 1:
      return startAt;
    case 2:
      return startAt + int(rng, 1, standardMs - 1);
    case 3:
      return startAt + standardMs;
    case 4:
      return startAt + standardMs + int(rng, 1, 1_000_000);
    case 5:
      return startAt + MAX_TASK_MS + int(rng, 1, 1_000_000_000);
    default:
      return startAt + int(rng, 1, MAX_TASK_MS);
  }
}

describe("B74 · 坏档归期收进修形域", () => {
  it("修形后 finishAt - startAt ∈ (0, MAX_TASK_MS]；倒序按本门标准时长重排", () => {
    expect(() =>
      assertProperty<B74Input>({
        name: "弟子任务归期落在合法域",
        runs: 30,
        gen: (rng) => {
          const spec = int(rng, 0, APPRENTICE_TASKS.length - 1);
          const startAt = startAtOf(rng);
          const standardMs = apprenticeTaskSeconds(APPRENTICE_TASKS[spec]!.spec) * 1000;
          return { spec, startAt, finishAt: finishAtOf(rng, startAt, standardMs) };
        },
        check: ({ spec, startAt, finishAt }) => {
          const def = APPRENTICE_TASKS[spec];
          if (!def) return "门类下标越界 —— 判据空转";
          const standardMs = apprenticeTaskSeconds(def.spec) * 1000;
          const start = Math.max(0, Math.floor(startAt));
          const finishRaw = Math.max(0, Math.floor(finishAt));
          const spanRaw = finishRaw - start;
          const expectedFinish =
            spanRaw <= 0 ? start + standardMs : Math.min(finishRaw, start + MAX_TASK_MS);

          resetPinia();
          const store = useApprenticeStore();
          store.apprentices = [
            {
              uid: "bad-finish",
              archId: "ap_luanniao",
              level: 1,
              bond: 0,
              task: { spec: def.spec, startAt, finishAt, rewardMajor: 3 },
            },
          ] as never;
          store.sanitize();
          const row = store.apprentices[0];
          if (!row || !row.task) return "任务被整位丢弃了 —— 合法门类的任务应当留下";
          const task = row.task;

          if (task.spec !== def.spec) return `修形改掉了任务门类：${def.spec} → ${task.spec}`;
          if (task.startAt !== start) {
            return `startAt 未归一到非负整数：期望 ${start}，实际 ${task.startAt}`;
          }
          if (task.finishAt !== expectedFinish) {
            return (
              `finishAt 修正不对：期望 ${expectedFinish}，实际 ${task.finishAt}` +
              `（原始起点 ${startAt} / 归期 ${finishAt}）`
            );
          }
          const span = task.finishAt - task.startAt;
          if (!(span > 0)) {
            return `修形后仍是一趟零时长 / 倒序任务（span=${span}）—— 一读档就判完工`;
          }
          if (span > MAX_TASK_MS) {
            return `归期超出最长一趟（span=${span} > ${MAX_TASK_MS}）—— 弟子被锁住了`;
          }
          if (spanRaw <= 0 && span !== standardMs) {
            return `倒序/零时长没有按本门标准时长（${standardMs}ms）重排：实际 ${span}ms`;
          }
          if (spanRaw > MAX_TASK_MS && span !== MAX_TASK_MS) {
            return `超长归期没有夹到 MAX_TASK_MS（${MAX_TASK_MS}ms）：实际 ${span}ms`;
          }
          if (spanRaw > 0 && spanRaw <= MAX_TASK_MS && task.finishAt !== finishRaw) {
            return `合法归期被改动：期望 ${finishRaw}，实际 ${task.finishAt}`;
          }
          if (taskDone(row, task.startAt)) {
            return "修形后出发时刻仍当场判完工 —— 坏档白拿一趟";
          }
          if (apprenticeTaskProgress(task, task.startAt) !== 0) {
            return "修形后出发时刻的进度不是 0";
          }
          // 幂等：同一份档修两次不许再变
          const before = JSON.stringify(store.apprentices);
          store.sanitize();
          if (JSON.stringify(store.apprentices) !== before) {
            return "修形不幂等 —— 第二次 sanitize 又改动了归期";
          }
          return null;
        },
        shrink: (input, stillFails) =>
          shrinkNumbers(input, ["spec", "startAt", "finishAt"], stillFails),
      }),
    ).not.toThrow();
  });
});
