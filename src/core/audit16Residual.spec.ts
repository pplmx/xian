/**
 * 第十六轮审计（构筑/器魂）已修项 D1/D2/D3/D6/D7/D8 的回归。
 */
import { describe, expect, it } from "vite-plus/test";
import { readSource } from "@/test/readSource";
import { ARTIFACTS } from "@/data/artifacts";
import { buildGapPercent } from "@/ui/buildGapText";
import { artifactBeatIsRedundant, artifactBeatText } from "@/ui/artifactBeat";

describe("D1 法宝节拍不重复、图鉴不偷省", () => {
  it("desc 已写节拍的 24 件判为重复；无相念珠 desc 无「常在」不判重复", () => {
    for (const def of ARTIFACTS) {
      const desc = def.active?.desc ?? "";
      const beat = artifactBeatText(def);
      if (desc.includes(beat)) expect(artifactBeatIsRedundant(def)).toBe(true);
    }
    const always = ARTIFACTS.find((a) => artifactBeatText(a) === "随身常在")!;
    expect(always.active?.desc ?? "").not.toContain("常在");
    expect(artifactBeatIsRedundant(always)).toBe(false);
    const panel = readSource("src/components/inventory/ArtifactPanel.vue");
    expect(panel).toContain("!artifactBeatIsRedundant(row.def)");
    const codex = readSource("src/ui/codex.ts");
    expect(codex).toContain(
      'artifactBeatIsRedundant(def) ? "" : `节拍 · ${artifactBeatText(def)}`',
    );
  });
});

describe("D2 只重铸/封存不报「尘×0 · 灵石 0」", () => {
  it("investedCost 仅在 level>0 时给；另有重铸/封存说明", () => {
    const view = readSource("src/views/SoulsView.vue");
    expect(view).toContain("invested && inst.level > 0 ? enhanceInvested(inst) : null");
    expect(view).toContain("此器已重铸或封存,入炉将一并失去这些记录。");
  });
});

describe("D3/D6/D7/D8 文案与上限口径", () => {
  it("旧筑对照改「诸天局面」，不再写四天", () => {
    for (const file of [
      "src/views/BuildView.vue",
      "src/components/equipment/EquipWhatIfPanel.vue",
      "src/core/lab.ts",
    ]) {
      expect(readSource(file), `${file} 仍写四天`).not.toContain("四天局面");
    }
    expect(readSource("src/views/BuildView.vue")).toContain("看诸天局面各有何异");
  });

  it("凝炼台空态与章法按六路主导词条，不再说「任何词条」", () => {
    const view = readSource("src/views/SoulsView.vue");
    expect(view).toContain("没有六路主导词条的法器都入不得炉");
    expect(view).toContain("挑一件带六路主导词条的法器入炉");
    expect(view).not.toContain("或无任何词条的法器都入不得炉");
  });

  it("回补封顶走 alreadyCapped 文案，不印 100% → 100%", () => {
    const panel = readSource("src/components/inventory/ArtifactPanel.vue");
    expect(panel).toContain("const healCapped = gain.heal.capped");
    expect(panel).toContain("回补已至上限(${formatPercent(gain.heal.to)}),祭炼只涨被动");
  });

  it("追云/先手规则文案用「先手判定」而非「速度」", () => {
    expect(readSource("src/data/endgame.ts")).toContain("敌方先手判定 +20%");
    expect(readSource("src/data/endgame.ts")).toContain("己方先手判定 +8%");
    expect(readSource("src/data/pacts.ts")).toContain("敌方先手判定 +20%");
    expect(readSource("src/data/mutators.ts")).toContain("敌人先手判定 +25%");
  });
});

describe("D4/D9 旧筑对照基准与换装卸空槽", () => {
  it("旧筑对照今侧也走天界快照（含器魂），与道痕冻结侧同基准", () => {
    const view = readSource("src/views/BuildView.vue");
    expect(view).toContain("compareSnaps(\n    buildPlayerSnap(true),");
    expect(view).not.toContain("compareSnaps(buildPlayerSnap(),");
  });

  it("旧快照只补不脱（既有守卫）在界面上写明，不再被读成整套还原", () => {
    const view = readSource("src/views/BuildView.vue");
    expect(view).toContain("旧快照缺的装备槽不会剥下当前已穿");
    const src = readSource("src/core/loadoutService.ts");
    expect(src, "D9 已裁决：只补不脱是跨世旧快照的刻意守卫").not.toContain("wantedSlots.has(slot)");
  });
});

describe("D5 成路于来源补齐", () => {
  it("装备/悟道分支/称号/师承/灵兽/命盘都进 buildSources", () => {
    const src = readSource("src/core/buildDetect.ts");
    for (const needle of [
      "resolveEquipStats(item).mods",
      "gongfaBranchDef(bid)",
      "titleDef(player.titleId)",
      "mentorDef(player.mentor)",
      "COMPANION_SYSTEM.modsOf(player.petId)",
      "player.fateMods",
    ]) {
      expect(src, `buildSources 漏来源：${needle}`).toContain(needle);
    }
  });
});

describe("第十六轮边界 B1 契合缺口不显示 0%", () => {
  it("正缺口不足 1% 时给一位小数或 <0.1%，不写尚差 0%", () => {
    expect(buildGapPercent(0)).toBe("0%");
    expect(buildGapPercent(0.25)).toBe("25%");
    expect(buildGapPercent(0.004)).toBe("0.4%");
    expect(buildGapPercent(0.0004)).toBe("<0.1%");
    for (const file of ["src/views/BuildView.vue", "src/components/build/BuildDiscovery.vue"]) {
      const src = readSource(file);
      expect(src).toContain("buildGapPercent(");
    }
  });
});

describe("第十六轮边界 B4/B5 器魂口径与取舍弹窗", () => {
  it("合计深度注明原始和；散置形意弹窗三席满时可在此卸下一席", () => {
    const view = readSource("src/views/SoulsView.vue");
    expect(view).toContain("合计深度 ${soulPulse.totalDepth.toFixed(2)}(三枚原始和)");
    expect(view).toContain("data-soul-idle-swap");
    expect(view).toContain(':data-soul-idle-unequip="soul.uid"');
    expect(view).toContain("三席已满,先在此卸下一席:");
  });
});

describe("第十六轮边界 B2 坏档试炼记录", () => {
  it("未知试炼 id 被 sanitize 丢弃；bestRounds=0 不印「最佳 0 回/回合」", () => {
    const store = readSource("src/stores/endgame.ts");
    expect(store).toContain("if (!trialDef(id)) continue;");
    const panel = readSource("src/components/celestial/TrialPanel.vue");
    expect(panel).toContain("function trialBestText(");
    expect(panel).toContain("已破 · 暂无最佳${unit}数");
    expect(panel).not.toContain("最佳 ${endgame.trialRecords[trial.id]!.bestRounds} 回");
  });
});

describe("第十六轮边界 B3 坏档法宝超席位与快照上限", () => {
  it("inventory.sanitize 截到基础2+传承1；loadouts.sanitize 截到 MAX_LOADOUTS", () => {
    const inv = readSource("src/stores/inventory.ts");
    expect(inv).toContain("ARTIFACT_MAX_SLOTS + 1");
    expect(inv).toContain("].slice(0, ARTIFACT_MAX_SLOTS + 1)");
    const lo = readSource("src/stores/loadouts.ts");
    expect(lo).toContain("list.value = clean.slice(0, MAX_LOADOUTS)");
  });
});

describe("第十六轮边界 B4/B5 真传跨世之缘不重演、转世不丢未带走之缘", () => {
  it("starter 的继承羁绊记进 karmaInherited；resetForRebirth 扣掉继承截再判真传", () => {
    const src = readSource("src/stores/apprentice.ts");
    expect(src).toContain("karmaInherited: rebirthKarma.value");
    expect(src).toContain("appr.bond - (appr.karmaInherited ?? 0)");
    expect(src).toContain("if (apprentices.value.length === 0)");
    const svc = readSource("src/core/apprenticeService.ts");
    expect(svc).toContain("karmaInherited?: number;");
  });
});
