/**
 * 收徒 store —— 已收弟子与他们的游历任务(持久化,须带 sanitize)。
 *
 * 任务按墙钟走(不存跑腿时钟,完工只看 finishAt 是否已过),离线归来、或打开界面
 * 一拍 collectFinished 即收割。产出由 core/apprenticeService 纯算,这里只管入账。
 */
import { defineStore } from "pinia";
import { saveReader } from "@/core/singleWriter";
import { ref } from "vue";
import { persistConfig } from "@/utils/storage";
import { rng } from "@/utils/random";
import { useResourcesStore } from "@/stores/resources";
import { usePlayerStore } from "@/stores/player";
import { herbGradeOfMajor } from "@/data/herbGrades";
import { acquirePill } from "@/core/progress";
import {
  APPRENTICE_MAX_LEVEL,
  APPRENTICE_TASKS,
  APPRENTICES,
  BOND_TRUECODE_MIN,
  STARTER_APPRENTICE,
  apprenticeDef,
  apprenticeSlots,
  type ApprenticeSpec,
} from "@/data/apprentices";
import { MAX_MAJOR } from "@/data/realms";
import {
  apprenticeRecruitCost,
  apprenticeSpoils,
  apprenticeTaskSeconds,
  taskDone,
  dispatchAllToNeed as planDispatchAll,
  type DispatchNeedStock,
  type OwnedApprentice,
  type TaskSpoils,
} from "@/core/apprenticeService";
import { asArray, asNonNegInt } from "@/utils/saveShape";

/** 一趟归来的尾账:带弟子名,界面据此通报「XX 归来,带回…」 */
export interface ApprenticeReap {
  name: string;
  spec: ApprenticeSpec;
  spoils: TaskSpoils;
}

let seq = 0;
function nextUid(): string {
  seq += 1;
  return `apt_${Date.now().toString(36)}_${seq.toString(36)}`;
}

function isSpec(v: unknown): v is ApprenticeSpec {
  return v === "herb" || v === "ore" || v === "adventure" || v === "seek" || v === "study";
}

function clampLevel(v: unknown): number {
  // 非负整数 → 至少 1 → 封顶(与 asNonNegInt 同面,收徒等级别另写一份取整)
  return Math.min(APPRENTICE_MAX_LEVEL, Math.max(1, asNonNegInt(v, 1)));
}

function clampBond(v: unknown): number {
  return Math.max(0, asNonNegInt(v, 0));
}

/** 跨世之缘只对「真传(最高羁绊位阶)」开放,封顶到其阈值不越界 */
function clampKarma(v: unknown): number {
  return Math.min(BOND_TRUECODE_MIN, Math.max(0, asNonNegInt(v, 0)));
}

/**
 * 一趟任务的最长合法时长 —— 由数据表现算（改表不撒谎）。
 * `dispatch` 只写 `startAt + 本门标准时长`，故归期超过 `startAt + MAX_TASK_MS`
 * 的档必是坏档（给它补上限时也不用另抄一份数字）。
 */
const MAX_TASK_MS = Math.max(...APPRENTICE_TASKS.map((t) => t.seconds)) * 1000;

/** 把一趟产出入账到资源/背包 */
function applySpoils(spoils: TaskSpoils, originMajor?: number): void {
  const resources = useResourcesStore();
  // 灵草按**出发境界**定品(与 offline 的「按产地定品」同口径):addSmall 会落到当前
  // 境界那档,离线升境再归来时,弟子带回的旧界草会堆进新界档,与原产地账脱节
  if (spoils.herb)
    resources.grantHerbs(
      spoils.herb,
      originMajor != null ? herbGradeOfMajor(originMajor) : undefined,
    );
  if (spoils.ore) resources.addSmall("ore", spoils.ore);
  if (spoils.dust) resources.addSmall("dust", spoils.dust);
  if (spoils.wudao) resources.addSmall("wudao", spoils.wudao);
  if (spoils.stone) resources.addStone(spoils.stone);
  if (spoils.pillId && spoils.pillCount) acquirePill(spoils.pillId, spoils.pillCount);
}

export const useApprenticeStore = defineStore(
  "apprentice",
  () => {
    const apprentices = ref<OwnedApprentice[]>([]);
    /** 跨世之缘:真传弟子转世后凝成的一丝缘(一次性,新世 starter 携带后清零) */
    const rebirthKarma = ref(0);

    /** 存档修复:弟子逐位修形,坏位整位丢弃;任务形状不对就当作闲置 */
    function sanitize(): void {
      rebirthKarma.value = clampKarma(rebirthKarma.value);
      const clean: OwnedApprentice[] = [];
      /** 已收下的 uid —— dispatch 按 uid 认人、界面 `:key` 也用它，撞车就是坏档 */
      const seen = new Set<string>();
      for (const raw of asArray<unknown>(apprentices.value)) {
        if (!raw || typeof raw !== "object" || !("archId" in raw)) continue;
        const archId = raw.archId;
        if (typeof archId !== "string" || !apprenticeDef(archId)) continue;
        /*
         * 同 uid 只留首条（B73）：`dispatch(uid)` 用 find 认人、界面 `:key="a.uid"`，
         * 两行同 uid 时第二人此后永远派不出去、两张卡挤在同一个 key 上。
         * 缺 uid 的位补一个新号（正常写入不会缺，只有手改/旧客户端档会）。
         * **同 archId 不去重**：`recruit` 的池子排除已收原型、starter 只由 sync 送一次，
         * 正常写入口不产生同原型第二人；但 uid 不同就是两份独立家业，修形不替玩家删。
         */
        let uid = "uid" in raw && typeof raw.uid === "string" && raw.uid ? raw.uid : "";
        if (uid && seen.has(uid)) continue;
        if (!uid) {
          do {
            uid = nextUid();
          } while (seen.has(uid));
        }
        seen.add(uid);
        const level = clampLevel("level" in raw ? raw.level : 1);
        const bond = clampBond("bond" in raw ? raw.bond : 0);
        const karmaInherited = Math.min(
          bond,
          Math.max(0, asNonNegInt("karmaInherited" in raw ? raw.karmaInherited : 0, 0)),
        );
        let task: OwnedApprentice["task"] = null;
        if ("task" in raw && raw.task && typeof raw.task === "object") {
          const t = raw.task as {
            spec?: unknown;
            startAt?: unknown;
            finishAt?: unknown;
            rewardMajor?: unknown;
          };
          if (isSpec(t.spec) && Number.isFinite(t.startAt) && Number.isFinite(t.finishAt)) {
            const rm = "rewardMajor" in t ? t.rewardMajor : undefined;
            const startAt = Math.max(0, Math.floor(t.startAt as number));
            let finishAt = Math.max(0, Math.floor(t.finishAt as number));
            /*
             * 归期与出发时刻必须自洽（B74）。`dispatch` 写的永远是
             * `startAt + 本门标准时长`，故坏档只有两种：
             *
             * · `finishAt ≤ startAt`（倒序/零时长）→ 按**本门标准时长**重排，而不是坍成
             *   `finishAt = startAt` 的零时长任务 —— 后者一读档就判完工，坏档变成
             *   白拿一趟。重排后它仍是一趟有头有尾的任务：startAt 在过去则本就该
             *   跑完（下一拍收割正是这趟的账），startAt 在未来则照常等。
             * · `finishAt > startAt + MAX_TASK_MS`（归期超长）→ 夹回「最长一趟」，
             *   否则 `finishAt: 1e15` 会把一名弟子锁上数十年。
             *
             * 正常档是 `startAt + 现有标准时长 ≤ MAX_TASK_MS`，逐字段不变。
             */
            if (finishAt <= startAt) finishAt = startAt + apprenticeTaskSeconds(t.spec) * 1000;
            else finishAt = Math.min(finishAt, startAt + MAX_TASK_MS);
            task = {
              spec: t.spec,
              startAt,
              finishAt,
              /*
               * 出发境界是**收割时的结算境界**（`apprenticeSpoils` 的
               * `stoneByTier(major, 3 + level)` 按它指数放大），合法值域就是
               * `[0, MAX_MAJOR]` —— 正常写入口 `dispatch` 记的是
               * `usePlayerStore().major`，本来就落在里面。
               *
               * 此前只判有限：导入档（门槛只要求 player/game 是对象）写
               * `rewardMajor: 1e9`，修形后原样保留，一趟冒险归来把灵石抬到
               * `e≈2.8e8`、`toNum()` 直接 Infinity。负值则被 `stoneByTier` 静默
               * 夹成第一档，同一枚字段两种账。与 F8（负等级倒赚）、F29（负价买货
               * 进账）同族：坏档不许凭空造资源，修形要把它夹回境界域。
               */
              rewardMajor:
                typeof rm === "number" && Number.isFinite(rm)
                  ? Math.max(0, Math.min(MAX_MAJOR, Math.floor(rm)))
                  : undefined,
            };
          }
        }
        clean.push({
          uid,
          archId,
          level,
          bond,
          task,
          ...(karmaInherited > 0 ? { karmaInherited } : {}),
        });
      }
      apprentices.value = clean;
    }

    /**
     * 无弟子则白送一名入门弟子(让这功能一开局就看得见摸得着),仅此一次。
     * 若上一世凝有跨世之缘(真传),starter 带着这份羁绊入场,随后清零 —— 一次性携带,不每世重演。
     */
    function sync(): void {
      // 只读页不白送弟子、不消耗跨世之缘 —— 那笔账进不了档,缘却已经扣掉了
      if (saveReader.value) return;
      if (apprentices.value.length === 0) {
        apprentices.value = [
          {
            uid: nextUid(),
            archId: STARTER_APPRENTICE,
            level: 1,
            bond: rebirthKarma.value,
            ...(rebirthKarma.value > 0 ? { karmaInherited: rebirthKarma.value } : {}),
            task: null,
          },
        ];
        rebirthKarma.value = 0;
      }
    }

    /** 收割所有已完工的弟子,return 尾账(带弟子名)供界面报「弟子归来,带回…」 */
    function collectFinished(now: number, major: number): ApprenticeReap[] {
      // 只读页不收割:弟子归来的资材会进内存,但这一页永远不落盘
      if (saveReader.value) return [];
      const reaped: ApprenticeReap[] = [];
      for (const appr of apprentices.value) {
        if (!taskDone(appr, now)) continue;
        const spec = appr.task!.spec;
        // 按**出发档**结算:派出去时锁的境界才这趟的账;老档无 rewardMajor 才退回当前 major
        const rewardMajor = appr.task!.rewardMajor ?? major;
        const spoils = apprenticeSpoils(appr.archId, spec, rewardMajor, appr.level);
        applySpoils(spoils, rewardMajor);
        appr.level = Math.min(APPRENTICE_MAX_LEVEL, appr.level + 1);
        appr.bond += 1;
        appr.task = null;
        reaped.push({ name: apprenticeDef(appr.archId)?.name ?? appr.archId, spec, spoils });
      }
      return reaped;
    }

    /** 派一名闲置弟子去跑一趟;忙着的、找不到的都派不动 */
    function dispatch(uid: string, spec: ApprenticeSpec, now: number): boolean {
      const appr = apprentices.value.find((x) => x.uid === uid);
      if (!appr || appr.task) return false;
      appr.task = {
        spec,
        startAt: now,
        finishAt: now + apprenticeTaskSeconds(spec) * 1000,
        rewardMajor: usePlayerStore().major,
      };
      return true;
    }

    /** 一键「各尽其长」:把所有闲置弟子派到当前最缺的门(目标无差别则各自专职) */
    function dispatchAllToNeed(now: number, stock: DispatchNeedStock): number {
      const idle = apprentices.value
        .filter((x) => !x.task)
        .map((x) => ({ uid: x.uid, talent: apprenticeDef(x.archId)?.talent ?? "adventure" }));
      let n = 0;
      for (const { uid, spec } of planDispatchAll(idle, stock)) {
        if (dispatch(uid, spec, now)) n += 1;
      }
      return n;
    }

    /** 收一名新弟子;槽满或灵石不够则不成 */
    function recruit(major: number): "full" | "poor" | "ok" {
      if (apprentices.value.length >= apprenticeSlots(major)) return "full";
      const owned = new Set(apprentices.value.map((a) => a.archId));
      const pool = APPRENTICES.filter((x) => x.id !== STARTER_APPRENTICE && !owned.has(x.id));
      if (pool.length === 0) return "full";
      const cost = apprenticeRecruitCost(major);
      if (!useResourcesStore().spendStone(cost)) return "poor";
      apprentices.value.push({
        uid: nextUid(),
        archId: rng.pick(pool).id,
        level: 1,
        bond: 0,
        task: null,
      });
      return "ok";
    }

    /**
     * 转世清零:弟子是今生观中家业,随皮囊散去;新世由 sync() 补送 starter。
     * 只取最高那名的羁绊,且仅「真传(满位阶)」凝成跨世之缘(封顶到真传位阶不越界);
     * 弟子本体不复活,只落 rebirthKarma 这一丝「老仆相寻」的缘。
     */
    function resetForRebirth(): void {
      /*
       * 继承来的那一截羁绊不算本世教出的真传（B4）：否则 starter 一开局就带 100，
       * 未派一活再转世又凝 100，每世重演。
       */
      let max = 0;
      for (const appr of apprentices.value) {
        max = Math.max(max, appr.bond - (appr.karmaInherited ?? 0));
      }
      const condensed = max >= BOND_TRUECODE_MIN ? BOND_TRUECODE_MIN : 0;
      /*
       * 本世没进过门庭（转世后 sync 未跑、弟子仍为空）时，上一世凝下的缘还没被
       * starter 带走，不能在这里覆盖成 0（B5）。
       */
      if (apprentices.value.length === 0) {
        // 保留原 rebirthKarma；本世没有新弟子自然也没有新缘
      } else {
        rebirthKarma.value = condensed;
      }
      apprentices.value = [];
    }

    return {
      apprentices,
      rebirthKarma,
      sanitize,
      sync,
      collectFinished,
      dispatch,
      dispatchAllToNeed,
      resetForRebirth,
      recruit,
    };
  },
  { persist: persistConfig("apprentice") },
);
