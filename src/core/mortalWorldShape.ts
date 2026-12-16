/**
 * 本世之界的存档修形。
 *
 * 世界不是一串纯展示字段:路线决定准入,节点决定敌人与事件。只检查
 * 「mortalWorld 是对象」会把空链、重复节点和坏层级原样带进渲染与战斗。
 * 这里按生成器的不变量重建一份可用的世界:
 *
 * - 静态素材(区域名、敌人、规则、骨架名)与派生账(首领回退段)从权威表重建;
 * - 任一引用已不存在、id 重复或数值越界,整界作废 —— 半截世界比没有世界更难救;
 * - 路线进度只认当前世界从首段起的连续前缀,断档与旧节点不能越权开放后段;
 * - 完整世界经 JSON 往返后必须逐字段等价,不能因为修形悄悄换掉玩家的路线。
 */
import type { MortalPlace, MortalWorld } from "./mortalWorldGen";
import { routeOrderOf } from "./lifeTrialService";
import { REGION_NAME_TIER_BAND, RHYTHM_ARCHETYPES, ROUTE_SHAPES } from "./mortalRouteShapes";
import { BIAS_POOL } from "./mortalBias";
import { MORTAL_REGIONS, MORTAL_TIER_MAX } from "@/data/regions";
import { enemyDef } from "@/data/enemies";
import { mutatorDef } from "@/data/mutators";

const MAX_CHAIN = 32;
const MAX_ITEMS_PER_NODE = 16;
/** 生成门需要跨世去重,但不能让旧世界无限撑大存档 —— 最近四世 + 当前一世足够覆盖一轮资源偏向 */
export const MORTAL_WORLD_HISTORY_LIMIT = 4;

function record(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

function stringList(v: unknown, max = MAX_ITEMS_PER_NODE): string[] | null {
  if (!Array.isArray(v) || v.length === 0 || v.length > max) return null;
  if (!v.every((x) => typeof x === "string" && x.length > 0)) return null;
  const out = v as string[];
  return new Set(out).size === out.length ? [...out] : null;
}

function integerIn(v: unknown, min: number, max: number): number | null {
  return Number.isSafeInteger(v) && (v as number) >= min && (v as number) <= max
    ? (v as number)
    : null;
}

const REGION_BY_ID = new Map(MORTAL_REGIONS.map((r) => [r.id, r]));
const EVENT_TAGS = new Set(MORTAL_REGIONS.flatMap((r) => r.eventTags));

/** 把存档里的一棵世界树修成生成器能保证的形状;救不回来就返回 null。 */
export function restoreMortalWorld(raw: unknown): MortalWorld | null {
  const o = record(raw);
  if (!o) return null;

  const seed = integerIn(o.seed, 0, Number.MAX_SAFE_INTEGER);
  const shape = ROUTE_SHAPES.find((x) => x.id === o.shapeId);
  const rhythm = RHYTHM_ARCHETYPES.find((x) => x.id === o.rhythmId);
  const rule = typeof o.ruleId === "string" ? mutatorDef(o.ruleId) : undefined;
  const bias =
    typeof o.bias === "string" && BIAS_POOL.includes(o.bias as (typeof BIAS_POOL)[number])
      ? o.bias
      : null;
  if (
    seed === null ||
    !shape ||
    !rhythm ||
    !rule ||
    bias === null ||
    !Array.isArray(o.chain) ||
    o.chain.length === 0 ||
    o.chain.length > MAX_CHAIN
  ) {
    return null;
  }

  const nodeIds = new Set<string>();
  const regionIds = new Set<string>();
  const chain: MortalPlace[] = [];
  for (const rawPlace of o.chain) {
    const p = record(rawPlace);
    if (!p) return null;

    const nodeId =
      typeof p.nodeId === "string" && p.nodeId.length > 0 && p.nodeId.length <= 100
        ? p.nodeId
        : null;
    const region = typeof p.fromId === "string" ? REGION_BY_ID.get(p.fromId) : undefined;
    const tier = integerIn(p.tier, 1, MORTAL_TIER_MAX);
    const enemies = stringList(p.enemies);
    const tags = stringList(p.eventTags);
    const boss = typeof p.boss === "string" ? enemyDef(p.boss) : undefined;
    if (
      nodeId === null ||
      !region ||
      tier === null ||
      Math.abs(region.tier - tier) > REGION_NAME_TIER_BAND ||
      !enemies ||
      !tags ||
      !boss ||
      boss.archetype === undefined ||
      boss.tier > MORTAL_TIER_MAX ||
      nodeIds.has(nodeId) ||
      regionIds.has(region.id) ||
      !enemies.every((id) => {
        const def = enemyDef(id);
        return def !== undefined && def.archetype === undefined && def.tier <= MORTAL_TIER_MAX;
      }) ||
      !tags.every((tag) => EVENT_TAGS.has(tag))
    ) {
      return null;
    }

    nodeIds.add(nodeId);
    regionIds.add(region.id);
    chain.push({
      nodeId,
      fromId: region.id,
      name: region.name,
      tier,
      enemies,
      boss: boss.id,
      archetype: boss.archetype,
      eventTags: tags,
    });
  }

  if (chain.length !== shape.tiers.length) return null;
  for (let i = 0; i < chain.length; i += 1) {
    const seat = shape.tiers[i]!;
    if (i === 0 ? chain[i]!.tier !== seat : Math.abs(chain[i]!.tier - seat) > 1) {
      return null;
    }
  }

  const seenBosses = new Set<string>();
  const bossFallbackAt: number[] = [];
  for (let i = 0; i < chain.length; i += 1) {
    const boss = chain[i]!.boss;
    if (seenBosses.has(boss)) bossFallbackAt.push(i);
    else seenBosses.add(boss);
  }

  return {
    seed,
    chain,
    shapeId: shape.id,
    shapeName: shape.name,
    rhythmId: rhythm.id,
    rhythmName: rhythm.name,
    ruleId: rule.id,
    ruleName: rule.name,
    rules: rule.rules,
    bias,
    bossFallbackAt,
  };
}

/**
 * 把存档里的路线进度修成当前世界的连续前缀。
 *
 * `mortalCleared` 是解锁凭据而不是历史清单:只保留从首段开始一段不缺的节点。
 * 乱序与重复按路线顺序重排;首个断档之后即使有记录也不再作数,
 * 否则手改档只要写上后段 id,就能直接越过未走的前置。
 */
export function restoreMortalCleared(raw: unknown, world: MortalWorld | null): string[] {
  if (!world || !Array.isArray(raw)) return [];
  const saved = new Set(raw.filter((id): id is string => typeof id === "string"));
  /*
   * 前进顺序与本世行走顺序同源（逆行契让起点在 chain 末端）：
   * 否则签了逆行契的一世读档会把整条进度截成空（旧实现只认 chain 原序前缀）。
   */
  const order = routeOrderOf(world.chain.map((p) => p.nodeId));
  const prefix: string[] = [];
  for (const nodeId of order) {
    if (!saved.has(nodeId)) break;
    prefix.push(nodeId);
  }
  return prefix;
}

/**
 * 修出可供生成门比新的旧世界历史。
 *
 * 存档里按旧到新排列。坏树只丢那一棵,不拖垮整份历史;当前世界与重复种子
 * 从历史剔除,再从尾部截到最近四世。这样跨刷新仍能避开前三世,
 * 存档的增长又有硬上限。
 */
export function restoreMortalWorldHistory(
  raw: unknown,
  current: MortalWorld | null,
): MortalWorld[] {
  if (!Array.isArray(raw)) return [];
  const seeds = new Set<number>(current ? [current.seed] : []);
  const newestFirst: MortalWorld[] = [];
  for (let i = raw.length - 1; i >= 0 && newestFirst.length < MORTAL_WORLD_HISTORY_LIMIT; i -= 1) {
    const world = restoreMortalWorld(raw[i]);
    if (!world || seeds.has(world.seed)) continue;
    seeds.add(world.seed);
    newestFirst.push(world);
  }
  return newestFirst.reverse();
}
