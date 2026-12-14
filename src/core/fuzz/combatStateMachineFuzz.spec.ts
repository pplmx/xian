/**
 * 战斗状态机 · 大规模随机反例搜猎（fuzz26）
 *
 * ## 与既有判据的分工
 *
 * 战斗这条线已经不薄：
 *
 * ```text
 * formal/combatStateLaws   4 强度 × 4 敌档 × 6 种子 × 9 规则 = 864 场：回合/终局/血量/遥测/护盾/治疗
 * combatStatusFuzz         300 场：阵亡终局、变阵血线、震慑跳过（F58）
 * combatSkillHitFuzz       F79：被闪避的接触类附加效果不结算
 * combatSkillLogFuzz       B19：bleed / shield / drain 三种效果必须落字
 * combatFuzz               500 场：战报行 ↔ 遥测计数逐场对账
 * ```
 *
 * 本组把规模抬到 **100,000 场**（大规模扫描），并换三条既有判据没有量过的口径：
 *
 * ```text
 * ① 每一行带伤害的战报行 = 一次真实命中：`hitsLanded` 与「该侧带伤害的行数」逐场相等。
 *    （既有对账只查了闪避/会心/反击/连击/法宝/震慑六类，没有把「命中数」接回战报行。）
 * ② 血量只会因为**同一行写出来的伤害**下降：任一侧掉血必须能在本行或铁壁保命 proc 行
 *    找到解释；且掉血量不得超过本行写的伤害（护盾只会让它更少，不会更多）。
 * ③ 「每隔 N 回合」的触发次数恰为 floor(rounds / interval)，攻势倍率恰为
 *    1 + growth × 次数 —— 战报里那句压成短句的「长生印再凝一层」由此可复算。
 * ```
 *
 * 另外把「护盾硬上限」「治疗不超上限」「回合上限」「0 血侧不再行动」四条不变量从
 * 受控网格扩到随机复合构筑，并在**可达数据域**内做 3,000 场扫描（敌人只用数据里
 * 真实存在的词条与规则组；玩家技能不带 effect —— 主修功法的技能确实没有 effect，
 * 见 combatSkillHitFuzz；敌人法宝也不可达 —— 生成方从不给敌人快照挂法宝）。
 *
 * ## 结论（详见 docs/verification/property-tests.md 与 invariants.md）
 *
 * - 可达域 3,000 场 + 可达域专项 900 场：**零反例**（本文件全绿即为证据）。
 * - 100,000 场宽域（含不可达形状）扫出 **3 处守卫缺口**，全部已最小化并登记：
 *   - B77：敌方在自己的连击追打里被玩家玄罡反震打死之后，**震慑判定仍会落在玩家身上**
 *     —— 冻结条件：敌方 stunRate，而当前数据里没有任何敌方震慑来源（不可达，但补一行守卫即可关）。
 *   - B78：`resolveCombat` 在不传 rules 时**别名改写传入快照**（铁壁被消耗、相位词条写回）。
 *     产品里四种无 rules 采样只有 `measureResilience` 会复用快照（见 B79）。
 *   - B79：`measureResilience` 的 60 次采样共用一份快照，铁壁只保第一场；与同页
 *     `playerMatchup`「每场浅克隆」的口径不一致（可达，但可达构筑下 normal 恒 1.0，可见度极低）。
 * - 边界（非缺陷）：GNum 在极大气血（>1e15）下做「扣几十点再治疗」会有约 1e-13 相对误差，
 *   会让 `healed` 比 `taken` 多出零点几 —— 本文件与 CB6 都按相对精度判。
 */
import { describe, expect, it } from "vite-plus/test";
import type { CombatantSnap, CombatRules, StatMods } from "@/types";
import { ARTIFACTS } from "@/data/artifacts";
import { ENEMIES } from "@/data/enemies";
import { makeEnemySnap, resolveCombat } from "@/core/combat";
import { measureResilience } from "@/core/resilience";
import { worldFoeSnap } from "@/core/gauntlet";
import { TRIAL_FOES } from "@/data/endgame";
import { gn, mulN, toNum } from "@/utils/gnum";
import { powerScale } from "@/core/tierScale";
import { mulberry32, RandomService } from "@/utils/random";
import { playerSnap } from "@/test/specKit";

const FUZZ_SEED = 0x26_0121;
const RUNS = 3_000;
const EPS = 1e-9;

function int(r: () => number, lo: number, hi: number): number {
  return lo + Math.floor(r() * (hi - lo + 1));
}
function pick<T>(r: () => number, arr: readonly T[]): T {
  return arr[Math.floor(r() * arr.length)]!;
}

/**
 * 玩家侧可出现的战斗词条与量级（装备词条 / 功法 / 丹药 / 灵兽天赋 / 共鸣的并集）。
 * 上界取数据里能堆到的最高量级：闪避 0.87（combat.ts 注释）、震慑与连击都在 0.5 以下。
 */
const PLAYER_MOD_RANGES: [keyof StatMods, number, number][] = [
  ["damageBonus", -0.1, 0.8],
  ["damageReduction", 0, 0.6],
  ["critRate", 0, 0.9],
  ["critDamage", 0, 1.5],
  ["lifesteal", 0, 0.35],
  ["dodgeRate", 0, 0.9],
  ["accuracy", 0, 0.8],
  ["counterRate", 0, 0.8],
  ["counterDamage", 0, 1],
  ["comboRate", 0, 0.9],
  ["comboDamage", 0, 1],
  ["stunRate", 0, 0.5],
  ["lowHpDamage", 0, 1],
  ["fullHpDamage", 0, 1],
  ["executeDamage", 0, 1],
  ["firstStrike", 0, 1],
  ["shieldPower", 0, 1],
  ["regenPerRound", 0, 0.08],
  ["overhealShield", 0, 1],
  ["armorPen", 0, 1],
  ["lowHpReduction", 0, 0.3],
  ["shieldOnStart", 0, 0.5],
  ["speed", -0.2, 0.6],
];

/**
 * `enemyExtraMods` 在数据里出现过的全部形状（data/endgame 的十八重天、
 * data/secretRealms、data/pacts、data/mutators 的敌人侧变数）。
 * 只照抄真实存在的组合 —— 数据里没有任何一条给敌人 `stunRate` 或法宝。
 */
const REACHABLE_ENEMY_EXTRA: StatMods[] = [
  {},
  { critRate: 0.08, dodgeRate: 0.06 },
  { critRate: 0.1 },
  { critRate: 0.15 },
  { counterRate: 0.4, counterDamage: 1.2, critRate: 0.1 },
  { speed: 0.2, dodgeRate: 0.1 },
  { armorPen: 0.25 },
  { defensePct: 0.2, lifesteal: 0.12 },
  { comboRate: 0.18 },
  { comboRate: 0.2, attackPct: 0.1 },
  { dodgeRate: 0.25 },
  { critDamage: 0.6 },
  { lowHpDamage: 0.5 },
  { speed: 0.25 },
  { lifesteal: 0.15 },
  { dodgeRate: 0.16 },
  { speed: 0.2 },
];

const COMBO_ARTS = [undefined, "xuangang", "kuze", "fenglian"] as const;

function randomPlayerMods(r: () => number): StatMods {
  const mods: StatMods = {};
  for (const [key, lo, hi] of PLAYER_MOD_RANGES) {
    if (r() < 0.4) mods[key] = Math.round((lo + r() * (hi - lo)) * 100) / 100;
  }
  return mods;
}

interface Case {
  p: CombatantSnap;
  e: CombatantSnap;
  rules: CombatRules;
  seed: number;
  label: string;
}

function makeReachableCase(r: () => number, i: number): Case {
  const seed = int(r, 1, 0xffffffff);
  /*
   * 玩家强度与敌人层级必须同量级：区域按境界设门槛，真实玩家不会以 t1 的三维
   * 去打 t32 的敌人。故先掷层级，再按 `powerScale` 取同层的玩家三维（再乘 0.3~5
   * 的相对强弱）。否则「几十点伤害打 1e16 气血」这种不同量级的组合会把 double
   * 的 ulp 当成数值矛盾（宽域里正是这么撞出来的，见第三十九批的精度边界）。
   */
  const tier = int(r, 1, 32);
  const power = toNum(powerScale(tier)) * pick(r, [0.3, 0.6, 1, 2, 5]);
  const p = playerSnap(power);
  p.mods = randomPlayerMods(r);
  // 主修功法的技能没有 effect（combatSkillHitFuzz 守这条数据事实）；玩家侧只有倍率/几率
  p.skills = [];
  for (let s = 0; s < int(r, 0, 2); s += 1) {
    p.skills.push({ name: `招式${s}`, mult: 1.4 + r() * 1.2, rate: 0.19 + r() * 0.1 });
  }
  p.comboArt = pick(r, COMBO_ARTS);
  p.ironwallBrace = r() < 0.25;
  p.artifacts = [];
  for (let a = 0; a < int(r, 0, 2); a += 1) {
    p.artifacts.push({ def: pick(r, ARTIFACTS), level: int(r, 0, 9) });
  }
  const eDef = pick(r, ENEMIES);
  const e = makeEnemySnap(eDef, tier, 0.5 + r() * 2);
  e.mods = { ...e.mods, ...pick(r, REACHABLE_ENEMY_EXTRA) };
  // 敌人快照从不带法宝：生成方（makeEnemySnap / worldFoeSnap / 秘境快照）都不给
  const maxRounds = pick(r, [1, 2, 3, 5, 8, 12, 20, 30, 50]);
  const rules: CombatRules = {
    maxRounds,
    // 数据里的开局气血：0.35（一线试炼）/ 0.5 / 0.6（秘境）/ 0.7（逆旅契）/ 0.85（奇门）
    playerStartHpPct: pick(r, [0.35, 0.5, 0.6, 0.7, 0.85, 1]),
    // 数据里的护盾上限：默认 0.5，规则只许压低（lifeTrials 的 adverse 检查）
    shieldCapRatio: pick(r, [0, 0.25, 0.5, 0.75, 1]),
    playerAtkMult: 0.8 + r() * 0.6,
    enemyAtkMult: 0.8 + r() * 0.6,
    enemyHpMult: 0.8 + r() * 0.9,
    healMult: 0.6 + r() * 0.4,
  };
  if (r() < 0.4) {
    // 长生印那类「每隔 N 回合」规则
    rules.perRounds = {
      interval: int(r, 2, 6),
      playerHealPct: r() * 0.15,
      playerShieldPct: r() * 0.15,
      enemyAtkGrowth: r() * 0.3,
    };
  }
  return {
    p,
    e,
    rules,
    seed,
    label: `#${i} seed=${seed} tier=${tier} power=${power.toExponential(2)} enemy=${eDef.id} boss=${(eDef.phases?.length ?? 0) > 0} maxRounds=${maxRounds}`,
  };
}

const DMG_UNITS: Record<string, number> = {
  "": 1,
  万: 1e4,
  亿: 1e8,
  兆: 1e12,
  京: 1e16,
  垓: 1e20,
  秭: 1e24,
  穰: 1e28,
  沟: 1e32,
  涧: 1e36,
  正: 1e40,
  载: 1e44,
  极: 1e48,
};

/** formatGN 的输出反解；无法识别返回 null（不把解析失败当成产品问题） */
function parseDamage(s: string): number | null {
  const m = /^(-?[\d,.]+)(万|亿|兆|京|垓|秭|穰|沟|涧|正|载)?$/.exec(s);
  if (!m) return null;
  const scale = DMG_UNITS[m[2] ?? ""];
  if (scale === undefined) return null;
  return Number(m[1]!.replace(/,/g, "")) * scale;
}

/**
 * formatGN 的量化误差上界：<1e4 时取整（绝对误差 <1），上万按「单位」的
 * 3 位小数 / 整数输出（`v >= 1000` 时 floor，相对误差 <0.1%）。
 */
function dmgTolerance(d: number): number {
  return 1.01 + d * 0.0012;
}

/** 五条战报行 ↔ 遥测计数的口径 */
function logTelemetryMismatches(result: ReturnType<typeof resolveCombat>, label: string): string[] {
  const fails: string[] = [];
  const stats = result.stats!;
  const count = (pred: (row: (typeof result.log)[number]) => boolean): number =>
    result.log.filter(pred).length;
  const totals: [string, number, number][] = [
    ["闪避行", count((r) => r.t === "dodge"), stats.player.dodges + stats.enemy.dodges],
    ["会心行", count((r) => r.t === "crit"), stats.player.crits + stats.enemy.crits],
    [
      "反击行",
      count((r) => r.text.includes("顺势反击")),
      stats.player.counters + stats.enemy.counters,
    ],
    [
      "连击行",
      count((r) => r.text.includes("追击") || r.text.includes("剑势连绵——锋连诀")),
      stats.player.combos + stats.enemy.combos,
    ],
    [
      "法宝行",
      count((r) => r.quality !== undefined) + count((r) => r.text.includes("灵光一照")),
      stats.player.artifactProcs + stats.enemy.artifactProcs,
    ],
    [
      "震慑跳过行",
      count((r) => r.text.includes("气血逆涌")),
      stats.player.stunnedTurns + stats.enemy.stunnedTurns,
    ],
  ];
  for (const [name, lines, telemetry] of totals) {
    if (lines !== telemetry) fails.push(`${label} ${name} ${lines} ≠ 遥测 ${telemetry}`);
  }
  if (stats.player.missedHits !== stats.enemy.dodges) {
    fails.push(`${label} 玩家落空数 ≠ 敌方闪避数`);
  }
  if (stats.enemy.missedHits !== stats.player.dodges) {
    fails.push(`${label} 敌方落空数 ≠ 玩家闪避数`);
  }
  for (const [who, side, st] of [
    ["player", "p", stats.player],
    ["enemy", "e", stats.enemy],
  ] as const) {
    const damageLines = result.log.filter((row) => row.dmg !== undefined && row.side === side);
    if (st.hitsLanded !== damageLines.length) {
      fails.push(
        `${label} ${who}.hitsLanded=${st.hitsLanded} ≠ 带伤害的己方行 ${damageLines.length}`,
      );
    }
  }
  return fails;
}

/** 六条状态机不变量；返回失败描述（空数组 = 全过） */
function battleInvariantFails(
  c: Case,
  result: ReturnType<typeof resolveCombat>,
  seen: { battles: number; lines: number; deaths: number; ironwall: number },
): string[] {
  const fails: string[] = [];
  const { label, rules } = c;
  const maxRounds = rules.maxRounds!;
  seen.battles += 1;
  seen.lines += result.log.length;

  // ① 回合数：整数、≥1、≤ maxRounds
  if (!Number.isInteger(result.rounds) || result.rounds < 1 || result.rounds > maxRounds) {
    fails.push(`${label} rounds=${result.rounds} 不在 [1,${maxRounds}]`);
  }
  const last = result.log[result.log.length - 1];
  if (!last) {
    fails.push(`${label} 战报为空`);
    return fails;
  }
  // ② 终局分类与末行同源
  if ((last.t === "win") !== result.win) {
    fails.push(`${label} win=${result.win} 末条=${last.t}`);
  }
  if (last.php !== result.playerHpPct) {
    fails.push(`${label} 末行 php=${last.php} ≠ playerHpPct=${result.playerHpPct}`);
  }
  if (result.win && last.ehp !== 0) fails.push(`${label} 胜局末行 ehp=${last.ehp}`);
  if (result.win && last.php <= 0) fails.push(`${label} 胜局玩家气血=${last.php}`);

  // ③ 血量：每行在 [0,1]；0 血侧不再出行、不回升；掉血必须由伤害行解释
  let pZero = -1;
  let eZero = -1;
  let prevPhp = 1;
  let prevEhp = 1;
  for (const [idx, row] of result.log.entries()) {
    for (const [name, v] of [
      ["php", row.php],
      ["ehp", row.ehp],
    ] as const) {
      if (!Number.isFinite(v) || v < 0 || v > 1) {
        fails.push(`${label} 第 ${idx} 行 ${name}=${String(v)} 越界`);
      }
    }
    if (pZero < 0 && row.php === 0) pZero = idx;
    if (eZero < 0 && row.ehp === 0) eZero = idx;
    if (pZero >= 0 && idx > pZero) {
      if (row.side === "p") fails.push(`${label} 玩家 0 血后第 ${idx} 行仍是己方行「${row.text}」`);
      if (row.php > 0) fails.push(`${label} 玩家 0 血后第 ${idx} 行 php 回升`);
    }
    if (eZero >= 0 && idx > eZero) {
      if (row.side === "e") fails.push(`${label} 敌人 0 血后第 ${idx} 行仍是敌方行「${row.text}」`);
      if (row.ehp > 0) fails.push(`${label} 敌人 0 血后第 ${idx} 行 ehp 回升`);
    }
    if (idx > 0) {
      // 铁壁保命是唯一允许「无伤害行却掉血」的行：它先落一行、再把血拉回 1
      const ironwall = row.text.includes("铁壁共鸣");
      if (ironwall) seen.ironwall += 1;
      if (row.php < prevPhp - EPS && row.dmg === undefined && !ironwall) {
        fails.push(`${label} 第 ${idx} 行 php ${prevPhp}→${row.php} 下降却没有伤害行`);
      }
      if (row.ehp < prevEhp - EPS && row.dmg === undefined) {
        fails.push(`${label} 第 ${idx} 行 ehp ${prevEhp}→${row.ehp} 下降却没有伤害行`);
      }
      if (row.dmg !== undefined) {
        const parsed = parseDamage(row.dmg);
        if (parsed === null) {
          fails.push(`${label} 第 ${idx} 行伤害无法反解「${row.dmg}」`);
        } else if (row.side === "p" || row.side === "e") {
          // 护盾只会让掉血变少；掉得比这一行写的伤害还多 => 战报与数值不同源。
          // 伤害行的受方 = 出手方的对面：p 侧出手打的是敌人的 ehp，e 侧反之。
          const facing = row.side === "p";
          // 敌人的实际气血池吃 enemyHpMult（`eEff.maxHp`），ts 快照里的 maxHp 是乘之前的值
          const targetHp = facing
            ? toNum(mulN(c.e.maxHp, rules.enemyHpMult ?? 1))
            : toNum(c.p.maxHp);
          const drop = targetHp * (facing ? prevEhp - row.ehp : prevPhp - row.php);
          if (drop > parsed + dmgTolerance(parsed)) {
            fails.push(
              `${label} 第 ${idx} 行「${row.text}」伤害 ${row.dmg}，对方却掉了 ${drop.toFixed(3)}`,
            );
          }
        }
      }
    }
    prevPhp = row.php;
    prevEhp = row.ehp;
  }
  if (pZero >= 0 || eZero >= 0) seen.deaths += 1;

  // ④ 遥测：非负、有限、计数为整数；护盾/真伤/单次最大都不超过总承伤；双方 dealt 互为对方 taken
  const stats = result.stats!;
  const GNUM_KEYS = new Set([
    "dealt",
    "taken",
    "pierceTaken",
    "biggestHitTaken",
    "healed",
    "shieldAbsorbed",
  ]);
  for (const [who, st] of [
    ["p", stats.player],
    ["e", stats.enemy],
  ] as const) {
    for (const [key, value] of Object.entries(st)) {
      if (GNUM_KEYS.has(key)) {
        const n = toNum(value as never);
        if (!Number.isFinite(n) || n < 0) fails.push(`${label} ${who}.${key}=${n} 非有限/为负`);
        continue;
      }
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
        fails.push(`${label} ${who}.${key}=${String(value)} 非有限/为负`);
      } else if (!Number.isInteger(value)) {
        fails.push(`${label} ${who}.${key}=${value} 不是整数`);
      }
    }
    const taken = toNum(st.taken);
    if (toNum(st.shieldAbsorbed) > taken) fails.push(`${label} ${who}.shieldAbsorbed > taken`);
    if (toNum(st.pierceTaken) > taken) fails.push(`${label} ${who}.pierceTaken > taken`);
    if (toNum(st.biggestHitTaken) > taken) fails.push(`${label} ${who}.biggestHitTaken > taken`);
  }
  const rel = (a: number, b: number): boolean =>
    Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
  if (!rel(toNum(stats.player.dealt), toNum(stats.enemy.taken))) {
    fails.push(`${label} 玩家总输出 ≠ 敌方总承伤`);
  }
  if (!rel(toNum(stats.enemy.dealt), toNum(stats.player.taken))) {
    fails.push(`${label} 敌方总输出 ≠ 玩家总承伤`);
  }

  // ⑤ 治疗不超上限：累计治疗 ≤ 初始缺失 + 实际承受伤害（治疗只能填补出现过的缺口）
  const missingP = Math.max(0, 1 - (rules.playerStartHpPct ?? 1)) * toNum(c.p.maxHp);
  const precisionP = Math.max(1, toNum(c.p.maxHp)) * 1e-12;
  if (toNum(stats.player.healed) > missingP + toNum(stats.player.taken) + precisionP) {
    fails.push(
      `${label} 玩家治疗 ${toNum(stats.player.healed)} > 初始缺失 ${missingP} + 承伤 ${toNum(stats.player.taken)}`,
    );
  }
  if (
    toNum(stats.enemy.healed) >
    toNum(stats.enemy.taken) + Math.max(1, toNum(c.e.maxHp)) * 1e-12
  ) {
    fails.push(`${label} 敌方治疗 ${toNum(stats.enemy.healed)} > 承伤 ${toNum(stats.enemy.taken)}`);
  }

  // ⑥ 「每隔 N 回合」：触发次数与攻势倍率可从回合数复算
  if (rules.perRounds) {
    const interval = rules.perRounds.interval;
    const expectProcs = Math.floor(result.rounds / interval);
    const gotProcs = result.atkRamp?.procs ?? 0;
    if (gotProcs !== expectProcs) {
      fails.push(`${label} atkRamp.procs=${gotProcs} ≠ floor(rounds/interval)=${expectProcs}`);
    }
    const expectFactor = 1 + rules.perRounds.enemyAtkGrowth * expectProcs;
    const gotFactor = result.atkRamp?.factor;
    if (
      gotFactor !== undefined &&
      Math.abs(gotFactor - expectFactor) > 1e-9 * Math.max(1, expectFactor)
    ) {
      fails.push(`${label} atkRamp.factor=${gotFactor} ≠ ${expectFactor}`);
    }
  }

  // ⑦ 先手：两侧同口径「基础速度 × (1 + speed 词条)」，平手玩家先
  const expectPlayerSpeed = c.p.speed * (1 + (c.p.mods.speed ?? 0));
  const expectEnemySpeed = c.e.speed * (1 + (c.e.mods.speed ?? 0));
  if (result.firstMove) {
    if (result.firstMove.playerSpeed !== expectPlayerSpeed) {
      fails.push(`${label} firstMove.playerSpeed=${result.firstMove.playerSpeed} 与快照不符`);
    }
    if (result.firstMove.enemySpeed !== expectEnemySpeed) {
      fails.push(`${label} firstMove.enemySpeed=${result.firstMove.enemySpeed} 与快照不符`);
    }
    if (result.firstMove.playerFirst !== expectPlayerSpeed >= expectEnemySpeed) {
      fails.push(`${label} 先手判定与速度不符`);
    }
  }

  fails.push(...logTelemetryMismatches(result, label));
  return fails;
}

describe("战斗状态机 · 3,000 场可达复合构筑", () => {
  it("回合/血量/终局/遥测/战报七条不变量零反例", () => {
    const r = mulberry32(FUZZ_SEED);
    const fails: string[] = [];
    const seen = { battles: 0, lines: 0, deaths: 0, ironwall: 0 };
    const coverage = {
      perRounds: 0,
      bossPhases: 0,
      shieldAbsorbed: 0,
      xuangang: 0,
      fenglian: 0,
      heal: 0,
      dodge: 0,
      counter: 0,
      combo: 0,
      stun: 0,
    };
    for (let i = 0; i < RUNS; i += 1) {
      const c = makeReachableCase(r, i);
      let result: ReturnType<typeof resolveCombat>;
      try {
        result = resolveCombat(c.p, c.e, new RandomService(mulberry32(c.seed)), c.rules);
      } catch (err) {
        fails.push(`${c.label} 抛错：${(err as Error).message}`);
        continue;
      }
      fails.push(...battleInvariantFails(c, result, seen));
      if (c.rules.perRounds) coverage.perRounds += 1;
      if ((c.e.phases?.length ?? 0) > 0) coverage.bossPhases += 1;
      const stats = result.stats!;
      if (toNum(stats.player.shieldAbsorbed) + toNum(stats.enemy.shieldAbsorbed) > 0) {
        coverage.shieldAbsorbed += 1;
      }
      coverage.xuangang += c.p.comboArt === "xuangang" ? 1 : 0;
      coverage.fenglian += c.p.comboArt === "fenglian" ? 1 : 0;
      coverage.heal += toNum(stats.player.healed) + toNum(stats.enemy.healed) > 0 ? 1 : 0;
      coverage.dodge += stats.player.dodges + stats.enemy.dodges;
      coverage.counter += stats.player.counters + stats.enemy.counters;
      coverage.combo += stats.player.combos + stats.enemy.combos;
      coverage.stun += stats.player.stunnedTurns + stats.enemy.stunnedTurns;
    }
    // 防空转：每个维度都必须真的被随机到，否则上面的对账只是跑了几千场简单对局
    expect(seen.battles, "有对局没跑完").toBe(RUNS);
    expect(seen.lines, "战报总行数太少 —— 样本没覆盖到长战").toBeGreaterThan(RUNS * 5);
    for (const [name, value, floor] of [
      ["有阵亡的对局", seen.deaths, 400],
      ["带 perRounds 的对局", coverage.perRounds, 800],
      ["带 Boss 变阵的对局", coverage.bossPhases, 50],
      ["有护盾吸收的对局", coverage.shieldAbsorbed, 200],
      ["玄罡反震构筑", coverage.xuangang, 300],
      ["锋连诀构筑", coverage.fenglian, 300],
      ["有治疗的对局", coverage.heal, 200],
      ["闪避", coverage.dodge, 500],
      ["反击", coverage.counter, 20],
      ["连击", coverage.combo, 100],
      ["震慑跳过", coverage.stun, 20],
      ["铁壁保命", seen.ironwall, 10],
    ] as const) {
      expect(value, `${name} 只出现 ${value} 次 —— 随机维度没覆盖到`).toBeGreaterThan(floor);
    }
    expect(fails.slice(0, 8), "可达域内战斗状态机对不上").toEqual([]);
  });
});

describe("护盾硬上限 · 唯一护盾来源=开场盾（随机 cap × 随机开场盾）", () => {
  it("吸收 ≤ cap × maxHp；cap=0 时吸收恒 0", () => {
    const r = mulberry32(0x26_0221);
    const fails: string[] = [];
    let absorbedBattles = 0;
    const noShieldEnemies = ENEMIES.filter(
      (def) => !def.skills.some((sk) => sk.effect === "shield" || sk.effect === "drain"),
    );
    expect(noShieldEnemies.length, "敌人库被过滤空了").toBeGreaterThan(100);
    for (let i = 0; i < 500; i += 1) {
      const seed = int(r, 1, 0xffffffff);
      const p = playerSnap(pick(r, [0.5, 1, 2, 5, 10]));
      p.mods = { shieldOnStart: r() * 2 };
      p.skills = [];
      p.artifacts = [];
      p.ironwallBrace = false;
      p.comboArt = undefined;
      const e = makeEnemySnap(pick(r, noShieldEnemies), int(r, 1, 32), 0.5 + r() * 2);
      e.mods = { ...e.mods };
      const cap = pick(r, [0, 0.1, 0.25, 0.5, 1, 2]);
      const result = resolveCombat(p, e, new RandomService(mulberry32(seed)), {
        maxRounds: pick(r, [1, 3, 8, 20, 50]),
        shieldCapRatio: cap,
      });
      const maxHp = toNum(p.maxHp);
      const absorbed = toNum(result.stats!.player.shieldAbsorbed);
      if (absorbed > cap * maxHp + 1e-9) {
        fails.push(
          `seed=${seed} shieldPct=${p.mods.shieldOnStart} cap=${cap} maxHp=${maxHp} absorbed=${absorbed}`,
        );
      }
      if (absorbed > 0) absorbedBattles += 1;
    }
    expect(absorbedBattles, "所有场景都没吃到护盾，本条只是空跑").toBeGreaterThan(50);
    expect(fails.slice(0, 8), "护盾吸收越过上限").toEqual([]);
  });
});

describe("伤害行 ↔ 血量下降同源（无盾 / 无铁壁 / 小数值域）", () => {
  it("每次扣血都与同一行写出的伤害对得上（含打死时的不超杀）", () => {
    const r = mulberry32(0x26_0231);
    const fails: string[] = [];
    let checkedLines = 0;
    for (let i = 0; i < 400; i += 1) {
      const seed = int(r, 1, 0xffffffff);
      const p = playerSnap(1);
      p.attack = gn(30 + r() * 40);
      p.defense = gn(5 + r() * 15);
      p.maxHp = gn(200 + r() * 700);
      p.mods = { damageBonus: r() * 0.5, critRate: r() * 0.4, counterRate: r() * 0.4 };
      p.skills = [];
      p.artifacts = [];
      p.ironwallBrace = false;
      p.comboArt = undefined;
      const eDef = pick(r, ENEMIES);
      const e = makeEnemySnap(eDef, 1, 1);
      e.attack = gn(10 + r() * 25);
      e.defense = gn(2 + r() * 8);
      e.maxHp = gn(200 + r() * 700);
      e.speed = 1;
      e.mods = {};
      e.skills = e.skills.map((sk) => ({ ...sk, rate: Math.min(0.5, sk.rate) }));
      e.phases = [];
      const rules: CombatRules = {
        maxRounds: int(r, 3, 20),
        playerStartHpPct: 1,
        shieldCapRatio: 0,
      };
      const result = resolveCombat(p, e, new RandomService(mulberry32(seed)), rules);
      const maxP = toNum(p.maxHp);
      const maxE = toNum(e.maxHp);
      let prevPhp = 1;
      let prevEhp = 1;
      for (const [idx, row] of result.log.entries()) {
        const dmg = row.dmg === undefined ? null : parseDamage(row.dmg);
        for (const [side, prev, now, maxHp] of [
          ["php", prevPhp, row.php, maxP],
          ["ehp", prevEhp, row.ehp, maxE],
        ] as const) {
          if (now >= prev - EPS) continue;
          const drop = (prev - now) * maxHp;
          if (dmg === null) {
            fails.push(`seed=${seed} 第 ${idx} 行 ${side} 掉血 ${drop.toFixed(3)} 却没有伤害行`);
            continue;
          }
          const tol = dmgTolerance(dmg);
          if (now > 0 && Math.abs(drop - dmg) > tol) {
            fails.push(
              `seed=${seed} 第 ${idx} 行 ${side} ${prev}→${now}（掉 ${drop.toFixed(3)}）≠ 行伤害 ${row.dmg}`,
            );
          }
          if (now === 0 && dmg < prev * maxHp - tol) {
            fails.push(
              `seed=${seed} 第 ${idx} 行 伤害 ${row.dmg} 小于余血 ${(prev * maxHp).toFixed(3)} 却已归零`,
            );
          }
          checkedLines += 1;
        }
        prevPhp = row.php;
        prevEhp = row.ehp;
      }
    }
    expect(checkedLines, "没有可对账的掉血行 —— 样本空转").toBeGreaterThan(1_000);
    expect(fails.slice(0, 8), "战报行与实际扣血对不上").toEqual([]);
  });
});

describe("边界登记 · 不可达形状与快照别名（登记，不修）", () => {
  /** 把「敌方自己的追击打死自己」摆成最小形状：不传 rules，全部用默认值 */
  function stunAfterDeath(): { result: ReturnType<typeof resolveCombat>; p: CombatantSnap } {
    const p: CombatantSnap = {
      name: "试验者",
      icon: "user",
      isPlayer: true,
      attack: gn(10),
      defense: gn(0),
      maxHp: gn(100),
      speed: 1,
      // 玄罡反震：护盾每挡一次就回敬 1.8 倍（每场至多两次）
      mods: { shieldOnStart: 1 },
      comboArt: "xuangang",
      skills: [],
    };
    const e: CombatantSnap = {
      name: "靶子",
      icon: "user",
      isPlayer: false,
      attack: gn(1),
      defense: gn(0),
      maxHp: gn(30),
      speed: 2,
      // 敌方连击率 100%：第二记追打会把敌方自己震死；震慑率 100% 是**数据里不存在的形状**
      mods: { comboRate: 1, stunRate: 1 },
      skills: [],
    };
    const result = resolveCombat(p, e, new RandomService(() => 0.5));
    return { result, p };
  }

  it("B77 敌人在自己的追击里被反震打死之后，它的震慑行仍会落在你身上", () => {
    const { result } = stunAfterDeath();
    const zero = result.log.findIndex((row) => row.ehp === 0);
    expect(zero, "前提失效：敌方没有在这一场里被打到 0 血").toBeGreaterThan(-1);
    // 现状：最后一记反震之后还有一行 e 侧「你被震得气血翻涌」
    const after = result.log.slice(zero).filter((row) => row.side === "e");
    expect(after.length, "0 血敌方之后不再有敌方行 —— 守卫已补，请把 B77 改为期望值").toBe(1);
    expect(after[0]!.text).toContain("震得气血翻涌");
    /*
     * 为什么只登记不修、也不写成红：这条的最小形状要求敌方 `stunRate > 0`，
     * 而 `src/data/enemies.ts` 与所有 `enemyExtraMods` 来源（endgame / secretRealms /
     * pacts / mutators）都没有任何一条给敌人震慑。可达域里这一行不会出现。
     * 修法是补一行 `if (isZero(attacker.hp)) return true;`（放在连击追打之后、震慑之前），
     * 与 F58 已修的三处同口径；等 Lead 裁决。
     */
  });

  it("B78 不传 rules 时 resolveCombat 会改写传入快照（铁壁被消耗）", () => {
    const p: CombatantSnap = {
      name: "试验者",
      icon: "user",
      isPlayer: true,
      attack: gn(1),
      defense: gn(0),
      maxHp: gn(100),
      speed: 1,
      mods: {},
      ironwallBrace: true,
      skills: [],
    };
    const e: CombatantSnap = {
      name: "靶子",
      icon: "user",
      isPlayer: false,
      attack: gn(1000),
      defense: gn(0),
      maxHp: gn(10_000),
      speed: 2,
      mods: {},
      skills: [],
    };
    const first = resolveCombat(p, e, new RandomService(() => 0.5));
    expect(first.win, "前提失效：铁壁这一场没被触发").toBe(false);
    expect(p.ironwallBrace, "传入了 rules 之外的快照被改写 —— 与 B78 记录不符").toBe(false);
    /*
     * 同一份快照连打第二次，铁壁不再生效 —— 这是 B79 的根因。可达路径：
     * `core/resilience.ts` 的 winRate 在 60 次采样里共用同一份 snap 且不传 rules。
     * `core/playerMatchup.ts` 已经为同一件事逐场 `{ ...snap }` 浅克隆（见其注释），
     * resilience 漏了这一手。产品修复方向：混用两种之一，不要两套口径。
     */
    const second = resolveCombat(p, e, new RandomService(() => 0.5));
    expect(
      second.log.some((row) => row.text.includes("铁壁共鸣")),
      "第二次仍有铁壁 —— 快照未被消耗",
    ).toBe(false);
  });

  it("B79 measureResilience 的 60 次采样只给铁壁一次机会（可达，可见度极低）", () => {
    /** 主修技能倍率压到 0.35 只为让铁壁的影响在 60 场里放大；可达锚点是调用方与采样口径 */
    const snap: CombatantSnap = {
      name: "铁壁桩",
      icon: "user",
      isPlayer: true,
      attack: gn(100),
      defense: gn(40),
      maxHp: gn(1000),
      speed: 1,
      mods: { counterRate: 0.3, counterDamage: 0.48 },
      skills: [{ name: "试剑", mult: 0.35, rate: 1 }],
      ironwallBrace: true,
    };
    const report = measureResilience(snap, 60);
    expect(report, "构筑没被识别（detectBuild 返回 null）").not.toBeNull();
    // 60 场里至少有一场把铁壁用掉 —— 之后 59 场都没有它
    expect(snap.ironwallBrace, "调用方快照没有被改写 —— 与 B79 记录不符").toBe(false);
    // 与「每场浅克隆」的对照：当前报告严格更低（可达构筑下 normal 通常为 1，这条只在弱构筑可见）
    const foe = worldFoeSnap(
      TRIAL_FOES[0]!,
      { attack: snap.attack, defense: snap.defense, maxHp: snap.maxHp },
      1.06,
    );
    const rng = new RandomService(mulberry32(8801));
    let wins = 0;
    for (let i = 0; i < 60; i += 1) {
      if (resolveCombat({ ...snap, ironwallBrace: true }, foe, rng).win) wins += 1;
    }
    expect(report!.normal, "报告与逐场重置的口径已经一致 —— 请把 B79 归档").toBeLessThan(wins / 60);
  });
});
