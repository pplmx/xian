/**
 * 修行身份 / 道途画像(Phase 31.2)
 *
 * 边界(关键设计):
 *   身份 = 历史行为的归纳 —— 不是玩家主动选择的职业标签
 *   三层:
 *     根因  你经历过什么(fortuneChoices / mentor / daoPath / gongfaBranch)
 *     倾向  你长期如何选择(quests 计数器 / 流派 / 灵兽)
 *     称谓  世界如何描述你(派生称号,纯叙事)
 *   无数值加成 · 无新资源 · 无等级 · 不反过来决定玩法
 */
import type { MentorId } from "@/data/mentors";
import { mentorDef } from "@/data/mentors";
import { daoPathDef } from "@/data/endgame";
import { eventDef } from "@/data/events";
import { petDef } from "@/data/pets";
import { PERSONALITY_NAMES, personalityDesc } from "@/data/petTraits";
import { detectBuild } from "./buildDetect";
import { usePlayerStore } from "@/stores/player";
import { useQuestsStore } from "@/stores/quests";
import { useEndgameStore } from "@/stores/endgame";
import { useCultivationStore } from "@/stores/cultivation";
import { gongfaBranchDef } from "@/data/gongfaBranches";

export interface IdentityRoots {
  /** 机缘印记:取过的机缘(最多 3 条) */
  fortunes: { id: string; title: string; line: string }[];
  /** 取过的机缘总数 —— 超过 3 条时界面照实说「另有 N 枚」 */
  fortunesTotal: number;
  /** 师承 */
  mentor: { name: string; title: string } | null;
  /** 道途 */
  daoPath: string | null;
  /** 功法分支(最多 2 条) */
  branches: string[];
  /** 已择的功法分支总数 —— 超过 2 条时界面照实说「另有 N 条」 */
  branchesTotal: number;
  /** 相伴灵兽:姓名、性格与来由都从灵兽表现读 */
  pet: {
    id: string;
    name: string;
    personalityName: string;
    brief: string;
    personalityLine: string;
  } | null;
  /** 当前流派 */
  build: string | null;
}

export interface IdentityTraits {
  /** 行为特征词 */
  adjectives: string[];
  /** 风险倾向(签名时取"勇"字表) */
  riskBias: "gamble" | "steady" | null;
  /** 总击杀 / 总历练 / 总突破(归一化问候) */
  counters: { kills: number; explores: number; breakthroughs: number };
}

export interface CultivatorIdentity {
  roots: IdentityRoots;
  traits: IdentityTraits;
  /** 称谓(世界如何描述你,2~6 字) */
  epithet: string;
  /** 一句话修行叙事 */
  narrative: string;
}

const MENTOR_EPITHETS: Record<MentorId, string> = {
  swordsman: "剑心",
  alchemist: "丹心",
  arraymaster: "阵心",
  hunter: "猎心",
};

const DAO_EPITHETS: Record<string, string> = {
  sword: "问剑",
  longevity: "长生",
  fate: "天机",
  slaughter: "杀伐",
  lianzhu: "连珠",
  jieshi: "借势",
  xuehe: "血河",
  zhenyue: "镇岳",
};

/** 判读风险取向所需的最少击杀+历练次数 —— 一两次行动不足以写成性情 */
export const MIN_RISK_SAMPLES = 5;

export function buildIdentity(): CultivatorIdentity {
  const player = usePlayerStore();
  const quests = useQuestsStore();
  const endgame = useEndgameStore();
  const cultivation = useCultivationStore();

  // ---- 根因 ----
  const takenFortunes = Object.entries(player.fortuneChoices).filter(([, c]) => c === "take");
  const fortunes = takenFortunes.slice(0, 3).map(([id]) => {
    const def = eventDef(id);
    return { id, title: def?.title ?? "机缘", line: def?.text ?? "" };
  });

  const mentor = player.mentor ? (mentorDef(player.mentor) ?? null) : null;
  const pet = player.petId ? petDef(player.petId) : undefined;

  // 功法分支名(最多 2 条)
  const allBranches = Object.values(cultivation.gongfaBranch)
    .map((id) => gongfaBranchDef(id)?.name)
    .filter((x): x is string => x !== undefined);
  const branches = allBranches.slice(0, 2);

  // ---- 倾向 ----
  // 写照自称「历史归纳」,流派别被瞬态(天时/在身之卦/增益)顶起又回落 —— 用转世恒定源 permanentMods
  const build = detectBuild(player.permanentMods);
  const adjectives: string[] = [];
  if (build) adjectives.push(build.style.name.replace("流", ""));
  if (mentor) adjectives.push(mentor.name);
  if (build?.secondary) adjectives.push(`${build.secondary.style.name.replace("流", "")}辅`);
  // 风险倾向:只认击杀与历练两类行迹，样本够且历练非零才判
  // （一次行动不算性情；破境次数不参与，0/0 时也不能判 gamble）
  const kills = quests.counter("kills");
  const explores = quests.counter("explores");
  const breakthroughs = quests.counter("breakthroughs");
  const riskSamples = kills + explores;
  const riskBias: "gamble" | "steady" | null =
    riskSamples < MIN_RISK_SAMPLES
      ? null
      : explores > 0 && kills >= explores * 2
        ? "gamble"
        : "steady";

  // ---- 称谓 ----
  const daoKey = endgame.daoPath;
  // 道途一律先转成中文名再往下传:叙事句和画像面板必须同一份文案,
  // 否则会写出「行slaughter」这种把内部 id 漏给玩家的句子
  const daoName = daoKey ? (daoPathDef(daoKey)?.name ?? null) : null;
  const daoEpi = daoKey ? (DAO_EPITHETS[daoKey] ?? "问道") : null;
  const mentorEpi = mentor ? MENTOR_EPITHETS[mentor.id] : null;
  const epithet = [daoEpi, mentorEpi].filter(Boolean).slice(0, 2).join("") || "玄枢散人";

  const narrative = buildNarrative(
    { fortunes, mentor, daoPath: daoName, build: build?.displayName ?? null, branches },
    adjectives,
    riskBias,
  );

  return {
    roots: {
      fortunes,
      fortunesTotal: takenFortunes.length,
      mentor: mentor ? { name: mentor.name, title: mentor.title } : null,
      daoPath: daoName,
      branches,
      branchesTotal: allBranches.length,
      pet: pet
        ? {
            id: pet.id,
            name: pet.name,
            personalityName: PERSONALITY_NAMES[pet.personality],
            brief: pet.desc,
            personalityLine: personalityDesc(pet.personality),
          }
        : null,
      build: build?.displayName ?? null,
    },
    traits: { adjectives, riskBias, counters: { kills, explores, breakthroughs } },
    epithet,
    narrative,
  };
}

function buildNarrative(
  roots: {
    fortunes: { title: string }[];
    mentor: { name: string } | null;
    daoPath: string | null;
    build: string | null;
    branches: string[];
  },
  adjectives: string[],
  riskBias: "gamble" | "steady" | null,
): string {
  const parts: string[] = [];
  if (roots.fortunes.length > 0) parts.push(`曾${roots.fortunes.map((f) => f.title).join("、")}`);
  if (roots.mentor) parts.push(`师从${roots.mentor.name}`);
  if (roots.daoPath) parts.push(`行${roots.daoPath}`);
  if (roots.build) parts.push(`以${roots.build}立身`);
  if (roots.branches.length > 0) parts.push(`悟至${roots.branches.join("、")}`);
  if (riskBias === "gamble") parts.push("偏好以险求胜");
  if (riskBias === "steady") parts.push("稳扎稳打,不贪冒进");
  const core = parts.length > 0 ? parts.join(",") : "足迹尚浅,江湖初见。";
  return adjectives.length > 0
    ? `${core}。诸事观之,此修士${adjectives.join("与")}之相已现。`
    : `${core}。`;
}
