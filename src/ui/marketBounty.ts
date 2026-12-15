/**
 * 悬赏章首与册口的零态口径 —— 分母是「未交单数」，四单全交后归零。
 *
 * ## 复现（第七轮第 56 节）
 *
 * `openBounties` 数的是**未交**的单（`core/marketOverview.ts`：`if (!order.claimed)
 * openBounties += 1`）。四单全交掉之后它归零，而章首、册口、市桥图都直拼
 * 「可交 / 开单」，屏上读到：
 *
 * ```text
 *   可交 0 / 0 单    换榜 03:59:59
 * ```
 *
 * 下方「本期赏单」却还列着四单（已交）—— 同一个数在读者眼里成了「本期一单也没有」。
 * 本榜到下次换榜（`BOUNTY_REFRESH_SECONDS = 14400`，最长 4 小时）一直停在这一态。
 *
 * ## 口径
 *
 * - 还有未交单：原样报「可交 N / M 单」，与旧版逐字一致（判据与真浏览器门都读它）；
 * - 一单不剩：章首换口为「本榜 已交完 · 换榜后可再接」；账格去掉分母
 *   （`LedgerTally` 只把空串当「没有分母」），数字真值仍是可交单数 0；
 * - `tallyValue` 始终是数字：`MarketChapterRail` 把它落成 `data-market-chapter-value`，
 *   真浏览器门拿它与摊面实际件数对账。
 */
import type { MarketOverview } from "@/core/marketOverview";

export interface BountyDeskFields {
  /** 章首标签：还有未交单时「可交」，全交完换「本榜」 */
  label: string;
  /** 章首读数：数字，或换口后的「已交完」 */
  value: string | number;
  /** 章首后缀：还有未交单时「 / N 单」，全交完换一句去路 */
  suffix: string;
  /** 账格与 data 落点的数字真值（可交单数）—— 始终是数字 */
  tallyValue: number;
  /** 账格 total：0 时给空串，`LedgerTally` 据此隐藏分母 */
  total: number | "";
  tallyUnit: string;
  detail: string;
}

function count(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

export function bountyDeskFields(
  overview: Pick<MarketOverview, "claimableBounties" | "openBounties" | "autoClaimableBounties">,
  ordersTotal?: number,
): BountyDeskFields {
  const claimable = count(overview.claimableBounties);
  const open = count(overview.openBounties);
  const auto = count(overview.autoClaimableBounties);
  if (ordersTotal !== undefined && count(ordersTotal) <= 0) {
    return {
      label: "悬赏",
      value: "空着",
      suffix: " · 待换榜",
      tallyValue: claimable,
      total: "",
      tallyUnit: "单可交",
      detail: "悬赏板空着 · 换榜后再看",
    };
  }
  if (open <= 0) {
    return {
      label: "本榜",
      value: "已交完",
      suffix: " · 换榜后可再接",
      tallyValue: claimable,
      total: "",
      tallyUnit: "单可交",
      detail: "本期已交完 · 换榜后可再接",
    };
  }
  return {
    label: "可交",
    value: claimable,
    suffix: ` / ${open} 单`,
    tallyValue: claimable,
    total: open,
    tallyUnit: "单可交",
    detail: auto > 0 ? `${auto} 单可一键交` : "",
  };
}
