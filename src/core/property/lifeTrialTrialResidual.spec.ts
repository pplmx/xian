/**
 * 本世逆旅契 · `reincarnation.trial` 的修形与道果出口（F33 属性化）
 *
 * ## 为什么把固定样例改写成属性
 *
 * 反例搜猎种子化地喂过 7 种坏契形状；本文件把「契是什么形状、账上有多少道果、
 * 接下来签哪一份」都交给固定种子：合法契（含坏 at/paid）、认不得的 id、缺 trialId、
 * trialId 非字符串、整块字符串 / 数字 / 数组 / 布尔 / null，以及随机道果余额。
 * 断言：
 *
 * ```text
 *   认不得的契修成 null，且不当作「已签」—— 道果出口还能用；
 *   合法契不误伤，at/paid 收成有限非负数；
 *   已签不许反悔重签、被拒的签约不许扣款。
 * ```
 *
 * ## 旧实现为什么红
 *
 * `stores/player.ts` 从前写 `trial: r?.trial ?? null`，而
 * `core/lifeTrialService.ts` 的闸只看 `if (player.reincarnation.trial) return false`。
 * 于是一个认不得的契 id 被当成「已签」：`canSignLifeTrial()` 全 false、
 * `signLifeTrial()` 只回「此生已有契在身」，而 `activeLifeTrial()` 又认不得
 * （契的战斗规则一条不生效）。随机输入里只要混入未知 id / 非对象，旧实现的
 * 「修成 null 且这一世还能签」就红。
 *
 * 属性还核对修形后的**真实出口**：按公开的 `canSignLifeTrial` 结果决定签或不签，
 * 两条路径的余额与在身契都必须与价目同源 —— 这比只看字段更接近玩家的处境。
 */
import { describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { LIFE_TRIALS, isPurelyAdverse, lifeTrialDef } from "@/data/lifeTrials";
import type { LifeTrialState } from "@/data/lifeTrials";
import { activeLifeTrial, canSignLifeTrial, signLifeTrial } from "@/core/lifeTrialService";
import { usePlayerStore } from "@/stores/player";
import { assertProperty, int, pick } from "@/test/propertyHarness";

const TRIAL_IDS = LIFE_TRIALS.map((t) => t.id);

interface TrialCase {
  /** 落盘的 `reincarnation.trial` 原值 */
  raw: unknown;
  /** 落盘的 `reincarnation.daoFruit` */
  daoFruit: number;
  /** 这一轮打算签的契（决定「付得起 / 付不起」两条路径） */
  targetId: string;
  /** raw 是否是合法契（trialId 认得）；at/paid 坏值不改变这一位 */
  expectValid: boolean;
  /** 合法契的 trialId，便于收缩时重建最小合法形状 */
  validTrialId: string | null;
}

const BAD_TRIALS: unknown[] = [
  { trialId: "trial_removed_from_content", at: 1, paid: 3 },
  { at: 1, paid: 3 },
  { trialId: 42, at: 1, paid: 3 },
  { trialId: null, at: 1, paid: 3 },
  { trialId: {}, at: 1, paid: 3 },
  "trial_removed_from_content",
  7,
  [LIFE_TRIALS[0]!.id],
  true,
  null,
  {},
];

const BAD_FINITE = ["yesterday", Number.NaN, Number.POSITIVE_INFINITY, -1, null];

function genTrialCase(rng: () => number): TrialCase {
  const targetId = pick(rng, TRIAL_IDS);
  const daoFruit = pick(rng, [0, 1, 3, 12, 30, 36, 60, 120, int(rng, 0, 160)]);
  if (rng() < 0.4) {
    const id = pick(rng, TRIAL_IDS);
    const raw: Record<string, unknown> = { trialId: id };
    // at / paid 是「可读的记账」，坏值只该被修成 0，不该让整块契作废
    if (rng() < 0.5) raw.at = pick(rng, [0, 1, Date.now(), ...BAD_FINITE]);
    if (rng() < 0.5) raw.paid = pick(rng, [0, 3, 36, ...BAD_FINITE]);
    return { raw, daoFruit, targetId, expectValid: true, validTrialId: id };
  }
  return { raw: pick(rng, BAD_TRIALS), daoFruit, targetId, expectValid: false, validTrialId: null };
}

function shrink(candidate: TrialCase, stillFails: (c: TrialCase) => boolean): TrialCase[] {
  const out: TrialCase[] = [];
  if (candidate.expectValid) {
    out.push({
      ...candidate,
      raw: { trialId: candidate.validTrialId },
      daoFruit: candidate.daoFruit,
    });
  } else {
    out.push({ ...candidate, raw: null });
    out.push({ ...candidate, raw: {} });
  }
  out.push({ ...candidate, daoFruit: 0 });
  out.push({ ...candidate, daoFruit: 1 });
  return out.filter((c) => stillFails(c));
}

describe("逆旅契修形 · 认不得的契不许当「已签」", () => {
  it("F33 · 任意 trial 形状：坏则 null、好则保留，道果出口按价目重新可用", () => {
    let sawBad = false;
    let sawValid = false;
    let sawSigned = false;
    expect(() =>
      assertProperty<TrialCase>({
        name: "player.sanitize reincarnation.trial 修形",
        seed: 0x33f33,
        runs: 56,
        gen: genTrialCase,
        shrink,
        check: (input) => {
          if (!input.expectValid) sawBad = true;

          setActivePinia(createPinia());
          const player = usePlayerStore();
          player.reincarnation.daoFruit = input.daoFruit;
          (player.reincarnation as { trial: unknown }).trial = input.raw;
          try {
            player.sanitize();
          } catch (e) {
            return `sanitize 对坏 trial 抛错 —— ${(e as Error).message}`;
          }

          if (player.reincarnation.daoFruit !== input.daoFruit) {
            return (
              `修契时动了道果余额：${input.daoFruit} → ${player.reincarnation.daoFruit}；` +
              `本世契的修形只该修形状`
            );
          }

          const kept = player.reincarnation.trial as LifeTrialState | null;
          if (input.expectValid) {
            sawValid = true;
            const id = input.validTrialId!;
            if (!kept || kept.trialId !== id) {
              return `合法契「${id}」被修形误删（${JSON.stringify(kept)}）`;
            }
            if (!Number.isFinite(kept.at) || kept.at < 0) {
              return `合法契的 at 不是有限非负数：${String(kept.at)}`;
            }
            if (!Number.isFinite(kept.paid) || kept.paid < 0) {
              return `合法契的 paid 不是有限非负数：${String(kept.paid)}`;
            }
            if (activeLifeTrial()?.id !== id) {
              return `合法契在身，activeLifeTrial 却读不到（${String(activeLifeTrial()?.id)}）`;
            }
            if (canSignLifeTrial(id)) {
              return "已签的契仍报「可签」—— 一世只能签一份";
            }
            return null;
          }

          if (kept !== null) {
            return `认不得的契没有被作废（${JSON.stringify(kept)}）—— 它会被当成「已签」`;
          }
          if (activeLifeTrial() !== null) {
            return "认不得的契仍被 activeLifeTrial 认作在身（契的规则会错用）";
          }

          const def = lifeTrialDef(input.targetId)!;
          const expectedCan =
            (!def.rules || isPurelyAdverse(def.rules)) && input.daoFruit >= def.cost;
          const can = canSignLifeTrial(def.id);
          if (can !== expectedCan) {
            return (
              `认不得的契被作废后 canSignLifeTrial(${def.id}) = ${String(can)}，` +
              `按道果 ${input.daoFruit} / 价 ${def.cost} 应为 ${String(expectedCan)}`
            );
          }

          const before = player.reincarnation.daoFruit;
          if (expectedCan) {
            if (!signLifeTrial(def.id)) {
              return `canSignLifeTrial 为真却签不下「${def.id}」—— 这一世的道果出口被坏契锁死`;
            }
            sawSigned = true;
            const signed = player.reincarnation.trial as LifeTrialState | null;
            if (player.reincarnation.daoFruit !== before - def.cost) {
              return (
                `签下「${def.id}」后道果 ${player.reincarnation.daoFruit}，` +
                `应为 ${before - def.cost}（扣款与价目不同源）`
              );
            }
            if (!signed || signed.trialId !== def.id || signed.paid !== def.cost) {
              return `签下的契与价目不同源：${JSON.stringify(signed)}`;
            }
          } else {
            if (signLifeTrial(def.id)) {
              return `付不起「${def.id}」（道果 ${before} < ${def.cost}）却签下了`;
            }
            if (player.reincarnation.daoFruit !== before) {
              return "被拒的签约扣了道果";
            }
            if (player.reincarnation.trial !== null) {
              return "被拒的签约在身写了一份契";
            }
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawBad, "随机输入没有一次坏契 —— F33 的修形分支会空转").toBe(true);
    expect(sawValid, "随机输入没有一次合法契 —— 修形是否误删没有被验证").toBe(true);
    expect(sawSigned, "随机输入没有一次走通签约 —— 道果出口的修复没有被验证").toBe(true);
  });
});
