/**
 * 历世与转世 · 三条没有分母的功业也要能满，道果与灵根交割要守信用。
 *
 * ## 历史缺陷（commit 42ccdb86）
 *
 * 「此世功业」八条里，敌手 / 器谱 / 破界三条的 `full` 写死成 `false` ——
 * 理由是「没有总数的可靠口径，编一个分母比不报更糟」。前半句对，后半句错：
 * 「不报比例」不等于「永远不算达成」。玩家把三样都做到，汇总仍停在 5/8。
 * 修法改成按「这件事发生过没有」判（`> 0`）。
 *
 * 旧实现下 `enemiesKnown > 0` 时 `full` 仍是 `false`，本属性当场红。
 *
 * 另两个属性是**不变量守卫**（对应 5f5a5a4c / c80e0048 两条死代码与出口审计）：
 * 转世必须用预览过的那枚灵根，道果花费必须原子。
 */
import { describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { usePlayerStore } from "@/stores/player";
import { useGameStore } from "@/stores/game";
import { useUiStore } from "@/stores/ui";
import { apexDeeds, apexDeedSummary, type ApexDeedInput } from "@/core/apexDeeds";
import { confirmReincarnation, prepareReincarnation } from "@/core/reincarnation";
import { assertProperty, int } from "@/test/propertyHarness";

const DEED_IDS = ["trial", "milestone", "world", "mark", "gongfa", "enemy", "blueprint", "clear"];

describe("此世功业 · 八条都要能满", () => {
  it("随机功业读数：full 由各自来源判定（旧实现：三条恒 false）", () => {
    expect(() =>
      assertProperty<ApexDeedInput>({
        name: "apexDeeds 每条都有可判定的达成条件",
        runs: 40,
        gen: (rng) => ({
          trialsCleared: int(rng, 0, 25),
          trialsTotal: int(rng, 1, 20),
          marks: int(rng, 0, 70),
          marksCap: int(rng, 1, 60),
          worldsCrossed: int(rng, 0, 5),
          worldsTotal: int(rng, 1, 4),
          gongfaLearned: int(rng, 0, 100),
          gongfaTotal: int(rng, 1, 92),
          enemiesKnown: int(rng, 0, 5),
          blueprintsMastered: int(rng, 0, 5),
          worldClears: int(rng, 0, 5),
          milestonesDone: int(rng, 0, 16),
          milestonesTotal: int(rng, 1, 14),
        }),
        check: (input) => {
          const deeds = apexDeeds(input);
          if (deeds.length !== 8) return `功业条数应为 8，实际 ${deeds.length}`;
          if (new Set(deeds.map((d) => d.id)).size !== deeds.length) {
            return "功业 id 有重复 —— 汇总会把同一条数两次";
          }
          const expected: Record<string, boolean> = {
            trial: input.trialsCleared >= input.trialsTotal,
            milestone: input.milestonesDone >= input.milestonesTotal,
            world: input.worldsCrossed >= input.worldsTotal,
            mark: input.marks >= input.marksCap,
            gongfa: input.gongfaLearned >= input.gongfaTotal,
            enemy: input.enemiesKnown > 0,
            blueprint: input.blueprintsMastered > 0,
            clear: input.worldClears > 0,
          };
          for (const deed of deeds) {
            if (DEED_IDS.indexOf(deed.id) < 0) return `出现了未登记的功业 id「${deed.id}」`;
            if (deed.full !== expected[deed.id]) {
              return (
                `功业「${deed.label}」（${deed.id}）full=${deed.full}，` +
                `按来源应为 ${expected[deed.id]} —— 这一条玩家做到了却不给算达成`
              );
            }
          }
          const summary = apexDeedSummary(deeds);
          const done = deeds.filter((d) => d.full).length;
          if (summary.done !== done || summary.total !== 8) {
            return `汇总读 ${summary.done}/${summary.total}，而逐条数出来是 ${done}/8`;
          }
          return null;
        },
      }),
    ).not.toThrow();
  });
});

describe("转世与道果 · 交割守信用（守卫）", () => {
  it("道果花费原子：够则精确扣，不够则一分不动", () => {
    let sawSuccess = false;
    let sawFailure = false;
    expect(() =>
      assertProperty<{ balance: number; spend: number }>({
        name: "spendDaoFruit 余额原子",
        runs: 60,
        gen: (rng) => ({ balance: int(rng, 0, 100), spend: int(rng, 0, 120) }),
        check: ({ balance, spend }) => {
          setActivePinia(createPinia());
          const player = usePlayerStore();
          if (balance > 0) player.addDaoFruit(balance);
          const before = player.reincarnation.daoFruit;
          if (before !== balance) return `夹具没把余额摆成 ${balance}，实际 ${before}`;
          const ok = player.spendDaoFruit(spend);
          const after = player.reincarnation.daoFruit;
          const shouldSucceed = spend > 0 && balance >= spend;
          if (ok !== shouldSucceed) {
            return `余额 ${balance} 花 ${spend} 应${shouldSucceed ? "成功" : "失败"}，实际 ${ok}`;
          }
          if (shouldSucceed) {
            sawSuccess = true;
            if (after !== balance - spend) return `应剩 ${balance - spend}，实际 ${after}`;
          } else {
            sawFailure = true;
            if (after !== balance) return `花费失败却动了余额：${balance} → ${after}`;
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawSuccess, "随机输入里没有一次成功花费 —— 这条判据会空转").toBe(true);
    expect(sawFailure, "随机输入里没有一次失败花费 —— 失败路径没被走过").toBe(true);
  });

  it("确认转世用的是第二程预览过的那枚灵根（对应死兜底修复 5f5a5a4c）", () => {
    expect(() =>
      assertProperty<{ major: number }>({
        name: "confirmReincarnation 所见即所得",
        runs: 4,
        gen: (rng) => ({ major: int(rng, 2, 20) }),
        check: ({ major }) => {
          setActivePinia(createPinia());
          useGameStore().markStarted();
          useUiStore();
          const player = usePlayerStore();
          player.initCharacter("转世探针", { roots: [] } as never);
          while (player.major < major) player.advanceRealm();
          player.addDaoFruit(10);
          const view = prepareReincarnation();
          const preview = JSON.parse(JSON.stringify(view.nextLinggen)) as typeof player.linggen;
          const talent = view.talentChoices[0] ?? null;
          const theme = view.themeChoices[0] ?? null;
          confirmReincarnation(talent, theme);
          const actual = player.linggen;
          if (!actual) return "确认转世后没有灵根 —— 下一世无法开局";
          if (JSON.stringify(actual) !== JSON.stringify(preview)) {
            return (
              "确认转世后拿到的灵根与第二程预览不同 —— " +
              "玩家会被塞一枚没预告过的灵根（旧实现的 `?? rollLinggen` 死兜底正是这个后果）"
            );
          }
          if (player.reincarnation.count !== 1) {
            return `转世计数应为 1，实际 ${player.reincarnation.count}`;
          }
          return null;
        },
      }),
    ).not.toThrow();
  });
});
