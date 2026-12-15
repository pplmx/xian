/* oxlint-disable no-console -- 基准脚本的产出就是给人看的读数 */
/**
 * 离线归来结算基准 —— 一次回归要等多久。
 *
 * 用法(仓库根):
 *   bun run bench:offline                 # 稀疏档:1h/12h/60h(无镇压、无在途历练)
 *   BENCH_LATE=1 bun run bench:offline    # 追加终局全开档 72h(44 区镇压 + 120 件满包 + 全图鉴)
 *
 * 口径:真 Pinia + 真 store;各时长 3 次(终局档 7 次)取中位/P95;只测 settleOffline
 * 本身,不含首屏/存档水合。历史 12h 是常见挂机档,60h 接近上限。
 *
 * 两个档位**不能互相替代**:稀疏档没有镇压收益,也就没有「逐件生成并折作器灵尘」
 * 的那条链;终局玩家 72h 归来的真实成本由那条链主导(见 docs/verification/performance.md)。
 */
import { performance } from "node:perf_hooks";
import { createPinia, setActivePinia } from "pinia";
import { settleOffline } from "../src/core/offline.ts";
import { useGameStore } from "../src/stores/game.ts";
import { usePlayerStore } from "../src/stores/player.ts";
import { useAdventureStore } from "../src/stores/adventure.ts";
import { useResourcesStore } from "../src/stores/resources.ts";
import { useDongfuStore } from "../src/stores/dongfu.ts";
import { useInventoryStore } from "../src/stores/inventory.ts";
import { useLoreStore } from "../src/stores/lore.ts";
import { REGIONS } from "../src/data/regions.ts";
import { MAX_MAJOR } from "../src/data/realms.ts";
import { EQUIPMENT_TEMPLATES } from "../src/data/equipment.ts";
import { gn } from "../src/utils/gnum.ts";

function setup(hours) {
  setActivePinia(createPinia());
  const game = useGameStore();
  const player = usePlayerStore();
  const adventure = useAdventureStore();
  const resources = useResourcesStore();
  const dongfu = useDongfuStore();
  game.markStarted();
  game.lastActiveAt = Date.now() - hours * 3600_000;
  game.totalPlaySec = 3600;
  player.major = 8;
  player.sub = 3;
  player.exp = gn(0);
  resources.setQi(0, player.qiCapValue);
  resources.spiritStone = gn(0);
  dongfu.setLevel("mansion", 3);
  dongfu.setLevel("field", 4);
  adventure.setSession({
    regionId: REGIONS[5].id,
    mode: "normal",
    startedAt: Date.now() - hours * 3600_000,
    endsAt: Date.now() + 999 * 3600_000,
    nextBattleAt: 0,
    wins: 0,
    losses: 0,
    events: 0,
    stoneGain: gn(0),
    expGain: gn(0),
    itemGain: 0,
    wudaoGain: 0,
    dustGain: 0,
  });
  adventure.setMortalWorld(null);
}

function median(xs) {
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function p95(xs) {
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)];
}

/**
 * 终局全开档:44 处地界全镇压(任期 40 天)+ 长线云游在途 + 洞府满级(72h 上限)
 * + 120 件同档装备的满包(词条 roll 混档,否则「词条近满」会把整包判成值得留,
 * 腾位路径失真)+ 全模板图鉴(288 条,rememberEquip 的重建成本以它为前提)。
 */
function setupLate(hours) {
  setup(hours);
  const now = Date.now();
  const player = usePlayerStore();
  const dongfu = useDongfuStore();
  const adventure = useAdventureStore();
  const inventory = useInventoryStore();
  const lore = useLoreStore();
  const regionIds = REGIONS.map((region) => region.id);
  player.major = MAX_MAJOR;
  player.sub = 0;
  player.age = 1200;
  player.exp = { m: 9, e: 30 };
  player.suppressedRegions = regionIds;
  player.suppressQualified = regionIds;
  player.suppressedSince = Object.fromEntries(regionIds.map((id) => [id, now - 40 * 86_400_000]));
  player.regionStats = Object.fromEntries(
    regionIds.map((id) => [
      id,
      {
        totalFights: 200,
        avgRounds: 2,
        avgDamageTakenPct: 0.02,
        consecutiveWins: 40,
        lastUpdateAt: now - 3_600_000,
      },
    ]),
  );
  for (const id of ["mansion", "array", "alchemy", "forge", "field", "library", "beast"]) {
    dongfu.setLevel(id, id === "mansion" ? 6 : 8);
  }
  adventure.setSession({
    regionId: "hongmeng",
    mode: "prolonged",
    startedAt: now - 3_600_000,
    endsAt: now + 3 * 3_600_000,
    nextBattleAt: now + 12_000,
    wins: 40,
    losses: 2,
    events: 3,
    stoneGain: gn(0),
    expGain: gn(0),
    itemGain: 0,
    wudaoGain: 0,
    dustGain: 0,
  });
  const templates = EQUIPMENT_TEMPLATES.filter((template) => template.tier === 30);
  const qualities = ["mortal", "spirit", "earth", "heaven", "profound", "immortal"];
  const affixIds = ["low2", "atk3", "crit2"];
  inventory.$patch({
    items: Array.from({ length: 120 }, (_, i) => ({
      uid: `late_${i}`,
      templateId: templates[i % templates.length].id,
      quality: qualities[i % qualities.length],
      tier: 30,
      level: i % 10,
      affixes: [{ id: affixIds[i % affixIds.length], roll: 0.2 + (i % 7) * 0.1 }],
    })),
  });
  lore.$patch({
    equipLore: Object.fromEntries(
      EQUIPMENT_TEMPLATES.map((template) => [template.id, { q: 4, t: 30, u: 0 }]),
    ),
  });
}

if (process.env.BENCH_LATE === "1") {
  const times = [];
  let summaryText = "";
  for (let i = 0; i < 7; i += 1) {
    setupLate(72);
    const t = performance.now();
    const summary = settleOffline(Date.now());
    times.push(performance.now() - t);
    if (!summary) console.log("  ! 终局 72h 未结算出卷轴");
    else if (i === 0) {
      summaryText =
        `battles=${summary.battles} wins=${summary.wins} events=${summary.events} ` +
        `equipment=${summary.equipment.length} notes=${summary.notes.length}`;
    }
  }
  console.log(
    `  终局全开 72h: ${median(times).toFixed(1)}ms 中位 · ${p95(times).toFixed(1)}ms p95 ` +
      `(${times.map((x) => x.toFixed(1)).join(" / ")})`,
  );
  console.log(`  摘要: ${summaryText}`);
}

for (const hours of [1, 12, 60]) {
  const times = [];
  for (let i = 0; i < 3; i += 1) {
    setup(hours);
    const t = performance.now();
    const summary = settleOffline(Date.now());
    times.push(performance.now() - t);
    if (!summary) console.log(`  ! ${hours}h 未结算出卷轴`);
  }
  console.log(
    `  ${hours}h: ${median(times).toFixed(1)}ms 中位 (${times.map((x) => x.toFixed(1)).join(" / ")})`,
  );
}
