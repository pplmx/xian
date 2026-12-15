/**
 * 战斗危险因子「在线/离线同源」红线
 *
 * 历史偏差:在线 runBattle 的 dangerFactor 乘了灵兽性格(petEff.dangerMult)
 * 与区域事件(regEventDanger)两项修正,离线 settleOffline 的两处(普通战/boss战)
 * 却只写 `modeDef.dangerMult * (1 + (region.danger - 1) * 0.05)`——
 * 「好战更易走上险路」「谨慎避祸」离线全不兑现,妖潮离线也白过。
 *
 * 判据(HYP-015:同一件事两处算法必漏一处,抽成一个函数):
 *   - 基础危险只认 dangerFactorFor 这一份,在线、离线与选地卡都经
 *     explorationFoeDanger / regionFoeOrigin 取同一份含境界压制的敌势;
 *   - 任何一处不得再内联 `(1 + (region.danger - 1) * 0.05)` 这根原常数。
 *
 * 这四条判据直接读源码对账:函数存在、在线 import、离线 import、再无线内联。
 */
import { describe, expect, it } from "vite-plus/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { dangerFactorFor } from "./exploration";

describe("战斗危险因子 · 同源函数", () => {
  it("纯函数:基础倍率 × 地域差值 × 灵兽性格 × 区域事件,层层相乘", () => {
    // 寻常游历(dangerMult 1)× 青云山(danger 1)× 无灵兽 × 无事件 → 1
    expect(dangerFactorFor(1, 1, 1, 1)).toBe(1);
    // 深入探寻(1.45)× 高危险地域 × 好战灵兽(1.15)× 无事件
    expect(dangerFactorFor(1.45, 3, 1.15, 1)).toBeCloseTo(1.45 * (1 + 2 * 0.05) * 1.15, 10);
    // 妖潮叠加:再乘事件危险倍率
    expect(dangerFactorFor(1.45, 3, 1.15, 1.4)).toBeCloseTo(1.45 * (1 + 2 * 0.05) * 1.15 * 1.4, 10);
  });

  it("全局只有一个实现:探索与离线都取同一份敌势,再无内联常数", () => {
    const exploration = readFileSync(resolve(__dirname, "./exploration.ts"), "utf8");
    const offline = readFileSync(resolve(__dirname, "./offline.ts"), "utf8");
    // 在线定义这一份;离线必须调同一个入口,不能只拿基础 danger 再自己补来源
    expect(exploration).toContain("dangerFactorFor");
    expect(exploration).toContain("explorationFoeDanger");
    expect(offline).toContain("explorationFoeDanger");
    expect(offline).toMatch(
      /makeEnemySnap\(\s*mobDef,\s*region\.tier \+ lifeTrialEnemyTierBonus\(\),\s*dangerFactor,\s*foeOrigin,?\s*\)/,
    );
    // 原内联常数((region.danger - 1) * 0.05)不得再出现在离线结算里
    expect(offline).not.toContain("1 + (region.danger - 1) * 0.05");
  });
});
