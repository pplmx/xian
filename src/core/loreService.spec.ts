/* oxlint-disable no-console */
/**
 * 藏经阁求索回归 —— 丹方是否真的拿得到
 *
 * 这组测试守的是一条曾经断掉的路:Phase 32.6 把灵乳移出掉落池,注释里写"丹方须
 * 另行习得",而当时"另行习得"根本不存在 —— 丹方掌握度只有三个写入点,播种是
 * 一次性的、炸炉要求已能开炉、studyTick 只补已知未通的方子,没有一处能把一张
 * 掌握度为 0 的方子捡起来。于是新号这辈子只会那三张入门方,rank 4 以上的丹全是
 * 看得见炼不出的死内容。
 *
 * 所以这里不止测灵乳。真正要钉住的是那条通则:
 * **每一张写进 PILLS 的可炼丹方,都得有一条走得通的到手路径。**
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { PILLS } from "@/data/pills";
import { recipeCraft } from "@/data/crafting";
import { MAX_MAJOR } from "@/data/realms";
import { bearableRank } from "./craftability";
import {
  NEW_RECIPE_COST,
  NEW_RECIPE_START,
  STUDY_MASTERY_PER_HOUR,
  STUDY_REACH_OVER,
  seedLoreIfNeeded,
  studiableRecipes,
  studyEta,
  studyTick,
} from "./loreService";
import { useLoreStore } from "@/stores/lore";
import { useInventoryStore } from "@/stores/inventory";
import { useDongfuStore } from "@/stores/dongfu";
import { usePlayerStore } from "@/stores/player";
import { useUiStore } from "@/stores/ui";
import { useQuestsStore } from "@/stores/quests";

/** 每个用例前由 beforeEach 重新取一次 —— 与本文件逐条 `useXStore()` 是同一句 */
let player: ReturnType<typeof usePlayerStore>;
let lore: ReturnType<typeof useLoreStore>;

/**
 * 钻研资产 = 所有方子的掌握度之和 + 锅里还没喂出去的余数。
 *
 * 翻出一张新方要付 `NEW_RECIPE_COST`(0.25)却只到手 `NEW_RECIPE_START`(0.15),
 * 那 0.1 是「翻检的工钱」—— 本文件只用这个读数判「钻研量有没有被白送或被吞」,
 * 所以比的是**跨调用前后**的增量,工钱在两侧一样。
 */
function studyAssets(): number {
  return Object.values(lore.recipeLore).reduce((sum, v) => sum + v, 0) + lore.studyFrac;
}

const CRAFTABLE = PILLS.filter((p) => p.recipe);
const NOTHING_KNOWN = (): number => 0;
const rankOf = (id: string): number => {
  const def = PILLS.find((p) => p.id === id);
  return def ? (recipeCraft(def)?.rank ?? 0) : 0;
};

describe("藏经阁候选(纯函数)", () => {
  it("金丹期够得着四转的灵乳", () => {
    const ids = studiableRecipes(2, NOTHING_KNOWN).map((p) => p.id);
    expect(ids).toContain("p_lingru");
  });

  it("筑基期还够不着 —— 灵乳的准入境界与阶位都在其上", () => {
    const ids = studiableRecipes(1, NOTHING_KNOWN).map((p) => p.id);
    expect(ids).not.toContain("p_lingru");
  });

  it("已在手的方子不会被重复翻出", () => {
    const ids = studiableRecipes(2, (id) => (id === "p_lingru" ? NEW_RECIPE_START : 0)).map(
      (p) => p.id,
    );
    expect(ids).not.toContain("p_lingru");
  });

  it("先易后难:候选按阶位升序,同阶按准入境界升序", () => {
    const list = studiableRecipes(5, NOTHING_KNOWN);
    expect(list.length).toBeGreaterThan(3);
    for (let i = 1; i < list.length; i += 1) {
      const prev = list[i - 1]!;
      const cur = list[i]!;
      const dr = rankOf(cur.id) - rankOf(prev.id);
      expect(dr).toBeGreaterThanOrEqual(0);
      if (dr === 0) expect(cur.minRealm).toBeGreaterThanOrEqual(prev.minRealm);
    }
  });

  it('候选一律未超出"够一够能到"的阶位', () => {
    for (let major = 0; major <= 9; major += 1) {
      const ceiling = bearableRank(major) + STUDY_REACH_OVER;
      for (const p of studiableRecipes(major, NOTHING_KNOWN)) {
        expect(rankOf(p.id)).toBeLessThanOrEqual(ceiling);
        expect(p.minRealm).toBeLessThanOrEqual(major);
      }
    }
  });

  it("无死内容:每一张可炼丹方都终有翻到之日", () => {
    const reachable = new Set<string>();
    for (let major = 0; major <= MAX_MAJOR; major += 1) {
      for (const p of studiableRecipes(major, NOTHING_KNOWN)) reachable.add(p.id);
    }
    const dead = CRAFTABLE.filter((p) => !reachable.has(p.id)).map((p) => `${p.name}(${p.id})`);
    expect(dead).toEqual([]);
    expect(reachable.size).toBe(CRAFTABLE.length);
  });
});

describe("藏经阁钻研(挂机推演)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    player = usePlayerStore();
    lore = useLoreStore();
  });

  /** 挂机若干小时,返回灵乳到手时已耗的时辰数;始终未到手返回 null */
  function hoursUntil(
    id: string,
    libraryLv: number,
    major: number,
    capHours: number,
  ): number | null {
    const player = usePlayerStore();
    player.major = major;
    useDongfuStore().setLevel("library", libraryLv);
    seedLoreIfNeeded();
    const lore = useLoreStore();
    expect(lore.recipeMastery(id)).toBe(0);
    for (let h = 1; h <= capHours; h += 1) {
      studyTick(3600);
      if (lore.recipeMastery(id) > 0) return h;
    }
    return null;
  }

  it("金丹期挂机终能翻出灵乳的方子", () => {
    const hours = hoursUntil("p_lingru", 6, 2, 400);
    expect(hours).not.toBeNull();
    // 拿得到只是及格线;还得在放置游戏说得过去的时长内拿到,否则与死内容无异
    expect(hours!).toBeLessThanOrEqual(80);
    console.log(`  灵乳丹方:六级藏经阁 · 金丹期,约 ${hours} 个时辰到手`);
  });

  it("新翻出的方子只是抄下来了:掌握度只按钻研量长,不会翻出即通", () => {
    player.major = 1;
    useDongfuStore().setLevel("library", 4);
    seedLoreIfNeeded();
    const beforeKnown = lore.knownRecipeCount;
    const before = studyAssets();

    studyTick(3600 * 24);
    expect(lore.knownRecipeCount, "一夜连一张新方都没翻出来").toBeGreaterThan(beforeKnown);
    // 一整夜之后仍有半生方子要靠后续钻研:翻出不是「秒通」
    const fresh = Object.entries(lore.recipeLore).find(([, v]) => v > 0 && v < 1);
    expect(fresh, "翻出即通 —— 「读通」这一层就没了").toBeDefined();
    // 掌握度总量只随时长涨:4 级藏经阁 0.2/h × 24h;大 dt 不能白送
    // (每翻出一张要付 0.1 的「翻检工钱」:0.25 成本只到手 0.15 掌握度)
    const fee = 0.1 * (lore.knownRecipeCount - beforeKnown);
    expect(studyAssets() - before + fee, "钻研量被白送或被吞").toBeCloseTo(0.2 * 24, 6);
  });

  it("新翻到的方子同时进丹方录 —— 知道了名字,图鉴不该还遮成 ???", () => {
    player.major = 1;
    useDongfuStore().setLevel("library", 4);
    seedLoreIfNeeded();
    const quests = useQuestsStore();
    const before = new Set(Object.keys(lore.recipeLore).filter((id) => lore.recipeMastery(id) > 0));

    studyTick(3600 * 24);

    const learned = Object.keys(lore.recipeLore).find(
      (id) => lore.recipeMastery(id) > 0 && !before.has(id),
    );
    expect(learned, "这一拍应翻出一张新方").toBeDefined();
    expect(quests.collections.pill).toContain(learned);
  });

  it("新档播种的入门丹方同时进丹方录 —— 会炼与已录不许分家", () => {
    player.major = 0;
    seedLoreIfNeeded();

    const quests = useQuestsStore();
    expect(quests.collections.pill).toEqual(
      expect.arrayContaining(["p_jvqisan", "p_jvqidan", "p_huichun"]),
    );
  });

  it("旧档已有掌握度但漏了收录,播种时一并自愈", () => {
    lore.recipeLore = { p_lingru: 0.5 };
    lore.seeded = true;

    seedLoreIfNeeded();

    expect(useQuestsStore().collections.pill).toContain("p_lingru");
  });

  it("旧档背包里已有丹药但漏了收录,启动时一并自愈", () => {
    useInventoryStore().addPill("p_jvqidan", 1);
    useLoreStore().seeded = true;

    seedLoreIfNeeded();

    expect(useQuestsStore().collections.pill).toContain("p_jvqidan");
  });

  it("一拍只办一件事;大 dt 等价于同长的逐拍,不白送钻研量", () => {
    player.major = 3;
    useDongfuStore().setLevel("library", 12);
    seedLoreIfNeeded();
    const beforeKnown = lore.knownRecipeCount;

    // 1s 心跳只攒进 ~1.7e-4 份:至多办一件
    studyTick(1);
    expect(lore.knownRecipeCount, "1s 心跳翻出了不止一张").toBeLessThanOrEqual(beforeKnown + 1);

    // 大 dt 不再是「只办一件」:它等于同长的逐拍,件数受攒下的钻研量约束
    const beforeAssets = studyAssets();
    studyTick(3600);
    const actions = lore.knownRecipeCount - beforeKnown;
    // 1 份×0.6 的钻研量:掌握度增量 + 翻检工钱(每张 0.1)应恰为 0.6
    expect(studyAssets() - beforeAssets + 0.1 * actions, "1h 的钻研量对不上").toBeCloseTo(0.6, 6);
    expect(
      actions,
      `1h 只攒了 0.6 份,却翻读了 ${actions} 张 —— 大 dt 白送了进度`,
    ).toBeLessThanOrEqual(Math.floor(0.6 / NEW_RECIPE_COST) + 2);
  });

  it("临近完成的方子吃不下的钻研不蒸发:缺口之外接着办下一件", () => {
    player.major = 1;
    useDongfuStore().setLevel("library", 4);
    // 唯一一张未通方子只剩 0.001 缺口,锅中蓄了 0.5 —— 修复前整袋倒进 clamp 到 1,
    // studyFrac 归零,0.499 的钻研蒸发;修复后只消费缺口,盈余接着翻下一张
    lore.recipeLore = { p_jvqidan: 0.999 };
    lore.studyFrac = 0.5;
    const beforeKnown = lore.knownRecipeCount;
    studyTick(0.001); // dt 极小,累计增量可忽略
    expect(lore.recipeMastery("p_jvqidan")).toBeCloseTo(1, 6);
    // 盈余没有被清零:它接着翻出了下一张方子,剩下的接着喂进那张
    expect(lore.knownRecipeCount, "盈余没有去处 —— 被整袋倒掉了").toBe(beforeKnown + 1);
    expect(studyAssets(), "读通 + 新方掌握度加起来不足,盈余蒸发了").toBeGreaterThan(1.35);
  });

  it("丹方读通要有一声 —— 完成不静默(与翻出新方/灵材通晓同族)", () => {
    // 翻出新方有 rare toast、灵材通晓有 rare toast、敌人洞悉有 rare toast,
    // 唯独丹方读通(钻研把 mastery 喂到 1)静默 —— 挂机几小时的那声完成感漏了。
    player.major = 1;
    useDongfuStore().setLevel("library", 4);
    useUiStore(); // 接上通知落点(notify 的 sink 在 ui store setup 时挂,不激活则静默丢弃)
    lore.recipeLore = { p_jvqidan: 0.999 };
    lore.studyFrac = 0.5;
    studyTick(0.001);
    expect(lore.recipeMastery("p_jvqidan")).toBe(1);
    const texts = useUiStore()
      .toasts.map((t) => t.text)
      .join("\n");
    expect(texts, "读通要报方名").toContain("聚气丹");
    expect(texts, "读通要报「通晓」").toContain("通晓");
    // 与灵材通晓同一档:这是过程性里程碑,不是掉落,走 rare
    const hit = useUiStore().toasts.find((t) => t.text.includes("聚气丹"));
    expect(hit?.kind).toBe("rare");
  });

  it("架上无书可读时钻研量归零,不会无限膨胀", () => {
    player.major = 0;
    useDongfuStore().setLevel("library", 3);
    seedLoreIfNeeded();
    // 炼气期够得着的方子拢共就那几张,翻通之后再攒也无处可用
    const total =
      studiableRecipes(0, (id) => lore.recipeMastery(id)).length + lore.knownRecipeCount;
    for (let h = 0; h < 300; h += 1) studyTick(3600);
    expect(lore.knownRecipeCount).toBe(total);
    expect(lore.studyFrac).toBe(0);
  });

  it("未建藏经阁则毫无进展 —— 这条路要先修出来", () => {
    player.major = 5;
    seedLoreIfNeeded();
    const before = lore.knownRecipeCount;
    for (let h = 0; h < 100; h += 1) studyTick(3600);
    expect(lore.knownRecipeCount).toBe(before);
    expect(lore.studyFrac).toBe(0);
  });
});

describe("藏经阁翻检概况(studyEta)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    player = usePlayerStore();
    lore = useLoreStore();
  });

  it("未建藏经阁:无事可报 → null", () => {
    expect(studyEta()).toBeNull();
  });

  it("手头有半生方子:在补熟那张,时间 = (缺口 − 锅余) ÷ 现速", () => {
    player.major = 2;
    useDongfuStore().setLevel("library", 6);
    lore.addRecipeMastery("p_lingru", 0.5);
    lore.studyFrac = 0.1;
    const eta = studyEta()!;
    expect(eta.readingId).toBe("p_lingru");
    expect(eta.nextIsNew).toBe(false);
    const rate = (6 * STUDY_MASTERY_PER_HOUR) / 3600;
    expect(eta.nextInSec).toBeCloseTo((1 - 0.5 - 0.1) / rate, 6);
  });

  it("都在手且还有方子可翻:下一件事是求索新方", () => {
    player.major = 2;
    useDongfuStore().setLevel("library", 5);
    // 把够得着的都补到通晓,独留灵乳一张未启(灵乳 minRealm 2,金丹期够得着)—— 于是架上还有书
    for (const p of CRAFTABLE) {
      if (p.id === "p_lingru") continue;
      if (p.minRealm > player.major) continue;
      const rank = recipeCraft(p)?.rank ?? Number.MAX_SAFE_INTEGER;
      if (rank <= bearableRank(player.major) + STUDY_REACH_OVER) lore.addRecipeMastery(p.id, 1);
    }
    const eta = studyEta()!;
    expect(eta.readingId).toBeNull();
    expect(eta.nextIsNew).toBe(true);
    const rate = (5 * STUDY_MASTERY_PER_HOUR) / 3600;
    expect(eta.nextInSec).toBeCloseTo(NEW_RECIPE_COST / rate, 6);
  });
});
