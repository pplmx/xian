import { describe, it, expect, beforeEach } from "vite-plus/test";
import { setActivePinia, createPinia } from "pinia";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { useDongfuStore } from "./dongfu";
import { BUILDINGS } from "@/data/buildings";
import {
  ARRAY_QI_CAP_PER_LEVEL,
  BEAST_MULT_PER_LEVEL,
  FORGE_LEVEL_PER_CAP,
  LIBRARY_WUDAO_MIN_PER_HOUR,
} from "@/data/constants";
import { libraryWudaoPerHour } from "@/core/engineFacilities";
import { STAT_NAMES } from "@/data/statNames";
import type { AnyStatKey, BuildingId } from "@/types";

describe("dongfu store · sanitize", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("损坏的等级收敛回 0", () => {
    const dongfu = useDongfuStore();
    const corrupted = { ...dongfu.levels, mansion: NaN, alchemy: -3 } as Record<BuildingId, number>;
    dongfu.levels = corrupted;
    dongfu.sanitize();
    expect(dongfu.levels.mansion).toBe(0);
    expect(dongfu.levels.alchemy).toBe(0);
    // 修复后离线封顶小时恢复合法值,不再 NaN
    expect(dongfu.offlineCapHours).toBeGreaterThan(0);
    expect(Number.isFinite(dongfu.offlineCapHours)).toBe(true);
  });

  it("炼器台每 FORGE_LEVEL_PER_CAP 级提升强化上限 1(常数真的接线,不是写死的 2)", () => {
    const dongfu = useDongfuStore();
    dongfu.setLevel("forge", FORGE_LEVEL_PER_CAP * 3);
    expect(dongfu.forgeCapBonus).toBe(3);
    dongfu.setLevel("forge", FORGE_LEVEL_PER_CAP * 3 + 1);
    expect(dongfu.forgeCapBonus).toBe(3); // 未满一档
  });

  it("越界的等级钳到建筑上限", () => {
    const dongfu = useDongfuStore();
    const mansion = BUILDINGS.find((b) => b.id === "mansion")!;
    dongfu.levels = { ...dongfu.levels, mansion: mansion.maxLevel + 99 };
    dongfu.sanitize();
    expect(dongfu.levels.mansion).toBe(mansion.maxLevel);
  });

  it("非法产出小数与灵脉点数归零", () => {
    const dongfu = useDongfuStore();
    dongfu.frac = { herb: NaN, ore: Infinity, wudao: 3 };
    dongfu.veinPoints = {
      gather: NaN,
      craft: -2,
      alchemy: 5,
      insight: 0,
      guard: 0,
      xuanhuang: 0,
      yize: 0,
    };
    dongfu.sanitize();
    expect(dongfu.frac.herb).toBe(0);
    expect(dongfu.frac.ore).toBe(0);
    /*
     * `frac` 是**余数**累积器（`accrue` 只把 floor(total) 入账，余数必然落在 [0,1)）：
     * 3 不是合法零头 —— 留着它，下一次产出会白送 3 点。修形取小数部分 → 3 % 1 = 0。
     */
    expect(dongfu.frac.wudao).toBe(0);
    expect(dongfu.veinPoints.gather).toBe(0);
    expect(dongfu.veinPoints.craft).toBe(0);
    expect(dongfu.veinPoints.alchemy).toBe(5);
  });
});

describe("dongfu store · buildingCap", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("洞府低级时是全局闸门在管:灵兽园品类 8 也被压在 5", () => {
    const dongfu = useDongfuStore(); // mansion 0 -> buildingLevelCap 5
    const beast = BUILDINGS.find((b) => b.id === "beast")!;
    expect(dongfu.buildingCap("beast")).toBe(Math.min(beast.maxLevel, 5));
  });

  it("洞府提级后上限上浮,直到自身品类上限接管", () => {
    const dongfu = useDongfuStore();
    dongfu.levels = { ...dongfu.levels, mansion: 1 }; // cap 10
    // 灵兽园品类 8 < 10,仍是品类在管
    expect(dongfu.buildingCap("beast")).toBe(8);
    // 藏经阁品类 12 > 10,此时洞府闸门在管
    const library = BUILDINGS.find((b) => b.id === "library")!;
    expect(dongfu.buildingCap("library")).toBe(Math.min(library.maxLevel, 10));
  });

  it("洞府满级 25 永不成为其余建筑的瓶颈:各建筑品类上限更低", () => {
    const dongfu = useDongfuStore();
    dongfu.levels = { ...dongfu.levels, mansion: 4 }; // cap 25
    for (const def of BUILDINGS) {
      if (def.id === "mansion") continue;
      expect(dongfu.buildingCap(def.id)).toBe(def.maxLevel);
      expect(def.maxLevel).toBeLessThan(25); // 品类上限都在 25 之下
    }
  });

  it("洞府自身只受品类上限约束,不被自己闸门卡住", () => {
    const dongfu = useDongfuStore();
    const mansion = BUILDINGS.find((b) => b.id === "mansion")!;
    expect(dongfu.buildingCap("mansion")).toBe(mansion.maxLevel);
  });
});

/**
 * 比率体检:洞府产出对**等级**必须是线性的(与镇压对时长的线性同一条尺子)。
 * 只看"有没有产出"看不出某处被 clamp 或按整点取整 —— 三级灵田的余数
 * 应当恰是一级的三倍。
 */
describe("洞府产出 · 等级线性", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  const fracAfter = (
    level: number,
    seconds: number,
  ): { herb: number; ore: number; wudao: number } => {
    setActivePinia(createPinia());
    const dongfu = useDongfuStore();
    dongfu.levels.field = level;
    dongfu.levels.library = level;
    dongfu.produce(seconds);
    return { herb: dongfu.frac.herb, ore: dongfu.frac.ore, wudao: dongfu.frac.wudao };
  };

  /** 只升藏经阁 —— 快赢3 的保底带(≤3 级)在灵田的低费率下测不出来,藏经阁单独看 */
  const libFracAfter = (level: number, seconds: number): number => {
    setActivePinia(createPinia());
    const dongfu = useDongfuStore();
    dongfu.levels.library = level;
    dongfu.produce(seconds);
    return dongfu.frac.wudao;
  };

  it("三级灵田/玄铁的产出恰是一级的三倍(取整前看余数,避免被 floor 掩盖)", () => {
    /**
     * 时长要短到"一份整产出都不满":produce 每次调用都会把整数量 floor 进资源,
     * 一旦某条产线凑够 1,余数就不再与总量成比例(实测 1332 秒时铁矿余数比只剩 0.75)。
     * 120 秒下 field/ore 都不到 1,frac 就是总量本身,比值才干净。
     * (藏经阁单独测 —— 低级的悟道点有保底带,1 级与 3 级在带内,见下一条)
     */
    const seconds = 120;
    const one = fracAfter(1, seconds);
    const three = fracAfter(3, seconds);
    expect(one.herb).toBeGreaterThan(0);
    expect(three.herb / one.herb).toBeCloseTo(3, 6);
    expect(three.ore / one.ore).toBeCloseTo(3, 6);
  });

  it("快赢3:藏经阁保底带(≤3 级)外产出按级线性,带内低级给起步保底", () => {
    // 带外(4 级 vs 12 级,120 秒下都 <1):仍是"一级到三级"的线性 3 倍
    expect(libFracAfter(12, 120) / libFracAfter(4, 120)).toBeCloseTo(3, 6);
    // 带内(1 级):被保底抬到 LIBRARY_WUDAO_MIN_PER_HOUR,而不是自然速率 1.5/h。
    // 600 秒产量 = MIN×1/6h,<1 不落整,frac 即产量本身
    expect(libFracAfter(1, 600)).toBeCloseTo(LIBRARY_WUDAO_MIN_PER_HOUR * (600 / 3600), 6);
    expect(libraryWudaoPerHour(1)).toBe(LIBRARY_WUDAO_MIN_PER_HOUR);
    // 带内最高一级恰好到自然速率,再往上是纯线性
    expect(libraryWudaoPerHour(4)).toBe(4 * 1.5);
  });

  it("零级不产出(升级是唯一来源,没有兜底白送)", () => {
    const zero = fracAfter(0, 3600);
    expect(zero.herb).toBe(0);
    expect(zero.ore).toBe(0);
    expect(zero.wudao).toBe(0);
  });
});

describe("洞府建筑 · 卡面自陈(不许有隐词条)", () => {
  it("每座带词条的建筑,effectText 都要点到自己 mods 的每一项", () => {
    // 审计(洞府轮)抓到:洞府/藏经阁的 mods 里有 修炼速度/战斗修为,卡面文案却没写,
    // 玩家决定升不升的依据缺一半。此后凡 mods 里有、effectText 不点的,一律红。
    for (const b of BUILDINGS) {
      const text = b.effectText(1).join("\n");
      for (const [key, value] of Object.entries(b.mods?.(1) ?? {})) {
        if (!value) continue;
        const label = STAT_NAMES[key as AnyStatKey];
        expect(label, `${b.name}:词条 ${key} 未在 statNames 挂名`).toBeTruthy();
        expect(text, `${b.name}:mods 有 ${key}(${label}),卡面文案却没自陈`).toContain(label!);
      }
    }
  });
});

describe("洞府建筑 · 专用通道与卡面同源(不许跨文件双写)", () => {
  /* 这个 describe 会建 store —— 别沿用文件里前一个 describe 留下的实例 */
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("聚灵阵:灵气上限是专用通道,qiCapMult 与卡面都读 ARRAY_QI_CAP_PER_LEVEL", () => {
    const dongfu = useDongfuStore();
    dongfu.levels = { ...dongfu.levels, array: 5 };
    expect(dongfu.qiCapMult).toBeCloseTo(1 + 5 * ARRAY_QI_CAP_PER_LEVEL, 10);
    const text = BUILDINGS.find((b) => b.id === "array")!
      .effectText(5)
      .join("\n");
    expect(text).toContain(`灵气上限 +${Math.round(5 * ARRAY_QI_CAP_PER_LEVEL * 100)}%`);
  });

  it("灵兽园:beastMult 与卡面都读 BEAST_MULT_PER_LEVEL", () => {
    const dongfu = useDongfuStore();
    dongfu.levels = { ...dongfu.levels, beast: 4 };
    expect(dongfu.beastMult).toBeCloseTo(1 + 4 * BEAST_MULT_PER_LEVEL, 10);
    const text = BUILDINGS.find((b) => b.id === "beast")!
      .effectText(4)
      .join("\n");
    expect(text).toContain(`灵兽属性效果 +${Math.round(4 * BEAST_MULT_PER_LEVEL * 100)}%`);
  });

  it("炼器台:强化上限的档距是 FORGE_LEVEL_PER_CAP,卡面不许手写 /2", () => {
    const text = BUILDINGS.find((b) => b.id === "forge")!
      .effectText(FORGE_LEVEL_PER_CAP * 4)
      .join("\n");
    expect(text).toContain(`强化上限 +4`);
  });

  it("硬编码回归:store 与数据表都不许再各写一份通道数字", () => {
    const dongfuSrc = readFileSync(resolve(__dirname, "./dongfu.ts"), "utf8");
    const buildingsSrc = readFileSync(resolve(__dirname, "../data/buildings.ts"), "utf8");
    expect(dongfuSrc, "聚灵阵的 0.08 已抽成常量,store 里再出现 `array * 0.x` 即回归").not.toMatch(
      /array \* 0\.\d+/,
    );
    expect(dongfuSrc, "灵兽园同理,不许回写 `beast * 0.1`").not.toMatch(/beast \* 0\.\d+/);
    expect(buildingsSrc, "卡面的灵气上限该读常量").toContain("ARRAY_QI_CAP_PER_LEVEL");
    expect(buildingsSrc, "卡面的灵兽效果该读常量").toContain("BEAST_MULT_PER_LEVEL");
    expect(buildingsSrc, "卡面的强化上限该读 FORGE_LEVEL_PER_CAP,不许手写 /2").toContain(
      "FORGE_LEVEL_PER_CAP",
    );
  });
});
