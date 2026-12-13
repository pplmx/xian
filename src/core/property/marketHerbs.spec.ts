/**
 * 坊市售草 · 「库存有却卖不了」的跨档汇总。
 *
 * ## 历史缺陷（commit d2d85735）
 *
 * 灵草按五档存,`herb` 只是 Σ 汇总。而 `market.sellMaterial` 原先只认
 * **当前品阶档**(`herbs[herbGradeOfMajor]`):升级后攒下的旧品阶草仍挂在账上,
 * Inventory 汇总显示有,坊市却「尚差 12」—— 既卖不了也交不了,UI 零披露。
 *
 * 修法与熔炉道源转化同一惯例:按汇总 Σ 计价、从汇总真扣(低档→高档)。
 *
 * 属性不依赖具体品阶分布:只要五档合计 ≥ 12 就必须成交,且扣完后
 * 高档草不被先动、灵石入账与单价同源;合计不足则一字不动。
 */
import { expect, beforeEach, describe, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { useMarketStore } from "@/stores/market";
import { useResourcesStore } from "@/stores/resources";
import { usePlayerStore } from "@/stores/player";
import { materialSellPrice } from "../marketService";
import { MARKET_MAT_COUNT } from "@/data/market";
import { HERB_GRADES } from "@/data/herbGrades";
import { gn, toNum } from "@/utils/gnum";
import { assertProperty, int, shrinkNumbers } from "@/test/propertyHarness";

interface Herbs {
  g1: number;
  g2: number;
  g3: number;
  g4: number;
  g5: number;
  major: number;
}

const GRADES = HERB_GRADES;

describe("坊市售草 · 按五档汇总计价,不从当前档单独看", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("Σ五档 ≥ 12 必须成交;否则一字不动;扣草从低档起,灵石与单价同源", () => {
    expect(() =>
      assertProperty<Herbs>({
        name: "market.sellMaterial 灵草跨档汇总",
        runs: 24,
        gen: (rng) => ({
          g1: int(rng, 0, 12),
          g2: int(rng, 0, 12),
          g3: int(rng, 0, 12),
          g4: int(rng, 0, 12),
          g5: int(rng, 0, 12),
          major: int(rng, 0, 20),
        }),
        check: (input) => {
          setActivePinia(createPinia());
          const resources = useResourcesStore();
          const market = useMarketStore();
          const player = usePlayerStore();
          player.major = input.major;
          const before = new Map<number, number>();
          for (const g of GRADES) {
            const n = input[`g${g}` as keyof Herbs] as number;
            before.set(g, n);
            if (n > 0) resources.grantHerbs(n, g);
          }
          const total = GRADES.reduce((s, g) => s + before.get(g)!, 0);
          const stoneBefore = toNum(resources.spiritStone);
          const ok = market.sellMaterial("herb", input.major);
          const after = new Map<number, number>();
          for (const g of GRADES) after.set(g, resources.herbOf(g));

          if (total < MARKET_MAT_COUNT) {
            if (ok) return `五档合计只有 ${total},却成交了`;
            for (const g of GRADES) {
              if (after.get(g) !== before.get(g)) return `未成交却扣了 ${g} 品草`;
            }
            if (toNum(resources.spiritStone) !== stoneBefore) return `未成交却入了灵石`;
            return null;
          }

          if (!ok) {
            return (
              `五档合计 ${total} ≥ ${MARKET_MAT_COUNT},坊市却拒绝出售 —— ` +
              `旧品阶草「库存有却卖不了」`
            );
          }
          const afterTotal = GRADES.reduce((s, g) => s + after.get(g)!, 0);
          if (afterTotal !== total - MARKET_MAT_COUNT) {
            return `成交后应扣 ${MARKET_MAT_COUNT} 株,实际从 ${total} 变成 ${afterTotal}`;
          }
          // 低档→高档扣:若某一档还有剩,比它低的档必须已清空(不是先动高档)
          for (let i = 1; i < GRADES.length; i += 1) {
            const higher = GRADES[i]!;
            const lower = GRADES[i - 1]!;
            if (
              (after.get(higher) ?? 0) < (before.get(higher) ?? 0) &&
              (after.get(lower) ?? 0) > 0
            ) {
              return (
                `${higher} 品草被扣了,而更低的 ${lower} 品还有 ${after.get(lower)} 株没动 ——` +
                `扣草顺序不是低档→高档,会把新攒的好草先烧掉`
              );
            }
          }
          const gained = toNum(resources.spiritStone) - stoneBefore;
          const want = toNum(materialSellPrice(input.major));
          if (gained + 1e-9 < want) {
            return `成交后灵石只加 ${gained},而单价口径应加 ${want}`;
          }
          return null;
        },
        shrink: (input, stillFails) =>
          shrinkNumbers(input, ["g1", "g2", "g3", "g4", "g5", "major"], stillFails),
      }),
    ).not.toThrow();
  });

  it("无草可卖时不发灵石(旧实现/新实现的共同底线)", () => {
    setActivePinia(createPinia());
    const resources = useResourcesStore();
    const market = useMarketStore();
    resources.spiritStone = gn(100);
    const before = toNum(resources.spiritStone);
    expect(market.sellMaterial("herb", 0), "一株草都没有却成交了").toBe(false);
    expect(toNum(resources.spiritStone), "没成交却发了灵石").toBe(before);
  });
});
