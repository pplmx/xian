/**
 * 面壁破执 · 两档报酬按「执念深浅」切换。
 *
 * ## 历史缺陷（commit 423619cc）
 *
 * 第 373 轮给心魔补了「面壁破执」：付灵气、清心魔、得一段 `道心通明`。
 * 而第 374 轮量出来「每一档剩余时长下都是正收益」—— 只要身上有心魔，面壁永远最优，
 * 那个按钮没有判断。修法按剩余比例分两档：
 *
 * ```text
 *   执念浅（剩余 ≥ 50%）  道心通明  300s × +35%
 *   执念深（剩余 < 50%）  静心凝神  600s × +20%
 * ```
 *
 * 旧实现只有一档（`FACEWALL_REWARD_BUFF`），按剩余比例切换这件事不存在；
 * 把那一档写回 `faceWallRewardFor`，本属性的深执分支立刻红。
 *
 * 另两个属性是**不变量守卫**：`faceWallView` 是纯读数，能不能点、差多少、
 * 为什么不能点，三件事必须由同一个 `cost` 推出来；顿悟冷却的剩余在任意真实时刻上
 * 都必须落在 `[0, 300000]`（对应 2d3b908c 的视图单位接线，视图本身不在本目录执行）。
 */
import { describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { buffDef } from "@/data/buffs";
import { usePlayerStore } from "@/stores/player";
import { enlightenmentCooldownMs } from "../earlyGameService";
import {
  FACEWALL_REWARD_BUFF,
  FACEWALL_REWARD_BUFF_LATE,
  FACE_WALL_SHALLOW_RATIO,
  faceWallRewardFor,
  faceWallView,
} from "../faceWall";
import { assertProperty, bool, float, int, pick } from "@/test/propertyHarness";

describe("面壁破执 · 破得早所得纯", () => {
  it("随机剩余比例：过阈值给强档，否则给缓档（旧实现：只有一档）", () => {
    expect(() =>
      assertProperty<{ totalSec: number; remainSec: number }>({
        name: "faceWallRewardFor 按剩余比例切换两档",
        runs: 48,
        gen: (rng) => {
          const totalSec = float(rng, 1, 3600);
          return { totalSec, remainSec: float(rng, 0, totalSec) };
        },
        check: ({ totalSec, remainSec }) => {
          const got = faceWallRewardFor({ totalSec, remainSec });
          const want =
            remainSec / totalSec >= FACE_WALL_SHALLOW_RATIO
              ? FACEWALL_REWARD_BUFF
              : FACEWALL_REWARD_BUFF_LATE;
          if (got !== want) {
            return (
              `剩余 ${remainSec.toFixed(1)}/${totalSec.toFixed(1)} 秒` +
              `（${((remainSec / totalSec) * 100).toFixed(1)}%）该给 ${want}，` +
              `实际给了 ${got} —— 执念浅深没有区别，玩家没有「什么时候面壁」这个判断`
            );
          }
          return null;
        },
      }),
    ).not.toThrow();
  });

  it("两档都是已有 buff 且不同；坏输入一律给缓档（不印 NaN%）", () => {
    expect(() =>
      assertProperty<{ remainSec: number; totalSec: number }>({
        name: "faceWallRewardFor 边界与坏输入",
        runs: 12,
        gen: (rng) => {
          /*
           * 坏输入现实里不该出现（剩余取自 buff 的 endsAt），但读数函数若算出 NaN，
           * 界面会印出「NaN%」。这里把边界与坏值一起枚举，而不是只挑好写的。
           */
          const cases = [
            { remainSec: 600, totalSec: 600 },
            { remainSec: 300, totalSec: 600 },
            { remainSec: 60, totalSec: 600 },
            { remainSec: 0, totalSec: 600 },
            { remainSec: 999, totalSec: 600 },
            { remainSec: NaN, totalSec: 600 },
            { remainSec: 60, totalSec: 0 },
            { remainSec: Number.POSITIVE_INFINITY, totalSec: 600 },
          ];
          return cases[int(rng, 0, cases.length - 1)]!;
        },
        check: ({ remainSec, totalSec }) => {
          const got = faceWallRewardFor({ remainSec, totalSec });
          const finite = Number.isFinite(remainSec) && Number.isFinite(totalSec) && totalSec > 0;
          if (!finite && got !== FACEWALL_REWARD_BUFF_LATE) {
            return `坏输入 ${remainSec}/${totalSec} 给了强档 —— 保守方向应当是缓档`;
          }
          if (remainSec === 600 && totalSec === 600 && got !== FACEWALL_REWARD_BUFF) {
            return "刚染上就面壁，给的却不是强档";
          }
          if (remainSec === 60 && totalSec === 600 && got !== FACEWALL_REWARD_BUFF_LATE) {
            return "拖到快散了，给的却还是强档 —— 早晚没有区别";
          }
          return null;
        },
      }),
    ).not.toThrow();
  });

  it("两档是两张不同的已有 buff（否则切换只是换名字）", () => {
    expect(() =>
      assertProperty<{ id: string }>({
        name: "面壁两档报酬是已有 buff",
        runs: 2,
        gen: (rng) => ({
          id: pick(rng, [FACEWALL_REWARD_BUFF, FACEWALL_REWARD_BUFF_LATE]),
        }),
        check: ({ id }) => {
          const def = buffDef(id);
          if (!def) return `「${id}」不是 data/buffs 里的 buff —— 玩家会得到一条空状态`;
          if (id === FACEWALL_REWARD_BUFF && def.name !== "道心通明") {
            return `浅执档应复用「道心通明」，实际「${def.name}」`;
          }
          if (id === FACEWALL_REWARD_BUFF_LATE && def.name !== "静心凝神") {
            return `深执档应复用「静心凝神」，实际「${def.name}」`;
          }
          return null;
        },
      }),
    ).not.toThrow();
    expect(FACEWALL_REWARD_BUFF, "两档用了同一个 buff —— 那就没有早晚之分").not.toBe(
      FACEWALL_REWARD_BUFF_LATE,
    );
  });
});

describe("面壁读数 · 能不能点、差多少、为什么，三件事同源", () => {
  it("随机灵气与代价：canFace / shortfall / reason 由同一个 cost 推出（守卫）", () => {
    expect(() =>
      assertProperty<{ hasHeartDemon: boolean; qi: number; cost: number }>({
        name: "faceWallView 读数与代价同源",
        runs: 40,
        gen: (rng) => ({
          hasHeartDemon: bool(rng),
          qi: int(rng, 0, 2_000_000),
          cost: int(rng, 1, 2_000_000),
        }),
        check: ({ hasHeartDemon, qi, cost }) => {
          const view = faceWallView({ hasHeartDemon, qi, cost });
          if (!hasHeartDemon) {
            if (view.canFace) return "身上没有心魔，读数却说能面壁";
            if (view.reason === null) return "不能面壁却没有原因 —— 按钮灰了也说不出为什么";
            if (view.shortfall !== 0) return "没有心魔时不该报差额";
            return null;
          }
          if (qi < cost) {
            const want = Math.ceil(cost - qi);
            if (view.canFace) return `灵气 ${qi} 付不起 ${cost}，读数却说能面壁`;
            if (view.shortfall !== want) return `差额应为 ${want}，实际报 ${view.shortfall}`;
            if (view.reason === null || !view.reason.includes(String(want))) {
              return `原因没有把差额说穿：${view.reason}`;
            }
            return null;
          }
          if (!view.canFace) return `灵气 ${qi} 付得起 ${cost}，读数却说不能面壁`;
          if (view.shortfall !== 0) return "付得起时差额应为 0";
          if (view.reason !== null) return "能面壁时不该有拒绝原因";
          return null;
        },
      }),
    ).not.toThrow();
  });
});

describe("顿悟冷却 · 任何真实时刻上的剩余都说得通（守卫）", () => {
  it("随机 enlightenmentAt 与 now：剩余落在 [0, 300000] 且与算式逐位相同", () => {
    /*
     * 对应的历史缺陷 2d3b908c 在**视图接线**：它把毫秒的 `gameNowSec.value` 又乘了 1000，
     * 于是剩余 ≈ −1.79e15 被夹成 0，那一行从未出现过。视图不在本目录能执行的范围，
     * 故这里守的是它依赖的核心算式：任何「真实时刻」上的剩余都必须落在
     * [0, 300000] 内；若有人把单位换错，这个区间当场破。
     */
    expect(() =>
      assertProperty<{ at: number; last: number }>({
        name: "enlightenmentCooldownMs 物理区间",
        runs: 30,
        gen: (rng) => {
          const last = int(rng, 1_700_000_000_000, 1_800_000_000_000);
          return { last, at: last + int(rng, 0, 600_000) };
        },
        check: ({ at, last }) => {
          setActivePinia(createPinia());
          const player = usePlayerStore();
          player.enlightenmentAt = last;
          const got = enlightenmentCooldownMs(at);
          const expected = Math.max(0, last + 300_000 - at);
          if (got !== expected) {
            return `at=${at}、上次触发=${last}：应剩 ${expected} 毫秒，实际 ${got}`;
          }
          if (got < 0 || got > 300_000) {
            return `剩余 ${got} 毫秒不在 [0, 300000] 内 —— 这个冷却不该有这么长或为负`;
          }
          return null;
        },
      }),
    ).not.toThrow();
  });
});
