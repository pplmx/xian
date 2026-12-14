/**
 * 装备方案（loadouts）· 捕获/套用/席位写入的对抗搜猎
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * `loadoutService.spec` 守的是「捕获 → 打乱 → 一键还原」「缺件不崩」「槽位错配不穿错」
 * 「容量上限」四条固定样例；`stores/loadouts.spec` 守坏档的**外层形状**（equipment 为
 * null、subGongfa 不是数组、artifactIds 缺失）与删除/上限。两处都只喂**合法或整条丢弃**
 * 的输入，没有问过一个关键问题：
 *
 * ```text
 *   一条「形状全对、内容越界」的坏构筑 —— 主修被塞进辅修席、同一门功法重复两次、
 *   同一件法宝重复两次 —— 套用之后会怎样？
 * ```
 *
 * `applyLoadout` 把快照里的数组**原样**写进 store：`subGongfa` 直接赋值、`equippedArtifacts`
 * 直接赋值。而 `cultivation.ts` 的读档修形（第 63 行）与 `inventory.ts` 的法宝修形
 * （F53）各自都写着同一条纪律 —— **主/辅交集是幽灵占席、同一件法宝不得白拿两份被动**。
 * 这条纪律只在读档那一步成立，套用构筑这一步绕过了它。
 *
 * 输入空间：
 *
 * ```text
 *   合法态（境界/洞府辅修席/已学功法/已持法宝/已穿装备） → 捕获 → 打乱 → 套用
 *   坏构筑（形状合法，内容越界）：
 *     主修同时在 subGongfa / mainGongfa 是辅修类功法 / subGongfa 自带重复 /
 *     artifactIds 自带重复 / 列表长度超过当前席位
 *   读档侧：cultivation.subGongfa 自带重复（不经构筑，直接坏档）
 * ```
 *
 * ## 结论
 *
 * F56 是真缺陷（坏档可达）：套用构筑会写出「主辅同席」与「法宝重复佩戴」，
 * `gongfaMods` / `equipMods` 双计；同样的问题在 cultivation 读档侧也有一份
 * （subGongfa 不去重）。修复在 `loadoutService.applyLoadout`（去重 + 席位规则）与
 * `cultivation.sanitize`（subGongfa 去重）。下面的守卫与最小回归在修复前分别红在
 * 「m_taixuan 同时出现在主修与辅修」与「af_lihuo 在佩戴表里出现两次」。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { resetSaveWorldAndPinia } from "@/test/fuzzKit";
import { bootStores } from "@/test/specKit";
import { importSaveText } from "@/core/save";
import { sanitizeOfflineInputs } from "@/core/offline";
import { mulberry32, RandomService } from "@/utils/random";
import { generateEquipment } from "@/core/equipGen";
import { applyLoadout, artifactSeatCap, captureLoadout } from "@/core/loadoutService";
import { GONGFA, gongfaDef } from "@/data/gongfa";
import { ARTIFACTS } from "@/data/artifacts";
import { EQUIP_SLOT_NAMES, equipmentTemplate } from "@/data/equipment";
import { MAX_LOADOUTS, useLoadoutsStore } from "@/stores/loadouts";
import { usePlayerStore } from "@/stores/player";
import { useInventoryStore } from "@/stores/inventory";
import { useCultivationStore } from "@/stores/cultivation";
import { useDongfuStore } from "@/stores/dongfu";
import type { EquipSlot, Loadout } from "@/types";

type Rng = () => number;

function pick<T>(rng: Rng, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)]!;
}

function shuffle<T>(rng: Rng, arr: readonly T[]): T[] {
  return [...arr].sort(() => rng() - 0.5);
}

/** 可穿槽位（法宝另走 equippedArtifacts，不在这九个里） */
const SLOTS = (
  [
    "weapon",
    "head",
    "body",
    "wrist",
    "belt",
    "boots",
    "necklace",
    "ring",
    "talisman",
  ] as EquipSlot[]
).filter((slot) => slot in EQUIP_SLOT_NAMES);

const MAIN_GONGFA = GONGFA.filter((g) => g.type === "main");
const SUB_GONGFA = GONGFA.filter((g) => g.type !== "main");

function badLoadout(over: Partial<Loadout>): Loadout {
  return {
    id: "bad",
    name: "坏构筑",
    seal: "道",
    mainGongfa: null,
    subGongfa: [],
    artifactIds: [],
    equipment: {},
    ...over,
  };
}

/** 合法夹具：境界、已学功法（主 + 至多席位数门辅）、已穿装备、已持法宝 */
function seedLegal(seed: number): {
  rng: Rng;
  main: string;
  subs: string[];
  equippedSlots: EquipSlot[];
  artifacts: string[];
} {
  resetPinia();
  const rng = mulberry32(seed);
  const player = usePlayerStore();
  player.initCharacter("夹具", { roots: [] } as never);
  player.major = pick(rng, [0, 3, 7, 15, 20]);
  player.sub = 0;

  const dongfu = useDongfuStore();
  dongfu.levels = { ...dongfu.levels, library: pick(rng, [0, 3, 6, 9]) };
  const cap = dongfu.subGongfaSlots;

  const cultivation = useCultivationStore();
  const main = pick(rng, MAIN_GONGFA);
  cultivation.learn(main.id);
  cultivation.equipMain(main.id);

  const subs = shuffle(rng, SUB_GONGFA)
    .slice(0, Math.floor(rng() * (cap + 1)))
    .map((g) => g.id);
  for (const id of subs) {
    cultivation.learn(id);
    cultivation.toggleSub(id, cap);
  }

  const inventory = useInventoryStore();
  const slots = shuffle(rng, SLOTS).slice(0, Math.floor(rng() * 4));
  const equipRng = new RandomService(mulberry32(seed + 977));
  for (const slot of slots) {
    const inst = generateEquipment(pick(rng, [1, 3, 5, 8]), equipRng, { slot });
    inventory.addEquipment(inst);
    inventory.equip(inst.uid, slot);
  }

  const artifacts = shuffle(rng, ARTIFACTS)
    .slice(0, Math.floor(rng() * 3))
    .map((a) => a.id);
  for (const id of artifacts) inventory.addArtifact(id);
  inventory.equippedArtifacts = artifacts.slice(0, artifactSeatCap());

  return { rng, main: main.id, subs, equippedSlots: slots, artifacts };
}

describe("装备方案 · 合法态往返（固定种子）", () => {
  beforeEach(resetPinia);

  it("捕获 → 打乱 → 套用：装备/辅修/法宝逐项还原（不超过当前席位）", () => {
    for (let seed = 1; seed <= 24; seed += 1) {
      const { main, equippedSlots } = seedLegal(seed);
      const inventory = useInventoryStore();
      const cultivation = useCultivationStore();
      const dongfu = useDongfuStore();
      const snapshot = captureLoadout(`往返${seed}`)!;
      expect(snapshot, `seed=${seed} 捕获失败`).not.toBeNull();
      const subCap = dongfu.subGongfaSlots;
      const artCap = artifactSeatCap();
      const wantSubs = snapshot.subGongfa.slice(0, subCap);
      const wantArts = snapshot.artifactIds.slice(0, artCap);

      // 打乱现状：全部卸下、辅修清空、法宝收起、主修也换一门
      inventory.equipped = {};
      cultivation.subGongfa = [];
      inventory.equippedArtifacts = [];
      const otherMain = MAIN_GONGFA.find((g) => g.id !== main)!;
      cultivation.learn(otherMain.id);
      cultivation.equipMain(otherMain.id);

      expect(applyLoadout(snapshot.id), `seed=${seed} 套用失败`).toBe(true);
      for (const [slot, uid] of Object.entries(snapshot.equipment)) {
        expect(inventory.equipped[slot as EquipSlot], `seed=${seed} 槽 ${slot} 未还原`).toBe(uid);
      }
      expect(cultivation.mainGongfa, `seed=${seed} 主修未还原`).toBe(main);
      expect(cultivation.subGongfa, `seed=${seed} 辅修未还原`).toEqual(wantSubs);
      expect(inventory.equippedArtifacts, `seed=${seed} 法宝未还原`).toEqual(wantArts);
      // 捕获时穿上的每个槽位都必须真的对得上模板（不是把 uid 塞错槽）
      for (const slot of equippedSlots) {
        const uid = inventory.equipped[slot];
        if (!uid) continue;
        const item = inventory.findItem(uid)!;
        expect(equipmentTemplate(item.templateId)?.slot).toBe(slot);
      }
    }
  });

  it("同一套连套两次：第二次是空操作（幂等）", () => {
    for (let seed = 1; seed <= 12; seed += 1) {
      seedLegal(seed);
      const inventory = useInventoryStore();
      const cultivation = useCultivationStore();
      const snapshot = captureLoadout(`幂等${seed}`)!;
      inventory.equipped = {};
      cultivation.subGongfa = [];
      inventory.equippedArtifacts = [];
      applyLoadout(snapshot.id);
      const once = {
        equipped: JSON.stringify(inventory.equipped),
        subs: JSON.stringify(cultivation.subGongfa),
        arts: JSON.stringify(inventory.equippedArtifacts),
      };
      applyLoadout(snapshot.id);
      expect({
        equipped: JSON.stringify(inventory.equipped),
        subs: JSON.stringify(cultivation.subGongfa),
        arts: JSON.stringify(inventory.equippedArtifacts),
      }).toEqual(once);
    }
  });

  it("守卫：快照里没有的槽位，套用不会把当前装备剥下来（跨世旧快照）", () => {
    resetPinia();
    const player = usePlayerStore();
    player.initCharacter("守旧", { roots: [] } as never);
    const inventory = useInventoryStore();
    const rng = new RandomService(mulberry32(5));
    const weapon = generateEquipment(3, rng, { slot: "weapon" });
    inventory.addEquipment(weapon);
    inventory.equip(weapon.uid, "weapon");
    const snapshot = captureLoadout("旧甲")!;
    inventory.removeEquipment(weapon.uid);

    const body = generateEquipment(3, new RandomService(mulberry32(6)), { slot: "body" });
    inventory.addEquipment(body);
    inventory.equip(body.uid, "body");

    applyLoadout(snapshot.id);
    expect(inventory.equipped.body, "快照里没有的槽位被剥掉了").toBe(body.uid);
    expect(inventory.equipped.weapon, "缺失件不该反向穿回").toBeUndefined();
  });

  it("守卫：容量上限仍生效，满了 captureLoadout 返回 null", () => {
    seedLegal(3);
    const loadouts = useLoadoutsStore();
    for (let i = 0; i < MAX_LOADOUTS; i += 1) captureLoadout(`第${i}套`);
    expect(loadouts.list.length).toBe(MAX_LOADOUTS);
    expect(captureLoadout("超载")).toBeNull();
  });
});

describe("F56 · 坏构筑把越界内容写进席位（主辅同席 / 重复佩戴）", () => {
  beforeEach(resetPinia);

  it("主修被同时塞进辅修席：套用后不得主辅同席，词条不得双计", () => {
    seedLegal(7);
    const cultivation = useCultivationStore();
    // 覆盖夹具：主修 m_taixuan 已学且已装配；快照说「没有主修、把它装进辅修」
    const main = gongfaDef("m_taixuan")!;
    cultivation.learn(main.id);
    cultivation.equipMain(main.id);
    cultivation.subGongfa = [];
    const loadouts = useLoadoutsStore();
    loadouts.list = [badLoadout({ mainGongfa: null, subGongfa: [main.id] })];
    const before = JSON.stringify(cultivation.gongfaMods);

    expect(applyLoadout("bad")).toBe(true);
    expect(
      cultivation.subGongfa,
      "主修功法被写进了辅修席 —— 同一门功法两处计词条（幽灵占席）",
    ).not.toContain(main.id);
    expect(cultivation.gongfaMods, "同一门功法的词条被算了两遍").toEqual(JSON.parse(before));
  });

  it("同一件法宝在快照里重复两次：佩戴表不得重复、被动不得双计", () => {
    seedLegal(8);
    const player = usePlayerStore();
    player.major = 15; // 元婴起两位，重复件才不会被席位上限顺手截掉
    const inventory = useInventoryStore();
    inventory.artifacts = [{ defId: "af_lihuo", level: 0 }];
    inventory.equippedArtifacts = ["af_lihuo"];
    const baseline = JSON.stringify(inventory.equipMods);

    const loadouts = useLoadoutsStore();
    loadouts.list = [badLoadout({ artifactIds: ["af_lihuo", "af_lihuo"] })];
    expect(applyLoadout("bad")).toBe(true);
    expect(
      new Set(inventory.equippedArtifacts).size,
      "同一件法宝在佩戴表里出现了两次 —— 白拿两份被动",
    ).toBe(inventory.equippedArtifacts.length);
    expect(inventory.equipMods, "同一件法宝的被动被算了两遍").toEqual(JSON.parse(baseline));
  });

  it("辅修席够宽时，快照里的重复辅修条目不得双计", () => {
    seedLegal(9);
    const dongfu = useDongfuStore();
    dongfu.levels = { ...dongfu.levels, library: 6 }; // 3 席
    const cultivation = useCultivationStore();
    for (const id of ["s_tuna", "s_wuxing"]) {
      cultivation.learn(id);
    }
    cultivation.subGongfa = ["s_tuna", "s_wuxing"];
    const single = JSON.stringify(cultivation.gongfaMods);

    const loadouts = useLoadoutsStore();
    loadouts.list = [badLoadout({ subGongfa: ["s_tuna", "s_tuna", "s_wuxing"] })];
    expect(applyLoadout("bad")).toBe(true);
    expect(new Set(cultivation.subGongfa).size, "辅修表里留着重复条目").toBe(
      cultivation.subGongfa.length,
    );
    expect(cultivation.gongfaMods, "重复辅修把词条放大了").toEqual(JSON.parse(single));
  });

  it("主修席不接受辅修类功法（快照里写错也不许坐上去）", () => {
    seedLegal(10);
    const cultivation = useCultivationStore();
    const mainBefore = cultivation.mainGongfa;
    const subType = SUB_GONGFA.find((g) => g.id !== mainBefore)!;
    cultivation.learn(subType.id);
    const loadouts = useLoadoutsStore();
    loadouts.list = [badLoadout({ mainGongfa: subType.id })];
    applyLoadout("bad");
    expect(
      cultivation.mainGongfa === null ? null : gongfaDef(cultivation.mainGongfa)?.type,
      "辅修类功法坐上了唯一主修席",
    ).toBe("main");
    expect(cultivation.mainGongfa).toBe(mainBefore);
  });

  it("读档侧同等纪律：cultivation.subGongfa 自带重复时 sanitize 必须收掉", () => {
    resetPinia();
    const cultivation = useCultivationStore();
    cultivation.learned = { s_tuna: 3 };
    cultivation.mainGongfa = null;
    cultivation.subGongfa = ["s_tuna"];
    const single = cultivation.gongfaMods;
    cultivation.subGongfa = ["s_tuna", "s_tuna"];
    cultivation.sanitize();
    expect(new Set(cultivation.subGongfa).size, "读档后辅修表仍有重复条目").toBe(
      cultivation.subGongfa.length,
    );
    // 单份与双份的词条必须不同 —— 防止「去重靠夹具本身没有词条」的空转
    expect(JSON.stringify(cultivation.gongfaMods)).toBe(JSON.stringify(single));
    expect(JSON.stringify(single)).not.toBe(JSON.stringify({}));
  });
});

describe("F56 · 真实导入链路（坏档 → 启动修形 → 套用）", () => {
  it("导入一份形状合法、内容越界的构筑，套用后仍不得双计", () => {
    resetSaveWorldAndPinia();
    const raw = JSON.stringify({
      game: "xuanshu",
      version: 2,
      exportedAt: Date.now(),
      data: {
        game: { started: true },
        player: { major: 15 },
        cultivation: {
          learned: { m_taixuan: 3, s_tuna: 2 },
          mainGongfa: "m_taixuan",
          subGongfa: [],
        },
        inventory: {
          artifacts: [{ defId: "af_lihuo", level: 0 }],
          equippedArtifacts: ["af_lihuo"],
        },
        loadouts: {
          list: [
            {
              id: "bad",
              name: "坏",
              seal: "道",
              mainGongfa: null,
              subGongfa: ["m_taixuan"],
              artifactIds: ["af_lihuo", "af_lihuo"],
              equipment: {},
            },
          ],
        },
      },
    });
    expect(importSaveText(raw), "夹具失效：这份信封应通过导入门槛").toBeNull();
    bootStores();
    sanitizeOfflineInputs();
    const player = usePlayerStore();
    const cultivation = useCultivationStore();
    const inventory = useInventoryStore();
    expect(player.major).toBe(15);
    expect(inventory.artifacts.map((a) => a.defId)).toEqual(["af_lihuo"]);
    const beforeMods = JSON.stringify(cultivation.gongfaMods);

    expect(applyLoadout("bad")).toBe(true);
    expect(cultivation.subGongfa, "导入的坏构筑仍把主修塞进辅修席").not.toContain("m_taixuan");
    expect(cultivation.gongfaMods, "导入的坏构筑让功法词条双计").toEqual(JSON.parse(beforeMods));
    expect(new Set(inventory.equippedArtifacts).size, "导入的坏构筑让法宝重复佩戴").toBe(
      inventory.equippedArtifacts.length,
    );
  });
});
