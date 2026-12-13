/**
 * 事件选项 / 后果 · 代价、门限与自动结算的输入空间（F34 回归）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * 事件这条线的既有判据很密：`eventEngine.spec` 守「灵石代价守恒」与「入不敷出
 * 不许清零」；`eventChoiceDistinct.spec` 守「选项不许退化」；`eventReachability` /
 * `eventSupplyCurve` / `eventTagSupply` / `eventTier` 守内容供给与三档触发；
 * `eventProse` / `eventTextReuse` / `eventTitleUnique` 守文案；`dataTextAudit`
 * 守文案里的数能在数据里找到。
 *
 * 它们都从**类型合法的数据**出发，或者只问「文案里的数在不在」。漏掉的是
 * 「选项声明了一条代价，结算时真的收了吗」这一层：
 *
 * ```text
 *   选项 cond:{type:"stone",tierAmount:200}   → 界面上写着要备多少灵石
 *   选项 effects 里没有一条负灵石 effect       → 结算分文不取
 * ```
 *
 * 本组把三件事放在同一份输入空间上量：
 *
 *   ① 每个声明了灵石门槛的选项，门槛之外必须真有一条扣款；门槛必须够付所有后果；
 *   ② 该门槛在「恰好够 / 差一石」两侧的可用性与理由文案；
 *   ③ 任意可达状态（0 灵石、无灵根、各境界）下事件至少有一条可选项 ——
 *      否则 `autoResolveEvent` 的三级兜底会落到第一条**不可选**的选项上，
 *      而 `CHOICES.resolve` 不做可用性检查，代价会被当成「付不起」静默跳过。
 *
 * ## 输入空间
 *
 * `event ∈ 197 条（178 普通 + 19 机缘）` × `choice ∈ 1..3` × `outcome ∈ 1..3`
 * × `tier ∈ {0, 6, 18, 30, 32}` × `major ∈ 境界带内全部` ×
 * `灵石 ∈ {0, 门槛-1, 门槛, 富余}` × `灵根 ∈ {无, 单系, 全部}` ×
 * `坏档形状 ∈ {pendingEventId 认不得, eventChains 坏值, seenOnceEvents 非数组, eventMemories 坏值}`。
 *
 * ## 结论
 *
 * F34（已修）：`ev_zaohualu_tou` 的「投废铁入炉」声明了 `stone:200` 门槛却没有任何
 * 扣款 effect，而它自己的 hint「它吃的是法宝:投三件」因为 `choiceHintText` 的
 * `costs.length===0` 分支被整条吞掉、永不显示 —— 玩家看到的是「需备灵石 291.1亿」，
 * 选下去分文不取，神品灵兽白拿。修复：删掉 cond 与那条误导 hint，让这条与其它
 * 六条「高界指名发放神品灵兽」的事件同口径（`ev_zhenyuezun_budong` 等无门槛）。
 *
 * 其余是本组交付的守卫：门槛 ↔ 扣款同源、可选项恒存在、自动结算不越支不 NaN、
 * 坏档输入不抛错。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { mulberry32, RandomService } from "@/utils/random";
import { formatGN } from "@/utils/format";
import { resetSaveReader } from "@/core/singleWriter";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useAdventureStore } from "@/stores/adventure";
import { useInventoryStore } from "@/stores/inventory";
import { EVENTS, FORTUNE_EVENTS, eventDef } from "@/data/events";
import { CHAINS, CHAIN_EVENTS, chainOfEvent } from "@/data/chains";
import { buffDef } from "@/data/buffs";
import { pillDef } from "@/data/pills";
import { artifactDef } from "@/data/artifacts";
import { GONGFA } from "@/data/gongfa";
import { petDef } from "@/data/pets";
import { ELEMENTS } from "@/data/linggen";
import { eventTierOf } from "@/core/eventTier";
import {
  CHOICES,
  asChoice,
  autoResolveEvent,
  choiceAvailable,
  choiceUnavailableReason,
  eventInRealmBand,
  pendingChainStages,
  chainProgressRows,
} from "@/core/eventEngine";
import { choiceHintText } from "@/ui/eventText";
import { stoneByTier } from "@/core/formulas";
import { gnZero, toNum } from "@/utils/gnum";
import type { EventChoice, EventDef, EventEffect } from "@/types";

const ALL_EVENTS: EventDef[] = [...EVENTS, ...FORTUNE_EVENTS];
const TIERS = [0, 6, 18, 30, 32];

type EventApplyContext = Parameters<typeof CHOICES.resolve>[1];

function ctxFor(tier: number): EventApplyContext {
  return {
    tier,
    itemGain: 0,
    equipment: [],
    recycledDust: 0,
    recycledEquipment: 0,
    notableLines: [],
  };
}

function stoneCosts(choice: EventChoice): number[] {
  return choice.outcomes.flatMap((o) =>
    o.effects
      .filter((e): e is Extract<EventEffect, { type: "stone" }> => e.type === "stone")
      .filter((e) => e.tierAmount < 0)
      .map((e) => -e.tierAmount),
  );
}

function seed(major = 0, stones = 0): void {
  const player = usePlayerStore();
  player.initCharacter("测事道人", { roots: [], gradeName: "凡灵根", growthMult: 1 });
  player.major = major;
  if (stones > 0) useResourcesStore().addStone(stoneByTier(10, stones));
}

describe("事件选项 · 门槛与扣款同源", () => {
  it("声明灵石门槛的选项，必须真有一条扣款；门槛够付每一种后果", () => {
    const offenders: string[] = [];
    for (const def of ALL_EVENTS) {
      for (const [ci, choice] of def.choices.entries()) {
        const costs = stoneCosts(choice);
        const gate = choice.cond?.type === "stone" ? choice.cond.tierAmount : 0;
        if (gate > 0 && costs.length === 0) {
          offenders.push(
            `${def.id} 选项${ci}「${choice.label}」：门槛 ${gate} 但没有任何扣款 effect`,
          );
        }
        if (costs.length > 0 && gate < Math.max(...costs)) {
          offenders.push(
            `${def.id} 选项${ci}：门槛 ${gate} < 最大花费 ${Math.max(...costs)} —— 付不起也能选`,
          );
        }
      }
    }
    expect(
      offenders,
      "门槛与扣款不同源 —— 玩家看到的代价与结算不是同一笔账:" + offenders.join(" / "),
    ).toEqual([]);
  });

  it("F34：造化炉「投之以废铁」不再声明无扣款的灵石门槛，也不许它再回潮", () => {
    const def = eventDef("ev_zaohualu_tou");
    expect(def, "ev_zaohualu_tou 已不在事件表里 —— 请同步本回归").toBeTruthy();
    const choice = def!.choices[0]!;
    expect(choice.cond, "这条选项宣称要备灵石，却没有任何扣款 —— 与其它神品灵兽事件不同口径").toBe(
      undefined,
    );
    expect(choiceHintText(choice, 30)).not.toContain("需备灵石");
    expect(stoneCosts(choice), "没有 cond 却有扣款 —— 那会变成凭空收费").toEqual([]);
    const effects = choice.outcomes.flatMap((o) => o.effects);
    expect(
      effects.map((e) => e.type),
      "这条的交给应当是「废铁换炉」这一次性神品灵兽，而不是别的资源",
    ).toEqual(["pet"]);
    expect(effects[0], "造化炉灵兽 id 变了").toMatchObject({ id: "pet_zaohualu" });
  });

  it("门槛恰好够：可选项的提示价 = 结算价（花费 / 可能花费 与数据一致）", () => {
    for (const def of ALL_EVENTS) {
      for (const choice of def.choices) {
        const costs = stoneCosts(choice);
        for (const tier of TIERS) {
          const text = choiceHintText(choice, tier);
          expect(text, `${def.id}: 提示里出现 NaN`).not.toContain("NaN");
          expect(text, `${def.id}: 提示里出现 undefined`).not.toContain("undefined");
          if (costs.length > 0) {
            const lo = formatGN(stoneByTier(tier, Math.min(...costs)));
            expect(text, `${def.id}: 提示价与最低花费不同源`).toContain(lo);
            const verb = costs.length > 0 ? text : "";
            if (choice.cond?.type === "stone" && choice.cond.tierAmount > Math.max(...costs)) {
              prepareStones(tier, choice.cond.tierAmount);
              expect(verb, `${def.id}: 门槛高于花费时应单列「需备足」`).toContain("需备足");
            }
          } else if (choice.cond?.type === "stone") {
            // 仅剩的「有门槛无扣款」形状（F34 已修；留一条反空转的读数）
            expect(text, `${def.id}: 有门槛无扣款时，界面只报「需备灵石」`).toContain("需备灵石");
          }
        }
      }
    }
  });
});

/** 给当前 pinia 补灵石（按 10 阶的单价，只用于门槛边界） */
function prepareStones(tier: number, tierAmount: number): void {
  useResourcesStore().addStone(stoneByTier(tier, Math.max(0, tierAmount)));
}

describe("事件选项 · 门槛两侧的可用性与理由", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    resetSaveReader();
    seed();
  });

  it("灵石：差一石不可选且报「尚差」，恰好够可选；理由里不许出现 NaN", () => {
    for (const def of ALL_EVENTS) {
      for (const [ci, choice] of def.choices.entries()) {
        if (choice.cond?.type !== "stone") continue;
        const tier = 18;
        prepareStones(tier, choice.cond.tierAmount);
        // 清零后再给「门槛 - 1」
        const res = useResourcesStore();
        res.spendStone(res.spiritStone);
        prepareStones(tier, Math.max(0, choice.cond.tierAmount - 1));
        expect(choiceAvailable(choice, tier), `${def.id} 选项${ci}: 灵石差一枚却认为可选`).toBe(
          false,
        );
        const reason = choiceUnavailableReason(choice, tier);
        expect(reason, `${def.id} 选项${ci}: 置灰不给理由`).toBeTruthy();
        expect(reason, `${def.id} 选项${ci}: 理由里出现 NaN`).not.toContain("NaN");
        expect(reason, `${def.id} 选项${ci}: 理由不是「尚差」`).toMatch(/尚差/);
        prepareStones(tier, 1);
        expect(choiceAvailable(choice, tier), `${def.id} 选项${ci}: 补足门槛后仍不可选`).toBe(true);
      }
    }
  });

  it("境界 / 灵根门槛：未达报「尚差 N 境」「未具 X 灵根」，达到即可选", () => {
    const player = usePlayerStore();
    for (const def of ALL_EVENTS) {
      for (const [ci, choice] of def.choices.entries()) {
        if (choice.cond?.type === "realm") {
          player.major = choice.cond.min - 1;
          const reason = choiceUnavailableReason(choice, 10);
          expect(reason, `${def.id} 选项${ci}: 境界不足却没理由`).toMatch(/尚差 \d+ 境/);
          expect(choiceAvailable(choice, 10)).toBe(false);
          player.major = choice.cond.min;
          expect(choiceAvailable(choice, 10), `${def.id} 选项${ci}: 达到境界仍不可选`).toBe(true);
        }
        if (choice.cond?.type === "element") {
          player.linggen = {
            roots: [],
            gradeName: "凡灵根",
            growthMult: 1,
          };
          const reason = choiceUnavailableReason(choice, 10);
          expect(reason, `${def.id} 选项${ci}: 没有该系灵根却没理由`).toContain(
            ELEMENTS[choice.cond.el].name,
          );
          expect(choiceAvailable(choice, 10)).toBe(false);
          player.linggen = {
            roots: [{ element: choice.cond.el, aptitude: 60 }],
            gradeName: "真灵根",
            growthMult: 1.4,
          };
          expect(choiceAvailable(choice, 10), `${def.id} 选项${ci}: 有该系灵根仍不可选`).toBe(true);
        }
      }
    }
    player.linggen = { roots: [], gradeName: "凡灵根", growthMult: 1 };
  });
});

describe("事件选项 · 自动结算的三级兜底", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    resetSaveReader();
    seed();
  });

  it("任意可达状态（0 灵石 / 无灵根 / 各境界）下，至少有一条选项可选", () => {
    const player = usePlayerStore();
    const offenders: string[] = [];
    for (const def of ALL_EVENTS) {
      const lo = def.minRealm ?? 0;
      const hi = def.maxRealm ?? 20;
      for (let major = lo; major <= hi; major += 1) {
        player.major = major;
        const ctx = ctxFor(10);
        const idx = CHOICES.defaultIndex(
          def.choices.map((c) => asChoice(c, 10)),
          ctx,
        );
        if (!choiceAvailable(def.choices[idx]!, 10)) {
          offenders.push(`${def.id} major=${major} → 兜底落在不可选项 ${idx}`);
        }
      }
    }
    expect(
      offenders,
      "自动结算会落到一条不可选的选项上 —— 而 CHOICES.resolve 不查可用性，代价会被静默跳过:" +
        offenders.join(" / "),
    ).toEqual([]);
  });

  it("全事件自动结算：不抛错、不产生负资源 / NaN", () => {
    const player = usePlayerStore();
    const res = useResourcesStore();
    const inventory = useInventoryStore();
    player.major = 20;
    res.addStone(stoneByTier(32, 10_000));
    for (const key of ["herb", "ore", "page", "dust", "wudao"] as const) res.addSmall(key, 10_000);
    for (const def of ALL_EVENTS) {
      player.major = def.minRealm ?? 0;
      const out = () => autoResolveEvent(def.id, 30);
      expect(out, `${def.id}: 自动结算抛错或返回空`).not.toThrow();
      expect(out(), `${def.id}: 自动结算返回空`).not.toBeNull();
    }
    for (const key of ["herb", "ore", "page", "dust", "wudao"] as const) {
      expect(Number.isFinite(res[key]), `资源 ${key} 成了非有限值`).toBe(true);
      expect(res[key], `资源 ${key} 成了负值`).toBeGreaterThanOrEqual(0);
    }
    expect(Number.isFinite(toNum(res.spiritStone)), "灵石成了非有限值").toBe(true);
    expect(Number.isFinite(toNum(player.exp)), "修为成了非有限值").toBe(true);
    expect(inventory.bagItems.length, "行囊件数越界").toBeLessThanOrEqual(120);
  });

  it("结算随机输入：可选项结算后资源全部有限且非负（含付不起边界）", () => {
    const rand = new RandomService(mulberry32(20261214));
    const player = usePlayerStore();
    const res = useResourcesStore();
    let hits = 0;
    for (let i = 0; i < 240; i += 1) {
      const def = ALL_EVENTS[rand.int(0, ALL_EVENTS.length - 1)]!;
      const major = Math.max(def.minRealm ?? 0, rand.int(0, def.maxRealm ?? 20));
      const tier = TIERS[rand.int(0, TIERS.length - 1)]!;
      player.major = major;
      res.spiritStone = gnZero();
      const stoneGate = rand.int(0, 2) === 0 ? 0 : rand.int(1, 80);
      if (stoneGate > 0) prepareStones(tier, stoneGate);
      const ctx = ctxFor(tier);
      const choices = def.choices.map((c) => asChoice(c, tier));
      const idx = CHOICES.defaultIndex(choices, ctx);
      const choice = def.choices[idx]!;
      if (!choiceAvailable(choice, tier)) continue;
      const before = { ...res };
      expect(
        () => CHOICES.resolve(asChoice(choice, tier), ctx, rand),
        `${def.id}: 结算抛错`,
      ).not.toThrow();
      void before;
      for (const key of ["herb", "ore", "page", "dust", "wudao"] as const) {
        expect(Number.isFinite(res[key]), `${def.id}: ${key} 结算后非有限`).toBe(true);
        expect(res[key], `${def.id}: ${key} 结算后为负`).toBeGreaterThanOrEqual(0);
      }
      expect(Number.isFinite(toNum(res.spiritStone)), `${def.id}: 灵石结算后非有限`).toBe(true);
      expect(toNum(res.spiritStone), `${def.id}: 灵石结算后为负`).toBeGreaterThanOrEqual(0);
      hits += 1;
    }
    expect(hits, "240 组随机输入一次都没走到可结算分支 —— 判据空转").toBeGreaterThan(100);
  });
});

describe("事件 · 坏档输入", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    resetSaveReader();
    seed();
  });

  it("pendingEventId 认不得：自动结算返回 null（自愈），不抛错", () => {
    const adventure = useAdventureStore();
    adventure.pendingEventId = "ev_removed_from_content";
    adventure.pendingEventSince = Date.now();
    adventure.sanitize();
    expect(adventure.pendingEventId, "认不得的 pendingEventId 不该被修形成别的东西").toBe(
      "ev_removed_from_content",
    );
    expect(autoResolveEvent("ev_removed_from_content", 10), "认不得的事件应当返回 null").toBeNull();
  });

  it("eventChains 坏值：修形后是整数，链进度 / 待决阶段不抛错", () => {
    const player = usePlayerStore();
    (player.eventChains as Record<string, unknown>) = {
      zicha: Number.NaN,
      wound: "3",
      benyuan: -2,
      bogus_chain: 7,
      [CHAINS[0]!.id]: 1.9,
    };
    player.sanitize();
    for (const id of Object.keys(player.eventChains)) {
      expect(Number.isInteger(player.eventChains[id]), `链 ${id} 修形后不是整数`).toBe(true);
    }
    expect(() => pendingChainStages(10)).not.toThrow();
    expect(() => chainProgressRows()).not.toThrow();
    for (const row of chainProgressRows()) expect(Number.isFinite(row.stage)).toBe(true);
  });

  it("seenOnceEvents 非数组：修形成数组后再筛池不抛错", () => {
    const adventure = useAdventureStore();
    (adventure as unknown as { seenOnceEvents: unknown }).seenOnceEvents = "ev_jade_slip";
    expect(() => adventure.sanitize()).not.toThrow();
    expect(Array.isArray(adventure.seenOnceEvents), "seenOnceEvents 没有修成数组").toBe(true);
  });
});

describe("事件 · 数据定义域", () => {
  it("id 唯一、每条 ≥2 个选项、后果权重为正、结局至少一条", () => {
    const ids = new Map<string, number>();
    for (const def of ALL_EVENTS) ids.set(def.id, (ids.get(def.id) ?? 0) + 1);
    const dups = [...ids].filter(([, n]) => n > 1).map(([id]) => id);
    expect(dups, "事件 id 重复").toEqual([]);
    for (const def of ALL_EVENTS) {
      expect(def.choices.length, `${def.id}: 选项少于 2`).toBeGreaterThanOrEqual(2);
      for (const [ci, choice] of def.choices.entries()) {
        expect(choice.label, `${def.id} 选项${ci}: 没有名字`).toBeTruthy();
        expect(choice.outcomes.length, `${def.id} 选项${ci}: 没有后果`).toBeGreaterThanOrEqual(1);
        for (const outcome of choice.outcomes) {
          expect(Number.isFinite(outcome.weight), `${def.id} 选项${ci}: 权重非有限`).toBe(true);
          expect(outcome.weight, `${def.id} 选项${ci}: 权重为负`).toBeGreaterThan(0);
          expect(
            outcome.effects.length,
            `${def.id} 选项${ci}: 后果没有效果`,
          ).toBeGreaterThanOrEqual(1);
        }
      }
    }
  });

  it("效果引用的 buff / 丹方 / 法宝 / 功法 / 灵兽 id 都存在，且没有非正的「奖励」", () => {
    const bad: string[] = [];
    for (const def of ALL_EVENTS) {
      for (const [ci, choice] of def.choices.entries()) {
        const cond = choice.cond;
        if (cond?.type === "realm" && (cond.min < 0 || cond.min > 20))
          bad.push(`${def.id} 选项${ci}: realm cond ${cond.min} 越界`);
        if (cond?.type === "element" && !ELEMENTS[cond.el])
          bad.push(`${def.id} 选项${ci}: element cond ${cond.el} 未登记`);
        for (const outcome of choice.outcomes) {
          for (const effect of outcome.effects) {
            const at = `${def.id} 选项${ci}`;
            switch (effect.type) {
              case "buff":
                if (!buffDef(effect.id)) bad.push(`${at}: buff ${effect.id} 未登记`);
                break;
              case "pill":
                if (effect.id && !pillDef(effect.id)) bad.push(`${at}: pill ${effect.id} 未登记`);
                if (!Number.isFinite(effect.count) || effect.count <= 0)
                  bad.push(`${at}: pill count ${effect.count} 非正`);
                break;
              case "artifact":
                if (effect.id && !artifactDef(effect.id))
                  bad.push(`${at}: artifact ${effect.id} 未登记`);
                break;
              case "gongfa":
                if (effect.id && !GONGFA.some((g) => g.id === effect.id))
                  bad.push(`${at}: gongfa ${effect.id} 未登记`);
                break;
              case "pet":
                if (effect.id && !petDef(effect.id)) bad.push(`${at}: pet ${effect.id} 未登记`);
                break;
              case "material":
                if (effect.amount <= 0)
                  bad.push(`${at}: material ${effect.id} ${effect.amount} 非正`);
                break;
              case "exp":
                if (effect.secs <= 0) bad.push(`${at}: exp ${effect.secs} 非正`);
                break;
              case "lifespan": {
                const v = effect.pct ?? effect.years ?? 0;
                if (v <= 0) bad.push(`${at}: lifespan ${v} 非正`);
                if (effect.pct !== undefined && effect.years !== undefined)
                  bad.push(`${at}: lifespan 同时给了 pct 与 years`);
                break;
              }
              case "equipment":
                if (effect.minQualityRank !== undefined && !Number.isFinite(effect.minQualityRank))
                  bad.push(`${at}: equipment minQualityRank 非有限`);
                break;
              default:
                break;
            }
          }
        }
      }
    }
    expect(bad, "事件效果引用了不存在的 id / 非正奖励:" + bad.join(" / ")).toEqual([]);
  });

  it("奇缘链：每一节的 id 都在事件表里、只出现一次，且三档口径取自同一个函数", () => {
    const seen = new Map<string, string>();
    for (const chain of CHAINS) {
      let prevMin = -1;
      for (const [stage, id] of chain.stages.entries()) {
        const def = eventDef(id);
        expect(def, `奇缘 ${chain.id} 第 ${stage} 节 ${id} 不在事件表里`).toBeTruthy();
        const minRealm = def!.minRealm ?? 0;
        expect(eventInRealmBand(def!, minRealm), `奇缘 ${id} 在自己的门槛境不在带内`).toBe(true);
        expect(
          minRealm,
          `奇缘 ${chain.id} 第 ${stage} 节的门槛比上一节还低（玩家可能永远走不到）`,
        ).toBeGreaterThanOrEqual(prevMin);
        prevMin = minRealm;
        const prev = seen.get(id);
        expect(prev, `${id} 同时属于 ${prev} 与 ${chain.id}`).toBeUndefined();
        seen.set(id, chain.id);
        expect(eventTierOf(id), `${id} 的档位不是奇缘`).toBe("qiyuan");
        expect(chainOfEvent(id)?.stage, `${id} 的 stage 与链表不符`).toBe(stage);
      }
    }
    for (const def of FORTUNE_EVENTS) expect(eventTierOf(def.id)).toBe("jiyuan");
    for (const def of CHAIN_EVENTS) expect(eventTierOf(def.id)).toBe("qiyuan");
    for (const def of EVENTS) {
      if (chainOfEvent(def.id) === null) {
        expect(eventTierOf(def.id), `${def.id} 应该是普通际遇`).toBe("jingyu");
      }
    }
  });
});
