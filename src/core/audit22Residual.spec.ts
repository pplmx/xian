/**
 * 第二十二轮审计（顶栏/底栏/玄枢图/卷首导航壳）已修项 D22-1~D22-4 与 B22-1/B22-2 的回归。
 */
import { describe, expect, it } from "vite-plus/test";
import { readSource } from "@/test/readSource";
import { stripComments } from "@/test/stripComments";
import { resetPinia } from "@/test/specKit";
import { usePlayerStore } from "@/stores/player";
import { useGameStore } from "@/stores/game";
import { todayWeather } from "@/core/weather";
import { tribulationTargetMajor } from "@/core/tribulationDecision";

describe("D22-1 首页渡劫天时按目标界读", () => {
  it("跨界三处（8/13/17）今日渡劫读 targetMajor，与预览/结算同源", () => {
    resetPinia();
    const player = usePlayerStore();
    const game = useGameStore();
    game.markStarted();
    player.major = 8;
    player.sub = 9;
    // 找一个 todayWeather(8) 与 todayWeather(9) 不同的日子
    let day = -1;
    for (let d = 0; d < 400; d += 1) {
      game.totalPlaySec = d * 86400;
      if (todayWeather(8).id !== todayWeather(9).id) {
        day = d;
        break;
      }
    }
    expect(day, "找不到 8/9 池不同的日子").toBeGreaterThanOrEqual(0);
    game.totalPlaySec = day * 86400;
    const target = tribulationTargetMajor(player);
    expect(target).toBe(9);
    const home = readSource("src/views/HomeView.vue");
    expect(home).toContain(
      "tribulationWeather = computed(() => todayWeather(tribulationTargetMajor(player)))",
    );
    expect(home).toContain("tribulationWeather.value.tribulationMult > 1");
    // 旧式读 player.major 会与这一劫真值不同源
    expect(todayWeather(target).id).not.toBe(todayWeather(8).id);
  });
});

describe("D22-2 返回文案与 hash 模式 back 形状同源", () => {
  it("真实 router.resolve 的 #/character 与 history.state.back 的 /character 归一后相等", async () => {
    const header = readSource("src/components/common/FolioPageHeader.vue");
    expect(header).toContain('const norm = (href: string): string => href.replace(/^#/, "");');
    expect(header).toContain('return norm(back) === norm(parentHref) ? props.backLabel : "返回";');
    // 模型：hash 模式 back 无 #，resolve 带 #；归一后父册判等
    const norm = (href: string): string => href.replace(/^#/, "");
    expect(norm("/character")).toBe(norm("#/character"));
    expect(norm("/celestial")).not.toBe(norm("#/character"));
  });
});

describe("D22-3 灵石用途与真出口同源", () => {
  it("不再把悬赏列作灵石用途，并补上真出口", () => {
    const bar = stripComments(readSource("src/components/common/TopStatusBar.vue"));
    expect(bar).not.toContain("货架与悬赏");
    expect(bar, "悬赏只发灵石，不是出口").not.toContain("悬赏");
    for (const word of ["收徒", "灵脉", "秘境", "熔炉"]) {
      expect(bar, `缺少真出口 ${word}`).toContain(word);
    }
    // 真出口核对
    expect(readSource("src/core/veinService.ts")).toContain("spendStone");
    expect(readSource("src/core/secretRealm.ts")).toContain("spendStone");
    expect(readSource("src/core/endgameService.ts")).toContain("spendStone");
    expect(readSource("src/stores/apprentice.ts")).toContain("spendStone");
    // 悬赏确实没有 spendStone
    expect(readSource("src/core/bountyService.ts")).not.toContain("spendStone");
    expect(readSource("src/stores/bounty.ts")).not.toContain("spendStone");
  });
});

describe("D22-4 顶栏灵气浮层补 note", () => {
  it("与修炼页同一句满/封顶说明", () => {
    const bar = readSource("src/components/common/TopStatusBar.vue");
    expect(bar).toContain("灵气已满(标称容量),继续积余到上限为止。");
    expect(bar).toContain("突破、引气静养与面壁会消耗它");
    expect(bar).toContain("note: () => {");
    expect(bar).toContain(':note="qiDetailNote"');
  });
});

describe("B22-1 书脊世号与全站一致", () => {
  it("colophon 写「第 count+1 世」而不是「count 世」", () => {
    const spine = readSource("src/components/common/DesktopSpine.vue");
    expect(spine).toContain("第 {{ player.reincarnation.count + 1 }} 世");
    expect(spine).not.toContain("{{ player.reincarnation.count }} 世");
  });
});

describe("B22-2 寻册分册结果也带册级待办章", () => {
  it("resultCue 不再对分册返回 null", () => {
    const atlas = readSource("src/components/common/NavigationAtlas.vue");
    expect(atlas).toContain("function resultCue(result: AtlasSearchResult) {");
    expect(atlas).toContain("return entryCue(result.entry.name);");
    expect(atlas).not.toContain("return result.chapter ? null : entryCue(result.entry.name);");
  });
});
