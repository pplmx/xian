/**
 * Phase 28 前期玩法服务 —— 悟道顿悟/突破准备/闭关/历练路线/连胜/洞府巡游/灵兽陪行
 */
import { usePlayerStore } from "@/stores/player";
import { routeCultGain } from "@/stores/apexCultivation";
import { useGameStore } from "@/stores/game";
import { useCultivationStore } from "@/stores/cultivation";
import { useResourcesStore } from "@/stores/resources";
import { useAdventureStore } from "@/stores/adventure";
import { usePacingTelemetry } from "@/stores/pacingTelemetry";
import type { EnlightenmentEvent, EnlightenmentOption, CaveEvent, GNum } from "@/types";
import {
  ENLIGHTENMENT_OPTIONS,
  CAVE_EVENT_POOL,
  WIN_STREAK_REWARDS,
  BREAKTHROUGH_PREP_OPTIONS,
  earlyEventDecay,
} from "@/data/earlyGame";
import { gn, toNum } from "@/utils/gnum";
import { formatNum } from "@/utils/format";
import { todayLocalNum } from "@/utils/time";
import { caveOptionEffectText, enlightenmentEffectText } from "@/ui/earlyGameText";
/*
 * 浮层是否占着屏幕 —— 直接读 ui/modalStack 的 hasOpenModal,不另立一份 flag。
 * 那套栈已经是「最上面那一层」的唯一出处(BaseModal 压栈/出栈,Esc 与安卓返回键
 * 两个消费者),再维护一个「界面忙不忙」就是两本账,迟早对不上。
 *
 * 方向也是干净的:core/earlyGameService → ui/modalStack,而 modalStack 不认识任何
 * 具体弹窗、也不 import store(它是纯数组 + 读写函数),不会形成环。
 */
import { hasOpenModal } from "@/ui/modalStack";
import { gameNow } from "./enginePause";
import { notify } from "./notify";

function telemetry(): ReturnType<typeof usePacingTelemetry> {
  return usePacingTelemetry();
}

let enlightenmentEvent: EnlightenmentEvent | null = null;
let caveEvent: CaveEvent | null = null;

/** 获取当前悟道顿悟事件(60秒窗口) */
export function getCurrentEnlightenment(): EnlightenmentEvent | null {
  if (!enlightenmentEvent) return null;
  // gameNow() freezes at pause start so the 60s window cannot vanish
  // while the heart is stopped (shiftEarlyGameWindows slides expiresAt on resume).
  if (gameNow() > enlightenmentEvent.expiresAt) {
    enlightenmentEvent = null;
    return null;
  }
  return enlightenmentEvent;
}

/**
 * 触发悟道顿悟(修炼时低概率,每5分钟最多触发1次)
 *
 * 冷却存在 player store(随档):顿悟给悟道点,闸门若挂模块,
 * 刷新一次页面就等于把 5 分钟冷却清掉 —— 那是「重开页面刷顿悟」。
 */
/**
 * 顿悟还要等多久（毫秒）—— **0 表示此刻已可触发**（第 412 轮）。
 *
 * ## 为什么值得露出来
 *
 * `enlightenmentAt` 是频次闸：`Date.now() - enlightenmentAt < 300000` 时这一拍不掷。
 * 实测这个数在界面上出现 **0 次** —— 玩家只知道「顿悟是随机的」，
 * 不知道「现在能不能碰上」。
 *
 * 而这两件事的体感完全不同：
 *
 * ```text
 *   冷却中     等下去有意义，但还要等
 *   冷却已过   每一拍都在掷（8% × 境界存在感）
 * ```
 *
 * 前一种等下去就有，后一种要一直等 —— 而它们在界面上长得一模一样。
 * 这与第 410 轮的共同事件、第 411 轮的寿元构成是同一个形状：
 * **内部有数、结算在用、界面不显示**。
 *
 * 返回**剩余毫秒**，不多说「还差几拍」—— 心跳节奏是私事，玩家读的是时间。
 */
export function enlightenmentCooldownMs(at: number = Date.now()): number {
  const player = usePlayerStore();
  const left = player.enlightenmentAt + 300000 - at;
  return left > 0 ? left : 0;
}

/**
 * 这一拍**能不能**掷顿悟 —— 冷却 / 界面忙 / 已到退出境界，三件事都在这里。
 *
 * 抽出来是因为顿悟现在有**两个入口**（战斗胜利、闭关出关），而"什么时候不许出"
 * 对两个入口是同一套。两个入口各写一遍闸门，迟早一处漏掉冷却 ——
 * 而漏掉的那个方向正好是"能刷"。见 `retreatEnlightenment.spec` 的「连着两次闭关」。
 */
function enlightenmentGateOpen(): boolean {
  /*
   * 界面正忙时这一拍不触发 —— 顿悟的弹窗挂在全局图层,而 BaseModal 没有互斥。
   * 玩家若正开着兵解往生(三程契约)或突破结果,机缘卷会直接叠上去:
   * 那一签的倒计时在跑,玩家又不敢扔下手上的事。
   *
   * 注意这里**不消费冷却、不清窗口**:心跳每拍都会再来问,玩家合上手上那扇,
   * 下一次自然就触发了。若忙时直接 return 且算作已尝试,惊喜就真被吞掉了。
   */
  if (hasOpenModal()) return false;
  const player = usePlayerStore();
  if (Date.now() - player.enlightenmentAt < 300000) return false; // 5分钟冷却
  // EARLY_EVENT_DECAY:顿悟是"前期玩法",境界越高存在感越低,真仙后完全退出
  return earlyEventDecay("enlightenment", player.major) > 0;
}

/** 把顿悟**发**出去（弹窗 + 记时 + 埋点）。调用方负责先过闸门与掷点。 */
function openEnlightenment(): void {
  const player = usePlayerStore();
  const now = Date.now();

  // 随机选3个不同类型的选项
  const pool = [...ENLIGHTENMENT_OPTIONS];
  const options: EnlightenmentOption[] = [];
  const usedTypes = new Set<string>();

  while (options.length < 3 && pool.length > 0) {
    const idx = Math.floor(Math.random() * pool.length);
    const opt = pool[idx]!;
    if (!usedTypes.has(opt.type)) {
      options.push(opt);
      usedTypes.add(opt.type);
    }
    pool.splice(idx, 1);
  }

  enlightenmentEvent = {
    id: `enlighten_${now}`,
    options,
    triggeredAt: now,
    expiresAt: now + 60000, // 60秒窗口
  };
  player.setEnlightenmentAt(now);
  telemetry().record("enlightenment", "modal", "悟道顿悟浮现");
}

/**
 * 战斗胜利之后的顿悟 —— 每场 8%（×境界存在感）。
 *
 * 从前的 `mayTriggerEnlightenment` 本体:闸门 + 掷点 + 发放三段揉在一起。
 * 现在闸门与发放各自独立，两个入口共用，只有**概率**各处不同。
 */
export function mayTriggerEnlightenment(): void {
  if (!enlightenmentGateOpen()) return;
  const presence = earlyEventDecay("enlightenment", usePlayerStore().major);
  if (Math.random() > 0.08 * presence) return; // 8% × 当前境界存在感
  openEnlightenment();
}

/**
 * 闭关一次中顿悟的概率 —— 与战斗那 8% **分开**的一份。
 *
 * ## 为什么必须分开
 *
 * 两个入口的"一次"不是同一个东西:
 *
 * ```text
 *   战斗一次   每 12 秒一次遭遇，约 15 秒 —— 5 分钟里约 20 次机会
 *   闭关一次   整整 5 分钟，只有 1 次机会
 * ```
 *
 * 同一个 8% 在两边含义差 20 倍。若沿用战斗那个数，闭关会成为最差的顿悟来源，
 * 而"闭关静修最该有所悟"这件事就只剩一句设定。
 *
 * 取 35%:一次闭关三分之一不到的概率有个交代，也让「要不要现在闭关」
 * 变成一个可以考虑的决定 —— 而不是"反正随时闭都一样"。
 */
export const RETREAT_ENLIGHTEN_CHANCE = 0.35;

/**
 * 某境界下一次闭关出顿悟的概率（已乘境界存在感）。
 *
 * 复用 `EARLY_EVENT_DECAY` —— 与战斗那条同一张表。真仙之后 `presence` 为 0，
 * 于是终局玩家不会被每 5 分钟弹一次窗。
 */
export function retreatEnlightenChance(major: number): number {
  if (!Number.isFinite(major) || major < 0) return 0;
  return RETREAT_ENLIGHTEN_CHANCE * earlyEventDecay("enlightenment", major);
}

/**
 * 闭关**出关时**掷一次 —— 闭完了才可能有所悟，闭到一半不该被打断。
 *
 * 返回是否真的发出了（判据与 UI 都读它，不必再去问模块态）。
 */
export function mayTriggerRetreatEnlightenment(major: number): boolean {
  if (!enlightenmentGateOpen()) return false;
  if (Math.random() > retreatEnlightenChance(major)) return false;
  openEnlightenment();
  return true;
}

/** 选择悟道顿悟选项 */
export function chooseEnlightenment(optionIndex: number): void {
  if (!enlightenmentEvent || optionIndex >= enlightenmentEvent.options.length) return;
  const opt = enlightenmentEvent.options[optionIndex]!;
  const cult = useCultivationStore();
  const now = Date.now();

  // 即时奖励(如灵机一动直接给悟道点)或挂 buff;buff 未注册时 addBuff 会静默……
  // 但那不再是"选项该有的样子"——守卫在这里兜住,让漏注册显式为错误而不是静默空转
  if (opt.reward) {
    useResourcesStore().addSmall("wudao", opt.reward.value);
    // 数字现取自 reward,不复述文案(文案只剩风味,见 data/earlyGame 头注释)
    notify(`${opt.label},悟道点 +${opt.reward.value}`, "success");
  } else if (opt.buffId) {
    cult.addBuff(opt.buffId, now);
    // 回执的数值行同样现算(buff → mods + durationSec),不印手抄串
    notify(`顿悟「${opt.label}」:${enlightenmentEffectText(opt)}`, "success");
  }

  telemetry().record("enlightenment_choose", "modal", `悟道:${opt.label}`);
  enlightenmentEvent = null;
}

/**
 * 玩家忽略本次顿悟:清掉模块级事件,否则 1s 轮询的 getCurrentEnlightenment
 * 会把它原封不动弹回来,「忽略」等于没按
 */
export function dismissEnlightenment(): void {
  if (enlightenmentEvent) telemetry().record("enlightenment_ignore", "modal", "悟道顿悟忽略");
  enlightenmentEvent = null;
}

/**
 * 开始闭关(5分钟,修炼+150%,禁止历练)。
 *
 * 真相源是持久化的 retreat buff 本身(时长由 buffs.ts 的 durationSec=300 承载):
 * 模块计时器刷新即失,改成 buff 后闭关状态与剩余秒数在重载/离线后依旧可信。
 * 历练途中不可闭关 —— 与 startExploration 的闭关禁令互斥,避免 +150% 叠加在历练上
 */
export function startRetreat(): boolean {
  if (isRetreating()) return false; // 已在闭关(幂等,不刷新时长)

  const adventure = useAdventureStore();
  if (adventure.session) {
    notify("你正在历练途中,先了结眼下这一程", "warn");
    return false;
  }

  const cult = useCultivationStore();
  cult.addBuff("retreat", Date.now());
  telemetry().record("retreat", "modal", "开始闭关");
  return true;
}

/** 当前是否在闭关中(以 buff 为真相源,过期即假,与 prune 时机无关) */
export function isRetreating(): boolean {
  return getRetreatRemainingSec() > 0;
}

/** 闭关剩余秒数(已过期或未闭关为 0) */
export function getRetreatRemainingSec(at: number = gameNow()): number {
  const inst = useCultivationStore().buffs.find((b) => b.defId === "retreat");
  if (!inst) return 0;
  return Math.max(0, Math.ceil((inst.endsAt - at) / 1000));
}

/** 突破准备(静坐/服丹)——数值与药价全部取自 BREAKTHROUGH_PREP_OPTIONS,逻辑不持有第二份魔法数 */
export function prepareBreakthrough(optionId: string): boolean {
  // 幂等(与 startRetreat 同款):已有在途/就绪的准备时再来一次,只该是误触/
  // 连点 —— 聚气丹要花灵石,连点两下若双双放行,灵石扣两次、加成却只认一份。
  // 界面本就用 v-if 在 坐/就绪 时藏掉按钮,这一层兜底是给重入/连点留的硬闸。
  if (usePlayerStore().breakthroughPrep) return false;
  const opt = BREAKTHROUGH_PREP_OPTIONS.find((o) => o.id === optionId);
  if (!opt || opt.bonusRate <= 0) return false; // direct/未知项 = 不是准备动作,不产生加成

  const resources = useResourcesStore();
  if (opt.cost?.stone) {
    if (!resources.hasStone(gn(opt.cost.stone))) return false;
    resources.spendStone(gn(opt.cost.stone));
  }
  // duration 单位为秒(meditate=180);=0 表示支付即了就绪(聚气丹)
  usePlayerStore().setBreakthroughPrep({
    bonus: opt.bonusRate,
    readyAt: Date.now() + Math.max(0, opt.duration) * 1000,
    kind: opt.id === "pill" ? "pill" : "meditate",
  });
  telemetry().record("breakthrough_prep", "modal", `突破准备:${opt.label}`);
  return true;
}

/**
 * 聚气丹的灵石短差(付不起置灰 + 列差多少)。
 * 药价只取自 BREAKTHROUGH_PREP_OPTIONS(无第二份魔法数)——
 * 与 buildingService 的「尚差 X 石」同一纪律,按钮直显,不让玩家点下去才被弹 toast。
 * 够付/多付一律回 0:不该在够付时还报缺。
 */
export function pillPrepShortfall(stone: GNum): number {
  const pill = BREAKTHROUGH_PREP_OPTIONS.find((o) => o.id === "pill")!;
  const cost = pill.cost?.stone ?? 0;
  return Math.max(0, cost - toNum(stone));
}

/** 存进档的准备态:加成、就绪时刻、来源(见 player store 的注释) */
export interface BreakthroughPrepState {
  bonus: number;
  readyAt: number;
  kind: "meditate" | "pill";
}

export interface BreakthroughPrepView {
  /** 是否正在静坐调息(3 分钟未完) */
  sitting: boolean;
  /** 调息剩余秒数 */
  remainingSec: number;
  /** 加成是否已就绪可用(静坐 3 分钟完成 / 聚气丹支付即了) */
  ready: boolean;
  /** 就绪加成:静坐 0.08 / 聚气丹 0.05 */
  bonus: number;
  kind: "meditate" | "pill" | null;
}

/**
 * 突破准备当前状态(只读,不消费)。
 * 语义:静坐调息要坐满 3 分钟才转「就绪」;聚气丹支付即了就绪;
 * 两者都是一次性加成,突破时经 consumeBreakthroughPrep 取走后即空。
 *
 * 状态存在 player store(随档持久化):聚气丹是要花 80 灵石的,
 * 刷新一次就没了等于吞资源;顿悟/巡游那种免费提示才适合模块态。
 */
export function breakthroughPrepState(): BreakthroughPrepView {
  // 读一次心跳:倒计时与"坐满转就绪"要随时间被重新计算(见 divination 同款处理)
  void useGameStore().totalPlaySec;
  const state = usePlayerStore().breakthroughPrep;
  if (!state) return { sitting: false, remainingSec: 0, ready: false, bonus: 0, kind: null };
  const remainSec = Math.ceil((state.readyAt - gameNow()) / 1000);
  if (remainSec > 0) {
    return { sitting: true, remainingSec: remainSec, ready: false, bonus: 0, kind: state.kind };
  }
  return { sitting: false, remainingSec: 0, ready: true, bonus: state.bonus, kind: state.kind };
}

/** 取走就绪的突破准备加成(一次性;未就绪返回 0 且不动状态) */
export function consumeBreakthroughPrep(): number {
  const s = breakthroughPrepState();
  if (!s.ready) return 0;
  usePlayerStore().setBreakthroughPrep(null);
  return s.bonus;
}

/** 一次跨档发出的连胜赏格(逐场与整批判定共用这一份形状) */
export interface StreakBatchReward {
  streak: number;
  stone: number;
  wudao: number;
}

/** 记录连胜;跨档时返回这一场发出的赏格,供历练会话同账累计。 */
export function recordWin(): StreakBatchReward | null {
  const player = usePlayerStore();
  player.incrementWinStreak();

  // 检查是否触发连胜奖励
  const streak = player.winStreak;
  const reward = WIN_STREAK_REWARDS.find((r) => r.streak === streak);
  if (reward) {
    const resources = useResourcesStore();
    resources.addStone(gn(reward.stone));
    resources.addSmall("wudao", reward.wudao);
    telemetry().record("win_streak", "notify", `连胜 ${streak} 场奖励`);
    // 奖励必须报数:同一场战斗里镇压、雪耻都有 toast,唯独 3/5/10 档的赏赐
    // 一直静默入袋 —— 白拿的灵石与悟道,账上要有声音(全库审计抓出的真缺口)
    notify(`连胜 ${streak} 场,赏灵石 ${reward.stone} · 悟道点 ${reward.wudao}`, "rare");
    return { ...reward };
  }
  return null;
}

/** 记录失败(重置连胜) */
export function recordLoss(): void {
  const player = usePlayerStore();
  const streak = player.winStreak;
  player.resetWinStreak();
  // 贺有赏、断有音:连胜被掐断的那一下要出声(别让玩家某天回过神才发现 3 连胜没了)
  if (streak > 0) notify(`连胜 ${streak} 场就此而止,前功须从头再积`, "warn");
}

/** 归来卷轴里一条赏格的写法(与在线 recordWin 的 toast 同一套数,不另抄一份) */
export function streakRewardText(streak: number, stone: number, wudao: number): string {
  const parts = [`连胜 ${streak} 场`];
  if (stone > 0) parts.push(`灵石 +${formatNum(stone)}`);
  if (wudao > 0) parts.push(`悟道点 +${formatNum(wudao)}`);
  return parts.join(" · ");
}

/**
 * 整批胜负的连胜结算(离线整段结算用)。
 *
 * 在线是逐场 `recordWin` / `recordLoss`:赢一场 +1、跨过 3/5/10 档即发赏格,
 * 输一场归零。离线按期望值整段结算,没有「第几场」,但赢了几场、输了几场是确定的:
 *
 * - 先按**在线能发生的那种顺序**把胜场接上(`wins` 场连续胜利),跨过哪几档就发哪几档;
 * - 再按败场收尾(`losses > 0` 即归零)—— 在线一败即中止这趟历练,不可能在败后再赢。
 *
 * 不发 toast:离线归来自有卷轴,一次结算弹几条只会盖住别的交代。
 * 赏格的实发数额与文案交给调用方(`streakRewardText`),这里只报「发了哪几档」。
 */
export function recordWinStreakBatch(wins: number, losses: number): StreakBatchReward[] {
  const player = usePlayerStore();
  const resources = useResourcesStore();
  const count = Math.max(0, Math.floor(wins));
  const start = Math.max(0, Math.floor(player.winStreak));
  const end = start + count;
  const granted: StreakBatchReward[] = [];
  // 只发「这一批跨过去」的档;已被上一批发过的(门槛 ≤ start)不再重发
  for (const reward of WIN_STREAK_REWARDS) {
    if (reward.streak <= start || reward.streak > end) continue;
    resources.addStone(gn(reward.stone));
    resources.addSmall("wudao", reward.wudao);
    granted.push({ ...reward });
  }
  player.winStreak = Math.max(0, Math.floor(losses)) > 0 ? 0 : end;
  return granted;
}

/** 触发洞府巡游(每日一次) */
export function mayTriggerCaveEvent(): CaveEvent | null {
  if (caveEvent) return caveEvent; // 已有未处理事件
  // 界面正忙时不开新的一扇(同 mayTriggerEnlightenment 的理由)。
  // 已存在的事件照旧返回 —— 那是「有件旧事还没处理」,不是新惊喜。
  if (hasOpenModal()) return null;

  const player = usePlayerStore();
  const today = todayLocalNum();
  if (player.lastCaveEventDay === today) return null; // 今日已触发

  // EARLY_EVENT_DECAY:巡游是"前期活跃",元婴后让位给更重要的系统(存在感归零完全退出)。
  // 掷签失败即视为今日让位,否则 30s 轮询会把"今日未出"变成反复重掷,存在感被稀释
  const presence = earlyEventDecay("cavePatrol", player.major);
  if (presence <= 0) return null;
  if (Math.random() > presence) {
    player.markCaveEventToday(today);
    return null;
  }

  // 随机选择一个区域
  const locations = Object.keys(CAVE_EVENT_POOL) as Array<keyof typeof CAVE_EVENT_POOL>;
  const location = locations[Math.floor(Math.random() * locations.length)]!;
  const pool = CAVE_EVENT_POOL[location];
  if (!pool || pool.length === 0) return null;

  const event = pool[Math.floor(Math.random() * pool.length)]!;
  const now = Date.now();

  caveEvent = {
    ...event,
    location,
    triggeredAt: now,
    expiresAt: now + 120000, // 2分钟窗口
  };
  // 成功触发即视为今日已出 —— 必须在这里就把 today 盖掉。
  // 否则玩家把 2 分钟窗晾着不选不关,事件到点被 getCurrentCaveEvent 清掉,
  // 但 lastCaveEventDay 仍是昨天 → 30s 轮询立刻重掷一枚新事件,全天反复轰炸。
  // 盖掉后这一天的配额用完,等明天再说(与 roll-fail 分支同一条防稀释逻辑)。
  player.markCaveEventToday(today);
  telemetry().record("cave_event", "modal", `洞府:${event.title}`);

  return caveEvent;
}

/** 获取当前洞府巡游事件 */
export function getCurrentCaveEvent(): CaveEvent | null {
  if (!caveEvent) return null;
  if (gameNow() > caveEvent.expiresAt) {
    caveEvent = null;
    return null;
  }
  return caveEvent;
}

/** Slide modal windows so a paused heart does not consume their wall-clock. */
export function shiftEarlyGameWindows(pausedMs: number): void {
  if (pausedMs <= 0) return;
  if (enlightenmentEvent) {
    enlightenmentEvent = {
      ...enlightenmentEvent,
      expiresAt: enlightenmentEvent.expiresAt + pausedMs,
    };
  }
  if (caveEvent) {
    caveEvent = { ...caveEvent, expiresAt: caveEvent.expiresAt + pausedMs };
  }
}

/** 选择洞府巡游选项 */
export function chooseCaveOption(optionIndex: number): void {
  if (!caveEvent || optionIndex >= caveEvent.options.length) return;
  const opt = caveEvent.options[optionIndex]!;
  const player = usePlayerStore();
  const resources = useResourcesStore();
  const cult = useCultivationStore();

  // 应用奖励
  const now = Date.now();
  if (opt.reward) {
    switch (opt.reward.type) {
      case "exp":
        routeCultGain(gn(opt.reward.value as number));
        break;
      case "stone":
        resources.addStone(gn(opt.reward.value as number));
        break;
      case "herb":
        resources.addSmall("herb", opt.reward.value as number);
        break;
      case "wudao":
        resources.addSmall("wudao", opt.reward.value as number);
        break;
      case "buff":
        applyCaveBuff(opt.reward.value as string, cult, now);
        break;
    }
  }

  // 应用惩罚:按 penalty.type 映射已注册的惩罚 buff(如 cave_penalty_cultivationSpeed)。
  // 修的是"动态随机 id 永远查无此 buff"——惩罚名称就是 type,不该掺时间戳
  if (opt.penalty) {
    cult.addBuff(`cave_penalty_${opt.penalty.type}`, now);
  }

  const today = todayLocalNum();
  player.markCaveEventToday(today);
  // 选完给一句回执——此前选完弹窗直接关,拿到什么全凭感觉。
  // 回执里的数值现算(奖励读 reward、惩罚读 cave_penalty_* 的 mods),
  // 不复述 effect 文案:那本是手抄副本,改常数就撒谎
  notify(`洞府巡游「${opt.label}」:${caveOptionEffectText(opt)}`, "success");
  telemetry().record("cave_choose", "modal", `洞府选择:${opt.label}`);
  caveEvent = null;
}

/**
 * 玩家离开本次洞府巡游 = 今日不赴巡游。
 * 只清模块级事件是不够的:mayTriggerCaveEvent 每 30s 轮询会重新掷一个新事件弹回来,
 * 「离开」就成了白按。离开与选择一样占用今日一次 —— 决定留给玩家,代价也明确
 */
export function dismissCaveEvent(): void {
  if (!caveEvent) return;
  telemetry().record("cave_ignore", "modal", "洞府巡游离开");
  const today = todayLocalNum();
  usePlayerStore().markCaveEventToday(today);
  caveEvent = null;
}

/**
 * 清空未处理的洞府巡游弹窗(测试隔离钩子)。
 * 巡游是模块态「当下的弹窗」,不随 pinia 重置而清 —— 用例间残留会让
 * 断言「今日已出 / 未触发」的洞府用例间歇读到上一枚,闪红。beforeEach 清一次,
 * 每个用例从干净态出发,与生产语义(重开即无)一致。已登记 deadExportAudit ALLOWLIST。
 */
export function resetCaveEvent(): void {
  caveEvent = null;
}

/**
 * 清空未处理的悟道顿悟弹窗(测试隔离钩子)。
 *
 * 与 `resetCaveEvent` 同一个理由:`enlightenmentEvent` 是**模块态「当下的弹窗」**,
 * 不随 pinia 重置而清。原先只有 `caveEvent` 有重置钩子,顿悟这条漏了 ——
 * 结果是打乱用例顺序后,`earlyGameService.spec` 的「浮层占着屏幕时不触发」
 * 会读到上一个用例留下的那枚事件(实测 seed=2/3 各红 2 条,默认顺序看不出来)。
 */
export function resetEnlightenmentEvent(): void {
  enlightenmentEvent = null;
}

function applyCaveBuff(buffId: string, cult: ReturnType<typeof useCultivationStore>, now: number) {
  cult.addBuff(buffId, now);
}
