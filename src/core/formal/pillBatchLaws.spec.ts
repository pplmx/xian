/**
 * 形式化验证 · 批量回气丹的实收回执与积余上限代数（F78，PB 组）
 *
 * ## 为什么单开一组（与既有判据的分工）
 *
 * F78 的定向回归在 `src/core/fuzz/pillBatchOverflowFuzz.spec.ts`：满积余连服 5 枚、
 * 只差一点、批量=连点各一条。这一份补的是**全定义域与等式**：
 *
 * ```text
 * pillBatch.spec          入口/计数/保料
 * pillOverflowFuzz (F9)   单服回气丹「回执 = 实际增量」
 * 本组                    批量：全部回气丹 × 水位 × 批量；回执 = 逐枚实收；
 *                         满积余白费枚数与逐枚模拟逐一相等；积余上限的闭式与单调性
 * ```
 *
 * ## 不变量（PB-1~PB-3）
 *
 * ```text
 * PB-1  批量 = 逐枚连点：对全部回气丹 × 4 个水位 × 2 个批量，
 *       `usePillBatch` 的返回值 / 最终灵气 / 剩余库存与「同一初始态下逐枚 `usePill`」
 *       逐项相等。来源 core/pillService.ts:173-221。
 *       定义域 20 味回气丹 × 4 水位 × 2 批量 = 160 格。
 * PB-2  回执 = 实际增量：批量提示必须报出本次真实涨的灵气；满积余时点名
 *       「白费」与枚数，部分入账时报「其中 N 枚白费」，N 与逐枚模拟数相等；
 *       没有白费时不许出现「白费」。来源 core/pillService.ts:205-219。
 *       定义域 20 味 × 4 水位 = 80 格（每格另跑一份逐枚模拟作独立参照）。
 * PB-3  积余上限代数：`gain = min(cap×pct, max(0, cap×10 − max(0, qi)))`；
 *       随 qi 单调不增；`qiPillOverflow` 的三分类与 gain 的三段一一对应；
 *       非有限入参一律 0。来源 core/pillService.ts:45-65。
 *       定义域 3 个容量 × 4 个比例 × 9 个水位 + 10 个退化格 = 118 格。
 * ```
 *
 * 状态：PB-1~PB-3 全部已证，未发现新反例。
 * 运行：`bun run test -- src/core/formal/pillBatchLaws.spec.ts`。
 */
import { describe, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useInventoryStore } from "@/stores/inventory";
import { useUiStore } from "@/stores/ui";
import { PILLS } from "@/data/pills";
import { QI_BANK_MULT } from "@/data/constants";
import { qiPillGain, qiPillOverflow, usePill, usePillBatch } from "@/core/pillService";

const QI_PILLS = PILLS.filter((p) => (p.instant?.qiPct ?? 0) > 0);
const QI_PILL = QI_PILLS[0]!;

function lastToast(): string {
  return useUiStore().toasts.at(-1)?.text ?? "";
}

/** 真 store：通知端口由 ui store 在 setup 时接上，不先取它，core 的 notify 会被静默丢弃 */
function fresh() {
  resetPinia();
  useUiStore();
  return {
    player: usePlayerStore(),
    res: useResourcesStore(),
    inv: useInventoryStore(),
  };
}

/** 某一味回气丹在给定水位下的 4 个水位值；积余上限 = 容量 × QI_BANK_MULT */
function levelsOf(bank: number): number[] {
  return [0, Math.floor(bank / 2), bank - 10, bank];
}

describe("不变量 PB-1:批量 = 逐枚连点（结果与库存逐项相等）", () => {
  it("20 味回气丹 × 4 水位 × 2 批量：eaten / qi / 库存三项与逐枚 usePill 相等", () => {
    const probe = fresh();
    const cap = probe.player.qiCapValue;
    const bank = cap * QI_BANK_MULT;
    let checked = 0;

    for (const pill of QI_PILLS) {
      for (const level of levelsOf(bank)) {
        for (const count of [2, 5]) {
          const batch = fresh();
          batch.res.setQi(level, batch.player.qiCapValue);
          batch.inv.addPill(pill.id, count);
          const eaten = usePillBatch(pill.id, count);
          const qiAfterBatch = batch.res.qi;
          const leftAfterBatch = batch.inv.pills[pill.id] ?? 0;

          const singles = fresh();
          singles.res.setQi(level, singles.player.qiCapValue);
          singles.inv.addPill(pill.id, count);
          let eatenBySingles = 0;
          for (let i = 0; i < count; i += 1) {
            if (!usePill(pill.id)) break;
            eatenBySingles += 1;
          }
          const qiAfterSingles = singles.res.qi;
          const leftAfterSingles = singles.inv.pills[pill.id] ?? 0;

          expect(eaten, `${pill.id} @ ${level} × ${count}：批量枚数`).toBe(eatenBySingles);
          expect(qiAfterBatch, `${pill.id} @ ${level} × ${count}：最终灵气`).toBeCloseTo(
            qiAfterSingles,
            6,
          );
          expect(leftAfterBatch, `${pill.id} @ ${level} × ${count}：剩余库存`).toBe(
            leftAfterSingles,
          );
          expect(leftAfterBatch, `${pill.id}：库存减少量应等于服下的枚数`).toBe(
            Math.max(0, count - eaten),
          );
          expect(qiAfterBatch, `${pill.id}：灵气不得超过积余上限`).toBeLessThanOrEqual(bank + 1e-6);
          checked += 1;
        }
      }
    }
    expect(QI_PILLS.length, "回气丹一族不得为空 —— 否则本组空转").toBeGreaterThan(0);
    expect(checked, "定义域下限：20 × 4 × 2").toBeGreaterThanOrEqual(160);
  });
});

describe("不变量 PB-2:回执 = 实际增量，白费枚数与逐枚模拟相等", () => {
  it("20 味回气丹 × 4 水位：回执里的增量与白费枚数由逐枚实收独立复算", () => {
    const probe = fresh();
    const cap = probe.player.qiCapValue;
    const bank = cap * QI_BANK_MULT;
    let checked = 0;

    for (const pill of QI_PILLS) {
      for (const level of levelsOf(bank)) {
        // 独立参照：同一初始态逐枚 usePill，数出「一枚都没加进去」的枚数
        const sim = fresh();
        sim.res.setQi(level, sim.player.qiCapValue);
        sim.inv.addPill(pill.id, 5);
        let wasted = 0;
        let eatenBySingles = 0;
        for (let i = 0; i < 5; i += 1) {
          const qiAtUse = sim.res.qi;
          if (!usePill(pill.id, true)) break;
          eatenBySingles += 1;
          if (sim.res.qi <= qiAtUse) wasted += 1;
        }
        const gained = sim.res.qi - level;

        const world = fresh();
        world.res.setQi(level, world.player.qiCapValue);
        world.inv.addPill(pill.id, 5);
        const eaten = usePillBatch(pill.id, 5);
        const toast = lastToast();

        expect(eaten, `${pill.id} @ ${level}：批量数量`).toBe(eatenBySingles);
        expect(world.res.qi - level, `${pill.id} @ ${level}：实际增量`).toBeCloseTo(gained, 6);
        if (gained > 1e-9) {
          expect(toast, `${pill.id} @ ${level}：回执没有报出实际增幅`).toContain("灵气 +");
        } else {
          expect(toast, `${pill.id} @ ${level}：零收益回执没有说白费`).toContain("白费");
          expect(toast, `${pill.id} @ ${level}：零收益回执没有点名枚数`).toContain(`${eaten} 枚`);
        }
        if (wasted > 0) {
          expect(toast, `${pill.id} @ ${level}：回执没有说白费`).toContain("白费");
          expect(toast, `${pill.id} @ ${level}：白费枚数 ${wasted} 没有出现在回执里`).toContain(
            `${wasted} 枚`,
          );
        } else {
          expect(toast, `${pill.id} @ ${level}：没有白费却报了白费`).not.toContain("白费");
        }
        checked += 1;
      }
    }
    expect(checked, "定义域下限：20 × 4").toBeGreaterThanOrEqual(80);
    expect(QI_PILL.instant?.qiPct, "回气丹夹具前提：确有 qiPct").toBeGreaterThan(0);
  });
});

describe("不变量 PB-3:积余上限的闭式、单调性与分类", () => {
  it("gain 恰为 min(cap×pct, 余量)；随 qi 单调不增；overflow 三分类与 gain 三段对应", () => {
    const caps = [1, 100, 1e6];
    const pcts = [0.05, 0.2, 0.5, 1];
    const checkedLevels = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 0.99, 1, 1.1];
    let checked = 0;

    for (const cap of caps) {
      const bank = cap * QI_BANK_MULT;
      for (const pct of pcts) {
        const promised = cap * pct;
        const gains: number[] = [];
        for (const fraction of checkedLevels) {
          const qi = bank * fraction;
          const gain = qiPillGain(qi, cap, pct);
          const room = Math.max(0, bank - Math.max(0, qi));
          expect(gain, `cap=${cap} pct=${pct} qi=${qi}：闭式`).toBeCloseTo(
            Math.min(promised, room),
            9,
          );
          expect(gain, "增益非负").toBeGreaterThanOrEqual(0);
          expect(gain, "增益不得超过名义量").toBeLessThanOrEqual(promised + 1e-9);
          gains.push(gain);

          const overflow = qiPillOverflow(qi, cap, pct);
          if (gain <= 0) expect(overflow, "无余量应判 full").toBe("full");
          else if (gain < promised - 1e-9)
            expect(overflow, "只加到余量应判 partial").toBe("partial");
          else expect(overflow, "足额应判 none").toBe("none");
          checked += 1;
        }
        for (let i = 1; i < gains.length; i += 1) {
          const prev = gains[i - 1]!;
          const curr = gains[i]!;
          expect(
            curr,
            `cap=${cap} pct=${pct}：水位上升时增益不得变大（${prev} → ${curr}）`,
          ).toBeLessThanOrEqual(prev + 1e-9);
        }
      }
    }

    // 退化格：非有限 / 负水位 / 越界水位 —— 一律夹进有限非负域
    const degenerate: [number, number, number, number][] = [
      [Number.NaN, 100, 0.5, 0],
      [0, Number.NaN, 0.5, 0],
      [0, 100, Number.NaN, 0],
      [Number.POSITIVE_INFINITY, 100, 0.5, 0],
      [0, Number.POSITIVE_INFINITY, 0.5, 0],
      [0, 100, Number.POSITIVE_INFINITY, 0],
      [-100, 100, 0.5, 50],
      [0, 100, 0, 0],
      [0, 100, -0.5, 0],
      [1e30, 100, 0.5, 0],
    ];
    for (const [qi, cap, pct, want] of degenerate) {
      const got = qiPillGain(qi, cap, pct);
      expect(got, `退化格 qi=${qi} cap=${cap} pct=${pct}`).toBeCloseTo(want, 9);
      checked += 1;
    }
    expect(checked, "定义域下限：3 × 4 × 9 + 10").toBeGreaterThanOrEqual(118);
  });
});
