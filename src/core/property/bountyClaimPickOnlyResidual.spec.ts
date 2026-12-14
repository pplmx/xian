/**
 * 坊市悬赏 · 贡器单只能由玩家点选交货，`claim()` 绝不自动取件（B75 属性化）
 *
 * ## 历史缺陷（commit 80c71bdd，第三十五批登记、第三十六批修）
 *
 * ```text
 * stores/bounty.ts 的 claim() 贡器分支
 *   bagItems.find(e => e.tier >= slot.tier) + deliverEquip
 *   → 自动交走行囊第一件够格件，玩家刚重铸的心头好会被无声交掉
 * ```
 *
 * 修复后自动轨只回答「能不能交」：有够格件返回 `needsPick`，一件没有返回 `nobag`；
 * 账、货、已交标记全不动。成交的唯一入口是 `claimEquip(idx, uid)` —— 只交玩家点的那一件。
 *
 * ## 旧实现红点
 *
 * 随机行囊里只要有一件够阶兵刃，旧实现就返回 `ok` 并让第一件离包：本组第一段
 * 「返回 needsPick / nobag」与第二段「拒绝路径快照不变」同时红（账、货、已交标记）。
 * 点选成交、只扣点中的那件、赏格按实交之品现算、二次交货被 `claimed` 挡住都是守卫面。
 *
 * ## 输入空间
 *
 * - 境界：0~20（决定贡器单的门槛基准，随后被随机改成 0~31）；
 * - 门槛与行囊各自随机：门槛 0~31 阶、行囊 0~5 件兵刃（阶位 0~31），
 *   故「有够格件」与「一件不够格」两种局面都会被扫到；
 * - 点选：随机挑一件够格件（有的话）；无够格件时点一件不够阶的 / 点一个不存在的 uid；
 * - 真 store：`resetPinia()` 后建板、塞行囊，逐次调 `claim` / `claimEquip`。
 *
 * 固定种子由 `assertProperty` 从属性名派生；收缩向「行囊更少、门槛 0、点选第一件」走。
 */
import { describe, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { resetSaveReader } from "@/core/singleWriter";
import { useBountyStore } from "@/stores/bounty";
import { useInventoryStore } from "@/stores/inventory";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { equipBountyReward, generateBounty } from "@/core/bountyService";
import { qualityDef } from "@/data/qualities";
import { toNum } from "@/utils/gnum";
import { assertProperty, int } from "@/test/propertyHarness";
import type { EquipmentInstance } from "@/types";

const QUALITY = "fine" as const;
const QUALITY_RANK = qualityDef(QUALITY).rank;

interface B75Input {
  major: number;
  threshold: number;
  bagTiers: number[];
  pick: number;
}

function instanceOf(uid: string, tier: number): EquipmentInstance {
  return {
    uid,
    templateId: "w_zhuqing",
    quality: QUALITY,
    tier,
    level: 0,
    affixes: [],
  };
}

/** 账、货、已交标记的快照 —— 拒绝路径必须一分不动 */
function snapshot(
  res: ReturnType<typeof useResourcesStore>,
  inv: ReturnType<typeof useInventoryStore>,
  claimed: boolean,
): string {
  return JSON.stringify({
    stone: toNum(res.spiritStone),
    dust: res.dust,
    wudao: res.wudao,
    uids: inv.items.map((item) => item.uid).sort(),
    claimed,
  });
}

describe("B75 · 贡器单的 claim() 只回答能不能交", () => {
  it("有够格件答 needsPick、没有答 nobag；账/货/已交标记全不动；成交只走点选", () => {
    expect(() =>
      assertProperty<B75Input>({
        name: "贡器单不自动取件",
        runs: 20,
        gen: (rng) => {
          const bagTiers: number[] = [];
          const count = int(rng, 0, 5);
          for (let i = 0; i < count; i += 1) {
            bagTiers.push(int(rng, 0, 31));
          }
          return {
            major: int(rng, 0, 20),
            threshold: int(rng, 0, 31),
            bagTiers,
            pick: int(rng, 0, 7),
          };
        },
        check: ({ major, threshold, bagTiers, pick }) => {
          resetPinia();
          resetSaveReader();
          const player = usePlayerStore();
          player.initCharacter("悬赏探针", { roots: [] } as never);
          player.major = major;
          const inv = useInventoryStore();
          const res = useResourcesStore();
          const items = bagTiers.map((tier, i) => instanceOf(`bag${i}`, tier));
          for (const item of items) {
            if (!inv.addEquipment(item)) return `行囊装不进「${item.uid}」—— 夹具前提不成立`;
          }
          const bounty = useBountyStore();
          const now = Date.now();
          const board = generateBounty(major, now);
          const slot = board.find((s) => s.kind === "equip");
          if (!slot) return "悬赏板缺了贡器单 —— 判据会空转";
          slot.tier = threshold;
          slot.claimed = false;
          bounty.orders = board;
          bounty.bountyAt = now;

          const eligible = items.filter((item) => item.tier >= threshold);
          const before = snapshot(res, inv, slot.claimed);
          const auto = bounty.claim(slot.idx);
          const expectedAuto = eligible.length > 0 ? "needsPick" : "nobag";
          if (auto !== expectedAuto) {
            return (
              `claim() 在${eligible.length > 0 ? "有" : "没有"}够格件时返回「${auto}」，` +
              `应为「${expectedAuto}」—— 旧实现会直接成交并顺走第一件`
            );
          }
          if (snapshot(res, inv, slot.claimed) !== before) {
            return "拒绝路径动了账 / 货 / 已交标记 —— B75 的旧行为又回来了";
          }

          if (eligible.length === 0) {
            // 没有够格件时，点选一件不够阶的 / 点不存在的 uid 都必须原地不动
            const target = items.length > 0 ? items[pick % items.length]!.uid : "not-in-bag";
            const expected = items.length > 0 ? "insufficient" : "missing";
            const picked = bounty.claimEquip(slot.idx, target);
            if (picked !== expected) {
              return `没有够格件时点选应返回「${expected}」，实际「${picked}」`;
            }
            if (snapshot(res, inv, slot.claimed) !== before) {
              return "点选失败路径动了账 / 货 / 已交标记";
            }
            return null;
          }

          const chosen = eligible[pick % eligible.length]!;
          const reward = equipBountyReward(chosen.tier, QUALITY_RANK);
          const stoneBefore = toNum(res.spiritStone);
          const dustBefore = res.dust;
          const ok = bounty.claimEquip(slot.idx, chosen.uid);
          if (ok !== "ok") return `点选够格兵刃应成交，实际返回「${ok}」`;
          if (inv.findItem(chosen.uid) !== undefined) return "成交了，点选的那件却还留在包里";
          const keptUids = inv.items.map((item) => item.uid).sort();
          const expectedUids = items
            .filter((item) => item.uid !== chosen.uid)
            .map((item) => item.uid)
            .sort();
          if (keptUids.join(",") !== expectedUids.join(",")) {
            return "成交多扣或少扣了兵刃 —— 只许扣除玩家点中的那一件";
          }
          const stoneGain = toNum(res.spiritStone) - stoneBefore;
          const expectedStone = toNum(reward.stone);
          if (
            Math.abs(stoneGain - expectedStone) > Math.max(1e-9, Math.abs(expectedStone) * 1e-9)
          ) {
            return `赏格与实交之品不同源：灵石 +${stoneGain}，应为 +${expectedStone}`;
          }
          if (res.dust - dustBefore !== reward.dust) {
            return `器尘与实交之品不同源：+${res.dust - dustBefore}，应为 +${reward.dust}`;
          }
          if (!slot.claimed) return "成交后订单没有盖上「已交」";
          // 已交的单：再点另一件够格件也不许再扣
          const other = eligible.find((item) => item.uid !== chosen.uid);
          if (other) {
            const again = bounty.claimEquip(slot.idx, other.uid);
            if (again !== "claimed") return `同一张单二次交货返回「${again}」`;
            if (inv.findItem(other.uid) === undefined) return "二次交货又拿走了一件";
          }
          if (bounty.claim(slot.idx) !== "claimed") {
            return "已交的贡器单走自动轨没有返回 claimed";
          }
          return null;
        },
        shrink: (input, stillFails) => {
          const out: B75Input[] = [];
          for (let i = input.bagTiers.length - 1; i >= 0; i -= 1) {
            const bagTiers = input.bagTiers.filter((_, j) => j !== i);
            const candidate = { ...input, bagTiers };
            if (stillFails(candidate)) out.push(candidate);
          }
          if (input.threshold > 0 && stillFails({ ...input, threshold: 0 })) {
            out.push({ ...input, threshold: 0 });
          }
          if (input.major > 0 && stillFails({ ...input, major: 0 })) {
            out.push({ ...input, major: 0 });
          }
          if (input.pick > 0 && stillFails({ ...input, pick: 0 })) {
            out.push({ ...input, pick: 0 });
          }
          return out;
        },
      }),
    ).not.toThrow();
  });
});
