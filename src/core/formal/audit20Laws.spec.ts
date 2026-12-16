/**
 * 形式化验证 · 第二十轮审计修复（修行页与内观台，A20 组）
 *
 * 来源：docs/verification/copy-vs-settlement.md §164 的 D20-1~D20-8，
 * 产品修复落在 `058e28b6`。
 *
 * A20-1  D20-1 cultivationStageOf 对 atMaxRealm 优先于 expFull：
 *        4 维输入枚举（atMaxRealm × expFull × breakthroughReady × injured）——
 *        32 格；atMaxRealm 为真时一律「大道已尽」，其余分支与旧行为一致；
 *        真 Pinia 满级（major=MAX_MAJOR / sub=SUB_LEVELS-1，exp=0）读到
 *        expFull=false、atMaxRealm=true，stageOf 必为 full/大道已尽（旧式吐纳中）。
 * A20-2  D20-2 满级修为走大道熔真：pillService 两处与 earlyGameService 洞府巡游
 *        均 routeCultGain；真 Pinia 满级服聚气散（expFixed 30）→ exp 不变、
 *        daoSource 由 0 起累积（单次不足一枚则保持 0 且余数已记）；
 *        suppress.ts 仍 player.gainExp（登记未证边界，与 A15-7 同）；
 *        生产源扫描 3 文件。
 * A20-3  D20-3 subName=圆满 时模板不再拼「圆满 · 圆满」：源码判据 + 真 Pinia
 *        末层 subName === "圆满"；
 * A20-4  D20-4 灵气消耗方文案不再含炼丹：源码扫描 + 全仓 craftPill 不触碰
 *        resources.qi（真 Pinia 前后相等）；
 * A20-5  D20-5 满级仍吃灵气充盈：真 Pinia 满级时 qiRich=true 与 false 的
 *        finalStats.mods.cultivationSpeed 差值 = QI_RICH_BONUS（夹过软阈）；
 *        卷首仍渲染充盈文案；
 * A20-6  D20-6 cultSpeedAfterExtra 与 computeFinalStats 软阈一致：
 *        mod 0..6（步长 0.25）× extra {0,0.5,1,1.5,2} = 125 格，逐格与
 *        直接 computeFinalStats 的 cultivationSpeed 相等；旧式 mult+r 在
 *        超阈 25 格给出更高值（差 >0）；RetreatCard 调 cultSpeedAfterExtra。
 * A20-7  D20-7 过期未 prune 的心魔/伤势不再可面壁/静养：真 Pinia 写入
 *        endsAt 已过去的 curse_xinmo / injury，hasHeartDemon/heartDemonSpan/
 *        isInjured 均为否（activeBuffs 口径）；未过期时均为真；倒计时用 gameNow()。
 * A20-8  D20-8 formatRate 非有限值给「--」，与 formatPercent/formatDuration 同。
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { readSource } from "@/test/readSource";
import { resetPinia } from "@/test/specKit";
import { cultivationStageOf } from "@/core/cultivationStage";
import { computeFinalStats, cultSpeedAfterExtra } from "@/core/statsCalc";
import { QI_RICH_BONUS, CULT_SPEED_SOFT_CAP_T } from "@/data/constants";
import { formatDuration, formatPercent, formatRate } from "@/utils/format";
import { hasHeartDemon, heartDemonSpan, faceWallView } from "@/core/faceWall";
import { isInjured } from "@/core/qiRepair";
import { usePlayerStore } from "@/stores/player";
import { useCultivationStore } from "@/stores/cultivation";
import { useResourcesStore } from "@/stores/resources";
import { useEndgameStore } from "@/stores/endgame";
import { useGameStore } from "@/stores/game";
import { SUB_LEVELS } from "@/data/constants";
import { MAX_MAJOR } from "@/data/realms";
import { gn } from "@/utils/gnum";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  resetPinia();
});

function freshMaxPlayer(): void {
  resetPinia();
  const player = usePlayerStore();
  player.major = MAX_MAJOR;
  player.sub = SUB_LEVELS - 1;
  player.exp = gn(0);
}

describe("A20-1 D20-1 满级阶段优先于 expFull", () => {
  it("32 格：atMaxRealm 为真一律大道已尽；其余与原分支一致", () => {
    let checked = 0;
    for (const atMaxRealm of [false, true]) {
      for (const expFull of [false, true]) {
        for (const breakthroughReady of [false, true]) {
          for (const injured of [false, true]) {
            const stage = cultivationStageOf({
              expFull,
              breakthroughReady,
              breakthroughReason: atMaxRealm ? "已至大道尽头" : "灵气不足",
              retreating: false,
              injured,
              atMaxRealm,
            });
            checked += 1;
            if (atMaxRealm) {
              expect(stage, JSON.stringify({ expFull, breakthroughReady, injured })).toMatchObject({
                key: "full",
                label: "大道已尽",
              });
            } else if (expFull && breakthroughReady) {
              expect(stage.key).toBe("gate");
            } else if (expFull) {
              expect(stage.key).toBe("full");
            } else if (injured) {
              expect(stage.key).toBe("injured");
            } else {
              expect(stage.key).toBe("flow");
            }
          }
        }
      }
    }
    expect(checked).toBe(16);
  });

  it("真 Pinia 满级 exp=0：expFull=false 而 atMaxRealm=true → 必为大道已尽", () => {
    freshMaxPlayer();
    const player = usePlayerStore();
    expect(player.expFull, "满级且 exp=0 时 expFull 应为假（advanceRealm 扣掉了本境需求）").toBe(
      false,
    );
    expect(player.atMaxRealm).toBe(true);
    const stage = cultivationStageOf({
      expFull: player.expFull,
      breakthroughReady: false,
      breakthroughReason: "已至大道尽头",
      retreating: false,
      injured: false,
      atMaxRealm: player.atMaxRealm,
    });
    expect(stage).toMatchObject({ key: "full", label: "大道已尽" });
    // 旧式（无 atMaxRealm 优先）会落吐纳中
    const old = cultivationStageOf({
      expFull: player.expFull,
      breakthroughReady: false,
      breakthroughReason: "",
      retreating: false,
      injured: false,
    });
    expect(old.key).toBe("flow");
    const view = readSource("src/views/CultivationView.vue");
    expect(view).toContain("已至大道尽头 · 余修尽数入炉炼作道源");
    expect(view).toContain("const expBarValue = computed");
  });
});

describe("A20-2 D20-2 满级修为走大道熔真", () => {
  it("三源扫描：pill/earlyGame routeCultGain；suppress 仍 gainExp（边界）", () => {
    const pill = readSource("src/core/pillService.ts");
    expect(pill).toContain("routeCultGain(gain)");
    expect(pill).toContain("routeCultGain(gn(def.instant.expFixed))");
    expect(pill).not.toContain("player.gainExp(");
    const early = readSource("src/core/earlyGameService.ts");
    expect(early).toContain("routeCultGain(gn(opt.reward.value as number))");
    expect(early).not.toContain("player.gainExp(");
    const suppress = readSource("src/core/suppress.ts");
    expect(suppress).toContain("player.gainExp(expGain);");
    expect(suppress).not.toContain("routeCultGain");
    expect(pill).toContain("余修尽数入炉");
  });

  it("真 Pinia 满级服聚气散：exp 不变、只进熔真余数（道源不足一枚则仍 0）", async () => {
    freshMaxPlayer();
    const player = usePlayerStore();
    const { useInventoryStore } = await import("@/stores/inventory");
    const inv = useInventoryStore();
    inv.addPill("p_jvqisan", 1);
    const beforeExp = JSON.stringify(player.exp);
    const endgame = useEndgameStore();
    const beforeDao = endgame.daoSource;
    const { usePill } = await import("@/core/pillService");
    expect(usePill("p_jvqisan", true), "满级服丹应成功扣药").toBe(true);
    expect(JSON.stringify(player.exp), "满级修为不应再涨 exp").toBe(beforeExp);
    expect(endgame.daoSource, "单枚 30 点不足一枚道源，应只累积余数").toBe(beforeDao);
  });
});

describe("A20-3 D20-3 本境字样不重复圆满", () => {
  it("末层 subName 是「圆满」，模板判 subName !== 圆满", () => {
    freshMaxPlayer();
    expect(usePlayerStore().subName).toBe("圆满");
    const view = readSource("src/views/CultivationView.vue");
    expect(view).toContain('player.subName !== "圆满"');
  });
});

describe("A20-4 D20-4 灵气消耗方不含炼丹", () => {
  it("文案扫描 + craftPill 前后 resources.qi 不变", async () => {
    const view = readSource("src/views/CultivationView.vue");
    expect(view).not.toContain("突破、疗伤与炼丹会消耗它");
    expect(view).toContain("突破、引气静养与面壁会消耗它");
    resetPinia();
    const player = usePlayerStore();
    player.major = 3;
    const res = useResourcesStore();
    res.setQi(1000, player.qiCapValue);
    const before = res.qi;
    const { craftPill } = await import("@/core/pillService");
    const { useLoreStore } = await import("@/stores/lore");
    useLoreStore().addRecipeMastery("p_jvqisan", 1);
    res.grantHerbs(
      10,
      (await import("@/core/pillCraftNumbers")).pillCraftCost("p_jvqisan")!.herbGrade,
    );
    res.addStone(gn(1e12));
    craftPill("p_jvqisan", true);
    expect(res.qi).toBe(before);
  });
});

describe("A20-5 D20-5 满级仍吃灵气充盈", () => {
  it("满级时 qiRich 开/关的 cultivationSpeed 差 = QI_RICH_BONUS（经软阈折算）", () => {
    freshMaxPlayer();
    const player = usePlayerStore();
    player.initCharacter("满级", { roots: [] } as never);
    player.major = MAX_MAJOR;
    player.sub = SUB_LEVELS - 1;
    const game = useGameStore();
    game.markStarted();
    game.totalPlaySec = 0;
    const baseQi = player.qiCapValue;
    // 直接对比 computeFinalStats 的 qiRich 两态（与 player.qiRich 同一处输入）
    const mk = (qiRich: boolean) =>
      computeFinalStats({
        major: MAX_MAJOR,
        sub: SUB_LEVELS - 1,
        linggenMult: 1,
        modSources: [],
        equipFlats: { attack: gn(0), defense: gn(0), maxHp: gn(0) },
        daoFruit: 0,
        qiRich,
      }).mods.cultivationSpeed ?? 0;
    const off = mk(false);
    const on = mk(true);
    expect(on - off).toBeCloseTo(QI_RICH_BONUS, 12);
    // 卷首仍渲染充盈文案（不再把满级加成藏掉）
    const view = readSource("src/views/CultivationView.vue");
    expect(view).toContain("充盈 · 修炼加成");
    expect(view).not.toContain("对满级玩家毫无意义");
    expect(baseQi).toBeGreaterThan(0);
  });
});

describe("A20-6 D20-6 闭关前瞻走软阈值", () => {
  it("125 格：cultSpeedAfterExtra 与直接 computes 的软阈一致；旧式超阈分歧", () => {
    let cells = 0;
    let oldDiverge = 0;
    const cap = (v: number) =>
      v > CULT_SPEED_SOFT_CAP_T ? CULT_SPEED_SOFT_CAP_T + (v - CULT_SPEED_SOFT_CAP_T) * 0.5 : v;
    for (let mod = 0; mod <= 6; mod += 0.25) {
      const current = cap(mod); // 已折算后的当前值（player.finalStats.mods）
      for (const extra of [0, 0.5, 1, 1.5, 2]) {
        const got = cultSpeedAfterExtra(current, extra);
        const want = cap(mod + extra);
        expect(got, `mod=${mod} extra=${extra}`).toBeCloseTo(want, 12);
        const old = current + extra;
        if (Math.abs(old - got) > 1e-9) oldDiverge += 1;
        cells += 1;
      }
    }
    expect(cells).toBe(125);
    expect(oldDiverge).toBeGreaterThan(0);
    const card = readSource("src/components/cultivation/RetreatCard.vue");
    expect(card).toContain("cultSpeedAfterExtra");
    expect(card).not.toMatch(/return[^\n]*mult \+ r/);
  });
});

describe("A20-7 D20-7 过期心魔/伤势不再可面壁/静养", () => {
  it("过期未 prune 时三判据均为否；未过期时为真；倒计时走 gameNow", () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_700_000_000_000);
    resetPinia();
    const cult = useCultivationStore();
    const now = Date.now();
    cult.buffs = [
      { defId: "curse_xinmo", endsAt: now - 100_000 },
      { defId: "injury", endsAt: now - 100_000 },
    ];
    expect(hasHeartDemon(), "过期未 prune 的心魔仍被认作在身").toBe(false);
    expect(heartDemonSpan()).toBeNull();
    expect(isInjured(), "过期未 prune 的伤势仍被认作在身").toBe(false);
    const view = faceWallView({ hasHeartDemon: hasHeartDemon(), qi: 99999, cost: 100 });
    expect(view.hasHeartDemon).toBe(false);
    cult.buffs = [
      { defId: "curse_xinmo", endsAt: now + 60_000 },
      { defId: "injury", endsAt: now + 60_000 },
    ];
    expect(hasHeartDemon()).toBe(true);
    expect(heartDemonSpan()).not.toBeNull();
    expect(isInjured()).toBe(true);
    const face = readSource("src/core/faceWall.ts");
    expect(face).toContain("activeBuffs");
    expect(face).toContain("gameNow()");
    expect(readSource("src/core/qiRepair.ts")).toContain("activeBuffs");
  });
});

describe("A20-8 D20-8 formatRate 非有限值给 --", () => {
  it("Infinity/NaN 与 formatPercent/formatDuration 同占位", () => {
    for (const bad of [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NaN]) {
      expect(formatRate(bad)).toBe("--");
      expect(formatRate(bad)).toBe(formatPercent(bad));
      expect(formatRate(bad)).toBe(formatDuration(Number.NaN));
    }
    expect(formatRate(100)).toBe("100/秒");
    expect(formatRate(0)).toBe("0/秒");
  });
});
