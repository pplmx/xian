/**
 * 坏档边界 B51–B58 · 定向修形回归（B59 在 `saveEnvelopeShapeFuzz.spec.ts`）
 *
 * ## 为什么单开一份
 *
 * 此前三组整档 fuzz（`saveEnvelopeFuzz` / `saveEnvelopeNumericFuzz` /
 * `saveEnvelopeShapeFuzz`）把 B51–B59 登记为
 * 「只修形状不修语义」的边界：它们不崩、不产 NaN，但坏值会原样留在状态里。
 * 这一轮逐条把能安全收紧的修形补上，于是这些边界需要一份**带旧实现故障注入**的
 * 定向判据：同一份输入喂给旧实现必须仍违反期望，喂给现实现必须修回。
 *
 * ## 覆盖与旧实现口径
 *
 * ```text
 * B51  lore.seeded / inventory.seenSeeded / endgame.*TutorialSeen / game.started
 *      收成严格布尔；game.saveVersion 只落 [0, SAVE_VERSION] 的整数
 * B52  player.bond 的 falsy 非对象（0 / false / ""）→ null
 * B53  worldClears 负计数 → 0（此前已由 asNumberRecord(...,0) 夹住）；
 *      player.exp / age 负值 → 0
 * B55  insight=-1 首修 0、二次修不再被 insightOnLoad 补账；
 *      字段缺失的旧档仍按 count×14 补一次（迁移标记 insightSettled）
 * B56  dongfu.frac 整片写成数字 → 按白名单重建 herb/ore/wudao
 * B57  cultivation.learned / inventory.pills：floor 后为 0 的键直接丢弃
 * B58  linggen.growthMult 夹回合法域，cultPerSec 有限
 * ```
 *
 * 每条正例都配一条「旧实现原样装回」的对照：把父实现的字段还原包在 store 的
 * `sanitize` 外面，仍走 `importSaveText → bootStores → sanitizeOfflineInputs`
 * 真链路，断言旧实现下坏值确实留下 —— 这是判据判别力的可执行证明。
 *
 * 运行：`bun run test -- src/core/fuzz/saveBoundaryB51B59.spec.ts`
 */
/* oxlint-disable no-console -- 故障注入的旧行为要打出来作证据 */
import { describe, expect, it } from "vite-plus/test";
import { sanitizeOfflineInputs } from "@/core/offline";
import { importSanitizeAndBoot } from "@/core/fuzz/saveEnvelopeKit";
import { insightOnLoad } from "@/data/samsara";
import { DAOLU } from "@/data/daolu";
import { gn, gnZero } from "@/utils/gnum";
import { useGameStore } from "@/stores/game";
import { useLoreStore } from "@/stores/lore";
import { useInventoryStore } from "@/stores/inventory";
import { useEndgameStore } from "@/stores/endgame";
import { usePlayerStore } from "@/stores/player";
import { useCultivationStore } from "@/stores/cultivation";
import { useDongfuStore } from "@/stores/dongfu";

/**
 * 真导入链：信封 → importSaveText → bootStores → 可选旧实现注入 → 17 站修形。
 * 注入发生在水合之后、修形之前，与既有 fuzz 的故障注入同一时序。
 */
function loadEnvelope(data: Record<string, unknown>, install?: () => void): void {
  expect(importSanitizeAndBoot(data, install), "夹具失效：这份坏档应当通过导入门槛").toBeNull();
}

/** 把旧实现装回某个 store：先跑现修形，再把父实现「不修」的字段原样还原 */
function injectOld<S extends { sanitize: () => void }>(
  use: () => S,
  storeName: string,
  restore: (store: S) => void,
): void {
  const store = use();
  const original = store.sanitize.bind(store);
  store.sanitize = (): void => {
    original();
    console.log(`[旧实现注入] ${storeName} 保留坏值`);
    restore(store);
  };
}

/** 一份合法道侣态（B52 的「正常档不变」对照） */
function goodBond(): Record<string, unknown> {
  return {
    daoluId: DAOLU[0]!.id,
    stage: "met",
    fate: 20,
    trust: 20,
    accord: 20,
    shared: 1,
    metAt: 1_700_000_000_000,
    fallen: false,
    departed: false,
    doneEvents: [],
    opportunities: 1,
    nextEventAt: 0,
    pendingEventId: null,
    intentPending: false,
    intent: null,
  };
}

/** B51 的坏开关档 —— 正例与故障注入共用同一份输入 */
const B51_BAD = {
  game: { started: 1, saveVersion: 1.5 },
  player: { major: 3 },
  lore: { seeded: "true" },
  inventory: { seenSeeded: 1 },
  endgame: {
    endgameTutorialSeen: "yes",
    daoFruitTutorialSeen: 1,
    resourceDialogSeen: [],
    soulTutorialSeen: {},
  },
};

/** B51 的合法档 —— 「正常档逐字段不变」的对照 */
const B51_GOOD = {
  game: { started: true, saveVersion: 1 },
  player: { major: 3 },
  lore: { seeded: true },
  inventory: { seenSeeded: true },
  endgame: {
    endgameTutorialSeen: true,
    daoFruitTutorialSeen: false,
    resourceDialogSeen: false,
    soulTutorialSeen: true,
  },
};

/** B52 的坏道侣档（`bond` 取 0 / false / "" 三个 falsy 非对象） */
function badBond(bond: unknown): Record<string, unknown> {
  return { game: { started: true }, player: { major: 3, bond } };
}

/** B53 的负计数 / 负进度档 —— 正例与故障注入共用 */
const B53_BAD = {
  game: { started: true },
  player: { major: 3, exp: { m: -5, e: 0 }, age: -3 },
  endgame: { worldClears: { qisha: -5, chiyan: 2 } },
};

/** B53 的合法档 */
const B53_GOOD = {
  game: { started: true },
  player: { major: 3, exp: gn(1234), age: 55 },
  endgame: { worldClears: { chiyan: 2 } },
};

/** B55 的坏宿慧档（insight=-1 是坏值，不等于「缺栏」） */
const B55_BAD = {
  game: { started: true },
  player: { major: 3, reincarnation: { count: 3, insight: -1 } },
};

/** B56 的整片数字 frac 档 */
const B56_BAD = { game: { started: true }, player: { major: 3 }, dongfu: { frac: 1e308 } };

/** B57 的 0 级 / 0 件档（floor 后为 0，键应丢弃） */
const B57_BAD = {
  game: { started: true },
  player: { major: 3 },
  cultivation: { learned: { m_taixuan: 0.5 } },
  inventory: { pills: { p_huichun: 5e-324 } },
};

/** B58 的超大成长倍率档 */
const B58_BAD = {
  game: { started: true },
  player: {
    major: 7,
    linggen: {
      roots: [{ element: "fire", aptitude: 30 }],
      gradeName: "火灵根",
      growthMult: 1e308,
    },
  },
};

/** B58 的合法倍率档 */
const B58_GOOD = {
  game: { started: true },
  player: {
    major: 7,
    linggen: {
      roots: [{ element: "fire", aptitude: 30 }],
      gradeName: "火灵根",
      growthMult: 1.2,
    },
  },
};

describe("B51 · 布尔开关与存档版本落在合法域", () => {
  it("坏值收成严格布尔 / 整数版本；正常档逐字段不变", () => {
    loadEnvelope(B51_BAD);
    expect(useGameStore().started, "started:1 应回 false（只认 true）").toBe(false);
    expect(useGameStore().saveVersion, "1.5 应取整到 1").toBe(1);
    expect(useLoreStore().seeded, "seeded:'true' 应回 false").toBe(false);
    // seenSeeded 归 false 后走「未播种」这条路：播种并置 true，但类型已是 boolean
    expect(typeof useInventoryStore().seenSeeded, "seenSeeded 应是布尔").toBe("boolean");
    expect(useInventoryStore().seenSeeded, "坏 truthy 按未播种重新播种").toBe(true);
    expect(useEndgameStore().endgameTutorialSeen).toBe(false);
    expect(useEndgameStore().daoFruitTutorialSeen).toBe(false);
    expect(useEndgameStore().resourceDialogSeen).toBe(false);
    expect(useEndgameStore().soulTutorialSeen).toBe(false);

    loadEnvelope(B51_GOOD);
    expect(useGameStore().started, "合法 true 不应被改").toBe(true);
    expect(useGameStore().saveVersion, "合法旧版本 1 原样保留").toBe(1);
    expect(useLoreStore().seeded).toBe(true);
    expect(useInventoryStore().seenSeeded).toBe(true);
    expect(useEndgameStore().endgameTutorialSeen).toBe(true);
    expect(useEndgameStore().daoFruitTutorialSeen).toBe(false);
    expect(useEndgameStore().resourceDialogSeen).toBe(false);
    expect(useEndgameStore().soulTutorialSeen).toBe(true);
  });

  it("故障注入：旧实现把 1 / 1.5 / 'true' 原样留在档里", () => {
    loadEnvelope(B51_BAD, () => {
      injectOld(useGameStore, "game", (game) => {
        game.started = 1 as never;
        game.saveVersion = 1.5;
      });
      injectOld(useLoreStore, "lore", (lore) => {
        lore.seeded = "true" as never;
      });
      injectOld(useInventoryStore, "inventory", (inventory) => {
        inventory.seenSeeded = 1 as never;
      });
      injectOld(useEndgameStore, "endgame", (endgame) => {
        endgame.endgameTutorialSeen = "yes" as never;
        endgame.daoFruitTutorialSeen = 1 as never;
      });
    });
    expect(useGameStore().started, "旧实现：started 仍是数字 1").toBe(1);
    expect(useGameStore().saveVersion, "旧实现：saveVersion 仍是 1.5").toBe(1.5);
    expect(useLoreStore().seeded, "旧实现：seeded 仍是字符串").toBe("true");
    expect(useInventoryStore().seenSeeded, "旧实现：seenSeeded 仍是数字 1").toBe(1);
    expect(useEndgameStore().endgameTutorialSeen).toBe("yes");
  });
});

describe("B52 · 道侣 falsy 非对象归 null", () => {
  it("0 / false / '' 都回 null；合法道侣态原样保留", () => {
    for (const bad of [0, false, ""]) {
      loadEnvelope(badBond(bad));
      expect(usePlayerStore().bond, `bond=${JSON.stringify(bad)} 应回 null`).toBeNull();
    }
    loadEnvelope(badBond(goodBond()));
    const bond = usePlayerStore().bond;
    expect(bond?.daoluId).toBe(DAOLU[0]!.id);
    expect(bond?.fate).toBe(20);
    expect(bond?.departed).toBe(false);
  });

  it("故障注入：旧实现把 0 留在 bond 上", () => {
    loadEnvelope(badBond(0), () =>
      injectOld(usePlayerStore, "player", (player) => {
        player.bond = 0 as never;
      }),
    );
    expect(usePlayerStore().bond, "旧实现：bond 仍是 0").toBe(0);
  });
});

describe("B53 · 负计数 / 负进度夹回 0", () => {
  it("exp / age 负值归 0；worldClears 负计数归 0；正常档不变", () => {
    loadEnvelope(B53_BAD);
    expect(usePlayerStore().exp, "负修为应归零").toEqual(gnZero());
    expect(usePlayerStore().age, "负寿元应归 0").toBe(0);
    expect(useEndgameStore().worldClears, "负计数归 0，正计数保留").toEqual({
      qisha: 0,
      chiyan: 2,
    });

    loadEnvelope(B53_GOOD);
    expect(usePlayerStore().exp, "正常修为原样").toEqual({ m: 1.234, e: 3 });
    expect(usePlayerStore().age, "正常寿元原样").toBe(55);
    expect(useEndgameStore().worldClears).toEqual({ chiyan: 2 });
  });

  it("故障注入：旧实现把负 exp / age 原样留下", () => {
    loadEnvelope(B53_BAD, () =>
      injectOld(usePlayerStore, "player", (player) => {
        player.exp = { m: -5, e: 0 };
        player.age = -3;
      }),
    );
    expect(usePlayerStore().exp, "旧实现：负修为原样").toEqual({ m: -5, e: 0 });
    expect(usePlayerStore().age, "旧实现：负寿元原样").toBe(-3);
  });
});

describe("B55 · 宿慧迁移信号只补一次", () => {
  it("insight=-1 首修 0、二次修仍是 0；字段缺失的旧档仍补 count×14", () => {
    expect(insightOnLoad(0, 3), "旧口径本身：0 + count>0 补 3×14").toBe(42);

    loadEnvelope(B55_BAD);
    const player = usePlayerStore();
    expect(player.reincarnation.insight, "首修 0").toBe(0);
    expect(player.reincarnation.insightSettled, "迁移已决").toBe(true);
    sanitizeOfflineInputs();
    expect(player.reincarnation.insight, "二次修不再被补成 42").toBe(0);

    // 真·旧档（缺 insight 栏）仍走一次历世折算，老玩家不掉档
    loadEnvelope({
      game: { started: true },
      player: { major: 3, reincarnation: { count: 3 } },
    });
    expect(usePlayerStore().reincarnation.insight, "缺栏旧档仍补 3×14").toBe(42);

    // 正常档（宿慧已攒）原样
    loadEnvelope({
      game: { started: true },
      player: { major: 3, reincarnation: { count: 3, insight: 70 } },
    });
    expect(usePlayerStore().reincarnation.insight, "正常宿慧原样").toBe(70);
  });

  it("故障注入：旧实现的二次修把 0 当缺栏，补成 count×14", () => {
    // 现实现的首修：0，且迁移标记落定（这是旧实现没有的那一步）
    loadEnvelope(B55_BAD);
    const player = usePlayerStore();
    expect(player.reincarnation.insight, "现实现首修 0").toBe(0);
    // 旧实现的二次读档：入口只认 insightOnLoad(0, count) —— 0 被当缺栏补账
    const original = player.sanitize.bind(player);
    player.sanitize = (): void => {
      original();
      player.reincarnation = {
        ...player.reincarnation,
        insight: insightOnLoad(0, player.reincarnation.count),
      };
    };
    sanitizeOfflineInputs();
    expect(player.reincarnation.insight, "旧实现二次修补成 42").toBe(42);
  });
});

describe("B56 · dongfu.frac 白名单重建", () => {
  it("整片写成数字 / 字符串时重建三键；正常档与部分键不变", () => {
    loadEnvelope(B56_BAD);
    expect(useDongfuStore().frac, "数字整片应重建成三键 0").toEqual({
      herb: 0,
      ore: 0,
      wudao: 0,
    });

    loadEnvelope({
      game: { started: true },
      player: { major: 3 },
      dongfu: { frac: { herb: 0.5, ore: 0.25 } },
    });
    expect(useDongfuStore().frac, "缺键补 0，已有值保留").toEqual({
      herb: 0.5,
      ore: 0.25,
      wudao: 0,
    });

    loadEnvelope({
      game: { started: true },
      player: { major: 3 },
      dongfu: { frac: { herb: 0.5, ore: 0.25, wudao: 0.75 } },
    });
    expect(useDongfuStore().frac, "正常档逐键不变").toEqual({
      herb: 0.5,
      ore: 0.25,
      wudao: 0.75,
    });
  });

  it("故障注入：旧实现 `{...frac}` 展开成空对象，三键一起消失", () => {
    loadEnvelope(B56_BAD, () =>
      injectOld(useDongfuStore, "dongfu", (dongfu) => {
        // 旧实现 `{...1e308}` 的输出：对象还在，herb/ore/wudao 三个键一起没了
        dongfu.frac = {} as never;
      }),
    );
    const frac = useDongfuStore().frac as Record<string, unknown>;
    expect(frac, "旧实现：frac 展开成空对象").toEqual({});
    expect("herb" in frac, "旧实现：herb 键丢了").toBe(false);
    expect("wudao" in frac, "旧实现：wudao 键丢了").toBe(false);
  });
});

describe("B57 · floor 后为 0 的键丢弃", () => {
  it("learned=0.5 / pills=5e-324 首修即丢弃；正常档原样", () => {
    loadEnvelope(B57_BAD);
    const cultivation = useCultivationStore();
    const inventory = useInventoryStore();
    expect(cultivation.learned, "0.5 级应丢弃").toEqual({});
    expect(inventory.pills, "5e-324 件应丢弃").toEqual({});
    sanitizeOfflineInputs();
    expect(cultivation.learned, "二次修不动（首修即删）").toEqual({});
    expect(inventory.pills, "二次修不动（首修即删）").toEqual({});

    loadEnvelope({
      game: { started: true },
      player: { major: 3 },
      cultivation: { learned: { m_taixuan: 3 } },
      inventory: { pills: { p_huichun: 2 } },
    });
    expect(useCultivationStore().learned, "正常等级原样").toEqual({ m_taixuan: 3 });
    expect(useInventoryStore().pills, "正常件数原样").toEqual({ p_huichun: 2 });
  });

  it("故障注入：旧实现先判 >0 后 floor，留下 0 级 / 0 件的键", () => {
    loadEnvelope(B57_BAD, () => {
      injectOld(useCultivationStore, "cultivation", (cultivation) => {
        // 旧实现「先判 >0 后 floor」的输出：键留下，值是 0 级
        cultivation.learned = { m_taixuan: 0 };
      });
      injectOld(useInventoryStore, "inventory", (inventory) => {
        // 旧实现「先判 >0 后 floor」的输出：键留下，值是 0 件
        inventory.pills = { p_huichun: 0 };
      });
    });
    expect(useCultivationStore().learned, "旧实现：留下 0 级键").toEqual({ m_taixuan: 0 });
    expect(useInventoryStore().pills, "旧实现：留下 0 件键").toEqual({ p_huichun: 0 });
  });
});

describe("B58 · 灵根成长倍率夹回合法域", () => {
  it("growthMult=1e308 夹到上限且 cultPerSec 有限；正常倍率原样", () => {
    loadEnvelope(B58_BAD);
    const player = usePlayerStore();
    expect(player.linggen?.growthMult, "超大倍率夹到 4.5").toBe(4.5);
    expect(Number.isFinite(player.cultPerSec), "cultPerSec 必须有限").toBe(true);
    expect(player.cultPerSec, "夹回后仍应是正增速").toBeGreaterThan(0);

    loadEnvelope(B58_GOOD);
    expect(usePlayerStore().linggen?.growthMult, "正常倍率原样").toBe(1.2);
    expect(Number.isFinite(usePlayerStore().cultPerSec)).toBe(true);
  });

  it("故障注入：旧实现保留 1e308，cultPerSec 变 Infinity", () => {
    loadEnvelope(B58_BAD, () =>
      injectOld(usePlayerStore, "player", (player) => {
        player.linggen = B58_BAD.player.linggen as never;
      }),
    );
    expect(usePlayerStore().linggen?.growthMult, "旧实现：1e308 原样").toBe(1e308);
    expect(Number.isFinite(usePlayerStore().cultPerSec), "旧实现：cultPerSec 溢出").toBe(false);
  });
});
