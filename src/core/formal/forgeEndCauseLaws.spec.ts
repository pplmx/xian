/**
 * 形式化验证 · 连强「预演 = 真按」的末因口径（B83）
 *
 * ## 来源
 *
 * B83：`planEquipmentUpgradeAll` 在一步都走不了时曾报 `ended: "broke"`（料尽），
 * 而 `upgradeEquipmentAll` 按 `count === 0` 报 `"unchanged"` —— 同一个初态两份末因，
 * 界面 / 判据各读一侧就会打架。修在 `src/core/forge.ts`：计划侧改成
 * `count === 0 ? "unchanged" : 到顶 ? "max" : "broke"`，`"broke"` 只描述
 * 「走了几档之后料尽」。
 *
 * ## 方法
 *
 *   FB-7  计划末因是全函数：9 档品质 × 5 个层级 × 4 个当前等级 × 3 档炼器台
 *         × 3 种余料画像（零料 / 恰好走到顶 / 少一尘）= 1,620 格。逐格核
 *         「`ended === "unchanged"` ⇔ `count === 0`」与三分支（unchanged / max / broke）
 *         同 `count + level` 和上限的关系；同时核计划只读（等级、尘、石一字不动）
 *         与 `fromLevel` / `toLevel` 自洽。
 *   FB-8  预演 = 真按：同一批格逐格执行 `upgradeEquipmentAll`，级数、尘、石、末因
 *         四项与计划相等；件上等级与深度；余额按实扣下降（赏已提前领完，见下）。
 *         其中零料 / 0 级格两支专门钉住 B83 的最小形状。
 *
 * ## 夹具纪律
 *
 * `applyOneUpgrade` 里的 `track("upgrades")` 会顺带结算成就 / 主线 / 日课并发放奖励，
 * 让 resources 的绝对增量混进另一本账。故先 `track("upgrades", 1_000_000)` 把一次性
 * 赏全部领掉、再 `settleRewards`，之后逐格的余额增量才是本次动作的账
 * （与 `fuzz/forgeBuildingPillAccountFuzz`、`salvage.spec` 同一纪律）。
 *
 * ## 定义域与边界
 *
 * 9 档品质 × 5 个层级（1/5/12/24/32）× 4 个当前等级（0/1/4/9）× 3 档炼器台
 * （0/4/7）× 3 种余料画像（零料 / 恰好够走到顶 / 少一尘）= 1,620 格；每一格都以
 * `equipLevelCap()` 的现算上限为准。当前等级已到顶（`plan` 为 null）的格子不在
 * 网格内 —— 那是「没有本轮预算」，不是「末因」。任意余料（不是三档画像）由
 * `fuzz/forgeBuildingPillAccountFuzz` 的 240 组随机采样覆盖，本组只证末因分类与
 * 双入口同账。灵石余额对账用相对 1e-9（GNum 可到 1e30）。
 *
 * 状态：FB-7 / FB-8 已证；未发现新反例。
 * 运行：`bun run test -- src/core/formal/forgeEndCauseLaws.spec.ts`。
 */
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { resetPinia, settleRewards } from "@/test/specKit";
import { resetSaveReader } from "@/core/singleWriter";
import { track } from "@/core/progress";
import { QUALITIES } from "@/data/qualities";
import {
  equipLevelCap,
  planEquipmentUpgradeAll,
  upgradeEquipmentAll,
  type EquipmentUpgradePlan,
} from "@/core/forge";
import { useDongfuStore } from "@/stores/dongfu";
import { useInventoryStore } from "@/stores/inventory";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useUiStore } from "@/stores/ui";
import { gn, toNum } from "@/utils/gnum";
import type { QualityId } from "@/types";

const UID = "ladder";
const TIERS = [1, 5, 12, 24, 32];
const LEVELS = [0, 1, 4, 9];
const FORGES = [0, 4, 7];
const HUGE_DUST = 1e9;
const HUGE_STONE = 1e30;

interface ProfileRecord {
  label: "zero" | "exact" | "short";
  dust: number;
  stone: number;
  plan: EquipmentUpgradePlan;
}

interface CellRecord {
  quality: QualityId;
  tier: number;
  level: number;
  forge: number;
  cap: number;
  profiles: ProfileRecord[];
}

const CELLS: CellRecord[] = [];
const BUILD_DRIFT: string[] = [];
let skipped = 0;

function setItem(
  inventory: ReturnType<typeof useInventoryStore>,
  quality: QualityId,
  tier: number,
  level: number,
): void {
  inventory.items = [{ uid: UID, templateId: "b_qingyun", quality, tier, level, affixes: [] }];
}

function setPurse(
  resources: ReturnType<typeof useResourcesStore>,
  dust: number,
  stone: number,
): void {
  resources.dust = dust;
  resources.spiritStone = gn(stone);
}

function settledWorld() {
  resetPinia();
  resetSaveReader();
  useUiStore();
  const player = usePlayerStore();
  player.initCharacter("探针", { roots: [] } as never);
  track("upgrades", 1_000_000);
  settleRewards();
  return {
    player,
    inventory: useInventoryStore(),
    resources: useResourcesStore(),
    dongfu: useDongfuStore(),
  };
}

/** 相对误差：灵石走 GNum，绝对值可到 1e30，不能用绝对容差 */
function relTolerance(expected: number): number {
  return Math.max(1e-6, Math.abs(expected) * 1e-9);
}

beforeAll(() => {
  const world = settledWorld();
  for (const quality of QUALITIES) {
    for (const tier of TIERS) {
      for (const level of LEVELS) {
        for (const forge of FORGES) {
          world.dongfu.levels = { ...world.dongfu.levels, forge };
          const cap = equipLevelCap();
          setItem(world.inventory, quality.id, tier, level);
          setPurse(world.resources, HUGE_DUST, HUGE_STONE);
          const full = planEquipmentUpgradeAll(UID);
          if (!full) {
            skipped += 1;
            continue;
          }
          const wanted: { label: ProfileRecord["label"]; dust: number; stone: number }[] = [
            { label: "zero", dust: 0, stone: 0 },
            { label: "exact", dust: full.dust, stone: toNum(full.stone) },
            {
              label: "short",
              dust: Math.max(0, full.dust - 1),
              stone: toNum(full.stone),
            },
          ];
          const profiles: ProfileRecord[] = [];
          for (const profile of wanted) {
            setItem(world.inventory, quality.id, tier, level);
            setPurse(world.resources, profile.dust, profile.stone);
            const before = {
              level: world.inventory.findItem(UID)!.level,
              dust: world.resources.dust,
              stone: toNum(world.resources.spiritStone),
            };
            const plan = planEquipmentUpgradeAll(UID);
            if (!plan) {
              BUILD_DRIFT.push(
                `${quality.id}/${tier}/${level}/${forge}/${profile.label}: 计划为 null`,
              );
              continue;
            }
            const after = {
              level: world.inventory.findItem(UID)!.level,
              dust: world.resources.dust,
              stone: toNum(world.resources.spiritStone),
            };
            if (before.level !== after.level) BUILD_DRIFT.push(`${profile.label}: 计划改了等级`);
            if (before.dust !== after.dust) BUILD_DRIFT.push(`${profile.label}: 计划改了尘`);
            if (before.stone !== after.stone) BUILD_DRIFT.push(`${profile.label}: 计划改了石`);
            if (plan.fromLevel !== level) BUILD_DRIFT.push(`${profile.label}: fromLevel 错`);
            if (plan.toLevel !== level + plan.count)
              BUILD_DRIFT.push(`${profile.label}: toLevel ≠ level + count`);
            if (plan.dust < 0 || toNum(plan.stone) < 0)
              BUILD_DRIFT.push(`${profile.label}: 代价为负`);
            profiles.push({ ...profile, plan });
          }
          CELLS.push({ quality: quality.id, tier, level, forge, cap, profiles });
        }
      }
    }
  }
});

describe("不变量 FB-7：计划末因是全函数，且只读", () => {
  it("1,620 格：ended = unchanged ⇔ count = 0；否则按 count + level 与上限三分", () => {
    let checked = 0;
    let unchanged = 0;
    let max = 0;
    let broke = 0;

    for (const cell of CELLS) {
      const label = `${cell.quality}/${cell.tier}/+${cell.level}/forge${cell.forge}`;
      for (const profile of cell.profiles) {
        const plan = profile.plan;
        const count = plan.count;
        expect(Number.isInteger(count), `${label}/${profile.label}: count 不是整数`).toBe(true);
        expect(count, `${label}/${profile.label}: count 为负`).toBeGreaterThanOrEqual(0);
        expect(plan.fromLevel, `${label}/${profile.label}: fromLevel 不是当前等级`).toBe(
          cell.level,
        );
        expect(plan.toLevel, `${label}/${profile.label}: toLevel 不是 level + count`).toBe(
          cell.level + count,
        );
        expect(Number.isInteger(plan.dust), `${label}/${profile.label}: 尘不是整数`).toBe(true);
        expect(plan.dust, `${label}/${profile.label}: 尘为负`).toBeGreaterThanOrEqual(0);
        expect(toNum(plan.stone), `${label}/${profile.label}: 石为负`).toBeGreaterThanOrEqual(0);

        // B83 的核心：先问「有没有发生」，再问「为什么停」
        expect(
          plan.ended === "unchanged",
          `${label}/${profile.label}: unchanged 与 count 分叉`,
        ).toBe(count === 0);
        if (count === 0) {
          expect(plan.ended, `${label}/${profile.label}: 一步没走却不是 unchanged`).toBe(
            "unchanged",
          );
          unchanged += 1;
        } else if (cell.level + count >= cell.cap) {
          expect(plan.ended, `${label}/${profile.label}: 已到顶却不是 max`).toBe("max");
          max += 1;
        } else {
          expect(plan.ended, `${label}/${profile.label}: 走了几档后停却不是 broke`).toBe("broke");
          broke += 1;
        }
        checked += 1;
      }
    }

    expect(BUILD_DRIFT, "计划读操作改动了 store 或破坏了自洽").toEqual([]);
    expect(skipped, "有格子没有计划（current level ≥ cap 的格子应已在网格外）").toBe(0);
    expect(checked, "定义域下限：9 × 5 × 4 × 3 档 × 3 画像").toBeGreaterThanOrEqual(1_500);
    expect(unchanged, "unchanged 分支覆盖不足").toBeGreaterThanOrEqual(500);
    expect(max, "max 分支覆盖不足").toBeGreaterThanOrEqual(300);
    expect(broke, "broke 分支覆盖不足").toBeGreaterThanOrEqual(600);
  });
});

describe("不变量 FB-8：预演 = 真按（含 0 级零料的最小形状）", () => {
  it("1,620 格：级数 / 尘 / 石 / 末因四项相等；等级与余额按实扣前进", () => {
    const world = settledWorld();
    let batches = 0;
    let zeroStep = 0;

    for (const cell of CELLS) {
      for (const profile of cell.profiles) {
        const label = `${cell.quality}/${cell.tier}/+${cell.level}/forge${cell.forge}/${profile.label}`;
        world.dongfu.levels = { ...world.dongfu.levels, forge: cell.forge };
        setItem(world.inventory, cell.quality, cell.tier, cell.level);
        setPurse(world.resources, profile.dust, profile.stone);

        const batch = upgradeEquipmentAll(UID);
        expect(batch.count, `${label}: 真按级数与预演不同`).toBe(profile.plan.count);
        expect(batch.dust, `${label}: 真按尘与预演不同`).toBe(profile.plan.dust);
        expect(
          Math.abs(toNum(batch.stone) - toNum(profile.plan.stone)),
          `${label}: 真按石与预演不同`,
        ).toBeLessThanOrEqual(relTolerance(toNum(profile.plan.stone)));
        expect(batch.ended, `${label}: 真按末因与预演不同`).toBe(profile.plan.ended);

        const after = world.inventory.findItem(UID)!;
        expect(after.level, `${label}: 等级没有按级数前进`).toBe(cell.level + batch.count);
        expect(after.invested?.dust ?? 0, `${label}: invested.dust 与实扣不同`).toBe(batch.dust);
        expect(world.resources.dust, `${label}: 尘余额与实扣不同`).toBe(profile.dust - batch.dust);
        expect(
          Math.abs(toNum(world.resources.spiritStone) - (profile.stone - toNum(batch.stone))),
          `${label}: 石余额与实扣不同`,
        ).toBeLessThanOrEqual(relTolerance(profile.stone));
        if (batch.count === 0) zeroStep += 1;
        batches += 1;
      }
    }

    expect(batches, "定义域下限：1,620 次真按").toBeGreaterThanOrEqual(1_500);
    expect(zeroStep, "零级 / 零料分支没有覆盖").toBeGreaterThanOrEqual(100);

    // B83 的最小形状：0 级装备、一分料都没有 → 预演与真按都报 unchanged
    const minimal = settledWorld();
    setItem(minimal.inventory, QUALITIES[0]!.id, 3, 0);
    setPurse(minimal.resources, 0, 0);
    const plan = planEquipmentUpgradeAll(UID);
    expect(plan, "0 级装备应给出本轮预算").not.toBeNull();
    expect(plan!.count, "无料时预演不该算出档数").toBe(0);
    expect(plan!.ended, "预演把「一步都走不了」报成了料尽").toBe("unchanged");
    const minimalBatch = upgradeEquipmentAll(UID);
    expect(minimalBatch.count, "无料时真按不该升级").toBe(0);
    expect(minimalBatch.ended, "预演与真按的末因又分叉了").toBe(plan!.ended);
  });
});
