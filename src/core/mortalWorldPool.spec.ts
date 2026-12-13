/**
 * 凡界预计算池的复算与快路径契约。
 *
 * 池子把「六构筑 × 八局 × 整条地界链」的审计搬到离线,必须回答:
 *   ① 每条种子今天重跑审计仍然过三门(平衡改动会让缓存过期);
 *   ② 快路径仍走历史相关的四门,且同一批历史下能取到过门世界;
 *   ③ 池子覆盖五种资源偏向 —— 否则历史偏向过滤会把快路径筛空、频繁回退。
 */
import { describe, expect, it } from "vite-plus/test";
import { BIAS_POOL } from "./mortalBias";
import { generateGatedSeries } from "./mortalGate";
import { auditMortalWorld, generateMortalWorld } from "./mortalWorldGen";
import { generatePooledMortal } from "./mortalWorldFast";
import { MORTAL_WORLD_SEEDS } from "@/data/mortalWorldSeeds";

const RUNS = 8;
const STAGES = [0, 3];
const HISTORY = generateGatedSeries(5).map((g) => g.report.world);
const RECENT_BIASES = HISTORY.map((w) => w.bias).slice(-3);

function stageOf(limit: number): number | undefined {
  return limit === 0 ? undefined : limit;
}

describe("凡界预计算种子池", () => {
  it("池子覆盖两种段数上限与五种资源偏向", () => {
    for (const stage of STAGES) {
      const entries = MORTAL_WORLD_SEEDS.filter((e) => e[1] === stage);
      expect(entries.length, `stage=${stage} 条目太少`).toBeGreaterThanOrEqual(5);
      const biases = entries.map((e) => generateMortalWorld(e[0], stageOf(stage)).bias);
      expect(new Set(biases).size, `stage=${stage} 的资源偏向覆盖不全`).toBe(BIAS_POOL.length);
    }
  });

  it("每一条种子今天重跑审计仍然过三门,摘要与池中记录一致", { timeout: 30000 }, () => {
    for (const entry of MORTAL_WORLD_SEEDS) {
      const stage = stageOf(entry[1]);
      const world = generateMortalWorld(entry[0], stage);
      if (stage !== undefined) expect(world.chain.length).toBe(stage);
      const audit = auditMortalWorld(world, RUNS);
      const fights = RUNS * world.chain.length;
      expect(audit.viable, `种子 ${entry[0]} 的 viable 摘要过期`).toBe(entry[2]);
      expect(audit.top, `种子 ${entry[0]} 的 top 摘要过期`).toBe(entry[3] / fights);
      expect(audit.rates[1]!.rate, `种子 ${entry[0]} 的次优摘要过期`).toBe(entry[4] / fights);
      expect(audit.bossFits, `种子 ${entry[0]} 的首领生态摘要过期`).toBe(entry[5] === 1);
      expect(
        audit.viable >= 3 && audit.top <= 0.97 && audit.bossFits,
        `种子 ${entry[0]} 已不过三门`,
      ).toBe(true);
    }
  });

  it("快路径在真实五世历史下,常规与断径都能取到过门世界", () => {
    for (const stage of STAGES) {
      for (const seed of [1, 7919, 999983, 123456789]) {
        const got = generatePooledMortal(seed, HISTORY, RECENT_BIASES, stageOf(stage));
        expect(got, `stage=${stage} seed=${seed} 池子被筛空`).not.toBeNull();
        expect(got!.report.passed, `stage=${stage} seed=${seed} 未过四门`).toBe(true);
        if (stage !== 0) expect(got!.report.world.chain.length).toBe(stage);
      }
    }
  });

  it("同种子同历史可复现", () => {
    const a = generatePooledMortal(424242, HISTORY, RECENT_BIASES, 3);
    const b = generatePooledMortal(424242, HISTORY, RECENT_BIASES, 3);
    expect(a?.report.world.seed).toBe(b?.report.world.seed);
    expect(a?.report.world.chain.map((p) => p.fromId)).toEqual(
      b?.report.world.chain.map((p) => p.fromId),
    );
  });

  it("未知段数上限与空池返回 null,由调用方回退实时生成", () => {
    expect(generatePooledMortal(1, HISTORY, RECENT_BIASES, 5)).toBeNull();
    expect(generatePooledMortal(1, HISTORY, RECENT_BIASES, 3, [])).toBeNull();
  });

  it("坏种子(NaN / Infinity)不抛异常", () => {
    for (const seed of [Number.NaN, Number.POSITIVE_INFINITY, -7919]) {
      const got = generatePooledMortal(seed, HISTORY, RECENT_BIASES, 3);
      expect(got, `seed=${String(seed)} 取不到世界`).not.toBeNull();
    }
  });
});
