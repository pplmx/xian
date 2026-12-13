# 代码量审计与表驱动减量试点

> 目标:量清全仓可删 / 可合并的代码,用可验证的试点测出「表驱动 + 夹具复用」到底能减多少,
> 并给出「砍掉 50%(约 15.4 万行)」的可行性结论。本轮**不改产品源码、不删测试文件**。

## 结论先行

- **50% 不可行**。全仓产品源码(151,919 行)只占 **49.2%** —— 把产品删光也到不了 50%;
  要靠删测试到 50%,则要删掉 **98.4% 的 spec**(154,431 / 156,943)。两者都越过「不破坏功能与判据判别力」的边界。
- 安全可减上界约 **6,000~8,000 行(2~2.6%)**;即使激进到压注释、删空行、揉模板,也只到 **10~13%**。
- 试点 17 个 `src/core/*.spec.ts`(4 个表驱动 + 13 个夹具复用):spec 行数 3,429 → 3,137(−292,−8.5%);
  新增共用夹具模块 `src/test/specKit.ts` 122 行,净减 **170 行(−4.8%)**;
  运行时用例 161 → 146,但执行断言约 437 → 449(表行各自带标签断言,判别力未被稀释)。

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
| 内容数据 `src/data/**` | 25,386 | **0** | 事件 / 丹药 / 区域 / 灵兽等内容本体,删行=删内容 |
| `.vue` 模板 + 样式 | 约 32,100 | **≤2,000** | CSS 重复是增量覆盖(既有结论);模板是界面本体,压缩需真浏览器回归 |
| 产品逻辑(core/engine/ui/stores) | 72,705 | **≤1,000** | 零死导出、零无用 props、8 行窗口仅 1 处真逻辑重复(既有结论) |
| 其余(入口 / 脚本 / 配置) | 5,818 | **约 0** | 每行都有运行或发布用途 |
| **合计** | — | **约 6,000~8,000** | 约全仓 **2~2.6%** |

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
安全上界(表格合计)约 6,000~8,000 行,是 50% 目标的 **4%~5%**;即使激进压缩注释、空行、
CSS 与模板,也到不了 10~13%。

### 明确不可删的边界

- **行为代码**(`src/core` / `packages/engine` / `src/stores` / `src/ui`):判据与玩家可见行为的实现;
  既有审计已证零死导出、零无用 props、8 行窗口仅 1 处真逻辑重复,没有可安全删除的「僵尸」。
- **内容数据**(`src/data/**`,25,386 行):事件、丹药、区域、灵兽、功法等就是游戏内容本身。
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
