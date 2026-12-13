/**
 * 形式化验证 · 境界阶梯（有限域全枚举）
 *
 * 这一份守的是「境界索引」这一层隐含不变量：
 *   · 21 个境界与 4 个界域的划分必须是一一覆盖（无洞、无重叠）；
 *   · 所有对外入口都要把越界索引夹回合法区间，且夹取与真值同源；
 *   · 寿元沿境界严格上升，且每一境至少翻倍（docs/development.md:17950）；
 *   · 修为需求在**同一大境界内**严格上升（跨大境界会换挡，见 C3 登记）；
 *   · 灵气上限 / 修速 / 基础三维 / 突破成功率 / 天劫词条都在定义域内单调或夹取。
 *
 * 与既有判据的分工：`realms.spec` / `progressionSim.spec` 守的是文档口径与
 * 里程碑耗时；这里补的是**索引边界的全枚举**（-3..MAX+3 × -3..12）与
 * 曲线逐格单调性，后者在既有 spec 里是抽样。
 */
import { describe, expect, it } from "vite-plus/test";
import type { GNum } from "@/types";
import {
  MAX_MAJOR,
  REALMS,
  SUB_NAMES,
  WORLD_BREAK_MAJOR,
  WORLDS,
  ascensionLeap,
  isWorldEntry,
  lifespanOf,
  realmDef,
  realmLabel,
  worldOf,
} from "@/data/realms";
import {
  baseCombatStats,
  baseCultPerSec,
  baseQiRegen,
  breakthroughBaseRate,
  clampRate,
  expFromSecs,
  expRequirement,
  qiCap,
  stoneByTier,
  winChanceFromRatio,
} from "@/core/formulas";
import { BT_MAX_RATE, BT_MIN_RATE } from "@/data/constants";
import { cmp, gn, gnZero, mulN } from "@/utils/gnum";

const clampMajor = (m: number): number => Math.max(0, Math.min(MAX_MAJOR, m));
const clampSub = (s: number): number => Math.max(0, Math.min(SUB_NAMES.length - 1, s));

describe("不变量 R1/R2:境界表与界域划分", () => {
  it("R1 21 境逐格自洽：下标即序号，id/名唯一，world 与境界表同源", () => {
    expect(REALMS.length).toBe(MAX_MAJOR + 1);
    expect(MAX_MAJOR).toBe(20);
    expect(SUB_NAMES.length).toBe(10);
    const ids = new Set<string>();
    const names = new Set<string>();
    let checked = 0;
    for (let m = 0; m <= MAX_MAJOR; m += 1) {
      const realm = REALMS[m]!;
      expect(realm.id, `第 ${m} 境 id 为空`).toBeTruthy();
      expect(realm.name, `第 ${m} 境名为空`).toBeTruthy();
      expect(ids.has(realm.id), `境界 id 重复：${realm.id}`).toBe(false);
      expect(names.has(realm.name), `境界名重复：${realm.name}`).toBe(false);
      ids.add(realm.id);
      names.add(realm.name);
      expect(realm.world).toBe(worldOf(m).id);
      expect(realm.lifespanYears, `第 ${m} 境寿元与 lifespanOf 不同源`).toBe(lifespanOf(m));
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(21);
  });

  it("R2 四个界域恰好覆盖 0..20：无洞、无重叠、首尾相接", () => {
    expect(WORLDS.length).toBe(4);
    expect(WORLDS[0]!.start).toBe(0);
    expect(WORLDS[WORLDS.length - 1]!.end).toBe(MAX_MAJOR);
    let checked = 0;
    for (let i = 0; i < WORLDS.length; i += 1) {
      const w = WORLDS[i]!;
      expect(w.start, `界域 ${w.id} 起点越界`).toBeGreaterThanOrEqual(0);
      expect(w.end, `界域 ${w.id} 终点越界`).toBeLessThanOrEqual(MAX_MAJOR);
      expect(w.start, `界域 ${w.id} 起止颠倒`).toBeLessThanOrEqual(w.end);
      if (i > 0) {
        expect(w.start, `界域 ${w.id} 与前一界域不连续`).toBe(WORLDS[i - 1]!.end + 1);
      }
      checked += 1;
    }
    for (let m = 0; m <= MAX_MAJOR; m += 1) {
      const owners = WORLDS.filter((w) => m >= w.start && m <= w.end);
      expect(owners.length, `第 ${m} 境没有被恰好一个界域覆盖`).toBe(1);
    }
    expect(checked).toBeGreaterThanOrEqual(4);
  });
});

describe("不变量 R3/R4:越界索引的夹取", () => {
  it("R3 realmDef / realmLabel / worldOf / isWorldEntry 对 -3..MAX+3 全部夹回", () => {
    let checked = 0;
    for (let major = -3; major <= MAX_MAJOR + 3; major += 1) {
      const clamped = clampMajor(major);
      expect(realmDef(major)).toBe(REALMS[clamped]);
      expect(worldOf(major)).toBe(worldOf(clamped));
      expect(isWorldEntry(major)).toBe(worldOf(clamped).start === clamped);
      for (let sub = -3; sub <= 12; sub += 1) {
        const label = realmLabel(major, sub);
        expect(label).toBe(`${REALMS[clamped]!.name}·${SUB_NAMES[clampSub(sub)]!}`);
        checked += 1;
      }
    }
    expect(checked, "夹取组合数不足").toBeGreaterThanOrEqual(400);
  });

  it("R4 寿元对越界索引同样夹取（-5..MAX+5）", () => {
    let checked = 0;
    for (let major = -5; major <= MAX_MAJOR + 5; major += 1) {
      expect(lifespanOf(major)).toBe(lifespanOf(clampMajor(major)));
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(25);
  });
});

describe("不变量 R5:寿元曲线", () => {
  it("R5 逐境严格上升，且每一境至少翻倍；飞升是唯一最大跃迁", () => {
    let checked = 0;
    let maxRatio = 0;
    for (let m = 1; m <= MAX_MAJOR; m += 1) {
      const prev = lifespanOf(m - 1);
      const cur = lifespanOf(m);
      expect(cur, `第 ${m} 境寿元未严格上升`).toBeGreaterThan(prev);
      const ratio = cur / prev;
      expect(ratio, `第 ${m} 境寿元不足上一境两倍（${ratio}）`).toBeGreaterThanOrEqual(2);
      maxRatio = Math.max(maxRatio, ratio);
      checked += 1;
    }
    // 飞升（8→9）是全部相邻跃迁里最大的一次，ascensionLeap 读的就是它
    expect(ascensionLeap()).toBe(
      Math.round(lifespanOf(WORLD_BREAK_MAJOR) / lifespanOf(WORLD_BREAK_MAJOR - 1)),
    );
    expect(ascensionLeap()).toBe(Math.round(maxRatio));
    expect(ascensionLeap()).toBeGreaterThan(100);
    expect(checked).toBeGreaterThanOrEqual(20);
  });
});

describe("不变量 R6/R7:修为需求与灵气/修速曲线", () => {
  it("R6 同一大境界内修为需求逐层严格上升（21×9 格）", () => {
    let checked = 0;
    for (let major = 0; major <= MAX_MAJOR; major += 1) {
      for (let sub = 0; sub < SUB_NAMES.length - 1; sub += 1) {
        const here = expRequirement(major, sub);
        const next = expRequirement(major, sub + 1);
        expect(
          cmp(next, here),
          `第 ${major} 境第 ${sub}→${sub + 1} 层需求未上升：${JSON.stringify([here, next])}`,
        ).toBeGreaterThan(0);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(189);
  });

  it("R6b expRequirement 对越界 major/sub 与夹取后的值逐位相等", () => {
    let checked = 0;
    for (let major = -3; major <= MAX_MAJOR + 3; major += 1) {
      for (let sub = -3; sub <= 12; sub += 1) {
        const expected = expRequirement(clampMajor(major), clampSub(sub));
        expect(expRequirement(major, sub)).toEqual(expected);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(400);
  });

  it("C3 登记：修为需求的单调性不能跨大境界外推（late 段换挡）", () => {
    /*
     * 同一大境界内严格上升（上一条已证），但跨大境界不是：
     *   expRequirement(9,9)  = 1.570390938974648e14
     *   expRequirement(10,0) = 4.38855268979439e13   ← 更小
     * 原因是库在 lateFrom=9 之后把「大境界增长」从 ×19 换成 ×3.4，而层内仍是
     * ×1.32^9≈12.1；两条曲线在边界处不保证相接。既有 progressionSim.spec 也
     * 只守「同一界域内相邻境界的**耗时**变慢」，不守需求本身。
     *
     * 这条不再断言「缺陷存在」：未来若把曲线接平，dropPairs 为空，本用例照样通过 ——
     * 它只在边界确实回落时核对**回落幅度在换挡常量的量级内**（0.1~1）。
     */
    const dropPairs: [number, number][] = [];
    let scanned = 0;
    for (let m = 1; m <= MAX_MAJOR; m += 1) {
      const prevLast = expRequirement(m - 1, SUB_NAMES.length - 1);
      const nextFirst = expRequirement(m, 0);
      if (cmp(nextFirst, prevLast) < 0) dropPairs.push([m - 1, m]);
      scanned += 1;
    }
    expect(scanned, "跨大境界边界没扫全").toBe(MAX_MAJOR);
    for (const [from, to] of dropPairs) {
      const prevLast = expRequirement(from, SUB_NAMES.length - 1);
      const nextFirst = expRequirement(to, 0);
      const ratio = (nextFirst.m / prevLast.m) * Math.pow(10, nextFirst.e - prevLast.e);
      expect(ratio, `${from}→${to} 的回落幅度超出换挡常量量级（${ratio}）`).toBeGreaterThan(0.1);
      expect(ratio, `${from}→${to} 的回落幅度超出换挡常量量级（${ratio}）`).toBeLessThan(1);
    }
    expect(dropPairs.length).toBeLessThanOrEqual(12);
  });

  it("R7 灵气上限、基础修速、基础三维逐格严格上升；回气速度不下降", () => {
    let qiChecks = 0;
    let cultChecks = 0;
    let statChecks = 0;
    let prevQi = -Infinity;
    let prevCult = -Infinity;
    let prevAtk: GNum = gnZero();
    let prevDef: GNum = gnZero();
    let prevHp: GNum = gnZero();
    for (let major = 0; major <= MAX_MAJOR; major += 1) {
      for (let sub = 0; sub < SUB_NAMES.length; sub += 1) {
        const q = qiCap(major, sub);
        expect(Number.isFinite(q)).toBe(true);
        expect(q, `灵气上限非正：${major}/${sub}`).toBeGreaterThan(0);
        expect(q, `灵气上限未随格位上升：${major}/${sub}`).toBeGreaterThan(prevQi);
        prevQi = q;
        qiChecks += 1;

        const c = baseCultPerSec(major, sub);
        expect(Number.isFinite(c)).toBe(true);
        expect(c, `修速未随格位上升：${major}/${sub}`).toBeGreaterThan(prevCult);
        prevCult = c;
        cultChecks += 1;

        const stats = baseCombatStats(major, sub);
        expect(cmp(stats.attack, prevAtk)).toBeGreaterThan(0);
        expect(cmp(stats.defense, prevDef)).toBeGreaterThan(0);
        expect(cmp(stats.maxHp, prevHp)).toBeGreaterThan(0);
        prevAtk = stats.attack;
        prevDef = stats.defense;
        prevHp = stats.maxHp;
        statChecks += 1;
      }
    }
    let regen = 0;
    let prevRegen = -Infinity;
    for (let major = 0; major <= MAX_MAJOR; major += 1) {
      const r = baseQiRegen(major);
      expect(r).toBeGreaterThanOrEqual(prevRegen);
      expect(r).toBeGreaterThan(0);
      prevRegen = r;
      regen += 1;
    }
    expect(qiChecks + cultChecks + statChecks).toBeGreaterThanOrEqual(630);
    expect(regen).toBeGreaterThanOrEqual(21);
  });
});

describe("不变量 R8/R9:突破成功率与夹取", () => {
  it("R8 基础成功率恒在 [BT_MIN_RATE, BT_MAX_RATE]（27×16 夹取域）", () => {
    let checked = 0;
    for (let major = -3; major <= MAX_MAJOR + 3; major += 1) {
      for (let sub = -3; sub <= 12; sub += 1) {
        const rate = breakthroughBaseRate(major, sub);
        expect(Number.isFinite(rate), `成功率非有限：${major}/${sub}`).toBe(true);
        expect(rate).toBeGreaterThanOrEqual(BT_MIN_RATE);
        expect(rate).toBeLessThanOrEqual(BT_MAX_RATE);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(400);
  });

  it("R9 层内成功率随层数不升；大关成功率随大境界不升", () => {
    let checked = 0;
    for (let major = 0; major <= MAX_MAJOR; major += 1) {
      for (let sub = 0; sub < SUB_NAMES.length - 1; sub += 1) {
        const here = breakthroughBaseRate(major, sub);
        const next = breakthroughBaseRate(major, sub + 1);
        // 8→9 是「大关」那一格：它换用 majorBase，不沿用层内衰减，故单独放过
        if (sub === SUB_NAMES.length - 2) {
          expect(Number.isFinite(next)).toBe(true);
        } else {
          expect(next, `层内成功率反而上升：${major}/${sub}`).toBeLessThanOrEqual(here);
        }
        checked += 1;
      }
    }
    for (let major = 1; major <= MAX_MAJOR; major += 1) {
      const prev = breakthroughBaseRate(major - 1, SUB_NAMES.length - 1);
      const cur = breakthroughBaseRate(major, SUB_NAMES.length - 1);
      expect(cur, `大关成功率反而上升：${major}`).toBeLessThanOrEqual(prev);
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(200);
  });

  it("R10 clampRate：401 个有限输入全部落在 [min,max]，且幂等", () => {
    let checked = 0;
    for (let i = 0; i <= 400; i += 1) {
      const rate = -1 + i * 0.005;
      const out = clampRate(rate);
      expect(out).toBeGreaterThanOrEqual(BT_MIN_RATE);
      expect(out).toBeLessThanOrEqual(BT_MAX_RATE);
      expect(clampRate(out), "clampRate 不幂等").toBe(out);
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(401);
  });
});

describe("不变量 R11/R12:掉落与即时修为的数值边界", () => {
  it("R11 stoneByTier：层级不降则产出不降，零量恒零，结果非负", () => {
    let checked = 0;
    let prev: GNum = stoneByTier(1, 1);
    for (let tier = 1; tier <= 32; tier += 1) {
      const cur = stoneByTier(tier, 1);
      expect(cur.m, `层级 ${tier} 灵石为负`).toBeGreaterThanOrEqual(0);
      expect(cmp(cur, prev), `层级 ${tier} 灵石产出低于前一层`).toBeGreaterThanOrEqual(0);
      expect(stoneByTier(tier, 0)).toEqual(gnZero());
      for (let amount = 1; amount <= 5; amount += 1) {
        expect(stoneByTier(tier, amount).m).toBeGreaterThanOrEqual(0);
        checked += 1;
      }
      prev = cur;
    }
    expect(checked).toBeGreaterThanOrEqual(160);
  });

  it("R12 expFromSecs：结果同时不超过两条上界；非负输入得非负结果", () => {
    const expReq = expRequirement(5, 3);
    const cult = baseCultPerSec(5, 3);
    let checked = 0;
    for (const secs of [0, 1, 10, 60, 600]) {
      for (const cap of [0.2, 0.5, 0.9]) {
        const out = expFromSecs(expReq, secs, cult, cap);
        expect(cmp(out, mulN(gn(cult), secs))).toBeLessThanOrEqual(0);
        expect(cmp(out, mulN(expReq, cap))).toBeLessThanOrEqual(0);
        if (secs === 0 || cap === 0) expect(out).toEqual(gnZero());
        expect(out.m).toBeGreaterThanOrEqual(0);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(15);
  });

  it("R13 winChanceFromRatio：401 个比值全部落在 [0.05,0.95]，正值段不降", () => {
    let checked = 0;
    let prev = 0;
    for (let i = 0; i <= 400; i += 1) {
      const r = -5 + i * 0.0375;
      const p = winChanceFromRatio(r);
      expect(p).toBeGreaterThanOrEqual(0.05);
      expect(p).toBeLessThanOrEqual(0.95);
      if (r >= 0.05) expect(p).toBeGreaterThanOrEqual(prev);
      prev = p;
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(401);
  });
});
