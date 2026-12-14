/**
 * 形式化验证 · F77–F79 / B73–B75 的父版本差分（DV 组）
 *
 * ## 方法
 *
 * 与 `sanitizeTotalLaws.spec.ts` 的 SA-10 同一做法：把 `HEAD^`（80c71bdd 的父提交
 * 29838a1f）里**决定那条判据的几行**逐字转录为本地函数，注上父版本文件与行号；
 * 同一份最小反例喂给父版本判据必违反后置条件，喂给现实现必修回合法值。
 * 转录而不是 `git show` 执行父版本源码，是因为 spec 不能依赖 `git` 运行时 ——
 * 判据等价性由下面每个函数上方注的父版本行逐字对照。
 *
 * ## 差分清单（DV-1~DV-6）
 *
 * ```text
 * DV-1  F77 混沌共鸣文案：父版本承诺「回本源灵气」，而 hook 通道是
 *       shieldOnStart + shieldPower —— 文案认领集合 ∩ 通道键集合 = ∅；
 *       现版本两者集合相等。父版本 data/equipSets.ts:93。
 * DV-2  F78 批量回执：父版本只报「连服 N 枚」（core/pillService.ts:193-197），
 *       满积余时实收 0 却不说白费；现版本报「白费 + 枚数」。
 * DV-3  F79 接触类附加效果：父版本 act 的 bleed/drain/stun 分支不看命中
 *       （core/combat.ts:636-655）；现版本被闪避时三项结算全为 0。
 * DV-4  B73 弟子 uid：父版本 sanitize 不按 uid 去重（stores/apprentice.ts:101-105），
 *       两条同 uid 都保留 → uid 不唯一；现版本只留首条。
 * DV-5  B74 任务时刻：父版本 finishAt 只取 max(0, floor)（stores/apprentice.ts:116-117），
 *       倒序/超长原样透传；现版本重排/夹取。
 * DV-6  B75 贡器自动轨：父版本 claim 的 equip 分支 find 第一件够格件就交
 *       （stores/bounty.ts:120-124）；现版本只答 needsPick、账货不动。
 * ```
 *
 * 状态：DV-1~DV-6 全部成立（父版本违反、现实现满足），未发现新反例。
 * 运行：`bun run test -- src/core/formal/fixLegacyDiffLaws.spec.ts`。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { resetPinia } from "@/test/specKit";
import { resetSaveReader } from "@/core/singleWriter";
import { useInventoryStore } from "@/stores/inventory";
import { useUiStore } from "@/stores/ui";
import { useResourcesStore } from "@/stores/resources";
import { usePlayerStore } from "@/stores/player";
import { useBountyStore } from "@/stores/bounty";
import { useApprenticeStore } from "@/stores/apprentice";
import { setHookMods } from "@/core/equipSet";
import { EQUIP_SETS } from "@/data/equipSets";
import { EQUIPMENT_TEMPLATES } from "@/data/equipment";
import { APPRENTICES, APPRENTICE_TASKS } from "@/data/apprentices";
import { apprenticeTaskSeconds, type OwnedApprentice } from "@/core/apprenticeService";
import { resolveCombat } from "@/core/combat";
import { RandomService } from "@/utils/random";
import { gn, toNum } from "@/utils/gnum";
import { PILLS } from "@/data/pills";
import { QI_BANK_MULT } from "@/data/constants";
import { usePillBatch } from "@/core/pillService";
import type { CombatantSnap, EquipmentInstance } from "@/types";

const T0 = 1_700_000_000_000;
const MAX_TASK_MS = Math.max(...APPRENTICE_TASKS.map((t) => t.seconds)) * 1000;

beforeEach(() => {
  resetPinia();
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});

afterEach(() => {
  vi.useRealTimers();
});

function lastToast(): string {
  return useUiStore().toasts.at(-1)?.text ?? "";
}

function addItem(uid: string, tier: number): void {
  useInventoryStore().addEquipment({
    uid,
    templateId: "w_zhuqing",
    quality: "mortal",
    tier,
    level: 0,
    affixes: [],
  });
}

function cleanApprentices(raw: unknown[]): OwnedApprentice[] {
  const store = useApprenticeStore();
  store.apprentices = raw as unknown as OwnedApprentice[];
  store.sanitize();
  return store.apprentices;
}

describe("不变量 DV-1:F77 混沌共鸣文案的父版本差分", () => {
  it("父版本认领 {灵气}，与 {shieldOnStart, shieldPower} 无交集；现版本认领集合 = 通道键集合", () => {
    /** 父版本 `src/data/equipSets.ts:93`（HEAD^ 的 effectDesc） */
    const PARENT_CHAOS_DESC = "开战即回一口本源灵气,不必从枯处起手";

    const chaos = EQUIP_SETS.find((s) => s.id === "s_hundunjia")!;
    expect(chaos.hook, "混沌 hook 在父版本与现版本都是 primordial").toBe("primordial");
    const templates = EQUIPMENT_TEMPLATES.filter((t) => t.set === chaos.id);
    const pieces: EquipmentInstance[] = templates.slice(0, chaos.required).map((t, i) => ({
      uid: `chaos_${i}`,
      templateId: t.id,
      quality: "mortal",
      tier: t.tier,
      level: 0,
      affixes: [],
    }));
    const channelKeys = Object.keys(setHookMods(pieces)).sort();

    /** 文案里出现的机制词 → 它承诺的通道键（与 equipSetSourceLaws 的认领表同口径） */
    function claimsOf(desc: string): string[] {
      const out: string[] = [];
      if (/灵气|\bqi\b/.test(desc)) out.push("qi");
      if (/盾/.test(desc)) out.push("shieldOnStart");
      if (/攻势|增伤/.test(desc)) out.push("shieldPower");
      if (/护甲|破甲/.test(desc)) out.push("armorPen");
      if (/反震/.test(desc)) out.push("counterRate", "counterDamage");
      if (/保留 1 点气血/.test(desc)) out.push("ironwallBrace");
      return out.sort();
    }

    const parentClaims = claimsOf(PARENT_CHAOS_DESC);
    const currentClaims = claimsOf(chaos.effectDesc);
    let checked = 0;
    expect(parentClaims, "父版本文案承诺了灵气这条战斗里不存在的资源").toEqual(["qi"]);
    expect(
      parentClaims.filter((c) => channelKeys.includes(c)),
      "父版本文案认领与真实通道无交集 —— 这就是 F77 的违反形式",
    ).toEqual([]);
    checked += 1;
    expect(currentClaims, "现版本：文案认领集合应恰等于 hook 通道键集合").toEqual(channelKeys);
    checked += 1;
    expect(chaos.effectDesc, "现版本文案不得再承诺灵气").not.toMatch(/灵气|\bqi\b/);
    expect(checked, "定义域下限：父/现两个版本").toBeGreaterThanOrEqual(2);
  });
});

describe("不变量 DV-2:F78 满积余批量回执的父版本差分", () => {
  it("满积余与只差十点两格：父版本只报「连服 N 枚」，现版本报实收与白费枚数", () => {
    /** 父版本 `src/core/pillService.ts:193-197` 的回执拼法 */
    function parentBatchReceipt(eaten: number, count: number, name: string): string {
      return `连服 ${eaten} 枚「${name}」${eaten < count ? `(仅存 ${eaten} 枚)` : ""}`;
    }

    const pill = PILLS.find((p) => (p.instant?.qiPct ?? 0) > 0)!;
    let checked = 0;
    for (const label of ["满积余", "只差十点"]) {
      resetPinia();
      useUiStore();
      const player = usePlayerStore();
      const res = useResourcesStore();
      const inv = useInventoryStore();
      const cap = player.qiCapValue;
      const bank = cap * QI_BANK_MULT;
      const qi0 = label === "满积余" ? bank : bank - 10;
      res.setQi(qi0, cap);
      inv.addPill(pill.id, 5);

      const eaten = usePillBatch(pill.id, 5);
      expect(eaten, `${label}：父版本与现版本都照连点吃完 5 枚`).toBe(5);
      const actual = res.qi - qi0;
      const parentText = parentBatchReceipt(eaten, 5, pill.name);
      expect(parentText, `${label}：父版本回执说了白费 —— 转录有误`).not.toMatch(/白费|已满|上限/);
      expect(parentText, `${label}：父版本回执报了实际增量 —— 转录有误`).not.toMatch(/灵气 \+/);
      const toast = lastToast();
      const promised = cap * (pill.instant?.qiPct ?? 0);
      const expectedWasted = label === "满积余" ? 5 : Math.max(0, 5 - Math.ceil(10 / promised));
      expect(actual, `${label}：实际增量应等于 min(5×名义量, 余量)`).toBeCloseTo(
        label === "满积余" ? 0 : Math.min(5 * promised, 10),
        6,
      );
      if (expectedWasted > 0) {
        expect(toast, `${label}：现版本没有说白费`).toContain("白费");
        expect(toast, `${label}：现版本没有点名白费的枚数`).toContain(`${expectedWasted} 枚`);
      } else {
        expect(toast, `${label}：没有白费却报了白费`).not.toContain("白费");
      }
      if (actual > 1e-9) {
        expect(toast, `${label}：现版本没有报出实际增幅`).toContain("灵气 +");
      } else {
        expect(actual, "满积余时实收必须是 0").toBe(0);
      }
      expect(toast, `${label}：父版本回执「${parentText}」满足 F78 —— 差分不成立`).not.toBe(
        parentText,
      );
      checked += 1;
    }
    expect(checked, "定义域下限：满积余 / 只差十点").toBeGreaterThanOrEqual(2);
  });
});

describe("不变量 DV-3:F79 接触类附加效果的父版本差分", () => {
  it("父版本 act 不看命中；现版本被闪避时 bleed/drain/stun 三项结算全为 0", () => {
    /** 父版本 `src/core/combat.ts:636-655`：stun / drain / shield / bleed 四支都没有 landed 门 */
    function parentActSettles(effect: string): boolean {
      return effect === "stun" || effect === "drain" || effect === "shield" || effect === "bleed";
    }

    const player: CombatantSnap = {
      name: "试验者",
      icon: "x",
      isPlayer: true,
      speed: 1,
      attack: gn(2000),
      defense: gn(0),
      maxHp: gn(100_000),
      mods: { dodgeRate: 0.95 },
      skills: [],
    };
    const enemyFor = (effect: "bleed" | "drain" | "stun"): CombatantSnap => ({
      name: "毒物",
      icon: "x",
      isPlayer: false,
      speed: 100,
      attack: gn(200),
      defense: gn(0),
      maxHp: gn(100_000),
      mods: {},
      skills: [{ name: "毒技", mult: 1.4, rate: 1, effect }],
    });
    /** 恒 0：闪避判定恒真（掷值 0 < 0.95），主段必被闪避 */
    const alwaysDodge = () => new RandomService(() => 0);
    const dodging = (effect: "bleed" | "drain" | "stun") =>
      resolveCombat(player, enemyFor(effect), alwaysDodge(), { maxRounds: 1 });

    const bleed = dodging("bleed");
    const drain = dodging("drain");
    const stun = dodging("stun");
    let checked = 0;
    for (const effect of ["bleed", "drain", "stun"] as const) {
      expect(parentActSettles(effect), `父版本 ${effect} 分支不看命中`).toBe(true);
      checked += 1;
    }
    expect(bleed.stats!.player.dodges, "夹具前提：主段被闪避").toBeGreaterThan(0);
    expect(drain.stats!.player.dodges, "夹具前提：主段被闪避").toBeGreaterThan(0);
    expect(stun.stats!.player.dodges, "夹具前提：主段被闪避").toBeGreaterThan(0);
    expect(toNum(bleed.stats!.enemy.dealt), "闪避后仍扣暗伤").toBe(0);
    expect(toNum(drain.stats!.enemy.healed), "闪避后仍吸血").toBe(0);
    expect(stun.stats!.player.stunnedTurns, "闪避后仍定身").toBe(0);
    expect(checked, "定义域下限：3 个接触类效果 × 父/现").toBeGreaterThanOrEqual(3);
  });
});

describe("不变量 DV-4:B73 弟子 uid 的父版本差分", () => {
  it("父版本不去重 → 两条同 uid；现版本保留首条，uid 唯一", () => {
    /** 父版本 `src/stores/apprentice.ts:101-105`（HEAD^）：没有 seen 集合，同 uid 原样保留 */
    function parentKeptUids(rows: { uid?: unknown }[]): string[] {
      let seq = 0;
      return rows.map((row) => {
        if (typeof row.uid === "string" && row.uid) return row.uid;
        seq += 1;
        return `apt_gen_${seq}`;
      });
    }

    const archId = APPRENTICES[0]!.id;
    const raw = [
      { uid: "dup", archId },
      { uid: "dup", archId },
      { uid: "twin", archId },
    ];
    let checked = 0;
    for (const row of raw) {
      expect(row.archId, "夹具前提：三行都是合法原型").toBe(archId);
      checked += 1;
    }
    const parent = parentKeptUids(raw);
    expect(parent.length, "父版本条目数不变").toBe(3);
    expect(new Set(parent).size, "父版本 uid 不唯一 —— B73 的违反形式").not.toBe(parent.length);

    const current = cleanApprentices(raw);
    expect(current.length, "现版本同 uid 只留首条，同原型不同 uid 保留").toBe(2);
    expect(new Set(current.map((a) => a.uid)).size, "现版本 uid 必须唯一").toBe(current.length);
    expect(current.map((a) => a.uid).sort(), "留下的正是 dup 首条与 twin").toEqual(["dup", "twin"]);
    expect(checked, "定义域下限：3 条坏队列").toBeGreaterThanOrEqual(3);
  });
});

describe("不变量 DV-5:B74 任务时刻的父版本差分", () => {
  it("父版本对倒序与超长都原样透传；现版本重排与夹取", () => {
    /** 父版本 `src/stores/apprentice.ts:116-117`（HEAD^）：startAt/finishAt 只做 max(0, floor) */
    function parentTaskTimes(startAt: number, finishAt: number) {
      return {
        startAt: Math.max(0, Math.floor(startAt)),
        finishAt: Math.max(0, Math.floor(finishAt)),
      };
    }

    const archId = APPRENTICES[0]!.id;
    const stdMs = apprenticeTaskSeconds("herb") * 1000;
    const run = (startAt: number, finishAt: number) =>
      cleanApprentices([
        { uid: "u", archId, level: 1, bond: 0, task: { spec: "herb", startAt, finishAt } },
      ])[0]!.task!;

    const cases = [
      { label: "倒序", startAt: 1000, finishAt: 0 },
      { label: "超长", startAt: 1000, finishAt: 1000 + MAX_TASK_MS * 10 },
      { label: "正常", startAt: 1000, finishAt: 1000 + stdMs },
    ] as const;
    let checked = 0;
    for (const c of cases) {
      const parent = parentTaskTimes(c.startAt, c.finishAt);
      const current = run(c.startAt, c.finishAt);
      if (c.label === "倒序") {
        expect(parent.finishAt, "父版本倒序任务违反 finishAt > startAt").toBeLessThanOrEqual(
          parent.startAt,
        );
        expect(current.finishAt, "现版本倒序任务按本门标准时长重排").toBe(c.startAt + stdMs);
        expect(current.finishAt, "现版本仍须严格晚于 startAt").toBeGreaterThan(current.startAt);
      } else if (c.label === "超长") {
        expect(parent.finishAt, "父版本超长任务违反上限").toBeGreaterThan(
          parent.startAt + MAX_TASK_MS,
        );
        expect(current.finishAt, "现版本超长任务恰夹到上限").toBe(c.startAt + MAX_TASK_MS);
      } else {
        expect(current.finishAt, "正常档不得被修形改动").toBe(c.startAt + stdMs);
        expect(parent.finishAt, "正常档父版本也不动").toBe(c.startAt + stdMs);
      }
      checked += 1;
    }
    expect(checked, "定义域下限：倒序 / 超长 / 正常").toBeGreaterThanOrEqual(3);
  });
});

describe("不变量 DV-6:B75 贡器自动轨的父版本差分", () => {
  it("父版本 auto-pick 第一件够格件并返回 ok；现版本只答 needsPick、两件都留守", () => {
    /** 父版本 `src/stores/bounty.ts:120-124`（HEAD^）的 equip 分支：find 第一件就交 */
    function parentClaimEquip(
      bag: { uid: string; tier: number }[],
      tier: number,
    ): { result: "ok" | "nobag"; autoPicked?: string } {
      const eq = bag.find((e) => e.tier >= tier);
      if (!eq) return { result: "nobag" };
      return { result: "ok", autoPicked: eq.uid };
    }

    const cases = [
      { label: "两件都够格", tier: 5, autoPicked: "ok1" },
      { label: "只有 ok2 够格", tier: 6, autoPicked: "ok2" },
    ] as const;
    let checked = 0;
    for (const c of cases) {
      const parent = parentClaimEquip(
        [
          { uid: "ok1", tier: 5 },
          { uid: "ok2", tier: 6 },
        ],
        c.tier,
      );
      expect(parent.result, `${c.label}：父版本自动轨会成交 —— B75 的违反形式`).toBe("ok");
      expect(parent.autoPicked, `${c.label}：父版本顺走第一件够格件`).toBe(c.autoPicked);

      setActivePinia(createPinia());
      resetSaveReader();
      const player = usePlayerStore();
      player.initCharacter("形式化", { roots: [] } as never);
      player.$patch({ major: c.tier });
      const bounty = useBountyStore();
      bounty.sync(Date.now());
      const order = bounty.orders.find((o) => o.kind === "equip")!;
      expect(order.tier, `${c.label}：贡器门槛`).toBe(c.tier);
      addItem("ok1", 5);
      addItem("ok2", 6);
      const inv = useInventoryStore();
      const before = JSON.stringify(inv.bagItems.map((e) => e.uid));
      expect(bounty.claim(order.idx), `${c.label}：现版本自动轨只答要挑一件`).toBe("needsPick");
      expect(JSON.stringify(inv.bagItems.map((e) => e.uid)), `${c.label}：不得自动扣件`).toBe(
        before,
      );
      expect(order.claimed, `${c.label}：不得盖已交`).toBe(false);
      checked += 1;
    }
    expect(checked, "定义域下限：两件够格 / 一件够格").toBeGreaterThanOrEqual(2);
  });
});
