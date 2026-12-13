/**
 * 奇门 / 八门 · 择门效果在「道途 × 世界 × 契约」全组合上的归并（第六组）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * `qimen.spec` 守的是八门的形状（九宫、吉平凶、不夺契约之职）、「不择门 = 从前
 * 逐字相同」与一条门在世界规则上的叠乘；`gateRuleText.spec` 守的是每门自己的
 * 结算字段都有一行文案；`decisionAudit` / `phase21.spec` 守的是**契约**与世界
 * 合并后的规则不许与不动相等、痛感不许为零。它们都没有问过：
 *
 *   一门八门的规则，在**已经有另一份同字段规则**（道途 / 世界 / 契约）时，
 *   还剩下多少？
 *
 * `mergeRules` 里除 `perRounds` 之外都是可叠加的（乘 / 加 / 取小）；`perRounds`
 * 是整份对象，旧实现写 `a.perRounds ?? b.perRounds` —— 先合并者赢。全仓只有
 * 两处产出 `perRounds`：**长生道**（每 5 回合）与**休门**（每 3 回合）。而
 * `chainRules` 的顺序是 `currentDao → world → pact → gate → node`，于是长生道
 * 玩家一选休门，休门**唯一**的规则被整份丢掉：择门等于没择，而同一屏仍按门
 * 自己的规则印「每 3 回合 · 回 6% 气血 · 敌方攻势 +5%」。
 *
 * ## 输入空间
 *
 * `(门 ∈ GATES × 道途 ∈ {null} ∪ DAO_PATHS × 世界 ∈ CELESTIAL_WORLDS
 *   × 契约 ∈ {null, can, ji})`。归并是纯函数，全枚举；另用真 `startWorldExpedition`
 * 与 `forecastExpedition` 各截一次结算/预估真正收到的规则，钉「所见即所打」。
 *
 * ## 结论
 *
 * - **F24（真缺陷，本轮已修）**：`mergeRules` 的 `perRounds` 改为**后合并的整份
 *   覆盖**（`b.perRounds ?? a.perRounds`），与链顺序表达的优先级一致 —— 玩家对本趟
 *   的显式临时选择（门 / 节点）压过道途的常驻节奏。修复前 `forecastExpedition`
 *   在「长生道 + 休门」上与不择门逐字段相同；修复后三处（预估 / 实战 / 道痕重打）
 *   都拿到休门那份 `{interval:3, heal:0.06, shield:0, enemyAtkGrowth:0.05}`。
 * - **守卫**：任一门 × 任一道途 × 任一世界 × 任一契约，择门都必须至少改变一项
 *   合并结果（把「门被整份覆盖」这一类找全）；预估与实战收到的规则逐字段相同；
 *   门自己的文案与合并后的节奏同源。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { CombatRules, DaoMark, DaoPathId, WorldRunState } from "@/types";
import { resetPinia } from "@/test/specKit";
import { CELESTIAL_WORLDS, DAO_PATHS, celestialWorldDef } from "@/data/endgame";
import { GATES, gateDef } from "@/data/qimen";
import { PACTS, pactDef } from "@/data/pacts";
import { useEndgameStore } from "@/stores/endgame";
import { usePlayerStore } from "@/stores/player";
import { mergeRules } from "@/core/gauntlet";
import { expeditionRules, forecastExpedition, startWorldExpedition } from "@/core/expedition";
import { currentDaoRules, markRules } from "@/core/endgameService";
import { gateRuleSummary } from "@/core/gateRuleText";

/** 长生道 / 休门各自的那份节奏 —— 两份都从数据里取，不手抄数字 */
const LONGEVITY = DAO_PATHS.find((d) => d.id === "longevity")!;
const XIU = gateDef("xiu")!;
const LONGEVITY_PER_ROUNDS = LONGEVITY.rules!.perRounds!;
const XIU_PER_ROUNDS = XIU.rules.perRounds!;

interface Capture {
  via: "forecast" | "fight";
  rules: CombatRules | undefined;
}
/**
 * 截下预估/实战**真正交给结算的那份规则**（与 `secretLayerStateFuzz` 同一手法）。
 * 用 globalThis 而不是模块级数组：`vi.mock` 的工厂会被提升到 import 之前。
 */
function captures(): Capture[] {
  return ((globalThis as Record<string, unknown>).__qimenCaptured ??= [] as Capture[]) as Capture[];
}
function clearCaptures(): void {
  captures().length = 0;
}
vi.mock("@/core/gauntlet", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/core/gauntlet")>();
  return {
    ...actual,
    runGauntlet: (...args: Parameters<typeof actual.runGauntlet>) => {
      captures().push({ via: "forecast", rules: args[2] ? { ...args[2] } : undefined });
      return actual.runGauntlet(...args);
    },
  };
});
vi.mock("@/core/combat", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/core/combat")>();
  return {
    ...actual,
    resolveCombat: (...args: Parameters<typeof actual.resolveCombat>) => {
      captures().push({ via: "fight", rules: args[3] ? { ...args[3] } : undefined });
      return actual.resolveCombat(...args);
    },
  };
});

function lastRules(via: Capture["via"]): CombatRules | undefined {
  return captures()
    .filter((c) => c.via === via)
    .at(-1)?.rules;
}

/** 只带 `expeditionRules` 会读的两格 —— 规则归并是纯函数 */
function runOf(worldId: string, pactId: string | null, gateId: string | null): WorldRunState {
  return { worldId, pactId, gateId } as WorldRunState;
}

function setDao(dao: DaoPathId | null): void {
  const endgame = useEndgameStore();
  endgame.daoPath = dao;
}

function signature(rules: CombatRules | undefined): string {
  return JSON.stringify(rules ?? {});
}

describe("奇门 · perRounds 的归并优先级（F24 回归）", () => {
  beforeEach(() => {
    resetPinia();
    clearCaptures();
  });
  afterEach(() => {
    clearCaptures();
  });

  it("F24 · mergeRules：后合并的 perRounds 整份覆盖先前的（不再是先者赢）", () => {
    const a: CombatRules = { perRounds: LONGEVITY_PER_ROUNDS };
    const b: CombatRules = { perRounds: XIU_PER_ROUNDS };
    expect(mergeRules(a, b)?.perRounds, "后合并的整份节奏没有覆盖先前的").toEqual(XIU_PER_ROUNDS);
    expect(mergeRules(b, a)?.perRounds, "反过来时也应当由后合并者胜出").toEqual(
      LONGEVITY_PER_ROUNDS,
    );
    expect(mergeRules(a, {})?.perRounds, "单侧有 perRounds 时不该丢").toEqual(LONGEVITY_PER_ROUNDS);
    expect(mergeRules({}, b)?.perRounds).toEqual(XIU_PER_ROUNDS);
    // 链序的语义：从左到右，后者覆盖
    let chain: CombatRules | undefined;
    for (const rules of [a, b]) chain = mergeRules(chain, rules);
    expect(chain?.perRounds).toEqual(XIU_PER_ROUNDS);
  });

  it("F24 · 长生道 + 休门：规则归并后拿到的是休门那份，不择门时仍是长生道", () => {
    setDao("longevity");
    const world = celestialWorldDef("chiyan")!;
    const picked = expeditionRules(world, runOf("chiyan", null, "xiu"));
    const none = expeditionRules(world, runOf("chiyan", null, null));
    expect(picked?.perRounds, "休门整份节奏被长生道覆盖了 —— 择门等于没择").toEqual(XIU_PER_ROUNDS);
    expect(none?.perRounds, "不择门时长生印被改动了 —— 常道必须与从前逐字相同").toEqual(
      LONGEVITY_PER_ROUNDS,
    );
    // 除 perRounds 外的字段仍照常叠加（这是归并规则，不是「整份替换」）
    expect(picked?.enemyAtkMult).toBeCloseTo(none!.enemyAtkMult!, 12);
  });

  it("F24 · 实战：startWorldExpedition 交出的规则带的是休门那份节奏", () => {
    const player = usePlayerStore();
    player.major = 20;
    player.sub = 9;
    const endgame = useEndgameStore();
    endgame.daoPath = "longevity";
    endgame.daoSource = 1e9;
    const out = startWorldExpedition("chiyan", null, "xiu");
    expect(out, "启程被拒 —— 夹具没走到实战").not.toBeNull();
    const fight = lastRules("fight");
    expect(fight, "没有截到实战的规则 —— 判据失去判别力").toBeTruthy();
    expect(fight!.perRounds, "实战里休门的节奏仍然不在").toEqual(XIU_PER_ROUNDS);
    expect(JSON.stringify(fight!.perRounds)).not.toBe(JSON.stringify(LONGEVITY_PER_ROUNDS));
  });

  it("F24 · 预估：forecastExpedition 的推演规则也带休门那份节奏（所见即所打）", () => {
    setDao("longevity");
    usePlayerStore().major = 9;
    const forecast = forecastExpedition("chiyan", null, "xiu");
    expect(forecast, "预估返回 null —— 夹具没走到推演").not.toBeNull();
    const all = captures().filter((c) => c.via === "forecast");
    expect(all.length, "没有截到预估的推演 —— 判据失去判别力").toBeGreaterThan(30);
    for (const [i, cap] of all.entries()) {
      expect(cap.rules?.perRounds, `第 ${i} 次推演用的不是休门的节奏`).toEqual(XIU_PER_ROUNDS);
    }
  });

  it("F24 · 道痕重打：当年择的门在规则归并里同样压过道途（记忆不能改口）", () => {
    const world = celestialWorldDef("chiyan")!;
    const mark = {
      targetId: "chiyan",
      daoPathId: "longevity",
      replay: { pactId: null },
      context: { gateId: "xiu" },
    } as unknown as DaoMark;
    const rules = markRules(mark, world);
    expect(rules?.perRounds, "忆战重打的规则里休门又被道途盖掉了").toEqual(XIU_PER_ROUNDS);
  });

  it("F24 · 前提：全仓只有长生道与休门两处产出 perRounds —— 这条组合是真的", () => {
    const daoProducers = DAO_PATHS.filter((d) => d.rules?.perRounds);
    const gateProducers = GATES.filter((g) => g.rules.perRounds);
    expect(daoProducers.map((d) => d.id)).toEqual(["longevity"]);
    expect(gateProducers.map((g) => g.id)).toEqual(["xiu"]);
    expect(LONGEVITY_PER_ROUNDS.interval).not.toBe(XIU_PER_ROUNDS.interval);
    // 两处都有的字段、值不同 —— 整份覆盖与逐字段叠加在这里可区分
    expect(LONGEVITY_PER_ROUNDS.playerHealPct).not.toBe(XIU_PER_ROUNDS.playerHealPct);
    expect(LONGEVITY_PER_ROUNDS.enemyAtkGrowth).not.toBe(XIU_PER_ROUNDS.enemyAtkGrowth);
  });
});

describe("奇门 · 全组合守卫", () => {
  beforeEach(() => {
    resetPinia();
    clearCaptures();
  });
  afterEach(() => {
    clearCaptures();
  });

  /**
   * 任一门 × 任一道途 × 任一世界 × 任一契约：择门至少改变一项合并结果。
   * 这是「门被整份覆盖 / 恰好与既有规则相等」这一类缺陷的**反向扫描** ——
   * 不是手写清单，而是把 8 × 9 × 5 × 3 格全过一遍。
   */
  it("守卫 · 每一门在任何道途/世界/契约下都至少改变一项规则（全枚举 1080 格）", () => {
    const pacts = [null, ...PACTS.slice(0, 2).map((p) => p.id)];
    const daos: (DaoPathId | null)[] = [null, ...DAO_PATHS.map((d) => d.id)];
    let cells = 0;
    const swallowed: string[] = [];
    for (const world of CELESTIAL_WORLDS) {
      for (const dao of daos) {
        setDao(dao);
        for (const pact of pacts) {
          const base = expeditionRules(world, runOf(world.id, pact, null));
          for (const gate of GATES) {
            const withGate = expeditionRules(world, runOf(world.id, pact, gate.id));
            cells += 1;
            if (signature(base) === signature(withGate)) {
              swallowed.push(
                `${gate.fullName} × ${dao ?? "无道途"} × ${world.name} × ${pact ?? "无契约"}`,
              );
            }
          }
        }
      }
    }
    expect(cells, "一格都没比 —— 判据会空转").toBe(1080);
    expect(swallowed, "这些格子里择门没有改变任何规则 —— 门被静默吞掉").toEqual([]);
  });

  /**
   * 预估与实战同源：`forecastExpedition` 推演收到的规则，必须与 `expeditionRules`
   * 对同一组合算出的逐字段相同（含择门 / 择契 / 道途）。既有 `qimen.spec` 只对
   * 赤炎天 + 剑道这一格比过效果，没有把两条路径的**规则对象**对账。
   */
  it("守卫 · 预估推演的规则 = expeditionRules（含门/契/道途，抽样 32 格）", () => {
    const player = usePlayerStore();
    player.major = 9;
    const worlds = CELESTIAL_WORLDS.filter((w) => w.id === "chiyan" || w.id === "xingyun");
    const gates = [null, "xiu", "si", "kai"];
    const pacts = [null, "can"];
    const daos: (DaoPathId | null)[] = [null, "longevity"];
    let compared = 0;
    for (const world of worlds) {
      for (const dao of daos) {
        setDao(dao);
        for (const pact of pacts) {
          for (const gate of gates) {
            clearCaptures();
            const forecast = forecastExpedition(world.id, pact, gate);
            expect(forecast, `${world.name}/${pact}/${gate} 预估返回 null`).not.toBeNull();
            const expected = expeditionRules(world, runOf(world.id, pact, gate));
            const rules = lastRules("forecast");
            expect(rules, `${world.name}/${pact}/${gate} 没截到推演规则`).toBeTruthy();
            expect(
              signature(rules),
              `${world.name}/${dao}/${pact}/${gate}:预估推演的规则与 expeditionRules 不同源`,
            ).toBe(signature(expected));
            compared += 1;
          }
        }
      }
    }
    expect(compared, "抽样格数不足 —— 判据在空表上跑").toBe(32);
  });

  /** 门自己的文案与它交给结算的字段同源：休门的「每 3 回合」就是它规则里的 interval */
  it("守卫 · 门文案里的周期与回血/攻势数值都来自它自己的规则", () => {
    const text = gateRuleSummary(XIU.rules);
    expect(text).toContain(`每 ${XIU_PER_ROUNDS.interval} 回合`);
    expect(text).toContain(`回 ${Math.round(XIU_PER_ROUNDS.playerHealPct * 100)}% 气血`);
    expect(text, "休门没有护盾，文案里不该出现 0% 护盾").not.toContain("护盾");
    expect(text).toContain(`敌方攻势 +${Math.round(XIU_PER_ROUNDS.enemyAtkGrowth * 100)}%`);
  });

  /** 常道守卫：不择门时合并结果与「道途 + 世界 + 契约」逐字段相同，不多也不改 */
  it("守卫 · 不择门时规则里没有任何门带来的字段（常道 = 从前）", () => {
    setDao("sword");
    for (const world of CELESTIAL_WORLDS) {
      for (const pact of [null, "can", "ji"]) {
        const rules = expeditionRules(world, runOf(world.id, pact, null));
        const expected = mergeRules(
          mergeRules(currentDaoRules(), world.rules),
          pact ? pactDef(pact)?.rules : undefined,
        );
        expect(signature(rules), `${world.name}/${pact}:常道的规则被门改动了`).toBe(
          signature(expected),
        );
        // 门带来的三个典型字段一个都不该出现（除非世界/契约本来就有）
        expect(rules?.perRounds).toEqual(currentDaoRules()?.perRounds);
      }
    }
  });
});
