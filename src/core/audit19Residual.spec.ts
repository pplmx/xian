/**
 * 第十九轮审计（界域志术数四门）已修项 D19-1~D19-4 与 B19-1~B19-3 的回归。
 */
import { afterEach, describe, expect, it } from "vite-plus/test";
import { readSource } from "@/test/readSource";
import { resetPinia } from "@/test/specKit";
import { drawLines, readingFromState, readingOfLines } from "./divination";
import { atlasSearchResults } from "@/ui/atlas";
import { GATES } from "@/data/qimen";
import { beatHeartbeat } from "./heartbeat";
import { usePlayerStore } from "@/stores/player";

afterEach(() => {
  resetPinia();
});

describe("D19-1 周易卦画从上往下读", () => {
  it("泰（上坤下乾）屏幕上首行是阴爻、末行是阳爻", () => {
    const reading = readingOfLines([1, 1, 1, 0, 0, 0], [])!;
    expect(reading.hexagram.name).toBe("泰");
    const view = readSource("src/views/RealmCodexView.vue");
    expect(view, "卦画没翻转就自上而下渲染").toContain(
      "[...drawLines(currentReading.value)].reverse()",
    );
    const bottomUp = drawLines(reading);
    const shown = [...bottomUp].reverse();
    expect(shown[0], "顶行应是上卦坤的阴爻").toContain("▬ ▬");
    expect(shown[5], "底行应是下卦乾的阳爻").toContain("▬▬▬");
  });
});

describe("D19-2 玄枢图分册说明与册内内容一致", () => {
  it("典籍/星象/奇门不再用全仓无对应的「残页/九星/天时」", () => {
    expect(atlasSearchResults("残页").some((r) => r.entry.name === "codex")).toBe(false);
    expect(atlasSearchResults("九星").some((r) => r.entry.name === "codex")).toBe(false);
    expect(atlasSearchResults("原典")).toMatchObject([{ to: "/codex?tab=classics" }]);
    expect(atlasSearchResults("九宫")).toMatchObject([{ to: "/codex?tab=qimen" }]);
  });
});

describe("D19-3 星象「去 X 历练」带着所利界域", () => {
  it("按钮带 world 参数，历练页按该界找可出发地界或明说尚未行至", () => {
    const view = readSource("src/views/RealmCodexView.vue");
    expect(view).toContain("query: { world: favoredWorldId.value }");
    const adv = readSource("src/views/AdventureView.vue");
    expect(adv).toContain("route.query.world");
    expect(adv).toContain("尚未行至,先去别处历练");
  });
});

describe("D19-4 紫微命格之力口径写明", () => {
  it("界面明说主星全量入力、转世只换宫位与落星", () => {
    const view = readSource("src/views/RealmCodexView.vue");
    expect(view).toContain("命格之力取主星全量");
    expect(view).toContain("命盘随转世重排");
    expect(view, "仍写「转世重算」让人以为力会变").not.toContain("转世重算,力薄为底色");
  });
});

describe("B19-1 坏档动爻越界/重复不成卦", () => {
  it("changingAt 越界或重复时 readingFromState 返回 null", () => {
    const base = {
      upper: "kun" as const,
      lower: "qian" as const,
      changing: 1,
      changingAt: [7],
      lines: [1, 1, 1, 0, 0, 0],
    };
    expect(readingFromState(base)).toBeNull();
    expect(readingFromState({ ...base, changing: 3, changingAt: [1, 1, 1] })).toBeNull();
    expect(readingFromState({ ...base, changing: 1, changingAt: [1] })?.changed?.name).toBe("升");
  });
});

describe("B19-2 在身之卦按秒级心跳过期", () => {
  it("墙上到期后心跳一拍即散，不再等 5 秒的 totalPlaySec 盖章", () => {
    const player = usePlayerStore();
    const now = Date.now();
    player.setDivination({
      hexagram: "乾",
      upper: "qian",
      lower: "qian",
      changed: null,
      changing: 0,
      changingAt: [],
      lines: [1, 1, 1, 1, 1, 1],
      castAt: now - 1000,
      expiresAt: now - 1,
    });
    expect(player.activeDivination, "过期的卦仍算在身").toBeNull();
    expect(player.divinationMods).toEqual({});
    expect(typeof beatHeartbeat).toBe("function");
    expect(readSource("src/stores/player.ts")).toContain("void heartbeatSeq();");
  });
});

describe("B19-3 伤门开战气血写清残血按实际", () => {
  it("desc 注明上限而不是承诺每场固定 85%", () => {
    const shang = GATES.find((g) => g.id === "shang")!;
    expect(shang.desc).toContain("残血时按实际气血");
    expect(shang.rules.playerStartHpPct).toBe(0.85);
  });
});
