/**
 * 本世之界 —— 生成世界与玩家之间的服务层
 *
 * 生成器阶段已经证明「不同世界」在系统层成立(761 项测试:素材、生态、
 * 规则、路线骨架、事件节奏、四门独立验收、历史去重)。剩下的问题只有一句:
 *
 *   **玩家接触到生成世界之后,是否真的把它理解成「这一世不一样」。**
 *
 * 本模块是那条最小纵切的中段:持有本世世界、按需生成、转世时重置,
 * 并把生成结果翻译成玩家看得懂的东西 —— 世界身份、路线轮廓、地界列表。
 *
 * ## 刻意不做的事
 *
 * - **不接管历练**:实际战斗仍走 REGIONS,两者用 fromId 对应。
 *   先证明玩家能理解「这一世的世界」,再谈让它接管战斗数据。
 * - **不碰道果**:道果现在还不该出售一个尚未经过真实体验验证的东西。
 * - **不向玩家暴露算法**:骨架模板名(短促/匀进/长尾…)与事件密度数字
 *   都是内部概念,UI 只呈现视觉差异。
 */
import type { MortalWorld } from "./mortalWorldGen";
import { generateGatedMortal } from "./mortalGate";
import { generatePooledMortal } from "./mortalWorldFast";
import { activeLifeTrial, routeOrderOf, trialStageLimit } from "./lifeTrialService";
import { terrainOf, worldIdentity } from "./mortalIdentity";
import { REGIONS } from "@/data/regions";
import { useAdventureStore } from "@/stores/adventure";
import { biasEffectOf } from "./mortalBias";
import { MORTAL_WORLD_HISTORY_LIMIT } from "./mortalWorldShape";

/**
 * 生成门一次会试 200 个相邻种子，但固定起点仍有约 5% 的窗口整段过不了门。
 * 换三个互不重叠的起点再试，失败概率降到万分之一量级；只有整轮都失败
 * 才向玩家报「掷不出」，门本身不降级。
 */
const MORTAL_SEED_RANGE = 1_000_003;
const MORTAL_SEED_RETRY_STEP = 104_729;
const MORTAL_SEED_ATTEMPTS = 3;

function generateMortalWithRetry(
  history: MortalWorld[],
  recentBiases: readonly string[],
  stageLimit?: number,
): MortalWorld | null {
  const startedAt = Date.now();
  /*
   * 先走预计算池:平时一次换界只差「生成世界 + 四门历史相关判定」,
   * 池子被新颖度/偏向筛空时才退回逐候选实时审计。两条路径共用 `gatesOf`。
   */
  const pooled = generatePooledMortal(
    startedAt % MORTAL_SEED_RANGE,
    history,
    recentBiases,
    stageLimit,
  );
  if (pooled) return pooled.report.world;
  for (let attempt = 0; attempt < MORTAL_SEED_ATTEMPTS; attempt += 1) {
    const got = generateGatedMortal(
      (startedAt + attempt * MORTAL_SEED_RETRY_STEP) % MORTAL_SEED_RANGE,
      history,
      200,
      8,
      recentBiases,
      stageLimit,
    );
    if (got) return got.report.world;
  }
  return null;
}

/**
 * 生成门看到的完整历史:最近四世 + 当前世界。
 *
 * 旧实现只传当前一世,于是第三世只避开第二世,仍可能抽回第一世。
 * 同种子以当前世界为准,再按最近顺序截断;纯函数便于把「历史真的进了门」钉成用例。
 */
export function mortalGenerationHistory(
  past: readonly MortalWorld[],
  current: MortalWorld | null,
): MortalWorld[] {
  const bySeed = new Map<number, MortalWorld>();
  for (const world of past) {
    bySeed.delete(world.seed);
    bySeed.set(world.seed, world);
  }
  if (current) {
    bySeed.delete(current.seed);
    bySeed.set(current.seed, current);
  }
  return [...bySeed.values()].slice(-(MORTAL_WORLD_HISTORY_LIMIT + 1));
}

function historyOf(cur: MortalWorld | null): MortalWorld[] {
  return mortalGenerationHistory(useAdventureStore().mortalWorldHistory, cur);
}

/**
 * 只掷界,不落盘。
 *
 * 换界要先掷、再扣道果,扣款成功后才能把候选世界交给 store。
 * 若生成与提交揉在一起,扣款失败时世界已经先换了,账与世界就对不上。
 */
export function rollMortalWorld(): MortalWorld | null {
  const adventure = useAdventureStore();
  return generateMortalWithRetry(
    historyOf(adventure.mortalWorld),
    adventure.mortalBiasHistory,
    /*
     * 契约要的段数 —— 断径契让这一世只有三段(第 470 轮)。
     *
     * 传给**生成器**,而不是生成完之后截:层级表先压到这么多段,
     * 再照原流程挑地界/敌人/首领,所有「名实相符」的绑定天然自洽。
     * 事后截尾会把终点砍低(短而软),事后重摊层级会让敌人与首领停留在原层级
     * (实测差 7~11)—— 那正是第 461/462 轮修掉的形状。
     */
    trialStageLimit(activeLifeTrial()),
  );
}

/**
 * 取本世之界;没有就生成一个。
 *
 * 生成走四门验收,失败时返回 null —— 调用方须容忍「暂无世界」,
 * 不能假定一定拿得到
 */
export function ensureMortalWorld(): MortalWorld | null {
  const adventure = useAdventureStore();
  if (adventure.mortalWorld) return adventure.mortalWorld;
  const world = rollMortalWorld();
  if (!world) return null;
  adventure.setMortalWorld(world);
  return world;
}

/** 换一个本世之界(转世时调用) */
export function rerollMortalWorld(): MortalWorld | null {
  const adventure = useAdventureStore();
  const world = rollMortalWorld();
  // 掷界失败是「什么都没发生」,不是「把旧世界也清掉」。
  if (!world) return null;
  adventure.setMortalWorld(world);
  return world;
}

// ============ 本世路线的可达性 ============

/**
 * 本世路线决定本世可达性 —— 这是本轮的核心原则。
 *
 * 关键:按 **route index** 开放,不按 tier。生成器允许
 * `3 → 9 → 7 → 14 → 11` 这类回落,若按层级判定,
 * 第 7 段会因为「层级比前一段低」而被旧式逻辑判为早该开放,
 * 直接与路线顺序矛盾。层级是路线的**特征**,不是解锁顺序。
 */
export function canEnterNode(nodeId: string): boolean {
  const adventure = useAdventureStore();
  const w = adventure.mortalWorld;
  if (!w) return false;
  const i = w.chain.findIndex((p) => p.nodeId === nodeId);
  if (i < 0) return false;
  /*
   * 首段天然可进入;后段只认从首段起一段不缺的连续前缀。
   * 不能只看「前一段 id 在不在表里」—— 手改档或异常写入一条第三段记录时,
   * 第四段会因此被误开。阶段提示已按前缀计算,准入必须共用同一条规则。
   */
  /*
   * 顺序取 `routeOrderOf` —— 逆行契让这一世倒着走（第 474 轮）。
   *
   * 前缀规则本身不变（仍是「从起点起一段不缺的连续前缀」），
   * 变的只是「起点」在路线的哪一头：倒序之后，起点是原来的末段。
   * 这样两件事仍然同源，不必给倒序再写一套准入。
   */
  const order = routeOrderOf(w.chain.map((p) => p.nodeId));
  const posInOrder = order.indexOf(nodeId);
  if (posInOrder < 0) return false;
  return posInOrder <= clearedPrefixLength(order, adventure.mortalCleared);
}

/** 本世某节点是否已通 */
export function isNodeCleared(nodeId: string): boolean {
  return useAdventureStore().mortalCleared.includes(nodeId);
}

export type MortalStageStatus =
  | { state: "cleared" }
  | { state: "current" }
  | { state: "blocked"; waitsFor: string | null };

/** 已通到第几段:只数从首段起连续的节点,返回首个未通段的下标 */
function clearedPrefixLength(nodeIds: readonly string[], clearedIds: readonly string[]): number {
  const cleared = new Set(clearedIds);
  let current = 0;
  while (current < nodeIds.length && cleared.has(nodeIds[current]!)) current += 1;
  return current;
}

/**
 * 路线列表的阶段提示。
 *
 * 一段路只有三种状态:已通、眼下可去、尚在前方。让每张锁定卡都复读
 * 「眼下该往某处」会把同一个行动指引铺满整页;只有紧挨着当前段的那一段
 * 需要点名前置,更后面的只需说明还没轮到。乱序记录仍按连续前缀计算,
 * 不让手改档里的一条后段 id 冒充已通。
 */
export function mortalStageStatuses(
  nodeIds: readonly string[],
  clearedIds: readonly string[],
  /** 本世行走序；缺省取 `routeOrderOf`。纯函数测试可传原序以避开 Pinia。 */
  orderInput: readonly string[] = routeOrderOf(nodeIds),
): MortalStageStatus[] {
  /*
   * 顺序与准入同用 `routeOrderOf`（逆行契让本世倒着走）：阶段提示、
   * 准入前缀与推进必须认同一个顺序，否则「可进入末段」而 statuses 报首段。
   * 返回值仍按原 chain 下标对齐，视图逐节点贴状态。
   */
  const order = orderInput;
  const current = clearedPrefixLength(order, clearedIds);
  return nodeIds.map((id) => {
    const i = order.indexOf(id);
    if (i < 0) return { state: "blocked", waitsFor: null as string | null };
    if (i < current) return { state: "cleared" };
    if (i === current) return { state: "current" };
    return {
      state: "blocked",
      waitsFor: i === current + 1 ? (order[current] ?? null) : null,
    };
  });
}

export interface RegionVisibilityRow {
  id: string;
  unlocked: boolean;
  canEnter: boolean;
}

/**
 * 历练列表的可见范围。
 *
 * 旧算法只截到第一处「未发现且进不去」的行,再留一行作悬念。它默认
 * 旧解锁链按地界表顺序推进,但本世路线可以跳到表尾:于是行旅条明明说
 * 「眼下可往古战场遗迹」,下方历练列表却只剩青云山麓与落霞谷。
 *
 * 钉子只负责「始终可见」,不扩张整张表:已发现或可行动的行照旧铺到
 * 第一处未知锁,路线当前段与首个可行动段即使排在截断之后也要保留。
 */
export function visibleRegionRows<T extends RegionVisibilityRow>(
  rows: readonly T[],
  pinnedIds: readonly string[] = [],
): T[] {
  const firstLocked = rows.findIndex((row) => !row.unlocked && !row.canEnter);
  if (firstLocked < 0) return [...rows];
  const pinned = new Set(pinnedIds);
  return rows.filter((row, index) => index <= firstLocked || pinned.has(row.id));
}

/**
 * 一处地界当下能否进入 —— **准入判定的唯一出口**。
 *
 * 规则:本世路线只**追加**可达性,从不**收回**旧解锁链已给出的权限。
 * 所以首段无需旧链即可进(追加),路线中段若旧链早已解锁也不上锁(不收回)。
 *
 * 这条规则是被实测逼出来的。此前路线内「只认段序、旧链不得绕过」,
 * 后果有二:
 *
 * 1. 新号旧链只开一处,而路线首段往往排在地界表靠后的位置、
 *    被历练页按旧链截断挡在可见范围外 —— 实测出现**整页 0 个出发按钮**,
 *    历练完全无法开始。
 * 2. 拦截理由指向路线前一段,而前一段可能也被拦,于是玩家读到
 *    「进甲要先通乙、进乙要先通丙」的一串推诿(玩家原话)。
 *
 * 「堵在守卫层」那条旧结论默认玩家总能走到路线首段,
 * 但历练页的可见性一直是旧链算的,两套判据从没对齐过。
 * 代价是老存档可以绕开路线顺序 —— 相比走不动的死锁,这个代价可以接受。
 * 路线顺序对旧链为空的新号仍然完全生效,那才是它该起作用的地方。
 */
export function canEnterRegion(regionId: string): boolean {
  const adventure = useAdventureStore();
  const node = adventure.mortalWorld?.chain.find((p) => p.fromId === regionId);
  if (node && canEnterNode(node.nodeId)) return true;
  return adventure.unlocked.includes(regionId);
}

/**
 * 进不去的原因 —— 可进入时返回 null。
 *
 * 指向**眼下就能去的那一段**,而不是这处地界在路线上的前一段:
 * 前者可以立刻行动,后者常常自己也被拦着,连起来就是那串
 * 「进甲要先通乙、进乙要先通丙」的推诿。
 *
 * 路线外的地界返回 null,由界面沿用旧链话术「需先击败某某之主」
 */
export function entryBlockReason(regionId: string): string | null {
  if (canEnterRegion(regionId)) return null;
  const w = useAdventureStore().mortalWorld;
  if (!w || !w.chain.some((p) => p.fromId === regionId)) return null;
  const next = w.chain.find((p) => canEnterNode(p.nodeId) && !isNodeCleared(p.nodeId));
  return next ? `本世路线尚未行至此处,眼下该往「${next.name}」。` : null;
}

/**
 * 通关某处地界后推进本世路线。
 *
 * 由 exploration.clearRegionAndUnlockNext 调用(在线/离线共用)。
 * 一条路线内区域不重复,故 fromId 可唯一定位节点
 */
export function advanceRoute(regionId: string): string | null {
  const adventure = useAdventureStore();
  const w = adventure.mortalWorld;
  if (!w) return null;
  const node = w.chain.find((p) => p.fromId === regionId);
  if (!node) return null;
  if (!adventure.markNodeCleared(node.nodeId)) return null;
  // 下一段按本世行走顺序取（逆行契是 chain[i-1]）
  const order = routeOrderOf(w.chain);
  const i = order.findIndex((p) => p.nodeId === node.nodeId);
  const next = order[i + 1];
  return next ? next.name : null;
}

// ============ 本世内容:节点是唯一事实来源 ============

/**
 * 一处地界这一世的实际内容。
 *
 * **REGIONS 从此降为静态素材库**,不再是第二个事实来源 ——
 * 敌群、首领、事件标签一律取自本世路线节点。否则会退回
 * 「世界节点一套、REGIONS 一套」的两套模型。
 *
 * 无本世之界时(生成失败或极老存档)才退回 REGIONS,
 * 这是兼容路径,不是并行路径
 */
export interface PlaceContent {
  enemies: readonly string[];
  boss: string;
  eventTags: readonly string[];
  /** true 表示走的是老存档兼容路径 */
  fromLegacy: boolean;
}

/**
 * 取某处地界这一世的内容。
 *
 * 关键约束:**只有在本世路线内的区域才能拿到世界内容**。
 * 路线之外的区域即使 REGIONS 里有数据,也不该越权取用 ——
 * 那等于绕过世界边界(见 core/overviewNecessity.ts)
 */
export function placeContent(regionId: string): PlaceContent {
  const w = useAdventureStore().mortalWorld;
  const node = w?.chain.find((p) => p.fromId === regionId);
  if (node) {
    return { enemies: node.enemies, boss: node.boss, eventTags: node.eventTags, fromLegacy: false };
  }
  const r = REGIONS.find((x) => x.id === regionId);
  return {
    enemies: r?.enemies ?? [],
    boss: r?.boss ?? "",
    eventTags: r?.eventTags ?? [],
    fromLegacy: true,
  };
}

// ============ 翻译成玩家看得懂的东西 ============

/**
 * 一段地界在界面上的呈现。
 *
 * 坐标是给 SVG 用的:x 按累积路程分布,**y 绑定实际层级** ——
 * 这样「3 → 9 → 5 → 12 → 11 → 17」会真的画成上下起伏,
 * 而不是被 abs(跨度) 压成一条「忽远忽近」的直线
 */
export interface PlaceView {
  /** 路线节点 id —— 可达性的凭据 */
  nodeId: string;
  /** 对应的真实区域 id —— 战斗数据仍取自它 */
  regionId: string;
  name: string;
  /** 地貌轴,玩家可见的分类 */
  terrain: string;
  /** SVG 横坐标(0~VIEW_W) */
  x: number;
  /** SVG 纵坐标:层级越高越靠上 */
  y: number;
  /** 节点半径,按**世界内相对**事件密度归一化 —— 平稳节奏也仍有层级 */
  r: number;
  /** 事件多寡:1~5,列表里用点数表达 */
  eventLevel: number;
  /** 首领名 */
  bossName: string;
}

/** 路线图的 viewBox 尺寸 */
export const VIEW_W = 300;
export const VIEW_H = 64;

/** 当前这一世的资源偏向(没立世 / 老存档里没有就是 undefined) */
export function currentWorldBias(): string | undefined {
  return useAdventureStore().mortalWorld?.bias;
}

export interface WorldView {
  /** 世界身份,玩家第一眼看到的那句话 */
  title: string;
  summary: string;
  /** 贯穿本世的规则(玩家可见) */
  ruleText: string;
  /** 资源偏向这一句的兑现方式 —— 与 afterWin 里那个乘区同源 */
  biasText: string;
  /** 本世几段地界(路线长度)—— 玩家一眼看得出「这一世有多长」 */
  stages: number;
  /** 层级跨度的一句话:「层级 3–9」/「层级 5」 —— 值全相同时不写成 5–5 */
  tierText: string;
  places: PlaceView[];
}

export interface WorldHistoryRow {
  seed: number;
  title: string;
  summary: string;
  stages: number;
  tierText: string;
  ruleText: string;
  biasText: string;
}

function regionName(id: string): string {
  return REGIONS.find((r) => r.id === id)?.name ?? id;
}

/**
 * 把生成结果翻译成界面数据。
 *
 * 注意这里**不输出**骨架模板名与事件密度数字 ——
 * 玩家没必要知道这一世走的是「长尾」还是「前缓后陡」,
 * 只需要看出路线长得不一样
 */
export function worldView(w: MortalWorld, bossNameOf: (id: string) => string): WorldView {
  const id = worldIdentity(w);
  const tiers = w.chain.map((p) => p.tier);
  const lo = Math.min(...tiers);
  const hi = Math.max(...tiers);
  const range = Math.max(1, hi - lo);

  // 横坐标按累积路程:跨度大的一段占更宽的横向距离。
  // 同层或窄跨段也必须留出最小横距 —— 否则两枚节点连同外圈会叠在一起,
  // 玩家看不出这一世其实有两段路;较大跨度仍按比例拉开。
  const spans = w.chain.map((p, i) =>
    i === 0 ? 0 : Math.max(2, Math.abs(p.tier - w.chain[i - 1]!.tier)),
  );
  const total = spans.reduce((a, b) => a + b, 0) || 1;
  let acc = 0;
  const xs = spans.map((sp) => {
    acc += sp;
    return acc / total;
  });

  // 节点半径按**世界内相对**密度:平稳节奏(密度全等)也给一个居中的统一尺寸,
  // 而不是让绝对值决定 —— 否则「点大处事多」在平稳世界里完全失效
  const dens = w.chain.map((p) => p.eventTags.length);
  const dlo = Math.min(...dens);
  const dhi = Math.max(...dens);
  const drange = dhi - dlo;

  const pad = 12;
  const places: PlaceView[] = w.chain.map((p, i) => {
    const rel = drange === 0 ? 0.5 : (dens[i]! - dlo) / drange;
    return {
      nodeId: p.nodeId,
      regionId: p.fromId,
      name: regionName(p.fromId),
      terrain: terrainOf(p.fromId),
      x: pad + xs[i]! * (VIEW_W - pad * 2),
      // 层级越高越靠上
      y: VIEW_H - pad - ((p.tier - lo) / range) * (VIEW_H - pad * 2),
      r: 3 + rel * 3.5,
      eventLevel: Math.max(1, Math.min(5, p.eventTags.length)),
      bossName: bossNameOf(p.boss),
    };
  });
  return {
    title: id.name,
    summary: id.summary,
    ruleText: w.ruleName,
    biasText: biasEffectOf(w.bias)?.label ?? "",
    stages: w.chain.length,
    tierText: lo === hi ? `层级 ${lo}` : `层级 ${lo}–${hi}`,
    places,
  };
}

/**
 * 前尘山河只负责把最近几世翻到最前，字段仍全部走 `worldView`。
 * 这样历史世界与当前世界共用同一套身份、段数、层级与所钟口径。
 */
export function worldHistoryRows(
  worlds: readonly MortalWorld[],
  bossNameOf: (id: string) => string,
): WorldHistoryRow[] {
  return [...worlds].reverse().map((w) => {
    const past = worldView(w, bossNameOf);
    return {
      seed: w.seed,
      title: past.title,
      summary: past.summary,
      stages: past.stages,
      tierText: past.tierText,
      ruleText: past.ruleText,
      biasText: past.biasText,
    };
  });
}
