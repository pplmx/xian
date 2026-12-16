/**
 * 世界记忆服务(Phase 30.9)—— 区域兴衰 / 宿敌 / 事件余波
 *
 * S1: 区域兴衰 — 玩家长期行为改变区域状态(混乱→稳定→繁盛)
 * S2: 宿敌记忆 — 同一敌人败我 ≥3 次标记宿敌,击败触发雪耻
 * S3: 事件余波 — 已完事件在再次遭遇时产生轻微文本/效果变化
 *
 * 原则:不新增货币 / 不新增境界 / 不改变核心经济 / 不引入高频操作 / 不破坏挂机
 * 全部为「记录与展示」层,数值影响极轻(材料掉落微调、无强制 debuff)
 */
import type { RegionProsperity, RegionRecall, NemesisRecord, EventMemory } from "@/types";
import { REGION_MEMORY, REVIVE_AFTER_HOURS } from "./engineMemory";
import { MS_PER_SEC, SECS_PER_HOUR } from "@/data/constants";

// ============ S1: 区域兴衰 ============

// 档位与门槛住在 core/engineMemory(那是本作对库"档位机"的定制);这里转出,
// 调用方与用例的 import 一行不用改
export {
  DECAY_HOURS,
  FLOURISH_HOURS,
  FLOURISH_WINS,
  REVIVE_AFTER_HOURS,
  STABLE_HOURS,
  STABLE_WINS,
} from "./engineMemory";

/**
 * 妖气复聚的钟 —— 「这片地界多久没被打理了」。
 *
 * 起点是**最后一次与它打交道**:在该地界战斗,或把它镇压下来,两者取较晚的那个。
 *
 * 从前这个钟只在镇压中的地界上走(读 suppressedSince),于是「已靖却从不镇压」的地界
 * 永远不复聚 —— 那里的旧主再也不会回来,首领认知永远停在「眼熟」,而妖气复聚本该是
 * 世界自己的节律,不是镇压的附属品。收成一个起点之后,两种地界同一套节律:
 * 常去的地方妖气聚不起来,放着不管的地方旧主会回来。
 */
export function regionTouchedAt(
  lastFightAt: number | undefined,
  suppressedAt: number | undefined,
  clearedAt: number | undefined,
): number {
  // 钟的起点 = 最后一次与它打交道(战斗 / 镇压 / 通关,取最晚)
  return REGION_MEMORY.touchedAt(lastFightAt, suppressedAt, clearedAt);
}

/** 该地界此刻是否该复聚(纯函数;钟没走过 —— 从未打过交道 —— 不算) */
export function isRegionRevived(touchedAt: number, now: number): boolean {
  return REGION_MEMORY.idleBeyond(touchedAt, now, REVIVE_AFTER_HOURS);
}

/**
 * 距妖气复聚(镇压自动解除)还剩多少小时;未镇压或已过期返回 0。
 *
 * 复聚是确定的期限,却从不预告:玩家只会看到某天镇压「突然没了」。
 * 界面据此把期限写成倒计时(与 isReviving 同一个阈值,不另立一份)。
 */
export function hoursUntilRevive(
  suppressedAt: number | undefined,
  now: number = Date.now(),
  /** 该地界最后一次打交道(战斗/通关/镇压取最晚) —— 与 settleRegionRevivals 同一个钟 */
  touchedAt: number | undefined = undefined,
): number {
  if (suppressedAt === undefined) return 0;
  // 结算认 regionTouchedAt（战斗 / 通关会推后 deadline）；界面只读 suppressedSince 时
  // 会出现「倒计时归零却不复聚」—— 两处必须同一个起点。
  const base = touchedAt !== undefined && Number.isFinite(touchedAt) ? touchedAt : suppressedAt;
  const from = Math.max(suppressedAt, base);
  return REGION_MEMORY.hoursUntil(from, now, REVIVE_AFTER_HOURS);
}

interface RegionStateInput {
  totalWins: number;
  hasSuppressed: boolean;
  suppressedAt?: number;
  lastActivityAt: number;
  now: number;
}

/** 派生区域兴衰状态(纯函数,无副作用) */
export function deriveProsperity(input: RegionStateInput): RegionRecall {
  // 守土时长:镇压后守了多久(与「打赢过多少场」是两条路)
  const heldHours =
    input.suppressedAt !== undefined
      ? REGION_MEMORY.hoursBetween(input.suppressedAt, input.now)
      : 0;
  // 档位机由库给:多路门槛取先到、没镇压过就停在最低档、太久没来就回落
  // 「仍在镇压中」本身就是活动:镇压后不再产胜场,lastActivityAt 停在镇压前,
  // 若只按最后一战算 idle,守到 DECAY(48h) 就被判回落混乱,而复聚要到 72h
  // —— 守满 FLOURISH(24h) 才有的繁盛收益在 48~72h 之间凭空消失。
  const idling = REGION_MEMORY.hoursBetween(input.lastActivityAt, input.now);
  const stage = REGION_MEMORY.stateOf({
    count: input.totalWins,
    hours: heldHours,
    idleHours: input.suppressedAt !== undefined ? 0 : idling,
    eligible: input.hasSuppressed,
  });
  const prosperity = stage.id as RegionProsperity;
  return {
    prosperity,
    since: input.suppressedAt ?? input.lastActivityAt,
    totalWins: input.totalWins,
    hasSuppressed: input.hasSuppressed,
    suppressedAt: input.suppressedAt,
  };
}

const PROSPERITY_NAMES: Record<RegionProsperity, string> = {
  chaos: "混乱",
  stable: "稳定",
  flourish: "繁盛",
};

export function prosperityName(p: RegionProsperity): string {
  return PROSPERITY_NAMES[p];
}

/**
 * 区域繁荣度对「被动产出」的微调:
 * 镇压后的安定收益随繁荣度变化 —— 混乱 100% / 稳定 105% / 繁盛 110%。
 * 守满一日由混乱走到繁盛,约 +10%:仍属"轻"(产出大头在层级与时长),
 * 但"守得住"从此看得见回报,不再只是一个 ±2% 的装饰。
 */
export function prosperityYieldMult(p: RegionProsperity): number {
  // 系数写在档位表里(见 core/engineMemory)—— 档位与它的回报在同一处,不会再分家
  return REGION_MEMORY.stages.find((stage) => stage.id === p)?.mult ?? 1;
}

/**
 * 一段窗口里的兴衰时间线 —— 按守土时长跨档的时刻把窗口切开(离线整段结算用)。
 *
 * 在线逐拍读「此刻」的兴衰档位;离线只有「归来时刻」这一个钟,原先整段都按段末
 * 那一档结算 —— 守土跨过 6h / 24h 门槛的那一段会被整段按新档补发(见
 * property-tests 的 B85)。档位在结算期间只随守土时长变化(胜场数不变),故把窗口
 * 在档位表的 `at.hours` 门槛处切开,每段取段内中点的档位,与在线同量。
 *
 * @param state 与 `deriveProsperity` 同一份输入(去掉 `now`)
 * @param startMs 窗口起点(墙钟)
 * @param endMs 窗口终点(墙钟)
 */
export function prosperitySpans(
  state: Omit<RegionStateInput, "now">,
  startMs: number,
  endMs: number,
): { hours: number; mult: number }[] {
  const hourMs = SECS_PER_HOUR * MS_PER_SEC;
  const spanMs = endMs - startMs;
  if (!(spanMs > 0)) return [];
  const multAt = (now: number): number =>
    prosperityYieldMult(deriveProsperity({ ...state, now }).prosperity);
  const suppressedAt = state.suppressedAt;
  // 没有守土起点(坏档/旧档):只能退回到「整段取段末一档」的旧口径
  if (suppressedAt === undefined) return [{ hours: spanMs / hourMs, mult: multAt(endMs) }];
  /**
   * 跨档时刻只来自档位表里带 `hours` 门槛的那几档(本作 6h / 24h);「胜场」那一路
   * 在结算期间是常数,不产生时间上的跨档点。门槛值不在这里另抄一遍。
   */
  const marks = REGION_MEMORY.stages
    .map((stage) => stage.at?.hours)
    .filter((h): h is number => typeof h === "number")
    .map((h) => suppressedAt + h * hourMs)
    .filter((t) => t > startMs && t < endMs)
    .sort((a, b) => a - b);
  if (marks.length === 0) return [{ hours: spanMs / hourMs, mult: multAt(endMs) }];
  const spans: { hours: number; mult: number }[] = [];
  let cursor = startMs;
  for (const mark of [...marks, endMs]) {
    const hours = (mark - cursor) / hourMs;
    if (hours > 0) {
      // 取段内中点问档位:门槛那一刻本身归属新档,中点不会落在边界上
      const mult = multAt(cursor + (mark - cursor) / 2);
      const last = spans[spans.length - 1];
      // 相邻段档位相同(比如胜场数早就过了门槛)就并回去,读数与旧口径逐位相同
      if (last && Math.abs(last.mult - mult) < 1e-12) last.hours += hours;
      else spans.push({ hours, mult });
    }
    cursor = mark;
  }
  return spans;
}

// ============ S2: 宿敌记忆 ============

/** 标记为宿敌所需败北次数 */
/**
 * 宿敌列表**最多记几个**。
 *
 * 为什么是 50:宿敌按「同一敌人败你三次」入账，一场历练能记下几个 ——
 * 50 条足够覆盖一个玩家十几个小时的行迹。而它渲染在**修仙录**的「征战录」栏里,
 * 再多那一栏就滚不到底了，而玩家不会翻那么远。
 *
 * 上限到了会**丢掉最旧的**（不是拒绝新的）:玩家最想知道的是「最近谁老赢我」。
 *
 * 从前这个数写在两处（`slice(-49)` ×2），两处都是差一写法 ——
 * 读起来像「49 个」，实际是「留 49 加 1 = 50」。改一处漏一处，
 * 在线单场与离线整段两条路径就会给出不同长度的列表，而玩家看到的是同一个栏。
 */
export const NEMESIS_MAX = 50;

export const NEMESIS_THRESHOLD = 3;

/**
 * 由敌人图鉴 id 组装宿敌记录（内部用；首次败北即 lossCount=1）。
 *
 * `_now` 已不参与 —— 从前这里写 `lastLossAt`,而那个字段全仓零读取（见
 * `core/typeFieldCoverage`）。参数留着是为了不让调用处的签名跟着变。
 */
function makeNemesis(
  enemyId: string,
  enemyName: string,
  regionId: string,
  _now: number,
): NemesisRecord {
  return { enemyId, enemyName, regionId, lossCount: 1 };
}

/** 记录一次败北:更新宿敌计数,新增或累加 */
export function recordLoss(
  nemeses: NemesisRecord[],
  enemyId: string,
  enemyName: string,
  regionId: string,
  now: number,
  threshold = NEMESIS_THRESHOLD,
): { list: NemesisRecord[]; becameNemesis: boolean } {
  const existing = nemeses.find((n) => n.enemyId === enemyId);
  if (existing) {
    const next = { ...existing, lossCount: existing.lossCount + 1 };
    return {
      list: nemeses.map((n) => (n.enemyId === enemyId ? next : n)),
      becameNemesis: next.lossCount >= threshold,
    };
  }
  const created = makeNemesis(enemyId, enemyName, regionId, now);
  return {
    list: [...nemeses.slice(-(NEMESIS_MAX - 1)), created],
    becameNemesis: created.lossCount >= threshold,
  };
}

/** 是否已为宿敌(雪耻未完成) */
export function isNemesis(nemeses: NemesisRecord[], enemyId: string): boolean {
  const n = nemeses.find((x) => x.enemyId === enemyId);
  return n !== undefined && n.lossCount >= NEMESIS_THRESHOLD && n.avengedAt === undefined;
}

/**
 * 整段败北一次入账(离线整段结算用)。
 *
 * 在线每败一场就 `recordLoss` 一次;离线按期望值整段结算,没有「哪一场」可言,
 * 但败了几场的账是有的 —— 从前这一段整段漏记,挂机一夜被打死几回也不算宿敌,
 * 「此敌败我三次」的征战录与图鉴、区域账各说各话。
 *
 * @param times 这一批败北次数(向下取整、非正数即不动)
 * @returns 入账后的列表,以及这批之后是否**新**达门槛(与单场 recordLoss 同义)
 */
export function recordLossBatch(
  nemeses: NemesisRecord[],
  enemyId: string,
  enemyName: string,
  regionId: string,
  /* 与 makeNemesis 同理：`lastLossAt` 已删，这个参数不再参与。留着不改调用处签名 */
  _now: number,
  times: number,
  threshold = NEMESIS_THRESHOLD,
): { list: NemesisRecord[]; becameNemesis: boolean } {
  const count = Math.floor(times);
  if (!Number.isFinite(count) || count <= 0) return { list: nemeses, becameNemesis: false };
  const existing = nemeses.find((x) => x.enemyId === enemyId);
  const wasNemesis = existing !== undefined && existing.lossCount >= threshold;
  const next: NemesisRecord = existing
    ? { ...existing, lossCount: existing.lossCount + count }
    : { enemyId, enemyName, regionId, lossCount: count };
  const list = existing
    ? nemeses.map((x) => (x.enemyId === enemyId ? next : x))
    : [...nemeses.slice(-(NEMESIS_MAX - 1)), next];
  // 与单场同义:只有「这一批把它推过门槛」才算新成宿敌,已过门槛的再败不重复播报
  return { list, becameNemesis: !wasNemesis && next.lossCount >= threshold };
}

/** 首次雪耻:记录击破宿敌时间 */
export function markAvenged(
  nemeses: NemesisRecord[],
  enemyId: string,
  now: number,
): NemesisRecord[] {
  return nemeses.map((n) =>
    n.enemyId === enemyId && n.avengedAt === undefined ? { ...n, avengedAt: now } : n,
  );
}

// ============ S3: 事件余波 ============

/** 再次遭遇已完成事件时,触发「余波」文案的概率 */
export const AFTERMATH_CHANCE = 0.2;

/** 记录事件已完成:更新计数与最近选择 */
export function recordEvent(
  memories: Record<string, EventMemory>,
  eventId: string,
  choiceIdx: number,
  now: number,
): Record<string, EventMemory> {
  const cur = memories[eventId];
  const next: EventMemory = cur
    ? { ...cur, times: cur.times + 1, lastAt: now, lastChoiceIdx: choiceIdx }
    : { eventId, times: 1, lastAt: now, lastChoiceIdx: choiceIdx };
  return { ...memories, [eventId]: next };
}

/** 余波触发条件(纯函数):该事件**完成过一次**(times≥1)即可,再按 AFTERMATH_CHANCE 抽。
 * 注释勿写作「≥2次」—— worldMemory.spec 用 recordEvent 一次(times=1)即断言可触发,
 * 行为以 spec 为准;这里写错会误导后人以为要等第二次。 */
export function shouldTriggerAftermath(
  memories: Record<string, EventMemory>,
  eventId: string,
  rand: number,
): boolean {
  const m = memories[eventId];
  if (!m || m.times < 1) return false;
  return rand < AFTERMATH_CHANCE;
}

/** 余波文案(纯函数):三档各一句,句式的差别只在末尾,故收成一张表 */
const AFTERMATH_TEXT = {
  good: (title: string) => `${title}的痕迹依旧温存,你感到一丝久违的暖意。`,
  echo: (title: string) => `${title}的余韵未散,往事如画卷般在眼前展开。`,
  silence: (title: string) => `${title}已然远去,只余一片寂静。`,
};
export function aftermathText(eventTitle: string, kind: keyof typeof AFTERMATH_TEXT): string {
  return AFTERMATH_TEXT[kind](eventTitle);
}

// ============ 通用查询(供 UI 使用) ============

/**
 * 区域兴衰的读数只依赖这几样 —— **由调用方给**(玩家状态)。这一层不读 store,
 * `now` 也由调用方给;与 astronomy 同一路:判断留在这里当纯函数,读 store 挪到边缘。
 * 用结构化类型而非引入 `RegionStats` —— `suppress` 反向 import 本模块,不宜再互引。
 */
export interface RegionRecallSource {
  regionStats: Readonly<Record<string, { totalFights: number; lastUpdateAt: number } | undefined>>;
  suppressedRegions: readonly string[];
  suppressedSince: Readonly<Record<string, number | undefined>>;
}

/** 当前区域兴衰(UI 用)—— 纯函数:玩家状态与 `now` 都由调用方传 */
export function regionRecallFor(
  regionId: string,
  src: RegionRecallSource,
  now: number = Date.now(),
): RegionRecall {
  const stats = src.regionStats[regionId];
  return deriveProsperity({
    totalWins: stats?.totalFights ?? 0,
    hasSuppressed: src.suppressedRegions.includes(regionId),
    // 「镇压后稳定多久」的起点是镇压时刻,suppressedSince;不能拿最近战斗时间 lastUpdateAt 充数
    // —— 否则镇压后继续刷战,`since` 会随战斗一路前移,「此地已稳定 N 小时」越算越短
    suppressedAt: src.suppressedSince[regionId],
    lastActivityAt: stats?.lastUpdateAt ?? now,
    now,
  });
}

// ============ 宿敌残魂(Phase 31.4)============

/** 残魂再现概率(低,3%) */
export const ECHO_GHOST_CHANCE = 0.03;

/**
 * 宿敌残魂:已雪耻的宿敌以"历史形态"再现。
 * 纯叙事:改变战报前缀与敌人名冠("残魂"字样),不改属性与奖励。
 * 每次遭遇独立判定,低概率。
 */
export function ghostOf(nemeses: NemesisRecord[], enemyId: string): NemesisRecord | null {
  const n = nemeses.find((x) => x.enemyId === enemyId);
  // 只有已雪耻(avengedAt)的宿敌才有残魂形态
  if (!n || n.avengedAt === undefined) return null;
  return n;
}

/** 残魂战报前缀(叙事) */
export function ghostTitle(n: NemesisRecord): string {
  return `残魂·${n.enemyName}`;
}

/** 残魂引导语 (战报第一行前) */
export function ghostLeadIn(n: NemesisRecord): string {
  return `你曾${n.lossCount}败于此,又将此敌斩于剑下。如今一道残魂再度拦路——它似乎仍记得你。`;
}
