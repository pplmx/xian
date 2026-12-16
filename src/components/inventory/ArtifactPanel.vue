<template>
  <div
    class="artifact-register"
    data-artifact-register
    :data-artifact-total="artifactRows.length"
    :data-artifact-shown="artifactPage.shown"
    :data-artifact-start="artifactPage.start"
    :data-artifact-empty="artifactRows.length === 0 ? '' : undefined"
  >
    <section
      class="artifact-desk"
      data-artifact-overview
      :data-artifact-owned="artifactSummary.total"
      :data-artifact-carried="artifactSummary.carried"
      :data-artifact-slots-count="artifactSummary.slots"
      :data-artifact-ready="artifactSummary.ready"
      :data-artifact-short="artifactSummary.short"
      :data-artifact-maxed="artifactSummary.maxed"
    >
      <div class="artifact-desk__head">
        <span class="artifact-desk__seal" aria-hidden="true">{{ artifactDeskSeal }}</span>
        <div class="artifact-desk__copy">
          <p class="artifact-desk__eyebrow">法宝阵位</p>
          <p class="artifact-desk__title">{{ artifactDeskLead.title }}</p>
          <p class="artifact-desk__detail">{{ artifactDeskLead.detail }}</p>
        </div>
        <p class="artifact-desk__position tabular">
          <span>随身</span>
          <strong>{{ artifactSummary.carried }}</strong>
          <span>/ {{ artifactSummary.slots }}</span>
        </p>
      </div>

      <div class="artifact-desk__seats" role="list" aria-label="法宝位">
        <div
          v-for="(seat, index) in equippedSeatRows"
          :key="seat.defId ?? `empty-${index}`"
          class="artifact-desk__seat"
          :class="{ 'is-filled': seat.def && seat.owned }"
          role="listitem"
          data-artifact-seat
          :data-artifact-seat-filled="seat.def && seat.owned ? 'true' : 'false'"
          :data-artifact-seat-id="seat.defId ?? ''"
        >
          <span class="artifact-desk__seat-index">法 {{ index + 1 }}</span>
          <span class="artifact-desk__seat-name">{{ seat.def?.name ?? "空悬" }}</span>
          <span class="artifact-desk__seat-meta tabular">
            {{ seat.owned ? artifactLevelLabel(seat.owned.level) : "待入位" }}
          </span>
        </div>
      </div>

      <div class="artifact-desk__ledger">
        <div class="artifact-desk__reading" data-artifact-summary="ready">
          <span>可炼</span>
          <strong class="tabular">{{ artifactSummary.ready }}</strong>
          <small>{{ artifactSummary.ready ? "料已备齐" : "暂无一件" }}</small>
        </div>
        <div class="artifact-desk__reading" data-artifact-summary="short">
          <span>欠料</span>
          <strong class="tabular">{{ artifactSummary.short }}</strong>
          <small>{{ artifactSummary.short ? "逐件列差额" : "无待补" }}</small>
        </div>
        <div class="artifact-desk__reading" data-artifact-summary="maxed">
          <span>满重</span>
          <strong class="tabular">{{ artifactSummary.maxed }}</strong>
          <small>共 {{ artifactSummary.total }} 件</small>
        </div>
      </div>

      <p class="artifact-desk__rule">
        祭炼一重,被动与神通各强 {{ formatPercent(ARTIFACT_LEVEL_BONUS) }},至多
        {{ cnNumber(ARTIFACT_MAX_LEVEL) }} 重;封顶后不再涨,账行会标明只涨哪一部分。
        <span v-if="artifactSlots < ARTIFACT_MAX_SLOTS">
          {{ artifactUnlockRealm }}境开启第{{ cnNumber(ARTIFACT_MAX_SLOTS) }}法宝位。
        </span>
      </p>
    </section>

    <section
      v-if="artifactRows.length"
      class="artifact-ledger"
      aria-labelledby="artifact-ledger-title"
    >
      <div class="artifact-ledger__head">
        <h3 id="artifact-ledger-title" class="artifact-ledger__title">法宝全册</h3>
        <span class="artifact-ledger__hint">按品阶降序 · 祭炼高者在前</span>
        <span class="artifact-ledger__count tabular">
          现看 {{ artifactPage.start + 1 }}–{{ artifactPage.shown }} / 共 {{ artifactRows.length }}
        </span>
      </div>
      <div class="inventory-artifact-list">
        <!--
          每件法宝是一条连续账行:品阶只落左缘短笔、名字与稀有角章,
          不再逐件套四边框纸卡。正文与动作在 720px 起左右分读。
        -->
        <article
          v-for="(row, index) in artifactPage.visible"
          :key="row.def.id"
          :data-artifact-row="row.def.id"
          tabindex="-1"
          class="artifact-row"
          :style="{
            '--artifact-tone': qualityDef(row.def.quality).color,
            '--artifact-edge': colorWithAlpha(
              qualityDef(row.def.quality).color,
              tierOf(row.def.quality).border,
            ),
          }"
        >
          <div class="artifact-row__head">
            <span class="artifact-row__order tabular" aria-hidden="true">
              {{ String(artifactPage.start + index + 1).padStart(2, "0") }}
            </span>
            <GameIcon :name="row.def.icon" :size="18" :style="{ color: 'var(--artifact-tone)' }" />
            <span class="artifact-row__name">{{ row.def.name }}</span>
            <QualityTag :quality="row.def.quality" />
            <span v-if="row.seat" class="artifact-row__carried">随身 · 法 {{ row.seat }}</span>
            <span class="artifact-row__level tabular">{{
              artifactLevelLabel(row.owned.level)
            }}</span>
            <QualitySeal
              v-if="isRareQuality(row.def.quality)"
              :quality="row.def.quality"
              :size="16"
            />
          </div>
          <ProgressBar
            class="artifact-row__progress"
            :value="row.owned.level / ARTIFACT_MAX_LEVEL"
            color="var(--color-gold-ink)"
            :height="2"
          />
          <div class="artifact-row__body">
            <div class="artifact-row__read">
              <p class="artifact-row__description">{{ row.def.desc }}</p>
              <!--
                品评 —— 这一档凭什么(见 data/qualityVerdicts)。
                眉题那一行只报「这是哪一档」,这一句才说那一档凭什么;
                与器评帖、藏珍详情、功法详情、丹药详情读同一份。
              -->
              <p
                v-if="row.verdict"
                class="artifact-row__verdict font-kai"
                :style="{ color: qualityTextColor(row.def.quality) }"
                :data-artifact-verdict="row.def.id"
              >
                {{ row.verdict }}
              </p>
              <dl class="artifact-row__ledger">
                <!--
                  它何时来的 —— 与灵兽谱「结缘的那一刻」、称号谱「得它的那一刻」同一行位置、
                  同一份道历(见 ui/codexMoment)。法宝是四类里最稀缺的一类,此前却是
                  唯一不报这一刻的:册子里分不出哪件是刚得的、哪件早已在册。
                  旧档没有读数时说的是「早年收录」,不补造 —— 与其余三册同一条诚实口径。
                -->
                <div v-if="row.momentText" class="artifact-row__fact" data-artifact-moment>
                  <dt>何时得来</dt>
                  <dd class="tabular">{{ row.momentText }}</dd>
                </div>
                <div class="artifact-row__fact">
                  <dt>被动</dt>
                  <dd>{{ passiveLines(row.def.id, row.owned.level).join(" · ") }}</dd>
                </div>
                <!--
                  神通说明按品阶与祭炼等级现算:效果随「品阶 × (1+0.08×重数)」走,
                  文案不能停在基线那一句
                  (见 data/artifacts.artifactActiveText —— 战斗与这句话读的是同一个函数)
                -->
                <div class="artifact-row__fact">
                  <dt>神通「{{ row.def.active.name }}」</dt>
                  <dd>
                    {{ artifactActiveText(row.def, row.owned.level) }}
                    <!--
                      节拍 —— 多久出手一次(见 ui/artifactBeat)。
                      同样的效果,每 2 回合一次与每 5 回合一次是两件不同的东西,
                      而这条只活在战斗那一侧(`round % interval === 0`),界面上一直没写。
                    -->
                    <span
                      v-if="!artifactBeatIsRedundant(row.def)"
                      class="artifact-row__beat tabular"
                      data-artifact-beat
                      >{{ artifactBeatText(row.def) }}</span
                    >
                  </dd>
                </div>
                <!--
                  下一重给多少:按钮只报代价,玩家得自己按 ×1.08 心算 —— 而「值不值」
                  正是按下之前要想清楚的事(数值由 artifactNextLevelGain 算,含封顶提示)。
                -->
                <div v-if="nextGainText(row.def.id, row.owned.level)" class="artifact-row__fact">
                  <dt>下一重</dt>
                  <dd class="tabular">{{ nextGainText(row.def.id, row.owned.level) }}</dd>
                </div>
              </dl>
            </div>
            <div class="artifact-row__decision">
              <p
                v-if="row.replaced"
                :id="`artifact-swap-${row.def.id}`"
                class="artifact-row__swap"
                data-artifact-swap
              >
                满位换入 · 将替下 法 {{ row.replaced.seat }}「{{ row.replaced.def.name }}」
              </p>
              <!--
                破题警告（第 472 轮）—— 第 471 轮给丹药补了同一件事，这是另一半。

                `LifeTaboo` 有两种，而 `lt_zejian`（独行）那条写的是
                「这一世不借法宝之力，整世未祭一件法宝」：装上第一件就破题，
                而法宝是整世的主要战力 —— 比服一颗丹重得多，却一个字都没说过。

                只在**未装**时警告：收回法宝正是守戒，那时候说「装上即破题」是反的。
              -->
              <p
                v-if="!row.equipped && artifactVowWarn"
                class="artifact-row__vow text-cinnabar"
                data-artifact-vow-warn
              >
                {{ artifactVowWarn }}
              </p>
              <div class="artifact-row__actions" data-artifact-actions>
                <button
                  class="btn-seal artifact-row__action"
                  :class="{ '!bg-ink-faint': row.equipped }"
                  :aria-describedby="row.replaced ? `artifact-swap-${row.def.id}` : undefined"
                  @click="toggleArtifact(row.def.id)"
                >
                  {{ row.equipped ? "收回法宝" : "祭炼随身" }}
                </button>
                <button
                  v-if="row.upCost"
                  class="btn-ghost artifact-row__action artifact-row__action--cost tabular"
                  :disabled="!row.upAffordable"
                  @click="refineArtifact(row.def.id)"
                >
                  <!--
                  两种代价都要写出来:炼化既扣悟道点、也扣灵石(见 forge.artifactUpCost),
                  而按钮此前只报悟道 —— 玩家按标签算账,回头发现灵石也少了一大截。
                -->
                  <span class="artifact-row__cost-segment"
                    >炼化 · 悟道点 {{ row.upCost.wudao }}</span
                  >
                  <span class="artifact-row__cost-segment"
                    >· 灵石 {{ formatGN(row.upCost.stone) }}</span
                  >
                </button>
              </div>
              <!-- 付不起就把缺摆出来:灰按钮只说不许,不告诉差多少等于没说完 -->
              <p
                v-if="row.upCost && !row.upAffordable"
                class="artifact-row__shortfall tabular"
                data-artifact-shortfall
              >
                <!--
                  只列真短的那一样：两段都无条件印会写出「尚差 悟道点 0」——
                  一个并不存在的缺口（与 EquipmentDetailDialog.upShortText 同款）。
                -->
                <span v-if="row.short.wudao > 0" class="artifact-row__shortfall-segment"
                  >尚差 悟道点 {{ row.short.wudao }}</span
                >
                <span v-if="!isZero(row.short.stone)" class="artifact-row__shortfall-segment"
                  >{{ row.short.wudao > 0 ? "· " : "尚差 " }}灵石
                  {{ formatGN(row.short.stone) }}</span
                >
              </p>
            </div>
          </div>
        </article>
      </div>
      <div v-if="artifactPage.hidden > 0 || artifactPage.start > 0" class="artifact-ledger__pager">
        <button
          v-if="artifactPage.start > 0"
          data-artifact-prev
          class="btn-ghost artifact-ledger__page-action"
          :aria-label="previousArtifactText"
          @click="showPreviousArtifacts"
        >
          {{ previousArtifactText }}
        </button>
        <button
          v-if="artifactPage.hidden > 0"
          data-artifact-more
          class="btn-ghost artifact-ledger__page-action"
          :aria-label="moreArtifactText"
          :data-promised="artifactPromise"
          @click="showMoreArtifacts"
        >
          {{ moreArtifactText }}
        </button>
      </div>
    </section>
  </div>
  <p v-if="player.petId" class="mt-4 text-center text-body text-ink-faint">
    灵兽相伴,可在「名号」页更替
  </p>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from "vue";
import GameIcon from "@/components/common/GameIcon.vue";
import QualityTag from "@/components/common/QualityTag.vue";
import QualitySeal from "@/components/common/QualitySeal.vue";
import ProgressBar from "@/components/common/ProgressBar.vue";
import { isRareQuality, qualityTextColor, qualityTierStyle as tierOf } from "@/ui/qualityTier";
import { qualityVerdict } from "@/data/qualityVerdicts";
import { colorWithAlpha } from "@/ui/colorVar";
import { useInventoryStore } from "@/stores/inventory";
import { useResourcesStore } from "@/stores/resources";
import { usePlayerStore } from "@/stores/player";
import { useUiStore } from "@/stores/ui";
import { qualityDef } from "@/data/qualities";
import {
  artifactActiveText,
  artifactDef,
  artifactLevelLabel,
  artifactNextLevelGain,
  artifactValue,
  ARTIFACT_LEVEL_BONUS,
  ARTIFACT_MAX_LEVEL,
  ARTIFACT_MAX_SLOTS,
  ARTIFACT_SLOT_UNLOCK_MAJOR,
  artifactSlotsFor,
} from "@/data/artifacts";
import { artifactBeatIsRedundant, artifactBeatText } from "@/ui/artifactBeat";
import { artifactSlotBonus } from "@/core/heritageEffects";
import { artifactDeskSummary, planArtifactPlacement } from "@/core/artifactDesk";
import { REALMS } from "@/data/realms";
import { artifactUpCost, forgeShortfall, upgradeArtifact } from "@/core/forge";
import {
  firstNewVisibleIndex,
  listWindow,
  nextListLimit,
  nextRevealCount,
  previousListLimit,
  previousListStep,
} from "@/core/listRender";
import { codexMomentText } from "@/ui/codexMoment";
import { useQuestsStore } from "@/stores/quests";
import { cnNumber, formatGN, formatPercent, formatSignedPercent } from "@/utils/format";
import { gnZero, isZero } from "@/utils/gnum";
import { STAT_NAMES } from "@/data/statNames";
import { activeVowTaboo } from "@/core/samsaraService";
import { activeLifeTrial, lifeTrialBansItem } from "@/core/lifeTrialService";
import type { AnyStatKey } from "@/types";

const inventory = useInventoryStore();
const resources = useResourcesStore();
const player = usePlayerStore();
const quests = useQuestsStore();
const ui = useUiStore();

/**
 * 本世立的题忌法宝时，给一句服前警告（第 472 轮）。
 *
 * 与 `InventoryView` 的丹药那一句同源：都读 `activeVowTaboo()`，与
 * `noteTaboo("artifact")` 的破题 toast 用的是同一份 vow 与同一个 lifeThemeDef。
 * 故界面上这句话与真的破题必然是同一件事。
 *
 * 未立题 / 已破题 / 该题不忌法宝 —— 三种都返回空串，界面据此不出那一行。
 */
const artifactVowWarn = computed(() => {
  const t = activeVowTaboo();
  return t?.taboo === "artifact" ? `立誓「${t.vow}」——祭炼即破题,此世所得落空` : "";
});

const artifactSlots = computed(
  () => artifactSlotsFor(player.major) + artifactSlotBonus(player.reincarnation.heritage),
);
/** 开第二法宝位的那一境的名字 —— 门槛挪动时文案跟着走,不手写「元婴」 */
const artifactUnlockRealm = computed(() => REALMS[ARTIFACT_SLOT_UNLOCK_MAJOR]?.name ?? "");

const artifactRows = computed(() =>
  inventory.artifacts
    .map((a) => {
      const def = artifactDef(a.defId);
      if (!def) return null;
      const upCost = artifactUpCost(a.defId);
      const short = upCost
        ? forgeShortfall(upCost, {
            wudao: resources.wudao,
            spiritStone: resources.spiritStone,
          })
        : { dust: 0, wudao: 0, stone: gnZero() };
      const placement = planArtifactPlacement(
        inventory.equippedArtifacts,
        a.defId,
        artifactSlots.value,
      );
      const replacedDef = placement.removedId ? artifactDef(placement.removedId) : undefined;
      const seatIndex = inventory.equippedArtifacts.indexOf(a.defId);
      return {
        owned: a,
        def,
        upCost,
        short,
        // 炼化既花悟道也花灵石:按下之前就得看得出付不付得起(见 forge.artifactUpCost)
        upAffordable:
          !upCost || (resources.wudao >= upCost.wudao && resources.hasStone(upCost.stone)),
        equipped: inventory.equippedArtifacts.includes(a.defId),
        seat: seatIndex >= 0 ? seatIndex + 1 : null,
        replaced:
          placement.action === "replaced" && replacedDef
            ? { def: replacedDef, seat: (placement.removedIndex ?? 0) + 1 }
            : null,
        /**
         * 它何时来的 —— 与装备图鉴、丹药图鉴、灵兽谱、称号谱同一份道历
         * (见 ui/codexMoment)。法宝是最稀缺的一类,却此前是四册里唯一不报这一刻的:
         * 收进册里的一件,分不出是刚得的还是早就有的。
         *
         * 键名必须与 collect() 写的一致(`${category}:${id}`);旧档没有读数时
         * codexMomentText 会照实说「早年收录」,不补造。
         */
        momentText: codexMomentText(quests.collectedMoment[`artifact:${a.defId}`]),
        /**
         * 品评 —— 这一档凭什么(见 data/qualityVerdicts)。
         * 行卡上只报「这是哪一档」,而这一档为什么值得,与器评帖读同一份。
         */
        verdict: qualityVerdict(def.quality),
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null)
    // 与行囊同一套排法:品质降序 → 祭炼高的在前(此前按入手先后排,越捡越乱)
    .sort(
      (a, b) =>
        qualityDef(b.def.quality).rank - qualityDef(a.def.quality).rank ||
        b.owned.level - a.owned.level ||
        a.def.name.localeCompare(b.def.name),
    ),
);

const artifactSummary = computed(() =>
  artifactDeskSummary(
    artifactRows.value.map((row) => ({
      equipped: row.equipped,
      hasUpgrade: row.upCost !== null,
      affordable: row.upAffordable,
    })),
    artifactSlots.value,
  ),
);

const equippedSeatRows = computed(() =>
  Array.from({ length: artifactSlots.value }, (_, index) => {
    const defId = inventory.equippedArtifacts[index] ?? null;
    return {
      defId,
      def: defId ? artifactDef(defId) : undefined,
      owned: defId ? inventory.artifacts.find((artifact) => artifact.defId === defId) : undefined,
    };
  }),
);

const artifactDeskSeal = computed(() =>
  artifactSummary.value.total === 0 ? "空" : artifactSummary.value.emptySlots > 0 ? "悬" : "满",
);

const artifactDeskLead = computed(() => {
  const summary = artifactSummary.value;
  if (summary.total === 0) {
    return {
      title: "尚无法宝随身",
      detail: "先去历练战利与际遇里寻第一件;得到后,这里会按位次摊开随身取舍、祭炼收益与两笔代价。",
    };
  }
  if (summary.emptySlots > 0) {
    return {
      title: `还有 ${summary.emptySlots} 个法宝位空悬`,
      detail: `全册存 ${summary.stored} 件;从下方选一件随身,或先把已在位者炼高一重。`,
    };
  }
  return {
    title: "法宝位已满",
    detail: `随身 ${summary.carried} 件,另存 ${summary.stored} 件;换入新法宝会替下最早随身的一件。`,
  };
});

const ARTIFACT_RENDER_BATCH = 6;
const ARTIFACT_RENDER_WINDOW = ARTIFACT_RENDER_BATCH * 2;
const artifactLimit = ref(ARTIFACT_RENDER_BATCH);
const artifactPage = computed(() =>
  listWindow(artifactRows.value, artifactLimit.value, ARTIFACT_RENDER_WINDOW),
);
/** 这一批真正放出多少件 —— 按钮文案与 data-promised 共用,不许各算一遍 */
const artifactPromise = computed(() =>
  nextRevealCount(artifactPage.value.hidden, ARTIFACT_RENDER_BATCH),
);
const moreArtifactText = computed(() => {
  const next = artifactPromise.value;
  return `再看 ${next} 件 · 余 ${artifactPage.value.hidden}`;
});
const previousArtifactText = computed(
  () =>
    `前一批 ${previousListStep(
      artifactPage.value.shown,
      artifactRows.value.length,
      ARTIFACT_RENDER_BATCH,
    )} 件`,
);

function focusArtifactRow(index = 0): void {
  void nextTick(() => {
    const rows = document.querySelectorAll<HTMLElement>("[data-artifact-row]");
    rows[Math.min(Math.max(0, index), rows.length - 1)]?.focus();
  });
}

function focusArtifactRowById(defId: string): void {
  void nextTick(() => {
    const selector = `[data-artifact-row="${CSS.escape(defId)}"]`;
    const row = document.querySelector<HTMLElement>(selector);
    if (row) {
      row.focus();
      return;
    }
    // 炼化升高祭炼等级后会改同品阶内的次序,卡片可能跨出当前滑窗。
    // 把它新位置所在批次的末尾设为上限,前后移动都能重新把它纳入窗口。
    const index = artifactRows.value.findIndex((candidate) => candidate.def.id === defId);
    if (index < 0) return;
    const pageEnd = Math.ceil((index + 1) / ARTIFACT_RENDER_BATCH) * ARTIFACT_RENDER_BATCH;
    artifactLimit.value = Math.min(artifactRows.value.length, pageEnd);
    void nextTick(() => document.querySelector<HTMLElement>(selector)?.focus());
  });
}

function showMoreArtifacts(): void {
  const shownBefore = artifactPage.value.shown;
  const shownAfter = nextListLimit(shownBefore, artifactRows.value.length, ARTIFACT_RENDER_BATCH);
  artifactLimit.value = shownAfter;
  focusArtifactRow(firstNewVisibleIndex(shownBefore, shownAfter, ARTIFACT_RENDER_WINDOW));
}

function showPreviousArtifacts(): void {
  artifactLimit.value = previousListLimit(
    artifactPage.value.shown,
    artifactRows.value.length,
    ARTIFACT_RENDER_BATCH,
  );
  focusArtifactRow();
}

function toggleArtifact(defId: string): void {
  /*
   * 契禁法宝时不许装上(第 473 轮)——
   * 与 `noteTaboo("artifact")` 的破题判定同一个口子:`lifeTrialBansItem`。
   *
   * **只拦「装上」,不拦「收回」**:收回正是守戒,拦住它就等于把玩家锁在破题状态里。
   * 已装的旧档不在这里被强制卸下 —— 那会改变玩家上一刻的战力,且契约是「不祭」,
   * 从这一件起不祭即可。
   */
  const wearing = inventory.equippedArtifacts.includes(defId);
  if (!wearing && lifeTrialBansItem("artifact")) {
    ui.toast(`「${activeLifeTrial()?.name ?? "本世之契"}」在身,这一世不得祭用法宝`, "warn");
    return;
  }
  const plan = planArtifactPlacement(inventory.equippedArtifacts, defId, artifactSlots.value);
  const replaced = plan.removedId ? artifactDef(plan.removedId) : undefined;
  const result = inventory.toggleArtifact(defId, artifactSlots.value);
  if (result === "replaced") {
    ui.toast(
      replaced
        ? `法宝位已满,已替下 法 ${(plan.removedIndex ?? 0) + 1}「${replaced.name}」`
        : "法宝位已满,已替下最早随身的一件",
      "info",
    );
  }
  focusArtifactRowById(defId);
}

function refineArtifact(defId: string): void {
  if (upgradeArtifact(defId)) focusArtifactRowById(defId);
}

function passiveLines(defId: string, level: number): string[] {
  const def = artifactDef(defId);
  if (!def) return [];
  // 与属性汇总(store/inventory)同源:卡片上写多少,身上加的就是多少
  return Object.entries(artifactValue(def, level).passive).map(
    ([k, v]) => `${STAT_NAMES[k as AnyStatKey] ?? k} ${formatSignedPercent(v as number)}`,
  );
}

/** 神通主体那个数说的是什么(用药名之外的话:威力 / 护盾 / 破解…) */
const ACTIVE_NOUNS: Record<string, string> = {
  damage: "威力",
  drain: "威力",
  heal: "回复",
  shield: "护盾",
  weaken: "削弱",
  sunder: "破甲",
  purge: "挣脱",
};

/**
 * 祭炼下一重的账:被动逐项 + 神通主体 + 吸命回补,到顶的标「已至上限」。
 * 已达满重(artifactNextLevelGain 返回 null)时不显示这一行。
 */
function nextGainText(defId: string, level: number): string {
  const def = artifactDef(defId);
  const gain = def ? artifactNextLevelGain(def, level) : null;
  if (!gain) return "";
  const parts = gain.passive.map(
    (p) => `${STAT_NAMES[p.key] ?? p.key} ${formatPercent(p.from)} → ${formatPercent(p.to)}`,
  );
  if (gain.active) {
    const noun = ACTIVE_NOUNS[def!.active.effect.type] ?? "效果";
    /**
     * 零重就顶到封顶的那几件(神鞭的破甲、神魔镜的回补…)再炼也不会更高,
     * 写「50% → 50%(已至上限)」等于让人自己看出来 —— 直接说清只涨被动。
     */
    const alreadyCapped = gain.active.capped && Math.abs(gain.active.to - gain.active.from) < 1e-9;
    parts.push(
      alreadyCapped
        ? `神通${noun}已至上限(${formatPercent(gain.active.to)}),祭炼只涨被动`
        : `神通${noun} ${formatPercent(gain.active.from)} → ${formatPercent(gain.active.to)}${gain.active.capped ? "(已至上限)" : ""}`,
    );
  } else {
    parts.push("神通不随祭炼变");
  }
  if (gain.heal) {
    const healCapped = gain.heal.capped && Math.abs(gain.heal.to - gain.heal.from) < 1e-9;
    parts.push(
      healCapped
        ? `回补已至上限(${formatPercent(gain.heal.to)}),祭炼只涨被动`
        : `回补 ${formatPercent(gain.heal.from)} → ${formatPercent(gain.heal.to)}${gain.heal.capped ? "(已至上限)" : ""}`,
    );
  }
  return parts.join(" · ");
}
</script>
