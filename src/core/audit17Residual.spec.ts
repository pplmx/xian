/**
 * 第十七轮审计（人物/名号/图鉴/建号/导航）已修项 D1~D7 的回归。
 */
import { describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { readSource } from "@/test/readSource";
import { buildIdentity, MIN_RISK_SAMPLES } from "./identityService";
import { useQuestsStore } from "@/stores/quests";

describe("D1 修行画像 riskBias", () => {
  it("样本不足或只有破境时不给结论；击杀远多于历练才判 gamble", () => {
    setActivePinia(createPinia());
    const quests = useQuestsStore();
    quests.inc("breakthroughs", 1);
    expect(buildIdentity().traits.riskBias, "仅破境一次就成 gamble").toBeNull();
    quests.inc("kills", 1);
    expect(buildIdentity().traits.riskBias).toBeNull();
    quests.inc("kills", MIN_RISK_SAMPLES);
    expect(quests.counter("explores")).toBe(0);
    expect(buildIdentity().traits.riskBias, "explores=0 时仍被判 gamble").toBe("steady");
    quests.inc("explores", 1);
    expect(buildIdentity().traits.riskBias).toBe("gamble");
  });
});

describe("D2 藏珍「全谱已成」只在真全成时", () => {
  it("以 doneCount 与总数比较，不以候追为空判", () => {
    const view = readSource("src/views/CollectionView.vue");
    expect(view).toContain(
      "const allAchieved = computed(() => doneCount.value === ACHIEVEMENTS.length)",
    );
    expect(view).toContain("achievementLeadFact");
    expect(view).toContain("余 ${restAchievements.value} 枚未成");
    expect(view, "仍用候追为空当全成").not.toContain(
      "nearestAchievements.length > 0 ? `${nearestAchievements.length} 枚候追` : '全谱已成'",
    );
  });
});

describe("D3 名号谱开谱提示随佩印态", () => {
  it("未佩印/未拥有时不说「首行是佩印」", () => {
    const view = readSource("src/views/TitlesView.vue");
    expect(view).toContain("首行是佩印");
    expect(view).toContain("ownedCount.value > 0");
    expect(view).toContain("首条是未得");
  });
});

describe("D4 册名统一为三生录", () => {
  it("玄枢图/人物页入口写三生录，旧称留作关键词可搜", () => {
    const nav = readSource("src/ui/navigation.ts");
    expect(nav).toContain('label: "三生录"');
    expect(nav).not.toContain('label: "轮回录"');
    expect(nav).toContain('"轮回录", "修仙录"');
    const char = readSource("src/views/CharacterView.vue");
    expect(char).toContain('title="三生录"');
    expect(char).not.toContain('title="修仙录"');
  });
});

describe("D5 两处流派同源", () => {
  it("人物页与修行画像都读 permanentMods", () => {
    expect(readSource("src/views/CharacterView.vue")).toContain(
      "detectBuild(player.permanentMods)",
    );
    expect(readSource("src/core/identityService.ts")).toContain(
      "detectBuild(player.permanentMods)",
    );
  });
});

describe("D6 返回按钮文案与落点同源", () => {
  it("有站内来路且不是父册时显示「返回」", () => {
    const header = readSource("src/components/common/FolioPageHeader.vue");
    expect(header).toContain("const backText = computed");
    expect(header).toContain('return norm(back) === norm(parentHref) ? props.backLabel : "返回";');
    expect(header).toContain("← {{ backText }}");
  });
});

describe("D7 道途数量文案不再写死七道", () => {
  it("玄枢图与首页目标提示改「诸道」", () => {
    expect(readSource("src/ui/navigation.ts")).toContain("诸道择一与本世道途");
    expect(readSource("src/core/goal.ts")).toContain("诸道各有一得");
    expect(readSource("src/core/goal.ts")).not.toContain("七道各有一得");
  });
});

describe("B2 重置确认世号与全站一致", () => {
  it("lifeText 用 count + 1", () => {
    expect(readSource("src/views/SettingsView.vue")).toContain("lifeText: `第 ${lives + 1} 世`");
  });
});

describe("第十七轮边界 B1/B3 收口", () => {
  it("画像副题/悟道在截断时说明「另有 N 未列」，不再静默切片", () => {
    const svc = readSource("src/core/identityService.ts");
    expect(svc).toContain("fortunesTotal: takenFortunes.length");
    expect(svc).toContain("branchesTotal: allBranches.length");
    const dialog = readSource("src/components/character/IdentityDialog.vue");
    expect(dialog).toContain("未列");
    expect(dialog).toContain("identity.roots.fortunesTotal > identity.roots.fortunes.length");
  });

  it("名号/灵兽双契总览不再用未集齐当朱点（常亮非待办）", () => {
    const view = readSource("src/views/TitlesView.vue");
    expect(view).not.toContain("dot: !titleMeter.value.complete");
    expect(view).not.toContain("dot: !petMeter.value.complete");
  });
});
