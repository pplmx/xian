/** 任务 / 成就 / 称号 / 图鉴 / 计数器 */
import { QUALITIES } from "@/data/qualities";
import { defineStore } from "pinia";
import { computed, ref } from "vue";
import type { CollectionCategory, CounterKey } from "@/types";
import { persistConfig } from "@/utils/storage";
import type { CodexMoment } from "@/ui/codexMoment";
import { MAIN_QUESTS } from "@/data/quests";
import { ACHIEVEMENTS } from "@/data/achievements";
import { artifactDef } from "@/data/artifacts";
import { equipmentTemplate } from "@/data/equipment";
import { eventDef } from "@/data/events";
import { gongfaDef } from "@/data/gongfa";
import { petDef } from "@/data/pets";
import { pillDef } from "@/data/pills";
import { talentDef } from "@/data/talents";
import { titleDef } from "@/data/titles";
import {
  asFiniteNumber,
  asNumberRecord,
  asObjectOrNull,
  asRecord,
  asStringArray,
} from "@/utils/saveShape";
import type { StoredDaily } from "@/core/engineDailies";
import { dailyShapeOf, dailyStateOf, rolloverDailyBoard } from "@/core/engineDailies";

function uniqueKnown(ids: string[], exists: (id: string) => boolean): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    if (!exists(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

function withEntry<T>(map: Record<string, T>, key: string, value: T): Record<string, T> {
  return { ...map, [key]: value };
}

/**
 * 日课已达成层级的合法上界 —— 与 `core/progress.ts` 的 `playerTier()` 封顶一致。
 *
 * `playerTier()` 是 `Math.min(20, major×2+1+(sub≥5 ? 1 : 0))`，真实落盘值恒在
 * `[1, 20]`。坏档可能写入小数或 1e308；不夹会让已成行文案出现指数套指数的读数。
 */
const MAX_DAILY_DONE_TIER = 20;

function prunedMoments(ids: readonly string[], rawMoments: unknown): Record<string, CodexMoment> {
  const raw = asRecord(rawMoments);
  const next: Record<string, CodexMoment> = {};
  for (const id of ids) {
    const v = raw[id];
    if (!v || typeof v !== "object") continue;
    const life = asFiniteNumber((v as { life?: unknown }).life, 0, 0);
    const age = asFiniteNumber((v as { age?: unknown }).age, 0, 0);
    if (life >= 1) next[id] = { life: Math.floor(life), age: Math.floor(age) };
  }
  return next;
}

export const useQuestsStore = defineStore(
  "quests",
  () => {
    const counters = ref<Partial<Record<CounterKey, number>>>({});
    /**
     * 持有过的最高装备品质 rank —— **只增不减**。
     *
     * 品质型成就读的是「曾得过哪一档」,而此前那个读数每次从 `inventory.items`
     * 现算:分解掉那一件,进度条就跟着倒退,同一屏还会与「已达成」打脸
     * (见 core/qualityPeak 的注释)。与 `player.reincarnation.peakMajor`
     * (历世最远那一境)同一条规矩:一次性事实只记高,不跟着当下走。
     *
     * 旧档没有这一栏 —— sanitize 时按当前持有回填一次(见下方),不编更高的值。
     */
    const peakQualityRank = ref(0);
    const achieved = ref<string[]>([]);
    /** 各成就达成那一刻的掉落层级(灵石实发=该 tier 折实;成就页据此重排不掉价) */
    const achievedTiers = ref<Record<string, number>>({});
    const mainIdx = ref(0);
    const daily = ref<StoredDaily & { doneTiers?: Record<string, number>; apex?: boolean }>({
      date: "",
      base: {},
      done: [],
      doneTiers: {},
    });
    const titlesOwned = ref<string[]>([]);
    const collections = ref<Record<CollectionCategory, string[]>>({
      equip: [],
      gongfa: [],
      pill: [],
      artifact: [],
      pet: [],
      event: [],
      talent: [],
    });
    /** 图鉴收录时刻,键为 `${category}:${id}`(旧档已收录条目无记录) */
    const collectedAt = ref<Record<string, number>>({});
    /**
     * 收录那一刻的**世界内**读数:第几世、活到几岁(见 ui/codexMoment)。
     *
     * 从前图鉴页脚写的是 `new Date(ts)` 格式化出来的机房时间 —— 全作唯一一处露出现实
     * 世界的钟,还带时区(同一份存档在东八区与 UTC 会读到不同日期)。历法本身不用发明:
     * 第几世与年岁这两枚事实早就有了,记下来就是道历。
     *
     * 旧档没有这一栏 —— 那些条目照实说「早年收录」,不按现在的年岁往回编。
     */
    const collectedMoment = ref<Record<string, { life: number; age: number }>>({});
    /** 每一枚称号得手时的道历(见 ownTitle)。旧档里没有这一项的称号照实说「早年收录」 */
    const titleMoments = ref<Record<string, { life: number; age: number }>>({});
    /** 每一只灵兽结缘时的道历(见 recordPetCompanion)。与称号同一份口径 */
    const petMoments = ref<Record<string, { life: number; age: number }>>({});
    /**
     * 图鉴「新得」的界:上次打开图鉴的时刻。收录发生在界后的条目挂「新」,
     * 打开图鉴(markCollectionSeen)把界推进到此刻 —— 新韵只这一遍见(见 quests.spec 图鉴新得)。
     */
    const lastCollectionViewAt = ref(0);
    /**
     * 唤作过伴的灵兽 —— 灵兽册「曾相伴/相伴中」档的唯一来源。
     * 由 player.setPet 唤伴时记档;暂别/换伴都不除名,册上留的是"此世同行过"。
     */
    const petCompanions = ref<string[]>([]);

    /** 存档修复:计数/图鉴表被写坏会让成就判定与图鉴页在渲染期抛错 */
    function sanitize(): void {
      counters.value = asNumberRecord(counters.value, 0);
      /*
       * 品质峰值:夹回合法档位。旧档没有这一栏(读到 0)时按**当前持有**回填一次 ——
       * 照实说「我记得的就这么多」,不按成就反推一个更高的值。
       * 之后的抬升由 noteQualityPeak 在拾得时写,分解不再让它回落。
       */
      peakQualityRank.value = Math.max(
        0,
        Math.min(
          Math.max(0, QUALITIES.length - 1),
          Math.trunc(asFiniteNumber(peakQualityRank.value, 0, 0)) || 0,
        ),
      );
      achieved.value = uniqueKnown(asStringArray(achieved.value), (id) =>
        ACHIEVEMENTS.some((a) => a.id === id),
      );
      achievedTiers.value = Object.fromEntries(
        Object.entries(asNumberRecord(achievedTiers.value, 0)).filter(
          ([id, t]) => ACHIEVEMENTS.some((a) => a.id === id) && t > 0,
        ),
      );
      // 主线完成态下标 == length(首页「主线已尽」)要原样保留;从前 maxIdx 多减 1 会把完成态
      // 钳回最后一条,读档后周期 checkMainQuest(条件恒真)又重发终章赏 —— 每次读档重复入账。
      const maxIdx = Math.max(0, MAIN_QUESTS.length);
      mainIdx.value = Math.min(Math.floor(asFiniteNumber(mainIdx.value, 0, 0)), maxIdx);
      const d = asObjectOrNull<{
        date?: unknown;
        base?: unknown;
        done?: unknown;
        doneTiers?: unknown;
        apex?: unknown;
      }>(daily.value);
      const done = asStringArray(d?.done);
      const rawTiers = asNumberRecord(d?.doneTiers, 0);
      const doneTiers: Record<string, number> = {};
      for (const [id, tier] of Object.entries(rawTiers)) {
        if (!done.includes(id)) continue;
        const clamped = Math.min(MAX_DAILY_DONE_TIER, Math.floor(tier));
        if (clamped > 0) doneTiers[id] = clamped;
      }
      daily.value = {
        date: typeof d?.date === "string" ? d.date : "",
        base: asNumberRecord(d?.base, 0),
        done,
        doneTiers,
        ...(typeof d?.apex === "boolean" ? { apex: d.apex } : {}),
      };
      titlesOwned.value = uniqueKnown(asStringArray(titlesOwned.value), (id) => !!titleDef(id));
      /*
       * 称号道历只保留仍然到手的那些 —— 但不补造:旧档里已到手的称号
       * 没有这一对读数,照实说「早年收录」,不假装是这一世得的。
       */
      titleMoments.value = prunedMoments(titlesOwned.value, titleMoments.value);
      petCompanions.value = uniqueKnown(asStringArray(petCompanions.value), (id) => !!petDef(id));
      /*
       * 灵兽道历与称号同一口径:只保留仍在谱上、值读得出的时刻;坏值一律丢,
       * **不补造**(旧档没有这一栏就继续没有)。
       *
       * 它是持久化表,而 `buildLifeChronicle` / 名号页直接对它 `Object.entries`
       * 与下标 —— 写成 null/数组时修仙录「行年」与名号页灵兽谱会在渲染期抛错。
       * 与 `titleMoments` 同一套修形:只清坏值,不替任何一只灵兽编时刻。
       */
      petMoments.value = prunedMoments(petCompanions.value, petMoments.value);
      // 收录表同样只留认得的 id 并去重 —— 坏档里的未知 id 会让图鉴与成就判定各数一遍
      const cats = asRecord<string[]>(collections.value);
      collections.value = {
        equip: uniqueKnown(asStringArray(cats.equip), (id) => !!equipmentTemplate(id)),
        gongfa: uniqueKnown(asStringArray(cats.gongfa), (id) => !!gongfaDef(id)),
        pill: uniqueKnown(asStringArray(cats.pill), (id) => !!pillDef(id)),
        artifact: uniqueKnown(asStringArray(cats.artifact), (id) => !!artifactDef(id)),
        pet: uniqueKnown(asStringArray(cats.pet), (id) => !!petDef(id)),
        event: uniqueKnown(asStringArray(cats.event), (id) => !!eventDef(id)),
        talent: uniqueKnown(asStringArray(cats.talent), (id) => !!talentDef(id)),
      };
      const keptKeys = new Set<string>();
      for (const [cat, ids] of Object.entries(collections.value)) {
        for (const id of ids) keptKeys.add(`${cat}:${id}`);
      }
      const nextAt: Record<string, number> = {};
      for (const [key, ts] of Object.entries(asNumberRecord(collectedAt.value, 0))) {
        if (keptKeys.has(key) && ts > 0) nextAt[key] = Math.floor(ts);
      }
      collectedAt.value = nextAt;
      /*
       * 世界内读数跟着收录表一起修形:认不得的键、坏值一律丢掉 ——
       * 宁可让那一条退回「早年收录」,也不要印出「第 NaN 世 · NaN 岁」。
       */
      const nextMoment: Record<string, { life: number; age: number }> = {};
      for (const [key, value] of Object.entries(asRecord(collectedMoment.value))) {
        if (!keptKeys.has(key) || !value || typeof value !== "object") continue;
        const life = asFiniteNumber((value as { life?: unknown }).life, 0, 0);
        const age = asFiniteNumber((value as { age?: unknown }).age, 0, 0);
        if (life < 1) continue;
        nextMoment[key] = { life: Math.floor(life), age: Math.floor(age) };
      }
      collectedMoment.value = nextMoment;
      // 灵兽两本账对齐（D2）：收录时刻与结缘时刻互相补齐，旧档不再「已收录无时刻」
      for (const id of collections.value.pet) {
        const key = `pet:${id}`;
        const fromCodex = collectedMoment.value[key];
        const fromPet = petMoments.value[id];
        if (fromCodex && !fromPet) petMoments.value = { ...petMoments.value, [id]: fromCodex };
        if (fromPet && !fromCodex) {
          collectedMoment.value = { ...collectedMoment.value, [key]: fromPet };
        }
      }
      // 「新得」的界:坏值洗回 0;为 0 即老档尚无此字段 —— 播种把界抬到此刻,
      // 已收录的一律不算新得,免得老玩家一开图鉴整页假新。播种后恒 > 0,天然只此一遍
      lastCollectionViewAt.value = Math.floor(asFiniteNumber(lastCollectionViewAt.value, 0, 0));
      if (lastCollectionViewAt.value === 0) lastCollectionViewAt.value = Date.now();
    }

    /**
     * 某一条的**首次收录**时刻；没记过（老存档 / 未收录）返回 0。
     *
     * `collectedAt` 那张表的键是 `category:id` 的拼串，界面不该自己拼 ——
     * 拼错一次就静默拿到 0，而 0 看起来像「没收录过」。
     */
    function collectedAtOf(category: string, id: string): number {
      const ts = collectedAt.value[`${category}:${id}`];
      return typeof ts === "number" && Number.isFinite(ts) && ts > 0 ? ts : 0;
    }

    /** 收录时刻落在「上次打开图鉴」之后才挂「新」(无时间戳一律非新)。
     * category 收 string:图鉴的 CodexCat.key 就是字符串,与 CollectionCategory 同字面量而非同型。 */
    function isEntryNew(category: string, id: string): boolean {
      const ts = collectedAt.value[`${category}:${id}`];
      return typeof ts === "number" && ts > lastCollectionViewAt.value;
    }

    /**
     * 「收藏册里还有没看过的新得」—— 给抽屉外面那几处用。
     *
     * 收藏页自己算过一遍(它手里有完整的目与条目清单),但人物页那张「藏珍与成就」
     * 卡没有那份清单 —— 它只知道成就进度与图鉴收集数,那都是**累计值**,
     * 不说明「有没有新的」。缺了这个信号,玩家在人物页看到「图鉴 12/60」,
     * 不知道那 12 里有没有刚刚才得的。
     *
     * 判法不必照搬条目标识:collectedAt 只在**首次收录**时写时间戳,
     * 故「有没有任一条的时间晚于上次打开」即可,与 isEntryNew 同一条界。
     * 这样它不依赖任何清单,谁都能调。
     */
    const hasCollectionNew = computed(() => {
      const seenAt = lastCollectionViewAt.value;
      return Object.values(collectedAt.value).some((ts) => typeof ts === "number" && ts > seenAt);
    });

    /** 打开图鉴 = 当前已收录这一批都看过了:界推进到此刻 */
    function markCollectionSeen(): void {
      lastCollectionViewAt.value = Date.now();
    }

    const currentMainQuest = computed(() => MAIN_QUESTS[mainIdx.value]);

    function counter(key: CounterKey): number {
      return counters.value[key] ?? 0;
    }

    function inc(key: CounterKey, n = 1): void {
      counters.value = { ...counters.value, [key]: (counters.value[key] ?? 0) + n };
    }

    function hasAchieved(id: string): boolean {
      return achieved.value.includes(id);
    }

    /** 整份写回成就表(解锁的判定与去重在 core/engineUnlocks) */
    function setAchieved(ids: readonly string[]): void {
      achieved.value = [...ids];
    }

    /**
     * 记一笔「见过这一档」。
     *
     * 只增不减:与 peakRealm 同一条规矩 —— 分解、转世、清空背包都不让它回落。
     * 调用点只有一处(拾得装备时),与 `notePeak` 同一条纪律:
     * 抬升只在一个地方写,两个调用点就是两本账。
     */
    function noteQualityPeak(rank: number): void {
      const next = Math.max(0, Math.min(Math.max(0, QUALITIES.length - 1), Math.trunc(rank) || 0));
      if (next <= peakQualityRank.value) return;
      peakQualityRank.value = next;
    }

    /** 记下某成就达成时的掉落层级 —— 成就页「实发额」按它重排,不再随当前层级漂移 */
    function recordAchievedTier(id: string, tier: number): void {
      achievedTiers.value = { ...achievedTiers.value, [id]: tier };
    }

    function advanceMain(): void {
      mainIdx.value += 1;
    }

    /** 整份写回主线下标(链的推进结果一次落账) */
    function setMainIndex(index: number): void {
      mainIdx.value = Math.max(0, Math.floor(index));
    }

    /**
     * 授一枚称号,并记下得它的那一刻。
     *
     * 图鉴每一条都有「第 N 世 · M 岁」的收录读数,而称号一直只有个 id 数组 ——
     * 玩家有一排功名,却分不出哪个是刚才得的、哪个是上一世就挂在那里的。
     * 这是同一类事实,故用同一份道历(见 ui/codexMoment),不另写一套历法。
     */
    /*
     * `moment` 由**调用方**给,本 store 不读 player —— 原先自己 `usePlayerStore()`,
     * 于是 `quests 与 player` 互相依赖(实测 importCycles 里那 4 个环之一)。
     * 道历要的只是「第几世 + 这一世几岁」两个数,调用方本来就握着自己,
     * 传进来即可;那一步不必绕回 store 去问。
     */
    function ownTitle(id: string, moment: CodexMoment | null): boolean {
      if (titlesOwned.value.includes(id)) return false;
      titlesOwned.value = [...titlesOwned.value, id];
      // 老档回填没有那一刻：留空让年谱说「早年收录」，不编一个当前道历（B-backfill）
      if (moment) titleMoments.value = withEntry(titleMoments.value, id, moment);
      return true;
    }

    function collect(
      category: CollectionCategory,
      id: string,
      moment: CodexMoment | null,
    ): boolean {
      const list = collections.value[category];
      if (list.includes(id)) return false;
      const key = `${category}:${id}`;
      collections.value = { ...collections.value, [category]: [...list, id] };
      collectedAt.value = { ...collectedAt.value, [key]: Date.now() };
      // 道历读数取自玩家自身:第几世与这一世活到几岁,都是已有事实,不另记一份钟
      // 旧档回填传 null：不补造时刻，图鉴/行年会照实写「早年收录」
      if (moment) {
        collectedMoment.value = withEntry(collectedMoment.value, key, moment);
        // 灵兽册与名号页/行年读同一份结缘时刻：收录即入 petMoments，不再等首次唤伴（D2）
        if (category === "pet" && !petMoments.value[id]) {
          petMoments.value = withEntry(petMoments.value, id, moment);
        }
      }
      return true;
    }

    /** 唤伴即记档:同一只只记一次,暂别/换伴都不清 */
    /**
     * 记一只灵兽入谱,并记下结缘的那一刻。
     *
     * 与称号(ownTitle)、图鉴(collect)同一类事实:何时得到它的。
     * 转世会把灵兽清零(见 player.rebirth),故谱上每一只都是**这一世**结的缘 ——
     * 但玩家记不住这一点,二十只并排时没有时间读数就分不出哪只是刚遇见的。
     */
    function recordPetCompanion(id: string, moment: CodexMoment): void {
      if (!id || petCompanions.value.includes(id)) return;
      petCompanions.value = [...petCompanions.value, id];
      // 收录时已记过结缘时刻就保留那一刻；只有旧档缺时刻才用首次唤伴补
      if (!petMoments.value[id]) petMoments.value = withEntry(petMoments.value, id, moment);
    }

    /**
     * 转世：灵兽随皮囊散去（D1）—— 收录凭据、相伴名录、结缘时刻与图鉴道历一起清。
     * 下一世要与新的灵兽重新相识，旧兽不能再靠 collections.pet 被唤回。
     */
    function resetPetsForRebirth(): void {
      collections.value = { ...collections.value, pet: [] };
      petCompanions.value = [];
      petMoments.value = {};
      const next: Record<string, { life: number; age: number }> = {};
      for (const [key, moment] of Object.entries(collectedMoment.value)) {
        if (!key.startsWith("pet:")) next[key] = moment;
      }
      collectedMoment.value = next;
      const nextAt: Record<string, number> = {};
      for (const [key, ts] of Object.entries(collectedAt.value)) {
        if (!key.startsWith("pet:")) nextAt[key] = ts;
      }
      collectedAt.value = nextAt;
    }

    /**
     * 换期:把此刻的计数器记成本期基准。
     * 幂等由库保证(同一期再叫一次不会把当天已攒的进度清掉 —— 心跳每次都问"该换期了吗")。
     */
    function rolloverDaily(period: string, atMaxRealm = false): void {
      /*
       * `atMaxRealm` 由调用方给,本 store 不读 player —— 与 `moment` 同一条纪律
       * (见上面那段注释):store 只算账,状态由外面递进来。
       */
      const prev = daily.value;
      const next = dailyShapeOf(
        rolloverDailyBoard(dailyStateOf(prev), counters.value, period, atMaxRealm),
      );
      /*
       * 同一期是幂等空操作(库原样返回上一期账),此时 `done` 仍在原位 —— 不能
       * 把 `doneTiers` 清掉,否则已成行失去达成时层级,退回当前境界重定价。
       * 只有期号真的变化,或本轮把 `done` 清空时,才一并清空旧层级记录。
       */
      const samePeriod = next.date === prev.date;
      const apex = samePeriod ? prev.apex : atMaxRealm;
      daily.value = {
        ...next,
        doneTiers: samePeriod && next.done.length > 0 ? { ...prev.doneTiers } : {},
        // 同一期换期是幂等空操作，板块也保持今日开盘时那一块；
        // 跨日才按当下是否满级选常规/满级板（B18：换板当天不再多领一条）
        ...(apex !== undefined ? { apex } : {}),
      };
    }

    /** 整份写回每日账(结算结果一次落账) */
    function setDailyState(state: StoredDaily): void {
      daily.value = {
        ...state,
        doneTiers: { ...daily.value.doneTiers },
        apex: daily.value.apex,
      };
    }

    /** 记录每笔日课达成时的掉落层级 —— 已成行按那一刻的赏格折实,不随当前境界漂移 */
    function recordDailyTiers(ids: string[], tier: number): void {
      const next = { ...daily.value.doneTiers };
      for (const id of ids) next[id] = tier;
      daily.value = { ...daily.value, doneTiers: next };
    }

    return {
      counters,
      achieved,
      achievedTiers,
      mainIdx,
      daily,
      titlesOwned,
      titleMoments,
      collections,
      collectedAt,
      collectedAtOf,
      collectedMoment,
      lastCollectionViewAt,
      isEntryNew,
      hasCollectionNew,
      markCollectionSeen,
      currentMainQuest,
      counter,
      inc,
      hasAchieved,
      setAchieved,
      peakQualityRank,
      noteQualityPeak,
      recordAchievedTier,
      advanceMain,
      setMainIndex,
      ownTitle,
      collect,
      recordPetCompanion,
      resetPetsForRebirth,
      petCompanions,
      petMoments,
      rolloverDaily,
      setDailyState,
      recordDailyTiers,
      sanitize,
    };
  },
  { persist: persistConfig("quests") },
);
