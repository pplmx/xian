# 性能：虚界重掷的 100x 路径

本页记录「极限提速」这一目标的第一条可复现结果。它不是「整个应用快了 100 倍」——
固定成本（启动、首屏、全量测试、构建）有量级下限；这里做到的是**一条真实用户路径**
从数百毫秒降到亚毫秒。

## 结论

| 指标 | 改前 | 改后 | 倍率 |
| --- | --- | --- | --- |
| 虚界重掷生成（5 种子 × 5 次，中位） | 439ms | 0.03ms | ≈ 12,700x |
| 同一组的最坏单次 | 639ms | 0.78ms | > 500x |
| 首次 `defaultHistory()` | 170ms | 0.007ms | 已消除 |

被测路径是 `rerollVoidWorld()`：玩家花 10 道源换一座程序化虚界。旧实现每次从随机种子
起逐个候选跑平衡裁判（6 流派 × 7 局 × 6 场战斗），40 个候选里常常一个都不过审；
最坏 600ms 级，且掷不出世界时也要等满 40 个候选才退款。

## 口径

- 机器：AMD EPYC 7742（128 逻辑核），Linux x64，Bun 1.4.5，Node 26.15.0。
- 仓库：`bd22c2c4` 之后的工作区（2026-12-13）。
- 两边都在同一进程内先调用一次 `defaultHistory()` 预热，再用同一组种子与同一份历史；
  每个种子重复 5 次取中位，基准脚本同时打印每次读数。
- 基准脚本：`bun run bench:void-world`。

基线逐种子中位（ms）：`111111` 521 · `222222` 535 · `333333` 144 · `444444` 409 ·
`555555` 439。池化路径的对应中位均为 0.03~0.05ms。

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

## 正确性守卫

- `src/core/voidWorldPool.spec.ts` 逐条重跑 128 个种子的 `auditVoidWorld(world, 7)`，
  要求仍然过审且 `viable / best / second / top2` 与池中摘要完全一致；
  另测空历史、默认历史与追加世界三种历史下的契约（过审、`novelty >= NOVELTY_MIN`、
  奖励区间、三路线、界主命名）。
- `src/core/worldGen.spec.ts` 仍覆盖实时路径，并新增手写世界风格常数的复算。
- 池子过期不是静默失败：重跑 `bun run build:void-pool`
  即可重生成，spec 会指出哪一条摘要过期。

## 边界与诚实说明

- **行为差异**：旧实现按「从随机起点找第一个过审且够新的候选」；池化实现从预计算池里
  按起点轮转挑第一个满足同一门槛的候选。因此同一种子不保证得到同一座世界，且
  掷界成功率会明显上升（旧实现 40 个候选常常全灭）。验收门槛、奖励公式与新颖度门不变。
- **不是全应用 100x**：首屏、帧率、全量测试与构建的固定成本没有量级空间；本仓已有
  `perf-profile`、`first-paint`、`build-timed` 三道真实门守着它们（见
  `docs/development.md` 的「首屏与构建时长」与「测试耗时」两节）。
- **测试成本**：池子的逐条复算 spec 约 4.6s；这是为了让 128 条缓存不在平衡改动后
  静默腐烂付出的代价。若后续池子扩大，应把这步移到独立审计脚本，而不是删掉复算。
- **未做**：凡界重掷（`generateApprovedMortal`，约 85ms/次）与转世路径可用同样的
  预计算池思路；本轮先落地虚界这一条，避免同时改两套生成器。

## 本轮门禁读数

同一台机器、同一天（2026-12-13）：

- `bun run test`：950 个 spec 全绿，墙钟 41.0s（改动前基线 933 个 spec / 41.6s；
  新增的 17 个 spec 里包含池子逐条复算与属性/形式化用例，总墙钟没有变慢）。
- `bun scripts/build-timed.mjs`：第二次运行 15.1s（上限 90s；首次含全量类型检查为 22s）。
- `bun run test:report`：分类报告通过；新增的 formal / property / voidWorldPool 已登记
  到 `scripts/test-report.mjs` 的 Audit / Decision 分类。
- `bun run check`：类型、lint、文档自检全过；`check:engine` 与独立仓自检同绿。
