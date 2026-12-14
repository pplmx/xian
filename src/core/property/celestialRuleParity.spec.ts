/**
 * 终局五天的规则文案,要对得上它的实算 —— 两个方向都查。
 *
 * ## 由来（第 425 轮,`84f9fdf5`）
 *
 * 第 399 轮修过星陨天「五条规则只说三条」。第 425 轮重扫五天,又抓到两处**方向相反**的:
 *
 * ```text
 *   万刃天  ruleText 三条里「受击反制收益极高」在 rules 里什么都没有
 *           → 说了的没做。玩家照它堆反击率,发现完全没用。
 *   无相天  ruleText 三条都没提 rules 里的 enemyExtraMods.critRate
 *           → 做了的没说。敌方会心 +12% 一直生效,玩家读那三句推不出来。
 * ```
 *
 * 不能靠数条数:一条文案可能对应 rules 里几个键,也可能对应 foes 里的东西
 * (万刃天「血厚」= shape 的 hpR 1.7)。故本属性只钉三件机器可判的事:
 *
 *   ① 每个世界至少有一条**带数**的规则 —— 全是形容就等于没说;
 *   ② 文案里出现的每个数,都能在 rules / foes 里找到同一个数
 *      (容差 1,比例与百分数互认,减量写法认 1-n);
 *   ③ 反方向:`rules` 的每个顶层标量键,至少要有一条文案提到它。
 *
 * ② 是抓手:它同时抓「说了没做」与「数写错了」;① 抓「整界全是形容」——
 * 旧万刃天/旧无相天的文案一条数都没有,故旧实现当场红在 ①。
 *
 * ## 与 `core/celestialRuleTruth.spec` 的分工
 *
 * 那份是**穷举**的五天对账(每个世界、每条文案、每个键都过一遍),是主判据;
 * 本属性把「世界 × 文案行」「世界 × 规则键」当作随机输入,失败时能收缩到具体那一行、
 * 那一个键,并断言遍历确实覆盖了五天(反空转)。两者口径一致,不是两本账。
 *
 * ## 已知边界（登记在 `docs/verification/property-tests.md` 的疑点）
 *
 * `enemyExtraMods.critRate` 这类**嵌套**键不在 ③ 的覆盖里 —— 只按顶层键查。
 * 当前数据里赤炎天(0.1)与无生天(0.1)的敌方会心确实没写进文案,但那属于
 * 「内容该不该补」的产品决定,不是本属性该替它拍板的;③ 若扫嵌套键,会把这两条判红。
 */
import { describe, expect, it } from "vite-plus/test";
import { CELESTIAL_WORLDS } from "@/data/endgame";
import { assertProperty, int, shrinkNumbers } from "@/test/propertyHarness";

type World = (typeof CELESTIAL_WORLDS)[number];

/** 从一句文案里抽出所有数字(含百分数、小数、区间两端) */
function numbersIn(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/-?\d+(?:\.\d+)?/g)) out.push(Number(m[0]));
  return out;
}

/** 把一个世界的 rules 与 foes 碾成一组可比的数(含百分数换算与减量写法) */
function implementedNumbers(world: World): number[] {
  const out = new Set<number>();
  const push = (n: unknown): void => {
    if (typeof n !== "number" || !Number.isFinite(n)) return;
    out.add(n);
    out.add(n * 100); // 比例 ↔ 百分数:0.25 ↔ 25
    out.add(n / 100);
    // 减量写法:healMult 0.65 ↔「治疗 -35%」。只对 (0,1) 的乘区成立 ——
    // 若不限范围,foes 的 speed 1.3 会顺手造出「30」,把写错的 30% 放过去(实测)。
    if (n > 0 && n < 1) out.add((1 - n) * 100);
    // 增量写法:enemyAtkMult 1.38 ↔「敌人攻击 +38%」;只对 >1 的乘区成立。
    if (n > 1) out.add((n - 1) * 100);
  };
  const walk = (o: unknown): void => {
    if (o === null || o === undefined) return;
    if (typeof o === "number") {
      push(o);
      return;
    }
    if (Array.isArray(o)) {
      for (const x of o) walk(x);
      return;
    }
    if (typeof o === "object") for (const v of Object.values(o)) walk(v);
  };
  walk(world.rules);
  for (const foe of world.foes) walk(foe);
  push((world.rules as { maxRounds?: number }).maxRounds);
  return [...out];
}

/**
 * 顶层规则键 → 文案里该出现的那句话。
 *
 * 没登记的键会让属性红:「新规则没被判据认识」要有人处理,不许静默跳过。
 * 只认顶层标量键;`*ExtraMods` 是容器,细项见文件头的「已知边界」。
 */
const KEY_WORD: Record<string, RegExp> = {
  enemyAtkMult: /敌人攻击/,
  playerAtkMult: /我方攻击/,
  healMult: /治疗/,
  enemyHpMult: /生命|血厚/,
  maxRounds: /(回合上限|上限 \d+ 回合)/,
  shieldCapRatio: /护盾/,
};

/** 顶层标量键(容器与嵌套细项不算) */
function topLevelKeys(world: World): string[] {
  return Object.entries(world.rules)
    .filter(([, value]) => typeof value === "number")
    .map(([key]) => key);
}

interface Case {
  /** 第几个世界 */
  world: number;
  /** 第几条文案 */
  line: number;
  /** 第几个顶层规则键 */
  key: number;
}

/** 反空转用:记录属性实际扫到过哪些 (世界,行) 与 (世界,键) */
const seenLines = new Set<string>();
const seenKeys = new Set<string>();

describe("终局五天 · 规则文案与实算同源", () => {
  it("五天 × 每条文案 × 每个顶层键:两个方向都不许脱节", () => {
    seenLines.clear();
    seenKeys.clear();
    expect(() =>
      assertProperty<Case>({
        name: "终局五天规则文案同源",
        runs: 240,
        gen: (rng) => {
          const world = int(rng, 0, CELESTIAL_WORLDS.length - 1);
          const w = CELESTIAL_WORLDS[world]!;
          return {
            world,
            line: int(rng, 0, w.ruleText.length - 1),
            key: int(rng, 0, Math.max(0, topLevelKeys(w).length - 1)),
          };
        },
        shrink: (input, stillFails) => shrinkNumbers(input, ["world", "line", "key"], stillFails),
        check: ({ world, line, key }) => {
          // 收缩会把数值字段减半/减一,故先归一化到合法下标(属性只关心「抽到了哪一行」)
          const normalize = (value: number, length: number): number =>
            ((Math.trunc(value) % length) + length) % length;
          const worldAt = normalize(world, CELESTIAL_WORLDS.length);
          const w = CELESTIAL_WORLDS[worldAt]!;
          const lineAt = normalize(line, w.ruleText.length);
          const text = w.ruleText[lineAt]!;
          seenLines.add(`${w.id}:${lineAt}`);
          const keyAt = normalize(key, Math.max(1, topLevelKeys(w).length));

          // ① 每个世界至少一条带数 —— 全是形容就等于没说
          const numericLines = w.ruleText.filter((t) => numbersIn(t).length > 0).length;
          if (numericLines === 0) {
            return (
              `${w.name} 的 ${w.ruleText.length} 条规则一条带数的都没有` +
              `(抽查:「${text}」)—— 玩家读不出「我在跟什么赌」`
            );
          }

          // ② 文案里的每个数,实现里都要有同一个
          const impl = implementedNumbers(w);
          for (const n of numbersIn(text)) {
            const hit = impl.some((x) => Math.abs(Math.abs(x) - Math.abs(n)) <= 1);
            if (!hit) {
              return (
                `${w.name}:「${text}」里的 ${n} 在 rules/foes 里找不到同一个数 —— ` +
                "说了的没做(或数写错了)"
              );
            }
          }

          // ③ 反过来:rules 的顶层标量键不许一条文案都不提
          const keys = topLevelKeys(w);
          if (keys.length > 0) {
            const keyName = keys[keyAt % keys.length]!;
            seenKeys.add(`${w.id}:${keyName}`);
            const word = KEY_WORD[keyName];
            if (!word) {
              return (
                `${w.name}: rules.${keyName} 生效了,而 KEY_WORD 没登记它 —— ` +
                "新规则必须有人判断「文案该怎么说」,不许静默跳过"
              );
            }
            if (!w.ruleText.some((t) => word.test(t))) {
              return (
                `${w.name}: rules.${keyName} 生效了,而 ${w.ruleText.length} 条文案一条都没提它` +
                " —— 做了的没说,玩家读不出这一条"
              );
            }
          }
          return null;
        },
      }),
    ).not.toThrow();

    // 反空转:上面 240 次必须真的把五天、每条文案、每个顶层键都扫到
    const wantLines = CELESTIAL_WORLDS.flatMap((w) => w.ruleText.map((_t, i) => `${w.id}:${i}`));
    const wantKeys = CELESTIAL_WORLDS.flatMap((w) => topLevelKeys(w).map((k) => `${w.id}:${k}`));
    expect(
      [...wantLines].filter((k) => !seenLines.has(k)),
      "有文案行没被属性扫到",
    ).toEqual([]);
    expect(
      [...wantKeys].filter((k) => !seenKeys.has(k)),
      "有规则键没被属性扫到",
    ).toEqual([]);
  });
});
