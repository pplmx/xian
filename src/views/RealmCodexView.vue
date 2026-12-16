<template>
  <div class="folio-page folio-page--stack stagger-in">
    <FolioPageHeader
      title="界域志"
      subtitle="四界成卷 · 境界成谱"
      back-to="character"
      back-label="人物"
      featured
    >
      <template #meta>
        <p class="mt-1.5 text-note text-ink-faint">
          已至「{{ realmDef(player.major).name }}」 · 已渡 {{ realmOverview.passed }} 境 · 脚下第
          {{ realmOverview.position }} 境 · 尚余 {{ realmOverview.remaining }} 境
        </p>
      </template>
      <template #visual>
        <RealmAtlas :rows="realmAtlasRows" :major="player.major" />
      </template>
    </FolioPageHeader>
    <!--
      这一册装着两半:界域 / 典籍是「名物的来路」(只读),周易 / 紫微 / 星象 /
      奇门是「术数四门」(有当下)。两半混在一排页签里,若不标出来就看不出后四册是活的 ——
      周易有卦在身时挂一朱点(与图鉴「收藏」、天界「远征」同款)。
    -->
    <InkTabs v-model="codexTab" :tabs="codexTabRows" />

    <div class="realm-codex-folio folio-span-all" data-realm-codex-folio :data-chapter="codexTab">
      <div v-if="codexTab === 'realm'" class="realm-codex-chapter" data-realm-codex-chapter="realm">
        <FolioChapterHead
          data-realm-codex-chapter-head
          :data-chapter="realmChapter.tab"
          v-bind="realmChapter"
          :fact="realmChapterFact"
        />
        <div class="realm-codex-desk" data-realm-codex-desk>
          <div class="realm-codex-desk__lead">
            <!--
        卷首先报此刻:当前境、所在界、全路序号、前后境与四界刻度同屏。
        四界卷目与境界谱格只负责展开与查阅,不再把一整条仙路铺成没有层次的清单。
      -->
            <section
              data-realm-current
              :data-current-realm-id="currentRealm.def.id"
              :data-current-world-id="currentRealm.world.id"
              :data-world="currentRealm.world.id"
              class="realm-now"
            >
              <LedgerHeader
                :seal="realmCodexWorldMark(currentRealm.world.id)"
                :title="currentRealm.def.name"
                score-label="全路"
                :score-value="currentRealm.globalPosition"
                :score-suffix="`/ ${realmOverview.total}`"
              >
                <template #eyebrow>
                  <span class="world-label">{{ currentRealm.world.name }}</span>
                  <span>第 {{ realmOverview.worldIndex }} / {{ realmOverview.worldCount }} 界</span>
                  <span>此刻在此</span>
                </template>
                <template #title>
                  <span data-current-realm-name>{{ currentRealm.def.name }}</span>
                  <span class="realm-now__basis">{{ currentRealm.def.basis }}</span>
                  <span class="realm-now__now">此刻</span>
                </template>
                <template #description>{{ currentRealm.def.desc }}</template>
              </LedgerHeader>

              <div class="realm-now__ladder">
                <RealmLadder :major="player.major" />
              </div>

              <div class="realm-now__steps">
                <button
                  v-if="currentRealm.previous"
                  data-realm-step="prev"
                  class="realm-now__step tap-row min-h-[28px] text-qing active:opacity-60"
                  @click="gotoRealm(currentRealm.previous.def.id)"
                >
                  ← 前境 · {{ currentRealm.previous.def.name }}
                </button>
                <span v-else class="realm-now__step text-ink-faint">仙路起笔</span>
                <span
                  data-current-world-position
                  class="realm-now__position text-ink-faint tabular"
                >
                  {{ currentRealm.world.name }} {{ currentRealm.worldPosition }}/{{
                    currentRealm.worldTotal
                  }}
                </span>
                <!--
                  此身曾至 —— 转世把这一世折回起点,却没把「你到过哪里」还回去。
                  只在这一世尚未走回那高度时出现;当前境就是最高时整行不出
                  (否则与「此刻在此」同屏说两遍)。
                -->
                <span v-if="peakLine" data-realm-peak class="realm-now__peak">
                  {{ peakLine.label }}
                </span>
                <button
                  v-if="currentRealm.next"
                  data-realm-step="next"
                  class="realm-now__step tap-row min-h-[28px] text-qing active:opacity-60"
                  @click="gotoRealm(currentRealm.next.def.id)"
                >
                  后境 · {{ currentRealm.next.def.name }} →
                </button>
                <span v-else class="realm-now__step text-ink-faint">已至此卷末</span>
              </div>
            </section>

            <section data-realm-world-index class="realm-world-index">
              <header class="realm-world-index__head">
                <div>
                  <p class="text-note text-ink-faint">四界卷目</p>
                  <h2 class="text-title text-ink">先看身在何处,再翻境界谱</h2>
                </div>
                <!--
                  与章首 fact 同一串数、同一份来源(realmOverview)。此前这里读的是
                  `WORLDS.length` / `REALMS.length` 两个字面量,而章首读的是由 rows
                  折出来的 worldCount 与 total —— 两本账,且首屏重复:实测
                  top 319(章首)与 557(本节)两处一字不差。
                  现在本节只报「界/境」的总量,已渡数由章首那一个 fact 独报。
                -->
                <span class="text-note text-ink-faint tabular">
                  {{ realmOverview.worldCount }} 界 · {{ realmOverview.total }} 境
                </span>
              </header>
              <div class="realm-world-index__grid">
                <button
                  v-for="row in realmAtlasRows"
                  :key="row.world.id"
                  type="button"
                  class="realm-world-index__cell"
                  :data-world="row.world.id"
                  :data-world-toggle="row.world.id"
                  :data-world-state="row.state"
                  :aria-expanded="isWorldOpen(row.world.id)"
                  :aria-controls="worldBodyId(row.world.id)"
                  @click="toggleWorld(row.world.id)"
                >
                  <span class="realm-world-index__mark" aria-hidden="true">{{ row.mark }}</span>
                  <span class="realm-world-index__copy">
                    <span class="realm-world-index__line">
                      <span class="world-seal font-kai">{{ row.world.name }}</span>
                      <span class="text-note text-ink-faint">{{ row.rangeLabel }}</span>
                    </span>
                    <ProgressBar
                      :value="row.ratio"
                      :color="row.state === 'past' ? 'var(--color-jade)' : 'var(--realm-accent)'"
                      :height="2"
                    />
                    <span class="realm-world-index__status">
                      <span :class="worldStateClass(row)">{{ row.status }}</span>
                      <span class="text-ink-faint">{{
                        isWorldOpen(row.world.id) ? "收卷" : "展卷"
                      }}</span>
                    </span>
                  </span>
                </button>
              </div>
            </section>
          </div>

          <div class="realm-codex-desk__volumes">
            <section
              v-for="row in realmAtlasRows"
              :id="worldBodyId(row.world.id)"
              v-show="isWorldOpen(row.world.id)"
              :key="row.world.id"
              class="realm-volume"
              :data-world="row.world.id"
            >
              <header class="realm-volume__head">
                <!--
                  这一卷是哪一界的天 —— 读 `row.world.id`,与首页、修行卷首同一条路
                  (`WORLD_TERRAIN` 就在 `sceneTerrainOfCelestial` 背后)。

                  界域志讲「四界成卷」,而四卷的脊背此前是同一张纸:除卷首那枚
                  `RealmAtlas` 图谱外,每一卷没有任何画。翻四卷读到的是四段文字。
                  落法是卷首内的一层背景(绝对定位、不接指针),点景只取地面那半 ——
                  世名、卷次与描述压在它上面。
                -->
                <InkScene
                  class="realm-volume__scene"
                  :world-id="row.world.id"
                  marks="ground"
                  aria-hidden="true"
                />
                <span class="realm-volume__mark" aria-hidden="true">{{ row.mark }}</span>
                <div class="realm-volume__copy">
                  <!--
                    卷首不复述索引按钮已经报过的两样:rangeLabel 与 status。
                    它们就在上方 56–85px 的按钮里(实测 status: btnTop 699 /
                    bodyTop 755),同一眼里读两遍。按钮给的是「这一卷覆盖哪些境界、
                    走到哪了」的索引;卷首该说的是这一卷**是什么** ——
                    世名与卷次已经够了,状态在按钮上与进度条里都读得到。
                  -->
                  <p class="realm-volume__line">
                    <span class="world-seal font-kai text-section">{{ row.world.name }}</span>
                  </p>
                  <p class="realm-volume__desc">{{ row.world.desc }}</p>
                </div>
                <span class="realm-volume__ordinal tabular"
                  >卷 {{ String(row.ordinal).padStart(2, "0") }}</span
                >
              </header>

              <div class="realm-ledger">
                <article
                  v-for="cell in realmEntries(row)"
                  :id="`realm-${cell.def.id}`"
                  :key="cell.def.id"
                  class="realm-entry"
                  :class="cell.state === 'current' ? 'codex-current' : ''"
                  :data-realm-state="cell.state"
                >
                  <button
                    type="button"
                    data-realm-toggle
                    class="realm-entry__head"
                    :aria-expanded="isRealmOpen(cell.def.id)"
                    :aria-controls="realmBodyId(cell.def.id)"
                    @click="toggleRealm(cell.def.id)"
                  >
                    <span class="realm-entry__ordinal tabular">{{
                      String(cell.ordinal).padStart(2, "0")
                    }}</span>
                    <span class="realm-entry__copy">
                      <span class="realm-entry__line">
                        <span class="realm-entry__name font-kai">{{ cell.def.name }}</span>
                        <span class="realm-entry__basis">{{ cell.def.basis }}</span>
                      </span>
                      <span class="realm-entry__desc">{{ cell.def.desc }}</span>
                    </span>
                    <span class="realm-entry__state">
                      <span class="realm-entry__state-mark" aria-hidden="true">{{
                        cell.stateMark
                      }}</span>
                      <span>{{ cell.stateLabel }}</span>
                    </span>
                    <span
                      class="realm-entry__chevron"
                      :class="isRealmOpen(cell.def.id) ? 'is-open' : ''"
                      aria-hidden="true"
                      >▾</span
                    >
                  </button>
                  <div
                    v-if="isRealmOpen(cell.def.id)"
                    :id="realmBodyId(cell.def.id)"
                    data-realm-detail
                    class="realm-entry__detail"
                  >
                    <p>{{ cell.def.lore }}</p>
                    <p v-if="classicsOf(cell.def.id).length" class="realm-entry__classics">
                      <span>所据</span>
                      <button
                        v-for="c in classicsOf(cell.def.id)"
                        :key="c.id"
                        type="button"
                        class="realm-entry__classic"
                        :aria-label="`查看典籍《${c.title}》`"
                        @click="gotoClassic(c.id)"
                      >
                        《{{ c.title }}》
                      </button>
                    </p>
                  </div>
                </article>
              </div>
            </section>
          </div>
        </div>
      </div>

      <template v-if="codexTab === 'classics'">
        <div class="realm-codex-chapter" data-realm-codex-chapter="classics">
          <!-- 典籍:境界名背后的原典 -->
          <FolioChapterHead
            data-realm-codex-chapter-head
            :data-chapter="classicsChapter.tab"
            v-bind="classicsChapter"
            :fact="classicsChapterFact"
          />
          <section
            class="realm-codex-section realm-classic-ledger"
            data-realm-codex-section="classics"
          >
            <article
              v-for="c in CLASSICS"
              :id="`classic-${c.id}`"
              :key="c.id"
              class="realm-classic"
            >
              <div class="realm-classic__identity">
                <p class="realm-classic__title-line">
                  <span class="font-kai text-title text-ink">《{{ c.title }}》</span>
                  <span class="chip-ink !text-note">{{ c.school }}</span>
                  <span class="text-note text-ink-faint">{{ c.source }}</span>
                </p>
              </div>
              <div class="realm-classic__copy">
                <p class="t-body text-ink-soft">{{ c.gist }}</p>
                <!-- 相涉何境:点一下跳回「界域」那一段 —— 反向也能追 -->
                <p
                  v-if="c.realms.length"
                  class="mt-1 flex flex-wrap items-center gap-x-1.5 text-note text-ink-faint"
                >
                  <span>相涉:</span>
                  <button
                    v-for="id in c.realms"
                    :key="id"
                    class="realm-classic__realm inline-flex min-h-[28px] items-center text-qing underline underline-offset-2 active:opacity-60"
                    :aria-label="`查看境界「${realmName(id)}」`"
                    @click="gotoRealm(id)"
                  >
                    {{ realmName(id) }}
                  </button>
                </p>
              </div>
            </article>
          </section>
        </div>
      </template>

      <template v-if="codexTab === 'yi'">
        <div class="realm-codex-chapter" data-realm-codex-chapter="yi">
          <!-- 周易:读过之后可以真的问一卦 -->
          <FolioChapterHead
            data-realm-codex-chapter-head
            :data-chapter="yiChapter.tab"
            v-bind="yiChapter"
            :fact="yiChapterFact"
          />
          <section
            class="realm-codex-section realm-yi-ledger"
            data-realm-codex-section="yi-reading"
          >
            <p class="t-body text-ink-faint">
              「易」不是书斋里的摆设:八卦各主一事之势,重卦由上下相叠 ——
              下卦为身,上卦为境,故一卦之力是内外相济的两股。摇得之卦在身,过时自散。
            </p>

            <!-- 在身之卦 -->
            <div v-if="currentReading" class="realm-yi-reading">
              <p class="flex flex-wrap items-center gap-2">
                <span class="font-kai text-section tracking-widest text-cinnabar"
                  >{{ currentReading.hexagram.name }}卦</span
                >
                <span class="text-note text-ink-faint tabular">
                  上{{ currentReading.upper.name }}{{ currentReading.upper.symbol }} · 下{{
                    currentReading.lower.name
                  }}{{ currentReading.lower.symbol }}
                </span>
                <span v-if="currentReading.changed" class="chip-ink !text-note"
                  >之{{ currentReading.changed.name }}</span
                >
                <span class="ml-auto text-note tabular text-ink-faint"
                  ><span class="countdown-slot">{{ remainText }}</span></span
                >
              </p>
              <div class="mt-1.5 space-y-0.5 font-kai text-body tracking-[0.2em] text-ink-soft">
                <p v-for="(bar, i) in drawnLines" :key="i">{{ bar }}</p>
              </div>
              <p class="mt-1.5 t-body text-ink-soft">
                {{ currentReading.hexagram.gist }}
              </p>
              <p v-for="(line, i) in counsel" :key="`c${i}`" class="mt-0.5 t-body text-ink-faint">
                {{ line }}
              </p>
              <p class="mt-1.5 text-body text-qing">在身之力:{{ powerText }}</p>
            </div>

            <!-- 读屏:散卦没有 toast 可依,整块消失的那一瞬必须自报(成卦由 toast 落地即念) -->
            <p aria-live="polite" class="sr-only">{{ readingAnnounce }}</p>

            <!--
          按钮标签不许折行:原先这行是不换行的 flex,按钮被右侧长注挤到
          「问 卦(悟道」/「点 2)」两行 —— 门槛数字被拦腰折断。给按钮 shrink-0 +
          whitespace-nowrap(自己保住一整块),注文可换行、必要时整行再折(gap-y)。
        -->
            <div class="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1">
              <button
                class="btn-ghost shrink-0 whitespace-nowrap !py-1.5 !text-body"
                :disabled="askDisabled"
                @click="ask"
              >
                {{ askLabel }}
              </button>
              <span class="t-note text-ink-faint">
                卜以决疑,不疑何卜 —— 一事不二卜,卦力随动爻而盛,亦随时而尽。
              </span>
            </div>
            <div class="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-note text-ink-faint tabular">
              <span v-for="(t, i) in CHANGING_TIERS" :key="t.min"
                >{{ changingRange(CHANGING_TIERS, i) }} 动 → {{ t.minutes }} 分 · ×{{
                  t.power
                }}
                倍</span
              >
            </div>
          </section>

          <!-- 八卦 -->
          <section
            class="realm-codex-section realm-trigram-ledger"
            data-realm-codex-section="trigrams"
          >
            <SectionMark :text="`${cnNumber(TRIGRAMS.length)} 卦`" />
            <!-- 320px 窄窗:卦辞挪到自己一行,宜/忌靠右 —— 卦名+象+宜忌一行,卦辞整行不被挤成一根线 -->
            <div v-for="t in TRIGRAMS" :key="t.id" class="realm-trigram-row">
              <div class="realm-trigram-row__identity">
                <span class="font-kai text-section text-ink">{{ t.symbol }} {{ t.name }}</span>
                <span class="text-note text-ink-faint">象{{ t.image }} · {{ t.nature }}</span>
              </div>
              <div class="realm-trigram-row__signs">
                <span class="text-note text-jade">宜{{ t.good }}</span>
                <span class="text-note text-cinnabar">忌{{ t.bad }}</span>
              </div>
              <p class="t-body text-ink-soft">{{ t.gist }}</p>
            </div>
          </section>

          <!-- 六十四卦:全表可查,但不必时时铺开 -->
          <section
            class="realm-codex-section realm-hexagram-ledger"
            data-realm-codex-section="hexagrams"
          >
            <button
              class="realm-codex-disclosure"
              data-realm-disclosure="hexagrams"
              :aria-expanded="showAllHex"
              @click="showAllHex = !showAllHex"
            >
              <span class="font-kai text-title tracking-wider text-ink"
                >{{ cnNumber(HEXAGRAMS.length) }}卦</span
              >
              <span class="text-note text-qing">{{
                showAllHex ? "收起" : `展开查看 ${HEXAGRAMS.length} 卦 →`
              }}</span>
            </button>
            <div
              v-if="showAllHex"
              class="scroll-pane realm-hexagram-list mt-2 max-h-72 overflow-y-auto"
            >
              <div v-for="x in HEXAGRAMS" :key="x.order" class="realm-hexagram-row">
                <span class="realm-hexagram-row__order tabular text-note text-ink-faint">{{
                  x.order
                }}</span>
                <span class="realm-hexagram-row__name font-kai text-title text-ink">{{
                  x.name
                }}</span>
                <span class="realm-hexagram-row__trigrams text-note text-ink-faint tabular">
                  {{ trigramDef(x.upper)?.symbol }}{{ trigramDef(x.lower)?.symbol }}
                </span>
                <span class="realm-hexagram-row__gist t-body text-ink-soft">{{ x.gist }}</span>
              </div>
            </div>
          </section>
        </div>
      </template>

      <template v-if="codexTab === 'ziwei'">
        <div class="realm-codex-chapter" data-realm-codex-chapter="ziwei">
          <!-- 紫微:一世之格,与周易的「一时之机」分工 -->
          <FolioChapterHead
            data-realm-codex-chapter-head
            :data-chapter="ziweiChapter.tab"
            v-bind="ziweiChapter"
            :fact="ziweiChapterFact"
          />
          <!--
        这一册照星象册的三档重排:题(命主) → 用(命格之力) → 读(宫位与主星) → 来历。
        从前是一段长散文开头,唯一的动态量「命格之力」混在 11px 小字里 ——
        与师承契合度当初同一个病:玩家打开这一册想知道的从来是「我这一世是什么格、
        力有多大」,机制说明该归来历。
      -->
          <section class="realm-codex-section realm-fate-ledger" data-realm-codex-section="ziwei">
            <p class="font-kai text-title leading-relaxed text-ink">{{ fateLordLineText }}</p>
            <div class="ink-divider my-2.5" aria-hidden="true" />
            <!-- 用:命格之力 —— 这一册唯一据以行动的结论,与星象「今日利」同一版式 -->
            <ValueRow
              class="realm-fate-power"
              label="命格之力"
              :value="fateModsText"
              color="text-jade"
            />
            <p class="mt-0.5 t-note text-ink-faint">
              卦是一时之机(可问、有时限),命是一世之格(常驻、命盘随转世重排,力薄为底色)。
            </p>
            <div class="ink-divider my-2.5" aria-hidden="true" />
            <!-- 读:十二宫所安之星 -->
            <SectionMark :text="`${cnNumber(PALACES.length)} 宫`" />
            <div class="realm-fate-palaces">
              <div v-for="row in fateRows" :key="row.palace.id" class="realm-fate-row">
                <span class="realm-fate-row__palace font-kai text-body text-ink-soft">
                  {{ row.palace.name }}
                </span>
                <span class="realm-fate-row__stars text-body text-cinnabar">
                  {{ row.starNames }}
                </span>
                <span class="realm-fate-row__use t-body text-ink-faint">
                  {{ row.palace.domain }} · {{ row.palace.use }}
                </span>
              </div>
            </div>
            <div class="mt-3 border-t border-ink/10 pt-2">
              <SectionMark :text="`${cnNumber(STARS.length)} 主 星`" />
              <p v-for="s in STARS" :key="s.id" class="mt-1 t-body text-ink-soft">
                <span class="font-kai text-ink">{{ s.name }}</span>
                <span class="text-ink-faint"> · {{ s.nature }} · {{ s.gist }}</span>
              </p>
            </div>
            <!-- 来历:取象义而非排盘的说明,归脚注 -->
            <p class="mt-2 border-t border-ink/8 pt-2 t-note text-ink-faint">
              紫微斗数本当以生辰起五行局再安诸星,游戏内没有生辰 —— 故此门只取
              <b class="text-ink">{{ cnNumber(PALACES.length) }}宫所主</b>与
              <b class="text-ink">{{ cnNumber(STARS.length) }}主星的星性</b
              >,按灵根与轮回归属安星:是取象义,不是排盘。诸星之力并进命格之力,不按宫位分流——宫位只是星象义,非机制分工。
              命格之力取主星全量,故转世只换宫位与命宫落星、力本身不变。
            </p>
          </section>
        </div>
      </template>

      <template v-if="codexTab === 'xiang'">
        <div class="realm-codex-chapter" data-realm-codex-chapter="xiang">
          <!-- 星象:二十八宿值日,利一方界域 -->
          <FolioChapterHead
            data-realm-codex-chapter-head
            :data-chapter="xiangChapter.tab"
            v-bind="xiangChapter"
            :fact="xiangChapterFact"
          />
          <section
            class="realm-codex-section realm-mansion-ledger"
            data-realm-codex-section="xiang"
          >
            <!--
          这一册从「一段散文」改成三档:今日值宿(题) → 今日之利(用) → 来历(读)。
          原先的顺序是把「管用的是下面这条」放在最前、把可执行的「今日利」埋在第三段,
          而玩家打开这一册想知道的从来是第一件:今天该往哪界走。
        -->
            <p class="font-kai text-title leading-relaxed text-ink">{{ mansionLine }}</p>
            <div class="ink-divider my-2.5" aria-hidden="true" />
            <!-- 主读数:今日利某一界 —— 这是这一册唯一能据以行动的结论。
             label 与界名挨着放(不两端撑开):它们是一句话「今日利 人间界」,
             撑到卡两边会读成两栏互不相干的读数。 -->
            <div data-value-row class="flex items-baseline gap-2">
              <span class="shrink-0 text-body text-ink-faint">今日利</span>
              <span class="font-kai text-section text-gold-ink">{{ favoredWorldName }}</span>
              <span class="ml-auto shrink-0 text-note text-ink-faint tabular">{{
                mansionLuckText()
              }}</span>
            </div>
            <p class="mt-0.5 t-note text-ink-faint">
              只在 {{ favoredWorldName }} 生效,往他处去不加 ——
              与天时不同:天时是全境之气,星象只利一方。
            </p>
            <button class="btn-ghost mt-2 w-full !py-1.5 !text-body" @click="goAdventure">
              去 {{ favoredWorldName }} 历练 →
            </button>
            <!-- 来历归脚注:分野依《晋书·天文志》只作读,管用的是上面那条约定 -->
            <p class="mt-1 t-note text-ink-faint">
              分野依《晋书·天文志》(诸家小异),只作来历读 —— 游戏里的地界不是九州。
              {{ cnNumber(IMAGES.length) }}象配{{ cnNumber(WORLDS.length) }}界({{
                imageWorldMap
              }}),值日之宿所属之象,所配界域今日际遇概率{{ mansionLuckText() }}。
            </p>
            <button
              class="realm-codex-disclosure"
              data-realm-disclosure="mansions"
              :aria-expanded="showAllMansions"
              @click="showAllMansions = !showAllMansions"
            >
              {{
                showAllMansions
                  ? `收起${cnNumber(MANSIONS.length)}宿`
                  : `展开查看 ${MANSIONS.length} 宿 →`
              }}
            </button>
            <div v-if="showAllMansions" class="realm-mansion-list mt-2">
              <template v-for="img in IMAGES" :key="img.id">
                <p class="realm-mansion-group pt-2 text-note text-ink-faint">
                  {{ img.direction }}方 {{ img.name }} · 所配{{ worldName(img.world) }}
                </p>
                <div v-for="m in mansionsOf(img.id)" :key="m.name" class="realm-mansion-row">
                  <span class="realm-mansion-row__name font-kai text-title text-ink">{{
                    m.name
                  }}</span>
                  <span class="realm-mansion-row__full text-note text-ink-faint">{{
                    m.fullName
                  }}</span>
                  <span class="realm-mansion-row__domain text-note text-ink-faint">{{
                    m.domain
                  }}</span>
                  <span class="realm-mansion-row__good t-body text-ink-soft">{{ m.good }}</span>
                </div>
              </template>
            </div>
          </section>
        </div>
      </template>

      <template v-if="codexTab === 'qimen'">
        <div class="realm-codex-chapter" data-realm-codex-chapter="qimen">
          <!-- 奇门:九宫八门,择门而入 -->
          <FolioChapterHead
            data-realm-codex-chapter-head
            :data-chapter="qimenChapter.tab"
            v-bind="qimenChapter"
            :fact="qimenChapterFact"
          />
          <section class="realm-codex-section realm-qimen-ledger" data-realm-codex-section="qimen">
            <p class="t-body text-ink-faint">
              {{ cnNumber(GATES.length) }}门依洛书{{ cnNumber(QIMEN_PALACE_COUNT) }}宫排布:{{
                luoshuGatesText
              }}。 远征启程前可择一门入界 —— 不是与天道立契(那换的是道源), 择门改的是这一趟的<b
                class="text-ink"
                >打法</b
              >:续航、抢攻、守拙或速决。
            </p>
            <div class="realm-qimen-list mt-2.5">
              <div v-for="g in GATES" :key="g.id" class="realm-qimen-row">
                <span
                  class="realm-qimen-row__name font-kai text-title"
                  :class="
                    g.kind === '凶'
                      ? 'text-cinnabar'
                      : g.kind === '吉'
                        ? 'text-jade'
                        : 'text-ink-soft'
                  "
                >
                  {{ g.fullName }}
                </span>
                <span class="realm-qimen-row__seat text-note text-ink-faint tabular"
                  >{{ g.gua }}{{ g.direction }} · {{ g.palace }}宫 · {{ g.kind }}</span
                >
                <span class="realm-qimen-row__copy t-body text-ink-soft"
                  >{{ g.gist }}<br /><span
                    v-if="gateRuleSummary(g.rules)"
                    class="mt-0.5 inline-block text-note tabular text-ink-faint"
                    >{{ gateRuleSummary(g.rules) }}</span
                  ></span
                >
              </div>
            </div>
            <p class="mt-2 t-note text-ink-faint">
              门的效果全部用既有的战斗规则表达,不另造字段 —— 不择门(走常道)时,规则与从前逐字相同。
            </p>
            <!-- 志 → 行动:门讲得再清楚,也得递出「去哪儿择」这一步 -->
            <button
              class="mt-1.5 inline-flex min-h-[28px] items-center text-body text-qing underline underline-offset-2 active:opacity-60"
              @click="goExped"
            >
              去天道远征 · 择门入界 →
            </button>
          </section>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import "@/styles/pages/realm-codex.css";
import InkScene from "@/components/common/InkScene.vue";
import { computed, nextTick, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { gameNow } from "@/core/enginePause";
import { usePlayerStore } from "@/stores/player";
import { useGameStore } from "@/stores/game";
import { useUiStore } from "@/stores/ui";
import { useResourcesStore } from "@/stores/resources";
import { REALMS, WORLDS, realmDef } from "@/data/realms";
import { CLASSICS, classicsForRealm } from "@/data/classics";
import { HEXAGRAMS, TRIGRAMS, trigramDef } from "@/data/yijing";
import {
  CHANGING_TIERS,
  DIVINATION_COST,
  drawLines,
  readingCounsel,
  readingFromState,
  readingMinutes,
} from "@/core/divination";
import { askDivination } from "@/core/divinationService";
import { gateRuleSummary } from "@/core/gateRuleText";
import { PALACES, STARS } from "@/data/ziwei";
import { fateLordLine } from "@/core/fate";
import { IMAGES, MANSIONS, type ImageId } from "@/data/xiangxiu";
import { GATES, QIMEN_PALACE_COUNT } from "@/data/qimen";
import { cnNumber, formatCountdown } from "@/utils/format";
import { favoredWorld, mansionLuckText, todayMansion, todayMansionLine } from "@/core/astronomy";
import { worldDef, worldOf } from "@/data/realms";
import type { WorldId } from "@/types";
import { modsText } from "@/data/statNames";
import { realmCodexCurrent, realmCodexInitialWorld, realmCodexWorldRows } from "@/core/realmCodex";
import {
  realmCodexAtlasRows,
  realmCodexChapter,
  realmCodexOverview,
  realmCodexPeakLine,
  realmCodexRealmEntries,
  realmCodexWorldMark,
  type RealmCodexAtlasRow,
} from "@/ui/realmCodexDesk";
import FolioPageHeader from "@/components/common/FolioPageHeader.vue";
import LedgerHeader from "@/components/common/LedgerHeader.vue";
import InkTabs from "@/components/common/InkTabs.vue";
import ValueRow from "@/components/common/ValueRow.vue";
import SectionMark from "@/components/common/SectionMark.vue";
import ProgressBar from "@/components/common/ProgressBar.vue";
import RealmAtlas from "@/components/common/RealmAtlas.vue";
import RealmLadder from "@/components/cultivation/RealmLadder.vue";
import FolioChapterHead from "@/components/common/FolioChapterHead.vue";
import { useGameNow } from "@/composables/useGameNow";
import { useRouteTab } from "@/composables/useRouteTab";
import { CODEX_CHAPTERS } from "@/ui/navigation";

const player = usePlayerStore();
const game = useGameStore();
const ui = useUiStore();
const resources = useResourcesStore();
const nowMs = useGameNow();
const now = computed(() => {
  // 暂停感知时钟:暂停时 activeDivination 因 gameNow() 冻结不散、恢复再顺延 expiresAt。
  // 心跳源是 useGameNow(1s 心跳、gameNow() 同源)而非 totalPlaySec —— 引擎只在
  // ACTIVE_STAMP_MS(5 秒)才加一次时间,卦的分秒倒计时会 5 秒一跳;换它之后秒针顺走,
  // 暂停冻结/恢复顺延与判定链(gameNow())同一条语义,过期判定照旧不读它。
  void nowMs.value;
  return gameNow();
});

/** 分册:六门各占一册 —— 页越长越该分,免得一路拉到底找不着北 */
type CodexTab = (typeof CODEX_CHAPTERS)[number]["id"];
const CODEX_TABS = CODEX_CHAPTERS;
const codexTab = useRouteTab(CODEX_CHAPTERS, "realm");
const realmChapter = realmCodexChapter("realm");
const classicsChapter = realmCodexChapter("classics");
const yiChapter = realmCodexChapter("yi");
const ziweiChapter = realmCodexChapter("ziwei");
const xiangChapter = realmCodexChapter("xiang");
const qimenChapter = realmCodexChapter("qimen");
/** 卦在身:周易那一册挂朱点 —— 时限制的一卦在跑,得让人看得见 */
const codexTabRows = computed(() =>
  CODEX_TABS.map((t) => ({ ...t, dot: t.id === "yi" && !!player.activeDivination })),
);

const showAllHex = ref(false);

/** 在身之卦:读一次心跳,过期的卦才会自己消失(与 player 的判定同一个办法) */
const currentReading = computed(() => {
  void nowMs.value;
  const state = player.activeDivination;
  return state ? readingFromState(state) : null;
});
/**
 * 卦画显示顺序 —— `drawLines` 契约是「自下而上」（index 0 = 初爻），
 * 而屏幕从上往下读：不翻转会把泰（上坤下乾）画成否，与上方「上坤☷ · 下乾☰」打架。
 */
const drawnLines = computed(() =>
  currentReading.value ? [...drawLines(currentReading.value)].reverse() : [],
);
const counsel = computed(() => (currentReading.value ? readingCounsel(currentReading.value) : []));
const powerText = computed(() => (currentReading.value ? modsText(player.divinationMods) : ""));
const remainText = computed(() => {
  void nowMs.value;
  const state = player.activeDivination;
  if (!state) return "";
  const sec = Math.max(0, Math.floor((state.expiresAt - now.value) / 1000));
  // 倒计时一律走 formatCountdown(定宽补零)+ .countdown-slot 槽 —— 秒针顺走(useGameNow 1s 心跳),
  // 手拼的「尚余 5 分 3 秒 → 5 分 30 秒 → 9 秒」位数不定,行内会跟着跳
  // (全库唯一漏网的手写秒表,其余倒计时都走同一条纪律,见 uiLayering 审计)。
  return `尚余 ${formatCountdown(sec)}`;
});

/**
 * 读屏只管「有→无」的散卦:卦是后台随时间自散的,整块 v-if=currentReading
 * 会在某一跳里安静消失、按钮随之复活 —— 无 toast 可依,散的那一瞬不念一句,
 * 读屏玩家就只知道它没了。以「有无」布尔为观察对象:当前卦每秒心跳都在换新
 * 对象,watch 身份只会每秒误触发;`!currentReading` 只在成卦(假→真)与散卦
 * (真→假)两个瞬间翻转。成卦由 toast 落地即念(ToastHost 已全库开口),这里
 * 只报散卦,不重报。
 */
const hasReading = computed(() => !!currentReading.value);
const readingAnnounce = ref("");
watch(hasReading, (nv, ov) => {
  // 有了新卦就清掉旧「卦力已散」的读屏句,否则 aria-live 永挂载的 sr-only 块
  // 会一直念叨已经过时的话(身明明已有新卦)
  if (nv) {
    readingAnnounce.value = "";
    return;
  }
  if (!ov) return;
  readingAnnounce.value = "卦力已散,可再问一卦";
});

/** 问卦付不起就置灰+列差:与进修/熔炉同款纪律 —— 按钮上直说差几枚悟道
 * (判据与 core/divinationService 的 hasSmall 同一本账:短额 = 现有 - 需扣) */
const askShort = computed(() => Math.max(0, DIVINATION_COST - resources.wudao));
const askDisabled = computed(() => !!player.activeDivination || askShort.value > 0);
const askLabel = computed(() => {
  if (player.activeDivination) return "卦在身,待其自过";
  if (askShort.value > 0) return `问卦 · 尚差 ${askShort.value} 悟道点`;
  return `问 卦(悟道点 ${DIVINATION_COST})`;
});

function ask(): void {
  const out = askDivination();
  if (!out.ok) {
    ui.toast(out.reason ?? "未成卦", "warn");
    return;
  }
  const r = out.reading!;
  // 播报(toast live 区)附带存续时长:卦是自散的,散之前玩家先得知道它活多久
  ui.toast(
    `得「${r.hexagram.name}」卦${r.changed ? `,之${r.changed.name}` : ""},约 ${readingMinutes(r)} 分自散`,
    "info",
  );
}

// 命格:一世不变的一张盘(转世重算),故不必计时,直接读 player 的派生值
const fateLordLineText = computed(() => fateLordLine(player.fateChart));
const fateModsText = computed(() => modsText(player.fateMods));
const fateRows = computed(() =>
  player.fateChart.palaces.map((p) => ({
    palace: p.palace,
    starNames: p.stars.map((s) => `${s.name}(${s.nature})`).join("、"),
  })),
);

// 星象:值日之宿与所利界域(由游戏日派生,随心跳刷新)
const showAllMansions = ref(false);
const mansionLine = computed(() => todayMansionLine(game.totalPlaySec));
const favoredWorldId = computed(() => favoredWorld(todayMansion(game.totalPlaySec)));
const favoredWorldName = computed(() => worldDef(favoredWorldId.value).name);
function worldName(id: WorldId): string {
  return worldDef(id).name;
}
/** 动爻换挡的档位人话:第 i 档的动爻区间(0 / 1-2 / 3+……)—— 从 CHANGING_TIERS 相邻 min 推,不手写 */
function changingRange(tiers: typeof CHANGING_TIERS, i: number): string {
  const t = tiers[i]!;
  const nextMin = tiers[i + 1]?.min;
  if (nextMin === undefined) return `${t.min}+`;
  return nextMin - t.min <= 1 ? String(t.min) : `${t.min}-${nextMin - 1}`;
}
function mansionsOf(image: ImageId) {
  return MANSIONS.filter((m) => m.image === image);
}

/**
 * 洛书九宫的排布句 —— **从 GATES 表推出来,不手写**。
 *
 * 这句话本质是一张地图(哪一门坐哪一宫、朝哪一方),手写一份就等于把
 * 八门的方向抄了第二遍:改门的位置或加一门,句子会开始说假话。
 * 中五无门是九宫的固有事实(不是一张门),故由循环补出。
 */
const luoshuGatesText = computed(() =>
  Array.from({ length: QIMEN_PALACE_COUNT }, (_, i) => {
    const palace = i + 1;
    const gate = GATES.find((g) => g.palace === palace);
    return gate
      ? `${gate.gua}${cnNumber(palace)}${gate.direction}${gate.fullName}`
      : `中${cnNumber(palace)}无门`;
  }).join("、"),
);

/** 四象各配哪一界 —— 游戏约定写在 IMAGES 表里,这句只是把它读出来 */
const imageWorldMap = computed(() =>
  IMAGES.map((i) => `${i.direction}配${worldName(i.world)}`).join("、"),
);

const currentRealm = computed(() => realmCodexCurrent(player.major));
const worldRows = computed(() => realmCodexWorldRows(player.major));
const realmOverview = computed(() => realmCodexOverview(currentRealm.value, worldRows.value));
const peakLine = computed(() =>
  realmCodexPeakLine(currentRealm.value, player.reincarnation.peakMajor),
);
const realmAtlasRows = computed(() => realmCodexAtlasRows(worldRows.value));
const realmChapterFact = computed(
  () =>
    `${realmOverview.value.worldCount} 界 · ${realmOverview.value.total} 境 · ${realmOverview.value.passed}/${realmOverview.value.total} 已渡`,
);
const classicsChapterFact = computed(() => `${CLASSICS.length} 部原典`);
const yiChapterFact = computed(
  () =>
    `${TRIGRAMS.length} 卦为体 · ${HEXAGRAMS.length} 卦为用 · ${
      currentReading.value ? `在身 ${currentReading.value.hexagram.name}` : "无卦在身"
    }`,
);
const ziweiChapterFact = computed(
  () => `${PALACES.length} 宫 · ${STARS.length} 主星 · 命格之力 ${fateModsText.value}`,
);
const xiangChapterFact = computed(
  () => `${MANSIONS.length} 宿 · 今日利 ${favoredWorldName.value} ${mansionLuckText()}`,
);
const qimenChapterFact = computed(() => `${GATES.length} 门 · 洛书 ${QIMEN_PALACE_COUNT} 宫`);
/** 卷目默认只开当前界;换境之后新所在的一卷也自动展开,不把玩家留在旧卷。 */
const openWorlds = ref<Record<string, boolean>>({
  [realmCodexInitialWorld(player.major)]: true,
});
const openRealms = ref<Record<string, boolean>>({
  [realmCodexCurrent(player.major).def.id]: true,
});
watch(
  () => player.major,
  (major) => {
    openWorlds.value[realmCodexInitialWorld(major)] = true;
    openRealms.value[realmCodexCurrent(major).def.id] = true;
  },
);

function isWorldOpen(id: string): boolean {
  return openWorlds.value[id] === true;
}

function toggleWorld(id: string): void {
  openWorlds.value[id] = !isWorldOpen(id);
}

function worldBodyId(id: string): string {
  return `realm-world-${id}`;
}

function realmEntries(row: RealmCodexAtlasRow) {
  // 第三个数是历世足迹(见 core/peakRealm):当前境之上、曾到过的那些境读「曾至」
  return realmCodexRealmEntries(row, player.major, player.reincarnation.peakMajor);
}

function isRealmOpen(id: string): boolean {
  return openRealms.value[id] === true;
}

function toggleRealm(id: string): void {
  openRealms.value[id] = !isRealmOpen(id);
}

function realmBodyId(id: string): string {
  return `realm-detail-${id}`;
}

function worldStateClass(row: RealmCodexAtlasRow): string {
  if (row.state === "past") return "text-jade";
  if (row.state === "current") return "text-cinnabar";
  return "text-ink-faint";
}

function realmName(id: string): string {
  const idx = REALMS.findIndex((r) => r.id === id);
  return idx >= 0 ? realmDef(idx).name : id;
}

/** 此境所据的原典(来自典籍表,不在视图里手写) */
function classicsOf(realmId: string) {
  return classicsForRealm(realmId);
}

/**
 * 志里两半互指:点「所据」跳到典籍那一册,点「相涉」跳回界域那一段。
 *
 * 一部志若只能从头读到尾、不能顺着线索走,就只是一篇长文;能互指才是「志」。
 * 切完册等一帧再滚 —— 目标要等目标册渲染出来才在 DOM 里。
 */
async function jumpTo(tab: CodexTab, elId: string): Promise<void> {
  codexTab.value = tab;
  await nextTick();
  document.getElementById(elId)?.scrollIntoView({ block: "center" });
}
function gotoClassic(id: string): void {
  void jumpTo("classics", `classic-${id}`);
}
function gotoRealm(id: string): void {
  const index = REALMS.findIndex((realm) => realm.id === id);
  if (index >= 0) {
    openWorlds.value[worldOf(index).id] = true;
    openRealms.value[id] = true;
  }
  void jumpTo("realm", `realm-${id}`);
}

// ---- 志 → 行动:把「讲清楚」接回「去哪儿做」 ----
const router = useRouter();
/** 奇门:择门入界在「天道远征」里做 —— 带着 ?tab=exped 直接落到远征册 */
function goExped(): void {
  void router.push({ path: "/celestial", query: { tab: "exped" } });
}
/** 星象:今日利的一方,去历练里兑现 —— 带上所利界域,落页才知道该往哪一界 */
function goAdventure(): void {
  void router.push({ path: "/adventure", query: { world: favoredWorldId.value } });
}
</script>
