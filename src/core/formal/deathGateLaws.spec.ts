/**
 * 形式化验证 · 0 血方不再行动（B77：连击追打后的死亡门）
 *
 * ## 来源
 *
 * B77：敌方在**自己的连击追打**里被玩家玄罡反震打死之后，震慑判定仍会落在
 * 玩家身上。修在 `src/core/combat.ts` 的 `strike`：连击追打之后、震慑之前补
 * `if (isZero(attacker.hp)) return true;`，与 F58 的三处死亡门同口径。
 *
 * ## 方法
 *
 * 战报（`CombatResult.log` 的 `side` / `t` / `php` / `ehp` / `text`）是这条链上
 * 玩家能看到的唯一出口，故把「死了」与「又出手了」都读成行级事实：
 *
 *   DG-1  定值域网格：在（攻击 × 敌方血量 × 连击率 × 震慑率）的 48 格上，任一侧
 *         首次出现 0 血之后，该侧**零行**；且每一行「气血翻涌」的震慑都发生在
 *         出手方仍活着的时候（该行 `ehp` > 0、且此前没有 `ehp = 0` 的行）。
 *         后者正是 B77 的违反形式：震慑行落在 0 血出手方之后。
 *   DG-2  最小对：同一份夹具只拨 `comboRate` 一项 —— 追打致死时无震慑行（现行为），
 *         不追打时震慑行照旧（正对照，证明震慑通道本身可达）。
 *
 * ## 定义域与边界
 *
 * 夹具由本文件直接给（玩家开场盾 100、`comboArt: "xuangang"`；敌方速度 2、攻击 1），
 * 随机源恒 0.5，故每一格确定。产品数据里**没有敌方 `stunRate` 来源**
 * （见 `docs/verification/property-tests.md` 第三十九批）：本组守的是 `strike`
 * 自己的契约，不主张该形状在数据中可达。玩家侧开场气血为正（CM-B3 的 0 起始气血
 * 不在可达域），故本文不覆盖「玩家开场即 0 血」。
 *
 * 状态：DG-1 / DG-2 已证；未发现新反例。
 * 运行：`bun run test -- src/core/formal/deathGateLaws.spec.ts`。
 */
import { describe, expect, it } from "vite-plus/test";
import type { CombatantSnap } from "@/types";
import { resolveCombat } from "@/core/combat";
import { gn } from "@/utils/gnum";
import { RandomService } from "@/utils/random";

const ATTACKS = [8, 10, 12];
const MAX_HPS = [19, 24, 30, 36];
const COMBO_RATES = [0, 1];
const STUN_RATES = [0, 1];

interface Cell {
  attack: number;
  maxHp: number;
  comboRate: number;
  stunRate: number;
}

/**
 * 把「敌方在自己的追击里被玄罡反震打死」摆成最小形状：玩家开场盾吸收每一记，
 * 玄罡反震回敬 1.8 倍；敌方连击率 100% 时第二记追击会把它自己震死。
 * 不传 rules，全部用默认值。
 */
function fight(cell: Cell): ReturnType<typeof resolveCombat> {
  const player: CombatantSnap = {
    name: "试验者",
    icon: "user",
    isPlayer: true,
    attack: gn(cell.attack),
    defense: gn(0),
    maxHp: gn(100),
    speed: 1,
    mods: { shieldOnStart: 1 },
    comboArt: "xuangang",
    skills: [],
  };
  const enemy: CombatantSnap = {
    name: "靶子",
    icon: "user",
    isPlayer: false,
    attack: gn(1),
    defense: gn(0),
    maxHp: gn(cell.maxHp),
    speed: 2,
    mods: { comboRate: cell.comboRate, stunRate: cell.stunRate },
    skills: [],
  };
  return resolveCombat(player, enemy, new RandomService(() => 0.5));
}

function cells(): Cell[] {
  const out: Cell[] = [];
  for (const attack of ATTACKS) {
    for (const maxHp of MAX_HPS) {
      for (const comboRate of COMBO_RATES) {
        for (const stunRate of STUN_RATES) {
          out.push({ attack, maxHp, comboRate, stunRate });
        }
      }
    }
  }
  return out;
}

/** 该侧在某一行的气血比 */
function hpOf(row: ReturnType<typeof fight>["log"][number], side: "p" | "e"): number {
  return side === "p" ? row.php : row.ehp;
}

function stunRows(log: ReturnType<typeof fight>["log"]) {
  return log.filter((row) => row.side === "e" && row.text.includes("气血翻涌"));
}

describe("不变量 DG-1：0 血侧零行动，震慑只在出手方活着时落地", () => {
  it("48 格：任一侧首次 0 血之后该侧零行；每条震慑行的出手方气血 > 0", () => {
    const grid = cells();
    let deadCells = 0;
    let stunCells = 0;
    let checkedRows = 0;
    let checkedStunRows = 0;

    for (const cell of grid) {
      const label = `a=${cell.attack} hp=${cell.maxHp} combo=${cell.comboRate} stun=${cell.stunRate}`;
      const { log } = fight(cell);
      expect(log.length, `${label}：战报为空`).toBeGreaterThan(1);
      checkedRows += log.length;

      for (const side of ["e", "p"] as const) {
        const zeroAt = log.findIndex((row) => hpOf(row, side) === 0);
        if (zeroAt < 0) continue;
        deadCells += 1;
        const after = log.slice(zeroAt + 1).filter((row) => row.side === side);
        expect(after.length, `${label}：${side} 侧 0 血之后仍有 ${after.length} 行`).toBe(0);
        const revived = log.slice(zeroAt + 1).find((row) => hpOf(row, side) > 0);
        expect(revived, `${label}：${side} 侧 0 血之后气血又回升`).toBeUndefined();
      }

      const zeroAt = log.findIndex((row) => row.ehp === 0);
      for (const row of stunRows(log)) {
        checkedStunRows += 1;
        expect(row.ehp, `${label}：震慑行的出手方已是 0 血`).toBeGreaterThan(0);
        if (zeroAt >= 0) {
          expect(zeroAt, `${label}：0 血之后仍落震慑行`).toBeGreaterThan(log.indexOf(row));
        }
      }
      if (stunRows(log).length > 0) stunCells += 1;
    }

    expect(grid.length, "定义域下限：48 格").toBeGreaterThanOrEqual(48);
    expect(checkedRows, "被检查的战报行数下限").toBeGreaterThanOrEqual(200);
    expect(deadCells, "网格里没有一格出现 0 血 —— 判据空转").toBeGreaterThanOrEqual(20);
    expect(stunCells, "网格里没有一格落过震慑 —— 正通道没被走到").toBeGreaterThanOrEqual(10);
    expect(checkedStunRows, "震慑行下限").toBeGreaterThanOrEqual(10);
  });
});

describe("不变量 DG-2：B77 的最小对（只拨连击率）", () => {
  it("追打致死 => 无震慑行；不追打 => 震慑行照旧落在玩家身上", () => {
    const dead = fight({ attack: 10, maxHp: 30, comboRate: 1, stunRate: 1 });
    const alive = fight({ attack: 10, maxHp: 30, comboRate: 0, stunRate: 1 });

    const deadZero = dead.log.findIndex((row) => row.ehp === 0);
    expect(deadZero, "前提失效：敌方没有在自己的追击里被打到 0 血").toBeGreaterThan(-1);
    expect(dead.log[deadZero]!.side, "前提失效：0 血不是由玄罡反震打出来的").toBe("p");
    expect(
      dead.log.some((row) => row.text.includes("碎光化作反震之力")),
      "前提失效：玄罡反震没有触发",
    ).toBe(true);
    expect(stunRows(dead.log).length, "0 血敌方仍落了震慑行 —— 又走回 B77").toBe(0);
    expect(
      dead.log.slice(deadZero + 1).filter((row) => row.side === "e").length,
      "0 血敌方之后仍有敌方行",
    ).toBe(0);
    expect(dead.win, "敌方在追击里自毙，应判玩家胜").toBe(true);

    const aliveStun = stunRows(alive.log);
    expect(aliveStun.length, "不追打的对照格没有震慑行 —— 震慑通道不可达").toBe(1);
    expect(aliveStun[0]!.ehp, "对照格的震慑行应落在敌方还活着的时候").toBeGreaterThan(0);
    expect(aliveStun[0]!.text).toContain("气血翻涌");
    expect(alive.win, "对照格应仍能打到胜").toBe(true);
    expect(
      alive.log.findIndex((row) => row.ehp === 0),
      "对照格的敌方死亡应发生在震慑之后",
    ).toBeGreaterThan(alive.log.indexOf(aliveStun[0]!));
  });
});
