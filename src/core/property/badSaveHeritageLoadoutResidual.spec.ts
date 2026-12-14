/**
 * 传承用量与构筑快照 · 第一站与逐元素收形（F71 / F72 属性化）
 *
 * ## 历史缺陷（commit a7362ad1 的 F71–F74 一批）
 *
 * - **F71** `stores/player.ts` 的 `sanitizeHeritageUses` 用裸 `Number(n)` 转传承用量：
 *   `Number({"toString":null})` 抛 `TypeError: Cannot convert object to primitive value`。
 *   player 是 `sanitizeOfflineInputs()` 的**第一站**，逐站隔离把这个异常接住后，
 *   player 整站不再修形 —— 同档里的 `nemeses:"x"`、`linggen`、`regionStats`
 *   都会原样留到消费侧。修法：非数字视为未使用并丢键，正整数按各传承上限钳。
 * - **F72** `stores/loadouts.ts` 的 sanitize 只查外层：`subGongfa` 元素、
 *   `equipment` 槽值、`artifactIds` 元素、`name`/`mainGongfa` 的类型都没查。
 *   点「切换构筑」时 `applyLoadout` 在 `cultivation.learned[g]` 用对象当属性键抛
 *   同一 TypeError；`name` 写进模板串也会抛。修法：逐项收形 + `applyLoadout`
 *   内再挡一次非字符串 uid / 子项。
 *
 * ## 旧实现为什么红
 *
 * ```text
 *   F71  随机输入里只要有一门传承用量是 {"toString":null} → 旧 sanitize 直接抛，
 *        「修形不抛」当场红；即使不抛，「下游 nemeses 已修成数组」也红
 *        （旧实现整站跳过，字符串 "x" 原样留着）。
 *   F72  旧 sanitize 只 filter 外层：对象元素留在 subGongfa / equipment 槽值里
 *        → 「每个子项都是非空字符串」红；name:12345 原样留着
 *        → 「name 是非空字符串」红。
 * ```
 *
 * ## 口径
 *
 * 两个属性都按修形站的公开口径从输入现算：
 * 传承只留 `heritageDef(id)` 认识且 `floor` 后 > 0 的键，值 ≤ 各传承上限；
 * 构筑外层坏形状整条丢，内层坏元素丢、好元素留、数组去重。`asStringArray` 只筛
 * 类型不筛空串（空串 id 在 `applyLoadout` 里查不到就是「缺失」，不会崩），
 * 故这里也按「字符串」判，不额外要求非空；`equipment` 槽值由修形站显式挡空串，
 * 那条仍按非空断言。
 * 期望不抄修形后的 store 值，失败时装置给出种子与最小反例。
 */
import { describe, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { usePlayerStore } from "@/stores/player";
import { useLoadoutsStore } from "@/stores/loadouts";
import { applyLoadout } from "@/core/loadoutService";
import { HERITAGE_DEFS, heritageDef, type HeritageId } from "@/data/heritage";
import { craftGuaranteeCrafts } from "@/core/heritageEffects";
import { GONGFA } from "@/data/gongfa";
import { ARTIFACTS } from "@/data/artifacts";
import { EQUIP_SLOT_NAMES } from "@/data/equipment";
import { NAME_MAX } from "@/utils/nameLimit";
import { assertProperty, int, pick } from "@/test/propertyHarness";

const HERITAGE_IDS = HERITAGE_DEFS.map((h) => h.id);
const GONGFA_IDS = GONGFA.map((g) => g.id);
const ARTIFACT_IDS = ARTIFACTS.map((a) => a.id);
const SLOTS = Object.keys(EQUIP_SLOT_NAMES);

const BOMB = { toString: null };

const BAD_USES: readonly unknown[] = [
  0,
  -2,
  0.5,
  1e9,
  1e308,
  "7",
  "",
  "x",
  BOMB,
  [1],
  null,
  true,
  Number.POSITIVE_INFINITY,
  Number.NaN,
];

interface UsesCase {
  uses: unknown;
}

function genUses(rng: () => number): UsesCase {
  const uses: Record<string, unknown> = {};
  const length = int(rng, 0, 6);
  for (let i = 0; i < length; i += 1) {
    const id = rng() < 0.8 ? pick(rng, HERITAGE_IDS) : pick(rng, ["ghost", "__bad__"]);
    uses[id] = rng() < 0.45 ? int(rng, 1, 5) : pick(rng, BAD_USES);
  }
  return { uses };
}

/** 修形站对传承用量的公开口径 */
function expectedUses(raw: unknown): Record<string, number> {
  const src = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const out: Record<string, number> = {};
  for (const [id, n] of Object.entries(src)) {
    if (!heritageDef(id)) continue;
    const numeric =
      typeof n === "number" ? n : typeof n === "string" && n.trim() !== "" ? Number(n) : Number.NaN;
    const value = Number.isFinite(numeric) ? Math.max(0, Math.floor(numeric)) : 0;
    const max = craftGuaranteeCrafts([id as HeritageId]) || 1;
    if (value > 0) out[id] = Math.min(value, max);
  }
  return out;
}

interface LoadoutCase {
  list: unknown[];
}

function rawElement(rng: () => number, pool: readonly string[]): unknown {
  const roll = rng();
  if (roll < 0.5) return pick(rng, pool);
  if (roll < 0.75) return pick(rng, pool); // 重复条目，修形要去重
  return pick(rng, [5, null, undefined, {}, BOMB, [{}], ""]);
}

function rawName(rng: () => number): unknown {
  const roll = rng();
  if (roll < 0.5) return pick(rng, ["剑修·破军", "  /  守山  "]);
  if (roll < 0.7) return "长".repeat(NAME_MAX + 20);
  return pick(rng, [12345, "", "   ", null, {}, BOMB]);
}

function rawLoadout(rng: () => number, index: number): unknown {
  if (rng() < 0.15) {
    return pick(rng, [null, 5, "x", [], { id: 7, equipment: {}, subGongfa: [], artifactIds: [] }]);
  }
  const equipment: Record<string, unknown> = {};
  const slotCount = int(rng, 0, 3);
  for (let i = 0; i < slotCount; i += 1) {
    const slot = rng() < 0.8 ? pick(rng, SLOTS) : pick(rng, ["bogusSlot", "__proto__like"]);
    equipment[slot] = rng() < 0.5 ? "uid-1" : pick(rng, ["uid-2", "", 5, null, {}, BOMB]);
  }
  return {
    id: rng() < 0.9 ? `l${index}` : pick(rng, [7, "", null]),
    name: rawName(rng),
    seal: rng() < 0.7 ? "道" : pick(rng, [5, null, {}, ""]),
    mainGongfa: rng() < 0.5 ? pick(rng, GONGFA_IDS) : pick(rng, [null, 5, {}, ""]),
    subGongfa: Array.from({ length: int(rng, 0, 4) }, () => rawElement(rng, GONGFA_IDS)),
    artifactIds: Array.from({ length: int(rng, 0, 3) }, () => rawElement(rng, ARTIFACT_IDS)),
    equipment,
  };
}

function genLoadouts(rng: () => number): LoadoutCase {
  const list = Array.from({ length: int(rng, 1, 2) }, (_, i) => rawLoadout(rng, i));
  return { list };
}

/** 修形站会留下的构筑条数：外层四项形状都对才留 */
function expectedLoadoutCount(raw: unknown[]): number {
  return raw.filter((l) => {
    if (!l || typeof l !== "object" || Array.isArray(l)) return false;
    const loadout = l as Record<string, unknown>;
    return (
      typeof loadout.id === "string" &&
      loadout.id !== "" &&
      !!loadout.equipment &&
      typeof loadout.equipment === "object" &&
      !Array.isArray(loadout.equipment) &&
      Array.isArray(loadout.subGongfa) &&
      Array.isArray(loadout.artifactIds)
    );
  }).length;
}

/** F71 收缩：只留一门传承，试最小坏形 */
function shrinkUses(input: UsesCase, stillFails: (candidate: UsesCase) => boolean): UsesCase[] {
  return [
    { uses: {} },
    { uses: { danxin: { toString: null } } },
    { uses: { danxin: 1e9 } },
    { uses: { ghost: 1 } },
    { uses: input.uses },
  ].filter(stillFails);
}

/** F72 收缩：只留一套构筑，试一个坏元素 */
function shrinkLoadouts(
  input: LoadoutCase,
  stillFails: (candidate: LoadoutCase) => boolean,
): LoadoutCase[] {
  const base = {
    id: "l1",
    name: "剑修",
    seal: "道",
    mainGongfa: null,
    subGongfa: [] as unknown[],
    artifactIds: [] as unknown[],
    equipment: {} as Record<string, unknown>,
  };
  return [
    { list: [] },
    { list: [base] },
    { list: [{ ...base, subGongfa: [{ toString: null }] }] },
    { list: [{ ...base, artifactIds: [{ toString: null }] }] },
    { list: [{ ...base, equipment: { weapon: { toString: null } } }] },
    { list: [{ ...base, name: 12345 }] },
    { list: input.list.slice(0, 1) },
  ].filter(stillFails);
}

describe("传承用量与构筑快照 · 收形", () => {
  it("F71 · 任意传承用量：player.sanitize 不抛，下游字段仍被修形", () => {
    let sawBomb = false;
    expect(() =>
      assertProperty<UsesCase>({
        name: "player.sanitize heritageUses 不进 Number()",
        seed: 0x71f71,
        runs: 48,
        gen: genUses,
        shrink: shrinkUses,
        check: ({ uses }) => {
          if (
            uses &&
            typeof uses === "object" &&
            Object.values(uses).some((n) => n && typeof n === "object")
          ) {
            sawBomb = true;
          }
          resetPinia();
          const player = usePlayerStore();
          player.reincarnation = { ...player.reincarnation, heritageUses: uses as never };
          player.nemeses = "x" as never;

          try {
            player.sanitize();
          } catch (e) {
            return `player.sanitize 对坏传承用量抛错（第一站整站跳过）—— ${(e as Error).message}`;
          }

          if (!Array.isArray(player.nemeses)) {
            return `nemeses=${String(player.nemeses)} 仍是坏形状 —— 第一站没抛，后面的字段才修得到`;
          }
          const fixed = player.reincarnation.heritageUses;
          const expected = expectedUses(uses);
          const actualKeys = Object.keys(fixed).sort();
          const expectedKeys = Object.keys(expected).sort();
          if (actualKeys.join(",") !== expectedKeys.join(",")) {
            return `heritageUses 键集 [${actualKeys.join(",")}]，应为 [${expectedKeys.join(",")}]`;
          }
          for (const id of expectedKeys) {
            if (fixed[id] !== expected[id]) {
              return `heritageUses.${id}=${String(fixed[id])}，应为 ${expected[id]}`;
            }
          }
          player.sanitize();
          if (JSON.stringify(player.reincarnation.heritageUses) !== JSON.stringify(fixed)) {
            return "二次修形改了 heritageUses —— 修形不是不动点";
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawBomb, "随机输入没走到对象传承用量 —— F71 的 Number() 抛错分支会空转").toBe(true);
  });

  it("F72 · 任意构筑坏元素：修形后逐项是字符串，切换构筑不抛", () => {
    let sawBombSub = false;
    let sawBombSlot = false;
    expect(() =>
      assertProperty<LoadoutCase>({
        name: "loadouts.sanitize 逐元素收形",
        seed: 0x72f72,
        runs: 40,
        gen: genLoadouts,
        shrink: shrinkLoadouts,
        check: ({ list: raw }) => {
          for (const entry of raw) {
            if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
            const loadout = entry as Record<string, unknown>;
            if (Array.isArray(loadout.subGongfa)) {
              if (loadout.subGongfa.some((g) => g && typeof g === "object")) sawBombSub = true;
            }
            if (loadout.equipment && typeof loadout.equipment === "object") {
              if (
                Object.values(loadout.equipment as Record<string, unknown>).some(
                  (uid) => uid && typeof uid === "object",
                )
              ) {
                sawBombSlot = true;
              }
            }
          }

          resetPinia();
          const loadouts = useLoadoutsStore();
          loadouts.list = raw as never;
          try {
            loadouts.sanitize();
          } catch (e) {
            return `loadouts.sanitize 对坏构筑抛错 —— ${(e as Error).message}`;
          }
          const fixed = loadouts.list;
          const expected = expectedLoadoutCount(raw);
          if (fixed.length !== expected) {
            return `修形后 ${fixed.length} 条构筑，应为 ${expected} 条 —— 外层坏形状整条丢，内层只丢元素`;
          }

          for (const loadout of fixed) {
            if (
              typeof loadout.name !== "string" ||
              !loadout.name ||
              loadout.name.length > NAME_MAX
            ) {
              return `name=${String(loadout.name)} 不是非空且不超 ${NAME_MAX} 的字符串`;
            }
            if (typeof loadout.seal !== "string") return `seal=${String(loadout.seal)} 不是字符串`;
            if (loadout.mainGongfa !== null && typeof loadout.mainGongfa !== "string") {
              return `mainGongfa=${String(loadout.mainGongfa)} 不是字符串/null`;
            }
            for (const key of ["subGongfa", "artifactIds"] as const) {
              const items = loadout[key];
              if (!Array.isArray(items) || items.some((item) => typeof item !== "string")) {
                return `${key} 含非字符串元素`;
              }
              if (new Set(items).size !== items.length) return `${key} 有重复条目`;
            }
            for (const [slot, uid] of Object.entries(loadout.equipment)) {
              if (!Object.prototype.hasOwnProperty.call(EQUIP_SLOT_NAMES, slot)) {
                return `equipment 槽位 ${slot} 不是真实 EquipSlot`;
              }
              if (typeof uid !== "string" || !uid) return `equipment.${slot} 不是非空字符串`;
            }
            try {
              applyLoadout(loadout.id);
            } catch (e) {
              return `applyLoadout(${loadout.id}) 抛错 —— ${(e as Error).message}`;
            }
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawBombSub, "随机输入没走到对象 subGongfa 元素 —— F72 的属性键分支会空转").toBe(true);
    expect(sawBombSlot, "随机输入没走到对象槽值 —— F72 的切换构筑分支会空转").toBe(true);
  });
});
