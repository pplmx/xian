/**
 * 今日天道 · 2026-2035 日期空间与裁判映射（fuzz30）
 *
 * ## 输入空间与覆盖
 *
 * 探针扫过 2026-01-01..2035-12-31 的 **3,652** 个真实本地日：
 * 有题 3,650 天 / 无题 **2** 天（`2027-06-26`、`2030-01-09`，各 16 道全驳回）；
 * 候选数 1..16 全部出现，**`2031-05-12` 第 16 道（index 15）才通过** —— 上限 16 是紧的。
 * 全程未发现候选数越界、同日结果漂移、候选轨迹与 `todayChallenge` 分叉、
 * `dailySkipNote` 与候选不一致。逐日全扫是并行探针（见 property-tests.md 的本批记录）；
 * 这里固定 15 个代表日（含两个无题日与第 16 道通过日）做常驻回归，避免每次测试
 * 重复 5,000 次裁判。
 *
 * ## verifyChallenge 映射的边界读数
 *
 * `rates` 是 6 个标准流派各 8 局的通关率，故 `best` 只能取 `{0, 1/8, …, 8/8}`：
 *
 * ```text
 *   best < 0.15  ⇔ best ∈ {0, 1/8}         → 无解驳回
 *   best > 0.97  ⇔ best = 1                → 虚设驳回
 *   可行阈值 0.35 ⇔ 实际从 3/8 (0.375) 起算（2/8=0.25 不计）
 *   难度 0.4 / 0.6 / 0.85 落点：3/8 九死一生、4/8 凶险、5/8~6/8 略有凶险、7/8 闲庭信步
 *   赏格 45×(1.9−best) 四舍五入：74 / 69 / 63 / 57 / 52 / 46（2/8..7/8）
 *   clamp [30,90] 在当前分母下不可达（最低 46、最高 74）
 * ```
 *
 * 下表每条都是全量扫描里真实出现过的候选草稿；`rates` 是探针用同一组种子
 * 重放得到的读数（写在注释里供核对，不在测试里复述裁判实现）。
 */
import { describe, expect, it } from "vite-plus/test";
import { dailyCandidates, dailySkipNote, todayChallenge, worldNameOf } from "@/core/dailyChallenge";
import { verifyChallenge, type ChallengeDraft } from "@/core/challenge";
import { CELESTIAL_WORLDS } from "@/data/endgame";
import { MUTATORS } from "@/data/mutators";
import { PACTS } from "@/data/pacts";
import { BUILD_PROFILES } from "@/core/buildSim";

const DAYS = [
  20260101, 20260102, 20260104, 20260108, 20260111, 20261215, 20270625, 20270626, 20270627,
  20280822, 20300109, 20310512, 20320123, 20340401, 20351231,
];

/** 从 2026-2035 全量扫描里挑出的固定日快照（日期种子 + 当前数据表确定） */
const SPECIAL: Record<number, { has: boolean; n: number; world?: string }> = {
  20260101: { has: true, n: 1, world: "wuxiang" },
  20270625: { has: true, n: 4, world: "xingyun" },
  20270626: { has: false, n: 16 },
  20300109: { has: false, n: 16 },
  20310512: { has: true, n: 16, world: "wuxiang" },
  20351231: { has: true, n: 5, world: "chiyan" },
};

const SKIP_NOTES: Record<number, string> = {
  20260102: "今日掠过 3 处：赤炎天、无生天、星陨天 → 落于赤炎天",
  20260104: "今日掠过 1 处：星陨天（此局形同虚设,不配称为挑战） → 落于赤炎天",
  20260108: "今日掠过 1 处：星陨天（此局近乎无解,天道不受此约） → 落于赤炎天",
  20270625: "今日掠过 3 处：万刃天、星陨天、万刃天 → 落于星陨天",
  20351231: "今日掠过 4 处：无相天、星陨天、无相天、无生天 → 落于赤炎天",
};

const REJECT_REASONS = new Set(["此局近乎无解,天道不受此约", "此局形同虚设,不配称为挑战"]);
const DIFFICULTIES = new Set(["闲庭信步", "略有凶险", "凶险", "九死一生"]);

describe("今日天道 · 日期空间不变量（2026-2035 代表日）", () => {
  it("候选 1..16、有题/无题、确定性、跳过说明与候选逐字一致", () => {
    for (const day of DAYS) {
      const todayA = todayChallenge(day);
      const todayB = todayChallenge(day);
      expect(todayA, `${day}: 同日两次 todayChallenge 不一致（日期种子不固定）`).toEqual(todayB);
      const rowsA = dailyCandidates(day);
      const rowsB = dailyCandidates(day);
      expect(rowsA, `${day}: 同日两次 dailyCandidates 不一致`).toEqual(rowsB);
      expect(rowsA.length, `${day}: 候选数越界`).toBeGreaterThan(0);
      expect(rowsA.length, `${day}: 候选数超过 16 上限`).toBeLessThanOrEqual(16);
      expect(
        rowsA.map((row) => row.index),
        `${day}: 候选下标应从 0 连续编号`,
      ).toEqual(rowsA.map((_, i) => i));

      const passedIdx = rowsA.findIndex((row) => row.rejected === null);
      const note = dailySkipNote(day);
      if (todayA === null) {
        expect(rowsA.length, `${day}: 无题日必须把 16 道候选都试完`).toBe(16);
        expect(
          rowsA.every((row) => row.rejected !== null && REJECT_REASONS.has(row.rejected)),
          `${day}: 无题日出现通过候选或未知驳回理由`,
        ).toBe(true);
        expect(note, `${day}: 无题日不该有跳过说明`).toBeNull();
      } else {
        expect(todayA.day).toBe(day);
        expect(todayA.verdict.ok, `${day}: 今日天道返回了被驳回的判词`).toBe(true);
        expect(DIFFICULTIES.has(todayA.verdict.difficulty)).toBe(true);
        expect(todayA.verdict.viable).toBeGreaterThanOrEqual(0);
        expect(todayA.verdict.viable).toBeLessThanOrEqual(BUILD_PROFILES.length);
        expect(todayA.verdict.reward).toBeGreaterThanOrEqual(30);
        expect(todayA.verdict.reward).toBeLessThanOrEqual(90);
        expect(
          rowsA.filter((row) => row.rejected === null),
          `${day}: 有题日必须恰有一条通过且是最后一条`,
        ).toHaveLength(1);
        expect(passedIdx, `${day}: 通过项不在候选末尾`).toBe(rowsA.length - 1);
        expect(rowsA[passedIdx]!.worldId, `${day}: 候选轨迹与今日天道不同界`).toBe(
          todayA.draft.worldId,
        );
        expect(todayA.draft.worldId).toBe(
          CELESTIAL_WORLDS.find((w) => w.id === todayA.draft.worldId)!.id,
        );
        expect(todayA.draft.mutatorIds).toHaveLength(2);
        expect(new Set(todayA.draft.mutatorIds).size, `${day}: 两个变数必须互不相同`).toBe(2);
        expect(
          todayA.draft.mutatorIds.every((id) => MUTATORS.some((m) => m.id === id)),
          `${day}: 候选含未知变数`,
        ).toBe(true);
        if (todayA.draft.pactId !== null) {
          expect(
            PACTS.some((p) => p.id === todayA.draft.pactId),
            `${day}: 候选含未知契约`,
          ).toBe(true);
        }
        expect(todayA.draft.name).toBe("今日天道");

        if (passedIdx === 0) {
          expect(note, `${day}: 一次即过不该有跳过说明`).toBeNull();
        } else {
          const skipped = rowsA.slice(0, passedIdx);
          const names = skipped.map((row) => worldNameOf(row.worldId));
          const why = skipped[0]!.rejected ?? "";
          const sameReason = skipped.every((row) => row.rejected === why);
          expect(note, `${day}: 跳过说明与候选逐字不一致`).toBe(
            `今日掠过 ${names.length} 处：${names.join("、")}${sameReason ? `（${why}）` : ""} → 落于${worldNameOf(rowsA[passedIdx]!.worldId)}`,
          );
          if (sameReason) {
            expect(note, `${day}: 理由一致时说明要带理由`).toContain(why);
          } else {
            expect(note, `${day}: 理由不一致时不该只印第一条理由`).not.toContain("（");
          }
        }
        expect(note ?? "", `${day}: 说明里漏出 undefined/NaN`).not.toMatch(/undefined|NaN/);
      }

      const snap = SPECIAL[day];
      if (snap) {
        expect(todayA !== null, `${day}: 有无题快照不符`).toBe(snap.has);
        expect(rowsA.length, `${day}: 候选数快照不符`).toBe(snap.n);
        if (snap.world) expect(todayA!.draft.worldId, `${day}: 落界快照不符`).toBe(snap.world);
      }
      const onceNote = SKIP_NOTES[day];
      if (onceNote !== undefined) {
        expect(note, `${day}: 跳过说明固定样本不符`).toBe(onceNote);
      }
    }
  });

  it("2031-05-12 第 16 道候选才通过：候选上限 16 是紧的", () => {
    const rows = dailyCandidates(20310512);
    expect(rows).toHaveLength(16);
    expect(rows.slice(0, -1).every((row) => row.rejected !== null)).toBe(true);
    expect(rows[15]!.rejected).toBeNull();
    const daily = todayChallenge(20310512);
    expect(daily).not.toBeNull();
    expect(daily!.draft.worldId).toBe("wuxiang");
    expect(daily!.verdict).toEqual({
      ok: true,
      difficulty: "闲庭信步",
      viable: 5,
      reward: 46,
    });
    const note = dailySkipNote(20310512);
    expect(note, "掠过 15 处却没点名").toMatch(/^今日掠过 15 处：/);
    expect(note).toMatch(/→ 落于无相天$/);
  });

  it("两个无题日：2027-06-26 与 2030-01-09", () => {
    for (const day of [20270626, 20300109]) {
      expect(todayChallenge(day), `${day} 应为无题日`).toBeNull();
      const rows = dailyCandidates(day);
      expect(rows).toHaveLength(16);
      expect(rows.every((row) => row.rejected !== null)).toBe(true);
      expect(rows.every((row) => REJECT_REASONS.has(row.rejected!))).toBe(true);
      expect(dailySkipNote(day)).toBeNull();
    }
  });

  it("缓存淘汰后同日重算仍一致（种子确定，不依赖命中缓存）", () => {
    const first = todayChallenge(20260101);
    // 上面的回归已让模块缓存经历了 >64 条草稿（FIFO 淘汰），这里再问一次
    expect(todayChallenge(20260101), "缓存冷/热两条路径给出了不同结果").toEqual(first);
  });
});

describe("verifyChallenge · 真实候选上的 reward / difficulty / viable 映射", () => {
  const d = (worldId: string, mutatorIds: string[], pactId: string | null): ChallengeDraft => ({
    worldId,
    mutatorIds,
    pactId,
    name: "映射探针",
  });

  const CASES: {
    label: string;
    draft: ChallengeDraft;
    expected: Record<string, unknown>;
  }[] = [
    {
      label: "best=0（<0.15 无解）rates=[0,0,0,0,0,0]",
      draft: d("chiyan", ["mirror_image", "foe_bulk"], "wushang"),
      expected: {
        ok: false,
        reason: "此局近乎无解,天道不受此约",
        difficulty: "九死一生",
        viable: 0,
        reward: 0,
      },
    },
    {
      label: "best=1/8（<0.15 无解）rates=[.125,0,0,0,0,0]",
      draft: d("xingyun", ["foe_bulk", "foe_onslaught"], null),
      expected: {
        ok: false,
        reason: "此局近乎无解,天道不受此约",
        difficulty: "九死一生",
        viable: 0,
        reward: 0,
      },
    },
    {
      label: "best=2/8（最低受约档：九死一生 · 赏 74）rates=[.25,0,0,0,0,0]",
      draft: d("chiyan", ["heal_scarce", "foe_bulk"], "duanyuan"),
      expected: { ok: true, difficulty: "九死一生", viable: 0, reward: 74 },
    },
    {
      label: "best=3/8（九死一生 · 可行 2 个 .375）rates=[.375,.375,.125,0,0,0]",
      draft: d("chiyan", ["blood_surge", "heaven_wrath"], "gu"),
      expected: { ok: true, difficulty: "九死一生", viable: 2, reward: 69 },
    },
    {
      label: "best=4/8（凶险 · 赏 63）rates=[.5,.5,.125,.125,.125,0]",
      draft: d("chiyan", ["heal_down", "foe_iron"], null),
      expected: { ok: true, difficulty: "凶险", viable: 2, reward: 63 },
    },
    {
      label: "best=5/8（略有凶险 · 赏 57）rates=[.625,.25,.125,.125,0,0]",
      draft: d("chiyan", ["heal_scarce", "mirror_image"], "yinying"),
      expected: { ok: true, difficulty: "略有凶险", viable: 1, reward: 57 },
    },
    {
      label: "best=6/8（略有凶险 · 赏 52）rates=[.75,.25,.125,.125,0,0]",
      draft: d("wuxiang", ["foe_dodge", "killing_air"], null),
      expected: { ok: true, difficulty: "略有凶险", viable: 1, reward: 52 },
    },
    {
      label: "best=7/8（最高受约档：闲庭信步 · 赏 46）rates=[.875,.375,.125,.125,0,0]",
      draft: d("wuxiang", ["foe_onslaught", "time_tight"], "duanyuan"),
      expected: { ok: true, difficulty: "闲庭信步", viable: 2, reward: 46 },
    },
    {
      label: "best=8/8（>0.97 虚设）rates=[1,.75,.625,.375,0,0]",
      draft: d("wusheng", ["foe_rear", "foe_wrath"], "xue"),
      expected: {
        ok: false,
        reason: "此局形同虚设,不配称为挑战",
        difficulty: "闲庭信步",
        viable: 4,
        reward: 0,
      },
    },
    {
      label: "可行阈值 0.35 两侧：.25 不计、.375 计 rates=[1,.375,.375,.25,0,0]",
      draft: d("wuxiang", ["foe_onslaught", "killing_air"], null),
      expected: {
        ok: false,
        reason: "此局形同虚设,不配称为挑战",
        difficulty: "闲庭信步",
        viable: 3,
        reward: 0,
      },
    },
  ];

  it("九档 best（0..1）+ 可行阈值两侧的真实候选逐条对上映射表", () => {
    for (const row of CASES) {
      expect(verifyChallenge(row.draft), `${row.label}: 裁判返回 null`).toEqual(row.expected);
    }
  });
});
