/**
 * 转世 / 道果 · 逆旅契坏档与两条出口（第十组第一个模块）
 *
 * ## 为什么是这一组
 *
 * 转世的**预告 ↔ 交割**已由第四组与第十三批属性化（F17–F19 / #68–#70）；
 * 道果的**第二个出口**（换一方天地）有 `worldReroll.spec` 七条；转世确认的账目
 * 有 `reincarnationConfirm.spec`。漏掉的是**本条存档字段的修形**：
 * `reincarnation.trial`（本世逆旅契）在 `player.sanitize()` 里一直原样透传
 * （`r?.trial ?? null`），而它同时是「这一世还能不能立契」的闸。
 *
 * ## 输入空间
 *
 * `trial ∈ {合法契, 认不得的 id, 缺 trialId, 字符串, 数字, 数组, at/paid 坏值}`
 * × `daoFruit ∈ {0, 刚好够, 远超}` × `存档进入路径 = 真导入 → 水合 →
 * sanitizeOfflineInputs()`（与 `importCorruption.spec` / F31 同一条路）。
 * × 历世履历里的 `trialId ∈ {已知, 未知}`。固定种子，无随机源。
 *
 * ## F33 的旧实现
 *
 * `stores/player.ts` 的 `sanitize()` 写 `trial: r?.trial ?? null`：认不得的契 id
 * 被当成「已签」——`canSignLifeTrial()` 全 false、`signLifeTrial()` 只回一句
 * 「此生已有契在身」，而 `activeLifeTrial()` 认不得（契的战斗规则一条不生效）。
 * 这组用例在旧实现上红；修形后绿，且合法契不误伤。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { bootStores, installStorage } from "@/test/specKit";
import { importSaveText } from "@/core/save";
import { sanitizeOfflineInputs } from "@/core/offline";
import {
  canSignLifeTrial,
  activeLifeTrial,
  signLifeTrial,
  archiveLifeTrial,
} from "@/core/lifeTrialService";
import { lifeEpitaph } from "@/core/lifeEpitaph";
import { lifeTrialArchive } from "@/ui/lifeTrialArchive";
import { LIFE_TRIALS, isPurelyAdverse, lifeTrialDef } from "@/data/lifeTrials";
import { SAVE_VERSION } from "@/utils/storage";
import { usePlayerStore } from "@/stores/player";
import { useInventoryStore } from "@/stores/inventory";

const ENVELOPE = (data: Record<string, unknown>): string =>
  JSON.stringify({ game: "xuanshu", version: SAVE_VERSION, exportedAt: Date.now(), data });

const TRIAL = LIFE_TRIALS[0]!;
const COST = TRIAL.cost;
const ENOUGH = COST + 7;

/** 真导入 → 水合 → 与引擎启动同一条修形链 */
function importThenSanitize(player: Record<string, unknown>): void {
  const err = importSaveText(
    ENVELOPE({ game: { started: true, lastActiveAt: Date.now() }, player }),
  );
  expect(err, "这份坏法应当被修成形，而不是被导入门槛拒绝").toBeNull();
  bootStores();
  sanitizeOfflineInputs();
}

beforeEach(() => {
  installStorage();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("F33 · 认不得的逆旅契不能当「已签」", () => {
  const BAD_TRIALS: { name: string; trial: unknown }[] = [
    { name: "未知契 id", trial: { trialId: "trial_removed_from_content", at: 1, paid: 3 } },
    { name: "缺 trialId", trial: { at: 1, paid: 3 } },
    { name: "trialId 不是字符串", trial: { trialId: 42, at: 1, paid: 3 } },
    { name: "字符串", trial: "trial_removed_from_content" },
    { name: "数字", trial: 7 },
    { name: "数组", trial: [TRIAL.id] },
    { name: "布尔真", trial: true },
  ];

  for (const bad of BAD_TRIALS) {
    it(`${bad.name}：修成 null，canSignLifeTrial 恢复可选，签下只扣一次款`, () => {
      importThenSanitize({ major: 3, reincarnation: { daoFruit: ENOUGH, trial: bad.trial } });
      const player = usePlayerStore();

      expect(player.reincarnation.trial, "坏契被当成了在身").toBeNull();
      expect(activeLifeTrial(), "坏契不该生效（它认不得）").toBeNull();
      expect(player.reincarnation.daoFruit, "修形不该动道果余额").toBe(ENOUGH);

      // 闸门必须重新打开：界面上那些「可补契」的按钮才真的能按
      expect(canSignLifeTrial(TRIAL.id), "坏契把这一世的道果出口整条锁死了").toBe(true);
      expect(signLifeTrial(TRIAL.id), "修形之后应当签得下").toBe(true);
      expect(player.reincarnation.daoFruit, "签契扣款与价目同源").toBe(ENOUGH - COST);
      expect(player.reincarnation.trial).toEqual({
        trialId: TRIAL.id,
        at: expect.any(Number),
        paid: COST,
      });
    });
  }

  it("合法契不误伤：保留、`at/paid` 坏值修成有限值、且不许反悔重签", () => {
    importThenSanitize({
      major: 3,
      reincarnation: {
        daoFruit: ENOUGH,
        trial: { trialId: TRIAL.id, at: "yesterday", paid: Number.NaN },
      },
    });
    const player = usePlayerStore();
    const state = player.reincarnation.trial!;

    expect(state.trialId).toBe(TRIAL.id);
    expect(Number.isFinite(state.at), "at 不是有限数").toBe(true);
    expect(state.paid, "paid 不是有限数").toBe(0);
    expect(activeLifeTrial()?.id, "合法契必须仍生效").toBe(TRIAL.id);
    expect(canSignLifeTrial(TRIAL.id), "一世只能签一份，不许反悔").toBe(false);
    const before = player.reincarnation.daoFruit;
    expect(signLifeTrial(LIFE_TRIALS[1]!.id), "已签还能再签").toBe(false);
    expect(player.reincarnation.daoFruit, "被拒的签约不许扣款").toBe(before);
  });

  it("契在身时的履历归档取的是同一份 id —— 修形后不会写出悬空 id", () => {
    importThenSanitize({
      major: 3,
      reincarnation: { daoFruit: ENOUGH, trial: { trialId: TRIAL.id } },
    });
    expect(archiveLifeTrial()).toBe(TRIAL.id);
    expect(lifeTrialArchive(archiveLifeTrial())?.name, "履历翻得出的仍是这一份契").toBe(TRIAL.name);
    expect(() =>
      lifeEpitaph({
        index: 1,
        major: 3,
        realmLabel: "元婴",
        age: 300,
        themeId: null,
        themeResult: null,
        insight: 0,
        trialId: TRIAL.id,
        at: 1,
      }),
    ).not.toThrow();
  });

  it("历世履历里的未知 trialId 只是「翻不出来」，不许让题跋抛错", () => {
    const record = {
      index: 1,
      major: 3,
      realmLabel: "元婴",
      age: 300,
      themeId: null,
      themeResult: null,
      insight: 0,
      trialId: "trial_removed_from_content",
      at: 1,
    };
    expect(lifeTrialArchive(record.trialId), "认不得的履历契应当只说没有").toBeNull();
    expect(() => lifeEpitaph(record)).not.toThrow();
    expect(lifeEpitaph(record), "认不得的契不许被编进题跋").not.toContain("逆境");
  });

  it("修形链不因坏 trial 中断：随后每一个分片照样修完", () => {
    importThenSanitize({
      major: 3,
      reincarnation: { trial: "not-a-trial" },
      inventory: { items: "not-an-array" },
    });
    // player 之后还有 inventory / quests / market / bounty / apprentice 等 15 步
    expect(Array.isArray(useInventoryStore().items), "player 一步抛错会让后面的分片全跳过").toBe(
      true,
    );
    expect(usePlayerStore().reincarnation.trial).toBeNull();
  });
});

describe("道果出口 · 价目与余额同源（守卫：不是新反例）", () => {
  it("签到第一份契要的正是数据层的 cost，付不起时一分不扣、契也不上身", () => {
    importThenSanitize({ major: 3, reincarnation: { daoFruit: 0, trial: null } });
    const player = usePlayerStore();
    expect(canSignLifeTrial(TRIAL.id), "0 道果也报可签").toBe(COST === 0);
    expect(signLifeTrial(TRIAL.id)).toBe(false);
    expect(player.reincarnation.daoFruit).toBe(0);
    expect(player.reincarnation.trial).toBeNull();
    expect(lifeTrialDef(TRIAL.id)?.cost).toBe(COST);
  });

  it("每份带战斗规则的契都通过「只许加难」检查（守卫，签名处同一判据）", () => {
    for (const def of LIFE_TRIALS) {
      expect(def.cost, `${def.id}:契不要道果`).toBeGreaterThan(0);
      if (def.rules) expect(isPurelyAdverse(def.rules), `${def.id}:rules 不是纯逆境`).toBe(true);
    }
  });
});
