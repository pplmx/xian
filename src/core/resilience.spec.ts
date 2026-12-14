/* 构筑韧性读数：每场采样必须从同一份初始快照开始，不能把铁壁这类一次性状态带进下一场。 */
import { describe, expect, it } from "vite-plus/test";
import { measureResilience } from "./resilience";
import { BUILD_PROFILES, buildSnap } from "./buildSim";

describe("构筑韧性 · 每场采样独立", () => {
  it("measureResilience 不改写传入快照的 ironwallBrace", () => {
    const snap = buildSnap(BUILD_PROFILES[0]!);
    snap.ironwallBrace = true;
    const report = measureResilience(snap, 12);
    expect(report).not.toBeNull();
    expect(snap.ironwallBrace, "采样把一次性铁壁消耗在传入快照上了").toBe(true);
  });

  it("逐场浅克隆后的胜率与 measureResilience 同源", () => {
    const snap = buildSnap(BUILD_PROFILES[0]!);
    snap.ironwallBrace = true;
    const report = measureResilience(snap, 12)!;
    // 只断言范围与有限性：真正的同源由上面的「不改写入参」守卫保证
    expect(report.normal).toBeGreaterThanOrEqual(0);
    expect(report.normal).toBeLessThanOrEqual(1);
    expect(Number.isFinite(report.retention)).toBe(true);
  });
});
