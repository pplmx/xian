/**
 * buff 生命周期 · 修形只收「有限数字的 endsAt」（F57 属性化）
 *
 * ## 历史缺陷（commit 67d020df 的 F57）
 *
 * 存档/导入里的 buff 表是 `{ defId, endsAt }[]`。旧 `cultivation.sanitize` 的钳制
 * 分支是：
 *
 * ```text
 *   if (cap === undefined || !Number.isFinite(b.endsAt)) return b;   // ← 原样返回
 * ```
 *
 * 于是一条 `endsAt: "1e999"`（JSON 里的合法字符串）或 `1e999`（溢出成 `Infinity`）
 * 的实例过修形后仍是「永远不到期」：`activeBuffsOf` 报 `remainingSec=∞`、状态胶囊
 * 倒计时显示「—」、`buffMods` 永久生效。修法是让修形谓词要求 `endsAt` 是**有限
 * number**，不合则整条丢弃 —— 合法档的 endsAt 恒为 number，故不会误杀。
 *
 * ## 旧实现为什么红
 *
 * 生成器保证每组输入同时含「非有限 endsAt」「有限未来/过去 endsAt」「重复 defId」
 * 与「超出单次服用上限的存量」，且第一条永远是非有限值。旧实现跑完修形后
 * `buffs[0].endsAt` 仍是 `"1e999"` / `Infinity` / `NaN` —— 本属性第一条不变量
 * 就红，`activeBuffsOf` 的 `remainingSec` 也随之不是有限数。
 *
 * ## 不变量
 *
 * ```text
 *   ① 修形后每条 buff：defId 是字符串、endsAt 是有限 number、defId 唯一
 *   ② 留下的 defId 恰好是「至少有一条有限 endsAt」的那些，取其中最大的那个
 *      （有单次服用上限的再钳到 now + cap；上限只在施加时生效，这是读档补钳）
 *   ③ 生效读数的 remainingSec 必须是有限数 —— 倒计时不许出现「—」
 *   ④ 修形幂等：同一份 buff 表再跑一遍，逐字段不变
 * ```
 */
import { describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { activeBuffsOf, buffCapSec } from "@/core/engineBuffs";
import { BUFFS } from "@/data/buffs";
import { useCultivationStore } from "@/stores/cultivation";
import { assertProperty, int, pick } from "@/test/propertyHarness";
import type { BuffInstance } from "@/types";

type Rng = () => number;

const KNOWN = BUFFS.map((b) => b.id);
/** 有单次服用上限的一类（丹药增益）：读档会把超上限存量钳回去 */
const CAPPED = KNOWN.filter((id) => buffCapSec(id) !== undefined);
const NON_FINITE: unknown[] = [
  "1e999",
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
  Number.NaN,
  "12345",
  null,
  undefined,
  {},
];

interface RawBuff {
  defId: string;
  endsAt: unknown;
}

interface BuffCase {
  buffs: RawBuff[];
}

function finiteFuture(rng: Rng, capSec: number | undefined, beyondCap: boolean): number {
  if (capSec === undefined) return Date.now() + int(rng, 60, 600) * 1000;
  return Date.now() + Math.round(capSec * (beyondCap ? 4 : 0.4) * 1000);
}

/**
 * 训练夹具固定四段：
 *
 * ```text
 *   0  非有限 endsAt（旧实现的原样返回分支）
 *   1  有限但超出单次上限（钳制分支）
 *   2  有限且在限内（control）
 *   3  与 2 同 defId 的重复项（去重取更晚）
 *   4+ 随机形状
 * ```
 */
function genBuffCase(rng: Rng): BuffCase {
  const cappedId = CAPPED.length > 0 ? pick(rng, CAPPED) : pick(rng, KNOWN);
  const plainId = pick(rng, KNOWN);
  const buffs: RawBuff[] = [
    // 未登记的 defId + 非有限 endsAt：整条必须被丢弃（不在任何有限来源里）
    { defId: "buff_ghost_endsat", endsAt: pick(rng, NON_FINITE) },
    { defId: cappedId, endsAt: finiteFuture(rng, buffCapSec(cappedId), true) },
    { defId: plainId, endsAt: finiteFuture(rng, buffCapSec(plainId), false) },
    {
      defId: plainId,
      endsAt:
        Date.now() + Math.round((buffCapSec(plainId) ?? 1200) * 0.2 * 1000) + int(rng, 1, 3000),
    },
  ];
  for (let i = int(rng, 0, 2); i > 0; i -= 1) {
    const defId = rng() < 0.75 ? pick(rng, KNOWN) : "buff_not_defined";
    buffs.push({
      defId,
      endsAt:
        rng() < 0.5 ? finiteFuture(rng, buffCapSec(defId), rng() < 0.5) : pick(rng, NON_FINITE),
    });
  }
  return { buffs };
}

function expectedSurvivors(input: BuffCase): Map<string, number> {
  const out = new Map<string, number>();
  for (const b of input.buffs) {
    if (typeof b.endsAt !== "number" || !Number.isFinite(b.endsAt)) continue;
    const prev = out.get(b.defId);
    if (prev === undefined || b.endsAt > prev) out.set(b.defId, b.endsAt);
  }
  return out;
}

function checkBuffCase(input: BuffCase): string | null {
  setActivePinia(createPinia());
  const cultivation = useCultivationStore();
  cultivation.buffs = input.buffs as unknown as BuffInstance[];
  const before = Date.now();
  cultivation.sanitize();
  const after = Date.now();

  /*
   * ① 形状：任何一条残留的非有限 endsAt 都会让状态「永不结束」。
   */
  for (const [index, b] of cultivation.buffs.entries()) {
    if (typeof b.defId !== "string") return `第 ${index} 条 buff 的 defId 不是字符串`;
    if (typeof b.endsAt !== "number" || !Number.isFinite(b.endsAt)) {
      return (
        `第 ${index} 条「${b.defId}」的 endsAt 修形后仍是 ` +
        `${String(b.endsAt)}（${typeof b.endsAt}）—— 这条状态永不结束，倒计时显示「—」`
      );
    }
  }
  const ids = cultivation.buffs.map((b) => b.defId);
  if (new Set(ids).size !== ids.length) {
    return `修形后仍有重复 defId [${ids.join(",")}] —— 同一状态被算了两份`;
  }

  /*
   * ② 留下谁、留多晚：只由「有限 endsAt 的最大值」与读档补钳决定。
   */
  const expected = expectedSurvivors(input);
  if (cultivation.buffs.length !== expected.size) {
    return (
      `应有 ${expected.size} 条状态留下（${[...expected.keys()].join(",")}），` +
      `实际 ${cultivation.buffs.length} 条（${ids.join(",")}）`
    );
  }
  for (const b of cultivation.buffs) {
    const raw = expected.get(b.defId);
    if (raw === undefined) return `「${b.defId}」没有有限 endsAt 来源，却留在了 buff 表里`;
    const cap = buffCapSec(b.defId);
    if (cap === undefined) {
      if (b.endsAt !== raw) {
        return `「${b.defId}」应留最晚的有限 endsAt=${raw}，实际 ${b.endsAt}`;
      }
      continue;
    }
    const limitLow = before + cap * 1000;
    const limitHigh = after + cap * 1000;
    if (raw <= limitLow) {
      if (b.endsAt !== raw) return `「${b.defId}」限内 endsAt 应保持 ${raw}，实际 ${b.endsAt}`;
    } else if (b.endsAt < limitLow || b.endsAt > limitHigh) {
      return (
        `「${b.defId}」的超限存量应钳到 now+${cap}s（${limitLow}~${limitHigh}），` +
        `实际 ${b.endsAt}`
      );
    }
  }

  /*
   * ③ 用户可见口径：状态胶囊倒计时读的是 remainingSec，必须是有限数。
   */
  for (const b of cultivation.buffs) {
    for (const view of activeBuffsOf([b], after)) {
      if (!Number.isFinite(view.remainingSec)) {
        return `「${b.defId}」的 remainingSec=${String(view.remainingSec)} —— 界面倒计时会显示「—」`;
      }
    }
  }

  /*
   * ④ 幂等：修形是固定点，第二次跑不许再改。
   */
  const once = JSON.stringify(cultivation.buffs);
  cultivation.sanitize();
  if (JSON.stringify(cultivation.buffs) !== once) {
    return `修形不是固定点：第二次跑改动了 buff 表 ${once} → ${JSON.stringify(cultivation.buffs)}`;
  }
  return null;
}

/** 收缩：删条目、把有限 endsAt 往 0 收；顺序固定，最小反例可复现 */
function shrinkBuffCase(input: BuffCase, stillFails: (c: BuffCase) => boolean): BuffCase[] {
  const out: BuffCase[] = [];
  for (let i = 0; i < input.buffs.length; i += 1) {
    const next = { buffs: input.buffs.filter((_, j) => j !== i) };
    if (stillFails(next)) out.push(next);
  }
  for (let i = 0; i < input.buffs.length; i += 1) {
    const endsAt = input.buffs[i]!.endsAt;
    if (typeof endsAt !== "number" || !Number.isFinite(endsAt)) continue;
    for (const smaller of [0, Math.trunc(endsAt / 2), endsAt - 1]) {
      if (!Number.isFinite(smaller) || smaller === endsAt) continue;
      const buffs = input.buffs.map((b, j) => (j === i ? { ...b, endsAt: smaller } : b));
      if (stillFails({ buffs })) out.push({ buffs });
    }
  }
  for (let i = 0; i < input.buffs.length; i += 1) {
    const buffs = input.buffs.map((b, j) => (j === i ? { ...b, defId: "buff_not_defined" } : b));
    if (stillFails({ buffs })) out.push({ buffs });
  }
  return out;
}

describe("F57 · buff 的 endsAt 必须是有限数字", () => {
  it("随机坏 endsAt（字符串 / ±Infinity / NaN / null / 重复 / 超上限）：修形后每条都可消费", () => {
    let sawNonFinite = false;
    let sawFinite = false;
    let sawClamp = false;
    let sawDroppedOnly = false;
    expect(() =>
      assertProperty<BuffCase>({
        name: "cultivation.sanitize buff endsAt 有限性",
        seed: 0x57b0_1e5,
        runs: 44,
        gen: genBuffCase,
        check: (input) => {
          const survivors = expectedSurvivors(input);
          if (input.buffs.some((b) => typeof b.endsAt !== "number" || !Number.isFinite(b.endsAt))) {
            sawNonFinite = true;
          }
          if (survivors.size > 0) sawFinite = true;
          // 有状态被整条丢弃（它的全部 endsAt 都不是有限数）
          if (
            input.buffs.some(
              (b) =>
                (typeof b.endsAt !== "number" || !Number.isFinite(b.endsAt)) &&
                !survivors.has(b.defId),
            )
          ) {
            sawDroppedOnly = true;
          }
          // 有有限 endsAt 超出单次服用上限（走钳制分支）
          for (const [defId, raw] of survivors) {
            const cap = buffCapSec(defId);
            if (cap !== undefined && raw > Date.now() + cap * 1000) sawClamp = true;
          }
          return checkBuffCase(input);
        },
        shrink: shrinkBuffCase,
      }),
    ).not.toThrow();
    expect(sawNonFinite, "随机输入没走到非有限 endsAt").toBe(true);
    expect(sawFinite, "随机输入里没有一条有限 endsAt —— 属性只在测丢弃").toBe(true);
    expect(sawClamp, "随机输入没走到读档上限钳制").toBe(true);
    expect(sawDroppedOnly, "随机输入没有「整条被丢弃」的 defId").toBe(true);
  });
});
