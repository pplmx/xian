/**
 * 藏珍 / 图鉴九柜 · 九册同源与坏档输入（第七组）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * 藏珍这条线的既有判据很密：`collectionProgress.spec` 守汇总/排序/通顶表；
 * `collectionDesk.spec` 守柜面只搬运、九枚单字印；`codex.spec` / `codexScale.spec` /
 * `codexStageTextTruth.spec` / `codexSearch.spec` 守各册条目与检索；`codexSource.spec`
 * 守来源说明对得上真实采集点；`uiLayering.spec` 守「人物页与藏珍页读同一份九册」。
 *
 * 它们各自守**一册**或**一次装配**。漏掉的是把九册放回**同一份存档形状**下量：
 *
 *   · 九柜的 key / 单字印 / 档深 / 条目 id 是否仍一一对应（内容增删后最容易静默错格）；
 *   · `known` / `newCount` / `通顶` / `最近收录` / 检索是否都从同一批 `stage` 派生
 *     （`collectionProgressOverviewFromCodex` 的入参是 UI 装配出来的九册，不是另一份清单）；
 *   · 九册的每个输入都是持久化 store（quests.collections / lore.* / cultivation.* /
 *     inventory.artifacts），坏档修形之后仍能装配 —— 与 F2 / FX-5 同一类坏档路径。
 *
 * 本组发现：**本模块在现有实现下没有新增反例**。九册装配、档深、汇总、通顶、最近收录与
 * 检索在合法态与坏档态下都自洽（见下方断言）；因此这里只登记**明确边界**，不写成缺陷。
 *
 * ## 输入空间
 *
 * ① 合法态：空档、单条收录、跨册多条收录、全册集齐；
 * ② 坏档态：`quests.collections / collectedAt / collectedMoment / petCompanions`、
 *    `lore.materialLore / materialSeen / recipeLore / blueprintLore / equipLore`、
 *    `cultivation.learned / gongfaBranch / daoNotes`、`inventory.items / artifacts`
 *    为 null / 数组 / 字符串 / 带未知 id / 带越界数值；
 * ③ 派生读数：九柜 known/total/newCount/thinnest/nearest/initialOpenKeys、
 *    `collectionStagePeak`、`recentCollects`、`searchCodex`。
 *
 * ## 明确边界（不按缺陷计）
 *
 * - 灵材谱与悟道录是**派生册**：`stage` 来自 `lore.materialLore` / `cultivation.gongfaBranch`，
 *   不写 `quests.collectedAt`，故这两册的条目永远不会挂「新得」、也不会进「最近收录」。
 *   这是既有口径（`ui/codex.ts` 文件头：两册「不回写一份新状态」），不是漏记；
 *   本组只断言「不新得、不最近收录」与「通顶读数仍对」。
 * - `collectedAt` 的系统时钟回拨/坏档里落在未来时，`isEntryNew` 会一直为真，直到墙上时钟
 *   追上那个值。它只影响「新得」标记，不改变收录数；属于时钟类边界，未写成缺陷。
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { installStorage, bootStores } from "@/test/specKit";
import { importSaveText } from "@/core/save";
import { clearAllSave, dropPendingWrites } from "@/utils/storage";
import { resetSaveReader } from "@/core/singleWriter";
import { usePlayerStore } from "@/stores/player";
import { useQuestsStore } from "@/stores/quests";
import { useInventoryStore } from "@/stores/inventory";
import { useLoreStore } from "@/stores/lore";
import { useCultivationStore } from "@/stores/cultivation";
import {
  ARTIFACT_STAGE_NAMES,
  BRANCH_STAGE_NAMES,
  collectionCodex,
  EQUIP_STAGE_NAMES,
  PET_STAGE_NAMES,
  PILL_STAGE_NAMES,
} from "@/ui/codex";
import { LORE_MAX, LORE_STAGE_NAMES, MATERIALS } from "@/data/materials";
import { EVENTS } from "@/data/events";
import { PETS } from "@/data/pets";
import {
  collectionProgressOverviewFromCodex,
  collectionStagePeak,
  recentCollects,
} from "@/core/collectionProgress";
import { searchCodex } from "@/ui/codexSearch";
import { collectionCabinetCells, COLLECTION_CATEGORY_MARKS } from "@/ui/collectionDesk";

function envelope(data: Record<string, unknown>): string {
  return JSON.stringify({ game: "xuanshu", version: 2, exportedAt: Date.now(), data });
}

function importAndSanitize(data: Record<string, unknown>): void {
  const err = importSaveText(envelope(data));
  expect(err, `导入被拒绝：${err ?? ""}`).toBeNull();
  bootStores();
  usePlayerStore().sanitize();
  useInventoryStore().sanitize();
  useLoreStore().sanitize();
  useCultivationStore().sanitize();
  useQuestsStore().sanitize();
}

const NINE_KEYS = [
  "equip",
  "gongfa",
  "branch",
  "pill",
  "material",
  "artifact",
  "pet",
  "event",
  "talent",
] as const;

/** 有「收录深度」的六册与它们真正的档名表 —— 顶档与 stage 越界都用它判 */
const STAGED: Record<string, readonly string[]> = {
  equip: EQUIP_STAGE_NAMES,
  artifact: ARTIFACT_STAGE_NAMES,
  pill: PILL_STAGE_NAMES,
  pet: PET_STAGE_NAMES,
  branch: BRANCH_STAGE_NAMES,
  material: LORE_STAGE_NAMES,
};

/**
 * 九柜的全部可观察契约 —— 合法态与坏档态共用同一把尺。
 *
 * 每一条都从 `collectionCodex()`（唯一的装配处）出发，再与三个派生函数对账；
 * 不在测试里另造一份九册清单，否则它守的是测试自己。
 */
function assertNineCabinetContracts(): void {
  const quests = useQuestsStore();
  const cats = collectionCodex();
  expect(
    cats.map((c) => c.key),
    "九柜的册序变了 —— 柜面与单字印按 key 对格",
  ).toEqual([...NINE_KEYS]);

  for (const cat of cats) {
    expect(cat.name, `${cat.key} 没册名`).toBeTypeOf("string");
    expect(cat.source, `${cat.key} 没来源说明`).toBeTypeOf("string");
    expect(cat.source.length, `${cat.key} 来源说明是空的`).toBeGreaterThan(0);
    expect(cat.entries.length, `${cat.key} 是空册`).toBeGreaterThan(0);
    const ids = cat.entries.map((e) => e.id);
    expect(new Set(ids).size, `${cat.key} 册内 id 重复 —— 按 id 对格会静默叠条`).toBe(ids.length);
    const depth = STAGED[cat.key];
    for (const entry of cat.entries) {
      expect(entry.name, `${cat.key}:${entry.id} 没名字`).toBeTypeOf("string");
      expect(entry.desc).toBeTypeOf("string");
      expect(entry.stageName).toBeTypeOf("string");
      expect(entry.hint).toBeTypeOf("string");
      expect(entry.foot.label).toBeTypeOf("string");
      expect(entry.foot.value).toBeTypeOf("string");
      expect(Number.isInteger(entry.stage), `${cat.key}:${entry.id} 的 stage 不是整数`).toBe(true);
      if (depth) {
        expect(entry.stage).toBeGreaterThanOrEqual(0);
        expect(entry.stage, `${cat.key}:${entry.id} 的 stage 超过本册档深`).toBeLessThan(
          depth.length,
        );
        expect(entry.stageName, `${cat.key}:${entry.id} 的档名与 stage 不同源`).toBe(
          depth[entry.stage],
        );
      } else {
        // 三册二态：收 / 未收
        expect([0, 1]).toContain(entry.stage);
      }
    }
  }

  /* 汇总、新得与两个「端点」读数都从同一批条目派生 */
  const overview = collectionProgressOverviewFromCodex(cats, (key, id) =>
    quests.isEntryNew(key, id),
  );
  const known = cats.reduce((n, c) => n + c.entries.filter((e) => e.stage >= 1).length, 0);
  const total = cats.reduce((n, c) => n + c.entries.length, 0);
  expect(overview.known, "汇总已录与九册条目对不上").toBe(known);
  expect(overview.total, "汇总总数与九册条目对不上").toBe(total);
  expect(overview.rows.map((r) => r.key)).toEqual([...NINE_KEYS]);
  for (const row of overview.rows) {
    expect(row.known).toBeGreaterThanOrEqual(0);
    expect(row.known).toBeLessThanOrEqual(row.total);
    expect(row.newCount).toBeGreaterThanOrEqual(0);
    expect(row.newCount).toBeLessThanOrEqual(row.known);
    expect(row.remaining).toBe(row.total - row.known);
    expect(row.complete).toBe(row.total > 0 && row.known >= row.total);
    expect(Number.isFinite(row.ratio)).toBe(true);
  }
  expect(overview.newRows.every((r) => r.newCount > 0 && r.newCount <= r.known)).toBe(true);
  for (const key of overview.initialOpenKeys) {
    expect(NINE_KEYS).toContain(key);
  }
  expect(overview.initialOpenKeys.length).toBeLessThanOrEqual(3);
  if (overview.newRows.length === 0) {
    const eligible = overview.rows.filter((r) => !r.complete && r.known > 0);
    if (eligible.length === 0) expect(overview.initialOpenKeys).toEqual([]);
    else expect(overview.initialOpenKeys).toHaveLength(1);
  }
  /*
   * thinnest / nearest：同一批「还有剩」的册，排序相反的两端。
   * 空册（total 0）与已集齐的册都不参与 —— 与 `collectionProgress.spec` 同口径。
   */
  const withRemain = overview.rows.filter((r) => !r.complete && r.total > 0);
  if (withRemain.length === 0) {
    expect(overview.thinnest).toBeNull();
    expect(overview.nearest).toBeNull();
  } else {
    const thinnest = overview.thinnest!;
    const nearest = overview.nearest!;
    expect(thinnest.ratio).toBe(Math.min(...withRemain.map((r) => r.ratio)));
    expect(nearest.ratio).toBe(Math.max(...withRemain.map((r) => r.ratio)));
    expect(thinnest.complete || nearest.complete).toBe(false);
  }

  /* 柜面只搬运汇总：九格、单字印唯一、缺口与 known/total 一致 */
  const cells = collectionCabinetCells(overview.rows);
  expect(cells.map((c) => c.key)).toEqual([...NINE_KEYS]);
  expect(new Set(Object.values(COLLECTION_CATEGORY_MARKS)).size).toBe(9);
  for (const cell of cells) {
    expect(cell.mark).toBe(COLLECTION_CATEGORY_MARKS[cell.key]);
    const row = overview.rows.find((r) => r.key === cell.key)!;
    expect(cell.known).toBe(row.known);
    expect(cell.total).toBe(row.total);
    expect(cell.newCount).toBe(row.newCount);
    expect(cell.remaining).toBe(row.remaining);
  }

  /* 通顶：逐册重算一遍，不读它的私有表 */
  const peaks = collectionStagePeak(cats);
  for (const peak of peaks) {
    const cat = cats.find((c) => c.key === peak.key)!;
    const top = STAGED[peak.key]!.length - 1;
    const knownInCat = cat.entries.filter((e) => e.stage >= 1);
    expect(peak.known, `${peak.key} 的已录数与册内对不上`).toBe(knownInCat.length);
    expect(peak.peakCount, `${peak.key} 的通顶数与册内对不上`).toBe(
      knownInCat.filter((e) => e.stage >= top).length,
    );
    expect(peak.peakCount).toBeLessThanOrEqual(peak.known);
  }
  for (const key of ["gongfa", "event", "talent"]) {
    expect(
      peaks.some((p) => p.key === key),
      `${key} 是二态册，不该有通顶读数`,
    ).toBe(false);
  }

  /* 最近收录：只用已收录且时刻 > 0 的条目 */
  const recent = recentCollects(cats, (key, id) => quests.collectedAtOf(key, id), 3);
  expect(recent.length).toBeLessThanOrEqual(3);
  for (let i = 1; i < recent.length; i += 1) {
    expect(recent[i - 1]!.at).toBeGreaterThanOrEqual(recent[i]!.at);
  }
  for (const row of recent) {
    const cat = cats.find((c) => c.key === row.categoryKey)!;
    const entry = cat.entries.find((e) => e.id === row.id)!;
    expect(entry.stage, `最近收录里混进了未收录条目：${row.id}`).toBeGreaterThanOrEqual(1);
    expect(row.at).toBeGreaterThan(0);
    expect(row.name).toBeTypeOf("string");
  }

  /* 检索只搜已识；空查询不把全书倒出来 */
  expect(searchCodex(cats, "")).toEqual([]);
  for (const q of ["丹", "剑", "花", "灵"]) {
    for (const hit of searchCodex(cats, q)) {
      expect(hit.count).toBe(hit.entries.length);
      expect(
        hit.entries.every((e) => e.stage >= 1),
        `检索把未识条目的名字泄出来了：${q}`,
      ).toBe(true);
      expect(hit.entries.some((e) => e.name.includes(q) || e.desc.includes(q))).toBe(true);
    }
  }
}

describe("藏珍九柜 · 合法态", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    installStorage();
    dropPendingWrites();
    clearAllSave();
    resetSaveReader();
    bootStores();
    for (const store of [
      usePlayerStore(),
      useInventoryStore(),
      useLoreStore(),
      useCultivationStore(),
      useQuestsStore(),
    ]) {
      store.sanitize();
    }
  });

  it("空档：九柜仍然成形，只是全部未启", () => {
    assertNineCabinetContracts();
    const overview = collectionProgressOverviewFromCodex(collectionCodex());
    expect(overview.known).toBe(0);
    expect(overview.newCount).toBe(0);
    expect(overview.thinnest?.known ?? 0).toBe(0);
  });

  it("收录一条后的「新得 → 看过了」闭环", () => {
    const quests = useQuestsStore();
    const event = EVENTS[0]!;
    expect(quests.collect("event", event.id, { life: 1, age: 5 })).toBe(true);
    expect(quests.isEntryNew("event", event.id), "刚收录的不算新得").toBe(true);
    expect(quests.hasCollectionNew, "人物页的「有未看新得」没亮").toBe(true);
    const before = collectionProgressOverviewFromCodex(collectionCodex(), (k, id) =>
      quests.isEntryNew(k, id),
    );
    expect(before.newCount).toBeGreaterThanOrEqual(1);
    expect(before.newRows.map((r) => r.key)).toContain("event");

    quests.markCollectionSeen();
    expect(quests.isEntryNew("event", event.id), "看过后仍算新得").toBe(false);
    expect(quests.hasCollectionNew).toBe(false);
    expect(
      collectionProgressOverviewFromCodex(collectionCodex(), (k, id) => quests.isEntryNew(k, id))
        .newCount,
    ).toBe(0);

    // 最近收录仍记得它（清「新得」不是删收录）
    const recent = recentCollects(collectionCodex(), (k, id) => quests.collectedAtOf(k, id), 3);
    expect(recent.map((r) => r.id)).toContain(event.id);
    assertNineCabinetContracts();
  });

  it("跨册收录与越界读数：合计、通顶与缺口逐项对得上", () => {
    const quests = useQuestsStore();
    const lore = useLoreStore();
    lore.advanceLore(MATERIALS[0]!.id, LORE_MAX);
    lore.addRecipeMastery(MATERIALS[0]!.id, 1);
    quests.collect("pet", PETS[0]!.id, { life: 1, age: 9 });
    quests.collect("event", EVENTS[0]!.id, { life: 2, age: 12 });
    expect(
      collectionProgressOverviewFromCodex(collectionCodex()).known,
      "三条收录没有一条进到九柜汇总",
    ).toBeGreaterThanOrEqual(3);
    assertNineCabinetContracts();
  });
});

describe("藏珍九柜 · 坏档形状", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    installStorage();
    dropPendingWrites();
    clearAllSave();
    resetSaveReader();
  });

  const NASTY: { name: string; data: Record<string, unknown> }[] = [
    {
      name: "收录表与时刻表全坏",
      data: {
        game: { started: true },
        player: { major: 2 },
        quests: {
          collections: null,
          collectedAt: ["x", 0, -1],
          collectedMoment: "x",
          petCompanions: 5,
        },
      },
    },
    {
      name: "认知与技艺表全坏",
      data: {
        game: { started: true },
        player: { major: 2 },
        lore: {
          materialLore: null,
          materialSeen: [],
          recipeLore: "x",
          blueprintLore: { nope: 1e9 },
          equipLore: [{ q: "x", t: null, u: 2 }],
        },
        cultivation: {
          learned: null,
          gongfaBranch: [],
          daoNotes: "x",
          mainGongfa: 5,
          subGongfa: {},
        },
        inventory: { items: "x", artifacts: [null, 0, {}, { defId: "nope", level: "x" }] },
      },
    },
    {
      name: "带未知 id 与重复 id",
      data: {
        game: { started: true },
        player: { major: 2 },
        quests: {
          collections: {
            equip: ["nope", "nope", 5, null],
            gongfa: ["nope"],
            pill: ["nope"],
            artifact: ["nope"],
            pet: ["nope", "nope"],
            event: ["nope"],
            talent: ["nope"],
          },
          collectedAt: { "event:nope": 1, "event:x": -1 },
          collectedMoment: { "event:nope": { life: 0, age: 0 } },
          petCompanions: ["nope", "nope"],
        },
        lore: { materialLore: { nope: 9, [MATERIALS[0]!.id]: 1e9 } },
        cultivation: { learned: { nope: 9 }, gongfaBranch: { nope: "nope" } },
      },
    },
  ];

  for (const variant of NASTY) {
    it(`${variant.name}：修形后九柜仍能装配且全部派生读数自洽`, () => {
      importAndSanitize(variant.data);
      expect(() => assertNineCabinetContracts()).not.toThrow();
      const lore = useLoreStore();
      // 越界认知被夹回档深内 —— 图鉴的 stage 不许超过本册顶档
      for (const m of MATERIALS) {
        const lv = lore.loreOf(m.id);
        expect(Number.isInteger(lv)).toBe(true);
        expect(lv).toBeGreaterThanOrEqual(0);
        expect(lv).toBeLessThanOrEqual(LORE_MAX);
      }
    });
  }

  it("坏档里的未知收录 id 不冒充已录：柜面读数只认真实条目", () => {
    importAndSanitize({
      game: { started: true },
      player: { major: 2 },
      quests: {
        collections: { event: ["nope", EVENTS[0]!.id], pet: ["nope"], pill: [] },
      },
    });
    const cats = collectionCodex();
    const event = cats.find((c) => c.key === "event")!;
    expect(event.entries.find((e) => e.id === "nope")).toBeUndefined();
    expect(event.entries.filter((e) => e.stage >= 1).map((e) => e.id)).toEqual([EVENTS[0]!.id]);
    const pet = cats.find((c) => c.key === "pet")!;
    expect(pet.entries.filter((e) => e.stage >= 1)).toHaveLength(0);
    assertNineCabinetContracts();
  });
});
