/**
 * 第二十轮审计（修行页与内观台）已修项 D20-1~D20-8 的回归。
 */
import { afterEach, describe, expect, it } from "vite-plus/test";
import { readSource } from "@/test/readSource";
import { resetPinia } from "@/test/specKit";
import { cultivationStageOf } from "./cultivationStage";
import { cultSpeedAfterExtra } from "./statsCalc";
import { CULT_SPEED_SOFT_CAP_T } from "@/data/constants";
import { formatRate, formatPercent } from "@/utils/format";
import { hasHeartDemon, heartDemonSpan } from "./faceWall";
import { useCultivationStore } from "@/stores/cultivation";

afterEach(() => {
  resetPinia();
});

describe("D20-1 满级不以「吐纳中」示人", () => {
  it("atMaxRealm 优先于 expFull 分支", () => {
    expect(
      cultivationStageOf({
        expFull: false,
        breakthroughReady: false,
        breakthroughReason: "",
        retreating: false,
        injured: false,
        atMaxRealm: true,
      }),
    ).toMatchObject({ key: "full", label: "大道已尽" });
    const view = readSource("src/views/CultivationView.vue");
    expect(view).toContain("已至大道尽头 · 余修尽数入炉炼作道源");
    expect(view).toContain("player.atMaxRealm");
    expect(view).toContain('"满级修为走大道熔真,不进本境修为条"');
  });
});

describe("D20-2 满级修为走熔真", () => {
  it("丹药/洞府巡游/镇压修为都经 routeCultGain；满级回执不说「修为 +N」", () => {
    for (const f of ["src/core/pillService.ts", "src/core/earlyGameService.ts"]) {
      const src = readSource(f);
      expect(src, `${f} 仍直写 gainExp`).not.toContain("player.gainExp(");
      expect(src).toContain("routeCultGain(");
    }
    // suppress 的镇守道韵仍走 gainExp：离线时间线形式化（OT-7/TL-6a）以末境 exp 增量为量具，
    // 留待连同那些判据一起收口（既有 A15-7 边界登记）。
    expect(readSource("src/core/suppress.ts")).toContain("player.gainExp(expGain);");
    const pill = readSource("src/core/pillService.ts");
    expect(pill).toContain("player.atMaxRealm");
    expect(pill).toContain("余修尽数入炉");
  });
});

describe("D20-3 本境不重复「圆满」", () => {
  it("subName 已是圆满时不拼两遍", () => {
    const view = readSource("src/views/CultivationView.vue");
    expect(view).toContain('player.subName !== "圆满"');
  });
});

describe("D20-4 灵气消耗方不再写炼丹", () => {
  it("文案改「突破、引气静养与面壁」", () => {
    const view = readSource("src/views/CultivationView.vue");
    expect(view).not.toContain("突破、疗伤与炼丹会消耗它");
    expect(view).toContain("突破、引气静养与面壁会消耗它");
  });
});

describe("D20-5 满级仍吃充盈加成", () => {
  it("满级卷首也报充盈，不再把加成藏掉", () => {
    const view = readSource("src/views/CultivationView.vue");
    expect(view).not.toContain("对满级玩家毫无意义");
    expect(view).toContain("充盈 · 修炼加成");
    expect(view).toContain("满溢炼作道源");
  });
});

describe("D20-6 闭关前瞻走软阈值", () => {
  it("cultSpeedAfterExtra 在软阈上按同一折算，不绕过上限", () => {
    expect(cultSpeedAfterExtra(2, 1.5)).toBe(3.5);
    expect(cultSpeedAfterExtra(CULT_SPEED_SOFT_CAP_T, 2)).toBe(CULT_SPEED_SOFT_CAP_T + 2 * 0.5);
    const card = readSource("src/components/cultivation/RetreatCard.vue");
    expect(card).toContain("cultSpeedAfterExtra");
    expect(card, "仍按乘加折算(注释不算)").not.toMatch(/return[^\n]*mult \+ r/);
  });
});

describe("D20-7 过期心魔/伤势不再可面壁/静养", () => {
  it("hasHeartDemon/heartDemonSpan 读 activeBuffs", () => {
    const cult = useCultivationStore();
    cult.buffs = [{ defId: "curse_xinmo", endsAt: Date.now() - 100_000 }];
    expect(hasHeartDemon()).toBe(false);
    expect(heartDemonSpan()).toBeNull();
    const face = readSource("src/core/faceWall.ts");
    expect(face).toContain("activeBuffs");
    expect(face).toContain("gameNow()");
    const repair = readSource("src/core/qiRepair.ts");
    expect(repair).toContain("activeBuffs");
  });
});

describe("D20-8 formatRate 非有限值给占位", () => {
  it("Infinity/NaN 印 --，不静默 0/秒", () => {
    expect(formatRate(Number.POSITIVE_INFINITY)).toBe("--");
    expect(formatRate(Number.NaN)).toBe("--");
    expect(formatRate(Number.POSITIVE_INFINITY)).toBe(formatPercent(Number.POSITIVE_INFINITY));
  });
});
