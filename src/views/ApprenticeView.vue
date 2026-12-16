<script setup lang="ts">
import "@/styles/pages/apprentice.css";
/**
 * 收徒 —— 后台游历的 idle 层。弟子离线跑腿,按墙钟走工,归来带回资材。
 *
 * 结算与产出在 core/apprenticeService(纯)、stores/apprentice(入账编排)。
 * 本页只做:展示弟子与在途任务、派活、收徒、一拍 collectFinished。
 */
import { computed, onMounted, onUnmounted, ref } from "vue";
import { useApprenticeStore, type ApprenticeReap } from "@/stores/apprentice";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import {
  APPRENTICE_TASKS,
  APPRENTICE_MAX_LEVEL,
  APPRENTICE_QUALITY_BONUS,
  APPRENTICE_TALENT_BONUS,
  BOND_TITLES,
  BOND_TRUECODE_MIN,
  apprenticeDef,
  apprenticeSlots,
  bondTitle,
  taskDef,
  type ApprenticeSpec,
} from "@/data/apprentices";
import {
  apprenticeDispatchPlan,
  apprenticeOverview,
  apprenticeRoster,
  apprenticeRecruitCost,
  apprenticeSpoils,
  apprenticeTaskProgress,
  apprenticeTaskSeconds,
  apprenticeReapText,
  type DispatchNeedStock,
  type OwnedApprentice,
} from "@/core/apprenticeService";
import { pillDef } from "@/data/pills";
import { qualityDef } from "@/data/qualities";
import { RESOURCE_LABELS } from "@/data/resourceNames";
import { formatCountdown, formatGN } from "@/utils/format";
import { toNum } from "@/utils/gnum";
import { notify } from "@/core/notify";
import FolioPageHeader from "@/components/common/FolioPageHeader.vue";
import LedgerPulse from "@/components/common/LedgerPulse.vue";
import LedgerTally from "@/components/common/LedgerTally.vue";
import GameIcon from "@/components/common/GameIcon.vue";
import ProgressBar from "@/components/common/ProgressBar.vue";
import FolioChapterHead from "@/components/common/FolioChapterHead.vue";
import FolioNote from "@/components/common/FolioNote.vue";
import ApprenticeCourt from "@/components/apprentice/ApprenticeCourt.vue";
import InkScene from "@/components/common/InkScene.vue";
import { sceneTerrainOfVolume } from "@/ui/sceneTerrain";

const appr = useApprenticeStore();
const player = usePlayerStore();
const resources = useResourcesStore();

const now = ref(Date.now());
let timer: number | undefined;

/** 弟子归来要有一声:资材不是静默入账的 → 每条通报「XX 归来,带回…」(格式化走共享 apprenticeReapText) */
function announceReaps(reaped: ApprenticeReap[]): void {
  for (const r of reaped)
    notify(`「${r.name}」归来,带回 ${apprenticeReapText(r.spoils)}`, "success");
}

onMounted(() => {
  appr.sync();
  // 离线归来/开页那一拍若有完工,照报 —— 玩家回来不该只知道数变了
  announceReaps(appr.collectFinished(Date.now(), player.major));
  /*
   * 墙钟域,**不走** useGameClock(暂停冻结):弟子按墙钟走工(离线照算),
   * 归来收割与 App.vue 启动那一拍是同一条墙钟口径 —— 重置/导入确认开着的
   * 几分钟里完工的趟,恢复后第一拍照收,不该被游戏钟吞掉。每秒刷的归期
   * 倒计时也随这枚表走(本页是墙钟域,倒计时不随暂停冻结)。
   */
  timer = window.setInterval(() => {
    now.value = Date.now();
    announceReaps(appr.collectFinished(now.value, player.major));
  }, 1000);
});
onUnmounted(() => {
  if (timer !== undefined) window.clearInterval(timer);
});

const slots = computed(() => apprenticeSlots(player.major));
/** 门庭卷首、派发按钮与朱点共用的唯一汇总。 */
const pulse = computed(() => apprenticeOverview(appr.apprentices));
/** 值日簿顺序也在 service 定一次:候差在前,在途按最近归期排。 */
const roster = computed(() => apprenticeRoster(appr.apprentices));
const idleRows = computed(() => roster.value.filter((row) => !row.away));
const awayRows = computed(() => roster.value.filter((row) => row.away));
const rosterGroups = computed(() =>
  [
    { key: "idle", mark: "壹", title: "候差", hint: "可即刻派活", rows: idleRows.value },
    { key: "away", mark: "贰", title: "在途", hint: "按归期先后", rows: awayRows.value },
  ].filter((group) => group.rows.length > 0),
);

const TALENT_MARKS: Record<ApprenticeSpec, string> = {
  herb: "药",
  ore: "矿",
  adventure: "剑",
  seek: "缘",
  study: "悟",
};

const courtNodes = computed(() =>
  roster.value.map(({ apprentice: a }) => {
    const talent = apprenticeDef(a.archId)?.talent ?? "adventure";
    return {
      uid: a.uid,
      mark: TALENT_MARKS[talent],
      idle: !a.task,
      progress: a.task ? apprenticeTaskProgress(a.task, now.value) * 100 : 0,
    };
  }),
);

function secondsLeft(finishAt: number): number {
  return Math.max(0, Math.ceil((finishAt - now.value) / 1000));
}
function send(uid: string, spec: (typeof APPRENTICE_TASKS)[number]["spec"]): boolean {
  return appr.dispatch(uid, spec, Date.now());
}

/**
 * 下一档羁绊称谓与距它的趟数 —— 称谓梯只显「道童→…→真传」的方向,不说清「离下一档还差几趟」;
 * 而真传那档还带跨世之缘(有实际转世收益)的隐藏机制,冲它的人该在达成前就看得见门槛与方向。
 * 返回 null 表示已到真传(封顶,无下一档)。
 */
function bondNext(
  bond: number,
): { name: string; remaining: number; from: number; threshold: number } | null {
  for (const t of BOND_TITLES) {
    if (bond < t.min) {
      const from =
        [...BOND_TITLES].reverse().find((step) => step.min <= bond)?.min ?? BOND_TITLES[0]!.min;
      return { name: t.name, remaining: t.min - bond, from, threshold: t.min };
    }
  }
  return null;
}

function bondProgress(a: OwnedApprentice): number {
  const next = bondNext(a.bond);
  if (!next) return 100;
  const span = next.threshold - next.from;
  return span <= 0 ? 0 : Math.max(0, Math.min(1, ((a.bond - next.from) / span) * 100));
}

/** 收徒成本与槽位 —— 直接问 service 那一处实现(不再在这里算一遍同一式子) */
const recruitCost = computed(() => apprenticeRecruitCost(player.major));
const slotsFull = computed(() => pulse.value.total >= slots.value);
const recruitShort = computed(() =>
  Math.max(0, toNum(recruitCost.value) - toNum(resources.spiritStone)),
);

/** 派活期望产出 —— 由 apprenticeSpoils 现算(倍率读数据层那一份),不与结算双写 */
function taskYield(a: OwnedApprentice, spec: ApprenticeSpec, major = player.major): string {
  const s = apprenticeSpoils(a.archId, spec, major, a.level);
  /*
   * 倍率标签要**两半都写**:天赋匹配与品质加成。
   *
   * 从前只写天赋那一半的倍率 —— 而品质(凡/下/中/上)一直只给名字染色、不进产出,
   * 故那一行看不出品质有任何用。现在品质真进产出了(见 `apprenticeYieldMult`),
   * 标签就得把它也摊开,否则玩家仍是「看到颜色不同、看不出数值不同」。
   *
   * 只在真有加成时写:凡品 + 天赋不匹配时倍率就是 1,写一行「×1.00」只是噪音。
   */
  const def = apprenticeDef(a.archId);
  const talentHit = def?.talent === spec;
  // 类型是完整 Record<QualityId, number>,不必 `?? 1` —— 少配一档编译期就红
  const qualityMult = def ? APPRENTICE_QUALITY_BONUS[def.quality] : 1;
  const tagParts: string[] = [];
  if (talentHit) tagParts.push(`天赋×${APPRENTICE_TALENT_BONUS}`);
  if (qualityMult !== 1) tagParts.push(`品质×${qualityMult.toFixed(2)}`);
  const tag = tagParts.length ? `·${tagParts.join("·")}` : "";
  const parts: string[] = [];
  // 产出一律确定(寻宝取丹是 (level*7)%len 的哈希,无随机)—— 预览与归来通报(apprenticeReapText)
  // 逐位相等,标「~」会让人以为有波动,反倒撒谎;去掉,给确定值
  if (s.herb) parts.push(`灵草 ${s.herb}`);
  if (s.ore) parts.push(`玄铁 ${s.ore}`);
  if (s.dust) parts.push(`器灵尘 ${s.dust}`);
  if (s.wudao) parts.push(`悟道点 ${s.wudao}`);
  if (s.stone) parts.push(`灵石 ${formatGN(s.stone)}`);
  if (s.pillId) parts.push(`${pillDef(s.pillId)?.name ?? s.pillId} ${s.pillCount}`);
  const base = parts.join(" · ");
  return base + tag;
}

function doRecruit(): void {
  const r = appr.recruit(player.major);
  if (r === "full") notify(`槽位已满(${pulse.value.total}/${slots.value}),收不下新弟子`, "warn");
  else if (r === "poor") notify("灵石不足,收徒不成", "warn");
  else if (r === "ok") {
    /*
     * 成功了要有回执 —— 与市场购入同一个形状（三条失败都有话说、成功那条没有）。
     *
     * 玩家花掉一笔灵石，界面上只多出一行弟子。收的**是谁**是他最想知道的
     * （收徒是收藏性质的事，弟子各有天赋），故回执要带上名字，不是一句「收徒成功」。
     *
     * 名字从**刚加进去的那一个**取（`recruit` 把它 push 在末尾），
     * 不重新挑一次 —— 重挑会拿到另一个人的名字。
     */
    const fresh = appr.apprentices[appr.apprentices.length - 1];
    const name = fresh ? (apprenticeDef(fresh.archId)?.name ?? "一名弟子") : "一名弟子";
    notify(`收得弟子「${name}」`, "success");
  }
}

/** 一键派发的库存快照；计划与落库同一拍读取,不另留第二份缺度。 */
const dispatchStock = computed<DispatchNeedStock>(() => ({
  herb: resources.herb,
  ore: resources.ore,
  wudao: resources.wudao,
  dust: resources.dust,
}));
const dispatchPlan = computed(() => apprenticeDispatchPlan(dispatchStock.value));

const DISPATCH_MARKS = {
  herb: "药",
  ore: "矿",
  study: "悟",
  adventure: "历",
} as const;

/** 四门存底的行只铺 core 给的分数;相对缺度与并列态不在这里重判目标。 */
const dispatchNeedRows = computed(() => {
  const top = Math.max(dispatchPlan.value.topScore, Number.EPSILON);
  return dispatchPlan.value.rows.map((row) => ({
    ...row,
    mark: DISPATCH_MARKS[row.spec],
    name: taskDef(row.spec).name,
    tied: dispatchPlan.value.tiedSpecs.includes(row.spec),
    ratio: Math.max(0, Math.min(1, row.score / top)) * 100,
    sourceText: row.resource ? RESOURCE_LABELS[row.resource] : "灵石",
  }));
});

const dispatchLead = computed(() => {
  const target = dispatchPlan.value.target;
  if (target) return `本令调往「${taskDef(target).name}」`;
  const tied = dispatchPlan.value.tiedSpecs.map((spec) => taskDef(spec).name).join("、");
  return tied ? `${tied}同分 · 各就本职` : "各门无差 · 各就本职";
});

/**
 * 「各尽其长」一键派发 —— 按库存读最缺的门,把闲置弟子都派过去。
 * 报结果要照实说:门有分晓就说派去哪个门(调度案同源),无单门胜出(并列)
 * 就退回「各就本职」—— 不许按钮喊「最缺的门」、实际却各自专职,两句话对不上。
 */
function doDispatchAll(): void {
  const idle = appr.apprentices.filter((x) => !x.task);
  if (idle.length === 0) {
    notify("弟子都在路上,无需再派", "info");
    return;
  }
  const target = dispatchPlan.value.target;
  const n = appr.dispatchAllToNeed(Date.now(), dispatchStock.value);
  if (n <= 0) {
    notify("暂无闲置弟子可派", "info");
    return;
  }
  notify(
    target ? `${n} 名弟子已派往「${taskDef(target).name}」` : `${n} 名弟子各就本职`,
    "success",
  );
}
const hasIdle = computed(() => pulse.value.idle > 0);
/** 按钮文案与派发判定同源:有单门胜出报「派去最缺的门」,并列退回「各就本职」 */
const dispatchLabel = computed(() => {
  const target = dispatchPlan.value.target;
  const idle = pulse.value.idle;
  return target
    ? `派闲置 ${idle} 人 · 去「${taskDef(target).name}」`
    : `派闲置 ${idle} 人 · 各就本职`;
});
/** 200% 缩放档可见文案压短;完整决策仍由 aria-label 报出。 */
const dispatchShortLabel = computed(() => {
  const target = dispatchPlan.value.target;
  const idle = pulse.value.idle;
  return target ? `派 ${idle} 人 · ${taskDef(target).name}` : `派 ${idle} 人 · 各就本职`;
});

/** 卷首只报最近一单；逐单归期仍在各自卡上。 */
const nextReturn = computed(() => {
  const at = pulse.value.nextReturnAt;
  if (at === null) return { at, route: "", countdown: "无人在途" };
  const spec = pulse.value.nextReturnSpec;
  const who = roster.value.find((row) => row.away)?.apprentice;
  const name = who ? (apprenticeDef(who.archId)?.name ?? "弟子") : "弟子";
  const task = spec ? taskDef(spec).name : "差事";
  return {
    at,
    route: `${name} · ${task}`,
    countdown: at <= now.value ? "即将归来" : formatCountdown(secondsLeft(at)),
  };
});
const nextReturnText = computed(() =>
  nextReturn.value.at === null
    ? nextReturn.value.countdown
    : `${nextReturn.value.route} ${nextReturn.value.countdown}`,
);

/** 案头令只负责把「这一下会发生什么」提前说清,四门存底紧随其后作依据。 */
const dispatchOrderEyebrow = computed(() => {
  if (pulse.value.total === 0) return "今日调拨 · 门庭空席";
  if (!hasIdle.value) return "今日调拨 · 全员在途";
  return `今日调拨 · ${pulse.value.idle} 人候差`;
});
const dispatchOrderTitle = computed(() => {
  if (pulse.value.total === 0) return "尚无弟子可派";
  return hasIdle.value ? dispatchLabel.value : "弟子都在路上";
});
const dispatchOrderShortTitle = computed(() => {
  if (pulse.value.total === 0) return "尚无弟子";
  return hasIdle.value ? dispatchShortLabel.value : "弟子都在路上";
});
const dispatchOrderNote = computed(() => {
  if (pulse.value.total === 0) return "先在卷首收下一名弟子,候差后再发令。";
  if (!hasIdle.value) return `最近归来 · ${nextReturnText.value}`;
  const target = dispatchPlan.value.target;
  if (!target) return `${dispatchLead.value}；落印后各归本命门。`;
  const row = dispatchNeedRows.value.find((need) => need.spec === target);
  if (!row) return dispatchLead.value;
  if (row.resource === null) {
    return `「${row.name}」走灵石兜底,不耗库存；落印即齐发。`;
  }
  return `${row.sourceText} ${formatGN(row.stock)} · 水位 ${formatGN(row.waterline)} · 四门缺度最高；落印即齐发。`;
});
const dispatchActionLabel = computed(() => {
  if (pulse.value.total === 0) return "待收徒";
  return hasIdle.value ? "落印派发" : "候差已空";
});

const apprenticeLedgerRows = computed(() => [
  {
    id: "idle",
    mark: "待",
    label: "候差",
    value: pulse.value.idle,
    unit: "人",
    detail: hasIdle.value ? "可即刻派发" : "无人在家",
  },
  {
    id: "away",
    mark: "途",
    label: "在途",
    value: pulse.value.away,
    unit: "人",
    /*
     * 没人在外时不再写「无人在途」—— 那两字由 value 的「0 人」已经说尽,
     * 而右边「最近归来」格的主值正是「无人在途」:同一个事实会在首屏出现两遍。
     * 这一格此时该回答的是**玩家能做什么**(派一个出去)。
     */
    detail: pulse.value.away > 0 ? "各按归期回门" : "下一单随时可派",
  },
  {
    id: "next",
    mark: "归",
    label: "最近归来",
    value: nextReturn.value.countdown,
    detail: nextReturn.value.route || "候差者可先派一单",
  },
]);

function taskProgress(a: OwnedApprentice): number {
  return a.task ? apprenticeTaskProgress(a.task, now.value) : 0;
}

function taskTalent(a: OwnedApprentice, spec: ApprenticeSpec): boolean {
  return apprenticeDef(a.archId)?.talent === spec;
}

function qualityText(a: OwnedApprentice): string {
  const q = apprenticeDef(a.archId)?.quality;
  return q ? qualityDef(q).name : "凡品";
}

function talentOf(a: OwnedApprentice): ApprenticeSpec {
  return apprenticeDef(a.archId)?.talent ?? "adventure";
}

function talentText(a: OwnedApprentice): string {
  return taskDef(talentOf(a)).name;
}

/**
 * 差事签只负责选中与展开,真正派出要再按票尾的确认钮。
 *
 * 旧版第二下点同一枚小签就锁人:选中态、任务名与确认动作挤在同一处,换签时
 * 手指一偏就可能把弟子送走。现在说明、真实所得与锁定分钟数都摊在票面上,
 * 确认钮单独一枚;第一次点错只是换签,不会改变在途人数。
 */
const taskTap = ref<string | null>(null); // `${uid}:${spec}`

function taskKey(uid: string, spec: ApprenticeSpec): string {
  return `${uid}:${spec}`;
}

function isTaskOpen(uid: string, spec: ApprenticeSpec): boolean {
  return taskTap.value === taskKey(uid, spec);
}

function selectTask(uid: string, spec: ApprenticeSpec): void {
  const key = taskKey(uid, spec);
  taskTap.value = taskTap.value === key ? null : key;
}

/** 当前展开说明的那一单(跨弟子只开一份;拆 key 是为了让说明行能读回任务名) */
const tappedTask = computed<{ uid: string; spec: ApprenticeSpec } | null>(() => {
  if (!taskTap.value) return null;
  const i = taskTap.value.indexOf(":");
  return { uid: taskTap.value.slice(0, i), spec: taskTap.value.slice(i + 1) as ApprenticeSpec };
});

const selectedTask = computed(() => {
  const pick = tappedTask.value;
  if (!pick) return null;
  const def = taskDef(pick.spec);
  return {
    ...pick,
    def,
    minutes: Math.round(apprenticeTaskSeconds(pick.spec) / 60),
  };
});

function dispatchSelected(a: OwnedApprentice): void {
  const pick = tappedTask.value;
  if (!pick || pick.uid !== a.uid) return;
  if (!send(a.uid, pick.spec)) {
    taskTap.value = null;
    notify("这名弟子已不在候差,或差事已变,请再看一眼值日簿", "warn");
    return;
  }
  taskTap.value = null;
}
</script>

<template>
  <div class="folio-page folio-page--stack stagger-in">
    <FolioPageHeader
      title="门庭有徒"
      :subtitle="`弟子跑腿,资材自来 · 本境 ${slots} 席`"
      back-to="dongfu"
      back-label="返回"
      featured
    >
      <!--
        门庭的底 —— 弟子是**道场里的人事**,按玄枢图「道场」那一卷取景。

        复用 `sceneTerrainOfVolume("estate")`(林麓):那一卷的说明就是
        「家业、人事与周转」—— 弟子正是「人事」这一半。两处同一片天才读得出
        「这一卷的人和这里有关」。

        落法是 backdrop 槽(最底层、不占布局),卷首读数一个字都不动。
        点景只取地面那半:卷首压着「本境 N 席」与收徒价签。
      -->
      <template #backdrop>
        <InkScene
          class="apprentice-masthead__scene"
          :terrain="sceneTerrainOfVolume('estate')"
          marks="ground"
        />
      </template>
      <template #visual>
        <ApprenticeCourt :nodes="courtNodes" :slots="slots" :idle="pulse.idle" :away="pulse.away" />
      </template>

      <template #action>
        <button
          class="btn-ghost min-h-[28px] !px-2 !py-1 whitespace-nowrap text-body tinylens:w-full"
          :disabled="slotsFull || recruitShort > 0"
          @click="doRecruit"
        >
          {{
            slotsFull
              ? `已收满 ${pulse.total}/${slots}`
              : recruitShort > 0
                ? `收徒 · 尚差 ${formatGN(recruitShort)} 石`
                : `收徒 ${formatGN(recruitCost)} 石`
          }}
        </button>
      </template>
    </FolioPageHeader>

    <article class="apprentice-register folio-span-all" data-apprentice-register>
      <!-- 卷首先总账,值日簿随后逐人摊开;一键派发必须是这一块里的第一枚按钮。 -->
      <section
        class="apprentice-register__chapter apprentice-register__chapter--pulse"
        data-apprentice-chapter="pulse"
        data-apprentice-pulse
        :data-apprentice-total="pulse.total"
        :data-apprentice-idle="pulse.idle"
        :data-apprentice-away="pulse.away"
      >
        <FolioChapterHead
          data-apprentice-chapter-head
          index="壹"
          eyebrow="今日门庭"
          title="案头一令"
          hint="先发这一令,再核四门存底"
          :fact="`${pulse.total} / ${slots} 席`"
        />

        <section class="apprentice-order" data-apprentice-order>
          <span class="apprentice-order__seal" aria-hidden="true">令</span>
          <div class="apprentice-order__copy">
            <p class="apprentice-order__eyebrow">{{ dispatchOrderEyebrow }}</p>
            <p class="apprentice-order__title">
              <span class="apprentice-order__title-full">{{ dispatchOrderTitle }}</span>
              <span class="apprentice-order__title-short">{{ dispatchOrderShortTitle }}</span>
            </p>
            <p class="apprentice-order__note">{{ dispatchOrderNote }}</p>
          </div>
          <div class="apprentice-order__action">
            <button
              class="btn-seal apprentice-order__issue"
              data-apprentice-dispatch-all
              :disabled="!hasIdle"
              :aria-label="hasIdle ? dispatchLabel : dispatchOrderTitle"
              @click="doDispatchAll"
            >
              <span>{{ dispatchActionLabel }}</span>
              <span class="apprentice-order__issue-arrow" aria-hidden="true">→</span>
            </button>
            <span class="apprentice-order__action-note">
              {{ hasIdle ? "一令齐发" : "无令可发" }}
            </span>
          </div>
        </section>

        <LedgerPulse
          class="apprentice-pulse"
          headless
          title="案头一令"
          :tally-columns="2"
          :tally-wide-columns="3"
        >
          <template #tallies>
            <LedgerTally
              v-for="row in apprenticeLedgerRows"
              :key="row.id"
              :mark="row.mark"
              :label="row.label"
              :value="row.value"
              :unit="row.unit"
              :detail="row.detail"
              :interactive="false"
              :aria-label="row.id === 'next' ? `最近归来 ${nextReturnText}` : undefined"
              :data-apprentice-idle="row.id === 'idle' ? row.value : undefined"
              :data-apprentice-away="row.id === 'away' ? row.value : undefined"
              :data-apprentice-next-return="row.id === 'next' ? row.value : undefined"
            />
          </template>

          <section class="apprentice-depot" data-apprentice-depot>
            <header class="apprentice-depot__head">
              <span class="apprentice-depot__kicker">四门存底</span>
              <span class="apprentice-depot__lead">{{ dispatchLead }}</span>
            </header>
            <div class="apprentice-depot__rows">
              <article
                v-for="row in dispatchNeedRows"
                :key="row.spec"
                class="apprentice-depot__row"
                :class="{ 'is-target': dispatchPlan.target === row.spec, 'is-tied': row.tied }"
                :data-apprentice-need="row.spec"
                :data-dispatch-target="dispatchPlan.target === row.spec ? '' : undefined"
                :data-dispatch-tied="row.tied ? '' : undefined"
              >
                <span class="apprentice-depot__mark" aria-hidden="true">{{ row.mark }}</span>
                <span class="apprentice-depot__identity">
                  <strong class="apprentice-depot__name">{{ row.name }}</strong>
                  <span class="apprentice-depot__source">
                    {{ row.resource === null ? "灵石兜底" : row.sourceText }}
                  </span>
                </span>
                <span
                  class="apprentice-depot__value tabular"
                  :class="{ 'is-fallback': row.resource === null }"
                >
                  <template v-if="row.resource === null">保底</template>
                  <!--
                    库存与水位线之间**不写裸斜杠** —— 全站其余每一处 `/` 都读作
                    「当前 / 上限」(Lv1/20、1/3 席、10/21 境、16/66),而这里的
                    waterline 是**派差的水位线**:「库存到这条线才算够」,是个目标值。
                    写成「灵草 360/30」会被读成「有 360,上限 30」—— 一个溢出十倍的
                    危险信号,或者干脆读成算错了。而真相是库存充足、毫无问题。

                    这一格正是玩家派差时判断「哪一门缺料」的读数来源,读错就会派错门。
                  -->
                  <template v-else
                    >{{ row.stock }}<small> · 水位 {{ row.waterline }}</small></template
                  >
                </span>
                <span class="apprentice-depot__meter" aria-hidden="true">
                  <span :style="{ width: `${row.ratio}%` }" />
                </span>
                <span class="apprentice-depot__state">
                  {{ dispatchPlan.target === row.spec ? "本令往此" : row.tied ? "同分" : "待调" }}
                </span>
              </article>
            </div>
            <p class="apprentice-depot__note">
              缺度按「水位 ÷(存量 + 1)」现算；寻机缘不参与自动调拨,只能在值日簿逐人点选。
            </p>
          </section>

          <p class="apprentice-pulse__foot">
            四门存底是这一令的依据；落印后各自的本命门类与逐单进度,都摊在下面值日簿里。
          </p>
        </LedgerPulse>
      </section>

      <section
        class="apprentice-register__chapter apprentice-register__chapter--roster apprentice-roster-section"
        data-apprentice-chapter="roster"
      >
        <FolioChapterHead
          data-apprentice-chapter-head
          index="贰"
          title="值日簿"
          :hint="`候差 ${idleRows.length} · 在途 ${awayRows.length} · 在途按归期先后`"
          :fact="`${roster.length} 名弟子`"
        />

        <div class="apprentice-roster" data-apprentice-roster>
          <div v-if="roster.length === 0" class="apprentice-roster__empty">
            <span class="apprentice-roster__empty-seal" aria-hidden="true">庭</span>
            <p>尚无一徒 —— 开局白送一名,或从卷首再收一名。</p>
          </div>

          <section
            v-for="group in rosterGroups"
            :key="group.key"
            class="apprentice-roster__group"
            :data-apprentice-group="group.key"
          >
            <header class="apprentice-roster__group-head">
              <span class="apprentice-roster__group-index tabular">{{ group.mark }}</span>
              <span class="apprentice-roster__group-title text-section">{{ group.title }}</span>
              <span class="apprentice-roster__group-hint">{{ group.hint }}</span>
              <span class="apprentice-roster__group-count tabular">
                {{ group.rows.length }} 人
              </span>
            </header>

            <div class="apprentice-roster__list">
              <article
                v-for="{ apprentice: a, away } in group.rows"
                :key="a.uid"
                class="apprentice-roster__row"
                :data-apprentice-row="a.uid"
                :data-apprentice-status="away ? 'away' : 'idle'"
                :data-apprentice-task-progress="away ? taskProgress(a) : undefined"
              >
                <div class="apprentice-roster__identity flex flex-wrap items-center gap-2">
                  <span class="apprentice-roster__mark" aria-hidden="true">{{
                    TALENT_MARKS[talentOf(a)]
                  }}</span>
                  <span class="apprentice-roster__name text-title font-kai">{{
                    apprenticeDef(a.archId)?.name ?? a.archId
                  }}</span>
                  <span class="apprentice-roster__quality">{{ qualityText(a) }}</span>
                  <span class="apprentice-roster__talent">
                    <GameIcon :name="taskDef(talentOf(a)).icon" :size="12" />
                    本命 · {{ talentText(a) }}
                  </span>
                  <span class="apprentice-roster__level tabular"
                    >Lv{{ a.level }}/{{ APPRENTICE_MAX_LEVEL }}</span
                  >
                  <span class="apprentice-roster__status" :class="away ? 'is-away' : 'is-idle'">{{
                    away ? "在途" : "候差"
                  }}</span>
                </div>

                <p class="apprentice-roster__desc">
                  {{ apprenticeDef(a.archId)?.desc ?? "" }}
                </p>

                <div
                  class="apprentice-roster__bond"
                  :data-apprentice-bond-progress="bondProgress(a)"
                >
                  <span class="apprentice-roster__bond-title"
                    >{{ bondTitle(a.bond) }} · {{ a.bond }} 趟</span
                  >
                  <template v-if="bondNext(a.bond)">
                    <span class="apprentice-roster__bond-next"
                      >距「{{ bondNext(a.bond)!.name }}」{{ bondNext(a.bond)!.remaining }} 趟</span
                    >
                    <span class="apprentice-roster__bond-track" aria-hidden="true">
                      <span :style="{ width: `${bondProgress(a)}%` }" />
                    </span>
                  </template>
                  <span v-else class="apprentice-roster__bond-done">羁绊已至真传</span>
                </div>

                <div v-if="away && a.task" class="apprentice-roster__task">
                  <div class="apprentice-roster__task-head">
                    <span class="apprentice-roster__task-name font-kai">{{
                      taskDef(a.task.spec).name
                    }}</span>
                    <span v-if="taskTalent(a, a.task.spec)" class="apprentice-roster__task-talent"
                      >本命加成</span
                    >
                    <span class="apprentice-roster__task-eta tabular"
                      >归期
                      <span class="countdown-slot">{{
                        formatCountdown(secondsLeft(a.task.finishAt))
                      }}</span></span
                    >
                  </div>
                  <ProgressBar
                    class="apprentice-roster__task-bar"
                    :value="taskProgress(a)"
                    color="var(--color-qing)"
                    :height="4"
                    role="progressbar"
                    :aria-label="`${taskDef(a.task.spec).name}进度`"
                    aria-valuemin="0"
                    aria-valuemax="100"
                    :aria-valuenow="taskProgress(a) * 100"
                  />
                  <p class="apprentice-roster__task-yield">
                    归来可得
                    <span>{{ taskYield(a, a.task.spec, a.task.rewardMajor ?? player.major) }}</span>
                  </p>
                </div>

                <div v-else class="apprentice-roster__dispatch">
                  <p class="apprentice-roster__dispatch-note">
                    遣往 · 先选一枚差事签,看完票面所得再确认
                  </p>
                  <div class="apprentice-task-choice-grid">
                    <button
                      v-for="t in APPRENTICE_TASKS"
                      :key="t.spec"
                      class="apprentice-task-choice"
                      :aria-expanded="isTaskOpen(a.uid, t.spec)"
                      :aria-controls="`apprentice-task-ticket-${a.uid}`"
                      :data-apprentice-talent="taskTalent(a, t.spec) ? '' : undefined"
                      :data-apprentice-selected="isTaskOpen(a.uid, t.spec) ? '' : undefined"
                      :data-apprentice-task-choice="`${a.uid}:${t.spec}`"
                      @click="selectTask(a.uid, t.spec)"
                    >
                      <span
                        class="apprentice-task-choice__icon shrink-0"
                        :class="isTaskOpen(a.uid, t.spec) ? 'text-cinnabar' : 'text-ink-faint'"
                      >
                        <GameIcon :name="t.icon" :size="15" />
                      </span>
                      <span class="min-w-0 flex-1">
                        <span
                          class="apprentice-task-choice__top flex items-baseline justify-between gap-1"
                        >
                          <span class="apprentice-task-choice__name font-kai">{{ t.name }}</span>
                          <span v-if="taskTalent(a, t.spec)" class="apprentice-task-choice__talent"
                            >本命</span
                          >
                          <span class="apprentice-task-choice__time shrink-0 text-note tabular"
                            >{{ Math.round(apprenticeTaskSeconds(t.spec) / 60) }} 分</span
                          >
                        </span>
                        <span class="apprentice-task-choice__yield">{{
                          taskYield(a, t.spec)
                        }}</span>
                      </span>
                      <span class="apprentice-task-choice__arrow" aria-hidden="true">›</span>
                    </button>
                  </div>

                  <div
                    v-if="selectedTask && selectedTask.uid === a.uid"
                    :id="`apprentice-task-ticket-${a.uid}`"
                    class="apprentice-task-ticket"
                    data-apprentice-task-ticket
                  >
                    <header class="apprentice-task-ticket__head">
                      <span class="apprentice-task-ticket__seal" aria-hidden="true">
                        <GameIcon :name="selectedTask.def.icon" :size="15" />
                      </span>
                      <span class="apprentice-task-ticket__identity">
                        <strong class="apprentice-task-ticket__name font-kai">
                          {{ selectedTask.def.name }}
                        </strong>
                        <span class="apprentice-task-ticket__desc">
                          {{ selectedTask.def.desc }}
                        </span>
                      </span>
                      <span class="apprentice-task-ticket__time tabular">
                        锁 {{ selectedTask.minutes }} 分
                      </span>
                    </header>
                    <div class="apprentice-task-ticket__ledger">
                      <p>
                        <span>归来可得</span>
                        <strong>{{ taskYield(a, selectedTask.spec) }}</strong>
                      </p>
                      <p>
                        <span>本命</span>
                        <strong :class="taskTalent(a, selectedTask.spec) ? 'text-cinnabar' : ''">
                          {{
                            taskTalent(a, selectedTask.spec)
                              ? `产额 ×${APPRENTICE_TALENT_BONUS}`
                              : "非本命 · 按基础"
                          }}
                        </strong>
                      </p>
                    </div>
                    <button
                      class="btn-seal apprentice-task-ticket__confirm w-full"
                      data-apprentice-dispatch-confirm
                      @click="dispatchSelected(a)"
                    >
                      遣往「{{ selectedTask.def.name }}」
                    </button>
                    <p class="apprentice-task-ticket__foot">
                      确认后这名弟子会离门 {{ selectedTask.minutes }} 分钟；归期按墙钟走,关页照算。
                    </p>
                  </div>
                </div>
              </article>
            </div>
          </section>
        </div>
      </section>

      <section
        class="apprentice-register__chapter apprentice-register__chapter--rules apprentice-rules-section"
        data-apprentice-chapter="rules"
      >
        <FolioChapterHead
          data-apprentice-chapter-head
          index="叁"
          title="门规"
          hint="界面读数与结算同源"
          :fact="`${slots} 席 · ${APPRENTICE_MAX_LEVEL} 级封顶`"
        />
        <div class="apprentice-rules">
          <!--
            四条门规是**规则解释**,不是此刻的读数。默认收成一行「注」——
            收的是版面,不是内容:点开后四条一字不少。
          -->
          <FolioNote name="apprentice-rules" label="注 · 门规四条">
            <article class="apprentice-rules__item">
              <span class="apprentice-rules__index tabular" aria-hidden="true">壹</span>
              <div>
                <h3 class="apprentice-rules__title">收徒与席位</h3>
                <p class="apprentice-rules__copy">
                  本境开 {{ slots }} 席；价签按当前境界现算,槽满即止。
                </p>
              </div>
            </article>
            <article class="apprentice-rules__item">
              <span class="apprentice-rules__index tabular" aria-hidden="true">贰</span>
              <div>
                <h3 class="apprentice-rules__title">本命天赋</h3>
                <p class="apprentice-rules__copy">
                  本命门类产出 ×{{ APPRENTICE_TALENT_BONUS }},时长仍按任务簿。
                </p>
              </div>
            </article>
            <article class="apprentice-rules__item">
              <span class="apprentice-rules__index tabular" aria-hidden="true">叁</span>
              <div>
                <h3 class="apprentice-rules__title">等级与羁绊</h3>
                <p class="apprentice-rules__copy">
                  每完工一趟升一级(封顶
                  {{ APPRENTICE_MAX_LEVEL }}
                  级),等级越高带回越多；羁绊只记称谓,不另加产出。抵达「真传」({{
                    BOND_TRUECODE_MIN
                  }}
                  趟)后,转世时凝一缕跨世之缘,来世情谊随魂而来。
                </p>
              </div>
            </article>
            <article class="apprentice-rules__item">
              <span class="apprentice-rules__index tabular" aria-hidden="true">肆</span>
              <div>
                <h3 class="apprentice-rules__title">墙钟与归来</h3>
                <p class="apprentice-rules__copy">
                  差事按墙钟走,关闭页面亦照算；归来自动入账,并逐名通报带回之物。
                </p>
              </div>
            </article>
          </FolioNote>
        </div>
      </section>
    </article>
  </div>
</template>
