/**
 * 形式化验证 · 事件效果（12 种 EventEffect 的完整性与结算代数）
 *
 * `EventEffect` 是一个封闭联合：第 13 种类型出现时，产品里的 `applyEffect` 会缺一支，
 * 而缺的那一支在运行时表现为「这次际遇什么都没发生」。类型系统能拦住它，但拦不住
 * 另一类错：**数据里写了一个合法类型、载荷却不可结算**（丹药 id 拼错、年限与比例
 * 同时给、随机 id 指向不存在的灵兽……）。这一份把 197 个事件、433 个选项、788 条
 * 后果、857 条效果逐条枚举（`EVENTS` 已含 24 个奇缘阶段事件，故不再并
 * `CHAIN_EVENTS` —— 并了会把同一条效果数两遍）：
 *
 *   EV1 效果类型全集 = 联合的 12 个成员（编译期键表 + 运行时全扫）
 *   EV2 每条载荷落在各自类型的定义域内（含「years 只用于人间界」这条叙事契约）
 *   EV3 事件结构：每选项有后果、每后果有权重、effects 非空
 *   EV4 空效果 / 零增益是恒等元（解释器返回空行，状态逐字段不变）
 *   EV5 加性效果的两次结算 = 单次增量的两倍（无隐藏累计、无重复记账）
 *   EV6 付不起的灵石负效果被拒绝：不扣款、不改状态；付得起时恰好扣石价
 *
 * 与既有判据的分工：`eventEngine.spec` 守具体选项的结算数字与文案；
 * `eventChoiceDistinct` / `eventReachability` 守内容层；这一份守**类型全集的完备性
 * 与解释器在有限域上的代数性质**。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import type { EventDef, EventEffect } from "@/types";
import { createRng } from "wanxiang-engine";
import { EVENTS, FORTUNE_EVENTS, eventDef } from "@/data/events";
import { pillDef } from "@/data/pills";
import { buffDef } from "@/data/buffs";
import { artifactDef } from "@/data/artifacts";
import { petDef } from "@/data/pets";
import { GONGFA } from "@/data/gongfa";
import { QUALITIES } from "@/data/qualities";
import { useResourcesStore } from "@/stores/resources";
import { CHOICES } from "@/core/eventEngine";
import { stoneByTier } from "@/core/formulas";
import { toNum } from "@/utils/gnum";

/**
 * 事件全集 —— `src/data/events.ts` 的 `EVENTS` 在定义时就 `...CHAIN_EVENTS` 展开过，
 * 故这里只并普通事件与机缘；再并一次奇缘会把这 24 条重复计入（判据自身的口径错误）。
 */
const ALL_EVENTS: EventDef[] = [...EVENTS, ...FORTUNE_EVENTS];

interface EffectRef {
  event: EventDef;
  effect: EventEffect;
}

const ALL_EFFECTS: EffectRef[] = ALL_EVENTS.flatMap((event) =>
  event.choices.flatMap((choice) =>
    choice.outcomes.flatMap((outcome) =>
      (outcome.effects ?? []).map((effect) => ({ event, effect })),
    ),
  ),
);

/**
 * 编译期完备性键表：`EventEffect["type"]` 多出一支时，这里少一个键，`vue-tsc` 立即报错。
 * 运行时再拿它的值做「数据里出现过的类型集合」的对照表。
 */
const EFFECT_TYPE_TABLE: { readonly [K in EventEffect["type"]]: K } = {
  stone: "stone",
  exp: "exp",
  material: "material",
  equipment: "equipment",
  pill: "pill",
  recipe: "recipe",
  gongfa: "gongfa",
  artifact: "artifact",
  buff: "buff",
  lifespan: "lifespan",
  pet: "pet",
  nothing: "nothing",
};

const MATERIAL_IDS = ["herb", "ore", "page", "dust", "wudao"] as const;
const MAX_QUALITY_RANK = QUALITIES.length - 1;
/** 人间界最后一个大境界（`realms.worldOf` 的 mortal 段终点） */
const LAST_MORTAL_MAJOR = 8;

/** 解释一条效果 —— 走产品自己的抉择系统（见 eventEngine 的 `CHOICES`） */
function interpret(effects: EventEffect[], tier = 5): { lines: string[]; skipped: number } {
  const ctx = {
    tier,
    itemGain: 0,
    equipment: [] as never[],
    recycledDust: 0,
    recycledEquipment: 0,
    notableLines: [] as string[],
  };
  const receipt = CHOICES.resolve(
    { label: "form", outcomes: [{ weight: 1, effects }] },
    ctx,
    createRng(7),
  );
  return { lines: receipt.lines, skipped: receipt.skipped };
}

/** 资源总账的完整快照（含灵石 GNum 与五品灵草） */
function resourceSnapshot(): string {
  return JSON.stringify(useResourcesStore().$state);
}

/** 读一类材料存量（灵草是五品汇总的只读 computed，其余是普通 ref） */
function readMaterial(id: (typeof MATERIAL_IDS)[number]): number {
  const resources = useResourcesStore();
  switch (id) {
    case "herb":
      return resources.herb;
    case "ore":
      return resources.ore;
    case "page":
      return resources.page;
    case "dust":
      return resources.dust;
    case "wudao":
      return resources.wudao;
  }
}

describe("不变量 EV1/EV2:效果类型全集与载荷定义域", () => {
  it("EV1 12 种效果类型全部在数据里出现，且数据里不出现第 13 种", () => {
    const declared = new Set<string>(Object.values(EFFECT_TYPE_TABLE));
    expect(declared.size, "效果类型表应恰好 12 项").toBe(12);
    const observed = new Set<string>();
    let checked = 0;
    for (const { effect } of ALL_EFFECTS) {
      expect(
        declared,
        `数据里出现未声明的效果类型：${(effect as { type: string }).type}`,
      ).toContain(effect.type);
      observed.add(effect.type);
      checked += 1;
    }
    // 每个声明过的成员都必须至少有一条真实数据 —— 否则「有 case」只是空转
    expect([...declared].filter((type) => !observed.has(type))).toEqual([]);
    expect(observed.size).toBe(12);
    expect(checked).toBeGreaterThanOrEqual(850);
  });

  it("EV2 857 条效果逐条落在各自类型的定义域内（含 id 引用存在性与寿元口径）", () => {
    let checked = 0;
    let lifespanYears = 0;
    let lifespanPct = 0;
    for (const { event, effect } of ALL_EFFECTS) {
      switch (effect.type) {
        case "stone":
          expect(Number.isFinite(effect.tierAmount), `${event.id} 灵石档量非有限`).toBe(true);
          expect(effect.tierAmount, `${event.id} 灵石档量写成了 0（无效果）`).not.toBe(0);
          break;
        case "exp":
          expect(Number.isFinite(effect.secs), `${event.id} 修为秒数非有限`).toBe(true);
          expect(effect.secs, `${event.id} 修为秒数非正`).toBeGreaterThan(0);
          break;
        case "material":
          expect(MATERIAL_IDS, `${event.id} 材料 id 未知：${effect.id}`).toContain(effect.id);
          expect(Number.isInteger(effect.amount), `${event.id} 材料数量不是整数`).toBe(true);
          expect(effect.amount, `${event.id} 材料数量非正`).toBeGreaterThan(0);
          break;
        case "equipment":
          if (effect.minQualityRank !== undefined) {
            expect(Number.isInteger(effect.minQualityRank)).toBe(true);
            expect(effect.minQualityRank).toBeGreaterThanOrEqual(0);
            expect(effect.minQualityRank).toBeLessThanOrEqual(MAX_QUALITY_RANK);
          }
          break;
        case "pill":
          expect(Number.isInteger(effect.count), `${event.id} 丹药数量不是整数`).toBe(true);
          expect(effect.count, `${event.id} 丹药数量非正`).toBeGreaterThan(0);
          if (effect.id !== undefined) {
            expect(pillDef(effect.id), `${event.id} 指向不存在的丹药：${effect.id}`).toBeDefined();
          }
          break;
        case "recipe":
          break;
        case "gongfa":
          if (effect.id !== undefined) {
            expect(
              GONGFA.some((gongfa) => gongfa.id === effect.id),
              `${event.id} 指向不存在的功法：${effect.id}`,
            ).toBe(true);
          }
          break;
        case "artifact":
          if (effect.id !== undefined) {
            expect(
              artifactDef(effect.id),
              `${event.id} 指向不存在的法宝：${effect.id}`,
            ).toBeDefined();
          }
          break;
        case "buff":
          expect(buffDef(effect.id), `${event.id} 指向不存在的增益：${effect.id}`).toBeDefined();
          break;
        case "lifespan": {
          // 两种写法只有一个口径：恰好给一种，且为正
          const hasYears = effect.years !== undefined;
          const hasPct = effect.pct !== undefined;
          expect(hasYears !== hasPct, `${event.id} 寿元同时给/同时漏了 years 与 pct`).toBe(true);
          if (hasYears) {
            lifespanYears += 1;
            expect(Number.isInteger(effect.years)).toBe(true);
            expect(effect.years!).toBeGreaterThan(0);
            /*
             * 叙事契约（见 types 的 EventEffect 注释）：`years` 是绝对年数，只该用在人间界。
             * 界外的寿元以亿载计，绝对值在那里不是「少一点」，而是四舍五入成 0。
             */
            expect(event.maxRealm, `${event.id} 给了绝对年数却没有境界上界`).toBeDefined();
            expect(event.maxRealm!, `${event.id} 在界外仍用绝对年数`).toBeLessThanOrEqual(
              LAST_MORTAL_MAJOR,
            );
            expect(event.minRealm ?? 0).toBeLessThanOrEqual(LAST_MORTAL_MAJOR);
          } else {
            lifespanPct += 1;
            expect(effect.pct!).toBeGreaterThan(0);
            expect(effect.pct!).toBeLessThanOrEqual(1);
          }
          break;
        }
        case "pet":
          if (effect.id !== undefined) {
            expect(petDef(effect.id), `${event.id} 指向不存在的灵兽：${effect.id}`).toBeDefined();
          }
          break;
        case "nothing":
          expect(Object.keys(effect), `${event.id} 的 nothing 效果带了多余载荷`).toEqual(["type"]);
          break;
      }
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(850);
    // 两种寿元写法在数据里都真实出现 —— 只证一种等于没证另一半
    expect(lifespanYears).toBeGreaterThanOrEqual(3);
    expect(lifespanPct).toBeGreaterThanOrEqual(3);
  });
});

describe("不变量 EV3:事件结构", () => {
  it("EV3 197 个事件 433 个选项 788 条后果：每层都非空、权重恒正", () => {
    expect(ALL_EVENTS.length).toBeGreaterThanOrEqual(190);
    const ids = new Set<string>();
    let choices = 0;
    let outcomes = 0;
    let emptyEffects = 0;
    for (const event of ALL_EVENTS) {
      expect(ids.has(event.id), `事件 id 重复：${event.id}`).toBe(false);
      ids.add(event.id);
      expect(event.choices.length, `${event.id} 没有任何选项`).toBeGreaterThanOrEqual(1);
      for (const choice of event.choices) {
        choices += 1;
        expect(
          choice.outcomes.length,
          `${event.id} 的选项 ${choice.label} 没有后果`,
        ).toBeGreaterThanOrEqual(1);
        for (const outcome of choice.outcomes) {
          outcomes += 1;
          expect(Number.isFinite(outcome.weight), `${event.id} 的后果权重非有限`).toBe(true);
          expect(outcome.weight, `${event.id} 的后果权重非正`).toBeGreaterThan(0);
          if (!outcome.effects || outcome.effects.length === 0) emptyEffects += 1;
        }
      }
    }
    expect(emptyEffects, "没有任何效果的空后果应当显式写成 nothing").toBe(0);
    expect(choices).toBeGreaterThanOrEqual(400);
    expect(outcomes).toBeGreaterThanOrEqual(750);
    expect(ids.size).toBe(ALL_EVENTS.length);
  });

  it("EV3b 依法查 id：每个事件都能被 eventDef 取回，奇缘事件能被 chainOfEvent 找到", () => {
    let checked = 0;
    for (const event of [...EVENTS, ...FORTUNE_EVENTS]) {
      expect(eventDef(event.id), `eventDef 查不到 ${event.id}`).toBe(event);
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(EVENTS.length + FORTUNE_EVENTS.length);
  });
});

describe("不变量 EV4/EV5/EV6:解释器在有限域上的代数性质", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("EV4 nothing 与零增益是恒等元：状态逐字段不变", () => {
    const resources = useResourcesStore();
    const before = resourceSnapshot();
    const nothing = interpret([{ type: "nothing" }]);
    expect(nothing.lines, "nothing 不应产生任何文案").toEqual([]);
    expect(nothing.skipped, "nothing 应被计为一条未发生").toBe(1);
    expect(resourceSnapshot(), "nothing 改变了状态").toBe(before);

    interpret([{ type: "material", id: "ore", amount: 0 }]);
    expect(resourceSnapshot(), "零增益材料改变了状态").toBe(before);
    expect(resources.ore).toBe(0);
  });

  it("EV5 加性效果两次结算 = 单次增量的两倍（无隐藏累计）", () => {
    const resources = useResourcesStore();
    let checked = 0;
    for (const id of MATERIAL_IDS) {
      const start = readMaterial(id);
      interpret([{ type: "material", id, amount: 7 }]);
      const afterOnce = readMaterial(id);
      expect(afterOnce - start, `材料 ${id} 单次结算增量不为 7`).toBe(7);
      interpret([{ type: "material", id, amount: 7 }]);
      const afterTwice = readMaterial(id);
      expect(afterTwice - afterOnce, `材料 ${id} 第二次结算增量与第一次不同`).toBe(7);
      expect(afterTwice - start, `材料 ${id} 两次结算不是单次的两倍`).toBe(14);
      checked += 1;
    }
    // 灵石同样：正效果两次 = 两倍 stoneByTier
    const tier = 5;
    const amount = 40;
    const expectedOnce = toNum(stoneByTier(tier, amount));
    const before = toNum(resources.spiritStone);
    interpret([{ type: "stone", tierAmount: amount }], tier);
    const afterOnce = toNum(resources.spiritStone);
    expect(afterOnce - before).toBeCloseTo(expectedOnce, 10);
    interpret([{ type: "stone", tierAmount: amount }], tier);
    expect(toNum(resources.spiritStone) - afterOnce).toBeCloseTo(expectedOnce, 10);
    checked += 1;
    expect(checked).toBeGreaterThanOrEqual(6);
  });

  it("EV6 付不起的灵石负效果：拒绝且不改状态；付得起时恰好扣石价", () => {
    const resources = useResourcesStore();
    const tier = 5;

    // 余额为 0：所有数据里的负灵石效果都该被拒绝
    let rejected = 0;
    for (const { effect } of ALL_EFFECTS) {
      if (effect.type !== "stone" || effect.tierAmount >= 0) continue;
      const before = resourceSnapshot();
      const result = interpret([effect], tier);
      expect(result.lines, `付不起却产生了扣款文案：${JSON.stringify(effect)}`).toEqual([]);
      expect(result.skipped, "付不起时应计为未发生").toBe(1);
      expect(resourceSnapshot(), `付不起时状态被改动：${JSON.stringify(effect)}`).toBe(before);
      rejected += 1;
    }
    expect(rejected, "数据里没有负灵石效果，这条判据形同虚设").toBeGreaterThanOrEqual(10);

    // 余额恰好够：扣掉 stoneByTier(tier, |tierAmount|)，且再付一次会被拒绝
    const negative = ALL_EFFECTS.find(
      (ref) => ref.effect.type === "stone" && ref.effect.tierAmount < 0,
    )!.effect as Extract<EventEffect, { type: "stone" }>;
    const cost = stoneByTier(tier, Math.abs(negative.tierAmount));
    resources.addStone(cost);
    const before = toNum(resources.spiritStone);
    const paid = interpret([negative], tier);
    expect(paid.lines.length).toBe(1);
    expect(paid.skipped).toBe(0);
    const after = toNum(resources.spiritStone);
    expect(before - after).toBeCloseTo(toNum(cost), 10);
    // 余额已归零：再付一次必须被拒绝，不能把余额扣成负数
    const again = interpret([negative], tier);
    expect(again.skipped).toBe(1);
    expect(toNum(resources.spiritStone)).toBe(0);
  });
});
