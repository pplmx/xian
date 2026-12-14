/**
 * 形式化验证 · 灵兽槽的拥有性门（B82）
 *
 * ## 来源
 *
 * B82：`player.setPet` 曾直写槽位，越权 / 坏档直写进来的 id 能白拿灵兽词条与
 * 性格，直到下一次读档 sanitize 才被清掉。修在 `src/stores/player.ts`：
 * `setPet` 与 `sanitize` 共用 `petOwnedState` —— 未拥有 / 未知 id 拒绝并返回原因；
 * `null`（暂别）永远放行；收录表**缺栏**的极老档放行（不替老档做主）。
 * 三态而不是布尔：`undefined` 表示「那时还没有收录表」。
 *
 * ## 方法
 *
 *   FB-5  入口门：`quests.collections` 的 12 种形状（整栏缺栏 / 缺 pet 栏 /
 *         空表 / 拥有 / 脏数组 / 非数组 / 整栏坏形）× 3 个候选（已拥有灵兽 /
 *         未拥有灵兽 / 未知 id）逐格调用 `setPet`，把结果、槽位、相伴册三样
 *         一起核：拒绝必须给出非空原因、**槽位与相伴册一字不动**；放行必须
 *         写槽且相伴册只记一次。
 *   FB-6  同源：同一批 36 格上，`sanitize()` 保留槽位 ⇔ `setPet` 放行。
 *         两个入口各写一遍拥有性判据时，正是靠这一条在同域上对账。
 *
 * ## 定义域与边界
 *
 * 形状取自 `petOwnedState` 的三态分支：`collections === undefined`、缺 `pet` 键、
 * `pet` 为数组（含非字符串元素）、`pet` 为 null / 字符串 / 对象、整栏为
 * null / 数组 / 字符串。候选 id 取「已收录」「已登记但未收录」「未登记」三类。
 * 事件发放顺序（先 `collect` 再 `setPet`）由 `core/eventEngine` 保证，不在本组
 * 重证；本组只证入口本身。
 *
 * 状态：FB-5 / FB-6 已证；未发现新反例。
 * 运行：`bun run test -- src/core/formal/petOwnershipLaws.spec.ts`。
 */
import { describe, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { resetSaveReader } from "@/core/singleWriter";
import { PETS } from "@/data/pets";
import { usePlayerStore } from "@/stores/player";
import { useQuestsStore } from "@/stores/quests";
import { useUiStore } from "@/stores/ui";

const PET_A = PETS[0]!.id;
const PET_B = PETS[1]!.id;
const UNKNOWN_PET = "not-a-real-pet";

interface Shape {
  label: string;
  /** 非对象值直接塞进 collections；对象值即整栏对象 */
  shape: unknown;
}

const SHAPES: Shape[] = [
  { label: "整栏缺栏（极老档）", shape: undefined },
  { label: "缺 pet 栏（旧版收录表）", shape: {} },
  { label: "别的栏在、pet 缺", shape: { equip: [] } },
  { label: "空收录表", shape: { pet: [] } },
  { label: "已收录 A", shape: { pet: [PET_A] } },
  { label: "脏数组带 A", shape: { pet: [123, PET_A, null] } },
  { label: "pet 为 null", shape: { pet: null } },
  { label: "pet 为字符串", shape: { pet: PET_A } },
  { label: "pet 为对象", shape: { pet: { id: PET_A } } },
  { label: "整栏为 null", shape: null },
  { label: "整栏为数组", shape: [] },
  { label: "整栏为字符串", shape: "pet" },
];

const CANDIDATES: { label: string; id: string | null }[] = [
  { label: "已登记的 A", id: PET_A },
  { label: "已登记但未收录的 B", id: PET_B },
  { label: "未登记的 id", id: UNKNOWN_PET },
  { label: "暂别（null）", id: null },
];

interface World {
  player: ReturnType<typeof usePlayerStore>;
  quests: ReturnType<typeof useQuestsStore>;
}

function initWorld(): World {
  resetPinia();
  resetSaveReader();
  useUiStore();
  const player = usePlayerStore();
  player.initCharacter("探针", { roots: [] } as never);
  return { player, quests: useQuestsStore() };
}

/** 契约模型：`petOwnedState` 的三态（true / false / null = 缺栏放行） */
function contractOwned(shape: unknown, id: string): boolean | null {
  if (shape === undefined) return null;
  if (shape === null || typeof shape !== "object" || Array.isArray(shape)) return false;
  const pet = (shape as { pet?: unknown }).pet;
  if (pet === undefined) return null;
  return Array.isArray(pet) && pet.some((v) => typeof v === "string" && v === id);
}

function applyShape(world: World, shape: unknown): void {
  world.quests.collections = shape as never;
  world.quests.petCompanions = [];
}

describe("不变量 FB-5：setPet 的三态门（拒绝不写槽、放行才入册）", () => {
  it("12 形状 × 4 候选 = 48 格：结论、槽位、相伴册三样逐格对账", () => {
    const world = initWorld();
    let checked = 0;

    for (const { label, shape } of SHAPES) {
      for (const candidate of CANDIDATES) {
        applyShape(world, shape);
        world.player.petId = null;
        const result = world.player.setPet(candidate.id);
        const accepted = result === null;
        const owned = candidate.id === null ? null : contractOwned(shape, candidate.id);
        const known = candidate.id === null || candidate.id === PET_A || candidate.id === PET_B;
        const expected = candidate.id === null ? true : known && owned !== false;

        expect(accepted, `${label} / ${candidate.label}：放行与拥有性/登记对不上`).toBe(expected);
        if (!accepted) {
          expect(typeof result, `${label} / ${candidate.label}：拒绝没有给出原因`).toBe("string");
          expect(result!.length, `${label} / ${candidate.label}：拒绝原因是空的`).toBeGreaterThan(
            0,
          );
        }
        expect(world.player.petId, `${label} / ${candidate.label}：槽位写错`).toBe(
          accepted ? candidate.id : null,
        );
        expect(
          world.quests.petCompanions,
          `${label} / ${candidate.label}：相伴册被拒的唤伴写脏了`,
        ).toEqual(accepted && candidate.id !== null ? [candidate.id] : []);

        if (accepted && candidate.id !== null) {
          // 已放行：再唤一次是幂等的（槽位不变，相伴册不重复记）
          expect(world.player.setPet(candidate.id), "已放行的再次唤起被拒").toBeNull();
          expect(world.quests.petCompanions, "相伴册重复记了同一位").toEqual([candidate.id]);
        }
        checked += 1;
      }
    }

    expect(checked, "定义域下限：12 形状 × 4 候选").toBeGreaterThanOrEqual(48);
  });

  it("拒绝不覆盖已有槽位：先与 A 结缘并唤来，再唤未收录的 B 被拒，槽位仍是 A", () => {
    const world = initWorld();
    applyShape(world, { pet: [PET_A] });
    expect(world.player.setPet(PET_A), "已收录的 A 被拒").toBeNull();
    const before = { slot: world.player.petId, companions: [...world.quests.petCompanions] };
    const rejected = world.player.setPet(PET_B);
    expect(rejected, "未收录的 B 没有被拒").toBeTruthy();
    expect(world.player.petId, "被拒的唤伴覆盖了已有槽位").toBe(before.slot);
    expect(world.quests.petCompanions, "被拒的唤伴改写了相伴册").toEqual(before.companions);
  });
});

describe("不变量 FB-6：setPet 与 sanitize 同一道拥有性门", () => {
  it("48 格：sanitize 保留槽位 ⇔ setPet 放行；被清掉的槽位也是先拒绝再清", () => {
    const world = initWorld();
    let checked = 0;

    for (const { label, shape } of SHAPES) {
      for (const candidate of CANDIDATES) {
        applyShape(world, shape);

        // 入口侧：以同一份形状、同一候选，从空槽启动
        world.player.petId = null;
        const accepted = world.player.setPet(candidate.id) === null;

        // 读档侧：把候选直接摆进槽位（模拟坏档 / 越权直写），过一遍 sanitize
        applyShape(world, shape);
        world.player.petId = candidate.id;
        world.player.sanitize();
        const retained = world.player.petId === candidate.id;

        expect(retained, `${label} / ${candidate.label}：sanitize 与 setPet 的拥有性口径分叉`).toBe(
          accepted,
        );
        expect(world.player.petId, `${label} / ${candidate.label}：清空后槽位不是 null`).toBe(
          retained ? candidate.id : null,
        );
        checked += 1;
      }
    }

    expect(checked, "定义域下限：12 形状 × 4 候选").toBeGreaterThanOrEqual(48);
  });
});
