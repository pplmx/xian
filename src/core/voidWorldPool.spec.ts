/**
 * 虚界预计算池的复算判据。
 *
 * 池子把 6 流派 × 7 局 × 6 场战斗的审计搬到离线,必须回答两个问题:
 *   ① 池里的每条种子今天仍然过审吗(平衡改动会让缓存过期);
 *   ② 快路径产出的世界是否仍满足新颖度与结构契约。
 *
 * 第 ① 条逐条重跑 `auditVoidWorld(world, 7)` —— 池子只有 128 条,单次约 1.8s,
 * 比让玩家在点击时等 570ms 更划算,也比「相信生成时那一次」更难腐烂。
 */
import { describe, expect, it } from "vite-plus/test";
import { CELESTIAL_WORLDS } from "@/data/endgame";
import { VOID_WORLD_SEEDS } from "@/data/voidWorldSeeds";
import {
  auditPasses,
  auditVoidWorld,
  defaultHistory,
  generateCandidate,
  NOVELTY_MIN,
  VOID_AUDIT_RUNS,
  type GeneratedWorld,
} from "./worldGen";
import { generatePooledWorld } from "./voidWorldFast";

function expectWorldContract(generated: GeneratedWorld, label: string): void {
  const { world, audit, novelty } = generated;
  expect(auditPasses(audit), `${label} 平衡裁判不过`).toBe(true);
  expect(novelty, `${label} 新颖度不足`).toBeGreaterThanOrEqual(NOVELTY_MIN);
  expect(world.rewardDaoSource).toBeGreaterThanOrEqual(55);
  expect(world.rewardDaoSource).toBeLessThanOrEqual(100);
  expect(world.rules).toBeTruthy();
  expect(world.routes.length).toBe(3);
  expect(world.guardian.name.endsWith("之主")).toBe(true);
  expect(world.desc.includes("之界")).toBe(true);
}

describe("虚界预计算种子池", () => {
  it("池子有足够规模且种子不重复", () => {
    expect(VOID_WORLD_SEEDS.length).toBeGreaterThanOrEqual(96);
    const seeds = VOID_WORLD_SEEDS.map((e) => e[0]);
    expect(new Set(seeds).size, "种子池里出现了重复种子").toBe(seeds.length);
  });

  it("每一条种子今天重跑审计仍然过审,且摘要与池中记录一致", { timeout: 30000 }, () => {
    for (const entry of VOID_WORLD_SEEDS) {
      const world = generateCandidate(entry[0]);
      expect(world, `种子 ${entry[0]} 已生成不出候选世界`).not.toBeNull();
      const audit = auditVoidWorld(world!, VOID_AUDIT_RUNS);
      expect(
        auditPasses(audit),
        `种子 ${entry[0]} 已不过审:best=${audit.best} second=${audit.second} viable=${audit.viable}`,
      ).toBe(true);
      expect(audit.viable, `种子 ${entry[0]} 的 viable 摘要过期`).toBe(entry[1]);
      expect(audit.best, `种子 ${entry[0]} 的 best 摘要过期`).toBe(entry[2] / VOID_AUDIT_RUNS);
      expect(audit.second, `种子 ${entry[0]} 的 second 摘要过期`).toBe(entry[3] / VOID_AUDIT_RUNS);
      expect(
        audit.rates.slice(0, 2).map((r) => r.name),
        `种子 ${entry[0]} 的 top2 摘要过期`,
      ).toEqual([entry[4], entry[5]]);
    }
  });

  it("快路径对空历史与默认历史都返回满足契约的世界", () => {
    const histories = [
      [],
      defaultHistory(),
      [...defaultHistory(), { world: CELESTIAL_WORLDS[0]! }],
    ];
    for (const history of histories) {
      for (const seed of [1, 7919, 999983, 123456789]) {
        const generated = generatePooledWorld(seed, history);
        expect(generated, `seed=${seed} 在池子被新颖度筛空`).not.toBeNull();
        expectWorldContract(generated!, `seed=${seed}`);
      }
    }
  });

  it("同种子同历史结果可复现", () => {
    const history = defaultHistory();
    const a = generatePooledWorld(424242, history);
    const b = generatePooledWorld(424242, history);
    expect(a?.world.name).toBe(b?.world.name);
    expect(a?.world.desc).toBe(b?.world.desc);
    expect(a?.world.rewardDaoSource).toBe(b?.world.rewardDaoSource);
    expect(a?.novelty).toBe(b?.novelty);
  });

  it("空池子返回 null,由调用方退回实时审计", () => {
    expect(generatePooledWorld(1, [], [])).toBeNull();
  });

  it("坏种子(NaN / Infinity / 负数)不抛异常,仍能取到世界", () => {
    for (const seed of [Number.NaN, Number.POSITIVE_INFINITY, -7919]) {
      const generated = generatePooledWorld(seed, defaultHistory());
      expect(generated, `seed=${String(seed)} 取不到世界`).not.toBeNull();
      expectWorldContract(generated!, `seed=${String(seed)}`);
    }
  });
});
