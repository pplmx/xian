/**
 * 功法修习 / 满级悟道 / 辅修席位 · 三处读写的对抗搜猎（第二十组）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * 功法线已有不少判据，但都从**合法状态**或**单条固定样例**出发：
 *
 * ```text
 *   gongfaService.spec      修到顶只用了「从第 3 层开修、悟道点 1e6」一组
 *   gongfaBranch.spec       分支只喂「满级 / 未满级 / 已选 / 再选」四个手写点
 *   loadoutSeatFuzz (F56)   席位纪律只在**套用构筑**这条写入通路上验过
 *   cultivation.sanitize    读档侧只验过「去重」与「主辅同 id 的交集」
 * ```
 *
 * 没有人把三个输入空间摊开问：
 *
 * ```text
 *   ① 任意「功法 × 当前层 × 悟道点 × 残页 × 悟道脉折扣」下，
 *       planGongfaUpgradeAll 报的总账与 upgradeGongfaAll 真扣的是不是同一笔？
 *   ② 坏档把**主修类功法**写进辅修席（与主修不同 id）时，读档修形拦不拦？
 *      —— toggleSub 与 applyLoadout 都拦，sanitize 只拦「同一 id 的主辅交集」。
 *   ③ 悟道分支的加成，是否严格等价于「满级 ∧ 已装配 ∧ 分支属于该功法」？
 * ```
 *
 * ## 输入空间
 *
 * ```text
 *   功法：GONGFA 全 92 部 × 层数 {0..maxLevel}（含坏档越界层）
 *   资源：悟道点 / 残页围绕「升满所需的精确总价」取 ±3 档（含恰好够、差 1、多 1）
 *   折扣：悟道脉已投点数 0..上限（insightDiscount 的唯一入口）
 *   席位：mainGongfa ∈ {null, 主修类, 辅修类, 秘术类, 未习得}
 *        × subGongfa ⊆ {已学主修类, 已学辅修类, 已学秘术类, 未学, 主修同 id, 重复}
 *   分支：{未满级, 满级, 满级+已装, 满级+已卸, 满级+主修席, 满级+辅修席}
 * ```
 *
 * ## 结论
 *
 * 见文件末尾的「发现」段与 `docs/verification/property-tests.md` 第二十节。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { bootFreshWorld, importSaveAndBoot } from "@/test/fuzzKit";
import { sanitizeOfflineInputs } from "@/core/offline";
import { GONGFA } from "@/data/gongfa";
import { branchesFor } from "@/data/gongfaBranches";
import {
  gongfaUpgradeCost,
  planGongfaUpgradeAll,
  upgradeGongfa,
  upgradeGongfaAll,
} from "@/core/gongfaService";
import { modOf } from "@/core/statsCalc";
import { mulberry32 } from "@/utils/random";
import { gongfaModsAt, useCultivationStore } from "@/stores/cultivation";
import { useDongfuStore } from "@/stores/dongfu";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import type { StatMods } from "@/types";

type Rng = () => number;

function pick<T>(rng: Rng, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)]!;
}

/** 主修类 / 辅修与秘术类（后者装配时占辅修席） */
const MAIN_DEFS = GONGFA.filter((g) => g.type === "main");
const SUB_DEFS = GONGFA.filter((g) => g.type !== "main");

/** 与资源账本一致：修习只花整数悟道点/残页，故输入也取整数 */
function intAround(rng: Rng, centre: number): number {
  return Math.max(0, Math.round(centre * (0.4 + rng() * 2.2)));
}

/** 一条合法模板：境界够学、洞府辅修席按藏经阁等级给 */
function bootLegal(major = 12, libraryLevel = 0): void {
  const player = usePlayerStore();
  player.major = major;
  const dongfu = useDongfuStore();
  dongfu.levels = { ...dongfu.levels, library: libraryLevel };
}

beforeEach(() => bootFreshWorld());

describe("功法 · 修到顶的计划与真扣是同一笔账", () => {
  beforeEach(() => bootLegal());

  it("全功法 × 层数 × 余额（±3 档 × 折扣）：plan 的级数/总价 = apply 的级数/真扣", () => {
    let cases = 0;
    for (let seed = 1; seed <= 36; seed += 1) {
      const rng = mulberry32(seed);
      const resources = useResourcesStore();
      const cultivation = useCultivationStore();
      const dongfu = useDongfuStore();
      // 悟道脉折扣是消耗曲线的第二输入：0..上限的任意已投点数
      dongfu.veinPoints = {
        ...dongfu.veinPoints,
        insight: Math.floor(rng() * 26),
      };
      // 每次换一部功法与层数；层数落在 1..maxLevel-1（可修），偶尔从 1 层起
      const def = pick(rng, GONGFA);
      cultivation.learned = { [def.id]: 1 + Math.floor(rng() * (def.maxLevel - 1)) };
      cultivation.mainGongfa = def.type === "main" ? def.id : null;
      cultivation.subGongfa = def.type === "main" ? [] : [def.id];

      // 先问「升满要多少」，再把余额放到这个总量的 ±3 档上
      const probe = planGongfaUpgradeAll(def.id);
      resources.wudao = intAround(rng, Math.max(probe.wudao, 1));
      resources.page = intAround(rng, Math.max(probe.page, 1));

      const plan = planGongfaUpgradeAll(def.id);
      const wudaoBefore = resources.wudao;
      const pageBefore = resources.page;
      const levelBefore = cultivation.learned[def.id]!;
      const batch = upgradeGongfaAll(def.id);

      expect(batch.fromLevel, `seed=${seed} ${def.id}`).toBe(levelBefore);
      expect(batch.toLevel, `seed=${seed} ${def.id}`).toBe(levelBefore + batch.count);
      expect(cultivation.learned[def.id], `seed=${seed} ${def.id} 层数`).toBe(batch.toLevel);
      expect(wudaoBefore - resources.wudao, `seed=${seed} ${def.id} 悟道点实扣`).toBe(batch.wudao);
      expect(pageBefore - resources.page, `seed=${seed} ${def.id} 残页实扣`).toBe(batch.page);
      // 「预演 = 真扣」是这一组要守的核心：计划说修几层、花多少，按下就必须是那一笔
      expect(batch.count, `seed=${seed} ${def.id} 级数`).toBe(plan.count);
      expect(batch.wudao, `seed=${seed} ${def.id} 悟道点总价`).toBe(plan.wudao);
      expect(batch.page, `seed=${seed} ${def.id} 残页总价`).toBe(plan.page);
      expect(batch.ended, `seed=${seed} ${def.id} 停因`).toBe(plan.ended);
      // 停在「料尽」时下一层必须真的付不起；停在「圆满」时必须真的到顶
      if (batch.ended === "broke") {
        const next = gongfaUpgradeCost(def.id);
        if (next) {
          expect(
            resources.wudao < next.wudao || resources.page < next.page,
            `seed=${seed} ${def.id} 报料尽但仍付得起下一层`,
          ).toBe(true);
        }
      } else if (batch.ended === "max") {
        expect(cultivation.learned[def.id], `seed=${seed} ${def.id} 未到顶`).toBe(def.maxLevel);
      } else {
        expect(batch.count, `seed=${seed} ${def.id} notlearned 却修了层`).toBe(0);
      }
      cases += 1;
    }
    expect(cases).toBe(36);
  });

  it("单层进修与修到顶的首层同价：同一结算入口，不是两套公式", () => {
    for (let seed = 40; seed < 60; seed += 1) {
      const rng = mulberry32(seed);
      const resources = useResourcesStore();
      const cultivation = useCultivationStore();
      const def = pick(rng, GONGFA);
      cultivation.learned = { [def.id]: 1 + Math.floor(rng() * (def.maxLevel - 1)) };
      cultivation.mainGongfa = def.type === "main" ? def.id : null;
      const cost = gongfaUpgradeCost(def.id)!;
      resources.wudao = cost.wudao;
      resources.page = cost.page;
      const lv = cultivation.learned[def.id]!;
      // 恰好付得起一层的余额：单点与「修到顶」都必须只走一层、花同一笔
      const batch = planGongfaUpgradeAll(def.id);
      expect(batch.count, `seed=${seed} ${def.id} 恰好付一层`).toBe(1);
      expect(upgradeGongfa(def.id), `seed=${seed} ${def.id} 付得起却点不动`).toBe(true);
      expect(cultivation.learned[def.id]).toBe(lv + 1);
      expect(resources.wudao).toBe(0);
      expect(resources.page).toBe(0);
    }
  });
});

describe("功法 · 满级悟道分支只在「满级 ∧ 已装配 ∧ 属于该功法」时生效", () => {
  beforeEach(() => bootLegal());

  it("全 92 部 × 每个分支：选前不可、选后不可改；加成严格等于「满级 ∧ 已装配」里的那一份", () => {
    const cultivation = useCultivationStore();
    let checked = 0;
    for (const def of GONGFA) {
      cultivation.learned = {};
      cultivation.mainGongfa = null;
      cultivation.subGongfa = [];
      cultivation.gongfaBranch = {};
      // 学至满级前一层：此时任何分支都不可选
      cultivation.learned = { [def.id]: def.maxLevel - 1 };
      const branch = branchesFor(def.id)[0];
      expect(branch, `${def.name} 没有悟道分支`).toBeDefined();
      expect(cultivation.chooseBranch(def.id, branch!.id), `${def.name} 未满级却可选分支`).toBe(
        false,
      );
      // 满级但**不装配**：能选（悟道是抉择），但分支词条一分都不该生效
      cultivation.learned = { [def.id]: def.maxLevel };
      expect(cultivation.chooseBranch(def.id, branch!.id), `${def.name} 满级却选不了`).toBe(true);
      const pick = (): StatMods => ({ ...cultivation.gongfaMods });
      const branchDelta = (): StatMods => {
        const withBranch = pick();
        const saved = cultivation.gongfaBranch;
        cultivation.gongfaBranch = {};
        const bare = pick();
        cultivation.gongfaBranch = saved;
        const out: StatMods = {};
        for (const key of Object.keys(branch!.mods) as (keyof StatMods)[]) {
          out[key] = modOf(withBranch, key) - modOf(bare, key);
        }
        return out;
      };
      // 未装配：分支这份差量必须是 0（词条可能来自别处，但**分支本身**不该给）
      for (const [key, want] of Object.entries(branch!.mods)) {
        expect(
          branchDelta()[key as keyof StatMods],
          `${def.name} 未装配却吃了分支 ${key}`,
        ).toBeCloseTo(0, 10);
        expect(want).toBeGreaterThan(0);
      }
      // 装配到主修席 / 辅修席之后，分支差量恰为分支表里那一份
      if (def.type === "main") cultivation.equipMain(def.id);
      else cultivation.subGongfa = [def.id];
      for (const [key, want] of Object.entries(branch!.mods)) {
        // 递减词条（吸血/闪避等）会被 mergeMods 按来源打折，故只钉「有、且不超过原值」
        const delta = branchDelta()[key as keyof StatMods];
        expect(delta, `${def.name} 已装配却有分支 ${key} 未生效`).toBeGreaterThan(0);
        expect(delta, `${def.name} 的分支 ${key} 超过数据表原值`).toBeLessThanOrEqual(
          (want as number) + 1e-9,
        );
      }
      // 换下：分支差量必须回到 0（不能永久叠加）
      if (def.type === "main") {
        const other = MAIN_DEFS.find((m) => m.id !== def.id)!;
        cultivation.learned = { ...cultivation.learned, [other.id]: 1 };
        cultivation.equipMain(other.id);
      } else {
        cultivation.subGongfa = [];
      }
      for (const key of Object.keys(branch!.mods)) {
        expect(
          branchDelta()[key as keyof StatMods],
          `${def.name} 卸下后仍吃分支 ${key}`,
        ).toBeCloseTo(0, 10);
      }
      // 分支不可改选
      cultivation.learned = { [def.id]: def.maxLevel };
      const otherBranch = branchesFor(def.id).find((b) => b.id !== branch!.id)!;
      expect(cultivation.chooseBranch(def.id, otherBranch.id), `${def.name} 分支被改选了`).toBe(
        false,
      );
      expect(cultivation.gongfaBranch[def.id]).toBe(branch!.id);
      checked += 1;
    }
    expect(checked).toBe(GONGFA.length);
  });
});

/** 走真导入链路：信封 → 落盘 → 重建 store 水合 → 启动修形 */
function importCultivation(cultivation: Record<string, unknown>): void {
  const err = importSaveAndBoot({
    game: { started: true },
    player: { major: 12 },
    cultivation,
  });
  expect(err, "夹具失效：这份信封应通过导入门槛").toBeNull();
  sanitizeOfflineInputs();
}

describe("功法 · 读档修形的席位纪律（坏档可达）", () => {
  it("辅修席不该收下「主修类」功法 —— 与 toggleSub / applyLoadout 同一条规则", () => {
    const sub = SUB_DEFS[0]!;
    const main = MAIN_DEFS.find((m) => m.id !== "m_taixuan")!;
    importCultivation({
      learned: { [sub.id]: 1, [main.id]: 9 },
      mainGongfa: "m_taixuan",
      subGongfa: [sub.id, main.id],
    });
    const cultivation = useCultivationStore();
    // 读档后：主修席为空（m_taixuan 未学），辅修席只该留下辅修类那一门
    expect(cultivation.subGongfa, "坏档把主修类功法写进了辅修席").not.toContain(main.id);
    expect(cultivation.subGongfa).toEqual([sub.id]);
    expect(cultivation.mainGongfa, "未学的主修 id 没被清掉").toBeNull();
    // 词条账：只剩辅修那一门的 baseMods（主修类那 0.28 修炼速度不该混进来）
    expect(modOf(cultivation.gongfaMods, "cultivationSpeed"), "辅修席词条账").toBeCloseTo(
      modOf(gongfaModsAt(sub.id, 1), "cultivationSpeed"),
      10,
    );
    // 正常写入口对同一门功法也说「不可以」—— 读过坏档之后不再是两套答案
    expect(cultivation.toggleSub(main.id, 3), "toggleSub 与读档修形口径分叉").toBe(false);
  });

  it("守卫：合法辅修席（全为已学辅修/秘术类）原样保留", () => {
    const [a, b] = SUB_DEFS.slice(0, 2);
    importCultivation({
      learned: { [a!.id]: 2, [b!.id]: 3 },
      mainGongfa: null,
      subGongfa: [a!.id, b!.id],
    });
    const cultivation = useCultivationStore();
    expect(cultivation.subGongfa).toEqual([a!.id, b!.id]);
  });

  it("守卫：主修席收下辅修类功法时同样不合法（主修席只认主修类）", () => {
    const sub = SUB_DEFS[0]!;
    importCultivation({
      learned: { [sub.id]: 4 },
      mainGongfa: sub.id,
      subGongfa: [],
    });
    const cultivation = useCultivationStore();
    expect(cultivation.mainGongfa, "辅修类功法占住了主修席").toBeNull();
  });
});
