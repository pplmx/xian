/**
 * 分类测试报告 —— 按系统输出 PASS/FAIL,而非只看总数
 * 用法: bun run test:report
 */
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");

/**
 * 分类映射。匹配是路径子串,按数组顺序取第一个命中的分类,故有两条约束:
 * ① 串要够长以免误伤(用 'game.spec' 而非 'game',否则 endgameService 会被截胡);
 * ② 同一文件只应命中一类。新增 spec 后务必在此登记 —— 未登记的用例不进任何
 *    分类,报告就少算了它,等于这份报告在撒谎。
 */
const CATEGORIES = [
  {
    name: "Engine      公共库内核",
    match: [
      "packages/engine",
      "engineAdoption",
      "engineParity",
      "engineResourceParity",
      "engineHoldingParity",
      "engineReforgeParity",
      "engineTriageParity",
      "engineCombatAblation",
      "engineCombatFingerprint",
      "engineCombatBounds",
      "engineCycleParity",
      "engineChoiceParity",
      "engineCodexParity",
      "engineMemoryParity",
      "engineEconomyParity",
      "engineIntakeParity",
      "engineSettlementParity",
      "engineDropsParity",
      "engineBuffsParity",
      "engineBuffAblation",
      "engineFacilitiesParity",
      "engineVeinParity",
      "engineDailyParity",
      "engineLifeParity",
      "engineChainParity",
      "enginePityParity",
      "engineUnlockParity",
      "engineCraftParity",
      "engineProgressionAudit",
    ],
  },
  {
    name: "Unit        数值纯函数",
    match: [
      "gnum.spec",
      "format.spec",
      "timeUnits",
      "listRender",
      "inventoryPriority",
      "savePlaintext",
      "formulas",
      "linggenGen",
      "equipGen",
      "crypto.spec",
      "quests.spec",
      "codex.spec",
      "craftability",
      "blueprintMastery",
      "reforge.spec",
      "reforgeAuto",
      "affixTransfer",
      "useAffixTransfer",
      "theme.spec",
      "audio.spec",
      "savePersistence",
      "enginePause",
      "setMath.spec",
      "routeMap",
      "dongfu.spec",
      "ui.spec",
    ],
  },
  {
    name: "Combat      战斗规则",
    match: [
      "combat.spec",
      "resilience.spec",
      "battleFactor",
      "realmPressure",
      "highTierSmoke",
      "ironwall",
      "bossAudit",
      "bossPhaseAudit",
      "exploration.spec",
      "exploreModes",
      "explorationDnd",
      "regionRevival",
    ],
  },
  {
    name: "Balance     流派与生态",
    match: [
      "buildSim",
      "buildSearch",
      "buildDetect",
      "engineUnlocks",
      "engineChain",
      "moduleCoverage",
      "eventTagSupply",
      "celestialReward",
      "secretRealmValue",
      "rewardTierMonotonic",
      "pillProse",
      "equipProse",
      "narrativeTables",
      "eventProse",
      "designDocCounts",
      "docCrossCheck",
      "docCoverageMap",
      "pillPoolSize",
      "gongfaPoolReach",
      "affixTransferUnique",
      "engineCraft",
      "engineBuffs",
      "engineFacilities",
      "docNumeralForms",
      "testNameCounts",
      "scriptCounts",
      "ruleset.spec",
      "names.spec",
      "loreThresholds",
      "terminology",
      "releaseTodo",
      "eventSupplyCurve",
      "misjudgmentLedger",
      "readmeStack",
      "designToc",
      "lawCount",
      "markdownSection",
      "buildAdvisor",
      "playerMatchup",
      "powerRating",
      "statBreakdown",
      "equipSet",
      "astral.spec",
      "artifactLadder",
      "artifacts.spec",
      "talentLadder",
      "petQuality",
      "petVows.spec",
      "gongfaBranch",
      "daoNote.spec",
      "softCapAudit",
      "softCapVisibility",
      "speedGranularity",
      "linggenAffinity",
      "linggenRole",
    ],
  },
  {
    name: "Progression 成长曲线",
    match: [
      "realms.spec",
      "realmBanking",
      "realmNaming",
      "realmLadder",
      "realmCodex",
      "classics",
      "progressionDoc",
      "progressionSim",
      "realPacing",
      "gongfaService",
      "gongfaStartupSelfHeal",
      "achievementStartupSelfHeal",
      "showcaseFixtureConsistency",
      "breakthrough",
      "inflationAudit",
      "samsaraAudit",
      "daoFruitCurve",
      "saveCalibration",
      "rebirthRoi",
      "deepCultivationRoi",
      "contentGateAudit",
      "shallowRebirthGains",
      "narrowingImpact",
      "compoundingAudit",
      "daoFruitRoles",
      "fruitOutlets",
      "lifeTrialService",
      "trialMotivation",
      "motivationType",
      "mortalWorldGen",
      "mortalIdentity",
      "mortalGate",
      "mortalWorldPool",
      "mortalRouteAccess",
      "overviewNecessity",
      "contentTakeover",
      "bossUnique",
      "worldNaming",
      "worldSemantics",
      "worldRite",
      "player.rebirth",
      "heritageForge",
      "heritageEffects",
    ],
  },
  {
    name: "Economy     资源经济",
    match: [
      "economySim",
      "expIncome",
      "lootSim.spec",
      "loot.spec",
      "salvage.spec",
      "smartKeep",
      "petLuck.spec",
      "pillValue",
      "pillValueMonotonic",
      "pillService",
      "pillBatch",
      "pillRecipeLedger",
      "useBrewing",
      "consumableBuffCap",
      "buffStackCount",
      "veinEconomyAudit",
      "veinVisibility",
      "resourceGuidance",
      "offlineCap",
      "offlineLedger",
      "offlineModeReward",
      "offlineParity",
      "offlineScope",
      "offlineWinnableLoot",
      "veinService",
      "qiRepair",
      "herbMarket",
      "herbGrades",
      "buildingService.spec",
      "market.spec",
      "marketStock.spec",
      "marketOverview.spec",
      "marketDesk",
      "marketShelf",
      "marketHerbSellGate",
      "bounty.spec",
    ],
  },
  {
    /*
     * 这一格是**跨系统的集成回归**,不是「其他」。
     *
     * 它与上面八格的分别:那八格按**游戏系统**分(战斗 / 经济 / 成长 / 终局…),
     * 一个 spec 天然只属于一格;而这里的 spec 守的是**跨系统的契约**——
     * 视图与 store 的接线、存档往返、静态审计、界面格局与文案一致性、运行时与平台。
     * 它们不属于任何单一系统,按系统硬分会把一个 spec 的用例拆到两格去。
     *
     * 它大(277 项,占全量约一半)是因为这类契约本来就多,而不是没人整理:
     * 按后缀/关键词硬切试过三种分法,每次都有 130+ 项落进「其他」—— 那就是说明
     * 按系统维度分不动它们。故保留一格,但把名字改成它实际装的东西。
     *
     * 失衡有上限:`src/core/testReportBalance.spec.ts` 会核「单格不超过全量的一半」,
     * 以及「名字与内容对得上」。再往里塞东西会红。
     */
    name: "Contract    跨系统契约",
    match: [
      "loadoutService",
      "loadouts",
      // 前期节奏遥测:互动密度算法与「防扰民红线」(连弹簇 / 分位数 / 队列上限)
      "pacingTelemetry",
      "battleAnalysis",
      "foeOrigin",
      "loreService",
      "soulService",
      "smithingLore",
      "inventoryNote",
      "titleReunlock",
      "contentDensity",
      "mentorService",
      "apprenticeDesk",
      "apprentice",
      "daoluService",
      "bondEvents",
      "bondTiming",
      "bondIntent",
      "bondCausality",
      "worldMemory",
      "layoutMeasure",
      "adventureText",
      "adventureDesk",
      "explorationPlan",
      "explorationExpiry",
      "deathExit",
      "bagOverflow",
      "tripLedger",
      "suppress",
      "game.spec",
      "earlyGameService",
      "earlyGameBuffs",
      "useDaoEntry",
      "utils/saveShape",
      "settings.spec",
      "settingsSanitize",
      "exploreModeRowFoe",
      "settingsDesk",
      "savePlatform",
      "saveRoundTrip",
      "saveBackup",
      "importCorruption",
      "saveMigration",
      "saveMigratorContract",
      "clearSave",
      "storage.spec",
      "achievementHint",
      "achievementProgress",
      "collectionProgress",
      "collectionDesk",
      "titleProgress",
      "titlesDesk",
      "titleLadder",
      "artifactEffects",
      "chainProgression",
      "soulOverview",
      "buildDiscovery",
      "buildDesk",
      "worldDesk",
      "uiLayering",
      "opportunityDesk",
      "folioMasthead",
      "folioIndexRail",
      "folioChapterHead",
      "folioOpening",
      "folioChrome",
      "folioSpread",
      "ledgerPulse",
      "openingDesk",
      "homeDesk",
      "cultivationStage",
      "cultivationDesk",
      "legacyDesk",
      "inventoryDesk",
      "inventoryEmptyReadout",
      "equipmentDossier",
      "inscription",
      "inscriptionText",
      "characterDesk",
      "characterFloor",
      "characterDossier",
      "elementNeutral",
      "dongfuDesk",
      "desktopSpine",
      "useMediaQuery",
      "useListFocus",
      "unitRatio",
      "keepNumberUnit",
      "navigation",
      "atlas.spec",
      "itemText",
      "eventText",
      "colorVar.spec",
      "inkIcons.spec",
      "ornament.spec",
      "copyPunctuation.spec",
      "favicon.spec",
      "useNativeInsets",
      "useGameClock",
      "useGameNow",
      "engineTick",
      "perfBudget",
      "overlayTiming",
      "importCycles",
      "useTabKeys",
      "startupOrder",
      "guard.spec",
      "swRegistration",
      "routeTransition",
      "tribulationWeatherParity",
      "testDeterminism",
      "scanGuardMeta",
      "testReportBalance",
      "tsconfigGuard",
      "modalStack",
      "useReturnSettle",
      "readOnlySettle",
      "mortalBias",
      "mortalWorldResilience",
      "offlineFuzz",
      "reincarnationConfirm",
      "bountyEconomics",
      "bossArchetypes",
      "worldReroll",
      "usageDocCounts",
      "swPrecache",
      "smokeReading",
      "absenceLedger",
      "tautologyGuard",
      "reportTestDecl",
      "fatePreview",
      "goBack.spec",
      "inventorySeen",
      "inventoryArtifacts",
      "storeResilience",
      "cultivation.spec",
      "diag.spec",
      "platform.spec",
      "dataIntegrity",
      "docConstants",
      "unlockChainSelfHeal",
      "questProgress",
      "firstStep",
      "veinText",
      "statNames.spec",
      "qualityVerdicts",
      "toastSeal",
      "peakRealm",
      "codexMoment",
      "resonanceGap",
      "unwalkedBranch",
      "reforgeBudget",
      "folioOrdinal",
      "folioPosition",
      "toastTarget",
      "temperGrade",
      "shortfallText",
      "artifactBeat",
      "recipeGate",
      "qualityTier",
      "assertionLiveness",
      "flashTier",
      "rareSfx.spec",
      "nextStepSamePageFallback",
      "nextStep",
      "titleMoment",
      "lifespanWarning",
      "reincarnationWarning",
      "reincarnationOpen",
      "rngBoundary",
      "petMoment",
      "multText",
      "daoFruitMargin",
      "playerName",
      "nameLimit",
      "breakthroughNext",
      "breakRefund",
      "eventRecall",
      "nemesisChip",
      "firstSight",
      "combatChips",
      "dailySettle",
      "majorBreak",
      "weatherSky",
      "skyRoot.spec",
      "lifeName",
      "lifeChronicle",
      "artifactMoment",
      "petQualitySeal",
      "toastLife",
      "equipHistory",
      "qualityPeak",
      "inventorySeatSeal",
      "achievementSeal",
      "combatLogTone",
      "companionTime",
      "petCompanionState",
      "lifeTrialArchive",
      "lifeLinggen",
      "lifeLinggenSpread",
      "linggenCompare",
      "elementGains",
      "fortuneHint",
      "fortuneWorldGate",
      "fortuneEcho",
      "fortuneChain",
      "tribulationReliefText",
      "lifeFootprint",
      "lifeDate",
      "battleWinFindings",
      "offlineYieldNote",
      "inventoryUpgradeEmpty",
      "codexSearch",
      "enemyLoreLedger",
      "blueprintProgress",
      "chainLedger",
      "offlineChainNote",
      "onboardingFlowGate",
      "emptyStateTypeScale",
      "expProgressNote",
      "mentorBehaviorAxes",
      "docShotsFresh",
      "insightRulesNote",
      "skillInsightDesk",
      "loreInsightByKind",
      "stageBenefits",
      "heavenInsightPreview",
      "tribulationWaitPayoff",
      "weatherRoutes",
      "daoSourceFill",
      "resourceSources",
      "artifactWudaoSink",
      "retreatEnlightenment",
      "retreatEnlightenNote",
      "lifespanOnCharacter",
      "statHints",
      "tribPanelWeatherMajor",
      "tribTargetMajorSingleSource",
      "secsPerUnit",
      "faceWall",
      "faceWallReward",
      "eventChoiceDistinct",
      "retreatDecayDisclosure",
      "mechanismFrequency",
      "timeAllocation",
      "progressUnitAlign",
      "inventoryStockLabel",
      "startRealmTerm",
      "lootDustLedger",
      "sessionHaul",
      "dustFormat",
      "soulTallyFields",
      "artifactQualityLadder",
      "balanceCoverage",
      "poolProximity",
      "idUniqueness",
      "comboArtValue",
      "mortalRouteShapes",
      "daoStackBound",
      "marketArbitrage",
      "terminologyConsistency",
      "shortfallDisclosure",
      "singleSourceNumbers",
      "mechanismVisibility",
      "regionDanger",
      "artifactGrowth",
      "stackCap",
      "dodgeCap",
      "suppressCurve",
      "statDefenseLayers",
      "modalDepth",
      "folioNotePrimitive",
      "rebirthCompanion",
      "petWorldBand",
      "codexScale",
      "flavorTextNoNumbers",
      "haptics.spec",
      "petTraitBreadth",
      "petFateOrder",
      "petFateMark",
      "routeBreadth",
      "gongfaQualityLadder",
      "soulGradeSeal",
      "soulTypeLore",
      "mastheadCompact",
      "artifactActiveUnique",
      "gongfaBranchUnique",
      "offlineQualitySeal",
      "brewRecipeQuality",
      "brewLedgerCollapse",
      "quickPillQuality",
      "qualityNotColorOnly",
      "breakthroughSeal",
      "offlineExpProgress",
      "daoFruitDelta",
      "eventNoClash",
      "homeRealmOnce",
      "apprenticeAwayOnce",
      "reincarnationBacktrack",
      "reincarnationScene",
      "rebirthScene",
      "expeditionScene",
      "bondScene",
      "mentorScene",
      "identityScene",
      "opportunityScene",
      "pillScene",
      "equipScene",
      "gongfaScene",
      "slotScene",
      "brewingScene",
      "marksScene",
      "gongfaMainScene",
      "trialScene",
      "secretRealmScene",
      "collectionScene",
      "sceneFit",
      "scrollSurfacePaint",
      "atlasScene",
      "sceneDistinct",
      "regionIconScene",
      "regionIdentityScene",
      "regionSpread",
      "realmVolumeScene",
      "realmCodexWorldColor",
      "soulScene",
      "soulDetailScene",
      "daoConfirmScene",
      "collectionDetailScene",
      "modalBackdropFit",
      "sceneDispatcherSpread",
      "sceneMarks",
      "sceneAccentSize",
      "sceneInkFloor",
      "modalWorldInherit",
      "sceneAuditStable",
      "sceneClearance",
      "dismantleScene",
      "affixTransferScene",
      "mastheadScene",
      "buildingScene",
      "furnaceScene",
      "herbShopScene",
      "buffScene",
      "resetShowsLoss",
      "openingStepCount",
      "openingGift",
      "realmOverviewSum",
      "apprenticeWaterline",
      "exploreSessionResume",
      "pauseShiftsAllClocks",
      "marketPillNote",
      "breakthroughLore",
      "breakthroughFailInjury",
      "offlineEventTier",
      "offlineScene",
      "recordBrokenNotice",
      "titleModsNotice",
      "gongfaTypeNotice",
      "branchModsNotice",
      "mortalFateNotInCombat",
      "expBankedCarries",
      "samsaraInsightOnly",
      "powerRatingNoRank",
      "qualityDropCurve",
      "themeLegacyHint",
      // 速战之赏的档位读数:机制一直在跑而玩家零读数,这一层把「差几回合跳档」摊开
      "slaughterSpeed",
      // 「每隔 N 回合」那条规则的两侧读数:只说代价不说收益,等于把净赚说成净亏
      "perRoundsText",
    ],
  },
  {
    name: "Audit       静态审计",
    match: [
      // 形式化验证与历史 Bug 属性测试:它们检查的是「判据本身」,归审计册
      "core/formal/",
      "core/property/",
      "core/fuzz/",
      "contentReachability",
      "phase31LinkAudit",
      "layeringAudit",
      "adventureWiring",
      "scriptDepsAudit",
      "codexSource",
      "dataHeaderAudit",
      "deadExportAudit",
      "vocabularyCoverage",
      "singleSourceAudit",
      "buildingCardSource",
      "effectWiring",
      "mainWiring",
      "exportReach",
      "engineGateCoverage",
      "singleWriter",
      "rewardReachability",
      "dataTextAudit",
      "gateWiring",
      "deadFallback",
      "nextStepSources",
      "gongfaSourceMult",
      "gongfaRealmCoverage",
      "gongfaEffectAudit",
      "saveSanitizeCoverage",
      "daoPathCoverage",
      // 剑意纯度的「已达 / 欠何」两侧读数:此前视图只 filter(c => c.ok),
      // 未达那半永远到不了界面 —— 源码层判据守它不许退回去
      "swordPurityAxes",
      // 素行之向:契合里那份「来自你是谁」与结算同源,四档判定与拼接点也在这里守
      "bondLeanAxes",
      // 同行帖那片空白:一个 v-else 装四种处境,「历尽」那一档曾给出做不到的指引
      "bondQuiet",
      // 寻机缘的丹:等级只许抬不许降(原实现取模绕回,20 级里 8 级是退步)
      "apprenticeSeekPill",
      // 出行窗的「收益 ×N」:敌势摊了区域事件、收益没摊 —— 两半必须同一把尺子
      "adventureRewardLine",
      // 突破成功率撞 98% 天花板时,那截被吃掉的数要说出来
      "breakthroughRateCap",
      // 突破曲线:裸身越难、加成越值钱 —— 后期 8 个大关裸身贴地板是有意的
      "breakthroughCurve",
      // 器魂六阶的倍率阶梯:法宝有整套横向审计,器魂此前一条都没有
      "soulGradeLadder",
      // 装备档位查不到就抛:静默兜底会让三档出同一组数,读起来像产品结论
      "gearProfileLookup",
      // 天时池:配错时不许静默退回「清和」(mods 为空、零效果、无报错)
      "weatherPoolCoverage",
      // 秘境的「禁疗」只否战内,不否层间 —— 同一张卡上两句话不许打架
      "secretRealmHealScope",
      // 天界世界的 ruleText 要把 rules 说全(道途早有这一族,天界这侧没有)
      "celestialRuleText",
      // 功法基座允许越过装备上限,但只许「高境界仙神品主修」那一个理由
      "gongfaBaseOvershoot",
      // 族类与形一一对应,且文档里「N 族对 N 枚形」那个数对得上
      "beastFamilyBipartite",
      // 从 .vue 出发的 import 闭包:写了的代码,玩家够得着吗(第 388 轮那个缺陷的自动化)
      "uiReachability",
      // 她开口之前的那些征兆:由酝酿度派生,不是另记的计数器
      "bondFootprints",
      // 共同事件的「还差几个情境」:一直在攒却从没露过面
      "bondEventGap",
      // 寿元里「其中多少来自延寿丹与际遇」:总数不说明它从哪来
      "lifespanBreakdown",
      // 顿悟的频次闸:玩家看不到「还要等多久」
      "enlightenCooldown",
      // 名字里断言了单位,实现就必须是那个单位
      "unitNameMatches",
      // 破境还差多少灵气、要回多久:一处算,两处读
      "qiEta",
      // 秘境覆盖到后半程:玄仙到道祖不该是空白
      "secretRealmCoverage",
      // 破界入天界:游戏里最大的一次解锁要有一声
      "unlockAnnounce",
      // 天界册的道源代价,要随层级抬高
      "secretRealmCostScaling",
      // 灵脉的两种加成通道:意图留空 vs 漏填
      "veinChannelCoverage",
      // 终局五天的规则文案,要对得上它们的实现
      "celestialRuleTruth",
      // 今日天道:为什么是这一界
      "dailyCandidateTrace",
      "dailyRewardTier",
      "dailyBoardSwitch",
      "lifecycleAuditResidual",
      "clearSaveRollbackResidual",
      "audit10Residual",
      "audit11Residual",
      "audit12Residual",
      "audit13Residual",
      "audit14Residual",
      "audit15Residual",
      "audit16Residual",
      "audit17Residual",
      "audit18Residual",
      "audit19Residual",
      "audit20Residual",
      "audit21Residual",
      "audit22Residual",
      "audit23Residual",
      "dailyChallengeRollover",
      // 终局五天:对某流派无挑战的现状快照
      "celestialTrivialSnapshot",
      // 首页那一格标签,按目标类型走
      "goalTagByType",
      // 终局玩家从首页出发,三件事都要在
      "endgameHomeReach",
      // 灵兽谱上要看得出「这一只是什么」
      "petFamilyShown",
      // 同一只灵兽,两处资料不许一处有一处没有
      "petFamilyEverywhere",
      // 界面那句「起手两道最重 / 逐道加重」算不算数
      "waveShapeTruth",
      // 凡界那条「探索型」的链,不许悄悄退化成静态内容
      "mortalDiscoveryGate",
      // 注释说「还没做」,而实现已经做了
      "commentClaimsGap",
      // 那份 24k 行的流水账,开头得有一条「怎么查」
      "devDocGuide",
      // README 说「N 个 store」,与实际对得上吗
      "storeCountTruth",
      // 品质的基础抽取权重,两个池子必须同源
      "qualityBaseSingleSource",
      // 注释里引用代码,该引用常量名
      "commentCitesConstants",
      // spec 说「缺的是 X」,而 X 已经做了
      "specGapClaims",
      // 本世路线上,六处地界不该出现两次同一片天
      "mortalRouteIconVariety",
      // 本世首领,该是那块地方本来写着的那个
      "mortalBossSemantics",
      // 本世事件标签,不该与那块地方完全不相干
      "mortalTagSemantics",
      // 世界视图里的首领名,不许是内部 id
      "worldViewBossName",
      // 事件密度不能只是一排点
      "worldDensitySpoken",
      // 逆旅契的新一批该动玩法面
      "trialRouteBind",
      // 破题要在按下之前说
      "vowWarnBeforeAct",
      // 破题警告：法宝那一半
      "vowWarnBeforeArtifact",
      // 逆旅契的第三条玩法面：可用物品
      "trialItemBind",
      // 逆旅契的第四条玩法面：解锁顺序
      "trialUnlockBind",
      // 逆旅契的第五条玩法面：本世目标
      "trialGoalBind",
      // 玩家手册里要能查到有哪些逆旅契
      "trialDocListing",
      // 玩家手册里要能查到本世命题
      "themeDocListing",
      // 手册的边界：该列什么，不该列什么
      "docListingScope",
      // 宿敌要在出发之前看得见
      "nemesisVisibleBeforeFight",
      // 冰系事件补三则
      "iceEventContent",
      // 剑系与火系各补三则
      "swordFireEventContent",
      // 暗系补四则
      "darkEventContent",
      // 界外 god / immortal 各补三则
      "beyondEventContent",
      // 天象系补四则
      "skyEventContent",
      // 丹药：每一境都得有得选
      "pillRealmGap",
      // 丹方：技艺等级要真的够得着
      "recipeReachableByLevel",
      // 寿元：补四则
      "lifespanEventContent",
      // 法宝：补三则
      "artifactEventContent",
      // 事件标题唯一：它是玩家记住一次际遇的唯一线索
      "eventTitleUnique",
      // 事件文案不跨事件复用
      "eventTextReuse",
      // 退出选项：一个动作只用一个词
      "leaveLabelUniform",
      // 灵兽名唯一：玩家记住哪一只是哪一只的唯一线索
      "petNameUnique",
      // 事件可达性：写进去不等于玩得到
      "eventReachability",
      // 装备共鸣：每一套都得凑得齐
      "equipSetReachability",
      // 丹药的境界链：回气不该断档
      "pillLadderContinuity",
      // 丹方定价：同境同定位的价差不该拉太开
      "recipeCostLadder",
      // 增益丹：收益类属性的境界覆盖
      "buffModCoverage",
      // 逆旅契：覆盖表必须说产品现在的话
      "trialAxisTruth",
      // 逆旅契：动「遭遇」的那一份
      "trialEncounterBind",
      // 逆旅契：surface 说的是「动的是哪一层」
      "trialSurfaceTruth",
      // 道果出口：「不同的一世」到底在不在货架上
      "daoFruitMotivation",
      // 用例名：它说几项，就得真是几项
      "testNameTruth",
      // 扫源码：先分清代码与字符串
      "sourceScanTruth",
      // 开局链路：从新号到第一次突破
      "openingJourney",
      // 图鉴：法宝从哪一层起掉落
      "codexArtifactTier",
      // 图鉴来源：说的那一档得真的存在
      "codexSourceClaim",
      // 逆旅契禁丹药：两档都要有调用方
      "pillBanWiring",
      "pillBanBehavior",
      // 逆旅契：注释说的行为，代码里得有
      "tabooUnloadTruth",
      // 奇缘：摊在界域轴上
      "chainRealmSpread",
      // 境界带：越过那一境时，池子不许腰斩
      "realmBandSupply",
      // 境界覆盖：升上去之后得有新东西
      "realmCoverageFrontier",
      // 每处地界的池子：前期是后期的子集（说明为什么不加比值断言）
      "regionPoolRatio",
      // 本世命题：深修回报的非知识轴
      "themeLegacyMods",
      "themeLegacyWiring",
      // 掉落专属丹药：高品阶才是掉落的主场
      "dropPillLadder",
      // 终局：「到此为止」之后还有去处
      "apexNextStep",
      // 边界提示：「已尽」之后还有没有
      "exhaustHintNextStep",
      // 提示口径：「到顶了」之后有没有下一步（通用形态）
      "capHintPattern",
      // 术语：区域层级叫「阶」不叫「层」
      "tierTermUniform",
      // 图鉴：收录深度与正文一起走
      "codexStageTextTruth",
      // 道果：差多少之后，去哪攒
      "daoFruitWhereFrom",
      // 行迹与道痕：还不够时，还差多少、去做什么
      "identityRiskHint",
      // 终局简报：窄屏放得下
      "apexBriefingFit",
      // 本世回照：一世的账收成一句话
      "lifeEpitaph",
      // 世数节奏：每一世用了多久
      "lifePace",
      // 计数器 → 行为的一张满表:师承与素行两个消费者都读它,半张表各自长是这里的缺口
      "counterText",
      // 「这一趟能走多远」—— 出行窗只报产出不报能不能拿到,是本轮在真浏览器里量到的坑
      "tripViability",
      // 试炼押道源之前先看这一场:种子定死,故预览与真打必须逐位相同
      "trialForecast",
      // 破境卡的代价行:18% 是裸身的数,时长也不该用 cnNumber 拼成「一百五十秒」
      "breakthroughCost",
      // 建筑卡的「现 / 将」:两个集合各取第 0 个,第一行不变就必然错位
      "buildingPairing",
      // 参悟池不分门:主修签底下报的「尚余 24 部」只有全池的 39%
      "gongfaPoolTruth",
      // 轮回台账:两个弹窗一个读 keep、一个读 full → 三行加起来 40 而总数写 36
      "reincarnationLedgerCount",
      // 「离小成 0%」读作「还差 0% 就到小成」—— 而 0 是已走过的比例
      "skillStageWording",
      // 逆旅契在身,历练页一个字都不说 —— 而它正改着每一场战斗
      "lifeTrialVisibility",
      // 日课说得出做什么,却说不出「去哪儿做」—— 八行全是不可点的 li
      "dailyRouteHint",
      // 「今日渡劫 ×1.08」只给裸乘数 —— 读不出它乘在伤害、成功率还是雷数上
      "weatherTribulationUnit",
      // 上一轮只改了今日那一行,明日预告还写着「渡劫×1.08」—— 同一屏两种读法
      "weatherUnitConsistency",
      // 走到顶的人主线停在 28/32 —— 还有四条条件早已满足的没结算
      "mainChainApex",
      // 「N / 8 条已满」的分母是假的 —— 三条功劳的 full 写死成 false
      "apexDeedsFull",
      // 源码注释里让人去读一份不存在的文档 —— docs-check 只扫文档正文
      "docRefExistence",
      // perRounds 的回合数既不是百分数也不是层数 —— 两条老判据都不管它
      "daoPerRoundsText",
      // 坏档里塞 name: 12345,顶栏就照原样印出来 —— sanitize 修了十几个字段,唯独没修它
      "playerNameSanitize",
      // 时钟回拨:lastActiveAt 落在未来时,离线结算该什么都不给;启动还要把它拉回现在
      "offlineClockSkew",
      // 一次探针落进 src/,「全量测试」的读数就不可信了 —— 文档写了结论,但没有判据
      "testSurfaceHygiene",
      // stripComments 曾有八份副本,而它们已经分叉了(窄的挡不住行尾 // 与 HTML 注释)
      "stripCommentsParity",
      // 注释里的规模数:两处曾写着「全仓 551 个 spec」,而实际已是 669 —— 注释没有门对账
      "commentScaleClaims",
      // 设置页的开关:拨了没反应是玩家最难报清楚的一类问题 —— 没有任何判据问过
      "settingsWiring",
      // 道侣事件的四个触发点(踏界/首胜/濒死/破首领)都接了,但没人守着 —— 少接一个就静默失效
      "bondEventTriggers",
      // 长线目标没有时间尺度:修行页只给本境 ETA,而到顶是两百多天
      "apexEtaVisibility",
      // 数百天报到小时是虚假精度 —— 而那个数每刷新都在跳
      "longRangePrecision",
      // 一档视口不叫「守住了」:新增的中文读数断言必须多档或显式豁免
      "layoutViewportCoverage",
      // 日课是自动领赏的,但这依赖「先结算再翻页」那条顺序 —— 顺序没人守着
      "dailySettleOrder",
      // 转世时「先归档再清空」:顺序反了,这一世的道侣就不留痕,而界面不会有任何异常
      "rebirthArchiveOrder",
      // 审计规范点名的例子必须还在 —— 否则文档从「经验」变成「传说」
      "auditDocExamples",
      // 审计规范第一节要求「每条判据都附故障注入配方」—— 而这条要求本身没有判据守着
      "auditFaultRecipe",
      // 日课「去服药」只送到背包封面,默认落在装备册 —— 玩家还得自己再点一次
      "dailyRouteTab",
      // 灵草五品与丹药九档重名(凡品/灵品/仙品/神品),同屏出现只靠标签与后缀分开
      "brewHerbGradeNaming",
      // 突破成功只有音效与境界名变化,同境内逐层那八次是静默的
      "breakthroughFeedback",
      // 市场购入成功没有任何回执 —— 三条失败都有话说,成功那条没有
      "marketPurchaseReceipt",
      // 悬赏逐单交货 / 贡器交付成交没有回执 —— 同一个形状,第三处（第六轮）
      "bountyReceipt",
      // 同一个形状在收徒上又出现一次 —— 故立一条扫全仓的判据,挡这个形状本身
      "actionReceiptSymmetry",
      // 提示条上限是个裸数 slice(-4),没名字也没来由 —— 改成 40 也没有判据会拦
      "toastCap",
      // 战报上限写在五个地方、两种写法(100 与 -99)—— 改一处漏一处就对不上
      "battleLogCap",
      // 宿敌上限 slice(-49) 写在两处 —— 读起来像 49 个，实际是 50
      "nemesisCap",
      // 核心词条凑齐后仍说「继续寻找关键装备」—— 进度条 100% 与提示语打架
      "goalBuildHint",
      // 跨过雏形线后仍说「再补 ⋯ 便会成路」—— 同一个形状,另一处
      "buildDiscoveryGapText",
      // 那个形状已出两次 —— 立一条判据挡住「两支写成同一句」这种退化
      "boundaryBranchText",
      // 删档是唯一不可逆的动作,而「有二次确认」这件事没有判据守着
      "resetConfirmGuard",
      // 没勾隐私同意就不该能入山 —— 一条承诺,而改起来只是删掉一个 :disabled
      "openingConsentGate",
      // 「不发任何外部请求」是对玩家说的强承诺,而此前没有任何判据在源码/产物上核它
      "zeroExternalRequests",
      // 上一轮的教训:判据读了 verify 里 test 阶段还不存在的产物 —— 那它什么都没核
      "specArtifactIndependence",
      // 日课去处链接在 200% 缩放下只有 37x15 —— 日课是首页最常点的一栏
      "dailyRouteTapSize",
      // 200% 缩放档量了触控尺寸却没判它 —— 那个数被扔掉了,所以上一轮那个 15px 一路全绿
      "zoomTapGate",
      // 存档写失败的「状态」有两份判据,而「玩家会不会收到那句话」一条都没有
      "saveFailureNotice",
      // 弹窗关掉后焦点要还回原处 —— 键盘用户不会掉到页面顶端,而这段没有判据
      "modalFocusReturn",
      // 方向键规则曾有两份实现(InkTabs 手写 + useTabKeys 纯函数)—— 改一处漏一处两边都不红
      "tabKeySingleSource",
      // 构筑模拟的基准三维 { attack, defense, maxHp } 在 buildSearch 与 buildSim 里各写一份
      "buildBaseSingleSource",
      // bossArchetypes 里那一大块数值没有消费方,而它与实战用的不同 —— 改那里什么都不会变
      "bossArchetypeDeadData",
      // 相位触发的「【X】狂化!」只有配置类判据,没有一条核它在战报里真的出现
      "phaseAnnounce",
      // 战报的即时事件文本(命中/会心/闪避)全仓 spec 零覆盖 —— 与相位那句同一类缺口
      "combatLogEvents",
      // 战果面板只被查了两个标签;类型上的每个统计字段都该有去处
      "battleStatsDisplay",
      // 轮回 view 上两个字段赋值了没人读,其中一个还与 review.realmLabel 重复
      "reincarnationViewFields",
      // 全类型扫:521 个字段里另有 3 个只写不读 —— 这条把「预留」也管起来了
      "typeFieldCoverage",
      // 「减少动效」的 JS 那一层有两条判据守着,而全局 CSS 规则本身一条都没有
      "reduceMotionGlobalRule",
      // 音量 0-100 → 0-1 的换算只在 App.vue 一个 watch 里成立,而它没有判据
      "audioVolumeChain",
      // swPrecache 的 10 条都在守预缓存清单,fetch 那两条路由(导航/静态)一条都没守
      "swAssetStrategy",
      // 冒烟脚本每页第 0 个按钮是「← 返回」,点了就离页,12 页的覆盖被掐掉
      "uiSmokeBackNav",
      // 「尚差 N 石」算得对不对没人核 —— 而错一次(裸尾数相减)事故已经发生过
      "furnaceShortfall",
      // 人物页四组是不是把 AnyStatKey 的每个键都摆出来了 —— 新增词条忘了分组会漏
      "statGroupCoverage",
      // 连胜奖励与韧性判词会讲给玩家听,而全仓 422 个 spec 一次都没提过它们
      "earlyGameTexts",
      // moduleCoverage 扫了 components 的文本,但判据体只遍历 core —— 组件从不被点名
      "componentCoverage",
      // 声明了 CounterKey 但没人 track(),引用它的成就永远拿不到
      "counterWiring",
      // 奖励里发不存在的称号/丹药会静默跳过,玩家少拿了却没有任何提示
      "rewardRefIntegrity",
      // HeritageId 是 string,拼错的 id 会让那条天赋永远不生效且没有任何提示
      "heritageRefIntegrity",
      // 新增流派忘了补克制矩阵时,适配评级会静默退化成「3 星、无理由」
      "styleAffinityCoverage",
      // 先扣费后摇卦:摇卦抛错时悟道点白扣,而探针测不出来(那条 throw 结构上不可达)
      "divinationCost",
      // 区域在列表里放错位置(tier/minRealm 倒退或跳档)不会编译报错,只会让难度曲线回头
      "regionDifficultyOrder",
      // 开局档出现高品功法会让玩家觉得「品质只是颜色」;品质表与境界表各查一维,没人合起来看
      "gongfaQualityRealm",
      // 重置是不可逆的,而「会失去什么」那块说明挂在 v-if 上,没有任何门会红
      "resetDisclosure",
      // 历练预览的两句免责防的是「星级=胜率」与「战力高=稳赢」;删了不会有任何门红
      "adventurePreviewCaveat",
      // 对战模拟的胜率百分比旁边必须说明「是方向不是精确胜率」;删了同样不会有门红
      "matchupCaveat",
      // 道果那份清单说「没有消费出口」,而实际有两个 —— 手写清单型判据守的是清单不是产品
      "daoFruitOutlets",
      // 提示条的去路必须是动作而不是链接;换成 RouterLink 会让玩家正在看的页面被换掉
      "toastActionNotLink",
      // 「减少动效」要一并关掉触感;而 haptics.spec 只守 pulseHaptics 那一层,不守 enabled 怎么算
      "hapticReduceMotion",
      // 自动重铸那句必须是「至多」不是「预计」:上界与期望混成一句,玩家会算错账
      "reforgeWording",
      // 速率单位:「/秒」只由 formatRate 说一次 —— 三处「每秒 X/秒」曾同时在
      // 修行页与两个浮层里印出来,而它们分属三个文件,逐个组件测不着
      "rateUnit",
      // 句中内联控件:闭标签后的换行会在标点前漏出一个空格
      "inlineSeam",
      "specReadSource.spec",
    ],
  },
  {
    name: "Release     发版平台",
    match: [
      "releasePipeline",
      "electronSecurity",
      "releaseCheck",
      "useServiceWorkerUpdate",
      "gradleShadow",
      "rebrand.spec",
    ],
  },
  {
    name: "Visual      视觉字体",
    match: [
      "visualLanguage",
      "visualRhythm",
      "typeScale",
      "palette.spec",
      "folioVisualScale",
      "kaiFontCoverage",
      "deadStyle.spec",
      "ledgerHeader",
      "sceneTerrain",
    ],
  },
  {
    name: "Celestial   真仙终局",
    match: [
      "celestialSim",
      "celestialStarAblation",
      "celestialCaliber",
      "celestialOverview",
      "celestialDesk",
      "soulDesk",
      "endgameService",
      "phase21.spec",
      "expedition",
      "gauntlet",
      "soulForge",
      "souls.spec",
      "rulesetEra",
      "qimen.spec",
      "gateRuleText",
      // 终局(Map / 四屏 / 碑记 / 满级之后的修为去哪)属于这一册:
      // 走完全程才见到的那些内容
      "/apex.spec",
      "apexDesk",
      "apexCultivation",
      "apexDeeds",
    ],
  },
  {
    name: "Decision    决策质量",
    match: [
      "decisionAudit",
      "enlightenBalance",
      "synergyScan",
      "worldGen",
      "voidWorldPool",
      "ruleUniverse",
      "playerLab",
      "legacy.spec",
      "identity",
      // 择道相性:八选一、一世不可改,是整世最重的一次决策
      "daoAffinity",
      "samsara.spec",
      "reincarnationDesk",
      "reincarnationFloor",
      "fortune.spec",
      "worldEcho",
      "regionEvent",
      "eventTier",
      "eventEngine",
      "eventDesk",
      "eventRealmBand",
      "weather.spec",
      "boundaryTribulation",
      "tribulation",
      "secretRealm",
      "petPersonality",
      "goal.spec",
      "divination",
      "fate.spec",
      "astronomy",
      "equipBest",
    ],
  },
];

// 与 vite.config.ts 里 test.outputFile 同路径:verify 里 `vp test run` 先落盘,
// 这里复读同一份,不再把全量 vitest 跑第二遍(见下文 VERIFY_SHARED_VITEST_JSON)。
const OUT = resolve(ROOT, ".vitest", "vitest-report.json");

/**
 * vitest 的退出码是"有没有失败"的唯一权威信号,不能丢。
 * 之前把它吞掉,只靠 JSON 里的 status === 'failed' 重算 —— 那会漏两类情况:
 *   · **被 .skip 的用例**:vitest 报 status='skipped'/'todo'/'disabled',既不算 passed
 *     也不算 failed。开发为了过 CI 随手把挂掉的用例 .skip 一行,回归门就这样被拆除,
 *     报告却印"0 败"、退出 0 —— 这是最危险的一种假绿。
 *   · **文件级报错**(import/describe 阶段炸,assertionResults 为空):同样没有
 *     'failed' 条目,重算法看不到。
 * 故同时盯两路:childExitCode 兜住一切非零退出,JSON 重算兜住 skipped 等旁路状态。
 */
let childExitCode = 0;
let report = null;
// verify 里 `bun run test`(vp test run)已经用 config 的 json reporter 把完整结果
// 写进了 OUT —— 只有 verify 会置 VERIFY_SHARED_VITEST_JSON=1 表示「读这份就行」。
// 复读同一份结果,既保留分类报告 + 文档例数核对,又不再把全量 vitest 跑第二遍。
// 独立跑 test:report(如 CI 的 `bun run check && bun run test:report`)没这个标记,
// 绝不读旧文件,照旧自己跑一次 —— 免得拿上一次运行的旧结果冒充新报告。
if (process.env.VERIFY_SHARED_VITEST_JSON === "1" && existsSync(OUT)) {
  try {
    report = JSON.parse(readFileSync(OUT, "utf8"));
  } catch {
    report = null;
  }
  rmSync(OUT, { force: true });
}
if (!report) {
  try {
    mkdirSync(dirname(OUT), { recursive: true });
    execSync(`bunx vitest run --reporter=json --outputFile=${OUT}`, { stdio: "pipe" });
  } catch (e) {
    // 有测试失败时 vitest 以非零码退出,报告文件仍会生成;退出码从异常里取
    const status = typeof e === "object" && e !== null && "status" in e ? Number(e.status) : NaN;
    childExitCode = Number.isInteger(status) ? status : 1;
  }
  try {
    report = JSON.parse(readFileSync(OUT, "utf8"));
  } catch {
    console.error("未能读取测试报告,请先确认 bunx vitest run 可正常执行");
    process.exit(1);
  }
  rmSync(OUT, { force: true });
}

const rows = CATEGORIES.map((c) => ({ ...c, passed: 0, failed: 0 }));
/**
 * 同一个 spec 命中多类时记一笔。
 *
 * 文件头那条纪律写着「同一文件只应命中一类」，但代码从来没有执行过它 ——
 * 实测 829 个 spec 里有几十个同时命中两三类（Contract 那一类收了 367 个登记名，
 * 把 `xxxScene` / `xxxParity` 这类一致性判据全吞了，于是截胡 Balance / Progression /
 * Decision / Audit）。
 *
 * `rows.find` 只取第一个，故**计数不会重复**，坏处是分类边界失真:
 * 那些文件被归入的不是它们本该在的类，报告的分类占比于是不准。
 *
 * 这份清单不打算一次修完（那要动几百条登记），它先让失真**可见** ——
 * 每次跑报告都列出来，谁加了新的跨类 spec 会立刻看见。
 */
const MULTI_HIT = [];

let uncategorized = 0;
/** 未登记的文件名与用例数 —— 光报个数没用,得让人一眼看到该往哪儿加 */
const orphans = [];

for (const file of report.testResults ?? []) {
  const path = String(file.name ?? "");
  const matched = rows.filter((c) => c.match.some((m) => path.includes(m)));
  const row = matched[0];
  if (matched.length > 1) {
    MULTI_HIT.push({
      path: path.replace(/^.*\/(src|packages)\//, "$1/"),
      into: matched[0].name.split(" ")[0],
      also: matched.slice(1).map((c) => c.name.split(" ")[0]),
    });
  }
  const passed = (file.assertionResults ?? []).filter((a) => a.status === "passed").length;
  // skipped/todo/disabled/pending 一律算失败:一条守卫用例被 .skip,等于把关卡拆了,
  // 它守护的回归从此不再被量。只报"0 败"会让人误以为真的全绿。
  const failed = (file.assertionResults ?? []).filter(
    (a) =>
      a.status === "failed" ||
      a.status === "skipped" ||
      a.status === "todo" ||
      a.status === "disabled" ||
      a.status === "pending",
  ).length;
  if (row) {
    row.passed += passed;
    row.failed += failed;
  } else {
    uncategorized += passed + failed;
    orphans.push({ path: path.replace(/^.*\/(src|packages)\//, "$1/"), count: passed + failed });
  }
}

console.log("\n—— 《玄枢录》分类测试报告 ——\n");
let totalPassed = 0;
let totalFailed = 0;
for (const row of rows) {
  totalPassed += row.passed;
  totalFailed += row.failed;
  const status = row.failed > 0 ? "FAIL" : "PASS";
  const mark = row.failed > 0 ? "✗" : "✓";
  console.log(
    `  ${mark} ${row.name.padEnd(22, " ")} ${status}  (${row.passed} 过${row.failed ? ` / ${row.failed} 败` : ""})`,
  );
}
if (uncategorized > 0) {
  console.log(
    `  ✗ 未分类用例 ${uncategorized} 个 —— 请在 scripts/test-report.mjs 的 CATEGORIES 中补充映射:`,
  );
  for (const o of orphans.sort((a, b) => b.count - a.count))
    console.log(`      ${String(o.count).padStart(4)}  ${o.path}`);
}
console.log(
  `\n  共 ${totalPassed} 过 / ${totalFailed} 败${uncategorized > 0 ? ` · 另有 ${uncategorized} 个未分类` : ""}`,
);
if (MULTI_HIT.length > 0) {
  console.log(
    `\n  ! 有 ${MULTI_HIT.length} 个 spec 同时命中多类 —— 只取第一个,故分类占比失真（不影响总数与成败）:`,
  );
  for (const m of MULTI_HIT)
    console.log(`      ${m.into.padEnd(12)} (>${m.also.join(" ")}<)  ${m.path}`);
}

// —— 最慢的几个 spec 文件 ——
//
// vitest 的 JSON 报告里本来就有每个文件的 startTime / endTime,但此前只拿去分类,
// 耗时被丢掉了。而「哪个 spec 慢」是最常要的一个数:2026-11-09 曾手工跑
// `vitest --reporter=json` 才算出来,其实这份报告里现成就有。
//
// **不能拿这份数排序就下结论**:并行跑时 worker 互相争抢,同一文件在争用下会比
// 单跑高出一截(mortalRouteAccess 并行 19.1s / 单跑 9.2s)。故只列最慢的几个当路标,
// 真要优化请单跑确认 —— 这条也写在 docs/development.md 的「测试耗时量过一遍」里。
const slowest = (report?.testResults ?? [])
  .map((r) => ({ rel: r.name.replace(ROOT + "/", ""), ms: r.endTime - r.startTime }))
  .sort((a, b) => b.ms - a.ms)
  .slice(0, 5);
if (slowest.length > 0 && slowest[0].ms > 1000) {
  console.log("\n  最慢的 5 个 spec 文件(并行读数,真要优化请单跑):");
  for (const s of slowest) console.log(`      ${(s.ms / 1000).toFixed(1).padStart(6)}s  ${s.rel}`);
}

// —— 文档里**不许**写用例条数 ——
//
// 由来:README 与 development.md 曾把「346 个 spec / 3436 例,本作 266 / 2841」这种
// 实录数字写进正文。问题是:spec 文件数静态可数(docs-check 能核对),**用例条数只有
// 跑完才知道** —— 每加删一条用例都要手改两处文档,改漏了 `test:report` 就打红。
// 于是每次动测试都在做一件与测试无关的杂务,而这个数对读文档的人并没有额外价值:
// 想知道当前有多少例,`bun run test:report` 每次都会把真实数打在最上面。
//
// 故改成反向守卫:文档正文里再出现「N 例」这类实录数,当场红。
// 只放行两处 —— 归档(docs/superpowers/plans/** 是当时的计划,不该被逼着改记录)
// 与「不许写例数」这句规则本身的说明文字。
const ARCHIVE = "docs/superpowers/plans/";
const DOC_FILES = [
  { rel: "README.md", file: resolve(ROOT, "README.md"), dir: resolve(ROOT) },
].concat(
  readdirSync(join(ROOT, "docs"), { recursive: true, encoding: "utf-8" })
    .filter((name) => typeof name === "string" && name.endsWith(".md"))
    // readdirSync 的 recursive 会**原样带上平台分隔符**(Windows 上是 `superpowers\plans\x.md`)。
    // 不归一化的话,下面那条 startsWith 在 Windows 上永远判 false —— 归档豁免静默失效,
    // 哪天归档里恰好写着「N 例」,`bun run test:report` 就会在 Windows 上
    // 假红、在 CI 上真绿,两边看起来都"有理由"。
    // 归一化放在**组装出口**这一处(与 docs-check.mjs 同一处置、同一写法):后面所有拿 rel 的
    // 地方(读文件、报错文案、归档判据)都吃这一份口径,不必各自再 replace 一遍。
    .map((name) => name.replace(/\\/g, "/"))
    .filter((rel) => !rel.startsWith(ARCHIVE))
    .map((rel) => ({
      rel: `docs/${rel}`,
      file: join(ROOT, "docs", rel),
      dir: join(ROOT, "docs"),
    })),
);
// 自证:归一化若失效(有人把这行删了、或换了别的读目录方式),归档豁免会**只在 Windows 上**
// 静默失灵 —— CI 在 Linux 上永远绿,没人会去怀疑判据。故让脚本自己先看一眼分隔符。
// 这条不是"文档的问题",是路径口径的问题,故不走 docFailures(那会被当成"文档忘了同步")。
const unnormalized = DOC_FILES.filter((d) => d.rel.includes("\\"));
if (unnormalized.length > 0) {
  console.error(
    `未分类?不,是脚本坏了:DOC_FILES 里混进了反斜杠路径 —— 归档豁免(${ARCHIVE})与所有 ` +
      "startsWith/includes 都按正斜杠写,反斜杠会让它们静默失效。\n" +
      "  修法:在组装 DOC_FILES 时把分隔符归一化成正斜杠,别在判据里两边各写一套。",
  );
  for (const d of unnormalized.slice(0, 5)) console.error(`  ✗ ${d.rel}`);
  process.exit(1);
}

/**
 * 命中「N 例」的地方 —— 但跳过两种情况:
 *   · 行内已经写明这是规则本身的(含「不许写例数」「用例条数不写进文档」);
 *   · 出现在代码块里的示例命令与目录树,是给人照抄的,不是实录。
 * 用行号而不是整段匹配:文档里一行一句,报错能直接指到行。
 */
/**
 * 命中「N 例」的地方 —— 但跳过两种:
 *   · 行内已写明这是规则本身的;
 *   · 目录树里的注释(以 `#` 开头且不含命令的那类),那是结构说明不是实录。
 *
 * **代码块不整体豁免** —— 第一版放了它,理由是「示例命令是给人照抄的」,
 * 结果 README 里那条 `vp test # 全量用例(346 spec / 3436 例…)` 恰好写在代码块里,
 * 于是最重要的那处反而漏检。教训:给豁免开的每一个口子,都要想到它会被用来绕过。
 */
function caseCountHits(text) {
  const hits = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    if (/(不许写例数|用例条数不写进文档|不写进文档)/.test(line)) return;
    /*
     * 只认真正的用例数写法。中文里「条」是通用量词,不能当作用例标记 ——
     * 第一版把「四条去路」也吃了,判据误报比漏报更伤(它教人开始怀疑判据本身)。
     */
    const m = /(\d[\d,]*)\s*(例|个用例|条用例|个断言|条断言)/.exec(line);
    if (m) hits.push(`第 ${i + 1} 行: ${line.trim().slice(0, 80)}`);
  });
  return hits;
}

const docFailures = [];
for (const { rel, file } of DOC_FILES) {
  let text;
  try {
    text = readFileSync(file, "utf-8");
  } catch {
    continue;
  }
  for (const hit of caseCountHits(text)) {
    docFailures.push(`${rel} ${hit} —— 文档只记 spec 文件数,用例条数不写进文档`);
  }
}
if (docFailures.length > 0) {
  console.log("  ✗ 文档里又写回了用例条数（它每次都变,不该记在文档里）:");
  for (const f of docFailures) console.log(`      ${f}`);
}
console.log("");

/**
 * 退出码的**原因**要写在最后一行。
 *
 * 起因是一次真实的困惑:报告印着"0 败",脚本却以 1 退出 —— 当时只当成了偶发,连着跑了几次
 * 全绿就搁下了。真正的机制是下面这第二条:**未分类也算失败**(漏登记的用例不计入任何一类,
 * 报告就少算了它)。把原因印出来,"0 败 + 退出 1" 这种组合以后再也不会被误读成 flake。
 */
/**
 * 空转的 spec —— 文件在、用例一条都没跑。
 *
 * 一个 spec 若把所有 it 包在条件里、或整块被注释掉,它仍会出现在报告里,
 * 只是 assertionResults 为空:既不算过、也不算败,于是「0 败」照样成立。
 * 磁盘上有、报告里没有同样危险:文件根本没被跑到(排除规则改错、扩展名不对)。
 * 两种都属于「守住的东西悄悄没了」,故一并算失败。
 */
function listSpecFiles(root) {
  const out = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name === "dist") continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".spec.ts")) out.push(full);
    }
  };
  if (existsSync(root)) walk(root);
  return out;
}
const specOnDisk = ["src", "packages"].flatMap((rel) => listSpecFiles(join(ROOT, rel)));
const reportedFiles = new Map(
  (report?.testResults ?? []).map((f) => [
    resolve(String(f.name ?? "")),
    (f.assertionResults ?? []).length,
  ]),
);
const emptySpecs = specOnDisk.filter((file) => reportedFiles.get(resolve(file)) === 0);
const notRunSpecs = specOnDisk.filter((file) => !reportedFiles.has(resolve(file)));
if (emptySpecs.length > 0) {
  console.log(`  ✗ 空转的 spec ${emptySpecs.length} 个 —— 文件在,但一条用例都没跑:`);
  for (const f of emptySpecs) console.log(`      ${f.replace(ROOT + "/", "")}`);
}
if (notRunSpecs.length > 0) {
  console.log(`  ✗ 没被跑到的 spec ${notRunSpecs.length} 个 —— 报告里没有它们:`);
  for (const f of notRunSpecs) console.log(`      ${f.replace(ROOT + "/", "")}`);
}
const docFailure = docFailures.length > 0 ? `文档里又写回了用例条数(${docFailures.length} 处)` : "";
const failureReason =
  totalFailed > 0
    ? `有用例失败或跳过(${totalFailed} 个)`
    : childExitCode !== 0
      ? `vitest 自身非零退出(码 ${childExitCode},可能是文件级报错)`
      : uncategorized > 0
        ? `有 ${uncategorized} 个用例没登记分类(报告会少算它们)`
        : emptySpecs.length > 0
          ? `有 ${emptySpecs.length} 个 spec 一条用例都没跑(空转)`
          : notRunSpecs.length > 0
            ? `有 ${notRunSpecs.length} 个 spec 没被跑到`
            : docFailure;
if (failureReason) console.log(`  退出码 1 的原因:${failureReason}\n`);
// 未分类也算失败:漏登记的用例不计入任何一类,报告便少算了它。
// 只提示不拦截的话,这个数会一路悄悄涨上去(曾积到 225 个才被发现)。
// childExitCode!==0 兜底:JSON 里没有 'failed' 条目的文件级报错也绝不假绿。
// 文档例数不符同样拦截:加删用例而不同步文档,等于把判据写进文档又拆掉。
process.exit(
  totalFailed > 0 ||
    childExitCode !== 0 ||
    uncategorized > 0 ||
    docFailures.length > 0 ||
    emptySpecs.length > 0 ||
    notRunSpecs.length > 0
    ? 1
    : 0,
);
