/**
 * 形式化验证 · 第十七轮审计修复（人物 / 名号 / 图鉴 / 建号 / 导航，A17 组）
 *
 * ## 来源
 *
 * 第十七轮「人物、名号、图鉴、建号、导航」审计（`docs/verification/copy-vs-settlement.md`
 * §一百四十八）发现 D1~D7 与 B2 共八条真缺陷，产品修复落在 `fa43bc9a`；其中 D4 另有一处
 * 残留（`src/core/samsaraAudit.ts:384` 的传承说明仍写「修仙录据此成书」）由 Lead 在并行
 * 收口时改为「三生录据此成书」（工作区未提交改动，不属于本组 diff）。此前
 * `src/core/audit17Residual.spec.ts` 只有源码子串与代表性回归；本文件把八条修复扩成
 * 显式命题 + 有限定义域全枚举：
 *
 * ```text
 *   fa43bc9a  D1 riskBias 需 kills+explores≥5、explores>0 且击杀≥2×历练才 gamble，破境不计；
 *             D2 藏珍全谱已成按 doneCount===ACHIEVEMENTS.length，候追为空但未全成写「余 N 枚未成」；
 *             D3 名号谱提示三态（佩印 / 已得 / 未得）；
 *             D4 /legacy 导航与人物页入口统一「三生录」，旧称留在 keywords；
 *             D5 人物页与修行画像都读 player.permanentMods；
 *             D6 FolioPageHeader backText：有来路且非父册写「返回」，冷启动/来路即父册写 backLabel；
 *             D7 导航/目标 hint 的「七道」改「诸道」；
 *             B2 重置确认 lifeText = `第 ${count+1} 世`。
 * ```
 *
 * ## 方法（只做形式化与登记，不修改任何产品源码）
 *
 * 各命题定义域：
 *
 * ```text
 *   A17-1  D1 kills 0..12 × explores 0..6 × breakthroughs {0,1,2,5,9} = 455 格真 Pinia 真
 *                `buildIdentity()`：样本不足（kills+explores<5）→ null；样本足且
 *                explores>0 且 kills≥2×explores → gamble，否则 steady；破境值变化零影响
 *                （5 个破境档逐对比较 0 分歧）；sample=4 的 25 格全 null、sample=5 的
 *                30 格全非 null；explores=0 且样本足 0 格 gamble；旧式（含破境 + 0/0 判
 *                gamble）在 114/455 格给出不同答案
 *   A17-2  D2 ACHIEVEMENTS 66 条（62 可量化 + 4 custom：lifespanLow / lifespan10k /
 *                stone1m / realm_0_9）；135 个已达成集合（空 / 全 66 / 仅 62 可量化 /
 *                66 个「缺一条」/ 66 个「仅一条」）经真 `achievementProgressRows` +
 *                真 `nearestAchievementRows` 计算：allAchieved = done===66 仅在全 66 时为真；
 *                候追为空但未全成 5 格（仅 62：余 4 枚 custom；4 个「只缺一条 custom」：
 *                余 1 枚），新 fact 写「余 N 枚未成」/新 empty 写「余 N 枚未成 —— …」；
 *                旧事实式在 5 格分歧、旧空态式在 134 格分歧
 *   A17-3  D3 名号 29 顶；合法态「已得数 0..29 × 是否佩印」中 worn⇒owned 共 59 格
 *                （0/29 = 未得 / 29 佩印 / 29 已得）：提示首行恰为「首条是未得 /
 *                首行是佩印 / 已得置顶」之一，分布 1 / 29 / 29；`titleEntryState` 四组原始
 *                (owned,worn) 含坏档 owned=false,worn=true 仍判 locked（未获得）
 *   A17-4  D4 17 条 NAVIGATION_ENTRIES 的 label / shortLabel / description 不含旧称；
 *                legacy 条 label=三生录、shortLabel=三生、to=/legacy、keywords 含轮回录与修仙录；
 *                真 `atlasSearchResults` 对「三生录 / 轮回录 / 修仙录」各恰返 1 条 legacy；
 *                CharacterView 的 /legacy 入口 title=三生录、LegacyView 页题=三生录；
 *                548 个生产源（≥500）去注释后「轮回录」「修仙录」各只在 navigation.ts 的
 *                keywords 行各出现 1 次；samsaraAudit 说明写「三生录据此成书」
 *   A17-5  D5 34 天赋 + 无天赋 = 35 基座 × 46 种 BUFFS = 1,610 格真 Pinia（now=10000，
 *                每格激活 1 种 buff）：真 `buildIdentity().roots.build` 与真
 *                `detectBuild(player.permanentMods)` 1,610/1,610 同值、0 分歧；同格
 *                `detectBuild(player.finalStats.mods)` 与 permanentMods 在 138 格分歧
 *                （127 格 permanent=null 而 final 非 null；permanent 非空 184 格 /
 *                final 非空 311 格）；CharacterView 与 identityService 源码都调
 *                `detectBuild(player.permanentMods)`；旧人物页读 stats.value.mods 时在
 *                这 138 格会与画像不同源
 *   A17-6  D6 17 个导航背页路由 × backLabel {人物, 天界, 返回} × 8 种 history 状态
 *                （null / {} / back null / back 空串 / back=父册 href / 3 个非父册 href）
 *                = 408 格模型：backLabel=返回 恒「返回」；其余格无来路或来路即父册写
 *                backLabel，非父册来路写「返回」（238 返回 / 170 backLabel；旧式恒写
 *                backLabel 在 102 格分歧）；aria-label 408 格均不出现「返回返回」；
 *                父册 href 取真 `router.resolve({ name }).href`（hash 模式，最小浏览器桩
 *                下 import 真 `router/index.ts`）；真 `goBack` 408 次（17×3×8）逐格核对
 *                有来路 back() 一次 / 无来路 push(fallback) 一次（204 / 204），与文案同一
 *                `state?.back` 判据；源码钉 backText 五分支与两处模板
 *   A17-7  D7 DAO_PATHS 8 条（≥8）；CELESTIAL_CHAPTERS 的 dao 条 description=
 *                「诸道择一与本世道途」、keywords 含诸道且无七道；真 Pinia 终局无道途
 *                1 格 `generateCurrentGoal` 返回 type=path / hint「诸道各有一得…」无七道；
 *                8 条道途已定各 1 格（8 格）返回 endgame hint 无七道；真 `atlasSearchResults`
 *                对「诸道」命中 celestial:dao、对「七道」为空；548 个生产源去注释后「七道」
 *                只在 events.ts「第七道雷…」出现 1 次（0 处道途数口径）
 *   A17-8  B2 reincarnation.count 0..1000（MAX_REINCARNATION_COUNT）× started {false,true}
 *                = 2,002 格模型：未开局 snapshot=null；已开局 lifeText=`第 ${count+1} 世`；
 *                旧式（count>0 ? 第 count 世 : 初世）在 1,001 个已开局格全部不一致；
 *                真 `codexMomentOfPlayer` 对 0..1000 共 1,001 格 life=count+1 且
 *                `codexMomentText` 写「第 N 世 · 0 岁」；SettingsView 源码 lifeText 用
 *                `lives + 1` 且无旧「初世」分支、模板读 saveSnapshot.lifeText；LegacyView
 *                当前世号同写 count+1
 * ```
 *
 * ## 定义域与边界
 *
 * - D1 的计数网格为 kills 0..12 / explores 0..6 / breakthroughs 5 档，覆盖 5 样本门槛
 *   两侧与 2 倍判据边界，但非全部整数；`quests.counter` 负数 / 非整数（坏档由 quests
 *   sanitize 负责，不在本组）不枚举。判定只取真 `buildIdentity()` 的 traits.riskBias。
 * - D2 的 135 个达成集合只覆盖「空 / 全 / 可量化全成 / 缺一条 / 仅一条」，不含任意子集
 *   （2^66 不可穷举）；视图侧 `achievementLeadFact` / `achievementLeadDescription` / 空态
 *   三元式以等价模型 + 源码判据钉住，不执行 Vue 模板渲染。
 * - D3 的 59 格只覆盖合法 owned/worn（worn⇒owned）；`titleEntryState` 另覆盖坏档
 *   owned=false,worn=true；提示模型是 TitlesView 内 `titleBookHint` 的等价转录 +
 *   源码判据，排序按 `worn` 优先 `owned` 次之；不执行 DOM。
 * - D4 只扫生产源（`isSourceFile`，不含 spec / `.d.ts` / docs）且先剥掉 HTML / 块 / 行
 *   注释；注释里仍可留有历史旧称（本组不当作可见文案）。寻册只测三词各 1 次，不证
 *   拼音 / 模糊搜索。Lead 的 samsaraAudit 工作区修复纳入本命题的源码判据。
 * - D5 固定空装备 / 功法 / 洞府 / 灵脉 / 称号 / 师承 / 灵兽 / 命格，每格单天赋 × 单 buff；
 *   不枚举多 buff、多天赋或装备组合；仅比较 `displayName` 是否同值，不证流派契合度数值
 *   的具体算法。`now=10000` 固定，所有 buff 均处于生效态（184 格有流派）。
 * - D6 在最小浏览器桩（location / history / window）下 import 真 `router`，父册 href
 *   取真 `router.resolve({ name }).href`（`#/`、`#/character` 等），不启动 Web 应用；
 *   8 种 history 状态含 3 个非父册 href 的代表值（从 7 个候选 href 中排除父册后取前 3），
 *   不枚举任意 URL；`<FolioPageHeader>` 的 DOM 不执行，`goBack` 用假 router 真调用；
 *   `backTo` 为空（按钮不渲染）不在格内。
 * - D7 的「七道」全源扫描是剥注释后的生产源；`events.ts` 的「第七道雷」是序数不是道途
 *   数口径，单独允许。`generateCurrentGoal` 的真实分支需要 adventure.unlocked=[] 避开
 *   explore 分支，固定 major=WORLD_BREAK_MAJOR+3 / sub=9 / 无道途 / daoSource=0；不证
 *   首页渲染。
 * - B2 的 2,002 格是 `saveSnapshot` 的等价模型（started 为 ref、count 0..1000 取自
 *   `player.ts` 的 `MAX_REINCARNATION_COUNT` 夹取上界）；不执行 SettingsView 模板 / 弹窗；
 *   count 为 1,000 时 count+1=1,001 也照写（产品无额外上限）。
 * - 本组当前实现上在定义域内全部通过，**未发现新反例**；不变量编码为 A17-1~A17-8 共 8 条，
 *   计入清单后 330 → 338。
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import type { Router } from "vue-router";
import { ROOT, isSourceFile, readSource, walkFiles } from "@/test/readSource";
import { resetPinia } from "@/test/specKit";
import { ACHIEVEMENTS } from "@/data/achievements";
import { BUFFS } from "@/data/buffs";
import { DAO_PATHS } from "@/data/endgame";
import { WORLD_BREAK_MAJOR } from "@/data/realms";
import { TALENTS } from "@/data/talents";
import { TITLES } from "@/data/titles";
import { achievementProgressRows, nearestAchievementRows } from "@/core/achievementProgress";
import { detectBuild } from "@/core/buildDetect";
import { generateCurrentGoal } from "@/core/goal";
import { buildIdentity, MIN_RISK_SAMPLES } from "@/core/identityService";
import { goBack } from "@/router/goBack";
import { useAdventureStore } from "@/stores/adventure";
import { useCultivationStore } from "@/stores/cultivation";
import { usePlayerStore } from "@/stores/player";
import { useQuestsStore } from "@/stores/quests";
import { atlasSearchResults } from "@/ui/atlas";
import { codexMomentOfPlayer, codexMomentText } from "@/ui/codexMoment";
import { CELESTIAL_CHAPTERS, NAVIGATION_ENTRIES } from "@/ui/navigation";
import { titleEntryState } from "@/ui/titlesDesk";

const codeWithoutComments = (source: string): string =>
  source
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "");

const sourceFiles = (): string[] => walkFiles(join(ROOT, "src"), isSourceFile);

beforeEach(() => {
  resetPinia();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// =====================================================================================
// A17-1 · D1 riskBias
// =====================================================================================

describe("不变量 A17-1：D1 修行画像 riskBias 的样本门槛与破境排除", () => {
  it("455 格真 Pinia（kills 0..12 × explores 0..6 × 破境 5 档）：≤4 样本为 null、足样本 0 历练不 gamble、kills≥2×explores 才 gamble、破境零影响", () => {
    expect(MIN_RISK_SAMPLES).toBe(5);

    let cells = 0;
    let nulls = 0;
    let steadies = 0;
    let gambles = 0;
    let oldDiff = 0;
    let exploresZeroGamble = 0;
    let sampleFour = 0;
    let sampleFive = 0;
    let breakthroughEffect = 0;
    const outcomeByKey = new Map<string, string | null>();

    for (let kills = 0; kills <= 12; kills += 1) {
      for (let explores = 0; explores <= 6; explores += 1) {
        for (const breakthroughs of [0, 1, 2, 5, 9]) {
          setActivePinia(createPinia());
          const quests = useQuestsStore();
          if (kills > 0) quests.inc("kills", kills);
          if (explores > 0) quests.inc("explores", explores);
          if (breakthroughs > 0) quests.inc("breakthroughs", breakthroughs);

          const identity = buildIdentity();
          const got = identity.traits.riskBias;
          const samples = kills + explores;
          const expected =
            samples < MIN_RISK_SAMPLES
              ? null
              : explores > 0 && kills >= explores * 2
                ? "gamble"
                : "steady";

          expect(got, `kills=${kills} explores=${explores} breakthroughs=${breakthroughs}`).toBe(
            expected,
          );
          expect(identity.traits.counters).toEqual({ kills, explores, breakthroughs });

          cells += 1;
          if (got === null) nulls += 1;
          else if (got === "gamble") gambles += 1;
          else steadies += 1;

          if (samples === 4) sampleFour += 1;
          if (samples === 5) sampleFive += 1;
          if (explores === 0 && got === "gamble") exploresZeroGamble += 1;

          // 旧式（fa43bc9a 之前）：kills+explores+breakthroughs > 0 ? (kills >= explores*2 ? gamble : steady) : null
          const old =
            kills + explores + breakthroughs > 0
              ? kills >= explores * 2
                ? "gamble"
                : "steady"
              : null;
          if (old !== got) oldDiff += 1;

          const key = `${kills}:${explores}`;
          if (outcomeByKey.has(key)) {
            if (outcomeByKey.get(key) !== got) breakthroughEffect += 1;
          } else {
            outcomeByKey.set(key, got);
          }
        }
      }
    }

    expect(cells).toBe(455);
    expect(outcomeByKey.size).toBe(13 * 7);
    expect(nulls).toBe(75);
    expect(steadies).toBe(210);
    expect(gambles).toBe(170);
    expect(oldDiff).toBe(114);
    expect(exploresZeroGamble).toBe(0);
    expect(sampleFour).toBe(25);
    expect(sampleFive).toBe(30);
    expect(breakthroughEffect).toBe(0);

    // 明确边界：阈值两侧与 2 倍判据的同点/差点
    expect(outcomeByKey.get("4:1")).toBe("gamble"); // 4+1=5, 4>=2
    expect(outcomeByKey.get("3:2")).toBe("steady"); // 3+2=5, 3<4
    expect(outcomeByKey.get("2:1")).toBeNull(); // 2+1=3 < 5
    expect(outcomeByKey.get("4:2")).toBe("gamble"); // 4>=4 恰等
    expect(outcomeByKey.get("3:3")).toBe("steady"); // 3<6
    expect(outcomeByKey.get("5:0")).toBe("steady"); // 足样本但 0 历练
    expect(outcomeByKey.get("0:0")).toBeNull(); // 仅破境不计入样本
  });
});

// =====================================================================================
// A17-2 · D2 藏珍全谱已成
// =====================================================================================

describe("不变量 A17-2：D2 藏珍「全谱已成」只按 doneCount===ACHIEVEMENTS.length 判定", () => {
  it("135 个达成集合：allAchieved 仅在全 66 条为真；候追为空但未全成的 5 格写「余 N 枚未成」；旧式在 5 格事实 / 134 格空态分歧", () => {
    expect(ACHIEVEMENTS.length).toBe(66);
    const customs = ACHIEVEMENTS.filter((def) => def.cond.type === "custom");
    expect(customs.map((def) => ("key" in def.cond ? def.cond.key : undefined))).toEqual([
      "lifespanLow",
      "lifespan10k",
      "stone1m",
      "realm_0_9",
    ]);
    const allIds = ACHIEVEMENTS.map((def) => def.id);
    const quantifiableIds = ACHIEVEMENTS.filter((def) => def.cond.type !== "custom").map(
      (def) => def.id,
    );
    expect(quantifiableIds.length).toBe(62);

    const states: string[][] = [
      [],
      allIds,
      quantifiableIds,
      ...ACHIEVEMENTS.map((def) => allIds.filter((id) => id !== def.id)),
      ...ACHIEVEMENTS.map((def) => [def.id]),
    ];
    expect(states.length).toBe(135);

    let cells = 0;
    let allTrue = 0;
    let allFalseNearestEmpty = 0;
    let oldFactDiff = 0;
    let oldDescDiff = 0;
    let oldEmptyDiff = 0;
    let factStatedRest = 0;
    let emptyStatedRest = 0;

    for (const achieved of states) {
      const rows = achievementProgressRows(ACHIEVEMENTS, {
        achieved,
        counters: {},
        major: 0,
        maxQualityRank: 0,
      });
      const doneCount = rows.filter((row) => row.done).length;
      const allAchieved = doneCount === ACHIEVEMENTS.length;
      const restAchievements = ACHIEVEMENTS.length - doneCount;
      const nearestAchievements = nearestAchievementRows(rows, 3);

      expect(doneCount, `achieved size ${achieved.length}`).toBe(achieved.length);
      expect(allAchieved).toBe(achieved.length === ACHIEVEMENTS.length);
      expect(restAchievements).toBe(ACHIEVEMENTS.length - achieved.length);

      const achievementLeadFact =
        nearestAchievements.length > 0
          ? `${nearestAchievements.length} 枚候追`
          : allAchieved
            ? "全谱已成"
            : `余 ${restAchievements} 枚未成`;
      const achievementLeadDescription =
        nearestAchievements.length > 0
          ? "先做最近的一枚；点它，落到对应功名榜牌与条目。"
          : allAchieved
            ? "全谱已成，往后的路只看你怎么走。"
            : `尚有 ${restAchievements} 枚未成，进度条件不逐项量化；到功名榜里逐条看。`;
      const emptyText = allAchieved
        ? "全谱已成，往后的路只看你怎么走。"
        : `余 ${restAchievements} 枚未成 —— 功名榜里逐条看条件。`;

      const oldFact =
        nearestAchievements.length > 0 ? `${nearestAchievements.length} 枚候追` : "全谱已成";
      const oldDescription =
        nearestAchievements.length > 0
          ? "先做最近的一枚；点它，落到对应功名榜牌与条目。"
          : "全谱已成，往后的路只看你怎么走。";
      const oldEmpty = "全谱已成，往后的路只看你怎么走。";

      cells += 1;
      if (allAchieved) allTrue += 1;
      if (!allAchieved && nearestAchievements.length === 0) allFalseNearestEmpty += 1;
      if (oldFact !== achievementLeadFact) oldFactDiff += 1;
      if (oldDescription !== achievementLeadDescription) oldDescDiff += 1;
      if (oldEmpty !== emptyText) oldEmptyDiff += 1;
      if (achievementLeadFact === `余 ${restAchievements} 枚未成`) factStatedRest += 1;
      if (emptyText.startsWith(`余 ${restAchievements} 枚未成`)) emptyStatedRest += 1;

      // 候追为空且未全成：恰是 custom 未成导致「无量化进度可追」的 5 格
      if (!allAchieved && nearestAchievements.length === 0) {
        // 仅 62 可量化全成（余 4 枚 custom）或只缺 1 条 custom（余 1 枚）
        expect([customs.length, 1]).toContain(restAchievements);
        expect(achievementLeadFact).toBe(`余 ${restAchievements} 枚未成`);
        expect(emptyText).toBe(`余 ${restAchievements} 枚未成 —— 功名榜里逐条看条件。`);
        expect(achievementLeadDescription).toContain(`尚有 ${restAchievements} 枚未成`);
      }
      if (allAchieved) {
        expect(achievementLeadFact).toBe("全谱已成");
        expect(emptyText).toBe("全谱已成，往后的路只看你怎么走。");
      }
    }

    expect(cells).toBe(135);
    expect(allTrue).toBe(1);
    expect(allFalseNearestEmpty).toBe(5);
    expect(oldFactDiff).toBe(5);
    expect(oldDescDiff).toBe(5);
    expect(oldEmptyDiff).toBe(134);
    expect(factStatedRest).toBe(5);
    expect(emptyStatedRest).toBe(134);

    const view = readSource("src/views/CollectionView.vue");
    expect(view).toContain(
      "const allAchieved = computed(() => doneCount.value === ACHIEVEMENTS.length)",
    );
    expect(view).toContain(
      "const restAchievements = computed(() => ACHIEVEMENTS.length - doneCount.value)",
    );
    expect(view).toContain(':fact="achievementLeadFact"');
    expect(view).toContain("const achievementLeadFact = computed(() =>");
    expect(view).toContain('? "全谱已成"');
    expect(view).toContain(": `余 ${restAchievements.value} 枚未成`");
    expect(view).toContain('? "全谱已成，往后的路只看你怎么走。"');
    expect(view).toContain(": `余 ${restAchievements} 枚未成 —— 功名榜里逐条看条件。`");
    expect(view).toContain("尚有 ${restAchievements.value} 枚未成，进度条件不逐项量化");
    expect(view).not.toContain(
      "nearestAchievements.length > 0 ? `${nearestAchievements.length} 枚候追` : '全谱已成'",
    );
  });
});

// =====================================================================================
// A17-3 · D3 名号谱提示三态
// =====================================================================================

describe("不变量 A17-3：D3 名号谱提示随佩印 / 已得 / 未得三态", () => {
  it("29 顶名号的 59 个合法状态（owned 0..29 × worn，worn⇒owned）：提示三态分布 29/29/1；titleEntryState 四组原始态含坏档 worn 仍 locked", () => {
    expect(TITLES.length).toBe(29);

    const distribution = { worn: 0, owned: 0, locked: 0 };
    let cells = 0;
    for (let owned = 0; owned <= TITLES.length; owned += 1) {
      for (const worn of [false, true]) {
        // 合法档：未拥有不可能佩印（坏档由 player sanitize / titleEntryState 兜住）
        if (worn && owned === 0) continue;
        cells += 1;
        const head = worn ? "首行是佩印" : owned > 0 ? "已得置顶" : "首条是未得";
        const expected = worn ? "首行是佩印" : owned > 0 ? "已得置顶" : "首条是未得";
        expect(head, `owned=${owned} worn=${worn}`).toBe(expected);
        if (worn) distribution.worn += 1;
        else if (owned > 0) distribution.owned += 1;
        else distribution.locked += 1;

        const entry = titleEntryState({ owned: owned > 0, worn });
        if (worn) {
          expect(entry.state).toBe("active");
          expect(entry.mark).toBe("佩");
          expect(entry.label).toBe("佩戴中");
        } else if (owned > 0) {
          expect(entry.state).toBe("owned");
          expect(entry.mark).toBe("藏");
          expect(entry.label).toBe("已收藏");
        } else {
          expect(entry.state).toBe("locked");
          expect(entry.mark).toBe("未");
          expect(entry.label).toBe("未获得");
        }
      }
    }
    expect(cells).toBe(59);
    expect(distribution).toEqual({ worn: 29, owned: 29, locked: 1 });

    // 四组原始 (owned,worn)：坏档 owned=false,worn=true 不发明「佩戴中」
    expect(titleEntryState({ owned: false, worn: true })).toEqual({
      state: "locked",
      mark: "未",
      label: "未获得",
    });
    expect(titleEntryState({ owned: false, worn: false }).state).toBe("locked");
    expect(titleEntryState({ owned: true, worn: true }).state).toBe("active");
    expect(titleEntryState({ owned: true, worn: false }).state).toBe("owned");

    const view = readSource("src/views/TitlesView.vue");
    expect(view).toContain(
      'const head = wornTitle.value ? "首行是佩印" : ownedCount.value > 0 ? "已得置顶" : "首条是未得";',
    );
    expect(view).toContain("return `共 ${titleRows.value.length} 顶 · ${head} · 未得的照写来路`;");
    expect(view).toContain("{{ titleBookHint }}");
    expect(view).toContain(
      ".sort((a, b) => Number(b.worn) - Number(a.worn) || Number(b.owned) - Number(a.owned));",
    );
    expect(view).not.toContain("`共 ${titleRows.value.length} 顶 · 首行是佩印 · 未得的照写来路`");
  });
});

// =====================================================================================
// A17-4 · D4 /legacy 统一三生录
// =====================================================================================

describe("不变量 A17-4：D4 /legacy 册名统一三生录、旧称只留 keywords", () => {
  it("17 册导航与人物页入口统一「三生录」；寻册三词各命中 legacy；548 个生产源去注释后旧称仅剩导航 keywords", () => {
    expect(NAVIGATION_ENTRIES.length).toBe(17);
    for (const entry of NAVIGATION_ENTRIES) {
      for (const field of [entry.label, entry.shortLabel, entry.description]) {
        expect(field, `${entry.name} 显示名不应含旧册名`).not.toMatch(/轮回录|修仙录/);
      }
    }

    const legacy = NAVIGATION_ENTRIES.find((entry) => entry.name === "legacy")!;
    expect(legacy).toBeDefined();
    expect(legacy.to).toBe("/legacy");
    expect(legacy.label).toBe("三生录");
    expect(legacy.shortLabel).toBe("三生");
    expect(legacy.keywords).toEqual(expect.arrayContaining(["轮回录", "修仙录"]));

    for (const query of ["三生录", "轮回录", "修仙录"]) {
      const found = atlasSearchResults(query);
      expect(found.length, `寻册「${query}」命中数`).toBe(1);
      expect(found[0]).toMatchObject({ key: "legacy", label: "三生录", to: "/legacy" });
    }

    const character = readSource("src/views/CharacterView.vue");
    expect(character).toMatch(/to="\/legacy"[\s\S]{0,120}?title="三生录"/);
    expect(character).not.toContain('title="修仙录"');
    const legacyView = readSource("src/views/LegacyView.vue");
    expect(legacyView).toContain('title="三生录"');
    expect(legacyView).not.toContain('title="修仙录"');
    const audit = readSource("src/core/samsaraAudit.ts");
    expect(audit).toContain("三生录据此成书");
    expect(audit).not.toContain("修仙录据此成书");

    const files = sourceFiles();
    expect(files.length).toBeGreaterThanOrEqual(500);
    let scanned = 0;
    const hits: string[] = [];
    for (const file of files) {
      scanned += 1;
      const code = codeWithoutComments(readFileSync(file, "utf8"));
      for (const name of ["轮回录", "修仙录"]) {
        let at = code.indexOf(name);
        while (at !== -1) {
          const rel = file.slice(ROOT.length + 1);
          const lineStart = code.lastIndexOf("\n", at) + 1;
          const lineEnd = code.indexOf("\n", at);
          const line = code.slice(lineStart, lineEnd === -1 ? undefined : lineEnd);
          hits.push(`${rel}::${name}::${line.trim()}`);
          at = code.indexOf(name, at + name.length);
        }
      }
    }
    expect(scanned).toBe(files.length);
    expect(scanned).toBeGreaterThanOrEqual(500);
    const rl = hits.filter((hit) => hit.includes("::轮回录::"));
    const xl = hits.filter((hit) => hit.includes("::修仙录::"));
    expect(rl.length).toBe(1);
    expect(xl.length).toBe(1);
    for (const hit of [...rl, ...xl]) {
      expect(hit).toContain("src/ui/navigation.ts::");
      expect(hit).toContain(
        'keywords: ["转世", "轮回", "道果", "宿慧", "前世", "历世", "轮回录", "修仙录"]',
      );
    }
  });
});

// =====================================================================================
// A17-5 · D5 人物页与修行画像流派同源
// =====================================================================================

describe("不变量 A17-5：D5 人物页与 identityService 的流派都读 permanentMods", () => {
  it("1,610 格真 Pinia（35 基座 × 46 buff）：画像 build 与 permanentMods 的 detectBuild 全同值；finalStats 在 138 格分歧（旧人物页即会不同源）", () => {
    expect(TALENTS.length).toBe(34);
    expect(BUFFS.length).toBe(46);

    const character = readSource("src/views/CharacterView.vue");
    expect(character).toContain("const build = computed(() => detectBuild(player.permanentMods));");
    expect(character).not.toContain("detectBuild(stats.value.mods)");
    const service = readSource("src/core/identityService.ts");
    expect(service).toContain("const build = detectBuild(player.permanentMods);");
    const playerSrc = readSource("src/stores/player.ts");
    const permStart = playerSrc.indexOf("const permanentMods = computed");
    expect(permStart).toBeGreaterThan(0);
    const permBlock = playerSrc.slice(permStart, playerSrc.indexOf(");", permStart));
    expect(permBlock).toContain("...talentMods.value");
    expect(permBlock).not.toContain("buffMods");
    expect(permBlock).not.toContain("weatherMods");
    expect(permBlock).not.toContain("divinationMods");

    const bases: Array<string | null> = [null, ...TALENTS.map((talent) => talent.id)];
    let cells = 0;
    let active = 0;
    let sameIdentity = 0;
    let identityMismatch = 0;
    let divergedPermFinal = 0;
    let oldMismatch = 0;
    let permNonNull = 0;
    let finalNonNull = 0;
    let permNullFinalNonNull = 0;

    for (const talentId of bases) {
      for (const buff of BUFFS) {
        setActivePinia(createPinia());
        const player = usePlayerStore();
        const cultivation = useCultivationStore();
        if (talentId) player.reincarnation.talents = [talentId];
        cultivation.addBuff(buff.id, 10000);
        cells += 1;
        if (!cultivation.activeBuffs.some((activeBuff) => activeBuff.def.id === buff.id)) continue;
        active += 1;

        const permName = detectBuild(player.permanentMods)?.displayName ?? null;
        const finalName = detectBuild(player.finalStats.mods)?.displayName ?? null;
        const identityBuild = buildIdentity().roots.build ?? null;

        expect(identityBuild, `talent=${talentId ?? "none"} buff=${buff.id}`).toBe(permName);
        if (identityBuild === permName) sameIdentity += 1;
        else identityMismatch += 1;
        if (permName !== finalName) divergedPermFinal += 1;
        if (identityBuild !== finalName) oldMismatch += 1;
        if (permName !== null) permNonNull += 1;
        if (finalName !== null) finalNonNull += 1;
        if (permName === null && finalName !== null) permNullFinalNonNull += 1;
      }
    }

    expect(cells).toBe(1610);
    expect(active).toBe(1610);
    expect(sameIdentity).toBe(1610);
    expect(identityMismatch).toBe(0);
    expect(divergedPermFinal).toBe(138);
    expect(oldMismatch).toBe(138);
    expect(permNonNull).toBe(184);
    expect(finalNonNull).toBe(311);
    expect(permNullFinalNonNull).toBe(127);
  });
});

// =====================================================================================
// A17-6 · D6 FolioPageHeader backText
// =====================================================================================

describe("不变量 A17-6：D6 返回控件 backText 与落点同源", () => {
  it("17 背页 × 3 backLabel × 8 history 状态 = 408 格：仅非父册来路写「返回」，冷启动/来路即父册写 backLabel；aria 无「返回返回」", async () => {
    const header = readSource("src/components/common/FolioPageHeader.vue");
    expect(header).toContain("const backText = computed(() => {");
    expect(header).toContain(
      'if (!props.backTo || props.backLabel === "返回") return props.backLabel;',
    );
    expect(header).toContain(
      "const state = window.history.state as { back?: string | null } | null;",
    );
    expect(header).toContain("const back = state?.back ?? null;");
    expect(header).toContain("if (!back) return props.backLabel;");
    expect(header).toContain("const parentHref = router.resolve({ name: props.backTo }).href;");
    expect(header).toContain('const norm = (href: string): string => href.replace(/^#/, "");');
    expect(header).toContain('return norm(back) === norm(parentHref) ? props.backLabel : "返回";');
    expect(header).toContain(":aria-label=\"backText === '返回' ? '返回' : `返回${backText}`\"");
    expect(header).toContain("← {{ backText }}");
    expect(header).toContain('@click="goBack(router, { name: backTo })"');
    expect(header).toContain(
      '{ subtitle: "", backTo: "", backLabel: "返回", featured: false, compact: false }',
    );
    expect(header).not.toContain("← {{ backLabel }}");
    expect(header).not.toContain(':aria-label="backLabel ===');

    // 真 router（hash 模式）在最小浏览器桩下解析 17 个背页：与模板里
    // `router.resolve({ name: props.backTo }).href` 同一份解析
    const loc = {
      host: "",
      pathname: "/",
      search: "",
      hash: "",
      origin: "http://localhost",
      href: "http://localhost/",
    };
    const hist = {
      state: null as unknown,
      length: 1,
      pushState(): void {},
      replaceState(): void {},
      go(): void {},
      back(): void {},
      forward(): void {},
    };
    vi.stubGlobal("window", {
      location: loc,
      history: hist,
      addEventListener(): void {},
      removeEventListener(): void {},
    });
    vi.stubGlobal("location", loc);
    vi.stubGlobal("history", hist);
    const { router } = await import("@/router/index");
    expect(router.hasRoute("home")).toBe(true);
    expect(router.resolve({ name: "home" }).href).toBe("#/");
    expect(router.resolve({ name: "character" }).href).toBe("#/character");
    expect(router.resolve({ name: "legacy" }).href).toBe("#/legacy");

    const routePaths = new Map<string, string>();
    for (const entry of NAVIGATION_ENTRIES) {
      expect(router.hasRoute(entry.name), `真路由缺 ${entry.name}`).toBe(true);
      const href = router.resolve({ name: entry.name }).href;
      expect(href.startsWith("#/"), `${entry.name} href`).toBe(true);
      routePaths.set(entry.name, href.slice(1));
    }
    expect(routePaths.size).toBe(17);

    type HistoryState = { back?: string | null } | null;
    const candidateBacks = [
      router.resolve({ name: "home" }).href,
      router.resolve({ name: "character" }).href,
      router.resolve({ name: "celestial" }).href,
      router.resolve({ name: "build" }).href,
      router.resolve({ name: "titles" }).href,
      router.resolve({ name: "legacy" }).href,
      router.resolve({ name: "market" }).href,
    ];
    const backLabels = ["人物", "天界", "返回"];
    let cells = 0;
    let outputReturn = 0;
    let outputLabel = 0;
    let oldDiff = 0;
    let coldLabel = 0;
    let parentLabel = 0;
    let nonParentReturn = 0;
    let labelReturn = 0;
    let ariaViolations = 0;
    let backCalls = 0;
    let pushCalls = 0;
    let goBackCells = 0;

    for (const entry of NAVIGATION_ENTRIES) {
      const parentHref = router.resolve({ name: entry.name }).href;
      expect(parentHref).toBe(`#${routePaths.get(entry.name)}`);
      const otherBacks = candidateBacks.filter((href) => href !== parentHref).slice(0, 3);
      expect(otherBacks.length).toBe(3);
      const states: HistoryState[] = [
        null,
        {},
        { back: null },
        { back: "" },
        { back: parentHref },
        ...otherBacks.map((back) => ({ back })),
      ];
      expect(states.length).toBe(8);

      for (const backLabel of backLabels) {
        for (const state of states) {
          const back = state?.back ?? null;
          const expected =
            backLabel === "返回"
              ? backLabel
              : !back
                ? backLabel
                : back === parentHref
                  ? backLabel
                  : "返回";
          const aria = expected === "返回" ? "返回" : `返回${expected}`;
          cells += 1;
          if (expected === "返回") outputReturn += 1;
          else outputLabel += 1;
          if (aria === "返回返回") ariaViolations += 1;
          if (backLabel === "返回") {
            labelReturn += 1;
            expect(expected).toBe("返回");
          } else if (!back) {
            coldLabel += 1;
            expect(expected).toBe(backLabel);
          } else if (back === parentHref) {
            parentLabel += 1;
            expect(expected).toBe(backLabel);
          } else {
            nonParentReturn += 1;
            expect(expected).toBe("返回");
          }
          const old = backLabel;
          if (old !== expected) oldDiff += 1;

          // 落点同源：真 goBack 在同一个 state 上恰有一次出口，与文案同读 state?.back
          const fake = { back: vi.fn(), push: vi.fn() };
          vi.stubGlobal("window", { history: { state } });
          goBack(fake as unknown as Router, { name: entry.name });
          goBackCells += 1;
          if (back) {
            backCalls += 1;
            expect(fake.back, `${entry.name} ${backLabel} 有来路应 back()`).toHaveBeenCalledTimes(
              1,
            );
            expect(fake.push).not.toHaveBeenCalled();
          } else {
            pushCalls += 1;
            expect(
              fake.back,
              `${entry.name} ${backLabel} 无来路不应 back()`,
            ).not.toHaveBeenCalled();
            expect(fake.push).toHaveBeenCalledTimes(1);
            expect(fake.push).toHaveBeenCalledWith({ name: entry.name });
          }
          if (backLabel !== "返回") {
            expect(expected === "返回").toBe(!!back && back !== parentHref);
            expect(expected === "返回" ? aria : `返回${expected}`).toBe(
              !!back && back !== parentHref ? "返回" : `返回${backLabel}`,
            );
          }
        }
      }
    }

    expect(cells).toBe(408);
    expect(outputReturn).toBe(238);
    expect(outputLabel).toBe(170);
    expect(oldDiff).toBe(102);
    expect(labelReturn).toBe(136);
    expect(coldLabel).toBe(136);
    expect(parentLabel).toBe(34);
    expect(nonParentReturn).toBe(102);
    expect(ariaViolations).toBe(0);
    expect(goBackCells).toBe(408);
    expect(backCalls).toBe(204);
    expect(pushCalls).toBe(204);

    const goBackSrc = readSource("src/router/goBack.ts");
    expect(goBackSrc).toContain("if (state?.back) router.back();");
    expect(goBackSrc).toContain("else void router.push(fallback);");
  });
});

// =====================================================================================
// A17-7 · D7 道途数文案
// =====================================================================================

describe("不变量 A17-7：D7 道途数文案写「诸道」且与 DAO_PATHS 同源", () => {
  it("8 条道途：导航 dao 条与 goal path hint 无七道；真 Pinia 9 格目标、寻册两词与 548 生产源扫描佐证", () => {
    expect(DAO_PATHS.length).toBe(8);
    const chapter = CELESTIAL_CHAPTERS.find((item) => item.id === "dao")!;
    expect(chapter).toBeDefined();
    expect(chapter.description).toBe("诸道择一与本世道途");
    expect(chapter.keywords).toEqual(["道途", "诸道", "选道", "天道"]);
    expect(chapter.description).not.toContain("七道");
    expect(chapter.keywords.join(" ")).not.toContain("七道");

    const nav = readSource("src/ui/navigation.ts");
    expect(nav).toContain('description: "诸道择一与本世道途"');
    expect(nav).not.toContain("七道");
    const goalSrc = readSource("src/core/goal.ts");
    expect(goalSrc).toContain('hint: "诸道各有一得,也各有代价;落子后须待转世再选"');
    expect(goalSrc).not.toContain("七道");
    const home = readSource("src/views/HomeView.vue");
    expect(home).toContain("currentGoal.hint");

    expect(atlasSearchResults("诸道").map((row) => row.key)).toEqual(["celestial:dao"]);
    expect(atlasSearchResults("七道")).toEqual([]);

    setActivePinia(createPinia());
    const player = usePlayerStore();
    const adventure = useAdventureStore();
    adventure.unlocked = [];
    adventure.cleared = [];
    player.major = WORLD_BREAK_MAJOR + 3;
    player.sub = 9;
    const pathGoal = generateCurrentGoal(player, { daoPath: null, daoSource: 0 })!;
    expect(pathGoal.type).toBe("path");
    expect(pathGoal.text).toBe("立下此世的道途");
    expect(pathGoal.hint).toBe("诸道各有一得,也各有代价;落子后须待转世再选");
    expect(pathGoal.hint).not.toContain("七道");

    let goalCells = 1;
    for (const daoPath of DAO_PATHS) {
      setActivePinia(createPinia());
      const p = usePlayerStore();
      const adv = useAdventureStore();
      adv.unlocked = [];
      adv.cleared = [];
      p.major = WORLD_BREAK_MAJOR + 3;
      p.sub = 9;
      const goal = generateCurrentGoal(p, { daoPath: daoPath.id, daoSource: 0 })!;
      goalCells += 1;
      expect(goal.type, `有道途 ${daoPath.id} 且道源不足 → endgame`).toBe("endgame");
      expect(goal.hint ?? "").not.toContain("七道");
      expect(goal.text).not.toContain("七道");
    }
    expect(goalCells).toBe(9);

    const files = sourceFiles();
    expect(files.length).toBeGreaterThanOrEqual(500);
    let scanned = 0;
    const hits: string[] = [];
    for (const file of files) {
      scanned += 1;
      const code = codeWithoutComments(readFileSync(file, "utf8"));
      for (const line of code.split("\n")) {
        if (line.includes("七道")) hits.push(`${file.slice(ROOT.length + 1)}::${line.trim()}`);
      }
    }
    expect(scanned).toBe(files.length);
    expect(scanned).toBeGreaterThanOrEqual(500);
    expect(hits.length).toBe(1);
    expect(hits[0]).toContain("src/data/events.ts::");
    expect(hits[0]).toContain("第七道雷");
  });
});

// =====================================================================================
// A17-8 · B2 重置确认 lifeText
// =====================================================================================

describe("不变量 A17-8：B2 重置确认 lifeText = count+1", () => {
  it("2,002 格模型（started × count 0..1000）：未开局 null、已开局写「第 count+1 世」；旧式在 1,001 格不一致；codexMoment 1,001 格同写 count+1", () => {
    const settings = readSource("src/views/SettingsView.vue");
    expect(settings).toContain("const lives = player.reincarnation.count;");
    expect(settings).toContain("if (!game.started) return null;");
    expect(settings).toContain("lifeText: `第 ${lives + 1} 世`,");
    expect(settings).toContain("{{ saveSnapshot.lifeText }}");
    expect(settings).not.toContain('lifeText: lives > 0 ? `第 ${lives} 世` : "初世"');
    expect(settings).not.toContain('"初世"');

    const legacyView = readSource("src/views/LegacyView.vue");
    expect(legacyView).toContain(
      "const currentLife = computed(() => player.reincarnation.count + 1);",
    );

    const maxLifeCount = 1000; // src/stores/player.ts 的 MAX_REINCARNATION_COUNT 夹取上界
    let cells = 0;
    let oldDiff = 0;
    let nullSnapshots = 0;
    for (const started of [false, true]) {
      for (let count = 0; count <= maxLifeCount; count += 1) {
        cells += 1;
        const snapshot = !started ? null : { lifeText: `第 ${count + 1} 世` };
        if (!snapshot) {
          nullSnapshots += 1;
          continue;
        }
        expect(snapshot.lifeText).toBe(`第 ${count + 1} 世`);
        const old = count > 0 ? `第 ${count} 世` : "初世";
        if (old !== snapshot.lifeText) oldDiff += 1;
      }
    }
    expect(cells).toBe(2002);
    expect(nullSnapshots).toBe(1001);
    expect(oldDiff).toBe(1001);

    let momentCells = 0;
    for (let count = 0; count <= maxLifeCount; count += 1) {
      const moment = codexMomentOfPlayer({ reincarnation: { count }, age: 0 });
      expect(moment.life).toBe(count + 1);
      expect(moment.age).toBe(0);
      expect(codexMomentText(moment)).toBe(`第 ${count + 1} 世 · 0 岁`);
      momentCells += 1;
    }
    expect(momentCells).toBe(1001);
  });
});
