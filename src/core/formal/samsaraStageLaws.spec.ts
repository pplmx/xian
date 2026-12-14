/**
 * 形式化验证 · 轮回阶位函数同源（B80：非有限宿慧）
 *
 * ## 来源
 *
 * B80：`stageAt(NaN)` 落第 0 阶，而 `nextStageAfter(NaN)` 返回 null（读作
 * 「已至顶阶」）—— 同一个数被解释成两种阶段。修在 `src/data/samsara.ts`：
 * 两个入口先共用 `finiteInsight`，非有限宿慧折 0，故
 * `stageAt(NaN) = 第 0 阶`、`nextStageAfter(NaN) = 第 1 阶`。
 *
 * ## 方法
 *
 *   FB-1  有限域阶梯：在宿慧 0..1300 的逐点网格（1,301 点）上，`stageAt` 等于
 *         「门槛不超过 x 的最高一阶」、`nextStageAfter` 等于「门槛严格大于 x 的
 *         最低一阶」；两者同源：后继为空 ⇔ 已至顶阶，否则后继阶号恰为当前阶号 +1。
 *         另在每道门槛的两侧（t − 0.5 / t）逐阶核对半开区间语义。
 *   FB-2  非有限折叠：IEEE754 的全部非有限 double（NaN / ±Infinity，恰好 3 个）
 *         与有限 0 同归 —— 第 0 阶、下一阶第 1 阶；且第 0 阶的能力位全关
 *         （knownMaterialRank = 0、四个布尔门控 false），不凭非法值白拿满阶。
 *
 * ## 定义域与边界
 *
 * 宿慧的下界取读档后置条件：`insightOnSave` 把任意坏值夹成 `Math.max(0, raw)`
 * （`src/stores/player.ts:139-151`），`addInsight` 只接受正增量，故可达域是
 * `[0, +∞)`。**负的有限宿慧不在域内**：此时 `nextStageAfter(-1)` 会返回第 0 阶
 * （首个门槛 0 大于 −1），与 `stageAt(-1)` 的第 0 阶不构成「后继」关系 ——
 * 这是登记在 `docs/verification/invariants.md` 的域外形状，不是产品反例。
 *
 * 状态：FB-1 / FB-2 已证；未发现新反例。
 * 运行：`bun run test -- src/core/formal/samsaraStageLaws.spec.ts`。
 */
import { describe, expect, it } from "vite-plus/test";
import { SAMSARA_STAGES, stageAt, nextStageAfter } from "@/data/samsara";

const LAST = SAMSARA_STAGES.length - 1;
const TOP_INSIGHT = SAMSARA_STAGES[LAST]!.insight;
const SWEEP_MAX = TOP_INSIGHT + 200;

/** 契约模型：门槛不超过 x 的最高一阶（域内 x ≥ 0） */
function expectedStageIndex(x: number): number {
  let out = 0;
  for (const [i, stage] of SAMSARA_STAGES.entries()) {
    if (x >= stage.insight) out = i;
  }
  return out;
}

/** 契约模型：门槛严格大于 x 的最低一阶；没有则为 null */
function expectedNextIndex(x: number): number | null {
  const found = SAMSARA_STAGES.findIndex((stage) => stage.insight > x);
  return found < 0 ? null : found;
}

describe("不变量 FB-1：有限宿慧上的阶位与后继同源", () => {
  it("0..1300 逐点 1,301 格：stageAt = 最高不超门槛阶，nextStageAfter = 下一阶；后继空 ⇔ 顶阶", () => {
    let checked = 0;
    let sawTop = false;
    let sawCross = false;
    let prevIndex = 0;

    for (let x = 0; x <= SWEEP_MAX; x += 1) {
      const stage = stageAt(x);
      const next = nextStageAfter(x);
      const wantIndex = expectedStageIndex(x);
      const wantNext = expectedNextIndex(x);

      expect(stage, `宿慧 ${x}：stageAt 落错阶`).toBe(SAMSARA_STAGES[wantIndex]);
      expect(stage.index, `宿慧 ${x}：阶号与门槛表不符`).toBe(wantIndex);
      expect(stage.insight, `宿慧 ${x}：该阶门槛应不超过宿慧`).toBeLessThanOrEqual(x);
      if (wantNext === null) {
        expect(next, `宿慧 ${x}：已在顶阶，nextStageAfter 应为 null`).toBeNull();
        expect(stage.index, `宿慧 ${x}：null 只允许出现在顶阶`).toBe(LAST);
        sawTop = true;
      } else {
        expect(next, `宿慧 ${x}：nextStageAfter 落错阶`).toBe(SAMSARA_STAGES[wantNext]);
        expect(next!.index, `宿慧 ${x}：后继必须是下一阶`).toBe(stage.index + 1);
        expect(next!.insight, `宿慧 ${x}：后继门槛应严格更高`).toBeGreaterThan(x);
      }
      // 单调：宿慧只增，阶号不回落
      expect(stage.index, `宿慧 ${x}：阶号随宿慧回落`).toBeGreaterThanOrEqual(prevIndex);
      prevIndex = stage.index;
      if (stage.index !== expectedStageIndex(x - 1) && x > 0) sawCross = true;
      checked += 1;
    }

    // 门槛两侧：t − 0.5 仍在上一阶，t 恰进这一阶（半开区间）
    for (const stage of SAMSARA_STAGES) {
      expect(stageAt(stage.insight), `门槛 ${stage.insight}：应在该阶`).toBe(stage);
      if (stage.index > 0) {
        const below = stageAt(stage.insight - 0.5);
        expect(below.index, `门槛 ${stage.insight} − 0.5：应仍在上一阶`).toBe(stage.index - 1);
        checked += 1;
      }
      checked += 1;
    }

    expect(checked, "定义域下限：1,301 个逐点格 + 门槛两侧").toBeGreaterThanOrEqual(1_300);
    expect(sawTop, "扫描没有走到顶阶 —— null 分支没被覆盖").toBe(true);
    expect(sawCross, "扫描没有跨过任何门槛 —— 阶梯没被覆盖").toBe(true);
  });
});

describe("不变量 FB-2：非有限宿慧统一折成第 0 阶（保守侧）", () => {
  it("NaN / ±Infinity 恰 3 个值：两函数都与有限 0 同归，且一个阶位门控都不给", () => {
    const nonFinite = [NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    const base = SAMSARA_STAGES[0]!;
    let checked = 0;

    for (const x of nonFinite) {
      expect(Number.isFinite(x), `夹具前提：${String(x)} 应非有限`).toBe(false);
      expect(stageAt(x), `非有限宿慧 ${String(x)}：stageAt 不是第 0 阶`).toBe(base);
      expect(nextStageAfter(x), `非有限宿慧 ${String(x)}：nextStageAfter 不是第 1 阶`).toBe(
        SAMSARA_STAGES[1],
      );
      // 同源：与合法下界 0 句句相同
      expect(stageAt(x), `非有限宿慧 ${String(x)}：与有限 0 的 stageAt 不同归`).toBe(stageAt(0));
      expect(nextStageAfter(x), `非有限宿慧 ${String(x)}：与有限 0 的后继不同归`).toBe(
        nextStageAfter(0),
      );
      // 保守侧：阶位门控全是「不给」
      const stage = stageAt(x);
      expect(stage.knownMaterialRank, "非有限宿慧白拿了灵材阶位").toBe(0);
      expect(stage.enemyInsight, "非有限宿慧白拿了敌情").toBe(false);
      expect(stage.heavenInsight, "非有限宿慧白拿了天数").toBe(false);
      expect(stage.themeFreeChoice, "非有限宿慧白拿了自选命题").toBe(false);
      expect(stage.keepOneGongfa, "非有限宿慧白拿了保留功法").toBe(false);
      checked += 1;
    }

    expect(nonFinite.length, "IEEE754 非有限 double 恰 3 个值").toBe(3);
    expect(checked, "定义域下限：3 个非有限值 × 两函数 × 同归").toBeGreaterThanOrEqual(3);
  });
});
