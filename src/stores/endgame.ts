/** 真仙终局状态 —— 道途 / 道源 / 战绩 / 道痕 / 远征进行时 */
import { defineStore } from "pinia";
import { computed, ref } from "vue";
import type {
  CelestialWorldDef,
  DaoMark,
  DaoPathId,
  MarkReplay,
  StatMods,
  WorldRunState,
} from "@/types";
import { persistConfig } from "@/utils/storage";
import { mergeMods } from "@/core/statsCalc";
import { STAR_FAVOR_REWARD_MULT } from "@/core/astronomy";
import {
  EXPEDITION_GUARDIAN_LAYER,
  EXPEDITION_ROUTE_LAYERS,
  celestialWorldDef,
  daoPathDef,
} from "@/data/endgame";
import { SOUL_GRADES, SOUL_SLOTS, soulMods as soulModsOf, type SoulInstance } from "@/data/souls";
import {
  asArray,
  asFiniteNumber,
  asNonNegInt,
  asNumberRecord,
  asObjectOrNull,
  asRecordOf,
  asStringArray,
} from "@/utils/saveShape";

export interface TrialRecord {
  clears: number;
  /** 最少总回合(越少越好) */
  bestRounds: number;
}

/** 路线远征进行时(可跨会话续行) */
export const MAX_MARKS = 60;

/**
 * 道痕的忆战快照 —— 只收**消费侧读得下去**的形状。
 *
 * `replayMark` 直接进 `snapFromReplay`：它按 `r.artifacts.map(...)` 取法宝、按
 * `r.attack/defense/maxHp/speed` 重打当年那一场。坏档里 `replay` 只要缺其中任何
 * 一项（`{}` / `{artifacts:[]}` / 非对象），点「忆战」就抛 TypeError（F37）。
 * 修形口径与历世归档 / 道侣待决指针一致：认不出的整栏丢掉，保留道痕本身；
 * 界面据此退回「此痕年代久远，战况已不可考」。
 */
function sanitizeMarkReplay(raw: unknown): MarkReplay | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Partial<MarkReplay>;
  const gnumLike = (v: unknown): boolean => {
    if (!v || typeof v !== "object") return false;
    const g = v as { m?: unknown; e?: unknown };
    return (
      typeof g.m === "number" &&
      Number.isFinite(g.m) &&
      typeof g.e === "number" &&
      Number.isFinite(g.e)
    );
  };
  if (!r.mods || typeof r.mods !== "object" || Array.isArray(r.mods)) return undefined;
  if (!gnumLike(r.attack) || !gnumLike(r.defense) || !gnumLike(r.maxHp)) return undefined;
  if (typeof r.speed !== "number" || !Number.isFinite(r.speed)) return undefined;
  if (!Array.isArray(r.skills) || r.skills.some((s) => !s || typeof s !== "object"))
    return undefined;
  if (!Array.isArray(r.artifacts)) return undefined;
  if (
    r.artifacts.some(
      (a) =>
        !a ||
        typeof a !== "object" ||
        typeof a.defId !== "string" ||
        typeof a.level !== "number" ||
        !Number.isFinite(a.level),
    )
  )
    return undefined;
  return raw as MarkReplay;
}

/**
 * 坏档虚界 —— 天界页与远征预估会直接读 `foes` / `routes` / `guardian` / `ruleText`：
 * `voidWorld = {}` 能让 `voidWorld.foes.map` 与 `expeditionForecastFoes` 在渲染 / 预估
 * 时抛 `reading '0'` / `reading 'map'`（F38）。虚界只可能由生成器产出一个完整世界，
 * 故形状不全一律作废（返回 null，界面回到「虚门待窥」），settle 侧不用再防御。
 * 生成的 `id` 恒为 "void"；认不得的 id 不能冒充虚界。
 */
function sanitizeVoidWorld(raw: unknown): CelestialWorldDef | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const w = raw as CelestialWorldDef;
  if (w.id !== "void" || typeof w.name !== "string" || !w.name) return null;
  if (typeof w.seal !== "string" || typeof w.desc !== "string") return null;
  if (
    !Number.isFinite(w.anchorTier) ||
    !Number.isFinite(w.entryCost) ||
    !Number.isFinite(w.rewardDaoSource) ||
    !Number.isFinite(w.fights) ||
    w.fights <= 0 ||
    !Number.isFinite(w.healBetweenPct)
  )
    return null;
  if (!Array.isArray(w.ruleText) || w.ruleText.length === 0) return null;
  if (w.ruleText.some((line) => typeof line !== "string")) return null;
  if (!w.rules || typeof w.rules !== "object" || Array.isArray(w.rules)) return null;
  if (!Array.isArray(w.foes) || w.foes.length === 0) return null;
  if (w.foes.some((f) => !f || typeof f !== "object" || typeof f.name !== "string")) return null;
  if (
    !w.guardian ||
    typeof w.guardian !== "object" ||
    typeof w.guardian.name !== "string" ||
    !Array.isArray(w.guardian.skills)
  )
    return null;
  if (!Array.isArray(w.routes) || w.routes.length !== EXPEDITION_ROUTE_LAYERS) return null;
  for (const row of w.routes) {
    if (!Array.isArray(row) || row.length < 2) return null;
    for (const n of row) {
      if (!n || typeof n !== "object" || !n.foe || typeof n.foe.name !== "string") return null;
    }
  }
  return { ...w, starTied: w.starTied === true ? true : undefined };
}

export const useEndgameStore = defineStore(
  "endgame",
  () => {
    /** 本世道途(转世后重选) */
    const daoPath = ref<DaoPathId | null>(null);
    /** 道源:跨世永存的终局资粮 */
    const daoSource = ref(0);
    const worldClears = ref<Record<string, number>>({});
    const trialRecords = ref<Record<string, TrialRecord>>({});
    const marks = ref<DaoMark[]>([]);
    /** 进行中的路线远征(null = 无) */
    const worldRun = ref<WorldRunState | null>(null);
    /** 当前虚界(程序化生成、裁判过审的世界;id 恒为 'void') */
    const voidWorld = ref<CelestialWorldDef | null>(null);
    /** 今日天道完成日(day number;跨世保留) */
    const dailyDoneDay = ref<number | null>(null);
    /** 修行节点(Phase 28):跨世不灭的「首次」历史 */
    const milestones = ref<{ id: string; life: number; at: number }[]>([]);
    /** 极限纪录(Phase 28):只与过去的自己比 */
    const records = ref<Record<string, { value: number; life: number; note: string }>>({});

    // Phase 30.9 道源/道果认知:一次性教学标记(终局导览 / 道果解释 / 资源说明已阅)
    const endgameTutorialSeen = ref(false);
    const daoFruitTutorialSeen = ref(false);
    const resourceDialogSeen = ref(false);
    /** 器魂:凡器在天界的形意。持有池 + 已装配(至多 SOUL_SLOTS 枚) */
    const souls = ref<SoulInstance[]>([]);
    const equippedSouls = ref<string[]>([]);
    const soulTutorialSeen = ref(false);

    /**
     * 存档修复:道痕/器魂/纪录表被写坏会让天界页在渲染期抛错。
     * (activeSouls 已有一层防御读取,但那是补丁;这里把形状一次修平)
     */
    function sanitize(): void {
      const dp = typeof daoPath.value === "string" ? daoPath.value : null;
      daoPath.value = dp && daoPathDef(dp) ? dp : null;
      daoSource.value = asFiniteNumber(daoSource.value, 0, 0);
      worldClears.value = asNumberRecord(worldClears.value, 0);
      trialRecords.value = asRecordOf<TrialRecord>(
        trialRecords.value,
        (r) => !!r && typeof r === "object" && Number.isFinite((r as TrialRecord).clears),
      );
      const cleanMarks: DaoMark[] = [];
      for (const raw of asArray<unknown>(marks.value)) {
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
        const m = raw as DaoMark;
        if (typeof m.targetId !== "string") continue;
        const replay = sanitizeMarkReplay(m.replay);
        cleanMarks.push(replay ? { ...m, replay } : { ...m, replay: undefined });
      }
      marks.value = cleanMarks;
      /*
       * 虚界要先修 —— 下面 worldRun 的「worldId==='void'」能不能成立取决于它。
       * 虚界被写坏时，在途的虚界远征也一并作废：世界都没了，run 里的层与敌源
       * 全是对着不存在的东西算的。
       */
      voidWorld.value = sanitizeVoidWorld(voidWorld.value);
      worldRun.value = asObjectOrNull<WorldRunState>(worldRun.value);
      /**
       * 远征进行时同样是活状态(每一场都读 layer/carriedHpPct/winStacks):
       * layer 越界会跳到不存在的层,carriedHpPct 越界会把开局算成 NaN 或无敌。
       * 认不得的世界直接作废 —— 让它重新起程,比带着坏状态打下去安全。
       */
      if (worldRun.value) {
        const run = worldRun.value;
        const worldOk =
          run.worldId === "void" ? voidWorld.value !== null : !!celestialWorldDef(run.worldId);
        if (!worldOk) {
          worldRun.value = null;
        } else {
          worldRun.value = {
            ...run,
            pactId: typeof run.pactId === "string" ? run.pactId : null,
            gateId: typeof run.gateId === "string" ? run.gateId : null,
            layer: Math.min(
              EXPEDITION_GUARDIAN_LAYER,
              Math.max(0, Math.floor(asFiniteNumber(run.layer, 0, 0))),
            ),
            bonus: Math.floor(asFiniteNumber(run.bonus, 0, 0)),
            rows: asArray<WorldRunState["rows"][number]>(
              run.rows,
              [],
              (r) => !!r && typeof (r as { foeName?: unknown }).foeName === "string",
            ),
            carriedHpPct: Math.min(1, asFiniteNumber(run.carriedHpPct, 1, 0.05)),
            totalRounds: Math.floor(asFiniteNumber(run.totalRounds, 0, 0)),
            winStacks: Math.floor(asFiniteNumber(run.winStacks, 0, 0)),
            /*
             * 星象相合乘数是**会乘进破界道源**的持久化字段（见 expedition 的 settle）。
             * 它正常只可能是 1 或 STAR_FAVOR_REWARD_MULT；坏档能写进任意数
             * （1e6 则 一次破界 6000 万道源，0/负值则把底赏乘没）。这里只修形状，
             * 「非 starTied 世界恒 1」由结算侧按世界再夹一次 —— 单靠修形不够，
             * 因为 worldRun 的 worldId 与 starTied 的对应关系属于结算侧的判断。
             */
            starFavor: Math.min(STAR_FAVOR_REWARD_MULT, asFiniteNumber(run.starFavor, 1, 1)),
          };
        }
      }
      dailyDoneDay.value =
        typeof dailyDoneDay.value === "number" && Number.isFinite(dailyDoneDay.value)
          ? dailyDoneDay.value
          : null;
      milestones.value = asArray<{ id: string; life: number; at: number }>(
        milestones.value,
        [],
        (m) => !!m && typeof (m as { id?: unknown }).id === "string",
      );
      records.value = asRecordOf<{ value: number; life: number; note: string }>(
        records.value,
        (r) =>
          !!r &&
          typeof r === "object" &&
          Number.isFinite((r as { value?: unknown }).value as number),
      );
      /*
       * 器魂只筛到 uid 是不够的 —— `grade` 是**直接乘进结算与文案**的字段:
       * `soulModsFor` 走 `soulGradeDef(grade).mult`,`soulName` 走 `.name`,
       * SoulsView 排序、器魂页卷首深度、天界属性（endgame.soulMods）都会读它。
       * 坏档里缺 `grade` / 写成字符串时,`soulGradeDef(NaN)` 返回 undefined,
       * 于是打开器魂页或任意读天界属性的页面都抛 `reading 'mult'`（F52）。
       * 修形口径与装备一致:数值字段修成定义域内的有限整数,不补造记录;
       * 认不得的 `type` 保留 —— `soulName` / `soulTypeDesc` / `soulModsFor`
       * 对未知类型都有兜底（空串 / {}），删掉它等于没收玩家已凝的形意。
       */
      souls.value = asArray<SoulInstance>(
        souls.value,
        [],
        (s) => !!s && typeof (s as SoulInstance).uid === "string",
      ).map((s) => ({
        ...s,
        grade: Math.min(SOUL_GRADES.length - 1, asNonNegInt(s.grade, 0)),
        fromName: typeof s.fromName === "string" ? s.fromName : "",
      }));
      // Ghost uids still count toward SOUL_SLOTS in equipSoul; drop them here.
      const ownedSoulUids = new Set(souls.value.map((s) => s.uid));
      equippedSouls.value = asStringArray(equippedSouls.value)
        .filter((uid) => ownedSoulUids.has(uid))
        // 且按 SOUL_SLOTS 截断:装备槽每件只能收这套上限(3 槽),坏档/迁移把
        // equippedSouls 塞进 4 枚有效 uid 时,sanitize 必须截到 3 —— 否则「已凝 4/3」
        // 且 4 枚全进 endgame.soulMods 结算,超槽收益就冒出来了
        .slice(0, SOUL_SLOTS);
    }

    /** 已装配器魂(过滤掉已不存在的 uid) */
    const activeSouls = computed<SoulInstance[]>(() => {
      // 防御两个数组字段:器魂是后加的 state,若存档来自旧版本、经过外部迁移或被手工改坏,
      // 恢复后这里可能不是数组。直接 .map 会在**渲染期**抛 TypeError,
      // 而 Vue 会不断重试渲染 —— 表现就是「出现异常,已记录」的 toast 反复弹出
      const equipped = equippedSouls.value;
      const pool = souls.value;
      if (!Array.isArray(equipped) || !Array.isArray(pool)) return [];
      return equipped
        .map((id) => pool.find((s) => s.uid === id))
        .filter((s): s is SoulInstance => s !== undefined);
    });

    /** 持有的器魂(同上,保证调用方永远拿到数组) */
    const soulList = computed<SoulInstance[]>(() =>
      Array.isArray(souls.value) ? souls.value : [],
    );

    /** 已装配器魂提供的词条合计(天界生效) */
    const soulMods = computed<StatMods>(() => mergeMods(activeSouls.value.map(soulModsOf)));

    function addSoul(soul: SoulInstance): void {
      souls.value = [...soulList.value, soul];
    }

    /** 装配器魂;槽位已满或已装配则返回 false */
    function equipSoul(uid: string): boolean {
      const owned = new Set(soulList.value.map((s) => s.uid));
      if (!owned.has(uid)) return false;
      const equipped = (Array.isArray(equippedSouls.value) ? equippedSouls.value : []).filter(
        (id) => owned.has(id),
      );
      if (equipped.includes(uid)) return false;
      if (equipped.length >= SOUL_SLOTS) return false;
      equippedSouls.value = [...equipped, uid];
      return true;
    }

    function unequipSoul(uid: string): void {
      equippedSouls.value = (Array.isArray(equippedSouls.value) ? equippedSouls.value : []).filter(
        (id) => id !== uid,
      );
    }

    /** 散去器魂(不可逆:原器早已毁去,散了就没了) */
    function dissolveSoul(uid: string): void {
      souls.value = soulList.value.filter((s) => s.uid !== uid);
      equippedSouls.value = (Array.isArray(equippedSouls.value) ? equippedSouls.value : []).filter(
        (id) => id !== uid,
      );
    }

    const totalClears = computed(
      () =>
        Object.values(worldClears.value).reduce((s, n) => s + n, 0) +
        Object.values(trialRecords.value).reduce((s, r) => s + r.clears, 0),
    );

    function chooseDao(id: DaoPathId): boolean {
      if (daoPath.value !== null) return false;
      daoPath.value = id;
      return true;
    }

    function addDaoSource(n: number): void {
      daoSource.value = Math.max(0, Math.floor(daoSource.value + n));
    }

    function spendDaoSource(n: number): boolean {
      if (daoSource.value < n) return false;
      daoSource.value -= n;
      return true;
    }

    function recordWorldClear(worldId: string): void {
      worldClears.value = {
        ...worldClears.value,
        [worldId]: (worldClears.value[worldId] ?? 0) + 1,
      };
    }

    function recordTrial(trialId: string, rounds: number): void {
      const prev = trialRecords.value[trialId];
      trialRecords.value = {
        ...trialRecords.value,
        [trialId]: {
          clears: (prev?.clears ?? 0) + 1,
          bestRounds: prev ? Math.min(prev.bestRounds, rounds) : rounds,
        },
      };
    }

    function addMark(mark: DaoMark): void {
      marks.value = [mark, ...marks.value].slice(0, MAX_MARKS);
    }

    /** 道痕写满 60 则:再添一痕,最古一痕将被覆去(机制生在天界页可见之前,别让玩家蒙在鼓里) */
    const marksFull = computed(() => marks.value.length >= MAX_MARKS);

    function markDailyDone(day: number): void {
      dailyDoneDay.value = day;
    }

    /** 记一个修行节点(首次才记),返回是否新增 */
    function addMilestone(id: string, life: number): boolean {
      if (milestones.value.some((m) => m.id === id)) return false;
      milestones.value = [...milestones.value, { id, life, at: Date.now() }];
      return true;
    }

    /** 更新极限纪录;better 决定方向(如最少回合取小),返回是否刷新 */
    function updateRecord(
      id: string,
      value: number,
      life: number,
      note: string,
      better: "min" | "max",
    ): boolean {
      const prev = records.value[id];
      if (prev && (better === "min" ? value >= prev.value : value <= prev.value)) return false;
      records.value = { ...records.value, [id]: { value, life, note } };
      return true;
    }

    /** 转世:道途归还天地,道源与道痕随神魂不灭;进行中的远征就此中断 */
    function onRebirth(): void {
      daoPath.value = null;
      worldRun.value = null;
    }

    return {
      daoPath,
      daoSource,
      worldClears,
      trialRecords,
      marks,
      worldRun,
      voidWorld,
      dailyDoneDay,
      milestones,
      records,
      endgameTutorialSeen,
      souls,
      equippedSouls,
      soulTutorialSeen,
      activeSouls,
      soulList,
      soulMods,
      addSoul,
      equipSoul,
      unequipSoul,
      dissolveSoul,
      daoFruitTutorialSeen,
      resourceDialogSeen,
      totalClears,
      chooseDao,
      addDaoSource,
      spendDaoSource,
      recordWorldClear,
      recordTrial,
      addMark,
      marksFull,
      markDailyDone,
      addMilestone,
      updateRecord,
      onRebirth,
      sanitize,
    };
  },
  { persist: persistConfig("endgame") },
);
