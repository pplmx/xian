/**
 * 灵兽性格 × 出行规模 × 转世天赋 —— 三处「只有固定样例」的随机输入空间
 *
 * ## 与既有判据的分工（先读，避免重复）
 *
 * ```text
 * core/petPersonality.spec   三只灵兽的性格差：贪宝>谨慎、好战>谨慎、慢稳>1
 * core/petTraitBreadth.spec  六条性格/名字/两两不同/每种都有灵兽用
 * core/petQuality.spec       44 只灵兽的预算与同键跨阶
 * core/petBudget.ts          补内容时的可行域计算器（不是产品行为）
 * core/petFateOrder.spec     灵兽谱排序的手写样例
 * ui/itemText.spec           三只性子文案与 personalityEffects 同源
 * core/talentLadder.spec     天赋四等的稀有度三条承诺
 * ```
 *
 * 它们各自钉住一个点。本文件把三个**输入空间**铺开：
 *
 *   A **性格 × 出行**：任意伙伴（44 只 ∪ null ∪ 不存在的 id）× 四个出行档 →
 *     实发时长 / 场次 / 敌势倍率。核心问题是「同一份系数在结算里被乘了几次、乘没乘」。
 *   B **灵兽谱**：任意 44 行 × 四档同行史 × 已知/未知/缺省命途 → 文档承诺的四根
 *     排序键是否仍成立（既有判据只有手写五行）。
 *   C **天赋**：任意已拥有子集（空 / 近满 / 满池）× 境界 × 宿命传承 → 抽到的可选
 *     与附赠是否互不重复、不含已有、满池时仍能落子（转世弹窗的 confirm 门）。
 *
 * 另含 D1 回归：**伙伴槽只认「存在」，不认「拥有」**（见下）。这是本轮搜出的
 * 真缺陷，修在 `stores/player.ts` 的幽灵 id 修形处；对照 `titleId` 的既有拥有性检查。
 *
 * 固定种子；全部是纯函数/真 store，无浏览器。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { mulberry32, RandomService } from "@/utils/random";
import { formatPercent } from "@/utils/format";
import { resetPinia } from "@/test/specKit";
import { resetSaveReader } from "@/core/singleWriter";
import { bootFreshWorld, importSaveAndBoot } from "@/test/fuzzKit";
import { PETS, petDef } from "@/data/pets";
import { PET_TRAITS, PERSONALITY_NAMES, personalityDesc } from "@/data/petTraits";
import { EXPLORE_BATTLE_INTERVAL, EXPLORE_MODES } from "@/data/constants";
import { TALENTS, TALENT_GRADE_NAMES, talentDef } from "@/data/talents";
import type { ExploreMode } from "@/types";
import { personalityEffects } from "@/core/petPersonality";
import { dangerFactorFor } from "@/core/exploration";
import { encountersIn, exploreDurationSec, exploreTripPlan } from "@/core/explorationPlan";
import { orderPetsByFate, fateOwnedCounts, type FateSortRow } from "@/core/petFateOrder";
import { hasTalentChoiceBonus } from "@/core/heritageEffects";
import { reincarnationConfirmGate } from "@/ui/reincarnationDesk";
import { prepareReincarnation } from "@/core/reincarnation";
import { usePlayerStore } from "@/stores/player";
import { useQuestsStore } from "@/stores/quests";
import { useUiStore } from "@/stores/ui";
import { petTraitText } from "@/ui/itemText";
import { sanitizeOfflineInputs } from "@/core/offline";

const SEED = 20260814;

/** 引擎中性基线（core/engineWorld 的 COMPANION_SYSTEM.neutral）—— 本文件不另立一份语义 */
const NEUTRAL = { exploreDurMult: 1, dangerMult: 1, dropLuck: 0, lossReduction: 0 } as const;
const MODES = Object.keys(EXPLORE_MODES) as ExploreMode[];

function rngOf(seed: number): RandomService {
  return new RandomService(mulberry32(seed));
}
function pick<T>(rng: RandomService, arr: readonly T[]): T {
  return arr[Math.floor(rng.next() * arr.length)]!;
}

describe("性格效果 · 任意伙伴 id 与数据表同源", () => {
  it("已知伙伴 = 中性 + 该性格五项；未知/null = 纯中性；四种系数键恒齐", () => {
    const ids = [...PETS.map((p) => p.id), null, "", "pet_nope", "pet_jinwu ", "PET_JINWU"];
    for (const id of ids) {
      const e = personalityEffects(id);
      expect(Object.keys(e).sort(), `${id}:系数键与中性基线不一致`).toEqual(
        Object.keys(NEUTRAL).sort(),
      );
      const pet = id ? petDef(id) : undefined;
      const trait = pet ? PET_TRAITS.find((t) => t.id === pet.personality) : undefined;
      expect(e, `${id}:性格效果与 data/petTraits 不同源`).toEqual(
        Object.assign({}, NEUTRAL, trait?.mods),
      );
      for (const [k, v] of Object.entries(e)) {
        expect(Number.isFinite(v), `${id}:${k} 不是有限数`).toBe(true);
      }
    }
  });

  it("六种性格：表 = 类型 id 集合 = 名字表；每种有灵兽在用；名字两处一致", () => {
    const ids = PET_TRAITS.map((t) => t.id).sort();
    expect(ids).toEqual(["cautious", "fierce", "greedy", "rapid", "steady", "wary"]);
    expect(Object.keys(PERSONALITY_NAMES).sort()).toEqual(ids);
    const used = new Set(PETS.map((p) => p.personality));
    for (const t of PET_TRAITS) {
      expect(used.has(t.id as never), `性格 ${t.id} 没有任何灵兽在用`).toBe(true);
      // data/petTraits 里 TraitDef.name 与 PERSONALITY_NAMES 是同一件事写了两处：
      // 引擎侧不读 name，界面只读 PERSONALITY_NAMES —— 两者漂了没人会红。
      expect(
        PERSONALITY_NAMES[t.id as keyof typeof PERSONALITY_NAMES],
        `${t.id} 名字两处不一`,
      ).toBe(t.name);
      expect(personalityDesc(t.id as never), `${t.id} 缺一句说明`).toBeTruthy();
    }
  });
});

describe("性格 × 出行档 · 实发时长与场次", () => {
  it("每只灵兽 × 四个档：实发时长 = round(基础 × 倍率)，疾行更短、慢稳更长", () => {
    for (const mode of MODES) {
      const base = EXPLORE_MODES[mode].durationSec;
      for (const pet of PETS) {
        const mult = personalityEffects(pet.id).exploreDurMult;
        expect(exploreDurationSec(mode, pet.id), `${pet.name}/${mode}:时长没乘性格`).toBe(
          Math.round(base * mult),
        );
      }
      const fast = PETS.filter((p) => personalityEffects(p.id).exploreDurMult < 1);
      const slow = PETS.filter((p) => personalityEffects(p.id).exploreDurMult > 1);
      expect(fast.length, "应存在走得比中性快的性格").toBeGreaterThan(0);
      expect(slow.length, "应存在走得比中性慢的性格").toBeGreaterThan(0);
      for (const pet of fast)
        expect(exploreDurationSec(mode, pet.id)).toBeLessThan(exploreDurationSec(mode, null));
      for (const pet of slow)
        expect(exploreDurationSec(mode, pet.id)).toBeGreaterThan(exploreDurationSec(mode, null));
      expect(exploreDurationSec(mode, null), "无伙伴必须回中性地基").toBe(base);
      expect(exploreDurationSec(mode, "pet_nope"), "未知伙伴 id 必须回中性地基").toBe(base);
    }
  });

  it("规模账：遭遇数只随实发时长变，battles + events = encounters，间隔 = 12s ÷ 速度", () => {
    const rng = rngOf(SEED);
    for (let i = 0; i < 120; i += 1) {
      const mode = pick(rng, MODES);
      const pet = pick(rng, [...PETS, null]);
      const speed = 0.6 + rng.next() * 1.8;
      const eventChance = rng.next();
      const plan = exploreTripPlan({
        mode,
        petId: pet ? pet.id : null,
        mods: { explorationSpeed: speed - 1 },
        eventChance,
      });
      const id = pet ? pet.id : null;
      expect(plan.durationSec, `${mode}/${id}:时长与公式不同源`).toBe(exploreDurationSec(mode, id));
      expect(plan.encounters, `${mode}/${id}:场次与 encountersIn 不同源`).toBe(
        encountersIn(plan.durationSec, speed),
      );
      expect(plan.cadenceSec).toBeCloseTo(EXPLORE_BATTLE_INTERVAL / speed, 12);
      expect(plan.battles + plan.events, `${mode}/${id}:战斗 + 际遇 ≠ 遭遇`).toBe(plan.encounters);
      expect(plan.battles).toBeGreaterThanOrEqual(0);
      expect(plan.events).toBeGreaterThanOrEqual(0);
    }
  });

  it("敌势：灵兽那一份只乘一次，系数为正；四个档位/地界/事件任意组合", () => {
    const rng = rngOf(SEED + 1);
    for (let i = 0; i < 240; i += 1) {
      const modeMult = 0.5 + rng.next() * 2.5;
      const regionDanger = 0.5 + rng.next() * 2.5;
      const eventMult = 0.5 + rng.next() * 1.5;
      const pet = pick(rng, PETS);
      const petMult = personalityEffects(pet.id).dangerMult;
      const without = dangerFactorFor(modeMult, regionDanger, 1, eventMult);
      const withPet = dangerFactorFor(modeMult, regionDanger, petMult, eventMult);
      expect(withPet, `${pet.name}:敌势没有被乘上性格倍率`).toBeCloseTo(without * petMult, 12);
      expect(withPet).toBeGreaterThan(0);
      expect(Number.isFinite(withPet)).toBe(true);
      // 中性地界/事件时，敌势 = 出行档 × 性格 —— 两个乘数都不许丢
      expect(dangerFactorFor(modeMult, 1, petMult, 1)).toBeCloseTo(modeMult * petMult, 12);
    }
  });

  it("界面性子行与结算系数逐项同源：非中性必列、中性不列、文案用同一套百分比", () => {
    for (const pet of PETS) {
      const e = personalityEffects(pet.id);
      const delta = (mult: number): string => `${mult >= 1 ? "+" : ""}${formatPercent(mult - 1)}`;
      const want: string[] = [];
      if (e.exploreDurMult !== 1) want.push(`历练时长 ${delta(e.exploreDurMult)}`);
      if (e.dangerMult !== 1) want.push(`敌势 ${delta(e.dangerMult)}`);
      if (e.dropLuck !== 0)
        want.push(`掉落气运 ${e.dropLuck > 0 ? "+" : ""}${formatPercent(e.dropLuck)}`);
      if (e.lossReduction > 0)
        want.push(`危急护主,免败 ${formatPercent(e.lossReduction)}(仅在线对战)`);
      expect(want.length, `${pet.name}:一种性格没有任何可显示的效果`).toBeGreaterThan(0);
      expect(petTraitText(pet), `${pet.name}:界面性子与结算系数不同源`).toBe(want.join(" · "));
    }
  });
});

describe("灵兽谱 · 随机 44 行仍守文档那四根排序键", () => {
  function randomRows(seed: number, count: number): FateSortRow[] {
    const rng = rngOf(seed);
    const known = PET_TRAITS.map((t) => t.id as string);
    const pool = [...known, "unknown_a", "unknown_b"];
    return Array.from({ length: count }, (_, i) => {
      const owned = rng.chance(0.65);
      const active = owned && rng.chance(0.08);
      return {
        id: `p${String(i).padStart(3, "0")}`,
        owned,
        active,
        personality: rng.chance(0.08) ? undefined : pick(rng, pool),
        qualityRank: Math.floor(rng.next() * 9),
        depthRank: active ? 3 : owned ? (rng.chance(0.25) ? 2 : 1) : 0,
      };
    });
  }

  it("任意行集：不原地改入参、再排一次不变、次序完整（无丢行/重复）", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const rows = randomRows(SEED + seed, 44);
      const before = rows.map((r) => r.id);
      const once = orderPetsByFate(rows);
      expect(
        rows.map((r) => r.id),
        "排序改动了入参",
      ).toEqual(before);
      expect(new Set(once.map((r) => r.id)).size, "排序丢行或复制行").toBe(rows.length);
      expect(
        orderPetsByFate(rows).map((r) => r.id),
        "同一输入两次排序不一致",
      ).toEqual(once.map((r) => r.id));
    }
  });

  it("相伴置顶 → 已契在前 → 同命途挨着 → 热度降序 → 定序/深浅/品阶/id", () => {
    const fateOrder = PET_TRAITS.map((t) => t.id as string);
    for (const seed of [11, 12, 13, 14, 15, 16]) {
      const rows = randomRows(SEED + seed, 44);
      const ordered = orderPetsByFate(rows);
      const counts = fateOwnedCounts(rows);
      expect(
        Object.values(counts).reduce((a, b) => a + b, 0),
        "热度统计漏了已契行",
      ).toBe(rows.filter((r) => r.owned).length);

      // 一 相伴中（不论命途）整段在前
      const firstNonActive = ordered.findIndex((r) => !r.active);
      if (firstNonActive >= 0)
        expect(
          ordered.slice(firstNonActive).every((r) => !r.active),
          "相伴中的行没有整段置顶",
        ).toBe(true);
      // 二 已契整段在未逢之前
      const firstLocked = ordered.findIndex((r) => !r.owned);
      if (firstLocked >= 0)
        expect(
          ordered.slice(firstLocked).every((r) => !r.owned),
          "未逢的行混进了已契段",
        ).toBe(true);

      /*
       * 相伴中的那只由第一根键单独置顶（见 core/petFateOrder 文档），它可能属于
       * 任一命途 —— 故「同命途挨着」这条只对**非相伴**的已契行成立：把相伴行
       * 摘掉之后，每种命途必须是一段连续区间。
       */
      const ownedKnown = ordered.filter(
        (r) => r.owned && !r.active && r.personality && fateOrder.includes(r.personality),
      );
      // 三 同一种命途在谱上必须挨着 —— 中间不许夹进另一种已知命途
      for (const fate of fateOrder) {
        const at = ownedKnown
          .map((r, i) => (r.personality === fate ? i : -1))
          .filter((i) => i >= 0);
        if (at.length < 2) continue;
        const span = ownedKnown.slice(at[0]!, at.at(-1)! + 1);
        expect(
          span.filter((r) => r.personality !== fate).length,
          `命途 ${fate} 的行被别的命途插队`,
        ).toBe(0);
      }
      // 三/四 命途之间：热度降序，同热度按数据层定序
      for (let i = 1; i < ownedKnown.length; i += 1) {
        const a = ownedKnown[i - 1]!;
        const b = ownedKnown[i]!;
        if (a.personality === b.personality) continue;
        const ha = counts[a.personality!] ?? 0;
        const hb = counts[b.personality!] ?? 0;
        expect(
          hb,
          `命途热度倒挂：${a.personality}(${ha}) 排在 ${b.personality}(${hb}) 前`,
        ).toBeLessThanOrEqual(ha);
        if (ha === hb)
          expect(
            fateOrder.indexOf(a.personality!) <= fateOrder.indexOf(b.personality!),
            `同热度时 ${a.personality} 排到了 ${b.personality} 之后（未按数据层定序）`,
          ).toBe(true);
      }
      // 五/六/七 同一命途内：同行深浅 → 品阶 → id
      for (let i = 1; i < ownedKnown.length; i += 1) {
        const a = ownedKnown[i - 1]!;
        const b = ownedKnown[i]!;
        if (a.personality !== b.personality) continue;
        expect(b.depthRank, `同行深浅倒挂：${a.id} 在 ${b.id} 前`).toBeLessThanOrEqual(a.depthRank);
        if (a.depthRank === b.depthRank)
          expect(b.qualityRank, `同深浅时品阶倒挂：${a.id} 在 ${b.id} 前`).toBeLessThanOrEqual(
            a.qualityRank,
          );
        if (a.depthRank === b.depthRank && a.qualityRank === b.qualityRank)
          expect(a.id.localeCompare(b.id), `同深浅同品阶时 id 兜底失效`).toBeLessThanOrEqual(0);
      }
      // 未逢段：按品阶降序、id 兜底（深浅恒 0，热度/定序不参与）
      const locked = ordered.filter((r) => !r.owned);
      for (let i = 1; i < locked.length; i += 1) {
        const a = locked[i - 1]!;
        const b = locked[i]!;
        expect(b.qualityRank, `未逢段品阶倒挂：${a.id} 在 ${b.id} 前`).toBeLessThanOrEqual(
          a.qualityRank,
        );
        if (a.qualityRank === b.qualityRank)
          expect(a.id.localeCompare(b.id), "未逢段同品阶时 id 兜底失效").toBeLessThanOrEqual(0);
      }
    }
  });

  it("缺省/未知名号不参与命途聚：已契段里它们按「认不出」沉到已知命途之后（定序最大）", () => {
    const rows: FateSortRow[] = [
      { id: "g1", owned: true, active: false, personality: "greedy", qualityRank: 1, depthRank: 1 },
      {
        id: "u1",
        owned: true,
        active: false,
        personality: undefined,
        qualityRank: 9,
        depthRank: 1,
      },
      {
        id: "x1",
        owned: true,
        active: false,
        personality: "unknown_a",
        qualityRank: 9,
        depthRank: 1,
      },
    ];
    const ordered = orderPetsByFate(rows).map((r) => r.id);
    // 三行热度各为 1（各自一个命途），故落到定序：greedy(0) → 未知名(6) → 缺省(6)
    expect(ordered[0], "已知命途应排在认不出的命途之前").toBe("g1");
    expect(ordered, "缺省命途没有沉底").toContain("u1");
    expect(ordered.at(-1)).not.toBe("g1");
  });
});

describe("转世天赋 · 任意已拥有子集都抽得干净", () => {
  let player: ReturnType<typeof usePlayerStore>;

  beforeEach(() => {
    resetPinia();
    resetSaveReader();
    useUiStore();
    player = usePlayerStore();
    player.initCharacter("探针", { roots: [] } as never);
  });

  /** 把所有天赋都记在某个已拥有子集上，并返回本世该抽几张 */
  function seedOwned(ids: string[], major: number, tonggan: boolean): number {
    player.reincarnation.talents = ids;
    player.reincarnation.heritage = tonggan ? (["tonggan"] as never) : [];
    player.reincarnation.count = 3;
    player.major = major;
    return 1 + Math.floor(major / 2);
  }

  it("天赋池：id 唯一、词条非空且为有限正数、四等齐全、重量随等阶递减", () => {
    const ids = TALENTS.map((t) => t.id);
    expect(new Set(ids).size, "天赋 id 重复").toBe(ids.length);
    expect(TALENTS.length).toBeGreaterThan(28);
    const grades = new Set<number>();
    for (const t of TALENTS) {
      grades.add(t.grade);
      expect(
        t.mods && Object.keys(t.mods).length,
        `${t.name} 没有词条（抽到等于没抽）`,
      ).toBeGreaterThan(0);
      for (const [k, v] of Object.entries(t.mods)) {
        expect(Number.isFinite(v), `${t.name}:${k} 不是有限数`).toBe(true);
        expect(v, `${t.name}:${k} 不是正收益`).toBeGreaterThan(0);
      }
      expect(Number.isFinite(t.weight) && t.weight > 0, `${t.name} 权重非法`).toBe(true);
      expect(t.name, `${t.name} 缺等阶名`).toBeTruthy();
      expect(TALENT_GRADE_NAMES[t.grade], `等阶 ${t.grade} 没名字`).toBeTruthy();
    }
    expect([...grades].sort((a, b) => a - b)).toEqual([1, 2, 3, 4]);
    // 高稀有位不该比低稀有位更常见：每一等的权重在等内一致，且逐等严格递减
    const avg = [1, 2, 3, 4].map((g) => {
      const ws = TALENTS.filter((t) => t.grade === g).map((t) => t.weight);
      expect(new Set(ws).size, `第 ${g} 等的权重不统一`).toBe(1);
      return ws[0]!;
    });
    for (let i = 1; i < avg.length; i += 1)
      expect(avg[i]!, `第 ${i + 1} 等比第 ${i} 等更容易抽到`).toBeLessThan(avg[i - 1]!);
  });

  it("任意已拥有子集 × 境界 × 宿命传承：可选/附赠互不重复、不含已有、数量正确", () => {
    const all = TALENTS.map((t) => t.id);
    const ownedCases: string[][] = [
      [],
      all.slice(0, 5),
      all.slice(0, 20),
      all.slice(0, 30),
      all.slice(0, 31),
      all.slice(0, 33),
      all,
    ];
    for (const owned of ownedCases) {
      for (const major of [0, 4, 9, 20]) {
        for (const tonggan of [false, true]) {
          const draws = seedOwned(owned, major, tonggan);
          const view = prepareReincarnation();
          const remaining = all.length - owned.length;
          const choiceWant = Math.min(
            3 + (hasTalentChoiceBonus(player.reincarnation.heritage) ? 1 : 0),
            remaining,
          );
          const extraWant = Math.min(draws - 1, Math.max(0, remaining - choiceWant));

          expect(
            view.talentChoices,
            `owned=${owned.length}/major=${major}:可选数不对`,
          ).toHaveLength(choiceWant);
          expect(view.extraTalents, `owned=${owned.length}/major=${major}:附赠数不对`).toHaveLength(
            extraWant,
          );
          const won = [...view.talentChoices, ...view.extraTalents];
          expect(new Set(won).size, "可选与附赠里出现了重复天赋").toBe(won.length);
          for (const id of won) {
            expect(talentDef(id), `抽到了不存在的天赋 ${id}`).toBeDefined();
            expect(owned.includes(id), `抽到了已经拥有的天赋 ${id}`).toBe(false);
          }
          // 可选为空 = 池已尽：确认门必须放行（否则满池老玩家永远转不了世）
          const gate = reincarnationConfirmGate(view.talentChoices.length, null);
          expect(
            gate.disabled,
            `owned=${owned.length}/major=${major}:可选 ${view.talentChoices.length} 项时门的判断不对`,
          ).toBe(view.talentChoices.length > 0);
          if (view.talentChoices.length > 0)
            expect(
              reincarnationConfirmGate(view.talentChoices.length, view.talentChoices[0]!).disabled,
              "择定后门仍关着",
            ).toBe(false);
        }
      }
    }
  });

  it("固定种子 24 组近满子集：可选池与附赠池永不重叠（两处各抽一次最容易撞）", () => {
    const rng = rngOf(SEED + 7);
    const all = TALENTS.map((t) => t.id);
    for (let round = 0; round < 24; round += 1) {
      const drop = 2 + Math.floor(rng.next() * 8);
      const kept = all.filter(() => rng.next() >= 0.02).slice(0, all.length - drop);
      seedOwned(kept, Math.floor(rng.next() * 21), rng.chance(0.5));
      const view = prepareReincarnation();
      const won = [...view.talentChoices, ...view.extraTalents];
      expect(new Set(won).size).toBe(won.length);
      expect(won.filter((id) => kept.includes(id))).toEqual([]);
    }
  });
});

describe("D1 回归 · 伙伴槽必须已拥有（与称号同一条纪律）", () => {
  let player: ReturnType<typeof usePlayerStore>;
  let quests: ReturnType<typeof useQuestsStore>;

  beforeEach(() => {
    resetPinia();
    resetSaveReader();
    player = usePlayerStore();
    player.initCharacter("探针", { roots: [] } as never);
    quests = useQuestsStore();
  });

  it("未拥有：真实存在但不在收录表里的 petId 被清掉，词条与性格随之回中性", () => {
    const best = PETS.find((p) => (p.mods as Record<string, number>).attackPct)!;
    player.petId = best.id;
    quests.collections = { ...quests.collections, pet: [] };
    const before = (player.finalStats.mods as Record<string, number>).attackPct ?? 0;
    expect(personalityEffects(player.petId)).not.toEqual({ ...NEUTRAL });
    player.sanitize();
    expect(player.petId, "未拥有的伙伴没有被清掉（越权直写）").toBeNull();
    const after = (player.finalStats.mods as Record<string, number>).attackPct ?? 0;
    expect(after, `${best.name} 的攻击词条仍留在面板上`).toBeLessThan(before);
    expect(personalityEffects(player.petId)).toEqual({ ...NEUTRAL });
  });

  it("已拥有：收录表里有它，petId 原样保留（修形不是一律清空）", () => {
    const pet = PETS[0]!;
    player.petId = pet.id;
    quests.collections = { ...quests.collections, pet: [pet.id] };
    player.sanitize();
    expect(player.petId).toBe(pet.id);
  });

  it("收录表缺栏（极老档 / 尚未水合）：petId 保留，不替老档做决定", () => {
    const pet = PETS[1]!;
    player.petId = pet.id;
    // 键缺失（不是空数组）——与「有表但没有这只」是两件事
    const collections = { ...quests.collections } as Record<string, unknown>;
    delete collections.pet;
    quests.collections = collections as never;
    expect(() => player.sanitize()).not.toThrow();
    expect(player.petId, "缺栏老档的伙伴被误清").toBe(pet.id);
  });

  it("坏形状：收录表 pet 是非数组 / 整栏非对象时，按未拥有清空且不抛错", () => {
    for (const bad of ["pet_jinwu", 42, null, { length: 1 }] as unknown[]) {
      player.petId = PETS[2]!.id;
      quests.collections = { ...quests.collections, pet: bad } as never;
      expect(
        () => player.sanitize(),
        `collections.pet=${JSON.stringify(bad)} 修形抛错`,
      ).not.toThrow();
      expect(player.petId, `collections.pet=${JSON.stringify(bad)} 时未清空`).toBeNull();
    }
    player.petId = PETS[3]!.id;
    quests.collections = ["not", "an", "object"] as never;
    expect(() => player.sanitize()).not.toThrow();
    expect(player.petId, "collections 整栏坏形状时未清空").toBeNull();
  });
});

describe("D1 复现 · 真导入链路（不只是直接改 store）", () => {
  const PET_ID = "pet_jinwu";

  /** 一份最小可导入档：player/game 是对象即可过导入闸，其余分片走默认 */
  function envelope(petOwned: boolean, petId: string | null = PET_ID): Record<string, unknown> {
    return {
      player: { name: "导入客", major: 4, petId },
      quests: {
        collections: {
          equip: [],
          gongfa: [],
          pill: [],
          artifact: [],
          pet: petOwned ? [PET_ID] : [],
          event: [],
          talent: [],
        },
      },
      game: { started: true },
      resources: {},
    };
  }

  beforeEach(() => {
    bootFreshWorld();
  });

  it("未拥有：导入后走真修形链，petId 清成 null，面板不再有金乌鸟词条", () => {
    expect(importSaveAndBoot(envelope(false)), "这份最小档被导入闸拒了").toBeNull();
    expect(usePlayerStore().petId, "水合后还没修形就没了？先把前提钉住").toBe(PET_ID);
    const withGhost = (usePlayerStore().finalStats.mods as Record<string, number>).attackPct ?? 0;
    sanitizeOfflineInputs();
    expect(usePlayerStore().petId, "真导入链里未拥有的伙伴没被清掉").toBeNull();
    const afterGhost = (usePlayerStore().finalStats.mods as Record<string, number>).attackPct ?? 0;
    expect(withGhost, "前提不成立：金乌鸟的 25% 攻击没进面板").toBeGreaterThan(afterGhost);

    // 对照世界：同一份档但不带 petId —— 修形后必须与「幽灵被清掉」逐位相同
    bootFreshWorld();
    expect(importSaveAndBoot(envelope(false, null)), "对照档被导入闸拒了").toBeNull();
    sanitizeOfflineInputs();
    const baseline = (usePlayerStore().finalStats.mods as Record<string, number>).attackPct ?? 0;
    expect(afterGhost, "幽灵伙伴清掉后仍留下词条残影（与无伙伴基线不等）").toBeCloseTo(baseline, 9);
  });

  it("已拥有：同一份档把 pet 加进收录表，修形保留（修形不是一律清空）", () => {
    expect(importSaveAndBoot(envelope(true)), "这份最小档被导入闸拒了").toBeNull();
    sanitizeOfflineInputs();
    expect(usePlayerStore().petId).toBe(PET_ID);
  });
});
