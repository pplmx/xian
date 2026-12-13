/* oxlint-disable no-console -- 基准脚本的产出就是给人看的读数 */
/**
 * 自写挑战裁判基准 —— 首次验证 vs 同草稿重复验证。
 *
 * 用法(仓库根):
 *   bun run bench:challenge
 *
 * 同一份草稿的裁判是确定性的；面板来回切换或每日天道重开时，重复验证应命中缓存。
 * 这里分别量「五个世界首次」与「同一批草稿立刻再问一次」。
 */
import { performance } from "node:perf_hooks";
import { verifyChallenge } from "../src/core/challenge.ts";
import { CELESTIAL_WORLDS } from "../src/data/endgame.ts";

const drafts = CELESTIAL_WORLDS.map((w) => ({
  worldId: w.id,
  mutatorIds: [],
  pactId: null,
  name: "bench",
}));

function time(label, fn) {
  const t = performance.now();
  const out = drafts.map(fn);
  const ms = performance.now() - t;
  console.log(`  ${label}: ${ms.toFixed(2)}ms (${(ms / drafts.length).toFixed(2)}ms/次)`);
  return out;
}

const first = time("首次验证", (d) => verifyChallenge(d));
const second = time("同草稿重复验证", (d) => verifyChallenge(d));
const same = first.every((v, i) => JSON.stringify(v) === JSON.stringify(second[i]));
console.log(`  ${same ? "✓" : "✗"} 重复结果一致`);
