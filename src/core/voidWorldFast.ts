/**
 * 虚界的预计算快路径 —— 把「判官模拟」从点击时搬到离线。
 *
 * `generateApprovedWorld` 每次重掷最多要审 40 个候选,每个候选 6 流派 × 7 局 × 6 场
 * 战斗;实测最坏 570~610ms,而且掷不出世界时也要等满 40 个候选才退款。候选池里的
 * 种子已经用同一把 `auditPasses` 尺子过审(见 `src/data/voidWorldSeeds.ts` 与
 * `scripts/build-void-world-pool.mjs`),运行时只做两件轻活:
 *
 *   1. `generateCandidate(seed)` 复原世界(纯函数,微秒级);
 *   2. `noveltyScore` 与玩家历史比较(历史只有手工四天 + 当前虚界)。
 *
 * 池子里没有满足新颖度的候选时返回 null,由调用方退回逐候选实时审计 —— 快路径
 * 不改变验收门槛,只改变「先审还是先存」。
 */
import { VOID_WORLD_SEEDS, type VoidWorldSeed } from "@/data/voidWorldSeeds";
import {
  auditPasses,
  finalizeGeneratedWorld,
  generateCandidate,
  noveltyScore,
  NOVELTY_MIN,
  VOID_AUDIT_RUNS,
  type GeneratedWorld,
  type HistoryEntry,
  type VoidWorldAudit,
} from "./worldGen";

/** 把池子里存的审计摘要还原成判官结果(前两名的率值就是 best / second) */
function auditOf(entry: VoidWorldSeed): VoidWorldAudit {
  const best = entry[2] / VOID_AUDIT_RUNS;
  const second = entry[3] / VOID_AUDIT_RUNS;
  return {
    viable: entry[1],
    best,
    second,
    rates: [
      { name: entry[4], rate: best },
      { name: entry[5], rate: second },
    ],
  };
}

/**
 * 从预计算池里取一个过审且足够新的世界。
 *
 * 从 `baseSeed` 对应的位置开始轮转,而不是永远从第一条取:同一天连摇两次也该落到
 * 不同的候选上。遍历整池仍找不到时返回 null,调用方回退到 `generateApprovedWorld`。
 */
export function generatePooledWorld(
  baseSeed: number,
  history: HistoryEntry[],
  pool: readonly VoidWorldSeed[] = VOID_WORLD_SEEDS,
): GeneratedWorld | null {
  if (pool.length === 0) return null;
  // 坏档里的 NaN / Infinity 不该让重掷直接抛异常:落到池子起点即可。
  const start = Number.isFinite(baseSeed) ? Math.abs(Math.trunc(baseSeed)) % pool.length : 0;
  for (let k = 0; k < pool.length; k += 1) {
    const entry = pool[(start + k) % pool.length]!;
    const world = generateCandidate(entry[0]);
    if (!world) continue;
    const audit = auditOf(entry);
    // 池子可能因平衡改动而过期:过审条件在这里再判一次,不盲信缓存。
    if (!auditPasses(audit)) continue;
    const novelty = noveltyScore(world, audit, history);
    if (novelty < NOVELTY_MIN) continue;
    return finalizeGeneratedWorld(world, audit, novelty, k);
  }
  return null;
}
