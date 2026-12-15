<template>
  <article
    class="cultivation-action cultivation-action--breakthrough"
    data-cultivation-action="breakthrough"
  >
    <header class="cultivation-action__head">
      <span class="cultivation-action__mark" aria-hidden="true">关</span>
      <div class="cultivation-action__heading">
        <div class="cultivation-action__title-row">
          <h3 class="cultivation-action__title">破 境</h3>
          <span
            class="cultivation-action__status"
            :class="btInfo.ready ? 'is-ready' : 'is-blocked'"
          >
            {{ btInfo.ready ? "可破" : btInfo.reason }}
          </span>
        </div>
        <!--
          到顶之后不再有「下一境」—— 那时 `targetLabel` 是 null(见 core/breakthrough):
          末境上硬算会被钳回末境自己,拼出「混沌道祖·一层」,而玩家已经在圆满。
        -->
        <p v-if="btInfo.targetLabel" class="cultivation-action__lede">
          下一境 {{ btInfo.targetLabel }} · 成败、代价与此刻能补的筹码都在这一账。
        </p>
        <p v-else class="cultivation-action__lede" data-cultivation-at-apex>
          大道已尽,再无可破之境 —— 而天界与道途、远征与转世,都在这一境之后才真正展开。
        </p>
      </div>
    </header>
    <div class="cultivation-action__body">
      <!--
      天劫步不显示「突破成功率」:那条路根本不掷这个骰子(见 breakthrough.attemptBreakthrough,
      渡劫走 runTribulation 的逐波推演),摆出来只会让人以为还有一个可以堆的概率。
    -->
      <div
        class="cultivation-breakthrough__measures"
        :class="btInfo.needTribulation ? 'is-single' : ''"
      >
        <div v-if="!btInfo.needTribulation" class="cultivation-breakthrough__measure">
          <p class="cultivation-breakthrough__label">进阶成功率(小进阶)</p>
          <p
            class="cultivation-breakthrough__value font-kai tabular"
            :class="btInfo.rate >= 0.7 ? 'text-qing' : 'text-cinnabar'"
          >
            {{ btInfo.rateText }}
          </p>
          <!--
          概率不直观,期望直观:71% 读起来"还行",但它意味着平均要试 1.4 次。
          数值来自 core 的 expectedTries(与 realms.sim 同一个口径),不在这里另算。
        -->
          <p v-if="triesText" class="cultivation-breakthrough__aside tabular">{{ triesText }}</p>
          <!--
            封顶吃掉了多少 —— 只在真的溢出时说。

            基础率 71~95%、封顶 98%,故「天命 + 圆融」这种常见搭配就已经溢出 5 个百分点,
            再叠一炉聚气丹是 13 个点。面板原先只印「98%」,玩家看不出自己为那几个点
            付的天赋位/丹药是白花的 —— 见 `BreakthroughInfo.rateOverflow` 的注释。
          -->
          <p
            v-if="btInfo.rateOverflow > 0"
            class="cultivation-breakthrough__aside cultivation-breakthrough__cap"
            data-breakthrough-cap
          >
            裸算 {{ formatPercent(btInfo.rateRaw, 0) }} · 封顶
            {{ formatPercent(BT_MAX_RATE, 0) }} —— 多出的
            {{ formatPercent(btInfo.rateOverflow, 0) }} 不计
          </p>
        </div>
        <div class="cultivation-breakthrough__measure">
          <p class="cultivation-breakthrough__label">
            {{ btInfo.needTribulation ? "此劫" : "渡劫" }}
          </p>
          <template v-if="tribPlan">
            <p
              class="cultivation-breakthrough__value font-kai tabular"
              :class="PLAN_COLOR[tribPlan.verdict]"
            >
              {{ tribPlan.title }}
            </p>
            <p class="cultivation-breakthrough__aside">
              劫势:{{ verdictLabel(tribPlan.verdict) }}
              <template v-if="tribPlan.risks.length"> · {{ tribPlan.risks[0] }}</template>
            </p>
          </template>
          <!--
            「非大关」只在大关之外成立。到顶时 `tribPlan` 同样为 null,但此时是
            **没有下一关了**,不是"这一关不用渡劫" —— 说「非大关」会与下方那句
            「此乃大关,需渡天劫」当场打架(实测同屏并存)。
          -->
          <p
            v-else-if="player.atMaxRealm"
            class="cultivation-breakthrough__value font-kai text-ink-faint"
          >
            已至尽头
          </p>
          <p v-else class="cultivation-breakthrough__value font-kai text-ink-faint">非大关</p>
        </div>
      </div>
      <!--
        天数可窥 —— 「熟知天界」（600 宿慧）以后**提前**看见下一个大关将遇何劫。

        放在 measure 块**外面**是有意的：那片区域只在 `tribPlan` 存在时渲染，
        而 `tribPlan` 要求 `isMajorStep`（sub 满）—— 那时人已经站在大关前，
        不再是「提前」。真正的提前是**还在小境时就看得见**。

        这一阶此前全仓没有任何落点（`SamsaraStageDef.heavenInsight` 无人读）。
        做法照同一批字段里的 `enemyInsight`：不藏现有信息，只提前给一件
        本来要等到那一境才知道的事 —— 解锁的是时间，不是内容。
      -->
      <p v-if="nextTribPreview" class="cultivation-breakthrough__heaven" data-heaven-insight>
        下一个大关是「{{ nextTribPreview.name }}」：{{ nextTribPreview.desc }}
      </p>

      <!--
        等一天值不值 —— 「哪天渡劫」是一个每局都有的选择，而此前界面上从没说破。

        `rollTribulation` 的种子是 `境界 × 今日天时`，故同一关在今天与明天渡，
        撞上的可能是**两种不同的劫**。而界面此前只报「此劫 · 雷鸣劫」——
        读起来是这个玩家"命里该有雷鸣劫"，而不是"他挑了雷鸣日渡劫"。

        与上面那行「下一个大关」正交，故各占一行：
          天数可窥   跨**境界**（提前几境知道）
          这一行     跨**天时**（同一关，今天 / 以后分别撞什么）
        后者**不需要**任何阶解锁 —— 藏起来只会让人在不知情时撞上最难的那一劫。

        **这一行报的是「等下去值不值」，不是「还有哪几种劫」。**
        第一版就是后者，实测下来它对绝大多数玩家是**误导**:
        天时只把伤害乘 0.92~1.12，而决策档按水位切 —— 21 个境界里 15 个
        无论哪一天渡都掉在同一档(裸身玩家 20 天里档位恒定、把握只差 3~6pp)。
        把三个劫名摆出来像"三选一"，玩家会为了不存在的好处白等一天。
        故改成把两个数摊开:今日把握 X%，等下去最好也才 Y% —— 若同档就直说
        「今日便可一试」。
      -->
      <p v-if="waitPayoff" class="cultivation-breakthrough__heaven" data-wait-payoff>
        <template v-if="waitPayoff.worthWaiting">
          等{{ waitPayoff.bestDay }}天可到「{{ waitPayoff.bestVerdict }}」{{
            percentText(waitPayoff.bestRate)
          }}
          · 今日「{{ waitPayoff.todayVerdict }}」{{ percentText(waitPayoff.todayRate) }}
        </template>
        <template v-else>{{ noPointText }}</template>
      </p>

      <!--
      破境增益 · 此刻在身:小进阶的成功率是谁在顶,突破前一眼见 —— buff→modsText,
      与开炉幕同款(不做两本账);大关不吃此益,故只在非天劫幕亮。
    -->
      <section v-if="!btInfo.needTribulation" class="cultivation-breakthrough__buff">
        <p class="cultivation-breakthrough__label">破境增益 · 此刻在身</p>
        <div v-if="breakthroughBuffRows.length" class="cultivation-breakthrough__buff-rows">
          <p
            v-for="row in breakthroughBuffRows"
            :key="row.buffId"
            class="cultivation-breakthrough__buff-row"
          >
            <span class="font-kai" :class="row.rate > 0 ? 'text-qing' : 'text-cinnabar'">{{
              row.name
            }}</span>
            <span class="tabular text-ink-soft">{{ row.effect }}</span>
          </p>
          <!-- 诚实收口:这条只列「状态」来源 —— 装备/称号/天时等别的源头在大数字里,不在条里重抄 -->
          <p class="cultivation-breakthrough__aside">只列状态来源 —— 装备·名号·天时等见上值</p>
        </div>
        <p v-else class="cultivation-breakthrough__aside">
          此刻身无破境状态 —— 备一味
          <span class="text-qing">破境 · 凝神 · 定心 · 本源归一</span>,成功率即刻见涨
        </p>
      </section>

      <!-- 劫势详情(决意前评估:风险维度 + 建议)→ TribulationPanel,注释与读数群随本体迁入 -->
      <TribulationPanel v-if="tribPlan" :plan="tribPlan" />
      <!--
        到顶就不摊这一笔了:突破不可能发生,「耗灵气多少」与「此乃大关,需渡天劫」
        都是在描述一件不存在的事 —— 后者还会与上面那句「已至尽头」当场打架。
      -->
      <p
        v-if="!player.atMaxRealm"
        data-value-row
        class="cultivation-breakthrough__cost text-body text-ink-soft tabular"
      >
        耗灵气 {{ formatNum(btInfo.qiCost) }}
        <template v-if="btInfo.needTribulation">
          ·
          <span class="text-cinnabar">此乃大关,需渡天劫</span>
        </template>
      </p>
      <!-- 突破不成的真代价也要摊:灵气付了之外,还有修为折损与必发的重伤
         (buffs.ts injury:修速减半、战力大减,需引气静养耗灵气平复)—— 频率≠无代价,
         且不复述「只损修为」那种不完整的账。
         减多少由 buff 本体现算:这里曾读 injury 的 desc,而 desc 现在只写风味 ——
         数值若留在那句风味里,改 mods 之后这行就成了唯一不跟的那处。 -->
      <p v-if="!player.atMaxRealm" class="cultivation-breakthrough__risk tabular">
        突破不成损修为 {{ failLossText }}、身负 <span class="text-cinnabar">重伤</span>({{
          modsText(injuryDef.mods)
        }},持续 {{ injuryDurationText }},可引气静养平复)({{ failLossNote }};首败跬步传承可全免)
      </p>

      <!-- Phase 28 突破准备:静坐调息 / 服聚气丹(无劫突破时,一次性加成) -->
      <section v-if="!btInfo.needTribulation" class="cultivation-breakthrough__prep">
        <div class="cultivation-breakthrough__prep-head">
          <span>突破准备(一次有效)</span>
          <!--
          倒计时一律走 formatCountdown(定宽),不用 formatDuration:
          后者每秒都可能改宽度,这枚胶囊一涨一缩,同一行的其余内容会跟着跳。
        -->
          <span v-if="btInfo.prep.sitting" class="text-qing tabular">
            调息中 ·
            <span class="countdown-slot">{{ formatCountdown(btInfo.prep.remainingSec) }}</span>
          </span>
          <span v-else-if="btInfo.prep.ready" class="text-qing"
            >加成 +{{ formatPercent(btInfo.prep.bonus, 0) }} 就绪</span
          >
        </div>
        <!--
        两个准备选项并排,但 chip-ink 是 nowrap 的胶囊,320px 窄屏放不下两枚
        (实测第二枚右缘到 331px,越界 11px)。故允许换行:宽屏并排、窄屏上下。
      -->
        <div
          v-if="!btInfo.prep.sitting && !btInfo.prep.ready"
          class="cultivation-breakthrough__prep-actions"
        >
          <button type="button" class="cultivation-action__choice" @click="startPrep('meditate')">
            {{ prepMeditate.label }} · {{ Math.round(prepMeditate.duration / 60) }}分钟 +{{
              formatPercent(prepMeditate.bonusRate, 0)
            }}
          </button>
          <button
            type="button"
            class="cultivation-action__choice"
            :disabled="!prepCanPill"
            @click="startPrep('pill')"
          >
            <!--
            付不起时换口「尚差 X 石」(与建筑卡同款,价与加成只在买得起时念全):
            更短才扛得住 200% 缩放档(390 放大一倍只剩 195 CSS px,chips 是 nowrap,
            实测「服用聚气丹 · +5% 尚差 30 石」会把右缘顶到 211px 越界 16px)。
          -->
            <template v-if="prepCanPill"
              >{{ prepPill.label }} · {{ prepPillCost }}石 +{{
                formatPercent(prepPill.bonusRate, 0)
              }}</template
            >
            <template v-else>聚气丹 · 尚差 {{ prepPillShort }} 石</template>
          </button>
        </div>
      </section>
      <button
        class="cultivation-action__primary cultivation-action__primary--breakthrough"
        :class="{ 'is-ready': btInfo.ready }"
        :disabled="!btInfo.ready"
        data-cultivation-primary-action="breakthrough"
        @click="attemptBreakthrough()"
      >
        {{
          btInfo.ready ? (btInfo.needTribulation ? "引 劫 突 破" : "尝 试 突 破") : btInfo.reason
        }}
      </button>
      <!-- 灵气不足是四个字,拦下的却是「还差多少、回够要多久」 —— 补齐直显,别让玩家点开灵气数才看见等待值(与修为 ETA 同款口径) -->
      <QiShortfallNote v-if="btQiBlock" :short="btQiBlock.short" :eta="btQiBlock.eta" />
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useCultivationStore } from "@/stores/cultivation";
import { useUiStore } from "@/stores/ui";
import {
  attemptBreakthrough,
  breakRefundOf,
  breakthroughFailLoss,
  breakthroughInfo,
  expectedTries,
} from "@/core/breakthrough";
import { todayWeather, upcomingWeather } from "@/core/weather";
import { stageAt } from "@/data/samsara";
import { totalInsight } from "@/core/samsaraService";
import { rollTribulation, tribulationKindFor } from "@/core/tribulationDecision";
import { bestDayToBreakThrough, nextTribulationPreview } from "@/ui/heavenInsightPreview";
import { prepareBreakthrough, pillPrepShortfall } from "@/core/earlyGameService";
import { toNum } from "@/utils/gnum";
import {
  currentTribulationPlan,
  currentStatGuard,
  currentTribulationRelief,
  tribulationTargetMajor,
  verdictLabel,
  type TribulationPlan,
} from "@/core/tribulationDecision";
import { BREAKTHROUGH_PREP_OPTIONS } from "@/data/earlyGame";
import { buffDef } from "@/data/buffs";
import { modsText } from "@/data/statNames";
import { BT_LUCK_TO_RATE, INJURY_DURATION } from "@/data/constants";
import { formatCountdown, formatDuration, formatNum, formatPercent } from "@/utils/format";
import { BT_MAX_RATE } from "@/data/constants";
import TribulationPanel from "@/components/cultivation/TribulationPanel.vue";
import QiShortfallNote from "@/components/cultivation/QiShortfallNote.vue";
import { useGameNow } from "@/composables/useGameNow";
import { qiEta } from "@/core/qiEta";

const player = usePlayerStore();
const resources = useResourcesStore();
const cultivation = useCultivationStore();
const ui = useUiStore();

/**
 * 调息倒计时的秒级心跳 —— 本卡此前是全库最后一枚没接的秒表。
 *
 * `breakthroughInfo()` 的 prep 段由 `breakthroughPrepState()` 现算,而那条链只依赖
 * `totalPlaySec`(引擎按 ACTIVE_STAMP_MS=5s 盖章):「调息中 · 03分00秒」的秒针
 * 5 秒才跳 5 格,「加成 +8% 就绪」与突破成功率瓦片同样晚 5 秒才翻。
 * 接 `useGameNow`(1s 心跳、gameNow() 同源 —— 暂停冻结、恢复顺延与
 * shiftTimedState 对 readyAt 的顺延一致):显示与判定仍读同一个时刻函数,
 * 判定链(breakthroughPrepState / attemptBreakthrough)不读它,口径不变。
 */
const nowMs = useGameNow();
const btInfo = computed(() => {
  void nowMs.value;
  return breakthroughInfo();
});
/**
 * 突破按钮的「灵气不足」补齐:reason 只报四字,不报还差多少、回够要多久。
 * 站在按钮前的人不该再点开灵气数字才看见等待值 —— short 与 eta 现算,无 rebound。
 */
const btQiBlock = computed(() => {
  if (btInfo.value.ready || btInfo.value.reason !== "灵气不足") return null;
  /*
   * 算式抽到 `core/qiEta`（第 420 轮）—— 首页那一行也要报同一件事，
   * 两处各写一遍迟早分叉。
   */
  const { short, sec } = qiEta(btInfo.value.qiCost, resources.qi, player.qiRegenPerSec);
  return { short, eta: sec !== null ? `约 ${formatDuration(sec)}` : "当前无回复" };
});

// Phase 28 突破准备:按钮文案/耗时/药价全部来自 BREAKTHROUGH_PREP_OPTIONS,不再在视图里写第二份
const prepMeditate = BREAKTHROUGH_PREP_OPTIONS.find((o) => o.id === "meditate")!;
const prepPill = BREAKTHROUGH_PREP_OPTIONS.find((o) => o.id === "pill")!;
const prepPillCost = prepPill.cost?.stone ?? 0;
const prepCanPill = computed(() => toNum(resources.spiritStone) >= prepPillCost);
// 付不起时直显「尚差 X 石」(与建筑升级同款纪律,短差从药价现算,无第二份魔法数)
const prepPillShort = computed(() => pillPrepShortfall(resources.spiritStone));

function startPrep(option: "meditate" | "pill"): void {
  // 失败臂有意不给 toast:唯一真实失败路(灵石不足)已被按钮置灰 +「尚差 X 石」
  // 内联拦下(与建筑升级同款),meditate 又不花钱恒成功 —— 此前的「灵石不足,
  // 无以备药」在按钮加 disabled 后成了到不了的死路,留着会在未来新失败模式上
  // 报错文案。prepareBreakthrough 返回 false 时安静放行即可。
  if (prepareBreakthrough(option)) {
    ui.toast(option === "meditate" ? "你盘膝入定,静待调息完成" : "丹药入腹,气机已然蓄足", "info");
  }
}

/**
 * 重伤那一行读 buff 本体:desc 现在只写风味(见 data/buffs.ts 文件头),
 * 减多少、减哪几项只有 mods 一处能说。
 */
const injuryDef = buffDef("injury")!;

/**
 * 突破失败**实际**损失多少修为 —— 读结算那一份乘法（`core/breakthrough` 的
 * `breakthroughFailLoss`），不在这里再乘一遍。
 *
 * 此前卡上直接印 `formatPercent(BT_FAIL_EXP_LOSS)`，也就是「裸身」时的 18%，
 * 而「可减免」写在句尾括号里 —— 带着「圆融」天赋或「稳固」词条的人，
 * 真实损失是 16.2% / 14.4% / 12.6%。决策现场该印的是他自己那一份。
 */
const breakRefund = computed(() => breakRefundOf(player.finalStats.mods));
const failLoss = computed(() => breakthroughFailLoss(breakRefund.value));
const failLossText = computed(() => formatPercent(failLoss.value));
/**
 * 减免那一句：返还为 0 时说「无减免」，有则把「减了多少」摊开。
 *
 * 只在**真的有**减免时才报数 —— 裸身玩家读到「破境返还 0%」是噪音，
 * 而那句「可减免」本来就已经说清了这条路的存在。
 */
const failLossNote = computed(() =>
  breakRefund.value > 0
    ? `破境返还 ${formatPercent(breakRefund.value, 0)} 已计入`
    : "破境返还词条可减修为损",
);
/**
 * 伤势时长 —— 与结算弹窗同一个格式化（`formatDuration`）。
 *
 * 此前这里把它拼成「持续 一百五十 秒」（手写的秒数，且中间多一格）；
 * 而同一个失败，结算弹窗写着「伤势 2分30秒」。同一件事两处两种读法。
 *
 * 时长仍引 `INJURY_DURATION` 这一枚共用常量（它与 `buffDef("injury")` 是同一个数，
 * 只是那条判据要求「读常量」而不是「读 buff」）—— 格式化交给 `formatDuration`。
 */
const injuryDurationText = computed(() =>
  formatDuration(Math.min(INJURY_DURATION, injuryDef.durationSec)),
);

// PLAN_COLOR/verdictLabel 只服务瓦片;风险/准备/折算/天时/界膜/道数各群随本体迁入 TribulationPanel
const PLAN_COLOR: Record<TribulationPlan["verdict"], string> = {
  danger: "text-cinnabar",
  hard: "text-amber-ink",
  ok: "text-qing",
  easy: "text-jade",
};
/**
 * 劫势瓦片 —— 刻意**不**读 btInfo:那枚 computed 现在跟着 1s 心跳走,
 * 而 currentTribulationPlan 要整段推演每一波雷(traceTribulation 逐波算伤害)。
 * 「是不是大关」由 player.isMajorStep 直接给,与 btInfo.needTribulation 同源
 * (见 breakthrough.ts 的 needTribulation = isMajorStep),值守恒不靠副产物。
 */
/*
 * 到顶之后不再有「这一劫」—— 末境圆满时 `isMajorStep` 仍为真(sub 已满),若不拦,
 * 上面那张劫势账会照算一份**永远不会来的天劫**:玩家已经站在大道尽头,
 * 界面却在评估下一关的劫型、道数与风险。
 *
 * `currentTribulationPlan` 的返回类型不可为空,故这道闸在调用方 —— 与本卡其余
 * 「到顶改口」的地方(`btInfo.targetLabel` 为 null)同一条口径。
 */
const tribPlan = computed(() =>
  !player.atMaxRealm && player.isMajorStep ? currentTribulationPlan(player) : null,
);

/**
 * 下一个大关将遇何劫 —— 只在「熟知天界」以后给（`heavenInsight`）。
 *
 * 「下一个大关」是**还没到达的那一关**，不是「此刻正要渡的那一关」。
 * 前者才是「提前」：还在小境（sub < 9）的玩家也想知道自己再过几境要撞什么，
 * 而那一屏本来只有「非大关」三个字。
 *
 * 不能复用 `currentTribulationPlan` 的目标境 —— 它的口径是
 * `isMajorStep ? major + 1 : major`，那是「此刻这一劫打的是哪一境」。
 * 在小境上直接用它，会指向**已经走过的这一境**。
 *
 * 小境与大关两种情况，下一个大关都是 `major + 1`，语义却不同，故直接写清楚。
 * 到顶时由 `rollTribulation` 之外的守卫给 null（见 `heavenInsightPreview`）。
 */
const nextTribPreview = computed(() => {
  if (!stageAt(totalInsight()).heavenInsight) return null;
  /*
   * 到顶之后没有「下一个大关」—— `nextTribulationPreview` 的注释早写明
   * 「到顶时调用方传 null」,而这里此前没传:`major + 1` 越界又被钳回末境,
   * 于是终局玩家看到「下一个大关是某劫」,而那个大关不存在。
   */
  if (player.atMaxRealm) return null;
  return nextTribulationPreview(true, rollTribulation(player.major + 1), player.major + 1);
});

/** 把握读数 —— 界面上只出现这一种写法,避免同屏两种百分比口径 */
const percentText = (rate: number): string => formatPercent(rate, 0);

/**
 * 「择日无益」整句 —— 写成**一个** computed 而不是模板里两段插值。
 *
 * 两段插值会在中间留一个换行,渲染成「， 再等」那种多余空格(实测踩过)。
 * 一句话就该是一个字符串。
 */
const noPointText = computed(() => {
  const w = waitPayoff.value;
  if (!w) return "";
  return `择日无益 · 今日「${w.todayVerdict}」${percentText(w.todayRate)}，再等 ${w.horizonDays} 天最好也只到${percentText(w.bestRate)}`;
});

/**
 * 等一天值不值 —— 「同一关，今天渡与过几天渡，值不值得等」。
 *
 * 这行与 `nextTribPreview` 正交，故各算各的：
 *   那一行跨**境界**（下一大关是什么劫，需要 600 宿慧解锁）
 *   这一行跨**天时**（这一关今天 / 以后分别撞什么，人人都看得见）
 *
 * **只在 `isMajorStep` 亮**。小境上并没有「此刻这一劫」，写「此劫」是假的；
 * 而「哪天渡劫」这个选择也只在人真站到大关前时才成立。小境玩家想知道
 * 下一大关撞什么，那条由「天数可窥」回答（跨境界），不是这一行的事。
 *
 * 「以后」取 `upcomingWeather` 的预告 —— 与首页那一行明日预告同源，
 * 不在这里另算天时。把握由 `bestDayToBreakThrough` 走 `buildTribulationPlan`
 * 算 —— 与「此劫」那一格、与真正的结算同一个函数，不做两本账。
 *
 * 灵根解法与三维折算照 `currentTribulationPlan` 的口径传进去:
 * 少传一样,这一行的把握就会与旁边「此劫」那一格对不上 —— 同屏两个数打架,
 * 比不给数更糟。
 */
const waitPayoff = computed(() => {
  if (player.atMaxRealm || !player.isMajorStep) return null;
  /*
   * 走 `tribulationTargetMajor` 而不是内联 `player.major + 1` —— 这里虽然被上面的
   * 守卫限定了"必是大关"，两者等价，但同一个语义只写一遍，别处改了这个数就跟着改。
   */
  const targetMajor = tribulationTargetMajor(player);
  /*
   * 天时也要按**目标境**取，不是按当前的 player.major。
   *
   * 界域池按 major 分（人间 9 条 / 仙界 3 条 / 神界 3 条 / 混沌 3 条），跨界三步
   * （8→9、13→14、17→18）上两者会落进不同池：按 player.major 取时，「今日」用的是
   * 旧界的今日天时、未来六天也全是旧界的天时，而「此劫」与结算都按目标界。
   * 同一屏两行报两套天时，玩家会为旧界才有的天时白等。
   * 这与 TribulationPanel 的 tribTargetMajor 是同一条口径（见 tribPanelWeatherMajor.spec）。
   */
  const todayId = todayWeather(targetMajor).id;
  // 第一条是今天：只去掉它，不能再按 id 过滤（重复天时会把后面的日子提前，D9）
  const future = upcomingWeather(6, targetMajor)
    .map((w) => w.id)
    .slice(1);
  const kind = rollTribulation(targetMajor);
  return bestDayToBreakThrough(
    targetMajor,
    player.finalStats.mods,
    currentTribulationRelief(player, kind),
    todayId,
    future,
    currentStatGuard(player),
    // 未来日劫型可能变，灵根解法要按当日劫型算（D8）
    (weatherId) => currentTribulationRelief(player, tribulationKindFor(targetMajor, weatherId)),
  );
});

/**
 * 破境增益 · 此刻在身 —— 小进阶的成功率读 breakthroughRate,读数只是结果;
 * 谁在顶、顶多少,突破前一眼见(遍历 activeBuffs 的面,文案走 modsText,与开炉幕同款)。
 * 大关天劫不吃此事,整条只在非天劫幕亮(模板 v-if 于此)。
 */
const breakthroughBuffRows = computed(() => {
  const rows: { buffId: string; name: string; rate: number; effect: string }[] =
    cultivation.activeBuffs
      .map(({ def }) => {
        const face = Object.fromEntries(
          Object.entries(def.mods ?? {}).filter(([k]) => k === "breakthroughRate" || k === "luck"),
        );
        // luck 也按实判口径折进成功率(+luck*0.05,见 breakthrough.ts 的 rate)
        const rate =
          ((face as import("@/types").StatMods).breakthroughRate ?? 0) +
          ((face as import("@/types").StatMods).luck ?? 0) * BT_LUCK_TO_RATE;
        return rate !== 0
          ? {
              buffId: def.id,
              name: def.name,
              rate,
              effect: modsText(face as import("@/types").StatMods),
            }
          : null;
      })
      .filter(
        (x): x is { buffId: string; name: string; rate: number; effect: string } => x !== null,
      );
  // 天时也真吃小进阶成功率(breakthrough.ts 的 rate 并入 weatherMods),露进破境幕 —— 与渡劫幕同标准
  const wFace: import("@/types").StatMods = Object.fromEntries(
    Object.entries((todayWeather(player.major).mods ?? {}) as import("@/types").StatMods).filter(
      ([k]) => k === "breakthroughRate" || k === "luck",
    ),
  );
  const wRate = (wFace.breakthroughRate ?? 0) + (wFace.luck ?? 0) * BT_LUCK_TO_RATE;
  if (wRate !== 0) {
    rows.push({
      buffId: "weather",
      name: `天时·${todayWeather(player.major).name}`,
      rate: wRate,
      effect: modsText(wFace),
    });
  }
  return rows;
});

/** 成功率旁边的「平均约 N 次」—— 必成时不说「平均」 */
const triesText = computed(() => {
  const n = expectedTries(btInfo.value.rate);
  return n === null ? "" : `平均约 ${n} 次`;
});
</script>
