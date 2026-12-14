/**
 * 离线结算 · 同一段缺席只算一次,被动修行不被上限切掉。
 *
 * ## 两个历史缺陷
 *
 * ① `cc591131`「结算即盖章 —— 同一段缺席时间不可能被算两遍」
 *   盖章原本是调用方的责任(engine 结算完紧跟 `stampActive`)。谁新增调用点忘了盖章,
 *   同一段时间就结算两遍,而结算里发的是修为 / 灵石 / 材料。
 *   修法:成功路径上由 `settleOffline` 自己盖章 ——「离了多久」与「已经算过」
 *   永远是同一个事实。
 *
 * ② `50d33720`「修为与灵气不限时入账 —— 离线不再把时间切掉」
 *   旧口径把修为 / 灵气也按洞府上限结算(0 级只有 8 小时,还乘 0.9 挂机折扣):
 *   挂一周回来几乎没动。现在的口径:
 *     · 被动修行(修为 / 灵气)按真实离线时长全额结算,不打折、不封顶;
 *     · 材料 / 钻研 / 历练 / 镇压仍受洞府上限约束,并保留 0.9 折扣。
 *
 * 属性一:同一 now 连调两次,第二次必须什么都不给(旧实现会再发一份)。
 * 属性二:非满级玩家的修为增量 ≥ `cultPerSec × 可修行秒`(旧实现只有 cap×0.9;
 *   可修行秒 = min(真实离线秒, 寿元剩余)—— 寿元在缺席途中走尽时结算到那一刻
 *   为止,见 property-tests 第四十三批 / B86)。
 * 属性三(不变量守卫):时钟回拨 / 未来时间戳一分不给,且不动修为灵石。
 */
import { expect, beforeEach, describe, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { settleOffline } from "../offline";
import { useGameStore } from "@/stores/game";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useDongfuStore } from "@/stores/dongfu";
import { gn, toNum } from "@/utils/gnum";
import { AGE_YEARS_PER_HOUR } from "@/data/constants";
import { assertProperty, int, shrinkNumbers } from "@/test/propertyHarness";

const HOUR = 3600_000;

/** 一个能进离线结算的最小档:已开局、有修炼速率、洞府 0 级 */
function setup(hoursAgo: number, dongfuMansionLevel = 0): void {
  setActivePinia(createPinia());
  const game = useGameStore();
  const player = usePlayerStore();
  const resources = useResourcesStore();
  const dongfu = useDongfuStore();
  game.markStarted();
  game.totalPlaySec = 3600;
  game.lastActiveAt = Date.now() - hoursAgo * HOUR;
  player.major = 0;
  player.sub = 0;
  player.exp = gn(0);
  resources.setQi(0, player.qiCapValue);
  resources.spiritStone = gn(0);
  dongfu.setLevel("mansion", dongfuMansionLevel);
}

/** 每个属性用例都从干净 Pinia 起,避免上一个反例的结算污染下一个 */
beforeEach(() => {
  setActivePinia(createPinia());
});

describe("离线结算 · 同一段缺席只记一本账", () => {
  it("同一 now 连调两次:第二次返回 null(旧实现:没盖章,再发一份)", () => {
    expect(() =>
      assertProperty<{ hours: number; mansion: number }>({
        name: "settleOffline 结算即盖章",
        runs: 8,
        gen: (rng) => ({
          hours: int(rng, 2, 48),
          mansion: int(rng, 0, 4),
        }),
        check: ({ hours, mansion }) => {
          setup(hours, mansion);
          const now = Date.now();
          const first = settleOffline(now);
          if (first === null) return `离府 ${hours} 小时却返回 null —— 夹具没造出有效档`;
          const second = settleOffline(now);
          if (second !== null) {
            return (
              `同一 now 第二次结算仍返回了账 —— 同一段缺席被算了两遍;` +
              `第二次修为 +${toNum(second.exp)}、灵石 +${toNum(second.stone)}`
            );
          }
          return null;
        },
        shrink: (input, stillFails) => shrinkNumbers(input, ["hours", "mansion"], stillFails),
      }),
    ).not.toThrow();
  });
});

describe("离线结算 · 被动修行按真实时长全额入账", () => {
  it("修为增量 ≥ cultPerSec × 真实离线秒(旧实现:cap×0.9,挂一周几乎不动)", () => {
    expect(() =>
      assertProperty<{ hours: number; mansion: number }>({
        name: "settleOffline 修为不被离线 cap 切掉",
        runs: 8,
        gen: (rng) => ({
          hours: int(rng, 10, 200),
          mansion: int(rng, 0, 3),
        }),
        check: ({ hours, mansion }) => {
          setup(hours, mansion);
          const player = usePlayerStore();
          const rate = player.cultPerSec;
          if (!(rate > 0)) return `cultPerSec=${rate} —— 夹具没造出有效修炼速率`;
          const before = toNum(player.exp);
          /**
           * 可修行窗口:寿元在缺席途中走尽时,离线只结到那一刻(B86)。
           * 夹具默认 age=START_AGE、major=0(寿元 150 年),170h 缺席会撞上寿尽;
           * 故下界要按「真实时长与余寿取小」算,而不是无条件按真实时长。
           */
          const lifespanSec = Math.max(
            0,
            ((player.lifespanMax - player.age) / AGE_YEARS_PER_HOUR) * 3600,
          );
          const summary = settleOffline(Date.now());
          if (!summary) return `离府 ${hours} 小时却返回 null`;
          const gained = toNum(player.exp) - before;
          const expected = rate * Math.min(hours * 3600, lifespanSec);
          // 允许浮点误差;材料/事件还可能额外给修为,故只判下界
          const floor = expected * (1 - 1e-6);
          if (gained + 1e-6 < floor) {
            return (
              `离府 ${hours} 小时(洞府 ${mansion} 级):修为 +${gained.toFixed(6)},` +
              `而按 ${rate.toFixed(3)}/秒 × 可修行 ${(Math.min(hours * 3600, lifespanSec) / 3600).toFixed(2)}h 应至少 +${expected.toFixed(6)} —— ` +
              `被动修行被上限或 0.9 折扣切掉了`
            );
          }
          return null;
        },
        shrink: (input, stillFails) => shrinkNumbers(input, ["hours", "mansion"], stillFails),
      }),
    ).not.toThrow();
  });
});

describe("离线结算 · 时钟回拨是未来,不许从未来凭空取钱", () => {
  it("随机未来偏移量:返回 null,修为与灵石都不动", () => {
    expect(() =>
      assertProperty<{ futureHours: number }>({
        name: "settleOffline 未来时间戳不产出",
        runs: 20,
        gen: (rng) => ({ futureHours: int(rng, 1, 24 * 365) }),
        check: ({ futureHours }) => {
          setup(3, 0);
          const game = useGameStore();
          const player = usePlayerStore();
          const resources = useResourcesStore();
          const now = Date.now();
          game.lastActiveAt = now + futureHours * HOUR;
          const expBefore = toNum(player.exp);
          const stoneBefore = toNum(resources.spiritStone);
          const summary = settleOffline(now);
          if (summary !== null) {
            return `lastActiveAt 在未来 ${futureHours} 小时,结算却返回了一份账`;
          }
          if (toNum(player.exp) !== expBefore) return `未来时间戳还是动了修为`;
          if (toNum(resources.spiritStone) !== stoneBefore) return `未来时间戳还是动了灵石`;
          return null;
        },
        shrink: (input, stillFails) => shrinkNumbers(input, ["futureHours"], stillFails),
      }),
    ).not.toThrow();
  });
});
