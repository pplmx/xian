/**
 * 玩家挑战协议(Phase 26)—— 简化版规则编辑器
 * 玩家定规则(世界 × 变数 × 契约 × 名号),系统定其余:
 * 难度实测、有解校验、奖励定价——全部由模拟裁判说了算,堵死「最低难度最高奖励」
 */
import type { CombatantSnap, CombatRules } from "@/types";
import { rng } from "@/utils/random";
import { mulberry32, RandomService } from "@/utils/random";
import { celestialWorldDef } from "@/data/endgame";
import { mutatorDef } from "@/data/mutators";
import { pactDef } from "@/data/pacts";
import { PACT_END_HP_FLOOR } from "@/data/constants";
import { BUILD_PROFILES, buildSnap } from "./buildSim";
import { SIM_REFERENCE } from "./celestialSim";
import {
  celestialFoeCaliber,
  mergeRules,
  runGauntlet,
  worldFoeSnap,
  NO_JUDGEMENT,
  type CelestialJudgement,
} from "./gauntlet";
import { buildPlayerSnap } from "./playerSnap";
import {
  currentDaoRules,
  endgameUnlocked,
  recordMark,
  type ExpeditionResult,
} from "./endgameService";
import { recordMilestone } from "./identity";
import { SLAUGHTER_PER_WIN, SWORD_PER_WIN } from "./daoDepth";
import { usePlayerStore } from "@/stores/player";
import { useEndgameStore } from "@/stores/endgame";
import { notify } from "./notify";

export const CHALLENGE_ENTRY_COST = 15;
export const CHALLENGE_MAX_MUTATORS = 3;

export interface ChallengeDraft {
  worldId: string;
  mutatorIds: string[];
  pactId: string | null;
  name: string;
}

export interface ChallengeVerdict {
  ok: boolean;
  reason?: string;
  difficulty: string;
  viable: number;
  reward: number;
}

function draftRules(draft: ChallengeDraft): CombatRules | undefined {
  const world = celestialWorldDef(draft.worldId);
  let rules = world?.rules;
  for (const id of draft.mutatorIds.slice(0, CHALLENGE_MAX_MUTATORS)) {
    const m = mutatorDef(id);
    if (m) rules = mergeRules(rules, m.rules);
  }
  const pact = draft.pactId ? pactDef(draft.pactId) : undefined;
  if (pact?.rules) rules = mergeRules(rules, pact.rules);
  return rules;
}

function draftFoes(
  worldId: string,
  ref: {
    attack: CombatantSnap["attack"];
    defense: CombatantSnap["defense"];
    maxHp: CombatantSnap["maxHp"];
  },
  judgement: CelestialJudgement = NO_JUDGEMENT,
): CombatantSnap[] {
  const world = celestialWorldDef(worldId);
  if (!world) return [];
  const foes: CombatantSnap[] = [];
  for (let i = 0; i < world.fights - 1; i += 1)
    foes.push(worldFoeSnap(world.foes[i % world.foes.length]!, ref, 1, judgement));
  foes.push(worldFoeSnap(world.guardian, ref, 1, judgement));
  return foes;
}

/**
 * 验证挑战:六大标准流派实测。近乎无解与形同虚设皆被天道驳回;
 * 奖励只由实测难度定价(契约/变数的难度贡献已被实测吸收,不重复计倍)
 */
/**
 * 验证结果缓存 —— 同一份草稿的裁判是确定性的（种子只由世界/变数个数/契约长度派生），
 * 玩家在「改一个变数又改回来」或每日天道重开面板时会重复验证同一份草稿。
 * 首次验证仍是完整模拟；重复命中直接复用结果，缓存有界，避免无限增长。
 */
const VERDICT_CACHE = new Map<string, ChallengeVerdict>();
const VERDICT_CACHE_MAX = 64;

function verdictKey(draft: ChallengeDraft): string {
  return `${draft.worldId}|${draft.pactId ?? ""}|${draft.mutatorIds.join(",")}`;
}

export function verifyChallenge(draft: ChallengeDraft): ChallengeVerdict | null {
  const key = verdictKey(draft);
  const cached = VERDICT_CACHE.get(key);
  if (cached) return cached;
  const result = computeChallengeVerdict(draft);
  if (result) {
    if (VERDICT_CACHE.size >= VERDICT_CACHE_MAX) {
      const oldest = VERDICT_CACHE.keys().next().value;
      if (oldest !== undefined) VERDICT_CACHE.delete(oldest);
    }
    VERDICT_CACHE.set(key, result);
  }
  return result;
}

function computeChallengeVerdict(draft: ChallengeDraft): ChallengeVerdict | null {
  const world = celestialWorldDef(draft.worldId);
  if (!world) return null;
  const rules = draftRules(draft);
  const foes = draftFoes(draft.worldId, SIM_REFERENCE);
  const pact = draft.pactId ? pactDef(draft.pactId) : undefined;
  const opts = pact?.special === "endHp80" ? { minHpAfterFight: PACT_END_HP_FLOOR } : {};
  const rates = BUILD_PROFILES.map((p, i) => {
    const seeded = new RandomService(
      mulberry32(510000 + i * 61 + draft.mutatorIds.length * 7 + (draft.pactId?.length ?? 0)),
    );
    let clears = 0;
    for (let r = 0; r < 8; r += 1) {
      if (runGauntlet(buildSnap(p), foes, rules, world.healBetweenPct, seeded, opts).cleared)
        clears += 1;
    }
    return clears / 8;
  }).sort((a, b) => b - a);
  const best = rates[0]!;
  const viable = rates.filter((r) => r >= 0.35).length;
  const difficulty =
    best >= 0.85 ? "闲庭信步" : best >= 0.6 ? "略有凶险" : best >= 0.4 ? "凶险" : "九死一生";
  if (best < 0.15) {
    return { ok: false, reason: "此局近乎无解,天道不受此约", difficulty, viable, reward: 0 };
  }
  if (best > 0.97) {
    return { ok: false, reason: "此局形同虚设,不配称为挑战", difficulty, viable, reward: 0 };
  }
  const reward = Math.round(Math.min(90, Math.max(30, 45 * (1.9 - best))));
  return { ok: true, difficulty, viable, reward };
}

/** 立下挑战:玩家亲赴(道途生效),奖励用验证时的定价 */
export function undertakeChallenge(
  draft: ChallengeDraft,
  verdict: ChallengeVerdict,
  init: { isDaily?: boolean } = {},
): ExpeditionResult | null {
  const endgame = useEndgameStore();
  if (!endgameUnlocked() || !endgame.daoPath || !verdict.ok) return null;
  const player = usePlayerStore();
  const world = celestialWorldDef(draft.worldId);
  if (!world) return null;
  if (!endgame.spendDaoSource(CHALLENGE_ENTRY_COST)) {
    notify(`道源不足,尚差 ${CHALLENGE_ENTRY_COST - endgame.daoSource} 道源`, "warn");
    return null;
  }
  // 与远征/试炼同源:敌人按本界锚点定标,判定按玩家的厚度与境界算(见 celestialFoeCaliber)
  const { ref, judgement } = celestialFoeCaliber(
    player.major,
    player.celestialStats.mods,
    world.anchorTier,
  );
  const rules = mergeRules(currentDaoRules(), draftRules(draft));
  const pact = draft.pactId ? pactDef(draft.pactId) : undefined;
  const opts = {
    ...(pact?.special === "endHp80" ? { minHpAfterFight: PACT_END_HP_FLOOR } : {}),
    perWinPlayerMods:
      endgame.daoPath === "sword"
        ? SWORD_PER_WIN
        : endgame.daoPath === "slaughter"
          ? SLAUGHTER_PER_WIN
          : undefined,
  };
  const name = draft.name.trim() || "无名之约";
  const report = runGauntlet(
    buildPlayerSnap(true),
    draftFoes(draft.worldId, ref, judgement),
    rules,
    world.healBetweenPct,
    rng,
    opts,
  );
  let reward = 0;
  if (report.cleared) {
    reward = verdict.reward;
    endgame.addDaoSource(reward);
    // 「自立天道/亲手写挑战书」的里程碑与 best_custom 纪录、custom 道痕都是
    // **玩家亲手开的挑战**专属。今日天道是系统生成的另一条(有自己 first_daily
    // 与 dailyDoneDay),清扫它不该算进自写挑战的账 —— 否则一场每日会把玩家
    // 亲手写下最好成绩顶掉。
    if (!init.isDaily) {
      recordMilestone("first_custom");
      const player2 = usePlayerStore();
      // 纪录刷新与「功成」是两件事:功成每场都报,破纪录只在那一次多说一句
      const brokeCustomRecord = endgame.updateRecord(
        "best_custom",
        reward,
        player2.reincarnation.count + 1,
        name,
        "max",
      );
      notify(
        `挑战书《${name}》功成!道源 +${reward}${brokeCustomRecord ? " —— 也是你写过的最厚一笔" : ""}`,
        "rare",
      );
    } else {
      notify(`今日《${name}》功成!道源 +${reward}`, "rare");
    }
  } else {
    notify(`《${name}》未竟,止步第 ${report.fightsWon + 1} 战`, "warn");
  }
  if (!init.isDaily) {
    recordMark("custom", `挑战书·${name}`, report.cleared, report.totalRounds, draft.pactId, {
      worldId: draft.worldId,
      mutatorIds: draft.mutatorIds,
    });
  }
  return {
    title: `挑战书 · ${name}`,
    report,
    rewardDaoSource: reward,
    markText: report.cleared
      ? `${report.rows.length} 战全捷,共 ${report.totalRounds} 回合`
      : `止步第 ${report.fightsWon + 1} 战`,
  };
}
