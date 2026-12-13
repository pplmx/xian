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
