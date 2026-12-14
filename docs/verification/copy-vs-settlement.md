# 文案 vs 结算一致性审计（正文数值 / 机制承诺）

本轮只读审计：把 `data/` 与界面派生的数值文案逐条对到结算代码或常量，先给
`file:line` 与实测读数，再分「真缺陷 / 已登记边界 / 本轮新边界 / 误报」。
**未改产品源码**；本文件是本轮唯一的仓库改动。HEAD `31220cc1`。

## 结论摘要

| 判定 | 数量 | 条目 |
| --- | ---: | --- |
| 真缺陷（新发现，待授权修） | 1 | 秘境「本境之则」的派生串丢掉 `enemyExtraMods` / `shieldCapRatio`（9/18 处秘境受影响，万妖谷整行为空） |
| 已登记边界（复核确认） | 2 | 赤炎天/无生天漏写敌方会心 +10%（`property-tests.md` 边界 6）；`upgrades` 的「强化 / 淬炼」两种口径（边界 8 / B20） |
| 本轮新登记边界 | 3 | 契的 `DEFAULT_MAX_ROUNDS=40` 与真默认 50 分叉；成就「超过一万/一百万」与 `>=` 差一档；终末试炼「场场界主强度」措辞夸大 |
| 误报排除 | 4 类 | 事件 cond↔effects 成对、丹药/增益 desc 风味化、成就/任务数字即条件数、八门与十处试炼的静态数 |

## 一、真缺陷：秘境「本境之则」漏掉生效规则

**入口。** `SecretRealmCard.vue:63-65` 显示「本境之则」，
`SecretRealmCard.vue:331` 调 `gateRuleSummary(def.rules)`。
该函数（`src/core/gateRuleText.ts:28-43`）只派生
`playerAtkMult / enemyAtkMult / enemyHpMult / healMult / playerStartHpPct / maxRounds /
playerExtraMods / perRounds` 八项；**`enemyExtraMods` 与 `shieldCapRatio` 两项一个字都不派生**。

而函数自己的文件头（`gateRuleText.ts:5-6`）承诺的是：

> 此处把 rules 的每个生效字段派生为一行文案，与结算同源、不手写 ——
> 规则加字段，只要不是空值这里就自动多出一行。

**结算侧。** 这两项真的生效：`core/combat.ts:187` 把 `enemyExtraMods` 并进敌人词条；
`core/combat.ts:192` 读 `shieldCapRatio`；`core/secretRealm.ts:200-217` 把本境
`def.rules` 与随机规则、层级递进一起 `mergeRules` 后交给 `resolveCombat`。
唯一被丢掉的，就是显示。

**披露时点。** 这条派生串只在**入秘境之后**出现（`state` 存在时才渲染，
`SecretRealmCard.vue:56-65`）；未入时名录只给名字、代价与 `desc`
（`SecretRealmCard.vue:170-215`）。故被丢掉的字段在**任何时点**都读不到 ——
不是「晚一点才说」。

**实测（18 处秘境，9 处命中）：**

```text
sr_fengyin  本境之则「额外 闪避 +15%」                   丢 enemyExtraMods.dodgeRate=0.2
sr_tiebi    本境之则「敌方攻势 +25% · 额外 伤害减免 +12%」  丢 shieldCapRatio=0.5
sr_chiyan   本境之则「敌方攻势 +20%」                     丢 shieldCapRatio=0.7
sr_yunxing  本境之则「治疗 -75% · 回合上限 26」           丢 enemyExtraMods.lowHpDamage=0.4
sr_wanyao   本境之则「」（整行 v-if 不渲染）               丢 enemyExtraMods.comboRate=0.2、attackPct=0.1
sr_leize    本境之则「…额外 先手判定 +30% · 连击 +10%」     丢 enemyExtraMods.speed=0.25
sr_minghe   本境之则「治疗 -50%」                         丢 enemyExtraMods.lifesteal=0.2
sr_zhuxian  本境之则「敌方攻势 +10% · 敌方气血 +25%」       丢 shieldCapRatio=0.8
sr_wuxiang  本境之则「敌方攻势 +15% · 治疗 -30%」           丢 shieldCapRatio=0
```

**为什么这是缺陷而不是摘要写法。** 三处独立证据：

- 同文件头写「每个生效字段…自动多出一行」，实测不符；`gateRuleText.spec.ts:31`
  的用例标题也写「每个生效字段都要落到文案，不许漏藏数值」，但断言只逐项查了
  `playerAtkMult / enemyAtkMult / enemyHpMult / healMult / playerStartHpPct / maxRounds`，
  这两个字段不在覆盖里 —— 判据守的是它自己的子集，不是标题那句承诺。
- 秘境卡片的注释（`SecretRealmCard.vue:330`）写明这行存在的理由：
  「本境自带规则：并入预览胜算/战利却一字未露，用 gateRuleSummary 摊开」。
  万妖谷连整行都不渲染，与注释目的相反。
- 玩家读不到的那两条不是无关数值：陨星荒原 `enemyExtraMods.lowHpDamage=0.4`
  在**敌方气血低于 30%** 时把它的伤害 ×1.4（`core/combat.ts:381-384`）。
  同一玩家快照、同一敌人、同一随机种子，只差这一项，玩家受伤
  **699.70 → 786.78（+12.4%）**。界面那一行同期只写「治疗 -75% · 回合上限 26」。

**建议修法（未动产品，等 Lead 授权）：**

1. `gateRuleSummary` 补两行：`shieldCapRatio` 派生成「护盾上限 N%」；
   `enemyExtraMods` 走 `modsText` 派生成「敌方 闪避 +20%」之类。
   `modsText` 已有全部 `STAT_NAMES` 词条名，不需要新文案表。
2. 补判据：`gateRuleText.spec` 的「每个生效字段」改为从 `CombatRules` 的键推导，
   而不是逐项手写；或新增 `secretRealmRuleParity` 属性，按
   「每处秘境 × 每个生效键」双向对账（形状同 `celestialRuleParity`）。
3. 修显示前先处理 `sr_tiebi` 的 `shieldCapRatio: 0.5`
   （`data/secretRealms.ts:122-125`）：它与 `SHIELD_CAP_RATIO` 兜底同为 0.5，
   实际不改战局（同 `断源契` 的老坑）。若直接补显示，会把一条空规则印成承诺。
   要么删掉该字段，要么换成别的有效规则。

## 二、已登记边界复核

### 2.1 赤炎天 / 无生天：敌方会心 +10% 未写进 `ruleText`

- 承诺侧：`data/endgame.ts:282`（赤炎天三条）、`data/endgame.ts:631`（无生天三条），
  都没有「会心」二字。
- 真值侧：`endgame.ts:283` 与 `632-637` 的 `rules.enemyExtraMods.critRate = 0.1`，
  由 `combat.ts:187` 并入敌人词条、会心判定真在跑。
- 界面：`ExpeditionPanel.vue:213-214` 原样印 `world.ruleText`。
- **判定：已登记边界，不是新缺陷。** `docs/verification/property-tests.md:2756-2761`
  的边界 6 已逐字记下这两处，并说明「补文案会改终局界面规则描述，属产品决定」。
  本轮只补一条可跑复核（见第五节 R2），不重复计数。

### 2.2 `upgrades`：强化 / 淬炼 / 「每日炼制」

- 计数侧：`core/forge.ts:128`（单次强化）与 `core/reforge.ts:203`（成功重铸）
  都 `track("upgrades")`。
- 文案侧：`data/achievements.ts:127-128`「累计强化 30/100 次」、
  `data/quests.ts:90`「累计强化装备 20 次」、`data/quests.ts:324`
  「今日强化装备 3 次」；而 `data/counterText.ts:35` 管同一枚计数叫「淬炼装备」，
  日课名字又写成「每日炼制」（表里已有「每日炼丹」）。
- 实测：只重铸一次，`upgrades` 0→1，成就 `a_up30` 进度变 `1 / 30`。
- **判定：已登记边界。** `property-tests.md:2111`（B20）与 `2766-2772` 已记；
  `reforgeSealFuzz.spec.ts:330-360` 还钉住了现状接线。本轮只复核，不再重复登记。
  「每日炼制」这个**名字**未在 B20 里点名，可并入同一条产品决定一起收口。

## 三、本轮新登记的边界（低风险，未改产品）

### 3.1 契的纯逆境守卫用了一个与真默认分叉的旧常数

- `data/lifeTrials.ts:335` 定义 `DEFAULT_MAX_ROUNDS = 40`，`:353` 用它判
  `maxRounds` 是否「减难」。
- 战斗真默认是 `data/constants.ts:293` 的 `MAX_COMBAT_ROUNDS = 50`
  （`core/combat.ts:190` 的兜底读它）。
- 实测：`adverseViolations({ maxRounds: 45 })` 返回
  `["maxRounds=45 高于 40,这是在减难"]` —— 但 45 比真默认 50 更严，是一条合法逆境。
- 影响：目前没有 41~50 的契数据，所以只是潜伏的校验错误（会把未来合法的契拒签）。
  建议常量改引 `MAX_COMBAT_ROUNDS`（或直接删掉本地常数）。

### 3.2 成就「超过一万载 / 超过一百万」与 `>=` 差一档

- `data/achievements.ts:175-181`：`a_lifespan` 写「寿元上限超过一万载」，
  `a_rich` 写「持有灵石超过一百万」。
- 判定侧：`core/progress.ts:297` 用 `lifespanMax >= 10000`，
  `:298` 用 `gte(spiritStone, { m: 1, e: 6 })`，都是**含等于**。
- 恰好落在 10000 / 1000000 时，文案说「还没超过」，系统已经发奖。
  对玩家有利、无资源套利；属措辞边界。建议文案改「满一万载 / 满一百万」
  或判定改 `>`。
- 同类但已正确的：`a_lifespan` 的阈值在 `progress.ts:297`、`a_rich` 在 `:298`；
  `dataTextAudit.spec.ts:1507+` 只核「数字相等」，不核比较方向，故一直绿。

### 3.3 终末试炼「场场界主强度」是措辞夸大

- `data/endgame.ts:1064-1065` 的 desc「场场都是界主」与 ruleText「连战 8 场，场场界主强度」。
- 真值：`core/endgameService.ts:315-322`（及 `trialForecast.ts:79-86`）对**所有**试炼
  都用 `TRIAL_FOES`（`endgame.ts:1080-1084`：atkR 0.50/0.54、hpR 0.90/0.85）
  乘 `escalation=1.08^i`。末几场确实接近界主，但首场只有界主攻击的约六成。
- 判定：无数字承诺、不构成「改常数就撒谎」，登记为措辞边界；若追求精确，
  写「逐场增强，后几场如界主亲临」即可。

## 四、误报排除（查过，不是缺陷）

### 4.1 事件选项 `cond` 与 `effects` 成对

- 全量 197 条事件（178 普通 + 19 机缘）扫描：10 处 `cond` 中，
  7 处灵石门槛**每处都有对应负灵石 effect 且门槛 ≥ 最大花费**；
  3 处境界门槛全部落在事件自己的境界带内（gap=0）。其中「凝本源为一丹」
  门槛 300、扣款 300 恰好相等，是最紧的一处。
- 有门槛处：付不起时 `choiceUnavailableReason`（`core/eventEngine.ts:256-280`）
  给出「尚差 N 石 / 尚差 N 境」，不是只置灰；`EventDialog.vue:136-140`
  把短差与 hint 一起渲染。自动结算的超时规则也有可选项兜底
  （实测 0 条事件在境 0、零灵石下全灰）。
- 判据已有：`fuzz/eventChoiceFuzz.spec.ts` 的「门槛 ↔ 扣款同源」。
- 结论：**误报**。不存在「有门槛没代价」或「hint 不可达」的现状。

### 4.2 丹药 / 增益的 `desc` 不写数值

`data/pills.ts` 与 `data/buffs.ts` 的 desc 已统一为风味，数值行由
`pillFuncText`（`ui/itemText.ts:155`）/ `modsText` 从 `instant`、`buffId`、`mods` 现算；
`dataTextAudit.spec.ts:1405+`「说明只说风味」机械守着。抽读了两味
（聚气散 `expFixed`、凝神丹「只在小进阶生效」）：与 `breakthrough.ts:246`
的真值一致（大关 `needTribulation` 分支不读 `breakthroughRate`）。
结论：**误报**。

### 4.3 成就 / 任务的数字就是条件数

`dataTextAudit.spec.ts:1507+` 已把阿拉伯与中文数字都解析并逐个对
`cond.value` / `target`；本轮审计检查全绿。抽查 `a_boss`（十二 ↔ 12）、
`q_kill10`（10 ↔ 10）一致。结论：**误报**。

### 4.4 八门与十处试炼的静态数字

- 八门（`data/qimen.ts:54,80,116,128`）：desc 的「每三回合」↔
  `perRounds.interval=3`、「八五成」↔ `playerStartHpPct=0.85`、
  「十五回合」↔ `maxRounds=15`；且 `gateRuleSummary` 同值派生。
- 十处试炼 `ruleText`：场数 / 回合上限 / 场间恢复三处逐条对 `fights`、
  `rules.maxRounds`、`healBetweenPct`，**10/10 一致**；「回合数耗尽即判负」
  （`endgame.ts:1051`）与 `combat.ts:748-750` 的「回合耗尽 → `win=false`」一致。
- 结论：**误报**（3.3 的措辞除外）。

### 4.5 顺带核过的两处

- 日课「今日破境成功 2 次」：`breakthrough.ts:408` 的 `track("breakthroughs")`
  只在 `success` 分支，与「成功」二字一致。
- 奖励文案：`HomeView` / `CollectionView` 等读 `rewardText` / `rewardTextAtTier`，
  与 `grantReward` 同一套 `stoneByTier` 换算；没有第二份手写数字。

## 五、可跑的最小复现

下面的片段来自本轮临时 spec（跑完已删，不入库）；命令：

```bash
cd /workspace/xian
cat > src/core/tmpCopyAudit.spec.ts <<'EOF'
# 粘贴下面各段
EOF
node_modules/.bin/vitest run src/core/tmpCopyAudit.spec.ts
```

### R1（真缺陷）：本境之则丢字段 + 敌低血加伤真的在结算里

```ts
import { createPinia, setActivePinia } from "pinia";
import { SECRET_REALMS } from "@/data/secretRealms";
import { gateRuleSummary } from "@/core/gateRuleText";
import { secretFightRules } from "@/core/secretRealm";
import { resolveCombat } from "@/core/combat";
import { mulberry32, RandomService } from "@/utils/random";
import { gn, toNum } from "@/utils/gnum";
setActivePinia(createPinia()); // secretFightRules 会读 store

// ① 派生串与 rules 不同源
const wanyao = SECRET_REALMS.find((r) => r.id === "sr_wanyao")!;
expect(gateRuleSummary(wanyao.rules)).toBe(""); // 而 rules 有 comboRate 0.2 / attackPct 0.1
const wuxiang = SECRET_REALMS.find((r) => r.id === "sr_wuxiang")!;
expect(gateRuleSummary(wuxiang.rules)).not.toContain("护盾"); // 而 rules.shieldCapRatio = 0

// ② 同一份 rules 原样进入结算
const rules = secretFightRules({ realmId: "sr_yunxing", enteredAt: 0, layer: 1, wins: 0,
  losses: 0, spoils: [], rules: [], carriedHpPct: 1, finished: false });
expect(rules.enemyExtraMods?.lowHpDamage).toBe(0.4);

// ③ 这一项在战斗里的分量：+12.4% 受伤（同构造、同种子）
const snap = (name: string, isPlayer: boolean, attack: number, maxHp: number, speed: number) =>
  ({ name, icon: "x", isPlayer, attack: gn(attack), defense: gn(0), maxHp: gn(maxHp),
     speed, mods: {}, skills: [] });
const p = snap("玩家", true, 60, 100000, 1), e = snap("敌人", false, 100, 400, 2);
const yx = SECRET_REALMS.find((r) => r.id === "sr_yunxing")!;
const a = resolveCombat(p, e, new RandomService(mulberry32(7)),
  { ...yx.rules, enemyExtraMods: {} });
const b = resolveCombat(p, e, new RandomService(mulberry32(7)), { ...yx.rules });
expect(toNum(b.stats.player.taken) / toNum(a.stats.player.taken)).toBeGreaterThan(1.1);
```

实测读数：`699.70 → 786.78`；9 处秘境命中，明细见第一节表。

### R2（已登记边界复核）：赤炎天 / 无生天漏写会心

```ts
import { CELESTIAL_WORLDS } from "@/data/endgame";
for (const id of ["chiyan", "wusheng"]) {
  const w = CELESTIAL_WORLDS.find((x) => x.id === id)!;
  expect(w.rules.enemyExtraMods?.critRate).toBe(0.1);
  expect(w.ruleText.join(" ")).not.toContain("会心"); // 现状：不写；登记在 property-tests 边界 6
}
```

### R3（已登记边界复核）：只重铸也推进「强化」成就

```ts
setActivePinia(createPinia()); resetPinia();
useInventoryStore().items = [{ uid: "edge", templateId: "w_zhuqing", quality: "excellent",
  tier: 3, level: 0, affixes: [{ id: "atk1", roll: 0.5 }, { id: "def1", roll: 0.5 }],
  reforgeCount: 0 }];
const res = useResourcesStore(); res.spiritStone = gn(1e12); res.dust = 1e9;
const q = useQuestsStore();
expect(reforgeEquipment("edge", true)).toBe(true);
expect(q.counter("upgrades")).toBe(1);
// achievementProgressRows(...).find(r => r.def.id === "a_up30").label === "1 / 30"
// 而 a_up30.desc === "累计强化 30 次"
```

### R4（本轮新边界）：契的旧默认回合数

```ts
import { adverseViolations } from "@/data/lifeTrials";
import { MAX_COMBAT_ROUNDS } from "@/data/constants";
expect(MAX_COMBAT_ROUNDS).toBe(50);
expect(adverseViolations({ maxRounds: 45 })).toEqual(["maxRounds=45 高于 40,这是在减难"]);
```

### R5（误报排除）：事件 cond/effects 全量扫描

```ts
import { EVENTS, FORTUNE_EVENTS } from "@/data/events";
for (const def of [...EVENTS, ...FORTUNE_EVENTS]) for (const [i, c] of def.choices.entries()) {
  if (c.cond?.type === "stone") {
    const costs = c.outcomes.flatMap((o) => o.effects
      .filter((e) => e.type === "stone" && e.tierAmount < 0).map((e) => -e.tierAmount));
    expect(costs.length, `${def.id}#${i} 有门槛无扣款`).toBeGreaterThan(0);
    expect(c.cond.tierAmount).toBeGreaterThanOrEqual(Math.max(...costs));
  }
}
```

实测：197 条事件、坏项 0；境 0 + 零灵石下全灰事件 0。

## 六、运行结果

```text
临时审计 spec（11 条）              11 passed
相关既有 spec（13 个文件）          176 passed（gateRuleText / secretRealm /
                                   secretLayerStateFuzz / celestialRuleText /
                                   celestialRuleTruth / celestialRuleParity /
                                   daoPathCoverage / daoPerRoundsText /
                                   trialForecast / dataTextAudit /
                                   eventChoiceFuzz / reforgeSealFuzz / counterText）
工作区 bun run type-check           红：只有 2 条错误，均在并行任务的未跟踪
                                   src/core/fuzz/_scratchLoot.spec.ts（TS6192/TS2345），
                                   与本审计范围无关
干净 HEAD 归档 type-check            0 错误（tsconfig.app.json 与 tsconfig.node.json 各一次）
```

干净树的核法（不触碰并行任务的未跟踪文件，也不写共享 `node_modules` 的增量缓存）：

```bash
git archive HEAD | tar -x -C /tmp/xian-clean-audit
ln -s /workspace/xian/node_modules /tmp/xian-clean-audit/node_modules
cd /tmp/xian-clean-audit
node_modules/.bin/vue-tsc --noEmit -p tsconfig.app.json     # exit 0
node_modules/.bin/vue-tsc --noEmit -p tsconfig.node.json    # exit 0
```

## 七、范围证据

- 产品源码零改动：本文件之外没有新增/修改 `src/`、`packages/`、`scripts/`；
  临时 spec 与探针脚本已删，干净树 type-check 即证。
- 未提交 git；未跑全量 `vp test`（按任务要求只跑相关 spec）。
- 未处理的已知项：`property-tests.md` 边界 6 与 B20 都属产品决定，本轮只复核。
- 需 Lead 授权后才能动的：第一节的 `gateRuleSummary` 两行派生 + `sr_tiebi` 的
  `shieldCapRatio: 0.5`（先定这条空规则怎么收口，再补显示）。

---

# 第二轮：UI 数字 / 文案 vs store / 结算（HEAD `3abb9565`）

第一轮之后又落了 14 个提交（F61/F62/F69/F70 与修形总函数）。本轮只读审计
各 View 的 computed 数字、按钮禁用 / 差额 / 进度条与结算是否同源；找到
**2 条玩家可见的真缺陷**（已按 Lead 授权修）与 **1 条边界**（只登记，不改产品）。
第一轮登记的秘境「本境之则」漏字段已在本轮前修好，复核闭合。

工作区里并行任务另有未提交的 store / 文档改动与未跟踪 spec；本报告只动
`MarketView.vue` / `InventoryView.vue` / `core/marketService.ts` /
`ui/inventoryDesk.ts` 与两份新判据。未提交 git。

## 八、结论摘要（第二轮）

| 判定 | 数量 | 条目 |
| --- | ---: | --- |
| 真缺陷（已修） | 2 | 坊市售灵草的置灰条件只认当前品阶，与文案 / 跨档结算分叉；行囊空清单仍拼出「现看 1–0」 |
| 边界（只登记） | 1 | 弃器契 / 断粮契的「祭炼随身 / 服 用」按钮不置灰、无先手文案，只有点击后的 toast |
| 误报排除 | 4 | `marketOverview` 的「可交」总账与逐单判定；上一轮 `gateRuleSummary` 已闭合；F61/F62/F69/F70 是修形编号不是文案；README 当前 spec 计数与 F69/F70 属性全绿 |

## 九、真缺陷 1（已修）：坊市售灵草的置灰条件与结算不同源

**旧写法。**

```text
MarketView.vue:1183   :disabled="!resources.hasSmall('herb', MARKET_MAT_COUNT)"
MarketView.vue:392    herbSellShort = max(0, MARKET_MAT_COUNT - resources.herb)
stores/market.ts:290  sellMaterial → spendHerbsAll(MARKET_MAT_COUNT)
stores/resources.ts   hasSmall('herb') 只认 herbGradeOfMajor(major) 这一档
```

灵草是五档存的，`resources.herb` 是 Σ 五档；`hasSmall('herb')` 只看**当前境界
那一档**。升级后旧品阶草留在账上，就出现：

```text
现实读数    当前境界灵品，账上 12 株凡品
按钮        disabled（hasSmall('herb') = false）
按钮文案    「售灵草×12」（herbSellShort = 0，不显示「尚差」）
真结算      sellMaterial → spendHerbsAll(12) = true，扣 12 株、发灵石
```

这不是「门槛太严」而是**三处不同源**：文案与结算都按汇总，只有置灰按当前档。
它正是第一轮 `marketHerbs.spec` 修过的「库存有却卖不了」在 UI 侧的残留 ——
当时只修了门店层。

**修法。**

- `core/marketService.ts:188` 新增 `materialSellShortfall(held, batch)`：
  够则 0，不够按真实缺口；`held` 由调用方传汇总数。
- `MarketView.vue:399-400` 的 `herbSellShort / oreSellShort` 改读它；
  两个按钮的 `:disabled` 改为 `herbSellShort > 0` / `oreSellShort > 0`
  （`MarketView.vue:1190` / `:1205`）。三处只剩一份口径。
- 灵草传 `resources.herb`（Σ 五档），与 `spendHerbsAll` 同口径；玄铁传
  `resources.ore`，与 `hasSmall('ore')` 同口径。

**回归（先红后绿）。** 新判据 `src/ui/marketHerbSellGate.spec.ts` 两条：

```text
① 跨品阶 12 株凡品：当前档 0，按钮门读汇总缺口（=0）而不是当前档；
   sellMaterial 成交、扣完 12 株、灵石按 materialSellPrice 入账。
② 缺口函数：12/12→0、13/12→0、5/12→7、NaN/负数→12。
```

**旧实现故障注入。** 把 `:disabled` 临时改回
`:disabled="!resources.hasSmall('herb', MARKET_MAT_COUNT)"` →
`marketHerbSellGate.spec` 红在「售灵草的置灰条件必须读与文案同源的缺口」；
改回后绿（读数见第十四节）。

## 十、真缺陷 2（已修）：行囊空清单拼出「现看 1–0」

`InventoryView.vue:298` 的读数没有空态守卫：

```text
itemListHint = `${total} 件 · 现看 ${start + 1}–${shown}`
空背包       total=0 / start=0 / shown=0 → 「0 件 · 现看 1–0」
```

空态下面紧接着又写「行囊空空」；读数里却是「下界 1、上界 0」。这不是
「区间算错了」而是**空清单不该有区间**。`listWindow` 对空数组本来就返回
`start = shown = 0`（`core/listRender.ts:27-39`），旧拼接没有区分 0 件。

**修法。**

- `ui/inventoryDesk.ts:38` 抽出 `inventoryListHint`：`total <= 0` 只报
  「0 件」/「0 件本次新得」；`shown <= 0` 只报件数；非空才拼
  `现看 start+1–shown`。新得提示沿用原口径。
- `InventoryView.vue:931-939` 改为调这一份，不再自己拼 range。

**回归（先红后绿）。** `src/ui/inventoryEmptyReadout.spec.ts` 四条：空清单
旧公式确实给「现看 1–0」；新函数空态只报件数；非空仍报真实区间与新得提示；
视图确实接上单源函数。旧实现故障注入（把 view 改回旧拼接）→ 视图断言红；
恢复后绿。

## 十一、边界（只登记）：弃器契 / 断粮契的按钮不置灰

两处「不可行」只拦行为，不在按下前置灰，也没有把原因放在按钮旁：

```text
ArtifactPanel.vue:220   「祭炼随身」按钮无 :disabled
ArtifactPanel.vue:540   toggleArtifact 里 lifeTrialBansItem("artifact") → toast 后 return
ArtifactPanel.vue:357   artifactVowWarn 读的是 activeVowTaboo()（命题禁忌），不是逆旅契
InventoryView.vue:617  「服 用」只在 buffOverflowOf==='full' 时 disabled
pillService.ts:85      usePill 里 lifeTrialBansItem("pill") → toast「本世契下不得服丹」
```

两个机制容易混：`lifeTrialBansItem()` 是逆旅契的「本世不得用」，`noteTaboo()`
是命题立誓的「破题」。面板把它俩的警告来源读成了后者，于是签弃器契后按钮
亮着、点击才弹；断粮契同理。按 AGENTS「不可行要置灰」是缺口，但无资源损失、
点击有明确原因，且 `trialItemBind.spec` 当前只守「行为真的拦住」。故按边界
登记，不改产品，等 Lead 决定是否补置灰与先手文案。

可跑复现（真 Pinia）：

```ts
setActivePinia(createPinia());
usePlayerStore().setLifeTrial({ trialId: "tr_qiqi", at: Date.now(), paid: 30 });
expect(lifeTrialBansItem("artifact")).toBe(true);
expect(activeVowTaboo()).toBeNull(); // 面板唯一警告的来源为空
```

另有一条非玩家可见的注释漂移，顺带记录、不改：

```text
TitlesView.vue:802  「同一张卡的上方已经有「0/42」」—— PETS.length 现为 44
core/qualityPeak.ts 文件头仍写「四类(装备/法宝/灵兽/功法)一起算」，
                     而 ui/qualityPeakStores.ts 只读装备（成就原文就是「装备」）
```

## 十二、误报排除（查过，不是缺陷）

### 12.1 悬赏「可交」总账与逐单判定同源

`marketOverview.claimableBounties` 逐单调用 `bountyStatus()`；`MarketView`
的「一键领取」只收非贡器单，`autoClaimableBounties` 也排除 `kind === "equip"`。
实测（真 store）：把存量补到全够后，总账可交数 = 逐单 `ready` 数；可一键交数
= 其中非贡器数。页签亮着 / 点进去缺货的两本账没有出现。

### 12.2 上一轮 `gateRuleSummary` 漏字段已闭合

`core/gateRuleText.ts` 现在派生 `enemyExtraMods` 与 `shieldCapRatio`；
`sr_wanyao` 不再整行为空、`sr_chiyan` 报「护盾上限 70%」、`sr_tiebi` 的默认
0.5 不印成承诺（`gateRuleText.spec` 4 条全绿）。第一轮该条从「待授权」
转为已闭合。

### 12.3 F61/F62/F69/F70 不是 UI 文案，是整档修形编号

四项分别落在 `stores/cultivation.ts`（辅修席门类）、`core/economySim.ts`
（审计模型品质序）、`stores/market.ts`（价格 / 件数定义域）、
`stores/dongfu.ts`（灵脉白名单）。它们的提交没有改任何 View；`README` 里
那几行是 spec 计数，不是界面数字。逐项复核：

```text
审计起点（HEAD 3abb9565）README 1079 / 999 / 80
                                      tracked spec 999(src) + 80(engine) = 1079
本轮新增 2 个判据后                      README / development 已同步为 1081 / 1001 / 80
F61  gongfaSeatCategoryResidual.spec      通过
F62  artifactAuditQualityRankResidual.spec 通过
F69/F70 saveEnvelopeNumericFuzz.spec      7 条通过（含 4 种子 × 300 组属性）
     formal/sanitizeTotalLaws.spec        10 条通过
```

### 12.4 B16/B17 是既有登记，不是本轮新发现

`bountyFuzz.spec` 已登记：一键交跨版竞态（第一单 `expired`、第二单在新板成交）
与坏单 pill 位 `kindId` 不校验。本轮复跑仍绿，说明是**已知边界**，不重复计数。

## 十三、可执行最小复现（已入库判据）

```bash
cd /workspace/xian
node_modules/.bin/vitest run \
  src/ui/marketHerbSellGate.spec.ts \
  src/ui/inventoryEmptyReadout.spec.ts
# 6 tests passed
```

- `src/ui/marketHerbSellGate.spec.ts`：真 Pinia + 视图源断言；
  跨品阶 12 株凡品 → 门 = 0、卖得掉、扣对、灵石按同价入账。
- `src/ui/inventoryEmptyReadout.spec.ts`：真 Pinia + `inventoryWindow` 纯函数；
  空清单不再出现 `现看 1–0`，非空区间与新得提示不变。
- 边界复现：见第十一节 Pinia 片段（`lifeTrialBansItem` 真、`activeVowTaboo` 空）。
- 误报复现：`marketOverview` 总账 vs `bountyStatus.ready` 的纯函数对账；
  `gateRuleText.spec` 的 `enemyExtraMods` / `shieldCapRatio` 断言。

## 十四、运行结果

```text
新增判据                                     6 passed
新增 + 受影响 spec（9 文件）                 315 passed
  marketHerbSellGate / inventoryEmptyReadout / marketDesk /
  marketHerbs / bountyFuzz / marketLedgerFuzz /
  marketLifecycleLaws / uiLayering / testReportBalance
上一批相关 spec（16 文件）                   130 passed
saveEnvelopeNumericFuzz + sanitizeTotalLaws   17 passed
F61/F62 residual（2 文件）                   2 passed
死导出 / 导出可达（2 文件）                   12 passed
隔离副本 type-check（app / node）            exit 0 / exit 0
隔离副本 vp check（本轮 7 文件，fmt+lint+type） exit 0
隔离副本 docs-check（1081 / 1001 / 80）       exit 0
```

先红后绿 / 故障注入的逐步读数：

```text
R1 RED       marketHerbSellGate.spec     2 failed（旧 disabled 行 + 缺口函数不存在）
R1 GREEN                                  2 passed
R1 故障注入  把 disabled 改回旧行         1 failed（置灰门断言红）
R2 RED       inventoryEmptyReadout.spec  3 failed（旧 view 仍拼 1–0）
R2 GREEN                                  4 passed
R2 故障注入  把 itemListHint 改回旧拼接   1 failed（视图接线断言红）
```

type-check 与 docs-check 用干净归档隔离并行任务的未提交改动：

```bash
git archive HEAD | tar -x -C /tmp/xian-fix-audit2
# 再把本轮 4 个改动文件、2 个新判据、README / development / 本报告覆盖进去
vue-tsc --noEmit -p tsconfig.app.json       # exit 0
vue-tsc --noEmit -p tsconfig.node.json      # exit 0
vp check <本轮 6 个源码/判据文件 + scripts/test-report.mjs>  # exit 0(scoped)
bun scripts/docs-check.mjs                   # exit 0（1081 / 1001）
```

当前工作区另有并行任务的未跟踪 spec，故在共享工作区直接跑 `docs-check`
会把它们一起数进去（读数高于 1081）；上表的 1081 是「HEAD + 本轮 2 个判据」的
干净归档读数。全仓 `vp check` 在当前全局 vp 版本下另有 11~13 个**既有**文件的
格式漂移与 1 条 `resourceSources.spec.ts` 的既有 lint error（干净 HEAD 同样红），
不是本轮引入；本轮只对改动文件跑 scoped `vp check --fix`，未批量重排他人文件。

## 十五、范围证据

- 产品源码改动只有本轮授权的两处：`MarketView.vue`（售料门 / 短差）、
  `InventoryView.vue`（读数）、`core/marketService.ts`（缺口函数）、
  `ui/inventoryDesk.ts`（读数函数）；没有碰并行任务的 4 个 store 文件。
- 未提交 git；未跑全量 `vp test`（按任务要求只跑相关工作集）。
- 弃器契 / 断粮契按钮**未改产品**；`copy-vs-settlement.md` 追加本段。
- 仍待产品决定：是否补「逆旅契禁用物品」的置灰与先手文案；是否修
  `TitlesView.vue:802` 的 `0/42` 注释与 `qualityPeak.ts` 的四类注释漂移
  （两者都不影响玩家可见数字）。

---

# 第三轮：UI 数字 / 文案 vs store / 结算（HEAD `89b6452e`）

第三轮仍按「界面读数 → 结算真值」逐页对账，重点是装备 / 法宝 / 灵兽 / 洞府 /
坊市 / 悬赏 / 弟子七处，以及 F77–F79、F69/F70 修过之后的界面文案。查出的
**2 条玩家可见缺陷已按 Lead 授权修掉**（先 RED → GREEN，再做旧实现注入），
4 条边界只登记，6 类疑似项复核为误报。

工作区里并行任务另有未提交的 `engineWorld/equipBest/...` 改动；本轮没有碰它们，
spec 与 type-check 都在 `git archive HEAD` + 本轮 7 个文件的隔离副本里跑
（第二十三节）。未提交 git。

## 十六、结论摘要（第三轮）

| 判定 | 数量 | 条目 |
| --- | ---: | --- |
| 真缺陷（已修） | 2 | 坊市材料格把「一摞」印成常数 12，而结算按 `slot.count` 入账；装备强化 / 重铸与法宝炼化把**并不缺**的一方印成「尚差 … 0」 |
| 边界（只登记） | 4 | F78 满积余硬置灰与「每日服药」；混沌共鸣数值披露不对称；「一键领取」在换榜瞬间静默；回气丹 partial 沿用 buff 的「续时」措辞 |
| 误报排除 | 6 类 | 灵草跨品阶交悬赏、`marketOverview` 总账、F70 灵脉白名单、F76 贡器 target、F77 文案↔hook、F78 批量=逐枚 |
| 复核已修 | 5 | F69 / F70 / F76 / F77 / F78（F79 只跑战斗回归，无界面读数） |

## 十七、审计表

下表每行都是「界面上的那个数 / 那句话」对「真正结算的那一处」。`判定` 列里
标「已修」的是本轮授权改动；标「边界」的只登记，未动产品。

| # | 页面 · 读数 | 界面出处 | 结算 / 真值 | 判定 |
| ---: | --- | --- | --- | --- |
| 1 | 坊市货架 · 材料一摞件数 | `MarketView.vue:709` | `stores/market.ts:216` 按 `slot.count` 入账 | **真缺陷 1，已修** |
| 2 | 坊市货架 · 丹药件数 | `MarketView.vue:688` 读 `slot.count` | `acquirePill(slot.pillId, slot.count)` | 一致 |
| 3 | 坊市即时柜 · 售草 / 售铁 / 售丹 | `MarketView.vue:1189-1213` | `materialSellShortfall` / `sellMaterial` / `sellPill` 同函数 | 一致（第二轮已闭合，复跑） |
| 4 | 坊市寄卖 · 价与到期入账 | `MarketView.vue:1090-1130` | `consignPrice` / `collectConsign` 同函数 | 一致 |
| 5 | 悬赏 · 所需 / 缺口 / 酬劳 | `MarketView.vue:927-955` | `bountyStatus` + `claim` 扣同一批货 | 一致 |
| 6 | 悬赏 · 贡器与一键领取 | `MarketView.vue:943`、`:424-447` | `sanitize` target=1；`claimEquip` 只扣一件 | F76 复核一致；换榜静默见边界 3 |
| 7 | 装备 · 九佩 / 藏品 / 共鸣件数 | `InventoryView.vue:846-916` | `setCounts` / `equippedUids` / `bagItems` | 一致 |
| 8 | 装备 · 强化 / 重铸 / 封存价与短差 | `EquipUpgradePanel.vue:79-93`、`EquipReforgePanel.vue:288-294`、`:468-474` | `equipUpgradeCost` / `reforgeCost` / `sealCost` | **真缺陷 2，已修** |
| 9 | 装备 · 连强与自动重铸总账 | `EquipUpgradePanel.vue:44-58`、`EquipReforgePanel.vue:168-180` | `planEquipmentUpgradeAll` / `reforgeBudget` | 一致（预演与结算同函数） |
| 10 | 法宝 · 阵位 / 可炼 / 欠料 / 满重 | `ArtifactPanel.vue:24-60` | `artifactDeskSummary` + `artifactUpCost` | 一致 |
| 11 | 法宝 · 祭炼价与短差 | `ArtifactPanel.vue:229-262` | `artifactUpCost` / `upgradeArtifact` | **真缺陷 2，已修** |
| 12 | 法宝 · 共鸣文案（F77） | `data/equipSets.ts:98`；详情 `EquipmentDetailDialog.vue:156-159` | `setHookMods`：`shieldOnStart 0.1` + `shieldPower 0.15` | 文案准确；数值披露见边界 2 |
| 13 | 灵兽 · 结缘数 / 相伴加成 / 命途 | `TitlesView.vue:730-760` | `PETS` / `quests.collections.pet` / `finalStats` 的「灵兽」行 | 一致 |
| 14 | 洞府 · 七作等级 / 造价 / 现→将 | `BuildingLedgerRow.vue:24-154` | `buildingUpgradeInfo` / `capOfBuilding` / `effectText` | 一致 |
| 15 | 洞府 · 离线存续档 | `DongfuView.vue:160-178` | `OFFLINE_CAP_HOURS` + `offlineCapTiers` | 一致 |
| 16 | 洞府 · 灵脉总点数 / 每脉 x/y / 尚差石 | `VeinInvestCard.vue:6-56` | `veinTotal` / `veinCap` / `veinPointCost` | F70 复核一致；超容量属已登记 B13 |
| 17 | 弟子 · 收徒价 / 席位 / 尚差 | `ApprenticeView.vue:475-485` | `apprenticeRecruitCost` + `apprenticeSlots` | 一致 |
| 18 | 弟子 · 四门存底 / 一键派发 / 归期 | `ApprenticeView.vue:213-305` | `apprenticeDispatchPlan` / `apprenticeOverview` / `apprenticeTaskProgress` | 一致 |
| 19 | 弟子 · 归来可得（含出发境界） | `ApprenticeView.vue:728-731`、`:799-802` | `apprenticeSpoils(..., rewardMajor ?? major)` | 一致 |
| 20 | 丹药 · 连服 ×5 / 服前判定（F78） | `InventoryView.vue:611-623`、`:1155-1185` | `qiPillOverflow` / `usePillBatch` 实收 | 回执与置灰同源；硬置灰见边界 1 |

## 十八、真缺陷（已修）

### 18.1 坊市材料格：界面印常数 12，结算按 `slot.count`

**旧写法（行号为本轮修前）。**

```text
MarketView.vue:704   {{ slot.matId === "herb" ? "灵草" : "玄铁" }} ×{{ MARKET_MAT_COUNT }}
MarketView.vue:688   丹格：×{{ slot.count }}          ← 同一排货架，两种口径
stores/market.ts:216 resources.addSmall(slot.matId, slot.count)
stores/market.ts:45-46,96,107  F69 修形把件数收敛到 1..MARKET_MAT_COUNT（不是归一成 12）
```

F69 的判据自己就生成 `count` 在 1..12 之间的材料格（
`core/property/badSaveMarketVeinResidual.spec.ts`），修形也会原样保留 3 件这种
合法值；而界面只认常数。于是一份坏档 / 手改档 / 旧客户端档，货架上写着
「灵草 ×12」的那一格，买下只到账 3 件。正常生成恒为 12，故这是**低危但真实**
的两本账——同文件的丹格早已读 `slot.count`，说明这里只是漏接。

**修法（最小）。** `MarketView.vue:709` 改读 `slot.count`，与 `market.buy` 的
入账同源；不改价格、不改修形域（`sanitize` 保留 1..12 是 F69 已定的边界）。

**回归（先红后绿）。** `src/ui/marketDesk.spec.ts` 新增一条：真 Pinia 造一格
`count=3` 的材料，`sanitize → buy` 后断言只入账 3 件；再断言材料格读
`slot.count` 且不再印 `×MARKET_MAT_COUNT`。旧实现下这条红在「界面读数据」那一半
（买 3 件本来就对，错的是界面承诺 12）。

### 18.2 工坊短差：把「并不缺」的一方也印成「尚差 … 0」

**旧写法（四处一致，行号为本轮修前）。**

```text
ArtifactPanel.vue:253       尚差 悟道点 {{ Math.max(0, row.upCost.wudao - resources.wudao) }}
                             · 灵石 {{ Math.max(0, toNum(stone) - toNum(spiritStone)) }}
EquipUpgradePanel.vue:80-81 尚差 器灵尘×{{ Math.max(0, upCost.dust - resources.dust) }} · 灵石 …
EquipReforgePanel.vue:281   尚差 器灵尘×{{ Math.max(0, …) }} · 灵石 …   ← 单次重铸
EquipReforgePanel.vue:458   同上                                        ← 自动重铸
```

两条代价账各自 `Math.max(0, …)` 兜底，但**两段都无条件渲染**：悟道点充足、只缺灵石
时会写出「尚差 悟道点 0 · 灵石 3.4万」，器灵尘充足时同理写「尚差 器灵尘×0」。
「0」本身不假，但「尚差」二字把「并不缺口」说成了缺口；同仓
`EquipmentDetailDialog.vue:510-521` 的 `upShortText` 早就是「真短才列」的写法。
正常可达（高品阶法宝的灵石价远高于同重悟道点，反之亦然）。

**修法。** 新增 `core/forge.ts:58` 的纯函数 `forgeShortfall(cost, held)`：三样各给
一个「真缺口」（灵石走 `hasStone` / `subClamp` 的 GNum 口径，缺就是 0）。三个面板
在按下前先算这一份，模板按 `short.dust > 0` / `short.wudao > 0` /
`!isZero(short.stone)` 分段渲染；缺一样时不写多余的分隔符。`forge.upgradeShortfall`
（toast 那一路）也改读同一函数，两处口径从此只是一处。

**回归（先红后绿）。** `src/ui/inventoryDesk.spec.ts` 新增两条：

```text
① 真 Pinia：悟道点 100 万、灵石 0 → forgeShortfall 的 wudao=0、stone>0；
   三个面板源码都按「真短」分支渲染，旧的无条件两段已退场。
② 纯函数：三样都够 → 全 0；器灵尘 12/5、灵石 800/100 → dust=7、stone=700。
```

旧实现下 `forgeShortfall` 不存在（RED 报 `is not a function`）；修复后 26 条全绿。

## 十九、边界（只登记，未改产品）

### 19.1 F78 的硬置灰挡住了「每日服药」

F78 把回气丹在积余满时的两个入口都改成硬置灰（`CultivationView.vue:476`、
`InventoryView.vue:615/622`）；而 `usePill` 在满积余时**仍然会成功**（照扣丹、
灵气 +0）并 `track("pillsUsed")`（`pillService.ts:154`）。日课 `d_pill`
「今日服用 1 枚丹药」（`data/quests.ts:321`）数的正是这枚计数。

后果：长期挂机、灵气已到积余上限、包里又只有回气丹的玩家，界面上没有任何
入口能服下这一枚——当日这格日课就可能做不完（可以先花灵气或换别的丹，故不是死锁）。
这是 F9/F78「白费要拦」与日课之间的取舍；若 Lead 认为日课优先，可保留单服并在
满积余时给「白费」确认（按下后照 `usePill` 原口径），或让 `d_pill` 认「服丹意图」。
复现 B1。

### 19.2 混沌共鸣：F77 的文案准确，但两条实装数值界面零披露

F77 把文案从「回本源灵气」改成「开战即凝一层本源盾，护体未破时攻势更盛」，
与 `setHookMods` 的 `shieldOnStart = 0.1`、`shieldPower = 0.15` 对得上，文案本身
不再撒谎。但装备详情只给 `astral` 一套配数值行（`EquipmentDetailDialog.vue:156-159`），
混沌（以及 sunder / thorns）的实装数值没有任何界面读它——`PRIMORDIAL_SET_SHIELD`
在全部 `.vue` 里零引用。这不是 F77 引入的回归（其余几套同样缺），而是「数值披露
不对称」的旧账；是否补数属产品决定。复现 B2。已有 `equipSetPromiseHonestyResidual`
与 `equipResonanceLaws` 守「文案不承诺战斗里没有的资源」，但不守「数值有没有露」。

### 19.3 「一键领取」在换榜那一瞬的静默

`MarketView.vue:429-447` 的 `claimAllAuto` 对 0 成交直接 `return`。悬赏板每 4 小时
换版，定时器每秒 `sync`；若玩家恰在换版那一瞬点下「一键领取（N）」，
`bounty.claim` 的 `sync` 会换版并返回 `expired`，这一轮 0 成交、界面无任何提示。
更罕见的分支是：第一单触发换版后，后续按新单同号继续 `claim`——若新单恰好可交，
会交掉一张玩家没看过的单。窗口只有不到一秒（定时器下一秒就会把新版渲染出来），
故只登记；建议 `claimAllAuto` 至少把「已换榜，请按新单再点」说出来。复现 B3。

### 19.4 回气丹 partial 沿用 buff 的「续时」

`CultivationView.vue:520` 把 `overflow === "partial"` 一律叫「续时」，这对 buff 丹
（延长药力）成立；回气丹没有「时长」可续，实际是「只余一部分灵气空间」。
`InventoryView.vue:1161` 对同一状态说的是「灵气将满——这一颗只余一部分」。
数字无错，只是两屏措辞不同；登记为文案边界。

## 二十、误报排除（查过，不是缺陷）

### 20.1 灵草跨品阶交悬赏

`bountyStatus` 的灵草配额读 `holdings.herbs`（Σ 五档，`marketOverview.ts:41`），
结算 `stores/bounty.ts` 走 `spendHerbsAll`——两处同口径。实测只有凡品 30 株、
当前境界在灵品档时，悬赏仍 `ready` 且能成交（复现 B4）。第二轮修的坊市售草门
没有在悬赏侧复发。

### 20.2 `marketOverview` 的可交总账

逐单 `bountyStatus` 的 ready 数 == `claimableBounties`；非贡器的 ready 数 ==
`autoClaimableBounties`（复现 B4）。「页签亮着、点进去缺货」的两本账不存在。

### 20.3 F70 灵脉白名单

`dongfu.sanitize` 按 `VEINS` 白名单重建：未知键丢弃、缺失键补 0、总值有限且等于
逐脉求和（复现 B5）。界面读的 `dongfu.veinTotal` 就是这一个值，F70 闭合。

### 20.4 F76 贡器 target

坏档写 target=2 时 `sanitize` 归一为 1（`stores/bounty.ts:73-75`）；界面只写
「贡一柄 ≥N 阶兵刃」、从不印 target；一件够阶兵刃即 `ready`，`claimEquip` 也只扣
一件（复现 B6）。F76 闭合。

### 20.5 F77 文案与 hook

混沌套 `effectDesc` 含「盾」「攻势」，无「灵气 / 修为 / 灵石」等战斗里兑现不了的
资源词；两件混沌套时 `setHookMods` 恰给 `shieldOnStart 0.1` / `shieldPower 0.15`。
`equipSetHookFuzz` 9 条全绿。

### 20.6 F78 批量丹 = 逐枚连点

所有回气丹 × 四种水位 × 两种批量，出包数与灵气增量逐项等于逐枚连点；
五枚全白费时回执点名「尽数白费」，部分入账时报实际增量（`pillBatchOverflowFuzz`
8 条全绿）。行囊与修行两处的置灰读同一个 `qiPillOverflow`。

### 20.7 其余顺带核过

- F79 只改战斗结算（命中门），没有界面读数；`combatSkillHitFuzz` 10 条全绿。
- F69 的修形域（件数 / 阶位 / 品相 / 价格 / seedShift）与界面显示同源，未再发现
  第二处常数替代数据（除 18.1）。
- 装备九佩、法宝阵账、弟子四门存底、洞府七作、离线存续、灵兽名录的「汇总 = 逐项」
  均由现有 spec 守着（`uiLayering` 256 条、`apprenticeDesk` / `marketDesk` /
  `dongfuDesk` / `titlesDesk` / `inventoryDesk`），本轮复跑无红。

## 二十一、可执行最小复现

本轮新增的回归已入库（`src/ui/marketDesk.spec.ts`、`src/ui/inventoryDesk.spec.ts`），
命令：

```bash
cd /workspace/xian
node_modules/.bin/vitest run src/ui/marketDesk.spec.ts src/ui/inventoryDesk.spec.ts
# 26 tests passed
```

### R1（真缺陷 1）：坏档 count=3 的材料格

```ts
import { resetPinia } from "@/test/specKit";
import { gn } from "@/utils/gnum";
import { readSource } from "@/test/readSource";
import { useResourcesStore } from "@/stores/resources";
import { useMarketStore } from "@/stores/market";
import { useUiStore } from "@/stores/ui";
resetPinia();
useUiStore();
useResourcesStore().spiritStone = gn(1e6);
const market = useMarketStore();
market.stock = [{ kind: "material", idx: 0, matId: "herb", count: 3, price: gn(100), sold: false }] as never;
market.stockedAt = Date.now();
market.sanitize();                       // 3 是 1..MARKET_MAT_COUNT 的合法值，保留
const before = useResourcesStore().herb;
market.buy(0);                           // ok
expect(useResourcesStore().herb - before).toBe(3);   // 真到账 3
expect(readSource("src/views/MarketView.vue")).toContain('"灵草" : "玄铁" }} ×{{ slot.count }}');
```

### R2（真缺陷 2）：只缺一样时不印「尚差 0」

```ts
import { resetPinia } from "@/test/specKit";
import { gn, toNum } from "@/utils/gnum";
import { ARTIFACTS } from "@/data/artifacts";
import { artifactUpCost, forgeShortfall } from "@/core/forge";
import { useInventoryStore } from "@/stores/inventory";
import { useResourcesStore } from "@/stores/resources";
resetPinia();
const res = useResourcesStore();
res.wudao = 1_000_000;
res.spiritStone = gn(0);
useInventoryStore().artifacts = [{ defId: ARTIFACTS[0]!.id, level: 0 }];
const cost = artifactUpCost(ARTIFACTS[0]!.id)!;
const gap = forgeShortfall(cost, { wudao: res.wudao, spiritStone: res.spiritStone });
expect(gap.wudao).toBe(0);               // 不缺就不进短差
expect(toNum(gap.stone)).toBeGreaterThan(0);
```

### R3–R8（边界 / 误报）：6 条探针，跑完已删

下面六条在隔离副本里跑过（6 passed），不落库，只作复核依据：

```ts
import { resetPinia } from "@/test/specKit";
import { readSource } from "@/test/readSource";
import { gn } from "@/utils/gnum";
import { useResourcesStore } from "@/stores/resources";
import { usePlayerStore } from "@/stores/player";
import { useInventoryStore } from "@/stores/inventory";
import { useBountyStore } from "@/stores/bounty";
import { useDongfuStore } from "@/stores/dongfu";
import { useQuestsStore } from "@/stores/quests";
import { useUiStore } from "@/stores/ui";
import { PILLS } from "@/data/pills";
import { VEINS } from "@/data/veins";
import { QI_BANK_MULT } from "@/data/constants";
import { generateBounty } from "@/core/bountyService";
import { bountyStatus, marketOverview } from "@/core/marketOverview";
import { usePill } from "@/core/pillService";
import { PRIMORDIAL_SET_SHIELD, PRIMORDIAL_SET_SHIELD_POWER } from "@/core/equipSet";
resetPinia();

// B1 边界：满积余仍可服丹并计日课，但两个界面入口都 disabled
useUiStore();
const player = usePlayerStore();
const res = useResourcesStore();
const qiPill = PILLS.find((p) => (p.instant?.qiPct ?? 0) > 0 && p.minRealm === 0)!;
res.setQi(player.qiCapValue * QI_BANK_MULT, player.qiCapValue);
useInventoryStore().addPill(qiPill.id, 1);
const before = useQuestsStore().counter("pillsUsed");
usePill(qiPill.id);
expect(useQuestsStore().counter("pillsUsed")).toBe(before + 1);
expect(readSource("src/views/CultivationView.vue")).toContain(':disabled="p.overflow === \'full\'"');
expect(readSource("src/views/InventoryView.vue")).toContain(':disabled="currentPillOverflow === \'full\'"');

// B2 边界：混沌共鸣的两条实装值界面零披露（只有 astral 有数值行）
expect(PRIMORDIAL_SET_SHIELD).toBe(0.1);
expect(PRIMORDIAL_SET_SHIELD_POWER).toBe(0.15);
expect(readSource("src/components/equipment/EquipmentDetailDialog.vue")).toContain("ASTRAL_SET_SHIELD");
expect(readSource("src/components/equipment/EquipmentDetailDialog.vue")).not.toContain(
  "PRIMORDIAL_SET_SHIELD",
);

// B3 边界：换榜瞬间 claim 返回 expired，claimAllAuto 0 成交静默 return
resetPinia();
useUiStore();
usePlayerStore().major = 3;
const bounty = useBountyStore();
bounty.bountyAt = Date.now() - 5 * 60 * 60 * 1000;
bounty.orders = generateBounty(3, Date.now() - 5 * 60 * 60 * 1000);
expect(bounty.claim(0)).toBe("expired");
expect(readSource("src/views/MarketView.vue")).toMatch(/function claimAllAuto\(\)[\s\S]*?if \(!count\) return;/);

// B4 误报：只有低品阶 30 株灵草，悬赏仍可交；总账 = 逐单 ready
resetPinia();
const r2 = useResourcesStore();
r2.grantHerbs(30, 1);
usePlayerStore().major = 6;
const orders = generateBounty(6, Date.now());
const herb = orders.find((o) => o.kind === "herb")!;
const holdings = { herbs: r2.herb, ore: r2.ore, pills: {}, bagTiers: [] };
expect(bountyStatus(herb, holdings).ready).toBe(true);
expect(marketOverview([], orders, holdings, 0).claimableBounties).toBe(
  orders.filter((o) => bountyStatus(o, holdings).ready).length,
);

// B5 误报：F70 灵脉白名单
resetPinia();
const dongfu = useDongfuStore();
dongfu.veinPoints = { gather: 5, m: 1e308, e: 1e308 } as never;
dongfu.sanitize();
expect(Object.keys(dongfu.veinPoints).sort()).toEqual(VEINS.map((v) => v.id).sort());
expect(dongfu.veinTotal).toBe(VEINS.reduce((s, v) => s + dongfu.veinPoints[v.id], 0));

// B6 误报：F76 贡器 target=2 归一为 1，一件够阶即可交、只扣一件
resetPinia();
usePlayerStore().major = 5;
const inv = useInventoryStore();
const b = useBountyStore();
b.bountyAt = Date.now();
b.orders = [
  { idx: 0, kind: "equip", kindId: "", target: 2, tier: 3, reward: gn(0), extra: 0, claimed: false },
];
b.sanitize();
expect(b.orders[0]!.target).toBe(1);
inv.items = [
  { uid: "e1", templateId: "w_zhuqing", quality: "excellent", tier: 3, level: 0, affixes: [] },
] as never;
const hold = { herbs: 0, ore: 0, pills: {}, bagTiers: inv.bagItems.map((i) => i.tier) };
expect(bountyStatus(b.orders[0]!, hold).ready).toBe(true);
expect(b.claimEquip(0, "e1")).toBe("ok");
expect(inv.bagItems.length).toBe(0);
```

## 二十二、运行结果

```text
RED    src/ui/marketDesk.spec.ts       1 failed（材料格仍印 MARKET_MAT_COUNT）
RED    src/ui/inventoryDesk.spec.ts    2 failed（forgeShortfall is not a function）
GREEN  同上两个文件                    26 passed
注入 1  MarketView 材料格改回常数      1 failed（界面读数据那条红）
注入 2  forgeShortfall 去掉 Math.max   1 failed（wudao 6 ≠ 0，短差仍在）
恢复后  同上两个文件                    26 passed

相关 spec（隔离副本，30 文件）          243 passed
改动面 spec（隔离副本，39 文件）        632 passed
  含 F77–F79 三份 fuzz、F69/F70 residual、equipResonance、bountyGrant、
  uiLayering（256 条）、shortfallDisclosure、reforge、marketDesk、
  inventoryDesk、dataTextAudit（87 条）等
边界 / 误报探针（6 条，已删）            6 passed
type-check（隔离副本 app / node）        exit 0 / exit 0
vp lint（本轮 7 文件）                   0 warning / 0 error
vp fmt --check（本轮 7 文件）            通过
docs-check（隔离副本）                   通过（1115 / 1035；25 份文档 384 命令
                                         791 路径 434 spec 引用均存在）
rumdl check（本报告）                    0 issue
```

隔离副本的核法（避开并行任务的未提交改动，也不写共享 `node_modules` 的增量缓存）：

```bash
rm -rf /tmp/xian-fix-audit3 && mkdir -p /tmp/xian-fix-audit3
git archive HEAD | tar -x -C /tmp/xian-fix-audit3
ln -s /workspace/xian/node_modules /tmp/xian-fix-audit3/node_modules
# 再把本轮 7 个文件覆盖进去（见第二十三节），cd 过去跑上述 spec / vue-tsc
```

## 二十三、范围证据

- 产品源码改动（Lead 授权，5 个文件）：
  - `src/views/MarketView.vue`：材料格件数改读 `slot.count`。
  - `src/core/forge.ts`：新增 `forgeShortfall`（真缺口），`upgradeShortfall` 改读它。
  - `src/components/inventory/ArtifactPanel.vue`：祭炼短差按真短项分段。
  - `src/components/equipment/EquipUpgradePanel.vue`：强化短差按真短项分段。
  - `src/components/equipment/EquipReforgePanel.vue`：单次 / 自动重铸短差按真短项分段。
- 判据（2 个文件）：`src/ui/marketDesk.spec.ts` +1 条；
  `src/ui/inventoryDesk.spec.ts` +2 条。未新增 spec 文件，spec 计数不变。
- 本轮**没有**碰并行任务改的 `engineWorld.ts` / `equipBest.ts` / `fortuneEcho.ts` /
  `goal.ts` / `inflationAudit.ts` / `bondEvents.ts` / `qualities.ts` 等；隔离副本里
  type-check 与相关 spec 全绿。
- 未提交 git；未跑全量 `vp test`；临时探针（含边界 6 条）已删。
- 仍待 Lead 决定：边界 19.1–19.4 是否动产品；19.2 若要补数，改法与
  `astral` 的数值行同款（读 `PRIMORDIAL_SET_SHIELD` / `PRIMORDIAL_SET_SHIELD_POWER`）。
- 上一轮遗留、仍不影响玩家可见数字的两处注释漂移（`TitlesView.vue:802` 的 0/42、
  `qualityPeak.ts` 的四类）维持原状。
