/**
 * 天界试炼 · 首通才发道源，重复通关只刷纪录。
 *
 * ## 历史缺陷（commit f830ee85）
 *
 * `challengeTrial` 原先**每次**通关都发 `rewardDaoSource`，而入场只扣
 * `entryCost`：净赚 `reward - entryCost`（例如 52 - 15 = +37 道源），
 * 与「今日天道」的每日限领口径不一致 —— 每次通关都净赚一笔不可再生资源。
 * 修复改为只有 `clears === 0` 时发赏，之后只 `recordTrial` 刷最少回合纪录。
 *
 * 旧实现下第二次通关的净变化是 `+reward-entryCost > -entryCost`；
 * 本属性要求第二次只扣入场费，旧实现当场红。
 *
 * 第二个属性是**不变量守卫**：试炼预览与真打必须同一套输入、同一个种子，
 * 否则玩家按预览押下 15 道源后，读到的战报与预览对不上。
 */
import { describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { usePlayerStore } from "@/stores/player";
import { useEndgameStore } from "@/stores/endgame";
import { useGameStore } from "@/stores/game";
import { TRIALS, trialDef } from "@/data/endgame";
import { challengeTrial, currentDaoRules } from "@/core/endgameService";
import { forecastTrial } from "@/core/trialForecast";
import { buildPlayerSnap } from "@/core/playerSnap";
import { mergeRules } from "@/core/gauntlet";
import { assertProperty, pick } from "@/test/propertyHarness";

/**
 * 实测「大乘/道祖裸装」可破的六门 —— 写成常数而不是每次现算，
 * 是为了让属性输入可复现；若平衡改动让其中一门不再可破，下面的净变化断言会先红。
 */
const CLEARABLE_TRIALS = [
  "zhaoying",
  "jinglei",
  "zhuifeng",
  "juejing",
  "xiaomo",
  "chengxin",
] as const;

function celestialPlayer(): void {
  setActivePinia(createPinia());
  useGameStore().markStarted();
  const player = usePlayerStore();
  player.initCharacter("试炼探针", { roots: [] } as never);
  while (player.major < 20) player.advanceRealm();
  const endgame = useEndgameStore();
  endgame.chooseDao("sword");
  endgame.addDaoSource(10_000);
}

describe("天界试炼 · 首通才发道源", () => {
  it("同一门连破两次：第二次只扣入场费（旧实现：每次再发一份赏）", () => {
    expect(() =>
      assertProperty<{ trialId: string }>({
        name: "challengeTrial 重复通关不重复发赏",
        runs: 6,
        gen: (rng) => ({ trialId: pick(rng, CLEARABLE_TRIALS) }),
        check: ({ trialId }) => {
          celestialPlayer();
          const endgame = useEndgameStore();
          const trial = trialDef(trialId);
          if (!trial) return `找不到试炼「${trialId}」—— 夹具与数据脱节`;

          const before = endgame.daoSource;
          const first = challengeTrial(trialId);
          if (!first) return `「${trial.name}」第一次挑战直接返回 null —— 夹具失效`;
          if (!first.report.cleared) {
            return (
              `夹具失效：「${trial.name}」在道祖裸装下不再可破` +
              `（止步第 ${first.report.fightsWon + 1} 战）—— 换一门可破的试炼`
            );
          }
          const afterFirst = endgame.daoSource;
          if (first.rewardDaoSource !== trial.rewardDaoSource) {
            return (
              `首破应发 ${trial.rewardDaoSource} 道源，实际 ${first.rewardDaoSource} —— ` +
              "首次通关的赏格与数据不同源"
            );
          }
          if (afterFirst - before !== trial.rewardDaoSource - trial.entryCost) {
            return (
              `首破净变化应为 ${trial.rewardDaoSource - trial.entryCost}，` +
              `实际 ${afterFirst - before} —— 入场费或赏格有一边没走同一条账`
            );
          }

          const mid = afterFirst;
          const second = challengeTrial(trialId);
          if (!second) return `「${trial.name}」第二次挑战返回 null`;
          if (!second.report.cleared) {
            return `「${trial.name}」第二次没有破 —— 同一输入下重打结果不该漂`;
          }
          const afterSecond = endgame.daoSource;
          if (second.rewardDaoSource !== 0) {
            return (
              `「${trial.name}」已经破过，第二次通关仍报了 ${second.rewardDaoSource} 道源赏 —— ` +
              "旧实现正是每次 clear 都发，复刷净赚"
            );
          }
          if (afterSecond - mid !== -trial.entryCost) {
            return (
              `第二次通关净变化应为 -${trial.entryCost}（只扣入场费），` +
              `实际 ${afterSecond - mid} —— 重复通关仍在发赏`
            );
          }
          const clears = endgame.trialRecords[trialId]?.clears ?? 0;
          if (clears !== 2) return `两次通关后 clears 应为 2，实际 ${clears}`;
          return null;
        },
      }),
    ).not.toThrow();
  });

  it("试炼预览与真打逐位相同（守卫：预览不是估算，是同一场）", () => {
    expect(() =>
      assertProperty<{ trialId: string }>({
        name: "forecastTrial 与 challengeTrial 同源",
        runs: 8,
        gen: (rng) => ({
          trialId: pick(
            rng,
            TRIALS.map((t) => t.id),
          ),
        }),
        check: ({ trialId }) => {
          celestialPlayer();
          const player = usePlayerStore();
          const endgame = useEndgameStore();
          const trial = trialDef(trialId);
          if (!trial) return `找不到试炼「${trialId}」`;
          const stats = player.celestialStats;
          const forecast = forecastTrial({
            trialId,
            playerSnap: buildPlayerSnap(true),
            ref: { attack: stats.attack, defense: stats.defense, maxHp: stats.maxHp },
            mods: stats.mods,
            playerMajor: player.major,
            daoPath: endgame.daoPath,
            rules: mergeRules(currentDaoRules(), trial.rules),
            alreadyCleared: false,
          });
          if (!forecast) return `试炼「${trialId}」没有预览结果 —— 这一册的「打不打得过」是空的`;
          const actual = challengeTrial(trialId);
          if (!actual) return `试炼「${trialId}」真打返回 null`;
          if (actual.report.cleared !== forecast.cleared) {
            return (
              `预览说${forecast.cleared ? "可破" : "破不了"}，真打却` +
              `${actual.report.cleared ? "破了" : "没破"} —— 两处不是同一场`
            );
          }
          if (actual.report.fightsWon !== forecast.fightsWon) {
            return `预览赢了 ${forecast.fightsWon} 场，真打赢了 ${actual.report.fightsWon} 场`;
          }
          if (actual.report.totalRounds !== forecast.totalRounds) {
            return `预览 ${forecast.totalRounds} 回合，真打 ${actual.report.totalRounds} 回合`;
          }
          const wantReward = forecast.cleared ? trial.rewardDaoSource : 0;
          if (actual.rewardDaoSource !== wantReward) {
            return `预览首破赏 ${forecast.firstClearReward}，真打发了 ${actual.rewardDaoSource}`;
          }
          return null;
        },
      }),
    ).not.toThrow();
  });
});
