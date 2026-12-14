/**
 * 形式化验证 · buff 生命周期（有限域全枚举）
 *
 * 第十八组（F57）修的是**读档修形**：`endsAt` 只收有限数字，同一 `defId` 只留一条。
 * `src/core/property/cultivationResidual.spec.ts` 用随机样本覆盖同一条纪律；本文件把
 * 定义域取成显式有限集逐格跑完，并断言枚举规模（防止「空集假绿」）。
 *
 *   BF-1  修形：46 条已登记状态 × 10 类 endsAt 形状（有限过去/未来、0、负、±Infinity、
 *         NaN、数字字符串、null）＋ 未知 defId ＋ 重复项。断言：修形后 `endsAt` 全是
 *         有限数字、`defId` 唯一、修形是幂等不动点；非有限的实例整条丢弃。
 *         （来源 `stores/cultivation.ts:79-101`；F57 修复前 `"1e999"` 可过。）
 *   BF-2  生效判据：`activeBuffsOf` 只认「已登记 + endsAt > now」，`remainingSec`
 *         是正有限秒数、顺序即实例顺序（来源 `core/engineBuffs.ts:192-224`）。
 *         定义域：46 条已登记 id × 5 个相对时刻 + 3 个未知 id × 5 + 混排列表。
 *   BF-3  `buffMods` 对任意修形后状态有界：生效集合 ⊆ 已登记 defId 且同 id 唯一，
 *         故每个词条键落在「全部定义的最小值之和 .. 最大值之和」之间（合并的递减
 *         权重 ≤ 1、软阈值斜率 ∈ [0,1]，见 §5.16 的归纳）。定义域：46 个单条 +
 *         全部 1,035 个二元子集 + 空集 + 全集 + 40 个固定种子随机子集。
 *   BF-4  过期单调：任意清单在 now 递增时生效条数不增、后刻生效集合 ⊆ 前刻；
 *         剪枝恰等于 `endsAt > now` 的子序列、同刻幂等、两个时刻的剪枝可交换。
 *         定义域：49 个（id × endsAt）项的全部单条与二元清单 × 5 个 now。
 *   BF-5  叠加 / 封顶：可消耗增益施加序列的剩余时长恰为 `min(k×时长, 上限)`；
 *         「白费 / 只延续到顶 / 足额」的预演与真实施加的延长量逐档对账；
 *         不受上限管的状态线性叠加；`buffStackCount` 的份数落在 1..2 且随余量单调。
 *         定义域：31 条可消耗 id × 5 次施加 + 11 个余量边界；15 条非可消耗 id × 4 次。
 *
 * 状态：BF-1~BF-5 全部已证（本文件 5 条）。
 * 运行：`bun run test -- src/core/formal`。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { BUFFS, buffDef } from "@/data/buffs";
import {
  CONSUMABLE_BUFF_CAP_MULT,
  activeBuffsOf,
  applyBuff,
  buffCapSec,
  buffOverflowOf,
  buffStackCount,
  pruneBuffList,
} from "@/core/engineBuffs";
import { mergeMods } from "@/core/statsCalc";
import { useCultivationStore } from "@/stores/cultivation";
import { mulberry32 } from "@/utils/random";
import type { BuffInstance, StatMods } from "@/types";

const BUFF_IDS = BUFFS.map((b) => b.id);
const CONSUMABLE = BUFFS.filter((b) => buffCapSec(b.id) !== undefined);
const NON_CONSUMABLE = BUFFS.filter((b) => buffCapSec(b.id) === undefined);
const SEC = 1000;

describe("不变量 BF-1：修形只留下有限 endsAt，且同一 defId 唯一（F57）", () => {
  beforeEach(resetPinia);

  it("46 条状态 × 10 类 endsAt 形状：非有限整条丢弃、有限逐字段保留、修形幂等", () => {
    const now = Date.now();
    const shapes: { label: string; value: number }[] = [
      { label: "有限未来", value: now + 60 * SEC },
      { label: "有限过去", value: now - 60 * SEC },
      { label: "0", value: 0 },
      { label: "-1", value: -1 },
      { label: "+Infinity", value: Number.POSITIVE_INFINITY },
      { label: "-Infinity", value: Number.NEGATIVE_INFINITY },
      { label: "NaN", value: Number.NaN },
      { label: "数字字符串 1e999", value: "1e999" as unknown as number },
      { label: "数字字符串 12345", value: "12345" as unknown as number },
      { label: "null", value: null as unknown as number },
    ];
    const cultivation = useCultivationStore();
    let checked = 0;
    let sawKept = false;
    let sawDropped = false;

    for (const id of BUFF_IDS) {
      for (const shape of shapes) {
        cultivation.buffs = [{ defId: id, endsAt: shape.value }];
        cultivation.sanitize();
        const finite = typeof shape.value === "number" && Number.isFinite(shape.value);
        if (finite) {
          expect(
            cultivation.buffs,
            `${id} 的${shape.label} endsAt 应被保留（有限数字是合法域）`,
          ).toEqual([{ defId: id, endsAt: shape.value }]);
          sawKept = true;
        } else {
          expect(
            cultivation.buffs,
            `${id} 的${shape.label} endsAt 没被丢弃 —— 会变成永久状态（F57）`,
          ).toEqual([]);
          sawDropped = true;
        }
        for (const buff of cultivation.buffs) {
          expect(Number.isFinite(buff.endsAt), `${id} 修形后 endsAt 仍不可消费`).toBe(true);
        }
        checked += 1;
      }
    }

    // 未知 defId 也走同一条 endsAt 判据：修形不按内容表删残留（内容改名后旧档不炸）
    for (const shape of shapes) {
      cultivation.buffs = [{ defId: "buff_not_defined", endsAt: shape.value }];
      cultivation.sanitize();
      const finite = typeof shape.value === "number" && Number.isFinite(shape.value);
      expect(cultivation.buffs.length).toBe(finite ? 1 : 0);
      checked += 1;
    }

    // 重复项：留到期更晚的那一条（坏档重复实例会让 activeBuffs 词条双算）
    for (const id of BUFF_IDS) {
      cultivation.buffs = [
        { defId: id, endsAt: now + 10 * SEC },
        { defId: id, endsAt: now + 20 * SEC },
        { defId: id, endsAt: "1e999" as unknown as number },
      ];
      cultivation.sanitize();
      expect(cultivation.buffs).toEqual([{ defId: id, endsAt: now + 20 * SEC }]);
      const first = JSON.stringify(cultivation.buffs);
      cultivation.sanitize();
      expect(JSON.stringify(cultivation.buffs), `${id} 修形不是不动点`).toBe(first);
      expect(new Set(cultivation.buffs.map((b) => b.defId)).size).toBe(cultivation.buffs.length);
      checked += 1;
    }

    expect(checked).toBe(BUFF_IDS.length * shapes.length + shapes.length + BUFF_IDS.length);
    expect(checked).toBeGreaterThan(500);
    expect(sawKept).toBe(true);
    expect(sawDropped).toBe(true);
  });
});

describe("不变量 BF-2：activeBuffsOf 的判据与读数", () => {
  it("已登记 + endsAt > now 才算生效；remainingSec 正有限、顺序即实例顺序", () => {
    const now = Date.now();
    const offsets = [-1, 0, 1, SEC, 3600 * SEC];
    let checked = 0;
    let sawActive = false;
    let sawExpired = false;

    for (const id of BUFF_IDS) {
      for (const offset of offsets) {
        const list: BuffInstance[] = [{ defId: id, endsAt: now + offset }];
        const active = activeBuffsOf(list, now);
        if (offset > 0) {
          expect(active.length, `${id} 在 endsAt>now 时未生效`).toBe(1);
          expect(active[0]!.def.id).toBe(id);
          expect(active[0]!.instance).toEqual(list[0]);
          expect(Number.isFinite(active[0]!.remainingSec)).toBe(true);
          expect(active[0]!.remainingSec).toBeGreaterThan(0);
          expect(active[0]!.remainingSec).toBe(offset / SEC);
          sawActive = true;
        } else {
          expect(active, `${id} 在 endsAt<=now 时仍生效（与心跳剪枝不同判据）`).toEqual([]);
          sawExpired = true;
        }
        checked += 1;
      }
    }

    for (const id of ["buff_not_defined", "", "BUFF_JULING"]) {
      for (const offset of offsets) {
        expect(activeBuffsOf([{ defId: id, endsAt: now + offset }], now)).toEqual([]);
        checked += 1;
      }
    }

    // 顺序：返回顺序即实例顺序（界面胶囊按这个顺序排）
    const mixed: BuffInstance[] = [
      { defId: BUFF_IDS[3]!, endsAt: now + 30 * SEC },
      { defId: BUFF_IDS[1]!, endsAt: now - SEC },
      { defId: BUFF_IDS[5]!, endsAt: now + 10 * SEC },
      { defId: BUFF_IDS[2]!, endsAt: now + 20 * SEC },
    ];
    const views = activeBuffsOf(mixed, now);
    expect(views.map((v) => v.def.id)).toEqual([BUFF_IDS[3], BUFF_IDS[5], BUFF_IDS[2]]);
    // 顺序即实例顺序，不按到期时刻重排
    expect(views.map((v) => v.remainingSec)).toEqual([30, 10, 20]);
    checked += 1;

    // 非有限 endsAt 是「永不成立」而不是「永远成立」；修形后的状态不会出现这几种形状，
    // 这一格只核纯函数对未修形输入的判据（NaN 不相等 → 不生效；+Infinity → 生效）
    expect(activeBuffsOf([{ defId: BUFF_IDS[0]!, endsAt: Number.NaN }], now)).toEqual([]);
    expect(
      activeBuffsOf([{ defId: BUFF_IDS[0]!, endsAt: Number.POSITIVE_INFINITY }], now).length,
    ).toBe(1);
    checked += 2;

    expect(checked).toBe(BUFF_IDS.length * offsets.length + 3 * offsets.length + 3);
    expect(checked).toBeGreaterThan(230);
    expect(sawActive).toBe(true);
    expect(sawExpired).toBe(true);
  });
});

describe("不变量 BF-3：buffMods 对任意修形后状态都有界", () => {
  beforeEach(resetPinia);

  /** 修形后状态取子集：同一 defId 只能有一条，故生效集合 = 已登记 id 的子集 */
  function modsFor(ids: readonly string[]): StatMods {
    const cultivation = useCultivationStore();
    const now = Date.now();
    cultivation.buffs = ids.map((defId) => ({ defId, endsAt: now + 3600 * SEC }));
    cultivation.pruneBuffs(now);
    return cultivation.buffMods;
  }

  it("46 单条 + 1,035 个二元子集 + 空集/全集/40 个随机子集：逐键落在全域上下界内，且与 mergeMods 同源", () => {
    const upper: Record<string, number> = {};
    const lower: Record<string, number> = {};
    const keys = new Set<string>();
    for (const def of BUFFS) {
      for (const [key, raw] of Object.entries(def.mods)) {
        const value = raw ?? 0;
        expect(Number.isFinite(value), `${def.id} 的词条 ${key} 不是有限数`).toBe(true);
        keys.add(key);
        if (value > 0) upper[key] = (upper[key] ?? 0) + value;
        else lower[key] = (lower[key] ?? 0) + value;
      }
    }

    const checkBounded = (mods: StatMods, label: string): void => {
      for (const [key, raw] of Object.entries(mods)) {
        const value = raw ?? 0;
        expect(keys.has(key), `${label} 冒出未登记的词条 ${key}`).toBe(true);
        expect(Number.isFinite(value), `${label} 的 ${key} 不是有限数`).toBe(true);
        expect(value, `${label} 的 ${key} 低于全域下界`).toBeGreaterThanOrEqual(
          (lower[key] ?? 0) - 1e-12,
        );
        expect(value, `${label} 的 ${key} 高于全域上界`).toBeLessThanOrEqual(
          (upper[key] ?? 0) + 1e-12,
        );
      }
    };

    const expectSameSource = (ids: readonly string[], label: string): void => {
      const got = modsFor(ids);
      const expected = mergeMods(ids.map((id) => buffDef(id)!.mods as StatMods));
      expect(got, `${label} 的属性汇总与生效定义不同源`).toEqual(expected);
      checkBounded(got, label);
    };

    let checked = 0;
    let sawMultiSource = false;
    let sawTightUpper = false;

    expectSameSource([], "空集");
    checked += 1;
    expectSameSource(BUFF_IDS, "全集");
    const full = modsFor(BUFF_IDS);
    for (const [key, value] of Object.entries(full)) {
      if (Math.abs(value - (upper[key] ?? 0)) < 1e-12) sawTightUpper = true;
    }
    checked += 1;

    for (const id of BUFF_IDS) {
      const got = modsFor([id]);
      expect(got).toEqual(mergeMods([buffDef(id)!.mods as StatMods]));
      checkBounded(got, `单条 ${id}`);
      checked += 1;
    }

    for (let i = 0; i < BUFF_IDS.length; i += 1) {
      for (let j = i + 1; j < BUFF_IDS.length; j += 1) {
        const ids = [BUFF_IDS[i]!, BUFF_IDS[j]!] as const;
        const got = modsFor(ids);
        const expected = mergeMods(ids.map((id) => buffDef(id)!.mods as StatMods));
        expect(got, `${ids[0]} + ${ids[1]} 的属性汇总与两条定义不同源`).toEqual(expected);
        checkBounded(got, `${ids[0]} + ${ids[1]}`);
        if (JSON.stringify(got) !== JSON.stringify(modsFor([ids[0]]))) sawMultiSource = true;
        checked += 1;
      }
    }

    const rng = mulberry32(0xb0f_f1e1d);
    for (let round = 0; round < 40; round += 1) {
      const ids = BUFF_IDS.filter(() => rng() < 0.3);
      expectSameSource(ids, `随机子集 ${round}`);
      checked += 1;
    }

    expect(checked).toBe(
      1 + 1 + BUFF_IDS.length + (BUFF_IDS.length * (BUFF_IDS.length - 1)) / 2 + 40,
    );
    expect(checked).toBeGreaterThan(1100);
    expect(sawMultiSource, "二元子集没有一条与单条不同 —— 判据可能是空转").toBe(true);
    expect(sawTightUpper, "全集没有触到任何键的全域上界 —— 上界可能不是紧的").toBe(true);
  });
});

describe("不变量 BF-4：过期单调与剪枝代数", () => {
  it("49 个（id × endsAt）项的单条 / 二元清单 × 5 个 now：生效条数不增、剪枝恰为过滤、幂等且可交换", () => {
    const now = Date.now();
    const ids = [...BUFF_IDS.slice(0, 6), "buff_not_defined"];
    const endsAts = [now - 2000, now - 1000, now - 1, now, now + 1, now + 500, now + 1000];
    const entries: BuffInstance[] = [];
    for (const defId of ids) for (const endsAt of endsAts) entries.push({ defId, endsAt });
    const lists: BuffInstance[][] = [[]];
    for (const entry of entries) lists.push([entry]);
    for (const a of entries) for (const b of entries) lists.push([a, b]);
    const nows = [now - 3000, now - 1000, now, now + 500, now + 2000];

    let checked = 0;
    let sawExpired = false;
    let sawPartiallyExpired = false;

    for (const list of lists) {
      let previousCount = Number.POSITIVE_INFINITY;
      let previousActive = new Map<string, number>();
      for (const t of nows) {
        const active = activeBuffsOf(list, t);
        expect(
          active.length,
          `now 增大后生效条数反而更多（${list.length} 条清单）`,
        ).toBeLessThanOrEqual(previousCount);
        const activeCount = new Map<string, number>();
        for (const view of active) {
          expect(view.instance.endsAt).toBeGreaterThan(t);
          expect(view.remainingSec).toBe((view.instance.endsAt - t) / SEC);
          expect(Number.isFinite(view.remainingSec)).toBe(true);
          const key = `${view.def.id}@${view.instance.endsAt}`;
          activeCount.set(key, (activeCount.get(key) ?? 0) + 1);
          // 后刻生效的同一实例（defId + endsAt）必在前刻生效
          expect(
            activeCount.get(key)!,
            `now 变大后多出一条在 ${t} 前不生效的实例`,
          ).toBeLessThanOrEqual(previousActive.get(key) ?? Number.POSITIVE_INFINITY);
        }
        if (active.length < previousCount && previousCount !== Number.POSITIVE_INFINITY) {
          sawExpired = true;
          if (active.length > 0) sawPartiallyExpired = true;
        }
        previousCount = active.length;
        previousActive = activeCount;

        const pruned = pruneBuffList(list, t);
        const expectedKept = list.filter((buff) => buff.endsAt > t);
        expect(pruned.list, `剪枝结果不等于 endsAt > now 的子序列`).toEqual(expectedKept);
        expect(pruned.changed).toBe(expectedKept.length < list.length);

        const again = pruneBuffList(pruned.list, t);
        expect(again.list, "同一时刻重复剪枝改变了清单（不是幂等）").toEqual(pruned.list);
        expect(again.changed).toBe(false);
      }

      for (let i = 0; i < nows.length - 1; i += 1) {
        const earlier = pruneBuffList(list, nows[i]!).list;
        const staged = pruneBuffList(earlier, nows[i + 1]!).list;
        const direct = pruneBuffList(list, nows[i + 1]!).list;
        expect(staged, "两个时刻的剪枝顺序不可交换").toEqual(direct);
      }
      checked += 1;
    }

    expect(checked).toBe(lists.length);
    expect(checked).toBeGreaterThan(2400);
    expect(sawExpired).toBe(true);
    expect(sawPartiallyExpired).toBe(true);
  });
});

describe("不变量 BF-5：叠加与封顶的单调，预演与真实施加对账", () => {
  it("31 条可消耗状态：剩余 = min(k×时长, 上限)，预演三档与延长量一致，份数在 1..2", () => {
    const now = Date.now();
    let checked = 0;
    let sawFull = false;
    let sawPartial = false;
    let sawNone = false;
    let sawCappedAtTop = false;

    for (const def of CONSUMABLE) {
      const cap = buffCapSec(def.id)!;
      const duration = def.durationSec;
      expect(cap).toBeGreaterThan(0);
      expect(cap).toBe(duration * CONSUMABLE_BUFF_CAP_MULT);

      let list: BuffInstance[] = [];
      for (let k = 1; k <= 5; k += 1) {
        const before = list;
        const beforeEnds = before.find((buff) => buff.defId === def.id)?.endsAt ?? now;
        const beforeRemain = (Math.max(beforeEnds, now) - now) / SEC;
        const predicted = buffOverflowOf(before, def.id, now);
        list = applyBuff(before, def.id, now);
        const instance = list.find((buff) => buff.defId === def.id)!;
        const remain = (instance.endsAt - now) / SEC;
        const extension = (instance.endsAt - beforeEnds) / SEC;

        expect(remain, `${def.id} 第 ${k} 次施加后剩余不是 min(k×时长, 上限)`).toBeCloseTo(
          Math.min(k * duration, cap),
          9,
        );
        expect(remain, `${def.id} 的剩余时长越过上限`).toBeLessThanOrEqual(cap + 1e-9);
        expect(instance.endsAt).toBeGreaterThanOrEqual(beforeEnds);
        expect(new Set(list.map((buff) => buff.defId)).size).toBe(list.length);

        if (beforeRemain >= cap - 0.5) {
          expect(predicted, `${def.id} 已顶到上限应报 full`).toBe("full");
          expect(extension).toBeLessThanOrEqual(0.5 + 1e-9);
          sawFull = true;
          sawCappedAtTop = true;
        } else if (beforeRemain + duration > cap) {
          expect(predicted, `${def.id} 越过上限应报 partial`).toBe("partial");
          expect(extension).toBeGreaterThan(1e-9);
          expect(extension).toBeLessThan(duration);
          expect(extension).toBeCloseTo(cap - beforeRemain, 9);
          sawPartial = true;
          sawCappedAtTop = true;
        } else {
          expect(predicted, `${def.id} 足额兑现应报 none`).toBe("none");
          expect(extension).toBeCloseTo(duration, 9);
          sawNone = true;
        }
        checked += 1;
      }

      // 余量边界：顶前 0.5s / 顶前 0.5001s / 恰好顶 / 越顶 / 半程
      for (const remain of [
        0,
        0.25,
        duration - 0.5,
        duration - 0.25,
        duration,
        1.5 * duration,
        cap - 1,
        cap - 0.5,
        cap - 0.5001,
        cap - 0.25,
        cap,
        cap + 5,
      ]) {
        const before: BuffInstance[] = [{ defId: def.id, endsAt: now + remain * SEC }];
        const predicted = buffOverflowOf(before, def.id, now);
        const after = applyBuff(before, def.id, now);
        const afterRemain = (after.find((buff) => buff.defId === def.id)!.endsAt - now) / SEC;
        expect(afterRemain).toBeCloseTo(Math.min(remain + duration, cap), 9);
        const extension = afterRemain - remain;
        if (remain >= cap - 0.5) {
          expect(predicted, `余量 ${remain}s 应报 full`).toBe("full");
          expect(extension).toBeLessThanOrEqual(0.5 + 1e-9);
          sawFull = true;
        } else if (remain + duration > cap) {
          expect(predicted, `余量 ${remain}s 应报 partial`).toBe("partial");
          expect(extension).toBeGreaterThan(1e-9);
          expect(extension).toBeLessThan(duration);
          sawPartial = true;
        } else {
          expect(predicted, `余量 ${remain}s 应报 none`).toBe("none");
          expect(extension).toBeCloseTo(duration, 9);
          sawNone = true;
        }
        checked += 1;
      }

      // 同一份旧状态：施加时刻越晚，到期时刻越晚（封顶随施加时刻一起前移）
      const stale: BuffInstance[] = [{ defId: def.id, endsAt: now + duration * SEC }];
      let previousEnds = Number.NEGATIVE_INFINITY;
      for (const t of [now, now + SEC, now + duration * SEC, now + cap * SEC]) {
        const ends = applyBuff(stale, def.id, t).find((buff) => buff.defId === def.id)!.endsAt;
        expect(ends, `${def.id} 的到期时刻随施加时刻回退`).toBeGreaterThanOrEqual(previousEnds);
        previousEnds = ends;
        checked += 1;
      }

      // 份数读数：ceil(剩余 ÷ 单颗)，夹在 1..2；随剩余单调不减
      let previousCount = 0;
      for (const remain of [0, 0.5, duration, 1.5 * duration, cap, cap + 100]) {
        const count = buffStackCount(def.id, remain);
        expect(Number.isFinite(count)).toBe(true);
        expect(count).toBeGreaterThanOrEqual(1);
        expect(count).toBeLessThanOrEqual(CONSUMABLE_BUFF_CAP_MULT);
        expect(count).toBe(
          Math.min(CONSUMABLE_BUFF_CAP_MULT, Math.max(1, Math.ceil(remain / duration))),
        );
        expect(count).toBeGreaterThanOrEqual(previousCount);
        previousCount = count;
        checked += 1;
      }
    }

    for (const def of NON_CONSUMABLE) {
      expect(buffCapSec(def.id)).toBeUndefined();
      let list: BuffInstance[] = [];
      for (let k = 1; k <= 4; k += 1) {
        const predicted = buffOverflowOf(list, def.id, now);
        list = applyBuff(list, def.id, now);
        const remain = (list.find((buff) => buff.defId === def.id)!.endsAt - now) / SEC;
        expect(remain, `${def.id} 不受上限管，应线性叠加`).toBeCloseTo(k * def.durationSec, 9);
        expect(predicted).toBe("none");
        checked += 1;
      }
      expect(buffStackCount(def.id, 123)).toBe(1);
      expect(buffStackCount(def.id, 0)).toBe(1);
      checked += 2;
    }

    expect(checked).toBe(CONSUMABLE.length * (5 + 12 + 4 + 6) + NON_CONSUMABLE.length * 6);
    expect(checked).toBeGreaterThan(900);
    expect(sawFull).toBe(true);
    expect(sawPartial).toBe(true);
    expect(sawNone).toBe(true);
    expect(sawCappedAtTop).toBe(true);
  });
});
