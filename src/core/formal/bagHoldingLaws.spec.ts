/**
 * 形式化验证 · 背包容量（状态空间穷举）
 *
 * 容量这条不变量不能只测「满时收不进」那一步：`equip` 会让已装配件退出占位，
 * `removeEquipment` 会顺带清掉所有槽位，`replace` 不改件数 —— 真正要证的是
 * **任意操作序列之后 count ≤ capacity**。这一份对小容量（2 格、3 件物）做
 * 深度受限的状态空间穷举，把「每一条可达路径上的每个状态」都过一遍；
 * 另在真实容量 BAG_CAPACITY=120 上验边界。
 *
 * 归纳证明（含前提）见 docs/verification/invariants.md 的 P4：
 *   初始 count ≤ capacity；`add` 只在 counted 且未满时收；其余操作不增计数。
 *   唯一的前提是 `force` 只用于**不占位**的件（本作对已装配件用 counted=false，
 *   产品调用链没有任何 `force: true`）。
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createPinia, setActivePinia } from "pinia";
import { createHoldingSystem } from "wanxiang-engine";
import type { EquipmentInstance } from "@/types";
import { BAG_CAPACITY } from "@/data/constants";
import { asEquipSlots, asSlotMap, createBag } from "@/core/engineHolding";
import { useInventoryStore } from "@/stores/inventory";

interface Item {
  uid: string;
}

const item = (uid: string): EquipmentInstance => ({
  uid,
  templateId: "t",
  quality: "mortal",
  tier: 1,
  level: 0,
  affixes: [],
});

describe("不变量 B1:状态空间穷举（深度 6，容量 2，3 件物）", () => {
  it("B1 除「卸下」外，任意可达操作序列的每一步都满足占位件数 ≤ 容量", () => {
    const CAP = 2;

    interface State {
      items: string[];
      weapon?: string;
    }
    const keyOf = (s: State): string => `${s.items.join(",")}|${s.weapon ?? ""}`;
    const holdingOf = (s: State): { items: Item[] } => ({ items: s.items.map((uid) => ({ uid })) });
    const equippedOf = (s: State): Set<string> => new Set(s.weapon ? [s.weapon] : []);
    /** 与产品同构：每个状态按「已装配的不占位」现建一个持有层（core/engineHolding） */
    const bagFor = (s: State) =>
      createHoldingSystem<Item>({ capacity: CAP, counted: (it) => !equippedOf(s).has(it.uid) });
    const countOf = (s: State): number => bagFor(s).count(holdingOf(s));

    const addUid = (s: State, uid: string): State => {
      const r = bagFor(s).add(holdingOf(s), { uid });
      return r.ok ? { ...s, items: r.holding.items.map((it) => it.uid) } : s;
    };
    const equip = (s: State, uid: string): State =>
      s.items.includes(uid) ? { ...s, weapon: uid } : s;
    const unequip = (s: State): State => {
      const next = { ...s };
      delete next.weapon;
      return next;
    };
    const remove = (s: State, uid: string): State => {
      const r = bagFor(s).remove(holdingOf(s), uid);
      if (!r.removed) return s;
      const next: State = { items: r.holding.items.map((it) => it.uid) };
      if (s.weapon && s.weapon !== uid) next.weapon = s.weapon;
      return next;
    };

    const actions: { name: string; run: (s: State) => State }[] = [
      { name: "add:a", run: (s) => addUid(s, "a") },
      { name: "add:b", run: (s) => addUid(s, "b") },
      { name: "add:c", run: (s) => addUid(s, "c") },
      { name: "equip:a", run: (s) => equip(s, "a") },
      { name: "equip:b", run: (s) => equip(s, "b") },
      { name: "equip:c", run: (s) => equip(s, "c") },
      { name: "unequip", run: unequip },
      { name: "remove:a", run: (s) => remove(s, "a") },
      { name: "remove:b", run: (s) => remove(s, "b") },
      { name: "remove:c", run: (s) => remove(s, "c") },
    ];

    const visited = new Set<string>();
    const queue: { state: State; depth: number }[] = [{ state: { items: [] }, depth: 0 }];
    visited.add(keyOf({ items: [] }));
    let transitions = 0;
    let maxCount = 0;
    let overflowEdges = 0;

    while (queue.length > 0) {
      const { state, depth } = queue.shift()!;
      const count = countOf(state);
      maxCount = Math.max(maxCount, count);
      expect(count, `状态 ${keyOf(state)} 的超额占位`).toBeLessThanOrEqual(CAP);
      expect(new Set(state.items).size, `状态 ${keyOf(state)} 有重复 uid`).toBe(state.items.length);
      if (state.weapon !== undefined) {
        expect(state.items.includes(state.weapon), `状态 ${keyOf(state)} 的槽位悬空`).toBe(true);
      }
      if (depth >= 6) continue;

      for (const action of actions) {
        const next = action.run(state);
        transitions += 1;
        const nextCount = countOf(next);
        if (nextCount > CAP) {
          /*
           * 唯一的超额路径：卸下。把一件**已装配**的件放回行囊时，它重新占位，
           * 而产品路径（stores/inventory.ts:190 的 unequip）没有容量守卫。
           * 见 B5 的最小复现：这是本仓真实可达的 121/120。
           */
          overflowEdges += 1;
          expect(action.name, `非卸下操作也能超额：${action.name}`).toBe("unequip");
          expect(nextCount).toBe(CAP + 1);
          // 超额状态已越出不变量域，不再展开（它由 B5 单独登记）
          continue;
        }
        expect(new Set(next.items).size).toBe(next.items.length);
        if (next.weapon !== undefined) expect(next.items).toContain(next.weapon);
        const key = keyOf(next);
        if (!visited.has(key)) {
          visited.add(key);
          queue.push({ state: next, depth: depth + 1 });
        }
      }
    }

    expect(transitions, "状态空间转移数太少，穷举没有覆盖到真实路径").toBeGreaterThan(100);
    expect(visited.size, "可达状态数太少").toBeGreaterThan(10);
    expect(maxCount, "穷举没走到满格，容量边界没测到").toBe(CAP);
    expect(overflowEdges, "容量 2 的穷举应至少撞到一次「卸下」超额").toBeGreaterThan(0);
  });
});

describe("不变量 B2/B3:真实容量 120 与失败语义", () => {
  it("B2 120 格边界：前 120 件全收，第 121 件 full；装配一件后又能再收一件", () => {
    const worn = new Set<string>();
    const bag = createBag(() => worn);
    let holding: { items: EquipmentInstance[] } = { items: [] };
    let accepted = 0;
    for (let i = 0; i < BAG_CAPACITY; i += 1) {
      const r = bag.add(holding, item(`u${i}`));
      expect(r.ok, `第 ${i} 件被误拒：${r.reason}`).toBe(true);
      holding = r.holding;
      accepted += 1;
    }
    expect(accepted).toBe(BAG_CAPACITY);
    expect(bag.count(holding)).toBe(BAG_CAPACITY);
    expect(bag.isFull(holding)).toBe(true);

    const rejected = bag.add(holding, item("overflow"));
    expect(rejected.ok).toBe(false);
    expect(rejected.reason).toBe("full");
    expect(rejected.holding.items.length).toBe(BAG_CAPACITY);

    worn.add("u0"); // 已装配的不占背包位
    expect(bag.count(holding)).toBe(BAG_CAPACITY - 1);
    expect(bag.isFull(holding)).toBe(false);
    const added = bag.add(holding, item("overflow"));
    expect(added.ok).toBe(true);
    expect(bag.count(added.holding)).toBe(BAG_CAPACITY);
    expect(accepted + 1).toBeGreaterThanOrEqual(121);
  });

  it("B3 失败语义：uid 重复恒 duplicate（哪怕没满）；未满且不重复恒成功；入参不被就地修改", () => {
    const bag = createHoldingSystem<Item>({ capacity: 2 });
    const initial = bag.create([{ uid: "a" }]);
    const snapshot = initial.items.map((it) => it.uid);

    const dup = bag.add(initial, { uid: "a" });
    expect(dup.ok).toBe(false);
    expect(dup.reason).toBe("duplicate");
    expect(dup.holding).toBe(initial);

    const ok = bag.add(initial, { uid: "b" });
    expect(ok.ok).toBe(true);
    expect(ok.reason).toBeUndefined();
    expect(ok.holding.items.map((it) => it.uid)).toEqual(["a", "b"]);
    expect(initial.items.map((it) => it.uid)).toEqual(snapshot);

    // 容量 0：任何占位件都收不进
    const zero = createHoldingSystem<Item>({ capacity: 0 });
    expect(zero.isFull(zero.create())).toBe(true);
    expect(zero.add(zero.create(), { uid: "x" }).reason).toBe("full");

    // force 跳过容量检查 —— 这是引擎的明文选项，也是 P4 归纳证明的前提所在
    const forced = zero.add(zero.create(), { uid: "x" }, { force: true });
    expect(forced.ok).toBe(true);
    expect(zero.count(forced.holding)).toBe(1);
  });
});

describe("反例来源 B5:引擎持有层本身不拦「卸下」造成的越界", () => {
  it("B5 行囊 120 件 + 身上 1 件时，装配集合一旦变化，占位计数会到 121", () => {
    const worn = new Set(["u0"]);
    const bag = createBag(() => worn);
    const holding = {
      items: [item("u0"), ...Array.from({ length: BAG_CAPACITY }, (_, i) => item(`b${i}`))],
    };
    expect(bag.count(holding), "前提：身上的不占位，行囊恰好 120 件").toBe(BAG_CAPACITY);
    expect(bag.isFull(holding)).toBe(true);

    // 模拟 unequip：装配表清空后，u0 重新算作占位件。
    // 引擎这一层是纯函数：只要调用方给的 assigned 集合变了，count 就会变成 121。
    worn.clear();
    const count = bag.count(holding);
    expect(count, "卸下只可能多出被卸下的那一件").toBe(BAG_CAPACITY + 1);
    // InventoryView.vue:94-99 的读数是 BAG_CAPACITY - bagItems.length
    expect(BAG_CAPACITY - count, "界面「余位」会显示负数").toBe(-1);
  });
});

describe("回归 B5b:store 的 unequip 守住容量，满包时拒绝卸下", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("先装配 1 件、再收满 120 件:卸下被拒;腾出一格后才能卸下且停在 120", () => {
    const inv = useInventoryStore();
    expect(inv.addEquipment(item("u0")), "前提：先有一件可装配的装备").toBe(true);
    inv.equip("u0", "weapon");
    expect(inv.bagItems.length, "已装配的不占行囊位").toBe(0);

    let accepted = 0;
    for (let i = 0; i < BAG_CAPACITY + 3; i += 1) {
      if (inv.addEquipment(item(`fill${i}`))) accepted += 1;
    }
    expect(accepted, "产品入口应在 120 件后拒绝写入").toBe(BAG_CAPACITY);
    expect(inv.bagItems.length).toBe(BAG_CAPACITY);
    expect(inv.bagFull).toBe(true);

    expect(inv.unequip("weapon"), "满包时卸下必须被拒").toBe(false);
    expect(inv.bagItems.length, "被拒后不得改变占位计数").toBe(BAG_CAPACITY);
    expect(inv.equipped.weapon, "被拒后装备仍在身上").toBe("u0");

    // 腾出一格之后,卸下才能把占位推到 120(而不是 121)。
    inv.removeEquipment("fill0");
    expect(inv.bagItems.length).toBe(BAG_CAPACITY - 1);
    expect(inv.bagFull).toBe(false);
    expect(inv.unequip("weapon"), "腾出一格后应能卸下").toBe(true);
    expect(inv.bagItems.length, "卸下后恰好回到容量上限").toBe(BAG_CAPACITY);
    expect(inv.equipped.weapon).toBeUndefined();
  });
});

describe("不变量 B4:装配表与删除联动", () => {
  it("B4 同一件可从多个槽位摘除；槽位覆盖写不产生重复 uid 键", () => {
    const bag = createHoldingSystem<Item>({ capacity: 5 });
    const slots = asSlotMap({ weapon: "a", ring: "a", talisman: "b" } as never);
    const cleared = bag.unassignUid(slots, "a");
    expect(cleared.cleared.sort()).toEqual(["ring", "weapon"]);
    expect(asEquipSlots(cleared.slots)).toEqual({ talisman: "b" });
    expect(bag.unassignUid(slots, "zzz").slots).toBe(slots);

    const assigned = bag.assign(bag.assign(asSlotMap({}), "weapon", "a"), "weapon", "b");
    expect(assigned.weapon).toBe("b");
    expect(Object.keys(assigned).length).toBe(1);
    expect([...bag.assignedUids(assigned)]).toEqual(["b"]);

    // 删一件必须把它从所有槽位摘掉（产品路径 removeEquipment 同款两步）
    const holding = bag.create([{ uid: "a" }, { uid: "b" }]);
    const taken = bag.remove(holding, "a");
    const off = bag.unassignUid(asSlotMap({ weapon: "a", ring: "b" }), "a");
    expect(taken.holding.items.map((it) => it.uid)).toEqual(["b"]);
    expect(asEquipSlots(off.slots)).toEqual({ ring: "b" });
    expect(bag.count(taken.holding)).toBe(1);
  });
});
