/**
 * 装备图鉴早退 · 「带早退 = 不带早退」的等价性（HEAD 4cd26468 的性能缓存）
 *
 * ## 由来
 *
 * 4cd26468 在 `core/engineCodex.rememberEquip` 里加了一条早退：库的 `rememberBest`
 * 在「没有一件比记忆里更高」时把原 state 原样退回，此时原先那段「把 288 条模板的
 * q/t/u 逐字段抄一遍」只是重复劳动（72h 离线过上千件时占总段 1/3）。早退把
 * 未提升的那次调用直接返回入参 `best`（引用与内容都不变）。
 *
 * 这个优化的正确性依赖两件事，本文件各给一条判据：
 *
 * ```text
 * 一 内容等价：improved 与旧实现（无条件重建）逐次相同；旧实现重建出来的那份
 *    与「入参 best 原样」在 store 可达域内逐字段相等；
 * 二 消费契约：两个调用方（stores/lore 的 noteEquipSeen / noteEquipUsed）都只在
 *    `improved === true` 时把 `best` 落库 —— 所以未提升时返回的是同一个对象也无妨。
 *    若哪天有人不看 improved 直接落库，早退的引用语义就不再等价（见边界 C-B1）。
 * ```
 *
 * ## 与既有判据的分工（不重抄）
 *
 * ```text
 * core/engineCodex*.spec.ts / codex 相关   图鉴档位、各维度取高、升档规则（库侧）
 * stores/lore.spec.ts                      equipLore 的落盘/修形与界面读数
 * core/property/codexEarlyReturnEquivalence 本文件：早退前后逐次等价 + store 状态一致
 * ```
 *
 * ## 输入空间
 *
 * ```text
 * codex 状态   任意 {seen:{}, stage:{}, best} —— best 的模板 id 取 5 个、值域 q∈[0,8]、
 *              t∈[0,32]、u∈[0,1]；另有候选值的坏形状（NaN / 负数 / 小数 / 1e9，库会夹取）
 * 序列         6 个种子 × 120 次函数调用；6 个种子 × 200 次 store 调用
 *              （noteEquipSeen 与 noteEquipUsed 随机交替，模板 5 个）
 * 参照实现     库自己的 `rememberBest` + 旧实现的「无条件重建」（不是另写一份算法）
 * ```
 *
 * ## 判据（不变量）
 *
 * ```text
 * C1 `improved` 逐次相同；`best` 逐字段相同（store 可达域内，行恒为 {q,t,u}）
 * C2 未提升时产品返回入参引用（早退生效），旧实现返回重建的新对象 —— 内容相同
 * C3 store 序列：每一次 noteEquip* 之后 `lore.equipLore` 与「旧实现 + 同一守卫」逐字段相同；
 *    未提升时 store 对象引用不变（调用方没有落库），提升时换新
 * C4 未提升的调用占多数（离线热路径）——早退分支真的被走到，C2/C3 不是空判
 * C5 边界 C-B1：best 行带额外键（store 域外）时，未提升的返回值保留额外键而旧实现会剥掉；
 *    store 层仍等价，因为调用方只在提升时落库、读档 sanitize 也只认 q/t/u
 * ```
 *
 * ## 发现与修复状态
 *
 * ```text
 * 无产品缺陷。store 可达域内 C1~C4 全绿；C5 登记为早退的等价前提（引用语义 +
 * 行形状），产品路径不可达。
 * ```
 *
 * ## 故障注入（证明判据有判别力）
 *
 * ```text
 * 把早退条件改成 `if (merged.improved) return { best, improved: true }`
 *   → 提升时返回旧 best、store 不更新 → C3 的 equipLore 与参照分叉 → 红（本批实测 4 条红）
 * 把早退整行删掉（回到旧实现）
 *   → C1/C5 里「未提升返回入参引用」的**引用契约**红；C3 的 store 等价仍绿
 *     （本批实测 2 红 2 绿）—— 本文件同时钉住「等价」与「早退的引用语义」两件事
 * ```
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createCodex } from "wanxiang-engine";
import { mulberry32 } from "@/utils/random";
import { resetPinia } from "@/test/specKit";
import { rememberEquip } from "@/core/engineCodex";
import { useLoreStore } from "@/stores/lore";

type Best = Record<string, { q: number; t: number; u: number }>;
type Candidate = { q?: number; t?: number; u?: number };

/**
 * 参照：库的 `rememberBest`（与产品同一个库函数）+ 旧实现的**无条件重建**。
 *
 * 产品早退的注释称「库把原 state 原样退回」，这条参照就是那句话的可执行版本 ——
 * 若库将来改成返回新 state，参照会跟着变，而产品的早退条件读的是同一面 `improved`。
 */
const REF_CODEX = createCodex({ stages: [] });

function legacyRememberEquip(best: Best, templateId: string, candidate: Candidate) {
  const merged = REF_CODEX.rememberBest(
    { seen: {}, stage: {}, best: best as Record<string, Record<string, number>> },
    templateId,
    {
      q: candidate.q ?? 0,
      t: candidate.t ?? 0,
      u: candidate.u ?? 0,
    },
  );
  const out: Best = {};
  for (const [id, row] of Object.entries(merged.state.best)) {
    out[id] = { q: row.q ?? 0, t: row.t ?? 0, u: row.u ?? 0 };
  }
  return { best: out, improved: merged.improved };
}

function pick<T>(rng: () => number, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)]!;
}

function randInt(rng: () => number, lo: number, hi: number): number {
  return lo + Math.floor(rng() * (hi - lo + 1));
}

const IDS = ["eq_a", "eq_b", "eq_c", "eq_d", "eq_e"];

/** 行的键必须恰好是 q/t/u（store 域的形状；早退等价性的那一半前提） */
function expectQtuShape(best: Best): void {
  for (const [id, row] of Object.entries(best)) {
    expect(Object.keys(row).sort(), `模板 ${id} 的行形状`).toEqual(["q", "t", "u"]);
    for (const value of Object.values(row)) expect(Number.isFinite(value)).toBe(true);
  }
}

/** 候选值：多数是「不会提升」的小值，另有坏形状交给库夹取 */
function randCandidate(rng: () => number): Candidate {
  const mode = rng();
  if (mode < 0.45) return { q: randInt(rng, 0, 1), t: randInt(rng, 0, 2) };
  if (mode < 0.6) return { u: 1 };
  if (mode < 0.7) return {};
  if (mode < 0.8) return { q: randInt(rng, 0, 8), t: randInt(rng, 0, 32) };
  if (mode < 0.9)
    return {
      q: [NaN, -5, 3.7, 1e9, Infinity][randInt(rng, 0, 4)]!,
      t: [NaN, -1, 8.9, 1e9, -Infinity][randInt(rng, 0, 4)]!,
    };
  return { u: randInt(rng, 0, 1), q: randInt(rng, 0, 8), t: randInt(rng, 0, 32) };
}

beforeEach(() => {
  resetPinia();
});

describe("C1/C2 · 函数层：improved 与 best 逐次等于旧实现（6 个种子 × 120 次）", () => {
  it("每次调用的 improved / best 相同；未提升返回入参引用，提升返回重建的新对象", () => {
    let improvedCalls = 0;
    let earlyReturns = 0;
    let firstSight = 0;

    for (let seed = 1; seed <= 6; seed += 1) {
      const rng = mulberry32(seed * 7919);
      let best: Best = {};
      for (let step = 0; step < 120; step += 1) {
        const id = pick(rng, IDS);
        const candidate = randCandidate(rng);
        const got = rememberEquip(best, id, candidate);
        const want = legacyRememberEquip(best, id, candidate);

        expect(got.improved, `seed ${seed} step ${step} improved`).toBe(want.improved);
        expect(got.best, `seed ${seed} step ${step} best`).toEqual(want.best);
        expectQtuShape(got.best);

        if (got.improved) {
          improvedCalls += 1;
          expect(got.best, "提升时必须换新对象（调用方据此落库）").not.toBe(best);
          if (!(id in best)) firstSight += 1;
          best = got.best;
        } else {
          earlyReturns += 1;
          // 早退的引用语义：产品把入参原样退回；旧实现重建一份等值的新对象
          expect(got.best, "未提升时早退返回入参引用").toBe(best);
          expect(want.best, "旧实现返回的是重建对象").not.toBe(best);
        }
      }
    }

    // 防空转：三条分支都真的走到
    expect(improvedCalls).toBeGreaterThan(0);
    expect(firstSight).toBeGreaterThan(0);
    expect(earlyReturns, "未提升是离线热路径的主体").toBeGreaterThan(120);
  });
});

describe("C3/C4 · store 层：noteEquipSeen / noteEquipUsed 的落库状态逐次等于旧实现", () => {
  it("6 个种子 × 200 次 store 调用：equipLore 与「旧实现 + 同一守卫」全程一致", () => {
    let writes = 0;
    let skips = 0;

    for (let seed = 1; seed <= 6; seed += 1) {
      resetPinia();
      const lore = useLoreStore();
      const rng = mulberry32(seed * 104729);
      let refBest: Best = {};

      for (let step = 0; step < 200; step += 1) {
        const id = pick(rng, IDS);
        const before = lore.equipLore;
        let candidate: Candidate;
        if (rng() < 0.55) {
          const q = randInt(rng, 0, 8);
          const t = randInt(rng, 0, 32);
          candidate = { q, t };
          lore.noteEquipSeen(id, q, t);
        } else {
          candidate = { u: 1 };
          lore.noteEquipUsed(id);
        }
        const want = legacyRememberEquip(refBest, id, candidate);
        if (want.improved) refBest = want.best;

        // C3：store 状态 == 旧实现在同一守卫下的状态
        expect(lore.equipLore, `seed ${seed} step ${step} store`).toEqual(refBest);
        expect(lore.equipLore).toEqual(Object.keys(refBest).length > 0 ? refBest : {});
        expectQtuShape(lore.equipLore);
        for (const templateId of IDS)
          expect(lore.equipSeen(templateId)).toEqual(refBest[templateId]);

        // C4：调用方的落库契约 —— 未提升不换对象、提升换对象
        if (want.improved) {
          writes += 1;
          expect(lore.equipLore, "提升后 store 必须换新").not.toBe(before);
        } else {
          skips += 1;
          expect(lore.equipLore, "未提升时 store 对象不变（早退不落库）").toBe(before);
        }
      }
    }

    expect(writes, "有提升的写入").toBeGreaterThan(0);
    expect(skips, "有早退的跳过").toBeGreaterThan(200);
  });
});

describe("C4 · 热路径的早退占比（离线过千件时的实际分支）", () => {
  it("同一模板反复「见过更低的一件」：全部早退、store 引用不动", () => {
    resetPinia();
    const lore = useLoreStore();
    lore.noteEquipSeen("eq_a", 8, 32);
    lore.noteEquipUsed("eq_a");
    const snapshot = lore.equipLore;
    const reference = legacyRememberEquip({ eq_a: { q: 8, t: 32, u: 1 } }, "eq_a", { q: 1, t: 3 });
    expect(reference.improved, "前提：这些候选不会提升").toBe(false);
    for (let i = 0; i < 500; i += 1) {
      lore.noteEquipSeen("eq_a", 1, 3);
      lore.noteEquipUsed("eq_a");
    }
    expect(lore.equipLore, "500 次未提升调用一次都不该落库").toBe(snapshot);
    expect(lore.equipSeen("eq_a")).toEqual({ q: 8, t: 32, u: 1 });
  });
});

describe("C5 · 边界 C-B1：行带额外键时的等价前提（store 域外）", () => {
  it("未提升时早退保留额外键、旧实现剥掉；store 层仍等价（调用方不落库）", () => {
    resetPinia();
    const lore = useLoreStore();
    const dirty = { eq_a: { q: 5, t: 10, u: 1, legacyField: 7 } } as unknown as Best;
    const got = rememberEquip(dirty, "eq_a", { q: 1, t: 2 });
    const want = legacyRememberEquip(dirty, "eq_a", { q: 1, t: 2 });
    expect(got.improved).toBe(false);
    expect(want.improved).toBe(false);
    expect(got.best, "早退原样保留额外键").toBe(dirty);
    expect(want.best, "旧实现按 {q,t,u} 重建，额外键被剥掉").toEqual({
      eq_a: { q: 5, t: 10, u: 1 },
    });

    // store 层：即便坏状态真进了 store，未提升的调用不落库，因此两边仍然一致；
    // 而读档 sanitize 只认 q/t/u（见 stores/lore 的 seenFixed）——额外键没有入口。
    lore.equipLore = dirty;
    const before = lore.equipLore;
    lore.noteEquipSeen("eq_a", 1, 2);
    expect(lore.equipLore, "未提升不落库").toBe(before);
    // 一旦有提升，产品与旧实现都按 {q,t,u} 重建整张表，额外键在这一步被剥掉
    lore.noteEquipSeen("eq_a", 8, 32);
    expectQtuShape(lore.equipLore);
    expect(lore.equipSeen("eq_a")).toEqual({ q: 8, t: 32, u: 1 });
  });
});
