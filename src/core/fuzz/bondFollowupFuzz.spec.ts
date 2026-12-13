/**
 * 道侣 · 关系后续（共同事件的机会点 / 历尽与殒落后的读数 / 意图回应）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * 道侣线的既有判据很密：`bondEvents.spec` 守选项与结局、`bondCausality.spec` 守因果、
 * `bondTiming` / `bondEventTriggers` 守情境位与机会点、`bondQuiet.spec` 守四种
 * 「没有未了之言」、`bondIntent.spec` 守意图的催生与回应、`bondEventGap.spec` 守
 * 「还差几个情境」那一行接进了界面。它们各自盯着**一段**。
 *
 * 漏掉的是两段之间的接口：状态已经变了，而同一个界面还在按旧状态说话。
 *
 *   D1  `bondQuietLine` 知道「七件全历尽」这一档，而同一屏的 `bondEventGap`
 *       不知道 —— 历尽之后它仍返回 `{have, need}`，弹窗的「下一次际遇」继续写
 *       「已在眼前，下一程便会遇上」。那是第 389 轮修过的同一个形状
 *       （「终点不该被写成中转站」），只是当时只修了 `bond-quiet` 那一块。
 *
 *   D2  `sparkIntent` / `respondIntent` / `useBondOverview.herIntent` 三处都按
 *       `fallen` / `departed` 拦住，`speakIntent` 没有。她死了或走了之后，
 *       `maybeEncounter` 仍每场战斗调它一次：她会再开口，写 `intentPending`，
 *       而界面那一侧把这句话过滤掉了 —— 玩家只收到一条 toast，永远没法回应。
 *       `bondIntent.spec` 的「她离开或陨落后不再有意图」只断言了 `sparkIntent`。
 *
 * ## 输入空间
 *
 * `(stage, fate, trust, accord, shared, opportunities, nextEventAt, doneEvents 子集,
 *  fallen, departed, pendingEventId, intent{ripeness, responses, settled, intentPending})`
 * 固定种子下随机游走：每轮先按当前状态试图抽一件事件，再随机选一个选项/回应，
 * 核对「预演与结算逐项相等」「已历事件不重复」「机会点门槛只增不减」。
 *
 * ## 口径（D1 的边界，写在这里免得后人再问）
 *
 * D1 只把**永久**的空池判成「历尽」：`BOND_EVENTS` 里每一件都已在 `doneEvents`。
 * 「事件池此刻为空但还没解锁」是**临时**状态（`minStageIndex` 未到，靠并肩相遇
 * 把 `shared` 攒上去就会开），这与 `bondQuiet` 的两种「零」同一口径：那时
 * 「还差 N 个情境」仍是对的，不能一起判成历尽。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { resetSaveReader } from "@/core/singleWriter";
import { usePlayerStore } from "@/stores/player";
import { BOND_EVENTS } from "@/data/bondEvents";
import { DAOLU, STAGE_GATES, daoluDef } from "@/data/daolu";
import { intentFor } from "@/data/bondIntent";
import { mulberry32, RandomService } from "@/utils/random";
import {
  advanceBond,
  availableBondEvents,
  bondEventGap,
  chooseBondEvent,
  currentBond,
  offerBondEvent,
  pendingBondEvent,
  pendingIntent,
  previewBondChoice,
  respondIntent,
  speakIntent,
  sparkIntent,
} from "@/core/daoluService";
import { bondQuietLine } from "@/core/bondQuiet";
import { useBondOverview } from "@/composables/useBondOverview";

const DAOLU_ID = DAOLU[0]!.id;
const DEF = daoluDef(DAOLU_ID)!;
const TOP_GATE = STAGE_GATES[STAGE_GATES.length - 1]!;
const TRIGGERS = ["enterPlace", "firstVictory", "bossDefeated", "nearDeath"] as const;
const ALL_DONE = BOND_EVENTS.map((e) => e.id);

/** 顶级阶、三维过线、七件里已历 `done` 件的一份合法关系状态 */
function bondState(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    daoluId: DAOLU_ID,
    stage: TOP_GATE.stage,
    fate: TOP_GATE.fate,
    trust: TOP_GATE.trust,
    accord: TOP_GATE.accord,
    shared: TOP_GATE.shared,
    metAt: 1,
    fallen: false,
    departed: false,
    doneEvents: [],
    pendingEventId: null,
    opportunities: 0,
    nextEventAt: 0,
    lastKind: null,
    intentPending: false,
    ...over,
  };
}

/** 过线的意图（`willSpeak` 必真），同一份给「殒落/离开」两档用 */
function ripeIntent(): Record<string, unknown> {
  return {
    daoluId: DAOLU_ID,
    ...intentFor(DEF),
    ripeness: 2,
    sparks: [],
    raised: 0,
    responses: [],
    settled: false,
  };
}

function setBond(over: Record<string, unknown> = {}): void {
  usePlayerStore().setBond(bondState(over) as never);
}

beforeEach(() => {
  resetSaveReader();
  setActivePinia(createPinia());
  usePlayerStore().initCharacter("反例", { roots: [] } as never);
});

describe("D1 · 历尽之后不再许诺「下一次际遇」", () => {
  it("七件全历尽：池空、四路情境全空、`bondEventGap` 必须闭嘴", () => {
    setBond({ doneEvents: ALL_DONE, opportunities: 10, nextEventAt: 0 });

    expect(availableBondEvents(), "七件都历过了，池子应为空").toEqual([]);
    // 同屏另一半的读法：这一档该说「已尽」
    expect(
      bondQuietLine({
        fallen: false,
        departed: false,
        done: ALL_DONE.length,
        total: BOND_EVENTS.length,
      }).kind,
      "quiet 一侧本来就判对了",
    ).toBe("exhausted");

    expect(
      bondEventGap(),
      "历尽之后仍在报「还差 N 个情境」—— 界面会写出一句永远做不到的话",
    ).toBeNull();

    // 四路情境位都不会再有事件；机会点继续涨也不会改变结论
    for (const trigger of TRIGGERS) {
      expect(offerBondEvent(trigger, new RandomService(mulberry32(11)))).toBeNull();
    }
    expect(currentBond()!.opportunities, "空转仍会攒机会点 —— 这是另一件事，不拦").toBeGreaterThan(
      10,
    );
    expect(bondEventGap(), "攒了更多机会点之后也不许重新许诺").toBeNull();
  });

  it("同屏：历尽时 `eventShort` 为 null ——「下一次际遇」那一行整行不出现", () => {
    setBond({ doneEvents: ALL_DONE, opportunities: 10, nextEventAt: 0 });
    /*
     * 弹窗那一行读的是 `useBondOverview().eventShort`（`BondDialog` 的
     * `v-if="eventShort !== null"`）。`bondEventGap` 的返回值就是它的唯一来源，
     * 所以这里从投影层读，等价于「那一行在历尽时不出现在同一屏上」。
     */
    expect(useBondOverview().eventShort.value).toBeNull();
  });

  it("边界：只历了一部分、或事件还没解锁 —— 仍报进度（两种「零」要分开）", () => {
    // 只历一件：还开着六件，进度照旧
    setBond({ doneEvents: [ALL_DONE[0]!], opportunities: 2, nextEventAt: 6 });
    expect(bondEventGap()).toEqual({ have: 2, need: 6 });

    // 一件没历、但阶位还没到事件门槛（stage=met）：池子此时为空是**临时**的，
    // 并肩相遇会把 shared 攒上去；此时说「已经历尽」是第二种谎。
    setBond({ stage: "met", fate: 10, trust: 5, accord: 30, shared: 0, doneEvents: [] });
    expect(availableBondEvents(), "met 阶时事件池确实是空的").toEqual([]);
    expect(bondEventGap(), "临时空池不等于历尽，仍要给进度").toEqual({ have: 0, need: 0 });
  });

  it("守卫：待决 / 殒落 / 离开时仍返回 null（原有口径不变）", () => {
    setBond({ pendingEventId: ALL_DONE[0]! });
    expect(bondEventGap()).toBeNull();
    setBond({ fallen: true });
    expect(bondEventGap()).toBeNull();
    setBond({ departed: true });
    expect(bondEventGap()).toBeNull();
  });
});

describe("D2 · 殒落或离开之后她不得再开口", () => {
  it("殒落后 `speakIntent` 不开口、不写 `intentPending`", () => {
    setBond({ fallen: true, intent: ripeIntent() });

    expect(speakIntent(), "人不在了，还会「忽然停下」说一句话").toBeNull();
    expect(currentBond()!.intentPending, "写了 pending 却没有任何界面能回应").toBe(false);
    expect(pendingIntent()).toBeNull();
  });

  it("离开后同上", () => {
    setBond({ departed: true, intent: ripeIntent() });

    expect(speakIntent(), "她已经走了，还在开口").toBeNull();
    expect(currentBond()!.intentPending).toBe(false);
    expect(pendingIntent()).toBeNull();
  });

  it("守卫：仍在同行且酝酿过线 —— 照常开口（上面两条不是恒真句）", () => {
    setBond({ intent: ripeIntent() });
    expect(sparkIntent("shared"), "正常状态下意图机制仍可用").not.toBeNull();
    const spoke = speakIntent();
    expect(spoke, "正常同行时她该开口").not.toBeNull();
    expect(currentBond()!.intentPending).toBe(true);
    expect(pendingIntent()?.line).toBe(spoke!.line);
  });
});

describe("随机游走 · 事件推进的状态不变量（固定种子）", () => {
  it("预演 == 结算；待决清空；已历追加；门槛推远；已历事件不重复", () => {
    setBond({
      stage: TOP_GATE.stage,
      fate: TOP_GATE.fate,
      trust: TOP_GATE.trust,
      accord: TOP_GATE.accord,
      shared: TOP_GATE.shared,
    });
    const seed = 0x5eed;
    const rnd = new RandomService(mulberry32(seed));
    let steps = 0;
    let events = 0;

    for (let round = 0; round < 120; round += 1) {
      const trigger = TRIGGERS[Math.floor(rnd.next() * TRIGGERS.length)]!;
      const before = currentBond()!;
      const offered = offerBondEvent(trigger, rnd);
      if (!offered) {
        // 没抽到事件：要么在等门槛（机会点 +1），要么已有待决 —— 两种都不许改别的
        const after = currentBond()!;
        expect(after.fate, "抽事件这一步不许动三维").toBe(before.fate);
        expect(after.doneEvents).toEqual(before.doneEvents);
        continue;
      }
      expect(pendingBondEvent()?.id, "抽到的必须立刻落成待决").toBe(offered.id);
      const pendingBond = currentBond()!;
      const choice = offered.choices[Math.floor(rnd.next() * offered.choices.length)]!;
      const preview = previewBondChoice(offered.id, choice.id)!;

      const result = chooseBondEvent(offered.id, choice.id);
      expect(result, "待决事件的选项必须落得下去").not.toBeNull();

      const settled = currentBond()!;
      expect(settled.doneEvents, "已历必须追加这一件").toContain(offered.id);
      expect(settled.pendingEventId, "落子后待决必须清空").toBeNull();
      expect(settled.nextEventAt, "下一件的门槛 = 落子时的机会点 + 6").toBe(
        pendingBond.opportunities + 6,
      );
      expect(settled.lastKind).toBe(offered.kind);
      // 预演与结算同源：三维与阶位逐项相等（殒落那一档另算，人已不在）
      if (!result!.perished) {
        expect(
          {
            fate: settled.fate,
            trust: settled.trust,
            accord: settled.accord,
            shared: settled.shared,
            stage: settled.stage,
          },
          `预演与结算分叉（${offered.id}/${choice.id}）`,
        ).toEqual(preview.after);
      } else {
        expect(settled.fallen, "预演说殒落，结算就必须殒落").toBe(true);
      }
      expect(
        currentBond()!.doneEvents.filter((id) => id === offered.id),
        "同一件事件不许被历两次",
      ).toHaveLength(1);
      events += 1;
      steps += 1;
      // 人已殒落 / 已离开：这一世的关系线到此为止，不变量不再往下推
      if (settled.fallen || settled.departed) break;
      if (events >= BOND_EVENTS.length) break;
    }

    expect(steps, "防空转：随机游走必须真的走到过事件").toBeGreaterThan(0);
  });

  it("`advanceBond` 把三维夹在 0~100；阶位由三维+共历重算", () => {
    setBond({ fate: 0, trust: 0, accord: 0, shared: 0, stage: "met" });
    advanceBond({ fate: -50, trust: -50, accord: -50 });
    expect(currentBond()).toMatchObject({ fate: 0, trust: 0, accord: 0, stage: "met" });
    advanceBond({ fate: 500, trust: 500, accord: 500, shared: true });
    expect(currentBond()).toMatchObject({ fate: 100, trust: 100, accord: 100, shared: 1 });
  });

  it("意图回应的边界：待回应的才能回应；连番不作声第三次才了结", () => {
    setBond({ intent: ripeIntent(), intentPending: false });
    expect(respondIntent("accept"), "她还没开口时无从回应").toBeNull();
    let settledAt = 0;
    for (let i = 1; i <= 3; i += 1) {
      // 每轮先把她重新推到「已开口、等回应」的状态（酝酿度给足，越过被忽略后的门槛）
      setBond({
        intent: { ...currentBond()!.intent!, ripeness: 5 },
        intentPending: false,
      });
      expect(speakIntent(), "她该开口").not.toBeNull();
      const after = respondIntent("ignore")!;
      expect(after, "她在等回应时，每次回应都必须有效").not.toBeNull();
      if (after.settled) {
        settledAt = i;
        break;
      }
    }
    expect(settledAt, "「再三之后她自己去了」—— 第三次不作声才了结").toBe(3);
  });
});
