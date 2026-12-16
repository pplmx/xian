/**
 * 第十五轮审计（市集/师徒）已修项 D1 / D2 / B1 的源判据。
 */
import { describe, expect, it } from "vite-plus/test";
import { readSource } from "@/test/readSource";
import { mentorAffinityBand, mentorAffinityText } from "./mentorService";

describe("D1 令面水位文案与存底格同口径", () => {
  it("案头一令不再把库存/水位拼成裸斜杠", () => {
    const view = readSource("src/views/ApprenticeView.vue");
    expect(view).toContain("${formatGN(row.stock)} · 水位 ${formatGN(row.waterline)}");
    expect(view, "令面仍用裸斜杠").not.toContain(
      "${formatGN(row.stock)}/${formatGN(row.waterline)}",
    );
  });
});

describe("D2 市集摊签列出差额", () => {
  it("行囊满时给出腾位格数，兼报灵石短差", () => {
    const view = readSource("src/views/MarketView.vue");
    expect(view).toContain("BAG_CAPACITY");
    expect(view).toContain("行囊已满 · 尚差 ${bagShort()} 格");
    expect(view).toContain("行囊已满 · 尚差 ${formatGN(stoneShort(slot.price))} 石");
    expect(view).toContain("function bagShort(): number");
    expect(view).toContain("inventory.bagItems.length - BAG_CAPACITY + 1");
  });
});

describe("B1 悬赏空板与章首同词", () => {
  it("市桥图说写「赏 空着」，不再写「赏 已尽」", () => {
    const src = readSource("src/components/market/MarketArcade.vue");
    expect(src).toContain('"赏 空着"');
    expect(src).toContain('"赏 已交完"');
    expect(src).toContain("bountiesAllClaimed");
    expect(src).not.toContain('"赏 已尽"');
  });
});

describe("B6 师承契合显示与档位同源", () => {
  it("0.2027 / 0.1976 都显示 0.20 且同为「平平」；越显示阈值才判相合", () => {
    expect(mentorAffinityText(0.2027)).toBe("0.20");
    expect(mentorAffinityText(0.1976)).toBe("0.20");
    expect(mentorAffinityText(0.205), "显示与档位必须用同一次舍入").toBe("0.21");
    expect(mentorAffinityBand(0.2027)).toBe("平平");
    expect(mentorAffinityBand(0.1976)).toBe("平平");
    expect(mentorAffinityBand(0.205)).toBe("相合");
    expect(mentorAffinityBand(-0.2027)).toBe("平平");
    expect(mentorAffinityBand(-0.206)).toBe("相悖");
  });

  it("MentorDialog 与 mentorVerdict 共用同一档位函数", () => {
    const dialog = readSource("src/components/character/MentorDialog.vue");
    expect(dialog).toContain("mentorAffinityBand(mentorVer.value?.affinity ?? 0)");
    expect(dialog).toContain("mentorAffinityText(mentorVer.affinity)");
    expect(dialog).toContain("'is-qing': affinityBand === '相合'");
    const svc = readSource("src/core/mentorService.ts");
    expect(svc).toContain("const band = mentorAffinityBand(affinity)");
  });
});

describe("B2 只读页空货架不再报换货时钟", () => {
  it("只读态给出只读说明，不承诺时辰到自换新", () => {
    const view = readSource("src/views/MarketView.vue");
    expect(view).toContain("本页只读 —— 货架空着，回主标签页换货。");
    expect(view).toContain("saveReader ? '只读' : `换货 ${formatCountdown(remainingSec)}`");
    expect(view).toContain(
      'if (saveReader.value) {\n    return {\n      tab: "shelf" as const,\n      mark: "只读",',
    );
    expect(view).toContain('if (saveReader.value) {\n    return { label: "只读", text: "本页只读"');
  });
});
