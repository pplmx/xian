/**
 * 法宝 · 祭炼等级的形状与同一件不许占两席（F53 属性化）
 *
 * ## 为什么把固定样例改写成属性
 *
 * 反例搜猎（`src/core/fuzz/artifactSoulSaveFuzz.spec.ts`）用「对象 / 字符串 / 负数 /
 * 1e9」四组手挑的 `level` 与一组重复 `defId` 钉过这两条。本文件把输入空间铺开：
 * 等级取任意坏值（含 NaN / ±Infinity / 小数 / 布尔 / 数组），持有表与随身表取
 * 任意重复、未知 id、幽灵 id 的混排。期望值按 `stores/inventory.ts` 与
 * `data/artifacts.ts` 的公开口径从输入现算，不重复手写样例。
 *
 * ## 旧实现为什么红
 *
 * - **等级**：旧 `Math.floor(level || 0)` 对对象 / 非数字字符串得 NaN，
 *   `artifactLevelMult()` 直接变 NaN，`artifactLevelLabel()` 印「祭炼 NaN/9 重」，
 *   `artifactValue()` 的被动与神通也全是 NaN —— 本属性的 `Number.isFinite` 与
 *   「标签等于钳制后的整数」两处同时红。
 * - **重复**：旧 `sanitize()` 不按 `defId` 去重、也不去重 `equippedArtifacts`；
 *   同一件法宝在 `equipMods` 里被算两次（正常 0.05 → 0.1 的 2.85e7 对 2.60e7），
 *   而旧修形又只筛 `defId` 认得，坏 `level` 原样留下。
 *
 * ## 口径
 *
 * 修形只做「可消费」：等级修成 0..9 的有限整数（非有限按 0）、`defId` 留首件、
 * 认不得的 id 丢掉（既有口径）、随身表去重且只指向持有表。合法 0..9 与旧口径逐位相同。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { useInventoryStore } from "@/stores/inventory";
import {
  ARTIFACTS,
  ARTIFACT_MAX_LEVEL,
  ARTIFACT_MAX_SLOTS,
  artifactDef,
  artifactLevelLabel,
  artifactLevelMult,
  artifactNextLevelGain,
  artifactValue,
} from "@/data/artifacts";
import { asNonNegInt } from "@/utils/saveShape";
import { mergeMods } from "@/core/statsCalc";
import { assertProperty, int, pick } from "@/test/propertyHarness";
import type { ArtifactOwned } from "@/types";

interface LevelCase {
  defIndex: number;
  raw: unknown;
}

interface ArtifactCase {
  artifacts: unknown[];
  equipped: unknown[];
}

/** 祭炼等级的定义域收口：非有限值按 0，负数归 0，超过上限夹回，再取整 */
function expectedLevel(raw: unknown): number {
  return Math.min(ARTIFACT_MAX_LEVEL, asNonNegInt(raw, 0));
}

/** 一半合法、一半坏形状 —— 坏形状里覆盖旧实现会算出 NaN 的那几类 */
const LEVEL_VALUES: unknown[] = [
  0,
  1,
  5,
  ARTIFACT_MAX_LEVEL,
  3.7,
  8.9,
  -5,
  -0.5,
  1e9,
  NaN,
  Infinity,
  -Infinity,
  {},
  [],
  "3",
  "x",
  null,
  undefined,
  true,
];
/** 旧 `Math.floor(level || 0)` 会得 NaN 或 1 的那几类 —— 生成器刻意偏置到它们 */
const NAN_LEVEL_VALUES: unknown[] = [{}, [], "3", "x", true];

function isFiniteValue(v: unknown): boolean {
  return typeof v === "number" && Number.isFinite(v);
}

beforeEach(() => {
  setActivePinia(createPinia());
});

describe("法宝 · 祭炼等级的读数与结算", () => {
  it("任意 level：倍率/标签/被动/下一重账都落在定义域内（旧实现：对象与非数字串得 NaN）", () => {
    let sawBadLevel = false;
    let sawNaNProng = false;
    let sawAtCap = false;
    let sawNext = false;

    expect(() =>
      assertProperty<LevelCase>({
        name: "artifactLevel 定义域守卫",
        seed: 0x53a0_2f1,
        runs: 48,
        gen: (rng) => ({
          defIndex: int(rng, 0, ARTIFACTS.length - 1),
          raw: rng() < 0.55 ? pick(rng, NAN_LEVEL_VALUES) : pick(rng, LEVEL_VALUES),
        }),
        check: ({ defIndex, raw }) => {
          const def = ARTIFACTS[defIndex]!;
          const lv = expectedLevel(raw);
          if (raw !== lv) sawBadLevel = true;
          if (typeof raw !== "number" && raw !== null && raw !== undefined) sawNaNProng = true;
          if (lv >= ARTIFACT_MAX_LEVEL) sawAtCap = true;
          else sawNext = true;

          const mult = artifactLevelMult(raw as number);
          const wantMult = 1 + lv * 0.08;
          if (!Number.isFinite(mult) || Math.abs(mult - wantMult) > 1e-12) {
            return `artifactLevelMult(${JSON.stringify(raw)}) = ${mult}，应为 ${wantMult} —— 坏等级漏进了乘法`;
          }

          const label = artifactLevelLabel(raw as number);
          const wantLabel = `祭炼 ${lv}/${ARTIFACT_MAX_LEVEL} 重`;
          if (label !== wantLabel) {
            return `artifactLevelLabel(${JSON.stringify(raw)}) = ${JSON.stringify(label)}，应为 ${JSON.stringify(wantLabel)}`;
          }

          const value = artifactValue(def, raw as number);
          const badPassive = Object.entries(value.passive).filter(([, v]) => !isFiniteValue(v));
          if (badPassive.length > 0) {
            return `artifactValue(${def.id}, ${JSON.stringify(raw)}) 的被动出现非有限值：${JSON.stringify(badPassive)}`;
          }
          if (!isFiniteValue(value.active.amount)) {
            return `artifactValue(${def.id}, ${JSON.stringify(raw)}) 的神通主体是 ${String(value.active.amount)}`;
          }
          if (value.active.heal !== undefined && !isFiniteValue(value.active.heal)) {
            return `artifactValue(${def.id}, ${JSON.stringify(raw)}) 的吸命回补是 ${String(value.active.heal)}`;
          }

          const gain = artifactNextLevelGain(def, raw as number);
          if (lv >= ARTIFACT_MAX_LEVEL) {
            if (gain !== null) {
              return `祭炼等级 ${JSON.stringify(raw)} 已到顶，下一重账却仍有值`;
            }
          } else {
            if (!gain) return `祭炼等级 ${JSON.stringify(raw)} 未到顶，下一重账却是 null`;
            if (gain.level !== lv + 1) {
              return `祭炼等级 ${JSON.stringify(raw)} 的下一重是 ${gain.level}，应为 ${lv + 1}`;
            }
            for (const row of gain.passive) {
              if (!isFiniteValue(row.from) || !isFiniteValue(row.to)) {
                return `下一重账的被动 ${row.key} 出现非有限值：${row.from} → ${row.to}`;
              }
            }
            if (gain.active) {
              if (!isFiniteValue(gain.active.from) || !isFiniteValue(gain.active.to)) {
                return `下一重账的神通出现非有限值：${gain.active.from} → ${gain.active.to}`;
              }
            }
            if (gain.heal && (!isFiniteValue(gain.heal.from) || !isFiniteValue(gain.heal.to))) {
              return `下一重账的吸命出现非有限值：${gain.heal.from} → ${gain.heal.to}`;
            }
          }
          return null;
        },
        shrink: (c, stillFails) => {
          const out: LevelCase[] = [];
          for (const raw of [{}, "x"] as unknown[]) {
            const next = { ...c, raw };
            if (stillFails(next)) out.push(next);
          }
          return out;
        },
      }),
    ).not.toThrow();

    expect(sawBadLevel, "随机输入没有一次落在坏等级上 —— 旧实现的红点没被走到").toBe(true);
    expect(sawNaNProng, "随机输入没有一次非数字等级 —— 旧实现 NaN 的分支空转").toBe(true);
    expect(sawAtCap, "随机输入没有一次到达祭炼上限 —— 满重分支空转").toBe(true);
    expect(sawNext, "随机输入没有一次可继续祭炼 —— 下一重账分支空转").toBe(true);
  });
});

describe("法宝 · 坏档持有表与随身表", () => {
  it("任意重复/坏等级/未知 id：修形后去重、等级成形、被动不翻倍（旧实现：原样透传）", () => {
    let sawDuplicate = false;
    let sawBadLevel = false;
    let sawNaNProng = false;
    let sawGhostEquipped = false;
    let sawEquipped = false;

    expect(() =>
      assertProperty<ArtifactCase>({
        name: "inventory.sanitize 法宝去重与等级",
        seed: 0x53b0_4d2,
        runs: 40,
        gen: (rng) => {
          setActivePinia(createPinia());
          const count = int(rng, 1, 5);
          const artifacts: unknown[] = Array.from({ length: count }, (_, i) => {
            const roll = rng();
            if (roll < 0.1) return pick(rng, [null, 0, "af", []] as const);
            const defId =
              roll < 0.2 ? pick(rng, ["af_bogus", 42, null] as const) : pick(rng, ARTIFACTS).id;
            return {
              defId,
              level: rng() < 0.55 ? pick(rng, NAN_LEVEL_VALUES) : pick(rng, LEVEL_VALUES),
              marker: i,
            };
          });
          const ids = artifacts
            .filter(
              (a): a is { defId: string } =>
                !!a &&
                typeof a === "object" &&
                typeof (a as { defId?: unknown }).defId === "string",
            )
            .map((a) => a.defId);
          const equipped: unknown[] = ids.filter(() => rng() < 0.7);
          if (rng() < 0.5) equipped.push(pick(rng, [ids[0], "af_ghost", 42, null] as unknown[]));
          return { artifacts, equipped };
        },
        check: ({ artifacts, equipped }) => {
          const inventory = useInventoryStore();
          (inventory as unknown as { artifacts: unknown }).artifacts = artifacts;
          (inventory as unknown as { equippedArtifacts: unknown }).equippedArtifacts = equipped;
          inventory.sanitize();

          const seen = new Set<string>();
          const expected: ArtifactOwned[] = [];
          for (const raw of artifacts) {
            if (
              !raw ||
              typeof raw !== "object" ||
              typeof (raw as { defId?: unknown }).defId !== "string"
            ) {
              continue;
            }
            const defId = (raw as { defId: string }).defId;
            if (!artifactDef(defId)) continue;
            if (seen.has(defId)) {
              sawDuplicate = true;
              continue;
            }
            seen.add(defId);
            const level = expectedLevel((raw as { level?: unknown }).level);
            if ((raw as { level?: unknown }).level !== level) sawBadLevel = true;
            const rawLevel = (raw as { level?: unknown }).level;
            if (typeof rawLevel !== "number" && rawLevel !== null && rawLevel !== undefined) {
              sawNaNProng = true;
            }
            expected.push({ defId, level });
          }

          if (inventory.artifacts.length !== expected.length) {
            return (
              `修形后持有 ${inventory.artifacts.length} 件法宝，按「认得 + defId 去重」应为 ${expected.length} 件` +
              `（输入 ${JSON.stringify(artifacts)}）`
            );
          }
          for (let i = 0; i < expected.length; i += 1) {
            const got = inventory.artifacts[i]!;
            if (got.defId !== expected[i]!.defId || got.level !== expected[i]!.level) {
              return `第 ${i} 件法宝应为 ${JSON.stringify(expected[i])}，实际 ${JSON.stringify({ defId: got.defId, level: got.level })}`;
            }
            const label = artifactLevelLabel(got.level);
            if (!label.startsWith(`祭炼 ${got.level}/`)) {
              return `第 ${i} 件法宝的等级读数 ${label} 与修形后的等级 ${got.level} 不符`;
            }
          }

          const owned = new Set(expected.map((a) => a.defId));
          const equippedStrings = Array.isArray(equipped)
            ? equipped.filter((x): x is string => typeof x === "string")
            : [];
          // B3：随身表截到「基础 2 + 传承 1」——任何境界/传承的可能席位，坏档不许超
          const expectedEquipped = [
            ...new Set(equippedStrings.filter((id) => owned.has(id))),
          ].slice(0, ARTIFACT_MAX_SLOTS + 1);
          if (JSON.stringify(inventory.equippedArtifacts) !== JSON.stringify(expectedEquipped)) {
            return (
              `随身表应为 ${JSON.stringify(expectedEquipped)}（去重 + 只指向持有表），` +
              `实际 ${JSON.stringify(inventory.equippedArtifacts)}`
            );
          }
          if (expectedEquipped.length < equippedStrings.length) {
            if (equippedStrings.some((id) => !owned.has(id))) sawGhostEquipped = true;
          }
          if (expectedEquipped.length > 0) sawEquipped = true;

          const expectedMods = mergeMods(
            expectedEquipped.map(
              (id) =>
                artifactValue(artifactDef(id)!, expected.find((a) => a.defId === id)!.level)
                  .passive,
            ),
          ) as Record<string, number | undefined>;
          const gotMods = inventory.equipMods as unknown as Record<string, number | undefined>;
          const keys = new Set([...Object.keys(expectedMods), ...Object.keys(gotMods)]);
          for (const key of keys) {
            const want = expectedMods[key] ?? 0;
            const got = gotMods[key] ?? 0;
            if (!Number.isFinite(got) || Math.abs(got - want) > 1e-9) {
              return `法宝被动 ${key} 应为 ${want}，实际 ${got} —— 同一件法宝被算了不止一次`;
            }
          }

          // 修形幂等：同一份坏档再跑一次，持有表与随身表都不许再动
          const before = JSON.stringify({
            artifacts: inventory.artifacts,
            equipped: inventory.equippedArtifacts,
          });
          inventory.sanitize();
          const after = JSON.stringify({
            artifacts: inventory.artifacts,
            equipped: inventory.equippedArtifacts,
          });
          if (before !== after) return "法宝修形不是幂等的 —— 第二次 sanitize 又改动了同一份输入";
          return null;
        },
        shrink: (c, stillFails) => {
          const out: ArtifactCase[] = [];
          for (let i = c.artifacts.length - 1; i >= 0; i -= 1) {
            const next = { ...c, artifacts: c.artifacts.filter((_, j) => j !== i) };
            if (stillFails(next)) out.push(next);
          }
          for (const next of [
            { ...c, equipped: [] as unknown[] },
            {
              ...c,
              artifacts: c.artifacts.map((raw) =>
                raw && typeof raw === "object" ? { ...raw, level: {} } : raw,
              ),
            },
          ]) {
            if (stillFails(next)) out.push(next);
          }
          return out;
        },
      }),
    ).not.toThrow();

    expect(sawDuplicate, "随机输入没有重复 defId —— 去重分支空转").toBe(true);
    expect(sawBadLevel, "随机输入没有一次坏等级 —— 等级修形分支空转").toBe(true);
    expect(sawNaNProng, "随机输入没有一次非数字等级 —— 旧实现 NaN 的分支空转").toBe(true);
    expect(sawGhostEquipped, "随机输入没有一次幽灵/重复随身 id —— 随身表分支空转").toBe(true);
    expect(sawEquipped, "随机输入没有一次真的装上法宝 —— 被动同源分支空转").toBe(true);
  });
});
