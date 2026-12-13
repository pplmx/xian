/**
 * 丹方 / 批量服丹 · 「批量是连点的宏」这条契约的两处破口（F40）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * `pillBatch.spec` 把「批量 = 连点」钉得很紧：入口、入包、耗材、计数、保料都在里面。
 * 它没有覆盖 **`usePill` 的第二条失败路径**：`lifeTrialBansItem("pill")`（禁丹逆旅契）。
 * 单服会说「本世契下不得服丹」，而批量入口只要第一枚失败就一律报「丹药不足」——
 * 手里明明有五枚丹，玩家被告知「丹药不足」，于是去坊市买一堆自己不能用东西。
 *
 * 本文件把「失败原因」也纳入「批量 = 连点」的等价口径：**阻断理由必须同源**。
 * 另外把丹方册这一侧接上随机输入空间：随机掌握度分布 × 随机当前境界 × 随机门槛，
 * 核「册子里的每一条计数/次序/默认展开」都只从同一份数据推得，不重造第二本账。
 *
 * ## 输入空间
 *
 * - 服丹：`(逆旅契 ∈ {无, 禁丹断粮契, 禁法宝弃器契}) × (丹 ∈ {即时修为丹, 增益丹}) ×
 *   (存量 0~6) × (批量数 ∈ {1,2,5,7})`；
 * - 炼丹批量：固定种子下 `(成/败) × (材料 ∈ {足, 只够 k 炉, 一份都不够})`；
 * - 丹方册：`(掌握度: 0 / 极小正数 / 0.5 / 1 的随机分布) × (当前境界 0~20 及 NaN/小数/越界)
 *   × (丹方门槛: 真实数据 / NaN)`。
 *
 * ## 结论
 *
 * F40 是真缺陷（低危、可达；已修：批量入口先判禁令，报与单服同源的阻断理由）。
 * B26 是边界：`usePillBatch / craftPillBatch` 把 `count ≤ 1`（含 0 与负数）当 1 处理 ——
 * 调用方（UI 批量按钮）只传 `PILL_BATCH = 5`，故不可达；按钮数若改成可配置，要先定
 * 「0 是取消还是照做 1 次」。本文件按现口径守住，不擅自改产品。
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { PILLS } from "@/data/pills";
import { recipeCraft } from "@/data/crafting";
import { MAX_MAJOR } from "@/data/realms";
import { recipeReachable } from "@/core/recipeGate";
import { defaultOpenMajor, recipeLedger } from "@/core/pillRecipeLedger";
import { pillCraftCost } from "@/core/pillCraftNumbers";
import { craftPillBatch, usePillBatch, usePill } from "@/core/pillService";
import { useCultivationStore } from "@/stores/cultivation";
import { useInventoryStore } from "@/stores/inventory";
import { useLoreStore } from "@/stores/lore";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useUiStore } from "@/stores/ui";
import { giveMaterials, settleRewards } from "@/test/specKit";
import { gnZero, toNum } from "@/utils/gnum";
import { mulberry32 } from "@/utils/random";

/** rng 的固定返回：0 → 所有概率判定都成；0.999 → 都不成（成败与保料不靠运气对齐） */
let mockRand = 0;
vi.mock("@/utils/random", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/utils/random")>();
  return { ...mod, rng: new mod.RandomService(() => mockRand) };
});

/** 即时修为丹：expFixed 无随机，连服账最好对 */
const XP = "p_jvqidan";
/** 增益丹：批量必须退化为单服 */
const BUF = "p_ningshen";
/** 炸炉保料要能真出数的最低阶方子 */
const FAIL = "p_huichun";
const CR = "p_jvqisan";
/** 禁丹逆旅契（data/lifeTrials 的 tr_duanliang） */
const BAN_PILL_TRIAL = "tr_duanliang";
/** 禁法宝逆旅契 —— 反差：只禁法宝，不许顺手禁丹 */
const BAN_ARTIFACT_TRIAL = "tr_qi";

function knowRecipe(id: string): void {
  const lore = useLoreStore();
  lore.addRecipeMastery(id, 0.8);
  for (const mid of recipeCraft(PILLS.find((p) => p.id === id)!)!.materials) {
    lore.advanceLore(mid, 3);
  }
}

function lastToast(spy: ReturnType<typeof vi.spyOn>): string {
  return String(spy.mock.calls.at(-1)?.[0] ?? "");
}

function signTrial(trialId: string): void {
  usePlayerStore().setLifeTrial({ trialId, at: 0, paid: 36 } as never);
}

describe("F40 · 禁丹契下的批量服丹,理由必须与单服同源", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    mockRand = 0;
    settleRewards();
    useInventoryStore().addPill(XP, 5);
  });

  it("签了禁丹契：连服 5 枚的提示不能说「丹药不足」（包里有 5 枚）", () => {
    signTrial(BAN_PILL_TRIAL);
    const ui = useUiStore();
    const toast = vi.spyOn(ui, "toast");
    const eaten = usePillBatch(XP, 5);
    expect(eaten, "禁丹契下不该服下任何一枚").toBe(0);
    expect(useInventoryStore().pills[XP], "被禁的丹一枚都不该扣").toBe(5);
    const msg = lastToast(toast);
    expect(
      msg,
      `禁丹契下连服报的是「${msg}」—— 包里还有 5 枚,这句话把玩家引向错误的解法`,
    ).toContain("不得服丹");
  });

  it("单服与连服的阻断理由逐字相同（同一枚布尔、同一句话）", () => {
    signTrial(BAN_PILL_TRIAL);
    const ui = useUiStore();
    const toast = vi.spyOn(ui, "toast");
    usePill(XP);
    const single = lastToast(toast);
    expect(single).toContain("不得服丹");
    usePillBatch(XP, 5);
    expect(lastToast(toast), "批量与单服说了两句不同的话").toBe(single);
  });

  it("反差：禁法宝契不禁丹 —— 不许把禁令读宽了", () => {
    signTrial(BAN_ARTIFACT_TRIAL);
    const ui = useUiStore();
    vi.spyOn(ui, "toast");
    expect(usePillBatch(XP, 5), "禁法宝契下连服丹药被误拦").toBe(5);
    expect(useInventoryStore().pills[XP] ?? 0).toBe(0);
  });
});

describe("批量服丹 · 存量 × 批量数的账（与连点等价）", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    mockRand = 0;
    settleRewards();
  });

  it("即时丹：吃下的枚数 = min(存量, 批量数)，修为增量 = 枚数 × 单枚", () => {
    for (const stock of [0, 1, 2, 5, 6]) {
      for (const count of [1, 2, 5, 7]) {
        setActivePinia(createPinia());
        settleRewards();
        const inventory = useInventoryStore();
        inventory.addPill(XP, stock);
        const player = usePlayerStore();
        const before = toNum(player.exp);
        const ui = useUiStore();
        const toast = vi.spyOn(ui, "toast");
        const eaten = usePillBatch(XP, count);
        const want = Math.min(stock, count);
        expect(eaten, `stock=${stock} count=${count}`).toBe(want);
        expect(inventory.pills[XP] ?? 0, `stock=${stock} count=${count} 的余量`).toBe(stock - want);
        // 单枚修为丹固定 +80；期望值从单枚口径现算，不另抄一份乘法
        if (want > 0) {
          expect(toNum(player.exp) - before).toBeCloseTo(want * 80, 6);
          // 批量数 ≤ 1 走单服路径，提示是「服下…」；批量路径才合并成「连服 N 枚」
          if (count > 1) {
            expect(lastToast(toast)).toContain(`连服 ${want} 枚`);
            if (want < count) expect(lastToast(toast)).toContain(`仅存 ${want} 枚`);
          }
        } else {
          expect(lastToast(toast)).toContain("丹药不足");
        }
      }
    }
  });

  it("增益丹连续批量仍退化为 1 枚（药力顶限之外不许烧丹）", () => {
    const inventory = useInventoryStore();
    inventory.addPill(BUF, 5);
    const cult = useCultivationStore();
    const before = cult.buffs.length;
    const eaten = usePillBatch(BUF, 5);
    expect(eaten).toBe(1);
    expect(inventory.pills[BUF]).toBe(4);
    expect(cult.buffs.length).toBeGreaterThanOrEqual(before);
  });
});

describe("批量炼丹 · 阻断原因、保料账与边界", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    mockRand = 0;
    settleRewards();
  });

  it("料尽而止：只够 k 炉就只开 k 炉，不多扣一份", () => {
    knowRecipe(CR);
    giveMaterials();
    const out = craftPillBatch(CR, 5);
    expect(out.rounds).toBe(5); // 先确认足料这一档是 5
    // 再清零重来：只留 0 份料，批量必须报 abort 且一份都不扣
    useResourcesStore().$patch({
      herbs: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      spiritStone: gnZero(),
    });
    const ui = useUiStore();
    const toast = vi.spyOn(ui, "toast");
    const blocked = craftPillBatch(CR, 5);
    expect(blocked).toEqual({ rounds: 0, made: 0, failed: 0 });
    expect(lastToast(toast)).toMatch(/灵草|灵石/);
  });

  it("炸炉批量：败炉数、保料总额与「单炉保料 × 炉数」逐位一致", () => {
    mockRand = 0.999;
    knowRecipe(FAIL);
    giveMaterials();
    const resources = useResourcesStore();
    const herbBefore = resources.herb;
    const ui = useUiStore();
    const toast = vi.spyOn(ui, "toast");
    const out = craftPillBatch(FAIL, 5);
    expect(out.made).toBe(0);
    expect(out.failed).toBe(out.rounds);
    expect(out.rounds, "材料足够时五炉都要开").toBe(5);
    // 失败一炉：料按「投入 − 保回」扣，保回的那部分留在账上。
    // 故按总投入现算保回额，而不是拿余额差当“退回”（余额差是负的）。
    const invested = (pillCraftCost(FAIL)?.herb ?? 0) * out.rounds;
    const spent = herbBefore - resources.herb;
    const keptTotal = invested - spent;
    expect(keptTotal, "五炉全炸却一株都没保下").toBeGreaterThan(0);
    expect(lastToast(toast)).toContain(`残料保回 ×${keptTotal}`);
  });

  it("B26 · 批量入口把 count ≤ 1（含 0 / 负数）当 1 次 —— 只登记现口径，不擅自改", () => {
    knowRecipe(CR);
    giveMaterials();
    expect(craftPillBatch(CR, 0).rounds, "count=0 当前仍会开一炉").toBe(1);
    expect(craftPillBatch(CR, -3).rounds, "count=-3 当前仍会开一炉").toBe(1);
    useInventoryStore().addPill(XP, 5);
    expect(usePillBatch(XP, 0), "count=0 当前仍会服一枚").toBe(1);
  });
});

describe("丹方册 · 随机掌握度 / 随机境界 / 随机门槛，计数与次序不许有第二本账", () => {
  const CRAFTABLE = PILLS.filter((p) => p.recipe !== undefined);
  const allIds = PILLS.map((p) => p.id);

  /** 随机掌握度分布：一部分 0、一部分极小正数、一部分 0.5、一部分满 */
  function masteryMap(seed: number, threshold: number): Record<string, number> {
    const rand = mulberry32(seed);
    const out: Record<string, number> = {};
    for (const def of CRAFTABLE) {
      const r = rand();
      out[def.id] = r < threshold ? 0 : r < 0.55 ? 1e-6 : r < 0.8 ? 0.5 : 1;
    }
    return out;
  }

  it("对 8 组随机掌握度：总数 / 已得 / 无方数 / 每条落位与次序全部同源", () => {
    for (const seed of [1, 2, 3, 5, 8, 13, 21, 34]) {
      const map = masteryMap(seed, 0.35);
      const masteryOf = (id: string): number => map[id] ?? 0;
      const ledger = recipeLedger(masteryOf);
      const label = `seed=${seed}`;

      expect(ledger.total, `${label}:可炼方总数与数据表分叉`).toBe(CRAFTABLE.length);
      expect(ledger.noRecipe + ledger.total, `${label}:无方之丹 + 可炼方 ≠ 全表`).toBe(
        allIds.length,
      );
      expect(ledger.known, `${label}:已得张数与掌握度 > 0 的判据分叉`).toBe(
        CRAFTABLE.filter((p) => masteryOf(p.id) > 0).length,
      );
      const placed = ledger.groups.flatMap((g) => g.entries.map((e) => e.def.id));
      expect(new Set(placed).size, `${label}:同一张方被分了两处`).toBe(placed.length);
      expect(placed.sort(), `${label}:有可炼方没进册或册里混进无方之丹`).toEqual(
        CRAFTABLE.map((p) => p.id).sort(),
      );
      expect(
        ledger.groups.map((g) => g.major),
        `${label}:组序不是从低到高`,
      ).toEqual(ledger.groups.map((g) => g.major).sort((a, b) => a - b));

      for (const group of ledger.groups) {
        expect(group.total).toBe(group.entries.length);
        expect(group.known).toBe(group.entries.filter((e) => e.known).length);
        for (const entry of group.entries) {
          expect(entry.def.minRealm, `${label}:${entry.def.id} 落错境`).toBe(group.major);
          expect(entry.known).toBe(masteryOf(entry.def.id) > 0);
          expect(entry.rank).toBe(recipeCraft(entry.def)!.rank);
        }
        const flags = group.entries.map((e) => e.known);
        const firstUnknown = flags.indexOf(false);
        if (firstUnknown >= 0) {
          expect(
            flags.slice(firstUnknown).every((k) => !k),
            `${label}:${group.realmName} 未得方插在已得方中间`,
          ).toBe(true);
        }
        for (const known of [true, false]) {
          const ranks = group.entries.filter((e) => e.known === known).map((e) => e.rank);
          expect(ranks, `${label}:${group.realmName} 阶位没有从易到难`).toEqual(
            [...ranks].sort((a, b) => a - b),
          );
        }
      }
    }
  });

  it("默认展开：有方之境的最高一境 ≤ 玩家境界；低于首章就展开首章；空册给 null", () => {
    const map = masteryMap(7, 0.5);
    const groups = recipeLedger((id) => map[id] ?? 0).groups;
    for (const major of [0, 1, 5, 12, 20, 99, -3, 3.7, Number.NaN]) {
      const got = defaultOpenMajor(groups, major);
      const expected =
        [...groups]
          .reverse()
          .find((g) => g.major <= Math.max(0, Math.min(MAX_MAJOR, Math.trunc(major))))?.major ??
        groups[0]?.major ??
        null;
      // NaN 时实现走「够不着任何一章」的兜底（首章），与「往下找最近一境」的兜底一致
      const want = Number.isNaN(major) ? (groups[0]?.major ?? null) : expected;
      expect(got, `major=${String(major)} 的默认展开章`).toBe(want);
    }
    expect(defaultOpenMajor([], 5)).toBeNull();
  });

  it("丹方门槛：NaN 一律够不着；两个门槛都满足才够得着（随机 200 组）", () => {
    const rand = mulberry32(20261214);
    for (let i = 0; i < 200; i += 1) {
      const minRealm = Math.floor(rand() * 24) - 2;
      const rank = Math.floor(rand() * 12) - 1;
      const major = Math.floor(rand() * 22);
      const ceiling = Math.floor(rand() * 12);
      const got = recipeReachable({ minRealm, rank }, { major, ceiling });
      expect(got).toBe(minRealm <= major && rank <= ceiling);
    }
    expect(recipeReachable({ minRealm: Number.NaN, rank: 1 }, { major: 9, ceiling: 9 })).toBe(
      false,
    );
    expect(recipeReachable({ minRealm: 1, rank: Number.NaN }, { major: 9, ceiling: 9 })).toBe(
      false,
    );
    expect(recipeReachable({ minRealm: 1, rank: 1 }, { major: Number.NaN, ceiling: 9 })).toBe(
      false,
    );
    expect(recipeReachable({ minRealm: 1, rank: 1 }, { major: 9, ceiling: Number.NaN })).toBe(
      false,
    );
  });
});
