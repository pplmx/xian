<template>
  <div class="folio-page folio-page--stack stagger-in celestial-page">
    <FolioPageHeader
      title="天界"
      subtitle="道源叩天门 · 四册证道"
      back-to="home"
      back-label="返回"
      featured
    >
      <!--
        天界的底 —— 按**这一屏正在看的那一界**取景。
        复用远征那条 `sceneTerrainOfCelestial`:五界各一片天(赤炎=火域 / 星陨=星野 /
        万刃=遗迹 / 无生=雪原 / 无相=虚空),而这一屏讲的正是「去哪一界证道」。
        未启程时(还没选界)落到虚空 —— 那是「界外」,与 `sceneTerrainOfTrial`
        认不出时的兜底同一条纪律:认不出的不冒充寻常风景。

        落法是 backdrop 槽(最底层、不占布局),正文一个字都不动。
      -->
      <template #backdrop>
        <InkScene class="celestial-masthead__scene" :terrain="mastheadTerrain" :marks="'ground'" />
      </template>

      <template v-if="unlocked" #visual>
        <CelestialGateMap
          :active="celTab"
          :dao-chosen="celestialPulse.daoChosen"
          :dao-seal="currentDao?.seal ?? '门'"
          :worlds-cleared="celestialPulse.worldsCleared"
          :worlds-total="celestialPulse.worldsTotal"
          :run-active="celestialPulse.activeRun"
          :daily-state="celestialPulse.dailyState"
          :marks-count="celestialPulse.marksCount"
          :marks-total="celestialPulse.marksTotal"
          :marks-full="celestialPulse.marksFull"
        />
      </template>

      <template v-if="unlocked" #action>
        <div class="celestial-source">
          <span class="celestial-source__label">此世道源</span>
          <button type="button" class="celestial-source__button" @click="openDaoSourceDialog()">
            <span>叩问天道 · 试一试</span>
            <strong class="tabular">{{ formatNum(endgame.daoSource) }}</strong>
          </button>
        </div>
      </template>
    </FolioPageHeader>

    <!-- 未至真仙:封卷页把门限、当前境界与下一步一起摊开 -->
    <UnopenedFolio
      v-if="!unlocked"
      title="天界"
      eyebrow="天门未启"
      lead="仙光垂落而不可及。先走完凡界诸境，再叩天门。"
      hint="这一册不催你提前攒道源;破境之后，道途、远征、试炼与道痕会在此展开。"
      :current-realm="player.realmName"
      :current-major="player.major"
      :gate-realm="realmDef(WORLD_BREAK_MAJOR).name"
      :gate-major="WORLD_BREAK_MAJOR"
    />

    <template v-else>
      <!--
        今日天门总账搬出卷首。

        它此前住在 `FolioPageHeader` 里,卷首因此长到 571px —— 占 736px 首屏的 68%,
        是全站单块最高的卷首。卷首该只答「这是哪一页」,而这张总账答的是
        「今天先做哪一册」,属于正文的第一件事。坊市页早就把同类总账放在
        `</FolioPageHeader>` 之后、页签之前,这里与它对齐。

        搬的是位置,不是内容:四册读数、可点的状态与那四个运行时落点一字不动。
      -->
      <LedgerPulse
        v-if="unlocked"
        class="celestial-pulse"
        data-celestial-pulse
        :seal="celestialLead.mark"
        eyebrow="今日天门"
        :title="celestialLead.title"
        :description="celestialLead.detail"
        :tally-columns="2"
        :tally-wide-columns="4"
      >
        <template #actions>
          <button
            type="button"
            class="folio-ledger-pulse__action"
            @click="celTab = celestialLead.tab"
          >
            去看{{ celestialLeadLabel }}
          </button>
        </template>

        <template #tallies>
          <LedgerTally
            v-for="row in celestialLedgerRows"
            :key="row.id"
            :mark="row.mark"
            :label="row.label"
            :value="row.value"
            :total="row.total"
            :unit="row.unit"
            :detail="row.detail"
            :active="celTab === row.id"
            interactive
            :data-celestial-pulse-dao="row.id === 'dao' ? row.value : undefined"
            :data-celestial-pulse-exped="row.id === 'exped' ? row.value : undefined"
            :data-celestial-pulse-trial="row.id === 'trial' ? row.value : undefined"
            :data-celestial-pulse-marks="row.id === 'marks' ? row.value : undefined"
            @select="celTab = row.id"
          />
        </template>
      </LedgerPulse>

      <!-- 页签:长卷分册 -->
      <InkTabs v-model="celTab" :tabs="celTabRows" />

      <div class="celestial-book" :data-celestial-book="celTab">
        <template v-if="celTab === 'dao'">
          <!-- 道途:此世已定则摊开代价、章法与剑意；未定则先列七道 -->
          <article class="celestial-dao-ledger" data-celestial-dao-ledger>
            <section class="celestial-dao" data-celestial-chapter="dao" data-celestial-dao>
              <FolioChapterHead
                data-celestial-chapter-head
                index="壹"
                title="道途与门径"
                hint="此生一诺，炉魂另启"
                :fact="currentDao ? `${currentDao.name} · 已定` : `${DAO_PATHS.length} 道待择`"
              />

              <article v-if="currentDao" class="celestial-dao__card">
                <header class="celestial-dao__identity">
                  <span class="celestial-dao__seal" aria-hidden="true">{{ currentDao.seal }}</span>
                  <div class="celestial-dao__name">
                    <p>{{ currentDao.name }}</p>
                    <span>此世道途 · 转世另择</span>
                  </div>
                </header>
                <p class="celestial-dao__desc">{{ currentDao.desc }}</p>

                <div class="celestial-dao__columns">
                  <section class="celestial-dao__rules">
                    <p class="celestial-dao__caption">行此道的代价与所得</p>
                    <p v-for="(r, i) in currentDao.ruleText" :key="i" class="celestial-dao__line">
                      <span aria-hidden="true">·</span>
                      <span>{{ r }}</span>
                    </p>
                  </section>
                  <section v-if="currentDao.deepText.length" class="celestial-dao__deep">
                    <p class="celestial-dao__caption">此道的章法</p>
                    <p
                      v-for="(r, i) in currentDao.deepText"
                      :key="`d${i}`"
                      class="celestial-dao__line"
                    >
                      <span aria-hidden="true">◇</span>
                      <span>{{ r }}</span>
                    </p>
                  </section>
                </div>

                <div v-if="swordInfo" class="celestial-dao__purity">
                  <p>
                    <span>当前剑意</span>
                    <strong class="tabular"
                      >{{ swordInfo.layers }}/{{ SWORD_PURITY_MAX_LAYERS }} 层</strong
                    >
                  </p>
                  <span class="celestial-dao__track" aria-hidden="true">
                    <span
                      :style="{
                        width: `${(swordInfo.layers / SWORD_PURITY_MAX_LAYERS) * 100}%`,
                      }"
                    />
                  </span>
                  <!--
                    两侧并列:已达 / 未达。此前只印通过的那些,不通过时退回一句
                    「尚无一纯」—— 玩家看到 1/4 却不知道差哪三项(本仓点名的「只说不行」)。
                    形状照 ui/mentorBehaviorAxes 那套「相亲 / 相左」:报行为、不报权重。
                  -->
                  <div
                    v-if="purity"
                    class="celestial-dao__purity-axes"
                    :aria-label="puritySummary"
                    data-dao-purity-axes
                  >
                    <p
                      v-if="purity.toward.length"
                      class="celestial-dao__purity-note is-toward"
                      data-dao-purity-toward
                    >
                      <span class="celestial-dao__purity-mark" aria-hidden="true">达</span>
                      <span>{{ purity.toward.join("、") }}</span>
                    </p>
                    <p
                      v-if="purity.against.length"
                      class="celestial-dao__purity-note is-against"
                      data-dao-purity-against
                    >
                      <span class="celestial-dao__purity-mark" aria-hidden="true">欠</span>
                      <span>{{ purity.against.join("、") }}</span>
                    </p>
                  </div>
                </div>
                <p v-if="daoStory" class="celestial-dao__story">「{{ daoStory }}」</p>
              </article>

              <!--
                择道之前先看自己 —— 八条道途各有一得、各有一失,而玩家凭什么在八条里挑?

                道途**一世只能选一次**(见 chooseDaoPath 的非空即拒),这是整世最重、
                最不可逆的一个决定;而原先的界面是八张卡并排摊开,没有任何参照物:
                玩家既不知道自己是什么打法,也无法一眼比出八条路的取舍。
                这一栏把已有的修行画像(`core/identity` 的 cultivatorProfile)先摆出来,
                再在每张卡上标出它与你惯用打法合不合。

                画像不足 5 则道痕时不成形 —— 那时**不装作有结论**,直说还没够。
              -->
              <template v-else>
                <aside class="celestial-dao__prelude" data-celestial-dao-prelude>
                  <template v-if="daoProfile">
                    <p class="celestial-dao__prelude-verdict">「{{ daoProfile.verdict }}」</p>
                    <p class="celestial-dao__prelude-traits">
                      <span>{{ daoProfile.buildTendency }}</span>
                      <span>常用 {{ daoProfile.favoriteBuild }}</span>
                      <span>风险 {{ daoProfile.riskText }}</span>
                    </p>
                    <p class="celestial-dao__prelude-note">
                      这是你迄今的打法;下面八条道途照它标了“合不合”。
                    </p>
                  </template>
                  <template v-else>
                    <p class="celestial-dao__prelude-verdict">
                      「道痕未满 {{ PROFILE_MIN_MARKS }} 则，画像尚不成形。」
                    </p>
                    <p class="celestial-dao__prelude-note">
                      走几趟天道试炼与远征，画像成形后再来选也不迟 —— 道途一旦定下，此世不再更改。
                    </p>
                  </template>
                </aside>

                <div class="celestial-dao__choices">
                  <button
                    v-for="dao in DAO_PATHS"
                    :key="dao.id"
                    type="button"
                    class="celestial-dao__choice hoverable:hover:border-cinnabar"
                    @click="pickDao(dao.id)"
                  >
                    <span class="celestial-dao__choice-head">
                      <span class="celestial-dao__seal" aria-hidden="true">{{ dao.seal }}</span>
                      <span class="celestial-dao__choice-name">{{ dao.name }}</span>
                    </span>
                    <span class="celestial-dao__choice-desc">{{ dao.desc }}</span>
                    <!--
                    「和你惯用的打法合不合」—— 读的是同一份 mods(见 core/daoAffinity),
                    不是手写的「剑道适合爆发流」那种分类。玩家画像成形时才有这一行:
                    否则是在拿一张没成形的画像下结论。
                  -->
                    <span
                      v-if="daoAffinityOf(dao.id)"
                      class="celestial-dao__choice-affinity"
                      :class="`is-${daoAffinityOf(dao.id)!.verdict}`"
                      :data-dao-affinity="daoAffinityOf(dao.id)!.verdict"
                    >
                      <template v-if="daoAffinityOf(dao.id)!.verdict === 'fits'">
                        与你惯用的「{{ daoProfile?.favoriteBuild }}」同向 —— 把它的长处再推一把
                      </template>
                      <template v-else-if="daoAffinityOf(dao.id)!.verdict === 'clashes'">
                        与「{{ daoProfile?.favoriteBuild }}」相冲 —— 它拿走的正是你那一路赖以立身的
                      </template>
                    </span>
                    <span
                      v-for="(r, i) in dao.ruleText"
                      :key="i"
                      class="celestial-dao__choice-rule"
                    >
                      · {{ r }}
                    </span>
                    <span
                      v-for="(r, i) in dao.deepText"
                      :key="`d${i}`"
                      class="celestial-dao__choice-deep"
                    >
                      ◇ {{ r }}
                    </span>
                  </button>
                </div>
              </template>
            </section>

            <!-- 天道熔炉 / 器魂:两处门径 -->
            <section
              class="celestial-gateways"
              data-celestial-chapter="gateways"
              data-celestial-gateways
            >
              <FolioChapterHead
                data-celestial-chapter-head
                index="贰"
                title="两处门径"
                hint="熔作道源 · 器魂成阵"
                :fact="`器魂 ${soulPulse.activeCount}/${soulPulse.slotTotal}`"
              />
              <div class="celestial-gateway-rows">
                <button
                  type="button"
                  class="celestial-gateway hoverable:hover:border-cinnabar"
                  @click="furnaceOpen = true"
                >
                  <span class="celestial-gateway__mark" aria-hidden="true">炉</span>
                  <span class="celestial-gateway__copy">
                    <span class="celestial-gateway__name">天道熔炉</span>
                    <span class="celestial-gateway__note">前尘俗物，皆可熔作道源</span>
                  </span>
                  <span class="celestial-gateway__arrow" aria-hidden="true">›</span>
                </button>

                <button
                  type="button"
                  class="celestial-gateway hoverable:hover:border-cinnabar"
                  @click="goSouls()"
                >
                  <span class="celestial-gateway__mark is-soul" aria-hidden="true">魂</span>
                  <span class="celestial-gateway__copy">
                    <span class="celestial-gateway__name">器魂</span>
                    <span class="celestial-gateway__note">
                      凡器承不住天道，只余形意 · 已凝
                      {{ soulPulse.activeCount }}/{{ soulPulse.slotTotal }}
                    </span>
                  </span>
                  <span class="celestial-gateway__arrow" aria-hidden="true">›</span>
                </button>
              </div>
            </section>
          </article>
        </template>

        <!--
          三个页签面板按激活页签互斥渲染(与拆分前 v-else-if 链一致)。
          未激活页签的 DOM 混进浏览器自检会误伤触控与选中态判据。
        -->
        <ExpeditionPanel v-if="celTab === 'exped'" @outcome="handleOutcome" />

        <TrialPanel
          v-else-if="celTab === 'trial'"
          :daily="daily"
          :attempts="dailyAttempts"
          @report="openReport"
        />

        <MarksPanel v-else-if="celTab === 'marks'" @report="openReport" />
      </div>
    </template>

    <!-- 战报(远征终局 / 试炼 / 变数):四章同住一册证道战卷。 -->
    <BaseModal
      :open="expedition !== null"
      title="证道战卷"
      size="max"
      panel-class="celestial-report-modal"
      @close="expedition = null"
    >
      <CelestialReportLedger v-if="expedition" :report="expedition" :player-name="player.name" />
      <template #footer>
        <button class="btn-seal w-full" @click="expedition = null">收 卷</button>
      </template>
    </BaseModal>

    <!-- 天道熔炉(弹窗本体在 components/celestial/FurnaceDialog.vue,含首次凝道果弹窗) -->
    <FurnaceDialog :open="furnaceOpen" @close="furnaceOpen = false" />

    <!-- 道途选择确认:一世只此一次,点了就锁到转世 -->
    <BaseModal :open="pendingDao !== undefined" title="定下道途" @close="pendingDaoId = null">
      <!--
        这一条道途长什么样 —— 挂在**面板**上(`#backdrop` 插槽),不进滚动流。
        读 `pendingDao.id`,与道途列表、玄枢图同一张表(`sceneTerrainOfDao`)。
      -->
      <template #backdrop>
        <InkScene
          class="dao-confirm__scene"
          :terrain="sceneTerrainOfDao(pendingDao?.id)"
          marks="ground"
          aria-hidden="true"
        />
      </template>
      <template v-if="pendingDao">
        <!--
          这一条道途长什么样 —— 读 `pendingDao.id`,与道途选择列表、玄枢图**同一张表**
          (`sceneTerrainOfDao`)。

          这一屏是此世最后一次能读到这处道途的地方(点下去就锁到转世),而它此前
          只有名、desc、规则与章法,一笔画都没有 —— 与器魂「席上看得见、点进详情
          看不见」是同一个形状。落法是弹窗内容区里的一层背景:绝对定位、不接指针,
          点景只取地面那半(名与 desc 压在上半)。
        -->

        <p class="font-kai text-title tracking-wider text-ink">{{ pendingDao.name }}</p>
        <p class="mt-1.5 t-body text-ink-soft">{{ pendingDao.desc }}</p>
        <p v-for="(r, i) in pendingDao.ruleText" :key="i" class="mt-0.5 text-body text-qing">
          · {{ r }}
        </p>
        <!--
          章法(deepText)在确认弹窗里必须也摊开。
          此前的弹窗只印 `desc` + `ruleText`,而**选择列表那一栏是印了 `deepText` 的**
          (`celestial-dao__choice-deep`)—— 于是玩家在列表里读过「长生印每五回合得一印」,
          点进确认弹窗反而看不到它,而弹窗才是**此世最后一次能读到它的地方**
          (点下去就锁到转世)。
          这是全仓反复出现的形状:同一个决定,前一步的信息比后一步更全。
        -->
        <p
          v-for="(r, i) in pendingDao.deepText"
          :key="`d${i}`"
          class="mt-0.5 text-body text-ink-soft"
          data-dao-confirm-deep
        >
          ◇ {{ r }}
        </p>
        <p class="mt-3 border-l-2 border-cinnabar/60 pl-2 text-body text-cinnabar">
          道途既定，此世不再更改;误选须待兵解转世方能重择
        </p>
      </template>
      <template #footer>
        <div class="flex gap-2">
          <button class="btn-ghost flex-1" @click="pendingDaoId = null">再想想</button>
          <button class="btn-seal flex-1 !bg-cinnabar-deep" @click="confirmDao">道心已定</button>
        </div>
      </template>
    </BaseModal>

    <!-- Phase 30.9 S2:道源说明弹窗 -->
    <BaseModal :open="daoSourceDialogOpen" title="道源" @close="daoSourceDialogOpen = false">
      <div class="space-y-3 t-body">
        <p class="text-ink-soft">{{ daoSourceDialog().intro }}</p>
        <div>
          <p class="font-kai text-body tracking-wider text-ink">用途</p>
          <p class="text-ink-faint">{{ daoSourceDialog().usages.join(" · ") }}</p>
        </div>
        <div>
          <p class="font-kai text-body tracking-wider text-ink">获取</p>
          <p class="text-ink-faint">{{ daoSourceDialog().gains.join(" · ") }}</p>
        </div>
        <p class="border-l-2 border-cinnabar/60 pl-2 text-body text-cinnabar">
          {{ daoSourceDialog().lifecycle }}
        </p>
      </div>
      <template #footer>
        <button class="btn-seal w-full" @click="daoSourceDialogOpen = false">知道了</button>
      </template>
    </BaseModal>

    <!-- Phase 30.9 S4:首次登真仙·终局导览(弹窗本体在 components/celestial/TutorialDialog.vue) -->
    <TutorialDialog :open="tutorialOpen" @close="tutorialOpen = false" />
  </div>
</template>

<script setup lang="ts">
import "@/styles/pages/celestial.css";
import { computed, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { usePlayerStore } from "@/stores/player";
import { useInventoryStore } from "@/stores/inventory";
import { MAX_MARKS, useEndgameStore } from "@/stores/endgame";
import {
  CELESTIAL_WORLDS,
  DAO_PATHS,
  EXPEDITION_ROUTE_LAYERS,
  TRIALS,
  daoPathDef,
} from "@/data/endgame";
import { realmDef, WORLD_BREAK_MAJOR } from "@/data/realms";
import { todayChallenge, dailySkipNote, dailyCandidates } from "@/core/dailyChallenge";
import { useToday } from "@/composables/useToday";
import { chooseDaoPath, endgameUnlocked } from "@/core/endgameService";
import { PROFILE_MIN_MARKS, cultivatorProfile } from "@/core/identity";
import { BUILD_IDS, affinityFor, buildNameOf } from "@/core/daoAffinity";
import type { DaoAffinity } from "@/core/daoAffinity";
import { celestialOverview } from "@/core/celestialOverview";
import { soulOverview } from "@/core/soulOverview";
import { currentDaoNarrative } from "@/core/identity";
import { resolveWorld, type StepOutcome } from "@/core/expedition";
import { detectBuild } from "@/core/buildDetect";
import { BUILD_PROFILES } from "@/core/buildSim";
import { foeOriginLines } from "@/core/battleAnalysis";
import { swordPurity, SWORD_PURITY_MAX_LAYERS } from "@/core/daoDepth";
import { purityAxes, purityAxesSummary } from "@/ui/swordPurityAxes";
import { formatNum, formatPercent } from "@/utils/format";
import FolioPageHeader from "@/components/common/FolioPageHeader.vue";
import InkScene from "@/components/common/InkScene.vue";
import { sceneTerrainOfCelestial, sceneTerrainOfDao } from "@/ui/sceneTerrain";
import LedgerPulse from "@/components/common/LedgerPulse.vue";
import LedgerTally from "@/components/common/LedgerTally.vue";
import UnopenedFolio from "@/components/common/UnopenedFolio.vue";
import InkTabs from "@/components/common/InkTabs.vue";
import BaseModal from "@/components/common/BaseModal.vue";
import CelestialReportLedger from "@/components/celestial/CelestialReportLedger.vue";
import CelestialGateMap from "@/components/celestial/CelestialGateMap.vue";
import FolioChapterHead from "@/components/common/FolioChapterHead.vue";
import FurnaceDialog from "@/components/celestial/FurnaceDialog.vue";
import TutorialDialog from "@/components/celestial/TutorialDialog.vue";
import MarksPanel from "@/components/celestial/MarksPanel.vue";
import TrialPanel from "@/components/celestial/TrialPanel.vue";
import ExpeditionPanel from "@/components/celestial/ExpeditionPanel.vue";
import type { ReportView } from "@/components/celestial/reportView";
import {
  daoSourceDialog,
  shouldShowEndgameTutorial,
  markEndgameTutorialSeen,
  markResourceDialogSeen,
} from "@/core/resourceGuidance";
import { useRouteTab } from "@/composables/useRouteTab";
import { CELESTIAL_CHAPTERS } from "@/ui/navigation";

const player = usePlayerStore();

const inventory = useInventoryStore();
const endgame = useEndgameStore();

const currentDao = computed(() => (endgame.daoPath ? daoPathDef(endgame.daoPath) : undefined));

/** 天界入口与器魂页共用同一份槽位账。 */
const soulPulse = computed(() =>
  soulOverview({
    activeSouls: endgame.activeSouls,
    soulList: endgame.soulList,
    items: inventory.items,
    equippedUids: inventory.equippedUids,
    daoSource: endgame.daoSource,
  }),
);

const unlocked = computed(() => endgameUnlocked());

const today = useToday();
/** 今日天道同时供卷首总账、页签朱点与试炼面板使用。 */
const daily = computed(() =>
  unlocked.value && endgame.daoPath ? todayChallenge(today.value) : null,
);
/** 「今日为何是这一界」—— 没顺延过时为 null，界面上就不印那一句 */
const dailySkip = computed(() => (daily.value ? dailySkipNote(today.value) : null));
/** 有题与否都看同一日日号；当日十六道候选全被驳回时，供界面说清「今日无题」 */
const dailyAttempts = computed(() =>
  unlocked.value && endgame.daoPath && !daily.value ? dailyCandidates(today.value) : [],
);

const activeRunWorld = computed(() =>
  endgame.worldRun ? resolveWorld(endgame.worldRun.worldId) : undefined,
);
const dailyWorld = computed(() =>
  daily.value ? resolveWorld(daily.value.draft.worldId) : undefined,
);
const expeditionWorlds = computed(() => [
  ...CELESTIAL_WORLDS,
  ...(endgame.voidWorld ? [endgame.voidWorld] : []),
]);
const affordableExpeditions = computed(
  () => expeditionWorlds.value.filter((world) => endgame.daoSource >= world.entryCost).length,
);

/** 天界四册只在卷首汇一次；面板里的逐项明细继续各报各的。 */
/*
 * 卷首那片天 —— 按**这一屏正在看的那一界**取景。
 *
 * 正在征伐某界时取那一界(worldRun.worldId);否则取当前页签对应的那一册
 * 首界;都没走到(未启程)落虚空 —— 那是「界外」,与本作其它「认不出就别冒充
 * 寻常风景」的兜底同一条纪律。
 */
const mastheadTerrain = computed(() => {
  if (endgame.worldRun?.worldId) return sceneTerrainOfCelestial(endgame.worldRun.worldId);
  const first = expeditionWorlds.value[0]?.id;
  return first ? sceneTerrainOfCelestial(first) : sceneTerrainOfCelestial("void");
});

const celestialPulse = computed(() =>
  celestialOverview({
    daoChosen: endgame.daoPath !== null,
    worldIds: expeditionWorlds.value.map((world) => world.id),
    worldClears: endgame.worldClears,
    worldRun: endgame.worldRun,
    trialIds: TRIALS.map((trial) => trial.id),
    trialRecords: endgame.trialRecords,
    daily: daily.value,
    dailyDoneDay: endgame.dailyDoneDay,
    marksCount: endgame.marks.length,
    marksTotal: MAX_MARKS,
  }),
);

const dailyStateText = computed(() => {
  if (celestialPulse.value.dailyState === "ready") return "今日可应";
  if (celestialPulse.value.dailyState === "done") return "今日已成";
  if (endgame.daoPath) return "今日无题";
  return "择道后开题";
});

/** 四册总账与星图共用这一份读数；每一栏都能直接翻到对应册页。 */
const celestialLedgerRows = computed(() => [
  {
    id: "dao" as const,
    mark: currentDao.value?.seal ?? "道",
    label: "道途",
    value: celestialPulse.value.daoChosen ? 1 : 0,
    total: DAO_PATHS.length,
    unit: celestialPulse.value.daoChosen ? "道已定" : "道待择",
    detail: currentDao.value?.name ?? "此世一诺，转世另择",
  },
  {
    id: "exped" as const,
    mark: "征",
    label: "远征",
    value: celestialPulse.value.worldsCleared,
    total: celestialPulse.value.worldsTotal,
    unit: "界已破",
    detail:
      endgame.worldRun && activeRunWorld.value
        ? `${activeRunWorld.value.name} · 已历 ${celestialPulse.value.runFights}/${EXPEDITION_ROUTE_LAYERS + 2} 战`
        : `${affordableExpeditions.value} 界可启程`,
  },
  {
    id: "trial" as const,
    mark: "试",
    label: "试炼",
    value: celestialPulse.value.trialsCleared,
    total: celestialPulse.value.trialsTotal,
    unit: "试已破",
    detail: dailyStateText.value,
  },
  {
    id: "marks" as const,
    mark: "痕",
    label: "道痕",
    value: celestialPulse.value.marksCount,
    total: celestialPulse.value.marksTotal,
    unit: "痕在卷",
    detail: celestialPulse.value.marksFull
      ? "下一战覆去最古一痕"
      : `还可记 ${celestialPulse.value.marksRemaining} 则`,
  },
]);

/** 先手只带路，不替玩家做决定；每一句仍读四册同一份总账。 */
const celestialLead = computed(() => {
  const pulse = celestialPulse.value;
  if (endgame.worldRun && activeRunWorld.value) {
    const nextFight = Math.min(EXPEDITION_ROUTE_LAYERS + 2, pulse.runFights + 1);
    return {
      tab: "exped" as const,
      mark: "续行",
      title: `${activeRunWorld.value.name} · 第 ${nextFight}/${EXPEDITION_ROUTE_LAYERS + 2} 战`,
      detail: `已历 ${pulse.runFights} 战 · 携血 ${formatPercent(endgame.worldRun.carriedHpPct, 0)} · 可回凡界整备`,
    };
  }
  if (!pulse.daoChosen) {
    return {
      tab: "dao" as const,
      mark: "定道",
      title: "先定此世道途",
      detail: `${DAO_PATHS.length} 道各有一得，也各有代价；落子后须待转世再选`,
    };
  }
  if (pulse.dailyState === "ready" && daily.value && dailyWorld.value) {
    return {
      tab: "trial" as const,
      mark: "应题",
      title: "今日天道尚待应战",
      detail:
        `${dailyWorld.value.name} · 赏 ${daily.value.verdict.reward} 道源 · 可行 ${daily.value.verdict.viable}/${BUILD_PROFILES.length} 流派` +
        /*
         * 顺延过才补这一句（`dailySkipNote` 一次即过时返回 null）——
         * 「今天为什么是这一界」在有顺延时才是个真问题。
         */
        (dailySkip.value ? ` · ${dailySkip.value}` : ""),
    };
  }
  if (affordableExpeditions.value > 0) {
    return {
      tab: "exped" as const,
      mark: "启程",
      title: `${affordableExpeditions.value} 界已备道源`,
      detail: `现有道源 ${formatNum(endgame.daoSource)} · 择契、看路、再叩天门`,
    };
  }
  if (pulse.dailyState === "done") {
    return {
      tab: "trial" as const,
      mark: "再炼",
      title: "今日天道已成",
      detail: `试炼已破 ${pulse.trialsCleared}/${pulse.trialsTotal} · 变数与挑战书仍可再战`,
    };
  }
  return {
    tab: "marks" as const,
    mark: "阅痕",
    title: "四册暂歇",
    detail: `道痕 ${pulse.marksCount}/${pulse.marksTotal} · 再看一眼来路，或去熔炉换些道源`,
  };
});

const router = useRouter();
function goSouls(): void {
  router.push({ name: "souls" });
}

// Phase 30.9:道源说明弹窗 / 首次终局教学(熔炉与道果在 components/celestial/FurnaceDialog.vue)
const daoSourceDialogOpen = ref(false);
const furnaceOpen = ref(false);
const tutorialOpen = ref(false);
// 首次进入天界(已解锁且未见过教学):自动弹终局导览
watch(
  () => unlocked.value,
  (v) => {
    if (v && shouldShowEndgameTutorial()) {
      tutorialOpen.value = true;
      markEndgameTutorialSeen();
    }
  },
  { immediate: true },
);
function openDaoSourceDialog(): void {
  daoSourceDialogOpen.value = true;
  markResourceDialogSeen();
}

// ---- 页签:长卷分册(远征在途时落在远征册) ----
const CEL_TABS = CELESTIAL_CHAPTERS;
const celestialLeadLabel = computed(
  () => CEL_TABS.find((tab) => tab.id === celestialLead.value.tab)?.label ?? "道途",
);
/**
 * 落哪一册:玄枢寻册或别册可带 `?tab=` 直达分册;没有指定时,
 * 远征在途落远征,否则落道途。
 */
const celTab = useRouteTab(CELESTIAL_CHAPTERS, endgame.worldRun ? "exped" : "dao");

/**
 * 页签行:两处**有当下**的挂朱点 ——
 *   远征:一趟没走完(worldRun 在);
 *   试炼:今日天道的每日挑战还没做(日出而题,过了今日就白丢)。
 * 道途 / 道痕没有「在跑」的状态,不挂。
 */
const celTabRows = computed(() =>
  CEL_TABS.map((t) => ({
    ...t,
    dot:
      (t.id === "exped" && !!endgame.worldRun) ||
      (t.id === "trial" && !!daily.value && endgame.dailyDoneDay !== daily.value.day),
  })),
);

/** 剑道:当前剑意层数与纯度构成 */
const swordInfo = computed(() => {
  if (endgame.daoPath !== "sword") return null;
  return swordPurity(
    player.celestialStats.mods,
    inventory.currentArtifacts.length,
    detectBuild(player.celestialStats.mods),
  );
});
/**
 * 纯度两侧读数 —— 判定在 core,展示在 `ui/swordPurityAxes`,这里只接线。
 * 视图不再自己 `filter(c => c.ok)` 一遍:那样「未达」那半永远到不了界面。
 */
const purity = computed(() => purityAxes(swordInfo.value));
const puritySummary = computed(() => purityAxesSummary(purity.value));

/** 道途选择二段式:先弹确认,再落一子。道途一世只定一次,误触即被锁死到转世 */
const pendingDaoId = ref<(typeof DAO_PATHS)[number]["id"] | null>(null);
/**
 * 择道之前先看的画像 —— 复用三生录那一份(`core/identity` 的 cultivatorProfile)。
 *
 * 不在这里另算一套:同一个人在三生录与天界看到的画像必须是同一份,
 * 否则「我是个稳健型修士」这句话在两页会不一样。
 */
const daoProfile = computed(() => cultivatorProfile(endgame.marks));

/**
 * 这条道途与玩家**惯用打法**的相性。
 *
 * 只在画像成形时给结论(道痕不足 5 则时 `daoProfile` 为 null):
 * 拿一张没成形的画像去说「与你同向」,那是在编。
 */
function daoAffinityOf(daoId: string): DaoAffinity | null {
  const build = endgame.marks.length >= PROFILE_MIN_MARKS ? buildIdOfProfile() : null;
  if (!build) return null;
  const aff = affinityFor(daoId, build);
  // 中性不必占一行 —— 「没加成也没冲突」不是决策依据,只在新手眼里像噪音
  return aff.verdict === "neutral" ? null : aff;
}

/**
 * 玩家惯用打法的**流派 id**。
 *
 * `cultivatorProfile.favoriteBuild` 是展示名(「罡盾流」),而 `affinityFor` 要 id。
 * 故反查一次 —— 名字只有一处来源(`BUILD_PROFILES[i].name`),不在这里另抄一张表。
 */
function buildIdOfProfile(): string | null {
  const name = daoProfile.value?.favoriteBuild;
  if (!name) return null;
  return BUILD_IDS.find((id) => buildNameOf(id) === name) ?? null;
}
const pendingDao = computed(() =>
  pendingDaoId.value ? daoPathDef(pendingDaoId.value) : undefined,
);

function pickDao(id: (typeof DAO_PATHS)[number]["id"]): void {
  pendingDaoId.value = id;
}

function confirmDao(): void {
  if (pendingDaoId.value) chooseDaoPath(pendingDaoId.value);
  pendingDaoId.value = null;
}

// ---- 战报弹窗(统一形状;类型单源在 components/celestial/reportView.ts,与各面板共用) ----
const expedition = ref<ReportView | null>(null);

/**
 * 开战报 —— 判定归因只此一处。
 *
 * 远征的文案带玩家自己的构筑厚度(见 core/gauntlet.celestialJudgementLines),
 * 试炼/变数/忆战/重写/挑战没有那一份,就照敌人快照上的来源说明讲
 * (worldFoeSnap 一路带下来)。两条路给的都是同一件事:这一战为什么变难。
 */
function openReport(o: {
  title: string;
  cleared: boolean;
  markText: string;
  rows: ReportView["rows"];
  reward: number;
  judgementLines?: string[];
}): void {
  expedition.value = {
    ...o,
    judgementLines: o.judgementLines ?? foeOriginLines(o.rows[0]?.foe?.origin),
  };
}

function handleOutcome(outcome: StepOutcome | null, title: string): void {
  if (!outcome || outcome.type === "advance") return;
  const rows = outcome.finalRows ?? [outcome.row];
  openReport({
    title,
    cleared: outcome.type === "cleared",
    markText:
      outcome.type === "cleared"
        ? `全程 ${rows.length} 战功成`
        : outcome.type === "pactBroken"
          ? `契约崩碎于第 ${rows.length} 战`
          : `止步第 ${rows.length} 战`,
    rows,
    reward: outcome.rewardDaoSource,
    judgementLines: outcome.judgementLines,
  });
}

/** 道途行为叙事(本世道痕 ≥2 则方语) */
const daoStory = computed(() => currentDaoNarrative());
</script>
