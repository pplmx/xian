/**
 * TL-6b · 离线历练修为按「每一场自己那一刻的修速」结算（种子化属性）
 *
 * ## 历史缺陷（commit `2214edfb` 修复，第三十一组搜出）
 *
 * 每一场战斗在在线是「当时那一刻的 `player.cultPerSec`」；旧离线整段只读一次
 * 段末速率（离线走到历练时灵气已入账，水位是段末的）。段内跨过充盈线时，
 * 跨线前那几场也被按 +15% 算：6 分钟定值夹具的时间线期望 30,591.7649，
 * 旧实现 31,366.8326（+2.53%）。
 *
 * 修法：胜场在窗口内均匀（每 `EXPLORE_BATTLE_INTERVAL` 秒一场），按灵气跨线
 * 时刻把批次分成两截，各截用自己的速率与自己的层上限。
 *
 * ## 属性（差量法，两次结算只差开局灵气水位）
 *
 * ```text
 * 同一份初态、同一个历练会话、同一串固定随机：跑两次，一次 qi=跨线前 n 秒的
 * 低水位、一次开局已充盈（整段高水位）。事件/首领修为两次完全相同，相减只剩
 * 普通战这条时间线：
 *
 *   (低水位会话修为 − 高水位会话修为) + 整批高水位修为
 *     = 跨线前胜场按低档 + 其余按高档
 *
 * 相对误差 ≤ 1e-6。旧实现整段按段末高水位 → 左边恒等于整批高水位，右边明显
 * 偏低（本输入空间下约 3.5%~6.8%），当场红。
 * ```
 *
 * ## 输入空间
 *
 * ```text
 * major       0..9（青云山麓 tier 1，胜率 > 0；不拿低境界打高境敌）
 * n           从缺席起点到灵气跨过 50% 线的秒数，30..120
 * ratio       跨线时刻占历练窗口（0.9 折后）的比例，0.3..0.7
 * 模式        寻常游历 / 深入探寻（`modeDef.rewardMult` 一起进期望式）
 * 随机种子    历练内部 rng 固定成 `mulberry32(seed)`（两次运行同一串）；
 *             `assertProperty` 的输入种子另由属性名派生
 * ```
 *
 * 与 B84 / TL-6a 用同一个「跨线前整秒数」参数化（任意比例起手水位会撞上
 * 离线「推进到充盈线」那一步的 1 ulp 回舍（并行修复见 property-tests 第四十六批，
 * 回归在 `src/core/fuzz/productionChunkingFuzz.spec.ts`；不在本属性声明内）。
 *
 * ## 运行
 *
 * `bun run test -- src/core/property/offlineExploreExpTimelineResidual.spec.ts`
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import {
  BATTLE_EXP_SECS,
  EXPLORE_BATTLE_INTERVAL,
  INSTANT_EXP_LAYER_CAP,
  OFFLINE_EFFICIENCY,
  QI_RICH_THRESHOLD_RATIO,
} from "@/data/constants";
import { expFromSecs } from "../formulas";
import { modOf } from "../statsCalc";
import { mulberry32, rng } from "@/utils/random";
import { gn, gnZero, toNum } from "@/utils/gnum";
import { assertProperty, float, int, shrinkNumbers } from "@/test/propertyHarness";
import { settleOffline } from "../offline";
import { useAdventureStore } from "@/stores/adventure";
import { useGameStore } from "@/stores/game";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";

const T0 = 1_700_000_000_000;
const PLAY_SEC = 3600;
const REGION_ID = "qingyun";
/** 模块级单例 rng：两次运行共用同一串固定随机，差量才只来自灵气水位 */
const GLOBAL_RNG = rng as unknown as { rand: () => number };

type ExploreMode = "normal" | "deep";

interface Input {
  major: number;
  nRaw: number;
  ratio: number;
  deep: number;
  campaignSeed: number;
}

interface Rates {
  low: number;
  high: number;
  expReq: { m: number; e: number };
  coef: number;
  qi0: number;
  richAt: number;
}

/** 跨线基准：从 0 水位回复到充盈线要多少秒（用来把 n 夹进合法域） */
function crossBaseOf(major: number): number {
  resetPinia();
  const player = usePlayerStore();
  player.major = major;
  player.sub = 0;
  return (player.qiCapValue * QI_RICH_THRESHOLD_RATIO) / player.qiRegenPerSec;
}

/** 同一境界、同一只天时下读两档修速与期望式系数（不经过任何结算） */
function probeRates(major: number, n: number, mode: ExploreMode): Rates {
  resetPinia();
  vi.setSystemTime(T0);
  useGameStore().totalPlaySec = PLAY_SEC;
  const player = usePlayerStore();
  player.major = major;
  player.sub = 0;
  const res = useResourcesStore();
  const qiCap = player.qiCapValue;
  const richAt = qiCap * QI_RICH_THRESHOLD_RATIO;
  const qi0 = richAt - player.qiRegenPerSec * n;
  res.setQi(qi0, qiCap);
  const low = player.cultPerSec;
  res.setQi(qiCap, qiCap);
  const high = player.cultPerSec;
  const mods = player.finalStats.mods;
  return {
    low,
    high,
    expReq: { ...player.expReq },
    coef:
      (mode === "normal" ? 1 : 1.4) *
      (1 + modOf(mods, "expGain")) *
      (1 + Math.min(1, Math.max(0, modOf(mods, "doubleDropRate")))),
    qi0,
    richAt,
  };
}

/** 跑一次离线历练结算；返回普通战胜场与会话里的修为账 */
function run(
  major: number,
  qiStart: number,
  dtSec: number,
  mode: ExploreMode,
  campaignSeed: number,
): { wins: number; boss: number; sessionExp: number } {
  resetPinia();
  vi.setSystemTime(T0);
  const game = useGameStore();
  const player = usePlayerStore();
  const adventure = useAdventureStore();
  game.markStarted();
  game.lastActiveAt = T0 - dtSec * 1000;
  game.totalPlaySec = PLAY_SEC;
  player.major = major;
  player.sub = 0;
  useResourcesStore().setQi(qiStart, player.qiCapValue);
  adventure.setSession({
    regionId: REGION_ID,
    mode,
    startedAt: game.lastActiveAt,
    endsAt: game.lastActiveAt + 999 * 3600_000,
    nextBattleAt: game.lastActiveAt + EXPLORE_BATTLE_INTERVAL * 1000,
    wins: 0,
    losses: 0,
    events: 0,
    stoneGain: gn(0),
    expGain: gn(0),
    itemGain: 0,
    wudaoGain: 0,
    dustGain: 0,
  });
  const prevRand = GLOBAL_RNG.rand;
  GLOBAL_RNG.rand = mulberry32(campaignSeed);
  try {
    const summary = settleOffline(T0);
    if (!summary) throw new Error(`离府 ${dtSec}s 返回 null —— 夹具没造出有效档`);
    return {
      wins: summary.wins,
      boss: summary.bossBattles,
      sessionExp: toNum(adventure.session?.expGain ?? gnZero()),
    };
  } finally {
    GLOBAL_RNG.rand = prevRand;
  }
}

function relClose(a: number, b: number): number {
  return Math.abs(a - b) / Math.max(1, Math.abs(a), Math.abs(b));
}

beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("TL-6b · 离线历练修为按段内灵气水位时间线合成", () => {
  it("低水位跨线 vs 开局充盈：差量 = 跨线前胜场少算的那 15%", () => {
    let evaluated = 0;
    expect(() =>
      assertProperty<Input>({
        name: "TL-6b 离线历练修为按段内水位时间线合成",
        runs: 12,
        gen: (rng) => ({
          major: int(rng, 0, 9),
          nRaw: int(rng, 30, 120),
          ratio: float(rng, 0.3, 0.7),
          deep: int(rng, 0, 1),
          campaignSeed: int(rng, 1, 0x7fff_ffff),
        }),
        check: (input) => {
          const major = Math.floor(Math.max(0, Math.min(9, input.major)));
          const nRaw = Math.floor(input.nRaw);
          const ratio = Math.min(0.7, Math.max(0.3, input.ratio));
          const campaignSeed = Math.floor(input.campaignSeed);
          const mode: ExploreMode = Math.floor(input.deep) === 1 ? "deep" : "normal";
          const maxN = Math.max(20, Math.floor(crossBaseOf(major)) - 1);
          const n = Math.min(maxN, Math.max(20, nRaw));
          const stem = probeRates(major, n, mode);
          if (!(stem.qi0 > 0)) return `起手水位 ≤0（${stem.qi0}）—— 夹具异常`;
          if (!(stem.high > stem.low)) return `充盈档没提速（${stem.high} ≤ ${stem.low}）`;
          const dtSec = Math.max(60, Math.round(n / (OFFLINE_EFFICIENCY * ratio)));
          const simSec = dtSec * OFFLINE_EFFICIENCY;
          if (!(n < simSec)) return `跨线点不在历练窗口内（n=${n}、窗口=${simSec}s）`;

          const lowRun = run(major, stem.qi0, dtSec, mode, campaignSeed);
          const richRun = run(major, stem.richAt, dtSec, mode, campaignSeed);
          if (lowRun.wins !== richRun.wins) {
            return `两次运行胜场分叉（${lowRun.wins} vs ${richRun.wins}）—— 随机流没钉住`;
          }
          if (lowRun.wins === 0) return null; // 该种子这一小段一场没赢：不构成反例，跳过
          evaluated += 1;

          const battleExp = (winCount: number, rate: number): number =>
            toNum(
              expFromSecs(
                stem.expReq,
                BATTLE_EXP_SECS * winCount * stem.coef,
                rate,
                INSTANT_EXP_LAYER_CAP * winCount,
              ),
            );
          const lowWins = (lowRun.wins * n) / simSec;
          const allRich = battleExp(lowRun.wins, stem.high);
          const expected =
            battleExp(lowWins, stem.low) + battleExp(lowRun.wins - lowWins, stem.high);
          const derived = lowRun.sessionExp - richRun.sessionExp + allRich;
          const margin = (allRich - expected) / Math.max(1e-9, allRich);
          if (margin <= 0.01) {
            return `这一组新旧口径差 ${(margin * 100).toFixed(2)}% —— 分不出旧实现（夹具异常）`;
          }
          if (relClose(derived, expected) > 1e-6) {
            return (
              `差量 ${derived} ≠ 时间线期望 ${expected}（相对差 ` +
              `${relClose(derived, expected).toExponential(2)}）—— 整批胜场按段末速率结算`
            );
          }
          return null;
        },
        /* 收缩候选必须仍落在生成器的定义域里（见 B84 spec 的同段说明） */
        shrink: (input, stillFails) =>
          shrinkNumbers(
            input,
            ["major", "nRaw", "ratio", "deep", "campaignSeed"],
            (candidate) =>
              Number.isInteger(candidate.major) &&
              candidate.major >= 0 &&
              candidate.major <= 9 &&
              Number.isInteger(candidate.nRaw) &&
              candidate.nRaw >= 30 &&
              candidate.nRaw <= 120 &&
              Number.isFinite(candidate.ratio) &&
              candidate.ratio >= 0.3 &&
              candidate.ratio <= 0.7 &&
              (candidate.deep === 0 || candidate.deep === 1) &&
              Number.isInteger(candidate.campaignSeed) &&
              candidate.campaignSeed >= 1 &&
              stillFails(candidate),
          ),
      }),
    ).not.toThrow();
    /* 防空转：固定种子在这一族输入里必须真的量到若干组有胜场的结算 */
    expect(evaluated, "没有一组输入真的打赢过一场 —— 判据空转").toBeGreaterThan(0);
  });
});
