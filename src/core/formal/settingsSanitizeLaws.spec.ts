/**
 * 形式化验证 · 设置坏档修形（7 个布尔 + 音量域 + 全字段闭合与幂等）
 *
 * ## 为什么补这一份
 *
 * `settingsSanitize.spec` 逐个举例验了「音量 / 倍速 / 主题 / smartKeep / 一次性迁移」，
 * 但它没有回答三个形式化问题：
 *
 * ```text
 *   ① 「布尔」真的只有那 7 个吗？新增一个布尔开关时，谁会提醒判据要跟着扩？
 *   ② 音量域是「任意坏值 → 0..100 有限数」吗？两位小数、字符串、±∞、对象各自归到哪？
 *   ③ 修形是不是幂等的？同一份坏档读两次、sanitize 两次，状态会不会越修越歪？
 * ```
 *
 * 本轮把 `settings.sanitize()` 的输入域显式化：7 个顶层布尔各吃 14 种坏值，
 * 两个音量各吃 24 种坏值，再把全部设置字段放进 240 组坏档组合里做闭合与幂等检查。
 *
 * ## 判据（12 条新不变量中的 ST-1~ST-3）
 *
 *   ST-1 布尔归一：7 个开关只认严格 `true`；字符串 "false"/"true"、0/1、null、
 *        undefined、对象、数组、函数一律归 `false`，`true` 保持 `true`。另用
 *        `$state` 的运行时反向扫描钉住「顶层布尔字段恰好这 7 个」——新增第 8 个布尔
 *        而没登记时，本判据立刻红。
 *   ST-2 音量域：`musicVol`/`sfxVol` 对任意坏值都落成 **有限实数且 ∈ [0,100]**；
 *        非数字/NaN/±∞ 回到默认 50 / 70；负数夹到 0、>100 夹到 100；两个字段互不串扰。
 *        判据只钉范围与有限性，**不钉整数**（坏档 50.5 会被保留，见边界 B28）。
 *   ST-3 全字段闭合 + 幂等：240 组坏档组合（音量 / 倍速 / 主题 / 7 布尔 / 上次导出 /
 *        分解档位 / smartKeep 全字段）修形后，每个字段落在各自定义域；再修一次与第一次
 *        逐字段相等（读档修形是不动点）。
 *
 * 产品源码、既有 spec 均未修改。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { mulberry32 } from "@/utils/random";
import { useSettingsStore } from "@/stores/settings";

type SettingsStore = ReturnType<typeof useSettingsStore>;

/**
 * 顶层布尔字段的**运行时**全集 —— 用 `$state` 反向扫描，而不是手写清单。
 * 手写清单会随「新加一个开关但忘了登记」静默失效；反向扫描不会。
 */
function booleanFieldsOf(state: Record<string, unknown>): string[] {
  return Object.entries(state)
    .filter(([, value]) => typeof value === "boolean")
    .map(([key]) => key)
    .sort();
}

/** 本判据登记并逐一验证的 7 个布尔开关 */
const BOOLEAN_FIELDS = [
  "musicOn",
  "sfxOn",
  "hapticsOn",
  "reduceMotion",
  "privacyAccepted",
  "installNoticeDismissed",
  "dndEvents",
] as const;

type BooleanField = (typeof BOOLEAN_FIELDS)[number];

function store(): SettingsStore {
  return useSettingsStore();
}

function assignBoolean(settings: SettingsStore, key: BooleanField, value: unknown): void {
  (settings as unknown as Record<string, unknown>)[key] = value;
}

describe("ST-1 · 7 个布尔开关只认真布尔", () => {
  const BAD_VALUES: unknown[] = [
    "false",
    "true",
    "0",
    0,
    1,
    2,
    -1,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    null,
    undefined,
    {},
    [],
    () => true,
  ];

  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("任意坏值 → false；只有 true 保持 true；$state 里的顶层布尔恰好 7 个", () => {
    const settings = store();
    // 反向扫描：new 出来的设置档，顶层布尔必须恰好是登记的 7 个
    const initial = booleanFieldsOf(settings.$state as unknown as Record<string, unknown>);
    expect(initial, "顶层布尔字段集合与登记表不一致 —— 新增/删除了开关请同步本判据").toEqual(
      [...BOOLEAN_FIELDS].sort(),
    );

    let checked = 0;
    for (const bad of BAD_VALUES) {
      for (const key of BOOLEAN_FIELDS) assignBoolean(settings, key, bad);
      settings.sanitize();
      const expected = bad === true;
      for (const key of BOOLEAN_FIELDS) {
        const value = settings[key] as unknown;
        expect(typeof value, `${key} 修形后不是布尔（输入 ${String(bad)}）`).toBe("boolean");
        expect(value, `${key} 修形结果错（输入 ${String(bad)}）`).toBe(expected);
        checked += 1;
      }
      // 幂等：再修一次不许改变任何一个布尔
      settings.sanitize();
      for (const key of BOOLEAN_FIELDS) {
        expect(settings[key], `${key} 第二次修形改变了结果`).toBe(expected);
        checked += 1;
      }
    }
    // 混合向量：每项独立修形，不互相串联
    const mixed = BOOLEAN_FIELDS.map((_, index) => index % 2 === 0);
    BOOLEAN_FIELDS.forEach((key, index) => assignBoolean(settings, key, mixed[index]));
    settings.sanitize();
    BOOLEAN_FIELDS.forEach((key, index) => {
      expect(settings[key], `${key} 在混合向量里被旁边的开关带偏`).toBe(mixed[index]);
      checked += 1;
    });

    expect(checked, "布尔检查数不足").toBeGreaterThan(200);
  });
});

describe("ST-2 · 音量域：任意坏值 → 有限且落在 [0,100]", () => {
  /**
   * 契约上的归位函数（与 settings.sanitize 同一条规则）：
   * 非数字 / 非有限 → 默认值；有限数夹到 [0,100]。
   */
  function expectedVolume(value: unknown, fallback: number): number {
    if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
    return Math.min(100, Math.max(0, value));
  }

  const BAD_VALUES: unknown[] = [
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    -1e9,
    -100.5,
    -1,
    -0,
    0,
    0.5,
    1,
    49.9,
    50,
    70,
    99.9,
    100,
    100.1,
    1e9,
    "0",
    "50",
    "loud",
    null,
    undefined,
    true,
    false,
    {},
    [],
  ];

  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("逐值归位 + 两字段互不串扰 + 幂等", () => {
    const settings = store();
    let checked = 0;
    for (const bad of BAD_VALUES) {
      settings.musicVol = bad as never;
      settings.sfxVol = bad as never;
      settings.sanitize();
      expect(Number.isFinite(settings.musicVol), `musicVol 输入 ${String(bad)} 后不是有限数`).toBe(
        true,
      );
      expect(Number.isFinite(settings.sfxVol), `sfxVol 输入 ${String(bad)} 后不是有限数`).toBe(
        true,
      );
      expect(settings.musicVol, `musicVol 输入 ${String(bad)} 的归位值错`).toBe(
        expectedVolume(bad, 50),
      );
      expect(settings.sfxVol, `sfxVol 输入 ${String(bad)} 的归位值错`).toBe(
        expectedVolume(bad, 70),
      );
      expect(settings.musicVol).toBeGreaterThanOrEqual(0);
      expect(settings.musicVol).toBeLessThanOrEqual(100);
      expect(settings.sfxVol).toBeGreaterThanOrEqual(0);
      expect(settings.sfxVol).toBeLessThanOrEqual(100);
      settings.sanitize();
      expect(settings.musicVol, "第二次修形改变了 musicVol").toBe(expectedVolume(bad, 50));
      expect(settings.sfxVol, "第二次修形改变了 sfxVol").toBe(expectedVolume(bad, 70));
      checked += 10;
    }

    // 互不串扰：一个坏、一个好
    settings.musicVol = Number.NaN;
    settings.sfxVol = 42;
    settings.sanitize();
    expect(settings.musicVol, "musicVol 修形带偏了 sfxVol").toBe(50);
    expect(settings.sfxVol, "合法的 sfxVol 被旁边的坏值带偏").toBe(42);
    settings.musicVol = 43;
    settings.sfxVol = "loud" as never;
    settings.sanitize();
    expect(settings.musicVol, "合法的 musicVol 被旁边的坏值带偏").toBe(43);
    expect(settings.sfxVol, "sfxVol 修形带偏了 musicVol").toBe(70);
    checked += 4;

    expect(checked, "音量检查数不足").toBeGreaterThan(150);
  });

  it("边界 B28：音量只保证 [0,100] 实数，不保证整数（坏档 50.5 被保留）", () => {
    const settings = store();
    settings.musicVol = 50.5 as never;
    settings.sanitize();
    expect(settings.musicVol, "小数音量被整数化了 —— 若产品决定取整，请同步 B28").toBe(50.5);
    expect(Number.isFinite(settings.musicVol)).toBe(true);
    expect(settings.musicVol).toBeGreaterThanOrEqual(0);
    expect(settings.musicVol).toBeLessThanOrEqual(100);
  });
});

describe("ST-3 · 240 组坏档组合：全字段闭合 + 修形幂等", () => {
  const rand = mulberry32(0x5eed5eed);
  const pick = <T>(pool: readonly T[]): T => pool[Math.floor(rand() * pool.length)]!;

  const VOLUME_POOL = [
    -1,
    0,
    0.5,
    50,
    100,
    150,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    "50",
    null,
    undefined,
    true,
  ] as unknown[];
  const BOOLEAN_POOL = ["false", "true", 0, 1, null, undefined, {}, [], Number.NaN, true, false];
  const SPEED_POOL = [1, 2, 4, 3, 0, -1, "2", null, undefined, Number.NaN];
  const THEME_POOL = ["auto", "light", "dark", "sepia", "", null, undefined, 1];
  const EXPORT_POOL = [0, 1, Date.now(), -5, Number.NaN, Number.POSITIVE_INFINITY, "x", null];
  const RANKS_POOL = [
    [0, 1],
    [],
    [0, 1, 2, 8],
    [Number.NaN, 2],
    null,
    undefined,
    {},
    [1.5, -2],
    "x",
    [Number.POSITIVE_INFINITY],
  ] as unknown[];
  const SMART_KEEP_POOL = [
    null,
    undefined,
    {},
    [],
    {
      enabled: true,
      minQuality: 3,
      minTier: 0,
      junkBelowLine: false,
      keepCoreAffix: true,
      keepComboPiece: true,
      keepPerfectRolls: true,
      keepSetPiece: true,
    },
    {
      enabled: "true",
      minQuality: 99,
      minTier: -5,
      junkBelowLine: "no",
      keepCoreAffix: 0,
      keepComboPiece: null,
      keepPerfectRolls: false,
      keepSetPiece: "false",
    },
    { enabled: 1, minQuality: Number.NaN, minTier: Number.POSITIVE_INFINITY },
    { enabled: null, minQuality: -3, minTier: 40 },
  ] as unknown[];

  const COMBOS = 240;

  beforeEach(() => {
    setActivePinia(createPinia());
  });

  function snapshot(settings: SettingsStore): string {
    return JSON.stringify({
      musicVol: settings.musicVol,
      sfxVol: settings.sfxVol,
      battleSpeed: settings.battleSpeed,
      theme: settings.theme,
      booleans: BOOLEAN_FIELDS.map((key) => settings[key]),
      lastExportAt: settings.lastExportAt,
      decomposeRanks: settings.decomposeRanks,
      smartKeep: settings.smartKeep,
    });
  }

  it("闭合（类型/范围/枚举）+ 二次修形状态逐字段相等", () => {
    const settings = store();
    let checks = 0;
    const offenders: string[] = [];

    for (let combo = 0; combo < COMBOS; combo += 1) {
      const raw = settings as unknown as Record<string, unknown>;
      raw.musicVol = pick(VOLUME_POOL);
      raw.sfxVol = pick(VOLUME_POOL);
      raw.battleSpeed = pick(SPEED_POOL);
      raw.theme = pick(THEME_POOL);
      for (const key of BOOLEAN_FIELDS) raw[key] = pick(BOOLEAN_POOL);
      raw.lastExportAt = pick(EXPORT_POOL);
      raw.decomposeRanks = pick(RANKS_POOL);
      raw.smartKeep = pick(SMART_KEEP_POOL);

      settings.sanitize();

      if (!Number.isFinite(settings.musicVol) || settings.musicVol < 0 || settings.musicVol > 100)
        offenders.push(`组合${combo}: musicVol=${settings.musicVol}`);
      if (!Number.isFinite(settings.sfxVol) || settings.sfxVol < 0 || settings.sfxVol > 100)
        offenders.push(`组合${combo}: sfxVol=${settings.sfxVol}`);
      if (![1, 2, 4].includes(settings.battleSpeed))
        offenders.push(`组合${combo}: battleSpeed=${settings.battleSpeed}`);
      if (!["auto", "light", "dark"].includes(settings.theme))
        offenders.push(`组合${combo}: theme=${settings.theme}`);
      for (const key of BOOLEAN_FIELDS) {
        if (typeof settings[key] !== "boolean") offenders.push(`组合${combo}: ${key} 不是布尔`);
      }
      if (!Number.isFinite(settings.lastExportAt) || settings.lastExportAt < 0)
        offenders.push(`组合${combo}: lastExportAt=${settings.lastExportAt}`);
      if (!Array.isArray(settings.decomposeRanks))
        offenders.push(`组合${combo}: decomposeRanks 不是数组`);
      else if (!settings.decomposeRanks.every((n) => typeof n === "number" && Number.isFinite(n)))
        offenders.push(`组合${combo}: decomposeRanks 含非有限数`);

      const sk = settings.smartKeep;
      if (typeof sk !== "object" || sk === null || Array.isArray(sk)) {
        offenders.push(`组合${combo}: smartKeep 不是对象`);
      } else {
        if (typeof sk.enabled !== "boolean") offenders.push(`组合${combo}: smartKeep.enabled`);
        if (!Number.isInteger(sk.minQuality) || sk.minQuality < 0 || sk.minQuality > 8)
          offenders.push(`组合${combo}: smartKeep.minQuality=${sk.minQuality}`);
        if (!Number.isInteger(sk.minTier) || sk.minTier < 0 || sk.minTier > 32)
          offenders.push(`组合${combo}: smartKeep.minTier=${sk.minTier}`);
        for (const key of [
          "junkBelowLine",
          "keepCoreAffix",
          "keepComboPiece",
          "keepPerfectRolls",
          "keepSetPiece",
        ] as const) {
          if (typeof sk[key] !== "boolean") offenders.push(`组合${combo}: smartKeep.${key}`);
        }
      }
      checks += 20;

      // 幂等：修第二次必须与第一次逐字段相等
      const first = snapshot(settings);
      settings.sanitize();
      const second = snapshot(settings);
      if (first !== second) offenders.push(`组合${combo}: 二次修形不是不动点`);
      checks += 1;
    }

    expect(offenders.slice(0, 10), `共 ${offenders.length} 条违例`).toEqual([]);
    expect(checks, "闭合检查数不足").toBeGreaterThan(4_000);
  });
});
