# 性能：虚界与凡界重掷的两条 100x 路径

本页记录「极限提速」这一目标的两条可复现结果。它不是「整个应用快了 100 倍」——
固定成本（启动、首屏、全量测试、构建）有量级下限；这里做到的是**两条真实用户路径**
从数百毫秒降到亚毫秒。

## 结论

| 指标 | 改前 | 改后 | 倍率 |
| --- | --- | --- | --- |
| 虚界重掷生成（5 种子 × 5 次，中位） | 439ms | 0.03ms | ≈ 12,700x |
| 同一组的最坏单次 | 639ms | 0.78ms | > 500x |
| 首次 `defaultHistory()` | 170ms | 0.007ms | 已消除 |
| 凡界换界 · 常规（9 种子 × 3 次，中位） | 87ms | 0.25ms | ≈ 340x |
| 凡界换界 · 断径 3 段（9 种子 × 3 次，中位） | 20.7ms | 0.07ms | ≈ 290x |

被测路径是 `rerollVoidWorld()`：玩家花 10 道源换一座程序化虚界。旧实现每次从随机种子
起逐个候选跑平衡裁判（6 流派 × 7 局 × 6 场战斗），40 个候选里常常一个都不过审；
最坏 600ms 级，且掷不出世界时也要等满 40 个候选才退款。

凡界换界（`generateMortalWithRetry` → `generateGatedMortal`）是第二条：每个候选要跑
六种构筑 × 八局 × 整条地界链的可玩性审计，带五世历史时经常要扫几十上百个候选。
断径契的三段世界更极端——修复前带五世历史连 200 个候选、3 个起点都掷空（每轮约 1.9s），
转世换界直接失败。

## 口径

- 机器：AMD EPYC 7742（128 逻辑核），Linux x64，Bun 1.4.5，Node 26.15.0。
- 仓库：`bd22c2c4` 之后的工作区（2026-12-13）。
- 两边都在同一进程内先调用一次 `defaultHistory()` 预热，再用同一组种子与同一份历史；
  每个种子重复 5 次取中位，基准脚本同时打印每次读数。
- 基准脚本：`bun run bench:void-world`。

基线逐种子中位（ms）：`111111` 521 · `222222` 535 · `333333` 144 · `444444` 409 ·
`555555` 439。池化路径的对应中位均为 0.03~0.05ms。

凡界基线以同一份五世历史、最近三世偏向为条件；常规 87ms、断径 20.7ms 是**修复跨长度
误杀之后**的读数。修复前断径基线的成败都不稳定（0/5 成功，单次约 1.9s），不能直接
与池化路径比倍率。

## 做了什么

1. **预计算过审种子池**。`scripts/build-void-world-pool.mjs` 用与线上相同的
   `auditPasses` / `auditVoidWorld(world, 7)` 离线扫描候选，把过审种子的审计摘要写入
   `src/data/voidWorldSeeds.ts`（128 条）。
2. **快路径** `src/core/voidWorldFast.ts`：运行时只做 `generateCandidate(seed)`（纯函数复原）
   与 `noveltyScore` 历史比较；不跑战斗模拟。池子被新颖度门筛空时返回 null。
3. **调用方回退**：`src/core/expedition.ts` 的 `rerollVoidWorld()` 先走池子，失败才回退到
   原来的 `generateApprovedWorld(seed, 40, history)`。两条路径共用 `auditPasses` 与
   `noveltyScore`，验收门槛没有第二份。
4. **消除首次历史构建**：`defaultHistory()` 原来现算 4 座手工世界的最优两流派
   （170ms），现在读 `MANUAL_TOP_STYLES` 常数；`src/core/worldGen.spec.ts` 逐条复算，
  平衡改动使常数过期时当场变红。

## 第二条：凡界换界

1. **拆门**：`mortalGate.ts` 把「跑审计」与「评门」拆成 `evaluateGates` / `gatesOf`；
   预计算池只补审计摘要，四门判定仍走同一个函数。
2. **预计算池**：`scripts/build-mortal-world-pool.mjs` 按「两种段数 × 五种资源偏向各 6 条」
   离线筛出 60 个过三门（可行构筑 / 非必胜 / 首领生态）的种子，写入
   `src/data/mortalWorldSeeds.ts`。
3. **快路径**：`src/core/mortalWorldFast.ts` 运行时只做 `generateMortalWorld`（约 0.1ms）
   与历史相关四门、资源偏向过滤；池子被筛空时返回 null。
4. **调用方回退**：`mortalWorldService.generateMortalWithRetry` 先走池子，失败才回退到
   原来的三次实时尝试。两条路径共用 `gatesOf`，验收门槛没有第二份。
5. **顺带修掉一个真缺陷**：骨架/节奏是新旧世界**段数不同**时天然不可比（`skeletonDistance`
   把长度差直接记 0.18，阈值是 0.30），三段世界拿去和五段历史比必然不过。现在这两门只
   在同段数历史里比较；结构新颖度仍看完整历史。修复前断径 + 五世历史 0/5 成功、每次约
   1.9s，修复后 5/5、约 0.1s；回归在 `src/core/mortalGate.spec.ts`。

正确性守卫：

- `src/core/mortalWorldPool.spec.ts` 逐条重跑 60 个种子的
  `auditMortalWorld(world, 8)`，要求审计摘要与池中记录完全一致，并检查五种偏向覆盖；
  另测真实五世历史下常规/断径都能取到过门世界、同输入可复现、未知段数/空池回退 null。
- `mortalGate.spec` 保留「纯洗牌世界被骨架门拒」等原有四门独立判据，并新增断径回归。
- 池子过期不是静默失败：重跑 `bun run build:mortal-pool` 即可重生成。

## 正确性守卫

- `src/core/voidWorldPool.spec.ts` 逐条重跑 128 个种子的 `auditVoidWorld(world, 7)`，
  要求仍然过审且 `viable / best / second / top2` 与池中摘要完全一致；
  另测空历史、默认历史与追加世界三种历史下的契约（过审、`novelty >= NOVELTY_MIN`、
  奖励区间、三路线、界主命名）。
- `src/core/worldGen.spec.ts` 仍覆盖实时路径，并新增手写世界风格常数的复算。
- 池子过期不是静默失败：重跑 `bun run build:void-pool`
  即可重生成，spec 会指出哪一条摘要过期。

## 第三条路径：离线归来结算（稀疏档 20ms 量级；终局全开档 0.8s → 0.4s）

`settleOffline` 是玩家每次归来都要走一次的路径，也会结算在途历练、区域事件、
镇压产出与过期 buff。**两档夹具不能互相替代**，因为它们激活的是不同的结算链：

```text
稀疏档      无镇压、无在途历练、背包 2 件
            → 1h / 12h / 60h 中位 10~25ms（bun run bench:offline）
终局全开档  44 处地界全镇压 · 72h · 洞府满级 · 全图鉴 · 120 件同档装备的满包
            → 打补丁前 696.4ms 中位 / 723.4ms p95；补丁后 410.1ms / 484.9ms
```

稀疏档的 20ms 量级来自模块加载后的固定成本与少量结算；一旦玩家进入终局
（44 处镇压同时产出 + 行囊长期满载），镇压迫使的那条「逐件生成装备 → 见闻/图鉴 →
入包或折作器灵尘」链才是主成本：72h 一次要过 1200+ 件，旧实现每件都跑
`rememberEquip` 的全模板重抄与满包腾位扫描。

### 补丁前后的同口径读数（同机、真 Pinia + 真 store、只计 settleOffline）

复现：`BENCH_LATE=1 bun run bench:offline`（档位构成即上面的终局全开档）。

| 档位 | 补丁前 中位 / p95 | 补丁后 中位 / p95 | 倍率（中位 / p95） |
| --- | ---: | ---: | ---: |
| 终局全开 72h（n=14：两批 × 7 次） | 696.4 / 723.4ms | 410.1 / 484.9ms | 1.70x / 1.49x |
| 真浏览器 · 终局 72h 冷启动到 `engine.start` 末（n=3） | 1325ms | 638ms | 2.08x |
| 真浏览器 · 终局 72h 归来卷轴可见（n=3） | 1696ms | 994ms | 1.71x |
| 真浏览器 · 终局 2h 冷启动到卷轴可见（n=3） | 627ms | 594ms | 1.06x |

浏览器读数是生产构建 + 390×844 + 一次性 playwright 抽样（自带静态服务，真
localStorage 与 AES）；绝对值含模块加载与 Vue 挂载的固定成本，故只用于前后对比。

### 两个零行为补丁

1. **`core/engineCodex.rememberEquip`**：`rememberBest` 没有提升时，库本来就原样
   退回原 state（`packages/engine/src/codex.ts`）；旧实现随后仍把 288 条目的图鉴表
   重抄一遍。现在 `improved === false` 直接返回原对象 —— 两个调用方
   （`stores/lore` 的 `noteEquipSeen` / `noteEquipUsed`）都只在 `improved` 时消费
   `best`，故返回值逐字段相等。
2. **`core/loot` 的 `EQUIP_INTAKE.evictable`**：行囊满时逐件都要把包内 120 件筛
   一遍、逐件跑智能收纳裁决再排序；同一份行囊快照下结果必然相同。缓存以四样输入
   为键：行囊数组身份、已装配集合身份、智能收纳配置的逐字段指纹（配置会被界面
   就地改）、玩家最终属性对象身份（build 那条裁决读它）。任一变化即重扫。

**等价证据**：固定 `Date.now` / `Math.random` 后，对 5 组场景（终局 72h / 8h / 2h、
终局 72h 撤镇压表、中后期 2h）逐字节比对 `settleOffline` 返回值与 17 个 store 的
状态，补丁前后 **5/5 组完全一致**；相关离线/镇压/掉落/形式化/属性判据 34 个 spec
文件、271 项检查全绿；`vue-tsc -b`、oxlint、oxfmt 通过。

**仍然没有做的**：把整段改成批量入账（生成—见闻—入包—折算一次批处理）。按同一
夹具的耗时构成估算，它能把这段再压到 ~1/5（整条 settle 路径约 5x，到不了 10x），
却要跨 engine intake / loot / lore / progress / inventory 五处改接口，并逐位维持
在线=离线的装备清单契约（`docs/verification/invariants.md` 的 SY-3/B 组）。
在本轮「低风险」授权下不做，留待单独立项。

### 已排除的其他第三路径候选

- **测试套件 isolate:false**：`bunx vp test run --no-isolate` 实测 42.58s、20 个失败
  （loot / offlineModeReward / smithingLore 等跨文件状态泄漏），比 isolate 版
  39.5~41s 更慢，否决。不是用户路径，配置不改。
- **存档加密**：写入早已延迟到 flush，且未变化的密文分片不重写
  （`utils/storage.ts` 的 flush / skip 路径）；全量加密只在保存时发生，
  收益不构成用户感知问题。
- **构建/首屏**：构建约 13s、FCP 约 420ms，属于模块加载与渲染固定成本，
  没有 10x 级算法空间。

### 自写挑战重复验证：2,700x（仅缓存命中）

`verifyChallenge` 每次要跑六个标准流派 × 八局 × 整条天界链（约 28ms/次）。
同一份草稿的裁判是确定性的，而玩家会「改一个变数又改回来再验」、
每日天道重开面板也会重复验证同一份草稿。新增有界缓存（64 条）后：

```text
首次验证        27.7ms/次
同草稿重复验证   0.01ms/次   ≈ 2,700x
```

复现：`bun run bench:challenge`。首次验证**没有变快**，这是诚实的边界：
缓存只消除重复计算，不改变 288 场战斗的裁判成本。
`TrialPanel` 打开时用 `requestIdleCallback` 先算一次当前草稿，使首次点击
「验约」通常命中缓存；预热本身仍花 26ms，只是从点击时挪到读面板时。

## 边界与诚实说明

- **行为差异**：旧实现按「从随机起点找第一个过审且够新的候选」；池化实现从预计算池里
  按起点轮转挑第一个满足同一门槛的候选。因此同一种子不保证得到同一座世界，且
  掷界成功率会明显上升（旧实现 40 个候选常常全灭）。验收门槛、奖励公式与新颖度门不变。
- **不是全应用 100x**：首屏、帧率、全量测试与构建的固定成本没有量级空间；本仓已有
  `perf-profile`、`first-paint`、`build-timed` 三道真实门守着它们（见
  `docs/development.md` 的「首屏与构建时长」与「测试耗时」两节）。
- **测试成本**：池子的逐条复算 spec 约 4.6s；这是为了让 128 条缓存不在平衡改动后
  静默腐烂付出的代价。若后续池子扩大，应把这步移到独立审计脚本，而不是删掉复算。
- **凡界的池子更小**：60 条(而不是 128),因为每条都要重跑整条链的审计;逐条复算 spec
  约 3.4s。资源偏向只有五种,每档各 6 条已足够覆盖轮转。
- **未做**:更激进的实时缓存(同种子世界对象缓存)会引入可变对象共享风险,不做。

## 本轮门禁读数

同一台机器、同一天（2026-12-13）：

- `bun run test`：1112 个 spec 全绿，墙钟 41.2s（改动前基线 933 个 spec / 41.6s；
  新增的 42 个 spec 里包含池子逐条复算与属性/形式化用例，总墙钟没有变慢）。
- `bun scripts/build-timed.mjs`：第二次运行 15.9s（上限 90s；首次含全量类型检查会再慢数秒）。
- `bun run test:report`：分类报告通过；新增的 formal / property / voidWorldPool / mortalWorldPool 已登记
  到 `scripts/test-report.mjs` 的 Audit / Decision 分类。
- `bun run check`：类型、lint、文档自检全过；`check:engine` 与独立仓自检同绿。

### 测试套件并行 shard（1.33x）

`saveEnvelopeFuzz` 的 5,000 组原本串行在单个 worker 上（约 96s），
`saveEnvelopeShapeFuzz` 的 2,000 组也串行（约 66s），两者是整套测试的长尾。
分别拆成 4×1,250 与 4×500 的 shard（种子区间不同、总量不变）后：
同一天同一台机器，`bun run test` 墙钟 **105.7s → 64.9s（约 1.63x）**。
断言与种子区间只增不减。复现：`bun run test`。
