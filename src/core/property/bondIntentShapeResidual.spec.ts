/**
 * 道侣意图 · 坏形状整块作废（F59 属性化）
 *
 * ## 历史缺陷（commit c5084cec 的 F59）
 *
 * `stores/player.ts` 的 bond 修形原先只验两项：
 *
 * ```text
 *   b.intent && Array.isArray(b.intent.sparks) && typeof b.intent.wish === "string"
 * ```
 *
 * `responses: null` / 数字 / 字符串都能过检，而 `willSpeak` 与 `respondTo` 都直接
 * `intent.responses.filter(...)`：`speakIntent()` 由 `maybeEncounter` 在**每场历练
 * 战斗**之后调用，一份可导入的坏档会让整段结算从那一行抛 `TypeError`。
 *
 * 修复按本仓「形状不对整块作废」的既有口径（与 `breakthroughPrep` / `divination`
 * 同一条路）：`intentShapeOk` 逐字段验（daoluId / wish / line 字符串、ripeness /
 * raised 有限非负、settled 布尔、sparks / responses 数组且枚举值取自数据层名字表），
 * 任一不合 → `intent = null`，并把「她正等你回应」的 `intentPending` 一起清掉。
 *
 * ## 旧实现为什么红
 *
 * 生成器一半输入是「旧实现会留下来的坏形状」：`sparks` 仍是数组、`wish` 仍是字符串，
 * 但 `responses` 为 null / `ripeness` 为 NaN / `line` 为 null / `settled` 为字符串……
 * 旧实现把这些原样放行，本属性的第一条不变量（意图要么为空、要么每个字段合法）
 * 当场红；随后消费侧（speakIntent / respondIntent）也会在 responses.filter 上抛。
 *
 * ## 不变量
 *
 * ```text
 *   ① 修形后要么 intent === null，要么每个字段都在契约域内
 *   ② 意图为空时 intentPending 必须为 false（否则下一枚合法意图一出生就被当成「已开口」）
 *   ③ 契约域内的意图不许被误杀
 *   ④ 修形后 consume 侧（说 / 回应 / 待决 / 酝酿 / 当前关系）全不抛错
 * ```
 */
import { describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import {
  brewingIntent,
  currentBond,
  pendingIntent,
  respondIntent,
  sparkIntent,
  speakIntent,
} from "@/core/daoluService";
import { DAOLU } from "@/data/daolu";
import { RESPONSE_NAMES, SPARK_NAMES } from "@/data/bondIntent";
import { usePlayerStore } from "@/stores/player";
import { assertProperty, pick } from "@/test/propertyHarness";
import type { BondIntent } from "@/data/bondIntent";

type Rng = () => number;

const DAOLU_ID = DAOLU[0]!.id;
const SPARK_IDS = Object.keys(SPARK_NAMES) as (keyof typeof SPARK_NAMES)[];
const RESPONSE_IDS = Object.keys(RESPONSE_NAMES) as (keyof typeof RESPONSE_NAMES)[];
const SPARK_SET = new Set<string>(SPARK_IDS);
const RESPONSE_SET = new Set<string>(RESPONSE_IDS);

function subset<T>(rng: Rng, arr: readonly T[]): T[] {
  return arr.filter(() => rng() < 0.5);
}

function legalIntent(rng: Rng): BondIntent {
  return {
    daoluId: DAOLU_ID,
    wish: "往北那条路，我想去看看。",
    line: "她忽然停下。",
    ripeness: Math.round(rng() * 300) / 100,
    sparks: subset(rng, SPARK_IDS),
    raised: Math.floor(rng() * 4),
    responses: subset(rng, RESPONSE_IDS),
    settled: rng() < 0.3,
  };
}

/** 修形契约（与 `intentShapeOk` 同一套字段；值域取数据层名字表，不另抄枚举） */
function invalidIntentField(intent: BondIntent): string | null {
  if (typeof intent.daoluId !== "string" || intent.daoluId.length === 0) {
    return `daoluId=${JSON.stringify(intent.daoluId)} 不是非空字符串`;
  }
  if (typeof intent.wish !== "string") return `wish 不是字符串（${typeof intent.wish}）`;
  if (typeof intent.line !== "string") return `line 不是字符串（${typeof intent.line}）`;
  if (
    typeof intent.ripeness !== "number" ||
    !Number.isFinite(intent.ripeness) ||
    intent.ripeness < 0
  ) {
    return `ripeness=${String(intent.ripeness)} 不是有限非负数`;
  }
  if (typeof intent.raised !== "number" || !Number.isFinite(intent.raised) || intent.raised < 0) {
    return `raised=${String(intent.raised)} 不是有限非负数`;
  }
  if (typeof intent.settled !== "boolean") return `settled 不是布尔（${typeof intent.settled}）`;
  if (!Array.isArray(intent.sparks) || !intent.sparks.every((s) => SPARK_SET.has(String(s)))) {
    return `sparks=${JSON.stringify(intent.sparks)} 含非法枚举值`;
  }
  if (
    !Array.isArray(intent.responses) ||
    !intent.responses.every((r) => RESPONSE_SET.has(String(r)))
  ) {
    return `responses=${JSON.stringify(intent.responses)} 含非法枚举值`;
  }
  return null;
}

/** 旧实现会放行的坏形状：sparks 是数组、wish 是字符串，其余字段坏掉 */
const OLD_OVERCHECK_FIELDS = [
  "daoluId",
  "line",
  "ripeness",
  "sparks",
  "raised",
  "responses",
  "settled",
] as const;

interface BondCase {
  intentPending: boolean;
  intent: Record<string, unknown>;
  /** 生成时这份意图是否落在契约域内（用来断言「合法意图不被误杀」） */
  legal: boolean;
  /** 是否是「旧实现会留下来的坏形状」 */
  oldOvercheck: boolean;
}

function genBondCase(rng: Rng): BondCase {
  if (rng() < 0.45) {
    const intent = legalIntent(rng) as unknown as Record<string, unknown>;
    return { intentPending: rng() < 0.5, intent, legal: true, oldOvercheck: false };
  }
  if (rng() < 0.6) {
    // 旧实现只验 sparks 是数组、wish 是字符串 —— 这些形状它会原样保留。
    const base = legalIntent(rng) as unknown as Record<string, unknown>;
    const field = pick(rng, OLD_OVERCHECK_FIELDS);
    const broken: Record<string, unknown> = {
      daoluId: pick(rng, ["", 7]),
      line: pick(rng, [null, 42]),
      ripeness: pick(rng, [Number.NaN, -1, Number.POSITIVE_INFINITY, "2"]),
      sparks: pick(rng, [["not-a-spark"], [42], null]),
      raised: pick(rng, [Number.NaN, -2, Number.POSITIVE_INFINITY, "1"]),
      responses: pick(rng, [null, 3, "accept", { accept: true }]),
      settled: pick(rng, ["false", 0, null]),
    };
    return {
      intentPending: rng() < 0.5,
      intent: { ...base, [field]: broken[field] },
      legal: false,
      oldOvercheck: true,
    };
  }
  // 任意坏形状：每个字段都可能不是契约域里的值
  return {
    intentPending: rng() < 0.5,
    intent: {
      daoluId: pick(rng, [DAOLU_ID, "", 7, undefined]),
      wish: pick(rng, ["想去看", 42, undefined]),
      line: pick(rng, ["她忽然停下。", null, 3]),
      ripeness: pick(rng, [2, 0, Number.NaN, Number.POSITIVE_INFINITY, -1, "2", undefined]),
      sparks: pick(rng, [[], ["shared"], ["shared", "omen"], ["nope"], null, [42], "shared"]),
      raised: pick(rng, [0, 1, Number.NaN, -1, "1", undefined]),
      responses: pick(rng, [[], ["accept"], ["accept", "ignore"], null, 2, "accept", { a: 1 }]),
      settled: pick(rng, [false, true, 1, "false", undefined]),
    },
    legal: false,
    oldOvercheck: false,
  };
}

function legalBond(
  intent: Record<string, unknown>,
  intentPending: boolean,
): Record<string, unknown> {
  return {
    daoluId: DAOLU_ID,
    stage: "together",
    fate: 40,
    trust: 25,
    accord: 30,
    shared: 1,
    metAt: 1,
    fallen: false,
    departed: false,
    doneEvents: [],
    pendingEventId: null,
    opportunities: 999,
    nextEventAt: 0,
    lastKind: null,
    intentPending,
    intent,
  };
}

function checkBondCase(input: BondCase, onShape?: (dropped: boolean) => void): string | null {
  setActivePinia(createPinia());
  const player = usePlayerStore();
  (player as unknown as { bond: unknown }).bond = legalBond(input.intent, input.intentPending);
  player.sanitize();

  const bond = player.bond;
  if (!bond) return "夹具失效：合法 daoluId 的道侣状态被整份丢掉";
  const got = bond.intent as BondIntent | null;
  onShape?.(!input.legal && !got);

  if (got) {
    const badField = invalidIntentField(got);
    if (badField) {
      return `意图留在存档里但字段越界：${badField} —— 消费侧会读它（${JSON.stringify(got)}）`;
    }
  } else if (input.legal) {
    return "契约域内的意图被误杀了 —— 她应当保住已经酝酿出来的话";
  }
  if (!got && bond.intentPending) {
    return "意图已作废，intentPending 仍为 true —— 下一枚合法意图一出生就会被当成「已开口」";
  }

  try {
    speakIntent();
    respondIntent("accept");
    respondIntent("ignore");
    pendingIntent();
    brewingIntent();
    currentBond();
    sparkIntent("shared");
  } catch (error) {
    return (
      `消费侧抛错：${(error as Error).message} —— 意图坏形状进到了 ` +
      `speakIntent / respondIntent / maybeEncounter 的结算链里`
    );
  }
  return null;
}

/** 收缩：删意图字段 / 收意图标志；顺序固定，最小反例可复现 */
function shrinkBondCase(input: BondCase, stillFails: (c: BondCase) => boolean): BondCase[] {
  const out: BondCase[] = [];
  for (const key of Object.keys(input.intent)) {
    const intent = { ...input.intent };
    delete intent[key];
    const next = { ...input, intent, legal: false };
    if (stillFails(next)) out.push(next);
  }
  if (input.intentPending && stillFails({ ...input, intentPending: false })) {
    out.push({ ...input, intentPending: false });
  }
  if (!input.intentPending && stillFails({ ...input, intentPending: true })) {
    out.push({ ...input, intentPending: true });
  }
  return out;
}

describe("F59 · 道侣意图的坏形状", () => {
  it("随机坏/好意图：修形后要么为空、要么逐字段合法，消费侧全不抛", () => {
    let sawLegal = false;
    let sawOldOvercheck = false;
    let sawDropped = false;
    expect(() =>
      assertProperty<BondCase>({
        name: "player.sanitize 道侣意图形",
        seed: 0x59d0_1e5,
        runs: 60,
        gen: genBondCase,
        check: (input) => {
          if (input.legal) sawLegal = true;
          if (input.oldOvercheck) sawOldOvercheck = true;
          // 观察侧：契约域外的输入修形后应当整块作废
          return checkBondCase(input, (dropped) => {
            if (dropped) sawDropped = true;
          });
        },
        shrink: shrinkBondCase,
      }),
    ).not.toThrow();
    expect(sawLegal, "随机输入里没有一份合法意图 —— 「不许误杀」这一半没被测到").toBe(true);
    expect(sawOldOvercheck, "随机输入没走到「旧实现会放行的坏形状」").toBe(true);
    expect(sawDropped, "坏意图没有被整块作废").toBe(true);
  });
});
