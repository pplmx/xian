/**
 * GameEngine —— 游戏心跳
 * 所有推进均基于时间戳差值,切后台/休眠/关闭均不丢进度
 */
import { gn, mulN } from "@/utils/gnum";
import type { SmallResourceId } from "@/types";
import {
  ACTIVE_STAMP_MS,
  AGE_YEARS_PER_HOUR,
  OFFLINE_MIN_SECONDS,
  TICK_MS,
} from "@/data/constants";
import { useGameStore } from "@/stores/game";
import { usePlayerStore } from "@/stores/player";
import { routeCultGain, routeQiGain } from "@/stores/apexCultivation";
import { useResourcesStore } from "@/stores/resources";
import { useDongfuStore } from "@/stores/dongfu";
import { useCultivationStore } from "@/stores/cultivation";
import { useAdventureStore } from "@/stores/adventure";
import { tickExploration, stopExploration } from "./exploration";
import { settleOffline, sanitizeOfflineInputs } from "./offline";
import { checkStateAchievements, rolloverDailyIfNeeded } from "./progress";
import {
  mayTriggerEnlightenment,
  mayTriggerRetreatEnlightenment,
  mayTriggerCaveEvent,
  shiftEarlyGameWindows,
} from "./earlyGameService";
import { settleSuppressedRegions } from "./suppress";
import { studyTick, seedLoreIfNeeded } from "./loreService";
import { syncLearnedGongfa } from "./gongfaService";
import { flushSaveWrites } from "@/utils/storage";
import { enginePaused, pauseElapsedMs, setEnginePaused } from "./enginePause";
import { beatHeartbeat } from "./heartbeat";
import { notify } from "./notify";
import { expiredBuffNames as expiredBuffNamesOf } from "./engineBuffs";
import { buffDef } from "@/data/buffs";
import { setDeathDialog } from "./uiPort";
import { formatDuration } from "@/utils/format";
import { recordRuntimeDiagnostic, summarizeError } from "./diagnostics";
import { SECS_PER_HOUR } from "@/data/constants";

export { enginePaused } from "./enginePause";

const PERIODIC_CHECK_SEC = 30;
/** 墙钟小幅校正不打扰玩家;真正能让人察觉的回拨才提示 */
const CLOCK_ROLLBACK_NOTICE_SEC = 5;
/** 同一类引擎异常连续发生时,诊断照常累计次数,但 toast 最多每分钟一次 */
const ENGINE_ERROR_NOTICE_MS = 60_000;

class GameEngine {
  private timer: number | undefined;
  private lastTickAt = 0;
  private lastStampAt = 0;
  private periodicAccum = 0;
  private deathAnnounced = false;
  private lastErrorNoticeAt = 0;

  start(): void {
    const now = Date.now();
    const game = useGameStore();
    try {
      sanitizeOfflineInputs();
      // 旧存档补种:把过去凭丹炉等级"能炼"的方子折算成掌握度(幂等)
      if (game.started) seedLoreIfNeeded();
      // 先翻日再结算离线:跨午夜归来时,离线收益记入"归来之日"的日课,
      // 而不是先攒进昨日 delta(可能顺手领走昨日未领奖励)再被 rollover 重置
      rolloverDailyIfNeeded();
      // 旧档可能在统一入口上线前直接习得功法:启动时补齐图鉴与修习计数
      if (game.started) syncLearnedGongfa();
      if (game.started && game.lastActiveAt > 0) {
        settleOffline(now);
      }
    } catch (err) {
      this.reportError("engine.offline", "离线结算异常", err);
    }
    /**
     * 老档/导入档的境界与计数可能早已满足成就,却停在旧版本没触发过补扫。
     * 若等到首次周期检查,直接打开名号页会先看到「尚差 0」却仍「未获得」。
     * 启动链路在首帧前补一次,名号与成就才有同一份当下事实。
     *
     * 单独兜底:进度补扫失败不该连心跳一起拦下 —— 玩家至少还能继续玩,
     * 诊断里也才能留下准确的 engine.progress 来源。
     */
    if (game.started) {
      try {
        checkStateAchievements();
      } catch (err) {
        this.reportError("engine.progress", "启动进度补扫异常", err);
      }
    }
    /*
     * 读进来的是一份**已死**的存档时,往生那一关要补开。
     *
     * `checkDeath` 的第一行是 `if (player.dead …) return` —— 它只在「寿元刚够」
     * 那一瞬负责把玩家判死并开卷,而 `deathAnnounced` 与 `ui.deathDialog` 都是
     * **内存态**(不落盘)。于是:玩家寿终的那一刻没关页面 → 正常;但若在那一刻
     * 之前就关掉(或崩溃、或换了设备),下次读档 `dead` 已经是 true,
     * `checkDeath` 直接返回,`deathAnnounced` 也还是 false 却永远轮不到它 -
     *
     * 实测(390×844,夹具 `player.dead = true`):首页顶栏写着「陨落」,
     * 而全页没有任何 `[role="dialog"]`,也没有任何「往生 / 转世」入口 ——
     * 这一世已经结束,玩家却既不能继续也不能重开。这是彻底的死局。
     *
     * 补在启动链路里,与成就补扫同一个位置、同一套兜底:它只负责把**已经**
     * 成立的事实(dead)对应的那一屏补开,不改任何存档字段。
     */
    if (game.started && usePlayerStore().dead && !this.deathAnnounced) {
      this.deathAnnounced = true;
      setDeathDialog(true);
    }
    game.stampActive(now);
    this.lastTickAt = now;
    this.lastStampAt = now;

    if (this.timer === undefined) {
      this.timer = window.setInterval(() => this.tickSafe(), TICK_MS);
    }
    document.addEventListener("visibilitychange", this.onVisibility);
    window.addEventListener("beforeunload", this.onUnload);
  }

  stop(): void {
    if (this.timer !== undefined) {
      window.clearInterval(this.timer);
      this.timer = undefined;
    }
    document.removeEventListener("visibilitychange", this.onVisibility);
    window.removeEventListener("beforeunload", this.onUnload);
  }

  private onVisibility = (): void => {
    const game = useGameStore();
    if (document.visibilityState === "hidden") {
      if (!enginePaused.value) game.stampActive(Date.now());
      // 盖完时间戳再刷盘。storage 模块也监听了 visibilitychange,但它注册得更早,
      // 先跑完就轮到这里盖章,那一次盖章会留在待刷队列里没人写
      flushSaveWrites();
    } else {
      this.tickSafe();
    }
  };

  private onUnload = (): void => {
    useGameStore().stampActive(Date.now());
    flushSaveWrites();
  };

  private tickSafe(): void {
    try {
      this.tick();
    } catch (err) {
      /*
       * 失败的一拍也可能已经改了一半状态。基准必须推平到当下:
       * 留在失败前会让下一拍重算同一段(重复推进),持续报错还会把累计差值
       * 推过 OFFLINE_MIN_SECONDS,恢复时误走离线结算。游玩时长基准同理。
       */
      const now = Date.now();
      this.lastTickAt = now;
      this.lastStampAt = now;
      this.reportError("engine.tick", "Tick 异常", err);
    }
  }

  /**
   * 心跳里的异常被 catch 后不会进全局 errorHandler —— 从前它们只落在控制台,
   * 手机的设置页诊断与导出存档里一个字都没有。这里把同一处故障接进现有留档,
   * 并给玩家一次可行动提示;连续坏拍只累计诊断次数,不让 toast 每秒刷屏。
   */
  private reportError(info: string, label: string, err: unknown): void {
    console.error(`[引擎] ${label}`, err);
    recordRuntimeDiagnostic({
      info,
      message: summarizeError(err),
      route: typeof location === "undefined" ? "" : location.hash,
    });
    const now = Date.now();
    if (
      this.lastErrorNoticeAt > 0 &&
      now >= this.lastErrorNoticeAt &&
      now - this.lastErrorNoticeAt < ENGINE_ERROR_NOTICE_MS
    ) {
      return;
    }
    this.lastErrorNoticeAt = now;
    notify("引擎推进异常,已记入设置页诊断;若持续出现,请先导出存档", "warn");
  }

  private tick(): void {
    const game = useGameStore();
    const now = Date.now();
    if (enginePaused.value) {
      // 暂停期间只推平时间基准,不结算、不写档
      this.lastTickAt = now;
      return;
    }
    if (!game.started) {
      this.lastTickAt = now;
      return;
    }
    const dt = (now - this.lastTickAt) / 1000;
    if (dt <= 0) {
      /**
       * 同一毫秒两拍(可见性回调撞上 interval)不必推进;墙钟倒退则是另一回事 ——
       * 基准留在未来会让往后每一拍都算出负数、提前返回,心跳要停到墙钟自己追平为止
       * (手改时间 / NTP 校正之后,修为、灵气、建筑、历练会一起停)。
       * 回拨时把三枚基准一起挪到当下,游戏从回拨后的时钟接着走;那一刻的差值为负,
       * 本来就没有可结算的时长,故不补也不发归来账,但大幅回拨要告诉玩家发生了什么。
       */
      if (dt < 0) {
        console.warn("[引擎] 墙钟回拨,心跳基准重设", Math.round(-dt), "秒");
        this.lastTickAt = now;
        this.lastStampAt = now;
        game.stampActive(now);
        if (-dt >= CLOCK_ROLLBACK_NOTICE_SEC) {
          notify(
            `系统时间向后调整了约 ${formatDuration(-dt)},已按新时钟继续;这段不计离线收益`,
            "warn",
          );
        }
      }
      return;
    }

    if (dt > OFFLINE_MIN_SECONDS) {
      // 长时间停摆(休眠/后台冻结):走离线结算。与 start 同理,先翻日再结算,
      // 冻结跨午夜恢复时离线收益归"归来之日"。结算留在 try 内:一旦中途抛错,
      // 也要把 this.lastTickAt 推平 —— 否则下一 tick 会重算同一条长停摆差、整段离线
      // 反复发赏,资源就翻倍了(见 settleOffline 的账在/store 写入是边走边记)。
      rolloverDailyIfNeeded();
      try {
        settleOffline(now);
      } catch (err) {
        this.reportError("engine.offline", "离线结算异常", err);
      }
      /**
       * 离线结算可能在缺席中途判死(寿元走尽,见 core/offline 的 lifespanSec)。
       * `checkDeath` 对「已经死了」直接返回,故这条补口与 `start()` 里那条同形:
       * 少了它,玩家会看到顶栏「陨落」却没有任何往生入口 —— 正是 design.md
       * 记录过的那次死局,只是换成了「页面挂在后台跨过寿限」这条更常见的路径。
       */
      if (usePlayerStore().dead && !this.deathAnnounced) {
        this.deathAnnounced = true;
        setDeathDialog(true);
      }
      /**
       * 缺席时段**只走离线这本账**,不再进 `totalPlaySec` —— 故这里把盖章基准
       * 一并推平。漏了这一步,下面那个盖章块会用 `now - lastStampAt` 把整段
       * 缺席时长补进游玩时长:标签页留在后台一晚,回来白得 8 小时,
       * 而关掉页面重开一秒不记。同一段缺席两套账。
       *
       * `totalPlaySec` 不是纯统计字段:天时、值日宿、际遇概率都从它派生
       * (DEC-120:序号只由游戏内时长决定、不碰现实时间)。补进去的那 8 小时
       * 等于凭空换掉半轮天时 —— 而这恰恰是「挂机不该换天」要防的事。
       */
      this.lastStampAt = now;
      // 活跃时刻照常刷新(它服务的是「下次 start 该结算多久」与落盘节流),
      // 只是不再把这段时长记成游玩时长 —— 两件事本来就该分开走。
      game.stampActive(now);
    } else {
      this.advance(dt, now);
    }
    this.lastTickAt = now;
    beatHeartbeat();

    if (now - this.lastStampAt >= ACTIVE_STAMP_MS) {
      game.addPlayTime((now - this.lastStampAt) / 1000);
      game.stampActive(now);
      this.lastStampAt = now;
    }
  }

  private advance(dt: number, now: number): void {
    const game = useGameStore();
    const player = usePlayerStore();
    const resources = useResourcesStore();
    const dongfu = useDongfuStore();
    const cultivation = useCultivationStore();

    if (!player.dead) {
      // 天时已并入 finalStats.mods(player store),修炼/灵气/战斗/掉落/渡劫全链路生效,
      // 这里不再手动乘 weatherCult/weatherQi,否则与 mods 中的天时重复叠加
      // 修为增长
      // 满级之后这一笔走大道熔真(见 core/apexCultivation):同一笔修为只走一边
      routeCultGain(mulN(gn(player.cultPerSec), dt));
      // 灵气恢复 —— 满级之后存满溢出的那部分走大道熔真(见 stores/apexCultivation)
      const qiBefore = resources.qi;
      const qiRegen = player.qiRegenPerSec * dt;
      resources.setQi(resources.qi + qiRegen, player.qiCapValue);
      // 存满之后新回的这部分是溢出,走熔真(入参是本拍回复量,不是前后差值)
      routeQiGain(qiBefore, qiRegen);
      // 建筑产出:dongfu 只算数,记进资源账是这一步的事(见 dongfu.produce 的说明)
      for (const [key, whole] of Object.entries(dongfu.produce(dt))) {
        resources.addSmall(key as SmallResourceId, whole as number);
      }
      // Buff 过期 —— 在线掉速不能无提示:到期的那一拍，把名字通报一声，
      // 与离线「归来明账」同一份过期名(见 engineBuffs.expiredBuffNames)。
      // 起点用 lastTickAt:上一拍还活着、这一拍才到期 = 这次掉速的直接原因。
      const expiredNames = expiredBuffNamesOf(cultivation.buffs, this.lastTickAt, now);
      /*
       * 闭关**出关**这一拍 —— 在 prune 之前问，因为"刚结束"这件事只有这一刻知道。
       * 与战斗那条 8% 分开算，理由见 `mayTriggerRetreatEnlightenment`。
       *
       * 时点放在这里而不是 `startRetreat` 那一侧:闭到一半弹窗会把 5 分钟切成两段，
       * 而"出关时有所悟"才是这个设定的样子。
       */
      const retreatJustEnded = expiredNames.includes(buffDef("retreat")?.name ?? "闭关");
      cultivation.pruneBuffs(now);
      if (expiredNames.length > 0) {
        notify(`${expiredNames.join("、")} 的效果已结束`, "info");
      }
      if (retreatJustEnded) mayTriggerRetreatEnlightenment(player.major);
      // 历练推进
      tickExploration(now, game.totalPlaySec);
      // Phase 28: 悟道顿悟触发(修炼时随机)
      mayTriggerEnlightenment();
      // Phase 30: 镇压区域被动收益
      settleSuppressedRegions(dt);
      // Phase 32.3: 藏经阁日夜翻检,学问自己在长
      studyTick(dt);
      // 寿元流逝
      player.addAge((dt / SECS_PER_HOUR) * AGE_YEARS_PER_HOUR);
      this.checkDeath();
    }

    this.periodicAccum += dt;
    if (this.periodicAccum >= PERIODIC_CHECK_SEC) {
      this.periodicAccum = 0;
      rolloverDailyIfNeeded();
      checkStateAchievements();
      // Phase 28/29: 洞府巡游触发(每日一次)
      mayTriggerCaveEvent();
    }
  }

  private checkDeath(): void {
    const player = usePlayerStore();
    const adventure = useAdventureStore();
    if (player.dead || player.age < player.lifespanMax) {
      return;
    }
    player.markDead();
    if (adventure.session) stopExploration("manual");
    if (!this.deathAnnounced) {
      this.deathAnnounced = true;
      setDeathDialog(true);
      notify("油尽灯枯,大限已至……", "warn");
    }
  }

  /** 转世后复位死亡提示 */
  resetDeathFlag(): void {
    this.deathAnnounced = false;
  }

  /** 暂停心跳(如重置确认弹窗期间):不结算、不写档;入停前记录一次活跃时刻 */
  pause(): void {
    if (enginePaused.value) return;
    const now = Date.now();
    useGameStore().stampActive(now);
    setEnginePaused(true);
  }

  resume(): void {
    if (!enginePaused.value) return;
    const now = Date.now();
    this.shiftWallClocks(pauseElapsedMs(now));
    this.lastTickAt = now;
    this.lastStampAt = now;
    useGameStore().stampActive(now);
    setEnginePaused(false);
  }

  /**
   * In-flight deadlines are wall-clock. Pause skips settle, so every stamp
   * that would otherwise expire on Date.now() must slide forward — otherwise
   * a reset-confirm dialog can eat a buff, a hexagram, a region event, or a
   * 60s enlightenment window the player never "spent".
   */
  private shiftWallClocks(pausedMs: number): void {
    if (pausedMs <= 0) return;
    const adventure = useAdventureStore();
    const session = adventure.session;
    if (session) {
      adventure.setSession({
        ...session,
        endsAt: session.endsAt + pausedMs,
        nextBattleAt: session.nextBattleAt + pausedMs,
      });
    }
    useCultivationStore().shiftBuffEnds(pausedMs);
    usePlayerStore().shiftTimedState(pausedMs);
    useAdventureStore().shiftTimedState(pausedMs);
    shiftEarlyGameWindows(pausedMs);
  }
}

export const engine = new GameEngine();
