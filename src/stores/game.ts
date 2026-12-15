/** 游戏元状态 —— 是否开局 / 时间戳 / 存档版本 */
import { defineStore } from "pinia";
import { ref } from "vue";
import { persistConfig, SAVE_VERSION } from "@/utils/storage";
import { CREATE_REROLL_QUOTA } from "@/data/constants";
import type { LinggenProfile, SpiritRoot } from "@/types";
import { ELEMENTS } from "@/data/linggen";
import { asFiniteNumber, asNonNegInt, asObjectOrNull } from "@/utils/saveShape";

/**
 * 建号草稿的读档闭合（D3）：CreateView 直接读 `profile.roots.length` 与
 * `growthMult.toFixed(2)`；只判 `asObjectOrNull` 会让 `{gradeName:"玄灵根"}`
 * 进入建号页后当场 TypeError。坏形状整份丢弃，建号页会重新掷一副。
 */
function validCreateProfile(raw: unknown): LinggenProfile | null {
  const p = asObjectOrNull<{ roots?: unknown; gradeName?: unknown; growthMult?: unknown }>(raw);
  if (!p) return null;
  const roots: SpiritRoot[] = [];
  if (Array.isArray(p.roots)) {
    for (const item of p.roots) {
      const r = asObjectOrNull<{ element?: unknown; aptitude?: unknown }>(item);
      if (!r || typeof r.element !== "string") continue;
      if (!Object.prototype.hasOwnProperty.call(ELEMENTS, r.element)) continue;
      if (typeof r.aptitude !== "number" || !Number.isFinite(r.aptitude)) continue;
      roots.push({ element: r.element as SpiritRoot["element"], aptitude: r.aptitude });
    }
  }
  const gradeName = typeof p.gradeName === "string" ? p.gradeName : "";
  const growthMult =
    typeof p.growthMult === "number" && Number.isFinite(p.growthMult) ? p.growthMult : NaN;
  if (roots.length === 0 || !gradeName || !(growthMult > 0)) return null;
  return { roots, gradeName, growthMult };
}

export const useGameStore = defineStore(
  "game",
  () => {
    const started = ref(false);
    const saveVersion = ref(SAVE_VERSION);
    const createdAt = ref(0);
    const lastActiveAt = ref(0);
    const totalPlaySec = ref(0);

    // ---- 建号草稿(持久化:否则刷新页面就是一次免费重掷) ----
    /**
     * 剩余「逆天改命」次数;null = 不限次(当前建号政策,见 CREATE_REROLL_QUOTA)。
     * 保留数字形态是为了将来收紧次数时不必再动存档结构。
     */
    const createRerolls = ref<number | null>(CREATE_REROLL_QUOTA);
    /** 当前摆在建号页上的那副牌;null 表示尚未开掷 */
    const createProfile = ref<LinggenProfile | null>(null);

    /** 存档修复:时间戳/时长被写坏会让离线结算与展示算出 NaN */
    function sanitize(): void {
      /*
       * 开局标记只认真布尔（B51）：`started:"x"` / `started:1` 都是 truthy 的温床，
       * 消费方一部分按 `=== true` 读、一部分按 truthy 读，同一份档会出现两种说法。
       * 与设置页七个开关同一条纪律（见 settings.ts 的 F41）。
       */
      started.value = started.value === true;
      /*
       * 存档版本号是整数纪元，不是任意数：小数 / 负数 / 未来版本 / 字符串都收进
       * `[0, SAVE_VERSION]`。旧档的 0/1 原样保留（迁移脚本据此判代），正常档写的就是
       * `SAVE_VERSION`，这里不动它。
       */
      saveVersion.value = Math.min(SAVE_VERSION, asNonNegInt(saveVersion.value, SAVE_VERSION));
      createdAt.value = asFiniteNumber(createdAt.value, 0, 0);
      lastActiveAt.value = asFiniteNumber(lastActiveAt.value, 0, 0);
      totalPlaySec.value = asFiniteNumber(totalPlaySec.value, 0, 0);
      // 不限次时,旧存档里遗留的数字额度(如 8→0)一律归位;有限次数则取整并夹在 [0, 上限]
      createRerolls.value =
        CREATE_REROLL_QUOTA === null
          ? null
          : Math.min(
              CREATE_REROLL_QUOTA,
              Math.max(0, Math.floor(asFiniteNumber(createRerolls.value, CREATE_REROLL_QUOTA, 0))),
            );
      createProfile.value = validCreateProfile(createProfile.value);
    }

    /** 记下当前掷出的灵根(不扣次数,扣次数由 spendCreateReroll 负责) */
    function setCreateProfile(profile: LinggenProfile): void {
      createProfile.value = profile;
    }

    /** 花掉一次重掷额度;不限次(null)或还有余量时返回 true,额度耗尽返回 false */
    function spendCreateReroll(): boolean {
      if (createRerolls.value === null) return true;
      if (createRerolls.value <= 0) return false;
      createRerolls.value -= 1;
      return true;
    }

    /** 新的一世:上一世的建号草稿作废,重掷额度归满 */
    function resetCreateDraft(): void {
      createRerolls.value = CREATE_REROLL_QUOTA;
      createProfile.value = null;
    }

    function markStarted(): void {
      started.value = true;
      createdAt.value = Date.now();
      lastActiveAt.value = Date.now();
    }

    function stampActive(now: number): void {
      lastActiveAt.value = now;
    }

    function addPlayTime(sec: number): void {
      totalPlaySec.value += sec;
    }

    return {
      started,
      saveVersion,
      createdAt,
      lastActiveAt,
      totalPlaySec,
      createRerolls,
      createProfile,
      setCreateProfile,
      spendCreateReroll,
      resetCreateDraft,
      markStarted,
      stampActive,
      addPlayTime,
      sanitize,
    };
  },
  { persist: persistConfig("game") },
);
