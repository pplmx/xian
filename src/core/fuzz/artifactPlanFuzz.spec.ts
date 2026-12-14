/**
 * 法宝方案（artifactDesk）· 换位计划 / store 实动 / 卷首总账三方对账
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * `ui/inventoryDesk.spec` 对 `artifactDeskSummary` 与 `planArtifactPlacement` 只有
 * 四条手写样例（入位 / 换位 / 收回 / 零席位）；`artifactActiveUnique`、`artifactLadder`、
 * `artifactSoulSaveFuzz` 守的是法宝**内容与坏档**。没有判据问过这三件事：
 *
 * ```text
 *   ① 计划说「让位的是谁、在哪个下标」，inventory.toggleArtifact 真的让掉的是不是同一位？
 *   ② 任意「已随身名单 × 席位 × 候选件」下，落库后的名单是否等于计划语义的参考实现？
 *   ③ 卷首总账的九个数（随身 / 存 / 空位 / 可炼 / 欠料 / 满重）是否恒等于卡片事实的归并？
 * ```
 *
 * 输入空间：
 *
 * ```text
 *   已随身：去重非空 id 的任意子集（0..5 件）× 席位 ∈ 0..4 × 候选 ∈ {已随身, 未随身, ""}
 *   边界数组：含空串的未修形名单（只有绕过 inventory.sanitize 才可能）
 *   总账：卡片事实（equipped/hasUpgrade/affordable 三布尔全组合）× 席位 ∈ {-3,0,1,2,2.7,5}
 * ```
 *
 * ## 结论
 *
 * 未发现可达的真缺陷；登记一条边界 **B44**：`planArtifactPlacement` 报的
 * `removedIndex` 是 `equipped.filter(Boolean)` 的下标，而 `inventory.toggleArtifact`
 * 用它去切**原始数组** —— 只有名单里含假值（""/null）时两者错位。`inventory.sanitize`
 * 已把佩戴表过滤 + 去重（F53），正常游玩与坏档启动都拿不到这种名单，故不改产品。
 * 另外两处未定义输入（`slots = NaN` 的总账、`slots = NaN` 的计划）同样是调用方
 * 只传有限值，随 B44 一并登记。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { resetPinia, bootStores } from "@/test/specKit";
import { resetSaveWorldAndPinia } from "@/test/fuzzKit";
import { importSaveText } from "@/core/save";
import { sanitizeOfflineInputs } from "@/core/offline";
import { artifactDeskSummary, planArtifactPlacement } from "@/core/artifactDesk";
import { useInventoryStore } from "@/stores/inventory";
import { ARTIFACTS } from "@/data/artifacts";
import { mulberry32 } from "@/utils/random";
import type { ArtifactDeskFact, ArtifactPlacementPlan } from "@/core/artifactDesk";

type Rng = () => number;

function pick<T>(rng: Rng, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)]!;
}

function shuffle<T>(rng: Rng, arr: readonly T[]): T[] {
  return [...arr].sort(() => rng() - 0.5);
}

const IDS = ARTIFACTS.slice(0, 8).map((a) => a.id);

/** 计划语义的独立参考实现：入位=追加，收回=摘掉该 id，换位=让掉最早随身的一件再加新件 */
function expectedAfter(
  plan: ArtifactPlacementPlan,
  before: readonly string[],
  candidate: string,
): string[] {
  switch (plan.action) {
    case "unequipped":
      return before.filter((id) => id !== candidate);
    case "equipped":
      return [...before, candidate];
    case "replaced":
      return [...before.slice((plan.removedIndex ?? 0) + 1), candidate];
    case "blocked":
      return [...before];
  }
}

describe("法宝方案 · 计划与 store 实动逐项对账（固定种子）", () => {
  beforeEach(resetPinia);

  it("任意「随身名单 × 席位 × 候选」：action、removedId、落库名单与参考实现一致", () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      const rng = mulberry32(seed);
      const slots = Math.floor(rng() * 5); // 0..4（含 0 的「没有席位」）
      const size = Math.floor(rng() * (slots + 1)); // 合法前置：不超席位
      const before = shuffle(rng, IDS).slice(0, size);
      const candidate = pick(rng, IDS);
      resetPinia();
      const inventory = useInventoryStore();
      inventory.equippedArtifacts = [...before];

      const plan = planArtifactPlacement(before, candidate, slots);
      const action = inventory.toggleArtifact(candidate, slots);
      const label = `seed=${seed} slots=${slots} before=[${before.join(",")}] candidate=${candidate}`;

      expect(action, `${label}：store 与计划报的动作不同`).toBe(plan.action);
      expect(inventory.equippedArtifacts, `${label}：落库名单与计划语义不符`).toEqual(
        expectedAfter(plan, before, candidate),
      );
      expect(new Set(inventory.equippedArtifacts).size, `${label}：名单出现重复件`).toBe(
        inventory.equippedArtifacts.length,
      );
      if (plan.action === "equipped" || plan.action === "replaced") {
        expect(inventory.equippedArtifacts, `${label}：换/入之后候选件不在随身里`).toContain(
          candidate,
        );
        expect(inventory.equippedArtifacts.length, `${label}：落库后超出席位`).toBeLessThanOrEqual(
          Math.max(0, slots),
        );
      }
      if (plan.action === "replaced") {
        expect(plan.removedId, `${label}：换位没有点名让位者`).not.toBeNull();
        expect(before[plan.removedIndex ?? -1], `${label}：removedIndex 与 removedId 不一致`).toBe(
          plan.removedId,
        );
        expect(inventory.equippedArtifacts, `${label}：计划说让位的那件还在`).not.toContain(
          plan.removedId,
        );
      }
      if (plan.action === "unequipped") {
        expect(plan.removedId).toBe(candidate);
        expect(inventory.equippedArtifacts).not.toContain(candidate);
      }
      if (plan.action === "blocked") {
        expect(inventory.equippedArtifacts).toEqual(before);
      }
    }
  });

  it("守卫：候选 id 为空一律 blocked 且不改动名单", () => {
    resetPinia();
    const inventory = useInventoryStore();
    inventory.equippedArtifacts = [IDS[0]!];
    expect(planArtifactPlacement([IDS[0]!], "", 2).action).toBe("blocked");
    expect(inventory.toggleArtifact("", 2)).toBe("blocked");
    expect(inventory.equippedArtifacts).toEqual([IDS[0]!]);
  });

  it("守卫：零席位下「已随身」仍可收回（否则玩家永远摘不下法宝）", () => {
    resetPinia();
    const inventory = useInventoryStore();
    inventory.equippedArtifacts = [IDS[0]!];
    expect(inventory.toggleArtifact(IDS[0]!, 0)).toBe("unequipped");
    expect(inventory.equippedArtifacts).toEqual([]);
    expect(inventory.toggleArtifact(IDS[1]!, 0)).toBe("blocked");
    expect(inventory.equippedArtifacts).toEqual([]);
  });
});

describe("卷首总账 · 九个数必须是卡片事实的同一份归并（固定种子）", () => {
  it("任意事实表 × 席位：账目守恒、席位收成非负整数、三档可炼互斥且穷尽", () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const rng = mulberry32(seed + 101);
      const facts: ArtifactDeskFact[] = Array.from({ length: Math.floor(rng() * 9) }, () => ({
        equipped: rng() < 0.4,
        hasUpgrade: rng() < 0.7,
        affordable: rng() < 0.5,
      }));
      const slots = pick(rng, [-3, 0, 1, 2, 2.7, 5]);
      const summary = artifactDeskSummary(facts, slots);
      const wantSlots = Math.max(0, Math.floor(slots));

      expect(summary.total).toBe(facts.length);
      expect(summary.carried).toBe(facts.filter((f) => f.equipped).length);
      expect(summary.carried + summary.stored).toBe(summary.total);
      expect(summary.slots).toBe(wantSlots);
      expect(summary.emptySlots).toBe(Math.max(0, wantSlots - summary.carried));
      expect(summary.ready).toBe(facts.filter((f) => f.hasUpgrade && f.affordable).length);
      expect(summary.short).toBe(facts.filter((f) => f.hasUpgrade && !f.affordable).length);
      expect(summary.maxed).toBe(facts.filter((f) => !f.hasUpgrade).length);
      expect(summary.ready + summary.short + summary.maxed).toBe(summary.total);
      // 空表是零账，不是 NaN / 负空位
      if (facts.length === 0) {
        expect(summary.total).toBe(0);
        expect(summary.emptySlots).toBe(wantSlots);
      }
    }
  });

  it("守卫：总账与 ArtifactPanel 的卡片事实同源（计数不另数一遍）", () => {
    resetPinia();
    const inventory = useInventoryStore();
    inventory.artifacts = [{ defId: IDS[0]!, level: 0 }];
    inventory.equippedArtifacts = [IDS[0]!, IDS[1]!];
    // 佩戴表里有持有表没有的件？总账只归并调用方给的卡片事实 —— 这里证明台账不读第二本账。
    const facts: ArtifactDeskFact[] = [{ equipped: true, hasUpgrade: false, affordable: false }];
    const summary = artifactDeskSummary(facts, 2);
    expect(summary.carried).toBe(1);
    expect(summary.stored).toBe(0);
    expect(summary.maxed).toBe(1);
  });
});

describe("B44 · 边缘名单下的下标错位（边界，登记不改）", () => {
  it("名单含空串时：计划的 removedIndex 是过滤后下标，而 store 切的是原始数组", () => {
    // 计划：carried = ["af_a","af_b"]，容量 2 已满 → 让位 carried[0] = af_a，removedIndex=0
    const plan = planArtifactPlacement(["", "af_a", "af_b"], "af_c", 2);
    expect(plan).toEqual({ action: "replaced", removedId: "af_a", removedIndex: 0 });
    // 但 store 用原始数组 slice(1) → 丢掉的是空串，af_a 仍随身，名单还超出席位
    resetPinia();
    const inventory = useInventoryStore();
    inventory.equippedArtifacts = ["", "af_a", "af_b"];
    expect(inventory.toggleArtifact("af_c", 2)).toBe("replaced");
    expect(inventory.equippedArtifacts).toEqual(["af_a", "af_b", "af_c"]);
    expect(inventory.equippedArtifacts, "计划点名的让位者 af_a 实际还在").toContain("af_a");
    expect(inventory.equippedArtifacts.length).toBeGreaterThan(2);
  });

  it("不可达证明：inventory 修形后佩戴表无空串/重复/未持有件，错位输入进不来", () => {
    resetSaveWorldAndPinia();
    const raw = JSON.stringify({
      game: "xuanshu",
      version: 2,
      exportedAt: Date.now(),
      data: {
        game: { started: true },
        player: { major: 3 },
        inventory: {
          artifacts: [{ defId: "af_lihuo", level: 0 }],
          equippedArtifacts: ["", "af_lihuo", "af_lihuo", "af_not_owned"],
        },
      },
    });
    expect(importSaveText(raw), "夹具失效：这份信封应通过导入门槛").toBeNull();
    bootStores();
    sanitizeOfflineInputs();
    const inventory = useInventoryStore();
    expect(inventory.equippedArtifacts, "修形没把佩戴表收成唯一且持有的件").toEqual(["af_lihuo"]);

    // 修形后的名单上，计划的下标契约恒成立（含「换位」档）
    const plan = planArtifactPlacement(inventory.equippedArtifacts, "af_muyu", 1);
    expect(plan).toEqual({ action: "replaced", removedId: "af_lihuo", removedIndex: 0 });
    expect(inventory.equippedArtifacts[plan.removedIndex!]).toBe(plan.removedId);
  });

  it("未定义输入（边界，登记）：slots=NaN 时总账/计划返回 NaN 或 blocked，不抛错", () => {
    const summary = artifactDeskSummary(
      [{ equipped: true, hasUpgrade: true, affordable: true }],
      Number.NaN,
    );
    expect(Number.isNaN(summary.slots)).toBe(true);
    expect(Number.isNaN(summary.emptySlots)).toBe(true);
    expect(planArtifactPlacement([], "af_a", Number.NaN)).toEqual({
      action: "blocked",
      removedId: null,
      removedIndex: null,
    });
  });
});
