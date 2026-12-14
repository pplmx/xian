/**
 * 形式化验证 · 构筑落库后的席位、法宝席位与祭炼等级（有限域全枚举）
 *
 * 第十八组（F56 / F53）修的是**写入侧**的席位纪律，而 `src/core/property/` 的两份
 * 「属性化」判据是从随机输入里抽样本（assertProperty），不是穷举定义域。本文件补的是
 * 形式化那一半：把定义域取成显式有限集，逐格跑完并断言枚举规模，防止「空集假绿」。
 *
 *   LP-1  套用构筑后的席位状态（来源 `core/loadoutService.ts:65-128`）
 *         定义域：境界 {0,2,3,15,20} × 洞府藏书楼 {0,3,6,9}（辅修席 1..4） ×
 *         传承 {无, baihuang} × 四类坏快照（主修 / 辅修 / 法宝 / 装备各一组模式）。
 *         断言：主修是已学且 type==="main"（或保持当前）；辅修唯一、不含主修、
 *         全为已学辅修类、长度 ≤ 当前席位；法宝唯一、全持有、长度 ≤ artifactSeatCap()；
 *         每个装备槽的件模板槽位与槽名一致。F56 修复前主辅同席与法宝重复可过。
 *   LP-2  合法态捕获 → 打乱 → 套用的往返与幂等（来源同上 `captureLoadout` /
 *         `applyLoadout`）。定义域：与 LP-1 同一 40 格配置。断言逐字段还原、
 *         连套两次状态逐字不变。
 *   LP-3  法宝席位口径 = `artifactSlotsFor(major) + artifactSlotBonus(heritage)`
 *         （来源 `data/artifacts.ts:1043`、`core/heritageEffects.ts:29`）。
 *         定义域：21 个境界 × 全部 2^8 个传承子集 = 5,376 格；另在 8 个
 *         （境界, 传承）组合上验证套用不越席位。
 *   AL-1  祭炼等级合法域 0..9 上 safeLevel 是恒等：倍率 = 1 + level × 8%、
 *         标签 = 「祭炼 N/9 重」、数值 = 凡品零重基线 × 品阶 × 祭炼、
 *         下一重账 level = N+1、满重 null（来源 `data/artifacts.ts:856-1020`）。
 *         定义域：49 件法宝 × 10 个等级。
 *   AL-2  safeLevel 是全函数：非有限 / 负数 / 小数 / 超上限一律夹成 0..9 的整数，
 *         倍率 / 标签 / 数值 / 下一重账四处读同一个夹取值（来源同上）。定义域：
 *         49 件法宝 × 22 个坏值（含字符串 / null / 对象 / 布尔等运行时坏形状）。
 *
 * 状态：LP-1 / LP-2 / LP-3 / AL-1 / AL-2 全部已证（本文件 5 条）。
 * 运行：`bun run test -- src/core/formal`。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { applyLoadout, artifactSeatCap, captureLoadout } from "@/core/loadoutService";
import { generateEquipment } from "@/core/equipGen";
import {
  ARTIFACTS,
  ARTIFACT_LEVEL_BONUS,
  ARTIFACT_MAX_LEVEL,
  ARTIFACT_MAX_SLOTS,
  artifactLevelLabel,
  artifactLevelMult,
  artifactNextLevelGain,
  artifactQualityMult,
  artifactSlotsFor,
  artifactValue,
} from "@/data/artifacts";
import { GONGFA, gongfaDef } from "@/data/gongfa";
import { HERITAGE_DEFS } from "@/data/heritage";
import { equipmentTemplate } from "@/data/equipment";
import { mulberry32, RandomService } from "@/utils/random";
import { useCultivationStore } from "@/stores/cultivation";
import { useDongfuStore } from "@/stores/dongfu";
import { useInventoryStore } from "@/stores/inventory";
import { useLoadoutsStore } from "@/stores/loadouts";
import { usePlayerStore } from "@/stores/player";
import type { EquipSlot, LinggenProfile, Loadout, StatMods } from "@/types";

const MAIN_IDS = GONGFA.filter((g) => g.type === "main").map((g) => g.id);
const SUB_IDS = GONGFA.filter((g) => g.type !== "main").map((g) => g.id);
const ART_IDS = ARTIFACTS.map((a) => a.id);
const HERITAGE_IDS = HERITAGE_DEFS.map((h) => h.id);
const MAJORS = [0, 2, 3, 15, 20];
const LIBRARY_LEVELS = [0, 3, 6, 9];
const HERITAGE_CASES: string[][] = [[], ["baihuang"]];

function emptyLinggen(): LinggenProfile {
  return { roots: [] } as unknown as LinggenProfile;
}

function loadoutOf(over: Partial<Loadout>): Loadout {
  return {
    id: over.id ?? "case",
    name: over.name ?? "席位用例",
    seal: "道",
    mainGongfa: over.mainGongfa ?? null,
    subGongfa: over.subGongfa ?? [],
    artifactIds: over.artifactIds ?? [],
    equipment: over.equipment ?? {},
  };
}

interface BaseCase {
  main: string;
  alternateMain: string;
  unlearnedMain: string;
  subs: string[];
  unlearnedSub: string;
  artIds: string[];
  weaponUid: string;
  bodyUid: string;
}

/** 合法夹具：一门主修在席、两门主修 / 六门辅修已学、五件法宝已持、两件装备已穿 */
function seedBase(seed: number, major: number, library: number, heritage: string[]): BaseCase {
  resetPinia();
  const player = usePlayerStore();
  player.initCharacter("席位", emptyLinggen());
  player.major = major;
  player.sub = 0;
  player.reincarnation = { ...player.reincarnation, heritage: [...heritage] };

  const dongfu = useDongfuStore();
  dongfu.levels = { ...dongfu.levels, library };

  const cultivation = useCultivationStore();
  cultivation.learn(MAIN_IDS[0]!);
  cultivation.learn(MAIN_IDS[1]!);
  cultivation.equipMain(MAIN_IDS[0]!);
  const subs = SUB_IDS.slice(0, 6);
  for (const id of subs) cultivation.learn(id);
  cultivation.subGongfa = subs.slice(0, dongfu.subGongfaSlots);

  const inventory = useInventoryStore();
  const artIds = ART_IDS.slice(0, 5);
  for (const id of artIds) inventory.addArtifact(id);
  inventory.equippedArtifacts = artIds.slice(0, artifactSeatCap());

  const weapon = generateEquipment(3, new RandomService(mulberry32(seed + 101)), {
    slot: "weapon",
  });
  const body = generateEquipment(3, new RandomService(mulberry32(seed + 202)), { slot: "body" });
  inventory.addEquipment(weapon);
  inventory.addEquipment(body);
  inventory.equip(weapon.uid, "weapon");
  inventory.equip(body.uid, "body");

  return {
    main: MAIN_IDS[0]!,
    alternateMain: MAIN_IDS[1]!,
    unlearnedMain: MAIN_IDS[2]!,
    subs,
    unlearnedSub: SUB_IDS[6]!,
    artIds,
    weaponUid: weapon.uid,
    bodyUid: body.uid,
  };
}

/** 席位后置条件 —— LP-1 的唯一判据，与 F56 修法同一条纪律 */
function expectSeats(subCap: number, artCap: number): void {
  const cultivation = useCultivationStore();
  const inventory = useInventoryStore();

  const main = cultivation.mainGongfa;
  if (main !== null) {
    expect(cultivation.learned[main], `主修 ${main} 未习得却坐在主修席`).toBeGreaterThan(0);
    expect(gongfaDef(main)?.type, `主修 ${main} 不是主修类功法`).toBe("main");
    expect(cultivation.subGongfa, `主修 ${main} 同时占着辅修席（幽灵占席）`).not.toContain(main);
  }

  expect(new Set(cultivation.subGongfa).size, "辅修表里有重复条目").toBe(
    cultivation.subGongfa.length,
  );
  expect(cultivation.subGongfa.length, "辅修席超过当前席位").toBeLessThanOrEqual(subCap);
  for (const id of cultivation.subGongfa) {
    expect(cultivation.learned[id], `辅修 ${id} 未习得`).toBeGreaterThan(0);
    expect(gongfaDef(id)?.type, `辅修席坐上主修类功法 ${id}`).not.toBe("main");
  }

  expect(new Set(inventory.equippedArtifacts).size, "佩戴表里有重复法宝").toBe(
    inventory.equippedArtifacts.length,
  );
  expect(inventory.equippedArtifacts.length, "法宝佩戴数超过当前席位").toBeLessThanOrEqual(artCap);
  const owned = new Set(inventory.artifacts.map((a) => a.defId));
  for (const id of inventory.equippedArtifacts) {
    expect(owned.has(id), `佩戴了未持有的法宝 ${id}`).toBe(true);
  }

  for (const slot of Object.keys(inventory.equipped) as EquipSlot[]) {
    const uid = inventory.equipped[slot];
    if (!uid) continue;
    const item = inventory.findItem(uid);
    expect(item, `槽 ${slot} 指向不存在的装备 ${uid}`).toBeDefined();
    expect(equipmentTemplate(item!.templateId)?.slot, `槽 ${slot} 与件模板槽位不符`).toBe(slot);
  }
}

describe("不变量 LP-1：套用构筑之后的席位状态（F56 写入侧）", () => {
  beforeEach(resetPinia);

  it("任意境界 / 辅修席 / 传承 × 四类坏快照：席位后置条件逐格成立", () => {
    let checked = 0;
    let sawTruncatedSub = false;
    let sawTruncatedArtifact = false;
    let sawDedupedSub = false;
    let sawDedupedArtifact = false;
    let sawWrongSlotSkipped = false;
    let seed = 0;

    for (const major of MAJORS) {
      for (const library of LIBRARY_LEVELS) {
        for (const heritage of HERITAGE_CASES) {
          seed += 1;
          const f = seedBase(seed, major, library, heritage);
          const subCap = useDongfuStore().subGongfaSlots;
          const artCap = artifactSeatCap();
          const s = f.subs;
          const a = f.artIds;

          const cases: Loadout[] = [];
          let id = 0;
          const add = (over: Partial<Loadout>): void => {
            cases.push(loadoutOf({ ...over, id: `case-${id}`, name: `case-${id}` }));
            id += 1;
          };

          // 主修维度：空 / 合法的另一门主修 / 辅修类功法 / 主修类但未习得
          for (const mainGongfa of [null, f.alternateMain, s[0]!, f.unlearnedMain]) {
            add({ mainGongfa, subGongfa: [], artifactIds: [], equipment: {} });
          }
          // 辅修维度：空 / 单条 / 重复 / 重复夹在中段 / 超席 / 主修同席 /
          // 另一门主修 / 恰好满席 / 未习得 / 主修类混入
          for (const subGongfa of [
            [],
            [s[0]!],
            [s[0]!, s[0]!],
            [s[0]!, s[1]!, s[0]!],
            [s[0]!, s[1]!, s[2]!, s[3]!, s[4]!, s[5]!],
            [f.main],
            [f.alternateMain],
            [s[0]!, s[1]!, s[2]!, s[3]!],
            [f.unlearnedSub],
            [f.main, s[0]!, f.alternateMain],
          ]) {
            add({ mainGongfa: f.main, subGongfa, artifactIds: [], equipment: {} });
          }
          // 法宝维度：空 / 单件 / 重复 / 重复后追加 / 超席 / 未持有 /
          // 持有与未持有混排 / 逆序满席
          for (const artifactIds of [
            [],
            [a[0]!],
            [a[0]!, a[0]!],
            [a[0]!, a[1]!, a[0]!],
            [a[0]!, a[1]!, a[2]!, a[3]!, a[4]!],
            ["af_not_owned"],
            [a[0]!, "af_not_owned"],
            [a[4]!, a[3]!, a[2]!, a[1]!, a[0]!],
          ]) {
            add({ mainGongfa: f.main, subGongfa: [], artifactIds, equipment: {} });
          }
          // 装备维度：空 / 合法单件 / 件放错槽 / 幽灵 uid / 两槽合法 / 两槽互换
          for (const equipment of [
            {},
            { weapon: f.weaponUid },
            { weapon: f.bodyUid },
            { weapon: "ghost-uid" },
            { weapon: f.weaponUid, body: f.bodyUid },
            { weapon: f.bodyUid, body: f.weaponUid },
          ] as Partial<Record<EquipSlot, string>>[]) {
            add({ mainGongfa: f.main, subGongfa: [s[0]!], artifactIds: [a[0]!], equipment });
          }
          // 组合最坏情形：主修同席 + 重复辅修 + 重复法宝 + 错槽装备
          add({
            mainGongfa: f.main,
            subGongfa: [f.main, s[0]!, s[0]!],
            artifactIds: [a[0]!, a[0]!, a[1]!, a[2]!, a[3]!, a[4]!],
            equipment: { weapon: f.bodyUid, body: f.weaponUid },
          });

          const loadouts = useLoadoutsStore();
          for (const loadout of cases) {
            const cultivation = useCultivationStore();
            const inventory = useInventoryStore();
            // 每个用例都从同一合法态出发，避免上一格的写入污染下一格
            cultivation.equipMain(f.main);
            cultivation.subGongfa = [];
            inventory.equippedArtifacts = [];
            inventory.equipped = {};
            loadouts.list = [loadout];

            expect(applyLoadout(loadout.id), `用例 ${loadout.id} 套用失败`).toBe(true);
            expectSeats(subCap, artCap);

            const wantedSubs = new Set(
              loadout.subGongfa.filter(
                (g) => gongfaDef(g)?.type !== "main" && g !== f.main && g !== f.alternateMain,
              ),
            ).size;
            if (wantedSubs > subCap) sawTruncatedSub = true;
            if (new Set(loadout.subGongfa).size < loadout.subGongfa.length) sawDedupedSub = true;
            if (loadout.subGongfa.includes(f.main) || loadout.subGongfa.includes(f.alternateMain))
              sawDedupedSub = true;

            const distinctArts = new Set(loadout.artifactIds).size;
            if (distinctArts > artCap) sawTruncatedArtifact = true;
            if (distinctArts < loadout.artifactIds.length) sawDedupedArtifact = true;

            if (loadout.equipment.weapon === f.bodyUid) {
              expect(
                inventory.equipped.weapon,
                "错槽的装备被写进了槽位（模板槽位校验没生效）",
              ).toBeUndefined();
              sawWrongSlotSkipped = true;
            }
            checked += 1;
          }
        }
      }
    }

    expect(checked).toBeGreaterThan(1000);
    expect(sawTruncatedSub, "定义域没有覆盖到超出席位的一格").toBe(true);
    expect(sawTruncatedArtifact, "定义域没有覆盖到超出席位的一格").toBe(true);
    expect(sawDedupedSub, "定义域没有覆盖到重复 / 主辅同席的一格").toBe(true);
    expect(sawDedupedArtifact, "定义域没有覆盖到重复法宝的一格").toBe(true);
    expect(sawWrongSlotSkipped, "定义域没有覆盖到错槽装备的一格").toBe(true);
  });
});

describe("不变量 LP-2：合法态的捕获 → 打乱 → 套用（往返与幂等）", () => {
  beforeEach(resetPinia);

  it("任意境界 / 辅修席 / 传承：合法快照逐字段还原，连套两次是空操作", () => {
    let checked = 0;
    let sawSingleArtifactSeat = false;
    let sawMultiArtifactSeat = false;
    let sawHeritageBonus = false;
    let seed = 0;

    for (const major of MAJORS) {
      for (const library of LIBRARY_LEVELS) {
        for (const heritage of HERITAGE_CASES) {
          seed += 1;
          const f = seedBase(seed, major, library, heritage);
          const subCap = useDongfuStore().subGongfaSlots;
          const artCap = artifactSeatCap();
          const cultivation = useCultivationStore();
          const inventory = useInventoryStore();
          const loadouts = useLoadoutsStore();

          const snapshot = captureLoadout(`往返-${seed}`)!;
          expect(snapshot, `seed=${seed} 捕获失败`).not.toBeNull();
          expect(snapshot.mainGongfa).toBe(f.main);
          expect(snapshot.subGongfa).toEqual(f.subs.slice(0, subCap));
          expect(snapshot.artifactIds).toEqual(f.artIds.slice(0, artCap));
          expect(snapshot.equipment.weapon).toBe(f.weaponUid);
          expect(snapshot.equipment.body).toBe(f.bodyUid);

          // 打乱：装备全脱、辅修清空、法宝收起、主修换成另一门
          inventory.equipped = {};
          inventory.equippedArtifacts = [];
          cultivation.subGongfa = [];
          cultivation.equipMain(f.alternateMain);
          loadouts.list = [snapshot];

          expect(applyLoadout(snapshot.id), `seed=${seed} 套用失败`).toBe(true);
          expect(cultivation.mainGongfa).toBe(f.main);
          expect(cultivation.subGongfa).toEqual(f.subs.slice(0, subCap));
          expect(inventory.equippedArtifacts).toEqual(f.artIds.slice(0, artCap));
          expect(inventory.equipped.weapon).toBe(f.weaponUid);
          expect(inventory.equipped.body).toBe(f.bodyUid);

          const once = JSON.stringify({
            equipped: inventory.equipped,
            subs: cultivation.subGongfa,
            arts: inventory.equippedArtifacts,
            main: cultivation.mainGongfa,
          });
          expect(applyLoadout(snapshot.id)).toBe(true);
          expect(
            JSON.stringify({
              equipped: inventory.equipped,
              subs: cultivation.subGongfa,
              arts: inventory.equippedArtifacts,
              main: cultivation.mainGongfa,
            }),
            `seed=${seed} 连套两次不是空操作（幂等失败）`,
          ).toBe(once);

          if (artCap === 1) sawSingleArtifactSeat = true;
          if (artCap >= 2) sawMultiArtifactSeat = true;
          if (heritage.includes("baihuang")) sawHeritageBonus = true;
          checked += 1;
        }
      }
    }

    expect(checked).toBe(40);
    expect(checked).toBeGreaterThan(39);
    expect(sawSingleArtifactSeat).toBe(true);
    expect(sawMultiArtifactSeat).toBe(true);
    expect(sawHeritageBonus).toBe(true);
  });
});

describe("不变量 LP-3：法宝席位的口径与套用上限", () => {
  beforeEach(resetPinia);

  it("21 个境界 × 全部 2^8 个传承子集：cap = artifactSlotsFor + baihuang 加成", () => {
    const player = usePlayerStore();
    let checked = 0;
    let sawBaseOne = false;
    let sawBaseTwo = false;
    let sawBonus = false;

    for (let mask = 0; mask < 1 << HERITAGE_IDS.length; mask += 1) {
      const heritage = HERITAGE_IDS.filter((_, i) => (mask & (1 << i)) !== 0);
      player.reincarnation = { ...player.reincarnation, heritage };
      for (let major = 0; major <= 20; major += 1) {
        player.major = major;
        const slots = artifactSlotsFor(major);
        expect(slots).toBe(major >= 3 ? ARTIFACT_MAX_SLOTS : 1);
        const expected = slots + (heritage.includes("baihuang") ? 1 : 0);
        expect(
          artifactSeatCap(),
          `major=${major} heritage=${heritage.join(",") || "无"} 的席位口径不对`,
        ).toBe(expected);
        if (slots === 1) sawBaseOne = true;
        if (slots === 2) sawBaseTwo = true;
        if (heritage.includes("baihuang")) sawBonus = true;
        checked += 1;
      }
    }

    expect(checked).toBe((1 << HERITAGE_IDS.length) * 21);
    expect(checked).toBeGreaterThan(5000);
    expect(sawBaseOne).toBe(true);
    expect(sawBaseTwo).toBe(true);
    expect(sawBonus).toBe(true);
  });

  it("套用带 5 件法宝的构筑：落库数量恰好是 min(5, cap)，且不重复", () => {
    const five = ART_IDS.slice(0, 5);
    let checked = 0;
    for (const major of [0, 2, 3, 20]) {
      for (const heritage of HERITAGE_CASES) {
        resetPinia();
        const player = usePlayerStore();
        player.initCharacter("席位", emptyLinggen());
        player.major = major;
        player.reincarnation = { ...player.reincarnation, heritage: [...heritage] };
        const inventory = useInventoryStore();
        for (const id of five) inventory.addArtifact(id);
        const cap = artifactSeatCap();
        useLoadoutsStore().list = [
          loadoutOf({ id: "cap", name: "cap", artifactIds: [...five], equipment: {} }),
        ];

        expect(applyLoadout("cap")).toBe(true);
        expect(inventory.equippedArtifacts).toEqual(five.slice(0, cap));
        expect(new Set(inventory.equippedArtifacts).size).toBe(inventory.equippedArtifacts.length);
        expect(inventory.equippedArtifacts.length).toBeLessThanOrEqual(cap);
        checked += 1;
      }
    }
    expect(checked).toBe(8);
    expect(checked).toBeGreaterThan(5);
  });
});

/** 运行时坏形状：`level` 来自 JSON / 手改档时可以是任何东西 */
const BAD_LEVELS: unknown[] = [
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
  -1e9,
  -123.7,
  -1,
  -0.5,
  -0,
  0.5,
  3.7,
  8.9,
  9.5,
  9.9,
  10,
  1e9,
  Number.MAX_SAFE_INTEGER,
  "9",
  "x",
  null,
  undefined,
  {},
  [],
  true,
];

/** `safeLevel` 的独立模型：非有限（含非 number）→ 0；否则 floor 后夹回 0..9 */
function safeLevelModel(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return 0;
  return Math.min(ARTIFACT_MAX_LEVEL, Math.max(0, Math.floor(raw)));
}

describe("不变量 AL-1：合法祭炼等级 0..9 上的等价与线性", () => {
  it("49 件法宝 × 10 个等级：safeLevel 恒等、倍率线性、标签 / 数值 / 下一重账同源", () => {
    let checked = 0;
    for (const def of ARTIFACTS) {
      const quality = artifactQualityMult(def.quality);
      for (let level = 0; level <= ARTIFACT_MAX_LEVEL; level += 1) {
        expect(artifactLevelMult(level), `level=${level} 的倍率不是线性式`).toBe(
          1 + level * ARTIFACT_LEVEL_BONUS,
        );
        expect(artifactLevelLabel(level)).toBe(`祭炼 ${level}/${ARTIFACT_MAX_LEVEL} 重`);

        const value = artifactValue(def, level);
        const mult = quality * artifactLevelMult(level);
        for (const [key, raw] of Object.entries(def.passive)) {
          const base = raw ?? 0;
          expect(
            value.passive[key as keyof StatMods],
            `${def.id}@${level} 的被动 ${key} 与基线 × 倍率不符`,
          ).toBe(base * mult);
          expect(Number.isFinite(value.passive[key as keyof StatMods]!)).toBe(true);
        }
        expect(Number.isFinite(value.active.amount)).toBe(true);
        expect(value.active.amount).toBeGreaterThanOrEqual(0);
        if (value.active.heal !== undefined) {
          expect(Number.isFinite(value.active.heal)).toBe(true);
          expect(value.active.heal).toBeGreaterThanOrEqual(0);
        }

        const next = artifactNextLevelGain(def, level);
        if (level >= ARTIFACT_MAX_LEVEL) {
          expect(next, `满重 ${def.id} 的下一重账应为 null`).toBeNull();
        } else {
          expect(next, `${def.id}@${level} 的下一重账缺失`).not.toBeNull();
          expect(next!.level).toBe(level + 1);
          for (const row of next!.passive) {
            expect(row.to, `${def.id} 的被动 ${row.key} 下一重反而更小`).toBeGreaterThanOrEqual(
              row.from,
            );
          }
        }
        checked += 1;
      }

      // 等级轴上的单调：多炼一重不会让任何被动或神通数值下降
      for (let level = 0; level < ARTIFACT_MAX_LEVEL; level += 1) {
        const lower = artifactValue(def, level);
        const higher = artifactValue(def, level + 1);
        for (const key of Object.keys(def.passive)) {
          expect(
            higher.passive[key as keyof StatMods]!,
            `${def.id} 第 ${level + 1} 重的被动 ${key} 反而更低`,
          ).toBeGreaterThanOrEqual(lower.passive[key as keyof StatMods]! - 1e-12);
        }
        expect(higher.active.amount).toBeGreaterThanOrEqual(lower.active.amount - 1e-12);
        if (lower.active.heal !== undefined && higher.active.heal !== undefined) {
          expect(higher.active.heal).toBeGreaterThanOrEqual(lower.active.heal - 1e-12);
        }
      }
    }
    expect(checked).toBe(ARTIFACTS.length * (ARTIFACT_MAX_LEVEL + 1));
    expect(checked).toBeGreaterThan(400);
  });
});

describe("不变量 AL-2：祭炼等级是全函数（坏值一律夹进 0..9）", () => {
  it("49 件法宝 × 23 个坏值：倍率 / 标签 / 数值 / 下一重账都读同一个夹取值", () => {
    let checked = 0;
    let sawClampHigh = false;
    let sawClampLow = false;
    let sawFraction = false;

    for (const def of ARTIFACTS) {
      const quality = artifactQualityMult(def.quality);
      for (const raw of BAD_LEVELS) {
        const expected = safeLevelModel(raw);
        const levelMult = 1 + expected * ARTIFACT_LEVEL_BONUS;
        const mult = quality * levelMult;
        const label = artifactLevelLabel(raw as number);
        const value = artifactValue(def, raw as number);
        const next = artifactNextLevelGain(def, raw as number);

        expect(
          artifactLevelMult(raw as number),
          `${def.id} 的倍率对坏值 ${String(raw)} 未按夹取值计算`,
        ).toBe(levelMult);
        expect(label).toBe(`祭炼 ${expected}/${ARTIFACT_MAX_LEVEL} 重`);
        expect(label, `坏值 ${String(raw)} 印出了 NaN`).not.toContain("NaN");
        for (const [key, base] of Object.entries(def.passive)) {
          expect(
            value.passive[key as keyof StatMods],
            `${def.id} 的被动 ${key} 对坏值 ${String(raw)} 未按夹取值计算`,
          ).toBe((base ?? 0) * mult);
          expect(Number.isFinite(value.passive[key as keyof StatMods]!)).toBe(true);
        }
        expect(Number.isFinite(value.active.amount)).toBe(true);
        if (value.active.heal !== undefined) expect(Number.isFinite(value.active.heal)).toBe(true);
        if (expected >= ARTIFACT_MAX_LEVEL) {
          expect(next, `夹到满重后仍报出下一重账`).toBeNull();
          sawClampHigh = true;
        } else {
          expect(next).not.toBeNull();
          expect(next!.level).toBe(expected + 1);
        }
        if (expected === 0) sawClampLow = true;
        if (Number.isFinite(raw) && typeof raw === "number" && raw !== Math.floor(raw)) {
          sawFraction = true;
        }
        checked += 1;
      }
    }

    expect(checked).toBe(ARTIFACTS.length * BAD_LEVELS.length);
    expect(checked).toBeGreaterThan(1000);
    expect(sawClampHigh, "坏值域没有覆盖到「夹回满重」的一格").toBe(true);
    expect(sawClampLow, "坏值域没有覆盖到「夹回零重」的一格").toBe(true);
    expect(sawFraction, "坏值域没有覆盖到小数的一格").toBe(true);
  });
});
