/**
 * 离线结算 · 深层状态组合下的账目闭合
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * `offlineFuzz.spec` 已经在「境界 × 区域 × 出行方式 × 时长 × 洞府 × 偏向」120 组上
 * 守了「不抛错、不出 NaN、场次自洽」；`offlineScope.spec` 守「在途内容不被离线推进」；
 * `offlineResidual / offlineRewardFactors / offlineParity` 守具体几条行为。
 *
 * 但它们都没有把这些维度**叠在一起**，也没有直接量「归来卷轴报的数 = 这几笔账的真实
 * 增量」与「会话字段的闭合」。本文件补的是这两个读数：
 *
 * ```text
 *   状态维度   20~200 小时 × 境界 0~20 × 44 地界 × 4 出行 × 有无偏向
 *            × 历练会话在/不在途（endsAt 在 now 前后）
 *            × 挂着一个待结算际遇（默认事件 / 带灵兽/丹药的事件）
 *            × 带时效 buff（含已过期/未过期）
 *            × 已佩法宝 × 有灵兽 × 有宿敌 × 远征在途 × 秘境在途
 *            × 大道尽头（exp 拉到 expReq）
 *   判据     · 不抛错；summary 的每个数有限（资源类非负）
 *            · summary.stone/exp/herb/ore/page/dust/wudao = store 的真实前后增量
 *            · cappedSeconds ≤ seconds；battles/wins/bossWins 自洽
 *            · 会话未结束时：wins/losses/events 的增量 = summary 的对应项
 * ```
 *
 * 这一组当前**没有反例**（见 `docs/verification/property-tests.md` 的 F6）：
 * 它给「离线这一笔账与 store 增量同源」补上了一条此前只靠构造代码隐含的判据。
 *
 * ## 边界
 *
 * - 随机源只用来**造状态**，不用来断言收益数值；结算内部仍读全局 rng（掉落/际遇），
 *   故判据只守结构性不变量，不比较两次运行的具体产出。
 * - 时间用同一个 `now` 做锚，`lastActiveAt` 一律由它反推，不依赖今天几号。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import type { OfflineSummary } from "@/types";
import { settleOffline } from "@/core/offline";
import { BIAS_POOL } from "@/core/mortalBias";
import { gn, toNum } from "@/utils/gnum";
import { useAdventureStore } from "@/stores/adventure";
import { useCultivationStore } from "@/stores/cultivation";
import { useDongfuStore } from "@/stores/dongfu";
import { useEndgameStore } from "@/stores/endgame";
import { useGameStore } from "@/stores/game";
import { useInventoryStore } from "@/stores/inventory";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useUiStore } from "@/stores/ui";
import { REGIONS } from "@/data/regions";

const FUZZ_SEED = 20261213;
const RUNS = 120;

/** 线性同余：固定种子 → 固定序列（结算内部仍用全局 rng，这里只负责造状态） */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
function int(r: () => number, lo: number, hi: number): number {
  return lo + Math.floor(r() * (hi - lo + 1));
}
function pick<T>(r: () => number, arr: readonly T[]): T {
  return arr[Math.floor(r() * arr.length)]!;
}

const MODES = ["normal", "deep", "risky", "prolonged"] as const;
/** 默认通用际遇 + 一条带灵兽效果的事件：离线路径要能处理「会改身份」的待结算事件 */
const PENDING_EVENTS = ["ev_spring", "ev_chess", "ev_wounded_beast", null] as const;
const BUFFS = ["buff_juling", "curse_xinmo", "injury"] as const;

function relativeOrEqual(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(a), Math.abs(b));
}

describe("离线结算 · 120 组深层状态", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("归来卷轴与 store 增量同源；会话字段闭合；不抛错不出脏数", () => {
    const rand = lcg(FUZZ_SEED);
    const fails: string[] = [];
    let withBattles = 0;
    let continued = 0;
    let withPending = 0;
    let withBuff = 0;
    let maxRealm = 0;

    for (let i = 0; i < RUNS; i += 1) {
      setActivePinia(createPinia());
      useUiStore();
      const game = useGameStore();
      const player = usePlayerStore();
      const adventure = useAdventureStore();
      const resources = useResourcesStore();
      const dongfu = useDongfuStore();
      const cultivation = useCultivationStore();
      const inventory = useInventoryStore();
      const endgame = useEndgameStore();

      const now = Date.now();
      const hours = 0.02 + rand() * 199.98;
      const major = i % 12 === 0 ? 20 : int(rand, 0, 20);
      const region = pick(rand, REGIONS);
      const mode = pick(rand, MODES);
      game.markStarted();
      game.lastActiveAt = now - hours * 3600_000;
      game.totalPlaySec = int(rand, 0, 1_000_000);
      player.initCharacter("深档探针", { roots: [] } as never);
      player.major = major;
      player.sub = int(rand, 0, 9);
      player.age = 1 + rand() * 100;
      resources.setQi(0, player.qiCapValue);
      resources.spiritStone = gn(0);
      dongfu.setLevel("mansion", int(rand, 0, 8));

      // 在途历练：endsAt 落在 now 前后各半 —— 前者会被离线推完，后者要接着记
      const endsAt = now + (rand() < 0.5 ? -1 : 1) * rand() * hours * 3600_000;
      adventure.setSession({
        regionId: region.id,
        mode,
        startedAt: game.lastActiveAt,
        endsAt,
        nextBattleAt: 0,
        wins: int(rand, 0, 5),
        losses: int(rand, 0, 3),
        events: 0,
        stoneGain: gn(0),
        expGain: gn(0),
        itemGain: 0,
        wudaoGain: 0,
        dustGain: 0,
      } as never);
      adventure.setMortalWorld(
        rand() < 0.5 ? null : ({ bias: pick(rand, BIAS_POOL), chain: [] } as never),
      );

      const pending = pick(rand, PENDING_EVENTS);
      if (pending) {
        adventure.setPendingEvent(pending, now - rand() * 20_000);
        withPending += 1;
      }
      let hasBuff = false;
      if (rand() < 0.5) {
        cultivation.addBuff(pick(rand, BUFFS), now - int(rand, 0, 4000) * 1000);
        withBuff += 1;
        hasBuff = true;
      }
      if (rand() < 0.3) {
        inventory.addArtifact("af_youming");
        inventory.toggleArtifact("af_youming", 2);
      }
      // 直写槽位：本组测离线结算的范围，不测唤伴入口（B82 的拥有性守卫）
      if (rand() < 0.3) player.petId = "pet_qingyu";
      if (rand() < 0.3) {
        player.setNemeses([
          {
            enemyId: "e_wolf",
            enemyName: "灰狼",
            regionId: region.id,
            lossCount: 1,
          },
        ]);
      }
      if (rand() < 0.3) {
        player.secretRealm = {
          realmId: "sr_kurong",
          enteredAt: now - 10_000,
          layer: 1,
          wins: 0,
          losses: 0,
          spoils: [],
          rules: [],
          carriedHpPct: 1,
          finished: false,
        } as never;
      }
      if (rand() < 0.3) endgame.worldRun = { worldId: "void" } as never;
      if (major >= 20) {
        // 真到大道尽头：只有 major=20 且 sub=9，routeCultGain 才会把这一夜修为熔作道源
        player.sub = 9;
        player.exp = player.expReq;
        maxRealm += 1;
      }

      const before = {
        stone: { ...resources.spiritStone },
        exp: { ...player.exp },
        herb: resources.herb,
        ore: resources.ore,
        page: resources.page,
        dust: resources.dust,
        wudao: resources.wudao,
        session: adventure.session ? { ...adventure.session } : null,
      };
      const where =
        `#${i} major=${major} ${region.id}/${mode}/${hours.toFixed(2)}h ` +
        `pending=${pending ?? "无"} buff=${hasBuff ? "有" : "无"}`;

      let summary: OfflineSummary | null = null;
      try {
        summary = settleOffline(now);
      } catch (err) {
        fails.push(`${where} 抛错:${(err as Error).message}`);
        continue;
      }
      if (!summary) {
        fails.push(`${where} 结算返回 null（started=true、未死、时长 > 1 秒）`);
        continue;
      }
      const s = summary;
      if (!Number.isFinite(s.seconds) || s.seconds <= 0)
        fails.push(`${where} seconds=${s.seconds}`);
      if (!(s.cappedSeconds <= s.seconds + 1)) {
        fails.push(`${where} cappedSeconds=${s.cappedSeconds} > seconds=${s.seconds}`);
      }
      if (!Number.isFinite(s.ageYears) || s.ageYears < 0) {
        fails.push(`${where} ageYears=${s.ageYears}`);
      }
      // 资源类读数不许为负；灵石/修为只要求有限（待结算事件可能先付一笔灵石）
      for (const [name, value] of [
        ["qi", s.qi],
        ["herb", s.herb],
        ["ore", s.ore],
        ["page", s.page],
        ["dust", s.dust],
        ["wudao", s.wudao],
      ] as const) {
        if (!Number.isFinite(value) || value < 0) fails.push(`${where} summary.${name}=${value}`);
      }
      for (const [name, value] of [
        ["stone", s.stone],
        ["exp", s.exp],
      ] as const) {
        if (!Number.isFinite(toNum(value))) fails.push(`${where} summary.${name} 非有限`);
      }
      if (s.battles < 0 || s.wins < 0 || s.wins > s.battles) {
        fails.push(`${where} 普通战场次不自洽 ${s.wins}/${s.battles}`);
      }
      if (s.bossBattles < 0 || s.bossWins < 0 || s.bossWins > s.bossBattles) {
        fails.push(`${where} 首领场次不自洽 ${s.bossWins}/${s.bossBattles}`);
      }
      if (s.events < 0 || !Number.isInteger(s.events)) fails.push(`${where} events=${s.events}`);

      // 归来卷轴报的数 = store 的真实前后增量（同源）
      const stoneDelta = toNum(resources.spiritStone) - toNum(before.stone);
      if (!relativeOrEqual(toNum(s.stone), stoneDelta)) {
        fails.push(`${where} stone 增量 ${toNum(s.stone)} ≠ 实际 ${stoneDelta}`);
      }
      const expDelta = toNum(player.exp) - toNum(before.exp);
      if (!relativeOrEqual(toNum(s.exp), expDelta)) {
        fails.push(`${where} exp 增量 ${toNum(s.exp)} ≠ 实际 ${expDelta}`);
      }
      for (const [name, value, expected] of [
        ["herb", s.herb, resources.herb - before.herb],
        ["ore", s.ore, resources.ore - before.ore],
        ["page", s.page, resources.page - before.page],
        ["dust", s.dust, resources.dust - before.dust],
        ["wudao", s.wudao, resources.wudao - before.wudao],
      ] as const) {
        if (value !== expected) fails.push(`${where} summary.${name}=${value} ≠ 实际 ${expected}`);
      }

      // 会话未结束：本段该记的场次/际遇必须原样并进这趟的账
      const after = adventure.session;
      if (after) {
        continued += 1;
        const old = before.session;
        if (old) {
          if (after.wins - old.wins !== s.wins + s.bossWins) {
            fails.push(
              `${where} 会话胜场 +${after.wins - old.wins} ≠ 普通 ${s.wins} + 首领 ${s.bossWins}`,
            );
          }
          const lossDelta = s.battles - s.wins + (s.bossBattles - s.bossWins);
          if (after.losses - old.losses !== lossDelta) {
            fails.push(`${where} 会话败场 +${after.losses - old.losses} ≠ ${lossDelta}`);
          }
          if (after.events - old.events !== s.events) {
            fails.push(`${where} 会话际遇 +${after.events - old.events} ≠ ${s.events}`);
          }
          if (toNum(after.stoneGain) < toNum(old.stoneGain)) {
            fails.push(`${where} 会话 stoneGain 回退了`);
          }
          if (toNum(after.expGain) < toNum(old.expGain)) {
            fails.push(`${where} 会话 expGain 回退了`);
          }
        }
      }
      if (s.battles + s.bossBattles > 0) withBattles += 1;
    }

    expect(fails.slice(0, 8), "离线结算的账目/闭环对不上").toEqual([]);
    // 防空转：深层组合的每个维度都要真的被走到
    expect(withBattles, "120 组里没有一组打出过战斗").toBeGreaterThan(30);
    expect(continued, "没有一组历练会话被接着记 —— 夹具没造出在途会话").toBeGreaterThan(15);
    expect(withPending, "没有一组带待结算际遇").toBeGreaterThan(15);
    expect(withBuff, "没有一组带时效 buff").toBeGreaterThan(15);
    expect(maxRealm, "没有一组落在大道尽头").toBeGreaterThan(3);
  });
});
