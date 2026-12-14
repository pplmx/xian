/**
 * B84 · 离线修炼按「灵气充盈」时间线积分（种子化属性）
 *
 * ## 历史缺陷（commit `cf448c45` 修复，第三十一组搜出）
 *
 * 「灵气充盈 +15%」（`QI_RICH_BONUS`，灵气 ≥ 50% 标称容量）是**看水位**的速率：
 * 在线逐拍在段内跨过 50% 线后提速；旧离线只取开局那一刻的水位，整段按未充盈的
 * 速率结算 —— 24h 缺席道源 51，而在线是 58。修法：按 `secToRich` 把修炼段切成
 * 两截，跨线后先把水位推进到充盈线，让同一份 `player.cultPerSec` 读到充盈档。
 *
 * ## 属性
 *
 * ```text
 * ① 离线 = 在线：同一初态、同一段时长，`settleOffline` 的修为增量与「在线逐拍」
 *    （镜像 `engine.advance` 的持续产出行，1 秒一拍）的相对误差 ≤ 5e-3；
 * ② 充盈那一段必须真的提速：离线增量 − 低档全线 = (richRate − lowRate) × 跨线后
 *    秒数（容差只留给「跨线那一拍」的 1 秒量化），旧实现这项恒为 0；
 * ③ 灵气水位与在线同量（只涨不落、跨线一次）。
 * ```
 *
 * 失败信息由 `assertProperty` 统一带种子、原始反例与最小反例（见
 * `src/test/propertyHarness`）。旧实现红点：整段按开局档 → ①②同时红。
 *
 * ## 输入空间与「跨线前秒数」参数化
 *
 * ```text
 * major       0..20（每境一套 qiCap / 回复速率 / 修速，不手抄公式）
 * n           从缺席起点到灵气跨过 50% 线的秒数，30..min(120, floor(跨线基准)-1)
 * postFactor  跨线后时长 = n × postFactor，1..4（保证充盈段占一半以上）
 * 随机种子    由属性名派生（`assertProperty`），失败可单文件复现
 * ```
 *
 * 起始水位不直接掷「qi 的随机比例」，而是掷「离跨线还有几秒」：任意比例会让
 * 离线代码里那一步 `setQi(qiBefore + regen × secToRich)` 的浮点回舍有一小部分
 * 落在充盈线**下方 1 ulp**（`player.qiRich` 因此读到 false，整段按低档结算；
 * 21 境界 × 200 个随机起手比例的探针里量到 82/4200 ≈ 2% 的组合命中）。
 * 这是本轮顺带搜出的边界（B84 的 1 ulp 残余；并行修复与其回归见
 * `docs/verification/property-tests.md` 第四十六批与
 * `src/core/fuzz/productionChunkingFuzz.spec.ts`），不在本属性的覆盖声明里；
 * 按整秒参数化后跨线点精确可判。
 *
 * ## 运行
 *
 * `bun run test -- src/core/property/offlineQiRichCrossResidual.spec.ts`
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { useGameStore } from "@/stores/game";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { routeCultGain } from "@/stores/apexCultivation";
import { QI_RICH_THRESHOLD_RATIO } from "@/data/constants";
import { gn, mulN, toNum } from "@/utils/gnum";
import { assertProperty, float, int, shrinkNumbers } from "@/test/propertyHarness";
import { settleOffline } from "../offline";

const T0 = 1_700_000_000_000;
const PLAY_SEC = 3600;

interface Input {
  major: number;
  nRaw: number;
  postFactor: number;
}

/** 灵气充盈线到 0 水位能回复多少秒 —— 用来把 n 夹进「段内跨线」的域 */
function crossBaseOf(major: number): number {
  resetPinia();
  const player = usePlayerStore();
  player.major = major;
  player.sub = 0;
  return (player.qiCapValue * QI_RICH_THRESHOLD_RATIO) / player.qiRegenPerSec;
}

/**
 * 起一份「离充盈线还有 n 秒」的初态，返回两档速率。
 *
 * 两档都从同一份含天时 / 洞府 / 遗物的 `player.cultPerSec` 读出（不另写公式），
 * 读完之后把水位放回 qi0，故它不改变被结算的初态。
 */
function seedAndReadRates(
  major: number,
  n: number,
): { low: number; rich: number; qi0: number; richAt: number; qiCap: number } {
  resetPinia();
  const game = useGameStore();
  game.markStarted();
  game.totalPlaySec = PLAY_SEC;
  game.lastActiveAt = T0;
  const player = usePlayerStore();
  player.major = major;
  player.sub = 0;
  const res = useResourcesStore();
  const qiCap = player.qiCapValue;
  const richAt = qiCap * QI_RICH_THRESHOLD_RATIO;
  const qi0 = richAt - player.qiRegenPerSec * n;
  res.setQi(qi0, qiCap);
  const low = player.cultPerSec;
  res.setQi(richAt, qiCap);
  const rich = player.cultPerSec;
  res.setQi(qi0, qiCap);
  return { low, rich, qi0, richAt, qiCap };
}

/** 在线逐拍：镜像 `core/engine.ts` 的修为/灵气两行（1 秒一拍） */
function onlineGain(seconds: number): { exp: number; qi: number } {
  const player = usePlayerStore();
  const res = useResourcesStore();
  const before = toNum(player.exp);
  for (let i = 0; i < seconds; i += 1) {
    routeCultGain(mulN(gn(player.cultPerSec), 1));
    res.setQi(res.qi + player.qiRegenPerSec, player.qiCapValue);
  }
  return { exp: toNum(player.exp) - before, qi: res.qi };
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

describe("B84 · 离线修炼按灵气充盈时间线积分", () => {
  it("离线修为 = 在线逐拍，且充盈段真的按 +15% 结算（旧实现整段按开局档）", () => {
    expect(() =>
      assertProperty<Input>({
        name: "B84 离线修炼按灵气充盈时间线积分",
        runs: 12,
        gen: (rng) => ({
          major: int(rng, 0, 20),
          nRaw: int(rng, 30, 120),
          postFactor: float(rng, 1, 4),
        }),
        check: (input) => {
          const major = Math.floor(Math.max(0, Math.min(20, input.major)));
          const nRaw = Math.floor(input.nRaw);
          const postFactor = input.postFactor;
          const crossBase = crossBaseOf(major);
          const maxN = Math.max(30, Math.floor(crossBase) - 1);
          const n = Math.min(maxN, Math.max(30, nRaw));
          if (n >= crossBase) return `夹具没造出段内跨线：n=${n} 跨线基准=${crossBase}`;
          const postSec = Math.max(20, Math.round(n * postFactor));
          const seconds = n + postSec;

          const rates = seedAndReadRates(major, n);
          const qiAtStart = rates.qi0;
          if (!(qiAtStart > 0)) return `夹具起手水位 ≤0：${qiAtStart}`;
          const online = onlineGain(seconds);

          seedAndReadRates(major, n);
          vi.setSystemTime(T0 + seconds * 1000);
          const summary = settleOffline(T0 + seconds * 1000);
          if (!summary) return `离府 ${seconds}s 却返回 null —— 夹具没造出有效档`;
          const off = toNum(summary.exp);

          if (!(online.exp > 0)) return `在线修为为 0（修速=${rates.low}）—— 判据空转`;
          if (relClose(online.exp, off) > 5e-3) {
            return (
              `离线修为 ${off} ≠ 在线逐拍 ${online.exp}（相对差 ` +
              `${relClose(online.exp, off).toExponential(2)}）—— 段内跨过充盈线后没有提速`
            );
          }
          /*
           * 旧实现整段按开局档：离线增量 = low × seconds，本项恒 0。
           * 容差 0.9 只留给「跨线那一拍」的 1 秒量化（postSec ≥ 20）。
           */
          const lowOnly = rates.low * seconds;
          const uplift = off - lowOnly;
          const expectedUplift = (rates.rich - rates.low) * postSec;
          if (expectedUplift <= 0) return `充盈速率不高于低档（${rates.rich} ≤ ${rates.low}）`;
          if (uplift < expectedUplift * 0.9) {
            return (
              `跨线后的充盈提速缺失：离线只比低档多 ${uplift}，应约 ${expectedUplift}` +
              `（n=${n}s、充盈段 ${postSec}s、低档 ${rates.low}/s、充盈档 ${rates.rich}/s）`
            );
          }
          const qiAfter = useResourcesStore().qi;
          if (relClose(qiAfter, online.qi) > 1e-9) {
            return `归来灵气 ${qiAfter} ≠ 在线 ${online.qi} —— 灵气时间线与修炼段不同源`;
          }
          return null;
        },
        /*
         * 收缩候选必须仍落在生成器的定义域里：越界的候选在 check 里会被夹回，
         * 报出来的「最小反例」就会与真正参与判定的输入不一致。
         */
        shrink: (input, stillFails) =>
          shrinkNumbers(
            input,
            ["major", "nRaw", "postFactor"],
            (candidate) =>
              Number.isInteger(candidate.major) &&
              candidate.major >= 0 &&
              candidate.major <= 20 &&
              Number.isInteger(candidate.nRaw) &&
              candidate.nRaw >= 30 &&
              candidate.nRaw <= 120 &&
              Number.isFinite(candidate.postFactor) &&
              candidate.postFactor >= 1 &&
              candidate.postFactor <= 4 &&
              stillFails(candidate),
          ),
      }),
    ).not.toThrow();
  });
});
