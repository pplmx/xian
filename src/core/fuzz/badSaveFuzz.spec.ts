/**
 * 坏档修形 · `player.sanitize()` 对九个持久化字段的修复（F2 回归）
 *
 * ## 为什么补这一组（与既有判据的分工）
 *
 * `importCorruption.spec` 已经端到端跑过「分片为 null / 数组 / 空对象、字段全垃圾」，
 * 但它逐条点名的坏法里没有本文件这几个字段；`storeResilience.spec` 会**逐个持久化
 * 字段灌 `undefined`**，却只断言「sanitize 跑得完、结果可 JSON 序列化」——
 * 字段有没有被**修回可用形状**，它不管。
 *
 * 这两件事的差别正好是缺陷所在：`player.sanitize()` 修了道号、境界、寿元、秘境、
 * 道侣、区域事件、镇压、转世……但从前的版本对下面这些**持久化**字段一个都没修：
 *
 * ```text
 *   linggen          元素条件 choiceUnavailableReason 读 .roots.some → 非空串就抛
 *   nemeses          历练页 / 历世页 / 战后分析读 .filter/.find → null/串就抛
 *   eventChains      奇缘榜 chainLedger 直接下标 → null 就抛
 *   regionStats      区域卡 / 镇压进度直接下标 → null 就抛
 *   regionWins       世界记忆的胜场表（喂首领门槛）
 *   winStreak        连胜数（Math.floor 后可能成 NaN）
 *   lastCaveEventDay 洞府巡游日期
 *   fortuneChoices   机缘选择账
 *   dead             `"false"` 这种串是真值 —— 会被当成「已陨落」
 * ```
 *
 * 一份手改/写坏的 `player` 分片（导入门槛只要求 player 是对象）就能把它们带进来。
 * 后果按字段分成三档：
 *
 *   ① 渲染/结算**直接抛错**（linggen / nemeses / eventChains / regionStats）；
 *   ② 不抛错但读数变成 NaN，机制静默失效（winStreak / lastCaveEventDay）；
 *   ③ 语义反了（dead 的字符串真值）。
 *
 * 本文件把 ① 落成回归：两条用例走「导入 → 启动修形 → 消费侧 / 离线结算」的真实
 * 链路，现在应全绿（修复见 `stores/player.ts` 的 sanitize 末段）；`player: null`
 * 那条是从 `importCorruption.spec` 的既有意口径反证出来的**误报排除**，不重复计缺陷。
 *
 * ## 最小输入
 *
 * 导入信封 `{game:"xuanshu",version:2,exportedAt:<now>,data:{game:{started:true},
 * player:{major:3, linggen:"x", nemeses:null, eventChains:null, regionStats:null}}}`。
 * 导入返回 null（通过），之后 `sanitizeOfflineInputs()` 原样保留坏值 —— 这是
 * 玩家真实路径：导入 → 重载 → `engine.start()` 里先修形、再渲染/结算。
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { bootStores, installStorage } from "@/test/specKit";
import { importSaveText } from "@/core/save";
import { sanitizeOfflineInputs, settleOffline } from "@/core/offline";
import { choiceUnavailableReason } from "@/core/eventEngine";
import { useAdventureStore } from "@/stores/adventure";
import { useGameStore } from "@/stores/game";
import { usePlayerStore } from "@/stores/player";
import { chainLedger } from "@/ui/chainLedger";
import { CHAINS } from "@/data/chains";
import { REGIONS } from "@/data/regions";
import { clearAllSave, dropPendingWrites } from "@/utils/storage";
import { gn } from "@/utils/gnum";

/** 一份包着坏 player 的合法信封（导入门槛只看 player 是不是对象） */
function envelope(player: Record<string, unknown>, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    game: "xuanshu",
    version: 2,
    exportedAt: Date.now(),
    data: {
      game: { started: true },
      player,
      ...extra,
    },
  });
}

/** 历世页 / 历练页对宿敌表的那两条真实读法（不是另写一份新判据） */
function consumerErrors(): string[] {
  const player = usePlayerStore();
  const errors: string[] = [];
  const grab = (name: string, body: () => unknown): void => {
    try {
      void body();
    } catch (e) {
      errors.push(`${name}:${(e as Error).message}`);
    }
  };
  grab("nemeses.filter", () => player.nemeses.filter((n) => n.lossCount >= 3));
  grab("eventChains[chain.id]", () =>
    chainLedger(CHAINS, player.eventChains, { reachable: new Set() }),
  );
  grab("regionStats[id]", () => player.regionStats["qingyun"]?.totalFights);
  grab("regionWins[id]", () => player.regionWins["qingyun"] ?? 0);
  grab("fortuneChoices[id]", () => player.fortuneChoices["ft_ok"]);
  grab("linggen.roots.some", () =>
    choiceUnavailableReason(
      { label: "灵根选项", cond: { type: "element", el: "fire" } } as never,
      1,
    ),
  );
  return errors;
}

describe("坏档修形 · player.sanitize 的九个持久化字段", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    installStorage();
    dropPendingWrites();
    clearAllSave();
    setActivePinia(createPinia());
  });

  it("回归 F2-A：九个字段烂形时，修形后消费侧可读且形状可用", () => {
    const err = importSaveText(
      envelope({
        major: 3,
        linggen: "x",
        dead: "false",
        nemeses: null,
        eventChains: null,
        regionStats: null,
        regionWins: null,
        fortuneChoices: { ft_ok: "take", ft_bad: "nonsense" },
        winStreak: "x",
        lastCaveEventDay: "x",
      }),
    );
    expect(err, "这份坏档应当通过导入门槛（player 仍是对象）").toBeNull();

    bootStores();
    usePlayerStore().sanitize();
    sanitizeOfflineInputs();
    const player = usePlayerStore();

    // 先在**消费侧**取证据：这几条就是视图/结算里的真实读法。
    expect(consumerErrors(), "坏档字段没修好，消费侧仍在抛错").toEqual([]);

    // 再把「修成什么形状」钉死，免得将来只吞异常不修数据。
    expect(Array.isArray(player.nemeses), "nemeses 应被修回数组").toBe(true);
    expect(
      typeof player.eventChains === "object" && player.eventChains !== null,
      "eventChains 应被修回对象",
    ).toBe(true);
    expect(
      typeof player.regionStats === "object" && player.regionStats !== null,
      "regionStats 应被修回对象",
    ).toBe(true);
    expect(typeof player.winStreak, "winStreak 应被修回数字").toBe("number");
    expect(player.winStreak, "坏 winStreak 应回到 0").toBe(0);
    expect(player.lastCaveEventDay, "坏 lastCaveEventDay 应回到 0").toBe(0);
    expect(player.dead, 'dead 只认 === true，字符串 "false" 应被当成未陨落').toBe(false);
    expect(player.regionWins, "regionWins 应被修回对象").toEqual({});
    expect(player.fortuneChoices, "fortuneChoices 应只保留合法取值").toEqual({ ft_ok: "take" });
    expect(
      player.linggen === null || Array.isArray(player.linggen.roots),
      "linggen 应被修回 null 或带 roots 数组的形状",
    ).toBe(true);
  });

  it("回归 F2-B：同一份坏档带在途历练时，离线结算不抛错且照常记账", () => {
    const now = Date.now();
    // 取最高层级的地界 + 境界 0 的玩家：这一程必是「打不过 → 记败场」，
    // 修复前会走到 recordLossBatch(player.nemeses=null, …) —— 那里对 null 调 .find。
    const region = REGIONS.reduce((a, b) => (b.tier > a.tier ? b : a), REGIONS[0]!);
    const err = importSaveText(
      envelope(
        {
          major: 0,
          sub: 0,
          linggen: "x",
          dead: "false",
          nemeses: null,
          eventChains: null,
          regionStats: null,
          regionWins: null,
          fortuneChoices: null,
          winStreak: "x",
          lastCaveEventDay: "x",
        },
        {
          adventure: {
            session: {
              regionId: region.id,
              mode: "normal",
              startedAt: now - 3 * 3600_000,
              endsAt: now + 99 * 3600_000,
              nextBattleAt: 0,
              wins: 0,
              losses: 0,
              events: 0,
              stoneGain: gn(0),
              expGain: gn(0),
              itemGain: 0,
              wudaoGain: 0,
              dustGain: 0,
            },
          },
        },
      ),
    );
    expect(err).toBeNull();
    bootStores();
    // 导入会把 lastActiveAt 重戳成「现在」（这是有意的：导入不从旧时间戳扣离线），
    // 这里手动拨回三小时，模拟「坏档在本机又挂了三小时」的真实路径。
    useGameStore().lastActiveAt = now - 3 * 3600_000;
    usePlayerStore().sanitize();
    sanitizeOfflineInputs();
    expect(useAdventureStore().session, "夹具失效：历练会话没水合进来").not.toBeNull();

    let summary: ReturnType<typeof settleOffline> = null;
    expect(() => {
      summary = settleOffline(now);
    }, "坏档把整段离线结算打崩，归来卷轴直接没了").not.toThrow();
    expect(summary, "修形后离线结算必须照常产出归来卷轴").not.toBeNull();
    // 防空转：这份夹具是「打不过的高阶地界」，必须有败场/战斗被真的算进去
    expect(summary!.battles, "离线这一程一场都没打 —— 夹具没造出有效会话").toBeGreaterThan(0);
    expect(Array.isArray(usePlayerStore().nemeses), "败场记账后 nemeses 仍是数组").toBe(true);
    expect(consumerErrors(), "结算后消费侧仍不可读").toEqual([]);
  });

  it("（误报排除）player:null 被导入门槛接受是**有意**的，修形后仍可用", () => {
    /*
     * 这条是给「导入门槛用 typeof 判空、于是把 null 当对象」那个疑点的排除记录。
     * `importCorruption.spec` 的 NASTY 第一行就写着「player 是 null」：设计选择是
     * **接受半损坏档、由各 store 的 sanitize 修成形**，而不是把玩家挡在门外。
     * 「接受」本身不是缺陷；缺陷只在「接受了却修不回来」（上面两条）。
     */
    expect(importSaveText(envelope({}, { player: null }))).toBeNull();
    bootStores();
    sanitizeOfflineInputs();
    const player = usePlayerStore();
    expect(typeof player.major, "player:null 修形后 major 必须是数字").toBe("number");
    expect(Array.isArray(player.nemeses), "默认 nemeses 是数组").toBe(true);
  });
});
