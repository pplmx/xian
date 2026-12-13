/**
 * 事件选项 · 门槛与扣款同源（F34 属性化）
 *
 * ## 为什么把固定样例改写成属性
 *
 * 反例搜猎的最小输入是 `ev_zaohualu_tou` 的「投废铁入炉」：`cond` 声明
 * `stone:200`，`effects` 里却没有任何扣款。本文件把那一条扩展成**全事件表**上的
 * 属性：随机境界档 × 随机遍历起点，逐条问
 *
 * ```text
 *   选项声明了灵石门槛，就必须真有一条扣款；
 *   门槛 ≥ 该选项任何一种后果的花费（付不起就不许选）；
 *   提示里的每个数都能从同一份数据算出来（没有 NaN / undefined），
 *   门槛高于最高花费时必须单列「需备足」。
 * ```
 *
 * 境界档随机而不是只取 18 —— 门槛按 `stoneByTier` 缩放，同一份数据在不同境界
 * 下的提示价不同，固定一个数会遮住「提示与结算不同源」。
 *
 * ## 旧实现为什么红
 *
 * 旧数据给「投废铁入炉」挂着 `cond:{type:"stone",tierAmount:200}` 却没有扣款，
 * `choiceHintText` 于是在「有门槛无花费」分支只印「需备灵石 291.1亿」，
 * 把它自己的 hint「它吃的是法宝:投三件」整条吞掉 —— 玩家被要求备足一笔
 * 结算时一分不收的灵石。随机境界下第一条检查当场点名：
 * `ev_zaohualu_tou 选项0：门槛 200 但没有任何扣款 effect`。
 */
import { describe, expect, it } from "vite-plus/test";
import { EVENTS, FORTUNE_EVENTS } from "@/data/events";
import { choiceHintText } from "@/ui/eventText";
import type { EventChoice, EventDef, EventEffect } from "@/types";
import { assertProperty, int, shrinkNumbers } from "@/test/propertyHarness";

const ALL_EVENTS: EventDef[] = [...EVENTS, ...FORTUNE_EVENTS];

interface GateCase {
  /** 当前境界档：门槛按 stoneByTier 缩放 */
  tier: number;
  /** 遍历起点，确保不是每次都从同一条事件开始 */
  offset: number;
}

function stoneCosts(choice: EventChoice): number[] {
  return choice.outcomes.flatMap((outcome) =>
    outcome.effects
      .filter((effect): effect is Extract<EventEffect, { type: "stone" }> => {
        return effect.type === "stone";
      })
      .filter((effect) => effect.tierAmount < 0)
      .map((effect) => -effect.tierAmount),
  );
}

function genGateCase(rng: () => number): GateCase {
  const tier = rng() < 0.6 ? int(rng, 0, 32) : (int(rng, 0, 6) * 6 + (rng() < 0.5 ? 0 : 1)) % 33;
  return { tier, offset: int(rng, 0, ALL_EVENTS.length - 1) };
}

let sawGateWithCost = false;
let sawNoCost = false;

describe("事件选项 · 门槛 ↔ 扣款 ↔ 提示三处同源", () => {
  it("F34 · 任意境界档：有灵石门槛就有真实扣款，提示价来自同一份数据", () => {
    expect(() =>
      assertProperty<GateCase>({
        name: "事件选项石门槛与扣款同源",
        seed: 0x34f34,
        runs: 72,
        gen: genGateCase,
        shrink: (input, stillFails) => shrinkNumbers(input, ["tier", "offset"], stillFails),
        check: ({ tier, offset }) => {
          for (let k = 0; k < ALL_EVENTS.length; k += 1) {
            const def = ALL_EVENTS[(k + offset) % ALL_EVENTS.length]!;
            for (const [ci, choice] of def.choices.entries()) {
              const costs = stoneCosts(choice);
              const gate = choice.cond?.type === "stone" ? choice.cond.tierAmount : 0;

              if (gate > 0 && costs.length === 0) {
                return (
                  `${def.id} 选项${ci}「${choice.label}」：门槛 ${gate} 但没有任何扣款 effect；` +
                  `玩家被要求备足一笔结算时一分不收的灵石（F34）`
                );
              }
              if (costs.length > 0 && gate < Math.max(...costs)) {
                return (
                  `${def.id} 选项${ci}：门槛 ${gate} < 最大花费 ${Math.max(...costs)}；` +
                  `付不起也能选，门槛与扣款是两本账`
                );
              }

              const text = choiceHintText(choice, tier);
              if (/NaN|undefined/.test(text)) {
                return `${def.id} 选项${ci}：提示里出现 NaN / undefined（${text}）`;
              }
              if (costs.length > 0) {
                if (!text.includes("花费灵石") && !text.includes("可能花费灵石")) {
                  return `${def.id} 选项${ci}：提示没有给出灵石花费（${text}）`;
                }
                if (gate > Math.max(...costs)) {
                  if (!text.includes("需备足")) {
                    return (
                      `${def.id} 选项${ci}：门槛 ${gate} 高于最高花费，` +
                      `提示里却没有单列「需备足」（${text}）`
                    );
                  }
                }
                if (gate > 0) sawGateWithCost = true;
              } else if (gate === 0) {
                sawNoCost = true;
              }
            }
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawGateWithCost, "全表没有一条「有门槛且有扣款」的选项 —— 属性会空转").toBe(true);
    expect(sawNoCost, "全表没有一条无门槛无花费的选项 —— 对照分支会空转").toBe(true);
  });
});
