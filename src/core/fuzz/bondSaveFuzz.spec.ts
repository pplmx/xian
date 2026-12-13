/**
 * 道侣 · 待决事件的悬空指针（F12 回归）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * 道侣线的既有判据很密：`bondEvents.spec` 守触发点与选项、`bondCausality.spec` 守
 * 因果、`bondTiming` / `bondEventGap` 守机会点门槛、`bondQuiet` 守四种「没事说」。
 * 它们都从**合法状态**出发；`badSaveFuzz.spec` 修形的是 player 的九个字段，
 * 道侣这里只夹了三维数值（`stores/player.ts` 的 bond 分支）。
 *
 * 漏掉的是这条链上唯一的**指针对外键**：`pendingEventId`。
 *
 *   `offerBondEvent`：`if (b.pendingEventId) return null`（daoluService.ts:395）
 *   `pendingBondEvent`：`bondEventDef(id) ?? null` —— 未知 id 返回 null
 *   `bondEventGap`：pending 非空时也返回 null
 *
 * 三者叠起来，一个不存在的 id 会产生一种**界面上什么都不显示、机制上永远不恢复**的
 * 状态：既没有待决事件可点，也不会再抽下一件，连「还差几个情境」都不报 ——
 * BondDialog 落回「此刻没有未了之言」的 idle 文案，还建议「多走几处地界」。
 *
 * ## 输入空间
 *
 * 导入信封里的 `player.bond.pendingEventId` / `player.bond.doneEvents` 任意字符串。
 * 导入门槛只校验 `data.player` 是对象（与 F2/F8 同一口径）；
 * 另一个不靠手改档的真实路径是**后续版本删改/重命名事件 id**：旧档里正挂着的
 * 待决事件当场变成悬空指针。
 *
 * 修复：`player.sanitize()` 只保留 `BOND_EVENTS` 里真实存在的 id（pending 悬空则
 * 置 null，doneEvents 过滤未知项）—— 与 rules / foe / regionEvent 的修形同一种做法。
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { bootStores, installStorage } from "@/test/specKit";
import { importSaveText } from "@/core/save";
import { sanitizeOfflineInputs } from "@/core/offline";
import { clearAllSave, dropPendingWrites } from "@/utils/storage";
import { usePlayerStore } from "@/stores/player";
import { DAOLU } from "@/data/daolu";
import { BOND_EVENTS } from "@/data/bondEvents";
import { bondEventGap, currentBond, offerBondEvent, pendingBondEvent } from "@/core/daoluService";

const DAOLU_ID = DAOLU[0]!.id;
const KNOWN_EVENT = BOND_EVENTS.find((e) => e.minStageIndex <= 2)!.id;
const STALE_EVENT = "be_removed_from_content";

function envelope(bond: Record<string, unknown> | null): string {
  return JSON.stringify({
    game: "xuanshu",
    version: 2,
    exportedAt: Date.now(),
    data: {
      game: { started: true },
      player: { major: 10, bond },
    },
  });
}

/** 合法道侣状态：together（事件门槛 2）+ 机会点已过门槛，随时可抽下一件 */
function legalBond(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    daoluId: DAOLU_ID,
    stage: "together",
    fate: 40,
    trust: 25,
    accord: 30,
    shared: 1,
    metAt: Date.now(),
    fallen: false,
    departed: false,
    doneEvents: [],
    pendingEventId: null,
    opportunities: 999,
    nextEventAt: 0,
    lastKind: null,
    ...over,
  };
}

beforeEach(() => {
  vi.unstubAllGlobals();
  installStorage();
  dropPendingWrites();
  clearAllSave();
  setActivePinia(createPinia());
});

describe("F12 悬空的待决事件 id 会让道侣线静默停摆", () => {
  it("导入坏档 → sanitize：悬空 pending 必须清掉，事件抽取恢复推进", () => {
    const err = importSaveText(envelope(legalBond({ pendingEventId: STALE_EVENT })));
    expect(err, "这份坏档应当通过导入门槛（player 仍是对象）").toBeNull();

    bootStores();
    usePlayerStore().sanitize();
    sanitizeOfflineInputs();

    const bond = currentBond();
    expect(bond, "合法道侣不该被整块作废").not.toBeNull();
    expect(
      bond!.pendingEventId,
      "悬空事件 id 没被修掉 —— offerBondEvent 会永远返回 null",
    ).toBeNull();
    expect(pendingBondEvent(), "界面这一侧本来就读不出这件事").toBeNull();
    // 修前 bondEventGap 也返回 null（被 pending 挡住），所以玩家连「还差几个情境」都看不到
    expect(bondEventGap(), "机会点门槛应重新可见").not.toBeNull();

    // 恢复的真实读法：下一次 boss 情境必须能给出事件（be_recipe 在 together 档开着）
    const offered = offerBondEvent("bossDefeated");
    expect(offered, "悬空 pending 清掉后，抽取必须恢复").not.toBeNull();
    expect(currentBond()!.pendingEventId).toBe(offered!.id);
    expect(pendingBondEvent()?.id).toBe(offered!.id);
  });

  it("doneEvents 只留真实事件 id：合法项保留、未知项丢弃（不留第二本账）", () => {
    importSaveText(
      envelope(
        legalBond({
          doneEvents: [KNOWN_EVENT, STALE_EVENT],
          pendingEventId: STALE_EVENT,
        }),
      ),
    );
    bootStores();
    usePlayerStore().sanitize();

    const bond = currentBond()!;
    expect(bond.doneEvents).toEqual([KNOWN_EVENT]);
    expect(bond.pendingEventId).toBeNull();
  });

  it("守卫：合法 pending 必须原样保留，不许把好档一起清掉", () => {
    importSaveText(envelope(legalBond({ pendingEventId: KNOWN_EVENT })));
    bootStores();
    usePlayerStore().sanitize();

    expect(currentBond()!.pendingEventId).toBe(KNOWN_EVENT);
    expect(pendingBondEvent()?.id).toBe(KNOWN_EVENT);
  });

  it("守卫：认不得的道侣 id 仍整块作废（原有修形口径不变）", () => {
    importSaveText(envelope(legalBond({ daoluId: "dl_nope" })));
    bootStores();
    usePlayerStore().sanitize();
    expect(currentBond()).toBeNull();
  });

  it("最小单元：直接把悬空 id 写进 store，sanitize 也必须修回来", () => {
    bootStores();
    const player = usePlayerStore();
    player.setBond({
      daoluId: DAOLU_ID,
      stage: "together",
      fate: 40,
      trust: 25,
      accord: 30,
      shared: 1,
      metAt: Date.now(),
      fallen: false,
      doneEvents: [],
      pendingEventId: STALE_EVENT,
      opportunities: 999,
      nextEventAt: 0,
    } as never);
    expect(offerBondEvent("bossDefeated"), "先证明悬空 id 确实卡死").toBeNull();

    player.sanitize();
    expect(currentBond()!.pendingEventId).toBeNull();
    expect(offerBondEvent("bossDefeated"), "修形后抽取恢复").not.toBeNull();
  });
});
