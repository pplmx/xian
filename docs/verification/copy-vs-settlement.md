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

## 二十四、结论摘要（第四轮）

第四轮只读审计：人物 / 装备 / 法宝 / 灵兽 / 洞府面板的 mods、百分比与来源明细是否与
`finalStats` / 结算同源，战斗 / 历练 / 试炼的胜率、伤害、回合、概率读数，以及新修
F77–F79 / B78 / B79 的界面是否有过时文案。HEAD `9dcf4aa2`。

| 类别 | 数量 | 条目 |
| --- | --- | --- |
| 真缺陷（已修，见 §32） | 2 | 天机透视的敌方闪避读数不含命中抵扣；BuffDialog「现效合计」不是 `finalStats` 里那一份 |
| 边界（只登记） | 3 | 灵兽册相伴 / 未相伴两种口径；天机推演「主要变化」是快照差量；修炼速度软阈值不在「软」标记机制内 |
| 已修（F10 同族，见 §32） | 1 | 天机预览消耗实战 rng |
| 误报排除 | 3 | 道果「另乘」在行藏可见；F77 文案与 hook 同源；F79 / B78 / B79 无过时界面文案 |
| 复核确认 | 3 | 明细和 = 面板值；`softCapVisibility.spec` 契约；F77–F79 / B78 / B79 fuzz |

§24–31 是先只读审计；26.1 / 26.2 / 27.1 经 Lead 授权修复，落地与验证见 §32。
审计探针都跑在隔离副本里，修复后的判据已入库（§32）。

## 二十五、审计表（第四轮）

| # | 界面读数 | 读的哪一处 | 结算 / 真值 | 结论 |
| --- | --- | --- | --- | --- |
| 1 | 天机 · 入界之敌「身法诡谲,闪避约 35%」 | `core/expedition.ts:487`（`foeShape.mods.dodgeRate`） | `core/combat.ts:382`：`max(0, 闪避 − 命中)`，本夹具 35%−24%≈11%；300 场实测 11.3% | 真缺陷 1 |
| 2 | 丹药弹窗「现效合计 · 伤害减免 33%」 | `BuffDialog.vue:56` → `engineBuffs.ts:145`（`cultivation.buffMods`） | 人物页「丹药与增益」行 27.16%；`finalStats` 合计 64.2% | 真缺陷 2 |
| 3 | 同上 · 修炼速度「365%」 | 同上 | 人物页「丹药与增益」行 308.7%；面板 611.6% | 真缺陷 2（同一机制的另一触发） |
| 4 | 行藏「修炼速度 +611.6%」，无「软」标 / 无边界注 | `ui/characterDesk.ts:182`、`CharacterView.vue:992` | `CULT_SPEED_SOFT_CAP_T=5.0` 已在 `statsCalc.ts:117-127` 折算 | 边界 4 |
| 5 | 打开天机预览后再打同一场 | `ExpeditionPanel.vue:603/640/644` → `expedition.ts:467` 默认 `rng` | 同一随机流：先预览的一战 12 回合、先打的一战 13 回合，stats 逐项不同 | 边界 1 |
| 6 | 灵兽册：相伴那只 3.75%，未相伴那只 5% | `TitlesView.vue:721/758` | 相伴行读 `finalStats.breakdown` 的「灵兽」行（此处装备源 9% 使它只按 75% 计入） | 边界 2 |
| 7 | 天机推演「主要变化：伤害减免 +2.0%」 | `EquipWhatIfPanel.vue:81` → `lab.ts:153-160` | 真换装后 `finalStats` 只 +0.8% | 边界 3 |
| 8 | 行藏「攻击 +5% 另乘」+ 拆卷「道果(攻防血) +32%」 | `CharacterView.vue:381/398`；`statsCalc.ts:143-155` | onTop 行不并入百分比，明细里能点开 | 误报 |
| 9 | F77 混沌共鸣「开战即凝一层本源盾,护体未破时攻势更盛」 | `data/equipSets.ts:98` | `setHookMods` = `shieldOnStart 0.1` + `shieldPower 0.15`（`core/equipSet.ts:40-56`） | 误报（一致） |
| 10 | F79 技能（震慑 / 流血 / 汲血）战报与情报 | `ui/enemyLore.ts` 的 `EFFECT_NOTES` | 闪避后不再结算附加效果；界面未承诺「必中」 | 误报（无过时文案） |
| 11 | B78 / B79 构筑韧性、对局胜率 | `BuildView.vue` 动态读数 | 每场都新建快照后重跑；界面无「只保第一场」类文案 | 误报（无过时文案） |

## 二十六、真缺陷

### 26.1 天机透视：敌方「闪避约 35%」没有扣掉玩家的命中

`core/expedition.ts:487` 直接印数据表里的 `foeShape.mods.dodgeRate`：

```ts
if (foeShape.mods?.dodgeRate)
  skillLines.push(`身法诡谲,闪避约 ${Math.round(foeShape.mods.dodgeRate * 100)}%`);
```

而结算用的是 `core/combat.ts:360-385`：

```ts
const dodge = Math.min(0.95, Math.max(0, modOf(tMods, "dodgeRate") - modOf(aMods, "accuracy")));
if (rng.chance(dodge)) { ... }
```

两处说的不是同一件事。界面自己也是这么定义「命中」的：

- `data/affixes.ts:27/:32`：「**无视目标闪避**」（词条说明里就缀着这句）；
- `data/statNames.ts:189-190`：`dodge = dodgeRate - 对方 accuracy`，「对方命中会先抵掉一部分」。

同一扇「天机透视」里，下方 `winText` 是 `sampleWinRate` 用**玩家快照**跑出来的
（`expedition.ts:522`，含命中），所以会出现「胜算在握」配「闪避约 35%」——
后者对带命中的玩家是虚报。实测夹具（灵照无方 + 玄虚戒 + 蜃光冠 + 周天星盘）：

```text
命中 24.03%
预览行：身法诡谲,闪避约 35%
按 combat.ts:382：有效闪避 10.97%
300 场实测敌方闪避率 11.32%（敌方出手 4187 次）
裸装对照：界面 35%，300 场实测 33.44%
```

影响：天机道玩家在无相天（敌方闪避 35%）或任何带闪避的敌人处会读到偏高的闪避；
命中堆得越高，界面越失真。**已修（Lead 授权，见 §32）**。当时建议的两种改法：

1. 用同一个公式现算：`max(0, dodgeRate - 玩家 accuracy)`，封顶 0.95；
2. 若想保留「这一界先天多滑」的意思，就把单位写清：「基础闪避 35%（未计你的命中）」。

实际采用第 1 种，并把「基础 X% / 你的命中抵掉 Y%」一起写进读数；
同时补了一条「结算与预览共用净闪避函数」的判据。

### 26.2 BuffDialog「现效合计」不是 `finalStats` 里那一份

`BuffDialog.vue:51` 的注释写着「与人物页『丹药与增益』行同一个数（读 `cultivation.buffMods`）」，
但 `cultivation.buffMods` 只是**在 buff 之间**先合一次（`stores/cultivation.ts:169-172`），
进入 `finalStats` 时它又作为**一个来源**参与第二次合并（`stores/player.ts:390`），
后者还会过软阈值（`core/statsCalc.ts:137` 的 `effective`、`data/constants.ts:345-354`）。

`engineBuffs.buffStackHints` 把 `cultivation.buffMods` 当「合并真值」直接显示：

```text
两条减伤丹（护心 15% + 神威 18%）+ 两件减伤甲（装备源 43%）
BuffDialog「现效合计」      0.33     → 33.0%
人物页「丹药与增益」行      0.2716   → 27.2%
finalStats.mods 合计        0.642    → 64.2%（减伤软顶 0.55，超出按 0.4 折算）
```

同一机制换到修炼速度（阈值 5.0）更明显：四味修速 + 200 道果时，
弹窗「现效合计」365.0%，人物页「丹药与增益」行 308.7%——差 56.3pp。

这不是「加错了」：`finalStats` 的总值、战斗里读到的 `damageReduction`，以及人物页
明细三处是自洽的；不成立的是「弹窗这一份 = 人物页那一份」这条注释与
`AGENTS.md` 的「buffMods / finalStats 同一套」说法。**已修（Lead 授权，见 §32）**。当时建议的两种改法：

1. 弹窗直接读 `player.finalStats.breakdown` 的「丹药与增益」行，与人物页真正同源；
2. 若 Lead 认为弹窗口径就该是「丹药内部合计」，则把标题改成
   「丹药内部合计（未过跨来源软顶）」并删掉「同一个数」的注释——不能两个读数都叫「现效合计」。

实际采用第 1 种：`buffContributionHints` 直接读 `finalStats.breakdown` 的
「丹药与增益」行；读不到就不出这一段，不退回 `buffMods`。

同一形状还出现在 `buildingMods` / `gongfaMods` / `equipMods` / `veinMods`（各自
先在子来源间 `mergeMods`，再作为一个来源进 `finalStats`）。它们的卡面标题分别叫
「合府加成」「每进一层」「器性」等**子账**，没有声称等于 `finalStats`，故本轮不列为缺陷；
BuffDialog 这一处的问题在于**注释与标题都声称是合并真值**。

## 二十七、边界（只登记）

### 27.1 天机预览消耗实战随机流（已修，见 §32）

`previewFight` 的随机源参数默认全局 `rng`（`core/expedition.ts:467`），而
`ExpeditionPanel.vue:603/640/644` 三处都不传随机源；实战 `fightStep` 用的是**同一个**
`rng`（`core/expedition.ts:264`）。于是「有没有渲染过预览」会改写下一场战斗。

`core/secretRealm.ts:293-320` 已经为同一类问题写过裁决与修法：预览用按状态派生的局部
随机流，理由是「同状态多次预览一致，预览不再改写后续战报」
（`c89f943e fix(core): ... 秘境预览局部随机流`）。远征这条是同族，仍未收口。

实测（把全局 rng 的内部流控成同一个种子，比较「先打一场」与「先看预览再打」）：

```text
先打一场      rounds 13 / win false / dealt 2.445e14 / taken 5.100e14 / 落空 6
先看预览再打  rounds 12 / win false / dealt 3.828e14 / taken 5.382e14 / 落空 2
```

影响：同一局面读两次可能得到不同胜算档；开一次出行窗会改变后续战报。
已按 `secretRealm.previewRngFor` 的同族修法落地为按状态派生的局部流，见 §32。

### 27.2 灵兽册：相伴行是 effective，其余行是基础值

`TitlesView.vue:721-723` 的 `activePetMods` 读 `finalStats.breakdown` 的「灵兽」行，
其余灵兽读 `def.mods`（`:756-758`）。注释说相伴行是「放大后的真值（灵兽园 × 安抚）」，
但这一行同样吃过**跨来源递减 / 软顶**：同一只闪避灵兽，相伴时因装备源更强，
显示 3.75%，未相伴时显示基础值 5%。同一行在「唤来」前后数字反而变小，
与「按表里数字决定该换哪只不会与实战打架」的注释只对了一半。

### 27.3 天机推演「主要变化」是快照差量

`lab.ts:153-160` 把 `after.mods - before.mods` 直接当变化量，而 `after` 是
「已合并快照 + 原始增减量」，不是重跑一遍 `computeFinalStats`。函数头（`lab.ts:71`）
自己写着「近似……忽略百分比乘区的二阶项」，但界面 `EquipWhatIfPanel.vue:81-88`
只写「主要变化」并印出精确的 `+2.0%`，没有「近似」字样。

实测：把当前道袍（`b_zifu`，夹具按 32 阶实例）换成混沌玄衣（`b_hundunyi`，31 阶），推演报「伤害减免 +2.0%」，
真换装后 `finalStats.damageReduction` 只从 0.642 变到 0.650（+0.8%）——
差值全被减伤软顶吃掉了。档位读数（四天局面）本来就是档，不受影响；
这一条只影响「主要变化」那四个精确数。

### 27.4 修炼速度软阈值不在「软」标记机制内

`CULT_SPEED_SOFT_CAP_T=5.0`（`data/constants.ts:691`）在
`core/statsCalc.ts:117-127` 把超出部分折半，但 `SOFT_CAPS` 里没有这个键，
于是 `characterModifierDesk` 的 `capped: isSoftCapped(...)`（`ui/characterDesk.ts:182`）
对它恒为 false，`CharacterView.vue:992` 的 `softCappedNotes` 也不会出。

实测（200 道果 + 四味修速）：面板「修炼速度 +611.6%」，`isSoftCapped` 为 false，
「注 · 这三项的算法边界」里也没有它。数字本身不假——来源明细已按系数摊回、
`statBreakdown.spec` 的「明细和 = 面板值」仍成立；缺的是那句「5.0 以上超出按 50% 计入」。

`core/softCapVisibility.spec.ts:10` 的契约原话是「**凡是被软阈值削的属性**，
人物页必须能显示，且必须标出来」，而 `:34` 的 `CAPPED_KEYS` 只取 `SOFT_CAPS` 的键——
这条契约对修炼速度是空的。是否补上，交 Lead 决定。

## 二十八、误报排除（查过，不是缺陷）

### 28.1 道果「另乘」在行藏里看得见

起初怀疑「只有另乘来源、没有同键百分比时，人物页整行不出现」。
实查不是：紫微十二宫总会给 `attackPct / defensePct / maxHpPct` 留底数
（`data/ziwei.ts` 的星曜、`core/fate.ts:71` 的 `fateMods`），故这三行必然存在，
行上带「另乘」标（`characterModifierDesk` 的 `hasOnTop`），拆卷里能点到
「道果(攻防血)」那一笔；行值只含并入百分比的那一份，另乘不混入——与
`CharacterView.vue:398` 那句注一致。

```text
30 道果：道果(攻防血) attackPct = 0.3203
行藏：攻 / 防 / 血三行都在，hasOnTop 均为 true，行值 5%（只含命格）
```

### 28.2 F77 文案与 hook 同源

`data/equipSets.ts:98` 的「开战即凝一层本源盾,护体未破时攻势更盛」与
`core/equipSet.ts:40-56` 的 `PRIMORDIAL_SET_SHIELD=0.1`、`PRIMORDIAL_SET_SHIELD_POWER=0.15`
逐项对上；文案里没有「回灵气」这类战斗里不存在的承诺。上一轮登记的
19.2（只有 `astral` 有一条数值行，`primordial` 两条实装值在详情里零披露）
仍在，本轮不重复登记。

### 28.3 F79 / B78 / B79：没有过时的界面文案

- F79（闪避后不结算 bleed / drain / stun）只改结算，界面没有「必中 / 必附加」的字样；
  `enemyLore` 的招式门道（「摄神」「带毒，伤在事后」「噬血自补」）仍是命中之后的描述。
- B78（不写回调用方快照）没有界面读数。
- B79（每场浅克隆，铁壁逐场复位）只改 `measureResilience` 的采样；`BuildView.vue`
  的「每类各打 60 场估算，读的是方向，不是精确胜率」与「构筑韧性」都没有
  「一次性 / 只保第一场」类承诺。

### 28.4 顺带复核

- `core/statBreakdown.spec.ts`：「明细之和 = 面板值」在真存档与软阈值夹具上都成立。
- `core/softCapVisibility.spec.ts` 的 `SOFT_CAPS` 部分 4/4 通过（修炼速度不在这张表，
  见 27.4）。
- 法宝祭炼规则「被动与神通各强 8%」对白值法宝成立：`artifactValue` 的 0→1 重被动倍率
  实测均为 1.08；封顶项由 `artifactNextLevelGain` 的 `capped` 与「只涨被动」文案接管。

**附注（代码注释，不是界面）**：`core/combat.ts:170-196` 新注释说「无论是否传 rules，
都从浅拷贝开始……都拷贝顶层与 mods」，但 rules 分支里
`mods: rules.playerExtraMods ? mergeAdd(...) : pSnap.mods` 在**没有** `playerExtraMods`
时仍是入参引用。当前 combat 没有写 `mods` 的点，故不产生 B78 回归；只是注释比代码满，
将来谁在战斗里写一次 `snap.mods` 就会重新漏出去。建议把该分支也改成
`mergeAdd(pSnap.mods, rules.playerExtraMods ?? {})`，或把注释收窄。

## 二十九、可执行最小复现

以下探针按上一轮的隔离副本核法运行（`git archive HEAD` + 软链 `node_modules`），
跑完即删。R1 / R2 / R3 已分别落成 `fatePreview.spec` 与 `consumableBuffCap.spec`
里的判据（见 §32）；下面是各探针的**用例体**，共用 import 与
`beforeEach(resetPinia)` 在前，每条只需外层补一个 `it(...)` 即可原样运行。

```ts
import { beforeEach, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { usePlayerStore } from "@/stores/player";
import { useCultivationStore } from "@/stores/cultivation";
import { useInventoryStore } from "@/stores/inventory";
import { useEndgameStore } from "@/stores/endgame";
import { CELESTIAL_WORLDS } from "@/data/endgame";
import { petDef } from "@/data/pets";
import { previewFight } from "@/core/expedition";
import { whatIfEquip } from "@/core/lab";
import { buffStackHints } from "@/core/engineBuffs";
import { characterModifierDesk } from "@/ui/characterDesk";
import { buildPlayerSnap } from "@/core/playerSnap";
import { modOf } from "@/core/statsCalc";
import { celestialFoeCaliber, worldFoeSnap } from "@/core/gauntlet";
import { resolveCombat } from "@/core/combat";
import { rng, RandomService, mulberry32 } from "@/utils/random";
beforeEach(resetPinia);
```

### R1（真缺陷 1）：天机报 35%，带命中的实战只剩 11%

```ts
const player = usePlayerStore();
const cult = useCultivationStore();
const inv = useInventoryStore();
const endgame = useEndgameStore();
player.major = 20;
endgame.daoPath = "fate";
cult.learn("x_lingzhao");
cult.toggleSub("x_lingzhao", 3);
inv.artifacts = [{ defId: "af_xingpan", level: 0 }] as never;
inv.equippedArtifacts = ["af_xingpan"];
inv.items = [
  { uid: "acc-r", templateId: "r_xuanxu", quality: "divine", tier: 24, level: 0, affixes: [] },
  { uid: "acc-h", templateId: "h_shenguang", quality: "divine", tier: 15, level: 0, affixes: [] },
] as never;
inv.equip("acc-r", "ring");
inv.equip("acc-h", "head");

const world = CELESTIAL_WORLDS.find((w) => w.id === "wuxiang")!;
const pv = previewFight(world.foes[0]!, undefined, new RandomService(mulberry32(1)), {
  worldId: "wuxiang", pactId: null, gateId: null,
})!;
expect(pv.skillLines.find((l) => l.includes("闪避"))).toContain("35%");

const acc = modOf(player.celestialStats.mods, "accuracy");
const { ref, judgement } = celestialFoeCaliber(player.major, player.celestialStats.mods, world.anchorTier);
const foe = worldFoeSnap(world.foes[0]!, ref, 1, judgement);
const snap = buildPlayerSnap(true);
const rr = new RandomService(mulberry32(424242));
let attacks = 0, dodges = 0;
for (let i = 0; i < 300; i += 1) {
  const res = resolveCombat({ ...snap }, { ...foe }, rr);
  dodges += res.stats.enemy.dodges;
  attacks += res.stats.enemy.hitsLanded + res.stats.enemy.missedHits;
}
expect(acc).toBeCloseTo(0.2403, 3);       // 实测
expect(dodges / attacks).toBeLessThan(0.2); // 实测 0.1132
```

对照（把命中源全删）：界面仍 35%，300 场实测 33.44%——所以差的不是随机，是命中这一项。

### R2（真缺陷 2）：弹窗 33%，人物页 27.2%

```ts
const player = usePlayerStore();
const cult = useCultivationStore();
const inv = useInventoryStore();
player.major = 8;
cult.addBuff("buff_huxin", Date.now());
cult.addBuff("buff_shenwei", Date.now());
inv.items = [
  { uid: "dr-body", templateId: "b_zifu", quality: "divine", tier: 32, level: 0,
    affixes: [{ id: "red3", roll: 1 }] },
  { uid: "dr-head", templateId: "h_yunshenkui", quality: "divine", tier: 27, level: 0,
    affixes: [{ id: "red3", roll: 1 }] },
] as never;
inv.equip("dr-body", "body");
inv.equip("dr-head", "head");

const dialog = buffStackHints({ damageReduction: 0.15 }, cult.buffMods)
  .find((r) => r.key === "damageReduction")!;
const page = player.finalStats.breakdown
  .find((r) => r.name === "丹药与增益")!.mods.damageReduction!;
expect(dialog.total).toBeCloseTo(0.33, 10);       // 实测
expect(page).toBeCloseTo(0.2716, 3);              // 实测
expect(player.finalStats.mods.damageReduction).toBeCloseTo(0.642, 6);
```

修速变体（200 道果 + `retreat` / `buff_hundun` / `buff_yufeng` / `buff_xingchi`）：
弹窗 3.65、人物页 3.0867、面板 6.1161、`isSoftCapped` 为 false。

### R3（边界 1）：预览推进全局 rng，改写下一战

```ts
const player = usePlayerStore();
const endgame = useEndgameStore();
player.major = 20;
endgame.daoPath = "fate";
const world = CELESTIAL_WORLDS.find((w) => w.id === "wuxiang")!;
const { ref, judgement } = celestialFoeCaliber(player.major, player.celestialStats.mods, world.anchorTier);
const foe = worldFoeSnap(world.foes[0]!, ref, 1, judgement);
const snap = buildPlayerSnap(true);
const rngMod = rng as unknown as { rand: () => number };
const saved = rngMod.rand;
const run = (preview: boolean): string => {
  const stream = mulberry32(20261214);
  rngMod.rand = () => stream();
  try {
    if (preview)
      previewFight(world.foes[0]!, undefined, undefined, {
        worldId: "wuxiang", pactId: null, gateId: null,
      });
    const r = resolveCombat({ ...snap }, { ...foe }, rng);
    return JSON.stringify({ rounds: r.rounds, win: r.win, stats: r.stats.player });
  } finally {
    rngMod.rand = saved;
  }
};
expect(run(true)).not.toBe(run(false));  // 实测 12 回合 vs 13 回合
```

### R4（边界 2）：同一只灵兽，相伴 3.75% / 未相伴 5%

```ts
player.major = 8;
player.petId = "pet_yueying";
inv.items = [
  { uid: "d1", templateId: "bo_xuanxu", quality: "divine", tier: 24, level: 0, affixes: [] },
  { uid: "d2", templateId: "b_shenying", quality: "divine", tier: 15, level: 0, affixes: [] },
] as never;
inv.equip("d1", "boots");
inv.equip("d2", "body");
const active = player.finalStats.breakdown.find((r) => r.name === "灵兽")!.mods.dodgeRate!;
expect(active).toBeCloseTo(0.0375, 10);           // 实测
expect(petDef("pet_yueying")!.mods.dodgeRate).toBe(0.05);
```

### R5（边界 3）：推演 +2.0%，真换装 +0.8%

在 R2 的减伤夹具上再加一件候选：

```ts
const candidate = {
  uid: "cand-body", templateId: "b_hundunyi", quality: "divine" as const,
  tier: 31, level: 0, affixes: [{ id: "red3", roll: 1 }],
};
inv.items = [...inv.items, candidate] as never;
const reported = whatIfEquip("cand-body")!
  .modChanges.find((c) => c.label === "伤害减免")!.delta;
const before = player.finalStats.mods.damageReduction!;
inv.equip("cand-body", "body");
const after = player.finalStats.mods.damageReduction!;
expect(reported).toBeCloseTo(0.02, 10);   // 实测
expect(after - before).toBeCloseTo(0.008, 10);
```

### R6（误报）：道果另乘可见

```ts
player.major = 8;
player.reincarnation.daoFruit = 30;
const stats = player.finalStats;
const rows = characterModifierDesk(stats.mods, stats.breakdown).flatMap((g) => g.rows);
for (const key of ["attackPct", "defensePct", "maxHpPct"] as const) {
  expect(rows.find((r) => r.key === key)?.hasOnTop).toBe(true);
}
expect(stats.breakdown.some((r) => r.name === "道果(攻防血)" && r.onTop)).toBe(true);
```

这一条与 26.1 / 26.2 一样，跑在真 Pinia 上；不是构造「不存在的档」，只设了
`daoFruit` 与真实装备模板（`b_zifu` / `h_yunshenkui` / `b_hundunyi` 都存在于
`data/equipment.ts`）。

## 三十、运行结果

```text
探针（隔离副本，真 Pinia + 纯函数）
  audit4Probe.spec.ts            7 passed（A/B/C/D/E/F 六组）
  audit4Probe2.spec.ts           3 passed（G/H/A 对照）
相关 spec（隔离副本，13 文件）     99 passed
  含 softCapVisibility / characterDesk / statBreakdown / fatePreview /
  expeditionPrep / trialForecast / consumableBuffCap / mechanismVisibility /
  artifactEffects / equipSet / resilience / playerMatchup / tripViability
F77–F79/B78/B79 fuzz（4 文件）     33 passed
  combatSkillHitFuzz 10 · equipSetHookFuzz 9 ·
  pillBatchOverflowFuzz 8 · combatStateMachineFuzz 6
type-check（隔离副本）             ./node_modules/.bin/vue-tsc -b → exit 0
```

隔离副本的核法（避共享工作区，也不写共享 `node_modules` 的增量缓存）：

```bash
rm -rf /tmp/xian-audit4 && mkdir -p /tmp/xian-audit4
git archive HEAD | tar -x -C /tmp/xian-audit4
ln -s /workspace/xian/node_modules /tmp/xian-audit4/node_modules
cd /tmp/xian-audit4
# 写入探针 → vp test run <探针> → 删除探针 → 跑上述 spec 与 vue-tsc
```

修复后的运行结果见 §32.3；未跑全量 `vp test`；未提交 git。

## 三十一、范围证据

- 审计阶段只读产品源码；修复阶段按 Lead 授权改了 7 个文件（§32），
  写入均限于本轮授权范围；未提交 git。
- 隔离副本取自 HEAD，并行任务在共享工作区里新增的 3 个未提交 fuzz spec
  （`forgeBuildingPillAccountFuzz` / `petTalentStatFuzz` / `weatherTribulationCycleFuzz`）
  未纳入副本、未改动——本轮 spec 计数以副本里的 HEAD 为准。
- 新登记的真缺陷只有 2 条（26.1、26.2），都在隔离副本里用真 Pinia / 真实数据模板复现；
  边界 4 条（27.1–27.4）与误报 3 条（28.1–28.3）均已写清依据。
- F77–F79 / B78 / B79 的界面复核结论：无过时文案；F77 文案与 `setHookMods` 一致，
  F79 只改结算、B78 无界面读数、B79 只改韧性采样。
- 上一轮的边界 19.1–19.4 与两处注释漂移（`TitlesView.vue:802` 的 0/42、
  `qualityPeak.ts` 的四类）维持原状，本轮未重复登记。
- 文中 `foo.ts:123` 形式的引用已按当前 HEAD `9dcf4aa2` 核对；行号随提交会漂，
  以函数名与注释原文为准。
- 26.1 / 26.2 / 27.1 已修（§32）；灵兽册口径、天机推演差量、修炼速度 5.0 软阈值
  三条仍只登记，未动产品。

## 三十二、第四轮修复落地（Lead 授权）

授权修复 26.1 / 26.2 / 27.1；27.2 / 27.3 / 27.4 三条边界维持只登记。判据先落、
旧实现跑红，再改产品；没有新增 spec 文件（spec 计数不变）。

### 32.1 改了什么

| 文件 | 改动 |
| --- | --- |
| `src/core/combat.ts` | 新增 `DODGE_CAP = 0.95`、`netDodgeChance(defenderMods, attackerMods)`、`dodgeChanceWithRules(defender, attacker, rules)`；`strike` 改读 `netDodgeChance`。封顶理由从 `strike` 挪到常量上，公式只剩一处。 |
| `src/core/expedition.ts` | `previewFight` 的 `rand` 参数改为可选；新增 `previewRngFor(signature)`（`hashSeed` → `mulberry32`）与 `previewSignature`（玩家快照、敌人快照、规则、run 层数 / 携带气血 / 剑意层数 / 契约 / 门 / 封印词条、节点 id 都进签名）。闪避行改读 `dodgeChanceWithRules(foe, snap, fightRules)`，并印出「基础 X% / 你的命中抵掉 Y%」。 |
| `src/core/engineBuffs.ts` | 新增 `buffContributionHints(own, breakdown)`：从 `finalStats.breakdown` 找「丹药与增益」行，再交给 `buffStackHints`；读不到就返回空，不退回 `buffMods`。 |
| `src/components/cultivation/BuffDialog.vue` | 「现效合计」改读 `buffContributionHints`（`finalStats.breakdown`），不再读 `cultivation.buffMods`；注释同步改写。 |
| `src/utils/random.ts` | 新增 `hashSeed(text)`（FNV-1a）；秘境与远征天机两处预览流共用这一份，免得两边哈希各演化一步。 |
| `src/core/secretRealm.ts` | `previewRngFor` 改读 `hashSeed`；因 FNV-1a 逐字节处理，拼成一条再哈希与分次混入是同一串数，既有秘境预览读数不变（`secretPreviewFuzz` / `secretRealm.spec` 全绿）。 |

### 32.2 玩家可见的读数变化

```text
天机透视（命中 24.03%）
  修前：身法诡谲,闪避约 35%
  修后：身法诡谲,闪避约 11%(基础 35%,你的命中抵掉 24%)
  真实无相天原形 + 天机道规则(+6% 闪避)：基础 41% → 闪避约 17%
  —— 规则加的那 6% 也进读数了，不再只读数据表裸值。

丹药弹窗「现效合计」
  两条减伤丹 + 两件减伤甲：33.0% → 27.16%（= 人物页「丹药与增益」行）
  修速软顶（200 道果 + 四味）：365.0% → 308.7%（面板总值 611.6% 不变）

天机预览
  不再读/推进全局 rng：同状态两次预览同读数；
  「先开出行窗 / 直接打」在同一实战种子下战报逐字一致。
```

### 32.3 RED → GREEN 与注入

RED（HEAD `9dcf4aa2` 副本 + 新判据）：

```text
fatePreview.spec        2 failed / 4 passed
  · 闪避行仍印 35%（应为 11%）
  · 预览推进全局 rng：calls = 576（应 0）
consumableBuffCap.spec  3 failed / 10 passed
  · buffContributionHints is not a function
```

GREEN（修复后）：

```text
fatePreview.spec              6 passed
consumableBuffCap.spec       13 passed
dodgeCap.spec                 3 passed
相关 spec（22 文件）         239 passed
  含 combat / mechanismVisibility / buffLifecycleFuzz / statBreakdown /
  softCapVisibility / characterDesk / artifactEffects / equipSet / resilience /
  playerMatchup / trialForecast / engineParity / secretRealm / secretPreviewFuzz /
  F77–F79 / B78–B79 fuzz
预览消费方（5 文件）         124 passed
  daoPathCoverage 9 · shapeFamilyLaws 13 · badSaveWorldResidual · saveEnvelopeShapeFuzz 13 ·
  dataTextAudit 87
导出/守卫（3 文件）           18 passed
  deadExportAudit · tautologyGuard · dataIntegrity
type-check（vue-tsc -b）      exit 0
vp lint（9 文件）             0 warning / 0 error
vp fmt --check（9 文件）      通过
docs-check（干净副本）        通过（1118 / 1038；25 份文档 388 命令 / 804 路径 /
                              434 spec 引用）
```

三次故障注入（在修复后的副本上逐次还原旧实现，跑相关判据）：

```text
BuffDialog 改回 buffStackHints(def.mods, cultivation.buffMods)  → 1 failed（源码判据）
previewFight 的流改回 rand ?? rng                                → 1 failed（calls ≠ 0）
闪避行改回裸 baseDodge                                            → 1 failed（期望 11%，实得 35%）
```

### 32.4 判据入库

- `src/core/fatePreview.spec.ts` +2 条：净闪避 35%−24%→11%（含真实无相天 41%→17% 与
  「天机道 +6% 也并入」）、预览不读不推进实战 rng（同状态两次一致 + 有/无预览同种子战报一致）。
- `src/core/consumableBuffCap.spec.ts` +3 条：纯 `buffContributionHints`（含读不到不出）、
  减伤丹 27.16%（不是 33%）、修速软顶 308.7%（不是 365%），并钉 BuffDialog 的接线源码。
- `src/core/dodgeCap.spec.ts`：改读 `DODGE_CAP` 与 `netDodgeChance` 函数体（不再扫裸字面量），
  另加净闪避的归零 / 95% 封顶两档。

### 32.5 仍登记 / 范围

- 27.2（灵兽册相伴行 effective / 未相伴 base）、27.3（天机推演「主要变化」是快照差量）、
  27.4（修炼速度 5.0 软阈值不在「软」标记机制内）**未动产品**。
- B78 注释与 rules 分支 `mods` 仍是入参引用（无写入点，非回归）维持附注，未改。
- 产品改动 9 个文件（6 源码 + 3 判据），无新增 spec 文件；未提交 git；未跑全量 `vp test`。
- 共享工作区此刻的 `docs-check` 会因并行任务新增的 3 个未提交 spec 报 README 计数不符
  （1121/1041 vs 1118/1038）；干净副本（HEAD + 本轮 10 个文件）的 `docs-check` 通过。
- 共享工作区里并行任务改的 `invariants.md` / `property-tests.md` 与本轮无关，未碰。

---

# 第五轮：按钮可点性 / 禁用原因 / 提示文案 vs core / store（HEAD `4b70e94b`）

第五轮只读审计：把 36 个 `.vue` 里的 76 个 `:disabled` 模板绑定逐个对到它
`@click` 的 core / store 前置，再核对两件事 —— 灰着的时候有没有把「差多少 / 为何不可」
说出来，以及亮着的按钮按下去会不会被 core 拒。另有 4 处 `:disabled` 是 CSS 伪类
（`BondDialog` / `RebirthDialog` ×2 / `CreateView`），不计入绑定数。

编号先澄清：**F80–F83 不存在**。仓里只有 F77–F79 与 B77–B83
（见 `property-tests.md:6007` 起的登记表），故第三项按实际编号核到 F77–F79 / B77–B83。

审计阶段**未改产品源码**；下面两条真缺陷随后按 Lead 授权修复（落地与验证见
§42），其余边界只登记。审计探针与 type-check 都跑在 `git archive HEAD` 的隔离副本里。

## 三十三、结论摘要（第五轮）

| 判定 | 数量 | 条目 |
| --- | ---: | --- |
| 真缺陷（新，已按 Lead 授权修，见 §42） | 2 | 天道变数「应 战」不查道途，亮着按下去必被拒；封存灰钮的 `title` 把**总价**印成「尚差」 |
| 边界（只登记） | 3 | 远征启程 / 虚界再窥同样只在点击后 toast；词条转移「同时封存」勾选灰时无一句原因；既有：逆旅契禁物 + F78 满积余硬置灰复核 |
| 误报排除 | 5 类 | 悬赏交货门与短差同源；B81/B82/B83 的界面提示准确；F77/F79/B77/B78/B79 无过时文案；功法分支「出手必中」是风味；两处「灰而少一句」的写法可接受 |
| 逐一对齐 | 其余 | 其余绑定（含道源短差、建筑、灵脉、功法、丹炉、弟子、器魂等）与 core 前置一致 |

## 三十四、口径与覆盖

```text
grep ':disabled' src/**/*.vue                 80 行命中
  其中 CSS 伪类 .foo:disabled                 4 行（BondDialog / RebirthDialog×2 / CreateView）
  模板绑定（button / input）                  76 个，分布 36 个 .vue
```

判定分四档：

```text
已对齐   灰的条件 ⊆ core 拒绝条件，且灰时给出差额 / 原因（或结构性边界自明）
真缺陷   亮着必被拒（可点性漏检），或「尚差」的数字与结算不同源
边界     可点但被拒有明确 toast、无资源损失；或灰态原因在近处可读，但不在按钮上
误报     看着像缺口，查过之后不成立（本轮 5 类，逐条给依据）
```

## 三十五、审计表（76 个绑定）

`灰时提示` 一列只记「按钮自身或紧邻一行」给出的东西；`动作` 一列写的是真正会拒绝
的那个函数，不是按钮名字。

| # | 位置 | :disabled 门 | 动作 / core 前置 | 灰时提示 | 判定 |
| ---: | --- | --- | --- | --- | --- |
| 1 | `EventDialog.vue:128` | `!row.available` | `choiceAvailable` ↔ `choiceUnavailableReason`（`eventEngine.ts:255-279`） | `row.blocked` 行内印「尚差 N 石 / 尚差 N 境」 | 一致 |
| 2 | `SecretRealmCard.vue:176` | `!canPay(r)` | `enterSecretRealm` 同一份 `entryCostOf`（`secretRealm.ts:154-174`） | `payText` 报「尚差 N 石 / 道源」并给补法 | 一致 |
| 3 | `ExpeditionPanel.vue:225`、`:308` | 远征在途 ∨ 道源短 > 0 | `openPrep` 只开准备窗；真正的门在 `:502` | 尚差 N 道源 | 一致（门与 `openPrep` 无拒绝臂） |
| 4 | `ExpeditionPanel.vue:319`、`:333` | `voidRerollShort > 0` | `rerollVoidWorld` 还要道途 + 虚界非在途（`expedition.ts:721-731`） | 尚差 N 道源 | **边界 37.1** |
| 5 | `ExpeditionPanel.vue:502` | 道源短 > 0 | `startWorldExpedition` 还要 `endgame.daoPath`（`expedition.ts:360-363`） | 尚差 N 道源 | **边界 37.1** |
| 6 | `FurnaceDialog.vue:31` | `furnacePreview <= 0` | `furnaceConvert` 同一 `floor(have/per)`（`endgameService.ts:81-101`） | 按钮自己写「→ 0 道源」 | 一致 |
| 7 | `FurnaceDialog.vue:73` | `stoneShort > 0` | `furnaceConvertStone` 的 `spendStone`；差额走 `subClamp` | 尚差 N 石 | 一致 |
| 8 | `FurnaceDialog.vue:88` | `daoShort > 0` | `condenseDaoFruit` 的 `spendDaoSource(100)` | 尚差 N 道源 | 一致 |
| 9 | `MarksPanel.vue:141` | `rewriteShort > 0` | `rewriteMark` 的 `spendDaoSource`；另两条 null 路不可达 | 尚差 N 道源 | 一致 |
| 10 | `TrialPanel.vue:30` | 今日已成 ∨ 道源短 > 0 | `undertakeDaily` 同一 `dailyDoneDay` + 门票；未择道途时 `daily` 本身为 null（`CelestialView.vue:529`） | 今日已成 / 尚差 N 道源 | 一致 |
| 11 | `TrialPanel.vue:90` | `mutationDaoShort > 0` | `challengeMutation` 还要 `endgame.daoPath`（`expedition.ts:662-667`） | 尚差 N 道源；无「先择道途」 | **真缺陷 36.1** |
| 12 | `TrialPanel.vue:253` | 未择道途 ∨ 道源短 | `challengeTrial` 同一 daoPath + 门票（`endgameService.ts:449-459`） | 先择道途 / 尚差 N 道源 | 一致 |
| 13 | `TrialPanel.vue:392` | 未选且已满 3 条 | `toggleDraftMutator` 同一上限 | 行上「已选 N」+ `title` 写「已选满」 | 一致（结构性） |
| 14 | `TrialPanel.vue:446`、`:457` | 第一步 / 末一步 | `shiftChallengeStep` 自夹 0..N-1 | `aria-label` 上下程 | 一致（结构性） |
| 15 | `TrialPanel.vue:506` | 未择道途 ∨ 未受约 ∨ 道源短 | `undertakeChallenge` 同一三条件（`challenge.ts:151-158`） | 先择道途 / 尚差 N；不可立时 verdict 块给原因 | 一致 |
| 16 | `BondDialog.vue:171` | `!p.preview` | `chooseBondEvent` 走同一 `previewBondChoice`（`daoluService.ts:574-583`）；事件区在 fallen / departed 时不渲染 | 无（不可达） | 一致 |
| 17 | `RebirthDialog.vue:313` | `!canRebirth` | `prepareReincarnation` 无拒绝臂；门槛只在 `MANUAL_REBIRTH_MIN_MAJOR` | 尚差 N 境 + 门槛句 | 一致 |
| 18 | `RebirthDialog.vue:339` | `!canSignLifeTrial` | `signLifeTrial` 同一三条件（`lifeTrialService.ts:103-114` / `:122-149`） | 尚差 N 道果 / 此生已签 | 一致 |
| 19 | `ReincarnationDialog.vue:746` | `confirmGate.disabled` | `reincarnationConfirmGate` 同一份（天赋已选数） | 上方 gate 句 + `aria-live` + 按钮小字 | 一致 |
| 20 | `BreakthroughCard.vue:230` | `!prepCanPill` | `prepareBreakthrough('pill')` 的 `hasStone` | 聚气丹 · 尚差 N 石 | 一致 |
| 21 | `BreakthroughCard.vue:250` | `!btInfo.ready` | `attemptBreakthrough` 的 `breakthroughInfo` 同一份 | 按钮文案即 `reason`；灵气不足另给短差与 ETA | 一致 |
| 22 | `GongfaDialog.vue:217` | `isMain` | `setMain` 幂等 | 主修中 | 一致（结构性） |
| 23 | `GongfaDialog.vue:222` | `subFull` | `toggleSub` 的辅修席上限 | 辅修席满（N 席） | 一致 |
| 24 | `GongfaDialog.vue:229`、`:264` | `!upAffordable` | `upgradeGongfa` / `upgradeGongfaAll` 的 `hasSmall` 双账 | 尚差 N 悟道点 · 残页 | 一致 |
| 25 | `GongfaSection.vue:234` | `!canComprehend` | `comprehendGongfa` 的残页 + 池非空（`gongfaService.ts:118-140`） | 尚差 N 残页 / 此境功法已尽 | 一致 |
| 26 | `BuildingLedgerRow.vue:79`、`:138` | `!info.canUpgrade` | `buildingUpgradeInfo` 已把资源 / 洞府辖限 / 顶层并进同一 `reason` | 按钮文案即 `info.reason`；另给洞府还差几级 | 一致 |
| 27 | `VeinInvestCard.vue:21`、`:59` | `!canInvest` | `investVein` / `investVeinBatch` 的未开放 / 单脉满 / 总容量 / 灵石 | 已满 / 总容量已满 / 尚差 N 石 | 一致 |
| 28 | `VeinInvestCard.vue:80` | `!canSwitchTo` | `switchMainVein` 的未开放 / 已是主脉 / 灵石 | 改立主脉 · 尚差 N 石 | 一致 |
| 29 | `AffixTransferPanel.vue:270` | `c.block !== null` | `targetBlock` 同一份 | 行内「已有更高 / 需 ≥ N 品」 | 一致 |
| 30 | `AffixTransferPanel.vue:351` | `!l.check.ok` | `planTransfer` 同一份 | `transferBlockText` 行内 | 一致 |
| 31 | `AffixTransferPanel.vue:378` | `!plan.canSeal` | `planTransfer.canSeal = sealFee !== null`（`affixTransfer.ts:255`） | 无（只有「同时封存」四字） | **边界 37.2** |
| 32 | `AffixTransferPanel.vue:399` | `!affordable` | `transferAffix` 同一 `planTransfer` + `transferShort` | 尚差 灵石 / 器灵尘 / 「任选一处落位」 | 一致 |
| 33 | `EquipDecomposePanel.vue:57` | 佩戴中 ∨ 已锁 | `decomposeEquipment` 不查这两项，三处界面入口都先拦（`property-tests.md:957` 已登记不可达） | `title` + `aria-label` 写原因；同帖另有「本槽在佩 / 已锁」 | 一致（见 38.5） |
| 34 | `EquipReforgePanel.vue:272` | `!reforgeAffordable` | `reforgeEquipment` 的器灵尘 + 灵石；`reforgeCost` 为 null 时无按钮 | 尚差 器灵尘 / 灵石 | 一致 |
| 35 | `EquipReforgePanel.vue:434` | 无目标 ∨ 目标不可达 ∨ 付不起 | `autoReforge` 的同一停因（`target` / `broke` / `unreachable`） | `title` 三臂 + 预算总账 + 尚差行 | 一致 |
| 36 | `EquipSealPanel.vue:59` | `!sealAffordable` | `sealAffix` 的 `sealCost` + `hasStone` | `title` 写「尚差 N 灵石」但 N = **总价** | **真缺陷 36.2**；页脚另给真差额 |
| 37 | `EquipUpgradePanel.vue:121` | `!upAffordable` | `upgradeEquipmentAll` 的器灵尘 + 灵石 | 尚差行只列真短项；按钮报档数与停因 | 一致 |
| 38 | `EquipmentDetailDialog.vue:327` | 已佩且行囊满 | `unequip` 的 `bagFull` | 行内「行囊已满 · 尚差 1 格」 | 一致 |
| 39 | `EquipmentDetailDialog.vue:336` | `!upAffordable` | `upgradeEquipment` 同一 `equipUpgradeCost` | `title` 给**真**差额（`upShortText`） | 一致 |
| 40 | `ArtifactPanel.vue:231` | `!row.upAffordable` | `upgradeArtifact` 的悟道点 + 灵石 | 尚差行只列真短项 | 一致 |
| 41 | `BrewingDialog.vue:415`、`:424` | 缺草 ∨ 缺石 | `craftPill` / `craftPillBatch` 的 `hasHerbs(品阶)` + `hasStone` | `shortText` 并列两缺 + 灵草坊入口 | 一致 |
| 42 | `DismantleDialog.vue:55` | 0 件 | `batchDecompose` 只拆已勾档 | 上方逐档「现存 0 件」 | 一致（结构性） |
| 43 | `DismantleDialog.vue:121`、`:132` | 下限 ≤ 0 / ≥ 32 | `bumpMinTier` 自夹 0..32 | 加减号 + `aria-label` | 一致（结构性） |
| 44 | `HerbShopDialog.vue:49`、`:56` | 付不起单株 / 十株 | `buyHerbs` 的 `hasStone(单价 × N)` | 尚差 N 石 / 尚差 N 石 · 买十株 | 一致 |
| 45 | `SlotCandidatesDialog.vue:103` | 行囊满 | `unequip` 的 `bagFull` | 文本「行囊满」+ `title` / `aria-label` 写尚差 1 格 | 一致 |
| 46 | `OpeningPact.vue:85` | `!agreed` | `confirmPact` 同一 `agreed` | 勾选提示「勾选并同意后，署印键可用」 | 一致 |
| 47 | `ApprenticeView.vue:475` | 席位满 ∨ 灵石短 | `stores/apprentice.ts:250-265` 的 `recruit`：槽位 + `spendStone(收徒价)` | 已收满 N/N / 尚差 N 石 | 一致 |
| 48 | `ApprenticeView.vue:522` | `!hasIdle` | `doDispatchAll` 的闲置数（同一 `pulse.idle`） | 候差已空 / 待收徒；另有「最近归来」 | 一致 |
| 49 | `BuildView.vue:281`、`:424` | `loadoutsFull` | `captureLoadout` 的 `MAX_LOADOUTS`（`loadoutService.ts:33-42`） | 快照已满（N/N）+ 先删一套 | 一致 |
| 50 | `CreateView.vue:129` | 鉴定中 ∨ 额度尽 | `reroll` 同一 `spendCreateReroll` | 逆天改命（额度已尽） | 一致 |
| 51 | `CreateView.vue:154` | `starting` | `begin` 同一 `starting` | 「灵 根 鉴 定 中……」 | 一致（结构性） |
| 52 | `CultivationView.vue:295` | `!repair.affordable` | `repairWithQi`；读数由 `qiRepairView` 给 | 灵气不足（需 N）+ 短差与 ETA | 一致 |
| 53 | `CultivationView.vue:318` | `!face.canFace` | `faceWallWithQi`；`faceWallView` 同一 `canFace` | 按钮下方给 `face.reason` | 一致 |
| 54 | `CultivationView.vue:476` | `overflow === full` | `usePill` 在 full 仍成功（F78 硬置灰），见 37.3 | 行内「已顶」 | 边界（既有 19.1） |
| 55 | `InventoryView.vue:160` | 无更高战力 | `wearEquipBest` 的同一 plan | 「已无可换之器」+ 空态解释只比真实战力 | 一致 |
| 56 | `InventoryView.vue:615`、`:622` | `currentPillOverflow === full` | `usePill` / `usePillBatch`（同 37.3） | `currentPillHint` 写「这一颗将白费」 | 边界（既有 19.1） |
| 57 | `MarketView.vue:772` | 已售 ∨ 行囊满 ∨ 灵石短 | `market.buy` 同一四拒（另有 `expired` 换榜竞态） | 已售 / 行囊已满 / 尚差 N 石 | 一致（换榜竞态既有） |
| 58 | `MarketView.vue:966` | 已交 ∨ 不齐 | `bounty.claim` 同一 `bountyStatus`（另有 `expired`） | 行内 `bountyShort`（三种悬赏各一条） | 一致（见 38.1） |
| 59 | `MarketView.vue:1195`、`:1210` | 草 / 铁短 > 0 | `sellMaterial` 的 `spendHerbsAll`（Σ 五档）/ `hasSmall("ore")` | 尚差 N 灵草 / N 玄铁 | 一致（第二轮修的跨档门复跑） |
| 60 | `MortalWorldView.vue:86` | `!canRerollWorld` | `rerollWorldByFruit` 的 busy / 道果短 | 「· 历练中 · 尚差 N 枚」 | 一致 |
| 61 | `RealmCodexView.vue:384` | `askDisabled` | `askDivination` 的已在卜 + 悟道点 | 「卦在身，待其自过」/「尚差 N 悟道点」 | 一致 |
| 62 | `SettingsView.vue:594` | `tooNew` ∨ 缺关键片 | `confirmImport` 与 `inspectImportText` 同一份 | 按钮文案 + 上方底细区逐条点名 | 一致 |
| 63 | `SoulsView.vue:439` | `slotsFull` | `wearSoul` 的 `SOUL_SLOTS` | 「槽已满」；章头给 N/N 席 | 一致 |
| 64 | `SoulsView.vue:577` | `!canAffordRefine` | `refineEquipment` 的道源；行本身已过滤锁定 / 佩戴 / 无词条（`soulService.ts:19-55`） | 章头 + 凝炼台「尚差 N 道源可开一炉」 | 一致 |

## 三十六、真缺陷（新，已按 Lead 授权修复，见 §42）

### 36.1 天道变数「应 战」不查道途 —— 亮着按下去必被拒

**入口。** `TrialPanel.vue:88-97`：

```text
:disabled="mutationDaoShort > 0"                 ← 只查道源
按钮文案：尚差 N 道源 / 应 战(道源 15)          ← 没有「先择道途」这一支
```

**结算侧。** `core/expedition.ts:662-667`：

```text
if (!endgameUnlocked() || !endgame.daoPath) {
  notify("先择道途,方可应变数", "warn");
  return null;
}
```

**为什么说这是漏检，而不是有意设计。** 同一面版另外两条动作入口与一处按钮读法都把道途写进去了：

```text
TrialPanel.vue:253  :disabled="!endgame.daoPath || daoEntryShort(selectedTrial.entryCost) > 0"
TrialPanel.vue:506  :disabled="!endgame.daoPath || !challengeVerdict?.ok || challengeDaoShort > 0"
TrialPanel.vue:692  trialActionLabel：未择道途时写「先择道途」
```

而今日天道之所以不需要这一条，是因为 `daily` 本身只在有 daoPath 时生成
（`CelestialView.vue:529`）—— 变数没有这层上游闸。

**可达性。**

```text
天界页在 endgameUnlocked（major ≥ 9）即开（CelestialView.vue:526）
页签全部渲染，未择道途也可切到试炼册（celestialLead 只是把「去看」指向道途）
「窥探变数」→ rollMutators 无 daoPath 门（expedition.ts:645-654）→ 变数三条亮出
「应 战」此时可点 → 必收「先择道途,方可应变数」
```

**实测（真 Pinia）。** `major = 9`、`daoPath = null`、`daoSource = 1000`：
`challengeMutation([MUTATORS[0].id])` 返回 `null`，toast 正是那句
「先择道途,方可应变数」，`daoSource` 仍是 1000（拒绝发生在扣费之前）。

**影响与分级。** 无资源损失，点下去有明确 toast；但按钮在按之前公然写着
「应 战（道源 15）」，而同屏另两条动作入口（试炼 / 挑战书）都履行了「不可行要置灰、把原因写在按钮上」
（AGENTS「决策信息完整」）。属**低危真缺陷**（可点性漏检，不是结算错），
与第二轮登记的弃器契/断粮契边界同形，但这里多一条「同屏双重标准」。

**修法（已落地，见 §42.1）。** 两处最小改：`:disabled` 加 `!endgame.daoPath ||`；
文案补一支 `v-if="!endgame.daoPath"` →「先择道途」，与 253 / 506 完全同形。

### 36.2 封存灰钮的 `title` 把总价印成「尚差」

**入口。** `EquipSealPanel.vue:31` / `:33-35` / `:59` / `:61`：

```text
sealCostVal  = sealCost(inst)                                  ← 封存一次的总价
sealAffordable = sealCostVal !== null && resources.hasStone(sealCostVal)
:disabled="!sealAffordable"
:title="sealAffordable ? undefined : `尚差 ${formatGN(sealCostVal ?? 0)} 灵石`"
```

`title` 里的 `sealCostVal` 是**完整价**，不是「持有与总价之差」。同一弹窗的页脚
（`EquipReforgePanel` 那一段）走的是另一份正确口径：

```text
EquipReforgePanel.vue:87-89   sealShortfall = toNum(subClamp(sealCostVal, resources.spiritStone))
EquipReforgePanel.vue:297-299 封存尚差 {{ formatGN(sealShortfall) }} 灵石
```

两块面板**同时渲染**在器评帖里（`EquipmentDetailDialog.vue:148` 与 `:236`），
于是同一屏出现两个互相打架的数。更直接的旁证是 `EquipmentDetailDialog.vue:513`
的注释 ——「与 `EquipSealPanel` 的封存钮同一写法：能付就不显示 title，付不起才报」——
而那一处 `upShortText` 算的正是真差额。**注释说同源，实现是总价。**

**实测（真 Pinia + `sealCost`/`subClamp`）。** 3 阶珍品、3 条词条：

```text
sealCost            866.4 石（封存一次的总价）
spiritStone         846.4 石（只差 20）
真差额              20
title 印出          尚差 866 灵石      ← formatGN(866.4) = "866"
页脚印出            封存尚差 20 灵石
```

持有为 0 时两处恰好相等，所以只有「部分持有」时才显形；持有越多，`title` 越夸大。

**为什么判据没红。** `core/shortfallDisclosure.spec.ts` 是结构性判据：它只要求
资源型 `:disabled` 的按钮在 ±2000 字窗口里出现 `title=` / `尚差` 等字样，
不核数字。此处 `title` 恰好在，故一直绿 —— 这条缺口正好落在它声明的盲区里。

**影响与分级。** 玩家可见，但只在 hover 提示里；页脚是正确的，所以不是结算错、
不误导出价，只是同一屏两本账。属**低危真缺陷（文案数字）**，与第三轮修过的
「尚差 … 0」同一族。

**修法（已落地，见 §42.1）。** 两个面板的封存短差都改读 `forgeShortfall`
（与强化 / 重铸 / 法宝短差同一个纯函数），title 印 `formatGN(sealShortfall)`；
封存钮与页脚从此同读一份，不再一处总价一处差额。回归按
「总价 866.4 / 持有 846.4 → 尚差 20」钉住，见 §42.2。

## 三十七、边界（只登记）

### 37.1 远征启程 / 虚界再窥：未择道途时也是「点了才说」

与 36.1 同形，但这三处是**新登记边界**而非真缺陷：动作在拒绝前不扣费，
toast 明确，且没有「同屏双重标准」的旁证（整个远征面板都不查道途）。

```text
ExpeditionPanel.vue:502  :disabled="expeditionEntryShort > 0" → depart
                         startWorldExpedition 还要求 endgame.daoPath（expedition.ts:360-363）
ExpeditionPanel.vue:319  :disabled="voidRerollShort > 0"        → rerollVoidWorld
ExpeditionPanel.vue:333  同上
                         rerollVoidWorld 还要求 daoPath + 虚界非在途（expedition.ts:721-731）
```

实测（真 Pinia，major = 9、无道途、1000 道源）：`startWorldExpedition(...)` 返回
`null`、`rerollVoidWorld()` 返回 `false`，两处都不扣道源。按第二轮对弃器契/断粮契
的同一把尺，登记为边界；是否补置灰，交 Lead 与产品决定。

同族顺带核到、**未**登记的：`RetreatCard.vue:32` 的「闭 关」无 `:disabled`，
而 `startRetreat` 在历练途中会拒（`earlyGameService.ts:235-242`，toast
「你正在历练途中,先了结眼下这一程」）。同属「可点但会拒、无损失」，一并说明，
不单列计数。

### 37.2 词条转移「同时封存」：灰着但不说为什么

`AffixTransferPanel.vue:378` 的勾选只写 `:disabled="!plan.canSeal"`。`canSeal`
是 `planTransfer` 的 `sealFee !== null`（`affixTransfer.ts:255`）—— 目标件已封满
（`sealCapacity = affixes.length - 1`）时必为 false。旁边只有「同时封存(重铸不移)」
与「顶替已封存条，新条自动沿用封存」，没有一句说「已封满 / 已无可封位」。

纯函数实测：源件 1 条、目标件 3 条且已封 2 条（换掉未封存那一格）→
`planTransfer(..., replaceId="crit2", seal=false).ok === true` 而
`plan.canSeal === false`。勾选灰着，玩家只看到它不能按。登记为边界（勾选不是按钮，
影响小；若 Lead 觉得该说，可加一行 `v-if="!plan.canSeal"` 的原因）。

### 37.3 既有边界复核：逆旅契禁物 + F78 满积余硬置灰

第二/三轮登记的边界仍在，本轮复核未松动，也不重复计数：

```text
弃器契  ArtifactPanel.vue:220-227「祭炼随身」无 :disabled；
        click 才走 lifeTrialBansItem("artifact")（:549）→ toast
断粮契  InventoryView.vue:612-626「服 用 / 连服」只按 overflow 置灰；
        CultivationView.vue:471-482「快捷丹」只按 overflow 置灰；
        usePill 在扣药前拒（pillService.ts:85-90）；
        usePillBatch 的禁令臂报的是「本世契下不得服丹」，不是「丹药不足」（:181-183）
F78     满积余仍硬置灰（CultivationView.vue:476、InventoryView.vue:615/622），
        而 usePill 在 full 仍成功并 track("pillsUsed")（pillService.ts:150-156），
        d_pill 日课读它 —— 仍只在点击/换丹时才解开（19.1 的边界原样）
```

实测（真 Pinia，签 `tr_duanliang`）：`lifeTrialBansItem("pill") === true`，
`usePill(pill.id)` 返回 `false`、toast「本世契下不得服丹」、库存 1 → 1 未被白扣。
三个入口的灰态来源仍只有 overflow。**新增观察**：修行页「快捷丹」也是禁令可点的
第三条入口（第二轮只点名了法宝与行囊两处），若将来补置灰要一起补。

## 三十八、误报排除

### 38.1 悬赏「交货」的置灰门与短差同源

`MarketView.vue:966` 的 `!bountyReady(o)` 读 `bountyStatus(...).ready`
（`:559-561`），同屏三个 kind 各有一条 `bountyShort(o)` 行（`:935` / `:942` / `:949`），
值是同一 `shortText`（`marketOverview.ts:22-73`）。按钮自身写「交货」不是缺文案 ——
行上紧挨着已经写了「需 30 灵草，缺 19」/「缺一件 ≥N 阶兵刃」。
`claim` 的 `expired` / 换板竞态属第三轮已登记的 19.3，不重复。

### 38.2 B81 / B82 / B83 修完后的界面提示仍准确

```text
B81  末境夹取在 tribulationTargetMajor（tribulationDecision.ts:666-682）；
     BreakthroughCard 三处到顶闸：tribPlan（:417-419）、nextTribPreview（:435-444）、
     waitPayoff（:482）；实测 {major:20,isMajorStep:true} → 20，没有 21 境
B82  setPet 未拥有时返回原因（player.ts:645-663）；TitlesView 只给 row.owned
     的灵兽挂「唤来 / 暂别」（:498-503），row.owned 来自 quests.collections.pet；
     实测未收录 → 返回「尚未与它结缘 —— 先让它愿意追随你」，petId 不动
B83  planEquipmentUpgradeAll 零资源时 ended:"unchanged"（forge.ts:126）；
     EquipUpgradePanel 的「连强料尽」只在 upAffordable 时出现（:59、:126-131），
     付不起时按钮文案退回「连强到顶」；实测 0 尘 0 石 → count 0 / unchanged
```

### 38.3 F77 / F79 / B77 / B78 / B79 没有过时界面文案

```text
F77  data/equipSets.ts:98「开战即凝一层本源盾…」↔ setHookMods（equipSet.ts:51-56）；
     `EquipmentDetailDialog.vue:156` 原样印 effectDesc；equipSetPromiseHonestyResidual 绿
F79  战斗 / 技能 / 情报文案里没有「必中」承诺；产品文案中唯一一条是功法分支
     「犀照」的风味句（见 38.4）；combatSkillHitFuzz 绿
B77 / B78  只改战斗内结算，没有界面读数
B79  BuildView.vue:185 / :219-220 的「只报方向 / 每类各打 N 场估算」仍与
     逐场浅克隆的实现一致
```

### 38.4 功法分支「出手必中」是风味，不是机制承诺

`data/gongfaBranches.ts:394` 的「犀照」写「灵犀愈明,出手必中」，而 mods 是
`{ critRate: 0.035, critDamage: 0.12 }`，没有 `accuracy`。看着像 F77 那类
「承诺战斗里没有的机制」；查文件头（`:20-30`）后判定不成立：这一栏的 desc 明写是
「长在功法自己的性子上」的写作，同表还有「甲不能御」（实际只是 8% 破甲）这类
夸张句。故**误报**（若 Lead 想收紧文案，只需改这一句，不动数据）。

### 38.5 两处「灰而少一句」的既有写法可接受

```text
TrialPanel.vue:504-512  「立 约」在未验约时置灰，按钮只写「立 约(道源 15)」；
                        但章头 fact 写「待验约」（:718-719），旁边就是「验 约」，
                        不可立时 verdict 块会写原因（:499）—— 不是无因的灰
EquipDecomposePanel.vue:55-62  垃圾桶图标灰时，title 与 aria-label 都写了
                        「佩戴中,卸下后再分解 / 已锁定,解锁后再分解」，同帖又显示
                        「本槽在佩 / 已锁」；移动端没有 hover 是这类图标的通用代价，
                        不单列为缺陷（若要更稳，可把原因挪成屏读文本）
```

## 三十九、可执行最小复现

探针跑在 `git archive HEAD` 的隔离副本（`/tmp/xian-audit5`，软链共享
`node_modules`），跑完即删；`vue-tsc -b` 在副本里连同探针一起过。下面 R1 / R2
写全 import，R3–R6 只列新增依赖（`beforeEach(resetPinia)` 与上一层共用）。

### R1（真缺陷 36.1）：无道途时变数必被拒

```ts
import { resetPinia } from "@/test/specKit";
import { readSource } from "@/test/readSource";
import { useUiStore } from "@/stores/ui";
import { usePlayerStore } from "@/stores/player";
import { useEndgameStore } from "@/stores/endgame";
import { MUTATORS } from "@/data/mutators";
import { challengeMutation } from "@/core/expedition";

resetPinia();
useUiStore();
usePlayerStore().major = 9;
const endgame = useEndgameStore();
endgame.daoPath = null;
endgame.daoSource = 1000;
expect(challengeMutation([MUTATORS[0]!.id])).toBeNull();
expect(useUiStore().toasts.at(-1)?.text).toBe("先择道途,方可应变数");
expect(endgame.daoSource).toBe(1000);

const trial = readSource("src/components/celestial/TrialPanel.vue");
expect(trial).toContain(':disabled="mutationDaoShort > 0"');
expect(trial).toContain(':disabled="!endgame.daoPath || daoEntryShort(selectedTrial.entryCost) > 0"');
expect(trial).not.toContain(':disabled="!endgame.daoPath || mutationDaoShort > 0"');
```

### R2（真缺陷 36.2）：title 报总价、页脚报真差

```ts
import { resetPinia } from "@/test/specKit";
import { readSource } from "@/test/readSource";
import { useUiStore } from "@/stores/ui";
import { usePlayerStore } from "@/stores/player";
import { useInventoryStore } from "@/stores/inventory";
import { useResourcesStore } from "@/stores/resources";
import { sealCost } from "@/core/reforge";
import { gn, subClamp, toNum } from "@/utils/gnum";

resetPinia();
useUiStore();
usePlayerStore().major = 3;
const inv = useInventoryStore();
const res = useResourcesStore();
const inst = { uid: "seal-probe", templateId: "w_zhuqing", quality: "excellent" as const,
  tier: 3, level: 0,
  affixes: [{ id: "atk1", roll: 0.5 }, { id: "def1", roll: 0.5 }, { id: "hp1", roll: 0.5 }] };
inv.items = [inst] as never;
const cost = sealCost(inst)!;                 // 866.4
res.spiritStone = subClamp(cost, gn(20));     // 846.4
expect(toNum(subClamp(cost, res.spiritStone))).toBeCloseTo(20, 6);
expect(toNum(cost)).toBeGreaterThan(20);

expect(readSource("src/components/equipment/EquipSealPanel.vue"))
  .toContain("尚差 ${formatGN(sealCostVal ?? 0)} 灵石");
expect(readSource("src/components/equipment/EquipReforgePanel.vue"))
  .toContain("封存尚差 {{ formatGN(sealShortfall) }} 灵石");
```

### R3（边界 37.1）：启程 / 再窥先扣费后拒绝吗？不是

```ts
resetPinia();
useUiStore();
usePlayerStore().major = 9;
const endgame = useEndgameStore();
endgame.daoPath = null;
endgame.daoSource = 1000;
expect(startWorldExpedition(CELESTIAL_WORLDS[0]!.id, null)).toBeNull();
expect(rerollVoidWorld()).toBe(false);
expect(endgame.daoSource).toBe(1000);
const exp = readSource("src/components/celestial/ExpeditionPanel.vue");
expect(exp).toContain(':disabled="expeditionEntryShort > 0"');
expect(exp).toContain(':disabled="voidRerollShort > 0"');
expect(exp).not.toContain(':disabled="!endgame.daoPath');
```

### R4（边界 37.2）：目标封满时勾选 `canSeal === false`

```ts
import { planTransfer } from "@/core/affixTransfer";
const base = { tier: 3, level: 0, quality: "divine" as const };
const source = { ...base, uid: "s", templateId: "w_zhuqing",
  affixes: [{ id: "atk2", roll: 0.5 }] };
const target = { ...base, uid: "t", templateId: "w_zhuqing",
  affixes: [{ id: "def2", roll: 0.5 }, { id: "hp2", roll: 0.5 }, { id: "crit2", roll: 0.5 }],
  sealedAffixIds: ["def2", "hp2"] };
const check = planTransfer(source, target, "atk2", "crit2", false);
expect(check.ok).toBe(true);
expect(check.ok && check.plan.canSeal).toBe(false);   // 3 条里已封 2 条
expect(readSource("src/components/equipment/AffixTransferPanel.vue"))
  .toContain(':disabled="!plan.canSeal"');
```

### R5（边界 37.3 复核）：签断粮契后 `usePill` 拒服且不白扣

```ts
resetPinia();
useUiStore();
const player = usePlayerStore();
const inv = useInventoryStore();
const pill = PILLS.find((p) => p.kind === "buff")!;
inv.addPill(pill.id, 1);
player.setLifeTrial({ trialId: "tr_duanliang", at: Date.now(), paid: 36 });
expect(lifeTrialBansItem("pill")).toBe(true);
expect(usePill(pill.id)).toBe(false);
expect(useUiStore().toasts.at(-1)?.text).toBe("本世契下不得服丹");
expect(inv.pills[pill.id]).toBe(1);
expect(readSource("src/views/InventoryView.vue"))
  .toContain(':disabled="currentPillOverflow === \'full\'"');
expect(readSource("src/views/CultivationView.vue"))
  .toContain(':disabled="p.overflow === \'full\'"');
```

### R6（误报 38.2 / 38.4）：B81 / B82 / B83 与分支风味

```ts
import { tribulationTargetMajor } from "@/core/tribulationDecision";
import { planEquipmentUpgradeAll } from "@/core/forge";
import { GONGFA_BRANCHES } from "@/data/gongfaBranches";
import { useQuestsStore } from "@/stores/quests";
import { gn } from "@/utils/gnum";

resetPinia();
useUiStore();
usePlayerStore().major = 0;
useResourcesStore().dust = 0;
useResourcesStore().spiritStone = gn(0);
useInventoryStore().items = [
  { uid: "u0", templateId: "w_zhuqing", quality: "mortal", tier: 1, level: 0, affixes: [] },
] as never;
expect(tribulationTargetMajor({ major: 20, isMajorStep: true })).toBe(20);
// 0 尘 0 石、1 阶凡品 0 级 → 一步走不了，末因是 unchanged 而不是 broke
expect(planEquipmentUpgradeAll("u0")!.ended).toBe("unchanged");
// 未收录的灵兽拒绝并返回原因
useQuestsStore().collections = { pet: [] } as never;
expect(usePlayerStore().setPet("pet_yueying")).toBe("尚未与它结缘 —— 先让它愿意追随你");
// 「出手必中」的分支没有任何命中词条 —— 是风味
expect(GONGFA_BRANCHES.find((b) => b.id === "b_lingxi_zhao")!.mods)
  .toEqual({ critRate: 0.035, critDamage: 0.12 });
```

## 四十、运行结果

```text
审计探针（隔离副本，真 Pinia + 纯函数）        10 passed
相关 spec 第一批（17 文件）                    149 passed
  celestialDesk / expedition / expeditionPrep / reforge / reforgeAuto /
  shortfallDisclosure / shortfallText / pillBanWiring /
  tribTargetMajorSingleSource / tribulationTopTargetResidual /
  forgeUpgradeEndReasonResidual / petSetOwnershipResidual /
  trialForecast / pillBatchOverflowFuzz / affixTransferText /
  lifeTrialService / trialItemBind
uiLayering（1 文件）                           256 passed
第二批（10 文件，F77–F79 / B77–B80）           67 passed
  equipSet / equipSetHookFuzz / equipSetPromiseHonestyResidual /
  fatePreview / consumableBuffCap / breakthroughFlow /
  combatSkillHitFuzz / combatStateMachineFuzz / resilience /
  samsaraStageNonFiniteResidual
隔离副本 vue-tsc -b（含探针）                  exit 0
```

没有跑全量 `vp test`；探针文件不入库，跑完已删。修复阶段的运行（RED→GREEN、
旧实现注入、lint / fmt）见 §42.3。

## 四十一、范围证据

- **审计阶段**本文件之外没有新增 / 修改 `src/`、`packages/`、`scripts/`
  （`git status --porcelain` 在写报告前为空）；**修复阶段**按 Lead 授权改了
  4 个产品文件与 2 个既有判据（明细见 §42.1），没有碰并行任务的文件。
  当前改动只有本文件 + 这 6 个代码文件。未提交 git。
- 审计阶段先读完前四轮报告（`copy-vs-settlement.md` 1502 行）再动手；本轮的
  36.1 / 36.2 与二/三轮登记的条目无重复（逐个 grep 过旧报告）。
- 36.1 / 36.2 已按 Lead 授权修，修法与 253 / 506、页脚 `forgeShortfall` 同源；
  回归落在两个既有 spec 文件（各 +1 条，不新增 spec 文件），先 RED 后 GREEN，
  并各做一次旧实现注入（见 §42.2）。
- 探针全部在 `/tmp/xian-audit5`（HEAD 归档 + 软链 node_modules）里跑；
  type-check 也在副本里跑，没有写共享 `node_modules` 的增量缓存。
- 未在浏览器里跑点击路径：本轮判定是「模板表达式 × core 前置」的源码级审计 +
  10 条真 Pinia 探针，不是真浏览器行为验证；`layout-check` / `ui-smoke` 未跑。

## 四十二、第五轮修复落地（Lead 授权）

Lead 授权修 36.1 / 36.2；边界 37.1–37.3 与弃器 / 断粮契入口继续只登记，
本轮没有碰。修复先落判据（RED），再改产品（GREEN），最后各做一次旧实现注入。

### 42.1 改了什么

| 文件 | 改动 |
| --- | --- |
| `src/components/celestial/TrialPanel.vue` | 变数「应 战」的 `:disabled` 补 `!endgame.daoPath`；文案补「先择道途」一支，与试炼（`:253`）/挑战书（`:506`）同形 |
| `src/components/equipment/EquipSealPanel.vue` | 新增 `sealShortfall`，用 `forgeShortfall` 算真缺口；`title` 改印它，不再印 `sealCostVal` 总价 |
| `src/components/equipment/EquipReforgePanel.vue` | 页脚 `sealShortfall` 改用同一个 `forgeShortfall`（删掉本地 `toNum(subClamp(...))`），两处从此同读一份；同步清掉不再使用的 import |
| `src/components/equipment/EquipmentDetailDialog.vue` | `upShortText` 的注释改写：两边都报 `forgeShortfall` 真缺口，不再留下「同一写法」却各算一份的反向注释 |
| `src/ui/celestialDesk.spec.ts` | +1 条：无道途时变数按钮置灰、文案「先择道途」、`challengeMutation` 拒绝且不扣道源 |
| `src/ui/inventoryDesk.spec.ts` | +1 条：夹具总价 866.4 / 持有 846.4 → 真差 20；title 读 `sealShortfall`、旧总价写法退场、页脚同读 `forgeShortfall` |

没有新增 spec 文件，spec 计数不变。

### 42.2 RED → GREEN 与旧实现注入

```text
RED（HEAD 产品 + 新判据，隔离副本）
  celestialDesk.spec.ts   1 failed / 17 passed
    · 「变数入口也要查道途」—— 旧行只有 mutationDaoShort
  inventoryDesk.spec.ts   1 failed / 13 passed
    · 「title 报 sealShortfall,不再印总价」

GREEN（修复后）
  两个文件                32 passed（+2 条）

注入 1（TrialPanel 的 disabled 改回只查 mutationDaoShort）
  celestialDesk.spec.ts   1 failed / 17 passed —— 同一断言红
注入 2（EquipSealPanel 的 title 改回 formatGN(sealCostVal ?? 0)）
  inventoryDesk.spec.ts   1 failed / 13 passed —— title 断言红
恢复后                    32 passed
```

### 42.3 运行结果（修复阶段，隔离副本）

```text
新增判据 + 直接相关（13 文件）           400 passed
  celestialDesk / inventoryDesk / shortfallDisclosure / reforge / reforgeAuto /
  reforgeSealFuzz / affixTransfer / useAffixTransfer / expedition / expeditionPrep /
  singleSourceAudit / deadExportAudit / uiLayering
vue-tsc -b                               exit 0
vp lint（6 个改动文件）                   0 warning / 0 error
vp fmt --check（6 个改动文件）             1 个既有漂移（见下）；本轮改动行无格式问题
rumdl check（本报告）                     0 issue
docs-check（隔离副本）                    通过（412 命令 / 826 路径 / 442 spec 引用）
```

**fmt 的既有漂移。** `EquipReforgePanel.vue` 在当前全局 vp / oxfmt 下会对
`:336-340` 一处既有的 `<span>` 折行报格式漂移。把 **HEAD 版本**的同一文件放进
隔离副本单独跑 `vp fmt --check` 也 exit 1（同一处），故不是本次改动引入。
按「不做无关格式化」保持原样；本轮新增/改动的块不在漂移处（对修复版跑
`vp fmt` 的 diff 只碰那一处既有 span，没碰 §42.1 的改动）。

### 42.4 范围与遗留

- 产品改动 4 个文件（`TrialPanel` / `EquipSealPanel` / `EquipReforgePanel` /
  `EquipmentDetailDialog` 的注释），判据为 2 个既有文件各 +1 条；无新增 spec 文件。
- 边界 37.1–37.3 与弃器 / 断粮契入口仍未动产品，维持登记。
- 未跑全量 `vp test`、未跑浏览器门（`layout-check` / `ui-smoke`）；未提交 git。

# 第六轮：toast / 回执文案 vs 实际动作结果（HEAD `3dced07d`）

本轮先只读审计「toast/回执说的数」与「结算真正发生的数」，把聚合入口逐个摊开；
两处真缺陷与一处文案边界经 Lead 授权修复，B16 的回执面只登记。
审计阶段未改产品；修复阶段的改动见 §50。

## 四十三、结论摘要（第六轮）

| 判定 | 数量 | 条目 |
| --- | ---: | --- |
| 真缺陷（已修，Lead 授权） | 2 | 镇压「物产/时」在线逐拍恒为 0（§46.1）；悬赏逐单交货 / 贡器交付成交无回执（§46.2） |
| 边界（只登记） | 1 | B16 一键领取：换版后回执照旧板累加，数额与实收不一致（§47.2） |
| 已登记形状的新读数（随修） | 1 | 自动重铸「目标已在身上」仍以「洗出」报 0 次（§47.1，已按授权改文案） |
| 误报排除 | 7 类 | 连强 / 连投 / 连升 / 连炼 / 连服 / 一键分解 / 智能收纳 / 一键派发 / 一键换装 / 一键领取的枚数与数额、灵草坊 ×10 购价、悬赏单行短差、任务与日课回执（§48） |

## 四十四、口径与覆盖

审计的比对对象是「回执说的数」与「同一动作在结算里发生的数」，不是文案好不好读。

```text
口径    每条 toast/notify 取它的数额来源；再在 store/core 里找同一动作的
        入账点。两处不是同一个数（或一处根本没发生）就是候选。
覆盖    src/ 下 230 处 notify / ui.toast（含 66 处 success 级）；逐类核了
        12 个聚合入口与 8 个单件入口，重点全在 §45 表里。
方法    ① 回执文案 → 数额变量 → 结算入账（同源？）
        ② 聚合入口 → 逐笔返回值 → 合计（与回执的合计同源？）
        ③ 真 Pinia 探针（临时 spec，跑完即删）量「回执 vs 账上增量」
不变量  失败 toast 不动账、成交 toast 有话说、数额 = 实际增量、不重复发。
```

## 四十五、审计表

| # | 入口（file:line） | 回执说的 | 结算真源 | 判定 |
| ---: | --- | --- | --- | --- |
| 1 | 连强 `forge.ts:222` / 面板 `EquipUpgradePanel.vue:64` | 连强至 +N，料尽止 | 逐级 `applyOneUpgrade`，`inst.level` 现读 | ✓ 同源 |
| 2 | 连投 `veinService.ts:94-120` | 连投 N 点，耗 X 灵石 | `count` 与 `stone` 都是逐点实扣累计 | ✓ 同源 |
| 3 | 建筑连升 `buildingService.ts:198-232` | 连升 N 级 → L 级 · 石 · 铁 | 级差读 store 前后、石铁为逐级实扣和 | ✓ 同源 |
| 4 | 连炼 `pillService.ts:344-375` | 连炼 N 炉，得 M 枚，成 X / 败 Y | 逐炉 `craftPill` 返回值累计（含双成） | ✓ 同源（`pillBatch.spec` 14 条守） |
| 5 | 连服 `pillService.ts:189-232` | 连服 N 枚，灵气 +实收 | 逐枚 `usePill` 实收，白费枚数逐枚记账（F78） | ✓ 同源（`pillBatch.spec`） |
| 6 | 一键分解 `forge.ts:325-330` | 已分解 N 件，得尘 X · 退石 Y | `decomposeBatch` 逐件实际 `salvageOf` | ✓ 同源 |
| 7 | 智能收纳 `DismantleDialog.vue:341-352` | 收纳 N 件，得尘 X · 退石 Y | 同上一个 `decomposeBatch` | ✓ 同源 |
| 8 | 一键派发 `ApprenticeView.vue:250-275` | N 名弟子派往「目标」 | `dispatchAllToNeed` 返回实际派出数；目标读同一份 `apprenticeDispatchPlan` | ✓ 同源 |
| 9 | 一键换装 / 穿齐共鸣 `InventoryView.vue:857-868` | 换上 N 件 | `equipAllBest` / `equipSetCombo` 返回实际 `equip` 次数 | ✓ 同源 |
| 10 | 一键领取 `MarketView.vue:429-447` | 已交货 N 单 · 得灵石 X · 悟道 +Y | N 是实际成交数；X/Y 却按**快照时旧板**的 `o.reward` 累加 | ✗ B16（§47.2，只登记） |
| 11 | 逐单交货 `MarketView.vue:402-421` | 修复前成交只有「已交」角标，无 toast | store 扣货 + 入账，值在 `slot.reward` | ✗ 真缺陷 → 已修（§46.2） |
| 12 | 贡器交付 `MarketView.vue:564-580` | 修复前成交无 toast | `claimEquip` 毁件 + 按实交之品入账 | ✗ 真缺陷 → 已修（§46.2） |
| 13 | 自动重铸 `EquipReforgePanel.vue:202-216` | 洗出「X」值 N% —— 共洗 0 次,花 0 | `autoReforge` 分文不动（`reforgeAuto.spec:62` 钉住） | ✗ 文案矛盾 → 已改文案（§47.1） |
| 14 | 镇压达成 `exploration.ts:499`、`offline.ts:657/740` | 灵石 X/时 · 物产 N/时 | 在线每拍 `floor(perHour×1/3600)` → 恒 0；离线整段才发 | ✗ 真缺陷 → 已修（§46.1） |
| 15 | 镇压收益行 `AdventureView.vue:394/1445` | 同上（同一份 `suppressRateLine`） | 同上；修复后在线逐拍与离线同量 | ✓ 随 §46.1 闭合（速率展示取整见 §51.2） |
| 16 | 寄卖自售 `market.ts:253-273` / `MarketView.vue:83`、`App.vue:427` | 「names」已自售，灵石到账 | `collectConsign` 逐笔按 `p.price` 入账、返回到期名 | ✓ 同源 |
| 17 | 灵草坊 `useHerbShop.ts:44-64` | 花 `costPerHerb×N`，得 N 株 | `buyHerbs`：`mulN(gn(price), herbs)`，无折扣通道 | ✓ 同源 |
| 18 | 逐单悬赏短差 `MarketView.vue:402-414` | 材料或丹药不足（定性的） | 置灰与短差同读 `bountyStatus`（第五轮已核） | ✓ 同源 |
| 19 | 挑战书 / 今日天道 / 变数 `challenge.ts:190-215`、`expedition.ts:700-712` | 道源 +reward / 止步第 N 战 | `addDaoSource(verdict.reward)`、`fightsWon + 1` | ✓ 同源 |
| 20 | 天道熔炉 `endgameService.ts:76-141` | X 熔作道源 +N | 先校验 `floor(have/per)`，付款金额与道源同为该数 | ✓ 同源 |
| 21 | 大道熔真 `apexCultivation.ts:49/79` | 道源 +N | `apexCultivationTick` / `apexQiTick` 的整数返回值即入账额 | ✓ 同源 |
| 22 | 器魂凝炼 `soulService.ts:22-52` | 凝作 X | 先扣道源再 `refineSoul`；失败退款；成功才毁件 | ✓ 同源 |
| 23 | 归来的弟子 `ApprenticeView.vue:60-66`、`App.vue:430` | 「X」归来，带回 … | 与派活预览同读 `apprenticeSpoils` / `apprenticeReapText` | ✓ 同源 |
| 24 | 离线归来卷轴 `offline.ts:817-843` | 逐项 +X | 全部是结算前后**账上差额**（`sub/差值`），不是再算一份 | ✓ 同源（`offlineLedger.spec` 守） |
| 25 | 任务 / 日课完成 `progress.ts:338/371` | 只说任务名 | 奖励 `grantReward(..., true)` 静默入账；奖励在面板可预读 | ✓ 不是缺陷（§48.4） |
| 26 | 面壁 / 静养 / 问卦 `faceWall.ts:207`、`qiRepair.ts:58`、`divinationService.ts:30-48` | 耗灵气 / 悟道 X | 价与扣款同读一个 `cost`；问卦先摇后扣 | ✓ 同源 |
| 27 | 词条转移 `useAffixTransfer.ts:68-100` | 已易地而至（无数额） | 全校验 → 扣费 → 写两件，失败一笔不扣 | ✓ 同源 |
| 28 | 构筑切换 `loadoutService.ts:64-130` | 已切换，N 处缺失跳过 | 缺失只数「快照有、现在没有/没学」；装配失败不谎报 | ✓ 同源 |

## 四十六、真缺陷（已按 Lead 授权修复）

### 46.1 镇压「物产/时」在线逐拍恒为 0

**承诺侧。** 三处回执同读 `suppressRateLine`（`core/suppress.ts:197`）：

```text
core/exploration.ts:499   你已彻底镇压X,此后将自动产出:{650灵石/时 · 灵草9/时}
core/offline.ts:657/740   离线里首次镇压也是同一句
AdventureView.vue:394     历练页每处镇压地界的「自动产出」行
```

**结算侧。** 在线心跳 `TICK_MS = 1000`（`data/constants.ts:27`），
`engine.ts:200` 取 `dt = (now - lastTickAt)/1000`，`engine.ts:306` 调
`settleSuppressedRegions(dt)`；而物产那一步（修复前 `suppress.ts:300`）是

```ts
const amount = Math.floor(yieldDef.perHour * hours * yieldMult); // hours = dt / 3600
```

物产 2~23/时（`YIELD_BY_TAG` 12 条 + 层级线性放大）：`perHour/3600 < 1`，
每一拍 `floor` 都是 0。灵石走 GNum 小数，逐拍能累；**只有整数物产被逐拍 floor 归零**。
超过 `OFFLINE_MIN_SECONDS = 120` 的停摆改走离线整段（`floor(perHour × 小时)`），
于是同一段时长，「开着页面」与「切走/关掉页面」两种结果。

**实测（修复前，真 Pinia；heifeng = 灵草 9/时）。**

```text
在线 3600 × 1s  灵草 0    灵石 649.8
离线 3600s      灵草 9    灵石 649.8（同一初态、同一个钟）
繁盛档速率行    715灵石/时 · 灵草10/时   而整一小时实际只有 9
```

后一行是第二个小口径分歧：速率行用 `Math.round`，结算用 `Math.floor`
（`suppress.ts:203` 对 `suppress.ts:367`）—— 同一对函数，一个报「10/时」，一个发 9。
本轮只修在线归零（余数累计同时消掉了这条：逐时累计后一小时恰为 9），
速率行本身不改（它是「每小时速率」的展示口径，见 §51 遗留）。

**修复（`core/suppress.ts:210-270`）。** 物产按**累计余数**入账：

```ts
export function yieldWithCarry(perHour, hours, mult, carry) {
  const next = Math.max(0, carry) + perHour * hours * mult;
  const amount = Math.floor(next + YIELD_EPS);   // 1e-9：只吃浮点噪声，不吃半份
  return { amount, carry: next - amount };
}
```

`settleSuppressedRegions` 按「地界|物产」保存余数（模块态 `Map`），满 1 才入账。
于是 `在线 Σ floor(perHour/3600)` 与 `离线 floor(perHour × 1)` 同量，
且不会重复发。**离线整段口径未变**：全新结算余数为 0，`floor(0 + 总量)` 与旧式
`floor(总量)` 逐位相同（`suppress.spec` 的 1h / 2h / 6h 与 `offlineCap` / `offlineLedger`
全绿）。余数为何留在内存而不进存档，写在 `suppress.ts` 的注释里：恒 <1 份，
刷新后下一段归来结算会从时间戳重算整段，最多丢不足 1 份的零头，不会重复发放。
用例隔离钩子 `resetSuppressYieldCarry()` 已登记进 `deadExportAudit.spec` 的
`SPEC_ONLY_ALLOWLIST`。

### 46.2 悬赏逐单交货 / 贡器交付成交无回执

**缺陷。** 两条成功路都只列了失败分支：

```text
MarketView.vue:402 claimBounty    insufficient / nobag / expired …… 没有 ok
MarketView.vue:564 deliverPicked  insufficient / expired          …… 没有 ok
```

逐单交货扣的是灵草 / 玄铁 / 丹药；贡器交付**销毁整件兵刃**（不可逆），
而成交那一下屏幕上只有「已交」角标与资源数字变化，没有一句「交了什么、得了什么」。
这与第 190 轮判过的「购入成功没有话」（`marketPurchaseReceipt.spec`）是同一个形状，
只是当时这条判据没抓到它。

**实测（修复前，真 Pinia）。**

```text
claimEquip 成交:装备已从行囊移除;灵石 +1871.93 · 器灵尘 +4;toast 数 0 → 0
claim(herb) 成交:赏 162 已入账;toast 数 0 → 0
```

**为什么既有判据漏了。** `core/actionReceiptSymmetry.spec` 扫「≥2 条失败码、无成功码」
的函数，两个死角同时命中：

```text
一 FAILURE_CODES 缺 insufficient / nobag —— claimBounty 只剩 expired 一条被认出，
   「≥2」前提不成立，整条被跳过；
二 函数体按「缩进后的第一个 }」切 —— claimBounty 前面有一个 if(...equip){...}，
   后面的三条码全被截断在函数体之外。
```

**修复。**

1. `stores/bounty.ts:45-58` 新增 `BountyReceipt`（`code + stone + dust + wudao`）；
   `claimWithReceipt`（`:129`）与 `claimEquipWithReceipt`（`:179`）在**同一处结算**里
   返回实际入账额；旧出口 `claim` / `claimEquip` 保留原字符串返回码（75 处调用点
   与 fuzz 不动）。
2. `MarketView.vue:411` 与 `:568` 改走带回执的出口；`ok` 分支用
   `bountyReceiptText` / `equipBountyReceiptText`（`:425` / `:434`）拼回执，
   数额只读 `r.stone / r.dust / r.wudao`，不另算、不写死。
3. `actionReceiptSymmetry.spec` 补两个死角：码表加 `insufficient / nobag /
   needsPick / claimed`；切块改为花括号配对，并加一条「嵌套块之后的分支也要读到」
   的地基（`:181-204`）。改动后全仓扫描仍为 0 条（说明此前确实只有这两处）。

## 四十七、边界（只登记 / 已按授权改文案）

### 47.1 自动重铸「目标已在身上」：0 次却以「洗出」报成功

- 服务侧是有意行为：`reforge.ts:347` 注释「装备已含目标词条:分文不动,直接收手」，
  `reforgeAuto.spec.ts:62` 用例名与断言都钉住 `stop = "target"`、`rolls = 0`。
- 修复前组件回执（`EquipReforgePanel.vue:202`）：
  `洗出「攻击」值 80% —— 共洗 0 次,花 器灵尘×0 · 灵石 0`（success）——
  一句话里既说「洗出」又说「一次没洗」。
- 可达性：`affixOptions` 取 `reforgeAffixPool`（含当前未封存词条），按钮的
  `autoReachable` 对「已在身上的目标」返回非 null，`autoAffordable` 为真即可点。
- **按 Lead 授权只改文案**：`rolls === 0` 单独一支「此器已有「X」值 N% —— 分文未动」
  （info）；真洗出来的仍报「洗出…共洗 N 次」（success）。服务侧 0 次行为一字未动。

### 47.2 B16 一键领取：换版后回执照旧板累加（只登记，未修）

B16 本身已登记（`docs/verification/property-tests.md:2125`、
`core/formal/boundaryLaws.spec.ts:19-21`：一批 N 次调用不构成原子批，第一单换版后
后续单会替玩家交掉没看过的货）。本轮补的是**回执面**：`claimAllAuto` 的合计
读的是快照时旧单的 `o.reward / o.extra`，而成交落在新板上。

实测（旧板赏格 101/102 为可辨识哨兵，新板为真实生成）：

```text
逐单结果 = 0:expired 1:ok
旧板 = 0:herb:101 / 1:ore:102 / ……        回执合计 = 102 石
新板 = 0:herb:162 / 1:ore:162 / ……        实际入账 = 162 石
```

修法仍按 B16 原建议（视图先记板引用、板一变就停），并让回执读 `claim` 的实际返回值；
两处都要动 B16 的根，故本轮**不擅自扩权**，只登记。

## 四十八、误报排除（查过，不是缺陷）

### 48.1 聚合入口的「枚数 / 数额」都是实扣累计

连强 / 连投 / 连升 / 连炼 / 连服 / 一键分解 / 智能收纳六类的回执数都取自同一次
结算的返回值或结算后的 store 读数（§45 #1–#9），不是先按展示值算好再执行。
`pillBatch.spec`（14 条）与 `loot.spec:477`（连强预览 = 实扣）已在守。

### 48.2 灵草坊 ×10 的价与结算同源

`useHerbShop.buyTen` 报 `costPerHerb × 10`，而 `buyHerbs` 收
`mulN(gn(price), herbs)`；购草没有折扣/批量价通道，两者恒等
（`herbMarketService.ts:36-40`）。

### 48.3 贡器的价签写「≥」不是写错

板上贡器酬劳印 `equipBountyReward(o.tier, 0)`（最低品质），候选行按
`equipBountyReward(it.tier, 实际品质)` 现算 —— 交哪件前先亮真价，
成交按实交结算；「≥」把差额说在前面，不是两套账。

### 48.4 任务 / 日课完成只说名字，不是漏报数额

`grantReward(def.reward, true)` 静默入账，回执只说「任务完成「X」」。
奖励在面板（首页主线 / 日课行）早已按 `rewardTextAtTier` 摊开，完成那一刻
不需要再报一遍；且它没有「承诺一个数却给另一个数」。与「获得名号」不同——
名号的加成在面板上没有位置，故成就那条 quiet=false 单独报（`grantReward` 的注释）。

### 48.5 自动重铸其余四支与实际一致

`budget` 报「连洗 N 次未撞上」并附当前一身；`broke` 报真实次数与一身；
`unreachable` 报「分文未动」；`frozen` 分「不在行囊 / 无未封存词条」。
`broke` 的 `rolls === 0` 兜底在 UI 上被 `autoAffordable` 置灰挡住，属不可达兜底，
不另算缺陷。

### 48.6 失败 toast 不动的两条路径

`MarketView.buySlot` 的 `bagfull`（`market.ts:212-226`：先预检行囊、失败再退灵石）；
`worldReroll` 的 `unavailable`（`worldReroll.ts:95-107`：先掷界、成功才扣道果）。
两条都在失败前不动账，回执「灵石已退回 / 一分未扣」与账一致。

### 48.7 连强预览 = 实扣（既有判据复核）

`planEquipmentUpgradeAll` 与 `upgradeEquipmentAll` 逐级同读 `upCost`；
`loot.spec:477` 断言「料足时预览的本轮累计恰好等于实际扣账」，本轮复跑仍绿。

## 四十九、可执行最小复现

两处真缺陷与一处文案边界现在各有一条**入库**的可执行回归；下列读数都是修复前
在真 Pinia 上量到的（临时探针 spec，跑完已删除，探针源码与运行输出格式相同）。

### R1（真缺陷 1）：在线逐拍与离线整段同量

```ts
// 修复前：onlineHerb = 0（承诺 9/时），offline 3600s = 9；灵石两边 649.8
for (let i = 0; i < 3600; i += 1) { vi.advanceTimersByTime(1000); settleSuppressedRegions(1); }
```

入库判据：`src/core/suppressOnlineYield.spec.ts`

- `在线 3600 × 1s 与离线 3600s 同为灵草 9（灵石同量）`
- `拆成 30min + 30min 也不丢余数（qingyun 3 玄铁/时）`
- `纯函数：2/时 小速率逐拍累计恰好 2，跑两小时 4（不攒成 3）`

### R2（真缺陷 2）：成交回执 = 账上增量

```ts
// 修复前：claimEquip 成交后装备没了、石 +1871.93 / 尘 +4，toast 0 → 0
const r = bounty.claimEquipWithReceipt(3, EQUIP.uid); // 修复后 code = ok
toNum(res.spiritStone) - before.stone === toNum(r.stone) && res.dust === r.dust
```

入库判据：`src/core/bountyReceipt.spec.ts`（8 条：材料 / 丹药 / 贡器三路 =
实际入账；失败回执为零、不动账；旧字符串出口不变；视图两条 ok 分支读回执）。

### R3（边界 1）：0 次命中不说「洗出」

```ts
// 修复前组件回执：洗出「攻击」值 80% —— 共洗 0 次,花 器灵尘×0 · 灵石 0
autoReforge("u1", [{ affixId: "atk1", minRoll: 0.5 }], 10)
// → { rolls: 0, stone: 0, dust: 0, stop: "target", hit: { id: "atk1", roll: 0.8 } }
```

入库判据：`src/core/reforgeWording.spec.ts`（2 条：0 次支说「此器已有…分文未动」；
真命中支仍报「洗出…共洗 N 次」）。

### R4（登记边界 B16）：一键领取的回执合计

```ts
// 旧板赏格 101/102 → 换版后 0:expired 1:ok；回执 102，实际入账 162
for (const o of oldReady) { const r = bounty.claim(o.idx); if (r === "ok") receipt += toNum(o.reward); }
```

只登记，未入库为「期望行为」判据（B16 修掉之前它必然红）。

## 五十、RED → GREEN、旧实现注入与运行结果

### 50.1 先 RED（新判据对旧实现）

```text
suppressOnlineYield.spec   2 failed / 1 passed
  · expected +0 to be 9（在线一小时拿不到物产）
  · expected 2 to be 3（分两段丢掉余数）
bountyReceipt.spec         3 failed / 5 passed（视图三条：前提 / claimBounty / deliverPicked）
actionReceiptSymmetry.spec 1 failed
  · 点名 claimBounty 只有 insufficient/nobag/expired；deliverPicked 只有 insufficient/expired
reforgeWording.spec        1 failed / 4 passed（「此器已有」不见了 → 0 次被说成「洗出」）
```

### 50.2 GREEN（修复后）

```text
suppressOnlineYield 3 passed · bountyReceipt 8 passed · reforgeWording 5 passed
actionReceiptSymmetry 4 passed（全仓 0 条只给失败发回执）
deadExportAudit 10 passed（新钩子已登记，store 新方法有人接）
```

### 50.3 旧实现注入（各做一次，改完即还原）

```text
注入 1  suppress.ts 物产改回 floor(perHour × hours × mult)
        suppressOnlineYield：2 failed / 1 passed（同一断言红，读数同 50.1）
注入 2  MarketView 两条改回 claim(...) / claimEquip(...) 且不写 ok 分支
        actionReceiptSymmetry：1 failed，点名 claimBounty + deliverPicked
        bountyReceipt：3 failed / 5 passed
注入 3  EquipReforgePanel 的 target 支改回单一「洗出」文案
        reforgeWording：1 failed / 4 passed
还原后：36 个直接相关 spec 文件（见 50.4）268 passed
```

### 50.4 门禁（本轮实际跑过的）

```text
直接相关 spec（36 文件：新增 2 + 既有 26 + meta 8）   268 passed
vue-tsc -b（bun run type-check）                      exit 0
vp lint（9 个改动文件）                                0 warning / 0 error
vp fmt --check（9 个改动文件）                         通过（2 个新/改文件曾漂移，已 fmt）
rumdl check（本报告）                                  0 issue
docs-check                                           通过（含 README / development 的 spec 数同步）
新 spec 已登记分类：testReportBalance / testSurfaceHygiene /
reportTestDecl / assertionLiveness / tautologyGuard / scanGuardMeta 等 8 个 meta 判据全绿
```

**没跑**：全量 `vp test`、浏览器门（`layout-check` / `ui-smoke`）不在本轮范围，
与任务要求一致（不跑全量、不提交 git）。

## 五十一、范围证据与遗留

### 51.1 改动清单（Lead 授权的三处 + 判据）

| 文件 | 改动 |
| --- | --- |
| `src/core/suppress.ts` | 物产按累计余数入账（`yieldWithCarry` + 模块态余数 + 测试隔离钩子），离线整段口径不变 |
| `src/stores/bounty.ts` | `BountyReceipt` + `claimWithReceipt` / `claimEquipWithReceipt`；旧字符串出口保留 |
| `src/views/MarketView.vue` | 两条成功分支补回执，数额只读 store 回执 |
| `src/components/equipment/EquipReforgePanel.vue` | 0 次命中支改「此器已有…分文未动」；服务侧行为未动 |
| `src/core/actionReceiptSymmetry.spec.ts` | 码表补 4 个失败码；函数体改花括号配对；补嵌套块地基 |
| `src/core/deadExportAudit.spec.ts` | `resetSuppressYieldCarry` 进 `SPEC_ONLY_ALLOWLIST`（写明销账条件） |
| `src/core/suppressOnlineYield.spec.ts` | 新增 3 条：在线 = 离线、拆段不丢余数、2/时 纯函数 |
| `src/core/bountyReceipt.spec.ts` | 新增 8 条：三路回执 = 实收、失败为零、视图两条成功分支读回执 |
| `src/core/reforgeWording.spec.ts` | +2 条：0 次支文案、真命中支仍报洗出与次数 |
| `README.md` / `docs/development.md` | spec 数随之更新（1132→1134、本作 1052→1054），`docs-check` 要求 |
| `scripts/test-report.mjs` | 新 spec `bountyReceipt` 登记进 Contract 分类（不登记 `test:report` 会报未分类） |
| `docs/verification/copy-vs-settlement.md` | 本节 |

产品改动 4 个文件、判据 5 个文件（含 2 个新增）、文档 3 个文件、分类脚本 1 处；
无其他顺手修改、无依赖变更。

### 51.2 遗留（未做，等下一次授权/裁决）

- B16 的回执面（§47.2）随 B16 本体一起留给视图层修：先记板引用，并让回执读
  `claim` 的返回值。当前只登记，不改。
- 镇压速率行的**展示取整**（`Math.round`）与结算（`Math.floor`）在繁盛档仍可能差 1
  （实测 10/时 vs 9/时）；本轮只修在线归零，展示口径不动 —— 它牵涉「速率该不该
  按整点报」，是产品口径，不是这次同源修复。
- 逐单交货的 `claimed / missing` 两条失败码在视图里仍静默（按钮置灰通常到不了）；
  本轮只补 Lead 授权的成功路，未扩大。
- 未跑全量 `vp test` 与浏览器门；未提交 git。

## 五十二、结论摘要（第七轮 · 空态 / 零 / 满态）

本轮只读审计：专查**空列表、零资源、满容量、满级、无道途、无伙伴**这几种边界下的
显示值与文案，并复核「0/0」「1–0」「NaN」「Infinity」「undefined」五类残留。
HEAD `2fa4a65f`；产品源码未改，本文件是本轮唯一的仓库改动。

| 判定 | 数量 | 条目 |
| --- | ---: | --- |
| 真缺陷（新发现，**已按 Lead 授权修复**，见 §61） | 3 | ① 灵兽 / 名号空态把玩家指去一个**按不动的谱**（0 只 / 0 顶时无钮可点）；② 器魂「可凝 0/0 件」；③ 坊市悬赏「可交 0 / 0 单」（章首 + 册口 + 市桥图） |
| 边界（只登记） | 3 | 0 词条装备「已封存 0/0」；满收 / 满境「余 0 只未逢 / 余 0 顶未得 / 尚余 0 境」与「尽收」同屏；满级装备的强化入口整块消失、无上限读数 |
| 误报排除 | 6 类 | 「现看 1–0」家族余下五处都有非空守卫；战斗 / 斗法录的 0/0 有「无声」分支；成就组与日课 0/0 不可达；构筑对局 0/0 不可达；NaN / Infinity 复核干净；无道途门槛是第五轮已登记边界 |

三条真缺陷都属于**同源判据缺一边**：

```text
文案 / 读数   直拼 N/M 或指一个入口        ← 没有零态分支
真值 / 控件   分母归零、按钮 v-if owned      ← 零态真的存在
```

## 五十三、口径与覆盖

扫了三类读数形态，共 158 处命中：

```text
模板里的 N/M 读数   68 处   {{ a }}/{{ b }}（含「第 N 层 / 上限」「N 席」这类）
章首 :fact 串       30 处   散 N 缕 · 凝 N/M 件 之类
字符串拼接 N/M      60 处   `${a}/${b}`（账格、步骤、进度行）
```

分母是**常量或常数表长度**的（`BUILDINGS.length`、`MAX_MARKS`、`SOUL_SLOTS`、
`BUILD_PROFILES.length` …）只抽查同源，不当边界；**分母来自运行数据**的 21 处逐条核了
「分母能不能为 0、为 0 时文案还成不成立」。另核了满态 6 处、空态入口 11 处、
加载态 3 处。

加载态只有三处，且都不涉数字：`CreateView` 的「灵 根 鉴 定 中……」、
宿主的字体浮层、`WorldTransitionVeil`（读档时立刻撤，不补旧账）。这一层无残留。

先读了档案再动手，三处已有结论全部复核过：

```text
第 2 轮（本文件 §10）   「现看 1–0」已在 InventoryView 修掉
第 164 轮（development.md:9301）空态普查：背包 / 法宝 / 灵兽 / 构筑 / 命题「这层没问题」
第 170 轮（development.md:9563）零资源 + 满背包（120 件）15 页 × NaN/undefined/Infinity 全干净
```

第 164 轮那条结论**这一轮有一处要改判**（见 §54）——它核的是「空态说没说清来源」，
没有核「这句指引指向的入口，在 0 只时是否存在」。两件事不同。

## 五十四、真缺陷 1：空态把玩家指去一个按不动的谱（灵兽 / 名号）

**灵兽。** `TitlesView.vue:344-345` 的空态写：

```text
尚无灵兽相伴
从灵兽谱唤来一只，相伴加成随即进入人物总案。
```

而「灵兽谱」里唤来钮只给**已结缘**的行（`TitlesView.vue:498` 的 `v-if="row.owned"`）；
未结缘的行是 `??? · 尚未结缘 · 来路见上方「结缘册」`，没有钮。
store 也明确拒绝：`player.ts:645-651`，`setPet` 对未拥有的灵兽返回
「尚未与它结缘 —— 先让它愿意追随你」。于是**一只未结缘**的新档读到这句指路，
照做会落空 —— 而真正的入口（历练际遇）就写在同一屏的结缘册里：
`CODEX_SOURCES.pet`（`ui/codex.ts:133`）「来源:历练际遇 —— 结缘而非猎取」。

**名号同理。** `TitlesView.vue:93-94`：

```text
尚未佩印
从名号谱里择一枚佩上，行藏只取当前这一印。
```

佩戴钮同样只给已拥有的行（`TitlesView.vue:226` 的 `v-if="row.owned"`），未获得的行只有
「名号获自「…」」与成就进度条。**一顶未得**时，谱里一枚也佩不上。
旁边「下一顶名号」面板（`TitlesView.vue:101-137`）才是此刻的正确指引。

**可达性。** 两条都在**新档第一次打开名号页**时成立：`quests.titlesOwned` 与
`quests.collections.pet` 默认都是空数组（`stores/quests.ts:63-64`；`stores/player.ts:173-174` 两个 id 默认 null），
`player.titleId / petId` 默认 null，而 `/titles` 没有任何境界门（`ui/navigation.ts`）。

**为什么第 164 轮记成「没问题」。** 那一轮把这一行列进了「空状态说得清」的表，
依据是同一屏确有「来源:历练际遇」。来源说得对，**动手指错了** ——
清零态的分支应当按「持有了没有」分开：一只都没有时该说「去历练际遇里结缘」，
已有一只但没在伴时才轮到「从灵兽谱唤来」。

**修法（已按 Lead 授权落地，见 §61）。** 只动视图空态文案，不动 `setPet` / 按钮门：

```text
灵兽  ownedPetCount === 0 → 「尚无灵兽相伴。历练际遇里可结缘一只 —— 结缘而非猎取。」
      其它                 → 原句「从灵兽谱唤来一只…」
名号  titleMeter.owned === 0 → 「尚未佩印。名号随成就而得 —— 达成后回名号谱佩上。」
      其它                   → 原句「从名号谱里择一枚佩上…」
```

`titlesDesk.spec.ts:275-296` 守的是「尚未佩印」不许在首屏说两遍，不锁这两句空态，
改文案不会红；但**要补一条判据**：空态给出的入口，在 0 持有量时必须可执行
（断言文案与 `v-if="row.owned"` 的分支同源）。

## 五十五、真缺陷 2：器魂「可凝 0/0 件」

两处直拼一个会归零的分母：

```text
SoulsView.vue:187   章首 fact   散 0 缕 · 凝 0/0 件
SoulsView.vue:788   LedgerTally  total: soulPulse.value.refinableCount → 「可凝 0/0 件」
```

`soulOverview`（`core/soulOverview.ts:69-70`）在行囊里没有可凝法器时给
`refinableCount = 0 / affordableRefines = 0`；`LedgerTally.vue:17` 的
`hasTotal = total !== ""`，**0 不是空串**，于是照样印 `/0`。

同一份余额已有三处守住了零态，只有这两处没守：

```text
SoulsView.vue:224   门径摘要   refinableCount > 0 ? N/M 件此刻可凝 : 「行囊中无可凝之器」
SoulsView.vue:503   凝炼台     <span v-if="soulPulse.refinableCount > 0">
SoulsView.vue:791   账格 detail  refinableCount > 0 ? … : 「行囊暂无带形意的法器」
```

于是同一屏上：账格说「可凝 **0/0** 件 · 行囊暂无带形意的法器」，凝炼台说
「行囊中无可凝之器」—— 后两处是人话，前一处是分式。

**可达性。** 器魂册在真仙后开启（`SoulsView.vue:300-310` 的 `UnopenedFolio`）。
开册后把最后一件可凝法器入炉（`refineEquipment` 明确「原器即毁」），或把行囊里的
法器全部上锁 / 穿上，`refinableCount` 就是 0。**这是玩到该页的玩家几乎必然经过的一态**，
不是坏档。

**修法（已按 Lead 授权落地，见 §61）。** 只改视图：章首 fact 在 `refinableCount > 0`
时拼 N/M，否则「散 N 缕 · 暂无可凝」；账格 `total` 传 `refinableCount > 0 ? refinableCount : ""`
（`LedgerTally` 的 `hasTotal` 正是按空串隐藏 `/0` 的口径，不用改组件）。

## 五十六、真缺陷 3：坊市悬赏「可交 0 / 0 单」

分母 `openBounties` 是**未交单数**，不是本期总单数：

```text
core/marketOverview.ts:93-104   if (!order.claimed) openBounties += 1;
                                claimableBounties 只数未交且交得掉的
MarketView.vue:939-940          :score-value="marketPulse.claimableBounties"
                                :score-suffix="`/ ${marketPulse.openBounties} 单`"
MarketView.vue:194              册口「赏」格 total: marketPulse.value.openBounties
MarketArcade.vue:78             市桥图「赏 {{ bounties }}/{{ bountiesTotal }}」
```

`LedgerHeader.vue:20-23,59` 的 `hasScore` 只把**空串**当「没有分数」，
`0` 照印；`LedgerTally` 同理。于是本期四单全交掉之后（`BOUNTY_SLOTS = 4`，
`data/bounty.ts:14`；刷新周期 `BOUNTY_REFRESH_SECONDS = 14400`，`:15`），
章首读作：

```text
可交 0 / 0 单    换榜 03:59:59
```

而下方「本期赏单」**还列着四单**（已交，按钮置灰「已交」）。同一个数在读者眼里
是「本期一单也没有」，与下面四行直接打架。册口与市桥图同样印 `0/0`。

**可达性。** 正常玩：攒够材料 → 逐单交 / 一键领取 → 四单全交。此后到下一次换榜
（最长 4 小时）一直停在这一态。**不是罕见边界，是每期都会经过的一段**。

**修法（已按 Lead 授权落地，见 §61）。** 三处同源：`openBounties === 0` 时章首换口为
「本榜 已交完 · 换榜后可再接」；册口「赏」格把 `total` 传空串（`LedgerTally` 以空串隐藏
分母），`detail` 说「本期已交完 · 换榜后可再接」；市桥图的「赏」caption 在
`bountiesTotal === 0` 时改「赏 已尽」。`marketDesk.spec.ts:234-243` 用正则钉住了
`score-value` + `score-suffix` 的结构，已一并更新，并补了「四单全交不印 0/0」回归。

## 五十七、边界（只登记，未改）

### 57.1 0 词条装备：「已封存 0/0」

`sealCapacity = max(0, affixes.length - 1)`（`core/reforge.ts:131-133`），
0 词条的凡品 → 上限 0；而 `reforgeCost` **明确允许**它重铸
（`reforge.ts:90-94` 的注释：0 词条不是「无重铸余地」，重铸正是让它从零出词条）。
面板 `EquipReforgePanel.vue:361` 直印 `已封存 {{ sealed }}/{{ sealCapacity(inst) }}`，
于是 0 词条装备读作「已封存 **0/0**」。

这是算术真值，不是数字错 —— 但它与本节其余几处同类，先登记：0 词条时这一格该印
「尚无可封存」而不是 `/0`。0 词条的凡品在低阶掉落里可达（`data/qualities.ts` 凡品
词条下限为 0）。

### 57.2 满收 / 满境：「余 0」与「尽收」同屏

```text
TitlesView.vue:157   名号章首   余 0 顶未得
TitlesView.vue:129   同一屏     名号尽收
TitlesView.vue:385   灵兽章首   余 0 只未逢
TitlesView.vue:363   同一屏     灵兽尽收 · 四十四只俱已结缘
RealmCodexView.vue:12-13  满级  已渡 20 境 · 脚下第 21 境 · 尚余 0 境
```

两处数字都不假（20 + 1 + 0 = 21 闭合，44 只全结缘），只是**满态措辞没换口**：
章首仍报「余 0」，紧邻的卡片已经报「尽收」。同一状态两种读法，与第 2 轮
「同一事实只说一遍」的纪律不一致。低风险，只登记。

### 57.3 满级装备：强化入口整块消失，没有上限读数

`equipUpgradeCost` 在 `inst.level >= equipLevelCap()` 时返回 null
（`core/forge.ts:34-38`），而三处 UI 都以它为门：

```text
EquipUpgradePanel.vue:70    <template v-if="inst && upCost">  ← 整块（含「强化 +N / 上限」）
EquipmentDetailDialog.vue:334  v-if="upCost"                  ← 页脚「强 化」钮
```

于是满级装备**看不到任何「已至上限」的读数** —— 名字旁只有 `+9`
（`EquipmentDetailDialog.vue:56`），没有 `/ 上限 9`。对照法宝：
`artifactLevelLabel(level)` 报「祭炼 9/9 重」（`data/artifacts.ts:964`），
满重仍有读数可看。这不是撒谎，是满态缺一句收口；且 `equipLevelCap` 会随洞府锻造
加成变化，玩家更需要看到「上限是几」。只登记。

## 五十八、误报排除（查过，不是缺陷）

### 58.1 「现看 1–0」家族：其余五处都有非空守卫

第 2 轮修的是行囊（`ui/inventoryDesk.ts` 的 `inventoryListHint`）。本轮把全仓
`现看 start+1–shown` 逐处核了一遍，其余五处都套在 `v-if` 非空里，空清单不会渲染区间：

```text
ArtifactPanel.vue:81        v-if="artifactRows.length"
MarksPanel.vue:22 / 66      v-if="endgame.marks.length"
GongfaSection.vue:105       v-if="activeGongfaItems.length"
SlotCandidatesDialog.vue:27 v-if="pickerRows.length"
AffixTransferPanel.vue:240  v-if="candidates.length"
LegacyView.vue:488 / 1002   lifePage.start > 0 / lossPage.start > 0 三元守卫
```

### 58.2 战斗日志与斗法录的 0/0：有「无声」分支

`CombatPanel.vue:256` 的 `{{ displayed }}/{{ battleLogTotal }} 行` 包在
`v-if="battleLogTotal > 0"` 里，否则印「山风掠过,四下无声」；
`GauntletPanel.vue:63/95` 的分行读数只在有战报的面板里出现，空时印「此战无录」。

### 58.3 成就组 0/0 不可达

`achievementGroups` 由 `achievementRows` 分组反推（`CollectionView.vue:691-714`），
组的总数就是行数 —— 空组不会进列表，`g.total === 0` 不可达；
模板里 `g.total > 0 ? … : 0`（`:164`）只是防御。

### 58.4 首页日课 0/0 不可达

`dailyRows` 来自 `dailyRowsOf` 的两块任务板（`engineDailies.ts:42-48`），
两块都由 `DAILY_TASKS` / `dailyTasksFor(true)` 生成、恒非空；模板另有
「今日没有排定日课」的 `v-else-if`（`HomeView.vue:346`）作兜底。

### 58.5 构筑对局 0/0 不可达

`BuildView.vue` 的「N / M 类过半」章首（`:188`）整册包在 `v-if="build"`
里（`:42`）；`build` 为 null（道途未成）时对局章节不渲染，`matchupTotal`
不可能在屏幕上取 0。

### 58.6 NaN / Infinity 复核

第 170 轮已对零资源 / 满背包 / 空档扫过 15 页。本轮复核本轮新增边界附近的三个
速率分支，都是人话而非脏值：

```text
CultivationView.vue:873   qiRegenPerSec > 0 ? ceil(short / regen) : Infinity → 上方另有分支不印
CultivationView.vue:685   速度不可用 → 不报（注释：不印 Infinity）
ui/expProgressNote.ts     两端收口：<1% 说「刚起步」、0.995~1 说「将要圆满」
```

### 58.7 无道途门槛：第五轮已登记，本轮复核仍成立

`ExpeditionPanel.vue:502` 的启程门只读 `expeditionEntryShort > 0`，
而 `startWorldExpedition` 还要 `endgame.daoPath`（`core/expedition.ts:361-364`）。
这是本文件 §37.1 的既有边界，本轮不改判、不重复登记。

## 五十九、可执行最小复现

临时探针（一条不入库的 spec，跑完即删；源码与读数如下）。
三条真缺陷与三条边界各有一条可执行复现，另两组是误报复核。

### R1（真缺陷 1）：0 只灵兽时唤不来 —— 真实 Pinia

```ts
setActivePinia(createPinia());
const player = usePlayerStore();
const quests = useQuestsStore();
expect(quests.collections.pet).toHaveLength(0);
expect(player.setPet(PETS[0].id)).toBe("尚未与它结缘 —— 先让它愿意追随你");
expect(player.petId).toBeNull();
// 源：空态文案 vs 谱里 v-if="row.owned" 的唤来钮
```

实测输出：`P1 setPet(pet_qingyu) → "尚未与它结缘 —— 先让它愿意追随你"`。

### R2（真缺陷 1 · 名号）：0 顶时佩不上

```ts
expect(quests.titlesOwned).toHaveLength(0);
expect(titleEntryState({ owned: false, worn: false }).label).toBe("未获得");
// 源：TitlesView.vue:226 佩戴钮 v-if="row.owned"
```

### R3（真缺陷 2）：可凝 0/0

```ts
const pulse = soulOverview({
  activeSouls: [], soulList: [], items: [],
  equippedUids: new Set(), daoSource: 0,
});
expect(`${pulse.affordableRefines}/${pulse.refinableCount}`).toBe("0/0");
// 源：:187 fact 与 :788 total 直拼；:224 / :503 / :791 三处另有零态分支
```

实测输出：`P3 可凝读数 → 0/0`。

### R4（真缺陷 3）：悬赏 0/0

```ts
const claimed = [0, 1, 2, 3].map((idx) => ORDER({ idx, claimed: true }));
const pulse = marketOverview([{ sold: false }], claimed, HOLDINGS, 0);
expect(`${pulse.claimableBounties} / ${pulse.openBounties}`).toBe("0 / 0");
// 源：MarketView.vue:939-940 章首、:194 册口；MarketArcade.vue:78 市桥图
```

实测输出：`P4 悬赏读数 → 可交 0 / 开单 0`。

### R5（边界 57.1）：0 词条的封存上限

```ts
const inst = { uid: "u1", templateId: "w_zidian", quality: "mortal",
               tier: 1, level: 0, affixes: [] };
expect(sealCapacity(inst)).toBe(0);
expect(reforgeCost(inst)).not.toBeNull();
```

实测输出：`P5 sealCapacity → 0 · reforgeCost → { stone: 4.8e+1, dust: 30 }`。

### R6（边界 57.2）：满级满境的余境

```ts
const overview = realmCodexOverview(
  realmCodexCurrent(MAX_MAJOR),
  realmCodexWorldRows(MAX_MAJOR),
);
expect({ position: overview.position, total: overview.total,
         remaining: overview.remaining })
  .toEqual({ position: 21, total: 21, remaining: 0 });
```

实测输出：`{ passed: 20, position: 21, total: 21, remaining: 0, worldIndex: 4 }`。

### R7（误报复核）：「现看」五处守卫与日志分支都在

```ts
// 逐条 readSource + 正则：守卫紧邻区间读数（不存在空清单拼 1–0）
```

实测 7 条误报用例全绿。

## 六十、运行结果与范围证据

### 60.1 本轮实际跑过的

```text
临时探针（14 条：三真缺陷 8 条 + 边界/满态 4 条 + 误报 2 条）  14 passed
相关既有 spec（11 文件）                                    109 passed
  titlesDesk / soulTallyFields / soulDesk / soulOverview /
  marketOverview / reforge / reforgeAuto / reforgeWording /
  marketDesk / marketShelf / realmCodexDesk
vue-tsc -b（bun run type-check）
  第一次跑时红：唯一来源是并行 shrink 任务当时留下的未跟踪临时探针
  （8 条 TS 错误全在该文件）；用排除该文件的临时 tsconfig 跑同一套检查 → exit 0。
  并行任务删掉探针后复跑整仓：exit 0（见 §61.4）。
```

### 60.2 没跑的

全量 `vp test`、浏览器门（`layout-check` / `ui-smoke`）不在本轮范围；
未提交 git。三条真缺陷当时未改产品，Lead 授权后的修复与门禁见 §61。

### 60.3 范围证据

- 审计阶段只改本文件；临时探针跑完删除，未留在仓库里。授权后的产品改动见 §61.5。
- 读过的源码面：`src/views/*`（19 个）、`src/components/**`（模板读数与空态）、
  `src/ui/{soulOverview…}`、`src/core/{soulOverview,marketOverview,reforge,realmCodex,
  suppress,engineDailies,expedition}`、`stores/{player,quests,market,bounty,inventory}`。
- 既有结论复核：本文件 §10（1–0 修复）、§35 #64（器魂门）、§37.1（无道途门）、
  `docs/development.md:9301`（164 轮空态普查）、`:9563`（170 轮坏档扫描）。

### 60.4 判据建议（已随修复同批落地，见 §61）

```text
① 空态入口可执行：0 持有量时，空态文案点名的「谱」里不得只有 v-if owned 的钮
   → titlesDesk.spec 的「名兽空态」describe（纯函数两分支 + 视图接线 + 钮守卫）
② LedgerTally / LedgerHeader 的零态：分母为 0 时不印「0/0」
   → soulTallyFields.spec 的「可凝为 0」describe（真 core 上锁态 + 两个出口 + 视图）
③ 悬赏章首 0 开单：补一条「已交完」分支
   → marketDesk.spec 的「四单全交」describe（纯函数 + 章首/册口/市桥图接线）
```

## 六十一、第七轮修复落地（Lead 授权）

三条真缺陷按 Lead 授权修掉；边界三条只登记、未动。先 RED → GREEN，每条再做一次
旧实现注入；不提交 git。

### 61.1 修了什么

| # | 位置 | 改法 | 落点 |
| ---: | --- | --- | --- |
| 1 | 灵兽 / 名号空态 | 空态按**持有量**分支：0 件时指真实入口（成就 / 历练际遇），已有但未佩 / 未在伴才读原句 | `ui/titlesDesk.ts:60-73`（`titleEmptyCopy` / `petEmptyCopy`）；`TitlesView.vue:94`、`:345` |
| 2 | 器魂「可凝 0/0」 | 章首 fact 与账格 `total` 走零态出口：可凝为 0 时只报闲置数，账格传空串由 `LedgerTally` 隐藏分母 | `ui/soulLedger.ts:31-47`；`SoulsView.vue:187`、`:789` |
| 3 | 坊市悬赏「0/0」 | 未交单归零时章首换口「本榜 已交完 · 换榜后可再接」，账格去分母、`detail` 说去路，市桥图报「赏 已尽」；数字真值（`tallyValue` / `total`）仍同源，`data-*` 落点不改语义 | `ui/marketBounty.ts:46-82`；`MarketView.vue:128`、`:200-208`、`:942-947`；`MarketArcade.vue:83` |

三处的共同口径只有一句：**读数直拼的分母会归零时，不许把 0 当分母印出去**。
第 1 条把「读者照着做」也算进同一条纪律：0 件时谱里没有钮，指过去就是一句空话。

### 61.2 先 RED（新判据对旧实现）

```text
titlesDesk.spec    5 failed / 9 passed
  · titleEmptyCopy / petEmptyCopy 尚不存在
  · 视图仍写死「从名号谱里择一枚佩上」「从灵兽谱唤来一只」
soulTallyFields.spec  import 失败（@/ui/soulLedger 尚不存在）
marketDesk.spec       import 失败（@/ui/marketBounty 尚不存在）
```

### 61.3 旧实现注入（各做一次，改完即还原）

```text
注入 1  TitlesView 两处空态改回旧句
        titlesDesk：1 failed / 13 passed（「视图把持有量喂给这两句空态」）
注入 2  SoulsView 章首 fact 与账格 total 改回直拼
        soulTallyFields：1 failed / 6 passed（「章首 fact 走零态分支」）
注入 3  MarketView 五处绑定 + 册口三字段改回直拼
        marketDesk：3 failed / 14 passed（总账/章首/零态接线）
注入 4  MarketArcade 「赏」caption 改回 N/M
        marketDesk：1 failed / 16 passed（「市桥图零开单时不再印 0/0」）
还原后：三文件 38 passed
```

### 61.4 门禁（本轮实际跑过的）

```text
三个直接相关 spec（new/改）                    38 passed
相关 spec 批（18 文件）                        18 passed / 121 passed
uiLayering.spec（视图结构）                    256 passed
vp lint（10 个改动文件）                       0 warning / 0 error
vp fmt --check（10 个改动文件）                通过（2 个文件曾漂移，已 fmt）
bun run type-check（整仓）                      exit 0（并行任务删掉临时探针后复跑）
```

并行 shrink 任务收尾时删掉了它的临时探针，整仓 `bun run type-check` 复跑 exit 0；
`testSurfaceHygiene` 也从点名变为全绿。本轮 10 个改动文件类型干净。

### 61.5 范围证据

- 产品改动 7 个文件：`ui/titlesDesk.ts`、`ui/soulLedger.ts`（新）、
  `ui/marketBounty.ts`（新）、`views/{TitlesView,SoulsView,MarketView}.vue`、
  `components/market/MarketArcade.vue` —— 其中两个是新模块。
- 判据改动 3 个文件（**扩展既有 spec，不新增 spec 文件**，故 README / development
  的 spec 数不动）：`ui/titlesDesk.spec.ts`、`ui/soulTallyFields.spec.ts`、
  `ui/marketDesk.spec.ts`（另更新了它钉住悬赏章首结构的两条正则）。
- 未改：`setPet` 的拒绝臂、`LedgerTally` / `LedgerHeader` 组件、`marketOverview`
  的结算、`soulOverview` 的判据、`v-if="row.owned"` 两处钮门 —— 修的全是呈现侧。
- 边界三条（§57）一字未动；无道途门槛（§37.1）仍只登记。
- 未提交 git；临时探针与临时 tsconfig 已删。

### 61.6 遗留

- 边界 57.1（0 词条「已封存 0/0」）与 57.2（满收「余 0」）与 57.3（满级装备
  无上限读数）仍只登记，等下一轮裁决；57.1 若要修，建议与 `sealCapacity`
  的语义一起写成「尚无可封存」，而不是在视图里再拼一个特例。
- 悬赏「四单全交」只是去掉了 0/0，没有新增「本期已尽」的空态插图 / 区块；
  正文仍列四单（已交），这是刻意的 —— 已交的单是本期回看，不是待办。
- 真浏览器门（`layout-check` 的 `[390-market]`）本轮未跑：它拿
  `data-market-chapter-value/total` 与摊面件数对账，本轮保持这两个落点为数字、
  且正常态文案逐字未变，预期不红；由 Lead 收尾时一并跑。

# 第八轮：今日天道 / 日课 / 换期与新增 UI helper 同源审计（基线 HEAD `5b51e4de`）

## 六十二、结论摘要（第八轮 · 日界与新增 helper）

本轮只读审计：专查今日天道的无题日 / 旧题拒绝 / 跨零点后的按钮、提示、朱点与总账，
日课的跨零点首笔 `track`、自动领取与全清提示，以及第七轮新增的
`ui/{marketBounty,soulLedger,titlesDesk}` 与 `composables/useToday` 的边界。
审计基线是 `5b51e4de`；产品源码未改，本文件是本任务唯一的仓库改动；不提交 git。
审计期间另一条并行任务按报备修掉了这两条真缺陷（改动非本任务所写，复核与读数见
§69.4）；§六十五与 §六十八的源码行号 / 探针读数均指基线 `5b51e4de`。

| 判定 | 数量 | 条目 |
| --- | ---: | --- |
| 真缺陷（新发现，已先报 Lead，未在本任务改产品） | 2 | ① 日课「已成」行的灵石赏格随当前境界层数漂移；② 今日天道「已成 + 道源不足」时按钮只报「尚差」、遮蔽「今日已了」 |
| 边界（只登记 / 复核） | 4 | ① 跨零点后首页日课卡在心跳换期前仍报昨日全清；② `bountyDeskFields` 把 0 张订单说成「已交完」；③ `titleEntryState` 不守拥有权（与 `petEntryState` 不对称）；④ 既有 B90 的 `useToday()` 30 秒窗口复核仍成立 |
| 误报排除 / 已守复核 | 7 类 | 无题日口径、跨日旧题拒绝、日课跨零点首笔 `track`、悬赏「已交完」正常零态、器魂零可凝、首页 / 天界 / 星图的三态一致性、`useToday` 暂停冻结语义 |

两条真缺陷的共同形状是**文案读的是「此刻」而结算发生在「那一刻」**：

```text
真缺陷 1  已入账金额 = 完成时 playerTier() 折实（progress.ts:111）
          已成行文案 = 当前 playerTier() 折实（HomeView.vue:380 + progress.ts:181）
          → 达成后再破境 / 转世，已成行的「得 灵石 X」不再是实发额
真缺陷 2  disabled = 今日已成 ∨ 道源短（TrialPanel.vue:38）
          按钮文案 = 先判道源短、再判今日已成（TrialPanel.vue:41-42）
          → 今日已完成且道源不足时只看到「尚差 15 道源」
```

## 六十三、口径与覆盖

本轮从**玩家看到的那句话**逐条回到判定 / 结算处，覆盖四块：

```text
今日天道  TrialPanel 章首 fact / 应战按钮 / 无题空态 + 候选轨迹
          CelestialView 总账试炼格 / 页签朱点 / 先手 / useToday 日号
          HomeView 门径「今日天道未做」/ dailyPending
日课      HomeView 未做叠 / 已成叠 / 进度环 / 全清印 / 今日已毕
          core/progress:checkDaily / track / rolloverDailyIfNeeded
换期      todayStr / todayNumber / dayOfLocalMs 同一本地日；
          marketBounty 的「换榜后可再接」；日课换期与周期心跳
新 helper marketBounty / soulLedger / titlesDesk / useToday 的零态与坏输入
```

真值来源只用 core 的公开函数与真 Pinia：`dailyRowsOf` / `dailyStateOf` /
`dailyCandidates` / `dailySkipNote` / `todayChallenge` / `undertakeDaily` /
`marketOverview` / `soulOverview` / `titleEntryState` / `petEntryState`。
界面判定一律回到 `.vue` 源码行，不以截图代替。

先查了前几轮档案：`dailyChallengeRollover.spec.ts`（无题日与日钟）、
`dailySettleOrder.spec.ts`（先结算再换期）、`dailyRolloverFuzz` 与
`formal/dailyRolloverLaws`（F83/F84、DR-1~DR-11）、`dailyClockLaws`（DC 组）、
`invariants.md` 第三十六至三十八组与 `property-tests.md` 第四十八至五十批。
已登记边界（B89 无题日、B90 30 秒显示延迟、B18 满级换板多一条、B20 重铸计
`upgrades`、B91 无道途静默）没有重报为新缺陷。

## 六十四、审计表

行号均按基线 `5b51e4de`（`git show HEAD:<file>`）核对；当前未提交并行改动另见 §69.4。

| # | 界面 / 读数 | 源码位置 | 判定 / 结算侧 | 结论 |
| ---: | --- | --- | --- | --- |
| 1 | 今日天道章首 fact：今日已成 / 今日待战 / 今日无题 / 待择道途 | `TrialPanel.vue:16-21` | `daily` 由 `unlocked && daoPath` 生成；未选道途与无题日分开 | 一致 |
| 2 | 今日天道 `:disabled` | `TrialPanel.vue:38` | `endgame.dailyDoneDay === daily.day \|\| challengeDaoShort > 0`，与 `undertakeDaily` 的两道门同源 | 一致 |
| 3 | 今日天道按钮文案 | `TrialPanel.vue:41-42` | 基线先判 `challengeDaoShort > 0`、后判 `dailyDoneDay === daily.day`；`undertakeDaily` 对已成日抛「今日天道已了,明日再会」 | **真缺陷 65.2** |
| 4 | 今日天道无题空态与候选轨迹 | `TrialPanel.vue:63-84`；`CelestialView.vue:542-544` | `todayChallenge` 返回 null 且已择道途 → 16 条 `dailyCandidates` 全驳回；`dailySkipNote` 为 null | 一致（R6） |
| 5 | 今日天道章首 / 卡片「赏 N」 | `TrialPanel.vue:33` | 数值取 `daily.verdict.reward`，与 `undertakeChallenge` 发赏同源；仅省略「道源」单位 | 观察（见 67.7） |
| 6 | 天界总账试炼格：今日可应 / 今日已成 / 今日无题 / 择道后开题 | `CelestialView.vue:589-593`、`:626` | `celestialOverview.dailyState` 只有 ready/done/unavailable；`unavailable` 再按 `daoPath` 分无题 / 未择道 | 一致 |
| 7 | 天界页签朱点（试炼册） | `CelestialView.vue:741-748` | `!!daily && dailyDoneDay !== daily.day`；无题 / 未择道不亮 | 一致 |
| 8 | 天界先手（今日天门） | `CelestialView.vue:642-704` | ready 报界名 / 赏 / 可行 / 掠过注记；done 报再炼去向；无题日不伪装成已做或可应 | 一致（不误报） |
| 9 | 首页门径「今日天道未做」 | `HomeView.vue:513-516`、`:436` | `major >= WORLD_BREAK_MAJOR && daoPath && !!d && dailyDoneDay !== d.day`；无题日返回 false | 一致 |
| 10 | 今日天道跨零点后 ≤30s 的旧题按钮 / 提示 / 朱点 / 总账 | `useToday.ts:32-35`；`TrialPanel.vue` / `CelestialView.vue` | 核心 `undertakeDaily` 先校验 `daily.day === todayNumber()`，返回 null、不扣不发并 toast「今日天道已换题,旧题作废」 | 既有边界 B90 复核（第九轮注：a1c46216 已把窗口收紧为一个 tick，见 §七十六第 6 条） |
| 11 | 今日天道应战按钮（跨日旧题窗口内） | `TrialPanel.vue:38-43`、`:915-918` | 旧题未完成时按钮仍可点 → 被核心拒绝；旧题已完成时按钮置灰；均为显示延迟，无资源变化 | 既有边界 B90（R7） |
| 12 | 日课「未做」叠赏格 `得 ...` | `HomeView.vue:307` | 预览取当前 `playerTier()`，完成时 `grantReward` 也用当时 `playerTier()`（`progress.ts:111`） | 一致（预览） |
| 13 | 日课「已成」叠赏格 `得 ...` | `HomeView.vue:380` | `rewardText(t.reward)` 用**此刻**层级（`progress.ts:181-183`），不是完成那一刻的实发额 | **真缺陷 65.1** |
| 14 | 日课「今日已毕 / 日课已结」印 | `HomeView.vue:262-280`、`:392-395`、`:692-693` | `dailyAllDone = dailyRows.length > 0 && dailyRows.every(r => r.done)`；`done` 来自本期 `claimed` | 一致（当日内） |
| 15 | 日课进度环 / `N/8` / 两叠行号 | `HomeView.vue:255`、`:270-276`、`:294-390`、`:706-714` | 全读 `dailyRowsOf(dailyStateOf(quests.daily), quests.counters, player.atMaxRealm)`；`ordinal` 用原始序 | 一致 |
| 16 | 日课自动领取 / 无「待领」态 | `progress.ts:355-374`、`:370` | `checkDaily` 先 `settleDailies` 再落账、`grantReward(def.reward, true)` 并发「日课已成」toast；`track` 每次都检查 | 一致（R7/既有 DR） |
| 17 | 日课跨零点首笔 `track` | `progress.ts:386-403`、`:398` | `rolloverDailyIfNeeded()` 在 `inc` 之前；基准停昨日结束计数，本次只计今日，昨日未完成不发赏 | 一致（DR-1~DR-5 / R8） |
| 18 | 首页日课卡在换期前（跨零点 ≤30s） | `HomeView.vue:687-714`（无 `today` 依赖）；`engine.ts:325-329` | `dailyRowsOf` 只读 `quests.daily`；周期换期每 30s 一次，`track` 时立即换期；换期前仍按昨日账算 | **边界 66.1（第九轮更正：a1c46216 后 HomeView 已 `watch(today)` 换期，只读页会改内存日课并触发 D2，见 §七十四/§七十六）** |
| 19 | 满级换板（`d_break`→`d_soul`）当天 | `engineDailies.ts:42-57`、`stores/quests.ts:354-362` | 换板按调用时 `atMaxRealm` 选板，状态 `period`/`base` 沿用；当天换板可能多领一条 | 既有边界 B18（未改判） |
| 20 | 坊市悬赏章首 / 账格 / 市桥图零态 | `ui/marketBounty.ts:46-76`；`MarketView.vue:942-947`、`:200-208`；`MarketArcade.vue:83` | 有单全交：`openBounties = 0` → 「本榜 已交完 · 换榜后可再接」、`total = ""`、市桥图「赏 已尽」；数字真值同为 0 | 一致（有单全交；空订单见 66.2） |
| 21 | 坊市悬赏仍有未交单 | `ui/marketBounty.ts:62-75`、`MarketView.vue:200-208` | 章首仍「可交 N / M 单」；`detail` 有可一键交时报单数；与 `marketOverview` 同源 | 一致 |
| 22 | 器魂「两处门径」章首 fact 与账格 total | `ui/soulLedger.ts:31-47`；`SoulsView.vue:187`、`:789` | 可凝为 0 → 「散 N 缕 · 暂无可凝」，账格 `total = ""` 由 `LedgerTally` 隐藏 `/0`；可凝 >0 时 `N/M` 与 `soulOverview` 同源 | 一致（已守） |
| 23 | 名号 / 灵兽空态与双契总览 | `ui/titlesDesk.ts:41-70`；`TitlesView.vue:94`、`:345` | 0 持有指真实入口；>0 未佩 / 未伴才指谱；`nameBeastMeter` 夹取并 `complete` 只在总数 >0 且全收时为真 | 一致（已守） |
| 24 | 名号行三态 / 灵兽行四态 | `ui/titlesDesk.ts:74-110`；`TitlesView.vue:649-655`、`:741-748` | 灵兽先判 `owned` 再判 `active`；名号先判 `worn` 再判 `owned`；正常档由 `player.sanitize()` 清未拥有 `titleId` | **边界 66.3**（helper 不对称） |
| 25 | 响应式日号 `useToday` / 可起停日钟 | `composables/useToday.ts`（基线 `20-35`；a1c46216 起 `23-59`） | 基线 `useNow(30s)` 走 `useGameClock`、`enginePaused` 冻结；**a1c46216 后改为零点定时器 `createTodayClock`，不再读 `enginePaused`**（第九轮更正，见 §七十四 D2 / §七十六；`invariants.md` LM 组亦记该变化） | **口径已变（第九轮更正）**：原「暂停冻结」不再成立；当前暂停入口只在设置页（不挂 `useToday`），只读页跨零点会自行换期 → 第九轮 D2（§七十四 / §七十六） |

## 六十五、真缺陷（新发现，已先报告 Lead，未擅自改产品）

> 以下两条均为基线 `5b51e4de` 的读数；并行修复与复核见 §69.4。

### 65.1 日课「已成」行灵石赏格随当前境界漂移

**界面。** 首页日课分两叠，已完成的行收进 `data-home-done-stack-body`：

```text
HomeView.vue:369-380  v-for="t in dailyDoneRows"
  line 380            <span>得 {{ rewardText(t.reward) }}</span>
```

**结算。** 日课在 `track()` 内由 `checkDaily()` 自动结算：

```text
progress.ts:111   stoneByTier(playerTier(), bundle.stoneTier)   ← 发赏时的层级
progress.ts:181   rewardText(bundle) → rewardTextAtTier(bundle, playerTier()) ← 此刻的层级
```

日课 8 条里只有 `d_kill`（「每日斩妖」）带 `stoneTier: 20`（`data/quests.ts:323`）。
玩家在低境界完成它，之后只要**当天破境或转世**，`playerTier()` 就变了，而
`HomeView.vue:380` 重算文案时不读「完成那一刻」的层级 —— 已成行显示的是按新层级
折出来的数字，不是账上实际到账的数。

**同仓已有正确对照。** 成就页早就为同一问题记了达成时层级：

```text
progress.ts:216                useQuestsStore().recordAchievedTier(def.id, playerTier())
CollectionView.vue:674         rewardTextAtTier(row.def.reward, quests.achievedTiers[row.def.id] ?? 1)
```

注释写明「各成就达成那一刻的掉落层级(灵石实发=该 tier 折实;成就页据此重排不掉价)」。
日课侧没有这一半，故同一个 `rewardText` 在成就页是实发额，在日课已成行却会变成
「当前层级重定价」。

**可达性。** 正常游玩即可：每日先斩 15 妖（`d_kill` 结算），再破境 / 转世；
`HomeView.vue:248` 的日课卡持续显示到本日结束，点开「已成 N 笔」就能看到这一行。
不依赖坏档，也没有资源损失 —— 是纯展示读数与实发不同源。

**实测（R1）。** 真 Pinia、假时钟 2027-06-25、`player.major = 0 / sub = 0`（tier 1），
`track("kills", 15)` 后实发 `灵石 24`，完成时成行文案也是「灵石 24」；把
`player.major` 置 5（tier 11）后，`rewardText(d_kill.reward)` 变为「灵石 1.471万」，
而资源账上仍是 24。

**建议。** 在日课结算时记下达成层级（与既有 `achievedTiers` 同形，如
`daily.doneTiers`），已成行按该层级折实；未做行继续用当前层级预览即可。
注意换期时要清空这份记录，旧档没有该栏时退回当前层级或最低档（方向要偏少，
不编造更多实发）。

### 65.2 今日天道「已成 + 道源不足」时按钮只报「尚差 15 道源」

**界面（基线 `5b51e4de`）。** `TrialPanel.vue:38-43`：

```text
:disabled="endgame.dailyDoneDay === daily.day || challengeDaoShort > 0"
<template v-if="challengeDaoShort > 0">尚差 {{ challengeDaoShort }} 道源</template>
<template v-else-if="endgame.dailyDoneDay === daily.day">今日已成,明日再会</template>
<template v-else>应 战(道源 {{ CHALLENGE_ENTRY_COST }})</template>
```

`disabled` 的两个门都对，但文案先把「尚差道源」摆出来。玩家今天已经应战过、
随后把道源花在远征 / 试炼 / 熔炉等处，回到试炼册时看到的是：

```text
壹 今日天道              今日已成
今日界 · 凶险 · 可行 2/6 · 赏 57
[尚差 15 道源]（置灰）
```

**结算侧。** `undertakeDaily` 先查日号，再查 `endgame.dailyDoneDay === daily.day`：
`dailyChallenge.ts:122-125` 抛的是「今日天道已了,明日再会」。即使补足 15 道源，
今天也不能再应战，真正挡住动作的是「今日已了」而不是缺 15 道源。

**同面板的句式。** 同文件另外三个入口都把**不可行原因**排在差额前：

```text
TrialPanel.vue:117  !endgame.daoPath → 先择道途（不管道源够不够）
TrialPanel.vue:283  !endgame.daoPath → 先择道途
TrialPanel.vue:534  !endgame.daoPath → 先择道途
```

而天天道这一处把「今日已了」放到了短差之后，和同面板的入口规则相反。
第五轮表 #10 当时只核了 `disabled` 门与两种文案各自成立，没有核两者同时为真时的
优先级；本轮把它改判为低危文案真缺陷（无资源损失，页首 fact 仍显示「今日已成」；
但玩家会以为补道源就能再战）。

**实测（R2）。** 真 Pinia：假时钟 2027-06-25、`dailyDoneDay = 20270625`、
`daoSource = 0`、`daily = todayChallenge(20270625)`；按钮条件算得
`done = true / short = 15 / disabled = true`，文案为「尚差 15 道源」；调用
`undertakeDaily(daily)` 返回 `null`，toast 是「今日天道已了,明日再会」，
道源仍 0。

**建议。** 文案顺序与 `disabled` 的不可行原因一致：先判
`endgame.dailyDoneDay === daily.day` → 「今日已成,明日再会」，再判
`challengeDaoShort > 0` → 「尚差 N 道源」。

## 六十六、边界（只登记，未改）

### 66.1 跨零点后首页日课卡在换期前仍报昨日全清

> **第九轮更正（HEAD `83a47b1e` / a1c46216 之后）**：本节「首页无 `today` 依赖」与「只读页不换期」均已被 `a1c46216` 改动。现在 `HomeView.vue:511-540` 用 `useToday()` 并 `watch(today, { immediate: true })` → `rolloverDailyIfNeeded()`：在线时跨零点即换期（B90 已在第五十二/五十五批收紧，§66.1 原「≤30 秒窗口」不再适用），只读页上该 watch 同样运行，会改内存日课并触发被拦下写入提示 → **第九轮 D2**（§七十四）。本节的 30 秒边界只作为基线 `5b51e4de` 的历史记录保留（更正见 §七十四 / §七十六）。

`HomeView.vue:687-714` 的 `dailyRows` 只依赖 `quests.daily` / `quests.counters` /
`player.atMaxRealm`，**不依赖 `today`**。在线时周期换期每 30 秒一拍
（`engine.ts:325-329`），`track` 时先换期（`progress.ts:398`），故正常在线窗口
最多 30 秒；但只读页（`App.vue:391-394`）不启引擎心跳，空跨零点时不会有换期。

**实测（R5）。** 假时钟 2026-12-14 23:59，日课板写为全 8 条 `done`；跳到
2026-12-15 00:00:05 且尚未换期时，`dailyRowsOf` 仍 8/8 done、`dailyAllDone`
仍为 true（页面仍显示「今日已毕」「日课已结」）；调用 `rolloverDailyIfNeeded()`
后日期变 2026-12-15、done 归 0、8 条全部重开。

与 B90 同族：核心已拒绝旧日动作、本次首笔 `track` 已先换期，只是纯显示延迟。
若 Lead 想消灭在线窗口，可让日课卡也依赖 `useToday()`；只读页建议维持快照语义，
但在文档里说明其日课卡不随跨日刷新。

### 66.2 `bountyDeskFields` 把「0 张订单」说成「已交完」

第七轮新增的 `ui/marketBounty.ts` 只用 `openBounties <= 0` 作为零态条件：

```text
marketBounty.ts:50-60  open === 0 → label 本榜 / value 已交完 /
                       suffix 「· 换榜后可再接」/ detail 「本期已交完 · 换榜后可再接」
```

但 `openBounties` 是未交单数，**0 张订单时也是 0**；`MarketView.vue:1011` 的正文空态
在同一条件下写的却是「悬赏板空着 —— 商号还没挂单，下个时辰自会换新。」
同时 `MarketArcade.vue:83` 的 caption 会把 0 写成「赏 已尽」（把它们都当成已交完）。

**实测（R3）。** 纯函数 `marketOverview([{ sold: false }], [], HOLDINGS, 0)` 返回
`openBounties: 0`；`bountyDeskFields` 给出 `label: "本榜" / value: "已交完" /
detail: "本期已交完 · 换榜后可再接"`，与空板的「悬赏板空着」直接冲突。

**可达性。** 正常在线 `MarketView` 在挂载时调用 `bounty.sync()` 换新，故
大多数时候只是首帧前后的瞬时；但只读页跳过 `sync()`，如果存档的订单表为空
（新档尚未开过市、或坏档 `sanitize` 把订单清空），它会长期显示「本榜 已交完」
配「悬赏板空着」。属于边界，不按真缺陷修；若要收口，`bountyDeskFields` 需要
知道订单总数（「有 4 张且全交完」才说已交完，0 张说「未开榜」）。

### 66.3 `titleEntryState` 不守拥有权，与 `petEntryState` 不对称

`ui/titlesDesk.ts:74-80` 的名号三态：

```text
if (row.worn) return "佩戴中";   ← 不看 owned
if (row.owned) return "已收藏";
return "未获得";
```

而 `ui/titlesDesk.ts:90-99` 的灵兽四态明确先守卫拥有权（注释写「没结的缘不认相伴
标记 —— 旧档里留着标记也不发明一段相遇」）：

```text
if (!row.owned) return "未结缘";
if (row.active) return "相伴中";
...
```

**实测（R4）。** 纯函数 `titleEntryState({ owned: false, worn: true })` 返回
`{ state: "active", mark: "佩", label: "佩戴中" }`，而
`petEntryState({ owned: false, active: true })` 返回 `{ state: "locked", mark: "未",
label: "未结缘" }`。真 Pinia 中 `player.setTitle(TITLES[0].id)` 也是无守卫写入
（`stores/player.ts:612-614`），`TitlesView.vue:649` 的 `worn` 只比 id、未与
`owned` 取交集。

**为什么只是边界。** 正常读档由 `player.sanitize()`（`stores/player.ts:1296-1301`）
把未拥有的 `titleId` 清掉；`TitlesView` 的佩戴按钮只给 `row.owned` 的行渲染；
`player.setTitle` 目前只有该按钮一处调用。故正常路径不可达，只有越权直写 / 坏档
在 sanitize 之前才会出现「佩戴中 + 未获得」；F31（`property-tests.md:2378`）
修的是 store 的 sanitize，不是这个 helper 的防御。建议若顺手改，让名号态与灵兽态
同一顺序（先 `owned`）。

### 66.4 既有边界 B90 复核仍成立

> **第九轮更正**：a1c46216 已改用零点定时器并把跨零点窗口收紧为一个 tick（第五十二/五十五批），此处「30 秒窗口」仅作基线历史记录；由此带来的只读页换期问题见第九轮 D2（§七十四/§七十六）。

`useToday.ts:32-35` 走 `useNow(30s)`，跨零点后 ≤30s 内界面仍可能拿着昨日
`daily`（显示昨日题、朱点、总账、按钮可点性都不刷新）；核心已由 F84 在
`undertakeDaily` 入场拒绝旧题（本次 R7 复核），不扣道源、不发赏、不写完成日。
这是 `property-tests.md` 的 B90 与本文件第五轮已登记边界，本轮不重报。

## 六十七、误报排除 / 已守复核

### 67.1 无题日 2027-06-26：四块界面口径都同源

假时钟 2027-06-26、已择道途、昨日已成（`dailyDoneDay = 20270625`）：

```text
todayNumber()            20270626
todayChallenge(day)      null
dailyCandidates(day)     16 条，全 rejected 非空；末条 index 15
dailySkipNote(day)       null（不报「掠过 N 处」）
celestialOverview        dailyState = "unavailable"（不是 done）
Home dailyPending        !!d && dailyDoneDay !== d.day → false（不亮「今日天道未做」）
TrialPanel 章首          daily null && daoPath → 「今日无题」，不误报「待择道途」
试炼总账 detail          dailyStateText → 「今日无题」
页签朱点                只有 !!daily && dailyDoneDay !== day → 无题日不亮
```

实测 R6 输出：`dailyState: "unavailable"`、`attempts: 16`、末条
`{ index: 15, worldId: "wuxiang", rejected: "此局形同虚设,不配称为挑战" }`。
2030-01-09 的无题日边界由 `dailyRolloverLaws` / `dailyChallengeRollover.spec` 与
第四十九批全量扫描守着，不是缺陷。

### 67.2 跨日旧题拒绝：核心门序正确

假时钟 2027-06-27，玩家持 2027-06-25 的旧题、`daoSource = 100`：调用
`undertakeDaily(stale)` → `null`，道源仍 100，`dailyDoneDay` 仍 `null`，
toast「今日天道已换题,旧题作废」（R7）。门在 `dailyChallenge.ts:118`，在
check done、扣费、发赏之前；`dailyUndertakeFuzz` / DR-6 / DR-11 全绿。

### 67.3 日课跨零点首笔 `track`：先换期再记数

本轮未新增产品改动，直接复跑既有的 `dailyRolloverFuzz`（2026-12-14 23:59
差一只 → 12-15 00:00:05 首笔击杀）与 `formal/dailyRolloverLaws`（DR-1~DR-11）：
昨日差 1 不被今天补完、不发昨日赏、`base` 停在昨日结束计数、本次只计今日。
`dailySettleOrder.spec` 的「先结算再落账、换期只在日期变了时做」仍绿。

### 67.4 悬赏「已交完」零态：有单全交时正确

`marketOverview` 给四张订单全 `claimed: true` → `openBounties = 0`、
`claimableBounties = 0`；`bountyDeskFields` 输出：

```text
label 本榜 / value 已交完 / suffix " · 换榜后可再接" /
tallyValue 0 / total "" / tallyUnit 单可交 / detail "本期已交完 · 换榜后可再接"
```

章首 `data-market-book-value=0`、`data-market-book-total=""`，账格 `total=""` 由
`LedgerTally` 隐藏分母，市桥图「赏 已尽」。这是第七轮 §56 的修复目标，仍成立；
「0 张订单」是另一种输入，单列为边界 66.2。

### 67.5 器魂零可凝 / 名兽空态：仍守

`soulGatewayFact(0, { refinableCount: 0 })` → 「散 0 缕 · 暂无可凝」，
`soulRefineTallyTotal(0)` → `""`；`soulTallyFields.spec` 7 条全绿（含上锁件使
`refinableCount = 0` 的真 core 用例）。`titleEmptyCopy(0)` / `petEmptyCopy(0)`
分别指成就 / 历练际遇；`nameBeastMeter` 的夹取、`complete` 三态守卫仍成立
（`titlesDesk.spec` 14 条全绿）。

### 67.6 `useToday` 的暂停冻结与无道途 / 无题日分支：不是缺口

> **第九轮更正**：本小节原表述「`useToday` 经 `useNow` 走 `useGameClock`、`enginePaused` 冻结」只对基线 `5b51e4de` 成立。`a1c46216` 起 `useToday()` 直接用 `createTodayClock`（零点定时器 + `visibilitychange` 对齐），**不再读 `enginePaused`**；`invariants.md` LM 组已记为「暂停语义的变化（观察）」。当前暂停入口只有设置页（重置 / 导入确认框），那里不挂 `useToday`，故暂停期间观察不到切题；但只读页的 `HomeView` 会随日钟换期并触发 **第九轮 D2**（§七十四），原「暂停冻结是设计」的结论作废。

后半（无道途时 `undertakeDaily` 静默返回 null 是既有 B91，界面不展开今日天道入口（`daily` 本身为 null），不可达）仍成立。

### 67.7 观察：`TrialPanel` 的「赏 N」单位省略

`TrialPanel.vue:33` 的今日天道 meta 写「… · 赏 {{ daily.verdict.reward }}」，而
`CelestialView.vue:667` 的先手写「赏 N 道源」、`TrialPanel.vue:522` 的挑战书写
「赏 道源 N」。数值都是同一个 `verdict.reward`，没有结算分叉；只是同一页上
同一种货币有两种写法。只记录，不按缺陷修（“赏 45”在「道源」牌价语境里可读）。

## 六十八、可执行最小复现

以下探针在基线 `5b51e4de` 的干净工作区运行（临时探针，跑完已删），
使用真 Pinia、假时钟与 core / ui 公开纯函数。命令：

```bash
cd /workspace/xian
# 将下方各段写入临时 spec 后：
bunx vp test run <临时 spec>
```

### R1（真缺陷 65.1）：已成日课赏格随当前 tier 漂移

```ts
vi.useFakeTimers();
vi.setSystemTime(new Date(2027, 5, 25, 9, 0, 0));
resetPinia();
useUiStore();
const player = usePlayerStore();
const quests = useQuestsStore();
const resources = useResourcesStore();
quests.setAchieved(ACHIEVEMENTS.map((a) => a.id));
quests.setMainIndex(MAIN_QUESTS.length);   // 隔离成就 / 主线奖励通道
player.major = 0; player.sub = 0;
const before = toNum(resources.spiritStone);
track("kills", 15);
const actuallyGranted = toNum(resources.spiritStone) - before; // 24
const kill = dailyRowsOf(dailyStateOf(quests.daily), quests.counters, player.atMaxRealm)
  .find((r) => r.id === "d_kill")!;
expect(kill.done).toBe(true);
expect(rewardText(kill.reward)).toBe(`灵石 ${formatGN(actuallyGranted)}`); // 灵石 24
player.major = 5;                           // 破境后 tier 11
expect(rewardText(kill.reward)).toBe("灵石 1.471万"); // 实际仍为 24
```

实测结果：

```text
P1 at completion   { actuallyGranted: 24, shownOnComplete: "灵石 24" }
P1 after breakthrough { shownAfterBreakthrough: "灵石 1.471万" }
```

### R2（真缺陷 65.2）：今日已成 + 短差时按钮只报尚差

```ts
vi.setSystemTime(new Date(2027, 5, 25, 12, 0, 0));
const player = usePlayerStore();
const endgame = useEndgameStore();
player.major = 9; player.sub = 0;
endgame.daoPath = "sword"; endgame.daoSource = 0;
endgame.dailyDoneDay = 20270625;
const daily = todayChallenge(20270625)!;
const done = endgame.dailyDoneDay === daily.day;       // true
const short = Math.max(0, CHALLENGE_ENTRY_COST - endgame.daoSource); // 15
const label = short > 0 ? `尚差 ${short} 道源` : done ? "今日已成,明日再会" : "应 战";
expect(label).toBe("尚差 15 道源");
expect(undertakeDaily(daily)).toBeNull();
expect(useUiStore().toasts.at(-1)!.text).toContain("今日天道已了,明日再会");
```

实测输出：

```text
P2 trial button { done: true, short: 15, disabled: true, label: "尚差 15 道源" }
P2 real rejection toast 今日天道已了,明日再会
```

### R3（边界 66.2）：0 张订单被说成已交完

```ts
const HOLDINGS = { herbs: 0, ore: 0, pills: {}, bagTiers: [] };
const pulse = marketOverview([{ sold: false }], [], HOLDINGS, 0);
const fields = bountyDeskFields(pulse);
expect(pulse.openBounties).toBe(0);
expect(fields).toMatchObject({
  label: "本榜", value: "已交完", suffix: " · 换榜后可再接",
  tallyValue: 0, total: "", tallyUnit: "单可交",
  detail: "本期已交完 · 换榜后可再接",
});
expect(readSource("src/views/MarketView.vue")).toContain("悬赏板空着");
```

实测：`label` 为「本榜」、`value` 为「已交完」、`detail` 为「本期已交完 · 换榜后可再接」；
而正文空态读「悬赏板空着 —— 商号还没挂单，下个时辰自会换新。」

### R4（边界 66.3）：名号态不守 owned

```ts
expect(titleEntryState({ owned: false, worn: true }))
  .toEqual({ state: "active", mark: "佩", label: "佩戴中" });
expect(petEntryState({ owned: false, active: true }))
  .toEqual({ state: "locked", mark: "未", label: "未结缘" });
const player = usePlayerStore();
player.setTitle(TITLES[0]!.id);          // 真 Pinia：setTitle 无拥有守卫
expect(useQuestsStore().titlesOwned).not.toContain(TITLES[0]!.id);
```

实测：名号 `{ state: "active", mark: "佩", label: "佩戴中" }`；灵兽
`{ state: "locked", mark: "未", label: "未结缘" }`。正常读档的 `player.sanitize()`
会清掉越权 `titleId`，故只登记。

### R5（边界 66.1）：跨零点未换期时首页仍报日课全清

```ts
vi.setSystemTime(new Date(2026, 11, 14, 23, 59, 0));
const quests = useQuestsStore();
const counters = Object.fromEntries(DAILY_TASKS.map((t) => [t.counterKey, t.target]));
quests.$patch({
  counters,
  daily: { date: todayStr(), base: {}, done: DAILY_TASKS.map((t) => t.id) },
});
vi.setSystemTime(new Date(2026, 11, 15, 0, 0, 5));
// 未调 track、未轮到 30s 周期换期
dailyRowsOf(dailyStateOf(quests.daily), quests.counters, false).every((r) => r.done);
// true；quests.daily.date 仍是 "2026-12-14"；Home 会显示「今日已毕」
rolloverDailyIfNeeded();
// date → "2026-12-15"，done 清空，0/8
```

实测输出：

```text
P5 stale daily card { yesterday: "2026-12-14", today: "2026-12-15", midDone: true, dateStill: "2026-12-14" }
P5 after rollover   { date: "2026-12-15", done: 0, total: 8 }
```

### R6（误报复核）：无题日口径同源

```ts
vi.setSystemTime(new Date(2027, 5, 26, 12, 0, 0));
player.major = 9; endgame.daoPath = "sword"; endgame.dailyDoneDay = 20270625;
expect(todayNumber()).toBe(20270626);
expect(todayChallenge(20270626)).toBeNull();
expect(dailyCandidates(20270626)).toHaveLength(16);
expect(dailyCandidates(20270626).every((a) => a.rejected !== null)).toBe(true);
expect(dailySkipNote(20270626)).toBeNull();
// celestialOverview({ ..., daily: null, dailyDoneDay: 20270625 }).dailyState === "unavailable"
// Home dailyPending = !!d && dailyDoneDay !== d.day === false
```

实测：

```text
P6 no-topic day { dailyState: "unavailable", attempts: 16,
  lastAttempt: { index: 15, worldId: "wuxiang", rejected: "此局形同虚设,不配称为挑战" } }
```

### R7（误报复核）：跨日旧题被核心拒绝

```ts
vi.setSystemTime(new Date(2027, 5, 27, 12, 0, 0));
player.major = 9; endgame.daoPath = "sword"; endgame.daoSource = 100;
endgame.dailyDoneDay = null;
const stale = todayChallenge(20270625)!;
expect(undertakeDaily(stale)).toBeNull();
expect(endgame.daoSource).toBe(100);
expect(endgame.dailyDoneDay).toBeNull();
expect(ui.toasts.at(-1)!.text).toContain("今日天道已换题,旧题作废");
```

实测：

```text
P7 stale topic { result: null, toast: "今日天道已换题,旧题作废", daoSource: 100, doneDay: null }
```

### R8（误报复核 · 既有判据）：日课跨零点首笔 `track`

既有 `dailyRolloverFuzz.spec.ts` / `formal/dailyRolloverLaws.spec.ts` 的 DR-1~DR-5
覆盖 3,652 个本地日界与 19 个 CounterKey、两套日课板；本轮复跑全绿，未重复写探针。

## 六十九、运行结果与范围证据

### 69.1 本轮实际跑过的

```text
基线临时探针 src/core/tmpAudit8.spec.ts（P1~P7，真 Pinia / 纯函数）
  7 passed（退出码 0）；跑完已删除
相关既有 spec 批（22 文件，基线 / 并行修复前）
  dailyChallengeRollover / dailyCandidateTrace / formal:dailyClockLaws /
  formal:dailyRolloverLaws / property:dailyTrackRolloverResidual /
  property:dailyUndertakeGuardResidual / fuzz:dailyRolloverFuzz /
  fuzz:dailyUndertakeFuzz / fuzz:dailyChallengeScanFuzz / dailySettleOrder /
  engineDailyParity / apexCultivation / celestialOverview / endgameHomeReach /
  rewardReachability / homeDesk / celestialDesk / dailySettle / titlesDesk /
  marketDesk / soulTallyFields / soulDesk
  22 passed / 204 passed（15.90s，退出码 0）
并行修复后复跑（23 文件，含改动方的 src/core/dailyRewardTier.spec.ts）
  src/core/dailyRewardTier.spec.ts 3 passed（35ms）
  23 passed / 207 passed（17.83s，退出码 0）
并行修复验证探针 src/core/tmpAudit8b.spec.ts（3 条，跑完已删除）
  3 passed；已成行按完成时 tier 折实（formatGN 为「灵石 1.471万」），未做行预览是当前 tier 的「灵石 24」
bun run type-check（vue-tsc -b）
  exit 0（并行修复前后各跑一次；最终状态同 exit 0）
```

### 69.2 没跑的

全量 `vp test`、真浏览器门（`layout-check` / `ui-smoke`）、git 提交与推送
不在本轮范围；本轮未改产品，故未做旧实现注入（R1/R2 在基线上已由探针直接给出）。

### 69.3 范围证据

- 本任务只追加 `docs/verification/copy-vs-settlement.md`；临时探针与临时产物已清理；未提交 git。
- 读过的源码面：`src/views/{HomeView,CelestialView,MarketView,TitlesView,SoulsView}.vue`、
  `src/components/celestial/{TrialPanel,CelestialGateMap}.vue`、
  `src/components/market/MarketArcade.vue`、`src/ui/{marketBounty,soulLedger,titlesDesk}`、
  `src/composables/{useToday,useNow,useGameClock,useDaoEntry}.ts`、
  `src/core/{dailyChallenge,progress,engineDailies,celestialOverview,challenge}.ts`、
  `src/stores/{quests,endgame,bounty,player}.ts`、`src/utils/time.ts`、`src/App.vue`。
- 既有结论复核：本文件第五轮表 #10、第六轮 §48.4、第七轮 §54~§56；
  `docs/verification/invariants.md` 第三十六至三十八组；
  `docs/verification/property-tests.md` 第四十八至五十批（B18/B20/B89/B90/B91）。

### 69.4 并行改动复核（截至本报告写入时）

审计开始时工作区干净、HEAD = `5b51e4de`；R1~R7 的探针读数取自此干净基线。
随后工作区出现**非本任务产生**的未提交改动（`src/components/celestial/TrialPanel.vue`、
`src/core/progress.ts`、`src/stores/quests.ts`、`src/views/HomeView.vue`，以及未跟踪的
`src/core/dailyRewardTier.spec.ts`），是在响应上面的报备。按只读审计口径，
本任务没有修改这些文件。

初版改动一度把 `dailyDoneReward` 接到未做叠（这就是并行改动中的改错位置）：

```text
HomeView.vue:307   v-for="t in dailyPendingRows"（未做叠）→ 被改成 dailyDoneReward(t)
HomeView.vue:380   v-for="t in dailyDoneRows"（已成叠）   → 仍是 rewardText(t.reward)
```

当时新 spec 的两条源判据都抓不住这个改错位置：HomeView 那条只查包含
`dailyDoneReward`（未做行已满足）；TrialPanel 那条
`indexOf("endgame.dailyDoneDay === daily.day") < indexOf("challengeDaoShort > 0")`
在修复前也成立（章首 fact 第 16 行先出现 done 判断）。已向 Lead 报备后，改动方已
修正并收紧判据：

```text
HomeView.vue:307   rewardText(t.reward)       ← 未做行继续按当前层级预览
HomeView.vue:380   dailyDoneReward(t)         ← 已成行按 doneTiers 折实
TrialPanel.vue:41  v-if="endgame.dailyDoneDay === daily.day"（先于 short）
progress.ts        checkDaily 记 doneTiers；rollover 清空；旧档 sanitize 保留合法记录
dailyRewardTier.spec.ts  按 v-for 片段定位未做 / 已成两叠，不再全文首次 indexOf
```

截至本报告写入时复核：当前工作区 `dailyRewardTier.spec.ts` 3 passed、相关 23 文件
207 passed、type-check exit 0；`HomeView.vue` 两处落点与上表一致。

仍留一个旧档边界（不是新缺陷）：旧档缺 `doneTiers` 时，`dailyDoneReward` 回退
`playerTier()`（当前层级），与成就页的 `achievedTiers[id] ?? 1`（偏少方向）不同；
若一份升级前的旧档当天已完成日课、且玩家在升级前已继续破境，读入后那一行仍可能
偏高。只影响老档展示；建议（未改）回退到最低档 1 或按未知处理。

## 七十、判据建议与遗留

1. **日课已成行实发额**：先 RED 再加「完成时记 tier、跨破境后已成行文案不变」；
   UI 判据要按**已成叠**（`data-done-stack-body` 内）或直接挂到 `dailyDoneReward`
   的调用点，不要只查文件里出现过函数名。换期清空记录、旧档回退方向偏低也要断言。
2. **今日天道按钮优先级**：判据应按按钮块内两个 `template` 的先后 / 条件断言
   （先 `dailyDoneDay === daily.day` 再 `challengeDaoShort > 0`），不要用全文件
   首次 `indexOf`——章首 fact 也在前面出现同一个条件。
3. **边界（等 Lead 裁决，不擅自扩修）**：
   - 66.1 首页日课卡可考虑依赖 `useToday()`（在线窗口与 B90 同灭）；只读页是否保快照需产品裁决。
   - 66.2 `bountyDeskFields` 若要区分空订单，应把订单张数并入它的输入（不要在视图再拼一套）。
   - 66.3 `titleEntryState` 可向 `petEntryState` 对齐先守 `owned`（F31 的 helper 侧防线）。
4. **不改**：无题日数据事实（2027-06-26 / 2030-01-09）、`TrialPanel` 的「赏 N」单位省略、
   B18/B20/B91 既有边界。原列在这里的「`useToday` 暂停冻结」已随 `a1c46216` 失效，
   见第九轮 §七十四 D2 与 §七十六。

# 第九轮：暂停 / 重置 / 导入 / 切后台生命周期与回执同源审计（基线 HEAD `83a47b1e`）

本轮只读审计：专查重置 / 导入确认期的引擎暂停口径（修为 / 灵气 / buff / 离线结算 / 倒计时），
切后台 / 页面隐藏再回来（`visibilitychange` / `pagehide`）与 `enginePaused` 的交互，只读页 /
迟到只读 / 席位空出横幅（B41 修复后），以及重置 / 导入完成后的 toast / 落盘 / 回滚。
产品源码未改；本文件是本任务唯一仓库改动；临时探针跑完已删；不提交 git。

审计期间 Lead 已在主工作区并行修复 D1~D4（工作区里的 `README.md`、`docs/development.md`、
`docs/verification/property-tests.md`、`scripts/test-report.mjs`、`src/App.vue`、
`src/core/progress.ts`、`src/utils/storage.ts`、`src/views/SettingsView.vue` 与未跟踪的
`src/core/lifecycleAuditResidual.spec.ts` 均非本任务所写）。本报告的基线读数、行号与探针
读数按 HEAD `83a47b1e`（干净基线）记录；D1~D4 已报 Lead，由 Lead 的修复提交收口。截至本报告
写入，HEAD 仍为 `83a47b1e`（Lead 的 D1~D4 修复尚未提交，位于工作区），最终状态以修复提交后的
HEAD 为准。

## 七十一、结论摘要（第九轮 · 暂停 / 重置 / 导入 / 切后台）

| 判定 | 数量 | 条目 |
| --- | ---: | --- |
| 真缺陷（已报 Lead，由修复提交收口） | 4 | D1 暂停所有权（异步读档 / 卸载 / 叠开确认框）；D2 只读页跨零点误写与误报；D3 席位空出横幅闩锁；D4 清档失败无回滚且回执称「清档没有执行」 |
| 边界 / 既有登记复核 | 5 | B22 暂停=时间停止（照旧）；B37 盖章异步（照旧）；B41 迟到只读收尾（已复核通过）；只读页快照钟仍走墙钟（观察）；迟到只读 fail-open 已刷出的写无法撤回（B31/B41 取舍） |
| 误报排除 / 已守复核 | 8 类 | 暂停期间修为/灵气/buff/离线结算/倒计时口径；重置/导入确认关闭路径；导入原子回滚与共享收尾；只读页 store 闸与启动修形；B41 迟到只读三件套；B41 横幅 role/保守 `false`；写者页日钟；`useToday` 当前暂停入口无消费者 |

四条真缺陷的共同形状是**「生命周期 / 所有权没有跟着异步或平台状态走」**：

```text
D1  暂停落在「一次读文件动作」上，而不是「当前有几个确认框 / 在读档状态」上
D2  a1c46216 换了日钟口径（不再读 enginePaused），只读页的 HomeView 却继续替它换期
D3  席位探测把一次瞬时 query 结果闩锁成终态 writerFreed，之后不再与锁状态对账
D4  清档失败与导入失败不对称：导入有快照回滚，清档失败已经删掉的分片不恢复，回执却说没执行
```

## 七十二、口径与覆盖

```text
暂停入口    SettingsView 重置确认 openReset / closeReset / confirmReset
            SettingsView 导入 onFilePicked（pause 在读文件之前）/ closeImport / confirmImport
            WelcomeView 导入 onFilePicked（pause 在 onload 内）/ 失败 resume / 成功重载
引擎暂停    engine.pause（stampActive + setEnginePaused）/ engine.resume（shiftWallClocks + setLast*）
            tick 在 enginePaused 时只推平 lastTickAt；useNow / useGameClock / useGameNow 判 enginePaused
            useToday 单独走 createTodayClock（a1c46216 起不再读 enginePaused）
可见性      engine onVisibility hidden（未暂停才 stampActive）/ visible（tickSafe）
            engine onUnload（beforeunload：stampActive + flush）
            storage pagehide / beforeunload / visibilitychange hidden 各自 flushSaveWrites
只读页      main.ts 先 acquireSaveWriterRole → blockSaveWrites；App：
            saveReader 初始 true 时 repairReaderSaveShape + startWriterWatch
            迟到只读 watch(saveReader) → onLateReadonly（B41 三件套）
            writerFreed 3 秒轮询 saveWriterFree；横幅 / 被拦下写入 toast
重置导入    resetGame / reloadGame / finishSaveImport；clearAllSave / applyImportPayload
            importSaveText / inspectImportText / validateImportPayload
时钟口径    gameNow() 冻结、pauseElapsedMs、13 项在途时限顺延、useNow 暂停冻结
```

覆盖的源码面：`src/App.vue`、`src/main.ts`、`src/views/{SettingsView,WelcomeView,HomeView,CelestialView}.vue`、
`src/components/common/{BaseModal,ExitConfirmDialog,ToastHost}.vue`、`src/ui/modalStack.ts`、
`src/core/{engine,enginePause,save,singleWriter,progress}.ts`、`src/composables/{useToday,useNow,useGameClock,useGameNow,useReturnSettle}.ts`、
`src/stores/{quests,market,bounty,apprentice,game,cultivation,player,adventure}.ts`、`src/utils/storage.ts`。

先查档案：`docs/verification/invariants.md` 的第十组 B21/B22、第十五组 B34–B38、第十六组
B39–B41、LM 组（`useToday` 语义变化观察）；`docs/verification/property-tests.md` 第十组
（平台暂停）、第十五组（启动链 / 可见性）、第二十二批（B34/B35 收尾）、第五十二批
（B90 日钟零点定时器）；本文件第五轮 / 第六轮 / 第七轮 / 第八轮相关条目。已登记项不重报。

## 七十三、审计表

行号按基线 HEAD `83a47b1e` 核对。`判定` 列：真缺陷 / 边界 / 已守 / 误报排除 / 观察。

| # | 界面 / 生命周期动作 | 源码位置 | 判定与结算侧 | 结论 |
| ---: | --- | --- | --- | --- |
| 1 | 重置确认打开时暂停 | `SettingsView.vue:805-808`；`engine.ts:354-360` | `engine.pause()` 先 `stampActive(now)` 再 `setEnginePaused(true)`；暂停期间 tick 早退（`engine.ts:191-195`） | 一致（B22 取舍） |
| 2 | 重置取消 / 关闭 / Esc / 返回键 / 卸载 | `SettingsView.vue:810-813`、`:824-827`；`BaseModal.vue` close 栈；`ExitConfirmDialog.vue` | 可关弹窗经 `closeTopModal()` 关闭后触发 `closeReset()` → `engine.resume()`；卸载时 `resetConfirm` 为 true 也 resume | 一致 |
| 3 | 重置失败（只读 / 存储拒绝） | `SettingsView.vue:815-821`；`save.ts:265-281`；`storage.ts:909-927` | `clearAllSave()` 返回 false → 不 stop / 不 seal / 不 reload；调用方关框 + resume + toast「清档没有执行…请刷新后重试」 | **真缺陷 D4**（失败已删分片不回滚；只读页刷新建议错） |
| 4 | 导入选档：读文件前先暂停 | `SettingsView.vue:833-840` | `engine.pause()` 在 `reader.readAsText(file)`（864）之前；此时无确认框、无读档提示 | **真缺陷 D1**（异步读档期的暂停无主） |
| 5 | 导入有效档 `onload` 打开确认框 | `SettingsView.vue:840-857` | 有效档只置 `importConfirm = true`，不 resume；只读确认框期间暂停 | 一致（挂载中）；卸载后 onload 写到死实例 → D1 |
| 6 | 导入无效档 / 读失败恢复 | `SettingsView.vue:850-854`、`:860-863` | 无效档与 `reader.onerror` 都会 `engine.resume()`；无 `reader.onabort` | 一致（挂载中）；`onabort` 与卸载后回调未收口 → D1 |
| 7 | 导入确认关闭 / 失败 / 成功 | `SettingsView.vue:870-889`；`save.ts:305-311` | 取消 / 导入失败：关框 + resume；成功：关框 + `finishSaveImport()`（toast → seal → 800ms reload），保持暂停到重载 | 一致（成功路径）；与重置框叠开时 `closeImport` 无条件 resume → D1 |
| 8 | 导入确认框打开的暂停口径 | `SettingsView.vue:839-889`；`engine.ts:354-370` | 确认期间不结算、不写档；取消时按暂停时长顺延 13 项时限，不补离线 | 一致（B22） |
| 9 | 导入完成后 toast / 封存 / 重载顺序 | `save.ts:305-311`；`ToastHost.vue:38-40`；`importCorruption.spec.ts:420-447` | `notify` → `sealStorageWrites()` → `setTimeout(reloadGame, 800)`；toast 层 z-70 高于弹窗 z-50，欢迎页弹窗未关也看得见 | 一致（已守） |
| 10 | 导入失败原子回滚 | `storage.ts:859-907` | 先快照本作键域 + pending + 写盘失败状态；清不干净或写入失败都恢复旧档；失败文案分「原档已保留 / 恢复失败」 | 一致（已守，与 D4 对照） |
| 11 | 只读页导入 / 清档 | `storage.ts:152-153`、`:352-355`；`save.ts:265-267` | `assertWritable` 拦导入并抛「本页为只读」；`clearOwnedSaveKeys` 见 `writesBlocked` 即返回 false → `resetGame` false | 一致（无破坏）；回执文案见 D4 |
| 12 | 暂停期间的修为 / 灵气 / buff | `engine.ts:188-195`、`:354-393`；`cultivation.ts:236-239`；`player.ts:1579-1610` | 暂停时 tick 不 advance；修为 / 灵气增量为 0；buff / 卦 / 区域事件 / 突破准备 / 顿悟冷却 / 镇压 since / 区域战绩 / 历练会话 / 妖气复聚 / 待决际遇 / 两个早期窗口共 13 项一起顺延 | 一致（既有 `platformPauseFuzz` 覆盖） |
| 13 | 暂停后的离线结算口径 | `engine.ts:362-370` | `resume()` 只顺延时限并重置 `lastTickAt` / `lastStampAt`，不调用 `settleOffline`；暂停时长不计离线 | 一致（B22 登记：暂停=时间停止，产出 0） |
| 14 | 暂停期间的倒计时 UI | `useNow.ts:5-12`；`useGameClock.ts:22-30`；`useGameNow.ts:56-76` | `useNow` / `gameClock` / `useGameNow` 都判 `enginePaused`，暂停冻结；`gameNow()` 冻在暂停那一刻 | 一致（`enginePause.spec` / `useGameClock.spec`；本轮探针 P1 复核） |
| 15 | `useToday` 在暂停期间的行为 | `useToday.ts:23-59`；`HomeView.vue:511`、`:533-540`；`CelestialView.vue:534` | a1c46216 起改用 `createTodayClock`，**不读 `enginePaused`**；当前暂停入口 SettingsView 不挂 `useToday`，正常重置/导入流程观察不到切题 | **口径已变**：第八轮 §67.6 / 表 #25 已更正；只读页问题见 D2 |
| 16 | 只读页初始启动：不启引擎但跑修形 | `App.vue:418-421`；`save.ts:74-86`；`storage.ts:301-335` | `repairReaderSaveShape()` 走同一条 `sanitizeOfflineInputs()`，`withBlockedSaveNoticeMuted` 静音修形引起的拦截通报 | 一致（B34 已守） |
| 17 | 只读页按墙钟结算的 store 闸 | `market.ts:182`、`:250`；`bounty.ts:123`；`apprentice.ts:189`、`:207` | 只读页不换货架 / 不换悬赏 / 不自售寄卖 / 不白送不收徒；`settleReturn` 照调但四道闸各拦 | 一致（`readOnlySettle.spec`） |
| 18 | 只读页 HomeView 跨零点换期 | `HomeView.vue:533-540`；`progress.ts:382-389`；`quests.ts:370-397`；`storage.ts:337-340`；`App.vue:391-393` | `watch(today, { immediate: true })` 无条件调 `rolloverDailyIfNeeded()`；只读页仍改内存 `quests.daily`，持久化被闸拦下 → 通知 `onBlockedSaveWrite` → toast「本页只读 —— 这一步没有保存,换到另一处继续吧」 | **真缺陷 D2**（跨零点误写 + 误报「这一步」） |
| 19 | 只读页的倒计时 / 到期读数 | `useNow.ts:5-12`；`useToday.ts:23-59`；`faceWall.ts:167-172`；`earlyGameService.ts:256-258` | 只读页 `enginePaused` 为 false，`gameNow()` = `Date.now()`；倒计时照走，`isRetreating()` / `activeDivination()` / `heartDemonSpan()` 等按墙钟到期，而 store 快照永不结算 | **边界**：只读的是「写」，钟仍走；是否冻结为快照需产品裁决（详见 §七十五） |
| 20 | 迟到只读 B41 收尾 | `App.vue:361-369`；`singleWriter.ts:105-108`；`writerRoleFuzz.spec.ts:297-309` | `watch(saveReader)` 翻 true 后 `engine.stop()` + `repairReaderSaveShape()` + `startWriterWatch()`；写盘此前已被 `blockSaveWrites()` 封住 | 一致（B41 修复复核通过） |
| 21 | 席位空出横幅状态与文字 | `App.vue:67-86`、`:344-355`；`singleWriter.ts:134-143` | `saveWriterFree()` 瞬时答复 true 即置 `writerFreed = true` 并清表；之后不再复查、全文件无 `writerFreed = false`；横幅/ toast 永久写「另一处已关闭 —— 刷新本页即可继续游玩」 | **真缺陷 D3**（写者刷新间隙 / 新写者占回后横幅仍闩锁） |
| 22 | 席位空出后的被拦下写入提示 | `App.vue:391-393` | 回调固定 toast「本页只读 —— 这一步没有保存,换到另一处继续吧」，不读 `writerFreed`；席位已空出/另一处已关闭时仍叫玩家「换到另一处」 | **真缺陷 D3**（与横幅两本账） |
| 23 | 写者刷新空隙与只读页锁轮询 | `main.ts:26-32`；`singleWriter.ts:134-143`；`App.vue:347-354` | 写者卸载释放锁 → 新页面加载后才 `acquireSaveWriterRole`；间隙内 `locks.query()` 无本锁，`saveWriterFree()` 返回 true；只读页每 3s 轮询可撞上 | 可达（桌面多标签 / Electron 双窗 / PWA + 浏览器；慢机冷重载更明显） |
| 24 | `visibilitychange` hidden 时盖章 / 刷盘 | `engine.ts:131-141`；`storage.ts:463-467` | hidden 时 storage 先 flush；engine 若未暂停先 `stampActive` 再 flush；暂停时不盖章但 flush 已有队列 | 一致；新盖章落盘时序见 B37（已知） |
| 25 | 暂停状态下的切后台 / 回前台 | `engine.ts:131-141`、`:191-195`、`:354-393` | 暂停时 hidden 不更新 `lastActiveAt`；回前台 `tickSafe` 仅推平 `lastTickAt`；取消暂停按完整墙钟暂停时长顺延 13 项时限 | 一致（B22 既有：暂停=时间停止） |
| 26 | 未暂停切后台超过 120s 再回来 | `engine.ts:133-140`、`:224-234`；`offline.ts:142-171` | hidden 盖 `lastActiveAt`；回前台 dt > `OFFLINE_MIN_SECONDS` → 先换日再 `settleOffline`；离线期间不记 `totalPlaySec` | 一致（既有 `offline*` / `engineTick` 覆盖） |
| 27 | hidden / beforeunload 盖章与同一拍 flush | `engine.ts:134-137`、`:143-146`；`storage.ts:457-462`；`startupChainFuzz.spec.ts:525-580` | persist 订阅走 Vue 调度器（异步），同一拍 sync `flushSaveWrites()` 写不到刚盖的新戳；盘上最多落后一个 `ACTIVE_STAMP_MS`（5s）；方向安全 | **边界 B37**（已登记，不重报） |
| 28 | 迟到只读的 fail-open 写窗 | `singleWriter.ts:86-125`、`:105-108`；`storage.ts:337-344` | 500ms 超时先按写者放行；若迟到 null 前已有写入被 5s 定时器刷出，`blockSaveWrites()` 只能清队列、撤不回已写分片 | **边界**（B31/B41 fail-open 取舍；正常迟到远小于 5s） |
| 29 | 导入确认框打开时用户切后台 | `SettingsView.vue:839`；`engine.ts:131-141`、`:354-370` | 暂停期间 hidden 不盖章；回前台暂停保持；超长隐藏后不产生离线；B22 的两难仍然成立 | 一致（B22 边界，不重报） |
| 30 | Android 返回键 / Esc 关闭重置与导入确认框 | `BaseModal.vue:128`、`:246-260`；`ExitConfirmDialog.vue:64-77`；`SettingsView.vue:507`、`:553` | 可关顶层经 `closeTopModal()` emit close → `closeReset` / `closeImport` → resume；不可关顶层由 B40 修复挡住返回 | 一致（B40 修复复核） |
| 31 | 欢迎页导入失败 / 成功 | `WelcomeView.vue:190-207` | `onload` 内 pause → 失败 toast + resume；成功 `finishSaveImport()` 共享重载；未监听 `reader.onerror`（SettingsView 有） | 失败路径无引擎泄漏；读失败静默 → 观察（§七十五） |
| 32 | 重置成功收尾 | `save.ts:265-281`；`saveRoundTrip.spec.ts:396-448` | 清档成功后才 stop → seal → 内存 `started=false` → reload；失败不 stop / 不 seal / 不 reload | 一致（既有判据；失败盘面见 D4） |

## 七十四、真缺陷（已报 Lead，由修复提交收口）

D1~D4 均为**只读审计发现后先报 Lead**、Lead 已确认按真缺陷收口并由 Lead 在工作区修复；本任务未改产品源码。
下列行号与读数按基线 HEAD `83a47b1e`；修复后行为以 Lead 的提交与 `lifecycleAuditResidual.spec.ts` 为准。

### 74.1 D1 暂停所有权：SettingsView 异步读档与叠开的确认框

**界面 / 生命周期。** 设置页导入选择文件后，`onFilePicked` 在**读文件之前**就暂停引擎：

```text
SettingsView.vue:839   engine.pause();              ← 此时没有任何确认框、没有「已暂停」提示
SettingsView.vue:840   reader.onload = () => {
  840-857   有效档：只置 importConfirm = true（856），不 resume
  850-854   无效档：toast + pendingImport=null + engine.resume()（853）
};
SettingsView.vue:860-863  reader.onerror：toast + engine.resume()
SettingsView.vue:864       reader.readAsText(file)
SettingsView.vue:824-827  onUnmounted：仅 if (resetConfirm.value || importConfirm.value) engine.resume()
```

`engine.pause()` 本身无计数（`engine.ts:355-360`：`if (enginePaused.value) return`）。全仓
`engine.resume()` 只有 8 处：`SettingsView.vue:812/819/826/853/862/873/884` 与
`WelcomeView.vue:203`。读档途中发生下列任一情形，暂停就失去配对：

```text
① 组件在读档完成前卸载（路由切换 / 安卓返回）；
   有效档 onload 之后才到：importConfirm 写在已卸载组件的死 ref 上，
   不会渲染确认框、也不会走 closeImport/confirmImport 的 resume
   → enginePaused 永远 true；无弹窗、无横幅解释；engine.tick 停在 191-195；
     useNow / useGameClock / useGameNow 全冻；玩家仍在操作页面但修为/灵气/倒计时停摆
② 读档期间又点开重置确认框：openReset 的 engine.pause() 因已暂停而 no-op；
   之后无效档 onload（853）、reader.onerror（862）或 closeImport（873）任一 resume
   → 重置确认框还开着，引擎已恢复推进
③ FileReader.onabort 未处理；读档被中止时同样停在暂停态；组件已卸载后，
   无效档 onload 还会在别的页面上补一条迟到 toast
```

**可达性。** 路由离场有过渡（`style.css:4199-4227` 约 0.16~0.24s；`reduce-motion` 把
transition 压到 0.01ms）——低端 WebView / 大备份读得比离场慢，或开了减少动效后快速
切页/按安卓返回即可撞上；安卓返回键经 `ExitConfirmDialog` 走 `router.push`，不弹确认。
读档期间页面没有弹窗，`清空存档` 按钮可直接点开重置框，情形 ② 同理。

**修复建议（供 Lead 参考）。** 暂停的所有权不应落在「一次异步读文件」上：可把暂停改为
按当前打开的确认框 / 读档状态派生（或给 pause 加理由计数），读档成功后再进入确认框暂停；
`onload` / `onerror` / `onabort` 都检查组件是否仍挂载；`onUnmounted` 取消在途读档并释放
属于自己的那份暂停；不要让关闭一扇确认框无条件 resume 另一扇仍在的确认框。

### 74.2 D2 只读页跨零点误写：`useToday` 口径变更 + HomeView 换期未守只读

**口径变化。** `a1c46216` 把 `useToday()` 从 `useNow(30s)`（经 `useGameClock`，判
`enginePaused`）换成 `createTodayClock` 的本地零点一次性定时器（`useToday.ts:23-59`），
不再读 `enginePaused`，也不读 `saveReader`。`invariants.md` LM 组已把这点记为
「暂停语义的变化（观察）」。

**误写链。** `HomeView` 挂载时拿到 `today = useToday()`（`HomeView.vue:511`），并立刻挂
一个 `watch(today, { immediate: true })`（`533-540`）：

```text
HomeView.vue:536   rolloverDailyIfNeeded();
progress.ts:382-389  if (quests.daily.date !== today) quests.rolloverDaily(today, ...)
quests.ts:370-397    daily.value = { ...next, doneTiers: ..., apex: ... }（改内存）
```

这条链**没有任何 `saveReader` / `engine` 判断**。在只读页（多标签的后来者）上：

```text
跨零点 / 从后台恢复可见 / 挂在首页跨过零点
  → HomeView watch(today) 调 rolloverDailyIfNeeded()
  → 只读页内存里的日课板翻到今日（本页永远写不回去）
  → persist 订阅把 quests 排进 THROTTLED_STORAGE.setItem
  → writesBlocked=true 拦下 → announceBlockedWrite（storage.ts:301-307）
  → App.vue:391-393 toast「本页只读 —— 这一步没有保存,换到另一处继续吧」
```

玩家并没有做任何操作，却被提示「这一步没有保存」；而且这次后台写入会占用
`BLOCKED_NOTICE_WINDOW_MS`（5s）窗口，紧接着的真操作可能被静默压掉提示。此外只读页
的 `HomeView` 挂载时若存档里的 `daily.date` 落后（次日打开）也会跑 `immediate` 那次
换期；是否弹 toast 取决于异步路由分块加载与 `withBlockedSaveNoticeMuted` 的 0ms 窗口
先后，跨零点那次则稳定在窗口之外。

**实测。** 探针 P2（真 Pinia + 真持久化插件 + `saveReader=true` + `blockSaveWrites()`）：
先把日课板种到 `2000-01-01`，再调 `rolloverDailyIfNeeded()` —— 日课板变今日，订阅者
收到 `xuanshu.quests` 被拦下的通报；探针 P5：`engine.pause()` 期间用假时钟跨本地零点，
`createTodayClock` 的日号照翻（`enginePaused` 仍为 true）。

**可达性。** 正常多标签：只读页停在首页过夜，或隐藏跨零点后回前台。无需坏档，也不依赖
用户操作。当前其它页面（如 `CelestialView`）只把 `today` 用于派生今日题，不会改 store；
`SettingsView` 的暂停期间不挂 `useToday`，所以这一条目前实际落在只读页，而非重置/导入
确认框期间。

**修复建议（供 Lead 参考）。** 让 `HomeView` 的自动换期/日钟对只读页不生效（或只读页
保持快照语义，按第八轮 §66.1 的建议）；若要保留「跨零点只读页也显示今日板」，至少不应
触发「这一步没有保存」的玩家操作通报，并明确暂停时 `useToday` 的冻结口径（`invariants`
LM 组已留待产品裁决）。

### 74.3 D3 席位空出横幅闩锁

`startWriterWatch()`（`App.vue:344-355`）的逻辑是：

```text
每 3s: saveWriterFree().then((free) => {
  if (!free) return;
  writerFreed.value = true;                  ← 终态闩锁
  clearInterval(writerWatch);                ← 停表，之后永不复查
  ui.toast("另一处已关闭 —— 刷新本页即可继续游玩", "info");
});
```

`saveWriterFree()`（`singleWriter.ts:134-143`）只回答「这一刻 `locks.query()` 的 held +
pending 里有没有本锁」，**没有记忆、没有身份**。正常时序：

```text
写者持锁                         → false
写者关闭 / 刷新（锁释放，新页尚未取锁） → true  → App 置 writerFreed=true 并停表
另一个标签页刷新 / 新开一页取锁   → false → 但 App 已不再轮询，横幅仍是「另一处已关闭」
```

写者页刷新冷重载（HTML 解析 + 模块执行 + `main.ts` 顶部 await）在慢机/移动端可持续数百
毫秒到数秒，而只读页每 3s 探一次，有实际概率撞上这个空窗；另一种更简单的复现是写者
关闭后只读页横幅已显示「另一处已关闭」，玩家在别处重新打开游戏成为新写者，旧只读页
仍永久声称席位空着。此时点「刷新本页」只会再次变成只读页（与 `singleWriter.ts:128-133`
「宁可不提示，也不要让玩家以为刷新就能写」的注释相悖）。

`writerFreed` 在全文件只有 `= true` 一处（`App.vue:350`），没有任何回拨。与此同时
`onBlockedSaveWrite` 的提示（`App.vue:391-393`）也不看 `writerFreed`，席位已空出后仍说
「换到另一处继续吧」——横幅说刷新，toast 说去另一处，两处回执对不上实际锁状态。

**实测。** 探针 P3：用真 `saveWriterFree()` 对一套假 `LockLike` 走 `held → [] → held`，
结果为 `false → true → false`；源码检查确认 `App.vue` 无 `writerFreed.value = false` 路径，
被拦下 toast 文案不含 `writerFreed` 分叉。

**修复建议（供 Lead 参考）。** `writerFreed` 不应是终态闩锁：至少在写者席位重新被占时
能回到「已在另一处打开」，或在 `visibilitychange` 恢复可见 / 刷新前重新查询；探测表
不必只探到第一次 true 就停掉。被拦下提示应与横幅同源（席位空出后改为指「刷新本页」）。

### 74.4 D4 清档失败无回滚，回执称「清档没有执行」

清档与导入是同一页的两种不可逆动作，但失败时的处理不对称：

```text
storage.ts:152-162  clearOwnedSaveKeys()
  for (key of scanSaveKeys().keys) try { localStorage.removeItem(key) } catch {}
  return !hasSaveKeyLeftover();
  ← 单键失败不阻断其余键；可能已删掉一部分，最后的复核才返回 false

storage.ts:909-927  clearAllSave()
  if (!clearOwnedSaveKeys()) return false;   ← 已经删掉的分片不恢复
  dropPendingWrites(); ...

save.ts:265-281     resetGame()
  if (!clearAllSave()) return false;         ← 一样不回滚

SettingsView.vue:815-821 confirmReset()
  if (resetGame()) return;
  resetConfirm.value = false;
  engine.resume();
  ui.toast("清档没有执行 —— 本页可能只读,或浏览器拒绝改动存档。请刷新后重试。", "warn");
```

对比导入：`applyImportPayload`（`storage.ts:859-907`）在清空前 `snapshotOwnedSaveKeys()`，
失败时 `restoreOwnedSaveKeys(backup)` 并恢复 pending / 写盘失败状态，文案区分
「原档已保留」与「恢复失败」。清档失败则只回报 false。

**实测（探针 P4，真 `resetGame` / `clearAllSave` + 内存 localStorage 桩）。**

```text
① 两个分片：player 删除成功、game 的 removeItem 被 WebView 静默吞掉（不移除）
  → resetGame() = false；reload 未调用；disk 上 player 已消失、game 仍在
② Storage 枚举失效（key() 在 length 内返回 null，另有无关 blog.draft 撑住 length）
  → 已知分片 player/game 全被删掉；但 resetGame() = false（枚举不完整按失败回报）；
    disk 上 player/game 均不存在；reload 未调用
```

**后果与文案。** 玩家按 toast 的「请刷新后重试」刷新时，已经被删掉的分片不会恢复；
若页面不刷新，`resetGame` 失败后 `engine.resume()` 会让心跳继续，但**只有发生变更的
store 会重新落盘**——被删且之后没再变更的分片（如未动的 `inventory` / `settings` /
`lore`）会静默缺失，下次启动读到半档。第二行「分片全清掉了却回报 false」更直接地
让回执与盘面相反。只读页上同一句 toast 还建议「请刷新后重试」，但只读页刷新不会变成
写者（与顶部横幅的「另一处已关闭才刷新」相矛盾）；三种失败原因（只读 / 拒绝删除 /
枚举不完整）共用同一句「可能只读，或浏览器拒绝」，也无法让玩家采取正确动作。

**修复建议（供 Lead 参考）。** 清档失败应像导入一样在破坏性删除前留下快照并在失败时
恢复（或把 `clearOwnedSaveKeys` 的删除也做成先快照、删不干净就回滚）；回执需区分
只读 / 存储拒绝 / 枚举不完整，只读页不应建议「刷新后重试」。既有
`src/utils/clearSave.spec.ts` 的「Storage 枚举失效时，已知分片仍应尽力删除」钉的是旧
「尽力删除不回滚」口径，随 D4 修复需同步改判据（本轮在并行修复工作区跑该 spec 时
该断言已因 `clearOwnedSaveKeys` 改动而变红，见 §七十八）。

## 七十五、边界与既有登记

### 75.1 B22（既有，不重报）：暂停 = 时间停止，离线产出为 0

`engine.pause()` 期间修为 / 灵气不增、tick 不写档；取消时 13 项在途时限全部按暂停时长顺延，
buff 保留；同一段墙钟若不暂停、页面冻结超过 120s 则走离线结算（`platformPauseFuzz.spec.ts`
的 B22 两条；本轮复跑全绿）。设置页重置 / 导入确认打开时切后台两小时，回来的口径仍是
「时间停止」：buff 还剩原来的量、修为 +0 —— 这是已登记的产品取舍，不按缺陷重报。

### 75.2 B37（既有，不重报）：hidden / beforeunload 的盖章异步落盘

`engine.ts:131-146` 注释写「盖完时间戳再刷盘」，但 persist 订阅经 Vue 调度器异步执行：
同一拍同步 `flushSaveWrites()` 只写已入队分片，新 `stampActive` 最多落后一个
`ACTIVE_STAMP_MS`（5s）才落盘（`startupChainFuzz.spec.ts:525-580` 的 B37 两条钉住）。
方向安全：下次归来把这 ≤5s 算离线（略多给挂机收益），不会把缺席算进 `totalPlaySec`。
本轮复核未改判；注意它叠加 B22 时，长时间暂停后页面被系统丢弃的最后一次盖章仍可能
落在磁盘旧值（`lastActiveAt` 还是暂停起点），下次启动把这段算作离线的具体幅度取决于
页面是否触发 pagehide / 后台冻结时机，[INFERENCE] 未另立探针测量，仍归 B22/B37 边界。

### 75.3 B41（已修复，复核通过）

`App.vue:357-369` 的 `watch(saveReader)` + `onLateReadonly()`（`App.vue:361-365`）已补齐
引擎停机、内存修形与 3 秒席位探测；旧路径 `blockSaveWrites()` 仍在 `singleWriter.ts:105-108`
封住写盘。初始只读页的 `repairReaderSaveShape()`（`App.vue:418-420`）与写作页 `engine.start()`
并存，写盘闸与静音通报见 `B34`。`writerRoleFuzz.spec.ts:297-309` 源码判据与既有测试均绿。
仅余 D3 的横幅状态对账与 D1 的确认框暂停所有权问题。

### 75.4 只读页快照钟仍走墙钟（观察，待产品裁决）

只读页不启引擎，但 `enginePaused` 为 false，`gameNow()` 返回 `Date.now()`；`useNow` /
`useToday` / `useGameNow` 照常 tick。于是只读页上的倒计时 / 到期派生读数会随墙钟变化：
例如 `faceWall.ts:167-172` 的 `heartDemonSpan()` 直接用 `Date.now()`，`earlyGameService.ts:256-258`
的 `getRetreatRemainingSec()` 默认 `gameNow()`（只读页=墙钟），`player.ts:355` 的
`activeDivination` 也判 `gameNow()`；倒计时能走到 0、`isRetreating()` 变 false、心魔 / 卦象
在界面上过期，而内存里的 store 快照（buff / divination / session）从未被引擎 prune / 结算。
这条不是 D2 的专属问题，而是「只读页只读写、不冻结读」的总体口径；第八轮 §66.1 曾建议
只读页维持快照语义，当前实现只对日课板被 D2 打破，其余到期读数仍走墙钟。是否冻结
`useNow` / `useToday` / 到期判定，需产品裁决；本任务不按真缺陷扩修，登记在此。

### 75.5 迟到只读的 fail-open 写窗（既有取舍）

`singleWriter.ts:86-125` 在 Web Locks 回调超过 500ms 时先按写者放行；若回调在 5s
`SAVE_FLUSH_MS` 之后才回 null，期间排队的写入可能已被刷出，`blockSaveWrites()` 只能
丢弃剩余队列、无法撤回已落盘分片（B31/B41 的 fail-open 取舍；正常迟到远小于刷盘间隔）。

### 75.6 欢迎页导入读失败无回执（小缺口）

`WelcomeView.vue:190-207` 的 `onFilePicked` 没有 `reader.onerror`（SettingsView 有
`SettingsView.vue:860-863` 的 toast + resume）。欢迎页读文件失败时没有暂停，所以不会
泄漏引擎，但玩家点完「选择存档文件」后看不到任何失败说明；属低危观察，未列为 D1~D4。

## 七十六、误报排除 / 已守复核

1. **暂停期间的修为 / 灵气 / buff / 离线结算口径一致**：`engine.ts:188-195` 暂停时
   `tick` 早退；`engine.ts:362-393` 恢复时只顺延 13 项时限（buff、问卦、区域事件、突破
   准备、顿悟冷却、镇压 since、区域战绩 lastUpdateAt、历练会话 endsAt/nextBattleAt、
   妖气复聚 clearedAt、待决际遇 pendingEventSince、顿悟窗口、巡游窗口），不调用
   `settleOffline`；既有 `platformPauseFuzz.spec.ts` + `pauseShiftsAllClocks.spec.ts`
   全绿；本轮探针 P1 复核 `gameClock` 暂停 60s 零回调、`gameNow()` 冻结。
2. **重置 / 导入确认框关闭路径均恢复引擎**：取消按钮 / 右上合 / 背景点击 / Esc 都经
   `BaseModal` emit close → `closeReset` / `closeImport` → `engine.resume()`；Android 返回
   键在可关顶层经 `closeTopModal()` 同样走宿主 close（B40 对不可关顶层的拦截不影响
   可关确认框）；`onUnmounted` 对 `resetConfirm || importConfirm` 的兜底 resume 正确。
   只有 D1 的在途读档 / 叠开情形不在这些路径覆盖内。
3. **导入成功与失败的落盘 / 回滚 / 收尾**：`finishSaveImport` 只在一处（`save.ts:305-311`），
   欢迎页与设置页都调用它且不各自封存 / 重排重载（`importCorruption.spec.ts:420-447`）；
   顺序 toast → `sealStorageWrites()` → 800ms reload 正确；`applyImportPayload` 的
   快照 / 恢复 / pending 回滚见 `storage.ts:859-907`，失败文案区分「原档已保留」与
   「恢复失败」；只读页导入被 `assertWritable` 拦下，不会改动盘；toast 层 z-70 压在
   弹窗 z-50 之上，欢迎页导入弹窗未关也不挡回执。D4 只涉及清档失败侧。
4. **只读页启动修形与 store 闸**：初始只读页跑 `repairReaderSaveShape()` 并通过
   `withBlockedSaveNoticeMuted` 静音修形引起的写入通报；`market.sync / collectConsign`、
   `bounty.sync`、`apprentice.sync / collectFinished` 四处按 `saveReader` 闸拦下，
   `settleReturn` 在只读页无副作用（`readOnlySettle.spec.ts` 全绿）。唯一漏网的是
   `rolloverDailyIfNeeded`（D2）。
5. **B41 迟到只读本身收口完整**：`watch(saveReader)` + `onLateReadonly` 三件套存在并接上；
   `singleWriter` 迟到 null 分支会 `blockSaveWrites()`；`writerRoleFuzz.spec.ts` 的 B41
   源码判据与迟到只读行为用例全绿；`onMounted` 初始只读分支也调用 `startWriterWatch()`。
   不把 D3 的横幅状态问题误归到 B41「未停机」上。
6. **`useToday` 的零点定时器语义本身正确**：`createTodayClock` 的 `visibilitychange`
   恢复对齐、`stop` 幂等、零点翻页在 `dailyChallengeRollover` / `localMidnightClockLaws`
   中已证；B90 窗口已收紧为一个 tick。问题只在它与 `enginePaused` / `saveReader` 的
   口径不再同步（D2 + 第八轮旧表述）。
7. **暂停入口与 `useToday` 消费者当前不重叠**：全仓 `engine.pause()` 仅
   `SettingsView.vue:807` 与 `:839`（以及 `WelcomeView.vue:199`），`useToday()` 仅
   `HomeView.vue:511` 与 `CelestialView.vue:534`，设置页不挂日钟 —— 故「重置 / 导入
   确认期间切题」在当前路由结构下正常流程观察不到；不要把 D2 误说成「确认框开着就换题」。
   但一旦 D1 的暂停泄漏把用户带回首页，日钟与暂停就会分叉（P1/P5 可叠加复现）。
8. **写者页暂停 / hidden 路径与既有测试**：`engine.onVisibility` hidden 未暂停才盖章、
   `onUnload` 盖章 + flush 的先后关系由 `startupChainFuzz.spec.ts` 两条可见性用例钉住；
   暂停时 hidden 不盖章、回前台只推平 tick 基准与 `platformPauseFuzz` 的 B22 一致；
   未发现新的可见性暂停泄漏（除 D1 的确认框所有权）。

## 七十七、可执行最小复现

以下探针在基线 HEAD `83a47b1e` 的干净工作区（Lead 并行修复前）以真 Pinia / 真 engine /
真 `saveWriterFree` / 真 `resetGame` 运行；三个临时 spec 全部通过（`bunx vp test run`
退出码 0），跑完已删除。命令模板：

```bash
cd /workspace/xian
bunx vp test run src/core/tmpAudit9.spec.ts src/core/tmpAudit9b.spec.ts src/core/tmpAudit9c.spec.ts
```

### P1（D1）：异步读档期暂停无主 + 叠开确认框提前 resume

```ts
import { resetPinia } from "@/test/specKit";
import { readSource } from "@/test/readSource";
import { engine } from "@/core/engine";
import { enginePaused, gameNow } from "@/core/enginePause";
import { gameClock } from "@/composables/useGameClock";

resetPinia();
const src = readSource("src/views/SettingsView.vue");
const fn = src.slice(src.indexOf("function onFilePicked"), src.indexOf("// ---- 导入确认流程"));
expect(fn.indexOf("engine.pause()")).toBeGreaterThan(0);
expect(fn.indexOf("reader.readAsText(file)")).toBeGreaterThan(fn.indexOf("engine.pause()"));
expect(src.slice(src.indexOf("onUnmounted(() => {"), src.indexOf("function triggerImport")))
  .toContain("if (resetConfirm.value || importConfirm.value) engine.resume()");
// 有效档 onload 分支（importConfirm.value = true 到 reader.onerror 之间）没有 engine.resume()

engine.pause();                       // onFilePicked 在读之前暂停
const frozenAt = gameNow();
const tick = vi.fn();
const stop = gameClock(tick, 1000);
vi.advanceTimersByTime(60_000);       // 读档途中卸载 + 有效档 onload 都没有 resume
expect(enginePaused.value).toBe(true);
expect(gameNow()).toBe(frozenAt);
expect(tick).not.toHaveBeenCalled();
stop();

engine.resume();
engine.pause(); engine.pause();       // 选档暂停 + 读档期间又开重置框（pause 幂等）
engine.resume();                      // closeImport / closeReset 任一关闭即无条件 resume
expect(enginePaused.value).toBe(false); // 另一扇确认框还开着，引擎已放行
```

实测读数：

```text
P1 { enginePausedAfterUnmountValidOnload: true, gameNowFrozen: true,
     gameClockCalls: 0, oneResumeAfterTwoPauses: false }
```

### P2（D2）：只读页跨零点换期触发「这一步没有保存」通报

```ts
import { nextTick } from "vue";
import { bootStores, installStorage } from "@/test/specKit";
import { resetSaveReader, saveReader } from "@/core/singleWriter";
import { blockSaveWrites, onBlockedSaveWrite, storageKey } from "@/utils/storage";
import { rolloverDailyIfNeeded } from "@/core/progress";
import { useQuestsStore } from "@/stores/quests";
import { usePlayerStore } from "@/stores/player";
import { todayStr } from "@/utils/time";

installStorage();
bootStores();
const quests = useQuestsStore();
usePlayerStore();
quests.rolloverDaily("2000-01-01", false); // 先种一份昨日账（尚未封写）
await nextTick();
saveReader.value = true;
blockSaveWrites();
const notices: string[] = [];
onBlockedSaveWrite((key) => notices.push(key));
rolloverDailyIfNeeded();                   // HomeView 的 watch(today) 调的就是这一句
await nextTick();
expect(quests.daily.date).toBe(todayStr());
expect(notices).toContain(storageKey("quests"));
```

实测读数：

```text
P2 { saveReader: true, dailyDate: "2026-12-15", blockedNotices: ["xuanshu.quests"] }
```

### P3（D3）：`saveWriterFree` 瞬时 free 被 App 闩锁成终态

```ts
import { readSource } from "@/test/readSource";
import { SAVE_WRITER_LOCK, saveWriterFree, type LockLike } from "@/core/singleWriter";

let held = [{ name: SAVE_WRITER_LOCK }];
const locks: LockLike = {
  request: async () => null,
  query: async () => ({ held, pending: [] }),
};
expect(await saveWriterFree(locks)).toBe(false); // 写者在席
held = [];                                       // 写者关页 / 刷新空隙
expect(await saveWriterFree(locks)).toBe(true);  // App 会置 writerFreed=true 并清表
held = [{ name: SAVE_WRITER_LOCK }];             // 新写者占回 / 只读页刷新
expect(await saveWriterFree(locks)).toBe(false);

const app = readSource("src/App.vue");
const watch = app.slice(app.indexOf("function startWriterWatch"), app.indexOf("function onLateReadonly"));
expect(watch).toContain("writerFreed.value = true");
expect(watch).toContain("window.clearInterval(writerWatch)");
expect(app).not.toContain("writerFreed.value = false");
expect(app).toContain("换到另一处继续吧");
```

实测读数：

```text
P3 { free: false -> true -> false, appHasWriterFreedReset: false,
     blockedToast: "本页只读 —— 这一步没有保存,换到另一处继续吧" }
```

### P4（D4）：清档失败无回滚 / 枚举失效误报「清档没有执行」

```ts
import { resetGame } from "@/core/save";
import { dropPendingWrites, storageKey } from "@/utils/storage";

// 公共桩：FakeStorage + window.location.reload spy + document + localStorage
// 用例 ①：removeItem 对 game 静默失败，player 正常删除
const disk1 = new Map([[storageKey("player"), "player-save"], [storageKey("game"), "game-save"]]);
stubEnv(disk1, (key) => { if (key !== storageKey("game")) disk1.delete(key); });
expect(resetGame()).toBe(false);
expect(disk1.has(storageKey("player"))).toBe(false); // 原档已被删掉一片
expect(disk1.has(storageKey("game"))).toBe(true);

// 用例 ②：Storage 枚举失效（key() 返回 null），另放无关键撑住 length
const disk2 = new Map([[storageKey("player"), "p"], [storageKey("game"), "g"], ["blog.draft", "keep-me"]]);
stubEnv(disk2, (key) => void disk2.delete(key), () => null);
expect(resetGame()).toBe(false);                      // 回报失败
expect(disk2.has(storageKey("player"))).toBe(false);  // 但已知分片全被删
expect(disk2.has(storageKey("game"))).toBe(false);
```

实测读数：

```text
P4 ① { resetGame: false, reloadCalls: 0, playerShard: false, gameShard: true }
P4 ② { resetGame: false, reloadCalls: 0, playerShard: false, gameShard: false, blogDraft: "keep-me" }
```

### P5（D2 配套）：暂停期间日钟照翻（第八轮 §67.6 已过时）

```ts
import { engine } from "@/core/engine";
import { enginePaused } from "@/core/enginePause";
import { createTodayClock } from "@/composables/useToday";

vi.useFakeTimers();
vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 50, 0));
engine.pause();
const clock = createTodayClock(Date.now());
const before = clock.day.value;
vi.advanceTimersByTime(11_000);
expect(enginePaused.value).toBe(true);
expect(clock.day.value).not.toBe(before);
clock.stop();
```

实测读数：

```text
P5 { enginePaused: true, dayFlippedAcrossMidnight: true }
```

## 七十八、运行结果与范围证据

### 78.1 本轮实际跑过的

```text
基线临时探针（真 Pinia / 真 engine / 真 saveWriterFree / 真 resetGame）
  src/core/tmpAudit9.spec.ts / tmpAudit9b.spec.ts / tmpAudit9c.spec.ts
  Test Files  3 passed (3)；Tests  8 passed (8)；Duration 1.78s；exit=0；跑完已删除
相关既有 spec 批（27 文件；在 Lead 并行修复中途的工作区运行；截至写入 HEAD 仍为 `83a47b1e`，修复未提交）
  enginePause / pauseShiftsAllClocks / fuzz:platformPauseFuzz /
  fuzz:retreatEnlightenmentFuzz / fuzz:writerRoleFuzz / fuzz:startupChainFuzz /
  singleWriter / startupOrder / saveRoundTrip / importCorruption / engineTick /
  offlineClockSkew / saveFailureNotice / saveMigration / mainWiring / settingsWiring /
  dailyChallengeRollover / dailyRewardTier / formal:dailyRolloverLaws /
  formal:localMidnightClockLaws / stores:readOnlySettle / ui:resetConfirmGuard /
  ui:resetShowsLoss / ui:modalStack / utils:clearSave / utils:savePersistence / utils:storage
  Test Files  25 passed | 2 failed (27)；Tests  226 passed | 2 failed (228)
  失败项：
    src/utils/clearSave.spec.ts
      「Storage 枚举失效时…已知分片仍应尽力删除」在并行 D4 修复改掉
      clearOwnedSaveKeys 行为（先快照、失败回滚）后变红；该断言钉的是旧口径，待
      Lead 修 D4 时同步改判据（非本任务改动）。
    src/core/singleWriter.spec.ts
      批内「没有 Web Locks 的老内核」偶发 expected true got false；单独复跑
      `bunx vp test run src/core/singleWriter.spec.ts src/utils/clearSave.spec.ts`
      该文件 9 passed（clearSave 仍为上述旧断言红）。
bun run type-check（vue-tsc -b）
  exit=0（当前含 Lead 修复在工作区，type-check 通过）
```

### 78.2 没跑的

全量 `vp test`、真浏览器门（`layout-check` / `ui-smoke`）、真机 `visibilitychange` /
`pagehide` / 安卓返回键验证、git 提交与推送不在本轮范围；本轮未改产品，故未对产品做
故障注入；D1~D4 的探针在基线 HEAD `83a47b1e` 上得到读数（详见 §七十七）。

### 78.3 范围证据

- 本任务只追加 / 更正 `docs/verification/copy-vs-settlement.md`；临时探针已删除；
  未提交 git；未修改任何产品源码。
- 读过的源码面见 §七十二；已复核的既有结论：本文件第五轮（B90 / 倒计时）、第六轮
  （空闲 / B18）、第七轮（B15/B16/B17/B20）、第八轮（B90/B91/§66.1/§67.6）、
  `docs/verification/invariants.md` 第十 / 十五 / 十六 / LM 组、
  `docs/verification/property-tests.md` 第十 / 十五 / 二十二 / 五十二 / 五十五批。
- 并行走查（非本任务改动，勿混入本任务 diff）：截至报告写入，工作区另有 Lead 为
  D1~D4 做的 `M README.md`、`M docs/development.md`、`M docs/verification/property-tests.md`、
  `M scripts/test-report.mjs`、`M src/App.vue`、`M src/core/progress.ts`、
  `M src/utils/storage.ts`、`M src/views/SettingsView.vue` 与未跟踪
  `src/core/lifecycleAuditResidual.spec.ts`。本报告基线读数与行号按 HEAD `83a47b1e`；
  修复状态以 Lead 的提交为准。
- 第八轮过期表述已在本文件就地注明更正：表 #10 / #18 / #25、§66.1、§66.4、§67.6、
  §70.4，均指向本轮 §七十四 D2 与 §七十六（`useToday` 不再随 `enginePaused` 冻结；
  `HomeView` 已 `watch(today)`，只读页会换期并触发 D2）。

## 七十九、判据建议与遗留

1. **D1（暂停所有权）**：判据应锁「确认框 / 在途读档与 `enginePaused` 的配对」而不是
   锁函数名：读档中卸载后 onload 有效档不改变暂停态或不再泄漏；`onabort` 也恢复；
   两扇确认框叠开时关闭一扇不得放行另一扇。可把暂停改为引用计数 / 按打开中的暂停方
   派生，再由源码或状态机判据守住。
2. **D2（只读页换期）**：补「`saveReader=true` 时 HomeView 的 `watch(today)` 不产生
   `quests.daily` 变更 / 不触发被拦下写入通报」；若产品决定只读页保留快照，则
   `useToday` / `rolloverDailyIfNeeded` 的只读边界也要由判据守住；同时更新第八轮
   §67.6 / 表 #25 / §66.1 / §66.4 的旧断言（已在本报告更正）。
3. **D3（席位空出闩锁）**：补「写者释放 → 席位空出 → 新写者占回」三态转换，断言横幅
   回到「已在另一处打开」而非永久「另一处已关闭」；被拦下写入文案应与横幅同源读
   `writerFreed`。既有 `writerRoleFuzz.spec.ts` 的 B41 源码判据只查函数存在，抓不住
   这个状态闩锁。
4. **D4（清档失败回滚）**：若 `clearAllSave` 改成失败即恢复快照，现有
   `clearSave.spec.ts` 的「枚举失效仍尽力删除」须改为「失败回滚、原档仍在」；另补
   `resetGame()` 失败时盘面分片不变、不 reload、不误报「清档没有执行」与只读页
   toast 不再建议刷新重试。`confirmReset` 的三类失败（只读 / 删不掉 / 枚举不完整）
   文案应可行动。
5. **边界待裁决（不擅自扩修）**：
   - §75.4 只读页快照钟（`useNow` / `useToday` / 到期派生读数）是否随只读/暂停冻结；
     `invariants.md` LM 组已留「暂停期是否翻日」的产品裁决。
   - §75.5 迟到只读 fail-open 已刷出的写无法撤回（B31/B41 取舍）。
   - §75.6 欢迎页 `reader.onerror` 缺回执；可顺手对齐设置页的 toast。
   - B22（暂停=时间停止）与 B37（盖章异步）的既有取舍不改判；B41 迟到只读收尾保持。

# 第十轮：开场 / 创角 / 转世 / 更新提示与错误回执同源审计（基线 HEAD `39475603`）

本轮只读审计：专查开场与创角（欢迎页 / 建号页，含导入失败回执、校验失败原因、重复点击与
按钮禁用）、转世（兵解往生帖与往生三程：预览 vs 确认后的实际结算、不可用原因、取消 / 关闭）、
必须作答框（UpdatePrompt、离线归来、突破结果、际遇、入山契、登临真仙导览、限时机缘卷）的
关闭路径与返回键，以及空态 / 错误态（坏档、导入拒绝、离线提示）。审计阶段只读、未改产品
源码；本任务只追加本文件，临时探针跑完已删；不提交 git。基线工作区干净，HEAD `39475603`。
审计期间 Lead 已在主工作区修复 D1–D5（`ReincarnationDialog.vue`、`BreakthroughResultDialog.vue`、
`core/reincarnation.ts`、`core/uiPort.ts`、`stores/game.ts`，并新增 `src/core/audit10Residual.spec.ts`
及配套 README / development / property-tests / test-report 改动，这些改动均非本任务所写）；
本报告的行号与探针读数按基线 HEAD 记录，修复落地与复验见 §八十九。

先查档案：本文件第五轮（按钮 `:disabled` 36 个 .vue / 76 个绑定，含 CreateView、
RebirthDialog、ReincarnationDialog 的门）、第六轮（空闲 / 回执）、第七轮、第八轮、第九轮
（暂停 / 导入 / 切后台）；`docs/verification/invariants.md` 的 B35 / B37 / B38 / B40 / B41 /
F48 / F49 / TL-4；`docs/verification/property-tests.md` 的 F17–F19、F49、B38、
§「发现的疑点」第 1 条（`exportedAt` 口径差）；`docs/development.md` 的「转世三程的弹窗链」
与「第 199 轮：走一遍新玩家的第一段路」。已登记项不重报。

## 八十、结论摘要（第十轮）

| 判定 | 数量 | 条目 |
| --- | ---: | --- |
| 真缺陷（已报 Lead，Lead 已在工作区修复，见 §八十九） | 5 | D1 手动往生三程无取消 / 退出入口，与两句「仍可停步 / 回到这一页」承诺相悖；D2 离线中寿元走尽时旧世回执在转世后仍留、数字已清零，且两扇必须作答框叠开；D3 坏档 / 导入档的 `game.createProfile` 坏形状会打崩建号页；D4 突破失败结果框印「炼气·四层 → 炼气·四层」；D5 择生道号留白时的占位符是新随机草稿，实际落账是旧号 |
| 边界（按 Lead 裁决登记，见 §八十四） | 4 | B10 建号字数读数与输入上限单位 / 常数不同源；B11 `exportedAt` 口径差（沿用 `property-tests.md:7108` 疑点 1，本轮复核为欢迎页收、设置页拒）；B12 坏片提示只在隔离当次启动存在、重启即消失且 `game` 坏片时设置页不可达；B13「功法回一层」在百世老修 / 大乘道统下不成立 |
| 观察（低危，未计缺陷） | 1 | W1 欢迎页 2.5s 转场定时器不随卸载清理 |
| 误报排除 / 已守复核 | 8 类 | 欢迎页导入失败回执（`onerror` 已修）与暂停配对；CreateView 重复点击 / 重掷 / 额度禁用的同源门；转世预览 vs 结算（道果 / 宿慧 / 阶名 / 材料 / 功法层数 / 灵根）；转世确认门与空池放行；必须作答框的关闭按钮 + Esc / 安卓返回（B40）；UpdatePrompt 状态机与「稍后」记账；OfflineRewardDialog 数值为前后差额；空态与 EventDialog 超时自动结算回执 |

五条真缺陷的共同形状是**「承诺已写在界面上，但可走通的路径里没有对应的那个动作 / 那一份
事实」**：

```text
D1  文案说「往生三程里仍可停步 / 此前都还来得及回到这一页」，三程却全是 closable=false，
    唯一清 view 的代码在不可逆的 confirmReincarnation 里
D2  离线卷与往生卷都从 core 同拍发出、都 closable=false，但转世不清 offlineSummary，
    归来卷也不随旧世结算作废
D3  game.sanitize 只把 createProfile 判成「是不是对象」，建号页当成 LinggenProfile 直接读
D4  失败时 core 把 toLabel 填成当前境（注释称「不用它」），模板却无条件打印 from → to
D5  hint 说留白沿用旧号，输入框的 placeholder 却写 view.nameDraft（新随机草稿）
```

## 八十一、口径与覆盖

```text
开场       WelcomeView onStart / confirmStart / OpeningPact（勾选门、再想想、Esc / 返回）
           欢迎页导入 onFilePicked（onload / onerror / finishSaveImport / 回执层级）
           隐私 / 关于对话框；WarpPortal 转场（2.5s）；highlights 与 REALMS / WORLDS 同源
创角       CreateView name / nameFact / maxlength / trim+slice / 随机取号 / 逆天改命 / 额度尽
           begin()：starting、开局赠礼顺序、SpiritRootReveal、worldEnter、重复点击
           坏档 createProfile 的形状与开局渲染读取
转世       RebirthDialog：canRebirth 门槛、military 往生帖、逆旅契签立、兵解转世 → prepare
           ReincarnationDialog：辞世 / 回照 / 择生三程、confirmGate、gongfaKeep、floorBrief、
           灵根对照、道果落账、道号输入、命题 / 天赋空态、取消 / 回退 / 确认
           core/reincarnation prepareReincarnation / confirmReincarnation 的每个字段
更新提示   App updateReady / onUpdateLater；useServiceWorkerUpdate 全部状态机
必须作答   UpdatePrompt（非 modal）、OfflineRewardDialog、BreakthroughResultDialog、
           三程 ReincarnationDialog、EventDialog、OpeningPact、TutorialDialog、
           OpportunityScroll、BaseModal 栈与 ExitConfirmDialog 返回键
离线       settleOffline 的 diedInAbsence / notes / summary / capped；setup 的摘要逐项
突破       attemptBreakthrough 成功 / 失败两个 view；BreakthroughResultDialog 全部文案
坏档       prepareLocalSave / preflightScan / corruptedNotice / SettingsView 损坏提示；
           导入链 importSaveText / inspectImportText / validateImportPayload / importRejectReason
```

覆盖的源码面：`src/views/{WelcomeView,CreateView,SettingsView}.vue`、
`src/components/character/{RebirthDialog,ReincarnationDialog,ReincarnationStageRail}.vue`、
`src/components/common/{UpdatePrompt,BaseModal,ExitConfirmDialog,SpiritRootReveal,WarpPortal,ToastHost,PrivacyDialog,AboutDialog,FolioChapterHead}.vue`、
`src/components/opening/{OpeningPact,OpeningBackdrop}.vue`、
`src/components/offline/OfflineRewardDialog.vue`、
`src/components/cultivation/BreakthroughResultDialog.vue`、
`src/components/adventure/EventDialog.vue`、`src/components/earlygame/OpportunityScroll.vue`、
`src/components/celestial/TutorialDialog.vue`、`src/App.vue`、`src/main.ts`、
`src/router/{index,guard}.ts`、`src/stores/{ui,game,player,settings,resources}.ts`、
`src/core/{reincarnation,breakthrough,offline,engine,save,uiPort,progress}.ts`、
`src/ui/{modalStack,reincarnationDesk,unit?}.ts`（实际：`modalStack.ts`、`reincarnationDesk.ts`）、
`src/utils/{storage,nameLimit,random,gnum,format}.ts`、
`src/composables/useServiceWorkerUpdate.ts`、`src/data/{samsara,realms,constants}.ts`。

## 八十二、审计表

行号按基线 HEAD `39475603` 核对。`判定` 列：真缺陷 / 边界 / 已守 / 误报排除 / 观察。

| # | 范围 / 动作 | 源码位置 | 承诺 / 结算对照 | 判定与结论 |
| ---: | --- | --- | --- | --- |
| 1 | 欢迎页「启封入山」→ 入山契 | `WelcomeView.vue:172-187`、`OpeningPact.vue:85-90` | 未勾选时「署印入山」`:disabled="!agreed"`，`confirmPact` 再 `if (!agreed.value) return`；开契重置勾选（`watch open`） | 已守（`openingConsentGate` / `openingDesk` 通过） |
| 2 | 欢迎页导入：读文件失败回执 | `WelcomeView.vue:193-214` | `reader.onerror` 发 toast「这个文件读不出来,换一个再试」；`onload` 内才 `engine.pause()`，失败 `engine.resume()`；`input.value=""` 允许重选 | 已守（第九轮 §75.6 的缺口已修；暂停配对正确） |
| 3 | 欢迎页导入：校验失败原因 | `WelcomeView.vue:197-206`、`core/save.ts:92-130` | 解析 / 标识 / 版本 / 数据段 / `game` / `player` 各有独立错误句；失败 toast + resume；成功 `finishSaveImport` 共用收尾 | 已守（错误句与 Settings 同一函数） |
| 4 | 欢迎页导入 vs 设置页导入：`exportedAt` | `WelcomeView.vue:200`、`SettingsView.vue:868-885`、`core/save.ts:181` | 欢迎直调 `importSaveText`（`validateImportPayload` 不看 `exportedAt`）；设置走 `inspectImportText`（要求数字 `exportedAt`，否则不开框并按 `importRejectReason ?? "这份存档无法导入"` 回执） | 既有登记（B11；`property-tests.md:7108` 疑点 1） |
| 5 | 欢迎页转场定时器 | `WelcomeView.vue:180-187` | `setTimeout(() => router.push("/create"), 2500)` 未保存句柄 / 未在卸载清理；转场层 `pointer-events:none` | 观察 W1（低危，见 §84.5） |
| 6 | 欢迎页首屏数字 / 三则 | `WelcomeView.vue:16,28,38,42,166-170` | `WORLDS.length`、`REALMS.length` 现读数据；三则与机制一致 | 已守 |
| 7 | 建号页道号字数读数 | `CreateView.vue:43-49,202-205` | `nameFact` 按 `trim()` 后码点计数，输入框 `maxlength=PLAYER_NAME_MAX` 按 UTF-16 码元；`"8 字"` 与「最多八字」写死 | 边界 B10（见 §84.1） |
| 8 | 建号页道号落名 | `CreateView.vue:43,247`、`stores/player.ts:588-592` | 留白 / 全空白 → `"无名散修"`；`trim().slice(0, PLAYER_NAME_MAX)`；与 hint 一致（除 B10 的单位 / 常数问题） | 已守 |
| 9 | 建号页重复点击 / 重掷 / 额度穷尽 | `CreateView.vue:129-135,214-219,233-238,244-264` | `starting` 先置真、`begin` 再挡；按钮 `:disabled="starting"`；`reroll` 同守 `starting || rerollExhausted` 且按钮灰、文案「额度已尽」；`begin` 只发一次开局赠礼 | 已守（第五轮 #50/#51 复核；`openingGift` 通过） |
| 10 | 建号页坏档 `createProfile` | `stores/game.ts:52`、`CreateView.vue:82,106,200-201` | `asObjectOrNull` 放行 `{gradeName:"玄灵根"}` 这类对象；建号页直接读 `roots.length` / `growthMult.toFixed` | **真缺陷 D3**（见 §83.3） |
| 11 | 创角成功转场 / `worldEnter` | `CreateView.vue:244-263`、`HomeView.vue:499-501`、`SpiritRootReveal.vue:67-117` | 赠礼 → `markStarted` → toast；`worldEnter` 由首页读后清空；鉴定动画卸载后不再回调 | 已守（`openingGift`、`SpiritRootReveal` 卸载防御） |
| 12 | 兵解往生帖门槛与不可用原因 | `RebirthDialog.vue:39-46,477-485`、`core/reincarnation.ts:48` | `canRebirth = major >= MANUAL_REBIRTH_MIN_MAJOR`；按钮禁用 + 门句「尚差 N 境」；`rebirth()` 再兜一次 toast；`MANUAL_REBIRTH_MIN_MAJOR` 与 `REALMS[...]` 同源 | 已守（第五轮 #17 复核） |
| 13 | 逆旅契不可用原因 | `RebirthDialog.vue:343-351`、`core/lifeTrialService.ts:103-114` | 按钮 `:disabled="!canSignLifeTrial(t.id)"`；`trialCostText` 给「此生已签 / 尚差 N 道果 / N 道果」；道果不足与已签同源 | 已守（规则非纯逆境属数据层，第五轮 #18） |
| 14 | 手动兵解 → 往生三程的取消 / 关闭 | `RebirthDialog.vue:57,294,477-484`；`ReincarnationDialog.vue:3,127,375,765,918-928`；`core/reincarnation.ts:294` | 文案承诺「此前都还来得及回到这一页」「往生三程里仍可停步」；三程全 `:closable="false"`、无 `@close`；唯一清 `ui.reincarnation` 是 `confirmReincarnation`；第三程只能回退到第二程 | **真缺陷 D1**（见 §83.1） |
| 15 | 往生三程：预览 vs 确认后的结算 | `core/reincarnation.ts:151-244,280-449`、`ReincarnationDialog.vue:145-733` | 道果 / 宿慧 / 阶名 / `knownMaterials` / `gongfaKeep` / `nextLinggen` / `extraTalents` 的预告与 `confirmReincarnation` 共用同一份输入与判断 | 已守（`reincarnationConfirm`、`reincarnationPreviewFuzz` F17–F19、`reincarnationViewFields`；本轮复核通过） |
| 16 | 转世确认门与空池 | `ReincarnationDialog.vue:585-590,729-751,845-847`、`reincarnationDesk.ts:141-167` | 有可选天赋未选 → 禁用 +「先择一先天之姿（N 项可选）」；池空 → 可落子 +「先天之姿已尽，可直接落子」；`confirm()` 再挡一次 | 已守（`reincarnationDesk` 通过；第五轮 #19 复核） |
| 17 | 择生道号留白与占位符 | `ReincarnationDialog.vue:556,560-566`、`core/reincarnation.ts:432` | hint「留白不填，便沿用旧号」；`nameDraft=""` → 不 `setName`（沿用旧号）；但 `:placeholder="view.nameDraft"` 显示新随机草稿 | **真缺陷 D5**（见 §83.5） |
| 18 | 转世摘要「功法回一层」 | `RebirthDialog.vue:294`、`ReincarnationDialog.vue:98`、`data/samsara.ts:95-101`、`core/reincarnation.ts:371-375` | 百世老修 `keepOneGongfa`、大乘道统 `keepsAllGongfa` 会留层数；两句摘要写成绝对「回一层」；详细账在回照屏 `gongfaKeep` | 边界 B13（见 §84.4） |
| 19 | 转世空态 / 材料 / 地板 / 灵根对照 | `ReincarnationDialog.vue:186-200,279-290,489-525,588-590,681-682`、`reincarnationDesk.ts:236-284` | 无题 / 未竟 / 已破各有文案；天赋池空 / 无题可立有说明；地板与掷点同源快照；`linggenCompare` 任一侧缺则整块不出 | 已守（`reincarnationFloor`、`linggenCompare` 通过） |
| 20 | 离线归来：数值 / 时间 / 上限 / 寿元 | `core/offline.ts:864-940`、`OfflineRewardDialog.vue`、`offlineLedger.spec` / `offlineCap.spec` | 各资源项是结算前后差额；`capped` 与 `cappedSeconds` 同源；逝去寿元 / 剩余寿元分别走 `yearsDeltaShown` / `yearsLeftShown`；`收下` 清 `ui.offlineSummary` | 已守（`offlineLedger` 7 条、`offlineCap` 通过） |
| 21 | 离线中寿元走尽 → 往生卷与旧世归来卷 | `core/offline.ts:171,864,934-936`、`core/engine.ts:109`、`stores/ui.ts:34`、`ReincarnationDialog.vue:918-928`、`OfflineRewardDialog.vue:315-316` | 同拍写入 `ui.offlineSummary` 与 `ui.deathDialog`；两扇都 `closable=false`；`confirmReincarnation` 不清 `ui.offlineSummary`；App 中两扇由不同异步分块挂载，DOM 顺序取决于解析先后 | **真缺陷 D2**（见 §83.2） |
| 22 | UpdatePrompt：显示 / 刷新 / 稍后 | `App.vue:123,339-342`、`UpdatePrompt.vue`、`useServiceWorkerUpdate.ts` | `visible` 由 `updateReady` 控制；「稍后」熄灭并记账；「刷新」在重载前记账并补发 `SKIP_WAITING`；下一版重新提示；`stop()` 摘监听 | 已守（`useServiceWorkerUpdate.spec` 通过；非 modal，返回键交给 ExitConfirmDialog，不误关） |
| 23 | 突破结果框：成功 / 失败 / 关闭 | `core/breakthrough.ts:351-512`、`BreakthroughResultDialog.vue:1-180` | 成功与失败标题 / 印面 / 大境 lore / 劫相 / 消息均由 core 给；「继续问道 / 收拾心情」清 `ui.breakthrough`；失败箭头仍打印 `fromLabel → toLabel`，两值相同 | 成功部分已守；失败箭头为 **真缺陷 D4**（见 §83.4） |
| 24 | 必须作答框的 Esc / 安卓返回 | `BaseModal.vue:150-175`、`modalStack.ts:37-43`、`ExitConfirmDialog.vue:50-69` | 顶层 `closable=false` 时 `closeTopModal()` 返回 false；安卓返回先 `closeTopModal`、再 `hasOpenModal` 挡下；按钮在 footer 各自关闭 store 状态 | 已守（`modalStack` 6 条 + B40 源码判据） |
| 25 | 际遇超时自动结算的回执 | `core/exploration.ts:668-705`、`EventDialog.vue:290-340`、`announceAutoResolution` | 超时走 `autoResolveEvent` + `announceAutoResolution` toast，`pendingEventId` 清空使 modal 关闭，不是静默吞掉 | 已守（既有设计；非本轮缺陷） |
| 26 | 入山契 / 登临真仙 / 限时机缘的必须作答路径 | `OpeningPact.vue:80-100`、`TutorialDialog.vue`、`OpportunityScroll.vue:68-80`、`earlyGameService` | 各有「再想想 / 知道了 / emit leave」等明确作答按钮；`closable=false` 与 Esc / 返回拦截一致 | 已守 |
| 27 | 坏片提示的持久性 | `main.ts:30,78-81`、`utils/storage.ts:509-534,619-626`、`SettingsView.vue:330-346` | `prepareLocalSave` 只在隔离当次返回坏片；第二次启动主键已被移走 → 返回空数组；`corruptedNotice` 是内存 ref；`game` 分片坏时 `started=false`、`routeAdmit` 把 `/settings` 送回欢迎页 | 边界 B12（见 §84.3） |
| 28 | 空态 / 离线 / 网络提示 | `WelcomeView.vue`、`OfflineRewardDialog.vue`、`App.vue:67-86` | 存档空态走欢迎页；只读页常驻横幅；离线无网络依赖（零外部请求），无在线 / 离线切换提示；`UpdatePrompt` 只报 SW 新版 | 误报排除（无「网络提示」承诺；离线正常） |

## 八十三、真缺陷（新发现，已报 Lead；Lead 已在工作区修复，见 §八十九）

### 83.1 D1 手动往生三程没有取消 / 退出入口，与「仍可停步 / 回到这一页」相反

**承诺侧。**

- `src/components/character/RebirthDialog.vue:57`：
  「下一屏只作回顾;真正不可撤回的落子,是末程的『踏入轮回』。**此前都还来得及回到这一页**。」
- 同文件 `:294`：
  「先看清此生带得走什么、放得下什么：功法回一层,法宝归尘,余者随皮囊散去。**往生三程里仍可停步**,最后一步才会真正落定。」
- `src/components/character/ReincarnationDialog.vue:77` 也写「尚未写入轮回。真正不可撤回的落子，是三程末的『踏入轮回』。」

**实现侧。**

- `RebirthDialog.vue:477-484` 的 `rebirth()`：`emit("close"); prepareReincarnation();` —— 往生帖关闭后直接进第二程（`docs/development.md` 的「转世三程的弹窗链」也记着：点过 `data-rebirth-enter` 后第一程不再渲染，直接到 `review`）。
- 三程的三个 `BaseModal` 全写 `:closable="false"`（`ReincarnationDialog.vue:3、127、375`），组件内**没有任何 `@close`**；`BaseModal` 的遮罩点击与 Esc 都被 `modalStack.closeTopModal()` 拦下（`modalStack.ts:37-43`），安卓返回由 `ExitConfirmDialog.vue:50-69` 的 `hasOpenModal()` 挡下（B40）。
- 组件里唯一的「退路」是第三程的「再看一眼回照」（`:765`，`step = 'review'`）以及第二程的「往生 · 择生」（`:361`）；**没有任何按钮把 `step` / `view` 退回游戏**，也没有任何入口清 `ui.reincarnation`。
- 实测（探针 P1）：`player.dead === false`、`prepareReincarnation()` 之后 `ui.deathDialog === false`、`ui.reincarnation !== null`；扫描 `src` 全部非 spec 源码，能清 `ui.reincarnation` 的只有 `core/reincarnation.ts:294` 的 `setReincarnationView(null)`，它位于 `confirmReincarnation` 内（确认即不可逆）。

**影响。** 手动兵解（练气以外的金丹及以上玩家点「轮 回 → 兵解转世」）一旦进入第二程，就**没有 UI 出口**：要么一路按到「踏入轮回」把洞府 / 灵脉 / 灵兽 / 弟子 / 资源清空，要么刷新页面 / 杀进程（刷新会丢已掷好的灵根、天赋、草稿与预览；APK 里没有刷新键）。这与往生帖的两句承诺直接相悖，且比死亡路径更严重：死亡路径本就无可取消，手动路径是玩家主动打开、本来可以「不转」。

**建议修法（等 Lead 裁决）。** 在 `ReincarnationDialog` 第二 / 三程给一个「暂不入轮回」入口，仅在 `!player.dead`（手动路径）显示，点击后清 `ui.reincarnation`（可经 `uiPort` 新开一个 `cancelReincarnation` / `setReincarnationView(null)` 之外的专用口）并回人物页；死亡路径保持不可关。补判据：手动 prepare 后取消 → `ui.reincarnation === null` 且玩家资源 / 年龄 / 灵根未变；死亡路径无取消入口（或取消按钮仅在 `!dead` 渲染）。

**Lead 修复（工作区，见 §89）。** `ReincarnationDialog.vue` 回照 / 择生两程各加「暂不往生，留在本世」按钮（`:369`、`:780`，`data-reincarnation-cancel`）；`cancelRebirth()`（`:935`）只清 `ui.reincarnation` 与本地草稿，不调 `confirmReincarnation`。寿终路径里 `deathDialog` 仍为真，清掉 view 后回到第一程「辞世」屏；手动路径则关闭三程回到本世（未落账）。

### 83.2 D2 离线中寿元走尽：旧世归来回执在转世后仍弹出，数字已被清零

**入口。** `core/offline.ts:171` 计算 `diedInAbsence`，`:864` `markDead()`，`:934-936` 在 `dtSec >= OFFLINE_MODAL_MIN_SECONDS` 时 `showOfflineSummary(summary)`；同一段结算随后由 `core/engine.ts:109`（或 `:243` 的后台长停摆路径）遇到 `player.dead && !deathAnnounced` → `setDeathDialog(true)`。于是 `ui.offlineSummary`（`stores/ui.ts:34`）与 `ui.deathDialog` 同拍立起。

**两扇必须作答框。**

- `OfflineRewardDialog.vue:2` `:closable="false"`，唯一关闭是 footer「收 下」→ `ui.offlineSummary = null`（`:315-316`）。
- `ReincarnationDialog.vue` 三程全 `:closable="false"`；死亡路径确认时 `confirmReincarnation` 在 `core/reincarnation.ts:445` 只清 `deathDialog`，**不清 `ui.offlineSummary`**。
- `App.vue:126-137` 中 `OfflineRewardDialog` / `ReincarnationDialog` 是两个 `defineAsyncComponent`，各自 Teleport 到 body、同为 `z-50`；谁在视觉上压住谁取决于两个异步分块解析 / 挂载的先后，**没有显式排序或互斥**。若往生卷在上（或即使在下，玩家先处理往生卷），玩家转世后 `ui.offlineSummary` 仍在，旧世归来卷随即在**新一世**弹出来。

**实测（探针 P4，真 Pinia + 真 `settleOffline` + 真 `prepareReincarnation` / `confirmReincarnation`）。** 夹具：20 小时缺席、寿限前余 1 载、灵石 50,000。读数：

```text
settleOffline(now):
  player.dead = true
  ui.offlineSummary != null
  summary.notes 含「寿元在途中走尽」
  summary.ageYears = 1
  summary.exp = { m: 1.3931538937756103, e: 6 }
  summary.stone = 0（这一档短线无战斗产出）
ui.deathDialog = true → prepareReincarnation → confirmReincarnation(null, null, "新号"):
  ui.deathDialog = false
  ui.reincarnation = null
  ui.offlineSummary 仍非空，ageYears 仍为 1、exp 仍是旧世那一份
  player.age = 16（START_AGE）
  player.exp = { m: 0, e: 0 }
```

**影响。** 玩家完成转世、进入新一世后，屏幕上仍是「入 账 修为 +1.39e6」的旧世卷轴，而这份修为与寿元早已被「转世清空今生」全部抹掉——同一屏两本账；且旧世寿元流逝 / 「寿元在途中走尽」的注记挂在新世人物上。若两扇框同时挂起，还可能出现「转世完才看到前世离线收益」或「处理离线卷后才看到死亡卷」的不确定顺序。

**建议修法（等 Lead 裁决）。** 在 `confirmReincarnation` 里清 `ui.offlineSummary`（并入 `setDeathDialog(false)` 同批），或在 `settleOffline` 的 `diedInAbsence` 分支不排队旧世归来卷（把寿终说明交给往生卷 / 世界通报），并让「必须作答」的跨模块入口显式排序（App 里两扇框互斥，而不是靠异步包的解析顺序）。补判据：`diedInAbsence` 的 `settleOffline` + `confirmReincarnation` 之后 `ui.offlineSummary === null`，且新世资源 / 年龄 / 修为不被旧世回执描述。

**Lead 修复（工作区，见 §89）。** `core/reincarnation.ts:450-452` 在 `confirmReincarnation` 内、`setDeathDialog(false)` 之后调用 `showOfflineSummary(null)`；`core/uiPort.ts:49` 的 `showOfflineSummary` 签名放宽为 `OfflineSummary | null`（传 `null` 收起）。修复后真实 `diedInAbsence` 离线结算 + 转世探针确认 `ui.offlineSummary === null`。

### 83.3 D3 坏档 / 导入档 `game.createProfile` 为对象但形状不对 → 建号页渲染抛错

**实现。** `stores/game.ts:52`：

```ts
createProfile.value = asObjectOrNull<LinggenProfile>(createProfile.value);
```

`asObjectOrNull` 只要求「非 null 的对象」；`CreateView.vue:200` 也只判 `if (!game.createProfile)`，于是 `{gradeName:"玄灵根"}`、`{a:null}` 这类对象都被当成一副合法灵根。建号页的读取点：

```text
CreateView.vue:82    :data-root-count="profile.roots.length"
CreateView.vue:106   ×{{ profile.growthMult.toFixed(2) }}
CreateView.vue:231   tendencyLines(rootElements(profile.roots))
CreateView.vue:260   ui.worldEnter = `…${profile.value.growthMult.toFixed(2)}`
```

**实测（探针 P3，真导入链 `importSaveText → bootStores → sanitizeOfflineInputs`）。** 信封
`{game:"xuanshu", version:2, exportedAt:now, data:{game:{started:false, createProfile:{gradeName:"玄灵根"}}, player:{major:0}}}`：

```text
importSaveText(payload) === null            // 校验通过（validateImportPayload 只看 game 是对象）
game.started === false                      // 合法落在欢迎页
game.createProfile === { gradeName: "玄灵根" }   // sanitize 后原样保留
profile.gradeName 读取 → "玄灵根"
profile.roots.length 读取 → TypeError: Cannot read properties of undefined (reading 'length')
```

**可达性。** 手改 / 导入一份 `game` 为对象但 `createProfile` 形状坏的档（`validateImportPayload` 只要求 `data.game` 是对象，见 `utils/storage.ts:842-865`）；或旧版本草稿字段改变后留下的旧对象。正常开局由 `rollLinggen` 生成的草稿形状合法，不会触发。`playwright` 门口也覆盖不到「导入坏档 → 进建号页」。

**影响。** 玩家点「启封入山」进 `/create` 时渲染抛错（Vue 全局 `errorHandler` 记一笔并 toast「出现异常,已记入留档」，建号页无法完成），开局流程卡死。与已登记 B38（`game:{}` / `game:[]` 停在欢迎页、角色不可达）不同：这一形状会通过欢迎页并进入建号页才崩。

**建议修法。** 在 `game.sanitize` 校验 `createProfile` 的 `gradeName` / `growthMult` / `roots` 形状（元素必须是已知 `ELEMENT` 且 `aptitude` 为有限数），坏形状整块置 `null` 由建号页重新掷；或在 `CreateView` 的 `if (!game.createProfile)` 处先做同一形状检查。补判据：对 `createProfile` 传对象形状（含 `{}`、`{gradeName:"x"}`）后，建号页读取表达式不抛，且坏草稿被重掷。

**Lead 修复（工作区，见 §89）。** `stores/game.ts:15-35` 新增 `validCreateProfile`，`:78` 在 `sanitize` 中用它对 `createProfile` 做形状闭合（`roots` 元素须在 `ELEMENTS`、资质有限，`gradeName` 非空，`growthMult > 0`），坏形状整份置 `null`，建号页 `CreateView.vue:200` 随即重新掷一副；`audit10Residual.spec` 与本轮导入链复验均通过。

### 83.4 D4 突破失败结果框印出「X → X」

**实现。** `core/breakthrough.ts:493-501` 的失败分支把 `toLabel` 填成 `player.realmName`：

```ts
fromLabel,                     // 失败前取的当前境
toLabel: player.realmName,     // 失败后同一境；注释：「失败时印面走「滞」,不用它;类型要求完整故给当前那一境」
toRealmName: player.realm.name,
```

而 `BreakthroughResultDialog.vue:109-117` 对 `fromLabel → toLabel` 这一行**没有成功 / 失败分支**（仅 `toLabel` 的颜色按 `view.success` 切换）：

```html
<p class="mt-1 text-title text-ink-soft">
  {{ view.fromLabel }}
  <span class="mx-1 text-ink-faint">→</span>
  <span :class="view.success ? 'text-cinnabar font-kai' : 'text-ink-faint'">{{ view.toLabel }}</span>
</p>
```

**实测（探针 P5，真 `attemptBreakthrough`，固定随机源强制失败）。** 夹具 `major=0, sub=3, exp=1e12, qi=99999`，`breakthroughInfo().ready === true`、`needTribulation === false`：

```text
{"fromLabel":"炼气·四层","toLabel":"炼气·四层"}
```

框上渲染即「炼气·四层 → 炼气·四层」——与「突破失败」标题并排，既不是真相（没有跨到任何境），也让玩家怀疑是不是自己看错了。

**影响。** 每一次突破失败都会出现（小层失败占多数，且失败率在后期不低）。金额 / 属性本身没有错，属于低危但必然可见的文案与读数矛盾；并且与 core 注释的「失败不用它」相违背。

**建议修法。** 失败时隐藏箭头行（`v-if="view.success"`），或由 core 在失败 view 上给出**本来要去的那一境**作为 `toLabel`（需保证类型与来源）；补判据：失败 view 渲染内容不含相同两境的箭号，或 `toLabel` 对应 `realmDef(major+1)`。

**Lead 修复（工作区，见 §89）。** `BreakthroughResultDialog.vue:112-117` 改为成功才印 `fromLabel → toLabel`，失败只印当前境（`<template v-else>{{ view.fromLabel }}</template>`）；core 失败分支的 `toLabel` 不再被模板读取。

### 83.5 D5 择生道号留白：占位符显示新随机草稿，实际落账沿用旧号

**实现与承诺。** `ReincarnationDialog.vue:556` 的 hint 写「道号随这一副皮囊可重拟，最多八字；**留白不填，便沿用旧号**」；输入框 `:565` 却是 `:placeholder="view.nameDraft"`，而 `view.nameDraft` 是 `prepareReincarnation()` 用 `rollReincarnateName()` 掷出的**新随机道号**（`core/reincarnation.ts:240`）。`watch(view)` 把输入初值也设成 `view.nameDraft`（`:930-938`）。

**实际落账。** `ReincarnationDialog.vue:918-928` 把 `nameDraft.value`（清空时为 `""`）传给 `confirmReincarnation`；`core/reincarnation.ts:432`：

```ts
if (nextName && nextName.trim()) player.setName(nextName.trim());
```

空串不调用 `setName`，因此**沿用旧号**。

**实测（探针 P2，真 Pinia）。** 旧名「旧号」，prepare 后 `view.review.name === "旧号"`、`view.nameDraft !== "旧号"`（随机草稿）；`confirmReincarnation(null, null, "")` 后 `player.name === "旧号"`。而玩家清空输入框后在占位符里看到的是 `view.nameDraft`（新草稿），不是将要沿用的「旧号」。

**影响。** 所见非所得：玩家若想沿用旧号，按 hint 清空输入框，却在字段里看到新随机名「清虚真人」的占位提示，提交后名字变成旧号；若想用草稿，看到草稿占位却可能以为会生效。影响仅限新一世道号，低危，但正好落在「不可逆确认前所见即所得」的契约上。

**建议修法。** placeholder 改成旧号（`view.review.name`，空名时给中性占位），或在占位符文案中明确「留白沿用旧号」并展示旧号；补判据断言 placeholder 的来源就是 `confirmReincarnation` 在空串时的落名。

**Lead 修复（工作区，见 §89）。** `ReincarnationDialog.vue:573` 的占位符改为 `` `留白沿用「${player.name || '旧号'}」` ``，与实际「留白沿用旧号」的结算一致，不再显示新随机草稿。

## 八十四、边界与既有登记

Lead 裁决：D1–D5 按真缺陷修复（§八十九）；B10–B13 按边界登记（`docs/verification/property-tests.md` 第六十一批，未改产品）；W1 为低危观察。以下仍列证据与最小复现。

### 84.1 B10 建号字数读数与输入上限不同源（外加硬编码 8）

`CreateView.vue:202-205` 的 `nameFact`：`[...name.value.trim()].length` → `${length} / 8 字`；`:49` 的 `:maxlength="PLAYER_NAME_MAX"` 与 `:247` 的 `.trim().slice(0, PLAYER_NAME_MAX)` 都按 UTF-16 码元。`"8 字"`、`:43` 的「最多八字」与 `ReincarnationDialog.vue:556` 的「最多八字」是写死的 8，而 `utils/nameLimit.ts:25` 的 `NAME_MAX` 才是上限来源；`core/nameLimit.spec.ts` 只守 `maxlength` 与 `slice(0, 8)`，不守文案里的 8。

实测（探针 P6，纯函数）：

```text
"😀😀😀😀".length === 8                      // 输入框已达 maxlength=8（UTF-16 码元）
nameFact("😀😀😀😀") === "4 / 8 字"           // 计数器只看码点，显示还有一半
nameFact("  张三") === "2 / 8 字"             // trim 后计数，但 maxlength 把空格也算进去
"1234567😀".trim().slice(0, 8) 末字符是 0xD83D  // 可截出半个代理对（坏道号）
```

当前 `NAME_MAX === 8`，所以「8 字 / 最多八字」此刻不是错字；但它和 `PLAYER_NAME_MAX = NAME_MAX` 形成「改常数就撒谎」的双账。建议：计数与截断统一用同一单位（建议按玩家感知的码点做 `Array.from`，或明确输入按 UTF-16 并以码元计数），并让文案从 `NAME_MAX` 派生（如 `最多${cnNumber(NAME_MAX)}字` / 计数用 `NAME_MAX`），补一条同时看 `maxlength`、`nameFact`、`slice` 与文案常数的判据。

### 84.2 B11 `exportedAt` 口径差（既有登记，本轮复核）

`docs/verification/property-tests.md:7108-7112` 已把 `importRejectReason`（`validateImportPayload` 不看 `exportedAt`）与 `inspectImportText`（`save.ts:181` 要求 `typeof exportedAt === "number"`）的口径差列为「未修疑点」。本轮它落到两个界面入口上，实测（探针 P7）：

```text
envelope: {game:"xuanshu", version:2, data:{game:{started:true}, player:{name:"无印记",major:2,sub:1}}}
importRejectReason(text) === null            // 导入校验放行
inspectImportText(text) === null             // 设置页确认框不开
importSaveText(text) === null                // 欢迎页（WelcomeView.vue:200）直接导入成功
SettingsView onFilePicked → importInspect=null → toast(importRejectReason(text) ?? "这份存档无法导入")
                                          → "这份存档无法导入"
```

真实导出一定带数字 `exportedAt`，正常路径不可达；手改 / 非本作 / 半损坏文件可触发两入口结论相反。按既有登记不重报为新缺陷，留给产品决定是否统一 `validateImportPayload` 与 `inspectImportText` 对 `exportedAt` 的要求（并注意欢迎页没有确认框、直接替换无档状态，口径若统一应同时覆盖两个入口）。

### 84.3 B12 坏片提示只在隔离当次启动存在；`game` 坏片时设置页不可达

- `main.ts:30`：`const corrupted = isSaveWriter ? prepareLocalSave() : [];`；`:78-81`：仅当 `corrupted.length > 0` 写 `ui.corruptedNotice` 并发 2.6s toast。
- `utils/storage.ts:509-534` 的 `preflightScan` 把坏 JSON 的主键搬到 `corrupt.*` 后删除主键；`prepareLocalSave`（`:619-626`）第二次启动时主键已不存在，返回空数组（探针 P8 实测：`first = ["player"]`，`second = []`）。
- `SettingsView.vue:330-346` 的常驻说明只读内存 `ui.corruptedNotice`（`ui.ts:50`，不持久化），因此**重启页面后提示消失**，只剩 `corrupt.*` 备份键与导出时 `hasCorruptBackup` 点名的 `skipped`。若坏的是 `game` 分片，`game.started` 为 false，`router/guard.ts:19-32` 把 `/settings` 也送回 `/welcome`，玩家在欢迎页只看到那一次 toast，没有路径查看「哪一片坏了、备份键在哪」。
- 既有 B38 是 `game:{}` / `game:[]` 停在欢迎页；本条是**提示的生命周期**问题，可与 B38 一同裁决。

建议产品决定：启动时由 `corrupt.*` 现状派生常驻提示（而非只在隔离当次）、或在欢迎页给可展开的损坏说明 / 恢复入口；避免「重启后只发现数据少了，却无人解释」。

### 84.4 B13 「功法回一层」的绝对说法在高层阶 / 传承下不成立

- 宣称：`RebirthDialog.vue:294`「功法回一层,法宝归尘,余者随皮囊散去」；`ReincarnationDialog.vue:98`「功法只折层数」。
- 结算：`core/reincarnation.ts:371-375` 调 `carryGongfa(..., stageForCarry.keepOneGongfa, keepsAllGongfa(heritage))`；`data/samsara.ts:95-101` 的百世老修 `keepOneGongfa: true` 保一门层数，`keepsAllGongfa`（大乘道统）全带；预告 `gongfaKeep`（`reincarnation.ts:223-236`，回照屏 `ReincarnationDialog.vue:279-290`）才说真话。
- 判定：仅影响已达到百世老修 / 持有大乘道统的玩家；往生帖与第一程的摘要是**少说了一点好事**（不是多报损失），且第二程会给出准确明细。建议把两句改成有保留的说法（如「通常回一层，传承与阶位另有可留」）或直接引用 `gongfaKeep` 口径；不列为真缺陷。

### 84.5 观察 W1：欢迎页 2.5s 转场定时器不随卸载清理

`WelcomeView.vue:180-187` 的 `confirmStart()` 里 `setTimeout(() => void router.push("/create"), 2500)` 没有保存句柄、没有在 `onUnmounted` 清掉；`WarpPortal` 的 `show()` 注释说「约 2.6s 后自动隐藏」，实际也依赖欢迎页卸载（`WarpPortal.vue:41-49`）。正常路径下 2.5s 内玩家仍在 `/welcome`，定时器到点跳 `/create` 后组件卸载，没有问题；但 `WarpPortal` 的 `.warp-overlay` 是 `pointer-events:none`（`:124`），若玩家在转场中通过键盘 / 返回键 / 点击穿透触发了别的路由，或重复点「启封入山」后在 2.5s 内回到 `/welcome`，旧定时器仍会把页面推到 `/create`。低危，未记为缺陷；建议保存 timer 在卸载时清理并让 `WarpPortal` 按注释自行收尾。

## 八十五、误报排除 / 已守复核

1. **欢迎页导入失败回执**：第九轮 §75.6 指出的 `reader.onerror` 缺口已在 `WelcomeView.vue:209-211` 补上；`onerror` 不暂停引擎（暂停在 `onload` 内），不存在 resume 泄漏；失败时 `importOpen` 框仍开着、ToastHost 在 `z-70` 压在 `BaseModal` 的 `z-50` 上，回执可见；`input.value=""` 在所有出口之前复位，可重复选同一文件。`onload` 失败会 `toast(err) + engine.resume()`，与 SettingsView 的错误句同出 `validateImportPayload`。属已守，不再列缺口。
2. **CreateView 重复点击与按钮禁用**：`starting` 在 `begin()` 第一行置真，`begin` 自己再判；按钮 `:disabled="starting"` 并把文案改成「灵 根 鉴 定 中……」；`reroll` 守 `starting || rerollExhausted`，按钮同名禁用，文案「逆天改命(额度已尽)」；`OpeningPact` 的 `agreed` 双重守卫与 `watch(open)` 复位都在。第五轮 #46 / #50 / #51 的复核结论仍成立，`openingGift` / `openingConsentGate` / `openingDesk` 全绿。
3. **转世预览 vs 确认后的实际结算**：`reincarnationConfirm.spec` 的 30 组随机状态逐条核对道果 / 宿慧总量 / 阶名 / 名号 / 功法层数；`reincarnationPreviewFuzz.spec` 核过 F17（真仙道痕补认 `knownMaterials`）、F18（补认现量宿慧 → `insightAfter` / `toNextStage`）、F19（坏 `vow` 修形）；`reincarnationViewFields.spec` 核过 view 无死字段。本轮另跑自定义探针确认 `nextLinggen` / `gongfaKeep` / `extraTalents` 的路径与 `confirmReincarnation` 同源；`reincarnationConfirm` 12 条、`reincarnationPreviewFuzz`、`reincarnationViewFields` 3 条全绿。预览与结算**没有**新分叉（D5 是输入占位符，不是结算数值）。
4. **转世确认门的不可用原因与空池**：`reincarnationConfirmGate` 在 `choiceCount===0` 时放行（`empty`），有可选但未选时禁用并写「先择一先天之姿（N 项可选）」，选中后 `ready`；`confirm()` 再判 `disabled`。`talentChoices.length === 0` 的空态、`themeDefs.length === 0` 的空态、`reviewTheme` 缺失的近空态都有文案。`reincarnationDesk` 4 条全绿。
5. **必须作答框的关闭与返回键**：`OfflineRewardDialog`、`BreakthroughResultDialog`、三程 `ReincarnationDialog`、`EventDialog`、`OpeningPact`、`TutorialDialog`、`OpportunityScroll` 全为 `:closable="false"`，各有 footer / 正文按钮关闭 store 状态；`BaseModal` 的 `onBackdrop` 受 `closable` 保护，Esc 走模块级 `closeTopModal()`，安卓返回由 `ExitConfirmDialog` 先问 `closeTopModal()` 再以 `hasOpenModal()` 拦截（B40）。`modalStack.spec.ts` 6 条全绿；`uiLayering.spec` 的「弹窗必须写明 @close 或 :closable=false」仍成立。D1 的缺口不在栈机制，而在「手动路径没有给出可执行取消动作」。
6. **UpdatePrompt 状态机**：`useServiceWorkerUpdate.spec` 全部通过（controller 门、installed / redundant / stop 摘监听、CDN 翻版按「不同」提示、`defer()` 只挡同一版、记账）；`App.vue` 的 `onUpdateLater` 熄灭 banner + `defer()`，`reload()` 先记账再补发 `SKIP_WAITING` 再 reload。`UpdatePrompt` 是叶级横幅而非 modal，Esc / 返回键不越权关闭它，也不影响下面必须作答框的栈顶判定。
7. **离线归来数值同源与封顶**：`offlineLedger.spec` 7 条（60h 逐项实际差额、寿元流逝、封顶不改变差额口径、顶栏与卷轴共用 `yearsShown`）、`offlineCap.spec` 全绿；`summary.stone` / `exp` / `ageYears` 等确为结算前后差额；`diedInAbsence` 的注记「寿元在途中走尽」实测存在（P4）。D2 是这份正确回执的**生命周期**问题，不是数值本身。
8. **空态 / EventDialog 自动结算 / 网络离线**：`EventDialog` 超时由 `tickExploration` → `autoResolveEvent` + `announceAutoResolution`（toast）收尾，`pendingEventId` 清空使 dialog 关闭，不是静默；`OpeningPact` / `TutorialDialog` / `OpportunityScroll` 均有作答键。本作没有在线 / 离线切换的承诺与网络提示（隐私声明「不加载外部脚本、不发外部请求」，离线是常态），无「缺一条网络提示」的缺陷；`UpdatePrompt` 只描述 SW 新版本。未做真浏览器 / 离线门验证，见 §87.2。

## 八十六、可执行最小复现

以下 8 条探针在基线 HEAD `39475603` 的干净工作区以真 Pinia / 真导入链 / 真 `settleOffline` / 真 `attemptBreakthrough` / 纯函数运行；临时 spec 全部通过（8 tests），跑完已删除。命令模板：

```bash
cd /workspace/xian
vp test run <临时 spec>
```

> **与修复的关系**：R1–R5 是基线 HEAD 上 D1–D5 的缺陷复现；Lead 已在工作区修复 D1–D5（§八十九），修复后按这些断言会得到相反结果（多出取消入口、转世清掉旧世回执、坏草稿置 `null`、失败不印箭头、占位符改文案）。R6–R8 对应仍按边界登记的 B10–B12，行为不变。修复后的复验记录见 §87.1 与 §八十九。

### R1（D1）：手动往生后无取消入口（真 Pinia + 源码对账）

```ts
import { resetPinia } from "@/test/specKit";
import { readSource, walkFiles, isSourceFile } from "@/test/readSource";
import { useGameStore } from "@/stores/game";
import { usePlayerStore } from "@/stores/player";
import { useUiStore } from "@/stores/ui";
import { prepareReincarnation } from "@/core/reincarnation";

resetPinia();
useUiStore();
useGameStore().markStarted();
const player = usePlayerStore();
player.initCharacter("旧号", rollLinggen(new RandomService(mulberry32(7))));
player.major = 3;
const ui = useUiStore();

prepareReincarnation();
expect(player.dead).toBe(false);
expect(ui.deathDialog).toBe(false);
expect(ui.reincarnation).not.toBeNull();

const clears: string[] = [];
for (const f of walkFiles("src", isSourceFile)) {
  const src = readSource(f);
  const rel = f.replace(process.cwd() + "/", "");
  if (/setReincarnationView\(\s*null\s*\)/.test(src)) clears.push(`${rel}: setReincarnationView(null)`);
  if (/\.reincarnation\s*=\s*null/.test(src)) clears.push(`${rel}: .reincarnation = null`);
}
expect(clears).toEqual(["src/core/reincarnation.ts: setReincarnationView(null)"]);
const dlg = readSource("src/components/character/ReincarnationDialog.vue");
expect((dlg.match(/:closable="false"/g) ?? []).length).toBe(3);
expect(dlg).not.toContain("@close=");
const rebirth = readSource("src/components/character/RebirthDialog.vue");
expect(rebirth).toContain("回到这一页");
expect(rebirth).toContain("仍可停步");
```

实测读数：`clears = ["src/core/reincarnation.ts: setReincarnationView(null)"]`，三程 `closable=false` 计数 3、无 `@close`。

### R2（D2）：离线寿终后转世，旧世离线回执仍留

```ts
import { resetPinia } from "@/test/specKit";
import { settleOffline } from "@/core/offline";
import { prepareReincarnation, confirmReincarnation } from "@/core/reincarnation";
import { useGameStore } from "@/stores/game";
import { usePlayerStore } from "@/stores/player";
import { useUiStore } from "@/stores/ui";
import { useResourcesStore } from "@/stores/resources";
import { gn } from "@/utils/gnum";

resetPinia();
const ui = useUiStore();
const game = useGameStore();
game.markStarted();
const player = usePlayerStore();
player.initCharacter("旧号", rollLinggen(new RandomService(mulberry32(13))));
player.major = 3;
player.age = player.lifespanMax - 1;
game.lastActiveAt = Date.now() - 20 * 3600 * 1000;
useResourcesStore().spiritStone = gn(50_000);

const summary = settleOffline(Date.now())!;
expect(player.dead).toBe(true);
expect(ui.offlineSummary).not.toBeNull();
expect(summary.notes.join("\n")).toContain("寿元在途中走尽");
const ages = { summaryAge: summary.ageYears, expM: summary.exp.m };
ui.deathDialog = true;
prepareReincarnation();
confirmReincarnation(null, null, "新号");
expect(ui.deathDialog).toBe(false);
expect(ui.reincarnation).toBeNull();
expect(ui.offlineSummary).not.toBeNull();   // 旧世回执没有随转世清掉
expect(player.age).toBe(16);                // START_AGE
expect(player.exp.m).toBe(0);               // 旧世修为已被转世清零
```

实测读数：

```text
{"summaryAgeYears":1,"ageAfterRebirth":16,
 "summaryExp":{"m":1.3931538937756103,"e":6},"expAfterRebirth":{"m":0,"e":0},
 "ui.offlineSummary":"仍非空（ageYears=1、exp 同旧世）"}
```

### R3（D3）：坏 `createProfile` 过导入 / 修形，建号页读取抛错

```ts
import { installStorage, bootStores } from "@/test/specKit";
import { clearAllSave, dropPendingWrites, SAVE_VERSION } from "@/utils/storage";
import { importSaveText } from "@/core/save";
import { sanitizeOfflineInputs } from "@/core/offline";
import { useGameStore } from "@/stores/game";

installStorage();
dropPendingWrites();
clearAllSave();
const payload = JSON.stringify({
  game: "xuanshu",
  version: SAVE_VERSION,
  exportedAt: Date.now(),
  data: {
    game: { started: false, createProfile: { gradeName: "玄灵根" } },
    player: { major: 0 },
  },
});
expect(importSaveText(payload)).toBeNull();       // 校验放行
bootStores();
sanitizeOfflineInputs();
const game = useGameStore();
expect(game.started).toBe(false);
const profile = game.createProfile!;
expect(profile).toEqual({ gradeName: "玄灵根" });  // sanitize 不修剪对象形状
expect(() => (profile as { roots: { length: number } }).roots.length).toThrow(TypeError);
expect(() => (profile as { growthMult: number }).growthMult.toFixed(2)).toThrow(TypeError);
```

实测读数：`importSaveText === null`、`game.createProfile = { gradeName: "玄灵根" }`、`roots.length` 抛
`TypeError: Cannot read properties of undefined (reading 'length')`。

### R4（D4）：失败突破 view 的 `fromLabel === toLabel`

```ts
import { resetPinia } from "@/test/specKit";
import { rng, RandomService, mulberry32 } from "@/utils/random";
import { rollLinggen } from "@/core/linggenGen";
import { attemptBreakthrough, breakthroughInfo } from "@/core/breakthrough";
import { gn } from "@/utils/gnum";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";

resetPinia();
useUiStore(); // 让 uiPort 有落点
const player = usePlayerStore();
player.initCharacter("测", rollLinggen(new RandomService(mulberry32(21))));
player.major = 0; player.sub = 3; player.exp = gn(1e12);
useResourcesStore().setQi(99999, player.qiCapValue);
expect(breakthroughInfo().ready).toBe(true);
const raw = rng as unknown as { rand: () => number };
const original = raw.rand;
raw.rand = () => 0.999; // 强制失败
let view!: ReturnType<typeof attemptBreakthrough>;
try { view = attemptBreakthrough(); } finally { raw.rand = original; }
expect(view!.success).toBe(false);
expect(view!.fromLabel).toBe(view!.toLabel); // "炼气·四层" === "炼气·四层"
```

实测读数：`{"fromLabel":"炼气·四层","toLabel":"炼气·四层"}`；模板 `BreakthroughResultDialog.vue:109-117` 的箭头块无 `v-if="view.success"`（只有 `:class` 使用 `view.success`）。

### R5（D5）：清空道号沿用旧号，但占位符是随机草稿

```ts
import { resetPinia } from "@/test/specKit";
import { prepareReincarnation, confirmReincarnation } from "@/core/reincarnation";
import { readSource } from "@/test/readSource";
// 旧号「旧号」，seedCharacter(11) 同 R1；prepare 后：
const view = prepareReincarnation();
expect(view.review.name).toBe("旧号");
expect(view.nameDraft).not.toBe("旧号");
confirmReincarnation(null, null, "");
expect(usePlayerStore().name).toBe("旧号");   // 实际：留白沿用旧号
const dlg = readSource("src/components/character/ReincarnationDialog.vue");
expect(dlg).toContain(':placeholder="view.nameDraft"'); // 占位符：新草稿
expect(dlg).toContain("留白不填，便沿用旧号");
```

实测读数：`view.review.name = "旧号"`、`view.nameDraft ≠ "旧号"`、`confirm(null, null, "")` 后 `player.name = "旧号"`；模板占位符源为 `view.nameDraft`。

### R6（B10）：建号字数计数、码元上限与硬编码 8

```ts
import { readSource } from "@/test/readSource";

const factOf = (name: string): string => {
  const length = [...name.trim()].length;
  return length > 0 ? `${length} / 8 字` : "可留白";
};
expect("😀😀😀😀".length).toBe(8);             // maxlength=8（UTF-16 码元）已满
expect(factOf("😀😀😀😀")).toBe("4 / 8 字");   // 计数器按码点只报一半
expect(factOf("  张三")).toBe("2 / 8 字");     // trim 后计数，但 maxlength 计了空格
const cut = "1234567😀".trim().slice(0, 8);    // slice 按码元，可截出半个代理对
expect(cut.charCodeAt(cut.length - 1) >= 0xd800 && cut.charCodeAt(cut.length - 1) <= 0xdbff).toBe(true);

const create = readSource("src/views/CreateView.vue");
expect(create).toContain("`${length} / 8 字`");
expect(create).toContain('hint="最多八字。留白不填，便以「无名散修」入卷。"');
expect(create).toContain(':maxlength="PLAYER_NAME_MAX"');
expect(readSource("src/components/character/ReincarnationDialog.vue")).toContain("最多八字");
```

实测读数：emoji 读数 `"4 / 8 字"`、空格串 `"2 / 8 字"`、slice 末字符为高代理 `0xD83D`。

### R7（B11，既有疑点）：`exportedAt` 缺失时欢迎页收、设置页拒

```ts
import { installStorage } from "@/test/specKit";
import { clearAllSave, dropPendingWrites, SAVE_VERSION } from "@/utils/storage";
import { importRejectReason, importSaveText, inspectImportText } from "@/core/save";

installStorage(); dropPendingWrites(); clearAllSave();
const text = JSON.stringify({
  game: "xuanshu", version: SAVE_VERSION,
  data: { game: { started: true }, player: { name: "无印记", major: 2, sub: 1 } },
});
expect(importRejectReason(text)).toBeNull();   // 导入校验不看 exportedAt
expect(inspectImportText(text)).toBeNull();    // 设置页确认框要求数字 exportedAt
expect(importSaveText(text)).toBeNull();       // 欢迎页直接导入成功
expect(importRejectReason(text) ?? "这份存档无法导入").toBe("这份存档无法导入");
```

实测读数：`{"importRejectReason":null,"inspect":null,"importSaveText":null,"settingsToast":"这份存档无法导入"}`。

### R8（B12）：坏片提示不是持久的

```ts
import { installStorage } from "@/test/specKit";
import { clearAllSave, dropPendingWrites, prepareLocalSave, storageKey } from "@/utils/storage";

installStorage(); dropPendingWrites(); clearAllSave();
localStorage.setItem(storageKey("player"), "{broken");
expect(prepareLocalSave()).toContain("player");                 // 首次启动：隔离并提示
expect(localStorage.getItem(`corrupt.${storageKey("player")}`)).not.toBeNull();
expect(localStorage.getItem(storageKey("player"))).toBeNull();
expect(prepareLocalSave()).toEqual([]);                         // 重启：不再报告
```

实测读数：`{"first":["player"],"second":[]}`。

## 八十七、运行结果与范围证据

### 87.1 本轮实际跑过的

```text
基线（HEAD 39475603）临时探针（真 Pinia / 真导入链 / 真 settleOffline / 真 attemptBreakthrough）
  临时探针（已删除）
  Test Files  1 passed (1)；Tests  8 passed (8)；Duration 3.13s；exit=0
基线相关既有 spec 批（32 文件）：
  reincarnationConfirm / reincarnationViewFields / reincarnationLedgerCount /
  fuzz:reincarnationPreviewFuzz / ui:reincarnationDesk / ui:reincarnationOpen /
  ui:reincarnationWarning / ui:reincarnationBacktrack / ui:reincarnationFloor /
  ui:reincarnationScene / stores:game / stores:player.rebirth /
  ui:openingDesk / ui:openingConsentGate / ui:openingStepCount / ui:openingGift /
  core:openingJourney / core:nameLimit / core:playerName / core:playerNameSanitize /
  core:importCorruption / core:saveRoundTrip / property:saveImport /
  fuzz:startupChainFuzz / ui:modalStack / composables:useServiceWorkerUpdate /
  core:offlineLedger / core:offlineCap / ui:offlineScene /
  ui:breakthroughSeal / ui:breakthroughLore / core:breakthroughFeedback
  Test Files  32 passed (32)；Tests 253 passed (253)；Duration 2.76s；exit=0

Lead 修复后复验（HEAD 仍 39475603 + 工作区未提交改动）
  src/core/audit10Residual.spec.ts（Lead 新增 7 条）+ 上述 32 文件
  Test Files  33 passed (33)；Tests 260 passed (260)；Duration 1.12s；exit=0
  修复后临时行为探针（5 tests：D1 取消状态 / D2 真离线寿终链 / D3 真导入链 /
  D4 失败模板 / D5 留白沿用旧号），已删除；Test Files 1 passed；Tests 5 passed；exit=0
  bun run type-check（vue-tsc -b）→ exit=0
  rumdl check docs/verification/copy-vs-settlement.md → Success: No issues found in 1 file；exit=0
  bunx --no-install rumdl check（仓库 devDependency 0.3.0，docs-check 用的那把）→
    Success: No issues found in 44 files；exit=0
  全局 /root/.local/bin/rumdl 0.4.2 check → exit=1：3/44 文件 109 条 MD076（既有
    packages/engine/CHANGELOG.md、docs/design.md、docs/development.md；本报告文件不在其中）
  bun scripts/docs-check.mjs → exit=0（修掉已删探针的 inline 反引号路径后）
```

说明：`vp test run ...` 由 Vite+ 内置 runner 执行，会打印「You are running `vp test` as a Vite+ built-in command」提示。探针用的 `vi.mock("@/core/mortalWorldService", ... rerollMortalWorld: () => null)` 与既有 `reincarnationConfirm.spec` 同款，只为跳过换世界重试，不改被测逻辑。

### 87.2 没跑的

- 全量 `vp test`、`vp check` 全仓门禁（仅跑了相关 33 个 spec、`type-check` 与 `docs-check`；仓库锁定的 `bunx --no-install rumdl` 0.3.0 全仓通过，机器上另装的全局 rumdl 0.4.2 对 3 个既有文件报 109 条 MD076，不在本报告文件）。
- 真浏览器门：`layout-check` / `ui-smoke` / `offline-check`；因此 D1 的「没有取消按钮」在基线与修复后均按源码 + 状态探针判定（修复后临时探针验证 `cancelRebirth` 只清 view、死亡路径留在辞世屏，未挂载 DOM 真点按钮）；D3 的建号页崩按 `CreateView` 的读取表达式 + 全局 `errorHandler` 行为判定（修复后走真导入链验证草稿被 `game.sanitize` 丢弃为 `null`）；D2 的「两扇框谁在上」按 App 的异步挂载与 DOM 顺序分析，未在同一真浏览器里量两种顺序。
- 真机安卓返回键与 APK 行为、CSP / 离线 PWA 实测、git 提交与推送不在本轮范围；本任务未改产品源码，故未做产品故障注入；Lead 的修复已在工作区由新增 spec + 本轮临时探针复验（§八十九）。

### 87.3 范围证据

- 工作区在基线 `39475603` 干净；本任务唯一仓库改动是本文件（`docs/verification/copy-vs-settlement.md`）；未改产品源码；未新增 spec；临时探针文件（已删除，未入库）；未提交 git。
- 工作区另有 Lead 的 D1–D5 修复（`src/components/character/ReincarnationDialog.vue`、`src/components/cultivation/BreakthroughResultDialog.vue`、`src/core/reincarnation.ts`、`src/core/uiPort.ts`、`src/stores/game.ts`）、新增 `src/core/audit10Residual.spec.ts`，以及配套 `README.md`、`docs/development.md`、`docs/verification/property-tests.md`、`scripts/test-report.mjs` 改动；这些均非本任务所写，不计入本任务 diff。
- 读过的源码面见 §八十一；已复核的既有结论：本文件第五轮 #17 / #18 / #19 / #46 / #50 / #51、第六 / 七 / 八 / 九轮相关条目；`docs/verification/invariants.md` B35 / B37 / B38 / B40 / B41 / F48 / F49 / TL-4；`docs/verification/property-tests.md` F17–F19、F49、B38、§7108 疑点 1、第六十一批；`docs/development.md` 转世三程弹窗链 / 第 199 轮开局走查。

## 八十八、判据建议与遗留

> 修复状态：D1–D5 已由 Lead 在工作区修复并复验（§八十九）；下面 1–5 是本轮审计留下的**行为判据建议与残余风险**（Lead 的新增 spec 主要覆盖 D2/D3 状态与 D1/D4/D5 源码），6–9 是仍开放的边界建议。

1. **D1（手动转世可取消）**：在 `ReincarnationDialog` 的第二 / 三程增加仅 `!player.dead` 可用的退出动作（清 `ui.reincarnation` 并回游戏），保留死亡路径不可关；补状态判据：手动 prepare 后取消 → 玩家状态逐字段不变、`ui.reincarnation === null`；死亡路径没有取消入口。`reincarnationBacktrack.spec` 现在只守 `step` 能回 `review`，需把「三程可停步 / 回到往生帖」也纳入（或修正文案以匹配单向流程，二者选一，不能一真一假）。
2. **D2（离线寿终 + 转世回执）**：若要在转世后保留旧世卷，需在 `confirmReincarnation` 时清 `ui.offlineSummary`（或写入一条「旧世回执已随轮回散去」的说明）；若要让玩家先看离线卷，则两扇必须作答框要有明确的先后（如 `OfflineRewardDialog` 先于往生卷立起、关闭后才开往生卷）。判据：`diedInAbsence` 的 `settleOffline` + `confirmReincarnation` 后 `ui.offlineSummary` 不得仍描述旧世修为 / 寿元；两扇同时打开时栈顶唯一且关闭后不弹出过期回执。
3. **D3（坏 `createProfile`）**：要么在 `game.sanitize()` 里校验 `LinggenProfile` 形状（坏则置 `null`，建号页重掷），要么在 `CreateView` 进入前同口径校验；补「坏草稿 → 建号页可渲染」的 store + 读取判据。注意 `sanitizeTotalLaws` / `saveEnvelopeShapeFuzz` 目前只把 `createProfile` 当对象 / 原始值灌入，未覆盖「对象但缺字段」后视图读取抛错。
4. **D4（失败箭头）**：失败分支隐藏 `from → to`，或由 core 给真正的目标境（`realmDef(major + 1)` / `targetLabel`）而不是当前境；补判据：失败 view 下模板不出现两个相同标签的箭头（或 `toLabel` 不等于 `fromLabel` 且有来源）。
5. **D5（择生占位符）**：placeholder 改为 `view.review.name`（旧号）或明确写「留白沿用旧号：{旧号}」；补判据：清空输入后的显示名 === `confirmReincarnation(null, null, "")` 后的 `player.name`。
6. **B10（建号字数）**：统一码点 / 码元的计数与截断（含 `slice` 截断代理对），并让「最多八字」「N / 8 字」从 `NAME_MAX` 派生；补一条同时检查计数口径、输入上限、截断与文案常数的判据（现有 `nameLimit.spec` 只守 maxlength / slice）。
7. **B11（`exportedAt`）**：留给产品裁决，若要统一，需同时考虑欢迎页（直接替换无档状态）与设置页（确认框底细只显示数字时间）两条入口的文案与行为。
8. **B12（坏片提示持久性）**：可考虑启动时按 `corrupt.*` 现状派生提示（不只当次隔离），或在欢迎页给 damaged 说明 / 导出入口；与 B38 的「`game` 空对象停欢迎页」一并裁决，避免玩家重启后无解释。
9. **B13 / W1**：B13 把往生帖 / 第一程的「功法回一层」改成有保留的措辞（或引用 `gongfaKeep` 的最小值）；W1 保存并清理欢迎页的转场 timer，`WarpPortal` 自行收尾，避免极窄竞态。
10. **不改**：B37（盖章异步）、B38（game 空对象停欢迎页）、B40（不可关顶层挡返回）、B41（迟到只读收尾）、UpdatePrompt 状态机、EventDialog 超时自动结算的 toast 回执、OfflineRewardDialog 的差额口径。

## 八十九、Lead 修复回执与复验（D1–D5）

Lead 收到本报告 D1–D5 后确认全部按真缺陷收，已在主工作区修复；B10–B13 按边界登记到
`docs/verification/property-tests.md` 第六十一批，并同步更新 README / development 的 spec 计数
（1162 → 1163，本作 1082 → 1083）与 `scripts/test-report.mjs` 分类（`audit10Residual`）。
截至本报告写入，HEAD 仍为 `39475603`，这些改动在工作区未提交，均非本任务所写。

| 缺陷 | Lead 改动（工作区行号） | 修复后行为 | 复验 |
| --- | --- | --- | --- |
| D1 | `ReincarnationDialog.vue:369,780` 回照 / 择生各加「暂不往生，留在本世」（`data-reincarnation-cancel`），`:935` `cancelRebirth()` 只清 `ui.reincarnation` 与本地草稿 | 手动兵解随时可退回本世且不落账；寿终路径 `deathDialog` 仍为真，清掉 view 后回第一程「辞世」屏；`cancelRebirth` 不调用 `confirmReincarnation` | `audit10Residual` 2 条（取消按钮数 / 函数存在 / `ui.reincarnation = null`）+ 修复后临时探针（清 view、`deathDialog && !view` 回辞世、未调 confirm） |
| D2 | `core/reincarnation.ts:450-452` 在 `confirmReincarnation` 内、`setDeathDialog(false)` 后调用 `showOfflineSummary(null)`；`core/uiPort.ts:49` 签名放宽为 `OfflineSummary \| null` | 旧世离线回执随转世收卷；真实 `diedInAbsence` 离线寿终链转世后 `ui.offlineSummary === null`，不再在新世弹出旧世「入账」 | `audit10Residual` 2 条（假 summary 被清 + 源码含 `showOfflineSummary(null)`）+ 修复后临时探针（真 `settleOffline` 20h 寿终 → prepare → confirm：`ui.offlineSummary === null`、`age = 16`、旧 `summary.exp` 仍 > 0） |
| D3 | `stores/game.ts:15-35` 新增 `validCreateProfile`，`:78` 在 `sanitize` 里闭合 `createProfile`（`roots` 元素须在 `ELEMENTS`、资质有限，`gradeName` 非空，`growthMult > 0`），坏形状整份置 `null` | 坏草稿被丢弃，`CreateView.vue:200` 随后重新掷；合法草稿原样保留 | `audit10Residual` 2 条（坏 `{gradeName:"玄灵根"}` 清空 + 合法 `rollLinggen` 保留）+ 修复后临时探针（真导入链 `importSaveText → bootStores → sanitizeOfflineInputs` 后 `createProfile === null`） |
| D4 | `BreakthroughResultDialog.vue:112-117` 用 `<template v-if="view.success">` 包住 `fromLabel → toLabel`，失败分支只印 `<template v-else>{{ view.fromLabel }}</template>` | 失败只显示当前境，不再出现「炼气·四层 → 炼气·四层」；成功仍印前后境 | `audit10Residual` 1 条（成功分支含箭头与 `toLabel`，失败走 else）+ 源码复核 |
| D5 | `ReincarnationDialog.vue:573` 占位符改为 `` `留白沿用「${player.name || '旧号'}」` `` | 清空输入框时占位符明确说明沿用旧号，与实际 `confirmReincarnation(null, null, "")` 的落名一致 | `audit10Residual` 1 条（不再含 `:placeholder="view.nameDraft"`、新占位符文案在）+ 修复后临时探针（旧名「旧号」、留白后仍「旧号」） |

边界登记：B10（建号字数与码元口径 / 写死 8）、B11（`exportedAt` 两处口径，沿用既有疑点）、
B12（`corruptedNotice` 为内存态、重启即失）、B13（「功法回一层」措辞）写入
`docs/verification/property-tests.md` 第六十一批，未改产品。

修复后实际跑过：

```text
vp test run src/core/audit10Residual.spec.ts + 相关既有 32 文件
  Test Files  33 passed (33)；Tests  260 passed (260)；exit=0
  其中 src/core/audit10Residual.spec.ts 单跑：7 passed
修复后临时行为探针（已删除）：
  Test Files  1 passed (1)；Tests  5 passed (5)；exit=0
bun run type-check（vue-tsc -b）→ exit=0
rumdl check docs/verification/copy-vs-settlement.md → Success: No issues found in 1 file；exit=0
bunx --no-install rumdl check（仓库锁定 0.3.0）→ Success: No issues found in 44 files；exit=0
全局 rumdl 0.4.2 check → exit=1；109 条 MD076 在 3 个既有文件（packages/engine/CHANGELOG.md、
  docs/design.md、docs/development.md），本报告文件不在其中；未改这些既有文件
bun scripts/docs-check.mjs → exit=0
```

**残余风险 / 取舍（供后续裁决，不计新缺陷）：**

- **D2 的可见性取舍**：若两扇必须作答框同时挂起且往生卷在上，`confirmReincarnation` 直接
  `showOfflineSummary(null)` 会让玩家**从未看到**旧世离线回执（包括「寿元在途中走尽」那句
  说明），因为 `OfflineRewardDialog` 被压在下面、随状态清空直接消失。当前修复保证新世不再
  看到旧世数字；若产品希望「先读回执再转世」，需要在 App / store 层显式排序两扇框，而不是
  依赖异步包装载顺序。
- **D1 的判据层**：`audit10Residual.spec` 对 D1 只做源码字符串与按钮数判据，没有真挂载点击；
  修复后临时探针验证的是 `cancelRebirth` 的 store 效果与 `deathDialog && !view` 的返回屏逻辑。
  建议补一条行为判据（如暴露纯 helper 或挂载组件）：手动路径取消后 `ui.reincarnation === null`
  且玩家年龄 / 资源 / 灵根未变；死亡路径取消后回到辞世屏而非回到游戏。
- **D1 的 `step` 状态**：`cancelRebirth()` 不清 `step`；再次 `prepareReincarnation()` 时
  `watch(view)` 会把 `step` 重置为 `review`、草稿取新 view，当前无影响；若将来 `view` 由
  其他路径复用，需要显式复位 `step`。
- **D5 占位符来源**：占位符读 `player.name`（旧世名）而非 `view.review.name`；两者在
  `confirm` 之前相同（`setName` 只在确认时调用），空名会回退字面量「旧号」；正常档名号
  非空，不构成缺陷。
- **D3 口径**：`validCreateProfile` 要求 `roots.length > 0`；`rollLinggen` 不会产出空根，
  但若将来允许「零根」合法草稿会被丢弃重掷；目前无此数据路径。
- **B10–B13** 仍未改产品，见 §八十四；B11 的 `exportedAt` 两处口径与 B12 的坏片提示持久性
  仍待产品裁决。

# 第十一轮：任务 / 成就 / 收藏 / 历世与奖励领取同源审计（基线 HEAD `ad195fb0`）

本轮只读审计：专查任务 / 成就 / 收藏 / 历世四条账与「奖励领取」——
成就 / 主线 / 日课的预览赏格 vs 实际入账、已领 / 未领 / 可领状态、跨世保留；
收藏 / 图鉴的新得标记、收录计数、已收录但无时刻 / 时刻归属；
历世 / 履历的记录与实际发生的事件 / 数值；任务进度条、可领按钮、
额度、重复领取与满级换板周边。

审计期间未改产品源码；唯一仓库改动是追加本文件；临时探针跑完已删；
未提交 git。审计基线为干净工作区 HEAD `ad195fb0`；行号均按该基线核对。
写入本报告时工作区另有并行任务的未提交改动（见 §九十七），非本任务所写，
本报告的基线与探针读数不受其影响。

先查档案：本文件第一 / 二 / 三 / 四 / 六 / 七 / 八 / 九 / 十轮；
`docs/verification/property-tests.md` 的 F14–F19、F26–F28、B18、B20、B47、B82
及第四 / 七 / 八 / 九 / 十九组反例搜猎；`docs/verification/invariants.md` 的
I25-1、FB-5 / FB-6、FX-21；`docs/design.md` 的「品质读数只增不减」「日课自动领赏」
「行年」「历世履历」「灵兽的道历」「称号的道历」「收成之处的逐世道历」
「铃 / 名 / 兽三处道历」；`docs/development.md` 的「日课自动领赏」「奖励承诺兑现」
「月课板块按当日开盘定住」「转世三程的弹窗链」等。已登记项不重报。

## 九十、结论摘要（第十一轮）

| 判定 | 数量 | 条目 |
| --- | ---: | --- |
| 真缺陷（已报 Lead，未改产品） | 6 | D1 灵兽跨世未清零（只清槽位，`collections.pet` / `petCompanions` / `petMoments` 仍在，新世可立刻唤回旧兽）；D2 灵兽「结缘时刻」两本账（灵兽册读 `collectedMoment`、名号页 / 行年读 `petMoments`，且 `petMoments` 只在首次 `setPet` 才写，已收录可显示「早年收录」）；D3 转世所得天赋的道历记在旧世（`collect("talent")` 早于 `player.rebirth`）；D4 旧档无时刻条目永不进入 `chronicleLegacyCount`，行年那一句「另有 N 笔早年的账未记道历」实际永远为 0；D5 主线过关赏格预览用当前 tier，realm 类主线实发按新境 tier，附注却说「达成时按新境界折灵石」；D6 转世回照是 prepare 时快照，弹窗期间引擎继续推进，确认时按旧快照归档并少发命题宿慧 |
| 新登记边界 / 待裁决 | 5 | D7 品质成就进度文案写「现持」而实际读历世峰值（分解后仍显示现持天品）；D8 `nextStep` 仍会给出「有赏未领」并指向收藏页，而全部奖励自动入账、收藏页无领取动作；B-apex 旧档缺 `daily.apex` 时当日先领 `d_soul`、转世后再领 `d_break`；B-linggen 历世灵根对照 / 世数节奏在旧档缺早期记录时把最早可测点写成「第一世 / 首世」；B-backfill 旧档补收（功法 / 丹方 / 称号）走 `collect` / `ownTitle` 写当前道历，与「旧档不补造时刻」口径相左 |
| 误报排除 / 已守复核 | 9 类 | 主线进度与发赏同源；日课自动领赏与无待领状态、换期与 track 顺序；成就解锁时 tier 记录与旧档档位回退（含 B47 已知边界）；成就达成前不现赏格（设计）；收藏收录计数与人物页同源；新得标记 `collectedAt > lastCollectionViewAt`；`quests.sanitize` 去重与旧档假新防护；历世足迹 / 节奏 / 灵根对照的坏值口径；行迹录 `eventMemories.times` 与 `recordEvent` 同源 |

六条真缺陷的共同形状是**同一件事记了两处 / 一处根本没记，或快照与结算时点错位**：

```text
D1  界面把「灵兽」列为归尘（外物随皮囊散去），代码只清 player.petId，
    拥有凭据却住在 quests.collections.pet —— 栖身两店，转世只清了一家
D2  「何时与它结缘」：灵兽册取 collect 的 collectedMoment，
    名号页与行年取 setPet 才写的 petMoments
D3  「择生」给的是下一世的先天之姿，collect("talent") 却发生在 player.rebirth 之前
D4  旧档「有这条记录、没有那一刻」被 sanitize 洗成「没有这个键」，
    chronicleLegacyCount 只数表里的 null / 坏值，永远数不到
D5  rewardText 只认当前 playerTier，主线 realm 类的完成动作本身会改变 tier
D6  回照视图在 prepare 冻结，引擎却不因这个弹窗暂停
```

## 九十一、口径与覆盖

```text
任务        HomeView 长期道途 / 今日日课（进度、赏格、已成叠、满级板、主线已尽）
            core/progress checkMainQuest / checkDaily / track / trackRealm
            core/engineChain advanceMainChain / mainQuestAt
            core/questProgress currentMainQuestProgress / questProgressOf
            core/engineDailies settleDailies / dailyRowsOf / rolloverDailyBoard
            stores/quests daily / doneTiers / apex / counters / mainIdx
成就        CollectionView 功名榜（三组、方向榜、最近三策、分页、达成叠）
            AchievementEntry / TitlesView 名号与成就进度 / titleProgressRows
            core/achievementProgress / core/achievementHint / core/engineUnlocks
            core/progress checkAchievements / checkQualityAchievement /
            checkCustomAchievement / checkStateAchievements / announceAchievement
            stores/quests achieved / achievedTiers / peakQualityRank
收藏        CollectionView 藏珍阁（新得、九柜计数、通顶、最近收录、检索、分批）
            ui/codex 九册装配（含旧七类与派生 material / branch）
            core/collectionProgress / stores/quests collectedAt / collectedMoment /
            lastCollectionViewAt / isEntryNew / hasCollectionNew / markCollectionSeen
            CharacterView 藏珍与成就卡 / CollectionCabinet
            ui/codexMoment / ui/collectionDesk / ui/codexSearch / ui/qualityPeakStores
历世        LegacyView 历世履历 / 历世足迹 / 历世灵根 / 世数节奏 / 行年 / 行迹录
            player.reincarnation.lives / recordLife / sanitizeLives
            core/reincarnation prepareReincarnation / confirmReincarnation / reviewLastLife
            ui/lifeChronicle / lifeFootprint / lifePace / lifeLinggen / lifeLinggenSpread /
            lifeTrialArchive / lifeDate / core/lifeEpitaph
灵兽         player.rebirth / setPet / petOwnedState / sanitize
            quests.collections.pet / petCompanions / petMoments / recordPetCompanion
            TitlesView 灵兽谱 / ui/codex petCodex / core/eventEngine pet 发放
奖励领取    所有 RewardBundle 出口（grantReward）与自动入账点
            ui/nextStep / ui/useNextStep「有赏未领」（唯一残留的未领文案）
            MarketView「一键领取」与 bounty store（B16 已修，本轮不做新判定）
```

覆盖的源码面：`src/views/{HomeView,CollectionView,CharacterView,LegacyView,TitlesView}.vue`、
`src/components/collection/AchievementEntry.vue`、`src/components/common/{CollectionCabinet,FolioPageHeader,ProgressBar}.vue`、
`src/stores/{quests,player,resources,inventory,lore,cultivation,adventure,game,ui}.ts`、
`src/core/{progress,questProgress,engineChain,engineDailies,engineUnlocks,achievementProgress,collectionProgress,lifeEpitaph,reincarnation,samsaraService,eventEngine,engine,save}.ts`、
`src/ui/{nextStep,useNextStep,codex,codexMoment,collectionDesk,lifeChronicle,lifeFootprint,lifePace,lifeLinggen,lifeLinggenSpread,lifeDate,lifeTrialArchive,titleProgress,reincarnationDesk,qualityPeakStores}.ts`、
`src/data/{quests,achievements,titles,qualities,lifeThemes}.ts`、`packages/engine/src/{tasks,goals}.ts`。

## 九十二、审计表

`判定` 列：真缺陷 / 边界 / 已守 / 误报排除 / 观察。行号按基线 HEAD `ad195fb0`。

| # | 范围 / 动作 | 源码位置 | 承诺 / 结算对照 | 判定与结论 |
| ---: | --- | --- | --- | --- |
| 1 | 主线进度条与「已成」 | `HomeView.vue:209-230`、`core/questProgress.ts:77-107`、`core/progress.ts:189-194` | `done` 来自 `goalProgress`（与 `evalCond` 同一库判据）；文字 `已 X/Y` / `已至` 与 `ratio` 同源 | 已守（`questProgress.spec` 对 32 条主线逐条对账；完成态 `已成(need/need)`） |
| 2 | 主线过关赏格预览 | `HomeView.vue:231-240`、`core/progress.ts:110-124,160-178` | 预览 `rewardText(mainQuest.reward)` 取当前 `playerTier`；`grantReward` 在 `trackRealm` 之后取新 tier；附注 `HomeView.vue:236-238` 却称「达成时按新境界折灵石」 | **真缺陷 D5** |
| 3 | 主线自动领赏与链推进 | `core/progress.ts:306-348`、`core/engineChain.ts`、`stores/quests.ts:151-152,299-312` | 逐节发赏 `grantReward(..., true)`；下标一次落账；`sanitize` 保留完成态 `length` | 已守（`engineChain` / `engineChainParity` / `mainChainApex` / `mainQuestCounterFuzz`；到顶玩家一次推到 `length`） |
| 4 | 主线完成提示只报任务名 | `core/progress.ts:331-333` | 不发金额，但赏格在首页始终摊开，且通知与发赏同一次 | 误报排除（第六轮 §48.4 已判；不是少报） |
| 5 | 日课进度 / 已成叠赏格 | `HomeView.vue:294-391,728-735`、`core/engineDailies.ts:97-106`、`core/progress.ts:350-374` | 未做行取当前 tier；已成行取 `doneTiers[t.id]`（旧档回退当前 tier）；进度来自本期的 `base` 增量 | 已守（`dailyRewardTier.spec`；旧档回退是第八轮已登记边界，不重报） |
| 6 | 满级换板 `apex` | `stores/quests.ts:367-388`、`core/progress.ts:356-360`、`HomeView.vue:710-713` | 换期那一刻按 `atMaxRealm` 定住 `daily.apex`；`checkDaily` 与首页都读 `daily.apex ?? atMaxRealm` | B18 已修（`dailyBoardSwitch.spec` 4 条）；旧档缺 `apex` 是 **边界 B-apex** |
| 7 | 重复领取：日课 / 主线 / 成就 | `core/progress.ts:218-231,306-374`、`packages/engine/src/tasks.ts:118-134` | 日课 `claimed` 先落账再发赏；主线先逐节发赏、再落 `mainIdx`；成就先 `setAchieved` 再报喜发赏；`grantReward` 不回调 `track` | 已守（`dailySettleOrder` / `engineChainParity` / `mainAchievementCrossFuzz`；无重入路径） |
| 8 | 成就达成赏格与档位 | `core/progress.ts:200-231`、`CollectionView.vue:662-676`、`stores/quests.ts:140-149` | 达成时 `recordAchievedTier(def.id, playerTier())` 与 `grantReward` 同一 tier；旧档无档位回退 1（偏低） | 已守（`mainAchievementCrossFuzz`；第 238 轮 §`?? 1` 已判安全；B47 坏档档位不夹是已知边界） |
| 9 | 成就进度条 / 最近三策 / 方向组 | `core/achievementProgress.ts:52-120`、`CollectionView.vue:662-722` | 进度从计数器 / 当前大境 / `peakQualityFromStores` 派生；`done` 仍只读 `quests.achieved` | 已守（`achievementProgress.spec`；唯 D7 文案错位） |
| 10 | 品质成就进度条 | `CollectionView.vue:649-656`、`ui/qualityPeakStores.ts:30-57`、`core/achievementProgress.ts:82-90` | 代码读历世峰值 `peakQualityRank`；文案写「现持 X → Y」；注：`CollectionView.vue:649` 注释仍说「只读当前持有」 | **边界 D7**（低危文案） |
| 11 | 成就达成前是否显示赏格 | `CollectionView.vue:672-675`、`AchievementEntry.vue:31-34` | 仅 `row.done && row.def.reward` 才拼 `rewardText`；未达成只摊条件 / 进度 | 误报排除：设计为「达成才现赏」，不是漏预览（页面脚注 `CollectionView.vue:296-298` 明说） |
| 12 | 成就 / 称号 / 图鉴跨世保留 | `core/samsaraAudit.ts:230-234`、`core/reincarnation.ts:285-460`（无 quests 重置）、`stores/player.ts:912-970` | `quests` 的 achieved / achievedTiers / titlesOwned / collections（除灵兽语义）/ counters / mainIdx 均跨世保留 | 已守（图鉴 / 成就 / 称号 / 成就档位保留；灵兽一项见 D1） |
| 13 | 灵兽跨世归零 | `core/samsaraAudit.ts:192-195`、`docs/design.md:841,14799`、`stores/player.ts:944`、`stores/player.ts:605-643`、`core/reincarnation.ts:314,422` | 文案：灵兽是外物、随皮囊散去、谱上每只都是这一世结的缘；实现只 `petId = null`，`collections.pet` 仍保留并被 `setPet` 当作拥有凭据 | **真缺陷 D1** |
| 14 | 收藏「新得」标记 | `stores/quests.ts:236-267`、`CollectionView.vue:632-643,868-899,1013-1022`、`CharacterView.vue:655` | `isEntryNew` / `hasCollectionNew` 同用 `collectedAt > lastCollectionViewAt`；离开藏珍阁（且看过收藏页签）推进界；无时间戳一律不新 | 已守（`quests.spec` 5 条；清账窗口见 §九十四 W1） |
| 15 | 收藏收录计数与人物页同源 | `ui/codex.ts:795-840`、`core/collectionProgress.ts:131-147`、`CharacterView.vue:1010`、`CollectionView.vue:894-951` | 两页都从同一 `collectionCodex()` 的 `stage >= 1` 汇总 known / total / new；九册 key 与 `collectionDesk` 同源 | 已守（`collectionProgress.spec`、`collectionCodexFuzz`；未见计数分叉） |
| 16 | 图鉴收录时刻的写入点 | `core/progress.ts:417-419`、`stores/quests.ts:336-345`、`ui/codex.ts:537-610,773-781` | 装备 / 功法 / 丹药 / 法宝 / 事件 / 天赋在 `collect` 记 `collectedMoment`；旧档缺读数时 `codexMomentText` 照实说「早年收录」 | 大体已守；天赋时刻见 D3，旧档补收见 B-backfill |
| 17 | 灵兽「结缘 / 收录时刻」 | `ui/codex.ts:699-705,718-727`、`TitlesView.vue:769-774`、`stores/player.ts:643`、`stores/quests.ts:355-359`、`ui/lifeChronicle.ts:190-199` | 灵兽册页脚取 `collectedAt / collectedMoment`；名号页灵兽谱与行年取 `petMoments`；后者只在首次 `setPet` 才写 | **真缺陷 D2** |
| 18 | 行年旧档「另有 N 笔未记道历」 | `ui/lifeChronicle.ts:243-249`、`stores/quests.ts:180-223`、`LegacyView.vue:775-781,1552-1558` | 页面只在 `chronicleLegacy > 0` 时才印；`chronicleLegacyCount` 只数 moment 表里的 null / 坏值，而 `sanitize` 对旧档缺键根本不建键 | **真缺陷 D4** |
| 19 | 行年排序 / 分卷 / 分页 | `ui/lifeChronicle.ts:174-292`、`LegacyView.vue:1538-1610` | 先按世再按岁，同岁按稳定键；卷次从新到旧；每卷先铺 8 行；卷首只数此刻这一世 | 已守（`lifeChronicle.spec` 20 条；`chronicleHeadline` 口径一致） |
| 20 | 历世履历字段 / 回照 / 本世一笔 | `core/reincarnation.ts:83-102,320-348`、`LegacyView.vue:1375-1415`、`core/lifeEpitaph.ts`、`ui/lifeLinggen.ts`、`ui/lifeTrialArchive.ts` | 境界 / 终寿 / 命题 / 结局 / 宿慧 / 契 / 灵根 / 归档时刻都只从 `LifeRecord` 取；回照从同一记录字段派生 | 字段同源已守；回照快照过期是 **真缺陷 D6** |
| 21 | 历世足迹 / 世数节奏 / 灵根对照 | `ui/lifeFootprint.ts:163-279`、`ui/lifePace.ts:77-139`、`ui/lifeLinggenSpread.ts:85-125`、`LegacyView.vue:490-655` | 足迹只报事实不评分；均寿 / 走向过滤读不出的值；灵根只取记过 linggen 的世 | 已守（`lifeFootprint.spec` / `lifePace.spec` / `lifeLinggenSpread.spec`）；旧档首末标签见 B-linggen |
| 22 | 行迹录 / 奇缘录 / 征战录 / 极境纪录 | `LegacyView.vue:874-1100,1474-1499,1715-1767`、`core/eventEngine.ts:135-150`、`core/worldMemory.ts:292-303` | 行迹录读 `eventMemories.times/lastAt`；奇缘读 `eventChains`；宿敌读 `nemeses`；纪录读 `endgame.records`；无视图另算 | 抽查未见新分叉（`times >= 2` 过滤与 `recordEvent` 同源；`best_custom` 只在非 daily 挑战记录） |
| 23 | 卷首眉批「未领的赏」 | `ui/nextStep.ts:117-119,124-125`、`ui/useNextStep.ts:123-126`、`ui/nextStepSources.spec.ts`、`docs/design.md:5785` | 眉批若 `rewardReady` 输出「有赏未领」并指向 `collection`；本作奖励全部自动入账、收藏页没有任何领取按钮；design 明写「没有待领状态」 | **边界 D8**（机制残留 / 待裁决） |
| 24 | 可领按钮 / 领取动作 | `CollectionView.vue`、`HomeView.vue`、`LegacyView.vue` 无 claim；`MarketView.vue:406-482` 悬赏「一键领取」 | 任务 / 成就 / 收藏 / 历世无领取按钮，自动入账；唯一可领动作在坊市悬赏（B16 已修） | 已守 / 设计确认；不重报 B16 |
| 25 | 旧档补收写当前时刻 | `core/gongfaService.ts:35-44`、`core/loreService.ts:454-465,255-263`、`core/progress.ts:268-285` | 旧档缺收录键时 `collect` / `studyRecipe` / `syncLearnedGongfa` 补收集，`collect` 写入当前 `codexMomentOfPlayer`；称号回填 `ownTitle` 也写当前时刻 | **边界 B-backfill** |

## 九十三、真缺陷（D1–D6）

### 93.1 D1 灵兽跨世未清零：只清槽位，拥有凭据仍在 `collections.pet`

**界面 / 设计承诺。** `ReincarnationDialog` 的「去留全账」来自
`core/samsaraAudit.ts:192-195`：灵兽 `mode: "reset"`，`detail` 写
「rebirth() 调 setPet(null) —— 灵兽是相伴的外物,下一世要与新的灵兽相识」；
`docs/design.md:14799` 写「转世清掉洞府、灵脉、灵兽、弟子,只留随魂」；
`docs/design.md:841` 与 `stores/quests.ts:352`、`TitlesView.vue:470` 进一步写
「转世会把灵兽清零，故谱上每一只都是这一世结的缘」。

**实现。** `stores/player.ts:944` 在 `rebirth()` 只做 `petId.value = null`；
`petOwnedState`（`stores/player.ts:605-621`）与 `setPet`（`:627-643`）都以
`quests.collections.pet` 为拥有凭据。`confirmReincarnation`（`core/reincarnation.ts:285-460`）
从头到尾没有清 `quests` 的这一栏；全仓对 `collections.pet` 的写只有
`quests.collect`（`stores/quests.ts:336-345`）与 `sanitize` 的过滤（`:193-206`），
`petCompanions` / `petMoments` 也留在 `quests` store 里。

**实测（R1）。** 先用 `collect("pet", "pet_qingyu", ...)` + `setPet` 入谱，再走真
`prepareReincarnation()` → `confirmReincarnation(null, null, "新号")`：

```text
confirm 后：petId = null
collections.pet = ["pet_qingyu"]
petCompanions = ["pet_qingyu"]
petMoments = { pet_qingyu: { life: 2, age: 40 } }
再调 player.setPet("pet_qingyu") → 返回 null（放行），petId = "pet_qingyu"
```

**影响。** 新世一睁眼就能把旧世全部灵兽逐只唤回（属性词条 / 性格全在），
`TitlesView.vue:729-730` 的 `ownedPetCount` 仍把旧兽算已拥有，`ui/codex.ts:712-727`
的 `petCodex` 仍显示「已结缘 / 曾相伴」；`eventEngine.ts:420-447` 的随机灵兽池以
`collections.pet` 判 `owned`，旧兽越多池越窄，集齐后每只灵兽事件都只剩「灵草 +10」。
`samsaraAudit.spec.ts` 只从 `player.$state` 倒推（`petId` 映射到 `pet` 行），
`player.rebirth.spec.ts:80-96` 也只断言 `p.petId` 为空，故这个缺口未被判据守住。

**建议（未改产品）。** 先定权：若以「灵兽随皮囊散去」为准，应在 `rebirth` /
`confirmReincarnation` 清 `collections.pet`、`petCompanions`、`petMoments`（及
`collectedAt` / `collectedMoment` 的 `pet:*` 键），并补一条「真 confirm 后旧兽不能
`setPet`」的判据；若想让图鉴「曾结缘」跨世保留，则必须把「图鉴收录」与「本世
拥有」拆成两份状态，`eventEngine` / `setPet` / `TitlesView` 改读本世拥有。
注意 `petOwnedState` 对「收录表缺栏」的极老档是放行的，清成显式空数组而非删栏。

**与并行改动的关系。** 写入本报告时工作区已有并行任务对相关文件的未提交改动
（非本任务所写，见 §九十七）；本节的缺陷判定与 R1 读数按基线 HEAD `ad195fb0` 记录。

### 93.2 D2 灵兽「结缘时刻」两本账：灵兽册取 `collectedMoment`，名号页 / 行年取 `petMoments`

**同一件事的两个读者。**

```text
灵兽册       ui/codex.ts:718-727      describePet(..., quests.collectedAt[`pet:${id}`],
                                                   quests.collectedMoment[`pet:${id}`])
名号页灵兽谱  TitlesView.vue:769-774    codexMomentText(quests.petMoments[def.id])
行年         ui/lifeChronicle.ts:190-199 Object.entries(input.petMoments)
```

`collectedMoment["pet:id"]` 在 `progress.collect` → `quests.collect`（`stores/quests.ts:336-345`）
时写入，时机是**获得 / 收录**；`petMoments[id]` 在 `player.setPet`（`stores/player.ts:643`）
→ `quests.recordPetCompanion`（`stores/quests.ts:355-359`）才写入，时机是**首次唤作伴**。
`eventEngine.ts:446-447` 的发放路径是「先 `collect("pet")`；只有 `!player.petId` 时
才 `setPet(id)`」：已有伙伴时新得的兽不会立即写 `petMoments`。

**实测（R2）。** 真 Pinia、`player.age = 20` 时 `collect("pet", "pet_qingyu")`，
`player.age = 50` 时首次 `setPet("pet_qingyu")`：

```text
收录后 灵兽册页脚：第 1 世 · 20 岁
收录后 名号页灵兽谱：早年收录      ← 已拥有却没有 petMoments
唤伴后 名号页灵兽谱：第 1 世 · 50 岁
唤伴后 灵兽册页脚：  第 1 世 · 20 岁
```

**影响。** 同一只灵兽在两页显示两个「何时得来」；行年把「二十岁得兽」记成「五十岁
结缘」；若玩家已有伙伴，新得灵兽在名号页永远显示「早年收录」直到换伴。且
`stores/quests.ts:190` 的 `sanitize` 把 `petMoments` 的保留范围绑到 `petCompanions`
而不是 `collections.pet`，与「收录即结缘」的口径不一致。

**建议。** 以「获得的时刻」为唯一口径：在 `collect` 的 `pet` 分支写入 `petMoments`
（或让名号页 / 行年直接读 `collectedMoment`），`recordPetCompanion` 只维护
`petCompanions`，不再覆盖已有时刻；`sanitize` 的保留范围改为 `collections.pet`（若
仍保留 `petCompanions` 旧档则并集）；补一条「同一只兽的灵兽册页脚 === 名号页
`data-pet-moment`」的判据。`ui/petMoment.spec.ts` 目前只查源码里出现 `petMoments`
与参数名，没有量写入时机或两页相等。

### 93.3 D3 转世所得天赋的道历记在旧世

**时序。** `confirmReincarnation` 在 `core/reincarnation.ts:309-314`（基线）先
`for (const id of gained) { player.addTalent(id); collect("talent", id); }`；
`player.recordLife(...)` 在 `:321-348` 才归档旧世；`player.rebirth(view.nextLinggen)`
在 `:422` 才把 `reincarnation.count` 加一、年龄归 `START_AGE`。`collect` 内的
`codexMomentOfPlayer` 读的是**此刻**的 `reincarnation.count + 1` 与 `age`，
于是天赋的道历是旧世的终寿与旧世世序。

**实测（R3）。** 基线 `seedLife()` 造出「第 2 世 · 40 岁」，`prepareReincarnation()`
取 `view.talentChoices[0]` 并 `confirmReincarnation(chosen, null, "新号")`：

```text
chosen = t_jianxin
collectedMoment["talent:t_jianxin"] = { life: 2, age: 40 }
confirm 后 player.reincarnation.count + 1 = 3（新世），player.age = 16
```

**影响。** `ui/codex.ts:831-838` 的「天赋鉴」与 `ui/lifeChronicle.ts` 的「行年」
都会把这枚天赋放在旧世卷、按旧世终寿读日；同一刻 `track("reincarnations")`
（`core/reincarnation.ts:449`）解锁的称号却在 `rebirth` 之后记在新世——
同一次确认里两笔跨世所得落在两个世卷。天赋是「下一程才择」的来世所得
（`ReincarnationDialog` 第三程文案），归到旧世与界面语义也相反。

**建议。** 把 `collect("talent", id)` 移到 `player.rebirth(...)` 之后（`addTalent`
仍可留在前面或一并移动），使日记得新世 / `START_AGE`；补判据：真 confirm 后
新得天赋的 `collectedMoment.life === player.reincarnation.count + 1`、且行年
把它放入新世卷。

### 93.4 D4 旧档「有记录、无时刻」永远不进 `chronicleLegacyCount`

**机制。** `core/lifeChronicle.ts:243-249` 的 `chronicleLegacyCount` 只遍历输入里的
三张 moment 表，对每个值调用 `readMoment`，把 `null` / 坏值计为「未记道历」：

```ts
export function chronicleLegacyCount(input: ChronicleInput): number {
  const count = (table: ChronicleInput["titleMoments"]): number =>
    Object.values(table).filter((raw) => readMoment(raw) === null).length;
  return count(input.collectionMoments) + count(input.titleMoments) + count(input.petMoments);
}
```

但 `quests.sanitize()`（`stores/quests.ts:180-223`）对旧档是「只清坏值 / 不补造」：
`prunedMoments` 只遍历已有键，`collectedMoment` 循环也只保留已有键；
旧档里 `collections` / `titlesOwned` / `petCompanions` 有 id、而 moment 表里
**根本没有这个键**时，sanitize 后三张表都是 `{}`。`LegacyView.vue:1552-1558`
只把这三张表传给 `chronicleLegacyCount`，没有传拥有清单。

**实测（R4）。** 真 Pinia 模拟旧档：`collections.gongfa = ["m_taixuan"]`、
`titlesOwned = ["ti_churu"]`、`collections.pet = ["pet_qingyu"]`、
`petCompanions = ["pet_qingyu"]`，三张 moment 表为空；`quests.sanitize()` 后：

```text
chronicleLegacyCount(input) = 0
buildLifeChronicle(input)   = []
各册实际仍拥有：gongfa 1 条 / title 1 顶 / pet 1 只
codexMomentText(对应 moment) = 早年收录（三处）
```

**影响。** `LegacyView.vue:775-781` 的「另有 {{ chronicleLegacy }} 笔早年的账未记
道历，只能留在原来那几册里。」永远不会出现；若玩家只有旧档条目，
`LegacyView.vue` 还会显示「年谱尚白。图鉴、名号与灵兽各自入册之日，这里自会起笔。」
—— 与实有几十条旧档收藏相反。正是 `lifeChronicle.ts:25-33` 与
`docs/design.md:2911` 明确承诺要避免的「空着不说会让人以为谱子漏了」。

**判据盲点。** `ui/lifeChronicle.spec.ts:176-183` 直接把 `null` / `undefined` 塞进
`collectionMoments` / `titleMoments` 验证 `chronicleLegacyCount === 2`；
`legacyArchiveFuzz` 虽走真 sanitize 后调用本函数，却只断言不抛错。产品实际形状
（缺键，而非键值为 null）从未被量过。

**建议。** 让计数拿到「拥有清单」：`ChronicleInput` 增 `collections` /
`titlesOwned` / `petCompanions`（或由 store 输出一份 `legacy` 计数），
对每个拥有的 id 检查对应 moment 缺失 / 坏值，分别计入；`buildLifeChronicle`
仍不补造事件行。补一条真 sanitize / 导入旧档的判据：拥有 3 条、moment 空，
`chronicleLegacyCount === 3`，页面出现「另有 3 笔」且不出现「年谱尚白」。

### 93.5 D5 主线「过关赏格」预览用当前 tier，实发按完成后的 tier

**界面。** `HomeView.vue:231-240`：

```vue
<p class="home-quest__reward-value tabular">{{ rewardText(mainQuest.reward) }}</p>
<p class="home-quest__reward-note">
  {{ mainQuest.cond.type === "realm"
     ? "达成时按新境界折灵石 · 自动领赏"
     : "达成后自动领赏" }}
</p>
```

`rewardText`（`core/progress.ts:176-178`）取当前 `playerTier()`（`:82-85`：
`min(20, major×2 + 1 + (sub>=5 ? 1 : 0))`）。而主线 realm 的完成本身会改变
`major`：突破成功先 `player.advanceRealm()`（`core/breakthrough.ts:388`），
再 `track("breakthroughs")` → `trackRealm()`（`:408-409`）→ `checkMainQuest`
（`core/progress.ts:306-348`）→ `grantReward`（`:110-124`）按**新境**的
`playerTier()` 折灵石。附注自己说按新境界折，但上方数字是旧 tier 折出来的。

**受影响范围。** `MAIN_QUESTS` 32 条中，20 条 `cond.type === "realm"`
（`major 1..20`）全部受影响：完成时大境 +1，`playerTier()` 至少 +1（×1.9）；
另 `q_lianqi9`（`data/quests.ts:39-44`，`custom: realm_0_9`）从炼气早期到
`sub 9` 会从 tier 1 变为 tier 2，同样 ×1.9（且它连「按新境界」的附注都没有）。
`q_start`（`realm_0_2`）从 `sub 0` 到 `sub 2` 不跨 `sub>=5`，不受影响。

**实测（R5）。** 真 Pinia：`player.major=0 / sub=9`，`mainIdx` 指向 `q_zhuji`
（`data/quests.ts:45-50`，`realm: major 1`，`reward: { stoneTier: 60, wudao: 10 }`）：

```text
预览 playerTier() = 2 → rewardText(...) = "灵石 137 · 悟道点×10"（数值 136.8）
advanceRealm() → 1/0，trackRealm() 实发灵石 = 259.92（tier 3）
实际 / 预览 = 1.9
```

（`mainAchievementCrossFuzz.spec.ts` 的「连推多节时早期主线也按当前档折实」是
旧档一次性补发，按补发时 tier 折实的设计；本条说的是**正常完成前预览**，
不应改动旧档补发口径。）

**建议。** 给主线赏格预览一个「完成时最低 tier」：`realm` 条件取
`cond.major`、`sub 0`；`custom realm_<m>_<s>` 取 `m/s` 对应 tier；其余条件仍
用当前 tier。统一走一个 core helper + `rewardTextAtTier`，让附注与数字同源；
同时更新 `ui/homeDesk.spec.ts:141`（现钉死 `rewardText(mainQuest.reward)`）并补
「每条主线预览 = 在其最低完成状态下 `grantReward` 的实发档位」判据。

### 93.6 D6 转世回照快照过期：弹窗期间引擎继续推进，归档与宿慧按旧快照落账

**快照点。** `core/reincarnation.ts:83-102` 的 `reviewLastLife()` 算
`age: yearsShown(player.age)`、`themeResult: vowResult()`、`themeCur/themeNeed`、
`insightGained: lifeInsight(player.major) + themeInsight`；`prepareReincarnation`
（`:156-249`）把 `review` 放进 `ReincarnationView`。`confirmReincarnation`
（`:285-460`）直接 `const r = view.review;` 写 `player.recordLife({...})`
（`:320-348`），`player.addInsight(r.insightGained)`（`:349`）、
`stageForCarry` 与 `view.insightAfter` 也都沿用快照（`:306`）。

**引擎并未暂停。** 全仓只有 `SettingsView.vue:805`（重置 / 导入确认）与
`WelcomeView.vue:209` 调 `engine.pause()`；`ReincarnationDialog` 的
`closable=false` 三程不暂停引擎。在线 `engine.advance()` 仍每拍执行
`player.addAge(...)`（`core/engine.ts:320`）、`tickExploration`、`studyTick`：
手动兵解时玩家可以留在弹窗里，年龄继续增长；若正在历练 / 藏经阁有书，
击杀计数或丹方掌握度还会继续推进，使命题从 `unfinished` 变成 `done`。

**实测（R6）。** 真 Pinia：`seedLife()` 后设命题 `lt_lishi`（`explores >= 60`，
达成宿慧 24），`prepareReincarnation()` 时 `review` 是
`{ age: 40, themeResult: "unfinished" }`；弹窗期间令 `player.age += 100` 并
`track("explores", 60)`（等价于后台探索 / 学习推进）。确认前
`vowResult() === "done"`、玩家实际 `age === 140`；确认后：

```text
LifeRecord = { index: 2, age: 40, themeId: "lt_lishi",
               themeResult: "unfinished", insight: 8 }
实际应记：  age 140（或确认那一刻的年岁）、themeResult "done"、
           insight = lifeInsight(3) + 24 = 32
```

**影响。** 玩家在同一屏「回照」上看到的是旧年岁 / 旧命题结局，确认时若已达成
命题却少拿 24 宿慧，履历与行迹也把它记成「未竟」；年龄少记 100 载。若产品认为
「回照即所见即所得」的冻结快照是规则，那至少必须暂停引擎（否则快照与确认时
实际状态会分叉）。

**建议（择一，未改产品）。** 其一：`ReincarnationDialog` 打开（`view` 存在）
期间 `engine.pause()`，关 / 取消 / 确认后 `engine.resume()`（与重置确认同一套
`shiftWallClocks` 语义，注意 D1 取消路径）；其二：确认时重算 `age` / `themeResult`
/ `insightGained`，只保留 `name` / `nextLinggen` 等「可见即所得」快照。
补判据：真 `prepareReincarnation` 后推进引擎 / 计数，再 `confirm`，断言
`LifeRecord.themeResult` 与 `player.reincarnation.insight` 对得上确认前一刻的
`vowResult()` 与 `age`。

## 九十四、新登记边界与观察

### 94.1 D7 品质成就进度文案「现持」读的是历世峰值（低危文案）

`CollectionView.vue:649-656` 先注释「品质型成就的进度只看当前持有最高品质；它是
『现持』口径，不是历史最高记录」，下一段却调用 `peakQualityFromStores()`
（`ui/qualityPeakStores.ts:56-58`，取落盘峰值与当前背包含大值）；`core/achievementProgress.ts:82-90`
对未达成品质行的文案仍是 `现持 ${qualityName(current)} → ${qualityName(target)}`。
`docs/design.md:3079-3110` 已明确峰值才是「曾得过」的正确口径。

**实测（R7）。** `quests.peakQualityRank = 6`、背包空：
`currentQualityRank() === 0`、`peakQualityFromStores() === 6`，`a_q7` 行 label 为
`现持 天品 → 仙品`。玩家分解掉唯一的天品后仍看到「现持天品」。

**建议。** 文案改为「曾持 / 曾得」并修正 `CollectionView.vue:649` 注释；同步
`core/achievementProgress.spec.ts:48`（现钉「现持 天品 → 仙品」）。

### 94.2 D8 `nextStep` 仍留「有赏未领」并指向收藏页（机制残留，待裁决）

`ui/nextStep.ts:117-119` 在 `rewardReady` 时产出
`{ id: "reward", text: "有赏未领", route: "collection" }`；`ui/useNextStep.ts:125`
把它接到 `currentMainQuestProgress()?.done === true`。但本作的奖励是自动入账的：
`grantReward` 在 `checkMainQuest`（`core/progress.ts:331-333`）、`checkDaily`
（`:368-373`）、`announceAchievement`（`:218-231`）里当场发放；`docs/design.md:5785`
明写日课「没有『待领』状态」；`CollectionView` / `HomeView` / `LegacyView` 没有
任何领取按钮。

**实测（R8）。** 真 Pinia：`player.major=0 / sub=2`、`quests.mainIdx=0`
（`q_start` 条件 `realm_0_2` 已成立、尚未跑 `checkMainQuest`）：
`currentNextStepInput().rewardReady === true`，`nextStepsOf` 首条为
`{ id: "reward", text: "有赏未领", route: "collection" }`。正常钟摆下
`track` / `trackRealm` / 启动补扫会立即推进主线，因此该状态主要存在于
读档修形后尚未补扫的短暂窗口、只读快照或导入重载的 800ms 窗口；它仍是一个
「文案承诺了不存在的领取动作」的残留。`ui/nextStepSources.spec.ts:13,39-60`
还把 `rewardReady` 钉在 `currentMainQuestProgress` 上。

**建议。** 删去 `rewardReady` / `reward` 分支（或改成一个真正存在的状态，例如
「新得未看」并指向藏珍阁），同步改 `ui/nextStep.spec.ts` / `nextStepSamePageFallback.spec.ts`
中关于「有赏未领」的优先级用例。

### 94.3 B-apex 旧档缺 `daily.apex` 时当日可多领一条日课

`stores/quests.ts:173` 只在存档 `apex` 是布尔时保留；旧档（B18 修复前）字段缺失。
`rolloverDailyIfNeeded` 在日期相同（`date === today`）时不会重建日账，因此
`quests.daily.apex` 保持 `undefined`；`checkDaily`（`core/progress.ts:356-360`）
与首页（`HomeView.vue:710-713`）都回退到 `player.atMaxRealm`。于是旧档在**当天**
满级时先按满级板领 `d_soul`，当天转世（`atMaxRealm` 变 false）后同一日期又按
常规板领 `d_break`。

**实测（R9）。** 真 Pinia：`player.major=20 / sub=9`、`daily = {date: today,
base:{soulsRefined:0,breakthroughs:0}, done:[]}`（无 `apex`）；`track("soulsRefined",1)`
→ `done=["d_soul"]`、悟道 +6；再把 `major/sub` 改回 0/0 并 `track("breakthroughs",2)`
→ `done=["d_soul","d_break"]`、悟道累计 12。`dailyBoardSwitch.spec.ts` 4 条
都显式给了 `apex`，未覆盖「旧档缺栏」这一格。

**建议。** 读档或首次结算时给 `daily.apex` 落定一个 `atMaxRealm` 初值（或在
`rolloverDailyIfNeeded` 对 `apex === undefined` 的同期状态补写一次），
按「本日开盘时点」的可得信息取当前值；补一条旧档缺 `apex` 的回归用例。

### 94.4 B-linggen 旧档缺早期灵根 / 节奏记录时，首末标签写成「第一世 / 首世」

`ui/lifeLinggenSpread.ts:92-110` 只收「记过 `linggen`」的世，`first` 是最早可测点；
`LegacyView.vue:506-510` 却把 `linggenSpread.first` 硬写成
`第一世 {{ ...average }}`。旧档早几世没有 `linggen` 栏时，`first.index` 可能是
第 5 世而页面仍说「第一世」。`ui/lifePace.ts:109-126` 的 `trendText` 同理：
相邻可测跨度的第一段是第 2 世（甚至更晚），文案仍写「末世比首世快了 / 慢了」。

**建议。** 用 `{{ linggenSpread.first?.index }}` / `最早已记的第 N 世` 代替硬写
「第一世」；`lifePace` 的 `首世` 改为「最早可测的一世」或 `第 N 世`。属旧档
文案精度问题，不影响数值。

### 94.5 B-backfill 旧档补收经 `collect` / `ownTitle` 写当前道历

`core/gongfaService.ts:35-44` 的 `syncLearnedGongfa` 与 `core/loreService.ts:454-465`
的 `seedLoreIfNeeded` 会在旧档缺收录键时补调 `collect("gongfa")` /
`collect("pill")` / `studyRecipe`；`core/progress.ts:279-285` 的称号回填也会对
「成就已达成但称号未持有」的旧档调 `ownTitle(titleId, currentMoment)`。
`collect` / `ownTitle` 都会写入 `codexMomentOfPlayer`（当前世、当前岁），
于是旧档里实际早已拥有、只是当年没记时刻的条目，补收后变成「现在收录」而不是
`codexMomentText` 的「早年收录」。

**说明。** 旧档本来就没有那一刻，补收是修复「无收录键」的必要动作；但写入
当前时刻与 `stores/quests.ts` 注释「旧档没有这一栏照实说早年收录，不补造」
存在口径张力。若保留补收，建议给这些补收条目传 `undefined` / 不写 moment 或
在页面上标注「补录」；至少不要用当前世冒充满岁。属旧档迁移边界，待产品裁决。

### 94.6 观察 W1：藏珍新得清账是「离开页面」而非「逐条看过」

`CollectionView.vue:632-643` 用 `sawCollectionTab` 记住本次访问是否开过收藏页签；
`onUnmounted` 时若开过就 `markCollectionSeen()` 把 `lastCollectionViewAt` 推到
离开时刻。于是：开过藏珍阁、切回功名榜期间由后台探索收获的新条目，或收藏页
分页里尚未续开到的「新」，都会在离开页面时一并清账——下次不再挂「新」。
这与注释「新得只这一遍见」是同一条设计的宽松边界，不是数字分叉；
若要更严格，需按条目视则；本轮只登记不改。

## 九十五、误报排除 / 已守复核

1. **主线进度与发赏同源。** `core/questProgress.ts:77-107` 的 `done` 来自库的
   `goalProgress`，`core/progress.ts:189-194` 的 `evalCond` 也在同一 `goalEnv` 上
   求值；`core/questProgress.spec.ts:79-109` 对 32 条主线逐条对账 `view.done === evalCond`。
   进度 `/` 与已成文案口径一致。**不是缺陷。**
2. **日课自动领赏、无待领、换期与 track 顺序。** `core/progress.ts:352-374` 先
   `settleDailies` 再 `setDailyState`，`track` 先 `rolloverDailyIfNeeded` 再
   `inc` / `checkDaily`；`dailySettleOrder.spec` / `dailyBoardSwitch.spec` /
   `achievementDailyFuzz` 守顺序、幂等与满级板；`engineDailies.ts` 的
   `TaskBoardState.claimed` 一期一次。**不是缺陷**（旧档 `doneTiers` 回退当前 tier
   是第八轮已登记边界，不重报）。
3. **满级换板周边（除旧档缺 apex）。** `quests.daily.apex` 在换期那一刻定住
   当日板块（`stores/quests.ts:367-388`），同日突破不额外领 `d_soul`，新日才按
   `atMaxRealm` 选板；`dailyBoardSwitch.spec` 4 条与 `dailyRoutes` 的 `soulsRefined`
   指向 `/souls` 同源。**已修守**；旧档缺字段的 B-apex 已另列。
4. **成就解锁档位与旧档回退。** `announceAchievement`（`core/progress.ts:218-231`）
   先 `recordAchievedTier(id, playerTier())` 再 `grantReward`；成就页
   `CollectionView.vue:672-675` 读 `achievedTiers`，旧档 `?? 1` 是偏低方向的安全
   回退（第 238 轮 / `docs/design.md:8136-8150` 已记）；`mainAchievementCrossFuzz`
   守解锁档位、重复扫描不重发。B47（坏档档位不夹）已在 `property-tests` 登记，
   **不重报**。
5. **成就达成前不显示赏格。** `CollectionView.vue:672-675` + `AchievementEntry.vue:31-34`
   只在 `row.done && row.def.reward` 时拼赏格；页面脚注说明「已达成收成一叠，点开
   回看赏格」。这是「达成才现赏」的设计，**不是缺少预览的缺陷**。
6. **收藏收录计数 / 新得判据 / 旧档假新。** 人物页与藏珍页都从
   `collectionCodex()` 的 `stage >= 1` 汇总（`core/collectionProgress.ts:131-147`；
   `CharacterView.vue:1010`、`CollectionView.vue:894-899`），柜面与卷首共用
   `collectionProgressOverview`；`quests.spec.ts` 5 条守 `collectedAt` 去重、seed
   界与旧档不假新；`collectionCodexFuzz` 跑坏档形状。**已守**（W1 清账窗口另记）。
7. **旧档无时刻「早年收录」。** `codexMomentText(undefined)` / `TitlesView` 的
   `codexMomentText(quests.titleMoments[id])` 在旧档会照实输出「早年收录」，
   `collectedTimeText` 不再读墙钟；这是有意不补造。D4 是**聚合计数**的另一半，
   不是单条显示错误。
8. **历世足迹 / 节奏 / 灵根对照的坏值口径。** `ui/lifeFootprint.ts:163-279` 对
   读不出的 major / age / insight 不参与统计；`lifePace` 过滤非正 / 倒挂的时间戳；
   `lifeLinggenSpread` 只取可读 linggen 的世；`lifeFootprint.spec.ts` /
   `lifePace.spec.ts` / `lifeLinggenSpread.spec.ts` 全绿。**已守**（标签旧档错位见
   B-linggen）。
9. **行迹录 / 奇缘录 / 征战录 / 极境纪录。** `LegacyView.vue:1474-1530` 的行迹录
   直接读 `adventure.eventMemories` 的 `times / lastAt`（`core/worldMemory.ts:292-303`
   的 `recordEvent` 每结算一次 +1，`eventEngine.ts:659` 每次结算调用）；宿敌
   `lossCount >= 3` 与 `NEMESIS_THRESHOLD` 同口径；奇缘读 `chainProgressRows`；
   极境纪录读 `endgame.records`。抽查未见视图另算数值。**不是缺陷**（本轮未逐项
   重证 `best_custom` 定价与 `updateRecord` 全路径，属上轮已守范围）。

## 九十六、可执行最小复现

以下 9 条在基线 HEAD `ad195fb0` 的干净工作区以真 Pinia / 纯函数临时探针运行
（9 passed），探针文件已删除；命令模板：

```bash
cd /workspace/xian
vp test run <临时 spec>
```

> **与并行修复的关系**：R1–R9 是基线 HEAD `ad195fb0` 上的复现；写入时工作区已有
> 并行任务对 D1–D6 相关代码的未提交改动（§97.2）。若在这些改动之后原样跑本段
> 断言，D1–D6 的 R1–R6 会得到相反结果（旧兽不可唤回、两页时刻一致、天赋落新世、
> 行年补记旧档笔数等）；R7–R9 边界未必已被修。

公共夹具：`vi.mock("./mortalWorldService", ... rerollMortalWorld: () => null)`
只为跳过换世界重试，不改被测逻辑；`seedLife()` 取 `core/reincarnationConfirm.spec.ts`
同款（`game.markStarted()`、`major=3 / sub=2 / age=40 / count=1 / daoFruit=10 /
insight=50`、资源、历练 session）。R1–R6 需在 `useUiStore()` 后调
`prepareReincarnation()` / `confirmReincarnation()`；R7–R9 只需库 / store。

### R1（D1）：跨世灵兽仍在 `collections.pet` 并被 `setPet` 放行

```ts
seedLife();
const player = usePlayerStore();
const quests = useQuestsStore();
const petId = "pet_qingyu";
quests.collect("pet", petId, { life: 2, age: 30 });
expect(player.setPet(petId)).toBeNull();
prepareReincarnation();
confirmReincarnation(null, null, "新号");
// 实测：petId = null；collections.pet / petCompanions / petMoments 全在
expect(quests.collections.pet).toContain(petId);
expect(quests.petCompanions).toContain(petId);
expect(player.setPet(petId), "旧世灵兽仍可在新世唤回").toBeNull();
expect(player.petId).toBe(petId);
```

### R2（D2）：灵兽册与名号页的时刻来自两处

```ts
const player = usePlayerStore();
const quests = useQuestsStore();
player.age = 20;
collect("pet", "pet_qingyu");
const codex = codexMomentText(quests.collectedMoment["pet:pet_qingyu"]);
const titleBefore = codexMomentText(quests.petMoments["pet_qingyu"]);
player.age = 50;
player.setPet("pet_qingyu");
const titleAfter = codexMomentText(quests.petMoments["pet_qingyu"]);
// 实测：codex="第 1 世 · 20 岁"；titleBefore="早年收录"；
//       titleAfter="第 1 世 · 50 岁"；codex 仍="第 1 世 · 20 岁"
```

### R3（D3）：转世天赋道历落在旧世

```ts
seedLife();
const player = usePlayerStore();
const quests = useQuestsStore();
const view = prepareReincarnation();
const chosen = view.talentChoices[0]!;
confirmReincarnation(chosen, null, "新号");
// 实测：chosen="t_jianxin"；moment={ life: 2, age: 40 }；
//       player.reincarnation.count + 1 === 3；player.age === 16
expect(quests.collectedMoment[`talent:${chosen}`]).toEqual({ life: 2, age: 40 });
```

### R4（D4）：旧档条目无时刻时 `chronicleLegacyCount` 为 0

```ts
const quests = useQuestsStore();
quests.$patch({
  titlesOwned: ["ti_churu"],
  petCompanions: ["pet_qingyu"],
  collections: { equip: [], gongfa: ["m_taixuan"], pill: [], artifact: [],
                 pet: ["pet_qingyu"], event: [], talent: [] },
} as never);
quests.sanitize();
const input = {
  collectionMoments: quests.collectedMoment,
  titleMoments: quests.titleMoments,
  petMoments: quests.petMoments,
  lives: [],
  lifeNow: 1,
};
// 实测：legacy = 0；rows = []；三册却分别有 1 条并显示「早年收录」
expect(chronicleLegacyCount(input)).toBe(0);
expect(buildLifeChronicle(input)).toEqual([]);
```

### R5（D5）：主线预览 tier 与实发 tier 不等

```ts
const player = usePlayerStore();
const quests = useQuestsStore();
const resources = useResourcesStore();
quests.achieved = ACHIEVEMENTS.map((a) => a.id);
player.major = 0;
player.sub = 9;
const idx = MAIN_QUESTS.findIndex((q) => q.id === "q_zhuji");
const def = MAIN_QUESTS[idx]!;
quests.mainIdx = idx;
const previewTier = playerTier();            // 2
const previewText = rewardText(def.reward);  // "灵石 137 · 悟道点×10"
player.advanceRealm();                       // 0/9 → 1/0
resources.spiritStone = gnZero();
trackRealm();
// 实测：settleTier=3；paid=259.92；paid/preview=1.9
expect(previewTier).toBe(2);
expect(playerTier()).toBe(3);
expect(toNum(resources.spiritStone)).toBeCloseTo(toNum(stoneByTier(3, def.reward.stoneTier!)), 6);
```

### R6（D6）：回照快照过期导致结局 / 寿数 / 宿慧少记

```ts
seedLife();
const player = usePlayerStore();
const quests = useQuestsStore();
quests.achieved = ACHIEVEMENTS.map((a) => a.id);
quests.mainIdx = MAIN_QUESTS.length;
player.setVow({ themeId: "lt_lishi", at: 0, base: { explores: 0 },
                baseBranches: 0, baseAvenged: 0, broken: false });
const view = prepareReincarnation();   // review = age 40 / unfinished
player.age += 100;
track("explores", 60);                 // 弹窗期间后台推进 → vow 达成
confirmReincarnation(null, null, "新号");
const rec = player.reincarnation.lives.at(-1)!;
// 实测：rec.age=40（确认时 140）、rec.themeResult="unfinished"（vowResult 已 done）、
//       rec.insight=8（应含 lt_lishi 宿慧 24 → 32）
expect(rec.themeResult).toBe("unfinished");
expect(rec.age).toBe(40);
```

### R7（D7）：品质进度文案「现持」与当前持有无关

```ts
const quests = useQuestsStore();
quests.peakQualityRank = 6;
const rows = achievementProgressRows(ACHIEVEMENTS, {
  achieved: [], counters: {}, major: 0, maxQualityRank: peakQualityFromStores(),
});
// 实测：currentQualityRank()=0、peakQualityFromStores()=6、
//       a_q7.label = "现持 天品 → 仙品"
expect(currentQualityRank()).toBe(0);
expect(rows.find((r) => r.def.id === "a_q7")!.label).toBe("现持 天品 → 仙品");
```

### R8（D8）：「有赏未领」由已满足的主线条件触发，指向无领取动作的收藏页

```ts
const player = usePlayerStore();
const quests = useQuestsStore();
player.major = 0;
player.sub = 2;
quests.mainIdx = 0;
quests.achieved = [];
const input = currentNextStepInput();
const reward = nextStepsOf(input).find((s) => s.id === "reward");
// 实测：rewardReady=true；reward={ id:"reward", text:"有赏未领", route:"collection" }
expect(input.rewardReady).toBe(true);
expect(reward?.route).toBe("collection");
```

### R9（B-apex）：旧档缺 `daily.apex` 同日领两条

```ts
const player = usePlayerStore();
const quests = useQuestsStore();
const resources = useResourcesStore();
quests.achieved = ACHIEVEMENTS.map((a) => a.id);
quests.mainIdx = MAIN_QUESTS.length;
player.major = 20; player.sub = 9;
quests.counters = {};
quests.daily = { date: todayStr(), base: { soulsRefined: 0, breakthroughs: 0 }, done: [] };
resources.wudao = 0;
track("soulsRefined", 1);         // done=["d_soul"], wudao=6
player.major = 0; player.sub = 0;
track("breakthroughs", 2);        // done=["d_soul","d_break"], wudao=12
expect(quests.daily.done).toEqual(["d_soul", "d_break"]);
```

## 九十七、运行结果与范围证据

### 97.1 本轮实际跑过的

```text
基线（HEAD ad195fb0，干净工作区）临时探针 src/core/audit11Probe.spec.ts（9 tests）：
  Test Files  1 passed (1)；Tests  9 passed (9)；Duration 4.64s；exit=0
  探针文件已删除（不留在仓库）
基线相关既有 spec 批（46 文件）：stores/quests、stores/player.rebirth、
  core/{questProgress,achievementProgress,achievementHint,achievementStartupSelfHeal,
  collectionProgress,engineChain,engineChainParity,mainChainApex,dailyRewardTier,
  dailyBoardSwitch,dailySettleOrder,rewardReachability,rewardRefIntegrity,
  rewardTierMonotonic,samsaraAudit,reincarnationConfirm,rebirthArchiveOrder,
  lifeEpitaph,lifeTrialService}、
  core/fuzz/{collectionCodexFuzz,legacyArchiveFuzz,mainAchievementCrossFuzz,
  mainQuestCounterFuzz,achievementDailyFuzz}、
  core/property/{legacyShapeResidual,achievementQualityPeak}、
  ui/{lifeChronicle,lifeFootprint,lifePace,lifeLinggen,lifeLinggenSpread,lifeDate,
  lifeTrialArchive,codexMoment,petMoment,titleMoment,codex,codexScale,codexSearch,
  collectionDesk,homeDesk,nextStep,nextStepSources,nextStepSamePageFallback}
  Test Files  46 passed (46)；Tests  419 passed (419)；Duration 6.04s；exit=0
基线类型检查：bun run type-check（vue-tsc -b）→ exit=0
报告文档：bunx --no-install rumdl check docs/verification/copy-vs-settlement.md →
  Success: No issues found in 1 file；exit=0
  bun scripts/docs-check.mjs → 文档自检通过；exit=0
  （首次 docs-check 报过一处 inline 反引号路径指向已删除的探针文件，改措辞后复跑通过）
```

### 97.2 工作区 / 并行改动

审计开始与探针运行时工作区干净（HEAD `ad195fb0`）。在向 Lead 先报 D1–D6 后，
写入本报告时工作区出现另一并行任务的未提交改动（非本任务所写，未触碰；
截至本段写入时可见列表如下，之后可能继续增加）：

```text
M README.md / docs/development.md / docs/verification/property-tests.md /
  scripts/test-report.mjs（并行任务的文档与计数维护）
M src/components/character/ReincarnationDialog.vue
M src/core/reincarnation.ts
M src/stores/player.ts
M src/stores/quests.ts
M src/ui/homeDesk.spec.ts
M src/ui/lifeChronicle.ts
M src/views/HomeView.vue
M src/views/LegacyView.vue
?? src/core/audit11Residual.spec.ts（并行任务新增）
```

这些改动与 §九十三的 D1–D6 修复方向一致；本报告只记录其存在，未作为本任务验证
结果。因并行改动改变了若干文件的当前行号，本报告所有 `file:line` 均按基线 HEAD
`ad195fb0` 引用。并行改动下再次运行 `bun run type-check` 的结果以 Lead 收口时为准；
本任务未对它们做回归。

### 97.3 没跑的

- 全量 `vp test`、`vp check` 全仓门禁（按任务要求只跑相关 46 个 spec、`type-check`、
  `rumdl` 与 `docs-check`）。
- 真浏览器门：`layout-check` / `ui-smoke` / `offline-check`。因此 D1 的
  「新世可唤回旧兽」按真 Pinia 状态判定（页面只读 `collections.pet` 同一来源）；
  D2 的「名号页 vs 灵兽册」按两侧读取表达式与真 store 状态判定，未挂载 DOM 真点；
  D6 的「弹窗期间引擎仍推进」按 `engine.pause()` 调用点 + 真 store 状态判定，
  未在真浏览器里挂起弹窗等待。
- 真机安卓返回键、APK、PWA 离线实测；未做产品故障注入（未改产品源码）；
  未提交 git。

### 97.4 范围证据

- 工作区在基线 `ad195fb0` 干净；本任务唯一仓库改动是本文件
  （`docs/verification/copy-vs-settlement.md`）；未改产品源码；未新增/保留 spec；
  临时探针文件已删除（未入库）；未提交 git。
- 写入时工作区另有上文 §97.2 的并行改动，均非本任务所写。
- 已复核的既有结论：本文件第一 / 二 / 三 / 四 / 六 / 七 / 八 / 九 / 十轮相关条目；
  `docs/verification/property-tests.md` 的 F14–F19、F26–F28、B18、B20、B47、B82；
  `docs/verification/invariants.md` 的 I25-1、FB-5 / FB-6、FX-21；
  `docs/design.md:841,1044,2911,3079-3110,3637,5785,8136-8150,14799`；
  `docs/development.md:10048-10129,29961-30040`。

## 九十八、判据建议与遗留

1. **D1（灵兽跨世清零）**：先定权「灵兽归零 vs 图鉴 full」。若归零，转世清
   `quests.collections.pet / petCompanions / petMoments` 及 `pet:*` 道历，并补
   真 confirm 后 `setPet(旧兽)` 拒绝、`collections.pet === []` 的判据；若保留图鉴，
   拆开「图鉴收录」与「本世拥有」，改 `eventEngine` / `setPet` / `TitlesView` 的
   拥有判定。`samsaraAudit.spec.ts` 需从 quests 侧再倒推一份「灵兽拥有」字段，
   否则 `player.$state` 的 `petId` 映射会继续漏掉真正的拥有凭据。
2. **D2（灵兽时刻单一来源）**：`collect("pet")` 时记 `petMoments`，名号页 / 行年 /
   灵兽册统一读同一份（或名号页改读 `collectedMoment`）；`sanitize` 按
   `collections.pet` 保留 `petMoments`；补「灵兽册页脚 === 名号页 data-pet-moment」
   行为判据，替换 `petMoment.spec` 只查源码字符串的两条。
3. **D3（天赋道历）**：把天赋 `collect` 移到 `player.rebirth` 之后；判据断言
   新得天赋 `collectedMoment.life === player.reincarnation.count + 1` 且行年落在新世卷。
4. **D4（行年旧档计数）**：`ChronicleInput` 增加拥有清单（或由 view 传递），
   `chronicleLegacyCount` 按「拥有而未记 / 坏时刻」计数；补经真 `sanitize` /
   导入旧档的判据（现测试只喂 `null` 值）。页面两条路径互斥：「年谱尚白」只在
   拥有也为空时出现。
5. **D5（主线赏格预览）**：在 `core` 提供「该主线完成时的最低 tier」并让预览走
   `rewardTextAtTier`；更新 `ui/homeDesk.spec.ts` 对 `rewardText(mainQuest.reward)`
   的钉死断言；补「32 条主线在最低完成状态下预览数值 === `grantReward` 实发」
   判据。保留旧档一次性补发按当前 tier 的既有 fuzz 口径。
6. **D6（回照快照 / 引擎暂停）**：优先暂停引擎（避免半屏数据与玩家实际状态分叉），
   或确认时重算 `age / themeResult / insightGained`；注意 `ReincarnationDialog` 的
   D1 取消路径与 `engine.resume()` / `shiftWallClocks` 配套；补真 `prepare → 推进 →
   confirm` 的 `LifeRecord` 字段判据。
7. **D7 / D8**：D7 改「现持」为「曾得 / 曾持」并修正两处注释与 `achievementProgress.spec`；
   D8 删除或替换 `rewardReady`，同步 `nextStep` 三份 spec 的「有赏未领」用例。
8. **B-apex**：给旧档 `daily.apex` 补落定（`sanitize` 或首次同期 `rolloverDaily`），
   补旧档缺字段的双领回归；`dailyBoardSwitch.spec` 增加无 `apex` 输入。
9. **B-linggen / B-backfill / W1**：首末标签用实际 `index`；补收条目不要用当前时刻冒充满岁；
   新得清账窗口若要严格按「逐条可见」需产品裁决。以上均为低危边界，建议先登记
   再决定是否收口。
10. **不改**：B47 坏档档位不夹（已知边界）、旧档 `doneTiers` 回退当前 tier（第八轮边界）、
    B18 已修的换板语义、B16 悬赏一键领取（第六轮）、`mainAchievementCrossFuzz` 的
    旧档按当前 tier 补发口径、成就达成前不显赏格。

## 九十九、结论摘要（第十二轮 · 设置 / 主题 / 音频 / 键盘 / 导航）

基线 HEAD `1d38a7a7`（审计开始时工作区干净）。本轮只读：未改产品源码，未提交 git；
唯一仓库改动是本文件。所有 `file:line` 按基线 HEAD 引用；写入时工作区已有 Lead 的
并发修复（非本任务所写，见 §一百零七）。

| 判定 | 数量 | 条目 |
| --- | ---: | --- |
| 真缺陷（新发现，已先报 Lead；工作区并发修复已落地 D1–D7） | 7 | D1 减少动效 CSS 漏掉 Teleport 到 body 的浮层；D2 JS 驱动开场演出不读减少动效；D3 纯键盘用户永远解锁不了音频/无按钮点击音；D4 音频加载或启动失败无回执、不进留痕；D5 设置页触感主读数与注脚自相矛盾；D6 五个页面返回按钮读屏名「返回返回」；D7 桌面书脊在粗指针触屏仍摆出 Ctrl K |
| 新登记边界 | 7 | B1 `xuanshu.boot-theme` 被 `xuanshu.` 存档键域吞掉（导入成功删首帧主题锁）；B2 只读页切主题仍直写 boot 键；B3 「改动即时写入本机设置」vs 5 秒写盘节流；B4 背包新货角标离开页才清账（与「开包即隐」/spec 头不符）；B5 玄枢图搜索结果的「在」与 RouterLink `aria-current` 口径分叉；B6 遇事勿扰/「默选」存在 31 个事件多个默认项（邻接发现，待裁决）；B7 `configureAudio` 的“第二道保险”对 NaN 失效 |
| 误报排除 / 已守复核 | 11 类 | 设置开关消费点、主题三档与首帧色抄本、音量 0-100→0-1 链路、音频样本完整性、触感相与、Esc/IME/弹窗栈、焦点陷阱与归还、路由守卫与 goBack、useRouteTab 状态机、底栏选中态与 signals、设置页七组账签与工作区类型检查相关项 |

六条真缺陷的共同形状是**同一个 UI 承诺在一层生效、跨过一层边界就失效**：

```text
D1  「减少动效」挂在 .app-shell，而 Teleport 到 body 的浮层不在它的后代里
D2  减少动效只接进 CSS 与两处战报，JS 计时器/开场演出从未问过这句话
D3  音频解锁只绑 pointerdown；键盘激活走 click，同一句「首次交互后出声」漏了一支
D4  音频故障被 catch 后只 console.error，设置页仍报「开 · 50」、留痕仍为 0
D5  实际触感是 hapticsOn && !reduceMotion，主读数只读前半段，注脚又写后半段
D6  返回按钮的读屏名把「返回」前缀重复拼在 back-label 上
D7  玄枢图按 finePointer 藏快捷键提示，桌面书脊没有同一道门
```

## 一百、口径与覆盖

```text
任务        第十二轮 UI 同源审计：设置 / 主题 / 音频 / 键盘快捷键 / 导航
设置        SettingsView.vue（六章、七组 InkChoice、range 音量、导入/导出/重置/诊断）
            stores/settings.ts（持久化、sanitize、系统 reduceMotion 播种）
            ui/settingsDesk.ts（声息/观照/存续读数）、SettingsCompass、InkChoice
主题        core/theme.ts（三档、auto 监听、theme-color meta、boot-theme 键）
            index.html（首帧内联脚本 + boot 色块）、style.css 主题 token
            App.vue 的 applyTheme/initTheme 接线
音频        core/audio.ts（Tone 加载、BGM/SFX、解锁、可见性暂停、音量总线）
            App.vue 的 pointerdown/keydown 接线与 configureAudio watch
            ToastHost / Breakthrough / WorldTransitionVeil / OfflineRewardDialog / PillService
            ui/haptics、ui/rareSfx、ui/flashTier；public/audio 采样清单
键盘/焦点   App.vue 全局 keydown、BaseModal、ui/modalStack、NavigationAtlas
            FolioPageHeader、ExitConfirmDialog、useTabKeys、各类页签栏
导航        router/{index,guard,goBack}、BottomNavigation、DesktopSpine
            NavigationAtlas、ui/{navigation,atlas,folioArrival,folioTurn}
            composables/{useRouteTab,useNavigationSignals}、七个分册视图
```

覆盖的既有判据：`core/settingsWiring.spec`、`core/audioVolumeChain.spec`、
`core/audio.spec`、`core/theme.spec`、`core/hapticReduceMotion.spec`、
`ui/reduceMotionGlobalRule.spec`、`ui/haptics.spec`、`ui/settingsDesk.spec`、
`ui/navigation.spec`、`ui/atlas.spec`、`ui/desktopSpine.spec`、`ui/folioChrome.spec`、
`ui/modalStack.spec`、`composables/useTabKeys.spec`、`router/guard.spec`、
`router/goBack.spec`、`core/uiSmokeBackNav.spec`、`core/fuzz/routeTabStateFuzz.spec`、
`core/fuzz/settingsBoolFuzz.spec`、`core/property/settingsBoolResidual.spec`、
`core/property/imeEscapeResidual.spec`、`core/formal/settingsSanitizeLaws.spec`、
`core/uiLayering.spec`（256 条全量）。

真浏览器读数来自基线工作区的 `dist/`（build 时间 04:47，当时工作区干净）与 Playwright
Chromium；具体命令与读数见 §一百零二、§一百零五、§一百零六。

## 一百零一、审计表

`判定` 列：真缺陷 / 边界 / 已守 / 误报排除 / 观察。行号按基线 HEAD `1d38a7a7`。

| # | 范围 / 动作 | 源码位置 | 承诺 / 实测对照 | 判定与结论 |
| ---: | --- | --- | --- | --- |
| 1 | 主题三档 `auto/light/dark` 切换与持久化 | `core/theme.ts:47-55`、`App.vue:313-318` | 真浏览器点「夜间」→ `data-theme=dark`、`xuanshu.boot-theme=dark`；切「跟随系统」→ 系统暗时 `data-theme=dark` 且键删除、系统切亮后 `data-theme=light` | 已守（`theme.spec` 9 条） |
| 2 | `auto` 模式跟随系统深浅变化 | `core/theme.ts:64-77`、`App.vue:364` | `initTheme` 注册 `matchMedia` change；非 auto 不回写；真浏览器系统明暗切换后 `data-theme` 跟随（见 §一百零五 R5） | 已守 |
| 3 | 首帧主题色与三端抄本 | `core/theme.ts:16-17`、`index.html:9,25-28`、`public/manifest.webmanifest`、`scripts/gen-pwa-icons.mjs` | 亮色 `#F3EFE4` 与暗色 `#211F1C` 在 meta/manifest/图标脚本/首帧色块逐处对账；boot 键名在 `theme.ts` 与 `index.html` 用正则互比 | 已守（`theme.spec` 4 条 + `uiLayering.spec` 5 条） |
| 4 | 首帧主题键是否属于存档键域 | `utils/storage.ts:100-104,157-175,911-929`、`core/theme.ts:31,35-36` | `isSaveOwnedKey` 认所有 `xuanshu.*` 前缀；`applyImportPayload` 先 `clearOwnedSaveKeys()`；真浏览器导入成功后 `xuanshu.boot-theme` 从 `dark` 变为 `null`，而 `data-theme` 仍 `dark` | **边界 B1** |
| 5 | 只读页改主题是否同源 | `core/theme.ts:34-38`、`App.vue:313-318`、`utils/storage.ts:440-470` | 只读页点击主题后只读横幅/写盘拦截 toast 报「这一步没有保存」，但 `xuanshu.boot-theme` 已由 `light` 写成 `dark`（save 分片确被拦） | **边界 B2** |
| 6 | 减少动效 CSS 覆盖 | `App.vue:5`、`style.css:4295-4303`、五个 Teleport 组件 | `.reduce-motion` 挂 `.app-shell`，规则是后代选择器；BaseModal/ToastHost/SpiritRootReveal/WarpPortal/BreakthroughResultDialog 均 Teleport 到 body。真浏览器 modal 0.2s/0.22s、rare-flash 1.6s、toast 0.25s 均未压到 | **真缺陷 D1** |
| 7 | 减少动效 JS 层 | `SpiritRootReveal.vue:84-111`、`WelcomeView.vue:188-196`、`WorldTransitionVeil.vue:45,54-65` | 三处都不读 `settings.reduceMotion`/`prefers-reduced-motion`；系统 reduce 下真浏览器仍 100ms 轮换灵根名并阻塞返首页、warp 遮罩仍等 2.5s | **真缺陷 D2** |
| 8 | 触感实际生效条件 | `stores/ui.ts:102-103`、`core/hapticReduceMotion.spec`、`ui/haptics.spec` | `enabled = hapticsOn && !reduceMotion`；三档型样与设备无 vibrate 时静默降级；真实浏览器 `layout-check` 已量三档 / 关触感 / 开减少动效 / 寻常提示 | 已守（功能层） |
| 9 | 设置页触感主读数与注脚 | `views/SettingsView.vue:130,145-146` | `hapticsOn=true, reduceMotion=true` 时主读数「开 · 稀有报喜轻震」，注脚「已开『减少动效』—— 触感也随之关闭」；真浏览器同屏共存 | **真缺陷 D5** |
| 10 | 音乐/音效开关与音量 | `App.vue:304-310`、`core/audio.ts:425-431`、`stores/settings.ts:73-93` | settings 存 0-100，App watch 除 100 交 `configureAudio`，后者再夹 0-1；`musicBus.gain` 与 `sfxBus.gain` 在 `applyPrefs` 用 `prefs.*Vol * 0.9/0.8` | 已守（`audioVolumeChain.spec` 3 条） |
| 11 | `configureAudio` 对 NaN 的“第二道保险” | `core/audio.ts:428-429` | `Math.max(0, Math.min(1, NaN))` 仍为 `NaN`；注释声称防止绕过 App 的调用方放大增益。正常启动中 settings.sanitize 在首次交互前修好，未观察到产品路径失败 | **边界 B7** |
| 12 | 音频解锁与 BGM 生命周期 | `core/audio.ts:443-485`、`App.vue:280-282,484` | 指针路径首次交互解锁、再次交互不重复初始化；`musicOn` 开关停止/启动 transport；切后台 pause、回前台续播；两开关全关时延迟加载；样本 URL 与 `public/audio` 文件逐个对上 | 已守（指针路径）；键盘路径见 D3 |
| 13 | 纯键盘激活按钮时的音频 | `App.vue:280-282,484`、`App.vue:291-299` | 仅 `pointerdown` 调 `unlockAudio`/`playSfx("click")`；真浏览器焦点到开关按 Enter 后 AudioContext 创建 0 次、pointerdown 0 次、click 1 次；鼠标点击后才 1 次 | **真缺陷 D3** |
| 14 | 音频加载/启动失败回执 | `core/audio.ts:434-440,459-470`、`stores/diag.ts`、`views/SettingsView.vue:431-442` | 两个 catch 只 console.error/冷却；真浏览器注入 AudioContext 抛错与 `**/audio/**` 请求 abort 后，toast 0、diag.errors 0、设置页仍「乐 60 · 音 60」 | **真缺陷 D4** |
| 15 | Esc / 输入法组字 / 弹窗栈 | `components/common/BaseModal.vue:103-130`、`ui/modalStack.ts:36-49` | 只关栈顶可关层；`isComposing || keyCode===229` 让给输入法；不可关顶层挡住下一层与返回键 | 已守（`modalStack.spec` 6 条 + `imeEscapeResidual.spec`） |
| 16 | 弹窗焦点陷阱 / 初始焦点 / 关闭归还 | `BaseModal.vue:214-274`、`NavigationAtlas.vue:373-386` | Tab/Shift+Tab 在面板内循环；`initialFocus` 桌面落搜索框、触屏落当前卷签；关闭归还 `isConnected` 的 opener | 已守（`uiLayering.spec` + `layout-check` 既有 375 任务） |
| 17 | 跳读 / 焦点可见 / 路由播报 | `App.vue:12-37,213-231`、`ui/folioArrival.ts`、`style.css :focus-visible` | 首次 Tab 展开「直入正文」；main `tabindex=-1` 可接收程序化焦点；每次 afterEach 从玄枢册目报卷/册名 | 已守（`folioChrome.spec` 22 条、既有 layout-check） |
| 18 | 全局 Ctrl+K / 输入框让位 / 重复键 / 弹窗让位 | `App.vue:291-304`、`ui/atlas.ts:169-181`、`ui/atlas.spec` | `isAtlasShortcut` 只认 Ctrl/⌘+K 且非 Alt；输入元素、`event.repeat`、`hasOpenModal` 让给原行为；atlas 打开时再按收起；真浏览器 1280 开图/焦点/搜索/分册落点均通过 | 已守 |
| 19 | 玄枢图快捷键提示按指针隐藏 | `NavigationAtlas.vue:44,373`、`ui/atlas.spec:183` | `finePointer = matchMedia("(pointer: fine)")`，触屏不渲染 `atlas-search__key` | 已守 |
| 20 | 书脊快捷键提示按指针隐藏 | `DesktopSpine.vue:30,37,155`、`docs/design.md:505-506` | 无指针判断；真浏览器 1280 touch（`pointer: fine=false, coarse=true`）书脊可见且 `.desktop-spine__lookup-key` 显示「Ctrl K」，aria-label 同带快捷键 | **真缺陷 D7** |
| 21 | 页面返回按钮读屏名 | `FolioPageHeader.vue:32,207`、五个视图的 `back-label="返回"` | 模板拼 `返回${backLabel}`；真浏览器 `/settings` 返回按钮 `aria-label="返回返回"`；`人物/天界` 四页正常 | **真缺陷 D6** |
| 22 | 返回键冷启动兜底与安卓返回根页 | `router/goBack.ts:15-19`、`ExitConfirmDialog.vue:39-80` | 有站内 `history.state.back` 才 `back()`，否则回父页；安卓返回先关栈顶弹窗→不可关挡住→非根页回根页→根页开「暂别」；根页取 `game.started` | 已守（`goBack.spec` 3 条 + `modalStack.spec` 1 条 + `uiSmokeBackNav.spec` 4 条） |
| 23 | 路由准入三条规则 | `router/guard.ts:25-38`、`router/index.ts:56-64` | 有档时 welcome/create→home；无档无隐私只留 welcome；无档有隐私仅放行 create；未知路径在无档时也不放行 | 已守（`guard.spec` 6 条） |
| 24 | 七册页签 `?tab=` 双向同步 | `composables/useRouteTab.ts:24-68` | 创建时记 `ownRouteName`，离场页不写新地址；换册用 replace；非法/重复/空 query 退默认册；换册保留其它 query | 已守（`routeTabStateFuzz.spec` 12 条 + `navigation.spec`） |
| 25 | 底栏选中态与五页签 | `BottomNavigation.vue:2-100`、`ui/navigation.spec`、layout-check | 5 个 RouterLink 由 vue-router 自出 `aria-current="page"`；`data-dock-current` 同源 `route.name`；不在五页签时无当前项；真浏览器既有巡页断言 | 已守 |
| 26 | 跨页待办 signals 同源 | `composables/useNavigationSignals.ts`、`BottomNavigation.vue:42-84`、`DesktopSpine.vue:84-100`、`NavigationAtlas.vue:395-415` | 新货计数来自 `inventory.newItemCount`，可破境来自 `breakthroughInfo().ready`；三处同读一份；玄枢图卷签/册目/搜索结果共用 `atlasEntryCueOf` | 已守 |
| 27 | 行囊新货角标清账时机 | `BottomNavigation.vue:37`、`InventoryView.vue:762-767`、`stores/inventorySeen.spec.ts:2-6` | 注释写「开包即隐」，spec 头写 `InventoryView onMounted` 整批替换；实现是 `onUnmounted` 才 `markInventorySeen`。真浏览器：在 `/inventory` 仍显示「6」角标与 `(6 件新物)`，在同一页刷新后仍为 6，离开到 `/` 后才消失 | **边界 B4** |
| 28 | 玄枢图搜索结果的当前册标记 | `NavigationAtlas.vue:269-298,451-455` | `isCurrentResult` 只认 `route.query.tab === chapter.id`；但 RouterLink 对同路径链接自动给 `aria-current`。真浏览器 `/inventory` 搜「装备」：目标 `#/inventory?tab=equip` 的 `data-atlas-result-current` 为 false、无「在」标，却有 `aria-current="page"`；带 `?tab=equip` 时两者一致 | **边界 B5** |
| 29 | 桌面书脊在 `/settings` 的 `aria-current` | `DesktopSpine.vue:104-112,117-127` | 书脊册目「设置」与随身账「设置」都链同一页，RouterLink 各出一个 `aria-current="page"`（真浏览器两个锚点） | 观察（低危，不算错，但读屏会听到两个当前页入口） |
| 30 | 设置页七组账签 / 触达 / 无原生 checkbox | `SettingsView.vue`、`InkChoice.vue`、`ui/settingsDesk.spec`、`layout-check` | 7 组各 2 选项，`role=group` + `aria-pressed`，40px 高/无横向溢出，原生 checkbox 0 个；七章顺序 sound/sight/conduct/archive/trail/index | 已守（`settingsDesk.spec` 15 条 + layout-check 既有门） |
| 31 | 「改动即时写入本机设置」文案 | `SettingsView.vue:260`、`utils/storage.ts:237,391-470` | persist 写盘经 `THROTTLED_STORAGE` 入队，`SAVE_FLUSH_MS=5000` 后才加密落盘，只有 `pagehide`/`beforeunload`/`visibilitychange hidden` 提前 flush | **边界 B3**（口径偏强，非功能故障） |
| 32 | 遇事勿扰接线 | `core/exploration.ts:706-725`、`stores/settings.ts:64-70`、`explorationDnd.spec.ts` | `settings.dndEvents` 命中时走 `autoResolveEvent`、不挂 pending、事件照计、下一场照排；历练页可见提示与就地关闭 | 已守（接线层） |
| 33 | 事件「默选」默认项唯一性 | `data/events.ts:54`、`data/chains.ts:47-48`、`EventDialog.vue:137,164`、`packages/engine/src/choices.ts:106-111` | 178 个事件中 31 个有两个 `isDefault: true`，EventDialog 对两项都打「默选」；`defaultIndex` 实际取第一个可用的默认项；其中 `wounded_fox_1` 第二枚「离开」还带 `endsChain` | **边界 B6**（邻接，待 Lead 裁决） |
| 34 | 设置默认 `reduceMotion` 系统播种 | `stores/settings.ts:24-34`、`stores/settings.spec.ts` | 首次 store 创建读 `matchMedia("(prefers-reduced-motion: reduce)")`；持久化档覆盖播种；无 matchMedia 环境回落 false | 已守（`settings.spec` 3 条） |
| 35 | 设置 sanitize 坏档防御 | `stores/settings.ts:73-108`、`formal/settingsSanitizeLaws.spec`、`property/settingsBoolResidual.spec` | 7 个布尔只认 `=== true`；音量夹 0-100 有限数；倍速只认 1/2/4；主题只认三档；`smartKeep` 字段闭合且幂等 | 已守（12 + 1 + 4 条） |

## 一百零二、真缺陷（D1–D7，基线实测）

> 以下判定与读数均按基线 HEAD `1d38a7a7` 与当时 `dist/`；写入时工作区已有 Lead 的
> 并发修复，见 §一百零七。真浏览器脚本均为临时文件，已清理，核心片段见 §一百零五。

### 102.1 D1 减少动效的 CSS 规则漏掉所有 Teleport 到 body 的浮层

**承诺。** 设置页「减少动效」写「入场、进度与战报回放少走过场，需要结果的步骤直接
给结果」；`style.css:4295-4303` 的注释把时长压到 0.01ms 并清 delay；`docs/design.md`
「`prefers-reduced-motion` 与应用内「减少动效」仍把时长压到零」。

**实现。** `App.vue:5` 把 `reduce-motion` 类挂在根 `.app-shell` 上；`style.css:4295-4298`
写的是后代选择器 `.reduce-motion *`。而以下五处都 `<Teleport to="body">`，被挂在
`body` 下、不再是 `.app-shell` 的后代：

```text
BaseModal.vue:2            所有弹窗的 modal-fade 过渡（含 modal-panel 缩放/模糊）
ToastHost.vue:10           toast-slide 过渡与 .rare-flash 全屏光
SpiritRootReveal.vue:2     灵根鉴定的根层与光环（CSS 部分）
WarpPortal.vue:2           开局传送门
BreakthroughResultDialog.vue:3  突破成功的 ink-wave
```

**真浏览器实测（同一存档，`settings.reduceMotion=true`）。**

| 量什么 | 系统 no-preference | 系统 reduced-motion |
| --- | ---: | ---: |
| `.modal-fade-enter-active` transitionDuration | `0.2s` | `1e-05s` |
| `.modal-panel` transitionDuration | `0.22s, 0.2s, 0.2s` | `1e-05s` |
| `.rare-flash` animationDuration | `1.6s` | `1e-05s` |
| `[data-toast]` transitionDuration | `0.25s, 0.25s` | `1e-05s` |
| 浮层是否在 `.reduce-motion` 后代内 | 否 | 否 |
| `.app-shell` 是否带 `reduce-motion` | 是 | 是 |

也就是说：**应用内开关在系统没有开减少动效时对这些浮层全不生效**；同一存档切到系统
减少动效时它们才被 `@media` 压到 1e-05s。一个明确在设置页打开「减少动效」的玩家，
打开任一弹窗、拿到神品触发全屏闪光或看到提示条滑入时，仍是完整动画。

**建议修法。** 把 `reduce-motion` 类挂到 `<html>`（或 `<body>`）而不是只挂
`.app-shell`，或补一条全局 `html.reduce-motion *` 规则；同时新增判据：在真浏览器里
对 Teleport 后的弹窗、rare-flash、toast 断言「开——系统关」时计算时长被压低。工作区
并发修复选择了在 `App.vue` 里给 `documentElement` 同步 `reduce-motion` 类（保留原
`.app-shell` 类）。

### 102.2 D2 JS 驱动的开场演出不读减少动效（连系统偏好也挡不住）

**实现。**

```text
SpiritRootReveal.vue:84-111   100ms 随机轮换品阶名，2200ms 后定格 + 400ms 淡出；不读 settings/媒体查询
WelcomeView.vue:188-196       confirmStart 先播传送门、固定 2500ms 后 router.push("/create")；不读减少动效
WorldTransitionVeil.vue:45,54-65   VEIL_HOLD_MS=2800 的全屏揭幕计时器；不读 reduceMotion
```

**真浏览器实测（`page.emulateMedia({ reducedMotion: "reduce" })`、新档开局）。**

```text
点击「启封入山」→ 同意隐私 → 点「署印入山」
700ms 后：hash 仍 #/welcome；.warp-overlay 在场；.warp-star animationDuration=1e-05s
约 2.5s 后（自确认起）才到 #/create；从点启封入山共约 3150ms

点「踏入仙途」后：
400ms 后：.root-overlay 在场、.root-text 仍在、.root-name = 「变异灵根」、.root-ring animationDuration=1e-05s
1100ms 后：.root-overlay 在场、.root-name = 「天灵根」、hash 仍 #/create
约 2659ms 后才到 #/
```

CSS 动画（光环、星光）确实已被系统媒体查询压到 1e-05s，但**射线/文字轮换和计时等待
照旧**：对「减少动效」的人来说，仍是每 100ms 闪一次品阶名并被迫等 2.6s；开局前
2.5s 的传送门也仍挡在入世流程中间。应用内开关在正常新建号流程里无法在进入 create
之前打开（设置页在游戏内），但**系统偏好**是首开时 `reduceMotion` 默认值的唯一来源，
而它同样挡不住这两段 JS 计时；游戏内的 `WorldTransitionVeil` 则直接无视应用内开关。

**建议修法。** 抽统一判据（设置开关或 `prefers-reduced-motion: reduce` 任一为真），
让三处 JS 计时在减少动效时跳过轮换/缩短等待，直接给出定稿结果（并保留
`aria-live` 的结果播报与必要音效）。判据要守 JS 计时，不只守 CSS。

### 102.3 D3 键盘用户永远解锁不了音频，也没有按钮点击音

**实现。** `App.vue:280-282` 的 `onPointerDown` 同时做 `unlockAudio()` 与
`playSfx("click")`；`App.vue:484` 只注册了 `pointerdown` 监听。`onGlobalKeydown`
（`App.vue:291-304`）只管 Ctrl+K，不做音频解锁。

**真浏览器实测（无 autoplay override，musicOn/sfxOn 均开）。**

```text
焦点落在设置页「背景音乐」开关，按 Enter（键盘激活）：
  AudioContext 构造次数 0 · pointerdown 次数 0 · click 次数 1
随后鼠标点击任一按钮：
  AudioContext 构造次数 1 · pointerdown 次数 1 · click 次数 2
```

**影响。** 纯键盘/读屏虚拟点击玩家整场游戏都听不到 BGM 和 SFX；本仓恰恰为键盘做了
跳读、Ctrl+K、弹窗焦点陷阱与 roving tabindex，这类玩家并非边缘。即使已由鼠标解锁，
键盘激活按钮也仍无 `click` 音效（只有 pointerdown 发），与「顺带给所有按钮一个轻
点击音」不同源。

**建议修法。** 在 keydown（Enter/Space 命中 `button, a, [role=button]`）或 click
路径补 `unlockAudio()` / `playSfx("click")`，注意与 pointerdown 不重复计音；键盘
事件的用户激活同样满足浏览器手势要求。工作区并发修复已接 `onAudioKeydown`。

### 102.4 D4 音频加载/启动失败无玩家回执，也不进「留痕」

**实现。** `core/audio.ts:434-440` 的 `startTone` 把 `T.start()` 的拒绝吞掉并设
10 秒冷却；`core/audio.ts:459-470` 的 `init().catch` 只 `console.error` 并重置
`initPromise` 让下次交互重试。两处都没有 `notify`、`ui.toast` 或
`recordRuntimeDiagnostic`；`main.ts` 的 `unhandledrejection` 也接不到（已被 catch）。

**真浏览器故障注入（基线 dist）。**

| 故障 | toast | `diag.errors` | 设置页声息读数 | 控制台 |
| --- | ---: | ---: | --- | --- |
| `AudioContext` 构造抛 `synthetic audio device failure` | 0 条 | 0 条 | `乐 60 · 音 60` | `[音频] 引擎加载失败…` |
| 拦截 `**/audio/**` 请求 abort（采样 404/离线同类） | 0 条 | 0 条 | `乐 60 · 音 60` | 多条加载失败 + 引擎加载失败 |

**影响。** 设置页说开着、音量为 60，玩家却听不到任何声音；手机端没有控制台，留痕页
也仍写「未记录到异常。真出问题时这里会自动留一条」。这不是音质问题，是**有开关读数
却没有任何失败回执**，玩家只会反复调音量/重装。

**建议修法。** 在 `init` 失败和 `startTone` 失败处做一次性 `notify`（带重试承诺）
并 `recordRuntimeDiagnostic`，成功后复位通知标记；保留现有 `initPromise = null` 的
自动重试与冷却。工作区并发修复已接入 `reportAudioFailure`（见 §一百零七 的复位
细节）。

### 102.5 D5 设置页「触感」主读数与下方说明同屏自相矛盾

**承诺与实际。** 实际震动条件是 `settings.hapticsOn && !settings.reduceMotion`
（`stores/ui.ts:102-103`）。但设置页在 `hapticsOn=true, reduceMotion=true` 时：

```text
SettingsView.vue:130   主读数：开 · 稀有报喜轻震
SettingsView.vue:145-146 注脚：已开「减少动效」—— 触感也随之关闭，两处要一起开才会震。
```

真浏览器确认两句同时渲染。主读数是玩家扫一眼就看的那一行，它说的行为（轻震）与
真实结算（不震）相反，只有读下面的注脚才能纠偏；本仓要求「界面上的每个数字/读数与
结算同源」，这里主读数只读了开关前半段。

**建议修法。** 由同一处纯函数派生「触感是否生效」与显示文案（如
`开 · 减少动效中，触感暂关` / `关（随减少动效）`），让主读数与 note 共用该判据；补
一条文字/状态同源判据。工作区并发修复已改主读数。

### 102.6 D6 五个页面返回按钮的读屏名是「返回返回」

`FolioPageHeader.vue:32` 写 `:aria-label="\`返回${backLabel}\`"`，而默认
`backLabel` 就是「返回」（`:207`）。实际传入 `back-label="返回"` 的五个页面：

```text
src/views/DongfuView.vue:3
src/views/ApprenticeView.vue:448
src/views/SettingsView.vue:8
src/views/MarketView.vue:615
src/views/CelestialView.vue:7
```

真浏览器 `/settings` 读到返回按钮 `aria-label="返回返回"`；人物/天界等页读
「返回人物」「返回天界」正常。读屏用户会听到重复词，且与可见文字「← 返回」不一致。

**建议修法。** `backLabel === "返回"` 时只输出「返回」，或把 `aria-label` 统一成
「返回」+ 仅当 backLabel 不是「返回」时的目的地。补一条源/真浏览器对账（五个页面
不得出现「返回返回」）。

### 102.7 D7 桌面书脊在粗指针触屏上仍显示 Ctrl K 快捷键提示

**承诺。** `docs/design.md:505-506`：「键盘快捷键只在精细指针设备上显示,触屏不摆一枚
按不出的 `Ctrl K`,寻册口本身仍在原位。」玄枢图搜索口与 `atlasInitialFocusOf` 都按
`finePointer` 分流（`NavigationAtlas.vue:44,373`）。

**实现与实测。** `DesktopSpine.vue:30,37,155` 直接用 `atlasShortcutHintOf(platform)`
拼提示与 aria-label，从未读 `(pointer: fine)`。真浏览器 1280×800、`hasTouch:true`
（`matchMedia("(pointer: fine)")=false`、`coarse=true`）：桌面书脊出现，
`.desktop-spine__lookup-key` 可见并显示「Ctrl K」，`[data-spine-atlas-trigger]` 的
aria-label 为「打开玄枢图寻册(Ctrl K)」。平板横屏 ≥1100px 或触屏笔记本会撞上。

**建议修法。** 与 `NavigationAtlas` 同用 `useMediaQuery("(pointer: fine)")` 控制 hint
显示与 aria-label（或 CSS 媒体查询隐藏），并以粗指针 1280 场景补浏览器判据。
工作区并发修复已在书脊接 `finePointer`。

## 一百零三、新登记边界（B1–B7）

### 103.1 B1 `xuanshu.boot-theme` 被吞进存档键域，导入成功时首帧主题锁被清掉

**源码对账。** `utils/storage.ts:100-104` 的 `isSaveOwnedKey` 把任何
`xuanshu.*` 或 `corrupt.xuanshu.*` 认作存档键；`scanSaveKeys` 扫描全部 localStorage
键并纳入 `xuanshu.boot-theme`（`core/theme.ts:31`）。`applyImportPayload`
（`utils/storage.ts:911-929`）成功路径第一步调 `clearOwnedSaveKeys()`，于是导入会
删除 boot-theme，也会删 `xuanshu.swSeenVersion`
（`composables/useServiceWorkerUpdate.ts:40`）和 `xuanshu.notice.corrupt`
（`utils/storage.ts:634`）。`clearAllSave` 重置时也清它们（对重置可算合理）。

**真浏览器实测。** 基线存档 theme=dark、系统色浅：

```text
导入确认前：localStorage["xuanshu.boot-theme"] = "dark"，documentElement.dataset.theme = "dark"
点「用这份替换」并提示「存档导入成功,即将重入仙途」后：
  localStorage["xuanshu.boot-theme"] = null（期望应保留到重载前）
  documentElement.dataset.theme 仍 = "dark"
```

重载后内联脚本读不到键，会按系统浅色画首帧，随后 App 再从加密 settings 读回 dark ——
恰好把 boot-theme 机制要消除的那一帧闪亮还回来；`swSeenVersion` 被清会让已处理过的
更新版本再提示一次。建议 `isSaveOwnedKey` 收窄为 `PERSISTED_STORES` 派生的分片键与
`corrupt.` 备份键，或对 boot/notice/swSeen 单独放行。

### 103.2 B2 只读页切主题仍直写 `xuanshu.boot-theme`

**源码对账。** 只读页的所有存档分片写入被 `utils/storage.ts` 的 `writesBlocked` 挡下并
发「本页只读 —— 这一步没有保存」toast；但 `core/theme.ts:34-38` 的 `syncBootTheme`
是直接 `localStorage.setItem/removeItem`，不经过持久化插件也不经过写盘闸。`App.vue`
watch 在只读页同样响应 `settings.theme` 变化，于是主题的**首帧偏好**确实写进了本机。

**真浏览器实测（同 context 双标签，写者持 Web Lock、第二页只读）。**

```text
只读页进入 /settings：boot-theme="light"，data-theme="light"
点「夜间」后：
  boot-theme="dark"，data-theme="dark"（内存 settings.theme 也变 dark）
  toast 同时显示「本页只读 —— 这一步没有保存,换到另一处继续吧」
  save 分片未写
```

玩家被明确告知「没有保存」，却有一个键落盘；下次刷新首帧会按这个键闪暗，再被只读
档的持久化设置改回亮。建议只在非只读或通过写盘层写 boot 键；或明确在只读页禁改主题
（不仅是分片）。

### 103.3 B3 「改动即时写入本机设置」vs 5 秒写盘节流

`SettingsView.vue:260` 写「改动即时写入本机设置」；实际 persist 走
`utils/storage.ts:391-470` 的入队 + `SAVE_FLUSH_MS=5000`（`:237`）定时加密落盘，只在
`pagehide` / `beforeunload` / 页面隐藏时立即 flush。功能上不会丢（正常离开会 flush），
文案却把「即时生效」写成了「即时落盘」；在 5 秒内硬杀进程/掉电时这次设置会丢。建议
改为「即时生效并自动保存」或在设置变更时主动 `flushSaveWrites()`（性能影响小，设置
变更低频）。

### 103.4 B4 行囊新货角标的清账时机：「开包即隐」与 `onUnmounted` 不一致

```text
BottomNavigation.vue:37            注释：从任何页都看得见「有新货」，开包即隐
stores/inventorySeen.spec.ts:2-6   spec 头：打开背包(InventoryView onMounted)即整批替换
InventoryView.vue:762-767          实现：onUnmounted(() => inventory.markInventorySeen())
```

实现作者在 `InventoryView.vue:763-766` 留了注释说明为何不在挂载时清（否则首帧把
刚渲染的「新」抹掉），因此这是**有意的延后**，但留下了三处口径不一致：

真浏览器（6 件新货）实测：

```text
进入 /inventory：底栏仍显示计数角标「6」与读屏 (6 件新物)
在 /inventory 原地刷新：仍「6」（onUnmounted 未跑，seenUids 未更新）
离开到 /：底栏角标消失
```

玩家已经在包里看了一整屏新件，底栏仍报 6 新；在包内刷新/关标签后，下次打开还报 6。
建议：要么按注释把底栏角标在当前页隐藏（或离开、pagehide 时也记已见），要么把
注释/spec 头的「开包即隐」「onMounted」改成与实现一致；先由产品裁决语义再补判据。

### 103.5 B5 玄枢图搜索「在」标记与 RouterLink 的 `aria-current` 分叉

**实现。** `NavigationAtlas.vue:451-455` 的 `isCurrentResult` 对分册结果要求显式
`route.query.tab === chapter.id`；但搜索结果本身是 RouterLink，vue-router 只按路径
匹配出 `aria-current="page"`，不看 query。

**真浏览器实测（1280 桌面）。**

```text
在 #/inventory（默认册 equip，无 ?tab=）搜「装备」：
  #/inventory?tab=equip：data-atlas-result-current 缺失（无「在」印），aria-current="page"
  #/souls：无 aria-current
在 #/inventory?tab=equip 搜「装备」：
  #/inventory?tab=equip：data-atlas-result-current 存在（有「在」印），aria-current="page"
```

也就是说：玩家在默认册时视觉没有「在」印，读屏却说当前页；若在 `?tab=pill` 时搜
「装备」，RouterLink 仍会给它 `aria-current="page"`（路径同 `/inventory`），读屏把
另一个分册结果念成当前页。属于选中态/可访问性不一致（低危）。建议给分册结果显式
控制 `aria-current`（或让 `isCurrentResult` 解析默认册并在无 query 时也标当前），
两者取同一个判定。

### 103.6 B6 「默选」与遇事勿扰默认项：31 个事件有两个 `isDefault`

**数据扫描（`bun` 直接读 `src/data/events.ts`，178 个事件）。**

```text
多默认项事件：31 个
其中 wounded_fox_1「受伤的灵狐」：默选「替它解夹」 + 默选「离开 [endsChain]」
默认项伤害结果：32 个事件
其中 default 的某条 outcome 只有 injury、没有任何 gain：27 条（如 ev_spring 25%「灵中灵毒」）
```

`EventDialog.vue:137` 对每个 `isDefault` 都打「默选」标签，`:164` 的说明写「逾时按可选
的『默选』结算」；`packages/engine/src/choices.ts:106-111` 的 `defaultIndex` 实际取
**第一个可用的**默认项。于是 31 个事件同屏出现两枚「默选」，玩家无法从界面判断哪一
个会真被自动选中；`wounded_fox_1` 第二个默认还标「断此缘」，若第一个默认不可用（数据
中当前无 cond 时不触发）才轮到它。另外设置页 `:257` 的遇事勿扰 copy 写「按默认好愿
当场结清，奖励照拿」，而默认项 outcome 可能只有伤害/无奖励，字面不成立（超时路径也
一样）。这属于遇事勿扰/事件内容邻接发现，未列为设置页本轮真缺陷，交 Lead 裁决：
要么数据侧只保留一个默认项，要么界面只给实际会被选中的那项打「默选」；copy 改为
「按默认项自动结算（结果仍可随机）」或筛选无伤害默认项。

### 103.7 B7 `configureAudio` 的“第二道保险”对 NaN 不是钳制

`core/audio.ts:425-431` 用 `Math.max(0, Math.min(1, p.musicVol))` 夹音量；JS 中
`Math.min(1, NaN)` 与 `Math.max(0, NaN)` 都是 `NaN`，不是 0/1。`App.vue` 的 watch
在设置 sanitize 之前也会以持久化坏值跑一次（例如 `musicVol="loud"` → `NaN / 100`），
正常启动随后会被 `sanitizeOfflineInputs` 修回并重算，因此本轮未在真实路径上看到
音频坏掉；但注释把这里说成「第二道保险，防别的调用方绕过 App.vue」，实际上坏输入
仍能漏进 `prefs`。建议改成 `Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0`
之类，并把这条边界的纯函数测试补上。

## 一百零四、误报排除 / 已守复核

以下均核过，不是缺陷，不重复登记：

1. **设置开关都有真实消费点**：`settingsWiring.spec` 4 条从 `stores/settings.ts` 现读
   开关清单，排除声明/接线文件后扫全仓 `settings.x`；`hapticsOn` / `reduceMotion` /
   `dndEvents` 三个高危项单独点名。11 个公开设置项里 `musicOn/sfxOn/musicVol/sfxVol`
   由 `App.vue` watch 消费，`battleSpeed` 由 CombatPanel/GauntletPanel，
   `theme` 由 App applyTheme/initTheme，`smartKeep/decomposeRanks` 由 DismantleDialog。
2. **主题三档与首帧色并非漏撤**：`applyTheme` 写 `data-theme`、同步
   `theme-color` meta、写/删 boot 键；`theme.spec` 9 条覆盖 auto/显式/无 matchMedia；
   首帧色 `#F3EFE4` 在 index.html meta、PWA manifest、图标生成脚本逐一相等。
3. **音量不是 45 倍增益**：settings 存 0-100、App watch 除 100、audio 层
   `Gain(vol * 0.9)` 与 `rampTo` 均在 0-0.9；`audioVolumeChain.spec` 3 条已守住
   「上界 100 / 除 100 / 二道夹 0-1」的文本链（NaN 细节见 B7）。
4. **音频采样文件齐全**：`core/audio.ts` 引用的 14 个 mp3 文件名在 `public/audio/`
   六个子目录（zheng/pipa/wood/drum/bell/chime）中全部存在；缺采样是 D4 的故障场景，
   不是静态缺文件。
5. **触感相与与静默降级**：`stores/ui.ts:102-103` 的 `enabled` 同时要求
   `hapticsOn` 且 `reduceMotion` 取反，`hapticReduceMotion.spec` 3 条 + `haptics.spec`
   9 条 + layout-check 真浏览器（三档型样 / 关触感 / 开减少动效 / 寻常不震）全绿；
   设备无 `navigator.vibrate` 时按设计静默跳过，不报错不打日志（非缺陷）。
6. **模态栈与 Esc/IME**：BaseModal 模块级唯一 window keydown，Esc 只关栈顶可关层，
   不可关顶层挡住返回键，ime 组字与 Safari keyCode 229 让给输入法；`modalStack.spec`
   与 `imeEscapeResidual.spec`（属性化 60 组）全绿；焦点进模、Tab 循环、关闭交还
   opener 的实现与既有 layout-check 375 弹窗判据一致（未跑本轮完整 layout-check）。
7. **Ctrl+K 与玄枢图**：全局 shortcut 只认 ctrl/meta+k 且非 alt；输入框、repeat、
   hasOpenModal 让位；atlas 自身打开时 Ctrl+K 收起；atlas 搜索框的 IME 组合让位、
   方向键游标、polite 播报、桌面首焦点输入框/触屏首焦点卷签、五卷 tablist 的 roving
   tabindex 均在 `atlas.spec` 8 条与 `layout-check` 既有任务里把住（除 D7 书脊提示）。
8. **路由与返回**：`routeAdmit` 三条规则在 `guard.spec` 6 条覆盖（含未知路径与
   `undefined`）；`goBack` 只在有 `history.state.back` 时 `back()`，否则回父页
   （`goBack.spec` 3 条 + `uiSmokeBackNav.spec` 4 条）；ExitConfirmDialog 的 rootName
   与弹窗栈顺序与 `modalStack.spec` 的 B40 断言一致。未发现新缺陷。
9. **页签与地址状态机**：`useRouteTab.ts` 的 `ownRouteName` 防离场页回写、replace
   换册保留其它 query、非法/重复 query 退默认册由 `routeTabStateFuzz.spec` 12 条与
   `navigation.spec` 守住；未发现新缺陷（仅 B5 是 atlas 搜索结果的独立标记问题）。
10. **底栏与 signals**：底栏五页签的 `aria-current` 由 RouterLink 出、`data-dock-current`
    同源 route.name；`useNavigationSignals` 被底栏/书脊/玄枢图三处共用；既有
    layout-check 逐页断言「五个页签恰一枚当前项」，本轮复跑相关 spec 通过。`/settings`
    的书脊两个当前链接是入口重复（观察行 29），不是五个页签项的错标。
11. **设置页账签与布局/读数**：7 组 `InkChoice` 的 `aria-pressed`、`role=group`、
    40px 触达、六章顺序、天机盘读数同源均由 `settingsDesk.spec` 15 条与 layout-check
    既有任务守住；本轮未发现布局或读数同源新缺陷。`shouldPromptBackup` 在
    `lastExportAt > now` 时被 `daysSinceExport` 的 `Math.max(0, …)` 钳为今天/fresh，
    导出后不会出现负数天，非缺陷。

## 一百零五、可执行最小复现

以下 R1–R5 在基线 `dist/` 上用 Playwright Chromium 真浏览器跑过（`bun` 直跑临时
`.mjs`，使用 `scripts/lib/saveFixture.mjs` 的 `showcaseSlices`/`seedSave`；临时脚本已
删除）；R6 是纯源码/数据复现，可直接 `bun -e` 跑。

### R1 真浏览器 · 减少动效漏 Teleport（D1）

```js
// 起点：seedSave(ctx, {...showcaseSlices("light"), settings: {..., reduceMotion: true,
//   musicOn: false, sfxOn: false, musicVol: 0, sfxVol: 0}}, flag)
// 打开 dist/index.html#/settings，等 900ms：
await page.evaluate(() => {
  window.__p = [];
  new MutationObserver(() => {
    const el = document.querySelector(".modal-fade-enter-active");
    if (el && !window.__p.length) {
      const cs = getComputedStyle(el);
      const ps = getComputedStyle(document.querySelector(".modal-panel"));
      window.__p.push({ enter: cs.transitionDuration, panel: ps.transitionDuration,
        inReduce: !!el.closest(".reduce-motion"),
        shell: document.querySelector(".app-shell").classList.contains("reduce-motion") });
    }
  }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
});
await page.locator("[data-settings-about]").click();
// 实测（系统 no-preference）：{enter:"0.2s", panel:"0.22s, 0.2s, 0.2s", inReduce:false, shell:true}
// 再 page.emulateMedia({reducedMotion:"reduce"}) 同一路径：enter/panel 均为 "1e-05s"
```

另在页面里 `pinia._s.get("ui").toast("神品落地","rare","divine")` 等 30ms 读
`.rare-flash` 的 `animationDuration`：实测 `1.6s`（系统 reduce 时 `1e-05s`），
`inShell=false`、`inReduce=false`。

### R2 真浏览器 · 纯键盘解锁不了音频（D3）

```js
// addInitScript: 统计 AudioContext 构造次数、pointerdown 次数；window.AudioContext class wrapper
// settings: musicOn=true, sfxOn=true, musicVol=60, sfxVol=60
await page.goto(INDEX + "#/settings");
await page.waitForTimeout(800);
await page.locator('[data-ink-choice="music"] button').nth(1).focus();
await page.keyboard.press("Enter");
await page.waitForTimeout(1200);
// 实测：AudioContext 0 · pointerdown 0 · click 1
await page.locator("[data-settings-about]").click();
await page.waitForTimeout(1500);
// 实测：AudioContext 1 · pointerdown 1 · click 2
```

### R3 真浏览器 · 音频失败无回执（D4）

```js
// 故障注入 A：addInitScript 把 AudioContext 包成构造即 throw
// 故障注入 B：page.route("**/audio/**", r => r.abort())
// 打开 /settings → 900ms → 鼠标点 [data-settings-about]（触发 pointerdown unlockAudio）→ 等 3.5s
const out = await page.evaluate(() => {
  const app = document.querySelector("#app").__vue_app__;
  const pinia = app.config.globalProperties.$pinia;
  return {
    toasts: pinia._s.get("ui").toasts.map(t => t.text),
    diag: pinia._s.get("diag").errors.length,
    sound: document.querySelector("[data-settings-sound]")?.textContent.trim(),
  };
});
// 两种注入实测均为：{toasts: [], diag: 0, sound: "乐 60 · 音 60"}
// 控制台可见 "[音频] 引擎加载失败,下次交互将重试"
```

### R4 真浏览器 · 开场演出无视系统 reduced-motion（D2）

```js
const ctx = await browser.newContext({ viewport:{width:390,height:844}, isMobile:true, hasTouch:true });
const page = await ctx.newPage();
await page.emulateMedia({ reducedMotion: "reduce" });
await page.goto(INDEX);
await page.locator("[data-opening-enter]").click();
await page.waitForTimeout(500);
await page.locator("input[type=checkbox]").first().check();
await page.locator("button", { hasText: /署印入山/ }).first().click();
await page.waitForTimeout(700);
// 实测：location.hash === "#/welcome"；.warp-overlay 仍在；.warp-star animationDuration === "1e-05s"
await page.waitForFunction(() => location.hash === "#/create", { timeout: 5000 });
// 约 2.5s 后才到 /create；填名点「踏入仙途」后：
// 400ms：.root-overlay 在、.root-name="变异灵根"、.root-ring animationDuration="1e-05s"
// 1100ms：.root-overlay 在、.root-name="天灵根"、hash 仍 "#/create"；约 2.66s 后到 "#/"
```

### R5 真浏览器 · 其余几条（D5/D6/D7/B1/B2/B4/B5 的核心读数）

```js
// D5：seed settings {hapticsOn:true, reduceMotion:true} → /settings
// 读 [data-settings-haptics] 的 value / note：
//   实测 value="开 · 稀有报喜轻震"，note="已开「减少动效」—— 触感也随之关闭，两处要一起开才会震。"
// D6：/settings 返回按钮：document.querySelector("[data-folio-masthead] button").aria-label === "返回返回"
// D7：1280×800 context，hasTouch:true，打开首页：
//   matchMedia("(pointer: fine)").matches === false；.desktop-spine__lookup-key 可见且 text "Ctrl K"；
//   [data-spine-atlas-trigger].aria-label === "打开玄枢图寻册(Ctrl K)"
// B1：seed theme:"dark" → /settings，导入一份合法 .save：
//   确认前 boot-theme="dark"；确认后 boot-theme=null，data-theme="dark"
// B2：同 context 开第二页（Web Lock 被第一页持有，等 [data-save-reader] 出现）→ /settings：
//   点「夜间」后 boot-theme="dark"，toast="本页只读 —— 这一步没有保存,换到另一处继续吧"
// B4：种子带 6 件未看新货 → /inventory：
//   底栏仍显示 "6" 与 "(6 件新物)"；原地 reload 后仍 "6"；离开到 "/" 后消失
// B5：/inventory 打开玄枢图搜「装备」：
//   结果 #/inventory?tab=equip 的 data-atlas-result-current=false，但 aria-current="page"
```

### R6 纯数据/源码 · 多默认项与 NaN 钳制

```bash
cd /workspace/xian
bun -e '
import { EVENTS } from "./src/data/events.ts";
const multi = EVENTS.filter(ev => ev.choices.filter(c => c.isDefault).length > 1);
console.log(EVENTS.length, multi.length, multi.map(e => e.id));
'
# 实测：178 31 [old_man_stone_1, old_man_stone_2, sword_in_lake_1, wounded_fox_1, ...]
```

```js
Math.max(0, Math.min(1, Number.NaN)); // => NaN（不是 0/1）
```

## 一百零六、运行结果与范围证据

### 106.1 本轮实际跑过的

```text
基线状态：HEAD 1d38a7a7，开始审计时工作区干净（git status --short 为空）
相关 spec 批（24 文件）：
  core/{settingsWiring,audioVolumeChain,audio,theme,hapticReduceMotion,
        uiSmokeBackNav}、
  stores/{settings,settingsSanitize}、
  ui/{settingsDesk,reduceMotionGlobalRule,haptics,navigation,atlas,desktopSpine,
      modalStack,folioChrome}、
  composables/useTabKeys、
  router/{guard,goBack}、
  core/fuzz/{routeTabStateFuzz,settingsBoolFuzz}、
  core/property/{settingsBoolResidual,imeEscapeResidual}、
  core/formal/settingsSanitizeLaws
  → Test Files 24 passed (24)；Tests 166 passed (166)；Duration 9.00s；exit=0
  （注：此后工作区已有 Lead 并发修复，这条是在当前工作区上跑的，不是纯基线）
全站分层 spec：src/core/uiLayering.spec.ts → 256 tests passed；exit=0
类型检查：vp run type-check（vue-tsc -b）→ 缓存关闭输出后 exit=0
报告文档：
  bunx --no-install rumdl check docs/verification/copy-vs-settlement.md
    → Success: No issues found in 1 file；exit=0
  bun scripts/docs-check.mjs
    → rumdl 通过；文档自检通过（25 份文档、556 条命令、1093 条路径、503 个 spec 引用）；exit=0
  （首次 rumdl 命中一处 MD004：误把行首「+」当列表项；改成文字后复跑通过）
真浏览器基线 probes：用基线的 dist/ 与 Playwright Chromium 跑 5 个临时 .mjs
  （/tmp/audit12-browser*.mjs、/tmp/audit12-import.save），读数见 §一百零二/§一百零三；
  临时脚本与导入样本已删除，未入库。
```

### 106.2 工作区 / 并行改动

审计开始后、写入本报告时，工作区出现 Lead/并行方的未提交产品改动（非本任务所写，
本任务只改本文件）：

```text
M src/App.vue                         M src/components/common/DesktopSpine.vue
M src/components/common/FolioPageHeader.vue
M src/components/common/SpiritRootReveal.vue
M src/components/common/WorldTransitionVeil.vue
M src/core/audio.ts
M src/views/SettingsView.vue
M src/views/WelcomeView.vue
?? src/ui/motionPrefs.ts
（写入过程中又出现并行任务的文档/计数维护：README.md、docs/development.md、
  docs/verification/property-tests.md、scripts/test-report.mjs 与
  src/core/audit12Residual.spec.ts；均非本任务所写，之后可能继续增加）
```

这些改动与 §一百零二 D1–D7 的修复方向一致。本报告 D1–D7 的**复现读数**全部取自
基线 `dist/`（改动前），不是对当前修复后代码的实测；对当前工作区只做了上面的 spec
批、`uiLayering.spec` 与 `type-check`，未重建 `dist/`、未重跑真浏览器门。因此
「修复是否彻底、是否需要新判据」留给 Lead 收口时复验。

### 106.3 没跑的

- 全量 `vp test`、`vp check` 全仓门禁与 `vp fmt --check`（按任务只跑相关 spec 与
  `type-check`、文档检查）。
- 完整 `layout-check` / `ui-smoke` / `offline-check`（需要全量 build 与较长浏览器
  巡游）；本轮只对基线 `dist/` 跑了定向 Playwright probes，未做完整巡页。
- 真实移动设备/安卓返回键/APK 与 PWA 离线实测；未对产品源码做故障注入
  （临时脚本只改浏览器运行态/网络 route，未改仓库文件）。
- 未提交 git；未修改产品源码；未新增/保留 spec；临时脚本与 `/tmp/audit12-import.save`
  会在收尾时删除。

### 106.4 范围证据

- 本任务唯一仓库改动：`docs/verification/copy-vs-settlement.md`（本追加节）。
- 基线 HEAD `1d38a7a7`；审计开始前工作区干净。写入时另有 §106.2 的并发改动，均非
  本任务所写；未触碰它们。
- 测试运行产生的 `.vitest/vitest-report.json` 为 vitest reporter 副产物（未纳入
  本任务交付，未提交）。
- 已查既有档案：本文件第一至第十一轮（尤其第八轮 D2 时间/暂停、第九轮只读页与
  导入、第十轮 `exportedAt`）、`docs/development.md` 第 175 / 217 / 218 / 219 /
  222 / 328 / 346 / 439 / 446 / 450 轮、`docs/design.md:496-506,1325-1345,15327-15420`、
  `docs/usage.md:160-175,275-302`，均未发现 D1–D7 与 B1–B7 的既有裁决。

## 一百零七、工作区并发修复与复核观察

Lead 在收到 §D1–D7 初步报告后于工作区做了并发修复（见 §106.2），方向与报告一致：

```text
D1  App.vue 新增 watch(settings.reduceMotion) 同步 documentElement.classList.toggle("reduce-motion")
    （保留原 app-shell 类；Teleport 层现被 html.reduce-motion * 覆盖）
D2  WelcomeView / SpiritRootReveal / WorldTransitionVeil 接 reducedMotionActive(settings.reduceMotion)
    并新增纯函数 ui/motionPrefs.ts
D3  App.vue 注册 onAudioKeydown：button/a/[role=button] 上 Enter/Space → unlockAudio + playSfx("click")
D4  audio.ts 接 notify + recordRuntimeDiagnostic；init 失败/startTone 失败都报一次
D5  SettingsView 触感主读数在 reduceMotion 时改为「开 · 减少动效中，触感暂关」
D6  FolioPageHeader aria-label：backLabel === "返回" 时只输出「返回」
D7  DesktopSpine 用 useMediaQuery("(pointer: fine)") 控制 shortcutHint 显示与 aria-label
```

复核 diff 发现两处修复副作用，已同时回报 Lead（本任务未改）：

1. **`WorldTransitionVeil.vue` 在减少动效分支提前 `return`，跳过了
   `playSfx("worldRise")`**。减少动效只该省视觉/2.8s 等待，不应静音；这与
   `uiLayering.spec` 的「世界越界有一声 —— 不许静默揭幕」承诺及 `docs/design.md`
   的越界音效判据相反。建议把 `playSfx("worldRise")` 放到 `reducedMotionActive`
   判断之前（或分支内也调用），只跳过 `rite` 的视觉停留。
2. **`audio.ts` 的 `audioFailureNotified` 只在 `init().then` 成功时复位**；
   `startTone()` 先失败（播一次 toast）→ 10s 冷却后重试成功 → 再次失败时不会再通知。
   低危；建议 `startTone` 的 `T.start()` 成功 `.then` 中也复位。

其余修复方向未见明显问题；但 `App.vue` 的 `onAudioKeydown` 目前对 `a` 链接也响应
Space（普通链接 Space 不激活），且未判 `e.repeat`，属于低危行为细节，可在补判据时
一起考虑。D1 修复保留 `.app-shell` 的 `reduce-motion` 类与新增 html 类并存，无功能
冲突；D4 新增的 `notify` 走 `core/notify`，与 `diag` 同步记录，符合既有端口模式。

## 一百零八、判据建议与遗留

1. **D1 判据**：真浏览器在 `settings.reduceMotion=true`、系统 no-preference 下打开
   弹窗、触发 rare toast，断言 `.modal-fade-enter-active` / `.modal-panel` /
   `.rare-flash` / toast 的计算 transition/animation 时长 ≤ 0.05s；或源码级判据
   断言 `reduce-motion` 类挂在 `html/body` 而不是仅 `.app-shell`，并保留现有
   `reduceMotionGlobalRule.spec`（它只守了 CSS 规则本身，没守作用域）。
2. **D2 判据**：纯函数 `reducedMotionActive(true/false)` 与媒体查询桩的单测；
   对 `SpiritRootReveal.show` / `WelcomeView.confirmStart` / `WorldTransitionVeil`
   在 reduce 下「跳过计时/立即给结果」的行为判据（注意 source-only 容易只认
   `reducedMotionActive` 字符串，要真断言计时器分支）；以及像 §102.2 的真浏览器
   节流测量。
3. **D3 判据**：真浏览器/事件层断言键盘 Enter/Space 激活按钮会调用音频解锁与点击音；
   或至少源码对账 `keydown` 监听同时接 `unlockAudio` 与 pointerdown 双路径；避免
   pointer+keyboard 重复计音（可在判据用例中比较一次 Enter 只触发一次 click 音）。
4. **D4 判据**：模拟 `init` 拒绝 / `T.start()` 拒绝，断言只发一次 warn toast、写一条
   diag、重试成功后标记复位；把「失败路径必须可观察」变成行为判据，而不是只查源码
   里有 `notify`。
5. **D5 判据**：把触感「是否实际生效」与设置页主读数抽同一纯函数（如
   `hapticEnabled(hapticsOn, reduceMotion)`），用表驱动断言四种组合的 value 文案与
   `pulseHaptics` enabled 一致；可同时把设置页 `v-if` note 的触发条件与主读数锁到
   同一个值。
6. **D6 判据**：真浏览器/模板断言所有 `back-label` 生成的 aria-label 不
   包含重复「返回」；或把 `aria-label` 的组装抽成纯函数（`返回` 前缀只加一次）并单测。
7. **D7 判据**：粗指针 1280/1100 场景断言 `.desktop-spine__lookup-key` 不渲染且
   aria-label 不含快捷键；可复用 `useMediaQuery` 桩在单测或 layout-check 的 touch
   context 里跑。
8. **边界收口建议**：B1 收窄 `isSaveOwnedKey` 的键域（或对 boot/notice/swSeen 显式
   放行）并补「导入后 boot 键仍在」判据；B2 让 `syncBootTheme` 走写盘闸或只读页禁改；
   B3 改文案或设置变更立即 flush；B4 先裁决「开包即隐」语义再改注释/spec/行为；
   B5 让 `aria-current` 与 `isCurrentResult` 共用判定；B6 决定事件数据是否允许双默认
   项、`默选` 只标实际选中项并校「奖励照拿」文案；B7 `configureAudio` 用有限数判断
   后再夹。
9. **遗留**：§107 的两个修复副作用；D1–D7 修复后需由 Lead 重建 `dist/` 并跑完整
   `layout-check` / `ui-smoke` 或至少定向真浏览器复核，再决定是否把对应判据入仓。

# 第十三轮：战斗 / 历练 / 秘境 / 突破 / 渡劫 读数与结算同源审计（基线 HEAD `b8c7b497`）

基线 HEAD `b8c7b497`（审计开始时工作区干净）。本轮只读：未改产品源码、未提交 git；
唯一仓库改动是本文件。所有 `file:line` 按基线 HEAD 引用；写入时工作区出现 Lead 的
并发修复（非本任务所写，见 §一百一十六 116.2）。真缺陷已先报 Lead；临时探针 spec
全部跑完即删（未入库、未保留）。

## 一百零九、结论摘要（第十三轮）

| 判定 | 数量 | 条目 |
| --- | ---: | --- |
| 真缺陷（新发现，已先报 Lead，基线实测） | 9 | D1 远征场间回血被 `healMult` 再折一次；D2 出行窗「打不打得过」忽略累计胜场/已靖；D3 出行窗整趟产出未乘期望胜场；D4 区域事件 `rewardMult` 未进整趟产出；D5 突破/渡劫失败弹窗「下一次突破仍需重新准备」恒真且大关不适用；D6 远征天道推演漏逐胜叠层；D7 异途契敌人层级 +1 未接离线与出行窗；D8 渡劫择日把今日劫型解法套给未来日；D9 渡劫择日 day 编号被预过滤重复天时压缩 |
| 新登记边界 / 观察 | 4 | B1 古墓 `eventMult=1.5` 无消费点；B2 战斗日志漏被动回血/吸血/溢疗成盾；B3 `CombatPanel` 超 100 行战报的回放终点/计数；B4 远征准备「启程」与虚界「再窥」的可点后拒 |
| 误报排除 / 已守复核 | 12 类 | 出行规模账、秘境预览/实战/战利/终层/逐出/弃境、秘境 healMult 边界、突破实扣与渡劫数学同源、结果弹窗、引气静养/面壁、战斗 stats 与日志伤害和、掉落漏斗与重复法宝折悟道、重复领取/失败回滚等 |

九条真缺陷的共同形状是**界面读数的装配点与结算输入不同源**：要么预估少乘一个
实际结算会乘的倍率（D1、D4、D6、D7），要么预估用了一套过时的输入状态（D2、D3、
D8、D9），要么弹窗文案的条件与结算分支不是同一件事（D5）。它们之所以没被既有
判据拦住，是因为既有 spec 每条只钉了「函数本身算得对」或「文案里有没有那句话」，
没有一条把**装配点的实参**和**结算点的实参**对在一起。

## 一百一十、口径与覆盖

```text
任务        第十三轮 UI 同源审计：战斗 / 历练 / 秘境 / 远征 / 突破 / 渡劫 读数与结算
历练        core/{exploration,explorationPlan,tripViability,loot,regionEvent,offline}.ts
            views/AdventureView.vue、components/adventure/{CombatPanel,BattleIntelPanel,SecretRealmCard}.vue
            stores/adventure.ts、ui/{adventureText,exploreModeText}.ts
秘境        core/secretRealm.ts、data/secretRealms.ts、SecretRealmCard.vue
远征        core/{expedition,gauntlet,daoDepth,endgameService}.ts、data/endgame.ts
            components/celestial/ExpeditionPanel.vue、views/CelestialView.vue
突破 / 渡劫  core/{breakthrough,tribulationDecision,earlyGameService,linggenAffinity,weather,qiRepair,faceWall}.ts
            components/cultivation/{BreakthroughCard,TribulationPanel,BreakthroughResultDialog}.vue
            ui/{heavenInsightPreview,heavenInsightPreview 等}.ts、views/CultivationView.vue
战斗        core/{combat,battleAnalysis,formulas}.ts、ui/{combatChips,combatLogTone}.ts
            CombatPanel.vue / BattleIntelPanel.vue
奖励与掉落   core/{loot,eventEngine,offline,secretRealm,expedition}.ts、stores/{inventory,resources}.ts
参考档案    第四 ~ 第十二轮本文件、docs/design.md:4599-4680、14180-14240、docs/development.md:8890-8960、
            21135-21175、docs/verification/property-tests.md:2750-2830、invariants.md:428,536,881,2210,2293
```

覆盖的既有判据（本轮实跑）：`tripViability.spec`、`explorationPlan.spec`、
`exploration.spec`、`exploreModes.spec`、`secretRealm.spec`、`secretRealmHealScope.spec`、
`secretRealmCostScaling.spec`、`expedition.spec`、`expeditionPrep.spec`、
`breakthroughFlow.spec`、`breakthroughNext.spec`、`breakthroughCost.spec`、
`breakthroughRateCap.spec`、`combat.spec`、`combatLogEvents.spec`、`battleAnalysis.spec`、
`battleStatsDisplay.spec`、`ui/tribulationWaitPayoff.spec`、`ui/breakthroughFailInjury.spec`、
`regionEvent.spec`、`phase31LinkAudit.spec`、`trialEncounterBind.spec`、
`lifeTrialService.spec`、`loot.spec`、`engineDropsParity.spec`、`engineSettlementParity.spec`、
`adventureRewardLine.spec`、`adventurePreviewCaveat.spec`。

## 一百一十一、审计表

`判定` 列：真缺陷 / 边界 / 已守 / 观察。行号按基线 HEAD `b8c7b497`。

| # | 范围 / 动作 | 源码位置 | 承诺 / 实测对照 | 判定与结论 |
| ---: | --- | --- | --- | --- |
| 1 | 出行窗规模账：时长、场次、际遇 | `core/explorationPlan.ts:57-95`、`AdventureView.vue:1620-1642` | `encountersIn = floor(时长×speed/间隔)`；`events = round(encounters×chance)`；`battles+events=encounters`；四档严格递增（`explorationPlan.spec` 16 条） | 已守 |
| 2 | 出行窗期望产出（不含事件倍率时） | `core/loot.ts:416-563`、`AdventureView.vue:1655-1671` | 材料/装备/丹药三处 `expected*` 与 `afterWin` 的人 `dropEntriesFor` 同表；`rewardMult` 一致时逐项对上 | 已守（事件日见 D4） |
| 3 | 出行窗「收益 ×N · 敌势 ×N」来源 | `AdventureView.vue:1556-1578,1680-1709`、layout-check 妖潮场景 | `rewardTotal = 档位×事件`、`dangerTotal = 档位×灵兽×事件`；真渲染验妖潮日报 ×1.2（layout-check） | 已守（但整趟产出未跟，见 D4） |
| 4 | 出行窗「打不打得过」算术与文案分档 | `core/tripViability.ts:113-235,246-289` | p=0→期望胜场 0、排到 1 场；p=1→plan；三档文本（必败/首领必败/打满/多半走不完）由 `expectedWins/surviveChance` 读 | 算术与分档已守 |
| 5 | 出行窗首领门槛 | `core/tripViability.ts:153,265-271`、`core/exploration.ts:383-384`、`CombatPanel.vue:586` | 窗里固定「第 10 胜出首领」；实际 `winsUntilRegionBoss(regionWins, cleared)`；已靖为 null、累计 10 胜时下一战即首领；CombatPanel 读的是实际值 | **真缺陷 D2** |
| 6 | 出行窗「整趟约 N 件」乘子 | `core/tripViability.ts:82-86`、`ui/exploreModeText.ts:198-207`、`AdventureView.vue:1645-1671` | 文档与提交声称乘子必须是期望胜场；`expectedWins/retention` 全仓无 UI 消费；`exploreModeRow` 恒乘 `plan.battles`。弱号 p=0 仍印「整趟约 装备 40.9 件…」 | **真缺陷 D3** |
| 7 | 区域事件 `rewardMult` 进整趟产出 | `AdventureView.vue:1655-1670`、`core/exploration.ts:462-465` | 收益格已报妖潮 ×1.2；实际 `afterWin` 吃 `mode×regReward`；三处 `expected*` 只传档位倍率，少报 10–20% | **真缺陷 D4** |
| 8 | 异途契敌人层级 +1 | `core/lifeTrialService.ts:52-54`、`core/exploration.ts:421`、`core/offline.ts:504,543`、`AdventureView.vue:1612` | 在线 `runBattle` 加 `lifeTrialEnemyTierBonus()`；离线小怪/首领与出行窗 `tripFoeSnaps` 都用 `region.tier` 原值 | **真缺陷 D7** |
| 9 | 区域事件 `eventMult`（事件率修正） | `core/regionEvent.ts:40,53,66`、`core/exploration.ts:616-621`、`phase31LinkAudit.spec.ts:143-146` | 古墓开启 `eventMult=1.5`；全仓无消费点；激活古墓后 `exploreEventChance` 前后同为 0.176 | **边界 B1** |
| 10 | 战斗后会话账与收尾回执 | `core/exploration.ts:197-252,454-481`、`ui/adventureText.ts:23-91` | session 的灵石/修为/悟道/拾获/尘取 `afterWin` 真实入账与连胜赏格；`stopExploration` 的 `lastTrip` 同源；`exploration.spec` 27 条 | 已守 |
| 11 | 收兵二段确认与「算不算一趟」 | `CombatPanel.vue:515-545`、`core/exploration.ts:202` | `leaveAskText` 从 `EXPLORE_TRIP_MIN_BATTLES` 现算，与 `track("explores")` 门槛同数；有真浏览器既有门 | 已守 |
| 12 | 历练的体力 / 次数门槛 | 全仓 grep `stamina` / `energy` / 历练次数 | 本作不存在体力或历练次数门槛；只有已殁、闭关、在途、路线/已靖四类门，均在 `startExploration` 与 `chooseMode` 报因 | 观察（无此机制，非缺口） |
| 13 | 秘境入界门槛、代价与「尚差」 | `core/secretRealm.ts:139-185`、`SecretRealmCard.vue:246-289`、`secretRealmCostScaling.spec` | `canPay` / `payText` / `entryCostOf` 与 `enterSecretRealm` 共用同一代价函数；灵石按 tier、道源按 `daoSourceCostAt` 抬；付不起报差额且不落状态 | 已守 |
| 14 | 秘境预览与实战同源（敌/层规则/携带气血） | `core/secretRealm.ts:301-356,359-373`、`SecretRealmCard.vue:62-105` | 入/再入时定档 `state.foe`；`layerRules = min(本境 startCap, carried)`；预览与实战同 `state.foe`、同 `rules`；预览用局部随机流不耗实战骰子 | 已守 |
| 15 | 秘境战利 / 终层奖励 / 逐出文案 | `core/secretRealm.ts:276-290,376-422`、`SecretRealmCard.vue:90-110` | 预览 `secretLayerReward(tier, layer, def.rewardMult)` 与实发同函数；终层悟道 `SECRET_FINAL_WUDAO`、逐出 `SECRET_MAX_LOSSES` 现算；`lossesLeft` 与 `fightSecretLayer` 同式 | 已守 |
| 16 | 秘境「战内禁疗」vs 层间回血 | `core/secretRealm.ts:330-334,393,420`、`secretRealmHealScope.spec` | `rules.healMult` 只乘 `healSelf`；层间 `healBetweenPct` 不乘；四个禁疗 desc 已点明「战内」 | 已守 |
| 17 | 秘境重复进入 / 终层清空 / 弃境 | `core/secretRealm.ts:183-185,383-391,425-428` | 已在境中拒绝；终层胜后 `setSecretRealm(null)`；再调 `fightSecretLayer` 返回 null；弃境清状态而战利不退 | 已守 |
| 18 | 远征入界扣费与不足拒绝 | `core/expedition.ts:372-376`、`expedition.spec` | 扣的正是 `world.entryCost`；道源不足拒绝且不记账；`addDaoSource` 为 0 时不开船 | 已守 |
| 19 | 远征规则同源（道途×世界×契约×门×节点） | `core/expedition.ts:162-186`、`expeditionRules` 弃用点、`qimenGateFuzz` | 实战 `fightStep`、预览 `previewFight`、`forecastExpedition` 与 `expedition.spec` 共用 `expeditionRules`；门/节点覆盖顺序同一链 | 已守 |
| 20 | 天机透视（单场预览） | `core/expedition.ts:540-620`、`expeditionPrep.spec` | `withCarriedHp` 将残血带入；`runSnap` 吃封印与逐胜叠层；`previewRngFor` 局部流不推进实战；赤炎天/血契预警已报出 | 已守 |
| 21 | 远征场间回血 × `healMult` | `core/expedition.ts:304-307`、`core/gauntlet.ts:375`、`docs/verification/property-tests.md:2757-2820` | 实际 `carriedHpPct = min(startCap, hp + healBetween × healMult)`；`runGauntlet`（推演/平衡门）与秘境都不乘；提交 `7feb5e0c` 明言已回滚；种子 1 实测赤炎天 hp 0.292791→0.617791（应 0.792791），血契→0.292791 | **真缺陷 D1** |
| 22 | 远征天道推演逐胜叠层 | `core/expedition.ts:764-829`、`explore.ts:143-149,328`、`challenge.ts:172` | 实战 `runSnap` 加 `perWinModsOf(daoPath) × winStacks`；`forecastExpedition` 两处 `runGauntlet` 的 opts 无 `perWinPlayerMods`；赤炎天剑道 0.625→0.875、4★→5★ | **真缺陷 D6** |
| 23 | 远征沿途道源 / 破界底赏 / 契约 / 星象 / 速战赏 | `core/expedition.ts:208-264,328-332`、`ExpeditionPanel.vue:120-185,540-600` | `settle = floor((rewardDaoSource + bonus) × pact.sourceMult × (1+speedBonus) × starFavor)`；星象只 starTied 世界且夹 [1,1.25]；面板/预告同源 | 已守 |
| 24 | 远征失败 / 契约违例 / 中道而返 | `core/expedition.ts:270-340,430-436`、`ExpeditionPanel.vue` | 首战败/契约违例/界主败都清 `worldRun` 并记痕；中道不退并提示沿途道源尽失；`lost`/`pactBroken` 返回 reward 0 | 已守 |
| 25 | 远征按钮禁用与原因 | `ExpeditionPanel.vue:205-310,540-570`、`core/expedition.ts:359-376,707-720` | 在途/道源短置灰并报「尚差」；未择道途时「启程」仍亮、点后 toast 拒；虚界在途时「再窥」仍亮、点后 toast 拒 | **边界 B4**（低危） |
| 26 | 破境门槛与实扣灵气 | `core/breakthrough.ts:237-275,351-362`、`breakthroughFlow.spec` | `breakthroughInfo().ready/reason/qiCost` 与尝试分支同一判定；尝试先扣 `qiCost`；不足/修为未满不扣一分 | 已守 |
| 27 | 小进阶成功率、封顶、准备与天时 | `core/breakthrough.ts:243-263`、`BreakthroughCard.vue:36-117,325-375` | rateRaw/rate/rateOverflow 计算与 `BT_MAX_RATE` 同源；准备加成仅在 ready 时并入；天时也进破境幕；`expectedTries` 读同 rate | 已守 |
| 28 | 失败代价：修为折损 / 重伤 / 渡劫跬步 | `core/breakthrough.ts:444-500`、`BreakthroughCard.vue:205-230` | `breakthroughFailLoss(refund)` 与结算同一乘法；`loseExpPct` 实扣；`injury` buff 与文案的时长/词条同源；`sparedByHeritage` 与扣修为同值 | 已守（除 D5） |
| 29 | 突破失败弹窗「下一次突破仍需重新准备」 | `core/breakthrough.ts:372-383,471,494`、`BreakthroughCard.vue:285-300`、`docs/design.md:14192` | `prepUsed = !breakthroughPrepState().ready` 恒真；静坐未就绪失败后 prep 仍 sitting；渡劫分支从不 `consumeBreakthroughPrep` 且大关隐藏准备区；四种情形都印该句 | **真缺陷 D5** |
| 30 | 渡劫预览与结算数学同源 | `core/tribulationDecision.ts`、`core/breakthrough.ts:288-340`、`TribulationPanel.vue` | 共享 `sustainScore/guardScore/settlementResist/waveDamage/tribReduction/tribLowHpReduction/statFoldAt/currentTribulationRelief`；`runTribulation` 用 `targetMajor`、`todayWeather(targetMajor)`、`currentStatGuard`；劫型由结算回传、弹窗不重掷 | 已守 |
| 31 | 渡劫结果弹窗 | `BreakthroughResultDialog.vue`、`core/breakthrough.ts:385-512` | 成功 / 失败标题、印面、大境 lore、劫相 `kind`、战报 `tribulationLog`、`nextStep` 均来自同一 `view`；第 10 轮 D4「失败印 X→X」修复复核仍在 | 已守（D5 除外） |
| 32 | 渡劫「等一天值不值」未来日解法通道 | `BreakthroughCard.vue:496-508`、`ui/heavenInsightPreview.ts:176-238` | 调用方取今日劫型 `kind` 的 `currentTribulationRelief` 传给全部未来日；未来日劫型变则解法通道变；实测明日「中等 55.04%」实为「可渡 64.72%」，最优日从第 2 天错成第 4 天 | **真缺陷 D8** |
| 33 | 渡劫「等一天值不值」day 编号 / 视野 | `BreakthroughCard.vue:497-500`、`ui/heavenInsightPreview.ts:211-235` | 调用方先滤掉全部与今日同名的天时，函数再按过滤后下标 +1；重复天时后的日子报早；实测第 5 天的 lingyu 报成第 3 天，horizonDays 4 | **真缺陷 D9** |
| 34 | 引气静养 / 面壁破执 | `core/qiRepair.ts`、`core/faceWall.ts`、`CultivationView.vue:290-350` | `qiRepairView` 与 `repairWithQi` 共用 `isInjured`/`qiRepairCost`；`faceWallView` 与 `faceWallWithQi` 共用 `faceWallCost`；档位由 `faceWallRewardFor(heartDemonSpan())` 同源现算；差额/ETA 现算 | 已守 |
| 35 | 战斗伤害、护盾、治疗、状态与结果同源 | `core/combat.ts:260-810`、`core/battleAnalysis.ts:216-320`、`CombatPanel.vue` | `CombatResult.stats` 由同一 `applyDamage/healSelf/gainShield` 累加；日志伤害行合计与 `stats.dealt/taken` 同源；`battleDataRows` 全读 `result.stats`；`combatLogEvents.spec`、`battleAnalysis.spec` 绿 | 已守（静默回血见 B2） |
| 36 | 战斗日志漏被动回血 / 吸血 / 溢疗成盾 | `core/combat.ts:368-385,496-500,563-566` | 50 回合 regen 0.05 + lifesteal 0.3 对局：`stats.player.healed≈2087`、102 行日志中 0 行治疗/回血；`overhealShield` 与枯泽削盾同样不落字；与同文件 690 行自述纪律不一致 | **边界 B2** |
| 37 | 超 100 行战报的回放终点与计数 | `CombatPanel.vue:430-433,445,764` | 上述 50 回合对局实际产生 102 行；`displayed` 到 100 时 `playbackDone` 即 true，`跳过播放` 消失、标题停在 `100 / 100 行`，而定时器仍继续播第 101–102 行 | **边界 B3** |
| 38 | 掉落回执与唯一漏斗 | `core/loot.ts:156-260,416-563`、`engineDropsParity.spec`、`engineSettlementParity.spec` | 装备只走 `EQUIP_INTAKE`；灵石取 `STONE_SETTLEMENT` 实际入账；残页/丹药/法宝与重复法宝折悟道同回执；尘按折算实发；`DropSummary` 各字段与行囊/资源账同源 | 已守 |
| 39 | 奖励重复领取 / 失败回滚 | `core/secretRealm.ts:183-185,383-391`、`core/expedition.ts:372-376,707-720`、`core/loot.ts` | 秘境已在不可重入、终层清空后再调用 null；远征在途拒/虚界失败退款/挑战变数先验后扣；`acquireEquipment(keepExactly)` 满包失败由调用方退款；本轮未发现新的重复领取或回滚缺口 | 已守 |
| 40 | 「拾获」件数口径 | `core/loot.ts:61,594-629`、`engineDropsParity.spec:337`、`eventEngine.spec:167,299` | 按命中/堆叠计：残页×4 记 1 件、重复法宝记 0 件、自动回收装备仍计 1 件（与离线/事件同口径），既有判据钉死 | 已守（口径，非缺陷） |

## 一百一十二、真缺陷（D1–D9，基线实测）

### 112.1 D1 远征场间回血被 `healMult` 再折一次：血契实战封死场间回血

**实现。** `fightStep` 结算下一场携带气血时：

```ts
// src/core/expedition.ts:304-307（基线）
carriedHpPct: Math.min(
  startCap,
  result.playerHpPct + world.healBetweenPct * (baseRules?.healMult ?? 1),
),
```

**同一概念的其他三处口径。**

- `core/gauntlet.ts:375`（`forecastExpedition`、试炼、天道变数、忆战、重写、挑战与
  平衡审计全走它）：`carried = Math.min(startCap, result.playerHpPct + healBetweenPct)`，
  **不乘** `rules.healMult`。
- `core/secretRealm.ts:393,420`：层间回血同样**不乘** `rules.healMult`；
  `secretRealmHealScope.spec` 明文把两条机制分开：`rules.healMult` 是战斗之内的
  每一口治疗，`healBetweenPct` 是层间回血。
- `docs/verification/property-tests.md:2757-2820` 与 `invariants.md:2293`
  记录并证明「`healMult` 全仓唯一消费点是 `core/combat.ts` 的 `healSelf`」。
- 提交 `7feb5e0c` 的 message 明写：「血契 #1（场间回血乘 healMult）已试并回滚：
  实测令赤炎天可行流派从 ≥3 掉到 1-2、血契×赤炎天无解，踩 balance 护栏……
  证血契不封场间回血是设计平衡，卡面『一切治疗无效』偏强属文案口径，暂不改。」
  该提交的 diff 却把 `* (baseRules?.healMult ?? 1)` 留在了 `fightStep`。

**实测（R1，真 Pinia + `startWorldExpedition`，全局 rng 钉 seed=1）。**

```text
场景：赤炎天 / 真仙(major=9, sub=9) / 5 件细品 tier20 / 剑道 / 入界价照扣
无契：  首战胜后 hpLeftPct 0.2927908447327953
        实际 carriedHpPct 0.6177908447327953  (= hp + 0.5 × 0.65)
        按设计/推演应为    0.7927908447327954  (= hp + 0.5)
血契：  首战胜后 hpLeftPct 0.2927908447327953
        实际 carriedHpPct 0.2927908447327953  (= hp，场间回血被 healMult=0 吃光)
        按设计/推演应为    0.7927908447327954
```

**影响。** 实战远征比「天道推演（`forecastExpedition`）」「试炼/变数推演」与全部
平衡门更严：赤炎天、星陨天、无生天（healMult 0.65/0.75/0.3）等世界场间恢复被
二次折减；血契在实战中出现「场间回血也被封」这一本应被回滚的效果，且不会被任何
现有 spec 发现（它们都跑 `runGauntlet`，不跑 `fightStep`）。

**修复建议（本任务只报告）。** 把 `expedition.ts:306` 回滚成
`result.playerHpPct + world.healBetweenPct`，与 `gauntlet.ts:375`、秘境和
property-tests 的已证口径对齐；补一条「真 `fightStep` 的 `carriedHpPct` 等于
同状态 `runGauntlet` 的场间携带」行为判据（覆盖 healMult≠1 与血契）。

### 112.2 D2 历练出行窗的「打不打得过」忽略累计胜场与已靖状态

**实现。** `tripViability.simulateTrip` 固定按「**本趟**第 10 胜出首领」模拟：

```ts
// core/tripViability.ts:153
const isBoss = bossRate !== null && !bossSeen && wins + 1 === EXPLORE_BOSS_AFTER_WINS;
// core/tripViability.ts:265-271
if (v.bossWinRate !== null && v.bossWinRate <= 0.05 &&
    v.expectedWins <= EXPLORE_BOSS_AFTER_WINS)
  return `单场 ${pct}% · 打不过此地之主 · 攒到第 ${EXPLORE_BOSS_AFTER_WINS} 胜就断`;
```

而实际战斗的门槛是**地界累计胜场**与**是否已靖**，且同一屏的 CombatPanel 读的
也是后者：

```ts
// core/exploration.ts:383-384
const bossDue =
  winsUntilRegionBoss(adventure.winsIn(region.id), adventure.cleared.includes(region.id)) === 0;
// components/adventure/CombatPanel.vue:586
return winsUntilRegionBoss(adventure.winsIn(r.id), adventure.cleared.includes(r.id));
```

`AdventureView.vue:1645-1651` 调 `tripViability` 时也没有把 `regionWins`/`cleared`
或「首领还差几胜」传进去；`tripFoeSnaps` 对任何地界都无条件构造 `boss` 快照。

**实测（R2，真 Pinia `useAdventureStore` + `winsUntilRegionBoss` + `tripViability`）。**

```text
场景：strong 玩家（小怪全胜）、boss 必败、plannedBattles=124
regionWins=10、cleared=false：
  实际 winsUntilRegionBoss = 0      （下一战即首领；CombatPanel 会写「下一战即是首领」）
  出行窗 tripViability      = expectedWins 9 / blocker "boss"
  tripViabilityText         = 单场 100% · 打不过此地之主 · 攒到第 10 胜就断
regionWins=10、cleared=true：
  实际 winsUntilRegionBoss = null   （已靖，不再有首领；可回刷杂兵/拾遗）
  出行窗仍报同一句 + 仍按首领会断在 9 胜
```

**影响。** 已靖地界（每日挂机最常去的地方）被出行窗告知「打不过此地之主」，而
实际根本没有首领；累计胜场已满 10（下一战就是首领）的地界，出行窗却仍说「攒到
第 10 胜就断」，让准备就绪的玩家误以为还有 9 胜缓冲。这是 **D3 之外**的错误：
即便 D3 把乘子改成 expectedWins（期望胜场），首领门槛错了，expectedWins 与三档
文案仍然错。

**修复建议。** 给 `tripViability` 传入 `regionWins`/`cleared`（或直接传
`winsUntilRegionBoss` 的剩余值 `remaining`，null=无首领），用
`remaining === null ? 无首领 : 本趟赢满 remaining 场后下一战为首领` 逐场推进；
文案里的「第 N 胜」改为「再赢 N 胜」或按实际 remaining 现算；`AdventureView`
的 `boss` 快照只在未靖时传。补两条判据：已靖无首领、累计 10 胜时下一战即首领。

### 112.3 D3 出行窗「整趟约 N 件」仍是计划场次的数，没有乘期望胜场 / `retention`

**承诺。** `docs/design.md:4599-4680` 与提交 `8cc016ae` 声称已修掉这个谎：

```text
第三版还顺带修掉一个更隐蔽的错:掉落只在胜局结算(afterWin),故「整趟约 N 件」的
乘子必须是期望胜场,不是期望场次。p=0 时前者是 0、后者是 1 —— 拿错那个,
就会印出「打不过,但整趟约能拿 N 件」—— 正是这一轮要修的那个谎。
```

`core/tripViability.ts:75-86` 也写着 `expectedWins` 才是「整趟约 N 件」的正确乘子、
`retention = expectedWins / plannedBattles` 是真值折算系数。

**实现。** `tripViability.expectedWins` / `retention` 在整个 `src/` 中除了
`tripViability.ts` 自己，**没有任何消费者**（grep 验证）。出行窗仍把 `plan.battles`
传进 `exploreModeRow`：

```ts
// ui/exploreModeText.ts:198-207（基线）
materialsPerTrip: countText(input.materialsPerBattle * plan.battles),
equipPerTrip: perTrip(input.equipBattlesPerPiece, plan.battles),
pillPerTrip: perTrip(input.pillBattlesPerPiece, plan.battles),
```

而 `AdventureView.vue:1645-1671` 只把 `viabilityText` 传下去，`expectedWins` 没传。

**实测（R3，纯函数 `exploreTripPlan` + `tripViability` + `exploreModeRow`）。**

```text
plan = exploreTripPlan({ mode:"normal", petId:null, mods:{}, eventChance:0.1 })
       → battles 135
weak 玩家（p=0）：expectedWins 0 / retention 0 / blocker "mob"
viabilityText = 单场必败 · 整趟会在第一场结束
同卡 haulParts = 整趟约 · 装备 40.9 件 · 丹药 10.8 枚 · 材料 230 件
```

**影响。** 新号在「必败」档看到的「单场必败 · 整趟会在第一场结束」与上方
「整趟约 · 装备 40.9 件…」仍在同一张卡上打架；「多半走不完」档的产出也没有按
期望胜场打折，玩家会高估这一档的收益（高估幅度随生存率下降可达数倍）。

**修复建议。** 把 `expectedWins`（或 `retention`）传入 `exploreModeRow` 并让
`materialsPerTrip/equipPerTrip/pillPerTrip/equipOverflow` 都改用 `expectedWins`
（缺省退回 `plan.battles` 以兼容既有纯函数用例）；若产品想保留「全胜前提的计划产出」
文案，需明确改措辞（如「全胜时约」）而不是继续写「整趟约」。补判据：p=0 时三项
产出均为 0 / 「—」；p=1 时等于计划值；「多半走不完」时产出与 `expectedWins` 同乘。

### 112.4 D4 区域事件的 `rewardMult` 只进了「收益 ×N」格，没进整趟产出

**实现。** 出行窗里收益格已按上轮（第 392 轮）修成「档位 × 区域事件」：

```ts
// AdventureView.vue:1556-1578 rewardLineFor（基线）
return { total: Number((modeMult * evMult).toFixed(2)) };
```

但三处整趟期望仍只传档位倍率：

```ts
// AdventureView.vue:1655-1670（基线）
materialsPerBattle: expectedMaterialsPerBattle({
  ...,
  rewardMult: EXPLORE_MODES[m.id].rewardMult,   // ← 少了 regReward
  ...
}),
equipBattlesPerPiece: expectedEquipmentBattlesPerPiece({
  ...,
  rewardMult: EXPLORE_MODES[m.id].rewardMult,   // ← 少了 regReward
}),
pillBattlesPerPiece: expectedPillBattlesPerPiece({
  ...,
  rewardMult: EXPLORE_MODES[m.id].rewardMult,   // ← 少了 regReward
}),
```

实际结算与离线结算都乘了区域事件：

```ts
// core/exploration.ts:462-465（在线）
const regReward = regEv ? (regionEventDef(regEv.eventId)?.rewardMult ?? 1) : 1;
const drops = afterWin(region, modeDef.rewardMult * regReward, ...);
// core/offline.ts:508-627（离线）同样有 modeDef.rewardMult * regionEventReward
```

**实测（R4，纯函数 `regionEventDef` + `expected*`）。**

```text
事件：妖潮 rewardMult = 1.2（寻常游历）
rewardTotal（界面已报）= 1.2
materialsPerBattle   无事件 1.7 → 含事件应 2.0
equipBattlesPerPiece 无事件 3.3 → 含事件应 2.8（每件需场次更少 = 更多件）
pillBattlesPerPiece  无事件 12.5 → 含事件应 10.4
```

**影响。** 妖潮日/古墓日/商队遇袭日，同一张卡上一行写「收益 ×1.2」、下一行整趟
产出仍按 ×1.0 印；与上轮「危险摊了收益没摊」是同一条纪律的反面（这次收益格摊了，
产出格没摊）。`layout-check` 的妖潮场景只断言 `rewardTotal` 与 `> 档位倍率`，
不核整趟产出，所以不红。

**修复建议。** 用 `rewardTotal`（或 `EXPLORE_MODES[m.id].rewardMult * evRewardMult`）
传给三处 `expected*`；补判据在妖潮/古墓下核材料、装备、丹药期望随事件倍率同比例
变化（注意 `expectedMaterialsPerBattle` 会把各概率钳到 1，倍率很高时非线性）。

### 112.5 D5 突破 / 渡劫失败弹窗的「下一次突破仍需重新准备」恒真，且渡劫不适用

**实现。** `attemptBreakthrough` 只在**非渡劫**分支消费准备：

```ts
// core/breakthrough.ts:372-383（基线）
if (info.needTribulation) {
  const result = runTribulation(player.major + 1);
  ...
} else {
  consumeBreakthroughPrep();   // ← 仅此处消费
  success = rng.chance(info.rate);
}
...
// core/breakthrough.ts:471（基线）
const prepUsed = !breakthroughPrepState().ready;
...
// core/breakthrough.ts:494
if (prepUsed) parts.push("下一次突破仍需重新准备");
```

`consumeBreakthroughPrep()` 消费后就绪态必为空；未做准备的玩家 `ready` 也是
false；静坐未满 3 分钟时 `ready` 也是 false。因此 `prepUsed` 在**所有失败路径
恒为 true**。而渡劫（大关）不但不消费准备，`BreakthroughCard` 在大关还整段隐藏
准备区（`v-if="!btInfo.needTribulation"`），准备加成从不参与 `runTribulation`。
`docs/design.md:14192` 把「渡劫失败……取走准备加成……三句都对」当成既成事实，
与实现不符。

**实测（R5，真 Pinia + `attemptBreakthrough`，固定 rng 强制失败）。**

```text
① 小境界失败、从未准备（prepBefore.ready=false，prepAfter.ready=false）：
   nextStep = 修为折损 18% · 伤势 2分30秒 —— 修炼速度 -50% · 攻击 -20% · 防御 -20% · 下一次突破仍需重新准备
② 小境界失败、准备就绪（prepBefore.ready=true, bonus=0.08）：
   prepAfter.ready=false；nextStep 同上（这一支确实被取走）
③ 小境界失败、静坐未就绪（prepAfter = sitting:true, remainingSec=1000）：
   准备**没有被取走**，nextStep 仍写「下一次突破仍需重新准备」
④ 渡劫失败（needTribulation=true，从未准备）：
   nextStep 同上，含「下一次突破仍需重新准备」——但大关不读准备、也不让准备
```

**影响。** 玩家在失败屏（全屏弹窗盖住修行页）被要求「重新准备」：

- 从未准备过的人会以为刚刚白丢了一份准备；
- 静坐中失败的人明明还挂着准备，却被催去重新准备；
- 渡劫失败的人按提示去准备，回到大关页却根本找不到准备入口，准备对下一次
  渡劫也毫无作用。

**修复建议。** 在消费前取 `prepUsed = info.prep.ready`（或取
`consumeBreakthroughPrep()` 的返回值），只在本支真正消费、或至少在
`!info.needTribulation` 时才附这句；大关的 `nextStep` 换成与渡劫相关的下一步
（如补抗性/等天时/备丹药），或留空。同步修正 `docs/design.md:14192` 与
`breakthroughNext.spec` 的「三件都报了」口径。

### 112.6 D6 远征「天道推演」漏掉剑道 / 杀伐道逐胜叠层

**实现。** 实战远征的玩家快照每胜叠一层：

```ts
// core/expedition.ts:143-149
function runSnap(run: WorldRunState): CombatantSnap {
  ...
  const perWin = perWinModsOf(useEndgameStore().daoPath);
  if (perWin && run.winStacks > 0) mods = stackedMods(mods, perWin, run.winStacks);
  ...
}
// core/expedition.ts:275,328
const result = resolveCombat(runSnap(run), foe, rng, fightRules);
...
next.winStacks += 1;
```

天道推演 `forecastExpedition` 的两处 `runGauntlet`（基线 807、829 行）：
`opts` 只有 `endHp80` 时的 `minHpAfterFight`，**没有** `perWinPlayerMods`：

```ts
// core/expedition.ts:767（基线）
const opts = pact?.special === "endHp80" ? { minHpAfterFight: PACT_END_HP_FLOOR } : {};
// :807 / :829
runGauntlet(snap, playerFoes, rules, world.healBetweenPct, playerRng, opts)
runGauntlet(styleSnap, simFoes, rules, world.healBetweenPct, styleRng, opts)
```

作为对照，`challenge.ts:172` 与 `endgameService.ts:374-385`（重写/试炼）都传了
`perWinPlayerMods: perWinModsOf(endgame.daoPath)`。同一局内的单场预览
`previewFight` 走 `runSnap(run)`，反而**会**计入叠层 —— 同一趟远征，准备窗的
「天道推演」与战中的「天机」对同一构筑给出两套口径。

**实测（R6，真 Pinia，赤炎天 / 真仙 / 7 件细品 tier20 / 剑道 / 无契约）。**

```text
forecastExpedition("chiyan", null)（基线）
  → difficulty "略占上风" · stars "★★★★☆" · viableStyles 4
同输入、同种子（seedBase = id.length×1009 + name.length×7），按 forecast 自己
的 8 次 runGauntlet 推演：
  无 perWinPlayerMods → 0.625
  有 SWORD_PER_WIN    → 0.875
0.875 应对应 difficulty "稳操胜券"、stars "★★★★★"
```

其他档位（探针扫到的命中）：万刃天/真仙/9 件 heaven tier22 0→0.5；万刃天/
major10/9 件 heaven tier22 0→0.875；万刃天/major12/9 件 divine tier20 0.125→0.75。
即剑道/杀伐道玩家在天道推演里被系统性低报，高难界整档翻转。

**修复建议。** 在 `forecastExpedition` 的 `runGauntlet` 传入
`perWinPlayerMods: perWinModsOf(endgame.daoPath)`。需要留意「预计可行流派」那组
是否该吃玩家道途（见 §一百一十六 116.2 的并发修复观察）；至少「当前构筑相性/
此行 difficulty/stars」这组必须与实战同源，并补一条「forecast 的推演与真
`fightStep` 在剑道/杀伐道逐胜叠层下同向」的判据。

### 112.7 D7 逆旅契「异途契」的敌人层级 +1 只在在线战斗生效

**实现。** 异途契（`data/lifeTrials.ts:217-224`，42 道果）承诺
「本世每场敌人层级 +1 —— 平时遇不到的东西」，机制字段
`extraEnemyTier: 1` 经 `lifeTrialEnemyTierBonus()` 读。全仓唯一消费点只有在线
`runBattle`：

```ts
// core/exploration.ts:421
const enemyTier = region.tier + lifeTrialEnemyTierBonus();
const eSnap = makeEnemySnap(eDef, enemyTier, dangerFactor, foeOrigin);
```

而离线结算（分别对应首领战与普通战）与出行窗的敌情预估都直接传 `region.tier`：

```ts
// core/offline.ts:504 / :543
makeEnemySnap(foe, region.tier, dangerFactor, foeOrigin)
makeEnemySnap(mobDef, region.tier, dangerFactor, foeOrigin)
// views/AdventureView.vue:1612（tripFoeSnaps）
.map((def) => makeEnemySnap(def, region.tier, dangerFactor, foeOrigin));
```

`core/exploration.ts:348` 的 `explorationRules` 已经包含
`lifeTrialRules()`，所以其他逆旅契的战斗规则离线会生效，唯独「换敌人层级」
这一项在离线与预估都漏了。

**实测（R7，真 Pinia + 源码对账）。**

```text
tr_yu（异途契）：
  activeLifeTrial().ruleText = 本世每场敌人层级 +1 —— 平时遇不到的东西
  lifeTrialEnemyTierBonus() = 1
  赤目野狼：region.tier=1 时 base atk 11.772 / maxHp 132.435
            tier+1 时 boosted atk 17.989 / maxHp 202.378
  源码：offline.ts 无 lifeTrialEnemyTierBonus；AdventureView.vue 无；
        exploration.ts 有（仅 :421 一处）
```

**影响。** 签了异途契的玩家在线挨 +1 层敌人，关掉页面挂机的整段离线结算按原层
敌人算，离线成了绕过契约惩罚的漏洞；出行窗「打不打得过」与整趟产出也按更弱的
敌人预估。由于离线占本作最大时段，这条契约的「纯逆境」定价明显落空。

**修复建议。** 抽一个唯一入口 `enemyTierFor(region)`（或给三处 `makeEnemySnap`
统一传 `region.tier + lifeTrialEnemyTierBonus()`），把离线首领/小怪与
`tripFoeSnaps` 接上；补判据：`tr_yu` 下离线胜率与出行窗敌群的 tier 都随
`extraEnemyTier` 抬高，且在线与离线同源。

### 112.8 D8 渡劫「等一天值不值」把今日劫型的灵根解法套给所有未来日

**实现。** 破境卡的 `waitPayoff` 只取今日劫型算一次 relief：

```ts
// components/cultivation/BreakthroughCard.vue:496-508（基线）
const todayId = todayWeather(targetMajor).id;
const future = upcomingWeather(6, targetMajor).map((w) => w.id).filter((id) => id !== todayId);
const kind = rollTribulation(targetMajor);
return bestDayToBreakThrough(targetMajor, player.finalStats.mods,
  currentTribulationRelief(player, kind), todayId, future, currentStatGuard(player));
```

`bestDayToBreakThrough` 对每个未来日会用 `tribulationKindFor(targetMajor, wid)`
算劫型，但 `relief` 仍用调用方传进来的**同一个**对象：

```ts
// ui/heavenInsightPreview.ts:183-198,211-223
const planOn = (weatherId) => buildTribulationPlan(targetMajor, mods,
  tribulationKindFor(targetMajor, weatherId), relief, w.tribulationMult, stat);
```

灵根解法通道是按劫型给的（`core/linggenAffinity.ts:60-78`：火→裂魂、水/风→重压、
土/雷→雷鸣、金/暗→铁躯、木/冰→逆流、混沌通吃）。未来日一旦换了劫型，正确的
relief 会变号或归零，而这里仍沿用一个。

**实测（R8，真 Pinia `totalPlaySec=0`，major=0/sub=9 → targetMajor=1，火灵根，
词条 critRate 0.16 / damageBonus 0.1）。**

```text
今日 lingyu → heavyrush；未来六日:
  day1 xiaguang → thunder，day2 leiming → soulrend，
  day3 gangfeng → thunder，day4 yueshi → ironbody，day5 chiyang → thunder
火灵根对 soulrend 有 burstTierBonus=1；今日 heavyrush 的 relief 为全零。
界面（错误地把今日 relief 套给每一天）：
  今日 38.39% 高风险；day2 leiming 55.04% 中等；day4 yueshi 63.43% 可渡；
  bestDay = 4，提示「等4天可到「可渡」63% · 今日「高风险」38%」
按每日劫型取该日 relief 的真实推演：
  day2 leiming 64.72% 可渡（应是最优日）；day4 yueshi 63.43% 可渡
  → 实际上最优是第 2 天（65%），界面却叫玩家等 4 天（63%）
```

**影响。** 带非混沌灵根的玩家，在「等一天值不值」里看到的未来日把握和档位会被
系统性算错（可能低报，也可能高报——取决于今日劫型与火/水/土等根对应的解法通道）；
最优日与等待天数也会被指错。`tribulationWaitPayoff.spec` 全用 `NO_RELIEF` 测，
没覆盖带灵根的情形。

**修复建议。** 让 `bestDayToBreakThrough` 接收「按劫型取 relief」的回调/灵根根元素，
逐日调用 `tribulationRelief(rootElements(roots), kind)`（或由调用方每天先算好
`{weatherId, kind, relief}` 再传入）；`BreakthroughCard` 传玩家灵根而不是今日
kind 的单一 relief。补一条带火/木灵根、未来日劫型与今日不同的判据，断言
`days[*].rate/verdict` 与当日 `buildTribulationPlan` 同值。

### 112.9 D9 渡劫择日行的 `day` 编号被预过滤重复天时压缩

**实现。** 调用方先把与今日**同名**的所有天时都滤掉，再交给
`bestDayToBreakThrough`：

```ts
// components/cultivation/BreakthroughCard.vue:497-500（基线）
const future = upcomingWeather(6, targetMajor)
  .map((w) => w.id)
  .filter((id) => id !== todayId);
```

而 `bestDayToBreakThrough` 用**传入数组的下标 + 1** 作为「第几天」：

```ts
// ui/heavenInsightPreview.ts:211-218
for (const [i, wid] of upcomingWeatherIds.entries()) {
  ...
  const row: DayPayoff = { day: i + 1, weatherId: wid, ... };
}
```

`upcomingWeather(6, major)` 返回的是 `[今天, 明天, …, 第 5 天]` 的**原始日历序**；
本来只需 `.slice(1)` 保留空位，函数内部自己有 `if (wid === todayWeatherId) continue;`
跳过重复天时、且 `day` 仍等于原始下标。调用方提前 `filter` 把空位删掉后，所有位于
重复天时之后的日子都被报早；`horizonDays = 1 + upcomingWeatherIds.length` 也被
压短。

**实测（R9，`totalPlaySec = 9×86400`，`targetMajor=4`，`mods={tribulationResist:0.35,
damageReduction:0.25, shieldOnStart:0.2, regenPerRound:0.04}`）。**

```text
upcomingWeather(6, 4) = [qinghe, chiyang, qinghe, tianlang, qinghe, lingyu]
调用方 filter 后传入     = [chiyang, tianlang, lingyu]
bestDayToBreakThrough 返回：
  days = [{day:0 qinghe 可渡 79.44%}, {day:1 chiyang 可渡 79.44%},
          {day:2 tianlang 可渡 79.44%}, {day:3 lingyu 稳渡 81.93%}]
  bestDay = 3，bestVerdict = 稳渡，horizonDays = 4
界面文案（按模板）：「等3天可到「稳渡」81.93% · 今日「可渡」79.44%」
真实日历： 第 3 天是 qinghe（与今日同天时，结果同今日），
           lingyu 在第 5 天；真正需要等 5 天，且 horizon 是 6 天
```

**影响。** 当窗口里重复出现今日天时时（人间界 5 条天时池，清和占 30%，6 天窗口
重复并不罕见），「等 N 天」给出的天数会比真实日历早 1~2 天；玩家按提示在第 3 天
去渡，撞上的是与今天相同的清和天，白等两天。`tribulationWaitPayoff.spec` 里
「与今天同天时的那几天被跳过」的用例测的是函数内部跳过（`day` 保持原始下标），
没测调用方预过滤后的压缩，所以不红。

**修复建议。** `BreakthroughCard` 改为传 `upcomingWeather(6, targetMajor).map(w =>
w.id).slice(1)`（保留空位，由 `bestDayToBreakThrough` 自己跳过重复天时），或把
`bestDayToBreakThrough` 的入参改为 `{weatherId, day}[]` 由调用方给真实日偏移；
`horizonDays` 相应按原始窗口长度计算。补一条带重复天时的真实窗口判据，断言
`bestDay` 对应的日历日与 `upcomingWeather` 数组下标一致。

## 一百一十三、边界与观察（B1–B4）

### 113.1 B1 古墓开启的 `eventMult = 1.5` 全仓零消费

`data`（实际在 `core/regionEvent.ts:40,51-53,66`）定义了 `eventMult`，古墓开启
为 1.5；文件头注释写「古墓开启 —— 事件率↑,稀有掉落↑」，`phase31LinkAudit.spec:143-146`
还以「区域事件改变生态维度(事件率)」为名断言 `gumu.eventMult > 1`。但全仓
`eventMult` 仅出现在 `regionEvent.ts` 定义处、`phase31LinkAudit.spec` 与
`regionEvent.spec` 的同字段比较里；`exploreEventChance`（在线/离线/出行窗共用）
从不读当前区域事件：

```ts
// core/exploration.ts:616-621（基线）
return EXPLORE_EVENT_CHANCE * (1 + modOf(mods, "eventLuck") + mansionEventLuck(regionId, totalPlaySec));
```

**实测（R10，真 Pinia）。** `player.setRegionEvent({regionId:"qingyun", eventId:"gumu", endsAt: Date.now()+600_000})` 前后，`exploreEventChance("qingyun", {}, 0)` 均为 `0.17600000000000002`；`regionEventDef("gumu").eventMult === 1.5`。

**影响与建议。** 古墓开启的「际遇更频繁」实际不存在，只有 reward/danger 两个
倍率生效；在线、离线、出行窗「途中约 K 次际遇」都同样不含它（因此三处彼此一致的
是「漏同一项」，不是同源正确）。需产品裁决：接入 `exploreEventChance`（需同步
在线/离线/出行窗与事件率平衡），或删除该字段与 `phase31LinkAudit` 的「事件率」
说法，避免数据与判据互相作证一个不存在的机制。

### 113.2 B2 战斗日志漏掉被动回血 / 吸血 / 溢疗成盾对气血护盾的改变

`core/combat.ts:690` 附近的自述纪律是「改了气血/护盾就要有一行说得出发生了什么」
（此前为 drain/shield/bleed 补过日志）。但仍有几处静默改动：

- `regenPerRound`（`combat.ts:563-566`）：`healSelf(self, mulN(maxHp, regen))`，无 `push`。
- `lifesteal`（`combat.ts:496-500`）：`healSelf(attacker, mulN(dmg, ls))`，无 `push`。
- `overhealShield`（`combat.ts:378-382`）：溢疗转盾无 `push`；
  枯泽回春的护盾减半（`kuze`）同样不落字。

**实测（R11，纯函数 `resolveCombat` 固定随机流）。** 玩家
`{ regenPerRound: 0.05, lifesteal: 0.3 }` 对木桩打满 50 回合：`stats.player.healed`
≈ `2087`，日志 102 行中治疗/回血/吸取相关行数为 0；血条随 `php` 上升但读不出原因。
建议要么给每回合回血/吸血加短行（注意长局刷屏：可仿 long 印「第 N 次」压缩），
要么在战斗分析里单列「被动回复（无行）」并写进契约；否则同文件 690 行的纪律
只守住了主动技能那一半。

### 113.3 B3 `CombatPanel` 超过 100 行的战报：`跳过播放` 提前消失、计数停在 `100 / 100`

`BATTLE_LOG_MAX = 100`，`displayed` 只保留最近 100 行（`CombatPanel.vue:764`），
而 `playbackDone` 用 `displayed.length >= Math.min(total, BATTLE_LOG_MAX)` 判定
（`:430-433`）。实测战斗日志可以超过 100 行：R11 的 50 回合普通对局（无技能、
无法宝）已产生 102 行；有连击/法宝/多段的战斗只会更长。到达第 100 行后
`playbackDone` 变 true，`跳过播放 »` 消失、标题显示 `100 / 100 行`，但
`setInterval` 仍继续播放第 101、102 行。建议把 `playbackDone` 改为基于
`idx >= entries.length`（或已消费的原始行数），并把标题改成「最近 100 行 · 共
N 行」；或让 `BATTLE_LOG_MAX` 的注释不再声称「最长的一场完整摊开」。

### 113.4 B4 远征准备「启程」/ 虚界「再窥」在会被引擎拒绝时仍可点

- 未择道途时：`ExpeditionPanel.vue:205-310` 的「启程」按钮只看
  `run !== null || daoEntryShort(entryCost) > 0`；玩家在天界页未择道途但已有道源
  （熔炉可先换道源）时可打开准备窗并点「启程」，`startWorldExpedition` 才以
  「先择道途,方可踏天」拒绝（`expedition.ts:359-362`）。准备窗里的「天道推演」
  也按 `currentDaoRules()`（无道途）算一份可能误导的预估。
- 虚界远征在途时：`ExpeditionPanel.vue` 的「再窥」按钮仍可按（只要道源够），
  `rerollVoidWorld` 才以「虚界远征在途,此界尚不能散去」拒绝（`expedition.ts:701-704`）。

两者都有 toast 报因、无资源损失，属「可点但会拒」的轻微问题；按本仓既有
「付不起就置灰并列差」的纪律，可把 daoPath 与在途虚界纳入禁用条件，或在按钮旁
直接写明原因。

## 一百一十四、误报排除 / 已守复核

以下逐项核过、**未发现**与结算不一致，记录以免重复审计：

1. **秘境入界代价与差额**：`SecretRealmCard.canPay/payText` 与
   `enterSecretRealm` 共用 `entryCostOf`、`resources.hasStone`/`endgame.spendDaoSource`；
   付不起报差额，卡面「尚差」与 toast 同数；灵石按 `tierOfMajor`、道源按
   `daoSourceCostAt` 抬（`secretRealmCostScaling.spec` 8 条绿）。
2. **秘境预览与实战**：`state.foe` 在入/再入时定档，预览与 `fightSecretLayer`
   同用 `state.foe` + `layerRules(state)`（`min(本境 startCap, carriedHpPct)`）；
   预览用 `previewRngFor` 局部流不消耗实战全局 rng；`lossesLeft`、`healBetweenPct`、
   终层奖励与实发同式。
3. **秘境战利 / 终层 / 逐出**：`secretLayerReward`、`SECRET_FINAL_WUDAO`、
   `SECRET_MAX_LOSSES` 均从同一数据现算；`fightSecretLayer` 胜/败分支与卡片
   「灵石+灵草」「再败 N 场逐出」一致。
4. **秘境 healMult 与层间回血的范围**：`secretRealmHealScope.spec` 已钉死
   `healMult` 只作用于战内、层间用 `healBetweenPct`；四个「禁疗」类 desc 已点明
   「战内」。D1 正是远征没沿用这一口径。
5. **突破门槛与实扣**：`breakthroughInfo().ready/reason/qiCost` 与
   `attemptBreakthrough` 的判定/扣灵气同一份；修为未满、灵气不足、已至大道尽头
   时一分不扣、不进境；`breakthroughFlow.spec` 覆盖成功/失败出参。
6. **突破失败代价**：`breakthroughFailLoss(refund)` 与结算同一乘法（含 0.8 封顶）；
   `loseExpPct` 实扣；`addBuff("injury")` 与卡面 `modsText`/时长同源；
   `consumeHeritageUse("dubu")` 与「渡劫跬步护住」同值；准备就绪时的 rate
   并入与消费同一函数（D5 只管 `prepUsed` 文案条件与渡劫无关）。
7. **渡劫预览与结算**：`currentTribulationPlan` 与 `runTribulation` 共用
   `sustainScore/guardScore/settlementResist/tribReduction/tribLowHpReduction/
   waveDamage/statFoldAt/currentTribulationRelief`；结算按 `targetMajor` 取天时、
   `todayWeather(targetMajor).tribulationMult`、`currentStatGuard`；`rollTribulation`
   结果随 `view.kind` 回传，弹窗不重掷。`TribulationPanel` 的六项读数直接调这批
   函数，不再另抄系数。
8. **突破结果框**：成功/失败标题、印面（破/境名/滞）、大境 lore、劫相
   `sceneTerrainOfTribulation(view.kind)`、`tribulationLog`、`nextStep` 都由
   `BreakthroughView` 给；第 10 轮 D4 的失败箭头修复（成功才印 `fromLabel → toLabel`）
   复核仍在。
9. **战斗遥测与日志**：`CombatResult.stats.player/healed/dealt/taken/shieldAbsorbed/
   dodges/stunnedTurns` 等由 `applyDamage/healSelf/gainShield` 同一次结算累加；
   攻/防/盾/治疗/技能/法宝/状态/闪避/暴击/连击/反击/相位都有落字（`combatLogEvents.spec`、
   `battleAnalysis.spec`）；`battleDataRows` 的「总输出/总承伤/治疗量/护盾吸收」等
   全部读 `stats`，`analyzeBattle` 两套归因同源；`CombatPanel` 的 `php/ehp` 取
   当前日志条的快照，末条与 `result.playerHpPct` 同源。
10. **掉落与回执**：装备统一走 `EQUIP_INTAKE`（见证→自动回收→腾位→折算），
    灵石取 `STONE_SETTLEMENT` 的实际回执，丹药/残页/法宝与重复法宝折悟道、尘
   分别记在同一次 `DropSummary`；历练会话账取 `afterWin` 的 `drops.items/stone/exp/
    wudao/dust`，不再自算；离线与事件走同一漏斗；`engineDropsParity` 逐骰子、
    逐文案对账，`engineSettlementParity` 对账灵石落账。
11. **奖励重复领取 / 失败回滚**：秘境已在境拒、终层清状态、再调返回 null；远征
    在途拒、首战/中途失败清 run 并记痕；`rerollVoidWorld` 生成失败退款；
    `challengeMutation` 先验规则后扣道源；`acquireEquipment(keepExactly)` 满包
    不入包并由调用方退款；`startWorldExpedition` 封印失败在扣费前返回。
12. **无体力/次数门槛**：全仓没有 stamina/energy/每日历练次数等机制；历练只有
    已殁、闭关、在途、路线/已靖、境界/前置等门，`chooseMode`/`startExploration`
    都给了可见原因（闭关/已殁/在途/路锁等）。

## 一百一十五、可执行最小复现

以下探针均在基线 `b8c7b497` 用临时 spec 实跑并已删除；把片段落到
临时探针（已删）后跑 `vp test run <临时 spec>` 即可
复现（R1、R6 需真 Pinia）。为避免跨文件夹具，片段自带最小快照/装备夹具。

### 115.1 R1（D1）：远征场间回血被 `healMult` 再折一次

```ts
// 临时 spec；全局 rng 的 rand 钉成 mulberry32(1) 使读数可复现
import { describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { usePlayerStore } from "@/stores/player";
import { useInventoryStore } from "@/stores/inventory";
import { useEndgameStore } from "@/stores/endgame";
import { startWorldExpedition } from "@/core/expedition";
import { celestialWorldDef } from "@/data/endgame";
import { rng, mulberry32 } from "@/utils/random";
import type { EquipSlot, EquipmentInstance } from "@/types";

const TOP5 = ["w_jiujie", "h_zichen", "b_taiqing", "wr_jieyun", "bl_yunlei"];
const SLOTS: EquipSlot[] = ["weapon", "head", "body", "wrist", "belt"];
function seat(): void {
  setActivePinia(createPinia());
  const player = usePlayerStore();
  player.initCharacter("自检", { roots: [{ element: "wood", aptitude: 90 }] } as never);
  player.major = 9; player.sub = 9;
  const inv = useInventoryStore();
  inv.items = TOP5.map((templateId, i): EquipmentInstance => ({
    uid: `x${i}`, templateId, quality: "fine", tier: 20, level: 5,
    affixes: [{ id: "atk4", roll: 0.8 }, { id: "hp4", roll: 0.6 }, { id: "def4", roll: 0.6 }],
  }));
  inv.items.forEach((it, i) => inv.equip(it.uid, SLOTS[i]!));
  useEndgameStore().daoPath = "sword";
  useEndgameStore().daoSource = 5000;
}

describe("D1", () => {
  it("fightStep 乘了 healMult，forecast/设计没有", () => {
    (rng as unknown as { rand: () => number }).rand = mulberry32(1);
    seat();
    const w = celestialWorldDef("chiyan")!;
    const out = startWorldExpedition("chiyan", null);
    const run = useEndgameStore().worldRun!;
    const hp = run.rows[0]!.hpLeftPct;
    expect(out?.type).toBe("advance");
    expect(hp).toBeLessThan(0.9);
    // 实测：hp=0.2927908447327953 → carried=0.6177908447327953
    expect(run.carriedHpPct).toBeCloseTo(Math.min(1, hp + w.healBetweenPct * 0.65), 12);
    expect(Math.min(1, hp + w.healBetweenPct)).toBeGreaterThan(run.carriedHpPct + 0.1);
    // 血契（healMult=0）：场间回血全被吃掉，而设计/推演说场间回血不归 healMult 管
    (rng as unknown as { rand: () => number }).rand = mulberry32(1);
    seat();
    const out2 = startWorldExpedition("chiyan", "xue");
    const run2 = useEndgameStore().worldRun!;
    expect(out2?.type).toBe("advance");
    expect(run2.carriedHpPct).toBeCloseTo(run2.rows[0]!.hpLeftPct, 12);
    expect(Math.min(1, run2.rows[0]!.hpLeftPct + w.healBetweenPct)).toBeGreaterThan(run2.carriedHpPct + 0.1);
  });
});
```

实测读数：无契 `hpLeftPct=0.2927908447327953`、`carriedHpPct=0.6177908447327953`；
血契 `hpLeftPct=0.2927908447327953`、`carriedHpPct=0.2927908447327953`；
按 `runGauntlet`/设计应为 `0.7927908447327954`。

### 115.2 R2（D2）：已靖 / 累计胜场与出行窗首领模拟不一致

```ts
import { describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { gn } from "@/utils/gnum";
import { useAdventureStore } from "@/stores/adventure";
import { winsUntilRegionBoss } from "@/core/exploration";
import { tripViability, tripViabilityText } from "@/core/tripViability";
import type { CombatantSnap } from "@/types";

const snap = (power: number, isPlayer: boolean): CombatantSnap => ({
  name: isPlayer ? "试剑人" : "试刀鬼", icon: "user", isPlayer,
  attack: gn(12 * power), defense: gn(6 * power), maxHp: gn(300 * power),
  speed: 1, mods: {}, skills: [{ name: "试招", mult: 1.4, rate: 0.3 }],
});
const strong = snap(60, true), foe = snap(1, false), boss = snap(2000, false);

describe("D2", () => {
  it("已靖无首领、累计 10 胜下一战即首领，而 tripViability 仍报第 10 胜", () => {
    setActivePinia(createPinia());
    const adv = useAdventureStore();
    adv.addRegionWins("qingyun", 10);
    expect(winsUntilRegionBoss(adv.winsIn("qingyun"), adv.cleared.includes("qingyun"))).toBe(0);
    const v = tripViability({ playerSnap: strong, foes: [foe], boss, plannedBattles: 124 });
    expect(v.expectedWins).toBeCloseTo(9, 6);
    expect(tripViabilityText(v)).toContain("攒到第 10 胜就断");
    adv.markCleared("qingyun");
    expect(winsUntilRegionBoss(adv.winsIn("qingyun"), adv.cleared.includes("qingyun"))).toBeNull();
    expect(tripViabilityText(v)).toContain("打不过此地之主"); // 已靖却仍报有首领
  });
});
```

实测读数：`winsUntilRegionBoss(10,false)=0`、`(10,true)=null`；
`expectedWins=9`；`tripViabilityText = 单场 100% · 打不过此地之主 · 攒到第 10 胜就断`
（两种状态同一句）。

### 115.3 R3（D3）：期望胜场为 0 时整趟产出仍按计划场次

```ts
// 在 R2 的 snap/strong/foe 基础上
import { exploreTripPlan } from "@/core/explorationPlan";
import { expectedMaterialsPerBattle, expectedEquipmentBattlesPerPiece, expectedPillBattlesPerPiece } from "@/core/loot";
import { exploreModeRow, tripHaulParts } from "@/ui/exploreModeText";
import { EXPLORE_MODES } from "@/data/constants";

it("D3 p=0 的整趟产出仍非 0", () => {
  const weak = snap(0.05, true);
  const plan = exploreTripPlan({ mode: "normal", petId: null, mods: {}, eventChance: 0.1 });
  const v = tripViability({ playerSnap: weak, foes: [foe], boss, plannedBattles: plan.battles });
  const row = exploreModeRow({
    plan,
    materialsPerBattle: expectedMaterialsPerBattle({ mods: {}, rewardMult: EXPLORE_MODES.normal.rewardMult, isBoss: false, luck: 0 }),
    equipBattlesPerPiece: expectedEquipmentBattlesPerPiece({ mods: {}, rewardMult: EXPLORE_MODES.normal.rewardMult, isBoss: false }),
    pillBattlesPerPiece: expectedPillBattlesPerPiece({ rewardMult: EXPLORE_MODES.normal.rewardMult, isBoss: false }),
    risk: "安稳", bagFree: 120,
    viabilityText: tripViabilityText(v), viabilityHopeless: true,
  });
  expect(v.expectedWins).toBe(0);
  expect(tripViabilityText(v)).toContain("第一场结束");
  expect(row.materialsPerTrip).not.toBe("0"); // 基线：230
  console.log(tripHaulParts(row)); // 整趟约 / 装备 40.9 件 / 丹药 10.8 枚 / 材料 230 件
});
```

实测读数：`plan.battles=135`、`expectedWins=0`、`retention=0`、
`viabilityText="单场必败 · 整趟会在第一场结束"`、`haulParts=['整趟约','装备 40.9 件',
'丹药 10.8 枚','材料 230 件']`。

### 115.4 R4（D4）：妖潮日整趟产出仍按档位倍率

```ts
it("D4 妖潮事件倍率没进 expected*", () => {
  const ev = regionEventDef("yaochao")!;
  const mode = EXPLORE_MODES.normal.rewardMult;
  const base = expectedMaterialsPerBattle({ mods: {}, rewardMult: mode, isBoss: false, luck: 0 });
  const withEvent = expectedMaterialsPerBattle({ mods: {}, rewardMult: mode * ev.rewardMult, isBoss: false, luck: 0 });
  expect(ev.rewardMult).toBe(1.2);
  expect(Number((mode * ev.rewardMult).toFixed(2))).toBe(1.2); // 界面 rewardTotal
  expect([base, withEvent]).toEqual([1.7, 2]);
  const eqBase = expectedEquipmentBattlesPerPiece({ mods: {}, rewardMult: mode, isBoss: false });
  const eqEvent = expectedEquipmentBattlesPerPiece({ mods: {}, rewardMult: mode * ev.rewardMult, isBoss: false });
  expect([eqBase, eqEvent]).toEqual([3.3, 2.8]);
  const pillBase = expectedPillBattlesPerPiece({ rewardMult: mode, isBoss: false });
  const pillEvent = expectedPillBattlesPerPiece({ rewardMult: mode * ev.rewardMult, isBoss: false });
  expect([pillBase, pillEvent]).toEqual([12.5, 10.4]);
});
// 替代码读 AdventureView.modeRows：三处 expected* 的 rewardMult 是 EXPLORE_MODES[m.id].rewardMult，
// 而 rewardTotal 由 rewardLineFor 给出 1.2；实际 afterWin 用 modeDef.rewardMult * regReward。
```

### 115.5 R5（D5）：失败弹窗「下一次突破仍需重新准备」恒真

```ts
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { attemptBreakthrough, breakthroughInfo } from "@/core/breakthrough";
import { breakthroughPrepState } from "@/core/earlyGameService";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { rng } from "@/utils/random";

function readyBreak(major: number, sub: number): void {
  const p = usePlayerStore(), r = useResourcesStore();
  p.$patch({ major, sub, exp: { m: 1, e: 12 } });
  r.$patch({ qi: 0 });
  r.setQi(breakthroughInfo().qiCost, p.qiCapValue);
}
beforeEach(() => {
  setActivePinia(createPinia());
  vi.restoreAllMocks();
  vi.spyOn(rng, "chance").mockReturnValue(false); // 小进阶必败
  vi.spyOn(rng, "float").mockReturnValue(1.15);   // 渡劫取最大伤害
});

it("D5 无准备 / 静坐中 / 渡劫失败都印「重新准备」", () => {
  readyBreak(0, 3);
  let v = attemptBreakthrough()!;
  expect(v.success).toBe(false);
  expect(v.nextStep).toContain("下一次突破仍需重新准备"); // 从未准备

  setActivePinia(createPinia());
  readyBreak(0, 3);
  usePlayerStore().setBreakthroughPrep({ bonus: 0.05, readyAt: Date.now() + 999_999, kind: "pill" });
  v = attemptBreakthrough()!;
  expect(breakthroughPrepState().sitting).toBe(true); // 没被取走
  expect(v.nextStep).toContain("下一次突破仍需重新准备");

  setActivePinia(createPinia());
  readyBreak(0, 9);
  v = attemptBreakthrough()!;
  expect(breakthroughInfo().needTribulation).toBe(true);
  expect(v.success).toBe(false);
  expect(v.nextStep).toContain("下一次突破仍需重新准备"); // 大关不读准备
});
```

实测：四态（含准备就绪失败）`nextStep` 均为
`修为折损 18% · 伤势 2分30秒 —— 修炼速度 -50% · 攻击 -20% · 防御 -20% · 下一次突破仍需重新准备`。

### 115.6 R6（D6）：天道推演漏 `perWinPlayerMods`

```ts
// 夹具：major=9/sub=9、7 件细品 tier=20（MORTAL_TOP.slice(0,7)）、daoPath="sword"、道源 5000、赤炎天
// 装备/词条夹具与 expedition.spec.ts 的 seated 相同；这里是推演对照
import { forecastExpedition, expeditionForecastFoes } from "@/core/expedition";
import { celestialFoeCaliber, runGauntlet, worldFoeSnap, mergeRules } from "@/core/gauntlet";
import { currentDaoRules } from "@/core/endgameService";
import { buildPlayerSnap } from "@/core/playerSnap";
import { SWORD_PER_WIN } from "@/core/daoDepth";
import { celestialWorldDef } from "@/data/endgame";
import { mulberry32, RandomService } from "@/utils/random";
import { useEndgameStore } from "@/stores/endgame";
import { usePlayerStore } from "@/stores/player";

// ...先按 expedition.spec.ts 的 seated(9, MORTAL_TOP.slice(0, 7), "fine", 20) 摆好玩家，daoPath="sword"
const w = celestialWorldDef("chiyan")!;
const f = forecastExpedition("chiyan", null)!;
expect(f.difficulty).toBe("略占上风"); // 基线
expect(f.stars).toBe("★★★★☆");
const { ref, judgement } = celestialFoeCaliber(9, usePlayerStore().celestialStats.mods, w.anchorTier);
const snap = buildPlayerSnap(true);
const foes = expeditionForecastFoes(w).map((shape) => worldFoeSnap(shape, ref, 1, judgement));
const rules = mergeRules(currentDaoRules(), w.rules);
const seedBase = w.id.length * 1009 + w.name.length * 7;
const rateOf = (perWin: boolean) => {
  const rng = new RandomService(mulberry32(seedBase)); // forecast 的 rngFor(0)
  let clears = 0;
  for (let i = 0; i < 8; i += 1) {
    if (runGauntlet(snap, foes, rules, w.healBetweenPct, rng,
      perWin ? { perWinPlayerMods: SWORD_PER_WIN } : {}).cleared) clears += 1;
  }
  return clears / 8;
};
expect(rateOf(false)).toBe(0.625);
expect(rateOf(true)).toBe(0.875); // 对应 稳操胜券 ★★★★★
```

### 115.7 R7（D7）：异途契层级 +1 只在 `exploration.ts` 消费

```ts
import { readSource } from "@/test/readSource";
import { createPinia, setActivePinia } from "pinia";
import { activeLifeTrial, lifeTrialEnemyTierBonus } from "@/core/lifeTrialService";
import { makeEnemySnap } from "@/core/combat";
import { enemyDef } from "@/data/enemies";
import { regionDef } from "@/data/regions";
import { usePlayerStore } from "@/stores/player";

it("D7 offline/AdventureView 漏 lifeTrialEnemyTierBonus", () => {
  setActivePinia(createPinia());
  usePlayerStore().reincarnation.trial = { trialId: "tr_yu", at: Date.now(), paid: 42 } as never;
  expect(activeLifeTrial()!.name).toBe("异途契");
  expect(lifeTrialEnemyTierBonus()).toBe(1);
  const tier = regionDef("qingyun")!.tier;
  const base = makeEnemySnap(enemyDef("e_wolf")!, tier, 1);
  const boosted = makeEnemySnap(enemyDef("e_wolf")!, tier + 1, 1);
  expect(boosted.attack.m).toBeGreaterThan(base.attack.m);
  expect(readSource("src/core/offline.ts")).not.toContain("lifeTrialEnemyTierBonus");
  expect(readSource("src/views/AdventureView.vue")).not.toContain("lifeTrialEnemyTierBonus");
  expect(readSource("src/core/exploration.ts")).toContain("lifeTrialEnemyTierBonus()");
});
```

实测：base atk `11.772` / maxHp `132.435` → boosted atk `17.989` / maxHp `202.378`。

### 115.8 R8（D8）：未来日解法通道用今日劫型

```ts
import { createPinia, setActivePinia } from "pinia";
import { useGameStore } from "@/stores/game";
import { usePlayerStore } from "@/stores/player";
import { upcomingWeather, weatherDef } from "@/core/weather";
import { bestDayToBreakThrough } from "@/ui/heavenInsightPreview";
import {
  buildTribulationPlan, currentStatGuard, currentTribulationRelief,
  tribulationKindFor, tribulationTargetMajor, verdictLabel,
} from "@/core/tribulationDecision";
import { tribulationRelief } from "@/core/linggenAffinity";

it("D8 今日 heavyrush 的零 relief 套到明日 soulrend", () => {
  setActivePinia(createPinia());
  const game = useGameStore();
  const player = usePlayerStore();
  player.major = 0; player.sub = 9;
  player.linggen = { roots: [{ element: "fire", aptitude: 100 }] } as never;
  game.totalPlaySec = 0;
  const target = tribulationTargetMajor(player); // 1
  const mods = { critRate: 0.16, damageBonus: 0.1 };
  const up = upcomingWeather(6, target).map((w) => w.id);
  const todayId = up[0]!;
  const future = up.slice(1).filter((id) => id !== todayId);
  const todayKind = tribulationKindFor(target, todayId);
  const stat = currentStatGuard(player);
  const soa = bestDayToBreakThrough(target, mods,
    currentTribulationRelief(player, todayKind), todayId, future, stat)!;
  const todayRelief = currentTribulationRelief(player, todayKind);
  const day2Actual = buildTribulationPlan(target, mods,
    tribulationKindFor(target, "leiming"),
    tribulationRelief([player.linggen!.roots[0]!.element], "soulrend"),
    weatherDef("leiming")!.tribulationMult, stat);
  expect(soa.days.find((d) => d.weatherId === "leiming")!.rate).toBeCloseTo(0.5504, 3);
  expect(day2Actual.expectedRate).toBeCloseTo(0.6472, 3);
  expect(verdictLabel(day2Actual.verdict)).toBe("可渡");
  expect(soa.bestDay).toBe(4); // 真实最优是第 2 天（0.6472 > day4 0.6343）
});
```

### 115.9 R9（D9）：重复天时被预过滤后 `day` 提前

```ts
import { NO_RELIEF } from "@/data/linggenAffinity";
import { NO_STAT_GUARD } from "@/core/tribulationDecision";

it("D9 第 5 天的 lingyu 报成第 3 天", () => {
  setActivePinia(createPinia());
  useGameStore().totalPlaySec = 9 * 86400;
  const up = upcomingWeather(6, 4).map((w) => w.id);
  // [qinghe, chiyang, qinghe, tianlang, qinghe, lingyu]
  const todayId = up[0]!;
  const future = up.slice(1).filter((id) => id !== todayId);
  const mods = { tribulationResist: 0.35, damageReduction: 0.25, shieldOnStart: 0.2, regenPerRound: 0.04 };
  const res = bestDayToBreakThrough(4, mods, NO_RELIEF, todayId, future, NO_STAT_GUARD)!;
  expect(up).toEqual(["qinghe", "chiyang", "qinghe", "tianlang", "qinghe", "lingyu"]);
  expect(future).toEqual(["chiyang", "tianlang", "lingyu"]);
  expect(res.bestDay).toBe(3);
  expect(res.days.find((d) => d.day === res.bestDay)!.weatherId).toBe("lingyu");
  expect(up.indexOf("lingyu")).toBe(5); // 真实第 5 天
  expect(res.horizonDays).toBe(4);      // 6 天窗口被压成 4
});
```

### 115.10 R10（B1/B2）：eventMult 空转与战斗日志漏被动回血

```ts
import { exploreEventChance } from "@/core/exploration";
import { regionEventDef } from "@/core/regionEvent";
import { resolveCombat } from "@/core/combat";
import { RandomService } from "@/utils/random";
import { gn } from "@/utils/gnum";

it("B1 古墓 eventMult=1.5 不改事件率", () => {
  setActivePinia(createPinia());
  useGameStore().totalPlaySec = 0;
  const before = exploreEventChance("qingyun", {}, 0);
  usePlayerStore().setRegionEvent({ regionId: "qingyun", eventId: "gumu", endsAt: Date.now() + 600_000 });
  const after = exploreEventChance("qingyun", {}, 0);
  expect(regionEventDef("gumu")!.eventMult).toBe(1.5);
  expect(after).toBe(before); // 0.17600000000000002
});

it("B2 regen/lifesteal 改了气血却无日志行，且长局可超 100 行", () => {
  const mk = (isPlayer: boolean, mods: object = {}) => ({
    name: isPlayer ? "试剑人" : "木桩", icon: "x", isPlayer, speed: 4,
    attack: gn(isPlayer ? 100 : 50), defense: gn(10), maxHp: gn(5000),
    mods, skills: [],
  });
  const r = resolveCombat(mk(true, { regenPerRound: 0.05, lifesteal: 0.3 }), mk(false),
    new RandomService(() => 0.5));
  expect(r.stats!.player.healed.m).toBeGreaterThan(0);
  expect(r.log.filter((l) => /恢复|回血|愈|吸取|治疗/.test(l.text ?? ""))).toHaveLength(0);
  expect(r.log.length).toBeGreaterThan(100); // 50 回合普通对局即 102 行（B3）
});
```

## 一百一十六、运行结果与范围证据

### 116.1 本轮实际跑过的

基准 HEAD `b8c7b497`（相关 spec / 探针均在并发修复出现前或独立夹具上跑完）。

```text
1) 临时探针 5 个（__audit13Probe / __audit13Relief / __audit13Exp / __audit13More / __audit13D1），
   逐个 `vp test run <临时 spec>`：
   - D5 4 态、D2/D3/D4、eventMult、天气 day 标签/relief：10 passed / 1 passed / 3 passed / 3 passed / 1 passed
   - D1 确定性种子：seed=1 hp 0.2927908447327953 → carried 0.6177908447327953（应 0.7927908447327954）；
     血契 carried 0.2927908447327953（同上 hp），按设计应 0.7927908447327954
   - D6 搜档：chiyan/剑道 7 件 fine tier20：noPerWin 0.625 → withPerWin 0.875，forecast 4★/略占上风
   - 所有探针 spec 跑完已删除，未修改任何产品源码
2) 相关既有 spec 28 个文件（列表见 §一百一十）：
   npx vp test run <28 files> → 28 passed / 340 tests passed，退出码 0
3) 收尾时（工作区已有 Lead 并发修复 + 新增 audit13Residual.spec.ts）复跑：
   npx vp test run <上述 28 文件 + src/core/audit13Residual.spec.ts>
   → 29 passed / 345 tests passed，退出码 0
4) 类型检查：
   npx vue-tsc -b → 退出码 0，无输出（基线与收尾各跑一次，均退出 0）
5) 文档检查（写入本追加节后）：
   npx rumdl check docs/verification/copy-vs-settlement.md → 退出码 0（见下方补记）
```

补记（文档检查）：

```text
npx rumdl check docs/verification/copy-vs-settlement.md
首次 MD032（列表前缺空行，D5 的「影响」段）→ 补空行后重跑：退出码 0
```

### 116.2 工作区 / 并行改动

审计开始与探针阶段工作区干净（`git status --short` 为空，HEAD `b8c7b497`）。在
写完初版读数、向 Lead 报告之后，收尾时工作区出现 Lead 的并发修改（非本任务所写，
本任务未触碰）。初版并发改动是 4 个源文件；随后 Lead 又补了其余修复与文档/截图/计数，
收尾时状态为：

```text
 M README.md、docs/development.md、docs/verification/property-tests.md
 M images/app/*.webp、scripts/test-report.mjs
 M src/core/breakthrough.ts、src/core/expedition.ts
 M src/ui/exploreModeText.ts、src/views/AdventureView.vue
?? src/core/audit13Residual.spec.ts
```

其中与报告缺陷对应的并发修复（按收尾时 diff 核对）：

- D1：`expedition.ts` 的 `fightStep` 已回滚成 `result.playerHpPct + world.healBetweenPct`
  （不再乘 `healMult`）。
- D3：`ui/exploreModeText.ts` 增加可选 `expectedWins`，整趟产出/溢包按它（缺省仍
  `plan.battles`）；`AdventureView.vue` 传入 `expectedWins: viability?.expectedWins ?? plan.battles`。
- D4：`AdventureView.vue` 先取 `rewardTotal = rewardLineFor(...).total`，三处
  `expected*` 的 `rewardMult` 改传它。
- D5：`breakthrough.ts` 增加 `prepUsed = false`，仅非渡劫分支 `prepUsed =
  breakthroughPrepState().ready`（消费前取），移除失败分支里恒真的
  `prepUsed = !breakthroughPrepState().ready`。
- D6：`forecastExpedition` 的共享 `opts` 增加
  `perWinPlayerMods: perWinModsOf(useEndgameStore().daoPath)`；留意该 `opts` 同时
  传给玩家与「预计可行流派」的标准流派推演——若「可行流派」按设计不该吃玩家的
  道途叠层，需拆成两份 opts（建议 Lead 裁决）。
- 新增 `src/core/audit13Residual.spec.ts`：对 D1/D3/D4/D5/D6 的源判据与
  `exploreModeRow` 的 `expectedWins` 行为判据（非本任务所写）。

收尾时 **D2、D7、D8、D9 与 B1–B4 未见工作区修复**。本报告 §一百一十二 的基线
复现读数与 §一百一十五 的片段均按**基线**写，不是对当前工作区修复的复验；并发
修复的行为正确性、是否需把 D2/D7/D8/D9 的判据补入 `audit13Residual` 由 Lead 收口
时裁决。收尾复跑的 29 个 spec（含新增 `audit13Residual.spec.ts`）345 tests 与
`npx vue-tsc -b` 均在当前工作区通过；本任务未改这些文件，也未重建 `dist/`。

### 116.3 没跑的

- 全量 `vp test`（只跑了上述 28 个相关 spec 文件）、`vp check` 全仓门禁与
  `vp fmt --check`；未跑完整 `rumdl` 全仓扫描（只检查本文件）。
- `layout-check` / `ui-smoke` / `offline-check` 真浏览器巡游与 `vp build`；本轮没有
  改 UI 源码，只做静态对账与临时 spec，因此未重建 `dist/`。
- 真实浏览器里「等一天值不值」的渲染验证；D8/D9 只在纯函数 + 出参层面复现。
- 未对产品源码做故障注入或修复；未提交 git；未新增/保留 spec 文件。

### 116.4 范围证据

- 本任务唯一仓库改动：`docs/verification/copy-vs-settlement.md`（本追加节）。
- 基线 HEAD `b8c7b497`；审计开始 `git status --short` 为空。收尾时工作区另有
  §116.2 列出的 Lead 并发修改（源文件、文档、截图、计数脚本与新增 spec）；
  本任务未触碰它们，唯一改动仍是本文件。
- 临时探针 spec 5 个（临时探针（已删）、
  临时探针（已删）、临时探针（已删）、临时探针（已删）、
  临时探针（已删））均已删除；`.vitest/vitest-report.json` 为 vitest
  reporter 副产物（未纳入交付，未提交）。
- 已查既有档案：本文件第四、第五、第八、第十、第十一、第十二轮；`docs/design.md`
  的出行窗（4599-4680）、渡劫择日（4020-4100）、突破失败（14180-14240）与
  `docs/development.md` 第 155/390/392 轮、`docs/verification/property-tests.md`
  2750-2830、`invariants.md` 428/536/881/2210/2293。D1–D9、B1–B4 均未在既有
  报告里出现；其中 D1 与 `property-tests.md:2808` 的「healMult 全仓唯一消费点」
  直接冲突，D3 与 `design.md:4656` 声称已修的乘子直接冲突，D5 与
  `design.md:14192` 的「三件都报了/三句都对」冲突。

## 一百一十七、判据建议与遗留

1. **D1**：把 `fightStep` 的 `carriedHpPct` 与「同状态 `runGauntlet` 的场间携带」
   锁成一条行为判据（覆盖赤炎天/星陨天/无生天、血契与其他 healMult 规则）；
   同时回滚 `expedition.ts:306` 的 `* healMult`，保持 `healMult` 只在
   `combat.ts` 的 `healSelf` 消费（与 property-tests/invariants 的已证口径一致）。
2. **D2**：`tripViability` 增加累计胜场/已靖输入（或由调用方传
   `winsUntilRegionBoss` 的剩余值）；判据至少覆盖「已靖无首领」「累计满 10 胜
   下一战首领」「累计 3 胜时首领在第 7 胜后」；断言出行窗首领文案与 CombatPanel
   `bossIn` 同源。
3. **D3**：把 `expectedWins`（或 `retention`）接进 `exploreModeRow` 的整趟产出与
   溢包；判据覆盖 p=0→产出 0/—、p=1→等于计划、中间 p→与 `expectedWins` 同乘；
   若产品坚持「全胜计划」语义，则把文案改成有前提的措辞。
4. **D4**：三处 `expected*` 使用含事件倍率的 `rewardTotal`（或区分基础/实发两组
   读数）；判据在妖潮/古墓下核整趟产出与收益格的倍率一致，并更新 layout-check
   或 `adventureRewardLine.spec` 增加产出对账。
5. **D5**：`prepUsed` 改为「消费前 info.prep.ready」或「consume 返回的已取加成」；
   渡劫分支不打印准备句；同步修订 `docs/design.md:14192` 与
   `breakthroughNext.spec` 的「三件都报了」；判据覆盖无准备、静坐未就绪、准备
   就绪、渡劫失败四态。
6. **D6**：在 `forecastExpedition` 传 `perWinPlayerMods`（如要保留标准流派空间，
   则只对玩家推演传、流派推演另起一份 opts）；判据断言剑道/杀伐道下 forecast 的
   stars/difficulty 随逐胜叠层变化，并与 `previewFight`/实战的叠层一致。
7. **D7**：抽统一「本世敌人层级」入口（`region.tier + lifeTrialEnemyTierBonus()`）
   接到离线小怪/首领、`tripFoeSnaps` 与在线；判据在 `tr_yu` 下核离线与出行窗的
   敌群 tier/属性确实抬高，防止未来再漏第三处。
8. **D8 / D9**：`bestDayToBreakThrough` 改成按每日劫型取 relief（或由调用方传
   逐日 `{weatherId, day, relief}`）；调用方传未预过滤的
   `upcomingWeather(...).slice(1)` 或带原始 day 的数组；判据覆盖带火/木灵根与
   「窗口内重复今日天时」两类真实日程，断言 day 编号、最优日、horizonDays 都与
   日历口径一致。
9. **B1–B4**：B1 决定接 `eventMult` 进 `exploreEventChance` 还是删字段/删审计
   说法；B2 给被动回血/吸血/溢疗加日志或在战斗分析单列（且把长局刷屏的压缩写进
   契约）；B3 `playbackDone` 改按消费行数判定、文案改「最近 100 行 / 共 N 行」；
   B4 把「未择道途」「虚界在途」纳入远征准备/再窥按钮的禁用条件或就地写明原因。
10. **遗留**：§116.2 的 4 个并发修复文件需由 Lead 复核并跑相关 spec；其中
    D6 的共享 `opts` 是否应作用于「预计可行流派」、D4 的 `rewardTotal` 四舍五入
   （2 位小数）是否影响期望读数，建议一并裁决。本轮未做真浏览器验证与全量门禁。

# 第十四轮：存档 / 导入导出 / 重置 / 离线归来同源审计（基线 HEAD `e5066f82`）

本轮只读审计：审计开始时工作区干净（`git status --short` 为空，HEAD `e5066f82`），
未改产品源码、未提交 git；唯一仓库改动是本追加节。所有 `file:line` 按基线 HEAD 引用；
写入期间工作区出现 Lead 的并发修复与回退（见 §125.4 的逐时快照），**未改动本任务的
任何结论基线**；只在相应条目中标注「基线实测 / 工作区修复后复验 / 回归观察」。

## 一百一十八、结论摘要（第十四轮 · 存档 / 导入导出 / 重置 / 离线归来）

| 判定 | 数量 | 条目 |
| --- | ---: | --- |
| 真缺陷（新发现，已先报 Lead，基线实测） | 9 | D1 离线普通战灵草/玄铁漏乘模式×区域事件倍率且玄铁基数 0.5 低于在线 0.525；D2 离线首领战 `afterWin` 的装备/回收未进归来账；D3 离线合并会话账漏 `dustGain`；D4 离线走满时长未走收尾链（不写 `lastTrip`、不清 `pendingEventId`）；D5 满级后战斗/际遇/镇压修为未走熔真（已报 Lead；工作区先修后回退，见 §125.4）；D6 离线首领战漏 `track("battles")`；D7 导入成功删掉 `corrupt.*` 坏档备份与设置页承诺冲突；D8 清档+回滚双失败时回执仍称「清档没有执行」；D9 只读页导出/打开重置框触发「这一步没有保存」误报 |
| 新登记边界 / 观察 | 5 | B1 重置清掉 `settings` 分片（主题/音量/触感/隐私同意等）而损失清单未披露；B2 只读页导入/重置入口不置灰、失败要等确认后才报；B3 导入成功后首帧仍按旧 `xuanshu.boot-theme` 着色一帧；B4 离线镇压收益豁免 9 折未在总括口径里点明；B5 `savePlatform.ts` 文件头「成功返回提示,失败返回 null」与实现/判据反向（注释） |
| 误报排除 / 已守复核 | 13 类 | 导入预检与校验同源、导入原子回滚与共享收尾、导出成功/剪贴板/缺片语义、清档键域与设备偏好保留、重置确认与取消路径、重置单次失败回滚（第九轮 D4）、存档失败提示与重试、离线归来差额台账、离线上限跨世界、离线事件封顶闭合、离线寿命/时钟/Winnable 规则、`corrupt.*` 导出点名（B35 有意）、导入后设置/主题/音频/新得状态 |

写入结束时（08:29 快照）D3/D4/D6/D7 已在工作区修复并行为复核通过；D5 先修后回退；
D1/D2/D8/D9 尚未修复（详见 §125.4）。

九条真缺陷的共同形状是**离线/存档的「旁路」没跟上主线已经统一的口径**：

```text
D1/D5/D6  在线主线已经修好（dropEntriesFor 乘 rewardMult / routeCultGain / 每场 track battles），
          离线另一个分支仍保留旧写法
D2/D3/D4  归来 summary 与卷轴只覆盖了「普通战 + 三种资源」，
          首领战 afterWin、会话 dustGain、走满收尾链这些出口各漏一段
D7/D8/D9  存档/重置/只读的生命周期承诺与底层键域/回执/拦写通报没有对齐
```

## 一百一十九、口径与覆盖

```text
设置页存档区  views/SettingsView.vue（导出/导入/重置/坏档提示/诊断/只读行为）
              WelcomeView.vue（欢迎页导入）、BaseModal.vue、App.vue（被拦写通报）
存档服务      core/save.ts（export/import/inspect/reset/finishSaveImport）
              core/savePlatform.ts、core/saveBackup.ts、utils/storage.ts
              stores/settings.ts（持久化设置与 lastExportAt）、stores/game.ts
主题 / 音频   core/theme.ts、App.vue 的 initTheme / configureAudio watcher
离线归来      core/offline.ts、components/offline/OfflineRewardDialog.vue
              core/engine.ts（start / tick 长停摆）、core/exploration.ts（stopExploration / lastTrip）
              core/loot.ts（afterWin / dropEntriesFor）、core/eventEngine.ts、core/suppress.ts
              stores/apexCultivation.ts（routeCultGain）、stores/adventure.ts、stores/player.ts
              stores/quests.ts（counters / lastCollectionViewAt）、stores/inventory.ts（seenUids）
              ui/adventureText.ts（sessionHaulText）、ui/settingsDesk.ts（backupDesk）
参考档案      本文件第九、十、十二、十三轮；docs/verification/invariants.md 的 B12/B22/B33/B35/B38；
              docs/verification/property-tests.md 的 B35/B38；docs/design.md:8440-8670（离线）、
              13080-13110（上一程回执）、911（熔真三处调用点）
```

覆盖的既有判据（本轮实跑）：`offlineCap.spec`、`offlineClockSkew.spec`、`offlineFuzz.spec`、
`offlineLedger.spec`、`offlineModeReward.spec`、`offlineParity.spec`、`offlineScope.spec`、
`offlineWinnableLoot.spec`、`importCorruption.spec`、`saveRoundTrip.spec`、`saveBackup.spec`、
`saveFailureNotice.spec`、`saveMigration.spec`、`saveMigratorContract.spec`、`savePlatform.spec`、
`savePlatformClipboard.spec`、`savePlatformNative.spec`、`saveSanitizeCoverage.spec`、
`saveCalibration.spec`、`importCycles.spec`、`resetDisclosure.spec`、`lifecycleAuditResidual.spec`、
`audit10Residual.spec`、`audit12Residual.spec`、`audit13Residual.spec`、`settingsWiring.spec`、
`fuzz/startupChainFuzz.spec`、`exploration.spec`、`explorationExpiry.spec`、`ui/settingsDesk.spec`、
`ui/resetConfirmGuard.spec`、`ui/resetShowsLoss.spec`、`ui/tripLedger.spec`、`ui/offline*.spec`、
`utils/savePersistence.spec`、`utils/storage.spec`、`utils/clearSave.spec`、`utils/saveShape.spec`、
`utils/savePlaintext.spec`、`stores/settings.spec`、`stores/settingsSanitize.spec`。

先查档案：`invariants.md` 的 B12（坏片提示跨重启保留，已修）、B33（设备偏好键域，已修）、
B35（隔离坏片导出点名，有意）、B38（`game:{}` 仍被接受，已登记不修）；第九轮 D1–D4
（暂停所有权 / 只读跨零点 / 席位横幅 / 清档回滚）；第十轮 D2（转世清离线回执）；
第十二轮 B1/B3（`boot-theme` 保留、写入节流口径）。已登记项不重报。

## 一百二十、审计表

`判定` 列：真缺陷 / 边界 / 已守 / 观察。行号按基线 HEAD `e5066f82`。

| # | 范围 / 动作 | 源码位置 | 承诺 / 实测对照 | 判定与结论 |
| ---: | --- | --- | --- | --- |
| 1 | 设置页「导出存档」成功记账 | `SettingsView.vue:822-831`、`savePlatform.ts:67-118` | 只有真落盘才返回 `null` → 记 `lastExportAt`；仅剪贴板返回提示不记账（`savePlatformClipboard.spec` 钉住） | 已守（有意口径） |
| 2 | 缺片备份导出 | `utils/storage.ts:818-884`、`savePlatform.ts:17-26` | 坏片进 `skipped`，返回「不完整」提示 → 不记 `lastExportAt`（`savePlatformClipboard.spec` 第 5 条）；B35 已登记 | 已守（有意） |
| 3 | 读档/导出的坏档备份点名 | `utils/storage.ts:803-807`、`fuzz/startupChainFuzz.spec.ts:437-495` | `corrupt.xuanshu.*` 存在即点名，写回默认档仍点名（B35 判据有意如此） | 已守（既有口径，不翻案） |
| 4 | 导出按钮在只读页的 `lastExportAt` | `SettingsView.vue:828`、`utils/storage.ts:461-468`、`App.vue:413-419` | 只读页导出成功仍写 `settings.lastExportAt`，但被写盘闸拦下 → 弹出「本页只读 —— 这一步没有保存」 | **真缺陷 D9**（与导出成功回执打架） |
| 5 | 导入按钮 / 选文件 / 预检拒绝 | `SettingsView.vue:868-912`、`core/save.ts:117-131`、`172-237` | 非本作/不可解析文件不开确认框，直接 toast `importRejectReason`；有效档进确认；`tooNew`/`missingCritical` 置灰 | 已守（`importCorruption.spec` 全绿） |
| 6 | 导入确认框底细与缺片警告 | `SettingsView.vue:558-615`、`core/save.ts:133-237` | 姓名/境界/版本/导出时间；缺片列名；`player` 可导入并点名、`game` 缺失置灰；与 `validateImportPayload` 同判 | 已守（B11 残余见档案，不重报） |
| 7 | 导入取消 / 失败 / 成功收尾 | `SettingsView.vue:915-935`、`core/save.ts:323-330` | 取消/失败关框恢复；成功走共享 `finishSaveImport`：toast → `sealStorageWrites` → 800ms reload | 已守（`importCorruption.spec` 收尾断言） |
| 8 | 导入成功后页面状态（设置/主题/音频/新得） | `App.vue:302-318,394`、`core/theme.ts:42-62`、`stores/inventory.ts:179-210`、`stores/quests.ts:236-277` | 重载后按导入的 `settings` 水合主题与音量；旧档缺 `seenSeeded`/`lastCollectionViewAt` 时由 sanitize 播种，不制造满屏假「新」 | 已守；首帧 `boot-theme` 仍为旧值见 **B3** |
| 9 | 导入整体替换与原子回滚 | `utils/storage.ts:919-967` | 先快照本作键域；清不干净或写入失败都恢复旧档+pending+写失败状态；失败文案区分「原档已保留/恢复失败」 | 已守（`importCorruption.spec` 183–318） |
| 10 | 导入删除坏档备份 `corrupt.*` | `utils/storage.ts:165-185,919-967`、`SettingsView.vue:336-345` | 设置页提示「损坏的原档没有删除，仍在本机…可在此导入恢复」；导入成功 `clearOwnedSaveKeys` 一并删掉 `corrupt.*` 与 `xuanshu.notice.corrupt` | **真缺陷 D7**（承诺冲突） |
| 11 | 只读页导入 / 重置入口 | `SettingsView.vue:355-375,834-855`、`core/save.ts:283-299`、`utils/storage.ts:165-185,919-923` | 只读页仍可点导入/重置并打开确认；确认后由 `assertWritable` / `clearAllSave` 拦下，不落盘，回执已按只读/写锁区分 | 已守（无破坏）+ **边界 B2**（不置灰、可点后拒） |
| 12 | 重置确认：二次确认、取消、Esc/背景 | `SettingsView.vue:513-556,797-855`、`BaseModal.vue`、`ui/resetConfirmGuard.spec` | 按钮只开框；「再想想」/关闭/背景/Esc 走 `closeReset` → 恢复引擎；损失清单现取世数/境界/道果 | 已守（既有判据绿） |
| 13 | 重置键域与保留的设备偏好 | `utils/storage.ts:100-112,969-987`（探针 P-S2） | `clearAllSave` 清 `xuanshu.*`、`yunyin.*`、`corrupt.*`、`xuanshu.notice.corrupt` 与 `settings`；只留 `xuanshu.boot-theme`、`xuanshu.swSeenVersion` 与同源他人键 | 已守；`settings` 随档清空见 **B1** |
| 14 | 重置失败回滚与回执 | `utils/storage.ts:165-185,969-987`、`SettingsView.vue:844-855` | removeItem 失败会回滚（第九轮 D4 已修）；但「removeItem 失败 + 回滚 setItem 也被拒」时 `restoreOwnedSaveKeys` 结果被忽略，返回 false 仍 toast「清档没有执行」 | **真缺陷 D8**（残余） |
| 15 | 写盘失败提示与自动重试 | `utils/storage.ts:391-435`、`SettingsView.vue:324-329,683-730`、`saveFailureNotice.spec` | `subscribeSaveWriteFailure` 翻转时 App toast、设置页常驻警告；失败片留队列并 5s 重试，成功清警告 | 已守 |
| 16 | 启动坏片提示与「知道了」 | `main.ts:83-89`、`SettingsView.vue:336-353,686-697`、`audit10Residual.spec:84-119` | 坏片提示跨重启保留（B12 已修）；点「知道了」清 `ui.corruptedNotice` 与持久键，原档保留 | 已守（`game` 坏片时设置页不可达仍是 B38/B12 既有边界） |
| 17 | 欢迎页导入失败/成功 | `WelcomeView.vue:190-224`、`core/save.ts:323-330` | `onerror` 有 toast；无效档恢复；成功共享 `finishSaveImport`；不设暂停泄漏 | 已守（`lifecycleAuditResidual.spec`） |
| 18 | 离线时长 / 上限 / 超限说明 | `core/offline.ts:154-242`、`stores/dongfu.ts:70-72`、`OfflineRewardDialog.vue:12-23` | `dtSec` 显示实际离府；`settleSec=min(dtSec,寿元)`；`planIdle` 按洞府 `offlineCapHours` 截；`capped`/`cappedSeconds`/notes 同源；短离也报 9 折 | 已守（见 P-W 探针与 `offlineCap.spec`） |
| 19 | 离线上限跨世界 | `stores/dongfu.ts:70-72`、`core/offline.ts:209-214`、`HomeView.vue:508`、`DongfuView.vue:149,377-378` | 上限只读洞府 `mansion` 档位；4 界域（major 0/9/14/18）洞府 2 级 30h 缺席实测 `cappedSeconds` 均为 86400 | 已守（P-W 探针） |
| 20 | 离线归来数值差额 | `core/offline.ts:270-350,883-909`、`offlineLedger.spec`（7 条） | `exp/stone/qi/herb/ore/page/dust/wudao/age` 都是结算前后实差；封顶不改变「报实际差额」口径 | 已守（`offlineLedger.spec` 全绿） |
| 21 | 离线普通战材料倍率 | `core/offline.ts:595-660` 对比 `core/loot.ts:452-460` | 在线 `dropEntriesFor` 的 herb/ore 已乘 `rewardMult`（commit `10729f7b`）；离线 herb/ore 仍为 `wins×1.0`、`wins×0.5`，不乘 `modeDef.rewardMult * regionEventReward` 且玄铁基数 0.5≠0.35×1.5 | **真缺陷 D1** |
| 22 | 离线首领战 afterWin 账目 | `core/offline.ts:794-843`、`core/loot.ts:529-640` | 首领战走 `afterWin` 但离线只并入 `stone/exp/items/wudao`；`afterWin` 实际拿到的装备/回收尘未进 `equipment`、`recycledEquipment`、`recycledDust` | **真缺陷 D2** |
| 23 | 离线会话「本次所得」 | `core/offline.ts:844-866`、`stores/adventure.ts:226-228`、`CombatPanel.vue:570-585`、`ui/adventureText.ts:46-58` | 在线 `exploration.ts:480` 写 `dustGain`；离线合并只写 stone/exp/item/wudao，漏 `dustGain` → 面板与收尾播报少报器灵尘 | **真缺陷 D3** |
| 24 | 离线走满时长收尾 | `core/offline.ts:845-848` 对比 `core/exploration.ts:197-252` | 在线走满走 `stopExploration("complete")`：写 `lastTrip`、清 `pendingEventId`、播报；离线只 `setSession(null)+track('explores')+notes` | **真缺陷 D4** |
| 25 | 满级后修为去向（熔真） | `core/loot.ts:550`、`core/eventEngine.ts:316`、`core/suppress.ts:473`（基线）对比 `stores/apexCultivation.ts:34-49`、`design.md:911` | 设计称「在线心跳/离线折算/逐场历练」统一 `routeCultGain`；基线 `afterWin`/际遇/镇压仍 `player.gainExp`；离线归来 summary 会同时出现 `修为 +X` 与「余修尽数熔作道源」 | **真缺陷 D5**（已报 Lead；工作区已修，复验见 §一百二十五） |
| 26 | 离线战后计数 `battles` | `core/offline.ts:688-689,817-818` 对比 `core/exploration.ts:450` | 在线每场（含首领）先 `track("battles")`；离线首领胜只记 `kills`/`bossKills`，首领败无任何 track → 成就「百战磨锋」少算 | **真缺陷 D6** |
| 27 | 离线事件封顶/闭合 | `core/offline.ts:513-526,764-785`、`offlineModeReward.spec:165-180` | events 上限 40，超出落回 battles；winRate=0 时 events=0、battles=encounters；遭遇=事+战闭合 | 已守 |
| 28 | 离线特殊状态与 `offlineScope` | `core/offline.ts:153-188,870-917`、`offlineScope.spec` | 在途秘境/远征/道侣/器魂不动；寿元截断与判死；过期 buff 剪枝并点名；在途内容有说明 | 已守（既有判据全绿） |
| 29 | 离线事件/首领/宿敌/连胜/道侣等战后语义 | `core/offline.ts:463-481,688-761,817-841`、`offlineParity.spec`、`offlineModeReward.spec` | 图鉴/区域统计/镇压/连胜赏格/宿敌/雪耻/丹药法宝/道侣机会与在线同源 | 已守（10 条 parity + modeReward 绿） |
| 30 | 离线归来卷轴行与差额同源 | `OfflineRewardDialog.vue:205-313`、`offlineEventTier/offlineExpProgress/offlineQualitySeal/offlineScene.spec` | 修为/道源/灵石/灵气/灵草/玄铁/残页/悟道/器灵尘/回收/寿元/战斗/首领/际遇行读 summary 字段；寿元与顶栏同尺；装备盖品阶章；卷尾地点由 core 给 | 已守（除 D2 漏列的装备/回收源数据） |
| 31 | 离线回执生命周期 | `stores/ui.ts:34`、`OfflineRewardDialog.vue:315-316`、`core/reincarnation.ts:450-452`、`audit10Residual.spec:27-45` | 「收下」清 `ui.offlineSummary`；转世清旧世回执；暂停/重载不重复结算 | 已守（第十轮 D2 修复复核） |
| 32 | 离线结算防重复与寿尽截断 | `core/offline.ts:154-172,952-959`、`offlineLedger.spec:216-241`、`offlineCap.spec:362-430` | 结算即盖章；第二次只算增量；寿尽窗口截到寿元终点，灵气/修为仍全额（到银行顶为止） | 已守 |
| 33 | 离线结算的时钟回拨与跨启动 | `core/offline.ts:154-155`、`core/engine.ts:68-72,200-222`、`offlineClockSkew.spec` | 未来 `lastActiveAt` 返回 null 不产出；回拨提示；结算后拉回现在；引擎 tick 墙钟回拨重设基准 | 已守 |

## 一百二十一、真缺陷（D1–D9，基线实测）

### 121.1 D1 离线普通战：灵草/玄铁完全不乘模式与区域事件倍率，玄铁基数仍为旧值 0.5

**对账。** 在线 `core/loot.ts:452-460` 的 `dropEntriesFor` 已在 commit `10729f7b`
把 `rewardMult` 乘进 herb/ore：

```text
herb: chance 0.5 × rewardMult × bias，count 1..3（期望 1.0 × rewardMult/场）
ore : chance 0.35 × rewardMult × bias，count 1..2（期望 0.525 × rewardMult/场）
```

而离线普通战 `core/offline.ts:643-644` 仍是：

```ts
const herbGain = Math.round(wins * 1.0 * doubleMult * biasChanceMult(bias, "herb"));
const oreGain  = Math.round(wins * 0.5 * doubleMult * biasChanceMult(bias, "ore"));
```

同段上一行 `stoneBase`、`pageBase`、`equipBase` 都乘了 `modeDef.rewardMult * regionEventReward`，
战神 `afterWin` 也把 `modeDef.rewardMult * OFFLINE_BOSS_REWARD_MULT * regionEventReward` 传进去；
唯独普通战的 herb/ore 两行没跟上。玄铁基数 0.5 也低于在线 `0.35 × 1.5 = 0.525`；
灵草在高档位还少了在线概率钳制（长线 ×2.4 时在线为 0.5×2.4 钳到 1、期望 2.0/场）。

**实测（P-R1，真 Pinia，mock `exploreEventChance=0`、`sampleWinRateRaw=0.5`，270 胜，清掉首领隔离普通战）。**

```text
模式        灵草 玄铁 残页 灵石(倍率对照)   在线期望/场(herb,ore,page)  期望战斗总量(270 胜)
normal      280  135  49   95111.24        1.0   / 0.525 / 0.18         270 / 141.75 / 48.6
deep×1.4    280  135  68   96407.24        1.4   / 0.735 / 0.252        378 / 198.45 / 68.0
prolonged×2.4 280 135 117  99647.24        2.0   / 1.26  / 0.432        540 / 340.2 / 116.6
妖潮×1.2    280  135  58   95759.24        1.2   / 0.63  / 0.216        324 / 170.1 / 58.3
```

注：灵草含主线任务一次性 +10（四组相同），故实测 280 中战斗部分恒为 270；残页/灵石随倍率正常放大。
玄铁四组恒 135 对在线期望 141.75/198.45/340.2/170.1，既漏模式/事件倍率，也在基准档少 4.8%。
离线 `setSession` 的本趟所得因此同样按缩小后的 herb/ore 记账。

**影响。** 离线占本作最大时长；玩家选「收益 ×1.4 / ×1.9 / ×2.4」与踩中妖潮/古墓/商队后，
在线打同样的场次多拿 30%~60% 的灵草/玄铁，离线这两项一分不多；同屏的「收益 ×N」与
离线卷轴的灵草/玄铁/合计对不上。

**修法建议（等 Lead 裁决）。** 离线普通战按在线 `dropEntriesFor` 的期望逐项计算：
`herb = clamp(0.5*rewardMult*bias,0,1) × 2 × wins × doubleMult`、
`ore = clamp(0.35*rewardMult*bias,0,1) × 1.5 × wins × doubleMult`，其中 `rewardMult = modeDef.rewardMult * regionEventReward`；
更好的做法是把「单场期望」抽成与 `dropEntriesFor` 同源的纯函数，离线与 `expectedMaterialsPerBattle`
共用，避免再出现第三份 0.5/1.0 字面量。补行为判据：deep/prolonged/妖潮下离线 herb/ore
与 `dropEntriesFor` 期望同比例，旧实现必须红。

### 121.2 D2 离线首领战走 `afterWin`，但装备清单与回收账没有并入归来 summary

**对账。** 离线首领胜利 `core/offline.ts:807-816`：

```ts
const drops = afterWin(region, modeDef.rewardMult * OFFLINE_BOSS_REWARD_MULT * regionEventReward, true, currentWorldBias());
trip.stone = add(trip.stone, drops.stone);
trip.exp = add(trip.exp, drops.exp);
trip.items += drops.items;
trip.wudao += drops.wudao;
```

`afterWin` 内部会调 `acquireEquipment`（首领保底 1 件；可能入包或折算为尘+退石），
返回 `{ lines, stone, exp, wudao, items, dust }`，**没有装备清单**；它只在内部把物品入包/化尘，
既不写 `equipmentGained`，也不把 `drops.dust` 累加进 `recycled.dust`/`recycled.equipment`。
普通战离线自己生成 6 件并逐件记入 `equipmentGained`，首领战却没有对应记账。

**实测（P-R2，真 Pinia，mock `sampleWinRateRaw=0.5`、`resolveCombat` 恒胜、`exploreEventChance=0`，
区域先记 10 胜、洞府 0 级、2h 挂机）。**

```text
入包对照（默认不自动回收）：行囊装备 0 → 7 件；summary.equipment 只列 6 件（全部 bagged）
  首领战 bossBattles=1 / bossWins=1，确实发生且获胜；第 7 件就是首领战 afterWin 入包的装备
全回收对照（smartKeep.enabled、全回收）：清掉首领对照组 recycledEquipment=84；
  首领局 recycledEquipment 仍=84（应 85，少首领那 1 件）；
  summary.recycledDust=321 而实际器灵尘总差额=406（差值除首领回收尘外还含任务/成就奖励尘）
```

**影响。** 归来卷轴「拾得装备 ×N」与装备列表会少掉离线首领战的入包装备；「回收装备 N 件 ·
已折入器灵尘」会少算首领战的回收件（尤其是行囊满/开启智能收纳时，首领那件也化尘）。
玩家随后打开行囊会看到多出一件，而卷轴没有它；`recycledEquipment` 与 `summary.dust` 的
对账也在这一处断开。

**修法建议（等 Lead 裁决）。** 让 `afterWin` 返回本场装备清单/回收明细（或让离线首领战
复用普通战的生成-入库漏斗，并在 `afterWin` 输出 `equipment`/`recycledDust`/`recycledEquipment`），
离线把 `drops.dust`、首领产物并入 `recycled` 与 `equipmentGained`；补判据：
首领局 `summary.equipment` 包含首领入包件、`recycledEquipment` 比清首领对照多 1、
`recycledDust` 含首领回收尘；旧实现必须红。

### 121.3 D3 离线合并会话账漏 `dustGain`

**对账。** 在线 `core/exploration.ts:480` 每场胜利写 `dustGain: s.dustGain + drops.dust`，
`AdventureSession.dustGain` 注释（`types/index.ts:1263-1270`）明确「本场累计所得器灵尘—
与悟道点同一条纪律：结束总结要报」，`CombatPanel.vue:570-590` 与
`ui/adventureText.ts:46-58` 都从会话读。离线合并 `core/offline.ts:852-865`：

```text
wins / losses / events / stoneGain / expGain / itemGain / wudaoGain 都有，唯独没有 dustGain
```

**实测（P-R2b，真 Pinia，普通战 270 胜、不触发首领、不自动回收）：**

```text
summary.dust = 393（含任务/成就奖尘）  summary.recycledDust = 312
adventure.session.dustGain = 0（整段离线器灵尘未进会话）
session.itemGain = 30
```

**影响。** 玩家挂机回来继续这趟历练时，战局面板「本次所得」第三格（器灵尘）与收兵后的
「上一程」结语（`sessionHaulText`）都少报离线期间折出的器灵尘；与在线同一条会话账不同源。

**修法建议。** 离线 `trip` 增加 `dust`（普通战逐件回收尘 + 超额折算尘 + 事件/镇压回收尘 +
首领 `drops.dust`），合并处补 `dustGain: current.dustGain + trip.dust`（若修 D2 则同一来源）；
补判据：离线后 `session.dustGain` 等于离线期间实际增加的器灵尘（或至少 >0 且与 summary 同源），
旧实现红。

### 121.4 D4 离线走满时长没有走在线收尾链：`lastTrip` 不写、`pendingEventId` 可能残留

**对账。** 在线 `core/exploration.ts:197-252` 的 `stopExploration("complete")` 会
`setLastTrip({...})`、`setPendingEvent(null,0)`、`track("explores")` 并播报；`AdventureView.vue:55-90`
的「上一程」回执卡读 `adventure.lastTrip`，注释写明「收兵/战败/走满时长之后留在这里」。
离线 `core/offline.ts:845-848` 却只有：

```ts
if (simSec >= remainSec) {
  adventure.setSession(null);
  track("explores");
  notes.push(`${region.name}之行圆满结束`);
}
```

既没有写 `lastTrip`，也没有清 `pendingEventId`（当事件数为 0 时离线事件循环不执行，
例如胜率为 0 的分支或 `events=0` 的短程；在线到点会先自动结清挂起事件再收尾）。

**实测（P-R3，真 Pinia，session 1h 前开始/1h 前到期、挂机 2h、为隔离 mock `exploreEventChance=0` 并预置
`pendingEventId="ev_spring"`）：**

```text
session = null
lastTrip = null
pendingEventId = "ev_spring"（仍挂着）
summary.notes 含「青云山麓之行圆满结束」「修为已至圆满,可尝试突破」
```

**影响。** 离线走满一趟后，归来卷轴确实说「之行圆满结束」，但玩家关掉卷轴回到历练页，
「上一程」一栏要么是更早的一程、要么为空——在线走满会留下完整结账回执。残留的
`pendingEventId` 还会在重载后让 `EventDialog`（`open = def !== undefined`）在**没有会话**
时重新弹出一桩早已结束的际遇，且 `tickExploration` 因没有 session 不会清理它。

**修法建议。** 离线走满时复用共享收尾（或抽出 `finalizeTrip`）：先自动结清并清
`pendingEventId`，再写 `lastTrip`（含本趟累计的胜/负/际遇/灵石/修为/悟道/拾获/器灵尘；
注意 D3 修好后才有完整 dust 值），最后 `track("explores")` 并附 notes；补判据：
离线走满后 `lastTrip !== null`、`pendingEventId === null`、`lastTrip.counted === true`，
旧实现红。

**工作区修复结果。** Lead 首次修复直接调 `stopExploration("complete")`，因未先把本段战果
合并进 `adventure.session`，实测 `lastTrip` 写成全零回执（已报 Lead）；随后改为先合并会话
再收尾，08:29 行为复核通过：`lastTrip={battles:300, record:"胜 150 场 · 负 150 场",
haul:"得灵石 1,960、修为 221.8万、悟道点 18、拾获 19 件、器灵尘 209", counted:true}`，
`pendingEventId=null`（见 §125.4）。

### 121.5 D5 满级后战斗/际遇/镇压修为未走 `routeCultGain`（已报 Lead；工作区先修后回退）

**对账（基线 `e5066f82`）。** 设计（`docs/design.md:911`）称满级之后「三处调用点（在线心跳、
离线折算、逐场历练）统一换成 `routeCultGain`」；引擎心跳与离线普通战确实走了
`routeCultGain`，但基线还有三段修为入口仍直接 `player.gainExp`：

```text
core/loot.ts:550        afterWin 的战斗修为（在线每场、离线首领战）
core/eventEngine.ts:316 际遇 exp 效果（在线与离线自动结算）
core/suppress.ts:473    守镇道韵修为
```

满级（`atMaxRealm`）时 `gainExp` 把修为加到已经到顶的 `player.exp` 上，不产生道源；
离线归来同时出现「修为 +X」行和「修为已至大道尽头,余修尽数熔作道源」注脚
（`offline.ts:914-915`），两本账打架。

**实测（P-R4，真 Pinia，`player.major=20, sub=9, exp=expReq`）。**

```text
afterWin(普通战，基线): exp 110223924066274400000 → 110224644708800760000（+7.2e15）；daoSource 0 → 0
满级离线 2h + 首领胜（基线）: summary.exp = {m:2.4707743760954415, e:15}
  summary.daoSource = 6；notes 含「修为已至大道尽头,余修尽数熔作道源」
  bossWins = 1；player.exp 110226394840650480000 > expReq 110223924066274400000
```

**Lead 修复与复验。** 写报告时工作区已有并发修改：`loot.ts`、`eventEngine.ts`、`suppress.ts`
均改 import `routeCultGain` 并替换 `player.gainExp`（`git diff` 仅此 3 文件）。
在并发修复的工作区重跑同一探针：

```text
afterWin 满级: exp 110223924066274400000 → 不变；daoAfter 0（本次不足一枚，余数留在 routeCultGain）
满级离线首领战: summary.exp = {m:0,e:0}；summary.daoSource = 6；notes 仍准确
```

D5 修复行为有效。**但同时暴露一处门禁回归（已报 Lead）：** `src/core/layeringAudit.spec.ts`
「import store 的处数不超过基线」报 `expected 164 to be less than or equal to 161`，
新增的正是这 3 处 `@/stores/apexCultivation` import；`CORE_STORE_SITES` 基线或分层实现需由
Lead 裁决（本任务未改）。其余复跑 `apexCultivation/loot/eventEngine/suppress/importCycles/
offlineLedger/offlineParity` 142 条中 141 条通过（唯一失败即 layeringAudit）。

**写入末尾状态（08:29 快照，见 §125.4）。** Lead 曾把 `CORE_STORE_SITES` 161→164 并新增
`audit14Residual.spec.ts` 的 D5 段；但 08:27:44 前后 `loot.ts`/`eventEngine.ts`/`suppress.ts`
与 `layeringAudit.spec.ts` 回到 HEAD 基线，08:28 Lead 又把 `audit14Residual.spec.ts` 的
D5 段去掉（改为 D3/D4/D6/D7 4 条，当前绿）。当前工作区三处仍是 `player.gainExp`，D5 尚未
恢复修复；基线判定与修复建议不变，最终由 Lead 收口。

### 121.6 D6 离线首领战漏记 `track("battles")`

**对账。** 在线 `core/exploration.ts:450` 的 `runBattle` 在胜负判断之前无条件
`track("battles")`（首领也是同一路）；胜时 `track("kills")`，首领胜另 `track("bossKills")`。
离线普通战 `offline.ts:688-689` 记 `kills`/`battles`，首领胜 `offline.ts:817-818` 只记
`kills`/`bossKills`，首领败没有任何 track。于是成就「百战磨锋」（累计经历 100 次战斗，
`data/achievements.ts:101`）与计数器 `battles` 少算每次离线首领战（无论胜败）。

**实测（P-R2b，真 Pinia，普通 540 战 + 首领 1 战且胜）：**

```text
summary.battles=540, summary.bossBattles=1 → 应计 541 场
quests.counters.battles=540（少 1）
quests.counters.kills=271 = summary.wins 270 + summary.bossWins 1（kills 口径正确）
```

**修法建议。** 首领战（胜/败两臂）补 `track("battles")`；与在线 `runBattle` 同一条
「每交一次手记一场」；判据断言离线含首领时 `counters.battles === summary.battles + summary.bossBattles`。

### 121.7 D7 导入成功删掉 `corrupt.*` 坏档备份，与设置页「原档没有删除，仍在本机」冲突

**对账。** `SettingsView.vue:336-345` 常驻提示明确写：

```text
「损坏的原档没有删除，仍在本机。备份键：corrupt.xuanshu.x；备份失败时仍在原键：
xuanshu.x。…若手上还有导出的备份，可在此导入恢复。」
```

但 `applyImportPayload`（`utils/storage.ts:919-967`）成功路径走 `clearOwnedSaveKeys()`
（`:165-185`），它通过 `isSaveOwnedKey` 把 `corrupt.*` 备份键与 `xuanshu.notice.corrupt`
也认作本作键并删除；导入确认框（`SettingsView.vue:559-615`）只提「整体替换当前进度」，
没有任何「损坏原档也会被清除」的提示。

**实测（P-R5，纯函数 + 内存 localStorage）：**

```text
导入前键：corrupt.xuanshu.player="BROKEN-ORIGINAL", xuanshu.notice.corrupt='["player"]',
          xuanshu.game, xuanshu.player, xuanshu.boot-theme, other.app.key
importSaveText(有效备份) === null
导入后键：xuanshu.game, xuanshu.player, xuanshu.boot-theme, other.app.key
          （corrupt.xuanshu.player 与 xuanshu.notice.corrupt 都已消失）
```

**影响。** 玩家照提示在同一页点「导入恢复」，唯一保存损坏原文的 `corrupt.*` 会被一并删掉；
若导入的备份恰好也缺 `player` 分片，原本还能手工找回的原始角色数据就此丢失。
这与 `clearAllSave` 重置时的「彻底抹去」不同：重置文案明确承诺清掉一切；导入文案只承诺
替换当前进度。

**修法建议（等 Lead 裁决）。** 导入成功路径不删 `corrupt.*` 与 `xuanshu.notice.corrupt`
（或将 `corrupt.` 排除出导入清理键域、仅随重置清理），或在导入确认框明确写出「损坏备份
也会清除」并说明不可撤销；补判据：有 `corrupt.*` 时导入成功，坏档备份仍在、键提示仍可查；
导入失败回滚仍原样。注意若保留 `corrupt.*`，`buildExportSnapshot` 的 B35 点名会继续生效。

**工作区修复结果。** Lead 首次加了 `clearOwnedSaveKeys(true)` 但未同步
`hasSaveKeyLeftover()`，导致有坏档备份时导入恒失败（已报 Lead）；随后把 `keepCorrupt`
传进 leftover 检查，08:29 行为复核通过：带 `corrupt.xuanshu.player` 与
`xuanshu.notice.corrupt` 的导入返回 null，坏档原文与提示键均保留、新档正常写入（见 §125.4）。

### 121.8 D8 清档回滚也失败时，回执仍说「清档没有执行」

**对账。** 第九轮 D4 已让 `clearOwnedSaveKeys`（`utils/storage.ts:165-185`）在删除失败时
恢复已删分片；但第 183 行 `restoreOwnedSaveKeys(backup);` 的返回值被忽略，`clearAllSave`
只得到 `false`。`SettingsView.vue:844-855` 在 `resetGame()` 为 false 时弹出：

```text
本页只读 —— 清档没有执行,请回到另一处操作。 / 清档没有执行 —— 浏览器拒绝改动存档。请刷新后重试。
```

对照导入失败（`storage.ts:955-965`）会区分「原存档已保留」与「且原存档恢复失败；请勿刷新
页面，先尝试导出备份」。

**实测（P-R6，内存 localStorage：`removeItem(game)` 抛错触发回滚、`setItem(player)` 同时被拒）：**

```text
clearAllSave() === false
盘上 gameKey="game-old"，playerKey=null（回滚没写回，player 分片真的丢了）
```

**影响。** 两个存储故障同时发生时，盘上已丢分片，但回执告诉玩家「清档没有执行」，玩家
可能继续在该页操作或按提示刷新，失去「先尝试导出备份」的机会。概率低但属于不可逆动作的
错误回执。

**修法建议。** 让 `clearOwnedSaveKeys` 把「回滚成功 / 回滚失败」作为两种结果回传，或让
`clearAllSave` 返回区分值；`SettingsView.confirmReset` 在恢复失败时给与导入同族的
「清档失败且旧档恢复失败；请勿刷新，先尝试导出备份」回执。补判据覆盖三种：正常清档成功、
单次删除失败且回滚成功、删除+回滚双失败（文案必须区分）。

### 121.9 D9 只读页：导出成功 / 打开重置框，触发「只读 —— 这一步没有保存」误报

**对账。** 只读页（多标签后来者）`writesBlocked=true`，App 的 `onBlockedSaveWrite`
（`App.vue:413-419`）会 toast「本页只读 —— 这一步没有保存,换到另一处继续吧」。
但有两处只读页的正常动作会改内存里的持久化 store，误触发这条通报：

```text
SettingsView.vue:822-829 onExport: 导出成功返回 null 后 `settings.lastExportAt = Date.now()`
  → settings 分片 persist → THROTTLED_STORAGE.setItem → writesBlocked → announceBlockedWrite
SettingsView.vue:809-813,834-837 syncEnginePause: openReset / onFilePicked 里 engine.pause()
  → engine.ts:354-360 useGameStore().stampActive(now) → game 分片 persist → 拦写 → 通报
```

玩家只是导出（读操作、已成功）或点开重置/导入确认框（尚未确认），就收到「这一步没有保存」；
与导出成功 toast、只读页常驻横幅同时出现，容易让玩家以为导出失败或操作被拒绝。

**实测（P-R7，真 Pinia + 真 persistedstate + `blockSaveWrites()`，`onBlockedSaveWrite` 记录）：**

```text
settings.lastExportAt = Date.now() 后 → ["xuanshu.settings"]
engine.pause() 后（5s 通报窗口之后）→ ["xuanshu.settings", "xuanshu.game"]
```

**修法建议。** 只读页（`saveReader`）的导出不写 `lastExportAt`（或用 `withBlockedSaveNoticeMuted`
只静默这一次记账）；`SettingsView` 的 `openReset` / `onFilePicked` 在只读页不暂停引擎
（只读页本来不启动心跳，暂停只会 stamp 内存状态并误报），或给只读页的暂停加不落盘/不通报
路径。补判据：只读页导出与打开确认框不得触发 `onBlockedSaveWrite`。

## 一百二十二、新登记边界与观察（B1–B5）

### 122.1 B1 重置清掉 `settings` 分片（主题 / 音量 / 触感 / 智能收纳 / 隐私同意），但损失清单未提

`P-S2` 实测 `clearAllSave` 后仅剩 `other.app.key`、`xuanshu.boot-theme`、`xuanshu.swSeenVersion`；
`xuanshu.settings`（保存 `theme/musicOn/musicVol/sfxOn/sfxVol/hapticsOn/reduceMotion/dndEvents/
decomposeRanks/smartKeep/privacyAccepted/lastExportAt/installNoticeDismissed`）随档清空。
设备偏好只有 `xuanshu.boot-theme`（首帧主题锁）与 `xuanshu.swSeenVersion`（更新提示记账）
两条按 `APP_PREFERENCE_KEYS` 保留（`utils/storage.ts:100-112`，第十二轮 B1 修复）。
重置确认框（`SettingsView.vue:529-549`）的「这一按会抹掉」只列已历世数 / 此世境界 /
随魂道果；正文「本机的一切修行痕迹」也没提设置会回默认。
若 `settings` 属于随存档导出/导入的数据（`PERSISTED_STORES` 含 `settings`），清掉可自洽；
但玩家把音量/主题/减少动效当「设备偏好」时会在重置后突然回到默认。建议要么把 `settings`
从重置清理中排除（保留设备偏好，仅重置进度），要么在弹窗/文案点明「设置也会回默认」，
由产品裁决；本轮未改。

### 122.2 B2 只读页的导入 / 重置入口不置灰，失败要等确认后才说

`SettingsView.vue:355-375` 两个按钮在 `saveReader` 下均可点：点「清空存档」会先打开带损失
清单的确认框，点「道心已决」后才 toast 失败（`confirmReset` 的只读分支）；导入则要选完
文件、打开确认框、点「用这份替换」后才由 `assertWritable` 拦截。没有数据破坏（基线第九轮
D4 已修回执），但玩家在只读页要经历完整确认流程才知不可执行；并且打开确认框本身会触发
D9 的误报。建议在只读页把这两个按钮置灰并在旁边/弹窗内说明「本页只读，清档/导入请到
写者页」，或至少在面板内联显示只读原因。

### 122.3 B3 导入成功后首帧仍按旧 `xuanshu.boot-theme` 着色一帧

`xuanshu.boot-theme` 是设备偏好键，导入成功不删除（`APP_PREFERENCE_KEYS`）；重载后
`index.html:25-28` 先按旧值画首帧，随后 `App.vue:313-318` 的 `applyTheme(settings.theme)`
用导入档里的 `settings` 覆盖并同步该键。若导入的是另一台设备/另一主题的备份，首帧会
短暂使用旧主题（随后纠正），与 B1 修复（不再清键）相关。低危，建议在导入成功后
按导入备份的 `settings.theme` 预同步 boot 键，或接受这一帧。

### 122.4 B4 镇压收益豁免离线 9 折，但总括口径未区分

`core/offline.ts:356-360` 明写「镇压区域被动收益（豁免离线效率折扣，是统治该区域的补偿；
但仍受洞府离线上限约束）」，`suppress.ts` 以 `capSec`（非 `effSec`）结算；而离线归来
短离/封顶 note 与洞府页（`DongfuView.vue:170-174`）总括为「材料、钻研与历练按 9 折挂机」。
镇压物产/灵石实际不打折，仅当 `suppressYield.stone` 非零时单独以「镇压诸域仍有余韵」
出现，未说免折。若这是有意设计（代码注释如此），建议在总括句或该行补半句「镇压收益
免折」；否则 9 折口径与结算分叉。属文案/披露口径，未改产品。

### 122.5 B5 `savePlatform.ts` 文件头返回语义注释与实现反向（注释）

`core/savePlatform.ts:28` 注释写「成功返回提示,失败返回 null」，实际与全部调用方/判据
（`savePlatformClipboard.spec`、`savePlatform.spec`）是「成功返回 `null`，失败/需提示
返回字符串」。只影响读码，不影响运行；建议顺手改正注释。

## 一百二十三、误报排除 / 已守复核

1. **导入预检与真实导入同源。** `inspectImportText` / `importRejectReason` /
   `validateImportPayload` 共用同一道「本作标识 + version + data.game 对象 + player 允许
   null/缺失」；`importCorruption.spec` 的 4 个拒收样例中 inspect 均返回 null；缺 player
   仍开框、点名但不禁用；`player=5` 置 critical；`tooNew` 置灰。`P-R5` 的导入成功即从
   此同源校验放行，非误报。
2. **导入原子回滚。** 清不干净 / 逐片写入失败都恢复旧档、待写队列与写失败状态
   （`importCorruption.spec:183-318` 全绿）；与 D8 的清档残余不同，导入失败文案区分
   是否恢复成功，已守。
3. **导入成功收尾唯一出口。** 设置页与欢迎页都只调 `finishSaveImport`（`core/save.ts:323-330`）：
   notify → `sealStorageWrites` → 800ms `reloadGame`；没有第二份编排（`importCorruption.spec:424-447`）。
4. **导入后设置/主题/音频/新得。** 重载后 Pinia 从导入分片水合；`App` 的 theme/audio watch
   immediate 应用导入偏好；`settings.sanitize` 由 `engine.start` 修坏值；`inventory.seenUids/
   seenSeeded`、`quests.collectedAt/lastCollectionViewAt` 随存档恢复，旧档缺失由 sanitize 播种，
   不制造满屏假「新」。只有 B3 的首帧旧主题一闪。
5. **导出成功/缺片/剪贴板语义。** 真下载返回 null 才记 `lastExportAt`；仅剪贴板/两路都不通
   返回提示不记账；缺片返回「不完整」提示且不记时间戳——这是 `savePlatformClipboard.spec`
   与设计明确的有意口径（本可另议是否记部分导出，非缺陷）。
6. **B35 坏片导出点名。** `corrupt.xuanshu.*` 存在即进 `skipped`，即使主键已写回默认/新档；
   `startupChainFuzz.spec.ts:437-495` 有意钉住「原始内容不在备份里」；不是本轮缺陷。
7. **清档键域与安全边界。** `clearAllSave` 不调用 `localStorage.clear()`（不误伤同源其他
   应用键）；同时清 `yunyin.*` 旧前缀、`corrupt.*` 坏档备份、`xuanshu.notice.corrupt`；
   保留 `xuanshu.boot-theme`/`xuanshu.swSeenVersion`；待写队列只在清干净后丢弃，失败不动
   队列（`P-S2` 与 `clearSave.spec`/`savePersistence.spec` 一致）。`settings` 随档清空见 B1。
8. **重置二次确认与取消路径。** 触发按钮只开框；「再想想」/关闭/背景/Esc/安卓返回都经
   `closeReset` 恢复引擎；损失清单从 `player.reincarnation.count/realmName/daoFruit` 现取；
   `resetConfirmGuard`、`resetDisclosure`、`resetShowsLoss` 全绿；只读页确认不落盘（D9 仅误报）。
9. **写盘失败提示与自动重试。** `flushSaveWrites` 失败留队列、置 `writeFailure`、5s 后重试；
   成功清状态；App 与设置页各自订阅并在状态翻转时提示/消失；`saveFailureNotice.spec` 绿。
   设置页 `saveFailed` 初值读 `saveWriteFailure()`，覆盖订阅晚于启动失败的情况。
10. **离线归来差额台账。** `offlineLedger.spec` 7 条全绿：`qi/herb/ore/page/dust/wudao/age`
    均是结算前后实差；封顶时仍报实际差额；寿元流逝/剩余与顶栏共用 `yearsShown/lifespanPair`；
    连续结算只算增量且盖章幂等（`offlineFuzz.spec` 3 条含 120 组随机状态）。
11. **离线上限与跨世界。** 上限由 `dongfu.offlineCapHours` 单源；`planIdle` 的
    `cappedMs/effectiveMs/overflowMs` 分成时长、9 折、超出三笔；`summary.capped` 与
    `notes` 的 overflow 同口径；`HomeView`/`DongfuView`/卷轴同读该源。`P-W` 4 个界域起点
    （major 0/9/14/18）×洞府 2 级×30h 缺席 `cappedSeconds` 全为 86400，跨世界无分叉。
    短离 9 折说明也在（`offlineCap.spec` 第 3 条）；镇压免折披露见 B4。
12. **离线事件封顶与闭合。** `events = min(round(encounters×chance),40)`，`battles=max(0,
    encounters-events)`；winRate=0 时 `events=0, battles=encounters`；遭遇=事+战不丢场；
    在线/离线/出行窗共用 `exploreEventChance`（古墓 `eventMult` 已接，第十三轮 B1）。
    `offlineModeReward.spec` 5 条与 `offlineParity.spec` 10 条全绿。
13. **离线作用域 / 寿尽 / 时钟 / 可胜性。** `offlineScope.spec`（在途秘境/远征/道侣/器魂不动）、
    `offlineClockSkew.spec`（未来时间与回拨无收益）、`offlineWinnableLoot.spec`（打不过
    零胜零高阶掉落、打得过正常）、`offlineCap.spec` 的寿尽截断/灵气全额外额/充盈分段均绿。
    `offlineWinnableLoot` 的“打不过”分支为 `events=0`，因此 D4 的 pendingEvent 残留也更容易
    在那条路出现（见 D4）。

## 一百二十四、可执行最小复现

以下探针均在基线 `e5066f82` 用临时 spec 实跑并已删除（未保留临时文件）；将片段落到
临时探针（已删）后执行 `vp test run <临时 spec>` 即可复现。
Failing 断言即缺陷读数；P-R4 在 Lead 并发修复后的读数见 §121.5。

### 124.1 R1（D1）：离线普通战灵草/玄铁不吃模式/区域事件倍率（真 Pinia）

```ts
import { describe, expect, it, vi } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { settleOffline } from "./offline";
import { useGameStore } from "@/stores/game";
import { usePlayerStore } from "@/stores/player";
import { useAdventureStore } from "@/stores/adventure";
import { useResourcesStore } from "@/stores/resources";
import { gn } from "@/utils/gnum";

vi.mock("./exploration", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./exploration")>()),
  exploreEventChance: () => 0,
}));
vi.mock("./combat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./combat")>()),
  sampleWinRateRaw: () => 0.5,
  resolveCombat: () => ({ win: true, rounds: 4, playerHpPct: 0.8, log: [] }) as never,
}));

const HOUR = 3600_000;
function run(mode: "normal" | "deep" | "prolonged", eventId?: "yaochao") {
  setActivePinia(createPinia());
  const now = Date.now();
  const g = useGameStore(), p = usePlayerStore(), a = useAdventureStore(), r = useResourcesStore();
  g.markStarted(); g.lastActiveAt = now - 2 * HOUR; g.totalPlaySec = 3600;
  p.major = 4; p.sub = 0; p.age = 100;
  a.markCleared("qingyun"); // 清掉首领，隔离普通战
  if (eventId) p.regionEvent = { regionId: "qingyun", eventId, endsAt: now + 10 * HOUR };
  a.setSession({
    regionId: "qingyun", mode, startedAt: now - 2 * HOUR, endsAt: now + 10 * HOUR,
    nextBattleAt: 0, wins: 0, losses: 0, events: 0, stoneGain: gn(0), expGain: gn(0),
    itemGain: 0, wudaoGain: 0, dustGain: 0,
  });
  const before = { herb: r.herb, ore: r.ore, page: r.page };
  const s = settleOffline(now)!;
  return { wins: s.wins, herb: r.herb - before.herb, ore: r.ore - before.ore, page: r.page - before.page };
}
// 基线：normal/deep/prolonged/yaochao 的 herb 全 280、ore 全 135；page 49/68/117/58
it("D1 deep/prolonged/妖潮均应放大灵草与玄铁", () => {
  const n = run("normal"), d = run("deep"), l = run("prolonged"), e = run("normal", "yaochao");
  expect(d.herb, "deep 灵草").toBeGreaterThan(n.herb);        // 基线失败：280 vs 280
  expect(d.ore, "deep 玄铁").toBeGreaterThan(n.ore);          // 基线失败：135 vs 135
  expect(l.ore, "prolonged 玄铁").toBeGreaterThan(n.ore);
  expect(e.ore, "妖潮 玄铁").toBeGreaterThan(n.ore);
});
```

### 124.2 R2（D2 + D3 + D6）：离线首领战与普通战的归来账遗漏（真 Pinia）

```ts
// 沿用 R1 的 mock 与 setup；不 markCleared，预先 a.addRegionWins("qingyun", 10) 使首领到期
function setupBoss(smartKeep = false) {
  setActivePinia(createPinia());
  const now = Date.now();
  const g = useGameStore(), p = usePlayerStore(), a = useAdventureStore();
  const r = useResourcesStore(), inv = useInventoryStore(), q = useQuestsStore(), st = useSettingsStore();
  g.markStarted(); g.lastActiveAt = now - 2 * HOUR; g.totalPlaySec = 3600;
  p.major = 4; p.sub = 0; p.age = 100;
  a.addRegionWins("qingyun", 10);
  if (smartKeep) st.smartKeep = { ...st.smartKeep, enabled: true, minQuality: 8, minTier: 0,
    junkBelowLine: false, keepCoreAffix: false, keepComboPiece: false, keepPerfectRolls: false, keepSetPiece: false };
  a.setSession({ regionId: "qingyun", mode: "normal", startedAt: now - 2 * HOUR, endsAt: now + 10 * HOUR,
    nextBattleAt: 0, wins: 0, losses: 0, events: 0, stoneGain: gn(0), expGain: gn(0),
    itemGain: 0, wudaoGain: 0, dustGain: 0 });
  const beforeItems = inv.items.length;
  const s = settleOffline(now)!;
  return { s, inv, q, a, r, itemsDelta: inv.items.length - beforeItems };
}
it("D2/D3/D6", () => {
  const { s, inv, q, a, itemsDelta } = setupBoss();
  expect(s.bossWins).toBe(1);
  expect(itemsDelta).toBe(7);                              // 6 普通 + 1 首领入包
  expect(s.equipment.filter((e) => !e.recycled).length).toBe(itemsDelta); // 基线：6 !== 7
  expect(s.equipment.length).toBe(itemsDelta);             // 基线：6 !== 7
  expect(a.session!.dustGain).toBeGreaterThan(0);          // 基线：0（summary.dust=393）
  expect(q.counters.battles ?? 0).toBe(s.battles + s.bossBattles); // 基线：540 !== 541
  // D3 回执：CombatPanel 读 session.dustGain，收尾读 sessionHaulText(...dustGain)
});
```

（D2 回收部分可加 `setupBoss(true)` 与 `markCleared` 对照：`recycledEquipment` 84 vs 84，应差 1；
`P-R2` 读数见 §121.2。）

### 124.3 R3（D4）：离线走满时长 `lastTrip=null`、`pendingEventId` 残留（真 Pinia）

```ts
// 沿用 R1 的 mock；session 1h 前到期、挂机 2h、预置待决际遇
it("D4", () => {
  setActivePinia(createPinia());
  const now = Date.now();
  const g = useGameStore(), p = usePlayerStore(), a = useAdventureStore();
  g.markStarted(); g.lastActiveAt = now - 2 * HOUR; p.major = 4; p.sub = 0; p.age = 100;
  a.setSession({ regionId: "qingyun", mode: "normal", startedAt: now - 2 * HOUR,
    endsAt: now - HOUR, nextBattleAt: 0, wins: 0, losses: 0, events: 0,
    stoneGain: gn(0), expGain: gn(0), itemGain: 0, wudaoGain: 0, dustGain: 0 });
  a.setPendingEvent("ev_spring", now - 5000);
  const s = settleOffline(now)!;
  expect(s.notes.join("\n")).toContain("之行圆满结束");
  expect(a.session).toBeNull();
  expect(a.lastTrip).not.toBeNull();        // 基线失败：null（在线走满会写）
  expect(a.pendingEventId).toBeNull();      // 基线失败：仍为 "ev_spring"
});
```

### 124.4 R4（D5）：满级 `afterWin` 的 exp 未走熔真（纯 Pinia / 现已修复）

```ts
import { afterWin } from "./loot";
import { useEndgameStore } from "@/stores/endgame";
import { toNum } from "@/utils/gnum";
it("D5", () => {
  setActivePinia(createPinia());
  const p = usePlayerStore(), e = useEndgameStore();
  p.major = 20; p.sub = 9; p.age = 100; p.exp = { ...p.expReq };
  const before = { exp: toNum(p.exp), dao: e.daoSource };
  afterWin(REGIONS[0]!, 1, false, undefined);
  // 基线：exp 增加 7.2e15，dao 不变；修复后：exp 不变、dao/routeCultGain 余数累积
  expect(toNum(p.exp)).toBe(before.exp);
  expect(e.daoSource).toBeGreaterThanOrEqual(before.dao);
});
```

（离线满级首领战：`summary.exp` 基线 `{m:2.47,e:15}` / 修复后 0；`summary.daoSource=6`，
注脚仍含「余修尽数熔作道源」。完整 setup 见 §124.3 的 `setupBoss` + `major=20,sub=9,exp=expReq`。）

### 124.5 R5（D7）：导入成功删除 `corrupt.*` 与坏档提示键（纯函数 + 内存 localStorage）

```ts
function memDisk() {
  const d = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => d.get(k) ?? null,
    setItem: (k: string, v: string) => void d.set(k, v),
    removeItem: (k: string) => void d.delete(k),
    key: (i: number) => [...d.keys()][i] ?? null,
    get length() { return d.size; },
    clear: () => d.clear(),
  });
  return d;
}
it("D7", () => {
  const d = memDisk();
  d.set("xuanshu.game", JSON.stringify({ started: true }));
  d.set("xuanshu.player", JSON.stringify({ name: "旧", major: 2 }));
  d.set("corrupt.xuanshu.player", "BROKEN-ORIGINAL");
  d.set("xuanshu.notice.corrupt", JSON.stringify(["player"]));
  d.set("xuanshu.boot-theme", "dark");
  const backup = JSON.stringify({ game: "xuanshu", version: 2, exportedAt: 1,
    data: { game: { started: true }, player: { name: "备份", major: 3, sub: 0 } } });
  expect(importSaveText(backup)).toBeNull();
  expect(d.has("corrupt.xuanshu.player")).toBe(true);       // 基线失败：false
  expect(d.has("xuanshu.notice.corrupt")).toBe(true);       // 基线失败：false
});
```

### 124.6 R6（D8）：清档+回滚双失败（纯函数）

```ts
it("D8", () => {
  const d = new Map([["xuanshu.game", "game-old"], ["xuanshu.player", "player-old"]]);
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => d.get(k) ?? null,
    setItem: (k: string, v: string) => { if (k === "xuanshu.player") throw new Error("quota"); d.set(k, v); },
    removeItem: (k: string) => { if (k === "xuanshu.game") throw new Error("denied"); d.delete(k); },
    key: (i: number) => [...d.keys()][i] ?? null,
    get length() { return d.size; },
    clear: () => d.clear(),
  });
  expect(clearAllSave()).toBe(false);
  expect(d.has("xuanshu.player")).toBe(false); // 盘上真的丢了；基线 UI 仍说「清档没有执行」
});
```

### 124.7 R7（D9）：只读页导出/打开确认框的拦写通报（真 Pinia + 真持久化插件）

```ts
import { bootStores, installStorage } from "@/test/specKit";
import { blockSaveWrites, onBlockedSaveWrite } from "@/utils/storage";
import { useSettingsStore } from "@/stores/settings";
import { engine } from "@/core/engine";
it("D9", async () => {
  installStorage();
  bootStores();
  blockSaveWrites();
  const hits: string[] = [];
  onBlockedSaveWrite((k) => hits.push(k));
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
  useSettingsStore().lastExportAt = Date.now();
  await nextTick(); // 等 persistedstate $subscribe 微任务
  expect(hits).toContain("xuanshu.settings"); // 基线：命中（只读页导出成功却报「这一步没有保存」）
  vi.setSystemTime(new Date("2026-01-01T00:00:06Z"));
  engine.pause(); // openReset/onFilePicked 的同一条路
  await nextTick();
  expect(hits).toContain("xuanshu.game");
  engine.resume();
  vi.useRealTimers();
});
```

`P-S2` 重置键域与 `P-W` 跨世界上限的复现也已在 §121.7、§122.1、§123 中列出读数；
两者为「已守」对照（`clearAllSave` 后仅剩 `other.app.key`、`xuanshu.boot-theme`、
`xuanshu.swSeenVersion`；4 界域 30h 缺席 `cappedSeconds` 均 86400）。

## 一百二十五、运行结果与范围证据

### 125.1 本轮实际跑过的

```text
1) 临时探针 3 个（已删除，副本仅留在 /tmp 供本轮复核；仓库内无残留）：
   vp test run <临时 spec>（离线 / 存档 / 只读三份，已删）
   → Test Files 1 failed | 2 passed (3)，Tests 8 failed | 6 passed (14)
     失败 8 条即 D1（2）/ D2（2）/ D3（2）/ D4（2 中 1 条 D4 的 afterWin 在基线失败、离线
     同屏测试通过）/ D5（1）/ D6（1）；通过 6 条含 P-S2、P-W 与 D6 的 kills 对照
   （D4 修复前的基线读数见 §121.5）
2) 相关既有 spec 46 文件（列表见 §一百一十九）：
   npx vp test run <46 files> → 46 passed / 387 tests passed，退出码 0
3) 写入报告期间工作区出现 Lead 并发修复 D5（src/core/loot.ts、eventEngine.ts、suppress.ts），
   复跑：
   npx vp test run src/core/layeringAudit.spec.ts src/core/importCycles.spec.ts \
     src/core/apexCultivation.spec.ts src/core/loot.spec.ts src/core/eventEngine.spec.ts \
     src/core/suppress.spec.ts src/core/offlineLedger.spec.ts src/core/offlineParity.spec.ts
   → 7 passed + 1 failed；142 tests 中 141 passed
   - layeringAudit.spec.ts 失败：「import store 的处数不超过基线」expected 164 <= 161
     （新增正是 D5 的 3 处 core→stores/apexCultivation import；已另行告知 Lead）
   - D4 探针工作区复验：afterWin exp 不变；离线满级首领战 summary.exp=0、daoSource=6、
     注脚与账一致
4) 工作区并发修复的行为复核（临时探针 临时复核 spec（已删），已删）：
   - 08:27 首轮复核发现 D4/D7 各一处回归（D4 lastTrip 全零回执；D7 有坏档备份时导入恒失败），
     已先报 Lead（详见 §125.4）；
   - 08:28–29 Lead 修正后最终复核（3 tests passed）：
     D3 summary.dust=393 = session.dustGain=393；
     D6 含首领局 counters.battles=541 = summary.battles 540 + bossBattles 1；
     D4 lastTrip={battles:300, record:"胜 150 场 · 负 150 场",
       haul:"得灵石 1,960、修为 221.8万、悟道点 18、拾获 19 件、器灵尘 209",
       events:0, counted:true}，session=null，pendingEventId=null；
     D7 带 corrupt.xuanshu.player + xuanshu.notice.corrupt 的导入返回 null，
       两键原样保留，新档写入成功
5) 最新工作区相关 spec 复跑（47 文件 = 基线 46 + 新增 `audit14Residual.spec.ts`）：
   npx vp test run <47 files> → 47 passed / 391 tests passed，退出码 0
6) 类型检查：npx vue-tsc -b → 退出码 0（基线与最新工作区均 0）
7) 文档检查：本追加节写入后执行 npx rumdl check docs/verification/copy-vs-settlement.md
   → 退出码 0（见收尾补记）
```

### 125.2 没跑的

- 全量 `vp test`（只跑了相关 46 + 并发复验 8 个文件）、`vp check` 全仓门禁、`vp fmt --check`；
- `vp build` / `layout-check` / `ui-smoke` / `offline-check` 真浏览器巡游（本轮未改产品 UI，
  只做静态对账与临时 spec；真浏览器只读页的 D9 误报据真 Pinia + 真实 persistedstate 行为推演）；
- 未对产品源码做故障注入或修复（D3/D4/D5/D6/D7 的并发修复与回退均为 Lead 所做，非本任务）；未提交 git。

### 125.3 范围证据

- 本任务唯一仓库改动：`docs/verification/copy-vs-settlement.md`（本追加节）。
- 基线 HEAD `e5066f82`；审计开始 `git status --short` 为空。收尾时工作区另有 Lead 的
  并发修改/回退（08:29 快照：`M src/core/offline.ts`、`M src/utils/storage.ts`、`M README.md`、
  `M docs/development.md`、`M docs/verification/property-tests.md`、`M scripts/test-report.mjs`、
  `?? src/core/audit14Residual.spec.ts`；本任务未触碰这些文件，唯一改动仍是本文件）。
- 临时探针 spec 3 个（临时探针（已删）、
  临时探针（已删）、临时探针（已删））均已删除（仅 /tmp 留有
  运行副本，未入库）；复核用临时 spec 临时复核 spec（已删） 也已删除；
  `.vitest/vitest-report.json` 为 vitest 副作用（未交付、未提交）。
- 已查既有档案：本文件第九、十、十二、十三轮；`docs/verification/invariants.md`
  B12/B22/B33/B35/B38；`docs/verification/property-tests.md` B35/B38；`docs/design.md`
  8440-8670、13080-13110、911；`docs/development.md` 关于离线/清档/导入的既有轮次。
  D1–D9、B1–B5 均未在既有报告里作为同一问题出现；B1/B3 属设备偏好与缓存边界，
  D8 是第九轮 D4 回滚修复的残余，均已在条目中注明依据。

### 125.4 工作区并发修复与复核观察（截至 08:29 的文件系统快照，可能继续变化）

写入期间 Lead 依据本报告边修边改，工作区多次变化；以下是逐时实测，**不当作最终交付状态**：

```text
08:23:51  Lead 修 D5：loot/eventEngine/suppress 的 player.gainExp → routeCultGain
          探针复验：满级 afterWin exp 不变；满级离线首领战 summary.exp=0、daoSource=6；
          notes「余修尽数熔作道源」与账一致 → 行为有效
08:24:22  layeringAudit.spec.ts 曾红：import store 处数 164 > 基线 161；随后 Lead 将
          CORE_STORE_SITES 161→164 并加 audit14Residual.spec.ts（5 条源判据）
08:25:02  Lead 修 D3/D4/D6（src/core/offline.ts）与 D7（src/utils/storage.ts）
08:27:21  行为复核（当前工作区）：
          D3 session.dustGain=393 = summary.dust=393 → 有效
          D6 counters.battles=541 = summary.battles+bossBattles=541 → 有效
          D4 lastTrip 现在不再是 null，但记成 {battles:0, record:"胜 0 场",
             haul:"得灵石 0、修为 0", events:0}；summary 实际 wins=150/battles=300/
             stone≈1.28e5/exp≈1.11e7/dust=227 → 回归（见下）
          D7 带 corrupt.xuanshu.player 时 importSaveText 返回
             「清空原存档失败,已回滚,原存档未改动」→ 回归（见下）
08:27:44  src/core/loot.ts、eventEngine.ts、suppress.ts、layeringAudit.spec.ts 回到
          HEAD 基线（git status 不再列出）；audit14Residual.spec.ts 仍未跟踪且当前跑红：
          「loot.ts 仍直接 gainExp」（8 files passed / 1 failed，123/124 tests）
08:28      Lead 回滚 audit14Residual 的 D5 段（改为 D3/D4/D6/D7 4 条），并修掉 D4/D7 回归：
          - offline.ts 把「合并本段 session」提到 `if (simSec >= remainSec)` 之前，再调
            stopExploration("complete")
          - storage.ts 把 keepCorrupt 传进 hasSaveKeyLeftover(keepCorrupt)
08:29      最新行为复核（3 tests passed，见 §125.1 第 4 条）：
          D4 lastTrip 含 battles=300/胜 150 负 150/haul 含悟道·拾获·器灵尘；pending=null
          D7 带 corrupt.* 导入成功且坏档保留；D3 dustGain=393；D6 首领计数 541
          47 文件 391 tests 全绿；`audit14Residual.spec.ts`（4 条）绿
```

**D4 修复回归（历史记录：08:27 首轮修复，已报 Lead，08:28 已修正）。** `offline.ts` 走满分支曾直接
`stopExploration("complete")`，但离线普通战/首领战的 `sessionWins/sessionLosses/events/trip`
只累计在局部变量，**尚未写回 `adventure.session`**（合并逻辑只在 `else` 分支）：

```text
实测（session 1h 前到期、挂机 2h、清首领、mock 胜率 0.5）：
summary: wins=150, battles=300, bossBattles=0, events=0, stone≈1.28e5, exp≈1.11e7, dust=227
lastTrip: { battles:0, record:"胜 0 场", haul:"得灵石 0、修为 0", events:0, counted:true }
```

修前 `lastTrip=null`（D4 基线），修后多出一份「胜 0 场、得灵石 0、修为 0」的假回执——
比原问题更误导。修法：走满分支先把本段 `sessionWins/sessionLosses/events/trip`（含
`dustGain`）并入 `adventure.session`，再调 `stopExploration("complete")`；另需注意
`stopExploration` 的 `notify("此行…圆满")` 会与归来卷轴同拍出现，产品是否接受要裁决。

**D7 修复回归（历史记录：08:27 首轮修复，已报 Lead，08:28 已修正）。** `utils/storage.ts` 的
`clearOwnedSaveKeys(true)` 过滤掉了 `corrupt.*`/`xuanshu.notice.corrupt` 的删除，但
`hasSaveKeyLeftover()` 仍扫全部 owned keys，于是一旦本机有坏档备份，清空后必判「有残留」→
`restoreOwnedSaveKeys(backup)` → 返回 `false`。实测：

```text
带 corrupt.xuanshu.player + xuanshu.notice.corrupt 时导入有效备份：
importSaveText(...) === "清空原存档失败,已回滚,原存档未改动"（导入永远失败）
无坏档备份时导入正常（基线行为）
```

修法：leftover 检查与删除循环共用同一份「keepCorrupt 过滤后的 keys」；
`audit14Residual.spec.ts` 首轮只做源码字面量检查，抓不到这个行为回归；08:28 Lead 已补
`hasSaveKeyLeftover(keepCorrupt)` 的源码断言，但仍建议补「有 corrupt.* 时导入成功且坏档
仍在、新档可读」的行为判据（源码字面量判据挡不住同类回归）。

**当前未闭合清单（08:29 快照）：** D1、D2、D8、D9 未见修复；D5 的三处 `routeCultGain`
修改与 `layeringAudit` 161→164 基线当前已回退（`loot/eventEngine/suppress` 又是
`player.gainExp`，`audit14Residual.spec.ts` 已去掉 D5 段、当前 4 条绿）；D3/D4/D6/D7
已修复且行为复核通过。D4/D7 的两条修复回归只留在过程记录里，不再存在。

## 一百二十六、判据建议与遗留

1. **D1**：把离线单场 herb/ore 期望改成读 `dropEntriesFor` 同源结果（或抽公共期望函数），
   判据覆盖 normal/deep/risky/prolonged × 区域事件 × 资源偏向 × 福缘，断言离线普通战
   herb/ore/残页/装备都随 `modeDef.rewardMult × regionEventReward` 同比例；旧实现必须红。
2. **D2**：`afterWin` 返回本场装备/回收明细（或离线首领复用普通战生成入库漏斗），
   `equipmentGained`/`recycledDust`/`recycledEquipment` 一并入账；判据覆盖入包与全回收两态，
   并核「卷轴拾得件数/回收件数 = 行囊与器灵尘实际变化」。
3. **D3**：离线 `trip` 记 dust 并在合并会话处补 `dustGain`；判据覆盖普通战回收、超额折算、
   事件回收、首领回收，断言 `session.dustGain` 与离线净增尘/`sessionHaulText` 同源。
4. **D4**：抽共享 `finalizeTrip`（或离线走满时调 `stopExploration("complete")` 的同一收尾），
   清 `pendingEventId`、写 `lastTrip`、`counted` 标记与 `track`；判据覆盖离线走满后有
   `lastTrip`、无残留待决际遇、且再来一程不受污染。
5. **D5**：保持 `routeCultGain` 在 afterWin/eventEngine/suppress 的替换；同步
   `CORE_STORE_SITES` 基线或重组接线，修好 `layeringAudit.spec`；补判据：`atMaxRealm`
   下 afterWin/际遇/镇压修为都只进道源、不进 exp，并核离线归来 summary 无「修为 +X」+
   「余修尽数入炉」并排。注意 `offline` 与 `loot` 的循环依赖已由 `importCycles.spec` 守住。
6. **D6**：离线首领胜/败都补 `track("battles")`（胜另有 `kills`/`bossKills`）；判据断言
   含首领的离线段 `counters.battles === summary.battles + summary.bossBattles`，
   与在线 `runBattle` 一致。
7. **D7**：导入成功不删 `corrupt.*`（如产品决定保留），或把 `corrupt.` 排除在导入清理外；
   若决定删，必须在设置页文案与导入确认框明确告知。判据覆盖「有坏档备份时导入成功后
   原文仍在」「导入失败不丢原文」。
8. **D8**：让清档返回/回执区分「删除失败且已回滚」与「删除失败且恢复失败」，后者复用
   导入的「请勿刷新、先尝试导出备份」；补双失败判据（与第九轮 D4 的单失败对照）。
9. **D9**：只读页导出不写 `lastExportAt`（或静默此次记账），`openReset`/`onFilePicked` 在
   `saveReader` 下不 `engine.pause()`（只读页无心跳）；判据：只读页导出与打开确认框
   不触发 `onBlockedSaveWrite`，导出成功回执仍出现。
10. **边界 B1–B5**：B1 由产品决定重置是否保留 `settings`（或在确认框点明设置回默认）；
    B2 只读页置灰/内联原因；B3 导入后同步首帧 boot 主题；B4 补「镇压收益免折」口径；
    B5 修正 `savePlatform` 注释。另：`game` 坏片时设置页不可达、B38 `game:{}` 等问题仍按
    既有登记不重报。
11. **遗留（08:29 工作区快照，详见 §125.4）**：D3/D4/D6/D7 已在工作区修复并行为复核通过
    （D4 曾出现 lastTrip 全零回归、D7 曾出现有坏档时导入恒失败，均已修正；建议把这两条
    行为判据补进 `audit14Residual`，其现有检查仍以源码字面量为主）；D5 三处改动与
    `layeringAudit` 基线改动当前已回退，`audit14Residual.spec.ts` 已去掉 D5 段，D5 仍是
    待收口真缺陷；D1、D2、D8、D9 尚未见修复。建议 Lead 按「D1/D2 离线产出账 → D8/D9
    回执/只读 → D5 熔真（连同 layeringAudit 基线）→ 补行为判据」收口；本轮未做真浏览器
    验证与全量门禁，D9 的真浏览器单传/多标签复验仍待补。

# 第十五轮：市集 / 师徒 UI 同源审计（基线 HEAD `353842ca`）

本轮只读审计：审计开始时工作区干净（`git status --short` 为空，HEAD `353842ca`），
**未修改产品源码、未提交 git**；唯一仓库改动是本追加节。所有 `file:line` 按基线 HEAD 引用。
范围：市集（`MarketView.vue`、`stores/market.ts`、`stores/bounty.ts`、`core/marketService.ts`、
`core/bountyService.ts`、`core/marketOverview.ts`、`ui/marketShelf.ts`、`ui/marketBounty.ts`、
`MarketArcade.vue`、`MarketChapterRail.vue`、`useReturnSettle.ts`、`App.vue` 归来一拍）与
师徒（`ApprenticeView.vue`、`stores/apprentice.ts`、`core/apprenticeService.ts`、
`data/apprentices.ts`、`DongfuView.vue` 门庭入口、`MentorDialog.vue`、`core/mentorService.ts`、
`ui/mentorBehaviorAxes.ts`、`data/mentors.ts`、`data/counterText.ts`、`CharacterView.vue` 师承入口）。

先查档案：`docs/verification/invariants.md` §3.13–3.14（MK-1~MK-5、BT-1~BT-5 已证）、
`property-tests.md` 的 F29 / F43 / B12 / B15–B18 / B73–B75 / B48 与第五、三十六、三十八批、
本文件第三轮（坊市/悬赏/弟子逐页对账）、第六轮（回执对称）、第七轮（66.2 悬赏空板）、
第八轮（只读闸）、第十四轮（存档/离线）。已登记项不重报，只记**新发现的残留、边界与误报**。

## 一百二十七、结论摘要（第十五轮 · 市集 / 师徒）

| 判定 | 数量 | 条目 |
| --- | ---: | --- |
| 真缺陷（新发现，基线实测，已先报 Lead） | 2 | D1 门庭「案头一令」仍用裸 `/` 把库存与水量线拼成「灵草 5/30」，与同页已收口的「· 水位 30」分叉；D2 坊市货架章首承诺「买不起或行囊满，都在摊签上列出差额」，但行囊满只显示「行囊已满」、不列差额，且双缺时隐藏灵石短差 |
| 新登记边界 / 观察 | 6 | B1 悬赏空板只剩市桥图仍写「赏 已尽」；B2 只读/空货架态仍印「0 / 0 件可买」「一架未动」「换货 00分00秒」「下一架货在 00分00秒 后换新」；B3 导入/坏档超席位弟子不被修形夹回，界面出现「已收满 5/1」「5 / 1 席」；B4 真传跨世之缘随继承的 100 羁绊每世重复凝结（注释称「不每世重演」）；B5 墙钟结算只在启动或进对应页面时发生，停在别页时到点的寄卖/弟子不自动入账不通报；B6 师承契合显示 `toFixed(2)` 与分档阈值打架（同为 `0.20` 可一平平一相合） |
| 观察（不改产品） | 3 | O1 `taskYield` 注释仍写旧的 `(level*7)%len` 哈希；O2 `claimAllAuto` 0 成交静默 / `buySlot` 无 `missing` 分支 / 坏档无名寄卖无回执；O3 无「可一键交」单时悬赏册口 `detail` 为空，与 layout-check 的「三摊册口都报非空 fact」判据在别的存档态下会分叉 |
| 误报排除 / 已守复核 | 13 类 | 见 §一百三十二 |

基线结论：市集与师徒的**数值主链**（价格 / 守恒 / 短差 / 派活产出 / 收割 / 回执）大量已被
MK-1~MK-5、BT-1~BT-5、`apprenticeRosterFuzz` 与第三、六轮守住；本轮两条真缺陷都是
**界面文案/口径层的残留**，不是结算算错。两条缺陷都未改产品，建议最小修复见 §一百三十五。

## 一百二十八、口径与覆盖

```text
市集页        views/MarketView.vue（三册：货架 / 悬赏 / 寄卖与即时柜；今日行市；市桥图）
              components/market/MarketArcade.vue、MarketChapterRail.vue
              ui/marketShelf.ts（验货签 view model）、ui/marketBounty.ts（悬赏零态字段）
市集 store    stores/market.ts（货架 sync / buy、寄卖 consignEquip / collectConsign、sellPill / sellMaterial、sanitize）
              stores/bounty.ts（订单 sync / claim / claimWithReceipt / claimEquipWithReceipt / sanitize）
              core/marketService.ts、core/bountyService.ts、core/marketOverview.ts
              data/market.ts、data/bounty.ts
师徒页        views/ApprenticeView.vue（今日门庭 / 案头一令 / 四门存底 / 值日簿 / 门规）
              components/apprentice/ApprenticeCourt.vue
              components/character/MentorDialog.vue（择师谱 / 师承帖）、views/CharacterView.vue 入口
师徒 store    stores/apprentice.ts（sync / dispatch / dispatchAllToNeed / collectFinished / recruit / resetForRebirth / sanitize）
              core/apprenticeService.ts、data/apprentices.ts
              core/mentorService.ts、ui/mentorBehaviorAxes.ts、data/mentors.ts、data/counterText.ts
联动          stores/player.ts（师承 mods 进 finalStats / celestialStats / permanentMods）、
              core/progress.ts（acquirePill / acquireEquipment）、core/loot.ts（recordEquipmentGained）、
              stores/inventory.ts、stores/quests.ts、stores/lore.ts、stores/resources.ts
              views/DongfuView.vue（门庭入口读数）、components/character/ReincarnationDialog.vue
              composables/useReturnSettle.ts、App.vue（启动归来一拍）
参考档案      invariants.md §3.13–3.14（MK/BT）、property-tests.md F29/F43/B12/B15–B18/B73–B75/B48、
              本文件第三轮 §17–19、第六轮 §45、第七轮 §66.2、第八轮只读闸、第十四轮
既有判据实跑 见 §一百三十四（47 个 spec 全绿；vue-tsc -b 通过）
```

## 一百二十九、审计表

`判定` 列：真缺陷 / 边界 / 观察 / 已守。行号按基线 HEAD `353842ca`。

| # | 范围 / 动作 | 源码位置 | 界面承诺 / 实测 | 判定与结论 |
| ---: | --- | --- | --- | --- |
| 1 | 坊市购入 · 丹药 | `MarketView.vue:731-780`、`stores/market.ts:202-205` | 名称 ×`slot.count`、价格 `slot.price`；`buy` 扣同一 `price`、`acquirePill(slot.pillId, slot.count)` | 已守（MK-2 已证；`marketDesk.spec` 件数回归复跑） |
| 2 | 坊市购入 · 材料 | `MarketView.vue:742-758`、`stores/market.ts:206-207` | 名称 ×`slot.count`；`resources.addSmall(slot.matId, slot.count)` | 已守（F69 修后读 `slot.count`，第三轮缺陷 1 复核） |
| 3 | 坊市购入 · 兵刃 | `MarketView.vue:760-814`、`stores/market.ts:208-219` | 预览 `marketEquipInstance(slot, stockedAt)` 与入包同一件；`acquireEquipment(..., keepExactly:true)` 失败退款 | 已守（同源；退款/不标 sold 由源码判据守住） |
| 4 | 坊市购入 · 禁用与原因 | `MarketView.vue:817-833`、`stores/market.ts:191-221` | 已售 / 行囊已满 / 尚差 N 石；`buy` 依次 sold / bagfull / poor / expired | 已守（原因与结算同序）；**文案过度承诺见 D2** |
| 5 | 坊市购入 · 换货竞态 | `stores/market.ts:191-198` | 跨窗口 `buy` 返回 `expired`、不扣钱不入袋、不标旧格 | 已守（`market.spec` 回归） |
| 6 | 坊市购入 · 空货架首购 | `stores/market.ts:196`、`invariants.md` BL-4 | `before.length === 0` 时 `sync` 在同一次 `buy` 上货成交；界面空货架不渲染购买入口 | 已守（不可达边界，既有登记） |
| 7 | 坊市购入 · `missing` 分支 | `MarketView.vue:357-367`、`stores/market.ts:199-200` | `buySlot` 未处理 `r === "missing"`（无 toast）；正常渲染下格号来自当前 `stock`，不可达 | 观察 O2（不可达） |
| 8 | 坊市即时柜 · 售丹 | `MarketView.vue:380-385`、`stores/market.ts:283-291` | 仅可炼丹、每颗 `pillSellPrice`；扣 1 枚、入账同值；成功/失败回执齐 | 已守（MK-3；回执数同源） |
| 9 | 坊市即时柜 · 售草 / 售铁 | `MarketView.vue:386-403,1232-1268`、`stores/market.ts:293-305` | 置灰读 `materialSellShortfall`；灵草传 `resources.herb`（Σ五档）与 `spendHerbsAll` 同口径；入账 `materialSellPrice(major)` | 已守（第二轮 F-售草门 + 本轮实跑 `marketHerbSellGate`） |
| 10 | 坊市寄卖 · 上架 | `MarketView.vue:1136-1203`、`stores/market.ts:225-246` | 候选价 `consignPrice(tier, rank)` 与入格价同函数；满 2 格拒收；离包即定；失败回执齐 | 已守（MK-5） |
| 11 | 坊市寄卖 · 到期入账 | `MarketView.vue:1128-1152`、`stores/market.ts:248-273` | 「售出得 X 灵石 / 倒计时 / 真实进度」；`collectConsign` 逐笔按 `p.price` 入账、返到期名；挂载与启动各有通报 | 已守（第六轮 §45 行 16；本轮复跑）；墙钟时机见 B5 |
| 12 | 坊市寄卖 · 空/无名坏档 | `stores/market.ts:266`、`MarketView.vue:83-84` | `p.name` 为空时不 push 入 `credits`：钱照入但无通报（坏档/手改档，正常写入恒有名） | 观察 O2（坏档不可达） |
| 13 | 悬赏 · 订单内容与酬劳 | `MarketView.vue:956-1010`、`core/bountyService.ts:105-140` | 募材 30 件 / 募丹 ×3 另有悟道 / 贡器 ≥本境阶；界面读 `o.reward`、`o.extra`、`equipBountyReward(o.tier, 0)` | 已守（BT-1；赏格低于坊市购入，无套利） |
| 14 | 悬赏 · 缺口 / 置灰 / 交货 | `MarketView.vue:400-410,1011-1019`、`core/marketOverview.ts:38-68`、`stores/bounty.ts:129-198` | `bountyStatus` 同供置灰、行内短差、一键可交数；`claimWithReceipt` 验货→扣货→入账→盖章 | 已守（BT-2；`bountyReceipt.spec` 复跑） |
| 15 | 悬赏 · 贡器点选 | `MarketView.vue:406-427,485-531,575-592,1024-1091`、`stores/bounty.ts:186-208` | 候选按 `e.tier ≥ slot.tier`；行内价 `equipBountyReward(it.tier, rank)`；只扣点选件；回执读实收 | 已守（BT-3/B75/E1） |
| 16 | 悬赏 · 一键领取 | `MarketView.vue:452-483`、`stores/bounty.ts:136-177` | 只收现成非贡器；`autoClaimable` / `autoClaimableBounties` / `bountyDesk.detail` 同源；回执累计实收 | 已守（B16 修复）；换版当刻 0 成交静默见 O2 |
| 17 | 悬赏 · 换版边界 | `stores/bounty.ts:121-147`、`MarketView.vue:91-97` | 窗口内不换、到点换；单次 `claim` 踩到换版判 `expired`；视图批量先记板引用 | 已守（BT-4/B16；`marketExpiry`/`bountyFuzz` 实跑） |
| 18 | 悬赏 · 空板三处读数 | `ui/marketBounty.ts:51-62`、`MarketView.vue:128,202-209`、`MarketArcade.vue:80-83` | 章首/册口/正文：`悬赏 空着 · 待换榜` / `悬赏板空着`；市桥图仍写「赏 已尽」 | 边界 B1（§66.2 残留；只读/坏档态） |
| 19 | 坊市 · 三摊册口 / 市桥图 | `MarketView.vue:176-255`、`MarketArcade.vue`、`MarketChapterRail.vue` | 货 / 赏 / 寄读 `marketPulse` 与 `bountyDesk`；市桥图按当前册点亮；最近寄卖归账读 `nextConsign` | 已守（`marketDesk.spec` 复跑）；空板见 B1、空货架见 B2 |
| 20 | 坊市 · 货架空态 | `MarketView.vue:180-195,252-256,698-700,928`、`stores/market.ts:180-188` | 只读/空库存时：章首 `可买 0 / 0 件`、册口 `一架未动`、时钟 `换货 00分00秒`、先手 `下一架货在 00分00秒 后换新`；正文却说「货架空着 —— 时辰一到自会换新」 | 边界 B2（只读页不 sync 为既有设计） |
| 21 | 坊市 · 货架章首文案 | `MarketView.vue:698,817-833` | 承诺「买不起或行囊满，都在摊签上列出差额」；行囊满只显示「行囊已满」，不列差额；双缺时隐藏灵石短差 | **真缺陷 D2**（低危·文案） |
| 22 | 坊市 · 验货签 | `ui/marketShelf.ts:70-159`、`MarketView.vue:264-310,836-920` | 战力/当前对照/平铺/词条/固有/共鸣/成色都读同一 `marketEquipView`；不落库预览与购买再生同件 | 已守（`marketShelf.spec` 6 条复跑） |
| 23 | 坊市 · 铃铛/翻页/窗口 | `MarketView.vue:500-567`、`core/inventoryRender.ts` | 候选与寄卖按渲染窗口铺开；续开/回翻按钮数值读同一 `nextRevealCount`/`previousListStep` | 已守（`marketDesk.spec` 复跑；本轮未改） |
| 24 | 坊市 · 购入装备联动图鉴/成就 | `core/loot.ts:100-106,239-253`、`stores/market.spec.ts:104-131` | `keepExactly` 仍走 `recordEquipmentGained`：`noteEquipSeen` + `track("equipsGained")` + `collect("equip")` + 品质成就 | 已守（`market.spec` 实测通过） |
| 25 | 坊市 · 购入丹药联动丹方录 | `core/progress.ts:99-105`、`stores/market.spec.ts:87-102` | `buy` 成功后 `inventory.pills` 入账且 `collections.pill` 收录 | 已守（`market.spec` 实测通过） |
| 26 | 购买 / 售出资源守恒 | `invariants.md` MK-2/3、`marketLifecycleLaws.spec`、`marketLedgerFuzz` | 买：扣标价、到货标称；卖：扣 12 材 / 1 丹、入对应价；坏价归零不动账 | 已守（本轮 47 个相关 spec 全绿） |
| 27 | 市集写入与只读页 | `stores/market.ts:180-188,249-251`、`stores/bounty.ts:121-128`、`stores/readOnlySettle.spec` | 只读页不换架/不换榜/不自售；买/寄卖在内存成功为第 206 轮既有设计（`invariants.md:2500`） | 已守（既有设计；不重报） |
| 28 | 弟子 · 收徒价 / 席位 / 尚差 | `ApprenticeView.vue:153-158,474-484`、`stores/apprentice.ts:250-265`、`data/apprentices.ts:168-170` | 价 `apprenticeRecruitCost(major)`、席 `apprenticeSlots(major)`；按钮置灰 = 满席 ∨ 灵石短；`recruit` 同判并 `spendStone` 同价 | 已守（第三轮表 17）；超席位坏档见 B3 |
| 29 | 弟子 · 收徒成功/失败回执 | `ApprenticeView.vue:193-208`、`stores/apprentice.ts:250-265` | full / poor 有 warn；ok 报「收得弟子「名」」，名字取刚 push 的那条 | 已守（`actionReceiptSymmetry.spec` 复跑） |
| 30 | 弟子 · 四门存底与调度案 | `ApprenticeView.vue:211-331`、`core/apprenticeService.ts:304-380` | 四行库存/水位/分数/并列态读 `apprenticeDispatchPlan` 同一份；目标门、令面正文与按钮目标同源 | 已守（`apprenticeDispatch.spec`、`apprenticeDesk.spec` 复跑） |
| 31 | 弟子 · 案头一令水位文案 | `ApprenticeView.vue:321-332` vs `:587-596` | 存底格已改「5 · 水位 30」；令面仍拼 `灵草 5/30`（裸 `/`） | **真缺陷 D1**（低危·文案；见 §一百三十） |
| 32 | 弟子 · 一键派发 | `ApprenticeView.vue:254-270,514-532`、`stores/apprentice.ts:238-248` | 按钮文案/目标读同一 `dispatchPlan`；回报 N 为 store 实际派出数；目标与落库同拍读同一库存快照 | 已守（第六轮表 8；本轮复跑） |
| 33 | 弟子 · 单门派活票面 | `ApprenticeView.vue:395-438,734-826` | 签只选中、票尾确认才派；票面说明/真实所得/本命倍率/锁定时长齐；失败清签并 warn | 已守（`apprenticeDesk.spec` 复跑） |
| 34 | 弟子 · 归来可得（在途/候差） | `ApprenticeView.vue:161-186,728-731,759-771,799-802` | 与 `apprenticeSpoils(archId, spec, rewardMajor ?? major, level)` 同一函数；在途按出发境界、候差按当前境界；无随机 | 已守（R-预览与收割同源；`apprenticeReapText` 同 spoils） |
| 35 | 弟子 · 收割/升级/羁绊 | `stores/apprentice.ts:204-220`、`core/apprenticeService.ts:199-230` | 到点才收、幂等；产出入账（灵草按出发档品级）；level+1 封顶 20、bond+1；重复收不重复发 | 已守（`apprenticeRosterFuzz` 复跑；`apprentice.spec` 16 条） |
| 36 | 弟子 · 回归说明与门规 | `ApprenticeView.vue:834-889`、`stores/apprentice.ts:204-220` | 「每完工一趟升一级(封顶 20)」「本命 ×1.25」「羁绊只记称谓」「真传(100 趟)转世凝缘」「关闭页面亦照算、归来入账并逐名通报」 | 已守（数值/门槛均读常量）；墙钟到点时机见 B5，凝缘重复见 B4 |
| 37 | 弟子 · 跨世之缘凝缘/携带 | `stores/apprentice.ts:185-201,272-277`、`data/apprentices.ts:194-209` | 真传 max≥100 → karma=100；starter 带 bond 入场、karma 清零；重复 sync 不复制 | 已守（`apprentice.spec` 6 条）；每世重复凝缘见 B4 |
| 38 | 弟子 · 寻宝取丹单调/门槛 | `core/apprenticeService.ts:75-150`、`apprenticeSeekPill.spec.ts` | 等级 1→20 品阶单调不降、满级落池尾；`minRealm ≤ major`；确定性；胚子只取可炼丹 | 已守（5 条全绿） |
| 39 | 弟子 · 坏档修形 | `stores/apprentice.ts:102-178`、`formal/apprenticeSanitizeLaws.spec`、`apprenticeCrossSaveFuzz` | uid 去重、坏原型丢弃、等级 1..20、羁绊非负、归期域、rewardMajor 夹 [0,MAX_MAJOR]、幂等 | 已守（B73/B74/F43）；**席位数未夹**见 B3 |
| 40 | 弟子 · 寻宝丹入图鉴 | `stores/apprentice.ts:74-88`、`core/progress.ts:99-105`、`apprentice.spec:88-102` | `acquirePill` 同时入背包与 `collections.pill` | 已守（现有回归） |
| 41 | 弟子 · 门庭入口 / 洞府摘要 | `DongfuView.vue:30-32,111-115,368-375`、`stores/apprentice.ts:187-201` | 在途/门下/待命读同一 `apprentices`；白送 starter 由启动 sync 负责 | 已守（正常态）；墙钟到点/新世同步延迟见 B5 |
| 42 | 师承 · 四脉择师与永久代价 | `MentorDialog.vue:155-211,218-249,277-343`、`stores/player.ts:1517-1520` | 择签只进 `pendingMentor`，确认才 `adoptMentor`；已拜师不可改投；`rebirth` 不重置 mentor | 已守（`mentorService.spec`、`characterDossier.spec` 复跑） |
| 43 | 师承 · 词条并入终局属性 | `stores/player.ts:319-322,388-401,460-487`、`data/mentors.ts` | 8 个师承词条全部接进 `selfModSources` → `finalStats`/`celestialStats`/`permanentMods`；来源明细名为「师承」 | 已守（`mechanismVisibility.spec` 名单 + 代码核对） |
| 44 | 师承 · 行为契合与行为轴 | `core/mentorService.ts:27-78`、`ui/mentorBehaviorAxes.ts:60-76`、`data/counterText.ts` | 权重表唯一一份；轴只报行为名不报权重；四脉两侧齐、不重叠；契合阈值与文案/band 用同 >0.2 / <-0.2 | 已守（`mentorBehaviorAxes.spec` 6 条、`counterText.spec` 6 条、`mentorService.spec` 7 条全绿）；**显示精度撞阈值见 B6** |
| 45 | 师承 · 入口与评价 | `CharacterView.vue:599-611,1018-1021`、`MentorDialog.vue:25-38` | 未拜师「拜师」；已拜师显示 `名号·门风 | 师尊评语` 并入口为「求教」；弹窗 dossier 与入口同一 `mentorVerdict` | 已守（同源）；「求教」只开只读师承帖属既有交互（未按缺陷计） |

## 一百三十、真缺陷（D1–D2，基线实测）

### 130.1 D1 门庭「案头一令」仍用裸 `/` 把水位线拼成「灵草 5/30」

**两处口径。** 门庭存底格已在 `ca46a8d0`（`fix(apprentice): 门庭存底的 / 是水位线不是上限`）
改成：

```text
src/views/ApprenticeView.vue:596  >{{ row.stock }}<small> · 水位 {{ row.waterline }}</small>
```

其上方注释写明缘由（`ApprenticeView.vue:587-590`）：

```text
库存与水位线之间**不写裸斜杠** —— 全站其余每一处 `/` 都读作「当前 / 上限」……
写成「灵草 360/30」会被读成「有 360,上限 30」—— 一个溢出十倍的
危险信号,或者干脆读成算错了。
```

而**同一屏、同一批数字**的「案头一令」注脚仍这样拼（`ApprenticeView.vue:321-332`）：

```ts
return `${row.sourceText} ${formatGN(row.stock)}/${formatGN(row.waterline)} · 四门缺度最高；落印即齐发。`;
```

**实测（P1，真 Pinia + 源码断言）。** `apprenticeDispatchPlan({ herb: 5, ore: 9, wudao: 4, dust: 100 })`
给出唯一目标 `herb`（`score = 30/(5+1) = 5`，其余 ore/study/adventure 均为 2），该行
`stock=5, waterline=30`，令面正文就是：

```text
灵草 5/30 · 四门缺度最高；落印即齐发。
```

同一屏下方四门存底对同一行写的是「草 灵草 5 · 水位 30」。`apprenticeWaterline.spec` 只
扫了 `apprentice-depot__value` 这一格（`src/ui/apprenticeWaterline.spec.ts:46-69`），
没扫描 `dispatchOrderNote`。

**影响。** 不报错数（令面目标行的 `stock` 在数学上恒小于 `waterline / 2`：非冒险目标的
score 要高于冒险门的保底 2，即 `waterline / (stock + 1) > 2`；冒险走器尘时同理），
所以不会出现「360/30」那种十倍溢出读数。但**同一事实在同页出现两种符号**：上面首次
决策行把 `水位线` 伪装成全站通行的「当前/上限」形式，下面依据行又老实写「水位」。
玩家若刚看过背包里确有 360 灵草，会看到令面报「灵草 5/30」而无法判断 30 是上限还是
水位；这正是 `ca46a8d0` 要堵的那类误读，只是换了个位置。同时两处数字格式也不一致
（令面走 `formatGN`，存底格走裸 `row.stock`）。

**建议修法（最小）。** 与存底格共用一处表述（例如 `灵草 5 · 水位 30`，或抽
`apprenticeNeedLine(row)` 给两处共用）；在 `apprenticeWaterline.spec` 增一条：库存与
水位线不许在任何界面表达式里用裸 `/` 相连，并核对令面仍读 `row.stock` / `row.waterline`
（防退化成手抄）。

### 130.2 D2 坊市货架章首承诺「行囊满也列差额」，实际只显示「行囊已满」

**界面承诺。** `MarketView.vue:698` 的货架章首说明：

```text
时辰一到自会换新；买不起或行囊满，都在摊签上列出差额。
```

**实际分支。** 兵刃摊签的禁用与文案（`MarketView.vue:817-833`）：

```text
:disabled = slot.sold || (slot.kind === 'equipment' && inventory.bagFull) || !resources.hasStone(slot.price)
文案     = 已售 ? "已售" : (equipment && bagFull) ? "行囊已满" : hasStone ? "购入" : `尚差 ${formatGN(stoneShort)} 石`
```

- 行囊满时只有一个状态词「行囊已满」，**没有差额**（既无「尚差 1 格」，也无别的数）；
- 行囊满且灵石不足时，按上式先命中 `inventory.bagFull`，**灵石短差被整个隐藏**；
- 存储侧同样先判 bagfull 再判 poor（`stores/market.ts:201-203`），所以「行囊已满」本身
  没报错原因——错的是章首那句「都在摊签上列出差额」与摊签实际呈现不一致。

**实测（P2，真 Pinia）。** 把行囊填满（`inventory.bagFull === true`）、钱包置 0、
货架放一格 `kind:"equipment", price:gn(100)` 的兵刃：`resources.hasStone(gn(100)) === false`，
UI 分支得到 `行囊已满`，`market.buy(0)` 返回 `bagfull`（不扣款、不退钱分支），
`MarketView.vue` 中不存在 `行囊已满 · 尚差` 形态。

**同仓对照。** 这不是本仓的通行写法：装备详情里「已佩且行囊满」写的是
「行囊已满 · 尚差 1 格」（第三轮表 38，`EquipmentDetailDialog.vue:327`），
槽位候选用的是正文「行囊满」+ `title`/`aria-label`「尚差 1 格」（第三轮表 45）。
`市场` 这一格是第三个「行囊满」出口，却既无格数差，也没在双缺时露出灵石差。

**影响与修法。** 玩家在行囊满且钱也不够时，只看到「行囊已满」而看不到自己还差多少石；
即使只看单个原因，也读不到「差 1 格」这个可执行信息。最小修法二选一：

1. 改章首文案：把「买不起或行囊满，都在摊签上列出差额」改成分别准确的说法
   （买不起列尚差石、行囊满列原因），这是零风险的最小修；
2. 或把摊签禁用词改为 `行囊已满 · 尚差 1 格`（容量用 `engineHolding` 的容量常数，不手写），
   并在双缺时至少在 `title` / `aria-label` 里并列「尚差 X 石」（按钮宽度不够时）。

**回归建议。** `marketDesk.spec` 目前只断言了文案包含「行囊已满」和「尚差 N 石」两条
分支存在；补一条真 Pinia：行囊满 + 灵石不足时摊签文案不含误导承诺、且原因与 `buy`
返回码一致；再决定是否要把容量差写出来。

## 一百三十一、新登记边界与观察（B1–B6 / O1–O3）

### B1 悬赏空板：章首已改「空着」，市桥图仍写「赏 已尽」

- 位置：`MarketView.vue:128`（`bountyDeskFields(marketPulse, bounty.orders.length)`）、
  `ui/marketBounty.ts:51-62`、`components/market/MarketArcade.vue:80-83`。
- 第七轮 §66.2 登记过「0 张订单被说成已交完」，随后 `cde3bdfb` 给 `bountyDeskFields`
  加了 `ordersTotal`，章首/册口/正文改为「悬赏 空着 · 待换榜」；但市桥图只收
  `bounties` / `bountiesTotal` 两个数，**空板与全交完在它看来都是 0**，仍写「赏 已尽」。
- 实测（P3）：`marketOverview([], [], HOLDINGS, 0)` → `openBounties: 0`、`claimableBounties: 0`；
  `bountyDeskFields(..., 0)` → `value: "空着"`、`detail: "悬赏板空着 · 换榜后再看"`；
  `MarketArcade` 条件 `bountiesTotal > 0 ? ... : "赏 已尽"` → 市桥图「赏 已尽」。
- 可达性：写者页挂载即 `bounty.sync` 生成 4 单，所以主要是**只读页/坏档订单表被清空**时
  长期可见；属于第七轮边界的残留半边。建议：把 `bountyDesk` 的零态标签（或订单张数）
  一并传给市桥图，空板写「赏 空」/「未开榜」，与正文同词。

### B2 只读/空货架：`0 / 0 件可买`、`一架未动`、`换货 00分00秒` 与「自会换新」并存

- 位置：`MarketView.vue:180-195,252-256,698-700,928`、`stores/market.ts:180-188`。
- 实测（P3）：只读页（`saveReader=true`）且持久化货架为空（例如坏档/首次写者未落盘前
  并开的第二个标签）时，`market.sync(now)` 直接 return，`stock=[]`、`stockedAt=0`；
  于是 `marketRemainingSec(0, now)=0`，`marketOverview([], ...)` 给 `goodsTotal=0`、
  `availableGoods=0`。界面同时渲染：
  - 页头时钟「换货 00分00秒」；章首 `可买 0 / 0 件`、`meta="换货 00分00秒"`；
  - 册口货架格 `0 / 0 件可买` + detail「一架未动」；
  - 正文空态「货架空着 —— 时辰一到自会换新。」；
  - 今日行市「这一市暂无现成可做 / 下一架货在 00分00秒 后换新」。
- 只读页按 `usage.md:161` **不结算货架换新**，所以「自会换新」「下一架货在 0 秒后换新」
  在这页是假的；`0 / 0 件` 与「一架未动」重复了悬赏零态修过的那种 `0/0` 形状。
- 写者页挂载即 `sync` 补满 6 格，故正常游玩不可达；只读/坏档态才出现。建议同 B1：
  空货架走自己的零态文案（「只读快照 · 未上货」/「货架未开」），不以 0 分母报数，
  也不在只读页倒计时到点时仍承诺换新。

### B3 导入/坏档超席位弟子不被修形夹回，出现「已收满 5/1」

- 位置：`data/apprentices.ts:168-170`（`apprenticeSlots(major)=min(5, 1+floor(major/4))`）、
  `stores/apprentice.ts:102-178`（sanitize 只校验每位弟子自身字段，不校验总数 ≤ 席位）、
  `ApprenticeView.vue:155`（`slotsFull = total >= slots`）、`:474-484`（`已收满 N/N`）、
  `:505`（`:fact="\`${pulse.total} / ${slots} 席\`"`）、`ApprenticeCourt.vue`。
- 实测（P4，真 Pinia）：境 0（`apprenticeSlots(0)=1`）导入 5 名不同 uid 的合法弟子，
  `sanitize()` 全部保留（同 archId 不同 uid 本来就允许，B73 口径）；`recruit(0)` 返回
  `"full"`；界面会显示「5 / 1 席」「已收满 5/1」，门庭图把前 5 个节点画在只有 1 席的
  图上（`nodes.slice(0,5)`）。正常写入口（`recruit`）按 `slots` 拦截，不可能产生超员，
  只有导入/手改档可达。
- 判定：坏档边界。不建议直接删玩家弟子（与 B73「不替玩家删」同精神）；可考虑在
  sanitize 之后由 UI 对 `total > slots` 单独报「异常席位」并向 Lead 报诊断，或产品裁决
  是否按新境裁到 `slots`。至少 `已收满 5/1` 这种读数不应作为正常口径展示。

### B4 真传跨世之缘会随继承的 100 羁绊每世重复凝结

- 位置：`stores/apprentice.ts:185-201`（sync 把 `rebirthKarma` 写进 starter 的 `bond` 后清零）、
  `:272-277`（`resetForRebirth` 用当前弟子 `max(bond) >= BOND_TRUECODE_MIN` 重新凝缘）、
  `data/apprentices.ts:194-209`（真传 min 100）。
- 实测（P5，真 Pinia）：某世有 `bond=100` 的弟子 → `resetForRebirth()`：`rebirthKarma=100`；
  `sync()`：新 starter `bond=100`、`rebirthKarma=0`；再 `resetForRebirth()`（模拟新世未经
  任何派活就结束）：`rebirthKarma` 又是 `100`。也就是说**一旦达成过一次真传，此后每一世
  starter 一进场就是「真传 · 100 趟」**，并继续凝缘。
- 口径冲突：`stores/apprentice.ts:185` 注释写「一次性携带,不每世重演」，commit
  `404308bf` 的提交说明也写「一次性携带后清零(不每世重演)」；但 `resetForRebirth`
  把继承来的 100 当成「这世教出过真传」重新计一次。UI 门规 `ApprenticeView.vue:874-877`
  只说「抵达真传后,转世时凝一缕跨世之缘,来世情谊随魂而来」，没有明说此缘永续。
- 判定：**口径边界，需产品裁决**。若设计意图是「第一次达成后永久保留真传 starter」，
  应改注释与门规把永续写明；若意图是「只在下一世携带一次」，则 `resetForRebirth`
  应排除「继承来的 starter」（例如另记标记，或 starter 的 bond 不计入凝缘判定）。

### B5 墙钟到点（寄卖自售 / 弟子归来）只在启动或进入对应页面时结算

- 调用点（全仓扫描）：`collectConsign` 只在 `App.vue:480 → composables/useReturnSettle.ts:23`
  （仅 `onMounted` 启动一次）与 `MarketView.vue:83,96`（挂载 + 仅本页的 1s 定时器）调用；
  `collectFinished` 只在 `useReturnSettle.ts:28`（启动）与 `ApprenticeView.vue:71,80`
  （挂载 + 本页 1s 定时器）调用。`market.sync` / `bounty.sync` 同理只在启动与坊市页调用。
  全仓没有全局心跳定时结这些墙钟账（`engine.ts` 的 tick 只跑玩法心跳，不调它们）。
- 实测（P6，真 Pinia）：一名弟子的 `finishAt` 已过去（`taskDone=true`），不调
  `collectFinished`（模拟玩家停在首页/历练等别页）时 `resources.herb` 不变；
  调 `collectFinished` 后才 +6。寄卖同理。
- 文案冲突：门规肆「差事按墙钟走,关闭页面亦照算；归来自动入账,并逐名通报带回之物。」
  （`ApprenticeView.vue:884-887`）与坊市「约 40 分自售入账 / 40 分钟自售入账」
  （`MarketView.vue:150-152,1123`）。关闭页面再打开确实会在启动那一拍自动入账并通报
  （`App.vue:480-485`），但**停留在应用内别的页面**时不发生，要等进对应页或重开。
- 另有一个与延迟 `sync` 相关的罕见坏边：转世 `resetForRebirth` 后若不进 `门庭` 也不重启
  （`sync` 不跑、starter 未生成），在同一连续会话里再次转世，`resetForRebirth` 会对空
  弟子表算出 `max=0`，把上一世凝成的 `rebirthKarma=100` 覆盖为 `0`（`stores/apprentice.ts:272-277`）。
- 判定：既有「归来一拍」设计（`useReturnSettle` 注释、第八轮只读闸）与文案的时点口径
  不完全对齐；建议产品裁决其中之一：
  1. 文案改成「回到门庭 / 重启时自动入账并通报」（最小、零风险）；
  2. 或在应用层挂一个低频/可见性触发的统一 `settleReturn`（同时覆盖寄卖与弟子），
     注意刷新/暂停语义与只读页闸。
  另建议在 `resetForRebirth` 里对「弟子表为空但已有 karma」的情况保底保留 karma，
  或在转世确认流程末尾显式 `apprentice.sync()` 补出新世 starter。

### B6 师承契合显示 `toFixed(2)`：同一个 `0.20` 可对应「平平」与「相合」

- 位置：`core/mentorService.ts:60-67`（`affinity > 0.2` 契合、`< -0.2` 未纯）、
  `components/character/MentorDialog.vue:57-58,64,288-296`（显示 `toFixed(2)`、
  `affinityBand`、`affinityPercent = formatPercent((affinity+1)/2, 0)`）。
- 实测（P7，纯函数）：`mentorVerdict("swordsman", k=>… bossKills:12 …)` → `affinity=0.202656…`，
  显示 `0.20`、band「相合」、师尊抚剑而笑；`bossKills:12, pillsCrafted:1` →
  `affinity=0.197590…`，同样显示 `0.20`，但 band「平平」、师尊不语；两者刻度标记都是
  `formatPercent(~0.6, 0) = "60%"`。UI 未公布 `0.2` 阈值，玩家只能看到两个状态「同数不同评」。
- 判定：显示精度边界（低危）。建议显示 2 位之外再留一点（如 3 位）或按显示后的数值分档；
  若保持 2 位，至少在 band 与评语上也用同一舍入值，避免「0.20 相合」与「0.20 平平」
  并存。

### O1 `taskYield` 注释仍写旧寻宝算法

`ApprenticeView.vue:181-182` 注释称「寻宝取丹是 (level*7)%len 的哈希,无随机」；
当前 `pickSeekPill`（`core/apprenticeService.ts:75-150`，commit `6c685381`）已是
按 `(minRealm, 品阶, id)` 排序后把等级线性映射到池后 60% 的确定算法，不再是取模哈希。
仅注释漂移，玩家侧不显示；顺手可改，避免下一个人按旧算法推断确定性/单调性。

### O2 静默/不可达的结果码与坏档回执

- `MarketView.claimAllAuto`（`:425-447`）：若点击的那一瞬正好跨换版，`claimWithReceipt`
  返回 `expired`，`count=0` → `if (!count) return;`，无任何提示；单笔 `claimBounty`
  则会说「悬赏已换新单,请按新单再交」。该竞态为第三轮 §19.3 / B16 既有登记，B16 修复
  封了「跨版按旧面值累计」，此处 0 成交静默是残留的极窄竞态（1s 定时器会很快换版）。
- `MarketView.buySlot`（`:357-367`）未列 `r === "missing"`；渲染的格子都来自当前
  `market.stock`，正常不可达（`marketPurchaseReceipt.spec` 也明确不判 missing）。
- `deliverPicked`（`:576-586`）只处理 `insufficient` / `expired` / `ok`，未列
  `missing` / `claimed`；候选按当前单过滤、点后即关框，正常不可达。
- `collectConsign`（`stores/market.ts:263-271`）对 `name` 为空的坏档寄卖会入账但不取名，
  到期通报就漏掉该笔（正常 `consignEquip` 总会写名，仅坏档/手改档可达）。
- 以上不另计缺陷；若将来新增别的调用方或改坏档修形，需一并补结果码/回执。

### O3 悬赏册口 `detail` 在「有未交单但无可一键交」时为空

`bountyDeskFields` 在 `open > 0 && auto === 0` 时返回 `detail: ""`（`ui/marketBounty.ts:72-78`，
`marketDesk.spec` 第 447-452 行有意钉住「不硬凑一句」）；但 `scripts/layout-check.mjs:29932-29940`
要求三摊册口 `data-market-chapter-fact` 都非空（`tabs.some(tab => !tab.value || !tab.fact)`）。
当存档处在「4 单未交、一单都交不了」的常见新档态时，悬赏册口 fact 为空，真浏览器门若在
该存档态跑会红；当前 layout-check 夹具显然落在有可交单的状态。不是玩家可见的假话
（空 detail 只是少一行册口摘要），但属于**判据口径与产品状态域不一致**，登记待裁。

## 一百三十二、误报排除 / 已守复核

| # | 候选疑点 | 核对方式 / 证据 | 结论 |
| ---: | --- | --- | --- |
| 1 | 坊市买入 / 卖出 / 寄卖价格与入账是否同源 | `marketService.spec`、`marketLifecycleFuzz`、`marketLifecycleLaws`、`marketPriceResidual`；本轮复跑全绿 | 误报：价签与扣款/入账读同一 `slot.price` / `materialSellPrice` / `pillSellPrice` / `consignPrice` |
| 2 | 「旧货架买入、升境后按新境界卖材料」是否搬砖 | `property-tests.md` F4 / 第七组明确按灵草跨档与名目折回计算：`1.9^2 / 2 ≈ 1.805` 仍低于购买力，①灵草跨档按当前境售卖是既有设计 ②无无限资源 | 误报（已登记，不重报） |
| 3 | 买丹 / 买材料 / 寄卖装备三腿是否成环 | `marketArbitrage.spec` 5 条（材料 3<6、丹 1.2<2.5、装备 9 档寄卖 < 购入） | 已守（无搬砖套利） |
| 4 | 悬赏赏格是否低于坊市购入 | `bountyEconomics.spec` 4 条、`bountyGrantLaws`；募材 4.5<6、募丹 1.8<2.5、贡器 35+14r < 60+30r | 已守 |
| 5 | 坊市货架材料一摞件数仍印常数 | 第三轮缺陷 1 已修；本轮复跑 `marketDesk.spec` 的 `count=3` 用例 + 源码读 `slot.count` | 已守 |
| 6 | 售灵草置灰只认当前品阶 | `marketHerbSellGate.spec` 2 条：跨品阶 12 株可卖、置灰读 `materialSellShortfall(resources.herb)`；结算走 `spendHerbsAll` | 已守（第二轮门已闭合） |
| 7 | 悬赏贡器候选少扣/多扣、已装备件被悄悄交走 | `bountyEquipFuzz` E1：`bagItems` 不含已佩件、`claimEquip` 只扣点选 uid；`bountyReceipt.spec` | 已守 |
| 8 | 悬赏 `bountyStatus` 注释「最高阶」与实现数件数 | `bountyEquipFuzz` E4 已登记：`target` 经 B17 修形恒为 1，`have >= target` 结果不变；注释用语待修 | 已登记边界（不重报） |
| 9 | 一键领取回执数额与实收对不上（B16） | `claimAllAuto` 记 `board = bounty.orders`，板变即 break；每单读 `claimWithReceipt` 的 `r.stone/wudao` 累加 | 已守（B16 已修；换版瞬间 0 成交静默见 O2） |
| 10 | 弟子派活预览与收割数额不一致（品质/出发境界/寻宝等级） | `apprenticeService.spec` 18 条 + `apprenticeSeekPill.spec` 5 条 + `apprenticeRosterFuzz` 13 条；预览与收割同调 `apprenticeSpoils`；在途传 `rewardMajor ?? major`、候差传当前 major | 已守 |
| 11 | 弟子收割幂等 / 升级封顶 / 羁绊只记称谓 | `apprenticeRosterFuzz`（差 1ms 不收、重复收 0 次、按出发档结算）；`apprentice.spec`（Lv20 封顶、bond+1 仅一趟） | 已守 |
| 12 | 收徒失败仍扣灵石 / 席位不足仍收 | `apprenticeRosterFuzz`（扣费恰为 `apprenticeRecruitCost`，付不起门庭与灵石不动）；`recruit` 先查 `apprenticeSlots` 再 `spendStone` | 已守 |
| 13 | 师承词条没进最终属性 / 师承被转世清掉 | `player.ts` `selfModSources` 含 `mentorMods`，`finalStats`/`celestialStats`/`permanentMods` 均接；`rebirth` 不动 `mentor`；`mentorService.spec` 与 `characterDossier.spec` 复跑 | 已守 |
| 14 | 师承行为轴报错/名不符实 | `mentorBehaviorAxes.spec` 6 条、`counterText.spec` 6 条：四脉两侧齐、无重叠、报人话、键名双表满覆盖 | 已守（数值与文案绑定阈值者除 B6 外一致） |
| 15 | 市集/弟子与资源账、日课、成就、图鉴联动 | 购入装备走 `acquireEquipment`（图鉴见闻/收集/`equipsGained`/品质成就）；购入丹与寻宝丹走 `acquirePill`（炼丹方录/背包）；`market.spec`、`apprentice.spec` 实测 | 已守 |
| 16 | 只读页仍买/寄卖/收徒 | `readOnlySettle.spec` + `invariants.md:2500`：只读页的内存成功为既有设计（App 另有「这一步没有保存」提示），墙钟结算四道闸均拦 | 已守（不重报） |
| 17 | `stockedAt` / `bountyAt` 落在未来不刷新 | `property-tests.md`「`bountyAt` 落在未来」已登记为时钟/坏档边界，与 `market.ts` 同口径 | 已登记边界（不重报） |

## 一百三十三、可执行最小复现

以下探针均在基线 `353842ca` 以临时 spec 实跑并得到预期读数（**探针文件已删除，未保留**；
仓库工作区最终 `git status --short` 为空）；把片段放进 `src/` 下临时 `*.spec.ts` 执行
`vp test run <临时 spec>` 即可复现。均只读产品、不改产品代码。
（`readSource` 来自 `@/test/readSource`；`resetSaveReader` 来自 `@/core/singleWriter`。）
探针中的失败断言按「缺陷修好后应转绿」写；基线执行时该断言为红，其余读数断言为绿。

### 133.1 P1（D1）：案头一令仍拼 `灵草 5/30`（纯函数 + 源码断言）

```ts
import { describe, expect, it } from "vite-plus/test";
import { readSource } from "@/test/readSource";
import { apprenticeDispatchPlan } from "@/core/apprenticeService";

describe("P1 案头令水位符号残留", () => {
  it("目标行 = 灵草 5/30，且源码里仍用它", () => {
    const view = readSource("src/views/ApprenticeView.vue");
    const plan = apprenticeDispatchPlan({ herb: 5, ore: 9, wudao: 4, dust: 100 });
    const row = plan.rows.find((r) => r.spec === plan.target)!;
    expect(plan.target).toBe("herb");
    expect(row).toMatchObject({ spec: "herb", stock: 5, waterline: 30 });
    // 失败断言（当前基线红）：令面不该再用裸 `/` 把库存与水位拼在一起
    expect(view, "令面仍用裸斜杠连接库存与水位线").not.toContain(
      "${formatGN(row.stock)}/${formatGN(row.waterline)}",
    );
    expect(view, "令面要把「水位」写出来").toMatch(/const dispatchOrderNote[\s\S]{0,900}?水位/);
  });
});
```

> 当前基线会红在 `not.toContain`（第 331 行确实存在 `${formatGN(row.stock)}/${formatGN(row.waterline)}` 形态）；后一条兼防
> 只改文案又把 `row.stock` / `row.waterline` 抄死。

### 133.2 P2（D2）：行囊满 + 灵石短时只显示「行囊已满」（真 Pinia）

```ts
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { readSource } from "@/test/readSource";
import { useInventoryStore } from "@/stores/inventory";
import { useMarketStore } from "@/stores/market";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { gn } from "@/utils/gnum";

describe("P2 行囊满的摊签无差额", () => {
  beforeEach(() => setActivePinia(createPinia()));
  it("双缺时标签只写行囊已满、buy 返回 bagfull", () => {
    usePlayerStore().initCharacter("测试", { roots: [] } as never);
    const inv = useInventoryStore();
    for (let i = 0; i < 200 && !inv.bagFull; i += 1) {
      inv.addEquipment({
        uid: `u${i}`, templateId: "w_zhuqing", quality: "mortal", tier: 0, level: 0, affixes: [],
      });
    }
    expect(inv.bagFull).toBe(true);
    const market = useMarketStore();
    market.stock = [
      { kind: "equipment", idx: 0, tier: 0, minQualityRank: 0, price: gn(100), sold: false },
    ] as never;
    market.stockedAt = Date.now();
    expect(useResourcesStore().hasStone(gn(100))).toBe(false);
    const label =
      market.stock[0]!.kind === "equipment" && inv.bagFull ? "行囊已满" : "尚差";
    expect(label, "行囊满时只有状态词，没有差多少").toBe("行囊已满");
    expect(market.buy(0), "store 侧同样先判行囊满").toBe("bagfull");
    const view = readSource("src/views/MarketView.vue");
    expect(view, "章首仍承诺两种原因都列差额").toContain("买不起或行囊满，都在摊签上列出差额。");
    expect(view, "行囊满没有差额形态").not.toContain("行囊已满 · 尚差");
  });
});
```

> `initCharacter` 让 `bagFull` / 容量来自正常的初始角色；填入 `w_zhuqing` 直到满包。
> 注意别在真实账号上跑（临时 spec 里独立 Pinia 无持久化）。

### 133.3 P3（B1 + B2）：只读/空货架与空悬赏板的零态（真 Pinia + 纯函数）

```ts
import { describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { readSource } from "@/test/readSource";
import { resetSaveReader, saveReader } from "@/core/singleWriter";
import { useMarketStore } from "@/stores/market";
import { marketOverview } from "@/core/marketOverview";
import { bountyDeskFields } from "@/ui/marketBounty";
import { marketRemainingSec } from "@/core/marketService";

describe("P3 空态零散读数", () => {
  it("只读页空货架不补货 + 空悬赏板仍写赏 已尽", () => {
    setActivePinia(createPinia());
    resetSaveReader();
    saveReader.value = true;
    const market = useMarketStore();
    const now = Date.now();
    market.sync(now);
    expect(market.stock).toEqual([]);
    expect(market.stockedAt).toBe(0);
    expect(marketRemainingSec(0, now)).toBe(0);
    const over = marketOverview(market.stock, [], { herbs: 0, ore: 0, pills: {}, bagTiers: [] }, 0);
    expect(over).toMatchObject({ goodsTotal: 0, availableGoods: 0, openBounties: 0 });
    expect(bountyDeskFields(over, 0).value).toBe("空着");
    expect(readSource("src/components/market/MarketArcade.vue")).toContain(
      'bountiesTotal > 0 ? `赏 ${bounties}/${bountiesTotal}` : "赏 已尽"',
    );
    expect(readSource("src/views/MarketView.vue")).toContain("货架空着 —— 时辰一到自会换新。");
    resetSaveReader();
  });
});
```

> 该探针不挂 Vue 组件，但给出「空货架/空板在 store 与纯函数层的真实读数」以及三处
> 模板里的实际条件串；DOM 呈现需组件挂载/真浏览器才能看到，本轮受只读约束未起浏览器。

### 133.4 P4（B3）：境 0 的 5 名弟子不被修形夹回（真 Pinia）

```ts
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { useApprenticeStore } from "@/stores/apprentice";
import { usePlayerStore } from "@/stores/player";
import { apprenticeSlots } from "@/data/apprentices";

describe("P4 超席位坏档", () => {
  beforeEach(() => setActivePinia(createPinia()));
  it("5 名弟子 / 境 0 仅 1 席，sanitize 不夹回", () => {
    const player = usePlayerStore();
    player.initCharacter("测试", { roots: [] } as never);
    const a = useApprenticeStore();
    a.apprentices = Array.from({ length: 5 }, (_, i) => ({
      uid: `u${i}`, archId: "ap_luanniao", level: 1, bond: 0, task: null,
    })) as never;
    a.sanitize();
    expect(apprenticeSlots(0)).toBe(1);
    expect(a.apprentices).toHaveLength(5);
    expect(a.recruit(0)).toBe("full");
    // 界面字段即 `已收满 ${total}/${slots}` 与 `${total} / ${slots} 席` → 「已收满 5/1」「5 / 1 席」
    expect(`已收满 ${a.apprentices.length}/${apprenticeSlots(0)}`).toBe("已收满 5/1");
  });
});
```

### 133.5 P5（B4）：真传之缘每世重复凝结（真 Pinia）

```ts
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { useApprenticeStore } from "@/stores/apprentice";

describe("P5 跨世之缘循环", () => {
  beforeEach(() => setActivePinia(createPinia()));
  it("第一世真传 → 第二世 starter 自带 bond=100 → 再转世又凝 100", () => {
    const a = useApprenticeStore();
    a.apprentices = [{ uid: "u", archId: "ap_lingtong", level: 1, bond: 100, task: null }] as never;
    a.resetForRebirth();
    expect(a.rebirthKarma).toBe(100);
    a.sync();
    expect(a.apprentices[0]!.bond).toBe(100);
    expect(a.rebirthKarma).toBe(0);
    // 新世未做任何派活，转世时仍按继承来的 100 重凝
    a.resetForRebirth();
    expect(a.rebirthKarma).toBe(100);
  });
});
```

### 133.6 P6（B5）：到点不查就不入账（真 Pinia）

```ts
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { useApprenticeStore } from "@/stores/apprentice";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";

describe("P6 墙钟到点不自动结算", () => {
  beforeEach(() => setActivePinia(createPinia()));
  it("finishAt 已过，不调 collectFinished 资源为零增量", () => {
    const player = usePlayerStore();
    player.initCharacter("测试", { roots: [] } as never);
    const a = useApprenticeStore();
    const res = useResourcesStore();
    a.sync();
    const appr = a.apprentices[0]!;
    const t = Date.now();
    a.dispatch(appr.uid, "herb", t);
    appr.task!.finishAt = t - 1000;
    const before = res.herb;
    expect(res.herb, "停在别的页面时资源不变").toBe(before);
    expect(a.collectFinished(t, player.major)).toHaveLength(1);
    expect(res.herb - before).toBe(6); // 开局 ap_lingtong 采药 Lv1：基础 6，非本命
  });
});
```

> 调用点证据：`rg -n 'collectFinished|collectConsign' src --glob '!*.spec.ts'` 只给出
> `App.vue:480`（经 `useReturnSettle`，启动一次）、`ApprenticeView.vue:71,80`
>（挂载 + 本页 1s 定时器）、`MarketView.vue:83,96`（挂载 + 本页 1s 定时器）与 store 定义。

### 133.7 P7（B6）：师承 `0.20` 两相（纯函数）

```ts
import { describe, expect, it } from "vite-plus/test";
import { mentorVerdict } from "@/core/mentorService";

describe("P7 师承显示精度撞阈值", () => {
  it("0.1976 与 0.2027 都显示 0.20，但一平平一相合", () => {
    const mk = (c: Record<string, number>) => (k: string) => c[k] ?? 0;
    const a = mentorVerdict("swordsman", mk({ bossKills: 12 }))!;
    const b = mentorVerdict("swordsman", mk({ bossKills: 12, pillsCrafted: 1 }))!;
    expect(a.affinity.toFixed(2)).toBe("0.20");
    expect(b.affinity.toFixed(2)).toBe("0.20");
    expect(a.affinity > 0.2).toBe(true);   // 相合、师尊抚剑而笑
    expect(b.affinity < 0.2).toBe(true);   // 平平、师尊不语
  });
});
```

## 一百三十四、运行结果与范围证据

**基线。** `git rev-parse HEAD` → `353842caf...`（`fix(apex): 第十四轮 D5 部分收口…`）。

**已跑相关 spec（全绿）。**

```text
命令  vp test run <47 个相关 spec>
结果  47 files / 308 tests passed（Duration 1.69s）
包含  core: apprenticeDispatch / apprenticeSeekPill / apprenticeService / bountyEconomics /
      bountyReceipt / marketArbitrage / marketOverview / marketPurchaseReceipt /
      marketStock / mentorService / herbMarketService /
      formal: apprenticeSanitizeLaws / bountyGrantLaws / bountyPickLaws / marketLifecycleLaws /
      fuzz: apprenticeCrossSaveFuzz / apprenticeRealmFuzz / apprenticeRosterFuzz /
            bountyEquipFuzz / bountyFuzz / marketLedgerFuzz / marketSanitizeFuzz /
      property: apprenticeFinishAtDomainResidual / apprenticeSeek / apprenticeUidUniqueResidual /
            badSaveMarketVeinResidual / bountyClaimPickOnlyResidual / marketExpiry /
            marketHerbs / marketPriceResidual / marketResidual /
      stores: apprentice / bounty / market / readOnlySettle /
      ui: apprenticeAwayOnce / apprenticeDesk / apprenticeWaterline / marketDesk /
          marketHerbSellGate / marketPillNote / marketShelf / mentorBehaviorAxes /
          mentorScene / characterDossier /
      core: counterText / actionReceiptSymmetry
```

**类型检查。**

```text
命令  vp run type-check  →  vue-tsc -b  →  退出码 0，无输出（通过）
```

**本轮临时探针。** 临时探针（已删）：8 tests，8 passed（P1–P7，含两个
先写错探针并修正之处：P1 初始库存组合让 `target=null`，P4 的 `apprenticeSlots` 应从
`@/data/apprentices` 取而非 service；修正后全绿）。跑完已 `rm`，无残留；未改产品源码；
临时探针删除后 `git status --short` 只显示本报告文件被修改（未提交 git）。

**未做。** 本轮按只读纪律未起 dev server / 真浏览器 `layout-check` / `ui-smoke` / 全量
`vp run verify`；因此 D1/D2/B1/B2 的 DOM 呈现与布局影响仅由源码/纯函数/真 Pinia 证实，
真浏览器与全量门禁交给 Lead 在修复后收口。**未提交 git。**

## 一百三十五、判据建议与遗留

1. **D1**：把门庭「库存 + 水位」的文案收成一个函数/常量形态，令面与存底格共用；
   扩 `apprenticeWaterline.spec` 覆盖 `dispatchOrderNote`（扫全页任何 `formatGN(row.stock)}/` 形态），
   并防止把常量抄死（仍读 `row.stock`/`row.waterline`）。
2. **D2**：二选一收口——改货架章首说明为「买不起列尚差石；行囊满在摊签注明」（最小）；
   或摊签在不满足时也列「差 1 格」/双缺时在 `title` 补灵石短差（与
   `EquipmentDetailDialog` 的「行囊已满 · 尚差 1 格」同形）。补真 Pinia 回归：
   满包 + 灵石不足时禁用原因与 `buy` 返回码一致，且不出现「都列差额」的空承诺。
3. **B1**：把 `bountyDesk` 的零态字段（含 `ordersTotal`）或订单张数传给 `MarketArcade`，
   空板文案与正文/册口同词；`marketDesk.spec` 补 0 订单时市桥图断言。
4. **B2**：空货架在只读/坏档态走独立零态（不以 `0/0` 报可买、不承诺「自会换新」，
   倒计时给「只读快照」或空），并补空货架真 Pinia/组件测试；写者页挂载即换新已由
   `market.spec` 守。
5. **B3**：产品裁决超席位导入档：sanitize 是否按 `apprenticeSlots(major)` 封顶（会删弟子，
   与 B73 不替玩家删的取向冲突），或 UI 对 `total > slots` 显示异常态；
   不要以「已收满 5/1」作正常读数。
6. **B4**：裁决「跨世之缘」是否永续：若一次即止，`resetForRebirth` 不应把 starter 继承的
   bond 当新世功业（可给 starter 另记来源标记，或 `resetForRebirth` 跳过继承来源）；
   若永续，把注释/门规改成「此后每世 starter 自带真传」。补跨两世回归（本 P5）。
7. **B5**：把「归来一拍」覆盖到应用停留别页的场景（低频 `settleReturn` 或可见性/路由
   切换钩子），或把门规肆/寄卖文案改成「回到门庭 / 重启时自动入账」。同时在转世确认后
   显式 `apprentice.sync()`（或 `resetForRebirth` 保留已凝 karma），消掉连续转世无 starter
   时覆盖 karma 的坏边；补对应回归。
8. **B6**：师承契合显示与分档按同一舍入（`toFixed(3)` 或先舍入再比阈值）；补 `0.1976` /
   `0.2027` 边界回归。
9. **O1/O2/O3**：改 `taskYield` 旧注释；可顺手给 `claimAllAuto` 0 成交补一句「悬赏已换新单」
   （或明确保持静默为既有）；给 `buySlot`/`deliverPicked` 补 `missing` 分支（或注释说明不可达）；
   把 `bountyDesk` 的 `detail` 空值与 layout-check 的 `tabs.some(!tab.fact)` 对齐
   （要么 layout-check 只要求 value，要么空值时给非假话的册口摘要）。
10. **遗留**：本轮两条真缺陷均在基线实测并已先报 Lead（详见 §一百三十），未改产品；
    建议按「D2 文案/披露 → D1 水位口径 → B1/B2 空态 → B4/B5 口径裁决 → B6 精度 →
    补 D1/D2 与 B4/B5 的行为判据」收口；真浏览器门与该轮全量 `vp run verify` 尚未在
    本任务内跑（只读约束与时间成本），交 Lead 修复后复核。**未提交 git。**

# 第十六轮：构筑 / 器魂 / 试炼 UI 同源审计（基线 HEAD `b49cff73`）

**范围。** `BuildView` / `BuildDiscovery` / `BuildAtlas`、构筑快照
（`stores/loadouts` + `core/loadoutService`）；`SoulsView` 与 `core/soulService` /
`soulForge` / `soulOverview`；法宝与装备工坊（`ArtifactPanel`、`EquipReforgePanel`、
`core/reforge`）；挑战与试炼（`TrialPanel`、`RebirthDialog` 逆旅契、`core/challenge` /
`dailyChallenge` / `trialForecast` / `endgameService` / `expedition`），以及它们与
图鉴、成就、日课、道痕、里程碑和道源账的联动回执。

**方法。** 只读源码 + 真 Pinia / 纯函数最小复现（P1–P13）+ 相关 spec + `vue-tsc`。
未改产品源码；未起真浏览器；未提交 git。

## 一百三十六、结论摘要（第十六轮 · 构筑 / 器魂 / 试炼）

| 项目 | 数量 | 要点 |
| --- | --- | --- |
| 真缺陷（基线实测） | 9 条（D1–D9） | D1 法宝说明与节拍同屏两遍（44/44）；D2 已重铸 / 已封存器入炉报「器灵尘×0 · 灵石 0」；D3 旧筑对照说「四天」而天界五界；D4 旧筑对照「今」缺器魂、「彼」含器魂；D5「成路于」漏装备等来源；D6「无任何词条」误挡非主导词条器；D7 已封顶回补仍印 100% → 100%；D8 追云试炼「敌方速度」与「先手判定」术语不一致；D9 换装不还原快照里为空的装备槽 |
| 新登记边界 / 观察 | B1–B5 / O1–O2 | 契合 0% 精度；坏档 bestRounds=0 与未知试炼 id；坏档法宝 / 快照超席位；器魂「合计深度」原始和 vs 合并值；逆旅契自动卸法宝无回执；器魂「去取舍」弹窗不能卸在席者；坏档 loadouts 超上限 |
| 误报排除 / 已守复核 | 6 类 | 试炼预览与真打逐门同源；四墙七类 / 60 场；法宝数值与说明同源（除重复节拍）；构筑快照席位去重 / 截断；今日天道 / 挑战书 / 变数费用与赏格；既有边界复核 |
| 回归探针 | 15 tests | P1–P13 全绿（临时探针已删） |
| 相关 spec | 78 files / 514 tests | 全绿（Duration 17.93s） |
| 类型检查 | `vp run type-check` | 退出码 0，无输出 |

## 一百三十七、口径与覆盖

**本轮重点。**

```text
一 构筑界面：卷首 / 发现页、道途阶梯、下一步核心缺口、五维形状、
   本世对局与构筑韧性、组合技、快照存 / 读 / 命名 / 应用槽位、旧筑对照
二 挑战与试炼：今日天道（次数 / 费用 / 赏格 / 无题候选）、天道变数、
   天道试炼（首破 / 再战 / 预览 / 禁用）、天道挑战书四程、逆旅契
三 器魂与法宝：三席装配 / 闲置 / 散去、凝炼预览与结算、祭炼、
   重铸与封存、词条与效果说明、下一重增益
四 联动：道痕、里程碑、日课（soulsRefined / d_soul）、成就
   （a_soul10）、图鉴收录时刻（artifact:*）、道源与悟道点账
```

**判定口径。**

```text
真缺陷  界面读数 / 行为与结算 / 数据 / 同一屏另一处矛盾，且有可跑复现
边界    坏档、四舍五入、坏数据哨兵、未明说的口径，或需产品裁决的取舍
误报    与源码 / 数据 / 既有人守结论核对后不成立，或已由既有判据守住
```

**只读约束。** 未改产品源码、未改测试、未起 dev server；新增内容只有本报告。

## 一百三十八、审计表

| # | 对象 | 位置 | 界面读数 / 行为 | 真值 / 结算 | 结论 |
| --- | --- | --- | --- | --- | --- |
| 1 | 流派卷首 / 发现页 | `BuildView.vue:12-23`；`BuildDiscovery.vue` | 道途未成时最近契合、尚差、六路全谱 | `detectBuild` / `buildAffinityRows` | 一致（B1 精度边界） |
| 2 | 道途阶梯 | `BuildView.vue:56-72` | 阶段名、识别线、距下一形态 | `buildStageMeter` / `STYLE_*` | 一致（B1 精度边界） |
| 3 | 下一步核心缺口 | `BuildView.vue:99-109,527-553` | 词条当前值 / 参考值 / 尚差 | `buildCoreGaps` | 一致 |
| 4 | 五维形状 | `BuildView.vue:131-167,515-521` | 星级、得分、逐项贡献、阈值 | `ratePower` / `POWER_STAT_WEIGHTS` | 一致 |
| 5 | 本世对局 | `BuildView.vue:197-222,567-574` | 七类实敌、每类 60 场、四墙 | `playerMatchups` / `ENEMY_ARCHETYPES` / `WALL_IDS` / `MATCHUP_SAMPLE_RUNS` | 一致 |
| 6 | 构筑韧性 | `BuildView.vue:232-243,563` | 正常 / 封核胜率、留存评语 | `measureResilience` / `resilienceText` | 一致 |
| 7 | 组合技 | `BuildView.vue:246-259,555-561` | 组合技是否已成、副体系门槛 45% | `matchComboArt` / `COMBO_SECONDARY_MIN` | 一致 |
| 8 | 成路于来源 | `BuildView.vue:78-81,524`；`buildDetect.ts:194` | 列功法 / 法宝 / 天赋来源 | 装备、功法分支等也贡献核心词条 | **D5** |
| 9 | 构筑快照存 / 读 / 命名 | `BuildView.vue:270-323,411-428,630-646`；`loadoutService.ts` | 快照 N/6、默认名、缺件 / 超限回执 | `MaxLoadouts` / `applyLoadout` / `clipName` | 一致；**D9** 空槽不还原；B4 坏档 7/6 |
| 10 | 旧筑对照 | `BuildView.vue:325-405,583-628` | 四天局面、今 vs 彼、过程差异 | `compareSnaps` 返回 5 界；道痕快照含器魂 | **D3**、**D4** |
| 11 | 器魂卷首三席 | `SoulsView.vue:24-174,754-864` | 道源、三席、合计词条、合计深度、先手 | `soulOverview` / `endgame.soulMods` / `modDepth` | 一致；B4 合计深度口径 |
| 12 | 两处门径 | `SoulsView.vue:176-236` | 闲置 N 缕、可凝 A/M、尚差 N | `soulOverview` / `SOUL_REFINE_COST` | 一致 |
| 13 | 器魂章法 | `SoulsView.vue:238-296,893-910` | 三席、一炉 20 道源、六路形意 | `SOUL_SLOTS` / `SOUL_REFINE_COST` | 一致 |
| 14 | 散置形意弹窗 | `SoulsView.vue:400-497` | 闲置排序、装配 / 散去二步确认 | `soulPulse.idleSouls` / `dissolveSoul` | 一致；B5 / O1 |
| 15 | 凝炼台 | `SoulsView.vue:500-625,927-946` | 可凝件、将凝出、道源短差、已淬养警告、二步确认 | `previewSoul` / `refineEquipment` / `hasInvestment` / `enhanceInvested` | **D2**、**D6**；结算与预览同源 |
| 16 | 器魂详情 | `SoulsView.vue:314-397,1032-1056` | 阶名、类型、来历、词条、卸下 | `soulMods` / `soulTypeDesc` | 一致 |
| 17 | 凝炼回执与联动 | `soulService.ts:17-55` | 形销意存回执；日课 / 成就计数 | `track("soulsRefined")`；`d_soul` / `a_soul10` | 一致 |
| 18 | 法宝阵位 | `ArtifactPanel.vue:1-100`；`artifactDesk.ts` | 随身 N/slots、可炼 / 欠料 / 满重 | `artifactDeskSummary` / `artifactSlotsFor` / 传承 +1 | 一致；B3 坏档超席位 |
| 19 | 法宝全册条目 | `ArtifactPanel.vue:129-185,403-468`；`codex.ts:435-452` | 被动、神通说明、节拍、下一重 | `artifactValue` / `artifactActiveText` / `artifactBeatText` / `artifactNextLevelGain` | **D1**、**D7**；数值同源 |
| 20 | 法宝炼化 | `ArtifactPanel.vue:200-245,582-618` | 悟道点 + 灵石价签、短差、禁用 | `artifactUpCost` / `upgradeArtifact` / `forgeShortfall` | 一致 |
| 21 | 法宝装配 / 换入 / 破题 | `ArtifactPanel.vue:190-200,530-561` | 替下最早随身、立誓警告、禁物 toast | `planArtifactPlacement` / `toggleArtifact` / `lifeTrialBansItem` | 一致；已登记逆旅契禁物边界复核仍成立 |
| 22 | 装备重铸 / 封存 / 自动重铸 | `EquipReforgePanel.vue`；`reforge.ts`；`reforgeBudget.ts` | 保底、器谱、条数、已重铸 / 已封存、预算总账、回执 | `reforgeCost` / `reforgeEquipment` / `autoReforge` | 一致（本轮只读复核，见 141 误报排除） |
| 23 | 今日天道 | `TrialPanel.vue:3-86,898-925` | 今日界、难度、可行 N/6、赏、应战费 15、今日已成 | `todayChallenge` / `verifyChallenge` / `undertakeDaily` / `undertakeChallenge` | 一致 |
| 24 | 今日无题 | `TrialPanel.vue:65-85`；`CelestialView.vue:538-547` | 候选数、候选界名与驳回理由 | `dailyCandidates` | 一致 |
| 25 | 天道变数 | `TrialPanel.vue:88-145,656-675` | 应战 18、破解得 55、六连战、再探 | `challengeMutation` / `MUTATION_*` | 一致 |
| 26 | 天道试炼 | `TrialPanel.vue:147-295,606-733` | 已破 N/10、最佳回合、首破赏、再战仅录纪录 | `challengeTrial` / `TRIALS` / `trialRecords` | 一致；B2 坏档 bestRounds / 未知 id |
| 27 | 试炼预览 | `TrialPanel.vue:638-654`；`trialForecast.ts` | 可破 / 止步第 N 战、约 T 回合 | `forecastTrial` 与 `challengeTrial` 同 `trialLineup` | 一致（已由 trialForecast.spec 逐门钉住） |
| 28 | 试炼 / 变数 / 日常入口禁用 | `TrialPanel.vue:36-44,112-122,276-289` | 先择道途 / 尚差 N 道源 / 应战费 | `useDaoEntry` / `challengeTrial` / `challengeMutation` | 一致 |
| 29 | 天道挑战书 | `TrialPanel.vue:297-539,735-896` | 四程、至多 3 变数、验约、赏格、立约 15 | `verifyChallenge` / `undertakeChallenge` | 一致；未验约灰钮为既有已登记边界复核 |
| 30 | 逆旅契 | `RebirthDialog.vue:250-360,430-471` | 道果价、尚差、一世一契、禁用 | `canSignLifeTrial` / `signLifeTrial` | 一致；O2 弃器契自动卸下无件数回执 |
| 31 | 图鉴 / 成就 / 日课 / 道痕联动 | `loot.ts:296-317`；`progress.ts`；`identity.ts`；`apex.ts` | 法宝何时得来、soulsRefined、道痕 / 里程碑 / 道源 | `collect` / `track` / `recordMark` / `recordMilestone` | 一致（D1 图鉴重复节拍除外） |

## 一百三十九、真缺陷（D1–D9，基线实测）

### 139.1 D1：法宝说明与节拍同屏两遍（44/44；图鉴亦然）

**位置。** `data/artifacts.ts`（`active.desc` 自带「每 N 回合」）、
`src/components/inventory/ArtifactPanel.vue:173-181`、
`src/ui/codex.ts:443-448`、`src/ui/itemText.ts:66-72`、`src/ui/artifactBeat.ts:6-8`。

**界面。** 法宝全册先把 `artifactActiveText(def, level)` 印在「神通」行，又在同一行
追加 `artifactBeatText(def)`：

```text
每 4 回合葫芦倾出一线墨泉,回复 12% 生命    每 4 回合
```

图鉴 `describeArtifact` 也把主动说明与 `节拍 · 每 4 回合` 分两行印在同一 desc 里。

**真值。** `active.desc`（凡品零重基线）本身已含节拍：`af_muyu` =「每 4 回合…」，
`af_lihuo` =「每 3 回合…」等，经 `artifactActiveText` 后仍保留这句；
`artifactBeatText(def)` 再返回同一句。`ui/artifactBeat.ts:6` 的立论
「每 N 回合…不在文案里」与当前数据相反；且有一件 `interval = 1` 的无相念珠，
其 `active.desc` 是「受慑时以七成概率当场挣脱,那一手照出」，并没有「常在」；
`artifactBeatIsAlways` 却让图鉴删掉它的节拍行（`codex.ts:448`），法宝谱则有
「随身常在」——同一件，两册不同说法。

**影响。** 44 件法宝全中；每张法宝行与图鉴条目都重复同一节拍，读起来像两套机制；
无相念珠在图鉴里少了「随身常在」这条最重要的语义。

**复现。** P1（`artifactActiveText` + `artifactBeatText` + `describeArtifact`）。
**建议。** 让 `artifactActiveText` 或渲染层二选一：或从说明中抽掉「每 N 回合」而只
保留一处节拍（注意 `artifactEffects.spec` 目前钉着凡品零重 `activeText === desc`，
需同步改口径），或删掉 `artifactBeatText` 的追加并在图鉴去掉「节拍」行；
无相念珠的 `artifactBeatIsAlways` 判据按 desc 是否真的含「常在」决定，不再凭印象。

### 139.2 D2：已重铸 / 已封存的器入炉，警告报「器灵尘×0 · 灵石 0」

**位置。** `src/views/SoulsView.vue:568-570,928-945`；`core/smartKeep.ts:208-210`；
`core/salvage.ts:25-36`。

**界面。** 已淬养提示：「此器已淬养,入炉将连同强化投入一并失去(器灵尘×N · 灵石 M)」。

**真值。** `hasInvestment` = `level > 0 || reforgeCount > 0 || sealedAffixIds.length > 0`；
`enhanceInvested` 只按 `invested` / `level` 折算强化成本。一个 `level = 0` 但
`reforgeCount = 1`（或只封存过词条）的器，`hasInvestment` 为真且确实出现在可凝清单，
`enhanceInvested` 却给 `{ dust: 0, stone: 0 }`（`formatGN(0)` = `"0"`），于是显示
「此器已淬养,入炉将连同强化投入一并失去(器灵尘×0 · 灵石 0)」。它真正会丢掉的重铸 /
封存投入一字未提，而提示与「已淬养」自相矛盾。

**影响。** 入炉确认前最后一眼的代价账是假的；玩家会以为重铸 / 封存过的器没有投入。
**复现。** P2。**建议。** 把「投入来源」分开算：强化投入用 `enhanceInvested`，
重铸 / 封存用对应事实说明（已重铸 N 次 / 已封存 M 条），两者都没有才不显示该行；
或该行只在 `level > 0` 时显示强化金额，并把「只重铸 / 只封存」另写一句。

### 139.3 D3：旧筑对照说「四天局面」，天界已是五界

**位置。** `src/views/BuildView.vue:336`；`src/data/endgame.ts:275-...`；
`src/core/compare.ts:99,107-141`。

**界面。** 章首 hint：「以当前构筑，对照道痕中冻结的一套过往构筑，看四天局面各有何异。」

**真值。** `CELESTIAL_WORLDS` 现有 5 界（赤炎 / 星陨 / 万刃 / 无生 / 无相）；
`compareSnaps` 循环 `CELESTIAL_WORLDS`，每次返回 5 行。`EquipWhatIfPanel.vue:52`
「天机推演 · 若换此装,四天局面如何?」与 `core/compare.ts:99` 注释同形残留。

**影响。** 文案报 4，下方实际摊 5 行；有上下文可对照时显得数字对不上。
**复现。** P3（`CELESTIAL_WORLDS.length === 5` 且 `compareSnaps().rows.length === 5`）。
**建议。** 不再手写「四天」：改为「诸天局面」或从 `CELESTIAL_WORLDS.length` 派生；
同形处一并核。

### 139.4 D4：旧筑对照两侧基准不同——「今」缺器魂，「彼」含器魂

**位置。** `src/views/BuildView.vue:627`；`core/playerSnap.ts:22-110`；
`core/endgameService.ts:185`；`stores/player.ts:462-489`。

**界面 / 行为。** 旧筑对照调用：

```ts
compareSnaps(buildPlayerSnap(), snapFromReplay("彼时构筑", mark.replay))
```

**真值。** 所有道痕由 `recordMarkInternal` 冻结，使用 `buildPlayerSnap(true)`（天界口径，
`modSources` 含 `endgame.soulMods`）；比较世界也走 `CELESTIAL_WORLDS` 与
`currentDaoRules()`。而「今」侧 `buildPlayerSnap()` 默认 `celestial = false`，只读
`player.finalStats`（无器魂）。实测在席一枚化真背魂时：

```text
buildPlayerSnap().mods.lowHpDamage          === 0（键不存在）
buildPlayerSnap(true).mods.lowHpDamage      > 0
道痕 replay.mods.lowHpDamage                > 0
```

**影响。** 有在席器魂的玩家做「今 vs 彼」对照时，两侧不是同一口径；旧筑凭空多了器魂层，
若因此出现档位差，玩家会得到一份无法归因于构筑变化的结论。
**复现。** P4。**建议。** 旧筑对照的「今」改用 `buildPlayerSnap(true)`（与道痕快照、
比较世界、当前道途规则同口径）；若 Build 页的流派、对局、韧性有意维持凡界口径，
至少把旧筑对照的输入单列并在文案里说明；补一条「有在席器魂时两侧 snapshot 同源」的判据。

### 139.5 D5：「成路于」漏掉装备这一路来源

**位置。** `BuildView.vue:78-81,524`；`core/buildDetect.ts:194-226`；
`components/build/BuildDiscovery.vue:11`。

**界面。** 成路后显示「成路于」来源（若列表空则整段隐藏）；发现页说明明写：
「功法、法宝、装备与天赋留下的核心词条，会把你推向其中一路」。

**真值。** `buildSources` 只检查已装配功法的 `baseMods` / `perLevelMods`、法宝 `passive`、
`reincarnation.talents` 的 `mods`；装备（模板 `fixedMods` + 词条，走
`resolveEquipStats`）完全不在内。实测只带 `bs1` + `bs3` 的武器（`lowHpDamage`）即可
识别为背水流（契合 0.85+），但 `buildSources(beishui)` 返回 `[]`，界面整段隐藏。
同族还漏：功法悟道分支 `gongfaBranch` 的 `mods`、灵兽 / 师承 / 称号等含核心词条的来源。

**影响。** 靠装备或分支成路的玩家看不到自己的成路来源；部分由装备 + 功法共同成路时，
来源清单会呈现为“只有功法”。这是「解释面板必须能解释自己」的反例。
**复现。** P5。**建议。** `buildSources` 增加装备来源（遍历 `inventory.equippedItems`，
取 `resolveEquipStats(inst).mods`），以及悟道分支等已进 `finalStats` 的稳定来源；
或把标题收成「成路于（功法 / 法宝 / 天赋）」并在发现页同步改口。补一条
「装备核心词条成路时来源非空」的判据。

### 139.6 D6：「无任何词条的法器都入不得炉」把有词条的也挡在炉外

**位置。** `SoulsView.vue:621`（空态）、`:898`（章法）；`core/soulForge.ts:81-83`；
`data/souls.ts` 六路 `judgeKeys`。

**界面。** 凝炼台空态：「已穿戴、已上锁、或无任何词条的法器都入不得炉」；
章法：「挑一件带词条的法器入炉」。

**真值。** `canRefine(inst)` = `previewSoul(inst).type !== null`；类型由六类 `judgeKeys`
（`critRate` / `critDamage` / `fullHpDamage` / `firstStrike` / `shieldOnStart` /
`shieldPower` / `damageReduction` / `counterRate` / `counterDamage` / `comboRate` /
`comboDamage` / `speed` / `lifesteal` / `regenPerRound` / `overhealShield` /
`lowHpDamage` / `lowHpReduction` / `executeDamage`）合计权重 > 0 判定。词条池 117 条中
71 条（`attackPct` / `defensePct` / `maxHpPct` / `damageBonus` / `dodgeRate` / `luck` 等）
不在任何判定键内。实测一件带 `atk1` + `def1` 的法器有 2 条词条，但 `previewSoul.type === null`、
`refinableCount === 0`，空态却只说「无任何词条」。

**影响。** 玩家看到一件明明有词条的装备没进凝炼清单，界面却不给真正的原因；
「带词条」三字把主导词条的范围说大了。
**复现。** P6。**建议。** 空态与章法改为「无任何六路主导词条（形意）的法器」或等价说法，
把「主导词条」与普通词条区分开；可在空态补一句「只带攻防血等通用词条者不入炉」，
并补判据覆盖「非判定词条有词条但不入炉」。

### 139.7 D7：已封顶回补仍印「回补 100% → 100%(已至上限)」

**位置。** `ArtifactPanel.vue:607-620`；`data/artifacts.ts:1001-1030`、`af_shenmojing`。

**界面。** 神魔镜（神品，`healPct = 0.6`，品阶倍率开方后 1.849）零重回补已到
`ARTIFACT_DRAIN_HEAL_CAP = 1` 上限。其「下一重」行现在会输出：

```text
回补 100% → 100%(已至上限)
```

**真值。** `artifactNextLevelGain(af_shenmojing, 0)` 给
`heal = { from: 1, to: 1, capped: true }`；`active` 伤害项仍从 260%×倍率涨到下一重。
`nextGainText` 对 `active` 做了 `alreadyCapped` 改写（源码注释也明说写
「50% → 50%(已至上限)」等于让人自己看出来、该直接说清），`heal` 段却漏了同样处理。

**影响。** 固定出现的主行文案噪音；同一函数里两种封顶表达不一致。
**复现。** P7。**建议。** `heal` 段沿用 `alreadyCapped` 同款分支：「回补已至上限(100%)
—— 下一重只涨威力与被动」；并补一条神魔镜零重的下一重文案判据。

### 139.8 D8：追云试炼规则写「敌方速度」，词条机制名是「先手判定」

**位置。** `src/data/endgame.ts:998`；`src/data/statNames.ts:25-30`；
`src/data/endgame.ts:165`；`src/data/pacts.ts:150`；`src/data/mutators.ts:74`。

**界面。** 追云试炼 `ruleText`：「敌方速度 +20% · 闪避 +10%」；实际
`rules: { enemyExtraMods: { speed: 0.2, dodgeRate: 0.1 } }`。

**真值。** `speed` 在 `STAT_NAMES` 中已明确改名为「先手判定」：它是
`1 + 本项修正 >= 对手速度即抢先` 的阈值，不是连续速度；`statNames.ts:25-29` 的注释
专门写了「从前叫出手速度，读起来像连续收益，于是 +6% 为什么还是后手成了必然的困惑」。
同形残留：连珠道 `ruleText`「己方速度 +8%」（`endgame.ts:165`）、逆风契约
「敌方速度 +20%」（`pacts.ts:150`）、`逐影之势`「敌人速度 +25%」（`mutators.ts:74`）。

**影响。** 数字没错，但名字让玩家按错误的连续速度模型判断这份试炼的难度。
**复现。** 纯源码/数据核对（P 系列无独立测试，见 §一百四十一 误报排除对照）。
**建议。** 所有 `speed` 词条文案改从 `STAT_NAMES.speed` 取（或统一写「先手判定」）；
顺手给 `ruleText` 与 `rules` 键的术语加一条同源判据。

### 139.9 D9：换装只补不脱——快照里为空的装备槽不会被还原

**位置。** `core/loadoutService.ts:50,67-80,104-115`；`BuildView.vue:274,293`。

**界面。** 构筑快照：「把顺手的整套功法、法宝与装备存起来，按当前处境一键换装。」
行内写「整套功法 / 法宝 / 装备」。

**行为。** `captureLoadout` 存下 capture 时刻的完整 `equipment` 映射（只有已穿槽有键）；
`applyLoadout` 只遍历 `Object.keys(loadout.equipment)` 逐槽 `equip`，不卸当前多穿的槽；
而同一函数里 `cultivation.subGongfa`（:106）与 `inventory.equippedArtifacts`（:115）
都按快照精确赋值（快照里没有的就清掉）。真 Pinia：快照只存了武器 → 之后穿上一件衣袍 →
换装回该快照 → 衣袍仍在身上，回执仍写「已切换至「快照」」。

**影响。** 「整套换装」的结果与快照不一致，且三类部件还原口径互相矛盾。若快照原本
是有意的「只补不脱」策略，则 UI 的「整套」与功法 / 法宝的精确还原需要同步改口；
目前两种情况对不上。**复现。** P9。
**建议。** 产品裁决二选一：① `applyLoadout` 对快照未包含的已穿槽执行卸下（行囊满时
`inventory.unequip` 会拒绝，需把它们计入 missing / overCap 或在回执里说明未卸下原因）；
② 保留现状，把文案从「整套」改为「快照记录中的部位」，并在 `loadoutService` 文件头
写明「未记录槽位不处理」的契约，这个差异至少有文字依据。

## 一百四十、新登记边界与观察（B1–B5 / O1–O2）

### 140.1 B1：契合 / 缺口四舍五入成「0%」

`BuildView` 卷首与 `BuildDiscovery` 都用 `formatPercent(gap, 0)`；`formatPercent` 对
0.004 这类值四舍五入成 `0%`。实测 affinity 0.249（未成路，`detectBuild` 返回 null）
时，`closestGap = 0.001`，卷首显示「尚差 0%」、发现页显示「距雏形 0%」与
「再补 0% 契合…便会成路」；affinity 0.597（仍为雏形）时，`stageMeter.gap = 0.003`，
阶梯显示「距成形还差 0% 契合。」这与第 521 轮「看板/读数的临界值」同形，但严格说
只发生在阈值前一格（未成路却说差 0%，成形前却说距成形 0%）。**建议**：缺口在
>0 且取整成 0 时显示「不足 1%」或改用 1 位小数；补临界断言（P8）。

### 140.2 B2：坏档 `trialRecords` 的 `bestRounds=0` 哨兵与未知试炼 id

`endgame.sanitize` 把坏 `bestRounds` 写成 `0` 作「无可用最好成绩」哨兵（注释见
`stores/endgame.ts:388-407`），但 `TrialPanel.vue:189,239,697` 三处直接印
`最佳 ${record.bestRounds} 回/回合`，读作「最佳 0 回合」（正常一局至少一回合）；
应像 `recordTrial` 一样把 0 读作「尚无可用最佳成绩」或「纪录待重写」。
同处 `trialRecords` 不校验 id 属于 `TRIALS`：坏档的 `ghost_trial` 会保留，而
`TrialPanel` / `celestialOverview` 按 `TRIALS` 过滤，`LegacyView` / `ApexSeal` 却按
`Object.values(trialRecords)` 计数——同一份档在两页的「已破门数」可能不同
（P11 第二条复现）。**建议**：统一按 `TRIALS` 白名单计数或在 sanitize 丢弃未知 id；
0 哨兵在 UI 走专属文案。

### 140.3 B3：坏档法宝 `equippedArtifacts` 超席位 / loadouts 超上限

`inventory.sanitize` 对 `equippedArtifacts` 只做去重与持有校验（并有
`artifactLevelDedupeResidual.spec` 按此口径钉住），不按 `artifactSlotsFor(major)`
封顶；坏档 / 导入档可让 4 件法宝全进 `currentArtifacts` / `equipMods`，
`ArtifactPanel` 卷首报「随身 4 / 1」（P10：主境 0 时 1 席），`equippedSeatRows` 只画
1 个座，行内却出现「随身 · 法 3 / 法 4」的幽灵席位；`planArtifactPlacement` 的
替换也只会把表长维持在高位。同类：`loadouts.sanitize` 不按 `MAX_LOADOUTS` 截断，
7 条坏档会显示「已存 7 / 6」（P13），装配页和存入口都按满额处理。
**建议**：产品裁决是否在 sanitize 封顶（会删玩家内容，需谨慎）或 UI 对 `carried > slots`
显示异常态并阻断换入；至少不要以「4 / 1」「7 / 6」作正常读数。

### 140.4 B4：器魂「合计深度」是逐枚原始和，不是天界结算的合并值

`soulOverview.ts:76` 的 `totalDepth` 逐枚相加 `modDepth(soulMods(s))`（与
`souls.spec` 的「满配器魂合计深度 1.52」量尺一致），界面 `SoulsView.vue:89` 把它写成
「合计深度 X / 2.6」。但 `endgame.soulMods = mergeMods(activeSouls.map(soulModsOf))`
（`stores/endgame.ts:570`）对 `lowHpDamage` / `lowHpReduction` / `shieldOnStart` 等
`DIMINISH_KEYS` 按来源 1 / 0.75 / 0.5 / 0.25 递减。实测三枚同型化真背魂：
`totalDepth = 2.00`，`modDepth(mergeMods(...)) = 1.50`；同一屏「合计」词条行显示的是
合并后的值（合计词条较低），而「合计深度」显示原始和。且分母 `2.6` 是
`CELESTIAL_BASE_DEPTH`（整身构筑深度基准），不是「器魂层」的基准。
这不属于实现错误（注释明确是逐枚相加的 yardstick），但界面没有说明这两点，
玩家容易把「合计深度 2.00 / 2.6」读成「天界结算也会按 2.00 增厚」。
**建议**：注明口径（「三席原始深度和（未计同键递减）」），或改用
`modDepth(endgame.soulMods)` 的有效值和与之匹配的说明；补一条「合计词条 / 深度与
合并口径」的回归测试（P12）。

### 140.5 B5：弃器契自动卸下法宝但没有件数回执

`RebirthDialog.vue:455-471` 签下 `bannedItemKind === "artifact"` 的逆旅契后执行
`inventory.equippedArtifacts = []`，只由 `signLifeTrial` 发
「「契名」既立,此生再无回头路」一条 toast，不说明卸下了几件、是否已被收回行囊。
法宝本身不会丢（不是销毁），但玩家在弹窗关闭后看到法宝位空掉却无账可查；
建议回执补「已请下 N 件法宝（仍在行囊）」或让该行在弹窗关闭前展示一次。

### 140.6 O1：器魂「去取舍」打开的弹窗里无法卸下在席器魂

`SoulsView.vue:828-834,866-870` 中 `nextAction === "choose"` 时 lead 写
「三席已满，先做取舍」「卸下一席，才装得下新的路数」，label「去取舍」实际指向
`idleOpen = true`（散置形意弹窗）。该弹窗的「装配」按钮在 `slotsFull` 时全部
disabled「槽已满」，弹窗里没有在席三席的卸下入口；玩家必须关闭弹窗回主屏按席上的
「卸下」，再重新打开。文案指令（卸下一席）与动作入口（打开闲置列表）不对齐。
建议 `choose` 动作直接 `scrollToSeats()`，或在闲置弹窗里补一行「先到三席卸下一缕」
并给在席卸下按钮。

### 140.7 O2：挑战书命名的两处未命名写法

`TrialPanel.vue:783` 步骤值写 `draft.name.trim() || "未名"`，`:496` 约文写
`draft.name.trim() ? `《…》` : "未命名"`；同一字段在同一屏两种叫法（纯文案小差）。
另 `challengeStepValue("name")` 的使用，建议统一成同一个常量/句子来源。

## 一百四十一、误报排除 / 已守复核

1. **试炼预览 vs 真打**：`trialForecast.spec` 对十门试炼逐门比胜负 / 场次 / 回合；
   本轮跑了它（含 78 个相关 spec 中的 `trialForecast.spec`），全绿；`TrialPanel` 的
   `forecastTrial` 输入与 `challengeTrial` 的 `trialLineup` 同源，未发现分叉。
   `trialForecastText` 的「可破 / 止步第 N 战 / 道源照扣」与真打拒绝臂（先扣道源）一致。
2. **四墙 / 七类 / 60 场**：`WALL_IDS` 4 类、`ENEMY_ARCHETYPES` 7 类、
   `MATCHUP_SAMPLE_RUNS` 60，界面全部从这些常量读取；`matchupCaveat.spec` 守住
   「不是精确胜率」「四墙通吃才称万金油」及样本量现算。未发现「七」「四」写错。
3. **法宝数值与说明同源**：`artifactValue` / `artifactActiveText` /
   `artifactNextLevelGain` 逐件对 `active.desc` / 封顶的账目正确（`artifactEffects.spec`
   全绿）；D1 是**同一节拍被印两遍**，不是数值缩放错；D7 是**封顶文案分支漏了 heal**，
   不是数值错误。
4. **今日天道 / 天道变数 / 挑战书 / 试炼的消耗与赏格**：*每个*入口报价与
   `spendDaoSource` / `addDaoSource` 实扣一致（每日 15、变数 18/55、挑战 15/verdict、
   试炼 15 / 首破 rewardDaoSource），`challengeMutation` 在扣费前校验变数 id，
   `undertakeDaily` 校验旧题与当日重复领赏；`dailyChallenge` / `challenge` 相关 spec 全绿。
5. **构筑快照席位与命名**：`loadoutService.applyLoadout` 对辅修 / 法宝去重、按
   `dongfu.subGongfaSlots` / `artifactSeatCap()` 截断并汇报；`stores/loadouts.sanitize`
   逐项收形、坏形状整条丢；`clipName` 按码点；相关 `loadoutService.spec`、
   `loadouts.spec`、`formal/loadoutSeatLaws.spec`、`property/loadoutSeatDedupeResidual.spec`
   全绿。D9 是 **空槽语义** 的缺口（不在这些席位去重 / 截断判据覆盖范围）。
6. **器魂凝炼拒绝臂与 0/0 零态**：锁定 / 已穿戴 / 白板 / 道源不足四条拒绝路径都不动
   状态（`soulService.spec`）；预览 `soulModsFor` 与成品 `soulMods` 同函数
   （`soulForge.spec`）；可凝零态已在第 7 轮修好并由 `soulTallyFields.spec`
   守住「散 0 缕 · 暂无可凝」不印 0/0。D2 / D6 只涉及「已淬养提示」与「无任何词条」
   的文案 / 口径。
7. **既有边界复核（不重复计数）**：弃器契 / 断粮契的「祭炼随身 / 服 用」点击前
   不置灰、只有 toast（第 2、5 轮）；挑战书「立约」未验约时置灰但章首写「待验约」
   且邻钮「验约」，不可立时 verdict 块写原因（第 5 轮 §38.5）；终末试炼「场场界主
   强度」措辞（第 1 轮）。复核均仍成立，不列本轮新缺陷。
8. **未列入误报的一项**：`data/endgame.ts` 的 `DEFAULT_MAX_ROUNDS = 40` 与战斗真默认
   50 的分叉在第 1 轮已登记，且只影响 `adverseViolations` 的契约校验方向，不是本轮
   构筑 / 器魂 / 试炼 UI 读数的新缺陷。

## 一百四十二、可执行最小复现

以下共用头部 + P1–P13 九个逻辑组在基线 `b49cff73` 上跑通（15 tests / 15 passed）；
临时探针已删除。复现文件放在 `src/core/*.spec.ts` 下即可由 `vp test run` 执行。

### 142.0 共用头部

```ts
import { beforeEach, describe, expect, it } from "vite-plus/test";
import type { EquipmentInstance } from "@/types";
import { readSource } from "@/test/readSource";
import { resetPinia } from "@/test/specKit";
import {
  ARTIFACT_MAX_SLOTS,
  ARTIFACTS,
  artifactActiveText,
  artifactDef,
  artifactNextLevelGain,
  artifactSlotsFor,
} from "@/data/artifacts";
import { artifactBeatIsAlways, artifactBeatText } from "@/ui/artifactBeat";
import { describeArtifact } from "@/ui/codex";
import { formatGN, formatPercent } from "@/utils/format";
import { toNum } from "@/utils/gnum";
import { hasInvestment } from "@/core/smartKeep";
import { enhanceInvested } from "@/core/salvage";
import { soulOverview } from "@/core/soulOverview";
import { canRefine, previewSoul } from "@/core/soulForge";
import { mergeMods, modDepth } from "@/core/statsCalc";
import { soulMods, type SoulInstance, type SoulTypeId } from "@/data/souls";
import {
  STYLE_EMERGENCE_AFFINITY,
  buildAffinityRows,
  buildSources,
  detectBuild,
} from "@/core/buildDetect";
import { buildStageMeter } from "@/ui/buildDesk";
import { usePlayerStore } from "@/stores/player";
import { useInventoryStore } from "@/stores/inventory";
import { useEndgameStore } from "@/stores/endgame";
import { useLoadoutsStore } from "@/stores/loadouts";
import { captureLoadout, applyLoadout } from "@/core/loadoutService";
import { buildPlayerSnap } from "@/core/playerSnap";
import { recordMark, snapFromReplay } from "@/core/endgameService";
import { compareSnaps } from "@/core/compare";
import { buildSnap, BUILD_PROFILES } from "@/core/buildSim";
import { CELESTIAL_WORLDS } from "@/data/endgame";
import { artifactDeskSummary } from "@/core/artifactDesk";

const item = (p: Partial<EquipmentInstance> & Record<string, unknown>): EquipmentInstance =>
  ({
    uid: "u",
    templateId: "w_zidian",
    quality: "heaven",
    tier: 9,
    level: 0,
    affixes: [],
    ...p,
  }) as EquipmentInstance;

beforeEach(resetPinia);
```

### 142.1 P1（D1）：法宝节拍与说明重复（纯函数 + 源码）

```ts
describe("P1 法宝节拍与已含节拍的说明重复", () => {
  it("法宝全册与图鉴都把「每 N 回合」说两遍", () => {
    const def = artifactDef("af_muyu")!;
    expect(def.active.desc).toContain("每 4 回合");
    expect(artifactActiveText(def, 0)).toContain("每 4 回合");
    expect(artifactBeatText(def)).toBe("每 4 回合");
    const panelText = `${artifactActiveText(def, 0)} ${artifactBeatText(def)}`;
    expect(panelText.split("每 4 回合").length - 1).toBe(2);
    expect(readSource("src/components/inventory/ArtifactPanel.vue")).toContain(
      "artifactBeatText(row.def)",
    );
    const codex = describeArtifact(def, 0, true).desc;
    expect(codex.split("每 4 回合").length - 1).toBe(2);
    expect(codex).toContain("节拍 · 每 4 回合");
  });

  it("唯一「随身常在」的那件:图鉴反而省掉节拍，而它 desc 没写常在", () => {
    const def = artifactDef("af_wuxiangzhu")!;
    expect(artifactBeatIsAlways(def)).toBe(true);
    expect(def.active.desc).not.toContain("常在");
    expect(describeArtifact(def, 0, true).desc).not.toContain("节拍");
  });
});
```

### 142.2 P2（D2）：只重铸 / 只封存的器报「×0 · 0」（真 Pinia + 纯函数）

```ts
describe("P2 已重铸/已封存的器入炉仍报「器灵尘×0 · 灵石 0」", () => {
  it("hasInvestment 为真，enhanceInvested 却两笔都是 0", () => {
    const reforged = item({ uid: "re1", reforgeCount: 1, affixes: [{ id: "crit3", roll: 1 }] });
    expect(hasInvestment(reforged)).toBe(true);
    const spent = enhanceInvested(reforged);
    expect(spent.dust).toBe(0);
    expect(toNum(spent.stone)).toBe(0);
    const line = `此器已淬养,入炉将连同强化投入一并失去(器灵尘×${formatGN(spent.dust)} · 灵石 ${formatGN(spent.stone)})`;
    expect(line).toBe("此器已淬养,入炉将连同强化投入一并失去(器灵尘×0 · 灵石 0)");
    expect(readSource("src/views/SoulsView.vue")).toContain("row.invested && row.investedCost");

    const sealed = item({
      uid: "se1",
      reforgeCount: 0,
      sealedAffixIds: ["crit3"],
      affixes: [{ id: "crit3", roll: 1 }],
    });
    expect(hasInvestment(sealed)).toBe(true);
    expect(enhanceInvested(sealed).dust).toBe(0);
    expect(toNum(enhanceInvested(sealed).stone)).toBe(0);

    // 真进可凝清单（既不是锁定/佩戴，也真有形意）
    const pulse = soulOverview({
      activeSouls: [],
      soulList: [],
      items: [reforged],
      equippedUids: new Set(),
      daoSource: 100,
    });
    expect(pulse.refinable.map((x) => x.uid)).toEqual(["re1"]);
  });
});
```

### 142.3 P3（D3）：旧筑对照说「四天」，数据是五界（纯数据 + compareSnaps）

```ts
describe("P3 旧筑对照说「四天」而天界是五界", () => {
  it("BuildView 文案「四天局面」与 CELESTIAL_WORLDS.length=5 / compareSnaps 返回 5 行", () => {
    expect(CELESTIAL_WORLDS.length).toBe(5);
    const report = compareSnaps(buildSnap(BUILD_PROFILES[1]!), buildSnap(BUILD_PROFILES[1]!));
    expect(report.rows.length).toBe(5);
    expect(readSource("src/views/BuildView.vue")).toContain("看四天局面各有何异");
  });
});
```

### 142.4 P4（D4）：对照的「今」缺器魂、「彼」含器魂（真 Pinia）

```ts
describe("P4 旧筑对照的「今」是凡界快照，而道痕「彼」含器魂", () => {
  it("当前对比输入缺器魂，复放出来的过往构筑却带着器魂", () => {
    const player = usePlayerStore();
    player.initCharacter("审计", { roots: [] } as never);
    const endgame = useEndgameStore();
    const soul: SoulInstance = { uid: "s1", type: "beishui", grade: 5, fromName: "神品" };
    endgame.addSoul(soul);
    expect(endgame.equipSoul("s1")).toBe(true);

    const mortal = buildPlayerSnap();
    const celestial = buildPlayerSnap(true);
    expect(mortal.mods.lowHpDamage ?? 0).toBe(0);
    expect(celestial.mods.lowHpDamage ?? 0).toBeGreaterThan(0);

    recordMark("qisha", "七杀试炼", true, 10);
    const mark = endgame.marks[0]!;
    expect(mark.replay!.mods.lowHpDamage ?? 0).toBeGreaterThan(0);
    const old = snapFromReplay("彼时构筑", mark.replay!);
    expect(old.mods.lowHpDamage ?? 0).toBeGreaterThan(0);

    const view = readSource("src/views/BuildView.vue");
    expect(view).toContain("compareSnaps(buildPlayerSnap(), snapFromReplay(\"彼时构筑\"");
    // 两侧输入基准不同；对照世界仍是天界五界
    expect(compareSnaps(mortal, old).rows).toHaveLength(5);
    expect(compareSnaps(celestial, old).rows).toHaveLength(5);
  });
});
```

### 142.5 P5（D5）：只靠装备成路时「成路于」为空（真 Pinia）

```ts
describe("P5 「成路于」漏掉装备这一路来源", () => {
  it("只靠装备核心词条成的背水流，buildSources 返回空", () => {
    const player = usePlayerStore();
    player.initCharacter("审计", { roots: [] } as never);
    const inv = useInventoryStore();
    const weapon = item({
      uid: "eq1",
      templateId: "w_zidian",
      quality: "heaven",
      tier: 9,
      affixes: [
        { id: "bs1", roll: 1 },
        { id: "bs3", roll: 1 },
      ],
    });
    inv.addEquipment(weapon);
    inv.equip("eq1", "weapon");
    const build = detectBuild(player.finalStats.mods);
    expect(build?.style.id).toBe("beishui");
    expect(build?.affinity).toBeGreaterThanOrEqual(0.25);
    expect(buildSources(build!.style)).toEqual([]);
    expect(readSource("src/components/build/BuildDiscovery.vue")).toContain("装备与天赋");
  });
});
```

### 142.6 P6（D6）：有普通词条的法器也入不得炉（纯函数 + 源码）

```ts
describe("P6 「无任何词条的法器都入不得炉」把有词条的也挡在炉外", () => {
  it("只带攻击/防御词条的法器有词条却凝不出形意", () => {
    const inst = item({
      uid: "nb1",
      templateId: "w_zhuqing",
      quality: "mortal",
      tier: 1,
      affixes: [
        { id: "atk1", roll: 1 },
        { id: "def1", roll: 1 },
      ],
    });
    expect(inst.affixes.length).toBe(2);
    expect(previewSoul(inst).type).toBeNull();
    expect(canRefine(inst)).toBe(false);
    const pulse = soulOverview({
      activeSouls: [],
      soulList: [],
      items: [inst],
      equippedUids: new Set(),
      daoSource: 100,
    });
    expect(pulse.refinableCount).toBe(0);
    expect(readSource("src/views/SoulsView.vue")).toContain("无任何词条的法器都入不得炉");
  });
});
```

### 142.7 P7（D7）：神魔镜下一重回补给 from → to（纯函数 + 源码）

```ts
describe("P7 法宝「下一重」对已封顶的回补仍印 100% → 100%", () => {
  it("神魔镜零重回补已在十成顶，下一重仍给 from→to", () => {
    const def = artifactDef("af_shenmojing")!;
    const gain = artifactNextLevelGain(def, 0)!;
    expect(gain.heal!.from).toBeCloseTo(1, 10);
    expect(gain.heal!.to).toBeCloseTo(1, 10);
    expect(gain.heal!.capped).toBe(true);
    const fragment = `回补 ${formatPercent(gain.heal!.from)} → ${formatPercent(gain.heal!.to)}(已至上限)`;
    expect(fragment).toBe("回补 100% → 100%(已至上限)");
    expect(readSource("src/components/inventory/ArtifactPanel.vue")).toContain(
      "`回补 ${formatPercent(gain.heal.from)} → ${formatPercent(gain.heal.to)}${gain.heal.capped ? \"(已至上限)\" : \"\"}`",
    );
  });
});
```

### 142.8 P8（B1）：契合 / 缺口显示成 0%（纯函数）

```ts
describe("P8 构筑契合 / 缺口四舍五入成 0%", () => {
  it("未成路却报「尚差 0%」；成形前也报「距成形还差 0%」", () => {
    const below = { comboRate: 0.3 * 0.249, comboDamage: 0.4 * 0.249 };
    expect(detectBuild(below)).toBeNull();
    const rows = buildAffinityRows(below);
    expect(rows[0]!.style.id).toBe("lianji");
    const gap = Math.max(0, STYLE_EMERGENCE_AFFINITY - rows[0]!.affinity);
    expect(gap).toBeGreaterThan(0);
    expect(formatPercent(gap, 0)).toBe("0%");

    const nearMature = { comboRate: 0.3 * 0.597, comboDamage: 0.4 * 0.597 };
    const b = detectBuild(nearMature)!;
    expect(b.stageName).toBe("雏形");
    const meter = buildStageMeter(b.affinity);
    expect(meter.gap).toBeGreaterThan(0);
    expect(formatPercent(meter.gap, 0)).toBe("0%");
  });
});
```

### 142.9 P9（D9）：快照为空的装备槽不被还原（真 Pinia）

```ts
describe("P9 换装不还原「快照里为空的装备槽」", () => {
  it("快照只存了武器；之后穿上的衣袍在换装后仍留在身上", () => {
    const player = usePlayerStore();
    player.initCharacter("审计", { roots: [] } as never);
    const inv = useInventoryStore();
    const weapon = item({ uid: "w1", templateId: "w_zidian" });
    const body = item({ uid: "b1", templateId: "b_mabu", affixes: [] });
    inv.addEquipment(weapon);
    inv.addEquipment(body);
    inv.equip("w1", "weapon");
    const lo = captureLoadout("快照")!;
    expect(lo.equipment.weapon).toBe("w1");
    expect(lo.equipment.body).toBeUndefined();
    inv.equip("b1", "body");
    expect(inv.equipped.body).toBe("b1");
    expect(applyLoadout(lo.id)).toBe(true);
    expect(inv.equipped.weapon).toBe("w1");
    // 快照里没有 body 槽，但当前穿的 body 没有被还原掉
    expect(inv.equipped.body).toBe("b1");
    expect(readSource("src/core/loadoutService.ts")).toContain(
      "for (const slot of Object.keys(loadout.equipment) as EquipSlot[])",
    );
  });
});
```

### 142.10 P10（B3）：坏档法宝超席位（真 Pinia）

```ts
describe("P10 坏档法宝超席位仍全上阵 / 账报 4 / 1", () => {
  it("sanitize 不去重后不按席位封顶；随身 4 / 1 且 4 件都进挂载表", () => {
    const player = usePlayerStore();
    player.initCharacter("审计", { roots: [] } as never);
    expect(player.major).toBe(0);
    const inv = useInventoryStore();
    const defs = ARTIFACTS.slice(0, 4).map((a) => a.id);
    inv.$patch({
      artifacts: defs.map((defId) => ({ defId, level: 0 })),
      equippedArtifacts: defs,
    } as never);
    inv.sanitize();
    expect(inv.equippedArtifacts).toHaveLength(4);
    const slots = artifactSlotsFor(player.major);
    expect(slots).toBe(1);
    expect(ARTIFACT_MAX_SLOTS).toBe(2);
    const summary = artifactDeskSummary(
      defs.map(() => ({ equipped: true, hasUpgrade: true, affordable: true })),
      slots,
    );
    expect(summary.carried).toBe(4);
    expect(summary.slots).toBe(1);
    expect(summary.emptySlots).toBe(0);
    expect(`${summary.carried} / ${summary.slots}`).toBe("4 / 1");
  });
});
```

### 142.11 P11（B2 / B5）：坏档 trialRecords（真 Pinia + 源码）

```ts
describe("P11 坏档 trialRecords bestRounds=0 哨兵被界面当成「最佳 0 回合」", () => {
  it("sanitize 把坏 bestRounds 写成 0，界面照印", () => {
    const endgame = useEndgameStore();
    endgame.$patch({ trialRecords: { qisha: { clears: 1, bestRounds: "bad" } } } as never);
    endgame.sanitize();
    expect(endgame.trialRecords.qisha).toEqual({ clears: 1, bestRounds: 0 });
    expect(`最佳 ${endgame.trialRecords.qisha!.bestRounds} 回合`).toBe("最佳 0 回合");
    const panel = readSource("src/components/celestial/TrialPanel.vue");
    expect(panel).toContain("`最佳 ${endgame.trialRecords[selectedTrial.id]!.bestRounds} 回合`");
    expect(panel).toContain("`最佳 ${endgame.trialRecords[trial.id]!.bestRounds} 回`");
  });

  it("未知试炼 id 留在 trialRecords，联动页面把它算进已破门数", () => {
    const endgame = useEndgameStore();
    endgame.$patch({
      trialRecords: {
        qisha: { clears: 1, bestRounds: 10 },
        ghost_trial: { clears: 1, bestRounds: 5 },
      },
    } as never);
    endgame.sanitize();
    expect(endgame.trialRecords.ghost_trial).toBeTruthy();
    const deedsCount = Object.values(endgame.trialRecords ?? {}).filter(
      (r) => (r?.clears ?? 0) > 0,
    ).length;
    expect(deedsCount).toBe(2);
  });
});
```

### 142.12 P12（B4）：器魂合计深度原始和 vs 合并值（纯函数）

```ts
describe("P12 器魂「合计深度」是逐枚原始和，不是天界结算的合并值", () => {
  it("三枚同型化真：显示合计深度 2.00，合并词条只有 1.50", () => {
    const active: SoulInstance[] = [0, 1, 2].map((i) => ({
      uid: `s${i}`,
      type: "beishui" as SoulTypeId,
      grade: 5,
      fromName: "神品",
    }));
    const overview = soulOverview({
      activeSouls: active,
      soulList: active,
      items: [],
      equippedUids: new Set(),
      daoSource: 0,
    });
    const merged = mergeMods(active.map(soulMods));
    const effective = modDepth(merged);
    expect(overview.totalDepth).toBeCloseTo(2.002, 2);
    expect(effective).toBeCloseTo(1.50075, 2);
    expect(overview.totalDepth - effective).toBeGreaterThan(0.4);
    expect(`合计深度 ${overview.totalDepth.toFixed(2)} / ${overview.baseDepth}`).toBe(
      "合计深度 2.00 / 2.6",
    );
    expect(readSource("src/views/SoulsView.vue")).toContain(
      "合计深度 ${soulPulse.totalDepth.toFixed(2)}",
    );
  });
});
```

### 142.13 P13（B3）：坏档 loadouts 超上限（真 Pinia）

```ts
describe("P13 坏档 loadouts 可超过 MAX_LOADOUTS，卷首报 7 / 6", () => {
  it("sanitize 不封顶，7 条快照都留在列表里", () => {
    const store = useLoadoutsStore();
    store.list = Array.from({ length: 7 }, (_, i) => ({
      id: `x${i}`,
      name: `套${i}`,
      seal: "道",
      mainGongfa: null,
      subGongfa: [],
      artifactIds: [],
      equipment: {},
    }));
    store.sanitize();
    expect(store.list).toHaveLength(7);
    expect(`已存 ${store.list.length} / 6`).toBe("已存 7 / 6");
  });
});
```

> 临时探针两次夹具修正（记录，避免报告被误读为「一次写对」）：P6 初版用
> `w_zidian`（其 `fixedMods` 带 `speed`，属连魂判定键），凝出连魂而非 null；
> 改用无 `fixedMods` 的 `w_zhuqing` 后绿。P7 初版把神魔镜 id 写成 `af_shenmo`，
> 改 `af_shenmojing` 后绿。其余探针一次通过。

## 一百四十三、运行结果与范围证据

**基线。** `git rev-parse HEAD` → `b49cff731f34141d7237230bc381b07c7fc60e8d`
（`fix(market): 第十五轮 B2 只读页空货架不再报换货时钟`）。

**临时探针（已删）。** 13 组 / 15 tests 全绿；覆盖 D1–D9、B1–B4 的可执行复现；
删除后 `git status --short` 无残留（报告追加后只显示本报告文件被修改）。

**相关 spec（全绿）。**

```text
命令  vp test run <78 个相关 spec>
结果  78 files / 514 tests passed（Duration 17.93s）
包含  core: apexDeeds / apexDeedsFull / apex / artifactActiveUnique / artifactEffects /
      artifactGrowth / artifactLadder / artifactQualityLadder / artifactWudaoSink /
      specArtifactIndependence / vowWarnBeforeArtifact / buildAdvisor /
      buildBaseSingleSource / buildDetect / buildSearch / buildSim / celestialCaliber /
      celestialOverview / celestialReward / celestialRuleText / celestialRuleTruth /
      dailyBoardSwitch / dailyCandidateTrace / dailyChallengeRollover / dailyRewardTier /
      dailyRouteHint / dailyRouteTab / dailySettleOrder / endgameService /
      engineReforgeParity / lifeTrialService / lifeTrialVisibility / loadoutService /
      reforge / reforgeAuto / reforgeWording / soulForge / soulGradeLadder /
      soulOverview / soulService / souls / trialAxisTruth / trialDocListing /
      trialEncounterBind / trialForecast / trialGoalBind / trialItemBind /
      trialMotivation / trialRouteBind / trialSurfaceTruth / trialUnlockBind
      formal: dailyClockLaws / dailyRolloverLaws / loadoutSeatLaws
      property: artifactLevelDedupeResidual / challengeFeeOrder / lifeTrialTrialResidual /
      loadoutSeatDedupeResidual / soulGradeResidual / trialResidual
      stores: endgame / inventoryArtifacts / loadouts
      ui: artifactBeat / artifactMoment / buildDesk / buildDiscovery /
      buildDiscoveryGapText / codexArtifactTier / lifeTrialArchive / reforgeBudget /
      soulDesk / soulDetailScene / soulGradeSeal / soulScene / soulTallyFields /
      soulTypeLore / trialScene
```

**类型检查。**

```text
命令  vp run type-check  →  vue-tsc -b  →  退出码 0，无输出（通过）
```

**未做。** 本轮按只读纪律未起 dev server / 真浏览器 `layout-check` / `ui-smoke` /
全量 `vp run verify`；因此 D1–D9 的 DOM 呈现与布局影响仅由源码 / 纯函数 / 真 Pinia
证实，真浏览器与全量门禁交给 Lead 在修复后收口。**未提交 git。**

**并发观察。** 本报告落笔后，工作区同时出现了 D1/D2/D3/D6/D7/D8 等修复改动
（非本轮审计产出，本轮未改产品源码）；上述实测、行号与探针结果均以基线
`b49cff73` 为准，修复后的复核以 Lead 收口为准。

## 一百四十四、判据建议与遗留

1. **D1**：二选一统一「节拍」来源——要么在 `artifactActiveText` 层把 desc 中的
   「每 N 回合」抽出来只由 `artifactBeatText` 提供，要么删 `ArtifactPanel` /
   `codex.ts` 的节拍追加；同时把 `artifactBeatIsAlways` 的判据改成读 desc 是否真的
   含「常在」（无相念珠）；同步 `artifactEffects.spec` 的 `activeText === desc` 契约。
   补一条「法宝全册 / 图鉴中每 N 回合只出现一次」的判据。
2. **D2**：`SoulsView` 的已淬养提示按投入来源拆开：强化用 `enhanceInvested`，重铸 /
   封存引用 `reforgeCount` / `sealedAffixIds`；补「只重铸 / 只封存 / 强化 3 级 / 三者并存」
   四组文案判据，确保 0/0 不再出现在「已淬养」旁。
3. **D3**：旧筑对照与 `EquipWhatIfPanel` 的「四天」改为从 `CELESTIAL_WORLDS.length`
   派生或写「诸天」；补 `dataTextAudit` 式的「N 天」与常量对账，至少覆盖 UI 字符串。
4. **D4**：`BuildView` 旧筑对照「今」改 `buildPlayerSnap(true)`（或明确两侧同口径的
   凡界化）；在 `souls` / `compare` 附近补「有在席器魂时旧筑对照的今侧含器魂」判据。
5. **D5**：`buildSources` 补装备（`resolveEquipStats`）、悟道分支等来源；若要限定
   范围则把发现页 / 标题的「装备」承诺同步改口；补「装备核心词条成路时来源非空」
   与「所有 finalStats 固定来源名可解释」的判据。
6. **D6**：空态与章法改「六路主导词条 / 形意」口径，并在空态说明普通词条不入炉；
   补非判定词条装备的 `refinableCount === 0` 判据与对应文案断言。
7. **D7**：`heal` 段沿用 `alreadyCapped` 分支；补「神魔镜 / 其他 drain 在顶」的下一重
   文案判据（无 from→to 重复）。
8. **D8**：`ruleText` 里的 `speed` 统一走 `STAT_NAMES.speed`（追云、连珠、逆风契、
   逐影之势等同形处）；补术语同源判据。
9. **D9**：产品裁决快照空槽语义；若采用精确还原，`applyLoadout` 需处理未入快照的
   装备槽（并考虑行囊满时 `unequip` 失败的回执）；若保留只补不脱，至少把「整套」
   改口并在 `loadoutService` 文件头写明契约。补对应真 Pinia 回归。
10. **B1–B5 / O1–O2**：B1 缺口 >0 且显示成 0% 时用「不足 1%」或 1 位小数；
    B2 `bestRounds=0` 哨兵在 UI 走「尚无可用最佳成绩」，未知试炼 id 在 sanitize 或
    计数处统一按 `TRIALS`；B3 超席位 / 超上限显示异常态或 sanitize 封顶（需产品裁决）；
    B4 注明合计深度是原始和还是改用有效合并值；B5 弃器契卸法宝回执补件数；
    O1 `choose` 动作改 `scrollToSeats` 或在闲置弹窗补卸下入口；O2 统一「未命名」。
11. **遗留**：本轮 D1–D9 均在基线实测并已先报 Lead（§一百三十九），未改产品；
    建议按「D1 节拍单源 → D2 淬养账 → D4 对照基准 → D9 空槽裁决 → D3/D5/D6/D7/D8
    文案 → B1–B5 边界」收口；真浏览器门与该轮全量 `vp run verify` 尚未在本任务内跑
    （只读约束与时间成本），交 Lead 修复后复核。**未提交 git。**

# 第十七轮：人物 / 名号 / 图鉴 / 建号 / 欢迎 / 导航展示层同源审计（基线 HEAD `293fc931`）

## 一百四十五、结论摘要（第十七轮 · 人物 / 名号 / 图鉴 / 建号 / 欢迎 / 导航）

本轮只读审计：未改产品源码，未提交 git；唯一仓库改动是本文件。所有 `file:line` 按基线
HEAD `293fc931`（`fix(layout-check): 法宝欠料账/画像灵兽/行年续开三处夹具与量法收口`）。

| 判定 | 数量 | 条目 |
| --- | ---: | --- |
| 真缺陷（新发现，已先报 Lead，未改产品） | 7 | D1 修行画像 riskBias 一次行动即定论且破境被判「惯以险求胜」；D2 藏珍 4 个 custom 未达成却报「全谱已成」；D3 名号谱开谱提示恒写「首行是佩印」；D4 `/legacy` 一页三名（修仙录 / 轮回录 / 三生录）且搜不到；D5「流派」在人物页与画像弹窗两处不同源；D6 返回按钮写「← 人物」却按历史退回任意来路；D7 导航/目标文案写死「七道」，`DAO_PATHS` 实为 8 条 |
| 新登记边界 / 待裁决 | 3 | B1 画像机缘（≤3）/悟道分支（≤2）静默截断；B2 重置确认「已历世数」比全站当前世号少 1；B3 名号/灵兽双契总览 `dot` 为「未集齐」常亮、无读屏文案 |
| 误报排除 / 已守复核 | 11 类 | 底栏五签命名、RealmCodex 已渡+脚下+尚余自洽、29 顶名号/44 只灵兽/16 路方向、建号字数硬编码（既有 B10）、入山契勾选门与草稿校验、CreateView 重复点击/额度禁用、Welcome 导入回执与转场定时器、routeAdmit 准入、useRouteTab 离场保护、`titleEntryState` 已先守 owned（既有 66.3 已修）、导航 signals 三处同源 |

六条真缺陷的共同形状：**界面上的一个名称 / 结论，与它背后的数据源或另一处同名读数对不上**。

```text
D1 画像说「一次偶然不写成性情」，riskBias 只看总和 >0，破境一次即写成「惯以险求胜」
D2 藏珍「全谱已成」只问 nearest(target!==null) 是否为空，4 枚 custom 未达成也算已成
D3 名号谱说「首行是佩印」，而 titleRows 排序只把 worn 置顶，无 worn 时首行是首枚「未获得」
D4 同一册在玄枢图叫轮回录、人物页叫修仙录、页题叫三生录，寻册只认轮回录
D5「流派」一处读 finalStats（含 buff/天时），一处读 permanentMods（不含），同屏两个答案
D6 按钮标签指明目的地「人物」，goBack 却优先 history.back() 回到任意来处
D7 玄枢图分册描述与首页目标 hint 写「七道」，数据 DAO_PATHS 是 8 条
```

## 一百四十六、口径与覆盖

```text
任务        第十七轮 UI 同源审计：人物 / 名号 / 图鉴 / 建号 / 欢迎 / 导航
人物        CharacterView.vue、IdentityDialog.vue、characterDesk.ts、characterDossier.spec
            core/identityService.ts、stores/player.ts（finalStats / permanentMods / sanitize）
            ui/companionTime.ts、ui/elementGains.ts、ui/reincarnationDesk.ts
名号        TitlesView.vue、NameBeastSwitch.vue、ui/titlesDesk.ts
            core/titleProgress.ts、core/achievementProgress.ts、data/{titles,pets,achievements}
图鉴        CollectionView.vue、CollectionCabinet.vue、AchievementEntry.vue、ui/collectionDesk.ts
            core/collectionProgress.ts、ui/codex.ts、stores/quests.ts（新得/时刻/清账）
建号/欢迎   WelcomeView.vue、CreateView.vue、OpeningPact.vue、openingDesk.spec 等
            router/guard.ts、stores/game.ts（createProfile / createRerolls / sanitize）
导航        BottomNavigation.vue、DesktopSpine.vue、NavigationAtlas.vue
            ui/navigation.ts、ui/atlas.ts、ui/folioArrival.ts、ui/folioMasthead.spec
            router/goBack.ts、composables/{useNavigationSignals,useRouteTab}.ts
            ui/identityScene.spec、ui/openingStepCount.spec、ui/openingConsentGate.spec
```

## 一百四十七、审计表

| # | 范围 / 动作 | 源码位置 | 承诺 / 实测对照 | 判定与结论 |
| ---: | --- | --- | --- | --- |
| 1 | 人物页总案：战力权重 / 占战力比 / 灵根 / 寿元 / 资质地板 | `CharacterView.vue:69-277,809-863`；`player.ts` finalStats/lifespanMax | 三围、权重与占比同读 `POWER_WEIGHTS` 与 `mulN`；寿元余数 = `lifespanMax - age`，raw realm lifespan 不参与；地板读 `aptitudeFloorBrief` 同一函数 | 已守（`characterDossier.spec` / `characterDesk.spec` 复跑） |
| 2 | 人物页行藏四组与来源明细 | `CharacterView.vue:282-520,893-996`；`ui/characterDesk.ts:64-215` | 四组键覆盖 `STAT_NAMES`，值与 `isSoftCapped` / `breakdown` 读 finalStats；空组不上账，全册与来源弹窗同源 | 已守 |
| 3 | 人物页卷末九行目录 / 入口计数 | `CharacterView.vue:527-693,1009-1010` | 九行；藏珍行用 `achievementCounts` + `collectionProgressOverviewFromCodex`，与藏珍页同一份九册 | 已守 |
| 4 | 修行画像：称谓 / 根因 / 机缘 / 灵兽 / 三数 / 道龄 | `IdentityDialog.vue:1-160,195-270`；`identityService.ts` | 四根因、机缘事件原文、灵兽姓名性格、三数读 `quests.counter`、道龄读 `game.totalPlaySec`；但风险判词见 #5 | **D1**（风险判词）、**B1**（机缘/悟道截断） |
| 5 | 风险倾向 `riskBias` 判定 | `identityService.ts:113-118`；`IdentityDialog.vue:248-260` | 界面 hint「不把一次偶然写成性情」；实现 `sum>0 ? (kills >= explores*2 ? gamble : steady) : null`。仅 `breakthroughs=1` → `0>=0` → gamble，判词「杀伐多于历练」；仅 `kills=1` 同样成「惯以险求胜」 | **真缺陷 D1** |
| 6 | 修行画像「流派」根因 | `identityService.ts:107-108`；`CharacterView.vue:998` | 人物页流派读 `finalStats.mods`（含丹药/天时/在身之卦），画像读 `permanentMods`（排除瞬态）；给 `buff_pofu` 后人物页「背水流」而画像「未定」 | **真缺陷 D5**（同名两口径） |
| 7 | 修行画像机缘 / 悟道根因上限 | `identityService.ts:26,91,100-104` | 机缘 `.slice(0,3)`、悟道 `.slice(0,2)`，界面只说「取过的路，留下印记」不提示仅列前几条；>3 个 take 后第 4 条及以后消失 | **边界 B1** |
| 8 | 名号页双契总览当前 / 刻度 / 进度 | `TitlesView.vue:706-716,806-838`；`ui/titlesDesk.ts:41-50` | 计数读 `quests.titlesOwned` / `collections.pet`，`nameBeastMeter` 夹取、全收才 complete；进度条刻度与徽标同源 | 已守 |
| 9 | 名号/灵兽行态与佩戴/唤伴 | `ui/titlesDesk.ts:74-115`；`TitlesView.vue:645-668,705-720,755-790` | `titleEntryState` 已先守 owned（与前轮 66.3 不同，现已修）；`petEntryState` 同顺序；按钮只给 owned 行，操作后重置分页并回焦 | 已守 |
| 10 | 名号谱开谱提示 | `TitlesView.vue:619-621,644-658` | 提示恒为「共 N 顶 · 首行是佩印 · 未得的照写来路」；`titleRows` 按 `worn` 再 `owned` 排序，新档 `titleId=null` 且无拥有时首行是首枚「未获得」 | **真缺陷 D3** |
| 11 | 双契总览 `dot` | `TitlesView.vue:822,835`；`NameBeastSwitch.vue:33` | `dot: !meter.complete`：未集齐即常亮，`aria-hidden` 且无 sr-only 说明；与全站「朱点 = 此刻有事」语义不同 | **边界 B3** |
| 12 | 名号 → 成就进度 / 下一顶 | `TitlesView.vue:636-642,695-702`；`core/titleProgress.ts:22-75`；`core/achievementProgress.ts` | 29 顶都有来源（实测 rows=29）；下一顶仅在未拥有中按进度排序；进度读同一 `achievementProgressRows` | 已守 |
| 13 | 藏珍页成就章「全谱已成」 | `CollectionView.vue:85,113,680-685`；`core/achievementProgress.ts:131-146` | `nearestAchievementRows` 只收 `target!==null`；4 个 custom 成就（`a_lifelow` / `a_lifespan` / `a_rich` / `a_lianqi_full`）无 target。完成 62/66（其余全达成）时 nearest=[]，页面报「全谱已成」并显示空态，而功名榜仍写 62/66 与未达成项 | **真缺陷 D2** |
| 14 | 藏珍「十六路」方向与计数 | `CollectionView.vue:164`；`ui/achievementHint.ts`；`ui/collectionDesk.ts` | 实测 66 枚成就归 16 个方向，与文案「这十六路」一致；方向标记表 16 项全覆盖 | 已守 |
| 15 | 藏珍新得 / 清账 / 九柜 | `CollectionView.vue:612-645,875-953,1060-1112`；`stores/quests.ts:240-277` | `isEntryNew` / `hasCollectionNew` 同用 `collectedAt > lastCollectionViewAt`；离开且开过收藏页才 `markCollectionSeen`（既有 W1）；九柜计数读同一九册装配 | 已守（既有边界复核） |
| 16 | 欢迎页 / 入山契 / 草稿 | `WelcomeView.vue:1-215`；`OpeningPact.vue`；`openingDesk.spec` / `openingConsentGate.spec` | 首屏数字读 `WORLDS` / `REALMS`；未勾选署印禁用 + 函数再挡；每次开契清勾选；导入失败 toast + `engine.resume`；转场 timer 已在 `onUnmounted` 清理 | 已守 |
| 17 | 建号页：道号 / 字数 / 灵根 / 重掷 / 缓存草稿 | `CreateView.vue:29-155,190-265`；`stores/game.ts:15-101`；`utils/nameLimit.ts` | 输入按码点 `clipName`；`validCreateProfile` 防坏草稿；`starting` 防重复点击；额度尽时按钮灰 +「额度已尽」；`begin` 先写档后转场 | 已守；`hint="最多八字"` 写死为既有 B10 复核 |
| 18 | 路由准入 | `router/guard.ts:25-38` | 有档时 welcome/create→home；无档未同意隐私只留 welcome；无档已同意只放行 create | 已守（`guard.spec` 6 条） |
| 19 | 底部导航 / 书脊 / 玄枢图选中态与 signals | `BottomNavigation.vue`；`DesktopSpine.vue`；`NavigationAtlas.vue`；`useNavigationSignals.ts`；`ui/atlas.ts` | 底栏 5 签 `data-dock-current` 与 `route.name` 同源，`aria-current` 交 RouterLink；新货/可破境三处同读一份；玄枢图当前册与搜索「在」标同源 | 已守（navigation/atlas/desktopSpine spec 复跑） |
| 20 | 底栏命名「背包 / 人物」 vs 册名「行囊 / 道躯」 | `BottomNavigation.vue:108-115`；`ui/navigation.ts` 关键词；design.md:489-495 | 底栏用口语名，册名与寻册关键词已登记（「背包」「人物」能搜到对应册） | 误报排除（有意设计） |
| 21 | 返回按钮读屏名与落点 | `FolioPageHeader.vue:29-35`；`router/goBack.ts:15-19`；`TitlesView.vue:7-8` 等 5 页 `back-to="character" back-label="人物"` | 标签明示「人物」，但 `goBack` 有 `history.state.back` 就 `history.back()`：从 `/celestial` 进 `/titles` 点「← 人物」回 `/celestial`。design.md:534「左侧返回只报父册」，落点不保证父册 | **真缺陷 D6** |
| 22 | `/legacy` 页面名称三处不一致 | `ui/navigation.ts:402`；`CharacterView.vue:662`；`LegacyView.vue:5`；`ui/atlas.ts` | 玄枢图 label「轮回录」、人物页入口「修仙录」、页题「三生录」；`atlasSearchResults("三生录")` 与 `("修仙录")` 均为空，只有「轮回录」命中 | **真缺陷 D4** |
| 23 | 道途数量文案 | `ui/navigation.ts:134-135`；`core/goal.ts:280`；`HomeView.vue:160`；`data/endgame.ts:27` | 玄枢图分册描述「七道择一与本世道途」、关键词「七道」，首页目标 hint「七道各有一得…」；`DAO_PATHS` 实测 8 条（`daoPathCoverage.spec:366` 断言 8） | **真缺陷 D7** |
| 24 | 界域志卷首读数闭合 | `RealmCodexView.vue:12-13,53-57,869-876`；`ui/realmCodexDesk.ts:131-156` | 实测 major 0/1/8/9/20 均满足 `已渡 + 脚下(1) + 尚余 = 21`，卷目与章首同读 `realmOverview` | 已守 |
| 25 | 众生来源数字：名号 29 / 灵兽 44 / 方向 16 / 成就 66 | `data/titles.ts`、`data/pets.ts`、`data/achievements.ts` | 实测 29 顶名号全有成就来源；44 只灵兽；66 枚成就（4 custom）；16 方向 | 已守 |
| 26 | 重置确认「已历世数」 | `SettingsView.vue:686-692,546-547` | `lifeText: lives > 0 ? 第 ${lives} 世 : 初世`，`lives = reincarnation.count`（已转世次数）；全站当前世号是 `count + 1`（LegacyView:1211 / codexMoment）。count=1 时重置框报「第 1 世」，而实际正在第 2 世；design.md:14777 示例也是「第 2 世」 | **边界 B2** |
| 27 | 既有 66.3（`titleEntryState` 不守 owned） | `ui/titlesDesk.ts:74-79` | 现实现第一行 `if (!row.owned) return locked`，先于 `worn`；`titlesDesk.spec` 已断言 `{owned:false,worn:true}` → 未获得 | 已修 / 已守（复核） |

## 一百四十八、真缺陷（D1–D7，基线实测）

### 148.1 D1 修行画像行止判词：一次行动即定论，破境一次被判「杀伐多于历练」

**位置。** `src/core/identityService.ts:113-118`、`src/components/character/IdentityDialog.vue:130,248-255`。

**界面。** 行迹三数章首 hint 写「只看累计事实，不把一次偶然写成性情」；判词两档：
`gamble` →「杀伐多于历练，此修士惯以险求胜。」、`steady` →「行止更偏循序渐进…」。

**真值。** 判定式：

```ts
const riskBias = kills + explores + breakthroughs > 0
  ? (kills >= explores * 2 ? "gamble" : "steady")
  : null;
```

门槛只是三项之和 > 0。破境一次后 `kills=0, explores=0, breakthroughs=1`，`0 >= 0*2` 为真，
直接判 `gamble`，判词写「杀伐多于历练」——而杀伐为 0、历练为 0。击杀一次
（`kills=1`）同样得到「惯以险求胜」。同屏三数明明摆着「杀伐 0 / 历练 0 / 破境 1」，
判词却把它们概括成杀伐多于历练。

**影响。** 新玩家第一次破境（开局几步内必然发生）就在画像里被写成「以险求胜」；
判词、叙事句子「偏好以险求胜」与三数读数直接打架，且 `IdentityDialog` 的 hint 承诺
「不把一次偶然写成性情」。

**复现。** P1（真 Pinia：`quests.inc("kills",1)` / `quests.inc("breakthroughs",1)`）。
**建议。** 要么把门槛提到能支撑「惯」的样本量（例如总行动 ≥ N 且杀伐占比高于阈值），
要么 `gamble` 只在 `kills > explores` 时成立、其余由独立分支说「样本尚浅」；同时让判词
按实际两个数生成（不要写死「杀伐多于历练」），并补「仅破境一次」「仅击杀一次」
「破境 10 次 0 击杀」几条判据。

### 148.2 D2 藏珍「全谱已成」把 4 枚无进度条成就漏判为已完成

**位置。** `src/views/CollectionView.vue:85,113,680-685`；`src/core/achievementProgress.ts:131-146`；
`src/data/achievements.ts:171,178,181,188`。

**界面。** 功名榜行动章章首 fact：`nearestAchievements.length > 0 ? "${N} 枚候追" : "全谱已成"`；
空态句「全谱已成，往后的路只看你怎么走。」；`achievementLeadDescription` 同判据。

**真值。** `nearestAchievementRows` 只保留 `!row.done && row.target !== null`；4 枚
`cond.type === "custom"` 成就（`a_lifelow` / `a_lifespan` / `a_rich` / `a_lianqi_full`）
在 `conditionProgress` 走默认分支 `target=null`。于是当 62 枚都有数值进度的达成、这 4 枚
未达成时：`doneCount=62/66`，`nearestAchievements=[]`，章节仍判「全谱已成」并显示空态。

**影响。** 玩家还差 4 枚功名（寿元 / 百万灵石 / 炼气圆满），首屏却说「全谱已成」，
而下方榜牌与章首计数仍写 62/66，「已全谱已成」与计数同屏打架。

**复现。** P3（纯函数 `achievementProgressRows` + `nearestAchievementRows`，断言 62/66
与 nearest 为空；源码断言视图判据）。

**建议。** 「是否全谱已成」只读 `doneCount === ACHIEVEMENTS.length`（或
`achievementCounts`），不要借 nearest 是否为空判断；空态文案同时区分「全成」与
「无可量化目标的未成」；补一条「仅剩 custom 未成」判据。

### 148.3 D3 名号谱开谱提示恒写「首行是佩印」，新档首行并非佩印

**位置。** `src/views/TitlesView.vue:619-620`（提示）、`:644-658`（排序）。

**界面。** 账行提示「共 N 顶 · 首行是佩印 · 未得的照写来路」；排序
`Number(b.worn) - Number(a.worn) || Number(b.owned) - Number(a.owned)`。

**真值。** 新档 `player.titleId=null` 且 `quests.titlesOwned=[]`，所有行 `worn=false`，
首行是原表第一顶（`ti_churu` / 初入仙途），行态 `locked · 未获得`。实测排序后
`rows[0].worn === false`、`state.state === "locked"`，提示却仍说「首行是佩印」。

**影响。** 玩家开谱前读到的读法说明与实际排序不符；有佩印时准确，无佩印时误导。

**复现。** P4（纯函数 `titleProgressRows` + `titleEntryState` + 与视图相同排序，
断言首行 locked 且视图含那句固定文案）。

**建议。** 按 `wornTitle` 是否存在切换文案（如「未佩时已得在前，未得照写来路」），
或写成「佩印置顶 · 已得次之 · 未得照写来路」；补有/无佩印两态判据。

### 148.4 D4 `/legacy` 一页三名：玄枢图「轮回录」、人物页「修仙录」、页题「三生录」，寻册搜不到

**位置。** `src/ui/navigation.ts:401-408`（`label: "轮回录"`、`keywords` 无 三生录/修仙录）；
`src/views/CharacterView.vue:662`（入口标题「修仙录」）；`src/views/LegacyView.vue:5`（`title="三生录"`）。

**实测。** 玄枢图、书脊、翻页播报读 `navigation.ts` 的「轮回录」；人物页入口读
「修仙录」；点进去页头是「三生录」。`atlasSearchResults("轮回录")` → `["legacy"]`，
`atlasSearchResults("三生录")` / `("修仙录")` 均为 `[]`。

**影响。** 玩家在人物页看到「修仙录」，去玄枢图/书脊搜「修仙录」搜不到；进去后页头
改名「三生录」；设计文档 1344 行记的是「轮回录收成一册『三生录』」，说明页题是改名后
的正式名，导航与人物页入口是改名前的旧称（见提交 `7934f781`）。这是三处展示名不同源。

**复现。** P5（`atlasSearchResults` 纯函数 + 三处源码/数据断言）。

**建议。** 以页题「三生录」为唯一册名，改 `navigation.ts` 的 `label`/`keywords`
与 `CharacterView` 入口标题，并把「修仙录 / 轮回录」保留为寻册旧称；同步
`docs/design.md` 里仍写「修仙录 / 轮回录」的位置与相关断言。

### 148.5 D5 同名「流派」两处不同源：人物页含丹药/天时，画像只算永久源

**位置。** `src/views/CharacterView.vue:998`（`detectBuild(stats.value.mods)`，stats = `player.finalStats`）；
`src/core/identityService.ts:107-108`（`detectBuild(player.permanentMods)`）。

**承诺。** 两处都向玩家显示同一个词「流派」：人物页卷首 meta「道途（流派）」
与卷末「流派」入口副行 `build.displayName`；画像卷一「此身所历 · 流派」根因与叙事
「以 X 立身」。`identityService` 注释说明画像用 `permanentMods` 是有意的（避免被
瞬态顶起回落），但界面没有一句说明两处口径不同。

**实测（P6）。** 真 Pinia 给 `cultivation.addBuff("buff_pofu", now)`（破釜沉舟：
`lowHpDamage+0.3, lowHpReduction+0.15`，正好是背水流两条核心）：

```text
CharacterView  detectBuild(finalStats.mods)     → 背水流 · 0.55（成路）
IdentityDialog detectBuild(permanentMods)       → null（流派「未定」，叙事无「立身」句）
```

**影响。** 同一屏可达的两处（人物页 → 修行画像）对同一角色给出「背水流」与「未定」。
这是瞬态 buff/天时/在身之卦能达成的正常状态，不是坏档。

**复现。** P6（真 Pinia + `detectBuild`）。
**建议。** 产品裁决：要么画像的根因/叙事也标「当前流派」并读 `finalStats`（保留一段
单独的「长期流派」另说），要么统一读 `permanentMods` 并在人物页/画像明确该口径只算
永久源（不必让两处同名却不同义）；补一条「带 buff 时两处流派读数同源或明确标注」判据。

### 148.6 D6 返回按钮标签写「← 人物」，有历史时却退回任意来路

**位置。** `src/components/common/FolioPageHeader.vue:29-35`；`src/router/goBack.ts:15-19`；
5 个页面 `back-to="character"` + `back-label="人物"`（TitlesView:7-8、RealmCodexView:6-7、
CollectionView:11-12、LegacyView:7-8、BuildView:7-8）；`design.md:534`「左侧返回只报父册」。

**实测（P7）。** 从 `/celestial` 导航到 `/titles` 后点击左上角「← 人物」：
`goBack` 看到 `history.state.back` 非空，执行 `router.back()`，落回 `/celestial`；
按钮标签和读屏名都是「返回人物」。新标签直开 `/titles` 时 `back` 为空才 `push({name:"character"})`。

**影响。** 返回按钮的可见文字与 `aria-label` 声明目的地为「人物」，实际落点取决于
来路，且不保证是「人物」；冷启动与站内跳转两条路径语义不一致。

**复现。** P7（纯函数 `goBack` + stub `window.history.state={back:"/celestial"}`，
断言 `back()` 被调用、`push` 未被调用；源码断言 5 页 `back-label="人物"`）。

**建议。** 二选一并统一：若按 design 所述返回父册，始终 `push({name: backTo})`（或让
`goBack` 忽略 `history.back`）；若保留历史返回，把标签改成不承诺目的地的「返回」并
去掉 `back-label="人物"`。补「有来路 / 冷启动」×「标签与落点」判据。

### 148.7 D7 道途数文案写死「七道」，数据是 8 条

**位置。** `src/ui/navigation.ts:130-136`（`CELESTIAL_CHAPTERS` 的 `dao`：
`description: "七道择一与本世道途"`、`keywords` 含「七道」）；`src/core/goal.ts:280`
（未立道途时的 hint「七道各有一得,也各有代价…」，经 `HomeView.vue:160` 渲染）；
`src/data/endgame.ts:27` 的 `DAO_PATHS` 实测 8 条；`src/core/daoPathCoverage.spec.ts:366`
断言 `DAO_PATHS.length === 8`；`docs/design.md:883` 写「八条道途」、`CelestialView.vue:209`
写「八条道途各有一得、各有一失」。

**实测（P8）。** `DAO_PATHS.length === 8`（剑、镇岳、长生、天机、杀伐、连珠、借势、血河）；
玄枢图分册说明与首页目标 hint 仍写「七道」。`CelestialView.vue:120` 仅注释写七道（不出屏）。

**影响。** 玩家在玄枢图「道途」分册说明和首页目标卡读到「七道」，点进天界道途变成
「八条道途」、实际 8 个选项。

**复现。** P8（数据 + 导航描述 + 源码断言）。
**建议。** 用 `DAO_PATHS.length` 派生或改为「诸道择一」，并把关键词「七道」保留为寻册
旧称但不再写进描述；同步 `goal.ts:280` 文案（或改成「诸道」）。补一条数据↔文案同源判据。

## 一百四十九、新登记边界与观察（B1–B3）

### 149.1 B1 修行画像机缘（≤3）/悟道分支（≤2）静默截断

`identityService.ts:89-95` 对 `fortuneChoices` 取 `take` 后 `.slice(0,3)`；
`:100-104` 对 `gongfaBranch` 取 `.slice(0,2)`。玩家可取多条机缘、满级多部功法各择一分支。
界面「机缘落印」副题只写「取过的路，留下印记」，悟道行只印前两条；超出部分无任何
「另有 N 条」提示，也无处查看全量。属展示层静默截断（不影响结算：`fortuneChoices`
全量仍在存档里）。建议副题带总数或补「查看更多」，或明确说明画像只记前几条。

### 149.2 B2 重置确认「已历世数」比当前世号少 1

`SettingsView.vue:686-692`：`const lives = player.reincarnation.count;
lifeText: lives > 0 ? \`第 ${lives} 世\` : "初世"`。`reincarnation.count` 是**已完成转世次数**，
全站当前世号统一是 `count + 1`（`LegacyView.vue:1211`、`codexMoment.ts:48`、
`ReincarnationDialog.vue:846`）。因此 count=1 时重置框写「第 1 世」，而同一玩家在
LegacyView / 道历里是「第 2 世」；`design.md:14777` 的示例也是「已历世数 第 2 世」。
`core/resetDisclosure.spec` 只核字段接线与标签存在，不核 ±1。属文案差一（损失清单
仍真实，不涉及数值结算），建议改为 `第 ${lives + 1} 世` 或标签与文案统一为「已转世 N 次」。

### 149.3 B3 名号/灵兽双契总览的 `dot` 是「未集齐」而非「有事待办」

`TitlesView.vue:822,835`：`dot: !titleMeter.complete` / `dot: !petMeter.complete`。
全站其余朱点都是「此刻有当下之事」：`InventoryView:817` 可炼丹、`CelestialView:744`
今日天道未做、`RealmCodexView:745` 卦在身、`CollectionView:949` 有新得。名号/灵兽这里
把「收集未圆满」画成永久亮着的点，且 `NameBeastSwitch.vue:33` 上 `aria-hidden="true"`
无 sr-only（无 `有新得`/`待佩` 说明）。属低危展示语义边界，建议干脆移除，或改为真正
的待办信号（如「有未佩名号」「可结契」）并带读屏文案。

## 一百五十、误报排除 / 已守复核

1. **底栏「背包 / 人物」与册名「行囊 / 道躯」不同名**：`ui/navigation.ts` 的关键词
   已登记「背包」「人物」，`ui/atlas.spec` 断言 `atlasSearchResults("背包")==["inventory"]`、
   `("人物")==["character"]`；design.md:489-495 明确底栏用口语五签。不是缺陷。
2. **`titleEntryState` 不守 owned（前轮边界 66.3）**：本轮复核 `ui/titlesDesk.ts:74-79`
   已先 `if (!row.owned) return locked`，再判 worn；已修，不再登记。
3. **RealmCodex 卷首数字对不上总和**：`passed + 1 + remaining = total`，footnote 设计
   把脚下这一境单列（`ui/realmCodexDesk.ts:141-148`）；实测 major 0/1/8/9/20 全部闭合。
4. **结构数字**：名号 29、灵兽 44、成就 66、方向 16（`这十六路`）、名号来源 29/29 均与
   数据一致。
5. **建号页「最多八字」与 `nameFact`**：属既有 B10（`nameLimit.spec` 已守码点裁切与
   `PLAYER_NAME_MAX` 同源；提示字面量 8 与 `NAME_MAX` 仍双账，按既有登记不复报）。
6. **入山契勾选门 / 再想想清勾选**：`OpeningPact.vue` `:disabled="!agreed"` 与
   `confirmPact` 二次拦截，`watch(open)` 重置；`openingConsentGate.spec` 通过。
7. **建号页重复点击 / 重掷额度**：`starting` 先置真且按钮禁用；`rerollExhausted` 禁用并
   显示「额度已尽」；`spendCreateReroll` 返回 false 时 `reroll` 直接 return。
8. **坏 `createProfile` 草稿**：`stores/game.ts:15-35` 的 `validCreateProfile` 校验 roots
   元素 / gradeName / growthMult，坏形状置 null 后由 `CreateView` 重掷（前轮 D3 已修）。
9. **欢迎页导入 / 转场**：失败有 `reader.onerror` toast + `engine.resume()`；成功走
   `finishSaveImport`；转场 timer 在 `onUnmounted` 清理（既有 W1 已收）。
10. **底栏/书脊/玄枢图 signals**：`useNavigationSignals` 同读 `inventory.newItemCount` 与
    `breakthroughInfo().ready`；玄枢图卷签/册目/搜索结果共用 `atlasEntryCueOf`。
11. **`useRouteTab` 离场保护**：`ownRouteName` 阻止旧页回写新页 query；`navigation.spec`
    与 `routeTabStateFuzz.spec` 覆盖。

## 一百五十一、可执行最小复现

以下临时探针在基线 HEAD `293fc931` 上实跑全绿（4 个临时 spec / 13 tests，跑完已删）。

### P1（D1）：真 Pinia · 一次行动决定 riskBias

```ts
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { useQuestsStore } from "@/stores/quests";
import { buildIdentity } from "@/core/identityService";
import { readSource } from "@/test/readSource";

describe("P1 riskBias 一次行动即定论", () => {
  beforeEach(resetPinia);
  it("仅击杀一次 → gamble「惯以险求胜」", () => {
    useQuestsStore().inc("kills", 1);
    const id = buildIdentity();
    expect(id.traits.riskBias).toBe("gamble");
    expect(id.narrative).toContain("偏好以险求胜");
    expect(readSource("src/components/character/IdentityDialog.vue")).toContain(
      "不把一次偶然写成性情",
    );
  });
  it("仅破境一次 → 仍 gamble，判词说「杀伐多于历练」", () => {
    resetPinia();
    useQuestsStore().inc("breakthroughs", 1);
    const id = buildIdentity();
    expect(id.traits.counters).toEqual({ kills: 0, explores: 0, breakthroughs: 1 });
    expect(id.traits.riskBias).toBe("gamble");
    expect(id.narrative).toContain("偏好以险求胜");
    expect(readSource("src/components/character/IdentityDialog.vue")).toContain(
      "杀伐多于历练，此修士惯以险求胜。",
    );
  });
});
```

### P2（B1）：真 Pinia · 第 4 个机缘被静默丢弃

```ts
const ids = FORTUNE_EVENTS.slice(0, 4).map((e) => e.id);
usePlayerStore().setFortuneChoices(
  Object.fromEntries(ids.map((id) => [id, "take" as const])) as never,
);
const id = buildIdentity();
expect(id.roots.fortunes).toHaveLength(3);
expect(id.roots.fortunes.map((f) => f.id)).toEqual(ids.slice(0, 3));
const dialog = readSource("src/components/character/IdentityDialog.vue");
expect(dialog).toContain("取过的路，留下印记");
expect(dialog).not.toContain("最多");
```

### P3（D2）：纯函数 · 62/66 仍报「全谱已成」

```ts
import { ACHIEVEMENTS } from "@/data/achievements";
import {
  achievementProgressRows,
  nearestAchievementRows,
} from "@/core/achievementProgress";

const customIds = ACHIEVEMENTS.filter((a) => a.cond.type === "custom").map((a) => a.id);
expect(customIds).toHaveLength(4);
const doneIds = ACHIEVEMENTS.filter((a) => a.cond.type !== "custom").map((a) => a.id);
const rows = achievementProgressRows(ACHIEVEMENTS, {
  achieved: doneIds,
  counters: {},
  major: 0,
  maxQualityRank: 0,
});
expect(rows.filter((r) => r.done).length).toBe(62);
expect(ACHIEVEMENTS.length).toBe(66);
expect(nearestAchievementRows(rows, 3)).toHaveLength(0);
const view = readSource("src/views/CollectionView.vue");
expect(view).toContain(
  "nearestAchievements.length > 0 ? `${nearestAchievements.length} 枚候追` : '全谱已成'",
);
expect(view).toContain("全谱已成，往后的路只看你怎么走。");
```

### P4（D3）：纯函数 · 无佩印时首行不是佩印

```ts
import { titleProgressRows } from "@/core/titleProgress";
import { titleEntryState } from "@/ui/titlesDesk";
import { TITLES } from "@/data/titles";

const player = usePlayerStore();
const quests = useQuestsStore();
expect(player.titleId).toBeNull();
const rows = titleProgressRows(TITLES, ACHIEVEMENTS, {
  achieved: [], counters: {}, major: 0, maxQualityRank: 0,
}).map((row) => {
  const owned = quests.titlesOwned.includes(row.def.id);
  const worn = player.titleId === row.def.id;
  return { ...row, owned, worn, state: titleEntryState({ owned, worn }) };
}).sort((a, b) => Number(b.worn) - Number(a.worn) || Number(b.owned) - Number(a.owned));
expect(rows[0]!.worn).toBe(false);
expect(rows[0]!.state.state).toBe("locked");
expect(readSource("src/views/TitlesView.vue")).toContain(
  "`共 ${titleRows.value.length} 顶 · 首行是佩印 · 未得的照写来路`",
);
```

### P5（D4）：纯函数 · 一页三名搜不到

```ts
import { atlasSearchResults } from "@/ui/atlas";
import { NAVIGATION_ENTRIES } from "@/ui/navigation";

expect(NAVIGATION_ENTRIES.find((e) => e.name === "legacy")?.label).toBe("轮回录");
expect(atlasSearchResults("轮回录").map((r) => r.entry.name)).toEqual(["legacy"]);
expect(atlasSearchResults("三生录")).toEqual([]);
expect(atlasSearchResults("修仙录")).toEqual([]);
expect(readSource("src/views/LegacyView.vue")).toContain('title="三生录"');
expect(readSource("src/views/CharacterView.vue")).toContain('title="修仙录"');
```

### P6（D5）：真 Pinia · buff 让两处「流派」分叉

```ts
const player = usePlayerStore();
const cul = useCultivationStore();
expect(detectBuild(player.finalStats.mods)).toBeNull();
expect(buildIdentity().roots.build).toBeNull();
cul.addBuff("buff_pofu", Date.now());
expect(detectBuild(player.finalStats.mods)?.style.id).toBe("beishui");
expect(buildIdentity().roots.build).toBeNull();
```

### P7（D6）：纯函数 · 标签「人物」却回历史来路

```ts
vi.stubGlobal("window", { history: { state: { back: "/celestial" } } });
const router = { back: vi.fn(), push: vi.fn() };
goBack(router as unknown as Router, { name: "character" });
expect(router.back).toHaveBeenCalledTimes(1);
expect(router.push).not.toHaveBeenCalled();
expect(readSource("src/views/TitlesView.vue")).toContain('back-to="character"');
expect(readSource("src/views/TitlesView.vue")).toContain('back-label="人物"');
```

### P8（D7）：数据 ↔ 文案 · 八条道途写成七道

```ts
import { DAO_PATHS } from "@/data/endgame";
import { CELESTIAL_CHAPTERS } from "@/ui/navigation";

expect(DAO_PATHS.length).toBe(8);
expect(CELESTIAL_CHAPTERS.find((c) => c.id === "dao")!.description).toBe("七道择一与本世道途");
expect(readSource("src/core/goal.ts")).toContain("七道各有一得,也各有代价");
```

## 一百五十二、运行结果与范围证据

**基线。** `git rev-parse HEAD` → `293fc93133e1d6547a801e32288a42749373ab87`
（`fix(layout-check): 法宝欠料账/画像灵兽/行年续开三处夹具与量法收口`）。审计开始时工作区干净。

**临时探针（已删）。** 4 个临时 spec（`src/audit17*.probe.spec.ts`）合计 13 tests 全绿
（含 `audit17b` 的错误复现替身 P5/P6/P7 与 `audit17d` 的界域志闭合），覆盖 D1–D7 与 B1；
首版 P1 曾误期「仅破境一次 → steady」，实测是 `gamble`（0 >= 0），已按实测修正并写入
D1；删除后 `git status --short` 无未跟踪残留。

**相关 spec（全绿）。** 33 files / 259 tests passed（Duration 0.78s）：

```text
core: identityService / identityRiskHint / identity / achievementProgress / achievementHint /
      titleProgress / collectionProgress / engineUnlocks / nameLimit / uiSmokeBackNav /
      resetDisclosure
router: goBack / guard
ui: characterDesk / characterDossier / titlesDesk / collectionDesk / navigation / atlas /
    desktopSpine / folioMasthead / achievementSeal / onboardingFlowGate / openingDesk /
    openingStepCount / openingConsentGate / folioOpening / openingGift / realmCodexDesk /
    legacyDesk / companionTime / identityScene / lifeChronicle
```

**类型检查。**

```text
命令  vp run type-check → vue-tsc -b → 退出码 0，无输出（通过；指示探针删除后复跑）
```

**未做。** 按只读纪律未起 dev server / 真浏览器 `layout-check` / `ui-smoke` / 全量
`vp run verify`；D1–D7 的 DOM 呈现与布局影响仅由源码 / 纯函数 / 真 Pinia 证实，真浏览器
与全量门禁交 Lead 修复后复核。**未提交 git。**

## 一百五十三、判据建议与遗留

1. **D1**：给 `riskBias` 加最小样本约束、修正 `kills >= explores * 2` 在 `explores=0`
   时的退化，并让判词按真实比值生成；补「仅破境一次 / 仅击杀一次 / 破境多次 0 击杀」判据。
2. **D2**：「全谱已成」改读 `doneCount === ACHIEVEMENTS.length`（或 `achievementCounts`），
   不要用 nearest 空判；区分「无可量化目标」与「全成」；补「只剩 custom 未成」判据。
3. **D3**：`titleBookHint` 按是否有 worn 切换文案或改为中性读法；补两态断言。
4. **D4**：以「三生录」为唯一册名改 `navigation.ts` 与 `CharacterView` 入口，旧称进
   keywords；更新引用旧名的文档与 spec。
5. **D5**：产品裁决「流派」口径——统一读源或在两处明示「永久 / 当前」；补带 buff 的
   同源判据。
6. **D6**：二选一——返回恒回父册（按 design 534），或标签改为不承诺目的地的「返回」；
   补有来路/冷启动 × 标签与落点判据。
7. **D7**：道途数从 `DAO_PATHS.length` 派生或改「诸道」；同步关键词与 `goal.ts` 文案。
8. **B1–B3**：B1 画像副题带总数或明说截断；B2 重置框世号改 `count + 1` 或「已转世 N 次」；
   B3 双契总览 dot 移除或改真正待办并补读屏。
9. **遗留**：本轮 7 条真缺陷已先报 Lead（见消息），均未改产品；D1–D7 建议按
   「D7 道途数 → D4 册名 → D2 全谱已成 → D1 判词 → D6 返回 → D3 提示 → D5 流派口径」
   收口，真浏览器巡游与全量 `vp run verify` 交 Lead 修复后复核。**未提交 git。**

## 一百五十四、结论摘要（第十八轮 · 洞府营造 / 灵脉 / 炼丹炉 / 技艺）

本轮只读审计：未改产品源码，未提交 git；唯一仓库改动是本文件。所有 `file:line` 按基线
HEAD `7cacb255`（`fix(identity/titles): 第十七轮 B1/B3：画像截断披露与双契朱点`）。

| 判定 | 数量 | 条目 |
| --- | ---: | --- |
| 真缺陷（新发现，已先报 Lead，未改产品） | 3 | D1 灵草坊被开炉列表/配方详情遮住；D2 配方详情行是快照，补完草后按钮仍禁用；D3 炸炉保料预览与实算差 1 株（浮点结合顺序） |
| 新登记边界 / 待裁决 | 2 | B1 `craftPillBatch(id, count<=1)` 仍开一炉（既有 B26 复核）；B2 无主脉时 `veinCap` 按副脉 30 回报，首投后即变主脉 70 |
| 误报排除 / 已守复核 | 12 类 | 营造造价/效果/上限/差额、连升预演与实扣、离线档位与 9 折注、灵脉容量/主副上限/改立主脉/重置、配方门槛与藏经阁补账、成功率/双成率、批量丹药等价、技艺进度与宿慧折算、图鉴/任务/成就回执、连投回执 |

本轮三条真缺陷集中在**开炉弹窗这一扇窗内部的状态与层级**，不是数值算出第二本账。

```text
D1 灵草坊在 DOM 里排在开炉弹窗之前（同 z-50）；配方详情还带 top(z-60)
   → 从详情点「灵草坊可补 ›」打开的灵草坊被压在下面，看不见却占着 Esc 栈顶层
D2 detailRow 存的是点开当刻的行对象，recipeRows 重算后新对象不回流
   → 买了草回来，详情里的 shortHerb/shortText/按钮 disabled 全是旧的
D3 useBrewing 先算比值再乘草数，engineCraft 先乘草数再乘比值，floor 前差 1 ulp
   → 炉前「炸炉返草 ~32 株」而炸炉回执「保得 ×31」
```

## 一百五十五、口径与覆盖

```text
任务        第十八轮 UI 同源审计：洞府营造 / 灵脉 / 炼丹炉 / 技艺
营造        DongfuView.vue、BuildingLedgerRow.vue、DongfuAtlas.vue
            core/buildingService.ts、core/engineFacilities.ts、stores/dongfu.ts
            data/buildings.ts、ui/dongfuDesk.ts、ui/offlineYieldNote.ts
灵脉        components/dongfu/VeinInvestCard.vue、core/veinService.ts、core/engineVeins.ts
            data/veins.ts、ui/veinText.ts、packages/engine/src/points.ts
炼丹        BrewingDialog.vue、InventoryView.vue、composables/useBrewing.ts
            core/{pillService,craftability,engineCraft,pillCraftNumbers,pillRecipeLedger,loreService,dongfu? no}.ts
            data/{pills,crafting,herbs}.ts、ui/itemText.ts、ui/codex.ts、core/shortfallDisclosure.spec
技艺/翻方   core/loreService.ts、core/recipeGate.ts、stores/lore.ts、ui/skillInsightDesk.ts
            LegacyView.vue、EquipmentDetailDialog.vue、data/crafting.ts
早期玩法    data/earlyGame.ts、core/earlyGameService.ts、ui/earlyGameText.ts
联动        core/progress.ts（acquirePill/collect/track）、stores/quests.ts、data/{achievements,quests}.ts
```

## 一百五十六、审计表

| # | 范围 / 动作 | 源码位置 | 承诺 / 实测对照 | 判定与结论 |
| ---: | --- | --- | --- | --- |
| 1 | 建筑升级造价 / 玄铁首级豁免 | `buildingService.ts:96-137`；`engineFacilities.ts:124-133`；`BuildingLedgerRow.vue:76-90` | 费用同取 `buildingUpgradeInfoOf` 的 costs；0→1 不掏玄铁、1 级起 ore = costOre×(lv+1)；按钮与「眼前一锤」同读 | 已守 |
| 2 | 按钮禁用与差额 | `buildingService.ts:104-128`；`BuildingLedgerRow.vue:79-100`；`DongfuView.vue:455-461` | 灵石/玄铁双缺并列「尚差 X 石 · Y 铁」；洞府辖限另给 `needMansionLevel` 脚注；realm/top/mansion 分档由 `blockedBy` 判定，不按文案认 | 已守（`buildingService.spec` / `shortfallDisclosure.spec`） |
| 3 | 建筑等级上限与洞府闸门 | `engineFacilities.ts:47-57,74-100`；`stores/dongfu.ts:76-80` | cap = min(品类上限, (mansion+1)×5)；洞府自身不受闸门；`allDongfuMaxed` 与卡面同一个 cap；卡面读数同源 | 已守 |
| 4 | 升级效果「现 / 将」配对 | `buildingService.ts:54-77`；`BuildingLedgerRow.vue:238-252` | 「现」取 `rows[0].current`、「将」取 `rows[0].next`，同一项前后；跨 6 座逐级扫无错位（`buildingPairing.spec`） | 已守 |
| 5 | 连升 ×5 预演与实扣 | `buildingService.ts:200-280`；`BuildingLedgerRow.vue:244-252` | 预演逐级递减模拟余额；实扣逐级复用同一判定；随机/余额边界 `dongfuBuildFuzz.spec` 全绿；技能本人再跑 `array 4→` 预演=实扣 | 已守 |
| 6 | 连升按级计 `buildingUpgrades` | `buildingService.ts:184,223`；`data/achievements.ts:151-154`；`data/quests.ts:63` | 单升 +1、连升 +levelsGained；与「累计升级建筑 N 次」口径一致，不拖慢成就 | 已守 |
| 7 | 每时藏收与离线 9 折注 | `engineFacilities.ts:155-180`；`ui/offlineYieldNote.ts:44-62`；`DongfuView.vue:83-108,171-178` | 每时藏收 = `buildingRates` 实时全额；注写「此数为实时全额；离线按 9 折」且指向「离线存续」；离线存续区同读 `OFFLINE_EFFICIENCY` | 已守（先登记 B4 镇压免折口径不在本页） |
| 8 | 洞府离线档位 | `ui/dongfuDesk.ts:76-92`；`DongfuView.vue:152-170,377-386` | 当前档由 `offlineCapHours` 反推，超表尾仍唯一现档；下一档取 future 首项；读屏 `aria-current` 与 sr-only 齐 | 已守（`dongfuDesk.spec`） |
| 9 | 合府加成 | `stores/dongfu.ts:54-57`；`DongfuView.vue:78-82,388` | 读 `buildingMods`（子账合并）→ `modsText`；`modsText` 已过滤 0 值；子账非 finalStats 已于前轮登记，不重复列缺陷 | 已守 / 误报排除 |
| 10 | 灵脉 x/y、费用、短差 | `VeinInvestCard.vue:17-88,140-217`；`veinService.ts:35-48`；`engineVeins.ts:39-80` | x/y 同读 `dongfu.veinPoints` 与 `veinCap`（引擎 `capOf`）；费用 `veinPointCostAt(playerTier())`；短差用 `toNum` 比较；总容量已满优先于尚差石 | 已守 |
| 11 | 灵脉首投成主 / 改立主脉 / 超额保留 | `engineVeins.ts:39-90`；`VeinInvestCard.vue:72-88,200-222`；`packages/engine/src/points.ts` | 首投成功才认主；换主仅改 `main`、点数不动；原主超 30 点明示「超额保留」且不可再投；连投逐点复用 `investVeinIn` 账同源 | 已守 |
| 12 | 灵脉重置（转世） | `stores/dongfu.ts:195-202`；`stores/player.ts:946`；`core/samsaraAudit.ts:211-216` | `resetForRebirth` 清空七作与 `veinPoints/veinMain`，与轮回预告「灵脉重置」一致；宿慧/认知保留 | 已守 |
| 13 | 灵脉效果行与参悟折扣 | `ui/veinText.ts:17-30`；`data/veins.ts:48-50`；`core/gongfaService.ts:161` | 效果行现算 `perPoint×points`；寒冥走 `insightDiscountOf` 封顶，卡片「当前加成」与功法成本同入口 | 已守 |
| 14 | 配方门槛（已知 / 翻方） | `core/recipeGate.ts:54-57`；`loreService.ts:333-354,454-500`；`craftability.ts:171-172` | 翻方看 `minRealm` + 阶位上限，不看炉子；旧档补账按旧口径炉子等级，属于一次性迁移（`recipeGate.spec` 已守） | 已守 |
| 15 | 藏经阁读书顺序与 ETA | `loreService.ts:287-324,364-423`；`useBrewing.ts:113-122`；`BuildingLedgerRow.vue:261-270` | `studyEta` 与 `studyStepOnce` 同一「先补最生、再求索新方」序；`nextInSec` 已扣 `studyFrac`；修到通晓与翻新方都按同一 rate；`studyTick` 大步循环不溢出 | 已守 |
| 16 | 藏经阁「丹方皆已了然」 | `BuildingLedgerRow.vue:265`；`loreService.ts:318-322` | `studyEta` 在 `found` 为空时返回 `nextInSec=0`，卡片据此说「丹方皆已了然」；`studyTick` 同判据清 `studyFrac` | 已守 |
| 17 | 开炉成功率 / 越阶 / 弱点 | `craftability.ts:97-191`；`engineCraft.ts:58-64`；`BrewingDialog.vue:359-409` | 详情百分比读 `able.successRate`；越阶、短板来自同一 `Craftability`；`runCraft` 同函数取 rate 再夹 [0,1] | 已守 |
| 18 | 双成率预览与掷骰 | `engineCraft.ts:33-46,94-95`；`useBrewing.ts:137-138`；`BrewingDialog.vue:378-382` | 预览读 `alchemyBonusCapped`；引擎同用 `alchemyBonus` + `bonusCap` 夹 0.8；安神/炉子/词条经 `finalStats` 同路 | 已守（`pillBatch.spec` 7 条） |
| 19 | 浴火丹心 / 合体守拙保底 | `engineCraft.ts:60-73`；`useBrewing.ts:139-160`；`BrewingDialog.vue:392-396,428` | 预览余量 = `craftGuaranteeCrafts - heritageUses.danxin`；引擎 `consumeHeritageUse("danxin", guaranteed)` 同值；首败全保同步显示 | 已守 |
| 20 | 炸炉保料预览 vs 实算 | `useBrewing.ts:148-160`；`engineCraft.ts:82-90`；`pillService.ts:301-310` | 预览 `Math.floor(herb × (salvageRatio × (1+mod)))`，引擎 `Math.floor(herb × salvageRatio × (1+mod))`；浮点结合顺序不同，`p_xingchi` 46 草 × skill 78.26 × mod 0.6 → 预览 32、实算 31 | **真缺陷 D3** |
| 21 | 炼后技长与配方掌握 | `pillService.ts:230-244,292-298`；`stores/lore.ts:140-167` | 成功 10 / 失败 6 ×(1+rank×0.35)×(1+craftExpGain)；炸炉 `addRecipeMastery(+0.02)`；成功不加掌握（文案已如实） | 已守 |
| 22 | 批量炼丹等价与回执 | `pillService.ts:332-370`；`pillBatch.spec`；`alchemyBatchFuzz.spec` | 逐炉 `craftPill(id, true)`，累计 rounds/made/failed/salvaged；料尽而止；回执成/败炉数与枚数分列；`count<=1` 走单次 = 既有 B26 | 已守 / 边界 B1 |
| 23 | 材料双缺与灵草坊入口 | `useBrewing.ts:161-176`；`BrewingDialog.vue:397-405` | `shortText` 并列「缺某品，持 a/b」与「灵石尚差 N 石」；缺草时给「灵草坊可补 ›」 | 已守（但入口被遮挡，见 D1） |
| 24 | 丹方详情行刷新 | `BrewingDialog.vue:156-164,315-430,487,574-576`；`useBrewing.ts:130-203` | `detailRow = ref(BrewRecipeRow)` 存点开当刻对象；`recipeRows` 重算产生新对象不回流；买草后 `shortHerb` 仍 true、按钮仍禁用 | **真缺陷 D2** |
| 25 | 灵草坊层级 | `InventoryView.vue:672-679`；`HerbShopDialog.vue:3`；`BrewingDialog.vue:3,315,402`；`BaseModal.vue:7` | B(列表) 与 C(详情 `top`) 均打开时点「灵草坊可补」，灵草坊 DOM 在开炉弹窗之前、同 z-50，被详情 z-60 盖住；Esc 栈顶层却是灵草坊 | **真缺陷 D1** |
| 26 | 丹方册分章与已得/缺张 | `pillRecipeLedger.ts:98-158`；`useBrewing.ts:222-250`；`BrewingDialog.vue:74-235` | 分组按 `minRealm`；已知判据 `mastery>0` 与 `knownRecipes` 同；`missing = total-known`；从低到高缺张只报数不泄名 | 已守 |
| 27 | 技艺等级 / 境地 / 进度 | `data/crafting.ts:78-136`；`useBrewing.ts:256-268`；`BrewingDialog.vue:286-296`；`LegacyView.vue:401-421` | 同读 `skillLevelFromExp` → `skillStageName/Progress/NextStageName`；生疏至大成、到大成返 null；进度条 `formatPercent(...,0)` 与「本境 N%」同值 | 已守 |
| 28 | 技艺×宿慧折算 | `ui/skillInsightDesk.ts:92-119`；`ui/loreInsightByKind.ts:84-110`；`samsaraService.ts:77-86` | 两者均 `Σ skillLevelFromExp / INSIGHT_SKILL_DIV`；`loreInsight` 对五项之和 floor，`skillInsightDesk` 单项 floor（单列卡只报此项）；`SKILL_IDS` 同遍历，坏值按 0 | 已守（边界：单项 floor 与五项 floor 可差 1，见 误报排除） |
| 29 | 灵材认知与配方认知提示 | `loreService.ts:115-197`；`useBrewing.ts:163-176`；`InventoryView.vue:1208-1224` | 识材/药性/通晓三档与 `LORE_MAX=3` 一致；`pillMasteryText` 如实写「藏经阁钻研、炸炉长记性」，不写成功长掌握 | 已守 |
| 30 | 资源账 / 任务 / 成就 / 图鉴联动 | `progress.ts:99-105,399-416`；`pillService.ts:154-157,314-315`；`loreService.ts:260-264`；`ui/codex.ts:503-530,595-625` | 炼成走 `acquirePill`（入包+图鉴）、`track("pillsCrafted", produced)`、`track("pillsFailed")`；失败不计 pillsCrafted；服丹 `pillsUsed`+`collect`；图鉴品阶与 `recipeMastery` 直读 | 已守 |
| 31 | 灵草坊购草 | `useHerbShop.ts:22-64`；`herbMarketService.ts:38-52`；`HerbShopDialog.vue` | 单价×株数同 `mulN(gn(price), herbs)`；短差 `price*10 - 余额`；置灰与 `buyHerbs` 同一 `hasStone` | 已守（既有第三轮 44 号复核） |
| 32 | 前期玩法（洞府巡游 / 顿悟 / 突破准备） | `data/earlyGame.ts`；`earlyGameService.ts`；`ui/earlyGameText.ts`；`BreakthroughCard.vue:198-250` | 选项数值由 `reward`/`penalty` 与 buff 本体现算（无手写数）；突破准备价格/时长/加成读 `BREAKTHROUGH_PREP_OPTIONS`；按钮置灰并列尚差 | 已守 |
| 33 | 前期玩法时间窗与暂停 | `earlyGameService.ts:41-51,94-108,420-546`；`engine.ts:389-392` | 顿悟 60s / 巡游 120s 用 `gameNow`，暂停顺延；冷却与「今日已巡」持久化在 player；`try dedicated inspect` 见 B2 | 已守 / 边界 B2 |

## 一百五十七、真缺陷（D1–D3，基线实测）

### 157.1 D1 灵草坊被开炉列表/配方详情遮住

**位置。** `src/views/InventoryView.vue:672-679`、`src/components/inventory/HerbShopDialog.vue:3`、
`src/components/inventory/BrewingDialog.vue:3,315,402`、`src/components/common/BaseModal.vue:7`。

**现象。** 丹方详情里缺草时显示「· 灵草坊可补 ›」（`BrewingDialog.vue:399-404`），点它只
`emit("open-herb-shop")`，父页把 `marketOpen = true`。但三件事叠加：

```text
1. HerbShopDialog 在 InventoryView 模板里排在 BrewingDialog 之前（:673 vs :676），
   两者的 BaseModal 都用 Teleport 到 body、同为 z-50 → 后挂载的 BrewingDialog 在上；
2. 配方详情那扇 BaseModal 带 top（z-60），更高；
3. open-herb-shop 不清 detailRow，也不关 craftOpen
```

于是灵草坊确实打开了（`marketOpen=true`），但在视觉与点击上都压在开炉列表 / 详情之下，
玩家看到的仍是原屏；而 `BaseModal` 的 Esc/返回栈把最后打开的灵草坊当顶层，按 Esc 先关掉
这扇看不见的窗，再按一次才轮到看得见的那扇 —— 「Esc 没反应 / 按两下才关」。

**最小复现（真 Pinia / 源码 + `modalStack` 真实调用，临时 spec 已删）：**

```ts
const inv = readSource("src/views/InventoryView.vue");
expect(inv.indexOf("<HerbShopDialog")).toBeLessThan(inv.indexOf("<BrewingDialog")); // true
const shop = readSource("src/components/inventory/HerbShopDialog.vue");
expect(shop).toContain('<BaseModal :open="open" title="灵草坊"');
expect(shop).not.toContain(" top ");
const brew = readSource("src/components/inventory/BrewingDialog.vue");
expect(brew).toMatch(/<BaseModal :open="detailRow !== null"[\s\S]{0,120}\btop\b/);
const log: string[] = [];
const lower: ModalEntry = { closable: true, close: () => log.push("list") };
const detail: ModalEntry = { closable: true, close: () => log.push("detail") };
const herb: ModalEntry = { closable: true, close: () => log.push("herb") };
pushModal(lower); pushModal(detail); pushModal(herb);
closeTopModal();
expect(log).toEqual(["herb"]); // 顶层是看不见的灵草坊
```

**建议。** 三选一并统一：① `HerbShopDialog` 也加 `top` 且挂在 `BrewingDialog` 之后；
② 点「灵草坊可补」时先 `detailRow=null` 再开灵草坊（或把灵草坊做成三层 `top`）；
③ 灵草坊不开新层、改为同一浮层内切页。任选其一都要同时覆盖「开炉列表已开」与「配方详情已开」两态。

### 157.2 D2 配方详情行是快照，补完草后按钮仍禁用

**位置。** `src/components/inventory/BrewingDialog.vue:315-430,487,574-576`；
`src/composables/useBrewing.ts:130-203,222-250`。

**现象。** `openRecipe(row)` 把 `recipeRows` 当刻的 `BrewRecipeRow` 对象存进
`detailRow`（`ref<BrewRecipeRow | null>`）。`shortHerb/shortStone/shortText/stock/overflow`、
`able.successRate`、`guaranteeLeft` 都是 `recipeRows` 这个 computed 每次重算生成的新对象上的
字段；`detailRow` 持有的是旧对象，买草/服丹/炼丹后不会跟着换。玩家在详情里点
「灵草坊可补 ›」买完草，回到（或按 Esc 回到）仍开着的详情：`shortHerb` 仍是 true，
页脚「炼制 / 连炼」仍 disabled，shortText 仍写「缺某品，持 0/4」，要关掉详情重新点开才更新。

**最小复现（真 Pinia，临时 spec 已删）：**

```ts
setActivePinia(createPinia());
const lore = useLoreStore();
lore.addRecipeMastery("p_jvqisan", 1);
const { recipeLedgerGroups } = useBrewing();
const captured = recipeLedgerGroups.value.flatMap(g => g.knownRows)
  .find(r => r.def.id === "p_jvqisan")!;      // 打开详情时存下的就是它
expect(captured.shortHerb).toBe(true);
useResourcesStore().grantHerbs(400, 1);
useResourcesStore().addStone(gn(1e9));
const fresh = recipeLedgerGroups.value.flatMap(g => g.knownRows)
  .find(r => r.def.id === "p_jvqisan")!;
expect(captured.shortHerb).toBe(true);        // 详情仍禁用
expect(fresh.shortHerb).toBe(false);          // 重算后的行已可炼
```

**建议。** `detailRow` 改存 `detailId: ref<string | null>`，模板经 computed 从
`recipeRows`（或 `recipeLedgerGroups`）按 id 取当前行；或 `watch(recipeRows)` 用同 id 回填。
同时 `shouzhuoLeft/keptHerb` 等随购买/炼丹变化的读数也会随之刷新。

### 157.3 D3 炸炉保料预览与实算差 1 株（浮点结合顺序）

**位置。** `src/composables/useBrewing.ts:148-160`；`src/core/engineCraft.ts:82-90`。

**现象。** 炉前「炸炉返草 ~N 株」按

```ts
Math.floor(cost.herb * (salvageRatio(able.skill) * (1 + craftSalvage)))
```

算，而 `engineCraft.spentOnFail` 实际按

```ts
Math.floor(cost.herb * salvageRatio(skill) * (1 + craftSalvage))
```

算。两种浮点结合顺序差 1 ulp，落在整数边界时 floor 结果差 1。真 Pinia：技艺全项
`exp=2160`（skill≈78.26086956521738，恰来自 `100*e/(e+600)`）、`buff_dingxin`（+0.5）+
一条 `sal2` roll=0 的词条（+0.1）→ `craftSalvage=0.6`，配方 `p_xingchi`（46 草）：
`salvageRatio×1.6 = 0.6956521739130435`，两式分别 32 / 31。炉前写「炸炉返草 ~32 株」，
炸炉回执写「残料尚存,保得灵草 ×31」，差的这一株是「预览比实算多承诺」。

**最小复现（真 Pinia + 真 `runCraft`，临时 spec 已删）：**

```ts
const ID = "p_xingchi"; // herb: 46
const lore = useLoreStore();
lore.addRecipeMastery(ID, 1);
for (const s of SKILL_IDS) lore.addSkillExp(s, 2160);
usePlayerStore().major = 10;
useCultivationStore().addBuff("buff_dingxin", Date.now());
// 一条 sal2 roll=0 的项链经 addEquipment/equip 入身（craftSalvage += 0.1）
const { recipeLedgerGroups } = useBrewing();
const row = recipeLedgerGroups.value.flatMap(g => g.knownRows).find(r => r.def.id === ID)!;
const out = runCraft(ID, { pillId: ID, canPay: true }, new RandomService(() => 0.999999));
const engineKept = pillCraftCost(ID)!.herb - (spentOf(out, "herb") as number);
expect(row.keptHerb).toBe(engineKept); // 实测 32 vs 31 → 红
```

**建议。** 抽一个共享函数（例如 `salvageOf(costHerb, skill, mod)` 放 `core/pillCraftNumbers`），
`engineCraft.spentOnFail` 与 `useBrewing.keptHerb` 都调用它，消除结合顺序第二份写法；
若还想彻底排除边界抖动，在共享函数里对乘积加一个极小 epsilon 或约定用同一表达式求值。

## 一百五十八、新登记边界与观察

### 158.1 B1 `craftPillBatch(id, count<=1)` 仍开一炉（既有 B26）

`pillService.ts:336-343` 对 `count <= 1` 直接走 `craftPill(id)`，包括 `count = 0` 或负数。
`docs/verification/invariants.md` 的 **B26** 与 `alchemyBatchFuzz.spec:216-217` 已登记；
UI 只传 `PILL_BATCH = 5`，当前不可达。本轮复核成立，不重复列缺陷。

### 158.2 B2 未定主脉时单脉上限显示 30

`VeinInvestCard.vue:186-188` 的 `cap()` 读 `veinCap(id)` → 引擎 `capOf(state, id)` 在
`state.main === null` 时按副脉返回 30（`veinCap("gather")=30` 已有 `veinService.spec` 断言），
首投成功后该脉的 `cap` 变 70。界面读同一函数、显示会随主脉变，属引擎既定规则；
仅提示此处读数是「引擎此刻上限」而非承诺，不列缺陷。

### 158.3 O1 技艺单项宿慧 floor 与五项合计 floor 可差 1

`skillInsightDesk(lore.skillExp).insight = Math.floor(levelSum / 20)`；
`loreInsightByKind` 的 `skill = levelSum / 20`（不取整），`loreInsight` 对五项之和取 floor。
当其余四项给整数（灵材/丹方/器谱/敌手权重均为整数）而技艺部分含小数时，五项之和的 floor
与单项 floor 可能差 1（例如 0.9 的技艺 + 0 其余 = 0/1）。修仙录总览与技艺块分别展示，
不构成同屏矛盾；若要严格相加，可把 `skillInsightDesk` 改为用 `loreInsightByKind` 或让
`loreInsightByKind.skill` 也 floor（需产品决定，本轮未改）。

### 158.4 O2 `useBrewing` 调用 `useNow()` 在纯测试环境告警

`useNow` 用 `useGameClock` 注册生命周期钩子；非组件 setup 调用时（spec 里直接调
`useBrewing()`）会打印 Vue warning，不影响返回值与判据。已有 `useBrewing.spec` 同形，
属测试环境噪音。

## 一百五十九、误报排除 / 已守复核

1. **建筑差额定档不靠文案。** `buildingUpgradeInfo` 的 `blockedBy` 走 `blockedKindOf` +
   `mansionShortfallOf`；`BuildingLedgerRow` 按档位给「洞府升至 N 级」脚注；`shortfallDisclosure.spec`
   复核全绿。`firstBlockedReason` 跳过已满建筑，报的是真正阻因。
2. **连升回执的级数/石/铁。** `buildingUpgradeN` 逐级累计 `info.stone/ore` 与 store 前后级差，
   回执由 `levelsGained`、`stone`、`ore` 拼成；`dongfuBuildFuzz` + `buildingService.spec` 全绿。
   预演用模拟余额递减（F23 已修），本人再跑 `array 4→` 预演=实扣。
3. **合府加成 ≠ finalStats 不是缺陷。** 该行标题是子账「合府加成」，读 `buildingMods`；
   前轮 §26 已登记；贪软顶只发生在 `finalStats` 合并，子账不声称等于面板终值。
4. **灵脉容量与超额保留。** `veinService.ts` 逐点调用 `investVeinIn`，首投自动认主只在成功时生效；
   换主不清点、超副脉上限部分保留且不可再投，卡面按 `surplusPoints` 明示 —— 与引擎 `points.ts`
   的四条结构规则一致；`veinService.spec` 全绿。灵脉转世重置与 `samsaraAudit` 清单一致。
5. **藏经阁补账与翻方两套门槛不是矛盾。** `seedLoreIfNeeded` 的旧口径炉子迁移已在
   `recipeGate.ts` 文件头与 `recipeGate.spec` 钉住一次；`studiableRecipes` 不看 `alchemyLevel`，
   新老档同一批翻方；`loreService.spec` 的「金丹期挂机终能翻出灵乳」保持绿。
6. **丹方掌握来源与文案。** `pillMasteryText`（InventoryView:1214-1224）如实写「藏经阁钻研、
   炸炉也长记性」，不写「多炼几炉便通晓」；`addRecipeMastery` 调用点全仓仅 `studyRecipe`、
   `studyStepOnce`、炸炉 +0.02；成功炼制只经 `acquirePill` 收录图鉴，不加掌握 —— 与文案一致。
7. **成功率/双成率/必成预览与掷骰。** 预览 `able.successRate`、`alchemyBonusCapped`、丹心余量
   分别与 `RUNNER` 的 `rate`、`bonus`+`bonusCap`、`consumeHeritageUse("danxin", guaranteed)`
   同源；`pillBatch.spec` 7 条（顶破 0.8、buff 提升读数等）全绿。
8. **批量炼丹/服丹与连点等价。** `craftPillBatch` 逐炉 `craftPill(id, true)` 累计 rounds/made/
   failed/salvaged，`pillBatch.spec` 14 条与 `alchemyBatchFuzz.spec` 11 条全绿；`count<=1`
   属既有 B26 边界。
9. **灵草跨品阶不混用。** `pillCraftCost` 按 `herbGradeOfMajor(minRealm)` 给品阶，`craftPill`
   用 `hasHerbs(品阶)`/`spendHerbs(品阶)` 收付；`BrewingDialog` 逐品列出持有，`shortText`
   点名缺哪品；`alchemySalvageFuzz` 4 条全绿（保料夹回投入）。
10. **炸炉/成功回执与计数。** 失败：`track("pillsFailed")`、不 `acquirePill`、`salvaged=kept`；
    成功：`acquirePill(id, produced)`、`track("pillsCrafted", produced)`（双成按枚数）、
    回执区分双成；`collect` 经 `acquirePill` 进图鉴，`counterText`/成就阈值与之同键。
11. **技艺进度与宿慧展示。** `skillStageName/Progress/NextStageName` 同读 `SKILL_STAGES`；
    `LegacyView` 与 `BrewingDialog` 同用 `skillLevelFromExp`；`skillInsightDesk.spec`、
    `loreInsightByKind.spec` 全绿；单项 floor 的 1 点差见 O1。
12. **前期玩法数值全部派生。** `earlyGameText` 从 buff/reward/penalty 现算，`dataTextAudit`
   及 `earlyGameBuffs.spec` 守「desc 不带数字」；突破准备价格/时长/加成读同一选项表，
   付不起列「尚差 N 石」；洞府巡游/顿悟窗口用 `gameNow` 且暂停顺延。

## 一百六十、可执行最小复现（汇总）

以上 D1–D3 已在「一百五十七」各给一段最小复现（D1 源码顺序 + real `modalStack`，
D2 真 Pinia，D3 真 Pinia + 真 `runCraft`）。三段均落在临时探针（已删）
实跑过再删除；复跑方式：建临时 `*.spec.ts`，粘贴对应片段后
`vp test run <临时 spec>`。

## 一百六十一、运行结果与范围证据

**基线。** `git rev-parse --short HEAD` → `7cacb255`；审计开始与结束时 `git status --short`
均无未跟踪/修改（除本报告行）。

**临时探针（已删）。** 该探针实跑 3 条：D1/D2 绿（证实源码顺序与
快照陈旧），D3 按预期红（`expected 32 to be 31`）。删除后无残留。

**相关 spec（全绿）。** 17 files / 184 tests passed：

```text
core: buildingService / veinService / pillBatch / pillRecipeLedger / loreService /
      craftability / recipeGate / buildingCardSource / shortfallDisclosure /
      fuzz/dongfuBuildFuzz / fuzz/alchemySalvageFuzz / fuzz/alchemyBatchFuzz
composables: useBrewing
ui: dongfuDesk / skillInsightDesk / veinText
stores: dongfu
```

**类型检查。**

```text
命令  vp run type-check → vue-tsc -b → 退出码 0（D1–D3 均未改产品源码，未新增类型错误）
```

**未做。** 按只读纪律未起 dev server / 真浏览器 `layout-check` / `ui-smoke` / 全量 `vp run verify`；
D1 的 DOM 遮挡与 D2 的交互刷新仅由源码、`modalStack` 真调用与真 Pinia 证实，真浏览器走查与全量门禁
交 Lead 修复后复核。**未提交 git。**

## 一百六十二、判据建议与遗留

1. **D1**：把灵草坊调到 `BrewingDialog` 之后并给 `top`，或点「灵草坊可补」时先关详情；
   补一条「开炉列表/详情打开时 opened herb shop 的 z 层高于两者」的判据（可测 `BaseModal` 的
   `top` 属性与模板顺序 / `modalStack` 顺序）。
2. **D2**：`detailRow` 改存 id、从 `recipeRows` 实时取行（或 watch 回填）；补「缺草时开详情 →
   发草 → 详情 shortHerb=false、炼制按钮可用、shortText=null」的真 Pinia + 组件逻辑判据。
   （注意：本轮未装 @vue/test-utils，最小判据可直接测 `useBrewing` + 源码断言模板按 id 取行。）
3. **D3**：把保料算式抽成 `core/pillCraftNumbers` 唯一函数，`engineCraft` 与 `useBrewing` 同调；
   补「同输入下 row.keptHerb === cost.herb - spentOf(runCraft).herb」的边界判据（含
   `p_xingchi` / exp 2160 / mod 0.6 这组已被实测命中的组合）。
4. **遗留**：D1–D3 已先报 Lead（见消息），均未改产品；B1（既有 B26）、B2 与 O1/O2 只登记；
   真浏览器巡游与全量 `vp run verify` 留待修复后复核。**未提交 git。**

## 一百六十三、第十九轮 UI 同源审计：界域志术数四门与两册读数

**任务。** 只读审计界域志（`RealmCodexView`）：界域 / 典籍两册与周易 / 紫微 / 星象 / 奇门四门，
核界面文案、跳转参数与读数是否与结算 / 数据同源。基线 `f59ab26a`；临时探针（真 Pinia + 纯函数）
跑完已删，**未提交 git**。

### 163.1 审计表

| # | 范围 / 动作 | 源码位置 | 承诺 / 实测对照 | 判定与结论 |
| ---: | --- | --- | --- | --- |
| 1 | 周易 · 问卦按钮与成本/缺口 | `RealmCodexView.vue:791-813`、`divinationService.ts:24-55`、`data/constants.ts:720` | `askShort = DIVINATION_COST - wudao`、按钮文案读同一常量；`askDivination` 先查「卦在身 / hasSmall」再摇卦、扣 `DIVINATION_COST`、落状态；探针与 `divinationCost.spec` 全绿 | 已守 |
| 2 | 周易 · 卦期/档位 | `core/divination.ts:32-36,102-122`、`RealmCodexView.vue:393-400,835-840` | 界面 `changingRange(CHANGING_TIERS)` 从 `min` 推出 0 / 1-2 / 3+，分档只读 `t.minutes/t.power`；`tierOf` 按同一 `min` 取档；静卦 45 分×1、一二动 30 分×1.25、三动+ 15 分×1.5 | 已守 |
| 3 | 周易 · 动爻与变卦 | `core/divination.ts:76-92`、`divinationService.ts:44-54` | `readingOfLines` 翻转 `changingAt` 成之卦，`changed` 随状态落档；`drawLines` 标动爻；`readingCounsel` 由 `changingAt` 生成「之卦」句 | 已守（显示顺序见 §163.2 D19-1） |
| 4 | 周易 · 卦力是否进 finalStats | `stores/player.ts:357-366,397`、`core/statsCalc.ts:88-150` | `divinationMods` 经 `readingFromState → readingMods` 算出，进入 `selfModSources`（来源名「在身之卦」）→ `finalStats` / `breakdown`；`divination.spec` 断言面板值与 `readingMods` 非零 | 已守 |
| 5 | 周易 · 暂停感知倒计时 | `stores/player.ts:351-356,1582-1586`、`core/enginePause.ts`、`RealmCodexView.vue:723-731,759-768` | 倒计时读 `useGameNow`/`gameNow()`；`shiftTimedState` 顺延 `expiresAt`；但过期判定依赖 `game.totalPlaySec`（5 秒盖章）→ §163.2 B19-2 | 边界 B19-2 |
| 6 | 周易 · 只读页行为 | `main.ts:31`、`App.vue:445-450`、`stores/player.ts:351-356` | 只读页不启引擎、`blockSaveWrites` 拦盘；但 `gameNow()` 走墙钟、`useGameNow` 1s 心跳照走 → 倒计时/卦块按墙钟消失而 store 快照保留（既有 §75 已登边界，复核成立） | 既有边界复核 |
| 7 | 紫微 · 命格之力进属性 | `core/fate.ts:70-73`、`stores/player.ts:368-369,398`、`fate.spec` | `fateMods` 进 `selfModSources`（来源名「命格」）→ `finalStats` / `breakdown`；探针与 `effectWiring.spec:294-297` 断言有「命格」明细行 | 已守 |
| 8 | 紫微 · 宫位与主星 / 灵根与轮回归属 | `core/fate.ts:34-68`、`RealmCodexView.vue:815-823`、`data/ziwei.ts:44-102` | `fateSeed(linggen, reincarnation.count)` 决定宫位起点与星序；页面 `fateRows` 读 `player.fateChart.palaces`、`STARS` 全表；`fateLordLine` 读命宫落星 | 已守（数值不随盘变见 §163.2 D19-4） |
| 9 | 星象 · 值日宿与所利界域文案 | `core/astronomy.ts:37-58,75-84`、`RealmCodexView.vue:825-833,863-865,888-890` | `todayMansionLine` 读 `todayMansion(game.totalPlaySec)`；`favoredWorldName` 与 `isFavoredRegion` / `mansionEventLuck` 同用 `favoredWorld` + `imageDef.world`；`mansionLuckText()` 从 `MANSION_EVENT_LUCK` 现算「+10%」 | 已守 |
| 10 | 星象 · 加成是否真进结算 | `core/exploration.ts:616-627,718`、`core/offline.ts:516-522`、`astronomy.spec:120-130` | 在线 `tickExploration` 与离线共用 `exploreEventChance = EXPLORE_EVENT_CHANCE × (1 + eventLuck + mansionEventLuck(regionId, totalPlaySec)) × eventMult`，只对 `favoredWorld` 的界域加 | 已守 |
| 11 | 星象 · 「去历练」跳转参数 | `RealmCodexView.vue:558-560,981-984`、`AdventureView.vue:1243-1250`、`MortalWorldView.vue:504` | 按钮写「去 {{ favoredWorldName }} 历练 →」，`goAdventure` 只 `router.push("/adventure")` 无 `query.go`；新档 favored=混沌海时 unlock 仅青云/落霞，落页无该界（见 §163.2 D19-3） | 真缺陷 D19-3 |
| 12 | 奇门 · 九宫八门文案 | `data/qimen.ts:54-149`、`core/gateRuleText.ts`、`RealmCodexView.vue:613-649,852-859` | 八门宫位 1-9 不占中五、吉平凶齐；界面 `gateRuleSummary(g.rules)` 与远征面板按钮 `title`/选中详情同源；`luoshuGatesText` 由 `GATES` 表反推，不手写 | 已守 |
| 13 | 奇门 · 择门入界 / 落点参数 | `ExpeditionPanel.vue:340-460,606-700`、`core/expedition.ts:162-183,343-390,757-770`、`qimen.spec` | `prepGate` → `forecastExpedition(..., prepGate)`、`previewFight(...,{gateId})`、`startWorldExpedition(world,pact,gate,starBoon)`；规则链 `道途×世界×契约×门×节点`，入界与 `settle`、道痕 `context.gateId` 均带门 | 已守 |
| 14 | 奇门 · 远征跳转落点 | `RealmCodexView.vue:651-656,977-980`、`CelestialView.vue:733`、`useRouteTab.ts` | 按钮 `router.push({path:"/celestial", query:{tab:"exped"}})`；`useRouteTab` 在 `CELESTIAL_CHAPTERS` 认 `exped`，页签默认 `dao`/在途 `exped`，可达 | 已守 |
| 15 | 界域志卷首读数闭合 | `ui/realmCodexDesk.ts:130-160`、`RealmCodexView.vue:12-13,51-53,123-125,869-877`、`realmOverviewSum.spec` | `passed=index`、`position=index+1`、`remaining=total-globalPosition`；界面同屏报「已渡 N 境 · 脚下第 P 境 · 尚余 M 境」与全路 P/total；`realmCodexAtlasRows` 与章首同读 `worldRows` | 已守 |
| 16 | 界域/典籍典藏计数 | `RealmCodexView.vue:878-891`、`data/classics.ts`、`data/realms.ts` | 典籍章首 `CLASSICS.length`（11 部）、界域章首 `worldCount/total/passed` 均读数据表；`CLASSICS` 的 `realms` 全为合法 id（`classics.spec` 绿）；`PLANNED_SCHOOLS=[]` | 已守 |
| 17 | 导航分册与搜索 | `ui/navigation.ts:91-128,327-333`、`ui/atlas.ts:71-110`、`RealmCodexView.vue:736-746` | 六册 id/label 与页面六段一致；`atlasSearchResults("周易"/"问卦")→/codex?tab=yi`、`atlasSearchResults("天机 道果")` 等绿；但分册 description/keywords 与册内内容不符（见 §163.2 D19-2） | 真缺陷 D19-2 |
| 18 | 只读页行为（界域/典籍两册） | `RealmCodexView.vue:275-323`、`main.ts:31`、`App.vue:445-450,68-90` | 两册纯展示，无写操作；只读页横幅常驻、无引擎心跳；卷首读数来自 store 快照，不落盘 | 已守（钟仍走墙钟属既有边界） |

### 163.2 真缺陷（D19-1 … D19-4）与边界（B19-1 … B19-3）

**D19-1 周易卦画上下倒置，所画与卦名/上下卦符号相反。**
`core/divination.ts:167-171` 的 `drawLines` 按「自下而上」返回六行（index 0 = 初爻），
`RealmCodexView.vue:361-362` 直接 `v-for="(bar, i) in drawnLines"` 从上往下渲染，
`.realm-yi-reading`（`realm-codex.css:557-562`）无 `column-reverse`。实测泰卦（上坤下乾，
`readingOfLines([1,1,1,0,0,0], [])`）：`drawLines` = `[阳,阳,阳,阴,阴,阴]`，屏幕自上而下
先三阳后三阴，正是《否》卦的卦画；同一块上方还写着「上坤☷ · 下乾☰」，卦名、上下卦符号与卦画互相打架。
`divination.spec:210-217` 只断言含「动」的在第几项，不判显示顺序。

**D19-2 玄枢图两处分册说明与册内内容不符（典藏/寻册两本账）。**
`ui/navigation.ts:100-102` 典籍 `description:"功法名目与残页"`、`keywords:["典籍","功法","残页","秘籍"]`；
册内 `CLASSICS` 是 11 部境界原典（《周易参同契》《悟真篇》……），无功法名目、无残页。
`ui/navigation.ts:124-126` 奇门 `description:"八门、九星与择门"`、`keywords` 含「九星」；
全仓无九星数据/展示（`GATES` 只有八门 + 宫位 + 吉平凶）。探针：
`atlasSearchResults("残页")` → `/codex?tab=classics` 显示「功法名目与残页」；
`atlasSearchResults("九星")` → `/codex?tab=qimen`；落页均无对应内容。
星象 `description:"天时、星图与星象"`（`navigation.ts:119`）也把「天时」（全局天气）写进只讲值日宿的册页，属同类偏差。
第 17 轮只修了「七道」一处（`audit17Laws.spec:787`），这三条未被判据守。

**D19-3 星象「去 {所利界域} 历练 →」无跳转参数，低/中境玩家落页看不到所利界域。**
`RealmCodexView.vue:558-560` 按钮承诺「去 {{ favoredWorldName }} 历练 →」，
`goAdventure()`（:981-984）只 `router.push("/adventure")`，不带任何 query（对照
`MortalWorldView.vue:504` 跳转带 `query:{go:regionId}`，`AdventureView.vue:1243-1250` 认 `go`）。
真 Pinia 复现：新档 `unlocked=["qingyun"]`、`mortalWorld=null`，机造 day 7 使
`favoredWorld(todayMansion(7*86400))==="chaos"`；`visibleRegionRows` 仅 `[qingyun, luoxia]`（均人间界），
点击后列表里没有混沌海任何一处，也没有预选/提示。高境全解锁时列表里有目标界，故记为
「低/中境承诺跳空」的真缺陷（非全量不可达）。

**D19-4 紫微「命格之力」不随灵根/转世变化，盘变了力不变。**
`core/fate.ts:71-73` `fateMods(chart)` 对十二宫全部星取 `mergeMods`；`fateChart` 只改宫位起点与星序，
14 主星永远全在。探针：12 个轮回数 × 4 组灵根（含混沌）共得 43 份不同 JSON，逐键比较只有
`luck` 浮点尾差（0.060000000000000005 vs 0.06），13 个词条数值恒为
`breakthroughRate .02 / cultivationSpeed .05 / luck .06 / attackPct .05 / …`。
界面 `RealmCodexView.vue:515-518` 写「按灵根与轮回归属安星…诸星之力并进命格之力」，
`data/ziwei.ts:10-13` 写「随转世重算、常驻而势弱」；玩家转世每次看到「命格之力」一字不变。
交 Lead 裁决：若「命格=固定底色」是设计，应改文案；若「一世之格」应随盘变，则 `fateMods` 需按宫位/星位加权。

**B19-1 坏档 `changingAt` 未校验，`readingFromState` 可给出与动爻数不符的卦力/时长（低危）。**
`stores/player.ts:1060-1070` 只判 `readingFromState(d)` 真值；`core/divination.ts:76-92` 不校验
`changingAt` 是否 1~6 唯一。探针：`changingAt:[7]` → `changing=1`、`changed` 退回泰（无动爻却报 30 分 ×1.25）；
`changingAt:[1,1,1]` → `changing=3` 进最高档 15 分 ×1.5，实际只翻 1 爻。正常摇卦不可达，仅手改/坏档。

**B19-2 `activeDivination` 过期读 wall-clock，但刷新依赖 5 秒一次的 `totalPlaySec`（低危）。**
`stores/player.ts:351-356` 依赖 `useGameStore().totalPlaySec`（`engine.ts:264-265` 每 `ACTIVE_STAMP_MS=5000`
才 `addPlayTime`）。真 Pinia 实测：`expiresAt+1ms` 后读 `player.activeDivination` 仍为真、`divinationMods`
仍非空；`game.addPlayTime(1)` 后立刻变 null。期间 `RealmCodexView` 的 `remainText` 读 `gameNow()`
可先显示「尚余 00:00」，而按钮仍是「卦在身，待其自过」、卦力仍在属性里，最多 5 秒；与注释
「心跳源是 useGameNow(1s)」不一致（视图层每秒重算，store 层不随）。

**B19-3 伤门「每场以八五成气血开战」在远征中实际取 `min`（低危）。**
`data/qimen.ts:79-83` desc 写「每场以八五成气血开战」（`playerStartHpPct:0.85`）；
`core/expedition.ts:187-193` `withCarriedHp` 取 `Math.min(startCap, run.carriedHpPct)`。
探针：带 0.4 气血进下一场 → 实际开场 0.4 而非 0.85。文案未提「携带气血更低时以残血开战」，
与「每场 85%」的绝对说法不一致（全局 §4.4 只核了常数与与字段相等，未核远征取 min 语义）。

### 163.3 误报排除 / 已守复核

1. **卦力进 finalStats 是真的。** `stores/player.ts:397` `divinationMods.value` 进 `selfModSources`，
   `sourceNames` 对应「在身之卦」；`computeFinalStats` 走 `mergeModsDetailed` 摊回 `breakdown`。
   `divination.spec:237-251` 与 `effectWiring.spec` 实跑绿。
2. **问卦成本/缺口/早退同源。** 视图 `askShort = max(0, DIVINATION_COST - resources.wudao)` 与
   `askDivination` 的 `hasSmall("wudao", DIVINATION_COST)`、`spendSmall` 读同一常量/账本；
   `divinationCost.spec` 三条（先摇后扣、两条早退在扣费前、落状态在扣费后）全绿。
3. **动爻档位文案与档位函数一致。** `changingRange` 由相邻 `min` 推 0 / 1-2 / 3+；`tierOf` 取
   `changing >= min` 的最后一项；`CHANGING_TIERS` 的 `power` 单调升、`minutes` 单调降，已有 spec 断言。
4. **紫微命格之力与宫位展示同源。** `fateRows` 读 `player.fateChart.palaces`，`fateLordLineText` 读同一
   `fateChart`，`fateMods` 进 `finalStats`（`effectWiring.spec:294-297` 有「命格」来源行）。
   D19-4 是「数值不随盘变」的设计/文案问题，不是接错线。
5. **星象文案 vs 真结算。** `mansionLuckText()` 从 `MANSION_EVENT_LUCK` 现算「+10%」；
   `exploreEventChance` 加性并入（在线/离线同一函数）；`isFavoredRegion` 按 `worldOf(region.minRealm)` 判界；
   `astronomy.spec` 14 条全绿。D19-3 只是按钮跳转参数缺失，不影响加成结算。
6. **奇门九宫八门与择门全链同源。** `GATES` 八门宫位 = `[1,2,3,4,6,7,8,9]`；`luoshuGatesText` 由表反推；
   远征 `previewFight` / `forecastExpedition` / `startWorldExpedition` / `expeditionRules` / `settle` /
   `recordMark` 均带门；`qimen.spec` 13 条全绿。D19-3 类问题不涉及奇门跳转（`?tab=exped` 可达）。
7. **卷首读数闭合。** `realmCodexOverview` 的 `passed + 1(脚下) + remaining = total`，视图同屏念三个数；
   `realmOverviewSum.spec` 与 `realmCodexDesk.spec` 断言 major 0/9/20 与 `worldIndex/Count`。已守。
8. **导航分册六册与页面段一一对应。** `CODEX_CHAPTERS` 六 id 与 `RealmCodexView` 六个
   `codexTab === '...'` 一一对应，`useRouteTab` 同步 `?tab`，`atlasSearchResults` 落真实路由；
   `classics.spec` / `navigation.spec` / `atlas.spec` 全绿。D19-2 只是 description/keywords 文案漂移。

### 163.4 可执行最小复现（临时探针，已删）

命令：临时探针（已删）—— `vp test run <探针>`（新建临时 spec 后删）。

```ts
import { readingOfLines, drawLines } from "@/core/divination";
import { readSource } from "@/test/readSource";
import { expect, it } from "vite-plus/test";

// D19-1：泰卦卦画自上而下被画成「否」
it("D19-1", () => {
  const r = readingOfLines([1, 1, 1, 0, 0, 0], [])!; // 上坤下乾 = 泰
  expect(r.hexagram.name).toBe("泰");
  // 初爻在下：drawLines 自下而上；第一次是阳，但模板从上往下渲染
  expect(drawLines(r)[0]).toContain("▬▬▬");
  expect(drawLines(r)[5]).toContain("▬ ▬");
  expect(readSource("src/views/RealmCodexView.vue")).toContain('v-for="(bar, i) in drawnLines"');
  expect(readSource("src/styles/pages/realm-codex.css")).not.toContain("column-reverse");
});

// D19-2：寻册词落到没有该内容的册页
import { atlasSearchResults } from "@/ui/atlas";
it("D19-2", () => {
  expect(atlasSearchResults("残页").find((r) => r.entry.name === "codex")?.to).toBe(
    "/codex?tab=classics",
  );
  expect(atlasSearchResults("九星").map((r) => r.to)).toEqual(["/codex?tab=qimen"]);
});
```

```ts
// D19-3：真 Pinia —— 新档所利界域为混沌海，可见列表里没有该界
import { resetPinia } from "@/test/specKit";
import { usePlayerStore } from "@/stores/player";
import { useAdventureStore } from "@/stores/adventure";
import { todayMansion, favoredWorld } from "@/core/astronomy";
import { REGIONS } from "@/data/regions";
import { canEnterRegion, visibleRegionRows } from "@/core/mortalWorldService";

it("D19-3", () => {
  resetPinia();
  usePlayerStore().major = 0;
  useAdventureStore().unlocked = ["qingyun"];
  useAdventureStore().mortalWorld = null;
  const day = Array.from({ length: 28 }, (_, d) => d).find(
    (d) => favoredWorld(todayMansion(d * 86400)) === "chaos",
  )!;
  expect(day).toBeGreaterThanOrEqual(0); // 实测 day=7
  const rows = REGIONS.map((r) => ({
    id: r.id,
    unlocked: r.minRealm === 0 && ["qingyun", "luoxia"].includes(r.id),
    canEnter: canEnterRegion(r.id),
  }));
  const visible = visibleRegionRows(rows, ["qingyun"]);
  expect(visible.map((v) => v.id)).toEqual(["qingyun", "luoxia"]); // 无混沌海任何一处
});
```

```ts
// D19-4：真纯函数 —— 转世/灵根四组 × 12 世，命格之力逐键仅浮点尾差
import { fateChart, fateMods, fateSeed } from "@/core/fate";
import { expect, it } from "vite-plus/test";
it("D19-4", () => {
  const lg = (a: number, b: number) =>
    ({ roots: [{ element: "fire", aptitude: a }, { element: "water", aptitude: b }], growthMult: 1, gradeName: "双灵根" }) as any;
  const seen = new Set<string>();
  for (let count = 0; count < 12; count++) seen.add(JSON.stringify(fateMods(fateChart(fateSeed(lg(20, 90), count)))));
  const values = Object.keys(JSON.parse([...seen][0])).map((k) =>
    [...seen].map((s) => (JSON.parse(s)[k] as number).toFixed(6)),
  );
  for (const col of values) expect(new Set(col).size).toBe(1);
});
```

### 163.5 运行结果与范围证据

**基线。** `git rev-parse --short HEAD` → `f59ab26a`；审计开始与结束 `git status --short` 仅本报告行。

**临时探针（已删）。** 两份探针 spec（一份 7 条、一份 1 条）：

- P1（D19-4）实测 43 份不同 JSON、逐键仅 `luck` 浮点尾差；
- P2（D19-1）泰卦 `drawLines` = `[阳,阳,阳,阴,阴,阴]`、模板顺序自上而下、CSS 无 `column-reverse`；
- P3（D19-2）`残页/九星/天时` 寻册落页实测；
- P4（D19-3）新档 day=7 favored=chaos、visible=[qingyun,luoxia]、`goAdventure` 无 query；
- P5（B19-1）`changingAt:[7]` 泰之泰 30 分、`[1,1,1]` changing=3/15 分；
- P6（B19-3）`withCarriedHp(shang,{carriedHpPct:0.4}).playerStartHpPct === 0.4`；
- P7（B19-2）过期后未 bump `totalPlaySec` 时 `activeDivination` 仍真、`divinationMods` 非空，bump 后即 null。

**相关 spec（全绿）。** 14 files / 145 tests passed：

```text
core: divination / divinationCost / fate / qimen / astronomy / realmCodex / classics /
      celestialStarAblation / progressionDoc / effectWiring
ui: realmCodexDesk / realmOverviewSum / atlas / navigation
```

**类型检查。** `vp run type-check`（`vue-tsc -b`）→ 退出码 0。

**未做。** 按只读纪律未起 dev server / 真浏览器 `layout-check` / `ui-smoke` / 全量 `vp run verify`；
D19-1 的视觉颠倒由纯函数 + 模板顺序 + CSS 确认，D19-3 的页面未选界由真 Pinia + `visibleRegionRows` 确认。
D19-1~D19-4 已先报 Lead（消息），均未改产品源码；**未提交 git**。

### 163.6 判据建议与遗留

1. **D19-1**：视图改为 `[...drawnLines].reverse()` 渲染（或 CSS 对 `.realm-yi-reading` 爻列
   `flex-direction: column-reverse` / `drawLines` 返回自下而上并让调用方注明）；补一条「泰卦首行是阴爻末行是阳爻」
   的渲染顺序判据（可测 `drawLines` 输出倒序后的首尾）。
2. **D19-2**：`CODEX_CHAPTERS` 的 classics 改为「境界原典与出处」、关键词去「功法/残页/秘籍」或改「原典/出处/境界」；
   qimen 去「九星」；xiang 把「天时」改为「值日宿与星象」。补一条「分册 description/keywords 必须能在该册数据/页面
   里找到同名实词」的判据（或至少断言不含全仓无数据的「九星」「残页」）。
3. **D19-3**：`goAdventure` 至少带今日所利界域参数（如 `?world=<favoredWorld>`），`AdventureView` 据此展开该界组
   或提示「今日所利 X 界（尚未解锁）」；或按钮按 `worldOf(player.major)`/解锁态改成不可行+缺口，不承诺跳空。
4. **D19-4**：先定设计口径——若命格之力有意为固定底色，改 `RealmCodexView:488/515-518` 与 `data/ziwei.ts:10-13`
   的「随转世重算/按灵根与轮回归属安星」说法；若应随盘变，则 `fateMods` 需按宫位/主星权重只计部分星或乘位次。
5. **B19-1**：`readingFromState`/`sanitize` 校验 `changingAt` 为 1..6 唯一且与 `changing` 长度一致。
6. **B19-2**：`activeDivination` 依赖 `nowMs`（或把过期刷新挂到 1s 心跳），或在注释改为「最多 5 秒」。
7. **B19-3**：伤门 desc 注明「以八五成为上限，携带气血更低时以残血开战」或改 `withCarriedHp` 口径（需产品取舍）。
8. **遗留**：D19-1~D19-4 交 Lead 裁决/修复；B19-1~B19-3 只登记；真浏览器与全量门禁待修复后复核。**未提交 git。**

## 一百六十四、第二十轮 UI 同源审计：修行页与内观台读数

本轮只读审计：审计开始 HEAD 为 `3d329f10`，本人未改任何产品源码、未提交 git，本人写入仅本追加节（临时探针已删）。收尾时工作区另见并发改动 `src/core/{pillService,earlyGameService,suppress}.ts`（把 `gainExp` 换成 `routeCultGain`，属 Lead/他人对 D20-2 的修复，非本人改动）。
范围：`src/views/CultivationView.vue`、`src/components/cultivation/{RetreatCard,BreakthroughCard,ApexSeal,CultivationDial,QiShortfallNote}.vue`、`src/stores/{player,resources,cultivation,apexCultivation}.ts`、`src/core/{apexCultivation,apexEta,cultivationStage,qiRepair,faceWall,earlyGameService,formulas,statsCalc,breakthrough,pillService}.ts`、`src/composables/useProgressEta.ts`、`src/ui/expProgressNote.ts`、`src/utils/format.ts`。

### 164.1 审计表

| # | 读数/机制 | 位置 | 口径 | 结论 |
| --- | --- | --- | --- | --- |
| 1 | 卷首「本境」格 | `CultivationView.vue:65-71` | 未满级 `subName`；满级时 `subName + 圆满` | **D20-3**：末层 `subName` 已是「圆满」→「圆满 · 圆满」 |
| 2 | 卷首「此刻行速 / 大道熔真」 | `:84-97`、`core/apexCultivation.ts:144-154` | `formatRate(cultPerSec)`；满级 `apexFurnaceEta(cultPerSec, toNum(expReq))` | 速率与熔真 ETA 同源；但 **D20-5** 满级仍吃充盈 +15% 却改口 |
| 3 | 周天盘 | `CultivationDial.vue:18-23` | `player.expProgress`；正进度不进 0% | 一致 |
| 4 | 修为条主行 | `:178-196` | `exp` / `formatFollowing(expReq, exp)` / `expProgress` | 一致；满级 `expFull=false` 时照条显示（**D20-1**） |
| 5 | 修为进度话术 | `:206-208`、`ui/expProgressNote.ts` | `expProgressNote(expProgress, expEtaText)` | 两头收口已守；满级不给满态（**D20-1**） |
| 6 | 修为详情（上限/积余/还需/预计） | `:700-753`、`useProgressEta.ts` | `subClamp(expReq, exp)`、`cultPerSec` | 公式同源；满级 hint/积余承诺失真（**D20-1**） |
| 7 | 长 ETA 提示 | `:766-782` | `subClamp(expReq, exp) / cultPerSec`、`qiRichInfo.gap / qiRegenPerSec` | 同源；满级 expFull 假时同样给出「久等」加速提示 |
| 8 | 灵气条主行/进度 | `:231-264`、`:785-795` | `qiCapValue`、`qiFillRatio=clamp(qi/cap)`、`qiBankCapValue` | 一致 |
| 9 | 灵气详情 | `:797-822` | 标称容量/积余/还差/预计回满 | 数值一致；**D20-4** 「炼丹会消耗它」失实 |
| 10 | 充盈加成 | `:265-290`、`statsCalc.ts:103-155`、`player.ts:387` | 阈值 `qiCapValue × QI_RICH_THRESHOLD_RATIO`；真值 `statsCalc` 加 `QI_RICH_BONUS` | 真生效；**D20-5** 满级卷首称无意义但正文与结算仍生效 |
| 11 | 引气静养 | `core/qiRepair.ts`、`:291-303` | `qiRepairView` 与 `repairWithQi` 共用 `isInjured`/`qiRepairCost`；差额/ETA 现算 | 同源；**D20-7** `isInjured` 读原始 `buffs` 不判过期 |
| 12 | 面壁破执 | `core/faceWall.ts`、`:314-348` | `faceWallView`/`faceWallWithQi` 共用 `faceWallCost`；`faceWallRewardFor(heartDemonSpan())` | 同源；**D20-7** 过期心魔仍可面壁；`heartDemonSpan` 用墙钟 |
| 13 | 突破卡入口 | `CultivationView.vue:380-416`、`BreakthroughCard.vue` | `btInfo = breakthroughInfo()`；满级走 `ApexSeal` 不挂破境卡 | 入口与 `atMaxRealm` 同源；`btInfo.reason` 满级「已至大道尽头」 |
| 14 | 闭关卡 | `RetreatCard.vue` | `buffDef("retreat")` 时长/加成；`isRetreating`/`getRetreatRemainingSec`；`retreatEnlightenChance`；`enlightenmentCooldownMs(gameNowMs)` | 时长/概率/冷却同源；**D20-6** 前瞻公式绕过软阈值 |
| 15 | 状态胶囊 | `:881-891` | `cultivation.activeBuffs`（已判过期）+ `buffStackSize` | 一致 |
| 16 | 快捷丹药 | `:897-941`、`core/pillService.ts` | buff 走 `buffOverflowOf`；回气走 `qiPillOverflow`；品阶文字 + 颜色 | 溢出提示同源；**D20-2** 满级修为丹仍走 `gainExp` |
| 17 | 终局印记 | `ApexSeal.vue` | `apexRecord`/`apexPursuits`/`apexFurnaceEta(cultPerSec, expReq)`/`endgame.daoSource` | 读数同源 |
| 18 | 数值格式化 | `utils/format.ts` | `formatRate`/`formatPercent`/`formatDuration`/`formatCountdown` | 边界 **D20-8** |

### 164.2 真缺陷（D20-1 … D20-6）与边界（D20-7、D20-8）

- **D20-1 满级修为条与阶段不同源（真缺陷，先报 Lead）。** `advanceRealm()` 在进入末境时 `exp = subClamp(exp, spent)`；若刚修满末层需求就突破到「混沌道祖·圆满」，`exp` 归 0、`expFull=false`，而 `atMaxRealm=true`（`player.ts:305-311`）。`cultivationStageOf`（`cultivationStage.ts:47-72`）只在 `expFull` 分支里看 `atMaxRealm`，于是同屏：卷首「吐纳中 · 修为正按此刻行速持续入账」，修为条 `0 / 1.10e20`、进度 `0`、`刚起步 · 约 21天5小时`，详情「还需 … / 预计 约 21天5小时 / 按 60.05兆/秒 累积」；而 `routeCultGain` 每拍把修为入炉（exp 不变），且该格同时显示「大道熔真 · 余修尽数入炉」。若 `expFull` 被丹/事件顶满，详情 hint 又印「已至圆满,可尝试突破」（满级不能突破）；积余行仍承诺「突破时随境界带走,不白攒」。
- **D20-2 满级修为仍有多条路径绕过 `routeCultGain`（真缺陷，D5 同类；基线实测，收尾时工作区已见并发改为 `routeCultGain`）。收尾复验：满级服聚气散后 `exp` 不变、`daoSource` 仍 0（余数累积中，非立即出枚），熔真已生效；但 `pillService.ts:112/116` 回执仍印「修为 +N」而实际不进修为，属并发修复后的文案残留（已另报 Lead）。** `pillService.ts:110/114`（expSecs/expFixed 修为丹）、`earlyGameService.ts:502`（洞府巡游 exp 选项）、`suppress.ts:473`（镇压道韵修为）直接 `player.gainExp`。满级实测：聚气散 +30 只涨 `exp`，玄元丹 +5.40e16 只涨 `exp`，`daoSource` 仍 0；快捷栏仍标「服用」。
- **D20-3 卷首「本境」格重复「圆满」（真缺陷，文案）。** `CultivationView.vue:68` 用 `` `${player.subName} · 圆满` ``，而末层 `subName` 即「圆满」→「圆满 · 圆满」。
- **D20-4 灵气详情谎报消耗方（真缺陷，文案）。** `CultivationView.vue:784` 注释与 `:817` 注称「突破、疗伤与炼丹会消耗它」；全仓耗 qi 只有突破、引气静养、面壁，`craftPill` 不触碰 `resources.qi`（探针 1000→1000）。满级时该句仍写「突破…会消耗它」，而满级已不能突破。
- **D20-5 满级灵气充盈口径自相矛盾（真缺陷）。** 卷首 `atMaxRealm` 时改口「满溢炼作道源/未存满」并注释「充盈 +15% 对满级无意义」；但 `statsCalc` 的 `qiRich` 不按满级关闭，满级过充盈线 `cultPerSec` 仍 ×1.14（探针 60.05兆→68.63兆/秒，`apexFurnaceEta` 28分→24分），正文灵气条仍显示「灵气充盈 —— 修炼速度 +15%」。结算里该加成生效于熔真产量，卷首却把它藏掉。
- **D20-6 闭关前瞻绕过修炼速度软阈值（真缺陷）。** `RetreatCard.vue:158-166` 手写 `(mult + r) / mult`，未走 `statsCalc` 的 `CULT_SPEED_SOFT_CAP_T=5` 折算；探针 daoFruit=250（curMod 4.47）时前瞻 9.1/秒、真实 8.4/秒，虚高 7.46%，「约多收」同步虚高。
- **D20-7（边界）过期未剪的心魔/伤势仍可面壁/静养。** `faceWall.ts:157` 与 `qiRepair.ts:25` 读原始 `cultivation.buffs` 而非 `activeBuffs`；探针：心魔 `endsAt` 过期 100s 未 prune → `hasHeartDemon()=true`、`faceWallView.canFace=true`、报酬 `enlighten_cult`（缓档），付 56 灵气清一条已过期心魔并得 buff。阶段判定却用 `cultivation.hasBuff("injury")`（activeBuffs），同屏可自相矛盾。与第 75 节只读页同类。
- **D20-8（边界）`formatRate` 非有限值静默「0/秒」。** `formatGN(Infinity|NaN)` 经 `gn()` 归零输出 `0`，`formatRate` 得「0/秒」，与 `formatPercent` 的「--」、`formatDuration` 的「--」不一致。`heartDemonSpan`（`faceWall.ts:167-172`）用 `Date.now()` 而非 `gameNow()`，暂停时心魔倒计时照走（既有 B75 类）。

### 164.3 误报排除 / 已守复核

- 修为条分子/分母：`exp` + `formatFollowing(expReq, exp)` 同源 `player.expReq`；`expProgress` 与 `ProgressBar` 用 `unitRatio` 脏值归零。
- `cultPerSec` 与「来路」：`baseCultPerSec(major, sub) × max(0.05, 1 + modOf(finalStats.mods, "cultivationSpeed"))`，来源逐条取 `finalStats.breakdown`，与人物页同源。
- 灵气充盈阈值：`player.qiRich` 与视图 `qiRichInfo` 同读 `qiCapValue × QI_RICH_THRESHOLD_RATIO`；`qiFillRatio` 夹 [0,1]；`qiOverCap` 主行只挂「+」精确值进浮层。
- `apexFurnaceEta` 与 `apexCultivationTick` 同读 `APEX_CULT_TO_DAO_RATIO = 1100`，分母同为 `toNum(expReq)`；`expReq <= 0/非有限` 返回空串不印假时长。
- 闭关：时长与加成取自 `buffDef("retreat")`；`startRetreat` 幂等且历练在途拒绝；剩余秒数用 `gameNow()`；出关顿悟概率 `retreatEnlightenChance(major)` 与结算同源（`earlyEventDecay`）；冷却 `enlightenmentCooldownMs(gameNowMs)` 不再乘 1000。
- 引气静养/面壁代价：静养 `ceil(qiCapValue × 0.35)`；面壁 `ceil(静养 × 1.6)` 同源；差额分别现算 `Math.ceil(cost - qi)`；档位 `faceWallRewardFor` 与 `faceWallWithQi` 同源；`FACE_WALL_SHALLOW_RATIO=0.5`。
- 快捷丹 overflow：buff 走 `buffOverflowOf(cultivation.buffs, buffId, now)`，回气走 `qiPillOverflow(resources.qi, qiCapValue, qiPct)`（实收 `qiPillGain`）；`full` 置灰、`partial` 标「续时」。
- 突破卡：`btInfo = breakthroughInfo()` 与 `attemptBreakthrough` 共用同一份；`qiEta` 抽出供首页/突破卡两处共读；到顶 `targetLabel=null`、`tribPlan=null`、`nextTribSummary=null`，满级只渲染 `ApexSeal`。
- `formatDuration` 非法值「--」、整分钟去尾段；`formatPercent` 非有限上溢「--」；`formatCountdown` 补零定宽；`expProgressNote` 两头收口（刚起步/将要圆满）均已有判据。

### 164.4 可执行最小复现（临时探针，已删）

```ts
// P20-1 满级刚破入末境：expFull=false、阶段「吐纳中」、修为条仍报 ETA
resetPinia(); resetApexCultRemainder();
const player = usePlayerStore();
player.major = MAX_MAJOR; player.sub = SUB_LEVELS - 2;
player.exp = expRequirement(MAX_MAJOR, SUB_LEVELS - 2);
player.advanceRealm();
expect(player.atMaxRealm).toBe(true);
expect(player.expFull).toBe(false);
const bt = breakthroughInfo();
expect(bt.reason).toBe("已至大道尽头");
expect(cultivationStageOf({ expFull: player.expFull, breakthroughReady: bt.ready,
  breakthroughReason: bt.reason, atMaxRealm: true, retreating: false, injured: false }).key)
  .toBe("flow"); // "吐纳中"
// 修为条 ETA 仍为 "约 21天5小时"；routeCultGain({m:cultPerSec,e:0}) 后 exp 不变、daoSource 仍 0
```

```ts
// P20-2 卷首本境格重复：subName 已是「圆满」
player.major = 0; player.sub = SUB_LEVELS - 1;
player.exp = expRequirement(0, SUB_LEVELS - 1);
expect(player.subName).toBe("圆满"); expect(player.expFull).toBe(true);
expect(`${player.subName} · 圆满`).toBe("圆满 · 圆满");

// P20-3 满级服修为丹不走熔真
const inv = useInventoryStore(); inv.addPill("p_jvqidan", 1);
expect(usePill("p_jvqidan")).toBe(true);
expect(useEndgameStore().daoSource).toBe(0); // exp 增加、道源 0

// P20-4 炼丹不耗灵气
resources.setQi(123456, player.qiCapValue); craftPill("p_huichun");
expect(resources.qi).toBe(123456);

// P20-5 闭关前瞻漏软阈值：daoFruit=250，curMod≈4.4678
const mult = 1 + modOf(player.finalStats.mods, "cultivationSpeed");
const forecast = player.cultPerSec * (mult + 1.5) / mult; // 9.1/秒
useCultivationStore().addBuff("retreat", Date.now());
expect(forecast).toBeGreaterThan(player.cultPerSec); // 真实 8.4/秒，虚高 7.46%

// P20-6 满级过充盈线仍 ×1.14：60.05兆 → 68.63兆/秒，apex ETA 28分→24分
resources.qi = 0; const low = player.cultPerSec;
resources.qi = player.qiCapValue; expect(player.cultPerSec / low)
  .toBeCloseTo(1.142857, 5);

// P20-7 过期未剪的心魔仍可面壁：endsAt 已过 100s，hasHeartDemon()=true、canFace=true、缓档
cultivation.addBuff("curse_xinmo", Date.now() - 700_000);
expect(hasHeartDemon()).toBe(true);
expect(faceWallView({ hasHeartDemon: hasHeartDemon(),
  qi: faceWallCost(), cost: faceWallCost() }).canFace).toBe(true);
```

### 164.5 运行结果与范围证据

- 基线：`git rev-parse --short HEAD` → `3d329f10`；`git status --short` 起初为空，结束时见本报告与并发修复 `core/{pillService,earlyGameService,suppress}.ts`（非本人改动）；临时探针已删。
- 临时探针（已删）：首轮 5 passed / 2 failed（两处断言阈值是我探针写错：`curMod` 2.88 未让「加成 +1.5」跨过软阈 5.0；充盈比实为 1.20/1.05=1.142857 而非 1.15），修正探针阈值后 **7 passed**；探针已删，未留任何临时文件。
- 相关既有 spec（全绿）：16 files / 165 tests passed —— `core/{apexCultivation 23, apexEtaVisibility 5, cultivationStage 5, qiRepair 5, faceWall 5, retreatEnlightenment 5, enlightenCooldown 7, pillService 17, pillBatch 14, statBreakdown 8}`、`ui/{cultivationDesk 9, expProgressNote 7, quickPillQuality 3, apexDesk 16, rateUnit 2}`、`utils/format 34`；另 `ui/expBankedCarries 3`、`core/fuzz/pillOverflowFuzz 5` 全绿（共 18 files / 173 tests）。
- 类型检查：`vp run type-check`（`vue-tsc -b`）→ 退出码 0。
- 未做：按只读纪律未起 dev server、未跑真浏览器 `layout-check`/`ui-smoke`/全量 `vp run verify`；本轮数值缺陷由真 Pinia/纯函数探针复现，视觉字样（D20-3）由模板 + `subName` 真值确认。

### 164.6 判据建议与遗留

1. **D20-1**：`cultivationStageOf` 在 `atMaxRealm` 优先于 `expFull`（或 `CultivationView` 的 exp/ETA 区按 `atMaxRealm` 改口为「熔真中」）；修为详情在满级时把「还需/预计/按 X/秒 累积」换成熔真口径，删除「可尝试突破」与「突破时随境界带走」；补真 Pinia 判据：末境圆满（刚破入、exp=0）+ `atMaxRealm=true` 时阶段不为 flow、不出现「可尝试突破」。
2. **D20-2**：`pillService` 两处、`earlyGameService.chooseCaveOption`、`suppress.ts` 统一换 `routeCultGain`（或给满级修为丹改口并禁服）；补判据：满级服 expSecs/expFixed 丹、巡游 exp、镇压修为只进道源不进 exp；同时修正 `layeringAudit` 基线。
3. **D20-3**：`expFull` 时不再拼「 · 圆满」（满层已含「圆满」）→ `` `{{ player.subName }}` `` 或满层单独「修为圆满」；补模板/纯函数判据。
4. **D20-4**：删去「炼丹会消耗它」（注释同步），满级时不再提「突破」；或若设计确要炼丹耗灵气则补结算。
5. **D20-5**：先定产品口径——若满级充盈仍给熔真 +15%，卷首满级不该藏起它、注释「毫无意义」须改；若要关闭，`statsCalc.qiRich` 需读 atMaxRealm/传入开关，补满级 `cultPerSec` 判据。
6. **D20-6**：`RetreatCard` 前瞻改为直接调 `computeFinalStats`（把 retreat mods 并入再取 cultPerSec），或抽 `cultSpeedMultAfter(mods, extra)` 与 `statsCalc` 同一软阈公式；补软阈夹具判据。
7. **D20-7/8**：`hasHeartDemon`/`isInjured` 改读 `activeBuffs`（或传入 now 判 `endsAt > gameNow()`）；`heartDemonSpan` 用 `gameNow()`；`formatRate` 对非有限值给「--/秒」或「--」。均交 Lead 裁决，未改产品源码、未提交 git。

## 一百六十五、第二十一轮 UI 同源审计：地界志与本世山河链

本轮只读审计：审计开始 HEAD 为 `8f5ac914`，本人未改任何产品源码、未提交 git，本人写入仅本追加节（临时探针已删）。收尾时工作区仅本文件改动，类型检查时无并发产品改动。

范围：`src/views/MortalWorldView.vue`、`src/views/AdventureView.vue`（行旅条/地界卡/出行窗接线）、`src/components/world/{MortalWorldRibbon,WorldAtlas,MortalRouteMap}.vue`、`src/ui/worldDesk.ts`、`src/stores/{adventure,player}.ts`、`src/core/{mortalWorldService,mortalWorldGen,mortalIdentity,mortalBias,worldReroll,regionRevival,worldMemory,suppress,exploration,loot,lifeTrialService,mortalWorldShape,engineMemory,recombat-related}.ts`、`src/data/{regions,mutators,lifeTrials}.ts`、`docs/usage.md`（世界记忆/所钟/换界段）。

### 165.1 审计表

| # | 读数/机制 | 位置 | 口径 | 结论 |
| --- | --- | --- | --- | --- |
| 1 | 卷首「地界 / 层级 / 已行」 | `MortalWorldView.vue:26-37`、`ui/worldDesk.ts:20-42` | `view.stages`、`tierRangeText=view.tierText`、`meter.cleared/total`；`stageStatuses=mortalStageStatuses(view.places.map(nodeId), adventure.mortalCleared)` | 三格与山河盘/行旅图同源；**D21-8** 层级取 node tier 而战斗取 `region.tier`；**D21-1** 逆行契时 statuses/meter 反了 |
| 2 | 卷首「此世命数」与注 | `MortalWorldView.vue:55-67`、`mortalWorldService.ts:469` | `ruleText=w.ruleName`；注「只参与成形时的难度校准，不改写历练里的战斗」 | 同源；`mortalFateNotInCombat.spec` 守 `explorationRules()` 不并入 `mortalWorld.rules`，生成器 `mortalWorldGen.ts:713` 审计确实消费 `w.rules` |
| 3 | 卷首「此地所钟」 | `MortalWorldView.vue:73-76`、`mortalWorldService.ts:470`、`mortalBias.ts:38-42` | `biasText=biasEffectOf(w.bias)?.label ?? ""`；掉落经 `loot.dropEntriesFor`/`offline.ts` 的 `biasChanceMult` | label 与乘区同源；**D21-5** 灵草渠道在高档 rewardMult 封顶后 +15% 被夹没 |
| 4 | 换界按钮价 / busy / 尚差 / 短差 | `MortalWorldView.vue:364-376`、`core/worldReroll.ts:58-64` | `worldRerollQuote(daoFruit, sessionActive)` → `cost/shortfall/blockedBy`；`rerollWorldByFruit` 同读 | 价目（15/0.15 随余额）、短差、busy 与结算同源；确认框「耗 X · 换完剩 Y · 本世路线进度清零」与 `setMortalWorld` 的 `mortalCleared=[]` 一致 |
| 5 | 换界清进度对「已靖 / 旧链 / 复聚」 | `stores/adventure.ts:330-345`、`core/exploration.ts:584-598` | `setMortalWorld` 只清 `mortalCleared`、`regionWins`；`cleared/clearedAt/unlocked/revived/suppressedRegions` 不动 | **D21-2** 真缺陷（见下） |
| 6 | 路线阶段 `mortalStageStatuses` | `mortalWorldService.ts:204-217` | 按 `clearedPrefixLength(nodeIds, clearedIds)` 算 current/blocked/waitsFor | **D21-1** 不读 `routeOrderOf`，逆行契时 current/waitsFor 全指反；正常顺行正确且与 `canEnterNode` 前缀同源 |
| 7 | 当前段 / 旧路可往 | `MortalWorldView.vue:196-210,485-495`、`mortalWorldService.ts:265-287` | 状态读 `stageStatuses`；可出发读 `canDepart=canEnterRegion`；`须先通`读 pauses waitsFor | 顺行时同源；**D21-1** 逆行 statuses 与可出发谓词相反；**D21-7** `canDepart` 未排除 suppressed |
| 8 | 准入与「需先击败…」 | `mortalWorldService.ts:265-287`、`AdventureView.vue:501-506,562-564` | `canEnterRegion` = 路线节点 `canEnterNode` ∪ 旧链 `unlocked`；`entryBlockReason` 路线内给「眼下该往」；旧链兜底「需先击败 X 之主」 | 顺行同源；旧链兜底带 `!row.suppressed` 守卫；逆行同 D21-1 |
| 9 | 镇压资格 | `core/suppress.ts:157-227`、`AdventureView.vue:511-560` | `suppressionProgress(regionStats[rid])` 与 `checkSuppression` 同读 `SUPPRESS_THRESHOLDS`；三行进度由 `row.progress` 算 | 同源（20 胜/均 3 回合/均 10% 受伤）；资格令本世永久、转世清空并有一句解释 |
| 10 | 镇压收益行与开关 | `core/suppress.ts:219-258`、`AdventureView.vue:388-435,1443-1455` | `suppressRateLine(rid, recall.prosperity)` 与结算同读 `suppressRateFor`/`prosperityYieldMult` | 同源；`suppressRateLine` 物产 `Math.round` 与结算 `floor` 取整差（既有 §51.2 遗留） |
| 11 | 镇压道韵 / 任期运气 | `core/suppress.ts:47-112,434-560`、`AdventureView.vue:393-406` | 结算按 `suppressionExpRate(在镇区数)`（每区 8% 封顶 40%）与 `suppressionTenureSpans`（每满日 +0.1 封顶 0.8） | 结算已实现；**界面未披露**：镇压收益行只报灵石/物产/已守时长，不报道韵修为与装备运气（对方是「让看不见的机制可见」纪律的盲点，登记作边界 O1） |
| 12 | 复聚倒计时 / 已守 | `AdventureView.vue:1481-1491`、`core/worldMemory.ts:58-64`、`core/regionRevival.ts:62-85` | UI `hoursUntilRevive(suppressedSince, now)`；结算 `regionRevivedAt` 由 `regionTouchedAt(lastUpdateAt, suppressedSince, clearedAt)` 取最晚 | **D21-3** 真缺陷（见下）；已守时长 `heldText` 也只读 `suppressedSince`，与兴衰的 `since` 同源 |
| 13 | 世界记忆兴衰徽标 / 速率 | `AdventureView.vue:349-359,1304-1337,1464-1466` | `regionRows.recall = regionRecallFor(r.id, player)` 默认 `now=Date.now()` 写在 computed 里；`rateText` 用该 `recall` | **D21-4** 真缺陷（见下）；`deriveProsperity` 与 `prosperityYieldMult` 本身同源 |
| 14 | 世界记忆文档口径 | `docs/usage.md:175-181`、`core/worldMemory.ts:75-106`、`node_modules/wanxiang-engine/src/memory.ts` | 文档「初始混乱…胜场升稳定/繁盛…约 72 小时回落」；实现 `eligible=hasSuppressed`，未镇压恒 chaos，回落 48h | **D21-6** 真缺陷（文档↔代码） |
| 15 | 地界志 → 历练跳转 | `MortalWorldView.vue:503-505`、`AdventureView.vue:1263-1267` | `router.push({ path:"/adventure", query:{ go: regionId } })`；历练页 `modeTarget = regionDef(go)` 后 `router.replace("/adventure")` | 参数与消费点一致；`go` 是区域 id，历练页按 `regionDef` 解析并直接开模式窗（D19-3 的 `world=` 参数另路走 `canEnterRegion && !suppressed`，与本路的 `go` 不同，见 D21-7） |
| 16 | 历练页可见行 | `AdventureView.vue:1353-1374`、`mortalWorldService.ts:235-243` | `visibleRegionRows(regionRows, pinned=[currentRouteRegionId, 首个 canEnter])`；当前段与首个可行动段为钉子 | 同源；行旅条 `MortalWorldRibbon` 的 `clearedCount` 与 `MortalWorldView` 的 `meter.cleared` 都来自同一 `mortalStageStatuses`（因此同受 D21-1 影响） |
| 17 | 地界志按第一段地形画山/图标 | `MortalWorldView.vue:416-419`、`AdventureView.vue:1070` | `view.places[0].regionId → regionDef().icon`；历练页 `worldOverview.places[0]` | 同源（顺行时首段是起点；逆行时「第一段」仍是 chain[0]，不是实际起点的 chain 末段，随 D21-1） |

### 165.2 真缺陷与边界（D21-1 … D21-8）

- **D21-1 逆行契（reverseRoute）与本世路线阶段/推进/存档三处不同源（真缺陷，先已报 Lead）。**
  `mortalStageStatuses`（`mortalWorldService.ts:204`）不读 `routeOrderOf`，按 chain 原序算前缀：签逆行契后 `canEnterNode(last)=true`，但 statuses 把 `chain[0]` 报 `current`、末段报 `blocked + waitsFor` → 地界志的「眼下可往 / 须先通『X』」指向反了，`worldDeskMeter` 的 `cleared=0`、当前名仍是 `chain[0]`，而实际已通 2 个节点。`advanceRoute`（`:295-305`）用 `chain[i+1]` 报「此世前路已明——X」，逆行时下一段应是 `chain[i-1]`：探针 seed 4242 报「鸿蒙裂隙」，应「昆仑雪岭」。读档 `restoreMortalCleared`（`mortalWorldShape.ts:162-171`）只保留 chain 原序连续前缀；逆行进度从 chain 末段起算，刷新/读档后整条进度被清空（探针 `restoreMortalCleared([last], w) === []`）。`canEnterNode` 用了 `routeOrderOf`，所以「准入对、界面/推进/存档错」，同屏两本账。
- **D21-2 换一方天地只清 `mortalCleared/regionWins`，不清 `cleared/clearedAt/unlocked/revived`（真缺陷）。** `setMortalWorld`（`stores/adventure.ts:330-345`）清路线进度，但旧 `adventure.cleared` 留着。探针：换界后旧已靖区域仍在 `cleared`；新世界若含同一 `fromId`，`winsUntilRegionBoss(…, cleared=true)=null`（首领永不再出）且 `clearRegionAndUnlockNext` 的 `markCleared` 因已靖提前 return、`advanceRoute` 不跑 → 新路线 `mortalCleared` 永远停在 0，卡在该段。按钮下「换界即换路：已走的本世路线会清零」「走过的地界要重新走」与事实不符。
- **D21-3 复聚倒计时与结算钟不同源（真缺陷）。** UI `hoursUntilRevive(suppressedSince, now)`（`worldMemory.ts:58`、`AdventureView.vue:1482`），但结算 `settleRegionRevivals` 用 `regionTouchedAt(lastUpdateAt, suppressedSince, clearedAt)` 取最晚。探针：t0 镇压、t0+60h 又在此战斗，t0+71h 时 UI 显示「1 时后复聚」，真实 deadline 是 t0+132h（`settleRegionRevivals(t0+71h)=[]`、仍镇压）。倒计时归零后 UI 仍印「0 时后复聚」且不会复聚（`reviveNow` 归 0 时文案 `0 时后复聚` 也不收口）。
- **D21-4 `regionRows` 的兴衰 `recall` 在 computed 里读墙钟，不随 `now` 更新（真缺陷/边界）。** `regionRows`（`AdventureView.vue:1304-1337`）调 `regionRecallFor(r.id, player)`（默认 `now=Date.now()`），computed 无响应依赖；`useNow` 每秒跳只驱动 `reviveNow`/`heldText`，不重算 `recall`/`rateText`/繁盛徽标。探针：`computed(() => regionRecallFor(...))` 在 t0 缓存 chaos，时钟推进 7h 后仍返回 chaos，而新调用为 stable；界面速率仍 `180灵石/时`（旧），结算按 stable `189`。
- **D21-5 所钟「灵草掉落 +15%」在高档模式被钳没（边界，copy↔settlement）。** `dropEntriesFor` 的灵草 `chance` 在进判定前被钳到 1；长线云游 `rewardMult=2.4` 时 `0.5×2.4=1.2`、带所钟 `0.5×2.4×1.15=1.38` 均钳成 1 → `expectedMaterialsPerBattle` 对照 base 3.7 / bias 3.7（0 增益）；涉险 ×1.9 时 0.95→1.0925 实得仅 +5.3%。世界页「此地所钟 灵草掉落 +15%」无条件宣称，未说高档封顶。
- **D21-6 `docs/usage.md:175-181` 世界记忆口径与实现不符（真缺陷，文档↔代码）。** 文档「初始混乱，守一段时间或打出足够胜场升稳定/繁盛；久不来约 72 小时回落到混乱」；实现 `deriveProsperity`（`worldMemory.ts:75`）`eligible=hasSuppressed`：未镇压区域胜场再多也恒 chaos（探针 80 胜 → chaos）；回落阈值 `DECAY_HOURS=48h` 不是 72h。库 `memory.ts` 文件头与 `worldMemory.spec` 注释都写明资格=镇压过，故是手册写错。
- **D21-7 地界志「出发」可绕开镇压态，与历练页无出发键不一致（边界，待裁定）。** `MortalWorldView.canDepart = canEnterRegion`（不排除 suppressed），`depart` → `/adventure?go=` → `modeTarget=r` 打开模式窗；探针 `startExploration(已镇压区域)` 返回 true（`exploration.ts:106` 无 suppressed 检查；同函数 `:190` 反而有「重访已镇压之地」凭吊）。而历练页该卡 `v-if="row.canEnter && !row.suppressed"` 无出发键。走地界志能进军且期间继续领镇压收益。请 Lead 裁定：允许重访则补正经入口并统一文案，或世界页 `canDepart` 也排除 suppressed。
- **D21-8 地界志卷首「层级」读路线节点 tier，战斗/掉落/镇压读 `region.tier`（边界，需口径）。** `worldView.tierText`（`mortalWorldService.ts:472`）取 `chain[].tier`（骨架层级）；`exploration.runBattle`/`loot.afterWin`/`suppress.suppressRateFor` 都取 `region.tier`。探针 seed 7919 首段寒潭幽窟 `node.tier=3`、`region.tier=4`，世界页「层级 3–17」而实际战斗用 4；偏差上限 `REGION_NAME_TIER_BAND=3`。若「层级」是玩家选地依据，两处应同源（或明示其为骨架层级）。

### 165.3 误报排除 / 已守复核

- 卷首三格/山河盘/行旅图/路线标题都经同一 `worldView` + `mortalStageStatuses` + `worldDeskMeter` 翻译；`worldDesk.spec` 与 `uiLayering.spec` 守结构（**顺行时**完全同源；D21-1 出在 stageOrder 这一维）。
- 换界价目/短差/busy：`worldRerollQuote` 与 `rerollWorldByFruit` 同源；`worldReroll.spec` 17 条覆盖定价、短差、busy、先掷后扣、失败不扣、不涨战力。
- 所钟：`biasEffectOf().label` 与 `biasChanceMult` 同表（`BIAS_EFFECTS`）；`biasChanceMult` 经 `afterWin`/`dropEntriesFor`/`offline` 五渠道接入；`mortalBias.spec` 覆盖。D21-5 是判定前 `clamp` 与「+15%」宣词之间的口径，不是表不同源。
- 命数：`ruleName` 取 `MUTATORS`，`worldIdentity` 主题映射与 `MUTATORS` 集合相等由 `mortalIdentity.spec` 守；`explorationRules()` 只并道途/逆旅契、`mortalFateNotInCombat.spec` 反向守，生成器审计确实消费 `w.rules`。卷首注与实现一致。
- 路线准入：`canEnterRegion` 用 `canEnterNode`（含 `routeOrderOf`）∪ `unlocked`；`startExploration` 与界面共用；`mortalRouteAccess.spec` 覆盖新号/旧档/换界/可见行；顺行时 `mortalStageStatuses` 连续前缀与 `canEnterNode` 一致。
- 镇压资格：`suppressionProgress` 与 `checkSuppression` 共用 `SUPPRESS_THRESHOLDS`；`AdventureView` 三项进度与按钮同源；转世清空与「本世尚未取得资格令」一句由 `adventureWiring.spec` 守。
- 镇压收益：`suppressRateLine` 与结算 `settleSuppressedRegions` 同读 `suppressRateFor`/`prosperityYieldMult`；物产取整差已在 §51.2 登记。
- 妖气复聚：`isRegionRevived` 与 `settleRegionRevivals` 同读 `regionTouchedAt`（**结算侧一致**）；D21-3 是 UI 倒计时只用了 `suppressedSince`。
- 地界志 → 历练 `go` 参数：`regionDef(go)` 存在即开窗，与 `regionRows` 的 `canEnter` 无直接门禁（见 D21-7，但那是视图前门的问题，不是查询参数写错）；`world=` 参数（D19-3 已修）另走 `canEnterRegion && !suppressed` 并带「尚未行至」toast。
- 前尘山河：`worldHistoryRows` 逐条走 `worldView`；`mortalWorldResilience.spec` 守。
- `suppressionTenureSpans`/`suppressionEquipmentLuck`/`suppressionExpRate` 与离线时间线：`suppress.spec`、`offlineTimelineLaws.spec`、`suppressTenureLuckResidual.spec` 全绿，结算侧同源（仅界面未披露，见 O1）。

### 165.4 可执行最小复现（临时探针，已删）

```ts
// P21-1 逆行契：阶段/推进/存档三处不同源（真 Pinia + 纯函数）
resetPinia();
const adv = useAdventureStore(); const player = usePlayerStore();
const w = generateMortalWorld(4242);
adv.setMortalWorld(w); adv.mortalCleared = [];
player.reincarnation.daoFruit = 999;
expect(signLifeTrial("tr_nixing")).toBe(true);
const ids = w.chain.map((p) => p.nodeId);
adv.markNodeCleared(ids.at(-1)!);                    // 逆行起点
expect(canEnterNode(ids.at(-1)!)).toBe(true);
expect(mortalStageStatuses(ids, adv.mortalCleared)[0]!.state).toBe("current"); // ← 反了
expect(mortalStageStatuses(ids, adv.mortalCleared).at(-1)!.state).toBe("blocked");
expect(restoreMortalCleared([ids.at(-1)!], w)).toEqual([]); // ← 读档清空逆行进度
adv.mortalCleared = [];
expect(advanceRoute(w.chain.at(-2)!.fromId)).toBe(w.chain.at(-1)!.name); // ← 应报 chain[n-3]
```

```ts
// P21-2 换界后旧 cleared 保留 → 新路线首领永不再出 / 推进卡死
player.reincarnation.daoFruit = 1000;
const w1 = generateMortalWorld(12345); adv.setMortalWorld(w1);
const last = w1.chain.at(-1)!; adv.markCleared(last.fromId);
expect(rerollWorldByFruit({ daoFruit: 1000, spendFruit: (n) => player.spendDaoFruit(n),
  reroll: () => w1, commit: (next) => adv.setMortalWorld(next), sessionActive: false })).toBe("ok");
expect(adv.cleared).toContain(last.fromId);          // ← 旧已靖没清
// 若新世界同 fromId：winsUntilRegionBoss(0, true) === null；clearRegionAndUnlockNext 早退，mortalCleared 仍 []
adv.mortalCleared = [];
adv.mortalWorld = { ...adv.mortalWorld!, chain: w1.chain }; // 同 fromId 对照
clearRegionAndUnlockNext(last.fromId);
expect(adv.mortalCleared).toEqual([]);               // ← 推进卡死
```

```ts
// P21-3 复聚倒计时只读 suppressedSince，结算读 touchedAt=max
const t0 = 1_700_000_000_000; vi.spyOn(Date, "now").mockReturnValue(t0 + 71 * 3600_000);
adv.cleared = ["qingyun"]; adv.clearedAt = { qingyun: t0 };
player.suppressedRegions = ["qingyun"]; player.suppressedSince = { qingyun: t0 };
player.regionStats = { qingyun: { totalFights: 20, avgRounds: 2, avgDamageTakenPct: 0.02,
  consecutiveWins: 20, lastUpdateAt: t0 + 60 * 3600_000 } };
expect(hoursUntilRevive(player.suppressedSince.qingyun, t0 + 71 * 3600_000)).toBeCloseTo(1, 6);
expect(settleRegionRevivals(t0 + 71 * 3600_000)).toEqual([]); // 真实 deadline 是 t0+132h
expect(player.suppressedRegions).toContain("qingyun");
```

```ts
// P21-4 兴衰 recall 写在 computed 里读 Date.now()，时钟推进不更新
vi.spyOn(Date, "now").mockReturnValue(t0);
player.suppressedRegions = ["qingyun"]; player.suppressedSince = { qingyun: t0 }; player.regionStats = {};
const rec = computed(() => regionRecallFor("qingyun", player));
expect(rec.value.prosperity).toBe("chaos");
vi.spyOn(Date, "now").mockReturnValue(t0 + 7 * 3600_000);
expect(rec.value.prosperity).toBe("chaos");          // ← 缓存旧值
expect(regionRecallFor("qingyun", player, t0 + 7 * 3600_000).prosperity).toBe("stable");
expect(suppressRateLine("qingyun", rec.value.prosperity)).toBe("180灵石/时 · 玄铁3/时"); // 结算为 189
```

```ts
// P21-5 所钟灵草 +15% 在长线云游被钳没
const base = expectedMaterialsPerBattle({ mods: {}, rewardMult: 2.4, isBoss: false, luck: 0 });
const bias = expectedMaterialsPerBattle({ bias: "草木丰饶", mods: {}, rewardMult: 2.4, isBoss: false, luck: 0 });
expect(bias).toBe(base); // 3.7 === 3.7
```

```ts
// P21-6 usage.md 世界记忆口径 vs 实现
expect(deriveProsperity({ totalWins: 80, hasSuppressed: false, lastActivityAt: Date.now(), now: Date.now() }).prosperity).toBe("chaos");
// 文档：胜场足够升稳定/繁盛；实现：未镇压（无资格）恒 chaos
expect(DECAY_HOURS).toBe(48); // 文档写约 72 小时回落
```

```ts
// P21-7 地界志出发绕开镇压态；P21-8 node tier vs region.tier
player.initCharacter("测试", { roots: [] } as never);
const w = generateMortalWorld(500); adv.setMortalWorld(w);
const p = w.chain[0]!; adv.unlocked = [p.fromId];
player.markSuppressQualified(p.fromId); player.suppressRegion(p.fromId);
expect(canEnterRegion(p.fromId)).toBe(true);          // 世界页 canDepart 不看 suppressed
expect(startExploration(p.fromId, "normal")).toBe(true); // 已镇压区域仍可开始历练
// seed 7919：chain[0] 寒潭幽窟 node.tier=3、region.tier=4，worldView.tierText = "层级 3–17"
expect(generateMortalWorld(7919).chain[0]!.tier).toBe(3);
expect(regionDef("hantan")!.tier).toBe(4);
```

### 165.5 运行结果与范围证据

- 基线：`git rev-parse --short HEAD` → `8f5ac914`；`git status --short` 起初为空（本轮只追加本文件）。
- 临时探针（已删）：两份探针分别 7 passed / 4 passed；断言为上述数值与状态，非空转。
- 相关既有 spec（全绿）：11 files / 202 tests passed —— `core/{mortalRouteAccess,worldSemantics,worldReroll,mortalFateNotInCombat,regionRevival,mortalBias,worldMemory,lifeTrialService,mortalWorldResilience,suppress}.spec.ts`、`ui/worldDesk.spec`（勿写错成 core 同名路径）。另有 `src/ui/adventureWiring.spec.ts` 等既有结构判据未改动。
- 类型检查：`vp run type-check`（`vue-tsc -b`）→ 退出码 0。
- 未做：按只读纪律未起 dev server、未跑真浏览器 `layout-check`/`ui-smoke`/全量 `vp test`；缺陷由真 Pinia/纯函数探针复现，模板层不一致（D21-1 文案指向、D21-4 界面速率、D21-7 出发键）由模板 + 真值确认。

### 165.6 判据建议与遗留

1. **D21-1**：`mortalStageStatuses` 增可选 `order: readonly string[]`（由调用方传 `routeOrderOf(ids)`）或内部读同一 `routeOrderOf`，使 statuses 与 `canEnterNode` 共用顺序；`advanceRoute` 用 `routeOrderOf` 找相邻节点；`restoreMortalCleared` 同样按 `routeOrderOf` 取连续前缀（把 `activeLifeTrial` 纳入 restore 或改为两向可接受）；补真 Pinia 判据：签逆行契后首通末段 → statuses 首段不是 current、读档不丢进度、`advanceRoute` 报 `chain[n-3]`。
2. **D21-2**：换界/转世清本世进度时是否连 `cleared/clearedAt/revived` 一起清，先定产品口径——若「换界即换路、走过的地界要重新走」为真，`setMortalWorld` 应清 `cleared/clearedAt/revived`（并同步 `unlocked` 至新世界旧链语义）；若只清路线，需改文案并修 `clearRegionAndUnlockNext` 的已靖早退（`advanceRoute` 不应被 `markCleared` 早退吞掉）。补判据：换界后旧 `cleared` 不阻塞新路线推进、新世界同 fromId 首领按未靖重出。
3. **D21-3**：UI 倒计时改与结算同源（用 `regionReviveAt` / `regionTouchedAt` 取最晚，而非只 `suppressedSince`）；补判据：战斗后 `lastUpdateAt` 晚于 `suppressedSince` 时 `hoursUntilRevive` == 真实 deadline 剩余；归零时文案收口。
4. **D21-4**：`regionRecallFor` 的 `now` 接到响应式 `now`（把 `now.value` 显式传入，或在 `useNow` 驱动下重算 `regionRows` 的 recall 部分）；把 recall/rateText 拆出大 computed 以免整表重算；补判据：时钟推进后 `recall.prosperity` 与 `rateText` 跟随。
5. **D21-5**：所钟提示说明「已到本趟上限时该渠道加成为 0」，或把灵草判定改为先乘 bias 再 cap？——涉及平衡口径，交 Lead/GM 裁决；补判据：`expectedMaterialsPerBattle` 在 rewardMult 2.4 时 bias 与 base 相等（记录为已知封顶）。
6. **D21-6**：修 `docs/usage.md:175-181` 为「未镇压的区域恒为混乱；镇压中按守土 6/24 小时或胜场 30/80 升稳定/繁盛；48 小时无往来（或 72 小时复聚）回落」。删去「胜场升稳定」的通用口径并写明资格=镇压过。
7. **D21-7**：定夺：允许重访已镇压地界 → 历练页也保留出发入口（或世界页 → 历练同样给入口并标明「重访仍领镇压收益」）；不允许 → `canDepart` 也 `&& !suppressed`，并在世界页锁理由写明「镇压收益中，停取后可往」。补判据：两入口对同一地界给出同一个准入答案（与 `mortalRouteAccess.spec` 的界面↔守卫一致同形）。
8. **D21-8**：定口径：地界志「层级」若指骨架档，则注明与战斗层级不同；若指实际战斗层级，应读 `region.tier`（或让战斗/掉落读 node.tier）。补判据：`worldView.tierText` 与 `makeEnemySnap` 所用 tier 在一个样本地界上同值（或明确分字段）。
9. **O1 界面未披露镇守道韵/任期运气**：`AdventureView.vue` 镇压收益行只报 `suppressRateLine`/`已守`/复聚倒计时，未报「每区 +8% 道韵修为（封顶 40%）」「镇满一日装备运气 +0.1（封顶 0.8）」「0.4 件/时装备」；建议按「让看不见的机制可见」在镇压行或规则注里补读，或登记为有意隐藏（该项未列入 D 编号，仅作观察）。
10. 本轮不改产品源码、不提交 git；D21-1~D21-8 及 O1 均交 Lead 裁决。

## 一百六十六、第二十二轮 UI 同源审计：顶栏 / 底栏 / 玄枢图 / 卷首与导航壳

本轮只读审计：审计开始 HEAD 为 `abc4ca65`，本人未改任何产品源码、未提交 git，本人写入仅本追加节（临时探针已删）。工作区里有一份他人/并发的未跟踪探针，非本轮所写，未触碰（已清理）。

范围：`TopStatusBar.vue`、`BottomNavigation.vue`、`DesktopSpine.vue`、`NavigationAtlas.vue`、`FolioPageHeader.vue`、`ApexBriefing.vue`、`HomeView.vue`（顶部读数/天气/主线/日课/ApexBriefing）、`ui/{navigation,atlas,folioPosition,nextStep,useNextStep}.ts`、`composables/{useNavigationSignals,useRouteTab,useProgressEta,useToday}.ts`、`stores/{player,resources,inventory,quests,endgame,adventure,cultivation}.ts`、`core/{weather,breakthrough,tribulationDecision,progress,apex,firstStep,qiEta,qiRepair,faceWall}.ts`、`router/{index,goBack}.ts`。

### 166.1 审计表

| # | 读数/机制 | 位置 | 口径 | 结论 |
| --- | --- | --- | --- | --- |
| 1 | 顶栏灵石/灵气展示与 aria-label | `TopStatusBar.vue:48-81` | `resources.spiritStone` / `Math.floor(resources.qi)`，`formatGN`/`formatNum`；TapNumber rows 走 `stoneDetailRows`/`qiDetailRows` | 读数同源；用途漏项见 D22-3，灵气 note 缺位见 D22-4 |
| 2 | 顶栏灵气浮层容量/积余/上限/ETA | `TopStatusBar.vue:167-192`；`composables/useProgressEta.ts`；`CultivationView.vue:810-834` | `cap=player.qiCapValue`、`rate=player.qiRegenPerSec`、`isFull=resources.qi>=cap`、`gap=cap-qi`、积余=`floor(qi)-floor(cap)`、上限读 `player.qiBankCapValue`（`cap*QI_BANK_MULT`） | 行列与修炼页一列不差；**D22-4** 顶部没传 `note`，满/封顶话术缺失 |
| 3 | 顶栏灵石用途句 | `TopStatusBar.vue:159-165`；全仓 `spendStone(` 消费点（16 文件 / 18 调用） | hint 列「洞府营造、器坊、丹房、货架与悬赏」；实查 `bountyService.ts`/`stores/bounty.ts` 无 `spendStone`（悬赏只发灵石）；漏收徒/灵脉/秘境/熔炉/突破备药/词条易地/事件失石 | **D22-3** 真缺陷（写了不存在的出口 + 漏真实出口） |
| 4 | 顶栏寿元/年龄与告警 | `TopStatusBar.vue:31-36,194`；`DesktopSpine.vue:18-23`；`utils/format.ts:302-308` | 两处同一 `lifespanPair(player.age, player.lifespanMax)`；告警同读 `LIFESPAN_WARN_RATIO`；`lifespanRatio = max(0,1-age/max)`（`player.ts:512`） | 同源；`lifespanWarning.spec` 守静态与阈值 |
| 5 | 顶栏状态栏占位 | `TopStatusBar.vue:143-197`；`BottomNavigation.vue:7-12`；App/样式流 | 顶部 `statusInset>0 ? px : Capacitor.isNativePlatform()?20:8`；底部 `max(env(safe-area-inset-bottom), navInset)` | 有实测用实测、无实测按平台兜底，注释与实现一致（布局像素未起浏览器） |
| 6 | 顶栏卷册落点与 sequential 标记 | `TopStatusBar.vue:116-138,41-46`；`ui/navigation.ts:438-452`；`ui/folioPosition.ts`；`scripts/layout-check.mjs:15675-15700` | `position = navigationPositionOf(route.name)`；`positionKey = "${sectionIndex+1}-${entryIndex+1}"` 或 `""`；`positionMark=卷N·分卷`、`entryMark=第N册·册名`、未入册读「未名之页／玄枢」 | 与 `navigationPositionOf` 同源；未入册页只有 `welcome/create`（不在册、也不挂顶栏），`positionKey` 空串不外显；layout-check 只读不判 sequential 字段，无第二来源 |
| 7 | 未入册页「未名之页」 | `TopStatusBar.vue:137`；`FolioPageHeader.vue:50`；`NavigationAtlas.vue:68` | 三处兜底同一口径；实际 17 路由全入册，只有 `welcome/create` 未入册且不渲染这三处 | 一致（兜底可达性有限，非缺陷） |
| 8 | 底栏/书脊/玄枢图徽标 | `BottomNavigation.vue:41-84`；`DesktopSpine.vue:80-102`；`NavigationAtlas.vue:409-425`；`composables/useNavigationSignals.ts` | 三处同读 `inventory.newItemCount` 与 `breakthroughInfo().ready`；`atlasEntryCueOf`/`atlasVolumeCuesOf` 同一份；底栏 `aria-current` 交 RouterLink | 同源；既有 B4（离开包才清新货，`onUnmounted` `markInventorySeen`）复现仍在，不重报；**B22-2** 分册搜索结果不挂 cue |
| 9 | 底栏五签 / 书脊十七册 / 当前页 | `BottomNavigation.vue:25-31,102-108`；`DesktopSpine.vue:44-105`；`ui/navigation.ts:240-425`；`App.vue:55-120` | 底栏固定 5 签；书脊遍历 `NAVIGATION_SECTIONS`（5 卷 17 册）；当前页 `route.name===entry.name`；书脊在 `game.started && route.name!=='create' && desktopSpineVisible` | 与导航表同源（`navigation.spec` 守 5 卷 17 册与分册 id）；桌面书脊两个 `/settings` 链接出两个 `aria-current` 为既有观察 |
| 10 | 书脊 colophon 世数 / 册数 / 世界 | `DesktopSpine.vue:131-135` | `player.worldName`、`count>0 ? "{{ count }} 世"`、`NAVIGATION_ENTRIES.length` 册 | **B22-1** 首次转世后报「1 世」与全站当前第 2 世口径不同（count 是已转世次数）；册数 17 与表同源；世界名读 player |
| 11 | 玄枢图寻册命中 | `ui/atlas.ts:71-119`；`NavigationAtlas.vue:248-320,380-390` | `atlasSearchResults` 归一化（NFKC/小写/空白折叠）逐词全命中；先册内分册再整册；分册落 `?tab=encodeURIComponent(id)` | 与 7 页 `useRouteTab` 的章节 id 对齐（`navigation.spec` 守章节 id 集；`atlas.spec` 守周易/交货/天机道果等）；无第二份路由表 |
| 12 | 玄枢图「上次/最近」 | `NavigationAtlas.vue` 全文、`ui/atlas.ts` 全文、`useNavigationSignals.ts` | 全仓检索 `最近|上次|recent|lastVisited|visited` 在导航壳五件与两个 ui 模块零命中 | 设计未承诺「最近访问」；`atlasSectionIdForRoute` 只按当前路由落卷。属误报排除（该功能不存在且无文档承诺） |
| 13 | 玄枢图快捷键 | `ui/atlas.ts:173-187`；`App.vue:onGlobalKeydown`；`NavigationAtlas.vue:44,387-389`；`DesktopSpine.vue:26-41,158-161` | `isAtlasShortcut` Ctrl/⌘+K 非 Alt；输入域/repeat/hasOpenModal 让位；atlas 打开时再按收起；提示 `atlasShortcutHintOf(navigator.platform)` 且只在 `finePointer` 显示 | 同源；既有 D7（书脊粗指针触屏曾摆 Ctrl K）已在工作区修复并有 `finePointer` 门，复跑 `atlas.spec` 绿 |
| 14 | 玄枢图搜索结果描述与当前卷/当前册标记 | `NavigationAtlas.vue:282-288,392-406,452-456`；`ui/atlas.ts:160-171` | 结果副题 `sectionLabel卷 · entry.label`（+「· 分册」）；当前卷 `atlasSectionIdForRoute`；当前册 `isCurrentResult` 核 `route.name===entry.name` 且 `route.query.tab===chapter.id` | 与导航表同源；既有 B5（`/inventory` 搜「装备」，RouterLink 自己带 `aria-current` 而自定义「在」印只认 `?tab=equip`）仍在，不重报；**B22-2** 分册结果不显示「N 新/可破境」章 |
| 15 | 卷首返回文案/读屏名/父页兜底 | `FolioPageHeader.vue:28-36,219-226`；`router/goBack.ts:15-19`；5 页 `back-to/back-label` | 可见 `← backText`，aria 去重「返回返回」；visually backLabel 只在无来路或来路即父页时出现 | 读屏名重复已修；**D22-2** `history.state.back` 与 `router.resolve(...).href` 形状不等，来路即父册时恒写「返回」、backLabel（人物/天界）冷启动才可见，A17-6 形式化模型输入形状与真 router 不符 |
| 16 | 卷首册次 / 分卷 / 册目 / 水印 | `FolioPageHeader.vue:20-25,37-52,251-269`；`ui/folioOrdinal.ts`；`ui/folioIndexRail.ts` | `navigationPositionOf(route.name)` 推出 `positionMark=卷N·分卷`、`folioOrdinal=entryIndex+1` padStart、`folioOrdinalMark=汉字`、`chapterItems` 同卷兄弟、`navigation?.label ?? "未名之页"` | 与顶栏/玄枢图同一 `navigationPositionOf`；`folioPosition.spec` 与 layout-check 册次水印对账已守 |
| 17 | 卷首眉批下一步 | `FolioPageHeader.vue:105-118,229-250`；`ui/useNextStep.ts`；`ui/nextStep.ts` | `useNextStep(()=>route.name)` → `nextStepsOf(currentNextStepInput())` → `nextStepForPageFrom`；跳到 `step.route`；aria 报路由的册名 | 映射全接真 store（`nextStepSources.spec` 守无写死 false）；`endgameReached` 读 `endgame.daoPath`（与设计口径一致，已登记） |
| 18 | 首页顶部读数：身份/境界/寿元/世界 | `HomeView.vue:39-64,104-120`；`stores/player.ts` | `player.worldName/realmName/lifespanRatio/expFull/expProgress`；状态行 `homeStatusText`（`firstStep.ts`） | 同源；修为百分比与境界同一句（`homeRealmOnce.spec` 守） |
| 19 | 首页今日天时 / 效果 / 渡劫倍率 / 明日预告 / 去路 | `HomeView.vue:65-101,629-706`；`core/weather.ts`；`ui/weatherRoutes.ts`；`ui/weatherSky.ts` | `weather=todayWeather(player.major)`；`modsText(weather.mods)`；`tribulationLine` 对 `weather.tribulationMult`；`tomorrowWeather=upcomingWeather(2, player.major)[1]`；`weatherRemainingSec()` 读 `game.totalPlaySec` | 天时/词条/去路同源；**D22-1** 首页渡劫倍率按 `player.major`，渡劫预览/结算按 `targetMajor`，跨界三处不一致；明日预告已改「下一天时」（因按游玩时长翻页）合理 |
| 20 | 首页修为已满 · 灵气不足 ETA | `HomeView.vue:598-626`；`core/qiEta.ts`；`BreakthroughCard.vue:328-336` | `breakthroughInfo().reason === "灵气不足"` 同判；`qiEta(qiCost, resources.qi, player.qiRegenPerSec)` 同函数；`expFull` 同源 | 同源；`qiEta` 共用，无第二算式 |
| 21 | 首页主线进度/赏格/折实层级 | `HomeView.vue:209-245,708-725`；`core/questProgress.ts`；`core/progress.ts` | `currentMainQuestProgress()`；`rewardTextAtTier(mainQuest.reward, mainRewardTier)`，`realm`/`custom realm_M_S` 按完成后 tier 折；日课已成按 `doneTiers` | 同源（第十一轮 D5 已修，`audit11Residual.spec` 与 `homeDesk.spec` 守） |
| 22 | 首页日课进度/赏格/两叠/满级板 | `HomeView.vue:248-398,727-761`；`core/engineDailies.ts`；`core/progress.ts` | `dailyRowsOf(dailyStateOf(quests.daily), quests.counters, apexOfDaily(quests.daily, player.atMaxRealm))`；已做按 `doneTiers ?? playerTier()`；未做 `rewardText`（当前 tier 预览） | 同源；日课换期已 `watch(today)`（第九轮 D2 已修，只读闸在 `rolloverDailyIfNeeded`） |
| 23 | 首页门径「今日天道未做」/洞府读数/天界显现 | `HomeView.vue:410-446,514-545`；`core/dailyChallenge.ts`；`core/endgameService.ts`；`data/buildings.ts` | `dailyPending = major>=WORLD_BREAK_MAJOR && daoPath && todayChallenge(today) && dailyDoneDay!==day`；空闲回调求值；`dongfu.offlineCapHours/builtCount` | 与天界 `CelestialView.daily` 同条件；门径的 `major>=WORLD_BREAK_MAJOR` 与 `endgameUnlocked()` 同一常量（页面准入另论） |
| 24 | 首页 ApexBriefing 读数 | `ApexBriefing.vue`；`core/apex.ts`；`core/identity.ts`；`ApexSeal.vue`；`LegacyView.vue:1667-1680` | 四处同走 `apexRecord({major,sub,life:count+1,marks,milestonesDone})`；`realmLabel` 同源；`marks/PROFILE_MIN_MARKS` 读常量；`gongfaCount=Object.keys(cultivation.learned).length` 与 Legacy `apexDeeds.gongfaLearned` 同源；动作跳 `/cultivation` `/legacy` | 同源；`apexDesk.spec`/`apexBriefingFit.spec` 守落点与长度；仅「未成形」括号与修行页两处措辞有异但同数同门槛 |

### 166.2 真缺陷（D22-1 ~ D22-4）

#### D22-1 首页「今日渡劫 · 雷伤 +N%」按当前境界取天时，预览/结算按目标境界

**位置。** `HomeView.vue:629`（`weather = computed(() => todayWeather(player.major))`）、`:651-653`（`weatherTribulation` 取该 `weather`）、`:82-84`（渲染「今日渡劫 · 雷伤 +N%」）、`ui/weatherRoutes.ts`（去路/警示同按该天时）；对照 `core/breakthrough.ts:324`（`todayWeather(targetMajor).tribulationMult`）、`core/tribulationDecision.ts:695`（`todayWeather(nextMajor).tribulationMult`，`nextMajor=tribulationTargetMajor(player)`）。

**实测（P22-4，真 Pinia）。** `game.totalPlaySec = 172800`（第 2 游戏日）：

```text
todayWeather(8) = leiming  tribulationMult = 1.08
todayWeather(9) = ziqi     tribulationMult = 1
玩家 major=8 / sub=9（渡劫圆满、下一境真仙属仙界）
首页显示「今日渡劫 · 雷伤 +8%」并配雷鸣的「不宜此刻渡劫」；实际这一劫按仙界池取天时，无 ×1.08
```

反过来（`todayWeather(8)=1`、`todayWeather(9)=xianjie 1.1`）首页既不报雷伤加重、也不出警示，玩家以为今日渡劫无碍，结算却按 1.1 多乘伤害。「天时按界面说的乘」与「结算按目标界取池」在跨界三步（8/13/17）分叉。

**影响。** 跨界前最后一个大关的「今日能不能渡」判断被首页误导；同一玩家在修炼页破境卡/渡劫幕（按 `targetMajor`）看到的是另一套天时，两屏打架。`tribulationWeatherParity.spec` 只钉了 `breakthrough.ts` / `tribulationDecision.ts` 两处，没覆盖首页。

**修复建议。** 首页「今日渡劫」那一行（及它的渡劫警示）改按「当前目标境」取天时：若 `player.atMaxRealm` 则无此行；否则 `todayWeather(tribulationTargetMajor(player))`（`tribulationDecision.ts` 导出纯函数）；并把该行的天时名/倍率/是否警示一起读这一份，或整行挂到 `player.isMajorStep` 时才按目标界。补判据：`totalPlaySec=172800, major=8/sub=9` 时首页「今日渡劫」文本与 `todayWeather(tribulationTargetMajor(player)).tribulationMult` 同值（并覆盖反向日）。

#### D22-2 FolioPageHeader `backText` 比较两个形状不同的字段，来路即父册也认不出

**位置。** `FolioPageHeader.vue:219-226`：

```ts
const state = window.history.state as { back?: string | null } | null;
const back = state?.back ?? null;
if (!back) return props.backLabel;
const parentHref = router.resolve({ name: props.backTo }).href;
return back === parentHref ? props.backLabel : "返回";
```

**实测（P22-1，真 `vue-router` 5.4.0 hash 模式）。** 最小浏览器桩下 `createRouter({history:createWebHashHistory()})`，依次 `push home → character → titles`：

```text
history.state.back = "/character"      // createWebHistory 写入的是解析后的 fullPath（无 #）
router.resolve({name:"character"}).href = "#/character"  // createHref 带 #
back === parentHref → false
```

**影响。** 从父册（道躯）正常进入名号/三生录/构筑/藏珍/界域志，点左上角也写「返回」而不是「← 人物」「← 天界」；只有冷启动（`back` 空）或无来路时读到 `backLabel`。读屏名同样跟着写「返回」。第十七轮 D6 的修法（来路非父册写「返回」）本意对，但比较用了 `href` 带 `#` 的一侧；`audit17Laws.spec` 的 A17-6 模型把 `candidateBacks` 构造成 `router.resolve().href`（带 `#`）直接喂给规则，与真 router 的 `state.back` 形状不符，所以 408 格全绿没抓到。

**修复建议。** 比较同一种形态：`back === router.resolve({ name: props.backTo }).fullPath`（`state.back` 是 fullPath），或对 `back` 去掉前导 `#` 与 `href.slice(1)` 比；更稳的是把「该写什么返回词」抽成纯函数 `backLabelFor({backTo,backLabel,stateBack,resolveFullPath})`，并让 A17-6 的真 router 分支从 `history.state` 实际写入值取数（而不是自行拼 href），补真 `push` 链路的断言：`home→character→titles` 时 `backText === "人物"`，`celestial→titles` 时为「返回」。

#### D22-3 顶栏灵石用途句把「悬赏」写成消费出口，且漏列多个真实出口

**位置。** `TopStatusBar.vue:159-165`：

```ts
text: "建造与升级、强化封存、炼丹、坊市购货",
hint: "洞府营造、器坊、丹房、货架与悬赏",
```

**实测（P22-2，全仓 `spendStone(` 普查 + 源码）。** `src/core/bountyService.ts` 与 `src/stores/bounty.ts` 无 `spendStone`/`hasStone`：悬赏只 `resources.addStone(...)`（`bounty.ts:72,156,160`），是灵石**来源**，不是用途。而 `spendStone(` 的真实调用点分布在 16 个文件 18 处，界面未提及的包括：收徒（`stores/apprentice.ts:268`）、灵脉投资/迁脉（`core/veinService.ts:71,110,138`）、凡境秘境（`core/secretRealm.ts:167`）、熔炉熔真（`core/endgameService.ts:129`）、突破备药（`core/earlyGameService.ts:275`）、词条易地（`composables/useAffixTransfer.ts:92`）、际遇失石（`core/eventEngine.ts:311`）、坊市购货（`stores/market.ts:203`，这条已在正文「坊市购货」里）、装备强化/重铸/封存（`core/forge.ts`、`core/reforge.ts`，正文「强化封存」覆盖）、炼丹（`core/pillService.ts`）、建筑（`core/buildingService.ts`）、买草（`core/herbMarketService.ts`）。

**影响。** 玩家点开灵石看到一个「用途」提示，按它去找悬赏并不会花灵石；而真正花灵石的收徒、灵脉、秘境、熔炉、备药在顶栏不提示。`uiLayering.spec` 的「用途四类必须有 spendStone」只核了 `buildingService/forge/pillService/herbMarketService` 四个文件存在 `spendStone`，既不检查「悬赏」，也不反查漏列，故判据不红。

**修复建议。** 把 hint 改成不逐项枚举、或与真实出口同源：若能列出，收成 `core` 一份 `STONE_SINKS` 常量/文本（从消费点登记并配反向扫描判据，见 `daoFruitOutlets.spec` 形状），删去「悬赏」，补「收徒、灵脉、秘境、熔炉」；若不想维护表，用一句概括「几乎所有营生都要花灵石」并去掉具体清单。补判据：hint 里点名的每个名词都对应至少一处 `spendStone`（或删去点名），且 `spendStone` 文件清单全部被某个 sink 覆盖或明确豁免。

#### D22-4 顶栏灵气浮层缺 `note`，与修炼页「同一套文案」的承诺不符

**位置。** `TopStatusBar.vue:167-192` 的 `useProgressEta({...})` 未传 `note`；对照 `CultivationView.vue:810-834` 传了 `note: () => { ... }`：

```text
if (qi >= qiBankCapValue) return `灵气已积到上限(${cap} = 容量的 10 倍)——不会再涨;突破、引气静养与面壁会消耗它。`;
if (qiCapValue - resources.qi <= 0) return "灵气已满(标称容量),继续积余到上限为止。";
```

**实测（P22-3，纯函数 `useProgressEta`）。** 同一份满态 spec，不传 `note` 时 `note.value === undefined`；传入时得人话。模板 `:note="qiDetailNote"` 因此永远传 `undefined`。顶栏注释（`:145-151`）自写「与修炼页那份 useProgressEta 同构（同一套读数、同一套文案）」，实际在满/封顶时修炼页有「继续积余到上限为止」「不会再涨；突破、引气静养与面壁会消耗它」，顶栏没有；玩家只看到 row「预计回满 已满」/「还差 0」。

**影响。** 顶栏是常驻入口，满标称容量时玩家点开灵气，看不到「还能继续积余到 10 倍」这条决策信息，也看不到积余会被哪些动作消耗；两屏深浅不一正是上次接 useProgressEta 要消除的问题。

**修复建议。** 把 `note` 回调抽到 `useProgressEta` 的共享调用侧（如 `ui/qiEtaNote.ts` 或 `useQiDetailSpec()`），顶栏与修炼页同传（同时 `cap`/`banked.hint` 等其余文案也收成同一 spec 工厂，避免日后只改一边）；补判据：`resources.qi === qiCapValue` 与 `qi === qiBankCapValue` 两态下两处 `note` 非空且相等。

### 166.3 边界（B22-1 ~ B22-2）

- **B22-1 书脊 colophon「N 世」用已转世次数，与全站当前世号差 1。** `DesktopSpine.vue:133` 在 `reincarnation.count > 0` 时渲染 `{{ count }} 世`。`count` 是**已转世次数**，全站当前世号是 `count + 1`（`SettingsView.vue:689` 重置确认「第 count+1 世」、`ApexBriefing.vue:39`、`ApexSeal.vue:49`、`LegacyView.vue:1211,1670`、`codexMoment.ts:48`）。首次转世后书脊报「1 世」而玩家正在第 2 世；design.md:2159 写「此世与在世数」但界面只给一个数、未标「已历」，易读成当前世号。建议改「第 N 世（N=count+1）」或「已历 N 世」。
- **B22-2 玄枢图分册搜索结果不挂跨页待办章。** `NavigationAtlas.vue:423-425` `resultCue(result)` 对 `result.chapter` 有值恒返回 `null`，所以搜「丹药」「装备」「武器」「开炉」等分册命中，结果行没有行囊「N 新」章（卷签和整册结果有）；同理「修炼」分册（修炼无分册）不受影响。注释/设计说「寻册结果保留同一枚待办章」（`atlas.spec` 只断言模板里有 `data-atlas-result-cue`），分册命中时缺。建议 `resultCue` 对分册结果也回 `entryCue(result.entry.name)`，或明确登记为「分册结果不报整册待办」。

### 166.4 误报排除 / 已守复核

- **顶栏/卷首/玄枢图卷次册次**：三处都走 `navigationPositionOf`，`folioBookMark`/`folioPositionMark`/`folioOrdinalMark` 同一套数字转写；`navigation.spec`/`folioPosition.spec`/`layout-check` 册次水印对账守。`positionKey` 只给机器读、未外显，未入册页只有 `welcome/create`（不挂顶栏）。
- **底栏 / 书脊 / 玄枢图 signals**：三处同读 `useNavigationSignals`（`inventory.newItemCount`、`breakthroughInfo().ready`）；玄枢图卷签汇总 `atlasVolumeCuesOf` 与册目 `atlasEntryCueOf` 同一份；`atlas.spec`/`desktopSpine.spec` 复跑绿。既有 B4（`InventoryView` 在 `onUnmounted` 才 `markInventorySeen`，包内角标仍在）仍是已知边界，本轮不重报。
- **玄枢图寻册/分册/`?tab`**：`atlasSearchResults` 与 7 页 `useRouteTab` 的章节 id 集对齐；`atlas.spec` 的周易/问卦/交货/天机道果/空结果等全绿；`useRouteTab` 已有离场页回写保护（`routeTabStateFuzz` 等）。
- **玄枢图「最近/上次」**：导航壳五件与 `ui/{atlas,navigation}.ts` 无该功能、设计文档亦未承诺；不属于缺陷。若产品想加属新需求。
- **顶栏灵气 `useProgressEta` 行列本身**：`cap/gap/remain/banked/eta/formatEta/fullText/rateEmptyText` 与修炼页逐项同值同序；D22-4 仅是 `note` 缺位。顶栏 `eta` 在满态给「已满」，积余行在 `qi>cap` 才出现，与 `useProgressEta` 的 >0 判一致。
- **首页天时其余读法**：`modsText` 同源、`tribulationLine` 统一、`tomorrowBrief` 断行标签已改「下一天时」、`weatherRemainingSec` 按 `totalPlaySec`；`weatherSky` 只是装饰（tier/tint/star 由天气 id 表）。D22-1 只影响渡劫倍率一行。
- **首页修为/灵气/突破状态**：`homeStatusText` 输入读 `player.dead/secretRealm/endgame.worldRun/adventure.sessionActive/currentRegion/cultivation.hasBuff("injury")/isRetreating()/expFull/breakthroughInfo()`；`qiEtaText` 用 `qiEta`；与 `BreakthroughCard` 同源。本次未起真浏览器复跑布局。
- **首页主线/日课/ApexBriefing**：主线进度 `currentMainQuestProgress` 同 `evalCond`；主线赏格 `mainRewardTier` 对 `realm` 与 `realm_M_S` 按完成后 tier 折（第十一轮 D5 已修）；日课两叠读 `dailyRowsOf` 与 `doneTiers`；Apex 四处同走 `apexRecord`、`gongfaCount` 与 `apexDeeds.gongfaLearned` 同读 `Object.keys(cultivation.learned).length`。
- **卷首眉批 `useNextStep`**：输入映射全接真 store（无写死 false，`nextStepSources.spec` 守）；到顶时 `gate` 被 `!endgameReached` 排掉、走「可谋来世」，`nextStep.spec` 守；指向路由都有册名（`navigationPositionOf` 兜「那处」）。

### 166.5 可执行最小复现（临时探针，已删）

```ts
// P22-1 真 vue-router hash 的 state.back 与 resolve().href 形状不等
// 在最小浏览器桩下 createRouter({history:createWebHashHistory()})
await router.push({ name: "home" });
await router.push({ name: "character" });
await router.push({ name: "titles" });
expect((history.state as { back: string }).back).toBe("/character"); // 无 #
expect(router.resolve({ name: "character" }).href).toBe("#/character"); // 有 #
expect((history.state as { back: string }).back === router.resolve({ name: "character" }).href).toBe(false);
// 模板据此写「返回」→ backLabel「人物」在来路即父册时不可达
```

```ts
// P22-4 首页「今日渡劫」按 player.major，预览/结算按 targetMajor（纯函数，真 Pinia）
resetPinia();
const game = useGameStore();
game.totalPlaySec = 2 * 86400;
expect(todayWeather(8).id).toBe("leiming");
expect(todayWeather(8).tribulationMult).toBeCloseTo(1.08, 6);
expect(todayWeather(9).tribulationMult).toBe(1);
// major=8/sub=9 时 HomeView 的 weather = todayWeather(8) → 报「雷伤 +8%」；
// breakthrough 的 runTribulation(targetMajor=9) 取 1 → 实无此倍率
```

```ts
// P22-3 灵石用途的四类出口与真实 spendStone
const top = readSource("src/components/common/TopStatusBar.vue");
expect(top).toContain("洞府营造、器坊、丹房、货架与悬赏");
expect(readSource("src/core/bountyService.ts")).not.toContain("spendStone"); // 悬赏不花灵石
expect(readSource("src/stores/apprentice.ts")).toContain("spendStone");      // 收徒花，未列
expect(readSource("src/core/secretRealm.ts")).toContain("spendStone");      // 秘境花，未列
```

```ts
// P22-4（note）同一份灵气 spec 不传 note → undefined；修炼页传 note → 满/封顶有人话
const noNote = useProgressEta({ ...fullQiSpec }); // note.value === undefined
const withNote = useProgressEta({ ...fullQiSpec, note: () => "灵气已满(标称容量),继续积余到上限为止。" });
expect(withNote.note.value).toContain("继续积余到上限");
expect(readSource("src/components/common/TopStatusBar.vue")).not.toMatch(/note:\s*\(/);
```

```ts
// B22-1 首次转世后书脊报「1 世」而全站当前第 2 世
player.reincarnation.count = 1;
// DesktopSpine.vue:133 输出 "1 世"；SettingsView/ApexBriefing/LegacyView 均按 count+1 报「第 2 世」
```

### 166.6 运行结果与范围证据

- 基线：`git rev-parse --short HEAD` → `abc4ca65`；审计开始时工作区干净（只有他人未跟踪的一份探针，非本轮所写，未处理，后已清理）。
- 临时探针（已删）：5 tests 全过 —— P22-1 真 vue-router hash 形状、P22-2 灵石出口对账、P22-3 `useProgressEta` note、P22-4 `todayWeather(8/9)` 倍率分叉 + HomeView 源码、P22-5 世数口径；断言均为实测值/源码存在性，非空转。
- 相关既有 spec（全绿）：20 files / 172 tests passed —— `ui/{navigation,atlas,desktopSpine,folioChrome,folioPosition,apexDesk,apexBriefingFit,homeDesk,homeRealmOnce,nextStep,nextStepSources,folioMasthead,mastheadCompact,lifespanWarning}.spec.ts`、`router/goBack.spec.ts`、`core/{tribulationWeatherParity,audit17Residual,audit12Residual,uiSmokeBackNav,formal/audit17Laws}.spec.ts`（`audit17Laws` 含 A17-6 形式化 408 格，绿灯但模型输入形状与真 router 不同，见 D22-2）。
- 类型检查：`vp run type-check`（`vue-tsc -b`）→ 退出码 0（见收尾复核）。
- 未做：按只读纪律未起 dev server、未跑真浏览器 `layout-check`/`ui-smoke`/全量 `vp test`；D22-1/D22-2/D22-4 由真 Pinia/真 router/纯函数复现，D22-3 由全仓 `spendStone` 普查 + 源码对账；模板层结论由源码审计确认。

### 166.7 判据建议与遗留

1. **D22-1**：首页渡劫倍率行改用 `tribulationTargetMajor(player)` 取天时（且 `atMaxRealm` 时不出该行），警示/去路同步；补判据 `totalPlaySec=172800, major=8/sub=9` 首页渡劫倍率 === `todayWeather(tribulationTargetMajor(player)).tribulationMult`，并覆盖反向日；`tribulationWeatherParity.spec` 可把「HomeView 渡劫行」纳入同源清单。
2. **D22-2**：`backText` 改为比较 fullPath（或统一去 `#`），并抽纯函数；A17-6 真 router 分支改从 `history.state` 实际写入值取候选，补 `home→character→titles` 得「人物」、`celestial→titles` 得「返回」两条真链路断言。
3. **D22-3**：删「悬赏」、补真实出口（收徒/灵脉/秘境/熔炉/备药/词条易地/事件失石）或改为概括句；最好收一份 `STONE_SINKS` 清单 + 反向扫描判据（`spendStone` 文件全覆盖），替换现在只查四个文件的 `uiLayering` 断言。
4. **D22-4**：抽共享 `qiDetailSpec()`，顶栏与修炼页同传 `note`（及 cap/banked/remain 文案）；补两态 `note` 相等且非空的判据。
5. **B22-1**：书脊 colophon 改「第 count+1 世」或「已历 count 世」，与全站世号口径统一；补订正断言。
6. **B22-2**：分册搜索结果补整册 cue 或明确登记「分册不报待办」；补 `atlasSearchResults("丹药")` 的 `resultCue` 断言（若要补）。
7. 本轮不改产品源码、不提交 git；D22-1~D22-4、B22-1~B22-2 交 Lead 裁决。

### 166.8 Lead 并发修复回执

本报告落笔后，Lead 已在主工作区修复 **D22-2** 与 **D22-3**（非本轮所写）：

- `FolioPageHeader.vue:225-232`：`backText` 新增 `norm = href => href.replace(/^#/, "")`，`norm(back) === norm(parentHref)` 再比；并同步改了 `core/audit17Residual.spec.ts` 与 `core/formal/audit17Laws.spec.ts`。复跑 4 文件 / 52 tests 绿。
- `TopStatusBar.vue:162-167`：灵石用途改为 `text: "营造升级、强化封存、炼丹购货、收徒灵脉、秘境熔炉"`、`hint: "洞府与灵脉、器坊、丹房、坊市、门庭、秘境、天道熔炉"`，删去「悬赏」并补真实出口。

仍待处理：**D22-1**（`HomeView.vue` 渡劫倍率仍按 `player.major`）、**D22-4**（`TopStatusBar.vue:170-195` 仍无 `note`）、**B22-1 / B22-2**。`vp run type-check` 在含并发修复的工作区退出码 0；`rumdl check` 退出码 0。

## 一百六十七、第二十三轮 UI 同源审计：道侣系统（BondDialog / daoluService / bond*）

**范围。** `src/components/character/BondDialog.vue`、`src/composables/useBondOverview.ts`、`src/core/daoluService.ts`、`src/data/{bondEvents,bondIntent,bondFootprints,daolu}.ts`、`src/core/{bondQuiet,exploration,offline}.ts`、`src/core/reincarnation.ts`、`src/ui/bondLeanAxes.ts`、`src/views/CharacterView.vue`、`src/stores/{player,adventure}.ts` 及道侣相关判据 20 份。基线 `0bf22f6c`，工作区另有 Lead 并发修复（见 §167.6）。

### 167.1 审计表

| # | 主题 | 位置 | 预览 / 界面 | 结算 / 真源 | 判定 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 待决事件选项三维 | `BondDialog.vue:199-208`、`daoluService.ts:513-608` | `eventPreviews` 经 `previewBondChoice`，结算 `chooseBondEvent` 再调同一预演 | 预览 `outcome` 与结算同函数；但 `outcome` 是未钳增量（D23-3） | D23-3（Lead 已改为 `after−before`） |
| 2 | 危险后果的说穿 | `BondDialog.vue:187-197,647-656` | `preview.perishes/leaves/perilSafe` 警告 + flag | `previewBondChoice` 的 `perilSafe` 按 `projected` 钳后三维算，`chooseBondEvent` 用同一 preview | 一致 |
| 3 | 待决事件区可见性 | `BondDialog.vue:144-148` | `pendingEvent && !fallen && !departed` | `offerBondEvent` 也拒 fallen/departed；`availableBondEvents` 只挡 fallen（departed 由 offer 挡） | 一致（不可达差异） |
| 4 | 当前要答的事区块 | `BondDialog.vue:60` | 外层 `v-if="herIntent \|\| pendingEvent \|\| lastEventText"` | 足迹/际遇行在其内，常态二者非空时整块不渲染 | **D23-1**（Lead 已修） |
| 5 | 意图回应预览 | `BondDialog.vue:594-602,631-636` | `respondTo` 原始增量 | `respondIntent`→`advanceBond` 钳 0..100 | D23-3（意图臂，Lead 已修） |
| 6 | 三衡缺口 / 下一阶 | `BondDialog.vue:248-303`、`daoluService.ts:251-273` | `nextGateHint` 报 target/shortfall | `advanceBond`/`offerBondEvent` 对 fallen/departed 都拒，`nextGateHint` 不判 | **D23-4**（Lead 已修；`nextGateHint` 本体仍未判，界面侧兜住） |
| 7 | 素行之向 | `ui/bondLeanAxes.ts:76-96`、`data/bondEvents.ts:468-528` | `leanStanceOf`/`leanShiftOf`/`counterBehavior` | `resolveChoice` 同函数 | 一致（`bondLeanAxes.spec` 13 条） |
| 8 | 她是否先表态 | `daoluService.ts:471-476`、`data/bondEvents.ts:532-543` | `herStance` 读 `sheDecidesNow` | 仅展示文本，不影响结算（数据注释即如此） | 一致 |
| 9 | 四触发点接入 | `exploration.ts:138,432,434,591` | 事件 `triggers` 四种 | `offerBondEvent` 按 trigger 筛池；`bondEventTriggers.spec` 正/逐条/反向 | 一致 |
| 10 | 触发点语义 | `exploration.ts:138` | 进入玩家每次 `startExploration` 都触发 `enterPlace`，**不是**「踏入一处新地界」；可反复进出同一地刷机会点 | 事件文案「线索/岔路」绑定 enterPlace | 边界 B23-1（见 §167.3） |
| 11 | 机会点与门槛 | `daoluService.ts:378-401,565-585` | `bondEventGap` 读 `opportunities/nextEventAt` | `chooseBondEvent` 写 `nextEventAt = opportunities + 6`；`offerBondEvent` 每次情境 +1 | 一致（`bondEventGap.spec`/fuzz 守） |
| 12 | 历尽 / 殁 / 离静默 | `core/bondQuiet.ts`、`bondEventGap` | 四档 quiet 文案；全历尽时 gap 回 null | `availableBondEvents` 空、`offerBondEvent` 四次全 null | 一致（FX-13/F20 已修） |
| 13 | 离线首领胜 | `core/offline.ts:851` → `exploration.ts:585-601` | 归来卷轴只报首领战果 | `clearRegionAndUnlockNext` 内 `offerBondEvent("bossDefeated")` + 50% `sparkIntent("omen")` | **D23-2**（离线替玩家抽待决、推意图） |
| 14 | 离线机会点 | `offline.ts:761`、`daoluService.ts:462-468` | 无界面提示（离线归来卷轴不报机会点） | `gainBondOpportunities((wins>0?1:0)+(battles>wins?1:0))`，至多 +2 | 边界 B23-2（与在线情境数不等价，注释「至多两回」已声明） |
| 15 | 离线遇人 / 三维 / 意图开口 | `offline.ts` 无 `maybeEncounter` | 已遇道侣仍显示 | 离线不遇人、不推三维、不调 `speakIntent` | 设计（offlineScope.spec；对未遇人的玩家离线不遇人未另声明，B23-3） |
| 16 | 历世同行回看 | `BondDialog.vue:369-417`、`useBondOverview.ts:21`、`stores/player.ts:789-812,889` | `pastBonds` = `player.reincarnation.bonds`，倒序分页 `listWindow` | `archiveBond`（转世 confirm）→ `recordBond` → sanitize；与 `LifeRecord.lives` 是两条独立归档，界面各读各的 | 一致（`rebirthArchiveOrder.spec` 守顺序） |
| 17 | 四结局归档 | `daoluService.ts:289-326` | 历世行显示 `STAGE_NAMES · ENDING_NAMES · 共历` | fall→perished、departed→parted、pledged+→accompanied、否则 missed | 一致（`daoluService.spec` 四结局） |
| 18 | 断缘（主动分道） | `daoluService.ts:299-306` | 无界面入口（`part()` 无运行时调用方） | 档案有 `parted` 结局，但玩家无法在界面主动断缘；只有事件 `be_depart/part_ways` 与低三维自动离开走 `departed` | 边界 B23-4（功能仅 spec 可达） |
| 19 | 低三维自动离开 | `daoluService.ts:534-535` | 由 `preview.leaves` 提前说穿（「这一签落定后，她会就此离开」） | `chooseBondEvent` 按同一 `preview.leaves` 写 `departed:true` | 一致（`bondEvents.spec` 守） |
| 20 | 共命之险生死 | `daoluService.ts:495-496,530-533,593-601` | 警告写明 projected 信契与门槛 55/45 | `preview.perishes` 用同一 `projected` 三维，`fall()` 置 fallen | 一致（`bondEvents.spec` 共命之险 6 条） |
| 21 | 意图酝酿 / 足迹 | `data/bondFootprints.ts:96-123`、`data/bondIntent.ts:138-152` | `footprintsOf` 按 ripeness/自身门槛分三档；`willSpeak` 同门槛公式 | `sparkIntent` 用 `sparkDelta`（性格折入）；`speakIntent` 读 `willSpeak` 并置 `intentPending` | 一致（`bondFootprints.spec` 7 条） |
| 22 | 意图回应记录 | `BondDialog.vue:243-245`、`daoluService.ts:716-729` | `responseLine` 读 `intent.responses` | `respondIntent` 追加 responses、settled、ripeness×0.4、pending=false | 一致（`bondIntent.spec` 5 条） |
| 23 | 人物页入口行 | `CharacterView.vue:620-631`、`useBondOverview.ts` | `badge=hasBondWord`、`sub` 取 `bondDef/STAGE_NAMES/已殁/已离` 或 `pastBonds.length` | 与弹窗同读 `useBondOverview` | 一致 |
| 24 | 印记 / 足迹 / 契语文案 | `data/bondFootprints.ts`（足迹）、`bondIntent.ts`（开口句）、`daolu.ts`（pursuit/taboo/brief） | 全部由数据表派生，无第二份硬编码 | `intentFor` 的 lines 以 id 映射（10/10 命中，另有兜底句）；足迹 `shortPursuit` 去前缀 | 一致（`bondFootprints.spec` 派生断言） |
| 25 | 状态修形 | `stores/player.ts:1118-1160` | 界面读修形后 bond | 未知 id 落 null，钳三维、收已知事件/待决 | 已证（`invariants.md` BR-3） |

### 167.2 真缺陷（D23-1 ~ D23-4）

#### D23-1 足迹与「下一次际遇」被外层 `v-if` 挡死，常态永不渲染

**位置。** `BondDialog.vue:60`（基线）外层：

```text
<section v-if="herIntent || pendingEvent || lastEventText" class="bond-now" data-bond-now>
  ... 足迹行 v-if="!herIntent && latestFootprintLine" data-bond-footprint   (:76)
  ... 际遇行 v-if="eventShort !== null" data-bond-event-gap              (:90)
```

**实测（P23-1，真 Pinia + `useBondOverview`）。** `meet("dl_qingli")` 后把关系设为 `stage:"together"`、`opportunities:0`、`nextEventAt:6`、`intent{ripeness:1.2,raised:0,settled:false}`、`intentPending:false`、`pendingEventId:null`：

```text
latestFootprintLine = "你注意到她仍在留意「十年前失踪的师尊」这件事。"（非空）
eventShort          = 6
herIntent = null · pendingEvent = null · hasBondWord = false
```

即：这正是第 409/410 轮要覆盖的「她还没开口、下一件还差 N 个情境」常态，而外层门三项全假，两块整段不渲染。足迹只在**有待决事件**时露出来（`pendingEvent` 非空 → `!herIntent` 成立），与注释「她已开口时让位给她的话」不符（此时是别的事件待决）；际遇行只在**刚选完事件的同一会话** `lastEventText` 非空时露出，关开即消失（`property-tests.md:1611` 已提到 lastEventText 这一半，但只当 F20 的说明，没指出常态门是缺陷）。

**为什么既有判据没红。** `bondEventGap.spec` / `bondFootprints.spec` / `bondCausality.spec` 只断言 `VIEW` 含 `data-bond-footprint`、`eventShort`、`还差 {{ eventShort }}`（串源码匹配，不看外层 `v-if`）；`layout-check.mjs` 的 `__bondFolioFixture` 挂着 `pendingEventId`，永远走 `pendingEvent` 臂；`__bondQuietFixture` 是历尽态（gap 回 null），两半都没量到常态。

**修复建议。** 外层门补上常态臂：`!bond.fallen && !bond.departed && (latestFootprintLine || eventShort !== null)`；补判据：在 `BondDialog` 模板上构造「无待决/无意图/无 lastEventText」态，断言 `data-bond-footprint` 与 `data-bond-event-gap` 的可见条件由外层门覆盖，或把两块从 `bond-now` 挪到与 `bond-quiet` 互斥的独立区块。

#### D23-2 离线首领胜仍调 `clearRegionAndUnlockNext`，替玩家抽待决事件并推进意图

**位置。** `core/offline.ts:851` 首领胜分支调 `clearRegionAndUnlockNext(region.id)`；后者 `exploration.ts:591` `offerBondEvent("bossDefeated")`、`:593` `if (rng.chance(0.5)) sparkIntent("omen")`。

**声明。** `daoluService.ts:455-461`：「离线用：只攒机会点，不抽事件……不设待决」；`offlineModeReward.spec.ts:376` 标题「只补记账，三维与待决事件原样」但夹具 `nextEventAt:6/opportunities:1` 够不到门槛、且首领打不赢，所以从未触发；`offlineScope.spec` 的道侣断言只查 `fate/trust/accord` 不变，不查 `pendingEventId/intent`。

**实测（P23-2，真 Pinia + `settleOffline`，mock 胜率 0.5/`resolveCombat` 胜）。** 2h 离线、`qingyun` 累计 9 胜（下一战为首领，once 门槛 `EXPLORE_BOSS_AFTER_WINS=10`）、关系 `confidant`、`opportunities:6/nextEventAt:6`、`pendingEventId:null`、`intent.ripeness:0.5`：

```text
summary.bossWins=1 · bossBattles=1
归来 bond.pendingEventId = "be_relic"（离线抽出了一件待决事）
归来 bond.intent.ripeness = 0.759（离线 sparkIntent("omen")≈0.35/cautious1.35）
```

**影响。** 离线挂机归来看见一件「她似乎有话要说」的事件，或意图突然发酵；与「关系怎么走必须由玩家自己选」（`daoluService.ts:458-459`）的承诺相反。且离线只补 `gainBondOpportunities` 至多 +2，却在首领胜上全量触发 `offerBondEvent` 的冷却与随机，在线/离线口径分裂。

**修复建议。** 把 `clearRegionAndUnlockNext` 内的道侣侧（`offerBondEvent("bossDefeated")` + `sparkIntent("omen")`）抽出参数或 `clearRegionAndUnlockNext(regionId, { bond: false })`，离线调用时传 `false`，只做 `markCleared/advanceRoute/applyUnlockClosure`；补判据：`settleOffline` 后 `pendingEventId` 与 `intent.sparks` / `ripeness` 原样（在 `nextEventAt` 已达门槛时构造）。

#### D23-3 选项/意图预览显示未钳增量，结算钳到 0~100

**位置（基线）。** `BondDialog.vue:201` `deltasOf(p.preview.outcome)`、`:120` `deltasOf(r.preview)`；`intentChoiceLabel`/`eventChoiceLabel` 的 aria 同样报 `outcome`/`preview.fate` 原始值；`previewBondChoice` 自己注释「避免按钮说 +8 按下去只加 3」（`daoluService.ts:510`）。

**实测（P23-3）。** 三维 95/95/95、`pendingEventId:"be_lead"`：

```text
previewBondChoice("be_lead","accompany").outcome = { fate:8, trust:19, accord:4 }
preview.after = { fate:100, trust:100, accord:99, shared:1, stage:"together" }
```

界面印「缘 +8 信 +19 契 +4」，实增 +5/+5/+4。意图回应同理：`respondTo accept` trust +16，95 时只实加 5。

**Lead 修复（工作区，已核）。** `BondDialog.vue` 的 `deltasOf(outcome, after)` 改按 `after − bond` 报净值；`eventPreviews` 传 `preview.after`，`intentPreviews` 本地按 `clamp(now + preview.*)` 算 `after` 传入。**残留：** `eventChoiceLabel` / `intentChoiceLabel`（aria-label）仍报 `preview.outcome` / `preview.fate` 未钳值，与可见读数不一致；下游 `previewBondChoice` 的 `outcome` 本身不改是对的（`reaction` 等按原始值判），建议 aria 改读钳后净值或同一 `after`。另 `deltasOf` 已改双参，`bondEvents`/`daoluService` 的 spec 未新增钳边断言（建议补：三维 95 时 `preview.after` 与界面净值一致）。

#### D23-4 已殁 / 已离后 `nextGateHint` 仍给出下一阶与缺口

**位置。** `daoluService.ts:251-273` 无 `fallen/departed` 门；`BondDialog.vue:539` `gateHint = computed(() => nextGateHint())`；模板 `:256-260`「下一阶 · 知交」、`:273-274`「尚差 N」、`:285-286` 目标刻度线、`:296-301`「下一阶尚差 N 次」、`:663-668` `meterAria`「距下一阶尚差」。对照 `advanceBond`（`:216`）与 `offerBondEvent`（`:384`）都拒 fallen/departed。

**实测（P23-4）。** meet → `advanceBond({fate:45,trust:40,accord:12,shared:true})` → `fall()`：`bond.fallen=true`，`nextGateHint()` 仍回 `{ stage:"confidant", shortfall:{shared:1} }`，而 `advanceBond({fate:10})` 回 `null`。

**Lead 修复（工作区，已核）。** `gateHint` 对 `!b || b.fallen || b.departed` 回 null，并在「下一阶」位置加「人已不在，此缘已尽」/「人已离去，此缘已止」。**残留：** 共历行 `:309` `<em v-else>此世已行至最高阶</em>` 在已殁时仍说谎（应同走殁/离分支）；`meterAria`（`:700`）在 `gateHint` 为 null 时返回「已至此世最高阶」，读屏仍说最高阶；`nextGateHint()` 本身未加门（调用方仅 BondDialog，已兜住；若别处再接会复发）。

### 167.3 边界（B23-1 ~ B23-4）

- **B23-1 `enterPlace` 不是「踏入新地界」，是每次出发。** `exploration.ts:138` 在 `startExploration`（每次新起一趟）调 `offerBondEvent("enterPlace")`，不判是否首次踏入该地界、也不判是否新解锁；玩家在同两地往返出发即可按趟攒机会点，且 `be_lead` / `be_depart` 在已反复走过的地方仍以「踏入新地界」语义出现（`TRIGGER_NAMES.enterPlace = "踏入新地界"`）。至少应在文案或调用条件上二选一对齐（如改 `TRIGGER_NAMES` 为「启程之际」，或首入才调）。
- **B23-2 离线机会点数与在线情景数不等价。** 在线每场首胜/败北各 +1，离线整段只 `(wins>0?1:0)+(battles>wins?1:0)` 至多 +2；`daoluService.ts:462` 注释已声明「至多两回」，但界面不报机会点、归来卷轴也不提，挂机玩家无从知道机会点被压成 2。既有设计（offlineScope/modeReward 守「离线不抽事件」），建议归来卷轴或道侣帖注明，或按在线同口径补足。
- **B23-3 离线不遇人、不调 `speakIntent`。** 离线整段无 `maybeEncounter`：既不会遇见新道侣，已有道侣的 `intentPending` 不会在离线被 `speakIntent` 置起（在线每场战斗都会调）。离线作用域只声明三维与待决不动，未声明「离线不遇人/不开口」；对未遇过人的玩家，长期挂机也不会有道侣——建议在归来卷轴或设计文档明示。
- **B23-4 主动断缘 `part()` 无运行时调用方。** `daoluService.ts:299-306` 只在 `daoluService.spec` 里调用；界面没有「主动分道」按钮，结局 `parted` 只能靠事件 `be_depart`→`part_ways`（置 `departed`）或低三维离开，`part()` 本身的 `setBond(null)`（直接清档不记 `departed`）走不到。若产品承诺「断缘是玩家选的」（design.md:9671 讲的是奇缘链断缘，非道侣），道侣侧建议删 `part()` 或接上入口；当前 `deadExportAudit.spec` 把「仅 spec 使用」放过（其运行中确无调用，为什么没报为 dead export 需另核——本轮未深入）。

### 167.4 误报排除 / 已守复核

- **预览 / 结算同函数**：`previewBondChoice` 与 `chooseBondEvent` 的双保险、`respondTo`/`respondIntent`、`leanStanceOf`/`resolveChoice` 同源；`bondFollowupFuzz` 随机游走 120 轮「预演 == 结算」绿。
- **fallen/departed 状态屏障**：`previewBondChoice`、`chooseBondEvent`、`offerBondEvent`、`availableBondEvents`、`sparkIntent`、`speakIntent`、`respondIntent`、`brewingIntent`、`useBondOverview.herIntent/footprints` 都有门（FX-14 已修 `speakIntent`）；`BondDialog` 事件区 `:145` 另有 `!bond.fallen && !bond.departed`；`herStance` 仅展示、无写入。唯一缺口是 D23-4 的门槛读数。
- **全历尽**：`bondQuietLine` 四档 + `bondEventGap` 全历尽回 null（FX-13 已修）；`availableBondEvents` 空；`offerBondEvent` 仍 +1 机会点但不抽（无害，F20 口径）。
- **历世同行**：`pastBonds` 只读 `reincarnation.bonds`（`BondRecord` 五字段）；`LifeRecord` 不含 bond，两套归档按设计分开；`archiveBond` 在 `player.rebirth` 前（`rebirthArchiveOrder.spec` 守）；倒序分页 `listWindow`/`nextRevealCount` 与 `data-promised` 同源；`sanitizeBonds` 夹具四字段校验。
- **奖励**：道侣域不产任何 StatMods/资源/道果/宿慧（`daoluService.spec` 源码扫描 + 运行时断言），本轮复核无新增出口。
- **特殊 id**：`intentFor` 10 位道侣 lines 键全部命中、无死键；`bondEventDef`/`daoluDef` 未知 id 安全回 null；`chooseBondEvent` 不校验 `pendingEventId` 已登记不可达（`invariants.md` 判定边界）。
- **`herLine` 与 `sheDecidesNow`**：仅文本，不改变选项后果，不构成预览/结算分叉。

### 167.5 可执行最小复现（临时探针，已删）

```ts
// P23-1 D23-1 常态下足迹/际遇两值非空，而外层门三项全假
meet("dl_qingli");
player.setBond({ ...player.bond!, stage: "together", opportunities: 0, nextEventAt: 6,
  intent: { daoluId: "dl_qingli", wish: "寻找十年前失踪的师尊", line: "x", ripeness: 1.2,
    sparks: ["shared"], raised: 0, responses: [], settled: false },
  intentPending: false, pendingEventId: null });
const ov = useBondOverview();
expect(ov.latestFootprintLine.value).not.toBe("");   // "你又注意到她仍在留意…"
expect(ov.eventShort.value).toBe(6);
expect(ov.herIntent.value).toBeNull(); expect(ov.pendingEvent.value).toBeNull();
expect(readSource("src/components/character/BondDialog.vue"))
  .toContain('v-if="herIntent || pendingEvent || lastEventText"'); // 基线外层门
```

```ts
// P23-2 D23-2 离线首领胜替玩家抽待决并推意图（mock sampleWinRateRaw=0.5、resolveCombat 胜）
player.major = 20; player.sub = 9;
adventure.addRegionWins("qingyun", 9);              // once 门槛 10，下一战即首领
player.setBond({ daoluId: "dl_qingli", stage: "confidant", opportunities: 6, nextEventAt: 6,
  pendingEventId: null, intentPending: false,
  intent: { ..., ripeness: 0.5, sparks: [], raised: 0, responses: [], settled: false }, ... });
adventure.setSession({ regionId: "qingyun", mode: "normal", startedAt: now - 2h,
  endsAt: now + 0, ... });
const s = settleOffline(Date.now())!;
expect(s.bossWins).toBe(1);
expect(player.bond!.pendingEventId).toBe("be_relic");        // 离线抽了待决
expect(player.bond!.intent!.ripeness).toBeCloseTo(0.759, 2); // 离线推进了意图
```

```ts
// P23-3 D23-3 预览裸增量 vs 结算钳后实增
meet("dl_qingli");
player.setBond({ ...player.bond!, stage: "together", fate: 95, trust: 95, accord: 95,
  pendingEventId: "be_lead" });
const p = previewBondChoice("be_lead", "accompany")!;
expect(p.outcome.trust).toBe(19);
expect(p.after.trust).toBe(100);          // 实增 5
expect(p.after.trust - 95).not.toBe(p.outcome.trust);
// 基线 BondDialog 模板：deltasOf(p.preview.outcome) → 印「信 +19」
```

```ts
// P23-4 D23-4 已殁后 nextGateHint 仍报下一阶缺口
meet("dl_qingli");
advanceBond({ fate: 45, trust: 40, accord: 12, shared: true });
fall();
expect(player.bond!.fallen).toBe(true);
expect(nextGateHint()).not.toBeNull();    // 仍回 { stage: "confidant", shortfall.shared: 1 }
expect(advanceBond({ fate: 10 })).toBeNull();
```

### 167.6 运行结果与范围证据

- 基线：`git rev-parse --short HEAD` → `0bf22f6c`（工作区另有 Lead 并发改动 `BondDialog.vue`，非本轮所写，未提交）。
- 临时探针（已删）：首轮 4 tests —— D23-1/D23-3/D23-4 首轮通过，D23-2 经两次夹具修正（先补 `sampleWinRateRaw` mock，再补 `resolveCombat` 胜、`major=20/sub=9`、qingyun 预置 9 胜）后通过，实测 `pendingEventId:'be_relic'`、`ripeness:0.759`。
- 相关既有 spec（全绿）：19 files / 212 tests —— `core/{daoluService,bondEvents,bondTiming,bondEventGap,bondIntent,bondQuiet,bondCausality,bondEventTriggers}.spec.ts`、`core/fuzz/{bondFollowupFuzz,bondIntentFuzz,bondSaveFuzz}.spec.ts`、`core/property/{bondGapIntentResidual,bondIntentShapeResidual}.spec.ts`、`data/bondFootprints.spec.ts`、`ui/{bondLeanAxes,bondScene,characterDossier}.spec.ts`、`core/{offlineScope,offlineModeReward}.spec.ts`。
- `src/core/deadExportAudit.spec.ts` 10 tests 绿；`src/core/daoluService.spec.ts` 23 tests 绿。
- 类型检查：`vp run type-check`（`vue-tsc -b`）→ 退出码 0（含 Lead 并发修复后的 `BondDialog.vue`）。
- 未做：按只读纪律未起 dev server、未跑真浏览器 `layout-check`/`ui-smoke`/全量 `vp test`；D23-1 的可见性由 `useBondOverview` 真值 + 模板源码门判定（未挂载 DOM）；D23-2 由真 `settleOffline` 复现；D23-3/D23-4 由真 Pinia 复现。

### 167.7 判据建议与遗留

1. **D23-1**：外层门补常态臂（已由 Lead 在 `BondDialog.vue:60-64` 修：`|| (!bond.fallen && !bond.departed && (latestFootprintLine || eventShort !== null))`）；补一条真态可见性判据（`bond-now` 在无待决/无意图/无结果且 `latestFootprintLine`/`eventShort` 非空时为真）。
2. **D23-2**：`clearRegionAndUnlockNext` 离线侧不触发道侣 `offerBondEvent("bossDefeated")`/`sparkIntent("omen")`（如加选项参数），并把 `offlineModeReward.spec` 的夹具改成够门槛且首领可胜，断言 `pendingEventId`/`intent` 原样。
3. **D23-3**：aria（`eventChoiceLabel`/`intentChoiceLabel`）改读钳后净值；补「三维 95 时预览 after 与实结一致」的回归。
4. **D23-4**：`nextGateHint()` 本体加 `fallen/departed` 门（或在全部调用方齐门并补判据）；`BondDialog` 的共历 `<em v-else>`（`:309`）与 `meterAria`（`:700`）同改殁/离文案（Lead 的 `gateHint` 门已让下一阶标题改口，但这两处仍说「最高阶」）。
5. **B23-1**：`enterPlace` 文案/触发条件对齐（「踏入新地界」vs 每次 `startExploration`）。
6. **B23-2/B23-3**：离线机会点上限与不遇人/不开口在卷轴或设计文档明示。
7. **B23-4**：`part()` 无界面入口——补入口或删除/登记豁免。
8. 本轮不改产品源码、不提交 git；D23-1~D23-4、B23-1~B23-4 交 Lead 裁决。

### 167.8 Lead 并发修复回执

本报告落笔后，Lead 已在主工作区修复 **D23-1**、**D23-3**、**D23-4**（均在 `BondDialog.vue`，非本轮所写；复跑 `vp run type-check` 退出码 0，`daoluService`/`characterDossier`/`bondEventGap` 3 files / 48 tests 绿）：

- **D23-1**：外层 `v-if` 增补 `|| (!bond.fallen && !bond.departed && (latestFootprintLine || eventShort !== null))`。
- **D23-3**：`deltasOf(outcome, after)` 改按 `after − bond` 报净值；`eventPreviews` 传 `preview.after`；`intentPreviews` 本地 `clamp(now + preview.*)` 算 `after`。**仍残留：** aria 两个 label 仍报原始增量（§167.2 D23-3 末）。
- **D23-4**：`gateHint` 对 `!b || b.fallen || b.departed` 回 null；「下一阶」位置加殁/离文案；`daoluService.nextGateHint()` 本体也补 `if (!b || b.fallen || b.departed) return null;`。**仍残留：** 共历行 `<em v-else>此世已行至最高阶</em>`（`BondDialog.vue:309`）与 `meterAria`「已至此世最高阶」（`:700`）在已殁/已离时未同步。
- **D23-2 后续已修**：`exploration.ts:591` `clearRegionAndUnlockNext(regionId, bondOps = true)` 增开关，`offline.ts:851` 传 `false`，离线首领胜不再触发 `offerBondEvent("bossDefeated")`/`sparkIntent("omen")`；在线默认 `true` 不变。`audit23Residual.spec` 覆盖源码接线；修复后临时探针（真 Pinia + `settleOffline`，同 D23-2 夹具）实测 `bossWins>0`、`pendingEventId === null`、`intent.ripeness === 0.5`（原 0.759）。离线运行时断言仍建议补进 `offlineModeReward.spec`。
- **补充说明**：Lead 并发修复后 `vp run type-check` 退出码 0、`src/core/audit23Residual.spec.ts` 4 tests 绿。
- **B23-1~B23-4 未处理**。

仍待处理：D23-3 aria 两个 label 仍报原始增量、D23-4 共历行/meterAria 残留、B23-1~B23-4。
