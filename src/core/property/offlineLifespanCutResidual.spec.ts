/**
 * B86 · 寿元在缺席途中走尽时，离线只结到「油尽灯枯那一刻」（种子化属性）
 *
 * ## 历史缺陷（commit `cf448c45` 修复，第三十一组搜出）
 *
 * 在线每一拍是「先产出 → `addAge` → `checkDeath`」，到点即停；旧离线整段只
 * `addAge` 一次、**从不判死**，寿终之后的时间还在修行。同一段现实时间，开着
 * 页面已经入轮回，关掉页面却多拿一截：余寿 2 年 + 缺席 10h，在线灵草 60 且已死，
 * 旧离线灵草 270、`dead=false`。
 *
 * 修法（`core/offline.ts`）：先把可结算窗口截到 `lifespanSec`，修为 / 灵气 /
 * 材料 / 钻研 / 镇压 / 历练都按 `settleSec = min(dtSec, lifespanSec)` 结算，
 * `addAge` 只走到那一刻，再按同一条 `age ≥ lifespanMax` 判死；归来卷轴说明
 * 「寿元在途中走尽」。
 *
 * ## 属性（变形性质：整段 = 截到寿尽那一刻的整段）
 *
 * ```text
 * 同一初态、同一套洞府等级，结算「缺席 A 秒」与结算「min(A, 余寿) 秒」必须得到：
 * ① 逐项资源相同（修为 / 灵气 / 灵石 / 灵草 / 玄铁 / 残页 / 尘 / 悟道）；
 * ② 同一套年岁与生死：寿尽 ⇔ A ≥ 余寿，且年岁停在寿限；
 * ③ 寿尽时归来卷轴点名「寿元在途中走尽」。
 * ```
 *
 * 这条性质不读实现里的窗口变量：截到寿尽那一刻是**定义**，不是复述。旧实现
 * ① 会把 A 秒全结出去（多出的生产直接体现在资源差上）、② 又永远不判死。
 *
 * ## 输入空间
 *
 * ```text
 * major     0..20（寿限与建筑产出随境界变化，不手抄寿限表）
 * 余寿      600s..6h（保证两次结算都越过 OFFLINE_MODAL_MIN_SECONDS，成就账一致）
 * 额外缺席  -3h..24h（负值覆盖「余寿还够」的正常档，正值覆盖寿尽）
 * 洞府      0..4 级 × 灵田 0..5 级（让材料产出 > 0，比较才有判别力）
 * 随机种子  由属性名派生（`assertProperty`），失败可单文件复现
 * ```
 *
 * ## 运行
 *
 * `bun run test -- src/core/property/offlineLifespanCutResidual.spec.ts`
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { AGE_YEARS_PER_HOUR } from "@/data/constants";
import { toNum } from "@/utils/gnum";
import { assertProperty, int, shrinkNumbers } from "@/test/propertyHarness";
import { settleOffline } from "../offline";
import { useDongfuStore } from "@/stores/dongfu";
import { useGameStore } from "@/stores/game";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";

const T0 = 1_700_000_000_000;

interface Input {
  major: number;
  remainRaw: number;
  extraRaw: number;
  mansion: number;
  field: number;
}

interface Reading {
  dead: boolean;
  age: number;
  exp: number;
  stone: number;
  qi: number;
  herb: number;
  ore: number;
  page: number;
  dust: number;
  wudao: number;
  notes: string;
}

/** 起一份「余寿 remainSec 秒」的初态；返回同一份年龄算出的可修行秒数 */
function seedWorld(
  input: Input,
  remainSec: number,
): { lifeSec: number; age0: number; lifespan: number } {
  resetPinia();
  vi.setSystemTime(T0);
  const game = useGameStore();
  const player = usePlayerStore();
  const dongfu = useDongfuStore();
  game.markStarted();
  game.totalPlaySec = 3600;
  player.major = input.major;
  player.sub = 0;
  dongfu.setLevel("mansion", input.mansion);
  dongfu.setLevel("field", input.field);
  const lifespan = player.lifespanMax;
  player.age = lifespan - remainSec / 3600;
  const age0 = player.age;
  const lifeSec = ((player.lifespanMax - age0) / AGE_YEARS_PER_HOUR) * 3600;
  return { lifeSec, age0, lifespan };
}

/** 从 seedWorld 的初态结算一段缺席 */
function settle(absentSec: number): Reading {
  const game = useGameStore();
  game.lastActiveAt = T0;
  vi.setSystemTime(T0 + absentSec * 1000);
  const summary = settleOffline(T0 + absentSec * 1000);
  if (!summary) throw new Error(`离府 ${absentSec}s 返回 null —— 夹具没造出有效档`);
  const player = usePlayerStore();
  const res = useResourcesStore();
  return {
    dead: player.dead,
    age: player.age,
    exp: toNum(player.exp),
    stone: toNum(res.spiritStone),
    qi: res.qi,
    herb: res.herb,
    ore: res.ore,
    page: res.page,
    dust: res.dust,
    wudao: res.wudao,
    notes: summary.notes.join("\n"),
  };
}

function relClose(a: number, b: number): number {
  return Math.abs(a - b) / Math.max(1, Math.abs(a), Math.abs(b));
}

beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("B86 · 寿元在缺席途中走尽时离线只结到那一刻", () => {
  it("整段 = 截到寿尽那一刻的整段：资源、年岁、生死、说明四处同源", () => {
    expect(() =>
      assertProperty<Input>({
        name: "B86 寿元耗尽截断离线结算窗口",
        runs: 12,
        gen: (rng) => ({
          major: int(rng, 0, 20),
          remainRaw: int(rng, 600, 6 * 3600),
          extraRaw: int(rng, -3 * 3600, 24 * 3600),
          mansion: int(rng, 0, 4),
          field: int(rng, 0, 5),
        }),
        check: (input) => {
          const shapeInput: Input = {
            major: Math.floor(Math.max(0, Math.min(20, input.major))),
            remainRaw: input.remainRaw,
            extraRaw: input.extraRaw,
            mansion: Math.floor(Math.max(0, Math.min(4, input.mansion))),
            field: Math.floor(Math.max(0, Math.min(5, input.field))),
          };
          const remainSec = Math.max(600, input.remainRaw);
          const absentSec = Math.max(600, remainSec + input.extraRaw);
          const shape = seedWorld(shapeInput, remainSec);
          if (!(shape.lifeSec > 0)) return `余寿非正（${shape.lifeSec}s）—— 夹具异常`;
          const cutSec = Math.min(absentSec, shape.lifeSec);
          const died = absentSec >= shape.lifeSec;

          seedWorld(shapeInput, remainSec);
          const whole = settle(absentSec);
          seedWorld(shapeInput, remainSec);
          const cut = settle(cutSec);

          /*
           * ① 逐项资源：两条路都应在同一刻停手，故不应有任何一项差出浮点噪声。
           * 旧实现把 absentSec 全结出去，修为/灵气/材料三项的差就是判别点。
           */
          const fields: (keyof Reading)[] = [
            "exp",
            "stone",
            "qi",
            "herb",
            "ore",
            "page",
            "dust",
            "wudao",
          ];
          for (const field of fields) {
            const a = whole[field] as number;
            const b = cut[field] as number;
            /*
             * 容差 1e-5：两个结算窗口的起点都走墙钟毫秒，1.7e12 的浮点间距约
             * 0.25ms，对千秒级窗口是 ~2.5e-7 的相对差；旧实现差的是「整段 vs 截断」
             * 的 1.4 倍以上，离这个容差还有五个数量级。
             */
            if (relClose(a, b) > 1e-5) {
              return (
                `按缺席 ${absentSec}s 结算的 ${field}=${a} ≠ 截到寿尽 ${cutSec}s 的 ${b}` +
                `（余寿 ${shape.lifeSec}s；寿终之后的时间仍在修行）`
              );
            }
          }
          /* ② 生死与年岁停在同一个结论上 */
          if (died) {
            if (!whole.dead) return `余寿 ${shape.lifeSec}s、缺席 ${absentSec}s，归来却没有判死`;
            /*
             * 控制组（截到寿尽那一刻）不要求它也判死：墙钟毫秒的浮点间距可能让
             * `dtSec` 落在余寿下方 1e-4 秒 —— 那仍是一个「不越界」的合法窗口，
             * 资源比较已经覆盖「有没有多结」这件事。
             */
            if (relClose(whole.age, shape.lifespan) > 1e-9) {
              return `年岁 ${whole.age} 没有停在寿限 ${shape.lifespan}（多记了寿终之后的时间）`;
            }
            if (!whole.notes.includes("寿元在途中走尽")) {
              return "寿元在途中走尽却被静默截断 —— 归来卷轴没有说明";
            }
          } else {
            if (whole.dead) return `余寿 ${shape.lifeSec}s > 缺席 ${absentSec}s，却被判死`;
            const expectedAge = shape.age0 + absentSec / 3600;
            if (relClose(whole.age, expectedAge) > 1e-5) {
              return `年岁 ${whole.age} ≠ 初态 ${shape.age0} + 缺席 ${absentSec}s（应 ${expectedAge}）`;
            }
          }
          return null;
        },
        /* 收缩候选必须仍落在生成器的定义域里（见 B84 spec 的同段说明） */
        shrink: (input, stillFails) =>
          shrinkNumbers(
            input,
            ["major", "remainRaw", "extraRaw", "mansion", "field"],
            (candidate) =>
              Number.isInteger(candidate.major) &&
              candidate.major >= 0 &&
              candidate.major <= 20 &&
              Number.isInteger(candidate.remainRaw) &&
              candidate.remainRaw >= 600 &&
              candidate.remainRaw <= 6 * 3600 &&
              Number.isInteger(candidate.extraRaw) &&
              candidate.extraRaw >= -3 * 3600 &&
              candidate.extraRaw <= 24 * 3600 &&
              Number.isInteger(candidate.mansion) &&
              candidate.mansion >= 0 &&
              candidate.mansion <= 4 &&
              Number.isInteger(candidate.field) &&
              candidate.field >= 0 &&
              candidate.field <= 5 &&
              stillFails(candidate),
          ),
      }),
    ).not.toThrow();
  });
});
