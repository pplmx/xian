/**
 * 形式化验证 · 腾位扫描缓存的失效键（智能收纳指纹的单射性）
 *
 * ## 为什么补这一份
 *
 * 4cd26468 给 `core/loot` 的腾位扫描加了「同一份快照」缓存，四把键之一是智能收纳配置的
 * **逐字段指纹**（`core/smartKeep.smartKeepFingerprint`）。配置会被界面就地改
 * （`DismantleDialog`：`smartKeep.minQuality = q.rank` / `minTier += delta`），所以
 * 不能拿对象身份当版本；而指纹本身若发生碰撞，缓存就会在配置已变时沿用旧裁决 ——
 * 这是一种**不会报错的错**：界面上的保留线改了，离线归来的腾位却还按旧线走。
 *
 * `core/property/evictScanCacheEquivalence.spec.ts` 从状态序列上验了「缓存版 ≡ 现扫版」，
 * 但它只逐个字段抽了几个值。本文件回答一个有限域问题：
 *
 * ```text
 *   在配置的**全部可达取值**上，指纹是否单射？
 *   （enabled × minQuality × minTier × junkBelowLine × keepCoreAffix ×
 *     keepComboPiece × keepPerfectRolls × keepSetPiece = 2 × 9 × 33 × 2^5 = 19,008）
 * ```
 *
 * 单射意味着：**任一字段变化必然换指纹** —— 不会有两个不同配置共用一把缓存键。
 * 字段本身只有一个形状来源：`SmartKeepConfig`（8 个字段，类型系统保证没有第 9 个），
 * 取值域来自 `settings.sanitize()` 的夹取（品质 0~8、阶级 0~32、5 个布尔）。
 *
 * ## 判据（EV-1 / EV-2）
 *
 *   EV-1 单射：19,008 个配置组合 → 19,008 个互不相同的指纹；且每个字段的**全值域**
 *        都在样本里出现过（分母 = 域大小）。任一碰撞都意味着配置变化可能漏重扫。
 *   EV-2 只认值：同字段、不同对象（属性插入顺序不同 / 换一个新对象）指纹相同 ——
 *        指纹不是对象身份的代理，换 `$patch`、换读档水合不会误伤成重扫。
 *
 * 产品源码、既有 spec 均未修改。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { smartKeepFingerprint } from "@/core/smartKeep";
import { useSettingsStore } from "@/stores/settings";

type Field =
  | "enabled"
  | "minQuality"
  | "minTier"
  | "junkBelowLine"
  | "keepCoreAffix"
  | "keepComboPiece"
  | "keepPerfectRolls"
  | "keepSetPiece";

type SmartCfg = ReturnType<typeof useSettingsStore>["smartKeep"];

const BOOLEAN_FIELDS = [
  "junkBelowLine",
  "keepCoreAffix",
  "keepComboPiece",
  "keepPerfectRolls",
  "keepSetPiece",
] as const satisfies readonly Field[];

/** 5 个布尔（enabled 另算）的位掩码 → 配置字段 */
function applyMask(cfg: SmartCfg, mask: number): void {
  for (let i = 0; i < BOOLEAN_FIELDS.length; i += 1)
    cfg[BOOLEAN_FIELDS[i]!] = ((mask >> i) & 1) === 1;
}

function resetCfg(cfg: SmartCfg): void {
  cfg.enabled = true;
  cfg.minQuality = 3;
  cfg.minTier = 0;
  cfg.junkBelowLine = false;
  cfg.keepCoreAffix = true;
  cfg.keepComboPiece = true;
  cfg.keepPerfectRolls = true;
  cfg.keepSetPiece = true;
}

function tupleKey(enabled: boolean, minQuality: number, minTier: number, mask: number): string {
  return `${enabled ? 1 : 0}|${minQuality}|${minTier}|${mask}`;
}

beforeEach(() => {
  resetPinia();
});

describe("EV-1 · 指纹在配置全域上单射（19,008 格）", () => {
  it("19,008 个配置 → 19,008 个不同指纹，且 8 个字段的全值域都出现过", () => {
    const cfg = useSettingsStore().smartKeep;
    resetCfg(cfg);
    const byFingerprint = new Map<string, string>();
    const collisions: string[] = [];
    const distinct = {
      enabled: new Set<number>(),
      minQuality: new Set<number>(),
      minTier: new Set<number>(),
      mask: new Set<number>(),
    } as Record<string, Set<number>>;
    let cells = 0;

    for (const enabled of [false, true]) {
      cfg.enabled = enabled;
      distinct.enabled!.add(enabled ? 1 : 0);
      for (let minQuality = 0; minQuality <= 8; minQuality += 1) {
        cfg.minQuality = minQuality;
        distinct.minQuality!.add(minQuality);
        for (let minTier = 0; minTier <= 32; minTier += 1) {
          cfg.minTier = minTier;
          distinct.minTier!.add(minTier);
          for (let mask = 0; mask < 32; mask += 1) {
            applyMask(cfg, mask);
            distinct.mask!.add(mask);
            const fp = smartKeepFingerprint();
            const key = tupleKey(enabled, minQuality, minTier, mask);
            const prev = byFingerprint.get(fp);
            if (prev !== undefined && collisions.length < 3)
              collisions.push(`${fp} ← ${prev} 与 ${key}`);
            else byFingerprint.set(fp, key);
            cells += 1;
          }
        }
      }
    }

    expect(collisions, "指纹碰撞：不同配置共用一把缓存键会导致配置改动漏重扫").toEqual([]);
    expect(cells, "枚举格数 = 2 × 9 × 33 × 2^5").toBe(19_008);
    expect(byFingerprint.size, "指纹数必须等于配置数（单射）").toBe(19_008);
    // 分母守卫：每个字段的全值域都真的被枚举到（否则单射只是抽样子集的单射）
    expect(distinct.enabled!.size).toBe(2);
    expect(distinct.minQuality!.size).toBe(9);
    expect(distinct.minTier!.size).toBe(33);
    expect(distinct.mask!.size).toBe(32);
  });

  it("逐字段变动：任取一个基准配置，8 个字段各改一次都必须换指纹", () => {
    const cfg = useSettingsStore().smartKeep;
    resetCfg(cfg);
    const base = smartKeepFingerprint();
    const changes: [Field, unknown][] = [
      ["enabled", false],
      ["minQuality", 4],
      ["minTier", 12],
      ["junkBelowLine", true],
      ["keepCoreAffix", false],
      ["keepComboPiece", false],
      ["keepPerfectRolls", false],
      ["keepSetPiece", false],
    ];
    for (const [field, value] of changes) {
      const old = cfg[field];
      (cfg as unknown as Record<string, unknown>)[field] = value;
      expect(smartKeepFingerprint(), `${field} 改动后指纹必须换`).not.toBe(base);
      (cfg as unknown as Record<string, unknown>)[field] = old;
    }
    expect(smartKeepFingerprint(), "复原后指纹复原").toBe(base);
  });
});

describe("EV-2 · 指纹只认 8 个字段的值，不认对象身份", () => {
  it("同字段、不同对象（换新对象 / 属性顺序不同）指纹相同", () => {
    const store = useSettingsStore();
    resetCfg(store.smartKeep);
    const base = smartKeepFingerprint();
    // 换一个新对象：属性插入顺序也不同
    store.smartKeep = {
      keepSetPiece: true,
      keepPerfectRolls: true,
      keepComboPiece: true,
      keepCoreAffix: true,
      junkBelowLine: false,
      minTier: 0,
      minQuality: 3,
      enabled: true,
    };
    expect(store.smartKeep, "前提：确实是另一个对象").not.toBe(undefined);
    expect(smartKeepFingerprint(), "对象换了、字段没换 → 指纹不变").toBe(base);
    // 再换回默认构造（等同 $patch/读档水合会走的那条）也相同
    resetCfg(store.smartKeep);
    expect(smartKeepFingerprint()).toBe(base);
  });
});
