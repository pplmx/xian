/**
 * 事件引擎 —— 挑选事件 / 结算选项 / 应用效果
 */
import { routeCultGain } from "@/stores/apexCultivation";
import type { EventChoice, EventDef, EventEffect, QualityId, RegionDef } from "@/types";
import { RandomService, rng } from "@/utils/random";
import { formatGN, formatNum, formatPercent, formatYears } from "@/utils/format";
import { add, subClamp } from "@/utils/gnum";
import { EVENTS, FORTUNE_EVENTS, eventDef } from "@/data/events";
import { CHAINS, CHAIN_EVENTS, chainOfEvent } from "@/data/chains";
import { realmDef } from "@/data/realms";
import { eventTierOf, type EventTier } from "./eventTier";
// 三档触发概率是同一份数据(见 data/constants 那段注释):际遇在 exploration 掷,
// 奇缘与机缘在这里从上一步的结果里再掷一次。数字不在本文件另写一遍 ——
// core/eventTier 要把这条乘法链讲给玩家听,两边各写一份就会互相撒谎。
import {
  CHAIN_STAGE_CHANCE,
  FORTUNE_CHANCE,
  FORTUNE_RECIPE_FALLBACK_PAGE,
  FORTUNE_RECIPE_FALLBACK_WUDAO,
  FORTUNE_RECIPE_MASTERY,
  INSTANT_EXP_LAYER_CAP,
} from "@/data/constants";
import { pillDef, PILLS } from "@/data/pills";
import { buffDef } from "@/data/buffs";
import { PETS, petDef } from "@/data/pets";
import { qualityDef } from "@/data/qualities";
import { equipmentTemplate } from "@/data/equipment";
import { inscriptionFor } from "./inscription";
import { petVow } from "@/data/petVows";
import { notify } from "./notify";
import { artifactDef } from "@/data/artifacts";
import { ELEMENTS } from "@/data/linggen";
import { expFromSecs, stoneByTier } from "./formulas";
import { generateEquipment } from "./equipGen";
import { acquireArtifact, acquireEquipment, randomDropArtifact } from "./loot";
import { learnRandomGongfa } from "./gongfaService";
import { GONGFA_TYPE_NAMES } from "@/data/gongfa";
import { discoverRecipe } from "./loreService";
import { fortuneAffinity, rootElements } from "./linggenAffinity";
import { acquirePill, collect, track } from "./progress";
import { recordEvent } from "./worldMemory";
import { recordFortuneChoice } from "./fortuneChain";
import { modOf } from "./statsCalc";
import { deckPool, drawFrom, inBand } from "wanxiang-engine";
import { createChoiceSystem, type ChoiceDef } from "wanxiang-engine";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useCultivationStore } from "@/stores/cultivation";
import { useAdventureStore } from "@/stores/adventure";
import { useQuestsStore } from "@/stores/quests";
import { RESOURCE_LABELS } from "@/data/resourceNames";

/**
 * 境界带 —— 这条事件在**这一境**还说不说得通。
 *
 * 判据只有一条,全部事件池都读它:minRealm ≤ 当前境界 ≤ maxRealm。
 * 从前只有 minRealm(而且只有普通事件读),于是两个方向都会漏:
 *   漏下去 —— 人间界的乡野小事躺在 'general' 标签里,一路漏到混沌海
 *             (元婴修士被一窝蚂蚁咬成重伤,就是这么来的);
 *   漏上来 —— 机缘(ft_)根本不看境界,只按区域标签选,而神界/混沌海的区域
 *             同样带 'general',于是人间界的丹方/幼兽也漏进道祖的池子。
 * 所以这里是**唯一入口**:谁要挑事件,谁就得先过这道门,不许自己写
 * `ev.minRealm !== undefined && …` 之类的半套判据。
 */
export function eventInRealmBand(
  ev: Pick<EventDef, "minRealm" | "maxRealm">,
  major: number,
): boolean {
  // 区间判定由公共库给(见 packages/engine 的 deck.inBand):两端可省、含端点
  return inBand(major, { min: ev.minRealm, max: ev.maxRealm });
}

/**
 * 事件表 → 牌堆条目(**模块级构建一次**)。
 *
 * 牌堆要的四件事在这里对上库的字段名:等级区间 min/max、场所标签 tags、
 * 一次性 once、权重 weight;奇缘阶段不属于随机池,故在构建时就排除。
 */
const EVENT_DECK = EVENTS.filter((ev) => !chainOfEvent(ev.id)).map((ev) => ({
  def: ev,
  id: ev.id,
  tags: ev.tags,
  weight: ev.weight,
  once: ev.once,
  min: ev.minRealm,
  max: ev.maxRealm,
}));

/** 机缘同样是牌堆(带元素倾向的加权) —— 与普通事件共用库里的那套筛池与抽取 */
const FORTUNE_DECK = FORTUNE_EVENTS.map((ev) => ({
  def: ev,
  id: ev.id,
  tags: ev.tags,
  weight: ev.weight,
  min: ev.minRealm,
  max: ev.maxRealm,
}));

/** 此刻该走的那几程(链条未结、境界够、尚未抽到过) */
export function pendingChainStages(
  major: number,
): { chainId: string; stage: number; event: EventDef }[] {
  const player = usePlayerStore();
  const out: { chainId: string; stage: number; event: EventDef }[] = [];
  for (const chain of CHAINS) {
    const done = player.eventChains[chain.id] ?? 0;
    const eventId = chain.stages[done];
    if (!eventId) continue; // 这条缘已了
    const def = eventDef(eventId);
    if (!def) continue;
    if (!eventInRealmBand(def, major)) continue;
    out.push({ chainId: chain.id, stage: done, event: def });
  }
  return out;
}

/** 从当前该走的几程里掷一程(缘分不分先后,几条链可以并行) */
export function pickChainStageEvent(major: number, rand: RandomService = rng): EventDef | null {
  const pending = pendingChainStages(major);
  if (pending.length === 0) return null;
  return rand.pick(pending).event;
}

/** 奇缘录:已起了头的缘(未起的不列,免得把往后的路先说破) */
export interface ChainProgress {
  id: string;
  name: string;
  hint: string;
  stage: number;
  total: number;
  finished: boolean;
  broken: boolean;
}

export function chainProgressRows(): ChainProgress[] {
  const player = usePlayerStore();
  return CHAINS.map((chain) => {
    const stage = player.eventChains[chain.id] ?? 0;
    return {
      id: chain.id,
      name: chain.name,
      hint: chain.hint,
      stage,
      total: chain.stages.length,
      // 断缘记的是负哨兵:finished 只看正档位,broken 只看负;两者都不是「未起(0)」
      finished: stage >= chain.stages.length,
      broken: stage < 0,
    };
  }).filter((c) => c.stage !== 0);
}

/**
 * 区域事件池 —— **不含奇缘阶段**。
 *
 * 奇缘不属于任何地界:它按链条推进,不按区域标签出现。
 * 抽出来单独成函数,既是为了让"奇缘不漏进随机池"这条契约可测,
 * 也是为了提醒后来者:往池子里加东西之前,先想清楚它属于哪一类。
 */
export function regionEventPoolFor(region: RegionDef): EventDef[] {
  const player = usePlayerStore();
  const adventure = useAdventureStore();
  // 三件事(区间 / 场所标签 / 一次性)由库的牌堆一次筛清;这里只把本作的计数与
  // 已见表递过去。池子保持事件表原序,判据仍能直接问"池子里有谁"。
  return deckPool(EVENT_DECK, {
    level: player.major,
    tags: region.eventTags,
    seen: adventure.seenOnceEvents,
  }).map((e) => e.def);
}

/**
 * 一个事件的悟道点期望 —— 按**实际会走的那条路**算,供经济审计建模用。
 *
 * 为什么需要它:economySim 从前只把藏经阁算作悟道点收入,而悟道点**没有**
 * 战斗或灵田产线 —— 际遇才是它的主源(实测 0~5 境约 20~31/h,藏经阁只有 4~18/h)。
 * 少算这一条会让审计读出「前期缺口 20 倍」这种并不存在的失衡。
 *
 * 口径对齐 `autoResolveEvent`:离线与自动结算走的是**默认项**(没有默认项则第一条),
 * 故这里也只算那一项,不去平均所有选项 —— 否则会高估三倍(实测 0.414 vs 1.35)。
 * 项内按 outcome 的 weight 加权。
 */
export function eventWudaoExpectation(def: EventDef): number {
  const choice = def.choices.find((c) => c.isDefault) ?? def.choices[0];
  if (!choice) return 0;
  const total = choice.outcomes.reduce((s, o) => s + o.weight, 0);
  if (total <= 0) return 0;
  let sum = 0;
  for (const outcome of choice.outcomes) {
    for (const effect of outcome.effects) {
      if (effect.type === "material" && effect.id === "wudao") {
        sum += outcome.weight * effect.amount;
      }
    }
  }
  return sum / total;
}

/**
 * 一趟际遇的悟道点期望 —— 三层概率链都算进去:
 * 奇缘(CHAIN_STAGE_CHANCE)→ 机缘(FORTUNE_CHANCE)→ 普通事件池。
 *
 * 与 `pickEventFor` 的三条分支一一对应;池子按区域标签 + 境界带筛,
 * 不另写一份"哪些事件会出"的判据。奇缘那一路按"该境界全部链事件"取均值 ——
 * 真实选择还看链条进度,那是玩家状态,模型取不到也不该假装取到。
 */
export function eventWudaoPerEncounter(major: number, tags: readonly string[]): number {
  const ctx = { level: major, tags };
  const mean = (pool: EventDef[]): number =>
    pool.length === 0 ? 0 : pool.reduce((s, ev) => s + eventWudaoExpectation(ev), 0) / pool.length;
  const chain = mean(CHAIN_EVENTS.filter((ev) => eventInRealmBand(ev, major)));
  const fortune = mean(deckPool(FORTUNE_DECK, ctx).map((e) => e.def));
  const normal = mean(deckPool(EVENT_DECK, ctx).map((e) => e.def));
  const rest = FORTUNE_CHANCE * fortune + (1 - FORTUNE_CHANCE) * normal;
  return CHAIN_STAGE_CHANCE * chain + (1 - CHAIN_STAGE_CHANCE) * rest;
}

/** 为区域挑选一个事件(rand 可注入,便于测试与模拟) */
export function pickEventFor(region: RegionDef, rand: RandomService = rng): EventDef | null {
  const player = usePlayerStore();
  const adventure = useAdventureStore();
  // Phase 34.2 奇缘:上一程结在哪里,下一程才从哪里起
  if (rand.chance(CHAIN_STAGE_CHANCE)) {
    const chainEvent = pickChainStageEvent(player.major, rand);
    if (chainEvent) return chainEvent;
  }
  // Phase 31 S2:极小概率先判机缘事件(带代价选择)
  if (rand.chance(FORTUNE_CHANCE)) {
    // 机缘同样过境界带:人间界的机缘(丹方/幼兽/剑痕)不该被道祖撞见,
    // 界外的机缘(仙门古琴/神域王座)也不该落进凡界路线 —— 后者在凡界世界生成
    // 的标签池里已经堵住(见 mortalWorldGen),这里再按玩家当前境界收一道。
    // Phase 32.2:同源机缘更容易撞见——灵根在此接入"机缘 → 师承 → 流派"的因果链起点。
    // 非同源机缘权重不变(仍是 ev.weight),没有一条路被灵根关掉。
    const elements = rootElements(player.linggen?.roots);
    const fortune = drawFrom(FORTUNE_DECK, { level: player.major, tags: region.eventTags }, rand, {
      // 「倾向而非门槛」:同源加权,非同源不动 —— 没有一条路被灵根关掉
      weightMultiplier: (entry) => fortuneAffinity(entry.def.element, elements),
    });
    if (fortune) return fortune.def;
  }
  // 抽牌也交给库(权重、全 0 退回均匀等口径在库内);奇缘/机缘两条分支是本作的叙事结构,留在上面
  const drawn = drawFrom(
    EVENT_DECK,
    { level: player.major, tags: region.eventTags, seen: adventure.seenOnceEvents },
    rand,
  );
  return drawn?.def ?? null;
}

/**
 * 选项为什么不能选。
 *
 * 置灰本身不是说明。灵石门槛要报还差多少，境界门槛要报还差几境，灵根门槛要说缺哪一系；
 * 弹窗与 `choiceAvailable` 都读这一处，避免「能不能按」和「为什么不能按」各写一套判据。
 */
export function choiceUnavailableReason(choice: EventChoice, tier: number): string | null {
  const cond = choice.cond;
  if (!cond) return null;
  const player = usePlayerStore();
  const resources = useResourcesStore();
  switch (cond.type) {
    case "realm": {
      if (player.major >= cond.min) return null;
      return `修为未至:需 ${realmDef(cond.min).name}期(尚差 ${cond.min - player.major} 境)`;
    }
    case "stone": {
      const need = stoneByTier(tier, cond.tierAmount);
      if (resources.hasStone(need)) return null;
      return `尚差 ${formatGN(subClamp(need, resources.spiritStone))} 石`;
    }
    case "element": {
      if (player.linggen?.roots.some((r) => r.element === cond.el)) return null;
      return `未具 ${ELEMENTS[cond.el].name} 灵根`;
    }
  }
}

/** 选项条件校验 —— 与不可选原因共用同一条判据 */
export function choiceAvailable(choice: EventChoice, tier: number): boolean {
  return choiceUnavailableReason(choice, tier) === null;
}

interface AppliedEventEffect {
  /** 当场弹窗/通知里的完整结果 */
  line: string;
  /** 离线归来回执的独立说明;资源总账已覆盖的结果不再报第二遍数字 */
  receipt?: string;
  /** 这次真正拾获的实物件数 */
  items: number;
}

function applied(
  line: string,
  options: { items?: number; receipt?: string } = {},
): AppliedEventEffect {
  return { line, items: options.items ?? 0, receipt: options.receipt };
}

function applyEffect(effect: EventEffect, ctx: EventApplyContext): AppliedEventEffect | null {
  const player = usePlayerStore();
  const resources = useResourcesStore();
  const cultivation = useCultivationStore();
  switch (effect.type) {
    case "stone": {
      const v = stoneByTier(ctx.tier, Math.abs(effect.tierAmount));
      if (effect.tierAmount >= 0) {
        resources.addStone(v);
        return applied(`灵石 +${formatGN(v)}`);
      }
      // 入不敷出就拒绝,不「把整份余额奉上」——传余额拷贝会让 gte 恒真、清零收场
      if (!resources.spendStone(v)) return null;
      return applied(`灵石 -${formatGN(v)}`);
    }
    case "exp": {
      // 与丹药、一场遭遇同一把尺子:等效闭关时长,封顶不满一层(见 formulas.expFromSecs)
      const v = expFromSecs(player.expReq, effect.secs, player.cultPerSec, INSTANT_EXP_LAYER_CAP);
      routeCultGain(v);
      return applied(`修为 +${formatGN(v)}`);
    }
    case "material":
      resources.addSmall(effect.id, effect.amount);
      return applied(`${RESOURCE_LABELS[effect.id]} +${effect.amount}`, {
        items: effect.id === "page" && effect.amount > 0 ? 1 : 0,
      });
    case "equipment": {
      const inst = generateEquipment(Math.max(ctx.tier, 1), rng, {
        luck: modOf(player.finalStats.mods, "luck"),
        minQualityRank: effect.minQualityRank,
      });
      const acquired = acquireEquipment(inst);
      ctx.equipment.push({
        name: equipmentTemplate(inst.templateId)?.name ?? "未知",
        quality: inst.quality,
        recycled: !acquired.bagged,
        inscription: inscriptionFor(inst)?.title,
      });
      ctx.recycledEquipment += acquired.recycled;
      ctx.recycledDust += acquired.dust;
      return applied(`获得 ${acquired.line}`, { items: 1 });
    }
    case "pill": {
      const id = effect.id ?? randomEventPill(player.major);
      if (!id) return null;
      const def = pillDef(id);
      if (!def) return null;
      const count = Number.isFinite(effect.count) ? Math.max(0, Math.floor(effect.count)) : 0;
      // 先按实际发得出手的整数落袋，再从同一个数生成文案与回执 ——
      // 否则 1.9 枚会实发 1 枚、界面却写 ×1.9，结算与文案各说一套。
      if (count <= 0 || !acquirePill(id, count)) return null;
      const line = `丹药「${def.name}」×${count}`;
      return applied(line, { items: count, receipt: line });
    }
    case "recipe": {
      const found = discoverRecipe(FORTUNE_RECIPE_MASTERY);
      if (found) {
        const line = `丹方「${found.name}」· 掌握 +${formatPercent(FORTUNE_RECIPE_MASTERY, 0)}`;
        return applied(line, { receipt: line });
      }
      resources.addSmall("wudao", FORTUNE_RECIPE_FALLBACK_WUDAO);
      resources.addSmall("page", FORTUNE_RECIPE_FALLBACK_PAGE);
      return applied(
        `已识尽可学丹方 · 悟道 +${formatNum(
          FORTUNE_RECIPE_FALLBACK_WUDAO,
        )} · 残页 +${formatNum(FORTUNE_RECIPE_FALLBACK_PAGE)}`,
        { items: 1, receipt: "可学丹方已尽,悟道与残页已并入总账" },
      );
    }
    case "gongfa": {
      const learnt = learnRandomGongfa(effect.id);
      if (learnt) {
        /*
         * 带上门类 —— 主修占唯一主修席、辅修占辅修席、秘术装配时也占辅修席
         * (见 AGENTS.md「功法:主 / 辅 / 秘是装配规则」)。而习得的那一刻正是玩家
         * 第一个会问「这部能不能上身、占了什么」的时候:主修席只有一个,主修却有 29 部。
         * 门类名走 GONGFA_TYPE_NAMES,不在这里另写一遍。
         */
        const line = `习得功法《${learnt.name}》· ${GONGFA_TYPE_NAMES[learnt.type]}`;
        // 功法也有品阶:天品法门落地时同样该带一枚印(见 types 的 Toast.seal)
        notify(line, "rare", learnt.quality);
        return applied(line, { receipt: line });
      }
      resources.addSmall("page", 10);
      return applied("功法残页 +10(已尽览此道)", {
        items: 1,
        receipt: "此道功法已尽,残页已并入总账",
      });
    }
    case "artifact": {
      const id = effect.id ?? randomDropArtifact(ctx.tier);
      if (!id) return null;
      const acquired = acquireArtifact(id);
      if (!acquired.line) return null;
      const line = `获得 ${acquired.line}`;
      return applied(line, {
        items: acquired.added ? 1 : 0,
        receipt:
          acquired.wudao > 0 ? `法宝「${artifactDef(id)?.name ?? id}」已拥有,化作悟道点` : line,
      });
    }
    case "buff": {
      const def = buffDef(effect.id);
      if (!def) return null;
      cultivation.addBuff(effect.id, Date.now());
      const line = def.kind === "injury" ? `陷入「${def.name}」状态` : `获得「${def.name}」加持`;
      return applied(line, { receipt: line });
    }
    case "lifespan": {
      // 界外一律写比例:金仙的寿元是一亿载,「延寿八百载」那点绝对年数在界外
      // 连零头都算不上,写死数字的文案与账目都会变成谎话(见 EventEffect 注释)。
      const years =
        effect.pct !== undefined
          ? Math.round(realmDef(player.major).lifespanYears * effect.pct)
          : (effect.years ?? 0);
      if (years <= 0) return null;
      player.addLifespan(years);
      const line = `寿元 +${formatYears(years)}`;
      return applied(line, { receipt: line });
    }
    case "pet": {
      const quests = useQuestsStore();
      const owned = new Set(quests.collections.pet);
      // 随机入账只给无门墙的入门灵兽:仙/神品神兽由高界区域事件**指名**发放
      // (见 data/pets.ts「仙界及以上神兽,仅由高界区域事件发放」),人间界事件不许从全池
      // 白送 —— 否则炼气层就能开出应龙/麒麟,与 contentGate「神兽须行至神界,无绕过路径」相左。
      /*
       * 除「仙/神不入池」之外,还要按**境界**收窄品阶 —— 否则境界 0 的玩家
       * 与境界 20 的玩家同一个池子、同一份均匀概率:
       *
       * ```text
       * 池 25 只:excellent 24% · heaven 24% · profound 20% · spirit 16% · earth 16%
       * ```
       *
       * 也就是刚入门的玩家有四分之一的概率白捡一只**天品**灵兽(与神品只差一档)。
       * 这与 `core/petWorldBand` 已立的那条纪律是同一件事(神品不许在神界提前开出),
       * 只是那条只守 r7/r8 两档,没管 r6 及以下。
       *
       * 收窄口径:品阶 rank 不许超过「玩家境界能支撑的档」——`major` 每 3 境放一档,
       * 起步 opens `spirit`(rank 3)。这是**上限**不是门槛:低品阶仍可抽到,
       * 只是不再与高品阶同概率。
       */
      const pool = randomGiftPets(owned, player.major);
      const id = effect.id ?? (pool.length ? rng.pick(pool).id : null);
      if (!id || owned.has(id)) {
        resources.addSmall("herb", 10);
        return applied("灵草 +10", { receipt: "灵兽已有归处,灵草已并入总账" });
      }
      collect("pet", id);
      if (!player.petId) player.setPet(id);
      const def = petDef(id);
      const line = `灵兽「${def?.name ?? ""}」愿意追随于你`;
      /**
       * 结缘的这一刻也说一句契语(见 data/petVows)——
       * 归来卷轴上的这一格因此不只是"多了一只",而是"它说了什么"。
       * 没登记契语的灵兽退回原句,不印半截。
       */
      const vow = petVow(id);
      const receipt = vow ? `${line} · 「${vow}」` : line;
      /*
       * 神兽结缘也盖一枚品阶印:应龙、麒麟、鲲鹏都是仙/神品,
       * 这一条提示与「灵草 +10」不该长得一样(见 types 的 Toast.seal)。
       */
      if (def) notify(`${line}${vow ? ` —— ${vow}` : ""}`, "rare", def.quality);
      return applied(line, { receipt });
    }
    case "nothing":
      return null;
  }
}

/**
 * 际遇给丹药时,池子里随机抽一枚。
 *
 * ## 权重为什么带「境界差」
 *
 * 原公式是 `100 / (1 + 品阶rank × 2)` —— **只按品阶降权,不看玩家此刻在哪一境**。
 * 实测境界 20 时的抽取分布:
 *
 * ```text
 * spirit(灵品) 18.9%  fine(良品) 18.4%  mortal 11.0%
 * divine(神品) 10.4%  immortal 11.8%
 * ```
 *
 * 高境界玩家有 **37% 的概率抽到灵品及以下的丹药** —— 那些丹药在仙界几乎不值钱。
 *
 * 现在再乘一个「境界差」因子:`1 / (1 + max(0, major - minRealm) × 0.35)`。
 * 一枚入门丹药在它自己那一境权重最高,往后每高一境衰减约 26%。
 * 于是高境界抽到的基本是同境或近境的丹,低境界也不会被完全排除(只是权重低)。
 */
/**
 * 事件「随机赠灵兽」的候选池 —— 按境界收窄品阶。
 *
 * ## 为什么需要它
 *
 * 原来只排除 `immortal` / `divine`,然后**均匀抽**。池 25 只:
 *
 * ```text
 * excellent 24% · heaven 24% · profound 20% · spirit 16% · earth 16%
 * ```
 *
 * 境界 0 的玩家与境界 20 的玩家同一个池子、同一份概率 —— 刚入门就有四分之一
 * 的概率白捡一只**天品**灵兽(与神品只差一档)。
 *
 * 这与 `core/petWorldBand` 已立的那条纪律(「神品不许在神界提前开出」)是同一件事,
 * 只是那条只守了 r7 / r8 两档。
 *
 * ## 口径
 *
 * 品阶 rank 不许超过 `spirit.rank + floor(major / 3)` —— 每 3 境放一档。
 * 起步只给 `excellent` / `spirit`,境 3 放 `profound`,境 6 放 `earth`,境 9 放 `heaven`。
 * 这是**上限**不是门槛:低品阶仍可抽到,只是不再与高品阶同概率。
 *
 * 抽成纯函数是为了判据能直接调它(`core/petWorldBand.spec`),而不是在 spec 里
 * 重算一遍 —— 第 67 轮的教训:复刻实现公式的判据,实现改了它不会红。
 */
export function randomGiftPets(owned: ReadonlySet<string>, major: number) {
  const cap = qualityDef("spirit").rank + Math.floor(major / 3);
  return PETS.filter(
    (p) =>
      !owned.has(p.id) &&
      p.quality !== "immortal" &&
      p.quality !== "divine" &&
      qualityDef(p.quality).rank <= cap,
  );
}

/**
 * 际遇给丹的境界差衰减系数。比掉落那条(0.5)大,因为际遇的池子是**全池 99 味**
 * (含神品与可炼制的),衰减能真正改变分布:
 *
 * ```text
 *   K=0.5  境 20 高品阶 54.9%  同境/入门 = 0.65   ← 入门丹反而更重
 *   K=2    境 20 高品阶 66.8%  同境/入门 = 2.41   ← 取这个
 * ```
 */
export const EVENT_PILL_NEAR_DECAY = 2;

export function randomEventPill(major: number): string | null {
  const pool = PILLS.filter((p) => p.minRealm <= major);
  if (pool.length === 0) return null;
  return rng.weighted(
    pool,
    (p) =>
      100 /
      (1 + qualityDef(p.quality).rank * 2) /
      (1 + Math.max(0, major - p.minRealm) * EVENT_PILL_NEAR_DECAY),
  ).id;
}

export interface EventResolution {
  title: string;
  /** 这次际遇的档位 —— 由事件 id 经 eventTierOf 推出,不在这里另立判据 */
  eventTier: EventTier;
  outcomeText: string;
  lines: string[];
  /** 离线归来回执要单独说明的所得;资源类只说来源,不重抄总账数字 */
  notableLines: string[];
  /** 这次抉择真正产出的装备(含未入包、已化尘的件) */
  equipment: EventEquipmentGain[];
  /** 其中装备折算产生的器灵尘(含腾位旧件) */
  recycledDust: number;
  /** 其中实际折算掉的装备件数(含腾位旧件) */
  recycledEquipment: number;
}

export interface EventEquipmentGain {
  name: string;
  quality: QualityId;
  recycled?: boolean;
  /** 这一件的铭名(灵品以上才有,见 core/inscription)—— 归来卷轴与拾得提示共用 */
  inscription?: string;
}

/**
 * 事件结算走库的抉择层(见 packages/engine 的 choices):加权掷后果、逐条解释效果、
 * 回执照收;效果怎么解释仍是本作的事(下面那个 `interpret`)。
 */
interface EventApplyContext {
  tier: number;
  /** 解释器逐条结算时累计的实物件数;回执只有文案,数量得在结算当场记。 */
  itemGain: number;
  /** 离线归来卷轴要如实列出事件所得装备,不能只剩一句文案。 */
  equipment: EventEquipmentGain[];
  recycledDust: number;
  recycledEquipment: number;
  /** 离线归来回执要单独说明的所得;由实际结算分支决定,不看效果类型猜 */
  notableLines: string[];
}

export const CHOICES = createChoiceSystem<EventEffect, EventApplyContext>({
  interpret: (effect, ctx) => {
    const result = applyEffect(effect, ctx);
    if (!result) return null;
    ctx.itemGain += result.items;
    if (result.receipt) ctx.notableLines.push(result.receipt);
    return result.line;
  },
});

/** 本作的选项 → 库认的形状(只差一个"能不能选"的包装) */
export function asChoice(choice: EventChoice, tier: number): ChoiceDef<EventEffect> {
  return {
    label: choice.label,
    hint: choice.hint,
    isDefault: choice.isDefault,
    available: () => choiceAvailable(choice, tier),
    outcomes: choice.outcomes,
  };
}

/** 结算某个选项 */
export function resolveEventChoice(
  def: EventDef,
  choiceIdx: number,
  tier: number,
): EventResolution {
  const adventure = useAdventureStore();
  const player = usePlayerStore();
  const resources = useResourcesStore();
  const choice = def.choices[choiceIdx] ?? def.choices[0]!;
  // 会话账:际遇给的灵石 / 修为 / 实物 / 悟道逐次写进这一趟。
  // 结束总结与战斗面板都读这同一份,不能让事件收益只出现在弹窗里。
  const stoneBefore = { ...resources.spiritStone };
  const expBefore = { ...player.exp };
  const wudaoBefore = resources.wudao;
  const applyCtx: EventApplyContext = {
    tier,
    itemGain: 0,
    equipment: [],
    recycledDust: 0,
    recycledEquipment: 0,
    notableLines: [],
  };
  const receipt = CHOICES.resolve(asChoice(choice, tier), applyCtx, rng);
  const session = adventure.session;
  if (session) {
    adventure.setSession({
      ...session,
      stoneGain: add(session.stoneGain, subClamp(resources.spiritStone, stoneBefore)),
      expGain: add(session.expGain, subClamp(player.exp, expBefore)),
      itemGain: session.itemGain + applyCtx.itemGain,
      wudaoGain: session.wudaoGain + Math.max(0, resources.wudao - wudaoBefore),
    });
  }
  if (def.once) adventure.markEventSeen(def.id);
  collect("event", def.id);
  track("events");

  // Phase 34.2 奇缘:解了哪一程,就把那条链往前推一程;断了缘,直接记到尽头
  const chain = chainOfEvent(def.id);
  if (chain) {
    const ended = def.choices[choiceIdx]?.endsChain ?? false;
    player.setEventChain(
      chain.chain.id,
      // 断缘记负哨兵,与「走完」区分:奇缘录据此标「缘断」而非「已了」
      ended ? -chain.chain.stages.length : chain.stage + 1,
    );
  }

  // Phase 30.9 S3:记录事件记忆(完成的余波后,未来再遇时有机会触发余波文本)
  adventure.eventMemories = recordEvent(adventure.eventMemories, def.id, choiceIdx, Date.now());
  // Phase 31.1 机缘链:机缘选择记入世界记忆(取/弃,影响未来)
  if (def.id.startsWith("ft_")) {
    const isDefault = def.choices[choiceIdx]?.isDefault ?? false;
    recordFortuneChoice(def.id, isDefault ? "leave" : "take");
  }
  return {
    title: def.title,
    // 档位从事件 id 推 —— 三档的口径只在 core/eventTier 一处,这里不再判一遍
    eventTier: eventTierOf(def.id),
    outcomeText: receipt.text,
    lines: receipt.lines,
    notableLines: applyCtx.notableLines,
    equipment: applyCtx.equipment,
    recycledDust: applyCtx.recycledDust,
    recycledEquipment: applyCtx.recycledEquipment,
  };
}

/** 离线/超时自动按默认选项结算 */
export function autoResolveEvent(eventId: string, tier: number): EventResolution | null {
  const def = eventDef(eventId);
  if (!def) return null;
  // 三级兜底(默认且可选 → 第一条可选 → 第一条)由库回答,免得界面与离线各写一遍
  const idx = CHOICES.defaultIndex(
    def.choices.map((c) => asChoice(c, tier)),
    {
      tier,
      itemGain: 0,
      equipment: [],
      recycledDust: 0,
      recycledEquipment: 0,
      notableLines: [],
    },
  );
  return resolveEventChoice(def, idx, tier);
}
