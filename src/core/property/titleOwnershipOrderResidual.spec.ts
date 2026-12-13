/**
 * 称号佩戴 × 跨 store 修形顺序（F31 属性化）
 *
 * ## 为什么把固定样例改写成属性
 *
 * 反例搜猎的最小输入是 `titlesOwned: "ti_daozu"` 与 `titlesOwned: {bogus:true}`
 * 两条。本文件把「拥有表是什么形状、佩戴的是哪一顶」交给固定种子：合法数组、
 * 字符串（含子串命中 / 不命中）、对象、null、数字、布尔、混合数组都按随机长度生成，
 * 断言的不变量与手写样例相同：
 *
 * ```text
 *   player.sanitize() 不抛错（否则整条修形链在第一步中断）；
 *   quests.sanitize() 收尾后，佩戴中的称号必须真的在拥有表里；
 *   合法拥有的真实称号不许被误删；认不得的拥有表不许当凭据。
 * ```
 *
 * 顺序是本属性的题目：`sanitizeOfflineInputs()` 先跑 player、后跑 quests，而 player
 * 的「佩/藏/未」检查读 `useQuestsStore().titlesOwned`。故 check 按真实顺序执行
 * 两步并核对**两步之后**的终态，而不是只测单个 store。
 *
 * ## 旧实现为什么红
 *
 * `stores/player.ts` 从前写 `!useQuestsStore().titlesOwned.includes(titleId)`：
 *
 * - 拥有表是字符串时 `includes` 做**子串**匹配 —— `"ti_daozuji"` 包含 `"ti_daozu"`，
 *   玩家保住一顶从未拥有的称号；随后 `quests.sanitize()` 把字符串洗成 `[]`，
 *   名号页同屏「佩戴中」与「余 N 顶未得」。
 * - 拥有表是对象 / null 时 `.includes` 不是函数，`player.sanitize()` 抛错，
 *   `sanitizeOfflineInputs()` 后面的背包 / 任务 / 图鉴 / 坊市分片一次都不跑。
 *
 * 随机输入里只要出现子串串或非数组，旧实现的「终态一致」就红。
 */
import { describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { TITLES, titleDef } from "@/data/titles";
import { usePlayerStore } from "@/stores/player";
import { useQuestsStore } from "@/stores/quests";
import { assertProperty, int, pick } from "@/test/propertyHarness";

const TITLE_IDS = TITLES.map((t) => t.id);

interface TitleCase {
  /** 落盘的 `quests.titlesOwned` 原值（未修形） */
  owned: unknown;
  /** 落盘的 `player.titleId` */
  titleId: string | null;
}

function genTitleId(rng: () => number): string | null {
  const roll = int(rng, 0, 9);
  if (roll < 6) return pick(rng, TITLE_IDS);
  if (roll < 8) return "ti_removed_from_content";
  return null;
}

/** 拥有表的随机形状 —— 后半段故意制造「字符串包含 titleId」这一种假凭据 */
function genOwned(rng: () => number, titleId: string | null): unknown {
  const variant = int(rng, 0, 9);
  if (variant <= 4) {
    const owned: unknown[] = [];
    const length = int(rng, 0, 4);
    for (let i = 0; i < length; i += 1) {
      const roll = int(rng, 0, 9);
      if (roll <= 5) owned.push(pick(rng, TITLE_IDS));
      else if (roll <= 7) owned.push("ti_removed_from_content");
      else owned.push(pick(rng, [42, null, {}, true]));
    }
    if (titleId && variant === 4) owned.push(titleId);
    return owned;
  }
  if (variant <= 7) {
    if (titleId && variant <= 6) {
      return variant === 5 ? titleId : `${titleId}_legacy_save`;
    }
    return pick(rng, ["ti_daozu", "ti_removed_from_content", ""]);
  }
  if (variant === 8) return pick(rng, [null, undefined]);
  return pick(rng, [{ bogus: true }, 42, true]);
}

function genTitleCase(rng: () => number): TitleCase {
  const titleId = genTitleId(rng);
  return { owned: genOwned(rng, titleId), titleId };
}

/** 与 `asStringArray` 同一口径：只有数组里的字符串才是拥有凭据 */
function ownedIds(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
}

function shrink(input: TitleCase, stillFails: (candidate: TitleCase) => boolean): TitleCase[] {
  const candidates: TitleCase[] = [
    { owned: null, titleId: input.titleId },
    { owned: {}, titleId: input.titleId },
    { owned: [], titleId: input.titleId },
    { owned: input.titleId, titleId: input.titleId },
    { owned: input.owned, titleId: null },
  ];
  return candidates.filter((candidate) => stillFails(candidate));
}

describe("称号拥有权 · 跨 store 修形顺序", () => {
  it("F31 · 任意 titlesOwned 形状：player 不抛错，终态「佩着的一定拥有」", () => {
    let sawSubstring = false;
    let sawJunkShape = false;
    let sawLegit = false;
    expect(() =>
      assertProperty<TitleCase>({
        name: "player/quests 修形后的称号拥有权一致",
        seed: 0x31f31,
        runs: 64,
        gen: genTitleCase,
        shrink,
        check: (input) => {
          if (
            typeof input.owned === "string" &&
            input.titleId != null &&
            input.owned.includes(input.titleId)
          ) {
            sawSubstring = true;
          }
          if (!Array.isArray(input.owned)) sawJunkShape = true;

          setActivePinia(createPinia());
          const player = usePlayerStore();
          const quests = useQuestsStore();
          quests.titlesOwned = input.owned as never;
          player.titleId = input.titleId;

          try {
            // 真实顺序：sanitizeOfflineInputs 先 player，后 quests
            player.sanitize();
            quests.sanitize();
          } catch (e) {
            return (
              `修形链抛错 —— ${(e as Error).message}；` +
              `player 先跑时拥有表还是原值，读它必须容错`
            );
          }

          const kept = player.titleId;
          const finalOwned = quests.titlesOwned;
          if (!Array.isArray(finalOwned)) {
            return `quests.sanitize 之后拥有表不是数组（${JSON.stringify(finalOwned)}）`;
          }
          const unknown = finalOwned.filter((id) => !titleDef(id));
          if (unknown.length > 0) {
            return `拥有表里留着认不得的称号 ${JSON.stringify(unknown)}`;
          }

          const legit =
            input.titleId != null &&
            !!titleDef(input.titleId) &&
            ownedIds(input.owned).includes(input.titleId);
          if (legit) sawLegit = true;

          const expected = legit ? input.titleId : null;
          if (kept !== expected) {
            return (
              `修形后佩戴「${String(kept)}」，按拥有表应${expected ? "保留" : "清空"}；` +
              `字符串的 includes 是子串匹配，不是拥有凭据`
            );
          }
          if (kept !== null && !finalOwned.includes(kept)) {
            return (
              `佩戴中的称号「${kept}」不在拥有表里 —— ` +
              `名号页会同时出现「佩戴中」与「余 N 顶未得」`
            );
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawSubstring, "随机输入没有一次「字符串包含佩戴称号」—— F31 的子串分支会空转").toBe(
      true,
    );
    expect(sawJunkShape, "随机输入没有一次非数组拥有表 —— F31 的抛错分支会空转").toBe(true);
    expect(sawLegit, "随机输入没有一次合法拥有 —— 修形是否误删没有被验证").toBe(true);
  });
});
