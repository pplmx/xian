/**
 * 天道契约写下的规则必须真的改点什么。
 *
 * ## 历史缺陷（commit 86a30bc7 / db1c5bf2）
 *
 * - 断源契写 `rules: { shieldCapRatio: 0.5 }`，而 `core/combat` 的兜底恰好是
 *   `?? SHIELD_CAP_RATIO`（也是 0.5）—— 签与不签合并出来的规则完全相等。
 *   业务探针实测 9 世界 × 6 构筑共 30 组，逐场战报差异 0/30，而界面按 1.8 倍道源报价。
 * - 另外四份契写着 `rules: {}`。`{}` 是「有一份战斗规则，只是它什么都不改」，
 *   与「这一份不动战斗」在语义上是两回事；它让「每一份契都是纯逆境」的判据
 *   对这四份恒真，从来没有真正检查过。
 *
 * 修复后：有 `rules` 的契必须至少改掉一个战斗参数（或并入非零词条）；
 * 不动战斗的契直接不写 `rules`。本属性按语义比较「合并后是否等于兜底」，
 * 不按对象是否为空文来判 —— 旧实现两种形态都红。
 */
import { expect, describe, it } from "vite-plus/test";
import type { CombatRules } from "@/types";
import { PACTS } from "@/data/pacts";
import { MAX_COMBAT_ROUNDS, SHIELD_CAP_RATIO } from "@/data/constants";
import { assertProperty } from "@/test/propertyHarness";

/** 战斗引擎在没有规则时用的兜底值 —— 与 core/combat 的 `??` 同源 */
const DEFAULTS: Record<string, number> = {
  maxRounds: MAX_COMBAT_ROUNDS,
  playerAtkMult: 1,
  enemyAtkMult: 1,
  enemyHpMult: 1,
  healMult: 1,
  shieldCapRatio: SHIELD_CAP_RATIO,
  playerStartHpPct: 1,
};

/** 把一份规则折成「实际会生效的参数」；extraMods 里非零词条也算改了一条 */
function effective(rules: CombatRules): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, fallback] of Object.entries(DEFAULTS)) {
    const raw = (rules as Record<string, unknown>)[key];
    out[key] = typeof raw === "number" ? raw : fallback;
  }
  for (const side of ["playerExtraMods", "enemyExtraMods"] as const) {
    const mods = rules[side];
    if (!mods) continue;
    for (const [key, value] of Object.entries(mods)) {
      if (typeof value === "number" && value !== 0) out[`${side}.${key}`] = value;
    }
  }
  const perRounds = rules.perRounds;
  if (perRounds) {
    for (const [key, value] of Object.entries(perRounds)) {
      if (typeof value === "number" && value !== 0) out[`perRounds.${key}`] = value;
    }
  }
  return out;
}

function changesAnyRule(rules: CombatRules): boolean {
  const eff = effective(rules);
  for (const [key, fallback] of Object.entries(DEFAULTS)) {
    if (eff[key] !== fallback) return true;
  }
  return Object.keys(eff).some((key) => key.includes("."));
}

describe("天道契约 · 有规则就必须改一条规则", () => {
  it("每份带 rules 的契都至少改动一个战斗参数（旧实现：断源契 0.5 等于兜底、四份空对象）", () => {
    expect(() =>
      assertProperty<{ pactIds: string[] }>({
        name: "契约的 rules 必须真的改点什么",
        runs: 20,
        gen: () => ({ pactIds: PACTS.map((p) => p.id) }),
        check: ({ pactIds }) => {
          const pacts = PACTS.filter((p) => pactIds.includes(p.id));
          const withRules = pacts.filter((p) => p.rules !== undefined);
          if (withRules.length < 5) {
            return `只量到 ${withRules.length} 份带规则的契 —— 判据空转`;
          }
          const empty: string[] = [];
          for (const pact of withRules) {
            if (!changesAnyRule(pact.rules!)) {
              empty.push(
                `${pact.name}（rules=${JSON.stringify(pact.rules)}，sourceMult=${pact.sourceMult}）`,
              );
            }
          }
          return empty.length
            ? "这些契写了规则却一个字都不改战局，玩家却按倍率付道源：" + empty.join("、")
            : null;
        },
      }),
    ).not.toThrow();
    // 防空转：契约表本身得在
    expect(PACTS.length, "契约表为空 —— 判据在空转").toBeGreaterThan(5);
  });
});
