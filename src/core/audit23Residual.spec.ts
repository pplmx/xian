/**
 * 第二十三轮审计（道侣系统）已修项 D23-1~D23-4 的回归。
 */
import { describe, expect, it } from "vite-plus/test";
import { readSource } from "@/test/readSource";
import { stripComments } from "@/test/stripComments";
import { resetPinia } from "@/test/specKit";
import { usePlayerStore } from "@/stores/player";
import { advanceBond, chooseBondEvent, fall, nextGateHint } from "./daoluService";

function seedBond(over: Record<string, unknown> = {}) {
  resetPinia();
  const p = usePlayerStore();
  p.bond = {
    daoluId: "yunshu",
    stage: "confidant",
    fate: 60,
    trust: 60,
    accord: 60,
    shared: 24,
    opportunities: 0,
    nextEventAt: 6,
    doneEvents: [],
    fallen: false,
    departed: false,
    ...over,
  } as never;
  return p;
}

describe("D23-1 道侣足迹与下一次际遇在常态也渲染", () => {
  it("外层 v-if 覆盖「无待决但有足迹或际遇差」的情形", () => {
    const view = readSource("src/components/character/BondDialog.vue");
    expect(view).toContain("latestFootprintLine || eventShort !== null");
    expect(view).toContain("data-bond-footprint");
    expect(view).toContain("data-bond-event-gap");
  });
});

describe("D23-2 离线首领胜不替玩家抽道侣待决事件", () => {
  it("offline 调用 clearRegionAndUnlockNext 时传 bondOps=false", () => {
    const offline = readSource("src/core/offline.ts");
    expect(offline).toContain("clearRegionAndUnlockNext(region.id, false)");
    const exp = readSource("src/core/exploration.ts");
    expect(exp).toContain(
      "export function clearRegionAndUnlockNext(regionId: string, bondOps = true)",
    );
    expect(exp).toContain("if (bondOps) {");
    // 在线仍默认 true：原有调用不带第二参
    expect(exp).toContain("clearRegionAndUnlockNext(region.id);");
  });
});

describe("D23-3 选项预览报钳后实际增量", () => {
  it("贴近上限时预览与结算同值", () => {
    seedBond({ fate: 95, trust: 95, accord: 95, stage: "confidant" });
    const before = { fate: 95, trust: 95, accord: 95 };
    // 用真实结算核对：advanceBond 钳到 0..100
    const next = advanceBond({ fate: 8, trust: 19, accord: 4 });
    expect(next).not.toBeNull();
    expect(next!.fate).toBe(100);
    expect(next!.trust).toBe(100);
    expect(next!.accord).toBe(99);
    // 预览按 after-before 报
    const view = stripComments(readSource("src/components/character/BondDialog.vue"));
    expect(view).toContain("deltasOf(p.preview.outcome, p.preview.after)");
    expect(view).toContain("r.after.fate");
    // 源码：意图预览按 clamp 后算 after
    expect(view).toContain("fate: clampPercent((now?.fate ?? 0) + preview.fate)");
    expect(before.fate).toBe(95);
  });
});

describe("D23-4 已殁/已离后不再承诺下一阶", () => {
  it("fall 之后 gateHint 为 null，三衡不报「下一阶 · 知交」", () => {
    seedBond({ stage: "confidant", fate: 70, trust: 70, accord: 70, shared: 30 });
    expect(nextGateHint()).not.toBeNull();
    fall();
    expect(nextGateHint(), "已殁后 nextGateHint 应不再有下一阶").toBeNull();
    const view = stripComments(readSource("src/components/character/BondDialog.vue"));
    expect(view).toContain("if (!b || b.fallen || b.departed) return null;");
    expect(view).toContain("人已不在，此缘已尽");
    expect(view).toContain("人已离去，此缘已止");
    // 结算口径：fallen 下 advanceBond 必拒（与界面同步）
    expect(advanceBond({ trust: 5 })).toBeNull();
    expect(chooseBondEvent("be_meet", "accept")).toBeNull();
  });
});
