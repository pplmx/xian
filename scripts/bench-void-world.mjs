/* oxlint-disable no-console -- 基准脚本的产出就是给人看的读数 */
/**
 * 虚界重掷基准 —— 同机、同历史、同一批种子，比较实时审计与预计算池。
 *
 * 用法(仓库根):
 *   bun run bench:void-world
 *
 * 口径:
 *   · 两边都先跑一次 defaultHistory() 预热，不算首次构建历史的成本；
 *   · 每个种子重复 5 次，取中位数；baseline 的 null 结果也计入耗时
 *     （线上掷不出世界时同样要等满 40 个候选才退款）。
 *   · 结果受机器负载影响，报告里必须同时写机器与日期。
 */
import { performance } from "node:perf_hooks";
import { defaultHistory, generateApprovedWorld } from "../src/core/worldGen.ts";
import { generatePooledWorld } from "../src/core/voidWorldFast.ts";

const SEEDS = [111111, 222222, 333333, 444444, 555555];
const REPS = 5;

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function run(label, fn) {
  const history = defaultHistory();
  const medians = [];
  for (const seed of SEEDS) {
    const times = [];
    for (let r = 0; r < REPS; r += 1) {
      const t = performance.now();
      fn(seed, history);
      times.push(performance.now() - t);
    }
    const m = median(times);
    medians.push(m);
    console.log(
      `  ${label} seed=${seed}: ${m.toFixed(2)}ms (${times.map((x) => x.toFixed(1)).join(" / ")})`,
    );
  }
  return medians;
}

console.log(
  `虚界重掷基准 · ${new Date().toISOString()} · ${SEEDS.length} 种子 × ${REPS} 次，取中位`,
);
const baseline = run("baseline", (seed, history) => generateApprovedWorld(seed, 40, history));
const pooled = run("pooled  ", (seed, history) => generatePooledWorld(seed, history));
const baselineMed = median(baseline);
const pooledMed = median(pooled);
console.log(
  `中位: baseline ${baselineMed.toFixed(2)}ms · pooled ${pooledMed.toFixed(2)}ms · 提速 ${(baselineMed / pooledMed).toFixed(1)}x`,
);
