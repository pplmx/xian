/**
 * 星象值日 · 持久化 `starFavor` 的两道门（F25 属性化）
 *
 * ## 为什么把固定样例改写成属性
 *
 * 反例搜猎的最小输入是「赤炎天塞 1e6」「星陨天塞 0」两组。本文件把
 * `starFavor` 的取值当随机输入（有限极值、NaN、±Infinity、非数字），分别核对：
 *
 * 1. `stores/endgame.sanitize()` 把它夹成有限且落在 `[1, 1.25]`；
 * 2. 真 `challengeGuardian()` 结算时**按世界**再夹一次 —— 非 starTied 恒 1，
 *    starTied 落在 `[1, 1.25]`。只信持久化字段会让非 starTied 世界也吃乘数。
 *
 * ## 旧实现为什么红
 *
 * - 旧 `endgame.sanitize()` 修了 layer / bonus / carriedHpPct / totalRounds /
 *   winStacks 五个数，唯独把第六个 `starFavor` 原样放回；1e6 直接过修形。
 * - 旧 `settle()` 无条件 `starFavor = run.starFavor ?? 1`。赤炎天（非 starTied）
 *   塞 1e6 后 60 道源变 60,000,000；星陨天塞 0 把底赏乘成 0。
 *
 * ## 判定
 *
 * 结算属性只在界主战真的打赢时比较道源；打输说明夹具失效，函数返回原因而不是
 * 把胜负算成乘数问题。期望值用世界数据里的 `rewardDaoSource` 现算，不手抄。
 */
import { describe, expect, it } from "vite-plus/test";
import type { WorldRunState } from "@/types";
import { resetPinia } from "@/test/specKit";
import { CELESTIAL_WORLDS, EXPEDITION_GUARDIAN_LAYER } from "@/data/endgame";
import { MAX_MAJOR } from "@/data/realms";
import { SUB_LEVELS } from "@/data/constants";
import { STAR_FAVOR_REWARD_MULT } from "@/core/astronomy";
import { challengeGuardian } from "@/core/expedition";
import { useEndgameStore } from "@/stores/endgame";
import { usePlayerStore } from "@/stores/player";
import { assertProperty, int, pick } from "@/test/propertyHarness";

const WORLD_IDS = CELESTIAL_WORLDS.filter((w) => w.id === "chiyan" || w.id === "xingyun").map(
  (w) => w.id,
);

/** 坏档可能写进来的形状；NaN / ±Infinity / 超界值都要被修形 */
function rawFavor(rng: () => number): unknown {
  const variant = int(rng, 0, 9);
  if (variant === 0) return Number.NaN;
  if (variant === 1) return Number.POSITIVE_INFINITY;
  if (variant === 2) return Number.NEGATIVE_INFINITY;
  if (variant === 3) return "1.25";
  if (variant === 4) return null;
  if (variant === 5) return undefined;
  if (variant === 6) return { m: 2 };
  if (variant === 7) return true;
  return int(rng, -1_000_000, 1_000_000) + rng();
}

function runAtGuardian(worldId: string, starFavor: unknown): void {
  const endgame = useEndgameStore();
  endgame.worldRun = {
    worldId,
    pactId: null,
    gateId: null,
    layer: EXPEDITION_GUARDIAN_LAYER,
    bonus: 0,
    rows: [],
    carriedHpPct: 1,
    totalRounds: 0,
    winStacks: 0,
    starFavor: starFavor as number,
  } as WorldRunState;
}

function clampFavor(world: (typeof CELESTIAL_WORLDS)[number], raw: unknown): number {
  const persisted = typeof raw === "number" && Number.isFinite(raw) ? raw : 1;
  return world.starTied ? Math.min(STAR_FAVOR_REWARD_MULT, Math.max(1, persisted)) : 1;
}

describe("星象值日 · 坏档 starFavor 不许放大或抹掉道源", () => {
  it("F25 · sanitize 把任意形状的 starFavor 夹成有限且 ∈[1,1.25]", () => {
    expect(() =>
      assertProperty<{ raw: unknown }>({
        name: "endgame.sanitize starFavor 夹取",
        seed: 0x25f25,
        runs: 40,
        gen: (rng) => ({ raw: rawFavor(rng) }),
        check: ({ raw }) => {
          resetPinia();
          const endgame = useEndgameStore();
          runAtGuardian("chiyan", raw);
          endgame.sanitize();
          const fixed = endgame.worldRun?.starFavor;
          if (typeof fixed !== "number" || !Number.isFinite(fixed)) {
            return `starFavor=${String(raw)} 修形后不是有限数（实际 ${String(fixed)}）`;
          }
          if (fixed < 1 || fixed > STAR_FAVOR_REWARD_MULT) {
            return (
              `starFavor=${String(raw)} 修形后落在 [1, ${STAR_FAVOR_REWARD_MULT}] 之外` +
              `（实际 ${fixed}）—— 结算会把道源放大或抹掉`
            );
          }
          return null;
        },
      }),
    ).not.toThrow();
  });

  it("F25 · 真结算：非 starTied 恒 ×1，starTied 按 [1,1.25] 夹取", () => {
    let sawPlainWorld = false;
    let sawOutOfRange = false;
    expect(() =>
      assertProperty<{ worldId: string; raw: unknown }>({
        name: "expedition settle starFavor 按世界夹取",
        seed: 0x25b25,
        runs: 18,
        gen: (rng) => ({ worldId: pick(rng, WORLD_IDS), raw: rawFavor(rng) }),
        check: ({ worldId, raw }) => {
          const world = CELESTIAL_WORLDS.find((w) => w.id === worldId);
          if (!world) return `世界 ${worldId} 不在数据表里`;
          if (!world.starTied) sawPlainWorld = true;
          const persisted = typeof raw === "number" && Number.isFinite(raw) ? raw : Number.NaN;
          if (!Number.isFinite(persisted) || persisted < 1 || persisted > STAR_FAVOR_REWARD_MULT) {
            sawOutOfRange = true;
          }

          resetPinia();
          const player = usePlayerStore();
          player.major = MAX_MAJOR;
          player.sub = SUB_LEVELS - 1;
          const endgame = useEndgameStore();
          endgame.daoPath = "sword";
          endgame.daoSource = 0;
          runAtGuardian(worldId, raw);
          const out = challengeGuardian();
          if (!out || out.type !== "cleared") {
            return `界主战没有打赢（${String(out?.type)}）—— 这条判据量不到乘数`;
          }

          const favor = clampFavor(world, raw);
          const expected = Math.floor(world.rewardDaoSource * favor);
          const got = out.rewardDaoSource ?? -1;
          if (got !== expected) {
            return (
              `${world.name}（starTied=${world.starTied}）starFavor=${String(raw)}：` +
              `应发 ${expected} 道源，实际 ${got} —— 结算侧没有按世界再夹一次`
            );
          }
          if (endgame.daoSource !== expected) {
            return `账上道源 ${endgame.daoSource} 与回报 ${expected} 不一致`;
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawPlainWorld, "随机输入没有一次非 starTied 世界 —— 旧实现的第一处红点没被走到").toBe(
      true,
    );
    expect(sawOutOfRange, "随机输入没有一次越界 starFavor —— 夹取分支没有走到").toBe(true);
  });
});
