/**
 * 即时丹 · 灵气积余上限下的回执与实扣（F9 回归）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * `pillService.spec` / `pillBatch.spec` 守的是「丹从包里出去、药力落下、批量等价」，
 * 每一条的起始灵气都在标称容量以下；`realmBanking.spec` 守的是「灵气可以积余到
 * `QI_BANK_MULT` 倍」；`usePill` 的 buff 分支另有 `buffOverflowOf` 把「已顶 / 续时」
 * 明确说出来（「药力已至上限,这一颗白费了」）。**灵气这条没有对应的口径**：
 *
 *   修形前：`qi = qiCapValue * QI_BANK_MULT` 时服回灵丹 —— 丹照扣、实际 +0，
 *   回执仍写「灵气 +上限的 50%」；`qi` 只差 10 点就顶时实际 +10，回执仍写 +50%。
 *
 * 输入空间：`(player.major, qiCapValue, resources.qi, instant.qiPct)`。灵气由心跳与
 * 离线结算按 `setQi` 夹到 `qiCapValue × QI_BANK_MULT`（`engine.ts:277` /
 * `offline.ts:255`），久挂必到上限，故「满 / 近满」是玩家真实能站着的位置。
 *
 * 修复：`pillService` 的 qiPct 分支按 `min(承诺量, 积余上限 − 当前)` 记账，
 * 回执报**实际增量**；满了说白费；同一份 `qiPillOverflow` 也给快捷栏置灰用
 * （`CultivationView.vue` 的 `overflow` 此前只算 buff）。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useInventoryStore } from "@/stores/inventory";
import { useUiStore } from "@/stores/ui";
import { PILLS } from "@/data/pills";
import { QI_BANK_MULT } from "@/data/constants";
import { formatNum } from "@/utils/format";
import { qiPillGain, qiPillOverflow, usePill, usePillBatch } from "@/core/pillService";

const QI_PILL = PILLS.find((p) => (p.instant?.qiPct ?? 0) > 0 && p.minRealm === 0)!;

function lastToast(): string {
  return useUiStore().toasts.at(-1)?.text ?? "";
}

beforeEach(() => {
  resetPinia();
  // 通知端口由 ui store 在 setup 时接上；不先取它，core 的 notify 会被静默丢弃。
  useUiStore();
});

describe("F9 灵气已至积余上限：回执必须报实际增量", () => {
  it("满：扣丹、实际 +0，回执不许再报「+上限的 N%」", () => {
    const player = usePlayerStore();
    const res = useResourcesStore();
    const inv = useInventoryStore();
    const cap = player.qiCapValue;
    res.setQi(cap * QI_BANK_MULT, cap);
    inv.addPill(QI_PILL.id, 1);
    const before = res.qi;

    expect(usePill(QI_PILL.id)).toBe(true);
    expect(res.qi, "满时灵气不该再涨").toBe(before);
    expect(inv.pills[QI_PILL.id] ?? 0, "丹照扣（是否该拒是产品选择，本判据只钉回执）").toBe(0);
    expect(lastToast(), "满时仍报收益").not.toMatch(/\+上限的\s*\d+%/);
    expect(lastToast(), "满时要说清为什么没涨").toMatch(/白费|已至上限|已顶/);
  });

  it("近满：实际只余 10 点，回执金额 = 实际增量（不是承诺的 50 点）", () => {
    const player = usePlayerStore();
    const res = useResourcesStore();
    const inv = useInventoryStore();
    const cap = player.qiCapValue;
    const bankCap = cap * QI_BANK_MULT;
    res.setQi(bankCap - 10, cap);
    inv.addPill(QI_PILL.id, 1);
    const before = res.qi;
    const promised = cap * QI_PILL.instant!.qiPct!;

    expect(usePill(QI_PILL.id)).toBe(true);
    const actual = res.qi - before;
    expect(actual, "实际增量应是上限余量").toBeCloseTo(10, 6);
    expect(actual).toBeLessThan(promised);
    expect(lastToast(), "回执金额与实扣不同源").toContain(formatNum(actual));
    expect(lastToast(), "近满时仍报承诺的整份").not.toMatch(/\+上限的\s*50%/);
  });

  it("（守卫）灵气见底：足额兑现，回执可写名义比例", () => {
    const player = usePlayerStore();
    const res = useResourcesStore();
    const inv = useInventoryStore();
    res.setQi(0, player.qiCapValue);
    inv.addPill(QI_PILL.id, 1);
    expect(usePill(QI_PILL.id)).toBe(true);
    expect(res.qi).toBeCloseTo(player.qiCapValue * QI_PILL.instant!.qiPct!, 6);
    expect(lastToast()).toContain("50%");
  });

  it("（守卫）批量连服与逐枚等价：满时第二枚不再虚报收益", () => {
    const player = usePlayerStore();
    const res = useResourcesStore();
    const inv = useInventoryStore();
    const cap = player.qiCapValue;
    // 只差一颗半：第一颗只补 10，第二颗白费
    res.setQi(cap * QI_BANK_MULT - 10, cap);
    inv.addPill(QI_PILL.id, 2);
    const batchStart = res.qi;
    expect(usePillBatch(QI_PILL.id, 2)).toBe(2);
    const batchGain = res.qi - batchStart;

    resetPinia();
    const player2 = usePlayerStore();
    const res2 = useResourcesStore();
    const inv2 = useInventoryStore();
    res2.setQi(player2.qiCapValue * QI_BANK_MULT - 10, player2.qiCapValue);
    inv2.addPill(QI_PILL.id, 2);
    const singleStart = res2.qi;
    usePill(QI_PILL.id, true);
    usePill(QI_PILL.id, true);
    expect(res2.qi - singleStart, "批量与逐枚的灵气入账不同").toBeCloseTo(batchGain, 6);
  });

  it("qiPillGain / qiPillOverflow：三种边界的纯函数口径", () => {
    const cap = 100;
    const bank = cap * QI_BANK_MULT;
    expect(qiPillGain(0, cap, 0.5)).toBe(50);
    expect(qiPillGain(bank - 10, cap, 0.5)).toBe(10);
    expect(qiPillGain(bank, cap, 0.5)).toBe(0);
    expect(qiPillGain(bank + 999, cap, 0.5), "越界的存量按 0 计，不许负收益").toBe(0);
    expect(qiPillOverflow(0, cap, 0.5)).toBe("none");
    expect(qiPillOverflow(bank - 10, cap, 0.5)).toBe("partial");
    expect(qiPillOverflow(bank, cap, 0.5)).toBe("full");
  });
});
