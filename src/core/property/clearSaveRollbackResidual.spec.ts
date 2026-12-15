/**
 * D4 属性化：清档要么把本作键域清干净，要么把磁盘逐键还原成调用前。
 *
 * 输入：随机本作分片（0..5）+ 同源他站键（0..3）+ 随机失败键集合；
 * 判据：clearAllSave() 为 true ⇒ 本作键全无、他站键原样；
 *       false ⇒ 本作键（含被删到一半的）逐键等于调用前、他站键原样。
 * 旧实现（只在失败时报 false、已删分片不恢复）会在失败分支违反「逐键等于调用前」。
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { clearAllSave, dropPendingWrites, storageKey } from "@/utils/storage";

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SAVED = ["game", "player", "resources", "quests", "endgame"] as const;

describe("D4 属性 · 清档失败必须逐键回滚", () => {
  afterEach(() => {
    dropPendingWrites();
    vi.unstubAllGlobals();
  });

  it("随机分片 × 随机失败键 × 400 组：成功清空，失败回到调用前", () => {
    const rng = mulberry32(20261215);
    let ok = 0;
    let failed = 0;
    for (let i = 0; i < 400; i += 1) {
      dropPendingWrites();
      const disk = new Map<string, string>();
      const owned: string[] = [];
      for (const id of SAVED) {
        if (rng() < 0.55) {
          const key = storageKey(id);
          owned.push(key);
          disk.set(key, `{"id":"${id}","v":${i}}`);
        }
      }
      const external = new Map<string, string>();
      for (let e = 0; e < 3; e += 1) {
        if (rng() < 0.5) {
          const key = `blog.${e}`;
          external.set(key, `external-${i}-${e}`);
          disk.set(key, external.get(key)!);
        }
      }
      const fail = new Set<string>();
      for (const key of owned) if (rng() < 0.35) fail.add(key);
      const before = new Map(disk);
      vi.stubGlobal("localStorage", {
        getItem: (k: string) => disk.get(k) ?? null,
        setItem: (k: string, v: string) => void disk.set(k, v),
        removeItem: (k: string) => {
          if (fail.has(k)) throw new Error("denied");
          disk.delete(k);
        },
        key: (idx: number) => [...disk.keys()][idx] ?? null,
        get length() {
          return disk.size;
        },
        clear: () => disk.clear(),
      });
      const result = clearAllSave();
      for (const [key, value] of external) {
        expect(disk.get(key), `第 ${i} 组误伤同源他站键 ${key}`).toBe(value);
      }
      if (result) {
        ok += 1;
        for (const key of owned) expect(disk.has(key), `第 ${i} 组报成功但仍有 ${key}`).toBe(false);
      } else {
        failed += 1;
        const after = [...disk.keys()].sort();
        expect(after, `第 ${i} 组报失败但磁盘不是调用前的样子`).toEqual([...before.keys()].sort());
        for (const [key, value] of before) {
          expect(disk.get(key), `第 ${i} 组 ${key} 未还原`).toBe(value);
        }
      }
    }
    expect(ok, "随机域里没有成功清档样本").toBeGreaterThan(40);
    expect(failed, "随机域里没有失败回滚样本").toBeGreaterThan(40);
    expect(ok + failed).toBe(400);
  });
});
