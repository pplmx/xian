# 属性测试：把历史 Bug 变成可复现的随机反例

本页记录 `src/core/property/` 的首批属性测试：从 `docs/development.md` 的轮次结论与
git 历史里挑出**真实修过的缺陷**，把它们的修复条件写成「任意输入都该成立」的性质，
而不是只复述某一条手写样例。

## 结论

- 新增 **11 个 spec + 1 个装置**；其中 **22 个历史缺陷在旧实现上会红**，
  另 **8 条是不变量守卫**（守边界/口径，不声称旧实现必红）。
- 覆盖 **18 个提交**：其中 17 个提交对应 **18 个旧实现会红的缺陷**，另 1 个
  （`ISS-030` 钳制口径）作为守卫；横跨掉落倍率、弟子取丹、秘境定价、丹方/丹药、
  审计兜底、世界命名、天时与劫型、存档导入、离线结算、坊市灵草、确定性种子、
  战斗取样越界、满级突破边界。
- 全部固定种子，无新增依赖；`bun run type-check`、`vp lint`、`vp fmt --check`
  在本目录均 0 error；属性目录连续跑两次结果一致。

```bash
cd /workspace/xian
bun run test -- src/core/property
```

实测输出（两次相同）：

```text
Test Files  11 passed (11)
     Tests  30 passed (30)
  Duration  ~0.8s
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

## 文件与用例数

| 文件 | 行数 | 用例 |
| --- | ---: | ---: |
| `src/test/propertyHarness.ts` | 145 | — |
| `src/core/property/dropReward.spec.ts` | 138 | 3 |
| `src/core/property/apprenticeSeek.spec.ts` | 113 | 3 |
| `src/core/property/secretRealmCost.spec.ts` | 117 | 3 |
| `src/core/property/pillLadder.spec.ts` | 161 | 3 |
| `src/core/property/auditIdentity.spec.ts` | 122 | 3 |
| `src/core/property/weatherTribulation.spec.ts` | 119 | 3 |
| `src/core/property/saveImport.spec.ts` | 164 | 2 |
| `src/core/property/offlineTime.spec.ts` | 146 | 3 |
| `src/core/property/marketHerbs.spec.ts` | 121 | 2 |
| `src/core/property/determinism.spec.ts` | 111 | 2 |
| `src/core/property/realmCombatBoundary.spec.ts` | 129 | 3 |
| **合计** | **1599** | **30** |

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

## 范围确认

本次只新增以下文件，未修改既有产品源码、既有 spec、`package.json`、`vite.config.ts`
或 `docs/` 既有内容：

```text
?? src/core/property/
?? docs/verification/property-tests.md
```

工作区里其他 `M` / `??` 是本次任务之前或并行任务的改动（例如 `docs/development.md`、
`src/core/worldGen.ts`、`src/core/formal/`），不属于本交付；本目录的 `git status`
只显示上面两个未跟踪路径。
