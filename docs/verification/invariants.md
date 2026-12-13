# 玄枢录 · 核心模块隐含不变量与有限域验证

> 验证对象：`GameNumber` 大数代数、存档分片与导入门槛、境界阶梯、品质阶梯、背包容量、
> 经济造价与产出、事件效果全集、战斗状态、品质抽样分布。
> 方法：有限域全枚举、状态空间穷举、归纳论证、逆 CDF 精确区间测度。
> 所有检查在 `src/core/formal/*.spec.ts`（共 9 个文件），不修改任何产品源码。
> 运行：`cd /workspace/xian && bun run test -- src/core/formal`。

## 1. 结论摘要

- 清单一共 **71 条**：**63 条已证/已守住**、**6 条被反例否定**、**2 条未证/范围外**。
- 第二轮把验证面扩到**经济、事件效果、战斗状态、品质抽样分布**四类（23 条新不变量）；
  9 个检查文件全绿；`bun run type-check` 退出码 0。
- **U-1 已结清**：品质抽样分布用「逆 CDF 区间测度」在 32 层 × 9 档上**精确**测到
  「分布 = 权重份额（误差 ≤1e-12）」，不再依赖统计抽样；详见 §5.6。
- 本轮 4 个新模块在有限域上**未发现反例**；新增的只有两条边界登记（§6.8）：
  小于双精度分辨率的概率不可测、`EVENTS` 定义时已展开 `CHAIN_EVENTS`。
- **CX-7 已修复**：行囊 120 件 + 身上 1 件时「卸下」曾把 `bagItems.length` 推到 **121**、
  界面「余位」读成 **-1**。现在 `stores/inventory.ts:197` 的 `unequip` 在满包时返回 false
  并不改状态，两个卸下入口同步置灰并说明「尚差 1 格」；回归见 `bagHoldingLaws.spec.ts:213`
  的 B5b，细节见 §6.7。
- **CX-1** 是表示层的真实反例：`gn(999999999999999)` 给出 `{m:0.999999999999999,e:15}`，
  尾数不在 `[1,10)`。数值语义未变（与输入 `cmp` 相等），但破坏了 `add` 截断逻辑的
  隐含前提；12,020 个边界样本中有 11,504 个命中，详见 §6.1。
- 其余 5 条反例都是**设计边界或前提不满足**（截断加法不结合、未规范化输入、跨大境界
  需求换挡、`toNum` 下溢、指数不校验），不是产品缺陷，但任何证明都必须把它们写成前提。

## 2. 方法与边界

四类手段，按可判定的强弱排列：

1. **有限域全枚举**：把定义域取成显式有限集（值域、组合、索引区间），逐项跑完并在用例里
   断言实际枚举数大于下限，防止「空集假绿」。适用于纯函数、数据表、笛卡尔积。
2. **状态空间穷举**：背包这类带状态的系统，按「动作 × 状态」做深度受限的 BFS，检查每条
   可达路径的每一步，而不是只试一个操作序列。
3. **归纳论证**：对「任意长操作序列」成立的性质（容量、寿元、需求单调），把证明写进 §5，
   测试只作为边界与反例的机械核对。
4. **逆 CDF 精确区间测度**：概率型判据不止能统计。掷骰是 `u ∈ [0,1)` 上的单调阶梯函数，
   在 double 上用二分求出每一档的门槛 `t_i`，则 `P(i) = t_{i+1} − t_i` 是**精确测度**
   而非抽样频率；它与权重份额的差只来自门槛二分与权重求和的 ulp。U-1 用这条方法结清
   （§5.6），统计抽样降级为旁证（QS4）。

边界：

- 本轮只证**本仓自己可判定的域**；公共库 `packages/engine` 内部未展开（只通过本仓入口验）。
- 存档只证分片信封、快照与导入门槛；每个 store 的字段级往返由既有
  `core/saveRoundTrip.spec.ts` 覆盖，本轮未重证（见 U-2）。
- 概率分布只证「抽样算法诱导的分布」，不证伪随机源的质量：`mulberry32` 的均匀性只是
  旁证（QS4），`u` 的区间测度与随机源无关。
- 双精度只能分辨约 `1e-16` 以上的概率：权重份额小于该量级的档（如第 1 层神品的
  `1.3e-28`）在区间测度里会塌成 0，这是**测量分辨率**边界而非分布错误，详见 §6.8。
- CX-7 是唯一确认的**真实可达行为缺陷**，现已修复并补回归；其余是设计边界或不可由
  JSON 存档到达的内存路径。除 CX-7 外，反例均未改产品源码并保留最小复现。

与既有判据的分工：`gnum.spec` / `saveShape.spec` / `realms.spec` / `engineHoldingParity.spec`
已有代表性契约；本轮补的是**全组合、全索引区间、状态空间**这一层，不重写它们的用例。

## 3. 不变量清单

状态含义：**已证**＝本轮有限域或归纳证明通过；**反例**＝存在最小输入同时期望不成立；
**未证**＝本轮未给出证明或不在范围。

### 3.1 GameNumber 大数代数（`src/utils/gnum.ts`）

| 编号 | 不变量 | 来源 | 定义域 / 枚举规模 | 证明方式 | 状态 |
| --- | --- | --- | --- | --- | --- |
| GN-1 | 输出良构：`m` 有限、`e` 为整数有限；零只有 `{0,0}` | `gnum.ts:12-45` | 60 个有限 double（10 的幂附近、正负、次正规、`MAX_VALUE`）＋ 24 个规范样本 | 分支穷举 + 归纳（§5.1） | 已证 |
| GN-2 | `gn` 幂等；JSON 序列化再读回不改变规范值 | `gnum.ts:40-45` | 24 个规范值 | 全枚举 | 已证 |
| GN-3 | 坏形状（非对象、缺字段、非数字/NaN/Infinity 尾数）归零且不抛错 | `gnum.ts:40-44` | 11 个坏 payload | 全枚举 | 已证 |
| GN-4 | `cmp` 是全序：自反、反对称、三歧、传递；`gte/gt/lte/lt` 与其符号一致 | `gnum.ts:120-184` | 576 个有序对 × 2 组；13,824 个三元组；49 个未规范化对 | 全枚举 + 值序归纳（§5.2） | 已证 |
| GN-5 | `add` 交换：绝对误差 ≤ `1e-12 × max(abs(a), abs(b))` | `gnum.ts:58-65` | 576 个有序对 | 全枚举 + 浮点误差界 | 已证 |
| GN-6 | 零是加法单位元；指数差 >15 时精确返回主项；规范形域内加正数不减 | `gnum.ts:58-65` | 24 个零元对；288 个大指数差对；288 个正向对 | 全枚举（前提：规范形） | 已证 |
| GN-7 | `mul` 交换、结合（相对误差 ≤1e-12）、零吸收、单位元、符号正确 | `gnum.ts:81-103` | 576 对；13,824 个三元组 | 全枚举 | 已证 |
| GN-8 | `div(mul(a,b),b) ≈ a`；除零返回零；`neg` 是对合 | `gnum.ts:67-70,105-110` | 552 个非零 b 对；24 个除零；24 个对合 | 全枚举 | 已证 |
| GN-9 | `subClamp` 结果非负；`progress ∈ [0,1]`；`ratio` 的零/无穷语义 | `gnum.ts:76-79,179-189` | 576 对；576 对；24 个零分母 | 全枚举 | 已证 |
| GN-10 | `powN(10,k)` 规范且指数精确；非正底数返回零；乘/标量上溢保住符号；`toNum` 在 `e∈[-323,308]` 保号 | `gnum.ts:81-117,172-177` | `k=-320..616` 共 937 个；20 个非正底数；4 个上溢；24 个符号 | 全枚举 | 已证 |

### 3.2 存档分片与导入门槛（`src/utils/saveShape.ts`、`src/utils/storage.ts`、`src/utils/crypto.ts`）

| 编号 | 不变量 | 来源 | 定义域 / 枚举规模 | 证明方式 | 状态 |
| --- | --- | --- | --- | --- | --- |
| SV-1 | `asPrice` 是全函数：坏形状恒 `{0,0}`，好形状恒保数值，输出恒良构 | `saveShape.ts:24-34` | 30 个值的全值域 | 全枚举 | 已证 |
| SV-2 | `asNonNegInt`：有限数 `floor` 后夹回 0，非有限用兜底 | `saveShape.ts:36-38` | 30 值 × 3 个兜底 = 90 | 全枚举 | 已证 |
| SV-3 | 七个形状转出函数（`asFiniteNumber`、`asArray`、`asStringArray`、`asRecord`、`asObjectOrNull`、`asRecordOf`、`asNumberRecord`）逐值过滤，不抛错 | `packages/engine/src/saveShape.ts:24-73` | 30 值；`asFiniteNumber` 另乘 2×3 参数 = 180 | 全枚举 | 已证 |
| SV-4 | `migrateInventorySlice` 输出无旧字段，v1→v2 形状正确且幂等 | `storage.ts:516-531` | 8 种旧字段 × 6 种新字段 = 48 | 笛卡尔积全枚举 | 已证 |
| SV-5 | `migrateResourcesSlice` 输出恒为 5 档非负整数，清残留字段，幂等 | `storage.ts:536-557` | 9 种草值 × 9 种五档形 = 81 | 笛卡尔积全枚举 | 已证 |
| SV-6 | `validateImportPayload` 的接受集恰为「本作标识 ∧ version 为数字且不高于当前 ∧ data 及 player/game 为对象」 | `storage.ts:736-754` | 6 标识 × 7 版本 × 8 data 形 = 336 | 全枚举 + 谓词逐项核对 | 已证 |
| SV-7 | `encryptSave` / `readSaveText` / `JSON` 往返逐字节还原 payload；明文兼容路径不改动原文 | `crypto.ts:36-75`、`storage.ts:736` | 2 标识 × 2 版本 × 5 数值 × 3 嵌套 = 60 | 全枚举 | 已证 |
| SV-8 | 导出快照覆盖清单内所有可读分片；坏片进 `skipped` 且不静默缺席；空档被导入门槛明确拒绝 | `storage.ts:698-734` | 17 个分片；1 坏片；空存储 | 全枚举场景 | 已证 |

### 3.3 境界阶梯（`src/data/realms.ts`、`src/core/formulas.ts`）

| 编号 | 不变量 | 来源 | 定义域 / 枚举规模 | 证明方式 | 状态 |
| --- | --- | --- | --- | --- | --- |
| RL-1 | 21 个大境界：下标即序号，`id`/名唯一，`world` 与 `lifespanYears` 与表同源 | `realms.ts:83-280` | 0..20 共 21 境 | 全枚举 | 已证 |
| RL-2 | 4 个界域恰好覆盖 0..20：无洞、无重叠、首尾相接 | `realms.ts:35-62` | 21 境 × 每境归属唯一 | 全枚举 | 已证 |
| RL-3 | `realmDef` / `worldOf` / `isWorldEntry` 对越界 major 夹回 | `realms.ts:313-340` | -3..MAX+3 共 27 个 major | 全枚举 | 已证 |
| RL-4 | `realmLabel` 对越界 major/sub 都夹回，且与 `REALMS`、`SUB_NAMES` 同源 | `realms.ts:318-322` | 27 major × 16 sub = 432 | 全枚举 | 已证 |
| RL-5 | `lifespanOf` 对越界索引与夹取后索引同值 | `realms.ts:64-69` | -5..MAX+5 共 31 | 全枚举 | 已证 |
| RL-6 | 寿元逐境严格上升、每境至少翻倍；飞升（8→9）是最大跃迁 | `realms.ts:64-96`、`docs/development.md:17955` | 相邻 20 对 + `ascensionLeap()` | 闭式 + 舍入界（§5.3） | 已证 |
| RL-7 | 同一大境界内修为需求逐层严格上升；越界夹取与真值逐位相等 | `formulas.ts:70`、`packages/engine/src/realms.ts:341-353` | 21×9 = 189 层内；432 个夹取组合 | 全枚举 + 闭式（§5.5） | 已证 |
| RL-8 | 灵气上限、基础修速、基础三维逐格严格上升 | `formulas.ts:75-101` | 210 个（major,sub）格 × 3 维 + 210 灵气 | 全枚举 | 已证 |
| RL-9 | 基础回气速度不随大境界下降 | `formulas.ts:104-109` | 21 个 major | 全枚举 | 已证 |
| RL-10 | 突破基础成功率恒在 `[BT_MIN_RATE, BT_MAX_RATE]`；层内与大关各自单调；`clampRate` 幂等 | `formulas.ts:129-136`、`constants.ts:167-168` | 432 个夹取；209 个单调；401 个夹取 | 全枚举 | 已证 |
| RL-11 | `stoneByTier` 非负且层级不降则产出不降；`expFromSecs` 同时受两条上界约束；`winChanceFromRatio ∈ [0.05,0.95]` 且正值段不降 | `formulas.ts:138-199` | 32×5 掉落；15 个封顶组合；401 个胜率 | 全枚举 | 已证 |

### 3.4 品质阶梯（`src/data/qualities.ts`、`src/core/equipGen.ts`）

| 编号 | 不变量 | 来源 | 定义域 / 枚举规模 | 证明方式 | 状态 |
| --- | --- | --- | --- | --- | --- |
| QL-1 | 九档品质 `rank` 等于下标，`id`/名唯一，词条上限 = `rank+1`，下限不高于上限且 ≤9 | `qualities.ts:1-30,39-140` | 9 档 | 数据全枚举 | 已证 |
| QL-2 | 倍率严格上升；权重严格下降且等于 `QUALITY_WEIGHTS` 的唯一来源；`qualityBaseWeight` 随 rank 严格下降 | `qualities.ts:143-174`、`constants.ts:549` | 9 档 × 两列 | 数据全枚举 | 已证 |
| QL-3 | 品质窗口 `fromTier ≤ toTier ∈ [1,32]`，起点/终点逐档不降，每档窗口非空 | `qualities.ts:23-30,39-140` | 9 档 | 数据全枚举 | 已证 |
| QL-4 | 1..32 每一层至少一档品质在窗口内 | `qualities.ts:39-140` | 32 层 × 9 档 = 288 个（层,档）组合 | 全枚举 | 已证 |
| QL-5 | 任意档 × 任意层级的掷骰权重恒正（窗口外只衰减不清零）；`qualityDef` 非法 id 兜底第一档；概率参数在开区间 | `qualities.ts:143-174`、`equipGen.ts:38-42`、`constants.ts:513,551-552` | 288 格；6 个非法 id；4 个常量 | 全枚举 | 已证 |

### 3.5 背包容量（`src/core/engineHolding.ts`、`packages/engine/src/holding.ts`）

| 编号 | 不变量 | 来源 | 定义域 / 枚举规模 | 证明方式 | 状态 |
| --- | --- | --- | --- | --- | --- |
| BAG-1 | 除「卸下」外，任意可达操作序列的每一步：占位件数 ≤ 容量，uid 唯一，槽位不悬空 | `engineHolding.ts:16-21`、`holding.ts:58-100` | 容量 2、3 件物、深度 6：430 次转移 / 43 个状态 / 18 条卸下超额边 | BFS 状态空间 + 归纳（§5.4） | 已证（前提见 §5.4） |
| BAG-2 | 真实容量 120：前 120 件全收，第 121 件 `full`；装配一件后能再收一件 | `engineHolding.ts:16-21`、`constants.ts:534`、`docs/design.md:12755` | 120 + 1 次收件 | 边界全枚举 | 已证 |
| BAG-3 | 失败语义：重复 uid 恒 `duplicate`；未满且不重复恒成功；入参不被就地修改；容量 0 时任何占位件 `full` | `holding.ts:71-100` | 5 个动作场景 | 全枚举 | 已证 |
| BAG-4 | 装配表：`unassignUid` 从所有槽位摘除；同槽覆盖只保留一个键；删除件与槽位联动 | `holding.ts:103-170`、`stores/inventory.ts:162-196` | 5 个槽位场景 | 全枚举 | 已证 |
| BAG-5 | 满包时 `unequip` 拒绝且不改状态；腾出一格后可卸下，占位恰好回到容量上限 | `stores/inventory.ts:197-213` | 真 store 三步路径 | 回归 | 已证 |

### 3.6 经济造价与产出（`src/core/formulas.ts`、`src/core/economySim.ts`）

审计模型（`auditEra`）把每境的生产与沉没成本摊成「每小时」读数；它读的三条纯函数曲线
此前只有两点抽样。本节把定义域整段跑完，并核对审计表自身的结构。

| 编号 | 不变量 | 来源 | 定义域 / 枚举规模 | 证明方式 | 状态 |
| --- | --- | --- | --- | --- | --- |
| EC-1 | 审计表 = 21 境；人间界 7 条流、界外 8 条（多道源）；资源键唯一且落在八类内；每格收入/消耗/比值有限非负，判词在四档内 | `economySim.ts:105-159,217-450,452-457` | 21 境 × 7/8 条 = 159 格 | 有限域全枚举 | 已证 |
| EC-2 | 修为流比值在 21 境上恒定（收入与消耗同一把尺子） | `economySim.ts:267-271,338-341` | 21 个比值 | 全枚举 + 浮点界 | 已证 |
| EC-3 | `buildingCost` 为 GNum 正有限、随 level 严格上升、对 `costBase` 线性（相对误差 ≤1e-12）；顶到 `maxLevel` 仍有限 | `formulas.ts:164-166`、`data/buildings.ts` | 7 座建筑共 79 级 + 28 个线性核对点 | 全枚举 | 已证 |
| EC-4 | `upgradeCost`：dust 正整数、stone 正有限；level 严格单调、tier 不降、品质不降；折扣因子 `max(0.4,1-d)` 且折扣 ≥0.6 后不再变化 | `formulas.ts:176-189` | 21 level × 32 tier × 9 品质 × 9 折扣形 = 54,432 格 | 四维全枚举 | 已证 |
| EC-5 | `gongfaUpCost` 为正整数、随 level 严格上升、随 qualityRank 不降 | `formulas.ts:169-173` | 9 品质 × 41 级 + 36 交叉 = 405 | 全枚举 | 已证 |
| EC-6 | 分解尘均值落在 `DECOMPOSE_DUST` 值域内；灵气回满时长与际遇悟道读数有限非负 | `economySim.ts:170-190,192-205,459-461` | 32 层 + 21 境 × 2 | 全枚举 | 已证 |

### 3.7 事件效果（`src/types/index.ts`、`src/core/eventEngine.ts`、`src/data/events.ts`）

`EventEffect` 是封闭联合；这一节同时守「类型全集」与「解释器代数」——前者防第 13 种效果
静默空转，后者防同一条效果结算两次时重复记账或吞账。

| 编号 | 不变量 | 来源 | 定义域 / 枚举规模 | 证明方式 | 状态 |
| --- | --- | --- | --- | --- | --- |
| EV-1 | 效果类型全集恰为联合的 12 个成员，且每种都在真实数据里出现；数据中不出现未声明类型 | `types/index.ts:595-628`、`eventEngine.ts:298-489`、`events.ts:65,4204`、`chains.ts:130` | 197 事件 / 857 条效果 | 编译期键表 + 运行时全扫 | 已证 |
| EV-2 | 每条效果的载荷落在其类型定义域内：数量/权重为正有限、丹药/功法/法宝/增益/灵兽 id 可解析、`lifespan` 恰好给一种且 `years` 只出现在人间界 | `types/index.ts:595-628`、`data/events.ts` 全表、`data/{pills,buffs,artifacts,pets,gongfa}.ts` | 857 条效果逐条 | 全枚举 + 引用存在性 | 已证 |
| EV-3 | 每个事件至少一个选项、每个选项至少一条后果、后果权重正有限、后果的 effects 非空；事件 id 唯一且 `eventDef` 可取回 | `types/index.ts:630-644`、`events.ts:65-4670` | 197 事件 / 433 选项 / 788 后果 | 全枚举 | 已证 |
| EV-4 | `nothing` 与零增益是恒等元：解释器返回空行，资源总账逐字段不变 | `eventEngine.ts:298,486-488,588-595` | 2 条合成效果 × 全账快照 | 有限域 + 状态快照 | 已证 |
| EV-5 | 加性效果结算两次 = 单次增量的两倍（材料五类 + 灵石正效果） | `eventEngine.ts:323-327`、`stores/resources.ts:130-139` | 6 种 id × 两次结算 | 真 Pinia + 精确增量 | 已证 |
| EV-6 | 付不起的灵石负效果被拒绝：不扣款、不改状态；付得起时恰好扣 `stoneByTier(tier, abs(amount))`，再付一次仍被拒绝 | `eventEngine.ts:302-317`、`stores/resources.ts:74-80` | 数据中全部 15 条负灵石效果 + 付清路径 | 全枚举 + 状态快照 | 已证 |

### 3.8 战斗状态（`src/core/combat.ts`、`src/data/constants.ts`）

战斗内部状态（hp / shield / atkRamp）只通过战报与遥测暴露，故这里证的是**每一场结算都
必须满足的可观察契约**，而不是某个局部变量。

| 编号 | 不变量 | 来源 | 定义域 / 枚举规模 | 证明方式 | 状态 |
| --- | --- | --- | --- | --- | --- |
| CB-1 | `rounds ∈ [1, maxRounds]`；规则覆盖 1/3/7/15/25 与默认 50；`maxRounds=1` 时恰为 1 | `combat.ts:190,688-719`、`constants.ts:293` | 4 强度 × 4 敌档 × 6 种子 × 9 规则 = 864 场 | 全枚举 | 已证 |
| CB-2 | 战报末条为 win/lose；胜局玩家气血 > 0；负局末条为 lose；气血百分比 ∈ [0,1] | `combat.ts:721-740` | 864 场 | 全枚举 | 已证 |
| CB-3 | 战报每一行的 `php`/`ehp` 都在 [0,1] | `combat.ts:216-235` | 864 场全部战报行（下限 5,000 行） | 全枚举 | 已证 |
| CB-4 | 遥测非负有限、计数字段为整数；`shieldAbsorbed ≤ taken`、`pierceTaken ≤ taken`、`biggestHitTaken ≤ taken` | `combat.ts:284-315` | 864 场 × 双方 | 全枚举 | 已证 |
| CB-5 | 开场护盾被夹到 `maxHp × shieldCapRatio`；`capRatio=0` 时护盾吸收恒为 0 | `combat.ts:191-193,260-274`、`constants.ts:298` | 6 个 capRatio × 8 种子 = 48 场 | 全枚举 + 边界 | 已证 |
| CB-6 | 治疗守恒：`healed ≤ dealt × lifesteal × healMult`，且 `healed ≤ 初始缺失 + taken`；无吸血时 `healed = 0` | `combat.ts:317-338,462-465` | 3 起始气血 × 2 healMult × 6 种子 + 6 无吸血 | 全枚举 | 已证 |

### 3.9 品质抽样分布（`src/core/equipGen.ts`、`packages/engine/src/equipment.ts`、`rng.ts`）

U-1 的结清：不再用统计抽样，而是用逆 CDF 的**精确区间测度**证明「抽出来的分布 = 权重份额」。

| 编号 | 不变量 | 来源 | 定义域 / 枚举规模 | 证明方式 | 状态 |
| --- | --- | --- | --- | --- | --- |
| QS-1 | 9 档 × 32 层权重恒正，份额之和为 1（≤1e-12） | `packages/engine/src/equipment.ts:374-381`、`data/qualities.ts:143-174` | 288 个（层,档） | 全枚举 | 已证 |
| QS-2 | 逐档区间测度 = 权重份额（绝对误差 ≤1e-12）；份额 ≥1e-12 的档测度为正 | `rng.ts:62-79`、`equipment.ts:383-393`、`equipGen.ts:71-73` | 32 层 × 9 档 = 288 格；256 次门槛二分 | 逆 CDF 精确测度（§5.6） | 已证 |
| QS-3 | `minQualityRank=4`：低档测度精确为 0，其余档按池内权重重归一（≤1e-12） | `equipment.ts:386-392` | 32 层 × 9 档（其中 4 档恒 0） | 全枚举 + 池内重归一 | 已证 |
| QS-4 | 固定种子 6 层 × 30,000 抽的经验频率与份额偏差 ≤0.01（旁证，不承担证明责任） | `rng.ts:81-95` | 180,000 次抽样 | 大样本统计 | 已证（旁证） |
| QS-5 | 气运加权后分布仍等于 `qualityWeightAt(luck=1)` 的份额；高阶（rank≥3）份额严格上升 | `equipment.ts:374-381` | 32 层 × 9 档 = 288 格 | 逆 CDF 精确测度 | 已证 |

### 3.10 反例登记（候选律被否定）

| 编号 | 候选不变量 | 来源 | 最小反例 | 状态 |
| --- | --- | --- | --- | --- |
| CX-1 | `gn` 的尾数落在 `[1,10)` | `gnum.ts:12-45` | `gn(999999999999999) = {m:0.999999999999999,e:15}` | 反例（表示层） |
| CX-2 | `gn` 把非有限指数也洗成零 | `gnum.ts:40-44` | `gn({m:1,e:NaN}) = {m:1,e:NaN}` | 反例（仅内存路径） |
| CX-3 | `add` 满足结合律 | `gnum.ts:58-65` | `(1+(−1))+1e-300 = 1e-300`；`1+((−1)+1e-300) = 0` | 反例（设计截断） |
| CX-4 | `add` 对任意主项都保序 | `gnum.ts:58-65` | `add({m:1e20,e:0}, gn(1.23456789012345e17)) = 1.234…e17`（变小） | 反例（前提：规范形） |
| CX-5 | 修为需求随大境界单调 | `packages/engine/src/realms.ts:341-353`、`constants.ts:61-105` | `exp(9,9)=1.570390938974648e14 > exp(10,0)=4.38855268979439e13` | 反例（曲线换挡） |
| CX-6 | `toNum` 对非零值的符号恒保留 | `gnum.ts:172-177` | `toNum(gn(Number.MIN_VALUE)) = 0` | 反例（下溢边界） |
| CX-7 | 所有操作都保持「占位件数 ≤ 容量」 | `stores/inventory.ts:197-213`、`holding.ts:103-170`、`InventoryView.vue:94-99` | 装 1 件→装配→收 120 件→卸下：修复前 `bagItems.length = 121`，现被拒绝 | 反例（真实可达，已修复） |

### 3.11 未证 / 范围外

| 编号 | 未证项 | 原因 |
| --- | --- | --- |
| U-2 | 各持久化 store（`PERSISTED_STORES` 17 片）的每个字段导出→导入逐字段相等 | 既有 `core/saveRoundTrip.spec.ts` 做端到端抽样；本轮只证分片信封、快照与门槛，未重证字段级 |
| U-3 | `powN` 对非整数指数的相对误差界 | 本轮证整数指数与规范形；非整数指数（如 `powN(2,0.5)`）只有数值正确性的既有用例，无误差界证明 |

## 4. 枚举规模

| 检查文件 | 主要枚举内容 | 实际规模 | 计数下限断言 |
| --- | --- | --- | --- |
| `gnumLaws.spec.ts` | 规范样本、有序对、三元组、边界扫描、`powN` 指数 | 576 对；13,824 三元组；12,020 个边界样本；937 个指数；总计 >45,000 次运算 | 对 >500、三元组 >10,000、边界 >10,000、指数 >900 |
| `saveShardLaws.spec.ts` | 30 值形状域、迁移笛卡尔积、导入门槛 336 组合、加密往返 | 30 值；90 + 180 + 30×4 形状检查；48 + 81 迁移；336 门槛；60 往返；17 分片快照 | 均写明 ≥30 / ≥48 / ≥80 / ≥300 / ≥50 / ≥17 |
| `realmLadderLaws.spec.ts` | 27 个 major × 16 个 sub 的夹取、21×9 的需求、210 格曲线、401 个夹取 | 432 夹取；189 层内需求；432 需求夹取；651 曲线；209 成功率；401 夹取 | >400 / >189 / >630 / >200 / >401 |
| `qualityLadderLaws.spec.ts` | 9 档 × 32 层窗口与权重 | 9 档数据；32 层覆盖；288 个（档,层）权重；15 个兜底 | ≥9 / ≥32 / ≥288 / ≥15 |
| `bagHoldingLaws.spec.ts` | 深度 6 状态空间、120 格边界、槽位联动 | 430 次转移 / 43 个状态 / 18 条超额边；121 次收件 | >100 / >10 / >0；120+1 |
| `economyLaws.spec.ts` | 审计 21 境、建筑 79 级、强化四维 54,432 格、功法 405 格 | 159 条资源流；107 个造价格；54,432 个强化格；405 个进修格；74 个产出读数 | ≥159 / ≥107 / ≥54,432 / ≥405 / ≥74 |
| `eventEffectLaws.spec.ts` | 197 事件 / 433 选项 / 788 后果 / 857 条效果 | 857 条载荷逐条；15 条负灵石效果；6 种加性 id × 两次结算 | ≥850 / ≥400 / ≥750 / ≥200 |
| `combatStateLaws.spec.ts` | 4 强度 × 4 敌档 × 6 种子 × 9 规则 | 864 场；≥5,000 行战报；1,600 份双方遥测；48 场护盾；42 场吸血 | ≥800 / ≥5,000 / ≥1,600 / ≥48 / ≥36 |
| `qualitySamplingLaws.spec.ts` | 32 层 × 9 档的逆 CDF 测度（默认 / 下限 / 气运），另 6 层 × 3 万抽旁证 | 288 + 288 + 288 格；704 次门槛二分；180,000 次抽样 | ≥288 / ≥200 可分辨 / ≥288 / ≥54 |

## 5. 证明

### 5.1 P1：`gn` 输出的弱良构，以及强规范形为何不成立

**前提。** 输入是 JS `number` 或 `{m:number,e:number}` 对象；`e` 在调用点均来自整数运算，
且满足 `|e| ≤ 2^53`（任何正常运行路径的上限，防止 `e+shift` 溢出）。

**要证。** 输出 `(m,e)` 满足：`m`、`e` 有限；`e` 为整数；`m = 0 ⟹ e = 0`（弱良构）。

**证明（对 `normalize` 分支穷举）。**

1. `m === 0` 或 `!Number.isFinite(m)`：直接返回 `{0,0}`，弱良构成立。
2. 否则 `abs = |m| > 0` 且有限，`shift = floor(log10 abs)`。因 `abs > 0` 有限，
   `Math.log10(abs)` 有限（最小次正规 `5e-324` 也只有约 `-323.3`），故 `shift` 是有限整数。
   `nm = abs / 10^shift`。
3. 若 `nm` 非有限或非正（次正规下溢分支）：改用 `abs.toExponential()`。ECMAScript 规定
   有限正数的科学计数尾数在 `[1,10)`、指数为整数，故回填后 `nm` 有限正、`shift` 有限整数。
4. 若 `nm ≥ 10`：`m = sign·(nm/10)`，`e = e + shift + 1`。`nm` 有限，故商有限；
   `e`、`shift` 都是整数，故 `e` 为整数。
5. 否则：`m = sign·nm`，`e = e + shift`，同样有限且整数。
6. 弱良构对复合运算封闭（归纳）：`add`/`mul`/`mulN`/`div` 把归纳假设的整数指数相加；
   `mul`/`mulN` 的尾数乘积溢出时有对数空间兜底并再次落到 `normalize`；`powN` 的
   `Math.pow(10, total-e) ∈ [1,10)`。故每个构造函数都保持弱良构。

**边界：强形式不成立（CX-1）。** 第 2 步依赖 `Math.log10` 的舍入。当 `abs` 恰好比
`10^k` 小若干 ulp 时，`log10` 可能舍入成 `k`，于是 `nm < 1`——而代码只补了 `nm ≥ 10`
那一侧（`gnum.ts:46-47`），没有 `nm < 1` 的分支。最小复现：

```text
gn(999999999999999) → { m: 0.999999999999999, e: 15 }
期望的规范形          → { m: 9.99999999999999,  e: 14 }
```

两者数值相等（`cmp` 为 0），所以这不是数值错误；但它破坏了 `add` 用「指数差」判断
量级的前提，也让同一数值的两种表示在加法顺序不同时出现（见 §6.1）。边界扫描
（`e ∈ [-300,300]`、`k=1..20`、`10^e·(1-k·ε)`）共 12,020 个样本，11,504 个尾数 <1。

### 5.2 P2：`cmp` 在规范形域上是全序

**前提。** `a,b,c` 是规范 GNum：`m=0`（此时 `e=0`），或 `|m| ∈ [1,10)` 且 `e ∈ ℤ`。
把 `val(a)` 记作 `m·10^e` 的实数语义；本证明按实数比较，浮点舍入的影响由 576 对 /
13,824 三元组的全枚举兜底。

**要证。** `cmp(a,b) = sign(val(a) − val(b))`（从而反对称、三歧、传递自动继承）。

**证明（对实现的分支逐条对账，`gnum.ts:120-166`）。**

1. 两个零：`val` 相等，返回 0。
2. 一个零：`cmp(0,b) = −sign(val(b))`，代码按 `b.m` 的符号返回 `∓1`，成立；对称。
3. 异号：正数恒大于负数，代码先判 `a.m>0 && b.m<0` 与反向，成立。
4. 同号且 `e_a = e_b`：代码比尾数。两边同乘正数 `10^e`，`m` 的序即 `val` 的序；
   负号同时反转两侧，`sign(m_a−m_b) = sign(val_a−val_b)` 仍成立。
5. 同号且 `|e_a−e_b| ≤ 15`：代码把两侧对齐到较大指数后比尾数。设 `e_a > e_b`，
   比较 `a.m·10^(e_a−e_b)` 与 `b.m`；这是同一正数 `10^{e_b}` 缩放后的两个值，序不变；
   负号情况两者同时缩放，`bothNeg` 分支返回的符号与 `val` 差一致。
6. 同号且 `|e_a−e_b| > 15`：代码比有效指数 `e + log10|m|`。规范形下
   `|m| ∈ [1,10)`，故有效指数就是 `log10|val|`；正数按它对序，负数取反序，与代码一致。

六种分支都与 `val` 的序一致，故 `cmp` 是全序。**边界：** `cmp` 还接受未归一化输入
（有效指数分支与对齐分支都能算），本轮只对 49 个原始对象验了反对称，没有证明未规范化
输入上的传递性；这属于 P1 的强形式缺口，不是 `cmp` 自身的问题。

### 5.3 P3：寿元逐境严格上升，且每境至少翻倍

**前提。** 数据来自 `realms.ts:45-61,64-69`：界域 `mortal`(0..8, base 150, growth 3.0)、
`immortal`(9..13, base 1e8, growth 3.2)、`god`(14..17, base 1e11, growth 4.5)、
`chaos`(18..20, base 5e13, growth 4.5)；`L(m) = round(base_w · growth_w^(m−start_w))`。

**证明。**

1. **界域内。** 相邻两境（不跨界）有 `L(m+1)/L(m) = growth_w ∈ {3.0,3.2,4.5} ≥ 3 > 2`。

2. **跨界。** 三次跨界比值为：

   ```text
   L(9)/L(8)  = 1e8 / (150·3^8)              ≈ 101.61  > 2
   L(14)/L(13)= 1e11 / (1e8·3.2^4)           ≈ 9.537   > 2
   L(18)/L(17)= 5e13 / (1e11·4.5^3)          ≈ 5.487   > 2
   ```

3. **舍入不破坏「至少两倍」。** 设未舍入值为 `x`，`round(x) ≥ x − 0.5`。比值下界为
   `(x_{m+1}−0.5)/(x_m+0.5)`；最小绝对寿元是 `L(0)=150`，故最坏因子约
   `(1−1/300)/(1+1/450) ≈ 0.993`；真实最小比值 3.0，乘上它仍 ≈ 2.98 > 2。

4. **飞升是最大跃迁。** 界内比值 ≤4.5，跨界分别为 101.6、9.54、5.49；舍入不会重排这些
   相差数十倍的值，故 `ascensionLeap() = round(L(9)/L(8)) = 102`，且是全部相邻跃迁的最大值。

**边界。** 这条证明依赖数据表（growth 与 base）；若将来把某段 growth 调到 <2，或跨界
base 差距变小，`R5` 用例会立刻红，而不是静默通过。

### 5.4 P4：背包 intake 路径的 `count ≤ capacity` 归纳

**定义。** `H=(items, slots)`；`assigned = values(slots)`；
`counted(i) = uid(i) ∉ assigned`；`count(H) = |{i ∈ items : counted(i)}|`；`C = BAG_CAPACITY = 120`。

**前提。**

- 初始状态 `count(H₀) ≤ C`（读档后的正常状态；**坏档可能超容量**，见下）。
- `add(..., {force:true})` 只用于 `counted=false` 的件：本作 `createBag` 把「已装配」
  定义为不占位（`engineHolding.ts:16-21`），而全仓没有 `force: true` 调用点。

**归纳步（`holding.ts` 的每个操作）。**

1. `add`（无 force）：uid 重复 → 原样；`counted(i) && count = C` → 原样（`full`）；
   否则追加。若 `counted(i)`，`count' = count+1 ≤ C`（守卫保证）；否则 `count' = count`。
2. `add`（force）：前提说只用于不占位件，`count' = count ≤ C`。
3. `addMany`：对 1/2 做折叠。
4. `remove` / `removeMany`：items 变子集，`count' ≤ count ≤ C`。
5. `replace`：只替换同 uid 的件，uid 集合不变，`count' = count`。
6. `assign`：assigned 只增不减，`counted` 集合只减不增，`count' ≤ count`。
7. `unassignSlot` / `unassignUid`：**assigned 可能减少，`count` 会增大**——这一步不在归纳里，
   它是 CX-7 的反例来源。

**结论。** 在产品 intake 路径（`addEquipment` / `removeEquipment` / `replaceItem` / `equip`）
上 `count ≤ C` 恒成立；BFS 在容量 2 的小状态空间里逐状态验证了 430 次转移（18 条
「卸下超额」边被单独排除，见 B1/B5）。**前提「初始 ≤ C」不是装饰**：坏档读回 121 件时
`sanitize` 不会裁剪，系统选择「不删玩家物品」，此时 `isFull` 为真、新件仍收不进，
但计数本身已经超出——这属于既有数据的容错口径，不是这条归纳的结论。

### 5.5 P5：同一大境界内修为需求严格上升

**前提。** `engineWorld` 的配置：`base=40`、`realmGrowth=19`、`lateFrom=9`、
`lateRealmGrowth=3.4`、`layerGrowth=1.32`、`worldStepMult=2`（`constants.ts:61-105,138`）。
库的公式（`packages/engine/src/realms.ts:341-353`）：

```text
expCost(m,l) = base · realmFactor(m) · layerGrowth^l · stepMult(m,l)
realmFactor(m) = 19^min(m,9) · 3.4^max(0,m−9)
stepMult(m,l) = 2  iff  l 是该境末层 且 m+1 是界域入口（本作只有 (8,9)）
```

**证明。** 固定 `m`，比较 `l` 与 `l+1`：

- `l ≤ 7`：`stepMult` 不变，比值 `= 1.32 > 1`。
- `l = 8`：比值 `= 1.32 · (stepMult(m,9)/stepMult(m,8))`。只有 `m=8` 时后者为 2，
  比值 `= 2.64 > 1`；其余 `m` 为 `1.32 > 1`。
- `l = 9` 是末层，没有下一层。

故未舍入值严格上升；`1.32` 的相对步长远大于 double 的 `2.2e-16` 精度，GNum 约 15~16 位
有效数字，舍入不会把相邻两层压成相等。**边界：** 这条只在固定 `m` 内成立；跨 `m` 时
`realmFactor` 从 `×19` 切成 `×3.4`，而上一层带着 `1.32^9 ≈ 12.1`（世界入口再乘 2）的
层内复利，于是出现回落（CX-5）。任何全局单调断言都必须先声明这个换挡。

### 5.6 P6：品质抽样分布 = 权重份额（U-1，精确区间测度）

**前提。** 掷骰走库的 `pickWeighted`（`packages/engine/src/rng.ts:62-79`）：权重按
`Math.max(0, w_i)` 过滤与累加，`roll = u · total`，从前往后逐项相减，第一个使
`roll < 0` 的项胜出；`u` 由随机源的 `next()` 给出，`next() ∈ [0,1)`。

**要证。** 对每一层 `tier` 与每一档 `i`，`P(rank = i) = w_i / Σw`。

**证明。**

1. **单调性。** 固定权重序列，`u ↦ roll = u·total` 严格增；逐项减去固定的 `w_j` 后，
   第一个变负的下标随 `u` 单调不减。故 `rank(u)` 是 `[0,1)` 上的阶梯函数，档 `i` 的
   原像是一个区间 `[t_i, t_{i+1})`（最后一档到 `1`）。
2. **门槛即累计份额。** 在实数算术下，`u·total ≥ w_1+…+w_i` 当且仅当
   `u ≥ (w_1+…+w_i)/total`，故 `t_i = (Σ_{j<i} w_j)/Σ_j w_j`，区间长度恰为 `w_i/Σw`。
3. **浮点误差有界。** 实际累计在 double 中完成：`total` 的求和误差 ≤ `(n−1)·u·|total|`
   （n=9，u=2⁻⁵³），`u·total` 与逐项相减各再引入 <1 ulp，门槛误差 ≤ 约 `1e-15` 绝对。
   二分在 double 上收敛到相邻两个可表示数，测得的区间宽度误差同样 ≤ 1 ulp（≈2.2e-16）。
   故 `|P̂(i) − w_i/Σw| ≤ 1e-12` 是留了三个数量级余量的界。
4. **覆盖率。** 对 32 层 × 9 档逐格测（QS2），另对「下限过滤」（QS3）与「气运加权」
   （QS5）各测一遍 —— 后两者的权重函数不同，但步骤 1~3 不变。

**边界（测量分辨率）。** 当 `w_i/Σw < 2⁻⁵³` 时，`t_i` 与 `t_{i+1}` 在 double 中可能相等，
区间测度塌成 0。这不是分布错误：QS2 只要求份额 ≥1e-12 的档「测度为正」，同时仍要求
绝对误差 ≤1e-12；更小的档由 QS1（权重恒正）兜住。实测第 1 层神品份额约 `1.3e-28`。

**旁证。** QS4 用真随机源固定种子抽 180,000 次，频率与份额偏差 ≤0.01 —— 它验证的是
「真实调用路径没有绕过权重」，不承担分布证明。

### 5.7 P7：事件效果的完备性与解释器代数

**完备性。** `EventEffect` 是 12 个成员的封闭联合（`src/types/index.ts:595-628`）。
`EFFECT_TYPE_TABLE` 用映射类型 `{ [K in EventEffect["type"]]: K }` 在编译期要求「联合里
每一支都有键」；新增第 13 种效果时它少一个键，`vue-tsc` 直接报错。运行时再把事件数据里
出现过的 `type` 与这张表的值比对，两个方向都要求相等。

**载荷定义域。** 对 857 条效果按类型分派逐条检查：数量为正有限（材料与丹药另要求整数）、
`stone` 档量非零、`lifespan` 恰好给 `years` 或 `pct` 之一、所有可选 id 都能被对应的
`*Def()` 解析；
`years` 只出现在境界带上界 ≤8 的事件里（界外的寿元是亿载量级，写死年数会被四舍五入成 0）。

**解释器代数。** `applyEffect` 对资源的写入都是「读当前值 → 加/减一笔 → 写回」的局部增量：
`material` 走 `addSmall`、`stone` 正走 `addStone`、`stone` 负走 `spendStone`（付不起返回
false 且不写）、`nothing` 返回 `null`。故 (a) 恒等元：`nothing` 与零增量不改变总账快照；
(b) 可加性：同一加性效果结算两次，第二段增量等于第一段；(c) 拒绝语义：负效果付不起时
`spendStone` 不动余额，解释器返回 `null` 并计入 skipped。三条都用真 Pinia 的
`resources.$state` 快照逐字段核对（EV4~EV6）。

### 5.8 P8：战斗结算的可观察不变量

**回合上界。** 主循环 `for (round = 1; round <= maxRounds; round += 1)`
（`combat.ts:688`），`rounds` 只在该循环体内赋值，且无论从哪个分支退出（一方气血归零、
循环耗尽）都满足 `1 ≤ rounds ≤ maxRounds`。`maxRounds = rules?.maxRounds ??
MAX_COMBAT_ROUNDS = 50`；`maxRounds=1` 时循环体至多执行一次，故 `rounds = 1`。

**终局分类。** 循环后三分支：敌死我活 → `win=true`；我死 → `win=false`；双方存活（回合
耗尽）→ `win=false`。三分支各自 push 一条 `win`/`lose`，且它是函数的最后一条日志，故
末条类型与 `win` 一致；胜局时 `p.hp ≠ 0` 且 `playerHpPct = clamp(ratio(hp,maxHp)) > 0`。

**血量百分比。** `hpPct` 先 `ratio` 再夹到 `[0,1]`（`combat.ts:216-217`），而 `subClamp`
保证气血非负；故每个日志条目的 `php`/`ehp` 都在 `[0,1]`。

**护盾与承伤。** `applyDamage` 中 `absorbed = min(shield, dmg)`、`remain = dmg − absorbed`、
`taken += dmg`，故 `shieldAbsorbed ≤ taken`；`pierceTaken` 只在 `bypassShield` 时累加同一
笔 `dmg`，故 ≤ `taken`；`biggestHitTaken` 是单笔与累计的 `gnMax`，同样 ≤ `taken`。
`gainShield` 把护盾夹到 `maxHp × shieldCapRatio`，且本作的护盾只来自开场、法宝与溢疗；
在本判据控制的场景（无法宝、无溢疗词条、无 perRounds）里护盾只可能来自开场，故整场
吸收量 ≤ 该上限；`capRatio=0` 时夹取结果为 0。

**治疗守恒。** `healSelf` 先按 `healMult` 缩放，再 `applied = min(maxHp − hp, amount)`，
故每次治疗量 ≤ 当时的缺失气血；而缺失气血 = 初始缺失 + 已损失气血 ≤ 初始缺失 + `taken`。
对「只有吸血这一条治疗来源」的受控场景，每次治疗还 ≤ `dmg × lifesteal`，累加后
`healed ≤ dealt × lifesteal × healMult`。两条界都在 42 场受控对局上全枚举核对。

### 5.9 P9：经济造价曲线的单调与夹取

**建筑造价。** `buildingCost = mulN(powN(2.3, level), costBase)`：`powN(2.3,·)` 随整数
level 严格上升（底数 >1），`mulN` 与正常数相乘保序，故 `level → cost` 严格上升；
`costBase` 只做标量乘法，故 `cost(k·base, lv) = k · cost(1, lv)`（GNum 归一化只改表示，
不改值；判据用相对误差 ≤1e-12 吸收 ulp）。顶到 `maxLevel ≤ 20` 时量级 ≈ `2.3^20 ≈ 1.1e7`，
乘 `costBase ≤ 300` 后仍 < 1e10，远离 double 上界。

**强化造价。** `upgradeCost.dust = ceil(BASE · 1.5^level · (1+0.3·rank) · f)`，
`stone = stoneByTier(tier,15) · (1+0.5·level) · f`，其中 `f = max(0.4, 1−discount)`：
level 使两个因子都严格增；rank 只进 dust 的线性项（故 dust 不降、stone 不变）；tier 只进
stone（故 stone 不降、dust 不变）；`f` 非增且被 0.4 夹住（discount ≥0.6 后恒定）。
逐维全枚举确认这些方向，并把「折扣 ≥0.6 后造价相同」钉成边界。

**功法进修。** `ceil(BASE · (1+0.6·rank) · 1.45^level)`：`1.45^level` 严格增且 ceiling
保序，rank 为线性非负因子，故为正整数且两维单调。

## 6. 反例与最小复现

除 CX-7 已修复外，其余反例均未修改产品源码；编号与 §3.10 对应。
**没有真反例被掩盖成绿**——CX-1 有明确证据，其余是设计边界，已在证明里写成前提。

### 6.1 CX-1：`gn` 的尾数不总在 `[1,10)`

- 最小输入：`999999999999999`（即 `10^15−1`）。
- 期望：尾数落在 `[1,10)`，即 `{m: 9.99999999999999, e: 14}`（同一数值的规范形）。
- 实际：`{m: 0.999999999999999, e: 15}`。
- 规模：`e ∈ [-300,300]`、`k=1..20` 的 12,020 个 `10^e·(1−k·ε)` 边界样本中 11,504 个命中。
- 影响：数值语义不变（`cmp` 与输入相等），`formatExact` 会重新 `gn()` 修正显示，抽样
  6,000 组算术结果未发现数值偏差；但 `add` 用「指数差」判断量级的前提被破坏，
  同一数值在 `add(a,b)` 与 `add(b,a)` 两条路径上可能给出不同表示。属**表示层反例**，
  低危。
- 复现：`bun run test -- src/core/formal/gnumLaws.spec.ts -t "C0"`（`gnumLaws` 的 C0
  用例保存了扫描与最小输入）。修复方向（未实施）：在 `normalize` 末尾补 `nm < 1` 的分支，
  把尾数乘 10、指数减 1。

### 6.2 CX-2：`gn` 不校验指数的有限性

- 最小输入：`{m:1,e:NaN}`。
- 期望：按「反序列化容错」归零。
- 实际：原样返回 `{m:1,e:NaN}`；`{m:1,e:Infinity}` 同理。
- 影响：JSON 无法表达 `NaN/Infinity`（序列化成 `null`，会被 `gn` 归零），故**不可由存档
  导入触发**；只影响手工构造或 `$patch` 的内存对象。`asPrice` 已单独校验 `e` 的有限性。
  属已知边界，未算缺陷。
- 复现：`bun run test -- src/core/formal/gnumLaws.spec.ts -t "C0b"`。

### 6.3 CX-3：`add` 不满足结合律

- 输入：`a=1`、`b=−1`、`c=1e-300`。
- `add(add(a,b),c) = 1e-300`；`add(a,add(b,c)) = 0`。
- 原因：指数差 >15 的项被刻意丢弃（`gnum.ts:10,62-63`）；`(a+b)=0` 后 `c` 成了唯一项，
  而 `b+c` 把 `c` 丢掉了。
- 判定：**设计如此**，`gnum.spec` 已守「量级悬殊时小数被忽略」。任何代数证明都必须把
  `add` 当作「截断加法」，不能直接套实数结合律。
- 复现：`bun run test -- src/core/formal/gnumLaws.spec.ts -t "C1"`。

### 6.4 CX-4：未规范化主项会破坏 `add` 的保序

- 输入：`a={m:1e20,e:0}`（即 `1e20`，未规范化）、`b=gn(1.23456789012345e17)`。
- 期望：结果不减小。
- 实际：指数差 `0−17 = −17 < −15`，`add` 直接返回 `b`，结果变成 `1.23e17`。
- 判定：`gn()` 的输出本应规范化（CX-1 只在边界上失守），产品读档路径会先过 `gn()`，
  故这是**前提不满足**，不是普通输入下的缺陷。
- 复现：`bun run test -- src/core/formal/gnumLaws.spec.ts -t "C2"`。

### 6.5 CX-5：修为需求不跨大境界单调

- 输入：`expRequirement(9,9)` 与 `expRequirement(10,0)`。
- 期望（错误外推）：下一境起点的需求 ≥ 上一境圆满。
- 实际：`1.570390938974648e14 > 4.38855268979439e13`，回落约 3.6 倍；在 8→9、9→10、…、
  19→20 共 12 个边界上都回落。
- 原因：`lateFrom=9` 后大境界复利从 `×19` 换成 `×3.4`，层内仍是 `×1.32^9≈12.1`；
  两条曲线在边界处不保证相接。既有 `progressionSim.spec` 只守「同一界域内**耗时**变慢」，
  不守需求本身，故这不是既有判据的漏项，而是需求曲线本身的形状。
- 判定：**设计边界/换挡**，不是本轮新发现的缺陷；任何审计若要断言「需求单调」，
  必须先限定同一大境界（§5.5 已按这个前提证明）。
- 复现：`bun run test -- src/core/formal/realmLadderLaws.spec.ts -t "C3"`。

### 6.6 CX-6：`toNum` 在 `e=-324` 下溢为 0

- 输入：`gn(Number.MIN_VALUE)`（`{m:5,e:-324}`）。
- 实际：`toNum` 返回 `0`（`Math.pow(10,-324)` 在 double 下溢成 0）。
- 判定：`toNum` 的注释写明「超出范围返回 Infinity，仅用于展示或小数值」，下溢一端返回 0
  与之一致；常规展示路径不会用到 `5e-324` 级的数。属边界登记，不是缺陷。
- 复现：`bun run test -- src/core/formal/gnumLaws.spec.ts -t "G23"`。

### 6.7 CX-7：卸下会把已装配件放回行囊，容量可被突破 1 格（真实可达，已修复）

- 步骤（真 store 路径，`stores/inventory.ts`）：

  ```text
  1. 拾取 1 件装备并 equip 到武器位   → bagItems.length = 0
  2. 再拾取 120 件（addEquipment）   → bagItems.length = 120，bagFull = true
  3. unequip("weapon")               → bagItems.length = 121
  ```

- 期望：任何时刻 `bagItems.length ≤ BAG_CAPACITY`（`bagFull`、市场与拾取判定都以此为前提）。

- 修复前：`bagItems.length = 121`；`InventoryView.vue:98` 直接算
  `BAG_CAPACITY - inventory.bagItems.length`，界面显示「121 / 120」与「余位 -1」。

- 根因：`unequip` 只改装配表，没有 `bagFull` 守卫；
  引擎的 `unassignSlot` 使该 uid 重新计入 `count`（`holding.ts:58,153`），容量检查只在
  `add` 发生。`SlotCandidatesDialog.vue` 与 `EquipmentDetailDialog.vue` 的卸下按钮也没有
  置灰。

- 影响：界面读数出现负余位；`bagFull` 仍为 true，拾取/购买仍被拦，故不会覆盖存档或造成
  数据丢失；属容量不变量破缺 + 显示缺陷。这是本轮唯一**真实可达**的产品反例（已修复）。

- 修复：`stores/inventory.ts:197-213` 的 `unequip` 先判 `bagFull`，满包返回 false 且
  不改装配表；`EquipmentDetailDialog.vue:321` 与 `SlotCandidatesDialog.vue:102` 两个卸下
  入口置灰并写出「行囊已满 · 尚差 1 格」；腾出一格后卸下，占位恰好回到 120。

- 回归：`bun run test -- src/core/formal/bagHoldingLaws.spec.ts`。
  `B5` 保留引擎层事实（持有层本身不拦，调用方必须守）；`B5b` 走真 Pinia store，断言
  满包时 `unequip` 返回 false、装备仍在身上，腾出一格后返回 true 且 `bagItems.length = 120`。

### 6.8 第二轮新模块：无新反例，两条边界登记

- 经济、事件效果、战斗状态、品质抽样四类共 23 条新不变量在有限域上全绿，**未发现反例**。
  也没有为了让检查变绿而放宽断言：低于测量分辨率的情况被单独写成边界，而不是把「测度为 0」
  从断言里删掉。
- **边界一（测量分辨率，非分布错误）**：double 只能分辨约 `2⁻⁵³ ≈ 1.11e-16` 的概率。
  第 1 层神品的真实份额约 `1.3e-28`，其区间测度必然塌成 0。QS2 因此按「份额 ≥1e-12 的档
  必须测到正概率 + 所有档绝对误差 ≤1e-12」陈述；证明与理由见 §5.6。
- **边界二（判据自己的口径，非产品缺陷）**：`src/data/events.ts:67` 的 `EVENTS` 在定义时就
  展开了 `...CHAIN_EVENTS`。把 `EVENTS`、`FORTUNE_EVENTS`、`CHAIN_EVENTS` 三者相加会把
  24 个奇缘阶段事件数两遍 —— 实测重复口径是 221 事件 / 496 选项 / 875 后果 / 971 条效果，
  去重后是 **197 / 433 / 788 / 857**。本清单采用后者；事件牌堆另用 `chainOfEvent` 把奇缘
  从普通池里滤掉（`eventEngine.ts:79`），两处口径本身是一致的。

## 7. 复现与证据

```text
cd /workspace/xian
bun run test -- src/core/formal
bun run type-check
```

实测结果：

```text
Test Files  9 passed (9)
```

第二轮交付时 `src/core/formal` 共 9 个 spec 文件：上一轮 5 个 + 本轮 4 个
（`economyLaws` / `eventEffectLaws` / `combatStateLaws` / `qualitySamplingLaws`）。
类型检查：`bun run type-check` 为 `exit=0`；报错列表里没有 `src/core/formal/` 的任何一行。

本轮改动的文件（范围证据）：

```text
$ git status --short src/core/formal docs/verification/invariants.md
 M docs/verification/invariants.md
?? src/core/formal/combatStateLaws.spec.ts
?? src/core/formal/economyLaws.spec.ts
?? src/core/formal/eventEffectLaws.spec.ts
?? src/core/formal/qualitySamplingLaws.spec.ts
```

全量 `git status --short` 里另有其他协作任务的改动（`docs/development.md`、
`docs/verification/performance.md`、`package.json`、`src/core/*.spec.ts`、`mortalGate.ts`
等），不属于本轮；本轮未修改任何既有产品源码、既有 spec、`package.json`、`vite.config.ts`
或 `src/core/formal/` 下上一轮的 5 个 spec。

另：`bun scripts/docs-check.mjs` 的 spec 计数文案（README / `docs/development.md`）会随
全仓新增判据文件漂移，属 Lead 维护范围；本轮按写作范围未改既有文档。

## 8. 未证与后续可做

- **U-1 已结清**：品质抽样分布改用逆 CDF 区间测度精确证明（§5.6，QS-1~QS-5），
  不再依赖统计抽样；剩余边界只有 `2⁻⁵³` 以下的测量分辨率（§6.8）。
- U-2 store 字段级往返：既有 `saveRoundTrip.spec` 已做端到端，本轮未重证每个字段；
  若要把「17 个持久化分片 × 每个字段」也纳入形式化清单，需要先抽出各 store 的 sanitize
  函数作为纯函数靶子 —— 它们目前是 17 个 store 内部的闭包（`src/stores/*.ts` 的
  `function sanitize`），无法在不改产品源码的前提下当纯函数调用；这是 U-2 未结清的
  具体原因，而不是「没做」。
- U-3 非整数指数误差界：`powN` 的非整数指数只有既有数值用例，没有可靠误差界；
  可从 `total = exp · log10(base)` 推出相对误差约 `ln10·|log10 结果|·ε`（随结果量级增长，
  不存在统一常数界），但需要一个高精度参考实现才能把界量化到可判定的形式 —— 本轮未做。
