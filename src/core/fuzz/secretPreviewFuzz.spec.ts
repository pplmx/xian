/**
 * 秘境战前预览 · 随机源与状态机（F10 回归）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * `secretRealm.spec` 的「战前预览与实战同源」守的是**敌人快照**（进境即落档、
 * 预览与实战读同一份、战利/逐出余量/终层同源）。它没有问：**预览自己读了哪条随机流**。
 *
 * `secretLayerPreview` 用全局 `rng` 跑 `sampleWinRate(..., 3)` —— 3 场采样，而
 * `fightSecretLayer` 用的是**同一条全局流**。于是两件事同时发生：
 *
 *   ① 同一状态连读两次预览，读数可能不同（seed 2：凶多吉少 → 五五之数）；
 *   ② 有没有渲染过预览，会改变同一场实战的战报（seed 2：60 个种子里 3 个不同）。
 *
 * 这与 `ad9d3569`（忆战/重写/试炼共用全局流）与 `7a66ee18`（六流派预估共用一条流）
 * 是同一族缺陷；`expedition` 的修法是按组派生独立子流（`rngFor`），本文件要求
 * 秘境预览也**不消费全局 rng**：同一状态多次预览逐位一致，且预览不改变后续实战。
 *
 * ## 输入空间
 *
 * `(major, 九槽 tier32 天品, 秘境定义, 已落档 foe, 全局种子)`。强装夹具用固定种子
 * 生成、uid 重写为稳定值 —— 只看数值，不依赖引擎掷出的 uid。
 *
 * 修复前：同状态两档 / 推进全局流 / 战报改写三条红。修复后全绿。状态机与资源账
 * 是一直成立的守卫，空转下限由 `guard === 3` 与 `cleared` 断言把住。
 */
import { afterEach, describe, expect, it, beforeEach } from "vite-plus/test";
import { gn, toNum } from "@/utils/gnum";
import { RandomService, mulberry32, rng } from "@/utils/random";
import { resetPinia } from "@/test/specKit";
import { usePlayerStore } from "@/stores/player";
import { useInventoryStore } from "@/stores/inventory";
import { useResourcesStore } from "@/stores/resources";
import { EQUIPMENT_TEMPLATES } from "@/data/equipment";
import { SECRET_REALMS } from "@/data/secretRealms";
import { generateEquipment } from "@/core/equipGen";
import {
  currentRealm,
  enterSecretRealm,
  fightSecretLayer,
  secretLayerPreview,
  secretLayerReward,
  tierOfMajor,
  type SecretRealmState,
} from "@/core/secretRealm";

const GLOBAL_RNG = rng as unknown as { rand: () => number };
const ORIGINAL_RAND = GLOBAL_RNG.rand;

function seed(tag: number): void {
  GLOBAL_RNG.rand = mulberry32(tag);
}

/** 九槽高品高阶：让秘境胜负走到边界，预览的三取样才有翻档空间 */
function strongPlayer(major: number): void {
  const player = usePlayerStore();
  player.major = major;
  const inv = useInventoryStore();
  const rr = new RandomService(mulberry32(major * 7 + 1));
  for (let i = 0; i < 9; i += 1) {
    const inst = generateEquipment(32, rr, { minQualityRank: 8 });
    inst.uid = `hero-${i}`;
    inst.tier = 32;
    inv.addEquipment(inst);
    const slot = EQUIPMENT_TEMPLATES.find((t) => t.id === inst.templateId)?.slot;
    if (slot) inv.equip(inst.uid, slot);
  }
  useResourcesStore().addStone(gn(1e15));
}

/** 进境（种子 41）并冻结一份深拷贝 —— 后续每次预览都喂同一份状态 */
function enterKurong(major = 5): SecretRealmState {
  strongPlayer(major);
  seed(41);
  expect(enterSecretRealm("sr_kurong").ok).toBe(true);
  return JSON.parse(JSON.stringify(currentRealm())) as SecretRealmState;
}

/** 把已落档的敌人改成必胜/必败（仍是合法快照形状） */
function withFoe(st: SecretRealmState, kind: "weak" | "strong"): SecretRealmState {
  const foe = st.foe!;
  return {
    ...st,
    foe: {
      ...foe,
      attack: kind === "weak" ? gn(0) : gn(1e18),
      defense: gn(0),
      maxHp: kind === "weak" ? gn(1) : gn(1e18),
      speed: 0,
    },
  };
}

beforeEach(() => {
  resetPinia();
});

afterEach(() => {
  GLOBAL_RNG.rand = ORIGINAL_RAND;
});

describe("F10 预览不许消费全局随机流", () => {
  it("同一状态、同一起点：连读两次预览，胜算档必须一致", () => {
    const st = enterKurong(5);
    seed(2);
    const first = secretLayerPreview(st).winText;
    const second = secretLayerPreview(st).winText;
    expect(second, `同一状态两次预览给了两个档：${first} / ${second}`).toBe(first);
  });

  it("预览不推进全局流：有无预览，同一种子下的下一颗随机数相同", () => {
    const st = enterKurong(5);
    seed(424242);
    const withoutPreview = GLOBAL_RNG.rand();
    seed(424242);
    secretLayerPreview(st);
    const afterPreview = GLOBAL_RNG.rand();
    expect(afterPreview, "预览消费了全局 rng，后面整局随机序列都错位").toBe(withoutPreview);
  });

  it("预览改变后续实战：同一种子下，直接打 vs 先预览再打，战报逐字段相等", () => {
    const st = enterKurong(5);
    const player = usePlayerStore();
    player.setSecretRealm(st);
    seed(2);
    const direct = fightSecretLayer()!;
    player.setSecretRealm(st);
    seed(2);
    secretLayerPreview(st);
    const afterPreview = fightSecretLayer()!;
    expect(afterPreview.lines, "渲染一次卡片就改变了这一场的战报").toEqual(direct.lines);
    expect(afterPreview.win, "胜负被预览改写了").toBe(direct.win);
  });
});

describe("秘境状态机（守卫：无新反例）", () => {
  it("预览是状态的纯函数：不改状态、战利/余量/终层与结算同源", () => {
    const st = enterKurong(5);
    const snapshot = JSON.stringify(st);
    const pv = secretLayerPreview(st);
    expect(JSON.stringify(st), "预览改写了秘境状态").toBe(snapshot);
    expect(pv.foe).toEqual(st.foe);
    expect(pv.reward).toEqual(
      secretLayerReward(
        tierOfMajor(5),
        st.layer,
        SECRET_REALMS.find((d) => d.id === "sr_kurong")!.rewardMult,
      ),
    );
    expect(pv.lossesLeft).toBe(2 - st.losses);
    expect(pv.isFinalLayer).toBe(st.layer >= 3);
    expect([0.08, 0.4, 0.72, 0.93]).toContain(pv.rate);
  });

  it("必赢到底：三层递进、战利入账、终层清空；层层不变量成立", () => {
    const st = enterKurong(5);
    const player = usePlayerStore();
    const res = useResourcesStore();
    const def = SECRET_REALMS.find((d) => d.id === "sr_kurong")!;
    const tier = tierOfMajor(5);
    player.setSecretRealm(st);
    let guard = 0;
    let cleared = false;
    while (currentRealm() && guard < 6) {
      const cur = withFoe(currentRealm()!, "weak");
      player.setSecretRealm(cur);
      expect(secretLayerPreview(cur).winText).toBe("胜算在握");
      expect(cur.layer).toBe(cur.wins + 1);
      expect(cur.losses).toBeLessThan(2);
      const herbBefore = res.herb;
      const stoneBefore = toNum(res.spiritStone);
      const spoilsBefore = cur.spoils.length;
      const out = fightSecretLayer()!;
      const rw = secretLayerReward(tier, cur.layer, def.rewardMult);
      /*
       * 前两层只发战利，账必须逐位相等；终层除了战利还发最终宝藏（入包/折算），
       * 可能顺带触发一次装备收集成就（奖励含灵草），故终层只要求「不少于战利」。
       * 这样既不放过漏发，也不把成就奖励误判成秘境多给。
       */
      const herbDelta = res.herb - herbBefore;
      const stoneDelta = toNum(res.spiritStone) - stoneBefore;
      if (cur.layer === 3) {
        expect(herbDelta, "终层灵草少于战利").toBeGreaterThanOrEqual(rw.material);
        expect(stoneDelta, "终层灵石少于战利").toBeGreaterThanOrEqual(toNum(rw.stone) - 1);
      } else {
        expect(herbDelta, "灵草战利与结算不同源").toBe(rw.material);
        expect(stoneDelta, "灵石战利与结算不同源").toBeCloseTo(toNum(rw.stone), 0);
      }
      if (out.finished) {
        expect(out.cleared).toBe(true);
        expect(currentRealm()).toBeNull();
        cleared = true;
      } else {
        const next = currentRealm()!;
        expect(next.layer).toBe(cur.layer + 1);
        expect(next.wins).toBe(cur.wins + 1);
        expect(next.spoils.length).toBe(spoilsBefore + out.lines.length);
        expect(next.carriedHpPct).toBeGreaterThanOrEqual(0.05);
        expect(next.carriedHpPct).toBeLessThanOrEqual(1);
        expect(next.foe).toBeDefined();
      }
      guard += 1;
    }
    expect(guard, "空转：三层没走完").toBe(3);
    expect(cleared, "必胜路线却没通关").toBe(true);
  });

  it("必败到底：两次被逐出，状态清空", () => {
    const st = enterKurong(5);
    const player = usePlayerStore();
    player.setSecretRealm(st);
    let guard = 0;
    while (currentRealm() && guard < 6) {
      const cur = withFoe(currentRealm()!, "strong");
      player.setSecretRealm(cur);
      fightSecretLayer();
      guard += 1;
    }
    expect(guard, "空转：两次败场没走完").toBe(2);
    expect(currentRealm()).toBeNull();
  });
});
