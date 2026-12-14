/** 洞府状态 —— 建筑等级与产出 / 灵脉投资 */
import { defineStore } from "pinia";
import { computed, ref } from "vue";
import type { BuildingId, SmallResourceId, StatMods } from "@/types";
import type { VeinId } from "@/data/veins";
import { persistConfig } from "@/utils/storage";
import { BUILDINGS, librarySubGongfaSlots } from "@/data/buildings";
import { VEINS, insightDiscountOf } from "@/data/veins";
import {
  ARRAY_QI_CAP_PER_LEVEL,
  BEAST_MULT_PER_LEVEL,
  FORGE_LEVEL_PER_CAP,
  OFFLINE_CAP_HOURS,
} from "@/data/constants";
import { asNonNegInt, asRecord } from "@/utils/saveShape";
import { mergeMods } from "@/core/statsCalc";
import {
  allDongfuMaxed,
  buildingLevelCapOf,
  buildingModSources,
  capOfBuilding,
  produceOf,
} from "@/core/engineFacilities";
import { veinModsOf, veinStateOf, veinTotalOf } from "@/core/engineVeins";

/**
 * 单脉点数的防溢上界。正常投点远小于它（游容量 100）；只有坏档才可能到这一档，
 * 而上界保证七脉相加仍是有限数（不会把 veinTotal 顶成 Infinity）。
 */
const VEIN_VALUE_CEIL = Math.floor(Number.MAX_SAFE_INTEGER / VEINS.length);

export const useDongfuStore = defineStore(
  "dongfu",
  () => {
    const levels = ref<Record<BuildingId, number>>({
      mansion: 0,
      array: 0,
      alchemy: 0,
      forge: 0,
      field: 0,
      library: 0,
      beast: 0,
    });
    /** 产出小数累积器 */
    const frac = ref({ herb: 0, ore: 0, wudao: 0 });
    /** Phase 30.3 灵脉:主脉方向 + 各脉已投点数 */
    const veinMain = ref<VeinId | null>(null);
    const veinPoints = ref<Record<VeinId, number>>({
      gather: 0,
      craft: 0,
      alchemy: 0,
      insight: 0,
      guard: 0,
      xuanhuang: 0,
      yize: 0,
    });

    const buildingMods = computed<StatMods>(() => {
      // 建筑效果的来源清单由库给出(只算真的建起来了的),合并仍是本作的属性汇总口径
      return mergeMods(buildingModSources(levels.value));
    });

    /** 灵脉属性加成(悟道脉走参悟折扣,不入 mods)—— 每点 × 点数的口径在接入层 */
    const veinMods = computed<StatMods>(() => {
      return veinModsOf(veinStateOf(veinPoints.value, veinMain.value));
    });

    /** 悟道脉参悟折扣(已封顶;换算是唯一入口 insightDiscountOf) */
    const insightDiscount = computed(() => insightDiscountOf(veinPoints.value.insight ?? 0));

    /** 灵脉已投总点数 */
    const veinTotal = computed(() => veinTotalOf(veinStateOf(veinPoints.value, veinMain.value)));

    const offlineCapHours = computed(
      () => OFFLINE_CAP_HOURS[Math.min(levels.value.mansion, OFFLINE_CAP_HOURS.length - 1)]!,
    );
    /** 洞府等级限制其余建筑上限 */
    const buildingLevelCap = computed(() => buildingLevelCapOf(levels.value.mansion));
    /** 建筑实际可达上限:洞府全局闸门与自身品类上限取小(洞府自身不受自己闸门所限) */
    function buildingCap(id: BuildingId): number {
      return capOfBuilding(id, levels.value);
    }
    /** 整座洞府尽善:七座俱已至顶(判据走引擎的 allDongfuMaxed,与 buildingCap 同源) */
    const allBuildingsMaxed = computed(() => allDongfuMaxed(levels.value));
    /** 已启用(等级 > 0)的座数 —— 首页入口与洞府页抬头同读这一份,不许两处各数一遍 */
    const builtCount = computed(
      () => BUILDINGS.filter((b) => (levels.value[b.id] ?? 0) > 0).length,
    );
    const subGongfaSlots = computed(() => librarySubGongfaSlots(levels.value.library));
    const alchemyLevel = computed(() => levels.value.alchemy);
    // 炼器台每 FORGE_LEVEL_PER_CAP 级提高强化上限 1(此前把 2 写死在业务代码里)
    const forgeCapBonus = computed(() => Math.floor(levels.value.forge / FORGE_LEVEL_PER_CAP));
    const qiCapMult = computed(() => 1 + levels.value.array * ARRAY_QI_CAP_PER_LEVEL);
    const beastMult = computed(() => 1 + levels.value.beast * BEAST_MULT_PER_LEVEL);

    function setLevel(id: BuildingId, lv: number): void {
      levels.value = { ...levels.value, [id]: lv };
    }

    /**
     * 存档修复:等级/产出小数/灵脉点数全部收敛为合法值。
     * 损坏的 levels.mansion 会让 offlineCapHours 变 NaN,离线收益全线 NaN,
     * 这是持久化收益来源里唯一没做 sanitize 的一处
     */
    function sanitize(): void {
      const nextLevels = { ...levels.value };
      // 先按品阶钳洞府本体,再按「洞府门」(mansion+1)*5 钳其余 —— 否则陈态等级能
      // 越过自己的门(capOfBuilding),卡面显示 12/10 级、误报「营造尽善」。判据与
      // 卡面/尽善读同一个 capOfBuilding(mansion 自己由 def.maxLevel 定)。
      const mansionCur = nextLevels.mansion;
      if (mansionCur === undefined || !Number.isFinite(mansionCur) || mansionCur < 0)
        nextLevels.mansion = 0;
      else
        nextLevels.mansion = Math.min(Math.floor(mansionCur), capOfBuilding("mansion", nextLevels));
      for (const def of BUILDINGS) {
        if (def.id === "mansion") continue; // 上面已固定
        const cur = nextLevels[def.id];
        if (cur === undefined || !Number.isFinite(cur) || cur < 0) nextLevels[def.id] = 0;
        else nextLevels[def.id] = Math.min(Math.floor(cur), capOfBuilding(def.id, nextLevels));
      }
      levels.value = nextLevels;
      /*
       * 主脉方向：认不得的 id 一律置回 null（「尚未立主脉」）。
       *
       * 消费侧 `DongfuView.vue` 的 `veinFact` 直接 `veinDef(dongfu.veinMain).name`，
       * 而 `veinDef` 是 `VEINS.find(...)!` —— 未知 id 在运行时得到 undefined，
       * 洞府页（境界 ≥ 灵脉门槛那段）渲染期当场抛 TypeError。导入门槛只要求
       * player/game 是对象，`dongfu.veinMain:"ghost"` 能进档，而修形此前只遍历
       * levels / frac / veinPoints，从不碰主脉 —— 与 F30（灵根未知五行）、
       * F31（titlesOwned 坏形状）同一族：读档修形的域漏了一项。
       *
       * 不补造方向：置 null 只是回到「还没立主脉」，已投点数一条不动（引擎的
       * `createPointPool` 明写换/失主脉不作废已投点数）；玩家下次投点成功即认主。
       */
      if (veinMain.value !== null && !VEINS.some((v) => v.id === veinMain.value)) {
        veinMain.value = null;
      }
      /*
       * 产出零头的合法值域是 `[0, 1)`：库的 `accrue` 只把 `floor(total)` 入账，
       * 余数必然落在这一段。负余数会被一直背着 —— `frac.herb = -1e9` 时灵田
       * 要再产出十亿点才轮到第一次入账，玩家看到"建筑在、等级在、产出永远为 0"。
       * 非有限值同理（NaN 会让整条产出链失效）。
       *
       * 修形口径与其余字段一致（坏值回安全默认、不删玩家的东西）：
       * 非有限或负值 → 0；≥1 的坏值取小数部分（整数部分本来早该入账，
       * 留在零头里等于下次产出多给一笔）。正常存档的 [0,1) 原样保留。
       *
       * 三键按白名单**重建**（B56）：`frac` 整片写成数字 / 字符串时，`{...frac}` 展开
       * 成 `{}`，herb/ore/wudao 三个键一起消失；引擎下一拍虽然会按 rates 补回，
       * 但那之前任何读 `frac.herb` 的展示都是 undefined。重建同时保证键集恒为三键。
       */
      const rawFrac = asRecord<unknown>(frac.value);
      const nextFrac = { herb: 0, ore: 0, wudao: 0 };
      for (const key of Object.keys(nextFrac) as (keyof typeof nextFrac)[]) {
        const raw = rawFrac[key];
        nextFrac[key] = typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? raw % 1 : 0;
      }
      frac.value = nextFrac;
      /*
       * 灵脉点数按**已知 VeinId 白名单重建**，不是"遍历现有键夹一遍"。
       *
       * 只夹现有键会留下坏档塞进来的未知键：整片写成 `{m:1e308,e:1e308}` 时，
       * 两个键都在（且「有限非负」），引擎 `totalOf` 会把它们一起求和 ——
       * `veinTotal` 变成 Infinity，`investInfo` 判「灵脉容量已尽」，灵脉投点
       * 从此永久不可用。重建同时补齐缺失的已知键（整片写成字符串/数字时，
       * 展开只剩错键）。
       *
       * 每个值只加一道**防溢上界**（≈ MAX_SAFE_INTEGER / 脉数），保证逐脉求和
       * 不可能 Infinity。这里不按游容量 100 裁剪 —— 「修形不封顶」是已登记的
       * B13 边界（见 dongfuBuildFuzz 的红线），本批只修"未知键参与求和"。
       */
      const rawVein = asRecord<unknown>(veinPoints.value);
      const nextVein = {} as Record<VeinId, number>;
      for (const def of VEINS) {
        nextVein[def.id] = Math.min(asNonNegInt(rawVein[def.id], 0), VEIN_VALUE_CEIL);
      }
      veinPoints.value = nextVein;
    }

    /** 灵脉投点(校验由 veinService 负责) */
    function addVeinPoint(id: VeinId, n: number): void {
      veinPoints.value = { ...veinPoints.value, [id]: (veinPoints.value[id] ?? 0) + n };
    }

    function setVeinMain(id: VeinId): void {
      veinMain.value = id;
    }

    /** 整份写回灵脉账(点数 + 主脉)—— 服务的判定结果一次落到 store 上 */
    function setVeinState(state: { points: Record<string, number>; main: string | null }): void {
      veinPoints.value = { ...veinPoints.value, ...(state.points as Record<VeinId, number>) };
      veinMain.value = state.main as VeinId | null;
    }

    /**
     * 转世:洞府与地脉都是「外物」,随皮囊一同散去 —— 建筑归零、灵脉清零。
     * 留下的只有认知与宿慧(见 core/reincarnation 的继承清单)。
     */
    function resetForRebirth(): void {
      const nextLevels = { ...levels.value };
      for (const def of BUILDINGS) nextLevels[def.id] = 0;
      levels.value = nextLevels;
      frac.value = { herb: 0, ore: 0, wudao: 0 };
      veinMain.value = null;
      veinPoints.value = {
        gather: 0,
        craft: 0,
        alchemy: 0,
        insight: 0,
        guard: 0,
        xuanhuang: 0,
        yize: 0,
      };
    }

    /**
     * 建筑产出(灵田/藏经阁),按秒推进 —— **返回**这一拍该入账的整数,由调用方写进资源。
     *
     * 原先是自己去 `useResourcesStore().addSmall(...)`,于是 `dongfu` 依赖 `resources`,
     * 而 `resources` 又依赖 `player`、`player` 又依赖 `dongfu` —— 三个 store 串成一个环
     * (见 `importCycles`)。「算产出」与「记进资源账」本来就是两件事,拆开后
     * 依赖变成单向:dongfu 只算数,谁记账谁负责。
     */
    function produce(dtSec: number): Partial<Record<SmallResourceId, number>> {
      // 每小时速率来自建筑等级,零头怎么留、什么时候进位由库的 accrue 管(见 core/engineFacilities)
      const step = produceOf(frac.value, levels.value, dtSec);
      frac.value = step.frac as typeof frac.value;
      return step.whole as Partial<Record<SmallResourceId, number>>;
    }

    return {
      levels,
      frac,
      veinMain,
      veinPoints,
      buildingMods,
      veinMods,
      insightDiscount,
      veinTotal,
      offlineCapHours,
      buildingLevelCap,
      buildingCap,
      allBuildingsMaxed,
      builtCount,
      subGongfaSlots,
      alchemyLevel,
      forgeCapBonus,
      qiCapMult,
      beastMult,
      setLevel,
      addVeinPoint,
      setVeinMain,
      setVeinState,
      resetForRebirth,
      produce,
      sanitize,
    };
  },
  { persist: persistConfig("dongfu") },
);
