/**
 * 洞府建筑升级 / 离线产出 · 账目与边界的对抗搜猎（第二十组）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * `dongfuBuildFuzz` 只把「连升预演 vs 逐级真扣」铺成了随机输入（F23，已修）。
 * 它没有碰下面这四件事：
 *
 * ```text
 *   ① 单级升级：卡面报的代价（stone/ore）与 store 真扣、下一级是几级，是不是同一笔？
 *   ② 升级预览：`rows` 的「现 / 将」是否严格是 effectText 在 level 与 nextLevel 上的逐行差？
 *      到顶 / 到洞府辖限时预览是否还能编出一行「将」？
 *   ③ 离线产出：归来卷轴里的 herb/ore/wudao 增量是否等于「按 0.9 折 × 洞府封顶」
 *      那一次 produce 的整数产出？（既有 offline* 判据只验「卷轴 = store 增量」，
 *      没验「store 增量 = 产线在限定秒数上的产出」）
 *   ④ 离线一次算与在线逐秒算在整数件数上的边界。
 * ```
 *
 * ## 输入空间
 *
 * ```text
 *   建筑：BUILDINGS 全 7 座 × level 0..cap（含 0 与到顶）× 洞府 0..4 级
 *   余额：下一级成本 × {0, 0.5, 1, 1.5, 3}（含恰好够、差一点、多一倍）
 *   离线：洞府 0..4 × 灵田/藏经阁等级 × 离线时长 ∈ {1, 8, 10, 30, 60} 小时
 *         （跨过每一档封顶：8/12/24/48/72）
 *   批量：1..8 步（跨过洞府辖限与自身 maxLevel）
 * ```
 *
 * ## 结论
 *
 * 升级侧无新反例；离线侧发现一条**边界**（离线一次 accrue 与在线逐秒 accrue 可差
 * 1 件，下一拍补回），见下与 property-tests 第二十节。
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import type { BuildingId } from "@/types";
import { BUILDINGS } from "@/data/buildings";
import { OFFLINE_CAP_HOURS, OFFLINE_EFFICIENCY } from "@/data/constants";
import { buildingCost } from "@/core/formulas";
import { gn, toNum } from "@/utils/gnum";
import { mulberry32 } from "@/utils/random";
import {
  buildingUpgradeBatchCost,
  buildingUpgradeInfo,
  buildingUpgradeN,
  buildingUpgradePreview,
  upgradeBuilding,
} from "@/core/buildingService";
import { capOfBuilding } from "@/core/engineFacilities";
import { settleOffline } from "@/core/offline";
import { useDongfuStore } from "@/stores/dongfu";
import { useGameStore } from "@/stores/game";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useUiStore } from "@/stores/ui";

/**
 * 进度/成就旁路打桩。
 *
 * 单看「升级扣了多少」与「离线产了多少」时，成就赏（`a_bd10` 的灵石、主线链的
 * 悟道点、`a_lifelow` 的灵草…）会把资源增量搅进来 —— 那不是本条要守的账。
 * 打桩只关掉 `track` / `collect` 两个通报口，升级、结算、资源账本全部真跑。
 * 本文件同时用这两枚桩钉「连升 N 级记 N 笔」的计数口径。
 */
const trackCalls = vi.hoisted(() => [] as Array<{ key: string; n: number }>);
vi.mock("@/core/progress", async (importOriginal) => {
  const orig = await importOriginal<typeof import("@/core/progress")>();
  return {
    ...orig,
    track: (key: string, n = 1) => {
      trackCalls.push({ key, n });
    },
    collect: () => {},
  };
});

type Rng = () => number;

function pick<T>(rng: Rng, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)]!;
}

/** 把一座建筑放到合法状态：洞府等级给足辖限，余额按下一级成本的倍数取 */
function setup(
  id: BuildingId,
  level: number,
  stoneMult: number,
  oreMult: number,
  mansion?: number,
): {
  dongfu: ReturnType<typeof useDongfuStore>;
  resources: ReturnType<typeof useResourcesStore>;
} {
  const dongfu = useDongfuStore();
  const resources = useResourcesStore();
  usePlayerStore().major = 20;
  // 洞府：至少让这一座能到达 level（(m+1)*5 > level），或显式指定
  const needMansion = Math.max(0, Math.ceil((level + 1) / 5) - 1);
  const mansionLevel = mansion ?? Math.min(4, needMansion);
  dongfu.levels = { ...dongfu.levels, mansion: mansionLevel, [id]: level };
  const info = buildingUpgradeInfo(id);
  resources.spiritStone = gn(Math.round(toNum(info.stone) * stoneMult));
  resources.ore = Math.round(info.ore * oreMult);
  return { dongfu, resources };
}

beforeEach(() => {
  setActivePinia(createPinia());
  trackCalls.length = 0;
});

describe("建筑 · 单级升级的代价 / 门槛 / 结果同一笔", () => {
  it("全 7 座 × 合法等级 × 余额档：升级成功则级 +1、扣款恰为卡面报的代价；失败则一格不动", () => {
    let success = 0;
    let blocked = 0;
    for (let seed = 1; seed <= 40; seed += 1) {
      const rng = mulberry32(seed);
      setActivePinia(createPinia());
      const def = pick(rng, BUILDINGS);
      const mansion = Math.floor(rng() * 5);
      const cap = capOfBuilding(def.id, { mansion });
      const level = Math.floor(rng() * (cap + 1));
      const { dongfu, resources } = setup(
        def.id,
        level,
        pick(rng, [0, 0.5, 1, 1.5, 3]),
        pick(rng, [0, 0.5, 1, 1.5, 3]),
        mansion,
      );
      const before = {
        level: dongfu.levels[def.id] ?? 0,
        stone: toNum(resources.spiritStone),
        ore: resources.ore,
      };
      const info = buildingUpgradeInfo(def.id);
      // 卡面报的代价必须能从数据重算出来（不是界面自己算的第二份）
      expect(toNum(info.stone), `${def.name} 灵石价`).toBe(
        toNum(buildingCost(def.costBase, before.level)),
      );
      expect(info.ore, `${def.name} 玄铁价`).toBe(
        before.level > 0 ? def.costOre * (before.level + 1) : 0,
      );
      expect(info.nextLevel).toBe(before.level + 1);

      trackCalls.length = 0;
      const ok = upgradeBuilding(def.id);
      if (info.canUpgrade) {
        expect(ok, `${def.name} ${before.level}→${info.nextLevel} 可升却失败`).toBe(true);
        expect(dongfu.levels[def.id], `${def.name} 升级后等级`).toBe(before.level + 1);
        // 灵石是大数(GNum)口径,末位有浮点噪声;比到 1e-6 相对误差即可
        expect(before.stone - toNum(resources.spiritStone), `${def.name} 灵石实扣`).toBeCloseTo(
          toNum(info.stone),
          6,
        );
        expect(before.ore - resources.ore, `${def.name} 玄铁实扣`).toBe(info.ore);
        expect(
          trackCalls.filter((c) => c.key === "buildingUpgrades").reduce((s, c) => s + c.n, 0),
          "单级升级记 1 笔",
        ).toBe(1);
        success += 1;
      } else {
        expect(ok, `${def.name} 不可升却写入了`).toBe(false);
        expect(dongfu.levels[def.id], `${def.name} 被拒后等级动了`).toBe(before.level);
        expect(toNum(resources.spiritStone), `${def.name} 被拒后灵石动了`).toBe(before.stone);
        expect(resources.ore, `${def.name} 被拒后玄铁动了`).toBe(before.ore);
        // 「付不起」那一档要把差额写成数，而不是只说一句「不足」
        if (info.blockedBy === "resources") {
          const stoneShort = Math.max(0, toNum(info.stone) - before.stone);
          const oreShort = Math.max(0, info.ore - before.ore);
          expect(info.reason, `${def.name} 付不起时理由没有数字`).toMatch(/\d/);
          expect(stoneShort + oreShort, `${def.name} 标了 resources 却两样都不缺`).toBeGreaterThan(
            0,
          );
        }
        blocked += 1;
      }
    }
    expect(success, "反空转：至少真的升成过一次").toBeGreaterThan(5);
    expect(blocked, "反空转：至少真的被拦过一次").toBeGreaterThan(5);
  });

  it("门槛档位按机器可读的 blockedBy 归，不靠文案认", () => {
    setActivePinia(createPinia());
    // 境界不够：藏经阁要 1 境
    usePlayerStore().major = 0;
    useDongfuStore().levels = { ...useDongfuStore().levels, mansion: 4, library: 0 };
    expect(buildingUpgradeInfo("library").blockedBy).toBe("realm");

    // 已至顶层：聚灵阵 20 级（洞府 4 级辖限 25，足够）
    setActivePinia(createPinia());
    usePlayerStore().major = 20;
    useDongfuStore().levels = { ...useDongfuStore().levels, mansion: 4, array: 20 };
    expect(buildingUpgradeInfo("array").blockedBy).toBe("top");

    // 受洞府辖限：洞府 0 级、聚灵阵 5 级
    setActivePinia(createPinia());
    usePlayerStore().major = 20;
    useDongfuStore().levels = { ...useDongfuStore().levels, mansion: 0, array: 5 };
    expect(buildingUpgradeInfo("array").blockedBy).toBe("mansion");
    expect(buildingUpgradeInfo("array").reason).toContain("洞府");

    // 资源不足：余额 0
    setActivePinia(createPinia());
    usePlayerStore().major = 20;
    useDongfuStore().levels = { ...useDongfuStore().levels, mansion: 4, array: 0 };
    expect(buildingUpgradeInfo("array").blockedBy).toBe("resources");
  });
});

describe("建筑 · 升级预览是 effectText 的逐行差，不编出看不到的级", () => {
  it("全 7 座 × 0..cap 级 × 1..5 步：rows/nextLevel/lines 与 effectText 严格同源", () => {
    let checked = 0;
    for (const def of BUILDINGS) {
      for (let mansion = 0; mansion <= 4; mansion += 1) {
        const cap = capOfBuilding(def.id, { mansion });
        for (let level = 0; level <= cap; level += 1) {
          for (const steps of [1, 2, 5]) {
            setActivePinia(createPinia());
            usePlayerStore().major = 20;
            useDongfuStore().levels = { ...useDongfuStore().levels, mansion, [def.id]: level };
            const preview = buildingUpgradePreview(def.id, level, cap, steps);
            const toLevel = level + Math.max(1, steps);
            expect(preview.nextLevel, `${def.name} ${level}→${toLevel} nextLevel`).toBe(toLevel);
            expect(preview.built, `${def.name} 首建标记`).toBe(level === 0);
            if (toLevel > cap) {
              // 到顶/到辖限：不该再摆出一行「将」——否则玩家会以为下一级只是没钱
              expect(preview.rows, `${def.name} ${level} 越界预览仍有行`).toEqual([]);
              expect(preview.lines).toEqual([]);
              continue;
            }
            const cur = level > 0 ? def.effectText(level) : [];
            const nxt = def.effectText(toLevel);
            const wantRows = nxt
              .map((next, i) => ({ current: cur[i] ?? "", next }))
              .filter((row) => row.current !== row.next);
            expect(preview.rows, `${def.name} ${level}→${toLevel} 的逐行差`).toEqual(wantRows);
            expect(preview.lines, `${def.name} ${level}→${toLevel} 的 lines`).toEqual(
              wantRows.map((r) => r.next),
            );
            checked += 1;
          }
        }
      }
    }
    expect(checked, "反空转：预览真的比对过不少格").toBeGreaterThan(300);
  });
});

describe("建筑 · 连升预演 = 逐级真扣（F23 回归，换全建筑随机格再钉一次）", () => {
  it("随机「建筑 × 等级 × 余额 × 步数」：预演报的级数 / 石 / 铁 = 真升那批", () => {
    let nonEmpty = 0;
    for (let seed = 1; seed <= 30; seed += 1) {
      const rng = mulberry32(seed);
      setActivePinia(createPinia());
      const def = pick(rng, BUILDINGS);
      const mansion = Math.floor(rng() * 5);
      const cap = capOfBuilding(def.id, { mansion });
      const level = Math.floor(rng() * (cap + 1));
      const { dongfu, resources } = setup(
        def.id,
        level,
        pick(rng, [0.4, 1, 1.6, 3]),
        pick(rng, [0.4, 1, 1.6, 3]),
        mansion,
      );
      const steps = 1 + Math.floor(rng() * 8);
      const plan = buildingUpgradeBatchCost(def.id, steps);
      const stoneBefore = toNum(resources.spiritStone);
      const oreBefore = resources.ore;
      const levelBefore = dongfu.levels[def.id] ?? 0;
      trackCalls.length = 0;
      const done = buildingUpgradeN(def.id, steps);
      expect(done.levelsGained, `${def.name} 步数`).toBe(plan.levels);
      expect(toNum(done.stone), `${def.name} 石总价`).toBeCloseTo(toNum(plan.stone), 6);
      expect(done.ore, `${def.name} 铁总价`).toBe(plan.ore);
      expect(dongfu.levels[def.id], `${def.name} 落库等级`).toBe(levelBefore + plan.levels);
      expect(stoneBefore - toNum(resources.spiritStone), `${def.name} 石实扣`).toBeCloseTo(
        toNum(plan.stone),
        6,
      );
      expect(oreBefore - resources.ore, `${def.name} 铁实扣`).toBe(plan.ore);
      expect(plan.capped, `${def.name} capped 口径`).toBe(plan.levels > 0 && plan.levels < steps);
      expect(
        trackCalls.filter((c) => c.key === "buildingUpgrades").reduce((s, c) => s + c.n, 0),
        `${def.name} 连升记的笔数`,
      ).toBe(plan.levels);
      if (plan.levels > 0) nonEmpty += 1;
    }
    expect(nonEmpty, "反空转：至少有一批真的升成了").toBeGreaterThan(5);
  });
});

describe("离线产出 · 卷轴的材料账 = 0.9 折 × 洞府封顶那一刻的产线", () => {
  it("洞府 0..4 × 灵田/藏经阁 × 1/8/10/30/60 小时：herb/ore/wudao 增量与封顶口径一致", () => {
    let capped = 0;
    for (const mansion of [0, 1, 2, 3, 4]) {
      for (const hours of [1, 8, 10, 30, 60]) {
        setActivePinia(createPinia());
        const game = useGameStore();
        const player = usePlayerStore();
        const dongfu = useDongfuStore();
        const resources = useResourcesStore();
        useUiStore();
        game.markStarted();
        player.major = 6;
        const field = 1 + ((mansion * 3 + hours) % 15);
        const library = 1 + ((mansion + hours) % 12);
        dongfu.levels = { ...dongfu.levels, mansion, field, library };
        const now = Date.now();
        game.lastActiveAt = now - hours * 3600 * 1000;

        const capSec = dongfu.offlineCapHours * 3600;
        const effSec = Math.min(hours * 3600, capSec) * OFFLINE_EFFICIENCY;
        // 独立期望：与本用例同一初态（frac=0）跑一次 produce —— 产线只有灵田/藏经阁
        const expectYield = { ...dongfu.produce(effSec) };
        // 把 frac 还原成结算前的 0，再跑真结算
        dongfu.frac = { herb: 0, ore: 0, wudao: 0 };
        const before = { herb: resources.herb, ore: resources.ore, wudao: resources.wudao };
        const summary = settleOffline(now)!;
        expect(summary, "离线结算没返回").toBeTruthy();
        expect(summary.cappedSeconds, "封顶秒数").toBe(Math.min(hours * 3600, capSec));
        expect(summary.capped, "超出封顶标记").toBe(hours * 3600 > capSec + 1);
        expect(summary.herb, "灵草增量").toBe(expectYield.herb ?? 0);
        expect(summary.ore, "玄铁增量").toBe(expectYield.ore ?? 0);
        expect(summary.wudao, "悟道点增量").toBe(expectYield.wudao ?? 0);
        expect(resources.herb - before.herb, "灵草 store 增量").toBe(summary.herb);
        expect(resources.ore - before.ore, "玄铁 store 增量").toBe(summary.ore);
        expect(resources.wudao - before.wudao, "悟道点 store 增量").toBe(summary.wudao);
        // 反空转：够长的离线必须有产出
        expect(summary.herb + summary.ore + summary.wudao).toBeGreaterThan(0);
        if (hours * 3600 > capSec + 1) {
          // 超限时卷轴要说明超出的那一段没算
          expect(
            summary.notes.some((n) => n.includes("洞府上限")),
            "超限离线没有说明封顶",
          ).toBe(true);
          capped += 1;
        }
      }
    }
    expect(capped, "反空转：真的跨过了封顶").toBeGreaterThan(5);
  });

  it("边界：离线一次 accrue 与在线逐秒 accrue 的整数件数可差 1，下一拍补回", () => {
    // 藏经阁 1 级 = 4 悟道点/小时：3600 秒整应是 4 点。
    // 逐秒累加因浮点落在 3.99999999999992，当场只发 3；再走一拍即补成 4。
    setActivePinia(createPinia());
    const dongfu = useDongfuStore();
    dongfu.levels = { ...dongfu.levels, library: 1, field: 0 };
    dongfu.frac = { herb: 0, ore: 0, wudao: 0 };
    const offline = { ...dongfu.produce(3600) };
    dongfu.frac = { herb: 0, ore: 0, wudao: 0 };
    let online = 0;
    for (let i = 0; i < 3600; i += 1) online += dongfu.produce(1).wudao ?? 0;
    dongfu.frac = { herb: 0, ore: 0, wudao: 0 };
    let onlinePlusOne = 0;
    for (let i = 0; i < 3601; i += 1) onlinePlusOne += dongfu.produce(1).wudao ?? 0;
    expect(offline.wudao, "一次性 accrue 的小时产量").toBe(4);
    expect(online, "逐秒 accrue 在同一时刻的读数").toBe(3);
    expect(onlinePlusOne, "差的那一件应在下一拍补回").toBe(4);
    expect(Math.abs(offline.wudao! - online), "边界差不应超过 1 件").toBeLessThanOrEqual(1);
    // 长期不漂：同一段 24 小时，一次性与逐秒的总量最多差 1 件（不会越滚越大）
    dongfu.frac = { herb: 0, ore: 0, wudao: 0 };
    const daySingle = { ...dongfu.produce(24 * 3600) };
    dongfu.frac = { herb: 0, ore: 0, wudao: 0 };
    let dayLoop = 0;
    for (let i = 0; i < 24 * 3600; i += 1) dayLoop += dongfu.produce(1).wudao ?? 0;
    expect(daySingle.wudao ?? 0, "24 小时一次性产量").toBe(96);
    expect(dayLoop, "24 小时逐秒总量").toBeGreaterThan(0);
    expect(
      Math.abs((daySingle.wudao ?? 0) - dayLoop),
      "24 小时里两种算法的总量差",
    ).toBeLessThanOrEqual(1);
  });

  it("离线时长不足 1 秒不结算；洞府 0 级封顶 8 小时 —— 上界取自同一张表", () => {
    setActivePinia(createPinia());
    const game = useGameStore();
    usePlayerStore().major = 3;
    useUiStore();
    game.markStarted();
    const now = Date.now();
    game.lastActiveAt = now - 500;
    expect(settleOffline(now), "不足 1 秒也结算了").toBeNull();
    expect(OFFLINE_CAP_HOURS[0]).toBe(8);
    expect(useDongfuStore().offlineCapHours).toBe(8);
  });
});
