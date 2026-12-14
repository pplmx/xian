/**
 * 灵兽 × 转世天赋 · 「抽到 / 写上 / 算进去」三段是否同一条账（fuzz27）
 *
 * ## 与既有判据的分工（先读，避免重复）
 *
 * ```text
 * fuzz/petTalentFuzz            性格 → 出行四档、灵兽谱排序、天赋抽取池（不含成交后的账）
 * core/petQuality / petTraitBreadth / petFateOrder / petPersonality
 *                               内容预算、性格覆盖、谱序、三只样例
 * core/talentLadder             天赋四等的稀有度三条承诺
 * core/earlyGameBuffs           beastPct 接线（一个固定样例）
 * core/mechanismVisibility      dongfu.beastMult 出现在界面
 * core/reincarnationConfirm     随机状态下的转世交割（含天赋择一与附赠）
 * core/property/reincarnationPreviewResidual
 *                               预告 / 交割的宿慧与坏档
 * ```
 *
 * 它们各自钉住一段。本文件把「灵兽与天赋到底有没有进 finalStats」这一段铺开：
 *
 * ```text
 *   A 灵兽：44 只 × 灵兽园等级 {0,3,8} × beastPct ∈ {无, +30%}
 *        → finalStats.mods 的增量必须是「词条 × 兽园倍率 × buff 倍率」；
 *          breakdown 的「灵兽」行必须真的存在、且逐键 > 0（没接线就会是 0 / 缺失）。
 *   B 天赋：34 项逐项 → breakdown 的「天赋·名」行与面板合并同源；
 *          随机 0..5 项叠加 → 明细和 = 面板值，且加一项不会让任何一个键变小。
 *   C 成交：任意已拥有子集 × 境界 × 通感传承 → 确认后持有 = 旧 ∪ 附赠 ∪ 择一，
 *          不重复、不越池；这是 petTalentFuzz 的「预告张数」所没有的下一站。
 * ```
 *
 * ## 输入空间
 *
 * 全部由固定种子生成；无浏览器、无真随机。软阈值/递减键按 data/constants 的同一份表
 * 分类 —— 那些键不要求「增量 = 原值」，但要求「增量 > 0 且不超过原值」。
 *
 * ## 结论
 *
 * 未发现可达真缺陷。B82（`player.setPet` 不校验拥有性）已在本轮按 `sanitize()` 的
 * 同一口径收紧：未拥有 / 未知 id 拒绝并返回原因，收录表缺栏的极老档放行；事件发放
 * 仍是先 collect 再 setPet。本文件不复述 F75 的修形回归（`petTalentFuzz` 的 D1 组已守）。
 */
import { describe, expect, it, vi } from "vite-plus/test";
import { resetPinia, settleRewards } from "@/test/specKit";
import { resetSaveReader } from "@/core/singleWriter";
import { PETS } from "@/data/pets";
import { TALENTS, talentDef } from "@/data/talents";
import { TALENT_DRAW_DIV, CULT_SPEED_SOFT_CAP_T, DIMINISH_KEYS, SOFT_CAPS } from "@/data/constants";
import { mulberry32 } from "@/utils/random";
import { gn } from "@/utils/gnum";
import { modOf } from "@/core/statsCalc";
import { prepareReincarnation, confirmReincarnation } from "@/core/reincarnation";
import { usePlayerStore } from "@/stores/player";
import { useQuestsStore } from "@/stores/quests";
import { useDongfuStore } from "@/stores/dongfu";
import { useCultivationStore } from "@/stores/cultivation";
import { useResourcesStore } from "@/stores/resources";
import { useUiStore } from "@/stores/ui";
import type { AnyStatKey, StatMods } from "@/types";

/* 转世会重掷本世之界；本文件只核天赋账，与换到哪一方天地无关 */
vi.mock("@/core/mortalWorldService", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/core/mortalWorldService")>();
  return { ...mod, rerollMortalWorld: () => null };
});

const SEED = 20261214;
const DIMINISH = new Set<string>(DIMINISH_KEYS);

function initPlayer(): ReturnType<typeof usePlayerStore> {
  resetPinia();
  resetSaveReader();
  useUiStore();
  const player = usePlayerStore();
  player.initCharacter("探针", { roots: [] } as never);
  return player;
}

function modsOf(stats: ReturnType<typeof usePlayerStore>["finalStats"]): Record<string, number> {
  return stats.mods as Record<string, number>;
}

/** 这一键的「增量 = 原值」是否该逐位成立（递减键 / 已进软阈值 / 修速软阈值之外不行） */
function linearKey(key: AnyStatKey, finalMods: StatMods): boolean {
  if (DIMINISH.has(key)) return false;
  const cap = SOFT_CAPS[key as keyof typeof SOFT_CAPS];
  if (cap && modOf(finalMods, key) >= cap.cap) return false;
  if (key === "cultivationSpeed" && modOf(finalMods, key) >= CULT_SPEED_SOFT_CAP_T) return false;
  return true;
}

function expectContribution(
  label: string,
  key: AnyStatKey,
  raw: number,
  delta: number,
  finalMods: StatMods,
): void {
  if (raw <= 0) return;
  expect(delta, `${label}:${key} 没有进面板（增量 ${delta}）`).toBeGreaterThan(0);
  if (linearKey(key, finalMods)) {
    expect(delta, `${label}:${key} 增量 ${delta} ≠ 词条 ${raw}`).toBeCloseTo(raw, 9);
  } else {
    expect(delta, `${label}:${key} 增量 ${delta} 超过了词条 ${raw}`).toBeLessThanOrEqual(
      raw + 1e-9,
    );
  }
}

describe("灵兽 · 词条进面板的倍率只有两条：兽园 × 灵兽 buff", () => {
  it("44 只 × 兽园 {0,3,8}：每只的每条正向词条都进 finalStats，且按兽园倍率放大", () => {
    const beasts = [0, 3, 8];
    let checked = 0;
    for (const pet of PETS) {
      for (const level of beasts) {
        const player = initPlayer();
        const before = modsOf(player.finalStats);
        useDongfuStore().levels = { ...useDongfuStore().levels, beast: level };
        useQuestsStore().collections = {
          ...useQuestsStore().collections,
          pet: [...new Set([...useQuestsStore().collections.pet, pet.id])],
        };
        player.petId = pet.id;
        const after = modsOf(player.finalStats);
        const mult = 1 + level * 0.1;
        for (const [key, raw] of Object.entries(pet.mods as StatMods)) {
          const v = raw as number;
          expectContribution(
            `${pet.name} 兽园 ${level}`,
            key as AnyStatKey,
            v * mult,
            (after[key] ?? 0) - (before[key] ?? 0),
            player.finalStats.mods,
          );
          checked += 1;
        }
        const row = player.finalStats.breakdown.find((r) => r.name === "灵兽");
        expect(row, `${pet.name}: 来源明细里没有「灵兽」这一行`).toBeDefined();
        for (const key of Object.keys(pet.mods)) {
          expect(
            modOf(row!.mods, key as AnyStatKey),
            `${pet.name} 兽园 ${level}:「灵兽」行缺 ${key}`,
          ).toBeGreaterThan(0);
        }
      }
    }
    expect(checked, "一条词条都没比 —— 判据空转").toBeGreaterThan(80);
  });

  it("beastPct（安抚灵兽）+30%：同一只灵兽的词条按 1.3 倍再放大一次", () => {
    const pet = PETS.find((p) => modOf(p.mods as StatMods, "attackPct") > 0)!;
    const player = initPlayer();
    useDongfuStore().levels = { ...useDongfuStore().levels, beast: 4 };
    useCultivationStore().addBuff("cave_garden_pet", Date.now());
    useQuestsStore().collections = {
      ...useQuestsStore().collections,
      pet: [...new Set([...useQuestsStore().collections.pet, pet.id])],
    };
    player.petId = pet.id;
    const raw = modOf(pet.mods as StatMods, "attackPct");
    const row = player.finalStats.breakdown.find((r) => r.name === "灵兽")!;
    expect(raw).toBeGreaterThan(0);
    expect(
      modOf(row.mods, "attackPct"),
      `${pet.name}: 兽园 4 级 + 安抚灵兽后没有按 (1+0.4)×(1+0.3) 放大`,
    ).toBeCloseTo(raw * 1.4 * 1.3, 9);
  });
});

describe("天赋 · 每一项都有一条「天赋·名」的来源行", () => {
  it("34 项逐项：最终词条增量 = 天赋词条（递减/软阈值键只要求正向且不超原值）", () => {
    let checked = 0;
    for (const talent of TALENTS) {
      const player = initPlayer();
      const before = modsOf(player.finalStats);
      player.reincarnation.talents = [talent.id];
      const after = modsOf(player.finalStats);
      for (const [key, raw] of Object.entries(talent.mods as StatMods)) {
        expectContribution(
          talent.name,
          key as AnyStatKey,
          raw as number,
          (after[key] ?? 0) - (before[key] ?? 0),
          player.finalStats.mods,
        );
        checked += 1;
      }
      const row = player.finalStats.breakdown.find(
        (r) => r.name === `天赋·${talentDef(talent.id)?.name ?? talent.id}`,
      );
      expect(row, `${talent.name}: 来源明细里没有「天赋」这一行`).toBeDefined();
    }
    expect(checked).toBeGreaterThan(30);
  });

  it("随机 0..5 项叠加：明细逐键之和 = 面板值；加一项不会让任何键变小", () => {
    const rng = mulberry32(SEED + 1);
    for (let trial = 0; trial < 80; trial += 1) {
      const player = initPlayer();
      const subset = TALENTS.filter(() => rng() < 0.2).slice(0, Math.floor(rng() * 6));
      player.reincarnation.talents = subset.map((t) => t.id);
      const stats = player.finalStats;
      const summed: Record<string, number> = {};
      for (const row of stats.breakdown) {
        for (const [key, v] of Object.entries(row.mods)) {
          summed[key] = (summed[key] ?? 0) + (v as number);
        }
      }
      for (const [key, v] of Object.entries(modsOf(stats))) {
        // 道果(攻防血) 那一条有 onTop，只核不随它变化的键；本夹具道果为 0，故全部键都应闭合
        expect(summed[key] ?? 0, `明细之和 ${summed[key] ?? 0} ≠ 面板 ${v}（${key}）`).toBeCloseTo(
          v,
          9,
        );
      }

      // 再加一项（未持有）：所有键的最终值不许回落
      const extra = TALENTS.find((t) => !subset.includes(t))!;
      const before = modsOf(stats);
      player.reincarnation.talents = [...player.reincarnation.talents, extra.id];
      const after = modsOf(player.finalStats);
      for (const key of Object.keys(before)) {
        expect(
          (after[key] ?? 0) + 1e-12,
          `加「${extra.name}」后 ${key} 反而变小：${before[key]} → ${after[key]}`,
        ).toBeGreaterThanOrEqual(before[key]!);
      }
    }
  });
});

describe("转世成交 · 预告里的可选与附赠，确认后必须一枚不少", () => {
  it("任意已拥有子集 × 境界 × 通感：持有 = 旧 ∪ 附赠 ∪ 择一，不重复且不越池", () => {
    const all = TALENTS.map((t) => t.id);
    const rng = mulberry32(SEED + 2);
    let cases = 0;
    for (let trial = 0; trial < 16; trial += 1) {
      const player = initPlayer();
      const owned = all.filter(() => rng() < 0.5).slice(0, Math.floor(rng() * all.length));
      const major = 2 + Math.floor(rng() * (19 - 2 + 1));
      const tonggan = rng() < 0.4;
      player.major = major;
      player.sub = 0;
      player.age = 100;
      player.exp = gn(10_000);
      player.reincarnation.count = 2;
      player.reincarnation.talents = owned;
      player.reincarnation.heritage = tonggan ? (["tonggan"] as never) : [];
      useResourcesStore().spiritStone = gn(10_000);
      settleRewards();

      const view = prepareReincarnation();
      const choice = view.talentChoices[0] ?? null;
      const extras = [...view.extraTalents];
      const remaining = all.length - owned.length;
      const choiceWant = Math.min(3 + (tonggan ? 1 : 0), remaining);
      const draws = 1 + Math.floor(major / TALENT_DRAW_DIV);
      const extraWant = Math.min(draws - 1, Math.max(0, remaining - choiceWant));
      expect(view.talentChoices, "可选张数与同一条公式不符").toHaveLength(choiceWant);
      expect(view.extraTalents, "附赠张数与同一条公式不符").toHaveLength(extraWant);
      expect(
        [...view.talentChoices, ...view.extraTalents].filter((id) => owned.includes(id)),
        "预告里混进了已拥有的天赋",
      ).toEqual([]);
      expect(
        new Set([...view.talentChoices, ...view.extraTalents]).size,
        "可选与附赠里出现重复",
      ).toBe(choiceWant + extraWant);

      confirmReincarnation(choice, null);
      const after = player.reincarnation.talents;
      const expected = new Set([...owned, ...extras, ...(choice ? [choice] : [])]);
      expect(
        after.filter((id) => !expected.has(id)),
        "确认后多出了预告里没有的天赋",
      ).toEqual([]);
      expect(
        [...expected].filter((id) => !after.includes(id)),
        "确认后少了预告里的天赋",
      ).toEqual([]);
      expect(new Set(after).size, "确认后持有表出现重复").toBe(after.length);
      expect(
        after.every((id) => !!talentDef(id)),
        "确认后出现不存在的天赋",
      ).toBe(true);
      expect(after.length).toBeLessThanOrEqual(all.length);
      cases += 1;
    }
    expect(cases).toBe(16);
  });

  it("B82 · setPet 与 sanitize 同一道拥有性守卫：未拥有拒绝，先 collect 再唤放行", () => {
    const player = initPlayer();
    const quests = useQuestsStore();
    const pet = PETS[0]!;
    const rejected = player.setPet(pet.id);
    expect(rejected, "未拥有的灵兽没有被拒 —— 又是直写槽位").toBeTruthy();
    expect(player.petId, "未拥有的灵兽被写进槽位").toBeNull();
    expect(quests.petCompanions, "被拒的唤伴不该入册").toEqual([]);
    // 事件发放的顺序：先 collect 再 setPet —— 收进收录表才唤得动
    quests.collect("pet", pet.id, { life: 1, age: 18 });
    expect(player.setPet(pet.id), "已收录的灵兽仍被拒").toBeNull();
    expect(player.petId).toBe(pet.id);
    expect(quests.petCompanions).toEqual([pet.id]);
    // 暂别永远放行：置空不需要拥有凭据
    expect(player.setPet(null)).toBeNull();
    expect(player.petId).toBeNull();
  });

  it("B82 · 未知灵兽 id 拒绝；收录表缺栏的极老档不替玩家做主", () => {
    const player = initPlayer();
    const quests = useQuestsStore();
    expect(player.setPet("not-a-real-pet"), "未知 id 没有被拒").toBeTruthy();
    expect(player.petId).toBeNull();
    const pet = PETS[1]!;
    // 键缺失（不是空数组）—— 极老档还没有收录表，与 sanitize 同一条放行口径
    const collections = { ...quests.collections } as Record<string, unknown>;
    delete collections.pet;
    quests.collections = collections as never;
    expect(player.setPet(pet.id), "缺栏老档的唤伴被误拒").toBeNull();
    expect(player.petId).toBe(pet.id);
  });
});
