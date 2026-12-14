/**
 * 形式化验证 · 战斗状态机核心不变量（CM 组）
 *
 * ## 为什么单开一组
 *
 * `combatStateLaws.spec`（CB-1~CB-6）扫的是**受控强度档**上的回合上界、终局分类、
 * 血量百分比与遥测上下界。它没有回答状态机这一层的四个问题：
 *
 * ```text
 * 0 血之后还能不能行动      CB 只看了末行与 php ∈ [0,1]；没问「死侧之后还有没有行」，
 *                          也没问「反击/追击/技能附加效果会不会绕过阵亡」。
 * 状态账本对不对得上        遥测只有累计量；没人把「承伤 − 吸收 = 掉血 + 治疗 + 铁壁回生」
 *                          这条账逐场核过，过量致死的残差也没登记。
 * 护盾的逐笔行为            吸收 = min(伤害, 余额) 只在「开场一次盾」上被上界夹过，
 *                          没有把「一笔伤害只能吃掉它那么多」与「余额 ≤ 上限」分开量。
 * 行与遥测同源              战报行里的伤害合计、行数、治疗/护盾行是否真的与遥测同一批
 *                          事件，只在 fuzz 的最小复现与复合构筑抽样里核过。
 * ```
 *
 * 故本组只读**对外可观察的两个出口** —— `CombatResult.log`（每行的 `t` / `side` /
 * `dmg` / `php` / `ehp`）与 `CombatResult.stats`（双方遥测）—— 不读 `Fighter` 的内部
 * 字段。这不是退让：玩家能看到的只有这两样，任何状态机错误最终都必须在这两样上显形，
 * 否则它就不是可被感知的契约。
 *
 * ## 不变量（CM-1~CM-15）
 *
 * ```text
 * CM-1  0 血即终局（位置性）：首条 php=0 或 ehp=0 的行之后恰有一行 sys 终局，
 *       且末行类型与胜负一致。来源 core/combat.ts:679-801。定义域：400 场（见下），
 *       其中 325 场玩家阵亡 / 52 场敌人阵亡。
 * CM-2  死侧不出手（逐行前态）：任何 side ≠ sys 的行，其出手侧在前一行快照里气血 > 0
 *       —— 反击、追击、连击、震慑、技能附加效果（含 drain 治疗 / bleed 伤害）全部是行，
 *       故这一条同时覆盖它们。来源 core/combat.ts:467-514、518-521、647-676。
 * CM-3  气血账本：residual = taken − absorbed − (start − final + healed + 铁壁次数)。
 *       存活侧 residual = 0（精确闭合）；阵亡侧 residual ∈ [0, (1+铁壁次数)·biggestHitTaken]
 *       —— 下界即「没有被治疗复活」，上界即「过量致死的浪费不超过那几记的最大单伤」。
 *       来源 core/combat.ts:284-338（含 300-304 的铁壁回生）。定义域：400 场 × 双方 = 800 份。
 * CM-4  护盾逐笔：吸收 = min(伤害, 护盾余额)，余额 ≤ maxHp × shieldCapRatio；
 *       cap=0 时恒 0；真伤（pierce）绕过护盾、吸收恒 0。来源 core/combat.ts:262-265、
 *       284-297、400-413。定义域：3 伤害 × 4 cap + 2 cap × 3 回合 + 3 回合真伤 = 21 格。
 * CM-5  回合与终局：rounds ∈ [1, maxRounds]；双方都活着 ⇔ 回合耗尽 ⇔ 守方胜（win=false，
 *       末行是「遁走」的 lose）；win=true 只可能发生在敌人 0 血且玩家 > 0 时。
 *       来源 core/combat.ts:190、732-783。定义域：5 个回合上限 × 5 种战形 + 默认规则 = 26 场。
 * CM-6  治疗 ≤ 缺失：在「只有法宝回春、无伤害」的受控域里
 *       healed = min(初始缺失, 触发次数 × 单次量 × healMult)，且每场 ≤ 初始缺失。
 *       来源 core/combat.ts:317-338、577-579。定义域：4 起始气血 × 3 healMult = 12 场。
 * CM-7  溢疗成盾：一次触发把「治疗量 − 实际补血」按 overhealShield 折成护盾，
 *       再被 cap 夹住；随后可吸收 ≤ min(折成量, cap×maxHp, 之后的总伤害)。
 *       来源 core/combat.ts:263-265、327-331。定义域：3 conv × 4 cap = 12 场。
 * CM-8  multi 段数 = 声明数：一次 multi 声明恰 3 段（主段 1 + 追打 2），段数不因闪避而变；
 *       段内伤害各自掷闪避/暴击（2^3 条向量），敌我任一阵亡则截断且 ≤ 3。
 *       来源 core/combat.ts:650-654、638-641。定义域：8 向量 × 3 回合上限 + 2 个截断场 = 26 场。
 * CM-9  行 ↔ 遥测双射（伤害/闪避）：逐侧「带 dmg 的行数 = hitsLanded」、
 *       「dodge 行数 = 本侧 missedHits = 对方 dodges」；精确整数域里还要求
 *       「行内伤害合计 = dealt」。来源 core/combat.ts:305-313、371-377、413-420、
 *       551-573、666-675。定义域：400 场 × 双方 + 3 档闪避 × 4 种子 + 15 场精确算术。
 * CM-10 气血变化必有行：任何行间气血上升只发生在 heal 行；任何行间气血下降只发生在
 *       带 dmg 的行（无铁壁、无吸血/回合回复的域 —— 那三条是既有口径的沉默通道，见边界）。
 *       来源 core/combat.ts:535-539、541-611、648-676。定义域：8 法宝回春 + 1 次技能 drain = 9 场。
 * CM-11 起盾与吸收同源：吸收 > 0 ⇒ 该侧至少有一条 `t="shield"` 的起盾行；
 *       无任何起盾来源时吸收恒为 0；法宝盾每次触发一行、吸收 ≤ 累计起盾量。
 *       来源 core/combat.ts:267-274、574-579、655-657。定义域：400 场 × 双方 + 5 无来源场 + 1 法宝盾场。
 * CM-12 终局行与结果同源：末行 `php` 与 `CombatResult.playerHpPct` 逐位相等（同一个
 *       hpPct 出口）；win ⇔ 末行是 win；全场恰一条 win/lose 行。
 *       来源 core/combat.ts:218-236、772-801。定义域：400 场。
 * CM-13 铁壁共鸣：0 血回生的唯一合法通道 —— 只玩家、只一次、只回到 1 点；
 *       带不带 `ironwallBrace` 的对照组差一条 proc 行与一次死亡。来源 core/combat.ts:299-304。
 * CM-14 F58 父版本差分：父版本（67d020df）反击之后没有 attacker 阵亡检查、act 在技能
 *       附加效果前也没有 self 阵亡检查 —— 0 血侧继续追击、吸血复活、反判胜；
 *       现实现同一份最小反例判负且死侧零行。来源父版本 core/combat.ts:461-504、615-645。
 * CM-15 F79 父版本差分：父版本（29838a1f）接触类附加效果不看命中 —— 被闪避的
 *       bleed/drain/stun 仍结算；现实现闪避后三项遥测全为 0、无对应行。
 *       来源父版本 core/combat.ts:627-664。
 * ```
 *
 * ## 定义域与随机源
 *
 * 两类随机源，各自负责它能负责的那一半：
 *
 * - **精确随机源**（`ExactRng`）：只有概率 1 为真，其余全假，伤害浮动取 0。于是每一笔
 *   伤害都是整数、可闭式算出，护盾/治疗/多段的期望值可以写等式而不是不等式。
 * - **语义随机源**（`SegmentRng`）：按**概率值**识别掷骰点（0.95 = 封顶闪避，0.5 =
 *   stun 二掷），不按调用序号 —— 实现里抽取顺序改变不会误红，契约改变才红。
 * - 主网格用真种子 `mulberry32`：5 种玩家构筑 × 5 种敌档 × 4 组规则 × 4 个种子 = 400 场，
 *   覆盖「玩家先死 / 敌人先死 / 打到回合耗尽」三类终局，并含 F58 形状的低血高反击构筑。
 *
 * ## 与既有判据的分工
 *
 * - `formal/combatStateLaws`（CB-1~CB-6）守受控强度档的回合/终局/百分比/遥测上下界；
 *   本组不重证那些界，只补状态机层（位置性、账本、逐笔护盾、行↔遥测双射）。
 * - `fuzz/combatFuzz` 在 500 场复合构筑上对账「dealt = 对方 taken」「闪避/会心/反击行数
 *   = 计数器」；本组把其中两个方向收成逐侧双射，并补上它没量的**伤害行数 = hitsLanded**。
 * - `fuzz/combatSkillLogFuzz`（B19/F32）给的是「技能 bleed 的伤害凭空出现 / shield 与
 *   drain 不落字」的最小复现；本组的 CM-9/CM-10/CM-11 把同一件事扩成有限域与精确算术。
 * - `property/combatDeathTerminalResidual`（F58 属性化）与 `fuzz/combatStatusFuzz` 守
 *   「阵亡即终局」的随机可达域；CM-1/CM-2/CM-14 给它补上位置性的形式化与父版本差分。
 * - `formal/skillHitLaws`（SH-1~SH-4）已枚举 F79 的命中门与 2^3 段向量；CM-8/CM-15
 *   从「段数 = 声明数」与「行↔遥测」两个角度重述，不覆盖它的掷骰点定义域。
 *
 * ## 边界（登记，不当作已证）
 *
 * - **B-CM1（沉默通道）**：`lifesteal` / `regenPerRound` / 溢疗转盾三处改气血或护盾却
 *   不落战报行 —— 前两条是既有口径（见 `property-tests.md` 的 F32 误报排除），第三条
 *   本组用 CM-7 机械核对「盾行恒 0」。故 CM-10/CM-11 都是**行 → 结算**的单方向命题，
 *   反向（结算 → 行）在全域上不成立，不写成不变量。
 * - **B-CM2（满血治疗行）**：法宝回春在满血时仍会落一行「伤势恢复」，而 `healed` 为 0。
 *   CM-6 把这一格写进定义域并断言 `healed = 0` + 行数仍为 2，不声称「heal 行必对应补血」。
 * - **B-CM3（规则入参的边界）**：`playerStartHpPct = 0` 时玩家开场就是 0 血，而开场护盾
 *   仍会起盾并落行（`core/combat.ts:267-274` 不看气血），CM-2 会在这一格上不成立。
 *   该值不在产品可达域（规则来自道途/天界/试炼，均为正比例），故定义域只取 > 0。
 * - **B-CM4（铁壁的账本）**：铁壁回生把 0 血抬到 1 点（绝对值 1，不是 maxHp 的比例），
 *   CM-3 用「铁壁次数」入账；一次触发后仍可能再过量致死，故阵亡侧残差上界乘
 *   `(1 + 铁壁次数)`。
 * - 父版本差分都是**等价判据转录**，不执行父版本源码（与 SA-10 / DV 组同一纪律）。
 *
 * 状态：CM-1~CM-15 全部已证，未发现新反例；B-CM1~B-CM4 为登记边界。
 * 运行：`bun run test -- src/core/formal/combatMachineLaws.spec.ts`。
 */
import { beforeAll, describe, expect, it } from "vite-plus/test";
import type {
  ArtifactDef,
  CombatantSnap,
  CombatResult,
  CombatRules,
  CombatSideStats,
  CombatSkill,
  StatMods,
} from "@/types";
import { enemyDef } from "@/data/enemies";
import { MAX_COMBAT_ROUNDS } from "@/data/constants";
import { makeEnemySnap, resolveCombat } from "@/core/combat";
import { mulberry32, RandomService } from "@/utils/random";
import { gn, toNum } from "@/utils/gnum";
import { playerSnap } from "@/test/specKit";

const seeded = (seed: number): RandomService => new RandomService(mulberry32(seed));

/**
 * 精确随机源：概率 1 必中、其余全假，伤害浮动取 0。
 *
 * 于是「攻击 200、防御 0、无增减伤」的对局里每一笔伤害恰为 200 —— 护盾、治疗、
 * 多段的期望值可以写等式。若哪天 `strike` 里多乘了一个随机项，这些等式会红。
 */
class ExactRng extends RandomService {
  constructor() {
    super(() => 0.5);
  }

  override chance(p: number): boolean {
    return p >= 1;
  }

  override float(): number {
    return 0;
  }

  override next(): number {
    return 0.5;
  }
}

/**
 * 语义随机源：按概率值认掷骰点。
 *
 * - `chance(0.95)`（封顶闪避）按 `rolls` 队列逐次返回 —— 每段一次；
 * - `chance(0.5)`（stun 二掷）取 `stunRoll`；
 * - `chance(≥1)` 必真（技能 rate=1），其余（会心 0.05 / 连击 / 反击 / 震慑）全假。
 *
 * 不按调用序号：实现里先掷哪一颗骰子不影响「第几段闪避」这个语义。
 */
class SegmentRng extends RandomService {
  private readonly rolls: boolean[];
  private readonly stunRoll: boolean;
  dodgeDraws = 0;

  constructor(rolls: boolean[], stunRoll = true) {
    super(() => 0.5);
    this.rolls = [...rolls];
    this.stunRoll = stunRoll;
  }

  override chance(p: number): boolean {
    if (p >= 1) return true;
    if (p <= 0) return false;
    if (Math.abs(p - 0.95) < 1e-12) {
      this.dodgeDraws += 1;
      return this.rolls.shift() ?? false;
    }
    if (Math.abs(p - 0.5) < 1e-12) return this.stunRoll;
    return false;
  }

  override float(): number {
    return 0;
  }

  override next(): number {
    return 0.5;
  }
}

interface SnapOpts {
  attack?: number;
  defense?: number;
  maxHp?: number;
  speed?: number;
  mods?: StatMods;
  skills?: CombatSkill[];
  artifacts?: CombatantSnap["artifacts"];
  comboArt?: string;
  ironwallBrace?: boolean;
}

function snap(name: string, isPlayer: boolean, opts: SnapOpts = {}): CombatantSnap {
  return {
    name,
    icon: "x",
    isPlayer,
    speed: opts.speed ?? 1,
    attack: gn(opts.attack ?? 100),
    defense: gn(opts.defense ?? 0),
    maxHp: gn(opts.maxHp ?? 100_000),
    mods: opts.mods ?? {},
    skills: opts.skills ?? [],
    artifacts: opts.artifacts,
    comboArt: opts.comboArt,
    ironwallBrace: opts.ironwallBrace,
  };
}

/** 法宝夹具 —— 只写被测的数值，品阶/祭炼都取凡品零重（倍率 1） */
function artifactOf(
  id: string,
  interval: number,
  effect: ArtifactDef["active"]["effect"],
): ArtifactDef {
  return {
    id,
    name: `探针法宝${id}`,
    desc: "",
    icon: "x",
    quality: "mortal",
    fromTier: 0,
    passive: {},
    active: { name: "探针神通", desc: "", interval, effect },
  };
}

type Side = "p" | "e";

const sideStats = (result: CombatResult, side: Side): CombatSideStats =>
  side === "p" ? result.stats!.player : result.stats!.enemy;

const lastRow = (result: CombatResult) => result.log[result.log.length - 1]!;

/** 战报行上的伤害是格式化后的字符串；精确域里都是整数，直接取数（与 B19 同一读法） */
const damageOf = (entry: { dmg?: string }): number => Number(entry.dmg!.replace(/,/g, ""));

interface GridFight {
  label: string;
  player: CombatantSnap;
  enemy: CombatantSnap;
  rules?: CombatRules;
  result: CombatResult;
  maxRounds: number;
  startHpPct: number;
  playerMaxHp: number;
  /** 含 `enemyHpMult` 后的敌人最大气血 */
  enemyMaxHp: number;
}

/**
 * 主网格：5 种玩家构筑 × 5 种敌档 × 4 组规则 × 4 个种子 = 400 场。
 *
 * 构筑里刻意放了一份 F58 形状（低血、连击、吸血、反击）与一份厚盾构筑；
 * 敌档含真 Boss（20 层双倍危地）与一只高攻反击兽 —— 三条终局路径都要被打到。
 */
const GRID: GridFight[] = [];

const PLAYER_BUILDS: { label: string; snap: CombatantSnap }[] = [
  { label: "weak", snap: playerSnap(0.2) },
  { label: "mid", snap: playerSnap(1) },
  { label: "strong", snap: playerSnap(3) },
  {
    label: "f58",
    snap: {
      ...playerSnap(1),
      maxHp: gn(100),
      attack: gn(50),
      mods: { comboRate: 1, lifesteal: 0.5, counterRate: 1 },
    },
  },
  {
    label: "shield",
    snap: { ...playerSnap(1), maxHp: gn(5000), mods: { shieldOnStart: 0.5 } },
  },
];

const ENEMY_BUILDS: { label: string; snap: CombatantSnap }[] = [
  { label: "wolf1", snap: makeEnemySnap(enemyDef("e_wolf")!, 1, 1) },
  { label: "wolf5x2", snap: makeEnemySnap(enemyDef("e_wolf")!, 5, 2) },
  { label: "hmdemon10", snap: makeEnemySnap(enemyDef("e_hmdemon")!, 10, 1) },
  { label: "hmdemon20x2", snap: makeEnemySnap(enemyDef("e_hmdemon")!, 20, 2) },
  {
    label: "counter",
    snap: {
      ...makeEnemySnap(enemyDef("e_wolf")!, 3, 1),
      attack: gn(500),
      mods: { counterRate: 1 },
    },
  },
];

const RULE_SETS: { label: string; rules?: CombatRules }[] = [
  { label: "default" },
  { label: "start1%", rules: { playerStartHpPct: 0.01 } },
  { label: "start30%", rules: { playerStartHpPct: 0.3 } },
  { label: "maxRounds3", rules: { maxRounds: 3 } },
];

beforeAll(() => {
  for (const build of PLAYER_BUILDS) {
    for (const enemy of ENEMY_BUILDS) {
      for (const rule of RULE_SETS) {
        for (const seed of [1, 2, 3, 4]) {
          GRID.push({
            label: `${build.label}/${enemy.label}/${rule.label}/s${seed}`,
            player: build.snap,
            enemy: enemy.snap,
            rules: rule.rules,
            result: resolveCombat(build.snap, enemy.snap, seeded(seed), rule.rules),
            maxRounds: rule.rules?.maxRounds ?? MAX_COMBAT_ROUNDS,
            startHpPct: rule.rules?.playerStartHpPct ?? 1,
            playerMaxHp: toNum(build.snap.maxHp),
            enemyMaxHp: toNum(enemy.snap.maxHp) * (rule.rules?.enemyHpMult ?? 1),
          });
        }
      }
    }
  }
});

describe("不变量 CM-1 / CM-2:0 血即终局、死侧不出手", () => {
  it("CM-1 首条 0 血行之后恰有一行 sys 终局；末行类型与胜负一致", () => {
    let fights = 0;
    let pDeaths = 0;
    let eDeaths = 0;
    let timeouts = 0;
    for (const fight of GRID) {
      fights += 1;
      const log = fight.result.log;
      const zero = log.findIndex((row) => row.php === 0 || row.ehp === 0);
      if (zero < 0) {
        timeouts += 1;
        expect(fight.result.rounds, `${fight.label} 无人阵亡却不是回合耗尽`).toBe(fight.maxRounds);
        expect(fight.result.win, `${fight.label} 无人阵亡却判胜`).toBe(false);
        expect(lastRow(fight.result).t, `${fight.label} 无阵亡时末行`).toBe("lose");
        expect(lastRow(fight.result).php).toBeGreaterThan(0);
        expect(lastRow(fight.result).ehp).toBeGreaterThan(0);
        continue;
      }
      const playerZero = log[zero]!.php === 0;
      if (playerZero) pDeaths += 1;
      else eDeaths += 1;
      /* 位置性：首条 0 血行之后只有一行 —— 终局行。多一行就是死侧还在产出事件 */
      expect(zero, `${fight.label} 0 血之后还有多行`).toBe(log.length - 2);
      const tail = log.slice(zero + 1);
      expect(tail.length, `${fight.label} 0 血之后的行数`).toBe(1);
      expect(tail[0]!.side, `${fight.label} 终局行不是 sys`).toBe("sys");
      expect(tail[0]!.t, `${fight.label} 终局行类型`).toBe(playerZero ? "lose" : "win");
      /* 死侧之后零行：tail 只有 sys，故「0 血侧不再行动」的四种来源（反击/追击/
         连击/技能附加效果）全部被这一条覆盖 —— 它们都会落成 side ≠ sys 的行 */
      const afterDeath = log.slice(zero + 1).filter((row) => row.side !== "sys");
      expect(afterDeath.length, `${fight.label} 死侧 0 血后仍有行`).toBe(0);
      expect(fight.result.win, `${fight.label} 胜负与阵亡侧不符`).toBe(!playerZero);
      const deadFinal = playerZero ? lastRow(fight.result).php : lastRow(fight.result).ehp;
      expect(deadFinal, `${fight.label} 阵亡侧末行气血不为 0`).toBe(0);
    }
    expect(fights, "定义域下限：主网格 400 场").toBeGreaterThanOrEqual(400);
    expect(pDeaths, "没有一场玩家阵亡，CM-1 的阵亡分支未真正被检验").toBeGreaterThanOrEqual(300);
    expect(eDeaths, "没有一场敌人阵亡，CM-1 的胜局分支未真正被检验").toBeGreaterThanOrEqual(40);
    expect(timeouts, "没有一场回合耗尽，CM-1 的僵局分支未真正被检验").toBeGreaterThanOrEqual(15);
  });

  it("CM-2 任一非 sys 行的出手侧，在前一行快照里气血为正", () => {
    let lines = 0;
    let deathFights = 0;
    for (const fight of GRID) {
      let prevP = fight.startHpPct;
      let prevE = 1;
      for (const row of fight.result.log) {
        if (row.side !== "sys") {
          const pre = row.side === "p" ? prevP : prevE;
          expect(
            pre,
            `${fight.label}：0 血侧仍出手 —— ${row.t}/${row.side}「${row.text.slice(0, 30)}」`,
          ).toBeGreaterThan(0);
          lines += 1;
        }
        prevP = row.php;
        prevE = row.ehp;
      }
      if (fight.result.log.some((row) => row.php === 0 || row.ehp === 0)) deathFights += 1;
    }
    expect(lines, "定义域下限：主网格非 sys 战报行").toBeGreaterThanOrEqual(1900);
    expect(deathFights, "没有阵亡场，CM-2 没被阵亡路径检验").toBeGreaterThanOrEqual(340);
  });
});

describe("不变量 CM-3:气血账本（HP 非负、不可复活、过量致死有界）", () => {
  it("CM-3 存活侧账本精确闭合；阵亡侧残差 ∈ [0, (1+铁壁次数)·最大单伤]", () => {
    let checks = 0;
    let surviveExact = 0;
    let deadBounded = 0;
    for (const fight of GRID) {
      const last = lastRow(fight.result);
      const ironwall = fight.result.log.filter((row) => row.text.includes("铁壁共鸣")).length;
      for (const side of ["p", "e"] as const) {
        const stats = sideStats(fight.result, side);
        const taken = toNum(stats.taken);
        const absorbed = toNum(stats.shieldAbsorbed);
        const healed = toNum(stats.healed);
        const maxHp = side === "p" ? fight.playerMaxHp : fight.enemyMaxHp;
        const start = side === "p" ? maxHp * fight.startHpPct : maxHp;
        const pct = side === "p" ? last.php : last.ehp;
        const final = pct * maxHp;
        const ironwallBonus = side === "p" ? ironwall : 0;
        /* 每一次 applyDamage 掉 (dmg − absorbed)，每一次 healSelf 加 applied，铁壁 +1；
           故 residual 恰是「过量致死没掉成的那部分血」 */
        const residual = taken - absorbed - (start - final + healed + ironwallBonus);
        const tol = 1e-9 * Math.max(1, start + taken);
        expect(Number.isFinite(pct), `${fight.label}/${side} 末行气血非有限`).toBe(true);
        expect(pct, `${fight.label}/${side} 末行气血为负`).toBeGreaterThanOrEqual(0);
        expect(pct, `${fight.label}/${side} 末行气血超过 1`).toBeLessThanOrEqual(1);
        if (pct > 0) {
          /* 存活侧从未被 subClamp 夹过，账本应逐式闭合 —— 任何多出来的气血都只能
             来自「凭空治疗 / 复活」，任何少掉的气血都只能来自「没记账的伤害」 */
          expect(
            Math.abs(residual),
            `${fight.label}/${side} 存活侧账本不闭合：residual=${residual}`,
          ).toBeLessThanOrEqual(tol);
          surviveExact += 1;
        } else {
          expect(
            residual,
            `${fight.label}/${side} 阵亡侧账本为负 —— 死之后被治疗复活了`,
          ).toBeGreaterThanOrEqual(-tol);
          const biggest = toNum(stats.biggestHitTaken);
          expect(
            residual,
            `${fight.label}/${side} 过量致死超过 ${1 + ironwallBonus} 记最大单伤`,
          ).toBeLessThanOrEqual((1 + ironwallBonus) * biggest + tol);
          deadBounded += 1;
        }
        checks += 1;
      }
    }
    expect(checks, "定义域下限：400 场 × 双方遥测").toBeGreaterThanOrEqual(800);
    expect(surviveExact, "存活侧样本太少，CM-3 的精确闭合未真正被检验").toBeGreaterThanOrEqual(300);
    expect(deadBounded, "阵亡侧样本太少，CM-3 的过量上界未真正被检验").toBeGreaterThanOrEqual(300);
  });
});

describe("不变量 CM-4:护盾吸收 ≤ 伤害、≤ 余额、余额 ≤ 上限", () => {
  const MAX_HP = 1000;
  const shielded = snap("护盾桩", true, {
    attack: 1,
    maxHp: MAX_HP,
    speed: 1,
    mods: { shieldOnStart: 1 },
  });
  const attacker = (attack: number, effect?: CombatSkill["effect"]): CombatantSnap =>
    snap("攻方", false, {
      attack,
      maxHp: 1e9,
      speed: 100,
      skills: effect ? [{ name: "破空", mult: 1, rate: 1, effect }] : [],
    });

  it("CM-4 吸收 = min(伤害, 余额)；cap=0 恒 0；真伤不吸收", () => {
    let cells = 0;
    let saturated = 0;
    let damageLimited = 0;
    /* 一回合：开场盾被夹到 cap×maxHp，只挨一笔伤害 —— 吸收必须恰为两项的最小值 */
    for (const attack of [50, 200, 700]) {
      for (const cap of [0, 0.25, 0.5, 1]) {
        const result = resolveCombat(shielded, attacker(attack), new ExactRng(), {
          shieldCapRatio: cap,
          maxRounds: 1,
        });
        const absorbed = toNum(result.stats!.player.shieldAbsorbed);
        const expected = Math.min(cap * MAX_HP, attack);
        expect(absorbed, `attack=${attack}/cap=${cap} 吸收不等于 min(伤害, 余额)`).toBeCloseTo(
          expected,
          9,
        );
        expect(absorbed, `attack=${attack}/cap=${cap} 吸收超过这一笔伤害`).toBeLessThanOrEqual(
          attack,
        );
        expect(absorbed, `attack=${attack}/cap=${cap} 吸收超过护盾余额`).toBeLessThanOrEqual(
          cap * MAX_HP + 1e-9,
        );
        expect(result.playerHpPct, `attack=${attack}/cap=${cap} 掉血与吸收不互补`).toBeCloseTo(
          (MAX_HP - (attack - expected)) / MAX_HP,
          9,
        );
        if (absorbed === cap * MAX_HP && absorbed < attack) saturated += 1;
        if (absorbed === attack && absorbed < cap * MAX_HP) damageLimited += 1;
        cells += 1;
      }
    }
    /* 多回合：同一层盾被逐笔吃掉，合计仍 = min(余额, 这几回合的总伤害) */
    for (const cap of [0.25, 0.5]) {
      for (const rounds of [1, 2, 3]) {
        const result = resolveCombat(shielded, attacker(200), new ExactRng(), {
          shieldCapRatio: cap,
          maxRounds: rounds,
        });
        const absorbed = toNum(result.stats!.player.shieldAbsorbed);
        const expected = Math.min(cap * MAX_HP, 200 * rounds);
        expect(absorbed, `cap=${cap}/R=${rounds} 多回合吸收`).toBeCloseTo(expected, 9);
        expect(result.playerHpPct, `cap=${cap}/R=${rounds} 末行气血`).toBeCloseTo(
          (MAX_HP - (200 * rounds - expected)) / MAX_HP,
          9,
        );
        cells += 1;
      }
    }
    /* 真伤：护盾行仍在，但一笔都不吸收（bypassShield） */
    for (const rounds of [1, 2, 3]) {
      const result = resolveCombat(shielded, attacker(200, "pierce"), new ExactRng(), {
        shieldCapRatio: 0.5,
        maxRounds: rounds,
      });
      const stats = result.stats!.player;
      expect(toNum(stats.shieldAbsorbed), `真伤第 ${rounds} 回合仍被护盾吸收`).toBe(0);
      expect(toNum(stats.pierceTaken), "真伤承伤与总伤害不一致").toBeCloseTo(200 * rounds, 9);
      expect(toNum(stats.taken), "真伤总承伤").toBeCloseTo(200 * rounds, 9);
      cells += 1;
    }
    expect(saturated, "没有一格被余额夹住，CM-4 的上限分支未真正被检验").toBeGreaterThanOrEqual(1);
    expect(
      damageLimited,
      "没有一格被伤害夹住，CM-4 的「吸收不超过伤害」未真正被检验",
    ).toBeGreaterThanOrEqual(1);
    expect(cells, "定义域下限：CM-4 的 21 格").toBeGreaterThanOrEqual(21);
  });
});

describe("不变量 CM-5:回合上界与平局分类（守方胜）", () => {
  const stalemateP = snap("僵持者", true, { attack: 0, maxHp: 1000, speed: 100 });
  const stalemateE = snap("僵持敌", false, { attack: 0, maxHp: 1000, speed: 1 });
  const aheadP = snap("领先者", true, { attack: 100, maxHp: 1000, speed: 100 });
  const aheadE = snap("肉山", false, { attack: 0, maxHp: 1e9, speed: 1 });
  const behindP = snap("落后者", true, { attack: 0, maxHp: 1000, speed: 100 });
  const behindE = snap("强敌", false, { attack: 100, maxHp: 1e9, speed: 1 });
  const winnerP = snap("强者", true, { attack: 1000, maxHp: 1000, speed: 100 });
  const winnerE = snap("脆皮", false, { attack: 0, maxHp: 100, speed: 1 });
  const loserP = snap("脆皮", true, { attack: 0, maxHp: 100, speed: 1 });
  const loserE = snap("强者", false, { attack: 1000, maxHp: 1e9, speed: 100 });
  const shapes = [
    { label: "stalemate", p: stalemateP, e: stalemateE },
    { label: "ahead", p: aheadP, e: aheadE },
    { label: "behind", p: behindP, e: behindE },
    { label: "win", p: winnerP, e: winnerE },
    { label: "lose", p: loserP, e: loserE },
  ] as const;

  it("CM-5 rounds ∈ [1, maxRounds]；双方存活 ⇔ 回合耗尽 ⇔ 守方胜", () => {
    let fights = 0;
    let timeouts = 0;
    let aheadTimeouts = 0;
    let wins = 0;
    let deaths = 0;
    for (const maxRounds of [1, 2, 3, 7, 50]) {
      for (const shape of shapes) {
        const result = resolveCombat(shape.p, shape.e, new ExactRng(), { maxRounds });
        const last = lastRow(result);
        fights += 1;
        expect(Number.isInteger(result.rounds), `${shape.label}/R${maxRounds} 回合数非整数`).toBe(
          true,
        );
        expect(result.rounds, `${shape.label}/R${maxRounds} 回合数下界`).toBeGreaterThanOrEqual(1);
        expect(result.rounds, `${shape.label}/R${maxRounds} 超过回合上限`).toBeLessThanOrEqual(
          maxRounds,
        );
        const bothAlive = last.php > 0 && last.ehp > 0;
        if (bothAlive) {
          timeouts += 1;
          expect(result.rounds, `${shape.label}/R${maxRounds} 双方存活却提前结束`).toBe(maxRounds);
          expect(result.win, `${shape.label}/R${maxRounds} 回合耗尽却判玩家胜`).toBe(false);
          expect(last.t, `${shape.label}/R${maxRounds} 回合耗尽的末行`).toBe("lose");
          expect(last.text, `${shape.label}/R${maxRounds} 应说明对方遁走`).toContain("遁走");
          if (shape.label === "ahead") {
            aheadTimeouts += 1;
            /* 玩家气血满、敌人已被磨掉血，仍判负 —— 这就是「平局按守方胜」 */
            expect(last.php, "领先者气血不是满的，夹具前提变了").toBe(1);
            expect(toNum(result.stats!.player.dealt), "领先者没有打出伤害").toBeGreaterThan(0);
            expect(toNum(result.stats!.player.taken), "领先者不该挨打").toBe(0);
          }
        } else if (last.php === 0) {
          deaths += 1;
          expect(result.win, `${shape.label}/R${maxRounds} 玩家阵亡却判胜`).toBe(false);
          expect(last.t, `${shape.label}/R${maxRounds} 玩家阵亡的末行`).toBe("lose");
        } else {
          expect(last.ehp, `${shape.label}/R${maxRounds} 敌人阵亡却未归零`).toBe(0);
          expect(result.win, `${shape.label}/R${maxRounds} 敌人阵亡却判负`).toBe(true);
          expect(last.t, `${shape.label}/R${maxRounds} 胜局末行`).toBe("win");
          wins += 1;
        }
      }
    }
    /* 默认规则：50 回合上限 */
    const byDefault = resolveCombat(stalemateP, stalemateE, new ExactRng());
    expect(byDefault.rounds, "默认规则不是 50 回合").toBe(MAX_COMBAT_ROUNDS);
    expect(byDefault.win).toBe(false);
    fights += 1;
    timeouts += 1;
    expect(timeouts, "僵局样本太少，CM-5 的平局分类未真正被检验").toBeGreaterThanOrEqual(10);
    expect(aheadTimeouts, "领先却告负的样本太少").toBeGreaterThanOrEqual(4);
    expect(wins, "没有胜局样本").toBeGreaterThanOrEqual(5);
    expect(deaths, "没有玩家阵亡样本").toBeGreaterThanOrEqual(5);
    expect(fights, "定义域下限：5 上限 × 5 战形 + 默认").toBeGreaterThanOrEqual(26);
  });
});

describe("不变量 CM-6:治疗不超过缺失气血", () => {
  const MAX_HP = 1000;
  const healArt = artifactOf("heal12", 4, { type: "heal", pctMaxHp: 0.12 });
  const dummy = snap("木桩", false, { attack: 0, maxHp: 1e9, speed: 0.5 });

  it("CM-6 healed = min(初始缺失, 触发次数 × 单次量 × healMult)；满血时为 0", () => {
    let cells = 0;
    let healedCells = 0;
    let saturated = 0;
    for (const startPct of [1, 0.9, 0.5, 0.1]) {
      for (const healMult of [0.5, 1, 2]) {
        const healer = snap("回春者", true, {
          attack: 1,
          maxHp: MAX_HP,
          speed: 100,
          artifacts: [{ def: healArt, level: 0 }],
        });
        const result = resolveCombat(healer, dummy, new ExactRng(), {
          playerStartHpPct: startPct,
          healMult,
          maxRounds: 8,
        });
        const missing0 = (1 - startPct) * MAX_HP;
        /* 第 4、8 回合各触发一次；每次都夹到「当时的缺失气血」，累计即 min(初始缺失, 两次之和) */
        const expected = Math.min(missing0, 2 * 120 * healMult);
        const healed = toNum(result.stats!.player.healed);
        expect(healed, `start=${startPct}/healMult=${healMult} 累计治疗`).toBeCloseTo(expected, 6);
        expect(
          healed,
          `start=${startPct}/healMult=${healMult} 治疗超过初始缺失`,
        ).toBeLessThanOrEqual(missing0 + 1e-6);
        expect(
          result.playerHpPct,
          `start=${startPct}/healMult=${healMult} 治疗量与末行气血不一致`,
        ).toBeCloseTo((MAX_HP * startPct + expected) / MAX_HP, 6);
        /* 两次触发各落一行 —— 满血那一行也落（B-CM2），不声称「行⇒补血」 */
        expect(
          result.log.filter((row) => row.t === "heal").length,
          `start=${startPct}/healMult=${healMult} 回春行数`,
        ).toBe(2);
        if (expected > 0) healedCells += 1;
        if (missing0 > 0 && Math.abs(expected - missing0) < 1e-9) saturated += 1;
        cells += 1;
      }
    }
    expect(cells, "定义域下限：4 起始气血 × 3 healMult").toBeGreaterThanOrEqual(12);
    expect(healedCells, "没有一格真的发生治疗，CM-6 在空转").toBeGreaterThanOrEqual(8);
    expect(saturated, "没有一格被缺失气血夹住，CM-6 的上界未真正被检验").toBeGreaterThanOrEqual(3);
  });
});

describe("不变量 CM-7:过量治疗转盾不超上限", () => {
  const MAX_HP = 5000;
  const bigHeal = artifactOf("heal200", 11, { type: "heal", pctMaxHp: 2 });
  const healer = snap("溢疗者", true, {
    attack: 1,
    maxHp: MAX_HP,
    speed: 100,
    artifacts: [{ def: bigHeal, level: 0 }],
  });
  const attacker = snap("攻方", false, { attack: 200, maxHp: 1e9, speed: 1 });

  it("CM-7 吸收 = min(过量×conv, cap×maxHp, 之后伤害)；conv=0 或 cap=0 时不吸收", () => {
    let cells = 0;
    let capped = 0;
    let conversionLimited = 0;
    let shieldRows = 0;
    for (const conv of [0, 0.1, 1]) {
      for (const cap of [0, 0.1, 0.25, 0.5]) {
        const result = resolveCombat(
          { ...healer, mods: { overhealShield: conv } },
          attacker,
          new ExactRng(),
          { shieldCapRatio: cap, maxRounds: 20 },
        );
        /* 第 11 回合玩家先手触发回春：此前挨了 10 记 200（缺失 2000），
           治疗量 10000 → 补 2000、过量 8000；之后 10 记 200 可被盾吃掉 */
        const overflow = 8000;
        const afterDamage = 2000;
        const expected = Math.min(overflow * conv, cap * MAX_HP, afterDamage);
        const absorbed = toNum(result.stats!.player.shieldAbsorbed);
        expect(absorbed, `conv=${conv}/cap=${cap} 溢疗转盾的吸收`).toBeCloseTo(expected, 6);
        expect(absorbed, `conv=${conv}/cap=${cap} 吸收超过余额上限`).toBeLessThanOrEqual(
          cap * MAX_HP + 1e-9,
        );
        expect(absorbed, `conv=${conv}/cap=${cap} 吸收超过之后的总伤害`).toBeLessThanOrEqual(
          afterDamage + 1e-9,
        );
        expect(toNum(result.stats!.player.healed), `conv=${conv}/cap=${cap} 补血量`).toBeCloseTo(
          2000,
          6,
        );
        expect(result.playerHpPct, `conv=${conv}/cap=${cap} 末行气血与吸收不互补`).toBeCloseTo(
          (MAX_HP - (afterDamage - expected)) / MAX_HP,
          6,
        );
        /* 溢疗转盾不落战报行 —— B-CM1 的机械证据，不是「应该有」的断言 */
        shieldRows += result.log.filter((row) => row.t === "shield").length;
        if (expected === cap * MAX_HP && expected < afterDamage) capped += 1;
        if (conv > 0 && overflow * conv < cap * MAX_HP && overflow * conv < afterDamage) {
          conversionLimited += 1;
        }
        cells += 1;
      }
    }
    expect(capped, "没有一格被 cap 夹住，CM-7 的上限分支未真正被检验").toBeGreaterThanOrEqual(2);
    expect(
      conversionLimited,
      "没有一格被 conversion 夹住，CM-7 的折算分支未真正被检验",
    ).toBeGreaterThanOrEqual(1);
    expect(shieldRows, "溢疗转盾仍落了抱盾行 —— 与 B-CM1 的登记不符").toBe(0);
    expect(cells, "定义域下限：3 conv × 4 cap").toBeGreaterThanOrEqual(12);
  });
});

describe("不变量 CM-8:multi 段数 = 技能声明次数，逐段独立", () => {
  const MAX_HP = 100_000;
  const multiPlayer = snap("风影者", true, {
    attack: 100,
    maxHp: MAX_HP,
    speed: 100,
    skills: [{ name: "风影", mult: 1, rate: 1, effect: "multi" }],
  });
  const dodgyDummy = snap("幻影", false, {
    attack: 0,
    maxHp: 1e9,
    speed: 1,
    mods: { dodgeRate: 1 },
  });

  it("CM-8 一次声明恰三段；8 条闪避向量下段数不变、命中态逐段独立", () => {
    let fights = 0;
    for (let mask = 0; mask < 8; mask += 1) {
      const vector = [0, 1, 2].map((index) => ((mask >> index) & 1) === 1);
      const dodgeCount = vector.filter(Boolean).length;
      for (const maxRounds of [1, 2, 3]) {
        /* 每回合都会重演同一条三段向量：闪避掷骰按「段」排队，故按回合数铺满队列 */
        const rng = new SegmentRng(Array.from({ length: maxRounds }, () => vector).flat());
        const result = resolveCombat(multiPlayer, dodgyDummy, rng, { maxRounds });
        const stats = result.stats!.player;
        const casts = stats.skillCasts;
        const rows = result.log.filter((row) => row.text.includes("风影"));
        expect(casts, `${vector.join("")}/R${maxRounds} 没有触发技能`).toBe(maxRounds);
        /* 段数 = 声明的 3 段 × 声明次数：闪避了哪一段都不改变段数 */
        expect(rows.length, `${vector.join("")}/R${maxRounds} 段数 ≠ 3 × 声明次数`).toBe(3 * casts);
        expect(rows.length).toBeLessThanOrEqual(3 * casts);
        expect(rng.dodgeDraws, `${vector.join("")}/R${maxRounds} 每段各掷一次闪避`).toBe(3 * casts);
        expect(result.stats!.enemy.dodges, `${vector.join("")}/R${maxRounds} 闪避计数`).toBe(
          dodgeCount * casts,
        );
        expect(stats.missedHits, `${vector.join("")}/R${maxRounds} 落空计数`).toBe(
          dodgeCount * casts,
        );
        expect(stats.hitsLanded, `${vector.join("")}/R${maxRounds} 命中段数`).toBe(
          (3 - dodgeCount) * casts,
        );
        const damageRows = result.log.filter((row) => row.side === "p" && row.dmg !== undefined);
        expect(damageRows.length, `${vector.join("")}/R${maxRounds} 伤害行数 ≠ 命中段数`).toBe(
          (3 - dodgeCount) * casts,
        );
        /* 主段 100、两段追打各 45；命中哪一段由向量决定，逐段独立 */
        const segmentDamage: number[] = vector.map((dodged, index) =>
          dodged ? 0 : index === 0 ? 100 : 45,
        );
        const perCast = segmentDamage.reduce((sum, value) => sum + value, 0);
        expect(toNum(stats.dealt), `${vector.join("")}/R${maxRounds} 伤害合计`).toBeCloseTo(
          perCast * casts,
          6,
        );
        fights += 1;
      }
    }
    /* 截断：敌人在主段就死 → 只出 1 段；出手方在主段被反击打死 → 追打不再出 */
    const glassEnemy = snap("一击倒", false, { attack: 0, maxHp: 50, speed: 1 });
    const killedEarly = resolveCombat(multiPlayer, glassEnemy, new SegmentRng([false]), {
      maxRounds: 1,
    });
    expect(
      killedEarly.log.filter((row) => row.text.includes("风影")).length,
      "敌人主段即死时仍出追打",
    ).toBe(1);
    expect(killedEarly.win).toBe(true);
    expect(lastRow(killedEarly).ehp).toBe(0);
    const puncher = snap("反杀者", false, {
      attack: 100,
      maxHp: 1e9,
      speed: 1,
      mods: { counterRate: 1 },
    });
    const playerDies = resolveCombat(
      { ...multiPlayer, maxHp: gn(1) },
      puncher,
      new SegmentRng([false]),
      { maxRounds: 1 },
    );
    const playerRows = playerDies.log.filter((row) => row.text.includes("风影"));
    expect(playerRows.length, "出手方阵亡后仍出追打").toBe(1);
    expect(playerRows.length).toBeLessThanOrEqual(3);
    expect(lastRow(playerDies).php, "出手方阵亡后气血不为 0").toBe(0);
    expect(playerDies.win).toBe(false);
    fights += 2;
    expect(fights, "定义域下限：8 向量 × 3 回合上限 + 2 截断场").toBeGreaterThanOrEqual(26);
  });
});

describe("不变量 CM-9:战报行与遥测同源（伤害/闪避双射）", () => {
  const exactFixtures: { label: string; p: CombatantSnap; e: CombatantSnap; base: number }[] = [
    {
      label: "multi+counter",
      p: snap("风影者", true, {
        attack: 100,
        maxHp: 100_000,
        speed: 100,
        skills: [{ name: "风影", mult: 1, rate: 1, effect: "multi" }],
        mods: { counterRate: 1 },
      }),
      e: snap("反击兽", false, {
        attack: 200,
        maxHp: 1e9,
        speed: 1,
        mods: { counterRate: 1 },
        skills: [{ name: "撕咬", mult: 1, rate: 1 }],
      }),
      base: 2,
    },
    {
      label: "bleed+lifesteal",
      p: snap("裂空者", true, {
        attack: 100,
        maxHp: 100_000,
        speed: 100,
        skills: [{ name: "裂空", mult: 1, rate: 1, effect: "bleed" }],
        mods: { lifesteal: 0.5, comboRate: 1, counterRate: 1 },
      }),
      e: snap("毒牙兽", false, {
        attack: 200,
        maxHp: 1e9,
        speed: 1,
        skills: [{ name: "毒牙", mult: 1, rate: 1, effect: "bleed" }],
        mods: { lifesteal: 0.5, comboRate: 1, counterRate: 1 },
      }),
      base: 2,
    },
    {
      label: "xuangang",
      p: snap("罡盾者", true, {
        attack: 100,
        maxHp: 100_000,
        speed: 100,
        comboArt: "xuangang",
        mods: { shieldOnStart: 0.5 },
      }),
      e: snap("攻方", false, { attack: 200, maxHp: 1e9, speed: 1 }),
      base: 2,
    },
    {
      label: "artifacts",
      p: snap("法宝者", true, {
        attack: 100,
        maxHp: 100_000,
        speed: 100,
        artifacts: [
          { def: artifactOf("dmg", 1, { type: "damage", mult: 2.2 }), level: 0 },
          { def: artifactOf("drain", 2, { type: "drain", mult: 2.2, healPct: 1 }), level: 0 },
        ],
      }),
      e: snap("攻方", false, { attack: 200, maxHp: 1e9, speed: 1 }),
      base: 2,
    },
    {
      label: "shield+stun",
      p: snap("镇魂者", true, {
        attack: 100,
        maxHp: 100_000,
        speed: 100,
        skills: [{ name: "镇魂", mult: 1, rate: 1, effect: "shield" }],
      }),
      e: snap("摄魂兽", false, {
        attack: 200,
        maxHp: 1e9,
        speed: 1,
        skills: [{ name: "摄魂", mult: 1, rate: 1, effect: "stun" }],
      }),
      base: 3,
    },
  ];

  it("CM-9 带 dmg 的行数 = hitsLanded、dodge 行数 = 落空数；精确域里行内合计 = dealt", () => {
    let checked = 0;
    let damageRows = 0;
    let dodgeRows = 0;
    for (const fight of GRID) {
      for (const side of ["p", "e"] as const) {
        const stats = sideStats(fight.result, side);
        const rows = fight.result.log.filter((row) => row.side === side);
        const withDamage = rows.filter((row) => row.dmg !== undefined);
        const dodges = rows.filter((row) => row.t === "dodge");
        expect(withDamage.length, `${fight.label}/${side} 伤害行数 ≠ hitsLanded`).toBe(
          stats.hitsLanded,
        );
        expect(dodges.length, `${fight.label}/${side} 闪避行数 ≠ missedHits`).toBe(
          stats.missedHits,
        );
        const opponent = side === "p" ? "e" : "p";
        expect(stats.missedHits, `${fight.label}/${side} missedHits 与对方 dodges 不互镜`).toBe(
          sideStats(fight.result, opponent).dodges,
        );
        damageRows += withDamage.length;
        dodgeRows += dodges.length;
        checked += 1;
      }
    }
    /* 精确整数域：每一笔伤害都是整数，行内合计必须逐值等于 dealt（B19 的全域版） */
    let exactFights = 0;
    for (const fixture of exactFixtures) {
      for (let offset = 0; offset < 3; offset += 1) {
        const maxRounds = fixture.base + offset;
        const result = resolveCombat(fixture.p, fixture.e, new ExactRng(), { maxRounds });
        for (const side of ["p", "e"] as const) {
          const rows = result.log.filter((row) => row.side === side && row.dmg !== undefined);
          for (const row of rows) {
            const damage = damageOf(row);
            expect(Number.isFinite(damage), `${fixture.label}/R${maxRounds} 伤害字符串不可读`).toBe(
              true,
            );
            expect(Number.isInteger(damage), `${fixture.label}/R${maxRounds} 伤害不是整数`).toBe(
              true,
            );
          }
          const sum = rows.reduce((acc, row) => acc + damageOf(row), 0);
          const stats = sideStats(result, side);
          expect(rows.length, `${fixture.label}/R${maxRounds}/${side} 行数 ≠ hitsLanded`).toBe(
            stats.hitsLanded,
          );
          expect(sum, `${fixture.label}/R${maxRounds}/${side} 行内合计 ≠ dealt`).toBeCloseTo(
            toNum(stats.dealt),
            6,
          );
        }
        exactFights += 1;
      }
    }
    /* 主网格的构筑与敌档都不带闪避词条；闪避的双射另用一组带 dodgeRate 的对局铺开 */
    let dodgeFights = 0;
    for (const dodgeRate of [0.3, 0.6, 0.95]) {
      for (const seed of [1, 2, 3, 4]) {
        const dodger = snap("游身者", true, {
          attack: 100,
          maxHp: 100_000,
          speed: 10,
          mods: { dodgeRate },
        });
        const foe = snap("游身敌", false, {
          attack: 100,
          maxHp: 100_000,
          speed: 9,
          mods: { dodgeRate: 0.3 },
        });
        const result = resolveCombat(dodger, foe, seeded(seed), { maxRounds: 5 });
        for (const side of ["p", "e"] as const) {
          const stats = sideStats(result, side);
          const dodges = result.log.filter((row) => row.side === side && row.t === "dodge");
          const opponent = side === "p" ? "e" : "p";
          expect(dodges.length, `dodgeRate=${dodgeRate}/s${seed}/${side} 闪避行数`).toBe(
            stats.missedHits,
          );
          expect(stats.missedHits, `dodgeRate=${dodgeRate}/s${seed}/${side} 落空不互镜`).toBe(
            sideStats(result, opponent).dodges,
          );
          dodgeRows += dodges.length;
        }
        dodgeFights += 1;
      }
    }
    expect(checked, "定义域下限：主网格 400 场 × 双方").toBeGreaterThanOrEqual(800);
    expect(damageRows, "主网格没有伤害行，CM-9 在空转").toBeGreaterThanOrEqual(1000);
    expect(dodgeRows, "闪避域没有闪避行，CM-9 的闪避对账未真正被检验").toBeGreaterThanOrEqual(20);
    expect(dodgeFights, "定义域下限：3 档闪避 × 4 种子").toBeGreaterThanOrEqual(12);
    expect(exactFights, "定义域下限：5 夹具 × 3 回合上限").toBeGreaterThanOrEqual(15);
  });
});

describe("不变量 CM-10:气血变化必有行（行→结算同源）", () => {
  const MAX_HP = 1000;
  const healArt = artifactOf("heal12", 4, { type: "heal", pctMaxHp: 0.12 });
  const cases: { label: string; p: CombatantSnap; e: CombatantSnap; rules: CombatRules }[] = [];
  for (const startPct of [0.6, 1]) {
    for (const attack of [50, 300]) {
      for (const maxRounds of [8, 12]) {
        cases.push({
          label: `art/start${startPct}/atk${attack}/R${maxRounds}`,
          p: snap("回春者", true, {
            attack: 1,
            maxHp: MAX_HP,
            speed: 100,
            artifacts: [{ def: healArt, level: 0 }],
          }),
          e: snap("攻方", false, { attack, maxHp: 1e9, speed: 1 }),
          rules: { playerStartHpPct: startPct, maxRounds },
        });
      }
    }
  }
  cases.push({
    label: "drain",
    p: snap("吸命者", true, {
      attack: 100,
      maxHp: MAX_HP,
      speed: 100,
      skills: [{ name: "吸命", mult: 1, rate: 1, effect: "drain" }],
    }),
    e: snap("攻方", false, { attack: 100, maxHp: 1e9, speed: 1 }),
    rules: { playerStartHpPct: 0.2, maxRounds: 6 },
  });

  it("CM-10 气血上升只发生在 heal 行；下降只发生在带 dmg 的行", () => {
    let fights = 0;
    let increases = 0;
    let decreases = 0;
    let healRows = 0;
    for (const one of cases) {
      const result = resolveCombat(one.p, one.e, new ExactRng(), one.rules);
      let prevP = one.rules.playerStartHpPct ?? 1;
      let prevE = 1;
      for (const row of result.log) {
        if (row.php > prevP + 1e-12) {
          increases += 1;
          expect(
            row.t,
            `${one.label}：气血上升却没有治疗行 —— ${row.t}/${row.side}「${row.text.slice(0, 30)}」`,
          ).toBe("heal");
        }
        if (row.ehp > prevE + 1e-12) {
          increases += 1;
          expect(row.t, `${one.label}：敌方气血上升却没有治疗行 —— ${row.t}/${row.side}`).toBe(
            "heal",
          );
        }
        if (row.php < prevP - 1e-12) {
          decreases += 1;
          expect(
            row.dmg !== undefined,
            `${one.label}：气血下降却没有伤害行 —— ${row.t}/${row.side}「${row.text.slice(0, 30)}」`,
          ).toBe(true);
        }
        if (row.ehp < prevE - 1e-12) {
          decreases += 1;
          expect(
            row.dmg !== undefined,
            `${one.label}：敌方气血下降却没有伤害行 —— ${row.t}/${row.side}`,
          ).toBe(true);
        }
        if (row.t === "heal") healRows += 1;
        prevP = row.php;
        prevE = row.ehp;
      }
      fights += 1;
    }
    expect(fights, "定义域下限：8 法宝回春 + 1 技能 drain").toBeGreaterThanOrEqual(9);
    expect(increases, "没有一次气血上升，CM-10 的上升分支未真正被检验").toBeGreaterThanOrEqual(10);
    expect(decreases, "没有一次气血下降，CM-10 的下降分支未真正被检验").toBeGreaterThanOrEqual(20);
    expect(healRows, "治疗行样本太少").toBeGreaterThanOrEqual(10);
  });
});

describe("不变量 CM-11:起盾与吸收同源", () => {
  const noShieldPlayer = snap("无盾者", true, { attack: 100, maxHp: 1000, speed: 1 });
  const noShieldEnemy = snap("无盾敌", false, { attack: 100, maxHp: 1000, speed: 100 });
  const shieldArt = artifactOf("shield18", 2, { type: "shield", pctMaxHp: 0.18 });

  it("CM-11 吸收 > 0 ⇒ 该侧有起盾行；无起盾来源时吸收恒 0", () => {
    let checked = 0;
    let absorbingSides = 0;
    let missingRows = 0;
    for (const fight of GRID) {
      for (const side of ["p", "e"] as const) {
        const stats = sideStats(fight.result, side);
        if (toNum(stats.shieldAbsorbed) > 0) {
          absorbingSides += 1;
          const shieldRows = fight.result.log.filter(
            (row) => row.t === "shield" && row.side === side,
          );
          if (shieldRows.length === 0) missingRows += 1;
        }
        checked += 1;
      }
    }
    expect(missingRows, "有吸收却没有任何起盾行 —— 护盾凭空出现").toBe(0);
    /* 主网格的敌人没有起盾来源（夹具前提）：无来源 ⇒ 吸收恒 0 */
    for (const fight of GRID) {
      expect(
        toNum(fight.result.stats!.enemy.shieldAbsorbed),
        `${fight.label} 无起盾来源的敌人仍吸收了伤害`,
      ).toBe(0);
    }
    /* 无起盾来源的一对普通对局：双方吸收都是 0 */
    let noSource = 0;
    for (const seed of [1, 2, 3, 4, 5]) {
      const result = resolveCombat(noShieldPlayer, noShieldEnemy, seeded(seed), { maxRounds: 5 });
      expect(toNum(result.stats!.player.shieldAbsorbed), "无盾方吸收了伤害").toBe(0);
      expect(toNum(result.stats!.enemy.shieldAbsorbed), "无盾方吸收了伤害").toBe(0);
      expect(result.log.filter((row) => row.t === "shield").length, "无起盾来源却有起盾行").toBe(0);
      noSource += 1;
    }
    /* 法宝盾：每次触发一行；吸收 ≤ 累计起盾量（且余额被 cap 夹住） */
    const shieldKeeper = snap("镜卫", true, {
      attack: 1,
      maxHp: 1000,
      speed: 100,
      artifacts: [{ def: shieldArt, level: 0 }],
    });
    const attacker = snap("攻方", false, { attack: 200, maxHp: 1e9, speed: 1 });
    const shielded = resolveCombat(shieldKeeper, attacker, new ExactRng(), {
      shieldCapRatio: 0.5,
      maxRounds: 4,
    });
    const shieldRows = shielded.log.filter((row) => row.t === "shield").length;
    expect(shieldRows, "法宝盾两次触发却没有两行").toBe(2);
    const absorbed = toNum(shielded.stats!.player.shieldAbsorbed);
    expect(absorbed, "法宝盾吸收超过累计起盾量 2×18%").toBeLessThanOrEqual(360 + 1e-9);
    expect(absorbed, "法宝盾没有吸收过伤害，CM-11 在空转").toBeGreaterThan(0);
    expect(checked, "定义域下限：主网格 400 场 × 双方").toBeGreaterThanOrEqual(800);
    expect(absorbingSides, "主网格没有吸收样本，CM-11 在空转").toBeGreaterThanOrEqual(60);
    expect(noSource, "无来源对照场不足").toBeGreaterThanOrEqual(5);
  });
});

describe("不变量 CM-12:终局行与 CombatResult 同源", () => {
  it("CM-12 末行 php = playerHpPct；win ⇔ 末行 win；全场恰一条胜负行", () => {
    let fights = 0;
    let wins = 0;
    let losses = 0;
    for (const fight of GRID) {
      const last = lastRow(fight.result);
      fights += 1;
      expect(["win", "lose"], `${fight.label} 末行不是胜负`).toContain(last.t);
      expect(
        fight.result.log.filter((row) => row.t === "win" || row.t === "lose").length,
        `${fight.label} 胜负行不止一条`,
      ).toBe(1);
      /* 同一份 hpPct 出口：末行快照与 result 字段逐位相等（不是近似） */
      expect(last.php, `${fight.label} 末行 php 与 playerHpPct 不同源`).toBe(
        fight.result.playerHpPct,
      );
      expect(Number.isFinite(fight.result.playerHpPct), `${fight.label} 气血百分比非有限`).toBe(
        true,
      );
      expect(fight.result.playerHpPct).toBeGreaterThanOrEqual(0);
      expect(fight.result.playerHpPct).toBeLessThanOrEqual(1);
      expect(fight.result.win, `${fight.label} win 与末行类型不一致`).toBe(last.t === "win");
      if (fight.result.win) {
        wins += 1;
        expect(last.ehp, `${fight.label} 胜局敌人气血不为 0`).toBe(0);
        expect(last.php, `${fight.label} 胜局玩家气血不为正`).toBeGreaterThan(0);
      } else {
        losses += 1;
        expect(last.t).toBe("lose");
      }
    }
    expect(fights, "定义域下限：主网格 400 场").toBeGreaterThanOrEqual(400);
    expect(wins, "没有胜局样本").toBeGreaterThanOrEqual(40);
    expect(losses, "没有负局样本").toBeGreaterThanOrEqual(300);
  });
});

describe("不变量 CM-13:铁壁共鸣是 0 血回生的唯一通道", () => {
  const MAX_HP = 1000;
  const striker = snap("重击者", false, { attack: 600, maxHp: 1e9, speed: 100 });
  const bracePlayer = snap("铁壁者", true, {
    attack: 1,
    maxHp: MAX_HP,
    speed: 1,
    ironwallBrace: true,
  });

  it("CM-13 只回 1 点、只触发一次、只对玩家生效", () => {
    const result = resolveCombat(bracePlayer, striker, new ExactRng(), { maxRounds: 4 });
    const procs = result.log.filter((row) => row.text.includes("铁壁共鸣"));
    expect(procs.length, "带铁壁却没有保命行").toBe(1);
    expect(procs[0]!.php, "铁壁没有回到恰好 1 点气血").toBeCloseTo(1 / MAX_HP, 12);
    expect(result.playerHpPct, "第二次致命打击没有杀死铁壁者").toBe(0);
    expect(result.win).toBe(false);
    /* 三记 600：第一记掉到 400，第二记致死被铁壁抬回 1，第三记致死；故残差 = 1800 − 999 */
    const stats = result.stats!.player;
    expect(toNum(stats.taken), "铁壁者的总承伤").toBeCloseTo(1800, 9);
    const residual =
      toNum(stats.taken) -
      toNum(stats.shieldAbsorbed) -
      (MAX_HP - 0 + toNum(stats.healed) + procs.length);
    expect(residual, "铁壁账本残差超过两次最大单伤").toBeLessThanOrEqual(
      (1 + procs.length) * toNum(stats.biggestHitTaken) + 1e-9,
    );
    expect(residual).toBeGreaterThanOrEqual(-1e-9);
    /* 对照组：去掉铁壁，第一记致命伤直接终局 */
    const noBrace = resolveCombat(
      { ...bracePlayer, ironwallBrace: undefined },
      striker,
      new ExactRng(),
      { maxRounds: 4 },
    );
    expect(noBrace.log.filter((row) => row.text.includes("铁壁共鸣")).length).toBe(0);
    expect(noBrace.playerHpPct).toBe(0);
    expect(noBrace.rounds, "无铁壁时挨到第二回合").toBeLessThan(result.rounds);
    /* 铁壁只对玩家生效：敌人带同一标记不保命 */
    const slayer = snap("斩者", true, { attack: 10_000, maxHp: 1000, speed: 100 });
    const braceEnemy = snap("铁壁敌", false, {
      attack: 0,
      maxHp: 100,
      speed: 1,
      ironwallBrace: true,
    });
    const enemyBrace = resolveCombat(slayer, braceEnemy, new ExactRng(), { maxRounds: 2 });
    expect(
      enemyBrace.log.filter((row) => row.text.includes("铁壁共鸣")).length,
      "敌人的铁壁标记也保了命",
    ).toBe(0);
    expect(enemyBrace.win).toBe(true);
    expect(lastRow(enemyBrace).ehp).toBe(0);
  });
});

describe("不变量 CM-14:F58 阵亡即终局的父版本差分", () => {
  /**
   * 父版本 `src/core/combat.ts:461-504`（commit 67d020df）：反击之后**没有**
   * `if (isZero(attacker.hp)) return;`，吸血与追击/连击/震慑只看目标是否活着。
   * 父版本同文件 `615-645`：`strike(...)` 之后**没有** `if (isZero(self.hp)) return;`，
   * 技能附加效果（drain 治疗 / shield 起盾 / bleed 伤害）不看出手方是否已阵亡。
   *
   * 下面三个函数是把那几行逐字转成判据（转录，不执行父版本源码）：
   */
  const parentContinuesAfterCounter = (): boolean => true;
  const parentSkillEffectRuns = (foeAlive: boolean): boolean => foeAlive;
  const parentHealApplied = (hp: number, maxHp: number, amount: number): number =>
    hp + Math.min(Math.max(0, maxHp - hp), amount);

  const MAX_HP = 100;
  const PLAYER_ATTACK = 50;
  /** 连击追打的下界：0.6 × 攻击 × (1 − 0.1 浮动) —— 防御为 0，故不减伤 */
  const FOLLOWUP_LOW = 0.6 * PLAYER_ATTACK * 0.9;

  it("CM-14 父判据在 0 血上继续出手并复活判胜；现实现同夹具判负且死侧零行", () => {
    /* F58 的最小反例（property-tests.md 第 55 行同款）：起手 1%、连击 + 吸血 + drain，
       敌人高攻高反击 —— 玩家主段打不死敌人，反击把玩家打到 0 血 */
    const player = snap("玩家", true, {
      attack: PLAYER_ATTACK,
      maxHp: MAX_HP,
      speed: 100,
      mods: { comboRate: 1, lifesteal: 0.5 },
      skills: [{ name: "吸元", mult: 1, rate: 1, effect: "drain" }],
    });
    const enemy = snap("反击兽", false, {
      attack: 1000,
      maxHp: 60,
      speed: 1,
      mods: { counterRate: 1 },
    });
    let checked = 0;
    let parentWins = 0;
    for (const seed of [1, 2, 3, 7]) {
      const result = resolveCombat(player, enemy, seeded(seed), {
        playerStartHpPct: 0.01,
        maxRounds: 6,
      });
      const zero = result.log.findIndex((row) => row.php === 0);
      expect(zero, `seed ${seed} 夹具没有打出玩家 0 血 —— F58 的最小反例变了`).toBeGreaterThan(0);
      const deadRows = result.log.slice(zero + 1).filter((row) => row.side === "p");
      expect(deadRows.length, `seed ${seed} 0 血之后仍有玩家侧行动行`).toBe(0);
      expect(result.log.slice(zero).length, `seed ${seed} 0 血之后不是「伤害行 + 终局行」`).toBe(2);
      expect(result.win, `seed ${seed} 现实现仍判玩家胜`).toBe(false);
      expect(lastRow(result).php, `seed ${seed} 现实现末行气血不为 0`).toBe(0);
      /* 现实现没有复活：总治疗 ≤ 初始气血 + 总承伤（CM-3 的残差非负） */
      const healed = toNum(result.stats!.player.healed);
      expect(healed, `seed ${seed} 治疗超过「初始气血 + 总承伤」`).toBeLessThanOrEqual(
        MAX_HP * 0.01 + toNum(result.stats!.player.taken) + 1e-9,
      );
      /* 父版本会用连击追打继续出手：敌人剩余气血 < 追打下界 → 父版本能打死敌人。
         用遥测（敌人未吸收）反推剩余气血，不依赖战报里的格式化数字 */
      const enemyRemaining = 60 - toNum(result.stats!.enemy.taken);
      expect(enemyRemaining, `seed ${seed} 敌人已被主段打死，父版本差分的前提变了`).toBeGreaterThan(
        0,
      );
      expect(
        enemyRemaining,
        `seed ${seed} 敌人剩余气血不小于追打下界，父版本不一定能反杀`,
      ).toBeLessThan(FOLLOWUP_LOW);
      /* 父版本判据：0 血照常继续；追打吸血 + drain 把 0 血抬回正数；追打打死敌人 → 判胜 */
      expect(parentContinuesAfterCounter(), "父版本反击后有阵亡检查，与转录不符").toBe(true);
      expect(parentSkillEffectRuns(true), "父版本技能附加效果有 self 阵亡检查，与转录不符").toBe(
        true,
      );
      const revived = parentHealApplied(0, MAX_HP, FOLLOWUP_LOW * 0.5 + 0.06 * MAX_HP);
      expect(revived, "父版本在 0 血上没有回生气血，转录有误").toBeGreaterThan(0);
      const parentWin = revived > 0 && enemyRemaining < FOLLOWUP_LOW;
      expect(parentWin, "父版本不会反判胜，转录有误").toBe(true);
      if (parentWin) parentWins += 1;
      checked += 1;
    }
    expect(checked, "定义域下限：4 个种子的最小反例").toBeGreaterThanOrEqual(4);
    expect(parentWins, "父版本反判胜的样本不足").toBeGreaterThanOrEqual(4);
  });
});

describe("不变量 CM-15:F79 闪避后不结算接触类效果的父版本差分", () => {
  /**
   * 父版本 `src/core/combat.ts:627-664`（commit 29838a1f）：`strike(...)` 的返回值
   * 没有被接住，`stun` / `drain` / `bleed` 三支都没有 `landed` 门 —— 主段被闪避
   * 之后照常扣暗伤、吸血、定身。现实现（`core/combat.ts:638-675`）只在命中时结算。
   */
  const parentSettles = (effect: "bleed" | "drain" | "stun"): boolean =>
    effect === "bleed" || effect === "drain" || effect === "stun";

  const dodgy = snap("闪避者", true, {
    attack: 1,
    maxHp: 100_000,
    speed: 1,
    mods: { dodgeRate: 1 },
  });
  /**
   * drain 那一格要让敌人在放技能**之前**已经掉过血：满血上 drain 的
   * `missing = 0`，回补本来就是 0，看起来像「没结算」其实是被缺失夹住了。
   * 故 drain 换成玩家先手、攻击足以打掉敌人一部分气血。
   */
  const drainVictim = snap("先手者", true, {
    attack: 1000,
    maxHp: 100_000,
    speed: 100,
    mods: { dodgeRate: 1 },
  });
  const enemyFor = (effect: "bleed" | "drain" | "stun"): CombatantSnap =>
    snap("毒物", false, {
      attack: 300,
      maxHp: 1e9,
      speed: effect === "drain" ? 1 : 100,
      skills: [{ name: "毒技", mult: 1.4, rate: 1, effect }],
    });
  const playerFor = (effect: "bleed" | "drain" | "stun"): CombatantSnap =>
    effect === "drain" ? drainVictim : dodgy;

  it("CM-15 闪避后三项遥测全 0 且无对应行；父判据仍结算", () => {
    let cells = 0;
    let dodgedCells = 0;
    for (const effect of ["bleed", "drain", "stun"] as const) {
      for (const landed of [false, true]) {
        /* landed=false 表示闪避掷骰命中「避开」这一支 */
        const rounds = effect === "drain" ? 2 : 1;
        const result = resolveCombat(
          playerFor(effect),
          enemyFor(effect),
          new SegmentRng(
            Array.from({ length: rounds }, () => !landed),
            true,
          ),
          { maxRounds: rounds },
        );
        const playerStats = result.stats!.player;
        const enemyStats = result.stats!.enemy;
        const enemyDamageRows = result.log.filter(
          (row) => row.side === "e" && row.dmg !== undefined,
        );
        expect(parentSettles(effect), "父版本该效果不看命中，与转录不符").toBe(true);
        if (!landed) {
          dodgedCells += 1;
          expect(playerStats.dodges, `${effect} 夹具前提：主段没有被闪避`).toBe(rounds);
          expect(toNum(enemyStats.dealt), `${effect} 被闪避后仍扣暗伤`).toBe(0);
          expect(toNum(enemyStats.healed), `${effect} 被闪避后仍吸血`).toBe(0);
          expect(playerStats.stunnedTurns, `${effect} 被闪避后仍定身`).toBe(0);
          expect(enemyDamageRows.length, `${effect} 被闪避后仍有伤害行`).toBe(0);
        } else {
          expect(playerStats.dodges, `${effect} 夹具前提：主段应当命中`).toBe(0);
          expect(toNum(enemyStats.dealt), `${effect} 命中后没有伤害`).toBeGreaterThan(0);
          if (effect === "bleed") {
            /* 命中：主段 420 + 暗伤 90；两笔都落行 */
            expect(toNum(enemyStats.dealt)).toBeCloseTo(510, 6);
            expect(enemyDamageRows.length, "bleed 命中后伤害行数").toBe(2);
            expect(enemyStats.hitsLanded).toBe(2);
          } else if (effect === "drain") {
            /* 两回合各 420；玩家先手各打掉 1000，drain 每回合补回 min(1000, 6%) = 1000 */
            expect(toNum(enemyStats.dealt)).toBeCloseTo(840, 6);
            expect(toNum(enemyStats.healed), "drain 命中后应回补缺失气血").toBeCloseTo(2000, 6);
            expect(enemyDamageRows.length).toBe(2);
            expect(enemyStats.hitsLanded).toBe(2);
          } else {
            expect(playerStats.stunnedTurns, "stun 命中后没有定身").toBe(1);
          }
        }
        cells += 1;
      }
    }
    expect(cells, "定义域下限：3 效果 × 命中/闪避").toBeGreaterThanOrEqual(6);
    expect(dodgedCells, "闪避样本不足").toBeGreaterThanOrEqual(3);
  });
});
