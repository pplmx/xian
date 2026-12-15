<template>
  <Teleport to="body">
    <Transition name="reveal">
      <div v-if="visible" class="root-overlay">
        <!-- 背景光晕 -->
        <div class="root-bg-orb root-bg-1" />
        <div class="root-bg-orb root-bg-2" />

        <!-- 上升粒子(灵根探查的气息) -->
        <div v-if="animating" class="root-particles">
          <div v-for="i in 20" :key="i" class="root-particle" />
        </div>

        <!-- 检测中心:三层反向旋转光环 + 核心 -->
        <div class="root-orb" :class="{ animating: animating }">
          <div class="root-core">
            <!-- 轮换期间显灵根名,定格后显真实灵根 -->
            <span class="root-name" :style="{ color: currentColor }">{{ currentName }}</span>
          </div>
          <div class="root-ring ring-r1" />
          <div class="root-ring ring-r2" />
          <div class="root-ring ring-r3" />
        </div>

        <!--
          鉴定结果必须说给读屏:全屏定格是核心结果播报,却对屏幕阅读器完全无声
          (动画期间 pointer-events:none、无 aria-live)。这边藏一块 polite 播报区,
          定格那一瞬(animating=false)把真名念出来 —— 别让视障玩家看完一屏动画
          仍不知道测出了哪条根。
        -->
        <p aria-live="polite" class="sr-only">
          <template v-if="!animating">{{ settleText }}</template>
        </p>

        <!-- 检测文字 -->
        <div v-if="animating" class="root-text">
          <p class="root-title">正在测定灵根……</p>
          <p class="root-temp" :style="{ color: currentColor }">{{ currentName }}</p>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { ref, computed, onUnmounted } from "vue";
import { LINGGEN_GRADES as GRADES } from "@/core/linggenGen";
import { gameClock } from "@/composables/useGameClock";
import { useSettingsStore } from "@/stores/settings";
import { reducedMotionActive } from "@/ui/motionPrefs";

const visible = ref(false);
const animating = ref(false);
const settings = useSettingsStore();

/** 当前轮换位置(轮换中随机,结束时定格为真实灵根;必须用 ref 才能触发 computed 重算) */
const cycleIdx = ref(0);
/** 轮换表的收表函数(gameClock 收口:暂停冻结)与整组定时器的收束 */
let stopCycle: (() => void) | null = null;
let stopTimers: (() => void) | null = null;
/** 卸载后不再回填定时器,也不再回调 onDone(防路由切换后仍被 2200ms 定时器推回首页) */
let unmounted = false;

/**
 * 兜底色 —— 只在 GRADES 里找不到对应灵根时用(理论上不该发生)。
 *
 * 为什么是字面值而不是 var(--stage-gold):这三处走的是 `:style` 绑定的
 * **颜色字符串**,不是 CSS 规则里的声明,`var()` 在这里拼不出可用值。
 * 故与 style.css 的 --stage-gold 保持同值(暗场金),两处要一起改。
 */
const STAGE_GOLD = "#c9a959";

const currentName = computed(() =>
  animating.value ? (GRADES[cycleIdx.value]?.name ?? "?") : realName,
);
const currentColor = computed(() =>
  animating.value ? (GRADES[cycleIdx.value]?.color ?? STAGE_GOLD) : realColor,
);
/** 读屏播报的定稿句(动画未完时为空,不抢读) */
const settleText = computed(() => (animating.value ? "" : `灵根鉴定完毕:${realName}`));

/** 真实灵根(结束时定格显示) */
let realName = "?";
let realColor = STAGE_GOLD;

/** 展示灵根鉴定动画:随机闪现所有灵根品阶,结束时定格真实 gradeName */
function show(gradeName: string, onDone?: () => void): void {
  if (unmounted) return; // 卸载后不再起新一轮动画
  // 重入防御:上一轮动画还没走完就被再次调用时,先清掉旧定时器,
  // 否则旧的 100ms interval 与 2200ms doneTimeout 会脱离本轮直接失控
  // (旧 interval 永远不清,持续每 100ms 改写 cycleIdx)。
  if (stopTimers) stopTimers();
  stopTimers = null;
  realName = gradeName;
  // 灵根品阶越高颜色越亮(从 GRADES 里找真实灵根对应的颜色)
  realColor = GRADES.find((g) => g.name === gradeName)?.color ?? STAGE_GOLD;
  visible.value = true;
  if (reducedMotionActive(settings.reduceMotion)) {
    // 减少动效：不闪品阶、不拖 2.2s，定格真容后立刻交还操作（D2）
    animating.value = false;
    const leave = setTimeout(() => {
      visible.value = false;
      if (!unmounted) onDone?.();
    }, 0);
    stopTimers = () => clearTimeout(leave);
    return;
  }
  animating.value = true;
  // 随机闪现所有灵根品阶(100ms 一次,约 20 次后显出真容)
  // gameClock(暂停冻结)收口:这是建号流程里的演出,心跳若停着演出也跟着停,
  // 手写 interval 不再另起一份(与 useNow / 事件轮询同一出处)。
  stopCycle = gameClock(() => {
    cycleIdx.value = Math.floor(Math.random() * GRADES.length);
  }, 100);
  const doneTimeout = setTimeout(() => {
    stopCycle?.();
    // 定格:显示真实灵根(animating=false 后 currentName 取 realName)
    animating.value = false;
    const leave = setTimeout(() => {
      visible.value = false;
      if (!unmounted) onDone?.();
    }, 400);
    stopTimers = () => clearTimeout(leave);
  }, 2200);
  stopTimers = () => {
    stopCycle?.();
    clearTimeout(doneTimeout);
  };
}

onUnmounted(() => {
  unmounted = true;
  stopTimers?.();
});

defineExpose({ show });
</script>

<style>
/* 灵根鉴定全屏特效 */
.root-overlay {
  position: fixed;
  inset: 0;
  z-index: 9998;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: radial-gradient(
    ellipse at center,
    rgba(41, 39, 34, 0.96) 0%,
    rgba(15, 13, 11, 0.99) 100%
  );
  pointer-events: none;
}

.root-bg-orb {
  position: absolute;
  border-radius: 50%;
  filter: blur(100px);
  opacity: 0.18;
  pointer-events: none;
}

.root-bg-1 {
  width: 340px;
  height: 340px;
  /* 朱砂光斑(亮色档)—— 同上,暗场专用,不随主题 */
  background: rgba(168, 63, 57, 0.6);
  top: -80px;
  right: -40px;
  animation: root-float 10s ease-in-out infinite;
}

.root-bg-2 {
  width: 280px;
  height: 280px;
  /*
   * 暗场氛围光斑 —— 固定近黑底,不随纸的主题换肤,故直接用石青的字面色值
   * (44 90 125,即亮色主题的 qing)。这里**不能**写 var(--color-qing):
   * 夜间主题会把 qing 翻成浅蓝(124 166 200),落在近黑底上会亮得刺眼。
   * 原用西式 azure rgba(79,118,153,.5) 是 design.md 否决的那一档,已换掉。
   */
  background: rgb(44 90 125 / 0.5);
  bottom: -60px;
  left: -50px;
  animation: root-float 12s ease-in-out infinite reverse;
}

@keyframes root-float {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-30px);
  }
}

/* 上升粒子(灵根探查气息,自底部缓缓升腾) */
.root-particles {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.root-particle {
  position: absolute;
  bottom: 0;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: radial-gradient(circle, var(--stage-gold) 0%, transparent 100%);
  opacity: 0;
  animation: root-particle-rise 2s ease-out infinite;
}

/* 20 颗粒子:均匀散布 + 相位错开(用 nth-child 定位,同源文件) */
.root-particle:nth-child(1) {
  left: 10%;
  animation-delay: 0s;
}
.root-particle:nth-child(2) {
  left: 20%;
  animation-delay: 0.2s;
}
.root-particle:nth-child(3) {
  left: 30%;
  animation-delay: 0.4s;
}
.root-particle:nth-child(4) {
  left: 40%;
  animation-delay: 0.1s;
}
.root-particle:nth-child(5) {
  left: 50%;
  animation-delay: 0.3s;
}
.root-particle:nth-child(6) {
  left: 60%;
  animation-delay: 0.5s;
}
.root-particle:nth-child(7) {
  left: 70%;
  animation-delay: 0.15s;
}
.root-particle:nth-child(8) {
  left: 80%;
  animation-delay: 0.35s;
}
.root-particle:nth-child(9) {
  left: 90%;
  animation-delay: 0.25s;
}
.root-particle:nth-child(10) {
  left: 15%;
  animation-delay: 0.45s;
}
.root-particle:nth-child(11) {
  left: 25%;
  animation-delay: 0.55s;
}
.root-particle:nth-child(12) {
  left: 35%;
  animation-delay: 0.05s;
}
.root-particle:nth-child(13) {
  left: 45%;
  animation-delay: 0.65s;
}
.root-particle:nth-child(14) {
  left: 55%;
  animation-delay: 0.75s;
}
.root-particle:nth-child(15) {
  left: 65%;
  animation-delay: 0.85s;
}
.root-particle:nth-child(16) {
  left: 75%;
  animation-delay: 0.95s;
}
.root-particle:nth-child(17) {
  left: 85%;
  animation-delay: 0.12s;
}
.root-particle:nth-child(18) {
  left: 95%;
  animation-delay: 0.22s;
}
.root-particle:nth-child(19) {
  left: 5%;
  animation-delay: 0.32s;
}
.root-particle:nth-child(20) {
  left: 50%;
  animation-delay: 0.42s;
}

@keyframes root-particle-rise {
  0% {
    bottom: 0;
    opacity: 0;
  }
  20% {
    opacity: 1;
  }
  100% {
    bottom: 100%;
    opacity: 0;
  }
}

/* 检测光球 */
.root-orb {
  position: relative;
  width: 190px;
  height: 190px;
  margin-bottom: 30px;
}

.root-core {
  position: absolute;
  inset: 40px;
  background: rgba(37, 33, 23, 0.9);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 2px solid var(--stage-gold);
  z-index: 2;
}

.root-name {
  font-family: var(--font-kai);
  font-size: 1.3rem;
  font-weight: 700;
  letter-spacing: 0.1em;
  white-space: nowrap;
  transition: color 0.1s;
}

.root-ring {
  position: absolute;
  border: 1px solid var(--stage-gold);
  border-radius: 50%;
  opacity: 0.5;
}

.ring-r1 {
  inset: 0;
  animation: root-ring-rotate 3s linear infinite;
}

.ring-r2 {
  inset: 15px;
  animation: root-ring-rotate 4s linear infinite reverse;
}

.ring-r3 {
  inset: 30px;
  animation: root-ring-rotate 5s linear infinite;
}

.root-orb.animating .root-core {
  animation: root-pulse 0.5s ease-in-out infinite;
}

.root-orb.animating .root-ring {
  animation-duration: 0.5s;
}

@keyframes root-ring-rotate {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

@keyframes root-pulse {
  0%,
  100% {
    transform: scale(1);
  }
  50% {
    transform: scale(1.06);
  }
}

/* 文字 */
.root-text {
  text-align: center;
}

.root-title {
  font-family: var(--font-kai);
  font-size: 1rem;
  letter-spacing: 0.4em;
  /* 固定近黑鉴定场上的装饰性标题:浅米白在近黑底上可读(design.md 因「纸上放不下
     第四档」撤掉的最淡墨 tier,此处只作暗场点缀保留,非纸上正文,不随主题换肤) */
  color: var(--stage-ink-faint);
  margin: 0;
}

.root-temp {
  font-size: 1.6rem;
  font-weight: 700;
  margin-top: 10px;
  transition: color 0.1s;
}

/* 过渡
     遮罩层只淡入,绝不加 transform:它是 position:fixed + inset:0 的全屏底板,
     一旦 scale 就会先缩成视口的一小块、四周露出底下的页面,再撑满——
     看起来是「黑底放大」而不是「直接显示」。缩放挪到内部的检测光球上 */
.reveal-enter-active {
  animation: reveal-in 0.4s ease-out;
}

.reveal-enter-active .root-orb {
  animation: reveal-orb-in 0.5s cubic-bezier(0.22, 1, 0.36, 1);
}

.reveal-leave-active {
  animation: reveal-out 0.4s ease-in;
}

@keyframes reveal-in {
  0% {
    opacity: 0;
  }
  100% {
    opacity: 1;
  }
}

@keyframes reveal-orb-in {
  0% {
    transform: scale(0.85);
  }
  100% {
    transform: scale(1);
  }
}

@keyframes reveal-out {
  0% {
    opacity: 1;
  }
  100% {
    opacity: 0;
  }
}
</style>
