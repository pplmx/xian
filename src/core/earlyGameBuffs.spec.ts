/**
 * 前期玩法 buff 闭环(Phase 28)
 *
 * 背景:悟道顿悟/洞府巡游的选项此前引用了一堆 buffId,但 buffs.ts 里全都没有
 * 对应定义,addBuff 查无此定义静默 return —— 玩家选什么都等于没选。
 * 本文件锁住两条防线:
 *  1. 数据完整性:凡选项引用的 buffId(含惩罚 type)都必须在 buffs.ts 有定义;
 *  2. 行为闭环:选顿悟真的挂上 buff、选巡游惩罚真的扣生效、qiCapPct/beastPct
 *     两个新词条真的抬高灵气上限与灵兽效果。
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vite-plus/test";
import { INJURY_DURATION } from "@/data/constants";

describe("重伤时长取自 INJURY_DURATION(常数接线)", () => {
  it("buffs.ts 的重伤时长就是那个常数", () => {
    expect(buffDef("injury")?.durationSec).toBe(INJURY_DURATION);
  });
});
import { setActivePinia, createPinia } from "pinia";
import { buffDef } from "@/data/buffs";
import { ENLIGHTENMENT_OPTIONS, CAVE_EVENT_POOL } from "@/data/earlyGame";
import { caveOptionEffectText } from "@/ui/earlyGameText";
import type { CaveEvent } from "@/types";
import { usePlayerStore } from "@/stores/player";
import { useCultivationStore } from "@/stores/cultivation";
import { resetPinia } from "@/test/specKit";

describe("前期玩法 buff 数据完整性(防「无此定义→静默空转」回潮)", () => {
  it("每一个顿悟选项引用的 buffId 都有定义", () => {
    for (const opt of ENLIGHTENMENT_OPTIONS) {
      if (opt.buffId)
        expect(
          buffDef(opt.buffId),
          `顿悟选项 ${opt.label} 的 buff ${opt.buffId} 未注册`,
        ).toBeDefined();
    }
  });

  it("每一个巡游 buff 奖励引用的 buffId 都有定义", () => {
    for (const location of Object.keys(CAVE_EVENT_POOL)) {
      for (const ev of CAVE_EVENT_POOL[location as keyof typeof CAVE_EVENT_POOL]) {
        for (const opt of ev.options) {
          if ("reward" in opt && opt.reward?.type === "buff") {
            expect(
              buffDef(opt.reward.value as string),
              `巡游「${opt.label}」的 buff ${opt.reward.value} 未注册`,
            ).toBeDefined();
          }
        }
      }
    }
  });

  it("每一个巡游惩罚 type 都有对应的惩罚 buff 定义", () => {
    for (const location of Object.keys(CAVE_EVENT_POOL)) {
      for (const ev of CAVE_EVENT_POOL[location as keyof typeof CAVE_EVENT_POOL]) {
        for (const opt of ev.options) {
          if ("penalty" in opt && opt.penalty) {
            expect(
              buffDef(`cave_penalty_${opt.penalty.type}`),
              `巡游「${opt.label}」的惩罚 ${opt.penalty.type} 未注册`,
            ).toBeDefined();
          }
        }
      }
    }
  });

  it('巡游非跳过项的数值行必报数(带数量才谈得上"选"——不能只写定性)', () => {
    for (const location of Object.keys(CAVE_EVENT_POOL)) {
      for (const ev of CAVE_EVENT_POOL[location as keyof typeof CAVE_EVENT_POOL]) {
        for (const opt of ev.options) {
          // 数字不再写在 effect 文案里(那本是手抄),改由 reward / penalty 现算 ——
          // 故「报数」这条纪律转移到现算行上,判据不放宽
          const text = caveOptionEffectText(opt);
          if (text === "无事发生") continue;
          expect(text, `巡游「${opt.label}」的数值行只写了定性,没报数`).toMatch(/\d/);
        }
      }
    }
  });

  it("锚定两条巡游报数格式(数量 + 时长),防回潮", () => {
    const optOf = (
      loc: keyof typeof CAVE_EVENT_POOL,
      evIdx: number,
      optIdx: number,
    ): CaveEvent["options"][number] => CAVE_EVENT_POOL[loc][evIdx]!.options[optIdx]!;
    expect(caveOptionEffectText(optOf("field", 0, 0))).toBe("修为 +50");
    expect(caveOptionEffectText(optOf("furnace", 0, 1))).toBe("修炼速度 +20% · 一盏茶(10 分钟)");
    expect(caveOptionEffectText(optOf("garden", 0, 0))).toBe("灵草 +3");
  });
});

describe("悟道顿悟选择实际生效(修复前是纯空转)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.spyOn(Math, "random").mockReturnValue(0.01); // 触发 8% 判定 + 锁定首个选项 = 静心凝神
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("选「静心凝神」挂上 enlighten_cult,修炼速度加成 20%", async () => {
    const { mayTriggerEnlightenment, getCurrentEnlightenment, chooseEnlightenment } =
      await import("./earlyGameService");
    mayTriggerEnlightenment();
    expect(getCurrentEnlightenment()).not.toBeNull();
    // mock 0.01 下第一个选项是 ENLIGHTENMENT_OPTIONS[0]「静心凝神」
    const cult = useCultivationStore();
    chooseEnlightenment(0);
    expect(
      cult.buffs.find((b) => b.defId === "enlighten_cult"),
      "顿悟选择的 buff 应当真的挂上",
    ).toBeDefined();
    expect(cult.buffMods.cultivationSpeed).toBeCloseTo(0.2);
  });

  it("选「灵机一动」走即时奖励,悟道点 +5", async () => {
    // 独立模块实例:顿悟冷却 5 分钟,不 resetModules 会被上次触发挡住
    vi.resetModules();
    vi.spyOn(Math, "random")
      .mockReturnValueOnce(0.01) // 触发判定
      .mockReturnValueOnce(0.95) // 池尾 → 灵机一动
      .mockReturnValueOnce(0.95) // → 吐纳有序
      .mockReturnValueOnce(0.95); // → 悟透瓶颈
    const { mayTriggerEnlightenment, chooseEnlightenment } = await import("./earlyGameService");
    const { useResourcesStore } = await import("@/stores/resources");
    mayTriggerEnlightenment();
    chooseEnlightenment(0);
    expect(useResourcesStore().wudao).toBe(5);
  });
});

describe("洞府巡游选择真正结算(修复前 buff 与惩罚都等于没选)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.spyOn(Math, "random").mockReturnValue(0.01); // 地点锁定 field,可预测选项下标
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("选「强行吸收」挂上惩罚 buff,修炼速度 -15% 生效", async () => {
    const { mayTriggerCaveEvent, chooseCaveOption } = await import("./earlyGameService");
    expect(mayTriggerCaveEvent()).not.toBeNull();
    const cult = useCultivationStore();
    chooseCaveOption(1); // field_1 的「强行吸收」:奖励修为 + 惩罚 cultivationSpeed
    expect(
      cult.buffs.find((b) => b.defId === "cave_penalty_cultivationSpeed"),
      "巡游惩罚应当真的挂上",
    ).toBeDefined();
    expect(cult.buffMods.cultivationSpeed).toBeCloseTo(-0.15);
  });
});

describe("qiCapPct / beastPct 接线(修复阵法 / 安抚灵兽语出必践)", () => {
  beforeEach(resetPinia);

  it("cave_array_qicap buff 抬高灵气上限(炼气·零级聚灵阵:100 → 125)", () => {
    const player = usePlayerStore();
    const cultivation = useCultivationStore();
    expect(player.qiCapValue).toBe(100);
    cultivation.addBuff("cave_array_qicap", Date.now());
    expect(player.qiCapValue).toBe(125);
  });

  it("cave_garden_pet buff 放大灵兽效果(零级灵兽园:0.10 → 0.13)", () => {
    const player = usePlayerStore();
    const cultivation = useCultivationStore();
    // 直写槽位：本条测的是 beastPct 放大面板读数，不测唤伴入口（B82 的拥有性守卫）
    player.petId = "pet_qingyu"; // mods: explorationSpeed 0.1,此刻无其他来源
    expect(player.finalStats.mods.explorationSpeed).toBeCloseTo(0.1);
    cultivation.addBuff("cave_garden_pet", Date.now());
    expect(player.finalStats.mods.explorationSpeed).toBeCloseTo(0.13);
  });
});
