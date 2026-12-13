/**
 * 坊市悬赏 · 订单定义域、交货原子性与换版竞态（B16 / B17 边界登记）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * 悬赏这条线已有三份判据：`bountyEconomics.spec` 守「售出价 < 悬赏 < 购入价」的
 * 价格带；`stores/bounty.spec` 守生成一版、窗口内不换版、单笔交货、坏档重排单号；
 * `marketLedgerFuzz` 守 `asPrice` 的负号。它们都没有在**同一份输入空间**上把
 * 下面几件事一起量过：
 *
 *   ① 21 个境界 × 多个换版窗口下，四张单是否始终齐全、同类只一张、募丹不出池；
 *   ② `sanitize()` 对合法板必须是恒等，对坏板必须把每个字段修回定义域且幂等；
 *   ③ 交货的**原子性**：交不起时一物不动、单不盖已交；交得起时扣的与给的恰好是单面值；
 *   ④ 一键交在**换版那一瞬**的语义 —— `claim` 的 `expired` 只保护第一次调用。
 *
 * ## 输入空间
 *
 * `(major ∈ 0..20) × (now ∈ 换版窗口内 + 两批跨窗时刻) × (herb/ore/pill 存量 ∈
 * {0, target-1, target, 富余}) × (bag 里够格/不够格/空) × (坏单字段 ∈
 * {负/非有限/非整数/空串/非布尔})`。
 *
 * ## 结论
 *
 * 未发现会崩、会白拿资源的新缺陷；登记两条边界（不修）：
 *
 *   B16  **一键交的换版竞态**。`MarketView.claimAllAuto` 先快照 `autoClaimable` 再逐单
 *        `bounty.claim(idx)`；若第一单跨窗触发换版，它返回 `expired`，但**后续单**
 *        看到的已是新板（`orders.value !== before` 恒假），于是会替玩家交掉新板上
 *        他没看过的单。实测 `claim(0)=expired`、`claim(1)=ok` 并扣了 30 玄铁。
 *        门店层无法识别调用方的「同一批」意图；修复应在视图侧记一次板引用、
 *        板一变就停（与 `stores/bounty.ts:100` 的注释同一意图）。本文件只登记现状。
 *   B17 **坏单的 pill 位**：`sanitize()` 不校验 `kindId` 是否仍是可炼/可售丹药，
 *        一个 `kindId:"nope"` 的丹单会一直显示「需 3 nope，缺 3」直到四小时后的换版
 *        （对照 `stores/market.ts` 的货架修形会整格丢弃认不得的 `pillId`）。
 *        不崩、不能成交，属可自愈的内容漂移，登记不修。
 *
 * 其余是本组交付的守卫：合法板修形恒等、坏板字段落定义域、交不起时原子、
 * 交得起时账目等于单面值（含贡器按**实交之品**现算）。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { resetSaveReader, saveReader } from "@/core/singleWriter";
import { useBountyStore } from "@/stores/bounty";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useInventoryStore } from "@/stores/inventory";
import { bountyRemainingSec, equipBountyReward, generateBounty } from "@/core/bountyService";
import { salePills } from "@/core/marketService";
import { bountyStatus } from "@/core/marketOverview";
import { stoneByTier } from "@/core/formulas";
import { qualityDef } from "@/data/qualities";
import { pillDef } from "@/data/pills";
import {
  BOUNTY_MAT_TARGET,
  BOUNTY_MAT_UNIT_AMOUNT,
  BOUNTY_PILL_COUNT,
  BOUNTY_PILL_REWARD_FACTOR,
  BOUNTY_REFRESH_SECONDS,
  BOUNTY_SLOTS,
  type BountyKind,
  type BountySlot,
} from "@/data/bounty";
import { gn, toNum } from "@/utils/gnum";

const NOW = 1_700_000_000_000;
const WINDOW_MS = BOUNTY_REFRESH_SECONDS * 1000;

function seed(major = 3): void {
  const player = usePlayerStore();
  player.initCharacter("测试道友", { roots: [] } as never);
  player.major = major;
}

/** 一柄真实品质档的装备（品质 id 必须真实 —— 贡器价按品质 rank 现算） */
function equip(uid: string, tier: number, quality: "fine" | "divine") {
  useInventoryStore().addEquipment({
    uid,
    templateId: "w_zhuqing",
    quality,
    tier,
    level: 0,
    affixes: [],
  });
}

function stoneNow(): number {
  return toNum(useResourcesStore().spiritStone);
}

function slotOf(kind: BountyKind): BountySlot {
  const slot = useBountyStore().orders.find((o) => o.kind === kind);
  expect(slot, `这一版没有 ${kind} 单`).toBeTruthy();
  return slot!;
}

describe("悬赏 · 订单定义域（21 境 × 换版窗口）", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    resetSaveReader();
  });

  it("四张单始终齐全、同类只一张、募丹不出 salePills、贡器门槛=本境", () => {
    let pillBounties = 0;
    for (let major = 0; major <= 20; major += 1) {
      for (const offset of [0, WINDOW_MS - 1, WINDOW_MS, WINDOW_MS * 3 + 12345]) {
        const now = NOW + offset;
        const slots = generateBounty(major, now);
        expect(slots.length, `major=${major} 单数不是 ${BOUNTY_SLOTS}`).toBe(BOUNTY_SLOTS);
        expect(
          slots.map((s) => s.idx),
          `major=${major} 单号不是 0..3`,
        ).toEqual([0, 1, 2, 3]);
        const kinds = slots.map((s) => s.kind);
        expect(new Set(kinds).size, `major=${major} 有重复门类：${kinds.join(",")}`).toBe(
          kinds.length,
        );

        const herb = slots.find((s) => s.kind === "herb")!;
        const ore = slots.find((s) => s.kind === "ore")!;
        const pill = slots.find((s) => s.kind === "pill")!;
        const equipSlot = slots.find((s) => s.kind === "equip")!;
        expect(herb.target, "募材量不是 BOUNTY_MAT_TARGET").toBe(BOUNTY_MAT_TARGET);
        expect(ore.target).toBe(BOUNTY_MAT_TARGET);
        expect(toNum(herb.reward), "灵草赏格与 stoneByTier 不同源").toBeCloseTo(
          toNum(stoneByTier(major, BOUNTY_MAT_TARGET * BOUNTY_MAT_UNIT_AMOUNT)),
          6,
        );
        expect(toNum(ore.reward)).toBeCloseTo(
          toNum(stoneByTier(major, BOUNTY_MAT_TARGET * BOUNTY_MAT_UNIT_AMOUNT)),
          6,
        );

        const pool = salePills(major).map((p) => p.id);
        expect(pool.length, `major=${major} 的可售丹池为空 —— 募丹单会变成死位`).toBeGreaterThan(0);
        expect(pool, `major=${major} 的募丹不在可售丹池里：${pill.kindId}`).toContain(pill.kindId);
        expect(pillDef(pill.kindId), `major=${major} 的募丹 id 解析不出定义`).toBeTruthy();
        expect(pill.target).toBe(BOUNTY_PILL_COUNT);
        expect(toNum(pill.reward), "募丹赏格不是丹方石耗 × 数量 × 倍率").toBeCloseTo(
          (pillDef(pill.kindId)?.recipe?.stoneBase ?? 0) *
            BOUNTY_PILL_COUNT *
            BOUNTY_PILL_REWARD_FACTOR,
          4,
        );
        expect(pill.extra, "募丹添头丢了悟道").toBeGreaterThan(0);

        expect(equipSlot.tier, `major=${major} 的贡器门槛不是本境`).toBe(major);
        expect(equipSlot.target, "贡器单只收一件").toBe(1);
        expect(toNum(equipSlot.reward), "贡器赏格是现算，占位应为 0").toBe(0);
        pillBounties += 1;
      }
    }
    // 防空转：确实量到了每一境的每一版
    expect(pillBounties).toBe(21 * 4);
  });

  it("换榜倒计时：上版整窗，到点归零，过期不为负", () => {
    expect(bountyRemainingSec(NOW, NOW)).toBeCloseTo(BOUNTY_REFRESH_SECONDS, 6);
    expect(bountyRemainingSec(NOW, NOW + WINDOW_MS - 1)).toBeGreaterThan(0);
    expect(bountyRemainingSec(NOW, NOW + WINDOW_MS), "到点应为 0").toBe(0);
    expect(bountyRemainingSec(NOW, NOW + WINDOW_MS + 86_400_000), "过期不该是负数").toBe(0);
  });
});

describe("悬赏 · 修形（合法板恒等、坏板落定义域、幂等）", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    resetSaveReader();
    seed();
  });

  it("合法板经 sanitize 前后逐字段相同，再修一次也不动（幂等）", () => {
    const bounty = useBountyStore();
    bounty.sync(NOW);
    const before = JSON.stringify({ orders: bounty.orders, bountyAt: bounty.bountyAt });
    bounty.sanitize();
    const once = JSON.stringify({ orders: bounty.orders, bountyAt: bounty.bountyAt });
    expect(once, "合法板被修形改动了").toBe(before);
    bounty.sanitize();
    expect(
      JSON.stringify({ orders: bounty.orders, bountyAt: bounty.bountyAt }),
      "修形不是幂等",
    ).toBe(once);
  });

  it("坏单：烂纸丢弃，留下者每个字段都落回定义域且单号连续", () => {
    const bounty = useBountyStore();
    bounty.orders = [
      {
        idx: 9,
        kind: "herb",
        kindId: "herb",
        target: -5,
        tier: -3,
        reward: { m: -7, e: 0 },
        extra: -2,
        claimed: "true",
      } as never,
      {
        idx: 9,
        kind: "pill",
        kindId: "p_juling",
        target: Number.NaN,
        tier: 2.9,
        reward: { m: 5, e: 1 },
        extra: 2.9,
        claimed: true,
      } as never,
      { kind: "nope" } as never,
      null as never,
      "x" as never,
      {
        idx: 0,
        kind: "ore",
        kindId: 42,
        target: 0,
        tier: Number.POSITIVE_INFINITY,
        reward: null,
        extra: Number.NaN,
        claimed: 1,
      } as never,
    ] as never;
    bounty.bountyAt = -100;
    bounty.sanitize();

    expect(bounty.bountyAt, "负时刻没夹回 0").toBe(0);
    expect(bounty.orders.length, "认不得的门类/非对象没被丢弃").toBe(3);
    expect(bounty.orders.map((o) => o.idx)).toEqual([0, 1, 2]);
    for (const o of bounty.orders) {
      expect(Number.isInteger(o.target) && o.target >= 1, `${o.kind} target 越界`).toBe(true);
      expect(Number.isInteger(o.tier) && o.tier >= 0, `${o.kind} tier 越界`).toBe(true);
      expect(
        Number.isFinite(toNum(o.reward)) && toNum(o.reward) >= 0,
        `${o.kind} reward 越界`,
      ).toBe(true);
      expect(Number.isInteger(o.extra) && o.extra >= 0, `${o.kind} extra 越界`).toBe(true);
      expect(typeof o.claimed, `${o.kind} claimed 不是布尔`).toBe("boolean");
    }
    // 非对象 / 未知门类被丢掉；
    expect(bounty.orders.map((o) => o.kind)).toEqual(["herb", "pill", "ore"]);

    const once = JSON.stringify(bounty.orders);
    bounty.orders = [
      ...bounty.orders,
      {
        idx: 7,
        kind: "pill",
        kindId: "",
        target: 3,
        tier: 0,
        reward: gn(0),
        extra: 0,
        claimed: false,
      },
    ];
    bounty.sanitize();
    expect(JSON.stringify(bounty.orders.slice(0, 3)), "第二次修形改动了上一轮的合法结果").toBe(
      once,
    );
    expect(bounty.orders[3]?.idx, "补进来的.php单没有重排单号").toBe(3);
  });
});

describe("悬赏 · 交货原子性与账目", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    resetSaveReader();
    seed();
  });

  it("交不起时一物不动、单不盖已交：herb / ore / pill / 贡器逐路", () => {
    const bounty = useBountyStore();
    const res = useResourcesStore();
    const t = Date.now();
    bounty.sync(t);

    const herb = slotOf("herb");
    const ore = slotOf("ore");
    const pill = slotOf("pill");
    expect(bounty.claim(herb.idx), "没有灵草却交成了").toBe("insufficient");
    expect(herb.claimed).toBe(false);
    expect(res.herb, "交不起却扣了灵草").toBe(0);

    res.addSmall("ore", ore.target - 1);
    expect(bounty.claim(ore.idx), "玄铁差一枚却交成了").toBe("insufficient");
    expect(ore.claimed).toBe(false);
    expect(res.ore, "交不起却扣了玄铁").toBe(ore.target - 1);

    useInventoryStore().addPill(pill.kindId, pill.target - 1);
    expect(bounty.claim(pill.idx), "丹差一枚却交成了").toBe("insufficient");
    expect(pill.claimed).toBe(false);
    expect(useInventoryStore().pills[pill.kindId], "交不起却扣了丹").toBe(pill.target - 1);

    const equipSlot = slotOf("equip");
    expect(bounty.claim(equipSlot.idx), "行囊空却交成了贡器").toBe("nobag");
    expect(equipSlot.claimed).toBe(false);
    equip("too-low", equipSlot.tier - 1, "divine");
    expect(bounty.claimEquip(equipSlot.idx, "too-low"), "不够阶的兵刃被收下了").toBe(
      "insufficient",
    );
    expect(useInventoryStore().findItem("too-low"), "不够阶的兵刃离包了").not.toBeUndefined();
  });

  it("交得起时账目等于单面值：材料/丹按固定价，贡器按实交之品现算", () => {
    const bounty = useBountyStore();
    const res = useResourcesStore();
    const inventory = useInventoryStore();
    const t = Date.now();
    bounty.sync(t);

    const herb = slotOf("herb");
    res.addSmall("herb", herb.target);
    const beforeHerb = stoneNow();
    expect(bounty.claim(herb.idx)).toBe("ok");
    expect(res.herb, "灵草没按 target 扣").toBe(0);
    expect(stoneNow() - beforeHerb).toBeCloseTo(toNum(herb.reward), 4);
    expect(herb.claimed).toBe(true);

    const ore = slotOf("ore");
    res.addSmall("ore", ore.target);
    const beforeOre = stoneNow();
    expect(bounty.claim(ore.idx)).toBe("ok");
    expect(res.ore, "玄铁没按 target 扣").toBe(0);
    expect(stoneNow() - beforeOre).toBeCloseTo(toNum(ore.reward), 4);

    const pill = slotOf("pill");
    inventory.addPill(pill.kindId, pill.target);
    const beforePill = stoneNow();
    const beforeWudao = res.wudao;
    expect(bounty.claim(pill.idx)).toBe("ok");
    expect(inventory.pills[pill.kindId] ?? 0, "丹没按 target 扣").toBe(0);
    expect(stoneNow() - beforePill).toBeCloseTo(toNum(pill.reward), 4);
    expect(res.wudao - beforeWudao, "募丹单的悟道添头没入账").toBe(pill.extra);

    const equipSlot = slotOf("equip");
    equip("pick-me", equipSlot.tier + 1, "divine");
    equip("keep-me", equipSlot.tier, "fine");
    const rank = qualityDef("divine").rank;
    const expected = equipBountyReward(equipSlot.tier + 1, rank);
    const beforeEquip = stoneNow();
    const beforeDust = res.dust;
    expect(bounty.claimEquip(equipSlot.idx, "pick-me")).toBe("ok");
    expect(inventory.findItem("pick-me"), "点选的兵刃没离包").toBeUndefined();
    expect(inventory.findItem("keep-me"), "没点选的那件被顺手收走了").not.toBeUndefined();
    expect(stoneNow() - beforeEquip, "贡器赏格没按实交之品（阶）现算").toBeCloseTo(
      toNum(expected.stone),
      4,
    );
    expect(res.dust - beforeDust, "贡器器尘没按品质 rank 现算").toBe(expected.dust);
  });

  it("已交的单不能再交，也不扣第二份；认不得的单号返回 missing", () => {
    const bounty = useBountyStore();
    const res = useResourcesStore();
    const t = Date.now();
    bounty.sync(t);
    const herb = slotOf("herb");
    res.addSmall("herb", herb.target * 2);
    expect(bounty.claim(herb.idx)).toBe("ok");
    const stone = stoneNow();
    const herbLeft = res.herb;
    expect(bounty.claim(herb.idx), "已交的单又成交了一次").toBe("claimed");
    expect(stoneNow(), "已交的单又入了一笔灵石").toBe(stone);
    expect(res.herb, "已交的单又扣了一次货").toBe(herbLeft);
    expect(bounty.claim(99), "不存在的单号没报 missing").toBe("missing");
  });
});

describe("悬赏 · 换版边界（B16 / B17，已登记未修）", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    resetSaveReader();
    seed();
  });

  it("窗口内不再换版；正好到点换一版；换版后倒计时回满", () => {
    const bounty = useBountyStore();
    bounty.sync(NOW);
    const first = bounty.orders;
    bounty.sync(NOW + WINDOW_MS - 1);
    expect(bounty.orders, "窗口内换版了").toBe(first);
    bounty.sync(NOW + WINDOW_MS);
    expect(bounty.orders, "正好到点却没换版").not.toBe(first);
    expect(bounty.bountyAt).toBe(NOW + WINDOW_MS);
    expect(bountyRemainingSec(bounty.bountyAt, NOW + WINDOW_MS)).toBeCloseTo(
      BOUNTY_REFRESH_SECONDS,
      6,
    );
  });

  /**
   * B16：`claim` 的换版保护只对**第一次**调用有效。
   *
   * 这里不是在守「两次都能拒」——门店层没有调用方的批次概念，现状就是
   * 第二次会在新板上成交。登记它是为了让 `MarketView.claimAllAuto` 的修复
   * （先记板引用、板一变就停）有一个可复现的落差读数：一次换版会让
   * 后续单扣掉玩家没看过的货。
   */
  it("换版竞态：第一单 expired，第二单却在新板上成交（B16 现状）", () => {
    const bounty = useBountyStore();
    const res = useResourcesStore();
    bounty.sync(NOW);
    res.addSmall("herb", 100);
    res.addSmall("ore", 100);
    // 屏幕上是旧板，点「一键交」时已过换版窗口
    bounty.bountyAt = 0;
    const old = bounty.orders;
    const oldOre = old.find((o) => o.kind === "ore")!;
    const oreBefore = res.ore;

    expect(bounty.claim(old[0]!.idx), "第一单没有挡下换版").toBe("expired");
    expect(bounty.orders, "第一单之后板应当已换新").not.toBe(old);
    expect(
      bounty.claim(oldOre.idx),
      "第二单在新板上没有成交 —— 换版保护的作用域变了，请同步登记",
    ).toBe("ok");
    expect(res.ore, "新板上那张没看过的玄铁单扣了货").toBe(oreBefore - oldOre.target);
  });

  /**
   * B17：坏档的 pill 单只要 kindId 不是真实丹药就会被修形保留。
   * 它不能成交（`pills["nope"]` 永远不存在），会在换版前一直显示原始 id。
   * 对照 `stores/market.ts` 的货架修形：认不得的 `pillId` 整格丢弃。
   */
  it("坏单 pill 位：kindId 认不得也保留，标签退回原始 id（B17 现状）", () => {
    const bounty = useBountyStore();
    bounty.orders = [
      {
        idx: 0,
        kind: "pill",
        kindId: "nope",
        target: 3,
        tier: 0,
        reward: gn(100),
        extra: 0,
        claimed: false,
      },
    ];
    bounty.bountyAt = Date.now();
    bounty.sanitize();
    expect(bounty.orders[0]?.kindId, "修形没有校正 kindId（现状，登记为边界）").toBe("nope");
    const status = bountyStatus(bounty.orders[0]!, {
      herbs: 0,
      ore: 0,
      pills: {},
      bagTiers: [],
    });
    expect(status.ready, "认不得的丹单不可能被交掉").toBe(false);
    expect(status.shortText, "短差里露出的应是原始 id（界面拿 pillDef 兜底）").toContain("nope");
    expect(status.shortText).toContain("需 3");
    expect(bounty.claim(0), "认不得的丹单不该成交").toBe("insufficient");
  });

  it("只读页不换版：sync 不动板，空板也不会被填出来", () => {
    const bounty = useBountyStore();
    saveReader.value = true;
    try {
      bounty.sync(NOW);
      expect(bounty.orders, "只读页把悬赏板写出来了").toEqual([]);
      bounty.bountyAt = 0;
      bounty.sync(NOW);
      expect(bounty.orders, "只读页第二次 sync 仍写出了板").toEqual([]);
    } finally {
      resetSaveReader();
    }
  });
});
