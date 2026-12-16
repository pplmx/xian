/**
 * 丹药服务 —— 服用与炼制
 *
 * Phase 32.3 起,炼制不再是「够级必成」的兑换按钮:
 * 成败由认知与技艺决定(见 core/craftability.ts),失手要赔料,但也长本事。
 */
import { gn } from "@/utils/gnum";
import { routeCultGain } from "@/stores/apexCultivation";
import { rng } from "@/utils/random";
import { pillDef } from "@/data/pills";
import { buffDef } from "@/data/buffs";
import { INSTANT_EXP_LAYER_CAP, QI_BANK_MULT } from "@/data/constants";
import { formatDuration, formatGN, formatNum } from "@/utils/format";
import { recipeCraft, type SkillId } from "@/data/crafting";
import { expFromSecs } from "./formulas";
import { modsText } from "@/data/statNames";
import { acquirePill, collect, track } from "./progress";
import { craftability, knownRecipes } from "./craftability";
import { runCraft, spentOf } from "./engineCraft";
/* 成本与保料是纯数字,住在 pillCraftNumbers(见该文件头注)。本模块自己要用,故 import;
 * 但**不重导出** —— 使用者直接向那个模块取,少一层门面。 */
import { pillCraftCost } from "./pillCraftNumbers";
import { buffOverflowOf } from "./engineBuffs";
import { noteMaterialUsed } from "./loreService";
import { noteTaboo } from "./samsaraService";
import { usePlayerStore } from "@/stores/player";
import { lifeTrialBansItem } from "./lifeTrialService";
import { useResourcesStore } from "@/stores/resources";
import { useInventoryStore } from "@/stores/inventory";
import { useCultivationStore } from "@/stores/cultivation";
import { useLoreStore } from "@/stores/lore";
import { playSfx } from "./audio";
import type { GNum } from "@/types";
import { notify } from "./notify";

/** 一键连服 / 连炼的批量粒度:按钮上写几颗、真吃几颗(单源,改一处即改承诺) */
export const PILL_BATCH = 5;

/**
 * 一枚回气丹此刻**实际**能加多少灵气。
 *
 * 灵气可积余到标称容量的 `QI_BANK_MULT` 倍（见 `core/engineResources` 的 clampQi），
 * 而「+上限的 N%」是名义量：顶到积余上限时这一颗一点也加不上去，近满时只加余量。
 * 回执与快捷栏的「已顶 / 续时」都读这一份数，不许另算一遍。
 */
export function qiPillGain(currentQi: number, cap: number, pct: number): number {
  if (!Number.isFinite(currentQi) || !Number.isFinite(cap) || !Number.isFinite(pct)) return 0;
  const promised = Math.max(0, cap * pct);
  const room = Math.max(0, cap * QI_BANK_MULT - Math.max(0, currentQi));
  return Math.min(promised, room);
}

/** 同样的口径给界面用：none = 足额，partial = 只到积余上限，full = 这一颗白费 */
export type QiPillOverflow = "none" | "partial" | "full";

export function qiPillOverflow(currentQi: number, cap: number, pct: number): QiPillOverflow {
  if (!Number.isFinite(cap) || !Number.isFinite(pct) || !(cap * pct > 0)) return "none";
  const gain = qiPillGain(currentQi, cap, pct);
  if (gain <= 0) return "full";
  return gain < cap * pct - 1e-9 ? "partial" : "none";
}

/**
 * 服用一枚丹药。
 *
 * quiet=true 供批量服丹用:逐枚结算(修为/状态/计数/破题照旧),提示与音效
 * 由批量那一层合为一条,免得连服十枚连弹十条。
 */
export function usePill(id: string, quiet = false): boolean {
  const player = usePlayerStore();
  const resources = useResourcesStore();
  const inventory = useInventoryStore();
  const cultivation = useCultivationStore();
  const def = pillDef(id);
  if (!def) return false;
  /*
   * 逆旅契「禁丹药」（第 515 轮）。
   *
   * `lifeTrialBansItem` 的类型一直支持 "artifact" | "pill"，而此前只有法宝那一侧
   * 接了（ArtifactPanel）。丹药侧从未接过 —— 故 `bannedItemKind: "pill"` 若写进数据，
   * 丹照吃，禁令形同虚设。
   *
   * 检查放在**扣药之前**:被禁时不该白扣一枚。
   * 判据见 core/pillBanWiring.spec。
   */
  if (lifeTrialBansItem("pill")) {
    if (!quiet) notify("本世契下不得服丹", "warn");
    return false;
  }
  if (!inventory.spendPill(id)) {
    if (!quiet) notify("丹药不足", "warn");
    return false;
  }
  const lines: string[] = [];
  if (def.kind === "instant" && def.instant) {
    /**
     * 修为丹:药力 = 服丹者当下的修炼速度 × 等效闭关秒数,封顶在「不满一层」。
     *
     * 走的是与一场遭遇、一次际遇**同一个**结算函数(expFromSecs)——
     * 三条来源只在"这段时长有多长"上不同,不再各有各的公式与各自的漂移。
     * 读 player.cultPerSec 而不是裸修速:丹药说的那句"服之如闭关一时",
     * 就该是他自己的一时(功法/建筑/状态/增益都在里头)。
     */
    if (def.instant.expSecs) {
      const gain = expFromSecs(
        player.expReq,
        def.instant.expSecs,
        player.cultPerSec,
        INSTANT_EXP_LAYER_CAP,
      );
      routeCultGain(gain);
      lines.push(
        player.atMaxRealm
          ? `余修尽数入炉(约抵闭关 ${formatDuration(def.instant.expSecs)})`
          : `修为 +${formatGN(gain)}(约抵闭关 ${formatDuration(def.instant.expSecs)})`,
      );
    }
    if (def.instant.expFixed) {
      routeCultGain(gn(def.instant.expFixed));
      lines.push(
        player.atMaxRealm
          ? `余修尽数入炉(原 ${formatNum(def.instant.expFixed)} 点)`
          : `修为 +${formatNum(def.instant.expFixed)} 点`,
      );
    }
    if (def.instant.qiPct) {
      const cap = player.qiCapValue;
      const promised = cap * def.instant.qiPct;
      const gain = qiPillGain(resources.qi, cap, def.instant.qiPct);
      resources.setQi(resources.qi + promised, cap);
      /*
       * 报**实际**入账，不报名义比例：积余上限是玩家的真实处境（久挂必到），
       * 顶满时这一颗白费、近满时只加余量 —— 与 buff 的「药力已至上限」同一套口径。
       */
      lines.push(
        gain <= 0
          ? "灵气已至积余上限,这一颗白费了"
          : gain < promised - 1e-9
            ? `灵气 +${formatNum(gain)}(积余将满,只余这么多)`
            : `灵气 +上限的 ${Math.round(def.instant.qiPct * 100)}%`,
      );
    }
    if (def.instant.lifespanYears) {
      player.addLifespan(def.instant.lifespanYears);
      lines.push(`寿元 +${def.instant.lifespanYears} 载`);
    }
    if (def.instant.wudao) {
      resources.addSmall("wudao", def.instant.wudao);
      lines.push(`悟道点 +${def.instant.wudao}`);
    }
  } else if (def.buffId) {
    // 贴着上限再服,药力会被削(甚至一点不加)—— 说出来,别让玩家自己猜"为什么没变"
    const overflow = buffOverflowOf(cultivation.buffs, def.buffId, Date.now());
    cultivation.addBuff(def.buffId, Date.now());
    lines.push(
      overflow === "full"
        ? "药力已至上限,这一颗白费了"
        : overflow === "partial"
          ? "药力已至上限,这一颗只延续到顶"
          : buffToastText(def.buffId),
    );
  }
  track("pillsUsed");
  // Phase 32.5:「不假外物」之誓在按下这一刻就落空,不必等到转世才被告知
  noteTaboo("pill");
  collect("pill", id);
  if (!quiet) {
    playSfx("success");
    notify(`服下「${def.name}」,${lines.join(",") || "药力温养周身"}`, "success");
  }
  return true;
}

/**
 * 批量服丹(玩家反馈「批量吃丹」):连服至多 count 枚,存量见底就停。
 * 与连点 count 下完全等价 —— 逐枚结算,只把提示合为一条。
 *
 * 增益丹(带 buffId)批量连服是陷阱:药力一顶,后面的全白费(涉策 buffOverflowOf),
 * 这里退化为单服,UI 也不许给它们挂批量按钮。
 * @returns 实际服下的枚数(0 = 一枚没服下)
 */
export function usePillBatch(id: string, count: number): number {
  const def = pillDef(id);
  if (!def) return 0;
  /*
   * 禁令先于存量:单服 usePill 有两条失败路径(禁令 / 存量),批量这里若只看
   * 「第一枚没服下」就报「丹药不足」,会把签了断粮契、包里还有丹的玩家引向
   * 「再去买丹」——而买来也不能用。阻断理由与单服同源,读同一枚布尔。
   */
  if (lifeTrialBansItem("pill")) {
    notify("本世契下不得服丹", "warn");
    return 0;
  }
  if (def.buffId) return usePill(id) ? 1 : 0;
  if (count <= 1) return usePill(id) ? 1 : 0;
  const resources = useResourcesStore();
  const qiPill = Boolean(def.instant?.qiPct);
  const qiBefore = resources.qi;
  let eaten = 0;
  /** 实际一枚都没加进去的枚数（只对回气丹有意义） */
  let wasted = 0;
  for (let i = 0; i < count; i += 1) {
    const qiAtUse = resources.qi;
    if (!usePill(id, true)) break;
    eaten += 1;
    /*
     * F78：满积余时 `usePill` 仍返回 true（与单服「照吃、报白费」同口径），
     * 逐枚记账才能知道哪几枚白费；否则最终只报「连服 N 枚」，玩家不知道
     * 五枚回灵丹一颗灵气都没换到。
     */
    if (qiPill && resources.qi <= qiAtUse) wasted += 1;
  }
  const gained = resources.qi - qiBefore;
  if (eaten > 0) {
    playSfx("success");
    const parts = [`连服 ${eaten} 枚「${def.name}」`];
    if (qiPill) {
      if (gained <= 1e-9) {
        notify(`灵气已至积余上限,连服 ${eaten} 枚「${def.name}」尽数白费`, "warn");
        return eaten;
      }
      parts.push(`灵气 +${formatNum(gained)}`);
      if (wasted > 0) parts.push(`其中 ${wasted} 枚因积余已满白费`);
    }
    if (eaten < count) parts.push(`(仅存 ${eaten} 枚)`);
    notify(parts.join(" · "), wasted > 0 ? "warn" : "success");
  } else {
    notify("丹药不足", "warn");
  }
  return eaten;
}

/** 炼丹消耗 —— 草按品阶认(ISS-306,品阶由方子准入境界推导,见 data/herbGrades) */
export function availableRecipes(): string[] {
  return knownRecipes().map((p) => p.id);
}

/** 开炉长的本事:成功长得快,失败也长——只是慢些,且偏向补最欠缺的一环 */
function gainCraftExp(
  skills: Readonly<Partial<Record<SkillId, number>>>,
  rank: number,
  succeeded: boolean,
): void {
  const lore = useLoreStore();
  // 澄心丹(炼丹心得):增益内生时,同一炉的心得 ×(1 + craftExpGain)——
  // 「做得多就精」的加速器,词条经 finalStats.mods 同一把尺子进来(见 engineCraft)。
  const expBoost = 1 + (usePlayerStore().finalStats.mods.craftExpGain ?? 0);
  const base = (succeeded ? 10 : 6) * (1 + rank * 0.35) * expBoost;
  for (const [k, w] of Object.entries(skills)) {
    if (w === undefined) continue;
    lore.addSkillExp(k as SkillId, base * w);
  }
}

export interface CraftOutcome {
  ok: boolean;
  /** 出丹数;失败为 0 */
  count: number;
  /** 未开炉(材料不足/不知此方)时为 true —— 与"开炉失败"是两回事 */
  aborted?: boolean;
  /** 失败这一炉按技艺保下的灵草残料 —— 批量层要拿它收账,不许丢(见 pillBatch.spec) */
  salvaged?: number;
}

/**
 * 开炉炼丹。
 *
 * quiet=true 供批量炼丹用:逐炉结算照旧(耗材/技艺/计数/保料),提示与音效
 * 由批量那一层合并;失败的保料数仍回在 CraftOutcome.salvaged 里供批量收账。
 *
 * 失败不是白费:料照赔(按技艺保下一部分),但技艺照长,
 * 而且失手对灵材的印象比顺手时更深(见 noteMaterialUsed)。
 */
export function craftPill(id: string, quiet = false): CraftOutcome {
  const resources = useResourcesStore();
  const def = pillDef(id);
  const able = craftability(id);
  const cost = pillCraftCost(id);
  if (!def || !cost || !able) return { ok: false, count: 0, aborted: true };

  /**
   * 开一次炉:门槛、材料、成败与双成由库同一次判定给出(见 core/engineCraft)。
   * **"没开炉"与"开炉失败"从这里开始就是两件事** —— 前者什么都不发生,
   * 后者要扣料、长技艺、记失败。
   */
  // 草按品阶认:这张方子烧 cost.herbGrade 的草,新手村的凡品草进不了道祖丹的炉
  const canPay = resources.hasHerbs(cost.herbGrade, cost.herb) && resources.hasStone(cost.stone);
  const roll = runCraft(id, { pillId: id, canPay }, rng);
  if (!roll.fired) {
    // 批量里的"料尽"由批量那一层报「料尽而止」,阻塞理由只在非静默时单说一遍
    if (!quiet) notify(roll.reason, "warn");
    return { ok: false, count: 0, aborted: true };
  }
  const craft = recipeCraft(def);
  const succeeded = roll.succeeded;

  // 无论成败,炉先开了,料先下了 —— 扣多少照回报记账,不再自己算一遍
  resources.spendStone(spentOf(roll, "stone") as GNum);
  resources.spendHerbs(cost.herbGrade, spentOf(roll, "herb") as number);

  gainCraftExp(craft?.skills ?? {}, able.rank, succeeded);
  for (const mid of able.materials) noteMaterialUsed(mid, succeeded);

  if (!succeeded) {
    // 炸炉长记性:这张方子反而更熟了一点
    useLoreStore().addRecipeMastery(id, 0.02);
    track("pillsFailed");
    if (!quiet) playSfx("fail");
    // 保料必须报数:定心丹「爆炸保料 +50%」与技艺的护料本钱,得让玩家用眼睛收账
    const spent = spentOf(roll, "herb") as number;
    const kept = cost.herb - spent;
    if (!quiet)
      notify(
        kept > 0
          ? `${failLine(able.weakness)} 残料尚存,保得灵草 ×${kept}`
          : failLine(able.weakness),
        "warn",
      );
    return { ok: false, count: 0, salvaged: kept };
  }

  const extra = roll.extra;
  acquirePill(id, roll.produced);
  track("pillsCrafted", roll.produced);
  if (!quiet) {
    playSfx("success");
    notify(
      extra ? `丹成两枚!「${def.name}」品相极佳` : `炼成「${def.name}」×${roll.produced}`,
      extra ? "rare" : "success",
    );
  }
  return { ok: true, count: roll.produced };
}

/**
 * 批量炼丹(玩家反馈「批量炼丹」):连开至多 count 炉,材料见底就停。
 * 逐炉结算与连点完全等价 —— 只把提示合为一条,成败之外保料账汇同一条报数。
 * 材料一份都不够时,交给一次非静默开炉去说明真实阻塞理由。
 * @returns 炉数 / 入包丹数 / 炸炉数
 */
export function craftPillBatch(
  id: string,
  count: number,
): { rounds: number; made: number; failed: number } {
  if (count <= 1) {
    const first = craftPill(id);
    return {
      rounds: first.aborted ? 0 : 1,
      made: first.ok ? first.count : 0,
      failed: first.ok ? 0 : 1,
    };
  }
  let rounds = 0;
  let made = 0;
  let failed = 0;
  let salvaged = 0;
  for (let i = 0; i < count; i += 1) {
    const out = craftPill(id, true);
    if (out.aborted) break;
    rounds += 1;
    made += out.count;
    if (!out.ok) {
      failed += 1;
      salvaged += out.salvaged ?? 0;
    }
  }
  if (rounds === 0) {
    // 材料一份都不够:非静默开一炉,让「差在哪」的阻塞理由浮上来
    craftPill(id);
    return { rounds: 0, made: 0, failed: 0 };
  }
  playSfx(failed > 0 && made === 0 ? "fail" : "success");
  // 结果要同栏同量:成/败是炉数,得是丹药枚数(双成会让枚数超过炉数)—— 分开报,不许「成 6 炉」读岔
  const parts = [`连炼 ${rounds} 炉,得 ${made} 枚(成 ${rounds - failed} 炉 · 败 ${failed} 炉)`];
  if (salvaged > 0) parts.push(`残料保回 ×${salvaged}`);
  if (rounds < count) parts.push("料尽而止");
  notify(parts.join(";"), failed > 0 && made === 0 ? "warn" : "success");
  return { rounds, made, failed };
}

/** 炸炉话术:优先复述最要命的那条短板,让玩家知道该补什么 */
/** 增益丹回执:名称 + 逐项数值 + 持续时长 —— 与图鉴同源,不另写一套数 */
function buffToastText(buffId: string): string {
  const buff = buffDef(buffId);
  return buff
    ? `药力化开「${buff.name}」:${modsText(buff.mods)}(持续 ${Math.round(buff.durationSec / 60)} 分钟)`
    : "药力化开,状态加身";
}

function failLine(weakness: readonly string[]): string {
  const reason = weakness[0];
  return reason ? `炉中一声闷响,丹毁了。${reason}` : "炉中一声闷响,丹毁了——火候差了那么一线。";
}
