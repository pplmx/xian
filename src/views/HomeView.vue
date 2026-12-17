<template>
  <div class="home-deck folio-page stagger-in" data-page-rhythm="command-deck" :style="skyStyle">
    <!-- 读屏起手句:创角踏入仙途后补念「你已入此世…」,只在那一趟有值(CreateView 交接、读完即清) -->
    <p aria-live="polite" class="sr-only">{{ bootLine }}</p>
    <!--
      iOS 上「加进主屏幕」这件事得主动说一次:不说,玩家不会知道七天不打开就会丢档。
      只在 iOS 且未安装时出现,「知道了」之后永不再露(设置页里还留着一份常驻的,随时可查)。
    -->
    <InstallToHomeNotice />

    <!--
      首页不再复读一张册页封面。上半屏是游戏指挥台:
      当前身份 / 修行状态 / 今日天时 / 修为法球 / 今日一步,先让玩家知道“现在该做什么”。
    -->
    <section class="home-deck__hero" data-home-hero>
      <!--
        星空随今日天时变(见 ui/weatherSky):星的颜色、亮度、多寡各按三档调。
        这是本作里唯一一个完全没有功能的东西 —— 不提示、不奖励、不判定,
        只让"今天"与"昨天"在抬头时不一样。
      -->
      <div
        class="home-deck__hero-art"
        aria-hidden="true"
        data-home-sky
        :data-home-sky-tier="sky.tier"
        :data-home-sky-known="skyKnown"
      >
        <span v-for="i in sky.stars" :key="i" class="home-deck__star" :style="{ '--star': i }" />
        <!--
          这一界的天与地 —— 山骨按所处界换(人间山岳 / 仙界星野 / 神界宫阙 / 混沌虚空),
          见 ui/sceneTerrain。从前这里是一道写死的折线,四处页面共用同一座山,
          读起来像水印而不是画面。
        -->
        <div class="home-deck__scene">
          <InkScene :world-id="player.world.id" />
        </div>
      </div>

      <header class="home-deck__hero-top">
        <p class="home-deck__eyebrow">
          <span>玄枢 · 洞府</span>
          <span aria-hidden="true">/</span>
          <span>{{ player.worldName }}</span>
        </p>
        <!--
          这里原有一枚右上角境界抬头(报 player.realmName)—— 与法球下那句
          「修为 0% · 真仙·四层」在首屏说了两遍同一个境界。

          删的是这一处而不是法球那处:左边 eyebrow 已经交代了「玄枢 · 洞府 / 仙界」,
          界域信息不缺;而法球下那个百分比脱离境界就没有意义(0% 的什么?哪一境的 0%?),
          两者是一句话,拆不开。
        -->
      </header>

      <div class="home-deck__stage">
        <div class="home-deck__identity">
          <h1>洞府总览</h1>
          <p
            class="home-deck__status"
            :class="{ 'is-alert': player.lifespanRatio < LIFESPAN_WARN_RATIO }"
          >
            <span class="home-deck__status-dot" aria-hidden="true" />
            {{ statusText }}
          </p>
          <div class="home-deck__weather-line">
            <GameIcon name="sparkles" :size="14" />
            <strong>{{ weather.name }}</strong>
            <span class="countdown-slot tabular">{{ weatherLeft }}</span>
          </div>
          <p class="home-deck__weather-copy">{{ weather.desc }}</p>
          <p v-if="tomorrowWeather" class="home-deck__tomorrow">{{ tomorrowBrief }}</p>
          <div v-if="weatherEffects.length || weatherTribulation" class="home-deck__effects">
            <span v-for="effect in weatherEffects" :key="effect">{{ effect }}</span>
            <!--
              「今日渡劫 ×1.08」只给了裸乘数 —— 读不出它乘在伤害、成功率还是雷数上,
              而这三件事的对策完全不同(堆血量 / 攒材料 / 换个日子)。

              它实际乘在**每一道雷的伤害**上(见 core/breakthrough 的
              `waveDamage(... weatherMult ...)`)。故把单位写出来:雷伤 +8%。
              数字仍读 `tribulationMult` —— 改常数不撒谎。
            -->
            <span v-if="weatherTribulation" class="is-danger"
              >今日渡劫 · {{ tribulationLine(weatherTribulation) }}</span
            >
          </div>
          <!--
            今天该去做什么 —— 与上面「今日日课」的去处同一条纪律:
            首页是指挥台,给了数就要给路。选用 RouterLink 而不是文字:
            那一格要真的点得动(日课那一批当年就是八个不可点的 <li>)。
          -->
          <RouterLink
            v-if="weatherRoute"
            class="home-deck__weather-go"
            :to="weatherRoute.route"
            :aria-label="`今日${weather.name} —— ${weatherRoute.label},前往`"
          >
            {{ weatherRoute.label }} →
            <span v-if="weatherRoute.caution" class="home-deck__weather-caution">{{
              weatherRoute.caution
            }}</span>
          </RouterLink>
        </div>

        <div class="home-deck__orb">
          <span class="home-deck__orb-halo" aria-hidden="true" />
          <span
            class="home-deck__orb-shadow"
            style="background: var(--world-mountain)"
            aria-hidden="true"
          />
          <CultivationOrb :active="true" :full="player.expFull" :progress="player.expProgress">
            <span class="text-[17px]">☯</span>
          </CultivationOrb>
          <p class="home-deck__orb-caption">
            <span>{{
              player.expFull ? "修为圆满" : `修为 ${formatPercent(player.expProgress, 1)}`
            }}</span>
            <span>{{ player.realmName }}</span>
          </p>
        </div>
      </div>

      <div class="home-deck__next-slot" data-home-focus>
        <!--
          到顶之后,这一格换口。

          它原来是「今日一步 / 当前道途」—— 两者都在回答「接下来往哪走」。
          而走到大道尽头的玩家,系统已经没有「下一步」可递了:`generateCurrentGoal`
          在到顶时会跳过突破那一支(见 core/goal),于是这里落进「静」的空档 ——
          一屏「眼下没有下一步」的说明。这是把一个**阶段**当成了**没有内容**。

          终局这一格该说的是:这一世走完了、你成了什么、接下来还能去哪。
          故到顶时整格换成一块「此生已尽」的终局屏(见 ApexBriefing)。
        -->
        <ApexBriefing v-if="player.atMaxRealm" />
        <RouterLink
          v-else-if="firstStep"
          :to="firstStep.to"
          class="home-deck__next active:scale-99"
        >
          <span class="home-deck__next-tag">今日一步</span>
          <span class="home-deck__next-body">
            <span class="home-deck__next-title">{{ firstStep.text }}</span>
            <span class="home-deck__next-copy">{{ firstStep.hint }}</span>
          </span>
          <span class="home-deck__next-action">{{ firstStep.label }} →</span>
        </RouterLink>

        <component
          :is="currentGoal.destination ? RouterLink : 'div'"
          v-else-if="currentGoal"
          :to="currentGoal.destination?.to"
          :class="currentGoal.destination ? 'active:scale-99' : ''"
          class="home-deck__next"
          data-home-goal
        >
          <span class="home-deck__next-tag">{{ currentGoalTag }}</span>
          <span class="home-deck__next-body">
            <span class="home-deck__next-title">{{ currentGoal.text }}</span>
            <span v-if="currentGoal.hint" class="home-deck__next-copy">{{ currentGoal.hint }}</span>
          </span>
          <span class="home-deck__next-action">
            <template v-if="currentGoal.progress !== undefined">{{
              formatPercent(currentGoal.progress, 0)
            }}</template>
            <template v-if="currentGoal.destination">
              <span v-if="currentGoal.progress !== undefined" aria-hidden="true"> · </span>
              <span class="home-deck__next-cue">
                {{ currentGoal.destination.label }} <span aria-hidden="true">→</span>
              </span>
            </template>
          </span>
        </component>

        <div v-else class="home-deck__quiet">
          <span>静</span>
          <p>眼下没有系统递来的下一步。修为、历练、行囊与人物都在底栏,按自己的路走。</p>
        </div>

        <component
          v-if="firstStep && currentGoal"
          :is="currentGoal.destination ? RouterLink : 'p'"
          :to="currentGoal.destination?.to"
          class="home-deck__after"
          data-home-goal-after
        >
          <span>其后</span>
          <span>{{ currentGoal.text }}</span>
          <span v-if="currentGoal.progress !== undefined" class="tabular">{{
            formatPercent(currentGoal.progress, 0)
          }}</span>
          <span v-if="currentGoal.destination" class="home-deck__after-action">
            {{ currentGoal.destination.label }} →
          </span>
        </component>
      </div>
    </section>

    <div class="home-deck__board">
      <article class="home-card home-card--quest" data-home-mainquest>
        <header class="home-card__head">
          <span class="home-card__index">壹</span>
          <h2>长期道途</h2>
          <span class="home-card__rule" aria-hidden="true" />
          <span class="home-card__count tabular"
            >{{ Math.min(quests.mainIdx + 1, MAIN_QUESTS.length) }}/{{ MAIN_QUESTS.length }}</span
          >
        </header>
        <template v-if="mainQuest">
          <div class="home-card__body">
            <p class="home-card__eyebrow">当前主线</p>
            <h3 class="home-card__title">{{ mainQuest.name }}</h3>
            <p class="home-card__copy">{{ mainQuest.desc }}</p>
          </div>
          <div v-if="mainProgress" class="home-quest__meter">
            <div class="home-quest__meter-line">
              <span :class="mainProgress.done ? 'text-jade' : 'text-ink-soft'">{{
                mainProgress.text
              }}</span>
              <strong v-if="mainProgress.ratio !== null" class="tabular">{{
                formatPercent(mainProgress.ratio, 0)
              }}</strong>
            </div>
            <ProgressBar
              v-if="mainProgress.ratio !== null && mainProgress.ratio !== undefined"
              :value="mainProgress.ratio"
              :height="6"
              :color="mainProgress.done ? 'var(--color-jade)' : 'var(--color-cinnabar)'"
            />
          </div>
          <div class="home-quest__reward">
            <p class="home-card__eyebrow">过关赏格</p>
            <p class="home-quest__reward-value tabular">
              {{ rewardTextAtTier(mainQuest.reward, mainRewardTier) }}
            </p>
            <p class="home-quest__reward-note">
              {{
                mainQuest.cond.type === "realm"
                  ? "达成时按新境界折灵石 · 自动领赏"
                  : "达成后自动领赏"
              }}
            </p>
          </div>
        </template>
        <p v-else class="home-card__quiet">主线已尽,前路由你自己书写。</p>
      </article>

      <article
        class="home-card home-card--daily"
        :class="{ 'is-complete': dailyAllDone }"
        data-home-daily
      >
        <header class="home-card__head">
          <span class="home-card__index">贰</span>
          <h2>今日日课</h2>
          <span class="home-card__rule" aria-hidden="true" />
          <span class="home-card__count tabular">{{ dailyDoneCount }}/{{ dailyRows.length }}</span>
        </header>
        <!--
          结契印 —— 日课全清那一刻的收束(见 ui/dailySettle)。
          从前全清只有三处静态文字变化,屏幕上没有发生任何**事件**。
          这枚印用朱砂(行动色:这是你做成的一件事),落款不编号 —— 本作没有累计天数的账。
        -->
        <p v-if="dailyAllDone" class="home-daily__seal" data-home-seal-settled>
          <span class="home-daily__seal-mark">{{ dailySettleSeal() }}</span>
        </p>
        <div class="home-daily__summary">
          <div
            class="home-daily__ring"
            :style="{ '--home-daily-angle': `${dailyRatio * 360}deg` }"
            aria-hidden="true"
          >
            <span>{{ dailyDoneCount }}</span>
            <small>/{{ dailyRows.length }}</small>
          </div>
          <div>
            <p class="home-daily__summary-title">
              {{ dailyAllDone ? "今日功课已结" : dailyDoneCount ? "还差几笔" : "今日从头开账" }}
            </p>
            <p class="home-daily__summary-copy">
              {{
                dailyAllDone ? "该收的都收了,可安心挂机。" : "每笔进度与奖励同格摊开,做完自动入账。"
              }}
            </p>
          </div>
        </div>
        <!--
          日课也分两层:还没做的留在页上(那是今天要动的手),已经做完的收成一叠。

          此前八行同权铺开,常驻 571px —— 占首页 39%,而其中已经做完的那几行
          不再回答「今天该做什么」。这与 `docs/design.md` 那条分层纪律一致:
          决策行留在页上,档案收进册;藏珍的「已达成」、洞府的「七作」、
          道躯的「行藏」都是同一种收法,这里是第四处。
          收的是版面,不是内容:每一行的进度与赏格仍逐行可达。
        -->
        <ul v-if="dailyRows.length" class="home-daily__list">
          <li
            v-for="t in dailyPendingRows"
            :key="t.id"
            class="home-daily__row"
            :data-daily-row="t.id"
            data-daily-done="false"
          >
            <span class="home-daily__mark" aria-hidden="true">{{
              String(t.ordinal).padStart(2, "0")
            }}</span>
            <span class="home-daily__body">
              <span class="home-daily__copy">{{ keepNumberUnit(t.desc) }}</span>
              <span class="home-daily__reward tabular">得 {{ rewardText(t.reward) }}</span>
            </span>
            <span class="home-daily__count tabular">{{ t.progress }}/{{ t.target }}</span>
            <!--
              「今日击败 15 个敌人」这句话没说要往哪走。

              八笔日课此前是八个不可点的 <li>:玩家知道要做什么,不知道去哪儿做 ——
              「击败敌人」在历练页、「炼成丹药」在背包、「强化装备」也在背包。
              而首页别处(门径两格)都写着「入府 →」「踏天 →」,日课是唯一一组
              「给了任务却不给路」的条目。

              去处读 `ui/dailyRoutes` 那一张表(与判据同一份);表里没有就整枚不出,
              不让界面去猜。
            -->
            <RouterLink
              v-if="dailyRoute(t.counterKey)"
              :to="dailyRoute(t.counterKey)!.route"
              class="home-daily__route"
              :data-daily-route="t.counterKey"
              :aria-label="`${dailyRoute(t.counterKey)!.label} —— ${t.desc}`"
            >
              {{ dailyRoute(t.counterKey)!.label }} ›
            </RouterLink>
            <span class="home-daily__track" aria-hidden="true">
              <span
                :style="{
                  width: `${Math.min(100, (t.progress / Math.max(1, t.target)) * 100)}%`,
                }"
              />
            </span>
          </li>
        </ul>
        <p v-if="dailyRows.length && !dailyPendingRows.length" class="home-daily__row">
          <span class="home-daily__mark" aria-hidden="true">✓</span>
          <span class="home-daily__body">
            <span class="home-daily__copy">今日 {{ cnNumber(dailyRows.length) }} 笔俱已入账</span>
            <span class="home-daily__reward">赏格已落袋,不必再翻</span>
          </span>
        </p>
        <p v-else-if="!dailyRows.length" class="home-card__quiet">今日没有排定日课。</p>
        <button
          v-if="dailyDoneRows.length"
          type="button"
          class="home-daily__done-toggle"
          :aria-expanded="dailyDoneOpen"
          aria-controls="home-done-stack"
          data-home-done-stack-toggle
          @click="dailyDoneOpen = !dailyDoneOpen"
        >
          <span class="home-daily__done-count tabular">已成 {{ dailyDoneRows.length }} 笔</span>
          <span class="home-daily__done-hint">达成的进度与赏格收在这一叠</span>
          <span class="home-daily__done-arrow" aria-hidden="true">{{
            dailyDoneOpen ? "▾" : "▸"
          }}</span>
        </button>
        <ul
          v-show="dailyDoneOpen"
          id="home-done-stack"
          class="home-daily__list home-daily__list--done"
          data-home-done-stack-body
        >
          <li
            v-for="t in dailyDoneRows"
            :key="t.id"
            class="home-daily__row is-done"
            :data-daily-row="t.id"
            data-daily-done="true"
          >
            <span class="home-daily__mark" aria-hidden="true">{{
              t.done ? "✓" : String(t.ordinal).padStart(2, "0")
            }}</span>
            <span class="home-daily__body">
              <span class="home-daily__copy line-through">{{ keepNumberUnit(t.desc) }}</span>
              <span class="home-daily__reward tabular">得 {{ dailyDoneReward(t) }}</span>
            </span>
            <span class="home-daily__count tabular is-done">{{ t.progress }}/{{ t.target }}</span>
            <span class="home-daily__track" aria-hidden="true">
              <span
                :style="{
                  width: `${Math.min(100, (t.progress / Math.max(1, t.target)) * 100)}%`,
                }"
              />
            </span>
          </li>
        </ul>
        <p v-if="dailyAllDone" class="home-daily__all-done">
          <span>今日已毕</span>
          日课全做完了,该收的都收了 —— 可安心挂机
        </p>
      </article>
    </div>

    <section class="home-deck__passages" data-home-passages>
      <header class="home-deck__section-head">
        <div>
          <span>叁</span>
          <h2>门径</h2>
        </div>
        <p>家业与天界,各有下一步</p>
      </header>
      <div class="home-passages__grid">
        <RouterLink to="/dongfu" class="home-passage active:scale-99" data-home-dongfu>
          <span class="home-passage__seal" aria-hidden="true">府</span>
          <span class="home-passage__body">
            <span class="home-passage__eyebrow">家业</span>
            <span class="home-passage__title">洞府营造</span>
            <span class="home-passage__copy">经营家业,道途更稳</span>
            <span class="home-passage__ledger">
              <span class="tabular text-gold-ink">离线 {{ offlineHrs }} 时</span>
              <span class="tabular">已营 {{ dongfu.builtCount }}/{{ BUILDINGS.length }}</span>
              <span v-if="player.major >= VEIN_UNLOCK_MAJOR" class="tabular"
                >灵脉 {{ dongfu.veinTotal }} 点</span
              >
            </span>
          </span>
          <span class="home-passage__action">入府 →</span>
        </RouterLink>

        <RouterLink
          v-if="player.major >= WORLD_BREAK_MAJOR"
          to="/celestial"
          class="home-passage home-passage--celestial active:scale-99"
          data-home-celestial
        >
          <span class="home-passage__seal animate-breathe" aria-hidden="true">天</span>
          <span class="home-passage__body">
            <span class="home-passage__eyebrow">天界已开</span>
            <span class="home-passage__title">
              天道与道途
              <span v-if="dailyPending" class="home-passage__notice">今日天道未做</span>
            </span>
            <span class="home-passage__copy [word-break:keep-all]">
              道途 · 特殊世界 · 天道熔炉 · 试炼 · 道痕
            </span>
          </span>
          <span class="home-passage__action">踏天 →</span>
        </RouterLink>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import "@/styles/pages/home.css";
import { computed, ref, onMounted, watch } from "vue";
import { dailyRouteOf } from "@/ui/dailyRoutes";
import { RouterLink } from "vue-router";
import { usePlayerStore } from "@/stores/player";
import { useUiStore } from "@/stores/ui";
import { useDongfuStore } from "@/stores/dongfu";
import { BUILDINGS } from "@/data/buildings";
import { useAdventureStore } from "@/stores/adventure";
import { useCultivationStore } from "@/stores/cultivation";
import { useEndgameStore } from "@/stores/endgame";
import { useQuestsStore } from "@/stores/quests";
import { useNow } from "@/composables/useNow";
import { useToday } from "@/composables/useToday";
import { MAIN_QUESTS } from "@/data/quests";
import { VEIN_UNLOCK_MAJOR } from "@/data/constants";
import { LIFESPAN_WARN_RATIO } from "@/data/constants";
import { WORLD_BREAK_MAJOR } from "@/data/realms";
import { todayWeather, upcomingWeather, weatherRemainingSec } from "@/core/weather";
import { tribulationTargetMajor } from "@/core/tribulationDecision";
import { weatherRouteOf } from "@/ui/weatherRoutes";
import { cnNumber, formatCountdown, formatPercent } from "@/utils/format";
import { generateCurrentGoal, type Goal } from "@/core/goal";
import { currentMainQuestProgress } from "@/core/questProgress";
import { currentFirstStep, homeStatusText } from "@/core/firstStep";
import { breakthroughInfo } from "@/core/breakthrough";
import { qiEta } from "@/core/qiEta";
import { useResourcesStore } from "@/stores/resources";
import { formatDuration } from "@/utils/format";
import { playerTier, rewardText, rewardTextAtTier, rolloverDailyIfNeeded } from "@/core/progress";
import { modsText } from "@/data/statNames";
import { isRetreating } from "@/core/earlyGameService";
import { apexOfDaily, dailyRowsOf, dailyStateOf } from "@/core/engineDailies";
import { todayChallenge } from "@/core/dailyChallenge";
import { mainQuestAt } from "@/core/engineChain";
import GameIcon from "@/components/common/GameIcon.vue";
import ProgressBar from "@/components/common/ProgressBar.vue";
import CultivationOrb from "@/components/common/CultivationOrb.vue";
import InkScene from "@/components/common/InkScene.vue";
import ApexBriefing from "@/components/common/ApexBriefing.vue";
import InstallToHomeNotice from "@/components/common/InstallToHomeNotice.vue";
import { keepNumberUnit } from "@/utils/keepNumberUnit";
import { dailySettleSeal } from "@/ui/dailySettle";
import { knowsWeather, skyOfWeather } from "@/ui/weatherSky";

const player = usePlayerStore();
const ui = useUiStore();
/** 创角→首页的读屏起手句:灵根鉴定定格播报被路由跳转切断了,这里补念(读完即清) */
const bootLine = ref("");
onMounted(() => {
  if (ui.worldEnter) {
    bootLine.value = ui.worldEnter;
    ui.worldEnter = null;
  }
});
const dongfu = useDongfuStore();
/** 洞府入口右侧实况:离线可攒小时 + 已营座数 —— 座数读 store 的 builtCount(与洞府页同源) */
const offlineHrs = computed(() => dongfu.offlineCapHours);
/** 灵脉投资弹窗 —— 卡片自洞府页移来,紧随洞府营造 */
const adventure = useAdventureStore();
const cultivation = useCultivationStore();
const endgame = useEndgameStore();
const today = useToday();
/** 天界的今日天道还没做(每日挑战,过了今日就丢)—— 首页那一行要报出来 */
const dailyPending = ref(false);
/** 天界提示的真实读数：只在空闲时求值，不挡首页首屏 */
const dailyPendingNow = computed(() => {
  if (player.major < WORLD_BREAK_MAJOR || !endgame.daoPath) return false;
  const d = todayChallenge(today.value);
  return !!d && endgame.dailyDoneDay !== d.day;
});
const scheduleDailyPending = (): void => {
  const run = (): void => {
    dailyPending.value = dailyPendingNow.value;
  };
  const idle = (
    window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void;
    }
  ).requestIdleCallback;
  if (typeof idle === "function") idle(run, { timeout: 600 });
  else setTimeout(run, 0);
};
/** 跨零点时先把日课账换到今日，首页的日课卡不显示昨日；换期本身幂等 */
watch(
  today,
  () => {
    rolloverDailyIfNeeded();
    scheduleDailyPending();
  },
  { immediate: true },
);
const quests = useQuestsStore();
const resources = useResourcesStore();
const now = useNow();

// Phase 29 修行目标:只给方向,不替玩家做决定(goal.ts 此前零展示,接线摆上主页)
/**
 * 那一格标签 —— 按 `GoalType` 分流，不一律写「当前道途」（第 429 轮）。
 *
 * ## 那个错位
 *
 * 标签此前是写死的「当前道途」。而 `GoalType` 有八种，此前只有五种在用它 ——
 * 「尝试突破」「完善流派」「深入某地」都还能读作「道途」，故一直没露馅。
 *
 * 第 428 轮补的三支让它露了：
 *
 * ```text
 *   立下此世的道途          写在「当前道途」下 —— 贴切（虽然它还没立）
 *   5 界已备道源            写在「当前道途」下 —— 完全不是道途，是远征
 *   今日天道与秘境尚可一探   写在「当前道途」下 —— 更远
 * ```
 *
 * 判据还查到一件事：**全仓没有一处读过 `goal.type`** —— 那个字段从被造出来
 * 起就只是类型标注。故这一处是它第一个消费者。
 *
 * ## 为什么不是把标签删掉
 *
 * 那一格是「系统递来的下一步」，而「下一步」有三种性质完全不同的来源:
 * 一件当下要做的小事 / 一次不可逆的选择 / 一整个界域的推进。
 * 标签就是用来分这件事的 —— 删了之后三样看起来一样。
 */
const currentGoalTag = computed(() => {
  switch (currentGoal.value?.type) {
    case "path":
      // 一世只能选一次，且不可改（见 data/endgame 的 DAO_PATHS）
      return "当下抉择";
    case "expedition":
      return "远征";
    case "endgame":
      // 泛指那一支：没有更具体的下一步，只剩「今日还能做什么」
      return "今日可做";
    default:
      return "当前道途";
  }
});

/*
 * 终局状态由这里递进去 —— `core/goal` 不 import store（见 layeringAudit 的约束）。
 * 两个数都来自 `endgame` store 本身，不在这里另算。
 */
const currentGoal = computed<Goal | null>(() =>
  generateCurrentGoal(player, { daoPath: endgame.daoPath, daoSource: endgame.daoSource }),
);
/** 新手第一步(开局这一段才有;给不给完全由存档推出来,没有"已看过"字段) */
const firstStep = computed(() => currentFirstStep());

const statusText = computed(() =>
  homeStatusText({
    dead: player.dead,
    exploringSecret: Boolean(player.secretRealm && !player.secretRealm.finished),
    expedition: Boolean(endgame.worldRun),
    sessionActive: adventure.sessionActive,
    regionName: adventure.currentRegion?.name ?? "",
    injured: cultivation.hasBuff("injury"),
    retreating: isRetreating(),
    expFull: player.expFull,
    /*
     * 修为已满时再分一次：灵气够不够破境（第 419 轮）。
     *
     * 取的是**突破那一侧的真值**（`breakthroughInfo().reason`），不在这里另算
     * 「qiCost > qi」—— 那道判据在 `core/breakthrough` 里，两处各写一遍迟早分叉。
     * 而它只在修为已满时才有意义，故与 `expFull` 一起读。
     */
    qiShort: player.expFull && breakthroughInfo().reason === "灵气不足",
    /*
     * 还要等多久 —— 与突破卡同一份算式（`core/qiEta`），不在这里另算。
     * 只说「卡住了」而不说「卡多久」，玩家没法决定是等还是去做别的。
     */
    qiEtaText: (() => {
      if (!player.expFull || breakthroughInfo().reason !== "灵气不足") return "";
      const { sec } = qiEta(breakthroughInfo().qiCost, resources.qi, player.qiRegenPerSec);
      return sec !== null ? formatDuration(sec) : "";
    })(),
  }),
);

// Phase 31 A1:今日天时(确定性,refreshed 每游戏日)
const weather = computed(() => todayWeather(player.major));
/** 今日夜色 —— 只给那片装饰用的星空用,不碰任何数值 */
const sky = computed(() => skyOfWeather(weather.value.id));
/**
 * 这一条天时在夜色表里有没有落处。
 *
 * `skyOfWeather` 分不出「归清」与「没进表」—— 两者都返回 CLEAR。这个落点是给
 * **将来加天时的人**看的:新写一种天时忘了进夜色表,`data-home-sky-known` 会是
 * false,拿浏览器一查就知道,不必去读 `tier` 猜它是「本来就清」还是「漏了」。
 * (本轮回过头补的那六种神界 / 混沌海天时,正是这样漏了整整一界。)
 */
const skyKnown = computed(() => knowsWeather(weather.value.id));
/** 星的色与亮交给 CSS 变量,样式表那一侧不写死 */
const skyStyle = computed(() => ({
  "--sky-star-rgb": `var(${sky.value.tint})`,
  "--sky-brightness": String(sky.value.brightness),
}));
/** 天时的确定效果(照 mods 真值摊开;清和这类无词条的不显行) */
const weatherModText = computed(() => modsText(weather.value.mods));
/** 同一个 modsText 拆成可扫读的短签,不另造第二套天时说明。 */
const weatherEffects = computed(() => weatherModText.value.split(" · ").filter(Boolean));
/**
 * 渡劫天时按**目标界**读，不是当前界（第二十二轮 D22-1）：
 * 大境界突破（major 8/13/17 跨界）时预览 `currentTribulationPlan` 与结算
 * `runTribulation` 都读 `todayWeather(targetMajor)`，首页若按 `player.major` 读，
 * 跨界的渡劫读数与真实这一劫不同源（雷鸣 +8% 而实际 0，或相反）。
 */
const tribulationWeather = computed(() => todayWeather(tribulationTargetMajor(player)));
/** 渡劫倍率 >1 才挂"更险"(仅雷鸣/仙劫日等) */
const weatherTribulation = computed(() =>
  tribulationWeather.value.tribulationMult > 1 ? tribulationWeather.value.tribulationMult : null,
);
/**
 * 今天该去做什么 —— 效果行报了数,这一行报「所以去哪儿」。
 *
 * 「气运 +5% · 掉落率 +5%」这两个词对新手完全不可行动:它们只在**打怪结算**
 * 里生效(`core/loot` 的 `dropEntriesFor` / `luck`),而打怪在历练页。
 * 映射表与判据见 `ui/weatherRoutes` —— 那边按 `mods` 反推,不手抄名单。
 *
 * 与上面「今日日课」的去处(`ui/dailyRoutes`)是同一条纪律:
 * 首页是指挥台,给了任务就要给路。
 */
const weatherRoute = computed(() => weatherRouteOf(weather.value));
/**
 * 天时的两个读数(来自库的周期层):
 *   还有多久换 —— 天时是每天一次的确定性环境,玩家该知道它什么时候变;
 *   明日是什么 —— 预告让"今天该做什么"变成可以规划的事,而不是开盲盒。
 *
 * 措辞用「尚需修行」而不是「还有」:天时的周期序号来自 `totalPlaySec`
 * (游戏内已游玩时长),不是墙钟 —— 挂机一晚不换天,只在真玩的那段时间里走。
 * 这是 DEC-120 的纪律(序号来自游戏内时长、不碰现实时间:改系统时间/跨时区/
 * 挂机一夜都不该换天)。写成「还有 5 小时」会让玩家以为关掉页面五小时回来天就变了,
 * 而实际一秒都没走 —— 措辞要说清这是「还要修多久」,不是「现实还要等多久」。
 */
const weatherLeft = computed(() => {
  void now.value;
  return `尚需修行 ${formatCountdown(weatherRemainingSec())}`;
});
const tomorrowWeather = computed(() => upcomingWeather(2, player.major)[1]);
/**
 * 下一天时的影响也摊开(与今日同源 modsText;渡劫倍率 >1 才挂更险)——
 * 渡劫前该不该等它要看得见。措辞用「下一天时」而不是「明日」:
 * 它按游玩时长翻页(见上面 weatherLeft 的注释),写成「明日」会被读成
 * 「现实明天」,而挂机一夜并不会换来它。
 */
/**
 * 天时那个加险倍率的**唯一**读法 —— 今日那一枚与明日预告共用这一处。
 *
 * 上一轮只改了今日那一行，明日预告还写着「渡劫×1.08」—— 同一屏上两种读法，
 * 而新手第一屏就会同时看到它们。**一个数字两个出口，迟早分叉**，故收成这一个函数。
 *
 * 倍率乘的是**每一道雷的伤害**（见 core/breakthrough 的 `waveDamage(... weatherMult ...)`），
 * 故单位写作「雷伤 +N%」：说清它乘在什么上，而不只是给一个乘数。
 */
function tribulationLine(mult: number): string {
  return mult > 1 ? `雷伤 +${formatPercent(mult - 1, 0)}` : "";
}

const tomorrowBrief = computed(() => {
  const t = tomorrowWeather.value;
  if (!t) return "";
  const mod = modsText(t.mods);
  const trib = tribulationLine(t.tribulationMult);
  return ` · 下一天时${t.name}${mod ? `(${mod}${trib ? ` · ${trib}` : ""})` : ""}`;
});

const mainQuest = computed(() => mainQuestAt(quests.mainIdx));
/** 主线的进度读数(与发赏判定同源) */
const mainProgress = computed(() => currentMainQuestProgress());
/**
 * 主线赏格的折实层级：境界类目标在突破**之后**按新境入账，预览不能仍用当前层
 * （D5：q_zhuji 预览 137，实发 259.92）。其余目标仍按当前层。
 */
const mainRewardTier = computed(() => {
  const q = mainQuest.value;
  if (!q) return playerTier();
  const cond = q.cond;
  if (cond.type === "realm") return Math.min(20, cond.major * 2 + 1);
  if (cond.type === "custom") {
    const m = /^realm_(\d+)_(\d+)$/.exec(cond.key);
    if (m) return Math.min(20, Number(m[1]) * 2 + 1 + (Number(m[2]) >= 5 ? 1 : 0));
  }
  return playerTier();
});

const dailyRows = computed(() =>
  // 与发赏判定同源:进度 = 今日增量,`done` = 本期已经结算过
  dailyRowsOf(
    dailyStateOf(quests.daily),
    quests.counters,
    apexOfDaily(quests.daily, player.atMaxRealm),
  ),
);
/** 今日日课是否全毕:三条各结清才算(不给唯一解 —— 没定义日课就不报) */
const dailyAllDone = computed(
  () => dailyRows.value.length > 0 && dailyRows.value.every((r) => r.done),
);
const dailyDoneCount = computed(() => dailyRows.value.filter((r) => r.done).length);

/** 这笔日课该去哪儿做 —— 读 `ui/dailyRoutes` 那张表，表里没有就整枚不出 */
const dailyRoute = (key: string) => dailyRouteOf(key);
/**
 * 日课分两叠:未做的留在页上,已做的收成一叠(默认合着)。
 *
 * `ordinal` 是它在**原始八笔里的位次**(1 起) —— 两叠都读它,免得收起来之后
 * 「03」变成「01」:行号是这笔课在今天的序,不是它在本叠里的序。
 */
const dailyOrderedRows = computed(() =>
  dailyRows.value.map((row, index) => ({ ...row, ordinal: index + 1 })),
);
const dailyPendingRows = computed(() => dailyOrderedRows.value.filter((row) => !row.done));
const dailyDoneRows = computed(() => dailyOrderedRows.value.filter((row) => row.done));
/** 已成行的赏格按达成时记录的层级折实；旧档缺记录时才退回当前层级 */
const dailyDoneReward = (t: { id: string; reward: Parameters<typeof rewardTextAtTier>[0] }) =>
  rewardTextAtTier(t.reward, quests.daily.doneTiers?.[t.id] ?? playerTier());
/** 「已达成」那一叠的开合 —— 与藏珍、洞府、道躯同一套:默认合着 */
const dailyDoneOpen = ref(false);
const dailyRatio = computed(() =>
  dailyRows.value.length ? dailyDoneCount.value / dailyRows.value.length : 0,
);
</script>
