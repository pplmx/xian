/**
 * 闭关 / 顿悟 · 出关那一掷与频次闸（第十组第二个模块）
 *
 * ## 既有判据与这一组的分工
 *
 * `earlyGameService.spec` 守的是「触发 / 忽略 / 冷却随档 / 浮层占屏」这些**在线**
 * 分支；`retreatEnlightenment.spec` 守闭关那一份概率与引擎里的调用点；
 * `enlightenCooldown.spec` 守读数与结算同一个 300000；`retreatDecayDisclosure.spec`
 * 守「随境界衰减」这句话。它们都从**在线心跳**出发。
 *
 * 漏掉的是两个方向：
 *
 *   一 **离线出关**：闭关 5 分钟，切后台 / 关页再回来是放置游戏的常态。
 *      离线结算剪掉到期的 buff、并在归来明账里写「闭关期间增益到期：闭关」，
 *      却从不掷出关顿悟 —— 界面上那句「出关时约 X% 携带顿悟」在离线路径是空头承诺。
 *      （B21，产品取舍：离线出关暂不掷；本轮只把文案改成「在线出关时」，见下。）
 *   二 **冷却的边界那一毫秒**与「掷失败不吃冷却 / 浮层占屏不吃冷却」这两条闸门语义，
 *      现有用例只覆盖了「浮层占屏后合上照常触发」，没有钉住边界与失败不消费。
 *
 * ## 输入空间
 *
 * `(触发入口 ∈ 战斗 8% / 闭关 35%) × major 0..20 × 冷却剩余 ∈ {-1, 0, 1, 299999,
 * 300000, 300001} × 随机源 ∈ {必中, 必不中, 固定种子序列} × 弹窗栈 ∈ {空, 占屏}
 * × 离线时长 × 闭关 buff 到期时刻`；固定种子（mulberry32）驱动选项抽取。
 *
 * ## 固定种子
 *
 * 选项抽取用的是 `Math.random`（`openEnlightenment` 直接调它，未注入随机源）。
 * 这里在 `try/finally` 里临时换成 `mulberry32(seed)`，跑完恢复 —— 失败信息仍带 seed，
 * 与 `propertyHarness.spec` 的换随机源口径相同。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { readSource } from "@/test/readSource";
import { resetPinia, stubBrowserApis } from "@/test/specKit";
import { usePlayerStore } from "@/stores/player";
import { useGameStore } from "@/stores/game";
import { useCultivationStore } from "@/stores/cultivation";
import { useResourcesStore } from "@/stores/resources";
import { useDongfuStore } from "@/stores/dongfu";
import { settleOffline } from "@/core/offline";
import { buffDef } from "@/data/buffs";
import { ENLIGHTENMENT_OPTIONS, EARLY_EVENT_DECAY } from "@/data/earlyGame";
import { mulberry32 } from "@/utils/random";
import {
  RETREAT_ENLIGHTEN_CHANCE,
  chooseEnlightenment,
  getCurrentEnlightenment,
  mayTriggerEnlightenment,
  mayTriggerRetreatEnlightenment,
  resetEnlightenmentEvent,
  retreatEnlightenChance,
} from "@/core/earlyGameService";
import { pushModal, removeModal } from "@/ui/modalStack";

const CARD = readSource("src/components/cultivation/RetreatCard.vue")
  .replace(/<!--[\s\S]*?-->/g, "")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/(^|[^:])\/\/[^\n]*/g, "$1");

function seedWorld(): void {
  const player = usePlayerStore();
  player.initCharacter("闭关", { roots: [] } as never);
  player.major = 0;
  useGameStore().markStarted();
  useResourcesStore();
  useDongfuStore();
}

/** 让下一次 `openEnlightenment` 必开，抽取选项改由 seed 决定 */
function openWithSeed(seedValue: number): void {
  const rand = mulberry32(seedValue);
  let i = 0;
  const spy = vi.spyOn(Math, "random").mockImplementation(() => (i++ < 2 ? 0 : rand()));
  try {
    usePlayerStore().setEnlightenmentAt(0);
    resetEnlightenmentEvent();
    expect(mayTriggerRetreatEnlightenment(0), `seed=${seedValue}:闸门应开`).toBe(true);
  } finally {
    spy.mockRestore();
  }
}

beforeEach(() => {
  stubBrowserApis();
  resetPinia();
  resetEnlightenmentEvent();
  seedWorld();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("B21 · 离线出关不掷顿悟（现状：产品取舍，界面须写明「在线」）", () => {
  it("离线期间闭关到期：只记「增益到期」，不开顿悟；同一状态直接掷则能中", () => {
    const now = Date.now();
    const game = useGameStore();
    game.lastActiveAt = now - 10 * 60 * 1000; // 离府 10 分钟
    const cult = useCultivationStore();
    // 挂在 10 分钟前：5 分钟时到期 —— 正好在离线途中「出关」
    cult.addBuff("retreat", now - 10 * 60 * 1000);

    const spy = vi.spyOn(Math, "random").mockReturnValue(0); // 必中
    const summary = settleOffline(now);
    spy.mockRestore();

    const notes = summary?.notes.join("") ?? "";
    expect(notes, "离线结算认得「闭关到期」这件事").toContain("闭关");
    expect(notes, "到期名要报给玩家（否则只知道修为变慢）").toContain("增益到期");
    expect(
      cult.buffs.find((b) => b.defId === "retreat"),
      "到期 buff 应被剪掉",
    ).toBeUndefined();
    expect(
      getCurrentEnlightenment(),
      "离线路径掷了顿悟 —— 若哪天补上，B21 与 RetreatCard 的「在线」二字要一起改",
    ).toBeNull();

    // 反空转：同一状态（冷却为 0、境界 0、无浮层）直接掷是能中的 —— 离线确实吞掉了这次机会
    usePlayerStore().setEnlightenmentAt(0);
    const again = vi.spyOn(Math, "random").mockReturnValue(0);
    expect(mayTriggerRetreatEnlightenment(0), "同一状态直接掷不中，这条对照就没有意义").toBe(true);
    again.mockRestore();
    expect(getCurrentEnlightenment(), "直接掷应开出事件").not.toBeNull();
  });

  it("界面那句承诺写明「在线」—— 离线出关不掷，就不许给离线玩家同样的承诺", () => {
    expect(CARD, "闭关卡没有渲染概率那一行").toContain("retreatEnlightenRate");
    expect(CARD, "概率仍是现算的，不是手抄的数字").toContain("formatPercent(retreatEnlightenRate");
    expect(CARD, "文案没有限定「在线」—— 离线出关不掷，这句话就是空头承诺").toContain("在线出关时");
    // 衰减披露仍在（retreatDecayDisclosure.spec 的第一条口径，别在改文案时弄丢）
    expect(/前期|境界越高|越往后越少|仅前期/.test(CARD), "衰减说明被删掉了").toBe(true);
  });
});

describe("闭关出关那一掷 · 概率与频次闸", () => {
  it("概率 = 35% × 境界存在感，逐境与衰减表同源；到归零的境界一次也不掷", () => {
    for (let major = 0; major <= 20; major += 1) {
      const expected = RETREAT_ENLIGHTEN_CHANCE * earlyEventDecayOf(major);
      expect(retreatEnlightenChance(major), `多数=${major}`).toBeCloseTo(expected, 12);
    }
    expect(RETREAT_ENLIGHTEN_CHANCE).toBeGreaterThan(0);
    expect(RETREAT_ENLIGHTEN_CHANCE).toBeLessThan(1);
    // 归零之后：即使 `Math.random()` 取到 0（`0 > 0` 为假）也不许开事件
    const player = usePlayerStore();
    player.major = 4;
    const spy = vi.spyOn(Math, "random").mockReturnValue(0);
    resetEnlightenmentEvent();
    expect(mayTriggerRetreatEnlightenment(4), "元婴之后仍掷出顿悟").toBe(false);
    expect(getCurrentEnlightenment()).toBeNull();
    expect(EARLY_EVENT_DECAY.enlightenment.later, "衰减表到界外不再是 0").toBe(0);
    spy.mockRestore();
  });

  it("冷却边界：正好 300000ms 已可触发，少 1ms 不行", () => {
    vi.useFakeTimers();
    const t0 = new Date("2026-03-01T00:00:00Z").getTime();
    vi.setSystemTime(t0);
    const player = usePlayerStore();
    const rand = vi.spyOn(Math, "random").mockReturnValue(0);

    player.setEnlightenmentAt(t0 - 299_999);
    resetEnlightenmentEvent();
    mayTriggerEnlightenment();
    expect(getCurrentEnlightenment(), "冷却还剩 1ms 就掷了").toBeNull();
    expect(player.enlightenmentAt, "被冷却挡下的这一拍不许动时间戳").toBe(t0 - 299_999);

    player.setEnlightenmentAt(t0 - 300_000);
    resetEnlightenmentEvent();
    mayTriggerEnlightenment();
    expect(getCurrentEnlightenment(), "冷却正好走完却不掷").not.toBeNull();

    rand.mockRestore();
  });

  it("掷失败不吃冷却、不推进时间戳 —— 下一拍还能再掷", () => {
    const player = usePlayerStore();
    const spy = vi.spyOn(Math, "random").mockReturnValue(0.999);
    player.setEnlightenmentAt(0);
    resetEnlightenmentEvent();
    mayTriggerEnlightenment();
    expect(getCurrentEnlightenment()).toBeNull();
    expect(player.enlightenmentAt, "没中却记了冷却 —— 等于随机吞掉一次机会").toBe(0);
    spy.mockRestore();
  });

  it("浮层占屏时两个入口都不掷、也不消费冷却；合上之后照常", () => {
    const player = usePlayerStore();
    const rand = vi.spyOn(Math, "random").mockReturnValue(0);
    const entry = { closable: true, close: () => undefined };
    pushModal(entry);
    try {
      player.setEnlightenmentAt(0);
      resetEnlightenmentEvent();
      mayTriggerEnlightenment();
      mayTriggerRetreatEnlightenment(0);
      expect(getCurrentEnlightenment(), "浮层占屏时仍叠了一扇").toBeNull();
      expect(player.enlightenmentAt, "忙碌时不许消费冷却").toBe(0);
    } finally {
      removeModal(entry);
    }
    mayTriggerRetreatEnlightenment(0);
    expect(getCurrentEnlightenment(), "合上之后应照常触发").not.toBeNull();
    rand.mockRestore();
  });
});

describe("顿悟选项 · 抽取与落账（固定种子）", () => {
  it("任意种子都抽 3 个不同类型、且每一项都有可结算的去处", () => {
    for (let seedValue = 1; seedValue <= 40; seedValue += 1) {
      openWithSeed(seedValue);
      const event = getCurrentEnlightenment();
      expect(event, `seed=${seedValue}:没开出事件`).not.toBeNull();
      expect(event!.options, `seed=${seedValue}:选项数`).toHaveLength(3);
      const types = event!.options.map((o) => o.type);
      expect(new Set(types).size, `seed=${seedValue}:同类型选项重复`).toBe(3);
      for (const opt of event!.options) {
        const known = opt.buffId ? buffDef(opt.buffId) : undefined;
        ensureOption(opt, known, seedValue);
        expect(opt.label.length, `seed=${seedValue}:选项没有名字`).toBeGreaterThan(0);
      }
      resetEnlightenmentEvent();
    }
  });

  it("选中哪一项就落哪一项的账：buff 进 cultivation，悟道点现加", () => {
    for (let seedValue = 1; seedValue <= 12; seedValue += 1) {
      const cult = useCultivationStore();
      const resources = useResourcesStore();
      cult.buffs = [];
      resources.wudao = 0;

      openWithSeed(seedValue);
      const opt = getCurrentEnlightenment()!.options[0]!;
      const beforeWudao = resources.wudao;
      chooseEnlightenment(0);

      expect(getCurrentEnlightenment(), "选完事件应清空").toBeNull();
      if (opt.buffId) {
        const inst = cult.buffs.find((b) => b.defId === opt.buffId);
        expect(inst, `seed=${seedValue}:${opt.label} 的 buff 没上身`).toBeDefined();
        const def = buffDef(opt.buffId)!;
        expect(inst!.endsAt, "时长应与 buffs.ts 同源").toBeGreaterThan(Date.now());
        expect(def.durationSec).toBeGreaterThan(0);
        expect(resources.wudao, "buff 选项不该顺带发悟道点").toBe(beforeWudao);
      } else {
        expect(opt.reward, `seed=${seedValue}:${opt.label} 既无 buff 也无 reward`).toBeTruthy();
        expect(resources.wudao - beforeWudao, `seed=${seedValue}:${opt.label} 悟道点没入账`).toBe(
          opt.reward!.value,
        );
        expect(cult.buffs, "即时奖励选项不该挂 buff").toHaveLength(0);
      }
    }
  });

  it("越界选项号是空操作：事件还在，不许被半关掉", () => {
    openWithSeed(7);
    const event = getCurrentEnlightenment()!;
    chooseEnlightenment(event.options.length);
    expect(getCurrentEnlightenment()?.id, "越界号把事件关掉了").toBe(event.id);
  });
});

/** 与 `earlyEventDecay` 同一张表；单列出来是为了让期望值一眼可核对 */
function earlyEventDecayOf(major: number): number {
  const table = EARLY_EVENT_DECAY.enlightenment;
  if (major <= 0) return table.lianqi;
  if (major === 1) return table.zhuji;
  if (major === 2) return table.jindan;
  if (major === 3) return table.yuanying;
  return table.later;
}

function ensureOption(
  opt: (typeof ENLIGHTENMENT_OPTIONS)[number],
  def: ReturnType<typeof buffDef>,
  seedValue: number,
): void {
  if (opt.buffId) {
    expect(def, `seed=${seedValue}:选项 ${opt.label} 指向未注册 buff ${opt.buffId}`).toBeDefined();
    expect(
      Object.keys(def!.mods).length,
      `seed=${seedValue}:${opt.label} 没有效果`,
    ).toBeGreaterThan(0);
    return;
  }
  expect(opt.reward, `seed=${seedValue}:${opt.label} 既无 buff 也无 reward`).toBeTruthy();
  expect(opt.reward!.value, `seed=${seedValue}:${opt.label} 奖励为 0`).toBeGreaterThan(0);
}
