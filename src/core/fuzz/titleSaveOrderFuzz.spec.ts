/**
 * 称号佩戴 × 存档修形顺序 —— 坏档的 `titlesOwned` 不是数组时（坏档可达）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * 称号的拥有权有两处消费者：`core/property/titleOwnership.spec` 守「佩戴未拥有必须被
 * 清理」，`core/storeResilience.spec` 守「titlesOwned 里的未知 / 重复 id 被清掉」。
 * 两者都从**类型合法**的数组出发；`questProgress.spec` 与 `titleReunlock.spec` 也只喂数组。
 *
 * 漏掉的是**两个 store 的修形顺序**：`core/offline.ts` 的 `sanitizeOfflineInputs()`
 * 先调 `player.sanitize()`，再调 `quests.sanitize()`；而 player 的「佩/藏/未」检查直接读
 * `useQuestsStore().titlesOwned.includes(...)`。那一刻 titlesOwned 还是**存档里原样的值**：
 *
 * ```text
 *   titlesOwned: "ti_daozu"      → 字符串的 includes 是子串匹配，返回 true
 *                                 → 玩家保住这顶从未拥有的称号，mods 照常并入面板
 *                                 → quests.sanitize() 随后把字符串洗成 []
 *                                 → 名号页：计数「余 29 顶未得」，同一页「佩在身上 佩戴中」
 *   titlesOwned: { bogus: true } → .includes is not a function，player.sanitize() 抛错
 *                                 → sanitizeOfflineInputs() 整条链中断，后面的背包 / 任务 /
 *                                   图鉴 / 坊市 / 悬赏 / 收徒修形一次都不跑
 * ```
 *
 * ## 输入空间
 *
 * `titlesOwned` ∈ {合法数组, 字符串（子串命中 / 不命中）, 对象, null, 数字}
 * × `titleId` ∈ {真实称号, 未知称号, null}；走真实导入 → 从磁盘重建 store →
 * `sanitizeOfflineInputs()`（与 `engine.start()` 同一段），不另写一份修形逻辑。
 *
 * ## 结论
 *
 * 真缺陷（坏档可达，与 F2 / F19 / F26–F30 同一族）。修复前：字符串档在名号页出现
 * 「佩着一顶未得的称号」且面板吃它的加成；对象档让整条修形链在 player 一步中断。
 * 修复方向：读取前先把 `titlesOwned` 归一成字符串数组（与 quests.sanitize 同一口径），
 * 或调整 `sanitizeOfflineInputs` 的调用顺序。最小复现见下方两条用例。
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { bootStores, installStorage } from "@/test/specKit";
import { importSaveText } from "@/core/save";
import { clearAllSave, dropPendingWrites } from "@/utils/storage";
import { sanitizeOfflineInputs } from "@/core/offline";
import { usePlayerStore } from "@/stores/player";
import { useQuestsStore } from "@/stores/quests";
import { useInventoryStore } from "@/stores/inventory";
import { titleDef } from "@/data/titles";
import { modOf } from "@/core/statsCalc";

/** 一份合法信封：导入门槛只要求 player / game 是对象，分片形状由修形负责 */
function envelope(titleId: string | null, titlesOwned: unknown): string {
  return JSON.stringify({
    game: "xuanshu",
    version: 2,
    exportedAt: Date.now(),
    data: {
      game: { started: true },
      // 修形链末端的一片坏值：用来证明 player 那一步不再抛错之后，后续分片真的跑完了。
      inventory: { items: "x" },
      player: { major: 5, sub: 0, titleId },
      quests: { titlesOwned },
    },
  });
}

/** 真实路径：导入 → 从磁盘重建 store → engine.start 的同一段修形 */
function importAndSanitize(
  titleId: string | null,
  titlesOwned: unknown,
): { player: ReturnType<typeof usePlayerStore>; quests: ReturnType<typeof useQuestsStore> } {
  installStorage();
  const err = importSaveText(envelope(titleId, titlesOwned));
  expect(err, "合法信封应当通过导入门槛").toBeNull();
  bootStores();
  sanitizeOfflineInputs();
  return { player: usePlayerStore(), quests: useQuestsStore() };
}

describe("称号 · 坏档 titlesOwned 的修形顺序（F31）", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    installStorage();
    dropPendingWrites();
    clearAllSave();
    setActivePinia(createPinia());
  });

  it("字符串 titlesOwned 不被当成拥有凭据：佩戴中的称号必须真的是已拥有", () => {
    const { player, quests } = importAndSanitize("ti_daozu", "ti_daozu");
    // 字符串的子串匹配曾让玩家保住这顶称号；quests 修形后又把拥有表洗成空。
    expect(
      quests.titlesOwned.includes("ti_daozu"),
      "坏档字符串不是拥有凭据 —— quests.sanitize 会把它清成空表",
    ).toBe(false);
    expect(
      player.titleId,
      "佩戴中的称号必须仍在 titlesOwned 里；否则名号页会同时出现「佩戴中」与「余 N 顶未得」",
    ).toBeNull();
    if (player.titleId) {
      const bonus = modOf(player.finalStats.mods, "cultivationSpeed");
      expect(bonus, "未拥有的称号不该把它的词条并进面板").toBe(0);
    }
  });

  it("对象 titlesOwned 不阻断修形链：player.sanitize 不抛错，且 quests 已洗成数组", () => {
    let thrown: string | null = null;
    let player: ReturnType<typeof usePlayerStore> | null = null;
    let quests: ReturnType<typeof useQuestsStore> | null = null;
    try {
      ({ player, quests } = importAndSanitize("ti_daozu", { bogus: true }));
    } catch (e) {
      thrown = (e as Error).message;
    }
    expect(
      thrown,
      "坏档的 titlesOwned 是对象时，修形链的第一个 store 不该抛错 —— 它会让后面所有 store 的修形都跳过",
    ).toBeNull();
    expect(Array.isArray(quests!.titlesOwned), "quests.sanitize 之后拥有表必须是数组").toBe(true);
    expect(player!.titleId, "对象形状的拥有表不能作为拥有凭据").toBeNull();
    expect(
      Array.isArray(useInventoryStore().items),
      "player 修形不再抛错后，后面的背包分片也必须真的跑完",
    ).toBe(true);
  });

  it("null / 数字形状同样不阻断修形链（非数组都不是拥有凭据）", () => {
    for (const bad of [null, 5, true]) {
      setActivePinia(createPinia());
      let thrown: string | null = null;
      let titleId: string | null | undefined;
      try {
        const { player, quests } = importAndSanitize("ti_daozu", bad);
        titleId = player.titleId;
        expect(Array.isArray(quests.titlesOwned), `titlesOwned=${String(bad)} 修形后不是数组`).toBe(
          true,
        );
      } catch (e) {
        thrown = (e as Error).message;
      }
      expect(thrown, `titlesOwned=${String(bad)} 让 player.sanitize 抛错`).toBeNull();
      expect(titleId, `titlesOwned=${String(bad)} 不该成为拥有凭据`).toBeNull();
    }
  });

  it("守卫：合法数组里确实拥有的真实称号不被误伤", () => {
    const { player, quests } = importAndSanitize("ti_daozu", ["ti_daozu"]);
    expect(quests.titlesOwned).toContain("ti_daozu");
    expect(player.titleId, "合法拥有的称号应当保留").toBe("ti_daozu");
    expect(titleDef("ti_daozu"), "称号表里应有这一顶 —— 否则本条在空转").toBeDefined();
  });

  it("守卫：未知称号仍在 player.sanitize 里被清掉", () => {
    const { player } = importAndSanitize("ti_nope", ["ti_churu"]);
    expect(player.titleId, "未知 id 与未拥有 id 同一道门").toBeNull();
  });
});
