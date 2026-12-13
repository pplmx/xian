/**
 * 洞府建筑服务 —— 升级
 */
import type { BuildingId, GNum } from "@/types";
import { buildingDef } from "@/data/buildings";
import { add, gnZero, gte, subClamp } from "@/utils/gnum";
import { formatGN } from "@/utils/format";
import { buildingUpgradeInfoOf, mansionShortfallOf } from "./engineFacilities";
import { track } from "./progress";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useDongfuStore } from "@/stores/dongfu";
import { notify } from "./notify";

export interface BuildingUpgradePreview {
  /** 预览指向的目标级(单步即下一级;连升即 level+steps) */
  nextLevel: number;
  /**
   * 升级到 nextLevel 会变的那些效果行 —— 与卡面同读 effectText,只报会变的那部分,
   * 不抄第二份文案:字面不变的行走(如「炉子只管出丹多寡」)、尚未触发的档
   * (如每 3 级才涨的强化上限)都不该当成「增益」搬上来。
   */
  lines: string[];
  /**
   * 与 `lines` **逐下标对齐**的「当前那一行」—— `rows[i].current` 是
   * `rows[i].next` 这一项升级前的样子。
   *
   * 为什么要带上:卡片正文那两格是「现 X / 将 Y」。原先视图左边取
   * `currentLines[0]`、右边取 `upgradePreview().lines[0]` —— 两个「第一个」
   * 是**不同的集合**（一个是整张效果表，一个是「只留下变了的」），
   * 于是只要**第一行这一级不变**就必然错位:
   *
   * ```text
   * 炼器台 4→5   左:强化上限 +2（不变的那一行）
   *              右:炼器省耗 +20%（变了的那一行）
   * ```
   *
   * 两格说的不是同一件事，而玩家要判断的正是「这一项多得到什么」。
   * 把「当前」与「下一级」配好对一起给出，视图就不必（也没法）各取各的下标。
   */
  rows: { current: string; next: string }[];
  /** 首建(0→1):还没有当前效果,预览=整张下一级效果 */
  built: boolean;
}

/**
 * 升级/建造的「升上去会怎样」预览。卡面已显当前效果与代价,这里只补赢得什么:
 * 取 effectText(toLevel) 与 effectText(level) 逐行比对,留下字面变掉的行 ——
 * 与 effectText 同一事实源,门槛、档位一致,不会出现「卡面印的出不去」。
 *
 * steps 缺省 1(单步);连升整段传实际步数 —— 连升买的是整段,玩家不该拿
 * 看不到的逐级增量自己加总(与 batch 的花费总账同摆:钱多少、得多少,一眼对上)。
 */
export function buildingUpgradePreview(
  id: BuildingId,
  level: number,
  /** 有效上限(洞府档闸门 < 品类上限时已到顶的卡不该再印「下一级」);缺省回退 def.maxLevel */
  cap?: number,
  /** 连升步数:从 level 直接 diff 到 level+steps(1 即单步) */
  steps = 1,
): BuildingUpgradePreview {
  const def = buildingDef(id)!;
  const toLevel = level + Math.max(1, steps);
  if (toLevel > (cap ?? def.maxLevel))
    return { nextLevel: toLevel, lines: [], rows: [], built: level === 0 };
  const cur = level > 0 ? def.effectText(level) : [];
  const nxt = def.effectText(toLevel);
  /*
   * 逐行配对：`effectText` 的行序对同一座建筑是稳定的（同一项永远在同一位置），
   * 故按下标取「当前那一行」就是那一项的现值。
   * 只留下**这一级真的变了**的项，并把它的现值一起带上（见 `rows` 的注释）。
   */
  const rows = nxt
    .map((next, i) => ({ current: cur[i] ?? "", next }))
    .filter((row) => row.current !== row.next);
  return { nextLevel: toLevel, lines: rows.map((r) => r.next), rows, built: level === 0 };
}

export interface BuildingUpgradeInfo {
  canUpgrade: boolean;
  reason: string;
  /**
   * 这一句 reason 是**哪一档**门槛给的 —— 界面按它分支,不按文案认。
   *
   * 「被洞府档住时要补一条出口」这件事只有那一档才成立。让视图去
   * `reason.includes("洞府")` 是最短的路,但那是**按文案认档**:改一个字
   * (「受洞府等级所限」→「洞府等级不足」)那条出口就静默消失,而没有任何门会红。
   * 故档位由 core 给出,文案随便改。
   */
  blockedBy: "none" | "realm" | "top" | "mansion" | "resources";
  stone: GNum;
  ore: number;
  nextLevel: number;
}

export function buildingUpgradeInfo(id: BuildingId): BuildingUpgradeInfo {
  const dongfu = useDongfuStore();
  const player = usePlayerStore();
  // 门槛、上限与费用出自库的同一次判定(core/engineFacilities 里是本作的顺序与文案)
  const info = buildingUpgradeInfoOf(id, dongfu.levels, player.major);
  const stone = (info.costs.find((c) => c.key === "stone")?.amount ?? gnZero()) as GNum;
  const ore = (info.costs.find((c) => c.key === "ore")?.amount ?? 0) as number;
  const nextLevel = info.nextLevel;
  // 付不起要先置灰、把差多少列出来(纪律:「付不起置灰 + 列差多少」)。
  // 境界/顶层/洞府辖限已由库的 info.can/reason 判定;这里只补资源这一层 ——
  // 石头不足写「尚差 X 石」,玄铁不足写「Y 铁」(两臂同用简称,与卡片按钮一致),
  // 双缺用「 · 」粘连成一句。
  // BuildingLedgerRow 按钮直显 reason,不再让玩家点下去才被弹一句宽泛 toast。
  if (info.can) {
    const resources = useResourcesStore();
    const stoneShort = gte(resources.spiritStone, stone)
      ? gnZero()
      : subClamp(stone, resources.spiritStone);
    const oreShort = Math.max(0, ore - resources.ore);
    if (stoneShort.m > 0 || oreShort > 0) {
      const parts: string[] = [];
      if (stoneShort.m > 0) parts.push(`尚差 ${formatGN(stoneShort)} 石`);
      if (oreShort > 0) parts.push(`${oreShort} 铁`);
      return {
        canUpgrade: false,
        reason: parts.join(" · "),
        blockedBy: "resources",
        stone,
        ore,
        nextLevel,
      };
    }
  }
  return {
    canUpgrade: info.can,
    reason: info.reason,
    blockedBy: info.can ? "none" : blockedKindOf(id, info.reason, dongfu.levels),
    stone,
    ore,
    nextLevel,
  };
}

/**
 * 库回来的那句 reason 属于哪一档门槛。
 *
 * 库的 `UpgradeInfo` 只有 `can` 与一句人话(`reason`),没有机器可读的档位 ——
 * 那是库的设计取向(文案由内容给)。本作要按档位分支(只有「受洞府所限」
 * 那一档才有「洞府还差几级」这条出口),故在这里把那一句映射回档位。
 *
 * 为什么仍然要读文案:这是**内容层**的一次映射,而文案本身也写在本仓
 * (`core/engineFacilities` 的 `blocked`/`capReason`)。三道门槛的判定顺序
 * 由库保证,这里只做归类。映射不中时返回 "realm" 会是瞎猜,故默认 `"mansion"`
 * 只在真被洞府档住时成立 —— 用 `mansionShortfallOf` 反查一次,查不到就归 "top"。
 *
 * 这个函数的**形状**由单测钉住:三种门槛各给一次,必须各归各档。
 */
function blockedKindOf(
  id: BuildingId,
  reason: string,
  levels: Record<string, number>,
): BuildingUpgradeInfo["blockedBy"] {
  if (reason.startsWith("需 ")) return "realm";
  if (reason === "已至顶层") return "top";
  // 剩下就是库的 capReason 那一档。仍用 mansionShortfallOf 反查,避免把
  // 「某个我没想到的未来门槛」误标成洞府所限
  return mansionShortfallOf(id, levels) ? "mansion" : "top";
}

export function upgradeBuilding(id: BuildingId): boolean {
  const dongfu = useDongfuStore();
  const resources = useResourcesStore();
  const def = buildingDef(id)!;
  const info = buildingUpgradeInfo(id);
  if (!info.canUpgrade) {
    notify(info.reason, "warn");
    return false;
  }
  /*
   * 这里原本还有一段 `if (!hasStone || !hasSmall("ore")) { notify("灵石或玄铁不足") }`。
   * 它是**走不到的死代码**:上面的 `!info.canUpgrade` 已经把资源不足一并拦下,
   * 而 `buildingUpgradeInfo` 在那时把差额写进了 `reason`（见它的注释）。
   * 留着只有坏处——那句提示比 reason 宽泛得多（不说差多少），
   * 而后来改文案的人会以为这里真有一句提示。
   */
  resources.spendStone(info.stone);
  resources.spendSmall("ore", info.ore);
  dongfu.setLevel(id, info.nextLevel);
  track("buildingUpgrades");
  notify(`${def.name}升至 ${info.nextLevel} 级`, "success");
  return true;
}

export interface BuildingUpgradeBatchResult {
  levelsGained: number;
  stone: GNum;
  ore: number;
}

/**
 * 连升 count 级(默认 5):一级级走与单升同一判定,到顶或料尽即止 ——
 * 账是逐级的那笔,只是合一条汇报。取有界批量而非「一口气到顶」:玄铁是全局共用
 * 的硬料,连升不该有机会把兜里的玄铁一把烧光(连炼×5 / 灵脉+5 同一种有界手感)。
 */
export function buildingUpgradeN(id: BuildingId, count = 5): BuildingUpgradeBatchResult {
  const dongfu = useDongfuStore();
  const resources = useResourcesStore();
  const def = buildingDef(id)!;
  let levelsGained = 0;
  let stone = gnZero();
  let ore = 0;
  while (levelsGained < count) {
    const info = buildingUpgradeInfo(id);
    if (!info.canUpgrade) break;
    // 双闸:buildingUpgradeInfo 已把资源差算进 canUpgrade,这里再兜一道(中途见底也停)
    if (!resources.hasStone(info.stone) || !resources.hasSmall("ore", info.ore)) break;
    resources.spendStone(info.stone);
    resources.spendSmall("ore", info.ore);
    const from = dongfu.levels[id] ?? 0;
    dongfu.setLevel(id, info.nextLevel);
    levelsGained += (dongfu.levels[id] ?? 0) - from;
    stone = add(stone, info.stone);
    ore += info.ore;
  }
  if (levelsGained > 0) {
    // 连升一批升了几级就计几笔 —— 与逐级的 upgradeBuilding 每级 track 同口径,
    // 否则「累计升级建筑 N 次/成就」被连升按钮系统性拖慢(升 5 级只算 1 次)。
    track("buildingUpgrades", levelsGained);
    const parts = [`${def.name}连升 ${levelsGained} 级 → ${dongfu.levels[id] ?? 0} 级`];
    parts.push(`${formatGN(stone)} 石`);
    if (ore > 0) parts.push(`${ore} 铁`);
    notify(parts.join(" · "), "success");
  } else {
    notify(buildingUpgradeInfo(id).reason || "无法升级", "warn");
  }
  return { levelsGained, stone, ore };
}

export interface BuildingBatchCost {
  levels: number;
  stone: GNum;
  ore: number;
  /** 预演到顶/料尽,说明实际只会连升这些级而非满批 —— 按下前把「会花多少」说清 */
  capped: boolean;
}

/**
 * 连升的只读成本预演:与 buildingUpgradeN 同一判定、逐级推进,只算不花 ——
 * 返回「照当前可升的最多 ×5 级、按料尽/到顶/境界门槛即止」会实际花掉的总账,
 * 供卡片在按下前把总成本摊开(与装备连强到顶同一纪律)。
 * 逐级推进靠本地拷贝的 levels 快照,不碰真 store。
 */
export function buildingUpgradeBatchCost(id: BuildingId, count: number): BuildingBatchCost {
  const player = usePlayerStore();
  const resources = useResourcesStore();
  const dongfu = useDongfuStore();
  let levels = 0;
  let stone = gnZero();
  let ore = 0;
  const snapshot: Record<string, number> = { ...dongfu.levels };
  /*
   * 模拟余额：每算一级就把它从账上扣掉，下一级按扣完的余额判 —— 与
   * `buildingUpgradeN` 逐级真扣同一条账。只对当前余额判 `hasStone/hasSmall`
   * 会把「每一级单看都付得起、加起来付不起」的级数也报进来：聚灵阵 0 级
   * 持 150 石时预演报 2 级 / 198 石，真按只升 1 级 / 60 石（第二级要 138 石，
   * 而扣完第一级只剩 90）。
   */
  let stoneLeft = resources.spiritStone;
  let oreLeft = resources.ore;
  const totalCount = Math.max(0, count);
  while (levels < totalCount) {
    const info = buildingUpgradeInfoOf(id, snapshot, player.major);
    if (!info.can) break; // 到顶 / 境界门槛 / 洞府辖限:与 buildingUpgradeN 同闸
    const infoStone = (info.costs.find((c) => c.key === "stone")?.amount ?? gnZero()) as GNum;
    const infoOre = (info.costs.find((c) => c.key === "ore")?.amount ?? 0) as number;
    if (!gte(stoneLeft, infoStone) || oreLeft < infoOre) break; // 料尽(按模拟余额)
    stone = add(stone, infoStone);
    ore += infoOre;
    stoneLeft = subClamp(stoneLeft, infoStone);
    oreLeft -= infoOre;
    levels += 1;
    snapshot[id] = info.nextLevel; // 费用随级递增,下一级按新 level 算
  }
  return { levels, stone, ore, capped: levels > 0 && levels < totalCount };
}
