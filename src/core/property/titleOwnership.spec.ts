/**
 * 称号佩戴 —— 未拥有的称号不许被结算当成真的。
 *
 * ## 历史缺陷（commit 9a66cf15）
 *
 * `titleMods` 会把「佩戴中称号」的词条并进 `finalStats`，却不检查拥有权；
 * 而名号页又把未拥有的那行锁死、没有「卸下」按钮。于是一份坏档 / 越权直写
 * （`titleId` 指向一个真实存在但从未获得的称号）可以永久戴着它吃加成。
 *
 * 修复在 `sanitize()` 里补了与「幽灵 id」同一条纪律：已知 id 但不在
 * `titlesOwned` 里 → 清成 null；合法拥有的称号保留。
 *
 * 本属性用随机称号与随机拥有集合，把「佩/藏/未」三态折成一条：
 * 佩戴后的 `sanitize()` 必须让 titleId 恰好等于「拥有的那个 id，否则 null」。
 * 旧实现只清未知 id，未拥有的真实称号会留在身上。
 */
import { expect, describe, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { TITLES } from "@/data/titles";
import { usePlayerStore } from "@/stores/player";
import { useQuestsStore } from "@/stores/quests";
import { assertProperty, int } from "@/test/propertyHarness";

interface TitleCase {
  titleId: string;
  owned: string[];
}

describe("称号 · 佩戴未拥有必须被清理", () => {
  it("sanitize 后 titleId 只可能是已拥有的那个，否则为 null（旧实现：真实未拥有称号留在身上）", () => {
    expect(() =>
      assertProperty<TitleCase>({
        name: "未拥有的称号不许佩戴",
        runs: 60,
        gen: (rng) => {
          const titleId = TITLES[int(rng, 0, TITLES.length - 1)]!.id;
          const owned = TITLES.filter(() => rng() < 0.35)
            .map((t) => t.id)
            .filter((id) => id !== titleId);
          return { titleId, owned };
        },
        check: ({ titleId, owned }) => {
          setActivePinia(createPinia());
          const player = usePlayerStore();
          player.initCharacter("名号探针", { roots: [] } as never);
          const quests = useQuestsStore();
          quests.$patch({ titlesOwned: owned });

          // 坏档 / 越权直写：戴上一顶未获得却真实存在的称号
          player.setTitle(titleId);
          player.sanitize();
          if (player.titleId !== null) {
            return (
              `未拥有的称号「${titleId}」在 sanitize 后仍戴着 —— ` +
              "结算会把它的词条并进面板，而名号页没有「卸下」按钮"
            );
          }

          // 正常路径：先拥有再佩戴，不许误伤
          quests.$patch({ titlesOwned: [titleId] });
          player.setTitle(titleId);
          player.sanitize();
          if (player.titleId !== titleId) {
            return `已拥有的称号「${titleId}」被 sanitize 误清了`;
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(TITLES.length, "称号表为空 —— 判据在空转").toBeGreaterThan(20);
  });
});
