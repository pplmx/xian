/**
 * 炼丹 · 保料比例的边界：炸炉回草不许超过这一炉下过的草（F13 回归）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * `pillBatch.spec` 守的是「批量与连点等价」「残料账不许在合并提示时丢」；
 * `pillService.spec` 守单炉成败与保料的存在性；`useBrewing.spec` 守炉前存货与药力。
 * 它们都默认保料率 < 1。而保料率是**乘出来的**：
 *
 *   `salvageRatio(技艺) × (1 + craftSalvage)`，技艺上限 0.5，craftSalvage 无帽子。
 *
 * craftSalvage 的来源：三件首饰（项链 / 戒指 / 法宝位）各有 sal1(0.05~0.1) 与
 * sal2(0.1~0.2) 两条词条，定心丹 buff 再 +0.5 —— 拉满即 0.9 + 0.5 = 1.4。
 * 技艺逼近 100 时乘积 > 100%：
 *
 *   `spentOnFail` 返回 **负数**（`cost − floor(cost × (>1))`），
 *   `resources.spendHerbs(负数)` 静默拒收（`stores/resources.ts:99`），
 *   而 `craftPill` 的 `kept = cost.herb − spent` 与 `useBrewing.keptHerb`
 *   照旧把「保得 ×N」报成 > 投入。
 *
 * 这不影响资源账（草实际没多给），但炉前承诺与炸炉回执都在撒谎 ——
 * 与 F9（回气丹回执超过实扣）同一族，只是方向相反。
 *
 * ## 输入空间
 *
 * `(丹方, 技艺, 装备 craftSalvage 词条, 定心丹 buff, 矿石/灵石, 随机种子)`。
 * 本文件用真实 store 装配：三件首饰词条 roll=0.99 + 定心 buff + 满技艺，
 * 再强制炸炉（`rng.rand = 1`）—— 输入全部来自公开状态写入口，不是手改档。
 *
 * 修复：`engineCraft.spentOnFail` 把保料夹在 `[0, 投入]`；
 * `useBrewing.keptHerb` 同步夹到 `≤ cost.herb`，两处同源。
 * 修复前 A/B/C 三条红；普通保料（6 草保 1）的守卫绿。
 */
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { gn } from "@/utils/gnum";
import { resetPinia } from "@/test/specKit";
import { usePlayerStore } from "@/stores/player";
import { useInventoryStore } from "@/stores/inventory";
import { useLoreStore } from "@/stores/lore";
import { useResourcesStore } from "@/stores/resources";
import { useCultivationStore } from "@/stores/cultivation";
import { useUiStore } from "@/stores/ui";
import { useBrewing } from "@/composables/useBrewing";
import { craftPill } from "@/core/pillService";
import { runCraft } from "@/core/engineCraft";
import { craftability } from "@/core/craftability";
import { pillCraftCost } from "@/core/pillCraftNumbers";
import { SKILL_IDS } from "@/data/crafting";
import type { HerbGrade } from "@/data/herbGrades";
import { EQUIPMENT_TEMPLATES } from "@/data/equipment";
import { rng, RandomService } from "@/utils/random";

const GLOBAL_RNG = rng as unknown as { rand: () => number };
const ORIGINAL_RAND = GLOBAL_RNG.rand;

const ID = "p_kaitian"; // 开天丹：576 草，取整后最能暴露「保得比下过的还多」
const CHEAP = "p_huichun"; // 6 草：守卫普通保料仍按整株、不被 clamp 抹平

beforeEach(() => {
  resetPinia();
  GLOBAL_RNG.rand = ORIGINAL_RAND;
  // 通知端口由 ui store 在 setup 时接上；不先取它，core 的 notify 会被静默丢弃。
  useUiStore();
});
afterEach(() => {
  GLOBAL_RNG.rand = ORIGINAL_RAND;
});

/** 把保料率推到 >100%：满技艺 + 三件首饰 sal1+sal2 + 定心丹(0.5) */
function overSalvageSetup(): { herb: number; grade: HerbGrade } {
  const player = usePlayerStore();
  player.major = 20;
  const lore = useLoreStore();
  lore.addRecipeMastery(ID, 1);
  // 技艺双曲饱和：40000 exp ≈ 98.5 级（data/crafting 的 SKILL_EXP_SCALE = 600）
  for (const s of SKILL_IDS) lore.addSkillExp(s, 40000);

  const inv = useInventoryStore();
  const slots = ["necklace", "ring", "talisman"] as const;
  for (const [i, slot] of slots.entries()) {
    const tpl = EQUIPMENT_TEMPLATES.find((t) => t.slot === slot)!;
    inv.addEquipment({
      uid: `f13-jew-${i}`,
      templateId: tpl.id,
      quality: "divine",
      tier: 32,
      level: 0,
      affixes: [
        { id: "sal1", roll: 0.99 },
        { id: "sal2", roll: 0.99 },
      ],
      invested: { dust: gn(0), stone: gn(0) },
      reforgeCount: 0,
      sealedAffixIds: [],
    } as never);
    inv.equip(`f13-jew-${i}`, slot);
  }
  useCultivationStore().addBuff("buff_dingxin", Date.now());

  const cost = pillCraftCost(ID)!;
  const res = useResourcesStore();
  res.grantHerbs(cost.herb + 10, cost.herbGrade);
  res.addStone(gn(1e30));
  return { herb: cost.herb, grade: cost.herbGrade };
}

describe("F13 保料比例 >100% 时，实扣与回执都必须夹回投入", () => {
  it("A 引擎 spent：herb 的实扣不得为负，保料不得超过投入", () => {
    const { herb } = overSalvageSetup();
    const able = craftability(ID)!;
    const salvage = 0.2 + 0.3 * Math.min(1, able.skill / 100);
    const mod = usePlayerStore().finalStats.mods.craftSalvage ?? 0;
    expect(
      salvage * (1 + mod),
      "夹具失效：保料率没有超过 100%，这条就分不出新旧行为",
    ).toBeGreaterThan(1);

    const out = runCraft(ID, { pillId: ID, canPay: true }, new RandomService(() => 0.999999));
    expect(out.fired).toBe(true);
    const spent = out.spent.find((c) => c.key === "herb")!.amount as number;
    expect(spent, "spent 出现负实扣 —— spendHerbs 会静默拒收，账与回报分叉").toBeGreaterThanOrEqual(
      0,
    );
    expect(spent, "保料不可能超过这一炉下的草").toBeLessThanOrEqual(herb);
    expect(herb - spent, "保料应夹在 [0, 投入]").toBeLessThanOrEqual(herb);
  });

  it("B craftPill 回执：炸炉报的「保得灵草 ×N」不得超过实际投入", () => {
    const { herb } = overSalvageSetup();
    GLOBAL_RNG.rand = () => 0.999999;
    const out = craftPill(ID);
    expect(out.ok).toBe(false);
    expect(out.salvaged, "返回的保料数超过了投入").toBeLessThanOrEqual(herb);

    const text = useUiStore().toasts.at(-1)?.text ?? "";
    const n = Number(/保得灵草 ×(\d+)/.exec(text)?.[1] ?? NaN);
    expect(Number.isFinite(n), `回执没有报数：${text}`).toBe(true);
    expect(n, `回执报的 ${n} 株比这一炉下的 ${herb} 株还多`).toBeLessThanOrEqual(herb);
  });

  it("C 炉前账：useBrewing.keptHerb 与结算同一条夹取，不许承诺保得比投入多", () => {
    const { herb } = overSalvageSetup();
    const { recipes } = useBrewing();
    const row = recipes.value.find((r) => r.def.id === ID);
    expect(row, "开天丹应在已知方里 —— 否则这条没有判别力").toBeTruthy();
    expect(row!.keptHerb, "炉前承诺的保料量超过了投入").toBeLessThanOrEqual(herb);
    expect(row!.keptHerb).toBe(herb);
  });

  it("守卫：普通保料仍按整株取整，没被 clamp 抹成 0（6 草 × 20% = 保 1 扣 5）", () => {
    const player = usePlayerStore();
    player.major = 0;
    const lore = useLoreStore();
    lore.addRecipeMastery(CHEAP, 1);
    const cost = pillCraftCost(CHEAP)!;
    expect(cost.herb, "这条守卫假定回春丹是 6 草").toBe(6);
    useResourcesStore().grantHerbs(cost.herb, cost.herbGrade);
    useResourcesStore().addStone(gn(1e12));

    const out = runCraft(CHEAP, { pillId: CHEAP, canPay: true }, new RandomService(() => 0.999999));
    expect(out.fired).toBe(true);
    const spent = out.spent.find((c) => c.key === "herb")!.amount as number;
    expect(spent, "6 草 × 20% 应保 1 扣 5；clamp 不该把正常保料也压成 0").toBe(5);
  });
});
