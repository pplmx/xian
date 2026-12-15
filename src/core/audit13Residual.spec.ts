/**
 * 第十三轮审计（战斗/历练/秘境/突破/渡劫）修复的回归：
 * D1 场间回血不再乘 healMult、D3 整趟按 expectedWins、D4 事件收益进产出、
 * D5 失败弹窗只在真的取了准备时说要重备、D6 远征推演带逐胜叠层。
 */
import { describe, expect, it } from "vite-plus/test";
import { readSource } from "@/test/readSource";
import { exploreModeRow } from "@/ui/exploreModeText";
import { exploreTripPlan } from "./explorationPlan";
import { tripViabilityText } from "./tripViability";
import { createPinia, setActivePinia } from "pinia";
import { usePlayerStore } from "@/stores/player";
import { REGIONS } from "@/data/regions";
import { exploreEventChance } from "./exploration";

const plan = () => exploreTripPlan({ mode: "normal", petId: null, mods: {}, eventChance: 0 });

describe("D3 整趟产出按 expectedWins", () => {
  it("expectedWins=0 时材料/装备/丹药全为 0；10 场按 10 算", () => {
    const zero = exploreModeRow({
      plan: plan(),
      materialsPerBattle: 1.9,
      equipBattlesPerPiece: 3.2,
      pillBattlesPerPiece: 12.5,
      risk: "安稳",
      bagFree: 120,
      expectedWins: 0,
    });
    expect(Number(zero.materialsPerTrip), "p=0 仍报整趟材料").toBe(0);
    expect(Number(zero.equipPerTrip), "p=0 仍报整趟装备").toBe(0);
    expect(Number(zero.pillPerTrip), "p=0 仍报整趟丹药").toBe(0);
    const ten = exploreModeRow({
      plan: plan(),
      materialsPerBattle: 1.9,
      equipBattlesPerPiece: 3.2,
      pillBattlesPerPiece: 12.5,
      risk: "安稳",
      bagFree: 120,
      expectedWins: 10,
    });
    expect(Number(ten.materialsPerTrip)).toBeCloseTo(19, 0);
    expect(Number(ten.equipPerTrip)).toBeCloseTo(10 / 3.2, 0);
    expect(ten.battles, "计划场次仍保留").toBe(plan().battles);
  });

  it("AdventureView 传 viability.expectedWins 与实发 rewardTotal", () => {
    const view = readSource("src/views/AdventureView.vue");
    expect(view).toContain("expectedWins: viability?.expectedWins ?? plan.battles");
    expect(view).toContain("const rewardTotal = rewardLineFor(m.id, region).total;");
    expect(view).toContain("rewardMult: rewardTotal");
    expect(view).toContain("rewardTotal,");
  });
});

describe("D1 场间回血不再乘 healMult", () => {
  it("carriedHpPct 只加 world.healBetweenPct", () => {
    const src = readSource("src/core/expedition.ts");
    expect(src).toContain("result.playerHpPct + world.healBetweenPct");
    expect(src, "场间回血又被 healMult 折了一次").not.toContain(
      "world.healBetweenPct * (baseRules?.healMult",
    );
  });
});

describe("D5 失败弹窗只在真的取了准备时说要重备", () => {
  it("prepUsed 由无劫分支的实际 ready 决定，渡劫/无准备失败不印", () => {
    const src = readSource("src/core/breakthrough.ts");
    expect(src).toContain("prepUsed = breakthroughPrepState().ready;");
    expect(src).toContain("if (prepUsed) parts.push");
    expect(src, "又用恒真的 !ready 判断").not.toContain(
      "const prepUsed = !breakthroughPrepState().ready",
    );
  });
});

describe("D6 远征推演带逐胜叠层", () => {
  it("forecastExpedition 的 opts 传 perWinPlayerMods", () => {
    const src = readSource("src/core/expedition.ts");
    const at = src.indexOf("export function forecastExpedition");
    const body = src.slice(at, at + 4000);
    expect(body).toContain("perWinPlayerMods: perWinModsOf(useEndgameStore().daoPath)");
    expect(body, "可行流派旧口径被玩家道途污染").toContain("styleRng, baseOpts");
  });
});

describe("D2 出行窗首领位置跟累计胜场/已靖走", () => {
  it("bossIn=0 时报「下一战即是首领」，不再说攒到第 10 胜", () => {
    const text = tripViabilityText({
      battleWinRate: 0.8,
      bossWinRate: 0,
      plannedBattles: 124,
      expectedBattles: 1,
      expectedWins: 0,
      surviveChance: 0,
      retention: 0,
      blocker: "boss",
      bossIn: 0,
    })!;
    expect(text).toContain("下一战即是此地之主");
    expect(text).not.toContain("攒到第 10 胜");
  });

  it("AdventureView 把 winsBefore/cleared 传给 tripViability，源码按累计胜场判首领", () => {
    const view = readSource("src/views/AdventureView.vue");
    expect(view).toContain("winsBefore: region ? adventure.winsIn(region.id) : 0");
    expect(view).toContain("cleared: region ? adventure.cleared.includes(region.id) : false");
    const src = readSource("src/core/tripViability.ts");
    expect(src).toContain("wins >= EXPLORE_BOSS_AFTER_WINS");
    expect(src).toContain("bossIn");
  });
});

describe("D7/D8/D9 逆旅契敌阶、劫日 relief 与日序", () => {
  it("离线与出行窗的敌群也吃逆旅契敌阶 +1", () => {
    const offline = readSource("src/core/offline.ts");
    expect(offline).toContain("region.tier + lifeTrialEnemyTierBonus()");
    expect(offline).toContain('import { lifeTrialEnemyTierBonus } from "./lifeTrialService"');
    const view = readSource("src/views/AdventureView.vue");
    expect(view).toContain("region.tier + lifeTrialEnemyTierBonus()");
    expect(view).toContain("lifeTrialEnemyTierBonus } from");
  });

  it("bestDay 支持按日劫型 relief，BreakthroughCard 按当日劫型传", () => {
    const preview = readSource("src/ui/heavenInsightPreview.ts");
    expect(preview).toContain("reliefOf?: (weatherId: string) => TribulationRelief");
    expect(preview).toContain("reliefOf ? reliefOf(weatherId) : relief");
    const card = readSource("src/components/cultivation/BreakthroughCard.vue");
    expect(card).toContain("tribulationKindFor(targetMajor, weatherId)");
    expect(card).toContain("(weatherId) => currentTribulationRelief(player, tribulationKindFor");
  });

  it("择日行只去掉今天的第一条，不再按 id 过滤重复天时", () => {
    const card = readSource("src/components/cultivation/BreakthroughCard.vue");
    expect(card).toContain(".slice(1)");
    expect(card, "重复天时仍被按 id 整体滤掉").not.toContain(".filter((id) => id !== todayId)");
  });
});

describe("B3 超长战报的播放完成与计数", () => {
  it("playedCount 跟踪进度，playbackDone 不再用 displayed.length", () => {
    const panel = readSource("src/components/adventure/CombatPanel.vue");
    expect(panel).toContain("const playedCount = ref(0)");
    expect(panel).toContain("playedCount.value >= total");
    expect(panel, "仍用截断后的 displayed.length 判播完").not.toContain(
      "displayed.value.length >= Math.min(total, BATTLE_LOG_MAX)",
    );
    expect(panel).toContain("Math.min(playedCount, battleLogTotal)");
    expect(panel).toContain("playedCount.value = entries.length");
    expect(panel).toContain("playedCount.value = idx");
  });
});

describe("B1 古墓 eventMult 真正进入际遇率", () => {
  it("激活古墓（eventMult 1.5）时段际遇率 ×1.5，且在线/离线/出行窗都传它", () => {
    setActivePinia(createPinia());
    const region = REGIONS[0]!;
    const player = usePlayerStore();
    const base = exploreEventChance(region.id, {}, 0);
    player.regionEvent = {
      regionId: region.id,
      eventId: "gumu",
      endsAt: Number.MAX_SAFE_INTEGER,
    };
    expect(player.currentRegionEvent(region.id)?.eventId, "前提：古墓处于激活态").toBe("gumu");
    expect(exploreEventChance(region.id, {}, 0, 1.5)).toBeCloseTo(base * 1.5, 9);
    const exploration = readSource("src/core/exploration.ts");
    expect(exploration).toContain("regionEventDef(activeEv.eventId, player.major)?.eventMult");
    const offline = readSource("src/core/offline.ts");
    expect(offline).toContain("regionEventDef(regEvent.eventId)?.eventMult");
    const view = readSource("src/views/AdventureView.vue");
    expect(view).toContain("regionEventDef(regionEv.eventId, player.major)?.eventMult");
  });
});

describe("B4 远征/虚界按钮与 core 拒绝同源", () => {
  it("未择道途/虚界在途时按钮置灰并说明原因", () => {
    const panel = readSource("src/components/celestial/ExpeditionPanel.vue");
    expect(panel).toContain(
      'const voidRerollLocked = computed(() => endgame.worldRun?.worldId === "void")',
    );
    expect(panel).toContain("!endgame.daoPath || voidRerollLocked || voidRerollShort > 0");
    expect(panel).toContain("!endgame.daoPath || run !== null || daoEntryShort");
    expect(panel).toContain("!endgame.daoPath || expeditionEntryShort > 0");
    expect(panel).toContain('<template v-if="!endgame.daoPath">先择道途</template>');
    expect(panel).toContain('<template v-else-if="voidRerollLocked">远征在途</template>');
  });
});
