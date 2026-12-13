/** 设置 */
import { defineStore } from "pinia";
import { ref } from "vue";
import { persistConfig } from "@/utils/storage";
import { asArray, asFiniteNumber, asRecord } from "@/utils/saveShape";

export const useSettingsStore = defineStore(
  "settings",
  () => {
    const sfxOn = ref(true);
    const musicOn = ref(true);
    /** 音量 0~100 */
    const musicVol = ref(50);
    const sfxVol = ref(70);
    /**
     * 减少动效 —— 默认值从**系统偏好**播种(prefers-reduced-motion)。
     *
     * style.css 的媒体查询只压得住 CSS 动画,战斗回放是 JS 驱动的
     * (CombatPanel/GauntletPanel 的 setInterval 逐行投入),只认这个应用内
     * 开关 —— 系统关了动效的人,若这里永远 false 起步,照样被迫逐条看战报。
     * 播种只在**无持久化档的首次创建**生效:pinia 持久化插件随后同步水合,
     * 老玩家显式存的 true/false 会盖掉这里的值,偏好不被系统改写。
     */
    const reduceMotion = ref(
      typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
        : false,
    );
    /**
     * 触感 —— 稀有报喜时震一下(见 ui/haptics)。
     *
     * 与 `sfxOn` **各自独立**:想听声不要震的(手机放桌上)、想要震不要声的
     * (深夜戴耳机)都常见。绑在同一个开关上,玩家就只能在两者间二选一。
     *
     * 实际震动还要同时满足「没开减少动效」—— 那个开关的语义是「别给我动的东西」,
     * 而震动比动画更直接作用在身体上。故调用方传的是 `hapticsOn && !reduceMotion`。
     */
    const hapticsOn = ref(true);
    /** 战报播放速度倍率 */
    const battleSpeed = ref<1 | 2 | 4>(1);
    /** 一键分解勾选的品质 rank 列表(持久化,免得每次重勾) */
    const decomposeRanks = ref<number[]>([0, 1]);
    /** 智能收纳(Phase 26):行囊自动去留规则(字段口径见 SmartKeepConfig,不另抄一份) */
    const smartKeep = ref<import("@/core/smartKeep").SmartKeepConfig>({
      enabled: false,
      minQuality: 3,
      minTier: 0,
      junkBelowLine: false,
      keepCoreAffix: true,
      keepComboPiece: true,
      keepPerfectRolls: true,
      keepSetPiece: true,
    });
    /** 是否已同意隐私政策(欢迎页勾选后记录,老档视为已同意) */
    const privacyAccepted = ref(false);
    /** 主题:跟随系统 / 日间 / 夜间 */
    const theme = ref<"auto" | "light" | "dark">("auto");
    /**
     * 上次导出存档的时间戳(0 = 从未导出)。设置页据此常驻一句「上次导出备份:…」,
     * 备份旧了而这一档又攒了东西时才提醒 —— 导出是丢档前唯一的保险,而它是个
     * 没人提醒就不会做的动作(见 core/saveBackup.ts)。
     */
    const lastExportAt = ref(0);
    /** iOS「添加到主屏幕」那张提示卡被玩家关掉过(关掉即不再出现,只劝一次) */
    const installNoticeDismissed = ref(false);
    /**
     * 遇事勿扰(玩家反馈「手动关闭际遇事件触发」):历练撞见际遇/机缘/奇缘时
     * 不再弹窗,按默认好愿当场结清 —— 奖励照拿、不卡战斗窗口(见 exploration 的 dnd 分支)。
     */
    const dndEvents = ref(false);

    /** 存档修复:设置项被写坏会让音量/战斗速度算出 NaN,或让主题类名失效 */
    function sanitize(): void {
      // 音量是 0~100 的整数,不是 0~1 —— 别照搬比例类的写法
      musicVol.value = Math.min(100, asFiniteNumber(musicVol.value, 50, 0));
      sfxVol.value = Math.min(100, asFiniteNumber(sfxVol.value, 70, 0));
      if (![1, 2, 4].includes(battleSpeed.value)) battleSpeed.value = 1;
      if (!["auto", "light", "dark"].includes(theme.value)) theme.value = "auto";
      /*
       * 布尔开关**只认真布尔**。字符串 "false" / 数字 0 / null 都是 truthy 或 NaN 的
       * 温床:消费方有的按 truthy 读、有的按 Number 读,同一屏就会「俱静」与「开 · 50」
       * 并排(见 ui/settingsDesk 的 active 与 label)。与下面两项同一纪律。
       */
      musicOn.value = musicOn.value === true;
      sfxOn.value = sfxOn.value === true;
      hapticsOn.value = hapticsOn.value === true;
      reduceMotion.value = reduceMotion.value === true;
      privacyAccepted.value = privacyAccepted.value === true;
      lastExportAt.value = asFiniteNumber(lastExportAt.value, 0, 0);
      installNoticeDismissed.value = installNoticeDismissed.value === true;
      dndEvents.value = dndEvents.value === true;
      decomposeRanks.value = asArray<number>(decomposeRanks.value).filter(
        (n) => typeof n === "number" && Number.isFinite(n),
      );
      const sk = asRecord<unknown>(smartKeep.value);
      /**
       * junkBelowLine 是新增项,老档没有这个字段 —— 拿"老档勾过一键分解档位"当迁移信号:
       * 那批玩家原本就期望线下之物无救(旧口径是勾选档一律回收),给他们保持手感;
       * 一旦落过盘,此后完全听玩家的。字段缺失才迁移,故只生效一次。
       */
      const legacyJunk = sk.junkBelowLine === undefined && decomposeRanks.value.length > 0;
      smartKeep.value = {
        enabled: sk.enabled === true,
        // 品质档位是全表九档(凡→神),不再只有灵/玄/地三个选项
        minQuality: Math.min(8, Math.floor(asFiniteNumber(sk.minQuality, 3, 0))),
        // 阶级下限:0 = 关;上限取区域表最高层级
        minTier: Math.min(32, Math.max(0, Math.floor(asFiniteNumber(sk.minTier, 0, 0)))),
        junkBelowLine: sk.junkBelowLine === undefined ? legacyJunk : sk.junkBelowLine === true,
        keepCoreAffix: sk.keepCoreAffix !== false,
        keepComboPiece: sk.keepComboPiece !== false,
        keepPerfectRolls: sk.keepPerfectRolls !== false,
        keepSetPiece: sk.keepSetPiece !== false,
      };
    }

    return {
      sfxOn,
      musicOn,
      musicVol,
      sfxVol,
      reduceMotion,
      hapticsOn,
      battleSpeed,
      decomposeRanks,
      smartKeep,
      privacyAccepted,
      theme,
      lastExportAt,
      installNoticeDismissed,
      dndEvents,
      sanitize,
    };
  },
  { persist: persistConfig("settings") },
);
