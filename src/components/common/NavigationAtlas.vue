<template>
  <BaseModal
    :open="open"
    title="玄枢图"
    size="max"
    panel-class="folio-modal--atlas"
    :initial-focus="initialFocus"
    @close="emit('close')"
  >
    <div ref="atlasRoot" data-nav-atlas class="atlas-desk">
      <section class="atlas-search" aria-labelledby="atlas-search-label">
        <span class="atlas-search__seal" aria-hidden="true">寻</span>
        <div class="atlas-search__field">
          <label id="atlas-search-label" for="atlas-search-input" class="sr-only">
            按册名、分册、用途或旧叫法寻册
          </label>
          <input
            id="atlas-search-input"
            v-model="query"
            data-atlas-search
            class="atlas-search__input text-[16px]"
            type="text"
            autocomplete="off"
            spellcheck="false"
            placeholder="寻册名、旧称或分册"
            aria-describedby="atlas-search-status"
            :aria-controls="searching && results.length > 0 ? 'atlas-result-list' : undefined"
            @keydown="onSearchKeydown"
          />
          <p id="atlas-search-status" class="atlas-search__hint">
            <span v-if="searching" aria-live="polite">
              {{
                results.length > 0
                  ? atlasSearchStatusOf(
                      activeSearchResult,
                      activeResultIndex,
                      results.length,
                      activeSearchCue,
                    )
                  : "没有这册 · 换个日常叫法试试"
              }}
            </span>
            <span v-else>人物、存档、周易、灵兽皆可寻</span>
            <span v-if="finePointer" class="atlas-search__key tabular">{{ shortcutHint }}</span>
          </p>
        </div>
        <button
          v-if="query"
          type="button"
          class="atlas-search__clear"
          aria-label="清空寻册条件"
          @click="query = ''"
        >
          清
        </button>
      </section>

      <!-- 当前落点压成一条册口签，和卷目、册页同处一张案台。 -->
      <div
        v-if="!searching"
        data-atlas-location
        class="atlas-location"
        :data-atlas-location-section="currentVolumeId"
      >
        <span class="atlas-location__mark" aria-hidden="true">在</span>
        <span class="atlas-location__ordinal">{{ currentOrdinal }}</span>
        <span class="atlas-location__name">
          {{ current?.sectionLabel ?? "玄枢" }} · {{ current?.label ?? "未名之页" }}
        </span>
        <span class="atlas-location__identity">
          {{ player.name }} · {{ player.realmName }} · {{ player.worldName }}
        </span>
      </div>

      <!--
        一张案台分两边：卷目负责「去哪一卷」，册页只展开当前卷。

        旧版把当前落点、五卷总目、十七册卷宗三层连续堆在手机首屏，读到第一册
        之前要越过三块重复说明。现在五卷就是页签，当前卷的册目就在旁边展开；
        其余十七册仍完整留在 DOM 里，检索与键盘都不需要第二份目录。
      -->
      <div v-if="!searching" class="atlas-browser">
        <section class="atlas-compass-shell" aria-labelledby="atlas-compass-title">
          <div class="atlas-compass-head">
            <div class="min-w-0">
              <p id="atlas-compass-title" class="atlas-compass-title">五卷</p>
              <p class="atlas-compass-hint">一卷一册口</p>
            </div>
            <span class="atlas-compass-count shrink-0 tabular">
              {{ NAVIGATION_SECTIONS.length }}卷 · {{ NAVIGATION_ENTRIES.length }}册
            </span>
          </div>
          <div data-atlas-compass class="atlas-compass" role="tablist" aria-label="五卷快引">
            <button
              v-for="(group, groupIndex) in NAVIGATION_SECTIONS"
              :id="`atlas-volume-tab-${group.id}`"
              :key="group.id"
              type="button"
              role="tab"
              class="atlas-volume"
              :data-atlas-volume="group.id"
              :data-atlas-volume-active="activeVolumeId === group.id ? '' : undefined"
              :data-atlas-volume-current="currentVolumeId === group.id ? '' : undefined"
              :aria-controls="`atlas-volume-${group.id}`"
              :aria-selected="activeVolumeId === group.id"
              :tabindex="activeVolumeId === group.id ? 0 : -1"
              :aria-label="volumeAriaLabel(group)"
              @click="activateVolume(group.id)"
              @keydown="onVolumeKeydown($event, groupIndex)"
            >
              <!--
                这一卷去哪 —— 按 `group.id` 取景。

                `ui/navigation` 的五卷各自带着一句 hint(de「此刻的道躯与修为」「山河、
                地界与所往」「器、药、魂与藏珍」…),那就是这一卷的去处;而 489 行模板里
                一个 `<svg>` 都没有 —— 五枚卷签的区别只有编号与那几个字。

                落法是卷签内的背景(绝对定位、不接指针):卷签是按钮,
                画占布局会把「N 册」挤走。点景关掉 —— 底下压着卷名与册数。
              -->
              <InkScene
                class="atlas-volume__scene"
                :terrain="sceneTerrainOfVolume(group.id)"
                :marks="'ground'"
                aria-hidden="true"
              />
              <span class="atlas-volume__number" aria-hidden="true">{{
                sectionNumber(groupIndex)
              }}</span>
              <span class="atlas-volume__label tinylens:tracking-[0.06em]">{{ group.label }}</span>
              <span class="atlas-volume__count tabular">
                {{ group.entries.length }}册
                <span
                  v-if="volumeCues(group.entries).length"
                  class="atlas-volume__cues"
                  aria-hidden="true"
                >
                  <span
                    v-for="cue in volumeCues(group.entries)"
                    :key="cue.tone"
                    class="atlas-volume__cue"
                    :data-atlas-volume-cue="cue.tone"
                    :data-tone="cue.tone"
                  />
                </span>
              </span>
            </button>
          </div>
        </section>

        <div class="atlas-index">
          <section
            v-for="(group, groupIndex) in NAVIGATION_SECTIONS"
            v-show="activeVolumeId === group.id"
            :id="`atlas-volume-${group.id}`"
            :key="group.id"
            role="tabpanel"
            :aria-labelledby="`atlas-volume-tab-${group.id}`"
            class="atlas-section"
            :data-atlas-section="group.id"
            :data-atlas-section-current="currentVolumeId === group.id ? '' : undefined"
          >
            <span class="atlas-section__watermark" aria-hidden="true">{{
              group.label.slice(0, 1)
            }}</span>
            <header class="atlas-section__head">
              <span class="atlas-section__number" aria-hidden="true">{{
                sectionNumber(groupIndex)
              }}</span>
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span class="atlas-section__title">{{ group.label }}卷</span>
                  <span v-if="currentVolumeId === group.id" class="atlas-section__presence">
                    此刻在卷
                  </span>
                </div>
                <p class="atlas-section__hint">{{ group.hint }}</p>
              </div>
              <span class="atlas-section__count shrink-0 tabular"
                >{{ group.entries.length }}册</span
              >
            </header>

            <div class="atlas-entry-list">
              <RouterLink
                v-for="(entry, entryIndex) in group.entries"
                :key="entry.name"
                :to="entry.to"
                data-atlas-entry
                class="atlas-entry group relative flex min-h-[50px] items-center gap-2.5 px-2.5 py-2 text-left transition-[transform,background-color,color] active:scale-99 tinylens:gap-1.5 tinylens:px-1"
                :class="
                  route.name === entry.name
                    ? 'bg-cinnabar/6 text-cinnabar'
                    : 'text-ink hoverable:hover:bg-paper-deep/55'
                "
                :data-atlas-current="route.name === entry.name ? '' : undefined"
                @click="emit('close')"
              >
                <!--
                  册次读汉字(见 ui/folioPosition)。这一栏最多十七册,是**体例**不是计量;
                  成百上千条的行号(行囊、法宝谱)仍用两位数字,两者不混为一谈。
                -->
                <span class="atlas-entry__ordinal" aria-hidden="true">
                  {{ cnNumber(entryIndex + 1) }}
                </span>
                <span
                  class="atlas-entry__icon grid h-8 w-8 shrink-0 place-items-center tinylens:h-7 tinylens:w-7"
                  :class="
                    route.name === entry.name
                      ? 'border-cinnabar/40 text-cinnabar'
                      : 'border-ink/15 text-ink-soft'
                  "
                >
                  <GameIcon :name="entry.icon" :size="15" />
                </span>
                <span class="min-w-0 flex-1">
                  <span
                    class="block font-kai text-title tracking-[0.16em] tinylens:tracking-[0.08em]"
                    :class="route.name === entry.name ? 'text-cinnabar' : 'text-ink'"
                    >{{ entry.label }}</span
                  >
                  <span class="mt-0.5 block t-note text-ink-faint">{{ entry.description }}</span>
                </span>
                <span
                  v-if="entryCue(entry.name)"
                  class="atlas-entry__cue shrink-0"
                  :data-atlas-entry-cue="entryCue(entry.name)?.tone"
                  :data-tone="entryCue(entry.name)?.tone"
                  aria-hidden="true"
                  >{{ entryCue(entry.name)?.label }}</span
                >
                <span v-if="entryCue(entry.name)" class="sr-only"
                  >({{ entryCue(entry.name)?.spoken }})</span
                >
                <span
                  v-if="route.name === entry.name"
                  class="shrink-0 border border-cinnabar/40 px-1 py-0.5 font-kai text-note leading-none text-cinnabar"
                  aria-hidden="true"
                  >在</span
                >
                <span v-else class="shrink-0 text-body text-ink-faint" aria-hidden="true">›</span>
              </RouterLink>
            </div>
          </section>
        </div>
      </div>

      <section v-else class="atlas-results" aria-labelledby="atlas-results-title">
        <header class="atlas-results__head">
          <div class="min-w-0">
            <p class="text-note tracking-[0.24em] text-cinnabar">寻册所得</p>
            <h4 id="atlas-results-title" class="mt-0.5 font-kai text-title tracking-[0.16em]">
              「{{ query.trim() }}」{{ results.length }} 处
            </h4>
          </div>
          <span class="atlas-results__hint">按玄枢册序排列</span>
        </header>

        <div v-if="results.length" id="atlas-result-list" class="atlas-result-list">
          <RouterLink
            v-for="(result, index) in results"
            :key="result.key"
            :id="`atlas-result-${index}`"
            :to="result.to"
            data-atlas-result
            class="atlas-result"
            :class="{
              'atlas-result--active': index === activeResultIndex,
              'atlas-result--current': isCurrentResult(result),
            }"
            :data-atlas-result-active="index === activeResultIndex ? '' : undefined"
            :data-atlas-result-current="isCurrentResult(result) ? '' : undefined"
            :aria-current="isCurrentResult(result) ? 'page' : undefined"
            @mouseenter="activeResultIndex = index"
            @click="emit('close')"
          >
            <span class="atlas-result__icon" aria-hidden="true">
              <GameIcon :name="result.entry.icon" :size="15" />
            </span>
            <span class="atlas-result__copy">
              <span class="atlas-result__title">
                {{ result.label }}
                <small
                  >{{ result.entry.sectionLabel }}卷 · {{ result.entry.label
                  }}{{ result.chapter ? " · 分册" : "" }}</small
                >
              </span>
              <span class="atlas-result__description">{{ result.description }}</span>
            </span>
            <span
              v-if="resultCue(result)"
              class="atlas-result__cue"
              :data-atlas-result-cue="resultCue(result)?.tone"
              :data-tone="resultCue(result)?.tone"
              aria-hidden="true"
              >{{ resultCue(result)?.label }}</span
            >
            <span v-if="resultCue(result)" class="sr-only">({{ resultCue(result)?.spoken }})</span>
            <span v-if="isCurrentResult(result)" class="atlas-result__current">在</span>
            <span v-else class="atlas-result__arrow" aria-hidden="true">›</span>
          </RouterLink>
        </div>

        <div v-else data-atlas-empty class="atlas-results__empty">
          <span class="atlas-results__empty-mark" aria-hidden="true">空</span>
          <p>玄枢册里没有这个叫法。</p>
          <p>可试：人物、背包、存档；分册可寻「周易」「灵兽」。</p>
          <div class="atlas-results__suggestions" aria-label="寻册建议">
            <button
              v-for="term in SEARCH_SUGGESTIONS"
              :key="term"
              type="button"
              data-atlas-suggestion
              @click="query = term"
            >
              {{ term }}
            </button>
          </div>
        </div>
      </section>

      <div class="atlas-desk__colophon">
        <span class="atlas-desk__rule" aria-hidden="true" />
        <p>
          {{
            searching
              ? "只读同一份玄枢册目与分册，不另造去处"
              : `${NAVIGATION_SECTIONS.length} 卷 ${NAVIGATION_ENTRIES.length} 册 · 点一册即可前往`
          }}
        </p>
        <span class="atlas-desk__rule" aria-hidden="true" />
      </div>
    </div>
  </BaseModal>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch } from "vue";
import InkScene from "@/components/common/InkScene.vue";
import { sceneTerrainOfVolume } from "@/ui/sceneTerrain";
import { RouterLink, useRoute, useRouter } from "vue-router";
import { usePlayerStore } from "@/stores/player";
import { useMediaQuery } from "@/composables/useMediaQuery";
import { useNavigationSignals } from "@/composables/useNavigationSignals";
import { cnNumber } from "@/utils/format";
import { folioPositionMark } from "@/ui/folioPosition";
import {
  atlasEntryCueOf,
  atlasInitialFocusOf,
  atlasJumpIndex,
  atlasSearchResults,
  atlasSectionIdForRoute,
  atlasSearchStatusOf,
  atlasShortcutHintOf,
  atlasVolumeCuesOf,
  type AtlasSearchResult,
} from "@/ui/atlas";
import {
  NAVIGATION_ENTRIES,
  NAVIGATION_SECTIONS,
  navigationPositionOf,
  type NavigationEntry,
  type NavigationSection,
} from "@/ui/navigation";
import BaseModal from "./BaseModal.vue";
import GameIcon from "./GameIcon.vue";

const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{ close: [] }>();

const route = useRoute();
const router = useRouter();
const player = usePlayerStore();
const finePointer = useMediaQuery("(pointer: fine)");
const { bagNewCount, canBreakthrough } = useNavigationSignals();
const atlasRoot = useTemplateRef<HTMLElement>("atlasRoot");
const activeVolumeId = ref(atlasSectionIdForRoute(route.name));
const query = ref("");
const activeResultIndex = ref(0);
const results = computed(() => atlasSearchResults(query.value));
const searching = computed(() => query.value.trim().length > 0);
const activeSearchResult = computed(() => results.value[activeResultIndex.value]);
const activeSearchCue = computed(() =>
  activeSearchResult.value ? resultCue(activeSearchResult.value) : null,
);
const initialFocus = computed(() => atlasInitialFocusOf(finePointer.value));
const shortcutHint = atlasShortcutHintOf(
  typeof navigator === "undefined" ? "" : navigator.platform,
);
const SEARCH_SUGGESTIONS = ["人物", "背包", "存档", "周易", "灵兽", "天机"] as const;

const currentPosition = computed(() => navigationPositionOf(route.name));
const current = computed(() => currentPosition.value?.entry);
const currentVolumeId = computed(
  () => currentPosition.value?.section.id ?? NAVIGATION_SECTIONS[0]!.id,
);
const currentOrdinal = computed(() => {
  const position = currentPosition.value;
  /**
   * 「卷三 · 第三册」—— 同一句里只有一种数字(见 ui/folioPosition)。
   *
   * 此前是「卷三 · 第 03 册」:前半句汉字、后半句两位阿拉伯数字,
   * 一句话里混着两套写法。而这一作别处早就是统一的(卷三、壹贰叁、乙丙)。
   */
  return position ? folioPositionMark(position.sectionIndex, position.entryIndex) : "未入册";
});
const sectionNumber = (index: number): string => cnNumber(index + 1);

function entryCue(entryName: string) {
  return atlasEntryCueOf(entryName, bagNewCount.value, canBreakthrough.value);
}

function volumeCues(entries: readonly NavigationEntry[]) {
  return atlasVolumeCuesOf(entries, bagNewCount.value, canBreakthrough.value);
}

function volumeAriaLabel(group: NavigationSection): string {
  const cues = volumeCues(group.entries);
  const pending = cues.length ? `，${cues.map((cue) => cue.spoken).join("，")}` : "";
  return `翻到${group.label}卷，${group.entries.length}册${pending}`;
}

function resultCue(result: AtlasSearchResult) {
  // 分册命中同样带册级待办章（行囊 N 新 / 修炼可破境）：搜索「丹药」落到行囊分册时，
  // 不能把待办藏起来（设计口径：寻册结果保留同一枚待办章）。
  return entryCue(result.entry.name);
}

watch(
  () => props.open,
  (open) => {
    if (open) {
      activeVolumeId.value = atlasSectionIdForRoute(route.name);
      query.value = "";
      activeResultIndex.value = 0;
    }
  },
);
watch(
  () => route.name,
  () => {
    activeVolumeId.value = atlasSectionIdForRoute(route.name);
  },
);
watch(results, () => {
  activeResultIndex.value = 0;
});

function focusVolume(index: number): void {
  const buttons = atlasRoot.value?.querySelectorAll<HTMLButtonElement>("[data-atlas-volume]");
  buttons?.[index]?.focus();
}

function isCurrentResult(result: AtlasSearchResult): boolean {
  if (route.name !== result.entry.name) return false;
  if (!result.chapter) return true;
  return typeof route.query.tab === "string" && route.query.tab === result.chapter.id;
}

function onVolumeKeydown(event: KeyboardEvent, index: number): void {
  const next = atlasJumpIndex(index, event.key, NAVIGATION_SECTIONS.length);
  if (next === index) return;
  event.preventDefault();
  focusVolume(next);
  const group = NAVIGATION_SECTIONS[next];
  if (group) activateVolume(group.id);
}

/**
 * 只换当前卷,不再把整张案台滚到卷宗起点。
 *
 * 旧版五卷同时铺在长列表里,快引必须负责滚到目标;现在只展开一卷,卷签就在
 * 册页上方。沿用旧滚动会把手机上的寻册口与刚点过的卷签一起滚出视口,玩家
 * 想再换一卷还得先滚回来。
 */
function activateVolume(id: string): void {
  activeVolumeId.value = id;
}

async function moveSearchCursor(delta: number): Promise<void> {
  if (results.value.length === 0) return;
  const count = results.value.length;
  activeResultIndex.value = (activeResultIndex.value + delta + count) % count;
  await nextTick();
  atlasRoot.value
    ?.querySelector<HTMLElement>("[data-atlas-result-active]")
    ?.scrollIntoView({ block: "nearest" });
}

function onSearchKeydown(event: KeyboardEvent): void {
  // 中文输入法选字时的回车/方向键属于组合输入,不能拿来翻册。
  if (event.isComposing) return;
  if (event.key === "ArrowDown") {
    event.preventDefault();
    void moveSearchCursor(1);
    return;
  }
  if (event.key === "ArrowUp") {
    event.preventDefault();
    void moveSearchCursor(-1);
    return;
  }
  if (event.key !== "Enter" || !searching.value) return;
  const target = results.value[activeResultIndex.value];
  if (!target) return;
  event.preventDefault();
  void router.push(target.to);
  emit("close");
}
</script>
