/**
 * 掉落服务 —— 战斗胜利后的奖励结算
 */
import { routeCultGain } from "@/stores/apexCultivation";
import type { ArtifactDef, EquipmentInstance, GNum, QualityId, RegionDef } from "@/types";
import { rng } from "@/utils/random";
import { add, gnZero, isZero } from "@/utils/gnum";
import { formatGN } from "@/utils/format";
import { qualityBaseWeight, qualityDef } from "@/data/qualities";
import { equipmentTemplate } from "@/data/equipment";
import { PILLS } from "@/data/pills";
import { ARTIFACTS, artifactDef } from "@/data/artifacts";
import {
  ARTIFACT_DROP_CHANCE,
  BATTLE_EXP_SECS,
  EQUIP_DROP_CHANCE,
  INSTANT_EXP_LAYER_CAP,
  PAGE_DROP_CHANCE,
  PILL_DROP_CHANCE,
} from "@/data/constants";
import { generateEquipment } from "./equipGen";
import type { DropEntry } from "wanxiang-engine";
import { clamp, createDropTable, createIntake, createSettlement } from "wanxiang-engine";
import { gnumNumeric } from "./engineNumeric";
import { STONE_LEDGER } from "./engineResources";
import { expFromSecs, stoneByTier } from "./formulas";
import { herbGradeOfMajor } from "@/data/herbGrades";
import { tierMajor } from "./tierScale";
import { modOf } from "./statsCalc";
import { biasChanceMult, biasEffectOf } from "./mortalBias";
import { personalityEffects } from "./petPersonality";
import {
  compareEvictable,
  keepVerdict,
  shouldAutoRecycle,
  smartKeepEnabled,
  smartKeepFingerprint,
} from "./smartKeep";
import { salvageOf } from "./salvage";
import { inscriptionFor } from "./inscription";
import { acquirePill, checkQualityAchievement, collect, track } from "./progress";
import { harvestMaterials } from "./loreService";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useInventoryStore } from "@/stores/inventory";
import { useLoreStore } from "@/stores/lore";
import { notify } from "./notify";

export const HERB_DROP_CHANCE = 0.5;
export const ORE_DROP_CHANCE = 0.35;
export const HERB_COUNT_MEAN = 2;
export const ORE_COUNT_MEAN = 1.5;

export interface DropSummary {
  /** 战报文案(含「战利品翻倍」这类提示) */
  lines: string[];
  /**
   * 本次**真正入账**的灵石 —— 与上面 addStone 的同一份数,不是另一处另算的期望值。
   * 从前历练会话自己按 stoneByTier(tier, 10×modeMult) 记了一份,漏了福缘、区域事件与
   * 首领倍率,于是「本次所得」和行囊里实际多出来的灵石对不上。
   */
  stone: GNum;
  /** 本次真正入账的修为(与 gainExp 的同一份数) */
  exp: GNum;
  /** 重复法宝折化入账的悟道点(没有重复则 0) */
  wudao: number;
  /** 战报里真正新增的实物条数(残页/装备/丹药/法宝);重复法宝折化只计悟道,不算拾获 */
  items: number;
  /**
   * 本场自动折算掉的装备换来的**器灵尘** —— 与上面 `acquireEquipment` 里
   * `addSmall("dust", …)` 的同一份数。
   *
   * 行囊满、或智能留取判定把某件判为不值留时,那件当场折成尘(+ 退灵石);
   * 尘真的进了账,玩家在行囊里看得到,而「本次所得」此前只报灵石与修为 ——
   * 少报的恰是"玩家自己没看见就已经没了"的那部分。与 `wudao` 同一条纪律:
   * 结算里发生的事,总结要报。
   */
  dust: number;
  /** 本场掉出的装备（名称/是否入包/器铭）与回收计数 —— 离线首领账按同一份回执归集（D2） */
  equipment?: { name: string; quality: QualityId; recycled: boolean; inscription?: string }[];
  /** 本场被回收的装备件数与回收尘（与 dust 同一笔，供 summary 对账） */
  recycledEquipment?: number;
  recycledDust?: number;
}

export interface AcquireResult {
  /** 给人看的文案(战斗报告/事件/弹窗行) */
  line: string;
  /** 是否真正入了行囊(未入 = 自动化尘或满包化尘) */
  bagged: boolean;
  /** 本次实际折算掉的装备件数(自动回收、满包、腾位旧件) */
  recycled: number;
  /** 本次折算带来的器灵尘增量(腾位旧件也可能有,单纯入包为 0) */
  dust: number;
  /** 本次折算带来的灵石返还(被挤掉的旧件若练过) */
  stone: GNum;
}

/** 装备首次获得的三本账:见闻、图鉴、计数与品质成就。 */
function recordEquipmentGained(inst: EquipmentInstance): void {
  const q = qualityDef(inst.quality);
  useLoreStore().noteEquipSeen(inst.templateId, q.rank, inst.tier);
  track("equipsGained");
  collect("equip", inst.templateId);
  checkQualityAchievement(q.rank);
}

/**
 * 行囊腾位扫描的「同一份快照」缓存。
 *
 * 一次离线归来会在**同一个同步执行段**里连收上千件装备(72h × 44 处镇压实测
 * 1200+ 件);行囊满了以后每件都要把包内 120 件筛一遍、逐件跑智能收纳裁决再排序,
 * 而绝大多数时候行囊在这两次之间根本没变(新件被拒、旧件没被挤掉)。
 *
 * 失效条件取「四样输入」而不是时间:行囊数组身份(inventory 每次改动都整体换
 * 数组,见 stores/inventory 的 `items.value =`)、已装配集合身份、智能收纳配置的
 * **逐字段指纹**(配置会被界面就地改,见 DismantleDialog:`smartKeep.minQuality =`)、
 * 玩家最终属性对象身份(build 那条裁决读它)。任一变化即重扫,故结果与每次现扫一致。
 */
let evictScan: {
  items: readonly EquipmentInstance[];
  equipped: ReadonlySet<string>;
  cfg: string;
  stats: object;
  victim: EquipmentInstance | undefined;
} | null = null;

/**
 * 装备入账漏斗 —— **唯一的一处**(历练 / 离线 / 际遇 / 秘境 / 镇压 / 开局馈赠都走它)。
 *
 * 顺序交给库的入库层(见 packages/engine 的 intake),本作只给它四个函数:
 *   witness   先记见闻(化尘的那件也是"见过" —— 图鉴收录因此不必另设埋点);
 *   accept    自动回收的裁决(总闸关着时一律照收;forceKeep 直接跳过);
 *   evictable 满了要不要腾位、挤掉谁(只有值得留的新件才腾);
 *   fallback  折算(与手动分解同一条账:底材 + 强化投入八成)。
 */
const EQUIP_INTAKE = createIntake<EquipmentInstance, { dust: number; stone: GNum }>({
  holding: {
    add: (holding, item) => {
      const inventory = useInventoryStore();
      return inventory.addEquipment(item)
        ? { ok: true, holding: { items: inventory.items } }
        : { ok: false, holding, reason: "full" };
    },
    isFull: () => useInventoryStore().bagFull,
    remove: (holding, uid) => {
      const removed = holding.items.find((it) => it.uid === uid);
      useInventoryStore().removeEquipment(uid);
      return { holding: { items: useInventoryStore().items }, removed };
    },
  },
  accept: (inst) => !shouldAutoRecycle(inst),
  evictable: (items, incoming) => {
    if (!smartKeepEnabled() || !keepVerdict(incoming).keep) return undefined;
    const equipped = useInventoryStore().equippedUids;
    const cfg = smartKeepFingerprint();
    const stats = usePlayerStore().finalStats;
    if (
      evictScan &&
      evictScan.items === items &&
      evictScan.equipped === equipped &&
      evictScan.cfg === cfg &&
      evictScan.stats === stats
    ) {
      return evictScan.victim;
    }
    const victim = items
      .filter((it) => !equipped.has(it.uid) && !it.locked && !keepVerdict(it).keep)
      .sort(compareEvictable)[0];
    evictScan = { items, equipped, cfg, stats, victim };
    return victim;
  },
  witness: (inst) => {
    recordEquipmentGained(inst);
  },
  fallback: (inst) => {
    const gain = salvageOf(inst);
    const resources = useResourcesStore();
    resources.addSmall("dust", gain.dust);
    resources.addStone(gain.stone);
    const tail = isZero(gain.stone)
      ? `化作器灵尘×${gain.dust}`
      : `化作器灵尘×${gain.dust} · 退灵石 ${formatGN(gain.stone)}`;
    return { line: tail, yield: { dust: gain.dust, stone: gain.stone } };
  },
});

/**
 * 灵石结算 —— 回执里的数是**账本实际入账**,不是另算一份。
 *
 * 从前历练会话自己按 `stoneByTier(tier, 10×modeMult)` 记了一份"本次所得",
 * 漏了福缘、区域事件与首领倍率,于是界面上的数与行囊里多出来的对不上。
 * 现在这个数只有一个来源:落账时的实际发生额(见库的 settlement)。
 */
const STONE_SETTLEMENT = createSettlement<GNum>({ resources: STONE_LEDGER }, gnumNumeric);

/**
 * 拾取一件已生成的装备:入包或折算。
 *
 * 无论在线(战斗掉落 / 事件 / 镇压)还是离线(挂机结算),都走这一个漏斗 ——
 * 见证、裁决、腾位、折算的顺序见 `EQUIP_INTAKE`。
 *
 * `keepExactly` 给已经付过代价的装备(如坊市购入):只接受原样入包,
 * 不自动回收、不腾位、不折算。失败时调用方负责退款,获得账一笔都不写。
 */
/**
 * 拾得提示的起点品阶 —— **灵品**。
 *
 * 原先是裸字面量 `q.rank >= 3`:读不出「3 是哪个品质」,而品质表调整 rank 时
 * 它会静默错位(弹提示的门槛悄悄挪档,没有判据会红)。同一函数里另一处早已写成
 * `q.rank >= qualityDef("heaven").rank`,两种写法并存只会让人以为前者是随手写的。
 *
 * 注意它与 `ui/qualityTier` 的 `isRareQuality`(rank >= 6,天品)**不是同一个概念**:
 * 那个管"视觉上算不算稀有"(角章、光、声),这个只管"拾得时要不要出声"。
 * 灵品起就值得说一句,但它的视觉强度仍按 flashTier 逐档走。
 */
const PICKUP_NOTICE_MIN_RANK = qualityDef("spirit").rank;

export function acquireEquipment(
  inst: EquipmentInstance,
  opts: { quiet?: boolean; forceKeep?: boolean; keepExactly?: boolean } = {},
): AcquireResult {
  const { quiet = false, forceKeep = false, keepExactly = false } = opts;
  const inventory = useInventoryStore();
  const q = qualityDef(inst.quality);
  const t = equipmentTemplate(inst.templateId);
  const label = `${q.name}·${t?.name ?? "不明之物"}`;
  /**
   * 顶级之物的拾得提示多报一句器铭 —— 「这一件」的出身(见 core/inscription)。
   *
   * 只在天品以上报:灵/玄/地也会掉出来,每件都喊一句铭就成了背景噪音;
   * 而天品以上本来就是一次罕见事件,值回这一行的篇幅。
   */
  const ins = q.rank >= qualityDef("heaven").rank ? inscriptionFor(inst) : null;
  const pickup = ins
    ? `灵光乍现,拾得「${label}」· 铭「${ins.title}」`
    : `灵光乍现,拾得「${label}」`;

  if (keepExactly) {
    if (!inventory.addEquipment(inst)) {
      return {
        line: `${label}(行囊已满)`,
        bagged: false,
        recycled: 0,
        dust: 0,
        stone: gnZero(),
      };
    }
    recordEquipmentGained(inst);
    // 去路:点一下直接打开这一件的器评帖(见 ui/toastTarget)
    if (!quiet && q.rank >= PICKUP_NOTICE_MIN_RANK)
      notify(pickup, "rare", inst.quality, { kind: "equipment", id: inst.uid });
    return { line: label, bagged: true, recycled: 0, dust: 0, stone: gnZero() };
  }

  const result = EQUIP_INTAKE.admit({ items: inventory.items }, inst, { force: forceKeep });
  // 腾位成功时新件入包,但回执里的尘来自被挤掉的旧件;以 yields 为准则不会漏记。
  const recycled = result.yields.length;
  const dust = result.yields.reduce((sum, row) => sum + (row.yield?.dust ?? 0), 0);
  const stone = result.yields.reduce(
    (sum, row) => add(sum, row.yield?.stone ?? gnZero()),
    gnZero(),
  );
  const converted = result.lines.join(" · ");

  if (result.admitted) {
    if (result.evicted) {
      const oldName = equipmentTemplate(result.evicted.templateId)?.name ?? "旧物";
      return {
        line: `${label}(收纳规则腾位:${oldName}${converted ? `,${converted}` : ""})`,
        bagged: true,
        recycled,
        dust,
        stone,
      };
    }
    if (!quiet && q.rank >= PICKUP_NOTICE_MIN_RANK) {
      notify(pickup, "rare", inst.quality, { kind: "equipment", id: inst.uid });
    }
    return { line: label, bagged: true, recycled: 0, dust: 0, stone: gnZero() };
  }
  const prefix = result.reason === "rejected" ? "自动回收" : "行囊已满";
  return {
    line: `${label}(${prefix},${converted})`,
    bagged: false,
    recycled,
    dust,
    stone,
  };
}

export interface ArtifactAcquireResult {
  line: string;
  /** 是否真的新增了一件法宝;false = 已有,本次折成悟道点 */
  added: boolean;
  /** 已拥有时实际折入资源账的悟道点 —— 调用方要把同一份数并进所在会话 */
  wudao: number;
}

/** 获得法宝:重复则折算悟道点 */
export function acquireArtifact(defId: string, quiet = false): ArtifactAcquireResult {
  const inventory = useInventoryStore();
  const resources = useResourcesStore();
  const def = artifactDef(defId);
  if (!def) return { line: "", added: false, wudao: 0 };
  collect("artifact", defId);
  if (!inventory.addArtifact(defId)) {
    resources.addSmall("wudao", 10);
    return { line: `法宝「${def.name}」(已拥有,化作悟道点×10)`, added: false, wudao: 10 };
  }
  // 法宝同款:点一下打开法宝详情
  if (!quiet)
    notify(`天降机缘!获得法宝「${def.name}」`, "rare", def.quality, {
      kind: "artifact",
      id: defId,
    });
  return { line: `法宝「${def.name}」`, added: true, wudao: 0 };
}

/**
 * 丹药掉落权重 —— 品质越高越罕见。
 *
 * 随机掉落(下方 randomDropPill)与丹药价值审计(core/pillValue)共用同一把
 * 钥匙:改品质权重只动这一处,审计不会对着过期的掉落模型衡量。
 */
/**
 * 丹药**掉落**这条路的境界差衰减系数(际遇那条另有一个,见 `eventEngine`)。
 *
 * ## 为什么两条路系数不同
 *
 * 两条路的**池子不一样**:
 *
 * ```text
 *   际遇给丹:全池 99 味(含神品、含可炼制的)
 *   掉落给丹:只 22 味掉落专属(品阶齐全,含 3 味神品)
 * ```
 *
 * 池子越窄,衰减系数能起的作用越有限 —— 实测掉落池在 K 从 0.5 变到 2 时,
 * 境 20 的高/低品阶占比都是 45% / 43%,几乎不动;而同一个 K 会把境 5 的早期内容压掉
 * (K=2 时境 5 高品阶 51%、低品阶只剩 26%)。
 *
 * 所以掉落这条路取 0.5:**够把「同境优先」表达出来,又不至于把早期内容压没**。
 * 想把掉落池的品阶分布再推高,该补的是掉落专属的高品阶丹药,不是继续加系数。
 */
export const PILL_NEAR_DECAY = 0.5;

export function pillDropWeight(def: { quality: QualityId }): number {
  return 100 / (1 + qualityDef(def.quality).rank * 2);
}

/**
 * 随机一件当前境界可用的掉落丹药。
 *
 * ## 权重为什么要带境界差
 *
 * `pillDropWeight` 只按品阶降权,**不看玩家在哪一境** —— 于是境界 20 的掉落里:
 *
 * ```text
 * spirit(灵品) 33.0%   fine(良品) 19.3%   profound 12.9%
 * 低品阶合计 52.3%
 * ```
 *
 * 一半以上的掉落是过时的丹。而 `core/eventEngine` 的际遇给丹有同一个毛病,
 * 已在第 67 轮修过 —— **那一次只修了际遇这一条路,掉落这一条漏了**。
 *
 * 现在这里也乘同一个境界差因子 `1 / (1 + max(0, major - minRealm) × 0.5)`,
 * 两处口径一致(见 `eventEngine` 的 `randomEventPill`)。
 *
 * `pillDropWeight` 本身**不动**:它是「同境界比品阶」的相对权重,
 * `core/pillValue` 的审计拿它当尺子 —— 掺进境界差会让那把尺子跟着漂。
 */
export function randomDropPill(major: number): string | null {
  const pool = PILLS.filter((p) => p.minRealm <= major && !p.recipe);
  if (pool.length === 0) return null;
  const picked = rng.weighted(
    pool,
    (p) => pillDropWeight(p) / (1 + Math.max(0, major - p.minRealm) * PILL_NEAR_DECAY),
  );
  return picked.id;
}

/**
 * 就近加成的窗口与幅度:层级差 5 阶以内的法宝吃加成,同层级的那件最多 ×21。
 *
 * 幅度从 ×6 提到 ×21(Phase 38,品阶重排同日):品阶标签诚实化之后,人间界的旧物
 * 大批落在凡品上(品质权重 100,是神品的十三倍),而本界域之物顶多落在玄/地/天
 * (权重 14~10)。×6 的窗口压不住这个差,混沌海的池子又会变回「多半是墨玉葫芦」
 * (ISS-196 的老毛病)。窗口形状不变(仍是加法、仍是 5 阶),只把幅度提到能压住
 * 品质差为止 —— 实测 32 阶抽到仙界以上之物的比例:×6 时 0.40,×21 时 0.61,
 * 与品阶重排前(0.63)同一量级。旧物仍拿得到:它们按件数占多数,合计仍有近四成。
 */
export const ARTIFACT_NEAR_WINDOW = 5;
export const ARTIFACT_NEAR_BONUS = 4;

/**
 * 一件法宝在某个层级下的掉落权重。
 *
 * 池子始终是「fromTier ≤ 当前层级」的全部法宝 —— 高界走一趟也会捡到人间界的旧葫芦,
 * 这本身不算错(图鉴要补齐)。但若权重只按品质折算,层级越高越不对劲:
 * 品质权重让良品(40)压过神品(7.7),于是到了混沌海,掉出来的多半还是墨玉葫芦,
 * 而本界域那几件反而撞不见 —— 新加的法宝谁也看不到,等于没加。
 *
 * 故在品质权重上加一层**就近加成**:越贴近当前层级越容易被抽中。
 * 用加法而非指数衰减,是为了不把旧法宝彻底关掉(图鉴里的旧格子仍点得亮)。
 */
export function artifactDropWeight(def: ArtifactDef, tier: number): number {
  const qualityWeight = qualityBaseWeight(def.quality);
  const distance = Math.max(0, tier - def.fromTier);
  return qualityWeight * (1 + ARTIFACT_NEAR_BONUS * Math.max(0, ARTIFACT_NEAR_WINDOW - distance));
}

/** 随机一件玩家层级可及的法宝(品质与就近加成共同定权重,见 artifactDropWeight) */
export function randomDropArtifact(tier: number): string | null {
  const pool = ARTIFACTS.filter((a) => a.fromTier <= tier);
  if (pool.length === 0) return null;
  return rng.weighted(pool, (a) => artifactDropWeight(a, tier)).id;
}

/**
 * 掉落表本身 —— 与运行时共用同一份。
 *
 * 抽出来只有一个理由:期望值要算的就是这张表。若在别处照抄一遍率与份数,
 * 一旦平衡调整就会变成两本账(本仓最忌的那种)。
 */
export function dropEntriesFor(input: {
  bias?: string;
  mods: Parameters<typeof modOf>[0];
  rewardMult: number;
  isBoss: boolean;
  luck: number;
}): Record<string, DropEntry> {
  const { bias, mods, rewardMult, isBoss, luck } = input;
  return {
    /*
     * 材料 —— 数量进标量库存,同时抽出"你到底捡到了什么"推进认知。
     *
     * ## 它们也必须乘 `rewardMult`(第 390 轮修)
     *
     * 这两条此前是**全表唯一不乘倍率的两项**。而它们在界面上被摆在同一句里:
     *
     * ```text
     * 收益 ×2.4 · 敌势 ×2.6
     * 整趟约 装备 N 件 · 丹药 M 枚 · 材料 K 件
     * ```
     *
     * 玩家读「收益 ×2.4」,眼睛落在下面那三条产出上。而实测(第 390 轮):
     *
     * ```text
     * rewardMult ×1  → 材料/场 1.700
     * rewardMult ×4  → 材料/场 2.200     ← 只有 1.29 倍
     * ```
     *
     * 因为这两条不乘,而唯一乘的那项(`page`)只占每场材料的一小截 ——
     * 于是多花一倍时间换来的材料几乎不变,而卡上写着 ×2.4。
     *
     * **乘上之后份额不变**:三条材料项同比例放大,「偏哪种材料」仍由
     * `biasChanceMult` 决定,不会把资源偏向的语义冲掉。
     *
     * 灵草命中率 0.5 × 2.4 = 1.2 —— 超过 1 由掉落层在判定前钳到 [0,1]
     * (见下面那段「概率在进判定前先钳到 [0,1]」),故长线云游的灵草是
     * **每场必掉**而不是不掉。这一点在 `loot.spec` 里有判据盯着。
     */
    herb: {
      key: "herb",
      chance: HERB_DROP_CHANCE * rewardMult * biasChanceMult(bias, "herb"),
      count: [1, 3] as const,
    },
    ore: {
      key: "ore",
      chance: ORE_DROP_CHANCE * rewardMult * biasChanceMult(bias, "ore"),
      count: [1, 2] as const,
    },
    page: {
      key: "page",
      chance: PAGE_DROP_CHANCE * rewardMult * biasChanceMult(bias, "page"),
      count: [1, 2] as const,
    },
    equipment: {
      key: "equipment",
      chance: EQUIP_DROP_CHANCE * rewardMult * (1 + modOf(mods, "dropRate")) * (isBoss ? 2.5 : 1),
      chanceCap: 0.9,
      attempts: 1,
      scalesWithAttempts: true,
      count: 1,
      scalesWithCount: false,
      guaranteed: true,
    },
    pill: {
      key: "pill",
      chance: PILL_DROP_CHANCE * rewardMult * (isBoss ? 3 : 1) * biasChanceMult(bias, "pill"),
      count: 1,
      scalesWithCount: false,
    },
    // 法宝(稀有)——(1+luck) 可被叠加的 luck 推高,必须进判定前归一到 [0,1](ISS-030)
    artifact: {
      key: "artifact",
      chance: ARTIFACT_DROP_CHANCE * (isBoss ? 6 : 1) * (1 + luck),
      count: 1,
      scalesWithCount: false,
    },
  } satisfies Record<string, DropEntry>;
}

/** 战斗胜利掉落 */
export function afterWin(
  region: RegionDef,
  rewardMult: number,
  isBoss: boolean,
  /** 这一世的资源偏向(见 core/mortalBias):只放大对应的那一个渠道 */
  bias?: string,
): DropSummary {
  const player = usePlayerStore();
  const resources = useResourcesStore();
  const mods = player.finalStats.mods;
  const lines: string[] = [];
  /**
   * 本世资源偏向这一场有没有应验 —— 见 core/mortalBias。
   * 「所钟」这条提示只在**对应渠道真的掉了**时才写:每场都写一遍就成了噪音,
   * 而玩家要的是「这一世那句矿脉深厚,刚才确实多给了我一次玄铁」。
   */
  const biasEffect = biasEffectOf(bias);
  let biasHit = false;
  let items = 0;
  let wudao = 0;
  /** 自动折算掉的装备换来的器灵尘(见 DropSummary.dust) */
  let dust = 0;
  let recycledEquipment = 0;
  let recycledDust = 0;
  const equipment: { name: string; quality: QualityId; recycled: boolean; inscription?: string }[] =
    [];
  const tier = region.tier;
  const bossMult = isBoss ? 4 : 1;
  // 福缘的翻倍判定同样先归一:倍率叠出 1 以上时,"翻倍"不该变成"必翻"
  const doubled = rng.chance(clamp(modOf(mods, "doubleDropRate"), 0, 1)) ? 2 : 1;
  if (doubled === 2) lines.push("福缘深厚,战利品翻倍!");

  // 灵石
  const stoneAmt =
    rng.float(0.8, 1.2) *
    rewardMult *
    bossMult *
    doubled *
    (1 + modOf(mods, "spiritStoneGain")) *
    biasChanceMult(bias, "stone");
  const stone = stoneByTier(tier, 10 * stoneAmt);
  // 灵石是每场必给的渠道:偏向落在这里时,这一场一定应验
  if (biasEffect?.channel === "stone") biasHit = true;
  // 落账,并把"实际入账"取回来 —— 界面上的"本次所得"与行囊里多出来的只有这一个来源
  const settledStone = STONE_SETTLEMENT.settle(
    { stone: resources.spiritStone },
    { grants: [{ key: "stone", amount: stone, source: "战斗" }] },
  );
  resources.spiritStone = settledStone.ledger.stone!;
  const stoneGained = settledStone.receipt.totals.stone ?? gnZero();

  /**
   * 战斗修为 —— 与丹药、际遇同一把尺子:等效闭关时长 × 各种倍率,封顶不满一层。
   *
   * 倍率仍然照旧:出行方式(收益 ×1/1.4/1.9)、首领 ×4、福缘 ×2、修为增益词条。
   * 它们是"这一场值多少"的相对刻度,不再改变"一场遭遇值多少"的量级。
   */
  const expSecs =
    BATTLE_EXP_SECS * rewardMult * (isBoss ? 4 : 1) * doubled * (1 + modOf(mods, "expGain"));
  const exp = expFromSecs(player.expReq, expSecs, player.cultPerSec, INSTANT_EXP_LAYER_CAP);
  routeCultGain(exp);

  // 装备的品质倾向:品质 luck 并入灵兽性格的掉落倾向 ——
  // 贪宝(dropLuck>0)更易出稀有,谨慎(dropLuck<0)则稍稍寻常 —— 图鉴承诺,此处兑现
  const luck = modOf(mods, "luck") + personalityEffects(player.petId).dropLuck;

  /**
   * 掉落表 —— 概率掉落的判定统一走库的掉落层,三条本作口径写进条目:
   *
   *   · **概率在进判定前先钳到 [0,1]**:`rng.chance` 是 `rand() < p`,法宝 ×6、
   *     福缘与掉落词条叠出 1.8 时和"必然掉落"在界面上看不出区别(ISS-030 就是这么来的);
   *   · 装备另有 90% 上限 —— 不给"必出神品"的口子;
   *   · 首领的**第一抽必出装备**用条目保底表达,而不是 `||` 短路:开不开保底,
   *     掷骰次数都一样,随机流不被改写;
   *   · "战利品翻倍"在本作是**多抽一次**装备(scalesWithAttempts),其余条目翻的是份数。
   *
   * 命中当场处理(onHit)也是必须的:生成装备自己还要吃随机数,若等整表掷完再统一生成,
   * 那些掷骰就会挤到丹药/法宝之前 —— 同一场战斗的装备会凭空换一个模样。
   */
  const dropEntries = dropEntriesFor({ bias, mods, rewardMult, isBoss, luck });
  /** 表已由 dropEntriesFor 返回 Record<string, DropEntry>,键在这里显式列出以保住 switch 的穷尽性 */
  type DropKey = "herb" | "ore" | "page" | "equipment" | "pill" | "artifact";

  createDropTable(Object.values(dropEntries)).roll(rng, {
    countMult: doubled,
    guarantee: isBoss,
    onHit: (entry, n) => {
      const key = entry.key as DropKey;
      switch (key) {
        case "herb":
          if (biasEffect?.channel === "herb") biasHit = true;
          // 草按界域长品:这一片的层级是哪个界,采到的就是哪个品的草(ISS-306)
          resources.grantHerbs(n, herbGradeOfMajor(tierMajor(tier)));
          harvestMaterials(tier, "herb", n);
          break;
        case "ore":
          if (biasEffect?.channel === "ore") biasHit = true;
          resources.addSmall("ore", n);
          harvestMaterials(tier, "ore", n);
          break;
        case "page":
          if (biasEffect?.channel === "page") biasHit = true;
          resources.addSmall("page", n);
          lines.push(`功法残页×${n}`);
          items += 1;
          break;
        case "equipment": {
          // 普通战不传品质下限:传了(哪怕是 0)就算「显式下限」,品质窗口(带外惩罚)整个失效,
          // 低阶副本会掉出带外高品 —— 恰是「低界掉落过高装备」的另一半。只有首领是剧情给的例外
          // (至少蓝品)。(engineParity 的 refBandFactor 已锁死「undefined → 带外惩罚」这条语义。)
          const inst = generateEquipment(
            tier,
            rng,
            isBoss ? { luck, minQualityRank: 1 } : { luck },
          );
          const acquired = acquireEquipment(inst);
          lines.push(acquired.line);
          // 被自动折算的那件,尘要报出来(见 DropSummary.dust)
          dust += acquired.dust;
          recycledDust += acquired.dust;
          recycledEquipment += acquired.recycled;
          equipment.push({
            name: equipmentTemplate(inst.templateId)?.name ?? "未知",
            quality: inst.quality,
            recycled: !acquired.bagged,
            inscription: inscriptionFor(inst)?.title,
          });
          items += 1;
          break;
        }
        case "pill": {
          if (biasEffect?.channel === "pill") biasHit = true;
          const pillId = randomDropPill(player.major);
          if (pillId) {
            acquirePill(pillId, 1);
            const def = PILLS.find((p) => p.id === pillId);
            lines.push(`丹药「${def?.name ?? ""}」`);
            items += 1;
          }
          break;
        }
        case "artifact": {
          const artId = randomDropArtifact(tier);
          if (artId) {
            const gained = acquireArtifact(artId);
            lines.push(gained.line);
            wudao += gained.wudao;
            if (gained.added) items += 1;
          }
          break;
        }
        default: {
          // 表里加了条目却忘了在这里发下去:编译期就拦下来(掉落"静默不发生"最难查)
          const unhandled: never = key;
          throw new Error(`未处理的掉落条目:${String(unhandled)}`);
        }
      }
    },
  });

  // 「所钟」应验了才写:文案与乘区同源(core/mortalBias 的 label),不是另一处手写
  if (biasHit && biasEffect) lines.push(`所钟 · ${biasEffect.label}`);
  return {
    lines,
    stone: stoneGained,
    exp,
    wudao,
    items,
    dust,
    equipment,
    recycledEquipment,
    recycledDust,
  };
}

/**
 * **一场胜战**的材料期望件数。
 *
 * 只算材料三渠道(灵草/玄铁/书页):它们有份数区间,期望是 `命中率 × 平均份数`,
 * 再乘「翻倍」触发率。装备与丹药走各自的稀有度叙事,不在这行里报。
 *
 * ⚠ 分母是**场**,不是趟。这个函数读的 `dropEntriesFor` 就是 `afterWin` 用的那张表,
 * 而 `afterWin` 每胜一场调一次。要报「整趟」的读数,乘上规模账的场次
 * (见 `core/explorationPlan` 与 `ui/exploreModeText`)—— 从前这里叫
 * `expectedMaterialsPerRun` 且被当整趟摆上界面,差了 126~1008 倍。
 */
export function expectedMaterialsPerBattle(input: {
  bias?: string;
  mods: Parameters<typeof modOf>[0];
  rewardMult: number;
  isBoss: boolean;
  luck: number;
}): number {
  const entries = dropEntriesFor(input);
  const doubled = 1 + clamp(modOf(input.mods, "doubleDropRate"), 0, 1);
  const meanCount = (c: unknown): number => {
    if (typeof c === "number") return c;
    if (Array.isArray(c) && c.length === 2) return (Number(c[0]) + Number(c[1])) / 2;
    return 1;
  };
  const chanceOf = (e: unknown, cap: number): number => {
    const obj = e as { chance?: number };
    return clamp(obj.chance ?? 0, 0, cap);
  };
  const materials =
    chanceOf(entries.herb, 1) * meanCount((entries.herb as { count?: unknown }).count) +
    chanceOf(entries.ore, 1) * meanCount((entries.ore as { count?: unknown }).count) +
    chanceOf(entries.page, 1) * meanCount((entries.page as { count?: unknown }).count);
  return Math.round(materials * doubled * 10) / 10;
}

/**
 * **一场胜战**出装备的期望间隔,单位是「场一件」—— 不是「趟一件」。
 *
 * 装备命中率有 90% 上限(不给必出神品的口子),按 `EQUIP_DROP_CHANCE × 模式倍率 ×
 * (1 + 掉落率词条)` 归一后取倒数;命中率为 0 时给 null(不写「无穷场」)。
 *
 * 一趟是一两百场(见 `core/explorationPlan`),故「约 3.2 场一件」与
 * 「整趟约 38 件」是同一件事的两种说法 —— 界面上报后者。
 */
export function expectedEquipmentBattlesPerPiece(input: {
  mods: Parameters<typeof modOf>[0];
  rewardMult: number;
  isBoss: boolean;
}): number | null {
  /*
   * 「双倍战利」在掉落表里是**多抽一次**（equipment 条目 `scalesWithAttempts`,
   * `afterWin` 传 `countMult: doubled`),故每场期望件数 = chance × (1 + p)。
   * 与 `expectedMaterialsPerBattle` 同一口径(那条翻的是份数,这条翻的是次数);
   * 漏掉这一项时,福缘 build 卡上的「约 N 场一件」会比实际高 8%~49%。
   *
   * `isBoss` 保留在签名里但**不参与**计算:首领战的装备是「每胜一场保底一件」,
   * 不是普通战的「约 N 场一件」口径。当前没有调用方传 true ——
   * `core/fuzz/lootRateFuzz.spec` 反向扫描守着,传 true 之前先实现首领口径。
   */
  const chance = clamp(
    EQUIP_DROP_CHANCE * input.rewardMult * (1 + modOf(input.mods, "dropRate")),
    0,
    0.9,
  );
  const perBattle = chance * (1 + clamp(modOf(input.mods, "doubleDropRate"), 0, 1));
  if (!(perBattle > 0)) return null;
  return Math.max(1, Math.round((1 / perBattle) * 10) / 10);
}

/**
 * **一场胜战**出丹药的期望间隔(场一枚) —— 与装备同一口径(只给场数,不给概率)。
 * 丹药命中率含所钟与模式倍率,首领战另 ×3;派发前的预览按普通战算,故 isBoss 传 false。
 */
export function expectedPillBattlesPerPiece(input: {
  bias?: string;
  rewardMult: number;
  isBoss: boolean;
}): number | null {
  const { bias, rewardMult, isBoss } = input;
  return battlesFromChance(
    PILL_DROP_CHANCE * rewardMult * (isBoss ? 3 : 1) * biasChanceMult(bias, "pill"),
  );
}

/**
 * 命中率 → 「约几场一次」。三个期望读数共用这一处换算:
 * 概率一律先钳到 [0, cap],为 0 时给 null(不编「无穷场」),下限 1(不到一场不可能)。
 */
function battlesFromChance(chance: number, cap = 1): number | null {
  const p = clamp(chance, 0, cap);
  if (!(p > 0)) return null;
  return Math.max(1, Math.round((1 / p) * 10) / 10);
}
