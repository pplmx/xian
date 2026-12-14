/**
 * 轮回 · 非有限宿慧的两个阶段函数同口径（B80 属性化）
 *
 * ## 历史缺陷（commit e7959f58，第四十批登记并收尾）
 *
 * `data/samsara.ts` 里两个阶段函数对同一个非有限宿慧给出两种解释：
 *
 * ```text
 * stageAt(NaN)         → 第 0 阶（初入轮回）
 * nextStageAfter(NaN)  → null（按「已至顶阶」读）
 * ```
 *
 * 一低一高不只是数字不一致：阶位门控的全部是**增给**玩家的东西
 * （knownMaterialRank / enemyInsight / heavenInsight / themeFreeChoice /
 * keepOneGongfa），把 NaN 读成「已至顶阶」等于凭一个非法值白拿满阶见识与选择。
 * 正常路径到不了这里（`insightOnSave` 与 lore 五个表都会把坏值夹回有限数），
 * 故修的是**纯函数自己的契约**：两个入口先共用 `finiteInsight`，非有限值一律
 * 折成第 0 阶 —— 保守侧，不是顶阶。
 *
 * ## 旧实现红点
 *
 * 旧实现的 `nextStageAfter(NaN/±Infinity)` 返回 null，本属性期望第 1 阶；随机输入
 * 里有 45% 是非有限值，旧实现必然在第一条这样的输入上红。
 *
 * ## 输入空间
 *
 * ```text
 * 非有限      NaN / +Infinity / -Infinity
 * 阈值附近    SAMSARA_STAGES 每一阶的门槛 ± {0, 0.5, 1}
 * 一般有限    -500 ~ 5000 的随机整数（含负宿慧与远高于顶阶的宿慧）
 * ```
 *
 * 有限值上的不变量是**两个函数的读数彼此可复算**：`stageAt` 取不超过宿慧的最高
 * 一阶，`nextStageAfter` 取门槛严格大于宿慧的下一阶；两者必须与阶表逐项一致，
 * 且宿慧落在门槛上时下一阶正好是表的下一项。这条不变量在旧实现上也成立 ——
 * 它不是 B80 的红点，而是防止「把非有限值折 0」时把有限域一起改坏的守卫。
 *
 * 固定种子由 `assertProperty` 从属性名派生；收缩向更简单的非有限哨兵 / 阶表门槛走。
 */
import { describe, expect, it } from "vite-plus/test";
import { SAMSARA_STAGES, nextStageAfter, stageAt } from "@/data/samsara";
import { assertProperty, int, pick } from "@/test/propertyHarness";

interface InsightCase {
  insight: number;
}

const NON_FINITE = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY] as const;

function genInsight(rng: () => number): InsightCase {
  const roll = rng();
  if (roll < 0.15) return { insight: Number.NaN };
  if (roll < 0.3) return { insight: Number.POSITIVE_INFINITY };
  if (roll < 0.45) return { insight: Number.NEGATIVE_INFINITY };
  if (roll < 0.75) {
    const stage = pick(rng, SAMSARA_STAGES);
    return { insight: stage.insight + pick(rng, [-1, -0.5, 0, 0.5, 1]) };
  }
  return { insight: int(rng, -500, 5000) + (rng() < 0.2 ? 0.5 : 0) };
}

function checkInsight({ insight }: InsightCase): string | null {
  const stage = stageAt(insight);
  const next = nextStageAfter(insight);

  if (!Number.isFinite(insight)) {
    if (stage.index !== 0) {
      return `非有限宿慧 ${String(insight)} 没落回第 0 阶（得到第 ${stage.index} 阶）`;
    }
    if (next?.index !== 1) {
      return (
        `非有限宿慧 ${String(insight)} 的下一阶不是第 1 阶` +
        `（得到 ${next ? `第 ${next.index} 阶` : "null —— 被读成已至顶阶"}）`
      );
    }
    return null;
  }

  const expectedIndex = SAMSARA_STAGES.reduce(
    (acc, def, index) => (insight >= def.insight ? index : acc),
    0,
  );
  if (stage.index !== expectedIndex) {
    return (
      `stageAt(${insight}) 是第 ${stage.index} 阶，` +
      `按门槛应为第 ${expectedIndex} 阶（取不超过宿慧的最高一阶）`
    );
  }
  if (stage.index > 0 && stage.insight > insight) {
    return `stageAt(${insight}) 给出门槛 ${stage.insight} 的阶 —— 高于输入的宿慧`;
  }
  const expectedNext = SAMSARA_STAGES.find((def) => def.insight > insight) ?? null;
  if ((next?.index ?? null) !== (expectedNext?.index ?? null)) {
    return (
      `nextStageAfter(${insight}) 是 ${next ? `第 ${next.index} 阶` : "null"}，` +
      `按阶表应为 ${expectedNext ? `第 ${expectedNext.index} 阶` : "null"}`
    );
  }
  if (next && next.insight <= insight) {
    return `nextStageAfter(${insight}) 给出门槛 ${next.insight} 的阶 —— 不高于输入的宿慧`;
  }
  if (!next && stage.index !== SAMSARA_STAGES.length - 1) {
    return `nextStageAfter(${insight}) 返回 null，但 stageAt 只到第 ${stage.index} 阶`;
  }
  // 宿慧再多一点时阶不回落（同一张表上的单调性；只查有限域）
  if (Number.isFinite(insight + 1) && stageAt(insight + 1).index < stage.index) {
    return `宿慧 ${insight} → ${insight + 1} 反而从第 ${stage.index} 阶降阶了`;
  }
  return null;
}

function shrinkInsight(
  input: InsightCase,
  stillFails: (candidate: InsightCase) => boolean,
): InsightCase[] {
  const out: InsightCase[] = [];
  const candidates: number[] = [
    ...NON_FINITE,
    0,
    SAMSARA_STAGES[SAMSARA_STAGES.length - 1]!.insight,
    ...SAMSARA_STAGES.flatMap((stage) => [stage.insight, stage.insight - 1, stage.insight + 1]),
  ];
  if (Number.isFinite(input.insight)) {
    candidates.push(Math.trunc(input.insight / 2), input.insight - 1);
  }
  for (const insight of candidates) {
    if (Object.is(insight, input.insight)) continue;
    const candidate = { insight };
    if (stillFails(candidate)) out.push(candidate);
  }
  return out;
}

describe("B80 · 非有限宿慧的两个阶段函数必须说同一句话", () => {
  it("NaN / ±Infinity 折第 0 阶且下一阶是第 1 阶；有限域仍与阶表逐项一致", () => {
    expect(() =>
      assertProperty<InsightCase>({
        name: "B80 非有限宿慧的两个阶段函数同口径",
        runs: 80,
        gen: genInsight,
        check: checkInsight,
        shrink: shrinkInsight,
      }),
    ).not.toThrow();
  });
});
