/**
 * 新增落盘字段反例搜猎（fuzz31：doneTiers / insightSettled / heritageUses）
 *
 * 输入空间是最近新增的三处落盘字段与它们的消费侧：
 *
 * ```text
 * quests.daily.doneTiers        缺失 / 对象 / 数组 / 字符串 / 标量 / 带原型键的对象；
 *                               值为 0 / 负数 / 小数 / 越界大数 / 非有限 / 字符串 / 对象 /
 *                               未知 id / 非 done id / 重复 done id
 * reincarnation.insightSettled  缺失 / false / true / 0 / 1 / 字符串 / 对象 / 数组 / null
 * reincarnation.insight         缺失 / 0 / 正数 / 负数 / 非有限 / 字符串 / 对象
 * player.heritageUses           整片非对象 / 字符串数字（含小数、超限、1e999）/ 负数 /
 *                               对象 / 数组 / 布尔 / 未知 id / 原型键
 * ```
 *
 * 本批搜出并修复 3 条（旧实现红点与故障注入见下方用例）：
 *
 * - **F85** `quests.rolloverDaily` 无条件把 `doneTiers` 置空：同一期（库的
 *   `rolloverDailyBoard` 原样返回上一期账）调用会把已成行的 tier 清掉，而 `done`
 *   仍保留 —— 已成行退回当前境界重定价。修成只有期号变化或 `done` 被清空时才清。
 * - **F86** `insightSettled` 只以 `=== true` 判已决：非布尔坏标记（`1` / `"true"` /
 *   `{}` / `[]` / `null` / `0` …）被归入「未决旧档」，`count > 0` 且 `insight` 为
 *   0 / 缺栏时凭空补出 `count × 14` 宿慧。修成严格区分缺失 / false（旧档）、true
 *   （已决）、其他存在但非 boolean（按已决处理：有效 raw insight 保留、缺/坏归 0、
 *   不补账）。
 * - **B92** `doneTiers` 修形只筛 `> 0`：小数 `1.5` 与越界 `1e308` 原样进档，已成行
 *   文案出现「灵石 33.1」/ 指数套指数的读数。修成 floor + 夹进 `(0, 20]`（实际
 *   `playerTier()` 封顶 20，见 `core/progress.ts:83`），其余坏值丢弃。
 *
 * 另外把既有边界钉成回归：旧档无 `doneTiers` 时 HomeView 回退当前层级（只影响展示，
 * 不编造已入账）；`done` 重复 id 不重复结算；`heritageUses` 的 SF-8 域与二次修形
 * 幂等；整条 `sanitizeOfflineInputs()` 在目标字段上是不动点。
 *
 * ## 运行
 *
 * `bun run test -- src/core/fuzz/newSaveFieldsFuzz.spec.ts`
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { bootStores, resetPinia } from "@/test/specKit";
import { resetSaveWorld, seedSlice } from "@/test/fuzzKit";
import { readSource } from "@/test/readSource";
import { importSanitizeAndBoot, stationErrors } from "@/core/fuzz/saveEnvelopeKit";
import { sanitizeOfflineInputs } from "@/core/offline";
import {
  dailyRowsOf,
  dailyShapeOf,
  dailyStateOf,
  rolloverDailyBoard,
  settleDailies,
} from "@/core/engineDailies";
import { playerTier, rewardTextAtTier, track } from "@/core/progress";
import { usePlayerStore } from "@/stores/player";
import { useQuestsStore } from "@/stores/quests";
import { DAILY_TASKS } from "@/data/quests";
import { HERITAGE_DEFS, heritageDef, type HeritageId } from "@/data/heritage";
import { craftGuaranteeCrafts } from "@/core/heritageEffects";
import { legacyInsightOf } from "@/data/samsara";
import { asNumberRecord } from "@/utils/saveShape";
import { mulberry32 } from "@/utils/random";
import { todayStr } from "@/utils/time";

type QuestsStore = ReturnType<typeof useQuestsStore>;
type PlayerStore = ReturnType<typeof usePlayerStore>;

const D_KILL = DAILY_TASKS.find((t) => t.id === "d_kill")!;
const HERITAGE_IDS = HERITAGE_DEFS.map((d) => d.id);
const HERITAGE_MAX = new Map(
  HERITAGE_IDS.map((id) => [id, craftGuaranteeCrafts([id as HeritageId]) || 1]),
);

/** 与 HomeView 的 `dailyDoneReward` 逐字同式：已成行按 doneTiers 折实，旧档回退当前层级 */
function doneRowReward(
  quests: QuestsStore,
  row: { id: string; reward: typeof D_KILL.reward },
): string {
  return rewardTextAtTier(row.reward, quests.daily.doneTiers?.[row.id] ?? playerTier());
}

function setDaily(quests: QuestsStore, value: unknown): void {
  quests.daily = value as unknown as QuestsStore["daily"];
}

function setReinc(player: PlayerStore, value: unknown): void {
  player.reincarnation = value as unknown as PlayerStore["reincarnation"];
}

function shown(v: unknown): string {
  try {
    return JSON.stringify(v) ?? String(v);
  } catch {
    return `[${typeof v}]`;
  }
}

function rawReincarnation(
  count: number,
  insight: unknown,
  marker?: { present: boolean; value?: unknown },
  hasInsight = true,
): Record<string, unknown> {
  const out: Record<string, unknown> = {
    count,
    daoFruit: 0,
    talents: [],
    heritage: [],
    heritageUses: {},
    lives: [],
    vow: null,
    trial: null,
    bonds: [],
    peakMajor: 0,
  };
  if (hasInsight) out.insight = insight;
  if (marker?.present) out.insightSettled = marker.value;
  return out;
}

function snapshotTargets(quests: QuestsStore, player: PlayerStore): string {
  return JSON.stringify({
    daily: quests.daily,
    counters: quests.counters,
    reincarnation: {
      count: player.reincarnation.count,
      insight: player.reincarnation.insight,
      insightSettled: player.reincarnation.insightSettled,
      heritageUses: player.reincarnation.heritageUses,
    },
  });
}

function assertDoneRowsRender(quests: QuestsStore): number {
  let rendered = 0;
  for (const row of dailyRowsOf(dailyStateOf(quests.daily), quests.counters)) {
    if (!row.done) continue;
    const text = doneRowReward(quests, row);
    expect(typeof text, `${row.id} 的已成行文案不是字符串`).toBe("string");
    expect(text, `${row.id} 的已成行文案含 NaN/Infinity/undefined`).not.toMatch(
      /NaN|Infinity|undefined/,
    );
    rendered += 1;
  }
  return rendered;
}

function assertDoneTiersDomain(quests: QuestsStore, label: string): void {
  const tiers = quests.daily.doneTiers;
  expect(tiers, `${label}: doneTiers 不是平面对象`).toBeDefined();
  expect(Array.isArray(tiers), `${label}: doneTiers 是数组`).toBe(false);
  expect(tiers !== null && typeof tiers === "object", `${label}: doneTiers 不是对象`).toBe(true);
  for (const [id, tier] of Object.entries(tiers ?? {})) {
    expect(quests.daily.done.includes(id), `${label}: 非 done id ${id} 留在 doneTiers`).toBe(true);
    expect(Number.isInteger(tier), `${label}: ${id} 的 tier 不是整数 (${String(tier)})`).toBe(true);
    expect(tier, `${label}: ${id} 的 tier 越界 (${String(tier)})`).toBeGreaterThan(0);
    expect(tier, `${label}: ${id} 的 tier 越界 (${String(tier)})`).toBeLessThanOrEqual(20);
  }
}

function assertHeritageUsesDomain(player: PlayerStore, label: string): void {
  for (const [id, value] of Object.entries(player.reincarnation.heritageUses)) {
    const def = heritageDef(id);
    expect(def, `${label}: heritageUses 含未知 id ${id}`).toBeDefined();
    expect(Number.isInteger(value), `${label}: heritageUses.${id} 非整数`).toBe(true);
    expect(value, `${label}: heritageUses.${id} 非正`).toBeGreaterThan(0);
    expect(value, `${label}: heritageUses.${id} 超上限`).toBeLessThanOrEqual(
      HERITAGE_MAX.get(id) ?? 1,
    );
  }
}

/** 旧实现逐字转录：无 floor / 无上限，Object.fromEntries 只筛 done 与 >0 */
function legacyDoneTiers(raw: unknown, done: string[]): Record<string, number> {
  return Object.fromEntries(
    Object.entries(asNumberRecord(raw, 0)).filter(([id, tier]) => done.includes(id) && tier > 0),
  );
}

/** 旧实现逐字转录（B55 前的 `insightOnSave`）：标记只以 `=== true` 判已决 */
function legacyInsightOnSave(raw: unknown, count: number, settled: boolean): number {
  const numeric = typeof raw === "number" && Number.isFinite(raw);
  if (numeric && (raw !== 0 || settled || count === 0)) return Math.max(0, raw);
  if (!settled && count > 0 && (raw === undefined || raw === 0)) return legacyInsightOf(count);
  return 0;
}

afterEach(() => {
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------
// F85：同一期 rolloverDaily 不能清掉已完成日课的 tier
// ---------------------------------------------------------------------------

describe("F85 · 日课 doneTiers 与同期换期幂等", () => {
  it("同一期调用 rolloverDaily：done / base / doneTiers 原样保留", () => {
    resetPinia();
    const quests = useQuestsStore();
    setDaily(quests, {
      date: "2026-12-15",
      base: { kills: 3 },
      done: ["d_kill"],
      doneTiers: { d_kill: 1 },
    });
    const before = JSON.parse(JSON.stringify(quests.daily)) as unknown;

    quests.rolloverDaily("2026-12-15", false);
    expect(quests.daily, "同一期 rolloverDaily 必须幂等").toEqual(before);
    expect(quests.daily.doneTiers, "已成行的 tier 被同期换期清掉").toEqual({ d_kill: 1 });
    expect(quests.daily.done, "done 仍在而 doneTiers 被清空：两栏失配").toEqual(["d_kill"]);
  });

  it("真结算后升境：同期换期不改变已成行文案；实际换期仍清空", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 12, 0, 0));
    resetPinia();
    const player = usePlayerStore();
    const quests = useQuestsStore();
    player.major = 0;
    player.sub = 0;
    setDaily(quests, { date: todayStr(), base: { kills: 0 }, done: [], doneTiers: {} });
    quests.counters = { kills: 15 };
    track("kills", 1);
    expect(quests.daily.done).toContain("d_kill");
    expect(quests.daily.doneTiers?.d_kill, "结算时应记下达成层级").toBe(playerTier());
    const paidText = rewardTextAtTier(D_KILL.reward, 1);

    player.major = 5;
    const laterTierText = rewardTextAtTier(D_KILL.reward, playerTier());
    expect(laterTierText, "前提失效：升境后文案没有变化").not.toBe(paidText);
    const row = dailyRowsOf(dailyStateOf(quests.daily), quests.counters, player.atMaxRealm).find(
      (r) => r.id === "d_kill",
    )!;
    expect(row.done).toBe(true);
    expect(doneRowReward(quests, row), "已成行应按达成时层级").toBe(paidText);

    quests.rolloverDaily(todayStr(), false);
    expect(quests.daily.doneTiers?.d_kill, "同期换期后 tier 丢了").toBe(1);
    expect(doneRowReward(quests, row), "同期换期后已成行漂到当前层级").toBe(paidText);

    quests.rolloverDaily("2026-12-16", false);
    expect(quests.daily.date).toBe("2026-12-16");
    expect(quests.daily.done).toEqual([]);
    expect(quests.daily.doneTiers, "真正换期后旧 tier 必须清空").toEqual({});
  });

  it("F85 故障注入：旧 rolloverDaily 同期清空 doneTiers", () => {
    resetPinia();
    const quests = useQuestsStore();
    setDaily(quests, {
      date: "2026-12-15",
      base: {},
      done: ["d_kill"],
      doneTiers: { d_kill: 1 },
    });
    const original = quests.rolloverDaily.bind(quests);
    quests.rolloverDaily = (period, atMaxRealm) => {
      quests.daily = {
        ...dailyShapeOf(
          rolloverDailyBoard(
            dailyStateOf(quests.daily),
            quests.counters,
            period,
            atMaxRealm ?? false,
          ),
        ),
        doneTiers: {},
      };
    };
    try {
      quests.rolloverDaily("2026-12-15", false);
      expect(quests.daily.done).toEqual(["d_kill"]);
      expect(quests.daily.doneTiers, "旧实现正是把 tier 清空").toEqual({});
    } finally {
      quests.rolloverDaily = original;
    }
  });
});

// ---------------------------------------------------------------------------
// F86：insightSettled 坏标记不得按未决旧档补账
// ---------------------------------------------------------------------------

describe("F86 · insightSettled 形状与一次性迁移", () => {
  it("非布尔坏标记：视为已决坏档，保留有效 raw、缺/坏归 0，不补 count×14", () => {
    resetPinia();
    const player = usePlayerStore();
    const BAD_MARKERS: readonly unknown[] = [
      1,
      0,
      "true",
      "false",
      "x",
      {},
      [],
      null,
      Number.NaN,
      JSON.parse('{"toString":null}'),
    ];
    const INSIGHT_CASES: ReadonlyArray<[label: string, value: unknown, expected: number]> = [
      ["有效正数 42", 42, 42],
      ["0", 0, 0],
      ["负数 -1", -1, 0],
      ["字符串 42", "42", 0],
      ["null", null, 0],
      ["缺栏", undefined, 0],
    ];
    let cells = 0;
    for (const marker of BAD_MARKERS) {
      for (const [label, insight, expected] of INSIGHT_CASES) {
        setReinc(
          player,
          rawReincarnation(3, insight, { present: true, value: marker }, insight !== undefined),
        );
        player.sanitize();
        expect(
          player.reincarnation.insight,
          `坏标记 ${shown(marker)} + insight ${label} 不应补账且应保留有效 raw`,
        ).toBe(expected);
        expect(player.reincarnation.insightSettled, "修形后迁移标记恒为 true").toBe(true);
        player.sanitize();
        expect(player.reincarnation.insight, "二次修形仍是不动点").toBe(expected);
        cells += 1;
      }
    }
    expect(cells, "坏标记 × insight 实际扫描格数").toBeGreaterThanOrEqual(
      BAD_MARKERS.length * INSIGHT_CASES.length,
    );
  });

  it("旧档缺栏 / 严格 false 仍只补一次；严格 true 已决不能补", () => {
    resetPinia();
    const player = usePlayerStore();
    const oldSaveCases: ReadonlyArray<[string, Record<string, unknown>, number]> = [
      ["缺标记 + 缺 insight", rawReincarnation(3, undefined, undefined, false), legacyInsightOf(3)],
      ["缺标记 + insight 0", rawReincarnation(3, 0), legacyInsightOf(3)],
      [
        "false + insight 0",
        rawReincarnation(3, 0, { present: true, value: false }),
        legacyInsightOf(3),
      ],
      [
        "false + 缺 insight",
        rawReincarnation(3, undefined, { present: true, value: false }, false),
        legacyInsightOf(3),
      ],
      ["缺标记 + 有效宿慧 7", rawReincarnation(3, 7), 7],
      ["false + 有效宿慧 7", rawReincarnation(3, 7, { present: true, value: false }), 7],
      ["缺标记 + count=0", rawReincarnation(0, 0), 0],
    ];
    for (const [label, raw, expected] of oldSaveCases) {
      setReinc(player, raw);
      player.sanitize();
      expect(player.reincarnation.insight, `旧档（${label}）首次修形`).toBe(expected);
      expect(player.reincarnation.insightSettled, `${label}: 修形后已决`).toBe(true);
      player.sanitize();
      expect(player.reincarnation.insight, `旧档（${label}）二次修形不得叠加`).toBe(expected);
    }

    const settledCases: ReadonlyArray<[string, Record<string, unknown>, number]> = [
      ["true + insight 0", rawReincarnation(3, 0, { present: true, value: true }), 0],
      [
        "true + 缺 insight",
        rawReincarnation(3, undefined, { present: true, value: true }, false),
        0,
      ],
      ["true + 有效宿慧 7", rawReincarnation(3, 7, { present: true, value: true }), 7],
      ["true + 坏宿慧 -1", rawReincarnation(3, -1, { present: true, value: true }), 0],
      ["true + 坏宿慧字符串", rawReincarnation(3, "42", { present: true, value: true }), 0],
    ];
    for (const [label, raw, expected] of settledCases) {
      setReinc(player, raw);
      player.sanitize();
      expect(player.reincarnation.insight, `已决（${label}）不得补账`).toBe(expected);
    }

    setReinc(player, rawReincarnation(1e308, 0, undefined, false));
    player.sanitize();
    expect(player.reincarnation.count, "前提：世数夹到 1000").toBe(1000);
    expect(player.reincarnation.insight, "旧档最大补账只发生一次").toBe(legacyInsightOf(1000));
    player.sanitize();
    expect(player.reincarnation.insight, "二次修形不在 14000 上再叠加").toBe(legacyInsightOf(1000));
  });

  it("真导入链：坏标记不补账；旧档缺栏补一次且重载不叠加", () => {
    const badMarkers: readonly unknown[] = [1, "true", {}, [], null, 0, "x"];
    for (const marker of badMarkers) {
      const err = importSanitizeAndBoot({
        game: { started: true },
        player: { major: 3, reincarnation: { count: 3, insight: 0, insightSettled: marker } },
      });
      expect(err, "导入门槛拒绝了这份坏标记档").toBeNull();
      expect(stationErrors(), "17 站修形不该报失败").toEqual([]);
      const player = usePlayerStore();
      expect(player.reincarnation.insight, `坏标记 ${shown(marker)} 不得补 count×14`).toBe(0);
      expect(player.reincarnation.insightSettled, "坏标记视为已决坏档").toBe(true);
      sanitizeOfflineInputs();
      expect(player.reincarnation.insight, "二次修形仍是 0").toBe(0);
    }

    // 有效 raw insight + 坏标记：不补账，但原值保留（42 不归 0）
    for (const marker of [1, "true", {}, null]) {
      const err = importSanitizeAndBoot({
        game: { started: true },
        player: { major: 3, reincarnation: { count: 3, insight: 42, insightSettled: marker } },
      });
      expect(err).toBeNull();
      expect(stationErrors()).toEqual([]);
      const player = usePlayerStore();
      expect(
        player.reincarnation.insight,
        `坏标记 ${shown(marker)} + insight 42 应保留 42、不补 count×14`,
      ).toBe(42);
      expect(player.reincarnation.insightSettled).toBe(true);
      sanitizeOfflineInputs();
      expect(player.reincarnation.insight, "二次修形仍是 42").toBe(42);
    }

    // 真旧档：缺 insightSettled 栏，仍按 count×14 补一次
    const err = importSanitizeAndBoot({
      game: { started: true },
      player: { major: 3, reincarnation: { count: 3 } },
    });
    expect(err).toBeNull();
    expect(stationErrors()).toEqual([]);
    const first = usePlayerStore();
    expect(first.reincarnation.insight, "缺栏旧档仍补一次").toBe(legacyInsightOf(3));
    expect(first.reincarnation.insightSettled, "补账后标记已决").toBe(true);

    const persisted = JSON.parse(JSON.stringify(first.$state)) as unknown;
    resetSaveWorld();
    seedSlice("player", persisted);
    bootStores();
    sanitizeOfflineInputs();
    const reloaded = usePlayerStore();
    expect(reloaded.reincarnation.insight, "重载后不得再补一次").toBe(legacyInsightOf(3));
    expect(reloaded.reincarnation.insightSettled).toBe(true);
  });

  it("F86 故障注入：旧标记判定把坏标记当未决补出 42", () => {
    resetPinia();
    const player = usePlayerStore();
    const raw = rawReincarnation(3, 0, { present: true, value: 1 });
    setReinc(player, raw);
    const original = player.sanitize.bind(player);
    player.sanitize = () => {
      original();
      const oldSettled = raw.insightSettled === true;
      player.reincarnation = {
        ...player.reincarnation,
        insight: legacyInsightOnSave(raw.insight, raw.count as number, oldSettled),
      };
    };
    try {
      sanitizeOfflineInputs();
      expect(player.reincarnation.insight, "旧实现把坏标记当未决，补出 count×14").toBe(42);
    } finally {
      player.sanitize = original;
    }
  });
});

// ---------------------------------------------------------------------------
// O-1：TrialPanel 无题文案读 attempts.length，不写死十六道
// ---------------------------------------------------------------------------

describe("O-1 · TrialPanel 无题文案与候选数量同源", () => {
  it("文案不再写死「十六道」，改读 attempts.length，并保留「今日无题」", () => {
    const panel = readSource("src/components/celestial/TrialPanel.vue");
    expect(panel, "无题文案写死十六道，候选上限变动会漂移").not.toContain("十六道候选");
    expect(panel, "无题文案应读 attempts.length").toContain("{{ attempts.length }} 道候选皆未成题");
    expect(panel, "无题文案应保留「今日无题」").toContain("今日无题");
    expect(panel, "候选轨迹列表仍由 attempts 驱动").toContain('v-for="a in attempts"');
  });
});

// ---------------------------------------------------------------------------
// B92：doneTiers 值域夹取与坏形状
// ---------------------------------------------------------------------------

describe("B92 · doneTiers 坏形状与值域", () => {
  it("值域：floor + 夹进 (0, 20]；非有限 / 对象 / 非 done id 丢弃", () => {
    resetPinia();
    const quests = useQuestsStore();
    const cases: ReadonlyArray<[label: string, raw: unknown, expected: number | null]> = [
      ["整数 1", 1, 1],
      ["整数 5", 5, 5],
      ["上界 20", 20, 20],
      ["越界 21", 21, 20],
      ["小数 1.5", 1.5, 1],
      ["小数 20.9", 20.9, 20],
      ["小数 21.5", 21.5, 20],
      ["小数 0.5", 0.5, null],
      ["极小正数", 5e-324, null],
      ["-0", -0, null],
      ["负数 -1", -1, null],
      ["负数 -1e9", -1e9, null],
      ["NaN", Number.NaN, null],
      ["+Infinity", Number.POSITIVE_INFINITY, null],
      ["-Infinity", Number.NEGATIVE_INFINITY, null],
      ["1e308", 1e308, 20],
      ["MAX_VALUE", Number.MAX_VALUE, 20],
      ["字符串数字", "5", null],
      ["字符串", "x", null],
      ["null", null, null],
      ["true", true, null],
      ["空数组", [], null],
      ["数字数组", [5], null],
      ["空对象", {}, null],
      ["转原始值炸弹", JSON.parse('{"toString":null}'), null],
    ];
    let checked = 0;
    for (const [label, raw, expected] of cases) {
      setDaily(quests, {
        date: "2026-12-15",
        base: {},
        done: ["d_kill", "d_up"],
        doneTiers: { d_kill: raw, d_up: 2, ghost: 5 },
      });
      quests.sanitize();
      assertDoneTiersDomain(quests, label);
      expect(quests.daily.doneTiers?.ghost, `${label}: 非 done id 该被丢掉`).toBeUndefined();
      expect(quests.daily.doneTiers?.d_up, `${label}: 其他合法记录不该被株连`).toBe(2);
      const got = quests.daily.doneTiers?.d_kill;
      if (expected === null) {
        expect(got, `${label}: 坏值该被丢弃`).toBeUndefined();
      } else {
        expect(got, `${label}: 夹取结果`).toBe(expected);
      }
      checked += 1;
    }
    expect(checked, "doneTiers 值域实际扫描格数").toBeGreaterThanOrEqual(cases.length);
  });

  it("整片坏形状：null / 数组 / 字符串 / 标量 / 手工对象都落回 {} 或不抛", () => {
    resetPinia();
    const quests = useQuestsStore();
    const shapes: ReadonlyArray<[label: string, value: unknown, expected: Record<string, number>]> =
      [
        ["缺栏", undefined, {}],
        ["null", null, {}],
        ["数组 [5]", [5], {}],
        ["字符串", "5", {}],
        ["数字", 5, {}],
        ["true", true, {}],
        ["转原始值炸弹", JSON.parse('{"toString":null}'), {}],
        [
          "带 own 原型键的对象",
          JSON.parse('{"__proto__": 5, "constructor": 7, "d_kill": 2}'),
          { d_kill: 2 },
        ],
        ["正常对象", { d_kill: 5 }, { d_kill: 5 }],
      ];
    for (const [label, value, expected] of shapes) {
      const daily: Record<string, unknown> = {
        date: "2026-12-15",
        base: {},
        done: ["d_kill"],
      };
      if (label !== "缺栏") daily.doneTiers = value;
      setDaily(quests, daily);
      expect(() => quests.sanitize(), `${label}: 修形不得抛`).not.toThrow();
      expect(quests.daily.doneTiers, `${label}: 修形结果`).toEqual(expected);
      assertDoneTiersDomain(quests, label);
      const first = JSON.stringify(quests.daily);
      quests.sanitize();
      expect(JSON.stringify(quests.daily), `${label}: 二次修形是不动点`).toBe(first);
    }
  });

  it("重复 done id 不会重复结算或重复行；doneTiers 仍按 id 去重", () => {
    resetPinia();
    const quests = useQuestsStore();
    setDaily(quests, {
      date: "2026-12-15",
      base: {},
      done: ["d_kill", "d_kill", "d_up"],
      doneTiers: { d_kill: 1, d_up: 2 },
    });
    quests.counters = { kills: 15, upgrades: 3 };
    quests.sanitize();
    const rows = dailyRowsOf(dailyStateOf(quests.daily), quests.counters);
    expect(
      rows.filter((r) => r.id === "d_kill"),
      "重复 done id 不该长成两行",
    ).toHaveLength(1);
    expect(quests.daily.doneTiers, "doneTiers 是 Record，重复 id 只剩一份").toEqual({
      d_kill: 1,
      d_up: 2,
    });
    const settled = settleDailies(dailyStateOf(quests.daily), quests.counters);
    expect(settled.settled, "已 claimed 的重复 id 不得二次结算").toEqual([]);
  });

  it("B92 故障注入：旧修形把 1.5 / 1e308 原样留下", () => {
    resetPinia();
    const quests = useQuestsStore();
    const rawTiers = { d_kill: 1.5, d_up: 1e308 };
    setDaily(quests, {
      date: "2026-12-15",
      base: {},
      done: ["d_kill", "d_up"],
      doneTiers: rawTiers,
    });
    const original = quests.sanitize.bind(quests);
    quests.sanitize = () => {
      original();
      quests.daily = { ...quests.daily, doneTiers: legacyDoneTiers(rawTiers, quests.daily.done) };
    };
    try {
      quests.sanitize();
      expect(quests.daily.doneTiers?.d_kill, "旧修形保留小数").toBe(1.5);
      expect(quests.daily.doneTiers?.d_up, "旧修形保留越界大数").toBe(1e308);
    } finally {
      quests.sanitize = original;
    }
  });
});

// ---------------------------------------------------------------------------
// HomeView 消费侧：已成行文案与 rewardTextAtTier
// ---------------------------------------------------------------------------

describe("HomeView 已成行消费侧", () => {
  it("源码绑定：已成叠按 doneTiers 折实，未做叠仍按当前层级预览", () => {
    const home = readSource("src/views/HomeView.vue");
    expect(home).toContain("quests.daily.doneTiers?.[t.id] ?? playerTier()");
    const doneAt = home.indexOf('v-for="t in dailyDoneRows"');
    expect(doneAt, "找不到已成叠").toBeGreaterThan(0);
    expect(home.slice(doneAt, doneAt + 1200), "已成叠没有读 dailyDoneReward").toContain(
      "dailyDoneReward(t)",
    );
    const pendingAt = home.indexOf('v-for="t in dailyPendingRows"');
    expect(pendingAt, "找不到未做叠").toBeGreaterThan(0);
    expect(home.slice(pendingAt, pendingAt + 600), "未做叠不该读达成时层级").toContain(
      "rewardText(t.reward)",
    );
  });

  it("修形后的任意 doneTiers 形状：已成行渲染不抛，文案不含 NaN/Infinity", () => {
    resetPinia();
    const quests = useQuestsStore();
    const player = usePlayerStore();
    player.major = 5;
    player.sub = 0;
    const rawCases: unknown[] = [
      undefined,
      null,
      [],
      "x",
      {},
      { d_kill: 1, d_up: 2 },
      { d_kill: 1.5, d_up: 1e308 },
      { d_kill: Number.NaN, d_up: Number.POSITIVE_INFINITY },
      { d_kill: -1, d_up: "5" },
      { d_kill: { toString: null } },
      { unknown: 5, d_kill: 20 },
    ];
    let rendered = 0;
    for (const raw of rawCases) {
      const daily: Record<string, unknown> = {
        date: "2026-12-15",
        base: {},
        done: ["d_kill", "d_up"],
      };
      if (raw !== undefined) daily.doneTiers = raw;
      setDaily(quests, daily);
      quests.sanitize();
      rendered += assertDoneRowsRender(quests);
    }
    expect(rendered, "没有任何已成行被渲染，消费侧判据空转").toBeGreaterThan(0);

    // rewardTextAtTier 对数字域坏值是纯函数、不抛；sanitize 已把落盘档夹回 (0,20]
    for (const tier of [Number.NaN, -Infinity, -1e9, -1, 0, 0.5, 1.5, 1e308, Infinity]) {
      expect(
        () => rewardTextAtTier(D_KILL.reward, tier),
        `tier=${String(tier)} 抛出`,
      ).not.toThrow();
    }
  });

  it("旧档无 doneTiers：修形为 {}，HomeView 回退当前层级（既有边界，只影响展示）", () => {
    resetPinia();
    const quests = useQuestsStore();
    setDaily(quests, { date: "2026-12-15", base: {}, done: ["d_kill"] });
    quests.sanitize();
    expect(quests.daily.doneTiers).toEqual({});
    const player = usePlayerStore();
    player.major = 5;
    player.sub = 0;
    const row = dailyRowsOf(dailyStateOf(quests.daily), quests.counters, player.atMaxRealm).find(
      (r) => r.id === "d_kill",
    )!;
    expect(row.done).toBe(true);
    const text = doneRowReward(quests, row);
    expect(text, "旧档缺 doneTiers 时按当前层级回退").toBe(
      rewardTextAtTier(D_KILL.reward, playerTier()),
    );
    expect(text).not.toMatch(/NaN|Infinity|undefined/);
  });
});

// ---------------------------------------------------------------------------
// heritageUses：形状闭合、消费安全与整链幂等
// ---------------------------------------------------------------------------

describe("heritageUses 形状族与 sanitizeOfflineInputs 幂等", () => {
  it("字符串数字 / 小数 / 超限 / 负数 / 对象 / 数组 / 未知 id 的值域", () => {
    resetPinia();
    const player = usePlayerStore();
    const cases: ReadonlyArray<[label: string, raw: unknown, expected: Record<string, number>]> = [
      ["整片 null", null, {}],
      ["整片数组", [2], {}],
      ["整片字符串", "2", {}],
      ["整片数字", 2, {}],
      ["字符串数字", { danxin: "2" }, { danxin: 2 }],
      ["带空白字符串", { danxin: " 2 " }, { danxin: 2 }],
      ["小数字符串", { danxin: "2.9" }, { danxin: 2 }],
      ["0.5 字符串", { danxin: "0.5" }, {}],
      ["1e999 字符串", { danxin: "1e999" }, {}],
      ["Infinity 字符串", { danxin: "Infinity" }, {}],
      ["负数字符串", { danxin: "-1" }, {}],
      ["十六进制字符串", { danxin: "0x10" }, { danxin: 3 }],
      ["空字符串", { danxin: "" }, {}],
      ["空白字符串", { danxin: " " }, {}],
      ["小数数字", { danxin: 2.9 }, { danxin: 2 }],
      ["0.5 数字", { danxin: 0.5 }, {}],
      ["超上限 4", { danxin: 4 }, { danxin: 3 }],
      ["1e308", { danxin: 1e308 }, { danxin: 3 }],
      ["负数", { danxin: -1 }, {}],
      ["NaN", { danxin: Number.NaN }, {}],
      ["Infinity", { danxin: Number.POSITIVE_INFINITY }, {}],
      ["对象值（转原始值炸弹）", { danxin: JSON.parse('{"toString":null}') }, {}],
      ["数组值", { danxin: [3] }, {}],
      ["布尔值", { danxin: true }, {}],
      [
        "带 own 原型键的对象",
        JSON.parse('{"__proto__": 5, "constructor": 9, "danxin": "2"}'),
        { danxin: 2 },
      ],
      ["其余传承上限 1", { yuanying: 5 }, { yuanying: 1 }],
      ["守拙字符串 1", { shouzhuo: "1" }, { shouzhuo: 1 }],
      ["未知 id 丢弃", { ghost: 3, danxin: 1 }, { danxin: 1 }],
      ["混合记录", { danxin: 2, yuanying: 9, shouzhuo: -1, ghost: 3 }, { danxin: 2, yuanying: 1 }],
    ];
    let checked = 0;
    for (const [label, raw, expected] of cases) {
      setReinc(player, {
        ...rawReincarnation(3, 0, { present: true, value: true }),
        heritageUses: raw,
      });
      player.sanitize();
      expect(player.reincarnation.heritageUses, `${label}: 修形值域`).toEqual(expected);
      assertHeritageUsesDomain(player, label);
      player.sanitize();
      expect(player.reincarnation.heritageUses, `${label}: 二次修形幂等`).toEqual(expected);
      checked += 1;
    }
    expect(checked, "heritageUses 值域实际扫描格数").toBeGreaterThanOrEqual(cases.length);
  });

  it("整链幂等：旧档缺栏与坏形状连修两次/三次，目标字段不变", () => {
    const err = importSanitizeAndBoot({
      game: { started: true },
      player: {
        major: 3,
        reincarnation: {
          count: 3,
          insight: 0,
          insightSettled: true,
          heritageUses: { danxin: "2", yuanying: 9, ghost: 4, shouzhuo: { toString: null } },
        },
      },
      quests: {
        daily: {
          date: "2026-12-15",
          base: {},
          done: ["d_kill"],
          doneTiers: { d_kill: 1.5, d_up: 1e308, ghost: 5 },
        },
      },
    });
    expect(err, "夹具失效：这份档应当能导入").toBeNull();
    expect(stationErrors(), "17 站修形不该报失败").toEqual([]);
    const quests = useQuestsStore();
    const player = usePlayerStore();
    expect(quests.daily.doneTiers, "目标字段修形结果").toEqual({ d_kill: 1 });
    expect(player.reincarnation.heritageUses).toEqual({ danxin: 2, yuanying: 1 });
    const first = snapshotTargets(quests, player);
    sanitizeOfflineInputs();
    expect(snapshotTargets(quests, player), "二次 sanitizeOfflineInputs 漂移").toBe(first);
    sanitizeOfflineInputs();
    expect(snapshotTargets(quests, player), "三次 sanitizeOfflineInputs 漂移").toBe(first);

    // 旧档：quests.daily 没有 doneTiers / reincarnation 没有 insightSettled
    const legacyErr = importSanitizeAndBoot({
      game: { started: true },
      player: { major: 3, reincarnation: { count: 3 } },
      quests: { daily: { date: "2026-12-15", base: { kills: 2 }, done: ["d_kill"] } },
    });
    expect(legacyErr).toBeNull();
    const legacyQuests = useQuestsStore();
    const legacyPlayer = usePlayerStore();
    expect(legacyQuests.daily.doneTiers, "旧档没有 doneTiers 栏，修形补空表").toEqual({});
    expect(legacyQuests.daily.done).toEqual(["d_kill"]);
    expect(legacyQuests.daily.base).toEqual({ kills: 2 });
    expect(legacyPlayer.reincarnation.insight, "旧档宿慧补一次").toBe(legacyInsightOf(3));
    const legacySnap = snapshotTargets(legacyQuests, legacyPlayer);
    sanitizeOfflineInputs();
    expect(snapshotTargets(legacyQuests, legacyPlayer), "旧档二次修形漂移").toBe(legacySnap);
  });
});

// ---------------------------------------------------------------------------
// 种子化整链 fuzz：三处字段交叉 + 消费侧不抛 + 不漏脏值
// ---------------------------------------------------------------------------

describe("组合坏形状 fuzz（真导入链）", () => {
  const JSON_WEIRD: readonly unknown[] = [
    null,
    true,
    false,
    0,
    -0,
    1,
    -1,
    0.5,
    1.5,
    20,
    21,
    1e308,
    "5",
    "x",
    "",
    {},
    [],
    [5],
    { toString: null },
    { 5: 1 },
  ];
  const JSON_MARKERS: readonly unknown[] = [null, true, false, 0, 1, "true", "false", {}, []];

  function pick<T>(rng: () => number, arr: readonly T[]): T {
    return arr[Math.floor(rng() * arr.length)]!;
  }

  function randomWeird(rng: () => number): unknown {
    if (rng() < 0.12) return undefined;
    return pick(rng, JSON_WEIRD);
  }

  it("160 组固定种子：修形不抛、值域闭合、HomeView 消费不抛、二次/三次幂等", () => {
    const rng = mulberry32(20261215);
    let checked = 0;
    let badMarkers = 0;
    let oldSaves = 0;
    let heritageStringNumbers = 0;
    let doneTierBadValues = 0;
    for (let i = 0; i < 160; i += 1) {
      const doneChoices = ["d_kill", "d_up", "d_break", "d_soul", "ghost"];
      const donePick = Math.floor(rng() * 5);
      const done: unknown =
        donePick === 0
          ? ["d_kill"]
          : donePick === 1
            ? ["d_kill", "d_kill"]
            : donePick === 2
              ? []
              : donePick === 3
                ? ["d_kill", "d_up"]
                : [pick(rng, doneChoices)];
      const doneTiers: Record<string, unknown> = {};
      for (const id of Array.isArray(done) ? done : []) {
        const v = randomWeird(rng);
        if (v === undefined) continue;
        if (typeof v !== "number" || !Number.isInteger(v) || v <= 0 || v > 20) {
          doneTierBadValues += 1;
        }
        doneTiers[id] = v;
      }
      if (rng() < 0.4) doneTiers.ghost = randomWeird(rng);
      if (rng() < 0.15) doneTiers["constructor"] = 5;
      const daily: Record<string, unknown> = {
        date: pick(rng, ["2026-12-15", "", 5, null]),
        base: pick(rng, [{}, { kills: 2 }, [], null]),
        done,
      };
      if (rng() < 0.8) daily.doneTiers = doneTiers;
      if (rng() < 0.06) daily.done = randomWeird(rng);

      const markerKind = Math.floor(rng() * 4);
      if (markerKind === 0) oldSaves += 1;
      else if (markerKind === 1) badMarkers += 1;
      const marker = {
        present: markerKind !== 0,
        value: markerKind === 1 ? pick(rng, JSON_MARKERS) : pick(rng, [true, false]),
      };
      const reinc: Record<string, unknown> = rawReincarnation(
        pick(rng, [0, 3, 7, 100, 1000, 1e308, -1, "3"]) as number,
        randomWeird(rng),
        marker,
        rng() < 0.85,
      );
      const uses: Record<string, unknown> = {};
      if (rng() < 0.85) {
        const useId = pick(rng, [...HERITAGE_IDS, "ghost"]);
        const useVal = randomWeird(rng);
        if (typeof useVal === "string" && useVal.trim() !== "" && Number.isFinite(Number(useVal))) {
          heritageStringNumbers += 1;
        }
        uses[useId] = useVal;
        if (rng() < 0.4) uses.ghost = randomWeird(rng);
      }
      reinc.heritageUses = rng() < 0.9 ? uses : randomWeird(rng);
      const reincShape = rng() < 0.08 ? randomWeird(rng) : reinc;

      const err = importSanitizeAndBoot({
        game: { started: true },
        quests: { daily },
        player: { major: 3, reincarnation: reincShape },
      });
      expect(err, `第 ${i} 组：合法信封不该被门槛拒绝`).toBeNull();
      expect(stationErrors(), `第 ${i} 组：17 站修形不该失败`).toEqual([]);
      const quests = useQuestsStore();
      const player = usePlayerStore();

      assertDoneTiersDomain(quests, `第 ${i} 组`);
      assertHeritageUsesDomain(player, `第 ${i} 组`);
      expect(player.reincarnation.insightSettled, `第 ${i} 组：标记恒为 true`).toBe(true);
      expect(Number.isFinite(player.reincarnation.insight), `第 ${i} 组：宿慧非有限`).toBe(true);
      expect(player.reincarnation.insight, `第 ${i} 组：宿慧为负`).toBeGreaterThan(-1);
      expect(Number.isInteger(player.reincarnation.count), `第 ${i} 组：世数非整数`).toBe(true);
      expect(player.reincarnation.count, `第 ${i} 组：世数越界`).toBeLessThanOrEqual(1000);
      assertDoneRowsRender(quests);

      const snap = snapshotTargets(quests, player);
      sanitizeOfflineInputs();
      expect(snapshotTargets(quests, player), `第 ${i} 组：二次修形漂移`).toBe(snap);
      sanitizeOfflineInputs();
      expect(snapshotTargets(quests, player), `第 ${i} 组：三次修形漂移`).toBe(snap);
      checked += 1;
    }
    expect(checked, "实际扫描组数").toBeGreaterThanOrEqual(160);
    expect(badMarkers, "输入空间没走到坏标记").toBeGreaterThan(0);
    expect(oldSaves, "输入空间没走到旧档").toBeGreaterThan(0);
    expect(heritageStringNumbers, "输入空间没走到字符串数字").toBeGreaterThan(0);
    expect(doneTierBadValues, "输入空间没走到坏 doneTiers 值").toBeGreaterThan(0);
  });
});
