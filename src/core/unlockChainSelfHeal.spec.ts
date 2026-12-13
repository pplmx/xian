/**
 * 读档补票 —— 「前置已靖 → 此地已开」是**不变量**,不是一次性事件。
 *
 * 起因(玩家反馈:仙界之后的下一处永远刷不出来):
 * 解锁一直是事件式的 —— 只在击败某地之主的那一刻,把 requireCleared === 此地 的下游
 * 写进 adventure.unlocked(exploration.clearRegionAndUnlockNext)。而 v1.34 的境界扩界
 * 是后来才发的:人间界 20 处是老内容,仙界 21 起那 24 处是新长的,云海仙门的
 * requireCleared = 鸿蒙裂隙。
 *
 * 于是**扩界前就通关过人间界**的存档:鸿蒙裂隙显示「已靖」→ 首领不再复现
 * (bossDue 只认 adventure.cleared,markCleared 第二次返回 false 就早退)→
 * 那个 unlock() 再没有第二次机会 → 云海仙门永远挂着「需先击败鸿蒙裂隙之主」。
 * 代价是仙界/神界/混沌海 24 处地界、12 大境界对这份存档整体不可达。
 *
 * 判据口径:补票发生在读档修形口(adventure.sanitize,由 engine.start →
 * sanitizeOfflineInputs 调用),玩家下次启动自动生效;正常的「击败即开放 + toast」
 * 链路一行未动。故这里测的是「一份既成存档读进来之后,该开的是不是开着」。
 */
import { describe, it, expect, beforeEach } from "vite-plus/test";
import { setActivePinia, createPinia } from "pinia";
import { useAdventureStore } from "@/stores/adventure";
import { MORTAL_REGIONS, REGIONS, regionDef } from "@/data/regions";
import { canEnterRegion } from "./mortalWorldService";
import { startExploration } from "./exploration";

/** 扩界前那份存档的形状:人间界 20 处全清,unlocked 里也只有人间界 */
const MORTAL_IDS = MORTAL_REGIONS.map((r) => r.id);
type Adventure = ReturnType<typeof useAdventureStore>;

/** 摆一份存档并走读档修形 —— 8 条用例共用这一条路,不各抄一遍。 */
function load(cleared: string[], unlocked: string[] | string): Adventure {
  const adventure = useAdventureStore();
  adventure.cleared = cleared;
  adventure.unlocked = unlocked as string[];
  adventure.sanitize();
  return adventure;
}

/**
 * 一行一例:存档形状(cleared / unlocked)→ 修形后必须开着的 / 必须仍锁着的。
 *
 * 每行的存档形状各不相同(缺前置 / 链式 / 陌生 id),把两行当成同一行会当场红。
 */
type Case = [why: string, cleared: string[], unlocked: string[], have: string[], lack: string[]];
const CASES: ReadonlyArray<Case> = [
  ["通关档", MORTAL_IDS, MORTAL_IDS, ["yunhai"], []],
  ["只补该补的", MORTAL_IDS, MORTAL_IDS, [], ["zhexian", "hongmengbenyuan"]],
  ["链式补齐", [...MORTAL_IDS, "yunhai"], MORTAL_IDS, ["yunhai", "zhexian"], []],
  ["前置未靖", MORTAL_IDS.filter((id) => id !== "hongmeng"), MORTAL_IDS, [], ["yunhai"]],
  [
    "陌生 id 保留",
    [...MORTAL_IDS, "place_removed_long_ago"],
    [...MORTAL_IDS, "place_removed_long_ago"],
    ["place_removed_long_ago", "yunhai"],
    [],
  ],
];

describe("读档补票 · 区域解锁链", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("该开的是不是开着、不该开的是不是仍锁着", () => {
    for (const [why, cleared, unlocked, have, lack] of CASES) {
      const adventure = load(cleared, unlocked);
      for (const id of have) expect(adventure.unlocked, `${why}:缺 ${id}`).toContain(id);
      for (const id of lack) expect(adventure.unlocked, `${why}:不该开 ${id}`).not.toContain(id);
    }
  });

  it("补票之后真能进云海仙门(startExploration 认这处地界)", () => {
    const adventure = load(MORTAL_IDS, MORTAL_IDS);
    expect(canEnterRegion("yunhai")).toBe(true);
    expect(regionDef("yunhai")).toBeDefined();
    expect(startExploration("yunhai", "normal")).toBe(true);
    expect(adventure.session?.regionId).toBe("yunhai");
  });

  it("新号开荒不被吞:空 cleared 的档仍只有青云山麓", () => {
    expect(load([], ["qingyun"]).unlocked).toEqual(["qingyun"]);
  });

  it("幂等:反复读档不会越补越多,也不会把已开的收回去", () => {
    const adventure = load([...MORTAL_IDS, "yunhai"], MORTAL_IDS);
    const once = [...adventure.unlocked];
    adventure.sanitize();
    expect(adventure.unlocked).toEqual(once);
  });

  it("坏形状也能救回来:unlocked 被写成非数组时,先修形再补票", () => {
    const adventure = load(MORTAL_IDS, "nonsense");
    expect(Array.isArray(adventure.unlocked)).toBe(true);
    expect(adventure.unlocked).toContain("yunhai");
  });

  it("表本身守着这条链:每处地界(除青云)都有前置,且前置真实存在", () => {
    for (const r of REGIONS) {
      if (r.id === "qingyun") continue;
      expect(r.requireCleared, `${r.name}(${r.id})没有前置 —— 它靠什么开?`).toBeTruthy();
      expect(
        regionDef(r.requireCleared!),
        `${r.id} 的前置 ${r.requireCleared} 不存在`,
      ).toBeDefined();
    }
  });
});
