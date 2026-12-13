/**
 * 星象 / 值日 · 二十八宿全周期与 starTied 道源乘数的入账（第六组）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * `astronomy.spec` 守的是数据齐、二十八日一轮、所利只一方、在线/离线同一个
 * `exploreEventChance`；`celestialStarAblation.spec` 守的是「星陨天 × 星象相合
 * ⇒ ×1.25」的**消融公式**——但它用的是测试里的局部算式，没有真让 `settle()` 结算过
 * 一次。`stores/endgame.spec` 与 `badSaveFuzz` 都没有碰过 `WorldRunState.starFavor`：
 * `sanitize()` 修了 layer / bonus / carriedHpPct / totalRounds / winStacks 五个数，
 * 唯独把第六个数原样留着。
 *
 * ## 输入空间
 *
 * ① `(游戏日 d ∈ 0..27, 日内秒偏移, 四象/四界)`：`todayMansion` / `favoredWorld` /
 *    `isFavoredRegion` / `mansionEventLuck` 的全周期与边界；
 * ② `(region ∈ REGIONS × 28 日)`：得利判定与际遇概率增量必须由同一个
 *    `worldOf(minRealm)` 推出，且比例恰为 `1 + MANSION_EVENT_LUCK`；
 * ③ `(世界 ∈ {赤炎天（非 starTied）, 星陨天（starTied）} × starFavor ∈
 *    {1, 1.25, 0, −5, NaN, 1e6})`：真 `challengeGuardian()` 走 `settle()` 看道源。
 *
 * ## 发现
 *
 * - **F25（真缺陷，本轮已修，坏档路径）**：`worldRun.starFavor` 是持久化字段，
 *   修形没管它，`settle()` 又无条件 `run.starFavor ?? 1` 乘进道源。手改/半损坏档
 *   塞 `starFavor: 1e6` 后，赤炎天（`starTied` 为假）破界从 60 道源变成
 *   60,000,000；`0` 则把星陨天的底赏乘成 0。修复两处：
 *   `stores/endgame.ts` 修形把 starFavor 夹成有限且 ∈[1, 1.25]；
 *   `expedition.ts` 结算按 `world.starTied ? clamp(1,1.25,starFavor??1) : 1`
 *   —— 不能只信持久化。正常路径（UI 只传 `starTied && 相合日`）不受影响。
 * - **守卫**：28 日全周期、四界各 7 日、跨界秒偏移；44 处地界 × 28 日的得利判定；
 *   非 starTied 世界即使 `starBoon=true` 也只存 1；星陨天真结算 ×1 / ×1.25。
 *
 * 边界（不另计）：离线结算整段只用结算那一刻的游戏日（`offline.ts:381` 的注释与
 * `astronomy.spec` 的在线/离线同源判据都按此口径）；`totalPlaySec` 由 game.store
 * 修形成有限非负，故 `todayMansion(NaN)` 不可达 —— 本文件只钉住修形这一跳。
 */
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import type { WorldId, WorldRunState } from "@/types";
import { resetPinia } from "@/test/specKit";
import { CELESTIAL_WORLDS, EXPEDITION_GUARDIAN_LAYER } from "@/data/endgame";
import { REGIONS } from "@/data/regions";
import { MAX_MAJOR, worldOf } from "@/data/realms";
import { MANSIONS } from "@/data/xiangxiu";
import { MANSION_EVENT_LUCK, SECS_PER_DAY, SUB_LEVELS } from "@/data/constants";
import { useEndgameStore } from "@/stores/endgame";
import { useGameStore } from "@/stores/game";
import { usePlayerStore } from "@/stores/player";
import { exploreEventChance } from "@/core/exploration";
import { challengeGuardian, startWorldExpedition } from "@/core/expedition";
import {
  favoredWorld,
  isFavoredRegion,
  mansionEventLuck,
  mansionOfDay,
  starFavorAligned,
  todayMansion,
} from "@/core/astronomy";

const DAY = SECS_PER_DAY;
const WORLDS: WorldId[] = ["mortal", "immortal", "god", "chaos"];
const STAR_TIED = CELESTIAL_WORLDS.find((w) => w.id === "xingyun")!;
const PLAIN = CELESTIAL_WORLDS.find((w) => w.id === "chiyan")!;

/** 一处属于每个界域的地界 —— 四界都有，判据才不空转（缺失由用例里断言） */
const REGION_OF = new Map<WorldId, string>();
for (const w of WORLDS) {
  const region = REGIONS.find((r) => worldOf(r.minRealm).id === w);
  if (region) REGION_OF.set(w, region.id);
}

/** 把游戏日钉到第 `day` 天（天由总秒数派生） */
function atDay(day: number): number {
  return day * DAY + 123;
}

/**
 * 造一个「只差最后一战」的远征，让真 `challengeGuardian()` 走真 `settle()`。
 * 境界取到顶，确保这一战必过（否则这条判据量的是胜负，不是乘数）。
 */
function settleAtGuardian(
  worldId: string,
  starFavor: number | undefined,
): {
  reward: number;
  daoSource: number;
  outcome: string | undefined;
} {
  resetPinia();
  const player = usePlayerStore();
  player.major = MAX_MAJOR;
  player.sub = SUB_LEVELS - 1;
  const endgame = useEndgameStore();
  endgame.daoPath = "sword";
  endgame.daoSource = 0;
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
    ...(starFavor === undefined ? {} : { starFavor }),
  } as unknown as WorldRunState;
  const out = challengeGuardian();
  return {
    reward: out?.rewardDaoSource ?? -1,
    daoSource: endgame.daoSource,
    outcome: out?.type,
  };
}

describe("星象 · 二十八宿全周期（输入空间 ①）", () => {
  beforeEach(resetPinia);

  it("守卫 · 同一天内任意秒都同宿；日界前后各归各日；28 日一循环", () => {
    const seen = new Set<string>();
    for (let day = 0; day < MANSIONS.length; day += 1) {
      const start = day * DAY;
      expect(todayMansion(start).name, `第 ${day} 天零点`).toBe(mansionOfDay(day).name);
      expect(todayMansion(start + DAY - 1).name, `第 ${day} 天最后一秒`).toBe(
        mansionOfDay(day).name,
      );
      expect(todayMansion(start + Math.floor(DAY / 2)).name, `第 ${day} 天正午`).toBe(
        mansionOfDay(day).name,
      );
      expect(todayMansion(start - 1).name, `第 ${day} 天前一秒落到了别的宿`).toBe(
        mansionOfDay(day - 1).name,
      );
      expect(todayMansion((day + MANSIONS.length) * DAY).name, "28 日后不是同一宿").toBe(
        mansionOfDay(day).name,
      );
      seen.add(mansionOfDay(day).name);
    }
    expect(seen.size, "28 日没有覆盖全部星宿").toBe(MANSIONS.length);
  });

  it("守卫 · 四象各 7 日、每界恰好 7/28 日得利，且判定确定", () => {
    for (const world of WORLDS) {
      let aligned = 0;
      for (let day = 0; day < MANSIONS.length; day += 1) {
        const secs = atDay(day);
        const expectAligned = favoredWorld(todayMansion(secs)) === world;
        expect(starFavorAligned(secs, world), `第 ${day} 天 ${world} 的相合判定`).toBe(
          expectAligned,
        );
        // 同一输入重复算必须一致（确定性）
        expect(starFavorAligned(secs, world)).toBe(starFavorAligned(secs, world));
        if (expectAligned) aligned += 1;
      }
      expect(aligned, `${world} 不是 7/28 日得利`).toBe(7);
    }
    // 同一天恰好一方得利 —— 四象不会同时指向两个界域
    const favoredToday = WORLDS.filter((w) => starFavorAligned(atDay(0), w));
    expect(favoredToday.length, "同一天不是恰好一方得利").toBe(1);
  });

  it("守卫 · 44 处地界 × 28 日：得利与际遇加成同由一个 worldOf(minRealm) 判定", () => {
    let checkedCells = 0;
    const wrong: string[] = [];
    for (let day = 0; day < MANSIONS.length; day += 1) {
      const secs = atDay(day);
      const favored = favoredWorld(todayMansion(secs));
      for (const region of REGIONS) {
        const regionWorld = worldOf(region.minRealm).id;
        const should = regionWorld === favored;
        const isFavored = isFavoredRegion(region.id, secs);
        const luck = mansionEventLuck(region.id, secs);
        checkedCells += 1;
        if (isFavored !== should || luck !== (should ? MANSION_EVENT_LUCK : 0)) {
          wrong.push(`${region.name}@第${day}天：应${should ? "得利" : "不得利"}，读数 ${luck}`);
        }
      }
    }
    expect(checkedCells, "地界 × 日 的格子数不足 —— 判据空转").toBe(
      REGIONS.length * MANSIONS.length,
    );
    expect(wrong, "得利判定与界域归属不一致").toEqual([]);

    // 概率增量是「× (1 + LUCK)」而非「× LUCK」：同一天得利地与不得利地的比值
    const day = 9; // 任意一天：四界各 7 日，总有一界当值
    const secs = atDay(day);
    expect(REGION_OF.size, "四界没有各自的地界样本 —— 判据取样不全").toBe(4);
    const favoredWorldId = favoredWorld(todayMansion(secs));
    const favoredRegion = REGION_OF.get(favoredWorldId)!;
    const otherWorld = WORLDS.find((w) => w !== favoredWorldId)!;
    const otherRegion = REGION_OF.get(otherWorld)!;
    const ratio =
      exploreEventChance(favoredRegion, {}, secs) / exploreEventChance(otherRegion, {}, secs);
    expect(ratio, "得利地的际遇概率比例与 MANSION_EVENT_LUCK 不同源").toBeCloseTo(
      1 + MANSION_EVENT_LUCK,
      12,
    );
    expect(mansionEventLuck("nope", secs), "认不得的地界不许给利").toBe(0);
    expect(isFavoredRegion("nope", secs)).toBe(false);
  });
});

describe("星象 · starTied 道源乘数的入账（输入空间 ③，F25 回归）", () => {
  beforeEach(resetPinia);
  afterEach(resetPinia);

  it("F25 · 坏档 starFavor 先被修形夹回 [1, 1.25]（有限、非负）", () => {
    const endgame = useEndgameStore();
    for (const raw of [1e6, 0, -5, NaN, Number.POSITIVE_INFINITY]) {
      endgame.worldRun = {
        worldId: "chiyan",
        pactId: null,
        gateId: null,
        layer: EXPEDITION_GUARDIAN_LAYER,
        bonus: 0,
        rows: [],
        carriedHpPct: 1,
        totalRounds: 0,
        winStacks: 0,
        starFavor: raw,
      } as unknown as WorldRunState;
      endgame.sanitize();
      const fixed = endgame.worldRun?.starFavor;
      expect(Number.isFinite(fixed), `starFavor=${String(raw)} 修形后仍非有限`).toBe(true);
      expect(fixed, `starFavor=${String(raw)} 修形后越界`).toBeGreaterThanOrEqual(1);
      expect(fixed, `starFavor=${String(raw)} 修形后越界`).toBeLessThanOrEqual(1.25);
    }
  });

  it("F25 · 非 starTied 世界：坏档乘数不许进结算（赤炎天仍是 60 道源）", () => {
    const base = PLAIN.rewardDaoSource;
    for (const raw of [1e6, 1.25]) {
      const settled = settleAtGuardian("chiyan", raw);
      expect(settled.outcome, "界主战没有打赢 —— 这条判据量的是胜负，不是乘数").toBe("cleared");
      expect(settled.reward, `赤炎天（非 starTied）被乘数 ${raw} 放大了`).toBe(base);
      expect(settled.daoSource).toBe(base);
    }
    // 正常路径：starFavor=1 时逐位相同
    expect(settleAtGuardian("chiyan", 1).reward).toBe(base);
  });

  it("F25 · starTied 世界：坏档乘数被夹到 [1, 1.25]，0 / 负值不许把底赏吃掉", () => {
    const base = STAR_TIED.rewardDaoSource;
    expect(settleAtGuardian("xingyun", 1).reward, "正常日的底赏不对").toBe(base);
    expect(settleAtGuardian("xingyun", 1.25).reward, "相合日的 ×1.25 没有入账").toBe(
      Math.floor(base * 1.25),
    );
    for (const raw of [1e6, 0, -5, NaN]) {
      const settled = settleAtGuardian("xingyun", raw);
      expect(settled.outcome, "界主战没有打赢 —— 这条判据量的是胜负，不是乘数").toBe("cleared");
      expect(settled.reward, `starTied 世界的 starFavor=${String(raw)} 没有被夹住`).toBe(
        Math.floor(base * Math.min(1.25, Math.max(1, Number.isFinite(raw) ? raw : 1))),
      );
    }
    // 中间值（坏档但落在合法区间）按原值算，不另行取整成 1 或 1.25
    expect(settleAtGuardian("xingyun", 1.1).reward).toBe(Math.floor(base * 1.1));
  });

  it("守卫 · 正常启程只给 starTied 世界存乘数；非 starTied 即使传 true 也是 1", () => {
    const startRun = (worldId: string, boon: boolean): number | undefined => {
      resetPinia();
      const player = usePlayerStore();
      player.major = MAX_MAJOR;
      player.sub = SUB_LEVELS - 1;
      const endgame = useEndgameStore();
      endgame.daoPath = "sword";
      endgame.daoSource = 1e9;
      const out = startWorldExpedition(worldId, null, null, boon);
      expect(out, `${worldId} 启程被拒`).not.toBeNull();
      expect(endgame.worldRun, `${worldId} 入界战即败 —— 夹具没走到在途`).not.toBeNull();
      return endgame.worldRun?.starFavor;
    };
    expect(startRun("chiyan", true), "非 starTied 世界被写入了星象乘数").toBe(1);
    expect(startRun("chiyan", false)).toBe(1);
    expect(startRun("xingyun", true), "starTied 世界相合日没有存 ×1.25").toBe(1.25);
    expect(startRun("xingyun", false), "starTied 世界寻常日被存了乘数").toBe(1);
    // 数据侧：星象钩子只挂在这一个世界
    expect(CELESTIAL_WORLDS.filter((w) => w.starTied).map((w) => w.id)).toEqual(["xingyun"]);
  });

  it("边界 · totalPlaySec 由 game.store 修形成有限非负，故 todayMansion 不会收到 NaN", () => {
    const game = useGameStore();
    game.totalPlaySec = NaN;
    game.sanitize();
    expect(game.totalPlaySec, "坏档的游戏总秒数没有修形").toBe(0);
    expect(Number.isFinite(game.totalPlaySec)).toBe(true);
    expect(() => todayMansion(game.totalPlaySec)).not.toThrow();
    expect(todayMansion(game.totalPlaySec).name).toBe(mansionOfDay(0).name);
  });
});
