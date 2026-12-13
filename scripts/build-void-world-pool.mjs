/* oxlint-disable no-console -- 生成器的产出就是终端里的一份统计 */
/**
 * 虚界种子池生成器 —— 把「判官模拟」从玩家点击时搬到离线一次。
 *
 * 背景:虚界重掷走 `generateApprovedWorld(seed, 40)`,每次候选都要跑
 * `auditVoidWorld(world, 7)`(6 流派 × 7 局 × 6 场战斗)。实测最坏 570~610ms,
 * 且找不到世界时也要等满 40 个候选才退款。生成器预先筛出**平衡裁判过审**的候选种子,
 * 运行时只需 `generateCandidate(seed)` + 新颖度比较,单次 1ms 级。
 *
 * 用法(在仓库根):
 *   bun run build:void-pool [数量] [起始种子]
 *
 * 默认 128 条、起始种子 1。写完 `src/data/voidWorldSeeds.ts` 后跑
 * `bun run test -- src/core/voidWorldPool.spec.ts` 逐条复算审计 —— 平衡改动会让
 * 旧池子当场变红,按这里的命令重生成即可。
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  auditPasses,
  auditVoidWorld,
  generateCandidate,
  VOID_AUDIT_RUNS,
} from "../src/core/worldGen.ts";

const TARGET = Math.max(1, Math.floor(Number(process.argv[2] ?? 128)));
const START = Math.floor(Number(process.argv[3] ?? 1));
/** 与 generateApprovedWorld 的候选步进一致,便于和线上搜索空间对齐 */
const STEP = 7919;
/** 与线上候选审计同一强度;池子复算判据也用这个值 */
const RUNS = VOID_AUDIT_RUNS;

const entries = [];
let scanned = 0;
const started = Date.now();

for (let i = 0; entries.length < TARGET; i += 1) {
  const seed = START + i * STEP;
  scanned += 1;
  const world = generateCandidate(seed);
  if (!world) continue;
  const audit = auditVoidWorld(world, RUNS);
  if (!auditPasses(audit)) continue;
  entries.push({
    seed,
    viable: audit.viable,
    bestWins: Math.round(audit.best * RUNS),
    secondWins: Math.round(audit.second * RUNS),
    top: [audit.rates[0].name, audit.rates[1].name],
  });
  if (entries.length % 16 === 0) {
    console.log(`  已收 ${entries.length}/${TARGET}(扫描 ${scanned} 个候选)`);
  }
}

const lines = entries.map(
  (e) =>
    `  [${e.seed}, ${e.viable}, ${e.bestWins}, ${e.secondWins}, "${e.top[0]}", "${e.top[1]}"],`,
);
const source = `/**
 * 虚界预计算过审种子池 —— ${entries.length} 条。
 *
 * 生成: \`bun run build:void-pool\`
 * 校验: \`src/core/voidWorldPool.spec.ts\` 逐条用 auditVoidWorld(world, ${RUNS}) 复算。
 * 平衡常数或审计算法改动后,旧池子会变红;按上面的命令重生成即可。
 *
 * 每项是 [种子, 可行流派数, 最优胜场, 次优胜场, 最优流派, 次优流派];
 * 胜场以 /${RUNS} 计(与审计的 runs=${RUNS} 同口径),运行时再折回通关率。
 */
export type VoidWorldSeed = readonly [
  seed: number,
  viable: number,
  bestWins: number,
  secondWins: number,
  topBest: string,
  topSecond: string,
];

export const VOID_WORLD_SEEDS: readonly VoidWorldSeed[] = [
${lines.join("\n")}
];
`;

const out = resolve(import.meta.dirname, "../src/data/voidWorldSeeds.ts");
writeFileSync(out, source, "utf8");
console.log(
  `✓ 写入 ${entries.length} 条 → ${out}(扫描 ${scanned} 个候选,${((Date.now() - started) / 1000).toFixed(1)}s)`,
);
