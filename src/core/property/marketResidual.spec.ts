/**
 * 悬赏板的交货侧：价锚不能高于坊市购入，贡器也不能悄悄顺走第一件。
 *
 * ## 历史缺陷（commit c5814fe4）
 *
 * 悬赏「募灵草」曾用**灵草坊价** `herbBuyPrice`（凡品 1000 石/株）当基准折算 0.75，
 * 回报 750 石/株；而玩家实购走坊市货架 `stoneByTier(.., 6)`，凡品只约 7 石/株。
 * 「坊市买 36 株 → 交悬赏」净赚两万多石，且悬赏与货架双刷新可无限重复。
 * 修法是与募材同源 `stoneByTier(major, target*4.5)`（每株 4.5 < 货架购价 6）。
 *
 * 旧实现下低境界每株 750 石，远高于货架价 —— 本属性当场红。
 *
 * ## 第二个缺陷（commit b1e0a119，守卫）
 *
 * 贡器交货曾按「行囊里第一件够阶兵刃」自动成交，玩家刚重铸的心头好会被无声交掉。
 * 修复把视图改为点选，`claimEquip` 从死代码变成真入口。本属性守的是
 * **只交玩家点的那一件**：缺 uid / 不够阶都不许成交，更不许顺取另一件。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { resetSaveReader } from "@/core/singleWriter";
import { useBountyStore } from "@/stores/bounty";
import { useInventoryStore } from "@/stores/inventory";
import { usePlayerStore } from "@/stores/player";
import { generateBounty } from "@/core/bountyService";
import { stoneByTier } from "@/core/formulas";
import { materialSellPrice } from "@/core/marketService";
import { BOUNTY_REFRESH_SECONDS, type BountySlot } from "@/data/bounty";
import { MARKET_MAT_COUNT, MARKET_MAT_STONE_UNITS } from "@/data/market";
import { toNum } from "@/utils/gnum";
import { assertProperty, int } from "@/test/propertyHarness";

const BASE_NOW = 1_700_000_000_000;

describe("悬赏灵草 · 每株低于坊市购入、高于摆摊售出", () => {
  it("随机境界与刷新窗口：赏价永远买不来（旧实现：750 石/株）", () => {
    expect(() =>
      assertProperty<{ major: number; now: number }>({
        name: "generateBounty 灵草价锚",
        runs: 40,
        gen: (rng) => ({
          major: int(rng, 0, 20),
          now: BASE_NOW + int(rng, 0, 200) * BOUNTY_REFRESH_SECONDS * 1000 + int(rng, 0, 60_000),
        }),
        check: ({ major, now }) => {
          const herb = generateBounty(major, now).find((s): s is BountySlot => s.kind === "herb");
          if (!herb) return `境界 ${major} 的悬赏板缺了灵草单 —— 判据会空转`;
          if (!(herb.target > 0)) return `灵草单的 target=${herb.target}，无法折算单价`;
          const unit = toNum(herb.reward) / herb.target;
          const shelfBuy = toNum(stoneByTier(major, MARKET_MAT_STONE_UNITS));
          const stallSell = toNum(materialSellPrice(major)) / MARKET_MAT_COUNT;
          if (!(unit < shelfBuy)) {
            return (
              `境界 ${major}：悬赏每株 ${unit.toFixed(2)} 石 ≥ 货架购入 ` +
              `${shelfBuy.toFixed(2)} 石 —— 买草交悬赏能白挣差价，悬赏板成了套利口`
            );
          }
          if (!(unit > stallSell)) {
            return (
              `境界 ${major}：悬赏每株 ${unit.toFixed(2)} 石 ≤ 摆摊售出 ` +
              `${stallSell.toFixed(2)} 石 —— 没人会交悬赏，这一格变成装饰`
            );
          }
          return null;
        },
      }),
    ).not.toThrow();
  });
});

describe("悬赏贡器 · 只交玩家点选的那一件（守卫）", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    resetSaveReader();
  });

  it("随机行囊：选中件离包，其余够格件与不够格件都留守", () => {
    expect(() =>
      assertProperty<{ major: number }>({
        name: "claimEquip 只交点选件",
        runs: 12,
        gen: (rng) => ({ major: int(rng, 1, 10) }),
        check: ({ major }) => {
          setActivePinia(createPinia());
          resetSaveReader();
          const player = usePlayerStore();
          player.initCharacter("悬赏探针", { roots: [] } as never);
          player.major = major;
          const inventory = useInventoryStore();
          const chosen = {
            uid: "chosen",
            templateId: "w_zhuqing",
            quality: "divine" as const,
            tier: major,
            level: 0,
            affixes: [],
          };
          const other = {
            uid: "other",
            templateId: "w_zhuqing",
            quality: "fine" as const,
            tier: major,
            level: 0,
            affixes: [],
          };
          const under = {
            uid: "under",
            templateId: "w_zhuqing",
            quality: "fine" as const,
            tier: major - 1,
            level: 0,
            affixes: [],
          };
          inventory.addEquipment(chosen);
          inventory.addEquipment(other);
          inventory.addEquipment(under);

          const bounty = useBountyStore();
          bounty.sync(Date.now());
          const slot = bounty.orders.find((s) => s.kind === "equip");
          if (!slot) return "悬赏板缺了贡器单 —— 判据会空转";

          const missing = bounty.claimEquip(slot.idx, "not-in-bag");
          if (missing !== "missing") {
            return `不存在的 uid 返回「${missing}」—— 它可能顺取了一件玩家没点的兵刃`;
          }
          const tooLow = bounty.claimEquip(slot.idx, under.uid);
          if (tooLow !== "insufficient") {
            return `不够阶的兵刃返回「${tooLow}」—— 验货没有拦住`;
          }
          if (inventory.findItem(chosen.uid) === undefined) {
            return "还没成交一次，点选的那件已经不在包里了";
          }

          const ok = bounty.claimEquip(slot.idx, chosen.uid);
          if (ok !== "ok") return `点选够格兵刃应成交，实际返回「${ok}」`;
          if (inventory.findItem(chosen.uid) !== undefined) {
            return "成交了，点选的那件却还留在包里";
          }
          if (inventory.findItem(other.uid) === undefined) {
            return "另一件够格兵刃被顺走了 —— 这就是 b1e0a119 的旧行为";
          }
          if (inventory.findItem(under.uid) === undefined) {
            return "不够阶的兵刃被拿走了";
          }
          if (!slot.claimed) return "成交后订单没有盖上「已交」";
          const again = bounty.claimEquip(slot.idx, other.uid);
          if (again !== "claimed") return `同一张单二次交货返回「${again}」`;
          if (inventory.findItem(other.uid) === undefined) {
            return "二次交货又拿走了一件 —— 已交的单不该再扣货";
          }
          return null;
        },
      }),
    ).not.toThrow();
  });
});
