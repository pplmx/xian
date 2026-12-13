/**
 * 审计与命名 · 查不到时不许静默退回一个「看起来像答案」的默认值。
 *
 * ## 两个历史缺陷
 *
 * ① `3fe94c24`「装备档位查不到就抛」(第 396 轮)
 *    原先是 `GEAR_PROFILES.find(...) ?? GEAR_PROFILES[1]`。我拿三个想当然的 id
 *    (`poor` / `mid` / `rich`) 跑审计,三行输出**逐位相同**,差点把
 *    「贫穷与富裕装备下压制率一样」写成产品结论 —— 真正原因是三次都退回了默认档。
 *
 * ② `ab13f8d2`「39.2% 的凡界世界名标错了规则」(docs/development.md:1966)
 *    `MUTATOR_THEMES[w.ruleId] ?? "survival"` —— 17 条变数里 7 条没登记,
 *    240 座凡界里 94 座(39.2%)被命名成「生机断绝」,而同屏「命数」写着
 *    「敌人防御 +25%」。旧判据只断言 `themeName` 非空,兜底值同样非空,于是全绿。
 *
 * 属性分别守两端:不存在的档位必须**大声失败**;未登记的变数必须**老实说未知**,
 * 不许借任何一个具体主题的意象。
 */
import { expect, describe, it } from "vite-plus/test";
import { GEAR_PROFILES, gearProfile } from "../inflationAudit";
import { generateSeries } from "../mortalWorldGen";
import { worldIdentity } from "../mortalIdentity";
import { MUTATORS, MUTATOR_THEMES, THEME_IDENTITY } from "@/data/mutators";
import { assertProperty, int, pick, shrinkNumbers } from "@/test/propertyHarness";

describe("装备档位 · 查不到就抛,不静默退回默认", () => {
  it("任意不存在的 id 都抛错,且错误里列出全部现有 id(旧实现:返回 GEAR_PROFILES[1])", () => {
    const words = ["poor", "mid", "rich", "TYPICAL", "casual ", "", "__probe__", "0"];
    expect(() =>
      assertProperty<{ id: string }>({
        name: "gearProfile 未知 id 抛错",
        runs: 60,
        gen: (rng) => {
          const base = pick(rng, words);
          const suffix = int(rng, 0, 9999);
          return { id: rng() < 0.5 ? base : `${base}${suffix}` };
        },
        check: ({ id }) => {
          let message: string | null = null;
          try {
            gearProfile(id);
          } catch (e) {
            message = e instanceof Error ? e.message : String(e);
          }
          if (message === null) {
            return `gearProfile(${JSON.stringify(id)}) 没有抛错 —— 它静默退回了某个默认档,读数的人会以为在看别的档`;
          }
          for (const p of GEAR_PROFILES) {
            if (!message.includes(p.id)) {
              return `错误信息里没有列出真实档位 ${p.id},拿到错的人还得回去翻源码:${message}`;
            }
          }
          return null;
        },
        shrink: (input, stillFails) => {
          const shorter = input.id.slice(0, -1);
          return shorter.length > 0 && stillFails({ id: shorter }) ? [{ id: shorter }] : [];
        },
      }),
    ).not.toThrow();
  });
});

describe("世界身份 · 未登记的变数不许伪装成已知主题", () => {
  const base = generateSeries(1, 20260904, 1)[0]!.world;
  const themeWords = [...new Set(Object.values(THEME_IDENTITY))];

  it("随机假 ruleId:theme/themeName 为 null,世界名与摘要不含任何主题意象(旧实现:生机断绝)", () => {
    expect(() =>
      assertProperty<{ ruleId: string }>({
        name: "worldIdentity 未登记主题不伪装",
        runs: 60,
        gen: (rng) => ({ ruleId: `__probe_${int(rng, 0, 99999)}__` }),
        check: ({ ruleId }) => {
          const id = worldIdentity({ ...base, ruleId, ruleName: "未登记" });
          if (id.theme !== null) return `未登记的 ${ruleId} 被赋了主题 ${id.theme}`;
          if (id.themeName !== null) return `未登记的 ${ruleId} 被赋了意象 ${id.themeName}`;
          for (const word of themeWords) {
            if (id.name.includes(word)) {
              return `未登记的 ${ruleId} 的世界名里出现了主题意象「${word}」:${id.name}`;
            }
            if (id.summary.includes(word)) {
              return `未登记的 ${ruleId} 的世界摘要里出现了主题意象「${word}」:${id.summary}`;
            }
          }
          return null;
        },
        shrink: (input, stillFails) => {
          const shorter = input.ruleId.slice(0, -1);
          return shorter.length > 0 && stillFails({ ruleId: shorter }) ? [{ ruleId: shorter }] : [];
        },
      }),
    ).not.toThrow();
  });

  it("每条已登记变数:themeName 等于主题表,名字/摘要带对应意象(旧实现:7 条落进 survival)", () => {
    expect(() =>
      assertProperty<{ index: number }>({
        name: "worldIdentity 已登记主题逐条对得上",
        runs: MUTATORS.length,
        gen: (() => {
          let i = 0;
          return () => ({ index: i++ % MUTATORS.length });
        })(),
        check: ({ index }) => {
          const mut = MUTATORS[index]!;
          const theme = MUTATOR_THEMES[mut.id];
          if (!theme) return `${mut.id}(${mut.name})没有登记主题`;
          const want = THEME_IDENTITY[theme];
          const id = worldIdentity({ ...base, ruleId: mut.id, ruleName: mut.name });
          if (id.themeName !== want) {
            return `${mut.name}:themeName 是 ${String(id.themeName)},应为「${want}」`;
          }
          if (id.form !== "dual") {
            if (!id.name.includes(want)) {
              return `${mut.name}:世界名「${id.name}」里没有主题意象「${want}」`;
            }
            if (!id.summary.includes(want)) {
              return `${mut.name}:世界摘要「${id.summary}」里没有主题意象「${want}」`;
            }
          }
          return null;
        },
        shrink: (input, stillFails) => shrinkNumbers(input, ["index"], stillFails),
      }),
    ).not.toThrow();
  });
});
