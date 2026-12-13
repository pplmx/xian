import { describe, expect, it } from "vite-plus/test";
import { cultivationStageOf, type CultivationStageInput } from "./cultivationStage";

/** 修行阶段输入:默认未满、未破、未闭关、未伤,用例只改关心的字段 */
function stageOf(over: Partial<CultivationStageInput> = {}) {
  return cultivationStageOf({
    expFull: false,
    breakthroughReady: false,
    breakthroughReason: "修为未满",
    retreating: false,
    injured: false,
    ...over,
  });
}

describe("修行阶段 · 首页只报此刻最该知道的一件事", () => {
  it("破境条件已齐时，关口压过闭关与伤势状态", () => {
    expect(
      stageOf({
        expFull: true,
        breakthroughReady: true,
        breakthroughReason: "",
        retreating: true,
        injured: true,
      }),
    ).toEqual({
      key: "gate",
      label: "关隘已开",
      hint: "修为圆满，破境条件已齐 —— 下一步就在下方。",
    });
  });

  it("修为圆满但条件未齐时，原样交代拦因", () => {
    expect(stageOf({ expFull: true, breakthroughReason: "灵气不足" })).toEqual({
      key: "full",
      label: "修为已满",
      hint: "修为已到本境尽头；还需过「灵气不足」这一关。",
    });
  });

  it("伤势先于闭关，未闭关时回落为吐纳", () => {
    expect(stageOf({ injured: true })).toMatchObject({ key: "injured", label: "带伤行功" });
    expect(stageOf({ retreating: true })).toMatchObject({ key: "retreat", label: "闭关中" });
    expect(stageOf()).toMatchObject({ key: "flow", label: "吐纳中" });
  });
});

/*
 * 到顶不许把终点当关卡。
 *
 * `breakthroughReason` 在到顶时是「已至大道尽头」——它说的是**为什么不能破**,
 * 不是「还差哪一道门」。原先直接拼进 `还需过「${reason}」这一关`,玩家读到的是
 * 「还需过「已至大道尽头」这一关」:把终局状态写成了一道门。
 */
describe("修行阶段 · 已至大道尽头", () => {
  it("到顶:说「大道已尽」,不说「还需过『已至大道尽头』这一关」", () => {
    const stage = stageOf({
      expFull: true,
      breakthroughReason: "已至大道尽头",
      atMaxRealm: true,
    });
    expect(stage.label, "标签该说尽头").toBe("大道已尽");
    expect(stage.hint, "把终点当关卡了").not.toContain("还需过");
    expect(stage.hint, "把终点当关卡了").not.toContain("已至大道尽头」这一关");
    expect(stage.hint).toContain("尽头");
  });

  it("未到顶 + 修为已满:照旧报「还需过某一关」", () => {
    const stage = stageOf({ expFull: true, breakthroughReason: "灵气不足", atMaxRealm: false });
    expect(stage.label).toBe("修为已满");
    expect(stage.hint, "没到顶就该说清差哪一关").toContain("还需过「灵气不足」这一关");
  });
});
