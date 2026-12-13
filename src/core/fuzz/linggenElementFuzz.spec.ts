/**
 * 灵根 / 五行相性 · 坏档五行 id 的定义域与三条通道的同源（F30 回归）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * 灵根亲和这条线的既有判据很密：`linggenAffinity.spec` 守 11 系的倾向/解法空间
 * 与「三处同源」（`tribulationRelief` / `reliefKinds` / `reliefElements`）；
 * `linggenGen.spec` 守随机生成的品阶与倍率；`linggenRole.spec` 守「灵根不是修速职业」；
 * `elementGains.spec` 守人物页那张收益表只读数据、认不得的 id 跳过。
 *
 * 它们都从**类型合法的 roots** 出发。漏掉的是读档修形这一层：
 *
 * ```text
 *   player.sanitize() 只判 roots[*].element 是 string,不判它是不是 ElementId
 *   → 一份导入/手改档把 "bogus" 带进来,修形后原样留着
 *   → ELEMENTS["bogus"] / ELEMENT_AFFINITY["bogus"] 全是 undefined
 *   → 人物页倾向与渡劫预览在渲染/结算时直接抛 TypeError
 * ```
 *
 * 期望口径在 `ui/lifeLinggen.ts` 与 `ui/elementGains.ts` 已经写过两次：**认不得的
 * 五行 id 只丢那一枚，余下的照常**。本文件把同一条口径补到 `player.sanitize()`
 * 与亲和消费侧（F30）。
 *
 * ## 输入空间
 *
 * `linggen.roots` ∈ {`[]`, 单枚合法根, 多枚合法根, 合法+认不得混排, 只有认不得}
 * × `element` ∈ {合法 ElementId, 未登记的串, 非串（数字/null/对象）}；
 * 对每个修形结果再跑四条真实消费侧：人物页倾向、人物页收益表、渡劫预览的
 * `currentTribulationRelief`、以及模板里那几处 `ELEMENTS[root.element]` 的取字法。
 *
 * ## 结论
 *
 * F30 已修（`stores/player.ts` 的 linggen 分支按 `ELEMENTS` 的自有键过滤，
 * 与 `ui/lifeLinggen.ts:60` 同口径）。修前 F30 那一组红在 `element` 仍是 `bogus`，
 * 且消费侧抛 `reading 'tendency'` / `reading 'kind'`。其余各条是修后仍该守的
 * 定义域与同源关系：亲和表 11 系一一对应、三条通道在全 2^11 子集上同源、
 * 多根逐项取最大（不累加）、倾向文案只给倾向不给数字。
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { bootStores, installStorage } from "@/test/specKit";
import { importSaveText } from "@/core/save";
import { clearAllSave, dropPendingWrites } from "@/utils/storage";
import { usePlayerStore } from "@/stores/player";
import { ELEMENTS } from "@/data/linggen";
import { ELEMENT_AFFINITY, NO_RELIEF, type TribulationRelief } from "@/data/linggenAffinity";
import { TRIBULATIONS } from "@/data/tribulations";
import {
  gongfaAffinity,
  fortuneAffinity,
  reliefElements,
  reliefFelt,
  reliefKinds,
  rootElements,
  tendencyLines,
  tribulationRelief,
} from "@/core/linggenAffinity";
import { currentTribulationRelief } from "@/core/tribulationDecision";
import { elementGains } from "@/ui/elementGains";

const ALL_ELEMENTS = Object.keys(ELEMENTS) as (keyof typeof ELEMENTS)[];

/** 一份合法信封,`player` 分片里塞我们要的 linggen（导入门槛只校验 player 是对象） */
function envelope(linggen: unknown): string {
  return JSON.stringify({
    game: "xuanshu",
    version: 2,
    exportedAt: Date.now(),
    data: {
      game: { started: true },
      player: { major: 3, linggen },
    },
  });
}

/** 走真实路径：导入 → 从磁盘重建 store → 启动修形（engine.start 的同一段） */
function importAndSanitize(linggen: unknown): ReturnType<typeof usePlayerStore> {
  installStorage();
  const err = importSaveText(envelope(linggen));
  expect(err, "合法信封应当通过导入门槛").toBeNull();
  bootStores();
  const player = usePlayerStore();
  player.sanitize();
  return player;
}

/** 四条真实消费侧读数 —— 与人物页/渡劫面板读的是同一批函数，不是另写一份 */
function consumersOf(player: ReturnType<typeof usePlayerStore>): {
  tendencies: number;
  gainRows: number;
  reliefThrow: string | null;
  unknownLookup: string[];
} {
  const elements = rootElements(player.linggen?.roots);
  let tendencies = 0;
  let gainRows = 0;
  let reliefThrow: string | null = null;
  const unknownLookup: string[] = [];
  tendencies = tendencyLines(elements).length;
  gainRows = elementGains(elements).length;
  try {
    for (const def of TRIBULATIONS) {
      void currentTribulationRelief(player as never, def.id);
      void tribulationRelief(elements, def.id);
    }
  } catch (e) {
    reliefThrow = (e as Error).message;
  }
  // CharacterView / CharacterSigil 模板里的取字法：ELEMENTS[root.element].char
  for (const root of player.linggen?.roots ?? []) {
    if (!ELEMENTS[root.element]) unknownLookup.push(String(root.element));
  }
  return { tendencies, gainRows, reliefThrow, unknownLookup };
}

describe("灵根 · 坏档五行 id 与修形", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    installStorage();
    dropPendingWrites();
    clearAllSave();
    setActivePinia(createPinia());
  });

  it("回归 F30：认不得的五行 id 修形时丢掉，人物页/渡劫预览消费侧不再抛", () => {
    const player = importAndSanitize({
      roots: [
        { element: "bogus", aptitude: 50 },
        { element: "fire", aptitude: 70 },
      ],
      gradeName: "真灵根",
      growthMult: 1.8,
    });

    expect(
      rootElements(player.linggen?.roots),
      "认不得的五行 id 修形后还留在灵根里 —— 人物页与渡劫预览会取到 undefined",
    ).toEqual(["fire"]);

    const seen = consumersOf(player);
    expect(seen.unknownLookup, "修形后仍有取不到 ELEMENTS 的根 —— 人物页取字处会抛").toEqual([]);
    expect(seen.reliefThrow, "渡劫预览的 currentTribulationRelief 仍在抛").toBeNull();
    expect(seen.tendencies, "人物页倾向读不出火系这一条").toBe(1);
    expect(seen.gainRows, "人物页收益表读不出火系这一行").toBe(1);
    // 火系在裂魂劫下解锁「劫威削去 1 档」—— 合法根的那一条不能连带被丢掉
    expect(currentTribulationRelief(player as never, "soulrend").burstTierBonus).toBe(1);
  });

  it("只剩认不得的 id：修形后等同无灵根，三条通道退回中性值而不是抛错", () => {
    const player = importAndSanitize({
      roots: [{ element: "nope", aptitude: 80 }, { element: 42, aptitude: 60 }, null],
      gradeName: "凡灵根",
      growthMult: 1.2,
    });
    expect(player.linggen?.roots, "认不得的根应被清成空表（无灵根是合法中性态）").toEqual([]);
    for (const def of TRIBULATIONS) {
      expect(tribulationRelief([], def.id), `${def.id} 的空灵根通道该是中性值`).toEqual(NO_RELIEF);
    }
    expect(reliefKinds([]), "无灵根不该解锁任何劫型通道").toEqual([]);
    expect(tendencyLines([]), "无灵根不编倾向").toEqual([]);
    expect(elementGains([]), "无灵根不编收益行").toEqual([]);
    expect(consumersOf(player).reliefThrow).toBeNull();
  });

  it("合法灵根修形是 no-op：一枚不丢、顺序不变、品阶名与倍率原样", () => {
    const roots = [
      { element: "metal", aptitude: 91 },
      { element: "water", aptitude: 63 },
      { element: "thunder", aptitude: 77 },
    ];
    const player = importAndSanitize({ roots, gradeName: "变异灵根", growthMult: 2.14 });
    expect(player.linggen?.roots).toEqual(roots);
    expect(player.linggen?.gradeName).toBe("变异灵根");
    expect(player.linggen?.growthMult).toBe(2.14);
  });
});

describe("亲和表 · 定义域与三条通道同源", () => {
  it("ELEMENT_AFFINITY 与 ELEMENTS 一一对应，权重是「更容易」不是「更强」", () => {
    expect(Object.keys(ELEMENT_AFFINITY).sort()).toEqual(Object.keys(ELEMENTS).sort());
    for (const el of ALL_ELEMENTS) {
      const aff = ELEMENT_AFFINITY[el];
      expect(aff.tendency.trim(), `${el} 没有倾向文案`).not.toBe("");
      expect(aff.gongfaWeight, `${el} 的同源功法权重没有让路更好走`).toBeGreaterThan(1);
      expect(aff.fortuneWeight, `${el} 的同源机缘权重没有让路更好走`).toBeGreaterThan(1);
      for (const [key, value] of Object.entries(aff.relief)) {
        expect(Number.isFinite(value), `${el}.${key} 不是有限数`).toBe(true);
        expect(value as number, `${el}.${key} 是负减免`).toBeGreaterThan(0);
        if (key === "burstTierBonus") {
          expect(Number.isInteger(value), `${el}.burstTierBonus 是档数，应为整数`).toBe(true);
        } else {
          expect(value as number, `${el}.${key} 超过 1（回拉比例越界）`).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it("2^11 个子集 × 5 种劫型：reliefFelt / reliefKinds / reliefElements 三处同源", () => {
    const kinds = TRIBULATIONS.map((t) => t.id);
    let subsetsWithRelief = 0;
    for (let mask = 0; mask < 1 << ALL_ELEMENTS.length; mask += 1) {
      const elements = ALL_ELEMENTS.filter((_, i) => mask & (1 << i));
      const kindsOf = reliefKinds(elements);
      // 多根逐项取最大（不累加）—— 独立参照直接按表算
      for (const kind of kinds) {
        const reference: TribulationRelief = {
          shieldRestore: 0,
          healRestore: 0,
          frontLoadEase: 0,
          burstTierBonus: 0,
          reductionToResist: 0,
        };
        for (const el of elements) {
          const aff = ELEMENT_AFFINITY[el];
          if (aff.kind !== null && aff.kind !== kind) continue;
          reference.shieldRestore = Math.max(
            reference.shieldRestore,
            aff.relief.shieldRestore ?? 0,
          );
          reference.healRestore = Math.max(reference.healRestore, aff.relief.healRestore ?? 0);
          reference.frontLoadEase = Math.max(
            reference.frontLoadEase,
            aff.relief.frontLoadEase ?? 0,
          );
          reference.burstTierBonus = Math.max(
            reference.burstTierBonus,
            aff.relief.burstTierBonus ?? 0,
          );
          reference.reductionToResist = Math.max(
            reference.reductionToResist,
            aff.relief.reductionToResist ?? 0,
          );
        }
        const actual = tribulationRelief(elements, kind);
        expect(actual, `[${elements.join("+") || "无根"}] × ${kind} 不是逐项取最大`).toEqual(
          reference,
        );
        const felt = reliefFelt(actual);
        expect(
          kindsOf.includes(kind),
          `[${elements.join("+")}] 的 reliefKinds 与 ${kind} 不符`,
        ).toBe(felt);
        expect(
          reliefElements(elements, kind).length > 0,
          `[${elements.join("+")}] 的 reliefElements 与 ${kind} 不符`,
        ).toBe(felt);
        if (felt) subsetsWithRelief += 1;
      }
    }
    // 防空转：非空通道必须真的出现过，否则这条判据只量到同一个中性值
    expect(subsetsWithRelief, "全部子集都没有任何解法通道 —— 判据在空转").toBeGreaterThan(100);
  });

  it("tendencyLines：每系一句、不重复、只给倾向不给数字", () => {
    const lines = tendencyLines(ALL_ELEMENTS);
    expect(lines.map((l) => l.element).sort()).toEqual([...ALL_ELEMENTS].sort());
    const texts = lines.map((l) => l.text);
    expect(new Set(texts).size, "两系的倾向文案逐字相同").toBe(texts.length);
    for (const line of lines) {
      expect(line.text.length, `${line.element} 的倾向太短，读不出牌面`).toBeGreaterThan(8);
      /*
       * 设计红线（data/linggenAffinity 的文件头）：倾向是「更容易走到哪条路」，
       * 一旦写成「+35% 参悟率」，灵根又回到拼数值的老路。数字只许留在
       * ELEMENT_AFFINITY 的字段里，由 elementGains 那一路读，不许写进倾向文案。
       */
      expect(line.text, `${line.element} 的倾向文案里出现了数字/百分数`).not.toMatch(/[0-9%×+]/);
    }
  });

  it("同源权重与「不认识就没有偏袒」：无此灵根时两条权重恒为 1", () => {
    for (const el of ALL_ELEMENTS) {
      expect(gongfaAffinity(el, [])).toBe(1);
      expect(fortuneAffinity(el, [])).toBe(1);
      expect(gongfaAffinity(el, [el])).toBe(ELEMENT_AFFINITY[el].gongfaWeight);
      expect(fortuneAffinity(el, [el])).toBe(ELEMENT_AFFINITY[el].fortuneWeight);
      // 无元素的功法/机缘（中性内容）对任何灵根都不偏袒
      expect(gongfaAffinity(undefined, [el])).toBe(1);
      expect(fortuneAffinity(undefined, [el])).toBe(1);
    }
  });
});
