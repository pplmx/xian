/**
 * 形式化验证 · B77 / B80–B83 的父版本差分（DV-7~DV-11）
 *
 * ## 方法
 *
 * 与 `fixLegacyDiffLaws.spec.ts` 的 DV-1~DV-6 同一做法：把父提交里**决定那条判据的
 * 几行**逐字转录为本地函数，注上父版本文件与行号；同一份最小反例喂给父版本判据必
 * 违反不变量，喂给现实现必满足。转录而不是 `git show` 执行父版本源码，是因为 spec
 * 不能依赖 `git` 运行时 —— 等价性由每个函数上方的父版本行号逐字对照。
 *
 * 父提交：B77 的父是 `e7959f58`（即 `7e3ea169^`）；B80–B83 的父是 `125d497f`
 * （即 `e7959f58^`，`125d497f` 里 `setPet` / `ended` / 目标境 / 阶位函数都还是旧写法）。
 *
 * ```text
 * DV-7   B77  父版本连击追打之后直接判震慑（core/combat.ts:543-557），不看出手方
 *              是否已死：0 血敌方照样把「气血翻涌」落在玩家身上。现实现无此震慑行。
 * DV-8   B80  父版本 stageAt(NaN)=第 0 阶、nextStageAfter(NaN)=null（读作顶阶）
 *              —— 同一输入一低一高；±Infinity 亦不归第 0 阶。现实现两者同归。
 * DV-9   B81  父版本末境大关返回 MAX_MAJOR+1，越出 21 境表；现实现夹回本境。
 * DV-10  B82  父版本 setPet 直写槽位、不校验拥有性；现实现未拥有/未知 id 拒绝。
 * DV-11  B83  父版本计划把「一步都走不了」报 broke，而真按报 unchanged（同一代码
 *              里两条分支）；现实现两处同报 unchanged。
 * ```
 *
 * 状态：DV-7~DV-11 全部成立（父版本违反、现实现满足），未发现新反例。
 * 运行：`bun run test -- src/core/formal/cleanupDiffLaws.spec.ts`。
 */
import { describe, expect, it } from "vite-plus/test";
import { resetPinia, settleRewards } from "@/test/specKit";
import { resetSaveReader } from "@/core/singleWriter";
import type { CombatantSnap } from "@/types";
import { resolveCombat } from "@/core/combat";
import { gn, toNum } from "@/utils/gnum";
import { RandomService } from "@/utils/random";
import { SAMSARA_STAGES, nextStageAfter, stageAt } from "@/data/samsara";
import { MAX_MAJOR, REALMS } from "@/data/realms";
import { SUB_LEVELS } from "@/data/constants";
import { PETS } from "@/data/pets";
import { QUALITIES } from "@/data/qualities";
import {
  equipLevelCap,
  equipUpgradeCost,
  planEquipmentUpgradeAll,
  upgradeEquipmentAll,
} from "@/core/forge";
import { track } from "@/core/progress";
import {
  currentTribulationPlan,
  tribulationKindFor,
  tribulationTargetMajor,
} from "@/core/tribulationDecision";
import { todayWeather } from "@/core/weather";
import { useDongfuStore } from "@/stores/dongfu";
import { useGameStore } from "@/stores/game";
import { useInventoryStore } from "@/stores/inventory";
import { usePlayerStore } from "@/stores/player";
import { useQuestsStore } from "@/stores/quests";
import { useResourcesStore } from "@/stores/resources";
import { useUiStore } from "@/stores/ui";

const DAY = 86_400;
const PET_A = PETS[0]!.id;
const PET_B = PETS[1]!.id;

function initPlayer(): ReturnType<typeof usePlayerStore> {
  resetPinia();
  resetSaveReader();
  useUiStore();
  const player = usePlayerStore();
  player.initCharacter("探针", { roots: [] } as never);
  return player;
}

/** B77 的最小夹具（与 `deathGateLaws.spec.ts` 同形；连击率由参数拨） */
function b77Fight(comboRate: number): ReturnType<typeof resolveCombat> {
  const player: CombatantSnap = {
    name: "试验者",
    icon: "user",
    isPlayer: true,
    attack: gn(10),
    defense: gn(0),
    maxHp: gn(100),
    speed: 1,
    mods: { shieldOnStart: 1 },
    comboArt: "xuangang",
    skills: [],
  };
  const enemy: CombatantSnap = {
    name: "靶子",
    icon: "user",
    isPlayer: false,
    attack: gn(1),
    defense: gn(0),
    maxHp: gn(30),
    speed: 2,
    mods: { comboRate, stunRate: 1 },
    skills: [],
  };
  return resolveCombat(player, enemy, new RandomService(() => 0.5));
}

describe("不变量 DV-7：B77 连击追打后死亡门的父版本差分", () => {
  it("父判据在 0 血出手方上仍判震慑；现实现不落这条震慑行", () => {
    /**
     * 父版本 `e7959f58`（`7e3ea169^`）的 `src/core/combat.ts:543-557`：
     * 连击追打之后直接进震慑判定，没有 `if (isZero(attacker.hp)) return true;`。
     */
    function parentSettlesStun(
      _attackerHp: number,
      targetHp: number,
      stunRate: number,
      roll: number,
    ): boolean {
      return targetHp > 0 && roll < stunRate;
    }

    const result = b77Fight(1);
    const zeroAt = result.log.findIndex((row) => row.ehp === 0);
    expect(zeroAt, "前提失效：敌方没有在自己的追击里被打到 0 血").toBeGreaterThan(-1);
    // 该时刻的真实状态：出手方 0 血、受方满血；父判据拿到这份状态会判震慑
    expect(result.log[zeroAt]!.side, "前提失效：0 血不是由玄罡反震（玩家侧）打出来的").toBe("p");
    expect(result.log.at(-1)!.php, "前提失效：玩家不是满血受方").toBeGreaterThan(0);
    expect(parentSettlesStun(0, 1, 1, 0.5), "父判据竟然没有在 0 血出手方上判震慑 —— 转录有误").toBe(
      true,
    );
    expect(
      result.log.filter((row) => row.side === "e" && row.text.includes("气血翻涌")).length,
      "现实现仍落了 0 血敌方的震慑行 —— B77 回归",
    ).toBe(0);
    expect(
      result.log.slice(zeroAt + 1).filter((row) => row.side === "e").length,
      "现实现 0 血敌方之后仍有敌方行",
    ).toBe(0);
    // 正对照：同一份夹具只拨连击率，震慑行照旧可达（证明不是「震慑通道不存在」）
    expect(
      b77Fight(0).log.filter((row) => row.side === "e" && row.text.includes("气血翻涌")).length,
      "对照格没有震慑行 —— 差分退化成空集",
    ).toBe(1);
  });
});

describe("不变量 DV-8：B80 非有限宿慧的父版本差分", () => {
  /** 父版本 `125d497f` 的 `src/data/samsara.ts:107-118` */
  function parentStageAt(insight: number): (typeof SAMSARA_STAGES)[number] {
    let out = SAMSARA_STAGES[0]!;
    for (const stage of SAMSARA_STAGES) {
      if (insight >= stage.insight) out = stage;
    }
    return out;
  }

  function parentNextStageAfter(insight: number): (typeof SAMSARA_STAGES)[number] | null {
    return SAMSARA_STAGES.find((stage) => stage.insight > insight) ?? null;
  }

  it("NaN / ±Infinity 三个值：父版本不自洽或白拿满阶，现实现两函数同归第 0 阶", () => {
    const nonFinite = [NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    let checked = 0;

    for (const x of nonFinite) {
      const parentStage = parentStageAt(x);
      const parentNext = parentNextStageAfter(x);

      if (Number.isNaN(x)) {
        // 父版本：stageAt 落第 0 阶，nextStageAfter 返回 null（读作「已至顶阶」）
        expect(parentStage.index, "父版本对 NaN 应落第 0 阶").toBe(0);
        expect(parentNext, "父版本 nextStageAfter(NaN) 应返回 null").toBeNull();
        expect(parentStage.index, "父版本「0 阶 + 顶阶」两读自相矛盾").not.toBe(
          SAMSARA_STAGES.length - 1,
        );
      } else if (x === Number.POSITIVE_INFINITY) {
        // 父版本：+∞ 越过全部门槛 → 白拿满阶（不是保守侧）
        expect(parentStage.index, "父版本对 +∞ 白拿满阶").toBe(SAMSARA_STAGES.length - 1);
        expect(parentNext, "父版本 nextStageAfter(+∞) 应返回 null").toBeNull();
      } else {
        // 父版本：−∞ 落第 0 阶，但「下一阶」也返回第 0 阶 —— 后继关系不成立
        expect(parentStage.index, "父版本对 −∞ 应落第 0 阶").toBe(0);
        expect(parentNext?.index, "父版本 nextStageAfter(−∞) 返回了同一阶").toBe(0);
        expect(parentNext?.index, "父版本 −∞ 的后继恰为当前阶 + 1 —— 差分不成立").not.toBe(
          parentStage.index + 1,
        );
      }
      // 父版本两个函数对非有限值并非同一套口径（NaN 的 null 与 −∞ 的同阶后继各自违约）
      const parentSameSource =
        parentNext === null
          ? parentStage.index === SAMSARA_STAGES.length - 1
          : parentNext.index === parentStage.index + 1;
      expect(parentSameSource, `父版本对 ${String(x)} 竟然同源 —— 差分不成立`).toBe(
        x === Number.POSITIVE_INFINITY,
      );

      // 现实现：两个函数同一口径（第 0 阶 / 第 1 阶），不再把空值读成顶阶
      expect(stageAt(x), "现实现 stageAt 不是第 0 阶").toBe(SAMSARA_STAGES[0]);
      expect(nextStageAfter(x), "现实现 nextStageAfter 不是第 1 阶").toBe(SAMSARA_STAGES[1]);
      expect(stageAt(x), "现实现与有限 0 不同归").toBe(stageAt(0));
      expect(nextStageAfter(x), "现实现与有限 0 的后继不同归").toBe(nextStageAfter(0));
      checked += 1;
    }

    expect(nonFinite.length, "非有限 double 恰好 3 个值").toBe(3);
    expect(checked, "定义域下限：3 个非有限值").toBeGreaterThanOrEqual(3);
  });
});

describe("不变量 DV-9：B81 末境目标境的父版本差分", () => {
  it("父版本末境大关返回 21（越出境界表）；现实现夹回 20，劫型随之改为本境劫", () => {
    /** 父版本 `125d497f` 的 `src/core/tribulationDecision.ts:666-670` */
    function parentTargetMajor(player: { major: number; isMajorStep: boolean }): number {
      return player.isMajorStep ? player.major + 1 : player.major;
    }

    const player = initPlayer();
    player.major = MAX_MAJOR;
    player.sub = SUB_LEVELS - 1;
    expect(player.isMajorStep, "夹具前提：末境应判满小境").toBe(true);

    const parentTarget = parentTargetMajor(player);
    expect(parentTarget, "父版本末境大关应指向不存在的下一境").toBe(MAX_MAJOR + 1);
    expect(REALMS[parentTarget], "父版本目标境不该落在境界表里").toBeUndefined();
    const currentTarget = tribulationTargetMajor(player);
    expect(currentTarget, "现实现末境大关没有夹回本境").toBe(MAX_MAJOR);
    expect(REALMS[currentTarget], "现实现目标境不在境界表里").toBeDefined();

    // 同一个游戏日、同一份玩家：父目标境取出的劫型应与现计划不同（至少不是全部相同）
    const game = useGameStore();
    let differentDays = 0;
    for (let day = 0; day < 40; day += 1) {
      game.totalPlaySec = day * DAY + 123;
      const plan = currentTribulationPlan(player);
      const parentKind = tribulationKindFor(parentTarget, todayWeather(parentTarget).id);
      if (parentKind !== plan.kind) differentDays += 1;
    }
    expect(differentDays, "父目标境的劫型与现计划从未分叉 —— 差分不成立").toBeGreaterThanOrEqual(
      30,
    );
  });
});

describe("不变量 DV-10：B82 setPet 拥有性门的父版本差分", () => {
  it("父版本直写槽位并记相伴；现实现未拥有/未知 id 拒绝且三样都不动", () => {
    /**
     * 父版本 `125d497f` 的 `src/stores/player.ts:616-627`：
     * `petId.value = id; if (id) useQuestsStore().recordPetCompanion(id, ...);`
     */
    function parentSetPet(id: string | null): { slot: string | null; recorded: string | null } {
      return { slot: id, recorded: id ?? null };
    }

    const player = initPlayer();
    const quests = useQuestsStore();
    quests.collections = { pet: [PET_A] } as never;
    quests.petCompanions = [];
    player.petId = null;
    let checked = 0;

    for (const [label, id] of [
      ["未收录的同登记 id", PET_B],
      ["未登记的 id", "not-a-real-pet"],
    ] as const) {
      const parent = parentSetPet(id);
      expect(parent.slot, `${label}：父版本应直写槽位（B82 的违反形式）`).toBe(id);
      expect(parent.recorded, `${label}：父版本应把未拥有的唤伴记进相伴册`).toBe(id);
      const rejected = player.setPet(id);
      expect(rejected, `${label}：现实现没有拒绝`).toBeTruthy();
      expect(player.petId, `${label}：现实现写了槽位`).toBeNull();
      expect(quests.petCompanions, `${label}：现实现写了相伴册`).toEqual([]);
      checked += 1;
    }

    // 正对照：已收录的 A 两边都放行；暂别两边都置空
    const owned = parentSetPet(PET_A);
    expect(owned.slot).toBe(PET_A);
    expect(player.setPet(PET_A), "现实现拒绝了已收录的 A").toBeNull();
    expect(player.petId).toBe(PET_A);
    const goodbye = parentSetPet(null);
    expect(goodbye.slot).toBeNull();
    expect(player.setPet(null), "现实现拒绝了暂别").toBeNull();
    expect(player.petId).toBeNull();
    checked += 2;

    expect(checked, "定义域下限：未拥有 / 未知 / 拥有 / 暂别").toBeGreaterThanOrEqual(4);
  });
});

describe("不变量 DV-11：B83 连强末因的父版本差分", () => {
  it("父版本计划报 broke 而真按报 unchanged；现实现两处同报 unchanged", () => {
    /** 父版本 `125d497f` 的 `src/core/forge.ts:108-115`（计划末因） */
    function parentPlanEnded(level: number, count: number, cap: number): "max" | "broke" {
      return level + count >= cap ? "max" : "broke";
    }

    /** 父版本 `125d497f` 的 `src/core/forge.ts:202-231`（真按末因） */
    function parentBatchEnded(
      count: number,
      planEnded: "max" | "broke" | "unchanged",
    ): "max" | "broke" | "unchanged" {
      if (count === 0) return "unchanged";
      return planEnded;
    }

    const world = (() => {
      resetPinia();
      resetSaveReader();
      useUiStore();
      usePlayerStore().initCharacter("探针", { roots: [] } as never);
      track("upgrades", 1_000_000);
      settleRewards();
      return {
        inventory: useInventoryStore(),
        resources: useResourcesStore(),
        dongfu: useDongfuStore(),
      };
    })();
    world.dongfu.levels = { ...world.dongfu.levels, forge: 0 };
    const cap = equipLevelCap();
    expect(cap, "夹具前提：当前上限应大于 1 级").toBeGreaterThan(2);
    world.inventory.items = [
      {
        uid: "dv11",
        templateId: "b_qingyun",
        quality: QUALITIES[0]!.id,
        tier: 1,
        level: 0,
        affixes: [],
      },
    ];
    world.resources.dust = 0;
    world.resources.spiritStone = gn(0);

    const zeroPlan = planEquipmentUpgradeAll("dv11");
    expect(zeroPlan, "0 级装备应给出本轮预算").not.toBeNull();
    expect(zeroPlan!.count, "无料时预演不该算出档数").toBe(0);
    const parentZeroPlan = parentPlanEnded(0, zeroPlan!.count, cap);
    const parentZeroBatch = parentBatchEnded(zeroPlan!.count, parentZeroPlan);
    expect(parentZeroPlan, "父版本无料计划应报 broke").toBe("broke");
    expect(parentZeroBatch, "父版本真按在同一初态上报 unchanged").toBe("unchanged");
    expect(parentZeroPlan, "父版本两条分支没有分叉 —— 差分不成立").not.toBe(parentZeroBatch);
    expect(zeroPlan!.ended, "现实现计划没有报 unchanged").toBe("unchanged");
    const zeroBatch = upgradeEquipmentAll("dv11");
    expect(zeroBatch.ended, "现实现真按与计划仍分叉").toBe(zeroPlan!.ended);

    // 分叉只发生在零步：走了一档后料尽，父/现都报 broke
    world.inventory.items = [
      {
        uid: "dv11",
        templateId: "b_qingyun",
        quality: QUALITIES[0]!.id,
        tier: 1,
        level: 0,
        affixes: [],
      },
    ];
    // 一级的价与计划同一个入口取（equipUpgradeCost），恰好够第一级
    const firstCost = equipUpgradeCost("dv11");
    expect(firstCost, "0 级装备的第一级应报价").not.toBeNull();
    world.resources.dust = firstCost!.dust;
    world.resources.spiritStone = gn(toNum(firstCost!.stone));
    const partialPlan = planEquipmentUpgradeAll("dv11");
    expect(partialPlan, "一步料应给出计划").not.toBeNull();
    expect(partialPlan!.count, "一步料应恰走一档").toBe(1);
    expect(partialPlan!.ended, "走了一档后料尽应报 broke").toBe("broke");
    expect(parentPlanEnded(0, partialPlan!.count, cap), "父版本同一格也应报 broke").toBe("broke");
    const partialBatch = upgradeEquipmentAll("dv11");
    expect(partialBatch.ended, "现实现真按没有报 broke").toBe("broke");
    expect(toNum(world.resources.spiritStone), "灵石余额不应为负").toBeGreaterThanOrEqual(0);
  });
});
