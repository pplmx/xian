/**
 * 形式化验证 · 第十六轮审计修复（构筑 / 器魂 / 图鉴，A16 组）
 *
 * ## 来源
 *
 * 第十六轮「构筑与器魂同源审计」（`docs/verification/copy-vs-settlement.md`
 * §一百三十九）发现九条真缺陷并全部修复；本组把 D1~D9 从
 * `src/core/audit16Residual.spec.ts` 的源码子串扩成显式命题 + 有限域全枚举：
 *
 * ```text
 *   4fd47143  D1 法宝节拍按 artifactBeatIsRedundant 去重；无相念珠 desc 无「常在」时
 *                 图鉴照印「节拍 · 随身常在」；D2 只重铸/封存不再报「器灵尘×0 · 灵石 0」；
 *                 D3 旧筑对照/换装推演改「诸天局面」；D6 凝炼台按六路主导词条描述；
 *                 D7 回补封顶走 healCapped；D8 追云/先手规则文案改「先手判定」
 *   209a6712  D4 旧筑对照今侧改 buildPlayerSnap(true)，与道痕冻结侧同基准（含器魂）；
 *                 D9 保留跨世旧快照只补不脱守卫，界面写明「旧快照缺的装备槽不会剥下当前已穿」
 *   eadd63a9  D5 buildSources 补装备/悟道分支/称号/师承/灵兽/命盘六类来源
 * ```
 *
 * ## 方法
 *
 * 只做形式化与登记，不修改任何产品源码。各命题定义域：
 *
 * ```text
 *   A16-1  D1 节拍去重：49 件 ARTIFACTS 全枚举（≥44；30 每 4 回合 / 18 每 3 回合 /
 *                1 随身常在；48 desc 已含节拍 → 判重；无相念珠不判重）
 *                + 49 × 2 祭炼档（0/9）× 2 收录态 = 196 条真 describeArtifact 图鉴
 *                条目（4 条带「节拍 · 随身常在」/ 192 条不带节拍行）
 *   A16-2  D2 凝炼台投入行：level 0..12 × 重铸 0/1 × 封存 0/1 = 52 格模型
 *                （48 格 level>0 报投入且尘、灵石均 >0；3 格 level=0 的已重铸/封存只走
 *                记录说明；1 格无投入）；旧 `invested ? enhanceInvested` 在 3 格报 0/0；
 *                真 enhanceInvested 两种账本（无账按 level 补算 / 有账原样返回）
 *   A16-3  D3 诸天局面：CELESTIAL_WORLDS 5 界同名同序；547 个生产源文件全扫
 *                「四天局面」= 0（≥500）；3 处界面/注释含「诸天局面」；
 *                真 whatIfEquip 返回 5 界、真 compareSnaps 返回 5 行
 *   A16-4  D4 旧筑对照基准：6 器魂类型 × 6 品阶 = 36 个真 Pinia 状态；
 *                102 个器魂词条格（90 个递减词条严格上升且 ≤器魂值，12 个非递减词条
 *                逐格相等）；36 × 2 快照等值；36 次真 recordMark 的忆战快照经
 *                snapFromReplay 复原后 36 × 8 字段与 buildPlayerSnap(true) 一致；
 *                36 格今侧天界快照与凡界快照不同
 *   A16-5  D5 buildSources：29 称号 × 6 流派 + 4 师承 × 6 + 44 灵兽 × 6 +
 *                199 悟道分支 × 6 + 117 词条装备 × 6 + 6 流派命盘 = 2,364 格真 Pinia；
 *                六类来源在 112 格命中（称号 2 / 师承 3 / 灵兽 6 / 悟道 66 / 装备 34 /
 *                命盘 1），0 格错配；源码 13 个来源 needle + 9 处 names.push
 *   A16-6  D6 六路主导词条：SOUL_TYPES 6 类（锋盾棘连泽背）18 个 judgeKeys 两两不交；
 *                117 条 AFFIXES 全枚举为合成装备 → 46 条主导词条凝出对应六路之一、
 *                71 条非主导词条 canRefine=false；真 soulOverview 的 refinable = 46
 *                且覆盖 6 类；SoulsView 三处「六路主导词条」且无「任何词条」
 *   A16-7  D7 回补封顶：49 件法宝 × 祭炼 0..8 = 441 格 artifactNextLevelGain，
 *                其中 45 格带 heal（5 件吸命法宝 × 9 档）：36 格已封顶（from==to==上限，
 *                旧文案会印「100% → 100%」）、3 格首次触顶（to>from 且 capped）、
 *                6 格未封顶；healCapped 模型与源分支逐格一致
 *   A16-8  D8 先手判定：8 道途 / 10 试炼 / 13 契约 / 20 变数共 87 条规则文本全扫
 *                「速度」= 0；含 speed 词条的 4 条规则（连珠道 +8% / 追云 +20% /
 *                追风契 +20% / 逐影之势 +25%）逐条同值同侧；真 resolveCombat 49 格
 *                速度网格（7×7）验证先手阈值 1×(1+p) ≥ 1×(1+e)、7 个平手全玩家先；
 *                旧忽略敌方词条口径在 16 格会报错
 *   A16-9  D9 只补不脱：9 个装备槽（artifact 槽由法宝另管，无装备模板）的 2^9 = 512
 *                个快照子集 × 9 槽 = 4,608 次真 applyLoadout 逐槽核对（2,304 次换装 /
 *                2,304 次保留）；缺件 9 格 + 槽位错配 9 格共 18 次 apply 亦保留当前已穿；
 *                源码无 unequip/wantedSlots；BuildView 写明只补不脱，既有 fuzz 守卫在位
 * ```
 *
 * ## 定义域与边界
 *
 * - D1 的审计报告写作「44/44」，而当前 `ARTIFACTS` 为 49 件（数据后来补到 49，
 *   见 `docs/development.md` 的法宝计数）：本组按当前 49 件全枚举，48 件判重、
 *   1 件（无相念珠）不判重；`artifactBeatText` 的坏 interval 域不在本组（由
 *   `artifactBeat` 既有判据 / 数据审计负责）。图鉴只调 `describeArtifact` 真函数，
 *   不执行 Vue 模板渲染；法宝谱的节拍 span 以源码判据钉 `!artifactBeatIsRedundant`。
 * - D2 的 52 格只枚举 `hasInvestment` 的三个维度（强化等级 / 重铸次数 / 封存词条），
 *   固定模板 `w_zhuqing`、凡品、tier 3；其他品质/层级的强化造价不逐格重算，只证
 *   该夹具下 level>0 的 `enhanceInvested` 两笔均 >0；`invested` 账本分支另有 2 格。
 *   `refinableCards` 是 SFC 内 computed，本组用等价模型 + 源码分支判据，不执行 DOM。
 * - D3 的全局扫描只扫生产源（`isSourceFile`，不含 spec / `.d.ts`）；「四天」仍作为
 *   普通词出现在历史注释与测试里（不在本命题），只禁界面口径「四天局面」。五界
 *   文案不证 DOM 渲染；`whatIfEquip` 真跑取世界数与界名，不对胜率分布下结论；
 *   `compareSnaps(snap, snap, 1)` 只证行数与界名同序（runs=1 的非性能口径）。
 * - D4 的器魂状态用 `addSoul`/`equipSoul` 真 API 建 36 格，固定 major=9、空灵根、
 *   无装备/法宝/天赋；`celestialStats - finalStats` 对 `DIMINISH_KEYS` 不是简单相加
 *   （递减阶梯按来源排序打折），故只对非递减词条证逐格相等、递减词条证严格上升且
 *   不超过器魂贡献；`recordMark` 的快照字段由源码判据 + `snapFromReplay` 复原交叉。
 *   `snapFromReplay` 不复制 `ironwallBrace`（忆战快照本来就不带），不在 8 字段内。
 * - D5 的 2,364 格用真 Pinia 直接设置/清空各来源状态（称号/师承/灵兽/悟道分支/
 *   装备/命盘基线）；未走「达到条件后解锁来源」的产品前置流程（归属/境界/满级
 *   门槛由既有判据负责）。命盘 `fateMods` 由十四主星全量合成，在空灵根下对所有
 *   转世数不变，故只与风芒流 `critRate` 相交（1/6 流派命中）；`buildSources` 只
 *   报来源名、不报多来源合并顺序。
 * - D6 的 117 格用同一无固定词条模板 `w_zhuqing` + 单条词条 roll=1 合成装备，
 *   不枚举 288 个装备模板/随机组合；主导词条判定按 `judgeKeys` 键集合，非键数值
 *   大小不影响（`previewSoul` 只取正值和，正因如此单键正词条可确定性判路）。
 * - D7 的 441 格覆盖祭炼 0..8 的下一重账，满重（level=9）返回 null 由既有
 *   `artifactNextLevelGain` 契约负责、不在本组；文案模型是 `ArtifactPanel` 中
 *   `nextGainText` 的 heal 段等价转录，不执行 Vue 模板渲染；`active` 封顶分支
 *   （`alreadyCapped`）不在 D7 命题内（D7 只修 heal 段）。
 * - D8 的规则文本域仅 `ruleText`（道途/试炼/契约）与 `MUTATORS.text` 共 87 条，
 *   不含叙事 `desc`（追风契 desc 的「与风一般的速度周旋」是文学措辞，不在规则口径）；
 *   先手语义用真 `resolveCombat` 的 `firstMove` 读数验证，不重证战斗伤害/回合结果；
 *   49 格网格速度为 7 个代表值，不是全体实数。
 * - D9 的 512 格只覆盖 9 个有装备模板的槽位（`EquipSlot` 的 `artifact` 槽无装备
 *   模板，法宝由 `equippedArtifacts` 管，不在 `loadout.equipment` 域）；快照的
 *   功法/法宝两段未纳入只补不脱命题（它们按各自规则整表替换/截断，由既有判据
 *   负责）；DOM 文案只做源码判据；既有 fuzz 守卫只验在位（含其断言文本），
 *   本组另以 530 次真 `applyLoadout` 覆盖更强域。
 */

import { beforeEach, describe, expect, it } from "vite-plus/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, isSourceFile, readSource, walkFiles } from "@/test/readSource";
import { playerSnap, resetPinia } from "@/test/specKit";
import { DIMINISH_KEYS } from "@/data/constants";
import { AFFIXES } from "@/data/affixes";
import {
  ARTIFACTS,
  ARTIFACT_DRAIN_HEAL_CAP,
  ARTIFACT_MAX_LEVEL,
  artifactNextLevelGain,
} from "@/data/artifacts";
import { EQUIP_SLOT_NAMES, EQUIPMENT_TEMPLATES, equipmentTemplate } from "@/data/equipment";
import { CELESTIAL_WORLDS, DAO_PATHS, TRIALS } from "@/data/endgame";
import { gongfaDef } from "@/data/gongfa";
import { GONGFA_BRANCHES } from "@/data/gongfaBranches";
import { mentorDef, MENTORS } from "@/data/mentors";
import { MUTATORS } from "@/data/mutators";
import { PACTS } from "@/data/pacts";
import { petDef, PETS } from "@/data/pets";
import { SOUL_GRADES, SOUL_TYPES, soulModsFor } from "@/data/souls";
import { STAT_NAMES } from "@/data/statNames";
import { titleDef, TITLES } from "@/data/titles";
import { buildSources, BUILD_STYLES } from "@/core/buildDetect";
import { makeEnemySnap, resolveCombat } from "@/core/combat";
import { compareSnaps } from "@/core/compare";
import { recordMark, snapFromReplay } from "@/core/endgameService";
import { COMPANION_SYSTEM } from "@/core/engineWorld";
import { resolveEquipStats } from "@/core/equipGen";
import { whatIfEquip } from "@/core/lab";
import { applyLoadout } from "@/core/loadoutService";
import { buildPlayerSnap } from "@/core/playerSnap";
import { enhanceInvested } from "@/core/salvage";
import { hasInvestment } from "@/core/smartKeep";
import { canRefine, previewSoul } from "@/core/soulForge";
import { soulOverview } from "@/core/soulOverview";
import { useCultivationStore } from "@/stores/cultivation";
import { useEndgameStore } from "@/stores/endgame";
import { useInventoryStore } from "@/stores/inventory";
import { useLoadoutsStore } from "@/stores/loadouts";
import { usePlayerStore } from "@/stores/player";
import { artifactBeatIsAlways, artifactBeatIsRedundant, artifactBeatText } from "@/ui/artifactBeat";
import { describeArtifact } from "@/ui/codex";
import { enemyDef } from "@/data/enemies";
import { formatPercent } from "@/utils/format";
import { gn, toNum } from "@/utils/gnum";
import { mulberry32, RandomService } from "@/utils/random";
import type {
  CombatRules,
  CombatantSnap,
  EquipSlot,
  EquipmentInstance,
  LinggenProfile,
  Loadout,
  StatMods,
} from "@/types";

const EMPTY_LINGGEN: LinggenProfile = { roots: [], gradeName: "空灵根", growthMult: 1 };

const codeWithoutComments = (source: string): string =>
  source
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "");

beforeEach(() => {
  resetPinia();
});

// =====================================================================================
// A16-1 · D1 artifactBeatIsRedundant：49 件数据 / 节拍去重 / 无相念珠不省图鉴
// =====================================================================================

describe("不变量 A16-1：D1 法宝节拍去重与无相念珠不省图鉴", () => {
  it("49 件法宝全枚举（≥44）：48 件 desc 已含节拍判重复、无相念珠不判重；图鉴 196 条节拍行与判据同源", () => {
    expect(ARTIFACTS.length).toBeGreaterThanOrEqual(44);
    expect(ARTIFACTS.length).toBe(49);

    const beatDist: Record<string, number> = {};
    let descHasBeat = 0;
    let redundant = 0;
    let nonRedundant = 0;
    let always = 0;
    const nonRedundantNames: string[] = [];
    const alwaysNames: string[] = [];

    for (const def of ARTIFACTS) {
      const beat = artifactBeatText(def);
      beatDist[beat] = (beatDist[beat] ?? 0) + 1;
      const desc = def.active?.desc ?? "";
      const hasBeat = desc.includes(beat);
      const isAlways = artifactBeatIsAlways(def);
      if (hasBeat) descHasBeat += 1;
      if (isAlways) {
        always += 1;
        alwaysNames.push(def.name);
      }
      const expected = hasBeat || (isAlways && desc.includes("常在"));
      expect(artifactBeatIsRedundant(def), `${def.name} 去重判据`).toBe(expected);
      if (expected) {
        redundant += 1;
      } else {
        nonRedundant += 1;
        nonRedundantNames.push(def.name);
      }
    }

    expect(beatDist).toEqual({ "每 4 回合": 30, "每 3 回合": 18, 随身常在: 1 });
    expect(descHasBeat).toBe(48);
    expect(redundant).toBe(48);
    expect(nonRedundant).toBe(1);
    expect(always).toBe(1);
    expect(alwaysNames).toEqual(["无相念珠"]);
    expect(nonRedundantNames).toEqual(["无相念珠"]);
    const wuxiang = ARTIFACTS.find((def) => artifactBeatIsAlways(def))!;
    expect(wuxiang.name).toBe("无相念珠");
    expect(wuxiang.active?.desc ?? "").not.toContain("常在");
    expect(artifactBeatIsRedundant(wuxiang)).toBe(false);

    // 图鉴：49 件 × 2 祭炼档 × 2 收录态 = 196 条真 describeArtifact
    let entries = 0;
    let withBeatLine = 0;
    let withoutBeatLine = 0;
    for (const def of ARTIFACTS) {
      for (const level of [0, ARTIFACT_MAX_LEVEL]) {
        for (const collected of [false, true]) {
          const entry = describeArtifact(def, level, collected);
          const beatLine = `节拍 · ${artifactBeatText(def)}`;
          const hasLine = entry.desc.split("\n").includes(beatLine);
          const wantLine = !artifactBeatIsRedundant(def);
          expect(hasLine, `${def.name} Lv${level} collected=${collected} 图鉴节拍行`).toBe(
            wantLine,
          );
          entries += 1;
          if (hasLine) withBeatLine += 1;
          else withoutBeatLine += 1;
        }
      }
    }
    expect(entries).toBe(196);
    expect(withBeatLine).toBe(4);
    expect(withoutBeatLine).toBe(192);
    expect(describeArtifact(wuxiang, 0, true).desc).toContain("节拍 · 随身常在");

    // 源码：法宝谱按 !artifactBeatIsRedundant 藏/显节拍；图鉴三元式同一判据
    const panel = readSource("src/components/inventory/ArtifactPanel.vue");
    expect(panel).toContain('v-if="!artifactBeatIsRedundant(row.def)"');
    expect(panel).toContain("data-artifact-beat");
    expect((panel.match(/artifactBeatIsRedundant/g) ?? []).length).toBeGreaterThanOrEqual(2);
    const codex = readSource("src/ui/codex.ts");
    expect(codex).toContain(
      'artifactBeatIsRedundant(def) ? "" : `节拍 · ${artifactBeatText(def)}`',
    );
    expect(codex).not.toContain("artifactBeatIsAlways");
  });
});

// =====================================================================================
// A16-2 · D2 凝炼台 investedCost 仅 level>0 + 重铸/封存说明
// =====================================================================================

describe("不变量 A16-2：D2 凝炼台只重铸/封存不报「器灵尘×0 · 灵石 0」", () => {
  const baseItem: EquipmentInstance = {
    uid: "d2_base",
    templateId: "w_zhuqing",
    quality: "mortal",
    tier: 3,
    level: 0,
    affixes: [],
  };

  it("52 格模型（level 0..12 × 重铸 0/1 × 封存 0/1）：48 格报投入且两笔 >0、3 格只走记录说明、1 格无投入；旧写法在 3 格报 0/0", () => {
    let cells = 0;
    let withCost = 0;
    let recordOnly = 0;
    let none = 0;
    let zeroCost = 0;
    let oldZeroRows = 0;

    for (let level = 0; level <= 12; level += 1) {
      for (const reforgeCount of [0, 1]) {
        for (const sealed of [0, 1]) {
          const inst: EquipmentInstance = {
            ...baseItem,
            level,
            reforgeCount,
            sealedAffixIds: sealed ? ["crit1"] : [],
          };
          const invested = hasInvestment(inst);
          const cost = invested && inst.level > 0 ? enhanceInvested(inst) : null;
          cells += 1;
          if (cost) {
            withCost += 1;
            expect(inst.level).toBeGreaterThan(0);
            if (!(cost.dust > 0)) zeroCost += 1;
            if (!(toNum(cost.stone) > 0)) zeroCost += 1;
          } else if (invested) {
            recordOnly += 1;
            expect(inst.level).toBe(0);
            expect(reforgeCount + sealed).toBeGreaterThan(0);
            // 旧写法 invested ? enhanceInvested(inst) 会在这里报 0 尘 0 石
            const oldCost = enhanceInvested(inst);
            if (oldCost.dust === 0 && toNum(oldCost.stone) === 0) oldZeroRows += 1;
          } else {
            none += 1;
            expect(inst.level).toBe(0);
            expect(reforgeCount).toBe(0);
            expect(sealed).toBe(0);
          }
        }
      }
    }

    expect(cells).toBe(52);
    expect(withCost).toBe(48);
    expect(recordOnly).toBe(3);
    expect(none).toBe(1);
    expect(zeroCost).toBe(0);
    expect(oldZeroRows).toBe(3);
  });

  it("真 enhanceInvested 两种账本：无账按 level 补算（level>0 两笔均 >0），有账原样返回账本值", () => {
    for (let level = 1; level <= 12; level += 1) {
      const spent = enhanceInvested({ ...baseItem, level });
      expect(spent.dust, `level ${level} 尘`).toBeGreaterThan(0);
      expect(toNum(spent.stone), `level ${level} 灵石`).toBeGreaterThan(0);
    }
    const withLedger: EquipmentInstance = {
      ...baseItem,
      level: 3,
      invested: { dust: 17, stone: gn(42) },
    };
    const spent = enhanceInvested(withLedger);
    expect(spent.dust).toBe(17);
    expect(toNum(spent.stone)).toBe(42);
  });

  it("源码判据：只 level>0 给 investedCost；模板先数值行再记录说明；说明不夹带投入数字", () => {
    const view = readSource("src/views/SoulsView.vue");
    expect(view).toContain(
      "investedCost: invested && inst.level > 0 ? enhanceInvested(inst) : null",
    );
    expect(view).not.toContain("investedCost: invested ? enhanceInvested(inst) : null");
    expect(view).toContain('v-if="row.invested && row.investedCost"');
    expect(view).toContain('v-else-if="row.invested"');
    expect(view).toContain("此器已重铸或封存,入炉将一并失去这些记录。");
    const valueBranch = view.indexOf('v-if="row.invested && row.investedCost"');
    const noteBranch = view.indexOf('v-else-if="row.invested"');
    expect(valueBranch).not.toBe(-1);
    expect(noteBranch).toBeGreaterThan(valueBranch);
    expect(view).toContain("器灵尘×{{ formatGN(row.investedCost.dust) }}");
    const noteCtx = view.slice(noteBranch, view.indexOf("</p>", noteBranch));
    expect(noteCtx).toContain("此器已重铸或封存,入炉将一并失去这些记录。");
    expect(noteCtx).not.toContain("investedCost.dust");
    expect(noteCtx).not.toContain("investedCost.stone");
    const smart = codeWithoutComments(readSource("src/core/smartKeep.ts"));
    expect(smart).toContain(
      "return item.level > 0 || (item.reforgeCount ?? 0) > 0 || (item.sealedAffixIds ?? []).length > 0;",
    );
  });
});

// =====================================================================================
// A16-3 · D3 旧筑对照 / 换装推演「诸天局面」（五界）
// =====================================================================================

describe("不变量 A16-3：D3 诸天局面（五界）文案与界面", () => {
  it("五界同名同序；三处改「诸天局面」；547 个生产源文件全扫无「四天局面」", () => {
    expect(CELESTIAL_WORLDS.length).toBe(5);
    expect(CELESTIAL_WORLDS.map((world) => world.name)).toEqual([
      "赤炎天",
      "星陨天",
      "万刃天",
      "无生天",
      "无相天",
    ]);

    const build = readSource("src/views/BuildView.vue");
    expect(build).toContain("看诸天局面各有何异");
    expect(build).not.toContain("四天局面");
    const panel = readSource("src/components/equipment/EquipWhatIfPanel.vue");
    expect(panel).toContain("天机推演 · 若换此装,诸天局面如何?");
    const lab = readSource("src/core/lab.ts");
    expect(lab).toContain("诸天局面各会怎样");

    const files = walkFiles(join(ROOT, "src"), isSourceFile);
    expect(files.length).toBeGreaterThanOrEqual(500);
    let scanned = 0;
    const hits: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      scanned += 1;
      if (text.includes("四天局面")) hits.push(file);
    }
    expect(scanned).toBe(files.length);
    expect(scanned).toBeGreaterThanOrEqual(500);
    expect(hits).toEqual([]);
  });

  it("真运行：whatIfEquip 返回 5 界；compareSnaps 返回 5 行（与 CELESTIAL_WORLDS 同名同序）", () => {
    const player = usePlayerStore();
    player.initCharacter("诸天", EMPTY_LINGGEN);
    player.major = 9;
    const inventory = useInventoryStore();
    const template = equipmentTemplate("b_mabu")!;
    expect(template).toBeDefined();
    const item: EquipmentInstance = {
      uid: "whatif_item",
      templateId: template.id,
      quality: "mortal",
      tier: 3,
      level: 0,
      affixes: [{ id: "reg1", roll: 1 }],
    };
    expect(inventory.addEquipment(item)).toBe(true);
    const report = whatIfEquip(item.uid);
    expect(report).not.toBeNull();
    expect(report!.worlds.length).toBe(5);
    expect(report!.worlds.map((row) => row.name)).toEqual(
      CELESTIAL_WORLDS.map((world) => world.name),
    );

    const snap = buildPlayerSnap(true);
    const comparison = compareSnaps(snap, snap, 1);
    expect(comparison.rows.length).toBe(5);
    expect(comparison.rows.map((row) => row.worldName)).toEqual(
      CELESTIAL_WORLDS.map((world) => world.name),
    );
  });
});

// =====================================================================================
// A16-4 · D4 旧筑对照今侧 buildPlayerSnap(true) 与道痕同基准（含器魂）
// =====================================================================================

describe("不变量 A16-4：D4 旧筑对照今侧与道痕同用天界快照", () => {
  it("源码判据：pickCompare 今侧 buildPlayerSnap(true)；recordMark 冻结侧同一快照；快照字段齐备", () => {
    const view = readSource("src/views/BuildView.vue");
    expect(view).toContain(
      'compareSnaps(\n    buildPlayerSnap(true),\n    snapFromReplay("彼时构筑", mark.replay),\n  )',
    );
    expect(view).not.toContain("compareSnaps(buildPlayerSnap(),");

    const svc = readSource("src/core/endgameService.ts");
    expect(svc).toContain("const snap = buildPlayerSnap(true);");
    for (const needle of [
      "mods: { ...snap.mods },",
      "attack: snap.attack,",
      "defense: snap.defense,",
      "maxHp: snap.maxHp,",
      "speed: snap.speed,",
      "skills: snap.skills.map((s) => ({ ...s })),",
      "artifacts: (snap.artifacts ?? []).map((a) => ({ defId: a.def.id, level: a.level })),",
      "comboArt: snap.comboArt,",
    ]) {
      expect(svc, `recordMark 忆战快照漏字段：${needle}`).toContain(needle);
    }
    expect((svc.match(/buildPlayerSnap\(true\)/g) ?? []).length).toBeGreaterThanOrEqual(1);

    const playerSnapSrc = readSource("src/core/playerSnap.ts");
    expect(playerSnapSrc).toContain(
      "const stats = celestial ? player.celestialStats : player.finalStats;",
    );
    const playerSrc = readSource("src/stores/player.ts");
    expect(playerSrc).toContain("endgame.activeSouls.length > 0 ? endgame.soulMods : {}");
  });

  it("真 Pinia 36 格（6 类器魂 × 6 品阶）：天界快照含器魂、凡界快照不含；102 个词条格与 72 次快照等值成立", () => {
    const player = usePlayerStore();
    player.initCharacter("对照", EMPTY_LINGGEN);
    player.major = 9;
    const endgame = useEndgameStore();

    let states = 0;
    let soulKeyChecks = 0;
    let diminishChecks = 0;
    let additiveChecks = 0;
    let snapshotChecks = 0;
    let snapshotMismatches = 0;

    for (const soulType of SOUL_TYPES) {
      for (let grade = 0; grade < SOUL_GRADES.length; grade += 1) {
        const soul = {
          uid: `s_${soulType.id}_${grade}`,
          type: soulType.id,
          grade,
          fromName: "形式化器",
        };
        endgame.addSoul(soul);
        expect(endgame.equipSoul(soul.uid), `${soulType.id}/${grade} 装配`).toBe(true);

        const finalStats = player.finalStats;
        const celestialStats = player.celestialStats;
        const soulMods = soulModsFor(soulType.id, grade);
        expect(Object.keys(soulMods).length).toBeGreaterThan(0);

        for (const key of Object.keys(soulMods) as (keyof StatMods)[]) {
          const value = soulMods[key] ?? 0;
          const finalValue = finalStats.mods[key] ?? 0;
          const celestialValue = celestialStats.mods[key] ?? 0;
          const diff = celestialValue - finalValue;
          soulKeyChecks += 1;
          expect(diff, `${soulType.id}/${grade} ${key} 器魂未进天界`).toBeGreaterThan(0);
          if ((DIMINISH_KEYS as readonly string[]).includes(String(key))) {
            diminishChecks += 1;
            expect(
              diff,
              `${soulType.id}/${grade} ${key} 递减词条不得超过器魂贡献`,
            ).toBeLessThanOrEqual(value + 1e-9);
          } else {
            additiveChecks += 1;
            expect(
              Math.abs(diff - value),
              `${soulType.id}/${grade} ${key} 非递减词条应精确加和`,
            ).toBeLessThanOrEqual(1e-9);
          }
        }

        const celestialSnap = buildPlayerSnap(true);
        const finalSnap = buildPlayerSnap(false);
        snapshotChecks += 2;
        if (JSON.stringify(celestialSnap.mods) !== JSON.stringify(celestialStats.mods)) {
          snapshotMismatches += 1;
        }
        if (JSON.stringify(finalSnap.mods) !== JSON.stringify(finalStats.mods)) {
          snapshotMismatches += 1;
        }
        expect(JSON.stringify(finalSnap.mods)).not.toBe(JSON.stringify(celestialSnap.mods));
        expect(JSON.stringify(finalSnap.mods)).not.toBe(JSON.stringify(celestialStats.mods));

        endgame.unequipSoul(soul.uid);
        endgame.dissolveSoul(soul.uid);
        states += 1;
      }
    }

    expect(states).toBe(36);
    expect(soulKeyChecks).toBe(102);
    expect(diminishChecks).toBe(90);
    expect(additiveChecks).toBe(12);
    expect(snapshotChecks).toBe(72);
    expect(snapshotMismatches).toBe(0);
  });

  it("真 recordMark 36 次：道痕 replay 经 snapFromReplay 复原后 36×8 字段与天界快照一致、与凡界快照不同", () => {
    const player = usePlayerStore();
    player.initCharacter("道痕", EMPTY_LINGGEN);
    player.major = 9;
    const endgame = useEndgameStore();
    const pickSnap = (snap: CombatantSnap) => ({
      attack: snap.attack,
      defense: snap.defense,
      maxHp: snap.maxHp,
      speed: snap.speed,
      mods: snap.mods,
      skills: snap.skills,
      artifacts: snap.artifacts,
      comboArt: snap.comboArt,
    });

    let marksRecorded = 0;
    let fieldChecks = 0;
    let replayDiffersFromFinal = 0;
    let marks = 0;

    for (const soulType of SOUL_TYPES) {
      for (let grade = 0; grade < SOUL_GRADES.length; grade += 1) {
        const soul = {
          uid: `m_${soulType.id}_${grade}`,
          type: soulType.id,
          grade,
          fromName: "形式化器",
        };
        endgame.addSoul(soul);
        expect(endgame.equipSoul(soul.uid)).toBe(true);
        const celestialSnap = buildPlayerSnap(true);
        const finalSnap = buildPlayerSnap(false);

        recordMark("w_formal16", "形式化试炼", true, 5);
        marksRecorded += 1;
        const mark = endgame.marks[0]!;
        expect(mark.replay, "道痕未带忆战快照").toBeDefined();
        const replay = mark.replay!;
        expect(replay.mods, "道痕模组与天界快照不同").toEqual(celestialSnap.mods);
        expect(replay.attack).toEqual(celestialSnap.attack);
        expect(replay.defense).toEqual(celestialSnap.defense);
        expect(replay.maxHp).toEqual(celestialSnap.maxHp);
        expect(replay.speed).toBe(celestialSnap.speed);
        expect(replay.skills).toEqual(celestialSnap.skills);
        expect(replay.comboArt).toBe(celestialSnap.comboArt);
        expect(replay.mods).not.toEqual(finalSnap.mods);
        replayDiffersFromFinal += 1;

        const restored = snapFromReplay("彼时构筑", replay);
        const restoredFields = pickSnap(restored);
        const celestialFields = pickSnap(celestialSnap);
        for (const key of Object.keys(restoredFields) as (keyof typeof restoredFields)[]) {
          expect(restoredFields[key], `${soulType.id}/${grade} 复原 ${String(key)}`).toEqual(
            celestialFields[key],
          );
          fieldChecks += 1;
        }
        marks = endgame.marks.length;

        endgame.unequipSoul(soul.uid);
        endgame.dissolveSoul(soul.uid);
      }
    }

    expect(marksRecorded).toBe(36);
    expect(fieldChecks).toBe(288);
    expect(replayDiffersFromFinal).toBe(36);
    expect(marks).toBe(36);
  });
});

// =====================================================================================
// A16-5 · D5 buildSources 六类补充来源
// =====================================================================================

describe("不变量 A16-5：D5 buildSources 六类补充来源", () => {
  it("真 Pinia 2,364 格全枚举：称号/师承/灵兽/悟道分支/装备/命盘逐格命中 112 格、0 错配", () => {
    expect(TITLES.length).toBe(29);
    expect(MENTORS.length).toBe(4);
    expect(PETS.length).toBe(44);
    expect(GONGFA_BRANCHES.length).toBe(199);
    expect(AFFIXES.length).toBe(117);
    expect(BUILD_STYLES.length).toBe(6);

    const player = usePlayerStore();
    player.initCharacter("成路", EMPTY_LINGGEN);
    const inventory = useInventoryStore();
    const cultivation = useCultivationStore();
    const hasCore = (mods: StatMods | undefined, style: (typeof BUILD_STYLES)[number]): boolean =>
      Object.keys(mods ?? {}).some((key) => key in style.core);
    const failures: string[] = [];
    const hits: {
      title: number;
      mentor: number;
      pet: number;
      branch: number;
      equipment: number;
      fate: number;
    } = {
      title: 0,
      mentor: 0,
      pet: 0,
      branch: 0,
      equipment: 0,
      fate: 0,
    };
    let cells = 0;

    // 1) 称号 29 × 6 = 174
    for (const title of TITLES) {
      player.titleId = title.id;
      for (const style of BUILD_STYLES) {
        cells += 1;
        const got = buildSources(style).filter((name) => name.startsWith("称号·"));
        const expected = hasCore(title.mods, style) ? [`称号·${title.name}`] : [];
        if (JSON.stringify(got) !== JSON.stringify(expected)) {
          failures.push(
            `称号 ${title.id} × ${style.id}: got=${JSON.stringify(got)} want=${JSON.stringify(expected)}`,
          );
        }
        if (expected.length) hits.title += 1;
      }
    }
    player.titleId = null;

    // 2) 师承 4 × 6 = 24
    for (const mentor of MENTORS) {
      player.mentor = mentor.id;
      for (const style of BUILD_STYLES) {
        cells += 1;
        const got = buildSources(style).filter((name) => name.startsWith("师承·"));
        const expected = hasCore(mentor.mods, style) ? [`师承·${mentor.name}`] : [];
        if (JSON.stringify(got) !== JSON.stringify(expected)) {
          failures.push(
            `师承 ${mentor.id} × ${style.id}: got=${JSON.stringify(got)} want=${JSON.stringify(expected)}`,
          );
        }
        if (expected.length) hits.mentor += 1;
      }
    }
    player.mentor = null;

    // 3) 灵兽 44 × 6 = 264
    for (const pet of PETS) {
      player.petId = pet.id;
      const petMods = COMPANION_SYSTEM.modsOf(pet.id);
      for (const style of BUILD_STYLES) {
        cells += 1;
        const got = buildSources(style).filter((name) => name.startsWith("灵兽·"));
        const expected = hasCore(petMods, style) ? [`灵兽·${pet.name}`] : [];
        if (JSON.stringify(got) !== JSON.stringify(expected)) {
          failures.push(
            `灵兽 ${pet.id} × ${style.id}: got=${JSON.stringify(got)} want=${JSON.stringify(expected)}`,
          );
        }
        if (expected.length) hits.pet += 1;
      }
    }
    player.petId = null;

    // 4) 悟道分支 199 × 6 = 1,194
    for (const branch of GONGFA_BRANCHES) {
      cultivation.gongfaBranch = { [branch.gongfaId]: branch.id };
      const gongfa = gongfaDef(branch.gongfaId);
      expect(gongfa, `悟道分支 ${branch.id} 的功法不存在`).toBeDefined();
      for (const style of BUILD_STYLES) {
        cells += 1;
        const got = buildSources(style).filter((name) => name.startsWith("悟道·"));
        const expected = hasCore(branch.mods, style) ? [`悟道·${gongfa!.name}`] : [];
        if (JSON.stringify(got) !== JSON.stringify(expected)) {
          failures.push(
            `悟道 ${branch.id} × ${style.id}: got=${JSON.stringify(got)} want=${JSON.stringify(expected)}`,
          );
        }
        if (expected.length) hits.branch += 1;
      }
    }
    cultivation.gongfaBranch = {};

    // 5) 装备词条 117 × 6 = 702（每格一件单条词条装备）
    let affixChecks = 0;
    let affixMissing = 0;
    for (const [index, affix] of AFFIXES.entries()) {
      const item: EquipmentInstance = {
        uid: `d5_${index}`,
        templateId: "w_zhuqing",
        quality: "mortal",
        tier: 3,
        level: 0,
        affixes: [{ id: affix.id, roll: 1 }],
      };
      const resolved = resolveEquipStats(item).mods;
      affixChecks += 1;
      if (!((resolved[affix.key] ?? 0) > 0)) affixMissing += 1;
      inventory.items = [item];
      inventory.equipped = { weapon: item.uid };
      for (const style of BUILD_STYLES) {
        cells += 1;
        const got = buildSources(style).filter((name) => name.startsWith("装备·"));
        const expected = hasCore(resolved, style) ? ["装备·青竹剑"] : [];
        if (JSON.stringify(got) !== JSON.stringify(expected)) {
          failures.push(
            `装备 ${affix.id}(${affix.key}) × ${style.id}: got=${JSON.stringify(got)} want=${JSON.stringify(expected)}`,
          );
        }
        if (expected.length) hits.equipment += 1;
      }
    }
    inventory.items = [];
    inventory.equipped = {};

    // 6) 命盘：6 流派（fateMods 全星合成，只与风芒流 core 相交）
    for (const style of BUILD_STYLES) {
      cells += 1;
      const got = buildSources(style).filter((name) => name === "命盘");
      const expected = hasCore(player.fateMods, style) ? ["命盘"] : [];
      if (JSON.stringify(got) !== JSON.stringify(expected)) {
        failures.push(
          `命盘 × ${style.id}: got=${JSON.stringify(got)} want=${JSON.stringify(expected)}`,
        );
      }
      if (expected.length) hits.fate += 1;
    }

    expect(failures).toEqual([]);
    expect(cells).toBe(2364);
    expect(cells).toBeGreaterThanOrEqual(2300);
    expect(hits).toEqual({ title: 2, mentor: 3, pet: 6, branch: 66, equipment: 34, fate: 1 });
    expect(Object.values(hits).reduce((sum, n) => sum + n, 0)).toBe(112);
    expect(affixChecks).toBe(117);
    expect(affixMissing).toBe(0);
  });

  it("源码判据：buildSources 六类来源取数与标签齐备（13 needle / 9 处 names.push）", () => {
    const src = readSource("src/core/buildDetect.ts");
    const needles = [
      "for (const item of inventory.equippedItems)",
      "resolveEquipStats(item).mods",
      'names.push(`装备·${equipmentTemplate(item.templateId)?.name ?? "装备"}`);',
      "Object.entries(cultivation.gongfaBranch)",
      "gongfaBranchDef(bid)",
      "names.push(`悟道·${gf.name}`);",
      "titleDef(player.titleId)",
      "names.push(`称号·${title.name}`);",
      "mentorDef(player.mentor)",
      "names.push(`师承·${mentor.name}`);",
      "COMPANION_SYSTEM.modsOf(player.petId)",
      "names.push(`灵兽·${pet.name}`);",
      'if (hasCore(player.fateMods)) names.push("命盘");',
    ];
    expect(needles.length).toBe(13);
    for (const needle of needles) {
      expect(src, `buildSources 漏来源：${needle}`).toContain(needle);
    }
    expect((src.match(/names\.push\(/g) ?? []).length).toBe(9);
    expect(titleDef("ti_wanfa")?.name).toBe("一剑破万法");
    expect(mentorDef("alchemist")?.name).toBe("丹修");
    expect(petDef("pet_chenmugui")?.name).toBe("沉木龟");
    expect(equipmentTemplate("b_mabu")?.name).toBe("麻布道袍");
  });
});

// =====================================================================================
// A16-6 · D6 凝炼台六路主导词条文案
// =====================================================================================

describe("不变量 A16-6：D6 凝炼台六路主导词条", () => {
  it("六类器魂：seal 为锋盾棘连泽背、judgeKeys 18 个两两不交且与六流派同源", () => {
    expect(SOUL_TYPES.length).toBe(6);
    expect(SOUL_TYPES.map((soul) => soul.seal).join("")).toBe("锋盾棘连泽背");
    expect(SOUL_TYPES.map((soul) => soul.name)).toEqual([
      "锋魂",
      "盾魂",
      "棘魂",
      "连魂",
      "泽魂",
      "背魂",
    ]);
    expect(new Set(SOUL_TYPES.map((soul) => soul.id))).toEqual(
      new Set(BUILD_STYLES.map((style) => style.id)),
    );
    expect(new Set(SOUL_TYPES.map((soul) => soul.seal))).toEqual(
      new Set(BUILD_STYLES.map((style) => style.seal)),
    );

    const owner = new Map<string, string>();
    let duplicates = 0;
    for (const soul of SOUL_TYPES) {
      expect(soul.judgeKeys.length).toBeGreaterThanOrEqual(2);
      expect(new Set(soul.judgeKeys).size).toBe(soul.judgeKeys.length);
      for (const key of soul.judgeKeys) {
        if (owner.has(key)) duplicates += 1;
        owner.set(key, soul.id);
      }
    }
    expect(owner.size).toBe(18);
    expect(owner.size).toBeGreaterThanOrEqual(18);
    expect(duplicates).toBe(0);
  });

  it("117 条词条 × 合成装备全枚举：46 条主导词条凝出对应六路之一、71 条非主导词条凝不出；soulOverview 可凝恰 46", () => {
    const owner = new Map<string, string>();
    for (const soul of SOUL_TYPES) {
      for (const key of soul.judgeKeys) owner.set(key, soul.id);
    }
    const items: EquipmentInstance[] = [];
    let cells = 0;
    let judgeCells = 0;
    let nonJudgeCells = 0;
    let mismatch = 0;
    for (const [index, affix] of AFFIXES.entries()) {
      const inst: EquipmentInstance = {
        uid: `d6_${index}`,
        templateId: "w_zhuqing",
        quality: "mortal",
        tier: 3,
        level: 0,
        affixes: [{ id: affix.id, roll: 1 }],
      };
      items.push(inst);
      const preview = previewSoul(inst);
      cells += 1;
      if (owner.has(affix.key)) {
        judgeCells += 1;
        if (preview.type?.id !== owner.get(affix.key) || !canRefine(inst)) mismatch += 1;
      } else {
        nonJudgeCells += 1;
        if (preview.type !== null || canRefine(inst)) mismatch += 1;
      }
    }
    expect(cells).toBe(117);
    expect(judgeCells).toBe(46);
    expect(nonJudgeCells).toBe(71);
    expect(mismatch).toBe(0);

    const uniqueKeys = new Set(AFFIXES.map((affix) => affix.key));
    expect(uniqueKeys.size).toBe(43);
    expect([...uniqueKeys].filter((key) => owner.has(key)).length).toBe(18);
    const outsideJudge = [...uniqueKeys].filter((key) => !owner.has(key));
    expect(outsideJudge.length).toBe(25);
    for (const key of outsideJudge) {
      const inst: EquipmentInstance = {
        uid: `d6k_${key}`,
        templateId: "w_zhuqing",
        quality: "mortal",
        tier: 3,
        level: 0,
        affixes: [{ id: AFFIXES.find((affix) => affix.key === key)!.id, roll: 1 }],
      };
      expect(previewSoul(inst).type, `非主导词条 ${key} 不应凝出器魂`).toBeNull();
    }

    const overview = soulOverview({
      activeSouls: [],
      soulList: [],
      items,
      equippedUids: new Set(),
      daoSource: 0,
    });
    expect(overview.refinable.length).toBe(46);
    expect(new Set(overview.refinable.map((item) => previewSoul(item).type?.id)).size).toBe(6);
  });

  it("源码与文案：soulOverview 按 canRefine 过滤；SoulsView 三处六路主导词条且无「任何词条」", () => {
    const soulsView = readSource("src/views/SoulsView.vue");
    expect(soulsView).toContain("没有六路主导词条的法器都入不得炉");
    expect(soulsView).toContain("挑一件带六路主导词条的法器入炉");
    expect(soulsView).toContain("锋、盾、棘、连、泽、背六路形意，按主导词条凝成。");
    expect(soulsView).not.toContain("任何词条");
    expect((soulsView.match(/六路主导词条/g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect((soulsView.match(/六路/g) ?? []).length).toBeGreaterThanOrEqual(3);
    const overview = readSource("src/core/soulOverview.ts");
    expect(overview).toContain(
      "!item.locked && !input.equippedUids.has(item.uid) && canRefine(item)",
    );
    const forge = readSource("src/core/soulForge.ts");
    expect(forge).toContain("for (const key of def.judgeKeys)");
    expect(forge).toContain("return previewSoul(inst).type !== null;");
  });
});

// =====================================================================================
// A16-7 · D7 healCapped 回补封顶
// =====================================================================================

describe("不变量 A16-7：D7 回补封顶走 healCapped", () => {
  it("49 件 × 祭炼 0..8 = 441 格：45 格 heal（36 已封顶 / 3 首次触顶 / 6 未封顶）；已封顶旧文案会印「100% → 100%」", () => {
    const drainArtifacts = new Set<string>();
    let cells = 0;
    let healCells = 0;
    let cappedCells = 0;
    let alreadyCapped = 0;
    let firstCapped = 0;
    let uncapped = 0;
    let capMismatch = 0;
    let predicateMismatch = 0;
    let oldTwoSame = 0;

    for (const def of ARTIFACTS) {
      for (let level = 0; level < ARTIFACT_MAX_LEVEL; level += 1) {
        const gain = artifactNextLevelGain(def, level);
        cells += 1;
        expect(gain, `${def.name} Lv${level} 下一重账不应为空`).not.toBeNull();
        if (!gain?.heal) continue;
        healCells += 1;
        drainArtifacts.add(def.name);
        const heal = gain.heal;
        const capExpected = heal.to >= ARTIFACT_DRAIN_HEAL_CAP - 1e-9;
        if (heal.capped !== capExpected) capMismatch += 1;
        if (heal.capped) cappedCells += 1;
        const healCapped = heal.capped && Math.abs(heal.to - heal.from) < 1e-9;
        if (healCapped !== (capExpected && Math.abs(heal.to - heal.from) < 1e-9)) {
          predicateMismatch += 1;
        }
        if (healCapped) {
          alreadyCapped += 1;
          expect(heal.from).toBeCloseTo(heal.to, 12);
          expect(heal.to).toBeGreaterThanOrEqual(ARTIFACT_DRAIN_HEAL_CAP - 1e-9);
          const newText = `回补已至上限(${formatPercent(heal.to)}),祭炼只涨被动`;
          expect(newText).toContain("回补已至上限(100%)");
          expect(newText).not.toContain("→");
          const oldText = `回补 ${formatPercent(heal.from)} → ${formatPercent(heal.to)}${heal.capped ? "(已至上限)" : ""}`;
          if (oldText.includes("100% → 100%")) oldTwoSame += 1;
        } else if (heal.capped) {
          firstCapped += 1;
          expect(heal.to).toBeGreaterThan(heal.from);
          const newText = `回补 ${formatPercent(heal.from)} → ${formatPercent(heal.to)}(已至上限)`;
          expect(newText).toContain("→");
          expect(newText).toContain("(已至上限)");
        } else {
          uncapped += 1;
          expect(heal.to).toBeLessThan(ARTIFACT_DRAIN_HEAL_CAP - 1e-9);
          const newText = `回补 ${formatPercent(heal.from)} → ${formatPercent(heal.to)}`;
          expect(newText).not.toContain("(已至上限)");
        }
      }
    }

    expect(cells).toBe(441);
    expect(cells).toBeGreaterThanOrEqual(441);
    expect(healCells).toBe(45);
    expect(drainArtifacts.size).toBe(5);
    expect(drainArtifacts).toEqual(
      new Set(["玄虚拂尘", "陨神战鼓", "神鼓雷音", "神魔镜", "归墟混沌盏"]),
    );
    expect(cappedCells).toBe(39);
    expect(alreadyCapped).toBe(36);
    expect(firstCapped).toBe(3);
    expect(uncapped).toBe(6);
    expect(capMismatch).toBe(0);
    expect(predicateMismatch).toBe(0);
    expect(oldTwoSame).toBe(36);
  });

  it("源码判据：healCapped 分支在 ArtifactPanel；旧「回补 from → to」只在 else 分支；封顶判据读同一常数", () => {
    const panel = readSource("src/components/inventory/ArtifactPanel.vue");
    expect(panel).toContain(
      "const healCapped = gain.heal.capped && Math.abs(gain.heal.to - gain.heal.from) < 1e-9;",
    );
    expect(panel).toMatch(
      /healCapped\s*\?\s*`回补已至上限\(\$\{formatPercent\(gain\.heal\.to\)\}\),祭炼只涨被动`/,
    );
    expect(panel).toContain(
      "回补 ${formatPercent(gain.heal.from)} → ${formatPercent(gain.heal.to)}",
    );
    expect((panel.match(/回补已至上限/g) ?? []).length).toBe(1);
    expect((panel.match(/回补 \$\{formatPercent\(gain\.heal\.from\)\}/g) ?? []).length).toBe(1);
    const artifacts = readSource("src/data/artifacts.ts");
    expect(artifacts).toContain("capped: to.heal >= ARTIFACT_DRAIN_HEAL_CAP - 1e-9");
  });
});

// =====================================================================================
// A16-8 · D8 先手判定文案
// =====================================================================================

describe("不变量 A16-8：D8 先手判定文案与阈值语义", () => {
  it("87 条规则文本全扫无「速度」；4 条含 speed 词条的规则逐条「先手判定 +N%」且数值/侧别同源", () => {
    const allRuleTexts: string[] = [
      ...DAO_PATHS.flatMap((def) => def.ruleText),
      ...TRIALS.flatMap((def) => def.ruleText),
      ...PACTS.map((def) => def.ruleText),
      ...MUTATORS.map((def) => def.text),
    ];
    expect(allRuleTexts.length).toBe(87);
    expect(allRuleTexts.filter((text) => text.includes("速度"))).toEqual([]);

    interface SpeedRow {
      kind: string;
      id: string;
      text: string;
      playerSpeed?: number;
      enemySpeed?: number;
    }
    const rows: SpeedRow[] = [];
    const addRow = (
      kind: string,
      id: string,
      text: string,
      rules: CombatRules | undefined,
    ): void => {
      const playerSpeed = rules?.playerExtraMods?.speed;
      const enemySpeed = rules?.enemyExtraMods?.speed;
      if (playerSpeed !== undefined || enemySpeed !== undefined) {
        rows.push({ kind, id, text, playerSpeed, enemySpeed });
      }
    };
    for (const def of DAO_PATHS) addRow("dao", def.id, def.ruleText.join(" / "), def.rules);
    for (const def of TRIALS) addRow("trial", def.id, def.ruleText.join(" / "), def.rules);
    for (const def of PACTS) addRow("pact", def.id, def.ruleText, def.rules);
    for (const def of MUTATORS) addRow("mutator", def.id, def.text, def.rules);

    expect(rows.length).toBe(4);
    expect(
      rows.map((row) => [row.kind, row.id, row.playerSpeed ?? null, row.enemySpeed ?? null]),
    ).toEqual([
      ["dao", "lianzhu", 0.08, null],
      ["trial", "zhuifeng", null, 0.2],
      ["pact", "zhuefeng", null, 0.2],
      ["mutator", "foe_swift", null, 0.25],
    ]);
    for (const row of rows) {
      expect(row.text, `${row.kind}:${row.id}`).toContain("先手判定");
      expect(row.text, `${row.kind}:${row.id} 仍称速度`).not.toContain("速度");
      if (row.playerSpeed !== undefined) {
        expect(row.text).toContain(`己方先手判定 +${Math.round(row.playerSpeed * 100)}%`);
      }
      if (row.enemySpeed !== undefined) {
        expect(row.text).toContain(`先手判定 +${Math.round(row.enemySpeed * 100)}%`);
        expect(row.text).toMatch(/^(敌方|敌人)先手判定/);
      }
    }
    expect(STAT_NAMES.speed).toBe("先手判定");
  });

  it("源码判据：combat.ts 两侧同口径 speed 词条参与阈值，平手取 ≥", () => {
    const combat = readSource("src/core/combat.ts");
    expect(combat).toContain('const pSpeed = pEff.speed * (1 + modOf(pEff.mods, "speed"));');
    expect(combat).toContain('const eSpeed = eEff.speed * (1 + modOf(eEff.mods, "speed"));');
    expect(combat).toContain("const pFirst = pSpeed >= eSpeed;");
    const statNames = readSource("src/data/statNames.ts");
    expect(statNames).toContain('speed: "先手判定"');
  });

  it("真 resolveCombat 49 格（7×7 速度网格）：先手阈值 = 基础速度×(1+词条)、7 个平手全玩家先；旧忽略敌方词条在 16 格会错报", () => {
    const values = [0, 0.08, 0.1, 0.2, 0.25, 0.3, -0.05];
    const wolf = enemyDef("e_wolf")!;
    const baseEnemy = makeEnemySnap(wolf, 1, 1);
    const basePlayer = playerSnap(10);
    expect(basePlayer.speed).toBe(1);
    expect(baseEnemy.speed).toBe(1);

    let cells = 0;
    let mismatch = 0;
    let ties = 0;
    let tiesPlayerFirst = 0;
    let oldMismatch = 0;
    for (const playerSpeed of values) {
      for (const enemySpeed of values) {
        const result = resolveCombat(
          { ...basePlayer, mods: { ...basePlayer.mods, speed: playerSpeed } },
          { ...baseEnemy, mods: { ...baseEnemy.mods, speed: enemySpeed } },
          new RandomService(mulberry32(7)),
        );
        expect(result.firstMove, `${playerSpeed}/${enemySpeed} 无先手读数`).toBeDefined();
        const firstMove = result.firstMove!;
        const expectedPlayer = basePlayer.speed * (1 + playerSpeed);
        const expectedEnemy = baseEnemy.speed * (1 + enemySpeed);
        if (firstMove.playerFirst !== expectedPlayer >= expectedEnemy) mismatch += 1;
        if (Math.abs(firstMove.playerSpeed - expectedPlayer) > 1e-9) mismatch += 1;
        if (Math.abs(firstMove.enemySpeed - expectedEnemy) > 1e-9) mismatch += 1;
        if (playerSpeed === enemySpeed) {
          ties += 1;
          if (firstMove.playerFirst) tiesPlayerFirst += 1;
        }
        // 旧口径：只折玩家 speed 词条，敌方词条不进阈值
        if (firstMove.playerFirst !== 1 + playerSpeed >= 1) oldMismatch += 1;
        cells += 1;
      }
    }
    expect(cells).toBe(49);
    expect(mismatch).toBe(0);
    expect(ties).toBe(7);
    expect(tiesPlayerFirst).toBe(7);
    expect(oldMismatch).toBe(16);
  });
});

// =====================================================================================
// A16-9 · D9 只补不脱守卫与文案（既有 fuzz 守卫保留）
// =====================================================================================

const D9_SLOTS: EquipSlot[] = (Object.keys(EQUIP_SLOT_NAMES) as EquipSlot[]).filter((slot) =>
  EQUIPMENT_TEMPLATES.some((template) => template.slot === slot),
);

function setupD9Fixture(): {
  inventory: ReturnType<typeof useInventoryStore>;
  loadouts: ReturnType<typeof useLoadoutsStore>;
  loadout: Loadout;
  current: Partial<Record<EquipSlot, string>>;
  snapshot: Partial<Record<EquipSlot, string>>;
} {
  const player = usePlayerStore();
  player.initCharacter("换装", EMPTY_LINGGEN);
  const inventory = useInventoryStore();
  const loadouts = useLoadoutsStore();
  const current: Partial<Record<EquipSlot, string>> = {};
  const snapshot: Partial<Record<EquipSlot, string>> = {};
  for (const slot of D9_SLOTS) {
    const template = EQUIPMENT_TEMPLATES.find(
      (candidate) => candidate.slot === slot && !candidate.fixedMods,
    )!;
    const currentItem: EquipmentInstance = {
      uid: `d9_cur_${slot}`,
      templateId: template.id,
      quality: "mortal",
      tier: 1,
      level: 0,
      affixes: [],
    };
    const snapshotItem: EquipmentInstance = {
      uid: `d9_snap_${slot}`,
      templateId: template.id,
      quality: "mortal",
      tier: 1,
      level: 0,
      affixes: [],
    };
    expect(inventory.addEquipment(currentItem)).toBe(true);
    expect(inventory.addEquipment(snapshotItem)).toBe(true);
    inventory.equip(currentItem.uid, slot);
    current[slot] = currentItem.uid;
    snapshot[slot] = snapshotItem.uid;
  }
  const loadout: Loadout = {
    id: "d9_loadout",
    name: "只补不脱",
    seal: "道",
    mainGongfa: null,
    subGongfa: [],
    artifactIds: [],
    equipment: {},
  };
  expect(loadouts.add(loadout)).toBe(true);
  return { inventory, loadouts, loadout, current, snapshot };
}

describe("不变量 A16-9：D9 只补不脱守卫与文案（既有 fuzz 守卫保留）", () => {
  it("9 装备槽的 2^9=512 个快照子集全枚举：缺槽全部保留当前已穿、在集槽换成快照件（4,608 槽核对）", () => {
    expect(D9_SLOTS.length).toBe(9);
    expect(Object.keys(EQUIP_SLOT_NAMES).length).toBe(10);
    expect(EQUIP_SLOT_NAMES.artifact).toBe("法宝");
    expect(EQUIPMENT_TEMPLATES.some((template) => template.slot === "artifact")).toBe(false);

    const { inventory, loadouts, loadout, current, snapshot } = setupD9Fixture();
    const entry = loadouts.list[0]!;
    expect(entry.id).toBe(loadout.id);
    let cases = 0;
    let slotChecks = 0;
    let swapped = 0;
    let kept = 0;
    for (let mask = 0; mask < 1 << D9_SLOTS.length; mask += 1) {
      inventory.equipped = { ...current };
      const equipment: Partial<Record<EquipSlot, string>> = {};
      D9_SLOTS.forEach((slot, index) => {
        if (mask & (1 << index)) equipment[slot] = snapshot[slot]!;
      });
      entry.equipment = equipment;
      expect(applyLoadout(loadout.id)).toBe(true);
      cases += 1;
      D9_SLOTS.forEach((slot, index) => {
        slotChecks += 1;
        const expected = mask & (1 << index) ? snapshot[slot] : current[slot];
        expect(inventory.equipped[slot], `mask=${mask} slot=${slot}`).toBe(expected);
        if (mask & (1 << index)) swapped += 1;
        else kept += 1;
      });
      expect(Object.values(inventory.equipped).filter(Boolean).length).toBe(9);
    }
    expect(cases).toBe(512);
    expect(slotChecks).toBe(4608);
    expect(swapped).toBe(2304);
    expect(kept).toBe(2304);
  });

  it("缺件 9 格 + 槽位错配 9 格：快照部件不可用时一律跳过，不剥下任何当前已穿（18 次 apply）", () => {
    const { inventory, loadouts, loadout, current } = setupD9Fixture();
    const entry = loadouts.list[0]!;
    let missingCells = 0;
    let wrongSlotCells = 0;
    let preservedChecks = 0;

    for (const slot of D9_SLOTS) {
      inventory.equipped = { ...current };
      entry.equipment = { [slot]: `d9_ghost_${slot}` };
      expect(applyLoadout(loadout.id)).toBe(true);
      missingCells += 1;
      for (const candidate of D9_SLOTS) {
        expect(inventory.equipped[candidate], `缺件 ${slot} 动了 ${candidate}`).toBe(
          current[candidate],
        );
        preservedChecks += 1;
      }
    }
    for (const target of D9_SLOTS) {
      const donor = D9_SLOTS.find((slot) => slot !== target)!;
      inventory.equipped = { ...current };
      entry.equipment = { [target]: current[donor]! };
      expect(applyLoadout(loadout.id)).toBe(true);
      wrongSlotCells += 1;
      for (const candidate of D9_SLOTS) {
        expect(inventory.equipped[candidate], `错槽 ${target} 动了 ${candidate}`).toBe(
          current[candidate],
        );
        preservedChecks += 1;
      }
    }
    expect(missingCells).toBe(9);
    expect(wrongSlotCells).toBe(9);
    expect(preservedChecks).toBe(162);
    expect(loadouts.list.length).toBe(1);
  });

  it("文案与源判据：BuildView 写明只补不脱；loadoutService 无 unequip/wantedSlots；既有 fuzz 守卫仍在", () => {
    const build = readSource("src/views/BuildView.vue");
    expect(build).toContain("快照只记当前整套装配，不替你重算词条");
    expect(build).toContain("旧快照缺的装备槽不会剥下当前已穿");
    expect(build).not.toContain("快照会还原整套装配");

    const svc = readSource("src/core/loadoutService.ts");
    const svcCode = codeWithoutComments(svc);
    expect(svcCode).not.toContain("wantedSlots");
    expect(svcCode).not.toContain("inventory.unequip");
    expect(svcCode).not.toContain("inventory.equipped[");
    expect(svcCode).not.toContain("inventory.equipped =");
    expect(svcCode).toContain("for (const slot of Object.keys(loadout.equipment) as EquipSlot[])");
    expect(svcCode).toContain("inventory.equip(itemUid, slot);");
    expect((svcCode.match(/inventory\.equip\(/g) ?? []).length).toBe(1);
    expect(svc).toContain("只计缺失、跳过");

    const fuzz = readSource("src/core/fuzz/loadoutSeatFuzz.spec.ts");
    expect(fuzz).toContain("守卫：快照里没有的槽位，套用不会把当前装备剥下来（跨世旧快照）");
    expect(fuzz).toContain(
      'expect(inventory.equipped.body, "快照里没有的槽位被剥掉了").toBe(body.uid);',
    );
    expect(fuzz).toContain(
      'expect(inventory.equipped.weapon, "缺失件不该反向穿回").toBeUndefined();',
    );
    expect((fuzz.match(/applyLoadout\(snapshot\.id\)/g) ?? []).length).toBeGreaterThanOrEqual(1);
  });
});
