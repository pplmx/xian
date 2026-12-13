/**
 * 神界规则 · 虚界规则的合并口径，与天界两处持久化状态（F36 / F37 / F38 回归）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * 天界这条线的既有判据很密：`celestialRuleTruth` / `celestialRuleParity` 守
 * 五天 `ruleText` 与 `rules`/`foes` 的数能一一对上；`dataTextAudit` 守变数文案的
 * 百分数；`ruleUniverse` 守 `rules` 复杂度预算；`voidWorldPool` 守 128 条种子
 * 今天仍过审、结构契约与新颖度；`celestialSim` / `celestialStarAblation` 守难度
 * 与星象乘数。它们都没有问过**程序化世界的规则列表与合并真值是否同一句话**：
 *
 * ```text
 *   变数「天时流尽:回合上限 30」+「天时紧迫:回合上限 32」
 *   生成器按 min 合并 → rules.maxRounds = 30
 *   ruleText 却把两条原文都印出来 → 玩家以为上限是 32，第 30 回合被强判败
 * ```
 *
 * 生成器的合并只写在 `generateCandidate` 里，`ruleText` 是逐条变数原文的复读；
 * 只要两条变数写同一个标量，列表里就会出现两个值（全池 128 条中 1 条）。
 *
 * 本组量三件事：
 *
 *   ① 五天 + 128 条虚界种子的结构与定义域（规则/路线/敌池/文案都不许空）；
 *   ② 虚界 `ruleText` 对**单值字段**（maxRounds / shieldCapRatio）只能有一个值，
 *      且必须等于合并后的真值；乘算字段（治疗/敌攻）保留各自原文，登记为边界；
 *   ③ 天界两处持久化状态被写坏时，修形必须让消费侧读得下去：
 *      道痕 `replay` 形状不全 → 丢 replay（忆战退回「年代久远」而不是抛错）；
 *      虚界 `voidWorld` 形状不全 → 置 null（天界页不渲染半截世界）。
 *
 * ## 输入空间
 *
 * `world ∈ 五天 + VOID_WORLD_SEEDS(128)` × `rules/ruleText/foes/routes/guardian`
 * × `坏档 ∈ {marks[*].replay 缺字段 / 非对象 / 合法混排, voidWorld 空对象 /
 * 缺 foes / routes 非 3×2 / 缺 guardian / 合法}` × `worldRun ∈ {null, 虚界在途}`。
 *
 * ## 结论
 *
 * F36（已修）：`generateCandidate(28294588)` 的 `ruleText` 同时印「回合上限 30」与
 * 「回合上限 32」，`rules.maxRounds` 是 30；该种子在预计算池里，
 * `generatePooledWorld(start=32, defaultHistory())` 就会取到它（`rerollVoidWorld` 的
 * `Date.now()%999983 % 128` 以 47 步遍历所有起点）。修复：生成 `ruleText` 时对
 * 有冲突的单值字段只留一条按合并值写的行；乘算字段保留各自原文（B23 边界）。
 *
 * F37（已修）：`endgame.marks[*].replay = {}` 能通过 `sanitize()`（只筛 targetId），
 * 点「忆战」在 `snapFromReplay` 的 `r.artifacts.map` 处抛 TypeError。
 *
 * F38（已修）：`endgame.voidWorld = {id:"void",name:"残界"}` 能通过 `sanitize()`
 * （只判 object），天界页 `voidWorld.foes.map` / `expeditionForecastFoes` 在渲染 /
 * 预估时抛 `reading '0'` / `reading 'map'`。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { gn } from "@/utils/gnum";
import { resetSaveReader } from "@/core/singleWriter";
import { usePlayerStore } from "@/stores/player";
import { useEndgameStore } from "@/stores/endgame";
import type { CelestialWorldDef, DaoMark } from "@/types";
import { CELESTIAL_WORLDS, EXPEDITION_ROUTE_LAYERS, TRIALS } from "@/data/endgame";
import { VOID_WORLD_SEEDS } from "@/data/voidWorldSeeds";
import { MUTATORS } from "@/data/mutators";
import { defaultHistory, generateCandidate } from "@/core/worldGen";
import { generatePooledWorld } from "@/core/voidWorldFast";
import { budgetOfRules, WORLD_BUDGET_CAP } from "@/core/ruleBudget";
import { replayMark } from "@/core/endgameService";
import { resolveWorld, expeditionForecastFoes } from "@/core/expedition";

const MUTATOR_LINES = new Set(MUTATORS.map((m) => `${m.name}:${m.text}`));
/** 合并行（生成器在单值字段被两条变数写出不同值时才印） */
const MERGED_LINE = /^[^:]+:(回合上限 \d+|护盾上限 \d+%)$/;

function claimsOf(world: CelestialWorldDef): { maxRounds: number[]; shieldCap: number[] } {
  const maxRounds: number[] = [];
  const shieldCap: number[] = [];
  for (const line of world.ruleText) {
    for (const m of line.matchAll(/回合上限 (\d+)/g)) maxRounds.push(Number(m[1]));
    for (const m of line.matchAll(/护盾上限 (\d+)%/g)) shieldCap.push(Number(m[1]) / 100);
  }
  return { maxRounds, shieldCap };
}

describe("神界 · 五天与虚界的结构定义域", () => {
  it("五天：规则/文案/敌池/路线/界主/价目都成形，且规则预算不超顶", () => {
    const offenders: string[] = [];
    for (const w of CELESTIAL_WORLDS) {
      const at = (cond: boolean, msg: string) => {
        if (!cond) offenders.push(`${w.name}: ${msg}`);
      };
      at(typeof w.id === "string" && w.id.length > 0, "缺 id");
      at(typeof w.name === "string" && w.name.length > 0, "缺名字");
      at(Number.isFinite(w.anchorTier) && w.anchorTier > 0, "anchorTier 非正");
      at(Number.isFinite(w.fights) && w.fights > 0, "fights 非正");
      at(Array.isArray(w.ruleText) && w.ruleText.length > 0, "没有规则文案");
      at(Array.isArray(w.foes) && w.foes.length > 0, "没有敌池");
      at(!!w.guardian && typeof w.guardian.name === "string", "没有界主");
      at(Array.isArray(w.routes) && w.routes.length === EXPEDITION_ROUTE_LAYERS, "路线层数不对");
      at(
        w.routes.every(
          (row) => Array.isArray(row) && row.length >= 2 && row.every((n) => !!n?.foe),
        ),
        "路线节点缺敌源",
      );
      at(Number.isFinite(w.entryCost) && w.entryCost > 0, "入界道源非正");
      at(Number.isFinite(w.rewardDaoSource) && w.rewardDaoSource > 0, "底赏道源非正");
      at(budgetOfRules(w.rules) <= WORLD_BUDGET_CAP, "规则超预算");
    }
    expect(offenders, "天界内容结构不完整:" + offenders.join(" / ")).toEqual([]);
  });

  it("试炼：十门都有规则 / 场数 / 道源价，且倍率递增", () => {
    const offenders: string[] = [];
    for (const t of TRIALS) {
      const at = (cond: boolean, msg: string) => {
        if (!cond) offenders.push(`${t.name}: ${msg}`);
      };
      at(typeof t.id === "string" && t.id.length > 0, "缺 id");
      at(Number.isFinite(t.fights) && t.fights > 0, "场数非正");
      at(Number.isFinite(t.entryCost) && t.entryCost > 0, "道源价非正");
      at(Number.isFinite(t.escalation) && t.escalation >= 1, "倍率小于 1");
      at(!!t.rules && typeof t.rules === "object", "没有规则");
      if (t.rules) {
        for (const [k, v] of Object.entries(t.rules)) {
          if (typeof v === "number" && !Number.isFinite(v))
            offenders.push(`${t.name}: ${k} 非有限`);
        }
      }
    }
    expect(offenders, "试炼定义域不完整:" + offenders.join(" / ")).toEqual([]);
  });

  it("128 条虚界种子：结构成形、规则预算过顶、ruleText 每行都认得出出处", () => {
    const offenders: string[] = [];
    let lines = 0;
    for (const entry of VOID_WORLD_SEEDS) {
      const w = generateCandidate(entry[0]);
      if (!w) {
        offenders.push(`种子 ${entry[0]} 生成不出世界`);
        continue;
      }
      if (!Array.isArray(w.foes) || w.foes.length === 0) offenders.push(`种子 ${entry[0]}: 无敌池`);
      if (!w.guardian || typeof w.guardian.name !== "string")
        offenders.push(`种子 ${entry[0]}: 无界主`);
      if (!Array.isArray(w.routes) || w.routes.length !== EXPEDITION_ROUTE_LAYERS)
        offenders.push(`种子 ${entry[0]}: 路线层数不是 ${EXPEDITION_ROUTE_LAYERS}`);
      if (budgetOfRules(w.rules) > WORLD_BUDGET_CAP) offenders.push(`种子 ${entry[0]}: 规则超预算`);
      if (!Number.isFinite(w.entryCost) || w.entryCost <= 0)
        offenders.push(`种子 ${entry[0]}: 入界道源非正`);
      if (!Number.isFinite(w.rewardDaoSource) || w.rewardDaoSource <= 0)
        offenders.push(`种子 ${entry[0]}: 底赏道源非正`);
      if (w.id !== "void") offenders.push(`种子 ${entry[0]}: id 不是 void`);
      for (const line of w.ruleText) {
        lines += 1;
        if (!line) offenders.push(`种子 ${entry[0]}: 空规则行`);
        if (!line.includes(":")) offenders.push(`种子 ${entry[0]}: 规则行没有「名称:说明」`);
        if (!MUTATOR_LINES.has(line) && !MERGED_LINE.test(line))
          offenders.push(`种子 ${entry[0]}: 认不出的规则行「${line}」`);
      }
      if (w.ruleText.length === 0) offenders.push(`种子 ${entry[0]}: 一条规则都没有`);
    }
    expect(offenders, "虚界结构不完整:" + offenders.join(" / ")).toEqual([]);
    expect(lines, "一行规则都没扫到 —— 判据空转").toBeGreaterThan(128);
  });
});

describe("神界 · 虚界规则列表与合并真值同一句话（F36）", () => {
  it("单值字段（回合上限 / 护盾上限）在 ruleText 里只能有一个值，且等于合并真值", () => {
    const offenders: string[] = [];
    for (const entry of VOID_WORLD_SEEDS) {
      const w = generateCandidate(entry[0]);
      if (!w) continue;
      const claims = claimsOf(w);
      for (const [key, values] of Object.entries(claims) as [
        "maxRounds" | "shieldCap",
        number[],
      ][]) {
        if (new Set(values).size > 1) {
          offenders.push(`${w.name}(${entry[0]}): ${key} 写了 ${values.join(" / ")} 两个值`);
        }
        if (w.rules.maxRounds !== undefined && key === "maxRounds") {
          for (const v of values) {
            if (v !== w.rules.maxRounds)
              offenders.push(`${w.name}(${entry[0]}): 写 ${v} 回合，实际 ${w.rules.maxRounds}`);
          }
        }
        if (w.rules.shieldCapRatio !== undefined && key === "shieldCap") {
          for (const v of values) {
            if (Math.abs(v - w.rules.shieldCapRatio) > 1e-9)
              offenders.push(
                `${w.name}(${entry[0]}): 写 ${v * 100}% 护盾上限，实际 ${w.rules.shieldCapRatio * 100}%`,
              );
          }
        }
      }
    }
    expect(
      offenders,
      "规则的展示口径与合并真值打架 —— 玩家会按错的那一条做决策:" + offenders.join(" / "),
    ).toEqual([]);
  });

  it("F36 最小复现：种子 28294588 只有一个回合上限，且等于 rules.maxRounds", () => {
    const w = generateCandidate(28294588);
    expect(w, "种子 28294588 生成不出世界 —— 请同步本回归").toBeTruthy();
    const claims = claimsOf(w!).maxRounds;
    expect(claims.length, "这条虚界一条回合上限都没写").toBeGreaterThan(0);
    expect(new Set(claims).size, "同一条虚界写了两个不同的回合上限").toBe(1);
    expect(claims[0], "展示的回合上限与合并真值不同").toBe(w!.rules.maxRounds);
  });

  it("可达性：快路径真会取到这条虚界（不是一条永远看不见的坏数据）", () => {
    const hist = defaultHistory();
    const target = generateCandidate(28294588)!;
    const hitStarts: number[] = [];
    for (let start = 0; start < VOID_WORLD_SEEDS.length; start += 1) {
      const g = generatePooledWorld(start, hist);
      if (
        g &&
        g.world.name === target.name &&
        JSON.stringify(g.world.ruleText) === JSON.stringify(target.ruleText)
      )
        hitStarts.push(start);
    }
    expect(hitStarts.length, "预计算池里没有任何起点会取到这条虚界").toBeGreaterThan(0);
  });
});

describe("神界 · 坏档道痕 replay（F37）", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    resetSaveReader();
  });

  function validReplay() {
    return {
      mods: {},
      attack: gn(10),
      defense: gn(5),
      maxHp: gn(100),
      speed: 1,
      skills: [],
      artifacts: [],
      pactId: null,
    };
  }

  it("replay 缺字段 / 非对象：sanitize 丢掉该栏，忆战不抛错；合法 replay 保留", () => {
    const player = usePlayerStore();
    player.initCharacter("测痕者", { roots: [], gradeName: "凡灵根", growthMult: 1 });
    player.major = 12;
    const endgame = useEndgameStore();
    const base = {
      life: 1,
      daoPathId: "sword",
      targetName: "赤炎天",
      cleared: true,
      rounds: 30,
      buildName: "锋芒流",
      powerText: "100",
      at: Date.now(),
    } as const;
    endgame.marks = [
      { ...base, targetId: "chiyan", replay: {} } as unknown as DaoMark,
      { ...base, targetId: "chiyan", replay: { artifacts: [] } } as unknown as DaoMark,
      { ...base, targetId: "chiyan", replay: "bad" } as unknown as DaoMark,
      { ...base, targetId: "chiyan", replay: validReplay() } as unknown as DaoMark,
    ];
    expect(() => endgame.sanitize()).not.toThrow();
    expect(endgame.marks.length, "修形把整条道痕都丢了（只该丢 replay）").toBe(4);
    expect(endgame.marks[0]!.replay, "坏 replay 没有被丢掉").toBeUndefined();
    expect(endgame.marks[1]!.replay, "缺 artifacts 的 replay 没有被丢掉").toBeUndefined();
    expect(endgame.marks[2]!.replay, "非对象的 replay 没有被丢掉").toBeUndefined();
    expect(endgame.marks[3]!.replay, "合法 replay 被修形误伤").toBeTruthy();

    // 消费侧：坏痕点忆战不抛错（走「此痕年代久远」），好痕能重打
    for (let i = 0; i < 3; i += 1) {
      expect(() => replayMark(endgame.marks[i]!), `第 ${i} 条坏 replay 忆战抛错`).not.toThrow();
      expect(replayMark(endgame.marks[i]!), `第 ${i} 条坏 replay 不该能重打`).toBeNull();
    }
    expect(() => replayMark(endgame.marks[3]!), "合法道痕忆战抛错").not.toThrow();
    expect(replayMark(endgame.marks[3]!), "合法道痕忆战返回空").not.toBeNull();
  });
});

describe("神界 · 坏档虚界 voidWorld（F38）", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    resetSaveReader();
  });

  it("形状不全的虚界修形成 null；天界页的取景/预估读不到半截世界", () => {
    const player = usePlayerStore();
    player.initCharacter("测界者", { roots: [], gradeName: "凡灵根", growthMult: 1 });
    player.major = 20;
    const endgame = useEndgameStore();
    const bad: unknown[] = [
      {},
      { id: "void" },
      { id: "void", name: "残界" },
      { id: "void", name: "残界", foes: [] },
      { id: "void", name: "残界", foes: [{ name: "影" }], routes: [] },
      {
        id: "not-void",
        name: "残界",
        foes: [{ name: "影" }],
        routes: [
          [{}, {}],
          [{}, {}],
          [{}, {}],
        ],
      },
    ];
    for (const value of bad) {
      endgame.voidWorld = value as CelestialWorldDef;
      expect(() => endgame.sanitize(), "sanitize 对坏虚界抛错").not.toThrow();
      expect(endgame.voidWorld, `坏虚界 ${JSON.stringify(value)} 没被置 null`).toBeNull();
      expect(resolveWorld("void"), "消费侧仍读得到一个半截世界").toBeUndefined();
      // 模拟天界页的两个取景表达式：只有拿到 world 才继续
      const world = resolveWorld("void");
      if (world) {
        expect(() => world.foes.map((f) => f.name)).not.toThrow();
        expect(() => expeditionForecastFoes(world)).not.toThrow();
      }
    }
  });

  it("合法虚界保留；虚界在途时坏档 voidWorld 会连带作废 worldRun", () => {
    const player = usePlayerStore();
    player.initCharacter("测界者", { roots: [], gradeName: "凡灵根", growthMult: 1 });
    player.major = 20;
    const endgame = useEndgameStore();
    const generated = generateCandidate(VOID_WORLD_SEEDS[0]![0])!;
    endgame.voidWorld = generated;
    endgame.sanitize();
    expect(endgame.voidWorld, "合法虚界被修形误伤").toBeTruthy();
    expect(resolveWorld("void")).toBeTruthy();
    expect(() => expeditionForecastFoes(resolveWorld("void")!)).not.toThrow();

    endgame.worldRun = {
      worldId: "void",
      pactId: null,
      gateId: null,
      layer: 0,
      bonus: 0,
      rows: [],
      carriedHpPct: 1,
      totalRounds: 0,
      winStacks: 0,
      starFavor: 1,
    };
    endgame.voidWorld = { id: "void", name: "残界" } as CelestialWorldDef;
    endgame.sanitize();
    expect(endgame.voidWorld, "坏虚界没被置 null").toBeNull();
    expect(endgame.worldRun, "虚界已被作废，在途 run 却还留着").toBeNull();
  });
});
