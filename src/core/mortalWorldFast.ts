/**
 * 凡界的预计算快路径 —— 与虚界的种子池同一条思路,但门槛拆得更细。
 *
 * `generateGatedMortal` 的每个候选要跑 `auditMortalWorld(world, 8)`(六种构筑 ×
 * 八局 × 整条地界链),单候选约 10~15ms;带五世历史时常常要扫几十上百个候选才过门。
 * 种子池已经把**不依赖历史**的三门(可行构筑 / 非必胜 / 首领生态)离线审过,运行时
 * 只剩生成世界(约 0.1ms)+ 历史相关的新颖度与资源偏向过滤。
 *
 * 池子被新颖度门筛空时返回 null,调用方退回逐候选实时审计 —— 快路径不改变任何门槛,
 * 只改变「先审还是先存」。
 */
import { MORTAL_WORLD_SEEDS, type MortalWorldSeed } from "@/data/mortalWorldSeeds";
import {
  generateMortalWorld,
  unseenMortalBiases,
  type MortalAudit,
  type MortalWorld,
} from "./mortalWorldGen";
import { gatesOf, type GatedWorld } from "./mortalGate";

/** 与 `generateMortalWithRetry` / 池生成器同一审计强度 */
const AUDIT_RUNS = 8;

/**
 * 把池里存的摘要还原成审计结果。
 *
 * `rates` 留空是刻意的:快路径只服务 `rollMortalWorld` 的「拿世界」这一步,
 * 完整六流派读数属于实时裁判/报告;凭空补一份反而会变成第二本账。
 */
function auditOf(entry: MortalWorldSeed, world: MortalWorld): MortalAudit {
  // 审计是「每局走完整条链」,故分母是局数 × 段数,不是局数
  const fights = AUDIT_RUNS * world.chain.length;
  const top = entry[3] / fights;
  const second = entry[4] / fights;
  return {
    rates: [],
    viable: entry[2],
    top,
    runnerRatio: top > 0 ? second / top : 0,
    bossFits: entry[5] === 1,
    passed: true,
  };
}

/**
 * 从预计算池里取一个过门的凡界。
 *
 * 从 `baseSeed` 对应的位置轮转,避免每次换界都落到池子第一条;遍历整池仍无
 * 可通过者时返回 null,由调用方回退实时生成。
 */
export function generatePooledMortal(
  baseSeed: number,
  history: MortalWorld[] = [],
  recentBiases: readonly string[] = [],
  stageLimit?: number,
  pool: readonly MortalWorldSeed[] = MORTAL_WORLD_SEEDS,
): GatedWorld | null {
  const stage = stageLimit ?? 0;
  const candidates = pool.filter((e) => e[1] === stage);
  if (candidates.length === 0) return null;

  const unseen = unseenMortalBiases([...recentBiases, ...history.map((w) => w.bias)]);
  const start = Number.isFinite(baseSeed) ? Math.abs(Math.trunc(baseSeed)) % candidates.length : 0;
  const rejectionsByGate: Record<string, number> = {};
  const reject = (gate: string): void => {
    rejectionsByGate[gate] = (rejectionsByGate[gate] ?? 0) + 1;
  };

  for (let k = 0; k < candidates.length; k += 1) {
    const entry = candidates[(start + k) % candidates.length]!;
    const world = generateMortalWorld(entry[0], stageLimit);
    // 五世轮转不是审计层专属:真实换界也要先补齐尚未见过的产出路线
    if (unseen.size > 0 && !unseen.has(world.bias)) {
      reject("资源偏向");
      continue;
    }
    const report = gatesOf(world, history, auditOf(entry, world));
    if (report.passed) return { report, rejected: k, rejectionsByGate };
    for (const gate of report.failed) reject(gate);
  }
  return null;
}
