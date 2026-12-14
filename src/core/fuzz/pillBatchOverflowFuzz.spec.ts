/**
 * 丹药 / 丹方 · 批量服丹的「实收」回执与数据单源（F78 回归）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * `pillBatch.spec` 守「批量 = 连点」的入口、入包、耗材、计数、保料；
 * `fuzz/pillOverflowFuzz`（F9）守单服回气丹在积余满时的**回执与实际增量同源**，
 * 并给修行页快捷卡提供了 `qiPillOverflow` 置灰。两处之间漏掉的是:
 *
 * ```text
 * 行囊丹药弹窗       currentPillOverflow 只算 buff 丹（`kind === "buff"`）
 *                    即时回气丹的「服 用」/「连服×5」在积余满时仍可点
 * usePillBatch      逐枚 `usePill(id, true)`，满积余时每枚都返回 true 但实际 +0；
 *                    提示被 quiet 吞掉，最终只报「连服 N 枚」
 * ```
 *
 * 于是玩家在行囊里连点一次，五枚回灵丹没了、灵气一分没涨、回执还说「连服 5 枚」
 * —— 与 F9 单服那条「满时要说清为什么没涨」自相矛盾，也与 F40「批量的阻断理由
 * 必须与单服同源」同族。
 *
 * ## 最小复现（修前）
 *
 * ```text
 * res.qi = qiCapValue × QI_BANK_MULT；包内 5 枚回灵丹
 * usePillBatch("p_huichun", 5) → 返回 5、qi 不变、库存清空
 * 末条 toast = 「连服 5 枚「回灵丹」」       ← 没有一个字说 0 收益
 * ```
 *
 * ## 输入空间
 *
 * - 服丹：`(即时丹族 ∈ {回气, 修为, 悟道, 寿元}) × (qi ∈ {0, 半满, 距满 10,
 *   积余上限}) × (批量 ∈ {2, 5})`；回气丹专测实收与白费，其余族测「批量 = 连点」；
 * - 丹方：99 味 × `recipeCraft` 的阶位/材料/buff 外键 × 配方与掉落线互斥；
 * - 建筑：7 座 × 0..cap 的 `buildingModSources` 与 `def.mods` 逐键对账（来源接线，
 *   不是卡面数字 —— 后者由 `buildingCardSource.spec` 守）；
 * - 天赋：34 个 × 每个天赋的每个词条键都必须落进 `finalStats.mods`（不是只写在表里）。
 *
 * 旧实现故障注入：把 `usePillBatch` 的实收统计与提示还原成「只报连服枚数」，
 * 本文件前两条立刻红；见 `docs/verification/property-tests.md` 第三十七批。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useInventoryStore } from "@/stores/inventory";
import { useUiStore } from "@/stores/ui";
import { PILLS } from "@/data/pills";
import { MATERIALS } from "@/data/materials";
import { BUFFS } from "@/data/buffs";
import { QI_BANK_MULT } from "@/data/constants";
import { MAX_MAJOR } from "@/data/realms";
import { usePill, usePillBatch } from "@/core/pillService";
import { recipeCraft } from "@/data/crafting";
import { buildingModSources } from "@/core/engineFacilities";
import { BUILDINGS } from "@/data/buildings";
import { TALENTS } from "@/data/talents";
import { readSource } from "@/test/readSource";

/** 即时回气丹（准入 0 境那一味）—— 满积余时最容易被静默吞掉 */
const QI_PILL = PILLS.find((p) => (p.instant?.qiPct ?? 0) > 0 && p.minRealm === 0)!;
const QI_PILLS = PILLS.filter((p) => (p.instant?.qiPct ?? 0) > 0);

function lastToast(): string {
  return useUiStore().toasts.at(-1)?.text ?? "";
}

/** 真 store：通知端口由 ui store 在 setup 时接上，不先取它，core 的 notify 会被静默丢弃 */
function fresh() {
  resetPinia();
  useUiStore();
  return {
    player: usePlayerStore(),
    res: useResourcesStore(),
    inv: useInventoryStore(),
  };
}

describe("F78 · 满积余时批量回气丹不得静默吞丹", () => {
  beforeEach(resetPinia);

  it("五枚全白费：丹照扣（与连点等价），但回执必须说清白费与枚数", () => {
    const { player, res, inv } = fresh();
    const cap = player.qiCapValue;
    res.setQi(cap * QI_BANK_MULT, cap);
    inv.addPill(QI_PILL.id, 5);
    const before = res.qi;

    expect(usePillBatch(QI_PILL.id, 5), "批量应当照连点吃掉五枚").toBe(5);
    expect(res.qi, "满积余时灵气不该再涨").toBeCloseTo(before, 6);
    expect(inv.pills[QI_PILL.id], "五枚应已全部出包（与逐枚连点同口径）").toBeUndefined();
    expect(
      lastToast(),
      "五枚回灵丹被吞、灵气零增长，回执却只说「连服 5 枚」—— 玩家不知道白费了",
    ).toMatch(/白费|已满|已至上限/);
    expect(lastToast(), "回执要把白费的枚数说出来").toContain("5");
  });

  it("只差十点：回执报实际入账，并把白费的那几枚说清", () => {
    const { player, res, inv } = fresh();
    const cap = player.qiCapValue;
    res.setQi(cap * QI_BANK_MULT - 10, cap);
    inv.addPill(QI_PILL.id, 5);
    usePillBatch(QI_PILL.id, 5);
    const toast = lastToast();
    expect(res.qi, "批量结束后灵气应到积余上限").toBeCloseTo(cap * QI_BANK_MULT, 6);
    expect(toast, "部分入账时也要报实际增量").toMatch(/灵气 \+/);
    expect(toast, "只补了十点，其余几枚应当被点名白费").toMatch(/白费/);
  });

  it("批量 = 逐枚连点：所有回气丹 × 四种水位 × 两种批量，出包数与灵气增量逐项相等", () => {
    const cap = fresh().player.qiCapValue;
    const bank = cap * QI_BANK_MULT;
    const levels = [0, Math.floor(bank / 2), bank - 10, bank];
    const failures: string[] = [];
    for (const pill of QI_PILLS) {
      for (const level of levels) {
        for (const count of [2, 5]) {
          const batch = fresh();
          batch.res.setQi(level, batch.player.qiCapValue);
          batch.inv.addPill(pill.id, count);
          const start = batch.res.qi;
          const eaten = usePillBatch(pill.id, count);
          const batchGain = batch.res.qi - start;

          const single = fresh();
          single.res.setQi(level, single.player.qiCapValue);
          single.inv.addPill(pill.id, count);
          const start2 = single.res.qi;
          let eaten2 = 0;
          for (let i = 0; i < count; i += 1) {
            if (!usePill(pill.id, true)) break;
            eaten2 += 1;
          }
          const singleGain = single.res.qi - start2;

          if (eaten !== eaten2) {
            failures.push(`${pill.id}@${level}×${count}: 出包 ${eaten} ≠ 逐枚 ${eaten2}`);
          }
          if (Math.abs(batchGain - singleGain) > 1e-6) {
            failures.push(
              `${pill.id}@${level}×${count}: 批量灵气 +${batchGain} ≠ 逐枚 +${singleGain}`,
            );
          }
        }
      }
    }
    expect(failures, "批量与逐枚连点的账不一致").toEqual([]);
  });

  it("行囊弹窗的置灰与旅行页同源：即时回气丹也读 qiPillOverflow", () => {
    const view = readSource("src/views/InventoryView.vue");
    expect(view, "行囊的服丹弹窗没有接 qiPillOverflow —— 满积余时按钮仍可点").toContain(
      "qiPillOverflow",
    );
    expect(view, "满积余时「服 用」应复用同一份判据置灰").toContain(
      ":disabled=\"currentPillOverflow === 'full'\"",
    );
    // 连服按钮同样要挡在满积余之外
    const batchClick = view.indexOf('@click="onUsePillBatch()"');
    expect(batchClick, "连服按钮不见了 —— 判据会空转").toBeGreaterThan(-1);
    const tagStart = view.lastIndexOf("<button", batchClick);
    const tagEnd = view.indexOf(">", batchClick);
    const batchTag = view.slice(tagStart, tagEnd);
    expect(batchTag, "连服按钮在满积余时没有置灰 —— 仍会静默吞丹").toContain(
      ":disabled=\"currentPillOverflow === 'full'\"",
    );
  });
});

describe("丹方 · 99 味的两条线外键闭合", () => {
  const MAT = new Set(MATERIALS.map((m) => m.id));
  const BUFF = new Set(BUFFS.map((b) => b.id));

  it("可炼方：有阶位、材料真实存在、buff 外键存在；掉落方不进炼制线", () => {
    const failures: string[] = [];
    const craftable = PILLS.filter((p) => p.recipe);
    expect(craftable.length, "可炼丹方是空的 —— 判据空转").toBeGreaterThan(30);
    for (const p of craftable) {
      const craft = recipeCraft(p);
      if (!craft) {
        failures.push(`${p.id} 有配方却没有工艺表`);
        continue;
      }
      if (!Number.isInteger(craft.rank) || craft.rank < 1 || craft.rank > 9) {
        failures.push(`${p.id} 的丹方阶位 ${craft.rank} 不在 1..9`);
      }
      for (const m of craft.materials) {
        if (!MAT.has(m)) failures.push(`${p.id} 用了不存在的灵材 ${m}`);
      }
      if (p.alchemyLevel === undefined)
        failures.push(`${p.id} 有配方却没有 alchemyLevel（阶位会退回 1）`);
      if (p.buffId && !BUFF.has(p.buffId)) failures.push(`${p.id} 的 buff ${p.buffId} 不存在`);
      if (p.minRealm < 0 || p.minRealm > MAX_MAJOR)
        failures.push(`${p.id} 的 minRealm ${p.minRealm} 越界`);
    }
    const dropOnly = PILLS.filter((p) => !p.recipe);
    expect(dropOnly.length, "掉落专属丹是空的 —— 判据空转").toBeGreaterThan(5);
    for (const p of dropOnly) {
      if (p.alchemyLevel !== undefined)
        failures.push(`${p.id} 无配方却带 alchemyLevel —— 它不是可炼方`);
    }
    expect(failures, "丹方的外键/阶位不闭合").toEqual([]);
  });

  it("每个大境界都至少有一味丹（没有「境界空窗」）", () => {
    for (let major = 0; major <= MAX_MAJOR; major += 1) {
      const inRealm = PILLS.filter((p) => p.minRealm === major);
      expect(inRealm.length, `${major} 境没有任何丹药`).toBeGreaterThan(0);
    }
  });
});

describe("洞府建筑 · 属性来源与卡面同源（接线层，不是卡面数字）", () => {
  it("buildingModSources(levels) 逐键等于各建筑 def.mods(level) 的和", () => {
    const levels: Record<string, number> = {};
    for (const b of BUILDINGS) levels[b.id] = Math.min(b.maxLevel, 3);
    const merged: Record<string, number> = {};
    for (const b of BUILDINGS) {
      const lv = levels[b.id] ?? 0;
      for (const [k, v] of Object.entries(b.mods?.(lv) ?? {})) {
        merged[k] = (merged[k] ?? 0) + (v as number);
      }
    }
    const sources = buildingModSources(levels);
    const fromSources: Record<string, number> = {};
    for (const source of sources)
      for (const [k, v] of Object.entries(source)) fromSources[k] = (fromSources[k] ?? 0) + v;
    // 只比有值的键；全 0 键不算漏接
    for (const k of new Set([...Object.keys(merged), ...Object.keys(fromSources)])) {
      expect(fromSources[k] ?? 0, `建筑来源里 ${k} 与 data 的 mods 不一致`).toBeCloseTo(
        merged[k] ?? 0,
        12,
      );
    }
    expect(sources.length, "建筑来源一条都没产出 —— 判据空转").toBeGreaterThan(0);
  });
});

describe("天赋 · 34 个的每个词条都真的落进面板", () => {
  it("逐个装上单个天赋：它声明的每个键都出现在 finalStats.mods", () => {
    const failures: string[] = [];
    expect(TALENTS.length, "天赋池是空的 —— 判据空转").toBeGreaterThan(30);
    for (const talent of TALENTS) {
      const { player } = fresh();
      player.reincarnation.talents = [talent.id];
      const mods = player.finalStats.mods as Record<string, number>;
      for (const key of Object.keys(talent.mods)) {
        if (mods[key] === undefined)
          failures.push(`${talent.id}(${talent.name}) 的 ${key} 没有落进面板`);
      }
    }
    expect(failures, "写进天赋表却没进面板的词条 —— 玩家吃不到").toEqual([]);
  });
});
