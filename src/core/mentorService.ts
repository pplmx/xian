/**
 * 师承服务(Phase 31.0 S1)
 *
 * 师尊评价:根据玩家真实行为(quests 计数器)判断与师承理念的契合度。
 * 纯叙事,无惩罚:契合→「剑心渐明」,相左→「剑意未纯」。
 * 师承词条并入 finalStats(较轻,不封 Build)。
 */
import type { MentorId } from "@/data/mentors";
import { mentorDef, MENTORS } from "@/data/mentors";

export interface MentorVerdict {
  mentor: ReturnType<typeof mentorDef>;
  /** 契合度 -1~1
   *  >0.2 契合;<-0.2 未纯;其间 中正 */
  affinity: number;
  /** 叙事的师尊评价 */
  line: string;
}

/**
 * 各师承的行为权重:计数器 → 该师承的契合方向(负数 = 相左)。
 *
 * 导出是给 `ui/mentorBehaviorAxes` 读的 —— 它把这张表翻成「看重什么 / 忌讳什么」
 * 摊在师承弹窗上。**权重表只有这一份**:若界面那边另写一份「什么加分」,
 * 改平衡时必然对不上(本仓「不做两本账」)。
 */
export const MENTOR_WEIGHTS: Record<MentorId, Partial<Record<string, number>>> = {
  swordsman: { kills: 1, bossKills: 2, breakthroughs: 0.5, pillsCrafted: -0.6 },
  alchemist: { pillsCrafted: 1, pillsUsed: 1, kills: -0.8 },
  arraymaster: { buildingUpgrades: 0.4, offlineClaims: 0.5, explores: -0.8 },
  hunter: { explores: 1, equipsGained: 1, events: 0.5, buildingUpgrades: -0.6 },
};

/**
 * 判别契合度:按师承权重对计数器归一化(加权和,阈值切档)。
 *
 * **纯函数**:计数器经 `counter` 参数进来,不自己取 store。
 * 这一层原本 import `useQuestsStore` 只为读一个计数(判据 `layeringAudit.spec` 的
 * `STATEFUL_CORE` 名单点名要求只许减),代价是「测这个叙事函数要先建一整套 Pinia」,
 * 而这函数本身跟状态没关系 —— 给它计数器就能算。
 */
export type MentorAffinityBand = "相合" | "平平" | "相悖";

/**
 * 行为契合的档位 —— 与界面显示到两位小数的那一个数同源（B6）。
 * 0.2027 与 0.1976 都显示「0.20」；若按未舍入值判档，会同屏出现
 * 「0.20 相合」与「0.20 平平」。故先舍入到显示精度，再判 > 0.2 / < -0.2。
 */
export function mentorAffinityText(affinity: number): string {
  return (Math.round(affinity * 100) / 100).toFixed(2);
}

export function mentorAffinityBand(affinity: number): MentorAffinityBand {
  const shown = Math.round(affinity * 100) / 100;
  if (shown > 0.2) return "相合";
  if (shown < -0.2) return "相悖";
  return "平平";
}

export function mentorVerdict(
  mentorId: MentorId | null,
  counter: (key: string) => number,
): MentorVerdict | null {
  if (!mentorId) return null;
  const def = mentorDef(mentorId);
  if (!def) return null;

  const weights = MENTOR_WEIGHTS[mentorId];
  let score = 0;
  let total = 0;
  for (const [key, w] of Object.entries(weights)) {
    if (!w) continue;
    const v = counter(key);
    score += v * (w as number);
    total += (w as number) ** 2;
  }
  // 归一化到 -1~1(对后取 √,避免前期小数值过早饱和)
  const raw = score / Math.max(1, Math.sqrt(total) * 50);
  const affinity = Math.max(-1, Math.min(1, raw));

  let line: string;
  const band = mentorAffinityBand(affinity);
  if (band === "相合") {
    line = def.narrative.aligned;
  } else if (band === "相悖") {
    line = def.narrative.unaligned;
  } else {
    line = "师尊不语,只是静静看着你。";
  }

  return {
    mentor: def,
    affinity,
    line,
  };
}

/** 可选师承列表(人物页展示用) */
export function mentorChoices(): NonNullable<ReturnType<typeof mentorDef>>[] {
  return MENTORS.map((m) => mentorDef(m.id)).filter(
    (x): x is NonNullable<typeof x> => x !== undefined,
  );
}
