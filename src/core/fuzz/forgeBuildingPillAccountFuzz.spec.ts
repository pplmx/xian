/**
 * 装备连强 / 法宝下一重 / 洞府连升 / 丹炉连炼 · 四笔「批量 = 连点的宏」的账（fuzz27）
 *
 * ## 与既有判据的分工（先读，避免重复）
 *
 * ```text
 * core/salvage.spec                 单点/连强各一组固定样例；分解返还的上下界
 * fuzz/inventorySanitizeFuzz        坏档 level 负数/超大时连强不许倒赚（坏档域）
 * fuzz/dongfuBuildFuzz              F23：预演与真按在 5 座建筑 × 固定辖限 5 的随机对账
 * fuzz/buildingOfflineFuzz          建筑产出与离线；连升只做固定 steps 的预演
 * fuzz/alchemyBatchFuzz             F40 / B26：连服与连炼、丹方册的固定输入
 * fuzz/artifactForgeResonanceFuzz   祭炼价目与真扣、共鸣 hook、审计全价
 * fuzz/artifactPlanFuzz             法宝席位计划 vs store 实动（B44）
 * ```
 *
 * 它们没有把这四件事铺开问过：
 *
 * ```text
 *   ① 装备「连强到顶」：卡面读的 `planEquipmentUpgradeAll` 与按钮真按的
 *      `upgradeEquipmentAll`，在任意（品质 × 层级 × 当前等级 × 折扣来源 × 余额）上
 *      是否逐字段同一账？预演只读、真扣不越余额、件上的 invested 与实扣同源；
 *      再与「一级一级点 `upgradeEquipment`」对同一初态的同账。
 *   ② 法宝「下一重预告」：`artifactNextLevelGain` 的 from/to 是否逐位等于
 *      `artifactValue` 在 level 与 level+1 的值（封顶件 / 震慑 / 吸命三种形状）。
 *   ③ 洞府「连升」：F23 的对账只覆盖 5 座建筑、major=1、辖限 5；
 *      全 7 座 × major {0,1,2,5,20} × 洞府 0..4 级 × 步数 1..8 时呢？
 *   ④ 丹炉「连炼」：任意丹方 × 随机材料/灵石/成败流下，批量是否严格等于
 *      逐炉 `craftPill`（含残料保回、技艺/丹方掌握、失败计数、入包枚数）？
 * ```
 *
 * ## 输入空间
 *
 * ```text
 *   装备：9 档品质 × 层级 1..32 × 当前等级 0..4 × 炼器台 0..7 级 × 巧匠天赋 0/1
 *         × 灵石 0..1e6 × 器灵尘 0..5000
 *   法宝：49 件 × 0..9 重
 *   建筑：7 座 × major {0,1,2,5,20} × 洞府等级 0..4 × 各座当前等级 0..maxLevel
 *         × 步数 1..8 × 灵石 0..1e6 × 玄铁 0..1000
 *   丹炉：77 张有方丹方 × 灵草 {成本的 1~5 倍} × 灵石 {1e15}
 *         × 固定种子；批量与逐炉使用同一段随机流的拷贝
 * ```
 *
 * ## 结论
 *
 * 未发现可达真缺陷。四条付账路径在本输入空间上逐字段一致。B83 已在本轮按真按侧收紧，
 * 另引既有 B26：
 *
 * - **B83（已修）**：`planEquipmentUpgradeAll` 的 `ended` 一步都走不了时改报
 *   `unchanged`，与 `upgradeEquipmentAll` 的返回值同一口径。从前计划报 `broke`
 *   （料尽）、真按报 `unchanged`（没发生），同一个初态两份末因。
 *
 * `craftPillBatch` / `usePillBatch` 的 `count ≤ 1`（含 0 / 负数）当一次，是既有 B26；
 * 本文件按现状只把 5 当作批量入口，不重复登记。
 *
 * 说明：`track()` 会顺带结算成就 / 主线 / 日课并发放奖励，从而让 resources 的绝对增量
 * 混进「与本次动作无关的另一本账」。本文件在夹具初始化阶段先把这几类一次性赏领掉
 * （`settleRewards` + 预推进计数），再摆余额 —— 这与 `salvage.spec` 的 warmup 同一条纪律。
 */
import { describe, expect, it, vi } from "vite-plus/test";
import { resetPinia, settleRewards } from "@/test/specKit";
import { track } from "@/core/progress";
import { resetSaveReader } from "@/core/singleWriter";
import {
  ARTIFACTS,
  ARTIFACT_MAX_LEVEL,
  artifactNextLevelGain,
  artifactValue,
} from "@/data/artifacts";
import { BUILDINGS } from "@/data/buildings";
import { PILLS } from "@/data/pills";
import { recipeCraft } from "@/data/crafting";
import { QUALITIES } from "@/data/qualities";
import { gn, toNum } from "@/utils/gnum";
import { mulberry32 } from "@/utils/random";
import { pillCraftCost } from "@/core/pillCraftNumbers";
import { craftPill, craftPillBatch } from "@/core/pillService";
import {
  buildingUpgradeBatchCost,
  buildingUpgradeN,
  buildingUpgradePreview,
} from "@/core/buildingService";
import { planEquipmentUpgradeAll, upgradeEquipment, upgradeEquipmentAll } from "@/core/forge";
import { useDongfuStore } from "@/stores/dongfu";
import { useInventoryStore } from "@/stores/inventory";
import { useLoreStore } from "@/stores/lore";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useUiStore } from "@/stores/ui";
import type { EquipmentInstance, QualityId } from "@/types";

/*
 * 丹炉的成败与双成走 `@/utils/random` 的单例 `rng`；批量与逐炉两条路径要放同一段
 * 随机流，故把源函数换成可赋值的一份。抽牌函数仍用原模块的 `mulberry32`。
 */
let randFn: () => number = () => 0;
vi.mock("@/utils/random", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/utils/random")>();
  return { ...mod, rng: new mod.RandomService(() => randFn()) };
});

type Rng = () => number;
const SEED = 20261214;

/** 装备对应的一件可强化物：暮云剑是凡品短兵，品质/层级由用例给 */
function mk(uid: string, quality: QualityId, tier: number, level: number): EquipmentInstance {
  return { uid, templateId: "b_qingyun", quality, tier, level, affixes: [] };
}

/**
 * 干净世界 + 一次性赏已领完。
 *
 * 预推进这几个计数会顺带把「升级 N 次 / 分解 N 件 / 炼成 N 炉」那几档成就、主线与
 * 当日日课结掉 —— 之后再发生的 track() 不会再发第二笔，余额增量才与本次动作同账。
 */
function settledWorld(): {
  player: ReturnType<typeof usePlayerStore>;
  resources: ReturnType<typeof useResourcesStore>;
  inventory: ReturnType<typeof useInventoryStore>;
  dongfu: ReturnType<typeof useDongfuStore>;
} {
  resetPinia();
  resetSaveReader();
  useUiStore();
  const player = usePlayerStore();
  player.initCharacter("探针", { roots: [] } as never);
  for (const key of [
    "upgrades",
    "decomposed",
    "buildingUpgrades",
    "pillsCrafted",
    "pillsFailed",
  ] as const) {
    track(key, 1000);
  }
  settleRewards();
  return {
    player,
    resources: useResourcesStore(),
    inventory: useInventoryStore(),
    dongfu: useDongfuStore(),
  };
}

function pick<T>(rng: Rng, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)]!;
}

describe("装备连强 · 卡面预演 = 真按账", () => {
  it("随机 240 组：预演只读、级数/总价/余额/件上 invested 四账同源；末因可解释", () => {
    const rng = mulberry32(SEED);
    let upgraded = 0;
    let refused = 0;
    const drift: string[] = [];
    for (let trial = 0; trial < 240; trial += 1) {
      const { player, resources, inventory, dongfu } = settledWorld();
      dongfu.levels = { ...dongfu.levels, forge: Math.floor(rng() * 8) };
      // 巧匠:forgeDiscount 0.15，从天赋通道进 finalStats
      if (rng() < 0.3) player.reincarnation.talents = ["t_qiao"];
      const quality = pick(rng, QUALITIES);
      const tier = 1 + Math.floor(rng() * 32);
      const level = Math.floor(rng() * 5);
      inventory.addEquipment(mk("e", quality.id, tier, level));
      resources.addSmall("dust", Math.floor(rng() * 5000));
      resources.spiritStone = gn(Math.floor(rng() * 1e6));

      const before = {
        level: inventory.findItem("e")!.level,
        dust: resources.dust,
        stone: toNum(resources.spiritStone),
      };
      const plan = planEquipmentUpgradeAll("e");
      // 只读：预演不许动任何一格
      if (
        inventory.findItem("e")!.level !== before.level ||
        resources.dust !== before.dust ||
        toNum(resources.spiritStone) !== before.stone
      ) {
        drift.push(`#${trial}: 预演改动了 store`);
      }
      const actual = upgradeEquipmentAll("e");
      const after = inventory.findItem("e")!;
      if (!plan) {
        if (actual.count !== 0) drift.push(`#${trial}: 没有计划却升了 ${actual.count}`);
        refused += 1;
        continue;
      }
      if (actual.count !== plan.count)
        drift.push(`#${trial}: 预演 ${plan.count} 级，真按 ${actual.count}`);
      if (toNum(actual.stone) !== toNum(plan.stone)) drift.push(`#${trial}: 灵石总价不同`);
      if (actual.dust !== plan.dust) drift.push(`#${trial}: 尘总价不同`);
      if (after.level !== before.level + actual.count) drift.push(`#${trial}: 等级增量不符`);
      if ((after.invested?.dust ?? 0) !== actual.dust)
        drift.push(`#${trial}: invested.dust 与实扣不同`);
      if (
        (after.invested?.stone?.m ?? 0) !== actual.stone.m ||
        (after.invested?.stone?.e ?? 0) !== actual.stone.e
      ) {
        drift.push(`#${trial}: invested.stone 与实扣不同`);
      }
      // 赏已领完，故余额增量必须恰等于实扣
      if (resources.dust !== before.dust - actual.dust) drift.push(`#${trial}: 尘余额不符`);
      if (Math.abs(toNum(resources.spiritStone) - (before.stone - toNum(actual.stone))) > 1e-6) {
        drift.push(
          `#${trial}: 灵石余额不符 ${before.stone} - ${toNum(actual.stone)} ≠ ${toNum(resources.spiritStone)}`,
        );
      }
      if (actual.count > 0) {
        upgraded += 1;
        const cap = 10 + Math.floor(dongfu.levels.forge / 2);
        if (after.level === cap && actual.ended !== "max") drift.push(`#${trial}: 到顶未报 max`);
        if (after.level < cap && actual.ended !== "broke")
          drift.push(`#${trial}: 未到顶未报 broke`);
      } else {
        if (actual.ended !== "unchanged") drift.push(`#${trial}: 零级被报成 ${actual.ended}`);
        // B83（已修）：预演与真按同一个末因 —— 一步都没走就是 unchanged
        if (plan.ended !== "unchanged") drift.push(`#${trial}: 零级计划末因 ${plan.ended}`);
        if (plan.ended !== actual.ended)
          drift.push(`#${trial}: 零级预演 ${plan.ended} ≠ 真按 ${actual.ended}`);
        refused += 1;
      }
    }
    expect(upgraded, "240 组里没有一组真升成 —— 判据空转").toBeGreaterThan(50);
    expect(refused, "240 组里没有一组被拒 —— 失败分支没被走过").toBeGreaterThan(30);
    expect(drift, "连强预演与真按分叉").toEqual([]);
  });

  it("连强 = 一级一级点：同一初态下等级 / invested / 余额逐字段相同", () => {
    const rng = mulberry32(SEED + 1);
    for (let trial = 0; trial < 40; trial += 1) {
      const quality = pick(rng, QUALITIES);
      const tier = 1 + Math.floor(rng() * 32);
      const level = Math.floor(rng() * 5);
      const dust = Math.floor(rng() * 5000);
      const stone = Math.floor(rng() * 1e6);
      const forge = Math.floor(rng() * 8);

      const batchWorld = settledWorld();
      batchWorld.dongfu.levels = { ...batchWorld.dongfu.levels, forge };
      batchWorld.inventory.addEquipment(mk("e", quality.id, tier, level));
      batchWorld.resources.addSmall("dust", dust);
      batchWorld.resources.spiritStone = gn(stone);
      const batch = upgradeEquipmentAll("e");
      const batchItem = batchWorld.inventory.findItem("e")!;

      const singleWorld = settledWorld();
      singleWorld.dongfu.levels = { ...singleWorld.dongfu.levels, forge };
      singleWorld.inventory.addEquipment(mk("e", quality.id, tier, level));
      singleWorld.resources.addSmall("dust", dust);
      singleWorld.resources.spiritStone = gn(stone);
      let singles = 0;
      while (upgradeEquipment("e")) {
        singles += 1;
        if (singles > 20) break; // 防御：循环若不推进，立刻在下面断言里露出来
      }
      const singleItem = singleWorld.inventory.findItem("e")!;

      expect(singles, "#" + trial + ": 逐级点到的层数与批量不同").toBe(batch.count);
      expect(singleItem.level, "#" + trial + ": 等级不同").toBe(batchItem.level);
      expect(singleItem.invested?.dust ?? 0, "#" + trial + ": invested.dust 不同").toBe(
        batchItem.invested?.dust ?? 0,
      );
      expect(toNum(singleWorld.resources.spiritStone), "#" + trial + ": 灵石余额不同").toBeCloseTo(
        toNum(batchWorld.resources.spiritStone),
        6,
      );
      expect(singleWorld.resources.dust, "#" + trial + ": 器灵尘余额不同").toBe(
        batchWorld.resources.dust,
      );
    }
  });
});

describe("法宝祭炼 · 下一重预告与真值同源", () => {
  it("49 件 × 0..9 重：artifactNextLevelGain 的 from/to 逐位等于 artifactValue(level / level+1)", () => {
    let checked = 0;
    for (const def of ARTIFACTS) {
      for (let level = 0; level < ARTIFACT_MAX_LEVEL; level += 1) {
        const gain = artifactNextLevelGain(def, level);
        expect(gain, `${def.name} ${level} 重没有下一重预告`).not.toBeNull();
        const now = artifactValue(def, level);
        const next = artifactValue(def, level + 1);
        expect(gain!.level).toBe(level + 1);
        for (const p of gain!.passive) {
          expect(p.from, `${def.name}:${p.key} 现值`).toBeCloseTo(now.passive[p.key] ?? 0, 12);
          expect(p.to, `${def.name}:${p.key} 下一重`).toBeCloseTo(next.passive[p.key] ?? 0, 12);
        }
        if (def.active.effect.type === "stun") {
          expect(gain!.active, "震慑没有数值，不该报下一重主体数值").toBeNull();
        } else {
          expect(gain!.active, `${def.name} 没有下一重主体数值`).not.toBeNull();
          expect(gain!.active!.from).toBeCloseTo(now.active.amount, 12);
          expect(gain!.active!.to).toBeCloseTo(next.active.amount, 12);
        }
        if (def.active.effect.type === "drain") {
          expect(gain!.heal, `${def.name} 吸命没有回补预告`).toBeDefined();
          expect(gain!.heal!.from).toBeCloseTo(now.active.heal ?? 0, 12);
          expect(gain!.heal!.to).toBeCloseTo(next.active.heal ?? 0, 12);
        } else {
          expect(gain!.heal, `${def.name} 只有吸命才有回补预告`).toBeUndefined();
        }
        checked += 1;
      }
      expect(artifactNextLevelGain(def, ARTIFACT_MAX_LEVEL), `${def.name} 满重还有预告`).toBeNull();
    }
    expect(checked, "一条预告都没比").toBe(ARTIFACTS.length * ARTIFACT_MAX_LEVEL);
  });
});

describe("洞府连升 · 全 7 座 × 任意境界/辖限/余额：预演 = 真按", () => {
  it("随机 300 组：只读、级数/总价/余额/末因逐字段相同", () => {
    const rng = mulberry32(SEED + 2);
    const drift: string[] = [];
    let gained = 0;
    let stopped = 0;
    for (let trial = 0; trial < 300; trial += 1) {
      const { player, resources, dongfu } = settledWorld();
      player.major = pick(rng, [0, 1, 2, 5, 20]);
      const def = pick(rng, BUILDINGS);
      const level = Math.floor(rng() * (def.maxLevel + 1));
      dongfu.levels = {
        ...dongfu.levels,
        mansion: Math.floor(rng() * 5),
        [def.id]: level,
      };
      resources.spiritStone = gn(Math.floor(rng() * 1e6));
      resources.ore = Math.floor(rng() * 1000);
      const count = 1 + Math.floor(rng() * 8);
      const before = {
        level: dongfu.levels[def.id] ?? 0,
        stone: toNum(resources.spiritStone),
        ore: resources.ore,
      };
      const preview = buildingUpgradeBatchCost(def.id, count);
      if (
        (dongfu.levels[def.id] ?? 0) !== before.level ||
        toNum(resources.spiritStone) !== before.stone ||
        resources.ore !== before.ore
      ) {
        drift.push(`#${trial}: 连升预演改动了 store`);
      }
      const actual = buildingUpgradeN(def.id, count);
      if (preview.levels !== actual.levelsGained) drift.push(`#${trial}: 级数不同`);
      if (toNum(preview.stone) !== toNum(actual.stone)) drift.push(`#${trial}: 灵石总价不同`);
      if (preview.ore !== actual.ore) drift.push(`#${trial}: 玄铁总价不同`);
      if ((dongfu.levels[def.id] ?? 0) !== before.level + actual.levelsGained) {
        drift.push(`#${trial}: 等级增量不符`);
      }
      // 只核「不欠账」：buildingUpgradeN 末尾的 track 可能触发主线/日课的赏格，
      // 余额里会混进与本次连升无关的另一笔（与装备侧不同，那几档已由预推进领完）。
      if (toNum(resources.spiritStone) < 0 || resources.ore < 0) {
        drift.push(`#${trial}: 连升后余额为负`);
      }
      if (preview.capped !== (preview.levels > 0 && preview.levels < count)) {
        drift.push(`#${trial}: capped 口径不符`);
      }
      if (actual.levelsGained > 0) gained += 1;
      else stopped += 1;
    }
    // 单步预览的「现 / 将」配对也必须对每一座、每一级成立（含首建）
    for (const def of BUILDINGS) {
      for (let level = 0; level < def.maxLevel; level += 1) {
        const cur = level > 0 ? def.effectText(level) : [];
        const nxt = def.effectText(level + 1);
        const preview = buildingUpgradePreview(def.id, level, def.maxLevel);
        if (preview.built !== (level === 0)) drift.push(`${def.name} ${level}: built 口径不符`);
        for (let i = 0; i < nxt.length; i += 1) {
          if ((cur[i] ?? "") === nxt[i]) continue;
          const row = preview.rows.find((r) => r.next === nxt[i]);
          if (!row || row.current !== (cur[i] ?? "")) {
            drift.push(`${def.name} ${level}: 第 ${i} 项「现/将」没配对`);
          }
        }
      }
    }
    expect(gained, "300 组里没有一组真升成 —— 判据空转").toBeGreaterThan(40);
    expect(stopped, "300 组里没有一组被拦住 —— 失败分支没被走过").toBeGreaterThan(40);
    expect(drift, "洞府连升预演与真按分叉").toEqual([]);
  });
});

describe("丹炉连炼 · 批量 = 逐炉的宏", () => {
  it("77 张有方丹方 × 随机材料/灵石：炉数/枚数/败数/入包/灵草/灵石/技艺/掌握逐字段相同", () => {
    const RECIPES = PILLS.filter((p) => p.recipe);
    const rng = mulberry32(SEED + 3);
    const drift: string[] = [];
    let fired = 0;
    for (const pill of RECIPES) {
      const cost = pillCraftCost(pill.id);
      if (!cost) continue;
      const craft = recipeCraft(pill)!;
      const seed = Math.floor(rng() * 1e9);
      const herbStock = Math.floor(cost.herb * (1 + rng() * 4));
      const stone = 1e15;
      const grade = cost.herbGrade;

      const prep = (): void => {
        const w = settledWorld();
        const lore = useLoreStore();
        lore.addRecipeMastery(pill.id, 0.8);
        for (const mid of craft.materials) lore.advanceLore(mid, 3);
        w.resources.herbs = { ...w.resources.herbs, [grade]: herbStock };
        w.resources.spiritStone = gn(stone);
      };
      const snapshot = (): Record<string, unknown> => ({
        pills: { ...useInventoryStore().pills },
        herbs: { ...useResourcesStore().herbs },
        stone: toNum(useResourcesStore().spiritStone),
        skill: { ...useLoreStore().skillExp },
        recipe: { ...useLoreStore().recipeLore },
      });

      // 路径 A：批量（两条路径在开炉前放同一段随机流；prep 本身不消耗它）
      randFn = mulberry32(seed);
      prep();
      const batch = craftPillBatch(pill.id, 5);
      const a = snapshot();

      // 路径 B：逐炉
      randFn = mulberry32(seed);
      prep();
      let rounds = 0;
      let made = 0;
      let failed = 0;
      for (let i = 0; i < 5; i += 1) {
        const out = craftPill(pill.id);
        if (out.aborted) break;
        rounds += 1;
        made += out.count;
        if (!out.ok) failed += 1;
      }
      const b = snapshot();

      if (JSON.stringify(a) !== JSON.stringify(b)) drift.push(`${pill.id}: 两侧状态不同`);
      if (batch.rounds !== rounds) drift.push(`${pill.id}: 炉数 ${batch.rounds}/${rounds}`);
      if (batch.made !== made) drift.push(`${pill.id}: 枚数 ${batch.made}/${made}`);
      if (batch.failed !== failed) drift.push(`${pill.id}: 败数 ${batch.failed}/${failed}`);
      if (rounds > 0) fired += 1;
    }
    expect(drift).toEqual([]);
    expect(fired, "77 张方子没有一张真开过炉 —— 判据空转").toBeGreaterThan(50);
  });
});
