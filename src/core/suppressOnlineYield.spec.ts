/**
 * 镇压物产 · 在线逐拍结算必须与离线整段同量（heifeng 9 灵草/时）
 *
 * ## 由来（第六轮 UI 同源审计）
 *
 * 回执侧一直承诺「650灵石/时 · 灵草9/时」（`suppressRateLine`，历练页与
 * 「你已彻底镇压…」toast 共用同一份），而 `settleSuppressedRegions` 在线每拍
 * 的物产是 `Math.floor(perHour × dt/3600 × mult)`：心跳 `TICK_MS = 1000`，
 * 2~23/时 乘出来恒 <1，`floor` 后**每一拍都是 0** —— 在线挂一小时一份物产也拿不到。
 * 离线整段（`dt > 120s` 走归来结算）却按 `floor(perHour × 小时)` 发，于是
 * 同一段时长「开着页面」与「关掉页面」两种结果。
 *
 * ## 这条判据守什么
 *
 * 一 在线 3600 × 1s == 离线 3600s（同量、不重复发）；
 * 二 拆成两段（30min + 30min）也不丢余数 —— 余数是「满 1 才入账」的累计量，
 *    不是每段各自 floor；
 * 三 纯函数口径：2/时 这种小速率逐拍累计恰好得 2，再多跑一小时得 4（不攒成 3）。
 *
 * 灵石不受影响：它走 GNum 小数，在线逐拍本来就能累（同一条用例顺带钉住，
 * 防「为了修物产把灵石口径也改了」）。
 */
import { describe, expect, it, beforeEach, afterEach, vi } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import {
  resetSuppressYieldCarry,
  settleSuppressedRegions,
  suppressYield,
  yieldWithCarry,
} from "./suppress";
import { toNum } from "@/utils/gnum";
import { settleRewards } from "@/test/specKit";

const T0 = 1_700_000_000_000;

/** 一份全新的 pinia + 模块态余数（两者都不共享，读数才是这一段的） */
function reset(now = T0): void {
  setActivePinia(createPinia());
  resetSuppressYieldCarry();
  settleRewards();
  vi.setSystemTime(now);
}

/** 在线心跳：引擎每 1000ms 一拍，每拍传 dt≈1 */
function tickOnline(seconds: number): void {
  for (let i = 0; i < seconds; i += 1) {
    vi.advanceTimersByTime(1000);
    settleSuppressedRegions(1);
  }
}

function suppressed(regionId: string, since = T0): void {
  const player = usePlayerStore();
  player.suppressedRegions = [regionId];
  player.suppressedSince = { [regionId]: since };
}

describe("镇压物产 · 在线逐拍 = 离线整段", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: T0 });
    reset();
  });
  afterEach(() => vi.useRealTimers());

  it("在线 3600 × 1s 与离线 3600s 同为灵草 9（灵石同量，口径未动）", () => {
    // 在线：一小时心跳
    suppressed("heifeng");
    tickOnline(3600);
    const onlineHerb = useResourcesStore().herb;
    const onlineStone = toNum(useResourcesStore().spiritStone);

    // 离线整段：同一初态、同一个钟
    reset();
    suppressed("heifeng");
    const out = settleSuppressedRegions(3600);
    const row = out?.resources.find((r) => r.id === "herb");
    const offlineHerb = useResourcesStore().herb;
    const offlineStone = toNum(out?.stone ?? useResourcesStore().spiritStone);

    expect(suppressYield("heifeng")?.perHour, "前提：heifeng 是 9 灵草/时").toBe(9);
    expect(onlineHerb, "在线一小时拿不到物产 —— 逐拍 floor 归零了").toBe(9);
    expect(offlineHerb, "离线整段口径不该被改").toBe(9);
    expect(row?.amount, "产出清单记的必须是实际入账数").toBe(onlineHerb);
    expect(onlineStone, "灵石本来就能逐拍累计，不该被这次修复改动").toBeCloseTo(offlineStone, 6);
  });

  it("拆成 30min + 30min 也不丢余数（qingyun 3 玄铁/时）", () => {
    suppressed("qingyun");
    settleSuppressedRegions(1800);
    const half = useResourcesStore().ore;
    settleSuppressedRegions(1800);
    const whole = useResourcesStore().ore;

    expect(suppressYield("qingyun")?.perHour, "前提：qingyun 是 3 玄铁/时").toBe(3);
    expect(whole, "分两段结算丢掉了余数").toBe(3);
    expect(half, "半小时应只发整数部分 1 份（1.5 的余数留到下一段）").toBe(1);
  });

  it("纯函数：2/时 小速率逐拍累计恰好 2，跑两小时 4（不攒成 3）", () => {
    let carry = 0;
    let total = 0;
    for (let i = 0; i < 3600; i += 1) {
      const step = yieldWithCarry(2, 1 / 3600, 1, carry);
      total += step.amount;
      carry = step.carry;
    }
    expect(total, "2/时 的一份被浮点余数抹掉了").toBe(2);

    for (let i = 0; i < 3600; i += 1) {
      const step = yieldWithCarry(2, 1 / 3600, 1, carry);
      total += step.amount;
      carry = step.carry;
    }
    expect(total, "第二个小时多发了 —— 余数不该跨段攒出第三份").toBe(4);
  });
});
