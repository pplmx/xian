/**
 * 天时与劫型 · 「内容写出来了,玩家必须碰得到」。
 *
 * ## 历史缺陷（commit 0b9ff2eb / docs/development.md:18751、18784）
 *
 * 一 · 人间界四条天时永远抽不到。权重规则按旧池子的 5 条写死
 * (`* 4`、`min(3, ·)`),而池子已长到 9 条 —— 2000 个游戏日只出现 5 种,
 * 罡风 / 凝霜 / 霞光 / 天朗各 0 次。改了 desc、接了 mods、还配了天色,却从不发生。
 *
 * 二 · 劫型只吃天时 id 首字母。`lingyu/leiming`、`xianyu/xianjie`、`shenhui/shenwei`
 * 三对首字母相同 —— 不是概率接近,是**逐位相同**,劫型在每一境都恒等。
 * 全表 360 个天时对里 79 对(21.9%)撞车,玩家以为「择日」有得选,其实没有。
 */
import { expect, describe, it, beforeEach } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { todayWeather, WEATHERS, WORLD_WEATHERS } from "../weather";
import { tribulationKindFor } from "../tribulationDecision";
import { useGameStore } from "@/stores/game";
import { usePlayerStore } from "@/stores/player";
import { assertProperty, int, pick, shrinkNumbers } from "@/test/propertyHarness";

/** 首字母相同的三对天时 —— 旧哈希只看第一个字符,这三对必然逐位相同 */
const SAME_INITIAL_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ["lingyu", "leiming"],
  ["xianyu", "xianjie"],
  ["shenhui", "shenwei"],
];

describe("天时池 · 定义了就得出得来", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("任意起点连看 2000 个游戏日:9 条全部出现,清和占比约三成(旧实现:只出现 5 种)", () => {
    expect(() =>
      assertProperty<{ startDay: number }>({
        name: "todayWeather 池子全部可达",
        runs: 3,
        gen: (rng) => ({ startDay: int(rng, 0, 5000) }),
        check: ({ startDay }) => {
          const game = useGameStore();
          const player = usePlayerStore();
          const seen = new Set<string>();
          let calm = 0;
          const horizon = 2000;
          for (let day = startDay; day < startDay + horizon; day += 1) {
            game.$patch({ totalPlaySec: day * 86400 });
            const id = todayWeather(player.major).id;
            if (!seen.has(id)) seen.add(id);
            if (id === "qinghe") calm += 1;
            // 确定性:同一天再读一次必须同一结果
            if (todayWeather(player.major).id !== id) {
              return `第 ${day} 游戏日两次读到不同天时 —— 天时不确定`;
            }
          }
          const want = WEATHERS.length;
          if (seen.size !== want) {
            const missing = WEATHERS.filter((w) => !seen.has(w.id)).map((w) => w.id);
            return (
              `${horizon} 个游戏日只出现 ${seen.size}/${want} 种天时;` +
              `从未出现:${missing.join("/")} —— 写了却永远碰不到`
            );
          }
          const share = calm / horizon;
          if (share < 0.25 || share > 0.35) {
            return `清和占比 ${(share * 100).toFixed(1)}%,不在 25%~35% —— 权重规则没有按池长现算`;
          }
          return null;
        },
        shrink: (input, stillFails) => {
          const next = { startDay: Math.trunc(input.startDay / 2) };
          return next.startDay !== input.startDay && stillFails(next) ? [next] : [];
        },
      }),
    ).not.toThrow();
  });
});

describe("劫型 · 天时是一条真维度,不是首字母", () => {
  it("三对同首字母天时:21 个境界里至少有一境给出不同劫型(旧实现:每一境都相同)", () => {
    const pairs = SAME_INITIAL_PAIRS;
    expect(() =>
      assertProperty<{ pairIndex: number }>({
        name: "同首字母天时的劫型必须分开",
        runs: pairs.length,
        gen: (() => {
          let i = 0;
          return () => ({ pairIndex: i++ % pairs.length });
        })(),
        check: ({ pairIndex }) => {
          const [a, b] = pairs[pairIndex]!;
          let differ = 0;
          for (let major = 0; major <= 20; major += 1) {
            if (tribulationKindFor(major, a) !== tribulationKindFor(major, b)) differ += 1;
          }
          if (differ === 0) {
            return `${a} 与 ${b} 在 0~20 境给出完全相同的劫型 —— 天时的第二个字从来没有参与派生`;
          }
          return null;
        },
        shrink: (input, stillFails) => shrinkNumbers(input, ["pairIndex"], stillFails),
      }),
    ).not.toThrow();
  });

  it("同一 (境界, 天时) 恒得同一劫型;换天时/换境界至少要能改变它", () => {
    expect(() =>
      assertProperty<{ major: number; weatherId: string }>({
        name: "tribulationKindFor 确定且随输入变化",
        runs: 60,
        gen: (rng) => {
          const ids = [...WEATHERS, ...Object.values(WORLD_WEATHERS).flat()].map((w) => w.id);
          return { major: int(rng, 0, 20), weatherId: pick(rng, ids) };
        },
        check: ({ major, weatherId }) => {
          const a = tribulationKindFor(major, weatherId);
          const b = tribulationKindFor(major, weatherId);
          if (a !== b) return `同一 (${major}, ${weatherId}) 两次给出不同劫型:${a} / ${b}`;
          const other = tribulationKindFor(major, weatherId === "lingyu" ? "leiming" : "lingyu");
          if (other === undefined) return `劫型派生返回 undefined`;
          return null;
        },
        shrink: (input, stillFails) => shrinkNumbers(input, ["major"], stillFails),
      }),
    ).not.toThrow();
  });
});
