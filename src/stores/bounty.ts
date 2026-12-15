/**
 * 坊市悬赏板 store —— 当前一版订单与刷新时刻(持久化,须带 sanitize)。
 *
 * 订单按墙钟走,到期换新;每张交货一次即盖「已交」。交货即验货扣存货/交装,价由
 * core/bountyService(纯)现算,这里只管入账翻身。
 */
import { defineStore } from "pinia";
import { saveReader } from "@/core/singleWriter";
import { ref } from "vue";
import type { GNum, QualityId } from "@/types";
import { gnZero } from "@/utils/gnum";
import { persistConfig } from "@/utils/storage";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useInventoryStore } from "@/stores/inventory";
import { qualityDef } from "@/data/qualities";
import { pillDef } from "@/data/pills";
import { BOUNTY_REFRESH_SECONDS, type BountyKind, type BountySlot } from "@/data/bounty";
import { equipBountyReward, generateBounty } from "@/core/bountyService";
import { asArray, asFiniteNumber, asNonNegInt, asPrice } from "@/utils/saveShape";

export type BountyClaimResult =
  | "ok"
  | "claimed"
  | "insufficient"
  /** 贡器单：行囊里一件够阶兵刃都没有 */
  | "nobag"
  /** 贡器单：有可交兵刃，但必须由玩家点选（`claimEquip`），不许替他挑第一件 */
  | "needsPick"
  | "missing"
  /**
   * 点下去的那一瞬正好跨过换版窗口:订单已整版换新,`idx` 指的是另一张单。
   * 单靠 idx 认单的话,这时会**拿玩家没看过的单成交**:扣的是玩家手里的货,
   * 收货与赏格却是新单的 —— 宁可不成,让他按新单再点。
   */
  | "expired";

/**
 * 一次交货的**实际入账**回执 —— 成功路必须有一句「交了什么、得了什么」。
 *
 * 由来(第六轮 UI 同源审计):视图原先只处理失败码,成交那条一声不响 ——
 * 玩家交掉灵草/丹药/整件兵刃(贡器不可逆),屏幕上只有「已交」与数字变化。
 * 数额不许由视图另算一遍:赏格按**实交之品**现算(贡器),材料单按单上赏格,
 * 二者都在这里入账,故也在这里回执。
 */
export interface BountyReceipt {
  code: BountyClaimResult;
  /** 本次实际入账的灵石(失败/未成交为 0) */
  stone: GNum;
  /** 本次实际入账的器灵尘(只有贡器单可能非 0) */
  dust: number;
  /** 本次实际入账的悟道点(只有丹药单的添头) */
  wudao: number;
}

function emptyReceipt(code: BountyClaimResult): BountyReceipt {
  return { code, stone: gnZero(), dust: 0, wudao: 0 };
}

function isKind(v: unknown): v is BountyKind {
  return v === "herb" || v === "ore" || v === "pill" || v === "equip";
}

/** 交一柄兵刃入账:现算灵石器尘(按所交之品的品质);贡器四路共用,价随实交 */
function deliverEquip(eq: { uid: string; tier: number; quality: QualityId }): {
  stone: GNum;
  dust: number;
} {
  const r = equipBountyReward(eq.tier, qualityDef(eq.quality).rank);
  useInventoryStore().removeEquipment(eq.uid);
  const resources = useResourcesStore();
  resources.addStone(r.stone);
  if (r.dust > 0) resources.addSmall("dust", r.dust);
  return { stone: r.stone, dust: r.dust };
}

export const useBountyStore = defineStore(
  "bounty",
  () => {
    const orders = ref<BountySlot[]>([]);
    const bountyAt = ref(0);

    /** 存档修复:订单逐纸修形,烂纸丢弃;时刻夹回非负(归零会即时换新) */
    function sanitize(): void {
      bountyAt.value = Math.max(0, asFiniteNumber(bountyAt.value, 0));
      const clean: BountySlot[] = [];
      for (const raw of asArray<unknown>(orders.value)) {
        if (!raw || typeof raw !== "object" || !("kind" in raw) || !isKind(raw.kind)) continue;
        // 坏档丹单引用不存在的丹方：整张丢弃（与坊市货架同一口径），否则界面印
        // 永久置灰的「需 N nope，缺 N」且永远交不了（B17）
        if (raw.kind === "pill") {
          const kindId = "kindId" in raw && typeof raw.kindId === "string" ? raw.kindId : "";
          if (!pillDef(kindId)) continue;
        }
        clean.push({
          // 占位:shape 过滤完统一重排 —— 坏档两张同号会让第二张永远交不了
          idx: clean.length,
          kind: raw.kind,
          kindId: "kindId" in raw && typeof raw.kindId === "string" ? raw.kindId : "",
          /*
           * 贡器单只收**一件**:`deliverEquip` 的神职就是「一柄兵刃换灵石+器尘」,
           * 且 `claimEquip` 收完立刻盖已交。坏档把 target 写成 2，面板会要求
           * 两件够格兵刃才亮「可交」，而点下去只扣一件 —— 账与货对不上。
           * 故 equip 单的数量位归一为 1（材料/丹药保留自己的定义域）。
           */
          target:
            raw.kind === "equip"
              ? 1
              : Math.max(1, asNonNegInt("target" in raw ? raw.target : 1, 1)),
          tier: asNonNegInt("tier" in raw ? raw.tier : 0, 0),
          reward: asPrice("reward" in raw ? raw.reward : undefined),
          extra: Math.max(0, asNonNegInt("extra" in raw ? raw.extra : 0, 0)),
          claimed: "claimed" in raw && raw.claimed === true,
        });
      }
      // 单号统一重排 0..n-1:idx 只是这一版的格号,顺序即身份 —— 重排后每张单都交得了
      orders.value = clean.map((o, i) => ({ ...o, idx: i }));
    }

    /** 订单空、或已过刷新窗口则换新一版(此刻的订单不动,交货中的不打断) */
    function sync(now: number): void {
      // 只读页不换版:悬赏板是这一页永远写不回去的东西
      if (saveReader.value) return;
      if (orders.value.length > 0 && now < bountyAt.value + BOUNTY_REFRESH_SECONDS * 1000) return;
      const player = usePlayerStore();
      orders.value = generateBounty(player.major, now);
      bountyAt.value = now;
    }

    /**
     * 交货第 idx 单;验货→扣货→入账;贡器按所交之品的品质现算价。
     *
     * 回执带**实际入账**的石/尘/悟道 —— 视图的成功提示与账上增量同源,
     * 不再按单上的展示值另算一份。
     */
    function claimWithReceipt(idx: number): BountyReceipt {
      const now = Date.now();
      const before = orders.value;
      sync(now);
      // 换版了:idx 现在指的是另一张单,不能替玩家交给他没看过的那张
      if (before.length > 0 && orders.value !== before) return emptyReceipt("expired");
      const slot = orders.value.find((s) => s.idx === idx);
      if (!slot) return emptyReceipt("missing");
      if (slot.claimed) return emptyReceipt("claimed");
      const resources = useResourcesStore();
      const inventory = useInventoryStore();
      let wudao = 0;

      if (slot.kind === "herb" || slot.kind === "ore") {
        if (slot.kindId === "ore") {
          if (!resources.hasSmall("ore", slot.target)) return emptyReceipt("insufficient");
          resources.spendSmall("ore", slot.target);
        } else if (!resources.spendHerbsAll(slot.target)) {
          return emptyReceipt("insufficient");
        }
        resources.addStone(slot.reward);
      } else if (slot.kind === "pill") {
        if ((inventory.pills[slot.kindId] ?? 0) < slot.target) return emptyReceipt("insufficient");
        inventory.spendPill(slot.kindId, slot.target);
        resources.addStone(slot.reward);
        if (slot.extra > 0) {
          resources.addSmall("wudao", slot.extra);
          wudao = slot.extra;
        }
      } else {
        /*
         * 贡器单**不在自动轨上成交**（B75）：`claim(idx)` 没有「交哪一件」的输入，
         * 先前它顺取行囊里第一件够格件 —— 玩家刚重铸的心头好会被无声交掉。视图
         * 一律走 `claimEquip(idx, uid)` 点选；这里只如实回答能不能交，绝不替玩家挑。
         */
        if (!inventory.bagItems.some((e) => e.tier >= slot.tier)) return emptyReceipt("nobag");
        return emptyReceipt("needsPick");
      }
      slot.claimed = true;
      return { code: "ok", stone: slot.reward, dust: 0, wudao };
    }

    /** 交货(只要结果码)—— 既有调用方与 fuzz 都认这个字符串出口 */
    function claim(idx: number): BountyClaimResult {
      return claimWithReceipt(idx).code;
    }

    /**
     * 交货一柄玩家点选的够格兵刃(不再自动取第一件);回执带**实交之品**现算的石与尘。
     */
    function claimEquipWithReceipt(idx: number, uid: string): BountyReceipt {
      const now = Date.now();
      const before = orders.value;
      sync(now);
      // 换版同防:点选的 uid 是对着旧单挑的,新单的门槛未必还认它
      if (before.length > 0 && orders.value !== before) return emptyReceipt("expired");
      const slot = orders.value.find((s) => s.idx === idx);
      if (!slot || slot.kind !== "equip") return emptyReceipt("missing");
      if (slot.claimed) return emptyReceipt("claimed");
      const eq = useInventoryStore().bagItems.find((e) => e.uid === uid);
      if (!eq) return emptyReceipt("missing");
      if (eq.tier < slot.tier) return emptyReceipt("insufficient");
      const paid = deliverEquip(eq);
      slot.claimed = true;
      return { code: "ok", stone: paid.stone, dust: paid.dust, wudao: 0 };
    }

    /** 贡器交货(只要结果码)—— 同上,字符串出口保留 */
    function claimEquip(idx: number, uid: string): BountyClaimResult {
      return claimEquipWithReceipt(idx, uid).code;
    }

    return {
      orders,
      bountyAt,
      sanitize,
      sync,
      claim,
      claimEquip,
      claimWithReceipt,
      claimEquipWithReceipt,
    };
  },
  { persist: persistConfig("bounty") },
);
