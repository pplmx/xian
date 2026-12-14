/** 修行状态 —— 功法(习得/装配)与 Buff */
import { defineStore } from "pinia";
import { computed, ref } from "vue";
import type { BuffInstance, CombatSkill, StatMods } from "@/types";
import { persistConfig } from "@/utils/storage";
import { gongfaDef } from "@/data/gongfa";
import {
  applyBuff,
  activeBuffsOf,
  buffCapSec,
  clearNegativeBuffList,
  pruneBuffList,
} from "@/core/engineBuffs";
import { branchesFor, gongfaBranchDef } from "@/data/gongfaBranches";
import { MAX_MAJOR } from "@/data/realms";
import { type DaoNoteBook, makeDaoNote, sanitizeDaoNotes } from "@/core/daoNote";
import { GONGFA_SYSTEM } from "@/core/engineWorld";
import { mergeMods } from "@/core/statsCalc";
import { asArray, asNumberRecord, asRecord, asStringArray } from "@/utils/saveShape";

/** 功法在某等级下的属性 */
export function gongfaModsAt(id: string, level: number): StatMods {
  // 成长曲线由公共库算(见 core/engineWorld 的 GONGFA_SYSTEM):
  // 第 N 级 = 基础词条 + 每级词条 × (N-1),只有每级键在 1 级时也会以 0 出现
  return GONGFA_SYSTEM.modsAt(id, level) as StatMods;
}

export const useCultivationStore = defineStore(
  "cultivation",
  () => {
    /** 已习得功法:id → 等级 */
    const learned = ref<Record<string, number>>({});
    const mainGongfa = ref<string | null>(null);
    const subGongfa = ref<string[]>([]);
    const buffs = ref<BuffInstance[]>([]);
    /** Phase 31 A3:功法悟道分支(gongfaId → branchId,满级后择一) */
    const gongfaBranch = ref<Record<string, string>>({});
    /**
     * 道记 —— 择道那一刻的落款(见 core/daoNote)。
     *
     * 与 gongfaBranch 分开存,不改它的形状:分支是**规则**(决定并入哪一组词条),
     * 道记是**题跋**(几岁、什么境界、舍了哪几条)。混进一个值里,两条都要改形状,
     * 而它们的寿命并不一样 —— 分支加成随转世可失效,落款却该一直留着。
     */
    const daoNotes = ref<DaoNoteBook>({});

    /**
     * 存档修复:功法表/分支表被写坏时,属性汇总会在渲染期 Object.entries(null) 抛错。
     * 形状不对就修回可用值 —— 见 utils/saveShape 与 storeResilience.spec。
     */
    function sanitize(): void {
      const fixedLearned: Record<string, number> = {};
      for (const [id, lv] of Object.entries(asNumberRecord(learned.value, 0))) {
        /*
         * 读档一并钳上界:超 maxLevel 的存量等级会线性放大词条(引擎 modsAt 只钳下界),面板虚高。
         * 另先 floor 再判 >0（B57）：`learned.m_taixuan=0.5` 若先判后 floor，会留下一个
         * 0 级键 —— 首修留 0、二次修才删，两次修形不同；0 级本来就不该占「已习得」。
         */
        const def = gongfaDef(id);
        const level = Math.min(Math.floor(lv), def?.maxLevel ?? 9);
        if (level > 0 && def) fixedLearned[id] = level;
      }
      learned.value = fixedLearned;
      /*
       * 主修席只收「真实存在、已学、且 type==="main"」的功法。
       *
       * 门类就是席位（AGENTS.md「功法：主 / 辅 / 秘是装配规则」）：`toggleSub` 与
       * `loadoutService.applyLoadout` 都拒绝 main 类占辅修席、拒绝非 main 类占主修席。
       * 只有读档这一条口此前只查「已学 / 去重 / 主辅同 id」—— 坏档把辅修类写进
       * `mainGongfa` 时，界面会给它盖「主修」印，而它又因 `id === mainGongfa` 被
       * `toggleSub` 拒绝挪回辅修席，玩家只能先换一门主修才解得开。
       */
      const mainDef =
        typeof mainGongfa.value === "string" ? gongfaDef(mainGongfa.value) : undefined;
      if (!mainDef || mainDef.type !== "main" || !fixedLearned[mainDef.id]) mainGongfa.value = null;
      subGongfa.value = [
        ...new Set(
          asStringArray(subGongfa.value)
            .filter((id) => fixedLearned[id] !== undefined)
            // main 类功法占辅修席 = 多出一条本不该有的功法来源（toggleSub / applyLoadout 都拒绝）。
            // 与 F56 的「主修席只认主修类」是同一句话，写入口与读入口必须同一套判据。
            .filter((id) => gongfaDef(id)?.type !== "main")
            // 主/辅交集是幽灵占席:一门功法同时落主修与辅修为词条双计,读档须除掉
            .filter((id) => id !== mainGongfa.value),
        ),
      ];
      // 同一 defId 只留一条(留到期更晚的):引擎 apply 用 findIndex 只改首个,
      // 坏档带进来的重复实例会静默挂着,activeBuffs 词条双算
      const buffLatest = new Map<string, number>();
      for (const b of asArray<BuffInstance>(buffs.value, [], (b) => {
        // endsAt 必须是有限数字:JSON 里的 "1e999"(字符串)或 1e999(溢出成 Infinity)
        // 会在比较里被当成永远不到期 —— 状态胶囊倒计时报「—」,词条永久生效(F57)。
        const endsAt = (b as BuffInstance).endsAt;
        return (
          !!b &&
          typeof (b as BuffInstance).defId === "string" &&
          typeof endsAt === "number" &&
          Number.isFinite(endsAt)
        );
      })) {
        const prev = buffLatest.get(b.defId);
        if (prev === undefined || b.endsAt > prev) buffLatest.set(b.defId, b.endsAt);
      }
      buffs.value = [...buffLatest].map(([defId, endsAt]) => ({ defId, endsAt }));
      // 读档钳回时长上限:封顶只在施加时生效,存量实例若 endsAt 超出当前 now+cap 政策,压回口径
      // (非有限的 endsAt 在上一步已整条丢弃,这里只剩有限数字)
      buffs.value = buffs.value.map((b) => {
        const cap = buffCapSec(b.defId);
        if (cap === undefined) return b;
        const lim = Date.now() + cap * 1000;
        return b.endsAt > lim ? { ...b, endsAt: lim } : b;
      });
      const nextBranch: Record<string, string> = {};
      for (const [gid, bid] of Object.entries(asRecord<string>(gongfaBranch.value))) {
        const def = gongfaBranchDef(bid);
        if (def && def.gongfaId === gid && fixedLearned[gid]) nextBranch[gid] = bid;
      }
      gongfaBranch.value = nextBranch;
      // 落款跟着它的那一支走:分支被修形丢掉时,孤零零的一行题跋也不该留着
      const fixedNotes = sanitizeDaoNotes(daoNotes.value, (id) => !!gongfaBranchDef(id), MAX_MAJOR);
      const nextNotes: DaoNoteBook = {};
      for (const [gid, note] of Object.entries(fixedNotes)) {
        if (nextBranch[gid]) nextNotes[gid] = note;
      }
      daoNotes.value = nextNotes;
    }

    const gongfaMods = computed<StatMods>(() => {
      const sources: StatMods[] = [];
      if (mainGongfa.value && learned.value[mainGongfa.value]) {
        sources.push(gongfaModsAt(mainGongfa.value, learned.value[mainGongfa.value]!));
      }
      for (const id of subGongfa.value) {
        if (learned.value[id]) sources.push(gongfaModsAt(id, learned.value[id]!));
      }
      // Phase 31 A3:悟道分支追加词条(选过的功法)。分支只在满级可择,加成也要随"仍满级"
      // 生效 —— 否则转世把层数折回后,一门 lv-1 功法照旧吃满级专属分支(继承价错误)。
      for (const [gid, bid] of Object.entries(gongfaBranch.value)) {
        const def = gongfaBranchDef(bid);
        const lv = learned.value[gid];
        if (
          def?.gongfaId === gid &&
          lv != null &&
          lv >= (gongfaDef(gid)?.maxLevel ?? Number.POSITIVE_INFINITY) &&
          // 分支加成随「仍满级且仍装配」生效:换下主/辅修即不再并入。从前只判满级,
          // 多门满级功法的分支永久叠加、与「功法=装配规则」相悖、面板读法打架(结算虚高)。
          (gid === mainGongfa.value || subGongfa.value.includes(gid))
        ) {
          sources.push(def.mods);
        }
      }
      return mergeMods(sources);
    });

    /**
     * 状态读取用的时钟 —— 由**心跳**推进(引擎每拍 `pruneBuffs(now)`、施加状态时也校正一次)。
     * 为什么不在这里读 `Date.now()`:computed 只认响应式依赖,读一个不随心跳变化的
     * 时间戳会让它"只记住第一次算出的结果",到期的状态一直挂在身上;而在 getter 里
     * 顺手 `useGameStore()` 之类的懒创建会往响应式系统里写东西,把整条属性链打成"每次读都重算"。
     *
     * 判据是"到期时刻 > 时钟",与心跳剪枝共用库里的同一处判定
     * (ISS-231:从前这里问的是"列表里有没有",到期到下一拍之间那一秒仍会被算进属性)。
     */
    const buffClock = ref(Date.now());

    /** 此刻真正生效的状态(过期即散) */
    const activeBuffs = computed(() => activeBuffsOf(buffs.value, buffClock.value));

    const buffMods = computed<StatMods>(() => {
      // 生效状态的来源清单由库给出(顺序即实例顺序),合并仍是本作的属性汇总口径
      return mergeMods(activeBuffs.value.map((view) => view.def.mods as StatMods));
    });

    /** 主修功法附带的战斗技能 */
    const mainSkill = computed<CombatSkill | null>(() => {
      if (!mainGongfa.value) return null;
      const def = gongfaDef(mainGongfa.value);
      return def?.skill ? { ...def.skill } : null;
    });

    function learn(id: string): boolean {
      if (learned.value[id]) return false;
      learned.value = { ...learned.value, [id]: 1 };
      const def = gongfaDef(id);
      if (def?.type === "main" && !mainGongfa.value) mainGongfa.value = id;
      return true;
    }

    function upgrade(id: string): void {
      const lv = learned.value[id];
      if (!lv) return;
      learned.value = { ...learned.value, [id]: lv + 1 };
    }

    function equipMain(id: string): void {
      if (learned.value[id]) mainGongfa.value = id;
    }

    function toggleSub(id: string, maxSlots: number): boolean {
      if (subGongfa.value.includes(id)) {
        subGongfa.value = subGongfa.value.filter((x) => x !== id);
        return true;
      }
      // 一门功法不得同时占主/辅两席 —— 否则 gongfaMods 会把它计算两遍
      if (id === mainGongfa.value || gongfaDef(id)?.type === "main") return false;
      if (subGongfa.value.length >= maxSlots) return false;
      if (!learned.value[id]) return false;
      subGongfa.value = [...subGongfa.value, id];
      return true;
    }

    /**
     * 施加状态 —— 叠时长的口径(而不是"取较长者"的刷新)已搬进公共库,
     * 本作只保留内容与换算(`core/engineBuffs`):同一状态重复施加时,
     * 「药力化开」承诺的时长足额兑现;已过期的实例以 now 为基准。
     */
    function addBuff(defId: string, now: number): void {
      buffClock.value = now;
      buffs.value = applyBuff(buffs.value, defId, now);
    }

    function hasBuff(defId: string): boolean {
      return activeBuffs.value.some((view) => view.def.id === defId);
    }

    /** 移除过期 Buff,返回是否有变化 */
    function pruneBuffs(now: number): boolean {
      const pruned = pruneBuffList(buffs.value, now);
      if (pruned.changed) buffs.value = pruned.list;
      // 身上有状态才推进时钟:没状态时不必让整条属性链每秒重算
      if (buffs.value.length > 0) buffClock.value = now;
      return pruned.changed;
    }

    /** Slide every instance's endsAt (engine pause: wall clocks must not expire). */
    function shiftBuffEnds(pausedMs: number): void {
      if (pausedMs <= 0 || buffs.value.length === 0) return;
      buffs.value = buffs.value.map((b) => ({ ...b, endsAt: b.endsAt + pausedMs }));
    }

    function clearNegativeBuffs(): void {
      buffs.value = clearNegativeBuffList(buffs.value);
    }

    /**
     * 只清掉某一味状态（按 defId）。
     *
     * `clearNegativeBuffs` 是按**分类**清的（`injury` 一网打尽），
     * 而有些化解方式只针对其中一种:面壁破的是心魔，不该顺手把外伤也养好
     * （见 `core/faceWall`）。故补这一枚窄口。
     */
    function clearBuff(defId: string): void {
      if (buffs.value.length === 0) return;
      const next = buffs.value.filter((b) => b.defId !== defId);
      if (next.length !== buffs.value.length) buffs.value = next;
    }

    // Phase 31 A3:选择功法悟道分支(满级后一次,不可改)
    /**
     * 择道。
     *
     * `context` 由调用方给(年岁与境界住在 player store,修炼 store 不去够它)——
     * 少了它也能择,只是不留落款:界面永远传,测试与批量脚本可以不传。
     */
    function chooseBranch(
      gongfaId: string,
      branchId: string,
      context?: { age: number; major: number; sub: number },
    ): boolean {
      const full = (learned.value[gongfaId] ?? 0) >= (gongfaDef(gongfaId)?.maxLevel ?? 9);
      const def = gongfaBranchDef(branchId);
      if (!full || !def || def.gongfaId !== gongfaId) return false;
      if (gongfaBranch.value[gongfaId]) return false;
      gongfaBranch.value = { ...gongfaBranch.value, [gongfaId]: branchId };
      if (context) {
        // 舍掉的是「当时还有的其余几条」—— 此刻的 branchesFor 就是当时的全部可选
        const forgone = branchesFor(gongfaId)
          .map((b) => b.id)
          .filter((id) => id !== branchId);
        daoNotes.value = {
          ...daoNotes.value,
          [gongfaId]: makeDaoNote({ ...context, forgone }, MAX_MAJOR),
        };
      }
      return true;
    }

    return {
      learned,
      mainGongfa,
      subGongfa,
      buffs,
      activeBuffs,
      gongfaBranch,
      daoNotes,
      gongfaMods,
      buffMods,
      mainSkill,
      learn,
      upgrade,
      equipMain,
      toggleSub,
      addBuff,
      hasBuff,
      pruneBuffs,
      shiftBuffEnds,
      clearNegativeBuffs,
      clearBuff,
      chooseBranch,
      sanitize,
    };
  },
  { persist: persistConfig("cultivation") },
);
