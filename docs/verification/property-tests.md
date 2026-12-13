# 属性测试：把历史 Bug 变成可复现的随机反例

本页记录 `src/core/property/` 的属性测试：从 `docs/development.md` 的轮次结论与
git 历史里挑出**真实修过的缺陷**，把它们的修复条件写成「任意输入都该成立」的性质，
而不是只复述某一条手写样例。当前包含两批：首批 11 个 spec，第二轮扩面 11 个 spec。

## 结论

- 本目录共 **22 个 spec + 1 个装置**；其中 **37 个历史缺陷在旧实现上会红**
  （首批 22 + 第二轮 15），另 **8 条首批不变量守卫**（守边界/口径，不声称旧实现必红）。
  第二轮各文件里的防空转前提（池子随境界单调、坏值夹取、空表读数、空转下限）
  不单独计入 Bug 数。
- 累计覆盖 **33 个提交**：首批 18 个，第二轮 15 个。除首批的掉落倍率、弟子取丹、
  秘境定价、丹方/丹药、审计兜底、世界命名、天时与劫型、存档导入、离线结算、
  坊市灵草、确定性种子、战斗取样越界、满级突破边界之外，第二轮补上了
  **事件效果与灵兽池、装备共鸣、成就品质读数、称号拥有权、坊市换代、天道契约、
  挑战书扣费、战斗组合技与闪避/先手边界**。
- 全部固定种子，无新增依赖；`bun run type-check`、`vp lint`、`vp fmt --check`
  在本目录均 0 error；属性目录连续跑两次结果一致。

```bash
cd /workspace/xian
bun run test -- src/core/property
```

实测输出（两次均通过，时长随并行负载在 ~0.9s / ~2.1s 间浮动）：

```text
Test Files  22 passed (22)
     Tests  48 passed (48)
  Duration  ~0.9s
```

类型与风格门槛：

```bash
bun run type-check                         # 0 error
bunx vp lint src/core/property              # 0 warning / 0 error
bunx vp fmt --check src/core/property       # All matched files use the correct format
```

## 装置：固定种子、可收缩、失败信息自带复现线索

`src/test/propertyHarness.ts`（145 行）只做三件事：

1. **生成**：属性名经 FNV-1a 得到基础种子，`mulberry32(seed)` 按固定顺序喂给 `gen`；
   不用 `Math.random`，不读环境变量。相同的属性名 + 相同的运行次数 ⇒ 相同的输入序列。
2. **判别**：`check(input)` 返回 `null` 表示通过，返回字符串表示失败原因；原因里写
   观测值、期望值与业务后果，不只写「不相等」。
3. **收缩**：`shrink` 给出更小的候选，装置反复取第一个仍然失败的候选（最多 128 步）。
   数值字段走 `shrinkNumbers`（0 / 减半 / 减一），数组走 `shrinkArray`（删一半 / 删一个），
   字符串按去尾收缩；没有更小候选时，最小反例就是原始输入。

失败信息统一为：

```text
属性失败:<名字>
种子:<uint32>(mulberry32) · 第 N 次输入
反例:{...}
最小反例:{...}
原因:<业务后果>
复现:cd /workspace/xian && bun run test -- src/core/property
```

固定种子意味着「重跑就能复现同一组输入」，`runs` 调大也不会改变第 N 次失败的输入。
离线/时间类属性只用 `Date.now()` 当锚点，比较的是**真实时长**，不依赖当前是哪一天。

## Bug → 属性映射（旧实现会红的 22 条）

| # | 历史 Bug 与证据 | 属性用例 | 旧实现为什么红 |
| --- | --- | --- | --- |
| 1 | `10729f7b`：收益 ×2.4 只兑现 ×1.06（`docs/development.md:21129`）。`dropEntriesFor` 只让 page/equipment/pill 乘 `rewardMult`，herb/ore 一分不乘 | `src/core/property/dropReward.spec.ts:33` | herb/ore 的倍率之比恒为 1，而 page 随倍率变；三条渠道不同比例 |
| 2 | 同上：×1 → 1.700 材料/场，×4 → 2.200，只有 1.29 倍 | `dropReward.spec.ts:66` | 期望材料比低于「倍率 × 85%」的底；×2.4 时旧实现约 ×1.15 |
| 3 | `6c685381`：弟子升一级而丹退三档（`docs/development.md:21218`）。`pickSeekPill` 用 `(level*7)%len` 在池长上绕回 | `apprenticeSeek.spec.ts:48` | 境 10 下 Lv13 真仙丹（minRealm 9）→ Lv14 定心丹（minRealm 4）；20 级里 8 级品阶退步 |
| 4 | 同上：等级应当只抬品阶与境界门 | `apprenticeSeek.spec.ts:71` | 同一次绕回让 minRealm 也下降；旧实现 Lv13→Lv14 从 9 掉到 4 |
| 5 | `caeb4d22`：同一秘境越往后越便宜（`docs/development.md:23508`）。灵石按 `stoneByTier` 指数放大，道源却是常数 | `secretRealmCost.spec.ts:33` | 层级变高时旧实现的道源代价不变，属性要求严格变贵 |
| 6 | 同上：真仙（tier 21）→道祖（tier 32），道源代价纹丝不动 | `secretRealmCost.spec.ts:68` | 最高境/门槛境比值恒为 1，属性要求 `(1,6]` |
| 7 | `fff3dacf`：两味 buff 丹的价钱是旧的（`docs/development.md:27631`）。御风丹境 6 售 70，安神丹境 12 售 150 | `pillLadder.spec.ts:64` | 低于「更低境界最贵 buff 丹」的一半：70×2<216、150×2<660 |
| 8 | `84224b85`：高阶丹反而更弱的三处。护心丹境 1 减伤 15% > 神威丹境 15 的 12%；金刚液境 2 开盾 10% < 罡气散境 1 的 15% | `pillLadder.spec.ts:104` | 同一 buff 词条在更高境界的数值更低；旧数据两处倒挂 |
| 9 | `0445d33b`：找到一味永远炼不出来的丹（`docs/development.md:27016`）。金仙道体丹要炼丹术 11，丹房上限 10 | `pillLadder.spec.ts:137` | 丹方 `alchemyLevel` 超过建筑表 `maxLevel`，从写下的那一刻就是死内容 |
| 10 | `3fe94c24`：装备档位查不到就抛（`docs/development.md:21606`）。旧实现 `?? GEAR_PROFILES[1]` | `auditIdentity.spec.ts:27` | 未知 id 不抛错，审计三档出同一组数；属性要求抛错并列出全部真实 id |
| 11 | `ab13f8d2`：39.2% 的凡界世界名标错规则（`docs/development.md:1971`）。`MUTATOR_THEMES[ruleId] ?? "survival"` | `auditIdentity.spec.ts:66` | 未登记变数被判成求生主题，世界名出现「生机断绝」；属性要求 theme/themeName 为 null 且不含任何主题意象 |
| 12 | 同上：17 条变数里 7 条没登记，240 座凡界里 94 座落进 survival | `auditIdentity.spec.ts:92` | 已登记变数按主题表逐条核对时，那 7 条的名字/摘要里没有实际主题词 |
| 13 | `0b9ff2eb`：四条天时永远抽不到（`docs/development.md:18756`）。权重按旧池子 5 条写死 `*4`、`min(3,·)` | `weatherTribulation.spec.ts:32` | 2000 个游戏日只出现 5 种；罡风/凝霜/霞光/天朗各 0 次 |
| 14 | `0b9ff2eb`：劫型只认天时 id 首字母（`docs/development.md:18789`）。`lingyu/leiming` 等三对逐位相同 | `weatherTribulation.spec.ts:76` | 三对同首字母天时在 0~20 境给出完全相同的劫型，天时这条维度被削掉一截 |
| 15 | `85857b50`：导入确认框给必败的「用这份替换」。`inspectImportText` 只查 version/exportedAt，导入还查本作标识与关键分片 | `saveImport.spec.ts:57` | 别的游戏的档（`game:"other"`）确认框认为可替换，导入校验却拒绝 |
| 16 | `1b033f72`：导入失败不许留下混合档。旧 `applyImportPayload` 忽略 `clearAllSave()` 的 false，继续逐片盖写 | `saveImport.spec.ts:105` | `removeItem` 静默失效时旧分片没删、新分片照样写入，导入还回报成功 |
| 17 | `cc591131`：结算即盖章。盖章原本是调用方责任，忘盖就同一段时间算两遍 | `offlineTime.spec.ts:58` | 同一 `now` 连调两次，旧实现第二次仍发一份修为/灵石/材料 |
| 18 | `50d33720`：修为与灵气不限时入账（旧口径按洞府上限 + 0.9 折扣） | `offlineTime.spec.ts:86` | 挂 10~200 小时，旧实现只按 `min(dt, cap) × 0.9` 给修为，增量低于 `cultPerSec × 真实秒` |
| 19 | `d2d85735`：售/交灵草改跨档汇总。旧路只认 `herbs[herbGradeOfMajor]`，升级后旧品阶草「库存有却卖不了」 | `marketHerbs.spec.ts:40` | 五档合计 ≥12 但当前档不够时，旧实现拒绝成交；新属性要求成交并低档→高档扣 |
| 20 | `ad9d3569`：忆战/重写/试炼改确定性种子。旧实现喂共享全局 rng，同一场连打两次会漂 | `determinism.spec.ts:70` | 第二局接着用被推进过的全局流，胜负/胜场/回合与第一局不同 |
| 21 | `c1a54d1f`：`sampleWinRate` 取样数超表长越界。`table[Math.min(samples, wins)]` 在 samples≥4 且全胜时取到 undefined | `realmCombatBoundary.spec.ts:52` | 旧实现返回 NaN，顺着离线收益/远征结算一路传出 |
| 22 | `46fe12d1`：到了大道尽头就别说还有下一境。`realmDef(major+1)` 与 `SUB_NAMES[sub]` 两头 `Math.min` 静默回绕 | `realmCombatBoundary.spec.ts:81` | 末境圆满的 `targetLabel` 非空（「混沌道祖·一层」），而 `ready=false`；属性要求 null |

## 第二轮：15 个历史缺陷（11 个 spec）

本批优先补此前没有碰过的类别：事件效果与灵兽池、装备共鸣、成就品质、称号拥有权、
坊市换代、天道契约、挑战书扣费、战斗组合技与闪避/先手边界。每条都先用提交 diff
还原旧实现、确认属性当场红（见下「故障注入验证」），再恢复当前实现跑绿。

| # | 历史 Bug 与证据 | 属性用例 | 旧实现为什么红 |
| --- | --- | --- | --- |
| 23 | `01692e39`：品质成就读的是「此刻背包最高的那件」；分解掉神品后进度从 8/8 掉回 0/8，已解锁成就与进度条同屏打脸 | `achievementQualityPeak.spec.ts:56` | 旧读法等价于 `highestOf(当前背包)`；拾得 6 档、分解后再读只剩低档，读数回落 |
| 24 | `1604bb4d`：事件随机赠灵兽只排除仙/神品，境 0 与境 20 同一个池子；天品占 24%，入门就能白捡 | `eventGiftPool.spec.ts:28` | 旧池在境界 2 就含 `profound` 档（摇光鹿），超过 `spirit.rank + floor(major/3)` 的上限 |
| 25 | `92a0d159`：赤炎火域（境界 2）唯一的 fire 专属机缘写着 `minRealm: 3`，按境界带过滤后一条都抽不到；标签池里有 1 条，所有旧判据仍绿 | `eventGiftPool.spec.ts:85` | 带内可用机缘为 0，而判据只问「标签池里有没有」，不问「够不够得着」 |
| 26 | `eeed3858`：鲲鹏被同品阶的海蜃鲸在历练/际遇/闪避每个词条上压过；玄冥玄武被镇岳尊逐条压过。灵兽位只有一个，弱势那只没有存在理由 | `petLadderBalance.spec.ts:33` | 同品阶内「a 覆盖 b 的全部词条且逐条 ≥、至少一条 >」成立，属性逐个点名 |
| 27 | `daf13c61`：五套共鸣只挂两个 hook —— 铁壁=神铠（保命）、星斗=仙甲=混沌（开战盾）；后期凑齐一套拿到的和早期一样 | `equipResonance.spec.ts:63` | 3 套共用 `astral`、2 套共用 `ironwall`；且 `setHookMods` 对 astral 三套产出同一签名 |
| 28 | `115ecd3f`：288 个装备模板里 4 件 tier 5/6/13 的高阶装没有 `fixedMods`，描述许诺「坚韧异常」「压得住心神」，面板只有基础属性 | `equipResonance.spec.ts:139` | `tier >= 5` 且 `fixedMods` 为空，属性列出妖筋护腕等四件 |
| 29 | `51c89511`：胜局归因里七处 `styleHints` 填了 `cangfeng`，而它从来不是六个流派之一；没炸只因胜局 `directions` 恒为 `[]` | `battleAnalysisHints.spec.ts:47` | 随机战报的 finding 里出现 `cangfeng`，无法在 `BUILD_STYLES` 解析 |
| 30 | `0f235eed`：玄罡反震只在 `isZero(target.shield)`（护盾恰好被打光）时触发；罡盾流一层盾打光不再生，盾破往往就是败局已定，五界增益 0/0/0/-3/-13 | `combatComboRules.spec.ts:55` | 盾从未被打穿、却吸收了伤害的战斗里，一次「玄罡反震」都没有 |
| 31 | `d6f62d55`：锋连诀的触发条件含 `selfPct > 0.9`，挨超过一成伤害就永远触发不了；文案说的「满血追击」描述的正是这条几乎不可能发生的旧机制 | `combatComboRules.spec.ts:115` | 第一次会心发生在气血 69.5%、对手仍存活时，没有接上锋连诀 |
| 32 | `08dbce3f`：同一个闪避概念两处各算一遍 —— 宿主 `Math.max(0, …)` 无上限，库侧封顶 0.95；堆闪避在宿主侧等于无敌 | `combatDodgeAndSpeed.spec.ts:56` | 闪避堆到 500%、敌方命中 0 时，敌方出手全部落空、`hitsLanded === 0` |
| 33 | `86a30bc7`：先手判定写的是 `pSpeed = 1 + modOf(mods,"speed")`、`eSpeed = eEff.speed`；敌人身上的 speed 词条（追风契「敌方速度 +20%」）从未生效 | `combatDodgeAndSpeed.spec.ts:117` | 玩家词条低于敌方时仍判玩家先手；敌方速度读数恒为基础值 1 |
| 34 | `86a30bc7` + `db1c5bf2`：断源契 `rules: { shieldCapRatio: 0.5 }` 与引擎兜底 0.5 恒等，30 组战报差异 0；另四份契写 `rules: {}`，让「每份契都是纯逆境」的判据恒真空转 | `pactRules.spec.ts:66` | 带 rules 的契约按语义合并后与兜底完全相同，玩家仍按倍率付道源 |
| 35 | `63858bce`：货架按 `idx` 认货，跨换货窗口的瞬间点「购买」会扣旧价、成交同号新货；灵石照扣、品相与标价全对不上 | `marketExpiry.spec.ts:41` | 旧 `buy` 返回 `ok` 并扣灵石，而屏幕上的那格旧货没卖出去 |
| 36 | `9a66cf15`：`titleMods` 把佩戴中称号的 mods 并进面板却不查拥有权，名号页又锁死没有「卸下」；坏档/越权直写可永久戴着未获得的真实称号 | `titleOwnership.spec.ts:30` | 未拥有的 `ti_dacheng` 在 `sanitize()` 后仍戴着 |
| 37 | `f830ee85`：`undertakeChallenge` 先扣 15 道源再校验 `worldId`，非法世界静默扣费、无结算无回滚 | `challengeFeeOrder.spec.ts:38` | 非法世界返回 null，但道源少了 15 |

### 故障注入验证（第二轮）

每条都改回旧实现跑一次、确认属性点名反例，然后用 `git checkout -- <文件>` 恢复。
下表是注入点与属性当场报出的反例（全部已恢复，`git status` 对这些产品文件为空）。

| 注入的旧行为 | 属性当场报出 |
| --- | --- |
| 撤掉宿主闪避的 `Math.min(0.95, …)` | 敌方出手全部落空（`hitsLanded === 0`） |
| 先手改回 `1 + modOf(…)` / `eEff.speed` | 玩家词条低于敌方却仍先手 |
| 玄罡触发改回 `isZero(target.shield)` | 盾吸收 3230、容量 516366，零次反震 |
| 锋连诀加回 `selfPct > 0.9` | 69.5% 气血会心、对手 99% 存活，没有锋连诀 |
| 删掉 `buy` 的 `expired` 守卫 | 跨窗口购买返回 `ok` |
| 删掉 `sanitize` 的「未拥有称号清理」 | `ti_dacheng` 仍戴着 |
| 把世界校验挪到扣费之后 | 非法世界扣 15 道源 |
| 去掉 `randomGiftPets` 的品阶上限 | 境界 2 的池子里出现 `profound` 摇光鹿 |
| 把 `ft_chiyan_huoling` 的 `minRealm` 改回 3 | 赤炎火域（境界 2）零可用机缘 |
| 鲲鹏 mods 改回 25/8/12 | 被海蜃鲸逐条压过 |
| 去掉妖筋护腕的 `fixedMods` | tier 5 的「越用力绷得越紧」只有基础属性 |
| 把仙甲共鸣的 hook 改回 `astral` | astral 共用两套、mods 签名只剩 3 种 |
| 把断源契 rules 改回 `{ shieldCapRatio: 0.5 }` | 与兜底恒等，判据点名 |
| `mergeQualityPeak` 改成只读 current | 拾得第 5 档后读数从 6 回落到 5 |
| 胜局 finding 塞回 `styleHints: ["cangfeng"]` | 「cangfeng」不是真实流派 |

## 不变量守卫（8 条；不声称旧实现必红）

这些用例守的是「修复之后仍然必须成立」的口径，或者旧实现本来就没坏、只是没有判据钉住。
它们同样贡献随机/枚举覆盖，但不计入上面的 22 条。

| 属性 | 用例 | 守什么 |
| --- | --- | --- |
| 掉落表概率有限非负、声明的上限在 `(0,1]` | `dropReward.spec.ts:99` | `ISS-030`（`d26fb7b1`）的钳制口径；原始 `chance` 可大于 `chanceCap`，最终钳制在 `afterWin`，故这里只守表的元数据 |
| 弟子境界门与确定性 | `apprenticeSeek.spec.ts:94` | 任意 (境界,等级) 取到的丹 `minRealm ≤ major`，同输入两次同结果 |
| 秘境代价文案与结算同源 | `secretRealmCost.spec.ts:94` | `entryCostText` 的数必须来自 `entryCostOf`，不许另写一份 |
| 天时确定性与输入敏感 | `weatherTribulation.spec.ts:100` | 同一 (境界,天时) 恒得同一劫型；换天时/境界至少能改变它 |
| 时钟回拨不产出 | `offlineTime.spec.ts:121` | 未来 `lastActiveAt` 返回 null 且不动修为/灵石（`docs/development.md:9624` 记录过这条当时「没被钉住」） |
| 无草可卖不发灵石 | `marketHerbs.spec.ts:112` | 失败路径的底线：不成交就不入账 |
| `seedOf` 确定性 | `determinism.spec.ts:40` | 同一 (目标 id, 世号) 恒同、uint32、不同输入不撞；`ad9d3569` 的地基 |
| 到顶判定与合法边界一致 | `realmCombatBoundary.spec.ts:120` | `atMaxRealm` 只在末境圆满为真，不许 NaN/越界绕过 |

## 文件统计（只记文件数，不记用例条数）

仓库规范只把 spec **文件数**写进文档：用例条数每次随加删变化，
真实数由 `bun run test:report` 每次自己打出来。当前目录共 **22 个 spec**（2757 行）
与 1 个 145 行的装置。

| 文件 | 批次 | 行数 |
| --- | --- | ---: |
| `src/test/propertyHarness.ts` | 装置 | 145 |
| `src/core/property/dropReward.spec.ts` | 首批 | 144 |
| `src/core/property/apprenticeSeek.spec.ts` | 首批 | 119 |
| `src/core/property/secretRealmCost.spec.ts` | 首批 | 123 |
| `src/core/property/pillLadder.spec.ts` | 首批 | 167 |
| `src/core/property/auditIdentity.spec.ts` | 首批 | 128 |
| `src/core/property/weatherTribulation.spec.ts` | 首批 | 125 |
| `src/core/property/saveImport.spec.ts` | 首批 | 168 |
| `src/core/property/offlineTime.spec.ts` | 首批 | 152 |
| `src/core/property/marketHerbs.spec.ts` | 首批 | 126 |
| `src/core/property/determinism.spec.ts` | 首批 | 115 |
| `src/core/property/realmCombatBoundary.spec.ts` | 首批 | 133 |
| `src/core/property/achievementQualityPeak.spec.ts` | 第二轮 | 125 |
| `src/core/property/eventGiftPool.spec.ts` | 第二轮 | 111 |
| `src/core/property/petLadderBalance.spec.ts` | 第二轮 | 76 |
| `src/core/property/equipResonance.spec.ts` | 第二轮 | 162 |
| `src/core/property/battleAnalysisHints.spec.ts` | 第二轮 | 128 |
| `src/core/property/combatComboRules.spec.ts` | 第二轮 | 174 |
| `src/core/property/combatDodgeAndSpeed.spec.ts` | 第二轮 | 166 |
| `src/core/property/pactRules.spec.ts` | 第二轮 | 95 |
| `src/core/property/marketExpiry.spec.ts` | 第二轮 | 80 |
| `src/core/property/titleOwnership.spec.ts` | 第二轮 | 72 |
| `src/core/property/challengeFeeOrder.spec.ts` | 第二轮 | 68 |
| **spec 合计** | | **2757** |

## 没覆盖的 Bug 与原因

- `2d3b908c`「gameNowSec 其实返回毫秒」：缺陷在 Vue 视图把毫秒又乘 1000，核心侧的
  `enlightenCooldownMs` 本身是纯的；要抓它得跑视图/源码接线，已有
  `enlightenCooldown.spec` 的「同一把尺量两次」守着，本目录不重复。
- `99ed4129`「渡劫结算的天时按错境界取」：它没有可观察的纯函数出口 —— 结算是随机的，
  预览与实算的一致性只能靠静态接线判据（已有 `tribulationWeatherParity.spec`）。
  属性测试若自己复算算式，测的是「我以为的调用关系」，不是产品。
- `7a66ee18`「六个流派共用一条随机流」：每个流派的推演结果没有导出，公开 API 只能看到
  `viableStyles` 聚合值；本属性守的是「同一场可复现」，无法从外部观察「列表位置影响运气」。
- `68d6a510`「掉落丹药 52% 是过时品阶」：`randomDropPill` 用全局 `rng`，不能在测试里
  注入随机源；统计抽样会变成 flaky 判据。已有 `dropPillLadder.spec` 守品阶阶梯。
- `5cd83675`「坏档重复条目四族收口」：需要构造 store 级重复分片并重新水合；
  已有 `importCorruption.spec` / `storeResilience.spec` 覆盖，本目录只守导入的原子性。
- `0accc601`「破境增益板计入 luck」：读数在 `breakthroughInfo` 的 store 组装里；
  本目录守了到顶边界，luck 折算已有 `breakthroughRateCap` 一族判据。
- `09351516`「缺席只记一本账」：缺陷在 `engine.tick` 的盖章基准，纯属性需要驱动引擎
  tick；已有 `absenceLedger.spec` 的静态+行为两层判据。
- `85a9507b`「满级归来账说可尝试突破」：是文案分支；本目录的到顶边界属性覆盖了
  `targetLabel=null` 的数据侧，文案仍归 `apexCultivation.spec`。

第二轮仍未覆盖的：

- `fe461c48`「际遇丹药按境界差衰减」：`randomEventPill` 用全局 `rng`，不能在测试里
  注入随机源；统计抽样会随种子与执行顺序漂，已有 `eventEngine.spec` 的固定抽样判据。
- `f830ee85`「试炼首通才发道源」的另一半：`challengeTrial` 要走真实 gauntlet 与
  store 编排，确定性 clear 依赖玩家状态；本批只收同提交的「先校验后扣费」，
  首通发赏已有 `trialForecast.spec` 的预览/真打同源判据。
- `63858bce` 的悬赏交货分支：同一 bug 的 `bounty.claim` 侧需要另一套 store 夹具；
  本批守了货架购买这一侧，悬赏侧已有 `bounty.spec` 的换单注入。
- `36fef368`（试炼回报单调）、`e667b243`（道途净亏）、`5aff974a`（道途章法数字）、
  `84f9fdf5` / `df1a622b`（天界规则文案）：这些提交的回归判据本身已是对全表/全组合的
  穷举，再造一份属性只是同一断言的副本，故未收进本目录。
- 转世/道果两条「字段看起来实现了、其实没有」：`5f5a5a4c` 的 `nextLinggen` 兜底与
  `bda28fe1` 的 `LifeRecord.bond` 都是**正常路径不执行 / 无行为**的死代码；属性只能量
  「行为等价」，抓不到死代码，已由 `game.spec` 与 `typeFieldCoverage.spec` 的源码层判据守。

## 发现的疑点（未修，供后续判断）

1. **导入路径与确认框对 `exportedAt` 的口径不同。** 生成器第一次跑到
   `seed=4290003921` 的输入 `{game:"xuanshu",version:2,exportedAt:"x",data:{player,game}}`：
   `importRejectReason` 返回 null（校验通过），`inspectImportText` 返回 null（确认框不开）。
   真实导出一定写数字 `Date.now()`，所以正常产品路径走不到；但两份判据对「什么算可导入」
   仍不一致。属性生成器已收窄到「数字 exportedAt」以避免误报，这一处留给后续决议。
2. **`dropEntriesFor` 的 `chance` 可以大于 `chanceCap`。** 这是有意的：钳制发生在
   `afterWin` 的判定前，表只声明上限。属性 `dropReward.spec.ts:99` 因此只核上限元数据，
   不直接比较 `chance <= chanceCap`；把两者混为一谈会写出与实现相反的判据。
3. **秘境端点的 `(1,6]` 是跨全部道源秘境的宽松界。** 原始提交的 `[3,6]` 只对
   tier 21 基准那一档成立；门槛更高的秘境（如境 12/15/18）从自己的门槛到最高境的
   实际倍率更小。属性按「每处秘境自己的门槛」比，故用 `(1,6]`，避免把正常设计判红。
4. **法则 J 的豁免名单是从 `pillValue.spec` 复制的。** 若哪天 `docs/alchemy.md` 改了
   豁免理由，本属性不会自动发现；现有 `pillValue.spec` 会回查文档，二者分工：
   它守「豁免名单有据」，本属性守「未被豁免的每一对偏序」。
5. **神品灵兽的同档预算极差仍是 1.85 倍。** 白泽 0.41（际遇/突破/悟性向）、
   镇岳尊 0.76（防御/气血/减伤向）。`eeed3858` 修掉的是**严格支配**（每个词条都压过），
   不是预算极差；当前数据严格支配已清零，但同档最弱与最强仍差近一倍。未写成判据：
   1.3 倍阈值是拍出来的，提交也只说「收窄」未承诺上限，写死会把未来的设计取舍判红。
   留给平衡轮决定「同档该不该有预算上限」。

## 范围确认

本轮只新增/修改以下路径，未改产品源码、既有 spec、`package.json` 或 `vite.config.ts`：

```text
 M docs/verification/property-tests.md
?? src/core/property/achievementQualityPeak.spec.ts
?? src/core/property/battleAnalysisHints.spec.ts
?? src/core/property/challengeFeeOrder.spec.ts
?? src/core/property/combatComboRules.spec.ts
?? src/core/property/combatDodgeAndSpeed.spec.ts
?? src/core/property/equipResonance.spec.ts
?? src/core/property/eventGiftPool.spec.ts
?? src/core/property/marketExpiry.spec.ts
?? src/core/property/pactRules.spec.ts
?? src/core/property/petLadderBalance.spec.ts
?? src/core/property/titleOwnership.spec.ts
```

故障注入验证期间临时改过 `combat.ts`、`battleAnalysis.ts`、`eventEngine.ts`、
`stores/market.ts`、`stores/player.ts`、`challenge.ts`、`data/pets.ts`、`data/equipment.ts`、
`data/equipSets.ts`、`data/events.ts`、`data/pacts.ts`、`qualityPeak.ts`，每次都用
`git checkout -- <文件>` 恢复；这十二条路径的 `git status --short` 为空。

工作区里其他 `M` / `??` 是并行任务的改动（如 `src/core/formal/`、`src/test/specKit.ts`、
`src/core/*.spec.ts` 的表驱动合并），不属于本交付。
