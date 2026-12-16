<template>
  <div class="folio-page folio-page--stack stagger-in">
    <!--
      历练中 / 选择区域:这页最大的同页切换(进战斗、收兵回府)不该硬切 ——
      复用全局 page-fade,让来去有呼吸(纯 opacity/transform,布局门量不到)。
    -->
    <Transition name="page-fade" mode="out-in">
      <CombatPanel v-if="adventure.sessionActive" />

      <div v-else class="space-y-4">
        <FolioPageHeader
          title="历练"
          subtitle="山河有先后,今日赴一程"
          featured
          data-adventure-masthead
        >
          <template #visual>
            <div class="phone:hidden">
              <AdventureCompass
                :favored-world-id="favoredWorldId"
                :mansion-name="todayMansionName"
              />
            </div>
          </template>
          <!--
            卷首底 —— 这一页讲「山河有先后」,画的正是脚下这片地界。
            窄屏(≤430px)上原本 167px 的正文已经不够一张地界卡,故这一层**只做背景**:
            绝对定位、不占布局。它也不进 #visual —— 那个槽在窄屏是 hidden 的。
          -->
          <template #backdrop>
            <InkScene
              class="adventure-masthead__scene"
              :world-id="player.world.id"
              :terrain="sceneTerrain"
              :marks="false"
            />
          </template>
          <!--
            本世行旅条 —— 路线进度、眼下去处与世界详情仍只认世界页同一份视图。

            窄屏(≤430px)把它收起来:它不是没用的东西,而是**这一页的第二个路线概览** ——
            正文「今日行旅」章已经报了眼下的去处,世界页也一直在。320×568 实测:
            卷首 221 + 本行 72 之后正文只剩 167px,而一张地界卡要 190 —— 于是首屏
            **一个「出发」都没有**,玩家看到「6 处可出发」却点不着任何一个。
            收掉它之后首个出发键落回 495px(底栏 515px),回到首屏内。

            宽屏照常显示:那里高度够,不必为高度让步。
          -->
          <div class="adventure-ribbon-slot">
            <MortalWorldRibbon :view="worldOverview" :statuses="worldStatuses" />
          </div>
        </FolioPageHeader>

        <!--
          上一程的结账回执 —— 收兵/战败/走满时长之后留在这里。
          从前这一整份总结只交给一条 2.6 秒的提示条(还常与成就、日课、任务挤在一起),
          四小时「长线云游」的全部结果就那样飘过去,错过遍寻不见。
          只记**最近一程**,不是流水账;点开才铺全,收的是版面不是内容。
        -->
        <aside
          v-if="lastTrip"
          class="adventure-lasttrip folio-span-all"
          data-adventure-lasttrip
          :data-last-trip-counted="lastTrip.counted ? 'true' : 'false'"
        >
          <div class="adventure-lasttrip__head">
            <span class="adventure-lasttrip__eyebrow">上一程</span>
            <span class="adventure-lasttrip__region font-kai">{{ lastTrip.regionName }}</span>
            <span class="adventure-lasttrip__when tabular">{{ lastTripWhen }}</span>
            <!--
              「算不算一次历练」是这一栏最要紧的一件事:满 3 场才计入成就与日课,
              而未满的收兵从前一个字都不说,玩家以为自己走完了一趟。
            -->
            <span
              class="adventure-lasttrip__counted"
              :class="lastTrip.counted ? 'is-counted' : 'is-uncounted'"
            >
              {{
                lastTrip.counted ? "已计一次历练" : `未满 ${EXPLORE_TRIP_MIN_BATTLES} 场 · 未计历练`
              }}
            </span>
          </div>
          <p class="adventure-lasttrip__line tabular">{{ lastTrip.record }}</p>
          <p class="adventure-lasttrip__line tabular">{{ lastTrip.haul }}</p>
          <p v-if="lastTrip.events > 0" class="adventure-lasttrip__line tabular">
            际遇 {{ lastTrip.events }} 次
          </p>
        </aside>

        <article
          class="adventure-register folio-span-all"
          data-adventure-register
          data-adventure-folio
          data-adventure-console
        >
          <section
            class="adventure-register__chapter adventure-register__chapter--briefing adventure-briefing"
            data-adventure-chapter="briefing"
            data-adventure-briefing
          >
            <header class="adventure-register__head" data-folio-chapter-head>
              <span class="adventure-register__ordinal" aria-hidden="true">壹</span>
              <span class="adventure-register__identity">
                <span class="adventure-register__eyebrow">星象 · 本世</span>
                <h2 class="adventure-register__title">今日行旅</h2>
              </span>
              <span class="adventure-register__state tabular">
                {{ actionableCount > 0 ? `${actionableCount} 处可出发` : "先看路线与秘境" }}
              </span>
            </header>

            <div class="adventure-register__body adventure-briefing__ledger">
              <!--
                窄屏(≤430px)把星象与本世所钟收进一枚「注」—— 只在这个宽度上收。

                320×568 实测:卷首 221 + 行旅条 72 + 本章 288 = 581px,而底栏在 515px,
                于是首屏**一个「出发」都没有**(首个按钮落在 756px)。玩家打开历练页,
                看到的是「6 处可出发」,却看不见任何一个可点的入口 —— 这一页最高频的
                那个动作被推到了折线以下。把这两段收进来之后首个按钮回到 468px。

                收的是**版面,不是内容**:星象、所钟一字不少,点开即读。
                宽度够的地方(≥431px)照旧全展开 —— 那里不需要为高度让步。
              -->
              <FolioNote name="adventure-omen" label="注 · 星象与本世所钟" class="narrow-only-note">
                <div class="adventure-briefing__omen">
                  <span class="adventure-briefing__eyebrow">星象值日</span>
                  <p>
                    {{ mansionLine }} —— 利<strong>{{ favoredWorldName }}</strong
                    >,在其地历练际遇概率{{ mansionLuckText() }},他处不加。
                  </p>
                </div>
                <div v-if="biasLabel" data-bias-hint class="adventure-briefing__fact">
                  <span class="adventure-briefing__eyebrow">本世所钟</span>
                  <strong>{{ biasLabel }}</strong>
                  <p>只放大此路所得。</p>
                  <p class="t-note text-ink-faint" data-bias-cap>
                    单场掉落概率至多
                    100%:长线云游等高档模式的倍率若已够把该渠道顶满,这一份所得不再额外叠加。
                  </p>
                </div>
                <!--
                  本世逆旅契 —— 它正在改这一页上的每一场战斗。

                  契在立下的那一刻(转世弹窗)与转世那一屏都报过,而它**生效的现场**
                  这一页此前一个字都没有:签了「逆锋契」(敌人攻击 +30%、生命 +20%)
                  的存档,整页 DOM 里连「逆旅」二字都搜不到。于是玩家只会在战报里
                  看到「打不过」,再把账算在装备或境界上。

                  文案读 `LifeTrialDef.ruleText`(与立契那一屏同一份),不在视图里另写。
                  没立契时整行不出 —— 否则全站每页多一句「本世未立契」的噪音。
                -->
                <div v-if="activeTrial" data-life-trial-hint class="adventure-briefing__fact">
                  <span class="adventure-briefing__eyebrow">本世逆旅</span>
                  <strong class="text-cinnabar"
                    ><span class="font-kai" aria-hidden="true">{{ activeTrial.seal }}</span>
                    {{ activeTrial.name }}</strong
                  >
                  <!--
                    后半句不能一律写「本世每一场历练都按此算」(第 470 轮)。

                    第 470 轮加的第一份不碰 CombatRules 的契(断径契)改的是**路线长度**,
                    挂在「每一场」下面就读错了:它一场都不改,它改的是这一世有几段路。
                    故按契约实际作用的范围给后一句 —— 数据说了算,视图不猜。
                  -->
                  <p>{{ activeTrial.ruleText }} —— {{ trialScopeText(activeTrial) }}</p>
                </div>
              </FolioNote>
              <div class="adventure-briefing__tiers">
                <!--
                  窄屏把这一行抬头收掉,只留下面那枚「注」的一行。
                  它答的是「三种事多久撞见一次」(参考),窄屏上连抬头都省:
                  状态那句(缘在续/缘未起)已经在注里说得更准(按当前档位现算)。
                  320×568 实测:收掉它之后首个出发键落回 495px,进入首屏。
                -->
                <div class="adventure-briefing__tier-head">
                  <span class="adventure-briefing__eyebrow">途中三档</span>
                  <span class="adventure-briefing__tier-state">{{
                    chainPending ? "缘在续,奇缘会来" : "缘未起,奇缘暂不现身"
                  }}</span>
                </div>
                <FolioNote name="adventure-tiers" label="注 · 三档来由与概率">
                  <div class="adventure-briefing__tier-grid">
                    <div
                      v-for="t in EVENT_TIERS"
                      :key="t.id"
                      :data-event-tier="t.id"
                      class="adventure-briefing__tier"
                      :style="{ '--tier-color': t.color }"
                    >
                      <span class="adventure-briefing__tier-mark" aria-hidden="true" />
                      <span class="adventure-briefing__tier-name">{{ t.name }}</span>
                      <span class="adventure-briefing__tier-brief">{{ t.brief }}</span>
                      <strong class="tabular">{{ tierOddsText(t.id, chainPending) }}</strong>
                    </div>
                  </div>
                </FolioNote>
              </div>
              <div
                v-if="player.suppressedRegions.length > 0 || settings.dndEvents"
                class="adventure-briefing__notices"
              >
                <p v-if="player.suppressedRegions.length > 0">
                  镇压收益中
                  <strong class="text-gold-ink tabular"
                    >{{ player.suppressedRegions.length }} 处</strong
                  >
                  —— 与历练互不冲突,可同时收取。灵石与材料按区域固定产出,修为红利随修炼速度涨。
                </p>
                <p v-if="settings.dndEvents" class="text-amber-ink">
                  <span>遇事勿扰开启 —— 途中际遇自动结清,不再弹窗</span>
                  <button
                    type="button"
                    class="adventure-briefing__inline-action"
                    @click="settings.dndEvents = false"
                  >
                    关掉
                  </button>
                </p>
              </div>
            </div>
          </section>

          <section
            class="adventure-register__chapter adventure-register__chapter--regions adventure-regions"
            data-adventure-chapter="regions"
            data-adventure-regions
          >
            <header class="adventure-register__head" data-folio-chapter-head>
              <span class="adventure-register__ordinal" aria-hidden="true">贰</span>
              <span class="adventure-register__identity">
                <span class="adventure-register__eyebrow">山河 · 本世</span>
                <h2 class="adventure-register__title">眼下可往</h2>
              </span>
              <!--
                这一格报的是**几处此刻真能出发**,不是「列表里有几行」。

                从前报的是**可见行数**(「3 处已显」),而列表按设计要往前
                多露面一处未解锁的地界(保持神秘感,见 visibleRegionRows)。于是
                「眼下可往」这个标题下面挂着 3,其中一处写着「需先击败青云山麓之主」——
                章首那个数与它自己管的那件事不是同一件。第壹章早就是「N 处可出发」,
                这一章跟着用同一个计数即可,不必另造一个。
              -->
              <span class="adventure-register__state tabular">{{ actionableCount }} 处可出发</span>
            </header>

            <div class="adventure-register__body adventure-regions__body">
              <p class="adventure-register__rule">沿山河线而往 · 前路仍有留白</p>
              <div class="adventure-regions__list adventure-atlas" data-adventure-atlas>
                <section
                  v-for="group in groupedRows"
                  :key="group.world.id"
                  class="adventure-atlas__reach"
                >
                  <header class="adventure-atlas__chapter">
                    <span class="adventure-atlas__seal" aria-hidden="true">{{
                      group.world.name.slice(0, 1)
                    }}</span>
                    <span class="adventure-atlas__world">{{ group.world.name }}</span>
                    <span class="adventure-atlas__rule" aria-hidden="true" />
                    <span class="adventure-atlas__count">{{ group.rows.length }} 处</span>
                  </header>
                  <div class="adventure-atlas__trail">
                    <div
                      v-for="(row, rowIndex) in group.rows"
                      :key="row.def.id"
                      class="adventure-atlas__stop"
                      :data-atlas-state="atlasStateOf(row)"
                    >
                      <div class="adventure-atlas__rail" aria-hidden="true">
                        <span class="adventure-atlas__node tabular">{{
                          String(rowIndex + 1).padStart(2, "0")
                        }}</span>
                        <span
                          v-if="rowIndex < group.rows.length - 1"
                          class="adventure-atlas__line"
                          :class="{ 'is-walked': row.cleared || row.suppressed }"
                        />
                      </div>
                      <article
                        data-region-card
                        class="adventure-region adventure-atlas__card"
                        :class="{
                          'adventure-region--locked': !row.canEnter,
                          'adventure-region--suppressed': row.suppressed,
                          'adventure-region--next': row.id === nextActionableId,
                        }"
                        :data-adventure-next="row.id === nextActionableId ? '' : undefined"
                      >
                        <!--
              第一行只放「图标 + 名字 + 标签 + 一个短动作」。
  
              产出速率、守土时长、复聚倒计时这些**长信息一律下移成整行** —— 从前它们和名字挤在同一行,
              右侧那一列 `shrink-0` 把左边的名字压到只剩一个字宽,「青云山麓」当场变成竖排,
              标签还会盖到产出字上(无头浏览器量的「横向溢出」抓不到这种挤压:它不溢出,只是挤)。
            -->
                        <div class="adventure-region__lead">
                          <span
                            class="adventure-region__icon"
                            :class="
                              row.suppressed
                                ? 'text-gold-ink'
                                : row.canEnter
                                  ? 'text-indigo-ink'
                                  : 'text-ink-faint'
                            "
                          >
                            <GameIcon
                              :name="
                                row.suppressed
                                  ? 'shield-check'
                                  : row.canEnter
                                    ? row.def.icon
                                    : 'lock'
                              "
                              :size="18"
                            />
                          </span>
                          <div data-region-head class="min-w-0 grow">
                            <!-- 标签与名字同排但**可换行**:窄屏上宁可标签绕到下一行,也不许把名字挤成竖排 -->
                            <p class="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span
                                data-region-name
                                class="font-kai whitespace-nowrap text-section tracking-wider text-ink"
                                >{{ row.def.name }}</span
                              >
                              <span
                                v-if="row.isRouteCurrent"
                                data-route-current
                                class="chip-ink border-qing/60 text-note text-qing"
                                >本世眼下</span
                              >
                              <span
                                v-else-if="row.id === nextActionableId"
                                class="chip-ink border-qing/45 text-note text-qing"
                                >眼前可往</span
                              >
                              <span
                                v-if="row.suppressed"
                                class="chip-ink border-gold-ink/60 text-note text-gold-ink"
                                >已镇压</span
                              >
                              <span
                                v-else-if="row.revived"
                                class="chip-ink border-cinnabar/60 text-note text-cinnabar"
                                >妖气复聚</span
                              >
                              <span
                                v-else-if="row.cleared"
                                class="chip-ink border-jade/60 text-note text-jade"
                                >已靖</span
                              >
                              <!-- 世界记忆(Phase 30.9):区域兴衰状态 -->
                              <span
                                v-if="row.recall.prosperity !== 'chaos'"
                                class="chip-ink text-note"
                                :class="
                                  row.recall.prosperity === 'flourish'
                                    ? 'border-qing/60 text-qing'
                                    : 'border-jade/60 text-jade'
                                "
                              >
                                {{ prosperityName(row.recall.prosperity) }}
                              </span>
                            </p>
                          </div>
                          <!--
                已通关的地界仍可再历 —— 「已靖」只是标记,不是封路。
                首领已清之后进去仍能刷杂兵、拾遗、碰机缘;而旧地界放久了妖气复聚
                (见 core/regionRevival),旧主会回来,那时它又是一处有首领的地界
              -->
                          <!--
                            已殁就别再摆一枚能按的「出发」:引擎那边会拒(并报一句
                            「此身已殁」),但界面先一步不给你按,才是同一件事的正面说法。
                            setup 里 startExploration 的注释写着「拒绝必须让玩家看见」,
                            而更前一步是**根本不摆出那个可点的东西**。
                          -->
                          <button
                            v-if="row.canEnter && !row.suppressed && !player.dead"
                            data-region-action
                            class="adventure-region__action btn-seal shrink-0 !px-4 !py-2 !text-title tinylens:!px-2.5 tinylens:!py-1 tinylens:!text-body"
                            @click="chooseMode(row.def)"
                          >
                            出发
                          </button>
                        </div>

                        <!--
              镇压中的产出条:整行铺开、可换行。
              速率放在这里而不是右上角,长数字(1.2 亿灵石/时 · 玄铁 12/时)才有地方舒展
            -->
                        <div
                          v-if="row.suppressed"
                          data-region-action
                          data-suppress-info
                          class="adventure-region__service adventure-region__service--suppressed"
                        >
                          <span class="text-body text-gold-ink tabular"
                            >自动产出 · {{ rateText(row.def, row.recall) }}</span
                          >
                          <!-- 守土之年:守得越久,兴衰越盛,产出随之上浮 -->
                          <span class="text-note text-ink-faint tabular"
                            >已守 {{ heldText(row.def.id) }}</span
                          >
                          <!-- 复聚有确定期限,就该有倒计时:否则玩家只会看到镇压某天突然消失 -->
                          <span
                            class="text-note tabular"
                            :class="reviveNow(row) <= 12 ? 'text-cinnabar' : 'text-ink-faint'"
                          >
                            妖气 {{ reviveText(reviveNow(row)) }}后复聚
                          </span>
                          <!-- 停取收益是次级动作:放在产出条里,不跟名字抢那一行 -->
                          <button
                            class="ml-auto inline-flex min-h-[28px] items-center px-1 text-note text-ink-faint underline underline-offset-2 active:scale-95 active:text-ink"
                            @click.stop="unsuppress(row.def.id)"
                          >
                            停取收益,改去历练
                          </button>
                        </div>

                        <!--
              已取得镇压资格、眼前正在历练的地界:转收益的入口与产出同样整行铺开,
              不去挤右上角那枚「出发」
            -->
                        <div
                          v-else-if="row.canEnter && row.qualified"
                          data-region-action
                          class="adventure-region__service adventure-region__service--qualified"
                        >
                          <span class="text-note text-ink-faint">已取得镇压资格</span>
                          <span class="text-note text-gold-ink tabular">{{
                            rateText(row.def, row.recall)
                          }}</span>
                          <button
                            class="ml-auto chip-ink min-h-[28px] !text-note active:scale-95"
                            @click.stop="suppress(row.def.id)"
                          >
                            转为镇压收益
                          </button>
                        </div>
                        <div
                          class="adventure-region__detail"
                          :class="{ 'adventure-region__detail--paired': row.canEnter }"
                        >
                          <div class="adventure-region__conditions">
                            <!--
                              宿敌在出发前就说（第 480 轮）——
                              此前只在打起来之后由 CombatPanel 标出来，玩家没法
                              「有备而来地回去找它」。只在有宿敌时出现。
                            -->
                            <p
                              v-for="n in nemesisByRegion.get(row.def.id) ?? []"
                              :key="`nem-${n.enemyName}`"
                              class="mt-1 text-body text-cinnabar"
                            >
                              宿敌「{{ n.enemyName }}」在此——已败它 {{ n.lossCount }} 次
                            </p>
                            <!--
                    这一行是三档字号里的「注」:境相宜与中点留在最淡处(它是基准线),
                    凶险名抬到 ink-soft(它才是要判的那一项),凶险 ≥4 另有朱砂。
                  -->
                            <p class="text-body text-ink-faint">
                              {{ REALMS[row.def.minRealm]?.name }}境{{
                                row.pressure.active ? "门槛" : "相宜"
                              }}
                              ·
                              <span
                                :class="row.def.danger >= 4 ? 'text-cinnabar' : 'text-ink-soft'"
                                >{{ DANGER_NAMES[row.def.danger] }}</span
                              >
                              <span
                                v-if="row.pressure.active"
                                class="pressure-mark ml-1 text-cinnabar"
                                >· {{ row.pressure.label }},仍可凭战力硬闯</span
                              >
                              <!-- 复聚要说出"该怎么办":旧主归来了,再历一程即可复靖 -->
                              <span v-if="row.revived" class="ml-1 text-cinnabar"
                                >· 旧主归来,再历一程即可复靖</span
                              >
                            </p>
                            <!--
                  敌人的「层级补偿」此前只落在数值里:玩家看到的只是一只小怪,打起来却像换了一身装备。
                  此处与战后归因同源(regionFoeOrigin)—— 出行方式与灵兽之性那一半在出行弹窗里摊开。
                -->
                            <p
                              v-if="row.foeOrigin.parts.length"
                              data-region-foe-origin
                              class="mt-0.5 t-note text-ink-faint"
                            >
                              此地之敌:{{ foeOriginPartsText(row.foeOrigin) }}
                            </p>
                            <!--
                路线内已有统一理由时,不再同时念旧链前置 —— 两套顺序可能指向不同地界,
                同屏两句会把「眼下该往哪」说成互相打架的两件事。
              -->
                            <!--
                              路锁理由要再加一条 `!row.suppressed`:镇压收益中的地界
                              必然**打赢过**才压得住,它不可能是「还没踏足」的。

                              正常流程走不到这两个条件同时成立(镇压只发生在胜利分支里),
                              但坏档/旧档能构造出来:实测一份夹具同时摆 suppressedRegions
                              与空的 unlocked,屏上就出现「已镇压 · 自动产出 376灵石/时」
                              配「需先击败青云山麓之主,方可踏足此地」—— 两句话直接打架。
                              少说一句,坏档也读得通。
                            -->
                            <p
                              v-if="!row.canEnter && !row.blockReason && !row.suppressed"
                              class="mt-1 text-body text-ink-faint"
                            >
                              需先击败{{ prevRegionName(row.def) }}之主,方可踏足此地。
                            </p>
                            <!--
              镇压资格进度:只显示「能不能镇压」时,玩家打够了场数却压不住,
              只能猜自己差在哪 —— 这里把三条判据的当前值与阈值并排摆出来,未达标项标红
            -->
                            <p
                              v-if="row.canEnter && !row.suppressed && !row.qualified"
                              class="mt-1 t-note tabular"
                            >
                              <span class="text-body text-ink-soft">镇压资格</span>
                              <span
                                class="ml-1"
                                :class="row.progress.winsOk ? 'text-jade' : 'text-ink-soft'"
                              >
                                {{ row.progress.wins }}/{{ row.progress.needWins }} 胜
                              </span>
                              <template v-if="row.progress.hasStats">
                                <span
                                  class="ml-1.5"
                                  :class="
                                    row.progress.roundsOk ? 'text-ink-faint' : 'text-cinnabar'
                                  "
                                >
                                  均 {{ row.progress.avgRounds.toFixed(1) }} 回合(需≤{{
                                    row.progress.maxAvgRounds
                                  }})
                                </span>
                                <span
                                  class="ml-1.5"
                                  :class="
                                    row.progress.damageOk ? 'text-ink-faint' : 'text-cinnabar'
                                  "
                                >
                                  均受伤 {{ formatPercent(row.progress.avgDamagePct, 0) }}(需≤{{
                                    formatPercent(row.progress.maxAvgDamagePct, 0)
                                  }})
                                </span>
                              </template>
                              <span v-else class="ml-1.5 text-ink-faint">尚无战绩</span>
                              <!--
                                三条判据都达标、却还压不住 —— 这只可能是**换了二世**:
                                regionStats 是「世界记得你」的战绩,随神魂不灭;
                                镇压资格令是经济权柄,转世清空(见 stores/player 的
                                resetForRebirth,那里的注释写着为什么不能跨世)。
                                从前这里只把三种绿字摆完就没了,玩家看到「20/20 胜 ·
                                均 2.5 回合 · 均受伤 5%」三项全过、却没有「转为镇压收益」,
                                只能猜是自己看错了 —— 数据其实都对,缺的是那一句「还得再打一场」。
                              -->
                              <span
                                v-if="row.progress.qualified"
                                data-suppress-relearn
                                class="mt-0.5 block text-cinnabar"
                                >本世尚未取得资格令 —— 再胜一场即可镇压(前世战绩仍记于此)</span
                              >
                            </p>
                            <!-- 进不去时,理由指向眼下就能去的那一段,不让玩家自己排先后 -->
                            <p v-if="row.blockReason" class="mt-1 text-body text-cinnabar">
                              {{ row.blockReason }}
                            </p>
                            <div
                              v-if="row.canEnter && (row.chips.length || row.adaptation)"
                              class="mt-2 flex flex-wrap items-center gap-1.5"
                            >
                              <span
                                v-for="chip in row.chips"
                                :key="chip.trait"
                                class="chip-ink !text-note"
                                :class="
                                  chip.level >= 3
                                    ? 'border-cinnabar/50 text-cinnabar'
                                    : 'border-ink/25 text-ink-faint'
                                "
                              >
                                {{ chip.name }}·{{ ECO_LEVEL_NAMES[chip.level] }}
                              </span>
                              <!-- 适配原因点按展开:手机没有 hover,得知道自己为什么被看好/看衰 -->
                              <!-- min-h-[28px] 是排版自检的尺子:展开按钮此前只有 15px 高,拇指点不着 -->
                              <button
                                v-if="row.adaptation"
                                class="ml-auto inline-flex min-h-[28px] items-center text-note text-ink-soft tabular active:scale-95"
                                :title="row.adaptation.reasons.join(';')"
                                :aria-expanded="adaptExpand === row.def.id"
                                @click="
                                  adaptExpand = adaptExpand === row.def.id ? null : row.def.id
                                "
                              >
                                适配
                                <span class="text-gold-ink">{{
                                  starsText(row.adaptation.stars)
                                }}</span>
                              </button>
                            </div>
                          </div>
                          <!--
                描述归末:它是这一行里唯一的散文,却排在 chips 之前 ——
                先读一段描写再看见「能不能打、打得合不合路数」,判断被夹在中间。
                移到判据与 chips 之后、适配理由展开之前,字号收到 10px 一档。
                首项行又铺了石青渐变,ink-faint 只剩贴着 AA 的余量,正文改用 ink-soft。
              -->
                          <div class="adventure-region__reading">
                            <p v-if="row.canEnter" class="mt-2 t-note text-ink-soft">
                              {{ row.def.desc }}
                            </p>
                            <div v-if="adaptExpand === row.def.id && row.adaptation" class="mt-1">
                              <p
                                v-for="(r, i) in row.adaptation.reasons"
                                :key="i"
                                class="t-note text-ink-faint"
                              >
                                · {{ r }}
                              </p>
                            </div>
                          </div>
                        </div>
                      </article>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          </section>

          <!-- 秘境是支线:主线地点与首个行动入口先落地,旁路内容退到后面。 -->
          <!--
                奇缘进度 —— 上面那句只报「有没有缘在续」这一个布尔值，而进度本身
                是存档里的一等状态（player.eventChains）。玩家走在一条缘中间时，
                看不出这是哪条、走到第几段、下回还差几段。奇缘是这一作最难得的
                叙事内容（无缘在续时它根本不出现），走了一半看不见进度，
                等于把它当成一次性随机事件。

                并入「眼下可往」这一章而不另起一章：历练页是**四章**装帧
                （briefing / regions / secret / rules），`folioChrome.spec`、
                `adventureDesk.spec` 与巡页标记都按四章钉着 —— 加第五枚章首
                会同时破三处（实测踩过）。

                挂在本章末尾，故「出发」键仍在首屏（320×568 实测 first bottom
                493.6 / dock top 514.8）。

                只列**动过**的缘：八条缘的 hint 是线索，把没碰过的摆出来
                等于提前告诉玩家「还有这八条路」，与图鉴的 ??? 纪律冲突。
              -->
          <div v-if="chainDesk.started > 0" class="adventure-chain-desk" data-adventure-chain-desk>
            <p class="adventure-chain-desk__head">
              <span class="adventure-chain-desk__eyebrow">缘在路上</span>
              <span class="adventure-chain-desk__fact tabular">{{ chainFact }}</span>
            </p>
            <!--
              「下一程」会让人以为下一趟必遇 —— 而奇缘是约每 20.8 程一次
              (见 data/constants 的乘法链:先掷出不出事,出了事才有三成走奇缘)。
              频率读 eventTier 那一份读数,与上面「途中三档」同一处,不在这里另写一个数。
            -->
            <p class="adventure-chain-desk__odds">{{ chainOddsLine }}</p>
            <ul class="adventure-chain-desk__rows">
              <li
                v-for="row in chainDesk.rows"
                :key="row.id"
                class="adventure-chain-desk__row"
                :data-adventure-chain="row.id"
                :data-chain-state="row.finished ? 'finished' : row.reachable ? 'active' : 'waiting'"
              >
                <span class="adventure-chain-desk__name font-kai">{{ row.name }}</span>
                <span class="adventure-chain-desk__seg tabular"
                  >{{ row.done }} / {{ row.total }} 段</span
                >
                <span v-if="row.finished" class="adventure-chain-desk__done">缘已了</span>
                <span v-else-if="row.reachable" class="adventure-chain-desk__next"
                  >待续第 {{ row.nextStage }} 段</span
                >
                <span v-else class="adventure-chain-desk__wait"
                  >境界未到 · 第 {{ row.nextStage }} 段</span
                >
              </li>
            </ul>
            <p v-if="chainDesk.unstarted > 0" class="adventure-chain-desk__foot">
              另有 {{ chainDesk.unstarted }} 条缘未起 —— 缘分到了自会撞见。
            </p>
            <!--
              奇缘的离线口径 —— core/offline 的注释写着「机缘/奇缘那类带代价选择的
              不做离线替选(在线可拒,离线不能替玩家拍板)」,理由充分(那些抉择
              多半不可逆,替玩家选等于替他做一个不能反悔的决定);
              但玩家侧一个字都没有。上面刚写着「待续第 2 段」,挂机一天回来看到
              进度没动,最自然的解读是「坏了」。

              这条说明必须贴着榜写,不能藏在文档里。措辞落在「替你把这一步留着」,
              不落在「离线不给」—— 离线本来就在推进修为、灵气、材料、钻研、场次与
              普通际遇,说成「离线不推进」反而说反了。
            -->
            <p class="adventure-chain-desk__offline" data-adventure-chain-offline>
              {{ offlineChainNote() }}
            </p>
          </div>

          <section
            class="adventure-register__chapter adventure-register__chapter--secret adventure-secret"
            data-adventure-chapter="secret"
            data-adventure-secret
          >
            <header class="adventure-register__head" data-folio-chapter-head>
              <span class="adventure-register__ordinal" aria-hidden="true">叁</span>
              <span class="adventure-register__identity">
                <span class="adventure-register__eyebrow">支线 · 出则散</span>
                <h2 class="adventure-register__title">秘境</h2>
              </span>
              <span class="adventure-register__state">一境一程</span>
            </header>
            <div class="adventure-register__body">
              <SecretRealmCard embedded />
            </div>
          </section>

          <!--
            历练之则:本页的规则总纲,放在列表收口之后。
            地界行里已经逐项写着「当前值 / 需≤阈值」,这里只交代一句总纲。
          -->
          <section
            class="adventure-register__chapter adventure-register__chapter--rules adventure-rules"
            data-adventure-chapter="rules"
            data-adventure-rules
          >
            <header class="adventure-register__head" data-folio-chapter-head>
              <span class="adventure-register__ordinal" aria-hidden="true">肆</span>
              <span class="adventure-register__identity">
                <span class="adventure-register__eyebrow">规则 · 守土</span>
                <h2 class="adventure-register__title">行旅之则</h2>
              </span>
              <span class="adventure-register__state">镇服 · 复聚</span>
            </header>
            <div class="adventure-register__body">
              <!-- 规则解释默认收成一行「注」—— 收的是版面,不是内容 -->
              <FolioNote name="adventure-rules" label="注 · 镇压门槛与复聚">
                <p class="adventure-rules__copy">
                  镇压门槛:胜 {{ SUPPRESS_THRESHOLDS.minWins }} 场 · 均
                  {{ SUPPRESS_THRESHOLDS.maxAvgRounds }} 回合 · 受伤 ≤{{
                    formatPercent(SUPPRESS_THRESHOLDS.maxAvgDamageTaken, 0)
                  }}。<br />
                  <!--
                    「资格永久」是句会被转世拆穿的承诺。
                    资格令确实**本世**永久(取得后随时可在历练/收益之间一键切回),
                    但转世会清空它 —— 那不是遗漏,是刻意的:旧世压下的远境若跨世,
                    新世炼气仍按旧阶位派发高阶装备/灵石,数值当场爆炸(见
                    stores/player 的 resetForRebirth 注释)。战绩(regionStats)倒是
                    随神魂不灭 —— 故新一世会看到「20/20 胜」却压不住,那句话正好解释它。
                  -->
                  资格本世永久,取得后随时可在历练与收益之间切换;转世重证(战绩仍记于彼处)。 守满
                  {{ REVIVE_AFTER_HOURS }} 小时妖气复聚。
                </p>
              </FolioNote>
            </div>
          </section>
        </article>
      </div>
    </Transition>

    <!-- 模式选择 + 战斗前预览 -->
    <BaseModal
      :open="modeTarget !== null"
      :title="modeTarget?.name ?? ''"
      @close="modeTarget = null"
    >
      <!--
        适配预览 —— **默认合着**,只留一行抬头。

        这一窗要回答的是「走哪一档」;而适配那一段答的是「此地与我这套打法合不合」,
        属于参考,不是此刻的决定。320×568 上实测:它在 405px 的卷身里占 176px(43%),
        四个档位只有一个能完整落在屏内,另三档要滚动才看得见 ——
        而「窄屏只留关键信息,详情进弹层」正是本仓的既有纪律(见 AGENTS.md)。

        境界压制不在此列:它是**这一趟的风险**,压在决定之前说得过去,故仍在外面常驻。
      -->
      <div v-if="preview" class="mb-3 rounded-[2px] bg-ink/4 px-3 py-2.5" data-adventure-preview>
        <button
          type="button"
          class="adventure-preview__toggle"
          :aria-expanded="previewOpen"
          aria-controls="adventure-preview-body"
          @click="previewOpen = !previewOpen"
        >
          <span class="adventure-preview__arrow" aria-hidden="true">{{
            previewOpen ? "▾" : "▸"
          }}</span>
          <span v-if="preview.mine && currentBuild" class="adventure-preview__summary">
            当前构筑 {{ currentBuild.displayName }}
            <span class="tabular text-gold-ink">{{ starsText(preview.mine.stars) }}</span>
          </span>
          <span v-else class="adventure-preview__summary">尚未成流派 · 各路数一视同仁</span>
        </button>
        <div v-show="previewOpen" id="adventure-preview-body" class="adventure-preview__body">
          <template v-if="preview.mine && currentBuild">
            <p
              v-for="(r, i) in preview.mine.reasons"
              :key="i"
              class="mt-0.5 text-note text-ink-faint"
            >
              {{ r }}
            </p>
          </template>
          <div class="ink-divider my-2" />
          <p class="text-note text-ink-faint">此地相性(机制契合度,并非胜率):</p>
          <p class="mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
            <span
              v-for="rec in preview.recs"
              :key="rec.style.id"
              class="text-body text-ink-soft tabular"
            >
              {{ rec.style.name }}
              <span class="text-gold-ink">{{ starsText(rec.adaptation.stars) }}</span>
            </span>
          </p>
          <p class="mt-1.5 text-note text-ink-faint tabular">
            战力 {{ formatGN(player.finalStats.power) }} · 装备成色、词条与临场随机仍定成败
          </p>
        </div>
        <!--
          境界压制**留在外面**:它说的是「这一趟你会被压着打」,
          是决定本身的一部分,不是参考。收进去等于把风险藏起来。
        -->
        <div v-if="preview.pressure.active" data-realm-pressure class="adventure-preview__pressure">
          <p class="text-body text-cinnabar tabular">{{ preview.pressure.summary }}</p>
          <p class="mt-0.5 t-note text-ink-faint">
            {{ preview.pressure.guidance }}
          </p>
        </div>
      </div>
      <p class="text-body text-ink-faint">此行欲作何打算?</p>
      <!-- 灵兽之性会改动出行时长与遇险:结算读了它,弹窗就必须摊开(见 exploration 的乘积) -->
      <p v-if="petLine" class="mt-1 text-note text-violet-ink tabular">{{ petLine }}</p>
      <!--
        四个档位各是一笔**整趟**的账。

        从前这里写着「30分 / 预计材料 ≈ 1.9 件 / 装备 约 3.2 趟一件」——
        那三个期望值算的是**一场胜战**(core/loot 读的就是 afterWin 那张掉落表),
        却摆在时长旁边、措辞用「趟」,读起来是整趟所得。实际一场寻常游历是 126 场战斗,
        整趟材料约 240 件、装备约 38 件 —— 界面上的数小了三个数量级,
        而「值不值得多花一倍时间」正是靠这几个数判断的。

        现在先报这一趟的规模(几场 / 多久一场 / 途中几次际遇),再报整趟产出,
        每场读数退到第三行当换算率。单位一律用「场」——「趟」指整趟,不再一物二名。
      -->
      <!--
        交兵间隔只报一次 —— 它只取决于历练速度词条,四个档位是同一个数。
        写进每一行就是同一件事说四遍,还把 320 上的行高压到 134px。
      -->
      <p v-if="modeRows.length" class="adventure-mode-rate tabular" data-explore-cadence>
        此行{{ tripCadenceText(modeRows[0]!) }}
      </p>
      <div class="mt-3 space-y-2">
        <button
          v-for="m in modeRows"
          :key="m.id"
          data-explore-mode
          :data-explore-mode-id="m.id"
          :data-explore-mode-battles="m.battles"
          class="adventure-mode flex w-full flex-col gap-1 rounded-sm border border-ink/20 px-4 py-3 text-left active:scale-98 active:bg-ink/5"
          @click="begin(m.id)"
        >
          <span class="adventure-mode__head">
            <span class="adventure-mode__name">{{ m.name }}</span>
            <!--
              风险词自己一格、且不折行:此前它与档名同挤在一行,390 上「安稳」被挤成
              「安 / 稳」两行,320 上更窄 —— 那一个字正是这一档最要紧的那一个。
            -->
            <span
              class="adventure-mode__risk"
              :class="m.dangerMult > 1 ? 'text-cinnabar' : 'text-ink-faint'"
              >{{ m.risk }}</span
            >
            <span class="adventure-mode__duration tabular">{{ m.durationText }}</span>
          </span>
          <!-- 规模:这一趟到底有多长、打几场。逐句成格,极窄档折在「·」处而不是数字中间 -->
          <span class="adventure-mode__scale tabular">
            <span v-for="(part, i) in tripScaleParts(m)" :key="i">{{ part }}</span>
          </span>
          <!-- 整趟产出:与上面那条规模同源,乘出来的 -->
          <span class="adventure-mode__haul tabular">
            <span v-for="(part, i) in tripHaulParts(m)" :key="i">{{ part }}</span>
          </span>
          <!--
            行囊装不下那一截 —— 整趟 814 件而包只有 120 格。
            不报这一句,「整趟约 814 件」就是半句话:玩家会以为包里真会多出 814 件,
            实际绝大多数当场折成器灵尘(见 core/loot 的 EQUIP_INTAKE)。
          -->
          <span v-if="bagOverflowText(m)" class="adventure-mode__overflow">
            {{ bagOverflowText(m) }}
          </span>
          <!--
            收益与敌势仍并排摆出来:四档里敌人差了 2.6 倍,玩家却只看得到钱。
            两个数摆在一起,「要不要涉险」才是个可算的账。
          -->
          <span class="adventure-mode__odds tabular">
            <!--
              **收益报的是实发数**,不是档位自己的数。
              妖潮日(收益 ×1.2)那份一直在到账,而这一格从前只写档位倍率 ——
              危险那一半摊了区域事件、收益那一半没摊,一个诚实一个不诚实。
              来源(「妖潮 ×1.2」)紧跟在下一句里,与敌势那边的摊法对称。
            -->
            <span :class="m.rewardTotal > 1 ? 'text-qing' : ''" :data-reward-total="m.rewardTotal"
              >收益 ×{{ m.rewardTotal }}</span
            >
            <span aria-hidden="true"> · </span>敌势
            <span :class="m.dangerTotal > 1 ? 'text-cinnabar' : ''">×{{ m.dangerTotal }}</span>
            <!--
              「这一档我打不打得过」—— 上面那三个产出数的**前提**。

              第 155 轮实测:新号在青云山麓选「深入探寻」,单场胜率 **0%**,
              而这张卡上写着「整趟约 装备 107 件」。玩家按下去几十秒后收到
              「你身负重伤…此行胜 0 场」—— 卡上一句提示都没有。
              先答「拿得到吗」,再答「能拿多少」;两者是同一个决定的两半。

              **并进这一行、不另起一行**:390×844 上卷身 616px,四档必须全部
              落在里面(排版门的 `[390-modes] 四个档位没有全部落在卷身内` 专管这件事)。
            -->
            <template v-if="m.viabilityText">
              <span aria-hidden="true"> · </span>
              <span
                class="adventure-mode__viability"
                :class="{ 'is-hopeless': m.viabilityHopeless }"
                data-explore-mode-viability
                >{{ m.viabilityText }}</span
              >
            </template>
          </span>
          <!--
            敌势 ×2.1 是个**笼统的乘数**:玩家不知道它从哪来、哪几项是自己能改的。
            选地卡上那行「此地之敌:层级补偿 ×1.25 · 地界凶险 ×1.05」的注释写着
            「出行方式与灵兽之性那一半在出行弹窗里摊开」—— 而弹窗此前只报了个总数。

            这里把与**这一次选择**有关的部分摊开:档位、灵兽之性、区域事件。
            层级补偿不在这里(它由地界层级定,选地卡已经报过,同一件事不说两遍)。
          -->
          <!--
            来源（灵兽之性 / 区域事件）**并进上一行**，不再另起一行。

            第 392 轮押上一场区域事件后，这里每档多出一项「仙兽成群 ×1.15」共 8 个字，
            四档各折一行 —— 390×844 的卷身只有 616px，
            排版门「四个档位没有全部落在卷身内」当场红。
            摊开来源是对的，代价不能是挤掉第四档：**决定要看全四档才做得出**。

            故这一格只留 `foeParts` 里**档位之外、且不是区域事件**的那几项
            （如今只剩灵兽之性）。区域事件的倍率已经在选地卡那一行
            「此地之敌：… · 区域事件 ×1.15」里摊过，同一件事不在两处各说一遍；
            而它在**收益格**上的作用（`rewardTotal`）是本轮新露的，那才是玩家要的账。
          -->
          <span v-if="otherFoeParts(m).length" class="adventure-mode__foe">
            {{ otherFoeParts(m).join(" · ") }}
          </span>
        </button>
      </div>
      <!-- 上面按普通战算:首领战装备 ×2.5、法宝 ×6,且战败会当场结束整趟 -->
      <p class="mt-2 t-note text-ink-faint">
        以上按普通战计;首领战的装备与法宝产出另计,高于此数。途中战败会当场结束这一趟。
      </p>
    </BaseModal>
  </div>
</template>

<script setup lang="ts">
import "@/styles/pages/adventure.css";
import { computed, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import type { CombatantSnap, ExploreMode, RegionDef, RegionRecall, WorldId } from "@/types";
import { useAdventureStore } from "@/stores/adventure";
import { useGameStore } from "@/stores/game";
import { useInventoryStore } from "@/stores/inventory";
import {
  expectedEquipmentBattlesPerPiece,
  expectedMaterialsPerBattle,
  expectedPillBattlesPerPiece,
} from "@/core/loot";
import { exploreTripPlan } from "@/core/explorationPlan";
import { NEMESIS_THRESHOLD } from "@/core/worldMemory";
import { tripViability, tripViabilityText } from "@/core/tripViability";
import { buildPlayerSnap } from "@/core/playerSnap";
import { makeEnemySnap } from "@/core/combat";
import { placeContent } from "@/core/mortalWorldService";
import { enemyDef } from "@/data/enemies";
import {
  bagOverflowText,
  exploreModeRow,
  tripCadenceText,
  tripHaulParts,
  tripScaleParts,
} from "@/ui/exploreModeText";
import { currentWorldBias } from "@/core/mortalWorldService";
import { usePlayerStore } from "@/stores/player";
import InkScene from "@/components/common/InkScene.vue";
import { useSettingsStore } from "@/stores/settings";
import { petDef } from "@/data/pets";
import { personalityEffects } from "@/core/petPersonality";
import { useUiStore } from "@/stores/ui";
import { REGIONS, regionDef, DANGER_NAMES } from "@/data/regions";
import { sceneTerrainOfRegion } from "@/ui/sceneTerrain";
import { worldOf, type WorldDef } from "@/data/realms";
import FolioPageHeader from "@/components/common/FolioPageHeader.vue";
import AdventureCompass from "@/components/adventure/AdventureCompass.vue";
import SecretRealmCard from "@/components/adventure/SecretRealmCard.vue";
import MortalWorldRibbon from "@/components/world/MortalWorldRibbon.vue";
import { todayMansion, favoredWorld, todayMansionLine, mansionLuckText } from "@/core/astronomy";
import { worldDef } from "@/data/realms";
import {
  canEnterRegion,
  entryBlockReason,
  ensureMortalWorld,
  mortalStageStatuses,
  visibleRegionRows,
  worldView,
} from "@/core/mortalWorldService";
import { activeLifeTrial, lifeTrialEnemyTierBonus } from "@/core/lifeTrialService";
import { biasEffectOf } from "@/core/mortalBias";
import { regionEventDef } from "@/core/regionEvent";
import { isRetreating } from "@/core/earlyGameService";
import { REALMS, WORLDS } from "@/data/realms";
import { BAG_CAPACITY, EXPLORE_MODES, EXPLORE_TRIP_MIN_BATTLES } from "@/data/constants";
import {
  exploreEventChance,
  explorationFoeDanger,
  explorationRules,
  regionFoeOrigin,
  regionRealmPressure,
  startExploration,
} from "@/core/exploration";
import { EVENT_TIERS, tierOddsText } from "@/core/eventTier";
import { pendingChainStages } from "@/core/eventEngine";
import { CHAINS } from "@/data/chains";
import { chainLedger } from "@/ui/chainLedger";
import { offlineChainNote } from "@/ui/offlineChainNote";
import { foeOriginPartsText } from "@/core/battleAnalysis";
import { SUPPRESS_THRESHOLDS, suppressRateLine, suppressionProgress } from "@/core/suppress";
import {
  REVIVE_AFTER_HOURS,
  hoursUntilRevive,
  regionRecallFor,
  regionTouchedAt,
  prosperityName,
} from "@/core/worldMemory";
import { detectBuild } from "@/core/buildDetect";
import {
  detectionAdaptation,
  ecologyChips,
  ECO_LEVEL_NAMES,
  recommendForRegion,
  regionEcology,
  starsText,
} from "@/core/buildAdvisor";
import { formatGN, formatPercent } from "@/utils/format";
import GameIcon from "@/components/common/GameIcon.vue";
import FolioNote from "@/components/common/FolioNote.vue";
import BaseModal from "@/components/common/BaseModal.vue";
import CombatPanel from "@/components/adventure/CombatPanel.vue";
import { useNow } from "@/composables/useNow";
import { SECS_PER_DAY, SECS_PER_HOUR, SECS_PER_MINUTE } from "@/data/constants";

const adventure = useAdventureStore();
const game = useGameStore();
const route = useRoute();
const router = useRouter();
const player = usePlayerStore();
/**
 * 卷首底与战局底共用这一处「眼下在哪」:优先正在打的那一处,否则本世第一段。
 *
 * 为什么不是「当前选中的地界」:历练页的默认视口是**列表**(还没选),而这一页
 * 玩家停留时看得最多的就是列表。用「本世第一段」当默认,与地界志、行旅图同一口径。
 */
const activeRegionId = computed(() => {
  const active = adventure.currentRegion?.id;
  if (active) return active;
  return worldOverview.value?.places[0]?.regionId ?? null;
});
const activeRegionDef = computed(() => {
  const id = activeRegionId.value;
  return id ? regionDef(id) : undefined;
});
/**
 * 卷首那片天的取景 —— 按**这一处地界自己是什么**(`sceneTerrainOfRegion`),
 * 而不是只按它的图标。
 *
 * 图标是通用符号,一个图标要服务好几处地界,于是「昆仑雪岭」(万古冰封的圣山)与
 * 「青云山麓」此前走成了同一片山 —— 而前者明明是雪原。
 * 取景表见 `ui/sceneTerrain` 的 `REGION_TERRAIN_OVERRIDE`。
 */
const sceneTerrain = computed(() =>
  sceneTerrainOfRegion({
    regionId: activeRegionId.value,
    icon: activeRegionDef.value?.icon,
    worldId: player.world.id,
  }),
);
const inventory = useInventoryStore();
const settings = useSettingsStore();

/** 灵兽之性对出行的修正:慢稳更久、好战更险 —— 出行弹窗是最后一个算账点,选前要看得见 */
const petLine = computed(() => {
  if (!player.petId) return "";
  const pet = petDef(player.petId);
  if (!pet) return "";
  const e = personalityEffects(player.petId);
  const f = (x: number): string => Number(x.toFixed(2)).toString();
  const parts: string[] = [];
  if (e.exploreDurMult !== 1) parts.push(`时长 ×${f(e.exploreDurMult)}`);
  if (e.dangerMult !== 1) parts.push(`遇险 ×${f(e.dangerMult)}`);
  return `${pet.name}:${parts.join(" · ") || "性格不扰动此行"}`;
});
const ui = useUiStore();
const now = useNow();
/** 兴衰档位每秒随 `now` 重算的同一把读数（与 heldText/复聚倒计时同源） */
const reviveNowTick = computed(() => now.value);

const modeTarget = ref<RegionDef | null>(null);
/**
 * 出行窗里那段适配预览是否展开 —— 默认合着。
 * 它答的是「此地合不合我这套打法」(参考),而这一窗要回答的是「走哪一档」(决定);
 * 320 上它曾占卷身 43%,把四个档位挤到只剩一个在屏内。
 */
const previewOpen = ref(false);

/** 上一程的结账回执(收兵时写,纯读)—— 与提示条同一份文案,只是留得住 */
const lastTrip = computed(() => adventure.lastTrip);

/**
 * 「上一程」是什么时候的事。
 *
 * 用相对时间而不是日期:这一栏就挂在「今日行旅」上面,玩家关心的是「刚才那一趟」
 * 还是「昨天那一趟」。与归来回执的措辞同族(见 core/offline 的时长口径)。
 */
const lastTripWhen = computed(() => {
  const t = lastTrip.value;
  if (!t) return "";
  const sec = Math.max(0, Math.floor((now.value - t.at) / 1000));
  if (sec < 60) return "方才";
  if (sec < SECS_PER_HOUR) return `${Math.floor(sec / SECS_PER_MINUTE)} 分前`;
  if (sec < SECS_PER_DAY) return `${Math.floor(sec / SECS_PER_HOUR)} 时前`;
  return `${Math.floor(sec / SECS_PER_DAY)} 日前`;
});

/**
 * 有没有缘在续 —— 三档的稀度**此刻**是多少,取决于这个。
 *
 * 引擎的掷法是先掷奇缘(闸门 0.3,且必须真有该走的下一程)、再掷机缘、
 * 剩下才是际遇;故「际遇约每 6 程」只在无缘在续时成立(有缘在续时约每 9 程,
 * 那三成去了奇缘)。档位胶囊按当前状态显示,而不是报一组永远同时成立的数。
 */
const chainPending = computed(() => pendingChainStages(player.major).length > 0);

/**
 * 奇缘榜 —— 上面那句 `chainPending` 只用了「有没有缘在续」一比特。
 *
 * 引擎的 `pendingChainStages` 已经给出「此刻该走的那几程」(链未结 + 境界够),
 * 这一层把它与完整进度表摆在一起:`reachable` 由那份 pending 集合决定,
 * 故「在续」的口径与引擎同一处,不另判境界。
 */
/**
 * 奇缘多久来一次 —— 读 `eventTier` 与「途中三档」同一份读数。
 *
 * 这一句是为了防「待续第 N 段」被读成「下一趟就遇」:奇缘是约每 20.8 程一次。
 */
const chainOddsLine = computed(() => `缘分不是每趟都有:奇缘 ${tierOddsText("qiyuan", true)}。`);

/** 「缘在路上」那一章的事实位:起了几条、其中几条还在续 */
const chainFact = computed(() => {
  const d = chainDesk.value;
  if (d.active > 0) return `${d.active} 条在续`;
  if (d.started > 0) return `${d.started} 条皆了`;
  return "";
});

const chainDesk = computed(() => {
  const reachable = new Set(pendingChainStages(player.major).map((row) => row.chainId));
  return chainLedger(CHAINS, player.eventChains, { reachable });
});

/** 本世所钟:只在一个渠道上 +15%,与世界页/战报/归来卷轴同一个标签源 */
const biasLabel = computed(() => biasEffectOf(adventure.mortalWorld?.bias)?.label ?? "");

/**
 * 本世逆旅契 —— 它改的是这一页上每一场战斗的规则，故在生效现场报一声。
 *
 * 读 `activeLifeTrial()`（与立契弹窗、转世那一屏同一份来源）。
 * 没立契时是 null，模板整行不出。
 */
const activeTrial = computed(() => activeLifeTrial());

/** 顶部行旅条:世界名、路线进度与眼下去处都从世界页同一份视图来 */
/**
 * 契约作用在哪个范围 —— 决定正文后半句怎么写（第 470 轮）。
 *
 * 只看数据，不看契约名字：有战斗规则就说「每一场」，只压路线就说「这几段路」。
 * 两者都没有的情形不该出现（那等于签了一份什么都不做的契），故退到一句中性的说法。
 */
function trialScopeText(def: { rules?: object; routeStages?: number }): string {
  const hasRules = Object.keys(def.rules ?? {}).length > 0;
  if (hasRules) return "本世每一场历练都按此算。";
  if (def.routeStages !== undefined) return "本世只走这几段路。";
  return "本世按此行事。";
}

const worldOverview = computed(() => {
  const w = adventure.mortalWorld;
  /*
   * 首领名要**解析**，不能原样返回 id（第 463 轮）。
   *
   * 这里原先是 `worldView(w, (id) => id)` —— 恒等函数。当时 `MortalWorldRibbon`
   * 只读 `place.name` 与位置，`bossName` 没有任何地方消费，故那个恒等函数
   * 一直是「无影响」的。但它是一颗定时炸弹：哪天有人在行旅条里加一句
   * 「此去守关者：{{ place.bossName }}」，历练页会直接印出 `e_bwking`。
   *
   * 而世界页（MortalWorldView）从头就是 `enemyDef(id)?.name ?? id` ——
   * 同一个函数，两处传法不同，正是「两本账」的起点。
   */
  return w ? worldView(w, (id) => enemyDef(id)?.name ?? id) : null;
});
const worldStatuses = computed(() => {
  const view = worldOverview.value;
  if (!view) return [];
  return mortalStageStatuses(
    view.places.map((place) => place.nodeId),
    adventure.mortalCleared,
  );
});
/** 行旅条说「眼下可往」的那一处 —— 历练列表必须能在同一屏里找到同一段路 */
const currentRouteRegionId = computed(() => {
  const index = worldStatuses.value.findIndex((status) => status.state === "current");
  return index < 0 ? null : (worldOverview.value?.places[index]?.regionId ?? null);
});

/** 今日星象:值日之宿所利界域,由此知今日该往哪一片地界走 */
const todayMansionDef = computed(() => todayMansion(game.totalPlaySec));
const todayMansionName = computed(() => todayMansionDef.value.fullName);
const mansionLine = computed(() => todayMansionLine(game.totalPlaySec));
const favoredWorldId = computed<WorldId>(() => favoredWorld(todayMansionDef.value));
const favoredWorldName = computed(() => worldDef(favoredWorldId.value).name);
/** 区域适配原因点按展开(移动端无 hover) */
const adaptExpand = ref<string | null>(null);

/**
 * 从本世之界页带回来的地界 —— 直接打开出行方式弹窗。
 *
 * 模式选择连着适配预览与流派推荐,只此一处实现;
 * 世界页只负责把「去哪」交回来
 */
onMounted(() => {
  // 本世之界不能只活在观象页:历练是它真正执行的地方,首次进来就凝成。
  if (!adventure.mortalWorld) ensureMortalWorld();
  /*
   * 界域志星象册的「去 X 历练 →」带着 `world=<所利界域>` 来:
   * 该界有眼下能出发的地界就直接弹出行模式窗(少一步找);
   * 一处都还没行到(低/中境看不到该界)时明说一声,不让人对着一张
   * 「去混沌海历练」的按钮落页后满屏找不到混沌海。
   */
  const world = route.query.world;
  if (typeof world === "string") {
    const hit = REGIONS.find(
      (r) =>
        worldOf(r.minRealm).id === world &&
        canEnterRegion(r.id) &&
        !player.suppressedRegions.includes(r.id),
    );
    if (hit) chooseMode(hit);
    else if (WORLDS.some((w) => w.id === world)) {
      ui.toast(`今日所利 ${worldDef(world as WorldId).name} 尚未行至,先去别处历练`, "info");
    }
  }
  const go = route.query.go;
  if (typeof go !== "string") return;
  const r = regionDef(go);
  if (r) modeTarget.value = r;
  router.replace({ path: "/adventure" });
});

const MODE_LIST: { id: ExploreMode; risk: string }[] = [
  { id: "normal", risk: "安稳" },
  { id: "deep", risk: "小险" },
  { id: "risky", risk: "大凶" },
  { id: "prolonged", risk: "极险" },
];

const currentBuild = computed(() => detectBuild(player.finalStats.mods));

/**
 * 尚未雪耻的宿敌，按地界分组（第 480 轮）。
 *
 * 宿敌系统本身早已完整（`worldMemory` 记败北、`markAvenged` 记雪耻、
 * 命题按雪耻数判「本世雪耻一名宿敌」），而它出现在界面的两处
 * ——`CombatPanel`（打起来之后）与 `LegacyView`（历世履历）——都在事后。
 *
 * 而玩家**选去哪一处**的那一页一个字都没有。于是「黑风林里那条狼咬死过我三次」
 * 只能靠偶遇想起来，出发前看不到「那处还在等我」。
 *
 * 口径与 `isNemesis` 一致：`avengedAt === undefined` 且 `lossCount` 够。
 * 雪耻过的不再算 —— 那已经不是「还在等你」了。
 */
const nemesisByRegion = computed(() => {
  const out = new Map<string, { enemyName: string; lossCount: number }[]>();
  for (const n of player.nemeses) {
    if (n.avengedAt !== undefined) continue;
    if (n.lossCount < NEMESIS_THRESHOLD) continue;
    const list = out.get(n.regionId) ?? [];
    list.push({ enemyName: n.enemyName, lossCount: n.lossCount });
    out.set(n.regionId, list);
  }
  return out;
});

const regionRows = computed(() =>
  REGIONS.map((r) => {
    const eco = regionEcology(r);
    const suppressed = player.suppressedRegions.includes(r.id);
    /*
     * 读一次 now.value：`regionRecallFor` 的兴衰由「守了多久 / 闲置多久」推出，
     * 默认参数是 Date.now() —— 不读响应式 now 时 computed 会一直缓存旧的档位，
     * 界面速率停在旧值而结算已按新档走。
     */
    void reviveNowTick.value;
    const recall = regionRecallFor(r.id, player, reviveNowTick.value);
    // 妖气复聚是落盘的世界状态(见 core/regionRevival),不是"镇压到点"的临时读数
    const revived = adventure.revived.includes(r.id);
    return {
      id: r.id,
      def: r,
      // 旧链:这处地界是否**已被发现** —— 决定列表可见性、锁图标与简介
      unlocked: adventure.unlocked.includes(r.id),
      // 统一准入谓词:此刻**能否进去** —— 决定出发按钮。
      // 两者必须分开:visibleRows 按「已发现」截断列表,
      // 若拿准入当可见性,路线上未轮到的地界会把后面能进的一并藏掉
      canEnter: canEnterRegion(r.id),
      blockReason: entryBlockReason(r.id),
      isRouteCurrent: currentRouteRegionId.value === r.id,
      cleared: adventure.cleared.includes(r.id),
      suppressed,
      revived,
      /** 是否取得过镇压资格(取得即永久,此后可自由在历练/收益之间切换) */
      qualified: player.suppressQualified.includes(r.id),
      recall,
      /** 镇压资格进度(三条判据的当前值/阈值) */
      progress: suppressionProgress(player.regionStats[r.id]),
      pressure: regionRealmPressure(r),
      /** 此地之敌的加成来源(层级补偿 × 地界凶险;出行方式那一档另算) */
      foeOrigin: regionFoeOrigin(r),
      // 第一层信息:只保留最强的两个生态标签
      chips: ecologyChips(eco).slice(0, 2),
      adaptation: currentBuild.value ? detectionAdaptation(currentBuild.value, eco) : null,
    };
  }),
);

/** 出发预览:当前构筑适配 + 推荐方向 */
const preview = computed(() => {
  if (!modeTarget.value) return null;
  const eco = regionEcology(modeTarget.value);
  const mine = currentBuild.value ? detectionAdaptation(currentBuild.value, eco) : null;
  const recs = recommendForRegion(modeTarget.value).slice(0, 2);
  return { mine, recs, pressure: regionRealmPressure(modeTarget.value) };
});

/**
 * 只展示到「第一个既未发现、也进不去」为止再多一个,保持神秘感;
 * 路线当前段与首个可行动段是钉子,不能落在线外。
 */
const visibleRows = computed(() => {
  const pinned = [currentRouteRegionId.value, regionRows.value.find((r) => r.canEnter)?.id].filter(
    (id): id is string => id !== null && id !== undefined,
  );
  return visibleRegionRows(regionRows.value, pinned);
});

/** 首个真正能出发的地界:镇守中的旧地不算眼前可往。 */
const nextActionableId = computed(
  () => visibleRows.value.find((row) => row.canEnter && !row.suppressed)?.id ?? null,
);
/**
 * 「此刻真能出发几处」。
 *
 * 死亡状态也在这里收口:`canEnter` 判的是**路通不通**,而这一格报的是
 * 「眼下点得动几处」。已殁时按钮一枚都不摆,这个数就该是 0 ——
 * 否则章首说「2 处可出发」、屏上一枚出发键都没有,又是同一屏两本账。
 * (第贰章那份读数也走这个计数,见「眼下可往」章首。)
 */
const actionableCount = computed(
  () => visibleRows.value.filter((row) => row.canEnter && !row.suppressed && !player.dead).length,
);

type RegionRow = (typeof regionRows.value)[number];
type AtlasState = "current" | "next" | "suppressed" | "cleared" | "open" | "locked";

/** 行旅图只把现有状态翻译成沿线记号，不另判准入或镇压。 */
function atlasStateOf(row: RegionRow): AtlasState {
  if (row.isRouteCurrent) return "current";
  if (row.id === nextActionableId.value) return "next";
  if (row.suppressed) return "suppressed";
  if (row.cleared) return "cleared";
  if (row.canEnter) return "open";
  return "locked";
}

/** 按界域分组展示:人间界/仙界/神界/混沌海的历练地界各自成段,便于在高界导航 */
const groupedRows = computed(() => {
  const groups: { world: WorldDef; rows: typeof regionRows.value }[] = [];
  for (const row of visibleRows.value) {
    const world = worldOf(row.def.minRealm);
    const hit = groups.find((g) => g.world.id === world.id);
    if (hit) hit.rows.push(row);
    else groups.push({ world, rows: [row] });
  }
  // 眼下去处优先:即便旧链在高境界早已开出一长串地界,当前路线也不该埋在下面。
  groups.sort(
    (a, b) =>
      Number(b.rows.some((row) => row.isRouteCurrent)) -
        Number(a.rows.some((row) => row.isRouteCurrent)) ||
      Number(b.rows.some((row) => row.id === nextActionableId.value)) -
        Number(a.rows.some((row) => row.id === nextActionableId.value)),
  );
  for (const group of groups) {
    group.rows.sort(
      (a, b) =>
        Number(b.isRouteCurrent) - Number(a.isRouteCurrent) ||
        Number(b.id === nextActionableId.value) - Number(a.id === nextActionableId.value),
    );
  }
  return groups;
});

function chooseMode(region: RegionDef): void {
  /*
   * 闭关期间不许外出历练 —— 这条早该在这里说。
   *
   * 此前只由 startExploration 兜底:玩家点了「出发」,模式窗照开,三选一之后才被告知
   * 「你正在闭关静修」——话是对的,但让人先白走一步。同一句拒绝,越早说越好。
   */
  if (isRetreating()) {
    ui.toast("你正在闭关静修,心无旁骛,暂勿外出历练", "warn");
    return;
  }
  // 换一处地界就回到合着:上一处的展开态不该继承到下一处(与「藏珍换方向不继承」同一条)
  previewOpen.value = false;
  modeTarget.value = region;
}

function begin(mode: ExploreMode): void {
  if (!modeTarget.value) return;
  if (startExploration(modeTarget.value.id, mode)) {
    modeTarget.value = null;
  }
}

function prevRegionName(r: RegionDef): string {
  return r.requireCleared ? (regionDef(r.requireCleared)?.name ?? "") : "";
}

/** 停取收益,恢复主动历练(资格保留,随时可一键切回) */
function unsuppress(regionId: string): void {
  player.unsuppressRegion(regionId);
  const r = regionDef(regionId);
  ui.toast(`${r?.name ?? "此地"}已停取镇压收益,重新成为历练之地`, "info");
}

/** 已取得镇压资格者:一键切回收益态 —— 镇压过就是镇压过,不必再打满二十场 */
function suppress(regionId: string): void {
  player.suppressRegion(regionId);
  const r = regionDef(regionId);
  ui.toast(`你重掌${r?.name ?? "此地"}——镇压依旧,收益自取`, "success");
}

/**
 * 镇压区域每小时产出(灵石 + 该地界物产)。
 *
 * 速率取自 suppress.ts 的唯一实现(从前这里手抄 150 并注释「= stoneMultiplier」,
 * 常量一改界面就开始撒谎),并乘上当前兴衰系数 —— 显示的数与真正入账的数同源。
 */
/** 产出行文案收进 core/suppress 的单源实现 —— 与「镇压达成」回执共用一份数字 */
function rateText(r: RegionDef, recall: RegionRecall): string {
  return suppressRateLine(r.id, recall.prosperity);
}

/** 复聚倒计时文案:一天以上说日,一天以内说时 */
function reviveText(hours: number): string {
  if (hours >= 24) return `${Math.floor(hours / 24)} 日`;
  return `${Math.max(0, Math.floor(hours))} 时`;
}

/**
 * 复聚剩余小时:整个区域表里唯一随时间变的一列。
 * 刻意从 regionRows 这个大 computed 里拆出来 —— regionRows 内部跑了每行的
 * detectionAdaptation / detectBuild / suppressionProgress,这些只依赖「构筑×区域」,
 * 不应被每秒一跳的 now 拖着整表重算。这里就地读 now(与 heldText 同依赖),
 * 只让复聚这一格跟秒走。
 */
function reviveNow(row: { suppressed: boolean; def: { id: string } }): number {
  if (!row.suppressed) return 0;
  const id = row.def.id;
  // 与 settleRegionRevivals 同一个起点:最后一次战斗 / 通关 / 镇压取最晚
  const touched = regionTouchedAt(
    player.regionStats[id]?.lastUpdateAt,
    player.suppressedSince[id],
    adventure.clearedAt[id],
  );
  return hoursUntilRevive(player.suppressedSince[id], now.value, touched);
}

/** 已守时长(自镇压起算)—— 守得越久,兴衰越盛 */
function heldText(regionId: string): string {
  const since = player.suppressedSince[regionId];
  if (since === undefined) return "—";
  const hours = Math.max(0, Math.floor((now.value - since) / 3_600_000));
  return hours < 24 ? `${hours} 时` : `${Math.floor(hours / 24)} 日`;
}

/**
 * 出行模式窗的四笔**整趟**账。
 *
 * 每个档位先算规模账(多久、几场、途中几次际遇,见 core/explorationPlan),
 * 再把每场的掉落期望乘上场次 —— 于是「整趟约 N 件」与结算同源。
 * 每场读数仍留在第三行:它是换算率,也是玩家核对的口径,但不该冒充整趟。
 *
 * 场次读的是**当前这个地界**的际遇概率(带今日星象之利):值日之宿所利之地
 * 际遇更多、交手随之更少,这是玩家在这里就能看见的差别。
 */
/**
 * 这一档的敌势由哪几项乘起来 —— 与 `explorationFoeDanger` 同一批输入、同一份乘法。
 *
 * 只列**与这一次选择有关**的三项(档位倍率 / 灵兽之性 / 区域事件):
 * 层级补偿由地界层级定、地界凶险由地界定,选地卡上已经报过一遍,
 * 同一件事不在两处各说一次。
 *
 * 复刻一份乘法是不该做的事(两本账迟早对不上),故这里只做「取哪几项」的挑选,
 * 倍数直接从同一批数据源读:`EXPLORE_MODES[].dangerMult`、`personalityEffects`、
 * `regionEventDef`。
 */
function foeLineFor(
  mode: ExploreMode,
  region: RegionDef | null,
): { total: number; parts: string[] } {
  const modeMult = EXPLORE_MODES[mode].dangerMult;
  if (!region) return { total: modeMult, parts: [] };
  const ev = player.currentRegionEvent(region.id);
  const evDef = ev ? regionEventDef(ev.eventId, player.major) : undefined;
  const petName = player.petId ? petDef(player.petId)?.name : undefined;
  const petMult = personalityEffects(player.petId).dangerMult;
  const evMult = evDef?.dangerMult ?? 1;
  /*
   * 只摊**档位之外**的那几项。档位倍率自己就在上一行「敌势 ×N」里,
   * 再在下面写一遍「涉险求机 ×2.1」等于同一件事说两遍。
   */
  const parts = [
    { label: petName ? `${petName}之性` : "灵兽之性", ratio: petMult },
    { label: evDef?.name ?? "", ratio: evMult },
  ]
    .filter((p) => p.label && p.ratio !== 1)
    .map((p) => `${p.label} ×${Number(p.ratio.toFixed(2))}`);
  return { total: Number((modeMult * petMult * evMult).toFixed(2)), parts };
}

/**
 * `foeParts` 里可以印在模式行上的那几项 —— 去掉区域事件。
 *
 * 区域事件的倍率与它的名字已经在**选地卡**上摊过一遍（「此地之敌：… · 区域事件 ×1.15」）。
 * 而在模式窗里，它是让「四个档位没有全部落在卷身内」的那 8 个字 ×4 行 ——
 * 390×844 的卷身只有 616px。**同一件事不在两处各说一遍**，而这一处的代价是挤掉第四档。
 *
 * 留在这一格的只剩灵兽之性（每档不同、且玩家此刻能换）。
 */
function otherFoeParts(m: { foeParts: string[]; foeEventPart: string | null }): string[] {
  return m.foeEventPart ? m.foeParts.filter((p) => p !== m.foeEventPart) : m.foeParts;
}

/**
 * 这一档的**收益**由哪几项乘起来 —— 与敌势那条完全对称。
 *
 * ## 缺口(第 392 轮)
 *
 * 敌势那一行早就把区域事件摊出来了(`foeLineFor` 读 `evDef.dangerMult`),
 * 而收益那一行**只报档位自己的 `rewardMult`**。于是妖潮日(收益 ×1.2)打开出行窗:
 *
 * ```text
 * 界面报   收益 ×1   · 敌势 ×1.15
 * 实际     收益 ×1.20 · 敌势 ×1.15
 * ```
 *
 * 危险那一半说了,收益那一半没说。玩家读到「×1」会以为这一天没有额外好处,
 * 而那 20% 一直在到账 —— 它与「敌势乘了而收益没乘」是同一屏上的两件事,
 * 一个诚实一个不诚实,比两边都不说更糟。
 *
 * ## 口径与敌势那条相同
 *
 * 只摊**档位之外**的项:灵兽之性与区域事件。档位自己的倍率就在上一格。
 * 灵兽性格目前不改收益(只有 `dangerMult` / `dropLuck` / `exploreDurMult`,
 * 后两者走各自的路),故这里实际只会出区域事件一项 —— 但**按数据算**
 * 而不是按"我知道只有一项"硬写:哪天灵兽加了收益词条,这里自己会跟上。
 */
function rewardLineFor(mode: ExploreMode, region: RegionDef | null): { total: number } {
  const modeMult = EXPLORE_MODES[mode].rewardMult;
  if (!region) return { total: modeMult };
  const ev = player.currentRegionEvent(region.id);
  const evDef = ev ? regionEventDef(ev.eventId, player.major) : undefined;
  const evMult = evDef?.rewardMult ?? 1;
  /*
   * 灵兽之性对收益的影响**只经 `dropLuck`**,那条走的是掉落品质/机率窗口,
   * 不是 `rewardMult` 这条倍率 —— 与 `core/loot` 的 `dropEntriesFor` 一致
   * (它只吃 `rewardMult`,`luck` 单独传)。故这里不乘灵兽。
   */
  return { total: Number((modeMult * evMult).toFixed(2)) };
}

/**
 * 「这一档会撞见哪些敌人」的快照 —— 与 `runBattle` 同一个取法。
 *
 * `runBattle` 里那一句是:
 *
 * ```ts
 * const content = placeContent(region.id);
 * const eDefId = bossDue ? content.boss : rng.pick([...content.enemies]);
 * const eSnap = makeEnemySnap(eDef, region.tier, dangerFactor, foeOrigin);
 * ```
 *
 * 这里照抄前三步(敌源、层级、危险因子),只是**不打乱地全取一遍**:
 * 出行窗要回答的是「这一档的敌人整体有多强」,不是「下一次会撞见谁」。
 * 首领按 `winsUntilRegionBoss` 的口径单独补一枚 —— 打满一趟必然撞上它。
 *
 * 不复刻任何数值:层级、人形与危险因子全部交给 `makeEnemySnap` 与
 * `explorationFoeDanger`（后者就是 `runBattle` 用的那一个）。
 */
function tripFoeSnaps(
  region: RegionDef,
  mode: ExploreMode,
  playerSnap: ReturnType<typeof buildPlayerSnap>,
): { foes: CombatantSnap[]; boss: CombatantSnap | null } {
  const content = placeContent(region.id);
  const { total: dangerFactor, origin: foeOrigin } = explorationFoeDanger({
    tier: region.tier,
    targetMinRealm: region.minRealm,
    playerMajor: player.major,
    mode,
    regionDanger: region.danger,
    petId: player.petId,
    eventId: player.currentRegionEvent(region.id)?.eventId ?? null,
  });
  void playerSnap;
  /*
   * 首领**不进小怪池** —— 它每 10 胜才出一次，强度也不是一个量级。
   * 混进池子里轮着取，量出来的胜率既不像小怪也不像首领（实测新号 75%，
   * 而小怪 98~100%、首领 0%）。
   */
  const foes = [...new Set(content.enemies)]
    .map((id) => enemyDef(id))
    .filter((def): def is NonNullable<typeof def> => Boolean(def))
    .map((def) =>
      makeEnemySnap(def, region.tier + lifeTrialEnemyTierBonus(), dangerFactor, foeOrigin),
    );
  const bossDef = content.boss ? enemyDef(content.boss) : undefined;
  const boss = bossDef
    ? makeEnemySnap(bossDef, region.tier + lifeTrialEnemyTierBonus(), dangerFactor, foeOrigin)
    : null;
  return { foes, boss };
}

const modeRows = computed(() => {
  const region = modeTarget.value;
  const regionEv = region ? player.currentRegionEvent(region.id) : null;
  const eventChance = region
    ? exploreEventChance(
        region.id,
        player.finalStats.mods,
        game.totalPlaySec,
        regionEv ? (regionEventDef(regionEv.eventId, player.major)?.eventMult ?? 1) : 1,
      )
    : 0;
  /*
   * 「这一档我打不打得过」—— 整趟产出那些数的前提。
   *
   * 敌源、危险因子与战斗规则全部**照 `runBattle` 抄一遍口径**（同一份
   * `placeContent` / `explorationFoeDanger` / `explorationRules`），
   * 但惊动的是同一个 `resolveCombat`:这样窗里报的胜率与真打不会有第二本账。
   * 代价是每次开窗几毫秒（实测 100 场 22ms,四个档位各取样 24 场）。
   *
   * 只算一次、四个档位共用 —— 它与构筑/地界有关,与档位无关的那部分（玩家快照、
   * 敌群）在每个档位都一样;真正随档位变的只有危险因子。
   */
  const tripSnap = buildPlayerSnap();
  const tripRules = explorationRules();
  return MODE_LIST.map((m) => {
    const plan = exploreTripPlan({
      mode: m.id,
      petId: player.petId,
      mods: player.finalStats.mods,
      eventChance,
    });
    const foeSet = region ? tripFoeSnaps(region, m.id, tripSnap) : null;
    const viability = foeSet
      ? tripViability({
          playerSnap: tripSnap,
          foes: foeSet.foes,
          boss: foeSet.boss,
          plannedBattles: plan.battles,
          rules: tripRules,
          winsBefore: region ? adventure.winsIn(region.id) : 0,
          cleared: region ? adventure.cleared.includes(region.id) : false,
        })
      : null;
    const rewardTotal = rewardLineFor(m.id, region).total;
    return exploreModeRow({
      plan,
      materialsPerBattle: expectedMaterialsPerBattle({
        bias: currentWorldBias(),
        mods: player.finalStats.mods,
        rewardMult: rewardTotal,
        isBoss: false,
        luck: 0,
      }),
      equipBattlesPerPiece: expectedEquipmentBattlesPerPiece({
        mods: player.finalStats.mods,
        rewardMult: rewardTotal,
        isBoss: false,
      }),
      pillBattlesPerPiece: expectedPillBattlesPerPiece({
        bias: currentWorldBias(),
        rewardMult: rewardTotal,
        isBoss: false,
      }),
      risk: m.risk,
      /*
       * 敌势的来源 —— 只摊**与这一次选择有关**的那三项:
       * 档位倍率、灵兽之性、区域事件(妖潮等)。
       * 层级补偿与地界凶险由地界定,选地卡上已经报过,这里不重复。
       */
      ...(() => {
        const f = foeLineFor(m.id, region);
        /*
         * 事件那一项的原文 —— 用来把它从模式行的来源里剔掉（见 `otherFoeParts`）。
         * 由 `foeLineFor` 的同一批输入算出，不在这里另拼一遍名字。
         */
        const ev = region ? player.currentRegionEvent(region.id) : null;
        const evDef = ev ? regionEventDef(ev.eventId, player.major) : undefined;
        const eventPart =
          evDef && evDef.dangerMult !== 1
            ? `${evDef.name} ×${Number(evDef.dangerMult.toFixed(2))}`
            : null;
        return {
          foeParts: f.parts,
          dangerTotal: f.total,
          foeEventPart: f.parts.includes(eventPart ?? "") ? eventPart : null,
        };
      })(),
      /*
       * 收益的来源 —— 与敌势那条**同一把尺子**。
       *
       * 从前收益格只写档位自己的 `rewardMult`,而妖潮日(收益 ×1.2)那 20%
       * 一直在到账、界面一个字都没说。危险那一半说了、收益那一半没说,
       * 比两边都不说更糟(见 `rewardLineFor` 的注释)。
       */
      rewardTotal,
      expectedWins: viability?.expectedWins ?? plan.battles,
      /*
       * 行囊还能再装几件 —— 整趟的装备期望远超这个数时,模式窗要把差额说出来。
       * 只算**包里的**,不算已穿在身上的(那 120 格是包,不是全身)。
       */
      bagFree: Math.max(0, BAG_CAPACITY - inventory.bagItems.length),
      viabilityText: viability ? tripViabilityText(viability) : null,
      /*
       * 「多半走不完」与「必败」都上色 —— 判的是**同一个读数**（单场胜率与打满概率），
       * 不去匹配上面刚拼出来的那句话。
       */
      viabilityHopeless: viability
        ? viability.battleWinRate <= 0.05 || viability.surviveChance < 0.5
        : false,
    });
  });
});
</script>
