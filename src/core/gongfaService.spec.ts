import { describe, it, expect, beforeEach } from "vite-plus/test";
import { setActivePinia, createPinia } from "pinia";
import { GONGFA } from "@/data/gongfa";
import {
  gongfaUpgradeCost,
  learnGongfa,
  learnRandomGongfa,
  planGongfaUpgradeAll,
  syncLearnedGongfa,
  upgradeGongfaAll,
} from "./gongfaService";
import { useCultivationStore } from "@/stores/cultivation";
import { useQuestsStore } from "@/stores/quests";
import { useResourcesStore } from "@/stores/resources";

/** 每个用例前由 beforeEach 重新取一次 —— 与本文件逐条 `useXStore()` 是同一句 */
let cultivation: ReturnType<typeof useCultivationStore>;

describe("功法习得漏斗", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    cultivation = useCultivationStore();
  });

  it("首次习得同时写功法、图鉴与计数,重复习得不再记账", () => {
    const quests = useQuestsStore();

    expect(learnGongfa("m_taixuan")).toBe(true);
    expect(cultivation.learned.m_taixuan).toBe(1);
    expect(quests.collections.gongfa).toContain("m_taixuan");
    expect(quests.counter("gongfaLearned")).toBe(1);

    expect(learnGongfa("m_taixuan")).toBe(false);
    expect(quests.collections.gongfa).toEqual(["m_taixuan"]);
    expect(quests.counter("gongfaLearned")).toBe(1);
  });

  it("随机习得走同一漏斗,指定与抽取两条分支都不漏记", () => {
    const quests = useQuestsStore();

    expect(learnRandomGongfa("m_lihuo")?.name).toBe("离火焚天诀");
    expect(quests.collections.gongfa).toContain("m_lihuo");
    expect(quests.counter("gongfaLearned")).toBe(1);

    // 返回的是**那一部**而不只是名字:调用方要靠它取品阶(提示条上的印)
    const randomDef = learnRandomGongfa();
    expect(randomDef, "随机习得必须返回功法库里真实存在的一部").toBeDefined();
    expect(GONGFA).toContainEqual(randomDef);
    expect(quests.collections.gongfa).toContain(randomDef!.id);
    expect(quests.counter("gongfaLearned")).toBe(2);
  });

  it("旧档只补未录功法,重复补账不把计数越垒越高", () => {
    const quests = useQuestsStore();
    cultivation.learn("m_taixuan");
    cultivation.learn("m_lihuo");
    quests.collect("gongfa", "m_taixuan", { life: 1, age: 0 });
    quests.inc("gongfaLearned");

    expect(syncLearnedGongfa()).toBe(1);
    expect(quests.collections.gongfa).toEqual(["m_taixuan", "m_lihuo"]);
    expect(quests.counter("gongfaLearned")).toBe(2);

    expect(syncLearnedGongfa()).toBe(0);
    expect(quests.counter("gongfaLearned")).toBe(2);
  });
});

describe("功法进修", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    cultivation = useCultivationStore();
  });

  it("修到顶:一次修到圆满,层数到上限、逐层同账", () => {
    const resources = useResourcesStore();
    const def = GONGFA[0]!;
    cultivation.learn(def.id);
    cultivation.learned[def.id] = 3; // 从第 3 层开修
    const wudaoBefore = 1_000_000;
    const pageBefore = 1_000_000;
    resources.wudao = wudaoBefore;
    resources.page = pageBefore;
    const plan = planGongfaUpgradeAll(def.id);
    expect(plan).toEqual({
      fromLevel: 3,
      toLevel: def.maxLevel,
      count: def.maxLevel - 3,
      wudao: expect.any(Number),
      page: expect.any(Number),
      ended: "max",
    });
    const res = upgradeGongfaAll(def.id);
    expect(res.ended).toBe("max");
    expect(cultivation.learned[def.id]).toBe(def.maxLevel);
    expect(res.count).toBe(def.maxLevel - 3);
    expect(res).toEqual(plan);
    // 花了账,但没有越权掏到负数
    expect(resources.wudao).toBeGreaterThanOrEqual(0);
    expect(resources.page).toBeGreaterThanOrEqual(0);
    expect(res.wudao).toBe(wudaoBefore - resources.wudao);
    expect(res.page).toBe(pageBefore - resources.page);
  });

  it("修到顶料尽止:预告与实际都只修买得起的那层,不越权烧", () => {
    const resources = useResourcesStore();
    const def = GONGFA[0]!;
    cultivation.learn(def.id);
    cultivation.learned[def.id] = 2;
    const first = gongfaUpgradeCost(def.id)!;
    resources.wudao = first.wudao;
    resources.page = first.page;
    const plan = planGongfaUpgradeAll(def.id);
    expect(plan).toEqual({
      fromLevel: 2,
      toLevel: 3,
      count: 1,
      wudao: first.wudao,
      page: first.page,
      ended: "broke",
    });
    const res = upgradeGongfaAll(def.id);
    expect(res.ended).toBe("broke");
    expect(res).toEqual(plan);
    expect(cultivation.learned[def.id]).toBe(plan.toLevel);
    expect(resources.wudao).toBeGreaterThanOrEqual(0);
    expect(resources.page).toBeGreaterThanOrEqual(0);
    expect(resources.wudao).toBe(0);
    expect(resources.page).toBe(0);
  });
});
