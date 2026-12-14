/**
 * 战斗成长状态（buff）· 生命周期、封顶、读档修形的对抗搜猎
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * buff 这条线的判据已经很密：`engineBuffs.spec` 守库的三条契约（时钟/键名/上限倍数），
 * `cultivation.spec` 守叠加语义与「过期实例以 now 为基准」，`consumableBuffCap.spec`
 * 守丹药上限的来源，`buffStackCount` / `buffStackHints` / `buffStackSize` 守三处读数。
 * 它们都用**合法的 endsAt**（数字、未来）出发。没有问过的是：
 *
 * ```text
 *   一份从存档/导入里读回来的 buff 表：
 *     endsAt 不是有限数字（"1e999" / Infinity / NaN / null）时会怎样？
 *     重复的同一 defId、未知 defId、已过期实例混在一起时，修形能收敛到什么形状？
 *   以及：界面上的「这一颗白费 / 只延续到顶」预演，和真正施加后的延长时间是不是同一个数？
 * ```
 *
 * 输入空间：
 *
 * ```text
 *   修形：{已知/未知 defId} × endsAt ∈ {有限未来/有限过去, ±Infinity, NaN, null,
 *         数字字符串 "1e999"/"123", 0, 负数} × {重复项, 超上限存量}
 *   施加：随机 defId 序列 × 随机 now（递增） × 可消耗/不可消耗两类
 *   读取：now 与 endsAt 相等/相差 1ms/已过期；清除负面的分类边界；过期名区间
 *   预演：remain ∈ {0, 单颗, 上限−0.25s, 上限, 超上限} 与真实施加后的延长量对账
 * ```
 *
 * ## 结论
 *
 * F57 是真缺陷（坏档可达）：`cultivation.sanitize` 的 endsAt 钳制分支对非有限值
 * **原样返回**，于是 `"1e999"`（JSON 里合法的字符串）被当成一个永远不到期的状态 ——
 * `activeBuffsOf` 报 remainingSec=∞、状态胶囊倒计时显示「—」、`buffMods` 永久生效。
 * 修复：修形谓词要求 endsAt 是**有限 number**，不合则整条丢弃（合法档恒为 number）。
 * 其余为守卫：叠加封顶、生效/剪枝同一边界、清除分类、过期名区间、预演与施加对账。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { bootStores } from "@/test/specKit";
import { resetSaveWorldAndPinia } from "@/test/fuzzKit";
import { importSaveText } from "@/core/save";
import { sanitizeOfflineInputs } from "@/core/offline";
import { BUFFS, buffDef } from "@/data/buffs";
import {
  CONSUMABLE_BUFF_CAP_MULT,
  activeBuffsOf,
  applyBuff,
  buffCapSec,
  buffOverflowOf,
  buffStackCount,
  buffStackHints,
  buffStackSize,
  clearNegativeBuffList,
  expiredBuffNames,
  pruneBuffList,
} from "@/core/engineBuffs";
import { useCultivationStore } from "@/stores/cultivation";
import { mulberry32 } from "@/utils/random";
import type { BuffInstance, StatMods } from "@/types";

type Rng = () => number;

function pick<T>(rng: Rng, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)]!;
}

function shuffle<T>(rng: Rng, arr: readonly T[]): T[] {
  return [...arr].sort(() => rng() - 0.5);
}

const SEC = 1000;
const KNOWN = BUFFS.map((b) => b.id);
const CONSUMABLE = BUFFS.filter((b) => buffCapSec(b.id) !== undefined).map((b) => b.id);
const NON_CONSUMABLE = BUFFS.filter((b) => buffCapSec(b.id) === undefined).map((b) => b.id);

function snapshot(list: readonly BuffInstance[]): string {
  return JSON.stringify(list);
}

describe("F57 · 坏 endsAt 不得变成永不结束的状态", () => {
  beforeEach(resetPinia);

  it("字符串 / Infinity / NaN / null 的实例整条丢弃", () => {
    const now = Date.now();
    const cultivation = useCultivationStore();
    cultivation.buffs = [
      { defId: "buff_juling", endsAt: "1e999" as unknown as number },
      { defId: "buff_ningshen", endsAt: Number.POSITIVE_INFINITY },
      { defId: "buff_huxin", endsAt: Number.NaN },
      { defId: "buff_zhanli", endsAt: null as unknown as number },
      { defId: "buff_shihe", endsAt: now + 60 * SEC },
    ];
    cultivation.sanitize();

    expect(
      cultivation.buffs.map((b) => b.defId),
      "坏 endsAt 的实例仍留在表里 —— 会永久生效",
    ).toEqual(["buff_shihe"]);
    expect(activeBuffsOf(cultivation.buffs, now).map((v) => v.def.id)).toEqual(["buff_shihe"]);
    expect(cultivation.buffMods, "被丢弃的状态仍在往属性里供词条").not.toHaveProperty(
      "cultivationSpeed",
    );
  });

  it("真实导入链路：存档里写「1e999」也不会得到永久增益", () => {
    resetSaveWorldAndPinia();
    const raw = JSON.stringify({
      game: "xuanshu",
      version: 2,
      exportedAt: Date.now(),
      data: {
        game: { started: true },
        cultivation: {
          buffs: [
            { defId: "buff_juling", endsAt: "1e999" },
            { defId: "buff_ningshen", endsAt: Date.now() + 60 * SEC },
          ],
        },
      },
    });
    expect(importSaveText(raw), "夹具失效：这份信封应通过导入门槛").toBeNull();
    bootStores();
    sanitizeOfflineInputs();
    const cultivation = useCultivationStore();
    expect(
      cultivation.buffs.map((b) => b.defId),
      "导入的坏 endsAt 没被修掉",
    ).toEqual(["buff_ningshen"]);
    expect(activeBuffsOf(cultivation.buffs, Date.now()).map((v) => v.def.id)).toEqual([
      "buff_ningshen",
    ]);
    expect(cultivation.buffMods, "被丢弃的状态仍在往属性里供词条").not.toHaveProperty(
      "cultivationSpeed",
    );
  });
});

describe("读档修形 · 固定点与可消费域（固定种子）", () => {
  beforeEach(resetPinia);

  /** 随机坏形状：已知/未知 defId × 各类 endsAt，含重复项与超上限存量 */
  function randomCorruptBuffs(seed: number): BuffInstance[] {
    const rng = mulberry32(seed);
    const now = Date.now();
    const out: BuffInstance[] = [];
    const count = Math.floor(rng() * 9);
    for (let i = 0; i < count; i += 1) {
      const defId = rng() < 0.15 ? "buff_not_defined" : pick(rng, KNOWN);
      const shape = Math.floor(rng() * 10);
      const endsAt =
        shape === 0
          ? now + Math.floor(rng() * 10 * 60 * SEC)
          : shape === 1
            ? now - Math.floor(rng() * 10 * 60 * SEC)
            : shape === 2
              ? Number.POSITIVE_INFINITY
              : shape === 3
                ? Number.NaN
                : shape === 4
                  ? ("1e999" as unknown as number)
                  : shape === 5
                    ? ("12345" as unknown as number)
                    : shape === 6
                      ? (null as unknown as number)
                      : shape === 7
                        ? 0
                        : shape === 8
                          ? now + 1e6 * SEC
                          : now + Math.floor(rng() * SEC);
      out.push({ defId, endsAt });
    }
    return out;
  }

  it("修形跑两遍逐字段相等，且每项 endsAt 都是有限数字、defId 唯一", () => {
    let sawBad = false;
    for (let seed = 1; seed <= 40; seed += 1) {
      resetPinia();
      const cultivation = useCultivationStore();
      cultivation.buffs = randomCorruptBuffs(seed);
      const hadBad = cultivation.buffs.some(
        (b) => typeof b.endsAt !== "number" || !Number.isFinite(b.endsAt),
      );
      sawBad = sawBad || hadBad;
      cultivation.sanitize();
      const first = snapshot(cultivation.buffs);
      cultivation.sanitize();
      expect(snapshot(cultivation.buffs), `seed=${seed} 修形不是固定点`).toBe(first);

      const ids = cultivation.buffs.map((b) => b.defId);
      expect(new Set(ids).size, `seed=${seed} 修形后仍有重复 defId`).toBe(ids.length);
      for (const b of cultivation.buffs) {
        expect(
          typeof b.endsAt === "number" && Number.isFinite(b.endsAt),
          `seed=${seed} 修形后 endsAt 仍不可消费：${String(b.endsAt)}`,
        ).toBe(true);
        const cap = buffCapSec(b.defId);
        if (cap !== undefined) {
          // 上限按修形时刻的 now 封；给 2s 容差（跑两遍之间墙钟会走）
          expect(b.endsAt).toBeLessThanOrEqual(Date.now() + cap * SEC + 2 * SEC);
        }
      }
      // 生效清单只含已登记的 defId（未知残留不该被界面/属性消费）
      for (const view of activeBuffsOf(cultivation.buffs, Date.now())) {
        expect(buffDef(view.def.id), `seed=${seed} 未知 defId 混进了生效清单`).toBeDefined();
      }
    }
    // 夹具防空转：至少有一轮真的带进了坏 endsAt
    expect(sawBad, "夹具没有生成任何坏 endsAt —— 这条判据什么也没测到").toBe(true);
  });
});

describe("施加语义 · 叠加、封顶与时钟（固定种子）", () => {
  beforeEach(resetPinia);

  it("随机施加序列：同一状态恒为一条实例，endsAt 与「剩余 + 新时长、封顶」逐项相等", () => {
    for (let seed = 1; seed <= 16; seed += 1) {
      resetPinia();
      const rng = mulberry32(seed);
      const cultivation = useCultivationStore();
      const ids = [
        ...shuffle(rng, CONSUMABLE).slice(0, 2),
        ...shuffle(rng, NON_CONSUMABLE).slice(0, 2),
      ];
      expect(
        ids.some((id) => buffCapSec(id) !== undefined),
        "夹具缺失可消耗类",
      ).toBe(true);
      expect(
        ids.some((id) => buffCapSec(id) === undefined),
        "夹具缺失不可消耗类",
      ).toBe(true);

      let t = 1_000_000_000_000 + Math.floor(rng() * 1_000_000);
      const expected = new Map<string, number>();
      for (let step = 0; step < 12; step += 1) {
        t += Math.floor(rng() * 1200 * SEC) + 1;
        const id = pick(rng, ids);
        cultivation.addBuff(id, t);
        const def = buffDef(id)!;
        const cap = buffCapSec(id);
        const prev = expected.get(id);
        const base = prev === undefined ? t : Math.max(prev, t);
        const raw = base + def.durationSec * SEC;
        const want = cap === undefined ? raw : Math.min(raw, t + cap * SEC);
        expected.set(id, want);

        const hits = cultivation.buffs.filter((b) => b.defId === id);
        expect(hits.length, `seed=${seed} step=${step} 同一状态挂了多条实例`).toBe(1);
        expect(hits[0]!.endsAt, `seed=${seed} step=${step} ${id} 的 endsAt 不对`).toBe(want);
        // 属性链与库读的是同一个时钟：activeBuffs 的剩余 = endsAt − buffClock
        const active = cultivation.activeBuffs.find((v) => v.def.id === id);
        expect(active, `seed=${seed} 施加后状态没生效`).toBeDefined();
        expect(active!.remainingSec).toBeCloseTo((want - t) / SEC, 6);
      }
      expect(new Set(cultivation.buffs.map((b) => b.defId)).size).toBe(cultivation.buffs.length);
    }
  });

  it("守卫：生效与剪枝共用「endsAt 严格大于 now」—— 到期那一帧两处都不算", () => {
    const now = 5_000_000;
    const list: BuffInstance[] = [
      { defId: "buff_juling", endsAt: now - 1 },
      { defId: "buff_ningshen", endsAt: now },
      { defId: "buff_huxin", endsAt: now + 1 },
    ];
    expect(activeBuffsOf(list, now).map((v) => v.def.id)).toEqual(["buff_huxin"]);
    const pruned = pruneBuffList(list, now);
    expect(pruned.list.map((b) => b.defId)).toEqual(["buff_huxin"]);
    expect(pruned.changed).toBe(true);
    const again = pruneBuffList(pruned.list, now);
    expect(again.changed).toBe(false);
    expect(again.list).toEqual(pruned.list);
  });

  it("守卫：清除负面只按 injury 分类清，增益/祝福/未知残留不动且顺序不变", () => {
    const now = Date.now() + 60 * SEC;
    const list: BuffInstance[] = [
      { defId: "injury", endsAt: now },
      { defId: "buff_juling", endsAt: now },
      { defId: "curse_xinmo", endsAt: now },
      { defId: "bless_qingfeng", endsAt: now },
      { defId: "buff_not_defined", endsAt: now },
    ];
    const before = clearNegativeBuffList(list);
    expect(before.map((b) => b.defId)).toEqual([
      "buff_juling",
      "bless_qingfeng",
      "buff_not_defined",
    ]);
    // 空表 / 已无负面时是恒等变换
    expect(clearNegativeBuffList(before)).toEqual(before);
  });

  it("守卫：过期名只收「区间内才到期」的已知状态（去重、顺序即出现序）", () => {
    const start = 10_000;
    const now = 20_000;
    const list: BuffInstance[] = [
      { defId: "buff_juling", endsAt: start - 1 }, // 区间前就散了
      { defId: "buff_ningshen", endsAt: start }, // 恰在起点：endsAt > start 不成立，不算
      { defId: "buff_huxin", endsAt: start + 5 }, // 区间内
      { defId: "buff_zhanli", endsAt: now }, // 恰在终点：endsAt <= now 算
      { defId: "buff_zhanli", endsAt: now - 1 }, // 同名去重
      { defId: "buff_not_defined", endsAt: now }, // 认不得的不报名字
      { defId: "buff_shihe", endsAt: now + 1 }, // 区间后才散
    ];
    expect(expiredBuffNames(list, start, now)).toEqual(["护心", "战意沸腾"]);
  });
});

describe("上限预演 · 界面说的「白费 / 只延续到顶」与真实施加对账", () => {
  beforeEach(resetPinia);

  it("remain 从 0 到上限：forecast(none/partial/full) 与每次实际延长时间一致", () => {
    const now = 2_000_000_000_000;
    for (const id of CONSUMABLE.slice(0, 4)) {
      const def = buffDef(id)!;
      const cap = buffCapSec(id)!;
      expect(cap).toBe(def.durationSec * CONSUMABLE_BUFF_CAP_MULT);
      const remains = [
        0,
        def.durationSec / 2,
        def.durationSec,
        (cap + def.durationSec) / 2 - 0.25,
        cap - 0.25,
        cap,
      ];
      for (const remain of remains) {
        resetPinia();
        const cultivation = useCultivationStore();
        cultivation.buffs = [{ defId: id, endsAt: now + Math.round(remain * SEC) }];
        const forecast = buffOverflowOf(cultivation.buffs, id, now);
        const before = cultivation.buffs[0]!.endsAt;
        cultivation.addBuff(id, now);
        const actualSec = (cultivation.buffs[0]!.endsAt - before) / SEC;
        const label = `${id} remain=${remain}s forecast=${forecast}`;
        if (forecast === "none") {
          expect(actualSec, `${label}：预演说足额兑现`).toBe(def.durationSec);
        } else if (forecast === "partial") {
          expect(actualSec, `${label}：预演说只延续到顶`).toBeCloseTo(cap - remain, 6);
          expect(actualSec, `${label}：partial 必须真的延长了一段`).toBeGreaterThan(0);
        } else {
          expect(actualSec, `${label}：预演说白费`).toBeLessThanOrEqual(0.5 + 1e-9);
          expect(actualSec, `${label}：白费不该削掉已有药力`).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });

  it("守卫：堆叠份数 = ceil(剩余 ÷ 单颗)，封在 1..上限倍数；不可消耗类不报份数", () => {
    for (const id of CONSUMABLE) {
      const def = buffDef(id)!;
      const cap = buffCapSec(id)!;
      expect(buffStackCount(id, 0)).toBe(1);
      expect(buffStackCount(id, def.durationSec - 1)).toBe(1);
      expect(buffStackCount(id, def.durationSec)).toBe(1);
      expect(buffStackCount(id, def.durationSec + 1)).toBe(2);
      expect(buffStackCount(id, cap)).toBe(CONSUMABLE_BUFF_CAP_MULT);
      expect(buffStackCount(id, cap * 10)).toBe(CONSUMABLE_BUFF_CAP_MULT);
      // 边界（B45，不可达）：界面只会把有限剩余传进来；NaN 会让 Math.max/min 整条变 NaN，
      // 不在这条判据的可达域里，只钉住现状，不在本批改产品。
      expect(Number.isNaN(buffStackCount(id, Number.NaN))).toBe(true);
    }
    for (const id of NON_CONSUMABLE) expect(buffStackCount(id, 9999)).toBe(1);
  });
});

describe("读数守卫 · 现效合计 / 叠 N / 暂停顺延", () => {
  beforeEach(resetPinia);

  it("现效合计只报「还有别的来源在供」的词条，且 total 是合并后的真值", () => {
    const own = { attackPct: 0.1 } as StatMods;
    expect(buffStackHints(own, { attackPct: 0.1 } as StatMods)).toEqual([]);
    expect(buffStackHints(own, { attackPct: 0.25 } as StatMods)).toEqual([
      { key: "attackPct", owned: 0.1, total: 0.25 },
    ]);
    // merged 里没有这个键 = 没有「别的来源」的证据，不许报 0%
    expect(buffStackHints(own, {} as StatMods)).toEqual([]);
    // 对冲也算「有别的来源」（负值），否则界面会把合并后的真值藏起来
    expect(buffStackHints(own, { attackPct: -0.05 } as StatMods)).toEqual([
      { key: "attackPct", owned: 0.1, total: -0.05 },
    ]);
  });

  it("叠 N：own 为空恒为 1；共享至少一条词条才 +1", () => {
    const own = { cultivationSpeed: 0.5 } as StatMods;
    expect(buffStackSize({} as StatMods, [own])).toBe(1);
    expect(buffStackSize(own, [])).toBe(1);
    expect(buffStackSize(own, [{ expGain: 0.3 } as StatMods])).toBe(1);
    expect(buffStackSize(own, [{ cultivationSpeed: -0.3 } as StatMods])).toBe(2);
    expect(
      buffStackSize(own, [
        { cultivationSpeed: 0.2 } as StatMods,
        { cultivationSpeed: 0.1 } as StatMods,
      ]),
    ).toBe(3);
  });

  it("暂停顺延：所有实例同加一段，回前台后的剩余与暂停前一致；已过期的不复活", () => {
    const now = Date.now();
    const pausedMs = 90 * SEC;
    const cultivation = useCultivationStore();
    cultivation.buffs = [
      { defId: "buff_juling", endsAt: now + 120 * SEC },
      { defId: "buff_ningshen", endsAt: now + 5 * SEC },
      { defId: "injury", endsAt: now - SEC }, // 已过期、还没被心跳剪掉
    ];
    const before = activeBuffsOf(cultivation.buffs, now).map((v) => ({
      id: v.def.id,
      remain: v.remainingSec,
    }));
    cultivation.shiftBuffEnds(pausedMs);
    const after = activeBuffsOf(cultivation.buffs, now + pausedMs).map((v) => ({
      id: v.def.id,
      remain: v.remainingSec,
    }));
    expect(after.map((x) => x.id)).toEqual(before.map((x) => x.id));
    for (const row of after) {
      expect(row.remain).toBeCloseTo(before.find((x) => x.id === row.id)!.remain, 6);
    }
    expect(
      after.some((x) => x.id === "injury"),
      "已过期的伤势被暂停顺延复活了",
    ).toBe(false);
  });

  it("修形：同一 defId 的重复项留到期更晚的一条，超上限存量压回上限", () => {
    const now = Date.now();
    const cap = buffCapSec("buff_juling")!;
    const cultivation = useCultivationStore();
    cultivation.buffs = [
      { defId: "buff_juling", endsAt: now + 60 * SEC },
      { defId: "buff_juling", endsAt: now + 120 * SEC },
      { defId: "buff_juling", endsAt: now + 90 * SEC },
      { defId: "buff_juling", endsAt: now + 999 * SEC * 1000 },
    ];
    cultivation.sanitize();
    expect(cultivation.buffs.length).toBe(1);
    expect(cultivation.buffs[0]!.endsAt).toBeLessThanOrEqual(now + cap * SEC + 2 * SEC);
    expect(cultivation.buffs[0]!.endsAt).toBeGreaterThanOrEqual(now + cap * SEC - 2 * SEC);
  });
});

describe("applyBuff 纯函数边界（不经 store）", () => {
  it("未知 defId 原样返回同一个数组；已过期实例以 now 为基准", () => {
    const list: BuffInstance[] = [];
    expect(applyBuff(list, "buff_not_defined", 1000)).toBe(list);

    const stale: BuffInstance[] = [{ defId: "buff_juling", endsAt: 500 }];
    const out = applyBuff(stale, "buff_juling", 10_000);
    const duration = buffDef("buff_juling")!.durationSec * SEC;
    expect(out[0]!.endsAt).toBe(10_000 + duration);
  });
});
