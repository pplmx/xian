/**
 * 收徒 store —— 白送入门弟子、派活、归来收割、坏档修形。
 *
 * 结算在 core/apprenticeService(纯);这里守编排:
 *   · sync 白送一名入门弟子(仅一次);
 *   · dispatch 忙/无则派不动;
 *   · collectFinished 按墙钟收割已完工弟子,入账 + 升级;
 *   · sanitize 坏位丢弃、任务形状不对当归闲置。
 */
import { describe, expect, it, beforeEach } from "vite-plus/test";
import { setActivePinia, createPinia } from "pinia";
import { resetSaveReader } from "@/core/singleWriter";
import { useApprenticeStore } from "./apprentice";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useInventoryStore } from "@/stores/inventory";
import { useQuestsStore } from "@/stores/quests";
import { APPRENTICE_TASKS, STARTER_APPRENTICE, APPRENTICE_MAX_LEVEL } from "@/data/apprentices";

function seed(): void {
  const p = usePlayerStore();
  p.initCharacter("测试道友", { roots: [] } as never);
}

describe("收徒 store", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    /*
     * `saveReader` 是 `core/singleWriter` 的模块级 ref,不随 pinia 重置。
     * 它一旦是 true,`sync()` 会在第一行就 return(只读页不白送弟子),
     * 于是「开局白送一名入门弟子」读到 0 个 —— 打乱顺序后实测复现。
     */
    resetSaveReader();
  });

  it("sync:开局白送一名入门弟子,且仅此一次", () => {
    seed();
    const a = useApprenticeStore();
    a.sync();
    expect(a.apprentices.length).toBe(1);
    expect(a.apprentices[0]!.archId).toBe(STARTER_APPRENTICE);
  });

  it("dispatch:派活成功;忙着的派不动", () => {
    seed();
    const a = useApprenticeStore();
    a.sync();
    const uid = a.apprentices[0]!.uid;
    const t = Date.now();
    expect(a.dispatch(uid, "herb", t)).toBe(true);
    expect(a.apprentices[0]!.task?.spec).toBe("herb");
    expect(a.dispatch(uid, "ore", t + 1), "忙着的弟子不应能再派").toBe(false);
  });

  it("dispatch 锁出发境界;无 rewardMajor 的老档任务退回收割时境界结算", () => {
    seed();
    const a = useApprenticeStore();
    const p = usePlayerStore();
    a.sync();
    const uid = a.apprentices[0]!.uid;
    const t = Date.now();
    p.major = 3;
    a.dispatch(uid, "adventure", t);
    // 出发时的境界必须锁进 task —— 收割按它结算,离线/中途升境整批结算才不漂账
    expect(a.apprentices[0]!.task!.rewardMajor).toBe(3);
    // 老档任务没有 rewardMajor → 退回收割时传入的境界(不崩、照常入账)
    a.apprentices[0]!.task = { spec: "adventure", startAt: t, finishAt: t + 30 * 3600_000 };
    const reaped = a.collectFinished(t + 31 * 3600_000, 5);
    expect(reaped.length).toBe(1);
  });

  it("collectFinished:到时辰收割入账并升级,未到不动", () => {
    seed();
    const a = useApprenticeStore();
    const res = useResourcesStore();
    a.sync();
    const appr = a.apprentices[0]!;
    const t = Date.now();
    a.dispatch(appr.uid, "herb", t);
    const herbBefore = res.herb;
    // 未到 → 不收
    expect(a.collectFinished(t + 1, 0).length).toBe(0);
    // 早已到(多钟头后)→ 收
    const reaped = a.collectFinished(t + 30 * 3600_000, 0);
    expect(reaped.length).toBe(1);
    expect(appr.task).toBeNull();
    expect(a.apprentices[0]!.level).toBe(2);
    expect(res.herb).toBeGreaterThan(herbBefore);
  });

  it("寻宝弟子带回的丹药同时进背包与丹方录", () => {
    seed();
    const a = useApprenticeStore();
    const inventory = useInventoryStore();
    a.sync();
    const appr = a.apprentices[0]!;
    const t = Date.now();
    appr.task = { spec: "seek", startAt: t, finishAt: t + 1, rewardMajor: 0 };

    const reaped = a.collectFinished(t + 2, 0);
    const pillId = reaped[0]!.spoils.pillId!;

    expect(inventory.pills[pillId]).toBeGreaterThan(0);
    expect(useQuestsStore().collections.pill).toContain(pillId);
  });

  it("sanitize:坏位丢弃、坏任务当归闲置、越界等级夹回", () => {
    seed();
    const a = useApprenticeStore();
    a.apprentices = [
      { uid: "u1", archId: STARTER_APPRENTICE, level: 999, task: null } as never,
      { archId: "ghost" } as never,
      {
        uid: "u2",
        archId: STARTER_APPRENTICE,
        level: 1,
        task: { spec: "nope", startAt: 1, finishAt: 2 },
      } as never,
    ];
    a.sanitize();
    expect(a.apprentices.length).toBe(2); // ghost 丢弃
    const u1 = a.apprentices.find((x) => x.uid === "u1")!;
    expect(u1.level).toBe(APPRENTICE_MAX_LEVEL); // 夹回上限
    const u2 = a.apprentices.find((x) => x.uid === "u2")!;
    expect(u2.task).toBeNull(); // 坏规格任务 → 闲置
  });

  it("sanitize:同 uid 去重保留首条 —— dispatch 不再只命中第一个、界面 key 唯一", () => {
    seed();
    const a = useApprenticeStore();
    a.apprentices = [
      { uid: "dup", archId: STARTER_APPRENTICE, level: 3, bond: 2, task: null },
      { uid: "dup", archId: STARTER_APPRENTICE, level: 9, bond: 8, task: null },
      { uid: "other", archId: "ap_luanniao", level: 1, bond: 0, task: null },
    ] as never;
    a.sanitize();
    // dispatch 与界面 :key 都按 uid 认人 —— 队列里还留着同 uid 的行时，第二人永远派不动
    const t = Date.now();
    for (const appr of a.apprentices) {
      expect(a.dispatch(appr.uid, "herb", t), `${appr.uid} 派不动 —— 队列里还有同一 uid 的行`).toBe(
        true,
      );
    }
    // 第二个（不同 uid）确实被派到，而不是永远只命中第一个
    expect(a.apprentices[1]!.task?.spec).toBe("herb");
    // 只按 uid 去重、保留首条：后一条同 uid 的整位丢弃（不是用后一条覆盖首条）
    expect(a.apprentices.map((x) => x.uid)).toEqual(["dup", "other"]);
    expect(a.apprentices[0]!.level, "保留的是首条，不是后一条").toBe(3);
    expect(new Set(a.apprentices.map((x) => x.uid)).size).toBe(a.apprentices.length);
  });

  it("sanitize:同 archId 不同 uid 保留两行 —— 去重只收 uid 撞车的坏行", () => {
    seed();
    const a = useApprenticeStore();
    a.apprentices = [
      { uid: "a1", archId: STARTER_APPRENTICE, level: 1, bond: 0, task: null },
      { uid: "a2", archId: STARTER_APPRENTICE, level: 2, bond: 1, task: null },
    ] as never;
    a.sanitize();
    /*
     * 数据语义：`recruit` 的池子排除已收原型、starter 只由 sync 送一次，
     * 故正常写入口不会产出同原型第二人；但 uid 不同就是两份独立家业，
     * 修形不替玩家删 —— 重建「一人一 uid」只该收 uid 撞车的坏行。
     */
    expect(a.apprentices.map((x) => x.uid)).toEqual(["a1", "a2"]);
  });

  it("sanitize:倒序/零时长归期按本门标准时长重排 —— 不让坏档读档即完工", () => {
    seed();
    const a = useApprenticeStore();
    const t = 1_700_000_000_000;
    const t3 = t + 60_000;
    a.apprentices = [
      {
        uid: "u1",
        archId: STARTER_APPRENTICE,
        level: 1,
        bond: 0,
        task: { spec: "herb", startAt: t, finishAt: t - 5_000, rewardMajor: 0 },
      },
      {
        uid: "u2",
        archId: STARTER_APPRENTICE,
        level: 1,
        bond: 0,
        // B74 的原样反例：startAt 远未来、finishAt=0
        task: { spec: "herb", startAt: 9e15, finishAt: 0, rewardMajor: 0 },
      },
      {
        uid: "u3",
        archId: STARTER_APPRENTICE,
        level: 1,
        bond: 0,
        // 零时长同样是坏档：dispatch 只写 startAt + 标准时长
        task: { spec: "herb", startAt: t3, finishAt: t3, rewardMajor: 0 },
      },
    ] as never;
    a.sanitize();
    const [u1, u2, u3] = a.apprentices;
    // 倒序 → startAt + 采药标准 1800s：与 dispatch 写入的形状一致，不是零时长
    expect(u1!.task!.startAt).toBe(t);
    expect(u1!.task!.finishAt).toBe(t + 1800_000);
    // 读档那一刻不收割 —— 旧实现 finishAt=t-5000 会立即判完工
    expect(a.collectFinished(t, 0).length, "倒序任务在修形后被当成立即完工").toBe(0);
    expect(a.collectFinished(t + 1800_000 - 1, 0).length).toBe(0);
    expect(a.collectFinished(t + 1800_000, 0).length).toBe(1);
    // B74 原样反例：修形后归期 ≥ 出发时刻，出发时刻不完工
    expect(u2!.task!.finishAt).toBe(9e15 + 1800_000);
    expect(u2!.task!.finishAt, "出发时刻不应已到归期").toBeGreaterThan(9e15);
    // 零时长任务同样重排成一整趟，不留在「读档即完工」
    expect(u3!.task!.finishAt).toBe(t3 + 1800_000);
    expect(a.collectFinished(t3, 0).length).toBe(0);
    expect(a.collectFinished(t3 + 1800_000, 0).length).toBe(1);
  });

  it("sanitize:归期超出一趟最长时长 → 夹回上限，不把弟子锁上数年", () => {
    seed();
    const a = useApprenticeStore();
    const maxMs = Math.max(...APPRENTICE_TASKS.map((x) => x.seconds)) * 1000;
    const t = 1_700_000_000_000;
    a.apprentices = [
      {
        uid: "u1",
        archId: STARTER_APPRENTICE,
        level: 1,
        bond: 0,
        task: { spec: "herb", startAt: t, finishAt: t + 10 * 365 * 86_400_000, rewardMajor: 0 },
      },
    ] as never;
    a.sanitize();
    // 正常档最长就是 study 的 5400s；超过「最长一趟」的归期必是坏档，夹回上限
    expect(a.apprentices[0]!.task!.finishAt).toBe(t + maxMs);
    expect(a.collectFinished(t + maxMs - 1, 0).length).toBe(0);
    expect(a.collectFinished(t + maxMs, 0).length).toBe(1);
  });

  it("collectFinished 累计羁绊(完工一趟 bond+1),不随等级反复", () => {
    seed();
    const a = useApprenticeStore();
    a.sync();
    const appr = a.apprentices[0]!;
    const t = Date.now();
    a.dispatch(appr.uid, "herb", t);
    a.collectFinished(t + 30 * 3600_000, 0);
    expect(appr.bond).toBe(1);
    // 未派的另一趟不被计
    expect(a.apprentices[0]!.bond).toBe(1);
  });

  it("resetForRebirth:未到真传位阶 → 不凝缘、弟子清空", () => {
    seed();
    const a = useApprenticeStore();
    a.sync();
    a.apprentices[0]!.bond = 99; // 距真传阈值 100 尚差一脚
    a.resetForRebirth();
    expect(a.apprentices).toEqual([]);
    expect(a.rebirthKarma).toBe(0);
  });

  it("resetForRebirth:教出过真传(≥阈值)→ 凝成一缘,封顶到真传位阶", () => {
    seed();
    const a = useApprenticeStore();
    a.sync();
    a.apprentices[0]!.bond = 100;
    a.resetForRebirth();
    expect(a.apprentices).toEqual([]);
    expect(a.rebirthKarma).toBe(100);
  });

  it("resetForRebirth 取最高羁绊:只有满真传那一名才让缘出现", () => {
    seed();
    const a = useApprenticeStore();
    a.apprentices = [
      { uid: "a", archId: STARTER_APPRENTICE, level: 1, bond: 100, task: null } as never,
      { uid: "b", archId: STARTER_APPRENTICE, level: 1, bond: 30, task: null } as never,
    ] as never;
    a.resetForRebirth();
    expect(a.rebirthKarma).toBe(100);
  });

  it("sync:新世 starter 携带上一世凝成的跨世之缘,随后清零(一次性)", () => {
    seed();
    const a = useApprenticeStore();
    a.rebirthKarma = 100;
    a.sync();
    expect(a.apprentices.length).toBe(1);
    expect(a.apprentices[0]!.bond).toBe(100);
    expect(a.rebirthKarma, "携带过一次后应清零,不每世重演").toBe(0);
    // 再 sync(已有一徒)→ 不再白送
    a.sync();
    expect(a.apprentices.length).toBe(1);
  });

  it("sanitize:越界羁绊夹回、跨世之缘封顶到真传位阶", () => {
    seed();
    const a = useApprenticeStore();
    a.rebirthKarma = 9999;
    a.apprentices = [
      { uid: "u1", archId: STARTER_APPRENTICE, level: 1, bond: -5, task: null } as never,
    ] as never;
    a.sanitize();
    expect(a.rebirthKarma).toBe(100);
    expect(a.apprentices.find((x) => x.uid === "u1")!.bond).toBe(0);
  });
});
