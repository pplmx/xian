/**
 * 离线普通战的产出因子 —— 模式倍率与资源偏向都必须真的进账。
 *
 * ## 两条历史缺陷
 *
 * ① `06e11663`:离线普通战的残页写死 `wins * 0.15`,装备掉落漏乘 `modeDef.rewardMult`
 *    —— 「深入探寻(×1.4) / 涉险求机(×1.9) / 长线云游(×2.4)」的加成对离线残页与装备
 *    完全落空,只对灵石/修为两行生效;而在线 `afterWin` 把 `mode × regReward` 全折进
 *    `rewardMult` 参数。玩家挂完回来,装备/残页的量和模式无关 —— 离在线不同源。
 * ② `67168cd3`:本世资源偏向只接进了 `afterWin`;离线只有首领战走 `afterWin`,
 *    占大头的普通战按期望整段结算,一条都没乘。结果「矿脉深厚」在离线只对首领生效,
 *    归来卷轴却写着「离线已计入」。
 *
 * ## 夹具:为什么能"同一随机流、只改一个因子"
 *
 * `settleOffline` 收一个 `nowMs`,内部读模块单例 `rng` 与 pinia stores。每次运行
 * `resetPinia()` + 把单例底层 `rand` 换成固定种子 `mulberry32`(try/finally 还原),
 * 于是同一 `(seed, 时长, 玩家)` 下,普通战的胜率、事件与掉落都逐位可复现 ——
 * 两次运行只差被考察的因子(模式 / 偏向)。
 *
 * 世界用一份最小的 `mortalWorld` 夹具:只放青云山麓一个节点,`eventTags: []`。
 * 于是该地界的际遇池为空,离线回落到 `DEFAULT_OFFLINE_EVENT_IDS` 那四条通用际遇 ——
 * 它们不给残页(实测 30 个种子残页恒为 `round(wins × 0.18 × 模式倍率)`)。
 * 否则际遇残页会把「模式倍率」这条差分淹掉。非丹药偏向的两条运行共用同一随机流,
 * 通用际遇给的丹药/装备逐位相同,不会污染偏向比较;丹药偏向的随机流漂移见 ② 的注。
 *
 * ## 两条性质
 *
 * ① 模式:`残页 / 装备件数` 的「每胜场」产出,必须按 `modeDef.rewardMult` 与
 *    「寻常游历」成比例(容差只留整数取整的 `(0.5 + 0.5×倍率) / 胜场数`)。
 *    装备件数从归来卷轴的「另有 N 件寻常之物,已折作器灵尘」反推
 *    (`min(6, 件数)` 之前的总件数 = 6 + N),故不受 6 件实发上限干扰。
 * ② 偏向:只把偏向换掉,同一随机流下,**恰好**该渠道变多、其余四个渠道一分不动。
 *    这比「偏向有没有生效」更强:它同时钉住「没乘到别的渠道」与「只乘了一次」
 *    (单次 +15% 的上界是 `0.15 × 无偏向值 + 取整`,双乘会越过它)。
 *
 * 旧实现:① 的每胜场残页/装备在三个模式间完全相同;② 的五个渠道全部不动 —— 两条都当场红。
 */
import { describe, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { mulberry32, rng } from "@/utils/random";
import { gn, toNum } from "@/utils/gnum";
import { EXPLORE_BATTLE_INTERVAL, EXPLORE_MODES } from "@/data/constants";
import { BIAS_EFFECTS, type BiasChannel } from "../mortalBias";
import { settleOffline } from "../offline";
import { useAdventureStore } from "@/stores/adventure";
import { useGameStore } from "@/stores/game";
import { useInventoryStore } from "@/stores/inventory";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { assertProperty, int, shrinkNumbers } from "@/test/propertyHarness";

type ExploreMode = keyof typeof EXPLORE_MODES;
type ModeWithMult = Exclude<ExploreMode, "normal">;

const NORMAL: ExploreMode = "normal";
const MODES: ModeWithMult[] = ["deep", "risky", "prolonged"];
const BIASES = Object.keys(BIAS_EFFECTS);
/** 无偏向:不在 BIAS_EFFECTS 里,`biasChanceMult` 对未知值恒为 1 */
const NO_BIAS = "无偏向";

/**
 * 最小世界夹具:一个节点、没有场所标签。
 *
 * `placeContent` 只在 chain 里找不到节点时才回落到 `REGIONS`,这里必须**给出**节点,
 * 才能把 `eventTags` 压成空 —— 空池会让离线回落到那四条默认际遇(都不给残页)。
 */
function seedWorld(bias: string): void {
  const adventure = useAdventureStore();
  adventure.setMortalWorld({
    seed: 7,
    chain: [
      {
        nodeId: "n_qingyun",
        fromId: "qingyun",
        name: "青云山麓",
        tier: 1,
        enemies: ["e_wolf", "e_boar", "e_linghu"],
        boss: "e_wolfking",
        archetype: "beast",
        eventTags: [],
      },
    ],
    shapeId: "line",
    shapeName: "一线",
    rhythmId: "flat",
    rhythmName: "平稳",
    ruleId: "none",
    ruleName: "无",
    rules: {},
    bias,
    bossFallbackAt: [],
  });
}

const GLOBAL_RNG = rng as unknown as { rand: () => number };

interface Yield {
  wins: number;
  page: number;
  herb: number;
  ore: number;
  stone: number;
  pills: number;
  /** 普通战期望件数(含折作器灵尘的部分);取不到 = 本次没进 6 件上限 */
  equipCount: number | null;
}

function pillTotal(): number {
  const pills = useInventoryStore().pills as Record<string, number>;
  return Object.values(pills).reduce((sum, n) => sum + n, 0);
}

/** 同一 (seed, 时长, 玩家, 世界) 下只改模式与偏向跑一次;结束时无条件还原全局随机源 */
function runOffline(mode: ExploreMode, bias: string, seed: number, ms: number): Yield {
  resetPinia();
  const game = useGameStore();
  const player = usePlayerStore();
  const adventure = useAdventureStore();
  game.markStarted();
  const now = Date.now();
  const started = now - ms;
  game.lastActiveAt = started;
  game.totalPlaySec = 60 * 60; // 本日第一小时,避开跨天时序
  player.major = 2; // 筑基境:打得动一阶地界,离线胜率不随机飘
  player.exp = { m: 0, e: 0 };
  // 已靖:否则离线会补一场首领战,首领走 afterWin(旧实现那边本来就有偏向)
  adventure.markCleared("qingyun");
  seedWorld(bias);
  adventure.setSession({
    regionId: "qingyun",
    mode,
    startedAt: started,
    endsAt: started + ms,
    nextBattleAt: started + EXPLORE_BATTLE_INTERVAL * 1000,
    wins: 0,
    losses: 0,
    events: 0,
    stoneGain: gn(0),
    expGain: gn(0),
    itemGain: 0,
    wudaoGain: 0,
    dustGain: 0,
  });

  const saved = GLOBAL_RNG.rand;
  GLOBAL_RNG.rand = mulberry32(seed);
  try {
    const resources = useResourcesStore();
    const before = {
      page: resources.page,
      herb: resources.herb,
      ore: resources.ore,
      stone: toNum(resources.spiritStone),
      pills: pillTotal(),
    };
    const summary = settleOffline(now);
    if (!summary) throw new Error("离线结算返回 null(夹具:未启动/时长不足)");
    const note = summary.notes.join(" ");
    const overflow = /另有 (\d+) 件寻常之物/.exec(note);
    return {
      wins: summary.wins,
      page: resources.page - before.page,
      herb: resources.herb - before.herb,
      ore: resources.ore - before.ore,
      stone: toNum(resources.spiritStone) - before.stone,
      pills: pillTotal() - before.pills,
      equipCount: overflow ? 6 + Number(overflow[1]) : null,
    };
  } finally {
    GLOBAL_RNG.rand = saved;
  }
}

/** 取整噪声:两次 `Math.round` 的每胜场差最多是 (0.5 + 0.5×倍率) / 胜场数 */
function roundingBound(modeMult: number, winsA: number, winsB: number): number {
  return (0.5 + 0.5 * modeMult) / Math.max(1, Math.min(winsA, winsB)) + 1e-9;
}

describe("离线普通战 · 模式倍率与资源偏向真的进账", () => {
  it("① 残页与装备的每胜场产出,按模式倍率与「寻常游历」成比例", () => {
    let cursor = 0;
    expect(() =>
      assertProperty<{ seed: number; mode: ModeWithMult; ms: number }>({
        name: "离线模式倍率进残页与装备",
        runs: 12,
        gen: (rng) => {
          // 模式这一维轮转,保证三档都被覆盖;种子与时长随机
          const mode = MODES[cursor % MODES.length]!;
          cursor += 1;
          return { seed: int(rng, 1, 0x7fffffff), mode, ms: int(rng, 600_000, 14_400_000) };
        },
        // 模式是类别维,不参与数值收缩;种子与时长可以缩到更小的反例
        shrink: (input, stillFails) => shrinkNumbers(input, ["seed", "ms"], stillFails),
        check: ({ seed, mode, ms }) => {
          const normal = runOffline(NORMAL, NO_BIAS, seed, ms);
          const target = runOffline(mode, NO_BIAS, seed, ms);
          if (normal.wins === 0 || target.wins === 0) return null; // 打不过的样本不参与比例断言
          if (normal.equipCount === null || target.equipCount === null) return null; // 没进 6 件上限
          const mult = EXPLORE_MODES[mode].rewardMult;
          const bound = roundingBound(mult, normal.wins, target.wins);

          const pageUnit = normal.page / normal.wins;
          const pageTarget = target.page / target.wins;
          if (Math.abs(pageTarget - pageUnit * mult) > bound) {
            return (
              `${mode} 的残页每胜场 ${pageTarget.toFixed(4)},而 ${NORMAL} 是 ${pageUnit.toFixed(4)};` +
              `按 ×${mult} 应为 ${(pageUnit * mult).toFixed(4)}(差 ${Math.abs(pageTarget - pageUnit * mult).toFixed(4)}` +
              ` > 取整容差 ${bound.toFixed(4)})—— 残页没有乘模式倍率`
            );
          }

          const equipUnit = normal.equipCount / normal.wins;
          const equipTarget = target.equipCount / target.wins;
          if (Math.abs(equipTarget - equipUnit * mult) > bound) {
            return (
              `${mode} 的装备每胜场 ${equipTarget.toFixed(4)},而 ${NORMAL} 是 ${equipUnit.toFixed(4)};` +
              `按 ×${mult} 应为 ${(equipUnit * mult).toFixed(4)}(差 ${Math.abs(equipTarget - equipUnit * mult).toFixed(4)}` +
              ` > 取整容差 ${bound.toFixed(4)})—— 装备掉落没有乘模式倍率`
            );
          }
          return null;
        },
      }),
    ).not.toThrow();
  });

  it("② 资源偏向:对应渠道必须变多,非丹药档其余渠道一分不动", () => {
    let cursor = 0;
    const channelOf = new Map(BIASES.map((b) => [b, BIAS_EFFECTS[b]!.channel as BiasChannel]));
    const visited = new Set<string>();
    expect(() =>
      assertProperty<{ seed: number; bias: string; ms: number }>({
        name: "离线资源偏向进普通战",
        runs: 10,
        gen: (rng) => {
          // 五种偏向轮转,保证每一档都被覆盖
          const bias = BIASES[cursor % BIASES.length]!;
          cursor += 1;
          return { seed: int(rng, 1, 0x7fffffff), bias, ms: int(rng, 2_400_000, 14_400_000) };
        },
        shrink: (input, stillFails) => shrinkNumbers(input, ["seed", "ms"], stillFails),
        check: ({ seed, bias, ms }) => {
          const base = runOffline(NORMAL, NO_BIAS, seed, ms);
          const biased = runOffline(NORMAL, bias, seed, ms);
          if (base.wins === 0) return null;
          visited.add(bias);
          const hit = channelOf.get(bias)!;
          const values: Record<BiasChannel, number> = {
            stone: base.stone,
            herb: base.herb,
            ore: base.ore,
            page: base.page,
            pill: base.pills,
          };
          const quoted: Record<string, number> = {
            stone: biased.stone - base.stone,
            herb: biased.herb - base.herb,
            ore: biased.ore - base.ore,
            page: biased.page - base.page,
            pill: biased.pills - base.pills,
          };
          const labels: Record<BiasChannel, string> = {
            stone: "灵石",
            herb: "灵草",
            ore: "玄铁",
            page: "残页",
            pill: "丹药",
          };
          for (const channel of Object.keys(quoted) as BiasChannel[]) {
            const delta = quoted[channel]!;
            if (channel === hit) {
              if (delta < 1) {
                return (
                  `偏向「${bias}」应让${labels[hit]}变多,实测没有一笔增量` +
                  `(无偏向 ${values[channel]})—— 普通战没有乘 biasChanceMult`
                );
              }
              /*
               * 药气氤氲是唯一会**改变随机消耗量**的偏向:丹药条数变了,
               * 后面 `randomDropPill` 的抽取次数就变,共用随机流的事件结果随之漂移
               * (事件也会掉丹药)。故它只守「真的变多」;上界与跨渠道隔离看下面四个渠道。
               */
              if (hit === "pill") continue;
              // 单次 +15%:上界是「无偏向值 × 0.15 + 取整」;乘两次会越过
              const upper = 0.15 * values[channel]! + 1.5;
              if (delta > upper) {
                return (
                  `偏向「${bias}」把${labels[hit]}放大了 ${delta},超过单次 ×1.15 的上界` +
                  `${upper.toFixed(1)}(无偏向 ${values[channel]})—— 疑似乘了不止一次`
                );
              }
            } else if (hit !== "pill" && Math.abs(delta) > 1e-6) {
              return (
                `偏向「${bias}」只该动${labels[hit]},却让${labels[channel]}变化 ${delta}` +
                " —— 偏向接错了渠道"
              );
            }
          }
          /*
           * 丹药偏向的跨渠道差是随机流漂移,不是偏向接错:丹药条数一变,后面
           * `randomDropPill` 的抽取次数与共用随机流就跟着变。故丹药档只守「自己变多」,
           * 「只动对应渠道」由其余四个确定性渠道覆盖。
           */
          return null;
        },
      }),
    ).not.toThrow();
    expect(
      [...BIASES].filter((b) => !visited.has(b)),
      "有偏向档没被属性扫到",
    ).toEqual([]);
  });
});
