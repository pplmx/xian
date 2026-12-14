/*
 * 整档 fuzz 的第 1 个并行 shard —— 见 `saveEnvelopeFuzz.spec.ts` 顶部的说明。
 * 设置 env 后动态 import 主 spec：模块求值时读取 shard 参数，注册完测试即还原 env，
 * 避免污染同一 worker 里后续的 spec。
 */
process.env.FUZZ_SHARDS = "4";
process.env.FUZZ_SHARD = "1";
await import("./saveEnvelopeFuzz.spec");
delete process.env.FUZZ_SHARDS;
delete process.env.FUZZ_SHARD;
