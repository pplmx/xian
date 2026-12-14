/**
 * 批量服丹 · 「连服×N」的最终回执与真实入账同源（F78 属性化）
 *
 * ## 历史缺陷（commit 80c71bdd，第三十七批搜出）
 *
 * ```text
 * pillService.usePillBatch   逐枚 usePill(id,true)，满积余时每枚都成功但实际 +0
 *                            提示被 quiet 吞掉，最终只报「连服 5 枚」
 * InventoryView              currentPillOverflow 只算 buff 丹；即时回气丹
 *                            「服 用」/「连服×5」在满积余时仍可点
 * ```
 *
 * 玩家在行囊里连点一次，五枚回灵丹没了、灵气一分没涨、回执还说「连服 5 枚」。
 * 修复后 `usePillBatch` 逐枚记录「这一枚有没有真加进去」，回执报实际增量与白费枚数；
 * 行囊弹窗复用 `qiPillOverflow` 置灰。
 *
 * ## 旧实现红点
 *
 * - 第一组「满积余五枚尽数白费」：旧回执只有「连服 N 枚「丹名」」，没有「白费」，
 *   玩家不知道五枚回灵丹一颗灵气都没换到；
 * - 第二组「只差一点」：旧回执不报实际增量、也不点名白费的那几枚；
 * - 第三组「批量 = 逐枚连点」的守卫在旧实现上也会红（回执缺 `灵气 +`），
 *   它同时钉住出包枚数与灵气增量逐项相等。
 *
 * ## 输入空间
 *
 * - 回气丹：`PILLS` 里全部即时回气丹（按 `instant.qiPct > 0` 筛）；
 * - 水位：0、半满、距积余上限 `pct` 点、积余上限；
 * - 批量：2~7 枚（1 枚落单服路径，本组不取）。
 *
 * 固定种子由 `assertProperty` 从属性名派生；每次 `check` 重建一份 pinia，
 * 故收缩（枚数向 2、丹向第一味、余量向更小）不会串账。
 */
import { describe, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useInventoryStore } from "@/stores/inventory";
import { useUiStore } from "@/stores/ui";
import { PILLS } from "@/data/pills";
import { QI_BANK_MULT } from "@/data/constants";
import { usePill, usePillBatch } from "@/core/pillService";
import { formatNum } from "@/utils/format";
import { assertProperty, float, int } from "@/test/propertyHarness";

const QI_PILLS = PILLS.filter((p) => (p.instant?.qiPct ?? 0) > 0);

function lastToast(): string {
  return useUiStore().toasts.at(-1)?.text ?? "";
}

/** 真 store：通知端口由 ui store 在 setup 时接上，不先取它，core 的 notify 会被丢弃 */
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
  it("满积余连服尽数白费：丹照扣（与连点等价），回执必须说清白费与枚数", () => {
    expect(() =>
      assertProperty<{ pill: number; count: number }>({
        name: "满积余批量回气丹回执说清白费",
        runs: 20,
        gen: (rng) => ({
          pill: int(rng, 0, QI_PILLS.length - 1),
          count: int(rng, 2, 7),
        }),
        check: ({ pill, count }) => {
          const def = QI_PILLS[pill];
          if (!def) return "回气丹池是空的 —— 判据空转";
          const { player, res, inv } = fresh();
          const cap = player.qiCapValue;
          res.setQi(cap * QI_BANK_MULT, cap);
          inv.addPill(def.id, count);
          const before = res.qi;

          const eaten = usePillBatch(def.id, count);
          const toast = lastToast();
          if (eaten !== count) return `应吃掉 ${count} 枚，实际 ${eaten} 枚`;
          if (inv.pills[def.id] !== undefined) return `${count} 枚应全部出包，包里还剩`;
          if (Math.abs(res.qi - before) > 1e-6) return "满积余时灵气不该再涨";
          if (!toast.includes("白费")) {
            return `${count} 枚回灵丹被吞、灵气零增长，回执却只说「${toast}」—— 玩家不知道白费了`;
          }
          if (!toast.includes(String(count))) {
            return `回执没有点明白费的枚数（${count}）：「${toast}」`;
          }
          return null;
        },
        shrink: (input, stillFails) => {
          const out: { pill: number; count: number }[] = [];
          if (input.count > 2 && stillFails({ ...input, count: 2 })) {
            out.push({ ...input, count: 2 });
          }
          if (input.pill > 0 && stillFails({ ...input, pill: 0 })) {
            out.push({ ...input, pill: 0 });
          }
          return out;
        },
      }),
    ).not.toThrow();
  });

  it("只差一点：回执报实际入账，并把白费的那几枚说清", () => {
    expect(() =>
      assertProperty<{ pill: number; count: number; roomPct: number }>({
        name: "部分入账的批量回执报实际增量",
        runs: 20,
        gen: (rng) => ({
          pill: int(rng, 0, QI_PILLS.length - 1),
          count: int(rng, 2, 7),
          roomPct: float(rng, 0.05, 0.6),
        }),
        check: ({ pill, count, roomPct }) => {
          const def = QI_PILLS[pill];
          if (!def) return "回气丹池是空的 —— 判据空转";
          const { player, res, inv } = fresh();
          const cap = player.qiCapValue;
          const bank = cap * QI_BANK_MULT;
          const promised = cap * (def.instant?.qiPct ?? 0);
          const room = Math.max(1, Math.floor(promised * roomPct));
          if (!(promised > room)) return `夹具没造出「只差一点」的处境：room=${room}`;
          res.setQi(bank - room, cap);
          inv.addPill(def.id, count);
          const before = res.qi;
          const gained = bank - before;
          usePillBatch(def.id, count);
          const toast = lastToast();
          if (Math.abs(res.qi - bank) > 1e-6) {
            return `批量结束后灵气应到积余上限，实际 ${res.qi} / ${bank}`;
          }
          if (!toast.includes(`灵气 +${formatNum(gained)}`)) {
            return `回执没有报实际增量「灵气 +${formatNum(gained)}」：「${toast}」`;
          }
          if (!toast.includes("白费")) return `其余 ${count - 1} 枚白费没有被点名：「${toast}」`;
          if (!toast.includes(String(count - 1))) {
            return `回执要把白费枚数（${count - 1}）说出来：「${toast}」`;
          }
          return null;
        },
        shrink: (input, stillFails) => {
          const out: { pill: number; count: number; roomPct: number }[] = [];
          if (input.count > 2 && stillFails({ ...input, count: 2 })) {
            out.push({ ...input, count: 2 });
          }
          if (input.pill > 0 && stillFails({ ...input, pill: 0 })) {
            out.push({ ...input, pill: 0 });
          }
          const smaller = input.roomPct / 2;
          if (stillFails({ ...input, roomPct: smaller })) {
            out.push({ ...input, roomPct: smaller });
          }
          return out;
        },
      }),
    ).not.toThrow();
  });

  it("批量 = 逐枚连点：任意水位与枚数下，出包数与灵气增量逐项相等，回执与实收同源", () => {
    expect(() =>
      assertProperty<{ pill: number; count: number; levelPct: number }>({
        name: "批量回气丹与逐枚连点同账",
        runs: 24,
        gen: (rng) => ({
          pill: int(rng, 0, QI_PILLS.length - 1),
          count: int(rng, 2, 7),
          levelPct: float(rng, 0, 1),
        }),
        check: ({ pill, count, levelPct }) => {
          const def = QI_PILLS[pill];
          if (!def) return "回气丹池是空的 —— 判据空转";

          const batchRun = fresh();
          const cap = batchRun.player.qiCapValue;
          const level = Math.floor(cap * QI_BANK_MULT * levelPct);
          batchRun.res.setQi(level, cap);
          batchRun.inv.addPill(def.id, count);
          const batchBefore = batchRun.res.qi;
          const eaten = usePillBatch(def.id, count);
          const batchGain = batchRun.res.qi - batchBefore;
          const toast = lastToast();

          const singleRun = fresh();
          singleRun.res.setQi(level, cap);
          singleRun.inv.addPill(def.id, count);
          const singleBefore = singleRun.res.qi;
          let eatenOneByOne = 0;
          let wasted = 0;
          for (let i = 0; i < count; i += 1) {
            const qiAtUse = singleRun.res.qi;
            if (!usePill(def.id, true)) break;
            eatenOneByOne += 1;
            if (singleRun.res.qi <= qiAtUse) wasted += 1;
          }
          const singleGain = singleRun.res.qi - singleBefore;

          if (eaten !== eatenOneByOne) {
            return `出包枚数不一致：批量 ${eaten} ≠ 逐枚 ${eatenOneByOne}`;
          }
          if (Math.abs(batchGain - singleGain) > 1e-6) {
            return `灵气增量不一致：批量 +${batchGain} ≠ 逐枚 +${singleGain}`;
          }
          if (batchGain > 1e-9) {
            if (!toast.includes(`灵气 +${formatNum(batchGain)}`)) {
              return `回执没有报实际增量「灵气 +${formatNum(batchGain)}」：「${toast}」`;
            }
          } else if (!toast.includes("白费")) {
            return `全白费却没有说白费：「${toast}」`;
          }
          if (wasted > 0) {
            if (!toast.includes("白费")) return `有 ${wasted} 枚白费，回执没有说：「${toast}」`;
            if (!toast.includes(String(wasted))) {
              return `白费枚数 ${wasted} 没有出现在回执里：「${toast}」`;
            }
          }
          return null;
        },
        shrink: (input, stillFails) => {
          const out: { pill: number; count: number; levelPct: number }[] = [];
          if (input.count > 2 && stillFails({ ...input, count: 2 })) {
            out.push({ ...input, count: 2 });
          }
          if (input.pill > 0 && stillFails({ ...input, pill: 0 })) {
            out.push({ ...input, pill: 0 });
          }
          if (input.levelPct > 0 && stillFails({ ...input, levelPct: 0 })) {
            out.push({ ...input, levelPct: 0 });
          }
          if (input.levelPct > 0 && stillFails({ ...input, levelPct: 1 })) {
            out.push({ ...input, levelPct: 1 });
          }
          return out;
        },
      }),
    ).not.toThrow();
  });
});
