/**
 * 战斗 · 状态结算：阵亡是不是终局、变阵/震慑/削弱落在哪一拍（第十九组）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * 战斗这条线的判据已经很密：`formal/combatStateLaws` 扫回合上限/终局分类/遥测上下界，
 * `combat.spec` 守闪避封顶、先手、震慑掐整手、玄罡反震的触发点，
 * `fuzz/combatFuzz` 对账「战报行 ↔ 遥测计数」，`engineCombatFingerprint` 守行为指纹。
 * 它们都没有问过一件事：**被反击打死之后，那一侧还算不算活着？**
 *
 * ```text
 *   strike() 的结构是「命中 → 吸血 → 挨反击 → 追击/连击 → 震慑」。
 *   反击是同一记 strike 里嵌套进来的另一次 strike；它可能把出手方打死。
 *   而后面几段（追击/连击/技能附加效果）只看目标死没死，不看自己。
 * ```
 *
 * 实测（修复前）：
 *
 * ```text
 *   玩家起始 1% 气血、带连击与吸血，敌人 counterRate=1。
 *   第 3 行 php=0（被反击击杀）→ 第 4 行「你祭出追击」php=0 仍出手
 *   → 追击的吸血把玩家从 0 血救回 → 判胜（php 0.157）。
 * ```
 *
 * F58 即此：**阵亡不是可继续行动的状态**。修法两处，与同文件玄罡反震分支
 * 已有的 `if (isZero(attacker.hp)) return;` 同口径：反击之后、追击之前看一眼；
 * `act` 里整次出手之后、技能附加效果之前再看一眼（drain 治疗会复活）。
 *
 * ## 本文件另外守的几条状态结算
 *
 * - 两件削弱法宝同回合触发时取**最强**，与佩戴顺序无关（`Math.max`，不是后写覆盖）；
 * - 震慑跳过「整手」：回血与法宝自动出手都不发生（`combat.spec` 守了这条的极端形态，
 *   这里再以「战报行 = 跳过回合数」对账一次）；
 * - Boss 变阵的标签只在它自己的血线之下出现，且按数据顺序；
 * - 同一回合两件震慑法宝同时命中时，第二次震慑只是**重复写状态**、不延长也不叠加
 *   （登记 B46，边界不修：界面没有「震慑可叠」的承诺）。
 *
 * ## 输入空间
 *
 * `(对手 ∈ ENEMIES × tier ∈ 1..32 × 危地 0.5..2.5) × (玩家实力 6 档) ×
 * (双方词条含 counterRate / comboRate / lifesteal / stunRate / regenPerRound / shieldOnStart)
 * × (0..3 个技能 effect) × (0..2 件真实法宝) × (三种组合技) ×
 * (rules: 回合上限 / 起始气血 / 护盾上限 / 攻防倍率 / perRounds)`；
 * 固定种子 300 场，外加 4 个手写的最小状态。每 3 场强制一次「低血 + 高反击 + 连击吸血」，
 * 保证 F58 的触发条件真的被搜到（防空转计数见文件末尾）。
 *
 * ## 结论
 *
 * F58 是真缺陷（真实构筑域可达，非坏档），已修并留回归；F60（Boss 阶段把
 * `shieldOnStart` 写进 `modChanges`，而它只在开战前读一次）只登记在验证文档，
 * 本文件不改产品数据。B46 为边界登记。
 */
import { describe, expect, it } from "vite-plus/test";
import type { CombatantSnap, CombatRules, StatMods } from "@/types";
import { ARTIFACTS, artifactDef } from "@/data/artifacts";
import { ENEMIES } from "@/data/enemies";
import { makeEnemySnap, resolveCombat } from "@/core/combat";
import { gn, mulN, toNum } from "@/utils/gnum";
import { mulberry32, RandomService } from "@/utils/random";
import { playerSnap } from "@/test/specKit";

const FUZZ_SEED = 190_042;

function int(r: () => number, lo: number, hi: number): number {
  return lo + Math.floor(r() * (hi - lo + 1));
}
function pick<T>(r: () => number, arr: readonly T[]): T {
  return arr[Math.floor(r() * arr.length)]!;
}
function snap(over: Partial<CombatantSnap>): CombatantSnap {
  return {
    name: "测试",
    icon: "user",
    isPlayer: false,
    attack: gn(100),
    defense: gn(0),
    maxHp: gn(100),
    speed: 1,
    mods: {},
    skills: [],
    ...over,
  };
}
function artifact(id: string, level = 0): { def: (typeof ARTIFACTS)[number]; level: number } {
  const def = artifactDef(id);
  if (!def) throw new Error(`夹具失效：找不到法宝 ${id}`);
  return { def, level };
}

/** 战报行里某一侧的「血量归零」之后，还许不许它再出现在行号上 */
function postZeroRows(
  log: readonly { side: string; php: number; ehp: number }[],
  field: "php" | "ehp",
  side: string,
): { zeroAt: number; later: number } {
  const zeroAt = log.findIndex((row) => row[field] === 0);
  if (zeroAt < 0) return { zeroAt, later: 0 };
  return { zeroAt, later: log.slice(zeroAt + 1).filter((row) => row.side === side).length };
}

describe("F58 · 阵亡之后不许再出手，更不许被自己的效果救回来", () => {
  it("被反击击杀的同一记 strike 里：不再追击、不吸血复活、不判胜", () => {
    // 起始 1% 气血；连击+吸血让「死后追击」能一眼看出被救活
    const p = snap({
      isPlayer: true,
      attack: gn(50),
      maxHp: gn(100),
      speed: 1,
      mods: { comboRate: 1, lifesteal: 0.5 },
    });
    const e = snap({
      name: "影煞",
      attack: gn(1000),
      maxHp: gn(60),
      speed: 0,
      mods: { counterRate: 1 },
    });
    const result = resolveCombat(p, e, new RandomService(mulberry32(7)), {
      playerStartHpPct: 0.01,
      maxRounds: 5,
    });

    expect(result.win, "玩家被反击打死后仍被判胜 —— 死侧产出了胜局").toBe(false);
    expect(result.rounds, "被反击打死应在当回合收场").toBe(1);

    const zeroAt = result.log.findIndex((row) => row.php === 0);
    expect(zeroAt, "前提失效：这一场没有真的把玩家打到 0 血").toBeGreaterThan(-1);
    // 死后不许再有己方行（追击/连击/技能附加效果都算）
    expect(
      result.log.slice(zeroAt + 1).filter((row) => row.side === "p"),
      "玩家 0 血之后仍在出手",
    ).toEqual([]);
    // 之后每一行的 php 都必须是 0 —— 不许被吸血/治疗救回
    expect(
      result.log.slice(zeroAt).every((row) => row.php === 0),
      "阵亡之后 php 又大于 0 —— 被救活了",
    ).toBe(true);
    // 修复前这一场会打出「你祭出追击」
    expect(
      result.log.some((row) => row.text.includes("追击")),
      "死后仍打出了追击",
    ).toBe(false);
  });

  it("守卫：正常连击与吸血仍照常工作（修复不是把整段追击关掉）", () => {
    const p = snap({
      isPlayer: true,
      attack: gn(50),
      maxHp: gn(1000),
      speed: 1,
      mods: { comboRate: 1, lifesteal: 0.5 },
    });
    const e = snap({ name: "木桩", attack: gn(10), maxHp: gn(60), speed: 0, mods: {} });
    const result = resolveCombat(p, e, new RandomService(mulberry32(7)), {
      playerStartHpPct: 0.5,
      maxRounds: 5,
    });

    expect(result.win, "正常构筑这一场该赢").toBe(true);
    expect(result.stats!.player.combos, "连击没有触发 —— 跟随手关掉追击分不清").toBeGreaterThan(0);
    expect(toNum(result.stats!.player.healed), "吸血没有回血").toBeGreaterThan(0);
  });
});

describe("状态结算 · 两件削弱法宝同回合触发取最强，与佩戴顺序无关", () => {
  it("先弱后强 / 先强后弱：结果逐值相同，且弱的那件单独戴时挨得更多", () => {
    const weak = artifact("af_fuyao"); // 每 4 回合削弱 20%
    const strong = artifact("af_youming"); // 每 4 回合削弱 25%
    const e = snap({
      name: "靶子",
      attack: gn(1e6),
      maxHp: gn(1e12),
      speed: 0,
      mods: {},
    });
    const base = {
      isPlayer: true as const,
      attack: gn(1),
      maxHp: gn(1e12),
      speed: 2,
    };
    const rules: CombatRules = { maxRounds: 8 };

    const run = (arts: { def: (typeof ARTIFACTS)[number]; level: number }[]) =>
      resolveCombat(
        { ...snap(base), artifacts: arts },
        e,
        new RandomService(mulberry32(11)),
        rules,
      );
    const weakOnly = run([weak]);
    const weakThenStrong = run([weak, strong]);
    const strongThenWeak = run([strong, weak]);

    expect(weakThenStrong.rounds, "两次对照的回合数不同 —— 随机流被改动了").toBe(
      strongThenWeak.rounds,
    );
    expect(weakThenStrong.win).toBe(strongThenWeak.win);
    expect(
      toNum(weakThenStrong.stats!.player.taken),
      "佩戴顺序改变了削弱结果 —— 后写的覆盖了强的",
    ).toBe(toNum(strongThenWeak.stats!.player.taken));
    expect(
      toNum(weakThenStrong.stats!.player.taken),
      "双削弱与单削弱挨的伤害一样 —— 强的那件没有生效",
    ).toBeLessThan(toNum(weakOnly.stats!.player.taken));
  });
});

describe("边界 · 同一回合两件震慑法宝：只丢一手（B46，不修）", () => {
  it("两件震慑同拍命中只跳过一手；多出来的是一条重复的 proc 行", () => {
    const p = snap({
      isPlayer: true,
      attack: gn(1),
      maxHp: gn(1e12),
      speed: 2,
      artifacts: [artifact("af_xianqin"), artifact("af_zhenshen")], // 都是每 4 回合震慑
    });
    const e = snap({ name: "靶子", attack: gn(1), maxHp: gn(1e12), speed: 0, mods: {} });
    const result = resolveCombat(p, e, new RandomService(mulberry32(5)), { maxRounds: 8 });

    const procLines = result.log.filter((row) => row.text.includes("那一手没能出")).length;
    const skipLines = result.log.filter((row) => row.text.includes("气血逆涌")).length;
    expect(procLines, "两件震慑在 4、8 回合各命中一次，应有 4 条 proc").toBe(4);
    expect(skipLines, "4、8 回合各只该跳过一手").toBe(2);
    expect(result.stats!.enemy.stunnedTurns, "跳过的手数与遥测不一致").toBe(skipLines);
    // 第二件只是重复写状态：proc 多于真正跳过的回合 —— 登记为边界，不修
    expect(procLines).toBeGreaterThan(result.stats!.enemy.stunnedTurns);
  });
});

describe("300 场复合构筑 · 阵亡终局 + 状态遥测 + 变阵血线", () => {
  it("任一侧 0 血之后不再有该侧的行；变阵标签只在自己血线之下出现", () => {
    const r = mulberry32(FUZZ_SEED);
    const RUNS = 300;
    const fails: string[] = [];
    const seen = {
      battles: 0,
      deaths: 0,
      playerDeaths: 0,
      combos: 0,
      stunSkips: 0,
      phaseBattles: 0,
    };

    for (let i = 0; i < RUNS; i += 1) {
      const seed = int(r, 1, 0xffffffff);
      const power = pick(r, [0.2, 0.5, 1, 2, 5, 20]);
      const p = playerSnap(power);
      const pMods: StatMods = {};
      for (const key of [
        "counterRate",
        "comboRate",
        "lifesteal",
        "dodgeRate",
        "accuracy",
        "regenPerRound",
        "shieldOnStart",
        "damageReduction",
        "lowHpReduction",
        "armorPen",
        "executeDamage",
        "firstStrike",
        "critRate",
        "stunRate",
      ] as const) {
        if (r() < 0.4) pMods[key] = Math.round((r() * 0.7 - 0.05) * 100) / 100;
      }
      p.mods = pMods;
      p.skills = [];
      for (let s = 0; s < int(r, 0, 2); s += 1) {
        p.skills.push({
          name: `招式${s}`,
          mult: 0.8 + r() * 2,
          rate: 0.2 + r() * 0.6,
          effect: pick(r, [undefined, "pierce", "multi", "stun", "drain", "shield", "bleed"]),
        });
      }
      p.comboArt = pick(r, [undefined, "xuangang", "kuze", "fenglian"]);
      p.artifacts = [];
      for (let a = 0; a < int(r, 0, 2); a += 1) {
        p.artifacts.push({ def: pick(r, ARTIFACTS), level: int(r, 0, 9) });
      }

      /*
       * 每 4 场指定一位带变阵的首领，并把双方三维调成「能打上十来回」——
       * 否则随机对局大多在血线之上就分胜负，变阵那一段等于没测（防空转）。
       */
      const phaseBosses = ENEMIES.filter((def) => (def.phases?.length ?? 0) > 0);
      const eDef = i % 4 === 0 ? pick(r, phaseBosses) : pick(r, ENEMIES);
      const e = makeEnemySnap(eDef, int(r, 1, 32), 0.5 + r() * 2);
      if (i % 4 === 0) {
        e.maxHp = mulN(p.attack, 8);
        e.attack = mulN(p.maxHp, 0.01);
        e.speed = 0.5;
      }
      if (r() < 0.5) {
        e.mods = { ...e.mods, counterRate: Math.max(e.mods.counterRate ?? 0, 0.5) };
      }
      if (r() < 0.3) {
        e.artifacts = [{ def: pick(r, ARTIFACTS), level: int(r, 0, 9) }];
      }

      const rules: CombatRules = {
        maxRounds: pick(r, [1, 2, 3, 5, 8, 12, 20, 40]),
        playerStartHpPct: pick(r, [0.02, 0.08, 0.2, 0.5, 1]),
        shieldCapRatio: pick(r, [0, 0.25, 0.5, 1]),
        playerAtkMult: 0.5 + r(),
        enemyAtkMult: 0.5 + r(),
        enemyHpMult: 0.5 + r() * 2,
        healMult: 0.5 + r(),
      };
      if (r() < 0.35) {
        rules.perRounds = {
          interval: int(r, 1, 5),
          playerHealPct: r() * 0.2,
          playerShieldPct: r() * 0.2,
          enemyAtkGrowth: r() * 0.4,
        };
      }
      // 每 3 场强制一次 F58 的触发形状：低血 + 高反击 + 连击吸血
      if (i % 4 === 0) {
        rules.playerStartHpPct = 1;
        rules.maxRounds = Math.max(rules.maxRounds ?? 20, 20);
      }
      if (i % 3 === 0) {
        pMods.comboRate = Math.max(pMods.comboRate ?? 0, 0.8);
        pMods.lifesteal = Math.max(pMods.lifesteal ?? 0, 0.5);
        e.mods = { ...e.mods, counterRate: Math.max(e.mods.counterRate ?? 0, 0.8) };
        rules.playerStartHpPct = 0.05;
        rules.maxRounds = Math.max(rules.maxRounds ?? 8, 8);
      }

      const label = `#${i} seed=${seed} power=${power} enemy=${eDef.id}`;
      let result: ReturnType<typeof resolveCombat>;
      try {
        result = resolveCombat(p, e, new RandomService(mulberry32(seed)), rules);
      } catch (err) {
        fails.push(`${label} 抛错：${(err as Error).message}`);
        continue;
      }
      seen.battles += 1;
      seen.combos += result.stats!.player.combos + result.stats!.enemy.combos;
      seen.stunSkips += result.stats!.player.stunnedTurns + result.stats!.enemy.stunnedTurns;

      // ① 阵亡是终局：0 血之后不许再有该侧的行，也不许 php/ehp 回升
      const pZero = postZeroRows(result.log, "php", "p");
      if (pZero.zeroAt >= 0) {
        seen.deaths += 1;
        seen.playerDeaths += 1;
        if (!result.log.slice(pZero.zeroAt).every((row) => row.php === 0)) {
          fails.push(`${label} 玩家 0 血后又活了过来（php 回升）`);
        }
        if (pZero.later > 0) {
          fails.push(`${label} 玩家 0 血之后仍有 ${pZero.later} 行己方行动`);
        }
      }
      const eZero = postZeroRows(result.log, "ehp", "e");
      if (eZero.zeroAt >= 0) {
        seen.deaths += 1;
        if (!result.log.slice(eZero.zeroAt).every((row) => row.ehp === 0)) {
          fails.push(`${label} 敌人 0 血后又活了过来（ehp 回升）`);
        }
        if (eZero.later > 0) {
          fails.push(`${label} 敌人 0 血之后仍有 ${eZero.later} 行敌方行动`);
        }
      }
      // ② 胜局不得由死侧产生；末行类型与 win 一致
      if (result.win && result.log.some((row) => row.php === 0)) {
        fails.push(`${label} 玩家死过仍判胜`);
      }
      const last = result.log[result.log.length - 1]!;
      if ((last.t === "win") !== result.win) {
        fails.push(`${label} win=${String(result.win)} 但末行=${last.t}`);
      }
      // ③ 震慑跳过的手数 = 战报里「气血逆涌」行数
      const skipLines = result.log.filter((row) => row.text.includes("气血逆涌")).length;
      if (skipLines !== result.stats!.player.stunnedTurns + result.stats!.enemy.stunnedTurns) {
        fails.push(
          `${label} 震慑行 ${skipLines} ≠ stunnedTurns ${result.stats!.player.stunnedTurns + result.stats!.enemy.stunnedTurns}`,
        );
      }
      // ④ 变阵：每个标签至多一次、按数据顺序、出现在自己的血线之下
      const phases = eDef.phases ?? [];
      if (phases.length > 0) {
        const phaseText = (label: string): string => `【${eDef.name}】${label}!`;
        const phaseRows = result.log
          .map((row, index) => ({ row, index }))
          .filter(
            ({ row }) =>
              row.t === "info" &&
              phases.some((phase) => phase.label && row.text === phaseText(phase.label)),
          );
        if (phaseRows.length > 0) seen.phaseBattles += 1;
        let lastIndexOfPhase = -1;
        for (const phase of phases) {
          const phaseLabel = phase.label;
          const hits =
            phaseLabel === undefined
              ? []
              : phaseRows.filter(({ row }) => row.text === phaseText(phaseLabel));
          if (hits.length > 1)
            fails.push(`${label} 变阵「${phase.label}」出现了 ${hits.length} 次`);
          for (const hit of hits) {
            if (hit.row.ehp > phase.hpThreshold + 1e-9) {
              fails.push(
                `${label} 变阵「${phase.label}」在 ${hit.row.ehp} 血线触发（阈值 ${phase.hpThreshold}）`,
              );
            }
            if (hit.index <= lastIndexOfPhase) {
              fails.push(`${label} 变阵顺序与数据相反：${phase.label}`);
            }
            lastIndexOfPhase = hit.index;
          }
        }
      } else if (result.log.some((row) => row.text.includes("变阵"))) {
        fails.push(`${label} 无变阵数据的敌人打出了变阵`);
      }
    }

    expect(fails.slice(0, 8), "复合构筑下阵亡/状态/变阵结算对不上").toEqual([]);
    // 防空转：没有真的死过人，上面那三分之一的对账等于没测
    expect(seen.battles).toBe(RUNS);
    for (const [name, value, floor] of [
      ["有阵亡的对局", seen.deaths, 80],
      ["玩家阵亡", seen.playerDeaths, 20],
      ["连击触发", seen.combos, 20],
      ["震慑跳过", seen.stunSkips, 5],
      ["变阵发生的对局", seen.phaseBattles, 5],
    ] as const) {
      expect(value, `${name} 只出现 ${value} 次 —— 随机维度没覆盖到`).toBeGreaterThan(floor);
    }
  });
});
