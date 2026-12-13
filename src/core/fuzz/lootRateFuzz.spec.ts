/**
 * 战斗奖励 · 派发前的期望读数必须与掉落表同源（F39）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * `loot.spec` 已经钉了三条期望读数的**单调性**与**取整方式**，`engineDropsParity`
 * 钉了掉落表迁移前后的随机流与文案。它们都没有问过一个更基本的问题：
 *
 * ```text
 *   卡上写「约 3.3 场一件」的那条装备线，
 *   和 afterWin 真掷的那张表，是同一个数吗？
 * ```
 *
 * 实测（本文件 F39）：**不是**。`expectedEquipmentBattlesPerPiece` 只算
 * `EQUIP_DROP_CHANCE × rewardMult × (1 + dropRate)`，漏了 `doubleDropRate`
 * （「双倍战利」）—— 而同一张掉落表里 equipment 条目是 `scalesWithAttempts: true`，
 * `afterWin` 以 `countMult: doubled` 掷表，引擎就把 attempts 翻倍（每个翻倍场多掷一次）。
 * 于是：
 *
 * ```text
 *   doubleDropRate 0.2 → 实际 2.93 场/件，卡上 3.3（−11%）
 *   doubleDropRate 0.5 → 实际 2.22 场/件，卡上 3.3（−33%）
 * ```
 *
 * 更刺眼的是**同一张卡上的另一行**：`expectedMaterialsPerBattle` 是含
 * `1 + clamp(doubleDropRate)` 的（`loot.ts` 的注释还专门解释过福缘翻倍）。
 * 一条词条在同一屏的两行里，一行认、一行不认。
 *
 * 展示点：`AdventureView` 的模式行 → `exploreModeText` 的
 * 「装备 N 件」「余 N 件装不下，当场折作器灵尘」（`equipOverflow` 也拿这个数算）。
 * 福缘 build（丰饶/满载词条、探宝天赋、灵兽、功法分支）是正常可达的。
 *
 * ## 输入空间
 *
 * `(档位 rewardMult ∈ {1,1.4,1.9}) × (doubleDropRate p ∈ {0,0.1,0.2,0.5}) ×
 *  (dropRate ∈ {0,0.3}) × (偏向 bias ∈ {无} ∪ BIAS_POOL) × (isBoss ∈ {false,true})`。
 * 期望值不另抄一份公式：**从 `dropEntriesFor` 那张表本身推导**
 * （chance 进判定前钳到 [0,1] / equipment 另有 0.9 上限；attempts × (1+p)；
 * 份数 × (1+p)），再用一次种子化模拟把「表口径」与引擎真实掷法对齐。
 *
 * ## 结论
 *
 * F39 是真缺陷（已修：装备期望补 `1 + clamp(doubleDropRate)`，与材料行同口径）。
 * 另登记两条边界：
 *   B24 `expectedEquipmentBattlesPerPiece` 的 `isBoss` 参数**没有被函数读**——
 *       首领战实际是「每胜一场必出一件」（保底），普通战口径 3.3 场/件对它完全不成立。
 *       当前全仓没有调用方传 true，故按边界登记；本文件用反向扫描守住「不许悄悄传 true」。
 *   B25 `DropSummary.items`（「拾获」）把当场折成器灵尘的装备也算件数 —— 与接口注释
 *       「真正新增的实物条数」不一致。尘另有一本账，属口径边界，产品未改，本文件按现口径守。
 */
import { describe, expect, it, vi } from "vite-plus/test";
import { createDropTable } from "wanxiang-engine";
import { BIAS_POOL } from "@/core/mortalBias";
import {
  afterWin,
  dropEntriesFor,
  expectedEquipmentBattlesPerPiece,
  expectedMaterialsPerBattle,
  expectedPillBattlesPerPiece,
} from "@/core/loot";
import { EQUIP_DROP_CHANCE } from "@/data/constants";
import { regionDef } from "@/data/regions";
import { modOf } from "@/core/statsCalc";
import { resetPinia } from "@/test/specKit";
import { walkFiles, isSourceFile, readSource } from "@/test/readSource";
import { RandomService, mulberry32, rng } from "@/utils/random";
import { usePlayerStore } from "@/stores/player";
import { useInventoryStore } from "@/stores/inventory";
import { useResourcesStore } from "@/stores/resources";
import { useSettingsStore } from "@/stores/settings";
import type { StatMods } from "@/types";

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const round1 = (v: number): number => Math.round(v * 10) / 10;

type DropInput = {
  rewardMult: number;
  bias?: string;
  mods: StatMods;
  isBoss: boolean;
};

function entriesOf(input: DropInput) {
  return dropEntriesFor({ ...input, luck: 0 });
}

/**
 * 表口径的「每场期望装备件数」。
 *
 * equipment 条目：chance 钳到 0.9，`scalesWithAttempts` 让 attempts × countMult，
 * 而 countMult 在翻倍场是 2、概率 p —— 故期望件数 = chance × (1 + p)。
 * 普通战没有保底，这个数就是真值。
 */
function equipmentPerBattleFromTable(input: DropInput): number {
  const entry = entriesOf(input).equipment as {
    chance: number;
    chanceCap?: number;
    attempts?: number;
    scalesWithAttempts?: boolean;
  };
  const chance = clamp(entry.chance, 0, entry.chanceCap ?? 1);
  const p = clamp(modOf(input.mods, "doubleDropRate"), 0, 1);
  const base = Math.max(0, Math.floor(entry.attempts ?? 1));
  // 翻倍场多抽一次：E[attempts] = base × (1 - p) + 2×base × p = base × (1 + p)
  const expectedAttempts = entry.scalesWithAttempts ? base * (1 + p) : base;
  return chance * expectedAttempts;
}

/** 材料三渠道（灵草/玄铁/残页）：命中率钳 1，份数 × (1+p) —— 与 expectedMaterialsPerBattle 同源 */
function materialsFromTable(input: DropInput): number {
  const entries = entriesOf(input);
  const p = clamp(modOf(input.mods, "doubleDropRate"), 0, 1);
  const meanCount = (c: unknown): number => {
    if (typeof c === "number") return c;
    if (Array.isArray(c) && c.length === 2) return (Number(c[0]) + Number(c[1])) / 2;
    return 1;
  };
  let sum = 0;
  for (const key of ["herb", "ore", "page"] as const) {
    const entry = entries[key] as { chance: number; count?: unknown };
    sum += clamp(entry.chance, 0, 1) * meanCount(entry.count);
  }
  return round1(sum * (1 + p));
}

/** 丹药：命中率钳 1，不受福缘翻倍影响（条目 scalesWithCount/Attempts 都是关的） */
function pillBattlesFromTable(input: DropInput): number | null {
  const entry = entriesOf(input).pill as { chance: number };
  const chance = clamp(entry.chance, 0, 1);
  if (!(chance > 0)) return null;
  return Math.max(1, round1(1 / chance));
}

const BAD_BIASES = [undefined, ...BIAS_POOL];

describe("F39 · 装备期望与掉落表同源（双倍战利真的多一次）", () => {
  it("有福缘时,装备「约 N 场一件」必须把多抽的那一次算进去", () => {
    for (const p of [0.1, 0.2, 0.5]) {
      for (const dropRate of [0, 0.3]) {
        const mods = { doubleDropRate: p, dropRate } as StatMods;
        const input: DropInput = { rewardMult: 1, mods, isBoss: false };
        const preview = expectedEquipmentBattlesPerPiece({
          mods,
          rewardMult: 1,
          isBoss: false,
        })!;
        const fromTable = equipmentPerBattleFromTable(input);
        const want = 1 / fromTable;
        expect(
          Math.abs(preview - want),
          `doubleDropRate=${p} dropRate=${dropRate}:卡上写「约 ${preview} 场一件」,` +
            `而掉落表期望是 ${want.toFixed(2)} 场一件 —— 装备期望漏了福缘翻倍多抽的那一次`,
        ).toBeLessThan(0.06);
      }
    }
  });

  it("无福缘时两条口径仍然逐位相等（F39 的修复没把 p=0 那一档带偏）", () => {
    for (const mult of [1, 1.4, 1.9]) {
      for (const dropRate of [0, 0.25]) {
        const mods = { dropRate } as StatMods;
        const preview = expectedEquipmentBattlesPerPiece({
          mods,
          rewardMult: mult,
          isBoss: false,
        })!;
        const chance = clamp(EQUIP_DROP_CHANCE * mult * (1 + dropRate), 0, 0.9);
        const want = round1(1 / chance);
        expect(preview).toBe(want);
      }
    }
  });

  it("装备概率顶到 0.9 上限时,期望仍以封顶后的概率为准（不给「必出」的口子）", () => {
    const mods = { dropRate: 4, doubleDropRate: 1 } as StatMods;
    const preview = expectedEquipmentBattlesPerPiece({ mods, rewardMult: 1.9, isBoss: false })!;
    // 0.3×1.9×5 = 2.85 → 钳 0.9;两抽 → 1.8 件/场,按「场一件」口径下限 1
    expect(preview).toBe(1);
  });

  it("命中率为 0 时给 null（不编「无穷场」）", () => {
    expect(
      expectedEquipmentBattlesPerPiece({ mods: {} as StatMods, rewardMult: 0, isBoss: false }),
    ).toBeNull();
  });
});

describe("期望读数 × 掉落表 · 材料 / 丹药两行本来就同源（防回退）", () => {
  it("材料期望 = 表上三条的命中率 × 均份数 × (1+p),一位小数", () => {
    for (const mult of [1, 1.4, 1.9]) {
      for (const bias of BAD_BIASES) {
        for (const p of [0, 0.25]) {
          for (const dropRate of [0, 0.3]) {
            const mods = { doubleDropRate: p, dropRate } as StatMods;
            const input: DropInput = { rewardMult: mult, bias, mods, isBoss: false };
            const got = expectedMaterialsPerBattle({
              bias,
              mods,
              rewardMult: mult,
              isBoss: false,
              luck: 0,
            });
            expect(
              got,
              `材料期望与掉落表分叉:mult=${mult} bias=${bias ?? "无"} p=${p} dropRate=${dropRate}`,
            ).toBe(materialsFromTable(input));
          }
        }
      }
    }
  });

  it("丹药期望 = 表上命中率钳 1 的倒数;首领 ×3 真的落在表上", () => {
    for (const mult of [1, 1.6]) {
      for (const bias of BAD_BIASES) {
        for (const isBoss of [false, true]) {
          const got = expectedPillBattlesPerPiece({ bias, rewardMult: mult, isBoss });
          const want = pillBattlesFromTable({
            rewardMult: mult,
            bias,
            mods: {} as StatMods,
            isBoss,
          });
          expect(got, `丹药期望与掉落表分叉:mult=${mult} boss=${isBoss}`).toBe(want);
        }
      }
    }
  });

  it("种子化模拟:引擎真掷 10000 场,装备件数收敛到表口径（不是本文件另抄的公式）", () => {
    const p = 0.5;
    const mods = { doubleDropRate: p } as StatMods;
    const input: DropInput = { rewardMult: 1, mods, isBoss: false };
    const table = createDropTable(Object.values(entriesOf(input)));
    const local = new RandomService(mulberry32(20261214));
    const battles = 10000;
    let pieces = 0;
    for (let i = 0; i < battles; i += 1) {
      const doubled = local.chance(p) ? 2 : 1;
      for (const hit of table.roll(local, { countMult: doubled, guarantee: false })) {
        if (hit.key === "equipment") pieces += hit.count;
      }
    }
    const observed = battles / pieces;
    const want = 1 / equipmentPerBattleFromTable(input);
    expect(
      Math.abs(observed - want),
      `模拟 ${battles} 场得到 ${observed.toFixed(2)} 场/件,表口径 ${want.toFixed(2)}`,
    ).toBeLessThan(0.12);
  });
});

describe("边界登记（不改产品）", () => {
  it("B24 · isBoss 参数未被函数读:全仓没有调用方传 true（传了就先来改这里）", () => {
    const offenders: string[] = [];
    for (const file of walkFiles("src", (f) => isSourceFile(f) && !f.endsWith(".spec.ts"))) {
      const src = readSource(file);
      for (const m of src.matchAll(/expectedEquipmentBattlesPerPiece\(\{([\s\S]*?)\}\)/g)) {
        if (/isBoss:\s*true/.test(m[1]!)) offenders.push(file);
      }
    }
    expect(
      offenders,
      "expectedEquipmentBattlesPerPiece 不读 isBoss（首领战实际是每场必出一件）;" +
        "这些地方传了 true,会拿到普通战的 3.3 场/件 —— 先实现首领口径再传",
    ).toEqual([]);
    // 反空转：唯一展示点确实在调它，且传的是普通战口径
    const view = readSource("src/views/AdventureView.vue");
    expect(view).toContain("expectedEquipmentBattlesPerPiece({");
    expect(view).toContain("isBoss: false");
  });

  it("B25 · 当场折尘的装备也计进「拾获」件数（接口注释说「真正新增的实物」）", () => {
    resetPinia();
    const player = usePlayerStore();
    player.initCharacter("拾获口径", { roots: [] } as never);
    const settings = useSettingsStore();
    settings.smartKeep = {
      enabled: true,
      minQuality: 8,
      minTier: 0,
      junkBelowLine: false,
      keepCoreAffix: false,
      keepComboPiece: false,
      keepPerfectRolls: false,
      keepSetPiece: false,
    } as never;
    const inventory = useInventoryStore();
    const resources = useResourcesStore();
    const entries = dropEntriesFor({
      mods: player.finalStats.mods,
      rewardMult: 1,
      isBoss: false,
      luck: 0,
    });
    const equipChance = (entries.equipment as { chance: number }).chance;
    // 只放行装备那一掷：各渠道的概率互不相同，按表上那个数精确匹配
    vi.spyOn(rng, "chance").mockImplementation((p) => Math.abs(p - equipChance) < 1e-9);
    const bagBefore = inventory.items.length;
    const dustBefore = resources.dust;
    try {
      const drops = afterWin(regionDef("qingyun")!, 1, false);
      expect(drops.items, "本用例的前提是这一件被拾得（无论入不入包）").toBe(1);
      expect(inventory.items.length, "它没有入包 —— 是被自动回收折算成尘了").toBe(bagBefore);
      expect(resources.dust, "尘真的到账了（另有一本账）").toBeGreaterThan(dustBefore);
      expect(drops.dust, "尘同时写进掉落回执").toBe(resources.dust - dustBefore);
      // 当前口径：折尘的装备仍计 1 件「拾获」。接口注释写的是「真正新增的实物条数」，
      // 两者不一致 —— 登记为口径边界（B25），产品未改。若哪天改成只计入包件数，这条会红。
      expect(drops.items).toBe(1);
    } finally {
      vi.restoreAllMocks();
    }
  });
});
