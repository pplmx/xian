/**
 * 第十四轮审计（存档/导入导出/重置/离线归来）已修项 D3~D7 的源判据。
 */
import { describe, expect, it } from "vite-plus/test";
import { readSource } from "@/test/readSource";

describe("D6 离线首领也记 battles", () => {
  it("offline 首领战 track(battles) 与在线同源", () => {
    const src = readSource("src/core/offline.ts");
    const at = src.indexOf("bossFights += 1;");
    expect(at).toBeGreaterThan(0);
    expect(src.slice(at, at + 160)).toContain('track("battles")');
  });
});

describe("D3/D4 离线会话账与收尾", () => {
  it("trip 累计 dust 并写入 session.dustGain", () => {
    const src = readSource("src/core/offline.ts");
    expect(src).toContain("items: 0, wudao: 0, dust: 0");
    expect(src).toContain("dustGain: current.dustGain + trip.dust");
    expect(src).toContain("trip.dust += battleDust");
    expect(src).toContain("trip.dust += res.dust");
    expect(src).toContain("trip.dust += drops.dust");
  });

  it("走满时长先合并本段会话再 stopExploration('complete')", () => {
    const src = readSource("src/core/offline.ts");
    expect(src).toContain('stopExploration("complete")');
    expect(src).toContain("stopExploration,");
    expect(src, "stopExploration 在合并会话之前调用，lastTrip 会读旧会话").not.toMatch(
      /if \(simSec >= remainSec\) \{\s*stopExploration\(/,
    );
    expect(src).toMatch(
      /adventure\.setSession\(\{\s*\.\.\.current,[\s\S]*?\}\);\s*if \(simSec >= remainSec\)/,
    );
  });
});

describe("D7 导入不删坏档备份与坏片提示", () => {
  it("clearOwnedSaveKeys 支持 keepCorrupt；导入成功/失败都保留 corrupt.* 与 notice.corrupt", () => {
    const src = readSource("src/utils/storage.ts");
    expect(src).toContain("function clearOwnedSaveKeys(keepCorrupt = false)");
    expect(src).toContain("clearOwnedSaveKeys(true)");
    expect(src).toContain('!key.startsWith("corrupt.")');
    expect(src).toContain("${SAVE_PREFIX}notice.corrupt");
    expect(src).toContain("function hasSaveKeyLeftover(keepCorrupt = false)");
    expect(src).toContain("hasSaveKeyLeftover(keepCorrupt)");
  });
});
