<template>
  <BaseModal :open="def !== undefined" :title="def?.name ?? ''" @close="close">
    <template v-if="def">
      <!--
        这一态长什么样 —— 按 `def.icon` 取景。

        `src/data/buffs.ts` 的 35 种状态用了 17 种图标,而 180 行模板里一个 `<svg>` 都没有 ——
        三种状态的区别只有那枚 17px 图标与几个数。按**图标**取景比按 `kind` 细得多,
        而 `ICON_TERRAIN` 那张表本来就存在(地界与事件一直在用),本轮补上了它缺的
        六个图标(wind / moon / footprints / ghost / sun / paw)。

        落法是背景层(绝对定位、不接指针):这一窗是名、说明、逐条效果与合计,
        画占布局会把它们推下去。点景只取地面那半 —— 正文压在上半。
      -->
      <InkScene
        class="buff-detail__scene"
        :terrain="sceneTerrainOfPlace({ icon: def.icon })"
        marks="ground"
        aria-hidden="true"
      />
      <p class="flex items-center gap-2">
        <span
          class="grid h-9 w-9 shrink-0 place-items-center rounded-[2px]"
          :class="isInjury ? 'bg-cinnabar/6 text-cinnabar' : 'bg-jade/6 text-jade'"
        >
          <GameIcon :name="def.icon" :size="17" />
        </span>
        <span>
          <span class="block t-card">{{ def.name }}</span>
          <span class="block text-body" :class="isInjury ? 'text-cinnabar' : 'text-jade'">{{
            kindText
          }}</span>
        </span>
      </p>

      <p class="mt-2.5 t-body text-ink-faint">{{ def.desc }}</p>

      <div class="ink-divider my-3" />

      <p class="mb-1.5 text-body tracking-widest text-ink-faint">效果</p>
      <div class="space-y-1">
        <p v-for="row in modRows" :key="row.key" class="flex justify-between text-body">
          <span class="text-ink-soft">{{ row.label }}</span>
          <span class="tabular" :class="row.good ? 'text-jade' : 'text-cinnabar'">{{
            row.text
          }}</span>
        </p>
      </div>

      <!--
        现效合计:修速四味可同刻叠加(聚灵+星驰+御风+本源 ≈ +265%,见 core/pillValue I2),
        单颗弹窗只报各颗自己的数,叠加吃到几成得自己心算 —— 这里把**结算里那一份**摊开。

        读的是 finalStats.breakdown 的「丹药与增益」行(见 buffContributionHints),
        与人物页同一行,过完跨来源递减/软顶;不读 cultivation.buffMods ——
        那只是 buff 之间的半成品,过了软顶会比这里大(两条减伤丹就能差 5.8pp)。
      -->
      <p v-if="stackRows.length" class="mb-1 mt-3 text-note tracking-widest text-ink-faint">
        现效合计 · 所有状态同刻在效
      </p>
      <div v-if="stackRows.length" class="space-y-1">
        <p v-for="r in stackRows" :key="r.key" class="flex justify-between text-body">
          <span class="text-ink-soft">{{ r.label }}</span>
          <span class="tabular" :class="r.total < 0 ? 'text-cinnabar' : 'text-jade'">{{
            formatPercent(r.total)
          }}</span>
        </p>
      </div>

      <div class="ink-divider my-3" />

      <p class="flex justify-between text-body">
        <span class="text-ink-soft">剩余</span>
        <!-- 剩余每秒在走:定宽(见 utils/format.formatCountdown),否则这一行的数字一直在跳 -->
        <span class="countdown-slot tabular">{{ formatCountdown(remainSec) }}</span>
      </p>
      <!--
        已服 N 颗:丹药增益的叠法是"加上"(extend),同一状态连吃几颗 = 几颗时长。
        此前「剩余」看着比「全程」还长时(叠了两颗),玩家以为坏了 ——
        颗数把这一串是怎么堆起来的摊明白。
        (这里数的是**服用颗数**;与主屏状态胶囊的「×N 叠加份数」是两件事——
        主屏数的是同刻共享词条的状态有几种,不是这一味药你吃了几颗。)
      -->
      <p v-if="stackCount > 1" class="mt-1 flex justify-between text-body">
        <span class="text-ink-soft">已服</span>
        <span class="tabular text-ink-faint">{{ stackCount }} 颗</span>
      </p>
      <p class="mt-1 flex justify-between text-body">
        <span class="text-ink-soft">全程</span>
        <span class="tabular text-ink-faint">{{ formatDuration(totalSec) }}</span>
      </p>
      <!--
        有上限的状态(可消耗的那一类)把上限明写出来:这是**明改不是暗改** ——
        玩家看得到"还能攒到多久",也就不会在"吃了没变"时以为坏了(见 core/engineBuffs 的上限口径)。
      -->
      <p v-if="capSec" class="mt-1 flex justify-between text-body">
        <span class="text-ink-soft">至多可攒</span>
        <span class="tabular text-ink-faint"
          >{{ formatDuration(capSec) }}(单颗 {{ capMult }} 倍)</span
        >
      </p>
      <ProgressBar
        class="mt-2"
        :value="remainRatio"
        :color="isInjury ? 'var(--color-cinnabar)' : 'var(--color-jade)'"
        :height="6"
      />
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useUiStore } from "@/stores/ui";
import { useCultivationStore } from "@/stores/cultivation";
import { usePlayerStore } from "@/stores/player";
import { gameNow } from "@/core/enginePause";
import { useGameNow } from "@/composables/useGameNow";
import { buffDef } from "@/data/buffs";
import {
  buffCapSec,
  buffContributionHints,
  buffStackCount,
  CONSUMABLE_BUFF_CAP_MULT,
} from "@/core/engineBuffs";
import { STAT_NAMES } from "@/data/statNames";
import { formatCountdown, formatDuration, formatPercent } from "@/utils/format";
import type { AnyStatKey, StatMods } from "@/types";
import BaseModal from "@/components/common/BaseModal.vue";
import InkScene from "@/components/common/InkScene.vue";
import { sceneTerrainOfPlace } from "@/ui/sceneTerrain";
import ProgressBar from "@/components/common/ProgressBar.vue";
import GameIcon from "@/components/common/GameIcon.vue";

const ui = useUiStore();
const cultivation = useCultivationStore();
const player = usePlayerStore();

const def = computed(() => (ui.buffDetailId ? buffDef(ui.buffDetailId) : undefined));
const isInjury = computed(() => def.value?.kind === "injury");
/** 有上限的状态才显示那一行;**上限是"能攒多久"的封顶**,不是覆盖全程的封顶 */
const capSec = computed(() => (ui.buffDetailId ? buffCapSec(ui.buffDetailId) : undefined));
const capMult = CONSUMABLE_BUFF_CAP_MULT;

const KIND_TEXT: Record<string, string> = {
  pill: "丹药之效",
  blessing: "天赐之福",
  injury: "负面状态",
};
const kindText = computed(() => KIND_TEXT[def.value?.kind ?? ""] ?? "");

/** 剩余秒数(随引擎实时递减) */
const nowMs = useGameNow();
const remainSec = computed(() => {
  const id = ui.buffDetailId;
  if (!id) return 0;
  // 显示心跳与结算解耦:totalPlaySec 只每 5 秒(ACTIVE_STAMP_MS)被引擎加一次,
  // 分秒倒计时会 5 秒一跳;换 useGameNow(1s 心跳、gameNow() 同源 —— 暂停冻结、
  // 恢复顺延与 shiftBuffEnds 一致),判定链(pruneBuffs)不读它,照旧。
  void nowMs.value;
  const inst = cultivation.buffs.find((b) => b.defId === id);
  return inst ? Math.max(0, (inst.endsAt - gameNow()) / 1000) : 0;
});

/** 已叠份数:丹药增益按剩余÷单颗归(见 engineBuffs.buffStackCount) */
const stackCount = computed(() =>
  ui.buffDetailId && def.value ? buffStackCount(ui.buffDetailId, remainSec.value) : 1,
);
/** 全程与进度条分母 = 该份数对应的时长;叠了两颗就不是「单颗 20 分」了 */
const totalSec = computed(() => (def.value?.durationSec ?? 0) * stackCount.value);

const remainRatio = computed(() =>
  totalSec.value > 0 ? Math.min(1, remainSec.value / totalSec.value) : 0,
);

/** Buff 词条全为比率;正向增益记绿,减益记朱 */
const modRows = computed(() =>
  Object.entries(def.value?.mods ?? {}).map(([key, value]) => {
    const v = value as number;
    return {
      key,
      label: STAT_NAMES[key as AnyStatKey] ?? key,
      text: formatPercent(v),
      good: v > 0,
    };
  }),
);

/** 现效合计行:取结算里「丹药与增益」那一份,不是 buffMods 的半成品(见上方注释) */
const stackRows = computed(() => {
  const id = ui.buffDetailId;
  const def = id ? buffDef(id) : undefined;
  if (!def) return [];
  return buffContributionHints(def.mods as StatMods, player.finalStats.breakdown).map((r) => ({
    key: r.key,
    label: STAT_NAMES[r.key] ?? r.key,
    total: r.total,
  }));
});

function close(): void {
  ui.buffDetailId = null;
}
</script>
