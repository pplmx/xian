/**
 * 战后分析给出的流派方向必须真实存在。
 *
 * ## 历史缺陷（commit 51c89511）
 *
 * `AnalysisFinding.styleHints` 曾声明成 `string[]`，于是胜局归因里七处
 * `styleHints: ["lianji", "cangfeng"]` 一路编译通过 —— **cangfeng（藏锋）从来不是
 * 六个流派之一**。它没炸只靠一个巧合：胜局 `directions` 恒为 `[]`，没人消费。
 * 一旦有人让胜局也给方向，`BUILD_STYLES.find(...)!.name` 就会在 undefined 上抛错。
 *
 * 修复把类型收窄成 `BuildStyleId`、胜局不再填 hints、运行期改为找不到就跳过。
 * 本属性用随机难度的战斗生成战报：任意一条 finding 的 hint 都必须能落到真实流派上。
 * 旧实现里胜局归因会带出 `cangfeng`，当场红。
 */
import { expect, describe, it } from "vite-plus/test";
import type { CombatantSnap } from "@/types";
import { gn } from "@/utils/gnum";
import { mulberry32, RandomService } from "@/utils/random";
import { resolveCombat } from "../combat";
import { analyzeBattle } from "../battleAnalysis";
import { BUILD_STYLES } from "../buildDetect";
import { assertProperty, float, int } from "@/test/propertyHarness";

const STYLE_IDS = new Set(BUILD_STYLES.map((s) => s.id));

function snap(partial: Partial<CombatantSnap> & Pick<CombatantSnap, "isPlayer">): CombatantSnap {
  return {
    name: partial.isPlayer ? "试炼道人" : "试炼傀影",
    icon: "user",
    attack: gn(30),
    defense: gn(15),
    maxHp: gn(400),
    speed: 1,
    mods: {},
    skills: [],
    ...partial,
  };
}

interface Batch {
  playerPower: number;
  enemyPower: number;
  seed: number;
}

describe("战后分析 · 方向提示必须指向真实流派", () => {
  it("任意战报里的每个 styleHint 都能在 BUILD_STYLES 找到（旧实现：cangfeng）", () => {
    expect(() =>
      assertProperty<Batch>({
        name: "战后分析的 styleHints 全部可解析",
        runs: 40,
        gen: (rng) => ({
          playerPower: float(rng, 0.2, 2.2),
          enemyPower: float(rng, 0.3, 2.4),
          seed: int(rng, 1, 2 ** 31 - 1),
        }),
        check: ({ playerPower, enemyPower, seed }) => {
          const hints: { id: string; text: string }[] = [];
          let battles = 0;
          let defeats = 0;
          /*
           * 一批里放六场：两场固定极端（必胜速杀 / 必败且高落空率），
           * 四场按随机强度。固定场保证「胜局归因」与「败局归因」都真的被量到，
           * 否则随机强度全落在同一侧时，这条判据会静默空转。
           */
          const scenes = [
            // 速杀：1~2 回合结束、战后满血 —— 旧实现的胜局归因在这里塞了 cangfeng
            { p: { a: 5000, d: 1000, h: 10000 }, e: { a: 10, d: 1, h: 50, dodge: 0 } },
            // 必败：敌方闪避 90%，玩家出手大量落空 —— 败局归因有 styleHints
            { p: { a: 5, d: 5, h: 50 }, e: { a: 500, d: 100, h: 50000, dodge: 0.9 } },
            ...[0, 1, 2, 3].map((i) => ({
              p: {
                a: 20 * playerPower * (1 + i * 0.15),
                d: 10 * playerPower * (1 + i * 0.15),
                h: 300 * playerPower * (1 + i * 0.15),
              },
              e: {
                a: 25 * enemyPower * (1 + (3 - i) * 0.1),
                d: 12 * enemyPower * (1 + (3 - i) * 0.1),
                h: 420 * enemyPower * (1 + (3 - i) * 0.1),
                dodge: 0,
              },
            })),
          ];
          for (const [i, scene] of scenes.entries()) {
            const player = snap({
              isPlayer: true,
              attack: gn(scene.p.a),
              defense: gn(scene.p.d),
              maxHp: gn(scene.p.h),
            });
            const enemy = snap({
              isPlayer: false,
              attack: gn(scene.e.a),
              defense: gn(scene.e.d),
              maxHp: gn(scene.e.h),
              mods: { dodgeRate: scene.e.dodge },
            });
            const result = resolveCombat(
              player,
              enemy,
              new RandomService(mulberry32((seed + i * 7907) >>> 0)),
            );
            battles += 1;
            if (!result.win) defeats += 1;
            const analysis = analyzeBattle(result, null);
            if (!analysis) continue;
            for (const finding of analysis.findings) {
              const ids = (finding as { styleHints?: readonly string[] }).styleHints ?? [];
              for (const id of ids) hints.push({ id, text: finding.text });
            }
          }

          if (battles === 0) return "一场战斗都没跑起来 —— 判据空转";
          if (hints.length === 0) {
            return `一批 ${battles} 场（败 ${defeats} 场）里没有任何方向提示 —— 判据失去判别力`;
          }
          for (const hint of hints) {
            if (!STYLE_IDS.has(hint.id as (typeof BUILD_STYLES)[number]["id"])) {
              return `方向提示「${hint.id}」不是真实流派（${hint.text}）—— 玩家点进去会读到 undefined`;
            }
          }
          return null;
        },
      }),
    ).not.toThrow();
  });
});
