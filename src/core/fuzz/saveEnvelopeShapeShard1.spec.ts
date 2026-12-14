/*
 * 形状 fuzz 的第 1 个并行 shard —— 见 `saveEnvelopeShapeFuzz.spec.ts` 的说明。
 */
process.env.SHAPE_SHARDS = "4";
process.env.SHAPE_SHARD = "1";
await import("./saveEnvelopeShapeFuzz.spec");
delete process.env.SHAPE_SHARDS;
delete process.env.SHAPE_SHARD;
