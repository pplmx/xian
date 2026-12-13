/* oxlint-disable no-console -- 生成器的产出就是终端里的一份统计 */
/**
 * 凡界种子池生成器 —— 把「六流派 × 八局 × 整条地界链」的可玩性审计搬到离线。
 *
 * 背景:`generateGatedMortal` 每个候选要跑 `auditMortalWorld(world, 8)`(六种构筑、
 * 八局、每局走完整条链),实测单候选 10~15ms;带五世历史时常常要扫几十上百个候选,
 * 转世/断径契换界一次要 0.1~2s。生成器预筛出**不依赖历史**的三门(可行构筑 / 非必胜 /
 * 首领生态)已过的种子,运行时只跑与历史有关的四门新颖度 + 偏向过滤。
 *
 * 用法(仓库根):
 *   bun run build:mortal-pool
 *
 * 每种段数上限(无上限 / 断径 3 段)各收 6 条 × 5 种资源偏向 = 30 条。
 * 写完 `src/data/mortalWorldSeeds.ts` 后跑
 * `bun run test -- src/core/mortalWorldPool.spec.ts` 逐条复算。
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { auditMortalWorld, generateMortalWorld } from "../src/core/mortalWorldGen.ts";
import { BIAS_POOL } from "../src/core/mortalBias.ts";

const RUNS = 8;
/** 每种资源偏向收几条 —— 历史会按偏见过滤,偏斜的池子会让快路径频繁回退 */
const PER_BIAS = 6;
/** 两种段数上限:0 = 常规,3 = 断径契 */
const STAGES = [0, 3];
const STEP = 7919;
/** 防御性上限:万一某个偏向/段数组合过不了门,不要无限扫 */
const MAX_SCAN = 200_000;

const entries = [];
const started = Date.now();
for (const stage of STAGES) {
  const byBias = new Map(BIAS_POOL.map((b) => [b, 0]));
  const stageLimit = stage === 0 ? undefined : stage;
  let scanned = 0;
  while (scanned < MAX_SCAN) {
    const seed = 1 + scanned * STEP;
    scanned += 1;
    const world = generateMortalWorld(seed, stageLimit);
    const have = byBias.get(world.bias) ?? 0;
    if (have >= PER_BIAS) continue;
    const audit = auditMortalWorld(world, RUNS);
    const fights = RUNS * world.chain.length;
    // 与 evaluateGates 的非历史三门一致:可行构筑 / 非必胜 / 首领生态
    if (audit.viable < 3 || audit.top > 0.97 || !audit.bossFits) continue;
    entries.push({
      seed,
      stage,
      viable: audit.viable,
      topWins: Math.round(audit.top * fights),
      secondWins: Math.round(audit.rates[1].rate * fights),
      bossFits: audit.bossFits ? 1 : 0,
      bias: world.bias,
    });
    byBias.set(world.bias, have + 1);
    if ([...byBias.values()].every((n) => n >= PER_BIAS)) break;
  }
  const missing = [...byBias.entries()].filter(([, n]) => n < PER_BIAS);
  console.log(
    `stage=${stage}: 收 ${entries.filter((e) => e.stage === stage).length} 条,扫描 ${scanned} 个候选` +
      (missing.length > 0 ? `,缺口:${missing.map(([b, n]) => `${b}×${n}`).join("、")}` : ""),
  );
}

const lines = entries.map(
  (e) =>
    `  [${e.seed}, ${e.stage}, ${e.viable}, ${e.topWins}, ${e.secondWins}, ${e.bossFits}], // ${e.bias}`,
);
const source = `/**
 * 凡界预计算过审种子池 —— ${entries.length} 条(每种段数 × 每种资源偏向各 ${PER_BIAS} 条)。
 *
 * 生成: \`bun run build:mortal-pool\`
 * 校验: \`src/core/mortalWorldPool.spec.ts\` 逐条用 auditMortalWorld(world, ${RUNS}) 复算。
 * 平衡常数或审计算法改动后,旧池子会变红;按上面的命令重生成即可。
 *
 * 每项是 [种子, 段数上限(0=常规), 可行构筑数, 最优胜场, 次优胜场, 首领生态是否合格];
 * 胜场以 /${RUNS} × 段数 计(审计每局走完整条链),运行时按世界段数折回通关率。
 * 资源偏向从 \`generateMortalWorld(seed, stage)\` 现取,不另存一份。
 */
export type MortalWorldSeed = readonly [
  seed: number,
  stageLimit: number,
  viable: number,
  topWins: number,
  secondWins: number,
  bossFits: number,
];

export const MORTAL_WORLD_SEEDS: readonly MortalWorldSeed[] = [
${lines.join("\n")}
];
`;

const out = resolve(import.meta.dirname, "../src/data/mortalWorldSeeds.ts");
writeFileSync(out, source, "utf8");
console.log(`✓ 写入 ${entries.length} 条 → ${out}(${((Date.now() - started) / 1000).toFixed(1)}s)`);
