/**
 * 形式化验证 · 镇压物产「累计余数」与在线 / 离线持续产出等价（SY 组）
 *
 * 由来：`suppressOnlineYield.spec` 已用三条代表性输入钉住 B77 之前的那个真缺陷
 * —— 在线心跳 `TICK_MS = 1000`，物产 `2~23/时` 逐拍 `floor(perHour/3600)` 恒为 0，
 * 关掉页面改走离线整段却照发。修复把物产改成「按累计余数入账」
 * （`core/suppress.ts:207-271`），在线逐拍与离线整段共用 `yieldWithCarry`。
 *
 * 这一份补的是**定义域 + 等价关系**，不是再抄一遍那三条例子：
 *
 *   SY-1  单步代数域：`amount` 是非负整数、`carry ∈ [0,1)`、无隐藏损失；
 *         坏输入（NaN / ±Infinity / 负数 / 0）不抛且不吞已有余数。
 *   SY-2  逐拍累计总量 = `floor(总产出)`：速率 × 倍率 × 分帧 × 时长网格，
 *         余数在帧与帧之间守恒。
 *   SY-3  全部有物产地界：在线 3600 × 1s 与离线 3600s 同量（灵石另比相对误差）。
 *   SY-4  兴衰倍率 1.05 / 1.1 下同量（稳定 / 繁盛两档 × 代表性物产）。
 *   SY-5  同一小时任意分段（1 / 2 / 4 / 5 / 60 段）总量相同。
 *   SY-6  `resetSuppressYieldCarry` 清余数、不重发；被清掉的零头 <1 份/键。
 *   SY-7  余数键是「地界|物产」：同资源跨地界、不同资源互不串（并核对 44 个键唯一）。
 *   SY-8  `dt = 0` 重复结算不入账、不改余数（下一段仍按整小时计）。
 *   SY-9  任意有限序列（确定种子 4 万拍）上：整数 / 余数域 / 守恒三角同时成立。
 *   SY-10 容差带：`YIELD_EPS = 1e-9` 大于 3600 帧的浮点漂移、小于域内最小非零
 *         小数间隙；接近整数但差 1e-6 时**不会**被当成满 1。
 *
 * 只登记、不改产品（见本文件末尾两条）：
 *   SY-11 镇压速率行用 `Math.round`、结算用 `Math.floor` —— 繁盛档
 *         「灵草10/时」一小时实收 9（`copy-vs-settlement.md` §46.1 / §51.2 已登记）。
 *   SY-12 既有 B16（悬赏一键交换版后回执照旧板累加）不属本域，只在本组文档登记。
 *
 * 所有读数走**产品自己的函数**（`yieldWithCarry` / `settleSuppressedRegions` /
 * `suppressRateLine`），真 Pinia 状态转移；不重写一份公式来自证。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { REGIONS } from "@/data/regions";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { toNum } from "@/utils/gnum";
import { settleRewards } from "@/test/specKit";
import { prosperityYieldMult } from "@/core/worldMemory";
import type { RegionDef } from "@/types";
import {
  resetSuppressYieldCarry,
  settleSuppressedRegions,
  suppressRateLine,
  suppressYield,
  yieldWithCarry,
} from "@/core/suppress";

const T0 = 1_700_000_000_000;
const HOUR_MS = 3_600_000;
const HOURS = (dt: number): number => dt / 3600;

type SuppressYieldDef = NonNullable<ReturnType<typeof suppressYield>>;

beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
  fresh(T0);
});

afterEach(() => {
  vi.useRealTimers();
});

/** 产品全部有物产地界：44 处（`suppressYield` 对每一处都有定义）。 */
const YIELD_REGIONS = REGIONS.map((region) => ({ region, yield: suppressYield(region.id) })).filter(
  (entry) => entry.yield !== null,
) as { region: RegionDef; yield: SuppressYieldDef }[];

type SmallId = "herb" | "ore" | "page" | "dust";

function smallAmount(id: SmallId): number {
  const resources = useResourcesStore();
  if (id === "herb") return resources.herb;
  return resources[id];
}

/** 一份全新的 pinia + 模块态余数，时钟定在 now —— 每个场景互不共享读数。 */
function fresh(now: number = T0): void {
  setActivePinia(createPinia());
  resetSuppressYieldCarry();
  settleRewards();
  vi.setSystemTime(now);
}

function suppressed(regionIds: string[], since: number = T0): void {
  const player = usePlayerStore();
  player.suppressedRegions = [...regionIds];
  player.suppressedSince = Object.fromEntries(regionIds.map((id) => [id, since]));
}

/** 在线心跳：引擎每 1000ms 一拍，每拍传 dt≈1（不启动引擎，只推进假时钟）。 */
function tickOnline(seconds: number): void {
  for (let i = 0; i < seconds; i += 1) {
    vi.advanceTimersByTime(1000);
    settleSuppressedRegions(1);
  }
}

interface YieldOutcome {
  resource: number;
  stone: number;
}

function onlineOutcome(regionId: string, seconds: number, since: number, now = T0): YieldOutcome {
  const def = suppressYield(regionId);
  expect(def, `${regionId} 应有物产定义`).not.toBeNull();
  fresh(now);
  suppressed([regionId], since);
  tickOnline(seconds);
  return { resource: smallAmount(def!.id), stone: toNum(useResourcesStore().spiritStone) };
}

function offlineOutcome(regionId: string, seconds: number, since: number): YieldOutcome {
  const def = suppressYield(regionId);
  expect(def, `${regionId} 应有物产定义`).not.toBeNull();
  fresh(T0 + seconds * 1000);
  suppressed([regionId], since);
  settleSuppressedRegions(seconds);
  return { resource: smallAmount(def!.id), stone: toNum(useResourcesStore().spiritStone) };
}

/** 在线 / 离线两条路的整数物产与灵石读数，必须在同一时钟终点上比。 */
function expectEquivalent(
  regionId: string,
  seconds: number,
  mult: number,
  since: number,
  what: string,
): void {
  const online = onlineOutcome(regionId, seconds, since);
  const offline = offlineOutcome(regionId, seconds, since);
  const def = suppressYield(regionId)!;
  const expected = Math.floor(def.perHour * HOURS(seconds) * mult + 1e-6);
  expect(online.resource, `${what}：在线 ${online.resource} ≠ 离线 ${offline.resource}`).toBe(
    offline.resource,
  );
  expect(online.resource, `${what}：在线 ${online.resource} ≠ floor(${def.perHour}×${mult})`).toBe(
    expected,
  );
  expect(
    offline.resource,
    `${what}：离线 ${offline.resource} ≠ floor(${def.perHour}×${mult})`,
  ).toBe(expected);
  expect(online.stone, `${what}：灵石应为正`).toBeGreaterThan(0);
  expect(
    Math.abs(online.stone - offline.stone),
    `${what}：灵石在线 ${online.stone} ≠ 离线 ${offline.stone}`,
  ).toBeLessThanOrEqual(Math.abs(offline.stone) * 1e-9 + 1e-9);
}

/** 单步守恒：`next = kept + exact` 被拆成整数部分与余数，两者相加不丢也不多。 */
function expectStepClosed(
  step: { amount: number; carry: number },
  next: number,
  where: string,
): void {
  expect(Number.isInteger(step.amount), `${where}：amount 非整数 ${step.amount}`).toBe(true);
  expect(step.amount, `${where}：amount 为负`).toBeGreaterThanOrEqual(0);
  expect(Number.isFinite(step.carry), `${where}：carry 非有限`).toBe(true);
  expect(step.carry, `${where}：carry 为负 ${step.carry}`).toBeGreaterThanOrEqual(0);
  expect(step.carry, `${where}：carry 应 <1，实际 ${step.carry}`).toBeLessThan(1);
  const loss = next - step.amount - step.carry;
  // 越过整数时最多把不足 1e-9 的「差一点」当成满 1（负的 loss 就是那点容差）。
  expect(
    loss,
    `${where}：${next} 被拆成 ${step.amount}+${step.carry} 后差额 ${loss}`,
  ).toBeLessThanOrEqual(1e-9 + Math.abs(next) * 1e-15);
  expect(loss, `${where}：拆分吃掉了超过 1 份`).toBeGreaterThanOrEqual(-1e-9 - 1e-15);
}

describe("不变量 SY-1:单步代数域（1,680 格 + 12 个坏输入）", () => {
  it("SY-1 整数 / 余数域 / 守恒三角在速率 × 时长 × 倍率 × 余数网格上成立", () => {
    const rates = [0, 1.5, 2, 3, 9, 23, 1440, 1e6];
    const hours = [0, 1 / 3600, 1 / 60, 0.5, 1, 24, 168];
    const mults = [0.5, 1, 1.05, 1.1, 2];
    const carries = [0, 0.1, 0.5, 0.9, 0.999999, 1 - 1e-12];
    let checked = 0;
    let nearInteger = 0;
    for (const rate of rates) {
      for (const h of hours) {
        for (const mult of mults) {
          for (const carry of carries) {
            const exact = rate * h * mult;
            const next = carry + exact;
            const step = yieldWithCarry(rate, h, mult, carry);
            const where = `yieldWithCarry(${rate}, ${h}, ${mult}, ${carry})`;
            expectStepClosed(step, next, where);

            const distance = Math.abs(next - Math.round(next));
            if (distance <= 1e-6) {
              nearInteger += 1;
              // 贴近整数时只要求「落在相邻整数之一」；是否进位由 1e-9 容差决定。
              expect(
                Math.abs(step.amount - Math.round(next)),
                `${where}：跨过了多个整数`,
              ).toBeLessThanOrEqual(1);
            } else {
              expect(step.amount, `${where}：远离整数时应 floor`).toBe(Math.floor(next));
            }
            checked += 1;
          }
        }
      }
    }
    expect(checked, "网格不该为空").toBe(1_680);
    expect(nearInteger, "贴近整数的分支应被真实覆盖").toBeGreaterThanOrEqual(300);
  });

  it("SY-1b 坏输入不抛、不吞已有余数：非有限 / 负数 / 0 只归零这一步", () => {
    // [perHour, hours, mult, carry, 输出余数, 输出份数]
    const cases: [number, number, number, number, number, number][] = [
      [Number.NaN, 1, 1, 0, 0, 0],
      [Number.POSITIVE_INFINITY, 1, 1, 0, 0, 0],
      [2, Number.POSITIVE_INFINITY, 1, 0, 0, 0],
      [2, 1, Number.NaN, 0, 0, 0],
      [2, 1, Number.POSITIVE_INFINITY, 0, 0, 0],
      [2, 1, 1, Number.NaN, 0, 2],
      [2, 1, 1, Number.POSITIVE_INFINITY, 0, 2],
      [2, 1, 1, -1, 0, 2],
      [-2, 1, 1, 0.37, 0.37, 0],
      [2, -1, 1, 0.37, 0.37, 0],
      [2, 1, -1, 0.37, 0.37, 0],
      [0, 1, 1, 0.37, 0.37, 0],
    ];
    let checked = 0;
    for (const [rate, h, mult, carry, kept, amount] of cases) {
      let step: { amount: number; carry: number } | undefined;
      expect(() => {
        step = yieldWithCarry(rate, h, mult, carry);
      }, `yieldWithCarry(${rate}, ${h}, ${mult}, ${carry}) 抛错`).not.toThrow();
      expect(step!.amount, `坏输入下的份数：期望 ${amount}`).toBe(amount);
      expect(step!.carry, `坏输入的余数应落在 ${kept}`).toBe(kept);
      checked += 1;
    }
    expect(checked).toBe(12);
  });
});

describe("不变量 SY-2:逐拍累计总量 = floor(总产出)，余数守恒（24 组 × 6 种帧距）", () => {
  it("SY-2 任意分帧下总量只由「总产出」决定，余数落在 [0,1)", () => {
    const rates = [1.5, 2, 9, 23];
    const mults = [1, 1.05, 1.1];
    const frameSeconds = [1, 5, 60, 120, 1800, 3600];
    const horizons = [3600, 7200];
    let sequences = 0;
    let calls = 0;
    for (const rate of rates) {
      for (const mult of mults) {
        for (const horizon of horizons) {
          for (const dt of frameSeconds) {
            const frames = horizon / dt;
            let carry = 0;
            let total = 0;
            for (let i = 0; i < frames; i += 1) {
              const step = yieldWithCarry(rate, HOURS(dt), mult, carry);
              expect(
                Number.isInteger(step.amount) &&
                  step.amount >= 0 &&
                  step.carry >= 0 &&
                  step.carry < 1,
                `${rate}/时 ×${mult} ÷${dt}s 第 ${i} 拍越出整数 / [0,1)`,
              ).toBe(true);
              total += step.amount;
              carry = step.carry;
              calls += 1;
            }
            const exact = rate * HOURS(horizon) * mult;
            const where = `${rate}/时 ×${mult} ×${horizon}s ÷${dt}s`;
            expect(total, `${where}：总量 ${total} ≠ floor(${exact})`).toBe(
              Math.floor(exact + 1e-6),
            );
            const residual = Math.abs(exact - total - carry);
            expect(residual, `${where}：总量与余数之和偏离总产出 ${residual}`).toBeLessThanOrEqual(
              (total + 1) * 1e-9 + 1e-6,
            );
            sequences += 1;
          }
        }
      }
    }
    expect(sequences, "序列数下限").toBe(144);
    expect(calls, "纯函数调用数下限").toBeGreaterThanOrEqual(150_000);
  });
});

describe("不变量 SY-3:全部有物产地界，在线 3600×1s = 离线 3600s", () => {
  it("SY-3 44 处地界同时镇压（44 个余数键并发）：四个资源合计逐项相等", () => {
    expect(YIELD_REGIONS.length, "有物产地界数（数据若变需同步本组）").toBe(REGIONS.length);
    const mult = prosperityYieldMult("chaos");
    const regionIds = YIELD_REGIONS.map(({ region }) => region.id);
    const expected: Record<SmallId, number> = { herb: 0, ore: 0, page: 0, dust: 0 };
    for (const { yield: def } of YIELD_REGIONS) {
      expected[def.id] += Math.floor(def.perHour * mult + 1e-6);
    }

    // 在线：44 处同时镇压，一小时 3600 × 1s 心跳。
    fresh(T0);
    suppressed(regionIds, T0);
    tickOnline(3600);
    const online: Record<SmallId, number> = {
      herb: smallAmount("herb"),
      ore: smallAmount("ore"),
      page: smallAmount("page"),
      dust: smallAmount("dust"),
    };
    const onlineStone = toNum(useResourcesStore().spiritStone);

    // 离线：同一初态、同一时钟终点，整段 3600s 一次结算。
    fresh(T0 + 3600 * 1000);
    suppressed(regionIds, T0);
    const out = settleSuppressedRegions(3600);
    const offline: Record<SmallId, number> = {
      herb: smallAmount("herb"),
      ore: smallAmount("ore"),
      page: smallAmount("page"),
      dust: smallAmount("dust"),
    };
    const offlineStone = toNum(useResourcesStore().spiritStone);

    const rows = new Map<string, number>();
    for (const row of out?.resources ?? []) {
      rows.set(row.id, (rows.get(row.id) ?? 0) + row.amount);
    }
    for (const id of ["herb", "ore", "page", "dust"] as SmallId[]) {
      expect(online[id], `${id}：在线 ${online[id]} ≠ 离线 ${offline[id]}`).toBe(offline[id]);
      expect(online[id], `${id}：在线 ${online[id]} ≠ 期望 ${expected[id]}`).toBe(expected[id]);
      expect(offline[id], `${id}：离线 ${offline[id]} ≠ 期望 ${expected[id]}`).toBe(expected[id]);
      expect(rows.get(id) ?? 0, `${id}：产出清单合计 ≠ 实际入账`).toBe(offline[id]);
    }
    expect(online.herb + online.ore + online.page + online.dust).toBeGreaterThan(0);
    expect(
      Math.abs(onlineStone - offlineStone),
      `灵石在线 ${onlineStone} ≠ 离线 ${offlineStone}`,
    ).toBeLessThanOrEqual(Math.abs(offlineStone) * 1e-9 + 1e-9);
    expect(regionIds.length).toBeGreaterThanOrEqual(44);
  });

  it("SY-3b 判据判别力：父口径（逐拍 floor）在同一输入上为 0，现口径为 9", () => {
    const def = suppressYield("heifeng")!;
    let oldReference = 0;
    for (let i = 0; i < 3600; i += 1) {
      oldReference += Math.floor(def.perHour * HOURS(1));
    }
    expect(oldReference, "父口径：9/时 摊到 1s 的 floor 恒为 0").toBe(0);
    const current = onlineOutcome("heifeng", 3600, T0);
    expect(current.resource, "现口径：在线一小时应为 9").toBe(def.perHour);
    expect(current.resource).toBeGreaterThan(oldReference);
  });
});

describe("不变量 SY-4:兴衰倍率下的在线 / 离线等价", () => {
  it("SY-4 稳定 1.05 / 繁盛 1.1 × 5 处代表地界，整数物产逐位相等", () => {
    const cases = ["qingyun", "heifeng", "guzhanchang", "moyuan", "wudaoya"];
    const stages: { prosperity: "stable" | "flourish"; since: number }[] = [
      { prosperity: "stable", since: T0 - 6 * HOUR_MS },
      { prosperity: "flourish", since: T0 - 24 * HOUR_MS },
    ];
    let checked = 0;
    for (const regionId of cases) {
      for (const stage of stages) {
        const mult = prosperityYieldMult(stage.prosperity);
        expect(mult, `${stage.prosperity} 倍率`).toBeGreaterThan(1);
        expectEquivalent(regionId, 3600, mult, stage.since, `${regionId}@${stage.prosperity}`);
        checked += 1;
      }
    }
    expect(checked).toBe(10);
  });
});

describe("不变量 SY-5:同一小时任意分段总量相同", () => {
  it("SY-5 heifeng(9 灵草/时) 与 wudaoya(23 尘/时) 在 5 种分段下同量", () => {
    const partitions: number[][] = [
      [3600],
      [1800, 1800],
      [900, 900, 900, 900],
      [13, 127, 360, 1000, 2100],
      Array.from({ length: 60 }, () => 60),
    ];
    let checked = 0;
    for (const regionId of ["heifeng", "wudaoya"]) {
      const def = suppressYield(regionId)!;
      const results: YieldOutcome[] = [];
      for (const segments of partitions) {
        fresh(T0);
        suppressed([regionId], T0);
        for (const segment of segments) {
          vi.advanceTimersByTime(segment * 1000);
          settleSuppressedRegions(segment);
        }
        results.push({
          resource: smallAmount(def.id),
          stone: toNum(useResourcesStore().spiritStone),
        });
        checked += 1;
      }
      const expected = def.perHour;
      for (const [index, result] of results.entries()) {
        expect(
          result.resource,
          `${regionId} 分段 #${index}：${result.resource} ≠ ${expected}`,
        ).toBe(expected);
      }
      const minStone = Math.min(...results.map((result) => result.stone));
      const maxStone = Math.max(...results.map((result) => result.stone));
      expect(
        maxStone - minStone,
        `${regionId} 分段之间灵石差 ${maxStone - minStone}`,
      ).toBeLessThanOrEqual(Math.abs(maxStone) * 1e-9 + 1e-9);
    }
    expect(checked).toBe(10);
  });
});

describe("不变量 SY-6:resetSuppressYieldCarry 清余数、不重发", () => {
  it("SY-6 下一段实发 = floor(本段产出)：不叠加旧零头，也不会多发", () => {
    const regions = ["heifeng", "qingyun"];
    const defs = regions.map((id) => suppressYield(id)!);

    // 第一段：各 30 分钟，整数部分 4 灵草 + 1 玄铁，各留 0.5 份余数。
    fresh(T0);
    suppressed(regions, T0);
    vi.advanceTimersByTime(1800 * 1000);
    settleSuppressedRegions(1800);
    const afterFirst = defs.map((def) => smallAmount(def.id));
    expect(afterFirst).toEqual([4, 1]);

    const snapshotBeforeReset = JSON.stringify(useResourcesStore().$state);
    resetSuppressYieldCarry();
    expect(JSON.stringify(useResourcesStore().$state), "清余数不该动物资").toBe(
      snapshotBeforeReset,
    );
    // 再清一次与清空之后再清，都必须仍是 no-op（幂等）。
    resetSuppressYieldCarry();
    resetSuppressYieldCarry();
    expect(JSON.stringify(useResourcesStore().$state)).toBe(snapshotBeforeReset);

    // 第二段：余数已清，只有本段的 4 + 1；不叠加旧 0.5 份。
    vi.advanceTimersByTime(1800 * 1000);
    settleSuppressedRegions(1800);
    const afterSecond = defs.map((def) => smallAmount(def.id));
    expect(afterSecond, "累计：第一段 4 + 第二段 4").toEqual([8, 2]);
    const secondSegment = afterSecond.map((value, index) => value - afterFirst[index]!);
    expect(secondSegment, "清余数后第二段不得多出那 0.5 份").toEqual([4, 1]);

    // 第三段：整小时新账，从 0 开始，恰好 9 + 3（不重复发、不多发）。
    vi.setSystemTime(T0 + 2 * HOUR_MS);
    settleSuppressedRegions(3600);
    const afterThird = defs.map((def) => smallAmount(def.id));
    expect(afterThird.map((value, index) => value - afterSecond[index]!)).toEqual([9, 3]);

    // 对照：同一初态不清余数，一小时共 9 + 3；被 reset 丢掉的是 0.5 + 0.5 份。
    fresh(T0);
    suppressed(regions, T0);
    vi.advanceTimersByTime(1800 * 1000);
    settleSuppressedRegions(1800);
    vi.advanceTimersByTime(1800 * 1000);
    settleSuppressedRegions(1800);
    const control = defs.map((def) => smallAmount(def.id));
    expect(control).toEqual([9, 3]);
    // 下一段：reset 后是 floor(4.5)+floor(1.5) = [4,1]；不清则是 floor(4.5+0.5)+floor(1.5+0.5)
    // = [5,2]。差异恰好 1 份，来自被清掉的旧零头 —— 只会少、不会多（不会重复发）。
    for (let index = 0; index < regions.length; index += 1) {
      const lost = control[index]! - afterSecond[index]!;
      expect(lost, `${regions[index]}：reset 只该少发，不该多发`).toBeGreaterThanOrEqual(0);
      expect(
        lost,
        `${regions[index]}：被清掉的是 <1 份余数，窗口读数最多差 1 份`,
      ).toBeLessThanOrEqual(1);
    }
    expect(secondSegment, "reset 后的实发恰为本段 floor，而不是旧余数+本段").toEqual([4, 1]);
  });
});

describe("不变量 SY-7:余数键按「地界|物产」隔离，不串余数", () => {
  it("SY-7 同资源跨地界：半小时候各拿各自整数，没被合并成一份总余数", () => {
    fresh(T0);
    suppressed(["heifeng", "wanyao"], T0);
    vi.advanceTimersByTime(1800 * 1000);
    settleSuppressedRegions(1800);
    const half = smallAmount("herb");
    // heifeng 9 × 0.5 = 4.5 → 4；wanyao 11 × 0.5 = 5.5 → 5；合计 9。
    // 若两地界共用一份余数，4.5 + 5.5 = 10 会先凑满，读数就是 10。
    expect(half, "同资源跨地界被串成一份余数（应 9，实际合并会是 10）").toBe(9);

    vi.advanceTimersByTime(1800 * 1000);
    settleSuppressedRegions(1800);
    expect(smallAmount("herb") - half, "第二段各自余数进位：5 + 6").toBe(11);
    expect(smallAmount("herb"), "整小时 = floor(9) + floor(11)").toBe(20);
  });

  it("SY-7b 不同资源 key 互不串；44 个「地界|物产」键两两不同且都带物产名", () => {
    fresh(T0);
    suppressed(["qingyun", "heifeng"], T0);
    vi.advanceTimersByTime(1800 * 1000);
    settleSuppressedRegions(1800);
    expect(smallAmount("ore"), "玄铁半小时候 1").toBe(1);
    expect(smallAmount("herb"), "灵草半小时候 4").toBe(4);
    vi.advanceTimersByTime(1800 * 1000);
    settleSuppressedRegions(1800);
    expect(smallAmount("ore"), "玄铁整小时 3").toBe(3);
    expect(smallAmount("herb"), "灵草整小时 9").toBe(9);

    const keys = YIELD_REGIONS.map(({ region, yield: def }) => `${region.id}|${def.id}`);
    expect(keys.length, "有物产地界数").toBe(REGIONS.length);
    expect(new Set(keys).size, "键必须两两不同（否则两地界会共用一份余数）").toBe(keys.length);
    for (let index = 0; index < keys.length; index += 1) {
      const { region, yield: def } = YIELD_REGIONS[index]!;
      expect(keys[index]!.startsWith(`${region.id}|`)).toBe(true);
      expect(keys[index]!.endsWith(`|${def.id}`)).toBe(true);
    }
  });
});

describe("不变量 SY-8:dt = 0 重复结算不双发、不改余数", () => {
  it("SY-8 零时长拍 100 次零变动，随后一小时仍按整段结算", () => {
    fresh(T0);
    suppressed(["heifeng"], T0);
    const before = JSON.stringify(useResourcesStore().$state);
    for (let i = 0; i < 100; i += 1) {
      settleSuppressedRegions(0);
    }
    expect(JSON.stringify(useResourcesStore().$state), "零时长拍不得入账").toBe(before);
    vi.advanceTimersByTime(3600 * 1000);
    settleSuppressedRegions(3600);
    expect(smallAmount("herb"), "零时长拍不该破坏整小时读数").toBe(9);
  });

  it("SY-8b 纯函数：hours=0 时 amount=0 且 carry 原样保留", () => {
    let checked = 0;
    for (const rate of [0, 1.5, 2, 9, 23, 100]) {
      for (const carry of [0, 0.3, 0.5, 0.999]) {
        const step = yieldWithCarry(rate, 0, 1, carry);
        expect(step.amount).toBe(0);
        expect(step.carry).toBe(carry);
        checked += 1;
      }
    }
    expect(checked).toBe(24);
  });
});

describe("不变量 SY-9:确定种子长序列上的守恒三角", () => {
  it("SY-9 200 条序列 × 200 拍：整数 / 余数域 / 总量只差整数进位", () => {
    let seed = 0x5eed_1234;
    const random = (): number => {
      seed = (seed + 0x6d2b_79f5) | 0;
      let t = seed;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
    };
    const rates = [0, 0.5, 1.5, 2, 3.7, 9, 23, 40];
    const hoursPool = [0, 1 / 3600, 1 / 60, 1 / 7, 0.5, 1, 3, 24];
    const mults = [0.5, 0.99, 1, 1.05, 1.1, 1.3];
    const pick = <T>(pool: T[]): T => pool[Math.floor(random() * pool.length)]!;
    let calls = 0;
    for (let sequence = 0; sequence < 200; sequence += 1) {
      let carry = random();
      let total = 0;
      let exactSum = carry;
      for (let frame = 0; frame < 200; frame += 1) {
        const rate = pick(rates);
        const h = pick(hoursPool);
        const mult = pick(mults);
        exactSum += rate * h * mult;
        const step = yieldWithCarry(rate, h, mult, carry);
        expect(Number.isInteger(step.amount)).toBe(true);
        expect(step.amount).toBeGreaterThanOrEqual(0);
        expect(step.carry).toBeGreaterThanOrEqual(0);
        expect(step.carry).toBeLessThan(1);
        total += step.amount;
        carry = step.carry;
        calls += 1;
      }
      const floorSum = Math.floor(exactSum);
      expect(total, `序列 ${sequence}：总量 ${total} 不在 floor±1`).toBeGreaterThanOrEqual(
        floorSum,
      );
      expect(total, `序列 ${sequence}：总量 ${total} 不在 floor±1`).toBeLessThanOrEqual(
        floorSum + 1,
      );
      const residual = Math.abs(exactSum - total - carry);
      expect(residual, `序列 ${sequence}：总量+余数偏离总产出 ${residual}`).toBeLessThanOrEqual(
        (total + 1) * 1e-9 + 1e-6,
      );
    }
    expect(calls).toBe(40_000);
  });
});

describe("不变量 SY-10:容差带——1e-9 大于帧漂移、小于域内最小非零小数间隙", () => {
  it("SY-10 44 地界 × 3 档：最小非零小数间隙 >1e-3，3600 帧漂移 <1e-9", () => {
    const stages = ["chaos", "stable", "flourish"] as const;
    let minGap = Number.POSITIVE_INFINITY;
    let maxDrift = 0;
    let integerCells = 0;
    for (const { yield: def } of YIELD_REGIONS) {
      for (const stage of stages) {
        const mult = prosperityYieldMult(stage);
        const perHour = def.perHour * mult;
        const gap = Math.abs(perHour - Math.round(perHour));
        if (gap > 1e-9) minGap = Math.min(minGap, gap);
        else integerCells += 1;
        let sum = 0;
        for (let i = 0; i < 3600; i += 1) sum += def.perHour * HOURS(1) * mult;
        maxDrift = Math.max(maxDrift, Math.abs(sum - def.perHour * mult));
      }
    }
    expect(minGap, "域内最小非零小数间隙").toBeGreaterThan(1e-3);
    expect(maxDrift, "3600 帧的浮点漂移应被 1e-9 吃掉").toBeLessThan(1e-9);
    expect(integerCells, "倍率恰为整数的格也应存在").toBeGreaterThan(0);
  });

  it("SY-10b 接近整数：差 1e-12 视为满 1，差 1e-6 不视为满 1", () => {
    const almostFull = yieldWithCarry(1, 1 - 1e-12, 1, 0);
    expect(almostFull.amount, "1e-12 的缺口属于浮点噪声，应进位").toBe(1);
    expect(almostFull.carry).toBe(0);

    const short = yieldWithCarry(1, 1 - 1e-6, 1, 0);
    expect(short.amount, "1e-6 是真实缺口，不得当成满 1").toBe(0);
    expect(short.carry).toBeGreaterThan(0.999_998);
    expect(short.carry).toBeLessThan(1);

    const exact = yieldWithCarry(1, 1, 1, 0);
    expect(exact).toEqual({ amount: 1, carry: 0 });
    const justOver = yieldWithCarry(1, 1 + 1e-12, 1, 0);
    expect(justOver.amount).toBe(1);
    expect(justOver.carry).toBeGreaterThan(0);
    expect(justOver.carry).toBeLessThan(1e-9);
  });
});

describe("已登记反例（只登记，不改产品）", () => {
  it("SY-11 速率行 Math.round vs 结算 Math.floor：繁盛档承诺 10/时，一小时实收 9", () => {
    const stages = ["chaos", "stable", "flourish"] as const;
    let mismatches = 0;
    let checked = 0;
    for (const { region, yield: def } of YIELD_REGIONS) {
      for (const stage of stages) {
        const mult = prosperityYieldMult(stage);
        const line = suppressRateLine(region.id, stage);
        const match = line.match(/·\s*(.+?)(\d+)\/时$/);
        expect(match, `${region.id}@${stage} 的速率行没有物产段：「${line}」`).not.toBeNull();
        const displayed = Number(match![2]);
        expect(displayed, `${region.id}@${stage} 展示取整口径`).toBe(
          Math.max(1, Math.round(def.perHour * mult)),
        );
        const actualOneHour = yieldWithCarry(def.perHour, 1, mult, 0).amount;
        const fraction = def.perHour * mult - Math.floor(def.perHour * mult);
        expect(
          displayed !== actualOneHour,
          `${region.id}@${stage}：round/floor 的差异应恰由小数部分 ≥0.5 决定`,
        ).toBe(fraction >= 0.5);
        if (displayed !== actualOneHour) mismatches += 1;
        checked += 1;
      }
    }
    expect(checked).toBe(YIELD_REGIONS.length * 3);
    expect(mismatches, "已登记口径差异应真实存在（不是空集假绿）").toBeGreaterThanOrEqual(1);

    // 最小可读样本：heifeng 繁盛 → 速率行「灵草10/时」，一小时实收 9。
    const heifeng = suppressYield("heifeng")!;
    expect(heifeng.perHour).toBe(9);
    expect(suppressRateLine("heifeng", "flourish")).toContain("灵草10/时");
    expect(yieldWithCarry(heifeng.perHour, 1, prosperityYieldMult("flourish"), 0).amount).toBe(9);
  });
});
