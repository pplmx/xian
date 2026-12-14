/**
 * 构筑席位 · 套用坏构筑与读档侧都不许「一份功法算两遍」（F56 属性化）
 *
 * ## 历史缺陷（commit 67d020df 的 F56）
 *
 * `core/loadoutService.applyLoadout` 把快照里的三张表**原样**写进 store：
 * `subGongfa` 直接赋值、`equippedArtifacts` 直接赋值。而「主辅不交、同一门功法
 * 一条、同一件法宝一份」这条纪律只在读档修形里写着：
 *
 * ```text
 *   坏构筑（形状合法、内容越界） → 套用后
 *     subGongfa 自带重复          → gongfaMods 把同一门功法算两遍
 *     主修类功法写进辅修席        → 多出一条本不该有的功法来源
 *     artifactIds 同一件重复      → equipMods 白拿两份被动
 * ```
 *
 * 修复分两处：写入口 `applyLoadout` 去重、按门类筛席位；读档侧
 * `cultivation.sanitize` 的 `subGongfa` 也去重。两条是同一句话，故本属性的随机输入
 * 同时覆盖「套用构筑」与「直接坏档」两条通路。
 *
 * ## 旧实现为什么红
 *
 * 旧 `applyLoadout` 的两行直接赋值：
 *
 * ```text
 *   subGongfa  = learnedSubs.filter((g) => g !== loadout.mainGongfa).slice(0, subCap)
 *   equipped   = ownedArts.slice(0, artifactCap)
 * ```
 *
 * 重复条目不在 `slice` 之前去重 → 辅修席够宽时重复会留下；`main` 类功法只要
 * 不等于快照的 `mainGongfa` 就会坐进辅修席；`artifactIds` 重复同理。
 * 旧 `cultivation.sanitize` 的 `subGongfa` 只做「已学 / 主辅同 id」两道过滤，
 * 不去重。本文件的生成器**保证**每组输入都带一条重复辅修、一条主修类占辅修席、
 * 一条重复法宝，故旧实现在第一组输入就红。
 *
 * ## 不变量（参考模型写出，不抄产品内部中间值）
 *
 * ```text
 *   套用后主修席：null，或「已学 ∧ gongfaDef.type === "main"」
 *   套用后辅修席：去重 ∧ 全部已学 ∧ 全部非 main 类 ∧ 不含主修
 *                 且按快照顺序取前 subGongfaSlots 席
 *   套用后法宝表：去重 ∧ 全部持有 ∧ 不超过 artifactSeatCap()
 *   词条账：gongfaMods 恰好等于「主修 + 各辅修」的 gongfaModsAt 合并
 * ```
 */
import { describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { ARTIFACTS } from "@/data/artifacts";
import { librarySubGongfaSlots } from "@/data/buildings";
import { GONGFA, gongfaDef } from "@/data/gongfa";
import { applyLoadout, artifactSeatCap } from "@/core/loadoutService";
import { mergeMods } from "@/core/statsCalc";
import { gongfaModsAt, useCultivationStore } from "@/stores/cultivation";
import { useDongfuStore } from "@/stores/dongfu";
import { useInventoryStore } from "@/stores/inventory";
import { useLoadoutsStore } from "@/stores/loadouts";
import { usePlayerStore } from "@/stores/player";
import { assertProperty, int, pick, shrinkNumbers } from "@/test/propertyHarness";
import type { Loadout } from "@/types";

type Rng = () => number;

const MAIN_IDS = GONGFA.filter((g) => g.type === "main").map((g) => g.id);
const SUB_IDS = GONGFA.filter((g) => g.type !== "main").map((g) => g.id);
const ARTIFACT_IDS = ARTIFACTS.map((a) => a.id);
/** 法宝位从 major 3 起是 2 格；重复件要留在佩戴表里，必须让上限 ≥ 2 */
const MAJOR_WITH_TWO_ARTIFACT_SLOTS = [3, 9, 15, 20];
/** 藏经阁 ≥3 级才有 ≥2 个辅修席；只给 1 席时重复条目会被 `slice` 顺手切掉 */
const LIBRARY_LEVELS = [3, 6, 9];

function shuffle<T>(rng: Rng, arr: readonly T[]): T[] {
  return [...arr].sort(() => rng() - 0.5);
}

/** 一次套用构筑的全部输入（纯数据，便于 shrink 直接改数组/数字后重跑） */
interface SeatCase {
  major: number;
  library: number;
  levels: Record<string, number>;
  currentMain: string | null;
  currentSubs: string[];
  ownedArts: string[];
  snapshotMain: string | null;
  snapshotSubs: string[];
  snapshotArts: string[];
}

/** 训练夹具：一套合法现状 + 一份内容越界的快照 */
function genSeatCase(rng: Rng): SeatCase {
  const learnedMain = shuffle(rng, MAIN_IDS).slice(0, 2);
  const learnedSub = shuffle(rng, SUB_IDS).slice(0, int(rng, 2, 4));
  const levels: Record<string, number> = {};
  for (const id of [...learnedMain, ...learnedSub]) levels[id] = int(rng, 1, 5);

  const currentMain = rng() < 0.8 ? pick(rng, learnedMain) : null;
  const currentSubs = shuffle(rng, learnedSub).slice(
    0,
    int(rng, 0, Math.min(1, learnedSub.length)),
  );
  const ownedArts = shuffle(rng, ARTIFACT_IDS).slice(0, 2);

  const unknownMain = pick(rng, MAIN_IDS);
  const unknownSub = pick(rng, SUB_IDS);
  const snapshotMain = pick(rng, [null, learnedMain[0]!, learnedSub[0]!, unknownMain]);
  // 主修类功法占辅修席：挑一门已学、且不是本次快照主修的 main 类功法
  const intruderMain = learnedMain.find((id) => id !== snapshotMain) ?? learnedMain[1]!;
  // 第一、二位放同一件法宝：旧实现 `slice(0, 2)` 之后重复仍在
  const snapshotArts = [ownedArts[0]!, ownedArts[0]!, ownedArts[1]!, unknownSub];
  const snapshotSubs = shuffle(rng, [
    ...learnedSub.slice(0, int(rng, 1, learnedSub.length)),
    // 保证至少一条重复（旧实现不去重）
    learnedSub[0]!,
    // 保证至少一条 main 类（旧实现只滤掉与快照主修相同 id 的那一条）
    intruderMain,
    pick(rng, [unknownSub, learnedSub[1] ?? learnedSub[0]!]),
  ]);
  return {
    major: pick(rng, MAJOR_WITH_TWO_ARTIFACT_SLOTS),
    library: pick(rng, LIBRARY_LEVELS),
    levels,
    currentMain,
    currentSubs,
    ownedArts,
    snapshotMain,
    snapshotSubs,
    snapshotArts,
  };
}

/** 参考模型：快照经席位纪律筛过之后应落在 store 里的三张表 */
function expectedSeats(input: SeatCase): {
  main: string | null;
  subs: string[];
  arts: string[];
  mods: string;
} {
  const learnt = (id: string): boolean => (input.levels[id] ?? 0) > 0;
  const snapshotMainOk =
    input.snapshotMain !== null &&
    learnt(input.snapshotMain) &&
    gongfaDef(input.snapshotMain)?.type === "main";
  const currentMainOk =
    input.currentMain !== null &&
    learnt(input.currentMain) &&
    gongfaDef(input.currentMain)?.type === "main";
  const main = snapshotMainOk ? input.snapshotMain : currentMainOk ? input.currentMain : null;

  const subCap = librarySubGongfaSlots(input.library);
  const subs = [...new Set(input.snapshotSubs)]
    .filter((id) => gongfaDef(id)?.type !== "main")
    .filter((id) => learnt(id))
    .filter((id) => id !== main)
    .slice(0, subCap);

  const artCap = artifactSeatCap();
  const arts = [...new Set(input.snapshotArts)]
    .filter((id) => input.ownedArts.includes(id))
    .slice(0, artCap);

  const sources = [];
  if (main) sources.push(gongfaModsAt(main, input.levels[main]!));
  for (const id of subs) sources.push(gongfaModsAt(id, input.levels[id]!));
  return { main, subs, arts, mods: JSON.stringify(mergeMods(sources)) };
}

function describeSeat(store: { mainGongfa: string | null; subGongfa: string[] }): string {
  return `主修=${store.mainGongfa ?? "空"} · 辅修=[${store.subGongfa.join(",")}]`;
}

/** 把夹具装进真 store 并套用坏构筑；返回失败原因（null = 通过） */
function checkSeatCase(input: SeatCase): string | null {
  setActivePinia(createPinia());
  const player = usePlayerStore();
  player.major = input.major;
  const dongfu = useDongfuStore();
  dongfu.levels = { ...dongfu.levels, library: input.library };
  const cultivation = useCultivationStore();
  cultivation.learned = { ...input.levels };
  cultivation.mainGongfa = input.currentMain;
  cultivation.subGongfa = [...input.currentSubs];
  const inventory = useInventoryStore();
  inventory.artifacts = input.ownedArts.map((defId) => ({ defId, level: 0 }));
  inventory.equippedArtifacts = input.ownedArts.slice(0, 1);
  const loadouts = useLoadoutsStore();
  const bad: Loadout = {
    id: "bad",
    name: "坏构筑",
    seal: "道",
    mainGongfa: input.snapshotMain,
    subGongfa: [...input.snapshotSubs],
    artifactIds: [...input.snapshotArts],
    equipment: {},
  };
  loadouts.list = [bad];

  const expected = expectedSeats(input);
  if (!applyLoadout("bad")) return "夹具失效：套用构筑返回 false";

  if (cultivation.mainGongfa !== expected.main) {
    return (
      `主修席应为「${expected.main ?? "空"}」，实际「${cultivation.mainGongfa ?? "空"}」` +
      ` —— 主修席只认已学的 main 类功法`
    );
  }
  if (new Set(cultivation.subGongfa).size !== cultivation.subGongfa.length) {
    return `辅修席留着重复条目 [${cultivation.subGongfa.join(",")}] —— 同一门功法被算了两遍`;
  }
  for (const id of cultivation.subGongfa) {
    if (gongfaDef(id)?.type === "main") {
      return `main 类功法「${id}」坐进了辅修席 —— 多出一条本不该有的功法来源`;
    }
    if ((input.levels[id] ?? 0) <= 0) return `未习得的「${id}」坐进了辅修席`;
    if (id === cultivation.mainGongfa) return `「${id}」同时占主修与辅修席 —— 幽灵占席`;
  }
  if (JSON.stringify(cultivation.subGongfa) !== JSON.stringify(expected.subs)) {
    return (
      `辅修席应为 [${expected.subs.join(",")}]，实际 [${cultivation.subGongfa.join(",")}]` +
      ` —— 席位顺序与容量纪律被改写`
    );
  }
  if (JSON.stringify(cultivation.gongfaMods) !== expected.mods) {
    return `功法词条账与「主修 + 去重辅修」不等 —— ${describeSeat(cultivation)} 的词条被放大`;
  }
  if (new Set(inventory.equippedArtifacts).size !== inventory.equippedArtifacts.length) {
    return `佩戴表留着重复法宝 [${inventory.equippedArtifacts.join(",")}] —— 白拿两份被动`;
  }
  for (const id of inventory.equippedArtifacts) {
    if (!input.ownedArts.includes(id)) return `未持有的法宝「${id}」被写进佩戴表`;
  }
  if (JSON.stringify(inventory.equippedArtifacts) !== JSON.stringify(expected.arts)) {
    return (
      `佩戴表应为 [${expected.arts.join(",")}]，实际 [${inventory.equippedArtifacts.join(",")}]` +
      ` —— 去重与席位上限不是同一套`
    );
  }
  return null;
}

/** 读档侧：坏档自带重复辅修时，修形必须收敛为「一条 = 一件」 */
interface ReadCase {
  levels: Record<string, number>;
  main: string | null;
  subs: string[];
}

function genReadCase(rng: Rng): ReadCase {
  const learnt = shuffle(rng, SUB_IDS).slice(0, int(rng, 1, 3));
  const levels: Record<string, number> = {};
  for (const id of learnt) levels[id] = int(rng, 1, 5);
  const main = rng() < 0.7 ? shuffle(rng, MAIN_IDS)[0]! : null;
  if (main) levels[main] = int(rng, 1, 5);
  const unknownSub = pick(rng, SUB_IDS);
  return {
    levels,
    main,
    subs: shuffle(rng, [learnt[0]!, learnt[0]!, learnt[1] ?? learnt[0]!, unknownSub]),
  };
}

function checkReadCase(input: ReadCase): string | null {
  setActivePinia(createPinia());
  const cultivation = useCultivationStore();
  cultivation.learned = { ...input.levels };
  cultivation.mainGongfa = input.main;
  cultivation.subGongfa = [...input.subs];
  cultivation.sanitize();

  if (new Set(cultivation.subGongfa).size !== cultivation.subGongfa.length) {
    return `读档修形后辅修席仍有重复 [${cultivation.subGongfa.join(",")}] —— 词条双计`;
  }
  for (const id of cultivation.subGongfa) {
    if (!(input.levels[id] ?? 0)) return `未习得的「${id}」过了读档修形`;
    if (id === cultivation.mainGongfa) return `「${id}」主辅同席`;
  }
  const sources = [];
  if (cultivation.mainGongfa) {
    sources.push(
      gongfaModsAt(cultivation.mainGongfa, cultivation.learned[cultivation.mainGongfa]!),
    );
  }
  for (const id of cultivation.subGongfa) {
    sources.push(gongfaModsAt(id, cultivation.learned[id]!));
  }
  if (JSON.stringify(cultivation.gongfaMods) !== JSON.stringify(mergeMods(sources))) {
    return `读档修形后的词条账与去重辅修席不等 —— [${cultivation.subGongfa.join(",")}] 被算重`;
  }
  return null;
}

/** 收缩：只做删条目 / 缩数字 / 清空主修，顺序固定，故最小反例可复现 */
function shrinkSeatCase(input: SeatCase, stillFails: (c: SeatCase) => boolean): SeatCase[] {
  const out: SeatCase[] = [];
  const arrays: (keyof Pick<
    SeatCase,
    "snapshotSubs" | "snapshotArts" | "ownedArts" | "currentSubs"
  >)[] = ["snapshotSubs", "snapshotArts", "ownedArts", "currentSubs"];
  for (const key of arrays) {
    const list = input[key];
    for (let i = 0; i < list.length; i += 1) {
      const next = { ...input, [key]: list.filter((_, j) => j !== i) } as SeatCase;
      if (stillFails(next)) out.push(next);
    }
  }
  if (input.currentMain !== null && stillFails({ ...input, currentMain: null })) {
    out.push({ ...input, currentMain: null });
  }
  if (input.snapshotMain !== null && stillFails({ ...input, snapshotMain: null })) {
    out.push({ ...input, snapshotMain: null });
  }
  out.push(...shrinkNumbers(input, ["major", "library"], stillFails));
  return out;
}

function shrinkReadCase(input: ReadCase, stillFails: (c: ReadCase) => boolean): ReadCase[] {
  const out: ReadCase[] = [];
  for (let i = 0; i < input.subs.length; i += 1) {
    const next = { ...input, subs: input.subs.filter((_, j) => j !== i) };
    if (stillFails(next)) out.push(next);
  }
  if (input.main !== null) {
    const next = { ...input, main: null };
    if (stillFails(next)) out.push(next);
  }
  return out;
}

describe("F56 · 构筑席位去重", () => {
  it("任意坏构筑（重复辅修 / main 类占辅修 / 重复法宝）：套用后席位与词条账都是单份", () => {
    let sawDuplicateSub = false;
    let sawMainTypeInSubs = false;
    let sawDuplicateArt = false;
    expect(() =>
      assertProperty<SeatCase>({
        name: "loadout.apply 坏构筑席位去重",
        seed: 0x56a0_1e5,
        runs: 40,
        gen: genSeatCase,
        check: (input) => {
          if (new Set(input.snapshotSubs).size !== input.snapshotSubs.length)
            sawDuplicateSub = true;
          if (input.snapshotSubs.some((id) => gongfaDef(id)?.type === "main")) {
            sawMainTypeInSubs = true;
          }
          if (new Set(input.snapshotArts).size !== input.snapshotArts.length)
            sawDuplicateArt = true;
          return checkSeatCase(input);
        },
        shrink: shrinkSeatCase,
      }),
    ).not.toThrow();
    // 反空转：生成器保证这三类越界内容真的出现，否则属性只是「合法态往返」
    expect(sawDuplicateSub, "随机输入没走到重复辅修").toBe(true);
    expect(sawMainTypeInSubs, "随机输入没走到 main 类占辅修席").toBe(true);
    expect(sawDuplicateArt, "随机输入没走到重复法宝").toBe(true);
  });

  it("读档侧同等纪律：subGongfa 自带重复时 sanitize 收成一条，词条账不放大", () => {
    let sawDuplicate = false;
    expect(() =>
      assertProperty<ReadCase>({
        name: "cultivation.sanitize 辅修去重",
        seed: 0x56b0_1e5,
        runs: 32,
        gen: genReadCase,
        check: (input) => {
          if (new Set(input.subs).size !== input.subs.length) sawDuplicate = true;
          return checkReadCase(input);
        },
        shrink: shrinkReadCase,
      }),
    ).not.toThrow();
    expect(sawDuplicate, "随机输入没走到重复辅修").toBe(true);
  });
});
