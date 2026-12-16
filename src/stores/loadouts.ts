/** 构筑快照 —— 保存/切换整套 Build(功法+法宝+装备) */
import { defineStore } from "pinia";
import { ref } from "vue";
import type { EquipSlot, Loadout } from "@/types";
import { persistConfig } from "@/utils/storage";
import { clipName, NAME_MAX } from "@/utils/nameLimit";
import { EQUIP_SLOT_NAMES } from "@/data/equipment";
import { asArray, asStringArray } from "@/utils/saveShape";

export const MAX_LOADOUTS = 6;

export const useLoadoutsStore = defineStore(
  "loadouts",
  () => {
    const list = ref<Loadout[]>([]);

    /**
     * 存档修复:配装列表被写坏时,配装页会在渲染期抛错。
     *
     * 只查外层形状还不够(F72):一份 `subGongfa:[{"toString":null}]` /
     * `equipment:{weapon:{"toString":null}}` / `name:12345` 的构筑能过旧 filter,
     * 而后玩家点「切换构筑」时 `applyLoadout` 会 `cultivation.learned[g]`
     * （对象当属性键 → ToPrimitive 抛 TypeError）、模板串用 name、按槽位取 uid。
     * 故逐项收形:
     *  · `subGongfa` / `artifactIds` 只留非空字符串并去重（是否已学由 applyLoadout
     *    既有的「缺失只跳过并计数」回答 —— 读档不替玩家删掉跨世将重新学回的构筑）；
     *  · `equipment` 的槽位必须是真实 EquipSlot、值必须是非空字符串；
     *  · `name` / `seal` / `mainGongfa` 只收字符串（name 按写入口同一上限裁）。
     * 外层坏形状（equipment 非对象、两个数组栏不是数组）仍整条丢 —— 与既有契约一致。
     */
    function sanitize(): void {
      const clean: Loadout[] = [];
      for (const raw of asArray<unknown>(list.value)) {
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
        const l = raw as Partial<Loadout> & { equipment?: unknown };
        if (typeof l.id !== "string" || !l.id) continue;
        if (!l.equipment || typeof l.equipment !== "object" || Array.isArray(l.equipment)) continue;
        if (!Array.isArray(l.subGongfa) || !Array.isArray(l.artifactIds)) continue;
        const equipment: Partial<Record<EquipSlot, string>> = {};
        for (const [slot, uid] of Object.entries(l.equipment as Record<string, unknown>)) {
          if (!Object.prototype.hasOwnProperty.call(EQUIP_SLOT_NAMES, slot)) continue;
          if (typeof uid !== "string" || !uid) continue;
          equipment[slot as EquipSlot] = uid;
        }
        clean.push({
          id: l.id,
          name:
            typeof l.name === "string" && l.name.trim()
              ? clipName(l.name.trim(), NAME_MAX)
              : "无名构筑",
          seal: typeof l.seal === "string" ? l.seal : "道",
          mainGongfa: typeof l.mainGongfa === "string" ? l.mainGongfa : null,
          subGongfa: [...new Set(asStringArray(l.subGongfa))],
          artifactIds: [...new Set(asStringArray(l.artifactIds))],
          equipment,
        });
      }
      // 坏档不许列出超过上限的快照（B3）：界面「已存 7 / 6」与槽位语义都守 MAX_LOADOUTS
      list.value = clean.slice(0, MAX_LOADOUTS);
    }

    function add(loadout: Loadout): boolean {
      if (list.value.length >= MAX_LOADOUTS) return false;
      list.value = [...list.value, loadout];
      return true;
    }

    function remove(id: string): void {
      list.value = list.value.filter((l) => l.id !== id);
    }

    return { list, add, remove, sanitize };
  },
  { persist: persistConfig("loadouts") },
);
