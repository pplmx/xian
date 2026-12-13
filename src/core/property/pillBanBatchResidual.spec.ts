/**
 * 批量服丹 · 阻断理由必须与单服同源（F40 属性化）
 *
 * ## 为什么把固定样例改写成属性
 *
 * 反例搜猎只用了「断粮契 + 修为丹 + 存量 5 + 连服 5」这一组。本文件把
 * `逆旅契 × 丹药种类 × 存量 × 批量数` 都交给固定种子：
 *
 * ```text
 *   契 ∈ {无, 禁丹断粮契, 禁法宝弃器契, 其余随机契}
 *   丹 ∈ {随机即时丹, 随机增益丹}
 *   存量 0~6 × 批量数 0/1/2/5/7（含 B26 的 count ≤ 1 边界，按现口径守）
 * ```
 *
 * 断言的是「批量 = 连点的宏」在**失败路径**上也成立：
 *
 * ```text
 *   两者成败一致；
 *   都失败时，阻断理由逐字相同；
 *   被禁时一枚都不扣、包里原封不动；
 *   未被禁时服下的枚数 = min(存量, 批量数)。
 * ```
 *
 * ## 旧实现为什么红
 *
 * `core/pillService.ts` 的 `usePillBatch` 从前不判 `lifeTrialBansItem("pill")`，
 * 只看「第一枚没服下」就报「丹药不足」；而单服 `usePill` 的禁令检查在扣药之前，
 * 报的是「本世契下不得服丹」。签了断粮契、包里还有五枚丹的玩家被告知「再去买丹」
 * —— 买来仍然不能服。随机输入里只要出现禁丹契，两条失败理由就不同，属性当场点名。
 */
import { describe, expect, it, vi } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { PILLS } from "@/data/pills";
import { LIFE_TRIALS } from "@/data/lifeTrials";
import { lifeTrialBansItem } from "@/core/lifeTrialService";
import { usePillBatch, usePill } from "@/core/pillService";
import { useInventoryStore } from "@/stores/inventory";
import { usePlayerStore } from "@/stores/player";
import { useUiStore } from "@/stores/ui";
import { settleRewards } from "@/test/specKit";
import { assertProperty, int, pick } from "@/test/propertyHarness";

const INSTANT_IDS = PILLS.filter((p) => p.kind === "instant").map((p) => p.id);
const BUFF_IDS = PILLS.filter((p) => p.kind === "buff").map((p) => p.id);
const BAN_PILL = LIFE_TRIALS.find((t) => t.bannedItemKind === "pill")!;
const BAN_ARTIFACT = LIFE_TRIALS.find((t) => t.bannedItemKind === "artifact")!;

interface PillCase {
  trialId: string | null;
  pillId: string;
  stock: number;
  count: number;
}

function genPillCase(rng: () => number): PillCase {
  let trialId: string | null;
  const trialVariant = int(rng, 0, 9);
  if (trialVariant < 4) trialId = BAN_PILL.id;
  else if (trialVariant < 6) trialId = BAN_ARTIFACT.id;
  else if (trialVariant < 7) trialId = null;
  else trialId = pick(rng, LIFE_TRIALS).id;

  return {
    trialId,
    pillId: rng() < 0.5 ? pick(rng, INSTANT_IDS) : pick(rng, BUFF_IDS),
    stock: int(rng, 0, 6),
    count: pick(rng, [0, 1, 2, 3, 5, 7]),
  };
}

interface RunResult {
  ok: boolean;
  eaten: number;
  reason: string;
  stockAfter: number;
  banned: boolean;
}

function setup(c: PillCase): void {
  setActivePinia(createPinia());
  settleRewards();
  const player = usePlayerStore();
  if (c.trialId) {
    const def = LIFE_TRIALS.find((t) => t.id === c.trialId)!;
    player.setLifeTrial({ trialId: def.id, at: 0, paid: def.cost });
  }
  useInventoryStore().addPill(c.pillId, c.stock);
  // ui store 在 setup 时把 notify 端口接到当前 pinia —— 必须先建它再挂 spy
  useUiStore();
}

function runSingle(c: PillCase): RunResult {
  setup(c);
  const ui = useUiStore();
  const toast = vi.spyOn(ui, "toast");
  const banned = lifeTrialBansItem("pill");
  const ok = usePill(c.pillId);
  return {
    ok,
    eaten: ok ? 1 : 0,
    reason: String(toast.mock.calls.at(-1)?.[0] ?? ""),
    stockAfter: useInventoryStore().pills[c.pillId] ?? 0,
    banned,
  };
}

function runBatch(c: PillCase): RunResult {
  setup(c);
  const ui = useUiStore();
  const toast = vi.spyOn(ui, "toast");
  const banned = lifeTrialBansItem("pill");
  const eaten = usePillBatch(c.pillId, c.count);
  return {
    ok: eaten > 0,
    eaten,
    reason: String(toast.mock.calls.at(-1)?.[0] ?? ""),
    stockAfter: useInventoryStore().pills[c.pillId] ?? 0,
    banned,
  };
}

function shrink(input: PillCase, stillFails: (candidate: PillCase) => boolean): PillCase[] {
  const candidates: PillCase[] = [
    { ...input, count: 5 },
    { ...input, stock: 1 },
    { ...input, stock: 0 },
    { ...input, trialId: BAN_PILL.id },
    { ...input, trialId: null },
  ];
  return candidates.filter((candidate) => stillFails(candidate));
}

describe("批量服丹 · 失败路径的阻断理由与单服同源", () => {
  it("F40 · 任意契 × 丹 × 存量 × 批量数：批量与单服成败一致、失败理由逐字相同", () => {
    let sawBanned = false;
    let sawAllowed = false;
    let sawShortage = false;
    expect(() =>
      assertProperty<PillCase>({
        name: "usePillBatch 阻断理由与 usePill 同源",
        seed: 0x40f40,
        runs: 56,
        gen: genPillCase,
        shrink,
        check: (input) => {
          const single = runSingle(input);
          const batch = runBatch(input);
          if (single.banned) sawBanned = true;
          else sawAllowed = true;
          if (!single.ok) sawShortage = true;

          if (single.banned !== batch.banned) {
            return "同一份契在单服 / 批量两次 setup 里读出了不同的禁令 —— 夹具或端口有问题";
          }
          if (single.ok !== batch.ok) {
            return (
              `单服${single.ok ? "服下" : "没服下"}「${input.pillId}」，` +
              `批量却${batch.ok ? "服下了" : "没服下"} —— 批量必须等价于连点`
            );
          }

          if (!single.ok && batch.reason !== single.reason) {
            return (
              `批量与单服说了两句不同的话：单服「${single.reason}」，` +
              `批量「${batch.reason}」—— 批量只看第一枚失败就报「丹药不足」`
            );
          }

          if (single.banned) {
            if (single.reason && !single.reason.includes("不得服丹")) {
              return `禁丹契下单服报的是「${single.reason}」`;
            }
            if (batch.eaten !== 0) return "禁丹契下批量服下了丹药";
            if (batch.stockAfter !== input.stock) {
              return `禁丹契下扣了丹：存量 ${input.stock} → ${batch.stockAfter}`;
            }
            if (batch.reason && !batch.reason.includes("不得服丹")) {
              return `禁丹契下批量报的是「${batch.reason}」—— 把玩家引向「再去买丹」`;
            }
            return null;
          }

          const pill = PILLS.find((p) => p.id === input.pillId)!;
          const expectedEaten =
            input.count > 1 && pill.kind === "instant"
              ? Math.min(input.stock, input.count)
              : input.stock > 0
                ? 1
                : 0;
          if (batch.eaten !== expectedEaten) {
            return (
              `批量服下 ${batch.eaten} 枚，按「连点 ${input.count} 次」应为 ${expectedEaten} 枚` +
              `（${pill.kind} 丹、存量 ${input.stock}）`
            );
          }
          if (batch.stockAfter !== input.stock - batch.eaten) {
            return `批量扣丹 ${input.stock - batch.stockAfter} 枚，与服下的 ${batch.eaten} 枚不同`;
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawBanned, "随机输入没有一次禁丹契 —— F40 的分支会空转").toBe(true);
    expect(sawAllowed, "随机输入没有一次非禁丹契 —— 禁令是否被读宽没有被验证").toBe(true);
    expect(sawShortage, "随机输入没有一次真实失败 —— 阻断理由的比较没有被走到").toBe(true);
  });
});
