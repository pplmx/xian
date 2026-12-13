/**
 * 事件赠礼的池子必须与玩家境界相称。
 *
 * ## 历史缺陷（commit 1604bb4d）
 *
 * `core/eventEngine` 的随机赠灵兽原本只排除 `immortal` / `divine`，然后均匀抽。
 * 池 25 只里 `heaven` 占 24% —— **境界 0 的玩家与境界 20 的玩家同一个池子**，
 * 刚入门就有四分之一概率白捡一只天品灵兽。修复抽出 `randomGiftPets(owned, major)`：
 * 品阶 rank 不许超过 `spirit.rank + floor(major / 3)`（每 3 境放一档）。
 *
 * ## 另一处同形状缺陷（commit 92a0d159）
 *
 * 机缘（`FORTUNE_EVENTS`）按**境界带**过滤后，赤炎火域（境界 2）一条都抽不到：
 * 那处唯一的 fire 标签机缘写着 `minRealm: 3`。标签池里明明有 1 条，所有判据都绿。
 * 本文件同时量「每个地域的带内可用机缘不少于 1」，把「写了」与「够得着」分开。
 */
import { expect, describe, it } from "vite-plus/test";
import { PETS } from "@/data/pets";
import { qualityDef } from "@/data/qualities";
import { FORTUNE_EVENTS } from "@/data/events";
import { REGIONS } from "@/data/regions";
import { randomGiftPets } from "../eventEngine";
import { assertProperty, int } from "@/test/propertyHarness";

const SPIRIT_RANK = qualityDef("spirit").rank;

describe("际遇赠灵兽 · 池子按境界收窄", () => {
  it("池内每只灵兽的品阶都不超过境界允许的上限（旧实现：境 0 可抽天品）", () => {
    expect(() =>
      assertProperty<{ major: number; owned: string[] }>({
        name: "randomGiftPets 按境界收窄品阶",
        runs: 80,
        gen: (rng) => {
          const major = int(rng, 0, 20);
          const owned = PETS.filter(() => rng() < 0.2).map((p) => p.id);
          return { major, owned };
        },
        check: ({ major, owned }) => {
          const pool = randomGiftPets(new Set(owned), major);
          if (pool.length === 0) return `境界 ${major} 的赠礼池是空的 —— 判据会空转`;
          const cap = SPIRIT_RANK + Math.floor(major / 3);
          for (const pet of pool) {
            const rank = qualityDef(pet.quality).rank;
            if (rank > cap) {
              return (
                `境界 ${major} 的池子里有 ${pet.name}（${pet.quality}，第 ${rank} 档），` +
                `超过本境上限第 ${cap} 档 —— 入门就能白捡高品灵兽`
              );
            }
            if (pet.quality === "immortal" || pet.quality === "divine") {
              return `池子里出现 ${pet.name}（${pet.quality}）—— 仙/神品只能由高界事件指名发放`;
            }
            if (owned.includes(pet.id)) return `已拥有的 ${pet.name} 又进了赠礼池`;
          }
          return null;
        },
      }),
    ).not.toThrow();
  });

  it("池子随境界单调张开（低境能抽的，高境一定还能抽）", () => {
    expect(() =>
      assertProperty<{ major: number; owned: string[] }>({
        name: "randomGiftPets 随境界单调张开",
        runs: 80,
        gen: (rng) => ({
          major: int(rng, 0, 19),
          owned: PETS.filter(() => rng() < 0.15).map((p) => p.id),
        }),
        check: ({ major, owned }) => {
          const ownedSet = new Set(owned);
          const low = new Set(randomGiftPets(ownedSet, major).map((p) => p.id));
          const high = new Set(randomGiftPets(ownedSet, major + 1).map((p) => p.id));
          for (const id of low) {
            if (!high.has(id)) return `境界 ${major} 能抽到 ${id}，${major + 1} 反而抽不到`;
          }
          return null;
        },
      }),
    ).not.toThrow();
  });
});

describe("机缘可达性 · 每个地域都抽得到至少一条", () => {
  it("按境界带过滤后，没有一处地界的可用机缘是 0（旧实现：赤炎火域 0 条）", () => {
    expect(() =>
      assertProperty<{ regionId: string }>({
        name: "每个地域的带内可用机缘不少于一条",
        runs: REGIONS.length,
        gen: (rng) => ({ regionId: REGIONS[int(rng, 0, REGIONS.length - 1)]!.id }),
        check: ({ regionId }) => {
          const region = REGIONS.find((r) => r.id === regionId)!;
          const local = region.eventTags.filter((t) => t !== "general");
          const usable = FORTUNE_EVENTS.filter(
            (e) =>
              e.tags.some((t) => local.includes(t)) &&
              (e.minRealm ?? 0) <= region.minRealm &&
              (e.maxRealm ?? Infinity) >= region.minRealm,
          );
          if (usable.length === 0) {
            return `${region.name}（境界 ${region.minRealm}）一条可用机缘都没有 —— 本地标签对机缘完全无效`;
          }
          return null;
        },
      }),
    ).not.toThrow();
    // 防空转：真的量到了足够多的地域与机缘
    expect(REGIONS.length, "地域太少，判据在空转").toBeGreaterThan(40);
    expect(FORTUNE_EVENTS.length, "机缘太少，判据在空转").toBeGreaterThan(10);
  });
});
