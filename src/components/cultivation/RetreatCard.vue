<template>
  <!-- Phase 28 闭关:5 分钟 +150% 修炼,期间禁止历练(数值唯一来源 = buffs.ts retreat + earlyGameService) -->
  <!-- 开始那瞬整行一闪(与洞府建筑账行升级同款 card-flash)——「这件事发生在我这条账上」 -->
  <article
    class="cultivation-action cultivation-action--retreat"
    :class="retreatFlash ? 'card-flash' : ''"
    data-cultivation-action="retreat"
    @animationend.self="retreatFlash = false"
  >
    <header class="cultivation-action__head">
      <span class="cultivation-action__mark" aria-hidden="true">静</span>
      <div class="cultivation-action__heading">
        <div class="cultivation-action__title-row">
          <h3 class="cultivation-action__title">闭 关</h3>
          <span v-if="retreating" class="cultivation-action__status tabular">
            闭关中 · <span class="countdown-slot">{{ formatCountdown(retreatRemaining) }}</span>
          </span>
        </div>
        <p class="cultivation-action__lede">封洞静坐,换一段更快的行功;期间不能外出历练。</p>
      </div>
    </header>
    <div class="cultivation-action__body">
      <p class="cultivation-action__copy">
        <!--
          文案里的时制要与真实时长对得上:闭关只有 5 分钟,一炷香却是 30 分钟 ——
          拿"一炷香"说 5 分钟,玩家按古语理解会以为半小时,那就成了撒谎。
        -->
        静坐片刻({{ retreatMinutes }} 分钟),修炼速度
        {{ formatSignedPercent(retreatPct, 0) }};闭关期间无法外出历练。
      </p>
      <button
        v-if="!retreating"
        type="button"
        class="cultivation-action__primary"
        data-cultivation-primary-action="retreat"
        @click="beginRetreat"
      >
        闭关 · {{ retreatMinutes }}分钟 修炼 {{ formatSignedPercent(retreatPct, 0) }}(期间无法历练)
      </button>
      <!-- 闭关该收多少就摊多少:照现倍率折算 base,不只在定性「+150%」上打转。
           只在未闭关头展示为**前瞻**;闭关中现速率已含 +150%,再折算一遍会重复叠加,故撤。
           「闭关后」后面不许写「每秒」—— formatRate 自带「/秒」,两句都写就印成
           「闭关后每秒 ≈ 4.034亿/秒」。那一笔「约多收」是**五分钟的总量**,
           走 formatGN 报数,不借速率的单位(借了就成了「503.6亿/秒 修为」)。 -->
      <p v-if="!retreating" class="cultivation-action__forecast tabular">
        闭关后 ≈ {{ formatRate(retreatPerSec) }}(现 {{ formatRate(player.cultPerSec) }})·{{
          retreatMinutes
        }}分钟约多收 {{ formatGN(retreatExtra) }} 修为
      </p>
      <!--
        出关时可能有悟 —— 第 365 轮给闭关补了第二个顿悟入口(出关时掷一次),
        而它此前**只在手册里写着**,界面一个字都没有。AGENTS.md 的
        「让看不见的机制可见」要管的正是这种事:该露的都要露进界面。

        它改变的是「什么时候闭关」这个决策,而不只是"多一份奖励":
          不知道   闭关 = 什么时候缺修为什么时候点
          知道     闭关 = 一个可能带回来点什么的选择(前期 35%)

        概率**现算**(`retreatEnlightenChance` → EARLY_EVENT_DECAY 同一条曲线),
        不手抄 35% —— 与这张卡里「时长与加成取自 buffs.ts」同一条纪律。

        到了不会再出的境界(元婴之后)这一行自动消失:留一条永远不会发生的
        承诺,比不说更糟。

        「在线」两个字是 B21 补的:出关顿悟只在**在线那一拍**掷 —— 引擎在 buff
        过期的那一拍调 `mayTriggerRetreatEnlightenment`,而离线结算只记「闭关期间
        增益到期」、不掷。闭关整整 5 分钟,切后台 / 关页再回来是常态路径,
        不说明「在线」,这句话就是给离线的空头承诺(离线出关暂不掷:产品取舍,
        见 docs/verification/invariants.md 的 B21)。
      -->
      <p
        v-if="!retreating && retreatEnlightenRate > 0"
        class="cultivation-action__forecast"
        data-retreat-enlighten
      >
        在线出关时约
        {{ formatPercent(retreatEnlightenRate, 0) }} 携带顿悟(与历练偶遇同一套选项)<span
          v-if="retreatEnlightenFades"
          >· 前期才有, 境界越高越少</span
        >
      </p>
      <!--
        顿悟还有多久可再触发（第 412 轮）。

        `enlightenmentAt` 是频次闸（5 分钟），实测这个数在界面上出现过 **0 次** ——
        玩家只知道「顿悟是随机的」，不知道「现在能不能碰上」。而这两件事的体感相反：

          冷却中     等下去有意义，但还要等
          冷却已过   每一拍都在掷（8% × 境界存在感）

        前一种等下去就有，后一种要一直等，而它们在界面上长得一模一样。
        这与第 410 轮的共同事件、第 411 轮的寿元构成是同一个形状。

        只在冷却中显示 —— 已经可触发时再说一句「可再顿悟」，与上面那行「在线出关时约 N%」
        叠在一起，会把「随时可能」写成一个待办。
      -->
      <p
        v-if="!retreating && enlightenCooldownMs > 0"
        class="cultivation-action__forecast tabular"
        data-enlighten-cooldown
      >
        顿悟尚需
        <span class="countdown-slot">{{ formatCountdown(enlightenCooldownSec) }}</span> 方可再遇
      </p>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { usePlayerStore } from "@/stores/player";
import { useUiStore } from "@/stores/ui";
import {
  enlightenmentCooldownMs,
  isRetreating,
  startRetreat,
  getRetreatRemainingSec,
  retreatEnlightenChance,
} from "@/core/earlyGameService";
import { cultSpeedAfterExtra, modOf } from "@/core/statsCalc";
import { buffDef } from "@/data/buffs";
import { formatPercent, formatSignedPercent } from "@/utils/format";
import { formatCountdown, formatGN, formatRate } from "@/utils/format";
import { useGameNow } from "@/composables/useGameNow";

const player = usePlayerStore();
const ui = useUiStore();

// Phase 28 闭关:状态与倒计时接 earlyGameService(buff 为真相源,重载后依旧可信)
const retreating = computed(() => isRetreating());
// 显示心跳(useGameNow,1s 心跳、gameNow() 同源):totalPlaySec 只每 5 秒
// (ACTIVE_STAMP_MS)被引擎加一次,分秒倒计时会 5 秒一跳 —— 换它之后秒针顺走;
// 暂停冻结/恢复顺延与 shiftBuffEnds 同一条语义,判定链(getRetreatRemainingSec)不读它,照旧
const nowMs = useGameNow();
const retreatRemaining = computed(() => {
  void nowMs.value;
  return getRetreatRemainingSec();
});
/**
 * 闭关的时长与加成取自 buffs.ts 的 retreat 本体(不在这里手抄 5 分钟 / +150%)。
 * 之前注释写着"数值唯一来源 = buffs.ts",但文案里的数字是手打的 —— 改常数就会撒谎。
 */
const retreatDef = buffDef("retreat");
const retreatMinutes = Math.round((retreatDef?.durationSec ?? 0) / 60);
/*
 * 存**比例**而不是百分数,格式化交给 `formatPercent`。
 *
 * 原先这里是 `Math.round(x * 100)` 再在模板里手写 `%` —— 那等于在视图里重做了一遍
 * `formatPercent` 的全部工作,却没有它的边界处理(上溢、`-0%` 印成「-0%」、去尾零)。
 * 同一张屏上其他百分比都走 `formatPercent`,只有这一处不同,精度也会分叉。
 */
const retreatPct = retreatDef?.mods.cultivationSpeed ?? 0;
/**
 * 闭关该收多少:不能只按「现在每秒 ×2.5」—— 那会在已有聚气丹等速度增益时虚高。
 * 闭关给修为速度 ×(1+现倍率+retreat 的 1.5),故按现倍率折算 base 再乘,才是真值。
 * 现倍率与宿主的 cultMultiplier 同源(都读 modOf(finalStats.mods, "cultivationSpeed"))。
 */
const retreatPerSec = computed(() => {
  const r = retreatDef?.mods.cultivationSpeed ?? 0;
  const mod = modOf(player.finalStats.mods, "cultivationSpeed");
  const mult = 1 + mod;
  if (!(mult > 0)) return player.cultPerSec;
  // 走与结算同一道软阈值折算（core/statsCalc）：不能只写 mult + r，
  // 那样会绕过 CULT_SPEED_SOFT_CAP_T，前瞻比真实多 7% 左右。
  return (player.cultPerSec * (1 + cultSpeedAfterExtra(mod, r))) / mult;
});
/** 躺这 5 分钟,比照常多收多少修为 */
const retreatExtra = computed(
  () => (retreatPerSec.value - player.cultPerSec) * (retreatDef?.durationSec ?? 0),
);
/**
 * 一次闭关出顿悟的概率（百分数，已按境界衰减）。
 *
 * 直接读 `retreatEnlightenChance` —— 它内部乘 `EARLY_EVENT_DECAY`，
 * 故元婴之后为 0，模板那一行随之消失。不在这里另算一遍衰减。
 */
const retreatEnlightenRate = computed(() => retreatEnlightenChance(player.major));

/**
 * 顿悟的频次闸还剩多久（第 412 轮加的；第 415 轮修了一个单位错误）。
 *
 * 读 `core/earlyGameService` 的 `enlightenmentCooldownMs` —— 与结算那道闸
 * 同一个算式，不在这里另写一遍「300000」。那个数若改了，这一行跟着变。
 *
 * ## 那个单位错误：这一行曾经永远不出现
 *
 * 初版写的是 `enlightenmentCooldownMs(nowMs.value * 1000)`。
 * 而 `useGameNow()`（这个变量名里的 `Sec` 是**误名**）返回的是
 * `gameNow()` = `Date.now()`，即**毫秒**。多乘 1000 之后：
 *
 * ```text
 *   真实 now      1794838638298
 *   传进去的       1794838638298000   （大 1000 倍）
 *   剩余 = at + 300000 − 那个数  ≈ −1.79e15
 *   → 夹成 0 → v-if 恒假 → 那一行从来没有出现过
 * ```
 *
 * 而第 412 轮的判据全都绿着：它查的是「界面上有 data-enlighten-cooldown」
 * 「插值形态对不对」「用的是 gameNowMs」—— **三条都在查字，没有一条在查数**。
 * 这正是第 393/398/410 轮反复撞到的那个形状，只是这次穿在一件更隐蔽的外衣上：
 * 连「用对了钟」这条判据本身，都把变量名里的 `Sec` 当成了真单位。
 *
 * 修法：不乘。并让变量名如实（`nowTick`），免得下一个人再信一次那个 `Sec`。
 */
const enlightenCooldownMs = computed(() => {
  void nowMs.value; // 建立对 1 秒心跳的依赖，让它自己重算
  return enlightenmentCooldownMs(nowMs.value);
});
const enlightenCooldownSec = computed(() => Math.ceil(enlightenCooldownMs.value / 1000));
/**
 * 这个概率还会不会再降 —— 用来决定要不要加那句「前期才有，境界越高越少」。
 *
 * 只在**还会降**的时候说:已经是最高档（炼气）时那句话多余，而到了归零那一境
 * 整行都不出（`v-if` 上的 `> 0`），故不必在别处再判一次。
 */
const retreatEnlightenFades = computed(
  () => retreatEnlightenChance(player.major + 1) < retreatEnlightenChance(player.major),
);

function beginRetreat(): void {
  if (startRetreat()) {
    ui.toast("你封洞闭关,心不外骛", "info");
  }
}
/** 闭关开始那瞬卡片一闪(Watch 到 retreating 真值成立;5 分钟一到整卡随之回落,不再闪) */
const retreatFlash = ref(false);
watch(
  () => retreating.value,
  (nv, ov) => {
    if (nv && !ov) retreatFlash.value = true;
  },
);
</script>
