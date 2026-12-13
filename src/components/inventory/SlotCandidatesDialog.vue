<template>
  <!-- 部位候选列表 -->
  <BaseModal
    :open="slotName !== null"
    :title="slotName ? EQUIP_SLOT_NAMES[slotName] : ''"
    @close="emit('close')"
  >
    <!--
      这片天 —— 按**这一窗的部位**取景。

      这一窗整扇就是关于一个部位的:标题、清单、每一件都在说同一件事。
      而玩家在这里做的事(从一堆候选里挑一件)与器评帖(看一件的详情)是同一件事的两半,
      故直接复用器评帖那条 `sceneTerrainOfSlot` —— 若各画各的,同一个部位在两个窗里
      会长得不一样。

      落法:**脱离流、钉在面板顶**。这一窗正文是几十行的候选清单,画占布局就等于
      少看几件;放进流里还会夹在读数之间(功法详情那一轮就是这么踩的)。
    -->
    <InkScene
      v-if="slotName"
      class="slot-candidate__scene"
      :terrain="sceneTerrainOfSlot(slotName)"
      :marks="'ground'"
      aria-hidden="true"
    />
    <div
      v-if="pickerRows.length"
      :data-slot-candidate-total="pickerRows.length"
      :data-slot-candidate-shown="candidatePage.shown"
      :data-slot-candidate-start="candidatePage.start"
    >
      <!--
        大行囊按部位摊开后,同一槽仍可能几十件。先铺一批,余件显式续开;
        窗口最多留两批,回翻保证前面几批也仍可达。
      -->
      <p class="mb-1.5 text-center text-note text-ink-faint tabular">
        共 {{ pickerRows.length }} 件 · 现看 {{ candidatePage.start + 1 }}–{{ candidatePage.shown }}
        · 佩戴中置顶
      </p>
      <div class="divide-y divide-ink/10 border-y border-ink/10" data-slot-candidate-ledger>
        <div
          v-for="row in candidatePage.visible"
          :key="row.item.uid"
          :data-slot-candidate="row.item.uid"
          :data-slot-candidate-equipped="row.equipped ? '' : undefined"
          tabindex="-1"
          class="slot-candidate-row grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1.5 py-2 tinylens:grid-cols-[auto_minmax(0,1fr)]"
          :class="row.equipped ? 'bg-jade/6' : ''"
        >
          <GameIcon
            :name="row.template.icon"
            :size="16"
            class="slot-candidate-row__icon"
            :style="{ color: qualityDef(row.item.quality).color }"
          />
          <button
            class="slot-candidate-row__body min-w-0 text-left active:opacity-70"
            @click="openDetail(row.item.uid)"
          >
            <span class="flex min-w-0 items-center gap-1">
              <!-- 天/仙/神名前盖品阶阴文章:稀有档的第二条线索,不靠颜色单打(见 qualityTier) -->
              <QualitySeal
                v-if="isRareQuality(row.item.quality)"
                :quality="row.item.quality"
                :size="14"
                class="shrink-0"
              />
              <span
                class="min-w-0 truncate font-kai text-title"
                data-slot-candidate-name
                :style="{ color: qualityDef(row.item.quality).color }"
              >
                {{ row.template.name }}
                <template v-if="row.item.level > 0">+{{ row.item.level }}</template>
              </span>
            </span>
            <span class="block text-note text-ink-faint">
              <!-- 条数带分母:这一件还剩多少条可涨,一眼看得出(上限来自品质表) -->
              {{ qualityDef(row.item.quality).name }} · {{ row.item.tier }} 阶 · 词条
              {{ row.item.affixes.length }}/{{ qualityDef(row.item.quality).affixes[1] }}
            </span>
          </button>
          <!--
            换装决策的行级读数:这一件跟身上那件差多少战力,picker 层就该看见 ——
            不用每件点开详情才知道值不值得换(与人物页战力同一个数,pScore 线性差)。
            195px 下战差与动作合成同一决策行,不再各吃一整行。
          -->
          <div
            class="slot-candidate-row__decision flex min-w-0 flex-wrap items-center justify-end gap-1.5 tinylens:col-span-2"
            :class="row.delta !== null ? 'tinylens:justify-between' : 'tinylens:justify-end'"
            data-slot-candidate-decision
          >
            <span
              v-if="row.delta !== null"
              class="slot-candidate-row__delta whitespace-nowrap text-note tabular"
              :class="row.deltaCls"
              :title="`vs 当前佩戴:${row.deltaText}`"
              >{{ row.deltaText }}</span
            >
            <button
              v-if="row.equipped"
              class="slot-candidate-row__action btn-ghost min-h-[28px] whitespace-nowrap !px-2.5 !py-1 !text-body"
              :disabled="inventory.bagFull"
              :title="inventory.bagFull ? '行囊已满 · 尚差 1 格才能卸下' : undefined"
              :aria-label="inventory.bagFull ? '行囊已满,尚差 1 格才能卸下' : '卸下'"
              @click="unequipSlot()"
            >
              {{ inventory.bagFull ? "行囊满" : "卸下" }}
            </button>
            <button
              v-else
              class="slot-candidate-row__action btn-seal min-h-[28px] whitespace-nowrap !px-2.5 !py-1 !text-body"
              @click="equipItem(row.item.uid)"
            >
              换上
            </button>
          </div>
        </div>
      </div>
      <!-- 读完当前批再续开:回翻/续开不挡在本批首行之前。 -->
      <div
        v-if="candidatePage.start > 0 || candidatePage.hidden > 0"
        class="mt-1.5 flex flex-wrap justify-center gap-1"
      >
        <button
          v-if="candidatePage.start > 0"
          type="button"
          data-slot-candidate-prev
          class="chip-ink !whitespace-normal text-center t-note text-ink-soft active:scale-95"
          :aria-label="previousCandidateText"
          @click="showPreviousCandidates"
        >
          {{ previousCandidateText }}
        </button>
        <button
          v-if="candidatePage.hidden > 0"
          type="button"
          data-slot-candidate-more
          class="chip-ink !whitespace-normal text-center t-note text-cinnabar active:scale-95"
          :aria-label="moreCandidateText"
          :data-promised="slotPromise"
          @click="showMoreCandidates"
        >
          {{ moreCandidateText }}
        </button>
      </div>
    </div>
    <p v-else class="py-8 text-center text-body text-ink-faint">
      此部位尚无藏品,去历练中寻些机缘吧
    </p>
    <p class="mt-2 text-center text-note text-ink-faint">点名称可查看详情与对比</p>
  </BaseModal>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import BaseModal from "@/components/common/BaseModal.vue";
import InkScene from "@/components/common/InkScene.vue";
import { sceneTerrainOfSlot } from "@/ui/sceneTerrain";
import GameIcon from "@/components/common/GameIcon.vue";
import QualitySeal from "@/components/common/QualitySeal.vue";
import { useInventoryStore } from "@/stores/inventory";
import { useUiStore } from "@/stores/ui";
import { qualityDef } from "@/data/qualities";
import { isRareQuality } from "@/ui/qualityTier";
import { EQUIP_SLOT_NAMES, equipmentTemplate } from "@/data/equipment";
import { equipPowerComparison } from "@/core/equipBest";
import { formatGN } from "@/utils/format";
import {
  firstNewVisibleIndex,
  listWindow,
  nextListLimit,
  nextRevealCount,
  previousListLimit,
  previousListStep,
} from "@/core/listRender";
import type { EquipSlot } from "@/types";

const props = defineProps<{ slotName: EquipSlot | null }>();
// pickerSlot(页面状态)留 InventoryView,这里只回传 close —— 弹窗不许越手改别人的账。
const emit = defineEmits<{ close: [] }>();

const inventory = useInventoryStore();
const ui = useUiStore();

/** 当前部位的候选:佩戴中的置顶,其余按品质/层级降序 */
const pickerRows = computed(() => {
  const slot = props.slotName;
  if (!slot) return [];
  const equippedUid = inventory.equipped[slot];
  // 这一槽当下的佩戴件 —— 每个候选的「战 ±N」都与它比。
  const occupant = equippedUid ? inventory.items.find((i) => i.uid === equippedUid) : undefined;
  return inventory.items
    .map((item) => ({ item, template: equipmentTemplate(item.templateId) }))
    .filter(
      (
        row,
      ): row is {
        item: (typeof inventory.items)[number];
        template: NonNullable<ReturnType<typeof equipmentTemplate>>;
      } => !!row.template && row.template.slot === slot,
    )
    .map((row) => {
      const equipped = row.item.uid === equippedUid;
      // 佩戴中底行不报差(它自己就是基线);空槽的候选也不报(皆收益,无对比对象)
      const comparison = equipPowerComparison(row.item, occupant);
      const delta = !equipped && occupant ? comparison.delta : null;
      const deltaText =
        delta === null
          ? ""
          : delta > 0
            ? `战 +${formatGN(Math.round(delta))}`
            : delta < 0
              ? `战 -${formatGN(Math.round(-delta))}`
              : "战 同";
      const deltaCls =
        delta === null
          ? ""
          : delta > 0
            ? "text-jade"
            : delta < 0
              ? "text-cinnabar"
              : "text-ink-faint";
      return { ...row, equipped, delta, deltaText, deltaCls };
    })
    .sort((a, b) => {
      if (a.equipped !== b.equipped) return Number(b.equipped) - Number(a.equipped);
      const dq = qualityDef(b.item.quality).rank - qualityDef(a.item.quality).rank;
      return dq !== 0 ? dq : b.item.tier - a.item.tier;
    });
});

const SLOT_CANDIDATE_RENDER_BATCH = 12;
const SLOT_CANDIDATE_RENDER_WINDOW = SLOT_CANDIDATE_RENDER_BATCH * 2;
const candidateLimit = ref(SLOT_CANDIDATE_RENDER_BATCH);
const candidatePage = computed(() =>
  listWindow(pickerRows.value, candidateLimit.value, SLOT_CANDIDATE_RENDER_WINDOW),
);

/** 这一批真正放出多少件 —— 按钮文案与 data-promised 共用,不许各算一遍 */
const slotPromise = computed(() =>
  nextRevealCount(candidatePage.value.hidden, SLOT_CANDIDATE_RENDER_BATCH),
);
const moreCandidateText = computed(() => {
  const next = slotPromise.value;
  return `再看 ${next} 件 · 余 ${candidatePage.value.hidden}`;
});
const previousCandidateText = computed(
  () =>
    `前一批 ${previousListStep(
      candidatePage.value.shown,
      pickerRows.value.length,
      SLOT_CANDIDATE_RENDER_BATCH,
    )} 件`,
);

function focusCandidate(index = 0): void {
  void nextTick(() => {
    const rows = document.querySelectorAll<HTMLElement>("[data-slot-candidate]");
    rows[Math.min(Math.max(0, index), rows.length - 1)]?.focus();
  });
}

function focusCandidateById(uid: string): void {
  void nextTick(() => {
    document.querySelector<HTMLElement>(`[data-slot-candidate="${CSS.escape(uid)}"]`)?.focus();
  });
}

function showMoreCandidates(): void {
  const shownBefore = candidatePage.value.shown;
  const shownAfter = nextListLimit(
    shownBefore,
    pickerRows.value.length,
    SLOT_CANDIDATE_RENDER_BATCH,
  );
  candidateLimit.value = shownAfter;
  focusCandidate(firstNewVisibleIndex(shownBefore, shownAfter, SLOT_CANDIDATE_RENDER_WINDOW));
}

function showPreviousCandidates(): void {
  candidateLimit.value = previousListLimit(
    candidatePage.value.shown,
    pickerRows.value.length,
    SLOT_CANDIDATE_RENDER_BATCH,
  );
  focusCandidate();
}

// 换一个部位是换一份清单,窗口不能停在上一个部位的「第二批」。
watch(
  () => props.slotName,
  () => {
    candidateLimit.value = SLOT_CANDIDATE_RENDER_BATCH;
  },
);

function equipItem(uid: string): void {
  if (!props.slotName) return;
  inventory.equip(uid, props.slotName);
  // 佩戴件会跳到第一行;若窗口还停在后面的批次,玩家刚选的这件反而从 DOM 消失。
  candidateLimit.value = SLOT_CANDIDATE_RENDER_BATCH;
  focusCandidateById(uid);
}

function unequipSlot(): void {
  if (!props.slotName) return;
  if (!inventory.unequip(props.slotName)) {
    ui.toast("行囊已满,先腾出一格再卸下这身装备", "warn");
    return;
  }
  candidateLimit.value = SLOT_CANDIDATE_RENDER_BATCH;
  focusCandidate();
}

/** 详情弹窗是全局的(ui.equipDetailUid)—— 装备卡与候选行写的是同一个入口,无第二本账 */
function openDetail(uid: string): void {
  ui.equipDetailUid = uid;
}
</script>

<style scoped>
/*
 * 这片天 —— 按这一窗的部位取景(见模板上的长注释)。
 *
 * **脱离流、钉在面板顶**:这一窗正文是几十行的候选清单,画占布局就等于少看几件;
 * 放进流里还会夹在第一批读数之间(功法详情那一轮就是这么踩的:一条山夹在
 * 「炼得成形,已有章法」与「取青木生生不息之意」中间,像一条被压扁的横幅)。
 *
 * 高度走 `--ink-scene-h` —— 这一层就是 `.ink-scene` 本身,它自带
 * `height: var(--ink-scene-h, 100%)`;直接写 height 会被那条盖过
 * (器评帖那一轮踩过,画撑满整帖)。
 */
.slot-candidate__scene {
  --ink-scene-h: 5.6rem;
  --ink-scene-ink: 0.45;
  position: absolute;
  inset-inline: 0;
  top: 0;
  pointer-events: none;
}
</style>
