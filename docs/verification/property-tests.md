# 属性测试：把历史 Bug 变成可复现的随机反例

本页记录 `src/core/property/` 的属性测试：从 `docs/development.md` 的轮次结论与
git 历史里挑出**真实修过的缺陷**，把它们的修复条件写成「任意输入都该成立」的性质，
而不是只复述某一条手写样例。当前包含四批：首批 11 个 spec，第二轮扩面 11 个 spec，
第三批建立历史 Bug 登记表并补 7 个 spec，第四批把登记表里「可转未做」的项落成属性，
补 4 个 spec。

## 结论

- 本目录共 **33 个 spec + 1 个装置**；其中 **50 个历史缺陷在旧实现上会红**
  （首批 22 + 第二轮 15 + 第三批 8 + 第四批 5）。另有 **4 条历史问题只能以守卫形式覆盖**
  （悬赏贡器点选交付、道果出口余额、转世灵根所见即所得、顿悟冷却单位），
  以及第三批的纯读数守卫（面壁读数、试炼预览与真打同源）。各文件里的防空转前提
  （池子随境界单调、坏值夹取、空表读数、空转下限）不单独计入 Bug 数。
- **历史 Bug 登记表共 67 条**：前两批 37 条（见本页两张映射表），第三批新筛 30 条
  （见下「第三批登记表」）。67 条里属性目录覆盖 54 条（50 条旧实现会红 + 4 条守卫），
  未属性覆盖 13 条（已有其他判据 7、可转未做 0、不可转 6）。
- 累计覆盖 **50 个提交**：首批 18 个，第二轮 15 个，第三批 12 个，第四批 5 个。第三批补上了
  **面壁破执两档、试炼首通、际遇/掉落丹药境界差、悬赏灵草价锚、贡器点选、
  离线过期 buff、此世功业达成、坏档道号、转世预览、道果原子花费、顿悟冷却区间、
  试炼预览同源**；第四批补上了 **问卦先摇后扣的原子性、离线残页/装备的模式倍率、
  离线普通战的资源偏向、终局五天规则文案与实算的同源、引擎掷槽位不掷空槽位**。
- 全部固定种子，无新增依赖；`bun run type-check`、`vp lint`、`vp fmt --check`
  在本目录均 0 error；属性目录连续跑两次结果一致。

```bash
cd /workspace/xian
bun run test -- src/core/property
```

实测输出（两次均通过；此处只摘录文件级结果，时长随并行负载浮动）：

```text
Test Files  33 passed (33)
  Duration  ~1.8s / ~1.5s   （同一目录连续两次；并行负载下浮动）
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

## 第三批：历史 Bug 登记表（30 条新筛，合计 67 条）

前两批的 37 条已在上两张映射表里逐条登记，本表不再重复细节。第三批从
`docs/development.md` 的轮次结论与 `git log` 的 fix/修复类提交里**再筛 30 条**
已修、可追溯的历史问题，逐条标出当前的属性覆盖状态。

```text
登记总数        37（前两批，引用） + 30（本表） = 67
属性目录覆盖    54 = 37（旧实现会红） + 8（本批旧实现会红） + 4（守卫） + 5（第四批收口）
未属性覆盖      13 = 7（已有非属性判据） + 0（可转未做） + 6（不可转）
```

### 本批新属性覆盖的 8 条（旧实现会红）

| # | 历史 Bug 与证据 | 类别 | 属性用例 | 旧实现为什么红 |
| --- | --- | --- | --- | --- |
| 38 | `fe461c48`：境界 20 抽际遇丹药，37% 拿到灵品及以下；权重缺境界差衰减（`docs/development.md:4564`） | 际遇/丹药 | `economyResidual.spec.ts:70` | 固定种子抽 400 次，旧实现高品阶约 155、低品阶约 245；属性要求高 ≥ 低 |
| 39 | `68d6a510`：掉落丹药 52% 是过时品阶；第 67 轮只改了际遇那条路 | 掉落/丹药 | `economyResidual.spec.ts:96` | 同一串随机数下旧实现高品阶约 177、低品阶约 223；`randomDropPill` 漏了衰减 |
| 40 | `c5814fe4`：悬赏灵草用 `herbBuyPrice` 当价锚，750 石/株，而货架购入约 7 石/株；无限套利 | 悬赏/交货 | `marketResidual.spec.ts:36` | 随机境界 0 每株 750 ≥ 货架 7.20 —— 买草交悬赏净赚 |
| 41 | `423619cc`：面壁破执只有一档报酬，任何剩余时长都是正收益，「按钮没有判断」（`docs/development.md:20061`） | 闭关/顿悟 | `cultivationResidual.spec.ts:37` | 剩余 12.5% 时旧实现仍给强档「道心通明」，而契约要求深执给「静心凝神」 |
| 42 | `f830ee85`：试炼每次 clear 都发 45/52 道源，入场仅 15，复刷净赚；改为仅首通发赏 | 天界试炼 | `trialResidual.spec.ts:54` | 「绝境试炼」第二次通关旧实现仍报 47 道源赏，属性要求第二次净变化只有 `-entryCost` |
| 43 | `f66fbc7f`：离线单次结算直接读 `finalStats`，已过期 buff 对整段离线全程生效 | 离线结算 | `offlineResidual.spec.ts:44` | 离府 122 秒、buff 已挂 91351 秒：旧实现有 buff 修为 +261.69，无 buff +182.39 |
| 44 | `42ccdb86`：「此世功业」敌手/器谱/破界三条 `full` 写死 `false`，汇总永远到不了 8（`docs/development.md:9453`） | 历世/转世 | `samsaraResidual.spec.ts:28` | 玩家认得 ≥1 种敌手时旧实现 `full=false`，按来源应为 `true` |
| 45 | `7edef765`：坏档里的道号原样印出；`sanitize()` 修了十几个字段，唯独没修 `name`（`docs/design.md:5397`） | 坏档/存档 | `badSaveResidual.spec.ts:39` | 数字/对象/超长串/控制字符进来后旧实现不裁不转，界面把残留物当真名印出去 |

### 本批以守卫覆盖的 4 条（原缺陷在视图/死代码，属性守同一机制的核心不变量）

| # | 历史问题与证据 | 类别 | 守卫用例 | 为什么只能守不能红 |
| --- | --- | --- | --- | --- |
| 46 | `b1e0a119`：悬赏贡器自动取行囊第一件够格兵刃；`claimEquip` 曾是死代码 | 悬赏/交货 | `marketResidual.spec.ts:77` | 原缺陷在视图没有接上点选面板；store 层 `claimEquip` 本来就正确。守卫「只交点选件、缺 uid/不够阶不许成交」 |
| 47 | `c80e0048`：「道果没有任何消费出口」是假的（历世试炼、换世重掷两个出口），而判据只查手写清单（`docs/development.md:16188`） | 转世/道果 | `samsaraResidual.spec.ts:86` | 原问题是静态承诺与清单型判据，已在 `daoFruitOutlets.spec` 反向扫描；本属性守余额花费原子 |
| 48 | `5f5a5a4c`：转世 `nextLinggen ?? rollLinggen(...)` 是二次 roll 的死兜底，正常路径不可达 | 转世/道果 | `samsaraResidual.spec.ts:121` | 死代码在正常路径不执行，行为判据挡不住；本属性守「确认后拿到的一定是预览那枚」 |
| 49 | `2d3b908c`：顿悟冷却那一行把毫秒的 `gameNowSec` 又乘 1000，剩余被夹成 0，v-if 恒假 | 闭关/顿悟 | `cultivationResidual.spec.ts:171` | 原缺陷在 Vue 视图接线；本属性守核心 `enlightenmentCooldownMs` 在任意真实时刻落在 `[0,300000]` |

### 登记表 #50–#67：第四批收口后的状态

| # | 历史 Bug 与证据 | 类别 | 状态与原因 |
| --- | --- | --- | --- |
| 50 | `7419b209`：到顶玩家主线停在 28/32，末四条赏格未发（`docs/development.md:9398`） | 进度/终局 | **已有非属性判据**：`mainChainApex.spec` 已量「一次结算推到 length」 |
| 51 | `ef26fbf6`：秘境「禁疗」把层间 20% 回血一起否掉（`docs/development.md:21738`） | 秘境/文案 | **已有非属性判据**：`secretRealmHealScope.spec` 守语义 |
| 52 | `609f6cdc`：同行帖一个 `v-else` 装四种处境，历尽后仍承诺「新的相遇会自己找上来」（`docs/development.md:21021`） | 道侣/文案 | **已有非属性判据**：`bondQuiet.spec` 十档分支 |
| 53 | `7a66ee18`：六个流派预估共用一条随机流，列表位置影响运气（`docs/development.md:2388`） | 远征/预估 | **已有非属性判据**：`expedition.spec` 源码层（必须 `rngFor`）+ 行为层；公开输出只有聚合 `viableStyles`，单流派判定不可观察 |
| 54 | `9fc6ac39`：天时兜底把「池名写错/条 id 认不出」伪装成清和（`docs/development.md:21673`） | 天时 | **已有非属性判据**：`weatherPoolCoverage.spec`；运行期数据合法，属性无法触发配置错误 |
| 55 | `36fef368`：十道试炼九道奖励同一个数，难度与回报不同向（`docs/development.md:4362`） | 试炼/平衡 | **已有非属性判据**：`celestialCaliber.spec` 已按难度排序验奖励不回落 |
| 56 | `76e178d2`：越难的天界给得越少，奖励未随层级递增（`docs/development.md:5950`） | 天界/平衡 | **已有非属性判据**：`celestialReward.spec` |
| 57 | `4ddd95d3`：先扣悟道点、再摇卦，那条 throw 一旦真抛，钱白扣（`docs/development.md:14308`） | 卦象/原子性 | **属性覆盖（第四批）**：`divinationAtomic.spec.ts`。诚实随机源走不到那条 throw，但 `askDivination(rand)` 的 `RandomService` 是公开参数，注入一个 `chance()` 抛错的实现即可从行为层守原子性；旧顺序在异常抛出时余额已少 `DIVINATION_COST` |
| 58 | `06e11663`：离线残页/装备掉落漏乘模式倍率，与在线 `afterWin` 不同源 | 离线/掉落 | **属性覆盖（第四批）**：`offlineRewardFactors.spec.ts` ①。每胜场残页与装备件数必须按 `modeDef.rewardMult` 与寻常游历成比例；旧实现三档相同 |
| 59 | `67168cd3`：区域资源偏向只对离线首领生效，普通战没进 | 离线/世界偏向 | **属性覆盖（第四批）**：`offlineRewardFactors.spec.ts` ②。换偏向、同一随机流：对应渠道必须变多（非丹药档另要求其余四个渠道一分不动）；旧实现五个渠道全不动 |
| 60 | `84f9fdf5`：终局五天规则两个方向都对不上（`docs/development.md:23650`） | 天界/规则 | **属性覆盖（第四批）**：`celestialRuleParity.spec.ts`。按「世界 × 文案行」「世界 × 顶层规则键」抽样：至少一条带数、文案里的数实现里找得到、顶层键必须被文案提到；旧万刃天/旧无相天全是形容，当场红 |
| 61 | `a4c2ef3c`：引擎掷槽位会掷到「一件模板都没有」的空槽位 | 引擎/掉落 | **属性覆盖（第四批）**：`engineSlotRoll.spec.ts`。引擎公开装配接口收任意 `slots`/`templates`，给一份「部分槽位没有模板」的合法配置即可；旧实现从全部槽位里掷，掷中空槽就抛 |
| 62 | `bda28fe1`：`LifeRecord.bond` 注释写着「本世关系结局」，实际既没写过也没读过（`docs/development.md:22895`） | 转世/死字段 | **不可转**：删除死字段，没有可观察行为；已有 `typeFieldCoverage.spec` |
| 63 | `1852aa9e`：「不可逆的人生选择」标着尚无宿主，而逆旅契早就做了（`docs/development.md:16388`） | 数据/元数据 | **不可转**：登记位与实现的元数据，无外部行为 |
| 64 | `f76c8dcb`：轮回台账三档相加 40，而副题写「36 项」（`docs/design.md:4923`） | 显示/文案 | **不可转**：视图取数文案；已有浏览器门量渲染后的数 |
| 65 | `9f535970`：建筑卡的「现 / 将」来自两个不同的集合（`docs/development.md:9074`） | 显示/洞府 | **不可转**：视图拼装错误，核心侧两组数各自正确 |
| 66 | `dcd91c8f`：只读页仍跑「归来结算」，加的钱永远进不了档 | 视图/生命周期 | **不可转**：`saveReader` 的页面级短路，属于视图生命周期 |
| 67 | `1ffcddfd`：「去服药」点进去是装备页，链接只送到书的封面（`docs/development.md:10284`） | 路由/接线 | **不可转**：路由落点接线，核心无出口 |

### 第四批：5 条登记项「可转未做」的落点

这 5 条原先都判「可转、本批未做」。逐条核下来**全部可转**，各自的入口与判定口径如下
（不写用例条数，文件级落点见末尾统计表）。

| # | 属性文件 | 输入与判定 | 旧实现为什么红 |
| --- | --- | --- | --- |
| 57 | `divinationAtomic.spec.ts` | 任意起始悟道点 × 第 1~18 次 `chance` 调用中的某个抛错点。抛错 ⇒ 余额不变、无卦在身、异常照常上抛；不抛错 ⇒ 恰好扣 `DIVINATION_COST`、卦在身。悟道点不足时早退不许扣钱 | 旧顺序先 `spendSmall` 再 `drawHexagram`，异常抛出时余额已少 2 点。诚实随机源走不到那条断言（`castLines` 必成六爻），但 `RandomService` 是公开参数，注入一个 `chance()` 抛错的实现即可从行为层触发 —— 这比源码层「两行 indexOf 谁在前」更贴近契约 |
| 58 | `offlineRewardFactors.spec.ts` ① | 固定种子、玩家、世界与时长，只换模式：残页与装备件数的「每胜场产出」必须按 `modeDef.rewardMult` 与寻常游历成比例。容差只留两次 `Math.round` 的取整噪声；装备件数从归来卷轴的「另有 N 件寻常之物」反推（`6 + N`），绕开 6 件实发上限 | 旧实现残页写死 `wins * 0.15`、装备漏乘 `modeDef.rewardMult`，三档的每胜场产出完全相同（1.0 倍而非 1.4/1.9/2.4 倍） |
| 59 | `offlineRewardFactors.spec.ts` ② | 同一随机流下只换本世偏向：对应渠道必须变多，且不超过单次 `+15%` 的上界；其余四个渠道一分不动。丹药档因「丹药条数改变会改变后续随机流消耗」只守「真的变多」，跨渠道隔离交给其余四档 | 旧实现只把偏向接进 `afterWin`，离线普通战按期望整段结算时一条都没乘 —— 五个渠道的增量全是 0 |
| 60 | `celestialRuleParity.spec.ts` | 按「世界 × 文案行」「世界 × 顶层规则键」抽样：每个世界至少一条带数；文案里的每个数都能在 `rules`/`foes` 找到同一个（容差 1、比例与百分数互认、减量写法认 1-n）；`rules` 的顶层标量键至少被一条文案提到。跑完断言五天、每条文案、每个键都被扫到 | 旧万刃天三条文案全是形容（「受击反制收益极高」在 `rules` 里什么都没有），旧无相天三条也没提 `enemyExtraMods.critRate`；两条都红在「至少一条带数」 |
| 61 | `engineSlotRoll.spec.ts` | 用引擎公开的 `createEquipmentSystem(config)`，给任意合法的「部分槽位没有模板」配置，连续 `generate` 不许抛、只出有内容槽位的模板；全空时错误信息必须说清「层级 N 没有任何可掉落的模板」；`opts.slot` 点名空槽位必须报错并指名道姓 | 旧实现从全部可掉落槽位里掷，掷中空槽位就抛 `层级 N 的槽位 X 没有任何模板`。缺陷跨包，但公开配置入口就是夹具入口，不需要改引擎源码 |

第四批的夹具口径（都写在各 spec 文件头）：

- `divinationAtomic`：不伪造卦象，只把公开的 `RandomService` 换成一个在指定调用点抛错的实现；
  测的是「失败时资源与状态不许落一半」，仍保留既有 `divinationCost.spec` 的源码顺序判据。
- `offlineRewardFactors`：每次运行 `resetPinia()`，在 `try/finally` 里把全局单例 `rng.rand`
  换成固定种子 `mulberry32`，结束后无条件还原；世界用一份最小 `mortalWorld`
  （青云山麓、`eventTags: []`），离线际遇回落到四条默认通用际遇，不给残页，
  故「残页 = wins × 0.18 × 模式倍率」这条差分不被际遇收益淹没。
- `celestialRuleParity`：静态数据无法「造输入」，故随机的是遍历顺序；末尾的反空转
  断言保证五天、每条文案、每个顶层键都真的被扫到，而不是靠抽样碰巧绿。
- `engineSlotRoll`：`wanxiang-engine` 在开发配置里按包名指到 `packages/engine/src`，
  属公开依赖而不是被测宿主的私有实现；连第三参数 `newUid` 也固定，实例 uid 不掺 `Math.random`。

### 故障注入验证（第三批）

每条新属性都临时改回旧实现跑一次、确认属性点名反例，随后 `git checkout -- <产品文件>`
恢复；下表是注入点与属性当场报出的反例。恢复后产品源码 `git diff` 为空。

| 注入的旧行为 | 属性当场报出 |
| --- | --- |
| `faceWallRewardFor` 改回恒定强档 | 剩余 355.1/2851.1 秒（12.5%）该给 `enlighten_cult`，实际给了 `enlighten_cult_strong` |
| `challengeTrial` 的 `firstClear` 恒 `true` | 「绝境试炼」已破过，第二次通关仍报 47 道源赏 |
| `randomEventPill` 去掉境界差衰减 | 境界 20 抽 400 次：高品阶 155、低品阶 245 |
| `randomDropPill` 去掉境界差衰减 | 境界 20 掉 400 次：高品阶 177、低品阶 223 |
| 悬赏灵草改回 `herbBuyPrice` 基准（750 石/株） | 境界 0：每株 750.00 ≥ 货架购入 7.20 |
| `settleOffline` 去掉 `pruneBuffs(nowMs)` | 离府 122 秒、buff 已挂 91351 秒：有 buff +261.69、无 buff +182.39 |
| 功业三条改回 `full: false` | 功业「敌手」`full=false`，按来源应为 `true` |
| `sanitize()` 去掉道号规整 | 控制字符（`"\t\n "`）进来后，道号仍是空白而不是默认道号 |

### 故障注入验证（第四批）

与第三批同一流程：临时把产品改回旧行为跑一次、确认属性点名反例，随后
`git checkout -- <文件>` 恢复；下表是注入点与当场报出的反例。恢复后这四个产品路径的
`git status --short` 为空。

| 注入的旧行为 | 属性当场报出 |
| --- | --- |
| `divinationService` 把 `spendSmall` 换回 `drawHexagram` 之前 | 最小反例 `{wudao:2, failAt:1}`：摇卦抛错时悟道点被白扣 4 → 2 |
| `offline.ts` 残页去掉 `modeDef.rewardMult`、装备同样去掉 | `deep` 的残页每胜场 0.1797，按 ×1.4 应为 0.2516（差 0.0719 > 取整容差 0.0017） |
| `offline.ts` 普通战五处 `biasChanceMult` 全摘掉 | 偏向「草木丰饶」应让灵草变多，实测没有一笔增量（无偏向 806） |
| `data/endgame.ts` 万刃天文案换回旧三句 | 万刃天 3 条规则一条带数的都没有（抽查「受击反制收益极高」） |
| `data/endgame.ts` 星陨天文案把 +25% 改成 +30% | 星陨天文案里的 30 在 `rules`/`foes` 里找不到同一个数 |
| `packages/engine/src/equipment.ts` 掷槽位改回从全部 `dropSlots` 里掷 | 最小反例 `{mask:1, tier:0, seed:0}`：第 2 次 `generate` 掷到空槽位 `body` 并抛错 |

## 不变量守卫（前两批 8 条；不声称旧实现必红）

这些用例守的是「修复之后仍然必须成立」的口径，或者旧实现本来就没坏、只是没有判据钉住。
它们同样贡献随机/枚举覆盖，但不计入上面的 37 条。第三批的守卫单列在下面。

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

### 第三批新增守卫

这些用例对应登记表 #46–#49 与面壁读数；它们不声称旧实现必红，守的是修复之后
仍必须成立的口径，或原缺陷不在本目录可执行的视图层、只能守同一机制的核心不变量。

| 属性 | 用例 | 守什么 |
| --- | --- | --- |
| 面壁读数三件事同源 | `cultivationResidual.spec.ts:133` | `canFace` / `shortfall` / `reason` 必须由同一个 `cost` 推出；无执念或付不起时不许给可点 |
| 顿悟冷却剩余在物理区间内 | `cultivationResidual.spec.ts:171` | 任意真实 `now` 上剩余落在 `[0,300000]`；`2d3b908c` 的视图单位错误若回到核心算式会破 |
| 试炼预览与真打同源 | `trialResidual.spec.ts:116` | 同一份玩家快照/规则/种子下，预览的 `cleared` / `fightsWon` / `totalRounds` 与真打逐位相同 |
| 悬赏贡器只交点选件 | `marketResidual.spec.ts:77` | 缺 uid 返回 `missing`、不够阶返回 `insufficient`、成交只移除点选的那件；另一件够格兵刃必须留守 |
| 道果花费原子 | `samsaraResidual.spec.ts:86` | 够则精确扣 `spend`，不够则余额一分不动；成功与失败两条路都必须被随机输入走到 |
| 转世所见即所得 | `samsaraResidual.spec.ts:121` | 确认后 `player.linggen` 必须与第二程预览逐字段相同；`5f5a5a4c` 的二次 roll 兜底若真执行会破 |

## 文件统计（只记文件数，不记用例条数）

仓库规范只把 spec **文件数**写进文档：用例条数每次随加删变化，
真实数由 `bun run test:report` 每次自己打出来。当前目录共 **33 个 spec**（4519 行）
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
| `src/core/property/cultivationResidual.spec.ts` | 第三批 | 203 |
| `src/core/property/trialResidual.spec.ts` | 第三批 | 168 |
| `src/core/property/economyResidual.spec.ts` | 第三批 | 121 |
| `src/core/property/marketResidual.spec.ts` | 第三批 | 157 |
| `src/core/property/samsaraResidual.spec.ts` | 第三批 | 156 |
| `src/core/property/offlineResidual.spec.ts` | 第三批 | 74 |
| `src/core/property/badSaveResidual.spec.ts` | 第三批 | 75 |
| `src/core/property/divinationAtomic.spec.ts` | 第四批 | 135 |
| `src/core/property/engineSlotRoll.spec.ts` | 第四批 | 157 |
| `src/core/property/celestialRuleParity.spec.ts` | 第四批 | 202 |
| `src/core/property/offlineRewardFactors.spec.ts` | 第四批 | 314 |
| **spec 合计** | | **4519** |

> 第四批新增 4 个 spec 后，仓库其他文档里的「全量 N 个 spec / 本作自己那部分 N 个」
> 会暂时对不上（README、`docs/development.md` 的规模数由 `docs-check` 核对）。
> 本任务范围只到本页与 `src/core/property/`，这些计数由 Lead 统一收口时更新。

## 没覆盖的 Bug 与原因

登记表仍未属性覆盖的 13 条已逐条登记在 #50–#56 与 #62–#67：7 条已有非属性判据、
6 条不可转；原先「可转未做」的 #57–#61 已在第四批全部收口。这里只订正上一版报告里
几条「曾判不可转」的现状，避免两本账：

- `2d3b908c`「gameNowSec 其实返回毫秒」：缺陷仍在 Vue 视图，本目录执行不到；
  第三批以 `cultivationResidual.spec.ts:171` 守卫核心算式的物理区间（#49），
  源码层「同一把尺量两次」仍由 `enlightenCooldown.spec` 守。
- `7a66ee18`「六个流派共用一条随机流」：仍不可转（#53）—— 公开输出只有
  `viableStyles` 聚合值，单流派判定没有出口；已有 `expedition.spec` 的源码 + 行为判据。
- `68d6a510` / `fe461c48`「丹药不给境界差」：上一版判「全局 rng 不可注入」只对了一半。
  单例在构造时抓走了 `Math.random`，但它的底层 `rand` 仍是可替换属性；第三批在
  `try/finally` 里临时换成固定种子，再调真函数抽样（#38/#39），失败信息仍带种子。
- `f830ee85`「试炼首通」：第三批直接调用 `challengeTrial` 连打两次（#42）——
  道祖裸装下实测有六门可稳定首破，夹具不再依赖真实 RNG 的偶然性。
- `5f5a5a4c` 的 `nextLinggen` 死兜底与 `bda28fe1` 的 `LifeRecord.bond` 仍是
  **正常路径不执行 / 无行为**：前者以「确认后拿到预览那枚」的守卫覆盖（#48），
  后者不可转（#62），仍由 `game.spec` / `typeFieldCoverage.spec` 的源码层判据守。
- `99ed4129`（渡劫天时按错境界）、`5cd83675`（坏档重复条目）、`0accc601`（破境 luck）、
  `09351516`（缺席只记一本账）、`85a9507b`（满级归来文案）等上一版列过的项：
  分别属于视图接线 / store 水合 / 引擎 tick / 文案分支，均已有专门判据，
  未列入本批 30 条 —— 不把「已有判据」重复计成缺口。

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
6. **终局五天「做了的没说」只查了顶层键。** `celestialRuleParity.spec` 与
   `celestialRuleTruth.spec` 的 ③ 都只认 `rules` 的顶层标量键；`enemyExtraMods.critRate`
   这类嵌套细项不在覆盖里。当前数据有两处同形疑点:赤炎天与无生天的
   `enemyExtraMods.critRate` 都是 0.1,而三条文案一句都没提「会心」——
   与 #60 里旧无相天被修掉的那处同一形状。补文案会改终局界面的规则描述(且与
   第 425 轮「文案里的数必须在 `rules` 里找得到」的既有判据有交叉),属产品决定,未动。
7. **#57 的 throw 在诚实随机源下仍不可达。** 本目录用「公开参数注入一个 `chance()` 抛错的
   `RandomService`」把失败路径变成可观察的,护的是**失败时的原子性**,不是可达性 ——
   诚实随机源下 `castLines` 必成六爻这件事没有改变。若哪天把那条 `throw` 改成哨兵返回值,
   本属性与既有 `divinationCost.spec` 的源码顺序判据要一起改口径,不能只删一边。

## 范围确认

第四批只新增/修改以下路径，未改产品源码、既有 spec、`package.json`、
`vite.config.ts` 或 `src/test/propertyHarness.ts`：

```text
 M docs/verification/property-tests.md
?? src/core/property/celestialRuleParity.spec.ts
?? src/core/property/divinationAtomic.spec.ts
?? src/core/property/engineSlotRoll.spec.ts
?? src/core/property/offlineRewardFactors.spec.ts
```

故障注入验证期间临时改过 `src/core/divinationService.ts`、`src/core/offline.ts`、
`src/data/endgame.ts`、`packages/engine/src/equipment.ts`，每次都用
`git checkout -- <文件>` 恢复；这四个路径的 `git status --short` 为空。

工作区里其他 `M src/core/*.spec.ts` 是并行任务的改动（表驱动/减量合并），不属于本交付；
共享工作区的 `bun run type-check` 在并行改动落定后为 0 error（并行编辑中途曾短暂报过
`gateWiring.spec.ts` 一处与本目录无关的类型错误，随后由该任务自行修正）。

`bun scripts/docs-check.mjs` 仍报 README/`docs/development.md` 的全量 spec 数
（975 → 979、本作部分 895 → 899）：这正是上面 4 个新 spec 的规模数，按本页既有约定
由 Lead 统一收口时更新，不属于本任务范围。
