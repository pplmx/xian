/* oxlint-disable no-console -- 基准脚本的产出就是给人看的读数 */
/**
 * 凡界换界基准 —— 同一批历史/偏向下比较实时逐候选审计与预计算池。
 *
 * 用法(仓库根):
 *   bun run bench:mortal-world
 *
 * 口径:
 *   · 历史用 `generateGatedSeries(5)` 造五世,偏向取最近三世;两边同一份;
 *   · 每个种子重复 3 次取中位;null 结果也计入耗时(线上掷不出时同样等满候选);
 *   · 常规段数与断径契 3 段各量一遍。
 */
import { performance } from "node:perf_hooks";
import { generateGatedMortal, generateGatedSeries } from "../src/core/mortalGate.ts";
import { generatePooledMortal } from "../src/core/mortalWorldFast.ts";

const SEEDS = [111111, 222222, 333333, 444444, 555555, 666666, 777777, 888888, 999999];
const REPS = 3;
const series = generateGatedSeries(5).map((g) => g.report.world);
const recentBiases = series.map((w) => w.bias).slice(-3);
console.log(`历史 ${series.length} 世;偏向 ${recentBiases.join("、")}`);

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function run(label, stageLimit, fn) {
  const times = [];
  for (const seed of SEEDS) {
    const reps = [];
    for (let r = 0; r < REPS; r += 1) {
      const t = performance.now();
      fn(seed, stageLimit);
      reps.push(performance.now() - t);
    }
    times.push(median(reps));
  }
  const m = median(times);
  console.log(`  ${label} stage=${stageLimit ?? "常规"}: ${m.toFixed(2)}ms 中位`);
  return m;
}

for (const stageLimit of [undefined, 3]) {
  console.log(`\n—— ${stageLimit === undefined ? "常规" : `断径 ${stageLimit} 段`} ——`);
  const baseline = run("baseline", stageLimit, (seed, stage) =>
    generateGatedMortal(seed, series, 200, 8, recentBiases, stage),
  );
  const pooled = run("pooled  ", stageLimit, (seed, stage) =>
    generatePooledMortal(seed, series, recentBiases, stage),
  );
  console.log(`  提速 ${(baseline / pooled).toFixed(1)}x`);
}
