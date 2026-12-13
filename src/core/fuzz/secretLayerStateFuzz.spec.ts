/**
 * 秘境 · 层间状态：本境「开局气血」是不是真的落到了结算（F11 回归）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * `secretRealm.spec` 的「本境规则与随机规则都并进战斗」只查了 `healMult` 与
 * `maxRounds`；`secretPreviewFuzz.spec`（第二组 F10）守的是**预览吃哪条随机流**；
 * 秘境的层间状态机（层数/携带气血/败两次逐出）也已有守卫。它们都没有问过：
 *
 *   本境规则里那一格 `playerStartHpPct`，实战与预览到底有没有用上？
 *
 * 数据里有两处把它写进了本境规则：
 *
 *   `sr_xuanyuan`（轩辕剑冢，minMajor 9，道源 55）  「以血试剑」→ 0.5
 *   `sr_daoyuan`（道源劫渊，minMajor 18，道源 180）「攻强而命薄」→ 0.6
 *
 * 而 `fightSecretLayer` / `secretLayerPreview` 从前都写：
 *
 *   `{ ...secretFightRules(state), playerStartHpPct: state.carriedHpPct }`
 *
 * 进境时 `carriedHpPct = 1`（`enterSecretRealm` 第 192 行），于是 `mergeRules`
 * 已经按 min 合出的 0.5/0.6 被**原地覆盖**：第一层永远满血开战。界面「本境之则」
 * 却还写着「以 50% 气血开战」（`SecretRealmCard.vue` 读 `gateRuleSummary(def.rules)`）。
 *
 * ## 输入空间
 *
 * `(major, 本境 rules, carriedHpPct, 已落档 foe, 全局种子)`。规则上限的正确口径
 * 与远征/护法一致：`min(本境上限, 携带气血)`（`expedition.ts:177`、`gauntlet.ts:345`）。
 *
 * 本文件用两层取证：
 *   ① **装配点**：用模块探针截下 `resolveCombat` / `sampleWinRate` 实际收到的
 *      `playerStartHpPct` —— 直接看结算读到了什么，而不是重算一遍规则；
 *   ② **可观察后果**：固定种子下，按 0.5 开战必败、按 1.0 开战必胜的同一场，
 *      实际战报必须落在「按规则 0.5」那一侧。
 *
 * 修复前 ①② 都红；修复后全绿。守卫（无本境开局规则的秘境仍按 carried、两层共用
 * 同一个 `layerRules`）防的是「只改一处」。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { CombatRules } from "@/types";
import { resetPinia } from "@/test/specKit";
import { usePlayerStore } from "@/stores/player";
import { useInventoryStore } from "@/stores/inventory";
import { useEndgameStore } from "@/stores/endgame";
import { EQUIPMENT_TEMPLATES } from "@/data/equipment";
import { SECRET_REALMS } from "@/data/secretRealms";
import { gateRuleSummary } from "@/core/gateRuleText";
import {
  currentRealm,
  enterSecretRealm,
  fightSecretLayer,
  secretFightRules,
  secretLayerFoe,
  secretLayerPreview,
  type SecretRealmState,
} from "@/core/secretRealm";
import { buildPlayerSnap } from "@/core/playerSnap";
import { resolveCombat } from "@/core/combat";
import { generateEquipment } from "@/core/equipGen";
import { mulberry32, RandomService, rng } from "@/utils/random";

/**
 * 装配点探针：截下实战/预览真正交给结算的那份规则。
 *
 * `secretRealm` 从 `./combat` 取这两个函数；mock 键按解析后的模块 id 生效，故
 * 相对导入与 `@/core/combat` 指向同一个文件。实际实现原样透传，行为不变。
 */
interface Captured {
  from: "fight" | "preview";
  rules: CombatRules | undefined;
}
vi.mock("@/core/combat", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/core/combat")>();
  const cap = ((globalThis as Record<string, unknown>).__secretLayerCaptured ??=
    [] as Captured[]) as Captured[];
  return {
    ...actual,
    resolveCombat: (...args: Parameters<typeof actual.resolveCombat>) => {
      cap.push({ from: "fight", rules: args[3] ? { ...args[3] } : undefined });
      return actual.resolveCombat(...args);
    },
    sampleWinRate: (...args: Parameters<typeof actual.sampleWinRate>) => {
      cap.push({ from: "preview", rules: args[4] ? { ...args[4] } : undefined });
      return actual.sampleWinRate(...args);
    },
  };
});

function captured(): Captured[] {
  return ((globalThis as Record<string, unknown>).__secretLayerCaptured ??=
    [] as Captured[]) as Captured[];
}
function last(from: Captured["from"]): CombatRules {
  const found = captured()
    .filter((c) => c.from === from)
    .at(-1);
  expect(found, `没有截到 ${from} 的规则 —— 这条用例已失去判别力`).toBeTruthy();
  return found!.rules!;
}
function clearCaptured(): void {
  captured().length = 0;
}

const GLOBAL_RNG = rng as unknown as { rand: () => number };
const ORIGINAL_RAND = GLOBAL_RNG.rand;
function seed(tag: number): void {
  GLOBAL_RNG.rand = mulberry32(tag);
}
afterEach(() => {
  GLOBAL_RNG.rand = ORIGINAL_RAND;
  clearCaptured();
});
beforeEach(() => {
  resetPinia();
  clearCaptured();
});

/** 九槽里只取 N 件高品高 tier 的护甲/首饰：让秘境胜负落在「会翻面」的中段 */
function equipSome(n: number, major: number): void {
  const player = usePlayerStore();
  player.major = major;
  const inv = useInventoryStore();
  const rr = new RandomService(mulberry32(major * 7 + 1));
  const used = new Set<string>();
  for (let i = 0; i < n; i += 1) {
    const inst = generateEquipment(32, rr, { minQualityRank: 8 });
    inst.uid = `f11-${i}`;
    inst.tier = 32;
    inv.addEquipment(inst);
    const slot = EQUIPMENT_TEMPLATES.find((t) => t.id === inst.templateId)?.slot;
    if (slot && !used.has(slot)) {
      used.add(slot);
      inv.equip(inst.uid, slot);
    }
  }
}

function baseState(realmId: string, carriedHpPct = 1): SecretRealmState {
  return {
    realmId,
    enteredAt: 0,
    layer: 1,
    wins: 0,
    losses: 0,
    spoils: [],
    rules: [],
    carriedHpPct,
    finished: false,
  };
}

describe("F11 本境「开局气血」规则是上限，携带气血只能更低", () => {
  it("真仙付 55 道源进轩辕剑冢：实战与预览都按 50% 开战，而不是 carried=1", () => {
    equipSome(5, 9);
    useEndgameStore().addDaoSource(1000);
    seed(41);
    expect(enterSecretRealm("sr_xuanyuan").ok).toBe(true);
    const st = currentRealm()!;
    expect(st.carriedHpPct, "进境时携带气血是满的 —— 这正是覆盖本境规则的那种输入").toBe(1);
    // 规则本身确实是 0.5（数据没写错，是装配处把它盖掉了）
    expect(secretFightRules(st).playerStartHpPct).toBe(0.5);

    // 预览：sampleWinRate 收到的规则
    secretLayerPreview(st);
    expect(last("preview").playerStartHpPct, "预览忽略了本境开局气血").toBeCloseTo(0.5, 10);

    // 实战：resolveCombat 收到的规则
    seed(1000);
    expect(fightSecretLayer()).not.toBeNull();
    expect(last("fight").playerStartHpPct, "实战忽略了本境开局气血").toBeCloseTo(0.5, 10);
  });

  it("道源劫渊（18 境、180 道源）同样按 60% 开战", () => {
    equipSome(5, 18);
    useEndgameStore().addDaoSource(1000);
    seed(41);
    expect(enterSecretRealm("sr_daoyuan").ok).toBe(true);
    const st = currentRealm()!;
    expect(st.carriedHpPct).toBe(1);
    expect(secretFightRules(st).playerStartHpPct).toBe(0.6);

    secretLayerPreview(st);
    expect(last("preview").playerStartHpPct).toBeCloseTo(0.6, 10);

    seed(1000);
    expect(fightSecretLayer()).not.toBeNull();
    expect(last("fight").playerStartHpPct).toBeCloseTo(0.6, 10);
  });

  it("可观察后果：同一场按 0.5 必败、按 1.0 必胜，实际战报必须落在 0.5 那一侧", () => {
    equipSome(5, 9);
    const st: SecretRealmState = {
      ...baseState("sr_xuanyuan"),
      foe: secretLayerFoe(baseState("sr_xuanyuan"), new RandomService(mulberry32(1))).snap,
    };
    const merged = secretFightRules(st);
    const snap = buildPlayerSnap();
    // 手动对照：同样的玩家/敌人/种子，只改开局气血
    const atRule = resolveCombat(snap, st.foe!, new RandomService(mulberry32(1000)), {
      ...merged,
      playerStartHpPct: 0.5,
    });
    const atFull = resolveCombat(snap, st.foe!, new RandomService(mulberry32(1000)), {
      ...merged,
      playerStartHpPct: 1,
    });
    expect(atRule.win, "夹具失效：按规则 0.5 也赢了，这条就分不出新旧行为").toBe(false);
    expect(atFull.win, "夹具失效：按满血也输了，这条就分不出新旧行为").toBe(true);

    // 实际结算
    usePlayerStore().setSecretRealm(st);
    seed(1000);
    const actual = fightSecretLayer()!;
    expect(actual.win, "实际按满血开战了 —— 本境 0.5 的规则没有落到结算").toBe(atRule.win);
  });

  it("预览与实战读到的是同一份本层规则（同一状态逐字段相等）", () => {
    equipSome(5, 9);
    const st: SecretRealmState = {
      ...baseState("sr_xuanyuan", 0.4),
      foe: secretLayerFoe(baseState("sr_xuanyuan"), new RandomService(mulberry32(3))).snap,
    };
    secretLayerPreview(st);
    const previewRules = last("preview");
    usePlayerStore().setSecretRealm(st);
    seed(7);
    fightSecretLayer();
    const fightRules = last("fight");
    expect(fightRules, "预览与实战各读一份规则 —— 两本账").toEqual(previewRules);
  });

  it("守卫：没有本境开局规则的秘境仍以携带气血为准（不把上限规则误加给所有境）", () => {
    equipSome(5, 5);
    const st: SecretRealmState = {
      ...baseState("sr_kurong", 0.3),
      foe: secretLayerFoe(baseState("sr_kurong"), new RandomService(mulberry32(5))).snap,
    };
    expect(secretFightRules(st).playerStartHpPct, "枯荣古境不该凭空多出开局气血上限").toBe(1);
    seed(11);
    usePlayerStore().setSecretRealm(st);
    fightSecretLayer();
    expect(last("fight").playerStartHpPct, "没有上限时 carried=0.3 应原样进入结算").toBeCloseTo(
      0.3,
      10,
    );
  });

  it("界面「本境之则」与本境 rules 同源：两处上界都写着气血开战", () => {
    for (const id of ["sr_xuanyuan", "sr_daoyuan"]) {
      const def = SECRET_REALMS.find((d) => d.id === id)!;
      expect(gateRuleSummary(def.rules), `${def.name} 的界面规则没写出开局气血`).toMatch(
        /以 \d+% 气血开战/,
      );
    }
  });

  it("两层不许各写一份装配：源码里只有 layerRules(state) 一处把上限与 carried 取 min", () => {
    const src = readFileSync(resolve(__dirname, "../secretRealm.ts"), "utf8");
    // 注释里会引用旧写法解释缺陷；判据只看代码，不看注释（AGENTS 的 docs-check 同口径）
    const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(code.match(/const rules = layerRules\(state\);/g)?.length ?? 0).toBe(2);
    expect(code, "旧的覆盖写法复活了 —— 本境规则会再次被 carried=1 盖掉").not.toContain(
      "playerStartHpPct: state.carriedHpPct",
    );
    expect(code).toContain("Math.min(merged.playerStartHpPct ?? 1, state.carriedHpPct)");
  });
});
