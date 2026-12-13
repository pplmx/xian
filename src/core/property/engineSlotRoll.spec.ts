/**
 * 引擎掷槽位 —— 不许掷到「一件模板都没有」的槽位。
 *
 * ## 由来（`a4c2ef3c`）
 *
 * 装配时对「某槽位一件装备模板都没有」(`EQUIP_SLOT_EMPTY`) 与「某层某槽位没有本层模板」
 * (`EQUIP_TIER_SLOT_GAP`) 都只给**警告** —— 内容没写全是工程中常见的中间态。但运行时
 * `generate()` 的槽位是从全部可掉落槽位里掷的,掷到空槽位就抛错:内容不全的工程会在
 * 战斗结算里随机炸掉,而崩的地方离原因很远。修法是:掷槽位只在该层**真的有内容**的
 * 槽位里掷;一个都没有才报错,且说清是「层级 N 没有任何可掉落的模板」;
 * `opts.slot` 点名空槽位仍然大声报错并指名道姓。
 *
 * ## 为什么这条能在本目录写（此前判「跨包无出口」）
 *
 * 缺陷在 `packages/engine`,但引擎的**公开装配接口**就是入口:`createEquipmentSystem(config)`
 * 收任意 `slots` / `templates`,开发期别名把 `wanxiang-engine` 指到 `packages/engine/src`。
 * 故不必改引擎源码,也不必 mock 模块 —— 给一份「部分槽位没有模板」的合法配置即可。
 * 宿主产品只用一份内容齐全的配置,所以这条属性只能在这里、用引擎自己的公开形状守。
 *
 * ## 旧实现为什么红
 *
 * 旧实现从**全部**可掉落槽位里掷;本属性的夹具给空槽位一个正常的 `dropWeight`(与有内容的
 * 槽位同权),每次 `generate` 有约 1/3 的概率掷到它并抛错。旧实现下这里的「连续多次
 * `generate` 都不许抛」当场红,反例收缩到「只有某个槽位为空」的最小配置。
 */
import { describe, expect, it } from "vite-plus/test";
import { createEquipmentSystem, createRng } from "wanxiang-engine";
import type { EquipmentConfig } from "wanxiang-engine";
import { assertProperty, int, shrinkNumbers } from "@/test/propertyHarness";

/** 三个槽位 —— 「空槽位」这一维才有意义 */
const SLOT_IDS = ["weapon", "body", "ring"] as const;
type SlotId = (typeof SLOT_IDS)[number];

/** 最小合法配置:品质只有一档、没有词条,只留「模板 × 槽位 × 层级」这一件事 */
function configWith(mask: number): EquipmentConfig {
  const templates: EquipmentConfig["templates"] = [];
  SLOT_IDS.forEach((slot, index) => {
    if ((mask & (1 << index)) === 0) return;
    // 每个有内容的槽位给两件不同层的模板,覆盖「本层、退档」两条取池路
    templates.push({ id: `${slot}_1`, name: `${slot}-1`, slot, tier: 1, base: { attack: 1 } });
    templates.push({ id: `${slot}_2`, name: `${slot}-2`, slot, tier: 2, base: { attack: 2 } });
  });
  return {
    slots: SLOT_IDS.map((id, index) => ({
      id,
      name: id,
      order: index + 1,
      // 空槽位与有内容槽位同权:旧实现下掷中它就是 1/N 概率的随机崩
      dropWeight: 1,
    })),
    qualities: [
      {
        id: "common",
        name: "凡品",
        rank: 0,
        mult: 1,
        affixes: [0, 0],
        fromTier: 1,
        toTier: 3,
        weight: 100,
      },
    ],
    templates,
    affixes: [],
    sets: [],
    power: { tierGrowth: 2 },
  };
}

interface Case {
  /** 哪几个槽位有模板(位掩码) */
  mask: number;
  /** 请求层级 */
  tier: number;
  /** 每次 `generate` 用的随机源种子 */
  seed: number;
}

/** 有内容的槽位:该槽位至少有一件模板 */
function contentSlots(mask: number): SlotId[] {
  return SLOT_IDS.filter((_slot, index) => (mask & (1 << index)) !== 0);
}

describe("引擎装备 · 掷槽位不掷空槽位", () => {
  it("部分槽位没有模板时:连续掷 12 次都不许抛,且只出有内容的槽位", () => {
    expect(() =>
      assertProperty<Case>({
        name: "引擎掷槽位不掷空槽",
        runs: 24,
        gen: (rng) => ({
          // 1..6:至少一个有内容、至少一个为空 —— 正是旧实现会随机崩的形状
          mask: int(rng, 1, 6),
          tier: int(rng, 1, 3),
          seed: int(rng, 1, 0x7fffffff),
        }),
        shrink: (input, stillFails) => shrinkNumbers(input, ["mask", "tier", "seed"], stillFails),
        check: ({ mask, tier, seed }) => {
          // 全空是另一条属性的事;这里只守「部分内容缺失」这一形状
          if (contentSlots(mask).length === 0) return null;
          const config = configWith(mask);
          const system = createEquipmentSystem(config, undefined, () => "uid");
          const allowed = new Set(contentSlots(mask));
          const byId = new Map(config.templates.map((t) => [t.id, t]));
          for (let i = 0; i < 12; i += 1) {
            let loot: { templateId: string; tier: number } | null = null;
            try {
              loot = system.generate(createRng((seed + i * 7919) >>> 0), { tier });
            } catch (error) {
              return (
                `第 ${i + 1} 次 generate 掷到了空槽位并抛错:${String(error)};` +
                `有内容的槽位=${[...allowed].join("/") || "无"},请求层级=${tier}` +
                " —— 装配时只是警告的内容缺失,不该在运行时随机崩"
              );
            }
            const template = byId.get(loot.templateId);
            if (!template) {
              return `生成了配置里不存在的模板 ${loot.templateId}`;
            }
            if (!allowed.has(template.slot as SlotId)) {
              return (
                `掷到空槽位:模板 ${template.id} 的槽位 ${template.slot} 一件模板都没有;` +
                `有内容的只有 ${[...allowed].join("/") || "无"}`
              );
            }
            if (loot.tier !== Math.max(1, tier)) {
              return `落层错位:请求层级 ${tier},实例层级 ${loot.tier}`;
            }
          }
          return null;
        },
      }),
    ).not.toThrow();
  });

  it("一个模板都没有:报错说清是「这一层没有任何可掉落的模板」", () => {
    expect(() => createEquipmentSystem(configWith(0)).generate(createRng(3), { tier: 2 })).toThrow(
      /层级 2 没有任何可掉落的模板/,
    );
  });

  it("点名一个空槽位:仍然报错,并指名道姓", () => {
    // mask=1:只有 weapon 有内容,body 为空
    expect(() =>
      createEquipmentSystem(configWith(1)).generate(createRng(5), { tier: 2, slot: "body" }),
    ).toThrow(/body/);
  });

  it("点名一个有内容的槽位:只出该槽位的东西", () => {
    const system = createEquipmentSystem(configWith(7), undefined, () => "uid");
    for (let seed = 1; seed <= 8; seed += 1) {
      expect(system.generate(createRng(seed), { tier: 2, slot: "ring" }).templateId).toMatch(
        /^ring_/,
      );
    }
  });
});
