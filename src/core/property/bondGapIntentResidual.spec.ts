/**
 * 道侣后续 · 历尽之后不再许诺，殒落之后不再开口（F20 / F21 属性化）
 *
 * ## 为什么把固定样例改写成属性
 *
 * 反例搜猎（`src/core/fuzz/bondFollowupFuzz.spec.ts`）挑的是「七件全历尽」与
 * 「殒落 / 离开」两组手写状态。本文件把**关系状态**作为随机输入：已历事件子集、
 * 机会点、下一件门槛、待决 / 殒落 / 离开三面旗，以及意图的酝酿度与既有 pending。
 * 断言的是同一屏两处读数必须说同一句话。
 *
 * ## 旧实现为什么红
 *
 * - **F20**：旧 `bondEventGap` 只挡 `fallen / departed / pendingEventId`，没有
 *   「全部历尽」那一支。随机输入命中全历尽时，它仍返回 `{have, need}`，弹窗会写
 *   「已在眼前，下一程便会遇上」—— 一句永远做不到的话。
 * - **F21**：旧 `speakIntent` 只挡 `intentPending`，没有 `fallen / departed` 门。
 *   她殒落或离开后仍会开口、写 `intentPending`，而界面按同一组旗过滤掉这句话：
 *   玩家只收到 toast，永远没有可回应的按钮。
 *
 * ## 边界（与 `bondQuiet` 同口径）
 *
 * 只有**永久**的空池才算历尽：`BOND_EVENTS` 每一件都已在 `doneEvents`。
 * 「阶位不够、事件池暂时为空」是临时状态，仍要报进度 —— 生成器只把前者写成
 * 全历尽，后者由「子集 + 机会点」覆盖。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { resetSaveReader } from "@/core/singleWriter";
import { usePlayerStore } from "@/stores/player";
import { BOND_EVENTS } from "@/data/bondEvents";
import { DAOLU, STAGE_GATES } from "@/data/daolu";
import { intentFor } from "@/data/bondIntent";
import { bondEventGap, currentBond, speakIntent } from "@/core/daoluService";
import { assertProperty, int, pick, shrinkNumbers } from "@/test/propertyHarness";

const DAOLU_ID = DAOLU[0]!.id;
const DEF = DAOLU.find((d) => d.id === DAOLU_ID)!;
const TOP_GATE = STAGE_GATES[STAGE_GATES.length - 1]!;
const ALL_DONE = BOND_EVENTS.map((e) => e.id);

/** 一份合法关系状态；随机化的是「走到哪 / 三面旗 / 下一步门槛」 */
function bondState(input: {
  doneEvents: string[];
  fallen: boolean;
  departed: boolean;
  pendingEventId: string | null;
  opportunities: number;
  nextEventAt: number;
}): Record<string, unknown> {
  return {
    daoluId: DAOLU_ID,
    stage: TOP_GATE.stage,
    fate: TOP_GATE.fate,
    trust: TOP_GATE.trust,
    accord: TOP_GATE.accord,
    shared: TOP_GATE.shared,
    metAt: 1,
    fallen: input.fallen,
    departed: input.departed,
    doneEvents: input.doneEvents,
    pendingEventId: input.pendingEventId,
    opportunities: input.opportunities,
    nextEventAt: input.nextEventAt,
    lastKind: null,
    intentPending: false,
  };
}

function setBond(state: Record<string, unknown>): void {
  usePlayerStore().setBond(state as never);
}

beforeEach(() => {
  resetSaveReader();
  setActivePinia(createPinia());
  usePlayerStore().initCharacter("属性道友", { roots: [] } as never);
});

interface GapCase {
  doneEvents: string[];
  fallen: boolean;
  departed: boolean;
  pendingEventId: string | null;
  opportunities: number;
  nextEventAt: number;
}

function genGapCase(rng: () => number): GapCase {
  const allDone = rng() < 0.4;
  let doneEvents = allDone
    ? [...ALL_DONE]
    : BOND_EVENTS.filter(() => rng() < 0.35).map((e) => e.id);
  // 「子集」不能偶然等于全集，否则临时空池会被误当成永久历尽
  if (!allDone && doneEvents.length === ALL_DONE.length) doneEvents = doneEvents.slice(1);
  return {
    doneEvents,
    fallen: rng() < 0.2,
    departed: rng() < 0.2,
    pendingEventId: rng() < 0.2 ? pick(rng, ALL_DONE) : null,
    opportunities: int(rng, 0, 30),
    nextEventAt: int(rng, 0, 60),
  };
}

describe("道侣后续 · 历尽与殒落的同屏读数", () => {
  it("F20 · 全部历尽 / 殒落 / 离开 / 待决时 `bondEventGap` 为 null，其余仍报进度", () => {
    let sawExhausted = false;
    let sawOpen = false;
    expect(() =>
      assertProperty<GapCase>({
        name: "bondEventGap 历尽之后不再报下一次际遇",
        seed: 0x20f20,
        runs: 44,
        gen: genGapCase,
        shrink: (input, stillFails) =>
          shrinkNumbers(input, ["opportunities", "nextEventAt"], stillFails),
        check: (input) => {
          setBond(bondState(input));
          const allDone =
            ALL_DONE.length > 0 && ALL_DONE.every((id) => input.doneEvents.includes(id));
          const expectedNull =
            input.fallen || input.departed || input.pendingEventId !== null || allDone;
          const gap = bondEventGap();
          if (expectedNull) {
            if (gap !== null) {
              return (
                `全部历尽=${allDone} / 殒落=${input.fallen} / 离开=${input.departed} / ` +
                `待决=${String(input.pendingEventId)} 时仍返回 ${JSON.stringify(gap)} —— ` +
                `界面会许诺一个永远不来的下一次际遇`
              );
            }
            if (allDone) sawExhausted = true;
            return null;
          }
          sawOpen = true;
          const expected = { have: input.opportunities, need: input.nextEventAt };
          if (JSON.stringify(gap) !== JSON.stringify(expected)) {
            return `还开着的事件池应报 ${JSON.stringify(expected)}，实际 ${JSON.stringify(gap)}`;
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawExhausted, "随机输入没有一次「全部历尽」—— F20 的分支会空转").toBe(true);
    expect(sawOpen, "随机输入没有一次仍开着的关系 —— 属性退化成恒 null").toBe(true);
  });

  it("F21 · 殒落 / 离开之后 `speakIntent` 不开口、不写 intentPending；同行时照常开口", () => {
    let sawDead = 0;
    let sawAlive = 0;
    expect(() =>
      assertProperty<{
        status: "fallen" | "departed" | "alive";
        ripeness: number;
        pending: boolean;
      }>({
        name: "speakIntent 殒落之后不再开口",
        seed: 0x21f21,
        runs: 40,
        gen: (rng) => ({
          status: pick(rng, ["fallen", "departed", "alive"] as const),
          // 2 以上越过所有性格的开口门槛；低段只用来覆盖「还没到门槛」的活人
          ripeness: int(rng, 2, 5),
          pending: rng() < 0.2,
        }),
        shrink: (input, stillFails) => shrinkNumbers(input, ["ripeness"], stillFails),
        check: ({ status, ripeness, pending }) => {
          const dead = status !== "alive";
          const intent = {
            daoluId: DAOLU_ID,
            ...intentFor(DEF),
            ripeness,
            sparks: [],
            raised: 0,
            responses: [],
            settled: false,
          };
          setBond(
            bondState({
              doneEvents: [],
              fallen: status === "fallen",
              departed: status === "departed",
              pendingEventId: null,
              opportunities: 0,
              nextEventAt: 0,
            }),
          );
          usePlayerStore().setBond({
            ...(currentBond() as unknown as Record<string, unknown>),
            intent,
            intentPending: pending,
          } as never);

          const spoke = speakIntent();
          const after = currentBond()!;
          if (dead) {
            sawDead += 1;
            if (spoke !== null) {
              return (
                `人已${status === "fallen" ? "殒落" : "离开"}，speakIntent 仍返回一句「${spoke.line}」—— ` +
                `界面会过滤这句，玩家只收到没有回应的 toast`
              );
            }
            if (after.intentPending !== pending) {
              return (
                `人已不在，intentPending 从 ${pending} 变成 ${after.intentPending} —— ` +
                `这一次「不开口」不该改动待决状态`
              );
            }
            return null;
          }
          sawAlive += 1;
          if (pending) {
            if (spoke !== null) return `她已经在等回应（intentPending），不应重复开口`;
            if (!after.intentPending) return `原有的 intentPending 被这一次「不开口」清掉了`;
            return null;
          }
          if (spoke === null) return `同行且酝酿度过线（${ripeness}），她该开口却沉默了`;
          if (!after.intentPending) return `她开口了，却没有把 intentPending 落成 true`;
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawDead, "随机输入没有一次殒落 / 离开 —— F21 的分支会空转").toBeGreaterThan(10);
    expect(sawAlive, "随机输入没有一次同行 —— 殒落门可能把正常开口一起拦掉").toBeGreaterThan(10);
  });
});
