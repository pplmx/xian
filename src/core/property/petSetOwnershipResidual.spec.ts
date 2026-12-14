/**
 * 灵兽 · `setPet` 与 `sanitize` 共用一道拥有性守卫（B82 属性化）
 *
 * ## 历史缺陷（commit e7959f58，第四十批登记并收尾）
 *
 * `stores/player.ts` 的 `setPet(id)` 从前直接写 `petId`，而拥有凭据
 * `quests.collections.pet` 只在 `sanitize()` 读档时才被校验。于是：
 *
 * ```text
 * 未拥有 / 未知的灵兽可以直接唤上阵 → 整局白拿词条与性格
 *   → 下一次读档 sanitize 才清掉，中间那一整局都是白拿
 * ```
 *
 * 修复让 `setPet` 与 `sanitize` 共用 `petOwnedState`（三态：`true` 拥有、
 * `false` 未拥有、`null` 收录表缺栏）。三态是必要的：**缺栏**是极老档 ——
 * 那时还没有收录表，不替玩家做主（放行）；整栏坏形状按「未拥有」读，与
 * sanitize 原来的清空口径一致。事件发放仍是「先 collect 再 setPet」，
 * 入口凭这条守卫把越权直写挡在外面。
 *
 * ## 旧实现红点
 *
 * 旧 `setPet` 无条件写槽位并返回 `void`：
 *
 * - 未拥有的已知灵兽 → 期望拒绝，实际写进 `petId`；
 * - 已拥有的灵兽 → 期望返回 `null`，实际返回 `undefined`；
 * - 未知 id → 期望拒绝，实际照写。
 *
 * 三组在随机输入里都会出现，第一条不满足就红。
 *
 * ## 输入空间
 *
 * ```text
 * 灵兽     44 只里随机一只；10% 用不存在的 id（未知灵兽）
 * 拥有凭据 正常已收录 / 正常未收录 / 缺 pet 键 / pet 不是数组 /
 *          整栏不是对象 / 整栏缺失（极老档），六种形状随机
 * 初始槽位 恒为 null（新角色），故拒绝路径的读数不会被旧值污染
 * ```
 *
 * 不变量：接受 ⇔ 已知灵兽且（已收录 或 收录表缺栏）；接受返回 `null`、槽位等于
 * 目标、入过灵兽册；拒绝返回非空原因、槽位保持 null、灵兽册一分不动。之后
 * `sanitize()` 必须与 `setPet` 同口径（接受的不清、拒绝的仍空），暂别永远放行且
 * 不除名 —— 「曾相伴」是这一世同行过的记录。
 *
 * 固定种子由 `assertProperty` 从属性名派生；收缩向「第一只灵兽 + 正常未收录」走。
 */
import { describe, expect, it } from "vite-plus/test";
import { resetPinia } from "@/test/specKit";
import { resetSaveReader } from "@/core/singleWriter";
import { PETS, petDef } from "@/data/pets";
import { usePlayerStore } from "@/stores/player";
import { useQuestsStore } from "@/stores/quests";
import { assertProperty, int, pick } from "@/test/propertyHarness";

/** 拥有凭据的六种形状 —— 前三种是正常档，后三种是坏档 / 极老档 */
const SHAPES = [
  "owned",
  "unowned",
  "missingKey",
  "malformed",
  "wrongType",
  "wholeMissing",
] as const;
type Shape = (typeof SHAPES)[number];

interface PetOwnershipInput {
  petIndex: number;
  /** true = 用目录里不存在的 id */
  unknown: boolean;
  shape: Shape;
}

/** 把 `quests.collections` 摆成指定形状；返回「应视为已拥有 / 极老档放行」 */
function arrangeCollections(shape: Shape, petId: string): boolean {
  const quests = useQuestsStore();
  if (shape === "wholeMissing") {
    quests.collections = undefined as never;
    return true;
  }
  if (shape === "wrongType") {
    quests.collections = "corrupt" as never;
    return false;
  }
  const collections = { ...(quests.collections as unknown as Record<string, unknown>) };
  if (shape === "missingKey") {
    delete collections.pet;
  } else if (shape === "malformed") {
    collections.pet = "not-an-array";
  } else {
    collections.pet = shape === "owned" ? [petId] : [];
  }
  quests.collections = collections as never;
  // 缺栏是极老档，与已拥有同一侧（放行）；其余形状按未拥有读
  return shape === "owned" || shape === "missingKey";
}

function checkOwnership(input: PetOwnershipInput): string | null {
  resetPinia();
  resetSaveReader();
  const player = usePlayerStore();
  player.initCharacter("唤伴探针", { roots: [] } as never);
  const quests = useQuestsStore();

  const pet = PETS[input.petIndex % PETS.length]!;
  const target = input.unknown ? "pet_not_in_codex" : pet.id;
  const ownedSide = arrangeCollections(input.shape, pet.id);
  const expectAccept = !!petDef(target) && ownedSide;
  const before = [...quests.petCompanions];

  const res = player.setPet(target);
  if (expectAccept) {
    if (res !== null) {
      return `已拥有的「${target}」唤伴没有返回 null（返回「${String(res)}」）—— 旧实现直写槽位`;
    }
    if (player.petId !== target) return `已拥有的「${target}」没有被写进槽位`;
    if (!quests.petCompanions.includes(target)) return `已拥有的「${target}」没有入灵兽册`;
    if (quests.petCompanions.length !== before.length + 1) {
      return `唤伴一次记了 ${quests.petCompanions.length - before.length} 条灵兽册`;
    }
  } else {
    if (!res) {
      return (
        `未拥有 / 未知的「${target}」（${input.shape}）没有被拒 —— ` +
        `旧实现直写槽位，返回「${String(res)}」`
      );
    }
    if (player.petId !== null) return `被拒的「${target}」仍被写进槽位：${player.petId}`;
    if (quests.petCompanions.length !== before.length) {
      return `被拒的「${target}」仍入了灵兽册`;
    }
  }

  // 同一只再唤一次：幂等，灵兽册不重复记
  const again = player.setPet(target);
  if (again !== res) return `同一只第二次唤伴的返回「${String(again)}」与第一次不同`;
  if (player.petId !== (expectAccept ? target : null)) {
    return `同一只第二次唤伴把槽位改成了 ${String(player.petId)}`;
  }
  if (quests.petCompanions.length !== before.length + (expectAccept ? 1 : 0)) {
    return `同一只第二次唤伴又记了一条灵兽册`;
  }

  // sanitize 必须与 setPet 同一口径：接受的不清、拒绝的仍空
  player.sanitize();
  const expectedSlot = expectAccept ? target : null;
  if (player.petId !== expectedSlot) {
    return (
      `sanitize 与 setPet 分叉：唤伴后槽位 ${String(expectedSlot)}，` +
      `sanitize 后变成 ${String(player.petId)}（${input.shape}）`
    );
  }

  // 暂别永远放行，且不把「曾相伴」从册上除名
  const retreat = player.setPet(null);
  if (retreat !== null) return `暂别返回了非 null 的「${String(retreat)}」`;
  if (player.petId !== null) return "暂别之后槽位没有清空";
  if (expectAccept && !quests.petCompanions.includes(target)) {
    return "暂别把「曾相伴」从灵兽册里除名了 —— 那应是这一世同行过的记录";
  }
  return null;
}

function shrinkOwnership(
  input: PetOwnershipInput,
  stillFails: (candidate: PetOwnershipInput) => boolean,
): PetOwnershipInput[] {
  const out: PetOwnershipInput[] = [];
  const push = (patch: Partial<PetOwnershipInput>): void => {
    const candidate = { ...input, ...patch };
    if (stillFails(candidate)) out.push(candidate);
  };
  push({ petIndex: 0 });
  push({ unknown: false });
  for (const shape of SHAPES) {
    if (shape !== input.shape) push({ shape });
  }
  return out;
}

describe("B82 · setPet 与 sanitize 共用拥有性守卫", () => {
  it("未拥有 / 未知 id 拒绝并返回原因；已收录与极老缺栏放行；sanitize 同口径", () => {
    expect(() =>
      assertProperty<PetOwnershipInput>({
        name: "B82 唤伴的拥有性守卫",
        runs: 60,
        gen: (rng) => ({
          petIndex: int(rng, 0, PETS.length - 1),
          unknown: rng() < 0.1,
          shape: pick(rng, SHAPES),
        }),
        check: checkOwnership,
        shrink: shrinkOwnership,
      }),
    ).not.toThrow();
  });
});
