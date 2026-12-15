/** 主线任务链与每日任务 */
import type { AchvCond, QuestDef, RewardBundle } from "@/types";

function q(id: string, name: string, desc: string, cond: AchvCond, reward: RewardBundle): QuestDef {
  return { id, name, desc, cond, reward };
}

/** 主线任务:按顺序逐个推进,自动完成自动发奖 */
export const MAIN_QUESTS: QuestDef[] = [
  q(
    "q_start",
    "踏上仙途",
    "突破至炼气三层",
    { type: "custom", key: "realm_0_2" },
    { stoneTier: 15, herb: 10 },
  ),
  q(
    "q_explore",
    "初出茅庐",
    "完成一次历练",
    { type: "counter", key: "explores", value: 1 },
    { stoneTier: 20, page: 6 },
  ),
  q(
    "q_kill10",
    "斩妖除魔",
    "击败 10 个敌人",
    { type: "counter", key: "kills", value: 10 },
    { stoneTier: 25, dust: 8 },
  ),
  q(
    "q_equip",
    "披挂上阵",
    "获得 5 件装备",
    { type: "counter", key: "equipsGained", value: 5 },
    { stoneTier: 25, dust: 10 },
  ),
  q(
    "q_lianqi9",
    "炼气圆满",
    "修至炼气圆满",
    { type: "custom", key: "realm_0_9" },
    { stoneTier: 40, herb: 20 },
  ),
  q(
    "q_zhuji",
    "筑基问道",
    "突破至筑基境",
    { type: "realm", major: 1 },
    { stoneTier: 60, wudao: 10 },
  ),
  q(
    "q_gongfa",
    "博览道藏",
    "习得 3 部功法",
    { type: "counter", key: "gongfaLearned", value: 3 },
    { page: 20, wudao: 8 },
  ),
  q(
    "q_building",
    "经营洞府",
    "累计升级建筑 5 次",
    { type: "counter", key: "buildingUpgrades", value: 5 },
    { stoneTier: 50, ore: 20 },
  ),
  q(
    "q_pill",
    "丹道初窥",
    "炼制 5 枚丹药",
    { type: "counter", key: "pillsCrafted", value: 5 },
    { herb: 30 },
  ),
  q(
    "q_boss3",
    "扫荡群妖",
    "击败 3 位区域首领",
    { type: "counter", key: "bossKills", value: 3 },
    { stoneTier: 80, wudao: 15 },
  ),
  q(
    "q_jindan",
    "金丹大道",
    "突破至金丹境",
    { type: "realm", major: 2 },
    { stoneTier: 100, wudao: 25 },
  ),
  q(
    "q_upgrade20",
    "千锤百炼",
    "累计强化或重铸装备 20 次",
    { type: "counter", key: "upgrades", value: 20 },
    { dust: 40 },
  ),
  q(
    "q_yuanying",
    "元婴之路",
    "突破至元婴境",
    { type: "realm", major: 3 },
    { stoneTier: 150, wudao: 40 },
  ),
  q(
    "q_boss10",
    "威震诸域",
    "击败 10 位区域首领",
    { type: "counter", key: "bossKills", value: 10 },
    { stoneTier: 200, wudao: 50 },
  ),
  q(
    "q_huashen",
    "问鼎化神",
    "突破至化神境",
    { type: "realm", major: 4 },
    { stoneTier: 300, wudao: 80 },
  ),

  // ---- 人间界后期:主线一路铺到飞升 ----
  q(
    "q_boss20",
    "踏平妖庭",
    "击败 20 位区域首领",
    { type: "counter", key: "bossKills", value: 20 },
    { stoneTier: 350, wudao: 90, dust: 60 },
  ),
  q(
    "q_lianxu",
    "炼虚返真",
    "突破至炼虚境",
    { type: "realm", major: 5 },
    { stoneTier: 420, wudao: 110 },
  ),
  q(
    "q_heti",
    "身道相合",
    "突破至合体境",
    { type: "realm", major: 6 },
    { stoneTier: 520, wudao: 140 },
  ),
  q(
    "q_dacheng",
    "大道将成",
    "突破至大乘境",
    { type: "realm", major: 7 },
    { stoneTier: 640, wudao: 180 },
  ),
  q(
    "q_dujie",
    "九重雷海",
    "突破至渡劫境",
    { type: "realm", major: 8 },
    { stoneTier: 800, wudao: 220 },
  ),
  q(
    "q_zhenxian",
    "飞升仙界",
    "跨过天门,证得真仙 —— 从今往后,天不再是顶",
    { type: "realm", major: 9 },
    { stoneTier: 1000, wudao: 300 },
  ),
  // ---- 仙界 ----
  q(
    "q_xuanxian",
    "玄之又玄",
    "突破至玄仙境",
    { type: "realm", major: 10 },
    { stoneTier: 1200, wudao: 360 },
  ),
  q(
    "q_jinxian",
    "金性不朽",
    "突破至金仙境",
    { type: "realm", major: 11 },
    { stoneTier: 1450, wudao: 430 },
  ),
  q(
    "q_taiyi",
    "太乙近道",
    "突破至太乙境",
    { type: "realm", major: 12 },
    { stoneTier: 1750, wudao: 520 },
  ),
  q(
    "q_daluo",
    "大罗逍遥",
    "突破至大罗境",
    { type: "realm", major: 13 },
    { stoneTier: 2100, wudao: 620 },
  ),
  // ---- 神界 ----
  q(
    "q_shenren",
    "破界入神",
    "自仙界踏入神界,证得神人境",
    { type: "realm", major: 14 },
    { stoneTier: 2500, wudao: 750 },
  ),
  q(
    "q_shenjiang",
    "代天行罚",
    "突破至神将境",
    { type: "realm", major: 15 },
    { stoneTier: 2900, wudao: 900 },
  ),
  q(
    "q_shenwang",
    "神域之主",
    "突破至神王境",
    { type: "realm", major: 16 },
    { stoneTier: 3400, wudao: 1080 },
  ),
  q(
    "q_shendi",
    "神帝临尘",
    "突破至神帝境",
    { type: "realm", major: 17 },
    { stoneTier: 4000, wudao: 1300 },
  ),
  // ---- 混沌海 ----
  q(
    "q_hundunling",
    "归返混沌",
    "踏入混沌海,证得混沌真灵",
    { type: "realm", major: 18 },
    { stoneTier: 4800, wudao: 1600 },
  ),
  q(
    "q_hundunshenmo",
    "开天辟地",
    "突破至混沌神魔境",
    { type: "realm", major: 19 },
    { stoneTier: 5700, wudao: 1950 },
  ),
  q(
    "q_hundundaozu",
    "万道之祖",
    "证道混沌道祖 —— 走到这里,这条路才算走到了尽头",
    { type: "realm", major: 20 },
    { stoneTier: 7000, wudao: 2400 },
  ),
];

export interface DailyTaskDef {
  id: string;
  name: string;
  desc: string;
  /**
   * 读哪个计数器。
   *
   * 加 `soulsRefined` 是为了满级那条替代日课(见 `APEX_DAILY_SUBSTITUTE`):
   * 满级玩家不能再突破,但仍在器魂页凝炼。
   */
  counterKey:
    | "kills"
    | "pillsUsed"
    | "explores"
    | "breakthroughs"
    | "pillsCrafted"
    | "upgrades"
    | "bossKills"
    | "equipsGained"
    | "soulsRefined";
  target: number;
  reward: QuestDef["reward"];
}

function daily(
  id: string,
  name: string,
  desc: string,
  counterKey: DailyTaskDef["counterKey"],
  target: number,
  reward: RewardBundle,
): DailyTaskDef {
  return { id, name, desc, counterKey, target, reward };
}

/**
 * 满级之后的替代日课 —— 只替换**满级玩家做不到的那一条**。
 *
 * 「每日破境」要求今日尝试突破 2 次,而走到大道尽头之后突破**不可能发生**
 * (`player.atMaxRealm` 时破境卡整张都不渲染)。8 条固定任务板里,这一条会
 * 永远停在 0/2 —— 玩家每天打开首页都看到一次「你做不到」,而且没有任何
 * 办法把它做掉。这不是难,是不可能。
 *
 * 替代项读的是满级玩家**真的还在做**的事:打天道试炼、渡劫、凝魂、打首领。
 * 这里选 `soulsRefined`(凝魂)—— `refineEquipment` 不看境界，满级玩家仍能在
 * 器魂页凝炼；而被替换掉的「每日破境」在满级时第一道门就返回 null。
 *
 * 这条同时是 2026-12 反例搜猎 F14 的修复：上一版选的是 `tribulations`(渡劫)，
 * 注释说「满级玩家仍会为天界试炼与远征渡劫」，但全仓唯一的 `track("tribulations")`
 * 在 `attemptBreakthrough` 的成功分支，而该函数在满级时直接返回 —— 于是替代项
 * 与被替换项一样做不掉。
 */
export const APEX_DAILY_SUBSTITUTE: Omit<DailyTaskDef, "counterKey"> & {
  counterKey: DailyTaskDef["counterKey"];
} = {
  id: "d_soul",
  name: "每日凝魂",
  desc: "今日凝炼 1 枚器魂",
  counterKey: "soulsRefined",
  target: 1,
  reward: { wudao: 6 },
};

/**
 * 这一档玩家该看到的日课。
 *
 * 未满级:原样返回 `DAILY_TASKS`(那是绝大多数时候,也是判据的主力口径)。
 * 已满级:把「每日破境」换成 `APEX_DAILY_SUBSTITUTE`,其余七条不动 —— 满级玩家
 * 仍要斩妖、服药、历练、炼丹、强化、斩将、鉴器,只有那一条失效。
 *
 * 做成函数而不是两份静态表:两份表会漂(改一处忘了另一处),而这里只有一条替换规则。
 */
export function dailyTasksFor(atMaxRealm: boolean): DailyTaskDef[] {
  if (!atMaxRealm) return DAILY_TASKS;
  return DAILY_TASKS.map((t) => (t.id === "d_break" ? APEX_DAILY_SUBSTITUTE : t));
}

/** 每日任务:按当日计数器增量结算 */
export const DAILY_TASKS: DailyTaskDef[] = [
  daily("d_kill", "每日斩妖", "今日击败 15 个敌人", "kills", 15, { stoneTier: 20 }),
  daily("d_pill", "每日服药", "今日服用 1 枚丹药", "pillsUsed", 1, { herb: 8 }),
  daily("d_explore", "每日历练", "今日完成 1 次历练", "explores", 1, { wudao: 4 }),
  daily("d_craft", "每日炼丹", "今日炼成 2 枚丹药", "pillsCrafted", 2, { wudao: 6 }),
  daily("d_up", "每日炼制", "今日强化或重铸装备 3 次", "upgrades", 3, { dust: 12 }),
  daily("d_break", "每日破境", "今日破境成功 2 次", "breakthroughs", 2, { wudao: 6 }),
  daily("d_boss", "每日斩将", "今日斩落王级妖邪 1 尊", "bossKills", 1, { wudao: 8 }),
  daily("d_equip", "每日鉴器", "今日获得 2 件装备", "equipsGained", 2, { wudao: 8 }),
];
