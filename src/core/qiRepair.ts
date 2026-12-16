/**
 * 以灵气疗伤(修复)
 *
 * 灵气既是突破的门槛,也是「修复」的本钱:负伤、遭心魔时,可耗灵气静养,
 * 立刻平复伤势,而不必干等 buff 自然过期。
 *
 * 代价取标称容量的固定比例 —— 于是它随境界指数增长(容量 ×4/境),
 * 与「上界的灵气/修复是指数级难度」这条设计一致:越往上,一次修复越贵,
 * 而积余机制保证你存得起。
 */
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useCultivationStore } from "@/stores/cultivation";
import { notify } from "./notify";

/** 一次修复耗去标称灵气容量的比例 */
export const QI_REPAIR_COST_RATIO = 0.35;

/** 当前修复代价(随灵气容量指数增长) */
export function qiRepairCost(): number {
  return Math.ceil(usePlayerStore().qiCapValue * QI_REPAIR_COST_RATIO);
}

/** 是否处于可修复状态(身负伤势/心魔) */
export function isInjured(): boolean {
  const cultivation = useCultivationStore();
  // 与 hasBuff/结算同一判据：只认此刻仍生效的，过期未 prune 的不算。
  return cultivation.activeBuffs.some((v) => v.def.id === "injury" || v.def.id === "curse_xinmo");
}

export interface QiRepairView {
  injured: boolean;
  cost: number;
  affordable: boolean;
}

export function qiRepairView(): QiRepairView {
  const resources = useResourcesStore();
  const cost = qiRepairCost();
  return { injured: isInjured(), cost, affordable: resources.qi >= cost };
}

/** 以灵气疗伤:付得起且确有伤势才生效 */
export function repairWithQi(): boolean {
  const player = usePlayerStore();
  const resources = useResourcesStore();
  const cultivation = useCultivationStore();
  if (!isInjured()) {
    notify("你并无伤势或心魔在身", "warn");
    return false;
  }
  const cost = qiRepairCost();
  if (resources.qi < cost) {
    notify(`灵气不足,静养需 ${Math.ceil(cost)} 缕灵气`, "warn");
    return false;
  }
  resources.setQi(resources.qi - cost, player.qiCapValue);
  cultivation.clearNegativeBuffs();
  notify(`你引灵气静养,伤势与心魔尽复(耗灵气 ${Math.ceil(cost)})`, "success");
  return true;
}
