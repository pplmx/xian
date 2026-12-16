<template>
  <div class="folio-page folio-page--stack stagger-in">
    <FolioPageHeader title="道躯" subtitle="根骨、灵根与道途" featured compact>
      <!--
        道躯的底 —— 按**此人立在哪条道上**取景(`endgame.daoPath`)。

        复用修行画像那条 `sceneTerrainOfDao`:八条道途各一片天,而道途正是这一屏
        底下那份总案在讲的东西(三围、权重、占战力比都是按道途折算的)。
        没择道途时那一条回 `peaks` —— 尚未立道的人站在寻常山里,与画像同一条口径。

        落法是 backdrop 槽(渲染在最底层、不占布局),故正文一个字都不动。
        点景只取地面那半:这一屏卷首密集排着名号、境界、灵根与道途四行读数。
      -->
      <template #backdrop>
        <InkScene
          class="character-masthead__scene"
          :terrain="sceneTerrainOfDao(endgame.daoPath)"
          :world-id="player.world.id"
          :marks="'ground'"
        />
      </template>
      <template #meta>
        <p class="mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-body">
          <span class="whitespace-nowrap">
            <span class="world-label font-kai tracking-[0.24em]">{{ player.worldName }}</span>
            <span class="mx-1 text-ink-faint" aria-hidden="true">·</span>
            <span class="font-kai tracking-[0.16em] text-cinnabar">{{ player.realm.name }}</span>
          </span>
          <span class="ml-auto whitespace-nowrap">
            <span class="text-ink-soft">{{ player.linggen?.gradeName ?? "灵根未显" }}</span>
            <span class="mx-1 text-ink-faint" aria-hidden="true">·</span>
            <span class="tabular text-ink-faint">{{ build?.displayName ?? "道途未成" }}</span>
          </span>
        </p>
      </template>
      <template #visual>
        <CharacterSigil
          :name="player.name"
          :growth-mult="player.linggen?.growthMult ?? 1"
          :roots="player.linggen?.roots ?? []"
          :segments="powerSegments"
        />
      </template>
    </FolioPageHeader>

    <!--
      道躯总案 —— 一张账同时回答「我有多强」与「这副根骨适合怎么走」。
      三围不再在上下两张卡里各占一次主位：原值、权重与占战力比在同一行读，
      灵根则独立成另一半，名号、资质、倍率与天然倾向不再挤在战力卡尾。
    -->
    <article class="character-register folio-span-all" data-character-register>
      <section class="character-register__chapter" data-character-chapter="foundation">
        <FolioChapterHead
          data-character-chapter-head
          :index="foundationChapter.index"
          :title="foundationChapter.title"
          :hint="foundationChapter.hint"
          :fact="realmOrdinalText(player.major)"
        />
        <div class="character-dossier" data-character-dossier>
          <!--
            账首不再报「第 N / M 境」—— 章首(folio-chapter-head__fact)已经报过,
            两处相距 42px,首屏内同一条读数说两遍。而且它是三块 prop 拼的,
            渲染成「第10/ 21 境」(数字之间没空格),与章首那处格式还对不上。
            境界位置统一走 `realmOrdinalText()`,出口只留章首一个。
          -->
          <LedgerHeader seal="躯" eyebrow="本世根骨" title="战力与灵根" />

          <div class="character-dossier__grid">
            <section class="character-dossier__power" data-character-power>
              <div class="character-dossier__power-head">
                <span class="character-dossier__label">战 力</span>
                <span class="character-dossier__hint">攻 / 防 / 血按引擎权重折算</span>
              </div>
              <p class="character-dossier__power-value font-kai tabular">
                <TapNumber :value="stats.power" title="战力" :rows="powerDetailRows" />
              </p>
              <p class="character-dossier__formula tabular">{{ powerFormulaText }}</p>
              <div class="character-dossier__bar" role="img" :aria-label="powerShareLabel">
                <span
                  v-for="row in powerDetailRows"
                  :key="row.label"
                  :style="{ width: `${row.share * 100}%`, background: row.barColor }"
                />
              </div>
              <div class="character-dossier__stats">
                <div
                  v-for="row in powerDetailRows"
                  :key="row.label"
                  class="character-dossier__stat"
                >
                  <span class="character-dossier__stat-name">
                    {{ row.label }}
                    <span class="character-dossier__weight">×{{ row.weightText }}</span>
                  </span>
                  <span class="character-dossier__stat-value font-kai tabular">
                    <TapNumber
                      :value="row.value"
                      :title="row.label"
                      :rows="[
                        {
                          label: '战力权重',
                          text: `×${row.weightText}`,
                          hint: '三围在战力里的固定权重(见上方公式)',
                        },
                        {
                          label: '占战力',
                          text: formatPercent(row.share, 0),
                          hint: '这一项此刻贡献的份额,随三围涨落',
                        },
                      ]"
                    />
                  </span>
                  <span class="character-dossier__stat-share tabular">
                    {{ formatPercent(row.share, 0) }}
                  </span>
                </div>
              </div>
            </section>

            <section class="character-dossier__roots" data-character-roots>
              <div class="character-dossier__roots-head">
                <span class="character-dossier__label">灵 根</span>
                <span class="character-dossier__grade">{{ player.linggen?.gradeName }}</span>
                <span class="character-dossier__growth tabular" data-character-growth>{{
                  multText(player.linggen?.growthMult ?? 1)
                }}</span>
              </div>
              <div class="character-dossier__root-list">
                <span
                  v-for="root in player.linggen?.roots ?? []"
                  :key="root.element"
                  class="character-dossier__root"
                  :title="`${ELEMENTS[root.element].char}系 · 资质 ${root.aptitude}`"
                >
                  <span
                    class="character-dossier__root-mark"
                    :style="{
                      borderColor: ELEMENTS[root.element].color,
                      color: ELEMENTS[root.element].color,
                    }"
                    >{{ ELEMENTS[root.element].char }}</span
                  >
                  <span
                    class="character-dossier__root-aptitude tabular"
                    :style="{ color: ELEMENTS[root.element].color }"
                    >{{ root.aptitude }}</span
                  >
                </span>
              </div>
              <!--
                资质地板 —— 上面那几枚资质**是垫着它掷出来的**
                (`rollLinggen` 的 `aptitude = min(100, 掷点 + 地板)`)。

                地板是转世两条自动复利通道之一(另一条是道果)。它在转世弹窗里
                已经有四行账,而人物页——地板**持续生效**的地方——此前一个字都没说:
                同一个数,转世那一刻答得出「怎么来的」,平时这页答不出。
                数值读同一份 `aptitudeFloorBrief`(纯函数),不在这里另算一遍。
              -->
              <p class="character-dossier__floor" data-character-floor>
                <span class="character-dossier__floor-label">资质地板</span>
                <span class="character-dossier__floor-value tabular">+{{ floorBrief.floor }}</span>
                <span class="character-dossier__floor-source">{{ floorSourceText }}</span>
                <span v-if="!floorBrief.capped" class="character-dossier__floor-gap tabular"
                  >离上限 {{ floorBrief.toCap }}</span
                >
              </p>
              <!--
                寿元 —— 全站**只有顶栏**报它，而顶栏在 320 档还收起（`compact:hidden`）。
                人物页是「我此刻是什么样」的那一页:战力、灵根、资质地板都在，
                唯独缺了那个**决定这一世还剩多久**的数。而寿元是本作唯一不可逆的东西
                （修为能攒、资源能刷、伤势会好，只有它只走不回头）。

                报**剩余**而不是只报 `age/max`:后者要心算，而后期那是两个七八位数相减
                （混沌海寿元数十万亿载）。顶栏保持 age/max（它窄），这里给能直接用的那个数。

                余数由 `player.lifespanMax - player.age` 现算 —— 不读 `realm.lifespanYears`
                裸值（那会漏掉 lifespanPct 与丹药/际遇的加算，是两本账）。
                将尽时与顶栏用**同一档** `LIFESPAN_WARN_RATIO` 变色。
              -->
              <p
                class="character-dossier__floor character-dossier__lifespan"
                :class="{ 'is-alert': player.lifespanRatio < LIFESPAN_WARN_RATIO }"
                data-character-lifespan
              >
                <span class="character-dossier__floor-label">寿 元</span>
                <span class="character-dossier__floor-value tabular"
                  >余 {{ formatNum(lifespanRemaining) }} 载</span
                >
                <span class="character-dossier__floor-source tabular"
                  >已过 {{ formatNum(player.age) }} / {{ formatNum(player.lifespanMax) }}</span
                >
                <span class="character-dossier__floor-gap tabular"
                  >尚余 {{ formatPercent(player.lifespanRatio, 0) }}</span
                >
              </p>
              <!--
                构成里**丹药与际遇加的那一栏**（第 411 轮）。
                总数不说明它从哪来：吃一颗延寿丹，玩家只知道数变了，
                不知道这一颗值多少 —— 下次要不要吃、值不值得为它凑材料，全靠猜。
                只在有加算时出现，零值只是噪音。
              -->
              <p
                v-if="lifespanFromBoons > 0"
                class="character-dossier__floor-source tabular"
                data-character-lifespan-boons
              >
                其中 {{ formatNum(lifespanFromBoons) }} 载来自延寿丹与际遇
              </p>
              <!--
                灵根那一段解释收成一条「注」。

                它答的是「倍率怎么算、五行管什么」—— 都是**为什么**,不是此刻的读数;
                此刻的读数(真灵根 / ×1.2 / 水 63 木 44)全在上面,不点也知道。
                390×844 实测:这一段占 171px 中的约 120px,把「贰 行藏周天」推到 685px。

                与门规、历练三档、器魂章法同归共享原语 FolioNote:一行抬头、默认合着、
                点开一字不少 —— 收的是版面,不是内容。
              -->
              <FolioNote name="character-roots" label="注 · 倍率口径与五行牌面">
                <p class="character-dossier__roots-copy">
                  灵根倍率作用于修行所得；五行只定亲近之路,不分高低。
                </p>
                <div v-if="tendencies.length" class="character-dossier__tendencies">
                  <p
                    v-for="t in tendencies"
                    :key="t.element"
                    class="character-dossier__tendency t-body"
                  >
                    <span
                      class="character-dossier__tendency-mark"
                      :style="{ color: ELEMENTS[t.element].color }"
                      >{{ ELEMENTS[t.element].char }}</span
                    >
                    <span>{{ t.text }}</span>
                  </p>
                </div>
                <!--
                  上面那两句是**定性**的(「草木功法亲近你」),而数据表里全是倍率。
                  本仓的决策信息纪律写着「不能只给定性形容词」,故把这张表念出来:
                  功法 / 机缘两个权重倍率 + 渡劫那一线的具体通道与读数。

                  措辞守着 `core/elementNeutral.spec` 的那句承诺 —— 倍率是
                  「更容易遇到」,不是「更强」;五行仍不分高低。
                  数字一律从 `ELEMENT_AFFINITY` 现读,不在这里手抄。
                -->
                <div
                  v-if="elementGainRows.length"
                  class="character-dossier__gains"
                  data-character-element-gains
                >
                  <p class="character-dossier__gains-head">
                    牌面折算 —— 更容易遇到,不是只有你能遇到
                  </p>
                  <p
                    v-for="row in elementGainRows"
                    :key="row.element"
                    class="character-dossier__gain t-body"
                    :data-gain-element="row.element"
                  >
                    <span
                      class="character-dossier__gain-mark"
                      :style="{ color: ELEMENTS[row.element].color }"
                      >{{ ELEMENTS[row.element].char }}</span
                    >
                    <!-- multText 自带 × 前缀,这里不许再手写一个(会印成 ××2.2) -->
                    <span class="character-dossier__gain-weights tabular"
                      >功法 {{ multText(row.gongfaWeight) }} · 机缘
                      {{ multText(row.fortuneWeight) }}</span
                    >
                    <span v-if="row.relief" class="character-dossier__gain-relief"
                      >渡劫 · {{ row.relief.text }}</span
                    >
                  </p>
                </div>
              </FolioNote>
            </section>
          </div>
        </div>
      </section>

      <section class="character-register__chapter" data-character-chapter="modifiers">
        <FolioChapterHead
          data-character-chapter-head
          :index="modifiersChapter.index"
          :title="modifiersChapter.title"
          :hint="modifiersChapter.hint"
          :fact="modifierFact"
        />
        <div class="character-modifier-desk" data-character-modifiers>
          <p v-if="modRows.length === 0" class="character-modifier-desk__empty">
            此刻尚无行藏加成。功法、装备、丹药与天时落定后,四类行藏会在这里逐项现身。
          </p>
          <!--
            四类行藏默认只报「类名 + 项数 + 头两条读数」,逐项清单收进「行藏全册」浮层。

            21 行逐项摊开是这一页最长的一段(390×844 实测约 1000px / 1.2 屏),
            而它们是**参考读数**,不是此刻要做的决定:战力与三围已经在上一章摊平,
            行藏回答的是「加成从哪来」。故页面上留四行账目,要拆项时再开册 ——
            与「来源明细进浮层」同一条纪律:解释归解释,读数归读数。
            收的是版面,不是内容:全册里四组一项不少,点一行仍拆它的来源。
          -->
          <div v-else class="character-modifier-groups">
            <button
              v-for="group in visibleModifierGroups"
              :key="group.key"
              type="button"
              class="character-modifier-group"
              :data-character-modifier-group="group.key"
              :aria-label="`${group.title},${group.rows.length} 项,展开行藏全册`"
              @click="openModifierFolio(group.key)"
            >
              <span class="character-modifier-group__mark" aria-hidden="true">{{
                group.mark
              }}</span>
              <span class="character-modifier-group__copy">
                <span class="character-modifier-group__title-line">
                  <strong>{{ group.title }}</strong>
                  <span class="character-modifier-group__count tabular"
                    >{{ group.rows.length }} 项</span
                  >
                </span>
                <small>{{ group.hint }}</small>
                <span class="character-modifier-group__headline tabular">{{
                  modifierGroupHeadline(group)
                }}</span>
              </span>
              <span class="character-modifier-group__open" aria-hidden="true">拆卷</span>
            </button>
          </div>

          <!--
            来源明细**进浮层**,不做内联展开。

            此前它是铺在四组行藏之后的一段内联面板:点第一组的行,面板出现在
            四组之后,390×844 下实测 top=1158(视口 844)—— 玩家点完什么也看不见,
            得自己往下滚两屏才知道点开了。而行数越多偏移越大:斗法组一项就占
            近 20 行,点它时面板离所点的行 672px。

            BaseModal 会 teleport 到 body 并固定在视口中央,点哪一行都立刻看见。
            标记与结构(来源行、关闭键、说明句、递减提示)原样保留,判据不必改判据口径。
          -->
          <BaseModal
            :open="breakdownRows.length !== 0"
            size="wide"
            top
            :title="`${STAT_NAMES[breakdownKey!]} · 来源明细`"
            @close="breakdownKey = null"
          >
            <div
              class="character-modifier-detail"
              data-character-modifier-detail
              :data-character-modifier-detail-key="breakdownKey ?? undefined"
            >
              <p class="character-modifier-detail__eyebrow">拆卷 · 来源明细</p>
              <!--
                这一条**管什么** —— 只在"名字读不出作用"的词条上出（`STAT_HINTS`
                只收那一批，「攻击 +12%」这种不给释义，否则同义反复会把真正需要
                解释的那几条埋掉）。

                它放在来源明细**之上**:玩家点开这一卷，先要知道这一条是什么，
                再看它是从哪儿来的。反过来读（先看七条来源、再知道气运管什么），
                那七条数字是没有意义的。
              -->
              <p
                v-if="breakdownHint"
                class="character-modifier-detail__hint"
                data-character-modifier-hint
              >
                {{ breakdownHint }}
              </p>
              <div class="character-modifier-detail__sources">
                <div
                  v-for="source in breakdownRows"
                  :key="source.name"
                  class="character-modifier-source"
                  data-character-modifier-source
                >
                  <span class="character-modifier-source__name">
                    {{ source.name }}
                    <span v-if="source.onTop" class="character-modifier-source__on-top">另乘</span>
                  </span>
                  <span
                    class="character-modifier-source__value tabular"
                    :class="source.value > 0 ? 'text-qing' : 'text-cinnabar'"
                  >
                    {{ source.value > 0 ? "+" : "" }}{{ formatPercent(source.value) }}
                  </span>
                  <span class="character-modifier-source__track" aria-hidden="true">
                    <span
                      :class="source.value > 0 ? 'is-positive' : 'is-negative'"
                      :style="{ width: `${Math.max(3, source.share * 100)}%` }"
                    />
                  </span>
                </div>
              </div>
              <p class="character-modifier-detail__note">
                明细之和就是上面那个数;标「另乘」的不并入百分比,而是单独乘在攻防血上。
              </p>
              <p v-if="diminishNote" class="character-modifier-detail__warning">
                {{ diminishNote }}
              </p>
            </div>
            <template #footer>
              <button
                type="button"
                class="btn-ghost w-full"
                data-character-modifier-close
                @click="breakdownKey = null"
              >
                合上
              </button>
            </template>
          </BaseModal>

          <!--
            行藏全册 —— 页面上四行账目点开后看到的那一册。

            为什么是浮层而不是把四组重新铺回页面:行数最多的一组有 11 项,
            摊回去这一页就又是 3 屏。浮层里四组同席,点任意一行仍开「来源明细」
            (那扇浮层带 top,叠在这册之上),合上即回到四行账目。
          -->
          <BaseModal
            :open="modifierFolioOpen"
            size="wide"
            title="行藏周天"
            @close="closeModifierFolio"
          >
            <div class="character-modifier-folio" data-character-modifier-folio>
              <p class="character-modifier-folio__lead">
                四类行藏共 {{ modRows.length }} 项。点一行拆它的来源,合上这册仍回到四行账目。
              </p>
              <section
                v-for="group in visibleModifierGroups"
                :key="group.key"
                class="character-modifier-folio__group"
                :class="{ 'is-focus': modifierFolioGroup === group.key }"
                :data-character-modifier-folio-group="group.key"
                :data-character-modifier-folio-focus="
                  modifierFolioGroup === group.key ? 'true' : undefined
                "
              >
                <header class="character-modifier-folio__head">
                  <span class="character-modifier-folio__mark" aria-hidden="true">{{
                    group.mark
                  }}</span>
                  <span class="character-modifier-folio__copy">
                    <strong>{{ group.title }}</strong>
                    <small>{{ group.hint }}</small>
                  </span>
                  <span class="character-modifier-folio__count tabular"
                    >{{ group.rows.length }} 项</span
                  >
                </header>
                <div class="character-modifier-group__rows">
                  <CharacterModifierRow
                    v-for="row in group.rows"
                    :key="row.key"
                    :row="row"
                    :active="breakdownKey === row.key && breakdownRows.length > 0"
                    @select="toggleBreakdown"
                  />
                </div>
              </section>
            </div>
            <template #footer>
              <button
                type="button"
                class="btn-ghost w-full"
                data-character-modifier-folio-close
                @click="closeModifierFolio"
              >
                合上
              </button>
            </template>
          </BaseModal>

          <!--
            边界注 —— 这三条都是**规则解释**(进阶成功率只管小进阶 / 护盾有 50% 顶 /
            软上限后递减),不是此刻的读数。它们默认收起:一屏已经排满了四组行藏,
            成段的规则话压在底下会把正文拖长,而玩家真正想先看的是「我有多少」。
            要解释时点「注」展开 —— 与「来源拆卷进浮层」同一条纪律:解释归解释,
            读数归读数,两者不该抢同一块版面。
          -->
          <div
            v-if="hasAdvanceRate || hasShieldMods || softCappedNotes.length"
            class="character-modifier-notes"
            data-character-modifier-notes
          >
            <button
              type="button"
              class="character-modifier-notes__toggle tap-row"
              :aria-expanded="notesOpen"
              aria-controls="character-modifier-notes-body"
              @click="notesOpen = !notesOpen"
            >
              <span aria-hidden="true">{{ notesOpen ? "▾" : "▸" }}</span>
              注 · 这三项的算法边界
            </button>
            <div
              v-show="notesOpen"
              id="character-modifier-notes-body"
              class="character-modifier-notes__body"
            >
              <p v-if="hasAdvanceRate">
                进阶成功率只作用于小进阶;大关须渡天劫,看的是劫型与四维准备度(护持/恢复/抗性/爆发)。
              </p>
              <p v-if="hasShieldMods">
                护盾至多覆盖最大气血的 {{ formatPercent(SHIELD_CAP_RATIO, 0) }} ——
                盾系堆得再多也顶不破这道上限。
              </p>
              <p v-if="softCappedNotes.length" class="character-modifier-notes__warning">
                标「软」者已达软上限:{{
                  softCappedNotes.join("、")
                }}。极限堆叠到此后收益递减,不是面板被削。
              </p>
            </div>
          </div>
        </div>
      </section>

      <!--
        九处去向原分三章长滚,每章都要重起一枚章节头;桌面上又各自只占半页,
        三组目录因此把正文拖成一条断续的侧栏。现在三组同收进一张卷末目录:
        桌面上三栏并读,手机上仍按「道途 → 缘法 → 行迹」单列续读。
      -->
      <section
        class="character-register__chapter character-afterword"
        data-character-chapter="catalog"
        data-character-afterword
      >
        <FolioChapterHead
          data-character-chapter-head
          :index="catalogChapter.index"
          :title="catalogChapter.title"
          :hint="catalogChapter.hint"
        />
        <div class="character-catalog" data-character-catalog>
          <section
            class="character-catalog__group"
            data-character-index="way"
            aria-labelledby="character-catalog-way"
          >
            <header class="character-catalog__head">
              <span class="character-catalog__ordinal" aria-hidden="true">壹</span>
              <div class="character-catalog__copy">
                <h3 id="character-catalog-way" class="character-catalog__title">道途</h3>
                <span class="character-catalog__hint">路数与身份</span>
              </div>
            </header>
            <div class="character-catalog__rows">
              <CharacterIndexRow
                to="/build"
                icon="swords"
                title="流 派"
                tone="cinnabar"
                action="参详"
                :sub="
                  build
                    ? `${build.displayName} · 契合 ${formatPercent(build.affinity, 0)} · 快照 ${loadouts.list.length} 套`
                    : '道途尚未成路,词条与功法凑成一派便见分晓'
                "
              />

              <!-- 修行画像(Phase 31.2:历史行为归纳,纯描述无数值) -->
              <CharacterIndexRow
                icon="circle-user"
                title="修行画像"
                action="展卷"
                :sub="`「${identity?.epithet ?? '玄枢散人'}」 · ${identity?.narrative ?? '足迹尚浅'}`"
                @click="identityOpen = true"
              />

              <!-- 相伴灵兽的「脸」:有伴亮伴侣的形,未伴用名号的冕 —— 同其他入口一样是一枚题头图 -->
              <CharacterIndexRow
                to="/titles"
                :icon="currentPetIcon ?? 'crown'"
                title="名号与灵兽"
                tone="jade"
                action="整理"
                :sub="`${currentTitleName ?? '未佩名号'} · ${currentPetName ?? '未伴灵兽'}`"
              />
            </div>
          </section>

          <section
            class="character-catalog__group"
            data-character-index="bond"
            aria-labelledby="character-catalog-bond"
          >
            <header class="character-catalog__head">
              <span class="character-catalog__ordinal" aria-hidden="true">贰</span>
              <div class="character-catalog__copy">
                <h3 id="character-catalog-bond" class="character-catalog__title">缘法</h3>
                <span class="character-catalog__hint">这一世遇见的人</span>
              </div>
            </header>
            <div class="character-catalog__rows">
              <!-- 师承(Phase 31 S1):修行理念 + 师尊评价 -->
              <CharacterIndexRow
                icon="scroll"
                title="师 承"
                tone="qing"
                :action="mentorVer ? '求教' : '拜师'"
                :sub="
                  mentorVer
                    ? `${mentorVer.mentor?.name ?? ''}·${mentorVer.mentor?.title ?? ''} | ${mentorVer.line}`
                    : '尚未拜师,可寻一位师尊'
                "
                @click="mentorDialog = true"
              />

              <!--
              道侣(Phase 33.8):这一世遇见的人。只记关系与经历,不给任何属性。
              她开了口 / 提了事,还等你一句 —— 这一行要报出来。此前只有点开弹窗
              才知道有事在等,而不开弹窗就永远不知道(与「卦在身」「今日天道未做」同族)。
            -->
              <CharacterIndexRow
                icon="user"
                title="道 侣"
                tone="qing"
                :action="bondDef ? '相知' : '履历'"
                :badge="hasBondWord ? '有话说' : ''"
                :sub="
                  bondDef && bond
                    ? `${bondDef.name}·${STAGE_NAMES[bond.stage]}${bond.fallen ? '(已殁)' : bond.departed ? '(已离)' : ''} | ${bondDef.brief}`
                    : pastBonds.length
                      ? `此生尚未遇见,历世曾有 ${pastBonds.length} 段同行`
                      : '此生尚未遇见谁'
                "
                @click="bondDialog = true"
              />
            </div>
          </section>

          <section
            class="character-catalog__group"
            data-character-index="record"
            aria-labelledby="character-catalog-record"
          >
            <header class="character-catalog__head">
              <span class="character-catalog__ordinal" aria-hidden="true">叁</span>
              <div class="character-catalog__copy">
                <h3 id="character-catalog-record" class="character-catalog__title">行迹</h3>
                <span class="character-catalog__hint">走过什么,路从哪来</span>
              </div>
            </header>
            <div class="character-catalog__rows">
              <CharacterIndexRow
                to="/collection"
                icon="gem"
                title="藏珍与成就"
                tone="gold"
                action="翻阅"
                :badge="quests.hasCollectionNew ? '有新得' : ''"
                :sub="`成就 ${achievementCounts(achievementStateOf(quests.achieved)).done}/${ACHIEVEMENTS.length} · 图鉴 ${collectionSummary.known}/${collectionSummary.total}`"
              />

              <CharacterIndexRow
                to="/legacy"
                icon="book"
                title="三生录"
                action="展卷"
                sub="画像 · 节点 · 我的纪录——这一部只写你自己"
              />

              <!--
              界域志:与三生录同级 —— 一部写你,一部写这条路从哪来。
              这一册装着两半:界域/典籍是「来路」(只读),周易/紫微/星象/奇门是「术数四门」
              (有当下,问卦就在里面) —— 副题要把两半都说出来,否则想找问卦的人根本不会点进来。
            -->
              <CharacterIndexRow
                to="/codex"
                icon="mountain"
                title="界域志"
                action="查阅"
                :badge="divinationOn ? '卦在身' : ''"
                :sub="`${cnNumber(WORLDS.length)}界${cnNumber(REALMS.length)}境的来路与典籍 · 术数四门`"
              />

              <CharacterIndexRow
                icon="refresh"
                title="轮 回"
                tone="violet"
                action="观想"
                badge="永久积累"
                :sub="`道果 ${formatNum(player.reincarnation.daoFruit)} · 天赋 ${ownedTalents.length} 项`"
                @click="rebirthOpen = true"
              />
            </div>
          </section>
        </div>
      </section>
    </article>

    <IdentityDialog :open="identityOpen" @close="identityOpen = false" />

    <RebirthDialog :open="rebirthOpen" @close="rebirthOpen = false" />

    <BondDialog :open="bondDialog" @close="bondDialog = false" />

    <MentorDialog :open="mentorDialog" @close="mentorDialog = false" />
  </div>
</template>

<script setup lang="ts">
import "@/styles/pages/character.css";
import { realmOrdinalText } from "@/core/realmLadder";
import { LIFESPAN_WARN_RATIO } from "@/data/constants";
import { statHintOf } from "@/data/statNames";
import { computed, nextTick, ref } from "vue";
import { usePlayerStore } from "@/stores/player";
import { STAGE_NAMES } from "@/data/daolu";
import { useQuestsStore } from "@/stores/quests";
import { ELEMENTS } from "@/data/linggen";
import { titleDef } from "@/data/titles";
import { petDef } from "@/data/pets";
import { talentDef } from "@/data/talents";
import { ACHIEVEMENTS } from "@/data/achievements";
import { REALMS, WORLDS } from "@/data/realms";
import { detectBuild } from "@/core/buildDetect";
import { useLoadoutsStore } from "@/stores/loadouts";
import { useEndgameStore } from "@/stores/endgame";
import { modOf } from "@/core/statsCalc";
import {
  DIMINISH_KEYS,
  DIMINISH_WEIGHTS,
  POWER_WEIGHTS,
  SHIELD_CAP_RATIO,
  SOFT_CAPS,
} from "@/data/constants";
import { collectionCodex } from "@/ui/codex";
import { collectionProgressOverviewFromCodex } from "@/core/collectionProgress";
import { mentorVerdict } from "@/core/mentorService";
import { buildIdentity } from "@/core/identityService";
import { rootElements, tendencyLines } from "@/core/linggenAffinity";
import { elementGains } from "@/ui/elementGains";
import { cnNumber, formatNum, formatPercent } from "@/utils/format";
import { multText } from "@/ui/multText";
import { add, gn, mulN, ratio } from "@/utils/gnum";
import FolioPageHeader from "@/components/common/FolioPageHeader.vue";
import InkScene from "@/components/common/InkScene.vue";
import { sceneTerrainOfDao } from "@/ui/sceneTerrain";
import LedgerHeader from "@/components/common/LedgerHeader.vue";
import TapNumber from "@/components/common/TapNumber.vue";
import type { AnyStatKey } from "@/types";
import { STAT_NAMES } from "@/data/statNames";
import { achievementCounts, achievementStateOf } from "@/core/engineUnlocks";
import CharacterIndexRow from "@/components/character/CharacterIndexRow.vue";
import FolioNote from "@/components/common/FolioNote.vue";
import FolioChapterHead from "@/components/common/FolioChapterHead.vue";
import CharacterModifierRow from "@/components/character/CharacterModifierRow.vue";
import CharacterSigil from "@/components/character/CharacterSigil.vue";
import RebirthDialog from "@/components/character/RebirthDialog.vue";
import BondDialog from "@/components/character/BondDialog.vue";
import MentorDialog from "@/components/character/MentorDialog.vue";
import IdentityDialog from "@/components/character/IdentityDialog.vue";
import { useBondOverview } from "@/composables/useBondOverview";
import BaseModal from "@/components/common/BaseModal.vue";
import {
  characterChapters,
  characterModifierDesk,
  characterModifierSummary,
  modifierGroupHeadline,
} from "@/ui/characterDesk";
import { aptitudeFloorBrief } from "@/ui/reincarnationDesk";
import { totalInsight } from "@/core/samsaraService";

const player = usePlayerStore();

/**
 * 还剩多少载 —— `lifespanMax` 已经含 `lifespanPct` 与丹/际遇的加算（见 store），
 * 故这里只做一次减法，不读 `realm.lifespanYears` 裸值。
 */
const lifespanRemaining = computed(() => Math.max(0, player.lifespanMax - player.age));

/**
 * 寿元的构成里，**延寿丹与际遇直接加的那一栏**（第 411 轮）。
 *
 * `lifespanMax = floor(base × (1 + lifespanPct) + lifespanBonusYears)` ——
 * 三项，而界面只报总数。于是玩家吃一颗延寿丹，看到总数变了却不知道它值多少，
 * 下一次要不要吃、值不值得为它去凑材料，全靠猜。
 *
 * 而这一栏与本仓「让看不见的机制可见」那条一脉相承：延寿丹是可炼可买的实物，
 * 它的作用恰恰是这一项，不露出来等于那颗丹在界面上没有分量。
 *
 * 只在有加算时才说 —— 一个「延寿 0 载」的读数只是噪音。
 */
const lifespanFromBoons = computed(() => Math.max(0, Math.floor(player.lifespanBonusYears)));
const [foundationChapter, modifiersChapter, catalogChapter] = characterChapters();
/** 卦在身:时限制的一卦在跑 —— 界域志那一行要报出来(问卦就在那一册里) */
const divinationOn = computed(() => !!player.activeDivination);

const quests = useQuestsStore();
const loadouts = useLoadoutsStore();
const endgame = useEndgameStore();

const stats = computed(() => player.finalStats);
/** 战力详情:三围各一行,并标明它们在战力里的权重 —— 战力是加权和(见 powerScore),
 *  拆开才知道涨在哪一项、哪项根本不顶事(×0.15 的气血再高也拉不动战力)。 */
/**
 * 战力的三项构成 —— 值取最终属性,权重读 POWER_WEIGHTS 本体。
 *
 * share = 该项加权后占战力的比例。加权与 powerScore 同走 mulN,
 * 故三份占比之和恒为 1(不用另写一份「战力」算法,也就不会与面板打架)。
 * weightText 供三围那一格直接印出「×3」这类系数:系数若手抄,
 * 调平引擎权重时界面就成了唯一不跟的那处。
 */
const powerDetailRows = computed(() => {
  /*
   * 配色:三条各取语义色之一(攻=朱砂、防=石青、血=石绿)。
   * 这三个色在本作里本来就分工明确(朱砂=行动/要害,青=信息,玉=生生不息),
   * 横条借它们分档,不必再造一套调色。
   */
  const weighted = [
    {
      label: "攻击",
      value: player.finalStats.attack,
      w: POWER_WEIGHTS.attack,
      bar: "var(--color-cinnabar)",
    },
    {
      label: "防御",
      value: player.finalStats.defense,
      w: POWER_WEIGHTS.defense,
      bar: "var(--color-qing)",
    },
    {
      label: "气血",
      value: player.finalStats.maxHp,
      w: POWER_WEIGHTS.maxHp,
      bar: "var(--color-jade)",
    },
  ].map((r) => ({ ...r, part: mulN(r.value, r.w) }));
  const total = weighted.reduce((acc, r) => add(acc, r.part), gn(0));
  return weighted.map((r) => ({
    label: r.label,
    value: r.value,
    barColor: r.bar,
    weightText: `${r.w}`,
    // ratio 自带零分母与指数差钳制,不必在这里另判一遍
    share: ratio(r.part, total),
    hint: `按 ×${r.w} 计入战力`,
  }));
});

/** 横条的读屏描述 —— 纯视觉的百分比分段,读屏用户也该知道这个数由谁撑起来 */
const powerShareLabel = computed(() =>
  powerDetailRows.value.map((r) => `${r.label} ${formatPercent(r.share, 0)}`).join(" · "),
);

const powerSegments = computed(() =>
  powerDetailRows.value.map(({ label, share, barColor }) => ({
    label,
    share,
    color: barColor,
  })),
);

/** 战力公式直接摊开三项权重；调 POWER_WEIGHTS 时这里跟着变。 */
const powerFormulaText = computed(() =>
  powerDetailRows.value.map((row) => `${row.label} × ${row.weightText}`).join(" + "),
);

/** 灵根的天然牌面(倾向文案,不含任何数值) */
const tendencies = computed(() => tendencyLines(rootElements(player.linggen?.roots)));

/**
 * 逐系的收益简报 —— 上面那两句倾向是定性的,这才是表里的数。
 *
 * 过滤(去重 / 剔未知 id / 空输入)全收在 `ui/elementGains` 里,这里只做接线。
 */
const elementGainRows = computed(() => elementGains(rootElements(player.linggen?.roots)));

/**
 * 资质地板简报 —— 上面那几枚资质是垫着它掷出来的。
 *
 * 输入取存档里的两个真值(转世次数、宿慧总额),交给 `ui/reincarnationDesk` 的
 * 纯函数现算;不在这里手写 `max(次数 × 5, 宿慧 / 12)` —— 与引擎那份算法各写一遍,
 * 改常数时必有一处撒谎。转世弹窗用的是同一个函数。
 */
const floorBrief = computed(() =>
  aptitudeFloorBrief({
    lives: player.reincarnation.count,
    insight: totalInsight(),
  }),
);
/** 哪条口径在顶 —— 两条取较大者,不说是哪条,玩家会以为两种攒法等价 */
const floorSourceText = computed(() =>
  floorBrief.value.source === "insight" ? "宿慧折算" : "转世保底",
);

const modifierGroups = computed(() =>
  characterModifierDesk(stats.value.mods, stats.value.breakdown),
);
/** 有真值的组才上账 —— 空组仍留在 modifierGroups 里,分组结构是稳定事实 */
const visibleModifierGroups = computed(() =>
  modifierGroups.value.filter((group) => group.rows.length > 0),
);
const modRows = computed(() => modifierGroups.value.flatMap((group) => group.rows));
const modifierSummary = computed(() => characterModifierSummary(modifierGroups.value));
const modifierFact = computed(() =>
  modifierSummary.value.active > 0
    ? `${modifierSummary.value.active} 项在身 · ${modifierSummary.value.groups} 类`
    : "尚无行藏",
);

/** 边界注是否展开 —— 默认收起:它是规则解释,不是此刻的读数 */
const notesOpen = ref(false);

/** 面板上是否需要那句「进阶成功率只作用于小进阶」的边界说明 */
const hasAdvanceRate = computed(() => modOf(stats.value.mods, "breakthroughRate") !== 0);

/** 面板上是否需要护盾上限说明 —— 只在有盾系词条(与这条规则真相关)时亮,不占常驻字数 */
const SHIELD_MOD_KEYS: AnyStatKey[] = ["shieldOnStart", "shieldPower", "overhealShield"];
const hasShieldMods = computed(() => SHIELD_MOD_KEYS.some((k) => modOf(stats.value.mods, k) !== 0));

/** 来源明细:点哪一行看哪一行 —— 数据来自 finalStats.breakdown,不在界面里另算 */
const breakdownKey = ref<AnyStatKey | null>(null);
/**
 * 这一条词条**管什么** —— 没有释义的（多数名字是自明的）返回 null，那一段不出。
 *
 * 表在 `data/statNames` 的 `STAT_HINTS`，只收"读到名字仍不知道值多少"的那一批。
 */
const breakdownHint = computed(() => (breakdownKey.value ? statHintOf(breakdownKey.value) : null));

const breakdownRows = computed(() => {
  const key = breakdownKey.value;
  if (!key) return [];
  const rows = stats.value.breakdown
    .map((r) => ({ name: r.name, value: r.mods[key] ?? 0, onTop: r.onTop === true }))
    .filter((c) => c.value !== 0);
  const max = Math.max(...rows.map((row) => Math.abs(row.value)), 0);
  return rows.map((row) => ({
    ...row,
    share: max > 0 ? Math.abs(row.value) / max : 0,
  }));
});

function toggleBreakdown(key: AnyStatKey): void {
  breakdownKey.value = breakdownKey.value === key ? null : key;
}

/**
 * 行藏全册:页面上只留四行账目,逐项清单在这扇浮层里。
 *
 * `modifierFolioGroup` 记住是从哪一组点进来的 —— 打开后把那一组滚到卷身顶部,
 * 点「斗法」就看到斗法,而不是每次从「修行」重新找。合上时一并清空来源明细,
 * 免得下次开册时上一扇浮层还叠着。
 */
const modifierFolioOpen = ref(false);
const modifierFolioGroup = ref<string | null>(null);

function openModifierFolio(groupKey: string): void {
  modifierFolioGroup.value = groupKey;
  modifierFolioOpen.value = true;
  void nextTick(() => {
    const pane = document.querySelector<HTMLElement>("[data-folio-modal] .scroll-pane");
    const target = pane?.querySelector<HTMLElement>(
      `[data-character-modifier-folio-group="${groupKey}"]`,
    );
    if (!pane || !target) return;
    const offset = target.getBoundingClientRect().top - pane.getBoundingClientRect().top;
    pane.scrollTop += offset;
  });
}

function closeModifierFolio(): void {
  modifierFolioOpen.value = false;
  modifierFolioGroup.value = null;
  breakdownKey.value = null;
}

/**
 * 递减规则别只活在注释里:同一条件/触发词条多个来源时,明细里每一份已是打完折的
 * 真值,但玩家对着两三个来源看不出「第三个被砍半」。权重序从 DIMINISH_WEIGHTS
 * 本体读(第 5 个起一律 25%),不在界面手抄 "50%/25%"。
 */
const DIMINISH = new Set<AnyStatKey>(DIMINISH_KEYS);
const diminishNote = computed(() => {
  const key = breakdownKey.value;
  if (!key || !DIMINISH.has(key)) return null;
  if (breakdownRows.value.length < 2) return null;
  const ladder = DIMINISH_WEIGHTS.map((w, i) => `第${i + 1}个 ${formatPercent(w, 0)}`).join("、");
  return `同类来源按贡献降序 ${ladder} 递减计入 —— 混合构筑比单条堆砌更值`;
});

/**
 * 软上限从来不是暗改:越过之后超出部分按折扣计入,
 * 折扣率取自 SOFT_CAPS 本体,不在这里手抄"折半"(各键并非同一个数)
 */
const softCappedNotes = computed(() =>
  modRows.value
    .filter((r) => r.capped)
    .map((r) => `${r.label}(超出按 ${formatPercent(SOFT_CAPS[r.key]?.diminish ?? 1, 0)} 计入)`),
);

const build = computed(() => detectBuild(player.permanentMods));

const currentTitleName = computed(() =>
  player.titleId ? titleDef(player.titleId)?.name : undefined,
);
const currentPetName = computed(() => (player.petId ? petDef(player.petId)?.name : undefined));
const currentPetIcon = computed(() => (player.petId ? petDef(player.petId)?.icon : undefined));
const ownedTalents = computed(() =>
  player.reincarnation.talents.map((id) => talentDef(id)).filter((t) => t !== undefined),
);

/** 图鉴入口与藏珍页共用同一份九册装配与 stage 汇总。 */
const collectionSummary = computed(() => collectionProgressOverviewFromCodex(collectionCodex()));

// ---- 轮回 ----
const rebirthOpen = ref(false);
const bondDialog = ref(false);
// 道侣域共享投影收在 useBondOverview(入口卡副行/badge 与 BondDialog 同一份定义)
const { bond, bondDef, pastBonds, hasBondWord } = useBondOverview();

// Phase 31 S1 师承(弹窗归 MentorDialog;mentorVer 入口卡与本组件各算一份纯投影)
const mentorDialog = ref(false);
const mentorVer = computed(() => mentorVerdict(player.mentor, (k) => quests.counter(k as never)));
// Phase 31.2 修行画像
const identityOpen = ref(false);
const identity = computed(() => buildIdentity());
</script>
