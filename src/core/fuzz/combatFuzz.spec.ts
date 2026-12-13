/**
 * 战斗状态 · 复合构筑下的可观察契约（以及既有的形式化网格没扫到的那几条对账）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * `formal/combatStateLaws.spec` 在 4 种玩家强度 × 4 种敌档 × 4 档规则上扫了 864 场，
 * 守的是回合上限、终局分类、血量百分比、遥测上下界、治疗守恒。它的输入是**受控**的：
 * 无法宝、无组合技、无技能 effect、无 Boss 阶段、无「每隔 N 回合」规则。
 *
 * 真实战报是这些东西叠在一起。本文件用固定种子生成 500 场复合构筑：
 * 随机词条（含闪避/命中/吸血/反击/连击/震慑/首击/斩杀）、0~3 个带 effect 的技能、
 * 0~2 件真实法宝、三种组合技、铁壁共鸣、Boss 阶段、`perRounds` 规则与随机规则参数。
 * 除既有契约外，再补四条**战报行 ↔ 遥测计数**的对账（既有判据没有量过）：
 *
 *   · 双方 `dealt` 与对方 `taken` 必须逐值相等（每一笔伤害都记在两边）；
 *   · 闪避行数 = 双方 `dodges` 之和，且 `missedHits` 与对方 `dodges` 互为镜像；
 *   · 会心行数 = 双方 `crits` 之和；
 *   · 反击/连击/法宝/长生印的 proc 行数 = 对应计数器（`counters` / `combos` /
 *     `artifactProcs` / `atkRamp.procs`）。
 *
 * 这一组当前**没有反例**（见 `docs/verification/property-tests.md` 的 F6）：
 * 它把「复合构筑下这些计数器与战报还对不对得上」从无判据变成有判据。
 *
 * ## 边界
 *
 * - `maxRounds <= 0`、负的 `damageReduction` 等**不在数据可达域内**的规则参数没有
 *   当作反例：`CombatRules` 是公开参数，但产品里的来源（天时/道途/天界/试炼）都写
 *   正整数与比例。这里随机的是可达形状，不是任意畸形值。
 * - 随机是固定种子（`mulberry32(FUZZ_SEED)`），同一份输入序列每次都一样；失败信息
 *   带 `#i / seed / power / enemy`，可单独重跑定位。
 */
import { describe, expect, it } from "vite-plus/test";
import type { CombatRules, StatMods } from "@/types";
import { ARTIFACTS } from "@/data/artifacts";
import { ENEMIES } from "@/data/enemies";
import { makeEnemySnap, resolveCombat } from "@/core/combat";
import { toNum } from "@/utils/gnum";
import { mulberry32, RandomService } from "@/utils/random";
import { playerSnap } from "@/test/specKit";

const FUZZ_SEED = 987654321;
const RUNS = 500;

function int(r: () => number, lo: number, hi: number): number {
  return lo + Math.floor(r() * (hi - lo + 1));
}
function pick<T>(r: () => number, arr: readonly T[]): T {
  return arr[Math.floor(r() * arr.length)]!;
}

/** 真实 StatMods 里能出现在玩家/敌人身上的词条（含正负，模拟加成与减益） */
const MOD_KEYS = [
  "damageBonus",
  "damageReduction",
  "critRate",
  "critDamage",
  "lifesteal",
  "dodgeRate",
  "accuracy",
  "counterRate",
  "counterDamage",
  "comboRate",
  "comboDamage",
  "stunRate",
  "lowHpDamage",
  "fullHpDamage",
  "executeDamage",
  "firstStrike",
  "shieldPower",
  "regenPerRound",
  "overhealShield",
  "armorPen",
  "lowHpReduction",
  "shieldOnStart",
  "explorationSpeed",
] as const;

const SKILL_EFFECTS = [undefined, "pierce", "multi", "stun", "drain", "shield", "bleed"] as const;
const COMBO_ARTS = [undefined, "xuangang", "kuze", "fenglian"] as const;

interface Observed {
  battles: number;
  dodgeLines: number;
  critLines: number;
  counterLines: number;
  comboLines: number;
  artifactProcs: number;
  perRoundsBattles: number;
  bossPhaseBattles: number;
  absorbedBattles: number;
}

describe("战斗状态 · 500 场复合构筑", () => {
  it("战报、遥测与计数器逐场对账", () => {
    const r = mulberry32(FUZZ_SEED);
    const seen: Observed = {
      battles: 0,
      dodgeLines: 0,
      critLines: 0,
      counterLines: 0,
      comboLines: 0,
      artifactProcs: 0,
      perRoundsBattles: 0,
      bossPhaseBattles: 0,
      absorbedBattles: 0,
    };
    const fails: string[] = [];

    for (let i = 0; i < RUNS; i += 1) {
      const seed = int(r, 1, 0xffffffff);
      const power = pick(r, [0.3, 0.7, 1, 2, 5, 10]);
      const p = playerSnap(power);
      const mods: StatMods = {};
      for (const key of MOD_KEYS) {
        if (r() < 0.45) mods[key] = Math.round((r() * 0.8 - 0.1) * 100) / 100;
      }
      p.mods = mods;
      p.skills = [];
      for (let s = 0; s < int(r, 0, 3); s += 1) {
        p.skills.push({
          name: `技能${s}`,
          mult: 0.8 + r() * 2.5,
          rate: 0.1 + r() * 0.5,
          effect: pick(r, SKILL_EFFECTS),
        });
      }
      p.comboArt = pick(r, COMBO_ARTS);
      p.ironwallBrace = r() < 0.2;
      p.artifacts = [];
      for (let a = 0; a < int(r, 0, 2); a += 1) {
        p.artifacts.push({ def: pick(r, ARTIFACTS), level: int(r, 0, 9) });
      }
      const eDef = pick(r, ENEMIES);
      const e = makeEnemySnap(eDef, int(r, 1, 32), 0.5 + r() * 2);
      if (r() < 0.3) e.artifacts = [{ def: pick(r, ARTIFACTS), level: int(r, 0, 9) }];
      const maxRounds = pick(r, [1, 3, 7, 15, 25, 50]);
      const rules: CombatRules = {
        maxRounds,
        playerAtkMult: 0.5 + r(),
        enemyHpMult: 0.5 + r() * 2,
        healMult: 0.5 + r(),
        shieldCapRatio: pick(r, [0, 0.25, 0.5, 1, 2]),
        playerStartHpPct: 0.1 + r() * 0.9,
      };
      if (r() < 0.4) {
        rules.perRounds = {
          interval: int(r, 1, 6),
          playerHealPct: r() * 0.2,
          playerShieldPct: r() * 0.2,
          enemyAtkGrowth: r() * 0.5,
        };
      }

      const label = `#${i} seed=${seed} power=${power} enemy=${eDef.id} maxRounds=${maxRounds}`;
      let result: ReturnType<typeof resolveCombat>;
      try {
        result = resolveCombat(p, e, new RandomService(mulberry32(seed)), rules);
      } catch (err) {
        fails.push(`${label} 抛错:${(err as Error).message}`);
        continue;
      }
      seen.battles += 1;
      if (rules.perRounds) seen.perRoundsBattles += 1;
      if ((eDef.phases?.length ?? 0) > 0) seen.bossPhaseBattles += 1;

      const max = rules.maxRounds ?? 50;
      if (!Number.isInteger(result.rounds) || result.rounds < 1 || result.rounds > max) {
        fails.push(`${label} rounds=${result.rounds} 不在 [1,${max}]`);
      }
      for (const [index, entry] of result.log.entries()) {
        for (const [name, v] of [
          ["php", entry.php],
          ["ehp", entry.ehp],
        ] as const) {
          if (!Number.isFinite(v) || v < 0 || v > 1) {
            fails.push(`${label} 第 ${index} 行 ${name}=${String(v)} 越界`);
          }
        }
      }
      const last = result.log[result.log.length - 1]!;
      if ((last.t === "win") !== result.win)
        fails.push(`${label} win=${result.win} 末条=${last.t}`);
      if (result.win && !(result.playerHpPct > 0)) {
        fails.push(`${label} 胜局玩家气血=${result.playerHpPct}`);
      }

      const stats = result.stats!;
      const pStats = stats.player;
      const eStats = stats.enemy;
      const GNUM_KEYS = new Set([
        "dealt",
        "taken",
        "pierceTaken",
        "biggestHitTaken",
        "healed",
        "shieldAbsorbed",
      ]);
      for (const [who, st] of [
        ["p", pStats],
        ["e", eStats],
      ] as const) {
        for (const [key, value] of Object.entries(st)) {
          if (GNUM_KEYS.has(key)) {
            const n = toNum(value as never);
            if (!Number.isFinite(n) || n < 0) {
              fails.push(`${label} ${who}.${key}=${String(n)} 非有限/为负`);
            }
            continue;
          }
          if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
            fails.push(`${label} ${who}.${key}=${String(value)} 非有限/为负`);
            continue;
          }
          if (!Number.isInteger(value)) fails.push(`${label} ${who}.${key}=${value} 不是整数`);
        }
        if (toNum(st.shieldAbsorbed) > toNum(st.taken)) {
          fails.push(`${label} ${who}.shieldAbsorbed > taken`);
        }
        if (toNum(st.pierceTaken) > toNum(st.taken)) {
          fails.push(`${label} ${who}.pierceTaken > taken`);
        }
        if (toNum(st.biggestHitTaken) > toNum(st.taken)) {
          fails.push(`${label} ${who}.biggestHitTaken > taken`);
        }
      }

      // 每一笔伤害都记在两边：出手方 dealt === 受方 taken
      const relative = (a: number, b: number): boolean =>
        Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
      if (!relative(toNum(pStats.dealt), toNum(eStats.taken))) {
        fails.push(`${label} p.dealt=${toNum(pStats.dealt)} ≠ e.taken=${toNum(eStats.taken)}`);
      }
      if (!relative(toNum(eStats.dealt), toNum(pStats.taken))) {
        fails.push(`${label} e.dealt=${toNum(eStats.dealt)} ≠ p.taken=${toNum(pStats.taken)}`);
      }

      // 战报行 ↔ 遥测计数
      const dodgeLines = result.log.filter((x) => x.t === "dodge").length;
      const critLines = result.log.filter((x) => x.t === "crit").length;
      const counterLines = result.log.filter((x) => x.text.includes("顺势反击")).length;
      const comboLines = result.log.filter(
        (x) => x.text.includes("剑势连绵——锋连诀") || x.text.includes("祭出追击"),
      ).length;
      const artifactLines =
        result.log.filter((x) => x.quality !== undefined).length +
        result.log.filter((x) => x.text.includes("灵光一照")).length;
      seen.dodgeLines += dodgeLines;
      seen.critLines += critLines;
      seen.counterLines += counterLines;
      seen.comboLines += comboLines;
      seen.artifactProcs += pStats.artifactProcs + eStats.artifactProcs;
      if (dodgeLines !== pStats.dodges + eStats.dodges) {
        fails.push(`${label} 闪避行 ${dodgeLines} ≠ dodges ${pStats.dodges + eStats.dodges}`);
      }
      if (pStats.missedHits !== eStats.dodges || eStats.missedHits !== pStats.dodges) {
        fails.push(`${label} missedHits 与对方 dodges 不互为镜像`);
      }
      if (critLines !== pStats.crits + eStats.crits) {
        fails.push(`${label} 会心行 ${critLines} ≠ crits ${pStats.crits + eStats.crits}`);
      }
      if (counterLines !== pStats.counters + eStats.counters) {
        fails.push(
          `${label} 反击行 ${counterLines} ≠ counters ${pStats.counters + eStats.counters}`,
        );
      }
      if (comboLines !== pStats.combos + eStats.combos) {
        fails.push(`${label} 连击行 ${comboLines} ≠ combos ${pStats.combos + eStats.combos}`);
      }
      if (artifactLines !== pStats.artifactProcs + eStats.artifactProcs) {
        fails.push(
          `${label} 法宝行 ${artifactLines} ≠ artifactProcs ${pStats.artifactProcs + eStats.artifactProcs}`,
        );
      }
      if (result.atkRamp) {
        const perLines = result.log.filter((x) => x.text.includes("长生印")).length;
        if (perLines !== result.atkRamp.procs) {
          fails.push(`${label} 长生印行 ${perLines} ≠ atkRamp.procs ${result.atkRamp.procs}`);
        }
      }
      if (toNum(pStats.shieldAbsorbed) + toNum(eStats.shieldAbsorbed) > 0) {
        seen.absorbedBattles += 1;
      }
    }

    expect(fails.slice(0, 8), "复合构筑下战报/遥测对不上").toEqual([]);
    // 防空转：每个维度都必须真的被随机到，否则这条判据只是跑了 500 场简单对局
    expect(seen.battles).toBe(RUNS);
    for (const [name, value, floor] of [
      ["闪避行", seen.dodgeLines, 100],
      ["会心行", seen.critLines, 100],
      ["反击行", seen.counterLines, 20],
      ["连击行", seen.comboLines, 20],
      ["法宝触发", seen.artifactProcs, 100],
      ["有护盾吸收的对局", seen.absorbedBattles, 20],
      ["带 perRounds 的对局", seen.perRoundsBattles, 50],
      ["带 Boss 阶段的对局", seen.bossPhaseBattles, 5],
    ] as const) {
      expect(value, `${name} 只出现 ${value} 次 —— 随机维度没覆盖到`).toBeGreaterThan(floor);
    }
  });
});
