/**
 * 形式化验证 · 贡器单的自动轨拒绝与点选成交（B75，BC 组）
 *
 * ## 为什么单开一组（与既有判据的分工）
 *
 * `formal/bountyGrantLaws.spec.ts` 的 BT-3c 已给出一条最小轨迹：两件够格件 +
 * 贡器单 → `claim()` 答 `needsPick`、账货不动。这一份补**全矩阵**：
 *
 * ```text
 * 行囊形状   空包 / 只有不够格 / 一件够格 / 两件够格 / 够格+不够格 × 已交标记
 * 自动轨     claim() 的结果只许是 {needsPick, nobag, claimed}；
 *            前两者下资源账、行囊、已交标记、板时刻逐字不动
 * 点选轨     claimEquip(idx, uid) 只扣点选的那件，赏格按**实交**的阶与品质现算
 * ```
 *
 * 来源 `stores/bounty.ts` 的 claim / claimEquip（B75 修在 claim 的 equip 分支：
 * 修前会 `find` 第一件够格件交走并返回 `ok`）。
 *
 * ## 不变量（BC-1~BC-2）
 *
 * ```text
 * BC-1  3 境 × 5 种行囊 × 2 种已交标记 = 30 格：claim() 在贡器单上永不成交；
 *       有够格件 ⇔ needsPick，没有 ⇔ nobag；已交 ⇔ claimed；
 *       三种拒绝路径下资源 / 行囊 / claimed / bountyAt 全不动。
 * BC-2  3 境：needsPick 之后 claimEquip 只扣点选件，另一件够格件与不够格件都留守；
 *       灵石与器尘恰为 equipBountyReward(实交之阶, 实交品质 rank)；成交后盖已交，
 *       再点选同一单不再扣账。
 * ```
 *
 * 状态：BC-1~BC-2 全部已证，未发现新反例。
 * 运行：`bun run test -- src/core/formal/bountyPickLaws.spec.ts`。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { resetSaveReader } from "@/core/singleWriter";
import { useBountyStore } from "@/stores/bounty";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useInventoryStore } from "@/stores/inventory";
import { equipBountyReward } from "@/core/bountyService";
import { qualityDef } from "@/data/qualities";
import { gn, sub, toNum } from "@/utils/gnum";
import type { QualityId } from "@/types";

const T0 = 1_700_000_000_000;

function freshStore(major: number): void {
  setActivePinia(createPinia());
  resetSaveReader();
  const player = usePlayerStore();
  player.initCharacter("形式化", { roots: [] } as never);
  player.$patch({ major });
  useResourcesStore().addStone(gn(1e6));
}

function resourcesState(): string {
  return JSON.stringify(useResourcesStore().$state);
}

function inventoryState(): string {
  const inventory = useInventoryStore();
  return JSON.stringify({
    bag: inventory.bagItems,
    pills: inventory.pills,
    equipped: inventory.equipped,
  });
}

function equipOrder() {
  const bounty = useBountyStore();
  const order = bounty.orders.find((o) => o.kind === "equip");
  expect(order, "板上应有贡器单").toBeDefined();
  return order!;
}

function addItem(uid: string, tier: number, quality: QualityId = "mortal"): void {
  useInventoryStore().addEquipment({
    uid,
    templateId: "w_zhuqing",
    quality,
    tier,
    level: 0,
    affixes: [],
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("不变量 BC-1:贡器单的自动轨永不成交", () => {
  it("3 境 × 5 种行囊 × 2 种已交标记：只答 needsPick / nobag / claimed，账货不动", () => {
    let checked = 0;
    for (const major of [1, 5, 9]) {
      const shapes: { label: string; tiers: number[] }[] = [
        { label: "空包", tiers: [] },
        { label: "只有不够格", tiers: [major - 1] },
        { label: "一件够格", tiers: [major] },
        { label: "两件够格", tiers: [major, major + 2] },
        { label: "够格 + 不够格", tiers: [major + 1, major - 1] },
      ];
      for (const shape of shapes) {
        for (const claimed of [false, true]) {
          freshStore(major);
          const bounty = useBountyStore();
          bounty.sync(Date.now());
          const order = equipOrder();
          expect(order.tier, "贡器门槛取本境").toBe(major);
          shape.tiers.forEach((tier, i) => addItem(`i${i}`, tier));
          order.claimed = claimed;

          const resBefore = resourcesState();
          const invBefore = inventoryState();
          const bountyAtBefore = bounty.bountyAt;
          const result = bounty.claim(order.idx);

          if (claimed) {
            expect(result, `${major}/${shape.label}/已交：应判 claimed`).toBe("claimed");
          } else {
            const anyQualified = shape.tiers.some((t) => t >= major);
            expect(result, `${major}/${shape.label}：自动轨的答复`).toBe(
              anyQualified ? "needsPick" : "nobag",
            );
          }
          expect(resourcesState(), `${major}/${shape.label}/claimed=${claimed}：资源账动了`).toBe(
            resBefore,
          );
          expect(inventoryState(), `${major}/${shape.label}/claimed=${claimed}：行囊动了`).toBe(
            invBefore,
          );
          expect(order.claimed, "已交标记不得被自动轨改写").toBe(claimed);
          expect(bounty.bountyAt, "板时刻不得被拒绝路径改写").toBe(bountyAtBefore);
          checked += 1;
        }
      }
    }
    expect(checked, "定义域下限：3 × 5 × 2").toBeGreaterThanOrEqual(30);
  });
});

describe("不变量 BC-2:点选轨只扣点选的那一件，赏格按实交现算", () => {
  it("3 境：claimEquip 只成交点到的那件；另一件够格件与不够格件留守；再点不再扣", () => {
    let checked = 0;
    for (const major of [1, 5, 9]) {
      freshStore(major);
      const bounty = useBountyStore();
      const inventory = useInventoryStore();
      const resources = useResourcesStore();
      bounty.sync(Date.now());
      const order = equipOrder();
      addItem("ok1", major, "fine");
      addItem("ok2", major + 2, "earth");
      addItem("low", major - 1, "divine");

      const invBefore = inventoryState();
      expect(bounty.claim(order.idx), "自动轨应先答要挑一件").toBe("needsPick");
      expect(inventoryState(), "needsPick 不得扣件").toBe(invBefore);
      expect(order.claimed, "needsPick 不得盖已交").toBe(false);

      const want = equipBountyReward(major + 2, qualityDef("earth").rank);
      const stoneBefore = resources.spiritStone;
      const dustBefore = resources.dust;
      expect(bounty.claimEquip(order.idx, "ok2"), "点选够格件应成交").toBe("ok");
      expect(inventory.findItem("ok2"), "点选件应离包").toBeUndefined();
      expect(inventory.findItem("ok1"), "另一件够格件不得被顺走").toBeDefined();
      expect(inventory.findItem("low"), "不够格件不得被顺走").toBeDefined();
      const stoneDelta = toNum(sub(resources.spiritStone, stoneBefore));
      const wantStone = toNum(want.stone);
      expect(
        Math.abs(stoneDelta - wantStone),
        `灵石赏按实交之阶现算：实际 ${stoneDelta} ≠ 期望 ${wantStone}`,
      ).toBeLessThanOrEqual(Math.abs(wantStone) * 1e-9 + 1e-12);
      expect(resources.dust - dustBefore, "器尘赏按实交品质现算").toBe(want.dust);
      expect(order.claimed, "成交后应盖已交").toBe(true);

      const resAfter = resourcesState();
      const invAfter = inventoryState();
      expect(bounty.claimEquip(order.idx, "ok1"), "已交单再点应判 claimed").toBe("claimed");
      expect(resourcesState(), "已交单再点改了资源账").toBe(resAfter);
      expect(inventoryState(), "已交单再点扣了另一件").toBe(invAfter);
      checked += 1;
    }
    expect(checked, "定义域下限：3 境").toBeGreaterThanOrEqual(3);
  });
});
