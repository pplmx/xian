/**
 * 装备/物品品质体系
 *
 * ## 词条条数:上限一档一抬,下限一律不动
 *
 * 品质最值钱的地方是**词条条数**(数值那部分被 EQUIP_QUALITY_FLAT_EXP 压过,见 constants),
 * 所以这九档的**上限**必须一档比一档高:
 *   凡品 1 → 良品 2 → 精品 3 → 灵品 4 → 玄品 5 → 地品 6 → 天品 7 → 仙品 8 → 神品 9
 * 规则一句话:**上限 = rank + 1**。
 *
 * 从前不是这样:精品 [2,2]、地品 [4,4]、神品 [6,6] 各自把上下限**锁死在同一档**,
 * 于是 玄品 [3,4] 与 地品 [4,4] 的上限都是 4,天品 [4,5] 也只比它多半条 ——
 * 玩家一路穿到中后期,看到的「条数上限」都卡在四五条,
 * 「品质珍贵在多一条词条」这句话在界面上兑现不了。
 *
 * **下限这一列这次一律不动**(0/1/2/2/3/4/4/5/6,仍是老口径)。
 * 只抬上限、不落下限的理由是两条:
 *   一 只抬上限正好回答「品质越高,上限越高」,不让任何一档的**保底**变差——
 *      一件玄品仍至少三条、一件神品仍至少六条,老存档里的件不会因为新口径显得更破;
 *   二 上限是唯一必须动的量。下限跟着一起抬(如玄品 4~5)会让中后期装备平均多出
 *      小半条词条,把 Phase 33.1/33.2 好不容易收回来的膨胀又放出去
 *      (实测:炼虚→合体那一跃的脱节会从 1.15 顶到 1.39,越过了 inflationAudit 的红线)。
 *      只抬上限时同一读数仍在 1.2 附近,红线不响。
 *
 * 上界 9 不是随手定的:九档要**严格递增**、且不许比老口径更差,唯一的最小解就是 1…9。
 *
 * ## 品质窗口:稀有度是内容深度的函数,不是纯运气
 *
 * 每档品质带一个 [fromTier, toTier] —— 行业里叫物品等级带:神品该从神界/混沌海长出来,
 * 不是青云山麓抽奖抽到的。窗口内按权重正常掉;窗口外留一线(QUALITY_OUT_OF_BAND),
 * 给际遇、秘境与图鉴留门,但那已是万分之几。
 *
 * 首领/秘境/际遇显式指定了 minQualityRank 时**不吃窗口** —— 那是剧情给的例外,
 * 不该被一条掉落规则挡掉(人间界的仙缘,就该掉得出仙品)。
 */
import type { QualityDef, QualityId } from "@/types";
import { QUALITY_WEIGHTS } from "./constants";

type QRow = [QualityId, string, number, number, [number, number], number, number, number, string];

const q = (r: QRow): QualityDef => ({
  id: r[0],
  name: r[1],
  rank: r[2],
  mult: r[3],
  affixes: r[4],
  fromTier: r[5],
  toTier: r[6],
  weight: r[7],
  color: r[8],
});

const QUALITY_ROWS: QRow[] = [
  ["mortal", "凡品", 0, 1.0, [0, 1], 1, 12, QUALITY_WEIGHTS[0], "var(--color-ink-faint)"],
  ["fine", "良品", 1, 1.25, [1, 2], 1, 16, QUALITY_WEIGHTS[1], "var(--color-jade)"],
  ["excellent", "精品", 2, 1.6, [2, 3], 2, 20, QUALITY_WEIGHTS[2], "var(--color-qing)"],
  ["spirit", "灵品", 3, 2.1, [2, 4], 4, 24, QUALITY_WEIGHTS[3], "var(--color-violet-ink)"],
  ["profound", "玄品", 4, 2.8, [3, 5], 8, 27, QUALITY_WEIGHTS[4], "var(--color-zheshi)"],
  ["earth", "地品", 5, 3.7, [4, 6], 12, 29, QUALITY_WEIGHTS[5], "var(--color-amber-ink)"],
  ["heaven", "天品", 6, 5.0, [4, 7], 16, 32, QUALITY_WEIGHTS[6], "var(--color-tenghuang)"],
  ["immortal", "仙品", 7, 6.8, [5, 8], 20, 32, QUALITY_WEIGHTS[7], "var(--color-bise)"],
  ["divine", "神品", 8, 9.5, [6, 9], 24, 32, QUALITY_WEIGHTS[8], "var(--color-cinnabar)"],
];

export const QUALITIES: QualityDef[] = QUALITY_ROWS.map(q);
const BY_ID = new Map<QualityId, QualityDef>(QUALITIES.map((q) => [q.id, q]));

export function qualityDef(id: QualityId): QualityDef {
  return BY_ID.get(id) ?? QUALITIES[0]!;
}

/**
 * 品质稀有度的**基础抽取权重** —— 品质越高越难抽到。
 *
 * ## 为什么要把它单独拿出来（第 450 轮）
 *
 * 同一个式子 `100 / (1 + rank × 1.5)` 在两个池子里各写了一遍:
 *
 * ```text
 *   core/gongfaService.ts  gongfaDrawWeight      功法参悟
 *   core/loot.ts           artifactDropWeight    法宝掉落
 * ```
 *
 * 两处**故意有不同的就近加成**(功法窗口 12、法宝窗口 5),但「品质本身值多少」
 * 那一项必须是同一个 —— 否则调整一边会让另一个池子的稀有度悄悄失准,
 * 而这种漂移在两份代码里都看不出来(它们各自读起来都是对的)。
 *
 * ## 为什么系数是 1.5
 *
 * 见 `gongfaService` 那段参数论证(W3 K1 → 71.5% / W12 K1.5 → 33.5%)。
 * 那个论证针对的是**就近窗口**,而品质这一项两个池子共用同一条曲线:
 *
 * ```text
 *   rank 0(凡品) 100 → rank 5(地品) 22.2 → rank 6(天品) 15.4
 * ```
 */
export function qualityBaseWeight(id: QualityId): number {
  return 100 / (1 + qualityDef(id).rank * 1.5);
}
