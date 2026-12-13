/* oxlint-disable no-console -- 基准脚本的产出就是给人看的读数 */
/**
 * 离线归来结算基准 —— 一次回归要等多久。
 *
 * 用法(仓库根):
 *   bun run bench:offline
 *
 * 口径:真 Pinia + 真 store;1h/12h/60h 各 3 次取中位;只测 settleOffline 本身,
 * 不含首屏/存档水合。历史 12h 是常见挂机档,60h 接近上限。
 */
import { performance } from "node:perf_hooks";
import { createPinia, setActivePinia } from "pinia";
import { settleOffline } from "../src/core/offline.ts";
import { useGameStore } from "../src/stores/game.ts";
import { usePlayerStore } from "../src/stores/player.ts";
import { useAdventureStore } from "../src/stores/adventure.ts";
import { useResourcesStore } from "../src/stores/resources.ts";
import { useDongfuStore } from "../src/stores/dongfu.ts";
import { REGIONS } from "../src/data/regions.ts";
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
