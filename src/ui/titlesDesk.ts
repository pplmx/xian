/**
 * 名号与灵兽的展示装配。
 *
 * 两册的事实仍分别来自 `core/titleProgress`、称号/灵兽数据与玩家当前选择；
 * 这里只把「几成已收」「这一行处于哪一态」翻成卷首与名册共用的读数，
 * 避免组件里同时维护计数、进度条与三套状态文案。
 */

export interface NameBeastMeter {
  owned: number;
  total: number;
  ratio: number;
  complete: boolean;
}

export interface NameBeastEntryState {
  state: "active" | "companion" | "owned" | "locked";
  mark: string;
  label: string;
}

/** 双契总览的一册:当前选择、收藏刻度与下一程都走同一份读数。 */
export interface NameBeastChoice<T extends string = string> {
  id: T;
  label: string;
  mark: string;
  eyebrow: string;
  currentName: string;
  count: number;
  total: number;
  ratio: number;
  note: string;
  complete: boolean;
  dot?: boolean;
}

function finiteCount(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
}

export function nameBeastMeter(owned: number, total: number): NameBeastMeter {
  const safeTotal = finiteCount(total);
  const safeOwned = Math.min(safeTotal, finiteCount(owned));
  return {
    owned: safeOwned,
    total: safeTotal,
    ratio: safeTotal > 0 ? safeOwned / safeTotal : 0,
    complete: safeTotal > 0 && safeOwned === safeTotal,
  };
}

/**
 * 「当前佩印 / 当前相伴」空态那一句 —— 按**已经拥有几件**分支。
 *
 * 谱里的佩戴 / 唤来钮只对已拥有的行渲染（TitlesView 的 `v-if="row.owned"`）。
 * 故 0 顶 / 0 只时叫玩家「从谱里挑一枚 / 从谱里唤一只」是一句**按不下去**的指路：
 * 名号随成就而得、灵兽在历练际遇里结缘，真实入口都不在谱上。
 * 已有但未佩 / 未在伴时，谱里确实有钮可点，才轮到原句。
 */
export function titleEmptyCopy(owned: number): string {
  return finiteCount(owned) > 0
    ? "从名号谱里择一枚佩上，行藏只取当前这一印。"
    : "名号随成就而得 —— 先在功名榜里立一件，再回名号谱佩上。";
}

/** 灵兽那一侧的同一句 —— 0 只时指历练际遇，不指一个没有「唤来」钮的谱。 */
export function petEmptyCopy(owned: number): string {
  return finiteCount(owned) > 0
    ? "从灵兽谱唤来一只，相伴加成随即进入人物总案。"
    : "历练际遇里可结缘一只 —— 结缘而非猎取。";
}

/** 名号行的「佩 / 藏 / 未」只看当前佩戴与拥有状态。 */
export function titleEntryState(row: { owned: boolean; worn: boolean }): NameBeastEntryState {
  // 与 petEntryState 同一条底线：没到手的称号不认佩戴标记（坏档 worn=true 也不发明「佩戴中」）
  if (!row.owned) return { state: "locked", mark: "未", label: "未获得" };
  if (row.worn) return { state: "active", mark: "佩", label: "佩戴中" };
  return { state: "owned", mark: "藏", label: "已收藏" };
}

/**
 * 灵兽行的「伴 / 曾 / 契 / 未」。
 *
 * 四档与图鉴 (`ui/codex` 的 `PET_STAGE_NAMES`) 对齐 —— 此前这里只收
 * `{ owned, active }`,于是**曾经相伴、此刻不随行**的灵兽落回「已结缘」,
 * 那段同行在名册里根本不存在。而 `quests.petCompanions` 的注释明写着它是
 * 「曾相伴/相伴中」档的**唯一来源**,图鉴照做了,名册没读。
 *
 * 底线与 `petStage` 同一条:没结的缘不认相伴标记 —— 旧档里留着标记也不发明一段相遇。
 */
export function petEntryState(row: {
  owned: boolean;
  active: boolean;
  wasCompanion?: boolean;
}): NameBeastEntryState {
  if (!row.owned) return { state: "locked", mark: "未", label: "未结缘" };
  if (row.active) return { state: "active", mark: "伴", label: "相伴中" };
  if (row.wasCompanion) return { state: "companion", mark: "曾", label: "曾相伴" };
  return { state: "owned", mark: "契", label: "已结缘" };
}

/**
 * 四态的**深浅刻度** —— 数值序就是那段同行的深浅:
 * 未结缘 0 < 已结缘 1 < 曾相伴 2 < 相伴中 3(与图鉴 `PET_STAGE_NAMES` 的下标同一条 ladder)。
 *
 * 灵兽谱按命途聚排之后,这一刻度还多担一件事:同一种走法里,「我与它同行到哪一步」
 * 比品阶更该先看 —— 未逢的那几只该沉在段尾,而不是凭高品阶插进已结缘者中间
 * (见 `core/petFateOrder` 的排序键)。刻度只在这里定一份,视图与排序都引它。
 */
export const PET_ENTRY_DEPTH: Record<NameBeastEntryState["state"], number> = {
  locked: 0,
  owned: 1,
  companion: 2,
  active: 3,
};
