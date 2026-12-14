<template>
  <div class="folio-page folio-page--stack stagger-in">
    <!--
      compact:行囊页的主视觉是九佩陈列(InventoryReliquary),卷首因此占 205px。
      它是「一眼看个大概」的图,不是此刻要操作的东西 —— 收进「观 象」,
      首屏让给今日检点与九席。
    -->
    <FolioPageHeader title="行囊" subtitle="九佩随身,余珍入藏" featured compact>
      <!--
        行囊的底 —— 按**这一页正在看的那一席**取景。

        复用器评帖那条 `sceneTerrainOfSlot`:九个部位各一片天,而这一屏的主视觉
        (`InventoryReliquary`)本来就在讲九佩;页签从「装备」切到「丹匣」时,
        取景跟着那一册走,不是一律一片坡。

        落法是 backdrop 槽(最底层、不占布局),正文一个字都不动。
        点景只取地面那半:卷首压着「器灵尘」那行读数与九佩的格。
      -->
      <template #backdrop>
        <InkScene class="inventory-masthead__scene" :terrain="mastheadTerrain" :marks="'ground'" />
      </template>
      <template #meta>
        <div class="inventory-masthead__meta">
          <span
            >器灵尘 <strong class="tabular">{{ formatExact(resources.dust) }}</strong></span
          >
        </div>
      </template>
      <template #visual>
        <InventoryReliquary
          :slots="SLOTS"
          :filled-slots="filledEquipSlots"
          :bag-count="inventory.bagItems.length"
          :capacity="BAG_CAPACITY"
        />
      </template>
    </FolioPageHeader>

    <!-- 页签 -->
    <InkTabs v-model="tab" :tabs="TABS" class="inventory-tabs folio-span-all mt-3" />

    <!-- 装备:一册连续行囊续卷 -->
    <template v-if="tab === 'equip'">
      <!--
        行囊不再把检点、九佩与藏品拆成三张同权卡纸。
        今日检点先答「这一批新得什么、哪几席能换」,九席与藏品沿同一册续读;
        所有读数仍直读原核心清单,这里只重排阅读层级。
      -->
      <article
        class="inventory-register folio-span-all"
        data-inventory-register
        data-inventory-register-tab="equip"
      >
        <section
          class="inventory-register__chapter inventory-briefing"
          data-inventory-overview
          data-inventory-chapter="briefing"
          :data-inventory-bag-count="inventory.bagItems.length"
          :data-inventory-new-count="inventory.newItemCount"
          :data-inventory-upgrade-count="upgradeRows.length"
        >
          <FolioChapterHead
            data-inventory-chapter-head
            :index="briefingChapter.index"
            :title="briefingChapter.title"
            :hint="briefingChapter.hint"
          >
            <template #actions>
              <button
                type="button"
                class="inventory-briefing__tool"
                aria-label="智能收纳设置"
                :aria-expanded="smartOpen"
                @click="smartOpen = true"
              >
                收纳{{ settings.smartKeep.enabled ? "·启" : "" }}
              </button>
              <button
                type="button"
                class="inventory-briefing__tool"
                aria-label="批量分解装备"
                :aria-expanded="decomposeOpen"
                @click="decomposeOpen = true"
              >
                分解
              </button>
            </template>
          </FolioChapterHead>

          <div class="inventory-briefing__summary">
            <div class="inventory-briefing__reading">
              <span class="inventory-briefing__eyebrow">藏珍</span>
              <p data-inventory-capacity class="tabular">
                <strong>{{ inventory.bagItems.length }}</strong>
                <span>/ {{ BAG_CAPACITY }}</span>
              </p>
              <span class="inventory-briefing__foot"
                >余位 <b class="tabular">{{ BAG_CAPACITY - inventory.bagItems.length }}</b></span
              >
            </div>
            <div class="inventory-briefing__reading inventory-briefing__reading--new">
              <span class="inventory-briefing__eyebrow">新得</span>
              <p class="tabular">
                <strong>{{ inventory.newItemCount }}</strong>
                <span>件</span>
              </p>
              <button
                v-if="inventory.newItemCount > 0"
                type="button"
                data-inventory-new-toggle
                class="inventory-briefing__new-toggle"
                :aria-pressed="itemScope === 'new'"
                @click="itemScope = itemScope === 'new' ? 'all' : 'new'"
              >
                {{ itemScope === "new" ? "看全部" : "只看新得" }}
              </button>
              <span v-else class="inventory-briefing__foot">已看尽</span>
            </div>
            <div class="inventory-briefing__reading inventory-briefing__reading--upgrade">
              <span class="inventory-briefing__eyebrow">可换</span>
              <p class="tabular">
                <strong>{{ upgradeRows.length }}</strong>
                <span>{{ upgradeRows.length ? "槽" : "无事" }}</span>
              </p>
              <span class="inventory-briefing__foot">只计真实战力更高</span>
            </div>
          </div>

          <div class="inventory-briefing__decision">
            <div class="inventory-briefing__candidates">
              <span class="inventory-briefing__eyebrow">可动槽</span>
              <div v-if="upgradeRows.length" class="inventory-briefing__upgrade-slots">
                <button
                  v-for="row in upgradeRows"
                  :key="row.slot"
                  type="button"
                  :data-inventory-upgrade-slot="row.slot"
                  class="inventory-briefing__slot"
                  :aria-label="`查看${EQUIP_SLOT_NAMES[row.slot]}候选,${upgradeText(row)}`"
                  @click="pickerSlot = row.slot"
                >
                  {{ EQUIP_SLOT_NAMES[row.slot] }}
                  <span class="tabular text-jade">{{ upgradeText(row) }}</span>
                  <span aria-hidden="true">›</span>
                </button>
              </div>
              <!--
                空态**不复述「没有」** —— 紧邻的禁用按钮已经写着「已无可换之器」,
                上方读数也写着「可换 0 无事」。同一块里三次同义,读完才知道没东西可换。
                空态该答的是玩家真正的下一个问题:「是不是我漏了什么?」——
                故说出判定依据:只比真实战力,品阶更高但战力更低的不算。
                那句「只计真实战力更高」就在同一块里,这里正好接住它。
              -->
              <p v-else class="inventory-briefing__empty">
                按真实战力比过 {{ cnNumber(equipSlotCount) }} 席,没有更高的了。
              </p>
            </div>
            <button
              class="inventory-briefing__wear"
              :disabled="upgradeRows.length === 0"
              :aria-label="
                upgradeRows.length
                  ? `一键换上 ${upgradeRows.length} 个槽位的最强装备`
                  : '已无可换之器'
              "
              @click="wearEquipBest"
            >
              {{ upgradeRows.length ? `一键 · 换上 ${upgradeRows.length} 槽最强` : "已无可换之器" }}
            </button>
          </div>

          <div v-if="setRows.length" class="inventory-briefing__resonance">
            <div class="inventory-briefing__resonance-head">
              <span class="inventory-briefing__eyebrow">共鸣</span>
              <span class="inventory-briefing__foot">同组两件即共鸣,机制不叠数值</span>
            </div>
            <div v-for="s in setRows" :key="s.def.id" class="inventory-briefing__resonance-row">
              <span class="font-kai" :class="s.active ? 'text-jade' : 'text-ink-soft'">{{
                s.def.name
              }}</span>
              <span class="tabular" :class="s.active ? 'text-jade' : 'text-ink-faint'"
                >{{ s.count }}/{{ s.def.required }}</span
              >
              <span class="inventory-briefing__resonance-copy">{{ s.def.effectDesc }}</span>
              <button
                type="button"
                class="inventory-briefing__resonance-action"
                :aria-label="`穿齐${s.def.name}`"
                @click="wearSetOf(s.def.id)"
              >
                穿齐 →
              </button>
            </div>
          </div>
        </section>

        <div class="inventory-register__lower">
          <section
            class="inventory-register__chapter inventory-equipment"
            data-inventory-chapter="seats"
            data-inventory-equipment
          >
            <FolioChapterHead
              data-inventory-chapter-head
              :index="seatsChapter.index"
              :title="seatsChapter.title"
              :hint="seatsChapter.hint"
              :fact="`${equippedCount} / ${SLOTS.length} 已佩`"
            />
            <div class="inventory-equipment__grid">
              <button
                v-for="(row, index) in slotRows"
                :key="row.slot"
                :data-equip-slot="row.slot"
                :data-equip-upgrade="row.upgrade ? row.upgrade.slot : undefined"
                class="inventory-seat"
                :class="{ 'is-upgradable': row.upgrade, 'is-empty': !row.item }"
                :aria-label="slotAriaLabel(row)"
                @click="pickerSlot = row.slot"
              >
                <span class="inventory-seat__number tabular" aria-hidden="true">
                  {{ String(index + 1).padStart(2, "0") }}
                </span>
                <span class="inventory-seat__head">
                  <span class="inventory-seat__name">{{ row.name }}</span>
                  <!--
                    这一格还有几件同槽装备可换。
                    此前写作「{{ row.stock }} 候」，而同一元素的 aria-label 念的是
                    「件同席候选」—— 同一个数在视觉与读屏上叫两个名字。
                    且「1 候」在中文里不成立：「一候」是时间单位（五日一候），
                    要指候选就得说「1 件候选」。现在两边同称「候选」。
                  -->
                  <span v-if="row.stock" class="inventory-seat__stock">候选 {{ row.stock }}</span>
                </span>
                <span v-if="row.item && row.template" class="inventory-seat__piece">
                  <GameIcon
                    :name="row.template.icon"
                    :size="17"
                    :style="{ color: qualityDef(row.item.quality).color }"
                  />
                  <span class="inventory-seat__piece-copy">
                    <span class="inventory-seat__piece-line">
                      <!--
                        稀有档的形状线索 —— 与候选清单、功法书目、法宝行卡、灵兽谱同一枚
                        (见 ui/qualityTier:「稀有档另有 QualitySeal 角章作形状线索」)。
                        九佩是每局都在眼前的那一屏,九张并排、颜色相近的邻格挨得最近;
                        同一件装备在候选清单里有章、在这里没有,是两处长得不一样。
                      -->
                      <QualitySeal
                        v-if="isRareQuality(row.item.quality)"
                        :quality="row.item.quality"
                        :size="13"
                        class="inventory-seat__seal"
                        data-inventory-seat-seal
                      />
                      <span
                        class="inventory-seat__piece-name"
                        :style="{ color: qualityDef(row.item.quality).color }"
                      >
                        {{ row.template.name }}
                        <span v-if="row.item.level > 0" class="tabular">+{{ row.item.level }}</span>
                      </span>
                    </span>
                    <span v-if="row.item.note" class="inventory-seat__note">{{
                      row.item.note
                    }}</span>
                  </span>
                </span>
                <span v-else class="inventory-seat__blank">空悬待补</span>
                <span class="inventory-seat__state">
                  <template v-if="row.upgrade">
                    换 <span class="tabular">{{ upgradeText(row.upgrade) }}</span>
                  </template>
                  <template v-else-if="row.item">在佩</template>
                  <template v-else>空席</template>
                </span>
              </button>
            </div>
            <p class="inventory-equipment__foot">
              点一席查看同席候补;行囊满时新掉落自动折作器灵尘。
            </p>
          </section>

          <section
            class="inventory-register__chapter inventory-collection"
            data-inventory-chapter="collection"
            :data-inventory-total="visibleItems.length"
            :data-inventory-start="itemPage.start"
            :data-inventory-scope="itemScope"
            :data-inventory-new-total="inventory.newItemCount"
          >
            <FolioChapterHead
              data-inventory-chapter-head
              :index="collectionChapter.index"
              :title="collectionChapter.title"
              :hint="collectionChapter.hint"
            />
            <p class="inventory-collection__readout tabular">{{ itemListHint }}</p>
            <div v-if="visibleItems.length" class="inventory-collection__grid">
              <InventoryCollectionRow
                v-for="row in itemPage.visible"
                :key="row.item.uid"
                :item="row.item"
                :equipped="row.equipped"
                :is-new="row.isNew"
                @open="openDetail"
              />
            </div>
            <p v-else class="empty-note mt-4 text-center text-body text-ink-faint">
              行囊空空,去历练中寻些机缘吧
            </p>
            <!--
              背包一次只留一批:首批之外由玩家显式续开,「前一批」保证整份行囊仍逐件可达。
            -->
            <div
              v-if="itemPage.hidden > 0 || itemPage.start > 0"
              class="inventory-collection__pager mt-3"
            >
              <button
                v-if="itemPage.start > 0"
                data-inventory-prev
                class="btn-ghost !py-2 !text-body"
                :aria-label="previousItemsLabel"
                @click="showPreviousItems"
              >
                {{ previousItemsLabel }}
              </button>
              <button
                v-if="itemPage.hidden > 0"
                class="btn-ghost !py-2 !text-body"
                :aria-label="moreItemsLabel"
                @click="showMoreItems"
              >
                {{ moreItemsLabel }}
              </button>
            </div>
          </section>
        </div>
      </article>
    </template>

    <!-- 丹药 -->
    <template v-else-if="tab === 'pill'">
      <article
        class="inventory-register folio-span-all"
        data-inventory-register
        data-inventory-register-tab="pill"
      >
        <div class="inventory-register__lower">
          <section
            class="inventory-register__chapter inventory-workshop"
            data-inventory-workshop
            data-inventory-chapter="workshop"
          >
            <FolioChapterHead
              data-inventory-chapter-head
              :index="pillWorkshopChapter.index"
              :title="pillWorkshopChapter.title"
              :hint="pillWorkshopChapter.hint"
              :fact="pillWorkshopFact"
            />
            <div class="inventory-workshop__grid">
              <!-- 开炉炼丹:入口置顶,点开弹窗 -->
              <button
                class="inventory-workshop__entry inventory-workshop__entry--brew"
                data-inventory-workshop-entry="brew"
                @click="craftOpen = true"
              >
                <span class="inventory-workshop__seal" aria-hidden="true">炉</span>
                <span class="inventory-workshop__copy">
                  <span class="inventory-workshop__name">开炉炼丹</span>
                  <span class="inventory-workshop__detail">
                    {{ recipes.length > 0 ? "按现有丹方开炉,缺料会逐项摊开" : "尚不知任何丹方" }}
                  </span>
                </span>
                <span class="inventory-workshop__go">入炉 →</span>
              </button>

              <!-- 灵草坊(ISS-306):灵石购草 —— 草比石贵,想补哪一品,明码标价(极贵) -->
              <button
                class="inventory-workshop__entry inventory-workshop__entry--shop"
                data-inventory-workshop-entry="shop"
                @click="marketOpen = true"
              >
                <span class="inventory-workshop__seal" aria-hidden="true">坊</span>
                <span class="inventory-workshop__copy">
                  <span class="inventory-workshop__name">灵草坊</span>
                  <span class="inventory-workshop__detail">
                    灵石买草 · 凡品 {{ formatGN(herbBuyPrice(1)) }} 灵石一株,道品
                    {{ formatGN(herbBuyPrice(5)) }} 灵石一株
                  </span>
                </span>
                <span class="inventory-workshop__go">问价 →</span>
              </button>
            </div>
          </section>

          <section
            class="inventory-register__chapter inventory-pill-cabinet"
            data-inventory-pill-cabinet
            data-inventory-chapter="cabinet"
          >
            <FolioChapterHead
              data-inventory-chapter-head
              :index="pillCabinetChapter.index"
              :title="pillCabinetChapter.title"
              :hint="pillCabinetChapter.hint"
              :fact="pillCabinetFact"
            />
            <!-- 丹匣:格子只给图标、名号与存量,详情看弹窗 -->
            <div v-if="pillRows.length" class="inventory-pill-cabinet__grid">
              <ItemCell
                v-for="row in pillRows"
                :key="row.def!.id"
                :icon="row.def!.icon"
                :name="row.def!.name"
                :tone="qualityDef(row.def!.quality).color"
                :quality="row.def!.quality"
                :foot="`×${row.count}`"
                :label="`${qualityDef(row.def!.quality).name}·${row.def!.name} · 存 ${row.count}`"
                ledger
                @open="pillDetail = row.def!.id"
              />
            </div>
            <p v-else class="empty-note mt-4 text-center text-body text-ink-faint">
              丹匣空空,去藏经阁参悟丹方,或去坊市收购几株灵草
            </p>
          </section>
        </div>
      </article>
    </template>

    <!-- 材料 -->
    <template v-else-if="tab === 'material'">
      <!--
        六格材料原先混成一排:灵草/玄铁/残页/器灵尘/悟道点/灵石,彼此的用途
        差得很远(前四样进炉子,后两样进账本)。炉材与账材各占一章 ——
        找「炼制要什么」与「我还有多少底子」是两件事。
      -->
      <article
        class="inventory-register folio-span-all"
        data-inventory-register
        data-inventory-register-tab="material"
        data-inventory-materials
      >
        <div class="inventory-register__lower inventory-register__lower--material">
          <section
            class="inventory-register__chapter inventory-material-group"
            data-inventory-material-group="craft"
            data-inventory-chapter="craft"
          >
            <FolioChapterHead
              data-inventory-chapter-head
              :index="craftChapter.index"
              :title="craftChapter.title"
              :hint="craftChapter.hint"
              :fact="`${craftMaterials.length} 类`"
            />
            <div class="inventory-material-group__grid">
              <ItemCell
                v-for="m in craftMaterials"
                :key="m.key"
                :icon="m.icon"
                :name="m.name"
                plain
                ledger
                :icon-class="m.color"
                :foot="m.display"
                :label="`${m.name} ${m.display}`"
                @open="materialDetail = m.key"
              />
            </div>
          </section>
          <section
            class="inventory-register__chapter inventory-material-group"
            data-inventory-material-group="stock"
            data-inventory-chapter="stock"
          >
            <FolioChapterHead
              data-inventory-chapter-head
              :index="stockChapter.index"
              :title="stockChapter.title"
              :hint="stockChapter.hint"
              :fact="`${stockMaterials.length} 类`"
            />
            <div class="inventory-material-group__grid">
              <ItemCell
                v-for="m in stockMaterials"
                :key="m.key"
                :icon="m.icon"
                :name="m.name"
                plain
                ledger
                :icon-class="m.color"
                :foot="m.display"
                :label="`${m.name} ${m.display}`"
                @open="materialDetail = m.key"
              />
            </div>
          </section>
        </div>
      </article>
    </template>

    <!-- 法宝:面板不是弹窗,整段在 ArtifactPanel(祭炼的账随面板走) -->
    <template v-else>
      <article
        class="inventory-register folio-span-all"
        data-inventory-register
        data-inventory-register-tab="artifact"
      >
        <section
          class="inventory-register__chapter inventory-artifacts"
          data-inventory-artifacts
          data-inventory-chapter="artifact"
        >
          <FolioChapterHead
            data-inventory-chapter-head
            :index="artifactChapter.index"
            :title="artifactChapter.title"
            :hint="artifactChapter.hint"
            :fact="artifactChapterFact"
          />
          <ArtifactPanel />
        </section>
      </article>
    </template>

    <!-- 丹药详情 -->
    <BaseModal
      :open="currentPill !== null"
      :title="currentPill?.def?.name ?? ''"
      @close="pillDetail = null"
    >
      <template v-if="currentPill?.def">
        <!--
          这一味丹**做什么用** —— 整屏原先的画面是一枚 24px 图标,而图标只有八种:
          75 味丹挤在八种图形上,一眼分不出这是修为丹还是寿元丹。

          取景读 `pillEffectOf` 判出来的那五类(修为 / 灵气 / 寿元 / 悟道 / 增益),
          它直接读 `PillDef.instant` 里结构化的药力,不另立一份对照表;
          也不读玩家脚下那片地 —— 这一窗讲的是"这一枚是干什么的"。

          落法是卷首一条背景层:这一窗正文是品评、风味、效果、熟练度与服前提示,
          画排进流里就会把它们推下去。
        -->
        <div class="pill-detail__scene">
          <InkScene
            :terrain="sceneTerrainOfPill(pillEffectOf(currentPill.def))"
            :marks="false"
            aria-hidden="true"
          />
        </div>
        <div class="flex items-center gap-3">
          <span
            class="grid h-12 w-12 shrink-0 place-items-center rounded-[2px]"
            :style="{
              color: qualityDef(currentPill.def.quality).color,
              background: colorWithAlpha(qualityDef(currentPill.def.quality).color, 0.08),
            }"
          >
            <GameIcon :name="currentPill.def.icon" :size="24" />
          </span>
          <div class="min-w-0">
            <p class="text-body" :style="{ color: qualityDef(currentPill.def.quality).color }">
              {{ qualityDef(currentPill.def.quality).name }}
            </p>
            <p class="text-body text-ink-faint tabular">持有 ×{{ currentPill.count }}</p>
          </div>
        </div>
        <!--
          品评 —— 这一档凭什么(见 data/qualityVerdicts)。上面那一行只报「这是哪一档」,
          这一句才说那一档凭什么;与器评帖、藏珍详情、功法详情读同一份。
        -->
        <p
          v-if="pillVerdictLine"
          class="mt-2 font-kai text-body"
          :style="{ color: qualityTextColor(currentPill.def.quality) }"
          data-pill-verdict-line
        >
          {{ pillVerdictLine }}
        </p>
        <p class="mt-3 t-body text-ink-soft">{{ currentPill.def.desc }}</p>
        <!-- 效果与来路:丹药卡片此前只有风味与数量,服下去会怎样一个字都没说 -->
        <p class="mt-2 whitespace-pre-line t-body text-qing">
          {{ pillFuncText(currentPill.def) }}
        </p>
        <p v-if="pillMasteryText(currentPill.def.id)" class="mt-1 text-body text-ink-faint">
          {{ pillMasteryText(currentPill.def.id) }}
        </p>
        <!--
          服前把叠层/将顶摊明(与修行快捷卡同口径 buffOverflowOf):增益丹顶满再吃 = 白费,
          usePill 在 full 也照吃,不能等服后 toast 才明白 —— 决策就地可见。
        -->
        <p
          v-if="currentPillHint"
          class="mt-1 text-body"
          :class="
            currentPillHint.tone === 'cinnabar'
              ? 'text-cinnabar'
              : currentPillHint.tone === 'amber'
                ? 'text-amber-ink'
                : 'text-ink-faint'
          "
        >
          {{ currentPillHint.text }}
        </p>
      </template>
      <template #footer>
        <div class="flex gap-2">
          <!-- 即时丹才许连服:增益丹药力一顶后面全白吃,不挂批量按钮(涉策 buffOverflowOf) -->
          <button
            v-if="canBatchPill"
            class="btn-ghost flex-1"
            :disabled="currentPillOverflow === 'full'"
            @click="onUsePillBatch()"
          >
            连服 ×{{ PILL_BATCH }}
          </button>
          <button
            class="btn-seal flex-1"
            :disabled="currentPillOverflow === 'full'"
            @click="onUsePill()"
          >
            服 用
          </button>
        </div>
      </template>
    </BaseModal>

    <!-- 材料详情 -->
    <BaseModal
      :open="currentMaterial !== null"
      :title="currentMaterial?.name ?? ''"
      @close="materialDetail = null"
    >
      <template v-if="currentMaterial">
        <div class="flex items-center gap-3">
          <span class="grid h-12 w-12 shrink-0 place-items-center rounded-[2px] bg-ink/5">
            <GameIcon :name="currentMaterial.icon" :size="24" :class="currentMaterial.color" />
          </span>
          <div class="min-w-0">
            <p class="font-kai text-section text-ink tabular">{{ currentMaterial.full }}</p>
            <p class="text-note text-ink-faint">现有</p>
          </div>
        </div>
        <!--
          灵草五品:总读数归一堆,看不出这一品的方子够不够。逐品列出持有 ——
          与炼丹头 / 灵草坊同一套分档读数(herbGradeHeld / herbOf 同源)。
        -->
        <template v-if="currentMaterial.key === RESOURCE_LABELS.herb">
          <p class="mt-3 text-note text-ink-faint">分品持有</p>
          <div class="mt-1 flex flex-wrap gap-1.5">
            <span
              v-for="g in HERB_GRADES"
              :key="g"
              class="chip-ink !py-0.5 !px-2 !text-note tabular"
              :class="herbGradeHeld(g) > 0 ? 'text-jade' : 'text-ink-faint'"
              :title="HERB_GRADE_NAMES[g]"
            >
              {{ HERB_GRADE_SHORT[g] }} {{ herbGradeHeld(g) }}
            </span>
          </div>
        </template>
        <p class="mt-3 t-body text-ink-soft">{{ currentMaterial.desc }}</p>
      </template>
      <template #footer>
        <button class="btn-seal w-full" @click="materialDetail = null">收 起</button>
      </template>
    </BaseModal>

    <!-- 灵草坊:弹窗本体在 HerbShopDialog,坊里的账在 useHerbShop(两处同源) -->
    <HerbShopDialog :open="marketOpen" @close="marketOpen = false" />

    <!-- 开炉炼丹:弹窗本体在 BrewingDialog,炉前的账在 useBrewing(两处同源) -->
    <BrewingDialog
      :open="craftOpen"
      @close="craftOpen = false"
      @open-herb-shop="marketOpen = true"
    />

    <!-- 部位候选列表:弹窗本体在 SlotCandidatesDialog,候选的账(战 ±N)随它走 -->
    <SlotCandidatesDialog :slot-name="pickerSlot" @close="pickerSlot = null" />

    <!-- 一键分解 + 智能收纳:弹窗本体在 DismantleDialog(两扇共用一个容器),开关留本页 -->
    <DismantleDialog
      :decompose-open="decomposeOpen"
      :smart-open="smartOpen"
      @close-decompose="decomposeOpen = false"
      @close-smart="smartOpen = false"
    />
  </div>
</template>

<script setup lang="ts">
import "@/styles/pages/inventory.css";
import { computed, nextTick, onUnmounted, ref, watch } from "vue";
import { useInventoryStore } from "@/stores/inventory";
import { useResourcesStore } from "@/stores/resources";
import { usePlayerStore } from "@/stores/player";
import { useUiStore } from "@/stores/ui";
import { useSettingsStore } from "@/stores/settings";
import { useCultivationStore } from "@/stores/cultivation";
import { qualityDef } from "@/data/qualities";
import QualitySeal from "@/components/common/QualitySeal.vue";
import { isRareQuality, qualityTextColor } from "@/ui/qualityTier";
import { qualityVerdict } from "@/data/qualityVerdicts";
import { pillDef } from "@/data/pills";
import { activeBuffsOf, buffOverflowOf, buffStackCount } from "@/core/engineBuffs";
import type { BuffOverflow } from "@/core/engineBuffs";
import {
  HERB_GRADES,
  HERB_GRADE_NAMES,
  HERB_GRADE_SHORT,
  herbBuyPrice,
  herbGradeOfMajor,
} from "@/data/herbGrades";
import { EQUIP_SLOT_NAMES, equipmentTemplate } from "@/data/equipment";
import { cnNumber } from "@/utils/format";
import { BAG_CAPACITY } from "@/data/constants";
import { RESOURCE_LABELS } from "@/data/resourceNames";
import { PILL_BATCH, qiPillOverflow, usePill, usePillBatch } from "@/core/pillService";
import { equipAllBest, equipSetCombo, equipUpgrades, type EquipUpgrade } from "@/core/equipBest";
import { equipSetDef, setCounts, type EquipSetDef } from "@/core/equipSet";
import { sortInventoryForAttention } from "@/core/inventoryPriority";
import {
  INVENTORY_RENDER_BATCH,
  INVENTORY_RENDER_WINDOW,
  inventoryWindow,
  nextInventoryLimit,
  previousInventoryLimit,
} from "@/core/inventoryRender";
import { firstNewVisibleIndex, nextRevealCount, previousListStep } from "@/core/listRender";
import { useLoreStore } from "@/stores/lore";
import { formatGN, formatExact, formatNum, formatPercent } from "@/utils/format";
import { colorWithAlpha } from "@/ui/colorVar";
import type { EquipSlot } from "@/types";
import FolioPageHeader from "@/components/common/FolioPageHeader.vue";
import InkTabs from "@/components/common/InkTabs.vue";
import GameIcon from "@/components/common/GameIcon.vue";
import InkScene from "@/components/common/InkScene.vue";
import { sceneTerrainOfSlot } from "@/ui/sceneTerrain";
import { sceneTerrainOfPill } from "@/ui/sceneTerrain";
import { pillEffectOf } from "@/ui/itemText";
import ArtifactPanel from "@/components/inventory/ArtifactPanel.vue";
import FolioChapterHead from "@/components/common/FolioChapterHead.vue";
import InventoryCollectionRow from "@/components/inventory/InventoryCollectionRow.vue";
import InventoryReliquary from "@/components/inventory/InventoryReliquary.vue";
import BaseModal from "@/components/common/BaseModal.vue";
import ItemCell from "@/components/common/ItemCell.vue";
import BrewingDialog from "@/components/inventory/BrewingDialog.vue";
import HerbShopDialog from "@/components/inventory/HerbShopDialog.vue";
import SlotCandidatesDialog from "@/components/inventory/SlotCandidatesDialog.vue";
import DismantleDialog from "@/components/inventory/DismantleDialog.vue";
import { useBrewing } from "@/composables/useBrewing";
import { useNow } from "@/composables/useNow";
import { useRouteTab } from "@/composables/useRouteTab";
import { INVENTORY_CHAPTERS } from "@/ui/navigation";
import { inventoryChapter, inventoryListHint, type InventoryTab } from "@/ui/inventoryDesk";
import { activeVowTaboo } from "@/core/samsaraService";

const inventory = useInventoryStore();
// 「新」角标清账时机 = 离开背包那一刻(路由无 keep-alive,离开即卸载):
// 若在挂载时清,首帧会把刚渲染出来的「新」立刻抹掉,玩家看不见哪个是新入包的。
// 挂着背包的整段看下来,离开时才把这一批记为已见 —— 下次进背包,新角标只归
// 这次离包之后新入的那几件(见 inventorySeen.spec)。
onUnmounted(() => inventory.markInventorySeen());
const resources = useResourcesStore();
// 响应式钟:丹药详情的顶满判据读它(药效到期按钮自己亮回来;与修行页同一把)
const now = useNow();
const ui = useUiStore();
const player = usePlayerStore();
const settings = useSettingsStore();

// 开炉炼丹:页面只管开关(craftOpen)与跳灵草坊(marketOpen),炉前的账全在 useBrewing
// —— 页面与 BrewingDialog 同源调用,不许另抄一份 computed(两份定义 = 两本账)。
// 页面只解构自己用到的那几样(丹方总数 / 逐品持有 / 效果文案);其余成员弹窗专用。
const { herbGradeHeld, recipes, pillFuncText } = useBrewing();

// 灵草坊(ISS-306):灵石购草 —— 开关(marketOpen)留页面,坊里的账在 useHerbShop
const marketOpen = ref(false);
const lore = useLoreStore();

// 修行页与玄枢寻册都能带 `?tab=` 直达分册;页面内换签也把落点写回地址。
const tab = useRouteTab(INVENTORY_CHAPTERS, "equip");

/*
 * 卷首那片天 —— 跟着页签走,不是一律一片坡。
 *
 * 「装备」那一册讲的是九处装配,取武器席那片天(器评帖同一条表);
 * 「丹药」那一册讲的是丹匣与开炉,取火域(炉与火);
 * 其余册(材料 / 藏珍)回到山岳 —— 那是这一作里「寻常之物」的底。
 *
 * 不新立一套表:`sceneTerrainOfSlot` 是器评帖那一轮建的,丹药那册直接用
 * `sceneTerrainOfPill` 的「炉」那一档语义,故这里按册 id 分派。
 */
const mastheadTerrain = computed(() => {
  if (tab.value === "pill") return sceneTerrainOfPill("exp");
  return sceneTerrainOfSlot("weapon");
});

/**
 * 丹药签的「现在能开炉」圆点:有一味方子门槛(blockers 空)且料钱两道账都付得起
 * 就亮 —— 判据与 craftPill 的 canPay 同一份形状(blockers 来自 craftability,
 * shortHerb/shortStone 与开炉行同源),人在装备页也能看见丹药页有活可干。
 */
const brewableNow = computed(
  () =>
    tab.value !== "pill" &&
    recipes.value.some((r) => r.able.blockers.length === 0 && !r.shortHerb && !r.shortStone),
);

const TABS = computed<{ id: InventoryTab; label: string; dot?: boolean }[]>(() =>
  INVENTORY_CHAPTERS.map((chapter) => ({
    id: chapter.id,
    label: chapter.label,
    dot: chapter.id === "pill" && brewableNow.value,
  })),
);

// ---- 装备:部位槽 + 部位候选列表 ----
const SLOTS: EquipSlot[] = [
  "weapon",
  "head",
  "body",
  "wrist",
  "belt",
  "boots",
  "necklace",
  "ring",
  "talisman",
];
const briefingChapter = inventoryChapter("briefing");
const seatsChapter = inventoryChapter("seats");
const collectionChapter = inventoryChapter("collection");
const pillWorkshopChapter = inventoryChapter("workshop");
const pillCabinetChapter = inventoryChapter("cabinet");
const craftChapter = inventoryChapter("craft");
const stockChapter = inventoryChapter("stock");
const artifactChapter = inventoryChapter("artifact");
const pickerSlot = ref<EquipSlot | null>(null);
type ItemScope = "all" | "new";
const itemScope = ref<ItemScope>("all");

/** 装备共鸣:已装备件里的同组计数(未满也列出来,让玩家知道差几件) */
const setRows = computed(() => {
  const counts = setCounts(inventory.equippedItems);
  return [...counts.entries()]
    .map(([id, count]) => {
      const def = equipSetDef(id);
      return def ? { def, count, active: count >= def.required } : null;
    })
    .filter((row): row is { def: EquipSetDef; count: number; active: boolean } => row !== null)
    .sort((a, b) => Number(b.active) - Number(a.active) || b.count - a.count);
});

/** 一键穿最强:换成几件就报几件,无事可换也照实说(与核心同一套清单) */
function wearEquipBest(): void {
  const n = equipAllBest(inventory);
  ui.toast(n > 0 ? `一键换装:换上 ${n} 件` : "已无可换之器,无需更动", n > 0 ? "success" : "info");
}

/** 穿齐某套:换成几件报几件;已穿更强的不动,幂等 */
function wearSetOf(setId: string): void {
  const n = equipSetCombo(inventory, setId);
  ui.toast(n > 0 ? `穿齐共鸣:换上 ${n} 件` : "此套已是最佳,无需更动", n > 0 ? "success" : "info");
}

/** 一键换装实际会动的槽 —— 卷首报价、槽位提示与按钮共用这一份 */
const upgradeRows = computed(() => equipUpgrades(inventory));

/**
 * 九佩的席数 —— 读 `SLOTS`(这一页真正陈列的那九席),不写死「九」。
 *
 * **不能用 `Object.keys(EQUIP_SLOT_NAMES).length`**:那张表有十项,
 * 第十项 `artifact`(法宝)单独成册、不在九佩里。第一版就是这么写的,
 * 实测渲染成「比过 十 席」,而同一页的章首写着「9 / 9 已佩」——
 * 两个数当场打架。空态那句是玩家判断「要不要去刷装备」的唯一依据,不能不对。
 */
const equipSlotCount = SLOTS.length;

function upgradeText(row: EquipUpgrade): string {
  return row.empty ? "补齐" : `战 +${formatGN(Math.round(row.delta))}`;
}

const slotRows = computed(() =>
  SLOTS.map((slot) => {
    const uid = inventory.equipped[slot];
    const item = uid ? inventory.findItem(uid) : undefined;
    return {
      slot,
      name: EQUIP_SLOT_NAMES[slot],
      item,
      template: item ? equipmentTemplate(item.templateId) : undefined,
      stock: inventory.bagItems.filter((it) => equipmentTemplate(it.templateId)?.slot === slot)
        .length,
      upgrade: upgradeRows.value.find((row) => row.slot === slot),
    };
  }),
);
const equippedCount = computed(() => slotRows.value.filter((row) => row.item).length);
const filledEquipSlots = computed(() =>
  slotRows.value.filter((row) => row.item).map((row) => row.slot),
);

function slotAriaLabel(row: (typeof slotRows.value)[number]): string {
  const worn =
    row.item && row.template
      ? `${row.template.name}${row.item.level > 0 ? `+${row.item.level}` : ""}`
      : "空悬";
  const upgrade = row.upgrade ? `,${upgradeText(row.upgrade)}可换` : "";
  return `${row.name},${worn},${row.stock} 件同席候选${upgrade}`;
}

/** 全部藏品(含佩戴中):本次新得先列,两组内部再按品质/层级降序 */
const allItems = computed(() =>
  sortInventoryForAttention(
    inventory.items.map((item) => ({
      item,
      equipped: inventory.equippedUids.has(item.uid),
      isNew: inventory.isNewItem(item.uid),
    })),
  ),
);

const visibleItems = computed(() =>
  itemScope.value === "new" ? allItems.value.filter((row) => row.isNew) : allItems.value,
);
const itemRenderLimit = ref(INVENTORY_RENDER_BATCH);
const itemPage = computed(() => inventoryWindow(visibleItems.value, itemRenderLimit.value));
const hiddenNewCount = computed(
  () => visibleItems.value.slice(itemPage.value.shown).filter((row) => row.isNew).length,
);
/** 这一批真正放出多少件 —— 按钮文案与 data-promised 共用,不许各算一遍 */
const itemPromise = computed(() => nextRevealCount(itemPage.value.hidden, INVENTORY_RENDER_BATCH));
const itemListHint = computed(() => {
  return inventoryListHint({
    total: visibleItems.value.length,
    start: itemPage.value.start,
    shown: itemPage.value.shown,
    scope: itemScope.value,
    newItemCount: inventory.newItemCount,
  });
});
const moreItemsLabel = computed(() => {
  const next = itemPromise.value;
  return `再看 ${next} 件 · 余 ${itemPage.value.hidden}${hiddenNewCount.value ? ` · 新入包 ${hiddenNewCount.value}` : ""}`;
});
const previousItemsLabel = computed(
  () =>
    `前一批 ${previousListStep(
      itemPage.value.shown,
      visibleItems.value.length,
      INVENTORY_RENDER_BATCH,
    )} 件`,
);

watch(itemScope, () => {
  itemRenderLimit.value = INVENTORY_RENDER_BATCH;
});
watch(
  () => inventory.newItemCount,
  (count) => {
    if (count === 0) itemScope.value = "all";
  },
);

function focusItem(index = 0): void {
  void nextTick(() => {
    const items = document.querySelectorAll<HTMLButtonElement>("main button[data-uid]");
    items[Math.min(Math.max(0, index), items.length - 1)]?.focus();
  });
}

function showMoreItems(): void {
  const shownBefore = itemPage.value.shown;
  const shownAfter = nextInventoryLimit(shownBefore, visibleItems.value.length);
  itemRenderLimit.value = shownAfter;
  focusItem(firstNewVisibleIndex(shownBefore, shownAfter, INVENTORY_RENDER_WINDOW));
}

function showPreviousItems(): void {
  itemRenderLimit.value = previousInventoryLimit(itemPage.value.shown, visibleItems.value.length);
  focusItem();
}

/** 部位候选弹窗(pickerRows / 换装 / 卸下)在 SlotCandidatesDialog —— 候选的账随弹窗走 */

function openDetail(uid: string): void {
  ui.equipDetailUid = uid;
}

const pillRows = computed(() =>
  Object.entries(inventory.pills)
    .map(([id, count]) => ({ def: pillDef(id), count }))
    .filter((x) => x.def !== undefined && x.count > 0)
    .sort((a, b) => qualityDef(b.def!.quality).rank - qualityDef(a.def!.quality).rank),
);
const pillTotal = computed(() => pillRows.value.reduce((sum, row) => sum + row.count, 0));
const majorHerbGrade = computed(() => herbGradeOfMajor(player.major));
const majorHerbHeld = computed(() => herbGradeHeld(majorHerbGrade.value));
const pillWorkshopFact = computed(
  () =>
    `${recipes.value.length} 方 · ${HERB_GRADE_SHORT[majorHerbGrade.value]}灵草 ${majorHerbHeld.value}`,
);
const pillCabinetFact = computed(() => `${pillRows.value.length} 味 · ${pillTotal.value} 枚`);
const artifactChapterFact = computed(
  () => `${inventory.artifacts.length} 件 · ${inventory.equippedArtifacts.length} 随身`,
);

// 修行 store:丹药详情的服前判定(buffOverflowOf)与增益叠数要读当前 buff;
// 开炉幕的炼丹增益(alchemyBuffRows)也用它,如今在 useBrewing 里自取同一单例。
const cult = useCultivationStore();

/**
 * 材料的图标色 —— 一律走色板真类,且各按物性给色:
 * 灵草(木性)、玄铁(金性)、残页与悟道点(文墨)、器灵尘(器)、灵石(金贵)。
 * 曾经六格全是 ink-soft,格子里的图标只剩「黑白剪影」一种身份,
 * 于是四列格子最大的那块面积(图标)不承担任何识别功能。
 */
const materialRows = computed(() => [
  {
    icon: "leaf",
    name: RESOURCE_LABELS.herb,
    desc: "炼丹的根本",
    value: resources.herb,
    color: "text-jade",
  },
  {
    icon: "mountain",
    name: RESOURCE_LABELS.ore,
    desc: "筑造与炼器之材",
    value: resources.ore,
    color: "text-ink-soft",
  },
  {
    icon: "scroll",
    name: RESOURCE_LABELS.page,
    desc: "集残页可参悟功法",
    value: resources.page,
    color: "text-qing",
  },
  {
    icon: "sparkles",
    name: RESOURCE_LABELS.dust,
    desc: "强化装备的灵性之尘",
    value: resources.dust,
    color: "text-violet-ink",
  },
  {
    icon: "book",
    name: RESOURCE_LABELS.wudao,
    desc: "功法进修与法宝炼化所需",
    value: resources.wudao,
    color: "text-cinnabar",
  },
]);

/** 材料格子:含灵石一并展示,数量走 formatNum 免得格子被长数字撑破 */
const materialGrid = computed(() => [
  ...materialRows.value.map((m) => ({
    key: m.name,
    icon: m.icon,
    name: m.name,
    desc: m.desc,
    color: m.color,
    display: formatNum(m.value),
    full: String(m.value),
  })),
  {
    key: "灵石",
    icon: "gem",
    name: "灵石",
    desc: "修行界的通行货币",
    color: "text-gold-ink",
    display: formatGN(resources.spiritStone),
    full: formatGN(resources.spiritStone),
  },
]);

const materialDetail = ref<string | null>(null);
/**
 * 材料页的两组。分组的依据是**用途**而不是数量:前三样投进炼丹炉与炼器,
 * 后三样是账面上的积余(器灵尘/悟道点/灵石)。找「炼丹要什么」与
 * 「我还有多少底子」是两个问题,混成一排时两样都得从头找一遍。
 *
 * 组名一律读 RESOURCE_LABELS —— 手写字符串会在改全称时静默落空
 * (分组悄悄变空,而页面照常渲染,不会有人发现)。
 */
const CRAFT_KEYS: string[] = [
  RESOURCE_LABELS.herb,
  RESOURCE_LABELS.ore,
  RESOURCE_LABELS.dust,
  RESOURCE_LABELS.page,
];
const craftMaterials = computed(() =>
  materialGrid.value.filter((m) => CRAFT_KEYS.includes(m.name)),
);
const stockMaterials = computed(() =>
  materialGrid.value.filter((m) => !CRAFT_KEYS.includes(m.name)),
);
const currentMaterial = computed(
  () => materialGrid.value.find((m) => m.key === materialDetail.value) ?? null,
);

const pillDetail = ref<string | null>(null);
const currentPill = computed(() =>
  pillDetail.value ? (pillRows.value.find((r) => r.def?.id === pillDetail.value) ?? null) : null,
);

/**
 * 丹药详情的品评(见 data/qualityVerdicts)—— 与器评帖、藏珍详情、功法详情读同一份。
 * 认不得的档给空串,整行不出。
 */
const pillVerdictLine = computed(() =>
  currentPill.value?.def ? qualityVerdict(currentPill.value.def.quality) : "",
);

/**
 * 增益丹服前判定(与修行快捷卡同口径 buffOverflowOf,不另造判据):
 * full=顶满再服即白费,partial=贴着上限只续到顶。
 * 抽成独立 computed,让「服 用」按钮在 full 态一并置灰 —— 灰的同时
 * currentPillHint 已把拦因摊出来,仍走「白费也照吃不误」就说不通了。
 */
const currentPillOverflow = computed<BuffOverflow | null>(() => {
  const def = currentPill.value?.def;
  if (!def) return null;
  // 读响应式钟(useNow,与修行快捷卡同一把):药效到期后「服 用」自己亮回来,
  // 不许停在一次读出的灰里直到重开弹窗
  if (def.kind === "buff" && def.buffId) return buffOverflowOf(cult.buffs, def.buffId, now.value);
  /*
   * 即时回气丹与修行页快捷卡同一条口径（F9 / F78）：灵气已至积余上限时
   * 这一颗白费，按钮该灰、连服也不该点。此前这里只判 buff 丹，于是
   * 行囊里满积余仍可连服五枚 —— 五枚全白费而回执只说「连服 5 枚」。
   */
  if (def.instant?.qiPct) return qiPillOverflow(resources.qi, player.qiCapValue, def.instant.qiPct);
  return null;
});

const currentPillHint = computed<{ text: string; tone: "cinnabar" | "amber" | "faint" } | null>(
  () => {
    const def = currentPill.value?.def;
    /*
     * 破题警告排在最前面(第 471 轮)——它比「这一颗白费」更重。
     *
     * `noteTaboo` 的注释写着「玩家应当在按下那一刻就知道自己的话没说到底」,
     * 而它实际是**按下之后**才弹 toast。同一个文件里另有一处口径相反的先例:
     * 「这一颗会白费」在服前说了(`usePill` 在 full 也照吃,不能等服后 toast)。
     * 后者是更轻的损失,却排在更前面 —— 顺序反了。
     *
     * 故这里先查本世立的题有没有「忌服丹」:`activeVowTaboo` 把命题本身
     * (vow)一并带出来,警告里读的就是玩家自己立下的那句话,与破题 toast 同源。
     */
    const vowTaboo = activeVowTaboo();
    if (vowTaboo?.taboo === "pill") {
      return { text: `立誓「${vowTaboo.vow}」——服下即破题,此世所得落空`, tone: "cinnabar" };
    }
    if (def?.kind === "instant" && def.instant?.qiPct) {
      const overflow = currentPillOverflow.value;
      if (overflow === "full") return { text: "灵气已至积余上限——这一颗将白费", tone: "cinnabar" };
      if (overflow === "partial") return { text: "灵气将满——这一颗只余一部分", tone: "amber" };
      return null;
    }
    if (!def || def.kind !== "buff" || !def.buffId) return null;
    const overflow = currentPillOverflow.value;
    if (overflow === "full") return { text: "药力已顶满——这一颗将白费", tone: "cinnabar" };
    if (overflow === "partial") return { text: "药力将触上限——这一颗只续到顶", tone: "amber" };
    // 同一把响应式钟:叠份数提示也随药效走(顶满→partial→none 的迁移里两行一起换)
    const active = activeBuffsOf(cult.buffs, now.value).find((b) => b.def.id === def.buffId);
    const stack = active ? buffStackCount(def.buffId, active.remainingSec) : 1;
    if (stack <= 1) return null;
    return { text: `已叠 ${stack} 份,服之续时`, tone: "faint" };
  },
);

const craftOpen = ref(false);

/** 服用后若已吃完最后一枚,顺手关掉详情——否则弹窗会停在一个不存在的丹药上 */
function onUsePill(): void {
  const id = pillDetail.value;
  if (!id) return;
  usePill(id);
  if (!pillRows.value.some((r) => r.def?.id === id)) pillDetail.value = null;
}

/** 即时丹才许连服:增益丹药力一顶后面全白吃,不挂批量按钮(涉策 buffOverflowOf) */
const canBatchPill = computed(() => {
  const def = currentPill.value?.def;
  return def ? !def.buffId : false;
});

function onUsePillBatch(): void {
  const id = pillDetail.value;
  if (!id) return;
  usePillBatch(id, PILL_BATCH);
  if (!pillRows.value.some((r) => r.def?.id === id)) pillDetail.value = null;
}

/** 连炼一批与保底披露(craftBatch / batchGuaranteeText)在 useBrewing —— 开炉弹窗专用 */

/** 法宝面板整段(artifactSlots / artifactRows / 祭炼账)在 ArtifactPanel —— 面板不是弹窗,账随面板走 */

// ---- 一键分解弹窗 + 智能收纳:开关留页面,弹窗的账(档位清单/保留线/体检读数/清理确认)在 DismantleDialog
const decomposeOpen = ref(false);
const smartOpen = ref(false);

/**
 * 丹方读到几分熟 —— 与图鉴的「已得方/通晓」同一份状态(lore.recipeLore)。
 * 无方之丹没有这一行:它本就炼不出来(见 ui/itemText.pillSourceText)。
 */
function pillMasteryText(id: string): string {
  const def = pillDef(id);
  if (!def?.recipe) return "";
  const m = lore.recipeMastery(id);
  if (m <= 0) return "此方尚未到手 —— 去藏经阁翻书,或在「失传丹方」奇缘中寻得";
  if (m >= 1) return "此方已通晓:火候节点烂熟于心";
  // 熟练度的真实来路:奇缘授下起手掌握,藏经阁被动钻研(需经阁)继续精进,
  // 炸炉长记性(+0.02) ——
  // 成功开炉不涨分毫。文案与机制同向(炼丹契约:说不通的是叙事该改,不是机制该改),
  // 不许再写「多炼几炉便到通晓」那种照做必失望的假来路(dataTextAudit 钉着)。
  return `此方已得,熟练 ${formatPercent(m, 0)} —— 藏经阁钻研自会精进,炸炉也长记性`;
}
</script>
