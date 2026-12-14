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
