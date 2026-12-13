/**
 * 灵脉 / 洞府 · 跨档读形的**两个未修字段**（F44 主脉 id；F45 产出零头）
 *
 * ## 本组与既有判据的分工
 *
 * `src/core/fuzz/dongfuBuildFuzz.spec.ts` 已守：连升预演=逐级真扣（F23）、单步预览、
 * 灵脉批量投资=逐点投资、投不成不动账、换主脉只换方向、**坏档灵脉点数**修形后
 * 有限非负。它没有碰这两个字段：
 *
 * - `veinMain`（主脉方向）**从不修形** —— sanitize 只遍历 `levels` / `frac` / `veinPoints`；
 * - `frac`（产出零头）只把**非有限**洗回 0，负值原样留下。
 *
 * 「灵脉点数超容量/超单脉上限」上一组已作为**边界**登记（见其「坏档灵脉点数」一条），
 * 本文件不重复、不翻案 —— 引擎 `createPointPool` 的文件头明写「换主脉不作废已投点数」，
 * 读的时候按上限截断等于没收玩家投入，那个口径是对的。
 *
 * ## F44 · 主脉 id 认不得时，洞府页在渲染期抛错
 *
 * ```text
 * 写入口  setVeinMain(id: VeinId) / setVeinState(state)          ← 类型是 VeinId
 * 读入口  DongfuView.vue:479  veinDef(dongfu.veinMain).name      ← veinDef 用 `!` 断言
 * ```
 *
 * `veinDef` 是 `VEINS.find(...)!`：未知 id 在运行时得到 `undefined`，`.name` 当场
 * TypeError。导入门槛只要求 player/game 是对象，`dongfu.veinMain:"ghost"` 能进档；
 * `sanitize()` 不碰它，于是玩家一开洞府页（境界 ≥ 灵脉门槛时那段才渲染）就抛错。
 * 与 F30（灵根未知五行 id）、F31（titlesOwned 坏形状）同一族：**读档修形的域漏了一项**。
 *
 * 最小输入（解包附录 A）：
 *
 * ```text
 * dongfu = { levels:{…全 0}, frac:{herb:0,ore:0,wudao:0}, veinMain:"ghost",
 *            veinPoints:{gather:0,…} }
 * ```
 *
 * 期望：修形把认不得的主脉置回 null（「尚未立主脉」），页面读得下去；
 * 实际：`veinMain` 仍是 "ghost"，`veinDef("ghost").name` 抛
 * `Cannot read properties of undefined (reading 'name')`。
 *
 * ## F45 · 负的产出零头让建筑产出永久停摆（静默）
 *
 * `stores/dongfu.ts` 的注释写着「等级/产出小数/灵脉点数全部收敛为合法值」，而
 * `frac` 合法值域是 `[0, 1)`：库的 `accrue` 只把 `floor(total)` 的整数部分入账，
 * 余数必为 `total - floor(total) ≥ 0`。负余数只可能来自坏档，而 `accrue` 会把它
 * 一直背着 —— `frac.herb=-1_000_000_000` 时，灵田要产出 10 亿点才轮到第一次入账，
 * 玩家看到的是「建筑在、等级在、产出永远是 0」。
 *
 * 最小输入：`frac:{herb:-1e9, ore:-1e9, wudao:0}` + 灵田/聚灵阵各 1 级；取 86400 秒
 * 产出 → `{}`（全天零产出）。
 * 期望：修形把负零头夹回 0，一天产出为正；实际：负值原样留下，产出空表。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { bootStores, installStorage } from "@/test/specKit";
import { dropPendingWrites, persistConfig } from "@/utils/storage";
import { saveReader } from "@/core/singleWriter";
import { sanitizeOfflineInputs } from "@/core/offline";
import { useDongfuStore } from "@/stores/dongfu";
import { veinDef } from "@/data/veins";
import { OFFLINE_CAP_HOURS } from "@/data/constants";

const ZERO_LEVELS = {
  mansion: 0,
  array: 0,
  alchemy: 0,
  forge: 0,
  field: 0,
  library: 0,
  beast: 0,
};
const ZERO_VEINS = {
  gather: 0,
  craft: 0,
  alchemy: 0,
  insight: 0,
  guard: 0,
  xuanhuang: 0,
  yize: 0,
};

/** 把一份分片按导入路径的形态写进 storage（persist 插件随后会水合它） */
function seedDongfu(slice: Record<string, unknown>): void {
  localStorage.setItem(persistConfig("dongfu").key, JSON.stringify(slice));
}

/** 洞府页 `veinFact` 的读法（DongfuView.vue:476-480），逐字同形，不是另一套口径 */
function veinFact(dongfu: ReturnType<typeof useDongfuStore>): string {
  const total = dongfu.veinTotal;
  if (!dongfu.veinMain) return `已投 ${total} 点 · 尚未立主脉`;
  return `已投 ${total} 点 · 主脉 ${veinDef(dongfu.veinMain).name}`;
}

beforeEach(() => {
  installStorage();
  dropPendingWrites();
  bootStores();
  saveReader.value = false;
});

describe("F44 · 认不得的主脉 id 不许进渲染", () => {
  it("veinMain=ghost：修形置回 null，洞府页那一句读得下去", () => {
    seedDongfu({
      levels: ZERO_LEVELS,
      frac: { herb: 0, ore: 0, wudao: 0 },
      veinMain: "ghost",
      veinPoints: ZERO_VEINS,
    });
    sanitizeOfflineInputs();
    const dongfu = useDongfuStore();
    expect(dongfu.veinMain, "认不得的主脉 id 未被修形").toBeNull();
    expect(() => veinFact(dongfu), "洞府页的主脉读数在渲染期抛错").not.toThrow();
    expect(veinFact(dongfu)).toBe("已投 0 点 · 尚未立主脉");
  });

  it("守卫：真实主脉原样保留（修形不是一律清空）", () => {
    seedDongfu({
      levels: ZERO_LEVELS,
      frac: { herb: 0, ore: 0, wudao: 0 },
      veinMain: "gather",
      veinPoints: { ...ZERO_VEINS, gather: 3 },
    });
    sanitizeOfflineInputs();
    const dongfu = useDongfuStore();
    expect(dongfu.veinMain).toBe("gather");
    expect(veinFact(dongfu)).toBe(`已投 3 点 · 主脉 ${veinDef("gather").name}`);
  });
});

describe("F45 · 产出零头的值域 [0,1)", () => {
  it("负零头：修形夹回 0，一天产出不为空", () => {
    seedDongfu({
      levels: { ...ZERO_LEVELS, field: 1, array: 1 },
      frac: { herb: -1_000_000_000, ore: -1_000_000_000, wudao: 0 },
      veinMain: null,
      veinPoints: ZERO_VEINS,
    });
    sanitizeOfflineInputs();
    const dongfu = useDongfuStore();
    expect(dongfu.frac.herb, "负零头未被修形，建筑产出会被它一直抵着").toBeGreaterThanOrEqual(0);
    const whole = dongfu.produce(86_400);
    expect(whole.herb ?? 0, "灵田 1 级挂满一天，产出仍是 0").toBeGreaterThan(0);
  });

  it("守卫：合法零头（0.5）原样保留 —— 修形不是把所有零头清零", () => {
    seedDongfu({
      levels: { ...ZERO_LEVELS, field: 1 },
      frac: { herb: 0.5, ore: 0.25, wudao: 0 },
      veinMain: null,
      veinPoints: ZERO_VEINS,
    });
    sanitizeOfflineInputs();
    const dongfu = useDongfuStore();
    expect(dongfu.frac).toEqual({ herb: 0.5, ore: 0.25, wudao: 0 });
  });

  it("坏档 frac ≥ 1：修形取小数部分，下次产出不白送一笔", () => {
    seedDongfu({
      levels: { ...ZERO_LEVELS, field: 1 },
      frac: { herb: 1_000_000, ore: 1.75, wudao: 0 },
      veinMain: null,
      veinPoints: ZERO_VEINS,
    });
    sanitizeOfflineInputs();
    const dongfu = useDongfuStore();
    expect(dongfu.frac.herb).toBe(0);
    expect(dongfu.frac.ore).toBe(0.75);
    expect(dongfu.frac.ore).toBeLessThan(1);
  });

  it("内存里的 NaN / 负零头：修形一律归 0（非有限值同样收掉）", () => {
    seedDongfu({
      levels: { ...ZERO_LEVELS, field: 1 },
      frac: { herb: 0.5, ore: 0.5, wudao: 0.5 },
      veinMain: null,
      veinPoints: ZERO_VEINS,
    });
    sanitizeOfflineInputs();
    const dongfu = useDongfuStore();
    dongfu.frac = { herb: Number.NaN, ore: Number.POSITIVE_INFINITY, wudao: -0.25 };
    sanitizeOfflineInputs();
    expect(dongfu.frac).toEqual({ herb: 0, ore: 0, wudao: 0 });
  });
});

describe("离线封顶 · 修形与本组改动不互相干扰", () => {
  it("坏档 mansion 夹回合法档位后，离线封顶小时仍取自同一张表", () => {
    seedDongfu({
      levels: { ...ZERO_LEVELS, mansion: 1e9 },
      frac: { herb: 0, ore: 0, wudao: 0 },
      veinMain: null,
      veinPoints: ZERO_VEINS,
    });
    sanitizeOfflineInputs();
    const dongfu = useDongfuStore();
    expect(Number.isFinite(dongfu.levels.mansion)).toBe(true);
    expect(dongfu.levels.mansion).toBeLessThan(1e9);
    expect(OFFLINE_CAP_HOURS).toContain(dongfu.offlineCapHours);
  });
});
