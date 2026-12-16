/**
 * 图鉴的呈现(Phase 32.7)—— 灵材谱与悟道录
 *
 * 收藏图鉴原有七类走的是 quests.collect() 那条路:见过即记一笔,二态而已。
 * 这里补的两类不同 —— 它们的"收录深度"本来就存在别处,而且不止两态:
 *
 * - **灵材谱**:认知层记在 lore.materialLore,四层(未识 / 已辨识 / 已知性 / 已通用)。
 * - **悟道录**:分支记在 cultivation.gongfaBranch,三态(未见 / 已见 / 已择)。
 *
 * 所以这两类做成**派生视图**,不再往 quests.collections 里存一份 ——
 * 同一件事记两处,迟早分叉。好处是旧存档立刻就能看,不需要任何迁移。
 *
 * ## 为什么是"渐进披露"而不是"给或不给"
 *
 * 这两个系统的层级本就带着信息量:辨识只知其名,知性才见药性数值,通用才懂它在方子里
 * 的门道。图鉴若一收录就把三句话全端出来,四层认知在界面上就退化成了一个布尔值。
 * 因此正文按层揭示,并附一句「还差什么」—— 尤其是灵材第三层必须真正入方开炉才能推进
 * (见 core/loreService.ts:noteMaterialUsed),这件事玩家自己摸不出来,得明说。
 *
 * 本文件只做映射与文案,不改任何状态(与 ui/enemyLore.ts 同规)。
 * describeXxx 是纯函数(可独立测试),xxxCodex 才是读 store 的那层薄封装。
 */
import { ELEMENTS } from "@/data/linggen";
import { LORE_MAX, LORE_STAGE_NAMES, MATERIALS, type MaterialDef } from "@/data/materials";
import { GONGFA_BRANCHES, canEnlighten, type GongfaBranchDef } from "@/data/gongfaBranches";
import { GONGFA, GONGFA_TYPE_NAMES, gongfaDef } from "@/data/gongfa";
import { gongfaBranchDef } from "@/data/gongfaBranches";
import { realmLabel } from "@/data/realms";
import { worldNameOfTier } from "@/core/tierScale";
import { daoNoteLine, type DaoNote } from "@/core/daoNote";
import { codexMomentText } from "./codexMoment";
import { QUALITIES, qualityDef } from "@/data/qualities";
import { ARTIFACTS, ARTIFACT_MAX_LEVEL } from "@/data/artifacts";
import { EQUIPMENT_TEMPLATES } from "@/data/equipment";
import { PILLS } from "@/data/pills";
import { EVENTS } from "@/data/events";
import { chainOfEvent } from "@/data/chains";
import { TALENTS, TALENT_GRADE_COLORS } from "@/data/talents";
import type {
  ArtifactDef,
  CollectionCategory,
  EquipmentTemplate,
  PetDef,
  PillDef,
  QualityId,
} from "@/types";
import { useInventoryStore } from "@/stores/inventory";
import { useLoreStore } from "@/stores/lore";
import { useCultivationStore } from "@/stores/cultivation";
import { useQuestsStore } from "@/stores/quests";
import { usePlayerStore } from "@/stores/player";
import { PETS } from "@/data/pets";
import { beastFamilyName } from "@/data/beastFamilies";
import { petVow } from "@/data/petVows";
import { PERSONALITY_NAMES, personalityDesc } from "@/core/petPersonality";
import { clampBlueprintMastery, isBlueprintMastered } from "@/core/blueprintMastery";
import { cnNumber, formatPercent, yearsShown } from "@/utils/format";
import { modsText } from "../data/statNames";
import { artifactBeatIsRedundant, artifactBeatText } from "./artifactBeat";
import {
  artifactFuncText,
  artifactMetaText,
  equipFuncText,
  equipMetaText,
  gongfaFuncText,
  gongfaMetaText,
  petFuncText,
  petTraitText,
  pillFuncText,
  pillMetaText,
} from "./itemText";

/** 图鉴条目 —— 收藏图鉴九类共用的呈现形状 */
export interface CodexEntry {
  id: string;
  name: string;
  /** 按收录深度逐层揭示的正文;未收录时为空。多段以换行分隔 */
  desc: string;
  /** 一行补充信息(阶位 / 所属功法等) */
  meta: string;
  /** 章形图标(灵兽册这类重在"貌"的条目带图标,已收录 chip 前置一枚小章) */
  icon?: string;
  color?: string;
  /**
   * 这一条对应的品阶 —— 九册里只有装备/法宝/丹药/灵兽/功法那几册有档,
   * 灵材、见闻、成就与悟道分支没有(undefined)。详情页据它报「品评」
   * (见 data/qualityVerdicts):没有品阶的册子不该被硬安一句「山野之物」。
   */
  quality?: QualityId;
  /** 收录深度:0 未收录,≥1 已收录 */
  stage: number;
  /** 该深度的名目 */
  stageName: string;
  /** 满深度的一字标记(「通」「择」);未满为空 */
  badge: string;
  /** 还差什么才看得更清楚;已到顶为空 */
  hint: string;
  /** 详情页脚注 —— 各类口径不同,故随条目一起给出 */
  foot: { label: string; value: string };
}

export interface CodexCat {
  key: string;
  name: string;
  /** 标题右侧的计数。各类层级口径不同,在此写死成人话而非 have/total */
  hint: string;
  /**
   * 这一册的东西**从哪来**。
   *
   * 未收录的条目在界面上只是一片「???」—— 玩家看得出还差多少,却不知道去哪儿找。
   * 故每册带一句来源说明,由 codexSource.spec 对着真实的 collect 调用点核:
   * 说「历练掉落」,就得真有一处在历练里 collect('equip')。
   */
  source: string;
  entries: CodexEntry[];
}

/** 七类收藏册的来源说明(灵材谱与悟道录在各自构造函数里另给) */
export const CODEX_SOURCES: Record<CollectionCategory, string> = {
  /*
   * 第 514 轮:原话是「强敌与首领更易出」—— 而「强敌」这一档在 src 下零命中。
   * `core/loot` 只区分首领与非首领（装备 ×2.5、丹药 ×3、法宝 ×6、材料 ×4），
   * 没有中间那一档敌人。故删掉「强敌」，并把首领的倍数写出来 ——
   * 那是一句能给玩家做判断的话，而不只是一个形容词。
   *
   * 判据见 core/codexSourceClaim.spec。
   */
  equip: "来源:历练掉落 —— 击破首领时装备概率 ×2.5",
  gongfa: "来源:藏经阁参悟 —— 用功法残页逐部撞见",
  // 三处:掉落(loot)、炼丹(pillService)、际遇赠丹(eventEngine)—— 由 codexSource.spec 对着 collect 点核
  pill: "来源:三处 —— 历练掉落、丹房照方炼出,际遇里也有人赠",
  artifact: "来源:历练掉落 —— 高阶地界才出得上品",
  pet: "来源:历练际遇 —— 结缘而非猎取",
  event: "来源:历练际遇与奇缘 —— 走到哪,遇见什么",
  talent: "来源:转世择姿 —— 每一世选一个",
};

// ============ 灵材谱 ============

/** 还差什么才更懂它 —— 索引即当前认知层 */
const MATERIAL_HINTS = [
  "尚未识得此物。",
  "多照面几回,便摸得清它的性子。",
  "须以它入方开炉 —— 上手用过,才谈得上通晓。",
] as const;

/** 温性评语:正为热,负为寒。数值本身在"已知性"层一并给出,这里只做人话 */
function thermalWord(v: number): string {
  if (v >= 30) return "大热";
  if (v >= 10) return "性温";
  if (v > -10) return "性平";
  if (v > -30) return "性凉";
  return "至寒";
}

function toxinWord(v: number): string {
  if (v <= 0) return "无毒";
  if (v < 10) return "微毒";
  if (v < 30) return "有毒";
  return "剧毒";
}

/**
 * 按认知层揭示一味灵材。
 *
 * @param stage 认知层 0~3
 * @param seen 照面次数 —— 认知推进的底料,见得多才可能认出来
 */
export function describeMaterial(def: MaterialDef, stage: number, seen: number): CodexEntry {
  const lv = Math.max(0, Math.min(LORE_MAX, Math.floor(stage)));
  const el = ELEMENTS[def.element];
  const lines: string[] = def.lore.slice(0, lv);
  // 「已知性」的字面意思就是知道它的性子:到这一层才把数值摊开
  if (lv >= 2) {
    lines.push(
      `药性:药力 ${def.medicinal.potency} · ${thermalWord(def.medicinal.thermal)} · ${toxinWord(def.medicinal.toxin)}`,
      `器性:硬度 ${def.forging.hardness} · 灵性 ${def.forging.spirit} · 导灵 ${def.forging.conduct}`,
    );
  }
  return {
    id: def.id,
    name: def.name,
    desc: lines.join("\n"),
    meta: `${def.rank} 阶 · ${el.name}属 · ${def.bucket === "herb" ? "灵草" : "金石"}`,
    color: el.color,
    stage: lv,
    stageName: LORE_STAGE_NAMES[lv] ?? LORE_STAGE_NAMES[0],
    badge: lv >= LORE_MAX ? "通" : "",
    hint: lv < LORE_MAX ? MATERIAL_HINTS[lv]! : "",
    foot: { label: "照面", value: seen > 0 ? `${seen} 回` : "未曾照面" },
  };
}

/**
 * 图鉴默认「从好到差」:品阶 rank 降序 → 收录深度降序 → 名字。
 *
 * 没有固有品阶的一类(装备册走见闻深度、悟道录走「已择优先」)不喂 rank,各守各的旧序。
 */
export function byBest(rows: { entry: CodexEntry; rank: number }[]): CodexEntry[] {
  return [...rows]
    .sort(
      (a, b) =>
        b.rank - a.rank ||
        b.entry.stage - a.entry.stage ||
        a.entry.name.localeCompare(b.entry.name),
    )
    .map((r) => r.entry);
}

export function materialCodex(): CodexCat {
  const lore = useLoreStore();
  // 从好到差:品阶高的灵材在前(太虚灵参这类顶格先露面),同阶内收录深的在前
  const entries = byBest(
    MATERIALS.map((def) => ({
      rank: def.rank,
      entry: describeMaterial(def, lore.loreOf(def.id), lore.seenOf(def.id)),
    })),
  );
  const known = entries.filter((e) => e.stage >= 1).length;
  const mastered = entries.filter((e) => e.stage >= LORE_MAX).length;
  return {
    key: "material",
    name: "灵材谱",
    hint: `已辨识 ${known}/${MATERIALS.length} · 通晓 ${mastered}`,
    source: "来源:采集、掉落,以及真把它用进一炉丹",
    entries,
  };
}

// ============ 悟道录 ============

export const BRANCH_STAGE_NAMES = ["未见", "已见", "已择"] as const;
export const BRANCH_STAGE_MAX = 2;

const BRANCH_HINTS = ["此功尚未修至圆满,歧路未现。", "此道尚可择 —— 一经择定,不可更改。"] as const;

/** 已择的那条道用金色标出:它比品质更该被一眼看见,那是你自己走的路 */
const PICKED_COLOR = "var(--color-gold-ink)";

/**
 * 一条分支此刻处在哪一态。
 *
 * 择了 A 之后 B 仍停在「已见」而非退回「未见」—— 没走的那条路也该留在录上,
 * 那正是悟道录的意思。
 *
 * 范围注:「已见」由「当前这部功法达到满级」推导(canEnlighten),故只在满级保持的同一世内成立;
 * 转世把层数折回起手后,未满级的那部功法其分支会退回「未见」。与灵材/敌人认知"随神魂转世不灭"
 * 不同,悟道录的「已见」跟层数走;择定的分支则跨世永驻(gongfaBranch 不随转世重置)。
 */
export function branchStage(
  def: GongfaBranchDef,
  learned: Readonly<Record<string, number>>,
  picked: Readonly<Record<string, string>>,
): number {
  if (picked[def.gongfaId] === def.id) return BRANCH_STAGE_MAX;
  return canEnlighten(def.gongfaId, learned[def.gongfaId] ?? 0) ? 1 : 0;
}

/** 按三态揭示一条悟道分支 */
export function describeBranch(def: GongfaBranchDef, stage: number, note?: DaoNote): CodexEntry {
  const lv = Math.max(0, Math.min(BRANCH_STAGE_MAX, Math.floor(stage)));
  const g = gongfaDef(def.gongfaId);
  /**
   * 落款只挂在**真择了这一条**的那一页上(见 core/daoNote)。
   * 它的位置在正文末行:先说这条道给什么,再说哪一年走上来的。
   */
  const noteLine =
    note && lv >= BRANCH_STAGE_MAX
      ? daoNoteLine(note, {
          ageText: `${cnNumber(yearsShown(note.age))}岁`,
          realmText: realmLabel(note.major, note.sub),
          branchName: (id) => gongfaBranchDef(id)?.name ?? "",
        })
      : "";
  return {
    id: def.id,
    name: def.name,
    desc: [lv >= 1 ? `${def.desc}\n${modsText(def.mods)}` : "", noteLine]
      .filter(Boolean)
      .join("\n"),
    meta: g ? `${g.name} · ${GONGFA_TYPE_NAMES[g.type]} · ${qualityDef(g.quality).name}` : "",
    color: lv >= BRANCH_STAGE_MAX ? PICKED_COLOR : g ? qualityDef(g.quality).color : undefined,
    // 分支继承所属功法的品阶 —— 悟道录里也读得到那一档的品评
    quality: g?.quality,
    stage: lv,
    stageName: BRANCH_STAGE_NAMES[lv]!,
    badge: lv >= BRANCH_STAGE_MAX ? "择" : "",
    hint: lv < BRANCH_STAGE_MAX ? BRANCH_HINTS[lv]! : "",
    // 分支名有重复(如两部功法各有一条「归一」),所属功法是唯一的辨认依据
    foot: { label: "所属功法", value: g?.name ?? "—" },
  };
}

/**
 * 读当下所修,给出整本悟道录。
 *
 * 刻意不按收录深度排序 —— 保持 GONGFA_BRANCHES 原序,同一功法的几条分支才会挨在一起,
 * 「这部功法有哪几条路」一眼可辨。打散了排,七十七条就成了一堆无从索引的词。
 */
export function branchCodex(): CodexCat {
  const cultivation = useCultivationStore();
  const entries = GONGFA_BRANCHES.map((def) =>
    describeBranch(
      def,
      branchStage(def, cultivation.learned, cultivation.gongfaBranch),
      cultivation.daoNotes[def.gongfaId],
    ),
  );
  const seen = entries.filter((e) => e.stage >= 1).length;
  const picked = entries.filter((e) => e.stage >= BRANCH_STAGE_MAX).length;
  return {
    key: "branch",
    name: "悟道录",
    hint: `已见 ${seen}/${GONGFA_BRANCHES.length} · 已择 ${picked}`,
    source: "来源:把一部功法修至圆满,再择一条道走下去",
    entries,
  };
}

// ============ 用具三类:收录深度 ============
//
// 装备图鉴 / 法宝谱 / 丹方录此前只有「收没收录」两态:一个 id 进过表,格子就亮着,
// 从此再没有下文。可这三样东西的深度本来就存在别处 —— 装备见过的成色、法宝祭炼到
// 几重、丹方读到几分熟 —— 那些数一直在参与结算,只是没在图鉴里露面。
//
// 与灵材谱同一套做法:**不回写一份新状态去记「第几层」**,而是按已有的状态分层揭示,
// 并各附一句「还差什么」。这样旧存档立刻就有得看,也不会出现两处记录互相分叉。
//
// 深度取自:装备见闻(lore.equipLore)与逐模板器谱(lore.blueprintLore)、
// 法宝祭炼重数(inventory.artifacts)、丹方掌握度(lore.recipeLore)。

/**
 * 装备收录深度:0 未录 / 1 已入目 / 2 曾上手 / 3 见过天品
 *
 * 「曾上手」这一档是拿**玩家自己能决定的事**换来的(强化一件、或把它装上身),
 * 而第三档仍是运气(撞见天品以上的成色)。原先的第二档是「见过精品」——
 * 对低阶模板要等运气,玩家在图鉴里干看着,推不动它。
 */
export const EQUIP_STAGE_NAMES = ["未录", "已入目", "曾上手", "见过天品"] as const;
export const EQUIP_STAGE_MAX = 3;

/** 分档的品质由此而来 —— 不写魔数,改品质表时这里跟着走 */
const EQUIP_STAGE3_RANK = qualityDef("heaven").rank;

const EQUIP_HINTS = [
  "尚未见过此物 —— 多在地界里走动。",
  "见过形制了 —— 强化一件、或把它装上身,才算上手。",
  "用过了 —— 再往上就看运气:见一件天品以上的成色。",
  "",
] as const;

/** 见闻记录:该模板见过的最高品质档、最高层级,以及是否亲手用过(u) */
export interface EquipSeen {
  /** 最高品质 rank */
  q: number;
  /** 最高层级 */
  t: number;
  /** 是否亲手用过(强化过或装备过):1 = 用过 */
  u?: number;
}

/** 某件装备在「见过什么成色」上走到哪一层 */
export function equipStage(seen: EquipSeen | undefined, collected: boolean): number {
  if (!seen) return collected ? 1 : 0;
  if (seen.q >= EQUIP_STAGE3_RANK) return 3;
  if (seen.u) return 2;
  return 1;
}

/**
 * 装备图鉴条目:风味 + 功用 + 亲眼见过的最好成色。
 *
 * 平铺数值随掉落层级折算,所以「见过什么成色」是这个模板唯一说得清的深度 ——
 * 它同时回答了「这东西上限在哪」与「我刷的地界够不够高」。
 */
export function describeEquipment(
  def: EquipmentTemplate,
  seen: EquipSeen | undefined,
  collected: boolean,
  blueprintMastery = 0,
): CodexEntry {
  const stage = equipStage(seen, collected);
  const lines = [def.desc, equipFuncText(def)].filter(Boolean);
  if (stage >= 1 && seen) {
    lines.push(`见过最好的:${qualityOfRank(seen.q).name} · ${seen.t} 阶`);
  }
  const mastery = clampBlueprintMastery(blueprintMastery);
  if (isBlueprintMastered(mastery)) lines.push("器谱:已读通");
  else if (mastery > 0) lines.push(`器谱:研读 ${formatPercent(mastery)}`);
  return {
    id: def.id,
    name: def.name,
    desc: lines.join("\n"),
    meta: equipMetaText(def),
    quality: seen ? qualityOfRank(seen.q).id : undefined,
    stage,
    stageName: EQUIP_STAGE_NAMES[stage]!,
    badge: stage >= EQUIP_STAGE_MAX ? "极" : "",
    hint: EQUIP_HINTS[stage]!,
    foot: { label: "收录时间", value: "" },
  };
}

/** 品质 rank → 品质定义(见闻只存了 rank;回头要查名字) */
function qualityOfRank(rank: number) {
  const r = Math.max(0, Math.min(8, Math.floor(rank || 0)));
  return QUALITIES.find((q) => q.rank === r) ?? QUALITIES[0]!;
}

/** 法宝收录深度:0 未录 / 1 已录 / 2 曾祭炼 / 3 祭炼圆满 */
export const ARTIFACT_STAGE_NAMES = ["未录", "已录", "曾祭炼", "祭炼圆满"] as const;
export const ARTIFACT_STAGE_MAX = 3;

const ARTIFACT_HINTS = [
  /*
   * 第 514 轮:原话是「尚未见过此宝 —— 高阶地界才出得上品」。
   * 而这一条**正对着某一件**法宝说话 —— 它有自己的 `fromTier`，
   * 故可以说出确切层数（见 describeArtifact 里对 stage 0 的覆盖）。
   * 这一句作为兜底保留，正常路径不会再走到。
   */
  "尚未见过此宝。",
  "录在册上了,还没拿它炼过一重 —— 祭炼过后,被动与神通各强八分。",
  "炼过几重了 —— 炼到九重,才算把它用透。",
  "",
] as const;

/** 某件法宝走到哪一层(等级取自玩家自己的那一件) */
export function artifactStage(level: number, collected: boolean): number {
  const lv = Math.max(0, Math.min(ARTIFACT_MAX_LEVEL, Math.floor(level || 0)));
  if (lv >= ARTIFACT_MAX_LEVEL) return 3;
  if (lv >= 1) return 2;
  return collected ? 1 : 0;
}

/** 法宝谱条目:风味 + 功用(按本人祭炼等级) */
export function describeArtifact(def: ArtifactDef, level: number, collected: boolean): CodexEntry {
  const stage = artifactStage(level, collected);
  return {
    id: def.id,
    name: def.name,
    desc: [
      def.desc,
      artifactFuncText(def, level),
      /*
       * 节拍(见 ui/artifactBeat)—— 图鉴与法宝谱读同一份。
       * 「随身常在」的那一件不写:它的 desc 已经说了常在,再说一遍是同屏两遍。
       */
      artifactBeatIsRedundant(def) ? "" : `节拍 · ${artifactBeatText(def)}`,
    ]
      .filter(Boolean)
      .join("\n"),
    meta: artifactMetaText(def),
    color: qualityDef(def.quality).color,
    quality: def.quality,
    stage,
    stageName: ARTIFACT_STAGE_NAMES[stage]!,
    badge: stage >= ARTIFACT_STAGE_MAX ? "满" : "",
    /*
     * 「尚未见过」这一档可以说得比兜底更准:这件法宝有自己的 fromTier ——
     * 直接把它报出来，玩家就知道该往哪一层去。
     */
    hint:
      stage === 0
        ? /*
           * 「阶」不是「层」（第 532 轮）。
           *
           * 本作里三个字各指一件事:
           *   品  品质（凡品 / 良品 / … / 神品）
           *   阶  区域层级（tier 1~32，对应 32 处地界）
           *   层  境界小层（金丹·三层）
           *
           * 而这一句第 514 轮写的是「第 N 层」—— 读者会问是金丹九层还是第 9 号地界。
           * `itemText` 里同一件事用的是「N 阶起可现世」，故这里跟它对齐。
           * 判据见 core/tierTermUniform.spec。
           */
          `尚未见过此宝 —— 到第 ${def.fromTier} 阶（${worldNameOfTier(def.fromTier)}）起才可能掉落。`
        : ARTIFACT_HINTS[stage]!,
    foot: {
      label: "祭炼",
      value: `${Math.max(0, Math.min(ARTIFACT_MAX_LEVEL, Math.floor(level || 0)))}/${ARTIFACT_MAX_LEVEL} 重`,
    },
  };
}

/** 丹方录收录深度:0 未录 / 1 已录 / 2 已得方 / 3 通晓 */
export const PILL_STAGE_NAMES = ["未录", "已录", "已得方", "通晓"] as const;
export const PILL_STAGE_MAX = 3;

const PILL_HINTS = [
  "尚未见过此丹。",
  "见过成品,方子还没到手。",
  "方子在手,开炉炼熟它。",
  "",
] as const;

/** 无方之丹(只掉不炼)的收尾话:免得玩家满世界找一本不存在的方子 */
export const PILL_NO_RECIPE_HINT = "此丹本无方 —— 只在历练与际遇里偶得,炼不出来。";

/**
 * 某味丹走到哪一层。
 * 无方之丹到「已录」即顶(阶段名照给,但上限只有 1)—— 界面上用 hint 说明缘由。
 */
export function pillStage(def: PillDef, collected: boolean, mastery: number): number {
  if (!collected) return 0;
  if (!def.recipe) return 1;
  const m = Math.max(0, Math.min(1, mastery));
  if (m >= 1) return 3;
  if (m > 0) return 2;
  return 1;
}

/** 丹方录条目:风味 + 服之如何 + 来路 */
export function describePill(def: PillDef, collected: boolean, mastery: number): CodexEntry {
  const stage = pillStage(def, collected, mastery);
  const cap = def.recipe ? PILL_STAGE_MAX : 1;
  const top = stage >= cap;
  return {
    id: def.id,
    name: def.name,
    desc: [def.desc, pillFuncText(def)].filter(Boolean).join("\n"),
    meta: pillMetaText(def),
    color: qualityDef(def.quality).color,
    quality: def.quality,
    stage,
    stageName: PILL_STAGE_NAMES[stage]!,
    badge: top && stage >= PILL_STAGE_MAX ? "通" : "",
    hint: top ? (def.recipe ? "" : PILL_NO_RECIPE_HINT) : PILL_HINTS[stage]!,
    foot: def.recipe
      ? { label: "丹方掌握", value: `${Math.round(Math.max(0, Math.min(1, mastery)) * 100)}%` }
      : { label: "来路", value: "偶得" },
  };
}

export function equipCodex(): CodexCat {
  const lore = useLoreStore();
  const quests = useQuestsStore();
  const owned = new Set(quests.collections.equip);
  const entries = EQUIPMENT_TEMPLATES.map((def) => ({
    ...describeEquipment(
      def,
      lore.equipSeen(def.id),
      owned.has(def.id),
      lore.blueprintMastery(def.id),
    ),
    foot: {
      label: "收录时间",
      value: collectedTimeText(
        quests.collectedAt[`equip:${def.id}`],
        quests.collectedMoment[`equip:${def.id}`],
      ),
    },
  })).sort((a, b) => b.stage - a.stage);
  const seen = entries.filter((e) => e.stage >= 1).length;
  const best = entries.filter((e) => e.stage >= EQUIP_STAGE_MAX).length;
  return {
    key: "equip",
    name: "装备图鉴",
    hint: `已入目 ${seen}/${EQUIPMENT_TEMPLATES.length} · 见过天品 ${best}`,
    source: CODEX_SOURCES.equip,
    entries,
  };
}

export function artifactCodex(): CodexCat {
  const inventory = useInventoryStore();
  const quests = useQuestsStore();
  const owned = new Set(quests.collections.artifact);
  const levelOf = new Map(inventory.artifacts.map((a) => [a.defId, a.level]));
  const entries = byBest(
    ARTIFACTS.map((def) => ({
      rank: qualityDef(def.quality).rank,
      entry: {
        ...describeArtifact(def, levelOf.get(def.id) ?? 0, owned.has(def.id)),
        foot: {
          label: "收录时间",
          value: collectedTimeText(
            quests.collectedAt[`artifact:${def.id}`],
            quests.collectedMoment[`artifact:${def.id}`],
          ),
        },
      },
    })),
  );
  const seen = entries.filter((e) => e.stage >= 1).length;
  const full = entries.filter((e) => e.stage >= ARTIFACT_STAGE_MAX).length;
  return {
    key: "artifact",
    name: "法宝谱",
    hint: `已录 ${seen}/${ARTIFACTS.length} · 祭炼圆满 ${full}`,
    source: CODEX_SOURCES.artifact,
    entries,
  };
}

export function pillCodex(): CodexCat {
  const lore = useLoreStore();
  const quests = useQuestsStore();
  const owned = new Set(quests.collections.pill);
  const entries = byBest(
    PILLS.map((def) => ({
      rank: qualityDef(def.quality).rank,
      entry: {
        ...describePill(def, owned.has(def.id), lore.recipeMastery(def.id)),
        foot: {
          label: "收录时间",
          value: collectedTimeText(
            quests.collectedAt[`pill:${def.id}`],
            quests.collectedMoment[`pill:${def.id}`],
          ),
        },
      },
    })),
  );
  const seen = entries.filter((e) => e.stage >= 1).length;
  const known = entries.filter((e) => e.stage >= 2).length;
  const mastered = entries.filter((e) => e.stage >= PILL_STAGE_MAX).length;
  return {
    key: "pill",
    name: "丹方录",
    hint: `已录 ${seen}/${PILLS.length} · 得方 ${known} · 通晓 ${mastered}`,
    source: CODEX_SOURCES.pill,
    entries,
  };
}

// ============ 灵兽册 ============
//
// 灵兽册的深度不是"知道它多少"而是"我与它同行到哪一步" —— 玩家在名号页本就能
// 看全一只灵兽的数与性格,图鉴不藏任何信息,深浅记的是一段真实相伴史:
// 结缘之外,唤作过伴(曾相伴)、此刻仍伴(相伴中)。曾相伴一档由 player.setPet
// 记进 quests.petCompanions(见灵兽册在 quests store 的配套字段),同一件事只记一处。

/** 灵兽册收录深度:0 未录 / 1 已结缘 / 2 曾相伴 / 3 相伴中 */
export const PET_STAGE_NAMES = ["未录", "已结缘", "曾相伴", "相伴中"] as const;
export const PET_STAGE_MAX = 3;

const PET_HINTS = [
  "尚未结缘 —— 多在地界间走动。",
  "结缘是头一档。唤它相伴一程,册上便记「曾相伴」。",
  "曾唤以为伴。若此刻仍随你身侧,便是「相伴中」。",
  "",
] as const;

/**
 * 档位的及格线:
 * - 未结缘一律 0 —— current 再"真"也不发明一段相遇;
 * - 相伴中(3)必须建立在**记过档的**曾相伴上,current 单独撑不起最深的档;
 * - 正伴着的至少算「曾相伴」—— 哪怕曾相伴标记缺失,也不落回只结缘。
 */
export function petStage(status: {
  collected: boolean;
  wasCompanion: boolean;
  current: boolean;
}): number {
  if (!status.collected) return 0;
  if (status.current && status.wasCompanion) return 3;
  if (status.wasCompanion) return 2;
  if (status.current) return 2;
  return 1;
}

/** 灵兽册条目:风味 + 它给我什么 + 与玩家的相伴档 */
export function describePet(
  def: PetDef,
  stage: number,
  collectedAt?: number,
  petMoment?: { life: number; age: number },
): CodexEntry {
  const lv = Math.max(0, Math.min(PET_STAGE_MAX, Math.floor(stage || 0)));
  const q = qualityDef(def.quality);
  return {
    id: def.id,
    name: def.name,
    desc: [
      def.desc,
      // 契语(它对你说的那一句)排在 flavor 之后、数值之前 —— 收进图鉴就是「见过这一只」的凭证
      petVow(def.id),
      petFuncText(def),
      /*
       * 族类 —— 「这一只是什么」（第 439 轮）。
       *
       * 与名号页同源（`beastFamilyName`）。两处资料此前不一致：名号页第 438 轮
       * 已有族名，而图鉴这一册没有 —— 同一只灵兽，两处读到的信息不一样。
       *
       * 排在功能之后、性格之前：族类是**先天**的品类，性格是**后天**的走法，
       * 先说「它是什么」，再说「它怎么走」。
       */
      `族类 ${beastFamilyName(def.family)}`,
      `性格 ${PERSONALITY_NAMES[def.personality]}:${personalityDesc(def.personality)}`,
      petTraitText(def),
    ]
      .filter(Boolean)
      .join("\n"),
    meta: q.name,
    icon: def.icon,
    color: q.color,
    quality: def.quality,
    stage: lv,
    stageName: PET_STAGE_NAMES[lv]!,
    badge: lv >= PET_STAGE_MAX ? "伴" : "",
    hint: PET_HINTS[lv]!,
    foot: {
      label: "收录时间",
      value: collectedTimeText(collectedAt, petMoment),
    },
  };
}

export function petCodex(): CodexCat {
  const quests = useQuestsStore();
  const player = usePlayerStore();
  const collectedSet = new Set(quests.collections.pet);
  const companionSet = new Set(quests.petCompanions);
  // 品阶降序 → 相伴档降序 → 原序:同品阶内保住宠物表的手排叙事序
  const rows = PETS.map((def, idx) => ({
    idx,
    rank: qualityDef(def.quality).rank,
    entry: describePet(
      def,
      petStage({
        collected: collectedSet.has(def.id),
        wasCompanion: companionSet.has(def.id),
        current: player.petId === def.id,
      }),
      quests.collectedAt[`pet:${def.id}`],
      quests.collectedMoment[`pet:${def.id}`],
    ),
  }));
  const entries = rows
    .sort((a, b) => b.rank - a.rank || b.entry.stage - a.entry.stage || a.idx - b.idx)
    .map((r) => r.entry);
  const known = entries.filter((e) => e.stage >= 1).length;
  return {
    key: "pet",
    name: "灵兽册",
    hint: `已结缘 ${known}/${PETS.length}`,
    source: CODEX_SOURCES.pet,
    entries,
  };
}

/** 其余四类仍是「收没收录」两态，按同一套卷目标题与来源装配。 */
function makeCollectionCat(
  key: CollectionCategory,
  name: string,
  ownedIds: string[],
  defs: {
    id: string;
    name: string;
    desc?: string;
    meta?: string;
    color?: string;
    rank?: number;
    quality?: QualityId;
  }[],
): CodexCat {
  const quests = useQuestsStore();
  const owned = new Set(ownedIds);
  const rows = defs
    .map((d, idx) => ({
      idx,
      rank: d.rank ?? 0,
      entry: {
        id: d.id,
        name: d.name,
        desc: d.desc ?? "",
        meta: d.meta ?? "",
        color: d.color,
        quality: d.quality,
        stage: owned.has(d.id) ? 1 : 0,
        stageName: "",
        badge: "",
        hint: "",
        foot: {
          label: "收录时间",
          value: collectedTimeText(
            quests.collectedAt[`${key}:${d.id}`],
            quests.collectedMoment[`${key}:${d.id}`],
          ),
        },
      },
    }))
    .sort((a, b) => b.rank - a.rank || b.entry.stage - a.entry.stage || a.idx - b.idx);
  const entries = rows.map((r) => r.entry);
  const known = entries.filter((e) => e.stage >= 1).length;
  return { key, name, hint: `${known}/${defs.length}`, source: CODEX_SOURCES[key], entries };
}

/**
 * 九册图鉴的唯一装配处。
 *
 * 人物页只读总数，藏珍页要逐册展开；两边若各自拼一遍条目，装备「已入目」、
 * 灵材「已辨识」、悟道「已见」这些 stage 语义迟早会跟收藏 id 分叉。
 */
export function collectionCodex(): CodexCat[] {
  const c = useQuestsStore().collections;
  return [
    equipCodex(),
    makeCollectionCat(
      "gongfa",
      "功法阁",
      c.gongfa,
      GONGFA.map((g) => ({
        id: g.id,
        name: g.name,
        desc: [g.desc, gongfaFuncText(g)].filter(Boolean).join("\n"),
        meta: gongfaMetaText(g),
        color: qualityDef(g.quality).color,
        rank: qualityDef(g.quality).rank,
        quality: g.quality,
      })),
    ),
    branchCodex(),
    pillCodex(),
    materialCodex(),
    artifactCodex(),
    petCodex(),
    makeCollectionCat(
      "event",
      "见闻志",
      c.event,
      EVENTS.map((e) => ({
        id: e.id,
        name: e.title,
        desc: e.text,
        meta: chainOfEvent(e.id) ? "奇缘" : "历练际遇",
      })),
    ),
    makeCollectionCat(
      "talent",
      "天赋鉴",
      c.talent,
      TALENTS.map((t) => ({
        id: t.id,
        name: t.name,
        desc: t.desc,
        meta: "先天之姿",
        color: TALENT_GRADE_COLORS[t.grade],
        rank: t.grade,
      })),
    ),
  ];
}

/**
 * 收录时刻的人话 —— 改用**道历**(见 ui/codexMoment):「第 3 世 · 42 岁」。
 *
 * 从前这里 `new Date(ts).toLocaleString("zh-CN", …)`,于是全作唯一一处露出
 * 现实世界的钟就长在图鉴的页脚上,还带时区(同一份存档在东八区与 UTC 读到不同日期)。
 *
 * 现在按收录时记下的世界内读数说事。缺读数(旧档)时照实说「早年收录」——
 * 与从前同一条诚实口径,只是不再补一个机房日期。
 *
 * 保留 `ts` 入参:调用方不必为此改一圈,而「早于这一栏存在的旧档」与
 * 「有毫秒却没有道历」本来就是同一批条目。
 */
export function collectedTimeText(
  ts: number | undefined,
  moment?: { life: number; age: number },
): string {
  void ts;
  return codexMomentText(moment);
}
