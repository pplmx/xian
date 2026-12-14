/**
 * 离线结算封顶一致性 —— 镇压区域被动收益受洞府离线上限约束。
 *
 * 回归点:离线结算此前把完整 dtSec 传给 settleSuppressedRegions(见 offline.ts),
 * 镇压收益绕过 mansion 离线封顶 —— 60h 缺席、洞府 0 级(cap 8h)时仍按 60h 全额
 * 结算(且装备 0.4/h × 60h 洪水)。修后按 capSec 结算。
 *
 * 注意:改做断言的是离线总结中「镇压诸域仍有余韵」一行的灵石数,而非 spiritStone
 * 总额——总额还含 track('offlineClaims') 触发的成就奖励(境界成就等),与镇压无关。
 * 每个 `it` 独立 pinia,避免多次结算互相污染。
 */
import { describe, it, expect, beforeEach } from "vite-plus/test";
import { setActivePinia, createPinia } from "pinia";
import { settleOffline } from "./offline";
import type { OfflineSummary } from "@/types";
import { studyTick } from "./loreService";
import { useLoreStore } from "@/stores/lore";
import { useGameStore } from "@/stores/game";
import { usePlayerStore } from "@/stores/player";
import { useEndgameStore } from "@/stores/endgame";
import { useDongfuStore } from "@/stores/dongfu";
import { useResourcesStore } from "@/stores/resources";
import { useAdventureStore } from "@/stores/adventure";
import { useUiStore } from "@/stores/ui";
import { useCultivationStore } from "@/stores/cultivation";
import { todayWeather } from "./weather";
import { gn, mulN, toNum } from "@/utils/gnum";
import { OFFLINE_EFFICIENCY, QI_RICH_BONUS } from "@/data/constants";
import { resetPinia } from "@/test/specKit";
/** 每个用例前由 beforeEach 重新取一次 —— 与本文件逐条 `useXStore()` 是同一句 */
let game: ReturnType<typeof useGameStore>;

const GAP_HOURS = 60;

/** 解析 formatGN 输出(1,411 / 1.5万 / 1.2亿)为数值 */
function parseGNFmt(s: string): number {
  const m = /([\d.,]+)\s*(万|亿|兆|京)?/.exec(s);
  const base = parseFloat(m![1]!.replace(/,/g, ""));
  const mult =
    m![2] === "万" ? 1e4 : m![2] === "亿" ? 1e8 : m![2] === "兆" ? 1e12 : m![2] === "京" ? 1e16 : 1;
  return base * mult;
}

function suppressionStoneAfterOffline(mansionLevel: number): number {
  const game = useGameStore();
  const player = usePlayerStore();
  const dongfu = useDongfuStore();
  // 先把 ui store 起起来:离线回执经 core/uiPort 递过去(见其文件头),
  // 没起 store 时那条回执无处可放 —— 本用例下面正是要读它
  useUiStore();
  game.markStarted();
  game.lastActiveAt = Date.now() - GAP_HOURS * 3600 * 1000; // 60h 前最后在线
  player.major = 3;
  player.suppressedRegions = ["qingyun"];
  dongfu.setLevel("mansion", mansionLevel);
  settleOffline(Date.now());
  const line = useUiStore().offlineSummary?.notes.find((n) => n.startsWith("镇压诸域仍有余韵"));
  expect(line, "镇压区域离线应有镇压提示").toBeDefined();
  const m = /灵石 \+([\d.,]+\s*万?亿?兆?京?)/.exec(line!);
  expect(m, "镇压提示应含灵石数").not.toBeNull();
  return parseGNFmt(m![1]!);
}

describe("离线结算封顶一致性", () => {
  beforeEach(() => {
    resetPinia();
    game = useGameStore();
  });
  it("洞府 0 级(cap 8h):60h 缺席的镇压收益按 8h 结算,而非 60h", () => {
    const stone = suppressionStoneAfterOffline(0);
    // 8h 封顶:stoneByTier(tier1, 150×8×0.98) = 1411;60h 全额为 10584
    expect(stone).toBeGreaterThan(1000);
    expect(stone).toBeLessThan(2000);
  });

  it("洞府 4 级(cap 72h → capSec 60h):镇压收益随封顶抬升到 60h 量级", () => {
    const stone = suppressionStoneAfterOffline(4);
    // 60h 封顶:stoneByTier(tier1, 150×60×0.98) ≈ 10584
    expect(stone).toBeGreaterThan(8000);
    expect(stone).toBeLessThan(13000);
  });

  it("挂机折扣在**未超限的短离**也要摊明 —— 9 折是每天离线都生效的常数,不只封顶才发生", () => {
    const player = usePlayerStore();
    useUiStore();
    game.markStarted();
    game.lastActiveAt = Date.now() - 3600 * 1000; // 1h 缺席,远低于洞府 0 级 8h 上限
    player.major = 3;
    const summary = settleOffline(Date.now())!;
    expect(summary, "短离应正常结算").not.toBeNull();
    expect(summary.capped, "1h 短离不该被 8h 上限截").toBe(false);
    const note = summary.notes.join("");
    // 非封顶分支也要有折扣说明:挂机 9 折若只在超限时才提,短离玩家拿到 9 折产出却不知为何
    expect(note, "短离归来也要说「按 X 折挂机折算」,不许只在封顶时提").toMatch(/折挂机折算/);
    expect(note, "折扣数要与 OFFLINE_EFFICIENCY 同源").toContain(`${OFFLINE_EFFICIENCY * 10} 折`);
  });

  it("已过期 buff 不补贴离线产出:结算前先清剪,不再全程生效", () => {
    // 回归:settleOffline 产出先按 finalStats.mods 结算、pruneBuffs 却放末尾——
    // 已过期的聚灵(+50% 修速)若不清剪,会对整段离线全程加成(在线每 tick 即时清算,
    // 离线单次结算漏了)。实证:过期聚灵挂进 buffs 后 finalStats.mods.cultivationSpeed 含 0.5。
    // 两分支共享同一枚 now:exp 是按时长线性累的,Date.now() 各取一次会带亚毫秒漂移,
    // 把"只比 buff 变量"的断言容忍抬高到纯时钟噪声以下 —— 真正过期的 buff 贡献是精确 0。
    const now = Date.now();
    function offlineExpWithBuff(expired: boolean): number {
      // 每个分支各自起一份新 pinia:settleOffline 有一次性初始化(天气/研读/首标),
      // 跨分支共享 store 会让"第几个跑"影响读数 —— 独立环境才能只比 buff 这一个变量。
      setActivePinia(createPinia());
      const g = useGameStore();
      const p = usePlayerStore();
      const cult = useCultivationStore();
      g.markStarted();
      g.lastActiveAt = now - 60 * 1000; // 60s 离线,只修一次修为
      p.initCharacter("清台", { roots: [] } as never);
      if (expired) {
        // 挂一颗在结算时已过期的聚灵:addBuff 把 buffClock 定在 2000s 前(离线前的陈旧钟),
        // 让这颗在离线期间到期的 buff 在 settlement 读 finalStats 时被当成在效 —— 复现实况。
        // 端点:endsAt = 挂入时刻+1800s < now,结算前必须剪掉。
        cult.addBuff("buff_juling", now - 2000 * 1000);
      }
      const before = toNum(p.exp);
      settleOffline(now);
      return toNum(p.exp) - before;
    }
    const withExpired = offlineExpWithBuff(true);
    const noBuff = offlineExpWithBuff(false);
    // 过期 buff 已清剪 → 离线修为与无 buff 一致(修前红/修后绿)
    expect(withExpired, "过期聚灵不再补贴离线修为").toBeCloseTo(noBuff, 6);
  });

  it("离线期间到期的 buff 记入归来总结,剪掉的账不丢", () => {
    // 回归:pruneBuffs 之前先拍账 —— 剪掉之后 buff 名字就再也取不到,
    // 若不先读 notes,玩家只见"修为变慢"、不见是哪个增益散了。
    const now = Date.now();
    function runWithBuff(): OfflineSummary | null {
      setActivePinia(createPinia());
      const g = useGameStore();
      const p = usePlayerStore();
      const cult = useCultivationStore();
      g.markStarted();
      g.lastActiveAt = now - 60 * 1000; // 60s 离线
      p.initCharacter("清台", { roots: [] } as never);
      // 聚灵 30min 时长;挂 1830s 前 → 离线(60s)进行中到期(endsAt=now-30s),
      // 高于离线开始时刻(lastActiveAt=now-60s)、低于 now —— 正是"闭关期间散了"。
      cult.addBuff("buff_juling", now - 1830 * 1000);
      return settleOffline(now);
    }
    const midOffline = runWithBuff()!;
    expect(midOffline.notes.join("")).toContain("聚灵");
    expect(midOffline.notes.join("")).toContain("增益到期");
  });
});

describe("离线结算同源吃天时(ISS-027 续)", () => {
  beforeEach(() => {
    resetPinia();
    game = useGameStore();
  });
  it("灵雨日离线修炼速率高于清和日(天时并入 cultPerSec,离线不再掉加成)", () => {
    // 找一个清和日(无修炼加成)与灵雨日(+10%),同一角色同一时长下对比
    let lingyuDay = -1;
    let qingheDay = -1;
    for (let d = 0; d < 60; d += 1) {
      game.$patch({ totalPlaySec: d * 86400 });
      const id = todayWeather(usePlayerStore().major).id;
      if (id === "lingyu" && lingyuDay < 0) lingyuDay = d;
      if (id === "qinghe") qingheDay = d;
    }
    expect(lingyuDay).toBeGreaterThanOrEqual(0);
    expect(qingheDay).toBeGreaterThanOrEqual(0);

    function offlineExpOnDay(day: number): number {
      const g = useGameStore();
      const p = usePlayerStore();
      g.markStarted();
      // 短离线(10s)只修一次修炼,修为远未触及 expReq 封顶,差值才可比
      g.lastActiveAt = Date.now() - 10 * 1000;
      g.$patch({ totalPlaySec: day * 86400 });
      p.initCharacter("离修", { roots: [] } as never);
      const before = toNum(p.exp);
      settleOffline(Date.now());
      return toNum(p.exp) - before;
    }
    const expLingyu = offlineExpOnDay(lingyuDay);
    const expQinghe = offlineExpOnDay(qingheDay);
    // 灵雨修炼 +10%:离线修为增益应显著高于无加成日(留余量,防修复方 double-count)
    expect(expLingyu).toBeGreaterThan(expQinghe * 1.05);
  });

  /**
   * 扩界冒烟:离线结算此前只在元婴期(major 3)验过。
   * 高界的修为/灵气量级跨了十几个数量级,若某处仍按旧口径算,离线一结算就现形。
   */
  it("混沌道祖离线结算不崩:数值有限,产出去向正确", () => {
    const player = usePlayerStore();
    const endgame = useEndgameStore();
    game.markStarted();
    game.lastActiveAt = Date.now() - GAP_HOURS * 3600 * 1000;
    player.major = 20;
    player.sub = 9;

    const before = toNum(player.exp);
    const daoBefore = endgame.daoSource;
    const summary = settleOffline(Date.now());

    expect(summary, "高界离线应产出总结").not.toBeNull();
    expect(Number.isFinite(toNum(player.exp))).toBe(true);
    expect(Number.isFinite(daoBefore) || daoBefore === undefined).toBe(true);
    /*
     * 这一条原是「高界离线修为有增」—— 而 `major 20 / sub 9` **正是满级**,
     * 满级之后修为会被 `subClamp` 夹在需求值上,本来就不该再涨。
     *
     * 于是这一处改成验**产出没有消失,只是换了去向**:满级之后这一笔修为走
     * 大道熔真(见 `stores/apexCultivation`),进的是道源。
     * 只验修为的话,这条路修好之后这条用例会以「没增长」变红,
     * 而真相是「增长改道了」—— 判据得跟着改口,不能反过来把功能禁掉。
     */
    const expGrew = toNum(player.exp) > before;
    const daoGrew = endgame.daoSource > (daoBefore ?? 0);
    expect(
      expGrew || daoGrew,
      `满级离线两头都没动静:修为 ${before} → ${toNum(player.exp)},道源 ${daoBefore} → ${endgame.daoSource}`,
    ).toBe(true);
  });

  /**
   * 高界离线的**全产线**体检:修为、灵气、洞府、镇压、藏经阁都在同一次结算里跑。
   * 只验修为是不够的 —— 镇压产出按 capSec 结算、洞府产出按 effSec,两处量级不同,
   * 谁在高界算出负数/NaN,总结里会直接现形。
   */
  it("混沌道祖离线:五条产线的读数全部有限且非负", () => {
    const player = usePlayerStore();
    game.markStarted();
    game.lastActiveAt = Date.now() - GAP_HOURS * 3600 * 1000;
    player.major = 20;
    player.sub = 9;
    // 开一条镇压线(混沌海地界),让镇压产出也进这次结算
    player.suppressRegion("hongmengbenyuan");
    player.suppressQualified.push("hongmengbenyuan");

    const summary = settleOffline(Date.now())!;
    expect(summary).not.toBeNull();
    const numeric: Record<string, number> = {
      exp: toNum(summary.exp),
      stone: toNum(summary.stone),
      herb: summary.herb,
      ore: summary.ore,
      wudao: summary.wudao,
    };
    for (const [k, v] of Object.entries(numeric)) {
      expect(Number.isFinite(v), `${k} 非有限值`).toBe(true);
      expect(v, `${k} 为负`).toBeGreaterThanOrEqual(0);
    }
    for (const line of summary.notes) expect(line).not.toContain("NaN");
    for (const e of summary.equipment) expect(e.name).not.toContain("NaN");
  });

  /**
   * 归来卷轴要写得出「妖气复聚」那一行(见 core/regionRevival)。
   *
   * 刚回来的玩家眼前是这扇卷轴(弹窗),提示条正在跟它抢注意力 —— 而「我靖过的地界
   * 怎么旧主又回来了」是这一屏最容易被当成丢档或 bug 的一件事,必须在账目里说清,
   * 并顺手给出"该怎么办"(再历一程即可复靖)。
   */
  it("挂久了归来:已靖的地界妖气复聚,卷轴账目里写得出来", () => {
    const adventure = useAdventureStore();
    game.markStarted();
    // 超过妖气复聚的期限(72 小时)才谈得上"归来时旧主已回"
    const awayHours = 100;
    game.lastActiveAt = Date.now() - awayHours * 3600 * 1000;
    // 离开前青云山麓已靖(钟停在那一刻),此后一直没回来
    adventure.cleared = ["qingyun"];
    adventure.clearedAt = { qingyun: Date.now() - awayHours * 3600 * 1000 };

    const summary = settleOffline(Date.now())!;

    const joined = summary.notes.join(" | ");
    expect(joined, "归来账目里没提妖气复聚").toContain("妖气复聚");
    expect(joined, "复聚那一行没说该怎么办").toContain("复靖");
    expect(adventure.revived).toContain("qingyun");
    expect(adventure.cleared).not.toContain("qingyun");
  });

  /**
   * 「比率」体检的第二处与第三处:洞府产出与藏经阁钻研同样走 effSec(= 时长 × 0.9)。
   * 与修为那条同理 —— 只看"有没有产出"看不出折扣是否被某处吞掉或被重复施加。
   * 做法:同一份状态跑两遍,一遍走离线结算,一遍直接调在线函数并传 effSec,比对读数。
   */
  it("洞府与藏经阁的离线折扣与在线同源:进度读数等于「直接传 effSec」那一遍", () => {
    /**
     * 为什么比 frac/studyFrac 而不比资源总额:离线结算里的 track('offlineClaims')
     * 会触发成就奖励(其中就有灵草/玄铁这类),总额因此天然高于"纯产出"那一遍 ——
     * 那是设计,不是折扣被吞。洞府的 frac 与藏经阁的 studyFrac 只由这条产线写,
     * 拿它们比才真正隔离出「折扣口径是否同源」。
     */
    // 取一个除不尽的时长:整份产出会被 floor 进资源,余数才留在 frac 上 ——
    // 而余数正是这条产线的指纹(整数时长下 frac 恒为 0,断言会失去意义)
    const gapHours = 0.37;
    /**
     * 两次取时钉在同一枚 t0 上,别各调一次 Date.now():
     * 离线那条账的实际时长是「lastActiveAt → settleOffline 实参」的差,若实参用
     * 再取的 Date.now(),就比名义 gapHours 多出一段毫秒级调度延迟 —— 全量并行
     * 负载下这段延迟放大成 frac 第 6 位小数的差异,toBeCloseTo(x, 6) 于是偶发
     * 打红(实测在 forks 池全量跑里挂过一次,单跑必绿)。本用例的断言对象是
     * 「离线折扣口径与在线同源」,不是墙钟本身,故把结算时点钉在 t0 ——
     * 两分支拿同一份名义时长,漂移归零。
     */
    let t0 = 0;
    const setup = (): void => {
      setActivePinia(createPinia());
      const game = useGameStore();
      const player = usePlayerStore();
      const dongfu = useDongfuStore();
      const lore = useLoreStore();
      game.markStarted();
      player.major = 9;
      dongfu.levels.field = 3;
      dongfu.levels.library = 2;
      lore.recipeLore = { p_jvqidan: 0.2 };
      t0 = Date.now();
      game.lastActiveAt = t0 - gapHours * 3600 * 1000;
    };
    const readFrac = (): { herb: number; ore: number; wudao: number; study: number } => ({
      herb: useDongfuStore().frac.herb,
      ore: useDongfuStore().frac.ore,
      wudao: useDongfuStore().frac.wudao,
      study: useLoreStore().studyFrac,
    });

    setup();
    settleOffline(t0);
    const offline = readFrac();

    setup();
    const capSec = Math.min(gapHours * 3600, useDongfuStore().offlineCapHours * 3600);
    const effSec = capSec * OFFLINE_EFFICIENCY;
    useDongfuStore().produce(effSec);
    studyTick(effSec);
    const direct = readFrac();

    expect(offline.herb, `灵草进度:离线 ${offline.herb} vs 直接 ${direct.herb}`).toBeCloseTo(
      direct.herb,
      6,
    );
    expect(offline.ore).toBeCloseTo(direct.ore, 6);
    expect(offline.wudao).toBeCloseTo(direct.wudao, 6);
    expect(offline.study, "藏经阁钻研进度:离线与直接传 effSec 应一致").toBeCloseTo(direct.study, 6);
    expect(offline.herb, "进度不该为 0,否则断言形同虚设").toBeGreaterThan(0);
  });

  /**
   * 修为与灵气**不限时** —— 玩家那句话:「很长时间不登录,灵气/修为也不变化。」
   *
   * 旧口径把它们也按洞府上限切掉(洞府 0 级只结算 8 小时),于是挂一周回来几乎没动。
   * 现在两条账分开:
   *   被动修行(修为 / 灵气):按**真实离线时长**全额结算,不打折也不封顶 ——
   *     修行是身体自己在做的事,不该因为没开 App 就白丢;
   *   产出与派遣(材料 / 钻研 / 历练 / 镇压):仍受洞府上限约束,保留 0.9 挂机折扣。
   * 修为不封顶撑不破后面的境界:它只是"积余",境界仍要一关一关亲手突破;
   * 灵气另有 10 倍容量的银行顶兜着。
   */
  it("修为与灵气不限时:挂 N 天,就按 N 天全额入账(洞府等级不影响这两条)", () => {
    const gapHours = 24 * 7; // 挂一周 —— 远超任何洞府档位的上限
    for (const mansionLevel of [0, 4]) {
      setActivePinia(createPinia());
      const game = useGameStore();
      const player = usePlayerStore();
      const dongfu = useDongfuStore();
      const resources = useResourcesStore();
      game.markStarted();
      player.major = 3;
      player.sub = 0;
      dongfu.setLevel("mansion", mansionLevel);
      resources.$patch({ qi: 0 });
      game.lastActiveAt = Date.now() - gapHours * 3600 * 1000;
      const rate = player.cultPerSec;
      const qiRate = player.qiRegenPerSec;
      const before = toNum(player.exp);
      const summary = settleOffline(Date.now());
      expect(summary, `洞府 ${mansionLevel} 级:离线未结算`).not.toBeNull();
      /*
       * 修为:全额(无 0.9 折扣、无洞府上限)。
       *
       * 起步 qi=0,段内涨过 50% 标称容量后修炼速率带 +15% 充盈档(B84 的段内
       * 状态时间线)—— 故读数落在「全额」与「全额 × 充盈档」之间;精确的
       * 在线/离线同量由 productionChunkingFuzz 的 B84 回归守,这里只守
       * 「不吃折扣、不被封顶」这一条。
       */
      const gained = toNum(player.exp) - before;
      const full = toNum(mulN(gn(rate), gapHours * 3600));
      const withRich = toNum(mulN(gn(rate * (1 + QI_RICH_BONUS)), gapHours * 3600));
      expect(gained, `洞府 ${mansionLevel} 级:修为被打了折或被封顶`).toBeGreaterThanOrEqual(
        full * (1 - 1e-6),
      );
      expect(gained, `洞府 ${mansionLevel} 级:修为多给了(超出充盈档全额)`).toBeLessThanOrEqual(
        withRich * (1 + 1e-6),
      );
      // 灵气:同样按真实时长回充(到银行顶为止 —— 这里是 10 倍容量)
      expect(summary!.qi, `洞府 ${mansionLevel} 级:灵气没按时长入账`).toBeGreaterThan(0);
      const bankCap = player.qiBankCapValue;
      const expectedQi = Math.min(qiRate * gapHours * 3600, bankCap);
      expect(summary!.qi, `洞府 ${mansionLevel} 级:灵气入账量`).toBeCloseTo(expectedQi, 0);
      // 「不限时」的实际效力是"到顶为止":灵气另有 10 倍容量的银行顶兜着,不会无限膨胀
      if (mansionLevel === 0)
        expect(expectedQi, "一周的回气量本该顶到银行上限,否则这条判据没验到顶").toBeCloseTo(
          bankCap,
          0,
        );
      // 而**产出**仍受洞府上限:0 级只结算 8 小时
      if (mansionLevel === 0)
        expect(summary!.capped, "洞府 0 级时产出应受 8 小时上限约束").toBe(true);
      expect(summary!.cappedSeconds).toBeLessThanOrEqual(dongfu.offlineCapHours * 3600 + 1);
    }
  });
});
