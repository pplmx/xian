/**
 * 行囊腾位扫描缓存 · 「缓存版 = 现扫版」的等价性（HEAD 4cd26468 的性能缓存）
 *
 * ## 由来
 *
 * 4cd26468 给 `core/loot` 的装备入账漏斗加了一层**同一份快照**缓存：行囊满时
 * `evictable` 要把包内每一件筛一遍再排序才得出「该挤掉谁」，而离线归来的上千件
 * 装备里绝大多数会被拒收、行囊在这两次之间根本不变。缓存键取四样输入的**身份**：
 * 行囊数组、已装配集合、智能收纳配置的逐字段指纹、`player.finalStats` 对象。
 *
 * 身份键的正确性仰赖一条**写入口纪律**：这四样输入的内容一旦变化，身份必须跟着变
 * （`stores/inventory` 每次改动整体换数组、配置走逐字段指纹、`finalStats` 由
 * `computed` 重算）。本文件要回答两件事：
 *
 * ```text
 * 一 在产品的写入口之下（add/remove/replace/equip/unequip/sanitize/配置就地改/
 *    buff 改属性），缓存版 victim 是否**每一次**都等于现扫版；
 * 二 把纪律直接破坏（测试里就地改数组/字段/集合/属性对象）时，缓存会不会 stale ——
 *    会，且给出最小反例；这些路径在产品里**不可达**，登记为缓存的前提边界。
 * ```
 *
 * ## 与既有判据的分工（不重抄）
 *
 * ```text
 * core/loot.spec.ts                固定样例：上锁豁免、满包腾位、forceKeep、自动回收
 * core/smartKeep*.spec.ts          裁决链规则本身（品质线 / 阶级线 / 套件 / 词条 / 流派）
 * core/formal/evictCacheLaws.spec  失效键的有限域代数（指纹单射、键元组全覆盖）
 * 本文件                           同一状态序列下「缓存版 victim ≡ 现扫版 victim」+
 *                                  四个键各自的定向覆盖 + 前提被破坏时的边界登记
 * ```
 *
 * ## 输入空间
 *
 * ```text
 * 行囊      0~120 件 · 模板 b_qingyun（无套、无固定词条）· 9 档品质 × 层级 1~32 ×
 *           0~2 条词条（含流派核心 shd1/gs1、近满 roll）
 * 已装配    equip/unequip（body 槽）；另含「在佩件不占行囊位」的 119/120 边界
 * 配置      8 个字段逐一就地改（enabled / minQuality / minTier / junkBelowLine /
 *           keepCoreAffix / keepComboPiece / keepPerfectRolls / keepSetPiece）
 * 属性      buff_gangdun 加/清（detectBuild 由「道途未成」变罡盾流）、player.major 改
 * 写入口    addEquipment / removeEquipment / replaceItem（上锁、改品质/层级/词条/强化）/
 *           equip / unequip / sanitize；外加 reincarnation 式的 items = [] / equipped = {}
 * 随机源    固定种子 mulberry32（8 个种子 × 90 步）
 * ```
 *
 * ## 判据（不变量）
 *
 * ```text
 * E1 每次入账后：被移出行囊的那一件 == 现扫版 victim（`freshVictim()` 与旧实现逐字同构）
 * E2 入包与否、折算条数、器灵尘、退灵石 == 按「现扫版 victim」推出的同一份期望
 * E3 缓存命中（四键与上次扫描完全相同）时，现扫版 victim 必须为空 ——
 *    有 victim 的那次扫描一定会改动行囊，因此「命中」只可能落在空 victim 上
 * E4 四个键各自可被单独改动并要求重扫（配置就地改、buff、replaceItem、equip）：
 *    任一键失效后仍以现扫版为准（漏掉哪个键，对应用例就红）
 * E5 配置指纹：8 个字段任一变化都换指纹；对象换新而字段相同不换指纹（不误伤）
 * E6 前提边界：直接就地改非在佩件字段 / Set.delete / 属性对象 → 缓存 stale（登记，不在产品
 *    路径上）；就地改行囊数组（push/splice）反而不 stale —— `finalStats` 的依赖链会先失效；
 *    Set.add 与 victim 无关，但会改 `bagFull` 的占位口径
 * ```
 *
 * ## 发现与修复状态
 *
 * ```text
 * 无产品缺陷：产品写入口下 E1~E5 全绿；四个键里 items / equipped 与 finalStats 的
 * 依赖链重叠（去掉也不会红，见故障注入），cfg 与 stats 是真正决定判据的两个。
 * EV-B1（登记）非在佩件字段就地改（quality/locked）→ 同一数组身份、finalStats 不重算
 *            → 缓存 stale；最小反例：满包 120 件灵品全保留、先入账一次（缓存空 victim），
 *            再 `items[0].quality = "mortal"`，下一次入账本应挤掉它，实际直接拒收。
 * EV-B2（登记）`equippedUids`（computed Set）delete 与 `finalStats.mods` 就地改同理 stale；
 *            产品没有任何调用点这样写（见下「范围证据」）。
 * EV-B3b（反向）集合原地 add 与 victim 无关（排除只会让 victim 更少），但它同时是
 *            `bagFull` 的占位口径 —— 加一个 uid 会让「满包」变「未满」，走的是入包路径。
 * ```
 *
 * ## 故障注入（证明判据有判别力）
 *
 * ```text
 * 去掉 loot.ts 的 `evictScan.cfg === cfg`      → 配置键用例（T-cfg-minQuality/minTier）红
 * 去掉 `evictScan.stats === stats`            → 属性键用例（T-stats）红
 * 只去掉 items / equipped 两个身份条件         → 全绿（stats 依赖链已覆盖，见 E6 注）
 * rememberEquip 早退条件改成 `if (merged.improved)` → codex 早期返回 spec 的
 *   store 序列用例红（未提升时该落库的更新被跳过）
 * ```
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { mulberry32 } from "@/utils/random";
import { BAG_CAPACITY } from "@/data/constants";
import { gnZero } from "@/utils/gnum";
import { acquireEquipment } from "@/core/loot";
import {
  compareEvictable,
  keepVerdict,
  shouldAutoRecycle,
  smartKeepEnabled,
  smartKeepFingerprint,
} from "@/core/smartKeep";
import { salvageOf } from "@/core/salvage";
import { useCultivationStore } from "@/stores/cultivation";
import { useInventoryStore } from "@/stores/inventory";
import { usePlayerStore } from "@/stores/player";
import { useSettingsStore } from "@/stores/settings";
import { equipmentTemplate } from "@/data/equipment";
import type { AffixRoll, EquipmentInstance, QualityId } from "@/types";

type Rng = () => number;
const QUALITIES: QualityId[] = [
  "mortal",
  "fine",
  "excellent",
  "spirit",
  "profound",
  "earth",
  "heaven",
  "immortal",
  "divine",
];
/** 词条池：shd1/gs1 是罡盾流核心（detectBuild 的关键），atk1/def1 是纯数值，cb1/ls1/cnt1 是别路核心 */
const AFFIX_IDS = ["shd1", "gs1", "atk1", "def1", "cnt1", "ls1", "cb1"];

let seq = 0;
/** 一件合法装备：无套模板（b_qingyun 是 body，无 fixedMods），故裁决只看品质/阶级/词条/流派 */
function mk(
  quality: QualityId,
  tier: number,
  affixes: AffixRoll[] = [],
  extra: Partial<EquipmentInstance> = {},
): EquipmentInstance {
  seq += 1;
  return { uid: `ev${seq}`, templateId: "b_qingyun", quality, tier, level: 0, affixes, ...extra };
}

function pick<T>(rng: Rng, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)]!;
}

function randInt(rng: Rng, lo: number, hi: number): number {
  return lo + Math.floor(rng() * (hi - lo + 1));
}

function randAffixes(rng: Rng): AffixRoll[] {
  const n = randInt(rng, 0, 2);
  const out: AffixRoll[] = [];
  const used = new Set<string>();
  for (let i = 0; i < n; i += 1) {
    const id = pick(rng, AFFIX_IDS);
    if (used.has(id)) continue;
    used.add(id);
    out.push({ id, roll: Math.round(rng() * 100) / 100 });
  }
  return out;
}

function randItem(rng: Rng): EquipmentInstance {
  return mk(pick(rng, QUALITIES), randInt(rng, 1, 32), randAffixes(rng));
}

/** 恒「值得留」的新件：神品 rank 8 ≥ minQuality 上限、32 阶 ≥ minTier 上限 */
function keeper(tier = 32): EquipmentInstance {
  return mk("divine", tier);
}

/**
 * 现扫版 victim —— 逐字复刻缓存引入前的那段（loot.ts 的 evictable 主体），
 * 唯一区别是不读 `evictScan`。判据两边都用同一份 `items` / `equipped` 实例。
 */
function freshVictim(): EquipmentInstance | undefined {
  const inv = useInventoryStore();
  const equipped = inv.equippedUids;
  return inv.items
    .filter((it) => !equipped.has(it.uid) && !it.locked && !keepVerdict(it).keep)
    .sort(compareEvictable)[0];
}

interface ProbeExpect {
  bagged: boolean;
  removed: string[];
  recycled: number;
  dust: number;
}

/**
 * 按「现扫版」推一次入账的完整期望（不读缓存）：
 * 裁决 → 收不收 → 满了看 victim。与 intake 的五条顺序一一对应。
 */
function expectation(incoming: EquipmentInstance): {
  expect: ProbeExpect;
  victim: EquipmentInstance | undefined;
  accepted: boolean;
  scan: boolean;
  wasFull: boolean;
} {
  const inv = useInventoryStore();
  const accepted = !shouldAutoRecycle(incoming);
  const wasFull = inv.bagFull;
  const scanGate = smartKeepEnabled() && keepVerdict(incoming).keep;
  const victim = freshVictim();
  const evict = accepted && wasFull && scanGate ? victim : undefined;
  // 只有 accept 过了、包满、且 evictable 的守卫没短路时，产品才会读/写这层缓存
  const scans = accepted && wasFull && scanGate;
  if (!accepted) {
    return {
      expect: { bagged: false, removed: [], recycled: 1, dust: salvageOf(incoming).dust },
      victim,
      accepted,
      scan: false,
      wasFull,
    };
  }
  if (!wasFull) {
    return {
      expect: { bagged: true, removed: [], recycled: 0, dust: 0 },
      victim,
      accepted,
      scan: false,
      wasFull,
    };
  }
  return {
    expect: evict
      ? { bagged: true, removed: [evict.uid], recycled: 1, dust: salvageOf(evict).dust }
      : { bagged: false, removed: [], recycled: 1, dust: salvageOf(incoming).dust },
    victim,
    accepted,
    scan: scans,
    wasFull,
  };
}

/** 跑一次真实入账：返回观测到的「被移出的件」（用对象身份，抗 uid 复用） */
function runProbe(incoming: EquipmentInstance, force = false) {
  const inv = useInventoryStore();
  const before = [...inv.items];
  const result = acquireEquipment(incoming, force ? { forceKeep: true } : {});
  const after = new Set(inv.items);
  const removed = before.filter((o) => !after.has(o)).map((o) => o.uid);
  return {
    result,
    removed,
    baggedIn: inv.items.includes(incoming),
  };
}

function expectProbe(incoming: EquipmentInstance, force = false, exp = expectation(incoming)) {
  const { result, removed, baggedIn } = runProbe(incoming, force);
  expect(removed, `被移出的件必须是现扫版 victim`).toEqual(exp.expect.removed);
  expect(result.bagged, `入包与否`).toBe(exp.expect.bagged);
  expect(result.recycled, `折算条数`).toBe(exp.expect.recycled);
  expect(result.dust, `器灵尘`).toBe(exp.expect.dust);
  expect(result.stone, `退灵石（本组装备都没有强化投入）`).toEqual(gnZero());
  expect(baggedIn, `行囊里是否有新件`).toBe(exp.expect.bagged);
  if (exp.expect.bagged && exp.expect.removed.length > 0)
    expect(result.line, `腾位文案`).toContain("收纳规则腾位");
}

interface CacheKeys {
  items: readonly EquipmentInstance[];
  equipped: ReadonlySet<string>;
  cfg: string;
  stats: object;
}

function keysNow(): CacheKeys {
  const inv = useInventoryStore();
  return {
    items: inv.items,
    equipped: inv.equippedUids,
    cfg: smartKeepFingerprint(),
    stats: usePlayerStore().finalStats,
  };
}

function sameKeys(a: CacheKeys, b: CacheKeys): boolean {
  return a.items === b.items && a.equipped === b.equipped && a.cfg === b.cfg && a.stats === b.stats;
}

beforeEach(() => {
  resetPinia();
  seq = 0;
  useSettingsStore().smartKeep.enabled = true;
});

describe("E1/E2 · 产品写入口下的缓存版 ≡ 现扫版（种子化随机状态机）", () => {
  it("8 个种子 × 90 步：每次入账的 victim / 入包 / 折算 / 尘 都与现扫版一致", () => {
    let probes = 0;
    let evictions = 0;
    let cacheHits = 0;
    let noVictimHits = 0;
    let lastScanKeys: CacheKeys | null = null;

    for (let seed = 1; seed <= 8; seed += 1) {
      const rng = mulberry32(seed * 1000 + 7);
      resetPinia();
      seq = 0;
      const inv = useInventoryStore();
      const settings = useSettingsStore().smartKeep;
      const player = usePlayerStore();
      const cult = useCultivationStore();
      settings.enabled = true;
      for (let i = 0; i < BAG_CAPACITY; i += 1) inv.addEquipment(randItem(rng));
      lastScanKeys = null;

      for (let step = 0; step < 90; step += 1) {
        // ---- 随机状态操作（全部走产品的写入口） ----
        // 12% 不动状态：下一次探针才会真正命中缓存（E3 的空转下限靠它）
        const op = rng();
        if (op < 0.12) {
          // 状态不变，直接探针
        } else if (op < 0.28) {
          // add（满了就不加，保持压力）
          if (!inv.bagFull) inv.addEquipment(randItem(rng));
        } else if (op < 0.4) {
          // replaceItem：上锁 / 改品质 / 改层级 / 改词条 / 加一档强化
          if (inv.items.length > 0) {
            const cur = pick(rng, inv.items);
            const mode = randInt(rng, 0, 4);
            const next: EquipmentInstance = { ...cur };
            if (mode === 0) next.locked = !next.locked;
            else if (mode === 1) next.quality = pick(rng, QUALITIES);
            else if (mode === 2) next.tier = randInt(rng, 1, 32);
            else if (mode === 3) next.affixes = randAffixes(rng);
            else next.level = (next.level ?? 0) + 1;
            inv.replaceItem(next);
          }
        } else if (op < 0.48) {
          // removeEquipment（在佩件会被顺带卸下）
          if (inv.items.length > 0) inv.removeEquipment(pick(rng, inv.items).uid);
        } else if (op < 0.6) {
          // equip：在佩件不占行囊位，且 produces 属性来源
          if (inv.items.length > 0) {
            const it = pick(rng, inv.items);
            const slot = equipmentTemplate(it.templateId)?.slot ?? "body";
            inv.equip(it.uid, slot);
          }
        } else if (op < 0.68) {
          // unequip（满包时会返回 false —— 也是产品行为的一部分）
          inv.unequip("body");
        } else if (op < 0.84) {
          // 配置逐字段就地改（DismantleDialog 的写法）
          const fields = [
            "enabled",
            "minQuality",
            "minTier",
            "junkBelowLine",
            "keepCoreAffix",
            "keepComboPiece",
            "keepPerfectRolls",
            "keepSetPiece",
          ] as const;
          const field = pick(rng, fields);
          if (field === "minQuality") settings.minQuality = randInt(rng, 0, 8);
          else if (field === "minTier") settings.minTier = randInt(rng, 0, 32);
          else settings[field] = rng() < 0.5;
        } else if (op < 0.92) {
          // 属性来源变化：罡盾 buff 让 detectBuild 成流派（裁决的 build 一条读它）
          if (cult.hasBuff("buff_gangdun")) cult.clearBuff("buff_gangdun");
          else cult.addBuff("buff_gangdun", 1e6);
        } else if (op < 0.96) {
          player.major = randInt(rng, 0, 20);
        } else {
          inv.sanitize();
        }

        // ---- 探针：入账一件（1/4 概率给一个「不值得留」的新件，覆盖裁决拒绝那条路） ----
        const incoming = rng() < 0.25 ? randItem(rng) : keeper();
        const exp = expectation(incoming);
        const keysBefore = keysNow();
        // 缓存命中的判定：本次扫描的四键与「上一次扫描写入缓存时的四键」完全相同。
        // 注意记的是**写入时**的键（扫描发生在入账之前），不是探针结束后的键 ——
        // 腾位会改行囊，写入键与结束后的键本就不同，混用会把「重扫」误记成命中。
        if (exp.scan && lastScanKeys !== null && sameKeys(lastScanKeys, keysBefore)) {
          cacheHits += 1;
          if (exp.victim === undefined) noVictimHits += 1;
          expect(exp.victim, "E3：缓存命中时现扫版 victim 必须为空").toBeUndefined();
        }
        expectProbe(incoming, false, exp);
        probes += 1;
        if (exp.expect.removed.length > 0) evictions += 1;
        lastScanKeys = exp.scan ? keysBefore : null;
      }
    }

    // 防空转前提：三类分支都真的走到过
    expect(probes, "步数").toBe(8 * 90);
    expect(evictions, "至少有一次真腾位（否则 E1 是空判）").toBeGreaterThan(0);
    expect(cacheHits, "缓存命中要够多（否则 E3 是空判）").toBeGreaterThan(20);
    expect(noVictimHits, "至少有一次「命中且 victim 为空」").toBeGreaterThan(0);
  });
});

describe("E4 · 四个失效键各自的定向覆盖（任一键失效就必须重扫）", () => {
  it("T-cfg-minQuality：配置就地抬高保留线 → 原被保留件变 victim，缓存必须重扫", () => {
    const inv = useInventoryStore();
    const cfg = useSettingsStore().smartKeep;
    cfg.minQuality = 3;
    for (let i = 0; i < BAG_CAPACITY; i += 1) inv.addEquipment(mk("spirit", 5));
    expect(freshVictim(), "前提：灵品在保留线上，包内无 victim").toBeUndefined();
    expect(acquireEquipment(keeper()).bagged, "第一次入账：缓存空 victim").toBe(false);

    cfg.minQuality = 8; // 就地改（指纹必须换）
    expect(freshVictim(), "前提：抬高后灵品全成 victim").toBeDefined();
    const incoming = keeper();
    expectProbe(incoming);
  });

  it("T-cfg-minTier：配置就地抬高阶级线 → 原被保留件变 victim，缓存必须重扫", () => {
    const inv = useInventoryStore();
    const cfg = useSettingsStore().smartKeep;
    for (let i = 0; i < BAG_CAPACITY; i += 1) inv.addEquipment(mk("spirit", 5));
    expect(freshVictim()).toBeUndefined();
    expect(acquireEquipment(keeper()).bagged).toBe(false);

    cfg.minTier = 10;
    expect(freshVictim()).toBeDefined();
    expectProbe(keeper());
  });

  it("T-stats：buff 让「道途未成」变罡盾流 → 裁决改判，缓存必须重扫", () => {
    const inv = useInventoryStore();
    const cfg = useSettingsStore().smartKeep;
    const cult = useCultivationStore();
    const player = usePlayerStore();
    // 只靠「流派核心词条」保住：品质线 8 拒掉它，keepCoreAffix 保住它
    cfg.minQuality = 8;
    cult.addBuff("buff_gangdun", 1e6);
    for (let i = 0; i < BAG_CAPACITY; i += 1)
      inv.addEquipment(mk("spirit", 5, [{ id: "shd1", roll: 0.5 }]));
    expect(freshVictim(), "前提：罡盾流成立时这些件被核心词条保住").toBeUndefined();
    expect(acquireEquipment(keeper()).bagged).toBe(false);
    const statsBefore = player.finalStats;

    cult.clearBuff("buff_gangdun");
    expect(player.finalStats, "属性对象必须换身份").not.toBe(statsBefore);
    expect(freshVictim(), "前提：流派消失后这些件无人认领").toBeDefined();
    expectProbe(keeper());
  });

  it("T-items：replaceItem 换一件成废料（数组换身份）→ 缓存必须重扫", () => {
    const inv = useInventoryStore();
    const cfg = useSettingsStore().smartKeep;
    cfg.minQuality = 3;
    for (let i = 0; i < BAG_CAPACITY; i += 1) inv.addEquipment(mk("spirit", 5));
    expect(acquireEquipment(keeper()).bagged).toBe(false);
    const target = inv.items[7]!;
    inv.replaceItem({ ...target, quality: "mortal" });
    expect(inv.items.includes(target), "前提：replaceItem 换掉了对象").toBe(false);
    expectProbe(keeper());
  });

  it("T-equipped：卸下在佩废料（集合换身份）→ 缓存必须重扫", () => {
    const inv = useInventoryStore();
    const cfg = useSettingsStore().smartKeep;
    cfg.minQuality = 3;
    const junk = mk("mortal", 5);
    inv.addEquipment(junk);
    for (let i = 0; i < BAG_CAPACITY - 2; i += 1) inv.addEquipment(mk("spirit", 5));
    inv.equip(junk.uid, "body");
    // 119 件（在佩不占位）→ 用重复 uid + forceKeep 触发 full 之外的 evetable 路径
    const dup = { ...junk, quality: "divine" as QualityId, tier: 32 };
    expect(runProbe(dup, true).result.bagged, "第一次：废料在佩，无 victim").toBe(false);
    expect(inv.unequip("body"), "前提：未满包，可以卸下").toBe(true);
    const victim = freshVictim();
    expect(victim?.uid, "前提：卸下后它就是 victim").toBe(junk.uid);
    const before = [...inv.items];
    const result = acquireEquipment({ ...dup }, { forceKeep: true });
    // 重复 uid 会先撞 add 的 duplicate 分支（即使未满包）——这正是触达 evictable 的入口
    expect(before.filter((o) => !inv.items.includes(o)).map((o) => o.uid)).toEqual([junk.uid]);
    expect(result.bagged, "腾位后重复 uid 空出，新件入包").toBe(true);
  });

  it("E5 指纹：8 个字段任一变化都换指纹；对象换新而字段相同不换", () => {
    const cfg = useSettingsStore().smartKeep;
    const base = smartKeepFingerprint();
    const restore = { ...cfg };
    cfg.minQuality = 5;
    expect(smartKeepFingerprint(), "minQuality").not.toBe(base);
    cfg.minQuality = restore.minQuality;
    cfg.minTier = 7;
    expect(smartKeepFingerprint(), "minTier").not.toBe(base);
    cfg.minTier = restore.minTier;
    for (const key of [
      "enabled",
      "junkBelowLine",
      "keepCoreAffix",
      "keepComboPiece",
      "keepPerfectRolls",
      "keepSetPiece",
    ] as const) {
      const old = cfg[key];
      cfg[key] = !old;
      expect(smartKeepFingerprint(), key).not.toBe(base);
      cfg[key] = old;
    }
    expect(smartKeepFingerprint(), "逐字段复原后指纹应复原").toBe(base);
    // 对象换新、字段相同：不应造成重扫（键取逐字段指纹而不是对象身份）
    const settings = useSettingsStore();
    settings.smartKeep = { ...restore };
    expect(smartKeepFingerprint(), "同字段的新配置对象指纹相同").toBe(base);
  });
});

describe("E6 · 前提边界：写入口纪律被直接破坏时的行为（登记，不在产品路径上）", () => {
  it("EV-B1 最小反例：非在佩件 quality 就地改 → 同一数组身份 + finalStats 不重算 → stale", () => {
    const inv = useInventoryStore();
    for (let i = 0; i < BAG_CAPACITY; i += 1) inv.addEquipment(mk("spirit", 5));
    expect(acquireEquipment(keeper()).bagged, "第一次：空 victim 入缓存").toBe(false);

    // 产品里没有这条写入口：就地改一件的身份字段，数组与 finalStats 都不变
    inv.items[0]!.quality = "mortal";
    const reference = freshVictim();
    expect(reference?.uid, "现扫版已经看见新废料").toBe(inv.items[0]!.uid);

    const { result, removed } = runProbe(keeper());
    // 边界登记：缓存仍报「无 victim」——本应挤掉 reference，实际直接拒收
    expect(removed, "STALE：就地改字段后缓存不重扫，无法腾位").toEqual([]);
    expect(result.bagged).toBe(false);
    expect(result.line).toContain("行囊已满");
    // 若走现扫路径则应当腾位 —— 证明差别不在「该不该」，而在「缓存没看见」
    expect(reference).toBeDefined();
  });

  it("EV-B2 上锁就地改 → stale（同一数组身份）", () => {
    const inv = useInventoryStore();
    const junk = mk("mortal", 5);
    inv.addEquipment(junk);
    junk.locked = true; // 先上锁，让第一次扫描的 victim 为空
    for (let i = 0; i < BAG_CAPACITY - 1; i += 1) inv.addEquipment(mk("spirit", 5));
    expect(acquireEquipment(keeper()).bagged).toBe(false);
    junk.locked = false; // 就地解锁
    expect(freshVictim()?.uid).toBe(junk.uid);
    const { result, removed } = runProbe(keeper());
    expect(removed, "STALE：解锁后缓存仍认为它不可挤").toEqual([]);
    expect(result.bagged).toBe(false);
  });

  it("EV-B3 equippedUids（computed Set）就地删 → stale", () => {
    const inv = useInventoryStore();
    const junk = mk("mortal", 5);
    inv.addEquipment(junk);
    for (let i = 0; i < BAG_CAPACITY - 2; i += 1) inv.addEquipment(mk("spirit", 5));
    inv.equip(junk.uid, "body");
    const dup = { ...junk, quality: "divine" as QualityId, tier: 32 };
    expect(runProbe(dup, true).result.bagged).toBe(false); // 缓存空 victim
    inv.equippedUids.delete(junk.uid); // 产品不会这样写：computed 每次换新 Set
    expect(freshVictim()?.uid).toBe(junk.uid);
    const { result, removed } = runProbe({ ...dup }, true);
    expect(removed, "STALE：Set 就地变化不换身份").toEqual([]);
    expect(result.bagged).toBe(false);
  });

  it("EV-B4 finalStats.mods 就地改 → stale（对象身份不变）", () => {
    const inv = useInventoryStore();
    const cfg = useSettingsStore().smartKeep;
    const cult = useCultivationStore();
    const player = usePlayerStore();
    cfg.minQuality = 8;
    cult.addBuff("buff_gangdun", 1e6);
    for (let i = 0; i < BAG_CAPACITY; i += 1)
      inv.addEquipment(mk("spirit", 5, [{ id: "shd1", roll: 0.5 }]));
    expect(acquireEquipment(keeper()).bagged).toBe(false); // 缓存空 victim
    // 就地抹掉流派核心（finalStats 还是同一个对象）
    player.finalStats.mods.shieldOnStart = 0;
    player.finalStats.mods.shieldPower = 0;
    expect(freshVictim(), "现扫版：流派已散，件全成 victim").toBeDefined();
    const { result, removed } = runProbe(keeper());
    expect(removed, "STALE：属性对象就地变但身份没变").toEqual([]);
    expect(result.bagged).toBe(false);
  });

  it("EV-B3b 反向：equippedUids 原地 add 无观测差（排除只会让 victim 更少）", () => {
    const inv = useInventoryStore();
    for (let i = 0; i < BAG_CAPACITY; i += 1) inv.addEquipment(mk("spirit", 5));
    expect(acquireEquipment(keeper()).bagged).toBe(false); // 缓存空 victim
    // 产品不会这样写：computed Set 就地加一个 uid（它本来就不在候选里）
    inv.equippedUids.add(inv.items[0]!.uid);
    // 集合同时是「占位」口径的来源（stores/inventory 的 bagFull）：加一个 uid 后
    // 行囊从「满」变「未满」——所以这条原地写改变的是入包路径，而不是 victim。
    expect(inv.bagFull, "占位口径被就地 Set 改写").toBe(false);
    expect(freshVictim(), "现扫版：排除一件不会凭空造出 victim").toBeUndefined();
    const { result, removed } = runProbe(keeper());
    expect(removed, "与 victim 无关：两边都无 victim").toEqual([]);
    expect(result.bagged, "包不再算满 → 直接入包").toBe(true);
  });

  it("EV-B5 反向：行囊数组就地 push/splice 反而不 stale —— finalStats 依赖链先失效", () => {
    const inv = useInventoryStore();
    const player = usePlayerStore();
    for (let i = 0; i < BAG_CAPACITY; i += 1) inv.addEquipment(mk("spirit", 5));
    expect(acquireEquipment(keeper()).bagged).toBe(false);
    const statsBefore = player.finalStats;
    const junk = mk("mortal", 5);
    inv.items.splice(0, 1, junk); // 数组就地改：身份不变
    const statsAfter = player.finalStats;
    expect(statsAfter, "equipMods ← equippedItems ← items 迭代，finalStats 会重算").not.toBe(
      statsBefore,
    );
    expect(freshVictim()?.uid).toBe(junk.uid);
    const { result, removed } = runProbe(keeper());
    expect(removed, "等价仍成立：stats 键先失效带来重扫").toEqual([junk.uid]);
    expect(result.bagged).toBe(true);

    // 同一形状的 push 也验一次（把废料就地推进一个未满的行囊，再用重复 uid 触发扫描）
    resetPinia();
    const inv2 = useInventoryStore();
    useSettingsStore().smartKeep.enabled = true;
    for (let i = 0; i < BAG_CAPACITY - 2; i += 1) inv2.addEquipment(mk("spirit", 5));
    const dup = {
      uid: "ev-dup",
      templateId: "b_qingyun",
      quality: "divine" as QualityId,
      tier: 32,
      level: 0,
      affixes: [],
    };
    inv2.addEquipment({ ...dup });
    expect(runProbe({ ...dup }, true).result.bagged, "第一次：缓存空 victim").toBe(false);
    const statsBefore2 = usePlayerStore().finalStats;
    const pushed = mk("mortal", 5, [], { uid: "ev-pushed" });
    inv2.items.push(pushed); // 数组就地推入（未满包，状态仍合法）
    expect(usePlayerStore().finalStats, "push 同样让 finalStats 重算").not.toBe(statsBefore2);
    expect(freshVictim()?.uid).toBe(pushed.uid);
    const before2 = [...inv2.items];
    const r = acquireEquipment({ ...dup }, { forceKeep: true });
    // 腾位本身仍按现扫版发生（push 的废料被挤掉）；但 incoming 的 uid 与包里
    // 另一件重号，腾位后重试 add 仍撞 duplicate —— 所以 admitted=false、折算两条。
    expect(before2.filter((o) => !inv2.items.includes(o)).map((o) => o.uid)).toEqual([pushed.uid]);
    expect(r.bagged).toBe(false);
    expect(r.recycled).toBe(2);
  });
});
