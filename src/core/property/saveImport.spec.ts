/**
 * 存档导入 · 两条路必须说同一句话;清不干净就不许盖写。
 *
 * ## 历史缺陷
 *
 * ① `85857b50`「导入确认框不再给必败的『用这份替换』」
 *    确认框里的底细(`inspectImportText`)与真正导入(`importSaveText`)各写了一套判据:
 *    前者只查 `version` / `exportedAt`,后者还要求本作标识与 data.player/data.game。
 *    一份 `{game:"other", version:1, exportedAt:1}` 会被展示成
 *    「无名散修 · 炼气一层」+ 可点的替换按钮,点下去才说「并非《玄枢录》的存档文件」。
 *
 * ② `1b033f72`「导入失败不许留下混合档」
 *    个别 WebView 的 `removeItem` 会静默失效:旧档没清干净就继续逐个写新分片,
 *    结果留下「新角色 + 旧背包」的混合档,而导入还回报成功。
 *
 * 属性一:凡确认框认为「可以替换」(非版本过高、非缺关键片),导入校验就必须放行;
 * 反之校验通过时确认框必须能摊出底细。
 * 属性二:清档删不掉时,导入必须报错,且旧档逐键原样保留。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { importRejectReason, importSaveText, inspectImportText } from "../save";
import { dropPendingWrites, PERSISTED_STORES, storageKey } from "@/utils/storage";
import { assertProperty, bool, int, pick, shrinkNumbers } from "@/test/propertyHarness";

const GAME_IDS = ["xuanshu", "yunyin-xiuxian", "other", undefined] as const;
const VERSIONS = [1, 2, 3, "x", undefined] as const;

interface Draft {
  game: string | undefined;
  version: number | string | undefined;
  exportedAt: number | string | undefined;
  shards: number;
  validShards: boolean;
}

function draftToText(d: Draft): string {
  const data: Record<string, unknown> = {};
  if (d.validShards) {
    data.game = { started: true, lastActiveAt: 1 };
    data.player = { name: "探针", major: 3, sub: 1 };
  } else if (d.shards === 1) {
    data.game = { started: true };
  } else if (d.shards === 2) {
    data.player = { major: 3 };
  } else {
    data.resources = "坏片";
  }
  return JSON.stringify({
    game: d.game,
    version: d.version,
    exportedAt: d.exportedAt,
    data,
  });
}

describe("导入 · 确认框与导入路径同源", () => {
  it("随机信封:确认框可替换 ⇒ 校验必须放行;校验放行 ⇒ 确认框必须摊得出底细", () => {
    expect(() =>
      assertProperty<Draft>({
        name: "inspectImportText 与 importRejectReason 同源",
        runs: 120,
        gen: (rng) => ({
          game: pick(rng, GAME_IDS),
          version: pick(rng, VERSIONS),
          /*
           * 真实导出一定带数字 exportedAt(exportSaveSnapshot 写 Date.now())。
           * 这里不生成字符串:导入校验不查 exportedAt,而确认框要求它是数字 ——
           * 那是另一处口径差(见交付报告的疑点),不是本条要判的历史缺陷。
           */
          exportedAt: int(rng, 0, 1_000_000_000),
          shards: int(rng, 0, 3),
          validShards: bool(rng),
        }),
        check: (draft) => {
          const text = draftToText(draft);
          const info = inspectImportText(text);
          const reject = importRejectReason(text);
          // ① 确认框说可替换(非 tooNew、非缺关键片) → 导入不能必败
          if (info && !info.tooNew && !info.missingCritical && reject !== null) {
            return (
              `确认框给出了可替换的底细(${info.name} · ${info.realmLabel}),` +
              `而导入校验拒绝:${reject} —— 玩家点下去必然失败`
            );
          }
          // ② 导入校验通过 → 确认框必须能摊出「这是谁的档」
          if (reject === null && info === null) {
            return `导入校验放行,确认框却返回 null —— 玩家看不到这份档的底细`;
          }
          return null;
        },
        shrink: (input, stillFails) => shrinkNumbers(input, ["shards", "version"], stillFails),
      }),
    ).not.toThrow();
  });
});

describe("导入 · 旧档清不干净时不许盖写", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    dropPendingWrites();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    dropPendingWrites();
  });

  it("随机旧档 + 随机的一批分片:removeItem 静默失效时,导入报错且旧档逐键不变", () => {
    expect(() =>
      assertProperty<{ seed: number }>({
        name: "导入清档失败必须回滚",
        runs: 12,
        gen: (rng) => ({ seed: int(rng, 1, 1_000_000) }),
        check: ({ seed }) => {
          let s = seed >>> 0;
          const rand = (): number => {
            s = (s * 1664525 + 1013904223) >>> 0;
            return s / 4294967296;
          };
          const writes = new Map<string, string>();
          const all = PERSISTED_STORES.map((id) => storageKey(id));
          const oldKeys = all.filter(() => rand() < 0.6);
          // 至少要有 game / player 两片,否则「旧档还在不在」看不出差别
          for (const required of ["game", "player"]) {
            const key = storageKey(required);
            if (!oldKeys.includes(key)) oldKeys.push(key);
          }
          for (const key of oldKeys) writes.set(key, `OLD:${key}:${Math.floor(rand() * 1e9)}`);
          const before = new Map(writes);
          vi.stubGlobal("localStorage", {
            getItem: (k: string) => writes.get(k) ?? null,
            setItem: (k: string, v: string) => void writes.set(k, v),
            // 个别 WebView:静默不删,调用不抛错
            removeItem: () => undefined,
            clear: () => writes.clear(),
            key: () => null,
            length: 0,
          });
          const err = importSaveText(
            JSON.stringify({
              game: "xuanshu",
              version: 2,
              exportedAt: 1,
              data: {
                game: { started: true, lastActiveAt: 1 },
                player: { name: "新角色", major: 7 },
                resources: { spiritStone: { m: 1, e: 4 } },
              },
            }),
          );
          if (err === null) {
            return `removeItem 静默失效时导入仍回报成功 —— 玩家会得到混合档`; // 旧实现
          }
          for (const [key, value] of before) {
            if (writes.get(key) !== value) {
              const name = key.replace(/^.*\./, "");
              return `清档失败后旧分片 ${name} 被改写:${value} → ${String(writes.get(key))}`;
            }
          }
          for (const key of writes.keys()) {
            if (!before.has(key)) return `清档失败后仍写入了新分片 ${key}`;
          }
          expect(err).toContain("原存档");
          return null;
        },
      }),
    ).not.toThrow();
  });
});
