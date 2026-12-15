/**
 * 构筑服务 —— 捕获当前整套 Build / 一键切换
 */
import type { EquipSlot, Loadout } from "@/types";
import { uid } from "@/utils/id";
import { equipmentTemplate } from "@/data/equipment";
import { artifactSlotsFor } from "@/data/artifacts";
import { artifactSlotBonus } from "./heritageEffects";
import { gongfaDef } from "@/data/gongfa";
import { usePlayerStore } from "@/stores/player";
import { useInventoryStore } from "@/stores/inventory";
import { useCultivationStore } from "@/stores/cultivation";
import { useDongfuStore } from "@/stores/dongfu";
import { useLoadoutsStore, MAX_LOADOUTS } from "@/stores/loadouts";
import { clipName, NAME_MAX } from "@/utils/nameLimit";
import { asStringArray } from "@/utils/saveShape";
import { detectBuild } from "./buildDetect";
import { notify } from "./notify";

/** 保存当前构筑为快照 */
/**
 * 法宝席位上限 —— 基础位 + 传承加成。
 *
 * 这里只有一处定义:整理装配表要用它,而卷首眉批也要用它判断「手里还有没上阵的」。
 * 两处各拼一次「artifactSlotsFor(major) + artifactSlotBonus(heritage)」，
 * 迟早会在某次改动后分叉 —— 那时眉批会建议「法宝有空位」而装配页说没有。
 */
export function artifactSeatCap(): number {
  const player = usePlayerStore();
  return artifactSlotsFor(player.major) + artifactSlotBonus(player.reincarnation.heritage);
}

export function captureLoadout(name: string): Loadout | null {
  const inventory = useInventoryStore();
  const cultivation = useCultivationStore();
  const player = usePlayerStore();
  const loadouts = useLoadoutsStore();
  if (loadouts.list.length >= MAX_LOADOUTS) {
    notify(`构筑最多保存 ${MAX_LOADOUTS} 套,请先删去一套`, "warn");
    return null;
  }
  const detected = detectBuild(player.finalStats.mods);
  const loadout: Loadout = {
    id: uid(),
    name: clipName(name.trim(), NAME_MAX) || detected?.style.name || "无名构筑",
    seal: detected?.style.seal ?? "道",
    mainGongfa: cultivation.mainGongfa,
    subGongfa: [...cultivation.subGongfa],
    artifactIds: [...inventory.equippedArtifacts],
    equipment: { ...inventory.equipped },
  };
  loadouts.add(loadout);
  notify(`构筑「${loadout.name}」已存入行囊`, "success");
  return loadout;
}

/** 一键切换构筑;缺失的部件跳过并汇报 */
export function applyLoadout(id: string): boolean {
  const inventory = useInventoryStore();
  const cultivation = useCultivationStore();
  const dongfu = useDongfuStore();
  const loadouts = useLoadoutsStore();
  const loadout = loadouts.list.find((l) => l.id === id);
  if (!loadout) return false;
  let missing = 0;

  // 装备
  for (const slot of Object.keys(loadout.equipment) as EquipSlot[]) {
    const itemUid = loadout.equipment[slot];
    // 读档修形已把槽值收成非空字符串；这里再挡一次内存里被别的路径写坏的形状
    if (typeof itemUid !== "string" || !itemUid) continue;
    const item = inventory.findItem(itemUid);
    if (item && equipmentTemplate(item.templateId)?.slot === slot) {
      inventory.equip(itemUid, slot);
    } else {
      // 部件已不存在(跨世被清/被销毁):不要再裸脱这格 —— 那会把新世已穿好的
      // 当前装备剥下来(旧快照按 uid 存,转世清空 items 后整份失效)。只计缺失、跳过。
      missing += 1;
    }
  }
  // 功法 —— 先定「套用后的主修」:快照的主修若没学 / 不是主修类,保留当前主修。
  // 主修席只有一格,而辅修席多格:坏构筑能把同一门 main 类功法同时写进两处,
  // 若原样落库,gongfaMods 会把它算两遍(与 cultivation.sanitize 的「幽灵占席」同一纪律)。
  const snapshotMain = typeof loadout.mainGongfa === "string" ? loadout.mainGongfa : null;
  if (
    snapshotMain &&
    cultivation.learned[snapshotMain] &&
    gongfaDef(snapshotMain)?.type === "main"
  ) {
    cultivation.equipMain(snapshotMain);
  } else if (snapshotMain) {
    missing += 1;
  }
  const effectiveMain = cultivation.mainGongfa;
  const subCap = dongfu.subGongfaSlots;
  // 快照里的辅修表也按「一条 = 一件」读:重复条目只算一次;main 类功法不得占辅修席。
  // 坏构筑(导入/手改档)可以带进这两种越界内容,原样赋值就是词条双计。
  const wantedSubs = [...new Set(asStringArray(loadout.subGongfa))];
  const validSubs = wantedSubs.filter((g) => gongfaDef(g)?.type !== "main");
  const learnedSubs = validSubs.filter((g) => cultivation.learned[g]);
  // 缺失只算「没学/没了」:已习得但超装着上限的只是「装不下」,不是「缺失」——
  // 把超上限的也算成缺失,玩家会以为部件丢了。
  missing += validSubs.length - learnedSubs.length;
  const seatedSubs = learnedSubs.filter((g) => g !== effectiveMain);
  const subOverCap = Math.max(0, seatedSubs.length - subCap);
  cultivation.subGongfa = seatedSubs.slice(0, subCap);
  // 法宝
  const artifactCap = artifactSeatCap();
  const owned = new Set(inventory.artifacts.map((a) => a.defId));
  // 同一件法宝重复写进快照 = 佩戴表重复 = 白拿多份被动(F53 在读档侧已按 defId 去重)
  const wantedArts = [...new Set(asStringArray(loadout.artifactIds))];
  const ownedArts = wantedArts.filter((a) => owned.has(a));
  missing += wantedArts.length - ownedArts.length;
  const artOverCap = Math.max(0, ownedArts.length - artifactCap);
  inventory.equippedArtifacts = ownedArts.slice(0, artifactCap);

  const overCap = subOverCap + artOverCap;
  notify(
    missing > 0
      ? `已切换至「${loadout.name}」(${missing} 处部件缺失,已跳过${
          overCap > 0 ? `;另有 ${overCap} 处超装着上限未上` : ""
        })`
      : overCap > 0
        ? `已切换至「${loadout.name}」(${overCap} 处超装着上限未上)`
        : `已切换至「${loadout.name}」`,
    "success",
  );
  return true;
}

export function deleteLoadout(id: string): void {
  useLoadoutsStore().remove(id);
}
