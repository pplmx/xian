/**
 * 设置修形 · 布尔开关只认真布尔（F41 属性化）
 *
 * ## 为什么把固定样例改写成属性
 *
 * 反例搜猎只喂了 `"off"` / `"no"` 两个字符串。本文件把七个布尔开关 ×
 * 字符串 / 数字 / null / undefined / 数组 / 对象 / NaN / ±Infinity 交给固定种子，
 * 再随机混入合法 `true` / `false`，断言：
 *
 * ```text
 *   修形后每一项都是真布尔；
 *   只有原值 === true 才保留 true（修形不是「一律归 false」）；
 *   设置页同屏两处读数同源：soundDesk.active 有限、quiet 与 active 一致、
 *   label 与两个开关说的是同一句话。
 * ```
 *
 * ## 旧实现为什么红
 *
 * `stores/settings.ts` 从前只把 `installNoticeDismissed` / `dndEvents` 收成
 * `=== true`，`musicOn / sfxOn / hapticsOn / reduceMotion / privacyAccepted`
 * 五项原样透传。坏档里字符串 `"off"` 让 `soundDesk.active =
 * Number("off")+Number("off") = NaN` —— 章首据此落进「俱静」，声道行却按 truthy
 * 写「乐 50 · 音 70」；`privacyAccepted = "no"` 还会被路由守卫当成「已同意」。
 * 随机输入里只要五项的任一项拿到非布尔，旧实现的「修形后都是布尔」就红。
 */
import { describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { useSettingsStore } from "@/stores/settings";
import { soundDesk } from "@/ui/settingsDesk";
import { assertProperty, pick } from "@/test/propertyHarness";

const BOOLEANS = [
  "musicOn",
  "sfxOn",
  "hapticsOn",
  "reduceMotion",
  "privacyAccepted",
  "installNoticeDismissed",
  "dndEvents",
] as const;

type BooleanKey = (typeof BOOLEANS)[number];

interface SettingsCase {
  /** 只包含要覆盖的字段；缺省字段保持 store 默认值 */
  raw: Partial<Record<BooleanKey, unknown>>;
}

const BAD_VALUES: readonly unknown[] = [
  "false",
  "true",
  "off",
  "no",
  0,
  1,
  -1,
  null,
  undefined,
  [],
  [true],
  {},
  { value: true },
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
];

function genSettingsCase(rng: () => number): SettingsCase {
  const raw: Partial<Record<BooleanKey, unknown>> = {};
  for (const key of BOOLEANS) {
    const roll = rng();
    if (roll < 0.25) raw[key] = true;
    else if (roll < 0.5) raw[key] = false;
    else if (roll < 0.95) raw[key] = pick(rng, BAD_VALUES);
  }
  return { raw };
}

function shrink(
  input: SettingsCase,
  stillFails: (candidate: SettingsCase) => boolean,
): SettingsCase[] {
  const observed = Object.keys(input.raw) as BooleanKey[];
  const candidates: SettingsCase[] = [{ raw: {} }];
  for (const key of observed) candidates.push({ raw: { [key]: input.raw[key] } });
  candidates.push({
    raw: Object.fromEntries(observed.map((key) => [key, null])) as SettingsCase["raw"],
  });
  return candidates.filter((candidate) => stillFails(candidate));
}

describe("设置修形 · 七个布尔开关与同屏读数", () => {
  it("F41 · 任意坏值：修成真布尔，真值只留给原值 === true，同屏读数不再打架", () => {
    let sawBad = false;
    let sawTrue = false;
    expect(() =>
      assertProperty<SettingsCase>({
        name: "settings.sanitize 布尔开关修形",
        seed: 0x41f41,
        runs: 64,
        gen: genSettingsCase,
        shrink,
        check: ({ raw }) => {
          setActivePinia(createPinia());
          const settings = useSettingsStore();
          const observed = Object.keys(raw) as BooleanKey[];
          for (const key of observed) {
            (settings as unknown as Record<string, unknown>)[key] = raw[key];
          }
          try {
            settings.sanitize();
          } catch (e) {
            return `settings.sanitize 对坏布尔抛错 —— ${(e as Error).message}`;
          }

          for (const key of observed) {
            const value = (settings as unknown as Record<string, unknown>)[key];
            if (typeof value !== "boolean") {
              sawBad = true;
              return (
                `${key} = ${JSON.stringify(raw[key])} 修形后仍不是布尔（${typeof value}）—— ` +
                `消费方会按 truthy / Number 各读各的`
              );
            }
            if (value !== (raw[key] === true)) {
              return (
                `${key} = ${JSON.stringify(raw[key])} 修形后是 ${String(value)}；` +
                `只该把原值 === true 保留为 true`
              );
            }
            if (raw[key] === true) sawTrue = true;
            if (raw[key] !== true && raw[key] !== false) sawBad = true;
          }

          const desk = soundDesk(
            settings.musicOn,
            settings.musicVol,
            settings.sfxOn,
            settings.sfxVol,
          );
          if (!Number.isFinite(desk.active)) {
            return "soundDesk.active 不是有限数 —— 章首读数会落进兜底";
          }
          if (desk.active !== Number(settings.musicOn) + Number(settings.sfxOn)) {
            return `soundDesk.active=${desk.active} 与两个开关不同源`;
          }
          if (desk.quiet !== (desk.active === 0)) {
            return "soundDesk.quiet 与 active 不同源";
          }
          const musicLabel = settings.musicOn ? `乐 ${desk.music}` : "乐静";
          const sfxLabel = settings.sfxOn ? `音 ${desk.sfx}` : "音静";
          if (desk.label !== `${musicLabel} · ${sfxLabel}`) {
            return `soundDesk.label「${desk.label}」与两个开关说的不是同一句话`;
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(sawBad, "随机输入没有一次坏布尔 —— F41 的修形分支会空转").toBe(true);
    expect(sawTrue, "随机输入没有一次合法 true —— 修形是否误改真值没有被验证").toBe(true);
  });
});
