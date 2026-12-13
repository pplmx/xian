/**
 * 短期秘境服务(Phase 31.0 S3 · Phase 34.9 接上玩法)
 *
 * 结构:进入(付入口代价)→ 随机规则 1~2 条 → 三层 → 最终宝藏。
 * 复用 resolveCombat / makeEnemySnap / stoneByTier / generateEquipment,不建新数值体系。
 *
 * 本轮之前这里只有骨架:定义了状态与目录,却没有任何入口 ——
 * 玩家进不去,player.secretRealm 永远是 null,而轮回清单还在交代它的去留。
 */
import type { CombatantSnap, CombatRules, GNum } from "@/types";
import type { WorldFoeShape } from "@/types";
import { cnNumber, formatGN } from "@/utils/format";
import { toNum } from "@/utils/gnum";
import { mulberry32, RandomService, rng } from "@/utils/random";
import { ENEMIES, enemyDef } from "@/data/enemies";
import { maxTierForMajor } from "@/data/regions";
import {
  SECRET_FINAL_WUDAO,
  SECRET_LAYERS,
  SECRET_MAX_LOSSES,
  SECRET_REALMS,
  SECRET_RULES,
  secretRealmDef,
  type SecretRealmDef,
} from "@/data/secretRealms";
import { resolveCombat, sampleWinRate, winTextForRate } from "./combat";
import { mergeRules, worldFoeSnap } from "./gauntlet";
import { buildPlayerSnap } from "./playerSnap";
import { currentDaoRules } from "./endgameService";
import { stoneByTier } from "./formulas";
import { generateEquipment } from "./equipGen";
import { acquireEquipment } from "./loot";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useEndgameStore } from "@/stores/endgame";
import { notify } from "./notify";

export interface SecretRealmState {
  /** 秘境定义 id */
  realmId: string;
  /** 进入时刻 */
  enteredAt: number;
  /** 当前层 1~3 */
  layer: number;
  /** 已胜场 */
  wins: number;
  /** 已失败次数(失败 2 次强制出) */
  losses: number;
  /** 累计战利描述 */
  spoils: string[];
  /** 本趟的随机规则(1~2 条,文本给玩家看、规则给引擎用) */
  rules: string[];
  /** 层间携带的气血比例 */
  carriedHpPct: number;
  /** 结束标记(结束后即清空状态,故仅在一次结算内为真) */
  finished: boolean;
  /**
   * 本层敌人的快照 —— **进境/再入时掷定落档**,预览与实战共用同一份(预览==实战,不重掷)。
   * 可选:旧档(本字段引入前)中途在境的没有它,战时兜底现掷;新档一律有。
   */
  foe?: CombatantSnap;
}

/**
 * 玩家当前地界层级(入口代价按它折算)。
 * 与装备来源上限是同一件事 —— 同源在数据层,不在这里再筛一遍区域表。
 */
export function tierOfMajor(major: number): number {
  return maxTierForMajor(major);
}

/**
 * 天界册道源代价随层级抬高 —— **此前完全不抬**（第 423 轮修）。
 *
 * ## 那个问题
 *
 * 原文两行:
 *
 * ```ts
 *   stone:    stoneByTier(tierOfMajor(major), def.cost.stone)   // 按层级指数放大
 *   daoSource: def.cost.daoSource                               // 一个常数
 * ```
 *
 * 石灵按 `STONE_TIER_GROWTH(1.9)^(tier−1)` 涨,真仙(tier 21)→道祖(tier 32)是
 * **×1165**;而道源那一支纹丝不动。于是同一处天界秘境,越往后越便宜:
 * 到道祖时,一笔 90 道源的入场费在当世收入里只占 **0.1%** —— 门槛形同虚设。
 *
 * ## 为什么不是按灵石那个 ×1165
 *
 * 灵石与道源**不是同一种东西**:灵石随产出膨胀(历练/建筑都在涨),道源只从
 * 熔炉与转世来,它的收入增长慢得多 —— 修到真仙转世得 66300,修到道祖得 277500,
 * 只有 **×4.19**。把道源也乘 1165,玩家根本付不起。
 *
 * 故按**道源自己的收入比例**抬:以真仙(tier 21)为基准,每层 +0.32 倍,
 * 到 tier 32 正好约 ×4.2。那个 0.32 是 (4.19−1)/11 取整,写在这里是为了让
 * 「为什么是这个数」有据可查 —— 它来自道源收入曲线,不是随手定的。
 */
const DAO_COST_PER_TIER = 0.32;
const DAO_COST_BASE_TIER = 21;

export function daoSourceCostAt(def: SecretRealmDef, major: number): number {
  const base = "daoSource" in def.cost ? def.cost.daoSource : 0;
  const scale = 1 + Math.max(0, tierOfMajor(major) - DAO_COST_BASE_TIER) * DAO_COST_PER_TIER;
  return Math.round(base * scale);
}

/** 入口代价:凡境按当前层级折算灵石;天界按层级抬道源（见 `daoSourceCostAt`） */
export function entryCostOf(
  def: SecretRealmDef,
  major: number,
): { kind: "stone"; stone: GNum } | { kind: "daoSource"; daoSource: number } {
  return "stone" in def.cost
    ? { kind: "stone", stone: stoneByTier(tierOfMajor(major), def.cost.stone) }
    : { kind: "daoSource", daoSource: daoSourceCostAt(def, major) };
}

/** 代价的可读文案(界面直接用,不另写一份) */
export function entryCostText(def: SecretRealmDef, major: number): string {
  const c = entryCostOf(def, major);
  return c.kind === "stone" ? `灵石 ${formatGN(c.stone)}` : `道源 ${c.daoSource}`;
}

/** 该册是否已开:至少有一处够格可入(凡境册元婴起,天界册真仙起) */
export function realmUnlock(gate: SecretRealmDef["gate"] = "mortal"): boolean {
  const player = usePlayerStore();
  return SECRET_REALMS.some((r) => r.gate === gate && player.major >= r.minMajor);
}

/** 该册里可以进的秘境(未达门槛的不列出) */
export function availableRealms(gate: SecretRealmDef["gate"] = "mortal"): SecretRealmDef[] {
  const player = usePlayerStore();
  return SECRET_REALMS.filter((r) => r.gate === gate && player.major >= r.minMajor);
}

/** 当前秘境(无则 null) */
export function currentRealm(): SecretRealmState | null {
  return usePlayerStore().secretRealm;
}

export interface EnterResult {
  ok: boolean;
  reason?: string;
}

/** 进秘境:验门槛、付代价(灵石或道源)、掷规则、落状态 */
export function enterSecretRealm(defId: string): EnterResult {
  const player = usePlayerStore();
  const resources = useResourcesStore();
  const endgame = useEndgameStore();
  const def = secretRealmDef(defId);
  if (!def) return { ok: false, reason: "此境不存在" };
  if (player.major < def.minMajor) return { ok: false, reason: `${def.name}需更高境界` };
  if (player.secretRealm) return { ok: false, reason: "已在秘境之中" };
  const cost = entryCostOf(def, player.major);
  if (cost.kind === "stone") {
    if (!resources.hasStone(cost.stone)) {
      /*
       * 报**差额**而不是总价。卡面那行已经写着「尚差 N 石」,而这里从前说的是
       * 「灵石不足 300」(总价 300):玩家手里有 280 时,那句会被读成「还差 300」,
       * 比实际所需多出一大截 —— 于是要么白攒一笔,要么以为界面在骗人。
       * 与 useBrewing 的「灵石不足,尚差 N 石」同一句式,差额用同一次减法现算。
       */
      const short = Math.max(0, toNum(cost.stone) - toNum(resources.spiritStone));
      notify(`灵石不足,尚差 ${formatGN(short)} 石`, "warn");
      return { ok: false, reason: "灵石不足" };
    }
    resources.spendStone(cost.stone);
  } else {
    if (!endgame.spendDaoSource(cost.daoSource)) {
      const short = Math.max(0, cost.daoSource - endgame.daoSource);
      notify(`道源不足,尚差 ${short} 道源`, "warn");
      return { ok: false, reason: "道源不足" };
    }
  }
  // 随机规则 1~2 条,不重复
  const n = rng.int(1, 2);
  const pool = [...SECRET_RULES];
  const texts: string[] = [];
  while (texts.length < n && pool.length > 0) {
    const pick = pool.splice(rng.int(0, pool.length - 1), 1)[0]!;
    texts.push(pick.text);
  }
  // 进境即掷定本层敌人落档:预览与实战共读这一份,「所见即所打」,不重掷。
  const first: SecretRealmState = {
    realmId: def.id,
    enteredAt: Date.now(),
    layer: 1,
    wins: 0,
    losses: 0,
    spoils: [],
    rules: texts,
    carriedHpPct: 1,
    finished: false,
  };
  player.setSecretRealm({ ...first, foe: secretLayerFoe(first).snap });
  return { ok: true };
}

/** 本趟生效的战斗规则:道途 + 秘境自带 + 随机规则(+ 层级递进的凶险) */
export function secretFightRules(state: SecretRealmState, layer = state.layer): CombatRules {
  const def = secretRealmDef(state.realmId);
  const rolled = state.rules
    .map((text) => SECRET_RULES.find((r) => r.text === text)?.rules)
    .filter((r): r is CombatRules => !!r);
  const escalation: CombatRules = {
    enemyAtkMult: 1 + 0.1 * (layer - 1),
    enemyHpMult: 1 + 0.12 * (layer - 1),
  };
  const base = mergeRules(currentDaoRules(), def?.rules);
  const withRolled = rolled.reduce<CombatRules | undefined>(
    (acc, cur) => mergeRules(acc, cur),
    base,
  );
  return mergeRules(withRolled, escalation) ?? {};
}

export interface SecretLayerResult {
  win: boolean;
  /** 是否整趟结束(通关或被逐出) */
  finished: boolean;
  cleared: boolean;
  /** 本层战利/结果描述 */
  lines: string[];
}

/**
 * 本层的敌人 —— **按玩家缩放**,与远征/试炼同法(不是按层级绝对值)。
 *
 * 秘境是一次性副本,和远征/试炼同类;若照地界那样按 tier 绝对值生成,
 * 一个刚飞升、还没来得及换装的真仙会撞上 tier 21 的绝对数值 —— 付了道源,
 * 两场就被逐出。玩家相对口径才谈得上"这是给你的考验",而不是"你换装慢了"。
 *
 * 层级递进的凶险**只在秘密规则里**(secretFightRules 的 enemyAtk/HpMult):
 * 快照只反映"按玩家缩放"这一层,不把 1+0.12×(层-1) 再烘焙进来 ——
 * 否则 resolveCombat 会把规则倍率又叠乘一遍,第 2 层起 HP 每层就 ×1.25 了。
 *
 * 抽成对外函数是为了可测:用例直接看「敌我比值」,不必跑完整场战斗。
 */
export function secretLayerFoe(
  _state: SecretRealmState,
  rand: typeof rng = rng,
): { snap: CombatantSnap; shape: WorldFoeShape } {
  const player = usePlayerStore();
  const tier = tierOfMajor(player.major);
  const pool = ENEMIES.filter((e) => e.tier <= tier && e.tier >= Math.max(1, tier - 3));
  const foeDef = pool.length > 0 ? rand.pick(pool) : enemyDef(ENEMIES[0]!.id)!;
  const stats = player.finalStats;
  const ref = { attack: stats.attack, defense: stats.defense, maxHp: stats.maxHp };
  const shape: WorldFoeShape = {
    name: foeDef.name,
    icon: foeDef.icon,
    atkR: foeDef.atkMult,
    defR: foeDef.defMult,
    hpR: foeDef.hpMult,
    speed: foeDef.speed,
    skills: foeDef.skills.map((sk) => ({ ...sk })),
    mods: foeDef.mods,
  };
  return { snap: worldFoeSnap(shape, ref), shape };
}

/**
 * 本层战利:灵石随**层数**与**本境倍率**上浮,材料只随层数。
 *
 * 材料不吃倍率是有意的:倍率是「此地物产丰饶」的说法,若材料也跟着乘,
 * 高倍率境会把材料也顶穿,几条产线的产出结构就拉平了。抽成纯函数是为了可测 ——
 * 用例直接比「同一层级下两境倍率之比」,不必掷运气打完整场。
 */
export function secretLayerReward(
  tier: number,
  layer: number,
  rewardMult: number,
): { stone: GNum; material: number } {
  return { stone: stoneByTier(tier, (12 + 6 * layer) * rewardMult), material: 2 + layer };
}

/** 胜算档文案 —— 与远征天机同档,统一走 combat.winTextForRate(单一事实源) */

export interface SecretLayerPreview {
  /** 本层敌人快照(预览与实战同源;旧档缺失时为 null,界面给「莫测」占位) */
  foe: CombatantSnap | null;
  /** 胜算 0..1 */
  rate: number;
  /** 胜算档文案 */
  winText: string;
  /** 本层战利(灵石 + 材料) */
  reward: { stone: GNum; material: number };
  /** 再败几场即被逐出(0 表示败一场就出局) */
  lossesLeft: number;
  /** 层间回血/损血比例(枯荣为负.)—— 并入下一层携带气血的真实数 */
  healBetweenPct: number | undefined;
  /** 本层通关即清空秘境(终层:胜了拿最终宝藏+悟道) */
  isFinalLayer: boolean;
}

/**
 * 预览专用的局部随机流 —— 按「这一份状态」派生，**不读也不推进全局 rng**。
 *
 * 战前预览要跑 3 场 `sampleWinRate` 采样；从前它吃的是全局 `rng`，而实战
 * `fightSecretLayer` 用的是同一条流。于是同一状态读两次可能得到两个胜算档，
 * 且「玩家有没有渲染过这张卡」会改写同一场战斗的战报 —— 与 `ad9d3569` /
 * `7a66ee18` 同族的确定性漏洞。这里把「估算」与「实战」的随机源分开：
 * 状态相同则估算相同；反复预览也不消耗实战的骰子。
 */
function previewRngFor(state: SecretRealmState): RandomService {
  let hash = 2166136261;
  const mix = (text: string): void => {
    for (let i = 0; i < text.length; i += 1) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
  };
  mix(state.realmId);
  mix(`|${state.layer}|${state.wins}|${state.losses}|${state.carriedHpPct}|${state.enteredAt}`);
  const foe = state.foe;
  if (foe) {
    mix(
      `|${foe.name}|${foe.attack.m}e${foe.attack.e}|${foe.defense.m}e${foe.defense.e}` +
        `|${foe.maxHp.m}e${foe.maxHp.e}|${foe.speed}`,
    );
  }
  return new RandomService(mulberry32(hash >>> 0));
}

/**
 * 本层实战与预览共用的最终规则。
 *
 * 本境自带的 `playerStartHpPct` 是**开局气血上限**（轩辕剑冢 50% / 道源劫渊 60%），
 * 层间携带的气血只能更低 —— 与远征 `withCarriedHp`、护法 `runGauntlet` 的
 * `Math.min(startCap, carried)` 同一口径。
 *
 * 从前两处都写 `{ ...secretFightRules(state), playerStartHpPct: state.carriedHpPct }`：
 * 进境时 `carriedHpPct = 1`，于是本境规则里的 0.5/0.6 被原地覆盖，第一层永远满血开战，
 * 而界面「本境之则」还写着「以 50% 气血开战」——规则写了却没生效。
 */
function layerRules(state: SecretRealmState): CombatRules {
  const merged = secretFightRules(state);
  return {
    ...merged,
    playerStartHpPct: Math.min(merged.playerStartHpPct ?? 1, state.carriedHpPct),
  };
}

/**
 * 战前预览(「再入一层」所见即所打):敌人、战利、胜算都来自本层将用的那一份。
 * 胜算与实战同口径 —— buildPlayerSnap × 已落档的 state.foe × 同一套 secretFightRules
 * (含携带气血),与 fightSecretLayer 里 resolveCombat 的判定同源。
 */
export function secretLayerPreview(state: SecretRealmState): SecretLayerPreview {
  const player = usePlayerStore();
  const def = secretRealmDef(state.realmId);
  const tier = tierOfMajor(player.major);
  const reward = secretLayerReward(tier, state.layer, def?.rewardMult ?? 1);
  // 隐性机制随预览一并摊开(逐出门槛 / 层间回血 / 终层宝藏),与结算同源,不手写
  const lossesLeft = Math.max(0, SECRET_MAX_LOSSES - state.losses);
  const healBetweenPct = def?.healBetweenPct;
  const isFinalLayer = state.layer >= SECRET_LAYERS;
  if (!state.foe)
    return {
      foe: null,
      rate: 0,
      winText: "莫测",
      reward,
      lossesLeft,
      healBetweenPct,
      isFinalLayer,
    };
  const playerSnap = buildPlayerSnap();
  const rules = layerRules(state);
  const rate = sampleWinRate(playerSnap, state.foe, previewRngFor(state), 3, rules);
  return {
    foe: state.foe,
    rate,
    winText: winTextForRate(rate),
    reward,
    lossesLeft,
    healBetweenPct,
    isFinalLayer,
  };
}

/** 打一层 */
export function fightSecretLayer(): SecretLayerResult | null {
  const player = usePlayerStore();
  const resources = useResourcesStore();
  const state = player.secretRealm;
  if (!state) return null;
  const def = secretRealmDef(state.realmId);
  if (!def) return null;

  // 预览与实战同源:有已落档的敌人就用它(进境/再入已掷定);旧档没有才兜底现掷。
  const snap = state.foe ?? secretLayerFoe(state).snap;
  const tier = tierOfMajor(player.major);
  const playerSnap: CombatantSnap = buildPlayerSnap();
  const rules = layerRules(state);
  const result = resolveCombat(playerSnap, snap, rng, rules);
  const lines: string[] = [];

  if (result.win) {
    // 战利:灵石 + 材料,随层数与本境倍率上浮
    const { stone, material: mat } = secretLayerReward(tier, state.layer, def.rewardMult);
    resources.addStone(stone);
    resources.addSmall("herb", mat);
    lines.push(`胜 ${snap.name} · 灵石 +${formatGN(stone)} · 灵草 +${mat}`);
    const nextLayer = state.layer + 1;
    if (nextLayer > SECRET_LAYERS) {
      // 通关:最终宝藏
      const inst = generateEquipment(tier, rng, { minQualityRank: 2 });
      lines.push(`破境而出!${acquireEquipment(inst).line}`);
      resources.addSmall("wudao", SECRET_FINAL_WUDAO);
      lines.push(`悟道点 +${SECRET_FINAL_WUDAO}`);
      player.setSecretRealm(null);
      notify(`${def.name}已探尽`, "rare");
      return { win: true, finished: true, cleared: true, lines };
    }
    const carried = Math.min(1, result.playerHpPct + def.healBetweenPct);
    // 再入一层:掷定下一层的敌人落档 —— 界面上下一层的预览与实战仍同源。
    const next: SecretRealmState = {
      ...state,
      layer: nextLayer,
      wins: state.wins + 1,
      spoils: [...state.spoils, ...lines],
      carriedHpPct: Math.max(0.05, carried),
    };
    player.setSecretRealm({ ...next, foe: secretLayerFoe(next).snap });
    return { win: true, finished: false, cleared: false, lines };
  }

  const losses = state.losses + 1;
  lines.push(`不敌 ${snap.name} · 气血余 ${Math.round(result.playerHpPct * 100)}%`);
  if (losses >= SECRET_MAX_LOSSES) {
    player.setSecretRealm(null);
    // 门槛数字从 SECRET_MAX_LOSSES 现算:门槛挪进 data 之后,手写「两场」
    // 会在门槛改动那一刻原地撒谎(与预览行的「再败 N 场」同一份数)
    lines.push(`连败 ${cnNumber(SECRET_MAX_LOSSES)} 场,被逐出秘境`);
    notify("你被逐出了秘境", "warn");
    return { win: false, finished: true, cleared: false, lines };
  }
  player.setSecretRealm({
    ...state,
    losses,
    spoils: [...state.spoils, ...lines],
    carriedHpPct: Math.max(0.05, result.playerHpPct + def.healBetweenPct),
  });
  return { win: false, finished: false, cleared: false, lines };
}

/** 离开秘境(结束/放弃):已得的战利不退 */
export function abandonRealm(): void {
  usePlayerStore().setSecretRealm(null);
}

export { SECRET_LAYERS, SECRET_MAX_LOSSES, SECRET_REALMS };
