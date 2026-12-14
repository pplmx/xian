/**
 * 收徒门庭 · 弟子 uid 必须唯一（B73 属性化）
 *
 * ## 历史缺陷（commit 80c71bdd，第三十五批登记、第三十六批修）
 *
 * ```text
 * stores/apprentice.ts 的 sanitize 只看形状：同 uid 两行原样保留
 *   dispatch(uid) 用 find 认人 → 只命中第一位，第二位永远派不出去
 *   界面两行共用 :key="a.uid" → 两张卡挤在同一个 key 上
 * ```
 *
 * 修复按 uid 去重、保留首条；缺 uid 的位补一个新号且不与已收 uid 相撞。
 * **同 archId 不去重**：uid 不同就是两份独立家业，修形不替玩家删。
 *
 * ## 旧实现红点
 *
 * 每组输入都带一对同 uid（`dup`）的坏档行：旧实现两条都保留 —— 追平
 * 「保留首条」的 archId 序列当场不等，uid 唯一性与「人人派得动」也随之红。
 * 保留首条、同原型不同 uid 保留、缺 uid 补号、修形幂等与等级/羁绊域都是守卫面。
 *
 * ## 输入空间
 *
 * - 固定的一对 `dup`（两条同 uid，原型不同）保证每个输入都能踩到 B73；
 * - 额外的 0~4 行随机：原型、uid 形状（独立号 / 缺 uid / 再来一个 dup）、
 *   等级与羁绊（含越界值，交给 clamp）；
 * - 真 store：`resetPinia()` 后直接塞 `apprentices`，再调 `sanitize()`。
 *
 * 固定种子由 `assertProperty` 从属性名派生；收缩向「额外行更少、字段更小」走。
 */
import { describe, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { APPRENTICES, APPRENTICE_MAX_LEVEL } from "@/data/apprentices";
import { useApprenticeStore } from "@/stores/apprentice";
import { assertProperty, int } from "@/test/propertyHarness";

interface ExtraRow {
  arch: number;
  /** 0 = 独立 uid；1 = 缺 uid；2 = 又一个 dup */
  uidMode: number;
  level: number;
  bond: number;
}

interface B73Input {
  /** 固定那对同 uid 行里第一条的原型下标 */
  dupArch: number;
  extras: ExtraRow[];
}

/** 生成一行坏档；uid 由行号与形状决定，同一输入每次一样 */
function uidOf(index: number, uidMode: number): string {
  if (uidMode === 2) return "dup";
  if (uidMode === 1) return "";
  return `u${index}`;
}

describe("B73 · 门庭坏档的重复 uid 必须收成唯一", () => {
  it("同 uid 只留首条：uid 唯一、每条都派得动、同原型不同 uid 不删", () => {
    expect(() =>
      assertProperty<B73Input>({
        name: "弟子队列按 uid 去重",
        runs: 20,
        gen: (rng) => {
          const extras: ExtraRow[] = [];
          const count = int(rng, 0, 4);
          for (let i = 0; i < count; i += 1) {
            extras.push({
              arch: int(rng, 0, APPRENTICES.length - 1),
              uidMode: int(rng, 0, 2),
              level: int(rng, 0, APPRENTICE_MAX_LEVEL + 3),
              bond: int(rng, 0, 40),
            });
          }
          return { dupArch: int(rng, 0, APPRENTICES.length - 1), extras };
        },
        check: ({ dupArch, extras }) => {
          if (APPRENTICES.length < 2) return "弟子原型不足两条 —— 判据空转";
          const archOf = (index: number): string => APPRENTICES[index % APPRENTICES.length]!.id;
          const rows = [
            { uid: "dup", archId: archOf(dupArch), level: 1, bond: 0, task: null },
            {
              uid: "dup",
              archId: archOf(dupArch + 1),
              level: 2,
              bond: 0,
              task: null,
            },
            ...extras.map((row, i) => ({
              uid: uidOf(i, row.uidMode),
              archId: archOf(row.arch),
              level: row.level,
              bond: row.bond,
              task: null,
            })),
          ];

          const rowUids = ["dup", "dup", ...extras.map((row, i) => uidOf(i, row.uidMode))];
          // 期望的 archId 序列：同 uid 只留首条；缺 uid 行会被补号，故都保留
          const seen = new Set<string>();
          const expectedArchs: string[] = [];
          for (let i = 0; i < rows.length; i += 1) {
            const uid = rowUids[i]!;
            if (uid && seen.has(uid)) continue;
            if (uid) seen.add(uid);
            expectedArchs.push(rows[i]!.archId);
          }

          resetPinia();
          const store = useApprenticeStore();
          store.apprentices = rows as never;
          store.sanitize();
          const kept = store.apprentices;

          const archs = kept.map((a) => a.archId);
          if (archs.join(",") !== expectedArchs.join(",")) {
            return (
              `修形后的门庭不是「同 uid 留首条」：期望 [${expectedArchs.join(", ")}]，` +
              `实际 [${archs.join(", ")}]`
            );
          }
          const uids = kept.map((a) => a.uid);
          if (uids.some((uid) => typeof uid !== "string" || !uid)) {
            return "修形后仍有缺 uid 的弟子 —— 那一行没有可派入口";
          }
          if (new Set(uids).size !== uids.length) {
            return `修形后 uid 仍不唯一：[${uids.join(", ")}] —— dispatch 只会命中第一位`;
          }
          for (const appr of kept) {
            if (
              !Number.isInteger(appr.level) ||
              appr.level < 1 ||
              appr.level > APPRENTICE_MAX_LEVEL
            ) {
              return `弟子等级 ${appr.level} 越出 [1, ${APPRENTICE_MAX_LEVEL}]`;
            }
            if (!Number.isInteger(appr.bond) || appr.bond < 0) {
              return `弟子羁绊 ${appr.bond} 越出非负整数域`;
            }
          }
          // 幂等：同一份档修两次不许再变
          const before = JSON.stringify(kept);
          store.sanitize();
          if (JSON.stringify(store.apprentices) !== before) {
            return "修形不幂等 —— 第二次 sanitize 又改动了门庭";
          }
          // 每个保留下来的 uid 都真的派得动；同一位不许被派两次
          for (const appr of store.apprentices) {
            if (!store.dispatch(appr.uid, "herb", 1000)) {
              return `uid ${appr.uid} 派不动 —— 队列里还有同 uid 的影子人`;
            }
          }
          for (const appr of store.apprentices) {
            if (store.dispatch(appr.uid, "ore", 2000)) {
              return `uid ${appr.uid} 被派了第二趟活 —— 同一位弟子出现了两行`;
            }
          }
          return null;
        },
        shrink: (input, stillFails) => {
          const out: B73Input[] = [];
          for (let i = input.extras.length - 1; i >= 0; i -= 1) {
            const extras = input.extras.filter((_, j) => j !== i);
            const candidate = { ...input, extras };
            if (stillFails(candidate)) out.push(candidate);
          }
          for (let i = 0; i < input.extras.length; i += 1) {
            for (const uidMode of [2, 1]) {
              const extras = input.extras.map((row, j) =>
                j === i && row.uidMode !== uidMode ? { ...row, uidMode } : row,
              );
              const candidate = { ...input, extras };
              if (stillFails(candidate)) out.push(candidate);
            }
            for (const patch of [{ level: 1, bond: 0 }, { level: 0 }]) {
              const extras = input.extras.map((row, j) => (j === i ? { ...row, ...patch } : row));
              const candidate = { ...input, extras };
              if (stillFails(candidate)) out.push(candidate);
            }
            const extras = input.extras.map((row, j) => (j === i ? { ...row, arch: 0 } : row));
            const candidate = { ...input, extras };
            if (stillFails(candidate)) out.push(candidate);
          }
          if (input.dupArch > 0) {
            const candidate = { ...input, dupArch: 0 };
            if (stillFails(candidate)) out.push(candidate);
          }
          return out;
        },
      }),
    ).not.toThrow();
  });
});
