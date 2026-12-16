/** 真仙终局状态 —— 道途 / 道源 / 战绩 / 道痕 / 远征进行时 */
import { trialDef } from "@/data/endgame";
import { defineStore } from "pinia";
import { computed, ref } from "vue";
import type {
  CelestialWorldDef,
  CombatRules,
  CombatSkill,
  DaoMark,
  DaoPathId,
  MarkReplay,
  StatMods,
  WorldFoeShape,
  WorldRunState,
  WorldRouteNode,
  GNum,
} from "@/types";
import { persistConfig } from "@/utils/storage";
import { mergeMods } from "@/core/statsCalc";
import { STAR_FAVOR_REWARD_MULT } from "@/core/astronomy";
import { gn } from "@/utils/gnum";
import { ARTIFACT_MAX_LEVEL } from "@/data/artifacts";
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
  asRecord,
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

function finiteOrUndefined(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/**
 * 词条表修形（`StatMods`）—— 坏形状不许进战斗算式。
 *
 * 消费侧 `stackedMods` / `mergeRules` 会把词条值直接做 `+` / `*`：一个 own
 * `{"toString":null}` 写在 `worldRun.sealedMods.attackPct` 上，`* 1` 就抛
 * `TypeError: Cannot convert object to primitive value`（F74）；字符串/对象值则退化成
 * NaN 词条。故只留「有限数字」的键；一个都没有时整块作废（返回 undefined）。
 *
 * 不按设计域夹上下界 —— 词条可正可负（封印是负值），合法大值由结算侧自己的
 * 阈值/量纲管；这里只回答「这个值能不能参与算术」。
 */
function sanitizeStatMods(raw: unknown): StatMods | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: StatMods = {};
  let any = false;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const n = finiteOrUndefined(value);
    if (n === undefined) continue;
    out[key as keyof StatMods] = n;
    any = true;
  }
  return any ? out : undefined;
}

/**
 * 战斗规则修形 —— `mergeRules` 对每个数值字段做乘法/取小。
 * 非有限或非数字的字段直接丢掉（等价于「这一条规则没写」），不留下会让
 * `mergeRules` 抛 ToPrimitive 错的原始对象。
 */
function sanitizeCombatRules(raw: unknown): CombatRules | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Partial<CombatRules>;
  const out: CombatRules = {};
  for (const key of [
    "maxRounds",
    "playerAtkMult",
    "enemyAtkMult",
    "enemyHpMult",
    "healMult",
    "shieldCapRatio",
    "playerStartHpPct",
  ] as const) {
    const n = finiteOrUndefined(r[key]);
    if (n !== undefined) out[key] = n;
  }
  const playerExtraMods = sanitizeStatMods(r.playerExtraMods);
  if (playerExtraMods) out.playerExtraMods = playerExtraMods;
  const enemyExtraMods = sanitizeStatMods(r.enemyExtraMods);
  if (enemyExtraMods) out.enemyExtraMods = enemyExtraMods;
  const per = r.perRounds;
  if (per && typeof per === "object" && !Array.isArray(per)) {
    const interval = finiteOrUndefined((per as { interval?: unknown }).interval);
    const playerHealPct = finiteOrUndefined((per as { playerHealPct?: unknown }).playerHealPct);
    const playerShieldPct = finiteOrUndefined(
      (per as { playerShieldPct?: unknown }).playerShieldPct,
    );
    const enemyAtkGrowth = finiteOrUndefined((per as { enemyAtkGrowth?: unknown }).enemyAtkGrowth);
    if (
      interval !== undefined &&
      playerHealPct !== undefined &&
      playerShieldPct !== undefined &&
      enemyAtkGrowth !== undefined
    ) {
      out.perRounds = { interval, playerHealPct, playerShieldPct, enemyAtkGrowth };
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * 世界敌形全验证（F73）—— 消费侧 `worldFoeSnap` 读 `name/icon/atkR/defR/hpR/
 * speed/skills/mods`，`previewFight` 还直接 `shape.skills.map`。
 *
 * `sanitizeVoidWorld` 从前只验 `foes[].name`，于是 `foes:[{name:"虚影"}]` 能过修形，
 * 天界页远征预估与进层在 `shape.skills.map` 当场抛 TypeError。这里按 `WorldFoeShape`
 * 全形收：一个字段读不出来就整只敌作废，由调用方把整块世界作废（不猜、不补）。
 */
function sanitizeWorldFoe(raw: unknown): WorldFoeShape | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const f = raw as Partial<WorldFoeShape>;
  if (typeof f.name !== "string" || !f.name) return null;
  if (typeof f.icon !== "string") return null;
  const atkR = finiteOrUndefined(f.atkR);
  const defR = finiteOrUndefined(f.defR);
  const hpR = finiteOrUndefined(f.hpR);
  const speed = finiteOrUndefined(f.speed);
  if (
    atkR === undefined ||
    defR === undefined ||
    hpR === undefined ||
    speed === undefined ||
    atkR < 0 ||
    defR < 0 ||
    hpR < 0 ||
    speed < 0
  )
    return null;
  if (!Array.isArray(f.skills)) return null;
  const skills: CombatSkill[] = [];
  for (const rawSkill of f.skills) {
    if (!rawSkill || typeof rawSkill !== "object" || Array.isArray(rawSkill)) return null;
    const s = rawSkill as Partial<CombatSkill>;
    if (typeof s.name !== "string") return null;
    const mult = finiteOrUndefined(s.mult);
    const rate = finiteOrUndefined(s.rate);
    if (mult === undefined || rate === undefined) return null;
    skills.push({
      name: s.name,
      mult,
      rate,
      ...(typeof s.effect === "string" ? { effect: s.effect } : {}),
    });
  }
  const mods = sanitizeStatMods(f.mods);
  return {
    name: f.name,
    icon: f.icon,
    atkR,
    defR,
    hpR,
    speed,
    skills,
    ...(mods ? { mods } : {}),
  };
}

/** 路线节点全验证：`foe` 必须完整；`bonus` 必须有限；`rules` 按规则修形后保留 */
function sanitizeWorldRouteNode(raw: unknown): WorldRouteNode | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const n = raw as Partial<WorldRouteNode>;
  const foe = sanitizeWorldFoe(n.foe);
  if (!foe) return null;
  const bonus = finiteOrUndefined(n.bonus);
  if (bonus === undefined) return null;
  const rules = sanitizeCombatRules(n.rules);
  return {
    id: typeof n.id === "string" ? n.id : "",
    name: typeof n.name === "string" ? n.name : "",
    desc: typeof n.desc === "string" ? n.desc : "",
    foe,
    ...(rules ? { rules } : {}),
    bonus,
    riskText: typeof n.riskText === "string" ? n.riskText : "",
  };
}

/**
 * 忆战快照 GNum 的指数合法域（B59）。
 *
 * 正常快照由 `buildPlayerSnap` 产出，尾数恒在 `[1,10)`、指数是整数，量级远小于此
 * （终局玩家的攻防血也不过 e2x）；只有坏档能把 `{m:1e308,e:1e308}` 写进来 ——
 * 这种非归一 GNum 过修形后在 `formatGN` 里拼成 `"4.27e1e+308"` 这类读数，
 * `toNum` 直接是 Infinity。夹到 `[-300,300]` 后 `toNum` 有限、格式化落在
 * `"1.00e300"` 这种正常科学计数形式；**只夹坏档域，正常快照逐字段不变**。
 */
const REPLAY_EXP_MIN = -300;
const REPLAY_EXP_MAX = 300;

/** 忆战快照的一个三维 GNum：形状不对返回 undefined，否则收成归一且指数有界的值 */
function replayGNum(raw: unknown): GNum | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const g = raw as { m?: unknown; e?: unknown };
  if (
    typeof g.m !== "number" ||
    !Number.isFinite(g.m) ||
    typeof g.e !== "number" ||
    !Number.isFinite(g.e)
  )
    return undefined;
  const norm = gn({ m: g.m, e: g.e });
  if (norm.m === 0) return norm;
  return {
    m: norm.m,
    e: Math.min(REPLAY_EXP_MAX, Math.max(REPLAY_EXP_MIN, Math.trunc(norm.e))),
  };
}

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
  if (!r.mods || typeof r.mods !== "object" || Array.isArray(r.mods)) return undefined;
  const attack = replayGNum(r.attack);
  const defense = replayGNum(r.defense);
  const maxHp = replayGNum(r.maxHp);
  if (!attack || !defense || !maxHp) return undefined;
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
  /*
   * 法宝等级同样只在坏档域夹（B59）：正常忆战快照的 level 来自持有表，已被
   * `inventory.sanitize` 夹在 `0..ARTIFACT_MAX_LEVEL`；`level:1e308` 是坏档，
   * 乘进法宝被动后会让整场忆战的三维失真。夹回与持有表同一个上限。
   */
  return {
    ...(raw as MarkReplay),
    attack,
    defense,
    maxHp,
    artifacts: r.artifacts.map((a) => ({
      ...a,
      level: Math.min(ARTIFACT_MAX_LEVEL, asNonNegInt(a.level, 0)),
    })),
  };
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
  // 从前只认 `w.rules` 是对象、`foes[].name` 是字符串就算通过 —— F73：`worldFoeSnap`
  // 还要 `skills.map`，半截敌形能把天界远征预估/进层打崩。这里按消费侧真正读到的
  // 形状逐只全验证；任一只读不出来，整个世界作废（返回 null，界面回到「虚门待窥」）。
  if (!w.rules || typeof w.rules !== "object" || Array.isArray(w.rules)) return null;
  const rules = sanitizeCombatRules(w.rules) ?? {};
  if (!Array.isArray(w.foes) || w.foes.length === 0) return null;
  const foes: WorldFoeShape[] = [];
  for (const rawFoe of w.foes) {
    const foe = sanitizeWorldFoe(rawFoe);
    if (!foe) return null;
    foes.push(foe);
  }
  const guardian = sanitizeWorldFoe(w.guardian);
  if (!guardian) return null;
  if (!Array.isArray(w.routes) || w.routes.length !== EXPEDITION_ROUTE_LAYERS) return null;
  const routes: [WorldRouteNode, WorldRouteNode][] = [];
  for (const row of w.routes) {
    if (!Array.isArray(row) || row.length < 2) return null;
    const left = sanitizeWorldRouteNode(row[0]);
    const right = sanitizeWorldRouteNode(row[1]);
    if (!left || !right) return null;
    routes.push([left, right]);
  }
  return {
    ...w,
    rules,
    foes,
    guardian,
    routes,
    starTied: w.starTied === true ? true : undefined,
  };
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

    const equippedList = (): string[] =>
      Array.isArray(equippedSouls.value) ? equippedSouls.value : [];

    /**
     * 存档修复:道痕/器魂/纪录表被写坏会让天界页在渲染期抛错。
     * (activeSouls 已有一层防御读取,但那是补丁;这里把形状一次修平)
     */
    function sanitize(): void {
      const dp = typeof daoPath.value === "string" ? daoPath.value : null;
      daoPath.value = dp && daoPathDef(dp) ? dp : null;
      daoSource.value = asFiniteNumber(daoSource.value, 0, 0);
      /*
       * 一次性教学标记只认真布尔（B51）：`"yes"` / `1` / `[]` 都曾原样留在档里，
       * 而 `resourceGuidance` / `condenseDaoFruit` 按 truthy 只读一次 ——
       * 类型与含义不是一回事。与设置页七个开关同一条纪律（settings.ts 的 F41）。
       */
      endgameTutorialSeen.value = endgameTutorialSeen.value === true;
      daoFruitTutorialSeen.value = daoFruitTutorialSeen.value === true;
      resourceDialogSeen.value = resourceDialogSeen.value === true;
      soulTutorialSeen.value = soulTutorialSeen.value === true;
      worldClears.value = asNumberRecord(worldClears.value, 0);
      /*
       * 试炼记录只有两个字段，但两个都会被直接读写：`clears` 参与「首通」判定，
       * `bestRounds` 在 `recordTrial` 里进 `Math.min`。坏档里 `bestRounds` 写成对象，
       * 下一次通关就会把 NaN 写进存档；`clears` 为负又会让首通赏永远发不出来。
       * 故只留 `clears` 读得出的记录（`clears` 是「已破」凭据，不能因最好成绩坏掉
       * 就整条丢掉，否则首通赏会被重复发放），两个数各自夹成有限非负整数；
       * `bestRounds` 坏值落 0 作「无可用最好成绩」哨兵，由 `recordTrial` 在下一次
       * 通关时换成真实回合数。
       */
      const fixedTrialRecords: Record<string, TrialRecord> = {};
      for (const [id, raw] of Object.entries(asRecord<unknown>(trialRecords.value))) {
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
        // 认不出的试炼 id（改名/手改档）整条丢弃，别让它计入已破门数（B2）
        if (!trialDef(id)) continue;
        const r = raw as Partial<TrialRecord>;
        if (!Number.isFinite(r.clears)) continue;
        const clears = asNonNegInt(r.clears, 0);
        // clears=0 是坏档形状：章头「已破」按记录存在计，会多报一门（B11）；
        // recordTrial 只会写出 clears>=1，故直接丢弃整条记录
        if (clears <= 0) continue;
        fixedTrialRecords[id] = {
          clears,
          bestRounds: asNonNegInt(r.bestRounds, 0),
        };
      }
      trialRecords.value = fixedTrialRecords;
      /*
       * 道痕逐字段修形 —— `targetId` 之外还有几个被消费侧直接使用的字段。
       *
       * 从前只筛 `targetId`，其余字段原样透传。可导入的坏档把 `buildName` 写成
       * 对象后，`cultivatorProfile`（渲染 CelestialView / LegacyView 的 computed）
       * 在 `m.buildName.includes("·")` 处抛 TypeError；`context.mutatorIds` 写成
       * 对象后，忆战/重写的 `markRules` 在 `for…of` 处抛 TypeError。数量、时刻、
       * 名称这类读数也直接进排序与文案，故按「坏值回安全默认、不丢道痕」逐项修：
       * 数值只留有限非负整数，文本只留字符串，`cleared` 只认 true。
       */
      const cleanMarks: DaoMark[] = [];
      for (const raw of asArray<unknown>(marks.value)) {
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
        const m = raw as DaoMark;
        if (typeof m.targetId !== "string") continue;
        const replay = sanitizeMarkReplay(m.replay);
        const rawContext = m.context;
        const context =
          rawContext && typeof rawContext === "object" && !Array.isArray(rawContext)
            ? { ...rawContext, mutatorIds: asStringArray(rawContext.mutatorIds) }
            : undefined;
        cleanMarks.push({
          ...m,
          life: asNonNegInt(m.life, 0),
          // 道途 id 是「当年规则」的取数键：认不得的 id 与未择道途同义（与 store 首行的
          // `daoPath` 修形同一口径），不留在道痕里冒充一条真实道途。
          daoPathId:
            typeof m.daoPathId === "string" && daoPathDef(m.daoPathId) ? m.daoPathId : null,
          targetName: typeof m.targetName === "string" ? m.targetName : "",
          cleared: m.cleared === true,
          rounds: asNonNegInt(m.rounds, 0),
          buildName: typeof m.buildName === "string" ? m.buildName : "",
          powerText: typeof m.powerText === "string" ? m.powerText : "",
          at: asNonNegInt(m.at, 0),
          replay,
          ...(context ? { context } : { context: undefined }),
        });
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
          /*
           * 逆命契封印的词条快照是**可选**字段，此前 `{...run}` 原样透传：
           * `sealedMods.attackPct = {"toString":null}` 能过修形，下一步战斗
           * `runSnap → stackedMods` 用对象做乘法，当场抛 ToPrimitive（F74）；
           * 字符串/对象值还会退化成 NaN 词条。故与 worldRun 的其余数值字段同一纪律：
           * 只留能参与算术的有限数字键，整块没有可读词条就丢掉这个字段。
           */
          const { sealedMods: rawSealedMods, ...runRest } = run;
          const sealedMods = sanitizeStatMods(rawSealedMods);
          worldRun.value = {
            ...runRest,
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
            ...(sealedMods ? { sealedMods } : {}),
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
      const equipped = equippedList().filter((id) => owned.has(id));
      if (equipped.includes(uid)) return false;
      if (equipped.length >= SOUL_SLOTS) return false;
      equippedSouls.value = [...equipped, uid];
      return true;
    }

    function unequipSoul(uid: string): void {
      equippedSouls.value = equippedList().filter((id) => id !== uid);
    }

    /** 散去器魂(不可逆:原器早已毁去,散了就没了) */
    function dissolveSoul(uid: string): void {
      souls.value = soulList.value.filter((s) => s.uid !== uid);
      equippedSouls.value = equippedList().filter((id) => id !== uid);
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
          /*
           * `bestRounds` 为 0 是修形留下的「无可用最好成绩」哨兵 —— 正常一局至少
           * 一回合，故这里不能拿 0 去 min（否则一次坏档会把纪录永远钉在 0）。
           */
          bestRounds: prev && prev.bestRounds > 0 ? Math.min(prev.bestRounds, rounds) : rounds,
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
