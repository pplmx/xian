/**
 * 转世服务 —— 死亡 / 轮回 / 永久成长
 *
 * Phase 32.5 起,转世交割的重心从"再拿一次道果与天赋"移到了
 * "把这一世的所知所历带走":归档履历、结算命题、折算宿慧、补齐认知、立下新题。
 * 属性那一份仍在(道果与天赋照旧),但它已不再是玩家转世的理由。
 */
import { rng } from "@/utils/random";
import { yearsShown } from "@/utils/format";
import { TALENTS } from "@/data/talents";
import { TALENT_DRAW_DIV } from "@/data/constants";
import { HERB_GRADES } from "@/data/herbGrades";
import { lifeThemeDef } from "@/data/lifeThemes";
import { nextStageAfter, stageAt } from "@/data/samsara";
import { rollLinggen } from "./linggenGen";
import { collect, track } from "./progress";
import {
  aptitudeFloorNow,
  beginLife,
  carryLore,
  carryLoreInsight,
  carryLorePreview,
  currentStage,
  lifeInsight,
  offerThemes,
  totalInsight,
  vowProgress,
  vowResult,
} from "./samsaraService";
import { usePlayerStore } from "@/stores/player";
import { useResourcesStore } from "@/stores/resources";
import { useInventoryStore } from "@/stores/inventory";
import { useCultivationStore } from "@/stores/cultivation";
import { useAdventureStore } from "@/stores/adventure";
import { useApprenticeStore } from "@/stores/apprentice";
import { useEndgameStore } from "@/stores/endgame";
import { useGameStore } from "@/stores/game";
import type { GNum, LifeReview, ReincarnationView } from "@/types";
import { recordMilestone } from "./identity";
import { resetApexCultRemainder, resetApexQiRemainder } from "./apexCultivation";
import { abandonExpedition } from "./expedition";
import { gnZero } from "@/utils/gnum";
import { librarySubGongfaSlots } from "@/data/buildings";
import { notify } from "./notify";
import {
  currentReincarnationView,
  setDeathDialog,
  setReincarnationView,
  showOfflineSummary,
} from "./uiPort";

/** 至少金丹境方可主动兵解 */
export const MANUAL_REBIRTH_MIN_MAJOR = 2;

export { daoFruitGain } from "./formulas";
import { daoFruitGain } from "./formulas";
import { archiveLifeTrial } from "./lifeTrialService";
import { rerollMortalWorld } from "./mortalWorldService";
import { archiveBond } from "./daoluService";
import { drawMany } from "wanxiang-engine";
import { lifeForge } from "./heritageForge";
import { carriesAllLore, hasTalentChoiceBonus, keepsAllGongfa } from "./heritageEffects";

/**
 * 天赋牌堆 —— 抽到的天赋不再重复出现,故每项都按"一次性"标记;
 * 排除掉的那些(已拥有)通过 seen 传进去。字段名对上库的 DeckEntry。
 */
const TALENT_DECK = TALENTS.map((t) => ({
  def: t,
  id: t.id,
  weight: t.weight,
  once: true,
}));

/** 抽 N 项天赋:加权、不重复、可排除已拥有的 —— 抽取规则由库的牌堆给 */
function drawTalents(count: number, exclude: Set<string>): string[] {
  return drawMany(TALENT_DECK, { level: 0, tags: [], seen: [...exclude] }, rng, count).map(
    (e) => e.id,
  );
}

/** 结算刚过完的这一世:命题结局与本世所得宿慧 */
function reviewLastLife(): LifeReview {
  const player = usePlayerStore();
  const vow = player.reincarnation.vow;
  const result = vowResult();
  const def = vow ? lifeThemeDef(vow.themeId) : undefined;
  const prog = vowProgress();
  // 命题只在真正走到底时给宿慧;未竟与破题都不给,但也不扣
  const themeInsight = result === "done" && def ? def.insight : 0;
  return {
    index: player.reincarnation.count + 1,
    // 这一世的名号在这一刻取定 —— 确认页会改下一世的名字,回照不能跟着变
    name: player.name,
    realmLabel: player.realmName,
    age: yearsShown(player.age),
    themeId: vow?.themeId ?? null,
    themeResult: result,
    themeCur: prog?.cur ?? 0,
    themeNeed: prog?.need ?? 0,
    insightGained: lifeInsight(player.major) + themeInsight,
  };
}

/**
 * 准备转世界面数据。
 *
 * 此处只算不改 —— 宿慧、履历、认知一概等到 confirmReincarnation 才落账。
 * 原因很实际:玩家可能在这一步刷新页面,重开后会再点一次「兵解转世」,
 * 若在此就发放宿慧,同一世的阅历会被记两遍。
 */
// ============ 转世重拟名号 ============

/** 道号词根(两字)与尾缀 —— 新一世换新名号,确认页可改回(玩家反馈「转世名字没重随机」) */
export const DAOHAO_CORES = [
  "清虚",
  "妙微",
  "抱朴",
  "守拙",
  "漱玉",
  "归真",
  "太虚",
  "玄真",
  "素心",
  "青冥",
  "孤鸿",
  "静虚",
  "凌云",
  "白云",
  "回月",
  "灵犀",
  "紫电",
  "青锋",
  "归藏",
  "抱元",
  "守一",
  "忘机",
  "澄澈",
  "栖霞",
  "望舒",
  "扶摇",
  "冲虚",
  "无涯",
  "观澜",
  "清风",
];
export const DAOHAO_SUFFIXES = ["真人", "道人", "散人", "子", "居士", "上人"];

/** 掷一个道号草稿(可注入随机源,便于测试钉死) */
export function rollReincarnateName(rand: { pick: <T>(arr: T[]) => T | undefined } = rng): string {
  const core = rand.pick(DAOHAO_CORES) ?? "守拙";
  const suffix = rand.pick(DAOHAO_SUFFIXES) ?? "散人";
  return `${core}${suffix}`;
}

export function prepareReincarnation(): ReincarnationView {
  const player = usePlayerStore();
  const owned = new Set(player.reincarnation.talents);
  const draws = 1 + Math.floor(player.major / TALENT_DRAW_DIV);
  // 炼虚通感(宿命传承):三选一 → 四选一
  const choiceCount = 3 + (hasTalentChoiceBonus(player.reincarnation.heritage) ? 1 : 0);
  const choices = drawTalents(choiceCount, owned);
  const extras = draws > 1 ? drawTalents(draws - 1, new Set([...owned, ...choices])) : [];

  const review = reviewLastLife();
  const stageBefore = currentStage();
  /*
   * 传承的**先后**与 confirm 一致：先 addHeritage(这一世锻出的那一枚)再算效果。
   * gongfaKeep 与「真仙道痕全带灵材」都读这一份 heritageAfter，两处同源。
   */
  const gained = lifeForge(player.major)?.id ?? null;
  const heritageAfter = gained
    ? [...player.reincarnation.heritage, gained]
    : [...player.reincarnation.heritage];
  const allLore = carriesAllLore(heritageAfter as never);
  /*
   * 两层宿慧：`preCarryInsight` 是 confirm 用来选「按哪一阶补认」的输入
   * （confirm 用同一个式子现算，见 stageForCarry），`insightAfter` 是玩家回照后
   * 真实的 `totalInsight()` —— 补认灵材折的现量也算进去。
   *
   * 补认只按**补认前**的阶做一次（与 confirm 的单程 carryLore 一致），
   * 不迭代到收敛；否则预告会比结算多认一阶。
   */
  const preCarryInsight = totalInsight() + review.insightGained;
  const carryStage = stageAt(preCarryInsight);
  const insightAfter = preCarryInsight + carryLoreInsight(carryStage, allLore);
  const stageAfter = stageAt(insightAfter);
  const next = nextStageAfter(insightAfter);

  // 走到底过的题不再重复出现 —— 第五世不该还在琢磨"这一世先把丹结了"
  const done = new Set(
    player.reincarnation.lives.filter((l) => l.themeResult === "done").map((l) => l.themeId),
  );
  const pool = offerThemes(stageAfter, (arr) => rng.pick(arr));
  const fresh = pool.filter((x) => !done.has(x.id));

  const view: ReincarnationView = {
    daoFruitGained: daoFruitGain(player.major, player.sub),
    talentChoices: choices,
    extraTalents: extras,
    review,
    insightAfter,
    stageName: stageAfter.name,
    stageDesc: stageAfter.desc,
    stageAdvanced: stageAfter.index > stageBefore.index,
    toNextStage: next ? next.insight - insightAfter : null,
    knownMaterials: carryLorePreview(carryStage, allLore),
    nextLinggen: rollLinggen(rng, aptitudeFloorNow()),
    /*
     * 与上面那一枚灵根**同一刻**取的输入快照,供弹窗说「这副牌是垫着多少掷的」。
     * 不在这里存、改成弹窗现算的话,确认那一刻宿慧已经加过 review.insightGained,
     * 现算会多一格 —— 与 `nextLinggen` 同一条 WYSIWYG 纪律。
     */
    linggenFloor: {
      lives: player.reincarnation.count,
      insight: totalInsight(),
    },
    themeChoices: (fresh.length > 0 ? fresh : pool).map((x) => x.id),
    themeFree: stageAfter.themeFreeChoice,
    /*
     * 功法带走的预告:与 confirm 调的是同一套判断(keepsAllGongfa / stage.keepOneGongfa)。
     * 玩家在确认前看得到「哪一门保层数」,才不会把该练的那门留在低层。
     *
     * 注意传承的**先后**:confirm 先 addHeritage(这一世锻出的那一枚)再算 carryGongfa ——
     * 所以这一世刚锻出「大乘道统」的人,这次转世就能全带层数。预告必须按同一份
     * 传承表算,否则会出现「预告说回一层、实际全带」(本轮用例正是这样抓到的)。
     */
    gongfaKeep: (() => {
      const learned = useCultivationStore().learned;
      const keepAll = keepsAllGongfa(heritageAfter as never);
      const keepOne = !keepAll && carryStage.keepOneGongfa;
      let keepOneId: string | null = null;
      let keepOneLevel = 0;
      for (const [id, lv] of Object.entries(learned)) {
        if (keepOne && lv > keepOneLevel) {
          keepOneId = id;
          keepOneLevel = lv;
        }
      }
      return { total: Object.keys(learned).length, keepAll, keepOneId, keepOneLevel };
    })(),
    // ISS-302:这一世到的最高未锻造门槛 —— 深修的「我是谁」。只算不改,confirm 才落账
    heritageGained: gained,
    // 新一世的随机道号草稿(确认页可改回)
    nameDraft: rollReincarnateName(),
  };
  setReincarnationView(view);
  return view;
}

/**
 * 已习功法的折损。
 *
 * 「记得哪些功法」是记忆,留下;**练到几层**是修为进度,随皮囊归零(回到一层的起手)。
 * 到了「百世老修」这一阶,修为最深的那一门可以完整带走 ——
 * 练过百世的东西,不至于连怎么起手都忘了。
 */
function carryGongfa(
  learned: Readonly<Record<string, number>>,
  keepOne: boolean,
  keepAll = false,
): Record<string, number> {
  // 大乘道统(宿命传承):练过的层数全带,不再折回起手
  if (keepAll) return { ...learned };
  let keptId: string | null = null;
  if (keepOne) {
    for (const [id, lv] of Object.entries(learned)) {
      if (keptId === null || lv > (learned[keptId] ?? 0)) keptId = id;
    }
  }
  const out: Record<string, number> = {};
  for (const [id, lv] of Object.entries(learned)) {
    out[id] = id === keptId ? lv : 1;
  }
  return out;
}

/**
 * 确认转世。
 *
 * @param chosenTalentId 择一的先天之姿(炼虚通感四选一,其余三选一)
 * @param chosenThemeId 这一世立下的题(null 为不立题)
 * @param nextName 这一世的名号(确认页的随机道号草稿,玩家可改;缺省则保持原名)
 */
export function confirmReincarnation(
  chosenTalentId: string | null,
  chosenThemeId: string | null = null,
  nextName?: string,
): void {
  const player = usePlayerStore();
  const resources = useResourcesStore();
  const inventory = useInventoryStore();
  const cultivation = useCultivationStore();
  const adventure = useAdventureStore();
  const view = currentReincarnationView();
  if (!view) return;
  // 确认即先收走 view:整段结算接下来会改一堆 store,若某一步抛错,view 已空,
  // 重入立即返回 —— 不会把同一世阅历/道果/天赋再发一遍(view 就地保留用于结算)。
  setReincarnationView(null);
  /*
   * 「按哪一阶补认/留功法」是转世预告与交割的共用口径：在**任何加减宿慧之前**
   * 用 `totalInsight() + 本世宿慧` 现算（prepare 的 carryStage 是同一个式子）。
   * 不能读 `view.insightAfter` —— 它已是补认后的展示总额；拿它再补认会多认一阶，
   * 与预告的 knownMaterials / gongfaKeep 分叉。
   */
  const stageForCarry = stageAt(totalInsight() + view.review.insightGained);

  // 永久收获
  player.addDaoFruit(view.daoFruitGained);
  const gained = [...view.extraTalents];
  if (chosenTalentId && view.talentChoices.includes(chosenTalentId)) gained.push(chosenTalentId);
  for (const id of gained) player.addTalent(id);
  // ISS-302:一世至多一悟 —— 本世到达的最高未锻造传承,在此一次性落账(随神魂不灭)
  if (view.heritageGained) player.addHeritage(view.heritageGained);

  // 这一世的账:履历归档、宿慧落袋。二者都只在此处发生一次
  const r = view.review;
  player.recordLife({
    index: r.index,
    major: player.major,
    realmLabel: r.realmLabel,
    age: r.age,
    themeId: r.themeId,
    themeResult: r.themeResult,
    insight: r.insightGained,
    // 逆旅契入履历 —— 这是契约唯一的回报:被记住,且不进任何计算
    trialId: archiveLifeTrial(),
    /*
     * 本世灵根随履历入册 —— 这一步**必须**在 `player.rebirth()` 之前做:
     * 那一刻 `player.linggen` 仍是这一世的那副,之后就被换成来世那一副。
     *
     * 且必须是**拷贝**:`roots` 原样塞进去时,后面任何一次灵根改动都会把
     * 历世履历里的每一世一起改写 —— 十世旧账会一起显示成最新那世的牌面。
     * 品阶名是字符串天然安全,根数组必须新开一份。
     *
     * 老存档没有这一栏;`player.linggen` 理论上非空(建号必有),仍防御性兜底。
     */
    linggen: player.linggen
      ? {
          gradeName: player.linggen.gradeName,
          roots: player.linggen.roots.map((root) => ({ ...root })),
        }
      : undefined,
    at: Date.now(),
  });
  player.addInsight(r.insightGained);
  // 契随皮囊一同散去,下一世要签得重新花道果
  player.setLifeTrial(null);

  // 重置今生
  /*
   * 大道熔真的余数随这一世作废 —— 它记的是「满级之后还差多少凑一枚道源」,
   * 转世后修为归零,上辈子的零头不该带到下一世的熔炉里(那会是一份
   * 没有主人的账)。
   */
  resetApexCultRemainder();
  resetApexQiRemainder();
  resources.spiritStone = gnZero() as GNum;
  resources.setQi(0, 1);
  resources.wudao = 0;
  // 灵草五品一体清零(草是外物,不随轮回带走)
  for (const g of HERB_GRADES) resources.spendHerbs(g, resources.herbOf(g));
  resources.ore = 0;
  resources.page = 0;
  resources.dust = 0;
  inventory.items = [];
  inventory.equipped = {};
  inventory.pills = {};
  // 法宝亦是外物,随皮囊一同散去——留下的只有认知(丹方、药性、铭纹、器谱皆在 lore)
  inventory.artifacts = [];
  inventory.equippedArtifacts = [];
  // 已习功法保留但层数归零回一层(顶阶可留一门满层)—— 折半系数早已撤(见 constants 注)
  cultivation.learned = carryGongfa(
    cultivation.learned,
    stageForCarry.keepOneGongfa,
    keepsAllGongfa(player.reincarnation.heritage),
  );
  cultivation.buffs = [];
  // 悟道分支是「一经择定终身不改 / 转世保留」的永久抉择:记录不该随层数折回而删除,
  // 否则重将此功法修到满级后能改选另一条分支。词条是否并入已由 cultivation.gongfaMods
  // 按「仍满级」把关(见其注释),层数折回后分支词条自然失效 —— 记录须完好保留。
  adventure.setSession(null);
  adventure.setPendingEvent(null, 0);
  adventure.unlocked = ["qingyun"];
  // 新的一世,新的天地:换一个本世之界(与上一世去重)
  const endedWorld = adventure.mortalWorld;
  if (!rerollMortalWorld()) {
    adventure.archiveMortalWorld(endedWorld);
    adventure.setMortalWorld(null);
  }
  // 关系归档:历史留下,人不留下。只写一条记录,不产出任何资源
  const bondRec = archiveBond();
  if (bondRec) player.recordBond(bondRec);
  adventure.cleared = [];
  // 妖气复聚与靖洁时刻是本世进度,换世必须连坐清掉 —— 否则新世刚出生的世界地图
  // 还挂着旧世「妖气复聚 · 旧主归来」徽标,而读档重载后 sanitize 又把它们对齐成空,
  // 造成"内存态 ≠ 持久态"分叉(sanitize 只对齐,不背主动重置的锅)。
  adventure.revived = [];
  adventure.clearedAt = {};
  adventure.lastBattle = null;
  // (洞府/灵脉/灵兽的归零在 player.rebirth() 里,与其余「本世进程」同处一地)
  // 弟子是今生家业,随皮囊散去;若教出过真传,凝成一丝跨世之缘由新世 starter 带回
  useApprenticeStore().resetForRebirth();

  // 认知不因转世清零,只按阶补齐:该认得的药,睁眼就该认得
  const recognized = carryLore(stageForCarry, carriesAllLore(player.reincarnation.heritage));
  const releasedSuppressed = player.suppressedRegions.length;
  /*
   * **直接用 view 里那一枚,不再 roll** —— 见 `types/index.ts` 的 `nextLinggen` 注释
   * 与 `docs/superpowers/plans/2026-09-14-reincarnation-linggen-visibility.md` 的
   * Global Constraints:「所见即所得」「若 `nextLinggen` 缺失,视为不变量违例,
   * 不做二次 roll 兜底」。
   *
   * 这里原先带着一个 `??` 兜底 —— 那半个分支是**死代码**
   * (类型上是必填字段,`if (!view) return;` 之后必然存在),而且它一旦真被执行,
   * 玩家会拿到一枚**没在第二程预告过**的灵根,恰是这条契约要杜绝的情形。
   * 删掉它:违例就让它响亮地崩,而不是静默换一枚。
   */
  player.rebirth(view.nextLinggen);
  // 天赋的道历记在**新世**：collect 读 codexMomentOfPlayer，必须先 rebirth 再收（D3）
  for (const id of gained) collect("talent", id);
  // 辅修位是洞府建筑(外物),洞府随转世重置 —— 新世只带得下 dongfu.subGongfaSlots 席
  // (藏经阁 0 级 = 1 席)。此前 subGongfa 未动,旧世 >1 门的辅修词条会带着越界词条开新世,
  // 与「辅修席满」判据(cultivation.gongfaMods 不看 slot 上限)对不上。按新世席数裁剪。
  const subCap = librarySubGongfaSlots(0);
  cultivation.subGongfa = cultivation.subGongfa
    .filter((g) => cultivation.learned[g] !== undefined)
    .slice(0, subCap);
  if (releasedSuppressed > 0) {
    notify(`${releasedSuppressed} 处昔日镇压之地,妖气复聚 —— 此世再走一遭`, "info");
  }
  // 新的一世:上一世的建号草稿作废,「逆天改命」额度归满
  useGameStore().resetCreateDraft();
  // 新一世,新名号:确认页掷出的随机道号(玩家可改回)。「名随神魂不灭」让位给
  // 「每世一换」—— 换的只是这一世如何自报家门,神魂所系之物依旧跨世
  if (nextName && nextName.trim()) player.setName(nextName.trim());
  // 道途归还天地,道源与道痕随神魂不灭。
  // 在途远征若未清,先按「中道而返」记一笔殁 + 提示 —— 转世不该静默吞掉入场费又不落痕
  // (onRebirth 只置空,不记痕、不退费、无提示)。
  const endgameStore = useEndgameStore();
  if (endgameStore.worldRun) abandonExpedition();
  endgameStore.onRebirth();
  // 立下这一世的题。快照须在重置之后取,「本世」方才从此刻算起。
  // 先撤上一世的题:立誓一世一次,beginLife 靠"有没有题"认出这一世已经立过(见 samsaraService)
  player.setVow(null);
  beginLife(view.themeChoices.includes(chosenThemeId ?? "") ? chosenThemeId : null);
  recordMilestone("first_rebirth");
  track("reincarnations");
  setDeathDialog(false);
  // 旧世的离线回执随旧世一起收卷：新世已换岁数/修为，留着那屏数字只会对不上（D2）
  showOfflineSummary(null);
  notify("一梦轮回,你在玄枢山下再度睁开双眼", "rare");
  if (view.stageAdvanced) notify(`宿慧渐厚,你已是「${view.stageName}」`, "rare");
  if (recognized > 0) notify(`睁眼之际,${recognized} 味灵材的名字自行浮上心头`, "info");
}
