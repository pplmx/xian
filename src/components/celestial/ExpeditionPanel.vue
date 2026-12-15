<template>
  <div class="celestial-expedition-ledger" data-celestial-expedition-ledger>
    <!-- 进行中的远征 -->
    <section class="celestial-expedition-chapter" data-celestial-chapter="run" data-celestial-run>
      <FolioChapterHead
        data-celestial-chapter-head
        index="壹"
        title="在途远征"
        :hint="
          runPact ? `契约「${runPact.name}」 · 走到哪重,下一步就在此` : '走到哪重,下一步就在此'
        "
        :fact="run && runWorld ? `${runWorld.name} · ${run.rows.length} 战` : '未启程'"
      />
      <div v-if="run && runWorld" class="celestial-expedition-run">
        <!-- 行程点列:走到哪一重,一目了然 -->
        <div class="mb-2 flex items-center gap-1.5">
          <template v-for="(s, i) in RUN_STAGES" :key="s">
            <span
              v-if="i > 0"
              class="h-px min-w-3 grow transition-colors"
              :class="i <= run.layer ? 'bg-cinnabar/45' : 'bg-ink/15'"
            />
            <span
              class="flex items-center gap-1 text-note"
              :class="
                i < run.layer
                  ? 'text-ink-soft'
                  : i === run.layer
                    ? 'font-kai text-cinnabar'
                    : 'text-ink-faint'
              "
            >
              <span
                class="inline-block h-1.5 w-1.5 rounded-full"
                :class="
                  i < run.layer
                    ? 'bg-ink-soft/70'
                    : i === run.layer
                      ? 'bg-cinnabar animate-breathe'
                      : 'border border-ink/30'
                "
              />
              {{ s }}
            </span>
          </template>
        </div>
        <p class="text-body text-ink-faint tabular">
          已历 {{ run.rows.length }} 战 · 沿途道源 +{{ run.bonus }} · 携血
          {{ formatPercent(run.carriedHpPct, 0) }}
          <template
            v-if="run.winStacks && (endgame.daoPath === 'sword' || endgame.daoPath === 'slaughter')"
          >
            · {{ endgame.daoPath === "sword" ? "蓄势" : "杀意" }} {{ run.winStacks }} 层
          </template>
        </p>
        <!--
          杀伐道速战之赏的读数:机制一直在跑,而玩家此前只从 toast 尾巴知道
          拿没拿到,永远不知道差几回合跳档。这一行把它摊开(见 ui/slaughterSpeed)。
          非杀伐道整行不出 —— 不给别的道途看一条无关的空读数。
        -->
        <p v-if="speedTier" class="text-note text-ink-faint tabular" data-expedition-speed-tier>
          {{ speedTier.text }}
        </p>
        <div class="mt-1.5 space-y-1">
          <p v-for="(row, i) in run.rows" :key="i" class="flex justify-between text-body">
            <span :class="row.win ? 'text-ink-soft' : 'text-cinnabar'">
              第{{ i + 1 }}战 {{ row.foeName }} · {{ row.win ? "胜" : "负" }}
            </span>
            <span class="tabular text-ink-faint"
              >{{ row.rounds }}回合 · 余血{{ formatPercent(row.hpLeftPct, 0) }}</span
            >
          </p>
        </div>
        <div class="ink-divider-mark my-2.5" />
        <!-- 择路 -->
        <template v-if="run.layer < EXPEDITION_ROUTE_LAYERS && currentNodes">
          <p class="mb-1.5 text-body text-ink-faint">
            第 {{ run.layer + 1 }} 重 · 两径择一(层间可回凡界换构筑)
          </p>
          <!--
          极窄档(195 CSS px)单列:两径并排时每格内宽只剩 ~52px,节点说明
          「巨魔守关,一锤定音」被压成三行竖排(自检在后期档量到)。单列后每格 137px。
        -->
          <div class="stagger-in grid grid-cols-2 gap-2 tinylens:grid-cols-1">
            <button
              v-for="(node, i) in currentNodes"
              :key="node.id"
              class="celestial-route-choice rounded-[2px] border-0 bg-transparent px-2.5 py-2 text-left active:scale-97 hoverable:hover:border-cinnabar"
              @click="pickNode(i as 0 | 1)"
            >
              <p class="font-kai text-title text-ink">{{ node.name }}</p>
              <p class="mt-0.5 text-note text-ink-faint">{{ node.desc }}</p>
              <p class="mt-1 text-note text-cinnabar">险:{{ node.riskText }}</p>
              <p class="text-note text-gold-ink tabular">道源 +{{ node.bonus }}</p>
              <p v-if="nodePreviews[i]" class="mt-0.5 text-note text-violet-ink">
                天机:{{ nodePreviews[i]!.winText }}
              </p>
            </button>
          </div>
        </template>
        <!-- 界主 -->
        <template v-else-if="run.layer === EXPEDITION_GUARDIAN_LAYER">
          <p class="mb-1.5 text-body text-ink-faint">
            {{ cnNumber(EXPEDITION_ROUTE_LAYERS) }}重已过,界主临阵。可先回凡界整备,再来决战。
          </p>
          <p v-if="guardianPreview" class="mb-1.5 text-note text-violet-ink">
            天机:{{ guardianPreview.winText }} · {{ guardianPreview.skillLines.join(" / ") }}
          </p>
          <button
            class="btn-seal w-full !py-2 !text-title pulse-ready animate-glow-pulse"
            @click="fightBoss"
          >
            决战 · {{ runWorld.guardian.name }}
          </button>
        </template>
        <template v-if="abandonArmed">
          <p class="mt-2 rounded-[2px] bg-cinnabar/6 px-2.5 py-1.5 t-note text-cinnabar">
            此行 {{ runWorld.entryCost }} 道源与已攒的沿途道源
            {{ run.bonus > 0 ? `+${run.bonus}` : "" }}尽付东流,战果与纪录不保。
          </p>
          <div class="mt-1.5 flex gap-2">
            <button class="btn-ghost flex-1 !py-1.5 !text-body" @click="abandonArmed = false">
              再想想
            </button>
            <button class="btn-seal flex-1 !py-1.5 !text-body" @click="abandonRun">
              确认中道而返
            </button>
          </div>
        </template>
        <button
          v-else
          class="btn-ghost mt-2 w-full !py-1.5 !text-body !text-ink-faint"
          @click="abandonArmed = true"
        >
          中道而返(道源不退)
        </button>
      </div>
      <p v-else class="celestial-expedition-empty" data-celestial-run-empty>
        此刻没有在途远征。从下一章择一界,立契启程；途中每一重都可回凡界换构筑。
      </p>
    </section>

    <!-- 特殊世界 -->
    <section
      class="celestial-expedition-chapter"
      data-celestial-chapter="worlds"
      data-celestial-worlds
    >
      <FolioChapterHead
        data-celestial-chapter-head
        index="贰"
        title="特殊规则世界"
        hint="择契而入,逐层择路"
        :fact="`${CELESTIAL_WORLDS.length + (endgame.voidWorld ? 1 : 0)} 界 · ${
          endgame.voidWorld ? '虚门可窥' : '虚门待窥'
        }`"
      />
      <div class="celestial-world-ledger">
        <article v-for="world in CELESTIAL_WORLDS" :key="world.id" class="celestial-world-row">
          <p class="celestial-world__head flex flex-wrap items-center gap-2">
            <span
              class="grid h-8 w-8 shrink-0 place-items-center rounded-[2px] bg-indigo-ink/85 font-kai text-section text-paper"
            >
              {{ world.seal }}
            </span>
            <span class="shrink-0 font-kai text-title tracking-[0.2em] text-ink">{{
              world.name
            }}</span>
            <span
              v-if="endgame.worldClears[world.id]"
              class="chip-ink shrink-0 border-jade/60 text-note text-jade"
            >
              已破 ×{{ endgame.worldClears[world.id] }}
            </span>
            <span class="ml-auto tabular text-body text-ink-faint tinylens:ml-0 tinylens:basis-full"
              >入界+{{ cnNumber(EXPEDITION_ROUTE_LAYERS) }}重+界主</span
            >
          </p>
          <!--
            这一界「该有的境界」:敌人按本界锚点层级定标(见 gauntlet.celestialAnchor),
            未至此境者会被**境界压制**(守关者额外增伤)。名字从境界表取,不手写 ——
            哪天梯子挪了,这句自己跟上。
          -->
          <p
            class="mt-0.5 text-note"
            :class="
              player.major < anchorMajorOf(world.anchorTier) ? 'text-cinnabar' : 'text-ink-faint'
            "
          >
            此界宜 {{ REALMS[anchorMajorOf(world.anchorTier)]?.name ?? "" }} 及以上
            <template v-if="player.major < anchorMajorOf(world.anchorTier)">
              · 你尚在此境之下,受境界压制</template
            >
          </p>
          <p class="mt-1.5 t-body text-ink-faint">{{ world.desc }}</p>
          <!--
            这一界长什么样 —— 六界各有各的画。

            desc 早就把长相写足了(「天穹燃烧」「星斗倾颓」「亿万飞刃」),
            而这一屏是玩家**择界启程**的地方:要选去哪儿,却只能读字。
            取景读这一行那个世界的 id(`sceneTerrainOfCelestial`),不是玩家所在的界 ——
            玩家此刻在神界,赤炎天照样该画成火域。

            落法是定高的一条,排在说明之后:celestial-world-row 是账行,景不能压在字上。
          -->
          <div class="celestial-world__scene">
            <InkScene
              variant="strip"
              :terrain="sceneTerrainOfCelestial(world.id)"
              :world-id="player.world.id"
            />
          </div>
          <p class="mt-1 flex flex-wrap gap-x-3 text-note text-violet-ink">
            <span v-for="(r, i) in world.ruleText" :key="i">{{ r }}</span>
          </p>
          <p
            v-if="world.starTied"
            class="mt-1 tabular text-note"
            :class="starTieFavorOn(world) ? 'text-qing' : 'text-ink-faint'"
          >
            {{ starTieLine(world) }}
          </p>
          <button
            class="btn-seal mt-2.5 w-full !py-2 !text-title"
            :disabled="!endgame.daoPath || run !== null || daoEntryShort(world.entryCost) > 0"
            @click="openPrep(world.id)"
          >
            {{
              !endgame.daoPath
                ? "先择道途"
                : run
                  ? "远征在途"
                  : daoEntryShort(world.entryCost) > 0
                    ? `尚差 ${daoEntryShort(world.entryCost)} 道源`
                    : `启 程(道源 ${world.entryCost} · 破界底赏 ${world.rewardDaoSource})`
            }}
          </button>
          <!--
            「尚差 N 道源」之后呢 —— 差额说了，怎么补也要说。
            道源不会自己长:没有挂机产出，只能靠熔炉与远征主动去挣。
            补法由 `useDaoEntry` 的 `daoFill` 给（与按钮上的差同源），
            且它报的是**他手里那点存量**能熔多少，不是一句通用的话。
          -->
          <p
            v-if="daoEntryShort(world.entryCost) > 0"
            class="mt-1.5 tabular text-note text-ink-faint"
            data-dao-fill
          >
            {{ daoFill(world.entryCost)?.hint }}
          </p>
        </article>

        <!-- 虚界之门:程序化生成 + 裁判过审 -->
        <article class="celestial-world-row celestial-world-row--void">
          <p class="celestial-world__head flex flex-wrap items-center gap-2">
            <span
              class="grid h-8 w-8 shrink-0 place-items-center rounded-[2px] bg-violet-ink/85 font-kai text-section text-paper"
            >
              {{ endgame.voidWorld?.seal ?? "虚" }}
            </span>
            <span class="min-w-0 font-kai text-title tracking-[0.2em] text-ink">
              虚界之门
              <template v-if="endgame.voidWorld">· {{ endgame.voidWorld.name }}</template>
            </span>
            <span
              v-if="endgame.worldClears['void']"
              class="chip-ink shrink-0 border-jade/60 text-note text-jade"
            >
              已破 ×{{ endgame.worldClears["void"] }}
            </span>
          </p>
          <template v-if="endgame.voidWorld">
            <p class="mt-1.5 t-body text-ink-faint">
              {{ endgame.voidWorld.desc }}
            </p>
            <!-- 虚界之门:程序生成的那种,id 不在常量表里 —— 认不出即虚空(见 sceneTerrainOfCelestial) -->
            <div class="celestial-world__scene">
              <InkScene
                variant="strip"
                :terrain="sceneTerrainOfCelestial('void')"
                :world-id="player.world.id"
              />
            </div>
            <p class="mt-1 flex flex-wrap gap-x-3 text-note text-violet-ink">
              <span v-for="(r, i) in endgame.voidWorld.ruleText" :key="i">{{ r }}</span>
            </p>
            <p class="mt-1 text-note text-ink-faint">
              盘踞:{{ endgame.voidWorld.foes.map((f) => f.name).join("、") }} · 界主「{{
                endgame.voidWorld.guardian.name
              }}」
            </p>
            <!-- 与普通天界同款边界行:虚界同样按锚点层次定标、同样有境界压制,别把这条只埋在 prep 里 -->
            <p
              class="mt-0.5 text-note"
              :class="
                player.major < anchorMajorOf(endgame.voidWorld.anchorTier)
                  ? 'text-cinnabar'
                  : 'text-ink-faint'
              "
            >
              此界宜
              {{ REALMS[anchorMajorOf(endgame.voidWorld.anchorTier)]?.name ?? "" }} 及以上
              <template v-if="player.major < anchorMajorOf(endgame.voidWorld.anchorTier)">
                · 你尚在此境之下,受境界压制</template
              >
            </p>
            <div class="mt-2.5 flex gap-2">
              <button
                class="btn-seal flex-1 !py-2 !text-title"
                :disabled="
                  !endgame.daoPath || run !== null || daoEntryShort(endgame.voidWorld.entryCost) > 0
                "
                @click="openPrep('void')"
              >
                {{
                  !endgame.daoPath
                    ? "先择道途"
                    : run
                      ? "远征在途"
                      : daoEntryShort(endgame.voidWorld.entryCost) > 0
                        ? `尚差 ${daoEntryShort(endgame.voidWorld.entryCost)} 道源`
                        : `启 程(道源 ${endgame.voidWorld.entryCost} · 破界底赏 ${endgame.voidWorld.rewardDaoSource})`
                }}
              </button>
              <button
                class="btn-ghost !px-3 !text-body"
                :disabled="!endgame.daoPath || voidRerollLocked || voidRerollShort > 0"
                @click="rerollVoidWorld()"
              >
                <template v-if="!endgame.daoPath">先择道途</template>
                <template v-else-if="voidRerollLocked">远征在途</template>
                <template v-else-if="voidRerollShort > 0">尚差 {{ voidRerollShort }} 道源</template>
                <template v-else>再窥({{ VOID_REROLL_COST }})</template>
              </button>
            </div>
          </template>
          <template v-else>
            <p class="mt-1.5 t-body text-ink-faint">
              天道以变数织界:随机规则、随机敌阵、随机路线,经天机推演过审方能成形——每一座虚界都独一无二。
            </p>
            <button
              class="btn-ghost mt-2.5 w-full !py-2 !text-body"
              :disabled="!endgame.daoPath || voidRerollLocked || voidRerollShort > 0"
              @click="rerollVoidWorld()"
            >
              <template v-if="!endgame.daoPath">先择道途</template>
              <template v-else-if="voidRerollLocked">远征在途</template>
              <template v-else-if="voidRerollShort > 0">尚差 {{ voidRerollShort }} 道源</template>
              <template v-else>窥探虚界(道源 {{ VOID_REROLL_COST }})</template>
            </button>
          </template>
        </article>
      </div>
    </section>
  </div>

  <!-- 远征准备:择契 -->
  <BaseModal
    :open="prepWorld !== null"
    :title="prepWorld ? `远征 · ${prepWorld.name}` : ''"
    @close="prepWorldId = null"
  >
    <template v-if="prepWorld">
      <p class="t-body text-ink-faint">
        入界一战 → {{ cnNumber(EXPEDITION_ROUTE_LAYERS) }}重择路(沿途道源)→
        界主。层间可回凡界换构筑。启程前,可与天道立契——风险换道源。
      </p>
      <div class="mt-2 space-y-1.5">
        <button
          class="flex w-full items-center gap-2 rounded-[2px] px-2.5 py-1.5 text-left active:opacity-70"
          :class="
            prepPact === null
              ? 'bg-jade/10 border border-jade/40'
              : 'bg-paper-deep/60 border border-transparent'
          "
          @click="prepPact = null"
        >
          <span class="text-body text-ink-soft">不立契约</span>
          <span class="ml-auto text-note text-ink-faint">道源 ×{{ NO_PACT_MULT.toFixed(1) }}</span>
        </button>
        <button
          v-for="pact in PACTS"
          :key="pact.id"
          class="flex w-full items-center gap-2 rounded-[2px] px-2.5 py-1.5 text-left active:opacity-70"
          :class="
            prepPact === pact.id
              ? 'bg-cinnabar/10 border border-cinnabar/40'
              : 'bg-paper-deep/60 border border-transparent'
          "
          @click="prepPact = pact.id"
        >
          <span
            class="grid h-6 w-6 shrink-0 place-items-center rounded-[2px] bg-ink/80 font-kai text-body text-paper"
            >{{ pact.seal }}</span
          >
          <span class="min-w-0">
            <span class="block font-kai text-body text-ink">{{ pact.name }}</span>
            <span class="block text-note text-ink-faint">{{ pactRuleLine(pact) }}</span>
          </span>
        </button>
      </div>
      <!-- 逆命契:签前把这场封印的具体词条摊开(决策前摊数字,不许只给定性形容词) -->
      <p
        v-if="sealedCore"
        class="mt-1.5 rounded-[2px] bg-paper-deep/70 px-3 py-2 t-note text-cinnabar"
      >
        <span class="font-kai text-ink">封印「{{ sealedCore.displayName }}」:</span>
        {{ sealedCore.text }}
      </p>
      <!-- 奇门遁甲:择门入界(免费,换的是打法,不碰道源倍数) -->
      <p class="mt-3 t-body text-ink-faint">
        奇门 · 择门入界 —— 立契是与天道做交易,择门是选这一趟从哪一门进:免费,改的是打法。
      </p>
      <div class="mt-1.5 grid grid-cols-4 gap-1.5">
        <button
          class="rounded-[2px] px-1 py-1.5 text-center text-body active:opacity-70"
          :class="
            prepGate === null
              ? 'bg-jade/10 border border-jade/40 text-ink-soft'
              : 'bg-paper-deep/60 border border-transparent text-ink-faint'
          "
          @click="prepGate = null"
        >
          常道
        </button>
        <button
          v-for="g in GATES"
          :key="g.id"
          class="rounded-[2px] px-1 py-1.5 text-center text-body active:opacity-70"
          :class="
            prepGate === g.id
              ? 'bg-violet-ink/10 border border-violet-ink/40 text-ink'
              : 'bg-paper-deep/60 border border-transparent text-ink-faint'
          "
          :title="
            `${g.fullName}(${g.kind}) · ${g.gua}${g.direction}${g.palace}宫 —— ${g.desc}` +
            (gateRuleSummary(g.rules) ? `\n${gateRuleSummary(g.rules)}` : '')
          "
          @click="prepGate = g.id"
        >
          <span class="font-kai text-title">{{ g.name }}</span>
          <span
            class="ml-0.5 text-note"
            :class="
              g.kind === '凶' ? 'text-cinnabar' : g.kind === '吉' ? 'text-jade' : 'text-ink-faint'
            "
            >{{ g.kind }}</span
          >
        </button>
      </div>
      <p
        v-if="selectedGate"
        class="mt-1.5 rounded-[2px] bg-paper-deep/70 px-3 py-2 t-note text-ink-soft"
      >
        <span class="font-kai text-ink">{{ selectedGate.fullName }}</span>
        <span class="text-ink-faint">
          · {{ selectedGate.gua }}{{ selectedGate.direction }}{{ selectedGate.palace }}宫 ·
          {{ selectedGate.kind }}</span
        >
        <br />
        {{ selectedGate.desc }}
        <br />
        <span v-if="gateRuleSummary(selectedGate.rules)" class="tabular text-ink-soft">
          {{ gateRuleSummary(selectedGate.rules) }}
        </span>
        <br />
        <span class="text-ink-faint">{{ selectedGate.gist }}</span>
      </p>
      <!-- 天道赌约:整程预估(信息归玩家,答案也归玩家) -->
      <div v-if="prepForecast" class="mt-2.5 rounded-[2px] bg-paper-deep/70 px-3 py-2">
        <p class="flex items-center justify-between text-body">
          <span class="font-kai text-ink-soft">天道推演</span>
          <span class="tabular text-ink-soft">此行 {{ prepForecast.difficulty }}</span>
        </p>
        <p class="mt-0.5 flex items-center justify-between text-note text-ink-faint">
          <span>
            当前构筑相性
            <span class="text-gold-ink">{{ prepForecast.stars }}</span>
          </span>
          <span>预计可行流派 {{ prepForecast.viableStyles }}/{{ BUILD_PROFILES.length }}</span>
        </p>
        <!--
          敌人一侧的判定(道之理解 / 境界压制):这是"为什么这一界对我更难"的答案。
          判定的文案与数值同源(core/gauntlet.celestialJudgementLines),界面不再另编一套说法。
        -->
        <p
          v-for="(line, i) in prepForecast.judgementLines"
          :key="i"
          class="mt-0.5 t-note text-cinnabar"
        >
          {{ line }}
        </p>
      </div>
      <p v-if="prepPreview" class="mt-2 t-note text-violet-ink">
        天机透视 · 入界之敌:{{ prepPreview.skillLines.join(" / ") }} —— {{ prepPreview.winText }}
      </p>
      <p v-if="prepPreview?.riskLines.length" class="mt-1 t-note text-cinnabar">
        危局:{{ prepPreview.riskLines.join(";") }}
      </p>
    </template>
    <template #footer>
      <p
        v-if="prepWorld && expeditionEntryShort <= 0"
        class="mb-1 text-center text-note text-ink-faint"
      >
        入界即花 {{ prepWorld.entryCost }} 道源;途中道源攒至出界才发放,
        <template v-if="selectedPact"
          >拟定契约 {{ cnNumber(EXPEDITION_ROUTE_LAYERS) }} 重择路中道而返或败北,</template
        >
        入界道源与沿途道源尽付东流 —— 战果与纪录不保
      </p>
      <button
        class="btn-seal w-full"
        :disabled="!endgame.daoPath || expeditionEntryShort > 0"
        @click="depart"
      >
        <template v-if="!endgame.daoPath">先择道途</template>
        <template v-else-if="expeditionEntryShort > 0"
          >尚差 {{ expeditionEntryShort }} 道源</template
        >
        <template v-else
          >启 程(入界 {{ prepWorld?.entryCost }} 道源){{
            selectedPact ? ` · 携「${selectedPact.name}」` : ""
          }}</template
        >
      </button>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useEndgameStore } from "@/stores/endgame";
import { usePlayerStore } from "@/stores/player";
import { useGameStore } from "@/stores/game";
import { STAR_FAVOR_REWARD_MULT, starFavorAligned } from "@/core/astronomy";
import { tierMajor } from "@/core/formulas";
import { gateRuleSummary } from "@/core/gateRuleText";
import { modsText } from "@/data/statNames";
import {
  CELESTIAL_WORLDS,
  EXPEDITION_GUARDIAN_LAYER,
  EXPEDITION_ROUTE_LAYERS,
  EXPEDITION_RUN_FIGHTS,
} from "@/data/endgame";
import { REALMS } from "@/data/realms";
import { NO_PACT_MULT, PACTS, pactDef, pactRuleLine } from "@/data/pacts";
import { GATES, gateDef } from "@/data/qimen";
import {
  abandonExpedition,
  challengeGuardian,
  chooseRouteNode,
  forecastExpedition,
  previewFight,
  rerollVoidWorld,
  resolveWorld,
  sealCoreMods,
  startWorldExpedition,
  VOID_REROLL_COST,
  type StepOutcome,
} from "@/core/expedition";
import { detectBuild } from "@/core/buildDetect";
import { BUILD_PROFILES } from "@/core/buildSim";
import { cnNumber, formatPercent } from "@/utils/format";
import { speedTierReadout } from "@/ui/slaughterSpeed";
import { useDaoEntry } from "@/composables/useDaoEntry";
import FolioChapterHead from "@/components/common/FolioChapterHead.vue";
import InkScene from "@/components/common/InkScene.vue";
import { sceneTerrainOfCelestial } from "@/ui/sceneTerrain";
import BaseModal from "@/components/common/BaseModal.vue";

/**
 * 远征面板:特殊规则世界两节 + 远征准备弹窗,整域自洽(自读 pinia)。
 * 开战结果经 emit("outcome") 交主文件统一开战报(handleOutcome/openReport 单点)。
 */
const emit = defineEmits<{ outcome: [StepOutcome | null, string] }>();
const endgame = useEndgameStore();
const player = usePlayerStore();
const game = useGameStore();
const { daoEntryShort, daoFill } = useDaoEntry();

/**
 * 星象相合世界(starTied,如星陨天):今日值日星象所利之界 == 本世之界 → 破界道源取加成。
 * 与 settle() 同源计算 —— 入口展示的「相合/寻常」就是实结那一档。
 */
function starTieFavorOn(world: (typeof CELESTIAL_WORLDS)[number]): boolean {
  if (!world.starTied) return false;
  return starFavorAligned(game.totalPlaySec, player.world.id);
}
function starTieLine(world: (typeof CELESTIAL_WORLDS)[number]): string {
  if (!world.starTied) return "";
  return starTieFavorOn(world)
    ? `今日星象相合:破界道源 ×${STAR_FAVOR_REWARD_MULT}`
    : "星象平常 —— 待值日星宿偏你本界之日,此界道源方才加厚";
}

/** 某界的锚点层级落在哪一个境界 —— 界面上「此界宜 X 及以上」用它,不在模板里手写境界名 */
function anchorMajorOf(anchorTier: number): number {
  return tierMajor(anchorTier);
}

// ---- 远征准备 ----
const prepWorldId = ref<string | null>(null);
const prepPact = ref<string | null>(null);
/** 奇门遁甲:所择之门(常道 = null) */
const prepGate = ref<string | null>(null);
const selectedGate = computed(() => (prepGate.value ? gateDef(prepGate.value) : undefined));
const prepWorld = computed(() => (prepWorldId.value ? resolveWorld(prepWorldId.value) : null));
const selectedPact = computed(() => (prepPact.value ? pactDef(prepPact.value) : undefined));
/** 逆命契:把这场封印的具体词条摊开(决策前摊数字契约) */
const sealedCore = computed(() => {
  if (selectedPact.value?.special !== "sealCore") return null;
  const build = detectBuild(player.celestialStats.mods);
  const sealed = sealCoreMods();
  if (!build || !sealed) return null;
  return { displayName: build.displayName, text: modsText(sealed) };
});
const prepPreview = computed(() =>
  prepWorld.value
    ? previewFight(prepWorld.value.foes[0]!, undefined, undefined, {
        worldId: prepWorldId.value!,
        pactId: prepPact.value,
        gateId: prepGate.value,
      })
    : null,
);
/** 天道赌约:整程预估(随契约选择实时重算) */
const prepForecast = computed(() =>
  prepWorldId.value ? forecastExpedition(prepWorldId.value, prepPact.value, prepGate.value) : null,
);

function openPrep(id: string): void {
  prepWorldId.value = id;
  prepPact.value = null;
  prepGate.value = null;
  abandonArmed.value = false;
}

// ---- 进行中远征 ----
const run = computed(() => endgame.worldRun);
/** 虚界远征在途：再窥会被 core 拒绝，按钮先置灰（B4） */
const voidRerollLocked = computed(() => endgame.worldRun?.worldId === "void");
/**
 * 速战之赏读数 —— 纯函数在 `ui/slaughterSpeed`,这里只接线。
 *
 * 场数读 `EXPEDITION_RUN_FIGHTS`(与结算同一个数),档位阈值读
 * `core/daoDepth` 的 `SLAUGHTER_SPEED_TIERS` —— 界面不重写 12/18/24。
 */
const speedTier = computed(() =>
  speedTierReadout(run.value, EXPEDITION_RUN_FIGHTS, endgame.daoPath),
);
const runWorld = computed(() => (run.value ? (resolveWorld(run.value.worldId) ?? null) : null));
const runPact = computed(() => (run.value?.pactId ? pactDef(run.value.pactId) : undefined));
const currentNodes = computed(() => {
  if (!run.value || !runWorld.value || run.value.layer >= EXPEDITION_ROUTE_LAYERS) return null;
  return runWorld.value.routes[run.value.layer] ?? null;
});
const nodePreviews = computed(() =>
  currentNodes.value ? currentNodes.value.map((n) => previewFight(n.foe, n)) : [],
);
const guardianPreview = computed(() =>
  run.value?.layer === EXPEDITION_GUARDIAN_LAYER && runWorld.value
    ? previewFight(runWorld.value.guardian)
    : null,
);

/** 远征行程点列:重层择路 + 界主(层号与 EXPEDITION_* 同源,不另外数) */
const RUN_STAGES = [
  ...Array.from({ length: EXPEDITION_ROUTE_LAYERS }, (_, i) => `${cnNumber(i + 1)}重`),
  "界主",
];

/** 远征入界差多少(付不起置灰):与 startWorldExpedition 拒绝臂同口径 */
const expeditionEntryShort = computed(() => daoEntryShort(prepWorld.value?.entryCost ?? 0));
/** 虚界再窥差多少(付不起置灰):VOID_REROLL_COST 同源 */
const voidRerollShort = computed(() => daoEntryShort(VOID_REROLL_COST));
function depart(): void {
  if (!prepWorld.value) return;
  const title = prepWorld.value.name;
  const outcome = startWorldExpedition(
    prepWorld.value.id,
    prepPact.value,
    prepGate.value,
    starTieFavorOn(prepWorld.value),
  );
  if (outcome) prepWorldId.value = null;
  emit("outcome", outcome, title);
}

/**
 * 战报标题要在动手**之前**取。
 *
 * 从前写成 `handleOutcome(chooseRouteNode(i), runWorld.value?.name ?? '远征')` ——
 * 实参从左往右求值:先打完这一场,而「连败被逐」「功成出界」都会把 worldRun 清成 null,
 * 于是轮到读 runWorld 时它已经是空的,标题就退成了光秃秃的「远征」。
 * 实测(后期档真点一次择路):弹窗标题「远征」,而不是「赤炎天」。
 */
function titleOfRun(): string {
  return runWorld.value?.name ?? "远征";
}

function pickNode(i: 0 | 1): void {
  const title = titleOfRun();
  emit("outcome", chooseRouteNode(i), title);
}

function fightBoss(): void {
  const title = titleOfRun();
  emit("outcome", challengeGuardian(), title);
}

function abandonRun(): void {
  abandonExpedition();
}

/** 中道而返两段式:误触一次不会把整趟远征赔进去(与重写/熔尽/立约同一待遇) */
const abandonArmed = ref(false);
</script>
