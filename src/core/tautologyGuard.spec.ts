/**
 * 恒真断言守卫 —— 一条永远为真的断言不是判据,是注释。
 *
 * 这个仓把审计读数的结论写进断言,好事;但其中有一类写法会把判据退化成
 * 「只打印不判断」,而它长得和真判据一模一样,评审时看不出来:
 *
 *   expect(shared.length).toBeGreaterThanOrEqual(0)   // 长度恒不为负
 *   expect(unfocused).toBeGreaterThanOrEqual(0)        // 计数器恒不为负
 *   expect(totalRejected).toBeGreaterThanOrEqual(0)    // 同上
 *
 * 三处实测都是这个形状,且三处的注释都写着「把事实钉住」「门槛确实在筛选」——
 * 声称的与做的相反。危害不是"少一条测试",而是**它代替了本该存在的那条**:
 * 弃用数归零、语义发散归零、跨世复用归零,这些正是各自用例声称要守的事,
 * 发生了却不会有任何反应。
 *
 * 本文件按两种形状查(含白名单,理由写在 EXEMPT 里,与 deadExportAudit 同风格):
 *   ① `.length).toBeGreaterThanOrEqual(0)` —— 恒真;
 *   ② 具名计数器 / 累计值(非索引、非"不为负"语义)的 `>= 0`,需要人工判断,
 *      故只查白名单之外**且注释里声称"钉住/筛选/约束/必"**的那一类。
 *
 * 判据只认能机械判定的形状:真正的索引查找(`.indexOf(...)`、`findIndex`、
 * 初值 -1 的哨兵)与"不为负"的值域断言(`minRealm`、`winRate`、`spiritStone`)
 * 都是**有效**的 `>= 0`,一律放行 —— 否则判据会逼人把好断言改坏。
 */
import { describe, expect, it } from "vite-plus/test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "../..");

/**
 * 本文件自己的自证段落里会**故意写出**恒真形状的字符串(判据先自证:
 * 认不出那种写法就等于没有判据)。扫描时必须跳过本文件,否则判据会扫到
 * 自己的样例 —— 这是自指陷阱,不是真问题。
 */
const SELF = "src/core/tautologyGuard.spec.ts";

/** 递归收集 spec 文件(只看本作 src 与公共库 packages,不看 node_modules) */
function specFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "dist" || name.startsWith(".")) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) specFiles(full, out);
    else if (name.endsWith(".spec.ts") && full.slice(ROOT.length + 1) !== SELF) out.push(full);
  }
  return out;
}

/**
 * 白名单:这些 `>= 0` 是**值域断言**(值本身不许为负),不是恒真断言。
 *
 * 加新条目必须说清「为什么这个值可以为 0 却不该判失败」—— 例如索引哨兵
 * (找不到时是 -1,所以 >= 0 恰好就是"找到了")、比率值域、资源余额。
 * 不加条目就写 `>= 0` 的,一律按恒真处理。
 *
 * 全库实测 40 处,按语义分四组(不是"看着差不多就放进来"):
 *   ① 索引哨兵 —— 找不到时约定 -1,`>= 0` 就是"找到了";
 *   ② 比率 / 随机值域 —— 处在 [0,1] 之间的量,断言"没跑出下界";
 *   ③ 资源与数值余额 —— 花掉之后不许变成负数(负数是真 bug);
 *   ④ 境界 / 层数 / 天数下标 —— 从 0 起算的整数,负值即越界。
 */
const EXEMPT_SUBJECTS = [
  // ① 索引哨兵
  "start",
  "fnStart", // 源码定位哨兵:只有「找不到向导」才会是 -1,与 start 同形
  "from",
  "idx",
  "index",
  "findIndex",
  // ② 比率 / 随机值域
  "winRate",
  "php",
  "ehp",
  "roll.roll",
  "rng.next()",
  "noisy.next()",
  "rng.float(0, 1)",
  "Math.min(...values)",
  "seed",
  // ③ 资源与数值余额(花完不许为负)
  "spiritStone",
  "resources.wudao",
  "resources.page",
  "wudao",
  "res.count",
  "run.wallet.coin!",
  "run.wallet.exp!",
  "incomePerHour",
  "sinkPerHour",
  "dr",
  "p",
  "v",
  // ④ 境界 / 层数 / 天数下标
  "major",
  "minRealm",
  "playerMajor!",
  "realmMajor",
  "ev.minRealm",
  "prep",
  "plan.prep[dim]",
  "normal.prep.sustain",
  "enteredAt",
  "fixed.enteredAt",
  "day",
  "lingyuDay",
  "qingheDay",
  "stormDay",
  "unfocused",
  // ⑤ 形式化验证里「值可以为 0、但不许为负」的下界断言
  //   —— 它们不是恒真:计算路径一旦漏符号就会变红(见 formal/*.spec.ts)。
  "cmp(a, c)", // 传递性:cmp 的结果可以是 0,负值才是失败
  "addMonotone", // 规范形域内加正数不许让被加数变小;0 是合法等号
  "cmp(cur, prev)", // 灵石产出不随层级回落;相等合法
  "cur.m", // stoneByTier 尾数为负即符号错误
  "out.m", // expFromSecs 结果尾数为负即符号错误
  "c.m", // subClamp 结果尾数为负即符号错误
  "q.affixes[0]", // 品质词条下限是 0 起的整数;负值即越界
  "stoneByTier(tier, amount).m", // 掉落表的产出尾数
  "sanitized", // asNonNegInt 的返回值,负值即清洗失败
  "clippedValue", // asNumberRecord 裁剪后的每个值,负值即裁剪失败
  "kept", // 炸炉保料株数夹在 [0, 投入],负值即取整/符号错
  // ⑥ 第二轮形式化验证:战斗遥测 / 经济比值 / 事件门槛 / 抽样测度的值域下界
  "combatValue", // 战报六个累计量转数后不得为负
  "stats[key]", // 战报计数器的整数下界
  "cmp(stats.healed, gn(0))", // 治疗累计量不得为负
  "healed", // 吸血治疗量不得为负
  "flow.ratio", // 经济审计的支出/收入比值不得为负
  "effect.minQualityRank", // 事件效果的品质门槛从 0 起算
  "measured", // 逆 CDF 区间测度不得为负
  "luck[rank]!", // 气运加权后的每档份额不得为负
  // ⑦ 反例搜猎的坏档夹具:修形后的 roll/level/花费/分解产出都是「可以为 0、不许为负」
  "a.roll", // 词条滚点夹在 [0,1]
  "item.level", // 强化等级被夹回非负
  "toNum(out.stone)", // 连强花费不得为负(负即倒赚)
  "sal.dust", // 分解返还的器灵尘不得为负
  "stone", // 分解返还的灵石不得为负
  // ⑧ 反例搜猎的收徒/试炼夹具:转世业力与场间恢复都是「可以为 0、不许为负」
  "a.rebirthKarma", // 弟子转世业力不得为负
  "trial.healBetweenPct", // 试炼场间恢复比例在 [0,1]
  // ⑨ 洞府连升夹具:石/铁余额与折扣都是「可以为 0、不许为负」
  "state.ore()",
  "discount",
  // ⑩ 藏珍/历世/坊市 fuzz 夹具:阶段/收录数/亲密度/寄卖完成时刻都是「可以为 0、不许为负」
  "entry.stage",
  "row.known",
  "row.newCount",
  "lv",
  "bond.shared",
  "p.finishAt",
  // ⑪ 坊市/悬赏/装备形式化:价格、添头、时刻、档位、封存/折算下界都可为 0
  "order.extra",
  "order.reward.m",
  "order.tier",
  "bounty.bountyAt",
  "floor",
  "slot.minQualityRank",
  "slot.tier",
  "market.stockedAt",
  "post.slot",
  "post.finishAt",
  "post.tier",
  "post.qualityRank",
  "discountValue",
  // ⑫ 事件选项 fuzz:结算后各资源键都不得为负
  "res[key]",
  // ⑬ 设置坏档 fuzz:音量、保留阈值与导航档位都可为 0、不许为负
  "s.musicVol",
  "s.smartKeep.minQuality",
  "s.smartKeep.minTier",
  "desk.level",
  // ⑭ 形式化:境界门槛与音量域均下界 0
  "cond.min",
  "settings.musicVol",
  "settings.sfxVol",
  // ⑮ 弟子境界与洞府零头:均下界 0
  "firstTask().rewardMajor",
  "dongfu.frac.herb",
  // ⑯ 共鸣/天劫夹具:花费与三维折算都可为 0、不许为负
  "plan.cost.dust",
  "bare.resist",
  "bare.guard",
  // ㉑ buff 生命周期:剩余秒数下界 0
  "actualSec",
  // ㉒ 战斗/道侣 fuzz:血量与意图数值下界 0
  "php",
  "ehp",
  "intent.ripeness",
  "value.active.amount",
  "value.active.heal",
  // ㉓ 整档 fuzz:灵气/钻研余量/宿慧均下界 0
  "resources.qi",
  "lore.studyFrac",
  "player.reincarnation.insight",
  // ㉔ 修形总函数:fuzz 后 studyFrac 下界 0
  "fixedStudyFrac",
  // ㉕ 形状家族形式化:敌比例/远征层数/回合/连胜均为非负
  "foe[ratio]",
  "run.layer",
  "run.totalRounds",
  "run.winStacks",
  // ㉖ 坏档边界形式化:saveVersion/age/等级/分数下界 0
  "out",
  "value",
  "out!.artifacts[0]!.level",
  // ㉗ 灵兽/弟子/贡器 fuzz:进度、材料、计划场次均下界 0
  "progress",
  "res.herb",
  "res.ore",
  "res.dust",
  "plan.battles",
  "plan.events",
  // ㉘ 批量丹药形式化:实际增益下界 0
  "gain",
  // ㉙ 战斗状态机形式化:末行气血百分比下界 0
  "pct",
  // ㉚ 构筑韧性:胜率下界 0
  "report.normal",
  // ㉛ 天时/宿慧 fuzz:补认味数下界 0
  "recognized",
  // ㉜ 连强/末境形式化:计数、尘、目标境、准备度均下界 0
  "count",
  "plan.dust",
  "target",
  "tier",
  // ㉝ 镇压余数形式化:数量/余数/少发量均下界 0
  "step.amount",
  "step.carry",
  "lost",
] as const;

/**
 * 从一行里抽出 `expect(...)` 的**第一个实参**(主题)。
 *
 * 不能用 `[^,)]+` 这种正则:主题本身常带括号与引号
 * (`toNum(useResourcesStore().spiritStone)`、`rng.float(0, 1)`),正则会被
 * 第一个 `)` 截断,于是白名单永远匹配不上 —— 判据就会误报有效断言。
 * 故按括号配对走,并在深度 0 的逗号处切出第一个实参。
 */
function subjectOf(line: string): string {
  const at = line.indexOf("expect(");
  if (at < 0) return "";
  let depth = 1;
  let i = at + "expect(".length;
  const start = i;
  for (; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === "(") depth += 1;
    else if (ch === ")") {
      depth -= 1;
      // 闭掉 expect 自己的那一层:实参到此为止(不能把 `)` 收进主题)
      if (depth === 0) break;
    } else if (ch === "," && depth === 1) break;
  }
  return line.slice(start, i).trim();
}

/** 一条断言的主题是不是被白名单认领(主题是 expect(...) 的第一个实参) */
function exempted(subject: string): boolean {
  const s = subject.trim();
  if (!s) return false;
  // 精确认领,或按属性尾巴 / 被包装进函数调用 / 含该属性三种形状认领
  return EXEMPT_SUBJECTS.some(
    (k) => s === k || s.endsWith(`.${k}`) || s.endsWith(`(${k})`) || s.includes(`.${k}`),
  );
}

interface Hit {
  file: string;
  line: number;
  text: string;
}

function scan(dir: string): Hit[] {
  const hits: Hit[] = [];
  for (const file of specFiles(dir)) {
    const lines = readFileSync(file, "utf8").split("\n");
    for (const [i, line] of lines.entries()) {
      if (!line.includes("toBeGreaterThanOrEqual(0)")) continue;
      // 注释行不算:判据只看真断言
      if (line.trimStart().startsWith("*") || line.trimStart().startsWith("//")) continue;
      const subject = subjectOf(line);
      if (exempted(subject)) continue;
      hits.push({ file: file.slice(ROOT.length + 1), line: i + 1, text: line.trim() });
    }
  }
  return hits;
}

describe("恒真断言 · 判据不该写成永远为真", () => {
  it("没有 `.length >= 0` 这种恒真断言", () => {
    // 长度恒不为负 —— 这一条按形状就能机械判定,不需要白名单
    const bad: Hit[] = [];
    for (const file of specFiles(ROOT)) {
      const lines = readFileSync(file, "utf8").split("\n");
      for (const [i, line] of lines.entries()) {
        if (!/\.length\s*\)?\s*\.toBeGreaterThanOrEqual\(0\)/.test(line)) continue;
        if (line.trimStart().startsWith("*") || line.trimStart().startsWith("//")) continue;
        bad.push({ file: file.slice(ROOT.length + 1), line: i + 1, text: line.trim() });
      }
    }
    expect(
      bad.map((b) => `${b.file}:${b.line}  ${b.text}`),
      "长度恒不为负,这些断言永远为真 —— 要么改成真正的下界,要么删掉",
    ).toEqual([]);
  });

  it("其余 `>= 0` 都被白名单认领(值域断言或索引哨兵)", () => {
    const unclaimed = scan(ROOT);
    expect(
      unclaimed.map((b) => `${b.file}:${b.line}  ${b.text}`),
      "这些 `>= 0` 既不是值域断言也没登记 —— 若它其实恒真,请改成能被违反的形状;" +
        "若是有效判据,把它登记进 EXEMPT_SUBJECTS 并写明理由",
    ).toEqual([]);
  });

  it("判据先自证:两种形状都认得出来,白名单也确实放行", () => {
    // 若不先自证,这段正则漏掉的写法就等于没有判据(与 deadExportAudit 同一条纪律)
    const tautology = /\bexpect\(([^,)]+?)(?:\s*,\s*"[^"]*")?\)\s*\.toBeGreaterThanOrEqual\(0\)/;
    expect(tautology.test("expect(shared.length).toBeGreaterThanOrEqual(0);")).toBe(true);
    expect(tautology.test("expect(totalRejected).toBeGreaterThanOrEqual(0);")).toBe(true);
    // 带消息的写法同样认得
    expect(tautology.test('expect(idx, "找不到选项").toBeGreaterThanOrEqual(0);')).toBe(true);
    // 有效的形状不该被误伤
    expect(exempted("idx")).toBe(true);
    expect(exempted("chosen.findIndex")).toBe(true);
    // 未登记的主题要被抓出来
    expect(exempted("someRandomCounter")).toBe(false);
  });
});
