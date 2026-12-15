<template>
  <div class="opening-page opening-page--gate stagger-in" data-opening-gate>
    <OpeningBackdrop variant="gate" />

    <div class="opening-page__inner">
      <header class="opening-gate__brand">
        <div class="opening-gate__seal" role="img" aria-label="玄枢录印">
          <span class="font-kai text-[46px] leading-none text-paper">道</span>
        </div>
        <div class="opening-gate__wordmark">
          <p class="opening-gate__eyebrow">万象归枢 · 一念入道</p>
          <h1 class="font-kai text-[40px] leading-none text-ink">玄枢录</h1>
          <p class="opening-gate__motto">玄之又玄 · 众妙之门</p>
        </div>
        <!-- 与建号页同一套分步编号:开局两步,这里是第一步 -->
        <span class="opening-gate__folio">卷一 · 入世 <span class="tabular">01 / 02</span></span>
      </header>

      <div class="opening-gate__register" data-opening-gate-register>
        <section class="opening-gate__threshold" data-opening-chapter="gate" data-opening-gate-main>
          <FolioChapterHead
            data-opening-chapter-head
            size="heading"
            index="壹"
            eyebrow="山门未闭"
            title="一介凡身，入万象之枢"
            hint="先看此世能走多远，再决定是否落印。"
            :fact="`${cnNumber(WORLDS.length)} 界 · ${cnNumber(REALMS.length)} 境`"
          />
          <p class="opening-gate__lead">
            此世没有开局即定的天命。你从炼气一层起，择功法、铸道途、渡天劫；
            每一次转世都带走一点前世的答案。
          </p>

          <dl class="opening-gate__measure">
            <div>
              <dt>界</dt>
              <dd class="tabular">{{ cnNumber(WORLDS.length) }} 方</dd>
            </div>
            <div>
              <dt>境</dt>
              <dd class="tabular">{{ cnNumber(REALMS.length) }} 重</dd>
            </div>
            <div>
              <dt>世</dt>
              <dd>可轮回</dd>
            </div>
          </dl>

          <div class="opening-gate__call">
            <button
              class="btn-seal animate-glow-pulse opening-gate__enter tracking-[0.3em] whitespace-nowrap tinylens:tracking-normal"
              data-opening-enter
              @click="onStart"
            >
              <span>启封入山</span>
              <span class="opening-gate__enter-mark" aria-hidden="true">入</span>
            </button>
            <p class="opening-gate__oath">无需账号 · 进度只在本机 · 不加载外部脚本</p>
          </div>
        </section>

        <aside class="opening-gate__ledger" data-opening-chapter="rules" data-opening-gate-rules>
          <FolioChapterHead
            data-opening-chapter-head
            size="heading"
            index="贰"
            eyebrow="本作所守"
            title="入山三则"
            hint="只订本机、断网与去留三件事。"
            fact="零外域请求"
          />
          <ol>
            <li v-for="(line, index) in highlights" :key="line">
              <span class="opening-gate__ordinal tabular">{{ cnNumber(index + 1) }}</span>
              <p>{{ line }}</p>
            </li>
          </ol>
          <footer class="tinylens:flex-wrap tinylens:justify-center">
            <button
              class="-my-1.5 shrink-0 py-1.5 whitespace-nowrap active:text-ink-soft min-h-[28px]"
              @click="privacyOpen = true"
            >
              隐私政策
            </button>
            <span aria-hidden="true">·</span>
            <button
              class="-my-1.5 shrink-0 py-1.5 whitespace-nowrap active:text-ink-soft min-h-[28px]"
              @click="importOpen = true"
            >
              导入存档
            </button>
            <span aria-hidden="true">·</span>
            <button
              class="-my-1.5 shrink-0 py-1.5 whitespace-nowrap active:text-ink-soft min-h-[28px]"
              @click="aboutOpen = true"
            >
              关于此作
            </button>
          </footer>
        </aside>
      </div>
    </div>

    <input
      ref="fileInput"
      type="file"
      accept="application/json,.save"
      class="hidden"
      @change="onFilePicked"
    />

    <BaseModal :open="importOpen" title="导入存档" @close="importOpen = false">
      <p class="t-body text-ink-faint">从设置页导出的存档文件可在此恢复。</p>
      <template #footer>
        <div class="flex gap-2">
          <button class="btn-ghost flex-1" @click="importOpen = false">再想想</button>
          <button class="btn-seal flex-1" @click="triggerImport">选择存档文件</button>
        </div>
      </template>
    </BaseModal>

    <AboutDialog :open="aboutOpen" @close="aboutOpen = false" />
    <PrivacyDialog :open="privacyOpen" @close="privacyOpen = false" />

    <OpeningPact :open="agreeOpen" @close="agreeOpen = false" @confirm="confirmStart" />

    <WarpPortal ref="warpRef" />
  </div>
</template>

<script setup lang="ts">
import { onUnmounted, ref, useTemplateRef } from "vue";
import { useRouter } from "vue-router";
import { useSettingsStore } from "@/stores/settings";
import { reducedMotionActive } from "@/ui/motionPrefs";
import { useUiStore } from "@/stores/ui";
import { finishSaveImport, importSaveText } from "@/core/save";
import { engine } from "@/core/engine";
import BaseModal from "@/components/common/BaseModal.vue";
import PrivacyDialog from "@/components/common/PrivacyDialog.vue";
import AboutDialog from "@/components/common/AboutDialog.vue";
import WarpPortal from "@/components/common/WarpPortal.vue";
import OpeningBackdrop from "@/components/opening/OpeningBackdrop.vue";
import FolioChapterHead from "@/components/common/FolioChapterHead.vue";
import OpeningPact from "@/components/opening/OpeningPact.vue";
import { REALMS, WORLDS } from "@/data/realms";
import { cnNumber } from "@/utils/format";

const router = useRouter();
const settings = useSettingsStore();
const ui = useUiStore();

const privacyOpen = ref(false);
const agreeOpen = ref(false);
const importOpen = ref(false);
const aboutOpen = ref(false);
const fileInput = useTemplateRef<HTMLInputElement>("fileInput");
const warpRef = useTemplateRef<InstanceType<typeof WarpPortal>>("warpRef");

/**
 * 首屏三则都对应本作真有的机制:
 *   ① 境界与界域数直接读 REALMS / WORLDS;
 *   ② 本地存档与零外域请求和隐私政策同口径;
 *   ③ 转世继承道果与天赋,跨世保留。
 */
const highlights = [
  `${cnNumber(REALMS.length)}境${cnNumber(WORLDS.length)}界,自炼气一路走到混沌道祖`,
  "进度只存在你自己的浏览器里,不联网、不接入任何第三方",
  "转世带得走道果与天赋 —— 这一世的取舍,下一世还在",
];

function onStart(): void {
  if (settings.privacyAccepted) {
    void router.push("/create");
    return;
  }
  agreeOpen.value = true;
}

/** 开场转场定时器：卸载/重复确认都要收掉，不能让它追着已离开的页面跳路由 */
let startTimer: ReturnType<typeof setTimeout> | undefined;

onUnmounted(() => {
  if (startTimer !== undefined) clearTimeout(startTimer);
  startTimer = undefined;
});

function confirmStart(): void {
  settings.privacyAccepted = true;
  agreeOpen.value = false;
  if (reducedMotionActive(settings.reduceMotion)) {
    void router.push("/create");
    return;
  }
  warpRef.value?.show({ title: "云深不知处", subtitle: "一念修行 · 仙路自此始" });
  if (startTimer !== undefined) clearTimeout(startTimer);
  startTimer = setTimeout(() => {
    startTimer = undefined;
    void router.push("/create");
  }, 2500);
}

function triggerImport(): void {
  fileInput.value?.click();
}

function onFilePicked(e: Event): void {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const text = String(reader.result ?? "");
    engine.pause();
    const err = importSaveText(text);
    if (err) {
      ui.toast(err, "warn");
      engine.resume();
      return;
    }
    finishSaveImport();
  };
  // 读文件失败(权限/磁盘)不能没有回执：欢迎页的导入同样要当场说清
  reader.onerror = () => {
    ui.toast("这个文件读不出来,换一个再试", "warn");
  };
  reader.readAsText(file);
  if (fileInput.value) fileInput.value.value = "";
}
</script>

<style scoped>
.opening-page {
  position: relative;
  min-height: 100%;
  isolation: isolate;
  overflow: hidden;
  padding: clamp(1.35rem, 4.8vw, 4rem);
}

.opening-page__inner {
  position: relative;
  z-index: 1;
  width: min(100%, 64rem);
  margin-inline: auto;
}

.opening-gate__brand {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.9rem 1.1rem;
  border-bottom: 1px solid rgb(var(--color-ink-rgb) / 0.12);
  padding-bottom: 1rem;
}

.opening-gate__seal {
  display: grid;
  width: 4.5rem;
  height: 4.5rem;
  place-items: center;
  border: 1px solid rgb(var(--color-cinnabar-deep-rgb) / 0.46);
  background:
    linear-gradient(135deg, rgb(255 255 255 / 0.08), transparent 52%), var(--color-cinnabar);
  box-shadow:
    inset 0 0 0 0.34rem rgb(var(--color-cinnabar-rgb) / 0.32),
    0.35rem 0.35rem 0 rgb(var(--color-ink-rgb) / 0.035);
}

.opening-gate__wordmark {
  min-width: 0;
}

.opening-gate__eyebrow,
.opening-gate__folio,
.opening-gate__motto,
.opening-gate__oath,
.opening-gate__ledger footer {
  font-size: var(--type-note);
}

.opening-gate__eyebrow {
  color: var(--color-ink-faint);
  letter-spacing: 0.18em;
}

.opening-gate__wordmark h1 {
  margin-top: 0.22rem;
  letter-spacing: 0.24em;
}

.opening-gate__motto {
  margin-top: 0.34rem;
  color: var(--color-ink-soft);
  letter-spacing: 0.32em;
}

.opening-gate__folio {
  align-self: start;
  border-left: 1px solid rgb(var(--color-cinnabar-rgb) / 0.34);
  padding-left: 0.65rem;
  color: var(--color-cinnabar);
  letter-spacing: 0.12em;
  white-space: nowrap;
}

.opening-gate__register {
  display: grid;
  min-width: 0;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.55rem;
  margin-top: 1.35rem;
}

.opening-gate__threshold {
  min-width: 0;
  padding: 0 0 0.7rem;
}

.opening-gate__threshold :deep(.folio-chapter-head__title) {
  max-width: 18em;
  margin-top: 0.12rem;
  font-size: clamp(1.45rem, 6.5vw, var(--type-display));
  letter-spacing: 0.04em;
  line-height: 1.38;
  text-wrap: balance;
}

.opening-gate__lead {
  max-width: 34rem;
  margin-top: 0.66rem;
  color: var(--color-ink-soft);
  font-size: var(--type-body);
  line-height: 1.8;
}

.opening-gate__measure {
  display: grid;
  max-width: 31rem;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin-top: 1rem;
  border-block: 1px solid rgb(var(--color-ink-rgb) / 0.11);
}

.opening-gate__measure div {
  display: grid;
  gap: 0.18rem;
  padding: 0.58rem 0.55rem;
}

.opening-gate__measure div + div {
  border-left: 1px solid rgb(var(--color-ink-rgb) / 0.08);
}

.opening-gate__measure dt {
  color: var(--color-ink-faint);
  font-size: var(--type-note);
  letter-spacing: 0.18em;
}

.opening-gate__measure dd {
  color: var(--color-ink);
  font-family: var(--font-kai);
  font-size: var(--type-title);
  line-height: 1.35;
}

.opening-gate__call {
  margin-top: 1rem;
}

.opening-gate__enter {
  display: flex;
  width: min(100%, 22rem);
  min-height: 3.4rem;
  align-items: center;
  justify-content: space-between;
  padding: 0.65rem 0.7rem 0.65rem 1.1rem;
  text-align: left;
}

.opening-gate__enter-mark {
  display: grid;
  width: 2rem;
  height: 2rem;
  place-items: center;
  border: 1px solid rgb(255 255 255 / 0.28);
  font-size: var(--type-body);
  letter-spacing: 0;
}

.opening-gate__oath {
  margin-top: 0.5rem;
  color: var(--color-ink-faint);
  letter-spacing: 0.04em;
  line-height: 1.6;
}

.opening-gate__ledger {
  align-self: start;
  min-width: 0;
  border-top: 1px solid rgb(var(--color-ink-rgb) / 0.08);
  background: transparent;
  padding-top: 0.2rem;
}

.opening-gate__ledger ol {
  display: grid;
  border-top: 1px solid rgb(var(--color-ink-rgb) / 0.08);
}

.opening-gate__ledger li {
  display: grid;
  grid-template-columns: 2rem minmax(0, 1fr);
  gap: 0.62rem;
  border-bottom: 1px solid rgb(var(--color-ink-rgb) / 0.075);
  padding: 0.68rem 0.12rem;
}

.opening-gate__ledger li:first-child {
  border-top: 0;
}

.opening-gate__ordinal {
  display: grid;
  width: 1.65rem;
  height: 1.65rem;
  place-items: center;
  border: 1px solid rgb(var(--color-cinnabar-rgb) / 0.28);
  color: var(--color-cinnabar);
  font-family: var(--font-kai);
  font-size: var(--type-note);
}

.opening-gate__ledger li p {
  color: var(--color-ink-soft);
  font-size: var(--type-note);
  line-height: 1.7;
}

.opening-gate__ledger footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem 0.55rem;
  border-top: 1px solid rgb(var(--color-ink-rgb) / 0.1);
  padding: 0.72rem 0.12rem 0;
  color: var(--color-ink-faint);
}

.opening-gate__ledger footer button {
  color: var(--color-ink-soft);
}

@media (min-width: 820px) {
  .opening-gate__register {
    grid-template-columns: minmax(0, 1.16fr) minmax(18rem, 0.84fr);
    align-items: start;
    gap: 0;
    margin-top: 1.8rem;
  }

  .opening-gate__threshold {
    padding: 0 2rem 0 0;
  }

  .opening-gate__ledger {
    border-top-color: transparent;
    border-left: 1px solid rgb(var(--color-ink-rgb) / 0.1);
    padding: 0 0 0 2rem;
  }
}

@media (max-width: 520px) {
  .opening-gate__brand {
    grid-template-columns: auto minmax(0, 1fr);
  }

  .opening-gate__folio {
    grid-column: 2;
    justify-self: start;
    border-left: 0;
    padding-left: 0;
  }
}

@media (max-width: 220px) {
  .opening-page {
    padding-inline: 0.75rem;
  }

  .opening-gate__brand {
    gap: 0.65rem;
  }

  .opening-gate__seal {
    width: 3.4rem;
    height: 3.4rem;
  }

  .opening-gate__wordmark h1 {
    letter-spacing: 0.08em;
  }

  .opening-gate__motto {
    letter-spacing: 0.12em;
  }

  .opening-gate__measure {
    grid-template-columns: minmax(0, 1fr);
  }

  .opening-gate__measure div + div {
    border-top: 1px solid rgb(var(--color-ink-rgb) / 0.08);
    border-left: 0;
  }
}
</style>
