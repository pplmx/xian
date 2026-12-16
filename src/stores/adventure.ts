/** 历练状态 —— 区域解锁 / 历练会话 / 待处理事件 / 最近战报 */
import { defineStore } from "pinia";
import { computed, ref } from "vue";
import type { AdventureSession, LastBattleView } from "@/types";
import { persistConfig } from "@/utils/storage";
import { regionDef } from "@/data/regions";
import { ENGINE_WORLD } from "@/core/engineWorld";
import { BIAS_POOL } from "@/core/mortalBias";
import {
  MORTAL_WORLD_HISTORY_LIMIT,
  restoreMortalCleared,
  restoreMortalWorld,
  restoreMortalWorldHistory,
} from "@/core/mortalWorldShape";
import { gn } from "@/utils/gnum";
import {
  asFiniteNumber,
  asNumberRecord,
  asObjectOrNull,
  asRecord,
  asStringArray,
} from "@/utils/saveShape";

export const useAdventureStore = defineStore(
  "adventure",
  () => {
    const unlocked = ref<string[]>(["qingyun"]);
    /**
     * 本世之界(Phase 34)—— 这一世的世界气象。
     *
     * 由 mortalWorldGen 生成并过四门验收,转世时重新生成。
     * 目前只承载展示:让玩家在打第一场之前就知道「这一世不是上一世那一套」。
     * 实际历练仍走 REGIONS,两者通过 fromId 对应
     */
    const mortalWorld = ref<import("@/core/mortalWorldGen").MortalWorld | null>(null);
    /**
     * 最近四世的完整世界(不含当前)。
     *
     * 生成门要拿全部历史比新,而不是只跟上一世比;否则第三次转世起
     * 就可能撞回第一世。只留四世是存档体积与一轮偏向覆盖之间的取舍。
     */
    const mortalWorldHistory = ref<import("@/core/mortalWorldGen").MortalWorld[]>([]);
    /**
     * 最近至多五世（含当前）的资源偏向。
     *
     * 生成器只凭当前世界无法知道更早几世走过哪条产出路线；
     * 这份短历史让「五世覆盖全池」在真实换界与刷新后都能成立。
     */
    const mortalBiasHistory = ref<string[]>([]);
    /**
     * 本世已通的路线节点。
     *
     * 与 cleared(旧 REGIONS 通关记录)分开:本世路线的推进只认这里,
     * 转世换界时清空 —— 新的天地要从第一段重新走
     */
    const mortalCleared = ref<string[]>([]);
    const cleared = ref<string[]>([]);
    /**
     * 各地界的「已靖时刻」—— 妖气从这一刻起重新聚(见 core/regionRevival 的钟)。
     *
     * 为什么要单独记这个:已靖可能发生在**离线结算**里。离线普通战现在也会写入
     * regionStats(镇压进度与在线同源),但「已靖」本身是一次打交道,
     * 仍给它一个自己的、在 markCleared 里落下的时刻 —— 复聚钟认这一栏,
     * 不单靠最后一场战斗的 lastUpdateAt。
     */
    const clearedAt = ref<Record<string, number>>({});
    /**
     * 妖气复聚 —— 当前「旧主归来、尚未再靖」的地界(见 core/regionRevival)。
     *
     * 与 cleared 互斥:一地不在两处。它要落盘,因为"这块地现在还有没有旧主"是
     * 世界状态(玩家下次打开游戏得看到同一件事)。
     */
    const revived = ref<string[]>([]);
    /**
     * 各地界的**累计胜场** —— 区域之主的门槛认它,不是"这一趟"的连胜。
     *
     * 玩家实测:涉险(危险 ×2.1)/深入(×1.45)模式几乎刷不到首领,只有安稳能,
     * 于是下一片地界永远不开。根因是门槛绑在**单趟连胜**上 —— 而战败会结束整趟
     * (stopExploration('defeat')),连胜随之归零,难模式里输一场就全赔。
     * 首领该是"对这一地界熟到能叩门",不是"一趟不输" —— 故改成按地界累计。
     * 与 mortalCleared 一样随换世清空:换了天地,旧地界的门路要重新蹚。
     */
    const regionWins = ref<Record<string, number>>({});
    const session = ref<AdventureSession | null>(null);
    const pendingEventId = ref<string | null>(null);
    const pendingEventSince = ref(0);
    const seenOnceEvents = ref<string[]>([]);
    const lastBattle = ref<LastBattleView | null>(null);
    /**
     * 上一程历练的结账回执 —— 收兵那一刻的事实。
     *
     * 一场历练的全部总结原先只交给一条 2.6 秒的提示条(还常与成就/日课/任务挤在
     * 一起),错过就再也找不回来。而「这一趟值不值再来」「我算不算走完一次历练」
     * 正是玩家回头看时会问的。故留一份落盘的、可在历练页卷首查看的小结 ——
     * 纯读,不进任何结算。
     */
    const lastTrip = ref<import("@/types").TripSummary | null>(null);
    /** Phase 30.9 世界记忆:已完成事件的结果记录 */
    const eventMemories = ref<Record<string, import("@/types").EventMemory>>({});

    /** 存档修复:历练会话/解锁表/事件记忆被写坏会让历练页在渲染期抛错 */
    function sanitize(): void {
      unlocked.value = asStringArray(unlocked.value);
      if (unlocked.value.length === 0) unlocked.value = ["qingyun"];
      cleared.value = asStringArray(cleared.value);
      /**
       * 复聚表:只留表上认得、且此刻确实没靖的那些。两者同时出现(坏档或旧版本
       * 写坏)时以 cleared 为准 —— 「已靖」是更硬的事实,复聚只是它的反面。
       */
      revived.value = asStringArray(revived.value).filter(
        (id) => regionDef(id) !== undefined && !cleared.value.includes(id),
      );
      // 已靖时刻:只留此刻确实已靖的那些(与 cleared 同一份事实,不许多出一份)
      const clearedAtRaw = asNumberRecord(clearedAt.value, 0);
      const clearedAtNext: Record<string, number> = {};
      for (const id of cleared.value) {
        const at = clearedAtRaw[id];
        if (at !== undefined && at > 0) clearedAtNext[id] = at;
      }
      clearedAt.value = clearedAtNext;
      /**
       * 前置已靖 → 此地已开:补票(见 data/regions.unlockClosure)。
       *
       * 解锁从前是**事件式**的(击败那一刻写一次),而扩界会把新地界挂在早已被清掉的
       * 前置之后 —— 那种存档再也没机会等到那一次事件(那时的规矩是首领靖过便不复现)。放在这里补,
       * 是因为读档修形是唯一的入口:开局(engine.start → sanitizeOfflineInputs)与
       * 导入存档都会过它,玩家不需要做任何事。
       */
      applyUnlockClosure();
      // 累计胜场:形状不对就修成"全是有限非负数",坏值一律归零(它决定首领何时出现)
      const winsRaw = asRecord<unknown>(regionWins.value);
      const wins: Record<string, number> = {};
      for (const [id, n] of Object.entries(winsRaw)) {
        const v = Math.floor(asFiniteNumber(n, 0, 0));
        if (v > 0) wins[id] = v;
      }
      regionWins.value = wins;
      session.value = asObjectOrNull<AdventureSession>(session.value);
      /**
       * 历练会话是引擎每 tick 都要读的活状态:endsAt/nextBattleAt 若为 NaN,
       * 历练会永远不停(或立刻结束);regionId 认不得则整场都取不到区域。
       * 故除形状外,值也要修 —— 认不得的区域直接结束会话,不硬撑。
       */
      if (session.value) {
        const s = session.value;
        const regionOk = !!regionDef(s.regionId);
        const endsAt = asFiniteNumber(s.endsAt, 0, 0);
        if (!regionOk || endsAt <= 0) {
          session.value = null;
        } else {
          session.value = {
            ...s,
            mode:
              s.mode === "deep" || s.mode === "risky" || s.mode === "prolonged" ? s.mode : "normal",
            startedAt: asFiniteNumber(s.startedAt, 0, 0),
            endsAt,
            nextBattleAt: asFiniteNumber(s.nextBattleAt, 0, 0),
            wins: Math.floor(asFiniteNumber(s.wins, 0, 0)),
            losses: Math.floor(asFiniteNumber(s.losses, 0, 0)),
            events: Math.floor(asFiniteNumber(s.events, 0, 0)),
            itemGain: Math.floor(asFiniteNumber(s.itemGain, 0, 0)),
            wudaoGain: Math.floor(asFiniteNumber(s.wudaoGain, 0, 0)),
            dustGain: Math.floor(asFiniteNumber(s.dustGain, 0, 0)),
            // 两个 GNum 累加器经 gn() 归一:null/原始数字/坏对象一律归零。
            // 漏掉这步的话,损坏档首胜时 exploration 的 add(s.stoneGain,…) 会在 .m 上炸,
            // 被 tickSafe 吞掉后每场胜利都抛、历练永久卡死
            stoneGain: gn(s.stoneGain),
            expGain: gn(s.expGain),
          };
        }
      }
      pendingEventId.value = typeof pendingEventId.value === "string" ? pendingEventId.value : null;
      pendingEventSince.value = asFiniteNumber(pendingEventSince.value, 0, 0);
      seenOnceEvents.value = asStringArray(seenOnceEvents.value);
      // 战报的 loot 是新增栏:形状不对就清成空表,别让损坏档在战报渲染里炸
      const lb = asObjectOrNull<LastBattleView>(lastBattle.value);
      lastBattle.value = lb
        ? { ...lb, loot: lb.loot === undefined ? undefined : asStringArray(lb.loot) }
        : null;
      eventMemories.value = asRecord(eventMemories.value);
      /**
       * 结账回执:旧档没有这一栏(undefined),不当成坏档 —— 它只是「还没有上一程」。
       * 有值时才修形状:缺字段退回安全默认,免得一行坏数据让历练页渲染期抛错。
       */
      const tripRaw = asObjectOrNull<import("@/types").TripSummary>(lastTrip.value);
      lastTrip.value = tripRaw
        ? {
            regionName: typeof tripRaw.regionName === "string" ? tripRaw.regionName : "",
            reason:
              tripRaw.reason === "defeat" || tripRaw.reason === "complete"
                ? tripRaw.reason
                : ("manual" as const),
            at: asFiniteNumber(tripRaw.at, 0, 0),
            battles: asFiniteNumber(tripRaw.battles, 0, 0),
            record: typeof tripRaw.record === "string" ? tripRaw.record : "",
            haul: typeof tripRaw.haul === "string" ? tripRaw.haul : "",
            events: asFiniteNumber(tripRaw.events, 0, 0),
            counted: tripRaw.counted === true,
          }
        : null;
      const hadMortalWorld = mortalWorld.value !== null && mortalWorld.value !== undefined;
      const restoredWorld = restoreMortalWorld(mortalWorld.value);
      mortalWorld.value = restoredWorld;
      mortalWorldHistory.value = restoreMortalWorldHistory(mortalWorldHistory.value, restoredWorld);
      mortalCleared.value = restoreMortalCleared(mortalCleared.value, restoredWorld);
      // 没有世界栏是旧档兼容路径;但原本有世界却修不回来,说明旧世界已作废,
      // 叩门胜场也必须随世界一起清零,不能挂到下一次生成的新世界。
      if (hadMortalWorld && !restoredWorld) regionWins.value = {};
      const biasHistory = asStringArray(mortalBiasHistory.value).filter((bias) =>
        BIAS_POOL.includes(bias as (typeof BIAS_POOL)[number]),
      );
      const worldBias = mortalWorld.value?.bias;
      const currentBias =
        typeof worldBias === "string" && BIAS_POOL.includes(worldBias as (typeof BIAS_POOL)[number])
          ? worldBias
          : null;
      if (currentBias && biasHistory.at(-1) !== currentBias) biasHistory.push(currentBias);
      mortalBiasHistory.value = biasHistory.slice(-BIAS_POOL.length);
    }

    const sessionActive = computed(() => session.value !== null);
    const currentRegion = computed(() =>
      session.value ? regionDef(session.value.regionId) : undefined,
    );

    function setSession(s: AdventureSession | null): void {
      session.value = s;
    }

    /**
     * 按不变量补齐解锁表(前置已靖 → 此地已开),返回**这一次新开的**那些。
     *
     * 在线(击败前置之首)与读档(补票)两条路都过这一个方法 —— 规则只写一处,
     * 免得下次扩界时其中一条又忘了走(那正是这次这个 bug 的形状)。
     */
    function applyUnlockClosure(): string[] {
      const before = new Set(unlocked.value);
      // 补票的不变量由库的副本系统实现(只补该补的、保留不认识的历史 id、幂等)
      const next = ENGINE_WORLD.dungeons.prereqClosure(unlocked.value, cleared.value);
      unlocked.value = next;
      return next.filter((id) => !before.has(id));
    }

    function markCleared(regionId: string): boolean {
      if (cleared.value.includes(regionId)) return false;
      cleared.value = [...cleared.value, regionId];
      // 已靖即起钟:妖气从这一刻重新聚(离线斩首也走这里,故离线也认得这个起点)
      clearedAt.value = { ...clearedAt.value, [regionId]: Date.now() };
      // 再靖:这处地界的「妖气复聚」随之收掉(它不再等旧主归来,而是已经归过了)
      if (revived.value.includes(regionId))
        revived.value = revived.value.filter((id) => id !== regionId);
      return true;
    }

    /**
     * 妖气复聚:该地界不再「已靖」,旧主归来(见 core/regionRevival)。
     *
     * 只动这两项:镇压资格(suppressQualified)是永久的 —— 松开镇压由 core 那边
     * 单独做,玩家一键就能把收益接回来,复聚不构成对挂机的惩罚。
     */
    function markRevived(regionId: string): boolean {
      if (revived.value.includes(regionId)) return false;
      cleared.value = cleared.value.filter((id) => id !== regionId);
      const nextAt = { ...clearedAt.value };
      delete nextAt[regionId];
      clearedAt.value = nextAt;
      revived.value = [...revived.value, regionId];
      return true;
    }

    /** 记一场胜 —— 区域之主的门槛按这个累计,与"这一趟"无关 */
    function addRegionWins(regionId: string, n = 1): void {
      if (n <= 0) return;
      regionWins.value = { ...regionWins.value, [regionId]: (regionWins.value[regionId] ?? 0) + n };
    }

    /** 某地界的累计胜场(界面与结算都读它,不各自再数一遍) */
    function winsIn(regionId: string): number {
      return regionWins.value[regionId] ?? 0;
    }

    function setPendingEvent(id: string | null, now: number): void {
      pendingEventId.value = id;
      pendingEventSince.value = id ? now : 0;
    }

    function shiftTimedState(pausedMs: number): void {
      if (pausedMs <= 0) return;
      const next: Record<string, number> = {};
      for (const [id, at] of Object.entries(clearedAt.value)) {
        next[id] = at > 0 ? at + pausedMs : at;
      }
      clearedAt.value = next;
      // Auto-resolve is now - pendingEventSince > 120s. Pause skips the
      // modal; if this stamp stays put, resume immediately picks for you.
      if (pendingEventSince.value > 0) pendingEventSince.value += pausedMs;
    }

    function markEventSeen(id: string): void {
      if (!seenOnceEvents.value.includes(id)) {
        seenOnceEvents.value = [...seenOnceEvents.value, id];
      }
    }

    /**
     * 记下最近一战。传 null 表示「这一程还没有交过手」——
     * 起新一趟时 core/exploration 会清掉它,战局面板才不会挂着上一趟的敌人与胜负。
     */
    function recordBattle(view: LastBattleView | null): void {
      lastBattle.value = view;
    }

    /** 记下这一程的结账回执(只在收兵时写一次) */
    function setLastTrip(summary: import("@/types").TripSummary | null): void {
      lastTrip.value = summary;
    }

    /**
     * 把一世世界放进前尘与生成去重历史。
     *
     * 正常换界由 setMortalWorld 自动归档上一世;但转世掷界失败时,当前世界要先清掉,
     * 不能因此从历史里消失 —— 否则前尘少一世,下一次生成还可能把它当成没发生过。
     */
    function archiveMortalWorld(world: import("@/core/mortalWorldGen").MortalWorld | null): void {
      if (!world) return;
      const kept = mortalWorldHistory.value.filter((past) => past.seed !== world.seed);
      mortalWorldHistory.value = [...kept, world].slice(-MORTAL_WORLD_HISTORY_LIMIT);
    }

    function setMortalWorld(w: import("@/core/mortalWorldGen").MortalWorld | null): void {
      const previous = mortalWorld.value;
      if (w) {
        mortalWorldHistory.value = mortalWorldHistory.value.filter((past) => past.seed !== w.seed);
        if (previous && previous.seed !== w.seed) archiveMortalWorld(previous);
      }
      mortalWorld.value = w;
      const validBias = w && BIAS_POOL.includes(w.bias as (typeof BIAS_POOL)[number]);
      if (w && validBias && (previous?.seed !== w.seed || previous?.bias !== w.bias)) {
        mortalBiasHistory.value = [...mortalBiasHistory.value, w.bias].slice(-BIAS_POOL.length);
      }
      // 换界即换路:本世进度不跨界继承
      mortalCleared.value = [];
      // 门路也是本世的:换一片天地,旧地界的叩门资格不再作数
      regionWins.value = {};
      /*
       * 换界即换路(第二十一轮 D21-2):旧 REGIONS 的 cleared/clearedAt/unlocked/revived
       * 也是本世进度 —— 只清 mortalCleared 会让旧已靖留在新世界里,新路线同 fromId
       * 的首领永不再出、advanceRoute 也不跑(已靖提前 return),整条新路卡在 0 段。
       * 只有「真的换了一界」(previous 存在且 seed 变了)才清:首次生成世界要保留
       * 老存档的旧解锁链(路线只追加可达性,不收回旧链已给出的权限)。
       */
      if (w && previous && previous.seed !== w.seed) {
        cleared.value = [];
        clearedAt.value = {};
        unlocked.value = ["qingyun"];
        revived.value = [];
      }
    }

    /** 标记本世某节点已通;已通过则返回 false */
    function markNodeCleared(nodeId: string): boolean {
      if (mortalCleared.value.includes(nodeId)) return false;
      mortalCleared.value = [...mortalCleared.value, nodeId];
      return true;
    }

    return {
      mortalWorld,
      mortalWorldHistory,
      archiveMortalWorld,
      mortalBiasHistory,
      mortalCleared,
      regionWins,
      setMortalWorld,
      markNodeCleared,
      unlocked,
      cleared,
      clearedAt,
      revived,
      session,
      pendingEventId,
      pendingEventSince,
      seenOnceEvents,
      lastBattle,
      lastTrip,
      setLastTrip,
      eventMemories,
      sessionActive,
      currentRegion,
      setSession,
      applyUnlockClosure,
      markCleared,
      markRevived,
      addRegionWins,
      winsIn,
      setPendingEvent,
      markEventSeen,
      shiftTimedState,
      recordBattle,
      sanitize,
    };
  },
  { persist: persistConfig("adventure") },
);
