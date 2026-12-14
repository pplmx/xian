/**
 * 坊市 store —— 货架(买)与寄卖(卖)两块,随存档持久化。
 *
 * 货架生成与定价在 core/marketService(纯逻辑,不 import store);本文件只做
 * 「读存量 → 判 → 扣付 → 入账」的编排。坏档/旧档由 sanitize 逐格修形,烂格整格丢弃。
 */
import { defineStore } from "pinia";
import { saveReader } from "@/core/singleWriter";
import { ref } from "vue";
import { persistConfig } from "@/utils/storage";
import { rng } from "@/utils/random";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { acquirePill } from "@/core/progress";
import { acquireEquipment } from "@/core/loot";
import { useInventoryStore } from "@/stores/inventory";
import { pillDef } from "@/data/pills";
import { EQUIPMENT_TEMPLATES, equipmentTemplate } from "@/data/equipment";
import { QUALITIES, qualityDef } from "@/data/qualities";
import { gnZero, toNum } from "@/utils/gnum";
import {
  consignPrice,
  generateMarketStock,
  marketEquipInstance,
  materialSellPrice,
  pillSellPrice,
} from "@/core/marketService";
import {
  MARKET_CONSIGN_SECONDS,
  MARKET_CONSIGN_SLOTS,
  MARKET_MAT_COUNT,
  MARKET_REFRESH_SECONDS,
  MARKET_SLOTS,
  type ConsignPost,
  type MarketSlot,
} from "@/data/market";
import { asArray, asFiniteNumber, asNonNegInt, asPrice } from "@/utils/saveShape";

/** 货架/寄卖的数字字段只认数据表内的有限整数：坏档不许把阶位或件数修成天文数 */
const MAX_STOCK_COUNT = MARKET_MAT_COUNT;
const MAX_EQUIP_TIER = Math.max(...EQUIPMENT_TEMPLATES.map((t) => t.tier));
const MAX_QUALITY_RANK = QUALITIES.length - 1;

/** 一格的件数：有限非负整数，至少 1，至多本店一摞 */
function stockCount(raw: unknown): number {
  return Math.max(1, Math.min(MAX_STOCK_COUNT, asNonNegInt(raw, 1)));
}

/** 阶位/品相档：有限非负整数并夹到数据表上限（负值/NaN/对象回 0） */
function boundedRank(raw: unknown, max: number): number {
  return Math.min(max, asNonNegInt(raw, 0));
}

/**
 * 标价：`asPrice` 只保证 m/e 是有限数，`{"m":1e308,"e":1e308}` 的指数仍能把
 * `toNum` 顶成 Infinity（界面显示 ∞、余额比较失真）。超出 double 可表示范围的价
 * 一律作废 —— 正常生成的价格远小于这个范围。
 */
function finitePrice(raw: unknown): ReturnType<typeof asPrice> {
  const price = asPrice(raw);
  return Number.isFinite(toNum(price)) ? price : gnZero();
}

/**
 * `expired` = 点下去的这一瞬正好跨过换货窗口:货架已整架换新,`idx` 指的是另一格货。
 * 单靠 idx 认货的话,这时会**买下玩家没看过的那件**:灵石照扣,装备品质还按新的
 * `(stockedAt, idx)` 再生 —— 与屏幕上那格的标价、品相全对不上。宁可不成交。
 */
export type MarketBuyResult = "ok" | "sold" | "poor" | "bagfull" | "missing" | "expired";

export const useMarketStore = defineStore(
  "market",
  () => {
    const stock = ref<MarketSlot[]>([]);
    const stockedAt = ref(0);
    const consign = ref<ConsignPost[]>([]);

    /** 存档修复:货架逐格修形,烂格整格丢弃(少一件货好过白屏);时刻夹回非负 */
    function sanitize(): void {
      stockedAt.value = Math.max(0, asFiniteNumber(stockedAt.value, 0));
      const clean: MarketSlot[] = [];
      for (const raw of asArray<unknown>(stock.value)) {
        if (!raw || typeof raw !== "object" || !("kind" in raw)) continue;
        const kind = raw.kind;
        if (kind !== "pill" && kind !== "material" && kind !== "equipment") continue;
        const sold = "sold" in raw && raw.sold === true;
        const idx = asNonNegInt("idx" in raw ? raw.idx : undefined, clean.length);

        if (kind === "pill") {
          if (!("pillId" in raw) || typeof raw.pillId !== "string" || !pillDef(raw.pillId))
            continue;
          clean.push({
            kind,
            idx,
            pillId: raw.pillId,
            count: stockCount("count" in raw ? raw.count : 1),
            price: finitePrice("price" in raw ? raw.price : undefined),
            sold,
          });
        } else if (kind === "material") {
          const matId = "matId" in raw ? raw.matId : undefined;
          if (matId !== "herb" && matId !== "ore") continue;
          clean.push({
            kind,
            idx,
            matId,
            count: stockCount("count" in raw ? raw.count : 1),
            price: finitePrice("price" in raw ? raw.price : undefined),
            sold,
          });
        } else {
          /*
           * 撞款重滚的偏移必须跟着货走。
           *
           * `seedShift` 是装备格身份的一部分（生成见 core/marketService.ts 的
           * buildSlot，预览/购买用它再生同一件）。它落盘；而本函数每次启动都会
           * 经 sanitizeOfflineInputs 跑一遍 —— 重拼对象时漏掉它，刷新一次页面
           * 那格就会退回 shift=0 的另一件：与已占位的槽撞成同款，且 price 仍按
           * 旧品相档留着。
           *
           * 只在值合法时保留：生成侧的偏移来自 0..MARKET_SLOTS-1 的整数递增，
           * 故非整数/负数/超上限一律当坏值丢弃（视为 0，与旧档口径一致）。
           */
          const seedShift = "seedShift" in raw ? raw.seedShift : undefined;
          clean.push({
            kind,
            idx,
            tier: boundedRank("tier" in raw ? raw.tier : 0, MAX_EQUIP_TIER),
            minQualityRank: boundedRank(
              "minQualityRank" in raw ? raw.minQualityRank : 0,
              MAX_QUALITY_RANK,
            ),
            ...(typeof seedShift === "number" &&
            Number.isInteger(seedShift) &&
            seedShift >= 0 &&
            seedShift < MARKET_SLOTS
              ? { seedShift }
              : {}),
            price: finitePrice("price" in raw ? raw.price : undefined),
            sold,
          });
        }
      }
      // 格号去重:同号格只留首件,后续同号重排到空号 —— 缺号格不顶掉好货,
      // 两格同号会让第二件从不露面(buy 按格号 find 恒取首个)
      const taken = new Set<number>();
      stock.value = clean.map((g) => {
        if (!taken.has(g.idx)) {
          taken.add(g.idx);
          return g;
        }
        let free = 0;
        while (taken.has(free)) free += 1;
        taken.add(free);
        return { ...g, idx: free };
      });

      const posts: ConsignPost[] = [];
      for (const raw of asArray<unknown>(consign.value)) {
        if (!raw || typeof raw !== "object" || !("finishAt" in raw)) continue;
        const finishAt = Number.isFinite(raw.finishAt)
          ? Math.max(0, Math.floor(raw.finishAt as number))
          : -1;
        if (finishAt < 0) continue;
        posts.push({
          slot: asNonNegInt("slot" in raw ? raw.slot : posts.length, posts.length),
          tier: boundedRank("tier" in raw ? raw.tier : 0, MAX_EQUIP_TIER),
          qualityRank: boundedRank("qualityRank" in raw ? raw.qualityRank : 0, MAX_QUALITY_RANK),
          price: finitePrice("price" in raw ? raw.price : undefined),
          finishAt,
          name: "name" in raw && typeof raw.name === "string" ? raw.name : "",
        });
      }
      // 寄卖格号同样去重重排:同号两笔会让其中一件从不露面
      const takenSlots = new Set<number>();
      consign.value = posts.map((p) => {
        if (!takenSlots.has(p.slot) && p.slot < MARKET_CONSIGN_SLOTS) {
          takenSlots.add(p.slot);
          return p;
        }
        let free = 0;
        while (takenSlots.has(free)) free += 1;
        takenSlots.add(free);
        return { ...p, slot: Math.min(free, MARKET_CONSIGN_SLOTS - 1) };
      });
    }

    /** 货架空、或已过刷新窗口则重上一架;此刻的架内货不动 */
    function sync(now: number): void {
      // 只读页(多标签的后来者)不换架:这些账永远进不了档,换出来的是一架假货
      if (saveReader.value) return;
      if (stock.value.length > 0 && now < stockedAt.value + MARKET_REFRESH_SECONDS * 1000) return;
      const player = usePlayerStore();
      const gen = generateMarketStock(player.major, rng, now);
      stock.value = gen.goods;
      stockedAt.value = gen.stockedAt;
    }

    /** 买下第 idx 格;装备先验行囊满否、再扣灵石,次序错了会「花了钱没拿到货」 */
    function buy(idx: number): MarketBuyResult {
      const now = Date.now();
      const before = stock.value;
      sync(now);
      // 换货了:idx 现在指的是另一格货,不能替玩家买下他没看过的那件
      if (before.length > 0 && stock.value !== before) return "expired";
      const slot = stock.value.find((s) => s.idx === idx);
      if (!slot) return "missing";
      if (slot.sold) return "sold";
      const inventory = useInventoryStore();
      if (slot.kind === "equipment" && inventory.bagFull) return "bagfull";
      const resources = useResourcesStore();
      if (!resources.spendStone(slot.price)) return "poor";
      if (slot.kind === "pill") {
        acquirePill(slot.pillId, slot.count);
      } else if (slot.kind === "material") {
        resources.addSmall(slot.matId, slot.count);
      } else {
        // 入包失败(purchase 预检到落袋之间的同帧空位被别的掉落占掉)→ 灵石退回,
        // 不许「花了钱没拿到货」,格子也不该就此永久 sold
        const acquired = acquireEquipment(marketEquipInstance(slot, stockedAt.value), {
          quiet: true,
          keepExactly: true,
        });
        if (!acquired.bagged) {
          resources.addStone(slot.price);
          return "bagfull";
        }
      }
      slot.sold = true;
      return "ok";
    }

    /** 寄卖一件背包装备;离包即定,一到时辰自售入账,不可撤回 */
    function consignEquip(uid: string, now: number): "ok" | "full" | "missing" {
      if (consign.value.length >= MARKET_CONSIGN_SLOTS) return "full";
      const inventory = useInventoryStore();
      const eq = inventory.bagItems.find((it) => it.uid === uid);
      if (!eq) return "missing";
      const name = equipmentTemplate(eq.templateId)?.name ?? "一件兵刃";
      const slot = consign.value.reduce((max, p) => Math.max(max, p.slot + 1), 0);
      consign.value.push({
        slot: Math.min(slot, MARKET_CONSIGN_SLOTS - 1),
        tier: eq.tier,
        qualityRank: qualityDef(eq.quality).rank,
        price: consignPrice(eq.tier, qualityDef(eq.quality).rank),
        finishAt: now + MARKET_CONSIGN_SECONDS * 1000,
        name,
      });
      inventory.removeEquipment(uid);
      return "ok";
    }

    /** 收割已售出的寄卖:入账灵石,清掉到期的格子,回售出名 */
    function collectConsign(now: number): string[] {
      // 同上:只读页的寄卖留在原处,等真正在写的那一页来收
      if (saveReader.value) return [];
      const credits: string[] = [];
      const resources = useResourcesStore();
      for (const p of consign.value) {
        if (p.finishAt <= now) {
          resources.addStone(p.price);
          if (p.name) credits.push(p.name);
        }
      }
      // 荡平已售出,把余下格子的 slot 规整回 0..n-1
      const keep = consign.value
        .filter((p) => p.finishAt > now)
        .sort((a, b) => a.slot - b.slot)
        .map((p, i) => ({ ...p, slot: i }));
      consign.value = keep;
      return credits;
    }

    /** 即时售一枚丹药(仅限可炼丹;无丹方的事件丹无价,不当白给) */
    function sellPill(pillId: string): boolean {
      const def = pillDef(pillId);
      const inventory = useInventoryStore();
      if (!def?.recipe?.stoneBase || (inventory.pills[pillId] ?? 0) < 1) return false;
      inventory.spendPill(pillId, 1);
      useResourcesStore().addStone(pillSellPrice(pillId));
      return true;
    }

    /** 即时售一批材料(与货架购入同单位数) */
    function sellMaterial(matId: "herb" | "ore", major: number): boolean {
      const resources = useResourcesStore();
      // 灵草按五档存、herb 只是 Σ 汇总:按汇总(货架/悬赏)计价就从汇总真扣(跨档,低→高),
      // 与熔炉的道源转化同一惯例 —— 升级后攒下的旧品阶草照样能售,不再「库存有却卖不了」。
      if (matId === "herb") {
        if (!resources.spendHerbsAll(MARKET_MAT_COUNT)) return false;
      } else {
        if (!resources.hasSmall("ore", MARKET_MAT_COUNT)) return false;
        resources.spendSmall("ore", MARKET_MAT_COUNT);
      }
      resources.addStone(materialSellPrice(major));
      return true;
    }

    return {
      stock,
      stockedAt,
      consign,
      sanitize,
      sync,
      buy,
      consignEquip,
      collectConsign,
      sellPill,
      sellMaterial,
    };
  },
  { persist: persistConfig("market") },
);
