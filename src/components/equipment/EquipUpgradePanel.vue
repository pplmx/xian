<script setup lang="ts">
/**
 * 强化面板 —— 「强化 +N / 上限」「每级加成」「尚差」「连强到顶」一组
 * (拆自 EquipmentDetailDialog)。
 *
 * 状态在 store 的自读 pinia:面板自读 ui.equipDetailUid + inventory,与宿主
 * 拿到同一份 inst;成本与预览全走 core/forge(equipUpgradeCost /
 * planEquipmentUpgradeAll / upgradeEquipmentAll),面板不持任何独立账。宿主页脚的
 * 「强 化」按钮另有
 * upCost/upAffordable 两条同名 computed —— 两处读的是**同一个核心函数**,
 * 同一 uid 必得同一账,不存在第二份真值;拆开是为了面板自成一体、宿主页脚
 * 不依赖子面板的内部状态。
 */
import { computed } from "vue";
import { useUiStore } from "@/stores/ui";
import { useInventoryStore } from "@/stores/inventory";
import { useResourcesStore } from "@/stores/resources";
import {
  equipLevelCap,
  equipUpgradeCost,
  forgeShortfall,
  planEquipmentUpgradeAll,
  upgradeEquipmentAll,
} from "@/core/forge";
import { EQUIP_LEVEL_BONUS } from "@/data/constants";
import { formatGN, formatPercent } from "@/utils/format";
import { gnZero, isZero } from "@/utils/gnum";
import BatchSpendLedger from "@/components/common/BatchSpendLedger.vue";

const ui = useUiStore();
const inventory = useInventoryStore();
const resources = useResourcesStore();

const inst = computed(() =>
  ui.equipDetailUid ? inventory.findItem(ui.equipDetailUid) : undefined,
);

const upCost = computed(() => (inst.value ? equipUpgradeCost(inst.value.uid) : null));
/** 付不起即灰:强化要器灵尘与灵石两道账,缺一不可(与 forge.upgradeEquipment 同口径) */
const upAffordable = computed(() => {
  const c = upCost.value;
  if (!c) return false;
  return resources.hasSmall("dust", c.dust) && resources.hasStone(c.stone);
});
/** 两道账各差多少 —— 只列真短的那一样（不印「尚差 器灵尘×0」） */
const short = computed(() =>
  upCost.value
    ? forgeShortfall(upCost.value, {
        dust: resources.dust,
        spiritStone: resources.spiritStone,
      })
    : { dust: 0, wudao: 0, stone: gnZero() },
);
/** 连强本轮总账:库存能连几档、吃多少、止于料尽还是满级。 */
const upgradePlan = computed(() => (inst.value ? planEquipmentUpgradeAll(inst.value.uid) : null));
const batchActionLabel = computed(() => {
  if (!upAffordable.value) return "连强到顶 · 当前材料不足";
  if (!upgradePlan.value) return "连强到顶";
  const stop = upgradePlan.value.ended === "broke" ? "连强料尽" : "连强到顶";
  return `${stop} · ${upgradePlan.value.count} 档 · 耗 器灵尘 ${upgradePlan.value.dust} · 灵石 ${formatGN(upgradePlan.value.stone)}`;
});

/** 连强:按本轮计划点到器灵尘/灵石见底或满级(forge.upgradeEquipmentAll 同账)。 */
function doUpgradeAll(): void {
  if (inst.value) upgradeEquipmentAll(inst.value.uid);
}
</script>

<template>
  <template v-if="inst && upCost">
    <div class="ink-divider my-3" />
    <!--
      `data-equipment-upgrade-price` 是给判据的落点:器评帖里现在有三处
      「器灵尘×N」(重铸、封存、强化),而「强化写着扣多少就要扣多少」那条
      判据必须读**强化这一处**的价 —— 从前它取的是弹窗里第一处匹配,
      工坊往上挪之后第一处变成了重铸价,判据当场红(所见非所付)。
    -->
    <p class="flex items-center justify-between text-body text-ink-faint">
      <span>强化 +{{ inst.level + 1 }} / 上限 {{ equipLevelCap() }}</span>
      <span class="tabular" data-equipment-upgrade-price
        >器灵尘×{{ formatGN(upCost.dust) }} · 灵石 {{ formatGN(upCost.stone) }}</span
      >
    </p>
    <!-- 代价有了,这一级给什么也要在 —— 基础攻防血按 (1+级数×12%) 叠乘,读 EPQUIP_LEVEL_BONUS 不手写 -->
    <p class="mt-0.5 text-note text-ink-faint">
      强化每级:基础攻防血 ×(1 + 级数 ×{{ formatPercent(EQUIP_LEVEL_BONUS, 0) }})
    </p>
    <!-- 付不起就把缺摆出来:灰按钮只说不许,不告诉差多少等于没说完(与法宝炼化同款) -->
    <p v-if="!upAffordable" class="mt-1 text-note text-cinnabar tabular">
      <span v-if="short.dust > 0">尚差 器灵尘×{{ formatGN(short.dust) }}</span>
      <span v-if="!isZero(short.stone)"
        >{{ short.dust > 0 ? "· " : "尚差 " }}灵石 {{ formatGN(short.stone) }}</span
      >
    </p>
    <!--
      连强不是「一路到满级」的承诺:材料只够几档时,本轮就只做几档。
      预告、按钮文案与结算同读 planEquipmentUpgradeAll。
    -->
    <BatchSpendLedger
      v-if="upgradePlan && upgradePlan.count > 0"
      id="equip-batch-plan"
      seal="铸"
      :status="upgradePlan.ended === 'max' ? '可至满级' : '料尽止'"
      :tone="upgradePlan.ended === 'max' ? 'qing' : 'cinnabar'"
      data-equip-batch-plan
      :data-equip-batch-count="upgradePlan.count"
      :data-equip-batch-from="upgradePlan.fromLevel"
      :data-equip-batch-to="upgradePlan.toLevel"
      :data-equip-batch-dust="upgradePlan.dust"
      :data-equip-batch-ended="upgradePlan.ended"
    >
      <template #title>
        本轮连强至 +{{ upgradePlan.toLevel }}，共 {{ upgradePlan.count }} 档
      </template>
      <template #detail>
        耗 器灵尘×{{ formatGN(upgradePlan.dust) }} · 灵石 {{ formatGN(upgradePlan.stone) }}
      </template>
    </BatchSpendLedger>
    <button
      class="btn-ghost mt-2 w-full !py-1.5 !text-body"
      :disabled="!upAffordable"
      :aria-label="batchActionLabel"
      :aria-describedby="upgradePlan && upgradePlan.count > 0 ? 'equip-batch-plan' : undefined"
      @click="doUpgradeAll"
    >
      <template v-if="upAffordable && upgradePlan">
        {{
          upgradePlan.ended === "broke"
            ? `连强料尽 · ${upgradePlan.count} 档`
            : `连强到顶 · ${upgradePlan.count} 档`
        }}
      </template>
      <template v-else>连强到顶</template>
    </button>
  </template>
</template>
