/**
 * 渡劫 · 末境目标境夹回境界表（B81 属性化）
 *
 * ## 历史缺陷（commit e7959f58，第四十批登记并收尾）
 *
 * `core/tribulationDecision.ts` 的 `tribulationTargetMajor` 直接返回
 * `player.major + 1`。末境（`major === MAX_MAJOR`）且小境满（`isMajorStep`）时，
 * 目标境算出 21 —— 而 `REALMS` / `SUB_NAMES` 只有 0..20，越界下标会被钳回末境，
 * 于是 `currentTribulationPlan` 按一个**不存在的下一境**取天时池与波次。
 *
 * 产品侧破境卡与渡劫面板都在 `atMaxRealm` 处拦下，正常路径不可达；这条守的是
 * 纯函数自己的契约：目标境不出境界表。夹持落在 `tribulationTargetMajor` 一处，
 * 因为 `currentStatGuard`、破境卡与面板都从同一个入口取目标境
 * （见 `tribTargetMajorSingleSource.spec`）。
 *
 * ## 旧实现红点
 *
 * 随机输入有 50% 直接落在末境；末境 + 大关时旧实现返回 `MAX_MAJOR + 1`，本属性
 * 期望 `MAX_MAJOR`，第一条这样的输入就红。即使劫型恰好撞上同一个（八分之一），
 * 目标境相等这一条仍然先红。
 *
 * ## 输入空间
 *
 * ```text
 * 境界     50% 末境（MAX_MAJOR），50% 0..MAX_MAJOR-1
 * 小境     0..SUB_LEVELS-1
 * 大关     isMajorStep 随机
 * 天时     随机 totalPlaySec（跨多个游戏日与四个界域，覆盖各天时池）
 * 三维     防御 / 气血随机，词条随机少量天劫抗性与气血百分比
 * ```
 *
 * 不变量不只是「夹回」：计划里的劫型必须与**同一个目标境 + 同一天时**的纯派生
 * `rollTribulation(target)` 逐位相同 —— 否则夹了目标境却仍按 21 取天时，等于只修了
 * 一半。期望渡过率必须落在 `TribulationPlan` 注释声明的 `[0.25, 0.95]` 区间。
 *
 * 固定种子由 `assertProperty` 从属性名派生；收缩先把输入压到「末境 + 大关」的
 * 最小形状，再压天时 / 三维。
 */
import { describe, expect, it } from "vite-plus/test";
import { MAX_MAJOR } from "@/data/realms";
import { SUB_LEVELS } from "@/data/constants";
import {
  currentTribulationPlan,
  rollTribulation,
  tribulationTargetMajor,
  type TribulationPlayer,
} from "@/core/tribulationDecision";
import { useGameStore } from "@/stores/game";
import { resetPinia } from "@/test/specKit";
import { resetSaveReader } from "@/core/singleWriter";
import { gn } from "@/utils/gnum";
import { assertProperty, bool, int } from "@/test/propertyHarness";

interface TribulationInput {
  major: number;
  sub: number;
  isMajorStep: boolean;
  totalPlaySec: number;
  defense: number;
  maxHp: number;
  tribulationResist: number;
  maxHpPct: number;
}

function playerOf(input: TribulationInput): TribulationPlayer {
  return {
    major: input.major,
    sub: input.sub,
    isMajorStep: input.isMajorStep,
    finalStats: {
      defense: gn(input.defense),
      maxHp: gn(input.maxHp),
      mods: { tribulationResist: input.tribulationResist, maxHpPct: input.maxHpPct },
    },
    linggen: null,
  };
}

function checkTribulation(input: TribulationInput): string | null {
  resetPinia();
  resetSaveReader();
  useGameStore().totalPlaySec = input.totalPlaySec;

  const player = playerOf(input);
  const target = tribulationTargetMajor(player);
  const expected = Math.min(MAX_MAJOR, input.major + (input.isMajorStep ? 1 : 0));
  if (target !== expected) {
    return (
      `目标境 ${target} ≠ ${expected}（major=${input.major}，isMajorStep=${input.isMajorStep}）` +
      ` —— 末境越出了境界表`
    );
  }
  if (!Number.isInteger(target) || target < 0 || target > MAX_MAJOR) {
    return `目标境 ${target} 不是 0..${MAX_MAJOR} 的整数`;
  }

  let plan: ReturnType<typeof currentTribulationPlan>;
  try {
    plan = currentTribulationPlan(player);
  } catch (error) {
    return `currentTribulationPlan 在目标境 ${target} 上抛错：${String(error)}`;
  }
  const expectedKind = rollTribulation(target);
  if (plan.kind !== expectedKind) {
    return (
      `计划劫型 ${plan.kind} 不是按目标境 ${target} 派生的 ${expectedKind}` +
      ` —— 目标境夹了，天时池却可能仍按表外境界取`
    );
  }
  if (plan.def.id !== plan.kind) {
    return `计划里的劫定义 ${plan.def.id} 与劫型 ${plan.kind} 不一致`;
  }
  if (!Number.isFinite(plan.expectedRate) || plan.expectedRate < 0.25 || plan.expectedRate > 0.95) {
    return `期望渡过率 ${plan.expectedRate} 落在 [0.25, 0.95] 之外`;
  }
  if (plan.prep.guard < 0 || plan.prep.guard > 3) return `护持准备度越界：${plan.prep.guard}`;
  if (!["danger", "hard", "ok", "easy"].includes(plan.verdict)) {
    return `决策档越界：${plan.verdict}`;
  }
  return null;
}

function genTribulation(rng: () => number): TribulationInput {
  return {
    major: rng() < 0.5 ? MAX_MAJOR : int(rng, 0, MAX_MAJOR - 1),
    sub: int(rng, 0, SUB_LEVELS - 1),
    isMajorStep: bool(rng),
    totalPlaySec: int(rng, 0, 86_400 * 400),
    defense: int(rng, 1, 1_000_000),
    maxHp: int(rng, 1, 10_000_000),
    tribulationResist: rng() * 0.3,
    maxHpPct: rng() * 0.2,
  };
}

function shrinkTribulation(
  input: TribulationInput,
  stillFails: (candidate: TribulationInput) => boolean,
): TribulationInput[] {
  const out: TribulationInput[] = [];
  const push = (patch: Partial<TribulationInput>): void => {
    const candidate = { ...input, ...patch };
    if (stillFails(candidate)) out.push(candidate);
  };
  // 先压到「末境 + 大关」的最小形状（旧实现的越界点）
  if (input.major !== MAX_MAJOR) push({ major: MAX_MAJOR });
  if (!input.isMajorStep) push({ isMajorStep: true });
  push({ totalPlaySec: 0 });
  push({ sub: 0 });
  push({ defense: 1 });
  push({ maxHp: 1 });
  push({ tribulationResist: 0 });
  push({ maxHpPct: 0 });
  return out;
}

describe("B81 · 末境目标境夹回境界表，计划同源", () => {
  it("目标境恒在 0..MAX_MAJOR；末境大关退化为本境劫，计划劫型按夹后目标境派生", () => {
    expect(() =>
      assertProperty<TribulationInput>({
        name: "B81 末境目标境夹回境界表",
        runs: 48,
        gen: genTribulation,
        check: checkTribulation,
        shrink: shrinkTribulation,
      }),
    ).not.toThrow();
  });
});
