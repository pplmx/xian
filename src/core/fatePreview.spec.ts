/* oxlint-disable no-console -- 天机预览是过程性验收,打印带伤前后的读数 */
/**
 * 天机道 · 预览验收
 *
 * 天机道是玩家**选了才有的**一条道途,它给的东西就是「窥见胜算」四个字。
 * 故这条判据盯的不是「预览能不能出字」,而是它**说的话算不算数**:
 *
 *   一 只有天机道才看得见(别的道途拿不到这份情报);
 *   二 胜算与实战同一个口径 —— 连**携带气血**也算进去(远征连着打,上一场剩多少血
 *      就带进下一场;预览若只看规则不看血,玩家越残它报得越乐观);
 *   三 它给的是一眼形势,不是答案:招式的危险时点该说的都要说到。
 *
 * 故障注入:把预览改回只看 expeditionRules(不压携带气血),第二条立刻红。
 */
import { describe, expect, it, beforeEach } from "vite-plus/test";
import { usePlayerStore } from "@/stores/player";
import { useEndgameStore } from "@/stores/endgame";
import type { WorldRunState } from "@/types";
import { CELESTIAL_WORLDS } from "@/data/endgame";
import { useInventoryStore } from "@/stores/inventory";
import { useCultivationStore } from "@/stores/cultivation";
import { RandomService, mulberry32, rng } from "@/utils/random";
import { previewFight, withCarriedHp } from "./expedition";
import { resetPinia } from "@/test/specKit";
import { modOf } from "./statsCalc";
import { buildPlayerSnap } from "./playerSnap";
import { celestialFoeCaliber, worldFoeSnap } from "./gauntlet";
import { resolveCombat } from "./combat";

const seeded = (seed = 5): RandomService => new RandomService(mulberry32(seed));

beforeEach(resetPinia);

/**
 * 给这位道祖一件像样的兵器。
 *
 * 一条**恰好落在带里**的夹具:天界敌人按本界锚点定标,裸装打无相天的路线节点必败
 * (三场全负 → 0.08),再添第二件就必胜(三场全胜 → 0.93)。一件时满血 3 胜、
 * 残血 2 胜 —— 只有在这种势均偏优的局面里,「携带气血算不算进去」才量得出来。
 */
function dressOneWeapon(): void {
  const inv = useInventoryStore();
  const item = {
    uid: "fx1",
    templateId: "w_benyuan",
    quality: "divine" as const,
    tier: 32,
    level: 5,
    affixes: [
      { id: "atk4", roll: 1 },
      { id: "hp4", roll: 1 },
      { id: "def4", roll: 1 },
    ],
  };
  inv.items = [item]; // 每次重摆,不做追加:夹具体检两次调用,追加会悄悄变成两件
  inv.equip("fx1", "weapon");
}

/**
 * 一身命中装（与审计报告 R1 同款）：灵照无方 + 玄虚戒 + 蜃光冠 + 周天星盘。
 * 净命中 24.03%，用来钉「预览 35% → 11%」那条同源。
 */
function dressAccuracy(): void {
  const cultivation = useCultivationStore();
  cultivation.learn("x_lingzhao");
  expect(cultivation.toggleSub("x_lingzhao", 3)).toBe(true);
  const inv = useInventoryStore();
  inv.artifacts = [{ defId: "af_xingpan", level: 0 }] as never;
  inv.equippedArtifacts = ["af_xingpan"];
  inv.items = [
    { uid: "acc-r", templateId: "r_xuanxu", quality: "divine", tier: 24, level: 0, affixes: [] },
    { uid: "acc-h", templateId: "h_shenguang", quality: "divine", tier: 15, level: 0, affixes: [] },
  ] as never;
  inv.equip("acc-r", "ring");
  inv.equip("acc-h", "head");
}

/** 备好一个天机道玩家 + 一趟打到第 2 重的远征 */
function fateRun(carriedHpPct: number, worldId = "wuxiang", major = 14): WorldRunState {
  const player = usePlayerStore();
  const endgame = useEndgameStore();
  player.major = major;
  endgame.daoPath = "fate";
  const run = {
    worldId,
    pactId: null,
    gateId: null,
    layer: 1,
    bonus: 0,
    rows: [],
    carriedHpPct,
    totalRounds: 0,
    winStacks: 0,
  } as unknown as WorldRunState;
  endgame.worldRun = run;
  return run;
}

describe("天机道 · 预览", () => {
  it("只有天机道看得见 —— 别的道途拿不到这份情报", () => {
    fateRun(1);
    const world = CELESTIAL_WORLDS.find((w) => w.id === "wuxiang")!;
    const node = world.routes[1]![0]!;
    expect(previewFight(node.foe, node, seeded()), "天机道应当看得见").not.toBeNull();
    useEndgameStore().daoPath = "sword";
    expect(previewFight(node.foe, node, seeded()), "剑道不该看得见").toBeNull();
  });

  it("预览的胜算与实战同口径:残血时不许比满血更乐观", () => {
    const world = CELESTIAL_WORLDS.find((w) => w.id === "wuxiang")!;
    const node = world.routes[1]![0]!;

    /**
     * 这一条要在**打得起来**的局面里量。
     *
     * 天界敌人的强度按本界锚点定标(见 gauntlet.celestialAnchor):无相天是阶梯最深处,
     * 拿神人境去打它,满血与残血都是必败 —— 胜负早被境界差决定,携带气血那点差别
     * 淹没在两端饱和里,这条判据就量不出东西。故夹具摆到这一界该有的境界(混沌道祖):
     * 裸装此时的战力比约 1.5 —— 势均,才量得出气血。
     */
    fateRun(1, "wuxiang", 20);
    dressOneWeapon();
    const full = previewFight(node.foe, node, seeded(5))!;
    fateRun(0.15, "wuxiang", 20);
    dressOneWeapon();
    const hurt = previewFight(node.foe, node, seeded(5))!;

    console.log(
      `\n同一眼天机:满血 ${full.winText}(${full.rate.toFixed(2)}) · 带一成半气血 ${hurt.winText}(${hurt.rate.toFixed(2)})`,
    );
    expect(
      hurt.rate,
      `带一成半气血的预览报「${hurt.winText}」,与满血「${full.winText}」一样乐观 —— 携带气血没算进去`,
    ).toBeLessThan(full.rate);
  });

  it("压上携带气血的规则就是实战规则:开局气血取「世界上限」与「携带气血」的较小者", () => {
    const run = fateRun(0.4);
    // 赤炎天自带「敌方攻击 +40%」等世界规则,用作基线
    const chiyan = CELESTIAL_WORLDS.find((w) => w.id === "chiyan")!;
    const base = { ...chiyan.rules };
    const capped = withCarriedHp(base, run);
    expect(capped.playerStartHpPct).toBeCloseTo(0.4, 6);
    // 满血时不该被压低
    expect(withCarriedHp(base, { ...run, carriedHpPct: 1 }).playerStartHpPct).toBeCloseTo(1, 6);
    // 世界若本来就压了开局气血(如某些契约),取更严的那个
    expect(
      withCarriedHp({ ...base, playerStartHpPct: 0.3 } as typeof base, run).playerStartHpPct,
    ).toBeCloseTo(0.3, 6);
  });

  it("天机报的是净闪避:界面 35% 的敌人,命中 24% 后只余 11%", () => {
    fateRun(1, "wuxiang", 20);
    // 走出发前预览那条路:不依赖在途 run 的层数/携带气血,夹具与审计报告 R1 一致
    useEndgameStore().worldRun = null;
    dressAccuracy();
    const world = CELESTIAL_WORLDS.find((w) => w.id === "wuxiang")!;
    const previewOf = (shape: (typeof world.foes)[number]) =>
      previewFight(shape, undefined, undefined, {
        worldId: "wuxiang",
        pactId: null,
        gateId: null,
      })!;
    const acc = modOf(usePlayerStore().celestialStats.mods, "accuracy");
    console.log("命中 =", acc.toFixed(5));
    expect(acc, "夹具没摆出 24% 的命中,这条判据量不到东西").toBeCloseTo(0.2403, 3);

    /*
     * 报告里的「35% → 11%」用的是数据表裸值；天机道自身的规则还给敌我各 +6% 闪避
     * （data/endgame 的 fate.rules），所以这里用一条 29% 的形，叠上 +6% 恰好 35%，
     * 与报告读数一致。真正的产品路径另用无相天原形核一遍：35% + 6% = 41% → 17%。
     */
    const shape = { ...world.foes[0]!, name: "测影", mods: { dodgeRate: 0.29 } };
    const pv = previewOf(shape);
    const net = Math.min(0.95, Math.max(0, 0.35 - acc));
    console.log(`净闪避 ${net.toFixed(5)} · ${pv.skillLines.join(" / ")}`);
    const line = pv.skillLines.find((l) => l.includes("闪避"))!;
    expect(line, "预览印的仍是数据表裸值").toContain(`闪避约 ${Math.round(net * 100)}%`);
    expect(line).not.toContain("闪避约 35%(基础");
    expect(line).toContain("基础 35%");
    expect(line, "没把命中抵掉多少说清").toContain("你的命中抵掉 24%");

    const real = previewOf(world.foes[0]!);
    const realLine = real.skillLines.find((l) => l.includes("闪避"))!;
    expect(realLine, "天机道规则给敌方的 +6% 闪避没并进读数").toContain("基础 41%");
    expect(realLine).toContain("闪避约 17%");
  });

  it("预览不读不推进实战随机流:同状态两次一致、有/无预览同种子战报一致", () => {
    fateRun(1, "wuxiang", 20);
    useEndgameStore().worldRun = null;
    const world = CELESTIAL_WORLDS.find((w) => w.id === "wuxiang")!;
    const runPreview = () =>
      previewFight(world.foes[0]!, undefined, undefined, {
        worldId: "wuxiang",
        pactId: null,
        gateId: null,
      })!;

    const first = runPreview();
    const second = runPreview();
    expect(second.rate, "同状态两次预览读数不一致").toBe(first.rate);
    expect(second.winText).toBe(first.winText);
    expect(second.skillLines).toEqual(first.skillLines);

    // 预览不得调用全局实战 rng —— 旧实现会在这里读 3 场 sampleWinRate
    const rngMod = rng as unknown as { rand: () => number };
    const saved = rngMod.rand;
    let calls = 0;
    rngMod.rand = () => {
      calls += 1;
      return 0.5;
    };
    try {
      runPreview();
      expect(calls, "预览碰了实战随机流").toBe(0);
    } finally {
      rngMod.rand = saved;
    }

    // 同一实战种子:先预览与否,战报必须逐字一致
    const player = usePlayerStore();
    const { ref, judgement } = celestialFoeCaliber(
      player.major,
      player.celestialStats.mods,
      world.anchorTier,
    );
    const foe = worldFoeSnap(world.foes[0]!, ref, 1, judgement);
    const snap = buildPlayerSnap(true);
    const battle = (previewFirst: boolean): string => {
      const stream = mulberry32(20261214);
      rngMod.rand = () => stream();
      try {
        if (previewFirst) runPreview();
        const r = resolveCombat({ ...snap }, { ...foe }, rng);
        return JSON.stringify({ rounds: r.rounds, win: r.win, stats: r.stats?.player });
      } finally {
        rngMod.rand = saved;
      }
    };
    expect(battle(true), "先看预览改写了同一场实战的战报").toBe(battle(false));
  });

  it("它给的是形势,不是答案:招式的危险时点该说说", () => {
    const world = CELESTIAL_WORLDS.find((w) => w.id === "chiyan")!;
    // 注意:跑的是哪一界要看 run.worldId —— 预览取的是那一界的规则(拿错界就问不出这界的天时)
    fateRun(1, "chiyan");
    const node = world.routes[1]![0]!;
    const preview = previewFight(node.foe, node, seeded())!;
    expect(preview.skillLines.length, "一眼看不见对面会什么招,那算什么天机").toBeGreaterThan(0);
    // 赤炎天的世界规则里有「回合上限骤减」与「治疗 -35%」,两条都该被点出来
    expect(preview.riskLines.join(" / ")).toContain("天时仅");
    expect(preview.riskLines.join(" / ")).toContain("生机稀薄");
  });
});
