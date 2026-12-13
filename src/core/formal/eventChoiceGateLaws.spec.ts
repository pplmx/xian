/**
 * 形式化验证 · 事件选项的门槛/代价配对、hint 可达与后果差异性
 *
 * ## 为什么补这一份
 *
 * 事件这条线的既有判据很密：`eventChoiceFuzz` 守「灵石门槛 ↔ 扣款同源」与门槛两侧的
 * 可用性，`eventChoiceDistinct` 守「同一事件的两个选项效果不许完全相同」，
 * `eventEffectLaws` 守 12 种效果载荷的定义域。它们都停在**单个检查点**上：
 *
 * ```text
 *   有扣款 ⇒ 门槛够付     （fuzz 只比 max(单笔花费)，没比「一个后果里几笔加起来」）
 *   有 hint ⇒ 界面显示    （fuzz 只留了一条读数，没有对 11 条 hint × 5 档逐条断言）
 *   选项效果不同          （distinct 只扫 EVENTS 的 178 条，没扫 19 条机缘）
 * ```
 *
 * 这一份把 197 条事件（178 普通 + 19 机缘）、433 个选项、788 个后果摊在同一个输入空间上，
 * 把三件事写成带数量下限的有限域判据。
 *
 * ## 判据（12 条新不变量中的 EV-1~EV-4）
 *
 *   EV-1 门槛 ↔ 代价配对：`cond.type === "stone"` 的选项必须在一个以上的后果里真的扣款；
 *        门槛必须够付**每个后果的扣款总和**（不是只够付单笔最大）；`cond` 的取值域
 *        合法（灵石门槛为正整数、境界门槛为整数且落 0..20、灵根在 `ELEMENTS` 内）。
 *   EV-2 hint 可达：11 条手写 hint × 5 档 tier，必须出现在 `choiceHintText` 的显示串里，
 *        或被**报价行**顶替（hint 说的是「需要灵石」而实际扣款由结算算出时，报价行就是
 *        承诺本身）；同时禁止 F34 形状「灵石门槛 + 零扣款 + hint 永远不显示」。
 *   EV-3 门槛两侧：灵石差 1 石不可选且理由里报「尚差」、恰好够可选；境界差 1 境同理。
 *   EV-4 后果差异性：197 条事件内，任意两个选项的（权重, 效果多重集）签名两两不同；
 *        同一选项内，任意两个后果的（权重, 效果多重集）签名也两两不同。
 *
 * ## 输入空间
 *
 * `事件 197` × `选项 433` × `后果 788` × `tier ∈ {0,6,18,30,32}` ×
 * `cond ∈ {stone 7, realm 3, element 0}`。产品源码、既有 spec 均未修改。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import type { EventChoice, EventCond, EventDef, EventEffect } from "@/types";
import { EVENTS, FORTUNE_EVENTS } from "@/data/events";
import { ELEMENTS } from "@/data/linggen";
import { choiceAvailable, choiceUnavailableReason } from "@/core/eventEngine";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { stoneByTier } from "@/core/formulas";
import { resetSaveReader } from "@/core/singleWriter";
import { choiceHintText } from "@/ui/eventText";

const ALL_EVENTS: EventDef[] = [...EVENTS, ...FORTUNE_EVENTS];
const TIERS = [0, 6, 18, 30, 32] as const;

/**
 * 编译期条件类型表 —— `EventCond["type"]` 多一支时，这里少一个键 `vue-tsc` 立即报错，
 * 运行时的 `switch` 也会因为缺分支被 `exhaustive` 检查拦住。
 */
const COND_VALIDATORS = {
  realm: (cond: Extract<EventCond, { type: "realm" }>, where: string): void => {
    expect(Number.isInteger(cond.min), `${where}: 境界门槛不是整数`).toBe(true);
    expect(cond.min, `${where}: 境界门槛越界`).toBeGreaterThanOrEqual(0);
    expect(cond.min, `${where}: 境界门槛越界`).toBeLessThanOrEqual(20);
  },
  stone: (cond: Extract<EventCond, { type: "stone" }>, where: string): void => {
    expect(Number.isInteger(cond.tierAmount), `${where}: 灵石门槛不是整数`).toBe(true);
    expect(cond.tierAmount, `${where}: 灵石门槛必须为正`).toBeGreaterThan(0);
  },
  element: (cond: Extract<EventCond, { type: "element" }>, where: string): void => {
    expect(ELEMENTS[cond.el], `${where}: 灵根 id 不在 ELEMENTS 内`).toBeTruthy();
  },
} satisfies { [K in EventCond["type"]]: (cond: never, where: string) => void };

/** 一个后果里所有负灵石效果的总花费（门槛必须够付它） */
function outcomeStoneCost(outcome: EventChoice["outcomes"][number]): number {
  return outcome.effects
    .filter((effect): effect is Extract<EventEffect, { type: "stone" }> => effect.type === "stone")
    .filter((effect) => effect.tierAmount < 0)
    .reduce((sum, effect) => sum - effect.tierAmount, 0);
}

/** 一个选项里所有负灵石效果（用来判「有门槛必须有扣款」） */
function choiceStoneCosts(choice: EventChoice): number[] {
  return choice.outcomes.flatMap((outcome) =>
    outcome.effects
      .filter(
        (effect): effect is Extract<EventEffect, { type: "stone" }> => effect.type === "stone",
      )
      .filter((effect) => effect.tierAmount < 0)
      .map((effect) => -effect.tierAmount),
  );
}

/** 后果的数值签名：权重 + 效果多重集（canonical JSON，效果按原文排序） */
function outcomeSignature(outcome: EventChoice["outcomes"][number]): string {
  const effects = outcome.effects
    .map((effect) =>
      JSON.stringify(
        Object.fromEntries(Object.entries(effect).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))),
      ),
    )
    .sort();
  return JSON.stringify({ weight: outcome.weight, effects });
}

/** 选项签名：各后果签名按权重排序后拼接 */
function choiceSignature(choice: EventChoice): string {
  return JSON.stringify(
    choice.outcomes
      .map((outcome) => ({ weight: outcome.weight, sig: outcomeSignature(outcome) }))
      .sort((a, b) => a.weight - b.weight),
  );
}

interface ChoiceRef {
  event: EventDef;
  index: number;
  choice: EventChoice;
}

const ALL_CHOICES: ChoiceRef[] = ALL_EVENTS.flatMap((event) =>
  event.choices.map((choice, index) => ({ event, index, choice })),
);

describe("EV-1 · 灵石门槛 ↔ 扣款配对，cond 取值域合法", () => {
  it("有门槛必有扣款；门槛够付每个后果的扣款总和；cond 域合法", () => {
    const offenders: string[] = [];
    let gatedChoices = 0;
    let stonesChecked = 0;
    let condChoices = 0;

    for (const { event, index, choice } of ALL_CHOICES) {
      const where = `${event.id} 选项${index}「${choice.label}」`;
      if (choice.cond) {
        condChoices += 1;
        const validator = COND_VALIDATORS[choice.cond.type] as (
          cond: EventCond,
          where: string,
        ) => void;
        validator(choice.cond, where);
      }
      if (choice.cond?.type !== "stone") continue;
      gatedChoices += 1;
      const gate = choice.cond.tierAmount;
      const costs = choiceStoneCosts(choice);
      if (costs.length === 0) {
        offenders.push(`${where}: 门槛 ${gate} 但没有任何扣款 —— F34 形状`);
        continue;
      }
      for (const [outcomeIndex, outcome] of choice.outcomes.entries()) {
        stonesChecked += 1;
        const cost = outcomeStoneCost(outcome);
        if (cost > gate) {
          offenders.push(
            `${where} 后果${outcomeIndex}: 扣款合计 ${cost} > 门槛 ${gate} —— 付不起也能选`,
          );
        }
      }
      // 至少一个后果真的收钱（全零就是「有门槛无代价」的另一种写法）
      if (choice.outcomes.every((outcome) => outcomeStoneCost(outcome) === 0)) {
        offenders.push(`${where}: 每个后果的扣款都是 0 —— 门槛没有对应代价`);
      }
    }

    expect(offenders, offenders.join(" / ")).toEqual([]);
    expect(gatedChoices, "一条灵石门槛都没扫到 —— 判据会空转").toBeGreaterThan(0);
    expect(condChoices, "一条 cond 都没扫到 —— 判据会空转").toBeGreaterThan(0);
    // 每个灵石门槛的每个后果都被逐笔核过（数据现状 7 个门槛、16 个后果）
    expect(stonesChecked, "门槛检查数太少 —— 判据会空转").toBeGreaterThan(gatedChoices);
    expect(stonesChecked, "门槛检查数太少 —— 判据会空转").toBeGreaterThan(10);
  });
});

describe("EV-2 · hint 可达：每条手写 hint 都在显示串里，或被报价行顶替", () => {
  it("197 条事件 × 5 档 tier（含 F34 形状的反向守卫）", () => {
    const offenders: string[] = [];
    let hintChecks = 0;
    let computedPriceChecks = 0;
    let swallowed = 0;

    for (const { event, index, choice } of ALL_CHOICES) {
      const where = `${event.id} 选项${index}「${choice.label}」`;
      const costs = choiceStoneCosts(choice);
      const gate = choice.cond?.type === "stone" ? choice.cond.tierAmount : 0;
      // F34 的形状：声明了灵石门槛却没有任何扣款 → hint 会被 choiceHintText 的
      // `costs.length === 0` 分支整条吞掉（只报「需备灵石」），手写 hint 永不显示。
      if (gate > 0 && costs.length === 0) swallowed += 1;

      for (const tier of TIERS) {
        const text = choiceHintText(choice, tier);
        expect(text, `${where} @${tier}: 显示串里出现 NaN`).not.toContain("NaN");
        expect(text, `${where} @${tier}: 显示串里出现 undefined`).not.toContain("undefined");
        if (choice.hint) {
          hintChecks += 1;
          if (choice.hint.includes("灵石")) {
            // 写「需要灵石」的 hint 由结算算出报价行顶替 —— 必须真的报了灵石
            if (!text.includes("灵石"))
              offenders.push(`${where} @${tier}: hint「${choice.hint}」没有被报价行顶替`);
            computedPriceChecks += 1;
          } else if (!text.includes(choice.hint)) {
            offenders.push(`${where} @${tier}: hint「${choice.hint}」没有出现在「${text}」里`);
          }
        }
        if (costs.length > 0 && !text.includes("灵石")) {
          offenders.push(`${where} @${tier}: 有扣款却没有报价行「${text}」`);
        }
      }
    }

    expect(offenders.slice(0, 10), offenders.join(" / ")).toEqual([]);
    expect(swallowed, "存在「灵石门槛 + 零扣款」的选项 —— hint 永远显示不出来").toBe(0);
    expect(hintChecks, "一条手写 hint 都没扫到 —— 判据会空转").toBeGreaterThan(50);
    expect(computedPriceChecks, "报价行一条都没核到 —— 判据会空转").toBeGreaterThan(25);
  });
});

describe("EV-3 · 门槛两侧的可用性（灵石差一石 / 境界差一境）", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    resetSaveReader();
    const player = usePlayerStore();
    player.initCharacter("测事道人", { roots: [], gradeName: "凡灵根", growthMult: 1 });
  });

  /** 把灵石余额精确设成 v（先清零再入账） */
  function setStones(v: ReturnType<typeof stoneByTier>): void {
    const resources = useResourcesStore();
    resources.spendStone(resources.spiritStone);
    resources.addStone(v);
  }

  it("灵石：差 1 石不可选且报「尚差」，恰好够可选；境界：差 1 境同理", () => {
    let checked = 0;
    for (const { event, index, choice } of ALL_CHOICES) {
      const where = `${event.id} 选项${index}`;
      if (choice.cond?.type === "stone") {
        for (const tier of TIERS) {
          const gate = choice.cond.tierAmount;
          setStones(stoneByTier(tier, gate - 1));
          expect(choiceAvailable(choice, tier), `${where} @${tier}: 差一石却可选`).toBe(false);
          const reason = choiceUnavailableReason(choice, tier);
          expect(reason, `${where} @${tier}: 置灰却无理由`).toBeTruthy();
          expect(reason, `${where} @${tier}: 理由里没有「尚差」`).toContain("尚差");
          setStones(stoneByTier(tier, gate));
          expect(choiceAvailable(choice, tier), `${where} @${tier}: 恰好够却不可选`).toBe(true);
          checked += 2;
        }
      }
      if (choice.cond?.type === "realm") {
        const player = usePlayerStore();
        const min = choice.cond.min;
        player.major = Math.max(0, min - 1);
        expect(choiceAvailable(choice, 18), `${where}: 差一境却可选`).toBe(false);
        const reason = choiceUnavailableReason(choice, 18);
        expect(reason, `${where}: 置灰却无理由`).toBeTruthy();
        expect(reason, `${where}: 理由里没有「尚差」`).toContain("尚差");
        player.major = min;
        expect(choiceAvailable(choice, 18), `${where}: 达到境界却不可选`).toBe(true);
        checked += 4;
      }
      if (choice.cond?.type === "element") {
        const player = usePlayerStore();
        const el = choice.cond.el;
        player.linggen = { roots: [], gradeName: "凡灵根", growthMult: 1 };
        expect(choiceAvailable(choice, 18), `${where}: 没有该灵根却可选`).toBe(false);
        expect(choiceUnavailableReason(choice, 18), `${where}: 置灰却无理由`).toContain(
          ELEMENTS[el].name,
        );
        player.linggen = {
          roots: [{ element: el, aptitude: 60 }],
          gradeName: "真灵根",
          growthMult: 1.4,
        };
        expect(choiceAvailable(choice, 18), `${where}: 有该灵根却不可选`).toBe(true);
        checked += 4;
      }
    }
    expect(checked, "门槛两侧检查数太少 —— 判据会空转").toBeGreaterThan(60);
  });
});

describe("EV-4 · 选项与后果的差异性（含 19 条机缘）", () => {
  it("同一事件内任意两个选项签名不同；同一选项内任意两个后果签名不同", () => {
    const offenders: string[] = [];
    let eventsChecked = 0;
    let choicePairs = 0;
    let outcomePairs = 0;

    for (const event of ALL_EVENTS) {
      eventsChecked += 1;
      for (let i = 0; i < event.choices.length; i += 1) {
        for (let j = i + 1; j < event.choices.length; j += 1) {
          choicePairs += 1;
          if (choiceSignature(event.choices[i]!) === choiceSignature(event.choices[j]!)) {
            offenders.push(
              `${event.id}:「${event.choices[i]!.label}」与「${event.choices[j]!.label}」效果完全相同`,
            );
          }
        }
        const outcomes = event.choices[i]!.outcomes;
        for (let a = 0; a < outcomes.length; a += 1) {
          for (let b = a + 1; b < outcomes.length; b += 1) {
            outcomePairs += 1;
            if (outcomeSignature(outcomes[a]!) === outcomeSignature(outcomes[b]!)) {
              offenders.push(
                `${event.id} 选项${i}: 后果「${outcomes[a]!.text.slice(0, 16)}…」与` +
                  `「${outcomes[b]!.text.slice(0, 16)}…」的效果与权重完全相同`,
              );
            }
          }
        }
      }
    }

    expect(offenders.slice(0, 10), offenders.join(" / ")).toEqual([]);
    expect(eventsChecked, "事件条数不是 197 —— 数据域变了请同步本判据").toBe(
      EVENTS.length + FORTUNE_EVENTS.length,
    );
    expect(eventsChecked, "扫到的事件太少 —— 判据会空转").toBeGreaterThan(190);
    expect(choicePairs, "选项对太少 —— 判据会空转").toBeGreaterThan(200);
    expect(outcomePairs, "后果对太少 —— 判据会空转").toBeGreaterThan(300);
  });
});
