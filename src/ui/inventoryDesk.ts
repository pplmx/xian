import { INVENTORY_CHAPTERS } from "@/ui/navigation";

export type InventoryTab = (typeof INVENTORY_CHAPTERS)[number]["id"];

export type InventoryChapterKey =
  | "briefing"
  | "seats"
  | "collection"
  | "workshop"
  | "cabinet"
  | "craft"
  | "stock"
  | "artifact";

export interface InventoryChapter {
  key: InventoryChapterKey;
  tab: InventoryTab;
  index: string;
  title: string;
  hint: string;
}

export interface InventoryListHintInput {
  total: number;
  start: number;
  shown: number;
  scope: "all" | "new";
  newItemCount: number;
}

/**
 * 藏品清单的读数 —— 空清单不再拼出「现看 1–0」。
 *
 * `listWindow` 对空清单给 `start = shown = 0`，而「第 start+1–shown 件」的
 * 惯用写法会把它读成「现看 1–0」：下界 1、上界 0，玩家可见的假区间。
 * `shown` 为 0 时只报件数；非空时才报真实区间。新得提示沿用原口径。
 */
export function inventoryListHint(input: InventoryListHintInput): string {
  const total = Number.isFinite(input.total) ? Math.max(0, Math.trunc(input.total)) : 0;
  const shown = Number.isFinite(input.shown) ? Math.max(0, Math.trunc(input.shown)) : 0;
  const start = Number.isFinite(input.start) ? Math.max(0, Math.trunc(input.start)) : 0;
  if (total <= 0) return input.scope === "new" ? "0 件本次新得" : "0 件";
  if (shown <= 0) return `${total} 件`;
  const range = `现看 ${start + 1}–${shown}`;
  if (input.scope === "new") return `${total} 件本次新得 · ${range}`;
  const newText = input.newItemCount ? ` · 新得 ${input.newItemCount} 件先列` : "";
  return `${total} 件${newText} · ${range}`;
}

const CHAPTER_SPECS = {
  equip: [
    {
      key: "briefing",
      tab: "equip",
      index: "壹",
      title: "今日检点",
      hint: "新得在前,可换只看真实战差",
    },
    {
      key: "seats",
      tab: "equip",
      index: "贰",
      title: "九佩",
      hint: "九席随身,空悬与可换各归其位",
    },
    {
      key: "collection",
      tab: "equip",
      index: "叁",
      title: "藏品",
      hint: "一册续排,新得先列",
    },
  ],
  pill: [
    {
      key: "workshop",
      tab: "pill",
      index: "壹",
      title: "丹房",
      hint: "开炉与补草,两处入口",
    },
    {
      key: "cabinet",
      tab: "pill",
      index: "贰",
      title: "丹匣",
      hint: "按味收存,点一格看火候",
    },
  ],
  material: [
    {
      key: "craft",
      tab: "material",
      index: "壹",
      title: "炉材",
      hint: "进炉的草、铁、尘与残页",
    },
    {
      key: "stock",
      tab: "material",
      index: "贰",
      title: "账材",
      hint: "悟道点与灵石,修行所积",
    },
  ],
  artifact: [
    {
      key: "artifact",
      tab: "artifact",
      index: "壹",
      title: "法宝",
      hint: "位次、祭炼与随身取舍",
    },
  ],
} satisfies Record<InventoryTab, readonly InventoryChapter[]>;

/**
 * 行囊四册只装配阅读顺序与章名。
 *
 * 容量、新得、换装候选、丹味、材料分组与法宝事实仍由 InventoryView
 * 直读原结算函数;这里不另算第二份账。
 */
export function inventoryChapters(tab: InventoryTab = "equip"): InventoryChapter[] {
  return CHAPTER_SPECS[tab].map((chapter) => ({ ...chapter }));
}

export function inventoryChapter(key: InventoryChapterKey): InventoryChapter {
  for (const tab of Object.keys(CHAPTER_SPECS) as InventoryTab[]) {
    const chapter = inventoryChapters(tab).find((candidate) => candidate.key === key);
    if (chapter) return chapter;
  }
  throw new Error(`unknown inventory chapter: ${key}`);
}
