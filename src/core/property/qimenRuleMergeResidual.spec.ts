/**
 * 奇门八门 · 后合并的 `perRounds` 整份覆盖，不是先者赢（F24 属性化）
 *
 * ## 为什么把固定样例改写成属性
 *
 * 反例搜猎的最小组合是「长生道 + 休门」：全仓只有这两处产出 `perRounds`，
 * 而 `chainRules` 的顺序是 `道途 → 世界 → 契约 → 门 → 节点`。旧实现
 * `a.perRounds ?? b.perRounds` 让先合并的长生道赢，休门唯一的规则被整份吞掉。
 *
 * 本文件把「链里的规则」当随机输入：长度、顺序、每份节奏的四个数都随机；
 * 另用真实 `expeditionRules` 在随机世界 / 契约上核对「择门确实压过道途」。
 * 不再只测长生道 + 休门那一格。
 *
 * ## 旧实现为什么红
 *
 * - 纯函数属性：链里至少两份规则带 `perRounds`，旧 `mergeRules` 返回第一份，
 *   属性要求返回最后一份。
 * - 产品路径属性：`daoPath = longevity`、`gateId = xiu`，旧 `expeditionRules`
 *   的 `perRounds` 等于长生道那份，属性要求等于休门那份。
 */
import { describe, expect, it } from "vite-plus/test";
import type { CombatRules, WorldRunState } from "@/types";
import { resetPinia } from "@/test/specKit";
import { CELESTIAL_WORLDS, DAO_PATHS, celestialWorldDef } from "@/data/endgame";
import { GATES, gateDef } from "@/data/qimen";
import { PACTS } from "@/data/pacts";
import { useEndgameStore } from "@/stores/endgame";
import { mergeRules } from "@/core/gauntlet";
import { expeditionRules } from "@/core/expedition";
import { assertProperty, int, pick } from "@/test/propertyHarness";

const LONGEVITY = DAO_PATHS.find((d) => d.id === "longevity")!;
const XIU = gateDef("xiu")!;
const LONGEVITY_PER_ROUNDS = LONGEVITY.rules!.perRounds!;
const XIU_PER_ROUNDS = XIU.rules.perRounds!;

function randomPerRounds(rng: () => number): NonNullable<CombatRules["perRounds"]> {
  return {
    interval: int(rng, 1, 10),
    playerHealPct: int(rng, 0, 20) / 100,
    playerShieldPct: int(rng, 0, 20) / 100,
    enemyAtkGrowth: int(rng, 0, 20) / 100,
  };
}

interface MergeCase {
  chain: CombatRules[];
}

describe("奇门 · perRounds 的归并优先级", () => {
  it("F24 · 任意长度/顺序的规则链：后合并的 perRounds 整份覆盖先前的", () => {
    expect(() =>
      assertProperty<MergeCase>({
        name: "mergeRules perRounds 后合并者覆盖",
        seed: 0x24f24,
        runs: 48,
        gen: (rng) => {
          const length = int(rng, 2, 4);
          const chain: CombatRules[] = [];
          for (let i = 0; i < length; i += 1) {
            /*
             * 每一份都带 perRounds —— 旧实现在第一份与第二份之间就会分叉；
             * 另混入可叠加字段，确保走的不是 `mergeRules` 的「单侧为空」早退。
             */
            chain.push({
              perRounds: randomPerRounds(rng),
              playerAtkMult: int(rng, 50, 200) / 100,
              ...(rng() < 0.5 ? { maxRounds: int(rng, 5, 30) } : {}),
            });
          }
          return { chain };
        },
        shrink: (input, stillFails) => {
          const out: MergeCase[] = [];
          if (input.chain.length > 2) {
            out.push({ chain: input.chain.slice(0, -1) });
            out.push({ chain: input.chain.slice(1) });
          }
          return out.filter((candidate) => stillFails(candidate));
        },
        check: ({ chain }) => {
          let merged: CombatRules | undefined;
          for (const rules of chain) merged = mergeRules(merged, rules);
          const last = chain[chain.length - 1]!.perRounds!;
          const first = chain[0]!.perRounds!;
          if (JSON.stringify(merged?.perRounds) === JSON.stringify(first)) {
            return (
              `链尾那份节奏 ${JSON.stringify(last)} 被链首 ${JSON.stringify(first)} 整份覆盖了 —— ` +
              `玩家对本趟的显式选择（门 / 节点）没有压过道途的常驻节奏`
            );
          }
          if (JSON.stringify(merged?.perRounds) !== JSON.stringify(last)) {
            return (
              `归并后的节奏是 ${JSON.stringify(merged?.perRounds)}，` +
              `而链尾应是 ${JSON.stringify(last)}`
            );
          }
          return null;
        },
      }),
    ).not.toThrow();
  });

  it("F24 · 真实产品路径：长生道 + 休门时 `expeditionRules` 交出休门那份节奏", () => {
    let compared = 0;
    expect(() =>
      assertProperty<{ worldId: string; pactId: string | null }>({
        name: "expeditionRules 门压过道途的 perRounds",
        seed: 0x24b24,
        runs: 20,
        gen: (rng) => ({
          worldId: pick(rng, CELESTIAL_WORLDS).id,
          pactId: rng() < 0.5 ? null : pick(rng, PACTS).id,
        }),
        check: ({ worldId, pactId }) => {
          resetPinia();
          useEndgameStore().daoPath = "longevity";
          const world = celestialWorldDef(worldId);
          if (!world) return `世界 ${worldId} 不在数据表里`;
          const run = { worldId, pactId, gateId: "xiu" } as WorldRunState;
          const rules = expeditionRules(world, run);
          compared += 1;
          if (JSON.stringify(rules?.perRounds) === JSON.stringify(LONGEVITY_PER_ROUNDS)) {
            return (
              `${world.name} / ${pactId ?? "无契约"}：休门的 ${JSON.stringify(XIU_PER_ROUNDS)} ` +
              `被长生道 ${JSON.stringify(LONGEVITY_PER_ROUNDS)} 整份吞掉 —— 择门等于没择`
            );
          }
          if (JSON.stringify(rules?.perRounds) !== JSON.stringify(XIU_PER_ROUNDS)) {
            return (
              `${world.name} / ${pactId ?? "无契约"}：合并后的节奏是 ` +
              `${JSON.stringify(rules?.perRounds)}，应取休门那份 ${JSON.stringify(XIU_PER_ROUNDS)}`
            );
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(compared, "一格都没比 —— 这条判据会空转").toBe(20);
    expect(
      XIU_PER_ROUNDS.interval,
      "休门与长生道的节奏不应恰好相同 —— 否则属性分不出输赢",
    ).not.toBe(LONGEVITY_PER_ROUNDS.interval);
    expect(GATES.some((g) => g.id === "xiu")).toBe(true);
  });
});
