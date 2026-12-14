import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect, beforeEach } from "vite-plus/test";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useInventoryStore } from "@/stores/inventory";
import { DECOMPOSE_DUST } from "@/data/constants";
import { qualityDef } from "@/data/qualities";
import { sub, toNum, mulN } from "@/utils/gnum";
import { formatGN } from "@/utils/format";
import { RandomService } from "@/utils/random";
import {
  checkSuppression,
  settleSuppressedRegions,
  suppressRateFor,
  suppressRateLine,
  suppressionExpRate,
  suppressionEquipmentLuck,
  suppressionTenureSpans,
  suppressionProgress,
  suppressYield,
  type RegionStats,
} from "./suppress";
import { prosperityYieldMult, regionRecallFor } from "./worldMemory";
import { resetPinia } from "@/test/specKit";
/** 每个用例前由 beforeEach 重新取一次 —— 与本文件逐条 `useXStore()` 是同一句 */
let player: ReturnType<typeof usePlayerStore>;
let resources: ReturnType<typeof useResourcesStore>;

/** 每个 describe 起一份干净的 pinia,并把两个常用句柄重新取一次 */
function resetStores(): void {
  resetPinia();
  player = usePlayerStore();
  resources = useResourcesStore();
}

/** 战斗统计模具:三判据各自越线时只改一项 */
function regionStatsOf(over: Partial<RegionStats> = {}): RegionStats {
  return {
    totalFights: 0,
    avgRounds: 0,
    avgDamageTakenPct: 0,
    consecutiveWins: 0,
    lastUpdateAt: Date.now(),
    ...over,
  };
}

describe("区域镇压系统", () => {
  beforeEach(resetStores);
  /**
   * 镇压产出行文案(灵石/时 × 物产,乘兴衰):界面与「镇压达成」回执共用 suppressRateLine ——
   * 无手抄的证据:开头那段灵石用的就是速率表同源数字(同一组原语算出来的)。
   */
  it("suppressRateLine:产出行带数,且与速率表同源", () => {
    const id = "wanyao"; // 万妖林:forest → 灵草 6/h
    const mult = prosperityYieldMult("flourish");
    const line = suppressRateLine(id, "flourish");
    expect(line).toContain(`${formatGN(mulN(suppressRateFor(id)!.stonePerHour, mult))}灵石/时`);
    expect(line).toMatch(/ · 灵草\d+\/时$/);
  });

  /**
   * 地界物产:镇压收益不再只有灵石 —— 火域出矿、林区出草、天界以上出尘。
   * 这样「镇守哪几片」才是一道取舍,而不是"挑层级最高的那几处"。
   */
  describe("地界物产(灵石之外的次级产出)", () => {
    it("按地界气质给物产:林区出草、山地出矿、混沌之滨出尘", () => {
      expect(suppressYield("wanyao")?.id).toBe("herb"); // 万妖林:forest
      expect(suppressYield("qingyun")?.id).toBe("ore"); // 青云山麓:mountain
      expect(suppressYield("hongmengbenyuan")?.id).toBe("dust"); // 鸿蒙本源:sky
      expect(suppressYield("guzhanchang")?.id).toBe("page"); // 古战场遗迹:ruin
    });

    it("层级越高,同一物产产出越丰(线性,不随灵石做指数)", () => {
      // 同为林区(灵草):黑风林 tier 3 vs 迷雾沼泽 tier 9
      const low = suppressYield("heifeng")!;
      const high = suppressYield("miwu")!;
      expect(low.id).toBe("herb");
      expect(high.id).toBe("herb");
      expect(high.perHour).toBeGreaterThan(low.perHour);
      // 线性口径:层级差 6,约多 6×15%
      expect(high.perHour / low.perHour).toBeLessThan(1 + 0.15 * 8);
    });

    it("结算时物产真的进了库存,并记进产出清单", () => {
      player.suppressedRegions = ["wanyao"];
      player.suppressedSince = { wanyao: Date.now() };
      const before = resources.herb;

      const total = settleSuppressedRegions(3600); // 一小时
      expect(total).not.toBeNull();
      expect(resources.herb, "林区镇压应产出灵草").toBeGreaterThan(before);
      const row = total!.resources.find((r) => r.id === "herb");
      expect(row, "产出清单应记下灵草").toBeDefined();
      expect(row!.name).toBe("灵草");
      expect(row!.amount).toBeGreaterThan(0);
    });

    /**
     * 比率体检:镇压产出对**时长**必须是线性的(层级线性上面已有用例)。
     * 只看"有没有产出"看不出某处被 clamp 或按整点数取整 —— 六小时的产出
     * 应当恰是两小时的三倍。
     */
    it("时长线性:六小时产出恰是两小时的三倍(同一片地,不因取整走样)", () => {
      player.suppressedRegions = ["wanyao"];
      player.suppressedSince = { wanyao: Date.now() };
      const two = settleSuppressedRegions(2 * 3600)!;
      const six = settleSuppressedRegions(6 * 3600)!;
      const twoStone = toNum(two.stone);
      const sixStone = toNum(six.stone);
      expect(twoStone).toBeGreaterThan(0);
      expect(sixStone / twoStone, `六小时 ${sixStone} vs 两小时 ${twoStone}`).toBeCloseTo(3, 6);
      // 材料是整数取整,允许 ±1 的取整误差,但比值仍应在 3 附近
      const twoHerb = two.resources.find((r) => r.id === "herb")?.amount ?? 0;
      const sixHerb = six.resources.find((r) => r.id === "herb")?.amount ?? 0;
      expect(twoHerb).toBeGreaterThan(0);
      expect(sixHerb / twoHerb).toBeGreaterThan(2.5);
      expect(sixHerb / twoHerb).toBeLessThan(3.5);
    });
  });

  /**
   * 「镇压过就镇压过」(DEC-018):
   * 取得资格是**一次性**的,此后收取收益只是一个开关 —— 停取不影响资格,
   * 想切回来一键即可,不必重新打满二十场。收益可多处并存,历练一次只一处。
   */
  describe("镇压资格 · 收益自由开关", () => {
    it("停取收益不丢资格,可一键切回", () => {
      player.markSuppressQualified("qingyun");
      player.suppressRegion("qingyun");
      expect(player.suppressedRegions).toContain("qingyun");

      player.unsuppressRegion("qingyun");
      expect(player.suppressedRegions).not.toContain("qingyun");
      expect(player.suppressQualified, "资格不该随停取而失去").toContain("qingyun");

      player.suppressRegion("qingyun"); // 一键切回,无需再战
      expect(player.suppressedRegions).toContain("qingyun");
    });

    it("收益可多处同时收取,资格各自独立", () => {
      for (const id of ["qingyun", "luoxia", "heifeng"]) {
        player.markSuppressQualified(id);
        player.suppressRegion(id);
      }
      expect([...player.suppressedRegions].sort()).toEqual(["heifeng", "luoxia", "qingyun"]);
      player.unsuppressRegion("luoxia");
      expect([...player.suppressedRegions].sort()).toEqual(["heifeng", "qingyun"]);
      expect(player.suppressQualified).toContain("luoxia");
    });

    /**
     * 镇守道韵:镇压不再只回灵石/物产/装备 —— 每镇压一区,一小时按挂机修速 +8%
     * 折算修为(封顶 +40%,5 区满)。同源挂机曲线,所以红利在任何境界都是挂机的固定加成。
     */
    describe("镇守道韵(修为红利)与老区装备成长", () => {
      it("红利速率:每镇压一区 +8%,封顶 +40%", () => {
        expect(suppressionExpRate(0)).toBe(0);
        expect(suppressionExpRate(1)).toBeCloseTo(0.08, 9);
        expect(suppressionExpRate(3)).toBeCloseTo(0.24, 9);
        expect(suppressionExpRate(7)).toBeCloseTo(0.4, 9);
      });

      it("老区装备运气:镇满一天 +0.1,封顶 +0.8", () => {
        const now = Date.now();
        expect(suppressionEquipmentLuck(now, now)).toBe(0);
        expect(suppressionEquipmentLuck(now - 86_400_000 * 2, now)).toBeCloseTo(0.2, 9);
        expect(suppressionEquipmentLuck(now - 86_400_000 * 12, now)).toBeCloseTo(0.8, 9);
      });

      it("结算:镇压两区一小时,修为红利 = 修速 × 16%", () => {
        player.suppressedRegions = ["qingyun", "wanyao"];
        player.suppressedSince = { qingyun: Date.now(), wanyao: Date.now() };
        const cult = player.cultPerSec;
        const before = toNum(player.exp);
        const total = settleSuppressedRegions(3600);
        expect(total).not.toBeNull();
        const gained = toNum(player.exp) - before;
        expect(gained).toBeCloseTo(cult * 0.16, 6);
        expect(toNum(total!.expGain)).toBeCloseTo(cult * 0.16, 6);
      });
    });

    it("资格幂等:重复取得不会写重", () => {
      player.markSuppressQualified("qingyun");
      player.markSuppressQualified("qingyun");
      expect(player.suppressQualified.filter((id) => id === "qingyun")).toHaveLength(1);
    });

    it("旧存档修复:已有镇压区域自动视为已取得资格", () => {
      player.suppressedRegions = ["qingyun"];
      player.suppressQualified = [];
      player.sanitize();
      expect(player.suppressQualified, "老存档不该丢失镇压资格").toContain("qingyun");
    });
  });

  describe("checkSuppression", () => {
    /**
     * 三判据:20 战 / 均 ≤3 回合 / 均受伤 ≤10%。
     * 每行只让一项越线;末两行同数据,一行加了「已镇压」这个前置条件。
     */
    const CASES: ReadonlyArray<[string, Partial<RegionStats>, boolean, boolean?]> = [
      ["战斗次数不足时不触发镇压", { totalFights: 10, consecutiveWins: 10 }, false],
      ["平均回合数过高时不触发镇压", { totalFights: 20, avgRounds: 5, consecutiveWins: 20 }, false],
      [
        "平均受伤过高时不触发镇压",
        { totalFights: 20, avgDamageTakenPct: 0.15, consecutiveWins: 20 },
        false,
      ],
      [
        "满足所有条件时触发镇压",
        { totalFights: 20, avgRounds: 2, avgDamageTakenPct: 0.05, consecutiveWins: 20 },
        true,
      ],
      [
        "已镇压的区域不重复触发",
        { totalFights: 20, avgRounds: 2, avgDamageTakenPct: 0.05, consecutiveWins: 20 },
        false,
        true,
      ],
    ];
    for (const [label, over, expected, suppressed] of CASES) {
      it(label, () => {
        player.suppressedRegions = suppressed ? ["qingyun"] : [];
        player.regionStats.qingyun = regionStatsOf(over);
        expect(checkSuppression(player, "qingyun")).toBe(expected);
      });
    }
  });

  describe("settleSuppressedRegions", () => {
    it("无镇压区域时不产出", () => {
      const initialStone = { ...resources.spiritStone };

      settleSuppressedRegions(60); // 1 分钟

      expect(resources.spiritStone).toEqual(initialStone);
    });

    it("镇压区域每小时产出灵石", () => {
      player.major = 3; // 筑基境
      player.suppressedRegions = ["qingyun"];
      const initialStone = { ...resources.spiritStone };

      // 模拟 1 小时
      settleSuppressedRegions(3600);

      // 应该有灵石增长
      expect(resources.spiritStone.m).toBeGreaterThan(initialStone.m);
    });

    it("镇压区域产出装备并按回收规则处置(入包或化尘)", () => {
      player.major = 3;
      player.suppressedRegions = ["qingyun"];
      const inventory = useInventoryStore();

      const itemsBefore = inventory.items.length;
      const dustBefore = resources.dust;
      // 注入固定随机源确保掉落(equipChance 0.4 × 1h > 0.1)——
      // 从前是 mock 全局 Math.random,而 rng 在构造时已抓走原函数,mock 根本管不到
      const total = settleSuppressedRegions(3600, new RandomService(() => 0.1)); // 1 小时

      // 必掉 1 件;处置记账必须自洽:入包则件数+1且不化尘,回收则器灵尘按档位到账且不入包
      expect(total).not.toBeNull();
      expect(total!.equipment).toHaveLength(1);
      const eq = total!.equipment[0]!;
      const dustGain = resources.dust - dustBefore;
      if (eq.recycled) {
        expect(inventory.items.length).toBe(itemsBefore);
        expect(dustGain).toBe(DECOMPOSE_DUST[qualityDef(eq.quality).rank] ?? 1);
        expect(total!.recycledDust).toBe(dustGain);
        expect(total!.recycledEquipment).toBe(1);
      } else {
        expect(inventory.items.length).toBe(itemsBefore + 1);
        expect(dustGain).toBe(0);
        expect(total!.recycledDust).toBe(0);
        expect(total!.recycledEquipment).toBe(0);
      }
    });

    it("长时离线装备按次数期望产出,不再被压成每区仅 1 件", () => {
      player.major = 5;
      player.suppressedRegions = ["qingyun"];

      // 24h → equipChance = 0.4×24 = 9.6。旧实现 `random < 9.6` 恒真但只掉 1 件;
      // 修复后 floor(9.6)=9 + 零头 60% 概率第 10 件。注入 0 → 零头必中,共 10 件
      const total = settleSuppressedRegions(24 * 3600, new RandomService(() => 0));

      expect(total).not.toBeNull();
      expect(total!.equipment.length).toBeGreaterThan(1);
      expect(total!.equipment).toHaveLength(10);
    });

    it("多个镇压区域同时产出", () => {
      player.major = 5;
      player.suppressedRegions = ["qingyun", "cangwu"];
      const initialStone = { ...resources.spiritStone };

      settleSuppressedRegions(3600);

      // 灵石增长应该是两个区域的总和
      const gain = resources.spiritStone.m - initialStone.m;
      expect(gain).toBeGreaterThan(0);
    });
  });
});

/**
 * 镇压资格进度 —— 界面与判定共用一份阈值。
 *
 * 三判据(20 战 / 均≤3 回合 / 均受伤≤10%)从前只活在 checkSuppression 内部:
 * 玩家打够了场数却压不住时,界面给不出「你到底差在哪一项」。
 */
describe("镇压资格进度", () => {
  // 本文件顶层的 beforeEach 只覆盖上面那个 describe;新块必须自己起一份干净的 pinia,
  // 否则会接着上一个用例的 store 跑(镇压表/战绩都还留着),断言能过也能假过
  beforeEach(resetStores);
  it("毫无战绩:三判据全不达标,且不显示假的平均值", () => {
    const p = suppressionProgress(undefined);
    expect(p.wins).toBe(0);
    expect(p.hasStats).toBe(false);
    expect([p.winsOk, p.roundsOk, p.damageOk]).toEqual([false, false, false]);
    expect(p.qualified).toBe(false);
  });

  it("场数够但打得久:只有回合项不合格,玩家能看出卡在哪", () => {
    const p = suppressionProgress(
      regionStatsOf({ totalFights: 25, avgRounds: 4, avgDamageTakenPct: 0.05 }),
    );
    expect(p.winsOk).toBe(true);
    expect(p.roundsOk).toBe(false);
    expect(p.damageOk).toBe(true);
    expect(p.qualified).toBe(false);
    expect(p.maxAvgRounds).toBe(3);
    expect(p.maxAvgDamagePct).toBe(0.1);
  });

  it("场数够但挨打多:只有受伤项不合格", () => {
    const p = suppressionProgress(
      regionStatsOf({ totalFights: 40, avgRounds: 2, avgDamageTakenPct: 0.3 }),
    );
    expect(p.winsOk).toBe(true);
    expect(p.roundsOk).toBe(true);
    expect(p.damageOk).toBe(false);
    expect(p.qualified).toBe(false);
  });

  it("三判据全达标(阈值取闭区间):qualified 与 checkSuppression 同判", () => {
    const boundary = regionStatsOf({ totalFights: 20, avgRounds: 3, avgDamageTakenPct: 0.1 });
    expect(suppressionProgress(boundary).qualified).toBe(true);

    player.regionStats.qingyun = { ...boundary };
    expect(checkSuppression(player, "qingyun")).toBe(true);
  });
});

/**
 * 镇压速率单一真相源 —— 界面显示的数就是真正入账的数。
 *
 * 历练页从前自己写死 stoneByTier(tier, 150) 并注释「= SUPPRESS_YIELD_PER_HOUR.stoneMultiplier」:
 * 只改 suppress.ts 的倍率时界面照旧显示旧值。此处锁死「界面速率 × 兴衰系数 = 一小时真实入账」。
 */
describe("镇压速率:显示与结算同源", () => {
  beforeEach(resetStores);
  /** 照 AdventureView.rateText 的算法算出界面上的每小时灵石 */
  function uiStonePerHour(regionId: string): number {
    const rate = suppressRateFor(regionId)!;
    const player = usePlayerStore();
    return (
      toNum(rate.stonePerHour) * prosperityYieldMult(regionRecallFor(regionId, player).prosperity)
    );
  }

  it("刚镇压(混乱 ×1.0):界面速率 = 一小时入账", () => {
    player.suppressedRegions = ["qingyun"];
    player.suppressedSince = { qingyun: Date.now() };

    const before = { ...resources.spiritStone };
    settleSuppressedRegions(3600, new RandomService(() => 0.99)); // 固定随机源:这一小时不掉装,只比灵石
    const gained = toNum(sub(resources.spiritStone, before));

    expect(gained).toBeGreaterThan(0);
    expect(gained).toBeCloseTo(uiStonePerHour("qingyun"), 6);
  });

  it("守满 6 小时(稳定 ×1.05):界面速率随兴衰上浮,与实际入账一致", () => {
    const now = Date.now();
    player.suppressedRegions = ["qingyun"];
    player.suppressedSince = { qingyun: now - 7 * 3600_000 }; // 已守 7 小时 → 稳定

    expect(regionRecallFor("qingyun", player).prosperity).toBe("stable");
    const before = { ...resources.spiritStone };
    settleSuppressedRegions(3600, new RandomService(() => 0.99));
    const gained = toNum(sub(resources.spiritStone, before));

    expect(gained).toBeCloseTo(uiStonePerHour("qingyun"), 6);
    expect(uiStonePerHour("qingyun")).toBeGreaterThan(
      toNum(suppressRateFor("qingyun")!.stonePerHour),
    );
  });
});

describe("区域统计 · 离线整段胜场与单场同式", () => {
  beforeEach(resetStores);
  it("applyRegionWinBatch(n) 的 EMA / 场数 / 兴衰与连调 n 次 updateRegionStats 一致", () => {
    for (let i = 0; i < 5; i += 1) player.updateRegionStats("loop", true, 3, 0.08);
    player.applyRegionWinBatch("batch", 5, 3, 0.08);
    const looped = player.regionStats.loop!;
    const batched = player.regionStats.batch!;
    expect(batched.totalFights).toBe(looped.totalFights);
    expect(batched.consecutiveWins).toBe(looped.consecutiveWins);
    expect(batched.avgRounds).toBeCloseTo(looped.avgRounds, 10);
    expect(batched.avgDamageTakenPct).toBeCloseTo(looped.avgDamageTakenPct, 10);
    expect(player.regionWins.batch).toBe(5);
    expect(player.regionWins.loop).toBeUndefined();
  });
});

describe("镇压核心不读玩家境界 · 源码层判据", () => {
  /*
   * 行为判据试过两次都不可靠(顺序污染基准、同 it 内串单例),改用源码层:
   * 「境界」这条输入只要根本没被读,产出就不可能被它影响。
   * 修为红利那一支读的是 cultPerSec(同源挂机曲线),那是**设计**,不在禁止之列。
   */
  const SRC = readFileSync(resolve(__dirname, "suppress.ts"), "utf8");

  it("不读 player.major / player.realm —— 境界不是镇压的输入", () => {
    // 两种写法都要拦:经变量读(player.major)与直接读(usePlayerStore().major)
    expect(SRC).not.toMatch(/\.major\b/);
    expect(SRC).not.toMatch(/\.realm\b/);
    expect(SRC).not.toMatch(/finalStats/);
  });

  it("自证:判据真的在看源码(否则等于空转)", () => {
    expect(SRC, "读到的源码为空,判据会永远通过").toContain("suppressYield");
  });
});

describe("镇守装备运气的任期时间线(段内跨日不再按归来档发整段)", () => {
  const HOUR = 3_600_000;
  const DAY = 86_400_000;
  beforeEach(resetStores);

  it("时间线:窗口不跨日只有一段;跨日按整日边界切开,各取段内档位", () => {
    const now = Date.now();
    // 段首任期 12h、段末 18h → 同一档(第 0 天)
    const single = suppressionTenureSpans(now - 20 * HOUR, now - 8 * HOUR, now - 2 * HOUR);
    expect(single).toHaveLength(1);
    expect(single[0]!.hours).toBeCloseTo(6, 9);
    expect(single[0]!.luck).toBeCloseTo(0, 9);

    // 段首任期 20h、段末 28h → 窗口第 4 小时跨过第 1 个整日
    const crossed = suppressionTenureSpans(now - 28 * HOUR, now - 8 * HOUR, now);
    expect(crossed).toHaveLength(2);
    expect(crossed[0]!.hours).toBeCloseTo(4, 9);
    expect(crossed[1]!.hours).toBeCloseTo(4, 9);
    expect(crossed.map((s) => s.luck)).toEqual([0, 0.1]);

    // 任期 12 天 → 封顶 +0.8;坏 since(NaN)整段运气 0,不造 NaN
    expect(suppressionTenureSpans(now - 12 * DAY, now, now + 8 * HOUR).map((s) => s.luck)).toEqual([
      0.8,
    ]);
    const bad = suppressionTenureSpans(Number.NaN, now, now + HOUR);
    expect(bad).toHaveLength(1);
    expect(bad[0]!.hours).toBeCloseTo(1, 9);
    expect(bad[0]!.luck).toBe(0);
  });

  it("跨日窗口:装备按各段档位分别生成 —— 8h 跨日得 4 件(整段用归来档只得 3)", () => {
    const now = Date.now();
    player.suppressedRegions = ["heifeng"];
    player.suppressedSince = { heifeng: now - 28 * HOUR };
    player.regionStats = { heifeng: regionStatsOf({ lastUpdateAt: now - 28 * HOUR }) };
    // 定值随机源:两段各 0.4×4=1.6 件 → 整数 1 + 零头 0.6(0.5 < 0.6 必过) → 每段 2 件
    const out = settleSuppressedRegions(8 * 3600, new RandomService(() => 0.5));
    expect(out, "前提:这一轮确实结算了镇压收益").not.toBeNull();
    expect(out!.equipment, "跨日窗口没有按两段各自的期望件数生成").toHaveLength(4);
  });

  it("不跨日时仍只有一段:8h 同一天得 3 件(与旧口径逐位相同)", () => {
    const now = Date.now();
    player.suppressedRegions = ["heifeng"];
    player.suppressedSince = { heifeng: now - 12 * HOUR };
    player.regionStats = { heifeng: regionStatsOf({ lastUpdateAt: now - 12 * HOUR }) };
    const out = settleSuppressedRegions(8 * 3600, new RandomService(() => 0.5));
    expect(out!.equipment, "未跨日却被切成多段 —— 正常档读数变了").toHaveLength(3);
  });

  it("源码层:每段用自己的 luck,不再拿归来时刻的一档乘整段", () => {
    const source = readFileSync(resolve(__dirname, "suppress.ts"), "utf8");
    expect(source, "生成装备没有用该段的档位").toMatch(/luck:\s*span\.luck/);
    expect(source, "段末一档的旧变量又回来了").not.toMatch(/luck:\s*tenureLuck/);
  });
});
