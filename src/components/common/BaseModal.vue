<template>
  <Teleport to="body">
    <Transition name="modal-fade">
      <div
        v-if="props.open"
        class="fixed inset-0 flex items-center justify-center bg-ink/45 backdrop-blur-[2px] px-5 tinylens:px-3"
        :class="props.top ? 'z-60' : 'z-50'"
        @click.self="onBackdrop"
      >
        <div
          ref="panelRef"
          role="dialog"
          aria-modal="true"
          :aria-label="props.ariaLabel || props.title || undefined"
          tabindex="-1"
          data-folio-modal
          class="modal-panel folio-modal paper-grain relative flex max-h-[84vh] w-full flex-col overflow-hidden bg-paper outline-none"
          :data-world="player.world.id"
          :class="[panelSizeClass, props.panelClass]"
          @keydown="onPanelKeydown"
        >
          <!-- 卷首题签:先报这一扇浮层落在哪一卷,再落册名。 -->
          <header
            v-if="props.title || props.closable"
            class="folio-modal__head relative z-10 flex shrink-0 items-start justify-between gap-3 px-5 pb-2 pt-4 tinylens:px-3"
          >
            <div class="min-w-0">
              <p data-folio-modal-section class="folio-modal__section text-note tracking-[0.3em]">
                {{ modalPosition }} · 卷页
              </p>
              <h3
                class="folio-modal__title mt-1 flex items-center gap-2 font-kai text-lg tracking-[0.2em]"
              >
                <span
                  v-if="props.title"
                  class="brush-bar h-3 w-0.75 rounded-[2px] bg-[var(--world-bar)]"
                  aria-hidden="true"
                />
                {{ props.title }}
              </h3>
            </div>
            <button
              v-if="props.closable"
              class="folio-modal__close grid h-8 w-8 shrink-0 place-items-center font-kai text-title leading-none active:scale-90"
              aria-label="关闭"
              @click="emit('close')"
            >
              <span aria-hidden="true">合</span>
            </button>
          </header>
          <!--
            引首那道线 —— 题头与卷身之间的一笔。

            没有它的时候,标题下面直接就是内容,弹窗读作一个「带标题的盒子」;
            添上这一道,同一块面板才像摊开的卷轴:题签在上,卷身在下,中间是那道
            压过纸的折痕。与顶栏底栏同一个画法(.ink-divider),两处收口一致。

            只在真有题头时画 —— 无题弹窗(自带大标题卡的那几个)画了就是一道悬空的线。
          -->
          <div
            v-if="props.title || props.closable"
            class="ink-divider mx-5 shrink-0"
            aria-hidden="true"
          />
          <!--
            背景层插槽 —— 挂在**面板**上,不进滚动流。

            为什么需要它:弹窗内容可能比可视区高。画若放进下面的 scroll-pane,
            `absolute; inset: 0` 会把它撑成整段内容那么高,于是它跟着内容一起滚 ——
            可视区里只剩最底下一小截。放在这里(面板本身是 `relative` 且不滚),
            画就只覆盖可视区。

            但**内容满屏的弹窗仍不该加画**:整屏都是控件时,画只在最底下露一点,
            读不出是哪儿(远征准备那次实测 998px 内容 vs 526px 可视区,撤掉了)。
          -->
          <div v-if="$slots.backdrop" class="modal-backdrop" aria-hidden="true">
            <slot name="backdrop" />
          </div>
          <div
            data-folio-modal-scroll
            class="scroll-pane relative z-10 grow overflow-y-auto px-5 py-3 tinylens:px-3"
          >
            <slot />
          </div>
          <footer
            v-if="$slots.footer"
            class="relative z-10 shrink-0 border-t border-ink/10 px-5 pb-5 pt-3 tinylens:px-3"
          >
            <slot name="footer" />
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script lang="ts">
/**
 * Esc 关闭 —— 只让最上面一层可关弹窗响应。
 *
 * 这段必须在**模块 scope** 的普通 <script> 里,不能放进 <script setup>:
 * <script setup> 顶层代码每实例跑一遍,放那里 = 每个 BaseModal 都挂一份自己的
 * window keydown 监听。那会有两个毛病:
 *   · 路由来回切几次,window 上堆一走廊永不回收的死监听(BaseModal 是大量视图
 *     复用的浮层原语,导航进出一次就多一份);
 *   · 各实例只看得到自己,叠放时(详情盖列表)按一次 Esc 所有实例的监听都判定
 *     "自己是顶层"→ 整摞弹窗一层层全关,与"只退最上层"相悖。
 * 监听收敛到模块级一份,栈本身挪去了 `@/ui/modalStack` —— 安卓实体返回键
 * (ExitConfirmDialog)也要问同一句「上面还有一层吗」,栈不能再是这里的私有变量。
 */
import { closeTopModal, pushModal, removeModal, type ModalEntry } from "@/ui/modalStack";

function onWindowKey(e: KeyboardEvent): void {
  /*
   * 输入法组字中的按键属于输入法,不是「关掉这一层」的命令。
   *
   * 中文输入法里按 Esc 是在取消组字(草稿还没上屏),浏览器仍会派发 keydown。
   * 不挡这一下,玩家在玄枢图寻册、转世道号、试炼起名这些输入框里按 Esc 取消
   * 组字,浮层会跟着关掉、输入一起丢。同一条纪律在 `NavigationAtlas` 的寻册
   * 输入框(回车/方向键让给选字)与 `docs/design.md` 都已写明,这里漏了。
   *
   * `keyCode === 229` 是 Safari 的旧口径:组字的最后一个键可能以
   * `isComposing: false` 派发,只有 229 认得出它仍是输入法的键。
   */
  if (e.isComposing || e.keyCode === 229) return;
  if (e.key !== "Escape") return;
  // 栈空、或顶层不可关(必须作答的结果框)时把 Esc 让回浏览器,不吞这一下
  if (closeTopModal()) e.preventDefault();
}
if (typeof window !== "undefined") window.addEventListener("keydown", onWindowKey);
</script>

<script setup lang="ts">
import { computed, nextTick, onUnmounted, useTemplateRef, watch } from "vue";
import { useRoute } from "vue-router";
import { usePlayerStore } from "@/stores/player";
import { cnNumber } from "@/utils/format";
import { navigationPositionOf } from "@/ui/navigation";

const props = withDefaults(
  defineProps<{
    open: boolean;
    title?: string;
    closable?: boolean;
    wide?: boolean;
    /**
     * 总图尺寸。
     *
     * 玄枢图要在桌面铺成两列卷宗，400px 的普通宽弹窗放不下；其余 `wide`
     * 弹窗仍维持原来的宽度。移动端受 `w-full` 与视口约束，不会因此变宽。
     */
    size?: "default" | "wide" | "max";
    /**
     * 无标题弹窗的可访问名。
     *
     * 有的弹窗自带一张大标题卡(归来 / 寿元将尽 / 突破结果 / 灵脉),
     * 再让 BaseModal 画一遍标题就是重复。但**对话框自己**总得有个名字 ——
     * 不给的话 role=dialog 读出来就是光秃秃一句「对话框」。
     */
    ariaLabel?: string;
    /** 顶层弹窗:叠在普通弹窗(z-50)之上,用于详情盖列表等场景 */
    top?: boolean;
    /** 打开后首选焦点的 CSS 选择器;缺省焦点仍是面板本身 */
    initialFocus?: string;
    /** 调用方追加的面板样式,用于玄枢图这类需要独立案台形制的浮层 */
    panelClass?: string;
  }>(),
  {
    title: "",
    closable: true,
    wide: false,
    top: false,
    ariaLabel: "",
    size: "default",
    initialFocus: "",
    panelClass: "",
  },
);

const emit = defineEmits<{ close: [] }>();
const route = useRoute();
/* 弹窗面板要带当前世界 —— 世界色那几条规则的选择器已扩到 [data-world=…] */
const player = usePlayerStore();
/*
 * 面板宽度 —— 手机按原样,桌面书桌上**跟着书桌一起展开**。
 *
 * 原先三档都是手机量级(22.5rem / 25rem / 68rem)。在 390 视口上 90% 宽是对的;
 * 可在 1280 的桌面上,器评帖仍只有 360px(视口 28%)—— 1178px 的内容要滚进
 * 468px 的可视区,比手机上还难读。屏幕宽了 3.3 倍,可读高度反而更少。
 *
 * 故 960px 起(桌面书桌的起点,与 DesignerSpine 同一个断点):
 *   默认 → 34rem(约两屏手机宽),宽档 → 46rem,最高档仍是 68rem。
 * 手机与横屏不受影响:那一档的 `w-full` 与视口约束本来就把面板压在 90% 以内。
 */
const panelSizeClass = computed(() => {
  if (props.size === "max") return "max-w-[68rem]";
  /*
   * 宽档在桌面上放到 52rem:器评帖这类「四块内容」的浮层,46rem 分两栏后
   * 每栏只有 200 出头,词条名一字一行反而更费高度(实测卷身 1.53 屏,差一点
   * 够不到 1.5 的上限)。
   */
  if (props.size === "wide" || props.wide) return "max-w-100 desk:max-w-[52rem]";
  return "max-w-90 desk:max-w-[34rem]";
});
const modalPosition = computed(() => {
  const position = navigationPositionOf(route.name);
  return position ? `卷${cnNumber(position.sectionIndex + 1)} · ${position.section.label}` : "玄枢";
});

/**
 * 焦点管理 —— 弹窗打开时,键盘焦点必须跟着进去,且不许跑出去。
 *
 * 此前弹窗只管 Esc:打开后焦点仍留在背后的按钮上,按 Tab 会一路跑到页面与底部导航
 * (实测连按六次,六次全在弹窗外),读屏用户甚至不知道有个弹窗开了。故:
 *   · 打开时记住是谁打开的,把焦点移进面板(role=dialog + aria-modal);
 *   · Tab/Shift+Tab 在面板内循环,首尾相接;
 *   · 关闭后把焦点还给打开它的那个元素。
 */
const panelRef = useTemplateRef<HTMLElement>("panelRef");
let lastFocused: HTMLElement | null = null;

function focusablesIn(root: HTMLElement): HTMLElement[] {
  return [
    ...root.querySelectorAll<HTMLElement>(
      'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
    ),
  ].filter((el) => !el.hasAttribute("disabled") && el.offsetParent !== null);
}

function onPanelKeydown(e: KeyboardEvent): void {
  if (e.key !== "Tab") return;
  const panel = panelRef.value;
  if (!panel) return;
  const items = focusablesIn(panel);
  if (items.length === 0) {
    e.preventDefault();
    panel.focus();
    return;
  }
  const first = items[0]!;
  const last = items[items.length - 1]!;
  const active = document.activeElement as HTMLElement | null;
  const outside = !active || !panel.contains(active);
  if (e.shiftKey) {
    if (outside || active === first) {
      e.preventDefault();
      last.focus();
    }
  } else if (outside || active === last) {
    e.preventDefault();
    first.focus();
  }
}

function onBackdrop(): void {
  if (props.closable) emit("close");
}

// ---- Esc / 返回键共用同一座栈:压栈在这里,消费在 BaseModal 的监听与 ExitConfirmDialog ----
const entry: ModalEntry = { closable: props.closable, close: () => emit("close") };
watch(
  () => props.open,
  (open) => {
    if (open) {
      pushModal(entry);
      // 记住是谁打开的,关闭后把焦点还回去(键盘用户不会"掉到页面顶端")
      lastFocused = document.activeElement as HTMLElement | null;
      void nextTick(() => {
        const panel = panelRef.value;
        if (!panel) return;
        const preferred = props.initialFocus
          ? panel.querySelector<HTMLElement>(props.initialFocus)
          : null;
        (preferred ?? panel).focus();
      });
    } else {
      removeModal(entry);
      const back = lastFocused;
      lastFocused = null;
      void nextTick(() => {
        if (back && back.isConnected) back.focus();
      });
    }
  },
  { immediate: true },
);
watch(
  () => props.closable,
  (c) => {
    entry.closable = c;
  },
);
onUnmounted(() => removeModal(entry));
</script>
