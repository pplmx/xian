# 代码量审计与表驱动减量试点

> 目标:量清全仓可删 / 可合并的代码,用可验证的试点测出「表驱动 + 夹具复用」到底能减多少,
> 并给出「砍掉 50%(约 15.4 万行)」的可行性结论。前五批只改 spec;第六批首次改产品数据
> (`src/data`,行为等价、内容一条未删),同样**不删测试文件、不降断言**。

## 结论先行

- **50% 不可行**。全仓产品源码(151,919 行)只占 **49.2%** —— 把产品删光也到不了 50%;
  要靠删测试到 50%,则要删掉 **98.4% 的 spec**(154,431 / 156,943)。两者都越过「不破坏功能与判据判别力」的边界。
- 安全可减上界约 **6,000~8,000 行(2~2.6%)**;即使激进到压注释、删空行、揉模板,也只到 **10~13%**。
- 试点 17 个 `src/core/*.spec.ts`(4 个表驱动 + 13 个夹具复用):spec 行数 3,429 → 3,137(−292,−8.5%);
  新增共用夹具模块 `src/test/specKit.ts` 122 行,净减 **170 行(−4.8%)**;
  运行时用例 161 → 146,但执行断言约 437 → 449(表行各自带标签断言,判别力未被稀释)。
- **第二批(72 文件,夹具复用规模化):净减 258 行**(spec −268、`specKit` +10);
  用例 1,200 → 1,199,执行断言 3,821 → 3,821(不变)。表驱动在放宽松口径的池子里
  只有 1 处净赚、4 处增行,已明确放弃(见下「为什么这一批到不了 −2,000」)——
  **「40~80 文件、净减 ≥2,000 行」在三条约束下量不出来**,上界约 −300 行/72 文件。
- **第三批(10 文件,逐文件语义改写):净减 510 行**(`git diff --stat`:482 insertions /
  992 deletions);断言逐条保留(5 条同构断言改为循环执行),运行时条目与执行断言次数都不变。减量来自
  「同形准备重复 ≥5 次」的文件(每文件 −15~−133),不是断言层 —— 断言层逐文件扫过,
  上界只有 0~1 行/文件(见下「断言层上界」)。
- **第五批(结构性合并试点:39 个 ui spec → 8 个文件):净减 33 行(−1.0%),测后回退** ——
  被并掉的 31 个文件平均只省约 1 行(重复的 `import` 与空行),而文件名是本仓判据的检索面
  (docs、产品注释、`test:report` 分类都以它为准)。**本仓不建议继续按文件合并**;
  审计、实测与回退理由见下「第五批:结构性合并 —— 量过,不保留」。
- **第六批(产品数据工厂化:8 个 data 文件):净减 541 行(−16.5%)** —— 只压字段名与花括号,
  条目/字段值/数组长度一条未动;66 个 data 模块的运行时值严格对照零差异。产品数据并非
  「可减 0」,但其余候选多因长中文 prose(工厂调用每实参一行)或源码文本判据而不赚,
  逐项见下「第六批」。
- **第七批(嵌套效果与派生字段:5 个 data 文件):净减 1,399 行(−21.9%)** —— 事件/奇缘里
  241 处被展开成多行的效果对象压成一行本地构造器,88 处显式 `{ type: "nothing" }` 省略
  (`o()` 本来就以它为默认);境界成就的 id 与 cond 由境界序号派生;技艺表与灵材表的重复
  字段名收进本地工厂。66 个 data 模块深序列化零差异,69 个相关 spec 全绿。
  逐项见下「第七批」。
- **第八批(F31–F41 新增 spec 样板压缩:6 个试点文件):净减 69 行(−2.5%)** —— 12 个新增
  spec(2,792 行)里,`gateRuleTextLaws` / `settingsSanitizeLaws` / `pillBanBatch` /
  `markReplay` / `lifeTrialTrial` / `titleOwnershipOrder` 六份的可减样板已压完;其余六份
  量过不赚(共享 fixture 的正确位置是 `src/test/`,超出本任务写范围)。用例 28、
  `expect(` 145 个调用点逐个不变;`property` + `formal` 两目录连续两次 全部用例 全绿。
  逐项见下「第八批」。
- **第九批(fuzz spec 样板压缩:22 个文件):净减 167 行(−1.2%)** —— `src/core/fuzz/`
  45 份反例搜猎 spec(13,666 行)里,保存世界复位 / 导入信封 / 坏分片落盘 / 干净 pinia
  这几段夹具被逐字抄了 20 多份;收进 `src/test/fuzzKit.ts`(59 行)后 spec 13,440 行
  (−226),净减 **167 行**。用例 351、静态 `expect(` 1,536、种子 / 阈值 / 错误文案
  逐条不变;45 份 HEAD spec 的测试组合连续两次 全部用例 全绿。逐项见下「第九批」。
- **第十批(坏档属性 / 信封 spec 样板压缩:9 个 spec):净减 189 行(−3.7%)** —— 最近两批
  新增的 6 份 `badSave*Residual` 属性 spec、`saveBoundaryB51B59` 与两份 `saveEnvelope`
  扩展(5,174 行、`it` 46、静态 `expect(` 188)里,「复位 pinia → 灌坏值 → try/catch 修形」
  与「信封 → 导入 → 建 store → 逐站修形」逐字抄了十几份;收进 `badSaveKit` /
  `saveEnvelopeKit` 两份夹具(135 行)后 spec 4,850 行(−324),净减 **189 行**。
  用例 46、静态 `expect(` 188、种子 / 阈值 / 错误文案逐条不变;`property` + `fuzz`
  两目录连续两次 128 个 spec 文件全绿。逐项见下「第十批」。
- **第十一批(产品数据/核心表第三轮:9 个文件):净减 258 行(−9.8%)** —— 第六/七批之后,
  剩下的不是「整表没有工厂」,而是**夹着长中文/嵌套对象的小表**与**被抄了四份的同一张
  槽位清单**。按 oxfmt 100 列版心逐候选实测,只保留真赚的 9 个文件:2,634 → 2,376 行
  (`git diff`:316 insertions / 574 deletions)。66 个 data 模块 + 4 个 core 模块深序列化
  1,192,393 字节零差异;导出面一条未增删;113 个直接 import 的判据文件 + 21 个源码文本/
  元判据全绿;隔离 worktree 的 `type-check` exit 0。逐项见下「第十一批」。
- **第十二批(离线时间线产品代码:4 个文件):净减 91 行** —— 最近三次提交在
  `offline.ts` / `suppress.ts` / `worldMemory.ts` 上新增的五条时间线切分**本身没有可共享的
  实现**(切点来源各异:连续跨线 / 档位表门槛 / 迭代整日边界 / 复聚 deadline);重复在
  它们上层的四块积木(镇压回执、宿敌账、战斗快照、掉落乘区)。改写只提**从前往后的
  精确前缀**,浮点结合序不变;深序列化双路差分(301 场景、13,239,773 字节 JSON)与
  `HEAD` 逐字节一致。三处本来更省的改写被源码文本判据挡回,逐条见下「第十二批」。
- **第十三批(产品代码第四轮:8 个文件):净减 94 行** —— 复核日课层 / 离线时间线 /
  UI helper 周边与上一批放弃项,把「同形返回体 / 同形来源数组 / 同形种子拷贝 / 同形默认值」
  收成文件本地 helper:成就进度三分支、player 的 finalStats/celestialStats 来源尾段、
  道侣三条结局记录、忆战/重写敌群与 `seedOf` 单源、洞府灵脉零点、称号/灵兽时刻修形、
  UI 视图端口接线。8 个文件 4,213 → 4,119 行;临时深序列化探针(231,944 字节 JSON,
  含成就/道侣/玩家属性与区域统计/洞府/图鉴时刻/UI 端口/忆战与试炼)双路 sha256 相同。
  逐项见下「第十三批」。
- **第十四批(产品代码第五轮:8 个文件):净减 67 行** —— 复核上一批留下的
  `perWinMods` / `Fighter` / 远征口径与终局对象 / `battleAnalysis` / `loreService`
  五组候选:四处逐胜叠层收进 `daoDepth.perWinModsOf`、`Fighter` 初值收本地工厂、
  内层一击选项收 `NO_FOLLOW`、远征的四次口径调用 / 三条终局返回 / 两处契约快照修饰
  收本地 helper、敌方加成差额与最低掌握度扫描各收一处。8 个文件 3,943 → 3,876 行
  (`git diff --numstat`:97 insertions / 164 deletions);临时深序列化探针
  (1,877,078 字节 JSON,180 组战斗 + 19 组端到端远征 + 110 组试炼阵容 + 9 组藏经阁)
  双路 sha256 相同。逐项见下「第十四批」。
- **第十五批(产品代码第六轮:8 个文件):净减 73 行** —— 复核第十四批放弃项与
  近几轮日课 / 终局 / D1~D4 周边改动,按「同形返回体 / 同形小资源分支 / 同形时刻写入 /
  三处解锁循环」落到 8 个文件:`progress` 的小资源奖励表与 `unlockMatching`、
  `secretRealm` 预览共享摘要、`cultivationStage` / `bondQuiet` / `loreService` 的短返回
  构造器、`forge` 的 `salvageTotal`、`quests` 的 `withEntry` 与换期化简、`endgame` 的
  `equippedList`。8 个文件 3,152 → 3,079 行(`git diff --numstat`:89 insertions /
  162 deletions);临时深序列化探针(554,043 字节 JSON,43 组场景,保留键序 /
  `undefined` / `NaN` / `±Infinity` / `-0` / `Map` / `Set`,仅屏蔽墙钟字段)双路
  sha256 = `938020e76b2cac33c14f4d7e14e3b3b2ede1e7559371570616a373d0612d8fff` 相同。
  逐项见下「第十五批」。

## 基线(2026-12-13,`git HEAD` = bd22c2c4)

统计口径:`src/` 与 `packages/engine/` 下全部 `.ts` / `.vue`,按行数累计。

| 类别 | 行数 | 文件数 | 占全仓 |
| --- | ---: | ---: | ---: |
| spec(`*.spec.ts`) | 156,943 | 933 | 50.8% |
| 产品源码(其余 `.ts` / `.vue`) | 151,919 | 635 | 49.2% |
| **合计** | **308,862** | **1,568** | 100% |

产品源码的分层:

| 层 | 行数 | 文件数 |
| --- | ---: | ---: |
| `src/components/**`(均为 .vue) | 29,755 | 115 |
| `src/data/**`(内容数据) | 25,386 | 64 |
| `src/views/**`(.vue) | 18,255 | 19 |
| `src/core/**`(非 spec) | 37,765 | 183 |
| `packages/engine/**`(非 spec) | 17,733 | 101 |
| `src/ui/**`(非 spec) | 12,187 | 93 |
| `src/stores/**`(非 spec) | 5,020 | 19 |
| `src/` 其余(入口 / 路由 / 类型等) | 5,818 | 41 |

`.vue` 共 48,472 行 / 134 个文件;按段计:模板约 23.5k、脚本约 16.4k、样式约 8.6k(含标签行)。

spec 的分布与构成(AST 分类 + 词法计数):

| 维度 | 数值 |
| --- | ---: |
| spec 行数 | 156,943 / 933 个文件 |
| 其中 `src/core/*.spec.ts` | 99,654 / 542 |
| 其中 `src/ui/*.spec.ts` | 33,380 / 255 |
| 其中 `packages/engine/**/*.spec.ts` | 16,357 / 80 |
| 注释行 | 27,025(17.2%) |
| 空行 | 11,738(7.5%) |
| `import` 行 | 5,404(3.4%) |
| `it(...)` 声明(AST) | 7,046 |
| `describe(...)`(词法) | 1,833 |
| `expect(` 调用(词法) | 20,934 |

## 重复与可减上界

### 8 行不重叠窗口(复核既有结论)

去掉整行注释 / 空行后,按**不重叠** 8 行窗口扫全仓:跨文件相同窗口 **7 组**。
多出来的 3 组(相对 `docs/development.md` 记的「4 组」)全部是**用例侧的数据表 / 样板**,
不是产品逻辑的重复算法:

```text
EquipDecomposePanel.vue  const ui = useUiStore();              ← 组件样板
earlyGameService.spec    wins: 0, …                            ← 数据表
engineParity.spec        "body", …                             ← 数据表
exploration.spec         vi.mock("@/utils/random", …)          ← 用例样板
scriptCounts.spec        const D: Record<string, number> = {…} ← 汉字数字表
baseline.spec(engine)    hp: …, name: …                        ← 数据表
```

产品逻辑的重复仍是只有 1 处(`docs/development.md` 已记:两个页签栏的 `onKeydown` 已提到 `useTabKeys`)。

### 同构 `it` 扫描(表驱动候选)

按 AST 把每个 `it` 的函数体压成**语句形状序列**(去掉标识符与字面量),同形状且连续 ≥3 条的算一组:

| 指标 | 数值 |
| --- | ---: |
| 含同构组(≥3 条)的 core spec | 111 / 542 |
| 同构组数 | 169 |
| 组内 `it` 数 | 694 |
| 组内行数 | 7,079(平均 10.2 行/条) |

即便把这 694 条全部揉成「一张表 + 一个循环」,机械上界也只有
`7,079 − 694(行/例) − 169×8(每组脚手架) ≈ 4,700 行`;
试点实测回收率约为该上界的 1/3(见下),即 core 内约 **1,500~3,000 行**。

### 逐字相同的本地夹具(夹具复用候选)

core spec 顶层函数 / 箭头函数里,**跨文件逐字相同**的夹具 11 组(bootStores ×3,其余 ×2):
启动 pinia + 持久化、桩 document/window、造战斗快照、列 spec 文件、内存 localStorage、
列 .vue、从 types 抽 CounterKey、发药草灵石、推成就末态、造装备、取矩阵单元。
重复量约 176 行。本轮已收 8 组进 `src/test/specKit.ts`。

### 可减行数上界(按类别)

| 类别 | 现状行数 | 可减上界 | 依据 |
| --- | ---: | ---: | --- |
| spec 脚手架(import / `it` 头 / 夹具) | 约 12,500 | **3,000~5,500** | 同构组 694 条 × 每条回收约 4 行;试点 4 个表驱动文件 −20.5% |
| spec 夹具重复(逐字相同) | 176(重复量) | **约 100** | 11 组跨文件重复,收进共用模块后净减(试点 13 文件 −179、模块 +122) |
| spec 注释 / 空行 | 38,763 | **0(不建议)** | 注释是判据的「为什么」,删了判据会退化成猜;空行是同仓排版约定 |
| spec 断言本体 | 20,934 个 `expect` | **0** | 判据本身不可删;表驱动只换写法,不降断言 |
| 内容数据 `src/data/**` | 25,076(64 文件) | **541(已实测)** | 工厂/表驱动压的是每条重复的字段名与花括号,内容条目未删;长中文 prose 表与带源码判据的文件不赚,见「第六批」 |
| `.vue` 模板 + 样式 | 约 32,100 | **≤2,000** | CSS 重复是增量覆盖(既有结论);模板是界面本体,压缩需真浏览器回归 |
| 产品逻辑(core/engine/ui/stores) | 72,705 | **≤1,000** | 零死导出、零无用 props、8 行窗口仅 1 处真逻辑重复(既有结论) |
| 其余(入口 / 脚本 / 配置) | 5,818 | **约 0** | 每行都有运行或发布用途 |
| **合计** | — | **约 6,500~8,500** | 含已实测的 541;约全仓 **2.1~2.8%** |

## 试点:17 个 core spec,两种写法

写作范围:`src/core/*.spec.ts`(不含 `src/core/property`、`src/core/formal`)+ 新建 `src/test/specKit.ts`。
**没有删除任何测试文件**;每条原有断言都保留,表驱动的每一行都带标签(失败时能指出是哪一行)。

### A. 表驱动(4 个)

| 文件 | 行数 | 用例数(运行时) | 写法 |
| --- | ---: | ---: | --- |
| `perfBudget.spec.ts` | 165 → 112(−53) | 17 → 2 | 22 行「读数 → 条数/片段」表 + `exact` 精确消息列;`gate=false` 单列一组 |
| `firstStep.spec.ts` | 198 → 165(−33) | 15 → 23 | 5 行收卡处境表 + 13 行状态文案表(逐行独立用例) |
| `breakRefund.spec.ts` | 63 → 54(−9) | 6 → 2 | 11 行「输入 → 退返比例」表 |
| `unlockChainSelfHeal.spec.ts` | 125 → 107(−18) | 10 → 6 | 5 行「存档形状 → 该开/该锁」表 + 共用 `load()` 夹具 |

### B. 夹具复用(13 个)

把逐字相同的本地夹具移到 `src/test/specKit.ts`,各文件只留一行 import:

| 文件 | 行数变化 | 文件 | 行数变化 |
| --- | ---: | --- | ---: |
| `importCorruption.spec.ts` | 463 → 441(−22) | `saveMigration.spec.ts` | 260 → 251(−9) |
| `titleReunlock.spec.ts` | 103 → 82(−21) | `achievementStartupSelfHeal.spec.ts` | 73 → 59(−14) |
| `gongfaStartupSelfHeal.spec.ts` | 50 → 36(−14) | `combat.spec.ts` | 312 → 299(−13) |
| `gauntlet.spec.ts` | 208 → 195(−13) | `scanGuardMeta.spec.ts` | 158 → 146(−12) |
| `testDeterminism.spec.ts` | 93 → 81(−12) | `mechanismVisibility.spec.ts` | 279 → 270(−9) |
| `shortfallDisclosure.spec.ts` | 149 → 140(−9) | `pillBatch.spec.ts` | 278 → 266(−12) |
| `pillService.spec.ts` | 452 → 433(−19) | — | — |

### 合计

| 指标 | 试点前 | 试点后 | 变化 |
| --- | ---: | ---: | ---: |
| spec 行数(17 文件) | 3,429 | 3,137 | **−292(−8.5%)** |
| 新增共用夹具模块 | 0 | 122 | +122 |
| **净行数** | 3,429 | 3,259 | **−170(−4.8%)** |
| 运行时用例数 | 161 | 146 | −15(−9.3%) |
| 执行断言数(计表行迭代) | 437 | 449 | +12(+2.7%) |
| 表驱动判别行 | — | 56 行 | 表内每行执行 ≥1 条带标签断言 |

`git diff --stat`(仅这 17 个 spec):`17 files changed, 206 insertions(+), 498 deletions(-)`;
`src/test/specKit.ts` 为新增文件(122 行)。

### 断言映射(旧 → 新,逐条)

- `perfBudget.spec.ts`(旧 26 条 `expect` → 新 32 条执行):崩溃 / 页面异常 / 深清单三档
  恢复为 `toEqual(exact)` **精确匹配**(多一条噪音或消息变形即红);其余 19 档按
  「条数 + 必含片段」,与旧断言同口径;`gate=false` 两档单列。
- `firstStep.spec.ts`(旧 34 → 新 34):11 条富断言原样未动(开局 4 / 圆满 6 / 未满 1);
  收卡 5 条 → `CLOSED` 表 5 行,每行一个 `it` 用例;状态文案 13 条 → `STATUS` 表 13 行
  (idle / 闭关 / 修为满四档 / 历练 / 探秘 / 远征 / 疗伤 / 未传 qiShort / 陨落 / 闭关优先);
  接线 5 条原样未动。
- `breakRefund.spec.ts`(旧 8 → 新 12):`({})→0`、`0.1→0.1`、`0.2→0.2`、`0.8→0.8`、
  循环 `0.9/1/1.5/2/10/100 → 0.8`、`0.05→0.05` 各占一行;末条「封顶后的失败代价
  18% × 0.2 = 3.6%」原样保留。
- `unlockChainSelfHeal.spec.ts`(旧 18 → 新 18):`contains / notContains` 项 → 表行
  `have / lack` 列(扩界 1、只补该补的 2、链式 2、前置未靖 1、陌生 id 2);
  `canEnterRegion / regionDef / startExploration / session` 合并进「补票之后真能走一程」
  (4 条);新号 `toEqual`、幂等 `toEqual`、坏形状 2 条、表守链 2 条原样保留。

三处均**无旧断言丢失**;表行带标签(第二个参数),失败时指出具体输入。

## 第二批:夹具复用规模化(72 个 spec,+`specKit` 扩容)

2026-12-13 第二轮,把试点里成立的「夹具复用」推到 72 个 `src/core/*.spec.ts`。
**选的是账本句柄与 pinia 重置这类逐字相同的样板,不是断言本身** —— 因此断言文本、
用例数、判别力几乎不动,减的是每个用例都要抄一遍的那几行。

### A. `beforeEach` 的 pinia 重置收进 `specKit.resetPinia()`

三种等价写法(三行块 / 单行箭头 / 内联)统一成 `beforeEach(resetPinia);`:

| 取值 | 数量 |
| --- | ---: |
| 改写 `beforeEach` 的文件 | 33 |
| 改写后的 `beforeEach(resetPinia)` 钩子 | 40 |
| 新增的共用夹具 | `src/test/specKit.ts` 的 `resetPinia()`(+10 行) |

为什么值得收:`setActivePinia(createPinia())` 是一句逐字相同、与被测对象无关的
**环境准备**,但仓库里同时存在三种写法;换成具名夹具后只有一处定义,
`beforeEach(resetPinia)` 也比三行块短两行。

### B. 逐用例重复取的 store 句柄移到 `beforeEach`

`const player = usePlayerStore();` 这类句柄在同一个文件里被十几个用例各取一次。
改成模块级 `let player: ReturnType<typeof usePlayerStore>;`、在每个 `beforeEach`
里重新取一次(与逐条声明**是同一句**,且仍在每个用例前拿新实例):

| 取值 | 数量 |
| --- | ---: |
| 涉及的 spec | 37 |
| 提到模块级的句柄 | 52 |
| 从用例体内删掉的 `const x = useXStore();` 行 | 356(675 → 319) |

安全边界:只处理**语句本身就是一句 `useXStore()`** 的声明;用例体内自己
`setActivePinia(createPinia())` 的(模拟重开页面那一类)一律保留原声明 ——
否则句柄会指向用例刚造的新实例之前的那一个。用例全绿是这条边界的实际验证。

### C. `uiLayering.spec` 里 148 次 `fileAt("…")` 重复查表收成模块常量

该文件 222 次 `fileAt("路径")` 里有 60 个「名字 → 路径」唯一映射被反复声明。
收到模块级一次(60 行),删掉用例体内的 148 行重复声明。

### D. 表驱动:本轮只净赚一处,其余**明确放弃**

| 试过的合并 | 旧 → 新(行) | 结论 |
| --- | ---: | --- |
| `gateRuleText.spec` 八门派生串(两个 `it`、八门各一条断言)→ 8 行表 + 一个循环 | 63 → 52 | **保留**(−11) |
| `samsara.spec` 宿慧四项折算(5 个 `it`)→ 9 行表 | −4 → 回退 | 放弃:带类型的表头与行内注释把省下的行吃回去 |
| `peakRealm.spec` 足迹记账(4 个 `it`)→ 5 行表 | +5(增行) | 放弃 |
| `worldRite.spec` 跨界宣告(5 个 `it`)→ 9 行表 | +6(增行) | 放弃 |
| `combatLogEvents.spec` 战报四类(6 个 `it`)→ 4 行表 | +12(增行) | 放弃 |

**为什么表驱动在这一批里赚不到**:本仓 `oxfmt` 的版心是 100 列,且 CJK 按 2 列计宽。
一张带类型注解的 `ReadonlyArray<[label, …]>` 表头本身就要 3~6 行,而每行
「标签 + 输入 + 期望」的中文很容易超过 100 列而被强行折行。旧用例若每条只有
2~3 行,拆成表反而更占行。**结论:表驱动只在「每条旧用例 ≥3 行断言」时净赚**,
试点里那 4 个文件正好属于这一类,本批的候选中多数不属于。

### 合计

| 指标 | 本批前 | 本批后 | 变化 |
| --- | ---: | ---: | ---: |
| spec 行数(72 文件) | 23,761 | 23,493 | **−268(−1.1%)** |
| `src/test/specKit.ts` | 122 | 132 | +10 |
| **净行数** | 23,883 | 23,625 | **−258(−1.1%)** |
| 运行时用例数 | 1,200 | 1,199 | −1 |
| 执行断言数(`expect` 执行次数,计表行迭代) | 3,821 | 3,821 | 0 |

`git diff --stat`(这 72 个 spec + `specKit`):`73 files changed, 485 insertions(+), 743 deletions(-)`。
运行时条目少 1 是 `gateRuleText` 把两个 `it` 并成一个八门循环;那八门断言仍各执行一次,
故执行断言数不变。

### 复现(第二批)

```bash
cd /workspace/xian
# 受影响文件清单(工作区里本批改过的 spec)
git diff --name-only -- 'src/core/*.spec.ts'

# 行数对照(逐个文件:`git show HEAD:<file>` 与工作区各数一次)
for f in $(git diff --name-only -- 'src/core/*.spec.ts'); do
  echo "$f $(git show HEAD:$f | wc -l) -> $(wc -l < $f)"
done

# 用例数与 `expect(` 词法计数(同一份对照,用 AST 数 `it(`、用词法数 `expect(`)

# 相关 spec 全绿(含 worldReroll;它已 mock 池化快路径,继续测生成门回退链)
bun run test -- $(git diff --name-only -- 'src/core/*.spec.ts' | tr '\n' ' ')
bun run type-check
bunx vp fmt --check $(git diff --name-only -- 'src/core/*.spec.ts') src/test/specKit.ts
bunx vp lint $(git diff --name-only -- 'src/core/*.spec.ts') src/test/specKit.ts
```

### 风险与已知边界

- **句柄提到模块级**依赖「每个用例前都跑一次 `beforeEach`」。文件里自己起新 pinia
  的用例被排除在改写之外;若将来有人把 `beforeEach(resetPinia)` 删掉,那批用例会
  读到上一个用例的 store —— 症状是**串味而不是报错**,验收时要盯住这一点。
- **`worldReroll.spec.ts` 的 mock 已随快路径收口**:它把 `generatePooledMortal` mock 成
  null,继续测 `generateGatedMortal` 的调用/重试回退链;真实池化路径由
  `mortalWorldPool.spec` 守。当前全量门禁全绿。
- 本批没有删任何测试文件、没有把 `toEqual(精确)` 降成 `toContain`,没有新增
  `expect(true)` 之类空断言。

### 为什么这一批到不了 −2,000(实测上界)

按 AST 量了两套口径(本轮复核上一轮审计的 694 个「同构 it」):

| 口径 | 文件 | 组 | `it` 数 | 行数 |
| --- | ---: | ---: | ---: | ---: |
| **严格同构**(语句形状完全一致,连续 ≥3 条) | 18 | 19 | 60 | 554 |
| **放宽松**(只比断言序列,连续 ≥3 条) | 44 | 49 | 161 | 1,766 |

即便把放宽松口径的 161 条 `it` 全部揉成表,机械上界也只有约
`1,766 − 161 − 49×6 ≈ 1,300` 行;而上面 D 节实测的回收率是**负的或零**
(5 次尝试里 4 次增行)。上一轮审计的 694 条 / 7,079 行,与本轮两套口径都对不上 ——
[INFERENCE] 那个数很可能把「不连续的同形用例」也算进去了,且未计表格脚手架的
排版成本;**按本仓 100 列(中文按 2 列)重算,这个池子不存在**。

净减的其余来源是夹具(本轮 −258)。因此「40~80 个文件、净减 ≥2,000 行」在
「不删测试文件、不降断言、不改产品源码」三条约束下**量不出来**:本轮实测
72 个文件的夹具部分是 −3.6 行/文件(总 −258),表驱动部分是负的。要再往下走,
只有两个方向,且都超出本任务边界:

1. **合并非同构用例**(把「同一函数的不同断言」重写成一张语义表)—— 逐文件读判据,
   每文件约 −15~30 行,但属于**改写判据**而不是搬样板,需要作者逐条确认;
2. **动注释与空行**(spec 里 17% 注释、7.5% 空行)—— 仓库已明确列为不可删。

建议把目标改成「夹具复用收口 + 表驱动只做净赚的那几处」,并把
「逐文件语义改写」另立一单、按文件计费。

## 第三批:逐文件语义改写(10 个 spec,净减 510 行)

2026-12-13 第三轮。上一轮的判断是「夹具搬运接近上界,下一档只能是逐文件语义改写,
约 −15~30 行/文件,且需逐条确认」。本批取 10 个「每个 `it` 断言较多、结构清晰」
的 core spec 做试点,验证这个上界。

### 方法(三条,按本批实际产出排序)

1. **合并重复准备**:同一形状、只差字段的夹具收进本地工厂,用例只写差异字段。
   例:`eventEngine` 的 9 处际遇字面量 → `testEvent(id, choices)`(标题/正文/标签等
   引擎不读的字段一次给全)、6 处 17 行会话快照 → `sessionOf()`;`reforge` 的
   15 处装备字面量 → `gear(uid, over)` + `affixes(...)`;`battleAnalysis` 的
   三份逐字相同的遥测工厂 → 一份模块级 `mkStats`。
2. **同构分支收表**:`suppress` 的 `checkSuppression` 五条只差「哪一项越线」→
   一张四列表 + 循环注册 5 个 `it`(每行仍是独立运行时条目,失败仍只红该行)。
3. **断言本身:0 条删除、0 条降级。** 逐文件找过可删候选,结论见下「断言层上界」。

### 逐文件

| 文件 | 行数 | 运行时条目 | 断言(词法) | 主要改写 |
| --- | ---: | ---: | ---: | --- |
| `eventEngine.spec.ts` | 610 → 477(−133) | 16 → 16 | 49 → 49 | 9 处际遇字面量 → `testEvent`;6 处会话快照 → `sessionOf()` |
| `battleAnalysis.spec.ts` | 890 → 813(−77) | 40 → 40 | 94 → 94 | 三份同形遥测工厂收一份;`loss()` / `rowsOf()` 收掉 9 处 9~11 行战报字面量 |
| `suppress.spec.ts` | 500 → 438(−62) | 31 → 31 | 91 → 87 | 5 个 describe 里逐字相同的 `beforeEach` → `resetStores`;5 条同构分支收表(循环注册 5 个条目) |
| `engineFacilitiesParity.spec.ts` | 405 → 355(−50) | 18 → 18 | 48 → 48 | 满级等级表 `nearMaxed()`(5 处 8~10 行字面量) |
| `reforge.spec.ts` | 535 → 492(−43) | 36 → 36 | 104 → 104 | 15 处装备字面量 → `gear()`;两处 `setup()` → `place()` |
| `storeResilience.spec.ts` | 755 → 718(−37) | 236 → 236 | 84 → 84 | 24 处「起 pinia + 取 store」→ `freshPinia()`;两个字段扫描条目共用一个 `fieldFailures()` |
| `cultivationStage.spec.ts` | 105 → 73(−32) | 5 → 5 | 11 → 11 | 6 字段输入 → `stageOf(over)` |
| `exploration.spec.ts` | 718 → 687(−31) | 27 → 27 | 94 → 94 | 6 个同形 `beforeEach` → `exploreSetup(win)` |
| `goal.spec.ts` | 377 → 347(−30) | 19 → 19 | 52 → 52 | 13 处建号 → `beforeEach`;三处九槽清单 → `GEAR_SLOTS` / `fillGear()` |
| `endgameService.spec.ts` | 298 → 283(−15) | 13 → 13 | 57 → 57 | 两份逐字相同的道痕字面量 → `daoMark()` |
| **合计** | **5,193 → 4,683(−510)** | **441 → 441** | **684 → 680** | 平均 −51/文件 |

`git diff --stat`(仅这 10 个 spec):`10 files changed, 482 insertions(+), 992 deletions(-)`。

**断言没有增删。** 表里「断言(词法)」是 `expect(` 的源码计数;`suppress` 的 91 → 87
是唯一的变化:5 条同构断言收进表内循环体(词法 1 条 × 5 行迭代,替换旧 5 条各执行一次),
执行次数前后相同。其余 9 个文件的断言逐条原样保留 —— 因此**执行断言次数(含表行迭代)
前后一致**,判别力未降。

### 断言映射(旧 → 新)

- 9 个文件:断言原样保留,只把**夹具构造**挪进本地工厂;每条 `expect` 的接收者、
  期望值与消息都没变(例如 `eventEngine` 的 49 条、`reforge` 的 104 条逐条未动)。
- `suppress` 的 5 条 `checkSuppression` 断言 → 表内 1 行,循环注册 5 个运行时条目;
  表头四列:用例名 / 越线的字段 / 是否已镇压 / 期望布尔。旧五条的 `regionStats`
  字面量 → `regionStatsOf(over)`(默认值逐字段相同;唯 `lastUpdateAt` 旧两条用
  `Date.now()`、其余用同值,统一后 `checkSuppression` 不读该字段,同文件另有
  「三判据全达标」条目以 `lastUpdateAt: 0` 也期望 true)。

### 断言层上界(为什么本批 0 删除)

逐文件找过三类可删候选,量出来的收益都是 0~1 行/文件:

- `expect(x).toBeDefined()` 后紧跟 `x!.foo` 的(6 处):删掉仍会因解引用抛错而红,
  省 1 行,但丢掉「缺的是哪一项」的失败文案 —— 收益不抵诊断损失;
- 同一 receiver 上 `toContain("4")` + `toContain("7")`:合成 `toBe("4 / 7")` 更强,
  但把「格式无关」的断言变成格式断言 —— 排版一变就假红;
- 四个地界各一条 `expect(...).toBe(...)` → 一次 `toEqual` 数组:省 1 行,
  且失败时不再点名是哪处地界。

结论:**断言层不是本批的减量来源**(≈0~1 行/文件);可减的是「同一形状、只差字段」
的准备代码,而它只在文件里**重复 ≥5 次**时才净赚(工厂本身 3~25 行)。
本批的分布:4 个文件 ≤−32、4 个文件 −37~−77、2 个文件 −133/−62;平均 −51/文件,
高于上一轮估的 −15~30,因为选中的是「大段字面量重复」的文件,不是随机抽取。

**不是每个文件都有这个形状。** [INFERENCE] 同一套方法在 `layoutMeasure.spec.ts` 上收益 ~0:
该文件是「一行一条 `expect(SCRIPT).toContain(片段)`」,而本仓格式化器会把多参数的
`hasScript(...)` 拆成一行一个 —— 收成数组反而增行。`collectionProgress` /
`powerRating` 逐文件读过,上界约 0~10 行/文件。故 10 文件只是「形状最密集的一档」,
不能按平均 −51 外推到全部 544 个 core spec。

### 复现(第三批)

```bash
cd /workspace/xian
# 受影响文件清单
git diff --name-only -- 'src/core/*.spec.ts'

# 行数对照
for f in $(git diff --name-only -- 'src/core/*.spec.ts'); do
  echo "$f $(git show HEAD:$f | wc -l) -> $(wc -l < $f)"
done

# 本批 10 个文件全绿;HEAD 基线与改后都是 441 个运行时条目
bun run test -- src/core/battleAnalysis.spec.ts src/core/cultivationStage.spec.ts \
  src/core/endgameService.spec.ts src/core/engineFacilitiesParity.spec.ts \
  src/core/eventEngine.spec.ts src/core/exploration.spec.ts src/core/goal.spec.ts \
  src/core/reforge.spec.ts src/core/storeResilience.spec.ts src/core/suppress.spec.ts

# 类型检查:主工作区当时还有别的 agent 未收尾的 src/core/formal/*,
# 故在 HEAD 的干净 worktree 里放上本批 10 个文件再跑(exit 0)
git worktree add --detach /tmp/xian-tc HEAD
ln -s "$PWD/node_modules" /tmp/xian-tc/node_modules
for f in $(git diff --name-only -- 'src/core/*.spec.ts'); do cp "$f" "/tmp/xian-tc/$f"; done
cd /tmp/xian-tc && bun run type-check
cd /workspace/xian && git worktree remove /tmp/xian-tc

bunx vp fmt --check $(git diff --name-only -- 'src/core/*.spec.ts')
bunx vp lint $(git diff --name-only -- 'src/core/*.spec.ts')
```

## 第四批:语义减量扩面(45 个 spec,净减 334 行)

2026-12-13 第四轮。第三批验证了「同形准备重复 ≥5 次」的文件能减 15~133 行/文件;
本批把同一方法扩到 45 个既有 `src/core/*.spec.ts`,目标再净减 500~1,000 行。
**实测净减 334 行**(`git diff --stat`:45 files changed, 580 insertions(+), 914 deletions(-)),
未达目标;逐文件上界与原因见下,未硬凑。

### 方法与筛选

只选满足下面任一条的文件,三类改写都不碰断言本体:

1. **整份输入字面量重复 ≥3 次**:抽一份 `EMPTY` 默认值 + `xxxOf(over)` 覆盖(如
   `celestialOverview` 的 12 行输入 ×4、`soulOverview` 的空卷 ×6)。
2. **同形夹具 / 安装器 ≥3 次**:收成一个本地函数(如 `singleSourceAudit` 的调用点扫描 ×3、
   `importCorruption` 的坏 localStorage ×5、`storeResilience` 的历练会话 ×4)。
3. **同源 import / 重复 `beforeEach`**:合并同一模块的多条 import,把重复钩子上提。
   这类只减准备行,不碰任何 `expect`。

### 逐文件

| 文件 | 行数 | Δ | 运行时条目 | 断言(词法) | 主要改写 |
| --- | ---: | ---: | ---: | ---: | --- |
| `soulOverview.spec.ts` | 183 → 135 | −48 | 5 → 5 | 22 → 22 | 空卷输入 ×6 → `EMPTY` + `overviewOf(over)`;`nextAction` 六例收成一行一条 |
| `celestialOverview.spec.ts` | 107 → 68 | −39 | 4 → 4 | 17 → 17 | 12 行输入字面量 ×4 → `EMPTY` + `overviewOf(over)`;`atCap` / `malformed` 复用同一份默认值 |
| `storeResilience.spec.ts` | 718 → 694 | −24 | 30 → 30 | 84 → 84 | 四份历练会话字面量 → `sessionOf(over)`,只写要坏的那几项 |
| `artifactEffects.spec.ts` | 638 → 619 | −19 | 22 → 22 | 66 → 66 | 中文数字表 ×2、玩家侧战斗夹具 ×5、战报文本 ×4 收成模块函数 |
| `singleSourceAudit.spec.ts` | 250 → 231 | −19 | 15 → 15 | 32 → 32 | 生产代码调用点扫描 ×3 → `callSites(pattern)` |
| `battleAnalysis.spec.ts` | 813 → 795 | −18 | 40 → 40 | 94 → 94 | `stats` 与 `mkStats` 合成一份(只差 `artifactProcs` 默认值);同源 import 合并 |
| `dataTextAudit.spec.ts` | 1804 → 1786 | −18 | 87 → 87 | 316 → 316 | 注释剥离 `src` ×4 提到模块级;递归数字收集 ×2 → `numbersIn`、契约数字 → `pactNumbers`;import 合并 |
| `saveRoundTrip.spec.ts` | 491 → 477 | −14 | 13 → 13 | 66 → 66 | 四份 localStorage 字面量 → `stubStorage(disk, over)`;复用 `specKit.bootStores` |
| `componentCoverage.spec.ts` | 159 → 147 | −12 | 4 → 4 | 5 → 5 | spec 语料 ×3 → `SPEC_TEXT`;组件名提取 ×2 → `baseName(rel)` |
| `saveMigration.spec.ts` | 251 → 240 | −11 | 11 → 11 | 41 → 41 | 两个存储安装器合成 `stubStorage(drop)`;重复 `beforeEach` 上提 |
| `engineChoiceParity.spec.ts` | 137 → 128 | −9 | 4 → 4 | 9 → 9 | 抉择上下文 ×2 → `CTX` |
| `astronomy.spec.ts` | 175 → 167 | −8 | 14 → 14 | 36 → 36 | 值日查找 ×2 → `mortalFavoredDay()`;两地参照收成两枚模块常量 |
| `progressionSim.spec.ts` | 310 → 302 | −8 | 14 → 14 | 40 → 40 | 最佳功法 ×2 → `bestGongfaAt(m)`;修速词条上限 → `BEST_AFFIX` |
| `apexNextStep.spec.ts` | 93 → 86 | −7 | 3 → 3 | 4 → 4 | 三份 8 行阶段输入 → `stageOf(over)` |
| `rebrand.spec.ts` | 157 → 150 | −7 | 5 → 5 | 14 → 14 | localStorage 替身收成带 `setItem` 覆盖的 `installFakeStorage` |
| `trialForecast.spec.ts` | 144 → 137 | −7 | 6 → 6 | 13 → 13 | 两份相同 `beforeEach` 上提;两条同源 import 合并 |
| `celestialCaliber.spec.ts` | 281 → 275 | −6 | 12 → 12 | 32 → 32 | 天品武器字面量 ×2 → `armWeapon(affixId)` |
| `pillValue.spec.ts` | 777 → 771 | −6 | 32 → 32 | 60 → 60 | buff 丹筛选 ×3 → `buffPills()` |
| `expIncome.spec.ts` | 337 → 332 | −5 | 12 → 12 | 29 → 29 | 境界分段三元 ×2 → `bandOf(realm)` |
| `explorationExpiry.spec.ts` | 156 → 151 | −5 | 5 → 5 | 14 → 14 | 已到点会话 ×2 → `OVERDUE` |
| `offlineParity.spec.ts` | 171 → 166 | −5 | 10 → 10 | 32 → 32 | `offline.ts` 源码 ×7 → `OFFLINE` 常量 |
| `enlightenBalance.spec.ts` | 197 → 193 | −4 | 7 → 7 | 12 → 12 | buff 字面量 ×2 → `buffOf(mods)` |
| `engineCraftParity.spec.ts` | 253 → 250 | −3 | 6 → 6 | 28 → 24 | `runCase×2 + toEqual` 收进 `parity()`;断言执行次数不变(见下) |
| `importCorruption.spec.ts` | 441 → 438 | −3 | 14 → 14 | 50 → 50 | 五份 localStorage 字面量 → `stubWrites(writes, over)` |
| `layoutMeasure.spec.ts` | 452 → 449 | −3 | 21 → 21 | 137 → 137 | `perf-profile.mjs` 源码 ×4 → `PERF` 常量 |
| `gateWiring.spec.ts` | 1070 → 1067 | −3 | 34 → 34 | 90 → 90 | 六门清单改用 `BROWSER_GATES`;`package.json` 原文只读一次;脚本名去重 |
| `typeFieldCoverage.spec.ts` | 342 → 339 | −3 | 7 → 7 | 10 → 10 | 生产语料构建 ×2 → `productionCorpus()` |
| `contentReachabilityAudit.spec.ts` | 515 → 513 | −2 | 22 → 22 | 43 → 43 | 同源 import 合并 |
| `economySim.spec.ts` | 356 → 354 | −2 | 17 → 17 | 43 → 43 | 同源 import 合并 |
| `samsaraAudit.spec.ts` | 389 → 388 | −1 | 22 → 22 | 52 → 52 | 四条同形 `byId` 提到模块级 |
| `apexDeedsFull.spec.ts` | 103 → 102 | −1 | 4 → 4 | 8 → 8 | 「零功业」档由 `ALL_DONE` 展开 |
| `engineCombatAblation.spec.ts` | 576 → 575 | −1 | 6 → 6 | 12 → 12 | 200 颗种子常量上提 |
| `brewHerbGradeNaming` / `daoNote` / `daoPathCoverage` / `dataHeaderAudit` / `equipGen` / `foeOrigin` / `gongfaRealmCoverage` / `heritageRefIntegrity` / `peakRealm` / `poolProximity` / `progressionDoc` / `statBreakdown` / `synergyScan` | 各 −1 | −13 | 不变 | 不变 | 同源 import 合并 |
| **合计** | **15,677 → 15,343** | **−334** | **626 → 626** | **1,804 → 1,800** | 平均 −7.4/文件 |

### 断言映射(旧 → 新)

- 除 `engineCraftParity` 外,44 个文件的断言**逐条原样未动**:只合并准备代码,
  `expect` 的接收者、期望值、消息都没变。
- `engineCraftParity` 的 5 条 `const now = runCase(...); const old = runCase(...); expect(now).toEqual(old);`
  → `const now = parity(...);`。`parity` 内仍是同一条 `toEqual`,每个用例仍执行一次 ——
  **执行断言次数不变**,词法 28 → 24 是「5 条同构断言收进 1 个函数」的结果,
  与第三批 `suppress` 的 91 → 87 同形。
- 无 `toEqual(精确)` → `toContain`、无 `expect(true)`、无删边界;没有删除测试文件、
  没有跳过用例、没有降低断言阈值。本批也没有合并任何边界用例。

### 为什么这一批到不了 500(逐文件上界)

- 45 个文件里 Δ ≤ −10 的只有 12 个;24 个文件只减 1~5 行。经过前三批,
  core spec 里「同形准备 ≥5 次」的大块重复已基本抽空,剩余重复低于「每条工厂
  3~8 行脚手架」的门槛。
- 本批之后对 45 个文件重扫 6 行 / 4 行不重叠块:6 行块只剩 `deadExportAudit` 1 组
  (单个大函数,没有可抽的夹具),4 行块多为 `});` / 空行之类的结构重复,不构成改写对象。
- 剩余两条路都与第二批/第三批量过的上界一致,且更差:
  - **同源 import 合并**:本批已做 20 处;544 个 core spec 里还剩约 20 处可合并,
    合计约 20~30 行,但多是 `import type` 与值导入混用,不能机械合并;
  - **同一 receiver 的连续 `toContain` 分组**:`layoutMeasure` 有 12 组 57 条,但本仓
    oxfmt 版心 100 列、中文按 2 列计宽,数组字面量会被拆成多行 —— 实测试排 3 组,
    2 组持平、1 组增 2 行,已放弃(与第二批 D 节、第三批「断言层上界」同一结论)。
- 因此本批的安全上界约 **350~380 行 / 45 文件**(已取 334)。要在「不删测试文件、
  不降断言、不改产品源码」三条约束下凑到 500,需再选 50~80 个文件做 1~5 行/文件的
  机械合并;单位收益低于本批,且每多一个文件就多一份维护面。按任务要求「不硬凑」,
  本批到此为止。

### 复现(第四批)

```bash
cd /workspace/xian
# 本批文件(45 个,全部在 src/core/*.spec.ts;无产品源码、无 specKit 改动)
git diff --name-only -- 'src/core/*.spec.ts'

# 行数对照(逐个文件:HEAD 与工作区各数一次)
for f in $(git diff --name-only -- 'src/core/*.spec.ts'); do
  echo "$f $(git show HEAD:$f | wc -l) -> $(wc -l < $f)"
done

# 45 个文件全绿(本次 45 files passed,运行时条目 626 不变)
bun run test -- $(git diff --name-only -- 'src/core/*.spec.ts' | tr '\n' ' ')
bun run type-check
bunx vp fmt --check $(git diff --name-only -- 'src/core/*.spec.ts')
```

范围证据:本批只改 `src/core/*.spec.ts`;`src/core/property/`、`src/core/formal/`、
`mortal*`、`worldGen*`、`voidWorld*`、`inventory*`、`worldReroll*`、`exportReach*`、
`tautologyGuard*` 一个文件未碰;`src/test/specKit.ts`、`package.json`、`vite.config.ts`
与全部产品源码未改;没有删除任何测试文件。工作区里 `src/core/property/` 的未跟踪文件
属于并行的属性测试任务,与本批无关。

## 第五批:结构性合并 —— 量过,不保留

2026-12-13 第五轮。前四批减的都是**单个文件内部**的样板(表驱动、夹具、语义改写);
这一批换一个方向:把同目录、同模块族的小 spec **并成一份**,消掉重复的
`import` / 顶层 `const` / 空行。方法本身成立(测试全绿、断言一条没动),但**行数收益
小到不值得保留** —— 实测 39 个 `src/ui/*.spec.ts` 并成 8 个文件只净减 33 行(−1.0%),
却要删掉 31 个文件名。量完之后整批回退,**工作区没有保留任何 spec 改动**。

### 审计:899 个宿主 spec 的行数分布

口径:`git HEAD` = 6a129d85,`src/` 下全部 `*.spec.ts` 共 899 个(含 `packages/engine`
80 个时为 979 个)。本任务可编辑的是 5 个顶层目录的 spec(不含 `src/core/property/`
33 个与 `src/core/formal/` 11 个),共 **842 个 / 137,704 行**。

| 行数档 | 文件数 | 行数档 | 文件数 |
| --- | ---: | --- | ---: |
| ≤40 | 16 | 121~150 | 118 |
| 41~60 | 35 | 151~200 | 115 |
| 61~80 | 137 | 201~400 | 119 |
| 81~100 | 156 | 401~1,000 | 41 |
| 101~120 | 101 | >1,000 | 4 |

p25 / 中位数 / p75 = 83 / 114 / 174 行(最小 21、最大 5,290)。
**小 spec 很多,但可删的没有想象中多**:≤120 行的 445 个里,有 190 个在
`docs/`、产品源码、`scripts/` 里**一次都没被点名**;其余 255 个被
`docs/development.md` 那本 2.8 万行流水账、产品注释或脚本引用着,删掉文件名会让
文档/注释指向不存在的文件。

同模块族的天然候选是场景取景那一族:`src/ui/` 下 `*Scene.spec.ts` 33 个、
`scene*.spec.ts` 9 个、`modal*.spec.ts` 4 个、`folio*.spec.ts` 10 个,合计 **56 个**,
其中 **45 个**无任何点名引用。它们的形状几乎一样(读一个 `.vue` / `.css`,
断言 `<InkScene>` 的属性),是结构化合并里风险最低的一档。

### 实测:8 组,39 → 8

每组保留一个既有文件名当宿主(见下「分类」),其余文件的内容原样搬进去:
只去重 `import`、顶层 `const`、空行,以及同名局部常量的重命名(如 5 个 `DLG`
按主题改名),**`it` 标题、`expect` 接收者/期望值/消息一字未动**。

审计时的估算是**每个被并文件省 2~4 行**(1 行 `vite-plus/test` import、0~1 行
`readSource` 一类模块 import、1 行空行),8 组合计约 −60~−120 行。实测只有 −33
(约 1 行/文件):文件头注释合并后仍保留,而每块之间又要补一行分隔空行,把导入去重
省下的行吃回去了一半 —— 这正是「结构性合并不省行」的机制,不是某一组选得不好。

| 组(宿主) | 并入的文件 | 行数(`wc -l`) | 运行时条目 | 净减 |
| --- | --- | ---: | ---: | ---: |
| `sceneFit.spec.ts` | sceneClearance / sceneAuditStable / sceneAccentSize / sceneInkFloor | 390 → 389 | 13 → 13 | −1 |
| `bondScene.spec.ts` | gongfaScene / slotScene / herbShopScene / gongfaMainScene / equipScene | 509 → 505 | 21 → 21 | −4 |
| `offlineScene.spec.ts` | pillScene / trialScene / brewingScene / buffScene / dismantleScene | 558 → 552 | 24 → 24 | −6 |
| `modalStack.spec.ts` | modalWorldInherit / modalBackdropFit / soulDetailScene / daoConfirmScene / collectionDetailScene | 457 → 453 | 21 → 21 | −4 |
| `atlasScene.spec.ts` | buildingScene / furnaceScene / mentorScene / collectionScene / expeditionScene | 460 → 453 | 23 → 23 | −7 |
| `folioIndexRail.spec.ts` | folioNotePrimitive / folioPosition | 243 → 239 | 18 → 18 | −4 |
| `reincarnationScene.spec.ts` | reincarnationOpen / reincarnationWarning | 250 → 249 | 10 → 10 | −1 |
| `realmVolumeScene.spec.ts` | rebirthScene / identityScene / regionIdentityScene | 292 → 286 | 12 → 12 | −6 |
| **合计** | **39 文件 → 8 文件** | **3,159 → 3,126** | **142 → 142** | **−33(−1.0%)** |

`expect(` 词法计数 426 → 426;`it` / `test` 142 → 142;断言的执行次数也没有变化
(本批没有把任何断言改成循环或表)。过 `oxfmt` 后 `realmVolumeScene` 补了 2 行
(3,128 行),故「保留态」的净减是 **−31(−1.0%)**;`git diff --stat` 为
`39 files changed, 2522 insertions(+), 2555 deletions(-)`,净 −33 与 `wc -l` 对得上。

> 口径的一次修正:第一版按 `split("\n").length` 数行,39 个文件会各多算一行末尾换行,
> 于是报成「−64」;用 `wc -l` 与 `git diff --stat` 对账后是 **−33**。合并的净减只有
> 每个被并文件约 1 行 —— 这与「导入被去重、但每份文件头注释与其间的空行都还在」一致。

### 验证

| 门 | 结果 |
| --- | --- |
| 合并前 39 个 spec | `bunx vitest run --reporter=json` → 39 文件 / 142 运行时条目全过 / 0 失败 |
| 合并后 8 个 spec | 8 文件 / 142 运行时条目全过 / 0 失败 |
| `bun run type-check` | 在 `HEAD` 的干净 worktree 里合入本批后 exit 0(主工作区当时有并行任务的未跟踪 `src/core/fuzz/*.spec.ts`,报的是那批 TS6133/TS2551,与本批无关) |
| `vp fmt --check` / `vp lint` | 8 个文件过 oxfmt(见上 +2 行)、oxlint 0 warnings / 0 errors |

类型检查用工作树隔离(与前几批同法):

```bash
git worktree add --detach /tmp/xian-merge HEAD
ln -s "$PWD/node_modules" /tmp/xian-merge/node_modules
# 在 /tmp/xian-merge 里做同一组合并,然后:
cd /tmp/xian-merge && bun run type-check && bunx vp fmt --check src/ui/*.spec.ts && bunx vp lint src/ui/*.spec.ts
cd /workspace/xian && git worktree remove --force /tmp/xian-merge
```

### 为什么不保留

- **单位收益约 1 行/文件**(33 行 ÷ 31 个被删文件)。这些行全部来自重复的
  `import { describe, expect, it }`、`import { readSource }` 与文件间空行;
  没有重复的夹具可收(场景族每组各读不同的 `.vue`/`.css`),也没有同构断言可并。
- **换来的是 31 个文件名消失**。本仓的检索习惯是「文件名就是题目」:
  `docs/development.md` 的 149 条轮次结论、`docs/design.md` 的判据索引、产品源码注释
  (如 `data/lifeTrials.ts`、`core/motivationType.ts` 里点名 spec)都按文件名指路;
  删名要同步改一大片文档,而本任务的可编辑范围只有 spec 与本节。
- **`docs-check` 会红**:`scripts/docs-check.mjs` 数真实 spec 文件数,要求
  `docs/development.md` 的「979 个 / 899 个」对得上(94/103/497 行),`README.md` 里
  也有同样的规模数(61/126 行)。删 31 个文件就得一并改这些,而本次不改那两份文档。
- 结论:**结构性合并不省行**;它省的是文件数与分类粒度,而这两样在本仓没有可验证的收益。
  已按此结论回退,不保留试合并。

### 放弃清单(不硬凑)

| 候选组 | 文件 | 不合并的原因 |
| --- | --- | --- |
| 手册清单 | `docListingScope` / `themeDocListing` / `trialDocListing` | 三个都被 `docs/development.md` 点名;删名即留下死引用 |
| 逆旅契 | `trialUnlockBind` / `trialAxisTruth` / `trialEncounterBind` / `trialSurfaceTruth` | 前三个被 `docs/development.md` 与**产品源码注释**点名(`data/lifeTrials.ts`、`core/lifeTrialService.ts`、`core/motivationType.ts`),产品源码不在可编辑范围 |
| 事件内容补录 | `skyEventContent` / `beyondEventContent` / `artifactEventContent` / `darkEventContent` / `lifespanEventContent` | 四个被 `docs/development.md` 点名,只剩 `beyond` 可删,凑不成一组 |
| 重名与文案 | `eventTitleUnique` / `eventTextReuse` / `leaveLabelUniform` / `petNameUnique` | 全部被 `docs/development.md` 点名,前三个还被 `data/events.ts` / `data/pets.ts` 注释点名 |
| 破题警告 | `vowWarnBeforeAct` / `vowWarnBeforeArtifact` | 两个都被 `docs/development.md` 点名 |
| 天气单位 | `weatherTribulationUnit` / `weatherUnitConsistency` | 被 `docs/design.md` 与 `docs/审计规范.md` 点名 |
| 存档平台 | `savePlatform` / `savePlatformNative` / `saveBackup` | 前两个各带 `vi.mock`,并文件会把 mock 提升到整份文件,风险高于收益 |
| 启动自愈 | `gongfaStartupSelfHeal` / `achievementStartupSelfHeal` | 两者都出现在本文第二/三批的表里,删名会让本文件自己点空 `docs-check` |

### 风险清单(下次再试前先看)

- **模块级状态**:`modalStack.spec` 有模块级弹窗栈单例 + `afterEach` 清理。并文件后
  顶层钩子会作用于全文件的用例;本次把它的清理保留在原 `describe` 语义内(栈空时是
  no-op),但换成有状态 store / pinia 的组就不能这样搬。
- **`__dirname` 相对路径**:842 个可编辑 spec 里有 **168 个**用 `__dirname` 拼源码/
  文档路径。同目录合并保持目录不变,可以照搬;跨目录合并会静默读到错误路径
  (症状是判据空转或读错文件),本批只并了同目录文件。
- **`test:report` 分类**:`scripts/test-report.mjs` 按**路径子串**分类,未登记的新文件名
  会让报告 `process.exit(1)`。故合并后的文件必须保留一个既有文件名;被删名字在
  `CATEGORIES` 里留下的是哑条目(不报错,但类别计数会漂移)。跨类别合并(如
  Contract ↔ Audit)不阻断,但会削弱「失败时缩小范围」这个唯一用途。
- **元判据对文件名的假设**:`scanGuardMeta` / `reportTestDecl` / `tautologyGuard` 都逐份
  扫 spec 文本,合并后仍逐份成立(声明、防空转、恒真断言都随块搬过去);
  `testReportBalance` 只读 `CATEGORIES` 的静态结构,不读实际文件,故不受影响。
- **文档即索引**:`docs/development.md` 的历史轮次结论、`docs/design.md` 的判据索引、
  产品源码注释都会点名 spec 文件。这是「可删文件」只有 190/445 的主因 ——
  合并前先跑一遍「docs + src + scripts + packages 里有没有 `<stem>.spec(.ts)`」。

### 范围证据

试合并只写了 `src/ui/*.spec.ts`(39 → 8),没有碰 `src/core/`、`src/stores/`、
`src/composables/`、`src/utils/`、`src/core/property/`、`src/core/formal/`,
也没有改 `src/test/specKit.ts`、`package.json`、`vite.config.ts` 与任何产品源码。
量完之后用 `git checkout --` 还原了全部 39 个文件:`git status --short` 现在只有
本节所在的 `docs/verification/code-size.md`(外加并行任务留下的未跟踪
`src/core/fuzz/`,与本批无关),`git status` 里没有任何 `D`(删除)条目。
本批**没有提交 git**;`bun run type-check` 在 `HEAD` 的干净 worktree 里 exit 0。

## 第六批:产品数据工厂化 —— 8 个文件净减 541 行

2026-12-13 第六轮(`git HEAD` = b2daceba)。前五批都在 `*.spec.ts` 侧;这一批转向
产品数据 `src/data/**`(64 个非 spec 文件 / 25,076 行)与 core 的重复常量表。
结论:**数据层还能减,但只剩「字段短、整表没有工厂」的一档**;长中文 prose 表与被
spec 按源码文本解析的文件不赚,core 的重复常量表也接近为 0。

### 先量:重复形状与可减上界

用 TypeScript 编译器 API 逐文件取对象字面量(字段名集合 + 跨行跨度),再按
「本地工厂 + 100 列版心(中文按 2 列)」模拟改写后的行数:

| 指标 | 数值 |
| --- | ---: |
| `src/data/*.ts`(非 spec) | 64 文件 / 25,076 行 |
| 对象字面量 | 4,440 个,其中跨行 1,424 个(跨行部分共 12,263 行) |
| 已由本地工厂承压的大表 | `events` 963(`ev()`)· `equipment` 842(`t()`)· `enemies` 368(`e()`)· `gongfa` 260(`g()`)· `pills` 245(`p()`)· `gongfaBranches` 199(`b()`) |
| 模拟后仍净减的整表 | 8 个文件,模拟净减约 490(实测 541) |
| 模拟后不赚的整表 | 长 prose / 嵌套字段表,≤0(见下放弃清单) |

规则是 `oxfmt` 的版心 **100 列**(中文按 2 列):**工厂调用一旦超宽,会把每个实参各占一
行** —— 7 个字段就是 9 行,比对象字面量(字段行 + 两个花括号)还多;所以只有「字段短、
整条调用能压成 1~2 行」或「最后一个实参是对象、可走末实参展开」的表才净赚。这也解释了
为什么前几批在 spec 侧的表驱动多数增行 —— 是同一个版心约束。

core 侧:跨文件逐字相同的 `const` 初始化只有 2 组(九槽清单 `SLOT_COURIER` 与
`GEAR_SLOTS`;`endgameService` 与 `secretRealm` 的 `ref`),同值正则 2 对
(`/\.0$/`、`/^realm_(\d+)_(\d+)$/`);同内容的九槽清单共 4 处(另有
`inflationAudit` 的 `WEAR_SLOTS` 与 `engineWorld` 的 `DROP_SLOTS`)。共享这些常量的
净减上限约 24 行,收益低于改动面(见放弃清单)。

### 逐文件

| 文件 | 前 → 后 | Δ | 改写条目 | 写法 |
| --- | ---: | ---: | ---: | --- |
| `pets.ts` | 522 → 331 | −191 | 44 | `PETS` → `pet()`;`icon` 由 `beastIcon(family)` 派生 |
| `ziwei.ts` | 176 → 102 | −74 | 14 | `STARS` → `star()`;`PALACES` 未动 |
| `mutators.ts` | 177 → 113 | −64 | 20 | `MUTATORS` → `mu()` |
| `titles.ts` | 181 → 121 | −60 | 29 | `TITLES` → `ti()` |
| `pills.ts` | 889 → 831 | −58 | 13 | 带 `icon` 的 13 味:`icon` 由第 7 实参移入 `body`(其余 86 味一行未动) |
| `quests.ts` | 364 → 323 | −41 | 40 | `MAIN_QUESTS` → `q()`、`DAILY_TASKS` → `daily()` |
| `veins.ts` | 92 → 54 | −38 | 7 | `VEINS` → `vein()` |
| `chains.ts` | 880 → 865 | −15 | 9 | `CHAINS` → `chain()`(9 条链只占表头一段) |
| **合计** | **3,281 → 2,740** | **−541(−16.5%)** | **176** | — |

`git diff --stat`(仅 `src/data`):`8 files changed, 782 insertions(+), 1323 deletions(-)`。
表体条目数、字段值、数组长度一条未变;减的是每条重复写的字段名、`true/false` 的键与花括号。

### 等价证据

1. **运行时值逐字段对照(66 个 data 模块,零差异)**:在 `HEAD` 的干净 worktree 与工作区
   各跑一次深序列化快照,比较**键序、值、`undefined` 键、数组长度**;`pets.ts` 的 `icon`、
   `pills.ts` 的默认 `icon: "flask"`、所有 `mods`/`skills`/`phases` 嵌套对象都比对到字段。
   函数记作占位符:实测 Bun 会把模块级 `const` 字面量内联进函数体,同一份源码两次
   `toString()` 可能不同(如 `veins.ts` 的 `insightDiscountOf`),故不比函数源码;
   8 个文件里的导出函数(`veinDef`/`mutatorDef`/`pillDef`/`chainOfEvent` 等)**一行未改**
   (`git diff` 可核)。
2. **类型**:`bun run type-check` 在工作区会因并行任务留下的未跟踪 fuzz spec
   (临时探针已删除,正式判据见 `src/core/fuzz`)报 TS6133(与本批无关);在 HEAD 干净 worktree 放入
   这 8 个改后文件后 **exit 0**。
3. **字段级证明**:
   - `pets.ts`:改写前先量 44/44 `icon === beastIcon(family)`(其中 10 只 `icon !== family`,
     但都等于族类表给出的形),再让工厂派生;返回对象的字段顺序保持
     `id, name, desc, icon, family, quality, mods, personality`。
   - `pills.ts`:13 味带 icon 的丹,效果对象与 `alchemyLevel` 原样;`icon` 的默认值仍是
     `"flask"`,未带 icon 的 86 味实参一个没动。
   - 其余 6 个文件是逐字段位置搬运,工厂返回的对象字段顺序与原地字面量相同。
4. **头注计数**:`dataHeaderAudit.spec` 全绿 —— 数据文件头注释里的「N 条 / N 件 / N 味」
   与真实数组长度仍一致(`pets` 44、`pills` 99、`chains` 9 等数字未动)。
5. **相关 spec**:按 import 反查(8 个数据模块 + 传递依赖)全绿;`vp fmt --check` 与
   `vp lint` 对 8 个文件 0 warnings / 0 errors。

### 放弃清单(量过,不改)

第六批的放弃项逐条复核后结论不变(长 prose / 源码文本判据 / 已工厂化三档);下表另列本轮新量过的候选。

| 候选 | 现状 | 估算 | 不做的原因 |
| --- | ---: | ---: | --- |
| `qualities.ts` `QUALITIES` | 9 条 / 99 行 | −80 | 改后 `docs/verification/invariants.md:191` 的 `data/qualities.ts:143-174` 行号失效,而该文档不在本任务可编辑范围 |
| `realms.ts` `REALMS` | 21 条 / 189 行 | 0~增行 | 7 个字段(含长 `lore`)必被拆成每实参一行 = 9 行/条,与现状持平再扣工厂即增行 |
| `endgame.ts` `TRIALS` / `DAO_PATHS` | 10 条 / 170 行;8 条 / 274 行 | 增行 | 13 字段 + 嵌套 `ruleText`/`rules`;且条目内含位置相关的「为什么」注释(镇岳成本、剑意 vs 蓄势),搬出即失去位置 |
| `secretRealms.ts` | 18 条 / 210 行 | −4(扣工厂后) | 长 `desc` 撑爆 100 列;模拟收益不足以抵工厂 |
| `linggenAffinity.ts` / `heritage.ts` / `souls.ts` | 11 / 8 / 6 条 | ≤0 | 同上:长中文说明 + 嵌套字段,工厂调用逐实参一行 |
| `earlyGame.ts` / `qimen.ts` / `bondEvents.ts` / `daolu.ts` / `buildings.ts` / `equipSets.ts` | — | — | spec **按源码文本**解析这些文件(`EARLY_EVENT_DECAY` 键、`desc:` 字段、qimen/bondEvents/daolu 的 DATA 文本、buildingCardSource、uiLayering 的 equipSets);改字段标签会让判据空转或误红 |
| `pills.ts` 头注释 | — | 0 | `pillValue.spec` 读头注释的法则编号、`docs/development.md` 引用 `pills.ts:36`;本轮只改表体,头注释与行号段未动 |
| 已工厂化的表:`events` / `equipment` / `enemies` / `gongfa` / `gongfaBranches` / `artifacts` / `affixes` / `achievements` | — | 0 | 这些表的跨行已是「末实参展开 + 嵌套对象」的最小形状,没有可搬的字段名 |
| core 九槽清单 ×4 | 4 处逐字相同 | 约 −24 | 要动 4 个 core 文件,并把 `GEAR_SLOTS`/`SLOT_COURIER` 从可变数组改成共享只读元组;用法全是 `find`/`filter`/`for`/`indexOf`,类型可行,但单位收益约 5 行/文件,低于本批门槛 |
| core 逐字常量 2 组 / 同值正则 2 对 | 各 1~3 行 | 0 | 共享需新增 import 与导出面,净收益 0 |

### 风险与边界

- **这不是「删数据」**:事件、丹药、灵兽、称号等条目一条未删,字段值一个未改;减掉的是
  每条重复写的字段名与花括号。`dataHeaderAudit` 的头注计数仍由真实数组长度守着。
- **工厂签名成为新契约**:加一个字段要同时改工厂与整张表;复审时字段含义靠工厂签名,
  不再每条自带字段名 —— 这是减量的来源,也是本批唯一的可读性代价。
- **派生的两处**:`pets.icon` 现在随族类表走(与敌人同一入口;`inkIcons`/`petFamily*` 判据
  全绿),`pills.icon` 默认值仍在工厂里写一次。两处都由快照对照确认运行时相等。
- **未提交 git**;范围只含 `src/data/*.ts` 与本文件,没有改 `src/core`、spec、
  `package.json`、`vite.config.ts`;工作区里 `src/core/fuzz` 下的 spec 属并行任务,
  与本批无关(那批临时探针已删除)。

### 复现(第六批)

```bash
cd /workspace/xian
git diff --stat -- src/data
for f in chains mutators pets pills quests titles veins ziwei; do
  echo "$f $(git show HEAD:src/data/$f.ts | wc -l) -> $(wc -l < src/data/$f.ts)"
done

# 等价对照:HEAD 干净 worktree 与工作区各 import 66 个 data 模块后深序列化
git worktree add --detach /tmp/xian-data-base HEAD
ln -s "$PWD/node_modules" /tmp/xian-data-base/node_modules
# 快照脚本:保留键序与 undefined 键,函数记 "<fn>";两边各跑一次后 diff
#   cd /tmp/xian-data-base && bun --tsconfig-override=tsconfig.app.json /tmp/data-snapshot.ts src/data > /tmp/base.json
#   cd /workspace/xian   && bun --tsconfig-override=tsconfig.app.json /tmp/data-snapshot.ts src/data > /tmp/now.json
#   diff -q /tmp/base.json /tmp/now.json

# 相关 spec(文件清单由 import 反查生成,不在文档里手抄)
bun run test -- $(grep -rlE '@/(data/(pets|titles|quests|ziwei|mutators|veins|pills|chains))' \
  --include=*.spec.ts src packages | tr '\n' ' ')
bunx vp fmt --check src/data/{chains,mutators,pets,pills,quests,titles,veins,ziwei}.ts
bunx vp lint src/data/{chains,mutators,pets,pills,quests,titles,veins,ziwei}.ts

# 类型检查(主工作区并行任务的未跟踪 fuzz spec 会报 TS6133,故隔离)
git worktree add --detach /tmp/xian-tc HEAD
ln -s "$PWD/node_modules" /tmp/xian-tc/node_modules
for f in chains mutators pets pills quests titles veins ziwei; do
  cp "src/data/$f.ts" "/tmp/xian-tc/src/data/$f.ts"
done
cd /tmp/xian-tc && bun run type-check
```

## 第七批:嵌套效果与派生字段 —— 5 个文件净减 1,399 行

2026-12-14 第七轮(`git HEAD` = c89f943e)。第六批之后,`src/data` 里剩下的不是「整表没有
工厂」,而是**工厂内部的嵌套字面量**:`o(...)` 一旦因长文案折行,末实参里的效果对象也会被
oxfmt 展开成四行,而它的字段名(`type` / `id` / `amount`)每条都一样。另一类是可从位置
派生的重复字段(境界成就的 id 与 cond、灵材的 lore 三元组)。

### 先量:两类新候选

| 指标 | 数值 |
| --- | ---: |
| `events.ts` 里的效果对象 | 561 个(其中 241 个已被展开成多行,共 1,106 行) |
| `chains.ts` 里的效果对象 | 98 个(其中 35 个多行) |
| 显式 `{ type: "nothing" }` | 89 处(88 处独占一条后果,可省略;1 处是 `o()` 自己的默认值) |
| `achievements.ts` 境界成就 | 21 条 / 148 行,`a_rN` 与 `major: N` 逐条重抄 |
| `crafting.ts` `SKILLS` | 9 条 × 7 行对象字面量 |
| `materials.ts` `MATERIALS` | 16 条,`lore` 三元组把每条调用撑成 14 行 |

版心约束仍是 oxfmt 的 100 列(中文按 2 列):只有「整条调用能压成 1 行」的才净赚,
所以本批的写法是**一行构造器 + 位置派生**,而不是把整表搬进 `map`。

### 逐文件

| 文件 | 前 → 后 | Δ | 改写条目 | 写法 |
| --- | ---: | ---: | ---: | --- |
| `events.ts` | 4,668 → 3,592 | −1,076 | 553 处效果调用 + 88 处 `nothing` 省略 | 本地一行构造器 `mt/xp/bf/pt/eq/st/pl`;`cond` 里的同形对象保持字面量 |
| `chains.ts` | 865 → 708 | −157 | 98 处效果调用 | 本地 `mt/xp/bf/eq`(与 `o/c/ev` 一样各带一份) |
| `achievements.ts` | 284 → 198 | −86 | 21 条境界成就 | `realmAch(major, name, desc, reward)`;id 与 cond 由 major 派生,reward 仍写字面量 |
| `crafting.ts` | 264 → 214 | −50 | 9 项技艺 | `SKILLS` → `sk()` |
| `materials.ts` | 300 → 270 | −30 | 16 味灵材 | `lore` 三元组改为 3 个实参,工厂重装为元组 |
| **合计** | **6,381 → 4,982** | **−1,399(−21.9%)** | — | — |

`git diff --stat -- src/data`:`5 files changed, 936 insertions(+), 2335 deletions(-)`。
事件条数、选项条数、后果条数、效果条数、字段值、数组长度一条未变。

### 等价证据

1. **运行时值逐字段对照(66 个非 spec data 模块,零差异)**:在 `HEAD` 的干净 worktree 与
   工作区各跑一次深序列化(保留键序、`undefined` 键、数组长度、嵌套对象、`Map` 键值、
   `-0` / `NaN`),4,002,704 字节输出 `diff` 完全一致。函数记为占位符,但**所有被改动的
   构造器产物**(553 + 98 个效果对象、21 条成就的 `reward`、9 项技艺、16 味灵材)都逐字段
   参与了对照。
2. **类型**:在 `HEAD` 干净 worktree 里只替换这 5 个文件后 `bun run type-check` **exit 0**。
   改过程中它抓到一类真错:`{ type: "stone", tierAmount }` 同时属于 `EventEffect` 与
   `EventCond`,被误改成 `st(...)` 的 8 处 `cond` 当场报 TS2322 —— 已改回字面量,这 8 处
   不是效果,不能走效果构造器。
3. **相关 spec**:按 import 反查的 69 个 spec 文件全绿;`walkFiles` 扫全仓的
   44 个元判据也全绿,含 `dataHeaderAudit`(事件/奇缘/成就的头注计数)与
   `deadExportAudit`。
4. **源码文本判据的边界**:`rewardReachability` 用正则扫全仓 `titleId: "..."` 判定称号
   发放点。第一版把 reward 整份放进位置参数,它立刻报 21 顶称号「无来源」—— 故
   `realmAch` 的 reward 仍以字面量对象传入(工厂内部再按 `stoneTier → wudao → titleId`
   的键序重建),该 spec 全绿。**这条判据守的是源码文本,不是运行时值**;改数据写法时
   必须让 `titleId:` 仍可被扫到。
5. **头注与结构数**:`data/events.ts`(178 个随机事件)、`chains.ts`(9 条缘 · 24 个阶段
   事件)、`achievements.ts`(66 个)的头注计数与真实数组长度仍一致。本批没有新增
   `src/data/*.ts`(构造器写在两个事件表各自文件里,与既有的 `o/c/ev` 同形),
   `docs-check` 的结构块计数仍是 66 个模块。
6. **格式与 lint**:`bunx vp fmt --check` 与 `bunx vp lint` 对 5 个文件 0 warnings / 0 errors。

### 引用行号校正(只改数字)

减行会让文档里按行号引用的证据失效。经 Lead 授权,只更新数字、不动正文,并逐处核对
新行号确实落在被引用的那句话上:

| 文档 | 原文引用 | 改为 | 该行现在是什么 |
| --- | --- | --- | --- |
| `docs/verification/invariants.md` EV-1 | `events.ts:65,4204`、`chains.ts:130` | `events.ts:79,3244`、`chains.ts:134` | 两张事件表的开头;奇缘首个效果行 |
| 同上 EV-3 | `events.ts:65-4670` | `events.ts:79-3592` | `EVENTS` 开头 → `eventDef` 结束 |
| 同上 边界二 | `events.ts:67` | `events.ts:81` | `...CHAIN_EVENTS,` 那一行 |
| `docs/design.md:9631`、`docs/development.md:14861` | `chains.ts:113` | `chains.ts:122` | `CHAIN_EVENTS` 定义行 |

**原文引用本身已经漂移**:`chains.ts:113` 在 `HEAD` 实际是 115(`CHAIN_EVENTS` 定义行),
`events.ts:65-4670` 的终点 4670 已越过 `HEAD` 的 4668 行文件尾。故不是机械偏移,而是
**按引用目标重新取的真实行号**。

### 放弃清单(量过,不改)

第六批的放弃项逐条复核后结论不变(长 prose / 源码文本判据 / 已工厂化三档);下表另列本轮新量过的候选。

| 候选 | 现状 | 估算 | 不做的原因 |
| --- | ---: | ---: | --- |
| `qualities.ts` `QUALITIES` | 9 条 / 101 行 | 约 −80 | `invariants.md` 的 QL-1/QL-2/QL-3 引用了 `qualities.ts:39-140` 与 `143-174`;这组行号不在本轮授权的 6 处内,缩表会让三条证据指空 |
| `regions.ts` | 44 条 / 661 行 | −43 | 去掉显式 `requireCleared`、改为「上一条的 id」可由数组顺序派生;但这把内容变成位置契约,且要引入模块级可变状态,收益不抵维护风险 |
| `realms.ts` `REALMS` | 21 条 / 339 行 | ≤0 | 7 字段含长 `lore`;工厂调用仍逐实参一行(8 行 vs 对象 9 行),`world`/寿元按序号派生同样把内容变成位置契约 |
| `secretRealms.ts` | 18 条 / 324 行 | −4 | 长 `desc` 撑爆版心;上一批已量过,扣工厂后不足 |
| `endgame.ts` `TRIALS` / `DAO_PATHS` | 10 条 / 170 行;8 条 / 274 行 | 增行 | 13+ 字段、嵌套 `ruleText`/`rules`,且条目里有位置相关的「为什么」注释 |
| `linggenAffinity.ts` / `souls.ts` / `heritage.ts` / `yijing.ts` | 11 / 6 / 8 / 8 条 | ≤0 | 字段数与实参一一对应,长中文让调用退化为每实参一行 |
| `buffs.ts` | 43 条 / 487 行 | ≤ −20 | 只有「kind 默认 pill、icon 默认值」能省 1 行/条;`desc` 与 `mods` 仍撑宽,调用照旧展开 |
| `pills.ts` | 99 条 / 831 行 | 0 | 已是「末实参对象展开」的最小形状;拍平成位置实参会变成 9~10 行/条 |
| `earlyGame` / `qimen` / `bondEvents` / `daolu` / `buildings` / `equipSets` | — | 0 | spec **按源码文本**解析(`EARLY_EVENT_DECAY` 键、`desc:` 字段、qimen/bondEvents/daolu 的 DATA 文本、buildingCardSource、uiLayering 的 equipSets);改写法会让判据空转 |
| 已工厂化的 `pets` / `titles` / `quests` / `ziwei` / `mutators` / `veins` / `chains` / `pills` | — | 0 | 第六批已压;本批只动了 `chains` 的嵌套效果 |
| core 对象组(`weather` / `bossArchetypes` / 各审计模块) | — | ≤0 | 同版心约束:对象属性每行一条,工厂不省行;九槽清单共享约 −24 行需动 4 个 core 文件,且本轮有并行任务在改 core,故不动 |

### 风险与边界

- **减的是排版,不是内容**:事件/选项/后果/效果一条未删,成就与技艺、灵材的字段值一个未改;
  删除的 88 个 `{ type: "nothing" }` 是 `o()` 的默认值,等价对象仍由 `o()` 生成。
- **构造器是文件本地工厂**:`events.ts` 与 `chains.ts` 各带一份 `mt/xp/bf/...`,与两文件
  本来就各带一份 `o/c/ev` 一致;没有新增 data 模块,`docs-check` 的结构数不受影响。
- **位置派生只用在「阶梯」上**:成就的 `a_rN`/`major` 是 0~20 连续阶梯,序列号就是契约
  (境界表同序);不是通用做法,别的表不套用。
- **源码文本判据仍能扫到**:`realmAch` 的 reward 保持字面量 `titleId:`;若将来把 reward
  再压成纯位置参数,`rewardReachability` 会立刻报 21 顶称号无来源。
- **未提交 git**。范围只有 5 个 `src/data` 文件、本轮新增的引用行号(3 个文档)与本文件;
  `package.json`、`vite.config.ts`、测试文件均未改。工作区里 `src/core/secretRealm.ts`、
  `src/stores/player.ts`、`src/composables/useBrewing.ts`、`src/core/engineCraft.ts` 与
  `src/core/fuzz/` 下的 spec 属并行任务,与本批无关。

### 复现(第七批)

```bash
cd /workspace/xian
git diff --stat -- src/data
for f in events chains achievements crafting materials; do
  echo "$f $(git show HEAD:src/data/$f.ts | wc -l) -> $(wc -l < src/data/$f.ts)"
done

# 等价对照:HEAD 干净 worktree 与工作区各 import 66 个 data 模块后深序列化
git worktree add --detach /tmp/xian-data-base HEAD
ln -s "$PWD/node_modules" /tmp/xian-data-base/node_modules
# 快照脚本:保留键序与 undefined 键,函数记 "<fn>";两边各跑一次后 diff
#   cd /tmp/xian-data-base && bun --tsconfig-override=tsconfig.app.json /tmp/data-snapshot.ts src/data > /tmp/base.json
#   cd /workspace/xian   && bun --tsconfig-override=tsconfig.app.json /tmp/data-snapshot.ts src/data > /tmp/now.json
#   diff -q /tmp/base.json /tmp/now.json

# 相关 spec(文件清单由 import 反查生成,不在文档里手抄;排除并行任务的 fuzz 目录)
bun run test -- $(grep -rlE '@/(data/(events|chains|achievements|crafting|materials))' \
  --include=*.spec.ts src | grep -v '/fuzz/' | tr '\n' ' ')
# 扫全仓的元判据(deadExportAudit / dataHeaderAudit / rewardReachability 等)
bun run test -- $(grep -rl 'walkFiles(' --include=*.spec.ts src | grep -v '/fuzz/' | tr '\n' ' ')

bunx vp fmt --check src/data/{events,chains,achievements,crafting,materials}.ts
bunx vp lint src/data/{events,chains,achievements,crafting,materials}.ts

# 类型检查(主工作区并行任务的未跟踪 fuzz spec 会报 TS6133,故隔离)
git worktree add --detach /tmp/xian-tc2 HEAD
ln -s "$PWD/node_modules" /tmp/xian-tc2/node_modules
for f in events chains achievements crafting materials; do
  cp "src/data/$f.ts" "/tmp/xian-tc2/src/data/$f.ts"
done
cd /tmp/xian-tc2 && bun run type-check
```

## 第八批:F31–F41 新增 spec 样板压缩 —— 12 个文件净减 69 行

2026-12-14 第八轮(`git HEAD` = 4dc9d400)。对象是 `4dc9d400` 新增的 12 个 spec:
8 个 `src/core/property/` 种子化属性 + 4 个 `src/core/formal/` 有限域不变量。它们与
第三批的「同形准备重复 ≥5 次」文件不同:每份的生成器 / 收缩器都是**这一条性质特有的**,
可减的只有表构造器、成对的夹具函数与同一段 try/catch。

### 范围证据

```text
git log --name-only --pretty=format:'%h %s' 6695fcf6..HEAD
  → 只有 4dc9d400 一个提交
  → 新增 spec 13 个:8 property + 4 formal + src/core/tautologyGuard.spec.ts
    (tautologyGuard 在 src/core/ 根,不在本批三个目录,且它是元判据,不动)
git log --diff-filter=A 6695fcf6..HEAD -- src/core/fuzz   → 空
  fuzz 最近一批新增止于 6695fcf6 —— 即范围基线本身,故本批 fuzz 新增为 0
开始工作时 git status --porcelain -uall                    → 空(无未提交批次文件)
```

12 个在范围 spec = **2,792 行**(提交里「约 3,000 行」还含 `tautologyGuard` 的 273 行)。
运行期间工作区另有并行任务的改动(`src/App.vue`、`src/stores/*`、`src/core/fuzz/` 下
新建的 spec 等),均未触碰;其中两条新 fuzz spec 后来各带一条未登记的 `>= 0`,
会让 `tautologyGuard` 变红(见下「判据与断言的等价」)。

### 先量:重复形状与可减上界

12 个文件合计 2,792 行:代码 2,158、注释 452(16.2%)、空行 182(6.5%);`it` 28 个、
`expect(` 145 个调用点。去注释 / 空行后按**不重叠** 4 行窗口跨文件比较,只有 13 组重复,
其中真样板三处,其余是 `}` / `return null;` 这类结构行:

| 重复块 | 位置 | 可删 | 结论 |
| --- | --- | ---: | --- |
| settings 的 7 个布尔名单 | `settingsBoolResidual` ↔ `settingsSanitizeLaws` | 18 | 收进共享模块要写 `src/test/specKit.ts`(超出本任务写范围) |
| 事件 `ALL_EVENTS` + 灵石花费过滤 | `eventGateCostResidual` ↔ `eventChoiceGateLaws` | 28 | 同上;放进 `src/core` 会让产品树多一个测试专用模块 |
| `corrupt*` 的 switch 骨架 | `markReplayResidual` ↔ `voidWorldShapeResidual` | 4 | 只有 `switch (int(rng, 0, 15))` 与 `case 0..3` 同形,case 体各不同 |

共享模块的净账:三处可删 50 行,但 switch 壳能回收的不到一半,实收约 46 行;模块与 4 处
import 约 +35 行,**净 ≤ −10 行**,且必须越过声明的写权限 —— 不赚。「逐字相同行」去重上界
456 行是假上界,几乎全部来自 `});` 与注释围栏。
**可减上界约 70~90 行(2.5%~3.2%)**;实减 69 行,已接近上界。

### 逐文件(试点 6 个)

| 文件 | 前 → 后 | Δ | 写法 |
| --- | ---: | ---: | --- |
| `formal/gateRuleTextLaws.spec.ts` | 284 → 260 | −24 | 本地 `sample(rules, segment)` 表构造器 + `periodic(...)` 四元组构造器;3 处重复的 `perRounds` 字面量与 2 处同值 `gateRuleSummary(...)` 复用变量;`silent` 改由恒等表派生 |
| `property/pillBanBatchResidual.spec.ts` | 207 → 193 | −14 | `runSingle` / `runBatch` 合成 `run(c, batch)`:夹具、`vi.spyOn`、禁令读数只写一次 |
| `formal/settingsSanitizeLaws.spec.ts` | 382 → 370 | −12 | 3 个 `describe` 各自的同一 `beforeEach` 提到文件级;ST-1 的「首修 7 键 + 幂等 7 键」两次同形循环合成一次(先存 `first` 快照);两个音量赋值合成一次解构赋值 |
| `property/markReplayResidual.spec.ts` | 234 → 226 | −8 | 合法 / 坏 replay 两条分支共用一次 `try { replayMark } catch` 与结果判定;抛错信息按 `valid` 插值,逐字不变 |
| `property/lifeTrialTrialResidual.spec.ts` | 206 → 198 | −8 | `shrink` 的候选构造改为「raw 表 + map」,候选顺序(合法化简 → null → `{}` → 道果 0 → 道果 1)不变 |
| `property/titleOwnershipOrderResidual.spec.ts` | 180 → 177 | −3 | 只用一次的 `ownedIds` 内联到 `legit` 计算处,口径注释随行 |
| **合计(6 文件)** | **1,493 → 1,424** | **−69** | `git diff --stat`:83 insertions / 152 deletions |

12 个文件 2,792 → **2,723(−69,−2.5%)**;未改的 6 份为
`daoRuleTextLaws`(380)、`eventChoiceGateLaws`(319)、`eventGateCostResidual`(120)、
`lootExpectationResidual`(125)、`settingsBoolResidual`(162)、`voidWorldShapeResidual`(193)。

### 判据与断言的等价

- **用例数**:12 文件 `it` 28 → 28(6 个改动文件逐个不变)。
- **静态 `expect(` 调用点**:145 → 145(逐文件计数不变;本批没有合并 / 删除断言)。
- **执行断言**:ST-1 原来每档「7 键 × 2 断言 + 7 键 × 1 断言」= 21 次,改写后每键 3 次 × 7
  = 21 次;其余循环 / 分支只重排执行顺序,次数不变。
- **种子 / 阈值 / 错误信息**:改动文件的种子(`0x31f31` / `0x33f33` / `0x37f37` / `0x40f40`;
  settings 用 `0x5eed5eed`)与 `runs` 32 / 56 / 64、GC-3 的 `59,049`、ST-3 的 240 组、
  所有 `offenders.push(...)` 与 `return "..."` 文案逐字未改;
  `BAD_*` 池、`TIERS`、`FIELD_CASES` / `IDENTITY_STATES` 的取值一条未动。
- **测试**:`bun run test -- src/core/property src/core/formal` 连续两次均
  **68 个 spec 文件 passed**,exit 0(两次仅耗时与文件完成顺序不同);并行任务的改动
  落盘后再跑一次仍是 68 个 spec 文件 全绿。
- **类型**:`HEAD` 干净 worktree 只替换这 6 个文件后 `bun run type-check` **exit 0**。
- **格式 / lint / 元判据**:6 个文件 `vp fmt --check` 通过、`vp lint` 0 warnings / 0 errors;
  `tautologyGuard` 在本批落盘时 3 条判据全绿(本批没有新增 `>= 0` 主语)。其后并行任务的
  `src/core/fuzz/apprenticeCrossSaveFuzz.spec.ts` / `dongfuVeinOfflineFuzz.spec.ts` 带了两条
  未登记主语,该元判据现在会红 —— 与本批 6 个文件无关。

### 放弃清单(量过,不改)

| 候选 | 估算 / 实测 | 不做原因 |
| --- | --- | --- |
| `settingsBoolResidual` 的 `shrink` 表驱动 | 试改 162 → 162(0) | oxfmt 把候选数组重新展开;已回退,文件回到 `HEAD` |
| 音量两字段的循环合表 | 可 −7,但静态 `expect(` 从 4 个收成 2 个 | 与「断言调用点不减」的口径冲突;保留原写法,改从 ST-1 合循环与赋值合一拿回同样 −12 |
| `daoRuleTextLaws` 的木桩快照工厂 | 实测 23 行 vs 原 23 行 | `tank` / `wall` 合并成 `snap(...)` 后,oxfmt 又把对象字面量展开成一行一属性 |
| `eventChoiceGateLaws` 的 offender / validator 本地 helper | 每处省 1~2 行,helper 脚手架 3 行 | 两个 `it` 里各要一份,净 ≤ 0 |
| `voidWorldShapeResidual` 去掉单行 `if` 的花括号 | 约 −6 | 那是排版不是样板;同目录风格是显式花括号,不动 |
| `eventGateCostResidual` / `lootExpectationResidual` | 0 | 120 / 125 行,已是最小形状,无同形准备重复 |
| 注释 452 行(16.2%) | — | 本文件「明确不可删的边界」把判据来路列为不可删;本批未动 |
| `src/core/fuzz/` | 0 文件 | 范围内没有新增(见范围证据) |

### 复现(第八批)

```bash
cd /workspace/xian

# 范围:提交与新增文件;fuzz 的新增在范围基线之前
git log --name-only --pretty=format:'%h %s' 6695fcf6..HEAD
git log --diff-filter=A --pretty=format:'%h %s' --name-only 6695fcf6..HEAD -- src/core/fuzz

# 逐文件行数(HEAD → 工作区)
for f in src/core/formal/{gateRuleTextLaws,settingsSanitizeLaws}.spec.ts \
         src/core/property/{lifeTrialTrialResidual,markReplayResidual,pillBanBatchResidual,titleOwnershipOrderResidual}.spec.ts; do
  echo "$(git show HEAD:$f | wc -l) -> $(wc -l < $f)  $f"
done

# 连续两次(改动目录)
bun run test -- src/core/property src/core/formal

# 类型检查:并行任务的未跟踪 fuzz spec 会误报 TS6133,故用干净 worktree
git worktree add --detach /tmp/xian-tc5 HEAD
ln -s "$PWD/node_modules" /tmp/xian-tc5/node_modules
for f in src/core/formal/{gateRuleTextLaws,settingsSanitizeLaws}.spec.ts \
         src/core/property/{lifeTrialTrialResidual,markReplayResidual,pillBanBatchResidual,titleOwnershipOrderResidual}.spec.ts; do
  cp "$f" "/tmp/xian-tc5/$f"
done
cd /tmp/xian-tc5 && bun run type-check

# 格式 / lint / 元判据
bunx vp fmt --check src/core/formal/{gateRuleTextLaws,settingsSanitizeLaws}.spec.ts \
  src/core/property/{lifeTrialTrialResidual,markReplayResidual,pillBanBatchResidual,titleOwnershipOrderResidual}.spec.ts
bunx vp lint src/core/formal/{gateRuleTextLaws,settingsSanitizeLaws}.spec.ts \
  src/core/property/{lifeTrialTrialResidual,markReplayResidual,pillBanBatchResidual,titleOwnershipOrderResidual}.spec.ts
bun run test -- src/core/tautologyGuard.spec.ts
```

### 风险与边界

- 减的是构造与夹具的重复写法,不是判据:每条用例、每个 `expect`、每条错误信息、每个种子与阈值都在。
- 本批没有新增测试文件、没有新增依赖、没有改产品源码与 `package.json`;`specKit` /
  `propertyHarness` 未动。
- 共享 fixture 的边界:真正的跨文件重复(事件侧 28 行、settings 侧 18 行)若要收,正确位置是
  `src/test/specKit.ts` —— 不在本任务写范围;放进 `src/core` 会让产品树多一个测试专用模块,故不做。
- 未提交 git。范围只有 6 个 spec 与本文件。

## 第九批:fuzz spec 样板压缩 —— 22 个文件净减 167 行

2026-12-14 第九轮(`git HEAD` = bd6d4150)。对象是 `src/core/fuzz/` 下 45 份反例搜猎 spec:
13,666 行、351 个 `it`、1,536 个静态 `expect(` 调用点。它们由十几轮独立搜猎各自新增,
同一套「保存世界复位 / 导入信封 / 坏分片落盘 / 干净 pinia」的夹具被逐字抄了 20 多份;
本批只压这些样板,用例、断言、错误文案、阈值与种子一条未动。

### 范围证据

```text
git ls-tree -r --name-only HEAD src/core/fuzz | wc -l   → 45
45 份合计(HEAD)                                        → 13,666 行 / it 351 / expect( 1,536
本批修改                                                → 22 份(git status 的 M)
本批新增                                                → src/test/fuzzKit.ts(59 行)
未动                                                    → 产品源码、package.json、src/test/specKit.ts、
                                                          其余 23 份 fuzz spec
git diff --stat(本批 22 份)                             → 142 insertions / 368 deletions
并行任务同在工作区的产品改动(equipSet / tribulationDecision / artifacts /
endgame / inventory)与 3 份新增 fuzz spec 均未触碰
```

### 先量:重复形状与可减上界

45 份合计 13,666 行 = 代码 10,564 + 注释 2,272(16.6%)+ 空行 830。按「去注释 / 空行后的
4 行不重叠窗口」跨文件比,重复块几乎全部落在五类夹具上(其余是 `});` 与 `import` 行):

| 重复块 | 出现 | 逐字样本 | 可减 |
| --- | ---: | --- | ---: |
| 保存世界复位(unstub + installStorage + dropPendingWrites + clearAllSave + resetSaveReader) | 11 处 / 9 文件 | `badSave` / `bondSave` / `collectionCodex` / `legacyArchive` … | 55 |
| `seedSlice(id, slice)` | 4 文件 | `startupOrder` / `startupRepair` / `startupChain` / `apprenticeCrossSave` | 12 |
| 合法导入信封 `{game:"xuanshu",version:2,…}` | 3 文件整段 + 9 文件局部 | `collectionCodex` / `legacyArchive` / `marketLedger` | 9 |
| 导入 → 重建 store → 逐店 `sanitize()` | 3 文件 | 同上 | 28 |
| 文件内重复的 `beforeEach` / 句柄取值 | 20 段 / 71 处 `const player = usePlayerStore()` | `bounty` 4 段同形、`pillOverflow` 4 组 × 3 句柄 | 120~180 |
| **合计(粗估)** | | | **220~280** |

再减共享模块自身的成本(夹具函数 + import 翻转约 60 行),**预估净减 160~220 行**;
实测 spec −226 + `fuzzKit` +59 = **净减 167 行**,落在预估区间内。
注释 2,272 行不在可减范围(判据来路,见文末「明确不可删的边界」)。

### 新增共享夹具 `src/test/fuzzKit.ts`(59 行)

只收四件事:保存世界复位(`resetSaveWorld` / `resetSaveWorldAndPinia` / `bootFreshWorld`)、
`seedSlice`、`saveEnvelope`、`importSaveAndBoot`(只做「落盘 → 重建 → 水合」,**不替调用方断言** ——
导入错误原样返回,拒绝文案留在各文件)。坏形状生成器、断言、阈值与种子都不进夹具:
那些是各文件的题目,收进来等于让判据住进夹具。

### 逐文件

| 文件 | 前 → 后 | Δ | it / expect(前→后) | 写法 |
| --- | ---: | ---: | --- | --- |
| `alchemyBatchFuzz.spec.ts` | 336 → 329 | −7 | 11 / 47 不变 | 3 段同形 `beforeEach` 收成 `resetAlchemy()`;循环内两行复位合一 |
| `apprenticeCrossSaveFuzz.spec.ts` | 166 → 154 | −12 | 6 / 14 不变 | `bootFreshWorld()` + 共享 `seedSlice` |
| `apprenticeRosterFuzz.spec.ts` | 434 → 425 | −9 | 13 / 78 不变 | 17 行 `a` / `res` / `player` 句柄提到 `beforeEach` |
| `badSaveFuzz.spec.ts` | 231 → 224 | −7 | 3 / 22 不变 | `resetSaveWorldAndPinia()` |
| `bondSaveFuzz.spec.ts` | 169 → 162 | −7 | 5 / 16 不变 | `resetSaveWorldAndPinia()` |
| `bountyFuzz.spec.ts` | 466 → 444 | −22 | 11 / 84 不变 | 4 段同形 `beforeEach` 收成 `fresh()`;14 行句柄提升 |
| `celestialWorldFuzz.spec.ts` | 354 → 345 | −9 | 9 / 30 不变 | 2 段同形 `beforeEach` 提到模块级 |
| `collectionCodexFuzz.spec.ts` | 425 → 406 | −19 | 5 / 78 不变 | 2 段复位 + 导入夹具/信封收进共享;17 行 `beforeEach` 合段 |
| `dongfuVeinOfflineFuzz.spec.ts` | 198 → 192 | −6 | 7 / 15 不变 | `bootFreshWorld()` |
| `eventChoiceFuzz.spec.ts` | 496 → 483 | −13 | 14 / 62 不变 | 3 段同形 `beforeEach` 收成 `fresh()`;9 行句柄提升 |
| `inventorySanitizeFuzz.spec.ts` | 246 → 239 | −7 | 8 / 41 不变 | `resetSaveWorldAndPinia()` |
| `legacyArchiveFuzz.spec.ts` | 470 → 446 | −24 | 8 / 67 不变 | 2 段复位 + 导入夹具/信封收进共享(保留来路注释) |
| `linggenElementFuzz.spec.ts` | 281 → 273 | −8 | 7 / 38 不变 | `resetSaveWorldAndPinia()`;去掉夹具里重复的 `installStorage()` |
| `marketLedgerFuzz.spec.ts` | 419 → 403 | −16 | 11 / 58 不变 | 2 段复位 + 导入夹具/信封收进共享 |
| `pillOverflowFuzz.spec.ts` | 127 → 123 | −4 | 5 / 22 不变 | `beforeEach` 收成 `fresh()`;3 组句柄提升 |
| `qimenGateFuzz.spec.ts` | 303 → 295 | −8 | 10 / 33 不变 | 2 对同形 `beforeEach` / `afterEach` 提到模块级 |
| `reforgeSealFuzz.spec.ts` | 358 → 352 | −6 | 4 / 16 不变 | 2 段逐字相同的 `beforeEach` 收成 `resetForge()` |
| `reincarnationPreviewFuzz.spec.ts` | 270 → 267 | −3 | 10 / 30 不变 | 用例内 4 行复位收成 `resetSaveWorldAndPinia()` |
| `startupChainFuzz.spec.ts` | 681 → 668 | −13 | 19 / 72 不变 | 4 处复位收成 `resetSaveWorld()`;共享 `seedSlice` |
| `startupOrderFuzz.spec.ts` | 228 → 216 | −12 | 6 / 16 不变 | `bootFreshWorld()` + 共享 `seedSlice` |
| `startupRepairFuzz.spec.ts` | 297 → 291 | −6 | 8 / 24 不变 | `resetSaveWorld()` + 共享 `seedSlice` |
| `titleSaveOrderFuzz.spec.ts` | 155 → 147 | −8 | 5 / 15 不变 | `resetSaveWorldAndPinia()`;去掉夹具里重复的 `installStorage()` |
| **合计(22 份)** | **13,666 → 13,440** | **−226** | **351→351 / 1,536→1,536** | 另 23 份未改 |
| `src/test/fuzzKit.ts` | 0 → 59 | +59 | — | 共享夹具 |
| **净减** | | **−167** | | |

### 判据与断言的等价

- **用例数**:22 份逐个不变(上表),全目录 351 → 351。
- **静态 `expect(` 调用点**:22 份逐个不变,全目录 1,536 → 1,536。共享 helper 不替调用方断言:
  `importSaveAndBoot` 把导入错误原样返回,每份 spec 仍保留自己的 `expect(err, 文案).toBeNull()`。
- **执行断言**:45 份 HEAD spec 的测试组合改前 全部用例、改后连续两次 全部用例,执行次数不变。
- **种子 / 阈值 / 错误文案**:逐文件比对改前 / 改后的字符串字面量,除 `import` 路径与
  `xuanshu` 信封字样随夹具移动外没有其他字符串差异 —— 用例标题、断言文案、错误信息逐字未改。
  数字字面量只在副本合并处少计数(`reforgeSeal` 的 `1e12` / `1e9` 由两份逐字副本收成一份,
  `alchemyBatch` 的 `mockRand = 0` 由三份收成一份,信封里的 `version: 2` 随 `saveEnvelope` 走),
  值本身都在。
- **测试**:45 份 HEAD spec 连续两次 **45 个 spec 文件 passed**;目录级
  `bun run test -- src/core/fuzz` 两次均 **48 个 spec 文件 passed**(目录里并行新增
  3 份 spec,24 tests,不在本批行数表内)。
- **类型**:干净 worktree(`bd6d4150`)只覆盖本批 22 份与 `fuzzKit` 后 `bun run type-check`
  **exit 0**。
- **格式 / lint / 文档**:23 个文件 `vp fmt --check` 通过、`vp lint` 0 warnings / 0 errors;
  `rumdl check docs/verification/code-size.md` 通过。

### 放弃清单(量过,不改)

| 候选 | 估算 / 实测 | 不做原因 |
| --- | --- | --- |
| `import` 行收进 `fuzzKit` 转发(store / 测试原语 barrel) | 22 份 × 约 18 行 ≈ 300+ | 会把「符号来自产品哪个模块」藏进测试夹具;`specKit` 已写明只收「与具体被测对象无关的夹具」,不做 |
| 注释压缩(2,272 行,16.6%) | — | 「判据的来路」是本仓明确不可删的边界;本批未改一行注释语义 |
| `marketLedger` 第一组 3 个 store 句柄提到模块级 | 约 −6 | 该组每个用例在测试体内 `importAndSanitize` → `bootStores()` 会**替换 pinia**,模块级句柄会指向旧实例 |
| `mainQuestCounter` 的 `quests` 句柄提升 | 约 −3 | 120 轮随机循环内每轮 `setActivePinia`,提升后同样会拿到旧 pinia |
| `settingsBoolFuzz` 的 `fresh()` 合并 | 实测约 −3 | 6 组「pinia + store()」换 4 行 helper,收益不足以盖住多一层间接 |
| `legacyArchive` 的 `chronicleInput()` 工厂 | 算过 −3 | 两处 5 行字面量 + 一处 8 行调用,换 11~12 行 helper,净赚 ≤3 |
| `startupChain` 的 `captureHandlers()` 局部桩 | 0 | 只此一处使用,收进 kit 等于把一份判据专用桩塞进夹具 |
| `it.each` 改写 | 负收益 | 本仓排版下一行一例 + 长中文名会增行(第一~八批已实测) |

### 复现(第九批)

```bash
cd /workspace/xian

# 范围与逐文件行数(HEAD → 工作区)
git ls-tree -r --name-only HEAD src/core/fuzz | wc -l
for f in $(git status --porcelain | awk '$1=="M" && $2 ~ /src\/core\/fuzz/ {print $2}'); do
  echo "$(git show HEAD:$f | wc -l) -> $(wc -l < $f)  $f"
done
wc -l src/test/fuzzKit.ts

# 45 份 HEAD spec 连续两次(目录里的并行新增 3 份另算)
FILES=$(git ls-tree -r --name-only HEAD src/core/fuzz | tr '\n' ' ')
bun run test -- $FILES
bun run test -- $FILES
bun run test -- src/core/fuzz   # 含并行新增:48 个 spec 文件

# 类型检查:干净 worktree(避免并行任务的产品改动)
git worktree add --detach /tmp/xian-tc6 HEAD
ln -s "$PWD/node_modules" /tmp/xian-tc6/node_modules
# 把本批 22 份 spec 与 src/test/fuzzKit.ts 覆盖/复制进 /tmp/xian-tc6 后:
cd /tmp/xian-tc6 && bun run type-check

# 格式 / lint
bunx vp fmt --check <本批 22 份 + src/test/fuzzKit.ts>
bunx vp lint <同上>
```

### 风险与边界

- 共享复位比原来的块多两件事:`resetSaveReader()` 与 `clearAllSave()`(原块多数已有其中一部分)。
  对相关文件都是安全的空操作或等价前置:每个用例随后都重新 `seedSlice` / `importSaveText`,
  没有测试依赖「上一个用例留下的读档闸或存档」。两次全绿已验证。
- `bootFreshWorld()` 额外 `clearAllSave()`,只用于「每用例从盘上水合」的三份
  (`startupOrder` / `apprenticeCrossSave` / `dongfuVeinOffline`),它们的用例都在 beforeEach
  之后自己写分片。
- 句柄提升只做了「pinia 只在本文件 `beforeEach` 创建」的 4 份(`bounty` / `eventChoice` /
  `pillOverflow` / `apprenticeRoster`);测试体内会再 `resetPinia()` 的路径保留局部句柄。
- 本批没有新增 / 删除 spec 文件、没有改产品源码与 `package.json`、没有动 `src/test/specKit.ts`;
  `src/core/fuzz/` 其余 23 份与并行任务的 3 份新增 spec 未触碰。未提交 git。

## 第十批:坏档属性 / 信封 spec 样板压缩 —— 9 个 spec 净减 189 行

2026-12-14 第十轮(`git HEAD` = 265effd6)。对象是最近两批新增的坏档判据:6 份
`src/core/property/badSave*Residual.spec.ts`(F63–F74 属性化,commit 2a003bff)、
`src/core/fuzz/saveBoundaryB51B59.spec.ts`(B51–B58 定向回归,commit 265effd6)与两份
`saveEnvelope` 扩展(`saveEnvelopeNumericFuzz` 在 265effd6 扩 21 行、`saveEnvelopeShapeFuzz`
在 a7362ad1 新增、265effd6 扩 90 行)。9 份合计 **5,174 行 / `it` 46 / 静态 `expect(` 188**;
`saveEnvelopeFuzz.spec.ts`(1,165 行,第二十一批)不在范围,未动。

### 范围证据

```text
git log --diff-filter=A / --name-only 2a003bff 265effd6 a7362ad1
  → property 6 份新增于 2a003bff;boundary 新增于 265effd6;
    numeric 新增于 3abb9565、shape 新增于 a7362ad1,两者都在 265effd6 扩过
开始 / 收尾 git status --porcelain
  → 本批 9 份 spec + 2 份新增夹具;并行任务的 src/core/formal/badSaveBoundaryLaws.spec.ts
    与 docs/verification/invariants.md 未触碰
未动:产品源码、package.json、src/test/*、saveEnvelopeFuzz.spec.ts、property 下
      badSaveResidual.spec.ts(2ccf6798,旧)与其余 30+ 份旧 spec
git diff --numstat(本批 9 份)→ 411 insertions / 735 deletions
```

### 先量:重复形状与可减上界

9 份合计 5,174 行(代码 4,448 / 注释 490 / 空行 236)。按「去注释与空行后的 4 行不重叠
窗口」跨文件比只有 43 组逐字重复,且多是 `}` / `return null;` —— 真正可减的是**同形传动**
而不是逐字拷贝,逐项量如下:

| 重复块 | 出现 | 可减 |
| --- | ---: | ---: |
| `resetPinia()` + 建 store + 灌坏值 + `try { store.sanitize() } catch` | 12 处 / 6 份 property | 55~65 |
| 收缩器四行签名 `(input, stillFails) => T[]` | 16 处 / 6 份 property | 35~45 |
| `Number.isInteger(...) \|\| x < 0` 等固定文案判词 | 10 处 | 8~10 |
| 信封 → `importSaveText` → `bootStores` → inject → 17 站修形 | 3 份 fuzz 各 1 段 | 24~30 |
| `stationErrors` / `shown` / `pick` / `rnd` / `clone` / `scanNonFinite` | numeric + shape 逐字同形 | 45~50 |
| 正例与故障注入各抄一遍同一坏档 + `injectOldSanitize` 包裹 | boundary 6 组 / 10 处 | 70~90 |
| 跨分片交叉表的 `{ slice, path, value }` 三元组 | shape 18 组 | 35~45 |
| **合计(粗估,spec 侧)** | | **272~335** |

再减两份夹具自身 135 行,预估净减 137~200;实测 spec **5,174 → 4,850(−324)** +
夹具 135 = **净减 189 行(−3.7%)**,落在预估区间内。注释 490 行不在可减范围
(判据来路,见文末「明确不可删的边界」)。

### 新增共享夹具(135 行,0 个 `expect`)

| 文件 | 行数 | 收什么(不收什么) |
| --- | ---: | --- |
| `src/core/property/badSaveKit.ts` | 50 | `Shrink<T>` 收缩器签名;`sanitize(use, prefix, setup)` 一次做完「复位 → 建 store → 灌坏值 → 修形」,抛错返回 `<prefix> —— <message>`;`thrown(prefix, body)` 收消费侧 try/catch;`nonNegInt` / `finite` 两句固定判词。**不收**断言、种子、`runs`、坏值池、收缩候选 —— 失败原因正文留在调用方 |
| `src/core/fuzz/saveEnvelopeKit.ts` | 85 | 真导入链 `importSanitizeAndBoot(data, install)`(导入错误原样返回)、`stationErrors`、坏值安全展示 `shown`、种子化 `pick` / `rnd`、JSON 口径 `clone`、递归 `scanNonFinite`。坏值池、生成器、种子、阈值不进夹具 |

两份夹具都与 `src/test/fuzzKit.ts` 同一纪律:**不替调用方断言**。导入是否通过、
哪一站失败、失败文案都是各文件的判据,夹具只把结果原样交回。

### 逐文件

| 文件 | 前 → 后 | Δ | it / expect(前→后) | 写法 |
| --- | ---: | ---: | --- | --- |
| `property/badSaveResourcesResidual.spec.ts` | 246 → 240 | −6 | 1 / 3 不变 | 修形段收进 `sanitize()` |
| `property/badSaveHeritageLoadoutResidual.spec.ts` | 336 → 326 | −10 | 2 / 5 不变 | 2 处修形 + `applyLoadout` 收 `thrown`;2 个 `shrink` 换签名 |
| `property/badSaveMarketVeinResidual.spec.ts` | 422 → 407 | −15 | 2 / 5 不变 | 2 处修形 + `buy` 收 helper;2 个 `shrink` 换签名 |
| `property/badSaveMarksResidual.spec.ts` | 350 → 323 | −27 | 2 / 5 不变 | 2 处修形;`markRules` / `cultivatorProfile` 收 `thrown`;7 条整数 / 有限判词收 `nonNegInt` / `finite`;2 个 `shrink` 换签名 |
| `property/badSaveProgressResidual.spec.ts` | 333 → 296 | −37 | 3 / 7 不变 | 3 处修形 + `studyTick` 收 helper;`expectedCount/Major/Sub` 合成 `clampInt` 工厂;3 个 `shrink` 换签名 |
| `property/badSaveWorldResidual.spec.ts` | 387 → 366 | −21 | 2 / 6 不变 | 2 处修形;`worldFoeSnap` / `chooseRouteNode` 收 `thrown`;敌形 `mult/rate/mods` 判词收 `finite`;2 个 `shrink` 换签名 |
| `fuzz/saveBoundaryB51B59.spec.ts` | 506 → 433 | −73 | 14 / 65 不变 | 6 组坏档提到常量(`B51_BAD` … `B58_GOOD`);`injectOld(use, name, restore)` 工厂替代 10 处「取 store + 装回旧字段」包裹 |
| `fuzz/saveEnvelopeNumericFuzz.spec.ts` | 515 → 471 | −44 | 7 / 30 不变 | 链路 / 读数收夹具;两份逐字相同的旧修形合成一份;属性用例的 4 段探针收 `audit()`;删掉与夹具重复的 `beforeEach` |
| `fuzz/saveEnvelopeShapeFuzz.spec.ts` | 2,079 → 1,988 | −91 | 13 / 62 不变 | 链路 / 读数收夹具;`crossMutations` 的三元组收 `m(slice, path, value)`;`runCase` 的 9 段 try/catch 收 `probe()`;F73 两段取错误信息收 `caughtMessage()`;B59 极端档提成一份 |
| **合计(9 份)** | **5,174 → 4,850** | **−324** | **46→46 / 188→188** | `git diff`:411 insertions / 735 deletions |
| `property/badSaveKit.ts` | 0 → 50 | +50 | — | 共享夹具 |
| `fuzz/saveEnvelopeKit.ts` | 0 → 85 | +85 | — | 共享夹具 |
| **净减** | | **−189** | | |

### 判据与断言的等价

- **用例数**:9 份逐个不变(46 → 46),全目录 `bun run test -- src/core/property src/core/fuzz`
  仍是 128 个 spec 文件 / 644 个运行时用例。
- **静态 `expect(` 调用点**:9 份逐个不变(188 → 188);两份夹具里 0 个 `expect(` ——
  断言一次也没有搬进夹具。
- **执行断言**:`nonNegInt(a) ?? nonNegInt(b)` 的短路顺序与原两段 `if` 相同(先 a 后 b);
  `audit` / `probe` 只重排了原有探针的调用位置,没有新增或跳过断言;
  `injectOld` 仍先跑现修形、再还原旧字段,`console.log("[旧实现注入] …")` 逐字保留。
- **种子 / 阈值 / 错误文案**:property 的 `0x64f64` … `0x74f74` 与 `runs` 48 / 40、
  fuzz 的 `20251215` … `20251218`(300 组)与 `20261201` … `20261204`(500 组)、
  `runs` 40 / 48 全部未改;失败原因的前缀逐字搬进 helper 实参(例:
  `"resources.sanitize 对坏资源抛错"`、`"player.sanitize 对坏传承用量抛错（第一站整站跳过）"`)。
- **测试**:`bun run test -- src/core/property src/core/fuzz` 连续两次均 **128 个 spec
  文件 / 644 项检查 passed**,exit 0(两次仅耗时与文件完成顺序不同)。
- **类型**:`bun run type-check` **exit 0**(当前工作区,含并行任务新增的 formal spec)。
- **格式 / lint**:11 个文件 `vp fmt --check` 通过、`vp lint` 0 warnings / 0 errors。
- **元判据**:`deadExportAudit` / `reportTestDecl` / `dataIntegrity` 全绿;`tautologyGuard`
  当前红 4 条,全部来自并行任务的 `src/core/formal/badSaveBoundaryLaws.spec.ts` 未登记
  `>= 0` 主语,与本批 9 份 spec / 2 份夹具无关。

### 放弃清单(量过,不改)

| 候选 | 估算 / 实测 | 不做原因 |
| --- | --- | --- |
| 6 份 property spec 的头注释(255 行) | 压到每条 1 段估 −120~−150 | 「判据的来路」是文末列明的不可删边界;第八批同样未动注释 |
| `saveEnvelopeShapeFuzz` 的 `PATHS` 表(363 行) | 改成空白分隔 + `split` 估 −320 | 每条路径是独立输入,逐行是审计面;这是排版减量不是样板(第八批已把「去单行 if 花括号」判为排版) |
| `saveEnvelopeShapeFuzz` 的 `makeBase`(296 行) | 少量 | 由真实 API 攒出的富状态夹具,逐字段就是输入空间,不再压缩 |
| numeric 的 `marketInvariantIssues` 与 shape 的 `coreInvariantIssues` 合表 | 估 −10~−15 | 口径不同(专项 vs 全量),合并要加开关与分组参数;净 ≤0 |
| `finiteNonNeg` 判词 | 实测夹具 +6、调用点省 2 | 净 +4,已回退,世界 spec 改回内联三行 |
| `it.each` 改写 | 负收益 | 本仓排版(一行一例 + 长中文名)会增行,前几批已实测 |
| `import` 行 barrel 转发 | 每份约 18 行 | 会把「符号来自产品哪个模块」藏进测试夹具(第九批先例) |
| `src/core/formal/` 与 `docs/verification/*` | 0 文件 | 不在本任务范围(并行任务在改) |

### 复现(第十批)

```bash
cd /workspace/xian

# 逐文件行数(HEAD → 工作区)
for f in src/core/property/badSave{HeritageLoadout,MarketVein,Marks,Progress,Resources,World}Residual.spec.ts \
         src/core/fuzz/saveBoundaryB51B59.spec.ts \
         src/core/fuzz/saveEnvelope{Numeric,Shape}Fuzz.spec.ts; do
  echo "$(git show HEAD:$f | wc -l) -> $(wc -l < $f)  $f"
done

# it 数 / 静态 expect 数(9 份合计;前 → 后应相等)
grep -o '\bit(' src/core/property/badSave*Residual.spec.ts \
  src/core/fuzz/saveBoundaryB51B59.spec.ts src/core/fuzz/saveEnvelope{Numeric,Shape}Fuzz.spec.ts | wc -l
grep -o 'expect(' src/core/property/badSave*Residual.spec.ts \
  src/core/fuzz/saveBoundaryB51B59.spec.ts src/core/fuzz/saveEnvelope{Numeric,Shape}Fuzz.spec.ts | wc -l

# 连续两次(改动目录)
bun run test -- src/core/property src/core/fuzz
bun run test -- src/core/property src/core/fuzz

# 类型 / 格式 / lint / 文档
bun run type-check
bunx vp fmt --check src/core/property/badSave*.spec.ts src/core/property/badSaveKit.ts \
  src/core/fuzz/saveEnvelope{Numeric,Shape}Fuzz.spec.ts \
  src/core/fuzz/saveBoundaryB51B59.spec.ts src/core/fuzz/saveEnvelopeKit.ts
bunx vp lint <同上>
rumdl check docs/verification/code-size.md
```

### 风险与边界

- `sanitize()` 把 `resetPinia()` 移进夹具后,每个 `check` 仍是「先复位、再建 store、灌值、
  修形」的同一顺序;`badSaveResourcesResidual` 的 player 改在 `setup` 里建(晚于 resources
  store),但 `resources.sanitize()` 在 `setup` 之后才调用,读到的仍是已灌好的 player —— 等价。
- numeric 删掉的 `beforeEach` 只做 `vi.unstubAllGlobals()` + `resetSaveWorld()`;所有用例都先走
  `importSanitizeAndBoot`,它的第一步 `resetSaveWorld()` 已含这两件事,无用例依赖上一例残留。
- boundary 的正例与故障注入共用同一份坏档:B51 故障注入比原来多 2 个 flag、B53 多一个
  `endgame.worldClears`;断言未改,`injectOld` 仍只还原被断言字段 —— 与文件头「同一份输入」
  的说法反而更字面成立。
- B58 故障注入复用 `B58_BAD.player.linggen`(只赋值给 store,之后不再修改),与原来新建
  同值字面量等价。
- 本批没有新增 / 删除 spec 文件、没有改产品源码与 `package.json`、没有动 `src/test/*`;
  未提交 git。

## 第十一批:产品数据与核心表的第三轮 —— 9 个文件净减 258 行

2026-12-14 第十一轮(`git HEAD` = 89b6452e)。对象回到产品侧:`src/data` 66 个非 spec
模块(25,032 行)与 `src/core` 185 个非 spec 文件(38,541 行)。第六批(8 文件 −541)、
第七批(5 文件 −1,399)之后,能减的不再是「整表没工厂」;这一轮先复核两批的放弃项,
再用三种抓法找新候选,最后只留下**实测真赚**的 9 个文件。

### 先量:三种抓法与本轮为什么只剩这些

| 抓法 | 规模 | 结果 |
| --- | ---: | --- |
| 跨文件逐字重复块(去注释/空行,最大公共块 ≥6 行) | 251 个非 spec 文件 | 真产品重复只剩 6 组:九槽清单 ×4(44 行)· `events`/`chains` 的 `o`/`c`/效果构造器(30 行)· `motivationType`/`worldGen` 的规则向量(14 行)· `endgameService`/`trialForecast` 的试炼种子哈希(7 行)· `mortalWorldGen`/`mortalWorldShape` 的形状字段(7 行)· `forge`/`reforge` 的差额行(9 行);其余 65 组是 import / 夹具 / 同构语句 |
| 同形对象字面量 → 本地工厂(AST 抽数组/记录,按 100 列版心模拟) | 54 个文件有同形表 | 模拟净减 >5 的 18 个;按真实类型签名逐个实测后,只有 6 个真赚(`qualities` / `bondEvents` / `weather` / `regionEvent` / `bountyService` / `fortuneEcho`),其余被「每个实参一行」吃回去,见放弃清单 |
| 同值正则 / 同值常量 / 重复映射 | 全量 | 与第六批一致:同值正则 2 对、逐字相同 `const` 2 组,抽公共后要新增 import/导出面,净收益 0 |

版心约束是**决定性**的(与第六/七批同一条):oxfmt 的 100 列(中文按 2 列)下,函数调用
一旦超宽就是「每个实参各占一行」。于是「对象 9 行 → 调用 9 行」的候选一分不省;只有
**整条调用能压成 1~2 行**或**只差几个字段名**的表才净赚。本轮 6 个工厂文件全部按这条
逐条实测过行数,不是估的。另外 3 个文件是**清单派生**,不是工厂:
`goal` / `equipBest` / `inflationAudit` 各自手写了一份九槽数组,现改为从
`data/equipment` 的 `EQUIP_SLOT_NAMES` 派生(法宝除外),顺序由该表插入序保证。

### 逐文件

| 文件 | 前 → 后 | Δ | 改写条目 | 写法 |
| --- | ---: | ---: | ---: | --- |
| `data/qualities.ts` | 174 → 99 | −75 | 9 档品质 | 元组行 `QRow` + 本地装配 `q(r)`;`rank` 仍逐行显式,不从下标派生(QL-1 仍是有效判据) |
| `data/bondEvents.ts` | 587 → 543 | −44 | 21 处选项后果 | 本地 `oc(fate, trust, accord, text, leaves?)`;有 `leaves` 的那一条显式传第 5 参 |
| `core/weather.ts` | 379 → 339 | −40 | 18 条天时(两张池) | 本地 `w(id, name, desc, mods, tribulationMult)` |
| `core/fortuneEcho.ts` | 144 → 110 | −34 | 19 条回声 | 本地 `echo(form, line)` |
| `core/regionEvent.ts` | 149 → 127 | −22 | 4 套区域事件 | 本地 `ev(id, name, desc, 三倍率, worlds)` |
| `core/bountyService.ts` | 107 → 91 | −16 | 4 张悬赏单 | 本地 `slot(...)`;`claimed` 恒为 false,收进工厂 |
| `core/goal.ts` | 334 → 321 | −13 | 九槽清单 | 从 `EQUIP_SLOT_NAMES` 派生 |
| `core/equipBest.ts` | 223 → 216 | −7 | 九槽清单 | 同上 |
| `core/inflationAudit.ts` | 537 → 530 | −7 | 九槽清单 | 同上 |
| **合计** | **2,634 → 2,376** | **−258** | — | `git diff`:316 insertions / 574 deletions |

### 等价证据

1. **运行时值逐字段对照(零差异)**:在 `HEAD` 的干净 worktree 与工作区各 import 全部
   66 个非 spec data 模块 + 改动的 4 个 core 模块(`weather` / `bountyService` /
   `regionEvent` / `fortuneEcho`),深序列化后 `diff` 完全一致(1,192,393 字节)。
   序列化保留**键序、`undefined` 键、数组长度、嵌套对象、`Map` 键值、`Set`、`NaN` /
   `-0` / `±Infinity`**,函数记作 `<fn>`。被工厂吃掉的私表另做行为探针:
   `weatherDef` 全部 18 个 id + 坏 id;`generateBounty` 22 个境界 × 5 个时间点、
   `equipBountyReward` 11 档 × 9 品质、`bountyRemainingSec`;`regionEventDef` 4 个事件
   × 22 个境界;`qualityDef` / `qualityBaseWeight` 9 档 + 坏 id;`echoFor` /
   `echoEligible` 对 178 个事件的 id;`resolveChoice` 对 7 个共同事件 × 各自的选项 ×
   4 条道侣素行。以上全部逐字节相等。
2. **导出面一条未增删**:用 TypeScript API 逐个取 9 个文件的顶层导出名(合计 81 个),
   与 `HEAD` 完全一致,导出类型未变;两个工厂
   (`oc` / `w` / `ev` / `slot` / `echo` / `q`)都是文件本地常量。原计划把九槽清单收进
   一个共享常量并导出,实测会让 `engineWorld.DROP_SLOTS` 的导出类型从字面量元组拓宽成
   `readonly EquipSlot[]` —— 与「导出类型相等」冲突,故第四份(唯一被导出的那一份)原样
   保留,只改了三份私有清单。
3. **槽位顺序的机械证明**:用脚本把 `HEAD` 里四处九槽字面量(`SLOT_COURIER` /
   `GEAR_SLOTS` / `WEAR_SLOTS` / `DROP_SLOTS`)与
   `Object.keys(EQUIP_SLOT_NAMES).filter((s) => s !== "artifact")` 逐元素比较,
   四份都与派生结果完全相同:武器、头冠、衣袍、护腕、腰带、鞋履、项链、戒指、灵符。
   四处用法只有 `find` / `filter` / `for-of` / `indexOf`,没有按下标取值的路径。
4. **类型**:在 `HEAD` 干净 worktree 里只覆盖这 9 个文件后 `bun run type-check`
   **exit 0**;取证时主工作区(含并行任务的未提交改动)同样 **exit 0**。隔离 worktree
   是控制变量:证明本批 9 个文件单独也不引入类型错误。
5. **相关判据**:按 import 图反查(只算直接 import 这 9 个模块的 spec),**113 个 spec
   文件 / 1,118 项检查全绿**;另跑 21 个源码文本 / 元判据(deadExportAudit、exportReach、
   layeringAudit、uiLayering、dataHeaderAudit、dataTextAudit、contentReachabilityAudit、
   rewardReachability、moduleCoverage、sourceScanTruth、assertionLiveness、scriptCounts、
   qualityBaseSingleSource、buildBaseSingleSource、usageDocCounts、dataIntegrity、
   docNumeralForms、docRefExistence、docCoverageMap、designDocCounts、singleSourceAudit)
   **474 条全绿**。
6. **格式 / lint**:9 个文件 `vp fmt --check` 通过、`vp lint` 0 warnings / 0 errors。

### `invariants.md` 行号校正(只改数字,Lead 已授权)

第六/七批都因「文档按行号引用会失效」放弃 `qualities.ts`。本批经 Lead 授权,只更新
`docs/verification/invariants.md` 里指向 `qualities.ts` 的行号,不动正文;逐处核过新行号
确实落在被引用的那句话上:

| 判据 | 原引用 | 改为 | 该行现在是什么 |
| --- | --- | --- | --- |
| QL-1 | `qualities.ts:1-30,39-140` | `1-30,39-65` | 头注(词条上限规则)+ 元组表/装配函数/导出 |
| QL-2 | `qualities.ts:143-174` | `68-99` | `qualityDef` + `qualityBaseWeight` 及其论证注释 |
| QL-3 | `qualities.ts:23-30,39-140` | `23-35,39-63` | 窗口段头注补到段末(原 `23-30` 未盖住最后三行)+ 品质行 |
| QL-4 | `qualities.ts:39-140` | `39-63` | 九行 `[fromTier, toTier]` |
| QL-5 | `qualities.ts:143-174` | `68-99` | 非法 id 兜底 + 权重函数 |
| QS-1 | `data/qualities.ts:143-174` | `data/qualities.ts:68-99` | 同 QL-2 |

原引用在 `HEAD` 上是准的(`143-174` 恰好从 `qualityDef` 到 `qualityBaseWeight` 结尾),
不是「机械偏移」;新行号是按引用**目标内容**重新取的。`formal/qualityLadderLaws.spec.ts`
头注释里的 `qualities.ts:1-30` 仍指向未动的头注,不需要改。

### 放弃清单(量过,不改)

第六/七批的放弃项逐条复核:长 prose / 源码文本判据 / 已工厂化三档结论不变;`qualities`
这一条由本轮结清;core 九槽清单结清三份、第四份因导出类型保留。下表是本轮新量或重量的候选。

| 候选 | 实测 / 估算 | 不做原因 |
| --- | ---: | --- |
| `data/endgame.ts` `TRIALS` / `CELESTIAL_WORLDS` / `DAO_PATHS` | 模拟 −448 / −136 / −12,实测为增行 | 14+ 字段、`rules`/`foes`/`routes` 嵌套且自带位置相关注释;模拟把多行值当成单行,真实调用逐实参一行 —— 第七批已实测过同一形状 |
| `data/realms.ts` `REALMS` | ≤0 | 7 字段含长 `lore`,调用 8~9 行 vs 对象 9 行,扣工厂不赚(第七批同结论) |
| `data/secretRealms.ts` | 323 → 334(+11) | 长 `desc` 撑爆版心 |
| `data/heritage.ts` | 115 → 124(+9) | `desc`/`effectDesc` 逐条过长 |
| `data/pacts.ts` | 191 → 193(+2) | 10 条 `sourceMult` 组 + 3 条 `special` 组,两套字段顺序;嵌套 `rules` 仍逐实参一行 |
| `core/samsaraAudit.ts`(36 行证据表) | 537 → 519(−18) | 词条证据表变成位置实参,读证据要来回查工厂签名;diff 约 620 行,换 −18 不划算,已回退 |
| `core/fingerprints.ts`(16 行风险图谱) | 265 → 255(−10) | 同上:16 行的事故/对策表可读性掉得比省下的行多,已回退 |
| `core/apexDeeds.ts` | 145 → 151(+6) | 5 个实参里三个是模板串/条件式,调用逐实参一行 |
| `core/reforge.ts` 的 `out()` 返回构造器 | 477 → 479(+2) | 9 处 `AutoReforgeOutcome` 返回值,`affixIds` 的 map 让调用超宽 |
| `data/events` + `data/chains` 共享 `o`/`c`/效果构造器 | 去掉 30 行、新增约 30 行 + 2 条 import | 净 0;且两张表的 `ev` 语义不同(奇缘固定 tag / 位置门槛),合进去要加分支 |
| `core/endgameService` / `trialForecast` 的试炼种子哈希 | 7 行重复,净 −4 | 抽公共模块 + 2 条 import 后只剩 4 行,低于本批门槛 |
| `core/forge` / `reforge` 的差额行 | 9 行同形,净 ≤0 | 文案、条件与持有来源不同,抽 helper 后不赚 |
| `core/motivationType` / `worldGen` 的规则向量 | 14 行同形 | **两端维度不同**(motivation 用 `playerStartHpPct`,worldGen 用 `critDamage/2`),不能共享;顺带发现前者头注释称「与 worldGen 的 ruleVector 同构」与实现不符 —— 属注释准确性问题,不在减量范围,建议另轮处理 |
| `data/earlyGame` / `qimen` / `buildings` / `equipSets` / `daolu` | — | spec 按源码文本解析(`EARLY_EVENT_DECAY`、`desc:`、DATA 文本、buildingCardSource、uiLayering),改写法会让判据空转 |
| `data/constants.ts` | 736 行 | 常数 + 论证注释,没有重复表;删注释不在可删边界 |

### 风险与边界

- 工厂全部是**文件本地**的,没有新增模块、没有改导出面;`qualities` 的 `rank` 保持显式,
  QL-1 不会变成「按位置定义、再按位置断言」的同义反复。
- 九槽清单改为从 `EQUIP_SLOT_NAMES` **派生**,顺序依赖该表 `Object.keys` 的插入序。
  这不是新增的隐式契约:那张表本来就按「武器→护具→饰物」的语义序列出全部槽位,而
  「装备槽 = 除法宝外的全部槽位」也正是 `equipGen` 的既有口径;新增槽位会同时进入
  `GEAR_SLOTS`,不会再出现「改一处另三处不跟」。
- `fortuneEcho` 的私表 `FORTUNE_ECHO_TEXTS` 不在导出面对照里,已用 `echoFor` 对全部
  178 个事件 id 逐一探针对齐;`bountyService` 的悬赏单是函数返回值,按 22 个境界 ×
  5 个时间点逐一对照。
- 本批范围只有 9 个产品文件、本文件与 `invariants.md` 的行号;`package.json`、
  `vite.config.ts`、测试文件均未改。工作区里并行任务对 `src/core/forge.ts`、若干
  `.vue` 与 `src/ui/` 下 spec 的改动未触碰(它们在本批交付时仍是未提交状态,不属本批)。
  **未提交 git**。

### 复现(第十一批)

```bash
cd /workspace/xian
git diff --stat -- src/data/qualities.ts src/data/bondEvents.ts src/core/fortuneEcho.ts \
  src/core/equipBest.ts src/core/goal.ts src/core/inflationAudit.ts \
  src/core/weather.ts src/core/bountyService.ts src/core/regionEvent.ts
for f in src/data/qualities.ts src/data/bondEvents.ts src/core/fortuneEcho.ts \
         src/core/equipBest.ts src/core/goal.ts src/core/inflationAudit.ts \
         src/core/weather.ts src/core/bountyService.ts src/core/regionEvent.ts; do
  echo "$(git show HEAD:$f | wc -l) -> $(wc -l < $f)  $f"
done

# 深序列化:HEAD 干净 worktree 与工作区各跑一次(66 data + 4 core + 行为探针)
git worktree add --detach /tmp/xian-base3 HEAD
ln -s "$PWD/node_modules" /tmp/xian-base3/node_modules
# 临时快照脚本(交付前已删除,内容见本节第 1 条):保留键序/undefined/Map/Set/NaN/-0/±Infinity
cd /tmp/xian-base3 && bun --tsconfig-override=tsconfig.app.json /tmp/data-snapshot.ts . > /tmp/base.json
cd /workspace/xian && bun --tsconfig-override=tsconfig.app.json /tmp/data-snapshot.ts . > /tmp/now.json
diff -q /tmp/base.json /tmp/now.json

# 相关 spec(文件清单由 import 图反查生成,不手抄)
bun run test -- <113 个直接 import 本批 9 个模块的 spec 文件>
bun run test -- src/core/deadExportAudit.spec.ts src/core/exportReach.spec.ts \
  src/core/layeringAudit.spec.ts src/core/uiLayering.spec.ts src/core/dataHeaderAudit.spec.ts \
  src/core/dataTextAudit.spec.ts src/core/contentReachabilityAudit.spec.ts \
  src/core/rewardReachability.spec.ts src/core/moduleCoverage.spec.ts \
  src/core/sourceScanTruth.spec.ts src/core/assertionLiveness.spec.ts \
  src/core/scriptCounts.spec.ts src/core/qualityBaseSingleSource.spec.ts \
  src/core/buildBaseSingleSource.spec.ts src/core/usageDocCounts.spec.ts \
  src/core/dataIntegrity.spec.ts src/core/docNumeralForms.spec.ts \
  src/core/docRefExistence.spec.ts src/core/docCoverageMap.spec.ts \
  src/core/designDocCounts.spec.ts src/core/singleSourceAudit.spec.ts

# 类型检查(隔离 worktree,避免并行任务的未跟踪 spec 混进来)
cd /tmp/xian-base3
# 把本批 9 个文件覆盖进去后:
bun run type-check

# 格式 / lint / 文档
bunx vp fmt --check <本批 9 个文件>
bunx vp lint <本批 9 个文件>
rumdl check docs/verification/code-size.md docs/verification/invariants.md
```

## 第十二批:离线时间线产品代码减量 —— 4 个文件净减 91 行

2026-12-15 第十二轮(`git HEAD` = 2fa4a65f)。最近三次提交(cf448c45 / 2214edfb / 2fa4a65f)
在离线时间线上新增了灵气充盈跨线、寿元截断、兴衰跨档、复聚 deadline、任期运气五条切分。
本批先量这五条**能不能共享**,再减去真正重复的上层积木。**只改产品代码**,未改任何既有
测试、`package.json` 或 `vite.config.ts`,未改行为,**不提交 git**。

### 先量:五条时间线的切分不是同一段代码

| 时间线 | 位置(函数) | 切点从哪来 | 窗口 | 每段的值 |
| --- | --- | --- | --- | --- |
| 灵气充盈 | `offline.ts` 的 `richFromSec` / `lowSecInWindow` | 连续量:水位跨过 50% 容量的时刻 | 秒域,三处窗口 | 低 / 高两档修速 |
| 镇守道韵 | `suppress.ts` 的 `SuppressCultTimeline` / `addDaoGain` | 复聚 deadline × 充盈跨线 | 墙钟 capSec | 修速 × 在镇区数 |
| 兴衰跨档 | `worldMemory.ts` 的 `prosperitySpans` | 档位表 `at.hours`(本作 6h / 24h) | 墙钟,按地界 | 产出倍率 |
| 任期运气 | `suppress.ts` 的 `suppressionTenureSpans` | 守土整日边界(迭代游标) | 墙钟,按地界 | 装备运气 |
| 复聚截断 | `suppress.ts` 的 `endOf` | 每处地界的 `regionReviveAt` | 墙钟,按地界 | 可结算终点 |

五处的公共骨架只有「游标 + 下一个边界 + 逐段累加」四行,而**边界的定义域各不相同**:
充盈线是连续量(要按各自窗口折成秒数)、兴衰门槛来自数据表、任期边界必须从游标迭代
(坏档浮点守卫)、复聚 deadline 是每地界一个。抽成一个通用
`splitWindow(start, end, marks, visit)` 后,调用侧仍要各自算窗口值 —— 按 100 列版心
逐段模拟净减 **≤5 行**,还要把一件通用件暴露进 `core`,不划算,本批不做(见放弃清单)。
**真正重复的是它们上层的四块积木**:

| 重复块 | 出现 | 去重后 |
| --- | --- | --- |
| 「彻底镇压」回执(普通战 / 首领战) | 2 × 12 行 | 1 个本地 helper + 2 次调用 |
| 宿敌账:批败入账 + 雪耻 | 普通战 / 首领战各 2 段,共 38 行 | `recordEnemyLosses` / `avengeEnemy` 两个 helper |
| 战斗快照组合 `resolveCombat(buildPlayerSnap(), makeEnemySnap(…), rng, explorationRules())` | 2 处 | 本地 `fightFoe(foe)` |
| 掉落乘区前缀(灵石 / 残页 / 装备 / 掉落运气) | 4 条算式各 6~10 行 | 4 个前缀变量 + 2 个运气中间值 |
| 装备折算的两本账(`recycledDust` / `recycledEquipment`) | 5 处成对累加 | 1 个 `recycled` 对象 |
| 镇压时间线对象、`useXStore()` 重复取、单语句 `if` | 多处 | 逐处一行化 |

### 逐文件(实测)

| 文件 | 前 → 后 | Δ | 主要改写 |
| --- | ---: | ---: | --- |
| `core/offline.ts` | 1,083 → 1,008 | −75 | 回执 / 宿敌 / 战斗快照 / 掉落乘区 / 装备折算账 / 单语句 `if` |
| `core/suppress.ts` | 610 → 603 | −7 | 窗口终点一行化、小时除法收 `MS_PER_HOUR`、灵石乘区提出 |
| `core/worldMemory.ts` | 391 → 384 | −7 | `aftermathText` 的 switch → 三行表;`prosperitySpans` 形参收成 `Omit<RegionStateInput, "now">` |
| `stores/apexCultivation.ts` | 91 → 89 | −2 | 两个有限性守卫合并;`expReq` 中间变量内联 |
| **合计** | **2,175 → 2,084** | **−91** | `git diff --numstat`:116 插入 / 207 删除 |

### 等价证据

1. **深序列化双路差分(字节级)**:临时探针(交付前已删除)在改写前后各跑一遍
   **同一组 301 个场景**,把 `settleOffline` 的
   `OfflineSummary`、结算后的全部 pinia 状态、以及纯函数的网格输出一起深序列化
   (保留键序、`undefined`、`NaN`、`±Infinity`、`-0`、`Map` / `Set`;装备 uid 由全局
   计数器生成,属非行为读数,屏蔽)。两份 JSON 均 **13,239,773 字节**,
   `sha256 = 682a8128c175e24b02a6d5197411d00efecba04bc14ea25ac595f9b9a82603ef` 完全相同
   ——「正常档逐位不变」是字节级读数,不是抽样比数。场景覆盖:

   ```text
   idle 矩阵 9 境界 × 6 时长 · 寿尽 / 洞府封顶 · 四模式 × 6 时长(含 pendingEvent /
   区域事件 / 法宝 / 灵兽 / 连胜 / 打不过)· 镇压:跨 6h/24h / 复聚 deadline / 多区 /
   寿尽 · 坏档 NaN/Inf · tenure 660 组 / luck 35 组 / prosperitySpans 140 组 /
   兴衰 280 组 / carry 1,620 组 · 宿敌账 100+ 组 · 镇压结算 180 组 · apex 路由 ·
   sanitize 10 组
   ```

   探针跑在最终改写的**前一步**;此后只把掉落运气表达式拆成两个中间变量(原表达式
   `1 + modOf(...) + personalityEffects(...).dropLuck` 的两个操作数各取一次),拆出的
   两个数与最终的 `1 + luckMod + petDropLuck` 同序同值,未再改动其余代码。

2. **浮点结合序**:掉落乘区只提**从前往后的精确前缀**(如
   `stoneBase = 10 * wins * mode * reg`,再用 `stoneBase * (1 + …) * double * bias`),
   不是任意重排 —— JS 的 `*` 左结合且浮点乘法不满足结合律,换个括号就可能差 1 ulp。
   逐条实现见 `offline.ts` 的「乘法仍按原来那串因子从左往右取」注释。

3. **源码文本判据反向核对**:`offlineParity` / `battleFactor` / `mortalBias` /
   `nemesisCap` / `formal/sanitizeTotalLaws` 等按源码正则取契约,**三处本来更省的改写
   被它们挡回**(首领奖励倍率提取、17 站表驱动、`recordLoss` 单点化),逐条见放弃清单。

4. **测试**:`vp test run`(精确命令见「复现(第十二批)」)——
   - 离线 / 镇压 / 宿敌 / 区域 / apex / 同源元判据:**32 文件 / 794 项全绿**
   - `src/core/formal` + `src/core/property`:**125 文件 / 465 项全绿**(含
     `offlineTimelineLaws` 的 OT-1~OT-11)
   - `src/core/fuzz`:**78 文件 / 692 项全绿**(含 productionChunking / offlineDeep /
     buildingOffline / dongfuVeinOffline)
   - 其余 7 个间接引用(`absenceLedger` / `dataTextAudit` / `earlyGameService` /
     `highTierSmoke` / `nemesisVisibleBeforeFight` / `unlockChainSelfHeal` /
     `player.rebirth`):**7 文件 / 144 项全绿**

5. **类型 / 格式 / lint**:`vue-tsc -b` exit 0;4 个文件 `vp fmt --check` 通过、
   `vp lint` 0 warnings / 0 errors;`deadExportAudit` / `exportReach` /
   `singleSourceAudit` / `layeringAudit` 全绿(导出面未增删;`aftermathText` 第二参仍是
   同一字面量联合,`prosperitySpans` 形参是结构等价的 `Omit`)。

### 放弃清单(量过,不改)

| 候选 | 估算 | 实测 / 放弃原因 |
| --- | ---: | --- |
| `worldMemory.recordLoss` 委托 `recordLossBatch` + 删 `makeNemesis` | −24 | `nemesisCap.spec` 按源码数 `NEMESIS_MAX` 出现 ≥3 次(声明 + 两处读取);单点化后只剩 2 次 —— 改判据才能过,按任务约束回退 |
| `sanitizeOfflineInputs` 17 站表驱动 | −9 | `formal/sanitizeTotalLaws.spec` SA-1 用正则从源码抽 17 个站点,表驱动后抽到 0 站;回退 |
| 首领奖励倍率提取 `bossRewardMult` | −4 | `offlineParity.spec` 要求 `afterWin(region, modeDef.rewardMult * OFFLINE_BOSS_REWARD_MULT * regionEventReward, true, currentWorldBias())` 字面;回退 |
| 通用 `splitWindow` helper(5 条时间线) | ≤5 | 切点定义域不同(连续跨线 / 档位表 / 迭代整日边界 / 复聚 deadline);任期边界依赖游标浮点守卫,不能先算 marks 再切;抽出后调用侧仍各自算值 |
| 合并四处「在线逐拍 vs 离线整段」论证注释 | ~30 | 四段各讲**不同状态维度**的不同前提(水位 / 兴衰档 / 任期 / deadline),不是同一句话的拷贝;合并会丢判据来路 |
| `worldMemory.recordEvent` 去掉 `{ ...cur }` | −2 | 坏档可能带类型外字段,`{ ...cur }` 保留未知字段;改写会改变坏档读取后的对象形状 |
| `apexCultivation` 两条路由共抽 `melt()` | 0 | 两处 notify 文案与守卫不同,抽 helper 后行数持平 |
| `offline` 汇总前的 before 快照聚成对象 | −3 | 会让 10 处字段读取跨一层,3 行不值得这份可读性成本 |

### 范围证据

- 本批只改上表 4 个产品文件与本文档;`git status` 里其余未提交改动(坊市 / 弟子 / 称号 /
  器魂 / 同源审计文档)来自并行任务,均未触碰。
- 既有测试一条未改;`package.json` / `vite.config.ts` 未动;未提交 git。

### 复现(第十二批)

```bash
cd /workspace/xian
git diff --numstat -- src/core/offline.ts src/core/suppress.ts \
  src/core/worldMemory.ts src/stores/apexCultivation.ts
for f in src/core/offline.ts src/core/suppress.ts src/core/worldMemory.ts \
         src/stores/apexCultivation.ts; do
  echo "$(git show HEAD:$f | wc -l) -> $(wc -l < $f)  $f"
done

# 深序列化双路差分:临时探针(交付前删除),改写前后各跑一次并比字节
# 探针内容 = settleOffline 场景矩阵 + 全部 pinia 状态 + 纯函数网格,
# 保留键序/undefined/NaN/±Infinity/-0/Map/Set,装备 uid 屏蔽。
SHRINK_PROBE_OUT=/tmp/probe-base.json bun run test -- <临时 spec>
# (在 HEAD 干净 worktree 里跑同一份探针;再在工作区跑一遍)
SHRINK_PROBE_OUT=/tmp/probe-now.json bun run test -- <临时 spec>
sha256sum /tmp/probe-base.json /tmp/probe-now.json

# 相关判据
bun run test -- src/core/offlineCap.spec.ts src/core/offlineClockSkew.spec.ts \
  src/core/offlineFuzz.spec.ts src/core/offlineLedger.spec.ts \
  src/core/offlineModeReward.spec.ts src/core/offlineParity.spec.ts \
  src/core/offlineScope.spec.ts src/core/offlineWinnableLoot.spec.ts \
  src/core/suppress.spec.ts src/core/suppressOnline.spec.ts \
  src/core/suppressOnlineYield.spec.ts src/core/suppressCurve.spec.ts \
  src/core/worldMemory.spec.ts src/core/worldEcho.spec.ts src/core/nemesisCap.spec.ts \
  src/core/regionRevival.spec.ts src/core/apexCultivation.spec.ts \
  src/core/exploration.spec.ts src/core/battleFactor.spec.ts src/core/mortalBias.spec.ts \
  src/core/expIncome.spec.ts src/core/mechanismVisibility.spec.ts \
  src/core/singleSourceAudit.spec.ts src/core/deadExportAudit.spec.ts \
  src/core/layeringAudit.spec.ts src/core/exportReach.spec.ts src/core/uiLayering.spec.ts \
  src/core/engineMemoryParity.spec.ts src/core/eventRealmBand.spec.ts \
  src/core/storeResilience.spec.ts src/core/typeFieldCoverage.spec.ts \
  src/core/docConstants.spec.ts
bun run test -- src/core/formal src/core/property
bun run test -- src/core/fuzz

# 类型 / 格式 / lint
bun run type-check
bunx vp fmt --check src/core/offline.ts src/core/suppress.ts \
  src/core/worldMemory.ts src/stores/apexCultivation.ts
bunx vp lint src/core/offline.ts src/core/suppress.ts \
  src/core/worldMemory.ts src/stores/apexCultivation.ts
rumdl check docs/verification/code-size.md
```

## 第十三批:产品代码第四轮减量 —— 8 个文件净减 94 行

2026-12-15 第十三轮(`git HEAD` = 1e28d7db)。对象回到产品侧:`src/core` 与 `src/stores`
的 204 个非 spec 文件(45,556 行)。前两轮分别收了数据表工厂与离线时间线;本批复核
日课层、离线时间线与 UI helper 周边的候选,按「同形返回体 / 同形来源数组 / 同形种子拷贝 /
同形默认值」筛出 8 个低风险文件落地。未改测试、`package.json` 与 `vite.config.ts`,
**不提交 git**。

### 审计表

| 候选 | 位置 | 实测 / 估算 | 结论 |
| --- | --- | ---: | --- |
| 三支进度返回体同形 | `core/achievementProgress.ts` 的 `conditionProgress` | −10(实测) | 采用:提取 `progressFields(current, target, label)`;字段顺序与算式逐字保留 |
| 三条结局记录同形 | `core/daoluService.ts` 的 `fall` / `part` / `archiveBond` | −9(实测) | 采用:提取 `bondRecordOf(b, ending)`;`fall` 仍保留 `def` 供报喜文案 |
| 敌群构造两份、种子两份 | `core/endgameService.ts` 的 `replayMark` / `rewriteMark` 与本地 `seedOf` | −22(实测) | 采用:`targetFoes` 本地 helper;删除本地 `seedOf`,改为从 `trialForecast` import(该文件已 import `trialLineup`,无新增依赖边) |
| 种子头注称「两边各一份」 | `core/trialForecast.ts` 的 `seedOf` 头注 | −1(实测) | 采用:随单源化改注,6 行压到 5 行 |
| 灵脉零值对象写两遍 | `stores/dongfu.ts` 的初始 ref 与 `resetForRebirth` | −12(实测) | 采用:`zeroVeinPoints()` 由 `VEINS` 派生;键序与 `VEINS` 插入序一致 |
| 属性来源数组与来源名重复 | `stores/player.ts` 的 `finalStats` / `celestialStats` | −23(实测,含区域统计默认值) | 采用:`selfModSources()` / `selfSourceNames` / `talentSourceNames()` 收尾段;两个 computed 只留差异头段 |
| 称号 / 灵兽时刻修形循环同形 | `stores/quests.ts` 的 `titleMoments` / `petMoments` | −9(实测) | 采用:`prunedMoments(ids, raw)`;仍按原 id 顺序遍历,不补造 |
| 四个视图端口块箭头 | `stores/ui.ts` 的 `setUiViewModelSink` | −8(实测) | 采用:`void (assignment)` 表达式;首版单行块箭头被 oxfmt 折回(0 行),已改写法保留收益 |
| 日课候选 16 次循环 | `core/dailyChallenge.ts` 的 `dailyCandidates` / `todayChallenge` | ≤0(估) | `dailyCandidates` 必须逐候选记 `rejected`,抽公共循环后行数不降;不动 |
| 重复单行分支 | `core/engineDailies.ts` / `core/challenge.ts` / `core/progress.ts` 的板选择、pact 查找、`endHp80` 选项 | ≥0(估) | 抽 helper 后调用侧仍是一行或新增一行;不动 |
| `Fighter` 初值两遍 + 采样循环两遍 | `core/combat.ts` | −8~−11(估) | 本批已 8 文件 / −94,避免扩面;留作下一批候选 |
| 口径调用三遍 + 终局对象三遍 | `core/expedition.ts` 的 `celestialFoeCaliber`、契约快照修饰、`StepOutcome` | −7~−10(估) | 同上 |
| 敌方加成汇总两份 | `core/battleAnalysis.ts` 的 `foeOriginLines` / `foeOriginRow` | −4(估) | 净收益低,不纳入 |
| 最低掌握度扫描两份 | `core/loreService.ts` 的 `studyEta` / `studyStepOnce` | −3(估) | 净收益低,不纳入 |
| `out()` 返回构造器 | `core/reforge.ts` | +2(第十一批实测) | 复核仍不赚,放弃 |
| `"x" in raw` 字段助手 | `stores/market.ts` 的 `sanitize` | 0~−3(估) | 净收益为零或不稳,不动 |
| `perWinMods` 三元四份 | `daoDepth` + `endgameService` / `challenge` / `trialForecast` / `expedition` | −11(估) | 需新增导出并多动 3 个文件;本批控制在 8 文件内,留待下批 |
| 离线时间线三文件 | `core/offline.ts` / `suppress.ts` / `worldMemory.ts` | 复核结论不变 | 第十二批放弃项(`recordLoss`、17 站表驱动、首领倍率提取、通用 `splitWindow`、合并四处注释)仍成立,未重试 |
| 注释 / 数据 / 测试 | 全仓 | — | 注释属「判据的来路」;测试在本轮范围之外;均未动 |

### 逐文件(实测)

| 文件 | 前 → 后 | Δ | 主要改写 |
| --- | ---: | ---: | --- |
| `core/achievementProgress.ts` | 154 → 144 | −10 | 三支进度返回体收 `progressFields`;类型标注改用推断,不留中间别名 |
| `core/daoluService.ts` | 740 → 731 | −9 | 三条结局记录收 `bondRecordOf` |
| `core/endgameService.ts` | 515 → 493 | −22 | 忆战 / 重写敌群收 `targetFoes`;删本地 `seedOf` 与重复头注,改 import `trialForecast.seedOf` |
| `core/trialForecast.ts` | 183 → 182 | −1 | `seedOf` 头注改为单来源口径 |
| `stores/dongfu.ts` | 260 → 248 | −12 | 灵脉零点收 `zeroVeinPoints()`(从 `VEINS` 派生) |
| `stores/player.ts` | 1,741 → 1,718 | −23 | `finalStats` / `celestialStats` 共享来源尾段与来源名;区域统计默认块收 `regionStatsFor` |
| `stores/quests.ts` | 428 → 419 | −9 | 称号 / 灵兽时刻修形收 `prunedMoments` |
| `stores/ui.ts` | 192 → 184 | −8 | `setUiViewModelSink` 四个回调改 `void (assignment)` 表达式 |
| **合计** | **4,213 → 4,119** | **−94** | `git diff --numstat`:146 insertions / 240 deletions |

### 等价证据

1. **深序列化双路差分(sha256 相同)**:临时探针（已删）在
   `HEAD` 干净 worktree(`/tmp/xian-shrink-base`)与工作区各跑一次,保留键插入序、
   `undefined`、`NaN` / `±Infinity`、`-0`、`Map` / `Set`,仅屏蔽墙钟字段
   (`at` / `lastUpdateAt` / `metAt` 等)。两份 JSON 均 **231,944 字节**,
   `sha256 = d2e9716fa55d64b62df69de275a46659a050e341fd3711f731ebf4eece3b4a29`,
   `diff` 退出码 0。探针覆盖:

   ```text
   achievementProgress  4 组状态 × 全部 ACHIEVEMENTS + 6 条边界定义;rows / nearest(3, 0, -2)
   daoluService         5 组关系 × fall / part / archiveBond(含 ghost id、四种结局)
   player               全部来源名与顺序(16 / 17 行 breakdown)、finalStats / celestialStats /
                        permanentMods / cultPerSec / qiRegenPerSec / lifespanMax;区域统计
                        单场与批量(含 n=0 与新区域);坏 age / exp 修形
   dongfu               初始态 / 坏档 sanitize / 转世重置三份完整 $state(含键序)
   quests               2 组 titleMoments / petMoments 坏值与未知键修形
   ui                   setUiViewModelSink 五个回调(breakthrough / deathDialog /
                        offlineSummary / reincarnation / readReincarnation)
   endgameService       24 组 seedOf;markRules(界/试炼);replayMark 四例;rewriteMark 两例;
                        challengeTrial 一例;trialLineup 与 forecastTrial 全部试炼
   ```

2. **逐项等价点**:
   - 成就进度的 `current / target / ratio / percent / gap / label` 字段顺序与六条算式逐字未改;
     `label` 的两种三元分支原样搬为局部变量后再传 helper。
   - player 的 `modSources` 顺序仍是「装备 → 功法 → 丹药与增益 → 洞府建筑 → 灵脉 →
     称号 → 师承 → 灵兽 → 天时 → 在身之卦 → 命格 → 本世命题 → 天赋…」,天界侧仍是
     「凡界装备 → 器魂 → 同上尾段」;`selfModSources` / `talentSourceNames` 是普通箭头函数,
     在 `computed` 内调用时照旧收集同一批响应式依赖。区域统计默认值仅在缺失时调用
     `Date.now()`,与原来 `?? { ... }` 的求值时机一致。
   - `bondRecordOf` 的五个字段与键序、`daoluDef(b.daoluId)?.name ?? b.daoluId` 回退全同;
     `part` / `archiveBond` 的 `setBond(null)` 仍在返回前执行。
   - `targetFoes` 的两段循环(入场 + 守护者;试炼;`escalation^i`、索引取模)与入参顺序全同;
     `seedOf` 现在是 `trialForecast` 的同一个函数(算法未改),`endgameService → trialForecast`
     的导入边原本已因 `trialLineup` 存在,未新增模块依赖或环。
   - `zeroVeinPoints()` 由 `VEINS` 派生,七把键的插入序为
     `gather / craft / alchemy / insight / guard / xuanhuang / yize`,与手写对象一致
     (探针 `dfInitial` / `dfReset` 逐键相同)。
   - `prunedMoments` 按输入 id 顺序遍历、只收 `life >= 1` 且 `life / age` 取整,
     不补造任何旧档没有的时刻;`collectedMoment` 的独立循环未动。
   - `void (useUiStore().x = value)` 先求值赋值、再返回 `undefined`,与四行块箭头返回 `void`
     等价;`...args` 转发与 `toast` 等其余接线未改。

3. **导出面**:8 个文件未新增 / 删除导出;`deadExportAudit` / `exportReach` /
   `layeringAudit` / `storeCountTruth` 全绿。

4. **判据与类型**:
   - `bun run test`(全量):**1,157 个 spec 文件 / 8,678 项全绿**,exit 0。
   - 直接 import 本批模块的 spec(import 图反查):**260 个文件 / 2,704 项全绿**。
   - `bun run test -- src/core/formal src/core/property src/core/fuzz`:**215 个文件 /
     1,237 项全绿**。
   - 13 个源码 / 元判据(`deadExportAudit` / `exportReach` / `layeringAudit` / `importCycles` /
     `storeCountTruth` / `saveSanitizeCoverage` / `uiLayering` / `singleSourceAudit` /
     `sourceScanTruth` / `storeResilience` / `reportTestDecl` / `tautologyGuard` /
     `assertionLiveness`):**557 项全绿**。
   - `bun run type-check`:**exit 0**。
   - 8 个文件 `vp fmt --check` 通过、`vp lint` 0 warnings / 0 errors;
     `rumdl check docs/verification/code-size.md` 通过。

### 风险与边界

- 全量测试第一次运行时 `mechanismVisibility.spec` 报红:它扫描 store 里 2~4 缩进的
  `const x = computed/ref/reactive` 并要求每个字段进过 `.vue` 或登记 `INTERNAL_ONLY`。
  本批新增的 `selfModSources` / `talentSourceNames` 改为普通箭头函数(不加 `computed`
  包装、不新增 store 字段)后,判据自然满足;随后全量 1,157 文件全绿。未改该判据或登记表。
- `finalStats` / `celestialStats` 每次重算会新建来源数组,与原来两个 computed 各建一次的
  求值次数相同(都是依赖变更时重算);没有把中间结果外泄为可写状态。
- `endgameService` 删除本地 `seedOf` 后,`replayMark` / `rewriteMark` / `challengeTrial`
  共用 `trialForecast.seedOf`;`determinism.spec` 与 `trialForecast.spec` 的种子判据全绿,
  探针里 24 组 `seedOf` 输出逐位相同。
- 本批只改 8 个产品文件与本文件;未改测试、`package.json`、`vite.config.ts`、`src/data` 或
  任何 `.vue`;临时探针及其在基线 worktree 的副本已删除。**未提交 git**。

### 复现(第十三批)

```bash
cd /workspace/xian

# 逐文件行数与净减
for f in src/core/achievementProgress.ts src/core/daoluService.ts \
         src/core/endgameService.ts src/core/trialForecast.ts \
         src/stores/dongfu.ts src/stores/player.ts src/stores/quests.ts src/stores/ui.ts; do
  echo "$(git show HEAD:$f | wc -l) -> $(wc -l < $f)  $f"
done
git diff --numstat -- src/core/achievementProgress.ts src/core/daoluService.ts \
  src/core/endgameService.ts src/core/trialForecast.ts src/stores/dongfu.ts \
  src/stores/player.ts src/stores/quests.ts src/stores/ui.ts

# 全量 / 分组判据
bun run test
bun run test -- <260 个直接 import 本批模块的 spec>
bun run test -- src/core/formal src/core/property src/core/fuzz
bun run test -- src/core/assertionLiveness.spec.ts src/core/deadExportAudit.spec.ts \
  src/core/exportReach.spec.ts src/core/importCycles.spec.ts src/core/layeringAudit.spec.ts \
  src/core/reportTestDecl.spec.ts src/core/saveSanitizeCoverage.spec.ts \
  src/core/singleSourceAudit.spec.ts src/core/sourceScanTruth.spec.ts \
  src/core/storeCountTruth.spec.ts src/core/storeResilience.spec.ts \
  src/core/tautologyGuard.spec.ts src/core/uiLayering.spec.ts

# 类型 / 格式 / lint / 文档
bun run type-check
bunx vp fmt --check src/core/achievementProgress.ts src/core/daoluService.ts \
  src/core/endgameService.ts src/core/trialForecast.ts src/stores/dongfu.ts \
  src/stores/player.ts src/stores/quests.ts src/stores/ui.ts
bunx vp lint src/core/achievementProgress.ts src/core/daoluService.ts \
  src/core/endgameService.ts src/core/trialForecast.ts src/stores/dongfu.ts \
  src/stores/player.ts src/stores/quests.ts src/stores/ui.ts
rumdl check docs/verification/code-size.md

# 深序列化双路差分(临时探针（已删）)
# 在 HEAD 干净 worktree 与工作区各跑一次:
SHRINK_PROBE_OUT=/tmp/shrink-base.json bun run test -- <临时 spec>
SHRINK_PROBE_OUT=/tmp/shrink-now.json bun run test -- <临时 spec>
sha256sum /tmp/shrink-base.json /tmp/shrink-now.json
```

## 第十四批:产品代码第五轮减量 —— 8 个文件净减 67 行

2026-12-15 第十四轮(`git HEAD` = d37099bf)。对象仍是产品侧:`src/core` 与
`src/stores` 的非 spec 文件。本批复核第十三批留下的候选,按「同形三元 / 同形初值 /
同形口径调用 / 同形返回体 / 同形汇总」落到 8 个文件;未改测试、`package.json`、
`vite.config.ts`,**不提交 git**。

### 审计表

| 候选 | 位置 | 实测 / 估算 | 结论 |
| --- | --- | ---: | --- |
| `perWinMods` 三元四份 | `core/daoDepth.ts` + `challenge.ts` / `endgameService.ts` / `trialForecast.ts` / `expedition.ts` | −16(实测;`daoDepth` +7) | 采用:新增导出 `perWinModsOf(daoPath)`;四处调用点收一行 |
| `Fighter` 初值两遍 + 内层一击选项四份 | `core/combat.ts` 的 `resolveCombat` | −15(实测) | 采用:`makeFighter(snap, hp)` 收初值;四份 `{ skipFollowups: true, skipCounter: true }` 收模块级 `NO_FOLLOW` |
| 远征口径调用四处 + 终局返回三处 + 契约快照修饰两处 | `core/expedition.ts` 的 `fightStep` / `previewFight` / `challengeMutation` / `forecastExpedition` | −26(实测;另 `perWinMods` 本地函数 −8 计入上一行) | 采用:`playerCaliber(anchorTier)`、`outcome(type, reward)`、`applyPactSpecials(snap, pact)` |
| 敌方加成汇总两份 | `core/battleAnalysis.ts` 的 `foeOriginLines` / `foeOriginRow` | −5(实测,估 −4) | 采用:`originExtras(origin)` 返回差额文案;逐来源明细与 `1e-9` 阈值不变 |
| 最低掌握度扫描两份 | `core/loreService.ts` 的 `studyEta` / `studyStepOnce` | −5(实测,估 −3) | 采用:`lowestStudyTarget(recipeLore)`;按 `Object.entries` 原序严格 `<` 取第一 |
| 采样循环两份 | `core/combat.ts` 的 `sampleWinRate` / `sampleWinRateRaw` | +6(估) | 不采用:helper 形参折行 + 循环体约 12 行,两处各只省 3 行 |
| 角色重置段两处 | `stores/player.ts` 的 `initCharacter` / `rebirth` | 0~+2(估) | 不采用:helper 7 行 + 两处各 1 行调用,与现状持平 |
| `ruleVector` / `ruleDistance` 两份 | `core/motivationType.ts` / `core/worldGen.ts` | 不可等价合并 | 不采用:两者维度不同(`playerStartHpPct` vs `playerExtraMods.critDamage / 2`),统一会改距离定义 |
| 悬赏 / 存读解析前奏 | `stores/bounty.ts` / `core/save.ts` | ≤0(估) | 不采用:前者需区分 `expired` / `missing` 两出口,后者抽 helper 需同时改控制流,不赚 |
| 注释 / 数据 / 测试 | 全仓 | — | 注释属「判据的来路」;测试与数据在本轮范围之外;均未动 |

### 逐文件(实测)

| 文件 | 前 → 后 | Δ | 主要改写 |
| --- | ---: | ---: | --- |
| `core/combat.ts` | 928 → 913 | −15 | `makeFighter` 收双方初值;`NO_FOLLOW` 收四处内层一击选项 |
| `core/expedition.ts` | 876 → 842 | −34 | `playerCaliber` / `applyPactSpecials` / `outcome` 三个本地 helper;删本地 `perWinMods`,改 import `daoDepth.perWinModsOf` |
| `core/battleAnalysis.ts` | 592 → 587 | −5 | `originExtras` 收两份增伤/减伤差额 |
| `core/loreService.ts` | 512 → 507 | −5 | `lowestStudyTarget` 收两份最生方子扫描 |
| `core/daoDepth.ts` | 129 → 136 | +7 | 新增导出 `perWinModsOf`,四处调用点共用 |
| `core/challenge.ts` | 231 → 226 | −5 | `undertakeChallenge` 的逐胜叠层改调 `perWinModsOf` |
| `core/endgameService.ts` | 493 → 488 | −5 | `rewriteMark` 的逐胜叠层改调 `perWinModsOf` |
| `core/trialForecast.ts` | 182 → 177 | −5 | `trialLineup` 的逐胜叠层改调 `perWinModsOf` |
| **合计** | **3,943 → 3,876** | **−67** | `git diff --numstat`:97 insertions / 164 deletions |

### 等价证据

1. **深序列化双路差分(sha256 相同)**:临时探针(已删)在 `HEAD` 干净 worktree
   (`/tmp/xian-shrink-base5`)与工作区各跑一次,保留键插入序、`undefined`、`NaN` /
   `±Infinity`、`-0`、`Map` / `Set`,仅屏蔽墙钟字段(`at` / `lastUpdateAt` / `metAt` /
   `updatedAt`)。两份 JSON 均 **1,877,078 字节**,
   `sha256 = 4876eb05193de0acc9f1ad498e0ba6f6698afb56b61cd697b69230f597c0cce5`,
   `cmp` 退出码 0;工作区重复运行 sha256 不变。探针覆盖:

   ```text
   combat               180 组 resolveCombat(4 玩家组合技 × 3 敌方组合技 × 3 规则 × 5 种子),
                        覆盖玄罡反震 / 顺势反击 / 锋连诀 / 追击 / 技能日志;
                        sampleWinRate / sampleWinRateRaw 取 0/1/2/3/5 档 × 2 种子;
                        makeEnemySnap / mortalFoeOrigin / mortalFoeOriginFromParts
   battleAnalysis       8 组 FoeOrigin 的 foeOriginLines / foeOriginRow / foeOriginPartsText;
                        analyzeBattle 4 组手工 + 12 组实战结果;battleDataRows
   expedition           13 组 forecastExpedition(2 世界 × 5 契约 + 3 门);
                        8 组出发前 previewFight + 3 组在途 run;19 组完整远征链
                        (advance / cleared / lost / pactBroken 四种结局均有命中);
                        6 组 challengeMutation + 1 组坏变数;12 组 undertakeChallenge;
                        3 组 replayMark / rewriteMark;10 组 challengeTrial;
                        110 组 trialLineup(10 试炼 × 11 道途含 null / 空串 / 未知 id)+
                        10 组 forecastTrial;worldRun / marks / daoSource 状态入快照
   loreService          9 组藏经阁场景(库级 0~6、掌握度空/单张/并列/边界/负值、
                        studyFrac 0.01~2.5、dt 1h~100h)× studyEta + 两次 studyTick
   ```

   新导出 `perWinModsOf` 在基线不存在,差分不直接调用它;其映射由四个调用点间接覆盖:
   `trialLineup` 110 组、`rewriteMark` 3 组、`undertakeChallenge` 12 组、
   `challengeMutation` 6 组、`startWorldExpedition` 19 组。

2. **逐项等价点**:
   - `makeFighter(snap, hp)` 的对象键序与 `snap / hp / shield / stunned / weaken / atkRamp /
     defSunder / comboUses / stats` 原初值逐字一致,`emptyStats()` 仍在每次构造时各调一次;
     `NO_FOLLOW` 与四处原对象字面量等值,`strike` 只读 `opts`、不写它,四处调用的
     参数顺序与数值未动。
   - `perWinModsOf` 的映射仍是 `sword → SWORD_PER_WIN`、`slaughter → SLAUGHTER_PER_WIN`、
     其余(含 `null` / `undefined`)`undefined`;四处调用点原样传入各自的道途值
     (`endgame.daoPath` 或 `input.daoPath`),未加新的读取或时序。
   - `playerCaliber(anchorTier)` 仍是「先取 `usePlayerStore()`,再用
     `player.major / player.celestialStats.mods / anchorTier` 调 `celestialFoeCaliber`」;
     `forecastExpedition` 后面还要用 `player` 读判定文案,该变量保留。
   - `outcome(type, rewardDaoSource)` 的三条终局返回仍按 `type / row / rewardDaoSource /
     finalRows / judgementLines` 字段序返回,`judgementLinesOf(world)` 仍在返回时求值;
     `applyPactSpecials` 的 `soloArtifact` / `sealCore` 互斥分支(由 `special` 单值决定)、
     `sealCoreMods()` 为空的空转路径、未命中时的原引用返回,均与改写前一致。
   - `originExtras` 保持「按 `parts` 顺序求 `Math.max(0, ...)` 和 → 与总账差值 `> 1e-9`」
     的算式与 `增伤` 在前、`减伤` 在后的顺序;`foeOriginLines` 的逐来源明细与兜底行、
     `foeOriginRow` 的 `detail` / `三维` 拼法未改。
   - `lowestStudyTarget` 按 `Object.entries(recipeLore)` 的原序扫描,只收 `v > 0 && v < 1`
     且严格小于当前最低值项,并列保留先出现者;`studyEta` / `studyStepOnce` 共用同一扫描,
     其余 `studyFrac` 差值、阈值与提示逻辑未动。

3. **导出面**:仅 `core/daoDepth.ts` 新增一个导出 `perWinModsOf`(四处调用);
   其余 7 个文件未增删导出;`deadExportAudit` / `exportReach` / `layeringAudit` /
   `importCycles` / `singleSourceAudit` / `storeCountTruth` 全绿。

4. **判据与类型**:
   - `bun run test`(全量):**1,157 个 spec 文件 / 8,678 项全绿**,exit 0。
   - 直接 import 本批 8 个模块的 spec:**88 个文件 / 807 项全绿**。
   - 14 个源码 / 元判据(`assertionLiveness` / `deadExportAudit` / `exportReach` /
     `importCycles` / `layeringAudit` / `mechanismVisibility` / `reportTestDecl` /
     `saveSanitizeCoverage` / `singleSourceAudit` / `sourceScanTruth` /
     `storeCountTruth` / `storeResilience` / `tautologyGuard` / `uiLayering`):
     **565 项全绿**。
   - `bun run type-check`:**exit 0**。
   - 8 个文件 `vp fmt --check` 通过;`vp lint` 0 errors / 1 warning(`battleAnalysis.ts`
     的 `void e;` 在 `HEAD` 已存在,本批未引入也未改动该行)。
   - `rumdl check docs/verification/code-size.md` 通过。

### 风险与边界

- `NO_FOLLOW` 是模块级共享只读对象;若后续 `strike` 修改 `opts` 会污染调用点,但目前
  `strike` 内只读 `opts.isSkill` / `opts.pierce` / `opts.skipCounter` / `opts.skipFollowups`。
- `applyPactSpecials` 把「孤剑 / 逆命」两个修饰从两处调用方收成一处:
  `previewFight` 仅在 `!run && prep?.pactId` 时调用,`forecastExpedition` 始终传入
  `pact`;两条路径的触发条件与原来一致,`pact.special` 是单值联合,不存在同时命中两分支。
- `forecastExpedition` 中 `player` 变量仍被末尾的 `judgementLines` 读取,保留变量;
  一次误删曾被临时探针在 `player is not defined` 处拦下后补回。
- 本批只改 8 个产品文件与本文件;未改测试、`package.json`、`vite.config.ts`、`src/data`
  或任何 `.vue`;临时探针、基线 worktree 及其副本已删除。**未提交 git**。

### 复现(第十四批)

```bash
cd /workspace/xian

# 逐文件行数与净减
for f in src/core/combat.ts src/core/expedition.ts src/core/battleAnalysis.ts \
         src/core/loreService.ts src/core/daoDepth.ts src/core/challenge.ts \
         src/core/endgameService.ts src/core/trialForecast.ts; do
  echo "$(git show HEAD:$f | wc -l) -> $(wc -l < $f)  $f"
done
git diff --numstat -- src/core/combat.ts src/core/expedition.ts \
  src/core/battleAnalysis.ts src/core/loreService.ts src/core/daoDepth.ts \
  src/core/challenge.ts src/core/endgameService.ts src/core/trialForecast.ts

# 直接 import 本批模块的判据(88 文件,807 项)
files=$(for m in combat expedition battleAnalysis loreService daoDepth challenge \
  endgameService trialForecast; do
  grep -rlE "from [\"']\./${m}[\"']" src --include='*.spec.ts'
  grep -rlE "from [\"']@/core/${m}[\"']" src --include='*.spec.ts'
done | sort -u | tr '\n' ' ')
bun run test -- $files

# 元判据
bun run test -- src/core/assertionLiveness.spec.ts src/core/deadExportAudit.spec.ts \
  src/core/exportReach.spec.ts src/core/importCycles.spec.ts src/core/layeringAudit.spec.ts \
  src/core/mechanismVisibility.spec.ts src/core/reportTestDecl.spec.ts \
  src/core/saveSanitizeCoverage.spec.ts src/core/singleSourceAudit.spec.ts \
  src/core/sourceScanTruth.spec.ts src/core/storeCountTruth.spec.ts \
  src/core/storeResilience.spec.ts src/core/tautologyGuard.spec.ts \
  src/core/uiLayering.spec.ts

# 类型 / 格式 / lint / 文档
bun run type-check
vp fmt --check src/core/combat.ts src/core/expedition.ts src/core/battleAnalysis.ts \
  src/core/loreService.ts src/core/daoDepth.ts src/core/challenge.ts \
  src/core/endgameService.ts src/core/trialForecast.ts
vp lint src/core/combat.ts src/core/expedition.ts src/core/battleAnalysis.ts \
  src/core/loreService.ts src/core/daoDepth.ts src/core/challenge.ts \
  src/core/endgameService.ts src/core/trialForecast.ts
rumdl check docs/verification/code-size.md

# 深序列化双路差分(临时探针,已删)
# 在 HEAD 干净 worktree(/tmp/xian-shrink-base5)与工作区各跑一次:
SHRINK_PROBE_OUT=/tmp/shrink5-base.json bun run test -- <临时 spec>
SHRINK_PROBE_OUT=/tmp/shrink5-now.json bun run test -- <临时 spec>
sha256sum /tmp/shrink5-base.json /tmp/shrink5-now.json
```

## 第十五批:产品代码第六轮减量 —— 8 个文件净减 73 行

2026-12-15 第十五轮(`git HEAD` = 156d3b39)。对象仍是产品侧:`src/core` 与 `src/stores`
的非 spec 文件。本批先复核第十四批留下的候选与近几轮新增代码(`useToday` 的
`frozenDay`、日课 `apex`、D1~D4 周边),再按「同形返回体 / 同形小资源分支 / 同形时刻写入 /
三处解锁循环」筛出 8 个低风险文件。未改测试、`package.json`、`vite.config.ts`,
**不提交 git**。

### 复核与审计表

| 候选 | 位置 | 实测 / 估算 | 结论 |
| --- | --- | ---: | --- |
| `useToday` 日号冻结 | `src/composables/useToday.ts` | 范围外 | 只读复核:composables 不在本批写范围,未改;其日号快照在 store 侧的日课口径已核对 |
| D2 只读页换期守卫 | `core/progress.ts` 的 `rolloverDailyIfNeeded` | 保留原样 | `if (saveReader.value) return;` 与 `quests.daily.apex ?? usePlayerStore().atMaxRealm` 字面未动(`dailyBoardSwitch.spec` 钉住) |
| 日课 `apex` 换期三元 | `stores/quests.ts` 的 `rolloverDaily` | 采用(本文件合计 −9 实测) | 嵌套三元改为局部 `apex = samePeriod ? prev.apex : atMaxRealm`;`clearTiers` 按 De Morgan 合并为 `samePeriod && next.done.length > 0` |
| 时刻表写入三处 | `stores/quests.ts` 的 `ownTitle` / `collect` / `recordPetCompanion` | 采用(同上) | `withEntry(map, key, value)` 收 `{ ...map, [key]: value }`;键序与旧写法相同 |
| 小资源奖励五分支 ×2 | `core/progress.ts` 的 `grantReward` / `rewardTextAtTier` | 采用(本文件合计 −15 实测) | 本地 `SMALL_REWARD_LABELS` 表;顺序 `wudao → herb → ore → page → dust` 原样保留 |
| 成就解锁三处循环 | `core/progress.ts` 的 `trackRealm` / `checkQualityAchievement` / `checkCustomAchievement` | 采用(同上) | `unlockMatching(match)` 仍按 `ACHIEVEMENTS` 原序、`hasAchieved` 去重后解锁 |
| B91 未择道途守卫 / 16 次候选循环 | `core/dailyChallenge.ts` | ≤0(复核) | 4 行守卫无重复;候选循环第十三批已量过 ≤0,不动 |
| B15 寄卖格号 / B17 坏档丹单 / B11 `clears=0` | `stores/market.ts` / `stores/bounty.ts` / `stores/endgame.ts` | 实测:仅 `endgame` 可收 | `market` 两处格号逻辑形状不同;`bounty` 的 `kindId` 抽取只省 1 行;`endgame` 器魂三处坏形过滤收 `equippedList`(−3 实测) |
| B11 `clears=0` 丢弃 / D1~D4 周边 | `stores/endgame.ts` / `utils/clearSave.ts` / `utils/storage.ts` | 单点条件,无重复 | 分批改动的逻辑本身无同形块;`utils/*` 不在本批写范围 |
| 大道熔真 tick 两份 / 路由两处 | `core/apexCultivation.ts` / `stores/apexCultivation.ts` | 复核不赚 | 两个 tick 抽公共余数后仍要保留两个导出壳,净约 −1;路由 `melt()` 第十二批已量 0 |
| 第十四批留下:`combat` 采样循环两份 | `core/combat.ts` 的 `sampleWinRate` / `sampleWinRateRaw` | +6(前批估) | 复核仍不采用 |
| 第十四批留下:`player` 角色重置两处 | `stores/player.ts` 的 `initCharacter` / `rebirth` | 0~+2(前批估) | 复核仍不采用 |
| 第十四批留下:`ruleVector` / `ruleDistance` | `core/motivationType.ts` / `core/worldGen.ts` | 不可等价合并 | 两者维度不同(`playerStartHpPct` vs `playerExtraMods.critDamage / 2`),不动 |
| 第十四批留下:`bounty` / `save` 解析前奏 | `stores/bounty.ts` / `core/save.ts` | ≤0(前批估) | 复核仍不赚 |
| 设置布尔归一 | `stores/settings.ts` 的 `sanitize` | 估 −3~−4 | 需拆两组数组才不在 100 列折行;本批已达标,不扩面 |
| 前批已回退表 | `core/samsaraAudit.ts` / `core/fingerprints.ts` / `core/apexDeeds.ts` | −18 / −10 / +6(第十一批实测) | 可读性与版心结论仍成立,不重试 |
| 预览返回体同形后缀 | `core/secretRealm.ts` 的 `secretLayerPreview` | −16(实测) | 两个返回共享 `summary = { reward, lossesLeft, healBetweenPct, isFinalLayer }` |
| 阶段短返回四支 | `core/cultivationStage.ts` 的 `cultivationStageOf` | −12(实测) | 仅把四条短返回收进 `stage()`;两条长/三元分支保持字面量 |
| 同行帖四档返回 | `core/bondQuiet.ts` 的 `bondQuietLine` | −8(实测) | 四档返回收进 `quietLine()`;四个 `kind` / 文案逐字不变 |
| 藏经阁三返回 | `core/loreService.ts` 的 `studyEta` | −6(实测) | 三个返回收进 `etaOf()`;字段序 `library / readingId / nextIsNew / nextInSec` 不变 |
| 分解汇总两处循环 | `core/forge.ts` 的 `decomposeBatch` / `decomposePreview` | −4(实测) | 共用 `salvageTotal(items)`;先过滤再汇总(见下等价点) |
| 注释 / 数据 / 测试 | 全仓 | — | 注释属「判据的来路」;测试与数据不在本轮范围;均未动 |

### 逐文件(实测)

| 文件 | 前 → 后 | Δ | 主要改写 |
| --- | ---: | ---: | --- |
| `core/progress.ts` | 439 → 424 | −15 | `SMALL_REWARD_LABELS` 收五类小资源入账与文案;`unlockMatching` 收三处成就解锁循环 |
| `core/secretRealm.ts` | 446 → 430 | −16 | `secretLayerPreview` 两个返回共享 `summary` 后缀;属性序不变 |
| `core/cultivationStage.ts` | 85 → 73 | −12 | `stage(key, label, hint)` 收四条短返回;长分支原样 |
| `core/bondQuiet.ts` | 130 → 122 | −8 | `quietLine(kind, title, copy)` 收四档返回 |
| `core/loreService.ts` | 507 → 501 | −6 | `etaOf` 收 `studyEta` 三处返回 |
| `core/forge.ts` | 370 → 366 | −4 | `salvageTotal` 收 `decomposeBatch` / `decomposePreview` 的累加循环 |
| `stores/quests.ts` | 453 → 444 | −9 | `withEntry` 收三处时刻表写入;换期 `apex` / `doneTiers` 条件化简 |
| `stores/endgame.ts` | 722 → 719 | −3 | `equippedList` 收 `equipSoul` / `unequipSoul` / `dissolveSoul` 三处坏形守卫 |
| **合计** | **3,152 → 3,079** | **−73** | `git diff --numstat`:89 insertions / 162 deletions |

### 等价证据

1. **深序列化双路差分(sha256 相同)**:临时探针 spec(交付前已删)
   在 `HEAD` 干净 worktree(`/tmp/xian-shrink-base6`)与工作区各跑一次,共 43 组场景、
   无 `err` 行。两份 JSON 均为 **554,043 字节**,
   `sha256 = 938020e76b2cac33c14f4d7e14e3b3b2ede1e7559371570616a373d0612d8fff`,
   `cmp` 退出码 0。序列化保留键插入序、`undefined`、`NaN` / `±Infinity`、`-0`、
   `Map` / `Set`、数组长度与函数标记,仅屏蔽墙钟字段(`at` / `metAt` / `lastUpdateAt` /
   `updatedAt` / `enteredAt` / `nextEventAt` / `nextBattleAt` / `finishAt` /
   `lastCollectionViewAt` / `lastExportAt` / `lastCaveEventDay` / `lastActiveAt` /
   `expiresAt` / `readyAt` / `startedAt` / `since` / `ts` 及 `collectedAt` 的数值)。探针覆盖:

   ```text
   progress       13 种奖励 bundle × quiet {false,true}(26 组):返回值 / 通知 /
                  quests / resources / inventory 深快照;全部成就 + 主线 + 日课 + 合成
                  bundle 的 rewardTextAtTier × 6 层级与 rewardText;trackRealm 13 境界
                  × 5 小层(65 组);checkQualityAchievement 11 档 + checkCustomAchievement
                  5 键;track 日课 2 组(含满级板);rolloverDailyIfNeeded 连调两次
   secretRealm    secretLayerPreview:7 境界 × 全部 SECRET_REALMS × 3 层 × 有无 foe;
                  tierOfMajor / entryCostOf / daoSourceCostAt / secretFightRules /
                  secretLayerReward:全部秘境 × 8 境界;realmUnlock / availableRealms 6 境界
   cultivationStage  192 组输入(expFull / breakthroughReady / atMaxRealm / retreating /
                  injured / 4 种 breakthroughReason)
   bondQuiet      120 组(fallen / departed / done / total 网格,含负值与越界)
   loreService    studyEta:4 藏经阁等级 × 5 境界 × 4 种 recipeLore × 3 种 studyFrac(240 组)
   forge          4 件物品(凡/良、不同等级、锁定、重复 uid)的 decomposePreview /
                  decomposeBatch / decomposeByRanks,inventory / resources / quests 深快照
   quests         sanitize 5 种 daily 坏形;ownTitle / collect / recordPetCompanion
                  各带时刻与重复调用;rolloverDaily 9 步序列(同期 / 跨日 / 空 done /
                  缺 apex / 坏 apex);recordDailyTiers / setDailyState
   endgame        equipSoul / unequipSoul / dissolveSoul 正常路 + equippedSouls 为
                  null / 字符串 / 重复 uid / 幽灵 uid;activeSouls / souls 状态
   ```

2. **导出面**:用 TypeScript 编译器 API 对 8 个文件逐个取顶层导出名,与 `HEAD` 完全一致
   (合计 85 个导出:17 / 18 / 3 / 4 / 22 / 17 / 1 / 3);新增 helper 全部是文件本地常量。

3. **逐项等价点**:

   - `progress.SMALL_REWARD_LABELS` 的键序 `wudao, herb, ore, page, dust` 与原五段 `if`
     顺序相同;`if (!v)` 与原各字段 truthiness 判法一致;入账与文案的标签逐字相同。
     `unlockMatching` 仍遍历 `ACHIEVEMENTS` 原序,以 `match(def)` 与原三处条件等价,
     `hasAchieved` 去重后调用同一个 `unlockAchievement`;三处判据只读纯数据,比较次序交换
     不改变结果。
   - `secretRealm.secretLayerPreview` 的 `summary` 字段按原序展开在 `winText` 之后
     (`foe, rate, winText, reward, lossesLeft, healBetweenPct, isFinalLayer`);
     `reward / lossesLeft / healBetweenPct / isFinalLayer` 仍在分支前求值,`foe` 与 `rate`
     的取法未动。
   - `cultivationStage.stage()` 返回 `{ key, label, hint }` 同键序;仅替换四条短分支,
     优先级与长分支(`atMaxRealm` / `reason` 三元)逐字未动。
   - `bondQuiet.quietLine()` 返回 `{ kind, title, copy }` 同键序;四个分支条件与文案未动。
   - `loreService.etaOf()` 返回 `{ library, readingId, nextIsNew, nextInSec }` 同键序;
     三支的条件、减法与除法表达式未动。
   - `forge.salvageTotal` 同步分解批次的差异:原 `decomposeBatch` 在循环内
     「先 `decomposeEquipment` 再 `salvageOf(it)`」;`salvageOf` 是纯函数(只读 item 与静态表,
     不读 store),`decomposeEquipment` 只改 inventory 与资源,不改传入 item,故先按
     `decomposeEquipment` 返回过滤再按原顺序汇总,命中的件、件数与金额完全相同;
     `decomposePreview` 仍走 `decomposeTargets` 的原顺序。
   - `quests.withEntry` 与原 `{ ...map, [key]: value }` 等价(键序:已有键原位、新键尾插);
     `rolloverDaily` 中 `samePeriod && next.done.length > 0` 与
     `!(next.date !== prev.date || next.done.length === 0)` 同值;`apex` 仅在
     `samePeriod ? prev.apex : atMaxRealm` 非 `undefined` 时写入,保留旧档「同期无 apex 键」
     的状态。
   - `endgame.equippedList()` 逐字保留原 `Array.isArray(equippedSouls.value) ? equippedSouls.value : []`;
     三处过滤谓词与赋值顺序未动。

4. **判据与类型**:

   - 全量 `bun run test`:**1,162 个 spec 文件 / 8,727 项全绿**,exit 0(74.92s)。
   - 直接 import 本批 8 个模块的 spec:**135 个文件 / 1,582 项全绿**。
   - 14 个源码 / 元判据(`assertionLiveness` / `deadExportAudit` / `exportReach` /
     `importCycles` / `layeringAudit` / `mechanismVisibility` / `reportTestDecl` /
     `saveSanitizeCoverage` / `singleSourceAudit` / `sourceScanTruth` /
     `storeCountTruth` / `storeResilience` / `tautologyGuard` / `uiLayering`):
     **568 项全绿**。
   - `bun run type-check`:**exit 0**。
   - 8 个文件 `vp fmt --check` 通过;`vp lint` **0 warnings / 0 errors**。
   - `rumdl check docs/verification/code-size.md` 通过;`bun scripts/docs-check.mjs` 通过。

### 风险与边界

- `salvageTotal` 依赖 `core/salvage.ts` 的 `salvageOf` 为纯函数(文件头已注明只读
  `invested`/静态表);若将来 `salvageOf` 读 store,需回到逐件交错写法。探针已覆盖
  锁定件、重复 uid、混合品质/等级;`decomposeBatch` 与 `decomposePreview` 结果按字节一致。
- `unlockMatching` 把原来「先查 `hasAchieved` 再比条件」改成「先比条件再查
  `hasAchieved`」;两边都只读静态成就表与纯布尔状态,没有副作用。若将来判据里加入
  计数/写入式匹配函数,需要重新核对次序。
- `SMALL_REWARD_LABELS` 是本地表:以后 `RewardBundle` 新增小资源类型时,入账与文案两条路
  都只认这张表,须在同一处补一行(不会再出现两本账,但漏补会同时漏两边)。
- `quests.rolloverDaily` 的同期幂等分支仍保留「旧档无 `apex` 键」形状;跨日才写入
  `atMaxRealm`。`dailyBoardSwitch.spec` 与 `progress.ts` 的 `apex ?? atMaxRealm` 字面未动。
- 本批只改 8 个产品文件与本文件;未改测试、`package.json`、`vite.config.ts`、`src/data`
  或任何 `.vue`;临时探针、基线 worktree 及其副本已删除。**未提交 git**。

### 复现(第十五批)

```bash
cd /workspace/xian

# 逐文件行数与净减
for f in src/core/progress.ts src/core/secretRealm.ts src/core/cultivationStage.ts \
         src/core/bondQuiet.ts src/core/loreService.ts src/core/forge.ts \
         src/stores/quests.ts src/stores/endgame.ts; do
  echo "$(git show HEAD:$f | wc -l) -> $(wc -l < $f)  $f"
done
git diff --numstat -- src/core/progress.ts src/core/secretRealm.ts \
  src/core/cultivationStage.ts src/core/bondQuiet.ts src/core/loreService.ts \
  src/core/forge.ts src/stores/quests.ts src/stores/endgame.ts

# 直接 import 本批模块的判据(135 文件,1,582 项)
files=$(for m in progress secretRealm cultivationStage bondQuiet loreService forge \
  quests endgame; do
  grep -rlE "from [\"']@/(core|stores)/${m}[\"']" src --include='*.spec.ts'
  grep -rlE "from [\"']\./${m}[\"']" src --include='*.spec.ts'
  grep -rlE "from [\"']\.\./${m}[\"']" src --include='*.spec.ts'
done | sort -u | tr '\n' ' ')
bun run test -- $files

# 元判据(14 文件,568 项)
bun run test -- src/core/assertionLiveness.spec.ts src/core/deadExportAudit.spec.ts \
  src/core/exportReach.spec.ts src/core/importCycles.spec.ts src/core/layeringAudit.spec.ts \
  src/core/mechanismVisibility.spec.ts src/core/reportTestDecl.spec.ts \
  src/core/saveSanitizeCoverage.spec.ts src/core/singleSourceAudit.spec.ts \
  src/core/sourceScanTruth.spec.ts src/core/storeCountTruth.spec.ts \
  src/core/storeResilience.spec.ts src/core/tautologyGuard.spec.ts \
  src/core/uiLayering.spec.ts

# 类型 / 格式 / lint / 文档
bun run type-check
vp fmt --check src/core/progress.ts src/core/secretRealm.ts src/core/cultivationStage.ts \
  src/core/bondQuiet.ts src/core/loreService.ts src/core/forge.ts \
  src/stores/quests.ts src/stores/endgame.ts
vp lint src/core/progress.ts src/core/secretRealm.ts src/core/cultivationStage.ts \
  src/core/bondQuiet.ts src/core/loreService.ts src/core/forge.ts \
  src/stores/quests.ts src/stores/endgame.ts
rumdl check docs/verification/code-size.md
bun scripts/docs-check.mjs

# 深序列化双路差分(临时探针,已删)
git worktree add --detach /tmp/xian-shrink-base6 HEAD
ln -s "$PWD/node_modules" /tmp/xian-shrink-base6/node_modules
# 在基线 worktree 与工作区各跑一次同一份临时 spec:
cd /tmp/xian-shrink-base6 && SHRINK6_PROBE_OUT=/tmp/shrink6-base.json \
  bun run test -- <临时探针 spec>
cd /workspace/xian && SHRINK6_PROBE_OUT=/tmp/shrink6-now.json \
  bun run test -- <临时探针 spec>
sha256sum /tmp/shrink6-base.json /tmp/shrink6-now.json
```

## 复现

```bash
# 基线(结论表里的 308,862 / 156,943 / 151,919)
cd /workspace/xian
find src packages/engine -type f \( -name '*.ts' -o -name '*.vue' \) -print0 \
  | xargs -0 wc -l | awk '$2 ~ /\.(ts|vue)$/ {n+=$1; if ($2 ~ /\.spec\.ts$/) s+=$1; else p+=$1} END {print n, s, p}'

# 试点用例(17 个文件)
bun run test -- src/core/perfBudget.spec.ts src/core/firstStep.spec.ts src/core/breakRefund.spec.ts \
  src/core/unlockChainSelfHeal.spec.ts src/core/importCorruption.spec.ts src/core/saveMigration.spec.ts \
  src/core/titleReunlock.spec.ts src/core/achievementStartupSelfHeal.spec.ts \
  src/core/gongfaStartupSelfHeal.spec.ts src/core/combat.spec.ts src/core/gauntlet.spec.ts \
  src/core/scanGuardMeta.spec.ts src/core/testDeterminism.spec.ts src/core/mechanismVisibility.spec.ts \
  src/core/shortfallDisclosure.spec.ts src/core/pillBatch.spec.ts src/core/pillService.spec.ts

# 类型 / 格式 / lint(试点文件)
bun run type-check
bunx vp fmt --check <上面 17 个文件 + src/test/specKit.ts>
bunx vp lint <同上>

# 8 行不重叠窗口(去掉整行注释/空行后按文件内每 8 行切块,跨文件比原文)
# 关键点:窗口必须不重叠;滑动窗口会自重叠,第一版那样报过 1309 组全是误报。
```

同构 `it` 扫描用 TypeScript 编译器 API:对每个 `it` 取函数体的**语句形状序列**
(节点 kind + 子节点 kind,忽略标识符与字面量),同形状 ≥3 条即成组;
统计口径只算 `src/core/*.spec.ts` 的顶层 `it` / `test`。

## 50% 可行性结论

`50% ≈ 154,431 行`。两条看起来可行的路都不成立:

1. **只删产品**:产品源码总共 151,919 行(49.2%),全删也差 2,512 行 —— 到不了 50%;
   而且删光产品等于删掉游戏。
2. **只删测试**:要删掉 154,431 / 156,943 ≈ **98.4% 的 spec**;剩下 2,512 行测试
   不可能守住现有判据,「不降判别力」当场失效。

因此「砍掉 50%」只有一种算术上成立的方式:**删掉 98% 的判据**,而这正是本仓明确列为不可删的边界。
安全上界(表格合计)约 6,500~8,500 行,是 50% 目标的 **4.2%~5.5%**;即使激进压缩注释、空行、
CSS 与模板,也到不了 10~13%。

### 明确不可删的边界

- **行为代码**(`src/core` / `packages/engine` / `src/stores` / `src/ui`):判据与玩家可见行为的实现;
  既有审计已证零死导出、零无用 props、8 行窗口仅 1 处真逻辑重复,没有可安全删除的「僵尸」。
- **内容数据**(`src/data/**`,25,076 行):事件、丹药、区域、灵兽、功法等就是游戏内容本身。
  第六批证明其中**重复写的字段名与花括号**可压(8 文件 −541,内容一条未删),而长 prose
  条目与带源码文本判据的文件不赚 —— 减的是排版,不是内容。
- **判据本身**(20,934 个 `expect`、7,046 个 `it`):删一条就少守一件事;表驱动只能改写法,不能减断言。
- **判据的来路**(27,025 行注释):记录「为什么这样判」,删掉后判据退化成难以复审的魔法值。
- **视图模板 / 样式**(约 32,100 行):界面本体;CSS「重复」是增量覆盖,不是可去重的拷贝。

## 风险与限制

- `it.each` 在本仓的排版(一行一例 + 长中文用例名)下**会增行**;实测第一版 14 个文件净 +15 行。
  真正减行的写法是「一张表 + 单个 `it` 内循环」,代价是失败时后续行不再继续跑 ——
  故每行都带标签(第二个参数),失败信息仍能定位到具体输入。
- 夹具复用把夹具收进 `src/test/specKit.ts` 后,新增模块本身 122 行;只有当同一夹具被 ≥2 个文件使用时才净赚。
  两个文件各用一次的 3 行小夹具不值得收(本轮未收 `inst` / `cell`)。
- 本轮运行 `bun run type-check`、`bunx vp fmt --check`、`bunx vp lint` 与 17 个试点 spec 全绿;
  同仓其他 agent 的 `src/core/formal/`、`src/core/property/` 尚未收尾,全仓元判据
  (`tautologyGuard` / `reportTestDecl` / `deadExportAudit`)当前会因那两个目录报红 ——
  与本轮试点文件无关,故未全量跑 `bun run test`。
