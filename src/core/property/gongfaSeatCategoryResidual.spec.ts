/**
 * 功法席位 · 读档修形也查门类（F61 属性化）
 *
 * ## 历史缺陷（commit 306c6af0 的 F61）
 *
 * `stores/cultivation.ts` 的读档修形原先只查三件事：已学、去重、主辅同 id。它不查
 * **门类**——而门类就是席位（AGENTS.md「功法：主 / 辅 / 秘是装配规则」）：
 *
 * ```text
 *   写入口 toggleSub / applyLoadout  拒绝 main 类占辅修席、拒绝非 main 类占主修席
 *   读档入口 sanitize                只查已学 / 去重 / 主辅同 id
 * ```
 *
 * 于是坏档把主修类功法写进辅修席时，`gongfaMods` 白给一份（乃至 34 份）词条，满级
 * 分支也一并生效；反向「辅修类占主修席」则让界面盖「主修」印，而 `toggleSub` 又拒绝
 * 把它挪回辅修席。修法读入口与写入口同一套判据：`mainGongfa` 只收 `type === "main"`，
 * `subGongfa` 滤掉 `type === "main"`。
 *
 * ## 旧实现为什么红
 *
 * 生成器保证每组输入里既有「已学的 main 类功法坐在辅修席」，也有一定比例的
 * 「已学的辅修/秘术类功法坐在唯一主修席」。旧实现跑完修形后前者仍在辅修席、
 * 后者仍在主修席 —— 本属性的「门类 = 席位」两条不变量当场红。
 *
 * ## 不变量
 *
 * ```text
 *   ① 已学表：每个 id 都是真实功法，等级是 1..maxLevel 的整数
 *   ② 主修席：null，或「已学 ∧ type === "main"」
 *   ③ 辅修席：去重 ∧ 全部已学 ∧ 全部 type !== "main" ∧ 不含主修
 *   ④ 写入口对同一门功法说同一句话：任何已学的 main 类功法都塞不进辅修席
 *   ⑤ 词条账恰好等于「主修 + 各辅修」的 gongfaModsAt 合并（无幽灵来源）
 * ```
 */
import { describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { GONGFA, gongfaDef } from "@/data/gongfa";
import { mergeMods } from "@/core/statsCalc";
import { gongfaModsAt, useCultivationStore } from "@/stores/cultivation";
import { assertProperty, int, pick } from "@/test/propertyHarness";

type Rng = () => number;

const MAIN_IDS = GONGFA.filter((g) => g.type === "main").map((g) => g.id);
const SUB_IDS = GONGFA.filter((g) => g.type !== "main").map((g) => g.id);

function shuffle<T>(rng: Rng, arr: readonly T[]): T[] {
  return [...arr].sort(() => rng() - 0.5);
}

function maxLevelOf(id: string): number {
  return gongfaDef(id)?.maxLevel ?? 9;
}

interface GongfaCase {
  learned: Record<string, number>;
  main: unknown;
  subs: unknown[];
}

function genGongfaCase(rng: Rng): GongfaCase {
  const mainPool = shuffle(rng, MAIN_IDS).slice(0, 2);
  const subPool = shuffle(rng, SUB_IDS).slice(0, 3);
  const learned: Record<string, number> = {};
  for (const id of mainPool) {
    learned[id] = pick(rng, [1, 3, maxLevelOf(id), maxLevelOf(id) + 5]);
  }
  for (const id of subPool.slice(0, int(rng, 1, subPool.length))) {
    learned[id] = pick(rng, [1, 2, maxLevelOf(id), maxLevelOf(id) + 2]);
  }
  // 已登记但非正层（修形丢）、未登记 id（修形丢）
  learned[subPool[subPool.length - 1]!] = 0;
  learned["g_ghost"] = 3;

  const unlearnedMain = MAIN_IDS.find((id) => !mainPool.includes(id))!;
  const unlearnedSub = SUB_IDS.find((id) => !subPool.includes(id))!;
  const main = pick(rng, [null, mainPool[0]!, subPool[0]!, unlearnedMain, "g_ghost", 42]);

  // main 类占辅修席（挑一门已学、且不是本次主修的 main 类功法）
  const intruderMain = mainPool.find((id) => id !== main) ?? mainPool[1]!;
  const subs = shuffle(rng, [
    ...subPool.slice(0, int(rng, 0, subPool.length)),
    intruderMain,
    subPool[0]!,
    unlearnedSub,
    ...(rng() < 0.3 ? [pick(rng, [42, null, {}])] : []),
  ]);
  return { learned, main, subs };
}

function checkGongfaCase(input: GongfaCase): string | null {
  setActivePinia(createPinia());
  const cultivation = useCultivationStore();
  cultivation.learned = { ...input.learned };
  (cultivation as unknown as { mainGongfa: unknown }).mainGongfa = input.main;
  (cultivation as unknown as { subGongfa: unknown }).subGongfa = input.subs;
  cultivation.sanitize();

  for (const [id, level] of Object.entries(cultivation.learned)) {
    const def = gongfaDef(id);
    if (!def) return `未登记功法「${id}」留在已学表 —— 修形没查 id`;
    if (!Number.isInteger(level) || level < 1) {
      return `已学表里「${id}」的等级是 ${level} —— 应为 1..${def.maxLevel ?? 9} 的整数`;
    }
    if (level > (def.maxLevel ?? 9)) {
      return `已学表里「${id}」的等级 ${level} 超过上限 ${def.maxLevel ?? 9}`;
    }
  }

  if (cultivation.mainGongfa !== null) {
    const mainDef = gongfaDef(cultivation.mainGongfa);
    if (!mainDef) return `未登记功法「${cultivation.mainGongfa}」坐在主修席`;
    if (mainDef.type !== "main") {
      return (
        `「${mainDef.name}」是 ${mainDef.type} 类功法，却坐在唯一主修席 —— ` +
        `门类不是席位规则，读档与写入口必须是同一套判据`
      );
    }
    if (!(cultivation.learned[cultivation.mainGongfa] ?? 0)) {
      return `未习得的「${cultivation.mainGongfa}」坐在主修席`;
    }
  }

  if (new Set(cultivation.subGongfa).size !== cultivation.subGongfa.length) {
    return `辅修席留有重复 [${cultivation.subGongfa.join(",")}] —— 词条双计`;
  }
  for (const id of cultivation.subGongfa) {
    const def = gongfaDef(id);
    if (!def) return `未登记功法「${id}」坐在辅修席`;
    if (def.type === "main") {
      return (
        `main 类功法「${def.name}」坐在辅修席 —— 白拿一份本不该有的功法来源；` +
        `写入口 toggleSub 对同一门功法会拒绝`
      );
    }
    if (!(cultivation.learned[id] ?? 0)) return `未习得的「${id}」坐在辅修席`;
    if (id === cultivation.mainGongfa) return `「${id}」同时占主修与辅修席 —— 幽灵占席`;
  }

  // 写入口对同一门功法说同一句话：已学的 main 类功法不许塞进辅修席
  for (const id of Object.keys(cultivation.learned)) {
    if (gongfaDef(id)?.type === "main" && cultivation.toggleSub(id, 99)) {
      return `读档后 toggleSub 仍接受 main 类功法「${id}」进辅修席 —— 两个入口口径分叉`;
    }
  }

  const sources = [];
  if (cultivation.mainGongfa) {
    sources.push(
      gongfaModsAt(cultivation.mainGongfa, cultivation.learned[cultivation.mainGongfa]!),
    );
  }
  for (const id of cultivation.subGongfa) {
    sources.push(gongfaModsAt(id, cultivation.learned[id]!));
  }
  if (JSON.stringify(cultivation.gongfaMods) !== JSON.stringify(mergeMods(sources))) {
    return (
      `词条账与「主修 + 合法辅修」不等 —— ` +
      `主修=${cultivation.mainGongfa ?? "空"} 辅修=[${cultivation.subGongfa.join(",")}]`
    );
  }
  return null;
}

/** 收缩：删辅修条目 / 清主修 / 删已学条目 / 缩小等级；顺序固定 */
function shrinkGongfaCase(input: GongfaCase, stillFails: (c: GongfaCase) => boolean): GongfaCase[] {
  const out: GongfaCase[] = [];
  for (let i = 0; i < input.subs.length; i += 1) {
    const next = { ...input, subs: input.subs.filter((_, j) => j !== i) };
    if (stillFails(next)) out.push(next);
  }
  if (input.main !== null && stillFails({ ...input, main: null })) {
    out.push({ ...input, main: null });
  }
  for (const id of Object.keys(input.learned)) {
    const learned = { ...input.learned };
    delete learned[id];
    const next = { ...input, learned };
    if (stillFails(next)) out.push(next);
  }
  for (const [id, level] of Object.entries(input.learned)) {
    for (const smaller of [1, Math.trunc(level / 2)]) {
      if (smaller < 1 || smaller === level) continue;
      const learned = { ...input.learned, [id]: smaller };
      if (stillFails({ ...input, learned })) out.push({ ...input, learned });
    }
  }
  return out;
}

describe("F61 · 功法席位的门类规则", () => {
  it("随机坏档：主修类占辅修 / 辅修类占主修 / 重复 / 未学，修形后席位门类全合法", () => {
    let sawMainTypeInSubs = false;
    let sawSubTypeInMain = false;
    expect(() =>
      assertProperty<GongfaCase>({
        name: "cultivation.sanitize 功法席位门类",
        seed: 0x61f0_1e5,
        runs: 48,
        gen: genGongfaCase,
        check: (input) => {
          const learntMainInSubs = input.subs.some(
            (id) =>
              typeof id === "string" &&
              gongfaDef(id)?.type === "main" &&
              (input.learned[id] ?? 0) > 0,
          );
          if (learntMainInSubs) sawMainTypeInSubs = true;
          if (
            typeof input.main === "string" &&
            gongfaDef(input.main)?.type !== "main" &&
            gongfaDef(input.main) !== undefined &&
            (input.learned[input.main] ?? 0) > 0
          ) {
            sawSubTypeInMain = true;
          }
          return checkGongfaCase(input);
        },
        shrink: shrinkGongfaCase,
      }),
    ).not.toThrow();
    expect(sawMainTypeInSubs, "随机输入没走到「main 类功法占辅修席」—— F61 的原始反例").toBe(true);
    expect(sawSubTypeInMain, "随机输入没走到「辅修类功法占主修席」").toBe(true);
  });
});
