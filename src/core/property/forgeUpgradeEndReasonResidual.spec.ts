/**
 * 炼器 · 「连强」预演与真按同一末因（B83 属性化）
 *
 * ## 历史缺陷（commit e7959f58，第四十批登记并收尾）
 *
 * `core/forge.ts` 的两条入口对同一初态给出两个「末因」：
 *
 * ```text
 * 装备 0 级、余额 0
 *   planEquipmentUpgradeAll("e")  → { count: 0, ended: "broke" }   （料尽）
 *   upgradeEquipmentAll("e")      → { count: 0, ended: "unchanged" }（没发生）
 * ```
 *
 * 「料尽」描述的是「走到哪一步停的」，一步都没走就不是料尽。界面读预演、判据读
 * 真按，各读一侧就会打架（`docs/verification/property-tests.md` 第三十九批的
 * 故障注入表里，240 组有 230 组在 0 级末因上分叉）。修复取真按那一侧：
 * 先问「有没有发生」，再问「为什么停」；`"broke"` 只表示走了几档之后料尽。
 *
 * ## 旧实现红点
 *
 * 本文件两条属性：
 *
 * 1. **任意（品质 × 层级 × 当前等级 × 炼器台 × 余额）**下预演 = 真按：
 *    步数、器尘总价、灵石总价、末因、等级增量、件上 `invested`、余额增量逐字段
 *    相等；预演只读。随机输入里 25% 是零余额，旧实现从第一组零余额输入就红
 *    （预演报 `"broke"`、真按报 `"unchanged"`）。
 * 2. **零余额**专项：对任意品质 / 层级 / 当前等级 / 炼器台，一步都走不了时
 *    预演也报 `"unchanged"`，与真按同一末因。这条把 B83 的红点做成必然形状，
 *    不依赖随机输入恰好抽到付不起的档。
 *
 * ## 输入空间
 *
 * ```text
 * 装备     9 档品质 × 层级 1..32 × 当前等级 0..12
 * 洞府     炼器台 0..7 级（决定强化上限 10..13 级）
 * 余额     25% 零（器尘与灵石都为 0）、40% 充裕（器尘 2e5 / 灵石 1e9）、
 *          其余随机（器尘 0..5000 / 灵石 0..1e6），故 max / broke / unchanged
 *          三种末因都会被走到
 * 夹具预热 track("upgrades") 并 settleRewards：track() 会顺带结算成就 / 主线 /
 * 日课，先把一次性赏领掉再摆余额，余额增量才与本次强化同账（与 fuzz27 同纪律）。
 * ```
 *
 * 固定种子由 `assertProperty` 从属性名派生；收缩向「第一档品质、层级 1、0 级、
 * 零余额」的最小反例走。
 */
import { describe, expect, it } from "vite-plus/test";
import { resetPinia, settleRewards } from "@/test/specKit";
import { resetSaveReader } from "@/core/singleWriter";
import { track } from "@/core/progress";
import { QUALITIES } from "@/data/qualities";
import { equipLevelCap, planEquipmentUpgradeAll, upgradeEquipmentAll } from "@/core/forge";
import { useDongfuStore } from "@/stores/dongfu";
import { useInventoryStore } from "@/stores/inventory";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useUiStore } from "@/stores/ui";
import { gn, toNum } from "@/utils/gnum";
import { assertProperty, int, pick } from "@/test/propertyHarness";
import type { EquipmentInstance, QualityId } from "@/types";

const QUALITY_IDS: QualityId[] = QUALITIES.map((quality) => quality.id);

interface UpgradeInput {
  quality: QualityId;
  tier: number;
  level: number;
  forgeLevel: number;
  zero: boolean;
  rich: boolean;
  dust: number;
  stone: number;
}

/** 干净世界 + 一次性赏已领完（见文件头「夹具预热」） */
function settledWorld(): {
  resources: ReturnType<typeof useResourcesStore>;
  inventory: ReturnType<typeof useInventoryStore>;
  dongfu: ReturnType<typeof useDongfuStore>;
} {
  resetPinia();
  resetSaveReader();
  useUiStore();
  const player = usePlayerStore();
  player.initCharacter("连强探针", { roots: [] } as never);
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
    resources: useResourcesStore(),
    inventory: useInventoryStore(),
    dongfu: useDongfuStore(),
  };
}

function instanceOf(quality: QualityId, tier: number, level: number): EquipmentInstance {
  return { uid: "probe", templateId: "b_qingyun", quality, tier, level, affixes: [] };
}

function arrange(input: UpgradeInput): {
  resources: ReturnType<typeof useResourcesStore>;
  inventory: ReturnType<typeof useInventoryStore>;
  before: { level: number; dust: number; stone: number };
} {
  const { resources, inventory, dongfu } = settledWorld();
  dongfu.levels = { ...dongfu.levels, forge: input.forgeLevel };
  inventory.addEquipment(instanceOf(input.quality, input.tier, input.level));
  resources.addSmall("dust", input.dust);
  resources.spiritStone = gn(input.stone);
  return {
    resources,
    inventory,
    before: {
      level: inventory.findItem("probe")!.level,
      dust: resources.dust,
      stone: toNum(resources.spiritStone),
    },
  };
}

/** ① 预演 = 真按：步数 / 总价 / 末因 / 等级 / invested / 余额逐字段同账 */
function checkPlanEqualsActual(input: UpgradeInput): string | null {
  const { resources, inventory, before } = arrange(input);
  const plan = planEquipmentUpgradeAll("probe");
  if (inventory.findItem("probe")!.level !== before.level) {
    return "预演改动了装备等级";
  }
  if (resources.dust !== before.dust) return "预演改动了器灵尘余额";
  if (toNum(resources.spiritStone) !== before.stone) return "预演改动了灵石余额";

  const cap = equipLevelCap();
  if (before.level >= cap) {
    if (plan !== null) return `已到顶（${before.level}/${cap}）却仍给出本轮预算`;
    const actual = upgradeEquipmentAll("probe");
    if (actual.count !== 0 || actual.ended !== "unchanged") {
      return `已到顶的真按给出了 count=${actual.count} / ended=${actual.ended}`;
    }
    return null;
  }
  if (!plan) return `未到顶（${before.level}/${cap}）却没有本轮预算`;

  if (plan.fromLevel !== before.level)
    return `预演 fromLevel ${plan.fromLevel} ≠ 起始 ${before.level}`;
  if (plan.toLevel !== plan.fromLevel + plan.count) {
    return `预演 toLevel ${plan.toLevel} ≠ fromLevel+count ${plan.fromLevel + plan.count}`;
  }
  if (plan.count < 0 || plan.count > cap - before.level) {
    return `预演步数 ${plan.count} 越出 0..${cap - before.level}`;
  }
  if (plan.count === 0) {
    if (plan.ended !== "unchanged") {
      return `一步都走不了时预演末因是「${plan.ended}」，应为「unchanged」（B83 旧实现报 broke）`;
    }
  } else if (plan.toLevel >= cap) {
    if (plan.ended !== "max") return `本轮到顶（${plan.toLevel}/${cap}）却报「${plan.ended}」`;
  } else if (plan.ended !== "broke") {
    return `本轮未到顶（${plan.toLevel}/${cap}）却报「${plan.ended}」`;
  }

  const actual = upgradeEquipmentAll("probe");
  if (actual.count !== plan.count) return `预演 ${plan.count} 档，真按 ${actual.count} 档`;
  if (actual.dust !== plan.dust) return `预演尘 ${plan.dust}，真扣 ${actual.dust}`;
  if (Math.abs(toNum(actual.stone) - toNum(plan.stone)) > 1e-6) {
    return `预演灵石 ${toNum(plan.stone)}，真扣 ${toNum(actual.stone)}`;
  }
  if (actual.ended !== plan.ended) {
    return `预演末因「${plan.ended}」，真按末因「${actual.ended}」`;
  }

  const after = inventory.findItem("probe")!;
  if (after.level !== before.level + actual.count) {
    return `等级增量 ${after.level - before.level} ≠ 真按 ${actual.count}`;
  }
  const invested = after.invested ?? { dust: 0, stone: gn(0) };
  if (invested.dust !== actual.dust)
    return `件上 invested.dust ${invested.dust} ≠ 实扣 ${actual.dust}`;
  if (toNum(invested.stone) !== toNum(actual.stone)) {
    return `件上 invested.stone ${toNum(invested.stone)} ≠ 实扣 ${toNum(actual.stone)}`;
  }
  if (resources.dust !== before.dust - actual.dust) {
    return `器尘余额 ${resources.dust} ≠ ${before.dust} - ${actual.dust}`;
  }
  if (Math.abs(toNum(resources.spiritStone) - (before.stone - toNum(actual.stone))) > 1e-6) {
    return (
      `灵石余额 ${toNum(resources.spiritStone)} ≠ ${before.stone} - ` +
      `${toNum(actual.stone)}（一次性赏没有领干净？）`
    );
  }
  return null;
}

/** ② 零余额：一步都走不了时预演与真按同为 unchanged */
function checkZeroStepEndReason(input: UpgradeInput): string | null {
  const { resources, before } = arrange({ ...input, zero: true, dust: 0, stone: 0 });
  const plan = planEquipmentUpgradeAll("probe");
  const cap = equipLevelCap();
  if (before.level >= cap) return null; // 到顶由 ① 守，这里只问「有预算但一步都走不了」
  if (!plan) return `零余额且未到顶（${before.level}/${cap}）却没有本轮预算`;
  if (plan.count !== 0) return `零余额却预演了 ${plan.count} 档`;
  if (plan.ended !== "unchanged") {
    return `零余额时预演末因「${plan.ended}」—— B83 旧实现报 broke，与真按的 unchanged 打架`;
  }
  const actual = upgradeEquipmentAll("probe");
  if (actual.count !== 0) return `零余额却真按了 ${actual.count} 档`;
  if (actual.ended !== "unchanged") {
    return `零余额时真按末因「${actual.ended}」—— 与预演的 unchanged 打架`;
  }
  if (resources.dust !== before.dust || toNum(resources.spiritStone) !== before.stone) {
    return "一步都没走成却动了余额";
  }
  return null;
}

function genUpgrade(rng: () => number): UpgradeInput {
  const roll = rng();
  const zero = roll < 0.25;
  const rich = !zero && roll < 0.65;
  return {
    quality: pick(rng, QUALITY_IDS),
    tier: int(rng, 1, 32),
    level: int(rng, 0, 12),
    forgeLevel: int(rng, 0, 7),
    zero,
    rich,
    dust: zero ? 0 : rich ? 200_000 : int(rng, 0, 5000),
    stone: zero ? 0 : rich ? 1_000_000_000 : int(rng, 0, 1_000_000),
  };
}

function shrinkUpgrade(
  input: UpgradeInput,
  stillFails: (candidate: UpgradeInput) => boolean,
): UpgradeInput[] {
  const out: UpgradeInput[] = [];
  const push = (patch: Partial<UpgradeInput>): void => {
    const candidate = { ...input, ...patch };
    if (stillFails(candidate)) out.push(candidate);
  };
  if (input.level > 0) push({ level: 0 });
  if (input.tier > 1) push({ tier: 1 });
  if (input.forgeLevel > 0) push({ forgeLevel: 0 });
  if (input.dust > 0) push({ dust: 0, zero: true, rich: false });
  if (input.stone > 0) push({ stone: 0, zero: true, rich: false });
  if (input.quality !== QUALITY_IDS[0]) push({ quality: QUALITY_IDS[0]! });
  return out;
}

describe("B83 · 连强的预演与真按同一末因", () => {
  it("任意品质/层级/等级/炼器台/余额：步数、总价、末因、余额逐字段同账，预演只读", () => {
    expect(() =>
      assertProperty<UpgradeInput>({
        name: "B83 连强预演与真按同账",
        runs: 48,
        gen: genUpgrade,
        check: checkPlanEqualsActual,
        shrink: shrinkUpgrade,
      }),
    ).not.toThrow();
  });

  it("零余额：一步都走不了时预演也报 unchanged，与真按同一末因", () => {
    expect(() =>
      assertProperty<UpgradeInput>({
        name: "B83 零余额末因 unchanged",
        runs: 36,
        gen: genUpgrade,
        check: checkZeroStepEndReason,
        shrink: shrinkUpgrade,
      }),
    ).not.toThrow();
  });
});
