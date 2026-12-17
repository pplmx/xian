# 属性测试：把历史 Bug 变成可复现的随机反例

本页记录 `src/core/property/` 的属性测试：从 `docs/development.md` 的轮次结论与
git 历史里挑出**真实修过的缺陷**，把它们的修复条件写成「任意输入都该成立」的性质，
而不是只复述某一条手写样例。属性目录最初包含四批：首批 11 个 spec，第二轮扩面 11 个 spec，
第三批建立历史 Bug 登记表并补 7 个 spec，第四批把登记表里「可转未做」的项落成属性，
补 4 个 spec。第五批另起 `src/core/fuzz/`（首批 4 个 spec）做「先选输入空间、再对抗搜索」的
反例搜猎；第六批在同一目录再补 3 个 spec（装备坏档 / 灵气丹药 / 秘境预览），
见下「反例搜猎」与「反例搜猎（第二组）」两节；第七批再补 3 个（秘境层间状态 /
道侣待决事件指针 / 炼丹保料边界），见「反例搜猎（第三组）」；第八批再补 3 个
（日课与成就计数 / 渡劫天时 / 转世预告与坏档 vow），见「反例搜猎（第四组）」；
第九批再补 3 个（道侣关系后续 / 试炼门数同源 / 收徒门庭编排），见「反例搜猎（第五组）」。
第十批再补 3 个（奇门八门 / 星象值日 / 洞府连升与灵脉），见「反例搜猎（第六组）」。
第十一批再补 3 个（坊市价格与寄卖 / 历世归档与传承 / 藏珍九柜），见「反例搜猎（第七组）」。
第十二批再补 3 个（悬赏贡器 / 灵根五行 / 主线计数），见「反例搜猎（第八组）」。
第十三批不再搜新反例，而是把反例搜猎已修的 F17–F21 / F23–F30 从固定样例
转成种子化属性：换任意境界 / 宿慧 / 认知 / 传承 / 关系状态 / 坏档形状，修形与
同源读数仍须成立。它们见「第十三批：反例搜猎缺陷属性化」。
第十四批再补 3 个 fuzz spec（战斗技能效果 / 装备重铸与封存 / 称号成就），
见「反例搜猎（第九组）」。第十五批再补 3 个 fuzz spec（转世道果逆旅契 / 闭关顿悟 /
平台生命的暂停顺延），见「反例搜猎（第十组）」。第十六批再补 3 个 fuzz spec
（事件选项与后果 / 道途规则 / 神界规则与虚界），见「反例搜猎（第十一组）」。
第十七批再补 3 个 fuzz spec（战斗奖励期望 / 丹方与批量服丹 / 设置与导航），
见「反例搜猎（第十二组）」。
第十八批再把反例搜猎已修的 F31 / F33 / F34 / F37–F41 共 8 条从固定样例转成
种子化属性，见「第十八批：反例搜猎缺陷属性化」。
第十九批再补 3 个 fuzz spec（启动归来结算顺序 / 弟子出发境界 / 灵脉与洞府读形），
见「反例搜猎（第十三组）」。这一批与前几批不同：其中一条是**启动顺序**缺陷
（不是某个字段的值），修复落在 `App.vue` 的调用次序上。
第二十批再补 1 个 fuzz spec（启动修形链 / 秘境仇敌快照 / 逐站兜底），
见「反例搜猎（第十四组）」。这一批接着第十三组的启动链往下挖一层：
F42 的修法把「先修形、再结算」钉住了顺序，但**修形链本身跑不跑得完**没有判据 ——
本批搜出的一处坏快照就能让整条链在第一站抛错，顺序修法被绕开。
第二十一批再补 1 个 fuzz spec（修形链隔离之后 / 导入两入口 / 只读页 / 可见性），
见「反例搜猎（第十五组）」。这一批复查 F46 的逐站隔离：隔离只保证**修形链内**
不中断，结算消费者（`settleOffline` / `settleReturn`）仍在链外；另修掉「导入两个
入口对 `game:null` 结论相反、自己导出的备份设置页拒收」。
第二十二批不新开 spec，收掉第二十一批登记的两条可达边界：**B34** 只读页也跑一次
内存修形（写盘闸照挡、被拦下的通报静音），**B35** 启动隔离的坏分片在导出 `skipped`
里点名（数据仍不含坏片，原文留在 `corrupt.*`）。回归落在
`startupChainFuzz.spec.ts`（行为 + 接线）与 `storage.spec.ts`（静音开关），
见「第二十二批：B34/B35 收尾」。
第二十三批再补 3 个 fuzz spec（浮层栈与 Esc 输入法 / 分册路由状态 / 单写者席位），
见「反例搜猎（第十六组）」。这一批换的三对「被比对象」是：栈的文档契约 vs 两个
消费者对 `false` 的解释、`useRouteTab` 的离场页 vs 目的页地址、锁回调的时机 vs
只读收尾的完整性。
第二十四批再补 3 个 fuzz spec（法宝与器魂 / 装备共鸣与词条 / 天劫与宿慧），
见「反例搜猎（第十七组）」。
第二十五批把第二十三、二十四批搜出的 F50–F55 六条从固定样例转成种子化属性
（6 个 spec），见「第二十五批：反例搜猎缺陷属性化（F50–F55）」。
第二十六批再补 3 个 fuzz spec（装备方案 / 战斗成长状态 / 法宝方案），
见「反例搜猎（第十八组）」。
第二十七批再补 3 个 fuzz spec（主线/成就跨档与发赏差量 / 宗门与道侣意图 /
战斗状态结算），见「反例搜猎（第十九组）」。这一批搜出并修复 **2 条缺陷**：
阵亡的一侧仍能在同一记 `strike` 里追击、吸血复活并判胜（F58）；
道侣意图的 `responses` 坏形状过修形，让每场历练在 `speakIntent` 抛错（F59）。
另登记 Boss 变阵的 `shieldOnStart` 死字段（F60）与三条边界（B46–B48；其中 B48
门庭重复 uid 已在第三十六批按 B73 收紧）。
第二十八批再补 3 个 fuzz spec（功法修习与席位 / 建筑升级与离线产出 / 法宝祭炼与共鸣），
见「反例搜猎（第二十组）」。这一批比的是三对「同一件事在两处各说一句话」：席位规则在
写入口与读档修形之间、economySim 的祭炼模型与真实品质表之间、离线一次结算与在线逐拍
之间。搜出并修复 **2 条缺陷**：读档修形不查功法门类（F61）、审计模型把境界序号当品质序
传给祭炼价目（F62）；另登记 1 条浮点口径边界（B50）。
第二十九批不再搜新反例，而是把第二十六至二十八批搜出的 F56–F62 六条
（F60 是死字段，不转）从固定样例转成种子化属性，新增 6 个 spec，见
「第二十九批：反例搜猎缺陷属性化（F56–F62）」。
第三十批再补 1 个 fuzz spec（整档信封坏形状），见「反例搜猎（第二十一组）」。
这一批不再按分片出题，而是把 17 片存档信封当成一个随机输入：先攒一份富状态
基档，再固定种子改坏若干分片/嵌套字段，走真实导入链后读全部 store 的 computed
与 views 使用的 core 纯函数。搜出并修复 **6 条坏档可达缺陷**（F63–F68）。
第三十一批继续整档信封，但把坏形状从「数」扩到「数字类坏形」：对象
（`{"toString":null}`）、字符串数字（`"1e999"` / `"Infinity"`）、own
`__proto__`、深嵌套、日期串与 `2^53+1`。先用 4 个种子跑 20,000 组搜出 F69/F70
与 B54–B56；修复后用另 4 个种子复验，又搜出 B57/B58 并补登记；再以同一批种子
跑 20,000 组全绿。见「第三十一批：整档坏数字形状（F69/F70）」。
第三十二批继续整档信封，但换的是**成体系的新形状族**：嵌套数组、
own `__proto__`/`constructor`、4k~64k 超长串（含 NUL）、日期串、同键重复实体、
半成品 GNum、跨分片交叉坏值、强制转原始值的对象与重复 JSON 键。搜猎阶段先用
1 个种子 × 2,000 组复现 F71、用定向用例复现 F72–F74；修复后以 8 个种子
× 10,000 = 80,000 组复跑全绿，再落 4 个种子 × 500 = 2,000 组的正式属性。
搜出并修复 **4 条缺陷**（F71–F74），另登记 1 条边界（B59，第三十四批已修）。见
「第三十二批：整档新形状族（F71–F74）」。
第三十三批不再搜新反例，而是把第三十至三十二批搜出并修复的 F63–F74 共 **12 条**
整档坏形缺陷从固定样例转成种子化属性，新增 6 个 spec，见
「第三十三批：整档坏形缺陷属性化（F63–F74）」。
第三十四批不搜新反例，而是把此前只登记不修的坏档边界逐条收尾：B51–B53、B55–B59
八条收紧进读档修形（B54 仍登记），每条都先复现旧行为、再最小修形、再用旧实现注入
证明判别力。见「第三十四批：坏档边界 B51–B59 收尾」。
第三十五批再补 3 个 fuzz spec（灵兽性格与天赋 / 宗门弟子跨档 / 悬赏贡器），
见「反例搜猎（第二十五组）」。这一批换的三对「被比对象」是：灵兽性格系数在出行
时长/场次/敌势/掉落四处被乘的次数、弟子出发档与归来档的账、装备实例的实交之品
与悬赏赏格/坊市价/共鸣件数。搜出并修复 **2 条缺陷**（F75/F76），另登记 3 条边界
（B73–B75，第三十六批已修）、记 1 处注释与实现的口径出入。
第三十六批收掉 B73–B75 三条边界（见「第三十六批：坏档边界 B73–B75 收尾」）。
第三十七批再补 3 个 fuzz spec（装备共鸣与词条组合 / 战斗技能命中门 / 批量服丹与丹方·建筑·天赋接线），
见「反例搜猎（第二十六组）」。这一批换的三对「被比对象」是：共鸣 `effectDesc` 的
**文字承诺** vs `setHookMods` / 战斗真正读的通道、`strike()` 的**命中结果** vs
`act()` 结算附加效果的前提、批量服丹的**最终回执** vs 逐枚 `usePill` 的实收。
搜出并修复 **3 条缺陷**（F77–F79），另登记 1 条边界（B76）。
第三十八批不搜新反例，而是把第三十七批修掉的 F77–F79 与第三十六批收掉的
B73–B75 共 **6 条**从固定样例转成种子化属性（新增 6 个 spec），
见「第三十八批：F77–F79 / B73–B75 属性化」。
第四十一批不搜新反例，而是把第三十九、四十批已修的 **5 条边界**（B77 连击追打
死亡门、B80 非有限宿慧、B81 末境目标、B82 `setPet` 拥有性、B83 连强末因）
从固定样例 / 现状断言转成种子化属性（5 个 spec；B77 与 B83 各两侧镜像 /
两个面），见「第四十一批：B77 / B80–B83 属性化」。
第四十二批再补 1 个 fuzz spec（持续产出的「在线逐拍 / 离线整段」等价），
搜出并修复 **3 条缺陷**（F80 妖气复聚吃掉整段离线收益、F81 末境灵气溢出离线不产、
F82 藏经阁离线钻研余数越界后被读档截断），另登记 **5 条边界**（B84–B88；
其中 B84/B85/B86 已在第四十三批收口为回归，B87/B88 仍是设计边界），
见「第四十二批：反例搜猎（第三十一组：持续产出的在线 / 离线等价）」与
「第四十三批：B84/B85/B86 收口（离线整段的状态时间线）」。
第四十三批留下的 TL-6 三条残余（镇守道韵 / 离线历练修为 / 镇守装备运气任期）已在
「第四十四批：TL-6 残余收口」收掉：同一份「充盈时间线」折进三个窗口，任期运气按
整日边界分段；正常档以 HEAD↔新实现的确定性对账证明逐位不变。
第四十五批不搜新反例，把 B84/B85/B86 与 TL-6a/b/c 六条离线时间线从固定样例 /
现状断言转成种子化属性（6 个 spec），见
「第四十五批：B84–B86 / TL-6 离线时间线属性化」。
第四十七批也不搜历史 Bug：验证 4cd26468 新增的两条性能缓存（行囊腾位扫描的
「同一份快照」缓存、图鉴 `rememberEquip` 的未提升早退）**在产品的写入口下**
与未缓存 / 旧逻辑逐次等价，并登记「写入口纪律被直接破坏」时的 stale 反例与
最小复现（2 个 property spec + 1 个 formal spec），见
「第四十七批：腾位缓存与图鉴早退的等价性（EV / CE 组）」。
第五十批把 fuzz30 已修的 F83/F84 从固定样例转成种子化属性（2 个 spec），见
「第五十批：F83/F84 日课时序属性化」。
第五十五批把 B90（日钟从 30 秒轮询改零点定时器）转成种子化属性（1 个 spec），见
「第五十五批：零点日钟与午夜边界属性化（B90）」。
第五十六批对最近新增的落盘字段（`quests.daily.doneTiers` /
`reincarnation.insightSettled` / `player.heritageUses`）做坏形状与边界搜猎（1 个 fuzz
spec），搜出并修复 F85 / F86 / B92，见「第五十六批：新增落盘字段反例搜猎（fuzz31）」。
反例搜猎的 spec 仍住 `src/core/fuzz/`，不并入本目录的 89 个。

## 结论

- 本目录共 **89 个 spec + 1 个装置**；其中 **115 条历史问题在旧实现上会红**
  （首批 22 + 第二轮 15 + 第三批 8 + 第四批 5 + 第十三批 13 + 第十八批 8 +
  第二十五批 6 + 第二十九批 6 + 第三十三批 12 + 第三十八批 6；
  第三十八批是 F77–F79 三条缺陷与 B73–B75 三条坏档边界；第四十一批再补 5 条，
  B77 与 B80–B83 的旧实现红点见下；第四十五批再补 6 条，
  B84/B85/B86 与 TL-6a/b/c 的红点见该批；第五十批再补 2 条（F83/F84），
  旧实现红点见该批；第五十五批再补 1 条（B90），旧实现红点见该批）。
  另有 **4 条历史问题只能以守卫形式覆盖**
  （悬赏贡器点选交付、道果出口余额、转世灵根所见即所得、顿悟冷却单位），
  以及第三批的纯读数守卫（面壁读数、试炼预览与真打同源）。各文件里的防空转前提
  （池子随境界单调、坏值夹取、空表读数、空转下限）不单独计入 Bug 数；
  F84-②/③ 是修复后的守卫属性（未择道途 / 今日题不误伤）；第五十五批的
  MC-5/MC-6 是 stop 冻结守卫，同样不计入历史 Bug 数。
- **历史 Bug 登记表共 132 条**：前两批 37 条（见本页两张映射表），第三批新筛 30 条
  （见下「第三批登记表」），第十三批 13 条（F17–F21 / F23–F30），
  第十八批 8 条（F31 / F33 / F34 / F37–F41），第二十五批 6 条（F50–F55），
  第二十九批 6 条（F56–F62，不含死字段 F60），第三十三批 12 条（F63–F74），
  第三十八批 6 条（F77–F79 / B73–B75），第四十一批 5 条（B77 / B80–B83），
  第四十五批 6 条（B84 / B85 / B86 / TL-6a / TL-6b / TL-6c），第五十批 2 条
  （F83 / F84），第五十五批 1 条（B90）。
  132 条里属性目录覆盖 119 条（115 条旧实现会红 + 4 条守卫），
  未属性覆盖 13 条（已有其他判据 7、可转未做 0、不可转 6）。
- 累计覆盖 **74 个提交**：首批 18 个，第二轮 15 个，第三批 12 个，第四批 5 个，
  第十三批 5 个，第十八批 4 个（`4f9ec1f8` / `fd7fbde4` / `31220cc1` / `6695fcf6`），
  第二十五批 2 个（`bd6d4150` / `489c1624`），第二十九批 3 个
  （`67d020df` / `c5084cec` / `306c6af0`），第三十三批 3 个
  （`152de767` / `3abb9565` / `a7362ad1`），第三十八批 1 个（`80c71bdd`），
  第四十一批 2 个（`7e3ea169` / `e7959f58`），第四十五批 2 个
  （`cf448c45` / `2214edfb`），第五十批 1 个（`becce1e5`），第五十五批 1 个
  （`a1c46216`）。
  第三批补上了
  **面壁破执两档、试炼首通、际遇/掉落丹药境界差、悬赏灵草价锚、贡器点选、
  离线过期 buff、此世功业达成、坏档道号、转世预览、道果原子花费、顿悟冷却区间、
  试炼预览同源**；第四批补上了 **问卦先摇后扣的原子性、离线残页/装备的模式倍率、
  离线普通战的资源偏向、终局五天规则文案与实算的同源、引擎掷槽位不掷空槽位**。
- 全部固定种子，无新增依赖；`bun run type-check`、`vp lint`、`vp fmt --check`
  在本目录均 0 error；属性目录连续跑两次结果一致。
- 第五批 `src/core/fuzz/` 搜出 **2 个真缺陷并已修复**（货架修形丢 `seedShift`、
  `player.sanitize` 漏 9 个字段），另登记 1 条坏档边界、2 条误报排除、2 组「无新反例」
  的复合状态守卫；第六批再搜出 **3 个真缺陷并已修复**（装备实例字段未修形、
  灵气满时回气丹虚报、秘境预览消费全局随机流），另登记 4 条边界、1 条观察与
  3 条误报排除；
  `docs-check` 与 `test:report` 均已把该目录纳入。
- 第八批在 `src/core/fuzz/` 再补 3 个 spec，搜出并修复 **6 条真实可达的缺陷**：
  满级替代日课「每日渡劫」无满级来源、日课「尝试突破」只数成功、破境卡「等一天」
  按旧界天时算、转世预告漏算真仙道痕、转世预告漏算睁眼补认的现量宿慧、坏档 `vow`
  未修形导致 `vowProgress` / 转世准备抛错。六条都先按旧实现复现红、再修根因、再跑绿；
  最小复现与注入记录见下「反例搜猎（第四组）」。
- 第九批在 `src/core/fuzz/` 再补 3 个 spec，搜出并修复 **3 条缺陷**（其中第 3 条是
  「同一件内容事实的三份副本」）：道侣七件共同事件全历尽后「下一次际遇」仍在许诺、
  殒落/离开之后 `speakIntent` 仍会开口并写下一个没有界面可回应的 `intentPending`、
  试炼从八门补到十门后 `aria-label` / 终局印记文案 / 桌面门印谱分隔线三处仍按八门写。
  收徒那一组**没有新反例**，交付的是跨会话编排守卫。三条都按「旧实现红 → 修根因 →
  新实现绿」处理；最小复现与注入记录见下「反例搜猎（第五组）」。
- 第十批在 `src/core/fuzz/` 再补 3 个 spec（奇门八门 / 星象值日 / 洞府连升与灵脉），
  搜出并修复 **3 条真实可达的缺陷**：连升成本预演不递减模拟余额（报出付不起的级数与
  总价）、长生道 + 休门时 `perRounds` 被先合并者整份吞掉（择门等于没择）、坏档
  `worldRun.starFavor` 未修形且结算无条件信任（非 starTied 世界也能放大/抹掉道源）。
  另登记 1 条灵脉修形边界与 1 条离线星象口径。三条都按「旧实现红 → 修根因 → 新实现绿」
  处理；最小复现与注入记录见下「反例搜猎（第六组）」。
- 第十一批在 `src/core/fuzz/` 再补 3 个 spec（坊市价格与寄卖 / 历世归档与传承 / 藏珍九柜），
  搜出并修复 **4 条坏档可达的缺陷**：历世归档 `lives` 的元素未修形（null 让历世履历
  在排序与回照处抛错）、历世同行 `bonds` 的元素未修形（null 让历练「宿缘重逢」分支与
  BondDialog 抛错）、灵兽道历 `petMoments` 从未修形（null 让名号页与修仙录「行年」抛错）、
  坊市价格 `asPrice` 只修形状不修符号（负价 → 买货反而进账 / 寄卖倒扣灵石）。
  另登记 1 条寄卖格号边界、1 条跨档材料「名义套利」误报与此前几组的复述。四条都按
  「旧实现红 → 修根因 → 新实现绿」处理；藏珍九柜那一组**没有新反例**，交付的是坏档态下
  九册装配与全部派生读数的守卫。最小复现与注入记录见下「反例搜猎（第七组）」。
- 第十二批在 `src/core/fuzz/` 再补 3 个 spec（悬赏贡器 / 灵根五行 / 主线计数），
  搜出并修复 **1 条坏档可达的缺陷**：`player.sanitize()` 对 `linggen.roots[*].element`
  只判 string，未登记的五行 id 原样留下，人物页倾向与渡劫预览在渲染/结算时抛错。
  另登记 3 条边界（一键交的换版竞态、坏单 pill 位、满级换板当天多领一条日课），
  以及悬赏定义域、交货原子性、32 节主线逐节可达/发赏守恒/完成态读档幂等等守卫。
  按「旧实现红 → 修根因 → 新实现绿」处理，最小复现与注入记录见下「反例搜猎（第八组）」。
- 第十三批把 F17–F21 / F23–F30 共 **13 条已修缺陷**从固定样例转成种子化属性，
  新增 8 个 spec。fuzz 负责「找得到反例」，这批负责「换随机输入仍成立」：
  每条属性都固定种子、带原始/最小反例与复现命令，旧实现的红点按对应修复提交的
  父版本源码逐条核对（`git show <commit>^`）。F14–F16 / F22 未转，原因见
  「没覆盖的 Bug 与原因」。
- 第十四批在 `src/core/fuzz/` 再补 3 个 spec（战斗技能效果 / 装备重铸与封存 / 称号成就），
  搜出并修复 **2 条真实可达的缺陷**：坏档 `quests.titlesOwned` 不是数组时，
  `player.sanitize()` 在其它 store 修形之前直接读它——字符串被当子串凭据（未拥有的
  称号照吃加成），对象 / null 则抛错并让整条修形链中断；战斗技能的 `bleed` / `shield` /
  `drain` 三种附加效果只结算不落战报（伤害凭空出现、护盾与治疗不可见）。另登记
  1 条边界 B20：重铸计入 `upgrades`，而成就 / 主线 / 日课把它写成「强化装备」。
  两条都按「旧实现红 → 修根因 → 新实现绿」处理，故障注入与范围见
  「反例搜猎（第九组）」。
- 第十五批在 `src/core/fuzz/` 再补 3 个 spec（转世道果逆旅契 / 闭关顿悟 /
  平台生命周期暂停顺延），搜出并修复 **1 条坏档可达的缺陷**：`reincarnation.trial`
  从未修形 —— 认不得的契 id 被当成「已签」，`canSignLifeTrial()` 全 false 而
  `activeLifeTrial()` 又认不得，道果的第一出口整世锁死、界面同屏「可补契」+ 按钮禁用。
  另登记 2 条边界：B21 离线出关不掷顿悟（界面文案已限定「在线出关时」，结算未改）、
  B22 挂着确认框切后台会让「时间停止」而产出也停。故障注入与范围见
  「反例搜猎（第十组）」。
- 第十六批在 `src/core/fuzz/` 再补 3 个 spec（事件选项与后果 / 道途规则 /
  神界规则与虚界），搜出并修复 **5 条缺陷**：`ev_zaohualu_tou` 声明灵石门槛却无扣款、
  且 hint 永不显示（神品灵兽白拿）；长生道卡面承诺「护盾效率 +50%」而 `healMult`
  只乘治疗；程序化虚界把同一个 `maxRounds` 印成 30 与 32 两个值；坏档道痕 `replay`
  形状不全让「忆战」抛错；坏档虚界 `voidWorld` 只判 object 让天界页渲染 / 预估抛错。
  另登记 1 条边界（B23：两条乘算变数的原文各自为真，合并后的总倍率不在文案里）。
  五条都先按旧实现复现红、再修最小根因、再跑绿；故障注入与范围见
  「反例搜猎（第十一组）」。
- 第十七批在 `src/core/fuzz/` 再补 3 个 spec（战斗奖励期望 / 丹方与批量服丹 /
  设置与导航），搜出并修复 **3 条缺陷**：装备期望漏「双倍战利」多抽的一次
  （福缘 build 的「约 N 场一件」把装备密度低估 8%~49%）；禁丹逆旅契下批量服丹
  报「丹药不足」而单服报禁令（把玩家引向买来也不能用的丹）；`settings.sanitize()`
  漏 5 个布尔字段（坏档里字符串 `"off"` 让设置页同屏「俱静」与「开 · 50」，
  并让 `privacyAccepted` 的 truthy 值绕过隐私门槛）。另登记 3 条边界
  （B24：首领口径的 `isBoss` 参数未被读；B25：当场折尘的装备仍计「拾获」；
  B26：批量入口把 `count ≤ 1` 当 1 次）与 4 条误报排除。三条都先按旧实现复现红、
  再修最小根因、再跑绿；故障注入与范围见「反例搜猎（第十二组）」。
- 第十九批在 `src/core/fuzz/` 再补 3 个 spec（启动归来结算顺序 / 弟子出发境界 /
  灵脉与洞府读形），搜出并修复 **4 条坏档可达的缺陷**：`App.vue` 的「归来一拍」
  （`settleReturn`）排在 `engine.start()` 之前 —— 损坏但可解析的存档
  （导入门槛只查 player/game 是 object）在 `market.consign` / `bounty.orders` /
  `apprentice.apprentices` 为 null 时让结算抛错，打断 onMounted 使引擎永不启动
  （修形、离线结算与心跳全部停摆）；弟子任务的 `rewardMajor` 未夹回境界域
  （`1e9` → 一趟冒险灵石 `{m:2.49,e:278753601}`、`toNum()` 为 Infinity）；
  灵脉 `veinMain` 从不修形（未知 id 让洞府页 `veinDef(...).name` 渲染期抛错）；
  `frac` 负零头未修形（灵田全天零产出）。另把 `frac` 的合法域收成 `[0,1)`
  （`accrue` 的余数域）：旧判据里 `wudao:3` 被当作合法零头保留，会让下一次产出
  白送 3 点，已按小数部分修形并同步那条旧断言。四条都按「旧实现红 → 修根因 →
  新实现绿」处理；故障注入与范围见「反例搜猎（第十三组）」。
- 第二十批在 `src/core/fuzz/` 再补 1 个 spec（启动修形链 / 秘境仇敌快照 / 逐站兜底），
  搜出并修复 **1 条坏档可达的缺陷（两个消费面）**：`player.secretRealm.foe` 的修形
  只判 `foe !== undefined` 与 `"maxHp" in foe` —— `foe: null` / 数字 / 字符串在 `in`
  运算符上直接抛 TypeError，而 player 是 `sanitizeOfflineInputs()` 的第一站，一处抛错
  让后面 16 个 store 全部不修形、同一 try 里的 `settleOffline()` 一并跳过（实测离线
  2h 修为 +0，且 `lastActiveAt` 已被推平，这段收益永久丢失）；F42 的坏形状
  （`market.consign:null`）随之仍能让 `settleReturn` 抛错、再次打断 onMounted。
  同一条守卫的另两个形状过检被留下：`attack/maxHp/defense` 为 null 的 foe 让历练页
  秘境卡预览渲染期抛错，空 GNum（`{}`）的 foe 让预览与实战都白判胜。修法两处：
  `stores/player.ts` 的 `foeShapeOk`（name / attack / defense / maxHp / speed /
  skills / mods 全成形才留，否则 `undefined` —— 秘境预览已有「莫测」占位、实战会现掷），
  以及 `core/offline.ts` 把 17 站修形改成**逐站 try/catch**、链尾经诊断通道统一报一次。
  按「旧实现红 → 修根因 → 新实现绿」处理；故障注入与范围见「反例搜猎（第十四组）」。
- 第二十一批在 `src/core/fuzz/` 再补 1 个 spec（启动链隔离之后 / 导入两入口 /
  只读页 / 可见性），搜出并修复 **2 条缺陷**：`settleReturn` 在 `App.vue` 的
  onMounted 里没有兜底 —— F46 的逐站隔离允许"半修形档"继续，而 market / bounty /
  apprentice 任一站的 sanitize 抛错会让 `settleReturn` 在同一个回调里抛 TypeError、
  打断 engine.start 之后的浮层 / 监听 / PWA（F42 症状复发）；导入两入口对
  `game:null` 结论相反 —— 设置页的 `inspectImportText` 判关键分片缺失并禁用，
  欢迎页却直调 `importSaveText` 报「导入成功」，重载后 `started=false` 停在欢迎页，
  导入的角色不可达（再建号还会覆盖它），且本作自己就能导出这样一份 `skipped:[]`
  的「完整」备份。另登记 5 条边界：**B34** 只读页整条修形链不跑、**B35** 启动隔离
  的坏分片不进导出 `skipped`（这两条已在第二十二批修掉）、**B36** 逐站隔离不覆盖
  结算消费者（任一结算消费站 sanitize 失败仍会连坐本次离线收益；当前 17 站无自然
  触发，由故障注入复现）、
  **B37** 可见性/卸载的盖章不同批落盘、**B38** `game:{}` 这类「对象但没有
  started」的坏档两个入口都接受、导入后仍停在欢迎页（F49 门槛只看 typeof 的残留）。
  两条都先按旧实现复现红、再修最小根因、再跑绿；故障注入与范围见
  「反例搜猎（第十五组）」。
- 第二十三批在 `src/core/fuzz/` 再补 3 个 spec（浮层栈与 Esc / 分册路由状态 /
  单写者席位），搜出并修复 **2 条缺陷**：`useRouteTab` 的离屏页回写会覆盖目的页
  的 `?tab=`（来源页停在非默认分册时，玄枢图 / Apex 的「去试炼」会静默落在
  「道途」）；BaseModal 的模块级 Esc 监听不判输入法组字（取消组字会关浮层、丢草稿，
  而同一个搜索框的回车 / 方向键早已让给输入法）。另登记 3 条边界：**B39** 坏值
  `?tab=` 在选中册已是默认册时留在地址栏不改写、**B40** 安卓返回键对「不可关顶层」
  仍继续走退出确认（与栈文档「挡住这一下返回」不一致，需真机验证）、**B41**
  迟到的只读翻转只封写盘，引擎与「席位空出」探测不跟随。两条都先按旧实现复现红、
  再修最小根因、再跑绿；故障注入与范围见「反例搜猎（第十六组）」。
- 第二十四批在 `src/core/fuzz/` 再补 3 个 spec（法宝与器魂 / 装备共鸣与词条 /
  天劫与宿慧），搜出并修复 **4 条缺陷**：器魂元素只修 `uid`，缺 `grade` 让
  `soulGradeDef` 取到 undefined（器魂页与天界属性抛错）；法宝 `level` 未修形且重复
  `defId` 不修，NaN 读数与同一件法宝白拿两份被动；共鸣详情页的件数只投影「已激活的套」，
  只戴一件时把「1/2」读成「0/2」；濒危减伤按波前水位触发，多 2% 护持可把可渡翻成坠劫。
  另登记 2 条边界：**B42** 坏档法宝件数超过当前席位时修形层不截断（正常游玩不可达）、
  **B43** `traceTribulation.minHp` 不是跨坠劫波次可比的优劣量。四条都先按旧实现复现红、
  再修最小根因、再跑绿；故障注入与范围见「反例搜猎（第十七组）」。
- 第二十五批把 F50–F55 六条已修缺陷从固定样例转成种子化属性，新增 6 个 spec：
  离场页不回写目的页分册、输入法组字中的 Esc 不关浮层、器魂元素修形、法宝等级与
  去重、共鸣件数与激活同源、濒危减伤跨阈值拆分。交互类（F50/F51）用参考模型 +
  同步 flush 垫片把状态机摊开，坏档类（F52/F53）核「可消费 / 不补造 / 幂等」，
  同源类（F53/F54）与公式类（F55）从产品公开口径现算期望值。六条都固定种子、带
  shrink 与反空转断言；旧实现红点按 `bd6d4150^` / `489c1624^` 的父版本源码逐条核对
  （共享工作区有并行任务，未做产品源码注入）。见「第二十五批：反例搜猎缺陷属性化」。
- 第二十六批在 `src/core/fuzz/` 再补 3 个 spec（装备方案 / 战斗成长状态 / 法宝方案），
  搜出并修复 **2 条坏档可达的缺陷**：套用构筑这条写入通路绕过了席位纪律 —— 主修被写进
  辅修席（同一门功法词条双计）、同一件法宝在佩戴表里重复（被动双计）；buff 的 `endsAt`
  是数字字符串或 `Infinity` 时过修形，变成永不结束的增益。另登记 2 条边界
  （**B44** 换位计划在含假值名单上的下标错位、**B45** `buffStackCount` 的 NaN 传播，
  两条都不可达）。两条都先按旧实现复现红、再修最小根因、再跑绿；故障注入与范围见
  「反例搜猎（第十八组）」。
- 第二十七批在 `src/core/fuzz/` 再补 3 个 spec（主线/成就跨档与发赏差量 /
  宗门与道侣意图 / 战斗状态结算），搜出并修复 **2 条缺陷**：F58 阵亡不是终局 ——
  被反击打死的一侧仍能追击/连击，吸血与技能 `drain` 会把 0 血救回，实测可
  「先死再追击→吸血复活→判胜」；F59 道侣意图的修形只验 `sparks`/`wish` 两项，
  `responses:null` 过检后 `willSpeak` 的 `.filter` 在每场历练后抛 TypeError。
  另登记 1 条数据↔结算不一致（**F60** 七位 Boss 的变阵 `shieldOnStart` 是死字段）
  与 3 条边界（**B46** 同回合两次震慑只丢一手且多一条 proc 行、**B47**
  `achievedTiers` 不夹档位、**B48** 门庭坏档重复 `uid`，已在第三十六批按 B73 收紧）。
  两条都先按旧实现复现红、
  再修最小根因、再跑绿；故障注入与范围见「反例搜猎（第十九组）」。
- 第二十八批在 `src/core/fuzz/` 再补 3 个 spec（功法修习与席位 / 建筑升级与离线产出 /
  法宝祭炼与共鸣），搜出并修复 **2 条缺陷**：读档修形的辅修席只查「已学 / 去重 / 主辅
  同 id」，不查门类 —— 坏档把主修类功法写进辅修席，`gongfaMods` 白给一份（乃至 34 份）
  词条，满级分支也一并生效；反向「辅修类占主修席」则让界面盖「主修」印而写入口又拒绝
  挪回辅修席（F61）。审计模型 `economySim` 把**境界序号**当**品质序**传给「练满一件
  法宝」的公式，m9 起越过品质表（rank 0..8）—— m20 报 4745 悟道点/件，而真实可达的
  神品全价只有 2307（高估 2.06×）（F62）。另登记 1 条浮点边界：离线一次性 accrue 与
  在线逐拍 accrue 的整数件数可差 1，第 3601 拍补回、24 小时口径仍差 1（B50）。两条都
  先按旧实现复现红、再修最小根因、再跑绿；故障注入与范围见「反例搜猎（第二十组）」。
- 第二十九批把第二十六–二十八批搜出的 F56–F62 六条已修缺陷从固定样例转成种子化属性，
  新增 6 个 spec：构筑席位去重（套用构筑与读档两侧）、buff 的 endsAt 必须是有限数字、
  阵亡即终局、道侣坏 intent 整块作废、功法席位查门类、法宝审计按品质序封顶。
  坏档类核「可消费 / 不补造 / 幂等」，战斗类核「死侧不再出手 / 不被救回 / 不漏判胜」，
  审计类由公开价目与真实品质表反解对账。六条都固定种子、带 shrink 与反空转断言；
  旧实现红点在 /tmp 的父版本 `git worktree` 里逐条跑红后删除，未改主工作区产品源码。
  见「第二十九批：反例搜猎缺陷属性化（F56–F62）」。F60（Boss 变阵 shieldOnStart 死字段）
  不转：没有外部可观察行为。
- 第三十批在 `src/core/fuzz/` 补 1 个 spec（整档信封坏形状），搜出并修复 **6 条缺陷**：
  `endgame.marks` 只校验 targetId，坏 `buildName` 让 `cultivatorProfile` 抛
  `includes is not a function`、坏 `context.mutatorIds` 让 `markRules` 抛
  `object is not iterable`（F63）；负灵石/负灵气过修形后原样保留、灵气无上界（F64）；
  `lore.studyFrac` 负值让藏经阁永久停摆、1e9 一键喂满丹方（F65）；
  `reincarnation.count=1e308` 折出 Infinity 宿慧（F66）；`trialRecords.bestRounds`
 未修形，下一次通关把 NaN 写进档（F67）；小数 `major/sub` 未取整，`realmDef(0.5)`
 取到 undefined 后 `realmName` / `expReq` / `finalStats` 整片抛错（F68）。
  六条都先复现红、再修根因、再跑绿；故障注入与最小化见「反例搜猎（第二十一组）」。
- 第三十一批在 `src/core/fuzz/` 补 1 个 spec（整档坏数字形状，含 1,200 组属性循环），
  搜出并修复 **2 条缺陷**：`market.sanitize` 用裸 `Number(...)` 转货架/寄卖的件数、
  阶位与品相档 —— 对象形态抛 `TypeError` 让整站修形失败（坏 `count` 原样留下，
  点买时再抛且灵石已扣），`"1e999"` 则修成 `Infinity`（货架显示 ∞、买丹扣钱无货、
  买材料把 Infinity 件写进资源账）（F69）；`dongfu.sanitize` 只夹 `veinPoints` 现有键、
  不重建 VeinId 白名单，整片写成 `{m:1e308,e:1e308}` 时未知键被引擎求和成
  `veinTotal=Infinity`，灵脉投点永久判「容量已尽」（F70）。另登记 5 条只修形状、不修
  语义的边界（B54–B58）。见「第三十一批：整档坏数字形状（F69/F70）」。
- 第三十二批在 `src/core/fuzz/` 补 1 个 spec（整档新形状族，含 2,000 组属性循环），
  搜出并修复 **4 条缺陷**：`player.sanitizeHeritageUses` 的裸 `Number(n)` 被 own
  `{"toString":null}` 打成修形第一站 `TypeError`，player 整站跳过（F71）；
  `loadouts.sanitize` 只查外层，坏的 `subGongfa` 元素 / `equipment` 槽值 / `name`
  让点「切换构筑」时 `applyLoadout` 抛同一错误（F72）；`sanitizeVoidWorld` 只验
  `foes[].name`，半截虚界让天界远征预估/进层在 `shape.skills.map` 抛
  `Cannot read properties of undefined`（F73）；`worldRun.sealedMods` 被 `{...run}`
  原样透传，fate 在途远征下一步经 `runSnap → stackedMods` 抛 ToPrimitive（F74）。
  另登记 1 条边界（B59：忆战快照的非归一 GNum / 超大法宝等级；第三十四批已修）。见
  「第三十二批：整档新形状族（F71–F74）」。
- 第三十四批把前几批只登记、不修的八条坏档边界收进读档修形（B51–B53、B55–B59；
  B54 仍登记）：布尔开关收成严格 boolean、`game.saveVersion` 落整数域、falsy `bond`
  归 null、负 `exp/age` 归 0、`insight` 迁移信号落成一次性标记、`dongfu.frac` 按白名单
  重建、floor 后为 0 的键丢弃、`linggen.growthMult` 夹回合法域、忆战快照 GNum 归一
  并把指数夹进 `[-300,300]`（法宝等级夹回持有表上限）。正常档逐字段不变；每条都配
  「旧实现原样装回」的故障注入。见「第三十四批：坏档边界 B51–B59 收尾」。

```bash
cd /workspace/xian
bun run test -- src/core/property
```

实测输出（两次均通过；此处只摘录文件级结果，时长随并行负载浮动）：

```text
Test Files  61 passed (61)
  Duration  ~4.4s / ~2.1s   （同一目录连续两次；时长随并行负载浮动）
```

类型与风格门槛：

```bash
bun run type-check                         # 0 error
bunx vp lint src/core/property              # 0 warning / 0 error
bunx vp fmt --check src/core/property       # All matched files use the correct format
```

## 装置：固定种子、可收缩、失败信息自带复现线索

`src/test/propertyHarness.ts`（145 行）只做三件事：

1. **生成**：属性名经 FNV-1a 得到基础种子，`mulberry32(seed)` 按固定顺序喂给 `gen`；
   不用 `Math.random`，不读环境变量。相同的属性名 + 相同的运行次数 ⇒ 相同的输入序列。
2. **判别**：`check(input)` 返回 `null` 表示通过，返回字符串表示失败原因；原因里写
   观测值、期望值与业务后果，不只写「不相等」。
3. **收缩**：`shrink` 给出更小的候选，装置反复取第一个仍然失败的候选（最多 128 步）。
   数值字段走 `shrinkNumbers`（0 / 减半 / 减一），数组走 `shrinkArray`（删一半 / 删一个），
   字符串按去尾收缩；没有更小候选时，最小反例就是原始输入。

失败信息统一为：

```text
属性失败:<名字>
种子:<uint32>(mulberry32) · 第 N 次输入
反例:{...}
最小反例:{...}
原因:<业务后果>
复现:cd /workspace/xian && bun run test -- src/core/property
```

固定种子意味着「重跑就能复现同一组输入」，`runs` 调大也不会改变第 N 次失败的输入。
离线/时间类属性只用 `Date.now()` 当锚点，比较的是**真实时长**，不依赖当前是哪一天。

## Bug → 属性映射（旧实现会红的 22 条）

| # | 历史 Bug 与证据 | 属性用例 | 旧实现为什么红 |
| --- | --- | --- | --- |
| 1 | `10729f7b`：收益 ×2.4 只兑现 ×1.06（`docs/development.md:21129`）。`dropEntriesFor` 只让 page/equipment/pill 乘 `rewardMult`，herb/ore 一分不乘 | `src/core/property/dropReward.spec.ts:33` | herb/ore 的倍率之比恒为 1，而 page 随倍率变；三条渠道不同比例 |
| 2 | 同上：×1 → 1.700 材料/场，×4 → 2.200，只有 1.29 倍 | `dropReward.spec.ts:66` | 期望材料比低于「倍率 × 85%」的底；×2.4 时旧实现约 ×1.15 |
| 3 | `6c685381`：弟子升一级而丹退三档（`docs/development.md:21218`）。`pickSeekPill` 用 `(level*7)%len` 在池长上绕回 | `apprenticeSeek.spec.ts:48` | 境 10 下 Lv13 真仙丹（minRealm 9）→ Lv14 定心丹（minRealm 4）；20 级里 8 级品阶退步 |
| 4 | 同上：等级应当只抬品阶与境界门 | `apprenticeSeek.spec.ts:71` | 同一次绕回让 minRealm 也下降；旧实现 Lv13→Lv14 从 9 掉到 4 |
| 5 | `caeb4d22`：同一秘境越往后越便宜（`docs/development.md:23508`）。灵石按 `stoneByTier` 指数放大，道源却是常数 | `secretRealmCost.spec.ts:33` | 层级变高时旧实现的道源代价不变，属性要求严格变贵 |
| 6 | 同上：真仙（tier 21）→道祖（tier 32），道源代价纹丝不动 | `secretRealmCost.spec.ts:68` | 最高境/门槛境比值恒为 1，属性要求 `(1,6]` |
| 7 | `fff3dacf`：两味 buff 丹的价钱是旧的（`docs/development.md:27631`）。御风丹境 6 售 70，安神丹境 12 售 150 | `pillLadder.spec.ts:64` | 低于「更低境界最贵 buff 丹」的一半：70×2<216、150×2<660 |
| 8 | `84224b85`：高阶丹反而更弱的三处。护心丹境 1 减伤 15% > 神威丹境 15 的 12%；金刚液境 2 开盾 10% < 罡气散境 1 的 15% | `pillLadder.spec.ts:104` | 同一 buff 词条在更高境界的数值更低；旧数据两处倒挂 |
| 9 | `0445d33b`：找到一味永远炼不出来的丹（`docs/development.md:27016`）。金仙道体丹要炼丹术 11，丹房上限 10 | `pillLadder.spec.ts:137` | 丹方 `alchemyLevel` 超过建筑表 `maxLevel`，从写下的那一刻就是死内容 |
| 10 | `3fe94c24`：装备档位查不到就抛（`docs/development.md:21606`）。旧实现 `?? GEAR_PROFILES[1]` | `auditIdentity.spec.ts:27` | 未知 id 不抛错，审计三档出同一组数；属性要求抛错并列出全部真实 id |
| 11 | `ab13f8d2`：39.2% 的凡界世界名标错规则（`docs/development.md:1971`）。`MUTATOR_THEMES[ruleId] ?? "survival"` | `auditIdentity.spec.ts:66` | 未登记变数被判成求生主题，世界名出现「生机断绝」；属性要求 theme/themeName 为 null 且不含任何主题意象 |
| 12 | 同上：17 条变数里 7 条没登记，240 座凡界里 94 座落进 survival | `auditIdentity.spec.ts:92` | 已登记变数按主题表逐条核对时，那 7 条的名字/摘要里没有实际主题词 |
| 13 | `0b9ff2eb`：四条天时永远抽不到（`docs/development.md:18756`）。权重按旧池子 5 条写死 `*4`、`min(3,·)` | `weatherTribulation.spec.ts:32` | 2000 个游戏日只出现 5 种；罡风/凝霜/霞光/天朗各 0 次 |
| 14 | `0b9ff2eb`：劫型只认天时 id 首字母（`docs/development.md:18789`）。`lingyu/leiming` 等三对逐位相同 | `weatherTribulation.spec.ts:76` | 三对同首字母天时在 0~20 境给出完全相同的劫型，天时这条维度被削掉一截 |
| 15 | `85857b50`：导入确认框给必败的「用这份替换」。`inspectImportText` 只查 version/exportedAt，导入还查本作标识与关键分片 | `saveImport.spec.ts:57` | 别的游戏的档（`game:"other"`）确认框认为可替换，导入校验却拒绝 |
| 16 | `1b033f72`：导入失败不许留下混合档。旧 `applyImportPayload` 忽略 `clearAllSave()` 的 false，继续逐片盖写 | `saveImport.spec.ts:105` | `removeItem` 静默失效时旧分片没删、新分片照样写入，导入还回报成功 |
| 17 | `cc591131`：结算即盖章。盖章原本是调用方责任，忘盖就同一段时间算两遍 | `offlineTime.spec.ts:58` | 同一 `now` 连调两次，旧实现第二次仍发一份修为/灵石/材料 |
| 18 | `50d33720`：修为与灵气不限时入账（旧口径按洞府上限 + 0.9 折扣） | `offlineTime.spec.ts:86` | 挂 10~200 小时，旧实现只按 `min(dt, cap) × 0.9` 给修为，增量低于 `cultPerSec × 真实秒` |
| 19 | `d2d85735`：售/交灵草改跨档汇总。旧路只认 `herbs[herbGradeOfMajor]`，升级后旧品阶草「库存有却卖不了」 | `marketHerbs.spec.ts:40` | 五档合计 ≥12 但当前档不够时，旧实现拒绝成交；新属性要求成交并低档→高档扣 |
| 20 | `ad9d3569`：忆战/重写/试炼改确定性种子。旧实现喂共享全局 rng，同一场连打两次会漂 | `determinism.spec.ts:70` | 第二局接着用被推进过的全局流，胜负/胜场/回合与第一局不同 |
| 21 | `c1a54d1f`：`sampleWinRate` 取样数超表长越界。`table[Math.min(samples, wins)]` 在 samples≥4 且全胜时取到 undefined | `realmCombatBoundary.spec.ts:52` | 旧实现返回 NaN，顺着离线收益/远征结算一路传出 |
| 22 | `46fe12d1`：到了大道尽头就别说还有下一境。`realmDef(major+1)` 与 `SUB_NAMES[sub]` 两头 `Math.min` 静默回绕 | `realmCombatBoundary.spec.ts:81` | 末境圆满的 `targetLabel` 非空（「混沌道祖·一层」），而 `ready=false`；属性要求 null |

## 第二轮：15 个历史缺陷（11 个 spec）

本批优先补此前没有碰过的类别：事件效果与灵兽池、装备共鸣、成就品质、称号拥有权、
坊市换代、天道契约、挑战书扣费、战斗组合技与闪避/先手边界。每条都先用提交 diff
还原旧实现、确认属性当场红（见下「故障注入验证」），再恢复当前实现跑绿。

| # | 历史 Bug 与证据 | 属性用例 | 旧实现为什么红 |
| --- | --- | --- | --- |
| 23 | `01692e39`：品质成就读的是「此刻背包最高的那件」；分解掉神品后进度从 8/8 掉回 0/8，已解锁成就与进度条同屏打脸 | `achievementQualityPeak.spec.ts:56` | 旧读法等价于 `highestOf(当前背包)`；拾得 6 档、分解后再读只剩低档，读数回落 |
| 24 | `1604bb4d`：事件随机赠灵兽只排除仙/神品，境 0 与境 20 同一个池子；天品占 24%，入门就能白捡 | `eventGiftPool.spec.ts:28` | 旧池在境界 2 就含 `profound` 档（摇光鹿），超过 `spirit.rank + floor(major/3)` 的上限 |
| 25 | `92a0d159`：赤炎火域（境界 2）唯一的 fire 专属机缘写着 `minRealm: 3`，按境界带过滤后一条都抽不到；标签池里有 1 条，所有旧判据仍绿 | `eventGiftPool.spec.ts:85` | 带内可用机缘为 0，而判据只问「标签池里有没有」，不问「够不够得着」 |
| 26 | `eeed3858`：鲲鹏被同品阶的海蜃鲸在历练/际遇/闪避每个词条上压过；玄冥玄武被镇岳尊逐条压过。灵兽位只有一个，弱势那只没有存在理由 | `petLadderBalance.spec.ts:33` | 同品阶内「a 覆盖 b 的全部词条且逐条 ≥、至少一条 >」成立，属性逐个点名 |
| 27 | `daf13c61`：五套共鸣只挂两个 hook —— 铁壁=神铠（保命）、星斗=仙甲=混沌（开战盾）；后期凑齐一套拿到的和早期一样 | `equipResonance.spec.ts:63` | 3 套共用 `astral`、2 套共用 `ironwall`；且 `setHookMods` 对 astral 三套产出同一签名 |
| 28 | `115ecd3f`：288 个装备模板里 4 件 tier 5/6/13 的高阶装没有 `fixedMods`，描述许诺「坚韧异常」「压得住心神」，面板只有基础属性 | `equipResonance.spec.ts:139` | `tier >= 5` 且 `fixedMods` 为空，属性列出妖筋护腕等四件 |
| 29 | `51c89511`：胜局归因里七处 `styleHints` 填了 `cangfeng`，而它从来不是六个流派之一；没炸只因胜局 `directions` 恒为 `[]` | `battleAnalysisHints.spec.ts:47` | 随机战报的 finding 里出现 `cangfeng`，无法在 `BUILD_STYLES` 解析 |
| 30 | `0f235eed`：玄罡反震只在 `isZero(target.shield)`（护盾恰好被打光）时触发；罡盾流一层盾打光不再生，盾破往往就是败局已定，五界增益 0/0/0/-3/-13 | `combatComboRules.spec.ts:55` | 盾从未被打穿、却吸收了伤害的战斗里，一次「玄罡反震」都没有 |
| 31 | `d6f62d55`：锋连诀的触发条件含 `selfPct > 0.9`，挨超过一成伤害就永远触发不了；文案说的「满血追击」描述的正是这条几乎不可能发生的旧机制 | `combatComboRules.spec.ts:115` | 第一次会心发生在气血 69.5%、对手仍存活时，没有接上锋连诀 |
| 32 | `08dbce3f`：同一个闪避概念两处各算一遍 —— 宿主 `Math.max(0, …)` 无上限，库侧封顶 0.95；堆闪避在宿主侧等于无敌 | `combatDodgeAndSpeed.spec.ts:56` | 闪避堆到 500%、敌方命中 0 时，敌方出手全部落空、`hitsLanded === 0` |
| 33 | `86a30bc7`：先手判定写的是 `pSpeed = 1 + modOf(mods,"speed")`、`eSpeed = eEff.speed`；敌人身上的 speed 词条（追风契「敌方速度 +20%」）从未生效 | `combatDodgeAndSpeed.spec.ts:117` | 玩家词条低于敌方时仍判玩家先手；敌方速度读数恒为基础值 1 |
| 34 | `86a30bc7` + `db1c5bf2`：断源契 `rules: { shieldCapRatio: 0.5 }` 与引擎兜底 0.5 恒等，30 组战报差异 0；另四份契写 `rules: {}`，让「每份契都是纯逆境」的判据恒真空转 | `pactRules.spec.ts:66` | 带 rules 的契约按语义合并后与兜底完全相同，玩家仍按倍率付道源 |
| 35 | `63858bce`：货架按 `idx` 认货，跨换货窗口的瞬间点「购买」会扣旧价、成交同号新货；灵石照扣、品相与标价全对不上 | `marketExpiry.spec.ts:41` | 旧 `buy` 返回 `ok` 并扣灵石，而屏幕上的那格旧货没卖出去 |
| 36 | `9a66cf15`：`titleMods` 把佩戴中称号的 mods 并进面板却不查拥有权，名号页又锁死没有「卸下」；坏档/越权直写可永久戴着未获得的真实称号 | `titleOwnership.spec.ts:30` | 未拥有的 `ti_dacheng` 在 `sanitize()` 后仍戴着 |
| 37 | `f830ee85`：`undertakeChallenge` 先扣 15 道源再校验 `worldId`，非法世界静默扣费、无结算无回滚 | `challengeFeeOrder.spec.ts:38` | 非法世界返回 null，但道源少了 15 |

### 故障注入验证（第二轮）

每条都改回旧实现跑一次、确认属性点名反例，然后用 `git checkout -- <文件>` 恢复。
下表是注入点与属性当场报出的反例（全部已恢复，`git status` 对这些产品文件为空）。

| 注入的旧行为 | 属性当场报出 |
| --- | --- |
| 撤掉宿主闪避的 `Math.min(0.95, …)` | 敌方出手全部落空（`hitsLanded === 0`） |
| 先手改回 `1 + modOf(…)` / `eEff.speed` | 玩家词条低于敌方却仍先手 |
| 玄罡触发改回 `isZero(target.shield)` | 盾吸收 3230、容量 516366，零次反震 |
| 锋连诀加回 `selfPct > 0.9` | 69.5% 气血会心、对手 99% 存活，没有锋连诀 |
| 删掉 `buy` 的 `expired` 守卫 | 跨窗口购买返回 `ok` |
| 删掉 `sanitize` 的「未拥有称号清理」 | `ti_dacheng` 仍戴着 |
| 把世界校验挪到扣费之后 | 非法世界扣 15 道源 |
| 去掉 `randomGiftPets` 的品阶上限 | 境界 2 的池子里出现 `profound` 摇光鹿 |
| 把 `ft_chiyan_huoling` 的 `minRealm` 改回 3 | 赤炎火域（境界 2）零可用机缘 |
| 鲲鹏 mods 改回 25/8/12 | 被海蜃鲸逐条压过 |
| 去掉妖筋护腕的 `fixedMods` | tier 5 的「越用力绷得越紧」只有基础属性 |
| 把仙甲共鸣的 hook 改回 `astral` | astral 共用两套、mods 签名只剩 3 种 |
| 把断源契 rules 改回 `{ shieldCapRatio: 0.5 }` | 与兜底恒等，判据点名 |
| `mergeQualityPeak` 改成只读 current | 拾得第 5 档后读数从 6 回落到 5 |
| 胜局 finding 塞回 `styleHints: ["cangfeng"]` | 「cangfeng」不是真实流派 |

## 第三批：历史 Bug 登记表（30 条新筛；本批后 67 条，第十三批扩到 80 条，第十八批扩到 88 条，第二十五批扩到 94 条，第二十九批扩到 100 条，第三十三批扩到 112 条，第三十八批扩到 118 条，第四十一批扩到 123 条，第四十五批扩到 129 条，第五十批扩到 131 条，第五十五批扩到 132 条）

前两批的 37 条已在上两张映射表里逐条登记，本表不再重复细节。第三批从
`docs/development.md` 的轮次结论与 `git log` 的 fix/修复类提交里**再筛 30 条**
已修、可追溯的历史问题，逐条标出当前的属性覆盖状态。

```text
登记总数        37（前两批，引用） + 30（本表） + 13（第十三批 F17–F21 / F23–F30）
                 + 8（第十八批 F31 / F33 / F34 / F37–F41）
                 + 6（第二十五批 F50–F55）+ 6（第二十九批 F56–F62）
                 + 12（第三十三批 F63–F74）+ 6（第三十八批 F77–F79 / B73–B75）
                 + 5（第四十一批 B77 / B80–B83）
                 + 6（第四十五批 B84–B86 / TL-6a~6c）
                 + 2（第五十批 F83 / F84）= 131
属性目录覆盖    118 = 37（旧实现会红） + 8（本批旧实现会红） + 4（守卫） + 5（第四批收口）
                   + 13（第十三批） + 8（第十八批） + 6（第二十五批） + 6（第二十九批）
                   + 12（第三十三批） + 6（第三十八批） + 5（第四十一批）
                   + 6（第四十五批） + 2（第五十批 F83 / F84）
未属性覆盖      13 = 7（已有非属性判据） + 0（可转未做） + 6（不可转）
```

### 本批新属性覆盖的 8 条（旧实现会红）

| # | 历史 Bug 与证据 | 类别 | 属性用例 | 旧实现为什么红 |
| --- | --- | --- | --- | --- |
| 38 | `fe461c48`：境界 20 抽际遇丹药，37% 拿到灵品及以下；权重缺境界差衰减（`docs/development.md:4564`） | 际遇/丹药 | `economyResidual.spec.ts:70` | 固定种子抽 400 次，旧实现高品阶约 155、低品阶约 245；属性要求高 ≥ 低 |
| 39 | `68d6a510`：掉落丹药 52% 是过时品阶；第 67 轮只改了际遇那条路 | 掉落/丹药 | `economyResidual.spec.ts:96` | 同一串随机数下旧实现高品阶约 177、低品阶约 223；`randomDropPill` 漏了衰减 |
| 40 | `c5814fe4`：悬赏灵草用 `herbBuyPrice` 当价锚，750 石/株，而货架购入约 7 石/株；无限套利 | 悬赏/交货 | `marketResidual.spec.ts:36` | 随机境界 0 每株 750 ≥ 货架 7.20 —— 买草交悬赏净赚 |
| 41 | `423619cc`：面壁破执只有一档报酬，任何剩余时长都是正收益，「按钮没有判断」（`docs/development.md:20061`） | 闭关/顿悟 | `cultivationResidual.spec.ts:37` | 剩余 12.5% 时旧实现仍给强档「道心通明」，而契约要求深执给「静心凝神」 |
| 42 | `f830ee85`：试炼每次 clear 都发 45/52 道源，入场仅 15，复刷净赚；改为仅首通发赏 | 天界试炼 | `trialResidual.spec.ts:54` | 「绝境试炼」第二次通关旧实现仍报 47 道源赏，属性要求第二次净变化只有 `-entryCost` |
| 43 | `f66fbc7f`：离线单次结算直接读 `finalStats`，已过期 buff 对整段离线全程生效 | 离线结算 | `offlineResidual.spec.ts:44` | 离府 122 秒、buff 已挂 91351 秒：旧实现有 buff 修为 +261.69，无 buff +182.39 |
| 44 | `42ccdb86`：「此世功业」敌手/器谱/破界三条 `full` 写死 `false`，汇总永远到不了 8（`docs/development.md:9453`） | 历世/转世 | `samsaraResidual.spec.ts:28` | 玩家认得 ≥1 种敌手时旧实现 `full=false`，按来源应为 `true` |
| 45 | `7edef765`：坏档里的道号原样印出；`sanitize()` 修了十几个字段，唯独没修 `name`（`docs/design.md:5397`） | 坏档/存档 | `badSaveResidual.spec.ts:39` | 数字/对象/超长串/控制字符进来后旧实现不裁不转，界面把残留物当真名印出去 |

### 本批以守卫覆盖的 4 条（原缺陷在视图/死代码，属性守同一机制的核心不变量）

| # | 历史问题与证据 | 类别 | 守卫用例 | 为什么只能守不能红 |
| --- | --- | --- | --- | --- |
| 46 | `b1e0a119`：悬赏贡器自动取行囊第一件够格兵刃；`claimEquip` 曾是死代码 | 悬赏/交货 | `marketResidual.spec.ts:77` | 原缺陷在视图没有接上点选面板；store 层 `claimEquip` 本来就正确。守卫「只交点选件、缺 uid/不够阶不许成交」 |
| 47 | `c80e0048`：「道果没有任何消费出口」是假的（历世试炼、换世重掷两个出口），而判据只查手写清单（`docs/development.md:16188`） | 转世/道果 | `samsaraResidual.spec.ts:86` | 原问题是静态承诺与清单型判据，已在 `daoFruitOutlets.spec` 反向扫描；本属性守余额花费原子 |
| 48 | `5f5a5a4c`：转世 `nextLinggen ?? rollLinggen(...)` 是二次 roll 的死兜底，正常路径不可达 | 转世/道果 | `samsaraResidual.spec.ts:121` | 死代码在正常路径不执行，行为判据挡不住；本属性守「确认后拿到的一定是预览那枚」 |
| 49 | `2d3b908c`：顿悟冷却那一行把毫秒的 `gameNowSec` 又乘 1000，剩余被夹成 0，v-if 恒假 | 闭关/顿悟 | `cultivationResidual.spec.ts:171` | 原缺陷在 Vue 视图接线；本属性守核心 `enlightenmentCooldownMs` 在任意真实时刻落在 `[0,300000]` |

### 登记表 #50–#67：第四批收口后的状态

| # | 历史 Bug 与证据 | 类别 | 状态与原因 |
| --- | --- | --- | --- |
| 50 | `7419b209`：到顶玩家主线停在 28/32，末四条赏格未发（`docs/development.md:9398`） | 进度/终局 | **已有非属性判据**：`mainChainApex.spec` 已量「一次结算推到 length」 |
| 51 | `ef26fbf6`：秘境「禁疗」把层间 20% 回血一起否掉（`docs/development.md:21738`） | 秘境/文案 | **已有非属性判据**：`secretRealmHealScope.spec` 守语义 |
| 52 | `609f6cdc`：同行帖一个 `v-else` 装四种处境，历尽后仍承诺「新的相遇会自己找上来」（`docs/development.md:21021`） | 道侣/文案 | **已有非属性判据**：`bondQuiet.spec` 十档分支 |
| 53 | `7a66ee18`：六个流派预估共用一条随机流，列表位置影响运气（`docs/development.md:2388`） | 远征/预估 | **已有非属性判据**：`expedition.spec` 源码层（必须 `rngFor`）+ 行为层；公开输出只有聚合 `viableStyles`，单流派判定不可观察 |
| 54 | `9fc6ac39`：天时兜底把「池名写错/条 id 认不出」伪装成清和（`docs/development.md:21673`） | 天时 | **已有非属性判据**：`weatherPoolCoverage.spec`；运行期数据合法，属性无法触发配置错误 |
| 55 | `36fef368`：十道试炼九道奖励同一个数，难度与回报不同向（`docs/development.md:4362`） | 试炼/平衡 | **已有非属性判据**：`celestialCaliber.spec` 已按难度排序验奖励不回落 |
| 56 | `76e178d2`：越难的天界给得越少，奖励未随层级递增（`docs/development.md:5950`） | 天界/平衡 | **已有非属性判据**：`celestialReward.spec` |
| 57 | `4ddd95d3`：先扣悟道点、再摇卦，那条 throw 一旦真抛，钱白扣（`docs/development.md:14308`） | 卦象/原子性 | **属性覆盖（第四批）**：`divinationAtomic.spec.ts`。诚实随机源走不到那条 throw，但 `askDivination(rand)` 的 `RandomService` 是公开参数，注入一个 `chance()` 抛错的实现即可从行为层守原子性；旧顺序在异常抛出时余额已少 `DIVINATION_COST` |
| 58 | `06e11663`：离线残页/装备掉落漏乘模式倍率，与在线 `afterWin` 不同源 | 离线/掉落 | **属性覆盖（第四批）**：`offlineRewardFactors.spec.ts` ①。每胜场残页与装备件数必须按 `modeDef.rewardMult` 与寻常游历成比例；旧实现三档相同 |
| 59 | `67168cd3`：区域资源偏向只对离线首领生效，普通战没进 | 离线/世界偏向 | **属性覆盖（第四批）**：`offlineRewardFactors.spec.ts` ②。换偏向、同一随机流：对应渠道必须变多（非丹药档另要求其余四个渠道一分不动）；旧实现五个渠道全不动 |
| 60 | `84f9fdf5`：终局五天规则两个方向都对不上（`docs/development.md:23650`） | 天界/规则 | **属性覆盖（第四批）**：`celestialRuleParity.spec.ts`。按「世界 × 文案行」「世界 × 顶层规则键」抽样：至少一条带数、文案里的数实现里找得到、顶层键必须被文案提到；旧万刃天/旧无相天全是形容，当场红 |
| 61 | `a4c2ef3c`：引擎掷槽位会掷到「一件模板都没有」的空槽位 | 引擎/掉落 | **属性覆盖（第四批）**：`engineSlotRoll.spec.ts`。引擎公开装配接口收任意 `slots`/`templates`，给一份「部分槽位没有模板」的合法配置即可；旧实现从全部槽位里掷，掷中空槽就抛 |
| 62 | `bda28fe1`：`LifeRecord.bond` 注释写着「本世关系结局」，实际既没写过也没读过（`docs/development.md:22895`） | 转世/死字段 | **不可转**：删除死字段，没有可观察行为；已有 `typeFieldCoverage.spec` |
| 63 | `1852aa9e`：「不可逆的人生选择」标着尚无宿主，而逆旅契早就做了（`docs/development.md:16388`） | 数据/元数据 | **不可转**：登记位与实现的元数据，无外部行为 |
| 64 | `f76c8dcb`：轮回台账三档相加 40，而副题写「36 项」（`docs/design.md:4923`） | 显示/文案 | **不可转**：视图取数文案；已有浏览器门量渲染后的数 |
| 65 | `9f535970`：建筑卡的「现 / 将」来自两个不同的集合（`docs/development.md:9074`） | 显示/洞府 | **不可转**：视图拼装错误，核心侧两组数各自正确 |
| 66 | `dcd91c8f`：只读页仍跑「归来结算」，加的钱永远进不了档 | 视图/生命周期 | **不可转**：`saveReader` 的页面级短路，属于视图生命周期 |
| 67 | `1ffcddfd`：「去服药」点进去是装备页，链接只送到书的封面（`docs/development.md:10284`） | 路由/接线 | **不可转**：路由落点接线，核心无出口 |

### 第四批：5 条登记项「可转未做」的落点

这 5 条原先都判「可转、本批未做」。逐条核下来**全部可转**，各自的入口与判定口径如下
（不写用例条数，文件级落点见末尾统计表）。

| # | 属性文件 | 输入与判定 | 旧实现为什么红 |
| --- | --- | --- | --- |
| 57 | `divinationAtomic.spec.ts` | 任意起始悟道点 × 第 1~18 次 `chance` 调用中的某个抛错点。抛错 ⇒ 余额不变、无卦在身、异常照常上抛；不抛错 ⇒ 恰好扣 `DIVINATION_COST`、卦在身。悟道点不足时早退不许扣钱 | 旧顺序先 `spendSmall` 再 `drawHexagram`，异常抛出时余额已少 2 点。诚实随机源走不到那条断言（`castLines` 必成六爻），但 `RandomService` 是公开参数，注入一个 `chance()` 抛错的实现即可从行为层触发 —— 这比源码层「两行 indexOf 谁在前」更贴近契约 |
| 58 | `offlineRewardFactors.spec.ts` ① | 固定种子、玩家、世界与时长，只换模式：残页与装备件数的「每胜场产出」必须按 `modeDef.rewardMult` 与寻常游历成比例。容差只留两次 `Math.round` 的取整噪声；装备件数从归来卷轴的「另有 N 件寻常之物」反推（`6 + N`），绕开 6 件实发上限 | 旧实现残页写死 `wins * 0.15`、装备漏乘 `modeDef.rewardMult`，三档的每胜场产出完全相同（1.0 倍而非 1.4/1.9/2.4 倍） |
| 59 | `offlineRewardFactors.spec.ts` ② | 同一随机流下只换本世偏向：对应渠道必须变多，且不超过单次 `+15%` 的上界；其余四个渠道一分不动。丹药档因「丹药条数改变会改变后续随机流消耗」只守「真的变多」，跨渠道隔离交给其余四档 | 旧实现只把偏向接进 `afterWin`，离线普通战按期望整段结算时一条都没乘 —— 五个渠道的增量全是 0 |
| 60 | `celestialRuleParity.spec.ts` | 按「世界 × 文案行」「世界 × 顶层规则键」抽样：每个世界至少一条带数；文案里的每个数都能在 `rules`/`foes` 找到同一个（容差 1、比例与百分数互认、减量写法认 1-n）；`rules` 的顶层标量键至少被一条文案提到。跑完断言五天、每条文案、每个键都被扫到 | 旧万刃天三条文案全是形容（「受击反制收益极高」在 `rules` 里什么都没有），旧无相天三条也没提 `enemyExtraMods.critRate`；两条都红在「至少一条带数」 |
| 61 | `engineSlotRoll.spec.ts` | 用引擎公开的 `createEquipmentSystem(config)`，给任意合法的「部分槽位没有模板」配置，连续 `generate` 不许抛、只出有内容槽位的模板；全空时错误信息必须说清「层级 N 没有任何可掉落的模板」；`opts.slot` 点名空槽位必须报错并指名道姓 | 旧实现从全部可掉落槽位里掷，掷中空槽位就抛 `层级 N 的槽位 X 没有任何模板`。缺陷跨包，但公开配置入口就是夹具入口，不需要改引擎源码 |

第四批的夹具口径（都写在各 spec 文件头）：

- `divinationAtomic`：不伪造卦象，只把公开的 `RandomService` 换成一个在指定调用点抛错的实现；
  测的是「失败时资源与状态不许落一半」，仍保留既有 `divinationCost.spec` 的源码顺序判据。
- `offlineRewardFactors`：每次运行 `resetPinia()`，在 `try/finally` 里把全局单例 `rng.rand`
  换成固定种子 `mulberry32`，结束后无条件还原；世界用一份最小 `mortalWorld`
  （青云山麓、`eventTags: []`），离线际遇回落到四条默认通用际遇，不给残页，
  故「残页 = wins × 0.18 × 模式倍率」这条差分不被际遇收益淹没。
- `celestialRuleParity`：静态数据无法「造输入」，故随机的是遍历顺序；末尾的反空转
  断言保证五天、每条文案、每个顶层键都真的被扫到，而不是靠抽样碰巧绿。
- `engineSlotRoll`：`wanxiang-engine` 在开发配置里按包名指到 `packages/engine/src`，
  属公开依赖而不是被测宿主的私有实现；连第三参数 `newUid` 也固定，实例 uid 不掺 `Math.random`。

### 故障注入验证（第三批）

每条新属性都临时改回旧实现跑一次、确认属性点名反例，随后 `git checkout -- <产品文件>`
恢复；下表是注入点与属性当场报出的反例。恢复后产品源码 `git diff` 为空。

| 注入的旧行为 | 属性当场报出 |
| --- | --- |
| `faceWallRewardFor` 改回恒定强档 | 剩余 355.1/2851.1 秒（12.5%）该给 `enlighten_cult`，实际给了 `enlighten_cult_strong` |
| `challengeTrial` 的 `firstClear` 恒 `true` | 「绝境试炼」已破过，第二次通关仍报 47 道源赏 |
| `randomEventPill` 去掉境界差衰减 | 境界 20 抽 400 次：高品阶 155、低品阶 245 |
| `randomDropPill` 去掉境界差衰减 | 境界 20 掉 400 次：高品阶 177、低品阶 223 |
| 悬赏灵草改回 `herbBuyPrice` 基准（750 石/株） | 境界 0：每株 750.00 ≥ 货架购入 7.20 |
| `settleOffline` 去掉 `pruneBuffs(nowMs)` | 离府 122 秒、buff 已挂 91351 秒：有 buff +261.69、无 buff +182.39 |
| 功业三条改回 `full: false` | 功业「敌手」`full=false`，按来源应为 `true` |
| `sanitize()` 去掉道号规整 | 控制字符（`"\t\n "`）进来后，道号仍是空白而不是默认道号 |

### 故障注入验证（第四批）

与第三批同一流程：临时把产品改回旧行为跑一次、确认属性点名反例，随后
`git checkout -- <文件>` 恢复；下表是注入点与当场报出的反例。恢复后这四个产品路径的
`git status --short` 为空。

| 注入的旧行为 | 属性当场报出 |
| --- | --- |
| `divinationService` 把 `spendSmall` 换回 `drawHexagram` 之前 | 最小反例 `{wudao:2, failAt:1}`：摇卦抛错时悟道点被白扣 4 → 2 |
| `offline.ts` 残页去掉 `modeDef.rewardMult`、装备同样去掉 | `deep` 的残页每胜场 0.1797，按 ×1.4 应为 0.2516（差 0.0719 > 取整容差 0.0017） |
| `offline.ts` 普通战五处 `biasChanceMult` 全摘掉 | 偏向「草木丰饶」应让灵草变多，实测没有一笔增量（无偏向 806） |
| `data/endgame.ts` 万刃天文案换回旧三句 | 万刃天 3 条规则一条带数的都没有（抽查「受击反制收益极高」） |
| `data/endgame.ts` 星陨天文案把 +25% 改成 +30% | 星陨天文案里的 30 在 `rules`/`foes` 里找不到同一个数 |
| `packages/engine/src/equipment.ts` 掷槽位改回从全部 `dropSlots` 里掷 | 最小反例 `{mask:1, tier:0, seed:0}`：第 2 次 `generate` 掷到空槽位 `body` 并抛错 |

## 不变量守卫（前两批 8 条；不声称旧实现必红）

这些用例守的是「修复之后仍然必须成立」的口径，或者旧实现本来就没坏、只是没有判据钉住。
它们同样贡献随机/枚举覆盖，但不计入上面的 37 条。第三批的守卫单列在下面。

| 属性 | 用例 | 守什么 |
| --- | --- | --- |
| 掉落表概率有限非负、声明的上限在 `(0,1]` | `dropReward.spec.ts:99` | `ISS-030`（`d26fb7b1`）的钳制口径；原始 `chance` 可大于 `chanceCap`，最终钳制在 `afterWin`，故这里只守表的元数据 |
| 弟子境界门与确定性 | `apprenticeSeek.spec.ts:94` | 任意 (境界,等级) 取到的丹 `minRealm ≤ major`，同输入两次同结果 |
| 秘境代价文案与结算同源 | `secretRealmCost.spec.ts:94` | `entryCostText` 的数必须来自 `entryCostOf`，不许另写一份 |
| 天时确定性与输入敏感 | `weatherTribulation.spec.ts:100` | 同一 (境界,天时) 恒得同一劫型；换天时/境界至少能改变它 |
| 时钟回拨不产出 | `offlineTime.spec.ts:121` | 未来 `lastActiveAt` 返回 null 且不动修为/灵石（`docs/development.md:9624` 记录过这条当时「没被钉住」） |
| 无草可卖不发灵石 | `marketHerbs.spec.ts:112` | 失败路径的底线：不成交就不入账 |
| `seedOf` 确定性 | `determinism.spec.ts:40` | 同一 (目标 id, 世号) 恒同、uint32、不同输入不撞；`ad9d3569` 的地基 |
| 到顶判定与合法边界一致 | `realmCombatBoundary.spec.ts:120` | `atMaxRealm` 只在末境圆满为真，不许 NaN/越界绕过 |

### 第三批新增守卫

这些用例对应登记表 #46–#49 与面壁读数；它们不声称旧实现必红，守的是修复之后
仍必须成立的口径，或原缺陷不在本目录可执行的视图层、只能守同一机制的核心不变量。

| 属性 | 用例 | 守什么 |
| --- | --- | --- |
| 面壁读数三件事同源 | `cultivationResidual.spec.ts:133` | `canFace` / `shortfall` / `reason` 必须由同一个 `cost` 推出；无执念或付不起时不许给可点 |
| 顿悟冷却剩余在物理区间内 | `cultivationResidual.spec.ts:171` | 任意真实 `now` 上剩余落在 `[0,300000]`；`2d3b908c` 的视图单位错误若回到核心算式会破 |
| 试炼预览与真打同源 | `trialResidual.spec.ts:116` | 同一份玩家快照/规则/种子下，预览的 `cleared` / `fightsWon` / `totalRounds` 与真打逐位相同 |
| 悬赏贡器只交点选件 | `marketResidual.spec.ts:77` | 缺 uid 返回 `missing`、不够阶返回 `insufficient`、成交只移除点选的那件；另一件够格兵刃必须留守 |
| 道果花费原子 | `samsaraResidual.spec.ts:86` | 够则精确扣 `spend`，不够则余额一分不动；成功与失败两条路都必须被随机输入走到 |
| 转世所见即所得 | `samsaraResidual.spec.ts:121` | 确认后 `player.linggen` 必须与第二程预览逐字段相同；`5f5a5a4c` 的二次 roll 兜底若真执行会破 |

## 文件统计（只记文件数，不记用例条数）

仓库规范只把 spec **文件数**写进文档：用例条数每次随加删变化，
真实数由 `bun run test:report` 每次自己打出来。当前目录共 **89 个 spec**（19093 行）
与 1 个 145 行的装置。

> 本节只统计 `src/core/property/`。反例搜猎用的 `src/core/fuzz/` 是另一批、
> 另一套输入空间（见下一节），不并入这里的 89 个。

| 文件 | 批次 | 行数 |
| --- | --- | ---: |
| `src/test/propertyHarness.ts` | 装置 | 145 |
| `src/core/property/achievementQualityPeak.spec.ts` | 第二轮 | 125 |
| `src/core/property/apprenticeFinishAtDomainResidual.spec.ts` | 第三十八批 | 167 |
| `src/core/property/apprenticeSeek.spec.ts` | 首批 | 119 |
| `src/core/property/apprenticeUidUniqueResidual.spec.ts` | 第三十八批 | 192 |
| `src/core/property/artifactAuditQualityRankResidual.spec.ts` | 第二十九批 | 210 |
| `src/core/property/artifactLevelDedupeResidual.spec.ts` | 第二十五批 | 346 |
| `src/core/property/auditIdentity.spec.ts` | 首批 | 128 |
| `src/core/property/badSaveHeritageLoadoutResidual.spec.ts` | 第三十三批 | 326 |
| `src/core/property/badSaveMarketVeinResidual.spec.ts` | 第三十三批 | 407 |
| `src/core/property/badSaveMarksResidual.spec.ts` | 第三十三批 | 323 |
| `src/core/property/badSaveProgressResidual.spec.ts` | 第三十三批 | 296 |
| `src/core/property/badSaveResidual.spec.ts` | 第三批 | 75 |
| `src/core/property/badSaveResourcesResidual.spec.ts` | 第三十三批 | 240 |
| `src/core/property/badSaveWorldResidual.spec.ts` | 第三十三批 | 366 |
| `src/core/property/battleAnalysisHints.spec.ts` | 第二轮 | 128 |
| `src/core/property/bondGapIntentResidual.spec.ts` | 第十三批 | 227 |
| `src/core/property/bondIntentShapeResidual.spec.ts` | 第二十九批 | 279 |
| `src/core/property/bountyClaimPickOnlyResidual.spec.ts` | 第三十八批 | 208 |
| `src/core/property/buffFiniteEndsAtResidual.spec.ts` | 第二十九批 | 264 |
| `src/core/property/celestialRuleParity.spec.ts` | 第四批 | 204 |
| `src/core/property/challengeFeeOrder.spec.ts` | 第二轮 | 68 |
| `src/core/property/codexEarlyReturnEquivalence.spec.ts` | 第四十七批 | 273 |
| `src/core/property/combatComboRules.spec.ts` | 第二轮 | 174 |
| `src/core/property/combatDeathTerminalResidual.spec.ts` | 第二十九批 | 266 |
| `src/core/property/combatDodgeAndSpeed.spec.ts` | 第二轮 | 166 |
| `src/core/property/combatPursuitDeathGateResidual.spec.ts` | 第四十一批 | 194 |
| `src/core/property/combatSkillDodgeEffectResidual.spec.ts` | 第三十八批 | 292 |
| `src/core/property/cultivationResidual.spec.ts` | 第三批 | 203 |
| `src/core/property/dailyClockMidnightResidual.spec.ts` | 第五十五批 | 818 |
| `src/core/property/dailyTrackRolloverResidual.spec.ts` | 第五十批 | 590 |
| `src/core/property/dailyUndertakeGuardResidual.spec.ts` | 第五十批 | 565 |
| `src/core/property/determinism.spec.ts` | 首批 | 115 |
| `src/core/property/divinationAtomic.spec.ts` | 第四批 | 135 |
| `src/core/property/dongfuBatchResidual.spec.ts` | 第十三批 | 157 |
| `src/core/property/dropReward.spec.ts` | 首批 | 144 |
| `src/core/property/economyResidual.spec.ts` | 第三批 | 121 |
| `src/core/property/engineSlotRoll.spec.ts` | 第四批 | 157 |
| `src/core/property/equipResonance.spec.ts` | 第二轮 | 162 |
| `src/core/property/equipSetCountResidual.spec.ts` | 第二十五批 | 172 |
| `src/core/property/equipSetPromiseHonestyResidual.spec.ts` | 第三十八批 | 284 |
| `src/core/property/eventGateCostResidual.spec.ts` | 第十八批 | 120 |
| `src/core/property/eventGiftPool.spec.ts` | 第二轮 | 111 |
| `src/core/property/evictScanCacheEquivalence.spec.ts` | 第四十七批 | 630 |
| `src/core/property/forgeUpgradeEndReasonResidual.spec.ts` | 第四十一批 | 278 |
| `src/core/property/gongfaSeatCategoryResidual.spec.ts` | 第二十九批 | 225 |
| `src/core/property/imeEscapeResidual.spec.ts` | 第二十五批 | 167 |
| `src/core/property/legacyShapeResidual.spec.ts` | 第十三批 | 393 |
| `src/core/property/lifeTrialTrialResidual.spec.ts` | 第十八批 | 198 |
| `src/core/property/linggenRootsResidual.spec.ts` | 第十三批 | 154 |
| `src/core/property/loadoutSeatDedupeResidual.spec.ts` | 第二十九批 | 374 |
| `src/core/property/lootExpectationResidual.spec.ts` | 第十八批 | 125 |
| `src/core/property/markReplayResidual.spec.ts` | 第十八批 | 226 |
| `src/core/property/marketExpiry.spec.ts` | 第二轮 | 80 |
| `src/core/property/marketHerbs.spec.ts` | 首批 | 126 |
| `src/core/property/marketPriceResidual.spec.ts` | 第十三批 | 118 |
| `src/core/property/marketResidual.spec.ts` | 第三批 | 157 |
| `src/core/property/offlineExploreExpTimelineResidual.spec.ts` | 第四十五批 | 280 |
| `src/core/property/offlineLifespanCutResidual.spec.ts` | 第四十五批 | 247 |
| `src/core/property/offlineProsperityCrossResidual.spec.ts` | 第四十五批 | 184 |
| `src/core/property/offlineQiRichCrossResidual.spec.ts` | 第四十五批 | 212 |
| `src/core/property/offlineResidual.spec.ts` | 第三批 | 74 |
| `src/core/property/offlineRewardFactors.spec.ts` | 第四批 | 314 |
| `src/core/property/offlineTime.spec.ts` | 首批 | 164 |
| `src/core/property/pactRules.spec.ts` | 第二轮 | 95 |
| `src/core/property/petLadderBalance.spec.ts` | 第二轮 | 76 |
| `src/core/property/petSetOwnershipResidual.spec.ts` | 第四十一批 | 195 |
| `src/core/property/pillBanBatchResidual.spec.ts` | 第十八批 | 193 |
| `src/core/property/pillBatchActualGainResidual.spec.ts` | 第三十八批 | 242 |
| `src/core/property/pillLadder.spec.ts` | 首批 | 167 |
| `src/core/property/qimenRuleMergeResidual.spec.ts` | 第十三批 | 146 |
| `src/core/property/realmCombatBoundary.spec.ts` | 首批 | 133 |
| `src/core/property/reincarnationPreviewResidual.spec.ts` | 第十三批 | 312 |
| `src/core/property/routeTabOffscreenResidual.spec.ts` | 第二十五批 | 230 |
| `src/core/property/samsaraResidual.spec.ts` | 第三批 | 156 |
| `src/core/property/samsaraStageNonFiniteResidual.spec.ts` | 第四十一批 | 146 |
| `src/core/property/saveImport.spec.ts` | 首批 | 168 |
| `src/core/property/secretRealmCost.spec.ts` | 首批 | 123 |
| `src/core/property/settingsBoolResidual.spec.ts` | 第十八批 | 162 |
| `src/core/property/soulGradeResidual.spec.ts` | 第二十五批 | 247 |
| `src/core/property/starFavorResidual.spec.ts` | 第十三批 | 157 |
| `src/core/property/suppressCultTimelineResidual.spec.ts` | 第四十五批 | 207 |
| `src/core/property/suppressTenureLuckResidual.spec.ts` | 第四十五批 | 212 |
| `src/core/property/titleOwnership.spec.ts` | 第二轮 | 72 |
| `src/core/property/titleOwnershipOrderResidual.spec.ts` | 第十八批 | 177 |
| `src/core/property/trialResidual.spec.ts` | 第三批 | 168 |
| `src/core/property/tribulationLowHpResidual.spec.ts` | 第二十五批 | 179 |
| `src/core/property/tribulationTopTargetResidual.spec.ts` | 第四十一批 | 169 |
| `src/core/property/voidWorldShapeResidual.spec.ts` | 第十八批 | 193 |
| `src/core/property/weatherTribulation.spec.ts` | 首批 | 125 |
| **spec 合计** | | **19093** |

## 反例搜猎（`src/core/fuzz/`，四个高风险模块）

### 为什么是另一批

`property/` 的路径是「从已修 Bug 反推属性」，`formal/` 的路径是「给不变式找证明」；
本批换的是第三条路：**先选输入空间，再做对抗搜索**。因此它允许的产物不只是「旧实现会红」，
也包括「扫到边界、明确排除」与「没有反例」——后者同样要写清输入空间与防空转下限，
否则「搜过了」无法核对。

与既有目录的分工（避免重复）：

| 模块 | 本批文件 | 输入空间 | 既有判据为什么没覆盖 |
| --- | --- | --- | --- |
| 市场 / 商店 | `marketSanitizeFuzz.spec.ts` | 生成货架 × `sanitize()` 读档修形 × 坏档寄卖超格 | `marketStock.spec` 只守同一页面生命周期内的生成；没有判据量过「修形之后还是同一件」 |
| 存档 / 坏档 | `badSaveFuzz.spec.ts` | 导入信封 × `player` 任意字段烂形 | `importCorruption.spec` 点名的坏法不含这些字段；`storeResilience.spec` 只断言「sanitize 跑得完、可 JSON 序列化」 |
| 战斗状态 | `combatFuzz.spec.ts` | 500 场复合构筑：随机词条 / 技能 effect / 法宝 / 组合技 / Boss 阶段 / `perRounds` | `formal/combatStateLaws` 的网格里无法宝、无技能 effect、无组合技、无阶段 |
| 离线结算 | `offlineDeepFuzz.spec.ts` | 300 组深层状态：在途际遇 / 时效 buff / 已佩法宝 / 宿敌 / 远征在途 / 大道尽头 / 会话延续 | `offlineFuzz.spec` 的 120 组只到「境界 × 区域 × 出行 × 时长 × 洞府 × 偏向」；没有量过「卷轴读数 = store 真实增量」与「会话字段闭合」 |

### 发现清单

| # | 模块 | 结论 | 一句话 |
| --- | --- | --- | --- |
| F1 | 市场 / 商店 | **真缺陷，已修复** | 修形丢掉装备格的 `seedShift`：刷新一次页面，撞款重滚的那格换货、与别格重款、标价与品相脱钩 |
| F2 | 存档 / 坏档 | **真缺陷，已修复** | `player.sanitize()` 漏了 9 个持久化字段，其中 4 个会让视图/结算直接抛错，`nemeses` 还会把整段离线结算打崩 |
| F3 | 市场 / 商店 | 边界（坏档、低危） | 坏档塞进超过 2 笔寄卖时修形不丢弃超额项，格号被钳重、界面显示「4/2」；但 `collectConsign` 逐笔入账，不吞资源 |
| F4 | 市场 / 商店 | 误报（设计） | 「旧货架买入、升两境后按新境界卖出」的理论价差；按灵草跨档售卖的既有设计，不是可循环套利 |
| F5 | 存档 / 坏档 | 误报（有意设计） | `player: null` 被导入门槛接受；`importCorruption.spec` 明写这是「接受半损坏档、由 sanitize 修成形」 |
| F6 | 战斗状态 | 无新反例（守卫） | 复合构筑下战报行与遥测计数逐场对账全绿；补上了 `dealt == 对方 taken` 等四条此前没有判据的等式 |
| F7 | 离线结算 | 无新反例（守卫） | 深层状态组合下卷轴读数与 store 增量同源、会话字段闭合；未发现脏数或抛错 |

### F1：刷新页面会换掉货架上的那一件（已修复）

**最小输入。**

```text
generateMarketStock(0, new RandomService(mulberry32(73)), 1_700_000_073_000)
装备格：idx0 b_mabu:fine(108) · idx1 bo_caoxie:mortal(72)
        idx2 h_muzan:mortal(72, seedShift=1) · idx4 tl_pingan:fine(108)
```

**修复前 / 修复后。** 修形是读档链的「形状修复」，不该改变一件合法货的身份与价格：

| 位置 | 生成后 | 修复前 `sanitize()` 后 | 修复后 `sanitize()` 后 |
| --- | --- | --- | --- |
| idx2 身份 | `h_muzan:mortal`（`seedShift=1`） | `b_mabu:fine` —— 与 idx0 同款同品 | `h_muzan:mortal`（不变） |
| idx2 标价 | 72（凡品） | 仍 72，而当前是良品、正确价 108 | 72（不变，仍是凡品） |

**可达性。** `engine.start()` 每次启动都会先跑 `sanitizeOfflineInputs()`
（`src/core/engine.ts:62`），其中包含 `useMarketStore().sanitize()`
（`src/core/offline.ts:920`）。因此**刷新一次页面**就走这条路，不需要手改存档。
在 4,000 架、7,231 个装备槽的固定种子扫描里，155 个槽带 `seedShift`（约 2.1%）。

**证据链。**

- 生成侧把偏移写进货架格：`src/core/marketService.ts:106-129`（`buildSlot` 撞款时
  `seedShift += 1`，并 `...(seedShift > 0 ? { seedShift } : {})`）；
- 预览与购买共用它再生同一件：`src/views/MarketView.vue:272`、
  `src/stores/market.ts:177`、`src/core/marketService.ts:149-154`
  （`slot.seedShift ?? 0`）；
- `src/data/market.ts:91-99` 的字段注释写明「旧档无此字段 → 视为 0 → 存档零迁移」，
  即这个字段是**持久化契约的一部分**；
- 修复前 `src/stores/market.ts:84-96` 逐格重拼对象，只拼
  `kind/idx/tier/minQualityRank/price/sold`，漏了 `seedShift`。

**修复（已落产品源码）。** 装备格修形时读取 `seedShift`，仅当它是
`0..MARKET_SLOTS-1` 的整数时保留；非整数/负数/超上限一律丢弃（退回旧档口径 0）。
回归用例 `marketSanitizeFuzz.spec.ts` 的「同一架货经 sanitize 前后……」逐格比对
`seedShift / price / marketEquipInstance` 的 templateId+quality+affixes；
另一条用例把坏 `seedShift` 逐个灌进去，要求全部退回 0。

**影响。** 修复前玩家刷新后会看到那一格换货；若新货与别格同款同品，货架重新出现
「两格摆同一件」；标价按旧品相算，可能少收也可能多收（本例少收 36 灵石）。
不丢存档、不吞资源，但「看到的」与「买到的」不再是同一件。

### F2：`player.sanitize()` 漏掉的 9 个持久化字段（已修复）

**最小输入。**

```text
{game:"xuanshu", version:2, exportedAt:<now>,
 data:{game:{started:true},
       player:{major:3, linggen:"x", dead:"false", nemeses:null,
               eventChains:null, regionStats:null, regionWins:null,
               fortuneChoices:null, winStreak:"x", lastCaveEventDay:"x"}}}
```

导入门槛只看 `player` 是不是对象，因此返回 `null`（通过）。

**修复前的实际报错（消费侧）。**

```text
nemeses.filter:            Cannot read properties of null (reading 'filter')
eventChains[chain.id]:     Cannot read properties of null (reading 'old_man_stone')
regionStats[id]:           Cannot read properties of null (reading 'qingyun')
linggen.roots.some:        Cannot read properties of undefined (reading 'some')
```

这些读法都来自真实代码：`AdventureView.vue:1275` / `LegacyView.vue:1475`
（宿敌表）、`src/ui/chainLedger.ts:98`（奇缘榜）、`src/core/suppress.ts:115`
（镇压进度）、`src/core/eventEngine.ts:271`（元素条件）。

**离线结算也被打崩。** `nemeses: null` + 一处最高层级地界 + 境界 0 + 三小时离线：
只坏 `nemeses` 时，修复前 `settleOffline(now)` 抛
`Cannot read properties of null (reading 'find')`
（`core/worldMemory.ts:166` 的 `recordLossBatch` 走 `offline.ts:609`）；
九字段一起坏时，坏 `dead`（字符串真值）会先命中 `if (!game.started || player.dead)`
让结算**静默返回 null**。两条路径都拿不到归来卷轴；`engine.start` 对前者只是 `catch`
后报错，后者连错都不报。

**九个字段与修复口径。** 行号都在 `src/stores/player.ts`；修复补在 `sanitize()`
末尾（其余字段原有的分支不动）：

| 字段 | 声明行 | 坏形后果 | 修复口径 |
| --- | ---: | --- | --- |
| `linggen` | 69 | `.roots.some` 抛错（元素条件） | 无 `roots` 数组 → `null`；有数组则过滤合法 root 并补 `gradeName/growthMult` |
| `dead` | 77 | `"false"` 是字符串真值，被当成已陨落 | 只认 `=== true` |
| `eventChains` | 130 | 奇缘榜下标抛错 | `asNumberRecord` + 取整（负哨兵保留） |
| `winStreak` | 131 | `Math.floor("x")` → NaN，连胜赏格静默失效 | `asFiniteNumber` → 取整 → 夹回非负 |
| `lastCaveEventDay` | 132 | 日期比较失效 | 同上 |
| `regionStats` | 135 | 区域卡/镇压进度下标抛错 | 逐条重拼数值字段，受伤比夹回 `[0,1]` |
| `fortuneChoices` | 179 | 机缘选择账按坏形状读取 | 只保留 `take` / `leave` |
| `nemeses` | 183 | 历练页/历世页/离线结算抛错 | `asArray` 过滤出字段齐全的条目并归一 |
| `regionWins` | 185 | 首领门槛的世界记忆按坏形状读取 | `asNumberRecord` + 取整，只留正数 |

**可达性。** 坏档/手改导入档是本仓明确要兜的一类（`importCorruption.spec` 的
`NASTY` 第一行就是 `player: null`）；导入门槛只校验 `player` 是对象，字段级内容
全交给启动修形。问题不是「门槛太宽」，而是**修形只修了一部分字段**。

**为什么既有判据没拦住。** `player.sanitize()` 原先逐项修道号、境界、寿元、卦象、
秘境、道侣、区域事件、镇压、转世、幽灵灵兽/称号/师承，末尾没有上述九个字段。
`storeResilience.spec` 的口径是「每个持久化字段灌 `undefined` 后 sanitize 不抛、
结果可 JSON 序列化」（文件头第 13 行、用例里 `JSON.stringify(store.$state)`），
它不检查字段是否被修回可用形状；`importCorruption.spec` 的「字段全是垃圾」只把
`linggen` 灌成数字，随后只读 `finalStats`，没走到 `.roots`。

**回归用例。** `badSaveFuzz.spec.ts` 走「导入 → `player.sanitize()` →
`sanitizeOfflineInputs()` → 消费侧 / `settleOffline`」的真实链路：九个字段全部
灌坏后，消费侧的 `nemeses.filter`、`chainLedger`、`regionStats`、`regionWins`、
`fortuneChoices`、`linggen.roots.some` 都不许抛；另一条用例带在途历练跑
`settleOffline`，要求不抛且真的记下败场（`summary.battles > 0`）。

### F3–F7：边界、误报与「没有反例」

**F3（边界，坏档低危）。** `MARKET_CONSIGN_SLOTS = 2`，正常写入不会超过 2 笔；
坏档塞 4 笔后 `sanitize()` 不丢弃超额项，只把格号钳成 `0,1,1,1`（`stores/market.ts:131-142`
的 `Math.min(free, MARKET_CONSIGN_SLOTS - 1)`）。界面显示 2 项上限、实际 4 笔同号。
**但钱不丢**：`collectConsign` 逐笔入账，`marketSanitizeFuzz.spec` 的边界用例守住
「四笔到期寄卖合计入账 100、到期清空」。修法若要收口，按 `finishAt` 保留前 2 笔、
其余丢弃（坏档路径，不涉及正常玩家）。

**F4（误报，排除理由）。** 材料「旧货架买入、升两境后按新境界卖出」的理论价比是
`1.9^2 / 2 ≈ 1.805`。排除理由有三条：① 灵草跨档按当前境界售卖是既有设计
（本页的 #19、`marketHerbs.spec`：升级后旧品阶草照样能售）；
② 窗口只到下一次换货（`MARKET_REFRESH_SECONDS`），并且要在窗口内连破两境；
③ 每架只够买一格，换货后买入价也随境界抬高，构不成可重复的环。故**不写成判据**，
不按缺陷计。

**F5（误报，排除理由）。** `validateImportPayload` 对 `data.player: null` 放行，
这**不是**新发现的洞：`importCorruption.spec` 的 `NASTY` 第一条明写
「player 是 null → 应当接受、由 sanitize 修成形」；本批实测修形后 `major` 是数字、
`nemeses` 是数组。真正的问题在 F2：修形没覆盖到的字段。两者不重复计。

**F6（无新反例，战斗状态）。** `combatFuzz.spec` 用固定种子生成复合构筑
（随机正负词条、0~3 个带 effect 的技能、0~2 件真实法宝、三种组合技、铁壁、
Boss 阶段、`perRounds`、随机规则参数），每场核对：回合上界、终局分类、每行
`php/ehp ∈ [0,1]`、遥测非负有限与整数、护盾/真伤/最大单伤 ≤ 总承伤，以及四条
**战报行与计数器的等式**：双边 `dealt == 对方 taken`、闪避行 = 双方 `dodges`、
会心行 = 双方 `crits`、反击/连击/法宝/长生印 proc 行 = 对应计数器。
边界：`maxRounds <= 0` 这类数据不可达的畸形规则参数未当作反例；法宝、敌人、
技能都取自真实数据表。500 场全绿，未见反例。

**F7（无新反例，离线结算）。** `offlineDeepFuzz.spec` 把「在途历练会话（前后结束各半）
× 待结算际遇 × 时效 buff（含已过期）× 已佩法宝 × 灵兽 × 宿敌 × 秘境/远征在途
× 大道尽头 × 200 小时时长」叠在一起走 300 组，断言：不抛错；卷轴的
`stone/exp/herb/ore/page/dust/wudao` 与 store 真实前后增量相同；`cappedSeconds ≤
seconds`；场次自洽；会话未结束时胜/败/际遇增量 = 卷轴对应项。全绿，未见脏数。
边界：结算内部仍读全局 rng，故只守结构不变量，不比较两次运行的具体产出。

### 修复前的故障注入 / 旧实现复现

F1/F2 是先以失败用例发现的：修复前把对应文件里的断言直接跑，分别是
「修形丢掉了 seedShift」与消费侧抛错 + 离线结算拿不到卷轴。修复后又各做了一次
**反向验证**：把修复临时撤掉（或换回旧写法），失败信息与上面一致；恢复后全绿。
另有一条历史旧实现的对照：

| 注入的旧行为 | 跑哪条 | 当场结果 |
| --- | --- | --- |
| `stores/market.ts` 撤掉 `seedShift` 保留（修复前行为） | `marketSanitizeFuzz.spec.ts` | 红：修形后 idx2 的 `seedShift` 为 `undefined`，与 idx0 撞款 |
| `stores/player.ts` 撤掉九字段修形（修复前行为） | `badSaveFuzz.spec.ts` | 红：五条消费侧抛错；离线结算拿不到卷轴（`nemeses` 先命中时抛 `reading 'find'`，坏 `dead` 先命中时静默返回 null） |
| `core/offline.ts` 删掉结算前的 `pruneBuffs`（复现历史 `f66fbc7f`） | `property/offlineResidual.spec.ts` | 红：`{gapSec:122, ageSec:91351}`，有 buff +261.69 / 无 buff +182.39 |

### 运行结果与范围

```text
bun run test -- src/core/fuzz                       Test Files  4 passed (4)
bun run type-check                                  0 error
bunx vp lint src/core/fuzz src/stores/market.ts src/stores/player.ts   0 warning / 0 error
bunx vp fmt --check <改动文件>                      All matched files use the correct format
bun scripts/docs-check.mjs                          通过（986 = 宿主 906 + 引擎 80）
VERIFY_SHARED_VITEST_JSON=1 bun run test:report      core/fuzz 归入 Audit（10 过、未分类 0）
```

> `test:report` 的最后一步会拿磁盘上的全部 spec 与报告对账。本批只跑了
> `src/core/fuzz`（全量由 Lead 跑），故用那份**部分报告**验证时，分类结果正确，
> 但退出码为 1，原因只有一条「有 979 个 spec 没被跑到」。全量报告下这一条自然消失；
> 若只想核对分类，看输出里的「Audit … PASS」与「未分类 0」即可。

本批（发现 + 修复）涉及以下路径，未提交 git：

```text
 M README.md
 M docs/development.md
 M docs/verification/property-tests.md
 M scripts/test-report.mjs
 M src/stores/market.ts
 M src/stores/player.ts
?? src/core/fuzz/badSaveFuzz.spec.ts
?? src/core/fuzz/combatFuzz.spec.ts
?? src/core/fuzz/marketSanitizeFuzz.spec.ts
?? src/core/fuzz/offlineDeepFuzz.spec.ts
```

`core/fuzz/` 已登记进 `scripts/test-report.mjs` 的 Audit 分类；`test:report` 不再把
本目录算作未分类。README / `docs/development.md` 的规模数按最终实际值更新为
986（宿主 906 + 引擎 80）。全部小写 `spec` 文件均由 `docs-check` 静态核对。

## 反例搜猎（第二组：装备 / 炼丹 / 秘境）

### 为什么是这三组

从「装备强化/洗练、炼丹/丹方、道侣/关系、秘境、成就/称号」里挑**状态最密**的三组；
道侣与成就的既有判据已按十档/逐来源铺满（`bondQuiet`、`bondCausality`、`titleProgress`、
`achievementProgress`），本轮不重复。三组的输入空间与既有判据的分工如下：

| 模块 | 本轮文件 | 输入空间 | 既有判据为什么没覆盖 |
| --- | --- | --- | --- |
| 装备强化 / 洗练 / 词条转移 | `inventorySanitizeFuzz.spec.ts` | 导入信封里 `inventory.items[*]` 的**任意 JSON 形状**：affixes / sealedAffixIds / level / tier / invested / reforgeCount | `badSaveFuzz` 只守 `player` 字段；`importCorruption` 只到**分片级**（`items: "x"`）；`reforge` / `affixTransfer` / `loot` / `salvage` 的判据都在**合法实例**上 |
| 炼丹 / 丹药 | `pillOverflowFuzz.spec.ts` | `(major, qiCapValue, resources.qi, instant.qiPct)` 的满 / 近满 / 见底；批量与逐枚 | `pillService` / `pillBatch` 都从标称容量以下起步；`realmBanking` 只守积余上限；buff 溢出有「已顶」口径，**灵气这条没有** |
| 秘境 | `secretPreviewFuzz.spec.ts` | `(major, 九槽高品高 tier, 秘境, 已落档 foe, 全局种子)`；另用必胜/必败 foe 走状态机 | `secretRealm.spec` 只守「预览与实战读同一份敌人快照」；**没问预览自己读了哪条随机流** |

### 发现清单

| # | 模块 | 结论 | 一句话 |
| --- | --- | --- | --- |
| F8 | 装备 | **真缺陷，已修复** | `inventory.sanitize()` 不修装备实例字段：坏 `affixes`/`sealedAffixIds` 让行囊页与重铸面板抛错；负 `level` 能把连强变成倒赚灵石；`level:1e9` 让分解按 level 逐级循环；`invested:NaN` 让分解读数变 NaN |
| F9 | 丹药 | **真缺陷，已修复（低危）** | 灵气积到 `QI_BANK_MULT` 上限时服回气丹：丹照扣、实际 +0，回执仍报「灵气 +上限的 50%」；近满时同样超报 |
| F10 | 秘境 | **真缺陷，已修复** | `secretLayerPreview` 用全局 `rng` 跑 3 场采样：同一状态两次预览可能给两个胜算档，且渲染一次预览会改写同一场实战的战报 |
| B1 | 装备 | 边界（不另计） | 老档没有 `invested` 时按标价补算，带 `forgeDiscount` 的旧档分解会多退一点 —— `core/salvage.ts` 文件头明写这是老档口径，不是本轮缺口 |
| B2 | 装备 | 边界（不另计） | 未知 `quality` 回落凡品、未知词条 id 被丢弃 —— 前者是 `data/qualities.ts` 的全局兜底，后者本就无法结算；同一处修形已由 F8 覆盖，不另计缺陷 |
| B3 | 装备 | 误报排除 | 核心 `decomposeEquipment(uid)` 不检查「佩戴中」，但三个界面入口都先过滤 / 置灰（`EquipDecomposePanel`、`DismantleDialog`、`decomposeByRanks` 的 `bagItems`），坏档 uid 没有可点的界面入口，判定不可达 |
| B4 | 秘境 | 边界（不另计） | 坏档的 `rules` 里可重复写入同一条已知规则文本，`secretFightRules` 会把同一倍率叠两遍；正常进境掷规则不重复，只影响手改档，资源账不因此崩 |
| B5 | 秘境 | 观察（非缺陷） | `SecretRealmState.finished` 只被写成 `false`、只被 `sanitize` 读回，是持久化死字段；无行为分支读它，不影响结算 |
| — | 丹药 | 误报排除 | 「满时该不该拒服」是产品选择；本批只钉**回执 = 实扣**。修复选择「照扣 + 如实说白费」，与 buff 满时「照吃 + 明说白费」同口径 |
| — | 装备 | 误报排除 | 「导入接受 `player: null`」是第一批 F5 已登记的**有意**口径（由 sanitize 修形），不重复计 |

### F8：装备实例字段的修形缺口

**最小输入。** 一份合法信封，`inventory.items` 里放一件字段烂掉的装备：

```text
{uid:"bad-affixes", templateId:"w_zhuqing", quality:"excellent", tier:3, level:0, affixes:null}
{uid:"seal-num",    ..., sealedAffixIds:5}
{uid:"neg",         ..., level:-20}
{uid:"huge",        ..., level:1e9}
{uid:"inv-nan",     ..., invested:{dust:NaN, stone:{m:NaN,e:0}}}
{uid:"tier-nan",    ..., tier:NaN}
```

**修复前 / 修复后。**

| 输入 | 修复前 | 修复后 |
| --- | --- | --- |
| `affixes:null` | `resolveEquipStats` 抛 `instance.affixes is not iterable`；`reforgeCost` / `sealCost` / `sealCapacity` 抛 `reading 'length'` | affixes 修成数组；行囊页 / 器评帖 / 重铸面板全部可读 |
| `sealedAffixIds:5` | `reforgeCost` / `reforgeAffixPool` 抛 `number 5 is not iterable` | 修成数组、去重、且 ⊆ affixes.id |
| `level:-20` + 一次连强 | 等级 -20 → 10，`out.stone = -3.411e3`（负花费），灵石 0 → 3435.45 | 等级修成 0；灵石账非负，不许凭空变多 |
| `level:1e9` | 留在档里；`enhanceInvested` 按 level 逐级循环（1e5≈64ms、1e6≈458ms，1e9 实测 >60s 未返回） | 夹到 `EQUIP_MAX_LEVEL_BASE + forgeCapBonus`，分解有界 |
| `invested:NaN` | `salvageOf().dust = NaN`，分解预告 / 回执印 NaN | 坏账整笔记丢，退回「按标价补算」的老档口径，读数是有限非负数 |
| `tier:NaN` | 重铸 / 封存 / 强化的灵石价全为 0（免费） | 阶数修成正整数，重铸价 > 0 |

**可达性。** `importSaveText` 的门槛（`utils/storage.ts:736`）只要求 `data.player` 与
`data.game` 是对象；导入后 `engine.start()` → `sanitizeOfflineInputs()` →
`useInventoryStore().sanitize()`（`core/offline.ts:911`）。`InventoryView.vue:865` 的
`upgradeRows = computed(() => equipUpgrades(inventory))` 在**行囊页渲染时**逐件
`equippablePower → resolveEquipStats`，所以 `affixes:null` 一件就能白屏；重铸面板另走
`reforgeCost / reforgeAffixPool`。本仓明示接受半损坏档并靠 sanitize 修形（第一批 F2 同口径）。

**修复。** `stores/inventory.ts` 的 `sanitize()` 现在逐件过 `normalizeEquipment()`：
affixes 只留 `{id ∈ AFFIXES, roll ∈ [0,1]}` 且按 id 去重；sealedAffixIds 只留字符串、
去重、且 ⊆ affixes.id；level 夹到 `EQUIP_MAX_LEVEL_BASE + forgeCapBonus`；tier 至少 1；
invested 两笔都合法才保留（否则整笔记丢）；reforgeCount 取非负整数。经济公式一行未改。

### F9：灵气满时回气丹的虚报

**最小输入。** `major=3`（`qiCapValue=100`、积余上限 1000）、
`resources.setQi(1000, 100)`、背包里一枚 `p_huichun`（回灵丹，`instant.qiPct=0.5`）。

**修复前 / 修复后。**

| 位置 | 修复前 | 修复后 |
| --- | --- | --- |
| 灵气 1000 / 1000 | 丹扣 1 枚，灵气 +0，回执「灵气 +上限的 50%」 | 回执「灵气已至积余上限,这一颗白费了」 |
| 灵气 990 / 1000 | 丹扣 1 枚，灵气 +10，回执仍「+上限的 50%」 | 回执报实际 +10 |
| 灵气 0 / 1000 | +50，回执「+上限的 50%」 | 不变（足额时仍可写名义比例） |

**可达性。** 灵气由心跳与离线结算按 `setQi` 夹到 `qiCapValue × QI_BANK_MULT`
（`core/engine.ts:277`、`core/offline.ts:255`），久挂不破境必到上限；快捷栏
「以药辅道」把回气丹列出来，顶满时按钮此前仍可点（`overflow` 只算 buff）。

**修复。** `core/pillService.ts` 增加 `qiPillGain` / `qiPillOverflow`（按
`min(承诺量, 积余上限 − 当前)` 算实际增量），`usePill` 的 qiPct 分支按实际数写回执；
`CultivationView.vue` 的 `overflow` 对回气丹改读同一份 `qiPillOverflow`，顶满时与
buff 丹一样显示「已顶」并置灰。与 buff 溢出文案同一套口径。

### F10：秘境预览消费全局随机流

**最小输入。** `major=5`、九槽 `tier=32` 天品（固定种子生成）、进入枯荣古境
（`sr_kurong`，种子 41 掷规则与首层敌人），然后固定全局种子 2：

```text
secretLayerPreview(st)  第一次 → 凶多吉少
secretLayerPreview(st)  第二次 → 五五之数,凶险参半

直接 fightSecretLayer()            → ["不敌 妖庭卫士 · 气血余 0%"]
先 secretLayerPreview(st) 再 fight → ["胜 妖庭卫士 · 灵石 +17.37万 · 灵草 +3"]
```

**证据链。** `secretLayerPreview` 用全局 `rng` 调 `sampleWinRate(..., 3)`
（修复前 `core/secretRealm.ts:326`），而 `fightSecretLayer` 用同一条流；
「预览不推进全局流」用例实测：无预览的下一颗随机数 `0.1287079993635416`，
预览一次后 `0.2882807299029082`。这与 `ad9d3569`（共用全局流导致同一场重打会漂）、
`7a66ee18`（六流派预估共用一条流）同族。

**修复。** `secretRealm.ts` 增加 `previewRngFor(state)`：对
`realmId / layer / wins / losses / carriedHpPct / enteredAt / foe 三维` 做 FNV-1a
派生一条局部 `RandomService(mulberry32(hash))`，预览只吃这条流。同一状态多次预览
逐位一致；预览不再推进实战的骰子。敌人快照与预览的 `reward / lossesLeft /
isFinalLayer` 口径未动。

### 故障注入验证（第六批）

每条都单独把对应产品文件回退到修复前、跑本组 spec、确认点名反例，随后
`git apply` 恢复；三份文件均已回到修复后版本（`git diff --stat` 非空且与修复内容一致）。

| 注入的旧行为 | 跑哪条 | 当场结果 |
| --- | --- | --- |
| 撤掉 `stores/inventory.ts` 的逐件规范化 | `inventorySanitizeFuzz.spec.ts` | 除「合法件过修形不变」守卫外全红（首条即 `affixes:null` 的渲染路径抛错，负等级倒赚灵石也点名） |
| 撤掉 `core/pillService.ts` 的 `qiPillGain/qiPillOverflow` 与实报 | `pillOverflowFuzz.spec.ts` | 满 / 近满两条回执用例红（虚报、超报），见底与批量守卫绿 |
| 撤掉 `core/secretRealm.ts` 的 `previewRngFor`（预览吃回全局 `rng`） | `secretPreviewFuzz.spec.ts` | 同状态两档 / 推进全局流 / 战报改写三条红，状态机与纯函数守卫绿 |
| 三份一起回退 | 三份 | F8/F9/F10 的判据全红，守卫仍绿（修复前实测） |

### 运行结果与范围

```text
bun run test -- src/core/fuzz                                      Test Files  7 passed (7)
bun run test -- <装备/丹药/秘境 33 个既有 spec>                    Test Files 33 passed (33)
bun run test -- <读 CultivationView 的 6 个既有 spec>              Test Files  6 passed (6)
bun run type-check                                                 exit=0
bunx vp lint <本轮 7 个改动文件>                                   0 warning / 0 error
bunx vp fmt --check <本轮 7 个改动文件>                            All matched files use the correct format
```

未跑全量 test。`bun scripts/docs-check.mjs` 的计数已由 Lead 收口：
README / `docs/development.md` 为全量 986 / 本作 906；
并行任务曾写入的临时探针已在合并进三份正式 spec 时删除。

本批（发现 + 修复）涉及以下路径，未提交 git：

```text
 M src/core/pillService.ts
 M src/core/secretRealm.ts
 M src/stores/inventory.ts
 M src/views/CultivationView.vue
 M docs/verification/property-tests.md
 M docs/verification/invariants.md
?? src/core/fuzz/inventorySanitizeFuzz.spec.ts
?? src/core/fuzz/pillOverflowFuzz.spec.ts
?? src/core/fuzz/secretPreviewFuzz.spec.ts
```

## 反例搜猎（第三组：秘境层间状态 / 道侣 / 炼丹）

### 为什么是这三组

第二组已覆盖装备坏档、灵气回气丹、秘境**预览的随机流**；本组不重复那三处，
在「秘境 / 道侣 / 炼丹 / 成就」里挑剩余状态最密的三组。三组的输入空间与既有判据
的分工如下：

| 模块 | 本轮文件 | 输入空间 | 既有判据为什么没覆盖 |
| --- | --- | --- | --- |
| 秘境 · 层间状态 | `secretLayerStateFuzz.spec.ts` | `(major, 本境 rules, carriedHpPct, 已落档 foe, 全局种子)`；两层入口（进境 / 直接摆状态） | `secretRealm.spec` 只查了 `healMult` / `maxRounds`；F10 守预览吃哪条随机流；层间状态机另有守卫。**没人问过本境 `playerStartHpPct` 有没有落到结算** |
| 道侣 · 待决事件 | `bondSaveFuzz.spec.ts` | 导入信封里的 `player.bond.pendingEventId` / `doneEvents` 任意字符串 | `bondEvents` / `bondCausality` / `bondTiming` / `bondQuiet` 都从合法状态出发；`badSaveFuzz` 修的是 player 的另外九个字段，道侣只夹了三维数值 |
| 炼丹 · 保料边界 | `alchemySalvageFuzz.spec.ts` | `(丹方, 技艺, 装备 craftSalvage 词条, 定心丹 buff, 资源, 种子)`；单炉与炉前账 | `pillBatch` 守批量等价与残料账不丢；`pillService` 守单炉成败；`useBrewing` 守存货/药力。它们都默认保料率 < 1 |

### 发现清单

| # | 模块 | 结论 | 一句话 |
| --- | --- | --- | --- |
| F11 | 秘境 · 层间状态 | **真缺陷，已修复** | 轩辕剑冢「以 50% 气血开战」/ 道源劫渊「60%」被 `carriedHpPct`（进境时为 1）原地覆盖，两层都从满血开打；界面「本境之则」还写着 50% |
| F12 | 道侣 · 待决事件 | **真缺陷，已修复（坏档/前向兼容，低危但软锁）** | `pendingEventId` 指向不存在的事件时：既没有待决事件可点、也不会再抽下一件、连「还差几个情境」都不报；`player.sanitize()` 不修这个指针，这一世道侣线静默停摆 |
| F13 | 炼丹 · 保料边界 | **真缺陷，已修复（低危读数/契约）** | 保料率 `salvageRatio × (1+craftSalvage)` 可超过 100%：`spentOnFail` 返回负实扣，炉前与炸炉回执报「保得灵草 ×N」大于这一炉下过的草 |
| B6 | 道侣 | 边界（同批收口，不另计） | `doneEvents` 里的未知 id 本身无害（只让 `availableBondEvents` 多滤一遍），但既然修 `pendingEventId`，同批只留真实 id，免得两本账 |
| — | 秘境 | 误报排除 | F11 不是设计：同一件事在远征 `withCarriedHp`（`expedition.ts:177`）与护法 `runGauntlet`（`gauntlet.ts:345`）都写 `Math.min(startCap, carried)`；且界面自己承诺「以 50% 气血开战」 |
| — | 道侣 | 误报排除 | 「pending 非空就不再抽」本身是防叠加的正确设计；缺陷只在 id 悬空时没有自愈出口。`intent` 半坏（`intentPending` 为真而 `intent` 为 null）可被下一次 `sparkIntent` 重新填上，不记 |
| — | 炼丹 | 误报排除 | 资源侧没有凭空多退草（`stores/resources.ts` 的 `spendHerbs` 对负数静默拒收），所以不写成「资源缺陷」；数据侧 sal1/sal2 / 定心丹各自合法，问题是合成没有上界 |

### F11：本境「开局气血」被层间携带覆盖

**最小输入。** 真仙（`major=9`）、九槽里取 5 件 `tier32` 天品（固定种子生成并 equip），
`useEndgameStore().addDaoSource(1000)`、种子 41 进轩辕剑冢（`sr_xuanyuan`，道源 55）；
进境后 `currentRealm().carriedHpPct === 1`。本境规则是 `playerStartHpPct: 0.5`。

**修复前 / 修复后。**

| 位置 | 修复前 | 修复后 |
| --- | --- | --- |
| 实战 `resolveCombat` 收到的规则 | `playerStartHpPct: 1`（`carriedHpPct` 覆盖了 mergeRules 的 0.5） | `Math.min(0.5, 1) = 0.5` |
| 预览 `sampleWinRate` 收到的规则 | 同上，1 | 同上，0.5 |
| 同一场可观察后果（foe 种子 1、全局种子 1000） | 按 1.0 开战：4 回合胜（`php 0.17`）；按 0.5 开战：第 2 回合败（`php 0`）——实际走了前者 | 实际战报与「按 0.5」逐字段一致 |
| 界面 `SecretRealmCard.vue` | 「本境之则:攻势 +30% · 以 50% 气血开战」 | 同左（现在与结算一致） |

**证据链。** `data/secretRealms.ts` 的 `sr_xuanyuan` 写 `rules.playerStartHpPct: 0.5`、
`sr_daoyuan` 写 0.6；`secretFightRules` 经 `mergeRules` 取 min 后明明是 0.5/0.6，
但 `fightSecretLayer` / `secretLayerPreview` 从前各自再写一遍
`{ ...secretFightRules(state), playerStartHpPct: state.carriedHpPct }`。进境时
`enterSecretRealm` 把 `carriedHpPct` 置 1，于是这一格永远是 1。

**可达性。** 真仙（9 境）付 55 道源即可进入轩辕剑冢；道源劫渊 18 境 / 180 道源同理。
两层都从满血开战，两处高代价秘境的难度契约（「以血试剑」「攻强而命薄」）当场失效。

**修复。** `core/secretRealm.ts` 抽出 `layerRules(state)`：
`playerStartHpPct: Math.min(merged.playerStartHpPct ?? 1, state.carriedHpPct)`，
预览与实战共用这一处。与远征/护法同口径。

### F12：悬空的待决道侣事件指针

**最小输入。** 合法道侣状态（`stage:"together"`、fate 40 / trust 25 / shared 1、
`opportunities` 已过门槛），但 `pendingEventId: "be_removed_from_content"`。可走
导入信封（导入门槛只要求 `data.player` 是对象），也可直接把这一条写进 store。

**修复前 / 修复后。**

| 读法 | 修复前 | 修复后 |
| --- | --- | --- |
| `pendingBondEvent()` | null（`bondEventDef` 查不到） | null（本来就不该有） |
| `bondEventGap()` | null（被 pending 挡住，界面上连「还差几个情境」都不显示） | `{ have, need }` 恢复 |
| `offerBondEvent("bossDefeated")`（连续四种 trigger 共 20 次） | 全 null；`opportunities` 不再推进 | 给出 `be_recipe`，pending 落成它的 id |
| `player.sanitize()` 之后 | 仍保留 `"be_removed_from_content"` | 置 null；`doneEvents` 只留真实 id |

**证据链。** `daoluService.ts:395` 的闸门是 `if (b.pendingEventId) return null`；
`bondEventGap` 同样以 pending 非空提前返回；`stores/player.ts` 的 bond 修形只夹三维
数值与 `daoluId`。界面侧 `BondDialog` 在无待决事件时落回 `bondQuietLine` 的 idle 文案
（「此刻没有未了之言 · 多走几处地界」），玩家读到的是一条永远做不到的建议。

**可达性。** 手改/导入半损坏档（F2/F8 同一口径）；以及后续版本删改/重命名
`BOND_EVENTS` 的 id 时，旧档里正挂着的待决事件当场变成悬空指针。后者不需要玩家做错
任何事。影响限于这一世的道侣线（转世后 bond 清空可自愈），故记为低危。

**修复。** `stores/player.ts` 的 bond 修形里以 `BOND_EVENTS` 为准：
`pendingEventId` 只保留真实 id（否则 null），`doneEvents` 过滤未知 id。

### F13：保料比例超过 100% 时的负实扣

**最小输入。** `major=20`、丹方 `p_kaitian`（开天丹，576 草）、技艺约 98.5；
项链/戒指/法宝位各一件首饰，词条 `sal1` + `sal2`（roll≈1，`craftSalvage` 合计 0.9），
再服定心丹（`buff_dingxin`，`craftSalvage +0.5`）。此时
`finalStats.mods.craftSalvage = 1.4`，`salvageRatio(98.5) ≈ 0.4956`，
乘积 `1.19 > 1`。强制炸炉（`rng.rand = 1`）。

**修复前 / 修复后。**

| 位置 | 修复前 | 修复后 |
| --- | --- | --- |
| 引擎 `spentOnFail` 的 herb | `576 − floor(576 × 1.189) = −109`（负实扣） | `0`（保料夹到投入，实扣下限 0） |
| `craftPill` 返回的 `salvaged` | 685（> 投入 576） | 576 |
| 炸炉回执 | 「残料尚存,保得灵草 ×685」 | 「保得灵草 ×576」 |
| 炉前 `useBrewing.keptHerb` | 685（承诺保得比下过的还多） | 576 |

**可达性。** 三项条件都在公开写入口内：装备词条（三件首饰各两条）、定心丹 buff、
技艺曲线。`craftSalvage` 上限 1.4，保料率超过 100% 的门槛是
`salvageRatio > 1/2.4 ≈ 0.4167`，即技艺约 72（「精通」档）—— 后期玩家可达。
用 roll=1 的端点值构造（`sanitize` 接受 `[0,1]` 闭区间）。

**影响。** 资源账不受影响（`spendHerbs` 拒绝负数，草实际没多退），但炉前承诺与炸炉
回执都在往多里报，且破坏引擎 `spent` 契约（负数会被调用方当成「扣了负数的料」再算一遍）。

**修复。** `core/engineCraft.ts` 的 herb 分支把保料夹到 `[0, 投入]`；
`composables/useBrewing.ts` 的 `keptHerb` 同步 `Math.min(cost.herb, …)`。两处同源。

### 故障注入验证（第七批）

每条都单独把对应产品文件回退到修复前、跑本组 spec、确认点名反例，随后恢复；
四份产品文件的 `git diff` 与修复内容一致（未提交 git）。

| 注入的旧行为 | 跑哪条 | 当场结果 |
| --- | --- | --- |
| 把 `layerRules` 的 `Math.min(merged.playerStartHpPct ?? 1, carried)` 改回 `carried` | `secretLayerStateFuzz.spec.ts` | 4 条红：两层入口 / 可观察后果 / 源码守卫；数据、界面、无规则秘境三条守卫绿 |
| 撤掉 bond 修形里的 `knownEvent` 过滤（pending 只做类型检查） | `bondSaveFuzz.spec.ts` | 3 条红：导入链 / `doneEvents` / 最小单元；合法 pending 与非法道侣 id 两条守卫绿 |
| 撤掉 `spentOnFail` 与 `keptHerb` 的夹取 | `alchemySalvageFuzz.spec.ts` | 3 条红：引擎 spent / 回执 / 炉前账；普通保料（6 草保 1 扣 5）守卫绿 |

### 运行结果与范围

```text
bun run test -- src/core/fuzz                                      Test Files  10 passed (10)
bun run test -- <秘境 6 个既有 spec>                                Test Files  6 passed (6)
bun run test -- <道侣/存档 11 个既有 spec>                          Test Files  11 passed (11)
bun run test -- <炼丹 8 个既有 spec>                                Test Files  8 passed (8)
bun run type-check                                                 exit=0
bunx vp lint <本轮 7 个改动文件>                                   0 warning / 0 error
bunx vp fmt --check <本轮 7 个改动文件>                            All matched files use the correct format
```

未跑全量 test。本批涉及以下路径，未提交 git：

```text
 M src/core/secretRealm.ts
 M src/stores/player.ts
 M src/core/engineCraft.ts
 M src/composables/useBrewing.ts
 M docs/verification/property-tests.md
 M docs/verification/invariants.md
?? src/core/fuzz/secretLayerStateFuzz.spec.ts
?? src/core/fuzz/bondSaveFuzz.spec.ts
?? src/core/fuzz/alchemySalvageFuzz.spec.ts
```

工作区里的 `src/data/*` 与 `docs/{design,development}.md` 改动是并行数据减量任务的行号
刷新，不属于本组；本组的 7 个文件已单独确认。

## 反例搜猎（第四组：成就日课 / 渡劫天时 / 转世道果）

### 为什么是这三组

本组的选取标准是**状态最密**，不是候选列表最长。转世 / 道果是游戏里唯一一次
不可撤销的交割（玩家、资源、背包、功法、世界、道侣、命题与两三本账同拍落账）；
成就 / 日课是跨会话的计数器与领取状态；渡劫 / 天时是 21 境 × 9 条人间天时（界外另有
三池）上的决策读数。坊市寄卖 / 贡器的状态是两条数组加时间戳，既有 `market.spec` /
`bounty.spec` / `readOnlySettle.spec` 已覆盖生成、换货、过期、重复格号与只读闸，
本组没有把它排进来。

| 模块 | 本轮文件 | 输入空间 | 既有判据为什么没覆盖 |
| --- | --- | --- | --- |
| 成就 / 日课 | `achievementDailyFuzz.spec.ts` | `(境界, 是否满级, 当日计数器向量, 日课日期 / 基准 / 已领, 凝魂入口的真实动作)`；真 store + 真器魂入口 + 真日课板 | `engineDailyParity` 对账结算搬库、`dailySettleOrder` 守先结算再换期、`apexCultivation.spec` 守满级板「不含突破类目标」。它们只问**形状**，没问「满级玩家真能推动这个计数器吗」；`apexCultivation.spec` 的守卫只检查源码里有 `track("tribulations")` 这个字符串，不检查它在满级时走不走得到 |
| 渡劫 / 天时 | `tribulationWeatherFuzz.spec.ts` | `(major ∈ {8,13,17} 且 sub=9, 游戏日 totalPlaySec, 灵根, 词条)`；天时与劫型都是确定性派生 | `tribulationWeatherParity` 守预览与结算同取目标境、`tribPanelWeatherMajor` 守渡劫面板改读 `tribTargetMajor`、`tribulationWaitPayoff` 守等待收益走 `buildTribulationPlan`。**破境卡上另一条同样按天时算的 `waitPayoff` 没人守**：它仍按 `player.major` 取今日与未来六天 |
| 转世 / 道果 | `reincarnationPreviewFuzz.spec.ts` | `(major, 存量宿慧, lore 认知表, heritage 含不含 daoben, vow 的 JSON 形状)`；真 `prepareReincarnation` / `confirmReincarnation` + 导入链 | `reincarnationConfirm.spec` 已对齐「道果 / **存量**宿慧 / 阶名 / 名号」，但它把 `player.reincarnation.insight` 当作「宿慧总量」，而玩家读到的 `totalInsight()` 是存量 + 认知现量；`carryLore` 补认灵材折的那份现量、`carriesAllLore` 的全带口径、`vow` 的坏档修形都没有判据 |

### 发现清单

| # | 模块 | 结论 | 一句话 |
| --- | --- | --- | --- |
| F14 | 成就 / 日课 | **真缺陷，已修复** | 满级替代日课「每日渡劫」读 `tribulations`，而全仓唯一的累加点在 `attemptBreakthrough` 的成功分支里；满级时该函数第一道门就 `return null` —— 这条替代日课与被它替换掉的「每日破境」同样不可能。改为「每日凝魂」读 `soulsRefined`（满级仍在器魂页凝炼） |
| F15 | 成就 / 日课 | **真缺陷，已修复（低危读数 / 契约）** | 「每日破境」描述写「今日尝试突破 2 次」，但计数只在突破**成功**时累加；两次失败之后日课仍是 0/2。改为「今日破境成功 2 次」，与计数器同源 |
| F16 | 渡劫 / 天时 | **真缺陷，已修复（决策读数）** | 破境卡的「等一天值不值」用 `todayWeather(player.major)` / `upcomingWeather(6, player.major)`，而同一张卡的「此劫」与结算都按目标境 `major + 1` 取天时；跨界三步（8/13/17）上两行报两套天时，未来六天全部来自旧界。改读 `tribulationTargetMajor(player)` |
| F17 | 转世 / 道果 | **真缺陷，已修复（预告读数）** | 转世预告的「来世睁眼即认得 N 味灵材」按阶位上限数，没读 `carriesAllLore`（真仙道痕）；真仙首世转世时它报 0 味，确认后实际认得全部。`carryLorePreview` 增加 `all` 口径并与 confirm 共用 heritageAfter |
| F18 | 转世 / 道果 | **真缺陷，已修复（预告读数）** | 「回照后共有 X 宿慧 / 下一阶尚差 N」只算存量，漏掉确认时 `carryLore` 补认灵材折的现量宿慧；差额恰等于补认灵材数 × 3，补认跨阶时阶名也会报低一阶。预告与交割共用「补认前阶位」的同一个式子 |
| F19 | 转世 / 道果 | **真缺陷，已修复（坏档软锁）** | `player.sanitize()` 不修 `reincarnation.vow`；导入一份 `vow: {themeId:"lt_lishi"}`（缺 `base`）后，`vowProgress()` 抛 `Cannot read properties of undefined`，转世准备与历世页一起崩。修形校验 themeId / base / baseBranches / baseAvenged / broken，坏则 null；`countersDelta` 另加 `base ?? {}` 防御 |

### F14：满级替代日课「每日渡劫」没有满级来源

**最小输入。** 真 store：`major = MAX_MAJOR (20)`、`sub = SUB_LEVELS - 1 (9)` →
`player.atMaxRealm === true`。上一版 `dailyTasksFor(true)` 返回的 `d_trib` 读
`counterKey: "tribulations"`。`breakthroughInfo()` 给 `ready: false`、`reason: "已至大道尽头"`；
`attemptBreakthrough()` 返回 `null`，`quests.counter("tribulations")` 仍为 0；
`settleDailies` 在 `{tribulations: 0}` 上不结算任何条目。

**修复前 / 修复后。**

| 读法 | 修复前 | 修复后 |
| --- | --- | --- |
| 满级日课 | `d_trib` 读 `tribulations`，唯一累加点在满级会返回的突破入口里 | `d_soul` 读 `soulsRefined`，满级玩家仍能在器魂页凝炼 |
| 玩家做完一件事 | 只能永远停在 0/1 | 凝出一枚器魂后 1/1，`settleDailies` 当场结算 |
| 去处链接 | 满级日课指向修行页的「去渡劫」（实际做不掉） | `dailyRouteOf("soulsRefined")` 指向 `/souls`「去凝魂」 |

**证据链。** `src/core/breakthrough.ts` 里 `if (!info.ready) { … return null; }` 在
`attemptBreakthrough` 开头；`track("tribulations")` 在 `if (success)` 分支内。
全仓 `rg 'track\("tribulations"\)'` 只有这一处。`data/quests.ts` 的
`APEX_DAILY_SUBSTITUTE` 注释与 `docs/design.md` 的「满级之后日课里不许有做不到的那一条」
都写「满级玩家仍会为天界试炼与远征渡劫」，但 `celestial*` / `expedition` 并没有另一条会
`track("tribulations")` 的渡劫入口。

**为什么既有判据没挡住。** `src/core/apexCultivation.spec.ts` 的第四条形如
`expect(readSource("src/core/breakthrough.ts")).toContain('track("tribulations")')` ——
它守的是「源码里有这个字符串」，不是「这行代码在满级时走得到」。这是「判据守的是清单，
不是产品」的又一例。

**可达性与影响。** 走到「混沌道祖·圆满」的玩家每天都会看到一条做不掉的日课，
与它替换掉的「每日破境」是同一种不可能；替代项的赏格（6 悟道）也永久拿不到。

**修复。** `data/quests.ts` 的 `APEX_DAILY_SUBSTITUTE` 改成 `d_soul` /「每日凝魂」/
`今日凝炼 1 枚器魂` / `counterKey: "soulsRefined"`；`ui/dailyRoutes.ts` 的
`soulsRefined` 去处从 `/character`「去炼魂」改成 `/souls`「去凝魂」；
`apexCultivation.spec` 的守卫补成「有 track 点 + 入口不读 `atMaxRealm` + 不再选
`tribulations`」；`achievementDailyFuzz.spec.ts` 走真 `refineEquipment`，断言满级玩家
凝魂后日课结算。

### F15：「每日破境」的「尝试」只数成功

**最小输入。** 日课板状态 `{period:"2026-01-01", base:{}, claimed:[]}`，今天的计数器是
`{breakthroughFails: 2, breakthroughs: 0}`（两次失败、零次成功）。

**修复前 / 修复后。**

| 读法 | 修复前 | 修复后 |
| --- | --- | --- |
| 描述 | 「今日尝试突破 2 次」 | 「今日破境成功 2 次」 |
| 两次失败 | `settleDailies` 返回空，仍是 0/2 | 仍是 0/2（描述已说清是「成功」） |
| 两次成功 | 结算 | 结算（不变） |

**证据链。** `src/core/breakthrough.ts` 成功分支 `track("breakthroughs")`；失败分支
`track("breakthroughFails")`。`data/quests.ts` 的 `d_break` 读 `counterKey:"breakthroughs"`。
成就「累计突破」也读同一个键，故不能把计数器简单改成失败也算成功（那会让成就虚高）。

**可达性与影响。** 高境界突破失败是常态；修复前玩家试了两次、失败两次，看到 0/2，
会以为「没试过」。这是低危读数 / 契约缺陷，没有资源损失。

**修复。** 只改 `data/quests.ts` 的描述，不动判定与成就口径：
「今日尝试突破 2 次」→「今日破境成功 2 次」。`achievementDailyFuzz.spec.ts` 同时钉住
「失败两次不结算、成功两次结算」。

### F16：破境卡的「等一天」按旧界天时算

**最小输入。** `major = 8`（人间界最后一境）、`sub = 9`（大关）、`totalPlaySec = 123`
（第 0 个游戏日）。此时 `todayWeather(8) = lingyu`（人间池），
`todayWeather(9) = xianyu`（仙界池）；`upcomingWeather(6, 8)` 给出
`lingyu / xiaguang / leiming / gangfeng / yueshi / chiyang`（全是人间池 id），
而仙界池只有 `xianyu / ziqi / xianjie`。

**修复前 / 修复后。**

| 位置 | 修复前 | 修复后 |
| --- | --- | --- |
| 「此劫」一格 | `currentTribulationPlan` 按 `todayWeather(targetMajor)` 取：本例 `xianyu` → `thunder`，把握 0.2781 | 同左（本来正确） |
| 「等一天」一行 | 今日按 `lingyu` → `ironbody`、把握 0.2906；未来六天全部来自人间池 | 今日按 `xianyu` → 与「此劫」同一个劫；未来六天来自仙界池 |
| 真正去渡劫 | 结算按 `targetMajor` 取 `xianyu` | 同左；三者同源 |

**证据链。** `BreakthroughCard.vue` 的 `waitPayoff` 修复前写
`todayWeather(player.major)` 与 `upcomingWeather(6, player.major)`；同一文件的
`nextTribPreview` 已按 `player.major + 1`，`currentTribulationPlan` 与
`runTribulation` 都按 `targetMajor`。这与 `tribPanelWeatherMajor.spec` 修掉的
`TribulationPanel` 是同一形状：那一次只修了面板，没修破境卡。

**可达性与影响。** 每一世只有三次跨界大关（8→9、13→14、17→18），恰好是玩家最会
反复看破境屏的三次；「等一天」会用旧界的未来六天给出一个在新界根本不存在的等待建议，
而今日把握也与「此劫」那一格对不上。

**修复。** `waitPayoff` 里 `todayWeather(targetMajor)` 与
`upcomingWeather(6, targetMajor)`（`targetMajor` 就是
`tribulationTargetMajor(player)`）。回归覆盖三个跨界点：8→9、13→14、17→18。

### F17：转世预告的灵材数漏了真仙道痕

**最小输入。** `major = 9`（真仙）、存量宿慧 0、heritage 为空、lore 为空。
`prepareReincarnation()` 的 `heritageGained = "daoben"`（真仙道痕），
上一版 `knownMaterials = 0`；`confirmReincarnation(null, null)` 之后
`lore.materialLore` 里 16 味灵材全为 1，弹窗脚注「来世睁眼即认得 0 味灵材」，
同屏的传承说明却写着「所有灵材」。

**修复前 / 修复后。** 修复前 `view.knownMaterials = 0`、确认后实际 16；
修复后预告与确认后一致，均为 `MATERIALS.length`。

**证据链。** `core/reincarnation.ts` 的 `knownMaterials: carryLorePreview(stageAfter)`；
`confirmReincarnation` 用 `carryLore(stage, carriesAllLore(player.reincarnation.heritage))`，
且先 `addHeritage(view.heritageGained)` 再 `carryLore`（同一段代码的 `gongfaKeep`
预告已经按「含本世新锻传承」的 heritageAfter 算过，注释也写明这个先后）。
`carryLorePreview(stage)` 没有 `all` 参数，只按 `stage.knownMaterialRank` 数。

**可达性与影响。** 真仙首世转世就会锻出真仙道痕；之后任何一世持有它时同样。
预告少报，玩家会低估来世的认知底账；同屏两句话互相打脸。

**修复。** `carryLorePreview(stage, all = false)`：`all` 为真时返回
`MATERIALS.length`。`prepareReincarnation` 先算
`heritageAfter = heritageGained ? [...heritage, heritageGained] : [...heritage]`（与
`gongfaKeep` 同一处口径），把 `carriesAllLore(heritageAfter)` 传进预览。

### F18：转世预告的宿慧与阶名漏了「睁眼补认」的现量

**最小输入 A。** `major = 4`、存量宿慧 85、lore 为空、heritage 为空。
上一版 `prepareReincarnation()` 给 `insightAfter = 95`（85 + `lifeInsight(4)=10`）、
`toNextStage = 165`、`stageName = "熟知凡间"`；确认后
`totalInsight() = 107`（补认 4 味 rank≤2 的灵材 × 3），下一阶尚差 153。

**最小输入 B（阶名跨阶）。** `major = 4`、存量宿慧 245 → 上一版预告
`insightAfter = 255`（阶 1「熟知凡间」）；确认时补认 4 味 +12 → 实际
`totalInsight() = 267`（阶 2「熟知修仙界」）。

**修复前 / 修复后。**

| 读数 | 修复前 | 修复后 |
| --- | --- | --- |
| 回照后共有 | 只算存量；A 95、B 255 | 含补认现量：A 107、B 267 |
| 下一阶尚差 | 按偏低的总额算（A 165） | A 153 |
| 阶名 / 阶迁 | A 两处同阶；B 预告「熟知凡间」、实际「熟知修仙界」 | B 预告「熟知修仙界」，`stageAdvanced=true` |

**证据链。** `prepareReincarnation` 旧版 `insightAfter = totalInsight() + review.insightGained`；
`confirmReincarnation` 在 `addInsight(r.insightGained)` 之后还有
`carryLore(stage, …)`，它会 `advanceLore(m.id, 1)`，而 `loreInsight` 对认知层 ≥1 的
每味灵材计 3 点。`reincarnationConfirm.spec` 的「宿慧总量」旧断言读的是
`player.reincarnation.insight`（纯存量），所以一直没发现现量这一半（本轮已改为
`totalInsight()`）。

**可达性与影响。** 任何「转世时补认了新材料」的玩家都会偏低：阶位刚够、材料还没认全时
最明显；真仙道痕把差额放大到 48。玩家据此判断「离下一阶还差多少」，会高估距离；
在少见的跨阶输入上还会读到低一阶的阶名。属于**少报**而不是多报，不会白送资源。

**修复（根因，不调数字）。** 新增 `carryLoreInsight(stage, all)`：只数「会被补到认知层 1」
的灵材（已认得的不会再涨），每味 +3，与 `carryLore` 的 `advanceLore(id, 1)` 同源。
`prepareReincarnation` 分两层算：
`preCarryInsight = totalInsight() + review.insightGained` → `carryStage = stageAt(preCarryInsight)`；
`insightAfter = preCarryInsight + carryLoreInsight(carryStage, allLore)`；
`stageAfter = stageAt(insightAfter)`、`toNextStage`、`stageAdvanced` 都用补认后的总额。
补认只按**补认前**的阶做一次，不迭代到收敛。`confirmReincarnation` 另算同一个
`stageForCarry = stageAt(totalInsight() + review.insightGained)`（在任何加减宿慧之前），
`carryGongfa` / `carryLore` 都用它 —— 不能读 `view.insightAfter`（它已是补认后的展示总额），
否则确认侧会多补认一阶，与预告的 `knownMaterials` / `gongfaKeep` 分叉。

### F19：坏档的 `vow` 没有修形，`vowProgress` 抛错

**最小输入。** 导入信封（导入门槛只要求 `data.player` 与 `data.game` 是对象）：

```text
{game:"xuanshu", version:2, exportedAt:<now>,
 data:{game:{started:true}, player:{major:3,
   reincarnation:{vow:{themeId:"lt_lishi"}}}}}
```

导入返回 `null`（通过）；旧版 `player.sanitize()` 与 `sanitizeOfflineInputs()` 之后
`reincarnation.vow` 仍是 `{themeId:"lt_lishi"}`；`vowProgress()` 抛
`TypeError: Cannot read properties of undefined (reading 'explores')`。
`prepareReincarnation()` 在 `reviewLastLife` → `vowResult()` → `vowProgress()` 处同样抛错。

**修复前 / 修复后。**

| 读法 | 修复前 | 修复后 |
| --- | --- | --- |
| 启动修形后的 vow | 原样保留 `{themeId:"lt_lishi"}` | `null`（形状不完整，整块作废） |
| `vowProgress()` | 抛 `reading 'explores'` | 返回 `null`，不抛错 |
| `prepareReincarnation()` | 在 `reviewLastLife` 抛错 | 正常出预览 |

**证据链。** `stores/player.ts` 的 sanitize 里 reincarnation 分支重建了
`count / daoFruit / talents / heritage / insight / lives / vow / trial / bonds /
heritageUses / peakMajor`，其中旧版 `vow: r?.vow ?? null` 只做空值兜底，不修形状。
`core/samsaraService.ts` 的 `countersDelta` 把 `vow.base` 原样传给
`deltaSince`；库的 `deltaSince` 只容忍「缺某个键」，不容忍整个 base 为 `undefined`。

**可达性与影响。** 手改 / 导入半损坏档（F2/F8/F12 同一口径）；以及将来
`LifeVow` 增删字段时，老档里正挂着的 `vow` 可能缺新字段。受影响的存档每次打开历世页
都会在 computed 里抛错，兵解 / 死亡转世入口也会在准备阶段抛错 —— 这不是少显示一行，
而是**这一世的转世流程软锁**。

**修复。** `stores/player.ts` 新增 `sanitizeVow`：`themeId` 必须在 `LIFE_THEMES` 里、
`base` 必须是对象（`asNumberRecord(…, 0)`）、`baseBranches` / `baseAvenged` 缺省取 0、
非有限负数则整块作废、`broken` 非布尔则作废；不满足则 `null`。
`core/samsaraService.ts` 的 `countersDelta` 另加 `base ?? {}` 防御，不让只读函数把
坏档的代价放大。

### 误报排除与边界（不另计缺陷）

| 标签 | 模块 | 结论 | 排除理由 |
| --- | --- | --- | --- |
| B7 | 转世 / 道果 | 边界（不另计） | F18 是**少报**不是多报：修复前也不会多发宿慧、不会改变 `carryLore` 实际补认的灵材数；`nextLinggen` / `aptitudeFloor` 的快照口径本身是对的（确认页读的是 prepare 那一刻的输入，与 WYSIWYG 一致） |
| B8 | 转世 / 道果 | 边界（不另计） | F17 的少报同样不改变确认后的认知；`knownMaterials` 的「含已认得」口径（`rank ≤ 阶位 || 已认得`）是对的，缺陷只在漏了 `all` |
| — | 渡劫 / 天时 | 误报排除 | 「未来六天里有些天时重复」不是缺陷：界外池只有三条，六天里重复是正常抽样；缺陷是「池子取错界域」，不是重复 |
| — | 成就 / 日课 | 误报排除 | 「满级玩家不能突破」本身是设计（`atMaxRealm`），不是缺陷；缺陷是替代日课选了一个只有突破才能推动的计数器 |
| — | 成就 / 日课 | 误报排除 | `d_break` 若被改成「失败也算成功」会让成就「累计突破」虚高 —— 所以修复选择改描述，而不是把 `breakthroughs` 改成失败也累加 |
| — | 转世 / 道果 | 误报排除 | F19 的坏 `vow` 不是「设计接受半损坏档」：sanitize 的职责就是修成形；坏 `vow` 的代价是转世流程软锁，不是缺一行显示 |

### 旧实现复现与故障注入

每条都单独把对应产品文件回退到 HEAD（修复前）→ 跑本组 spec → 确认点名红 →
恢复修复版 → 再跑绿。产品文件用 `git checkout -- <file>` 回退、`cp` 恢复；
工作区最终 `git diff` 与修复内容一致，未提交 git。

| 注入的旧行为 | 跑哪条 | 当场结果（节选） | 恢复后 |
| --- | --- | --- | --- |
| `data/quests.ts` 回退：满级日课读 `tribulations`、d_break 描述「尝试」 | `achievementDailyFuzz.spec.ts` | F14：`满级日课里没有 d_soul — expected undefined to be defined`；F15：`expected '今日尝试突破 2 次' not to contain '尝试'` | 绿 |
| `BreakthroughCard.vue` 回退：`waitPayoff` 用 `player.major` | `tribulationWeatherFuzz.spec.ts` | F16：`expected 'const waitPayoff = computed(…)' not to match /todayWeather\(\s*player\.major\s*\)/` | 绿 |
| `samsaraService.ts` + `reincarnation.ts` 回退：预告只算存量、`knownMaterials` 无 `all` | `reincarnationPreviewFuzz.spec.ts` | F17：`expected +0 to be 16`（两处）；F18：`expected 95 to be 107`、`expected 165 to be 153`、`expected '熟知凡间' to be '熟知修仙界'`、差额 `expected 12 to be +0` | 绿 |
| `stores/player.ts` 回退：不修 `vow` | `reincarnationPreviewFuzz.spec.ts` | F19：`expected { themeId: 'lt_lishi' } to be null`（两处）；修复前的崩溃读数另见本页顶部报告：`Cannot read properties of undefined (reading 'explores')` | 绿 |

### 运行结果与范围

```text
bun run test -- src/core/fuzz                  Test Files  13 passed (13)
bun run test -- <本组相关既有 spec 24 个>        Test Files  24 passed (24)
bun run type-check                             exit=0
bunx vp lint <本轮 9 个产品/测试文件>            0 warning / 0 error
bunx vp fmt --check <本轮 9 个产品/测试文件>     All matched files use the correct format
```

未跑全量 test。本批改动以下路径，未提交 git：

```text
 M src/data/quests.ts
 M src/ui/dailyRoutes.ts
 M src/components/cultivation/BreakthroughCard.vue
 M src/core/engineDailies.ts
 M src/core/samsaraService.ts
 M src/core/reincarnation.ts
 M src/stores/player.ts
 M src/core/apexCultivation.spec.ts
 M src/core/reincarnationConfirm.spec.ts
 M docs/design.md
 M docs/development.md
 M docs/verification/property-tests.md
 M docs/verification/invariants.md
?? src/core/fuzz/achievementDailyFuzz.spec.ts
?? src/core/fuzz/tribulationWeatherFuzz.spec.ts
?? src/core/fuzz/reincarnationPreviewFuzz.spec.ts
```

`bun scripts/docs-check.mjs` 现在只剩 README / `docs/development.md` 的全量 spec 数
（989 → 992、本作 909 → 912）—— 正是本批新增 3 个 spec 的规模数。这两个计数由 Lead
统一收口，不在本组改动范围内。工作区里 `docs/verification/performance.md` 的改动是
并行任务的，不属于本组。

## 反例搜猎（第五组：道侣关系后续 / 试炼门数 / 收徒门庭）

### 为什么是这三组

前四组多在**单个机制**的输入空间里找反例；这一轮选的是「**两段之间的接口**」——
状态已经变了，而同一屏 / 同一个函数还在按旧状态说话。三条缺陷里两条属于这一类，
第三条是同一件内容事实（「试炼有几门」）在界面上的几份副本。

| 模块 | 本轮文件 | 输入空间 | 既有判据为什么没覆盖 |
| --- | --- | --- | --- |
| 道侣关系后续 | `bondFollowupFuzz.spec.ts` | `(stage, 三维, shared, opportunities, nextEventAt, doneEvents 子集, fallen, departed, pendingEventId, intent{ripeness, responses, settled, intentPending}, 四个情境位)`；真 store + 固定种子随机游走 | `bondQuiet.spec` 只守 `bond-quiet` 那一块的四种处境；`bondEventGap.spec` 只守「读数取自 `opportunities` / `nextEventAt` 且接进了界面」，没问「历尽之后还该不该报」；`bondIntent.spec` 的「她离开或陨落后不再有意图」只断言 `sparkIntent`，没断言 `speakIntent` |
| 试炼 · 首通读数 | `trialFirstClearFuzz.spec.ts` | 门数 N ∈ {列数, 2×列数, 2×列数+2} × 三档断点（390 / 960+ / 200%）；`TRIALS` 内容轴（id / 锚点层级 / 首通赏 vs 门票 / 连战与规则）；`trialRecords` 的坏形状 | `trialForecast.spec` 逐位比对预览与真打、`property/trialResidual.spec` 守重复通关不发赏、`trialAxisTruth` / `trialDocListing` 守锚点与手册；**没有一条问「试炼有几门」这件事在界面上有几份副本** |
| 收徒 · 门庭编排 | `apprenticeRosterFuzz.spec.ts` | `(archId × spec × level 1..20 × 出发 major 0..20 × 完工偏移 × 门庭组成 × 库存水位)`，外加任意坏 JSON 形状 | `apprenticeService.spec` 守纯计算（倍率 / 寻宝取丹 / 排序）、`stores/apprentice.spec` 守单步编排、`readOnlySettle.spec` 守只读闸；**没守「出发档锁定跨升境」「收割幂等」「按钮 / 卷首 / 落库读同一份派发计划」** |

### 发现清单

| # | 模块 | 结论 | 一句话 |
| --- | --- | --- | --- |
| F20 | 道侣关系后续 | **真缺陷，已修复（决策读数）** | 七件共同事件全历尽后，`bondQuietLine` 已判 `exhausted`，而同一屏的 `bondEventGap()` 仍返回 `{have, need}`——弹窗继续写「已在眼前，下一程便会遇上」。第 389 轮修 `bond-quiet` 时漏掉的同一屏另一半 |
| F21 | 道侣关系后续 | **真缺陷，已修复（状态）** | `speakIntent()` 没有 `fallen / departed` 门，而 `sparkIntent` / `respondIntent` / 界面 `herIntent` 都有。她殒落或离开后仍会开口、写 `intentPending`，界面又把这句话过滤掉——玩家只收到一条 toast，永远没有可回应的按钮 |
| F22 | 试炼 · 首通读数 | **真缺陷，已修复（无障碍 / 版式 / 文案）** | 试炼从八门补到十门（`64989ac9`）后，三处仍按八门写：门印名录 `aria-label="八场天道试炼"`、终局印记 hint「八门试炼」、桌面门印谱 `nth-child(n + 5)` 把第二行（第 9、10 枚）的上分隔线也清零 |
| A1 | 收徒 · 门庭编排 | 无新反例（守卫） | 跨会话编排的五组不变量全绿：出发档锁定、收割幂等、收徒价格与槽位、一键派发同源、坏档修形。交付守卫 + 一次故障注入（旧实现忽略出发档会红） |

### F20：历尽之后「下一次际遇」还在许诺

**最小输入。** 真 store 里一份合法道侣，`stage = "daolv"`、三维过线、`doneEvents` 取
`BOND_EVENTS` 全部 id、`opportunities = 10`、`nextEventAt = 0`。

**修复前 / 修复后。**

| 读法 | 修复前 | 修复后 |
| --- | --- | --- |
| `availableBondEvents()` | `[]`（四路情境位都抽不出东西） | 同左（内容确实用完了） |
| `bondQuietLine({done:7,total:7})` | `exhausted`「此世的缘分已尽数走过」 | 同左（第 389 轮已修对） |
| `bondEventGap()` | `{have:10, need:0}` | `null` |
| `useBondOverview().eventShort` | `0` → 弹窗写「已在眼前，下一程便会遇上」 | `null` → 那一行整行不出现 |
| 四次 `offerBondEvent` | 全 `null`，机会点 10 → 14 | 同左（机会点照攒，但不再许诺） |

**证据链。** `src/core/daoluService.ts` 的 `bondEventGap()` 此前只挡 `fallen / departed /
pendingEventId` 三种，不读「还剩几件没历」；`core/bondQuiet.ts` 的 `bondQuietLine`
已经在第 389 轮补了 `done >= total` 的 `exhausted` 一档，两处读同一份 `doneEvents`
却给出两种结论。`BondDialog.vue` 的「下一次际遇」一行读 `eventShort`（
`useBondOverview.ts:59`），而它所在的 `bond-now` 分支条件是
`herIntent || pendingEvent || lastEventText`——**刚选完最后一件事件的同一会话里**
`lastEventText` 非空，于是这一行会真的出现在屏幕上；关掉再开（`watch(props.open)`
清空 `lastEventText`）才切到 `bond-quiet` 的「已尽」。

**为什么既有判据没挡住。** `bondEventGap.spec` 那几处都在守「读数取自两个真字段」
与「函数里还有没有那几句守卫」，没有一条构造「全历尽」这一档；`bondQuiet.spec` 只读
`bondQuietLine` 的输入输出。两套判据各自绿，中间那个接口没人看。

**可达性与影响。** 一世走完七件共同事件即可（玩家「这一世没别的事了」那一刻正是
会反复打开道侣帖的时候）。影响是**读数**：玩家被告知还有下一件，而实际上不会再有。
与第 389 轮「终点不该被写成中转站」是同一形状的第二个入口。

**修复。** `bondEventGap()` 在 `BOND_EVENTS` 每一件都已在 `doneEvents` 时返回 `null`；
只判**永久**的历尽，不碰「阶位未到、事件池暂时为空」那种临时的零（那时 `shared`
还没攒上去，并肩相遇会开新事件，与 `bondQuiet` 的两种「零」同一口径）。
回归：`bondFollowupFuzz.spec.ts` 的 D1 那组（历尽 / 同屏 `eventShort` / 边界），
并把 `bondEventGap.spec` 里三处按字符数截函数体的写法改成「切到下一个 `export`」——
它们原先按 600/700 字符截，补一段注释就误报「返回的不是 `{have, need}`」。

### F21：殒落或离开之后她仍会开口

**最小输入。** 真 store 里一份合法道侣：`stage = "daolv"`、`intent` 的 `ripeness`
过 `willSpeak` 门槛（例如 `2`）、`intentPending = false`，然后分别把 `fallen` /
`departed` 置 `true`。

**修复前 / 修复后。**

| 读法 | 修复前 | 修复后 |
| --- | --- | --- |
| `speakIntent()` | 返回她的台词，`raised +1` | `null` |
| 关系里的 `intentPending` | `true` | 仍为 `false` |
| `pendingIntent()` | 返回那句话（一个没有界面能回应的待答状态） | `null` |
| `respondIntent("accept")` | `null`（她已不在，回应入口也守住了） | 同左 |
| 下次战斗里的 `maybeEncounter` | 每场仍调 `speakIntent()`，只弹一次 toast | 仍会调用，但不再产生任何东西 |

**证据链。** `sparkIntent`、`respondIntent`、界面侧的 `useBondOverview.herIntent`
（`src/composables/useBondOverview.ts:30`）都按 `fallen / departed` 拦住，只有
`speakIntent()` 没有；而 `exploration.ts:564` 在 `maybeEncounter` 里**每场战斗**
都调它一次（不判死活）。`BondDialog` 读的是 `herIntent`（已过滤），故这句话没有
任何可回应的落点——`pendingIntent` 却真的被写成了非空，且 `speakIntent` 的
「已在等回应就不重复开口」会把它永久钉在 `true`。

**为什么既有判据没挡住。** `bondIntent.spec` 的「她离开或陨落后不再有意图」只断言
`sparkIntent("shared")` 返回 `null`——**判据只守了那一半**。这是本仓反复记过的
「清单型 / 一边型判据」的又一个实例。

**可达性与影响。** 长期同行的意图酝酿到过线（`shared` 每次 +0.12、`omen` +0.35，
门槛 0.75~1.35），随后在「共命之险」殒落、或负向选择让她离开；下一场历练战斗就会
出现一条「她忽然停下……」的 toast。玩家读到的不是「她死了」，而是「她死了还在说
话」；`pendingIntent` 留在存档里也再不会有人清。

**修复。** `speakIntent()` 开头补 `if (b.fallen || b.departed) return null`（与
`sparkIntent` / `respondIntent` 同一道门）。`maybeEncounter` 的调用点不改——
守卫收在函数里，避免以后多一个调用方又漏。回归：`bondFollowupFuzz.spec.ts` 的
D2 那组（殒落 / 离开 / 正常同行仍能开口）。

### F22：试炼补到十门后，三处仍按八门写

**事实。** `TRIALS` 自 `64989ac9`（「试炼补两个端点」）起是**十门**：在原有八门之外
补了 `chengxin`（tier 21）与 `zhongmo`（tier 31）。该提交同步改了 `layout-check.mjs`
四条版式判据与 `usage.md` 的两处数量，但下面三处漏了：

| 位置 | 修复前 | 修复后 |
| --- | --- | --- |
| `TrialPanel.vue` 门印名录的 `aria-label` | 字面量「八场天道试炼」 | `` :aria-label="`${TRIALS.length} 场天道试炼`" `` |
| `core/apex.ts` 的 trial 去处 hint | 「八门试炼与四程挑战书……」 | 「天道试炼与四程挑战书……」（不带数字） |
| `celestial.css` 桌面档上分隔线 | `.celestial-trial-seal:nth-child(n + 5) { border-top: 0 }` | `.celestial-trial-seal:nth-child(-n + 8) { border-top: 0 }` |

**为什么第三处是版式缺陷而不是「改一下数字」。** 桌面档 `grid-template-columns:
repeat(8, …)`：十枚门印铺成 8 + 2 两行。旧规则把**从第 5 枚起**的上分隔线全部清零，
那在「八枚恰好一排」时正确；十枚时第 9、10 枚（第二行）的上框也被清零，第二行与第一行
糊在一起。基础规则（手机四列）与 200% 档（两列）用的是「从第二行起都有线」的写法，
所以只有桌面档坏——**它把「当时正好八门」写进了版式**，与 `64989ac9` 修掉的四条
版式判据是同一个毛病。

**证据链。** 门数实测 `TRIALS.length = 10`（`TRIAL_TOTAL` 同源）；CSS 规则用
`trialFirstClearFuzz.spec.ts` 里一个小求值器直接从 `celestial.css` 求值：把
`@media` 条件、`nth-child(…)` 与声明按源序叠起来，对「门数 × 断点」逐格算
`border-top / border-left`。修复前它当场点名「1280 桌面 16 门:第 2 行第 9 格与上一行
之间没有分隔线」；手机四列与 200% 两列同条件下全绿（与人工推断一致）。

**可达性与影响。** 十门全部对真仙以上玩家可见；`aria-label` 影响读屏用户
（听到的场次与门印数对不上），终局印记是混沌道祖必看的一屏，桌面门印谱则是通关
过程中看的最多的一页。都是**显示层**，不改任何结算。

**修复。** aria 读 `TRIALS.length`（消除副本）；hint 去掉数字（第 352 轮
「能不带数字就不带」）；CSS 只清第一行（`-n + 8`，与 `grid-template-columns` 的
8 列同一处口径，行数由件数决定）。回归：`trialFirstClearFuzz.spec` 的 D3a/b/c，
其中 D3c 不钉「十」，而是对多种门数与三档断点守同一条性质——以后再加两门也不会假红。

### 收徒：无新反例，交付的是跨会话编排守卫

`apprenticeRosterFuzz.spec.ts` 在真的 store 上把「派活 → 归来」的整条编排按五类
性质跑了一遍：产出逐项等于 `apprenticeSpoils(archId, spec, 出发 major, 出发等级)`（含灵草
按出发境界定品、灵石按出发档）、差一毫秒不收且收两次不重复入账、收徒扣的正是
`apprenticeRecruitCost` 且付不起时门庭与灵石都不动、一键派发的门类与
`apprenticeDispatchPlan` 同源、任意坏 JSON 形状过 `sanitize` 不抛错且修出的值落在
合法区间。另在数据轴上守了「寻宝取丹随等级单调不降且守 `minRealm`」「每门至少两种
原型」「每境至少一味可炼丹」。

**未发现新反例**。为证明这套守卫不是恒真句，做了一次故障注入：把
`stores/apprentice.ts` 的 `collectFinished` 改成忽略 `task.rewardMajor`、按收割时
的当前境界结算，`apprenticeRosterFuzz.spec.ts` 当场红（见下一节）。本轮产品源码
**没有**因收徒改动。

### 误报排除与边界（不另计缺陷）

| 标签 | 模块 | 结论 | 排除理由 |
| --- | --- | --- | --- |
| B9 | 道侣关系后续 | 边界（口径说明，不改） | 「还差 N 个历练情境」比事件实际出现**早一个情境**：`have = need - 1` 时做 1 个情境只把机会点填到门槛（返回 null），下一个情境才抽事件。但界面是两段式——填满后那一行会变成「已在眼前，下一程便会遇上」，所以读数没有撒谎；源码注释「`have >= need` 时下一次情境就会触发」也与实现一致。只有当「还差 N」被读成「N 步后事件」时才差一，故登记口径、不改产品 |
| — | 道侣关系后续 | 误报排除 | `chooseBondEvent(eventId, …)` 不校验 `eventId === pendingEventId`，看起来能让玩家落定一个没被提供的事件；但全仓唯一调用方 `BondDialog` 只用 `pendingEvent.value.id`（`v-if` 也包在 `pendingEvent` 上），**不可达**。若将来加第二个调用方，该补的是调用约定而不是这条 |
| B10 | 试炼 · 首通读数 | **已修（F67）** | `stores/endgame.sanitize` 对 `trialRecords` 只校验 `clears` 是有限数，不校验 `bestRounds`：导入 `{qisha:{clears:1}}` 后门印写「最佳 NaN 回合」，且 `recordTrial` 的 `Math.min(NaN, rounds)` 永远修不回来。只影响手改 / 半损坏档，本轮未纳入授权修复范围；最小输入与影响已在此登记 |
| B11 | 试炼 · 首通读数 | **已修（clears=0 丢弃）** | `TrialPanel` 的章头「已破」按 `trialRecords[id] !== undefined` 计数，而 `celestialOverview.trialsCleared` / `ApexSeal` 按 `clears > 0` 计数。合法档里 `recordTrial` 只在通关后写，两个口径恒等；只有 `{clears:0}` 这类坏档会让章头多报一门。同 B10，属修形缺口 |
| B12 | 收徒 · 门庭编排 | 边界（设计，不改） | 离线十天归来只结算**一趟**（任务是一次性的，不自动续派）。这是「弟子要你派活」的放置层设计，不是漏算；`collectFinished` 的注释与 `ApprenticeView` 的派活流程都按此写 |
| — | 收徒 · 门庭编排 | 误报排除 | 收徒抽到谁用全局 `rng`，测试里钉不死。于是那两条用例不验「抽到谁」，改验「不重复 / 价格 / 槽位 / 1 级 0 羁绊」这些与随机无关的性质——不是所有随机都该被钉住 |
| — | 试炼 · 首通读数 | 误报排除 | 十门在桌面铺成 8 + 2、最后一行不满 8 枚，**不是**缺陷：`layout-check.mjs` 的 1280 判据在 `64989ac9` 已改成「每行至少 4 列、超出换行」，行数由宽度决定。缺陷只在「第二行没有分隔线」这一处 |

### 故障注入验证（第五组）

每条都先把修复过的产品文件回退到旧行为、跑本组 spec、确认断言点名反例，再恢复。
工作区最终产品文件与修复版逐字节相同（`cmp` 核过），未提交 git。

| 注入的旧行为 | 跑哪条 | 当场结果（节选） | 恢复后 |
| --- | --- | --- | --- |
| `daoluService.bondEventGap` 去掉「全部已历尽」那一支 | `bondFollowupFuzz.spec.ts` | F20：`历尽之后仍在报「还差 N 个情境」: expected { have: 10, need: +0 } to be null`；同屏那条 `expected +0 to be null` | 绿 |
| `daoluService.speakIntent` 去掉 `fallen / departed` 门 | `bondFollowupFuzz.spec.ts` | F21：`人不在了，还会「忽然停下」说一句话: expected { daoluId: 'dl_qingli', … } to be null`；`她已经走了，还在开口` 同 | 绿 |
| `TrialPanel.vue` + `core/apex.ts` + `celestial.css` 回退三处「八」 | `trialFirstClearFuzz.spec.ts` | F22：`aria-label「八场天道试炼」写死了门数，而 TRIALS 有 10 门: expected 8 to be 10`；`hint「八门试炼…」里的门数会随内容增删变成假话`；`1280 桌面 16 门:第 2 行第 9 格与上一行之间没有分隔线: expected 0 to be greater than 0` | 绿 |
| `stores/apprentice.ts` 的 `collectFinished` 忽略 `task.rewardMajor`、按当前境界结算 | `apprenticeRosterFuzz.spec.ts` | A1：`弟子带回的旧界草不许堆进新界档: expected 0 to be greater than 0` | 绿 |

### 运行结果与范围

```text
bun run test -- src/core/fuzz                    Test Files  16 passed (16)
bun run test -- <本组相关既有 spec 19 个>          Test Files  19 passed (19)
bun run type-check                               exit=0
bunx vp lint <本轮 7 个产品/测试文件>              0 warning / 0 error
bunx vp fmt --check <本轮 8 个产品/测试/样式文件>   All matched files use the correct format
```

未跑全量 test，也未跑真浏览器门（`layout-check` / `ui-smoke`）。F22 的桌面分隔线
由上面那个 CSS 规则求值器在「门数 × 断点」上验证，**不是**浏览器实测；
`bun scripts/docs-check.mjs` 现在只剩 README / `docs/development.md` 的全量 spec 数
（992 → 995、本作 912 → 915）—— 正是本批新增 3 个 spec 的规模数，由 Lead 统一收口。

本批改动以下路径，未提交 git：

```text
 M src/core/daoluService.ts
 M src/core/bondEventGap.spec.ts
 M src/components/celestial/TrialPanel.vue
 M src/core/apex.ts
 M src/styles/pages/celestial.css
 M docs/verification/property-tests.md
 M docs/verification/invariants.md
?? src/core/fuzz/bondFollowupFuzz.spec.ts
?? src/core/fuzz/trialFirstClearFuzz.spec.ts
?? src/core/fuzz/apprenticeRosterFuzz.spec.ts
```

## 反例搜猎（第六组：奇门 / 星象 / 洞府灵脉）

### 为什么是这三组

候选池是「奇门 / 阵法、紫微 / 星象、灵脉 / 洞府建筑、炼丹丹方、灵兽性格」。
炼丹在第二、三批已覆盖（保料、溢出、丹方台账），灵兽性格已有 `petPersonality` /
`petTraitBreadth` 等判据，本组取剩下三处**状态最密**的：八门 × 道途 × 世界 ×
契约的规则归并、二十八宿 × 四界 × 44 处地界的全周期、洞府连升与灵脉批量投资的账。

| 模块 | 本轮文件 | 输入空间 | 既有判据为什么没覆盖 |
| --- | --- | --- | --- |
| 奇门 / 八门 | `qimenGateFuzz.spec.ts` | `(门 ∈ GATES × 道途 ∈ {null} ∪ DAO_PATHS × 世界 × 契约)`；另用真 `startWorldExpedition` / `forecastExpedition` 截结算与推演实际收到的规则 | `qimen.spec` 守形状、常道不变与一条门的叠乘；`gateRuleText.spec` 守每门字段都有文案；`phase21.spec` / `decisionAudit` 守**契约**合并后不许与不动相等 —— 没有人问过「门与另一份同字段规则（道途）相遇时还剩多少」 |
| 星象 / 值日 | `astronomyStarFuzz.spec.ts` | 28 个游戏日 × 日内秒偏移 × 四界 × 44 处地界；另用坏档 `starFavor` 真走 `challengeGuardian()` 的 `settle()` | `astronomy.spec` 守数据/轮值/所利一方/在线离线同源；`celestialStarAblation.spec` 的 ×1.25 用的是**测试内局部算式**，没真结算过一次；`stores/endgame.spec` / `badSaveFuzz` 没碰过 `WorldRunState.starFavor` |
| 灵脉 / 洞府建筑 | `dongfuBuildFuzz.spec.ts` | 建筑 `(id × 等级 × 灵石/玄铁余额 × 批量步数)`，余额围绕「下一级成本 × 0.4~3.0」；灵脉 `(主脉 × 各脉点数 × 余额 × 目标脉 × 连投点数)` 同初态跑批量与逐点两条路 | `buildingService.spec` 的「预演 = 真花」只用了一组 `spiritStone = 200`（恰好只够一级，碰巧相等）；`veinService.spec` 从合法状态出发，没有把批量与逐点在同一随机输入上对账 |

### 发现清单

| # | 模块 | 结论 | 一句话 |
| --- | --- | --- | --- |
| F23 | 洞府建筑 | **真缺陷，已修复** | 连升预演每级只对**当前余额**判付不付得起，不递减已模拟花掉的石/铁：0 级聚灵阵持 150 石时印「连升×2 · 共 198 石」，真按只升 1 级、花 60 石 |
| F24 | 奇门 / 八门 | **真缺陷，已修复** | `mergeRules` 的 `perRounds` 旧写法是「先合并者赢」；长生道玩家选休门时，休门**唯一**的规则被整份吞掉（择门等于没择），而界面仍印「每 3 回合 · 回 6% 气血 · 敌方攻势 +5%」 |
| F25 | 星象 / 值日 | **真缺陷，已修复（坏档）** | `worldRun.starFavor` 是持久化字段，修形漏了它、结算又无条件信任：非 starTied 的赤炎天塞 `1e6` 后破界从 60 道源变成 60,000,000，塞 `0` 则把星陨天底赏乘成 0 |
| B13 | 灵脉 | **已修（F70 白名单收紧）** | 灵脉点数修形只把非有限/负数归零，不取整也不封顶：`insight: 3.7` 时折扣按 3.7 算（1.48%），而点数读数与效果按 `floor` 的 3 点算；`gather: 1e6` 的每点效果原样放大。正常投点只写整数且总容量 ≤100 |
| B14 | 星象 | 边界（设计口径，不改） | 离线结算整段只用结算那一刻的游戏日算星象之利（`offline.ts:381` 的注释与 `astronomy.spec` 的在线/离线同源判据都按此口径）；缺席时段不进 `totalPlaySec`，游戏日不在离线中途推进，故不是「少算了一天」 |

### F23：连升预演不递减模拟余额

**最小输入。** `player.major = 0`、`dongfu.levels.array = 0`、
`resources.spiritStone = gn(150)`、`resources.ore = 100000`；面板「连升×5」。

```text
buildingUpgradeBatchCost("array", 5)
  修复前 → { levels: 2, stone: 198, ore: 12, capped: true }
  修复后 → { levels: 1, stone: 60,  ore: 0,  capped: true }
buildingUpgradeN("array", 5)
  两条实现下都 → { levelsGained: 1, stone: 60, ore: 0 }（第二级 138 石 > 余 90 石）
```

**修复前 / 修复后。**

| 位置 | 修复前 | 修复后 |
| --- | --- | --- |
| 预演级数 | 2（第二级单看 138 石 ≤ 150 石） | 1（扣掉第一级后只剩 90 石） |
| 预演总价 | 198 石 · 12 铁 | 60 石 · 0 铁 |
| 卡片按钮（`BuildingLedgerRow.vue` 读同一份 `batch`） | 「连升×2 · 共 198 石 12 铁」——玩家手里只有 150 石 | 「连升×1 · 共 60 石」 |
| 批次预览（`buildingUpgradePreview(..., batch.levels)`） | 「升至 2 级累积净得」 | 「升至 1 级」或整段收起（`lines` 为空） |
| 另一条通道（玄铁） | 聚灵阵 1 级、20 铁：预演报 2 级 / 30 铁，真按只升 1 级 / 12 铁 | 两边均为 1 级 / 12 铁 |

**证据链。** `core/buildingService.ts` 的 `buildingUpgradeBatchCost` 每级只调
`resources.hasStone / hasSmall("ore")` 对**当前余额**判，`stone`/`ore` 只是累加，
从不递减；而 `buildingUpgradeN` 逐级 `spendStone / spendSmall` 真扣，中途见底就停。
`buildingCost` 的增长率是 `BUILDING_COST_GROWTH = 2.3`，故「每一级单看都付得起、
加起来付不起」的窗口很宽（第二级成本落在持有量的 `[1, 3.3)` 倍之间）。既有判据选
`200 石 / 1 级` 时，下一级 138 石之后没有第二级可算，刚好绕过这段。

**可达性。** 开局把聚灵阵从 0 升到 1 要 60 石（首级免玄铁），余 90 石时人人都处在
这个窗口；玄铁 12/18/24 的递增在 1 境后同样常见。只影响读数/承诺，不吞资源
（按下去只升 1 级、只扣 60 石）。

**修复。** `buildingUpgradeBatchCost` 增加模拟余额 `stoneLeft / oreLeft`，每算一级
先按 `gte` / `>=` 判、再 `subClamp` / 递减；与 `buildingUpgradeN` 的逐级真扣同一条账。

### F24：长生道 + 休门时 `perRounds` 被先合并者整份吞掉

**最小输入。** `endgame.daoPath = "longevity"`、`player.major = 9`、赤炎天、`gateId = "xiu"`。

```text
expeditionRules(world, run{gateId:"xiu"}) 的 perRounds
  修复前 → { interval: 5, playerHealPct: 0.04, playerShieldPct: 0.04, enemyAtkGrowth: 0.06 }  ← 长生道
  修复后 → { interval: 3, playerHealPct: 0.06, playerShieldPct: 0,    enemyAtkGrowth: 0.05 }  ← 休门
不择门（gateId:null）时两边都 → 长生道那份
```

**修复前 / 修复后。**

| 位置 | 修复前 | 修复后 |
| --- | --- | --- |
| `forecastExpedition("chiyan", null, "xiu")`（长生道） | 与不择门逐字段相同（`difficulty` / `stars` / `viableStyles` 全同） | 推演收到的规则带休门那份（截 `runGauntlet` 入参） |
| `startWorldExpedition("chiyan", null, "xiu")` 的实战 | `resolveCombat` 收到长生道那份 | 收到休门那份（截 `resolveCombat` 入参） |
| `markRules(道痕{ daoPathId:"longevity", context:{gateId:"xiu"} })` | 长生道那份（忆战改了当年） | 休门那份 |
| `ExpeditionPanel.vue:453` / 界域志的「行军一指」 | 仍印「每 3 回合 · 回 6% 气血 · 敌方攻势 +5%」——与结算对不上 | 同一句，现在与结算一致 |

**证据链。** `core/gauntlet.ts:284` 旧写法 `perRounds: a.perRounds ?? b.perRounds`：
`perRounds` 是整份对象，先合并者赢。`core/expedition.ts` 的 `chainRules` 顺序是
`currentDaoRules() → world.rules → pactRules → gateRulesOf → node.rules`，长生道在前，
于是休门整份被丢。全仓只有两处产出 `perRounds`：长生道（`data/endgame.ts:120`）与
休门（`data/qimen.ts:57`）—— 正是这个组合。修法由 Lead 定口径：**后合并的整份覆盖
先前的**，与链顺序表达的优先级一致 —— 玩家对本趟的显式临时选择（门 / 节点）压过
道途的常驻节奏。`gauntlet.spec.ts` 里原先断言「取先声明的」的那条用例改成新契约
（并补单边声明不丢）。

**可达性。** 六条道途之一 × 八门之一，门免费、可选常道；只要选长生道再选休门，
每一趟远征都走这条路。无资源损失，但「八门择一」的取舍与界面承诺同时失效。

**修复。** `mergeRules` 的 `perRounds` 改为 `b.perRounds ?? a.perRounds`，注释写明
「整份节奏、后者覆盖」。道途卡上的长生印在本趟被门规则替代（不择门时仍是长生印），
这是设计口径而不是道途失效。

### F25：坏档 `starFavor` 未修形，结算无条件信任

**最小输入。** 一份合法 `WorldRunState`（`worldId:"chiyan"`、`layer:3`、其余字段齐全）
把 `starFavor` 改成 `1e6`，走导入/手改档（导入门槛只要求 `data.player` 与 `data.game`
是对象，与本页 F2/F8/F12/F19 同一口径）。

```text
endgame.sanitize() 之后
  修复前 → starFavor 仍是 1000000（其余 5 个数值字段都修了）
  修复后 → 1.25（有限、落在 [1, 1.25]）
challengeGuardian() 胜利后
  赤炎天（starTied 为假）· 修复前 → 60,000,000 道源；修复后 → 60
  星陨天（starTied）  · 修复前 → 65,000,000；修复后 → 81（= floor(65 × 1.25)）
  星陨天 + starFavor 0 · 修复前 → 0；修复后 → 65
```

**修复前 / 修复后。**

| 读法 | 修复前 | 修复后 |
| --- | --- | --- |
| `sanitize()` 后的 `starFavor`（输入 1e6 / 0 / −5 / NaN / ∞） | 原样（1e6 / 0 / −5 / NaN / ∞） | 1.25 / 1 / 1 / 1 / 1 |
| 非 starTied 世界破界 | 乘数照乘（1e6 ⇒ 6000 万） | 恒 1 |
| starTied 世界破界 | 任意值照乘（0 ⇒ 底赏 0） | `clamp(1, 1.25, starFavor ?? 1)` |
| 正常启程写入的值 | 1 / 1.25 | 不变（`world.starTied && starBoon` 才有 1.25） |

**证据链。** `stores/endgame.ts` 的 `sanitize` 重建 `worldRun` 时修了 `layer` /
`bonus` / `carriedHpPct` / `totalRounds` / `winStacks` 五个数，`...run` 把
`starFavor` 原样留下；`core/expedition.ts` 的 `settle` 旧写法
`const starFavor = run.starFavor ?? 1` 不看 `world.starTied`。星象的 ×1.25 是唯一
乘进破界道源的持久化数值（`STAR_FAVOR_REWARD_MULT`）。

**可达性。** 手改/半损坏档（本仓明确接受并靠 sanitize 修形）；正常路径只可能 1 或
1.25。影响是道源账（可白拿任意道源，或把星陨天底赏乘成 0），不改其他资源。

**修复。** 两处都改：`stores/endgame.ts` 把 `starFavor` 夹成有限且 ∈[1, 1.25]；
`core/expedition.ts` 的 `settle` 按 `world.starTied ? clamp(1, 1.25, starFavor ?? 1) : 1`
再取一次 —— 世界与钩子的对应只有结算侧知道，修形只能保证形状。

### 误报排除（不按缺陷计）

- `todayMansion(NaN)` 会取到 `MANSIONS[NaN] === undefined` 并在读 `.image` 时抛错，
  看着像坏档缺口；但 `totalPlaySec` 只住在 game.store，`sanitize()` 用
  `asFiniteNumber` 把任意非有限值收敛为 0，导入/启动链先修形再渲染，故不可达。
  本组只留一条守卫钉住这一跳，不把它写成产品缺陷。
- `buildingUpgradeBatchCost` 在「一级都升不起」时 `capped=false`（定义是
  `levels > 0 && levels < totalCount`），不是漏报；随机对账里按同一定义断言。
- F24 的全组合矩阵在修复后 1080 格全过；全仓只有长生道与休门两处产出 `perRounds`，
  故不把「多份 `perRounds` 的通用合并语义」写成契约 —— 只钉「后合并者整份覆盖」。
- 星象的相合日判定由 UI 用总游戏秒算好、以 `starBoon` 布尔传进
  `startWorldExpedition`，core 不读 game store。这是 `astronomy.ts` 文件头写明的
  分层约定（core 保持纯函数），不是接线缺失；本组守的是「传进来的值在世界语义上
  被正确夹取与入账」。

### 故障注入验证（第六组）

每条都把对应产品文件临时改回修复前行为，跑本组 spec、确认点名红，再用补丁恢复；
恢复后逐字节核对回修复版。四次注入全部当场点名：

| 注入的旧行为 | 跑哪条 | 当场结果（节选） |
| --- | --- | --- |
| `buildingUpgradeBatchCost` 改回 `resources.hasStone / hasSmall` 只判当前余额 | `dongfuBuildFuzz.spec.ts` | F23 的 150 石 / 20 铁 / 随机对账全部点名红：`expected 2 to be 1`（石与铁各一处），随机对账列出「预演级数/总价与真按不符」 |
| `mergeRules` 改回 `a.perRounds ?? b.perRounds` | `qimenGateFuzz.spec.ts` | F24 的归并语义、规则归并、实战、预估、道痕重打与全组合守卫全部点名红：`expected { interval: 5, … } to deeply equal { interval: 3, … }`；1080 格里有 15 格「休门 × longevity × 世界 × 契约」择门没有改变任何规则 |
| `stores/endgame.ts` 的 `starFavor` 改回原样透传 | `astronomyStarFuzz.spec.ts` | F25 的修形用例点名红：`starFavor=1000000 修形后越界: expected 1000000 to be less than or equal to 1.25` |
| `settle` 改回 `run.starFavor ?? 1` | `astronomyStarFuzz.spec.ts` | F25 的非 starTied 与 starTied 两组都点名红：赤炎天 `expected 60000000 to be 60`；星陨天 1e6 `expected 65000000 to be 81` |

### 运行结果与范围

```text
bun run test -- src/core/fuzz                                  Test Files  19 passed (19)
bun run test -- <本组相关既有 spec 39 个>                        Test Files  39 passed (39)
bun run type-check                                             exit=0
bunx vp lint <8 个改动文件>                                      0 warning / 0 error
bunx vp fmt --check <8 个改动文件>                               All matched files use the correct format
```

未跑全量 test，也未跑真浏览器门；F23 的按钮/预览文案按 `BuildingLedgerRow.vue` 的
取数（`batch.levels` / `batch.stone` / `batch.ore` 与 `batchPreview`）核对，F24 的
界面同源按 `ExpeditionPanel.vue` / `RealmCodexView.vue` 读 `gateRuleSummary(g.rules)`
核对，均未做浏览器渲染断言。

本批改动以下路径，未提交 git：

```text
 M src/core/buildingService.ts
 M src/core/gauntlet.ts
 M src/core/expedition.ts
 M src/stores/endgame.ts
 M src/core/gauntlet.spec.ts
 M docs/verification/property-tests.md
 M docs/verification/invariants.md
?? src/core/fuzz/qimenGateFuzz.spec.ts
?? src/core/fuzz/astronomyStarFuzz.spec.ts
?? src/core/fuzz/dongfuBuildFuzz.spec.ts
```

新增 3 个 spec 后 `docs-check` 的全局 spec 计数会变；那两处（README /
`docs/development.md`）按既有约定由 Lead 统一收口，不在本组改动范围内。

## 反例搜猎（第七组：坊市 / 历世传承 / 藏珍九柜）

### 为什么是这三组

候选池是「藏珍 / 图鉴九柜、历世 / 传承、坊市寄卖、称号 / 成就、秘境层间、灵脉 / 洞府」。
秘境层间（第三组）、灵脉 / 洞府（第六组）、成就日课（第四组）已覆盖，本组取剩下的三处
**状态最密**的：坊市的价格定义域与寄卖生命周期、历世归档 + 传承的坏档形状、
藏珍九册从装配到全部派生读数。

| 模块 | 本轮文件 | 输入空间 | 既有判据为什么没覆盖 |
| --- | --- | --- | --- |
| 坊市（价格 / 寄卖） | `marketLedgerFuzz.spec.ts` | 货架 `(kind ∈ pill/material/equipment × price ∈ {正, 0, 负, NaN, ∞, 非 GNum 形状} × stockedAt)`；寄卖 `(slot × finishAt ∈ {-∞, 过去, 现在, 未来, +∞, 坏值} × price × name)`；真 store 走 `buy` / `consignEquip` / `collectConsign`，并核对只读页 | `marketSanitizeFuzz` 守的是货架**身份字段**（`seedShift`、标价与品相同源），从不问价格**符号**；`marketArbitrage.spec` 只量同档三条腿（单位档 / 倍率 / 品质档）的常量关系；`readOnlySettle.spec` 只守墙钟结算。三者都没有把「买 / 寄卖 / 收割」放在坏价与坏档桩上对账 |
| 历世 / 传承 | `legacyArchiveFuzz.spec.ts` | `reincarnation.lives` / `bonds` 的任意 JSON 元素形状 × `quests.petMoments` 任意形状 × `heritageUses` / `peakMajor` / `trial` 坏值；真导入链路后调 `LegacyView` / 行年 / 宿缘消费到的产品函数 | 历世判据都从**合法归档**出发；`badSaveFuzz` 只覆盖 `player.sanitize()` 的九个字段；`reincarnationPreviewFuzz` 修的是 `vow` 一处。`lives` / `bonds` 元素与后来新增的 `petMoments` 从没有判据问过形状 |
| 藏珍 / 图鉴九柜 | `collectionCodexFuzz.spec.ts` | 九册装配的每个持久化输入（`quests.collections / collectedAt / collectedMoment`、`lore.materialLore / equipLore`、`cultivation.gongfaBranch`、`inventory.artifacts`）坏形状 × 合法态；断言九册 key / 档深 / 汇总 / 通顶 / 最近收录 / 检索 / 柜面 | `collectionProgress.spec` 用的是**测试内清单**当输入；`codex*.spec` 守单册；`uiLayering.spec` 守「两边读同一份」。没有把坏档 store 灌进真 `collectionCodex()` 再跑全部派生读数 |

### 发现清单

| # | 模块 | 结论 | 一句话 |
| --- | --- | --- | --- |
| F26 | 历世归档 | **真缺陷，已修复（坏档）** | `reincarnation.lives` 只判 `Array.isArray`、元素不修形：`[null, {index:1}]` 让历世履历的 `sort((a,b)=>b.index-a.index)` 抛错，单条 `[null]` 让 `lifeEpitaph` 抛错；已按「对象 + 有限正世序」过滤并逐字段修形 |
| F27 | 历世同行 | **真缺陷，已修复（坏档）** | `reincarnation.bonds` 同上：`bonds:[null]` 让历练的宿缘分支 `destinedCandidate` 的 `stageIndex(r.stage)` 抛错，BondDialog 的历世同行行也读 `.daoluId / .stage / .ending`；已按 daoluId + 已知阶段 + 已知结局过滤 |
| F28 | 灵兽道历 | **真缺陷，已修复（坏档）** | 持久化 `quests.petMoments` 从无修形：写成 `null` 时名号页 `petMoments[def.id]` 抛错、修仙录「行年」的 `Object.entries(petMoments)` 抛错；已按 `petCompanions` + `life ≥ 1` 修成对象，不补造时刻 |
| F29 | 坊市价格 | **真缺陷，已修复（坏档）** | `asPrice` 只修形状不修符号：货架 `price:{m:-100,e:0}` 保留负价，`buy` 里 `spendStone(负额)` 被引擎按加账处理（实测灵石 0 → 100）且货照给；寄卖负价到期后 `addStone(负额)` 倒扣。已在 `asPrice` 把负尾数归零，正价原样 |
| B15 | 坊市寄卖 | **已修** | `market.sanitize` 把寄卖格号按当前顺序重排 0..n-1（不再钳到 1 造成同号）；保留全部到期单，`collectConsign` 仍逐笔入账 |

### F26：历世归档的元素形状

**最小输入。** 导入信封 `data.player.reincarnation.lives = [null, {index:1}]`
（`data.game = {started:true}`、`data.player = {major:3}`）。

```text
importSaveText → bootStores → player.sanitize()
  修复前 → lives 仍是 [null, {index:1}]
           LegacyView.vue:1376  [...lives].sort((a,b) => b.index - a.index)
           → TypeError: Cannot read properties of null (reading 'index')
  修复后 → [#1]（null/数字/数组/无世序的记录被丢；合法记录逐字段留下）
```

**期望 / 实际。** 期望「sanitize 之后每条留下的一世都是可消费对象」；实际修复前
只判了数组、元素原样。单条 `[null]` 不走排序比较器，但 `lifeRows` 的
`.map(l => l.themeId ? …)` 与 `lifeEpitaph(l)` 仍当场抛错，所以两种坏法都可达。

**可达性。** 本仓明示接受半损坏档/导入档并由 `sanitize()` 修成形（与 F2、FX-5、FX-12
同一条口径）；触发面是打开「修仙录」（`/legacy`），正常玩家路径不会产生这种档。

**修复。** `src/stores/player.ts` 新增 `sanitizeLives`：只留对象且 `index` 为有限正数；
`major / age / insight / at` 夹成非负有限数，`realmLabel / themeId / themeResult / trialId`
修成可读类型，`linggen` 只在是对象时透传（`ui/lifeLinggen` 自己会再验）。不改写
合法记录，不补造缺失的世。

### F27：历世同行的元素形状

**最小输入。** `data.player.reincarnation.bonds = [null]`，其余同上。

```text
core/daoluService.ts:158  history.filter(r => stageIndex(r.stage) >= …)
  → TypeError: Cannot read properties of null (reading 'stage')
```

**可达性。** 历练 `maybeEncounter` 在「本世尚未遇见道侣」且 6% 相遇骰通过时走
`destinedCandidate(player.reincarnation.bonds, …)`；同一份坏档打开道侣弹窗时，
「历世同行」逐行读 `r.daoluId / r.name` 也会抛。两条路都真实可达
（`exploration.ts:570`、`BondDialog.vue:389`）。

**修复。** `src/stores/player.ts` 新增 `sanitizeBonds`：只留对象、`daoluId` 是字符串、
`stage ∈ STAGE_ORDER`、`ending` 是 `ENDING_NAMES` 的自有键；`name` 修成字符串、
`shared` 夹成非负整数。未知阶段/结局整条丢，不替她编一段同行。

### F28：灵兽道历的持久化表

**最小输入。** `data.quests = {petMoments: null, petCompanions: ["pet_qingyu"],
collections: {pet: ["pet_qingyu"]}}`。

```text
修复前：TitlesView.vue:771  quests.petMoments[def.id]
        → TypeError: Cannot read properties of null (reading 'pet_qingyu')
        LegacyView 的 chronicleRows → ui/lifeChronicle.buildLifeChronicle
        → Object.entries(null) → TypeError: Cannot convert undefined or null to object
修复后：petMoments 修成 {}（或只留好值），名号页与行年都读得下去
```

**期望 / 实际。** 期望与 `titleMoments / collectedMoment` 同一口径：坏值清掉、
**不补造**时刻。修复前 `quests.sanitize()` 一个字都不碰它 —— 它是后来新增的持久化
表，与称号那条修形不是同一次提交加进来的。

**修复。** `src/stores/quests.ts` 的 `sanitize()` 增加 `petMoments` 分支：只保留
`petCompanions` 里仍在谱上的 id，`life ≥ 1` 才留；用中间变量 `nextPetMoments`
赋值，保持 `ui/petMoment.spec` 的「不补造/不改写实现细节」断言口径。

### F29：坊市价格的符号

**最小输入。** `data.market = {stockedAt: Date.now(), consign: [], stock: [{kind:"material",
idx:0, matId:"ore", count:3, price:{m:-100,e:0}, sold:false}]}`，
`player.major = 0`；导入后 `market.buy(0)`。

```text
修复前：spendStone(gn(-100)) → true，灵石 0 → +100，矿石照入包、格标 sold
修复后：asPrice 把负尾数归零 → 价格 0，spendStone(0) → true，灵石仍 0
```

**为什么不是「便宜」而是坏值。** 引擎资源账本把负额按加账处理（实测
`spendStone(gn(-100))` 返回 true 且余额 0 → 100）；`asPrice` 的旧注释写「坏值归零」，
但只修了「是不是 `{m,e}`」，没修符号。负价在寄卖侧同样会倒扣：
`collectConsign` 的 `addStone(p.price)` 遇到负价把灵石往下扣。

**影响面。** `asPrice` 同时给坊市货架/寄卖/悬赏价使用，故悬赏 `reward` 的负价也会在
领取时倒扣；正价（含 0）一律原样。修复点放在 `src/utils/saveShape.ts` 一处，
两家店同时收口。

### 明确边界与误报排除

- **跨档材料的「名义套利」是误报。** 在第 m 境买入 `MARKET_MAT_COUNT` 单位材料、
  到第 m+Δ 境卖出，名义价是 `0.5 × STONE_TIER_GROWTH^Δ`；但两边都折回买入时的
  购买力（除以同一个 `STONE_TIER_GROWTH^Δ`）后恒为 `0.5` —— 玩家亏一半，没有凭空
  生资源。与「持有现金跨档贬值」是同一件事。判据在 `marketLedgerFuzz` 的
  「同档材料卖价 = 买价的一半；跨档的名义 ×1.9^Δ 折回购买力后仍是一半」。
- **只读页上买 / 寄卖在内存里成功**是既有设计（`docs/development.md` 第 206 轮：
  「只读页的操作在内存里都成功，只是不落盘」，有常驻横幅说明）；本组只守
  **按墙钟自动发生**的结算在只读页不发生（`collectConsign` 的既有闸）。
- **正价指数未封顶**（坏档可写 `price:{m:1,e:30}` 的寄卖桩）不按缺陷计：正的 GNum
  是合法值，封顶没有定义域依据；而能改存档的人本来就能直接改灵石余额。
- **藏珍的派生册没有「收录时刻」。** 灵材谱与悟道录的 `stage` 来自
  `lore.materialLore` / `cultivation.gongfaBranch`，不写 `quests.collectedAt`
  （`ui/codex.ts` 文件头写明「不回写一份新状态」），故这两册永远不挂「新得」、
  也不进「最近收录」—— 是口径，不是漏记。本组已把「通顶读数仍对」一起断言。
- **`collectedAt` 落在未来**（系统时钟回拨 / 坏档）会让「新得」一直为真，直到墙上
  时钟追上。只影响新得标记、不改收录数；属时钟类边界，未写成缺陷。
- **B15 非连续寄卖格号**已修：`market.sanitize` 按当前顺序重排 0..n-1，
  `collectConsign` 仍逐笔入账、不吞钱；`market.spec` 补「slot=1 → 0」回归。

### 故障注入验证（第七组）

每条都把对应产品文件临时改回修复前行为，跑本组 spec、确认点名红，再用备份恢复；
恢复后逐字节核对回修复版。四次注入全部当场点名：

| 注入的旧行为 | 跑哪条 | 当场结果（节选） |
| --- | --- | --- |
| `stores/quests.ts` 去掉 `petMoments` 修形 | `legacyArchiveFuzz.spec.ts` | F28 与「坏值被丢」「坏形状 null」三条点名红：`petMoments 没有修成对象: expected null to deeply equal {}`；`TypeError: Cannot convert undefined or null to object` |
| `stores/player.ts` 的 `lives` 改回 `Array.isArray(r?.lives) ? r.lives : []` | `legacyArchiveFuzz.spec.ts` | F26 与「元素全垃圾的数组」两条点名红：`TypeError: Cannot read properties of null (reading 'index')` |
| 同处 `bonds` 改回原样透传 | `legacyArchiveFuzz.spec.ts` | F27 与「元素全垃圾的数组」两条点名红：`合法的那一段同行必须留下: expected [null, +0, '同行', [], {}, …(5)] to have a length of 2 but got 10`；`TypeError: … (reading 'stage')` |
| `src/utils/saveShape.ts` 的 `asPrice` 改回 `return gn({ m, e })` | `marketLedgerFuzz.spec.ts` | `asPrice` 输入空间、负价货架、负价寄卖、坏档寄卖桩四条点名红：`坏价没有被归零：{"m":-1,"e":0}: expected -1 to be +0`；`修形后仍有负价` |

### 运行结果与范围

```text
bun run test -- src/core/fuzz                                    Test Files  22 passed (22)
bun run test -- <本组相关既有 spec 24 个>                         Test Files  24 passed (24)
bun run type-check                                               exit=0
bunx vp lint <改动文件>                                           0 warning / 0 error
bunx vp fmt --check <改动文件>                                    All matched files use the correct format
```

相关既有 spec 的清单包括 `utils/saveShape.spec.ts`、`stores/player.rebirth.spec.ts`、
`stores/quests.spec.ts`、`stores/market.spec.ts`、`stores/bounty.spec.ts`、
`core/reincarnationConfirm.spec.ts`、`core/samsara.spec.ts`、`core/lifeEpitaph.spec.ts`、
`core/heritage*.spec.ts`、`ui/petMoment.spec.ts`、`ui/lifeChronicle.spec.ts`、
`ui/titleMoment.spec.ts`、`core/importCorruption.spec.ts`、`core/saveRoundTrip.spec.ts`、
`core/storeResilience.spec.ts`、`core/formal/saveShardLaws.spec.ts` 等。

未跑全量 test，也未跑真浏览器门；F28 的名号页取数按 `TitlesView.vue:771`、
历世页取数按 `LegacyView.vue:1376` 与 `:1546` 核对，F27 的宿缘分支按
`core/exploration.ts:570` 与 `core/daoluService.ts:158` 核对，均未做组件渲染断言
（本组用产品函数 + 真实导入链路验证，视图只做同源取数的源码核对）。

本批改动以下路径，未提交 git：

```text
 M src/stores/player.ts
 M src/stores/quests.ts
 M src/utils/saveShape.ts
 M src/utils/saveShape.spec.ts
 M docs/verification/property-tests.md
 M docs/verification/invariants.md
?? src/core/fuzz/legacyArchiveFuzz.spec.ts
?? src/core/fuzz/marketLedgerFuzz.spec.ts
?? src/core/fuzz/collectionCodexFuzz.spec.ts
```

`src/utils/saveShape.spec.ts` 原来有一条「负价也算合法形状（扣款语义在上层）」的契约
断言。它守的前提已被证伪（上层没有扣款语义，见 F29），本次按新契约改成「负尾数归零」，
并在注释里写明旧断言为什么不再成立。

新增 3 个 spec 后 `docs-check` 的全局 spec 计数会变；那两处（README /
`docs/development.md`）按既有约定由 Lead 统一收口，不在本组改动范围内。

## 反例搜猎（第八组：悬赏贡器 / 灵根五行 / 主线计数）

### 为什么是这三组

候选池是「悬赏 / 贡器、主线与日常任务计数器、灵根 / 五行相性、宗门 / 弟子、称号 / 成就」。
宗门 / 弟子已由第五组的 `apprenticeRosterFuzz` 覆盖，日常任务与成就计数已由第四组的
F14/F15 覆盖，称号 / 成就另有 `titleLadder`、`titleProgress`、`titleReunlock`、
`property/titleOwnership` 四份判据，故本组取剩下状态最密的三处：

| 模块 | 本轮文件 | 输入空间 | 既有判据为什么没覆盖 |
| --- | --- | --- | --- |
| 悬赏 / 贡器 | `bountyFuzz.spec.ts` | `(major ∈ 0..20) × (now ∈ 换版窗口内 / 到点 / 跨窗) × (herb/ore/pill 存量 ∈ {0, target−1, target, 富余}) × (bag 里够格 / 不够格 / 空) × (坏单字段 ∈ {负, NaN, 非整数, 非布尔, 空串})`；真 store 走 `sync / claim / claimEquip / sanitize`，并读 `marketOverview.bountyStatus` 的短差口径 | `bountyEconomics.spec` 只量「售出价 < 悬赏 < 购入价」；`stores/bounty.spec` 从合法板出发、各单只走一步；`marketLedgerFuzz` 守 `asPrice` 的符号。没有把「21 境生成定义域」「修形恒等 / 幂等」「交不起的原子性」「一键交跨窗」放在同一份输入空间上量 |
| 灵根 / 五行 | `linggenElementFuzz.spec.ts` | `linggen.roots ∈ {[], 单枚, 多枚, 合法+认不得混排, 只有认不得} × element ∈ {ElementId, 未登记串, 非串}`；再跑人物页倾向、`elementGains`、`currentTribulationRelief`、`ELEMENTS[root.element]` 四条真实消费侧；另有 2^11 子集 × 5 劫型的通道同源 | `linggenAffinity.spec` / `linggenGen.spec` / `linggenRole.spec` 都从**类型合法**的 roots 出发；`elementGains.spec` 只守「认不得的 id 跳过」那一张表；`badSaveFuzz` 的 F2 只修了 `linggen` 的**顶层形状**（非空串），没有问过数组里的 `element` 是不是 `ElementId` |
| 主线 / 计数 | `mainQuestCounterFuzz.spec.ts` | `(major ∈ 0..20, sub ∈ 0..9) × 计数向量（0 / 阈值−1 / 阈值 / 大量）× mainIdx ∈ {NaN, −3, 1.9, 31, 32, 99} × 成就表 ∈ {空, 全达成}`；120 组随机状态对账「发赏差量 = 链上各节面值之和」 | `engineChainParity` 用两个手写状态对账迁移前后；`engineChain.spec` 守守卫与顺序；`achievementDailyFuzz` 只问满级替代日课与两个计数器；`achievementStartupSelfHeal` 只守境界成就 / 称号。没有问过「32 节是否逐节可达」「一次推进的赏是否恰等于面值和」「完成态下标经修形后是否仍是 length」 |

### 发现清单

| # | 模块 | 结论 | 一句话 |
| --- | --- | --- | --- |
| F30 | 灵根 / 五行 | **真缺陷，已修复（坏档）** | `player.sanitize()` 对 `linggen.roots[*].element` 只判 string，不判是不是 `ElementId`；`bogus` 修形后原样留下，人物页的 `ELEMENTS[root.element]` 与渡劫预览的 `ELEMENT_AFFINITY[el]` 取到 undefined 当场抛错 |
| B16 | 悬赏 / 贡器 | **已修（视图整批同一版）** | `claimAllAuto` 先记 `board = bounty.orders`，逐单前板变即 break；回执改读 `claimWithReceipt` 实际入账，不再沿用旧单 reward |
| B17 | 悬赏 / 贡器 | **已修** | `bounty.sanitize` 对 `kind==="pill"` 且 `pillDef(kindId)` 不存在的整张丢弃（与坊市货架同口径），单号重排 |
| B18 | 主线 / 日课 | **已修（52821a09）** | `quests.daily.apex` 在换期那一刻定住当日板块；同日突破到满级不切板、不额外结算 `d_soul`；新日才按满级状态选板 |

### F30：坏档五行 id 不是 `ElementId`

**最小输入。** 导入信封 `data.player = {major:3, linggen:{roots:[{element:"bogus",aptitude:50},
{element:"fire",aptitude:70}], gradeName:"真灵根", growthMult:1.8}}`（`data.game = {started:true}`）。

```text
importSaveText → bootStores → player.sanitize()（engine.start 的 sanitizeOfflineInputs 同路径）
  修复前 → roots 仍是 [bogus, fire]
           CharacterView 的 tendencyLines → TypeError: … (reading 'tendency')
           currentTribulationRelief / tribulationRelief → TypeError: … (reading 'kind')
           CharacterSigil / 灵根牌模板的 ELEMENTS[root.element].char → 同类
  修复后 → roots 只剩 [fire]；四条消费侧都正常，火系那一条不受牵连
```

**期望 / 实际。** 期望「修形只清坏值、不改认得的那一枚」——这条口径在本仓已经写过两次：
`ui/lifeLinggen.ts:60` 的「认不得的五行 id 只丢那一枚」与 `ui/elementGains.ts` 的
「认不得的元素 id 被剔掉」。实际 `player.sanitize()` 的 linggen 分支只判
`typeof element === "string"`，把 `"bogus"` 当成合法灵根留了下来。

**可达性。** 存档导入是明示支持的半损坏档修复路径（与 F2、F26–F28 同一条口径；
导入门槛只要求 `player` 是对象）。导入后刷新一次页面，`engine.start()` 就会走
`sanitizeOfflineInputs()`；之后打开人物页（`CharacterView` 的 `tendencies` /
灵根牌）或渡劫页（`TribulationPanel` 的 `reliefElements`、破境卡的
`currentTribulationRelief`）都会撞上。正常建号路径不会产生这种档，故是坏档可达。

**影响。** 人物页 / 渡劫页在渲染或结算时抛错（白屏 / 该页不渲染）；存档本身不丢、
资源账不动。不是「数值错误」，是「一条死 id 让整页读不下去」——与 F2 的
`linggen:"x"` 是同一族，只是坏得更深一层（数组元素上的值域）。

**修复。** `src/stores/player.ts` 的 linggen 分支 filter 补一条
`Object.prototype.hasOwnProperty.call(ELEMENTS, root.element)`（新增 `ELEMENTS` import；
用自有键而不是 `in`，避免 `"toString"` 这类原型键漏网）。只过滤认不得的元素，
合法根、顺序、`gradeName`、`growthMult` 一律原样；`roots` 全坏时清成 `[]`
（无灵根是合法中性态）。回归见 `linggenElementFuzz.spec.ts` 的 F30。

### B16：一键交的换版竞态（已修）

**最小输入。** 悬赏板已是旧版（玩家正看着它）；把 `bountyAt` 拨到窗口外，行囊
100 灵草 + 100 玄铁；依次 `bounty.claim(0)`、`bounty.claim(1)`。

```text
claim(0) → "expired"（sync 整版换新；这一单挡对了）
claim(1) → "ok"      （before === orders.value，换版保护不再触发）
玄铁 100 → 70，成交的是新板上玩家没看过的那张单
```

**门店层修不了、视图已修。** `stores/bounty.ts` 的 `before.length > 0 && orders.value !== before`
只能识别「这一次调用发生在换版当刻」；调用方是一批时，第一单已经把板换掉，第二单看到
的就是「新板 = before」，没有落差可判。修复在 `MarketView.claimAllAuto`：先记
`const board = bounty.orders`，逐单前 `bounty.orders !== board` 即 break；回执改用
`claimWithReceipt(o.idx)` 的实际 stone/wudao，不再累加旧单 `o.reward`。

**影响。** 换版每 4 小时一次；只有玩家恰好在这一秒点「一键交」且后面还有可交的单才会
触发。后果是替玩家交掉新板上没看过的货（灵草 / 玄铁 / 丹药类型可能已换）、总账提示
沿用旧单的赏格。不白拿资源（多数情况下仍是同一门类、同一境界价），属竞态边界。

### B17：坏单的 pill 位（已修）

**最小输入。** 导入 `data.bounty = {bountyAt: now, orders:[{idx:0, kind:"pill",
kindId:"nope", target:3, tier:0, reward:{m:1,e:2}, extra:0, claimed:false}]}`，
`player.major = 3`。

```text
修复前 / 现状 → sanitize 保留 kindId:"nope"（只修 target/tier/reward/extra/claimed）
               bountyStatus 的 label = pillDef("nope")?.name ?? "nope"
               界面：「需 3 nope，缺 3」；按钮永久置灰
               claim(0) → "insufficient"（pills["nope"] 永远不存在）
```

**为什么只登记。** 不崩、不能成交、不会白扣；四小时后的换版把整版重置。对照
`stores/market.ts` 的货架修形会整格丢弃认不得的 `pillId`，所以这是一处口径差，
但影响仅限「坏档 + 未换版」的显示文本。若将来把「内容删除后的前向兼容」当正式要求，
修法是把 `kind==="pill" && !pillDef(kindId)` 的纸整张丢掉（与坊市货架同一句）。

**修复（B17）。** `stores/bounty.ts` 的 sanitize 对 `kind === "pill"` 且 `pillDef(kindId)`
不存在的整张丢弃（与坊市货架同口径），其余单号重排；`bounty.spec` 补「nope 单丢弃、
合法丹单保留、idx 重排」回归。坏档不会再把界面锁在永久置灰的「缺 3 nope」。

### B18：满级换板当天多领一条日课

**最小输入。** 当日计数器给足 8 条常规日课的量（含 `soulsRefined ≥ 1`），先在
`atMaxRealm=false` 下 `settleDailies` 领完；随后玩家突破到 20 境圆满，再以
`atMaxRealm=true` 结算同一份 `period/base/done`。

```text
常规板 settled = 8 条（d_kill … d_equip，含 d_break）
满级板 settled = ["d_soul"]   ← 同一天里又多领一条
当天合计 9 条；额外面值 = 悟道 6
```

**判定。** 一次性（每个存档只跨一次满级门槛），不影响正常日课换期，也不改任何已有
奖励口径；按「边界」登记不修。若将来要收口，换板结算时应把「当日已在旧板上领过的
替换位」一并写进新板的 `claimed`（即按 `d_break` 的已领状态映射到 `d_soul`）。

### 误报排除与边界（不另计缺陷）

- **`bountyAt` 落在未来**（系统时钟前拨后回拨 / 坏档）会让悬赏板一直不换版。这与
  `stores/market.ts` 的 `stockedAt` 同一条口径（只夹非负、不封顶），且产品自身只写
  `Date.now()`；属时钟 / 坏档类边界，不是本组缺陷。
- **`kind` 与 `kindId` 交叉**（e.g. `kind:"herb", kindId:"ore"`）会让短差按灵草算、
  交货按玄铁扣。实测不可达：界面按钮先过 `bountyStatus.ready`，一键交也只收 ready 单；
  交叉档里能造出的只有「置灰后仍可编程调用」的不可达路径。未按缺陷计。
- **贡器跨档换本钱** 是误报：赏格按实交之品的 `tier` 现算，但玩家买不到高于本境的
  装备；与第七组「跨档材料名义套利」同一条折算理由。
- **`claim` 的自动取件**（不传 uid、顺取行囊第一件够格兵刃）不可达：`MarketView`
  对贡器单一律走 `claimEquip` 的点选路径，「一键交」显式排除 `kind === "equip"`；
  `claim` 的自动分支只被 `stores/bounty.spec` 直接调用。
- **`daily.done` 里的未知 id** 不会被当成任务、也不会挡住结算（库只按任务 id 比对）；
  坏档保留它们只多一点无害字段，未按缺陷计。
- **计数器里的未知键**（`counters.bogus`）同样无害：成就 / 日课 / 主线都按键取，
  未知键不参与任何判定；`asNumberRecord(..., 0)` 已把负值与 NaN 夹回 0。
- **满级换板之外的日课 `daily.date` 异常**不会软锁：`rolloverDailyIfNeeded` 判的是
  「日期不等」，未来日期在下一次时钟回到正常值时只会触发一次换期，不会像数值型
  截止时间那样把板卡住。

### 故障注入验证（第八组）

两次注入都把产品文件临时改回「修复前 / 错误」行为，跑本组 spec 确认点名红，再恢复：
`quests.ts` 用备份覆盖后 `git diff --stat src/stores/quests.ts` 为空；`player.ts` 恢复后
`git diff` 只剩 F30 的修复本身，与注入前的备份逐字节一致。

| 注入的旧行为 | 跑哪条 | 当场结果（节选） |
| --- | --- | --- |
| `stores/player.ts` 去掉 `Object.prototype.hasOwnProperty.call(ELEMENTS, root.element)` 这条守卫 | `linggenElementFuzz.spec.ts` | F30 与「只剩认不得的 id」点名红：`认不得的五行 id 修形后还留在灵根里 — expected [ 'bogus', 'fire' ] to deeply equal [ 'fire' ]`；`认不得的根应被清成空表 … expected [ { element: 'nope', … } ] to deeply equal []` |
| `stores/quests.ts` 的 `maxIdx` 从 `MAIN_QUESTS.length` 改回 `MAIN_QUESTS.length - 1`（历史上「完成后钳回末节、每次读档重发终章赏」的形状） | `mainQuestCounterFuzz.spec.ts` | 「完成态读档」与「坏档 mainIdx」点名红：`完成态在修形里被钳回末节 —— 下一次补扫会重发终章赏: expected 31 to be 32`；`mainIdx=32 的修形落点不是 32: expected 31 to be 32` |

### 运行结果与范围

```text
bun run test -- src/core/fuzz                                    Test Files  25 passed (25)
bun run test -- <本组相关既有 spec 17 个>                         Test Files  17 passed (17)
bun run type-check                                               exit=0
bunx vp lint <4 个改动文件>                                       0 warning / 0 error
bunx vp fmt --check <4 个改动文件>                                All matched files use the correct format
```

相关既有 spec 的清单：`stores/bounty.spec.ts`、`core/bountyEconomics.spec.ts`、
`core/marketOverview.spec.ts`、`stores/market.spec.ts`、`core/linggenAffinity.spec.ts`、
`core/linggenGen.spec.ts`、`core/linggenRole.spec.ts`、`ui/elementGains.spec.ts`、
`core/elementNeutral.spec.ts`、`stores/player.rebirth.spec.ts`、`core/engineChain.spec.ts`、
`core/engineChainParity.spec.ts`、`core/engineDailyParity.spec.ts`、
`core/dailySettleOrder.spec.ts`、`core/achievementStartupSelfHeal.spec.ts`、
`core/questProgress.spec.ts`、`core/fuzz/badSaveFuzz.spec.ts`。

未跑全量 test，也未跑真浏览器门；F30 的消费侧按 `CharacterView.vue:866`（`tendencies`）、
`CharacterView.vue:134`（`ELEMENTS[root.element].char`）、`TribulationPanel.vue:269`
（`reliefElements`）与 `tribulationDecision.ts:628`（`currentTribulationRelief`）核对，
B16 的视图路径按 `MarketView.vue:422` 的 `claimAllAuto` 核对，均用产品函数 + 真实导入
链路验证，未做组件渲染断言。

本批改动以下路径，未提交 git：

```text
 M src/stores/player.ts
 M docs/verification/property-tests.md
 M docs/verification/invariants.md
?? src/core/fuzz/bountyFuzz.spec.ts
?? src/core/fuzz/linggenElementFuzz.spec.ts
?? src/core/fuzz/mainQuestCounterFuzz.spec.ts
```

新增 3 个 spec 后 `docs-check` 的全局 spec 计数会变；README / `docs/development.md`
那两处按既有约定由 Lead 统一收口，不在本组改动范围内。

## 反例搜猎（第九组：战斗技能 / 装备重铸与封存 / 称号成就）

### 为什么是这三组

候选池是「战斗技能 / 元素克制、装备重铸 / 封存、坊市寄卖、悬赏贡器、宗门弟子、
称号成就」。前三组里三处**已被前几组覆盖**：坊市寄卖见第七组的
`marketLedgerFuzz.spec`（价格符号与寄卖生命周期）、悬赏贡器见第八组的
`bountyFuzz.spec`、宗门弟子见第五组的 `apprenticeRosterFuzz.spec`（门庭编排与
跨会话状态）。故本组取剩下的三处：

「元素克制」这一项先核过机制边界：`core/combat` 全文不读 `element`，
`ELEMENTS` / `ELEMENT_AFFINITY` 只服务灵根、渡劫与机缘；敌人的 `element` 只进
`engineWorld` 的 tags 与图鉴 / 敌志；真正的「流派克制」矩阵由 `buildAdvisor` +
`styleAffinityCoverage.spec` 守。**没有一个可搜的「战斗元素克制」结算**，故本组
搜的是战斗技能的 `effect` × Boss 阶段的真实结算与战报，而不是一个不存在的模块。

| 模块 | 本轮文件 | 输入空间 | 既有判据为什么没覆盖 |
| --- | --- | --- | --- |
| 战斗技能效果 | `combatSkillLogFuzz.spec.ts` | `effect ∈ {pierce, multi, stun, drain, shield, bleed, 无}` × 技能 `mult / rate` × `maxRounds ∈ {1,2,3,50}` × 真实敌人技能（8 处 bleed / 13 处 drain / 10 处 shield） | `combatFuzz` 只对账「遥测 ↔ 遥测」与计数器，没有问「这一笔伤害有没有一行战报」；`combatLogEvents.spec` 守的四类都在 `strike()` 内，技能附加效果发生在 `strike()` 之后 |
| 装备重铸 / 封存 | `reforgeSealFuzz.spec.ts` | `(品质 ∈ 9 档) × (tier ∈ 1..12) × (词条 0..4 条，按真实部位/品质池) × (封存子集) × 动作 ∈ {封存, 解封, 重铸, 修形}`；自动重铸另加 `(目标 ∈ 真池 / 池外) × (minRoll ∈ [0,1)) × maxRolls ∈ 1..6` | `reforge.spec` 守价目与条数、`reforgeAuto.spec` 用固定 rng 守四种停法、`formal/equipAffixLaws.spec` 穷举封存子集；没有把封存 / 解封 / 重铸 / 自动重铸 / 修形放进同一条随机状态机量 |
| 称号 / 成就 | `titleSaveOrderFuzz.spec.ts` | `titlesOwned ∈ {合法数组, 字符串, 对象, null, 数字} × titleId ∈ {真实称号, 未知称号, null} × 其它分片坏形状`；走真实导入 → 从磁盘重建 store → `sanitizeOfflineInputs()` | `property/titleOwnership.spec`、`storeResilience.spec`、`questProgress.spec`、`titleReunlock.spec` 都从**类型合法的数组**出发；没有覆盖「player 修形先跑、quests 还没修形」这一跨 store 顺序 |

### 发现清单

| # | 模块 | 结论 | 一句话 |
| --- | --- | --- | --- |
| F31 | 称号 / 成就 | **真缺陷，已修复（坏档）** | `sanitizeOfflineInputs()` 先跑 player、后跑 quests；player 在 quests 修形前直接 `titlesOwned.includes(...)`——字符串被子串命中（未拥有的称号照吃加成），对象 / null 直接抛错并让整条修形链中断 |
| F32 | 战斗技能 | **真缺陷，已修复** | 技能附加效果 `bleed` / `shield` / `drain` 只结算不落战报：bleed 的伤害凭空出现，护盾吸收与 drain 治疗完全不可见；法宝段同名效果全都有战报行 |
| B20 | 装备重铸 / 封存 | **已修（文案同源）** | 成功重铸计入 `upgrades`，成就 `a_up30` / 主线 `q_upgrade20` / 日课 `d_up` 三处文案改为「强化或重铸装备」，与计数口径同源 |

### F31：坏档 `titlesOwned` 不是数组时，称号佩戴检查先于 quests 修形

**最小输入。** 导入信封 `data.player = {major:5, sub:0, titleId:"ti_daozu"}`、
`data.quests = {titlesOwned:"ti_daozu"}`（`data.game = {started:true}`）；导入后
从磁盘重建 store，再跑 `engine.start()` 的同一段 `sanitizeOfflineInputs()`。

```text
修复前（字符串）  player.titleId 仍是 "ti_daozu"
                  quests.titlesOwned 被 quests.sanitize 洗成 []
                  player.finalStats.mods 里仍有 ti_daozu 的 cultivationSpeed / breakthroughRate
                  TitlesView 同屏：「佩在身上 佩戴中」+「余 29 顶未得」
修复前（对象）    TypeError: …titlesOwned.includes is not a function
                  player.sanitize 抛错 → sanitizeOfflineInputs 整条链中断，
                  后面的背包 / 任务 / 图鉴 / 坊市 / 悬赏 / 收徒修形一次都不跑
修复后            titleId 清成 null；titlesOwned 洗成 []；后续分片照常跑完
```

**期望 / 实际。** 期望「未拥有 / 坏值不得当拥有凭据，且修形链不因一个坏字段中断」。
实际 `stores/player.ts:1036` 在 quests 尚未修形时直接对原值调 `.includes`：字符串的
`includes` 是子串匹配，对象 / null 没有这个方法。`ui/titlesDesk.ts:54` 的
`titleEntryState` 又先看 `worn`、再看 `owned`，于是名号页把「佩戴中」与「未得」
同时显示出来（`TitlesView.vue:643-653`）。

**可达性。** 存档导入是明示支持的半损坏档修复路径（与 F2、F26–F30 同一条口径；
导入门槛只要求 `player` / `game` 是对象）。导入后刷新一次页面，`engine.start()` 就会走
`core/offline.ts:905-906` 的 `player.sanitize()` → `quests.sanitize()` 顺序。
正常建号路径不会产生这种档，故是坏档可达。

**影响。** 字符串形状：一顶从未拥有的称号把 mods 并进面板（收益真实），名号页三态
自相矛盾。对象 / null 形状：第一个 store 抛错后，13 个持久化分片里排在 player 之后的
全部跳过修形——这是「一条坏字段让整条链中断」，比单页白屏更重。

**修复。** `stores/player.ts:1036` 改为
`asStringArray(useQuestsStore().titlesOwned).includes(titleId.value)`（`asStringArray`
原本就在文件 import 里）。合法数组不受影响；字符串 / 对象 / null / 数字一律按空表处理，
称号清掉，随后 quests.sanitize 把拥有表洗成数组。回归见
`src/core/fuzz/titleSaveOrderFuzz.spec.ts` 的 F31（含字符串 / 对象 / null / 数字四种
坏形状与「合法拥有不误伤」守卫）。

### F32：技能附加效果不写战报

**最小输入。** 玩家快照 `attack=100`、`skill={name:"毒牙", mult:1.2, rate:1, effect:"bleed"}`，
对无词条 / 无技能的木桩打 2 回合，`RandomService` 恒 `0.5`（必中、不暴击、不闪避、
不反击、不连击）。

```text
effect=bleed   stats.player.dealt = 300
               战报带伤害的行合计 = 240（两回合各 30 的 bleed 伤害没有一行）
               两回合之间 ehp 从 1.000 掉到 0.999，而没有任何一行解释这一掉
effect=shield  护盾吸掉 200；战报每行仍印「击中你 dmg=100」，气血一点不掉，
               没有一行说「护盾」从哪来
effect=drain   stats.player.healed = 100；战报没有任何治疗行
修复后         bleed 行带 30 的伤害；shield 行（t:"shield"）与 heal 行（t:"heal"）
               各自出现；战报行伤害合计 = dealt
```

**期望 / 实际。** 本仓对战斗文本的既有承诺是「战报读得出刚才发生了什么」
（`combatLogEvents.spec` 的文件头）；法宝的同名效果 `damage / drain / shield / heal`
在 `combat.ts` 的法宝段全部先 `push` 一行再结算。实际技能附加效果在 `strike()` 之后
只调 `applyDamage / healSelf / gainShield`，不落字——同一类结算，法宝说得出、技能
说不出。

**可达性。** `data/enemies.ts` 现有 8 处 bleed、13 处 drain、10 处 shield 技能；
普通历练就会遇到（例如 t1 的毒系 / t5 的寒毒 / 各境界的 ghost 与 serpent）。

**影响。** 战报的伤害数字与 HP 列对不上（bleed），或挨了打却不掉血、气血莫名增加
（shield / drain）。玩家据此读不懂战况，战后分析只能从总量里看到那些数；不是数值
错误，是「结算了但没说」。

**修复。** `core/combat.ts:625-644` 的技能附加效果分支补三行与法宝段同形的 `push`：
bleed 走 `t:"proc"` 且带 `dmg`（`CombatLogEntry` 的既有枚举没有 `damage`；法宝伤害行
同样走 `proc`），shield 走 `t:"shield"`，drain 走 `t:"heal"`。金额在结算前取一次、
结算与战报共用同一个量；**不改随机流、不改数值、不改结算顺序**。回归见
`src/core/fuzz/combatSkillLogFuzz.spec.ts` 的 F32。

### B20：重铸计入 `upgrades`，三处文案已改为「强化或重铸装备」

**最小输入。** 一件界定的精品武器（`w_zhuqing`，2 条词条），资源充足；调用一次
`reforgeEquipment(uid, true)`。

```text
修复前 / 现状  quests.counter("upgrades") 0 → 1
               achievementProgressRows 里 a_up30（desc「累计强化 30 次」）显示 1 / 30
               同一枚计数器还喂 q_upgrade20（desc「累计强化装备 20 次」）与
               d_up（desc「今日强化装备 3 次」）；而 data/counterText.ts:35 管它叫
               「淬炼装备」
```

**期望 / 实际。** 期望「计数器的口径与所有说给玩家听的文案是同一句话」。实际同一枚
`upgrades` 在动作侧包含「强化 + 重铸」（`core/reforge.ts:203` 的 `track("upgrades")`），
在成就 / 主线 / 日课三处却都写成「强化装备」。只重铸、从不强化的人也能拿
「百炼成钢」与「千锤百炼」，每日「强化 3 次」也能用重铸交差。

**修复。** 保留「重铸计入 upgrades」的实际口径，改三处数据文案为
「强化或重铸装备」：`src/data/quests.ts` 的 `q_upgrade20` / `d_up` 与
`src/data/achievements.ts` 的 `a_up30` / `a_up100`。`reforgeSealFuzz.spec.ts`
末条改为 B20 已收口（仍钉住重铸接线），名称与描述回归全绿。

**回归与守卫。** `reforgeSealFuzz.spec.ts` 末条钉住「一次成功重铸让 upgrades +1、
`a_up30` 进度 1 / 30」；若哪天把 `track` 从重铸里拿走，它会变红。随机状态机与
自动重铸账目在同一文件的另两组用例里。

### 误报排除与边界（不另计缺陷）

- **元素克制不存在**：不是缺口。战斗结算从不读 `element`；灵根五行与流派克制各有
  `elementNeutral.spec` / `styleAffinityCoverage.spec` 守着；本组搜的是技能 `effect`。
- **`autoReforge` 的 `maxRolls` 不做夹取**：`maxRolls=2.5` 会真洗 3 次而回执 `rolls:2.5`，
  负数 / NaN 回执也原样带出；但产品里唯一调用方 `EquipReforgePanel.vue` 先过
  `clampReforgeRolls`（[1,500]），`reforgeBudget.spec` 已守这道门。属公开服务的边界，
  不是可达缺陷。
- **`reforgeAffixPool` 不筛 `minTier`**：引擎 `pickAffixes` 有 `minTier` 过滤，而本作的
  `AffixDef` 类型没有 `minTier` 字段（`src/types/index.ts`）——当前数据不可能声明它。
  属「将来两处都扩类型时要同步」的潜在分叉，不是现在的反例。
- **`reforgeCost` / `sealCost` 在 `inventory.sanitize()` 之前可能读到坏封存表**：
  `engine.start()` 的修形顺序是 dongfu → inventory 先于 UI 与重铸入口；坏档
  `sealedAffixIds` 会被 `stores/inventory.ts` 洗成子集。与 F2 同族的已知边界，此处不重复计。
- **lifesteal / regenPerRound 不落战报**：既有口径，与本轮三条技能附加效果不同——
  那两样是持续词条效果，不是「技能放出去了却没写一行」；本组没有把它们扩进 F32。
- **多段 / 真伤 / 震慑**：`multi` 的追打每段都有行、`pierce` 在主动作行里、`stun`
  成功时有 proc 行，均不是缺口；F32 只收真正没有落字的三种。

### 故障注入验证（第九组）

两次注入都把产品文件临时改回「修复前」行为，跑本组 spec 确认点名红，再恢复：

| 注入的旧行为 | 跑哪条 | 当场结果（节选） |
| --- | --- | --- |
| `stores/player.ts` 把 `asStringArray(useQuestsStore().titlesOwned)` 改回直接 `.includes` | `titleSaveOrderFuzz.spec.ts` | F31 两条点名红：`expected 'ti_daozu' to be null`；`expected '(0 , …useQuestsStore)(...).titlesOwned.includes is not a function' to be null` |
| `core/combat.ts` 删掉 bleed 的 `push`，改回只 `applyDamage` | `combatSkillLogFuzz.spec.ts` | F32 点名红：`effect=bleed: 战报行伤害合计 240.0 ≠ dealt 300.0（差额 60.0 没有写进任何一行）` |

恢复后 `diff -q` 与注入前的备份逐字节一致；两文件再跑即绿。工作区里没有保留
`__probe*` / scratch spec。

### 运行结果与范围

```text
bun run test -- src/core/fuzz                                    Test Files  28 passed (28)
bun run test -- <战斗相关既有 spec 13 个>                         Test Files  13 passed (13)
bun run test -- <称号 / 重铸相关既有 spec 17 个>                   Test Files  17 passed (17)
bun run type-check                                               exit=0
bunx vp lint <本组改动文件>                                       0 warning / 0 error
bunx vp fmt --check <本组改动文件>                                All matched files use the correct format
```

相关既有 spec 的清单：`core/combat.spec.ts`、`core/combatLogEvents.spec.ts`、
`core/artifactEffects.spec.ts`、`core/engineCombatAblation.spec.ts`、
`core/engineCombatBounds.spec.ts`、`core/engineCombatFingerprint.spec.ts`、
`core/mortalFateNotInCombat.spec.ts`、`core/property/combatComboRules.spec.ts`、
`core/property/combatDodgeAndSpeed.spec.ts`、`core/property/realmCombatBoundary.spec.ts`、
`core/formal/combatStateLaws.spec.ts`、`core/battleAnalysis.spec.ts`、
`core/bossPhaseAudit.spec.ts`；`core/storeResilience.spec.ts`、
`core/property/titleOwnership.spec.ts`、`core/titleReunlock.spec.ts`、
`core/titleProgress.spec.ts`、`core/titleLadder.spec.ts`、`core/questProgress.spec.ts`、
`core/achievementStartupSelfHeal.spec.ts`、`core/achievementProgress.spec.ts`、
`ui/titleMoment.spec.ts`、`core/reforge.spec.ts`、`core/reforgeAuto.spec.ts`、
`core/engineReforgeParity.spec.ts`、`core/fuzz/inventorySanitizeFuzz.spec.ts`、
`ui/reforgeBudget.spec.ts`、`core/affixTransfer.spec.ts`、
`core/affixTransferUnique.spec.ts`、`core/formal/equipAffixLaws.spec.ts`。

未跑全量 test，也未跑真浏览器门。F31 的视图矛盾按 `TitlesView.vue:643-653` 与
`ui/titlesDesk.ts:54` 的取数顺序核对，F32 的战报渲染按 `CombatPanel.vue:290`（dmg）
与 `:793`（shield 特效）核对，均用产品函数 + 真实导入链路验证，未做组件渲染断言。

本批改动以下路径，未提交 git：

```text
 M src/stores/player.ts
 M src/core/combat.ts
 M docs/verification/property-tests.md
 M docs/verification/invariants.md
?? src/core/fuzz/combatSkillLogFuzz.spec.ts
?? src/core/fuzz/titleSaveOrderFuzz.spec.ts
?? src/core/fuzz/reforgeSealFuzz.spec.ts
```

新增 3 个 spec 后 `docs-check` 的全局 spec 计数会变；README / `docs/development.md`
那两处按既有约定由 Lead 统一收口，不在本组改动范围内。

## 反例搜猎（第十组：转世道果 / 闭关顿悟 / 平台暂停）

### 为什么是这三组

候选池是「宗门弟子 / 云存档与平台生命周期 / 坊市寄卖 / 悬赏贡器 / 转世道果 / 闭关顿悟」。
三处先被否掉：坊市寄卖见第七组的 `marketLedgerFuzz.spec`（价格符号与寄卖生命周期）、
悬赏贡器见第八组的 `bountyFuzz.spec`、宗门弟子见第五组的 `apprenticeRosterFuzz.spec`
（派活 / 归来 / 收徒 / 坏档编排与跨会话状态）。而「云存档」在本作**不存在**：
`releasePipeline.spec` 第 88 行明确「自动云备份与换机迁移关闭 —— 存档只留本机」。
故第三组取真正的平台生命周期：心跳暂停 × 后台冻结下的时限顺延。

| 模块 | 本轮文件 | 输入空间 | 既有判据为什么没覆盖 |
| --- | --- | --- | --- |
| 转世 / 道果（逆旅契） | `samsaraTrialFuzz.spec.ts` | `reincarnation.trial ∈ {合法契, 认不得的 id, 缺 trialId, 字符串, 数字, 数组, 布尔, at/paid 坏值}` × `daoFruit ∈ {0, 刚好够, 远超}` × `履历 trialId ∈ {已知, 未知}`；走真导入 → 水合 → `sanitizeOfflineInputs()` | 第四组 / 第十三批守的是**转世预告 ↔ 交割**（F17–F19）与**转账账目**（`reincarnationConfirm.spec`）；`worldReroll.spec` 守换界出口。`reincarnation.trial` 的**修形**没有判据，而它同时是「这一世还能不能立契」的闸 |
| 闭关 / 顿悟 | `retreatEnlightenmentFuzz.spec.ts` | `(入口 ∈ 战斗 8% / 闭关 35%) × major 0..20 × 冷却剩余 ∈ {-1, 0, 1, 299999, 300000, 300001} × 随机源 ∈ {必中, 必不中, 种子序列} × 弹窗栈 ∈ {空, 占屏} × 离线时长 × buff 到期时刻` | `earlyGameService.spec` / `retreatEnlightenment.spec` / `enlightenCooldown.spec` / `retreatDecayDisclosure.spec` 都从**在线心跳**出发；离线结算那条路只验了「buff 被剪、到期名进明账」，没人问「出关那一掷去哪了」 |
| 平台生命周期（暂停 / 后台） | `platformPauseFuzz.spec.ts` | `pausedMs ∈ {0, 1ms, 20s, 2h} × 暂停次数 ∈ {1, 2} × 系统时钟 ∈ {前进, 回拨} × 13 项在途时限 × 两个 60s/120s 窗口` | `pauseShiftsAllClocks.spec` 是**源码级**判据，文件头自己写着「这些函数一条用例都没有」；行为面只有 `exploration.spec` 一处三字段；「挂着确认框切后台」没有任何判据 |

### 发现清单

| # | 模块 | 结论 | 一句话 |
| --- | --- | --- | --- |
| F33 | 转世 / 道果 | **真缺陷，已修复（坏档）** | `reincarnation.trial` 从未修形：认不得的契 id 被当成「已签」——`canSignLifeTrial()` 全 false、`signLifeTrial()` 只回「此生已有契在身」，而 `activeLifeTrial()` 认不得（契的规则一条不生效），道果的第一出口整世锁死 |
| B21 | 闭关 / 顿悟 | 边界（未改结算，改文案） | 出关顿悟只在**在线那一拍**掷；切后台 / 关页再回来（放置游戏的常态）时离线结算只报「闭关期间增益到期」，35% 被静默吞掉，而界面承诺「出关时约 35% 携带顿悟」 |
| B22 | 平台生命周期 | 边界（未修，产品取舍） | 挂着重置 / 导入确认框切后台：暂停让「时间停止」，于是 2h 修为 +0、buff 却仍剩 300s；同一段缺席若不暂停，离线结算会发 10764 修为 |

### F33：坏档 `reincarnation.trial` 未修形 → 这一世的道果出口锁死

**最小输入。** 导入信封 `data.player = {major:3, reincarnation:{daoFruit: 12,
trial:{trialId:"trial_removed_from_content", at:1, paid:3}}}`（其余分片缺省），
导入后从磁盘重建 store，再跑 `engine.start()` 的同一段 `sanitizeOfflineInputs()`。

```text
修复前（任意认不得的 trialId / 字符串 / 数字 / 数组 / 缺 trialId）
    sanitize 后 reincarnation.trial 原样保留
    activeLifeTrial() = null          ← 契的战斗规则一条不生效
    canSignLifeTrial(任一契) = false  ← 闸门被这一条堵死
    signLifeTrial(任一契) = false 且只 toast「此生已有契在身」
    RebirthDialog 同屏：「可补契」+ 价签「N 道果」+ 所有契按钮禁用（signedTrial 为 null）
修复后
    trial = null（认不出不当作拥有凭据）
    canSignLifeTrial = true；签下后 daoFruit 正好少 cost、trial.paid = cost
    合法契不误伤：保留 trialId，at/paid 坏值修成有限值，仍不许反悔重签
```

**期望 / 实际。** 期望「认不得的 id 不能当拥有凭据，且这一世的道果出口还能用」。
实际 `stores/player.ts` 的 `sanitize()` 写 `trial: r?.trial ?? null` —— 原样透传；
而 `core/lifeTrialService.ts:105` 的 `if (player.reincarnation.trial) return false` 只看真值。
同一处口径在仓里已有多例：`bond.pendingEventId` 只留 `BOND_EVENTS` 里的 id（F20 同族）、
幽灵 `titleId` 清掉（F31 同批）、`heritage` / `talents` 按登记表过滤。

**可达性。** 存档导入是明示支持的半损坏档修复路径（与 F19 / F26–F31 同一条口径）；
另一条是内容侧改动：删改 / 改名某个 `LIFE_TRIALS` id 后，老档里的这一栏就悬空了。
正常建号路径不会产生这种档。

**影响。** 这一世的逆旅契（道果的第一出口）完全不可签，且界面同时说「可补契」与禁用；
没有资源损失、不崩、无套利。低危但不可自愈 —— 刷新多少次都一样，只有改档能解。

**修复。** `stores/player.ts` 抽出 `sanitizeLifeTrial(raw)`：非对象 / 数组 / 缺
`trialId` / `lifeTrialDef(trialId)` 认不得 → `null`；`at` / `paid` 走 `asFiniteNumber`
（坏值归 0）。`sanitize()` 改为 `trial: sanitizeLifeTrial(r?.trial)`。不改 `reincarnation`
其它字段，不改 `lifeTrialService` 的闸。回归见 `samsaraTrialFuzz.spec.ts` 的 F33 一组
（7 种坏形状 + 合法不误伤 + 履历链 + 修形链不中断）。

### B21：离线出关不掷顿悟，而界面在承诺

**最小输入。** `major=0`、`cultivation.buffs=[{defId:"retreat", endsAt: now-5min}]`、
`game.lastActiveAt = now-10min`、`Math.random()=0`（必中）、`settleOffline(now)`。

```text
离线路径   归来明账：「离府 10 分 … | 闭关期间增益到期:闭关」
           buff 被剪掉，getCurrentEnlightenment() = null —— 35% 一次都没掷
同一状态   直接 mayTriggerRetreatEnlightenment(0) = true，事件开出
线上路径   engine.ts 的 advance 在 buff 过期那一拍调它（retreatEnlightenment.spec 守着调用点）
```

**期望 / 实际。** 期望「出关时有 35% × 境界存在感的机会」；实际这条路径只在**在线心跳**
里掷。闭关整整 5 分钟，切后台 / 关页再回来是放置游戏最常见的行为 ——
手机 WebView 冻结超过 `OFFLINE_MIN_SECONDS`（120s）就走离线结算，这次机会静默消失。
而 RetreatCard 那句「出关时约 X% 携带顿悟」没有任何限定。

**为什么只登记 + 改文案（Lead 已定）。** 两边都不是免费修：若在 `settleOffline` 里掷，
事件窗口 60s 会被归来卷轴（一个必须作答的浮层）吃掉，等于换个地方吞；若要顺延窗口到
卷轴关闭之后，就要给离线事件一套独立的时窗与「界面忙」闸，属于新的产品机制。
故本轮**不动结算**，只把界面那句改成「在线出关时约 X% 携带顿悟」——
把承诺限定在它真实成立的那条路径上（与 `AGENTS.md`「改常数就撒谎」同一条纪律：
这里不改常数，改的是「这句话什么时候成立」）。回归见 `retreatEnlightenmentFuzz.spec.ts`
的 B21 两条（行为读数 + 文案限定），`ui/retreatDecayDisclosure.spec.ts` 的衰减披露不受影响。

### B22：挂着确认框切后台 —— 时间停了，产出也停了

**最小输入。** 正常在途状态（修为 buff / 问卦 / 区域事件 / 突破准备 / 历练会话 /
两个早期窗口），`engine.pause()` 后把系统时钟拨到 +2h，`engine.resume()`。

```text
暂停路径   修为增量 = 0
           retreat buff endsAt = T0 + 2h + 300s（时间被完整保留）
           历练会话仍在途，归期与下一战一起顺延
对照       同一段 2h 缺席、不暂停：settleOffline 发 10764 修为
```

**期望 / 实际。** 期望「玩家不在时仍在修行」（离线全额修为是既有承诺）；
实际「暂停」的语义是**时间停止**：不结算、并把所有限时状态一起顺延。两条各自都自洽，
叠在一起就出现「buff 的 2h 被保住、产出的 2h 蒸发」。可达路径是设置页的重置 / 导入
确认框 —— 打开后切标签页 / 按 Home 键两小时，回来点「取消」即可复现（浏览器不冻结
标签页时暂停一直有效）。

**为什么只登记。** 修法至少有三条，且都改产品承诺：① 确认框不再暂停引擎（保存顺序的
保护要另找）；② 页面隐藏时自动取消暂停或补算这段暂停（心跳在暂停里也要结算）；
③ 接受它，并在确认框上写明「打开期间不产出」。① 会碰 `sealStorageWrites` /
`shiftWallClocks` 那套既有保护，② 等于把「暂停」改成「半速/补算」，③ 是文案决定。
Lead 已定本轮只登记、不改。行为现状由 `platformPauseFuzz.spec.ts` 的 B22 两条钉住；
若哪天 ① 或 ② 落地，这两条会红，提醒回来改登记与文案。

### 误报排除与边界（不另计缺陷）

- **云存档不存在**：不是漏做。`releasePipeline.spec:88` 明确关闭系统云备份与换机迁移
  （隐私政策承诺「只存本机」），故本组搜的是导出 / 导入 + 多标签只读页 + 暂停顺延。
- **坊市寄卖 / 悬赏贡器 / 宗门弟子**：已被第七、八、五组覆盖，候选表里的重复项不再搜。
- **市场寄卖的 `finishAt`、弟子任务的 `finishAt` 不在暂停顺延清单里**：它们是**挂机生产**
  （离线结算照走、按 9 折折算），顺延反而会吞掉玩家的离线产出；暂停顺延只针对
  「玩家的限时状态」（buff / 卦 / 事件窗 / 冷却）。两类时限口径不同，不是漏。
- **`bond.nextEventAt` 不是时间戳**：它是机会点阈值（与 `opportunities` 比较，
  见 `core/daoluService.ts:397`），不进顺延清单是对的。`bond.nextEventAt` 这个名字
  容易让人把它当钟 —— 这是名字的坑，不是行为缺陷。
- **历练会话 `startedAt` 不顺延**：全仓没有消费者（进度按 `endsAt` 现算，见
  `ui/exploreSessionResume` 与 AdventureView），不是漏。若将来有人拿它算进度条，
  这里会变成「暂停后进度倒退」。
- **隐藏标签页继续按在线推进**：浏览器节流后每拍 dt 仍小于 `OFFLINE_MIN_SECONDS=120`；
  手机冻结则走离线结算（9 折材料）。同一行为在两种平台上的两本账是浏览器行为决定的，
  不是产品判据，不改。
- **`chooseEnlightenment(-1)` 会抛错**：越界检查只挡 `optionIndex >= length`；界面只传
  0..2，负数不可达。登记为不可达，不为它加判据（加了也只会是一条永不失败的断言）。
- **暂停期间市场 / 悬赏 / 弟子的墙钟照走**：同上，是挂机层口径；`market.settle` 与
  `bounty` 换版都在离线结算里有对应路径，不欠账。

### 故障注入验证（第十组）

三次注入都把产品文件临时改回「修复前 / 漏接」行为，跑本组 spec 确认点名红，再恢复：

| 注入的旧行为 | 跑哪条 | 当场结果（节选） |
| --- | --- | --- |
| `stores/player.ts` 把 `trial: sanitizeLifeTrial(r?.trial)` 改回 `trial: r?.trial ?? null` | `samsaraTrialFuzz.spec.ts` | F33 点名红 9 条：7 种坏形状 + 合法不误伤 + 修形链不中断（`expected {...} to be null` / `canSignLifeTrial` 仍 false） |
| `RetreatCard.vue` 把「在线出关时约」改回「出关时约」 | `retreatEnlightenmentFuzz.spec.ts` | B21 文案那条红：`文案没有限定「在线」—— 离线出关不掷，这句话就是空头承诺` |
| `core/engine.ts` 删掉 `useAdventureStore().shiftTimedState(pausedMs)` | `platformPauseFuzz.spec.ts` | 顺延两条红：`妖气复聚 clearedAt 没有按暂停时长顺延: expected … to be …` |

恢复后三对文件 `diff -q` 与注入前的备份逐字节一致；工作区里没有保留 `__probe*` / scratch spec。

### 运行结果与范围

```text
bun run test -- src/core/fuzz                     Test Files 31 passed (31)
模块 A 相关既有 spec 15 个                        Test Files 15 passed (15)
模块 B 相关既有 spec 8 个                         Test Files  8 passed (8)
模块 C 相关既有 spec 10 个                        Test Files 10 passed (10)
bun run type-check                                exit=0
bunx vp lint <5 个改动文件>                        0 warning / 0 error
bunx vp fmt --check <本组 3 个 spec + 2 个产品文件>  All matched files use the correct format
```

相关既有 spec 的清单：`lifeTrialService`、`lifeTrialVisibility`、`ui/lifeTrialArchive`、
`lifeEpitaph`、`worldReroll`、`daoFruitOutlets`、`daoFruitRoles`、`reincarnationConfirm`、
`reincarnationLedgerCount`、`reincarnationViewFields`、`samsaraAudit`、`samsaraInsightOnly`、
`samsara`、`importCorruption`、`storeResilience`；`earlyGameService`、
`retreatEnlightenment`、`enlightenCooldown`、`enlightenBalance`、`earlyGameBuffs`、
`ui/retreatDecayDisclosure`、`offlineCap`、`dataTextAudit`；`enginePause`、
`pauseShiftsAllClocks`、`exploration`、`startupOrder`、`singleWriter`、`saveMigration`、
`saveRoundTrip`、`saveFailureNotice`、`utils/storage`、`utils/savePersistence`。

未跑全量 test，也未跑真浏览器门。B22 的「切后台」用假时钟 + 真 `engine.pause/resume`
复现，不是真手机验证；B21 的离线路径用真 `settleOffline` + 固定随机源复现。

本批改动以下路径，未提交 git：

```text
 M src/stores/player.ts
 M src/components/cultivation/RetreatCard.vue
 M docs/verification/property-tests.md
 M docs/verification/invariants.md
?? src/core/fuzz/samsaraTrialFuzz.spec.ts
?? src/core/fuzz/retreatEnlightenmentFuzz.spec.ts
?? src/core/fuzz/platformPauseFuzz.spec.ts
```

新增 3 个 spec 后 `docs-check` 的全局 spec 计数会变；README / `docs/development.md`
那两处按既有约定由 Lead 统一收口，不在本组改动范围内。

## 反例搜猎（第十一组：事件选项 / 道途 / 神界规则）

### 为什么是这三组

候选池是「事件选项与后果 / 道途与神界规则 / 坊市买卖与寄卖 / 悬赏贡器 /
闭关顿悟 / 宗门弟子」。后四项已被前几组占掉：坊市寄卖见第七组的
`marketLedgerFuzz.spec`（价格符号与寄卖生命周期）、悬赏贡器见第八组的
`bountyFuzz.spec`、闭关顿悟见第十组的 `retreatEnlightenmentFuzz.spec`、
宗门弟子见第五组的 `apprenticeRosterFuzz.spec`（派活 / 归来 / 收徒 / 坏档编排）。
故本组取三处仍空着的状态最密模块：事件（197 条 × 多选项 × 多后果）、
道途（八条 × 规则合并）、神界规则（五天 + 128 条程序化虚界 × 天界两处持久化状态）。

| 模块 | 本轮文件 | 输入空间 | 既有判据为什么没覆盖 |
| --- | --- | --- | --- |
| 事件选项 / 后果 | `eventChoiceFuzz.spec.ts` | `event ∈ 197 条` × `choice/outcome` × `tier ∈ {0,6,18,30,32}` × `major ∈ 境界带全部` × `灵石 ∈ {0,门槛-1,门槛,富余}` × `灵根 ∈ {无,单系,全部}` × 坏档（`pendingEventId` / `eventChains` / `seenOnceEvents`） | `eventEngine.spec` 只守两条手写账目；`eventChoiceDistinct` 只比选项后果是否相同；`eventReachability` / `eventSupplyCurve` / `eventTier` 守内容供给；`dataTextAudit` 只核「文案里的数在数据里找得到」。没有人问过「选项声明的代价结算时真收了没有」与「自动结算会不会落到不可选项」 |
| 道途 | `daoPathFuzz.spec.ts` | `dao ∈ 8 条` × `world ∈ 5 天` × `trial ∈ 10 门` × `pact ∈ 12 约` × `gate ∈ 8 门` × `节点` × `携带气血` × `逐胜层数 ∈ {0,1,5,12}` | `daoPathCoverage` 守「百分数 / 层数 / 『必』都能在该道途的数值里找到」，不问机制是否生效；`qimenGateFuzz` 只覆盖「门 × 道途」的 `perRounds`；`daoPerRoundsText` 只守长生印那一行 |
| 神界规则（含虚界 / 道痕） | `celestialWorldFuzz.spec.ts` | `五天 + VOID_WORLD_SEEDS(128)` × `rules/ruleText/foes/routes/guardian` × `marks[*].replay` 坏形状 × `voidWorld` 坏形状 × `worldRun` | `celestialRuleTruth` / `celestialRuleParity` 只核五天；`voidWorldPool` 只核审计与结构契约，不核「规则列表与合并真值」；`storeResilience` 只保证 sanitize 不抛、不检查 replay / voidWorld 修成了什么 |

### 发现清单

| # | 模块 | 结论 | 一句话 |
| --- | --- | --- | --- |
| F34 | 事件选项 | **真缺陷，已修复** | `ev_zaohualu_tou` 声明 `stone:200` 门槛却没有任何扣款 effect，神品灵兽白拿；它自己的 hint「它吃的是法宝:投三件」被 `choiceHintText` 的「有门槛无花费」分支整条吞掉，永不显示 |
| F35 | 道途 | **真缺陷，已修复** | 长生道 `ruleText` 写「治疗与护盾效率 +50%」，而 `healMult` 只乘 `healSelf`；护盾量（开战盾 / 技能盾 / 长生印盾）一点没变 |
| F36 | 神界规则 | **真缺陷，已修复** | 预计算虚界种子 28294588 的 `ruleText` 同时印「回合上限 30」与「回合上限 32」，合并真值是 30；快路径真会取到它 |
| F37 | 神界 / 道痕 | **真缺陷，已修复（坏档）** | `endgame.marks[*].replay` 未修形：`replay:{}` 通过 `sanitize()`，点「忆战」在 `r.artifacts.map` 处抛 TypeError |
| F38 | 神界 / 虚界 | **真缺陷，已修复（坏档）** | `endgame.voidWorld` 只判 object：`{id:"void",name:"残界"}` 通过修形，天界页 `voidWorld.foes.map` 与 `expeditionForecastFoes` 在渲染 / 预估时抛错 |
| B23 | 神界规则 | 边界（不修） | 两条**乘算**变数写同一个字段时（治疗 / 敌攻），每一句原文各自为真，合并后的总倍率不写在任何一句里；玩家无法从列表推出合值。乘算叠层是既有口径，只登记 |

### F34：造化炉「投之以废铁」—— 有门槛、无代价，hint 永不显示

**最小输入。** `major=18`、`tier=30`（神魔渊的层级）、灵石补到门槛
`stoneByTier(30, 200) = 291.1亿`，`resolveEventChoice(eventDef("ev_zaohualu_tou"), 0, 30)`。

```text
数据     effects = [{ type: "pet", id: "pet_zaohualu" }]   ← 神品灵兽，无任何扣款
         cond = { type: "stone", tierAmount: 200 }
界面     choiceHintText → 「需备灵石 291.1亿」；hint「它吃的是法宝:投三件」被吞掉
结算     灵石：291.1亿 → 292.6亿（还因收集成就涨了 14.6亿）—— 一分未扣
```

**期望 / 实际。** 期望「选项声明了门槛，就有一条真实的价格；或者不要门槛」。
实际是一个**有门槛无代价**的选项：玩家被要求备足 291.1 亿灵石，但付 0；
而这条事件自己的 hint 承诺「投三件法宝」，产品里既没有扣法宝的 effect 类型，
这条 hint 也被 `src/ui/eventText.ts` 的 `costs.length === 0` 分支替换掉、永不显示。
291.1 亿在 tier 30 只相当于约 20 场战斗的灵石（`loot.ts:491` 每战
`stoneByTier(tier, 10)`），不是天文数字。

**可达性。** `once`，`minRealm 18 / maxRealm 20`，标签 `general + chaos`；
神魔渊 / 混沌之滨等 chaos 地界 18 境起就能撞见。

**影响。** 神品灵兽（+30% 灵石、+14% 炼丹、+16% 炼器经验）白拿。与同表其它
「高界区域事件指名发放神品灵兽」的选项相比，这一条多了一个无意义的门槛和一条永不
显示的假承诺；无套利、不崩，属内容 / 经济诚实性问题。

**修复。** 删掉 `cond` 与那条误导 `hint`，保留叙事（「废铁进去，神通出来」），
与 `ev_zhenyuezun_budong` / `ev_qilinbi_busha` 等其它指名发放神兽的选项同口径。回归
`eventChoiceFuzz.spec.ts` 的 F34 一组与全事件「门槛 ↔ 扣款同源」一条。

### F35：长生道卡面承诺的「护盾效率 +50%」没有实现

**最小输入。** 同一玩家快照 / 同一种子（`mulberry32(42)`）跑两场 `resolveCombat`，
规则只差 `healMult`：

```text
护盾探针   perRounds:{interval:5, playerHealPct:0, playerShieldPct:0.04}
           healMult 1.5 → playerHpPct 0.9270921841417441
           healMult 1   → playerHpPct 0.9270921841417441   ← 逐位相同
阳性对照   perRounds:{playerHealPct:0.04, playerShieldPct:0}
           healMult 1.5 → 0.9896672862214037
           healMult 1   → 0.9567594703631479              ← 治疗确实被放大
```

**期望 / 实际。** `data/endgame.ts` 的 `ruleText[0]` 写「治疗与护盾效率 +50%」；
实现里 `healMult` 全仓唯一消费点是 `core/combat.ts:191/318` 的 `healSelf`，
`gainShield`（263-265）与开战盾（271）、技能盾（562）、长生印盾（707）都不乘。
`docs/design.md:15239` 自己写的是「长生道的 `shieldCapRatio` 只放宽护盾上限，
不打护盾这张牌」。`daoPathCoverage` 的数存在性判据只核到 `1.5` 在 `rules` 里，
抓不到「哪一半没接」；第 169 轮那条「八条道途 rules 与 ruleText 全部对得上」
核的是两边的数，不核「机制在不在」。

**可达性。** 长生道是终局八选一、一世不可改，选的人必读这三行。

**影响。** 以为「治疗与护盾都 +50%」去搭罡盾流的玩家，只拿到了治疗那一半。

**修复。** 文案只承诺「治疗效率 +50%」（与 `gateRuleText.ts:33` 对 `healMult` 的
叫法一致），不改 `gainShield` 公式（否则会同时改变世界 / 秘境规则对玩家护盾的作用，
属平衡改动）。回归 `daoPathFuzz.spec.ts` 的 F35 两条（文案 + 行为反证 + 阳性对照）。

### F36：虚界「雷狱天」—— 规则列表把同一个回合上限印成 30 与 32

**最小输入。** `generateCandidate(28294588)`：

```text
ruleText = ["天时流尽:回合上限 30", "敌势如潮:敌人攻击 +18%", "天时紧迫:回合上限 32"]
rules.maxRounds = 30   ← 生成器对 maxRounds 取 min
```

**期望 / 实际。** 期望「列表里的每个单值字段只有一个值，且等于合并真值」。
实际两条变数原文都被印出来，而 32 那一句永远不成立；玩家按 32 回合排技能，
第 30 回合被强判败。

**可达性。** 该种子在预计算池 128 条里；`rerollVoidWorld` 用 `Date.now()%999983`
作起点，`start = seed % 128`，999983 % 128 = 47、与 128 互素 —— 所有起点都会出现。
实测 `generatePooledWorld(start=32, defaultHistory())` 就是它；再窥 10 道源一次，
期望约 128 次可撞见（实时回退路径也会生成同类冲突）。

**影响。** 一条玩家可直接读到、且用于决策的规则在撒谎；不崩、无资源套利，
但会输掉本可赢的一趟远征。

**修复。** `core/worldGen.ts` 新增 `ruleTextFor`：单值字段（`maxRounds` /
`shieldCapRatio`）被两条变数写出不同值时，不再逐条印原文，只在该位置补一句按合并值
写的行（`天时交叠:回合上限 30`）；乘算字段保留各自原文（B23）。回归
`celestialWorldFuzz.spec.ts` 的三条：全池 128 条单值字段唯一、F36 最小复现、
快路径可达性。

### F37：坏档道痕 `replay` 未修形 —— 点「忆战」抛错

**最小输入。** `endgame.marks = [{ targetId:"chiyan", life:1, at:1, replay:{} }]`，
跑 `sanitize()` 后点「忆战」（`replayMark(mark)`）。

```text
修复前  sanitize 只筛 targetId → replay:{} 原样保留
        replayMark → snapFromReplay → r.artifacts.map 抛
        TypeError: Cannot read properties of undefined (reading 'map')
修复后  replay 形状不全 → 丢 replay（保留道痕其余字段）
        replayMark 返回 null 并提示「此痕年代久远，战况已不可考」
```

**可达性。** 导入存档是明示支持的半损坏档修复路径（与 F26–F31 / F33 同一条口径）；
`storeResilience` 只保证 sanitize 不抛，不检查 replay 形状。

**影响。** 不崩整页，但「忆战」按钮点一次抛一次；同一次坏档可重复触发。

**修复。** `stores/endgame.ts` 抽 `sanitizeMarkReplay`：校验 `mods` / `attack` /
`defense` / `maxHp` / `speed` / `skills` / `artifacts` 形状，不合法返回 undefined；
`marks` 逐条重建，只丢 replay、不丢整痕。回归 `celestialWorldFuzz.spec.ts` 的 F37
（4 种坏形状 + 合法不误伤 + 忆战不抛）。

### F38：坏档 `voidWorld` 只判 object —— 天界页渲染 / 预估抛错

**最小输入。** `endgame.voidWorld = { id:"void", name:"残界" }`，跑 `sanitize()`。

```text
修复前  asObjectOrNull 保留 → resolveWorld("void") 返回它
        expeditionForecastFoes → world.foes[0] 抛 reading '0'
        ExpeditionPanel.vue:283/286 的 voidWorld.ruleText / voidWorld.foes.map
        在渲染期抛 reading 'map'（与既有注释里「反复弹异常 toast」同形态）
修复后  形状不全 → voidWorld = null（界面回到「虚门待窥」）
        世界中段在途的 worldRun（worldId==="void"）一并作废
```

**可达性。** 导入存档写入坏 `voidWorld`；虚界只可能由生成器产出，正常路径不会
产生这种档。

**影响。** 天界页渲染抛错，虚界相关读数为空；在途虚界远征会带着对不存在世界的
层 / 敌源继续算。

**修复。** `stores/endgame.ts` 抽 `sanitizeVoidWorld`：要求 `id==="void"`、
`name/seal/desc/ruleText` 成形、`foes` 非空、`guardian` 成形、`routes` 恰 3×2、
`rules` 对象、数值字段有限；`worldRun` 的 `worldOk` 改为「虚界必须真的存在」。
回归 `celestialWorldFuzz.spec.ts` 的 F38 两条（6 种坏形状 + 合法保留 + 在途作废）。

### 误报排除与边界（不另计缺陷）

- **`resolveEventChoice` 不检查选项可用性**：直接调用它可以结算一条不可选的选项，
  代价失败时被当成「付不起」跳过、收益照发。但产品里只有两个调用方：`EventDialog.choose`
  先查 `choiceAvailable`；`autoResolveEvent` 走 `CHOICES.defaultIndex`（可用性感知）。
  本组穷举了 197 条事件 × 各自境界带 × 0 灵石，**没有任何状态是所有选项都不可选**，
  故这条路径不可达，不为它加判据。
- **`ev_yaodan_auction` 的门槛 80 > 部分后果的花费 60**：门槛取的是该选项**最高**的
  一种后果（竞拍可能被抬到 80），是「备足」而不是「花费」；`choiceHintText` 已把
  「需备足」与「花费」分开写。不是两本账。
- **事件效果里没有负的 material / exp / lifespan / pill**：成本统一走灵石
  （`applyEffect` 的 stone 分支会拒绝入不敷出），其余效果都是正的奖励；
  这不是漏了四种成本类型，而是当前数据的设计。
- **`eventWudaoExpectation` 取 `choices.find(isDefault)` 而不看可用性**：它只服务
  `economySim` 的悟道点建模，不是玩家面；与 `autoResolveEvent` 的
  `defaultIndex` 口径不同位，不改。
- **B23 乘算变数的展示口径**：虚界里两条乘算变数撞同一个字段时，原文各自为真而合值
  不可推。全池 128 条实测两例：种子 45304600「治疗效率 -40%」+「-75%」而合
  `healMult = 0.15`（-85%）；种子 84432379「敌我攻击皆 +25%」+「敌人攻击 +18%」
  而合 `enemyAtkMult = 1.475`。乘算叠层是 `mergeRules` 的既有口径（qimen 组已守
  `perRounds` 整份覆盖），改文案需要逐条变数写「与其他变数相乘」，属产品口径决定，
  本组只登记。
- **`DAOPATHS` / 试炼 / 变数里没有「第二个 maxRounds」**：全池只有
  `time_tight`（32）与 `time_thinning`（30）两条写回合上限；`shieldCapRatio` 只有
  `shield_thin` 一条。冲突类缺陷当前只此一例，但判据按字段泛化，未来加同类变数会直接红。
- **虚界审计缓存与文案无关**：F36 改的是 `ruleText`，`auditVoidWorld` 只读 `rules` /
  `foes`，故 128 条种子的审计摘要与平衡门不受影响；`voidWorldPool.spec` 全绿，无需
  重生成种子池。

### 故障注入验证（第十一组）

五次注入都先备份产品文件，把该处改回「修复前」行为，跑本组点名的 spec 确认红，
再 `cp` 恢复并用 `cmp` 逐字节核对：

| 注入的旧行为 | 跑哪条 | 当场结果（节选） |
| --- | --- | --- |
| `core/worldGen.ts` 把 `ruleText: ruleTextFor(picked, rules)` 改回按变数原文逐行拼接（`picked.map(...)`） | `celestialWorldFuzz.spec.ts` | F36 两条红：`雷狱天(28294588): maxRounds 写了 30 / 32 两个值` / `同一条虚界写了两个不同的回合上限` |
| `stores/endgame.ts` 把 `voidWorld.value = sanitizeVoidWorld(...)` 改回 `asObjectOrNull` | `celestialWorldFuzz.spec.ts` | F38 红：`坏虚界 {} 没被置 null: expected {} to be null` |
| `stores/endgame.ts` 把 `const replay = sanitizeMarkReplay(m.replay)` 改回 `const replay = m.replay` | `celestialWorldFuzz.spec.ts` | F37 红：`坏 replay 没有被丢掉: expected {} to be undefined` |
| `data/endgame.ts` 把「治疗效率 +50%」改回「治疗与护盾效率 +50%」 | `daoPathFuzz.spec.ts` | F35 红：`长生道卡面/章法又承诺了护盾效率` |
| `data/events.ts` 给「投废铁入炉」加回 `cond:{type:"stone",tierAmount:200}` | `eventChoiceFuzz.spec.ts` | F34 两条红：`门槛 200 但没有任何扣款 effect` / `这条选项宣称要备灵石…` |

恢复后四个产品文件 `cmp` 与备份一致；工作区里没有保留 `__probe*` / scratch spec。

### 运行结果与范围

```text
bun run test -- src/core/fuzz                          Test Files 34 passed (34)
事件相关既有 spec 13 个                                Test Files 13 passed (13)
道途 / 神界相关既有 spec 9 个                          Test Files  9 passed (9)
天界 store / 导入 / 生成器相关既有 spec 7 个            Test Files  7 passed (7)
bun run type-check                                     exit=0
bunx vp lint <7 个改动文件>                             0 warning / 0 error
bunx vp fmt --check <7 个改动文件>                      All matched files use the correct format
```

相关既有 spec 的清单：`eventEngine`、`eventChoiceDistinct`、`eventReachability`、
`eventSupplyCurve`、`eventTagSupply`、`eventTier`、`eventProse`、`eventTextReuse`、
`eventTitleUnique`、`eventRealmBand`、`ui/eventText`、`dataTextAudit`、`dataIntegrity`；
`daoPathCoverage`、`daoPerRoundsText`、`daoAffinity`、`daoStackBound`、`gauntlet`、
`celestialRuleTruth`、`celestialRuleParity`、`ruleUniverse`、`phase21`、`gateRuleText`、
`qimenGateFuzz`；`stores/endgame`、`importCorruption`、`storeResilience`、`badSaveFuzz`、
`endgameService`、`expedition`、`voidWorldPool`、`worldGen`。

未跑全量 test，也未跑真浏览器门。F38 的渲染期抛错用「模版里那两个表达式 + 核心预估
函数」在 Node 里复现，不是真浏览器验证；F36 的「可达」用预计算池的起点穷举 + 生成器
审计复算，不是真人点击。

本批改动以下路径，未提交 git：

```text
 M src/data/events.ts
 M src/data/endgame.ts
 M src/core/worldGen.ts
 M src/stores/endgame.ts
 M docs/verification/property-tests.md
 M docs/verification/invariants.md
?? src/core/fuzz/eventChoiceFuzz.spec.ts
?? src/core/fuzz/daoPathFuzz.spec.ts
?? src/core/fuzz/celestialWorldFuzz.spec.ts
```

新增 3 个 spec 后 `docs-check` 的全局 spec 计数会变；README / `docs/development.md`
那两处按既有约定由 Lead 统一收口，不在本组改动范围内。

## 反例搜猎（第十二组：战斗奖励 / 丹方与批量服丹 / 设置与导航）

### 为什么是这三组

前面 34 份 fuzz 已覆盖市场、坏档、战斗、离线、装备、回气丹、秘境、道侣、炼丹保料、
日课、天时、转世、收徒、试炼、洞府、奇门、星象、坊市、历世、藏珍、悬赏、灵根、
主线、称号、技能、重铸、平台、闭关、事件、道途、神界。这三组是**有判据、但没被
问过某一边**的空白：

```text
战斗奖励   loot.spec 只钉「单调」与「取整」；engineDropsParity 钉迁移对账
           → 没人问「卡上的 N 场一件，与 afterWin 真掷的那张表是不是同一个数」
丹方/批量  pillBatch.spec 钉「批量 = 连点」的**账**；pillBanWiring 钉接线存在
           → 没人问「阻断理由」是否也同源（usePill 有禁令与存量两条失败路径）
设置/导航  settingsSanitize 的布尔那条只喂了两个字段；navigation / atlas 只钉结构
           → 没人问「坏档字段 × 同屏读数」「路由 ↔ 册目 ↔ 分册页 ↔ 寻册链接」同源
```

### 发现清单

| # | 类型 | 缺陷 | 落点 | 输入空间 | 旧实现为什么红 |
| --- | --- | --- | --- | --- | --- |
| F39 | 真缺陷（可达） | 装备期望漏「双倍战利」多抽的一次 | `core/loot.ts` `expectedEquipmentBattlesPerPiece` | `rewardMult × doubleDropRate × dropRate × bias` | 每场期望件数只算 `chance`，而装备条目 `scalesWithAttempts`、`afterWin` 传 `countMult: doubled` |
| F40 | 真缺陷（低危，可达） | 禁丹契下批量服丹报「丹药不足」 | `core/pillService.ts` `usePillBatch` | `逆旅契（无 / 禁丹 / 禁法宝）× 丹（即时 / 增益）× 存量 × 批量数` | 批量只看「第一枚没服下」就报存量不足；单服报「本世契下不得服丹」 |
| F41 | 真缺陷（坏档可达） | `settings.sanitize()` 漏 5 个布尔字段 | `stores/settings.ts` | 七个布尔开关 × 字符串/数字/null/数组/NaN/±Infinity | 5 项原样透传：`soundDesk.active` 变 NaN、`label` 仍按 truthy 写「开 · 50」 |
| B24 | 边界（当前不可达） | `isBoss` 参数未被函数读；首领战实际「每场必出一件」 | `core/loot.ts` | `isBoss: true × rewardMult` | 传 true 仍给普通战口径（3.3 场/件），真值是 1.0 |
| B25 | 边界（口径） | 当场折成器灵尘的装备仍计「拾获」件数 | `core/loot.ts` `DropSummary.items` | 智能收纳开启 × 只放行装备掉落 | 与接口注释「真正新增的实物条数」不一致；尘另有一本账 |
| B26 | 边界（不可达） | 批量入口把 `count ≤ 1`（含 0 / 负数）当 1 次 | `core/pillService.ts` 两个 batch 函数 | `count ∈ {0,-3,1,2,5,7} × stock` | `count ≤ 1` 直接落到单次路径；UI 只传 `PILL_BATCH = 5` |

### F39：装备期望漏「双倍战利」多抽的一次

**最小输入** `{ mods: { doubleDropRate: 0.5 }, rewardMult: 1, isBoss: false }`。

```text
期望（与 afterWin 同一张表）  装备条目命中率 0.3，翻倍场多抽一次
                            → 每场期望 0.3 × (1 + 0.5) = 0.45 件 → 2.22 场/件
实际（旧实现）              1 / 0.3 = 3.3 场/件
```

**证据链**：

```text
loot.ts:433   equipment 条目 scalesWithAttempts: true
loot.ts:480   afterWin 掷 doubled，并以 countMult: doubled 掷表
drops.ts:80   attemptsOf = base × countMult  → 翻倍场 attempts 从 1 变 2
loot.ts:627   expectedMaterialsPerBattle 含 1 + clamp(doubleDropRate) —— 同卡另一行认
```

**可达性**：`AdventureView.vue:1662` → `exploreModeText.ts:199/203/275`，同一张模式行
上的「装备 N 件」「约 N 场一件」「余 N 件装不下，当场折作器灵尘」全从这个数派生。
福缘来源是正常内容：丰饶（dd1）/满载（dd2）词条各部位可叠、探宝天赋、灵兽性格、
功法分支。按 `0.3 × (1+p)` 反算，p = 0.1 / 0.2 / 0.5 时卡上读数比实际疏 8% / 19% / 49%。
原文写作 `mods` 入参却只取了 `dropRate`、漏了同为掉落词条的 `doubleDropRate`。

**修复（已获 Lead 授权，最小 1 行口径）**：每场期望件数
`chance × (1 + clamp(modOf(mods, "doubleDropRate"), 0, 1))`，与材料行同口径。
`isBoss` 仍保留在签名里（见 B24），不删签名。

**残留表示边界（B27）**：`1 / 期望件数` 的下限 1 是为「场一件」的文案口径写的。
当 `chance × (1 + p) > 1`（dropRate 叠到 0.58 以上且福缘不为 0，词条 + 天赋 + 灵兽 +
功法可达）时，卡上仍写「约 1 场一件」，而实际已是「每场 1.x 件」。这是**文案口径**
装不下期望 > 1，不是本次修复漏项；本轮只登记，未改产品（改法要给 `exploreModeText`
加「每场 N 件」分支，属产品决定）。

### F40：禁丹契下批量服丹报错原因错

**最小复现**：

```text
player.setLifeTrial({ trialId: "tr_duanliang", at: 0, paid: 36 })   // 断粮契：本世不得服丹
inventory.addPill("p_jvqidan", 5)
usePillBatch("p_jvqidan", 5)   →   0 枚服下、包内仍 5 枚
```

```text
期望（与单服同源）  「本世契下不得服丹」
实际（旧实现）      「丹药不足」—— 而包里明明有五枚
```

**可达性**：`data/lifeTrials.ts` 的 `tr_duanliang` 是正常可签的契（cost 36）；
即时丹的批量按钮由 `InventoryView` 的 `canBatchPill = !def.buffId` 挂出。玩家被引向
「再去买丹」——而买来仍然不能服。单服路径 `pillService.ts:85-86` 的理由本来是对的。

**修复（已获 Lead 授权）**：`usePillBatch` 入口先判 `lifeTrialBansItem("pill")`，
命中就报与单服逐字相同的禁令并返回 0（`pillService.ts:181`）。

### F41：`settings.sanitize()` 漏 5 个布尔字段

**最小复现**（坏档切片 → 启动修形 → 设置页首屏）：

```text
settings 落盘切片   {"musicOn":"off","sfxOn":"off","...}
sanitizeOfflineInputs()（core/offline.ts:916）→ settings.sanitize()
旧实现：两个字符串原样留下
soundDesk.active = Number("off") + Number("off") = NaN
```

```text
期望  布尔开关收成 false → 章首「俱静」、声道行「乐静 · 音静」
实际  章首「俱静」（active 两个 === 都不成立），声道行「开 · 50」（truthy）
      —— 同一屏两句话（SettingsView.vue:59 与 settingsDesk.ts:61/68）
```

**同族后果**：`privacyAccepted = "no"` 被 `router/guard.ts:31` 的 truthy 判定当成
「已同意隐私」，欢迎页的勾选整页绕过；`hapticsOn` / `reduceMotion` 的坏值同样直接
渗进触感与战报回放。**可达性与前几组坏档同一条路**：落盘 / 导入只校验 JSON
（`utils/storage.ts:447-449` serializer 就是 JSON.parse；`validateImportPayload`
只查 player/game 两片存在），`sanitizeOfflineInputs` 是唯一修形口。

**修复（已获 Lead 授权）**：五项都收成 `=== true`（`stores/settings.ts:84-88`），
与既有 `installNoticeDismissed` / `dndEvents` 同一条纪律。

### 边界登记（不另计缺陷，产品未改）

- **B24** `expectedEquipmentBattlesPerPiece` 的 `isBoss` 参数**没有被函数读**。
  首领战的装备是「每胜一场保底一件」（`guaranteed` + `guarantee: isBoss`），
  与普通战的「约 N 场一件」不是一个口径：传 true 仍给 3.3，而实际是 1.0。
  当前全仓没有调用方传 true（`core/fuzz/lootRateFuzz.spec` 反向扫描全仓，传 true 即红），
  故按边界登记；传 true 之前要先实现首领口径。这也解释了为什么保留参数而不删签名。
- **B25** `DropSummary.items` 把「掉落即被自动回收折成器灵尘」的装备也计 1 件，
  而接口注释写「战报里真正新增的实物条数」。实测（智能收纳开、只放行装备那一掷）：
  `items = 1`、入包 0、`dust = 2`、`DropSummary.dust` 与资源账同源。会话总结因此写
  「拾获 1 件、器灵尘 2」——尘另有账，玩家不会丢信息，但「拾获」与「入包」在
  自动回收玩家身上不是同一个数。属口径边界，本轮不改（改成只计入包会与「掉落件数」
  的既有读法打架）。
- **B26** `usePillBatch` / `craftPillBatch` 在 `count ≤ 1` 时直接走单次路径：
  `count = 0` 或负数仍会服/炼 1 次。UI 只传 `PILL_BATCH = 5`，故不可达；按钮数若
  改成可配置，要先定「0 是取消还是照做一次」。

### 误报排除

1. **`expectedMaterialsPerBattle` 的 `isBoss` 不参与数值**：材料三渠道（灵草 / 玄铁 /
   残页）在 `dropEntriesFor` 里本来就没有首领倍率（×4 / ×2.5 / ×3 只给灵石、装备、丹药），
   传 true 与 false 结果相同是**正确**的；不能按「参数没读就是漏」判缺陷。
2. **`afterWin` 的概率钳制 / 首领保底 / 翻倍多抽**：已有 `loot.spec` 的 ISS-030 与
   `engineDropsParity` 逐颗骰子覆盖。本组只把它们当口径复核，没有新反例。
3. **`noteBeats("4t")` 被 `parseInt` 读成 4 拍**：数据里没有三连音记法（`MELODY` /
   `PIPA` / `CHIME` 只用 `Nn` 与 `Nn.`），且兜底给出正有限拍数。判它错需要构造数据里
   不存在的记法，属「不可测的假设」，不登记。
4. **材料期望与种子化模拟差 0.04 件/场**：那是「一位小数四舍五入」的正常量化误差
   （模拟 20 万场后收敛到表口径，偏差 < 0.04），不是不同源；`loot.spec` 已把取整方式
   （round 而非 floor）钉死。

### 故障注入验证（第十二组）

三条修复都先按旧实现跑红，再用「把对应产品文件 `git checkout` 回 HEAD」的方式复演一次；
恢复后与备份 `cmp` 一致。注入的是真实旧实现，不是另写一个假函数。

| 注入 | 命中用例（红） | 红点原文 |
| --- | --- | --- |
| `git checkout -- src/core/loot.ts` | `lootRateFuzz` F39 两条 | `doubleDropRate=0.1:卡上写「约 3.3 场一件」，而掉落表期望是 3.03 场一件` |
| `git checkout -- src/core/pillService.ts` | `alchemyBatchFuzz` F40 两条 | `禁丹契下连服报的是「丹药不足」` / `批量与单服说了两句不同的话` |
| `git checkout -- src/stores/settings.ts` | `settingsBoolFuzz` F41 三条 | `musicOn = "false" 修形后仍不是布尔` / `soundDesk.active 不是有限数` / `privacyAccepted = "no" 未被归一` |

### 运行结果与范围

```text
bun run test -- src/core/fuzz                    Test Files 37 passed (37)
相关既有 spec（24 个）                            Test Files 24 passed (24)
bun run type-check                               exit=0
bunx vp lint <9 个改动文件>                       0 warning / 0 error
bunx vp fmt --check <9 个改动文件>                All matched files use the correct format
```

相关既有 spec 清单：`loot`、`engineDropsParity`、`explorationPlan`、`exploreModes`、
`ui/exploreModeRowFoe`、`ui/bagOverflow`、`pillBatch`、`pillService`、`pillRecipeLedger`、`recipeGate`、`craftability`、
`pillBanWiring`、`engineCraft`、`stores/settingsSanitize`、`stores/settings`、
`ui/settingsDesk`、`settingsWiring`、`audioVolumeChain`、`audio`、`ui/navigation`、
`ui/atlas`、`dailyRouteTab`、`saveRoundTrip`、`hapticReduceMotion`。未跑全量 test；
未跑真浏览器门（设置页同屏两说的证据是 `soundDesk` 纯函数 + 模板行号，
不是截图）。

本批改动以下路径，未提交 git：

```text
 M src/core/loot.ts
 M src/core/pillService.ts
 M src/stores/settings.ts
 M docs/verification/property-tests.md
 M docs/verification/invariants.md
?? src/core/fuzz/lootRateFuzz.spec.ts
?? src/core/fuzz/alchemyBatchFuzz.spec.ts
?? src/core/fuzz/settingsBoolFuzz.spec.ts
```

工作区里其余 `M` 是并行任务（文案 vs 结算审计、结构减量）的改动，不属于本组交付。
新增 3 个 spec 后 `docs-check` 的全局 spec 计数会变；README / `docs/development.md`
那两处按既有约定由 Lead 统一收口。

## 反例搜猎（第十三组：启动归来结算 / 弟子出发境界 / 灵脉与洞府读形）

本组换了三对「被比对象」，都不是「某个函数算得对不对」：

```text
启动顺序       vs  修形入口（谁先跑）
持久化字段     vs  业务值域（境界 / 主脉 id / 余数域）
页面读数       vs  未修字段（DongfuView 的 veinFact）
```

### 模块与输入空间

```text
模块 A  启动链：App.vue 的 onMounted × engine.start() × settleReturn()
        输入空间 = 导入门槛（player/game 是 object）接受的任意 JSON 形状；
        重点分片：market.consign / market.stock / bounty.orders /
        apprentice.apprentices（null、对象、元素为 null）
模块 B  弟子任务：apprentice 分片 × task.rewardMajor × 五门差事 × 出发档
        rewardMajor ∈ {0..MAX_MAJOR, 负值, 1e9, NaN（只在内存里，JSON 无 NaN）, 缺失}
模块 C  灵脉 / 洞府：dongfu 分片 × veinMain × frac × levels
        veinMain ∈ {7 个真实 id, null, "ghost", 非字符串}
        frac ∈ {[0,1), 负值, 非有限, ≥1}；levels 越界（离线封顶回归）
```

### 发现列表

| # | 分类 | 最小输入 | 期望 / 实际（旧实现） | 可达性 | 修法与回归 |
| --- | --- | --- | --- | --- | --- |
| F42 | **真缺陷**（启动顺序 / 坏档白屏停摆） | 导入明文档 `data.market={stock:[],stockedAt:0,consign:null}`（导入返回 null，水合出 `consign===null`） | 期望：先 `sanitizeOfflineInputs()` 再结算，`engine.start()` 正常启动；实际：`App.vue:367` 先 `settleReturn`，抛 `TypeError: consign.value is not iterable`，同一 onMounted 回调中断、`engine.start()` 不再执行 —— 修形 / 离线结算 / 心跳全停，刷新重演 | 导入路径（支持明文 JSON）→ 重载 → 首拍；同类：`market.stock:null`、`bounty.orders:null`、`apprentice.apprentices:null`、`[null]` | `App.vue`：`settleReturn` 整块挪到 `engine.start()` 之后（引擎第一步就是修形）；回归 `startupOrderFuzz.spec.ts`（源码顺序 + 坏切片 + 反空转 + 只读页） |
| F43 | **真缺陷**（坏档造资源） | 导入档 `apprentice.apprentices=[{…,task:{spec:"adventure",rewardMajor:1e9}}]` | 期望：`rewardMajor` 夹回 `[0,MAX_MAJOR]`，一趟灵石与最高合法境界同量级；实际：修形后仍是 1e9，`collectFinished` 入账 `{m:2.49,e:278753601}`，`toNum()` = Infinity；`-3` 也被静默夹成第一档 | 导入 / 手改档；与 F8（负等级倒赚）、F29（负价买货进账）同族 | `stores/apprentice.ts` sanitize 夹 `Math.max(0, Math.min(MAX_MAJOR, Math.floor(rm)))`（非有限仍回 undefined）；回归 `apprenticeCrossSaveFuzz.spec.ts` |
| F44 | **真缺陷**（坏档渲染抛错） | 导入档 `dongfu.veinMain="ghost"`（其余默认） | 期望：修形置 null（「尚未立主脉」），洞府页可读；实际：`veinMain` 仍是 "ghost"，`DongfuView.vue:479` 的 `veinDef(main).name` 抛 `Cannot read properties of undefined (reading 'name')` | 导入 / 手改档；境界 ≥ 灵脉门槛时洞府页才渲染那一段 | `stores/dongfu.ts` sanitize：`veinMain` 不在 `VEINS` 里则置 null（不补造方向、点数一条不动）；回归 `dongfuVeinOfflineFuzz.spec.ts` |
| F45 | **真缺陷**（坏档静默停摆） | `dongfu.frac={herb:-1e9,ore:-1e9,wudao:0}` + 灵田 / 聚灵阵各 1 级 | 期望：修形把负零头夹进 `[0,1)`，一天产出为正；实际：负值原样留下，`produce(86400) = {}`（建筑与等级都在，产出永远 0） | 导入 / 手改档；`frac` 的唯一合法写入口是 `accrue`，其输出恒在 `[0,1)` | `stores/dongfu.ts` sanitize：非有限或负 →0；≥1 取小数部分（整数部分早该入账，留在零头里等于下次白送）；回归 `dongfuVeinOfflineFuzz.spec.ts` |

本组**没有新边界**。两条容易被误当成新发现的，已在动手前排除（见下「误报排除」）。

### 最小复现

三条都用「导入形态的分片直接落进 storage → 真 Pinia + 真 persistedstate 水合」复现，
不依赖手改浏览器存储（导入路径本就支持明文 JSON，`core/save.ts` 文件头写明兼容旧版明文）：

```ts
localStorage.setItem(persistConfig("market").key,
  JSON.stringify({ stock: [], stockedAt: 0, consign: null }));
useMarketStore();                     // 水合出 consign === null
settleReturn(Date.now());             // 旧实现抛 TypeError（F42）

sanitizeOfflineInputs();
settleReturn(Date.now());             // 修形后同一份坏档不抛
```

F43 的真实流水（旧实现）：

```text
rewardMajor=1e9 → apprenticeSpoils("ap_lingtong","adventure",1e9,1)
  = { stone: { m: 2.4929250867115234, e: 278753601 } }
toNum(stone) = Infinity
```

F44 的读法（旧实现，`DongfuView.vue:476-480` 的 `veinFact` 逐字同形）：

```text
veinMain="ghost" → veinDef("ghost").name
  TypeError: Cannot read properties of undefined (reading 'name')
```

### 故障注入（旧实现复现）

三条都先把修复 stash 掉、确认对应用例当场红，再 `git stash pop` 恢复；
恢复后 3 个新 spec 全绿、相关既有 spec 全绿：

```text
git stash push -- src/App.vue               → startupOrderFuzz 的顺序判据红
git stash push -- src/stores/apprentice.ts  → apprenticeCrossSaveFuzz 的 1e9 / -3 / 真实流水三处红
git stash push -- src/stores/dongfu.ts      → dongfuVeinOfflineFuzz 的主脉与零头两类红
```

### 误报排除（本组明确不重复 / 不翻案）

- **灵脉点数超容量 / 超单脉上限**：上一组（第六组）已作为**边界**登记 ——
  `createPointPool` 的文件头明写「换主脉不作废已投点数」，读的时候按上限截断
  等于没收玩家投入，那个口径是对的。本组只修「主脉 id 认不得（渲染抛错）」
  与「余数负值」，不重复、不翻案。
- **成就 / 任务计数跨读档幂等与发赏差量**：`achievementDailyFuzz.spec.ts` 已守
  日课结算幂等 / 目标边界、`mainQuestCounterFuzz.spec.ts` 已守一次 track 推进
  j−i 节的面值守恒 / 完成态读档不重发终章赏 / 修形不发赏、
  `titleSaveOrderFuzz.spec.ts` 已守 `titlesOwned` 的跨 store 修形顺序。本组不重开。
- **天时 / 渡劫劫型与宿慧**：`tribulationWeatherFuzz.spec.ts` 已守跨界的「等一天」
  与结算同源（F16）、`linggenElementFuzz.spec.ts` 已守 2^11 灵根子集 × 5 劫型的
  减免三通道同源、`reincarnationPreviewFuzz.spec.ts` 已守宿慧预告 = 确认后总额。
  `heavenInsight` 门槛与到顶守卫在 `docs/development.md` 第 443 轮有结论。
  本组不重开。
- **`frac` 的旧断言 `wudao:3`**：`stores/dongfu.spec.ts` 原把 3 当合法零头保留。
  `accrue` 的输出恒在 `[0,1)`，留着 3 等于下一次产出白送 3 点，故按新值域
  改为断言 0（更严，不是放宽）。

### 运行结果

```bash
bun run test -- src/core/fuzz
```

```text
Test Files  40 passed (40)        （37 个既有 + 本批 3 个；连续两次一致）
```

相关既有 spec（15 个；含 `stores/dongfu.spec.ts` 那条按新值域收紧的断言）：

```text
useReturnSettle / apprenticeDispatch / apprenticeSeekPill / apprenticeService /
buildingCardSource / buildingPairing / buildingService / veinChannelCoverage /
veinEconomyAudit / veinService / veinVisibility / apprentice / bounty / dongfu / market
Test Files  15 passed (15)
```

离线 / 存档相关（13 个文件）：

```text
offlineClockSkew / offlineFuzz / offlineLedger / offlineModeReward / offlineParity /
offlineScope / offlineWinnableLoot / engineFacilitiesParity / offlineCap /
storeResilience / importCorruption / saveFailureNotice / saveRoundTrip
Test Files  13 passed (13)
```

```text
bun run type-check                         exit=0
bunx vp lint <本批 7 个文件>                0 warning / 0 error
bunx vp fmt <本批 7 个文件>                 Finished（改动后复跑 3 个新 spec 仍全绿）
```

### 范围证据

本批改动（`git status --short` 里属于本任务的路径）：

```text
 M src/App.vue                              ← F42：settleReturn 整块挪到 engine.start() 之后
 M src/stores/apprentice.ts                 ← F43：rewardMajor 夹回境界域
 M src/stores/dongfu.ts                     ← F44/F45：veinMain 校验 + frac 值域
 M src/stores/dongfu.spec.ts                ← frac.wudao 3→0（旧断言按新值域收紧）
 M docs/verification/property-tests.md      ← 本节 + 结论 / 前言
 M docs/verification/invariants.md          ← §9 第十三组
?? src/core/fuzz/startupOrderFuzz.spec.ts
?? src/core/fuzz/apprenticeCrossSaveFuzz.spec.ts
?? src/core/fuzz/dongfuVeinOfflineFuzz.spec.ts
```

未改其他产品源码 / 既有 spec（`stores/dongfu.spec.ts` 那一行除外，理由见上）；
未改 `package.json` / `vite.config.ts`；未提交 git。工作区里
`M src/core/formal/*.spec.ts`、`M src/core/property/*.spec.ts`、
`M docs/verification/code-size.md` 是并行任务（task-32）的改动，不属于本批。

## 反例搜猎（第十四组：启动修形链 / 秘境仇敌快照 / 逐站兜底）

本组接着第十三组的启动链往下挖一层。F42 的修法把 `settleReturn` 挪到
`engine.start()` 之后，理由写在 `App.vue` 的注释里：「先让引擎把档修成可用形状，
这一拍才结算」。这是一句**依赖**，而依赖的另一端没有判据 —— `sanitizeOfflineInputs()`
是 17 个 store 的直调链，没有逐站兜底。于是本组换的两对「被比对象」是：

```text
修形链的前提   vs  修形链的内部   （settleReturn 依赖 sanitize 跑完；sanitize 无隔离）
持久化快照     vs  消费侧字段     （secretRealm.foe：修形校验的字段 ⊂ 消费侧读的字段）
```

### 模块与输入空间

```text
模块 A  启动链：App.vue 的 onMounted × engine.start() × settleOffline × settleReturn
        输入空间 = 导入门槛（player/game 是 object）接受的任意 JSON 形状；
        重点：player.secretRealm.foe（修形读它）× market.consign（settleReturn 读它）
模块 B  秘境仇敌快照：foe ∈ {null, 数字, 字符串, 布尔, 缺 skills,
        attack/defense/maxHp 为 null, attack/defense/maxHp 为空对象}
        × 合法 foe（反空转：修形不许把好敌人也丢掉）
模块 C  修形链隔离：任一站 sanitize 抛错 × 后续 16 站是否照跑 × 离线收益是否仍入账
```

### 发现列表

| # | 分类 | 最小输入 | 期望 / 实际（旧实现） | 可达性 | 修法与回归 |
| --- | --- | --- | --- | --- | --- |
| F46 | **真缺陷**（坏档 / 修形链中断 / 离线收益被存掉） | 导入档 `data.player={major:3,secretRealm:{realmId:"sr_kurong",layer:1,foe:null}}`（`game` 分片照常给 started:true、lastActiveAt 为 2h 前） | 期望：`sanitizeOfflineInputs()` 不抛，读不下去的 foe 整栏作废，离线归来照常结算；实际：`player.ts:908` 的 `"maxHp" in foe` 抛 `TypeError: Cannot use 'in' operator to search for 'maxHp' in null`，player 是链上第一站 → 其余 16 个 store 不修形、同一 try 的 `settleOffline()` 一并跳过（实测 2h 离线修为 **+0**，合法档 +1,513,505），而 `game.stampActive(now)` 已把 `lastActiveAt` 推平 —— 这段收益永久丢失，每次重开重演 | 导入 / 手改档；`foe` 非对象的形状同理（数字 / 字符串 / 布尔） | `stores/player.ts`：新增 `foeShapeOk`，name / attack / defense / maxHp（GNum 的 m、e 有限）/ speed / skills / mods 全成形才留，否则 `foe: undefined`（与 `sanitizeMarkReplay` / `sanitizeVoidWorld` 同一口径）；回归 `startupRepairFuzz.spec.ts` |
| F46-b | **真缺陷**（同一守卫的另一面：过检后消费侧坏） | `foe:{name:"影",attack:null,defense:null,maxHp:null,speed:1,skills:[],mods:{}}`；另一形 `attack/defense/maxHp: {}` | 期望：读不下去的快照整栏作废；实际：`typeof null === "object"` 且 `"maxHp" in foe` 为真 → 原样保留。`SecretRealmCard` 的 `preview` → `secretLayerPreview` → `previewRngFor` 读 `foe.attack.m`，历练页渲染期抛 `Cannot read properties of null (reading 'm')`；空 GNum 那一形连抛都不抛：预览报「胜算在握」（0.93）、`fightSecretLayer()` 直接判胜（实测 `{"win":true,…}`）—— 坏档白拿秘境战利 | 导入 / 手改档；玩家正在秘境中时历练页才渲染那一张卡 | 同一处 `foeShapeOk`；回归 `startupRepairFuzz.spec.ts`（预览不抛 + 作废后 `rate === 0`「莫测」+ 实战现掷不抛） |
| — | **修法（非独立缺陷，只到链内）**：F42 的排序修法依赖「修形链跑完」，本批把它变成**链内**真前提 | 旧实现：任一 store 的 sanitize 抛错都会让 `engine.start()` 吞掉异常后继续，`settleReturn` 在半修形档上执行 | 期望（收窄）：一站失败，其余照修，链尾统一报一次；**不保证**结算消费者一定成功 —— 结算消费站若仍读到未修好的字段，仍可能失败并吞掉本次离线收益（第十五组 B36 用故障注入证伪了 I14-3 的旧写法） | 任意未来新增的 sanitize 抛错（F46 只是一个触发器）；结算侧的暴露面见 B36 | `core/offline.ts`：17 站改为 `sanitize(store, () => useXStore().sanitize())`，逐站 try/catch 记 `{store,error}`，链尾 `console.warn` + `recordRuntimeDiagnostic({info:"sanitize.store"})` 统一报一次（不静默吞），后续站的调用形态不变（`storeResilience` 的静态扫描仍能对上） |

### 最小复现

与导入路径等价的落盘（导入只校验 player / game 是 object，`foe` 不设门槛）：

```ts
localStorage.setItem(persistConfig("game").key, JSON.stringify({
  started: true, lastActiveAt: Date.now() - 2 * 3_600_000,
}));
localStorage.setItem(persistConfig("player").key, JSON.stringify({
  major: 3,
  secretRealm: { realmId: "sr_kurong", layer: 1, enteredAt: 1, foe: null },
}));
bootStores();
engine.start();          // 旧实现：抛出后被吞，settleOffline 未执行
settleReturn(Date.now());
```

旧实现实测流水（`bun run test -- src/core/fuzz/startupRepairFuzz.spec.ts`）：

```text
[引擎] 离线结算异常 TypeError: Cannot use 'in' operator to search for 'maxHp' in null
    at Proxy.sanitize (src/stores/player.ts:908)
    at sanitizeOfflineInputs (src/core/offline.ts:906)
离线 2h：合法档 exp 1000 → 1,514,505；foe:null 档 exp 1000 → 1000（+0）
补上 market.consign:null 后：settleReturn 抛 TypeError: consign.value is not iterable
```

### 故障注入（旧实现复现）

先把两处修法撤回（`git checkout HEAD -- src/stores/player.ts src/core/offline.ts`），
对应用例当场红，再恢复（`cmp` 逐字确认恢复成功）。红的正好是缺陷面：

```text
六个坏 foe 形状（null / 数字 / 字符串 / 布尔 / null 三维 / 空 GNum）   红
坏 foe 过检后秘境预览抛错                                             红
坏 foe 作废后实战现掷                                                 红
 foe 坏掉时 2h 离线修为仍入账                                         红
 F42 组合坏档（foe:null + consign:null）启动链不中断                    红
 单站抛错不打断整条链（player 抛一次，market/quests 仍被修形）          红
反空转：合法 foe 修形后原样保留、预览可用                               绿（修复前后都绿）
只把 foe 抹成 undefined 后同一条链路恢复（根因就是那一处守卫）          绿（修复前后都绿）
```

### 边界登记（不修，记下取舍）

- **B31 超时 fail-open 之后改判只读：心跳仍在跑。** `acquireSaveWriterRole` 的
  500ms 探测超时先按写者答 `true`（fail-open，不让启动挂在锁上）；若稍后锁回调
  才回「没拿到」，`core/singleWriter` 会把本页翻成 `saveReader` 并 `blockSaveWrites()`。
  但此时 `App.vue` 已按「我是写者」跑过 `engine.start()`，而 `saveReader` 只在
  onMounted 读一次、没有 watcher，`blockSaveWrites()` 只管写盘不碰引擎 ——
  这一页会带着**仍在推进的心跳**做只读页，正是 `App.vue` 注释要避免的「假读数」。
  可达性：锁服务慢 / 主线程被长任务占住，回调晚于 500ms。横幅已说明「进度不会保存」，
  不会误导存档，故只登记不改（属 fail-open 取舍）。
- **B32 `App.vue` 注释与实现不同口径。** 注释写「只读页整段跳过」，
  而 `settleReturn` 实际被无条件调用，跳过靠 `market` / `bounty` / `apprentice`
  四道 store 闸（`useReturnSettle.ts` 文件头明写「只读页由各 store 自己拦下,
  这里照调不误」）。两处话不一致，后来者可能据此在 App 侧加冗余 if，或反过来
  删掉 store 闸。建议把 App 那句改成「只读页由各 store 闸拦下」。
- **B33 前缀键域收进了两个非存档偏好键。** `isSaveOwnedKey` 把任何 `xuanshu.`
  前缀键都算作本作键域，于是 `applyImportPayload` 成功导入与 `clearAllSave()`
  都会删掉 `xuanshu.boot-theme`（首帧主题）与 `xuanshu.swSeenVersion`
  （「稍后」更新的版本记账）—— 实测清档后只剩 `other.app.key`，导入成功后只剩
  `xuanshu.game` / `xuanshu.player`。影响：导入后同一版本的更新提示可能再现、
  首帧主题退回系统偏好（下次启动由 settings 重写）；均非进度数据，登记不修。

### 误报排除（不重开）

- `player: null` 被导入门槛接受：`importCorruption.spec` 明写这是「接受半损坏档、
  由 sanitize 修成形」的设计口径，本组不翻案 —— F46 修的是**修形自己抛错**，
  不是「接受坏形状」。**`game: null` 在第十五组改判为拒绝（F49）**：`started`
  不是 sanitize 修得出来的字段，放行只会让导入成功却停在欢迎页、角色不可达。
- F42 的既有五种坏切片（`market.consign` / `market.stock` / `bounty.orders` /
  `apprentice.apprentices` 为 null 或含 null 元素）已由 `startupOrderFuzz.spec.ts`
  覆盖，本组只补「修形链本身被打断」这一层，不重复。
- 修形失败的那一站保持原状（不补造、不回滚）：坏档本来就有一片没修，
  「少修一片」远好过「一片都不修」—— 这是取舍，不是遗漏。

### 运行结果

```bash
bun run test -- src/core/fuzz
```

```text
Test Files  41 passed (41)
```

相关既有 spec（启动 / 存档 / 离线 / 秘境，17 个）：

```text
storeResilience / startupOrder / singleWriter / useReturnSettle / importCorruption /
saveRoundTrip / saveFailureNotice / storeRoundTripLaws / secretRealm /
secretRealmCostScaling / secretRealmCoverage / secretRealmHealScope /
secretRealmValue / startupOrderFuzz / secretLayerStateFuzz / secretPreviewFuzz /
player.rebirth → Test Files 17 passed (17)
```

离线 / 引擎相关（12 个）：

```text
offlineCap / offlineClockSkew / offlineFuzz / offlineLedger / offlineModeReward /
offlineParity / offlineScope / offlineWinnableLoot / engineTick / enginePause /
unlockChainSelfHeal / titleOwnershipOrderResidual → Test Files 12 passed (12)
```

```text
bun run type-check                         exit=0
bunx vp lint <本批 3 个文件>                0 warning / 0 error
bunx vp fmt --check <本批 3 个文件>         All matched files use the correct format
```

### 范围证据

本批改动（`git status --short` 里属于本任务的路径）：

```text
 M src/stores/player.ts                     ← F46：secretRealm.foe 的 foeShapeOk 校验
 M src/core/offline.ts                      ← sanitizeOfflineInputs 逐站兜底 + 链尾统一报一次
 M docs/verification/property-tests.md      ← 本节 + 结论 / 前言
 M docs/verification/invariants.md          ← §9 第十四组
 M README.md / docs/development.md          ← 新增一个 fuzz spec 后的 spec 计数同步（docs-check 核对）
?? src/core/fuzz/startupRepairFuzz.spec.ts
```

未改 `App.vue`、其他 store 与其他 spec；未改 `package.json` / `vite.config.ts` /
`scripts/test-report.mjs`（`core/fuzz/` 已在分类映射里，新 spec 自动归入 Audit 册）；
未提交 git。B31–B33 三条边界只登记，未改产品源码。

## 反例搜猎（第十五组：启动链隔离之后 / 导入两入口 / 只读页 / 可见性）

本组接第十四组往下走:上一批把「修形链本身跑不跑得完」修好了,于是这一批换的
两对「被比对象」是:

```text
修形链的隔离   vs   结算消费者的前提   (sanitize 逐站兜底;settleOffline/settleReturn 仍在链外)
导出的完整声明 vs   导入的两道门        (skipped=[];validateImportPayload vs inspectImportText)
```

### 模块与输入空间

```text
模块 A  修形链隔离:17 站 × 一次只让一站 sanitize 抛错(故障注入)
         × 该站是否被 settleOffline / settleReturn 消费 × 2h 离线归来
模块 B  导入/导出: game 分片 ∈ {对象, null, 字符串, 缺失}
         × player 分片 ∈ {对象, null, 缺失, 字符串} × 两个入口(设置页 inspect / 欢迎页直调)
模块 C  只读页:盘上坏档(nemeses:null / lastBattle.loot:"x") × saveReader
模块 D  可见性/卸载:hidden / beforeunload × 待刷队列里有无变更 × 盖章与刷盘的先后
```

### 发现列表

| # | 分类 | 最小输入 | 期望 / 实际（旧实现） | 可达性 | 修法与回归 |
| --- | --- | --- | --- | --- | --- |
| F48 | **真缺陷**（启动链 / 兜底只到一半） | `market.sanitize` 抛错（模拟任一未来修形 bug）+ 盘上 `market.consign:null`；`engine.start()` 已吞掉修形异常并跑完 | 期望：`settleReturn` 抛错时只记诊断、onMounted 继续；实际：`App.vue` 的 `settleReturn(Date.now())` 在 try 之外，抛 `TypeError: consign.value is not iterable`，同一个 onMounted 回调中断 —— 之后的浮层挂载、全局键鼠监听、只读探测与 PWA 接管全部不执行（F42 的现场） | 需要 market / bounty / apprentice 任一站的 sanitize 抛错；F46 的隔离恰恰允许这种「半修形档」继续。当前 17 站无自然触发（见下「反空转」），故属**潜在**；F46 本身三天前就是一个自然触发 | `App.vue`：`settleReturn` 包 try/catch，catch 里 `console.error` + `recordRuntimeDiagnostic({info:"settle.return"})` + `ui.toast` 一次；`startupChainFuzz.spec.ts` 守「注入 market 抛错时 settleReturn 确实会抛」与「App.vue 的调用在 try 内、catch 记 settle.return」（源码判据，旧实现红） |
| F49 | **真缺陷**（坏档 / 导入两入口相反 + 自导自拒） | 盘上 `xuanshu.game` 分片是合法 JSON `null`（`preflightScan` 因 `JSON.parse` 成功不隔离），`player` 正常 | 期望：导入口径只有一份，且导出不把「游戏读不进去」的档说成完整；实际：`exportSaveSnapshot()` 给 `skipped:[]`、`payload.data.game=null`；`inspectImportText(同一文件)` 判 `missingCritical:true`（设置页禁用「无法导入」）；欢迎页直调 `importSaveText` → **null（成功）**；重载后 `game.started=false` → 回欢迎页，导入的角色（`player.major=7`）在盘上却进不去，再建号会被 `initCharacter` 覆盖（`player:null` 同形：设置页按 critical 拒、欢迎页接受并按默认角色抢救） | 手改 / 半损坏 / 损坏后仍是合法 JSON 的坏档；导入支持明文 JSON，两个入口都能选到同一份文件。**本作自己**导出一份 `game:null` 的档就会得到这种「设置页拒收」的备份 | `validateImportPayload`：只把 `game` 的 null / 非对象判无效（`player:null`/缺栏仍接受，由 sanitize 修成默认角色）；`inspectImportText` 的 `missingCritical` 只看 `game`（player 缺失仍点名 skipped、但不置灰）；`buildExportSnapshot`：`game` 解析为 null / 非对象时 `skipped.push("game")` 且不写进 data，`player:null` 原样带进备份但点名 skipped；`savePlatform` 的不完整文案覆盖「形状不可用」；回归 `startupChainFuzz.spec.ts` 的 F49 两条 + `importCorruption.spec` 的 game:null 拒绝与缺 player 不再禁用 |
| B34 | 边界（可达，已修） | 盘上 `player.nemeses=null` / `adventure.lastBattle.loot:"x"` + 本页是只读页（多标签后来者） | 期望：只读页至少能安全浏览这份快照；实际：`App.vue` 只在 `!saveReader` 时 `engine.start()`，`main.ts` 又只给 writer 跑 `prepareLocalSave()` —— 只读页**一次修形都不跑**，真实消费侧（`nemeses.filter` / `loot.map`）在渲染期抛错、白屏 | writer 的修形尚未 flush（`SAVE_FLUSH_MS=5s` 窗口）时开第二页；或 writer 写盘失败 / B31 晚翻只读，盘上一直留着坏档。只读页不写盘，坏档修形本可以只在内存里做 | 已修（第二十二批）：`core/save.repairReaderSaveShape()` 在 reader 分支跑一次 `sanitizeOfflineInputs()`，经 `withBlockedSaveNoticeMuted()` 静音拦截通报；`App.vue` 保留 writer 的 `engine.start()`。回归见 `startupChainFuzz.spec.ts` 的 B34 三条（渲染 / 接线 / 写盘闸）与 `storage.spec.ts` 的静音判据 |
| B35 | 边界（可达，已修） | `xuanshu.inventory` 是坏 JSON → `prepareLocalSave()` 隔离 → 导出 | 期望：导出的「唯一保险」要么带上损坏原文，要么如实说缺了哪一片；实际：`buildExportSnapshot()` 只读主键，隔离后的 `skipped` 为空、`data` 无 inventory，导出像一份完整备份；损坏原文只留在本机 `corrupt.xuanshu.inventory`，不随备份走；导入这份备份时 inventory 静默回默认 | 存储损坏(截断/半写)是 `preflightScan` 存在的理由;玩家在设置页看到常驻提示、点「知道了」之后再导出，就会拿到一份看起来完整的缺片备份 | 已修（第二十二批）：`buildExportSnapshot()` 按 `hasCorruptBackup(id)`（探 `corrupt.` + 当前主键）把隔离坏片并入 `skipped`，数据仍不含坏片、原文仍留 `corrupt.*`；回归见 `startupChainFuzz.spec.ts` 的 B35 四条（隔离点名 / 正常档为空 / 写回默认档仍点名 / 旧前缀不算） |
| B36 | 边界（潜在，原 F47） | `cultivation.sanitize` 抛错 + 盘上 `cultivation.buffs:null` × 2h 离线 | 期望（F46 文案）：修形失败不连坐整段离线结算；实际：逐站隔离只保证**链内**不中断 —— `settleOffline` 仍在同一段 try 里读未修好的字段，抛 `TypeError: list is not iterable`（`engineBuffs.expiredBuffNames` → `toEngine(null).map`）；`engine.start()` 的 catch 吞掉后仍 `game.stampActive(now)`，2h 修为 **+0**（对照 +1,513,505），`lastActiveAt` 已被推平 —— F46 的「收益永久丢失」原样保留 | 需要某个**被结算消费的站**（player / resources / dongfu / cultivation / adventure / lore / inventory / endgame / game）sanitize 抛错。本轮用两套生成器各扫 1,445（默认态）/ 2,436（富状态、嵌套路径、带真实历练会话/弟子/坊市/悬赏）个坏形状，**当前没有一站自然抛错** —— 等下一个 F46 类 bug 就复发 | **不改产品**。I14-3 与 F46 文档口径收窄为「只保证修形链内不连坐；结算消费者若仍读到未修好的字段，仍可能失败并吞掉本次离线收益」；`startupChainFuzz.spec.ts` 用故障注入把现状钉住（修好 stampActive 语义后该用例会红，提醒回来改登记） |
| B37 | 边界（观测） | hidden / beforeunload 时刚好有一笔未进待刷队列的 `stampActive`（persist 订阅走 Vue 调度器，异步） | 期望（注释口径）：盖完时间戳再刷盘，盘上不落后；实际：本次 `flushSaveWrites()` 只写**已在队列里**的分片，刚 stamp 的那一枚要等下一次订阅调度才入队 —— 盘上最多落后 `ACTIVE_STAMP_MS`（5s）。方向安全：下次归来把这 ≤5s 算作离线（多给一点挂机收益），不会把缺席算进 `totalPlaySec` | 页面隐藏后立刻被系统冻结/关闭；页面留在后台时 5s 的节流定时器会把新盖章补上 | 登记不修。若要真修：`onVisibility`/`onUnload` 里 stamp 之后改用微任务再 flush，或给 persist 订阅 `flush:'sync'`（会改全局写盘节奏，需单独评估）。`startupChainFuzz.spec.ts` 的两条可见性用例钉住「最多落后一个盖章周期」 |
| B38 | 边界（可达） | 导入信封 `data={game:{},player:{major:7}}`；`exportSaveSnapshot` 对盘上 `xuanshu.game="{}"` 也会产出同样一份 | 期望：F49 的同一原则（能开局的档才放行）；实际：`{}` / `[]` 都过 `typeof === "object"`，`validateImportPayload` 与 `inspectImportText` 都放行；导入成功、重载后 `started=false` 停在欢迎页，`player.major=7` 在盘上不可达（与 F49 同因：gate 只看 typeof，不看能否开局） | 手改 / 半损坏且恰好是 `{}` / `[]` 的 game 分片；`importCorruption.spec` 的 NASTY 本就把 `game:{}` 当「接受、修成形」，但 sanitize 修不出 `started` | 登记不修。彻底收口要判 `game.started === true`（或从 player 反推），会改动「半损坏档不许挡在门外」的既有口径，属新设计决策；`startupChainFuzz.spec.ts` 钉住现状 |

### 最小复现与旧实现证据

F48（故障注入，非形状构造）：valid 2h 离线档 + 只把 `market.sanitize` mock 成 throw，
同时盘上 `market={stock:[],stockedAt:0,consign:null}`：

```ts
seedSlice("market", { stock: [], stockedAt: 0, consign: null });
bootStores();
vi.spyOn(useMarketStore(), "sanitize").mockImplementation(() => {
  throw new Error("injected:market");
});
engine.start();                 // 吞掉修形异常，market 保持 consign=null
settleReturn(Date.now());       // 旧实现：抛 TypeError: consign.value is not iterable
```

旧实现下 App.vue 的这行在 onMounted 里、没有 try —— 回调在 `engine.start()` 之后中断：
浮层 / 键鼠监听 / 只读探测 / PWA 接管全部不再执行。新实现把它包进 try/catch，诊断
记 `settle.return`；源码判据在 `startupChainFuzz.spec.ts`，旧实现上红。

F49（坏档 → 自导自拒）：

```ts
localStorage.setItem(persistConfig("game").key, "null");          // 合法 JSON null
localStorage.setItem(persistConfig("player").key, JSON.stringify({ major: 7 }));
const snap = exportSaveSnapshot();
// 旧：snap.skipped=[]，payload.data.game=null；inspectImportText(snap.text).missingCritical=true
//      importSaveText(snap.text)===null（欢迎页接受）；bootStores() 后 game.started===false
// 新：snap.skipped=["game"]、data 无 game；inspect 与 importSaveText 都拒绝，文案点 game
```

F47/B36（故障注入）：valid 2h 离线档 + `cultivation.buffs:null` + mock
`cultivation.sanitize` 抛错。旧/新实现都同一条：`sanitizeOfflineInputs()` 正常返回
（链内隔离生效，诊断一条 `sanitize.store: cultivation`），但 `settleOffline` 抛
`TypeError: list is not iterable`，`engine.start()` 的 catch 吞掉后 stampActive 照跑，
修为 +0（对照 +1,513,505）。

### 故障注入（旧实现复现）

F48 / F49 按「旧实现红 → 修根因 → 新实现绿」处理，注入方式是把两处修法临时撤回：

```text
 App.vue 撤回 try/catch（恢复 HEAD 版本）          F48 源码判据红
 validateImportPayload 恢复 typeof null===object    F49 旧口径:game:null 通过
 inspectImportText 恢复 player||game               F49 设置页判 player 缺失 critical
 buildExportSnapshot 恢复直接 data[id]=parsed       F49 旧口径:game:null 仍进 data、skipped=[]
```

恢复后逐字 `cmp` 确认与修后文件一致。

### 反空转与误报排除

- **当前 17 站的自然形状是稳的。** 另用两套生成器搜过:默认态 1,445 个
  (字段 / 嵌套路径 × 14 种坏 JSON 形状)与富状态 2,436 个(带真实历练会话、弟子、
  坊市、悬赏、背包、法宝、称号计数),`sanitizeOfflineInputs` / `settleOffline` /
  `settleReturn` 都**没有自然抛错**。故 F48 / B36 是「等下一个 F46 类 bug 就复发」
  的潜在缺陷,不是当前输入可达;F49 是坏档可达。
- **`player:null` 被接受不翻案。** `importCorruption.spec` 明写这是「接受半损坏档、
  由 sanitize 修成形」的设计口径;本组只改 `game` 一道门,player 维持可修。
- **`settleReturn` 本身仍会抛。** 兜底放在 App 的页面生命周期调用点,不下沉进
  `settleReturn` —— 那里返回 `{sold,reaped}` 供界面通报,吞错会让「没结算」与
  「结算了但没东西」混在一起。若将来下沉,`startupChainFuzz` 的源码判据会红,提醒改。

### 运行结果

```bash
bun run test -- src/core/fuzz
```

```text
Test Files  42 passed (42)
```

相关既有 spec（启动 / 存档 / 导入导出 / 多标签 / 引擎 / 界面层,20 个）：

```text
startupOrder / startupOrderFuzz / startupRepairFuzz / storeResilience / singleWriter /
saveRoundTrip / property/saveImport / importCorruption / importCycles /
saveCalibration / saveFailureNotice / saveMigration / savePlatform /
utils/storage / utils/savePersistence / engineTick / enginePause /
formal/saveShardLaws / uiLayering → Test Files 20 passed (20)
```

```text
bun run type-check                         exit=0
bunx vp lint <本批改动文件>                 0 warning / 0 error
bunx vp fmt --check <本批改动文件>          All matched files use the correct format
bun scripts/docs-check.mjs                 exit=0
```

### 范围证据

本批改动：

```text
 M src/App.vue                              ← F48:settleReturn 包 try/catch + settle.return 诊断
 M src/utils/storage.ts                     ← F49:validateImportPayload(game 严格)/ buildExportSnapshot(game:null 进 skipped)
 M src/core/save.ts                         ← F49:inspectImportText 的 missingCritical 只看 game + 注释同口径
 M src/core/savePlatform.ts                 ← F49:不完整备份文案覆盖「形状不可用」
 M src/core/importCorruption.spec.ts        ← F49:game:null 归入 REJECTED;缺 player 不再禁用
 M src/core/saveRoundTrip.spec.ts           ← F49:缺 player 的 missingCritical 预期改为 false
 M src/core/formal/saveShardLaws.spec.ts    ← F49:S13 的关键分片口径改为 game
 M src/core/uiLayering.spec.ts              ← F49:断言措辞「缺 game 才禁用」
 M docs/verification/property-tests.md      ← 本节 + 结论/前言 + 第十四组修法口径收窄
 M docs/verification/invariants.md          ← §9 第十五组 + I14-3 收窄
 M README.md / docs/development.md          ← 新增一个 spec 后的 spec 计数同步（docs-check 核对）
?? src/core/fuzz/startupChainFuzz.spec.ts
```

未改 `core/offline.ts` / `stores/*`（F47 按裁决只收窄文档，不改产品）；未动
`package.json` / `vite.config.ts` / `scripts/test-report.mjs`；B34–B38 只登记；
未提交 git。

## 第二十二批：B34/B35 收尾（只读页内存修形 / 导出 skipped 点名）

第二十一批把两条可达边界登记下来就停了。这一批把它们修掉 —— 两者的共同形状是
**同一条事实在两处口径不同**：

```text
修形链           vs   只读页的启动路径     （writer 跑 sanitizeOfflineInputs，reader 一次都不跑）
导出的 skipped   vs   盘上真实存在的坏片   （preflightScan 已隔离，导出仍声称完整）
```

### B34：只读页也跑一次内存修形

- `core/save.ts` 新增 `repairReaderSaveShape()`：把 `sanitizeOfflineInputs()` 包进
  存储层的一次性静音开关 `withBlockedSaveNoticeMuted()`。修形只改内存 —— 只读页的
  `blockSaveWrites()` 早把写盘闸落下；但 persist 插件仍会把修形后的 store 状态排进
  写盘队列，闸拦下时会经 `onBlockedSaveWrite` 按「玩家这一步没有保存」喊一声。
- `utils/storage.ts` 的静音只覆盖**当前这一拍**：解除放在一个宏任务之后，因为
  persist 订阅的写入落在同一拍的微任务里；玩家真正的操作发生在那之后，提示照常。
- `App.vue` 的启动分支改成
  `if (saveReader.value) repairReaderSaveShape(); else engine.start();` ——
  writer 路径一字未动；只读页的修形排在 `settleReturn` 之前，market / bounty /
  apprentice 的归来结算读到的已是修回可用的形状。

### B35：隔离坏片进导出 skipped

- `utils/storage.ts` 的 `buildExportSnapshot()` 对每个分片先问一句
  `hasCorruptBackup(id)`（探 `corrupt.` + 当前主键，即基础备份键；`backupCorruptValue`
  总是先写这一枚）。命中就并入 `skipped`，**不把损坏原文装进 `data`** —— 原文仍留在
  本机 `corrupt.*`。
- 为什么不记「本次启动隔离了谁」：备份键在重载、换标签页之后仍在，而模块级记录会
  随页面丢失 —— 「启动隔离 → 玩家导出」之间隔着一次重载时，B35 的症状照样成立。
  主键后来被写者写回默认档时也仍要点名：备份里那份是默认值，不是玩家的原始内容。

### 回归（旧实现红）

| 判据 | 位置 | 撤回修法后的红点 |
| --- | --- | --- |
| reader 坏档渲染不抛、writer 对照仍修形 | `startupChainFuzz.spec.ts` | 入口改成空转 → `nemeses.filter` / `loot.map` 两条消费侧错误原样出现 |
| App 接线：reader 走专用入口、writer 仍 `engine.start()` | 同上（源码判据） | 恢复 `if (!saveReader.value) engine.start()` → 红 |
| 只读页修形撞闸不误报、盘上零写入 | 同上 | 去掉静音 → 假通报 `[ 'xuanshu.player' ]` |
| 静音只覆盖当前这一拍、下一拍照喊 | `storage.spec.ts` | 删掉 `announceBlockedWrite` 的静音判断 → 红 |
| 隔离坏片进 `skipped`、数据无坏片、原文留 `corrupt.*` | `startupChainFuzz.spec.ts` | 删掉 `hasCorruptBackup` 点名 → `expected [] to deeply equal [ 'inventory' ]` |
| 隔离后主键写回默认档仍点名 | 同上 | 同上 |
| 改名前的 `corrupt.yunyin.*` 不算本版缺片 | 同上 | 守卫：旧前缀备份属于上一版存档 |
| 正常档 `skipped` 为空 | 同上 | 守卫：不许误报缺片 |

### 运行结果

```bash
bun run test -- src/core/fuzz/startupChainFuzz.spec.ts src/core/fuzz/startupOrderFuzz.spec.ts
```

```text
startupChainFuzz.spec.ts    35 tests（原 30 + B34/B35 七条，撤掉两条现状钉住）
startupOrderFuzz.spec.ts    10 tests
utils/storage.spec.ts       11 tests
```

连同 `utils/storage.spec.ts` 与 16 个相关既有 spec（启动 / 存档往返 / 导入导出 /
多标签 / 形式化 / 韧性）共 19 个一并跑：

```text
Test Files  19 passed (19)
     Tests  401 passed (401)
```

```text
bunx vp lint <本批改动文件>                0 warning / 0 error
bunx vp fmt --check <本批改动文件>         All matched files use the correct format
```

### 范围证据

```text
 M src/App.vue                              ← B34:reader 分支走内存修形,writer 仍 engine.start
 M src/core/save.ts                         ← B34:repairReaderSaveShape + 静音接线
 M src/utils/storage.ts                     ← B34:withBlockedSaveNoticeMuted;B35:hasCorruptBackup 并入 skipped
 M src/core/fuzz/startupChainFuzz.spec.ts   ← B34/B35 现状钉住改写为已修回归
 M src/core/fuzz/startupOrderFuzz.spec.ts   ← 只读页兜底用例的措辞(修形已前移)
 M src/utils/storage.spec.ts                ← B34:静音开关的单元判据
 M docs/verification/property-tests.md      ← 本批 + 前言/表格状态
 M docs/verification/invariants.md          ← §9 I15-4 与 B34/B35 状态
```

未改 `core/offline.ts` / `stores/*`（修形链本身没动）；未动 `package.json` /
`vite.config.ts` / `scripts/test-report.mjs`；不新增 spec 文件（回归并入既有
`startupChainFuzz.spec.ts` 与 `storage.spec.ts`），故 README / `docs/development.md`
的 spec 计数不变；未提交 git。

## 反例搜猎（第十六组：浮层栈与 Esc 输入法 / 分册路由状态 / 单写者席位）

本组选的是三处**状态最密、而既有判据只停在手写样例或源码级**的模块。与前几组不同，
这一批比的不是「某条数据与它的判据」，而是**两个消费者/两个 watch 对同一件事的解释**：

```text
栈的文档契约   vs   Esc 与安卓返回键对 closeTopModal()===false 的处理
离场页的 watch vs   目的页地址（旧页把自己的默认册回写到新页）
锁回调的时机   vs   只读收尾（封写盘 / 停引擎 / 起席位探测是四件事，翻 ref 只是其中一件）
```

### 模块与输入空间

```text
模块 A  浮层栈:push / remove(任意层) / 中途改 closable / closeTop 的随机序列
         × Esc 的输入形状(栈空 / 可关顶层 / 不可关顶层 / isComposing / keyCode 229 / 非 Esc)
模块 B  分册路由:地址 tab ∈ {合法, 非法, 空串, 重复键→数组, 数字串, 合法+额外参数}
         × 变化来源 ∈ {本页换册, 外部导航到同页, 导航到别的分册页, 导航到无分册页}
         × 历史语义(切册 replace) × goBack 的 history.state 坏形状
模块 C  写者席位:locks.request 回调 ∈ {同步 granted/null, 100ms 后 null, 超时后 null,
         超时后 granted, 永不回调, 没有 LockManager} × locks.query 坏答复
         × 迟到只读之后的直写路径(导入 / 清档 / 已排队批刷)
```

### 发现列表

| # | 分类 | 最小输入 | 期望 / 实际（旧实现） | 可达性 | 修法与回归 |
| --- | --- | --- | --- | --- | --- |
| F50 | **真缺陷**（路由状态 / 跨页回写） | `/inventory?tab=pill` 上创建 `useRouteTab(INVENTORY_CHAPTERS,"equip")`；随后 `router.push("/celestial?tab=trial")` | 期望落点 `/celestial?tab=trial`（试炼）；实际 `/celestial?tab=equip` —— `equip` 不在天界分册，静默落回默认「道途」。跳到无分册页同样被塞参数：`/home` → `/home?tab=equip` | 7 个 `useRouteTab` 页面任一停在非默认分册，再走带 `?tab=` 的跳转（玄枢图寻册、Apex 去处、资源去向）。`App.vue` 的 RouterView 是 `<Transition mode="out-in">`，旧页在离场动画期间一直挂载，两处 watch 都还活着 | `useRouteTab` 创建时记下 `route.name`，两处 watch 先核「还是本页吗」，离场页不再回写；本页换册行为不变。回归两条（目的页 `?tab=` 保留 / 无分册页不新增）+ 本页换册与 replace 语义。旧实现上红 |
| F51 | **真缺陷**（键盘 / 输入法边界） | 压一层 `BaseModal`，派发 `{key:"Escape", isComposing:true}`；Safari 末键 `{isComposing:false, keyCode:229}` | 期望：不关浮层、不 `preventDefault`（这枚 Esc 属于输入法，是在取消组字）；实际：`close()` 调用一次、`preventDefault()` 一次 | 玄枢图搜索框（本身就在 BaseModal 里）、转世道号、试炼起名。macOS Chrome/Safari 的 IME 取消键以 `key:"Escape", isComposing:true` 派发；Safari 的末键可能 `isComposing:false` 而 `keyCode:229`（Windows Chrome 报 `key:"Process"`，本就不触发） | `onWindowKey` 前置 `if (e.isComposing || e.keyCode === 229) return;`；回归三条（isComposing / 229 / 普通 Esc 仍关）+ 一条「浮层 Esc 与寻册输入框同源读 isComposing」的源码判据。旧实现上红 |
| B39 | 边界（可达，不修） | 地址 `?tab=nope`，而选中册本来就是默认册 | 页面照默认册读，地址栏保留 `nope` 不改写；切去别的分册时才会把地址归一 | 手改地址栏 / 分享被写坏的链接 | 登记不修：页面读数与地址唯一的分歧只在这个坏值本身，刷新仍落默认册；既不伪造地址也不跳页。若强行改写，等于给「地址始终规范化」立新契约，收益低于风险 |
| B40 | 边界（原生返回键，**已修**） | 顶层是 `closable=false` 的必须作答结果框（离线归来 / 突破结果 / 际遇）时按安卓返回键 | `ExitConfirmDialog.onBackButton` 在 `closeTopModal()` 返回 false 后加 `if (hasOpenModal()) return;`：不可关顶层时吞掉返回，不再回根页/叠暂别框；`modalStack.spec` 补源码判据 | 只在 Capacitor 原生返回键上可达（Web 没有这个键）；真机返回键待真机验证 | 已修（源码判据 + modalStack 栈语义） |
| B41 | 边界（可达但稀有，**已修**） | 锁服务超过 500ms 才回 `ifAvailable` 回调，且结论是 null | `App.vue` 改为 `watch(saveReader, …)`：翻只读后 `engine.stop()` + `repairReaderSaveShape()` + `startWriterWatch()`；写盘仍由 `blockSaveWrites()` 封住；`writerRoleFuzz.spec` 补源码判据 | 需要 `locks.request` 回调晚于 500ms；同一台机上两页同时开才可能撞上 | 已修：`onLateReadonly` 补齐停机/修形/探测，横幅照常显示 |

### 最小复现

F50（内存路由 + `useRouteTab`，node 直接跑；`app.runWithContext` 等价于视图 setup）：

```ts
const router = createRouter({ history: createMemoryHistory(), routes: [...] });
const app = createApp({ render: () => null });
app.use(router);
await router.push("/inventory?tab=pill");
await router.isReady();
const tab = app.runWithContext(() => useRouteTab(INVENTORY_CHAPTERS, "equip"));

await router.push("/celestial?tab=trial");   // 玄枢图寻「试炼」的去处
await drain();                                // 排空 Vue 微任务与 replace 的导航链
// 旧：router.currentRoute.value.fullPath === "/celestial?tab=equip"
// 新："/celestial?tab=trial"
```

F51（`BaseModal` 的 keydown 在模块 scope，import 前桩 window 才能拿到监听）：

```ts
vi.resetModules();
vi.stubGlobal("window", { addEventListener: (type, fn) => { if (type === "keydown") handler = fn; } });
await import("@/components/common/BaseModal.vue");
const { pushModal } = await import("@/ui/modalStack");
const entry = { closable: true, close: vi.fn() };
pushModal(entry);

handler({ key: "Escape", isComposing: true, preventDefault: vi.fn() });
// 旧：entry.close 被调一次、preventDefault 被调一次
// 新：两者都不发生；组字结束后的普通 Escape 才关
```

B41（`App.vue` 的只读分支是挂载时读一次，核心侧无法复现页面生命周期；下面是最短的可读证据）：

```text
src/App.vue  onMounted:  if (!saveReader.value) engine.start();
                         if (saveReader.value) writerWatch = setInterval(...)
core/singleWriter        超时 500ms → fail-open true；回调迟到 null → saveReader=true + blockSaveWrites()
```

### 故障注入（旧实现复现）

四处都按「临时撤回修法 → 判据红 → 恢复后逐字一致 → 全绿」跑过：

```text
useRouteTab 两处 route.name 守卫撤回        F50 两条红：
                                           expected '/celestial?tab=equip' to be '/celestial?tab=trial'
                                           expected '/home?tab=equip' to be '/home'
BaseModal 的 isComposing / 229 前置判断删除   F51 三条红（isComposing / keyCode 229 / 源码同源）
modalStack 取顶层改成 activeModals[0]       随机序列对拍、Esc 只关顶层、重入顺序三条红
singleWriter 迟到分支的 blockSaveWrites 删除 B41 的半条红：已排队的写入 5 秒后照样落盘
```

恢复方式：四处分别从临时备份 `cp` 回来，`git status --short` 与本轮改动清单逐行对齐；
`bun run test -- src/core/fuzz` 重跑全绿。

### 反空转与误报排除

- **「两扇浮层可同时打开」不是本组的新反例**：BaseModal 本就没有互斥，顿悟 / 洞府巡游
  的触发闸读 `hasOpenModal()`（`earlyGameService`），由 `eventNoClash.spec` 守着；
  本轮没有找到新的「引擎事件盖在浮层上」的可达路径。
- **同一层重复压栈是 API 边界，不是缺陷**：`BaseModal` 只在 `open` 变 true 时压一次、
  变 false / 卸载各移除一次；`modalStack` 不查重。外部若真双压，一次 Esc 只关最上面
  那一份，另一份留在栈里让「有浮层」恒为真 —— 这是使用约定，不给纯数组加去重。
- **没有 LockManager 时 fail-open、问不出席位就答 false** 是 `core/singleWriter`
  文件头写明的取舍（宁可不提示也不让玩家白刷新），不是漏判。
- **B39 的地址残留不修**：非法值仍在地址栏时，页面与地址唯一的分歧就是那个坏值本身；
  它不会把玩家送去别的册，刷新仍落默认册。
- **F51 的平台差异**：Windows Chrome 把组字中的 Esc 报成 `key:"Process"`，代码只认
  `key === "Escape"`，该平台本来就触发不到；修法覆盖的是 macOS Chrome/Safari 与
  Safari 的 229 末键。`NavigationAtlas` 的回车 / 方向键守卫只判 `isComposing`，
  没有跟着加 229 —— 那是另一处既有口径，本组不顺手改。

### 运行结果

```bash
bun run test -- src/core/fuzz
```

```text
Test Files  45 passed (45)
```

相关既有 spec（浮层 / 键盘 / 路由 / 多标签 / 只读 / 装帧，18 个）：

```text
ui/modalStack · ui/modalFocusReturn · ui/modalWorldInherit · ui/modalBackdropFit ·
ui/atlas · ui/tabKeySingleSource · ui/eventNoClash · ui/navigation · ui/folioChrome ·
core/uiLayering · core/earlyGameService · core/dailyRouteTab · core/singleWriter ·
core/startupOrder · core/saveFailureNotice · router/guard · router/goBack · utils/storage
→ Test Files 18 passed (18)
```

```text
bun run type-check                            exit=0
bunx vp lint <本批改动文件>                    0 warning / 0 error
bunx vp fmt --check <本批改动文件>             All matched files use the correct format
```

### 范围证据

```text
 M src/composables/useRouteTab.ts            ← F50：记录 ownRouteName，两处 watch 先核本页
 M src/components/common/BaseModal.vue       ← F51：模块级 keydown 前置 isComposing / 229 判断
?? src/core/fuzz/routeTabStateFuzz.spec.ts   ← 模块 B（F50 回归 + 坏地址 + goBack 坏形状）
?? src/core/fuzz/overlayStackFuzz.spec.ts    ← 模块 A（随机序列对拍 + Esc 输入形状 + F51 回归）
?? src/core/fuzz/writerRoleFuzz.spec.ts      ← 模块 C（时机矩阵 + query 坏形状 + 迟到只读封盘）
 M docs/verification/property-tests.md       ← 本节 + 前言 / 结论
 M docs/verification/invariants.md           ← §9 第十六组（I16 / F50 / F51 / B39–B41）
 M README.md / docs/development.md            ← 新增三个 spec 后的 spec 文件计数同步
                                               （1045→1048 / 965→968，docs-check 核对）
```

未改 `src/ui/modalStack.ts`（B40 只登记）、`src/core/singleWriter.ts`（B41 只登记）、
`App.vue` 与路由表；未动 `package.json` / `vite.config.ts` /
`scripts/test-report.mjs`；B39–B41 只登记；未提交 git。工作区里
`src/App.vue` / `src/core/save.ts` / `src/utils/storage.ts` 等改动属并行批次，不是本交付。

## 反例搜猎（第十七组：法宝与器魂 / 装备共鸣与词条 / 天劫与宿慧）

前 47 份 fuzz 已覆盖市场、坏档、战斗、离线、装备、回气丹、秘境、道侣、炼丹、日课、
天时、转世、收徒、试炼、洞府、奇门、星象、坊市、历世、藏珍、悬赏、灵根、主线、称号、
技能、重铸、平台、闭关、事件、道途、神界规则、战斗奖励、丹方批量、设置导航、启动链、
浮层栈、分册路由与写者席位。这三组是**有判据、但没被随机输入问过**的空白：

```text
法宝/器魂   装备实例那侧已有逐件修形（F8），而同一层的法宝 level、器魂 grade/fromName
            只筛到 id —— 「数组形状对、元素字段坏」这一层没铺开
装备共鸣    正向（每件带 set 的装备指向真实定义）与反向（每套凑得齐）都有判据，
            但「引擎只报已激活的套」与页面要的「同套件数」不是同一句话
天劫/宿慧   天时口径、劫型分布、坠劫档单调都有判据；而「多一分防御会不会更凶」
            与「宿慧阶段 / 补认预告 / 实得」同源没有被随机组合问过
```

### 模块与输入空间

```text
模块 A  法宝与器魂
  inventory.artifacts[*].{defId, level} × equippedArtifacts 的重复/幽灵 id
  endgame.souls[*].{uid, type, grade, fromName} × equippedSouls 的幽灵/超槽
  × 导入信封（data.inventory / data.endgame / data.player）→ sanitizeOfflineInputs()
  消费面：inventory.equipMods、player.finalStats、endgame.soulMods、
          SoulsView 的排序与 soulName、soulOverview.totalDepth

模块 B  装备共鸣与词条组合
  随机装配：九槽不撞槽 × 每套 required 件数 × 品质词条区间
  随机转移：源件 × 目标件 × 源词条 × 落位（新增/顶替）× 是否同时封存
  消费面：activeSets / setHookMods（战斗与 lab 同源）、setCounts（详情页件数）、
          planTransfer / transferLandings / expectedRollsToHit

模块 C  天劫与宿慧
  21 境 × 9 种天时 × 5 种劫型 × 随机词条 × 三维折算 × 灵根通道
  宿慧：五项认知表 × 存量 × 阶段阈值 × 真仙道痕 all 口径
  消费面：currentTribulationPlan / traceTribulation / runTribulation（同一批度量函数）、
          stageAt / nextStageAfter / carryLore* / loreInsight
```

### 发现清单

| # | 类型 | 缺陷 | 落点 | 输入空间 | 旧实现为什么红 |
| --- | --- | --- | --- | --- | --- |
| F52 | 真缺陷（坏档可达） | 器魂元素只修 `uid`：缺 `grade` / 非数 `grade` 让 `soulGradeDef` 取到 undefined | `stores/endgame.ts` `sanitize` | `souls[*].grade` ∈ {缺, 字符串, 负数, 超大数, NaN 字面量} × `type` ∈ {未知, 合法} × `equippedSouls` | `souls` 的元素判据只有 `typeof uid === "string"`；`soulName` / `soulMods` / `SoulsView` 排序 / `soulOverview.totalDepth` 都读 `soulGradeDef(grade).name/.mult`，缺值即 TypeError；装在某页时 `player.celestialStats` 同样抛 |
| F53 | 真缺陷（坏档可达） | 法宝 `level` 不修形；同一 `defId` 在持有/随身表里可重复 | `stores/inventory.ts` `sanitize` + `data/artifacts.ts` 的等级钳制 | `artifacts[*].level` ∈ {对象, 非数字字符串, 负, 1e9} × `artifacts` 重复 `defId` × `equippedArtifacts` 重复 id | `artifacts` 的元素判据只有 `defId` 认得；`artifactLevelLabel` 印「祭炼 NaN/9 重」、被动行印 NaN（`Math.floor(level || 0)` 对对象得 NaN）；`equipMods` 对每个随身 id 各取一次 passive，重复 id 白拿两份 |
| F54 | **真缺陷（正常可达）** | 只戴一件共鸣件时，详情页把「1/2」读成「0/2」 | `core/equipSet.ts` `setCounts` | 随机装配 × 每套 `required`；最小输入：只戴 `w_xuantie` | `setCounts` 从库的 `resolveLoadout().sets` 投影，而库只把「已达 required 的套」放进 `sets`；`EquipmentDetailDialog` 的 `?? 0` 于是把 1 件读成 0，与同屏 `resonanceGap` 的「还差 1 件」互相打脸 |
| F55 | 真缺陷（低危，可达） | 濒危减伤按波前水位触发：多 2% 护持可把「活下来剩 1.9%」翻成坠劫 | `core/tribulationDecision.ts` `waveDamage` | 雷鸣劫 5 波 × `lowHpReduction` 0.16 × `shieldOnStart` 0/0.02 × 三维折算 | `if (hpLeft < TRIB_LOW_HP_TRIGGER) dmg *= 1 - lowHpRed`：护持把波前水位抬过 0.3，那一击就吃满伤害。`traceTribulation`（预告 verdict）与 `runTribulation` 共用此函数，故「加防御反而胜算降」会同时出现在预告与结算 |

### 最小复现与证据链

**F52（器魂 · 缺 grade）**

```text
导入信封 data.endgame = { souls:[{uid:"s1", type:"fengmang"}], equippedSouls:["s1"] }
→ sanitizeOfflineInputs() → endgame.soulList[0].grade 仍是 undefined
→ soulName(soul) / soulMods(soul) 抛 TypeError: reading 'mult' / 'name'
→ 同一个坏档下 player.celestialStats 也抛（soulMods 走 soulModsFor）
```

**F53（法宝 · level 与重复 id）**

```text
① artifacts=[{defId:"af_muyu",level:{}},{defId:"af_lihuo",level:"x"}]
   equippedArtifacts=["af_muyu","af_lihuo"]
   → artifactLevelLabel 印「祭炼 NaN/9 重」；ArtifactPanel 被动行印 NaN
   → 战斗侧 artifactValue(def, level).active.amount 同样是 NaN
② artifacts=[{defId:"af_muyu",level:0},{defId:"af_muyu",level:0}]
   equippedArtifacts=["af_muyu","af_muyu"]
   → equipMods.maxHpPct = 0.1（正常 0.05），finalStats.maxHp 2.85e7 vs 2.60e7
```

**F54（共鸣件数 · 正常状态）**

```text
inventory.equippedItems = [玄铁重剑(w_xuantie)]   // 只戴一件，铁壁 required=2
setCounts(equippedItems).get("s_tiebi")  →  undefined（页面 ?? 0）
期望 1；同屏 resonanceGap 按 wornIds 算出「还差 1 件」
```

`core/equipSet.spec` 只喂了 2 件齐全的组合；`engineParity.spec` 的 `refSetCounts` 虽是
「按模板逐件数」的旧口径，但对拍只用了 tiebi(2/3 件)、xingdou(2 件)三组，全是已激活
组合，故漂移一直没红 —— 又一处「判据只守了一边」。

**F55（天劫 · 低血减伤阈值）**

```text
kind="thunder"（雷鸣劫），targetMajor=2，weatherMult=1，relief=NO_RELIEF
stat={resolve:0.18, guard:0.2904813108}
mods={lowHpReduction:0.16}
traceTribulation → survived:true,  hpLeft:+0.01942
mods 再加 shieldOnStart:0.02（「护体」词条 5~10% 的很小一份）
traceTribulation → survived:false, hpLeft:-0.01601（第 5 波坠劫）
```

随机扫描 5000 组（词条压回现实上限）：加一份防御词条后 `minHp` 变差的组数
shieldOnStart 1476 / regen 973 / tribulationResist 1140 / damageReduction 1181；
其中 survive→fail 的翻转分别 6 / 1 / 0 / 0 次。修法是**跨阈值拆分**：
阈值以上的伤害全吃、阈值以下那一段才乘 `1-lowHpRed`（对 hpLeft 与 lowHpRed 都单调，
完全落在阈值以下时与旧口径逐值相同）。

### 修复与回归

四条都按「先按旧实现复现红 → 修根因 → 新实现绿」处理：

```text
F52  stores/endgame.ts    souls 逐元素补 grade（0..5 有限整数，缺省 0）、fromName 非字符串归 ""；
                          未知 type 保留（soulName / soulTypeDesc / soulModsFor 都有兜底，不删玩家形意）
F53  stores/inventory.ts  artifacts 按 defId 去重（留首件）、level 夹 0..9 整数；
                          equippedArtifacts 去重；
     data/artifacts.ts    level 钳制收成 safeLevel（非有限值按 0），artifactValue /
                          artifactLevelLabel / artifactNextLevelGain 共用；合法 0..9 与旧口径逐位相同
F54  core/equipSet.ts     setCounts 改为按槽位去重后直接数 equipmentTemplate(...).set
                          （与 loadoutOf 的「同槽后装顶掉」一致）；activeSets / setHookMods 仍走引擎
F55  core/tribulationDecision.ts  waveDamage 的濒危减伤改为跨阈值拆分
```

### 边界登记（不另计缺陷，产品未改）

- **B42 坏档法宝件数超过当前席位**。`equippedArtifacts` 修形后仍只做「认得 + 去重 +
  指向持有表」，不按 `artifactSlotsFor(major) + artifactSlotBonus(heritage)` 截断；
  手改档塞 2 件到 1 席时两件的被动都会进 `equipMods`。正常游玩不可达（转世清空随身表、
  席位只增、`applyLoadout` 自己会截）；修点在 `sanitizeOfflineInputs`（player 与
  inventory 都修完之后），不在 inventory 单边读 major，避免 store 依赖成环。
- **B43 `traceTribulation.minHp` 不是跨坠劫波次可比的优劣量**。撑得更久的那一次终值
  可能更深（实测加 0.02 护持：第 4 波 -0.012 → 第 5 波 -0.336），而 `failedRate` 的
  注释自己写「撑得更久永远是更好的结果」。故 C 组的单调性判据写的是
  「不更早坠劫 + 幸存时 minHp 不降 + 同一波坠劫时 minHp 不降」，不是拿全局 minHp 比。

### 误报排除

1. **未知 `defId` 的法宝被修形丢掉**是既有口径（`stores/inventory.ts` 原本就判
   `artifactDef(art.defId)`），不是本轮漏删；未知 `type` 的器魂则**刻意保留** ——
   `soulName` / `soulTypeDesc` / `soulModsFor` 三处都有兜底，删掉等于没收玩家已凝的形意。
2. **`artifactLevelMult(-20)` / `(1e9)` 本身不产生 NaN**：旧实现已把数值钳到 0/9，
   真正漏的是对象与非数字字符串（`Math.floor(level || 0)` 对它们得 NaN）。
3. **词条转移 500 组随机输入没有新反例**：词条守恒、封存守恒、价非负、落位清单顺序、
   `expectedRollsToHit` 有限性五组性质全绿；`affixTransfer.spec` / `affixTransferUnique`
   已有的固定样例仍在跑，本组只铺开随机组合。
4. **`expectedRollsToHit` 对不可落词条返回 `Infinity`** 是接口约定（调用方据此禁用），
   不是数值缺陷；判据同时验收「可落时 ≥1 且有限」。

### 故障注入验证（第十七组）

五处都按「临时把对应产品文件 `git checkout` 回 HEAD → 判据红 → 备份 `cp` 回来 →
`cmp` 逐字一致 → 全绿」跑过；注入的是真实旧实现，不是另写假函数。

| 注入 | 命中用例（红） | 红点原文 |
| --- | --- | --- |
| `git checkout -- src/stores/endgame.ts` | `artifactSoulSaveFuzz` 的器魂三条 | `器魂 s1 的品阶仍是 undefined` / `TypeError: Cannot read properties of undefined (reading 'mult')` |
| `git checkout -- src/stores/inventory.ts` | `artifactSoulSaveFuzz` 的法宝两条 | `法宝 af_muyu 的祭炼等级仍是 [object Object]` / `同一件法宝在持有表里出现了两次: expected 2 to be 1` |
| `git checkout -- src/data/artifacts.ts` | `artifactSoulSaveFuzz` 的等级读数 | `artifactLevelLabel([object Object]) = 祭炼 NaN/9 重` |
| `git checkout -- src/core/equipSet.ts` | `equipSetAffixFuzz` 的共鸣三条 | `只戴一件玄铁重剑，铁壁件数应报 1: expected undefined to be 1` |
| `git checkout -- src/core/tribulationDecision.ts` | `tribulationInsightFuzz` 的最小回归与单调性 | `多 2% 护持后反而坠劫（F55）: expected false to be true` |

### 运行结果与范围

```text
bun run test -- src/core/fuzz                    Test Files 48 passed (48)
相关既有 spec（26 个）                            Test Files 26 passed (26)
bun run type-check                               exit=0
bunx vp lint <本批 8 个改动文件>                  0 warning / 0 error
bunx vp fmt --check <本批 8 个改动文件>            All matched files use the correct format
```

相关既有 spec 清单：`storeResilience`、`stores/inventoryArtifacts`、`souls`、`soulForge`、
`soulService`、`soulOverview`、`soulGradeLadder`、`artifactEffects`、`artifactLadder`、
`artifactActiveUnique`、`equipSet`、`engineParity`、`affixTransfer`、`affixTransferUnique`、
`composables/useAffixTransfer`、`ui/resonanceGap`、`ui/affixTransferText`、
`tribulationDecision`、`tribulationSpace`、`tribulationWeatherParity`、
`weatherTribulationUnit`、`boundaryTribulation`、`tribulationKindSpread`、`tribulationDoc`、
`breakthrough`、`fuzz/tribulationWeatherFuzz`。未跑全量 test；未跑真浏览器门
（F54 的证据是 `setCounts` 纯函数 + `EquipmentDetailDialog.vue:537` 的 `?? 0` 读法，
不是截图）。

本批改动以下路径，未提交 git：

```text
 M src/core/equipSet.ts                    ← F54：setCounts 按槽位去重直接数
 M src/core/tribulationDecision.ts         ← F55：濒危减伤跨阈值拆分
 M src/data/artifacts.ts                   ← F53：safeLevel
 M src/stores/endgame.ts                   ← F52：器魂逐元素修形
 M src/stores/inventory.ts                 ← F53：法宝 level 与去重
?? src/core/fuzz/artifactSoulSaveFuzz.spec.ts
?? src/core/fuzz/equipSetAffixFuzz.spec.ts
?? src/core/fuzz/tribulationInsightFuzz.spec.ts
 M docs/verification/property-tests.md     ← 本节 + 前言 / 结论
 M docs/verification/invariants.md         ← §9 第十七组（I17 / F52–F55 / B42–B43）
```

工作区里其余 `M src/core/fuzz/*.spec.ts` 与 `?? src/test/fuzzKit.ts` 是并行任务的改动，
不属于本组交付；本组未动 `package.json` / `vite.config.ts` / `scripts/test-report.mjs`。
新增 3 个 spec 后 `docs-check` 的全局 spec 计数会变，README / `docs/development.md`
按既有约定由 Lead 统一收口。

## 第十三批：反例搜猎缺陷属性化（F17–F21 / F23–F30）

反例搜猎先选输入空间、再对抗搜索；反例固定下来之后，用例本身仍是「一组手写样例」。
本批把其中 13 条已修缺陷改写成**固定种子的属性**：生成器按缺陷所在机制划分输入空间，
`check` 只断言修形后的不变量与消费侧同源，不重复样例本身。失败信息统一由
`src/test/propertyHarness.ts` 给出种子、原始反例、最小反例与复现命令。
这 13 条并入历史 Bug 登记表（#68–#80）：登记总数 67 → 80，属性目录覆盖
54 → 67（其中 63 条旧实现会红 + 4 条守卫），未属性覆盖仍是 13 条。

| # | F | 缺陷 | 属性文件 | 随机输入空间 | 旧实现为什么红 |
| --- | --- | --- | --- | --- | --- |
| 68 | F17 | 转世预告「来世认得 N 味灵材」没读真仙道痕 | `reincarnationPreviewResidual.spec.ts` | `major × 存量宿慧 × 已认灵材表 × 传承子集（含 daoben）` | 旧 `knownMaterials: carryLorePreview(stageAfter)` 只数阶位上限；持 `daoben` 时确认后认得全部灵材，预告仍报阶位上限 |
| 69 | F18 | 转世预告的宿慧 / 下一阶差额 / 阶名漏掉「睁眼补认」 | 同上 | 同上 | 旧 `insightAfter = totalInsight() + review.insightGained`，没加 `carryLoreInsight`；阶名与差额都按这个偏小的数算 |
| 70 | F19 | 坏档 `reincarnation.vow` 未修形，`vowProgress` 抛错 | 同上 | 缺题 id / 缺 base / base 非对象 / 快照非有限 / broken 非布尔 / 整块非对象 | 旧 `sanitize()` 把 `vow` 原样透传；缺 `base` 时 `vowProgress` 读 `undefined` 当对象 |
| 71 | F20 | 共同事件全历尽后 `bondEventGap` 仍在许诺「下一次际遇」 | `bondGapIntentResidual.spec.ts` | 已历事件子集 × 机会点门槛 × 殒落/离开/待决三面旗 | 旧函数只挡 `fallen / departed / pendingEventId`，没有「`BOND_EVENTS` 全部历尽」那一支 |
| 72 | F21 | 殒落或离开之后 `speakIntent` 仍开口并写 `intentPending` | 同上 | 殒落 / 离开 / 同行 × 酝酿度 × 既有 pending | 旧函数只挡 `intentPending`，没有 `fallen / departed` 门；写下的待决状态没有界面能回应 |
| 73 | F23 | 洞府连升预演不递减已模拟花掉的石/铁 | `dongfuBatchResidual.spec.ts` | 建筑 × 当前等级 × 连升步数 × 落在「两级单看都付得起、合计付不起」区间的余额 | 旧预演每级都拿**当前余额**判 `hasStone / hasSmall`，不扣前几级；报 2 级而真按只升 1 级 |
| 74 | F24 | 长生道 + 休门时 `perRounds` 被先合并者整份吞掉 | `qimenRuleMergeResidual.spec.ts` | 规则链长度/顺序 × 每份节奏的 interval/heal/shield/growth；另随机世界 × 契约走真 `expeditionRules` | 旧 `mergeRules` 写 `a.perRounds ?? b.perRounds`，链首长生道赢；休门唯一规则被丢掉 |
| 75 | F25 | 坏档 `worldRun.starFavor` 未修形，结算无条件信任 | `starFavorResidual.spec.ts` | 有限极值 / NaN / ±Infinity / 非数字 × 世界（非 starTied / starTied） | 旧 `endgame.sanitize` 不碰 `starFavor`，旧 `settle` 直接 `run.starFavor ?? 1`：非 starTied 世界也吃乘数，0/负值抹掉底赏 |
| 76 | F26 | 历世归档 `lives` 的元素未修形 | `legacyShapeResidual.spec.ts` | 空表 / 数字 / 字符串 / 数组 / 缺 index / index 0/小数/NaN/∞ / 合法记录混排 | 旧 `lives` 只判 `Array.isArray`，元素原样透传；`null` 让倒序排序与 `lifeEpitaph` 抛错 |
| 77 | F27 | 历世同行 `bonds` 的元素未修形 | 同上 | 同上 + 未知 `stage` / 未知 `ending` / 非字符串 `daoluId` | 旧 `bonds` 原样透传；`stageIndex(r.stage)` 与 BondDialog 的历世同行行读坏值抛错 |
| 78 | F28 | 灵兽道历 `petMoments` 从未修形 | 同上 | null / 数字 / 字符串 / 数组 / 非对象值 / life 0/NaN/字符串 / 未知灵兽 id | 旧 `quests.sanitize()` 不碰它；写成 `null` 后名号页下标与修仙录 `Object.entries` 抛错 |
| 79 | F29 | 坊市 `asPrice` 只修形状不修符号 | `marketPriceResidual.spec.ts` | 负尾数 / 正价 / 零价 / NaN / ∞ / 非数字 / 缺字段 | 旧 `asPrice` 保留 `m < 0`；`buy` 的 `spendStone(负额)` 被引擎当加账，买货反而进账 |
| 80 | F30 | 灵根 `roots[*].element` 不判 `ElementId` | `linggenRootsResidual.spec.ts` | 合法 id / 未登记串 / 非字符串 / 缺 aptitude / 坏 aptitude / roots 非数组 / linggen 非对象 | 旧修形只判 `typeof element === "string"`；`ELEMENTS["bogus"]` 与 `ELEMENT_AFFINITY["bogus"]` 取到 undefined，人物页/渡劫预览抛 TypeError |

### 不变量的写法

- **同源类**（F17/F18/F20/F21/F23/F24/F25）：预告 = 交割、预演 = 逐级真扣、
  门规则 = `expeditionRules`、同屏两处读数说同一句话。期望值从产品数据或同一公开
  口径现算，不在测试里另抄一份算法。
- **坏档类**（F19/F25/F26/F27/F28/F29/F30）：只要求「修形跑得完、留下的值可消费、
  合法值不丢、坏值不补造」，不把某个具体坏值该被改成什么写成契约；期望值按修形函数
  的公开口径从输入现算。
- **随机输入 + 固定种子**：每条属性显式给 `seed`；`shrink` 只做「删元素 / 缩小数字」
  这类确定性的收缩，失败信息里同时有原始与最小反例。
- **反空转**：F17 的 `daoben`、F20 的「全部历尽」、F21 的殒落、F30 的未登记 id
  都要求随机输入真的走到过；否则该分支只是正例复述。

### 运行结果与范围（第十三批）

```text
bun run test -- src/core/property          Test Files  41 passed (41)   （连续两次）
bun run type-check                         exit=0
bunx vp lint src/core/property             0 warning / 0 error
bunx vp fmt --check src/core/property      All matched files use the correct format
```

本批只新增 `src/core/property/` 下 8 个 spec、修改本页；未改产品源码、既有 spec、
`src/test/propertyHarness.ts`、`package.json`。旧实现的红点没有靠临时改产品源码做
故障注入（共享工作区里还有并行任务），而是按对应修复提交的父版本源码逐条核对：
`git show 3ac67d4e^`（F17–F19）、`git show f2f20024^`（F20/F21）、
`git show 08a1021a^`（F23–F25）、`git show bf05e823^`（F26–F29）、
`git show 7e12b8b6^`（F30）。

### 未转换的 4 条

| F | 未转原因 | 现有覆盖 |
| --- | --- | --- |
| F14 | 修复是 `data/quests.ts` 的替代日课内容（`d_soul`）与 `dailyTasksFor` 的选择；随机化计数器只会重复量任务板语义 | `achievementDailyFuzz.spec` 已按真凝魂入口与真日课板验证 |
| F15 | 修复是同日课描述的措辞与计数器同源；文案不是可随机化的函数输入 | 同上 |
| F16 | 修复在 `BreakthroughCard.vue` 的 `waitPayoff` computed（视图取天时）；core 侧 `currentTribulationPlan` 本来就按目标境 | `tribulationWeatherFuzz.spec` 的源码块判据 + 行为对照 |
| F22 | 修复是 `aria-label`、终局印记 hint 与桌面 CSS 分隔线；无接受随机输入的核心函数 | `trialFirstClearFuzz.spec` 已按「门数 × 断点」枚举 |

## 第十八批：反例搜猎缺陷属性化（F31 / F33 / F34 / F37–F41）

反例搜猎第九~十二组已修的 8 条缺陷，在本批改写成固定种子的属性。做法与第十三批同一路线：

- **输入空间按缺陷所在机制划分**：坏档形状（称号拥有表 / 逆旅契 / 道痕回放 / 虚界 /
  设置布尔）、内容数据（全部事件选项 × 随机境界）、掉落表（倍率 × 福缘 × 偏向 × 道途契）、
  服丹路径（契 × 丹 × 存量 × 批量数）。每条属性显式给 `seed`，不用 `Math.random`。
- **shrink 只做确定性收缩**：删道痕 / 缩数字 / 收窄坏形状；失败信息由
  `src/test/propertyHarness.ts` 统一给出种子、原始反例、最小反例与复现命令。
- **不另写一份算法**：F39 的期望从 `dropEntriesFor` 的掉落表现算；F37 的合法 replay
  按 `sanitizeMarkReplay` 的公开口径从输入现算；F38 的合法输入取自真生成器。
- **反空转**：每个属性都要求随机输入真的走到过「旧实现会红」的那一支
  （子串拥有表 / 未知契 id / 有门槛无扣款 / 坏 replay / 坏虚界 / 福缘 > 0 /
  禁丹契 / 非布尔坏值），不是正例复述。

| # | F | 缺陷 | 属性文件 | 随机输入空间 | 旧实现为什么红 |
| --- | --- | --- | --- | --- | --- |
| 81 | F31 | 坏档 `titlesOwned` 不是数组时，称号佩戴检查先于 quests 修形 | `titleOwnershipOrderResidual.spec.ts` | `titlesOwned ∈ {合法数组, 含 titleId 的字符串, 普通字符串, 对象, null, 数字, 布尔, 混合数组} × titleId ∈ {真实 / 未登记 / null}`；按真实顺序先 `player.sanitize()` 再 `quests.sanitize()` | 旧 `player.sanitize` 直接对原值 `.includes(titleId)`：字符串走子串匹配（假凭据），对象 / null 抛错并中断整条修形链 |
| 82 | F33 | 坏档 `reincarnation.trial` 未修形，这一世的道果出口锁死 | `lifeTrialTrialResidual.spec.ts` | `trial ∈ {合法契（含坏 at/paid）, 未知 id, 缺 trialId, 非字符串, 字符串/数字/数组/布尔/null/对象} × daoFruit ∈ [0,160] × 目标契` | 旧 `trial: r?.trial ?? null` 原样透传；认不得的契被 `if (player.reincarnation.trial)` 当成「已签」，`canSignLifeTrial` 全 false 而 `activeLifeTrial` 认不得 |
| 83 | F34 | 造化炉选项声明灵石门槛却无扣款，hint 被整条吞掉 | `eventGateCostResidual.spec.ts` | 全 `EVENTS + FORTUNE_EVENTS` × 全部选项 × `tier ∈ [0,32]` × 随机遍历起点 | 旧数据 `ev_zaohualu_tou` 写 `cond:{type:"stone",tierAmount:200}` 而 effects 无扣款；`choiceHintText` 只印「需备灵石」并吞掉 hint |
| 84 | F37 | 坏档道痕 `marks[*].replay` 未修形，「忆战」抛错 | `markReplayResidual.spec.ts` | 1~5 条道痕混排 × `replay ∈ {合法快照, 缺字段, 坏字段, 非对象, 数组, 字符串, null}` | 旧 `endgame.sanitize` 只筛 `targetId`，`replay:{}` 原样保留；`snapFromReplay` 在 `r.artifacts.map` 处抛 TypeError |
| 85 | F38 | 坏档 `endgame.voidWorld` 只判 object，天界页渲染 / 预估抛错 | `voidWorldShapeResidual.spec.ts` | 128 条预计算种子的真生成世界 × 逐字段破坏（id / name / foes / routes / guardian / rules / 数值 / 非对象）× 有 / 无在途虚界远征 | 旧 `voidWorld.value = asObjectOrNull(...)` 保留半截世界；`voidWorld.foes.map` 与 `expeditionForecastFoes` 取到 undefined |
| 86 | F39 | 装备期望漏「双倍战利」多抽的一次 | `lootExpectationResidual.spec.ts` | `rewardMult ∈ [0,3] × dropRate ∈ [-0.8,4] × doubleDropRate ∈ [0,1] × bias ∈ {无} ∪ BIAS_POOL` | 旧实现只算 `chance`（`EQUIP_DROP_CHANCE × 倍率 × (1+dropRate)`），漏了表里 `scalesWithAttempts` 的 `(1 + clamp(doubleDropRate))` |
| 87 | F40 | 禁丹契下批量服丹报「丹药不足」而单服报禁令 | `pillBanBatchResidual.spec.ts` | `契 ∈ {无, 禁丹断粮契, 禁法宝弃器契, 其余随机契} × 丹 ∈ {随机即时, 随机增益} × 存量 0~6 × 批量数 {0,1,2,3,5,7}` | 旧 `usePillBatch` 不判 `lifeTrialBansItem("pill")`，只看第一枚没服下就报「丹药不足」；单服在扣药前报「本世契下不得服丹」 |
| 88 | F41 | `settings.sanitize()` 漏 5 个布尔字段 | `settingsBoolResidual.spec.ts` | 7 个布尔开关 × `{字符串, 数字, null, undefined, 数组, 对象, NaN, ±Infinity, true, false}` 的随机子集 | 旧实现只把 `installNoticeDismissed` / `dndEvents` 收成 `=== true`，另 5 项原样透传：`soundDesk.active` 变 NaN、`privacyAccepted="no"` 绕过路由守卫 |

### 不变量与当前数据边界

- **同源类**（F34/F39/F40/F41）：展示 / 提示 / 阻断理由必须与结算读同一份数据。
  F34 还要求「有门槛就有扣款，且门槛 ≥ 最高花费」，F39 要求卡上「约 N 场一件」与
  掉落表逐位一致，F40 要求批量与单服的失败理由逐字相同，F41 要求设置页两处读数同源。
- **坏档类**（F31/F33/F37/F38/F41）：只要求「修形跑得完、留下的值可消费、合法值不丢、
  坏值不补造」；期望值按修形函数的公开口径从输入现算，不把某个具体坏值该改成什么
  写成契约。
- **F34 的「需备足」分支当前是条件守卫**：现状 7 条带灵石门槛的选项都真有一条扣款，
  且门槛等于该选项最高花费；`gate > max(costs)` 的输入在当前数据里不存在，属性保留
  该条件检查，但反空转只断言「有门槛且有扣款」与「无门槛无花费」两支。
- **F40 同时按现口径守住 B26 边界**：`count ≤ 1` 会退化为单服一次，属已登记的
  不可达边界（UI 只传 `PILL_BATCH = 5`），本属性按现状核对，不改产品。

### 运行结果与范围（第十八批）

```text
bun run test -- src/core/property          Test Files  49 passed (49)   （连续两次，结果一致）
bun run type-check                         exit=0
bunx vp lint src/core/property             0 warning / 0 error
bunx vp fmt --check src/core/property      All matched files use the correct format
```

本批只新增 `src/core/property/` 下 8 个 spec、修改本页；未改产品源码、既有 spec、
`src/test/propertyHarness.ts`、`package.json`。旧实现的红点按对应修复提交的父版本源码
逐条核对（共享工作区里还有并行任务，未做临时改产品的故障注入）：

```text
git show 4f9ec1f8^:src/stores/player.ts    → F31 的 `titlesOwned.includes(titleId)`
git show fd7fbde4^:src/stores/player.ts    → F33 的 `trial: r?.trial ?? null`
git show 31220cc1^:src/data/events.ts      → F34 的 cond stone:200 + hint、effects 无扣款
git show 31220cc1^:src/stores/endgame.ts   → F37 只筛 targetId；F38 的 `asObjectOrNull`
git show 6695fcf6^:src/core/loot.ts        → F39 的 chance 不含 doubleDropRate
git show 6695fcf6^:src/core/pillService.ts → F40 的 usePillBatch 无禁令分支
git show 6695fcf6^:src/stores/settings.ts  → F41 只归一两项布尔
```

## 第二十五批：反例搜猎缺陷属性化（F50–F55）

第二十三、二十四批在 `src/core/fuzz/` 搜出并修复 F50–F55；那批用例仍以手挑样例为主。
本批把六条转成固定种子的属性，新增 6 个 spec。每条都显式给 `seed` 与 `shrink`；
失败信息由 `src/test/propertyHarness.ts` 统一给出种子、原始反例、最小反例与复现命令。
这 6 条并入历史 Bug 登记表（#89–#94）：登记总数 88 → 94，属性目录覆盖 75 → 81
（其中 77 条旧实现会红 + 4 条守卫），未属性覆盖仍是 13 条。

| # | F | 缺陷 | 属性文件 | 随机输入空间 | 旧实现为什么红 |
| --- | --- | --- | --- | --- | --- |
| 89 | F50 | 离场页把旧默认册回写到目的页 `?tab=` | `routeTabOffscreenResidual.spec.ts` | 初始册（合法 / 非法 / 缺省）× 同页换册 0~2 次 × 1~2 次离场（目的页 ∈ celestial/home，tab ∈ 非来源页分册 / 空 / 坏值） | 旧两处 watch 都不核 `route.name`；离场时旧页把 `tab` 置回 fallback，第二处 watch 对目的页 `replace` |
| 90 | F51 | 输入法组字中按 Esc 会关掉浮层 | `imeEscapeResidual.spec.ts` | 栈深 0~3 × 顶层可关性 × 按键（Esc / 非 Esc）× `isComposing` × `keyCode`（含 229） | 旧 keydown 只判 `e.key === "Escape"`；组字中的 Esc 被当成关窗命令并 `preventDefault` |
| 91 | F52 | 器魂元素只修 `uid`，缺 / 非数 `grade` 让 `soulGradeDef` 取到 undefined | `soulGradeResidual.spec.ts` | 器魂 1~4 枚 × `grade`（合法 / 缺 / 字符串 / NaN / ±Infinity / 负数 / 超大 / 小数）× `fromName` 非字符串 × 未知 `type` × 悬空 `equippedSouls` | 旧 `sanitize` 只筛 `typeof uid === "string"`；`soulName` / `soulMods` / `soulOverview` 读 `undefined.name/.mult` |
| 92 | F53 | 法宝 `level` 不修形、重复 `defId` 白拿两份被动 | `artifactLevelDedupeResidual.spec.ts` | `level`（0..9 / 小数 / 负 / 1e9 / NaN / ±Infinity / 对象 / 数组 / 字符串 / 布尔）× 持有 1~5 件（重复 / 未知 defId）× 随身表重复 / 幽灵 id | 旧 `Math.floor(level || 0)` 对对象与非数字串得 NaN；`sanitize` 不去重 `defId` / `equippedArtifacts` |
| 93 | F54 | 只戴一件共鸣件时详情页把「1/2」读成「0/2」 | `equipSetCountResidual.spec.ts` | 任意 1~7 件模板（含未知 id）× 同槽重复 × 同套混排 × 每套 `required` | 旧 `setCounts` 从引擎 `resolveLoadout().sets` 投影，而库只报已达 required 的套 |
| 94 | F55 | 濒危减伤按波前水位整击触发，加一点护持反而更凶 | `tribulationLowHpResidual.spec.ts` | 5 劫型 × 境界 0..20 × 波次 × 波前水位（阈值附近偏置）× `lowHpReduction` 0..0.6 × 减伤 / 抗性 / 天时 / 三维折算 | 旧 `if (hpLeft < TRIB_LOW_HP_TRIGGER) dmg *= 1 - lowHpRed` 是阶跃；过阈值整击吃满，拆分口径应对阈上与阈下分别计 |

### 不变量的写法

- **交互类（F50 / F51）**：契约用参考模型写，不从产品内部抄期望值。F50 的模型是
  「离场页一律不许写目的页地址；同页内合法册跟随、非法 / 缺省退回默认册」；F51 的模型是
  「组字中的键不关层、不 `preventDefault`；普通 Esc 只关可关的顶层」。F50 用 `vi.mock`
  把 `watch` 垫成同步 flush、`vue-router` 垫成响应式 route + `replace` 记录：依赖仍由
  真 `reactive` 追踪、回调仍是产品源码，只改 flush 时机。同页内「非法查询串退回默认册
  → 第二处 watch 落地址」这一支被单独断言，证明第二处 watch 是活的 —— 否则「离场不写」
  可能只是它没跑。
- **坏档类（F52 / F53）**：只要求「修形跑得完、留下的值可消费、合法值不丢、坏值不补造」；
  期望值按修形函数的公开口径从输入现算，并核幂等。
- **同源类（F53 / F54）**：F53 要求 `equipMods` 等于「去重后的随身表 × `artifactValue`
  被动」经 `mergeMods` 的合计；F54 要求件数表与激活集合指向同一份装配。
- **公式类（F55）**：由拆分公式给出逐值期望，再核三条单调（水位↑伤害不降、
  `lowHpReduction`↑伤害不增、护持后伤害不超过无护持）。
- **shrink 只做确定性收缩**：删栈层 / 删器魂 / 删装配件 / 删离场步 / 收窄数字与组字状态。
- **反空转**：每个属性都要求随机输入真的走到旧实现的红点分支 —— 离场、组字 Esc、
  坏 `grade`、非数字 `level`、未达 required 的套、跨阈值；这些分支用单独的
  `expect(...).toBe(true)` 断言，不让「随机没抽到」变成假绿。

### 旧实现红点（按父版本源码核对）

共享工作区里有并行任务，未临时 checkout 产品源码做故障注入；旧实现按对应修复提交的
父版本逐条核对：

```text
git show bd6d4150^:src/composables/useRouteTab.ts      → 两处 watch 都不核 route.name
git show bd6d4150^:src/components/common/BaseModal.vue → onWindowKey 只判 key === "Escape"
git show 489c1624^:src/stores/endgame.ts               → souls 只筛 uid
git show 489c1624^:src/stores/inventory.ts             → artifacts 只筛 defId、level 原样、equippedArtifacts 不去重
git show 489c1624^:src/data/artifacts.ts               → Math.floor(level || 0)
git show 489c1624^:src/core/equipSet.ts                → setCounts 从 resolveLoadout().sets 投影
git show 489c1624^:src/core/tribulationDecision.ts     → if (hpLeft < TRIB_LOW_HP_TRIGGER) dmg *= 1 - lowHpRed
```

### 运行结果与范围（第二十五批）

```text
bun run test -- src/core/property          Test Files  55 passed (55)   （连续两次，结果一致）
bun run type-check                         0 error
bunx vp lint src/core/property             0 warning / 0 error
bunx vp fmt --check src/core/property      All matched files use the correct format
```

本批只新增 `src/core/property/` 下 6 个 spec、修改本页；未改产品源码、旧 spec、
`src/test/propertyHarness.ts`、`package.json`。未跑全量 test 与真浏览器门：F50/F51 的
行为证据是 mock 下的产品源码（F50 的垫片只改 flush 时机，F51 仍由真 BaseModal 的
模块级监听驱动），不是浏览器巡游。

范围（`git status --short` 与本批相关的行，未提交 git）：

```text
 M docs/verification/property-tests.md
?? src/core/property/artifactLevelDedupeResidual.spec.ts
?? src/core/property/equipSetCountResidual.spec.ts
?? src/core/property/imeEscapeResidual.spec.ts
?? src/core/property/routeTabOffscreenResidual.spec.ts
?? src/core/property/soulGradeResidual.spec.ts
?? src/core/property/tribulationLowHpResidual.spec.ts
```

工作区里其它 `M src/core/loadoutService.ts` / `M src/stores/cultivation.ts`、
`?? src/core/fuzz/*.spec.ts` 与 `M docs/verification/invariants.md` 是并行任务的改动，
不属于本交付；本批未读、未改、未删。

未覆盖项（由既有 fuzz/判据继续守，不在本批冒充属性）：

- F50 的真 `<Transition>` 离场时序与真 router 的微任务 flush 没有在本批重跑
  （`src/core/fuzz/routeTabStateFuzz.spec.ts` 仍守）；本批的同步 flush 垫片只改时机，
  不证明 Vue 调度器的具体时序。
- F51 的真浏览器输入法事件源没有巡游；本批用真 BaseModal 的模块级监听 + 合成事件覆盖
  行为面。
- F52 / F53 直接调 store 的 `sanitize()`，没有重走 `importSaveText → sanitizeOfflineInputs`
  整链（`artifactSoulSaveFuzz.spec.ts` 仍守导入可达性）。
- F55 没有把 `traceTribulation` 的「可渡 → 坠劫」翻转重写成属性，只守 `waveDamage`
  的拆分与单调（`tribulationInsightFuzz.spec.ts` 的 5000 组扫描仍守端到端）。

## 反例搜猎（第十八组：装备方案 / 战斗成长状态 / 法宝方案）

### 为什么补这三块（与前十七组的分工）

前十七组把「读档修形」与「两处读数同源」扫得很密，但留下三类**写入侧 / 输入侧**的状态没被问过：

```text
装备方案     读档修形守「形状可用」，而套用构筑是另一条写入通路 —— 直接赋值 subGongfa /
             artifactIds / equipment；「主辅不交、法宝不重」这条纪律没有跟过来
成长状态     endsAt 一直只当数字比较，没问「它是不是有限数字」；坏档里一个字符串就能
             造出永不结束的增益
法宝方案     计划说「让位谁」、store 真的让掉谁、卷首总账报几件 —— 三处此前只有手写样例
```

### 输入空间

```text
装备方案：合法态（境界 × 洞府辅修席 × 已学功法 × 已穿装备 × 已持法宝）的
          捕获 → 打乱 → 套用；坏构筑（形状合法、内容越界）：
          主修同时在 subGongfa / mainGongfa 为辅修类 / subGongfa 重复 / artifactIds 重复 /
          条目数超过当前席位；读档侧直接写重复的 cultivation.subGongfa
成长状态：{已知, 未知} defId × endsAt ∈ {有限未来/过去, ±Infinity, NaN, null,
          "1e999"/"123" 数字字符串, 0, 负数} × 重复项 × 超上限存量；
          随机施加序列（递增 now）× 可消耗/不可消耗两类；预演 remain ∈
          {0, 单颗, 上限−0.25s, 上限, 超上限}；暂停顺延；清除负面分类边界
法宝方案：去重非空 id 的随身名单（0..5 件）× 席位 0..4 × 候选（已随身/未随身/空串） ×
          含假值的未修形名单；总账事实表（三布尔全组合）× 席位 {-3,0,1,2,2.7,5}
```

### F56 套用构筑绕过席位纪律（坏档可达，真缺陷，已修）

**最小输入**：导入信封（通过导入门槛，只校验 JSON 与 `game`/`player` 是对象）：

```json
{
  "game": "xuanshu", "version": 2, "exportedAt": 0,
  "data": {
    "game": { "started": true },
    "player": { "major": 15 },
    "cultivation": { "learned": { "m_taixuan": 3, "s_tuna": 2 }, "mainGongfa": "m_taixuan" },
    "inventory": { "artifacts": [{ "defId": "af_lihuo", "level": 0 }] },
    "loadouts": { "list": [{
      "id": "bad", "name": "坏", "seal": "道", "mainGongfa": null,
      "subGongfa": ["m_taixuan"], "artifactIds": ["af_lihuo", "af_lihuo"], "equipment": {}
    }]}
  }
}
```

**期望**：套用后 `cultivation.subGongfa` 不含主修、不含 `main` 类功法、内部唯一且不超过
当前辅修席；`inventory.equippedArtifacts` 唯一且不超过当前法宝位；`gongfaMods` /
`equipMods` 与合法状态一致。

**实际（修复前）**：`sanitizeOfflineInputs()` 原样保留这条构筑，`applyLoadout` 后
`subGongfa=["m_taixuan"]`（主辅同席），`gongfaMods.cultivationSpeed` 0.14 → 0.28；
`equippedArtifacts=["af_lihuo","af_lihuo"]`，`equipMods.attackPct` 0.05 → 0.10。
读档侧同样有一份：直接写 `cultivation.subGongfa=["s_tuna","s_tuna"]` 且藏经阁 ≥ 6 级
（3 席）时，`sanitize()` 后仍双计（0.06 → 0.12）。

**可达性**：坏档/手改档 → 导入 → 启动修形 → 在构筑页点「换装」。修形只查外层形状
（`stores/loadouts.spec` 的口径），`applyLoadout` 是第二条写入通路；同一个缺陷也可由
旧版本/被改名后的内容写进存档触发。

**影响**：坏档玩家白拿双份功法词条与法宝被动，直到重载（`inventory.sanitize` 会去重，
但功法席位的双计不会自行消失），属性面板与战斗结算同时虚高。

**修法（最小）**：`core/loadoutService.applyLoadout` 对 `subGongfa`/`artifactIds` 先去重；
辅修表再滤掉「套用后的主修」与 `type==="main"` 的功法；主修席只接受已学的主修类功法
（其余保留当前主修并计入缺失）。`stores/cultivation.sanitize` 的 `subGongfa` 去重。
合法构筑的套用结果逐字段不变 —— 由往返与幂等两条守。

### F57 非有限 endsAt 变成永不结束的状态（坏档可达，真缺陷，已修）

**最小输入**：导入信封 `data.cultivation.buffs=[{"defId":"buff_juling","endsAt":"1e999"}]`。

**期望**：修形只保留可消费的实例；`endsAt` 不是有限数字的整条丢弃（合法档恒为 number）。

**实际（修复前）**：修形的钳制分支对 `!Number.isFinite(endsAt)` 直接原样返回；
`activeBuffsOf` 判为生效、`remainingSec=Infinity`，`buffMods.cultivationSpeed` 永久 +0.5，
状态胶囊倒计时走 `formatCountdown` 的非有限分支显示「—」。这是 `JSON.parse` 里合法的
字符串写法（`1e999` 作为**数字字面量**在持久化写盘时会先变成 `null`，但字符串不会）。

**可达性**：坏档/手改档 → 导入 → 启动修形；`sanitizeOfflineInputs()` 是唯一修形口。

**影响**：坏档下丹药/祝福永久生效、属性虚高；不崩溃，属于 F53 同类的修形漏洞。

**修法（最小）**：`stores/cultivation.sanitize` 的 buff 谓词要求 `endsAt` 是有限 number，
不合则整条丢弃；随后的上限钳制只剩有限数字（旧分支的 `!Number.isFinite` 随之收掉）。

### 边界（只登记，未改产品）

- **B44 换位计划的下标口径**：`planArtifactPlacement` 的 `removedIndex` 是
  `equipped.filter(Boolean)` 的下标，`inventory.toggleArtifact` 用它对**原始数组**
  `slice(1)`。名单含假值（`""`/`null`）时计划说让位 `af_a`、实际留下 `af_a` 且名单超出席位
  （`["","af_a","af_b"], slots=2, 候选 af_c` → 落库 `["af_a","af_b","af_c"]`）。
  `inventory.sanitize` 已把佩戴表过滤 + 去重（F53），正常游玩与坏档启动都拿不到这种名单；
  修点在计划或 store 任一侧都可，但属不可达输入的防御性收口，本批不改。
  另：`slots=NaN` 时总账返回 `NaN`、计划返回 `blocked`（调用方只传有限席位）。
- **B45 `buffStackCount` 的 NaN 传播**：`Math.max/min` 遇 `NaN` 整条变 `NaN`，不是
  1..上限倍数。调用方只传有限剩余（或 `Math.max(0, …)` 后的值），修形丢弃非有限
  `endsAt` 后也不再有 `NaN` 来源；本批只钉住现状。

### 误报排除（本组不重开）

- `applyBuff` 对未登记 `defId` 原样返回同一个数组是既有契约（内容改名后旧档不炸），
  不是「施加成功」；`activeBuffsOf` 跳过未登记 id 是同一口径，不删未知残留。
- 快照里没有的装备槽位不被剥下是 `aad0ce66` 的有意修法（旧快照按 uid 存，转世后整份
  失效），不是「换装不彻底」。
- 零席位时「已随身」仍可收回、未随身件 `blocked` 是计划语义（否则永远摘不下法宝），
  不是容量判据的反例；候选已随身时动作是 `unequipped` 而不是 `replaced`，计划与 store
  在这条上一致。
- 可消耗增益贴着上限连服时实际可延长 ≤0.5 秒（预演按 0.5 秒容差报「白费」）是
  `buffOverflowOf` 明写的容差，不是「预演与结算两套账」。

### 故障注入验证（第十八组）

两处都按「备份修复后文件 → `git show HEAD:<path>` 回旧实现 → 对应判据红 → 备份
`cp` 回来 → `cmp` 逐字一致 → 全绿」跑过；注入的是真实旧实现，不是另写假函数。

| 注入 | 命中判据（红） | 红点原文 |
| --- | --- | --- |
| `git show HEAD:src/core/loadoutService.ts` + `HEAD:src/stores/cultivation.ts` | `loadoutSeatFuzz` 的 F56 六条、`buffLifecycleFuzz` 的 F57 三条 | `主修功法被写进了辅修席 —— 同一门功法两处计词条（幽灵占席）: expected [ 'm_taixuan' ] to not include 'm_taixuan'` / `同一件法宝在佩戴表里出现了两次 —— 白拿两份被动: expected 1 to be 2` / `读档后辅修表仍有重复条目: expected 1 to be 2` / `坏 endsAt 的实例仍留在表里 —— 会永久生效: expected [ Array(5) ] to deeply equal [ 'buff_shihe' ]` |

注入后两个文件均已恢复，`cmp` 与修复后副本逐字一致；产品源码没有留下注入痕迹。

### 运行结果与范围

```text
bun run test -- src/core/fuzz                    Test Files 51 passed (51)
相关既有 spec（25 个）                            Test Files 25 passed (25)
bun run type-check                               exit=0
bunx vp lint / vp fmt --check（本批改动文件）      0 warning / 0 error；格式正确
```

相关既有 spec 清单：`core/loadoutService`、`stores/loadouts`、`stores/cultivation`、
`engineBuffs`、`engineBuffsParity`、`engineBuffAblation`、`consumableBuffCap`、
`buffStackCount`、`buffModCoverage`、`ui/inventoryDesk`、`artifactActiveUnique`、
`stores/inventoryArtifacts`、`storeResilience`、`earlyGameBuffs`、`engineTick`、
`faceWall`、`faceWallReward`、`offlineScope`、`qiRepair`、`reincarnationConfirm`、
`reincarnationLedgerCount`、`reincarnationViewFields`、`stores/player.rebirth`、
`mechanismVisibility`、`importCorruption`。未跑全量 test；本批无 UI 结构改动，
未跑真浏览器门（F56/F57 的证据都是 store 行为 + 导入链，不是截图）。

本批改动以下路径，未提交 git：

```text
 M src/core/loadoutService.ts               ← F56：辅修表去重/滤主修类、法宝件去重
 M src/stores/cultivation.ts                ← F56/F57：subGongfa 去重；buff endsAt 有限数
?? src/core/fuzz/loadoutSeatFuzz.spec.ts
?? src/core/fuzz/buffLifecycleFuzz.spec.ts
?? src/core/fuzz/artifactPlanFuzz.spec.ts
 M docs/verification/property-tests.md      ← 本节 + 前言 / 结论
 M docs/verification/invariants.md          ← §9 第十八组（I18 / F56–F57 / B44–B45）
```

共享工作区里其它 `?? src/core/property/*.spec.ts`、`M src/core/fuzz/*` 与
`docs/verification/property-tests.md` 第二十五批段落是并行任务的改动，不属于本交付；
本批未改、未删。README / `docs/development.md` 的 spec 计数由 Lead 统一收口。

## 反例搜猎（第十九组：主线/成就跨档与发赏差量 / 宗门与道侣 / 战斗状态结算）

### 为什么补这三块（与前十八组的分工）

```text
主线/成就    mainQuestCounterFuzz 已守 32 节可达、发赏差量、坏档 mainIdx、满级换板 B18；
             没把「一次连推多节 × 不同 playerTier」与「真导出→真导入」放在一起问
宗门/道侣    apprenticeCrossSaveFuzz 的 F43 已修、apprenticeRosterFuzz 覆盖编排；
             道侣只守过 pendingEventId（F12）与历尽后的读数（F20/F21），intent 的
             全部字段从未被当成「外部输入」验过
战斗状态     formal/combatStateLaws 扫受控 864 场；combatFuzz 对账战报行与计数器；
             没有问过「一侧被打到 0 血之后，同一次 strike 里的后续段落还执行吗」
```

### 模块与输入空间

```text
A 主线/成就跨档与发赏差量
  (major ∈ 0..20, sub ∈ 0..9) × (mainIdx ∈ 0..31) × (目标节数 ∈ 0..32)
  × (计数器 ∈ {0, 阈值−1, 阈值, 阈值+10}) × (成就表 ∈ {空, 随机子集, 全达成})
  × (日课 ∈ {空, 本期全领}) × 真导出（flush + 读己所写）→ 真导入（清屏 + 逐片写回）
B 宗门/道侣
  道侣：wish/line ∈ {合法串, 缺失, 数字} × sparks ∈ {[], 合法, null, 未知串, 非数组}
       × responses ∈ {[], 合法, null, 数字, 字符串, 对象} × ripeness/raised ∈ {0, 有限, NaN, 串}
       × settled ∈ {true, false, 1, undefined} × daoluId ∈ {合法, 缺失, 空串}
       × 关系 {met, together} × {在世, 殒落, 已离开}
  宗门：弟子 uid 重复 × 任务在途/闲置 × 门派与等级（F43 修复后复查）
C 战斗状态结算
  (对手 ∈ ENEMIES × tier ∈ 1..32 × 危地 0.5..2.5) × (玩家实力 6 档)
  × 双方词条（counterRate / comboRate / lifesteal / stunRate / regenPerRound / shieldOnStart）
  × (0..3 个技能 effect) × (0..2 件真实法宝) × 三种组合技
  × rules（回合上限 / 起始气血 / 护盾上限 / 攻防倍率 / perRounds）
```

### 发现列表

| # | 类型 | 发现 | 落点 | 最小输入 | 旧实现 / 现状 |
| --- | --- | --- | --- | --- | --- |
| F58 | **真缺陷（正常可达，已修）** | 阵亡不是终局：反击打死的一侧仍可追击/连击，吸血/`drain` 能把 0 血救回，甚至反判胜 | `core/combat.ts` 的 `strike` 反击分支与 `act` 技能附加效果 | 玩家 atk50/maxHp100/起始 1%，`mods{comboRate:1,lifesteal:.5}`；敌人 atk1000/maxHp60/counterRate:1；seed 7 | 战报第 3 行 `php=0` → 第 4 行「你祭出追击」`php=0` 仍出手 → 吸血救回 → 第 5 行 `win=true` `php=0.157` |
| F59 | **真缺陷（坏档可达，已修）** | 道侣意图只验 `sparks`/`wish`：`responses:null` 过修形，`willSpeak`/`respondTo` 的 `.filter` 抛 TypeError | `stores/player.ts` 的 bond 修形 | 导入信封 `player.bond.intent={wish:"x",sparks:[],responses:null,ripeness:2,settled:false,…}` | 旧：修形原样保留，`speakIntent()` 抛 `Cannot read properties of null (reading 'filter')`；`maybeEncounter` 每场历练调它一次 |
| F60 | **数据↔结算不一致（只登记，未改）** | 七位 Boss 把 `shieldOnStart` 写进 `phase.modChanges`，而它只在**开战前**读一次；变阵时不补盾 | `data/enemies.ts` × `core/combat.ts` 的 `applyPhaseTransition` | `e_general / e_citylord / e_fuling / e_imm_gate / e_god_border / e_jinyuanzhu / e_pantheonlord` | `applyPhaseTransition` 只 `Object.assign` 进 mods；`shieldOnStart` 唯一读点在开战护盾循环（`combat.ts:267-273`）。同种子下把该字段从 phase 删掉，`JSON.stringify(result)` 逐字节相同 |
| B46 | 边界（不修） | 同一回合两件震慑法宝同时命中：第二次只是重复写 `stunned` 并多打一行 proc，不延长/不叠加（只丢一手） | `core/combat.ts` 的 `tryStun` | 玩家戴 `af_xianqin` + `af_zhenshen`（都每 4 回合震慑）× 回合 8 | proc 4 条、真正跳过 2 手；`stunnedTurns=2`。界面没有「震慑可叠」承诺，语义上「打断下一手」没有可叠的定义 |
| B47 | 边界（坏档显示，不修） | `achievedTiers` 修形只过滤 `t>0`，不夹档位：坏档写 `1e9` 让成就页印 `灵石 2.27e278753602` | `stores/quests.ts` 的 sanitize | 导入 `quests.achievedTiers={a_k1000:1e9,a_q4:1.7,a_r0:-3}` | 负值被丢、`1e9/1.7` 原样留；`rewardTextAtTier(reward,1e9)` 仍返回文案。只影响成就页「实发额」显示，无资源写入口 |
| B48 | 边界（坏档，第三十六批按 B73 收紧） | 门庭两条弟子同 `uid`：旧读数两条都保留、`dispatch(uid)` 只命中第一位、第二位没有可派入口 | `stores/apprentice.ts` 的 sanitize | 导入 `apprentice.apprentices=[{uid:"dup",…},{uid:"dup",…}]` | 现修形后 `uids=["dup"]`，剩下那一人派得动；完整口径与故障注入见「第三十六批」。正常写入口 `nextUid` 用 `Date.now()+模块自增`，不会撞 |

### 最小复现

**F58（正常构筑，非坏档）**

```text
p: atk 50 / def 0 / maxHp 100 / speed 1 / mods { comboRate:1, lifesteal:0.5 }
e: atk 1000 / def 0 / maxHp 60 / speed 0 / mods { counterRate:1 }
rules: { playerStartHpPct: 0.01, maxRounds: 5 }，RandomService(mulberry32(7))

旧实现战报（摘要）：
  1 atk  p php 0.01  ehp 0.2397  你祭出一记攻势,击中【敌】
  2 proc e php 0.23807 …        【敌】顺势反击!
  3 atk  e php 0       ehp 0.23967 【敌】祭出反击,击中你
  4 atk  p php 0       ehp 0     你祭出追击,击中【敌】（0 血仍出手）
  5 win  sys php 0.15689 ehp 0   【敌】轰然倒地…此战,你胜了（吸血复活后判胜）

新实现：第 3 行之后直接 lose；无「追击」行；php 不复升。
```

**F59（可导入的坏档）**

```text
data.player.bond = { daoluId:"dl_qingli", stage:"together", fate:40, trust:25,
  accord:30, shared:1, metAt:1, fallen:false, departed:false, doneEvents:[],
  pendingEventId:null, opportunities:999, nextEventAt:0, lastKind:null,
  intentPending:false,
  intent:{ daoluId:"dl_qingli", wish:"想去看看", line:"她忽然停下。",
           ripeness:2, sparks:[], raised:0, responses:null, settled:false } }

旧：importSaveText 通过 → sanitizeOfflineInputs 原样保留 intent
    → speakIntent() 抛 TypeError: Cannot read properties of null (reading 'filter')
    （maybeEncounter 在每场历练战斗后调用它）
新：intent 整块作废 + intentPending 一并清掉；speakIntent/respondIntent 安全；
    合法 intent（responses 数组、枚举值合法、ripeness/raised 有限）逐字段保留。
```

**F60（只登记，未改产品）**

```text
七处 phase.modChanges 带 shieldOnStart（0.4~0.55），且六位 Boss 的开战 mods
本来就有 0~0.35 的 shieldOnStart。开战护盾循环只读一次；applyPhaseTransition
只把新值写进 mods，不调用 gainShield。
差分：e_citylord、seed 3、maxRounds 8，相位表里只删掉 phase.shieldOnStart，
JSON.stringify(result) 与不删时逐字节相同（rounds/win/stats/战报全同）。
影响：7 位 Boss 的变阵少一层盾（数值强度，非崩溃）；修法二选一，属数据/设计决策。
```

### 修复与回归

两条都按「先按旧实现复现红 → 修根因 → 新实现绿」处理：

```text
F58  core/combat.ts
     strike 反击分支之后补 if (isZero(attacker.hp)) return;（与玄罡反震分支同口径）
     act 里 strike(...) 返回后、技能附加效果之前补 if (isZero(self.hp)) return;
     回归：combatStatusFuzz 的最小复现（不再追击/复活/判胜）、正常连击与吸血守卫、
           300 场复合构筑「0 血之后不再有该侧的行，php/ehp 不复升」。
F59  stores/player.ts
     bond 修形新增 intentShapeOk：wish/line 字符串、daoluId 非空串、ripeness/raised
     有限非负、settled 布尔、sparks/responses 是数组且枚举值取自数据层名字表；
     任一不合 → intent=null，并把 intentPending 一并清掉（否则下一枚合法意图
     一出生就被 pendingIntent 当成「已开口」）。
     回归：bondIntentFuzz 的 14 种坏形状、合法意图保留、120 组随机坏/好混合形状。
```

### 误报排除（本组不重开）

1. **连推多节时早期主线也按当前 `playerTier` 折实**，不是缺陷：`grantReward` 与
   首页/成就页的 `rewardText` 同参（都用 `playerTier()`），一次结算只取一次档位；
   高境玩家补做早期主线拿到与当前档相称的赏，是「奖励随进度折实」的设计口径。
   若改成按每节「原本该在」的低档，界面预览与实发才会分家。
2. **宗门（弟子/门庭）本轮无新数值缺口**：F43 已把 `rewardMajor` 夹回 `[0, MAX_MAJOR]`；
   `apprenticeRosterFuzz` 已覆盖派活/归来/收割幂等/收徒价格与槽位/坏形状；
   复查 `sanitize` 后没有新的可凭空造资源路径。本仓没有独立「宗门」系统 ——
   `rg 宗门 src --glob '!**/*.spec.ts'` 只命中数据层人物文案与一处注释，
   收徒门庭是唯一同族系统，故本组按门庭处理。
3. **震慑重复施加**已按边界（B46）登记，不判缺陷：状态本身没有「叠层/延长」的
   定义，界面也不显示层数；多出来的一行 proc 不会改变战局。
4. **`achievedTiers` 对老档回落 tier 1** 是第 238 轮已裁决的口径（宁可少写、
   不多写），本轮只登记越界坏值的显示边界（B47），不改回落。

### 故障注入验证（第十九组）

两处都按「备份修复后文件 → 删掉修复那两/三行 → 对应判据红 → 备份 `cp` 回来 →
`cmp` 逐字一致 → 全绿」跑过。

| 注入 | 命中判据（红） | 红点原文 |
| --- | --- | --- |
| 删掉 `combat.ts` 的反击后死亡检查与 `act` 的技能效果前检查 | `combatStatusFuzz` 的 F58 最小复现 + 300 场复合构筑 | `玩家被反击打死后仍被判胜 —— 死侧产出了胜局: expected true to be false` / `玩家 0 血之后仍有 N 行己方行动` |
| `stores/player.ts` 的 intent 修形改回旧判据（`sparks` 数组 + `wish` 字符串） | `bondIntentFuzz` 的 F59 三条 | `responses=null 未被作废` / `第 0 种坏形状未被作废` / `respondIntent：界面上点回应: … TypeError: intent.responses.filter is not a function` |

注入后两个文件都已恢复，`cmp` 与修复后副本逐字一致；产品源码没有留下注入痕迹。

### 运行结果与范围

```text
bun run test -- src/core/fuzz                    Test Files 54 passed (54)
相关既有 spec（见下清单）                         全部通过
bun run type-check                               exit=0
bunx vp lint <本批 5 个改动文件>                   0 warning / 0 error
bunx vp fmt --check <本批 5 个改动文件>            All matched files use the correct format
```

相关既有 spec：`core/combat`、`fuzz/combatFuzz`、`formal/combatStateLaws`、
`engineCombatFingerprint`、`engineCombatBounds`、`bossPhaseAudit`、`bondIntent`、
`fuzz/bondSaveFuzz`、`fuzz/bondFollowupFuzz`、`daoluService`、`bondEvents`、
`bondCausality`、`bondTiming`、`bondQuiet`、`bondEventGap`、`bondEventTriggers`、
`fuzz/mainQuestCounterFuzz`、`fuzz/achievementDailyFuzz`、`achievementStartupSelfHeal`、
`questProgress`、`engineChainParity`、`dailySettleOrder`、`engineDailyParity`、
`achievementProgress`、`achievementHint`、`stores/quests`、`offlineScope`。
未跑全量 test；本批无 UI 结构改动，未跑真浏览器门（F58/F59 的证据都是纯函数 /
store 行为 + 导入链，不是截图）。

本批改动以下路径，未提交 git：

```text
 M src/core/combat.ts                  ← F58：反击后 / 技能附加效果前的阵亡检查
 M src/stores/player.ts                ← F59：bond.intent 全形状修形 + intentPending 同清
?? src/core/fuzz/combatStatusFuzz.spec.ts
?? src/core/fuzz/mainAchievementCrossFuzz.spec.ts
?? src/core/fuzz/bondIntentFuzz.spec.ts
 M docs/verification/property-tests.md ← 本节 + 前言 / 结论
 M docs/verification/invariants.md     ← §9 第十九组（I19 / F58–F60 / B46–B48）
```

共享工作区里其它 `M src/core/fuzz/*`、`M docs/verification/invariants.md`
（并行任务 task-43）与本组无关；本组未碰 `package.json` / `vite.config.ts` /
`scripts/test-report.mjs`。新增 3 个 spec 后 `docs-check` 的全局 spec 计数会变，
README / `docs/development.md` 按既有约定由 Lead 统一收口。

## 反例搜猎（第二十组：功法修习与席位 / 建筑升级与离线产出 / 法宝祭炼与共鸣）

前十九组多数是从「一个看起来显然的缺口」出发；本组换回档案里更有效的那条：
**找两处对同一件事的说法不一致**。这一批比的三对是：

```text
   席位规则   写入口（toggleSub / applyLoadout）        vs  读档修形（cultivation.sanitize）
   祭炼开销   economySim 的「一件练满」模型              vs  真实品质表与 artifactUpCost
   产出算法   离线的一次 accrue                          vs  在线逐拍 accrue
```

### 输入空间

```text
功法    GONGFA 全 92 部 × 层数（含 0 / 满级 / 越界层）× 悟道点/残页 ∈ 升满总价 × {0.4~2.6 三档}
        × 悟道脉折扣（insight 点数 0..25）
席位    mainGongfa ∈ {null, 主修类, 辅修/秘术类, 未习得} × subGongfa ⊆ {已学主修类,
        已学辅修/秘术类, 未学, 主修同 id, 重复} × 藏经阁 0..12 级
分支    全 92 部 × 每条分支 × {未满级, 满级未装配, 满级主修席, 满级辅修席, 卸下}
建筑    BUILDINGS 全 7 座 × 0..cap 级 × 余额 = 下一级成本 × {0, 0.5, 1, 1.5, 3}
        × 连升 1..8 步（跨洞府辖限与自身上限）
离线    洞府 0..4 级 × 灵田/藏经阁等级 × 离线 1/8/10/30/60 小时（跨 8/12/24/48/72h 五档封顶）
祭炼    ARTIFACTS 全 49 件 × level 0..9 × 余额 = cost × {0.5, 1, 1.5}
审计    major 0..20，每档用全部真实法宝实算「练满一件」的悟道点全价
共鸣    随机 0..4 件不撞槽装配 × 逐件卸下
```

### 不变量（I20）

- **I20-1 功法「修到顶」的计划 = 真扣**。任意「功法 × 当前层 × 悟道点 × 残页 ×
  悟道脉折扣」下，`planGongfaUpgradeAll` 的级数 / 悟道点 / 残页 / 停因必须与
  `upgradeGongfaAll` 实修、实扣逐值相同；报「料尽」时下一层真的付不起，报「圆满」
  时真的到 `maxLevel`；单层进修与修到顶的首层同价。
- **I20-2 悟道分支只在「满级 ∧ 已装配 ∧ 分支属于该功法」时生效**。全 92 部功法逐分支：
  未满级不可选 / 满级才可选 / 选后不可改；未装配时分支差量为 0，装配后恰为分支表那一份
  （递减词条按 `mergeMods` 打折，故只钉「有且不超过原值」），卸下后回到 0。
- **I20-3 席位规则在三条写入通路是同一句话**。`mainGongfa` 只收「真实存在、已学、
  `type==="main"`」；`subGongfa` 只收已学、非 main 类、唯一、不含主修。
- **I20-4 建筑升级的代价 / 门槛 / 预览同一笔**。卡面 `stone/ore` = 数据复算 = 真扣；
  不可升时一格不动且 `blockedBy` 按档归（realm / top / mansion / resources，不按文案认）；
  `buildingUpgradePreview.rows` 严格等于 `effectText(level)` 与 `effectText(nextLevel)` 的
  逐行差；越过往 `cap` 时不摆「将」行；连升预演 = 逐级真扣（F23 的全建筑随机重钉）。
- **I20-5 离线建筑产出的口径 = 封顶小时 × 0.9 折上的那一次 `produce`**。卷轴的
  herb/ore/wudao 增量、store 前后增量、`cappedSeconds / capped` 与「超出未计入」说明
  必须同源；不足 1 秒不结算；封顶小时取自 `OFFLINE_CAP_HOURS` 同一张表。
- **I20-6 祭炼价目与事务**。`artifactUpCost` = 数据常数独立复算（等级指数 1.6 × 品质
  rank × 0.3；灵石 `stoneByTier(fromTier, 40×(1+level))`）；付得起 → 级 +1 且两笔扣足；
  付不起 / 到顶 → 一格不动且到顶返回 null；卷首总账的 ready/short/maxed 是同一批
  `artifactUpCost` 事实的归并。
- **I20-7 审计模型的祭炼开销必须在品质表值域内**。economySim 的「一件法宝练满」全价
  必须等于某个真实品质的全价 × 当期件数：m3..m8 恰为 rank=major 的全价（1292 / 1495 /
  1698 / 1900 / 2104 / 2307），m9..m20 按神品（rank 8 = 2307）封顶，不得越过。
- **I20-8 共鸣激活 = 件数达标；hook = 激活套的并集**。随机不撞槽装配下
  `activeSets` 恰为 `setCounts ≥ required` 的套；`setHookMods` 恰为激活套常数逐键之和
  （不能多出未激活套的键）；卸一件后该套按剩余件数重新判定。

### 反例与最小复现

**F61 · 读档修形的辅修席不查类型（坏档可达，真缺陷，已修）**

```text
输入    导入信封（通过导入门槛）：
        data.cultivation = { learned:{ m_qingmu:9, s_tuna:1 },
                             mainGongfa:"m_taixuan", subGongfa:["m_qingmu","s_tuna"] }
期望    辅修席只收非 main 类：subGongfa=["s_tuna"]、mainGongfa=null；
        cultivationSpeed 恰为 s_tuna 的一档（0.06）
实际    subGongfa=["m_qingmu","s_tuna"]、mainGongfa=null；
        gongfaMods.cultivationSpeed=0.34（主修类 m_qingmu 的 0.28 经辅修席混入）
反向    mainGongfa:"s_tuna"（辅修类）过修形原样保留 —— 主修席被辅修类占住，
        界面盖「主修」印，而 toggleSub 又因 id===mainGongfa 拒绝把它挪回辅修席
根因    stores/cultivation.ts 的 sanitize 只做「已学 / 去重 / 主辅同 id 去交集」，
        不查 type；toggleSub（第 187 行）与 loadoutService.applyLoadout（第 94-97 行）
        都查。F56 只把读档侧补了「去重」；B47 只登记了「超席位不截断」。
可达性  坏档 / 手改档导入 → sanitizeOfflineInputs()（与 F30/F31/F44/F53/F56 同一条路）；
        正常游玩不可达（写入口都拦）。
影响    坏档玩家白拿一份（乃至 34 份 main 类功法）辅修席词条，满级分支也一并生效；
        属性面板与战斗结算同时虚高。
修法    cultivate.sanitize：mainGongfa 只收存在且 type==="main"；subGongfa 过滤掉
        type==="main"（保留现有去重 / 已学 / 主辅交集过滤）。席位上限 B47 仍只登记。
回归    gongfaSeatMasteryFuzz.spec.ts 的两条最小复现 + 合法态逐字段守卫。
```

**F62 · 审计模型把境界序号当品质序（真缺陷，非玩家面，已修）**

```text
输入    src/core/economySim.ts:311
        artifactWudaoSinkEra = artifactUpsThisEra * artifactUpgradeWudaoToMax(major)
期望    第二参数是品质序（0..8，凡品..神品）；m3..m8 恰为 rank=major 的全价，
        m9 起按神品封顶（2307/件）
实际    m9..m20 按 rank 9..20 计价：m9 2509、m19 4542、m20 4745 悟道点/件
        —— 比真实可达的神品全价 2307 高 8.8%..105.8%（m20 为 2.06×）
旁证    源码注释与 artifactWudaoSink.spec 文件头写「凡品≈160 / 天品≈398」，
        而 artifactUpCost 的全 49 件实算为 681 / 1698（提交信息里的 681 才是对的）
影响    只影响 economySim 审计：m19/m20 的 wudao ratio 由 0.568/0.535 被压到
        0.555/0.526（判词仍是「瓶颈」）；这是平衡判断的输入，不是玩家结算。
修法    品质序按境界号推出后钳到品质表最高档（ARTIFACT_MAX_QUALITY_RANK）；
        订正两处 160/398 注释（economySim 与 artifactWudaoSink.spec 文件头）。
回归    artifactForgeResonanceFuzz.spec.ts 的「m3..m20 全价落在品质表值域内」，
        期望值从真实法宝的 artifactUpCost 现算，m3..m8 逐档等式、m9+ 上界。
```

**B50 · 离线一次 accrue 与在线逐拍 accrue 可差 1 件（边界，不修）**

```text
输入    藏经阁 1 级（4 悟道点/小时），同一段 3600 秒
实际    离线一次 produce(3600) → 发 4 点、零头 0；
        在线 3600 拍 produce(1) → 发 3 点、零头 0.99999999999992；
        第 3601 拍补发 1 点，总量追平；24 小时口径：离线 96、在线 95。
解释    accrue 的整数入账是 floor(Σ)，一次性与逐拍累加的浮点路径不同；
        单次边界差 ≤1 件，且下一拍补回，长期总量不漂。属浮点口径边界，不改产品。
```

### 线索查空（本组无新反例的面）

- **建筑单级升级 / 预览 / 连升 / 门槛档位**：全 7 座 × 合法等级 × 余额档无新反例；
  预览的 809 格（含 0 级首建与到顶）逐行与 `effectText` 对齐。F23 的修复在换成
  全建筑随机格后仍然成立（预演 = 真扣、`track` 逐级记数）。
- **离线封顶与 0.9 折**：洞府 0..4 × 1/8/10/30/60 小时共 25 格，卷轴材料增量 =
  `produce(封顶秒数 × 0.9)`，超限时「洞府上限」说明与 `cappedSeconds` 同源。
- **祭炼价目 / 事务**：49 件 × 9 重全部与数据常数复算逐字段相等；`升级` 的三种余额档
  没有「扣多了 / 扣少了 / 到顶还能炼」。
- **共鸣**：80 组随机装配下激活集合与件数一致，hook mods 恰为并集；卸一件后按剩余
  件数重判（三件套卸一件仍激活是正确语义，不是漏）。
- **`mainGongfa` 未学** 已经在旧 sanitize 里置 null（旧行为），本组没有重复登记。

### 故障注入验证（第二十组）

三处都按「备份修复后文件 → 改回旧实现 / 删掉修复行 → 对应判据红 → 备份 `cp` 回来 →
`cmp` 逐字一致 → 全绿」跑过；注入的是真实旧行为，不是另写假函数。

| 注入 | 命中判据（红） | 红点原文 |
| --- | --- | --- |
| `stores/cultivation.ts` 的 sanitize 改回旧口径（不查 type） | `gongfaSeatMasteryFuzz` 的 F61 两条 | `坏档把主修类功法写进了辅修席: expected [ 's_tuna', 'm_qingmu' ] to not include 'm_qingmu'` / `辅修类功法占住了主修席: expected 's_tuna' to be null` |
| `core/economySim.ts` 的调用处改回 `artifactUpgradeWudaoToMax(major)` | `artifactForgeResonanceFuzz` 的 F62 | `m20: 每件 4745 悟道点 > 神品全价 2307（品质表只到 rank 8）` |
| `core/offline.ts` 的 `produce(effSec)` 改回 `produce(dtSec)`（丢掉封顶与 0.9 折） | `buildingOfflineFuzz` 的 I20-5 | `灵草增量: expected 12 to be 10` |

三处恢复后 `cmp` 与修复后副本逐字一致；产品源码没有留下注入痕迹。

### 运行结果与范围

```text
bun run test -- src/core/fuzz                    Test Files 57 passed (57)
相关既有 spec（29 个，见下清单）                   全部通过
bun run type-check                               exit=0
bunx vp lint <本批 6 个改动文件>                   0 warning / 0 error
bunx vp fmt --check <本批 6 个改动文件>            All matched files use the correct format
```

相关既有 spec：`gongfaService`、`gongfaBranch`、`gongfaBranchUnique`、
`gongfaStartupSelfHeal`、`fuzz/loadoutSeatFuzz`、`buildingService`、
`fuzz/dongfuBuildFuzz`、`fuzz/dongfuVeinOfflineFuzz`、`economySim`、`artifactWudaoSink`、
`artifactEffects`、`fuzz/artifactPlanFuzz`、`fuzz/artifactSoulSaveFuzz`、`equipSet`、
`equipSetReachability`、`fuzz/equipSetAffixFuzz`、`formal/loadoutSeatLaws`、
`formal/equipResonanceLaws`、`formal/economyLaws`、`offlineCap`、
`fuzz/offlineDeepFuzz`、`offlineScope`、`offlineFuzz`、`offlineParity`、`offlineLedger`、
`offlineModeReward`、`offlineWinnableLoot`、`offlineClockSkew`、`engineFacilitiesParity`。
未跑全量 test；本批无 UI 结构改动，未跑真浏览器门（F61 的证据是导入链 + store 行为，
F62 是纯计算审计，B50 是纯函数产线，都不是截图）。

本批改动以下路径，未提交 git：

```text
 M src/stores/cultivation.ts            ← F61：主修只认 main 类；辅修滤掉 main 类
 M src/core/economySim.ts               ← F62：品质序钳到品质表上限；订正注释数字
 M src/core/artifactWudaoSink.spec.ts   ← F62：订正文件头的 160/398
?? src/core/fuzz/gongfaSeatMasteryFuzz.spec.ts
?? src/core/fuzz/buildingOfflineFuzz.spec.ts
?? src/core/fuzz/artifactForgeResonanceFuzz.spec.ts
 M docs/verification/property-tests.md ← 本节 + 前言 / 结论
 M docs/verification/invariants.md     ← §9 第二十组（I20 / F61–F62 / B50）
```

共享工作区里其它 `M src/core/buildSim.ts`、`M src/core/buildSearch.spec.ts`
（Lead 的平衡改动）与本组无关，本组未碰。新增 3 个 spec 后 `docs-check` 的全局
spec 计数会变，README / `docs/development.md` 按既有约定由 Lead 统一收口。

## 第二十九批：反例搜猎缺陷属性化（F56–F62）

第二十六至二十八批在 `src/core/fuzz/` 搜出并修复 F56–F62；那批用例仍以手挑样例与
固定种子循环为主。本批把其中六条转成固定种子的属性（F60 是死字段，见「未覆盖项」），
新增 6 个 spec，并入历史 Bug 登记表 #95–#100：登记总数 94 → 100，属性目录覆盖
81 → 87（83 条旧实现会红 + 4 条守卫），未属性覆盖仍是 13 条。每条都显式给 `seed`
与 `shrink`；失败信息由 `src/test/propertyHarness.ts` 统一给出种子、原始反例、
最小反例与复现命令；最外层只写 `expect(() => assertProperty(...)).not.toThrow()`。

| # | F | 缺陷 | 属性文件 | 随机输入空间 | 旧实现为什么红 |
| --- | --- | --- | --- | --- | --- |
| 95 | F56 | 套用构筑把越界内容写进席位：重复辅修 / main 类占辅修 / 同一法宝重复佩戴；读档侧辅修也不去重 | `loadoutSeatDedupeResidual.spec.ts` | 境界 {3,9,15,20} × 藏经阁 {3,6,9} × 已学 2 门 main + 2~4 门辅修（1~5 层）× 现状主修/辅修 × 已持法宝 2 件 × 坏快照：主修 ∈ {null, 已学 main, 已学辅修, 未学 main}、辅修 1~6 条（必含重复与 main 类）、法宝 4 条（首位重复）；另一条属性直接写重复辅修走读档 | 旧 `applyLoadout` 直接赋值后 `slice`：重复条目留下、main 类坐进辅修席、同一件法宝在佩戴表重复；旧 `sanitize` 的 `subGongfa` 只过滤不去重 |
| 96 | F57 | buff 的 `endsAt` 非有限值时过修形，变成永不结束的增益 | `buffFiniteEndsAtResidual.spec.ts` | 1~7 条 buff × defId（已知 / 未登记）× endsAt（有限过去 / 未来、超出单次上限、±Infinity、NaN、`"1e999"`、`"12345"`、null、undefined、对象）× 重复 defId | 旧修形谓词只要求 defId 是字符串；钳制分支对 `!Number.isFinite(b.endsAt)` **原样返回** —— `"1e999"` / Infinity 的实例永远不到期 |
| 97 | F58 | 阵亡不是终局：0 血一侧仍能追击/连击，吸血或 `drain` 把它救回，甚至判胜 | `combatDeathTerminalResidual.spec.ts` | 80 场：玩家起始气血 1%~20% × 攻 10~60 / 血 60~200 / 速度 0~3 × 连击 0 或 0.4~1 × 吸血 0.2~0.8 × 技能必带 drain（rate 1）+ 0~1 个随机 effect；敌人攻 400~2500 / 血 200~2000 / counterRate 0.6~1；回合 1~6 × healMult × 护盾上限 | 旧 `strike` 反击分支后没有死亡检查：0 血的出手方继续追击/连击，`act` 的 drain 治疗又把它救回 —— 战报 php 0 之后仍有己方行且回升 |
| 98 | F59 | 道侣意图只验 `sparks`/`wish`：`responses:null` 等坏形状过修形，消费侧 `.filter` 抛 TypeError | `bondIntentShapeResidual.spec.ts` | 60 组，三种意图：45% 合法；剩余里 60% 是「旧实现会留下」的坏形状（sparks 仍数组、wish 仍字符串，responses / ripeness / line / settled / daoluId 坏一项），其余为逐字段随机的任意坏形状；× `intentPending` 两态 | 旧 bond 修形只验 `Array.isArray(sparks)` + `wish` 是字符串；`responses:null` 原样保留，`speakIntent`/`respondIntent` 的 `.filter` 抛错；意图作废时 `intentPending` 也没一起清 |
| 99 | F61 | 读档修形不查功法门类：main 类占辅修席、辅修类占主修席都能过 | `gongfaSeatCategoryResidual.spec.ts` | 48 组：已学 2 门 main + 1~3 门辅修（含 0 层 / 越界层 / 未登记 id）× 主修 ∈ {null, 已学 main, 已学辅修, 未学, 未登记, 42} × 辅修 0~6 条（必含 main 类、重复、未学条目、非字符串） | 旧读档修形只查「已学 / 去重 / 主辅同 id」，不查门类：main 类占辅修席照留、辅修类占主修席照留 |
| 100 | F62 | 审计模型把境界序号当品质序传给法宝祭炼价目，m9 起越过品质表 | `artifactAuditQualityRankResidual.spec.ts` | 40 个境界：{0,1,2,3,8,9,20} 边界 + 0..20 随机；每件的全价用真实法宝跑 `artifactUpCost` 在 0..9 重上实算（不抄公式），审计的功法进修笔数与固定尾项由 m0/m1 反解 | 旧 `artifactUpgradeWudaoToMax(major)` 把境界号当品质序：m9 起越过品质表 rank 0..8，m20 报 4745 悟道点/件，而真实可达的神品全价只有 2307（高估 2.06×） |

### 不变量的写法

- **坏档类（F56 / F57 / F59 / F61）**：每条随机输入都重建 Pinia 与 store（shrink 候选
  只改纯数据字段后重跑），只要求「修形 / 套用跑得完、留下的值可消费、合法值不丢、
  坏值不补造」，期望值从公开口径现算：
  - F56 用参考模型写「套用后的主修 / 辅修 / 法宝三张表」，并要求 `gongfaMods` 恰好等于
    「主修 + 去重辅修」的 `gongfaModsAt` 合并；读档侧核同一笔账。
  - F57 核「有限 endsAt 的最大值 + 单次服用上限钳制 + 幂等 + `remainingSec` 有限」。
  - F59 核「intent 为空或逐字段合法、intentPending 同步清、合法意图不被误杀、
    speakIntent / respondIntent / pendingIntent / brewingIntent / sparkIntent 全不抛」。
  - F61 核「已学表 / 主修席 / 辅修席的门类」，并回查写入口 `toggleSub` 对同一门
    main 类功法说同一句话。
- **战斗类（F58）**：只看对外战报 `CombatLogEntry[]` 与 `CombatResult`，不读内部
  Fighter：0 血之后不再出现该侧行动行、php / ehp 不回升、死侧不判胜。
- **公式类（F62）**：不抄审计内部常数 —— 用 m0/m1（法宝未解锁、`eraHours` 都短于
  摊销下限）反解功法进修笔数与固定尾项，先断言反解值仍是 6 / 8，再与真实品质表全价
  对账；品质表新增档位或摊销口径变化时，前提断言会先红。
- **shrink 只做确定性收缩**：删坏条目 / 删意图字段 / 删辅修席条目 / 收窄数字；F62 先把
  域外候选判为通过（否则缩小到负境界会让 `auditEra` 的引擎境界表越界，掩盖真正的反例）。
- **反空转**：每条属性都断言随机输入真的走到原始反例分支（重复 / main 类占辅修 /
  非有限 endsAt / 被反击击杀 / 旧实现会放行的坏意图 / 品质表顶以上），单项计数不足即红。

### 旧实现红点（父版本工作树逐条跑红）

共享工作区有并行任务，故没有在主工作区 checkout 旧源码；改为在 `/tmp` 用
`git worktree add --detach <修复提交>^` 起父版本工作树（`node_modules` 只做软链），
把本批 spec 粘过去跑红，再 `git worktree remove --force`。本批对产品路径没有任何
写入；收尾时 `git status` 里若出现 `M src/stores/*.ts` 等路径，是并行任务产生的，
不属于本批。三组父版本分别是 `67d020df^`（F56/F57）、`c5084cec^`（F58/F59）、
`306c6af0^`（F61/F62）。

```text
F56  父版本 aed2f082
     apply  主修类功法「m_houtu」坐进了辅修席 —— 多出一条本不该有的功法来源
     读档   读档修形后辅修席仍有重复 [x_lingzhao,x_lingzhao,x_lingzhao] —— 词条双计
F57  父版本 aed2f082
     第 0 条「buff_ghost_endsat」的 endsAt 修形后仍是 -Infinity（number）—— 这条状态永不结束
     最小反例形如 {buffs:[{defId:"buff_not_defined",endsAt:undefined}]}（装置把 undefined 显示为 «undefined»）
F58  父版本 67d020df
     玩家在第 3 行气血归零后仍有 1 行己方行动：「你的【回元式】反哺自身,伤势稍愈。」
F59  父版本 67d020df
     意图已作废，intentPending 仍为 true —— 下一枚合法意图一出生就会被当成「已开口」
     最小反例 {intentPending:true,intent:{}}
F61  父版本 c5084cec
     main 类功法「坤黄厚土诀」坐在辅修席 —— 白拿一份本不该有的功法来源
     最小反例 {learned:{m_kunhuang:1},main:null,subs:[m_kunhuang]}
F62  父版本 c5084cec
     m9 已越过品质表最高序 rank 8，模型每件 2509 而神品全价只有 2307（高估 1.09×）
     最小反例 {major:9}
```

### 运行结果与范围（第二十九批）

```text
bun run test -- src/core/property          Test Files  61 passed (61)   （连续两次，结果一致）
bun run type-check                         0 error
bunx vp lint src/core/property             0 warning / 0 error
bunx vp fmt --check src/core/property      All matched files use the correct format
```

本批只新增 `src/core/property/` 下 6 个 spec、修改本页；未改产品源码、旧 spec、
`src/test/propertyHarness.ts`、`package.json`，未提交 git。范围（`git status --short`
与本批相关的行）。工作区里其它 `M` / `??` 路径（含 `src/stores/*.ts` 与
`src/core/fuzz/` 下的临时 spec）是并行任务的，不属于本交付；本批未读、未改、未删。

```text
 M docs/verification/property-tests.md
?? src/core/property/artifactAuditQualityRankResidual.spec.ts
?? src/core/property/bondIntentShapeResidual.spec.ts
?? src/core/property/buffFiniteEndsAtResidual.spec.ts
?? src/core/property/combatDeathTerminalResidual.spec.ts
?? src/core/property/gongfaSeatCategoryResidual.spec.ts
?? src/core/property/loadoutSeatDedupeResidual.spec.ts
```

### 未覆盖项

- **F60（Boss 变阵的 `shieldOnStart`）不转属性**：它是数据里写了、结算从不读的死字段，
  没有外部可观察行为；构造假数据只能测「我以为的公式」，按本页既有约定（#62/#63 一类）
  不收。F60 仍登记在「反例搜猎（第十九组）」，由 `bossPhaseAudit` 一类判据与后续产品
  决定处理。
- F56 只核座位与词条账，不核 `missing` / `overCap` 的通知文案与装备槽位恢复（文案属界面
  口径，装备往返由 `loadoutService.spec` 与 `fuzz/loadoutSeatFuzz` 守）。
- F57 直接调 store 的 `sanitize()`，没有重走 `importSaveText → sanitizeOfflineInputs`
  整链（`fuzz/buffLifecycleFuzz` 仍守导入可达性）。
- F58 没有覆盖组合技「玄罡反震」的死亡门与 `ironwallBrace` 一次性保命（前者已有
  `fuzz/combatStatusFuzz` 同口径守卫；后者会保留 1 点气血、战报不出现 0 行，不属本属性
  的不变量），也不核战斗遥测与 Boss 阶段。
- F59 直接写 `player.bond` 后调 `sanitize()`，没有重走导入链路（`fuzz/bondIntentFuzz`
  仍守）；`respondTo` 的关系值变化不在本属性。
- F61 不覆盖悟道分支与主修技能（`fuzz/gongfaSeatMasteryFuzz` 守），辅修席容量上限也不由
  `sanitize` 负责（`applyLoadout` 与 fuzz 守）。
- F62 不核收入侧与 verdict / ratio 的口径（`economySim.spec` 与 `economyResidual.spec`
  守），只核法宝祭炼那一项；真实品质表新增档位时 `byRank` 会先抛出夹具失效，提醒重核。

## 反例搜猎（第二十一组：整档信封坏形状）

前二十组各守一个分片、一个字段族或一对判据；这一组换的是**被比的对象**：
不是「这一片被写坏会不会炸」，而是「17 片一起被写坏、修形链仍按站顺序跑」。
导入门槛只要求 `game` 是对象、`player` 是对象或 null，其余分片可以是任意 JSON；
而修形链里 `resources` 排在 `dongfu` / `cultivation` 之前，前一站可能读到后一站
尚未修形的值。这类跨站、跨片的残余修形正是单分片 spec 看不见的。

### 输入空间

```text
17 个持久化分片 × 随机形状:
  null / true / false / 0 / ±1 / 0.5 / ±1e308 / 1e15 / 9007199254740992 /
  "" / "x" / "null" / "3" / "NaN" / "qingyun" / [] / [null] / ["x"] /
  [1,"x",null] / [{}] / {} / 半成品 GNum {m,e} / 嵌套坏对象
路径:
  顶层字段 + 富状态基档里真实存在的嵌套路径（player.reincarnation / bond /
  linggen.roots[0] / adventure.session / endgame.marks[0] / worldRun /
  market.stock[0] / bounty.orders[0] / apprentice.task / loadouts.list[0] / …）
规模:
  固定种子 20251214;每轮 1~4 处;前 17 轮按分片轮转保证 17 片各至少一次;
  其余 4,983 组随机组合 → 共 5,000 组
```

### 搜出并修复的缺陷（全部先红后绿）

- **F63（坏档可达，真缺陷，已修）**：`stores/endgame.ts` 的 marks 修形只筛
  `targetId`，其余字段原样透传。可导入坏档把 `buildName` 写成对象：
  `cultivatorProfile`（`core/identity.ts:131`，CelestialView / LegacyView 的
  computed，`PROFILE_MIN_MARKS=5`）在 `m.buildName.includes("·")` 抛
  `TypeError: m.buildName.includes is not a function`；把 `context.mutatorIds`
  写成对象：忆战/重写的 `markRules` 在 `for…of` 抛
  `TypeError: object is not iterable`。修：逐元素修 `life/rounds/at` 为非负整数、
  `targetName/buildName/powerText` 为字符串、`cleared === true`、
  `context.mutatorIds` 为字符串数组、`daoPathId` 只留认得的道途；targetId 口径不变。
- **F64（坏档可达，真缺陷，已修）**：`stores/resources.ts` 只做 `gn()` 归一，
  而 `gn()` 不保证非负 —— `spiritStone:{m:-100,e:0}` 与 `qi:-50` 过修形后原样保留；
  `qi` 也没有上界。修：负/非有限灵石归零；负/非有限灵气归零并夹到
  `qiCap × QI_BANK_MULT`。上界取 player 的现成 computed；若 `resources` 修形时
  上游洞府/功法还没修（按站顺序确实可能），退回同一份标称容量公式，绝不让修形站抛错。
- **F65（坏档可达，真缺陷，已修）**：`lore.studyFrac` 只挡非有限值。
  负值让藏经阁永远攒不到 0.001、整门钻研停摆（实测 1h 后仍 -999999999.75）；
  1e9 让下一拍直接把一张 0.5 掌握的丹方喂满。修：与洞府 `frac` 同口径夹 `[0,1)`：
  非有限或负值 → 0，≥1 只留小数部分。
- **F66（坏档可达，真缺陷，已修）**：`reincarnation.count = 1e308` 过修形后原样保留，
  `insightOnLoad` 按 `count × 14` 折出 `Infinity`，宿慧阶段与资质地板读数失真。
  修：count 修成有限非负整数并夹到 `MAX_REINCARNATION_COUNT = 1000`
  （顶阶「百世老修」79 世即到，1000 世约 12.7 倍；保证 `count × 14` 不溢出）。
- **F67（坏档可达，真缺陷，已修）**：`endgame.trialRecords` 只校验 `clears` 有限。
  `bestRounds` 写成对象后，下一次通关的 `Math.min(prev.bestRounds, rounds)` 把 NaN
  写进存档；`clears` 为负又让首通赏永远发不出来。修：只留 `clears` 读得出的记录，
  两个数各自夹成有限非负整数；坏 `bestRounds` 落 0 作「无可用最好成绩」哨兵，
  `recordTrial` 遇到 0 用本次回合数覆盖，不再把纪录钉死在 0。
- **F68（坏档可达，真缺陷，已修）**：`player.sanitize` 对 major/sub 只判有限与下界，
  没取整。`major:0.5` 过修形后 `realmDef(0.5)` 取到 undefined，`realm` / `realmName` /
  `subName` / `expReq` / `finalStats` / `celestialStats` 在渲染期整片抛 TypeError。
  修：先 `Math.floor` 再夹 `[0, MAX_MAJOR]` / `[0, SUB_LEVELS-1]`，与 count 同口径。

### 最小复现

```text
信封 {game:"xuanshu", version:2, exportedAt:now, data:{game:{started:true}, player:{major:0.5}}}
  → importSaveText 返回 null（player 仍是对象）
  → bootStores → sanitizeOfflineInputs
  → 旧实现: player.major 仍是 0.5;player.realmName 抛
    "Cannot read properties of undefined (reading 'name')";finalStats 抛
    "Cannot read properties of undefined (reading 'layers')"（F68）

信封 data:{game:{started:true}, player:{major:7},
  endgame:{marks:[×5], 第一枚 {…, buildName:{}, context:{mutatorIds:{}}}}}
  → 修形后 marks[0].buildName 仍是 object、mutatorIds 仍是 object
  → cultivatorProfile(marks) 抛 "m.buildName.includes is not a function";
    markRules(marks[0]) 抛 "object is not iterable"（F63）
```

### 故障注入与最小化

- 新 spec 把 `endgame.sanitize` 换回**只筛 targetId 的旧修形**，跑同一条链，
  断言 `cultivatorProfile` 与 `markRules` 仍会抛 —— 证明回归用例在旧实现上会红。
- 同一套 `minimize()` 从三处改坏（`marks[0].buildName`、`marks[0].rounds`、
  `player.major`）缩到 `endgame.marks.0.buildName` 一处；缩到 0 处则失败消失。
- 旧实现下另实测到的红读数：`studyFrac` 负值 1h 后仍 -999999999.75、1e9 时
  mastery 0.5→1；`count=1e308` 时 insight Infinity；`bestRounds:{}` 经一次通关
  后成 NaN；负灵石/负灵气原样保留。修后上述读数分别为 0 / 正常 0.75 /
  1000&14000 / 8 / 0&0。

### 运行与范围

```text
bun run test -- src/core/fuzz/saveEnvelopeFuzz.spec.ts   9 passed（含 5,000 组整档 fuzz，约 103s）
bun run test -- src/core/fuzz                            Test Files 58 passed / Tests 488 passed
bun run test -- src/stores src/core/importCorruption.spec.ts
  src/core/storeResilience.spec.ts src/core/saveRoundTrip.spec.ts
  src/core/offlineCap.spec.ts                            Test Files 24 passed / Tests 455 passed
bun run type-check                                       exit=0
vp lint / vp fmt --check（本批 4 个源码 + 1 个 spec）     0 warning / 0 error；格式正确
rumdl check（两份登记）                                   0 issue
```

修复涉及 `src/stores/endgame.ts`（F63/F67）、`src/stores/resources.ts`（F64）、
`src/stores/lore.ts`（F65）、`src/stores/player.ts`（F66/F68）；新增
`src/core/fuzz/saveEnvelopeFuzz.spec.ts`；本页与 `docs/verification/invariants.md`
同步。F63–F68 之外仍只登记、不修：布尔开关坏形（`lore.seeded` / `inventory.seenSeeded` /
`endgame.*TutorialSeen` / `game.started` / `game.saveVersion`）、`player.bond=0/false`
（falsy，消费方都有 `if (bond)` 守卫，未发现崩溃）、`worldClears.clears` 负计数与
`player.exp/age` 负值（无资源套利或崩溃路径）。这些边界在第三十四批收尾，见
「第三十四批：坏档边界 B51–B59 收尾」。未提交 git。

## 反例搜猎（第二十五组：灵兽性格与天赋 / 宗门弟子跨档 / 悬赏贡器）

> 计划树里本组标为「第二十一组（fuzz24）」；本页按既有组号顺延为第二十五组
> （第二十二至二十四组记在 `docs/verification/invariants.md` §9），避免一个编号
> 指两件事。

### 为什么是这三块（与既有 61 份 fuzz 的分工）

三个候选模块各已有一到数份判据，但它们都只钉一个点；本组补的是**输入空间**
与**两处之间的同一句话**：

```text
灵兽/性格/天赋
  已有  petPersonality.spec（三只灵兽的性格差）、petTraitBreadth.spec（六条/名字/
        两两不同/每种有人用）、petQuality.spec（44 只的预算与同键跨阶）、
        petFateOrder.spec（灵兽谱手写五行）、itemText.spec（三只性子文案）、
        talentLadder.spec（四等的三条承诺）
  缺口  任意伙伴 × 四个出行档的**时长/场次/敌势**；任意 44 行的**谱序**；
        任意已拥有子集下的**转世抽牌**（含满池）；界面性子行与结算系数的逐项全等

宗门/弟子跨档
  已有  apprenticeService.spec、stores/apprentice.spec、apprenticeRosterFuzz（派活
        编排/归来账/收徒价格/坏档值域，以 starter 为主）、apprenticeCrossSave（只守
        rewardMajor 的数值域）
  缺口  12 原型 × 5 门类 × 等级 × (出发档, 归来档) 的**跨档矩阵**；任意羁绊向量的
        **转世凝缘**；任意在途/闲置组合的**卷首 × 值日簿**同源；坏了形状的队列边界

悬赏/贡器
  已有  bountyEconomics.spec（7 个境界 × 9 品质的价格带）、bountyFuzz（板生成/
        原子性/四路账目/B16/B17/只读）、equipSetAffixFuzz（共鸣与词条转移）
  缺口  交一柄**引擎生成的真实实例**（任意模板/品质/阶/词条/封存）的账；全部
        31 阶 × 9 品质的价带；**面板 ready ⇒ 一定交得掉**；坏档贡器单的数量位
```

### 输入空间

```text
A  灵兽性格    {44 只 ∪ null ∪ 未知/尾空格 id} × 四个出行档 × 随机地界/事件系数
   灵兽谱      固定种子 6 组 × 44 行 × 四档同行史 × 已知/未知/缺省命途
   转世天赋    已拥有 {0,5,20,30,31,33,34} 项 × major {0,4,9,20} × 传承 {无, 通感}
               + 24 组固定种子近满子集
B  跨档矩阵    12 原型 × 5 门类 × 等级 {1,7,19,20} × (出发,归来) {(0,9),(9,0),
               (2,14),(14,2),(20,1)} = 1,200 趟
   转世凝缘    40 组随机羁绊向量（含 1e9）× 坏 karma（含 NaN/负/越界）
   门庭队列    60 组随机在途/闲置组合，归期量化到少数几档以制造打平
C  贡器账      60 组引擎真实实例（31 个阶、9 个品质、词条、封存）
   价带        全部 31 阶 × 9 品质
   面板×成交   60 组随机库存 × 随机板，逐单按 bountyStatus 的 ready 分流断言
   坏档 target equip 单 target {2,999,NaN} + 对照材料单 target=5
```

### 搜出并修复的缺陷（先红后绿）

#### F75 未拥有的灵兽 id 仍在槽里：凭空拿词条与性格，界面还自认「相伴」

```text
位置    src/stores/player.ts:1248（本轮修）
最小输入  导入档 data.player.petId = "pet_jinwu"，data.quests.collections.pet = []
期望    petId 清成 null：无伙伴 = 中性
实际    petId 保留；finalStats.attackPct = 0.25（金乌鸟）、personalityEffects 返回
        rapid（历练时长 0.88 / 敌势 1.08）；名号页顶部「相伴」卡显示金乌鸟，
        同一只的谱行按 collections 写「??? 尚未结缘」
根因    幽灵 id 只查 petDef(id) 是否存在，没查是否已拥有；相邻的 titleId 早已按
        titlesOwned 做拥有性检查（同文件「佩戴未拥有的称号」那一段——同一纪律）
可达性  导入闸只要求 player/game 是对象（F63–F74 同一条路径），手改/旧客户端档可
        带进来；正常写入只有 eventEngine「先 collect 再 setPet」与名号页 owned 行的
        换伴按钮，正常玩法不产生
影响    坏档凭空拿灵兽词条（金乌鸟 25% 攻击）+ 性格四项系数；名册与相伴卡互相
        矛盾。不崩、不直接产资源
修法    存在性 + 拥有性两段：collections 整栏存在时读 pet；非数组按未拥有清空；
        pet 栏**缺省（undefined）**按极老档保留（不替玩家丢伙伴）。用 asStringArray
        归一，不在坏值上直接调方法；顺序约束与称号那条相同（先 player、后 quests）
回归    src/core/fuzz/petTalentFuzz.spec.ts「D1 回归」六条：未拥有清空 / 已拥有保留 /
        缺栏保留 / 坏形状清空且不抛（4 条直改 store）+ 真导入链两条（未拥有清空且
        与无伙伴基线逐位相同 / 已拥有保留）
残留风险  持久化插件会把「整片 quests 缺失」水合成默认 `collections`（含 `pet: []`），
        故真正的「无收录表老档」在当前水合下会落进「未拥有」而被清空 —— 代码里的
        `undefined` 保留分支只覆盖「collections 在、pet 键缺」。要彻底兼容需要一个
        一次性迁移标记（与 B55 的 `insightSettled` 同类）；本轮按 Lead 的口径只做
        防御分支，不新增持久化字段
```

#### F76 坏档贡器单的数量位不是 1：面板要两件、点下去只扣一件

```text
位置    src/stores/bounty.ts:70（本轮修）
最小输入  导入档 bounty.orders 里一张 kind:"equip"、target:2 的贡器单
期望    equip 单数量位恒为 1（deliverEquip 只交一柄，claimEquip 收完即盖已交）
实际    target 保留 2：面板要「两件够格兵刃」才亮可交，玩家点选一件后
        claimEquip 只扣一件就盖已交，账与货对不上
可达性  导入（sanitize 原先只把 target 夹到 ≥1）；正常 generateBounty 恒为 1
影响    坏档单的供求描述不自洽；玩家没多拿也没多扣，无资源套利
修法    sanitize 里 equip 单 target 归一为 1，材料/丹药单保留各自定义域
回归    src/core/fuzz/bountyEquipFuzz.spec.ts「B-C 回归」：2/999/NaN 都修成 1，
        对照材料单 target=5 不动，一件够格件即可成交
```

### 边界（B73–B75，第三十六批已修）

这三条的旧行为、修形口径、回归与故障注入见「第三十六批：坏档边界 B73–B75 收尾」。
这里只留索引，避免同一件事维护两份正文：

- **B73 弟子队列 duplicate uid**（已修）：同 uid 只留首条；同 archId 不同 uid 保留。
- **B74 任务 `finishAt ≤ startAt`**（已修）：非正时长按本门标准时长重排，超长归期夹到
  `startAt + MAX_TASK_MS`；不再读档即完工、也不再锁数十年。
- **B75 `claim()` 的贡器分支**（已修）：自动轨返回 `needsPick` / `nobag`，绝不替玩家
  交件；成交唯一入口是 `claimEquip(idx, uid)`。

这三条的形状已转成种子化属性，见「第三十八批：F77–F79 / B73–B75 属性化」。

另记一处**注释与实现的口径出入**（不编号）：`core/marketOverview.ts` 的
「贡器按行囊里最高阶的够格件算」——实现只数「够格件数」，从不读最高阶；
target 归一为 1 之后两者的结果等价（有至少一件即 ready），故只登记文字出入。

### 误报与排除

- **贡器赏按「实交之阶」现算，可高于订单境界**：不是套利。赏格只随阶与品质 rank
  单调，而同阶同品质的坊市购入价更高——31 阶 × 9 品质的价带全绿；交更高阶的件
  意味着放弃更贵的那件。
- **「同一种命途必须挨着」在相伴置顶时被打破**：是文档四根排序键的第一根
  （相伴中置顶）优先，不是排序缺陷。属性用例把相伴行摘掉后再核连续性；第一版
  用例没摘，红了一次，属**判据写窄**而非产品问题。
- **`PET_TRAITS[].name` 与 `PERSONALITY_NAMES` 两处各写一份名字**：引擎的
  `TraitDef.name` 在本作没有消费者，界面只读 `PERSONALITY_NAMES`。本组加了一条
  相等判据钉住两处（漂了会红）；要不要单源化是后续重构，不算缺陷。
- **未拥有伙伴修复会误伤「极老档」**：修形只在 `collections` 整栏存在时判拥有；
  `pet` 栏缺省（undefined）保留。持久化插件会把「整片 quests 缺失」补成默认
  `pet: []`，故这条分支在当前水合下仅在「collections 对象在、pet 键被删」时可达；
  保留它是给更老的水合方式留余量，第四条回归按这个语义写。
- **`equipBountyReward` 在 1e-12 相对量级与「实交之阶」有舍入差**：大数库
  `add`/`toNum` 的往返，不是定价错误；回归按相对误差比较，不按绝对小数位。

### 故障注入验证（第二十五组）

三处都先把产品源码**临时改回旧行为**，跑本组 spec 确认会红，再逐字恢复：

```text
F75  player.ts 拥有性检查退回「只判存在」        → petTalentFuzz「D1 回归」2 条红
     未拥有/坏形状两条：expected null, received "pet_huoque"
F76  bounty.ts 退回 equip target 不归一            → bountyEquipFuzz「B-C 回归」红
     expected [1,1,1], received [2,999,1]
跨档 apprentice.ts 收割改回 `const rewardMajor = major` → apprenticeRealmFuzz
     「每一趟的到账 = …」红（19ms 内报第一处账目不等）
```

恢复后 `git diff` 只剩本批的修复与新增 spec；三次注入都没有改动用例本身。

### 运行与范围

```text
bun run test -- src/core/fuzz                            Test Files 64 passed / Tests 554 passed（约 102s）
bun run test -- src/stores/player.spec.ts src/stores/apprentice.spec.ts
  src/stores/bounty.spec.ts src/core/petPersonality.spec.ts src/core/petTraitBreadth.spec.ts
  src/core/petQuality.spec.ts src/core/petFateOrder.spec.ts src/core/talentLadder.spec.ts
  src/core/property/petLadderBalance.spec.ts src/core/apprenticeService.spec.ts
  src/core/apprenticeDispatch.spec.ts src/core/apprenticeSeekPill.spec.ts
  src/core/bountyEconomics.spec.ts src/core/marketOverview.spec.ts
  src/core/equipSet.spec.ts src/core/equipSetReachability.spec.ts src/ui/itemText.spec.ts
  src/ui/petFateMark.spec.ts src/core/storeResilience.spec.ts
  src/core/importCorruption.spec.ts src/core/saveRoundTrip.spec.ts
                                                        Test Files 20 passed / Tests 400 passed
bun run type-check                                       exit=0
vp lint（本批 3 个 spec + 2 个源码）                      0 warning / 0 error
vp fmt --check（同上）                                    格式正确
rumdl check（本页与 invariants.md）                        0 issue
```

`bun scripts/docs-check.mjs` 另报 README 与 `docs/development.md` 的 spec 计数漂移
（全量 1091 → 1094、本作 1011 → 1014，即本批三个新 spec）；那两个文件不在本任务
范围，按本页既有约定由 Lead 在收口时统一更新。

新增 `src/core/fuzz/{petTalentFuzz,apprenticeRealmFuzz,bountyEquipFuzz}.spec.ts`；
产品改动只有 F75（`src/stores/player.ts`）与 F76（`src/stores/bounty.ts`）两处，
其余是登记与判据。未改 `package.json` / `vite.config.ts`；未提交 git。

## 第三十一批：整档坏数字形状（F69/F70）

第二十一组把一个坏值当成「数」或「字符串」；这一批把同一张 17 片信封的坏形状
换成**数字类坏形**：对象（`{"toString":null}`、`{"toString":{},"valueOf":{}}`、
own `__proto__`、`constructor.prototype`）、字符串数字（`"1e999"`、`"Infinity"`、
`"0x10"`、`" 42 "`）、日期串、深嵌套、超长串、`2^53±1`、`±1e308`、`-0`。
入口与第二十一组完全相同：富状态基档 → 固定种子改坏 → 真导入 → 17 站修形 →
全部 store computed + views 使用的 core 纯函数。

### 输入空间与规模

```text
分片        17 个持久化分片，轮转保证 17/17 覆盖
路径        从富状态基档枚举：player 123 / resources 38 / lore 48 / dongfu 50 /
            cultivation 38 / inventory 45 / quests 60 / adventure 78 / endgame 127 /
            loadouts 37 / settings 51 / game 32 / diag 29 / pacing 31 / market 56 /
            bounty 61 / apprentice 36
每例        1~6 处改坏；整片替换只取能过导入门槛的形状（game 必须是对象）
第一波      种子 20251215/16/17/18 × 5,000 = 20,000 组（搜猎）
第二波      种子 20251219/20/21/22 × 5,000 = 20,000 组（修复前复验，补出 B57/B58）
第二波复跑  种子 20251219/20/21/22 × 5,000 = 20,000 组（修复后全绿）
探针        每次读全部 17 个 store 的 259 个 computed 取值；每例同一 pinia 连修两次
            比 $state；每 20 组把修形后的 17 片重新导入再修一次比 $state
根因确认    8 个种子；修复前 40,000 次、修复后 20,000 次（临时 probe，交付前删除）
```

第一波搜出 F69/F70 与 B54–B56；修复后第二波先复验、补出 B57/B58 并登记，
再以同一批种子重跑 20,000 组：全部无失败，只剩已登记边界（B51–B58）被命中。
8 个种子合计 60,000 次执行，17 片在每一波都全轮转。

### F69：坊市修形用裸 `Number(...)`（真缺陷，已修）

`stores/market.ts` 的 stock / consign 修形用
`Math.max(1, Math.floor(Number("count" in raw ? raw.count : 1) || 1))` 这类写法
转存档字段，同文件已有 `asNonNegInt` / `asPrice` 却绕开了它们。两处后果：

- **对象形态抛错**。最小输入：
  `data={game:{started:true}, player:{major:3}, resources:{spiritStone:{m:1000,e:0}},
  market:{stockedAt:now, stock:[{kind:"pill", idx:0, pillId:"p_huichun",
  count:{"toString":null}, price:{m:1,e:0}}]}}`。
  旧实现 `Number(count)` 抛 `TypeError: Cannot convert object to primitive value`，
  `sanitizeOfflineInputs` 记「1 个分片修形失败」，market 整片未修形；随后点买这一格，
  `core/progress.ts` 的 `Math.floor(count)` 再抛一次，而 `spendStone` 已在前
  —— **灵石扣了、货没给**（实测 1000 → 999）。
- **字符串数字变 Infinity**。最小输入：同一格 `count:"1e999"`（或 `"Infinity"`、
  `tier:"1e999"`、`minQualityRank:"1e999"`、consign 的 `slot/tier/qualityRank`）。
  旧实现 `Math.max(1, Math.floor(Number(...)))` 不挡 Infinity：货架 count/tier 修成
  `Infinity`；买丹药时 `acquirePill` 拒收非有限件数、格子照常置 sold（扣钱无货）；
  买材料则 `addSmall("herb", Infinity)`，`resources.herbs[1]` 变成 Infinity。
  再导入时 JSON 把 Infinity 变 null，又回落到 1/0 —— 同一份档跨读档漂移。

**修法**（`src/stores/market.ts:40-62` 的 `stockCount/boundedRank/finitePrice`）：
件数改 `asNonNegInt` 并夹到本店一摞（`MARKET_MAT_COUNT=12`）；阶位夹到
`EQUIPMENT_TEMPLATES` 最大 tier，品相档夹到 `QUALITIES.length-1`；价格先 `asPrice`
再要求 `toNum` 有限（否则归零）；consign 的 slot 同样改 `asNonNegInt`。
修形不再抛错，所有数值字段都落回数据表内的有限整数。

### F70：灵脉点数不重建已知键白名单（真缺陷，已修）

最小输入：`data={game:{started:true}, player:{major:3},
dongfu:{veinPoints:{m:1e308,e:1e308}}}`。

旧 `stores/dongfu.ts` 只遍历 `veinPoints` 现有键做「有限非负」检查，未知键 `m/e`
被留下、已知 VeinId 缺失；引擎 `totalOf` 把所有键求和 → `veinTotal=Infinity`，
`investInfo` 判「灵脉容量已尽」，灵脉投点从此永久不可用（界面同时显示 ∞）。

**修法**（`src/stores/dongfu.ts:30,167-172`）：按 `VEINS` 白名单重建
`Record<VeinId, number>`，缺失键补 0、未知键丢弃、值取 `asNonNegInt` 并夹到
`MAX_SAFE_INTEGER / 脉数` 的防溢上界。正常存档只含已知键且总和 ≤100，原样保留；
「修形不按游容量 100 封顶」是既有 B13 边界，本批不动（`dongfuBuildFuzz` 的
`veinPoints.gather=1e6` 红线仍绿）。

### 故障注入（确认判别力）

```text
旧 market.sanitize（裸 Number）→ 同一最小输入
  station failed: market: TypeError: Cannot convert object to primitive value
旧 market.sanitize（"1e999"）  → market.stock[0].count === Infinity
旧 dongfu.sanitize（只夹现有键）→ veinPoints 仍含 m/e，veinTotal === Infinity
```

新 spec 的 `F69 故障注入` / `F70 故障注入` 把两段旧实现原样装回 store，
同一份输入重跑，断言旧实现仍会红、现实现修回；这是回归用例的判别力证明，
不是口头承诺。

### 边界（本批登记；B55–B58 已在第三十四批收紧）

- **B54 `quests.collectedAt` 微小正数**（仍登记）：`collectedAt[key]=0.5` 首修
  `ts > 0` 通过、`Math.floor(ts)` 得 0 并留键；二次修 `ts > 0` 不成立才删。
  消费方 `collectedAtOf` 把 0 当未收录，玩家可见影响低，第三十四批未动。
- **B55 `reincarnation.insight=-1`**（已修）：把「0 与旧档缺栏不可区分」落成一个
  持久化迁移标记 `reincarnation.insightSettled`。旧口径首修 `Math.max(0,-1)=0`，
  二次修/下次读档被 `insightOnLoad(0, count)` 补成 `count × 14`（count=3 得 42）；
  现口径只有**未决**档的 0 / 缺栏补一次，坏值首修 0 后标记落定，二次修仍是 0。
  见「第三十四批：坏档边界 B51–B59 收尾」。
- **B56 `dongfu.frac` 整片写成数字**（已修）：旧实现 `{...1e308}` 得 `{}`，
  herb/ore/wudao 键一起丢；现按三键白名单重建，整片坏形 → `{herb:0,ore:0,wudao:0}`，
  部分缺键补 0。
- **B57 floor-to-zero 的零值键**（已修）：`if (n > 0) map[id] = Math.floor(n)` 的
  首修留 0 键、二次修才删（与 B54 同形）。现改为**先 floor 再判 >0**：
  `cultivation.learned.m_taixuan=0.5` 与 `inventory.pills.p_huichun=5e-324`
  首修即丢键。
- **B58 `linggen.growthMult=1e308`**（已修）：F30 的「合法灵根 no-op」契约仍守
  （2.14 等正常值原样），只把坏档域夹回 `[0.5,4.5]`（`rollLinggen` 的真实产出域
  `[0.6,4.0]` 之外留出旧版余量）。修形后 `cultPerSec` 有限，面板与结算不再各说一套。

### 运行与范围

```text
bun run test -- src/core/fuzz/saveEnvelopeNumericFuzz.spec.ts   7 passed（含 1,200 组属性，约 9s）
bun run test -- src/core/fuzz/saveEnvelopeFuzz.spec.ts          9 passed（含既有 5,000 组，约 100s）
bun run test -- src/core/fuzz/market* dongfu* marketStock veinService veinVisibility …
  src/core/formal/sanitizeTotalLaws.spec.ts                     18 files / 423 tests passed
```

修复落在 `src/stores/market.ts`（F69）、`src/stores/dongfu.ts`（F70）；新增
`src/core/fuzz/saveEnvelopeNumericFuzz.spec.ts`（含故障注入与 1,200 组属性循环，
正式套件 ≤5,000 组）；本页与 `docs/verification/invariants.md` 同步。
临时 probe 与最小复现文件只用于搜猎，交付前删除（不在商品目录留下路径）；
`/tmp` 下的种子摘要不入库。未提交 git。

## 第三十二批：整档新形状族（F71–F74）

前两组都只改**一个字段的值**（数 / 字符串 / 简单对象 / 数字类坏形）。这一批把同一张
17 片信封的输入空间换成**成体系的形状族**，并专门造「跨分片交叉坏值」——两处共读
同一个事实（称号、灵兽、构筑、器魂、虚界远征、收录表…），一处坏一处好。

### 输入空间与规模

```text
分片      17 个持久化分片；前 17 轮按分片轮转，保证每片至少被改坏一次
形状族    嵌套数组（[[{}]] / [null, [], {}] / 数组套对象）
          own __proto__ / constructor.prototype（JSON.parse 才造得出的 own 属性）
          超长字符串 4k~64k（含 NUL / 换行）
          日期串与伪时间戳（ISO / 0000-00-00 / 9999-…）
          半成品 GNum（{m:1} / {m:1,e:"2"} / {m:null,e:null} / 非归一 {m:1e308,e:1e308}）
          强制转原始值对象（{"toString":null} / {"toString":{},"valueOf":{}}）
          同键重复实体（同 uid / defId / idx / targetId 的数组元素各带不同坏值）
          跨分片交叉坏值（18 组共读事实：player↔quests、loadouts↔inventory/cultivation、
            endgame.souls↔equippedSouls、voidWorld↔worldRun、cleared↔revived↔suppressed…）
          重复 JSON 键（同一分片/同一字段在信封原文出现两次，解析器取末次）
          整片替换（null / 对象 / 数组；game 仍保持对象以过导入门槛）
路径      17 片共 300+ 条：player 76 / endgame 60 / adventure 33 / quests 22 /
          inventory 18 / lore 17 / settings 16 / market 15 / apprentice 12 /
          cultivation 11 / dongfu 11 / loadouts 11 / bounty 10 / resources 9 /
          game 7 / diag 6 / pacing 5
每例      1~6 处；20% 跨分片交叉、16% 同键重复、16% 整片替换、其余路径随机组合
搜猎      种子 20261201 × 2,000 组复现 F71（26 次站失败）；F72–F74 由定向用例复现
复跑      修复后 8 种子（20261201–20261208）× 10,000 = 80,000 组，failures=0
正式回归  4 种子 × 500 = 2,000 组（+ 11 条定向用例，正式套件 ≤5,000 组）
探针      每例扫 17 片 $state 的全部非有限值，加资源非负 / qi≤bank / major·sub 整数 /
          坊市与灵脉设计域 / 器魂与构筑引用等不变量；再读全部 store 的 computed 与
          views 使用的 core 纯函数（含 `applyLoadout`、`worldFoeSnap`、忆战）；
          每 10 组做一次「修形两次 → 三次」的 $state 收敛比对
```

### F71：修形链第一站的裸 `Number()`（真缺陷，已修）

最小输入：

```text
data={game:{started:true}, player:{major:3,
  reincarnation:{count:3, heritageUses:{danxin:{"toString":null}}}, nemeses:"x"}}
```

`src/stores/player.ts` 的 `sanitizeHeritageUses` 用裸 `Number(n)` 转传承用量：
`Number({"toString":null})` 抛 `TypeError: Cannot convert object to primitive value`。
player 是 `sanitizeOfflineInputs()` 的**第一站**，逐站隔离把这个异常接住后，player
整站不再修形 —— 实测同一份档里 `nemeses:"x"` 原样留到消费侧（`linggen` / `regionStats`
同理）。这不是「一个字段没修」，是「第一站之后的全部 player 字段没修」。

**修法**：与非数字同口径 —— `Math.floor(asFiniteNumber(n, 0, 0))`，非有限/非数字
视为未使用并丢键，正整数按各传承上限（丹心 3 炉、其余每世一次）钳。单键坏值不再
能让整站抛错。

### F72：构筑快照只查外层（真缺陷，已修）

最小输入：`loadouts.list=[{id:"l1", name:12345, seal:{}, mainGongfa:{},
subGongfa:[{"toString":null},"m_taixuan"], artifactIds:[{"toString":null}],
equipment:{weapon:{"toString":null}, bogusSlot:"x"}}]`。

旧 `stores/loadouts.ts` 只滤「id 是字符串、equipment 是对象、两个数组栏是数组」，
元素与槽值原样保留。点「切换构筑」时 `applyLoadout` 走到
`cultivation.learned[g]`，对象当属性键 → `Cannot convert object to primitive value`；
`name` 写进模板串也会抛同一错误。

**修法**：`sanitize` 逐项收形 —— `subGongfa`/`artifactIds` 只留非空字符串并去重，
`equipment` 槽位必须是真实 `EquipSlot` 且值是非空字符串，`name`/`seal`/`mainGongfa`
只收字符串（name 按写入口同一上限裁）；外层坏形状仍整条丢。`applyLoadout` 内再挡一次
非字符串 uid / 非字符串 subGongfa / artifactIds，防内存里被别的路径写坏。

### F73：虚界只验敌名（真缺陷，已修）

最小输入：`endgame.voidWorld={id:"void",name:"虚界",seal:"虚",desc:"虚界",
anchorTier:1,entryCost:10,rewardDaoSource:2,fights:3,healBetweenPct:0.1,
ruleText:["规则"],rules:{},foes:[{name:"虚影"}],
guardian:{name:"守界者",skills:[]},routes:[[{foe:{name:"虚影"}},…],…×3]}`。

旧 `sanitizeVoidWorld` 通过；随后 `worldFoeSnap` / `previewFight` 读
`shape.skills.map` → `Cannot read properties of undefined (reading 'map')`
（实测 `expeditionForecastFoes(world)[0]` 只有 `{name}`）。天界页远征预估与
进层/挑战界主都走这条消费链，属坏档可达的渲染/操作崩溃。

**修法**：按消费侧真正读到的 `WorldFoeShape` 全形验证（name/icon/
atkR/defR/hpR/speed/skills[*]/mods），guardian 与 routes 每个节点同理；
`rules` 里会被 `mergeRules` 做乘法的字段也逐项收成有限数字。
一只敌读不出来就把**整块世界作废**（`voidWorld=null`，界面回到「虚门待窥」，
在途虚界远征随世界一并作废），不补造半截世界。回归同时钉住建制侧兼容：把真实
`CELESTIAL_WORLDS[0]` 换上 `id:"void"` 的完整世界必须原样留下、预估消费不抛。

### F74：worldRun 原样透传 sealedMods（真缺陷，已修）

最小输入：`endgame.daoPath="fate"`，`worldRun` 正常但在途快照里写
`sealedMods:{attackPct:{"toString":null}}`。

`worldRun` 修形用 `{...run}` 保留 `sealedMods`；fate 玩家点下一步时
`chooseRouteNode → fightStep → runSnap → stackedMods` 对词条值做 `*` →
`TypeError: Cannot convert object to primitive value`。非对象值则退化成 NaN 词条。

**修法**：新增 `sanitizeStatMods`，`sealedMods` 只留「有限数字」的键；整块没有可读
词条就丢掉这个字段。`worldRun` 的其余数值字段仍按既有口径夹回。

### 故障注入（确认判别力）

四条修复各有「父版本旧实现逐字转录」的注入用例，同一份输入在旧实现下必红：

```text
F71  旧 sanitizeHeritageUses（裸 Number）  → station failed: player: Cannot convert object to primitive value
F72  旧 loadouts.sanitize（只查外层）      → 旧 applyLoadout 表达式用对象当属性键抛同一错误
F73  旧 sanitizeVoidWorld（浅层）          → worldFoeSnap / previewFight 抛 reading 'map'
F74  旧 worldRun（{...run} 透传）          → chooseRouteNode 抛 Cannot convert object to primitive value
```

新实现下同一批输入不抛且形状被修回；注入用例与属性循环都在
`src/core/fuzz/saveEnvelopeShapeFuzz.spec.ts` 里可执行。

### 边界（本批登记；B59 已在第三十四批收紧）

- **B59 忆战快照不归一 GNum / 不夹法宝等级**（已修）：旧 `sanitizeMarkReplay`
  只验 m/e 有限、artifact `level` 有限，`{m:1e308,e:1e308}` 与 `level:1e308`
  原样保留；`replayMark` 打出 `dmg:"4.27e1e+308"` 这类量级失真读数（不抛、忆战无奖励）。
  现修形只在**坏档域**收：三维 GNum 用 `gn()` 归一、指数夹到 `[-300,300]`，
  法宝等级夹回 `0..ARTIFACT_MAX_LEVEL`；正常快照（尾数 `[1,10)`、整数指数、
  等级已由持有表夹过）逐字段不变。`replayMark` 的 `dmg` 落回 `"1.83e299"` 这类
  有限格式化，`hpLeftPct` 仍是 `[0,1]` 内的有限数。

### 运行与范围

```text
搜猎基线    种子 20261201 × 2,000 组：F71 命中 26 次；F72–F74 由定向用例复现
修复后复跑  8 种子（20261201–20261208）× 10,000 = 80,000 组：failures=0
            分 32 个 2,500 组子进程跑（单 worker 约 5,000 组后 RSS 逼近 Node 堆上限；
            分块只是进程卫生，生成器与断言不变，逐块证据在 /tmp/fuzz23d-*.log）
bun run test -- src/core/fuzz/saveEnvelopeShapeFuzz.spec.ts   12 passed（含 2,000 组属性，约 57s）
bun run test -- src/core/fuzz/saveEnvelopeFuzz.spec.ts
  src/core/fuzz/saveEnvelopeNumericFuzz.spec.ts              2 files / 16 tests passed（既有 5,000 + 1,200 组）
bun run test -- src/stores/loadouts.spec.ts src/stores/endgame.spec.ts
  src/core/loadoutService.spec.ts src/core/heritageEffects.spec.ts
  src/core/formal/sanitizeTotalLaws.spec.ts src/core/voidWorldPool.spec.ts
  src/core/worldGen.spec.ts src/core/expedition.spec.ts      8 files / 62 tests passed
bun run type-check                                           exit=0
vp lint（5 个改动文件）                                        0 warning / 0 error
vp fmt --check（同 5 个文件）                                   格式正确
rumdl check（本页与 invariants.md）                             0 issue
```

修复落在 `src/stores/player.ts`（F71）、`src/stores/loadouts.ts` + `src/core/loadoutService.ts`
（F72）、`src/stores/endgame.ts`（F73/F74）；新增
`src/core/fuzz/saveEnvelopeShapeFuzz.spec.ts`（11 条定向用例 + 2,000 组属性循环，
正式套件 ≤5,000 组）；本页与 `docs/verification/invariants.md` 同步。临时 probe 与
最小复现只用于搜猎，交付前删除；未提交 git。

## 第三十三批：整档坏形缺陷属性化（F63–F74）

第三十至三十二批用整档随机信封搜出并修复 F63–F74（12 条坏档可达缺陷）；那三批的回归
仍以整档导入链 + 定向最小输入为主。本批把 12 条**全部**转成固定种子的属性，新增 6 个
spec，并入历史 Bug 登记表 #101–#112：登记总数 100 → 112，属性目录覆盖 87 → 99
（95 条旧实现会红 + 4 条守卫），未属性覆盖仍是 13 条。每条都显式给 `seed` 与 `shrink`；
失败信息由 `src/test/propertyHarness.ts` 统一给出种子、原始反例、最小反例与复现命令；
最外层只写 `expect(() => assertProperty(...)).not.toThrow()`。

| # | F | 缺陷 | 属性文件 | 随机输入空间 | 旧实现为什么红 |
| --- | --- | --- | --- | --- | --- |
| 101 | F63 | 道痕只筛 `targetId`：`buildName` 写成对象让画像抛 `includes`，`context.mutatorIds` 写成对象让忆战 `for…of` 抛 | `badSaveMarksResidual.spec.ts` | 6~9 枚道痕 × `targetId`（合法 / 非字符串）× `life/rounds/at`（合法 / 负 / 小数 / NaN / ±Infinity / 字符串 / 对象）× 三个文本字段 × `cleared` × `daoPathId`（真道途 / null / 幽灵 / 数字）× `context.mutatorIds`（`{}` / 混合数组 / 字符串 / 数字） | 旧修形只筛 `targetId`，坏 `buildName` / `mutatorIds` 原样留 → `cultivatorProfile` 与 `markRules` 在随机输入的第一组就抛 |
| 102 | F64 | 负灵石 / 负灵气 / 无穷灵气过修形 | `badSaveResourcesResidual.spec.ts` | 灵石（合法 / 负尾数 / ±1e308 / 非有限 / 字符串 / 对象）× 灵气（合法 / 负 / 1e308 / NaN / ±Infinity）× 五品灵草与页 / 尘 / 矿石 / 悟道 × 随机 `major/sub` | 旧实现只 `gn()` 归一：负尾数与负灵气原样留、`qi:1e308` 不被封顶 → 尾数非负 / 上界断言红 |
| 103 | F65 | `studyFrac` 负值让藏经阁永久停摆；`1e9` 一键喂满丹方 | `badSaveProgressResidual.spec.ts` | `[0,1)` 合法值 / 负数 / ≥1 / ±Infinity / NaN / 1e308 / 字符串 / 对象 / null；修形后再跑一拍 `studyTick` | 旧修形只挡非有限值：负值仍为负、`1e9` 仍 ≥1 → `[0,1)` 断言红 |
| 104 | F66 | `reincarnation.count=1e308` 折出 Infinity 宿慧 | `badSaveProgressResidual.spec.ts` | 0..20 合法 / 1001..1e6 / 小数 / 1e308 / 字符串 / 对象 / NaN | 旧实现只判有限：1e308 原样留，`count × 14 = Infinity` → 整数 / 上限 / 宿慧有限断言红 |
| 105 | F67 | `trialRecords.bestRounds` 未修形，下一次通关把 NaN 写进档 | `badSaveMarksResidual.spec.ts` | 0~5 条记录 × id（真试炼 / 幽灵）× `clears/bestRounds`（合法 / 负 / 对象 / 1e308 / 小数 / 字符串 / null）× 整片非对象 | 旧修形只校验 `clears`：`bestRounds:{}` 原样留，`recordTrial` 写入 `Math.min({}, rounds)=NaN` → 两数有限非负断言红 |
| 106 | F68 | 小数 `major/sub` 未取整，`realmDef(0.5)` 取到 undefined | `badSaveProgressResidual.spec.ts` | `major`：0..MAX 合法 / 小数 / 负 / 越界 / NaN / 1e308 / 字符串；`sub` 同理 | 旧实现只判有限与下界：0.5 过修形，`realmName` / `finalStats` 在渲染期抛 → 整数与 computed 断言红 |
| 107 | F69 | 坊市用裸 `Number()` 转存档字段：对象抛 ToPrimitive、`"1e999"` 变 Infinity | `badSaveMarketVeinResidual.spec.ts` | 1~3 格货（丹药 / 材料 / 装备）× 件数 / 阶位 / 品相 / `seedShift`（合法 / 负 / 小数 / 1e9 / `"1e999"` / `{"toString":null}`）× 价格（负 / 非有限 / 1e308）× 0~2 笔寄卖 | 旧 `Number()` 对对象抛 `Cannot convert object to primitive value`、对 `"1e999"` 不挡 Infinity → 修形不抛 / 件数域断言红 |
| 108 | F70 | 灵脉点数只夹现有键，未知键参与求和把 `veinTotal` 顶成 Infinity | `badSaveMarketVeinResidual.spec.ts` | 整片 GNum `{m:1e308,e:1e308}` / 合法键随机子集 / 缺键 / 未知键 / 负值与非有限值 / 非对象 | 旧实现留下未知 `m/e` 键、丢掉缺失的已知键，`totalOf` 求和 Infinity → 键集恰为 `VEINS`、总和有限、未满仍可投三条断言红 |
| 109 | F71 | 裸 `Number()` 转 `heritageUses`，player 第一站整站抛错 | `badSaveHeritageLoadoutResidual.spec.ts` | 0~6 门传承 × id（真 / 幽灵）× 次数（合法 / 0 / 负 / 小数 / 1e9 / `"7"` / `{"toString":null}` / 数组 / null / 布尔） | 旧 `Number({"toString":null})` 抛 ToPrimitive，player 整站跳过 → 修形不抛 / 下游 `nemeses` 已修断言红 |
| 110 | F72 | 构筑快照只查外层，对象元素进 `subGongfa` / 槽值，切换构筑抛错 | `badSaveHeritageLoadoutResidual.spec.ts` | 1~2 套构筑 × 外层坏形状 / 内层 `name/seal/mainGongfa/subGongfa/artifactIds/equipment` 元素（对象 / 数字 / 空串 / 重复 / 未知槽位） | 旧修形只 filter 外层：对象留在 `subGongfa` 与槽值、`name:12345` 原样留 → 逐项字符串断言红 |
| 111 | F73 | 虚界只验敌名，缺 `skills` 的半截敌形让远征预估 `reading 'map'` | `badSaveWorldResidual.spec.ts` | 真 `CELESTIAL_WORLDS[0]` 深拷贝后 `id="void"` × 1~3 处破坏（`foes/guardian.skills`、`atkR`、`icon`、`mods`、`routes` 节点 / `foe` / `bonus`、`rules`、`ruleText`、`fights`、`name`）× 25% 合法世界 | 旧浅层修形只验 `name`：缺 `skills` / 坏 `atkR` 的世界留下，`worldFoeSnap` 抛 `reading 'map'` → 每只敌可消费断言红 |
| 112 | F74 | `worldRun` 用 `{...run}` 原样透传 `sealedMods` | `badSaveWorldResidual.spec.ts` | 合法词条 / `{"toString":null}` / 字符串 / NaN / Infinity / 混合 / 非对象（null / 数组 / 数字）× 合法天界的在途远征 | 旧实现原样留：对象词条在 `runSnap → stackedMods` 乘法抛 ToPrimitive；非有限值退化成 NaN 词条 → 词条有限 + `chooseRouteNode(0)` 断言红 |

### 不变量的写法

- **坏档类（F63–F74 全部）**沿用同一形状：随机坏形状 → `store.sanitize()` →
  ① 修形不抛；② 留下的每个值可消费；③ 合法值不误伤；④ 二次修形是不动点；
  ⑤ 消费入口（画像 / 忆战 / `studyTick` / `recordTrial` / `buy` / `investVeinIn` /
  `applyLoadout` / `worldFoeSnap` / `chooseRouteNode`）不再抛。期望值从修形站的公开
  口径现算，不抄 store 修形后的字段。
- **F64 只判尾数**：GNum 合法大数（如 1e616）的 `toNum` 本就会溢出成 Infinity；
  而 `{m:1,e:Infinity}` 仍能穿过 `gn()` —— 那是 `docs/verification/invariants.md`
  的 CX-2 已登记的反例（仅内存路径），不在 F64 的「负余额」口径内。
- **F69 的域取数据表**：一摞件数取 `MARKET_MAT_COUNT`、阶位上限取
  `EQUIPMENT_TEMPLATES` 最大 tier、品相上限取 `QUALITIES.length - 1`；
  寄卖 `finishAt` 坏值按修形口径整笔丢弃。断言不写死 12 / 8 这类字面量。
- **F70 的「还能不能投」直接问引擎**：修形后总点数 < `VEIN_TOTAL_CAPACITY` 时，
  `investVeinIn` 必须判可投 —— 这是旧实现「永久容量已尽」的直接可观察后果。
- **F71 / F72 用 store 级修形 + 真消费入口**：前者断言「第一站没抛，下游
  `nemeses` 才修得到」，后者在修形后真调 `applyLoadout`；两者都覆盖旧实现的两个
  后果（整站跳过 / 对象当属性键）。
- **F73 的合法世界取自真数据**：`CELESTIAL_WORLDS[0]` 深拷贝改 `id` 成虚界，
  不手写一份「看起来合法」的世界；坏形状从同一份真世界逐路径破坏，保证只差一处。
  世界作废时，在途的虚界远征必须一并作废。
- **F74 既断言词条值有限，也真调 `chooseRouteNode(0)`**：走 `runSnap → stackedMods`
  同一条链，避免「只测了数据形状、没测消费」。
- **shrink 只做确定性收缩**：把坏条目缩到一条、把字段缩到最小坏形、把数字向
  0 / 边界收缩；候选先过 `stillFails` 再交给装置，故最小反例仍会红。

### 旧实现红点（可执行证据）

12 条都不靠口头承诺「旧实现会红」，父版本判据与故障注入在仓库里可执行：

```text
F63–F68  src/core/formal/sanitizeTotalLaws.spec.ts 的 SA-10 把父版本判据逐字转录
         （旧 endgame / resources / lore / player 的修形谓词），同一最小反例在旧
         判据上抛或违反不变量、在现实现上修回；本批复跑全绿。
F69/F70  src/core/fuzz/saveEnvelopeNumericFuzz.spec.ts 把旧 market.sanitize 与
         旧 dongfu.sanitize 原样装回 store：旧实现抛 ToPrimitive / veinTotal=Infinity。
F71–F74  src/core/fuzz/saveEnvelopeShapeFuzz.spec.ts 的故障注入分别装回裸 Number、
         只查外层的 loadouts filter、浅层 sanitizeVoidWorld、{...run} 透传：
         旧实现抛 ToPrimitive / reading 'map'，现实现修回。
```

### 未覆盖项与边界

- 12 条全部被本批属性覆盖，登记表里没有新增「可转未做」。
- **B59**（忆战快照不归一 GNum / 不夹法宝等级）在本批只登记；第三十四批已在坏档域
  收紧（GNum 归一 + 指数夹 `[-300,300]`、法宝等级夹回持有表上限），正常快照不变。
- `{m:1,e:Infinity}` 这类**指数**非有限的 GNum 仍穿 `gn()`（CX-2，反例只在内存路径
  可达）；`loadouts.sanitize` 的 `asStringArray` 保留空串 id（消费侧按「缺失」跳过，
  不崩），故 F72 的属性只要求「字符串」而不额外要求非空 —— 两处都写进了属性文件头。

### 运行与范围

```text
bun run test -- src/core/property                     67 个文件全绿（连续两次）
bun run test -- src/core/formal/sanitizeTotalLaws.spec.ts      全绿（SA-10 差分证据）
bun run test -- src/core/fuzz/saveEnvelopeNumericFuzz.spec.ts
  src/core/fuzz/saveEnvelopeShapeFuzz.spec.ts                   两个文件全绿（故障注入证据）
bun run type-check                                     exit=0（本批 6 个文件）
vp lint（6 个新 spec）                                  0 warning / 0 error
vp fmt --check（同 6 个）                               格式正确
rumdl check（本页）                                     0 issue
```

本批只改 `src/core/property/`（新增 6 个 spec）与 `docs/verification/property-tests.md`；
产品源码、既有 spec、`package.json` 均无改动（`git status --short` 里没有这些路径）。
工作区里 `src/core/formal/shapeFamilyLaws.spec.ts` 等其他组的未跟踪文件本批未碰。
未提交 git。

## 第三十四批：坏档边界 B51–B59 收尾

第三十一/三十二批登记的六条坏档边界（B54–B59）与第三十批登记的三条
（B51–B53），此前只证明「不崩、不产 NaN」，坏值本身仍留在 `$state` 里。本批把能
安全收紧的**八条**收进读档修形，B54（`quests.collectedAt` 微小正数）维持登记。
每条都先复现旧行为，再最小修形，再用「旧实现原样装回」证明判据有判别力；
正常档逐字段不变由定向正例 + `storeRoundTripLaws.spec.ts` 的 RT-3 同时钉住。

### 修形清单（旧行为 → 新行为）

| 边界 | 位置 | 旧行为 | 新行为 |
| --- | --- | --- | --- |
| B51 `game.started` | `stores/game.ts` | `1` / `"x"` 原样留，消费方 truthy 读 | `=== true`，坏值归 false |
| B51 `game.saveVersion` | 同上 | `1.5` / `"x"` / `-1` / `1e308` 原样留 | 取整并夹进 `[0, SAVE_VERSION]` |
| B51 `lore.seeded` | `stores/lore.ts` | `"true"` / `1` 原样留 | `=== true` |
| B51 `inventory.seenSeeded` | `stores/inventory.ts` | `1` / `"true"` 原样留 | `=== true`；坏 truthy 走「未播种」重新播种 |
| B51 `endgame.*TutorialSeen` | `stores/endgame.ts` | `"yes"` / `1` / `[]` / `{}` 原样留 | 四个标记（含 `resourceDialogSeen` / `soulTutorialSeen`）`=== true` |
| B52 `player.bond` | `stores/player.ts` | `0` / `false` / `""` 原样留 | `asObjectOrNull` → `null` |
| B53 `player.exp / age` | 同上 | 负 GNum 尾数 / 负年龄原样留 | 负尾数归零；负年龄 → 0；非有限年龄仍回 `START_AGE` |
| B53 `worldClears` 负计数 | `stores/endgame.ts` | —— | 既有 `asNumberRecord(..., 0)` 已在夹 0；本批只补回归，无源码改动 |
| B55 `insight` 迁移 | `stores/player.ts` | `-1` 首修 0，二次修被 `insightOnLoad(0,count)` 补 `count×14` | 新增落盘标记 `reincarnation.insightSettled`：只有未决档的 0/缺栏补一次，坏值首修 0 后二次修仍是 0 |
| B56 `dongfu.frac` | `stores/dongfu.ts` | `{...1e308}` 得 `{}`，三键一起丢 | 按 `herb/ore/wudao` 白名单重建；坏值回 0，正常 `[0,1)` 原样 |
| B57 `cultivation.learned` / `inventory.pills` | `stores/cultivation.ts` / `stores/inventory.ts` | 先判 `>0` 后 floor，留 0 级 / 0 件的键，二次修才删 | 先 floor 再判 `>0`：0 键首修即丢 |
| B58 `linggen.growthMult` | `stores/player.ts` | `1e308` 原样留，`cultPerSec=Infinity`（面板无穷、结算归零） | 夹进 `[0.5,4.5]`（`rollLinggen` 真实域 `[0.6,4.0]` + 旧版余量），`cultPerSec` 有限 |
| B59 忆战快照 | `stores/endgame.ts` | 非归一 GNum / 超大法宝等级原样留，`replayMark` 打出 `dmg:"4.27e1e+308"` | 三维 GNum 归一并夹指数 `[-300,300]`，法宝等级夹 `0..ARTIFACT_MAX_LEVEL`；正常快照不变 |

### B55 为什么落成一个持久化标记

「只有字段缺失才补」在 store 这一层不能直接判：持久化插件把缺栏深合并成默认值，
旧档的 `insight` 和水合默认的 `0` 到达 `sanitize()` 时**一模一样**（实测水合后
`hasOwnProperty("insight") === true`）。若把迁移信号收窄成 `raw === undefined`，
缺栏旧档永远不会补账。故信号落成 `reincarnation.insightSettled`（默认 false，
第一次修形后 true）：

- 缺栏 / 中途版本「字段已建、值 0」的未决档：仍按 `count × 14` 补一次（老玩家不掉档）；
- 坏值 `-1` / 非数字：首修归 0，同一次修形落定标记，二次修不再补（旧实现会补 42）；
- 正常档（宿慧已攒）：`insight` 原样，只补一个 `insightSettled: true`。

代价是「未决档的显式 0」仍会被当旧档补一次 —— 它与缺栏在修形入口不可区分，
而现版本的 `rebirth()` 每次都会 `addInsight(lifeInsight(major)) > 0`，正常玩法
不会产出「count>0 且 insight=0」。这条取舍写在这里，不写成期望契约。

### 旧实现故障注入

`src/core/fuzz/saveBoundaryB51B59.spec.ts`（新增，14 条）逐条把父实现的字段还原包在
store 的 `sanitize` 外面，仍走 `importSaveText → bootStores → sanitizeOfflineInputs`
真链路：

```text
B51  旧 game/lore/inventory/endgame sanitize  → started=1、saveVersion=1.5、seeded="true"、
                                                 seenSeeded=1、endgameTutorialSeen="yes" 都留下
B52  旧 player sanitize                        → bond 仍是 0
B53  旧 player sanitize                        → exp={m:-5,e:0}、age=-3 原样
B55  旧读档入口 insightOnLoad(0, count)        → 二次修补成 42
B56  旧 dongfu `{...frac}`                     → frac 展开成 `{}`，三键全丢
B57  旧「先判 >0 后 floor」                     → learned={m_taixuan:0}、pills={p_huichun:0}
B58  旧 player sanitize                        → growthMult=1e308，cultPerSec=Infinity
```

B59 的两条（已修 + 旧实现注入）放在 `saveEnvelopeShapeFuzz.spec.ts`：旧实现下
`toNum(attack)=Infinity`、`dmg` 匹配 `/e\d+e\+?\d+/`；现实现下 `dmg` 全部落进
`/^-?\d+(\.\d+)?(万|亿|…|e\d+)?$/`，`hpLeftPct` 有限。B54 的登记用例与 B55 的
旧口径对照留在 `saveEnvelopeNumericFuzz.spec.ts`。

### 运行与范围

```text
bun run test -- src/core/fuzz/saveBoundaryB51B59.spec.ts          14 passed
bun run test -- src/core/fuzz                                 Test Files 61 passed / Tests 522 passed
bun run test -- src/core/formal                               Test Files 25 passed / Tests 202 passed
bun run test -- src/core/samsara.spec.ts src/stores/game.spec.ts
  src/stores/inventorySeen.spec.ts src/stores/cultivation.spec.ts src/stores/dongfu.spec.ts
  src/stores/endgame.spec.ts src/stores/player.rebirth.spec.ts    8 files / 117 passed
bun run test -- src/core/importCorruption.spec.ts src/core/storeResilience.spec.ts
  src/core/saveRoundTrip.spec.ts src/core/offlineCap.spec.ts    4 files / 281 passed
bun run test -- src/stores                                  Test Files 20 passed / Tests 174 passed
bun run test -- src/core/property                           Test Files 67 passed / Tests 122 passed
bun run test -- src/core/deadExportAudit.spec.ts             10 passed
bun run type-check                                             exit=0
vp lint（本批 7 个源码 + 3 个 spec）                              0 error
  （另有 2 条既有 warning：player.ts:348 / deadExportAudit.spec.ts:639 的
   no-meaningless-void-operator，均非本批引入）
vp fmt --check（同上）                                           格式正确
rumdl check（本页与 invariants.md）                              0 issue
```

修复落在 `src/stores/{game,lore,inventory,endgame,player,cultivation,dongfu}.ts`；
新增 `src/core/fuzz/saveBoundaryB51B59.spec.ts`；`saveEnvelopeNumericFuzz.spec.ts` 与
`saveEnvelopeShapeFuzz.spec.ts` 的 B54/B55 与 B59 登记用例改成本轮口径；
`deadExportAudit.spec.ts` 的白名单同步销账两条（`game.saveVersion` /
`endgame.soulTutorialSeen` 已被 store 内部修形接上）。未改
`package.json` / `vite.config.ts` / 其他产品层。未提交 git。

## 第三十六批：坏档边界 B73–B75 收尾

第二十五组登记的三条坏档边界（B73 duplicate uid / B74 `finishAt < startAt` /
B75 `claim()` 顺取贡器）此前只证明「不崩、无资源套利」。本批把它们收进读档修形
与 store 契约：每条都先复现旧行为、再最小修形、再用「旧实现原样装回」证明判据有
判别力；正常档逐字段不变由定向正例与跨档矩阵同时钉住。

### 修形清单（旧行为 → 新行为）

| 边界 | 位置 | 旧行为 | 新行为 |
| --- | --- | --- | --- |
| B73 弟子队列 duplicate uid | `src/stores/apprentice.ts` 的 sanitize | 同 uid 两行原样保留：`dispatch(uid)` 的 find 只命中第一个，第二人永远派不出去；界面两行共用 `:key="a.uid"` | 按 uid 去重、保留首条（后续同 uid 整位丢弃）；缺 uid 的位补新号且不与已收 uid 相撞。**同 archId 不去重**（见下） |
| B74 任务 `finishAt ≤ startAt` | `src/stores/apprentice.ts` 的 sanitize | 归期早于出发时刻：`taskDone` 立即为真、进度报 1；`finishAt: 1e15` 则把弟子锁上数十年 | 非正时长按**本门标准时长**重排：`finishAt = startAt + apprenticeTaskSeconds(spec) × 1000`；超长归期夹到 `startAt + MAX_TASK_MS`（`MAX_TASK_MS` 由 `APPRENTICE_TASKS` 现算，现为 study 的 5400 秒） |
| B75 `claim()` 顺取贡器 | `src/stores/bounty.ts` 的 claim | 贡器分支用 `bagItems.find(e => e.tier >= slot.tier)` 自动交走行囊第一件够格件，玩家没点过任何一件 | 自动轨不再成交：有够格件返回 `needsPick`，一件没有返回 `nobag`；账、货、已交标记全不动。成交唯一入口是 `claimEquip(idx, uid)` |

### 口径：为什么这样修

**B73 只去重 uid，不去重 archId。** 正常写入口不产生重复：`recruit` 的池子先
`APPRENTICES.filter(...)` 排除已收原型并排除 starter，`sync` 只在空队列时送一次
starter，`nextUid` 是 `Date.now()` + 模块自增序号。同 archId 不同 uid 的档只可能
来自手改/旧客户端，而 uid 不同就是两份独立家业（各自派活、各自收割），修形替玩家删
一份等于吞资产；真正让队列不自洽的是**同一 uid**（`dispatch` 用 find 认人、界面
`:key` 用 uid），所以只收这一种。

**B74 的两种坏向、两条边。** `dispatch` 写的任务恒为 `startAt + 本门标准时长`，
故合法的 `finishAt` 既有下界（`> startAt`）也有上界（`≤ startAt + MAX_TASK_MS`）：

```text
倒序 / 零时长   finishAt ≤ startAt
                → 按本门标准时长重排，与 dispatch 写入的形状一致
                不取 finishAt = startAt：零时长任务一读档就判完工，坏档白拿一趟
                也不取 now + 时长：sanitize 不引入墙钟，保持幂等与可测
超长归期        finishAt > startAt + MAX_TASK_MS
                → 夹回 startAt + MAX_TASK_MS（最长一趟）
```

倒序档若 `startAt` 在过去，重排后的归期也在过去 —— 这不算「被修成立即完工」：
那趟任务本来就已经跑完，下一拍收割的是一趟**正常时长**该有的账，而不是旧实现
`finishAt < startAt` 那种「出发即归」。正常档（`startAt + 现行标准时长`）逐字段不变。

**B75 拒绝，而不是换一条路自动成交。** `claim(idx)` 没有「交哪一件」的输入，任何
自动选择都在替玩家挑心头好；`claimEquip(idx, uid)` 已是视图唯一入口
（`MarketView.claimBounty` 对贡器单打开点选弹窗、`claimAllAuto` 排除贡器）。故
`claim()` 对贡器单只回答「能不能交」：`needsPick` / `nobag`，绝不扣件。旧行为不再
可达，且新返回值让未来调用方立刻发现走错了门。

### 回归

| 边界 | 回归 | 断言要点 |
| --- | --- | --- |
| B73 | `src/stores/apprentice.spec.ts` 两条（同 uid 去重 / 同 archId 保留）；`src/core/fuzz/apprenticeRealmFuzz.spec.ts` B-A；`src/core/fuzz/bondIntentFuzz.spec.ts` B48/B73 | 去重后 uids 唯一且保留首条；每个 uid 都派得动；同 archId 不同 uid 两行都在；真导入链 `importSaveText → sanitizeOfflineInputs` 后只剩首条且派得动 |
| B74 | `src/stores/apprentice.spec.ts` 两条（倒序与零时长 / 超长归期）；`src/core/fuzz/apprenticeRealmFuzz.spec.ts` B-B | 重排后 `finishAt = startAt + 标准时长`；读档时刻与 `finishAt - 1` 都不收割、到点才收；超长档夹到 `startAt + MAX_TASK_MS`；走完仍是出发档那一份账 |
| B75 | `src/stores/bounty.spec.ts` 一条；`src/core/fuzz/bountyEquipFuzz.spec.ts` E3；`src/core/formal/bountyGrantLaws.spec.ts` BT-3c | `claim()` 返回 `needsPick`，行囊两件都留守、资源账与已交标记不动；`claimEquip` 只交点到的那件；旧实现返回 `ok` 且第一件离包 |

### 故障注入（确认判别力）

三处都先把产品源码临时改回旧行为，跑本批回归确认会红，再逐字恢复（备份 `cmp` 一致，
恢复后全绿）：

```text
B73  去掉 sanitize 的 `if (uid && seen.has(uid)) continue`
     → apprentice.spec「同 uid 去重」红：
       dup 派不动 —— 队列里还有同一 uid 的行: expected false to be true
B74  去掉 `finishAt ≤ startAt` 重排与 `startAt + MAX_TASK_MS` 夹取
     → apprentice.spec 两条红：
       finishAt expected 1700001800000, received 1699999995000
       finishAt expected 1700005400000, received 2015360000000
B75  claim() 的贡器分支改回 `bagItems.find(...)` + `deliverEquip`
     → bounty.spec / bountyEquipFuzz E3 / bountyGrantLaws BT-3c 三条红：
       expected 'ok' to be 'needsPick'
```

### 运行与范围

```text
bun run test -- src/stores                                  Test Files 20 passed / Tests 179 passed
bun run test -- src/core/formal                             Test Files 26 passed / Tests 221 passed
bun run test -- src/core/fuzz                               Test Files 64 passed / Tests 554 passed
bun run test -- src/core/property                           Test Files 67 passed / Tests 122 passed
bun run type-check                                          exit=0
vp lint（本批 2 个源码 + 6 个 spec）                          0 warning / 0 error
vp fmt --check（同上）                                       格式正确
rumdl check（本页与 invariants.md）                          0 issue
```

产品改动只有 `src/stores/apprentice.ts`（B73/B74）与 `src/stores/bounty.ts`（B75）；
回归落在 `src/stores/apprentice.spec.ts` 与 `src/stores/bounty.spec.ts`，并同步更新
四份既有判据里断言旧行为的用例（`src/core/formal/bountyGrantLaws.spec.ts` 的 BT-3 表头与
BT-3c、`src/core/fuzz/bountyEquipFuzz.spec.ts` 的 E3、`src/core/fuzz/apprenticeRealmFuzz.spec.ts`
的 B-A/B-B、`src/core/fuzz/bondIntentFuzz.spec.ts` 的 B48/B73）。未改 `package.json` /
`vite.config.ts` / 视图层；未提交 git。

## 第三十七批：反例搜猎（第二十六组）

第三十七批再补 3 个 fuzz spec，落点与「被比对象」一一对应：

| 模块 | 新 spec | 比的是哪两端 |
| --- | --- | --- |
| 装备套装 / 词条组合 | `src/core/fuzz/equipSetHookFuzz.spec.ts` | 共鸣文案承诺的机制 ↔ `setHookMods` 并进快照、`combat` 真正读的通道 |
| 战斗技能 / 元素 | `src/core/fuzz/combatSkillHitFuzz.spec.ts` | `strike()` 有没有打中 ↔ `act()` 结算 bleed/drain/stun 的前提 |
| 洞府建筑 / 丹药丹方 / 灵兽天赋 | `src/core/fuzz/pillBatchOverflowFuzz.spec.ts` | 批量服丹的最终回执 ↔ 逐枚 `usePill` 的实收；丹方外键与建筑/天赋接线 |

与既有判据的分工（先读，避免重走）：

```text
equipSet.spec / equipSetReachability / formal/equipResonanceLaws / fuzz/equipSetAffixFuzz
  守定义、可达、hook mods 全枚举与随机装配 —— 不问玩家读到的那句文案是否兑现
combat.spec / combatFuzz / combatSkillLogFuzz / formal/combatStateLaws / elementNeutral
  守效果存在、战报落字、复合构筑对账与五行中立 —— 默认「放出来就命中」
pillBatch.spec / pillOverflowFuzz(F9) / pillBanBatchResidual(F40)
  守批量=连点、单服满积余回执、禁令阻断 —— 批量在满积余时的最终回执没人问
buildingCardSource / dongfuBuildFuzz / buildingOfflineFuzz / petTalentFuzz
  守卡面数字、连升、离线与性格系数 —— 建筑来源列表与 34 个天赋是否真落进面板没逐个核
```

### 输入空间

- 装备：5 套 × required 件数的随机装配（含跨套、同槽顶替）× 288 件模板随机合法件；
  五个 hook 各一条最小战斗；随机词条转移前后件数与激活集合；一键换装 vs 共鸣。
- 技能：六种 effect × 玩家/敌人两侧 × `dodgeRate ∈ {0, 0.6, 0.95}` ×
  `rng ∈ {恒 0, 恒 0.99, 脚本序列, 60 个固定种子}`；真实敌人库 141 条技能全量；
  34 式主修功法全量；11 系灵根 × 亲和表 × 功法 element 闭合。
- 丹/建筑/天赋：99 味丹 × `recipeCraft` 阶位/材料/buff 外键 × 配方与掉落线互斥；
  7 座建筑 × 0..cap 的 `buildingModSources`；34 个天赋逐个装进面板。

### F77 · 混沌共鸣文案承诺「回本源灵气」，实际给的是护盾 + 增伤（真缺陷，已修）

```text
data/equipSets.ts   effectDesc =「开战即回一口本源灵气,不必从枯处起手」
                     注释也写「开战即回本境灵气上限的一截……比一层护盾更值」
core/equipSet.ts   primordial = { shieldOnStart: 0.10, shieldPower: 0.15 }
core/combat.ts     只读作开战护盾与持盾增伤；战斗里没有灵气这条资源
```

最小复现（穿 `w_kaifu` + `h_hundunguan`，即混沌套任意两件）：

```text
buildPlayerSnap(true).mods → shieldOnStart:0.1, shieldPower:0.15
战报首行 → 「无名散修灵光护体,凝起一层护盾。」
灵气 → 一分未动（战斗根本不碰灵气）
```

期望：文案与实现同源；实际：文本说灵气、结算是护盾，且同文件注释自己说
「比一层护盾更值」。可达性：31 阶三件套任意两件（区域/图鉴可获得）。
影响：玩家按文案预期配装，拿到的机制不是文案说的那个；属数据↔结算不一致（与 F60 同族）。

修复（Lead 裁决选项①，最小、只改 data）：`effectDesc` 改为
「开战即凝一层本源盾,护体未破时攻势更盛」，注释同步说明两条数值通道，
并注明「战斗里没有灵气，不许再写回灵气」。回归
`equipSetHookFuzz.spec.ts`：① 每套共鸣 `effectDesc` 不许出现战斗里兑现不了的资源
（灵气/修为/灵石/寿元/修炼速度/掉落）；② primordial 文案必须说「盾」、实际
`setHookMods` 仍是盾；③ 随机装配下快照里的共鸣词条 = 面板差量 = `setHookMods`；
④ 五个 hook 各有一条最小战斗证明机制真的可见（铁壁保命、星斗/混沌开盾、
仙甲破甲、神铠反震）。

### F78 · 行囊「连服×5」在灵气积余已满时静默吞五枚（真缺陷，已修）

```text
pillService.usePillBatch   逐枚 usePill(id,true)，满积余时每枚都成功但实际 +0
                           提示被 quiet 吞掉，最终只报「连服 5 枚」
InventoryView              currentPillOverflow 只算 buff 丹；即时回气丹
                           的「服 用」/「连服×5」在满积余时仍可点
CultivationView            快捷卡早已按 qiPillOverflow 置灰（F9）—— 两处口径不一致
```

最小复现（修前）：

```text
res.qi = qiCapValue × QI_BANK_MULT；包内 5 枚 p_huichun
usePillBatch("p_huichun", 5)
→ 返回 5、qi 不变、库存清空、toast「连服 5 枚「回灵丹」」
单服同条件 → 「灵气已至积余上限,这一颗白费了」
```

期望：批量回执至少说清 0 实收 / 白费（或拒收）；实际：丹扣光、零收益、无提示。
可达性：久挂必到积余上限；行囊丹药弹窗对即时丹始终挂批量按钮。

修复：`usePillBatch` 逐枚记录「这一枚有没有真加进去」，最终回执报实际增量与
白费枚数；全为 0 时直接报「灵气已至积余上限，连服 N 枚尽数白费」。行囊弹窗的
`currentPillOverflow` 复用 `qiPillOverflow`，即时回气丹的「服 用」与「连服×5」
同源置灰。回归 `pillBatchOverflowFuzz.spec.ts`：① 五枚全白费时丹照扣（与连点
等价）但回执说清白费与枚数；② 只差十点时回执报实际入账并点名白费；
③ 所有回气丹 × 四种水位 × 两种批量，出包数与灵气增量逐项等于逐枚连点；
④ 行囊视图确实接了 `qiPillOverflow`，两个按钮都按 `full` 置灰。

### F79 · 被闪避的技能仍结算 bleed / drain / stun（真缺陷，已修）

```text
combat.ts strike()  被闪避 → return（只免掉主伤害）
combat.ts act()     在 strike() 返回后无条件结算 multi/stun/drain/shield/bleed
```

最小复现（`rng≡0`、玩家闪避 0.95、敌速更高）：

```text
战报  【e】施展尸毒,却被你身形一晃避开。
战报  【e】的【尸毒】在你身上撕开裂口,暗伤迸发。   ← 同一回合、同一记
      enemy.dealt = 60（真实扣血）
敌 drain 被闪避两次，enemy.healed 仍 +135（每回合 +6% 最大气血）
敌 stun 被闪避，玩家仍被定住 → 那一手被凭空掐掉
```

期望：接触类附加效果跟着命中走；实际：闪避只免主伤害，战报自相矛盾。
可达性：玩家净闪避实测可达约 67%；数据里 11 个 bleed、13 个 drain 技能，敌人侧普遍。

修复：`strike` 返回是否命中；`act` 只在命中后结算 **bleed / drain / stun**；
`shield` 是自身起盾（与是否命中无关，保留）；`multi` 逐段独立（首段被闪避不取消
后两段，作为边界钉住）。回归 `combatSkillHitFuzz.spec.ts`：闪避后三种接触类效果
不生效、命中时仍照常；multi 的逐段独立性；六种效果在真实数据里都可观察；
34 式主修功法全无 effect（玩家侧只有倍率/几率）；11 系五行闭合且不进 combat/statsCalc。

平衡面：F79 会改变「闪避流对带技能敌人」的实际战损，故按 Lead 要求跑了
`synergyScan` / `buildSearch` / `worldGen` 三份基线 —— **三份都绿**，阈值判据未红；
只有「流派 × 道途」那张读数表出现 ±2~10 个百分点的漂移（例：剑道×锋芒 42→52、
天机道×背水 72→70、连珠道×锋芒 40→36、血河道×锋芒 28→32）。没有改任何平衡数据
或种子池；若后续要做平衡重基线，数字在这里。

### B76 · 一键换装按单件战力，可能拆散已激活共鸣（边界，登记）

```text
setup: 星斗 2/2 已激活（h_xingchen + b_xingluo），另有一件更强的同槽非套头
equipAllBest()  → 换上更强的头，星斗从 2/2 掉到 1/2，共鸣断开
equipSetCombo("s_xingdou") → 0（其文档写「已穿更强的不动 —— 穿套装绝不降级」）
```

期望（可选）：一键换装把「同比战力 + 共鸣」一起算，或至少提示会拆散共鸣；
实际：按单件 `equippablePower` 换件，不看跨件共鸣；「穿齐共鸣」又坚持不降级，
于是没有一键恢复的路。可达性：两件套 2/2 时又拿到同槽更高战力的非套件（常见）。
无资源套利、不崩，属设计取舍：要么一键换装认识共鸣，要么「穿齐共鸣」允许降级，
两者都是产品决定。本批只登记，未改产品。

### 故障注入验证

```text
F77  effectDesc 改回「开战即回一口本源灵气」
     → equipSetHookFuzz 2 条红：文案承诺了战斗里没有的资源 / primordial 文案不含「盾」
F78  usePillBatch 回执还原成「连服 N 枚」
     → pillBatchOverflowFuzz 2 条红：满积余不说白费 / 部分入账不报实际增量
F79  act 的 landed 条件去掉（恢复旧口径）
     → combatSkillHitFuzz 3 条红：闪避后 bleed 仍扣血 / drain 仍回血 / stun 仍定身
```

每次注入都先备份源文件、跑完立即恢复；`git status --short` 里没有遗留注入。

### 运行与范围

```text
bun run test -- src/core/fuzz/equipSetHookFuzz.spec.ts
  src/core/fuzz/combatSkillHitFuzz.spec.ts
  src/core/fuzz/pillBatchOverflowFuzz.spec.ts        Test Files 3 passed / Tests 27 passed
bun run test -- src/core/{combat,combatLogEvents,ironwall,astral,engineCombatBounds,
  comboArtValue,trialForecast,playerMatchup}.spec.ts
  src/core/formal/combatStateLaws.spec.ts
  src/core/fuzz/{combatFuzz,combatSkillLogFuzz,combatStatusFuzz}.spec.ts
                                                       Test Files 12 passed / Tests 63 passed
bun run test -- src/core/{equipSet,equipSetReachability,equipBest,affixTransfer}.spec.ts
  src/core/formal/{equipResonanceLaws,equipAffixLaws}.spec.ts
  src/core/fuzz/{equipSetAffixFuzz,reforgeSealFuzz}.spec.ts
  src/core/playerLab.spec.ts                           Test Files 9 passed / Tests 70 passed
bun run test -- src/core/{pillBatch,pillService,pillValue,buildingService}.spec.ts
  src/core/fuzz/{pillOverflowFuzz,dongfuBuildFuzz}.spec.ts
  src/core/property/pillBanBatchResidual.spec.ts
  src/core/uiLayering.spec.ts src/ui/inventoryDesk.spec.ts
  src/core/contentReachabilityAudit.spec.ts            Test Files 10 passed / Tests 390 passed
bun run test -- src/core/synergyScan.spec.ts src/core/buildSearch.spec.ts
  src/core/worldGen.spec.ts                            Test Files 3 passed / Tests 12 passed
bun run test -- src/core/fuzz                           Test Files 67 passed / Tests 581 passed
bun run type-check                                      exit=0
vp lint（本批 4 个源码 + 3 个新 spec）                   0 warning / 0 error
vp fmt --check（同上）                                  格式正确
rumdl check（本页与 invariants.md）                     0 issue
```

本批产品改动：`src/data/equipSets.ts`（F77 文案与注释）、
`src/core/pillService.ts`（F78 批量实收回执）、`src/core/combat.ts`（F79 命中门）、
`src/views/InventoryView.vue`（F78 置灰与提示）。新增 3 个 fuzz spec（清单见上表）。
未改 `package.json` / `vite.config.ts` / 平衡数据 / 种子池；未提交 git。

## 第三十八批：F77–F79 / B73–B75 属性化

这一批不搜新反例，把已修的 6 条从固定样例转成**种子化属性**：随机输入 + 固定种子 +
shrink，断言统一写成 `expect(() => assertProperty(...)).not.toThrow()`。产品源码、
旧 spec、`package.json` 均未改动；fuzz 那几份固定样例仍留在 `src/core/fuzz/`，
两边职责见下。

### 属性清单与编号

| 编号 | 属性文件 | 覆盖的性质（旧实现红点） |
| --- | --- | --- |
| F77 | `src/core/property/equipSetPromiseHonestyResidual.spec.ts` | ① 五套共鸣逐套：`effectDesc` 不许承诺战斗里没有的资源（灵气 / 修为 / 灵石 / 寿元 / 修炼速度 / 掉落），且必须说清 hook 真正结算的机制词；② 混沌套随机抽 2..N 件（不同槽位）：文案说盾、`setHookMods` 给 `shieldOnStart 0.1 / shieldPower 0.15`、开战战报真有「灵光护体」。**旧实现红在文本断言**：旧文案含「灵气」且不含「盾」 |
| F78 | `src/core/property/pillBatchActualGainResidual.spec.ts` | ① 满积余连服 2~7 枚：丹照扣、灵气不涨、回执必须说「白费」并点名枚数；② 距积余上限只差一点：回执报 `灵气 +实际增量` 并点名白费枚数；③ 任意水位与枚数：批量 = 逐枚连点（出包数与灵气增量逐项相等），回执与实收同源。**旧实现三组都红**：回执只有「连服 N 枚」 |
| F79 | `src/core/property/combatSkillDodgeEffectResidual.spec.ts` | ① 必闪（恒 0 随机源）：bleed 不扣血不落「撕开裂口」、drain 不落「反哺自身」、stun 不掐玩家出手；② 命中（恒 0.4、闪避 0~0.3）：三种接触类效果仍照常结算；③ `shield` 与 `multi` 不看命中门（multi 主段闪、后续段仍打）。**旧实现红在第一组三条** |
| B73 | `src/core/property/apprenticeUidUniqueResidual.spec.ts` | 每组输入带一对同 uid（`dup`）+ 随机 0~4 行坏档：修形后 uid 唯一且非空、archId 序列 = 同 uid 只留首条、缺 uid 补号、同 archId 不同 uid 保留、每个 uid 派得动且不能被派两次、等级/羁绊域、修形幂等。**旧实现红**：两条 `dup` 都保留，第二人永远派不出去 |
| B74 | `src/core/property/apprenticeFinishAtDomainResidual.spec.ts` | 随机门类 × 起点（0 / 过去 / 未来 / 近 2^53 / 负 / 浮点）× 归期（倒序 / 零 / 短于一站 / 标准 / 略超 / 远超 MAX / MAX 内随机）：修形后 `finishAt - startAt ∈ (0, MAX_TASK_MS]`；倒序与零时长按本门标准时长重排、超长夹到 `MAX_TASK_MS`、合法档逐字段不变；出发时刻不判完工、进度为 0；修形幂等。**旧实现红**：倒序档立即完工，`1e15` 原样留下把弟子锁死 |
| B75 | `src/core/property/bountyClaimPickOnlyResidual.spec.ts` | 随机行囊 × 随机门槛：`claim()` 有够格件答 `needsPick`、一件没有答 `nobag`，账 / 货 / 已交标记全不动；无够格件时点选答 `insufficient` / `missing` 且不动；点选够格件才成交，只扣点中那件，赏格 = `equipBountyReward(实交阶, 品质 rank)`，二次交货被 `claimed` 挡住。**旧实现红**：`claim()` 返回 `ok` 并顺走第一件够格件 |

### 输入空间与收缩

```text
F77  遍历起点随机（五套全查）× 混沌套按槽位随机抽 2..全部件 × 随机战斗种子
F78  即时回气丹全量 × 批量 2~7 × 水位（0 / 随机比例 / 距满 pct / 积余上限）
F79  敌人库全部 bleed/drain/stun 真实技能（只把 rate 改成 1）× 回合 2~5 × 敌攻 100~400
     × 闪避 0.95（恒 0 随机源）/ 0~0.3（恒 0.4 随机源）/ multi 调用序列
B73  一对固定 dup × 额外 0~4 行（原型 / uid 形状 / 等级 / 羁绊随机）
B74  五个任务门类 × 起点六档 × 归期七档
B75  境界 0~20 × 门槛 0~31 × 行囊 0~5 件 × 随机点选
收缩  数值字段交给 shrinkNumbers / 各自向「枚数更少、时刻更小、行囊更少、点选第一件」走，
      本目录的失败信息统一带种子、原始反例与最小反例（见 test/propertyHarness）
```

### 与 fuzz 固定样例的分工

`src/core/fuzz/` 的三份 spec（`equipSetHookFuzz` / `pillBatchOverflowFuzz` /
`combatSkillHitFuzz`）与本目录的三份（F77–F79）测的是同一组修形，但各守一端：
fuzz 侧从「定向反例」出发，证明某条最小复现被修好；属性侧换任意输入，证明修形
在输入空间里都成立。B73–B75 同理：`apprenticeRealmFuzz` / `bondIntentFuzz` /
`bountyEquipFuzz` 留回归，本目录补「任意坏档形状 / 任意行囊」的域约束。
两处都固定种子，失败信息都带最小反例；属性侧不使用 fuzz 的手写夹具值。

### 运行与范围

```text
bun run test -- src/core/property                  Test Files 73 passed（连续两次，第 1 次与第 2 次一致）
bun run type-check                                 exit=0
vp lint（本批 6 个新 spec）                          0 warning / 0 error
vp fmt --check（同上）                              格式正确
rumdl check docs/verification/property-tests.md    0 issue
```

本批只新增 6 个文件（均在 `src/core/property/`）并更新本页；未改产品源码、旧 spec、
`package.json` / `vite.config.ts`，未提交 git。范围核对：

```text
git status --short  本批只有 6 个新 spec 与本页的改动；工作区里并行的
                    src/core/formal/*.spec.ts 与 invariants.md 改动属于其他任务
```

### 未覆盖项

- **B76（一键换装拆散已激活共鸣）仍只登记，不转属性**：它是产品取舍（一键换装按
  单件战力，还是认识共鸣 / 允许降级），修形前后的行为没有一组「任意输入都该成立」
  的性质可写；保留在第三十七批的边界索引里。
- **F78 的行囊置灰仍是视图层判据**：属性只守核心 `usePillBatch` 的回执与实收，
  `InventoryView.vue` 的 `:disabled` 绑定由 `pillBatchOverflowFuzz` 的源码判据守
  —— 本目录执行不到 Vue 模板。
- **F79 只覆盖敌人侧真实技能**：玩家侧 34 式主修功法本来就不带 `effect`
  （数据面已由 `combatSkillHitFuzz` 钉住），故没有「玩家技能被闪避」的输入空间。
- **B73 / B74 / B75 的视图与 store 接线**：本目录只驱动 store 的 sanitize / claim /
  claimEquip 与 core 纯函数；界面 `:key`、任务卡进度、悬赏面板点选弹窗分别由
  `apprenticeRealmFuzz` / `bountyEquipFuzz` / `apprentice.spec` 与 `bounty.spec` 守。

## 第三十九批：反例搜猎（第二十九组：战斗状态机）

第二十九组把战斗状态机拉到 **100,000 场**随机搜猎，再在**可达数据域**留一份 3,000 场的
常驻判据。与前一组（CM，形式化）的分工：CM 是受控域上的闭式与逐格证明（`src/core/formal/`），
本组是不可控域上的随机采样与宽域对抗（`src/core/fuzz/`），两边判据文件不同，这里只登记
反例、边界与口径。

| 口径 | 既有判据 | 本组补的 |
| --- | --- | --- |
| 规模 | `formal/combatStateLaws` 864 场受控档；`combatStatusFuzz` 300 场 | 宽域 100,000 场（临时探针）+ 可达域 3,000 场（常驻） |
| 命中数 | 只对账闪避/会心/反击/连击/法宝/震慑六类行数 | `hitsLanded` ↔ 该侧带 `dmg` 的战报行（逐场相等） |
| 事件行同源 | B19 只问「效果有没有落字」 | 任一侧掉血必须由**同一行写出的伤害**解释，且掉血量不得超过它 |
| perRounds | 只验字段存在与 `procs` 计数 | `procs = floor(rounds/interval)`、`factor = 1 + growth×procs` 可从回合数复算 |
| 快照纯度 | 无 | 同输入连打两次逐值相同；无 rules 时的快照别名（B78） |
| 护盾上限 | CB5 只扫固定开场盾 × 8 种子 | 500 组随机 cap × 随机开场盾 × 随机敌档（含 cap=0） |
| 治疗上限 | CB6 固定木桩 | 3,000 场随机构筑下 `healed ≤ 初始缺失 + taken`（含 healMult / 溢疗 / 枯泽回春） |

### 输入空间

宽域（临时探针，交付前已删除）：

```text
玩家  power ∈ {0.2,0.5,1,2,5,10,30} × 23 个战斗词条随机（density 0.4，含负值）
     × 0..3 个技能（mult 0.5..3、rate 0..1、effect ∈ {无,pierce,multi,stun,drain,shield,bleed}）
     × 4 组合技 × 铁壁 25% × 0..2 件真实法宝（等级 0..9）
敌人  140 种 × tier 1..32 × 危地 0.5..2.5 × 合成词条（density 0.25）× 35% 挂法宝
规则  maxRounds ∈ 9 档 / startHp ∈ 6 档 / cap ∈ 6 档 / atk 0.5..1.5 / enemyHp 0.5..2.5
     × heal 0.3..2 × 15% playerExtraMods × 15% enemyExtraMods × 40% perRounds
种子  5 个生成器种子 × 20,000 场 = 100,000 场（固定 mulberry32）
```

可达域（常驻 `src/core/fuzz/combatStateMachineFuzz.spec.ts`）：

```text
玩家  三维与敌人层级同量级：tier 先掷，power = powerScale(tier) × {0.3,0.6,1,2,5}
     （区域按境界设门槛，真实玩家不会以 t1 三维打 t32 的敌人；不同量级会把 double
     的 ulp 当成数值矛盾 —— 首版正是这么撞出来的，按 ulp 的相对误差放宽后归零）
     × 23 个词条（按数据能堆到的量级取上界：闪避 ≤0.9、震慑 ≤0.5、连击 ≤0.9…）
     × 主修技能 mult 1.4..2.6 / rate 0.19..0.29（数据里没有 effect，见 F79 的数据面）
     × 4 组合技 × 铁壁 25% × 0..2 件真实法宝
敌人  140 种（真实 def.mods）× tier 1..32 × 危地 0.5..2.5
     × enemyExtraMods 只取 data/endgame·secretRealms·pacts·mutators 里真实出现过的 17 种形状
     （其中没有任何一种给敌人 stunRate 或法宝 —— 这两样是宽域里才有的形状）
规则  maxRounds ∈ {1,2,3,5,8,12,20,30,50} / startHp ∈ 数据五档 ∪ {1}
     / cap ∈ {0,0.25,0.5,0.75,1} / atk 0.8..1.4 / enemyHp 0.8..1.7 / heal 0.6..1.0
     × 40% perRounds（interval 2..6）
样本  固定种子 0x260121，3,000 场
```

覆盖（防空转下限，超出即绿）：

```text
战报 35,803 行；有阵亡 2,244 场；铁壁保命 495 次；perRounds 1,161 场；Boss 变阵 966 场
护盾吸收 1,126 场；玄罡 762 场；锋连诀 724 场；治疗 1,676 场
闪避 2,860 次；反击 1,016 次；连击 1,622 次；震慑跳过 1,005 次
护盾专项 500 场（402 场有吸收）；伤害同源专项 400 场（6,611 次扣血对账）
```

### 发现列表

| 编号 | 类型 | 可达性 | 现状 |
| --- | --- | --- | --- |
| B77 | 敌方在**自己的连击追打里**被玩家玄罡反震打死之后，连击追打之后、震慑判定之前没有再看一眼「出手方是不是已经死了」，它的震慑仍落在玩家身上 | **不可达**：最小形状要求敌方 `stunRate > 0`，而 `data/enemies.ts` 与全部 `enemyExtraMods` 来源都没有敌方震慑 | **已修**：连击追打之后补 `isZero(attacker.hp)` 死亡门；B77 回归断言 0 血敌方之后无敌方行 |
| B78 | `resolveCombat` 不传 `rules` 时两侧快照被**别名**使用：铁壁被消耗；Boss 相位的 `modChanges/skillChanges` 会写回调用方的敌人快照 | 敌人侧不可达（无产品调用方以无 rules 复用相位敌人）；玩家铁壁侧经由 B79 可达 | **已修**：解算器无条件浅拷贝顶层 + mods；B78 fuzz 回归守入参不被改写 |
| B79 | `measureResilience` 的 60 次采样共用一份快照、且不传 rules：铁壁只保第一场，后 59 场没有它；同页 `playerMatchups` 已为同一件事逐场浅克隆 | **可达**（`BuildView.vue:563`），但可见度极低：可达构筑下 `normal` 恒 1.0 | **已修**：`winRate` 每场 `{...snap}/{...foe}` 浅克隆，与 `playerMatchup` 同口径；`resilience.spec` 守入参不被改写 |
| 边界 | GNum 在极大气血（>1e15）下做「扣几十点再治疗」有约 1e-13 相对误差，`healed` 可比 `taken` 多零点几 | — | 不是缺陷；判据按相对精度 |
| 边界 | `formatGN` 的量化：100..999 取整、1000+ 向下取整、上万按 3 位小数的单位 | — | 不是缺陷；伤害反解按 `1.01 + 0.0006×d` 的容差 |

**B77/B78/B79 均已修。** 三条都先以宽域/不可达形状登记，后按「同口径死亡门 / 解算器
纯函数 / 每场浅克隆」分别补上；可达域与正常构筑的行为不变，回归留在 `combatStateMachineFuzz`。

### 最小复现（逐条）

B77（`combatStateMachineFuzz.spec.ts` 的「边界登记」组；玩家 100 血 / 开场盾 100 /
玄罡反震，敌人 30 血 / 连击率 1 / 震慑率 1 / 先手，`rng ≡ 0.5`、默认 rules）：

```text
e atk  «【靶子】祭出追击,击中你。»             ehp 0.4
p proc «你罡盾硬撼,碎光化作反震之力!»           ehp 0.4
p atk  «你祭出玄罡反震,击中【靶子】。» dmg 18    ehp 0        ← 敌方阵亡
e proc «你被震得气血翻涌,一时难以动弹!»         ehp 0        ← 0 血敌方仍出手
sys    «【靶子】轰然倒地…此战,你胜了。»
```

期望：敌方 0 血之后不再有任何敌方行（F58 纪律）。已修：连击追打之后、震慑之前补
`if (isZero(attacker.hp)) return true;`；本组断言 0 血敌方之后无敌方行。
判定性：移除这一行后本组 B77 立刻红（见下「故障注入」）。

B78（同组第二条）：`p.ironwallBrace=true`、敌方一击 1000 于 100 血玩家 → 第一场留下
「铁壁共鸣」行后 `p.ironwallBrace === false`；同一份快照再打一场，战报里不再有
「铁壁共鸣」。期望：解算器不改变入参；实际：`core/combat.ts:175-189` 在
`rules === undefined` 时把入参原样当工作副本用。可达路径只有 `core/resilience.ts:31-40`（见 B79）。

宽域证据：3,000 组「同一份快照连打两次（不传 rules）」里 61 组结果不同，其中 59 组是
Boss 相位 `modChanges` 被写回（下一次开局就带着上一场的相位词条）；带 rules 的 4,000 组
对照为 0 差异。

B79（同组第三条）：固定夹具（反震流词条 + 主修倍率 0.35 只为放大）下：

```text
measureResilience(snap, 60).normal   0.9667
每场浅克隆后再打 60 场的参照胜率      0.9833
调用方传入的 snap.ironwallBrace      true → false（被采样过程消耗）
```

把夹具的主修倍率抬到数据最小值 1.4 时两口径都是 1.0000（`normal` 看不出偏差，故可见度极低）；
若按 `playerMatchup.ts:31-35` 的同一口径修，B78/B79 两条判据会同时红 —— 这是有意的。

### 误报排除（宽域 100,000 场里的其余差异）

- **法宝行（宽域 5 组）**：敌方震慑法宝被玩家「净念」挡下时，法宝出手那一下没有自己的行，
  只有受方的「灵光一照」行 —— 两处遥测（`artifactProcs` 各 +1）却只有一行。产品里
  **敌人快照从不带法宝**（`makeEnemySnap` / `worldFoeSnap` / 秘境快照都不给），故不可达；
  常驻判据只在可达域计数。
- **连击行（宽域 1,569 组，本组自己的判据写窄）**：被闪避的追击行文案是「施展追击」，
  而 `combatFuzz.spec.ts:241-243` 只匹配「祭出追击」。本组按「追击」+「剑势连绵——锋连诀」
  两种字样计数，宽域复跑后这类差异归零。既有判据这处匹配写窄了，但其 500 场里没有踩到
  （连击 × 闪避的交集），故不改旧 spec，只在本组用正确口径。
- **先手 1 ulp（宽域 2 组）**：`1 + (0.17 + (−0.07))` 与 `(1 + 0.17) − 0.07` 差 1 ulp。
  `modOf` 的和先在 `mods` 上算完再乘，判据按同一次序复算后归零 —— 不是缺陷。
- **治疗 > 承伤（宽域 2 组）**：极大气血下的 GNum 精度，见上表边界。
- **伤害行对不上（宽域 162 组）**：全部是 `formatGN` 的量化误差，按量化上界放宽容差后归零；
  常驻专项 6,611 次扣血对账全过。

### 故障注入（确认判别力）

三次都临时改 `src/core/combat.ts`，跑本组后恢复；`diff -q` 与备份逐字节一致。

| 注入的旧行为 | 跑哪条 | 当场结果（节选） |
| --- | --- | --- |
| 删掉 `:486` 的反击后死亡门（F58 已修的那一道） | 3,000 场可达扫描 | 立刻红：`#565 … 玩家 0 血后第 18 行仍是己方行「【霜狼】被震得气血翻涌…」`；`#1816 … 「你锋芒未敛,剑势连绵——锋连诀!」` 等 5 组 |
| 在连击之后、震慑之前**补** `if (isZero(attacker.hp)) return true;` | B77 | 红：`0 血敌方之后不再有敌方行 —— 守卫已补，请把 B77 改为期望值` |
| 把 `pEff/eEff` 改成无条件 `{...snap}`（含 mods/skills 浅拷贝） | B78 + B79 | 两条同时红：铁壁不再被消耗、`measureResilience` 报告与逐场重置一致 |

### 运行与范围

```text
bun run test -- src/core/fuzz                                   Test Files 72 passed / Tests 627 passed（33.6s）
bun run test -- <11 个相关既有 spec>                              Test Files 11 passed / Tests 89 passed
bun run test -- src/core/fuzz/combatStateMachineFuzz.spec.ts     Tests 6 passed
bun run type-check                                               exit=0
```

本组只新增 `src/core/fuzz/combatStateMachineFuzz.spec.ts` 一个文件并更新
`property-tests.md` / `invariants.md`；未改产品源码、既有 spec、`package.json` /
`vite.config.ts`；临时探针（`__probeCombat26` / `__probeDebug26` / `__probeResilience26`）
已删除；未提交 git。

```text
git status --short  本任务只有 1 个新 spec 与两页登记；工作区里并行的
                    src/core/formal/combatMachineLaws.spec.ts 与 invariants.md 改动属于
                    「形式化：战斗状态机」任务
```

## 第四十批：反例搜猎（第三十组：天时 / 灵兽 / 炉府）

Lead 给的三组候选里，前两组（天时/渡劫/宿慧、灵兽天赋）与第三组的「法宝祭炼/洞府建筑/丹药丹方」
都已有若干固定样例判据；本批补的是它们**没有随机组合问过**的三段，输入空间与「与既有判据的分工」
写在三个新 spec 的文件头：

```text
src/core/fuzz/weatherTribulationCycleFuzz.spec.ts   天时 × 渡劫 × 宿慧
src/core/fuzz/petTalentStatFuzz.spec.ts             灵兽 × 转世天赋
src/core/fuzz/forgeBuildingPillAccountFuzz.spec.ts  装备连强 / 法宝下一重 / 洞府连升 / 丹炉连炼
```

### 输入空间

```text
天时     major 0..20 × 游戏日 {0,1,2,3,7,30,200} × 日内偏移 {0,1,43200,86399}
劫型     major 0..20 × 全部 18 条天时 id（人间 9 + 仙界/神界/混沌海 9）
宿慧     阶段 0..4 × 灵材认知 {0,0.5,1,2,3} 的随机表 × 全带/按阶补认
灵兽     44 只 × 兽园等级 {0,3,8} × beastPct {无, +30%}
天赋     34 项逐项 × 随机 0..5 项叠加 × 任意已拥有子集 × 境界 2..20 × 通感 0/1
装备     9 品质 × 层级 1..32 × 等级 0..4 × 炼器台 0..7 × 巧匠 0/1 × 余额
法宝     49 件 × 0..9 重
建筑     7 座 × major {0,1,2,5,20} × 洞府 0..4 × 步数 1..8 × 余额
丹炉     77 张有方丹方 × 灵草成本的 0.5~5.5 倍 × 灵石 0/充裕 × 固定种子
```

### 发现列表

| 编号 | 类型 | 现状 |
| --- | --- | --- |
| B80 | `stageAt(NaN)` 落第 0 阶，而 `nextStageAfter(NaN)` 返回 null（读作「已至顶阶」） | **已修（收尾轮）**：非有限宿慧先折成第 0 阶，两个阶段函数同一套保守口径（`nextStageAfter` 给第 1 阶）；产品本就不可达，修的是纯函数契约 |
| B81 | 末境（major = MAX_MAJOR）且小境满时，`tribulationTargetMajor` 仍返回 MAX_MAJOR+1，`currentTribulationPlan` 会按不存在的下一境算出计划（天时取混沌池、波次封顶） | **已修（收尾轮）**：目标境夹回 `MAX_MAJOR`，末境大关退化为「打本境的劫」；`atMaxRealm` 仍是界面唯一的到顶判断 |
| B82 | `player.setPet` 不校验拥有性，`sanitize()` 才清幽灵 id | **已修（收尾轮）**：与 sanitize 共用 `petOwnedState`，未拥有 / 未知 id 拒绝并返回原因，收录表缺栏的极老档放行；事件先 `collect("pet")` 再 `setPet` 由回归守住 |
| B83 | `planEquipmentUpgradeAll` 在 0 级时仍报 `ended: "broke"`，而 `upgradeEquipmentAll` 的返回值把 0 级归成 `"unchanged"`（末因只经 toast 说） | **已修（收尾轮）**：一步都走不了时预演改报 `"unchanged"`，与真按同一末因；`"broke"` 只描述「走了几档之后料尽」 |

没有找到可达的真缺陷。收尾轮把登记表里的四条（B80–B83）当**契约缺口**收掉：产品路径
仍不可达，但两处说法不再一低一高（口径与回归见下）。三组里各有一处**看起来像缺陷、
实际不是**的对照，记录在此避免下一个人重复：

```text
灵兽 / 天赋的 critRate 增量比词条少     软阈值（SOFT_CAPS.critRate 0.75，diminish 0.5）
                                       与递减键（DIMINISH_KEYS 按来源排队打折）共同摊回；
                                       故判据对这两类只要求「>0 且不超过原值」
装备连强的余额比计划多 12 尘 / 24 石     track("upgrades") 顺带结算成就 / 主线 / 日课；
                                       夹具先用 settleRewards + 预推进计数领掉一次性赏，
                                       再摆余额（与 salvage.spec 的 warmup 同纪律）
洞府连升的余额多出 1.6e9 石              同上；洞府侧的赏格在测试夹具里 0 级洞府仍会触发，
                                       故只核「预演 = 真按」与「不欠账」，不核绝对余额
```

### 最小复现（逐条）

**B80**（纯函数，无 store）：

```text
const { stageAt, nextStageAfter } = await import("@/data/samsara");
stageAt(Number.NaN).index      // 0（初入轮回）
nextStageAfter(Number.NaN)     // null（按「已至顶阶」读）
```

期望（如果把它当可达输入）：两者对同一输入的阶段判断应一致；实际一低一高。整档修形后
`totalInsight()` 恒为有限数，故只登记。

**修复后（收尾轮）**：`stageAt` / `nextStageAfter` 共用一个 `finiteInsight` 守卫 ——
NaN 与 ±Infinity 一律折成第 0 阶，`nextStageAfter` 因此返回第 1 阶（阈值 90）。

**B81**（真 store 之外的纯输入，`TribulationPlayer` 由测试直接构造）：

```text
{ major: 20, sub: 9, isMajorStep: true, finalStats: { defense: gn(1e6), maxHp: gn(1e7), mods: {} }, linggen: null }
→ tribulationTargetMajor = 21
→ currentTribulationPlan 不抛错，按 m21 / 混沌天时 / tribulationWaves(21)=12 给出计划
产品侧：BreakthroughCard 的 tribPlan 与 TribulationPanel 都由 atMaxRealm 拦住。
```

**修复后（收尾轮）**：`tribulationTargetMajor` = 20（夹回 `MAX_MAJOR`），
`currentTribulationPlan` 的劫型 = `rollTribulation(20)`；产品侧仍是 `atMaxRealm` 拦截。

**B82**：

```text
干净 pinia → player.setPet("pet_jinwu")（collections.pet 仍为空）
→ player.petId === "pet_jinwu"；player.sanitize() → null
```

**修复后（收尾轮）**：`setPet` 直接返回拒绝原因，`petId` 仍为 null；先
`quests.collect("pet", id, moment)` 再 `setPet(id)` 则放行（事件发放的既有顺序）。

**B83**：

```text
装备 0 级、余额 0 → planEquipmentUpgradeAll("e") = { count: 0, ended: "broke" }
→ upgradeEquipmentAll("e") = { count: 0, ended: "unchanged" }，toast 说「强化不成 · 尚差 …」
```

**修复后（收尾轮）**：计划也报 `{ count: 0, ended: "unchanged" }`，两侧同一末因。

### 故障注入（证明判据有判别力）

每次注入后只跑对应 spec，随后用备份原样恢复；四个产品文件在注入前后 `git diff` 均为空。

| 注入 | 改法 | 失败读数 |
| --- | --- | --- |
| 天时预告取错池 | `core/weather.ts` 的 `upcomingWeather` 把 `contextOf(major)` 改成 `contextOf(0)` | `m9 d0+0: 预告第一天 lingyu ≠ 今日 xianyu`（2,016 处分叉） |
| 补认预告 ≠ 实得 | `core/samsaraService.ts` 的 `carryLore` 把 `advanceLore(m.id, 1)` 改成 `2` | `stage=4 all=false: 预告 13 味，实补 14 味` |
| 连强预演不扣石 | `core/forge.ts` 的 `planEquipmentUpgradeAll` 去掉 `|| !gte(stoneLeft, c.stone)` | `#0: 预演 9 级，真按 0`（483 处分叉） |
| 灵兽园倍率丢失 | `stores/player.ts` 的 `petMods` 删掉 `* dongfu.beastMult` | `青羽灵狐 兽园 3:explorationSpeed 增量 0.1 ≠ 词条 0.13` |

#### 收尾轮故障注入（B80–B83）

四条都以「整份产品文件回退到修复前」的方式注入，跑对应 spec 后立即恢复；
注入前后 `git diff` 只含本轮本来就要提交的改动（无残留）。

| 注入 | 改法 | 失败读数 |
| --- | --- | --- |
| B80 守卫回退 | `data/samsara.ts` 回退到无 `finiteInsight` 的版本 | `NaN 的下一阶不是第 1 阶: expected undefined to be 1`（2 条红） |
| B81 夹取回退 | `core/tribulationDecision.ts` 回退到 `tribulationTargetMajor` 不夹 `MAX_MAJOR` | `目标境越出了境界表: expected 21 to be 20`；末境计划劫型 `counterflow ≠ heavyrush`（3 条红） |
| B82 守卫回退 | `stores/player.ts` 回退到 `setPet` 只直写槽位 | `未拥有的灵兽没有被拒 —— 又是直写槽位: expected undefined to be truthy`（2 条红） |
| B83 末因回退 | `core/forge.ts` 回退到 `count === 0` 仍报 `"broke"` | `预演把「一步都走不了」报成了料尽: expected 'broke' to be 'unchanged'`；240 组里 230 组零级末因分叉（2 条红） |

### 运行与范围

```text
bun run test -- src/core/fuzz/weatherTribulationCycleFuzz.spec.ts \
  src/core/fuzz/petTalentStatFuzz.spec.ts \
  src/core/fuzz/forgeBuildingPillAccountFuzz.spec.ts     全绿
bun run test -- src/core/fuzz                             77 个文件全绿（复跑 28.1s，含本批 3 个）
bun run type-check                                        00:09 exit=0；00:12 复跑被并行任务的
                                                          `src/core/fatePreview.spec.ts:222` 挡住
                                                          （TS18048，新增行，非本批文件）
vue-tsc --noEmit -p <临时 scoped tsconfig，仅 3 个新 spec>  exit=0（随后删除临时配置）
bunx vp lint <3 个新 spec>                                0 warning / 0 error
bunx vp fmt --check <3 个新 spec>                         All matched files use the correct format
bunx rumdl check <2 份文档>                               Success: No issues found
bun scripts/docs-check.mjs                                exit=1，仅 README/development 的 spec 总数
                                                          1118→1121、1038→1041（本批 3 个新 spec；
                                                          按本页既有约定由 Lead 收口时一并更新）
```

本批只新增三个 `src/core/fuzz/*.spec.ts` 并更新本页与 `invariants.md`；未改产品源码、
既有 spec、`package.json` / `vite.config.ts`；未提交 git。工作区里
`docs/verification/copy-vs-settlement.md` 的 `M` 是并行任务的改动，不属于本交付。

#### 收尾轮 · 运行与范围（B80–B83）

```text
bun run test -- <21 个相关 spec>         21 文件 / 525 条全绿（5.87s）
bun run test（全量）                     1121 文件 / 8459 条全绿（79.14s，exit=0）
bun run type-check                       exit=0
bunx vp lint <19 个改动文件>             0 warning / 0 error
bunx vp lint（全仓）                     12 warning / 0 error —— 全在未触碰的文件里（HEAD 既有）
bunx vp fmt --check src docs             All matched files use the correct format
bunx rumdl check <2 份文档>              Success: No issues found
bun scripts/docs-check.mjs               exit=0
```

四条注入均在修复前红、修复后绿（读数见上表）；恢复后 `git diff` 只有本轮改动。
未改 `package.json` / `vite.config.ts`，未提交 git。

## 第四十一批：B77 / B80–B83 属性化

这一批不搜新反例，把第三十九、四十批已修的五条边界从固定样例 / 现状断言转成
**种子化属性**：随机输入 + 固定种子 + shrink，断言统一写成
`expect(() => assertProperty(...)).not.toThrow()`。产品源码、旧 spec、
`package.json`、`vite.config.ts` 均未改动；fuzz 侧的定向回归仍留在
`src/core/fuzz/`，两边分工见下。

五条边界的修复分别是 `7e3ea169`（B77）与 `e7959f58`（B80–B83）。旧实现红点用
**修复前的独立 git worktree** 验证（不临时改共享工作区的产品文件）：在
`125d497f`（两次修复的共同父提交）上复制这 5 个 spec 全部跑红，回到 HEAD
全部跑绿；读数见下「旧实现红点」。

### 属性清单与编号

| 编号 | 属性文件 | 覆盖的性质（旧实现红点） |
| --- | --- | --- |
| B77-① | `src/core/property/combatPursuitDeathGateResidual.spec.ts` | 敌方在自己的连击追击里被玩家玄罡反震打死之后，0 血那行之后不再出现任何敌方行；本场必须真的发生连击 + 两记反震（反空转）。**旧实现红**：0 血之后多一行「你被震得气血翻涌」 |
| B77-② | 同上 | 同一形状的玩家侧镜像：玩家在自己的追击里被敌方玄罡震死之后，不再出现玩家行。**旧实现红**：0 血之后多一行「【罡盾靶子】被震得气血翻涌」 |
| B80 | `src/core/property/samsaraStageNonFiniteResidual.spec.ts` | NaN / ±Infinity 折第 0 阶且 `nextStageAfter` 给第 1 阶；有限宿慧上两个函数仍与阶表逐项一致（最高不超过门槛的阶 / 严格大于宿慧的下一阶 / 顶阶 null / 同级单调）。**旧实现红**：`nextStageAfter(Infinity)` 被读成「已至顶阶」返回 null |
| B81 | `src/core/property/tribulationTopTargetResidual.spec.ts` | 目标境恒在 `0..MAX_MAJOR`（末境大关不越界）；计划劫型必须等于「同一天时 + 夹后目标境」的 `rollTribulation(target)`；期望渡过率落在声明的 `[0.25, 0.95]`，四维准备度与决策档在合法域。**旧实现红**：末境大关目标境 21 |
| B82 | `src/core/property/petSetOwnershipResidual.spec.ts` | `setPet` 的六种拥有凭据形状：已收录 / 未收录 / `pet` 缺键 / `pet` 非数组 / 整栏非对象 / 整栏缺失；接受 ⇔ 已知灵兽且（已收录或极老缺栏）；接受返回 null + 入册，拒绝返回原因 + 槽位与灵兽册不动；`sanitize()` 与 `setPet` 同口径；暂别永远放行且不除名。**旧实现红**：未拥有照写槽位、接受时返回 undefined |
| B83-① | `src/core/property/forgeUpgradeEndReasonResidual.spec.ts` | 任意（9 品质 × 层级 1..32 × 0..12 级 × 炼器台 0..7 × 余额）下预演 = 真按：步数 / 尘 / 石 / 末因 / 等级增量 / `invested` / 余额增量逐字段相等，预演只读；`max` / `broke` / `unchanged` 三种末因按「先问有没有发生」派生。**旧实现红**：零余额时预演报 broke、真按报 unchanged |
| B83-② | 同上 | 零余额专项：任意品质 / 层级 / 等级 / 炼器台下，一步都走不了时预演与真按都报 unchanged，且余额一分不动。**旧实现红**：预演报 broke |

### 输入空间与收缩

```text
B77-①/②  追击方攻击 20~120 × 反震方攻击 20~120 × hpScale 3.04~3.08 × 战斗种子；
          固定形状：追击方 comboRate/stunRate = 1（critRate 抵消 CRIT_BASE，
          收掉与 B77 无关的会心支路），反震方 shieldOnStart = 1 + comboArt = xuangang。
          两侧镜像各 24 组。hpScale 落在 (2.97, 3.24)：第一记反震（含会心）绝不提前
          打死追击方，两记反震最少 3.24 倍必定打死；护盾 ≥1.52 倍追击方攻击，
          普攻 + 追击都能被吸收，第二记反震因此必然触发。
B80       NaN / ±Infinity（45%）× 阶表门槛 ±{0,0.5,1}（30%）× -500..5000 随机整数（25%），
          80 组；非有限与门槛两侧都走到。
B81       50% 末境 + 50% 0..MAX_MAJOR-1 × 小境 0..SUB_LEVELS-1 × 大关随机
          × 随机 totalPlaySec（跨游戏日与四个界域）× 随机三维 / 天劫抗性 / 气血词条，48 组。
B82       44 只灵兽 × 10% 未知 id × 六种拥有凭据形状，60 组（真 pinia 的 player/quests store）。
B83       9 品质 × 层级 1..32 × 0..12 级 × 炼器台 0..7 × 余额三档（25% 零 /
          40% 充裕 / 其余随机），① 48 组、② 36 组（真 store；夹具先 track + settleRewards
          领掉一次性赏，余额增量才与本次强化同账）。
收缩       数值字段各自向「更小的攻击 / 阶表门槛 / 末境大关 / 第一只灵兽 + 未收录 /
          0 级 + 零余额」走；失败信息统一带种子、原始反例与最小反例（见
          `src/test/propertyHarness.ts`）。
```

### 与既有判据、fuzz 的分工

```text
B77  combatDeathTerminalResidual.spec（F58）守「反击打死出手方之后」的死亡门；
     本批守它旁边漏掉的一处：追击里被玄罡反震打死之后的震慑，且两侧镜像都测。
     fuzz/combatStateMachineFuzz 的 B77 回归只跑一个定向最小形状；属性侧换随机
     攻击 / 气血比 / 种子，证明「0 血之后该侧不再行动」在整段形状上成立。
B80  samsara.spec 的固定断言（B80 收尾时新增）守同一条契约；属性侧补非有限
     哨兵与门槛两侧的整段输入。
B81  tribTargetMajorSingleSource.spec 守「目标境只有一处来源」；本批守「来源本身
     不越界」，并核计划劫型确实按夹后目标境派生（只夹目标境、天时仍取旧境会红）。
B82  petTalentStatFuzz 的 B82 回归是一个定向夹具；属性侧把六种凭据形状 × 44 只
     灵兽 × 未知 id 都扫过一遍，补的是「任意坏档形状」的域约束。
B83  fuzz/forgeBuildingPillAccountFuzz 的连强对账在 240 组随机品质 / 层级 / 余额上
     跑；本批把它收成属性（含 shrink），并把零余额红点做成第二条专项属性。
```

### 旧实现红点（修复前 worktree 上的读数）

在 `125d497f` 的 detached worktree 里复制 5 个 spec（`node_modules` 软链回主
工作区），只跑这 5 个文件；全部失败，收缩后的最小反例如下。没有临时改动
共享工作区的任何产品文件：

| 属性 | 最小反例 | 失败读数 |
| --- | --- | --- |
| B77-① | `attack=63 reflectAttack=33 hpScale=3.04 seed=3939610209` | `0 血的追击方仍在行动：1 行，首行「你被震得气血翻涌,一时难以动弹!」` |
| B77-② | `attack=114 reflectAttack=32 hpScale=3.04 seed=2437503786` | `0 血的追击方仍在行动：1 行，首行「【罡盾靶子】被震得气血翻涌,一时难以动弹!」` |
| B80 | `insight=+Infinity`（JSON 序列化显示 null） | `非有限宿慧 Infinity 没落回第 0 阶（得到第 4 阶）` |
| B81 | `major=20 isMajorStep=true totalPlaySec=0` | `目标境 21 ≠ 20（major=20，isMajorStep=true）—— 末境越出了境界表` |
| B82 | `petIndex=0 shape=missingKey` | `已拥有的「pet_qilin」唤伴没有返回 null（返回「undefined」）` |
| B83-① | `mortal / tier=1 / level=0 / forge=0 / 零余额` | `一步都走不了时预演末因是「broke」，应为「unchanged」` |
| B83-② | 同上（零余额由专项夹具强制） | `零余额时预演末因「broke」—— 与真按的 unchanged 打架` |

### 运行与范围

```text
bun run test -- src/core/property            Test Files 78 passed
                                             （连续两次：3.69s、2.69s；两次结果一致）
bun run type-check                            exit=0
bunx vp lint <5 个新 spec>                    0 warning / 0 error
bunx vp fmt --check <5 个新 spec>             All matched files use the correct format
旧实现 worktree（125d497f）                   5 文件全红；HEAD 上全绿
bun scripts/docs-check.mjs                   exit=1，仅 README / docs/development.md 的
                                             全局 spec 总数（本批 + 并行任务）；
                                             本任务范围不含这两个文件
```

本批只新增 5 个文件（均在 `src/core/property/`）并更新本页；未改产品源码、旧
spec、`package.json` / `vite.config.ts`，未提交 git。范围核对：

```text
git status --short  本批只有 5 个新 spec（??）与本页（M）；工作区里并行的
                    src/core/formal/*Laws.spec.ts 属于其他任务
```

### 未覆盖项

- **B78 / B79 不在本批候选**：B78（不传 rules 时快照别名）与 B79
  （`measureResilience` 共用一个快照、铁壁只保第一场）仍由
  `combatStateMachineFuzz` / `resilience.spec` 的 fuzz 固定回归守；两者要的
  输入空间与 B77 不同（B78 问入参是否被改写，B79 问 60 次采样是否逐场克隆），
  不塞进本批。
- **B77 的敌方震慑在数据面不可达**：`data/enemies.ts` 与全部
  `enemyExtraMods` 来源都没有敌方 `stunRate`。属性构造的是快照形状，守的是
  `strike()` 的契约；产品可达性仍以 `docs/verification/invariants.md` 的登记
  口径为准，本批不把「不可达形状」写成「玩家会遇到」。
- **B82 只驱动 core 入口**：属性覆盖 `player.setPet` / `player.sanitize` 与
  quests 灵兽册；事件发放「先 collect 再 setPet」的顺序由 `core/eventEngine`、
  `quests.spec` 与 `loot.petLuck.spec` 的既有判据守，`TitlesView` 的按钮渲染
  不在本目录。
- **B81 的视图闸不在属性里**：破境卡与渡劫面板的 `atMaxRealm` 拦截属视图接线，
  由视图 / 门禁判据守；本批只核 core 纯函数与计划同源。
- **B83 的回执文案不在属性里**：toast 与按钮置灰属界面判据；本批只核
  `core/forge` 的预演 / 真按账。
- **全局 spec 总数的文档漂移**：`bun scripts/docs-check.mjs` 的规模数（README /
  `docs/development.md`）会因新增 5 个 spec（以及并行任务的若干 spec）漂移；
  本任务范围只允许改本页，按既有约定由 Lead 收口时一并更新。

## 第四十二批：反例搜猎（第三十一组：持续产出的在线 / 离线等价）

Lead 给的口径是「同一段时长，开着页面与关掉页面两种结果」。上一笔已修镇压物产
在线逐拍恒 0（`yieldWithCarry`，见 `suppressOnlineYield.spec`），但那只守了七条
持续产出线里的一条；「整段只判一次状态」「大 dt 只办一件」这两个同族形状在别的
产线上还有没有，此前没人系统问过。本批新建 **1 个 fuzz spec**：

```text
src/core/fuzz/productionChunkingFuzz.spec.ts
```

### 与既有判据的分工（本批不重抄）

```text
suppressOnlineYield.spec          镇压物产的三条代表样例（9 灵草 / 3 玄铁 / 纯函数）
core/formal/…Laws.spec + SY 组    余数代数、分帧守恒、44 地界并发、速率行取整口径
buildingOfflineFuzz.spec          建筑离线产出 = 0.9 折 × 封顶 的 一次 produce
offlineDeepFuzz.spec              离线 summary 的每个数 = store 真实前后增量
offlineCap / offlineParity        离线封顶、0.9 折与在途状态范围
```

本批补三件事此前没有判据的地方：

```text
① 同一段时长的四种拆法（3600×1s / 60×60s / 12×300s / 1×整段）逐项同量：
   建筑（灵草 6/时、玄铁 2.4/时、悟道 1.5→保底 4/时）、镇压物产（3/5/9/23 每时 ×
   灵草/玄铁/残页/器尘）、修为/灵气/熔真道源；
② 在线整拍（镜像 core/engine.ts:271-310 的产出行）与离线整段（真 settleOffline）
   在每条产线上的对账；
③ 「整段结算把段内状态变化压成一次判断」的三个缺陷：复聚时刻、灵气跨 bank 顶、
   藏经阁钻研余数。
```

### 输入空间

| 维度 | 取值 |
| --- | --- |
| 建筑 | 灵田 {1, 5, 12} 级 × 藏经阁 {1, 3, 6, 12} 级 × 时长 {3600, 21600}s × 拆法 {1s, 60s, 300s, 整段} |
| 镇压 | 按速率取代表地界 3/时（青云山麓·玄铁）、5/时（剑冢·残页）、9/时（黑风林·灵草）、23/时（悟道崖·器尘）× 四资源交叉 + 四地界并发；兴衰固定「繁盛」（80 胜，不随时长换档） |
| 修为/灵气 | 非满级（major 0，灵气在充盈档）× 满级（major 20 / sub 满）× 灵气水位 {0, bank−30min 回复量, bank 满} |
| 离线 | 洞府 {0 级 → 8h, 4 级 → 72h} × 缺席 {1h, 2h, 4h, 8h, 10h, 12h, 72h, 73h} |
| 状态变化 | 复聚 deadline 落在段内（71.5h / 73h）、灵气本段跨 bank 顶、跨「稳定」兴衰档、寿元耗尽、跨游戏日换天 |
| 缺省 | 装备掉落用常 false 随机源排除（它有自己的期望口径判据）；一次性赏格先 settleRewards 领掉 |

### 判据（不变量）

```text
I1 拆法不变：同一段时长，任意拆法的产出逐项与整段相差 ≤1 个单位（小资源）/
   相对 ≤1e-9（灵石、修为、道源）
I2 不恒 0：速率 >0 且时长够长时，每种拆法都必须发出至少 1 份
I3 不重复发：所有拆法的合计相同 —— 没有哪一种拆法多拿一段
I4 离线 = 在线：修为/灵气按真实时长全额；材料按 0.9 折（设计口径）后与在线同量
I5 离线不倒退：段内到状态变化（复聚 deadline）为止的镇压收益不许整段丢
I6 归来状态在域内：离线结算之后 studyFrac ∈ [0,1)，重开时的 sanitize 不截走进度
```

### 发现列表

| 编号 | 类型 | 结论 |
| --- | --- | --- |
| F80 | **真缺陷（已修）** | 妖气复聚 deadline 落在离线段内时，整段镇压收益（灵石/物产/道韵/装备）被抹掉 |
| F81 | **真缺陷（已修）** | 末境灵气溢出：离线只在「开局已存满」时才熔真，段内填满之后几十小时的溢出一枚道源也不产 |
| F82 | **真缺陷（已修）** | 藏经阁离线一次只办「一件」，studyFrac 可到 38，下一次读档被 sanitize 取 `%1` 截掉 |
| B84 | **真缺陷（已修，见第四十三批）** | 「灵气充盈 +15%」在离线按开局水位判一次，在线段内跨过 50% 标称容量后提速 |
| B85 | **真缺陷（已修，见第四十三批）** | 兴衰档位按段末一档算整段（8h 段跨稳定档时离线多给约 3.2 石） |
| B86 | **真缺陷（已修，见第四十三批）** | 寿元耗尽落在段内：在线到点停发，离线整段发完、归来之后才判死 |
| B87 | 设计边界（登记） | 天时按游玩时长推进（DEC-120）：在线段内跨日换天，离线不换 |
| B88 | 设计边界（登记） | `OFFLINE_MIN_SECONDS = 120` 两侧口径跳变（119s 全额 vs 121s 九折 + 封顶） |

### F80：复聚 deadline 落在离线段内，整段镇压收益被抹掉（已修）

`core/suppress.ts` 原先的第一句是 `settleRegionRevivals(now)`（把够钟的地界
解除镇压），**然后**才按 `active` 发收益。在线时 `now` 是 1s 一拍，「这一拍」
被复聚收走可以忽略；而离线整段（`core/offline.ts` 的
`settleSuppressedRegions(capSec)`，最长 72h）里同一个 `now` 是「归来时刻」——
deadline 只要落在缺席段内，段内到点**之前**那几十小时也一并没了。还有第二层：
复聚判定用未封顶的 `now`，收益只算 `capSec`，deadline 落在
`(段起点 + capSec, now]` 时连封顶窗口内本该发的收益也丢掉。

最小复现（真 Pinia，黑风林 9 灵草/时；前置：`suppressedSince = now − 71.5h`，
复聚时刻 = now + 30min）：

```text
在线 3600 × settleSuppressedRegions(1)：灵草 +4、灵石 +357.39（前 30 分钟）
离线 1 × settleSuppressedRegions(3600)：灵草 0、灵石 0，revived = ["heifeng"]
```

放大到 73h 缺席 + 洞府 4 级（cap 72h）：在线同窗口 灵草 702、灵石约 +5.05e4；
离线 summary 灵草 0、灵石 0，只有一行「妖气复聚」note。可达性：任何「镇压后
3 天没上线」的常规挂机（本作自设 72h 节律）；方向为玩家静默吃亏，且与
`core/regionRevival.ts` 文件头「不惩罚挂机」的口径相反。

修复（`a19c6f4d` 之后的本轮改动）：

```text
core/regionRevival.ts  新增 regionReviveAt(regionId)：与 isRegionRevived 同一组输入
                       的「复聚时刻」（touchedAt + REVIVE_AFTER_HOURS）
core/suppress.ts       先快照 active → 每处地界的可结算窗口 end = min(now, 复聚时刻)
                       → 按窗口发灵石/物产/装备；镇守道韵按 deadline 把一段切成
                       若干段、逐段按当时的在镇区数累加；最后才复聚
```

正常档不变：在线未跨 deadline 的拍 `end = now`、窗口就是整拍；离线无段内
deadline 时每处窗口都是整段 —— 两条路的读数逐位不变。唯一的差别在「跨过
deadline 的那一拍」：从「这一拍整拍不发」改成「发到 deadline 为止」（≤1 拍）。

### F81：末境灵气溢出，离线只在「开局已存满」时才熔真（已修）

`stores/apexCultivation.ts` 的 `routeQiGain` 原先要求 `before >= bankCap` 才把
`regen` 入炉。在线逐拍时 `before` 是每拍起点，qi 涨满之后每拍都成立；离线
（`core/offline.ts:258`）只有「开局那一个水位」可判 —— 开局未满就整段不产，
哪怕段内很快就填满了。方向同样是玩家吃亏。

最小复现（末境 major=20/sub 满、`qi = qiBankCapValue − 30min 回复量`、缺席 2h）：

```text
在线 7200 × 1s：道源 7（修为 4 + 填满后 1.5h 的灵气溢出 3）
离线 1 次：道源 4（修为 4，灵气溢出 0）        ← 旧实现
72h 缺席：旧离线 177 vs 修为+灵气闭式期望约 360
```

修复：`routeQiGain` 把入炉量改成 `clamp(before + regen − bankCap, 0, regen)`
（夹上界 `regen` 只为坏档防身）。在线已满时 overflow = regen、远未满时 = 0，
逐位不变；只有「本拍/本段跨过 bank 顶」这一档从 0 变成真实溢出。在线那一侧
也顺带不再丢掉「填满的那一拍」被 `setQi` 钳掉的零头。

### F82：藏经阁离线只办一件，余数越界后被读档截断（已修）

`core/loreService.ts` 的 `studyTick` 原先一次调用最多「喂一张方子」或「翻一张
新方」就 return。在线 1s 一拍时 `studyFrac` 只涨 ~1.7e-4，没问题；离线整段
（`core/offline.ts:274` 一次 `studyTick(effSec)`）一次涨几十份，只办一件就把
余数留在 1 以上。而 `stores/lore.ts:269` 的修形把 `studyFrac` 当 `[0,1)` 的
累加器（`%1`）—— 归来后玩家若在余数排空前重开，整数部分就被截掉。

最小复现（藏经阁 12 级、`recipeLore = {p_jvqisan:0.2}`、major=20）：

```text
4h 缺席：离线 studyFrac = 1.36（在线同段为 0）→ 重开 sanitize 后 0.36（丢 1 点）
72h 缺席：离线 studyFrac = 38.08 → 重开 sanitize 后 0.08（丢 38 点）
        实测归来后 60 拍内把 38.08 喂成 5.09、读懂 31 张 —— 这笔余数本来是能花的
```

修复：把「一拍办一件事」抽成 `studyStepOnce()`，`studyTick` 循环到交不出东西
为止（步数上界 `PILLS.length × 2 + 4`，不随 dt 增长）。在线 1s 拍余数 <0.001，
仍是一步都不办（逐位不变）；大 dt 等价于同长的逐拍，归来 `studyFrac ∈ [0,1)`。

### B84–B88：整段结算把段内状态变化压成一次判断（当时的边界读数）

> **收口记录**：B84/B85/B86 已在「第四十三批」改成回归并修掉；本节保留当时的
> 边界读数与判断过程，作为「为什么先登记、后来为什么又能修」的档案。B87/B88
> 仍是设计边界。

| 编号 | 口径 | 实测读数 / 依据 |
| --- | --- | --- |
| B84 | 灵气充盈的 `cultivationSpeed +15%`（`QI_RICH_BONUS`）只看结算起点水位 | 末境 qi=0 起步 24h：在线道源 58 / 离线 51（离线整段按未充盈的速率） |
| B85 | 兴衰档位（混乱 1.0 / 稳定 1.05 / 繁盛 1.1）按段末一档算整段 | 8h 段跨过 6h 稳定档：离线比在线多 2.98 灵石（约为 0.05%，玩家占便宜） |
| B86 | 寿元耗尽落在段内：在线到点停发，离线整段发完再判死 | 余寿 2 年 + 缺席 10h：在线灵草 60 且已死；离线灵草 270、dead=false |
| B87 | 天时按 `totalPlaySec` 推进；离线不计缺席时长（DEC-120） | 跨日 1h：在线换天、修为与离线不同；离线 `totalPlaySec` 结算前后不变 |
| B88 | `OFFLINE_MIN_SECONDS = 120` 是两条路的分界 | 119s 走 `advance` 全额；121s 走 `settleOffline`（0.9 折 + 封顶）。设计如此，未写判据 |

四条边界的共同形状：整段结算只能取一个速率/一档状态，而在线是逐拍取真值。
修它要么把离线做成逐秒模拟（72h = 25.9 万拍，代价不可接受），要么给每条产线
定义「段内状态时间线」；本批只修了会造成**整段归零/整段丢失**的三条（F80–F82），
其余按设计边界登记。B84/B85 是「离线略占便宜或略吃亏」的连续性偏差，
B86/B87 是设计上就承认的近似（寿元按现实时间走、挂机不换天）。

### 故障注入（证明回归有判别力）

三个修复都在**父版本（本轮的修改回退到 HEAD `a19c6f4d`）**上跑过同一份 spec，
失败读数如下；恢复修复后 18 条全绿。回退用 `git checkout -- <4 个产品文件>`
完成，跑完立刻用备份原样恢复，工作区没有残留的注入改动：

```text
F80 1h 灵草       0 ≠ 4（离线整段 0 / 在线逐拍 4）
F80 73h 灵草      0 ≠ 702（离线整段 0 / 在线同窗口 702）
F80 两 deadline   0 ≠ 4（黑风林 30min、青云 45min：离线整段两处都不发）
F81 2h 道源       在线 7 vs 离线 4
F81 72h 道源      177 vs 修为+灵气闭式期望 ≥359
F82 4h studyFrac  1.36 越出 [0,1)
F82 72h studyFrac 38.08 越出 [0,1)
```

另做两次「同形状的旧实现就地重算」（不读产品源码、只在用例里写父版本公式）：
父版本的逐拍 `floor(perHour × dt/3600 × mult)` 在同一 3600×1s 输入上是 0，而
`yieldWithCarry` 是 9；父版本「开局未满 → 整段不产」在 `before = bank − 1` 时
得 0，而闭式 `max(0, before + regen − bank)` 得正数。故这组判据不是照着现实现写的。

### 运行与范围

```text
bun run test -- src/core/fuzz/productionChunkingFuzz.spec.ts   18 条全绿（约 13s）
bun run test -- src/core/fuzz                                    78 文件 / 689 条全绿（约 30s）
bun run test -- <suppress/offline/lore/藏经阁/经济相关 29 个 spec>  29 文件 / 442 条全绿
bun run test -- src/core/formal                                 40 文件 / 290 条全绿（含任务并行新增的 SY 组）
bun run type-check                                               exit=0
bunx vp lint <4 个产品文件 + 2 个 spec>                           0 error
bunx vp fmt --check <同上>                                        All matched files use the correct format
bunx rumdl check docs/verification/property-tests.md              Success: No issues found
bun run test -- src/core/reportTestDecl.spec.ts \
  src/core/tautologyGuard.spec.ts                                本批 spec 不在两者的红名单里
                                                                 （无无断言用例 / 无恒真 `>= 0`）
bun scripts/docs-check.mjs                                       exit=1，仅 README / development 的
                                                                 spec 总数 1134→1136、1054→1056
                                                                 （本批 + 并行任务的 SY spec）
```

本批改动范围：

```text
M docs/verification/property-tests.md            本批登记（本页）
M src/core/suppress.ts                           F80
M src/core/regionRevival.ts                      F80（regionReviveAt）
M src/stores/apexCultivation.ts                  F81
M src/core/loreService.ts                        F82（studyTick 循环 + studyStepOnce）
M src/core/loreService.spec.ts                   三条旧断言按「一拍一件 → 大 dt 等价逐拍」改写
?? src/core/fuzz/productionChunkingFuzz.spec.ts  本批唯一新 spec
```

`loreService.spec` 的三条改写保留并**加强**了原意，不是降断言：

```text
原「新翻出的方子只是抄下来了」：断言新方恰好停在 0.15 —— 那是「一次只办一件」的
     批处理副作用；现在改为「翻出的方子不是秒通」+「掌握度增量恰为 0.2/h × 时长」。
原「一次心跳只办一件事」：大 dt 一次只办一件正是 F82 的缺陷；现在改为
     「1s 心跳至多一件」+「大 dt 的件数受攒下的钻研量约束」。
原「临近完成的方子吃不下的钻研不蒸发」：原断言盈余留在 studyFrac；现在盈余
     接着翻出下一张方子（`knownRecipeCount + 1`）且资产总量不低于 1.35，
     「不蒸发」的口径从「留在锅里」升级为「被继续花掉」。
```

未并入本页第三批的「历史 Bug 登记表」（它记的是 `src/core/property/` 的属性
覆盖，本批 3 条由 `src/core/fuzz/` 的定向回归守）；探测边界两条：

```text
2/时 · 1.5/时 不是产品实际速率  suppressYield 按 (1 + tier × 0.15) 放大后取整，
                                44 地界实际是 3..23/时；1.5/时 只是藏经阁每级基数，
                                1~3 级被保底抬到 4/时。纯函数域的小速率由 SY-1/SY-2 证。
装备掉落只保证期望            在线逐拍是 n 次 p/3600 的伯努利、离线是
                                floor(0.4h) + 零头一次；均值相同、方差不同，属设计。
                                本批用常 false 随机源把它排除在资源账之外。
重开丢「不足 1 份」的余数       YIELD_CARRY 是内存态（`core/suppress.ts` 的注释已说明），
                                重开最多丢 <1 份/键，是既有口径，不是本批缺陷。
```

`bun scripts/docs-check.mjs` 的全局 spec 总数会因本批新增 1 个 spec 漂移；
按本页既有约定由 Lead 收口时一并更新（本任务范围只允许改本页与 fuzz 目录）。

## 第四十三批：B84/B85/B86 收口（离线整段的状态时间线）

第四十二批把「整段只取一个速率 / 一档状态」的三条连续性偏差登记成 B84–B88。
Lead 的后续口径是：先把**可复现**的两条（B84/B86）修掉，B85 能用分段结算最小修
就修，B87/B88 只有设计口径、继续登记。本批不动 F80–F82 的结论，只把三条边界
变成回归。

### B84 灵气充盈 +15%：离线按开局水位判一次（已修）

`core/offline.ts` 的修炼段原先只有一句
`routeCultGain(mulN(gn(player.cultPerSec), passiveSec))` —— `cultPerSec` 读
`player.finalStats`，而灵气充盈（`QI_RICH_BONUS`，`resources.qi ≥ 50%` 标称容量）
是**看水位**的：在线逐拍在段内跨线后提速，离线只有开局那一刻的水位。

最小复现（末境 major=20 / sub 满、`qi = 0`、缺席 24h、无镇压无历练）：

```text
在线 86400 × 1s：道源 58
离线 1 次：道源 51（整段按开局未充盈速率）
```

修复（`core/offline.ts`）：灵气只涨不落 → 充盈档最多跨一次。按
`secToRich = (qiCap × 50% − qi0) / qiRegenPerSec`（夹到 `[0, passiveSec]`）把这一段
切成两截：前截用开局速率；跨线后先把水位推进到充盈线（只为让 `player.cultPerSec`
读到充盈档），后截用同一份 computed 的充盈速率。速率不另写公式；灵气本身仍在
下面统一入账。

```text
在线 58 / 离线 58（回归断言 |差| ≤1，在线是整数量化）
未跨线（开局已充盈 / 回复速率为 0 / 段短于跨线时间）时只有一截，读数逐位不变
```

残余（同形、不在本批范围，登记在 invariants 第三十三组）：`core/suppress.ts` 的
镇守道韵与 `core/offline.ts` 历练的 `expFromSecs` 仍取那一次调用时的
`player.cultPerSec`；离线那一次调用在灵气入账之后，故按段末水位算整段。

### B85 兴衰档位取段末一档（已修）

`core/suppress.ts` 原先对整段只能说一个 `now`，`deriveProsperity` 便按**归来时刻**
的守土时长取档，再把这一档乘到整个窗口上。在线逐拍第 6 小时才进入稳定，离线会从
第 1 秒起就按稳定档发。

先订正一处旧读数：第四十二批写的「8h 跨稳定档：离线多 2.98 石」，当时的用例
**没有推进假时钟**（`settleSuppressedRegions(1)` 连跑 28,800 次，`now` 一直停在
段首），两路都按同一档算，实测只差 2e-9 石 —— 2.98 不是任何一条路的真实读数。
把时钟推进以后（黑风林 tier 3、649.8 石/时、`suppressedSince = 段首 − 5.9h`、5 胜）：

```text
在线 28800 × 1s（第 361 拍起稳定档）：灵石 5455.080025
离线 1 × 8h（旧：段末稳定档 × 整段）：灵石 5458.319999  → 多 3.24 石
离线 1 × 8h（新：按档位切段）：灵石 5455.071        → 与在线差 1 拍 = 0.009 石
```

修复：`core/worldMemory.ts` 新增 `prosperitySpans(state, startMs, endMs)` —— 用档位表
自己的 `at.hours`（6h / 24h）把窗口切开，每段取段内中点的档位，相邻同档合并；
`core/suppress.ts` 用这段合成一个有效倍率（时间 × 倍率是线性的）。没有跨档时只有
一段，读数与旧口径逐位相同；胜场那一路在结算期间不变，不产生时间上的跨档点。

### B86 寿元耗尽落在段内：离线整段发完再判死（已修）

在线 `advance` 每一拍「先产出 → `addAge` → `checkDeath`」；离线整段只 `addAge`
一次且**从不判死**，寿终之后的时间还在修行。

最小复现（major=3、`age = lifespanMax − 2`、洞府 4 级、灵田 5 级、缺席 10h）：

```text
在线 10s × 3600：灵草 60、已死、age 停在寿限
离线 1 次（旧）：灵草 270、dead=false、age = 寿限 + 8
离线 1 次（新）：灵草 54（= 在线 60 × 设计 0.9 折）、已死、age 停在寿限
```

修复（`core/offline.ts`）：先算 `lifespanSec = (lifespanMax − age) / AGE_YEARS_PER_HOUR`
把可结算窗口截到「油尽灯枯那一刻」（`settleSec = min(dtSec, lifespanSec)`），修为 /
灵气 / 材料 / 钻研 / 镇压 / 历练全部按 `settleSec` 结算；`addAge` 只走到那一刻，按
同一条 `age >= lifespanMax` 判死；归来说一句「寿元在途中走尽」。正常档（余生够长）
`settleSec = dtSec`，读数逐位不变。

**死讯要接住**：`engine.start()` 在离线结算之后会补开往生卷，但「页面挂在后台跨过
寿限」走的是 `tick()` 的 `dt > OFFLINE_MIN_SECONDS` 分支，不经过 `start()`。故
`core/engine.ts` 在该分支补了同一段「已死 + 还没宣布过 → `setDeathDialog(true)`」，
`src/ui/deathExit.spec.ts` 加了一条源码位置判据守它（没有这条补口，顶栏写「陨落」
而全页没有往生入口 —— 正是 design.md 记录过的那次死局）。

### 判据改动

```text
src/core/fuzz/productionChunkingFuzz.spec.ts  B84 改成 24h 在线/离线同量（|差|≤1 道源）
                                              B85 改为推进假时钟的真实对照（|差|<0.1 石）
                                              B86 改为「截到寿尽 + 判死 + 0.9 折材料 + 说明」
                                              B87 仍留作设计边界（describe 拆开）
src/core/offlineCap.spec.ts                   「修为不限时」改判「不到全额以下、不超过充盈档全额」
                                              （精确的段内切分由 B84 回归守）
src/core/offlineScope.spec.ts                 玩家分片合法变动集加 dead（寿尽时才会出现）
src/core/property/offlineTime.spec.ts         「修为按真实时长全额」的下界改为
                                              min(真实时长, 余寿)—— B86 之后寿尽即停
src/ui/deathExit.spec.ts                      新增「后台停摆跨寿限也要补开往生卷」
```

### 故障注入（证明三条回归有判别力）

把三个修复分别回退到 HEAD `7263d7a5` 的旧写法再跑同一份 spec：

```text
B84 道源        旧：在线 58 vs 离线 51（|差| 7 > 1）       → B84 红
B85 灵石        旧：在线 5455.08 vs 离线 5458.32（+3.24）  → B85 红
B86 判死        旧：dead=false（灵草 270、age 寿限+8）      → B86 红
恢复修复后 productionChunkingFuzz 18 条全绿
```

### 仍然登记的两条（B87/B88）

```text
B87 天时按 totalPlaySec 推进（DEC-120）：离线不计缺席时长，段内不换天 —— 设计口径
B88 OFFLINE_MIN_SECONDS = 120 两侧口径跳变（119s 全额 vs 121s 九折 + 封顶）—— 设计口径
```

同形但本批**未修**的残余（都很小，留作后续判断；**已在第四十四批收口**，
读数与回归见那一批）：

```text
镇守道韵 / 历练修为按段末 cultPerSec 算整段   B84 的另一处同形（见上面「残余」）
镇守装备运气按段末任期算整段                    tenureLuck 每满一天 +0.1，离线取归来时刻
```

### 运行与范围

```text
bun run test -- src/core/fuzz/productionChunkingFuzz.spec.ts   18 条全绿（约 14s）
bun run test -- src/core/fuzz                                    78 文件 / 689 条全绿（约 32s）
bun run test -- <offline/suppress/worldMemory/apex 相关 14 个 spec>  14 文件 / 141 条全绿
bun run test -- src/core/formal                                 40 文件 / 290 条全绿
bun run test <全量>                                            1136 文件 / 8532 条全绿（约 67s）
bun run type-check                                               exit=0
bunx vp lint <9 个改动文件>                                      0 warning / 0 error
bunx vp fmt --check <9 个改动文件>                               All matched files use the correct format
```

本批改动范围：

```text
M src/core/offline.ts                           B84 段内切分 + B86 寿尽截断/判死/说明
M src/core/suppress.ts                          B85 用 prosperitySpans 合成有效兴衰倍率
M src/core/worldMemory.ts                       B85 新增 prosperitySpans（档位时间线）
M src/core/engine.ts                            B86 半路归来的判死也要补开往生卷
M src/core/fuzz/productionChunkingFuzz.spec.ts  B84/B85/B86 回归
M src/core/offlineCap.spec.ts                   「修为不限时」断言改口径
M src/core/offlineScope.spec.ts                 合法变动集加 dead
M src/core/property/offlineTime.spec.ts         「修为全额」下界按 min(真实时长, 余寿)
M src/ui/deathExit.spec.ts                      第二个往生入口的判据
M docs/verification/property-tests.md           本页
M docs/verification/invariants.md               第三十三组（TL）
```

未提交 git；故障注入只临时改过 `src/core/offline.ts` / `src/core/suppress.ts`，
跑完即从备份恢复（`git diff` 里只剩正式改动）。

## 第四十四批：TL-6 残余收口（镇守道韵 / 历练修为 / 任期装备运气）

第四十三批在「残余」里登记了三条与 B84 同形的整段读数：`core/suppress.ts` 的镇守道韵
与 `core/offline.ts` 的历练修为都取那一次调用时的 `player.cultPerSec` —— 而离线是在
灵气入账**之后**才走到这两处，于是整段按段末水位算；镇守装备运气 `tenureLuck` 按
归来时刻的任期算整段。本批先逐条复现读数，再最小修；窗口内没有状态切换时读数不变。

### 口径：三个窗口不同，共用同一个跨线时刻

灵气只涨不落，故「灵气充盈 +15%」在整段缺席里最多跨一次。三个消费者的窗口不是同一段：

```text
修炼修为   [0, settleSec]                 按真实缺席全额结算（B84 已修）
镇守道韵   [dtSec − capSec, dtSec]         归来前最后 capSec 秒（受洞府离线上限约束）
历练修为   [0, simSec]                     simSec = min(effSec, remainSec)，session 从缺席起点走
```

跨线时刻 `t_rich = (50% 标称容量 − qi0) / 每秒回复` 三处共用；`core/offline.ts` 把它
抽成 `richFromSec`（不在任一窗口内跨线时为 `+∞`），各窗口用
`lowSecInWindow(from, len) = clamp(t_rich − from, 0, len)` 折出自己的低水位秒数。
于是所有早退都是同一条：**窗口内没有跨线 → 只有一截 → 读数与旧口径逐位相同**。

### TL-6a 镇守道韵：整段按段末水位（已修）

镇守道韵在修为账里只占 `0.08 × 在镇区数 / 时`（修炼是 3600×修速/时），若与修炼修为
混在一个读数里，时间线差会被淹没。故把玩家放在**末境**：修炼修为走大道熔真、不进
`exp`，归来卷轴的 `exp` 增量就只剩镇守道韵 —— 这条读数才有判别力（判据仍走产品路径）。

最小复现（末境 `major = MAX_MAJOR`、`sub = SUB_LEVELS − 1`、黑风林一处镇压、
段首 `qi = 0`，窗口取 2×跨线时刻 = 12,625s）：

```text
在线 12,625 × 1s（逐拍取当拍水位）：exp +18,051,904,639,148.637
离线 1 次（旧：整段按段末水位）：  exp +19,255,263,270,472.42  → 多 6.67%
离线 1 次（新：按 capSec 窗口的时间线切两截）：相对差 4.1e-6（≤1 拍）
```

修复：`settleSuppressedRegions` 新增可选的 `SuppressCultTimeline`（`lowSec` /
`lowRate` / `richRate`），道韵累加时先按复聚 deadline 切、再在每段里按跨线点切；
在线逐拍不传，仍直接读当拍 `player.cultPerSec`，与从前逐位相同。

### TL-6b 离线历练修为：整批胜场按段末速率（已修）

每一场战斗在在线是「当时那一刻的 `cultPerSec`」，离线整段原先只读一次段末速率。
胜场在窗口内均匀（每 `EXPLORE_BATTLE_INTERVAL` 秒一场，离线本就按期望整段结算），
故按跨线时刻把胜场分成两截，各截用自己的速率与自己的层上限：

```text
修为 = expFromSecs(wins_low × BATTLE_EXP_SECS × 倍率, rate_low,  cap × wins_low)
     + expFromSecs(wins_high × BATTLE_EXP_SECS × 倍率, rate_rich, cap × wins_high)
```

确定性夹具（`offlineModeReward.spec` 的 rng / 胜率已钉死）6 分钟、`qi = 0` 起步与
「开局已满」两次结算相减 —— 事件与首领修为在两次里相同，差量只剩普通战：

```text
时间线期望 30,591.7649
旧实现（整段段末速率）31,366.8326  → 多 2.53%
新实现与期望相对差 < 1e-6
```

### TL-6c 镇守装备运气：整段按归来时刻的任期（已修）

任期每满一天 +0.1（封顶 +0.8）。8h 窗口在正中间跨过第 1 个整日时：

```text
旧：整段用归来档 +0.1 → floor(0.4 × 8) + chance(0.2) = 3 件
新：两段各 4h、各用自己的档位 → 每段 floor(1.6) + chance(0.6) = 2 件，合计 4 件
未跨日窗口：只有一段，仍 3 件（与旧口径逐位相同）
复聚窗口截到 deadline：跨日之后不再按「归来时」的档位补发
```

修复：`core/suppress.ts` 新增 `suppressionTenureSpans(since, start, end)` —— 把窗口按
`suppressedSince + k × 24h` 切开，每段 `hours` 与 `luck` 各取段内值；装备循环按段
算期望件数、用该段档位生成。窗口不跨日时只有一段，随机流与旧实现完全一致。

### 正常档不变（HEAD ↔ 新实现的确定性对账）

同一份脚本（`Math.random` 在 import 之前钉成固定序列）分别对 HEAD 与修复后源码各跑
一次，四组场景的 JSON **逐位相等**：

```text
A1 无镇压/无历练、开局已充盈 6h        exp / 灵气 / 材料 / 寿元全等
A2 无镇压/无历练、qi=0 跨线 6h        exp / 灵气 / 寿元全等（B84 的切分未动）
B  镇压直调 8h、无跨日无跨线（注入定值随机源）  灵石/道韵/装备清单/物产/复聚全等
C  离线历练 2h、开局已充盈            场次/胜负/事件/首领/修为/材料/装备清单全等
D  8h 跨日任期（本次目标样例）        旧 3 件 → 新 4 件（唯一变化的组）
```

### 判据改动

```text
src/core/fuzz/productionChunkingFuzz.spec.ts  TL-6a：末境 12,625s 在线逐拍 vs 离线整段（相对 1e-3）
src/core/offlineModeReward.spec.ts            TL-6b：qi=0 vs 开局已满的差量法，消掉事件/首领修为（相对 1e-6）
src/core/suppress.spec.ts                     TL-6c：任期时间线纯函数（跨日/不跨日/封顶/NaN）
                                              + 8h 跨日窗口 4 件 vs 不跨日 3 件
                                              + 源码层「每段用自己的 luck」
```

### 故障注入（证明三条回归有判别力）

```text
TL-6a 道韵        旧：在线 18,051,904,639,148.637 vs 离线 19,255,263,270,472.42（+6.67%）→ 红
TL-6b 历练修为    旧：时间线期望 30,591.7649 vs 产品 31,366.8326（+2.53%）→ 红
TL-6c 任期运气    旧：8h 跨日窗口 3 件 → 红；新 4 件
正常档            四组对账 JSON 全等，仅目标样例 D 由 3 件变 4 件
恢复修复后 productionChunkingFuzz 19 条 / offlineModeReward 20 条 / suppress 35 条全绿
```

### 运行与范围

```text
bun run test -- src/core/fuzz/productionChunkingFuzz.spec.ts   19 条全绿（约 14s）
bun run test -- src/core/suppress.spec.ts                      35 条全绿
bun run test -- src/core/offlineModeReward.spec.ts             20 条全绿
bun run test -- src/core/fuzz                                  78 文件 / 690 条全绿（约 31s）
bun run test -- <offline/suppress/worldMemory/apex 相关 21 个 spec>  21 文件 / 194 条全绿
bun run test -- src/core/formal                               40 文件 / 290 条全绿
bun run test <全量>                                            1136 文件 / 8538 条全绿（约 69s）
bun run type-check                                             exit=0
bunx vp lint <5 个改动文件>                                     0 warning / 0 error
bunx vp fmt --check <5 个改动文件>                              All matched files use the correct format
```

本批改动范围：

```text
M src/core/offline.ts                           贯穿时间线抽出 richFromSec / lowSecInWindow；镇压带 timeline；历练修为两截
M src/core/suppress.ts                          SuppressCultTimeline + 任期时间线 suppressionTenureSpans
M src/core/fuzz/productionChunkingFuzz.spec.ts  TL-6a 回归
M src/core/offlineModeReward.spec.ts            TL-6b 回归
M src/core/suppress.spec.ts                     TL-6c 回归
M docs/verification/property-tests.md           本页
M docs/verification/invariants.md               第三十三组 TL-6a~6c
```

未提交 git。故障注入只临时回退过 `src/core/offline.ts`（HEAD）与 `suppress.ts` 的任期档，
跑完从备份恢复（`git diff` 里只剩正式改动）。

## 第四十五批：B84–B86 / TL-6 离线时间线属性化

这一批不搜新反例，把第四十二~四十四批已修的 6 条从固定样例 / 现状断言转成
**种子化属性**：随机输入 + 固定种子 + shrink，断言统一写成
`expect(() => assertProperty(...)).not.toThrow()`。产品源码、旧 spec、
`package.json` 均未改动；`src/core/fuzz/`、`offlineModeReward.spec`、
`suppress.spec` 里的定向回归仍留着，两边职责见下。

六条的共同形状是「整段结算只能取一个速率 / 一档状态，而在线是逐拍取真值」；
属性这一侧换的是**时长、境界、档位位置与随机流**，定向回归那一侧守的是某个最小读数。

### 属性清单与编号

| 登记 | 属性文件 | 覆盖的性质（旧实现红点） |
| --- | --- | --- |
| #124 / B84 | `src/core/property/offlineQiRichCrossResidual.spec.ts` | ① 同初态、同时长：离线修为增量 = 在线 1 秒逐拍（相对差 ≤ 5e-3）；② 跨线后的充盈段必须真的提速：离线增量 − 低档全线 ≥ 0.9 ×（充盈档 − 低档）× 跨线后秒数；③ 归来灵气水位与在线同量。**旧实现红**：整段按开局水位 —— 最小反例 `major=0 / 跨线前 30s / 充盈段 30s`，离线 313,715.85 vs 在线 343,656.92（−8.71%） |
| #125 / B85 | `src/core/property/offlineProsperityCrossResidual.spec.ts` | 一次整段结算 = 在跨档前一秒切一刀的两段合计（灵石相对差 ≤ 5e-5；差的只有跨档那一秒的档位归属）。**旧实现红**：整段按段末一档 —— 最小反例 `regionIndex=0 / durSec=9868 / splitFrac=0.3728`，整段 109,268,429.58 vs 切分 107,329,057.68（+1.77%） |
| #126 / B86 | `src/core/property/offlineLifespanCutResidual.spec.ts` | ① 结算「缺席 A 秒」= 结算「min(A, 余寿) 秒」：修为 / 灵气 / 灵石 / 灵草 / 玄铁 / 残页 / 尘 / 悟道逐项相对差 ≤ 1e-5；② 寿尽 ⇔ A ≥ 余寿，年岁停在寿限，卷轴点名「寿元在途中走尽」；③ 余寿够长时不判死、年岁照加 A。**旧实现红**：整段发完再判死 —— 原始反例 `major=8 / 余寿 1152s / 缺席 46345s`，exp 316,933,455,915.66 vs 截到寿尽的 7,878,030,880.08，且 `dead=false`；收缩后 `major=0 / 余寿 1025s / 缺席 46218s` 仍红 |
| #127 / TL-6a | `src/core/property/suppressCultTimelineResidual.spec.ts` | 末境一处镇压（修炼修为走大道熔真，exp 增量只剩镇守道韵）：离线 `summary.exp` = 在线 1 秒逐拍（相对差 ≤ 5e-3）。**旧实现红**：整段按段末水位 —— 原始反例 `arrayLevel=1 / 跨线前 29s / postFactor=2.4984`，离线 157,893,158,817.87 vs 在线 152,555,066,030.02（+3.38%） |
| #128 / TL-6b | `src/core/property/offlineExploreExpTimelineResidual.spec.ts` | 差量法（低水位跨线 vs 开局已充盈，同一串固定随机）：差量 = 跨线前胜场按低档 + 其余按高档，相对差 ≤ 1e-6；且新旧口径至少差 1%（防「夹具分不出旧实现」）。**旧实现红**：整批胜场按段末速率 —— 原始反例 `major=5 / 跨线前 34s / ratio=0.3141 / 寻常游历 / 种子 699897274`，差量 539,737.64 vs 时间线期望 520,131.79（+3.63%） |
| #129 / TL-6c | `src/core/property/suppressTenureLuckResidual.spec.ts` | 任期跨日那一刻切一刀：整段与两段的装备清单（名 / 品质 / 是否回收）逐件相等；清单 ≥ 2 件防空转。**旧实现红**：整段用段末任期档 —— 原始反例 `regionIndex=24 / durSec=36889 / splitFrac=0.4299 / 种子 235836702`，整段 4 件与切段 4 件在名字 / 品质上分叉（整段 碎玉仙绦·仙品 / 仙鳞腕甲·仙品，切段 御虚冠 / 仙篆） |

### 输入空间与收缩

```text
B84   major 0..20 × 跨线前秒数 30..min(120, floor(跨线基准)−1) × 充盈段 = 跨线前秒数 × 1..4；12 组
B85   44 地界 × 总时长 2h..8h × 切点 20%..80%（切点 + 1s 正好守满 6h）；12 组
B86   major 0..20 × 余寿 600s..6h × 额外缺席 −3h..24h × 洞府 0..4 级 × 灵田 0..5 级；12 组
TL-6a 聚灵阵 0..12 级 × 跨线前秒数 20..min(120, floor(跨线基准)−1) × postFactor 1.5..3；10 组
TL-6b major 0..9 × 跨线前秒数 30..120 × ratio 0.3..0.7 × 寻常 / 深入 × 历练随机种子；12 组
TL-6c 44 地界 × 总时长 8h..12h × 切点 40%..60%（切点正好守满 24h）× 随机源种子；12 组
收缩   数值字段交给 shrinkNumbers，且候选必须仍在生成器定义域内 —— 越界候选先被
       过滤，报出来的最小反例就是真正参与判定的那份输入（B86 的原始/最小反例并列，
       因为装置记录的原因串来自原始反例）。
```

### 旧实现红点（两个修复提交的父版本）

在 `7263d7a5`（B84/B85/B86 与 TL-6 都未修）与 `cf448c45`（B84–B86 已修、TL-6
未修）两个 detached worktree 里各复制本批 spec、`node_modules` 软链回主工作区运行；
没有临时改动共享工作区的产品文件：

```text
7263d7a5   6 个 spec 全红（六条时间线缺陷都在）
cf448c45   3 绿（B84 / B85 / B86 已修）+ 3 红（TL-6a / TL-6b / TL-6c 未修）
```

红点读数见上表；删除 worktree 后主工作区 `git status` 只含本批新增与并行任务的改动。

### 与 fuzz / 既有判据的分工

```text
B84   fuzz/productionChunkingFuzz 守 24h 道源差 ≤1 的定向读数；本属性换任意境界 /
      跨线位置 / 充盈段长度，证明「离线 = 在线逐拍」在整段输入上成立。
B85   同文件守 8h 跨稳定档 |差|<0.1 石；本属性换地界 / 总时长 / 档位位置，用
      「一结 = 跨档前一秒切一刀」的拆法不变性来判，不依赖某个地界的手抄速率。
B86   同文件守 10h / 余寿 2h 的 54 vs 60（0.9 折）；本属性用「整段 = 截到寿尽那一刻」
      的变形性质，覆盖任意境界 / 余寿 / 洞府等级；0.9 折与往生卷说明仍由 fuzz 守。
TL-6a 同文件守末境 12,625s 的 1e-3 相对差；本属性换聚灵阵等级与跨线位置。
TL-6b offlineModeReward.spec 守 6 分钟定值夹具 + qi=0/满的差量；本属性把定值夹具
      换成随机境界 / 窗口 / 模式 / 历练随机种子。
TL-6c suppress.spec 守任期纯函数（跨日 / 不跨日 / 封顶 / NaN）与 8h 跨日 4 件；
      本属性在真 settleSuppressedRegions 上比「一结 vs 跨日切一刀」的整份装备清单。
```

### 未覆盖项与疑点

- **B84 任意比例起手水位的 1 ulp 回舍**：离线原先用 `setQi(qiBefore + regen ×
  secToRich)` 把水位「推到」充盈线，先除后乘可能落在线下方 1 ulp（`qiRich` 读
  false，后一截整段按低档）。本轮用「21 境界 × 200 个随机起手比例」的探针量到
  82/4200 ≈ 2% 的组合会命中；已由并行修复把探测点直接落到 `richAt`。本属性的
  三条速率线用「跨线前整秒数」参数化，避免与这条边界互相掩盖；该边界自己的
  回归在并行任务追加的第四十六批里（定向用例落在
  `src/core/fuzz/productionChunkingFuzz.spec.ts` 的 B84–B86 describe）。
- **B86 寿尽时镇压窗口的锚点**：本属性的夹具没有镇压区，故只覆盖「修为 / 灵气 /
  材料 / 钻研 / 历练」随寿尽截断；「镇压窗口应从 `settleSec` 回推、而不是从
  归来时刻回推」由并行修复与它的定向回归守（见第四十六批；
  用例落在 `src/core/fuzz/productionChunkingFuzz.spec.ts`）。
- **B87 / B88 仍是设计边界**：天时不随缺席推进（DEC-120）与
  `OFFLINE_MIN_SECONDS = 120` 两侧口径跳变，属性只登记不转（见第四十二批）。
- **视图接线不在本目录**：后台跨寿限补开往生卷（`engine.tick` 的离线分支）由
  `src/ui/deathExit.spec.ts` 的源码位置判据守；本目录执行不到 Vue 模板。

### 运行与范围

```text
bun run test -- src/core/property             Test Files 84 passed（连续两次一致）
bun run type-check                            exit=0
bunx vp lint <6 个新 spec>                    0 warning / 0 error
bunx vp fmt --check <6 个新 spec>             All matched files use the correct format
bunx rumdl check docs/verification/property-tests.md   Success: No issues found
bun scripts/docs-check.mjs                    exit=0；仅 README / docs/development.md 的
                                              全局 spec 总数 1136→1143、1056→1063
                                              （本批 6 个 + 并行任务的 1 个），
                                              按本页既有约定由 Lead 收口时一并更新
```

本批只新增 6 个文件（均在 `src/core/property/`）并更新本页；未改产品源码、旧
spec、`package.json` / `vite.config.ts`，未提交 git。范围核对：

```text
git status --short   本批只有 6 个新 spec（??）与本页（M）；工作区里
                     src/core/offline.ts / suppress.ts / productionChunkingFuzz.spec.ts
                     与 src/core/formal/* 的改动属于并行任务
```

## 没覆盖的 Bug 与原因

登记表仍未属性覆盖的 13 条已逐条登记在 #50–#56 与 #62–#67：7 条已有非属性判据、
6 条不可转；原先「可转未做」的 #57–#61 已在第四批全部收口。这里只订正上一版报告里
几条「曾判不可转」的现状，避免两本账：

- `2d3b908c`「gameNowSec 其实返回毫秒」：缺陷仍在 Vue 视图，本目录执行不到；
  第三批以 `cultivationResidual.spec.ts:171` 守卫核心算式的物理区间（#49），
  源码层「同一把尺量两次」仍由 `enlightenCooldown.spec` 守。
- `7a66ee18`「六个流派共用一条随机流」：仍不可转（#53）—— 公开输出只有
  `viableStyles` 聚合值，单流派判定没有出口；已有 `expedition.spec` 的源码 + 行为判据。
- `68d6a510` / `fe461c48`「丹药不给境界差」：上一版判「全局 rng 不可注入」只对了一半。
  单例在构造时抓走了 `Math.random`，但它的底层 `rand` 仍是可替换属性；第三批在
  `try/finally` 里临时换成固定种子，再调真函数抽样（#38/#39），失败信息仍带种子。
- `f830ee85`「试炼首通」：第三批直接调用 `challengeTrial` 连打两次（#42）——
  道祖裸装下实测有六门可稳定首破，夹具不再依赖真实 RNG 的偶然性。
- `5f5a5a4c` 的 `nextLinggen` 死兜底与 `bda28fe1` 的 `LifeRecord.bond` 仍是
  **正常路径不执行 / 无行为**：前者以「确认后拿到预览那枚」的守卫覆盖（#48），
  后者不可转（#62），仍由 `game.spec` / `typeFieldCoverage.spec` 的源码层判据守。
- `99ed4129`（渡劫天时按错境界）、`5cd83675`（坏档重复条目）、`0accc601`（破境 luck）、
  `09351516`（缺席只记一本账）、`85a9507b`（满级归来文案）等上一版列过的项：
  分别属于视图接线 / store 水合 / 引擎 tick / 文案分支，均已有专门判据，
  未列入本批 30 条 —— 不把「已有判据」重复计成缺口。

## 发现的疑点（未修，供后续判断）

1. **导入路径与确认框对 `exportedAt` 的口径不同。** 生成器第一次跑到
   `seed=4290003921` 的输入 `{game:"xuanshu",version:2,exportedAt:"x",data:{player,game}}`：
   `importRejectReason` 返回 null（校验通过），`inspectImportText` 返回 null（确认框不开）。
   真实导出一定写数字 `Date.now()`，所以正常产品路径走不到；但两份判据对「什么算可导入」
   仍不一致。属性生成器已收窄到「数字 exportedAt」以避免误报，这一处留给后续决议。
2. **`dropEntriesFor` 的 `chance` 可以大于 `chanceCap`。** 这是有意的：钳制发生在
   `afterWin` 的判定前，表只声明上限。属性 `dropReward.spec.ts:99` 因此只核上限元数据，
   不直接比较 `chance <= chanceCap`；把两者混为一谈会写出与实现相反的判据。
3. **秘境端点的 `(1,6]` 是跨全部道源秘境的宽松界。** 原始提交的 `[3,6]` 只对
   tier 21 基准那一档成立；门槛更高的秘境（如境 12/15/18）从自己的门槛到最高境的
   实际倍率更小。属性按「每处秘境自己的门槛」比，故用 `(1,6]`，避免把正常设计判红。
4. **法则 J 的豁免名单是从 `pillValue.spec` 复制的。** 若哪天 `docs/alchemy.md` 改了
   豁免理由，本属性不会自动发现；现有 `pillValue.spec` 会回查文档，二者分工：
   它守「豁免名单有据」，本属性守「未被豁免的每一对偏序」。
5. **神品灵兽的同档预算极差仍是 1.85 倍。** 白泽 0.41（际遇/突破/悟性向）、
   镇岳尊 0.76（防御/气血/减伤向）。`eeed3858` 修掉的是**严格支配**（每个词条都压过），
   不是预算极差；当前数据严格支配已清零，但同档最弱与最强仍差近一倍。未写成判据：
   1.3 倍阈值是拍出来的，提交也只说「收窄」未承诺上限，写死会把未来的设计取舍判红。
   留给平衡轮决定「同档该不该有预算上限」。
6. **终局五天「做了的没说」只查了顶层键。** `celestialRuleParity.spec` 与
   `celestialRuleTruth.spec` 的 ③ 都只认 `rules` 的顶层标量键；`enemyExtraMods.critRate`
   这类嵌套细项不在覆盖里。当前数据有两处同形疑点:赤炎天与无生天的
   `enemyExtraMods.critRate` 都是 0.1,而三条文案一句都没提「会心」——
   与 #60 里旧无相天被修掉的那处同一形状。补文案会改终局界面的规则描述(且与
   第 425 轮「文案里的数必须在 `rules` 里找得到」的既有判据有交叉),属产品决定,未动。
7. **#57 的 throw 在诚实随机源下仍不可达。** 本目录用「公开参数注入一个 `chance()` 抛错的
   `RandomService`」把失败路径变成可观察的,护的是**失败时的原子性**,不是可达性 ——
   诚实随机源下 `castLines` 必成六爻这件事没有改变。若哪天把那条 `throw` 改成哨兵返回值,
   本属性与既有 `divinationCost.spec` 的源码顺序判据要一起改口径,不能只删一边。
8. **B20：`upgrades` 的两种口径。** 重铸成功时 `core/reforge.ts:203` 会
   `track("upgrades")`，而 `data/achievements.ts:127-128`、`data/quests.ts:90`、
   `data/quests.ts:324` 三处都把 `upgrades` 说成「强化装备」（`data/counterText.ts:35`
   却叫它「淬炼装备」）。只重铸、从不强化也能推进这三处。无资源套利、不崩；
   修文案还是改计数属产品决定，Lead 已决定本轮只登记，未改产品。

## 范围确认

第四批只新增/修改以下路径，未改产品源码、既有 spec、`package.json`、
`vite.config.ts` 或 `src/test/propertyHarness.ts`：

```text
 M docs/verification/property-tests.md
?? src/core/property/celestialRuleParity.spec.ts
?? src/core/property/divinationAtomic.spec.ts
?? src/core/property/engineSlotRoll.spec.ts
?? src/core/property/offlineRewardFactors.spec.ts
```

故障注入验证期间临时改过 `src/core/divinationService.ts`、`src/core/offline.ts`、
`src/data/endgame.ts`、`packages/engine/src/equipment.ts`，每次都用
`git checkout -- <文件>` 恢复；这四个路径的 `git status --short` 为空。

工作区里其他 `M src/core/*.spec.ts` 是并行任务的改动（表驱动/减量合并），不属于本交付；
共享工作区的 `bun run type-check` 在并行改动落定后为 0 error（并行编辑中途曾短暂报过
`gateWiring.spec.ts` 一处与本目录无关的类型错误，随后由该任务自行修正）。

`bun scripts/docs-check.mjs` 仍报 README/`docs/development.md` 的全量 spec 数
（975 → 979、本作部分 895 → 899）：这正是上面 4 个新 spec 的规模数，按本页既有约定
由 Lead 统一收口时更新，不属于本任务范围。

## 第四十六批：离线残余收口（B84 充盈线 1 ulp / B86 镇压窗锚）

第四十五批把 B84/B86 转成属性时，把两条边界留给「并行修复」：B84 的探测点 1 ulp
回舍、B86 的镇压窗口锚点。本批收掉这两条。它们不是新的设计口径，而是第四十三批
两处修复**没走完的最后一步**：B84 已经把速率时间线切开，但「把水位推到充盈线」
用的是往返算式；B86 已经把可结算窗口截到寿尽，但镇压窗口仍从归来时刻倒推。

### B84 残余：探测点落低 1 ulp → 后一截整段按低档（已修）

`core/offline.ts` 跨线那一刻要先把水位推到充盈线（`richAt = qiCap × 50%`），让同一份
`player.cultPerSec` 读到 +15%。旧写法是往返算式：

```text
resources.setQi(qiBefore + qiRegenRate × ((richAt − qiBefore) / qiRegenRate), qiCapValue)
```

先除后乘不保证回到 `richAt` 之上。默认状态（21 境 × 10 小境 = 210 格，天时取
`totalPlaySec = 123 456` 那一日）里 **146 格**存在这样的落空点，共 **2 075 个**可达
水位。落空时 `player.qiRich`（`qi >= qiCap × 50%`）仍读 false —— `cultRateRich`
拿到的还是低水位速率，跨线之后的那一整段白丢 `QI_RICH_BONUS`（15%）。

最小复现（炼气 `sub = 8`、`qiCap = 247`、`qiRegenPerSec = 0.927`（清和 × 灵根 1.03）、
`qi0 = 1.854`、缺席 600s、跨线点 131.225s）：

```text
在线 600 × 1s（逐拍取当拍水位）：修为 1450.816148
离线 1 次（旧：探测点落低 1 ulp）：1305.361573   → 相对差 10.03%
离线 1 次（新：探测点直接取 richAt）：1451.056876 → 相对差 1.66e-4（≤1 拍量化）
```

修复：探测点直接 `resources.setQi(richAt, qiCapValue)`。它只为取速率 —— 灵气本身仍在
下面统一入账（`setQi(qiBefore + qiRegen)`）；充盈线是标称容量的一半，永远落在
`setQi` 的积余上限（`QI_BANK_MULT` 倍标称容量）之内。未跨线 / 开局已充盈 / 回复速率
非正 / 坏档时分支不进入，读数逐位不变。

### B86 残余：寿尽时镇压窗口仍锚在归来时刻（已修）

第四十三批把离线可结算窗口截到「油尽灯枯那一刻」（`settleSec`），但镇压那一段只传了
`capSec` —— `core/suppress` 内部按墙钟 `Date.now()` 倒推窗口
`[归来 − capSec, 归来]`。于是同一份余寿 2h，**归来越晚窗口越偏**：会算进寿终之后的
时间；窗口落在兴衰时间线上的档位也不同；甚至整段落在妖气复聚 deadline 之后（读到 0）。

最小复现（`major = 3`、`age = lifespanMax − 2`（余寿 2h）、洞府 4 级、灵田 5 级、
黑风林一处镇压、`suppressedSince = T0 − 2h`、5 胜）：

```text
旧：3h 归来 1299.6 石
    10h 归来 1364.58 石（窗口漂到稳定档 ×1.05）
    73h 归来 0 石（复聚 deadline 在 T0+70h，旧窗口 [T0+71h, T0+73h] 整段在其后）
新：3h / 10h / 73h 归来同为 1299.6 石 —— 窗口 [寿尽 − capSec, 寿尽]
    73h 的「妖气复聚」照旧写进归来卷轴（世界钟不随寿终而停）
正常寿元（不判死）8h：直调 settleSuppressedRegions 与走 settleOffline 同为 5328.36 石（锚点未变）
```

修复：

```text
core/suppress.ts     settleSuppressedRegions 新增第四参 windowEndMs（缺省 = Date.now()，
                     未来时刻夹回 now）；segmentStart / endOf / prosperitySpans /
                     suppressionTenureSpans 全部改用 windowEnd，不再用 now
core/offline.ts      寿尽（diedInAbsence）时传 game.lastActiveAt + settleSec × 1000；
                     lowSec 窗口从 dtSec − capSec 改为 passiveSec − capSec（同一段可结算窗口）
```

口径三条（为什么这样，而不是更狠或更松）：

```text
一 窗口终点 = 修行停止的那一刻：产出接在修炼段末尾，修炼停在寿尽，镇压也该停在那里
二 复聚仍按真实 now 判：妖气归来的钟是世界自己的节律，不随玩家寿终而停
三 未来终点夹回 now：坏账给了未来时刻，也不许凭空多发
```

### 回归（判据住 fuzz，不新增 property spec）

```text
src/core/fuzz/productionChunkingFuzz.spec.ts  B84b 可达样例 + 默认 210 格落空点抽样
                                              B86b 3h / 10h / 73h 同余寿 2h 同为 1299.6 石
```

- B84b：① 可达样例（在线 600 × 1s vs 离线 1 次，相对差 < 1e-3）；② 默认格田 210 格，
  把每格「最近的一个落空点」重放（146 格全部抽样），离线读数必须等于
  `low × t_rich + rich × (缺席 − t_rich)`（相对差 < 1e-9）。两个速率都由产品给
  （起点读 `cultPerSec`，`setQi(richAt)` 之后再读一次），期望不是照着实现算的。
  落空点的枚举只用旧算式的定义取域（210 格 / 146 格 / 2 075 点只作「前提」断言），
  不作为判据 —— 判据是时间线本身。
- B86b：同一份种子、三种归来时刻的灵石 `toBeCloseTo(…, 6)`；73h 的复聚仍在
  （`adventure.revived` 含该地界、归来卷轴有「妖气复聚」）；正常寿元 8h 的窗口锚点
  与直调 `settleSuppressedRegions(8h)` 逐位相同（差 < 1e-6）。

### 故障注入（证明回归有判别力）

```text
B84 探测点     把 setQi(richAt) 换回往返算式：
               可达样例 1305.361573 vs 在线 1450.816148 → 相对差 0.10026 > 1e-3 → B84b 红
               格田侧单看一条：m=0 / sub=4 / qi0=17.613 得 165.43498，应为 172.89881
               （相对差 0.0432 > 1e-9）→ 红
B86 窗口锚点   把 windowEnd 换回 now：3h 1299.6 / 10h 1364.58 / 73h 0 → 10h、73h 两条断言红
恢复修复后      productionChunkingFuzz 全绿
```

### 运行与范围

```text
npx vp test run src/core/fuzz/productionChunkingFuzz.spec.ts   全绿（约 15s）
npx vp test run src/core/fuzz                                   78 文件全绿（约 28s）
npx vp test run src/core/formal                                 41 文件全绿（约 8s）
npx vp test run <offline / suppress / regionRevival / 相关 property 共 20 个 spec>
                                                                20 文件全绿
npx vue-tsc -b                                                   exit=0（改动文件 0 error）
npx vp lint <3 个改动文件>                                        0 warning / 0 error
npx vp fmt --check <3 个改动文件>                                 All matched files use the correct format
```

本批改动范围（未提交 git）：

```text
M src/core/offline.ts                           B84 探测点取 richAt；B86 传窗口终点 + lowSec 用 passiveSec
M src/core/suppress.ts                          B86 settleSuppressedRegions 第四参 windowEndMs
M src/core/fuzz/productionChunkingFuzz.spec.ts  B84b / B86b 回归
M docs/verification/property-tests.md           本页
M docs/verification/invariants.md               第三十三组 TL-7 / TL-8
```

`src/core/property/` 未新增文件（本批不新增 spec），页首「84 个 spec / 129 条登记」
等统计不变；第四十五批新增的 6 个 property spec 由那一批自己维护。

## 第四十七批：腾位缓存与图鉴早退的等价性（EV / CE 组）

4cd26468 加的两条性能缓存都没有改结算口径，改的是「同一份输入」的复用：`core/loot`
的腾位扫描按四样输入的身份缓存 victim，`core/engineCodex.rememberEquip` 在库未提升时
直接返回入参 `best`（省掉 288 条模板的逐字段重抄）。本批不搜历史 Bug，只回答两件事：

```text
一 在产品的写入口下，缓存版 victim 是否**每一次**都等于现扫版（以及入包/折算/尘/石
  是否等于按现扫版推出的同一份期望）；
二 两条优化各自的等价前提是什么：把前提直接打破（测试里就地改数组/字段/集合/属性对象）
  时缓存会不会 stale —— 会，最小反例见下；这些写入口在产品里不可达，登记为边界。
```

### 两个被测对象

| 对象 | 复用/早退条件 | 判据文件 | 结论 |
| --- | --- | --- | --- |
| 行囊腾位扫描 victim（`core/loot` 的 `evictable`） | 四键全等：行囊数组身份、已装配集合身份、智能收纳逐字段指纹、`player.finalStats` 对象身份 | `src/core/property/evictScanCacheEquivalence.spec.ts` | 产品写入口下 E1~E5 全绿；前提被直接打破时 stale（EV-B1/EV-B2） |
| 装备图鉴 `rememberEquip`（`core/engineCodex`） | 库的 `rememberBest` 返回 `improved=false` 时直接返回入参 `best` | `src/core/property/codexEarlyReturnEquivalence.spec.ts` | store 可达域内 C1~C4 全绿；C-B1 是行形状前提（store 域外） |
| 配置指纹本身（`core/smartKeep` 的 `smartKeepFingerprint`） | 8 字段逐值拼接 | `src/core/formal/evictCacheLaws.spec.ts` | EV-1 单射（19,008 格）与 EV-2 只认值均成立 |

### 输入空间

```text
行囊      0~120 件 · 模板 b_qingyun（无套、无固定词条）· 9 档品质 × 层级 1~32 × 0~2 条词条
          （含罡盾流核心 shd1/gs1、近满 roll）
已装配    equip/unequip（body 槽）；另含「在佩件不占行囊位」的 119/120 边界与重复 uid 入口
配置      8 个字段逐一就地改（enabled / minQuality / minTier / junkBelowLine /
          keepCoreAffix / keepComboPiece / keepPerfectRolls / keepSetPiece）
属性      buff_gangdun 加/清（detectBuild 由「道途未成」变罡盾流）、player.major 改
写入口    addEquipment / removeEquipment / replaceItem（上锁、改品质/层级/词条/强化）/
          equip / unequip / sanitize；外加 reincarnation 式的 items = [] / equipped = {}
图鉴      5 个模板 × q∈[0,8] / t∈[0,32] / u∈[0,1]；候选另有 NaN / 负数 / 小数 / 1e9 坏形状
随机源    固定种子 mulberry32：腾位 8 种子 × 90 步；图鉴函数层 6 × 120、store 层 6 × 200
参照实现  腾位：逐字复刻缓存引入前的 evictable 主体；图鉴：库自己的 rememberBest +
          旧实现的「无条件重建」（不是另写一份算法）
```

### 判据（不变量）

```text
E1 每次入账后，被移出行囊的那一件 == 现扫版 victim（用对象身份比对，抗 uid 复用）
E2 入包与否 / 折算条数 / 器灵尘 / 退灵石 == 按现扫版 victim 推出的同一份期望
E3 缓存命中（四键与上次扫描写入时完全相同）时现扫版 victim 必须为空 ——
   有 victim 的扫描一定会改行囊，所以「命中」只可能落在空 victim 上
E4 四个键各自可被单独改动并要求重扫（配置就地改、buff、replaceItem、equip）
E5 配置指纹：8 个字段任一变化都换指纹；对象换新而字段相同不换指纹（不误伤）
E6 前提边界：直接就地改非在佩件字段 / Set / 属性对象 → stale；就地改行囊数组反而
   不 stale —— finalStats 的依赖链（equipMods ← equippedItems ← items 迭代）会先失效
C1 improved 逐次相同；best 在 store 可达域内逐字段相同（行恒为 {q,t,u}）
C2 未提升时产品返回入参引用，旧实现返回重建的新对象 —— 内容相同
C3 store 序列：每次 noteEquip* 之后 equipLore 与「旧实现 + 同一守卫」逐字段相同；
   未提升时 store 引用不变，提升时换新
C4 未提升的调用占多数（离线热路径）—— 早退分支真的被走到，C2/C3 不是空判
C5 行带额外键（store 域外）时未提升返回值保留额外键而旧实现剥掉；store 层仍等价
```

### 结论：产品写入口下逐次等价，未发现 stale

```text
腾位   8 种子 × 90 步 = 720 次入账探针；现扫版有 victim 的 274 次全部按现扫版腾位
       （被移出件逐次相同、入包/折算/尘/退灵石逐项相同）；50 次四键与上次扫描相同
       —— 全部命中且 victim 为空（E3），没有一次「命中却该腾位」。
图鉴   函数层 720 次：146 次提升（30 次首次照面）/ 574 次早退，improved 与 best 逐次相同；
       store 层 6 种子 × 200 = 1,200 次调用：194 次落库 / 1,006 次未提升不落库，
       每一步 equipLore 与「旧实现 + 同一守卫」深等，行恒为 {q,t,u}。
指纹   19,008 个配置组合（2 × 9 × 33 × 2^5）→ 19,008 个互不相同的指纹；8 个字段各改一次
       全部换指纹；同字段换新对象不换指纹（EV-1 / EV-2）。
```

**一个附带发现（不是缺陷，但注释可以更准）**：注释写四把键「任一变化重扫」是成立的，
但当前真正承重的是 `cfg` 与 `stats` 两把 —— `finalStats` 的依赖链经过
`inventory.equipMods ← equippedItems ← items 数组迭代`，所以任何走 `items.value =`
的写入都会让 `finalStats` 重算；`equipped` 变化同理（在佩件进 `equippedItems`）。
故障注入里只删 `items` / `equipped` 两个条件，12 条判据**全绿**；删 `cfg` 或 `stats`
则立刻红。四把键都留着仍是对的（显式、便宜、不依赖 computed 的内部依赖），只是
「谁是判据的载荷」该心里有数。

### 反例与边界登记（写入口纪律被直接破坏）

```text
EV-B1（登记）非在佩件字段就地改 → 同一数组身份、finalStats 不重算 → 缓存 stale
  最小反例：满包 120 件灵品（minQuality=3 全部保留）→ 入账一件神品，缓存空 victim；
  再 `items[0].quality = "mortal"`（就地改，数组与 finalStats 都不变）；
  现扫版已看见这件纹理（凡品化尘 1），下一次入账本应「收纳规则腾位:风林道袍」，实际
  仍报「行囊已满,化作器灵尘×256」（神品 incoming 自己化尘）—— 该挤掉的废料留在包里。
  复现：evictScanCacheEquivalence.spec.ts 的 EV-B1。
EV-B2（登记）同形三处：在佩废料就地解锁 / computed Set（equippedUids）就地 delete /
  finalStats.mods 就地清零 —— 身份不变、内容变了，缓存不重扫（EV-B2/B3/B4）。
EV-B5（反向）行囊数组就地 push/splice **不 stale**：finalStats 依赖链先失效，
  下一次入账仍按现扫版腾位（EV-B5）—— 这层保护是无意的、不可依赖。
EV-B3b（反向）集合原地 add 与 victim 无关（排除只会让 victim 更少），但 Set 同时是
  bagFull 的占位口径：加一个 uid 会让「满包」变「未满」，走的是入包路径。
```

**就地写形态 × 缓存行为（本批逐格量过）**：

| 就地写形态 | 缓存是否 stale | 原因 |
| --- | --- | --- |
| 行囊数组 `push` / `splice` | 否 | 数组迭代在 `finalStats` 依赖链上游，`stats` 键先失效（无意保护，不可依赖） |
| 非在佩件对象改 `quality` / `locked` / 词条 | 是 | 数组与 `finalStats` 都不变（EV-B1/B2 最小反例） |
| 智能收纳配置逐字段改 | 否 | 逐字段指纹覆盖 8 字段（formal EV-1 单射 19,008 格） |
| `equippedUids`（computed Set）`add` | 无 victim 相关差 | 排除只会让 victim 更少；但 Set 同时是 `bagFull` 的占位口径，「满」变「未满」，走的是入包路径 |
| `equippedUids` `delete` | 是 | 把在佩废料变回候选，缓存仍报空（EV-B3） |
| `finalStats.mods` 就地改 | 是 | 对象身份不变，build 裁决变但缓存不重扫（EV-B4） |

**可达性**：产品里没有任何调用点这样就地写。`stores/inventory` 的 add/remove/replace
每次整体换数组（`items.value =`），上锁也走 `replaceItem({ ...inst, locked })`
（`EquipmentDetailDialog.vue:662`），配置就地改由逐字段指纹覆盖
（`DismantleDialog.vue:94/313`），`equippedUids` 是 computed、每次换新 Set，
`finalStats` 是 computed、每次换新对象。故 EV-B1/B2 是**缓存的写入口前提**，不是产品
路径上的缺陷；产品侧的上锁走 `replaceItem({ ...inst, locked })`（`EquipmentDetailDialog.vue:662`），
只要保持这个写法，缓存键的身份检查就能看见它；T-items 用 `replaceItem` 的定向用例钉住
「换对象/换数组 ⇒ 必重扫」。

### 故障注入（证明判据有判别力）

| 注入 | 结果 |
| --- | --- |
| `loot.ts` 去掉 `evictScan.cfg === cfg` | 配置键两条定向用例红：`被移出的件必须是现扫版 victim: expected [ 'ev1' ] to deeply equal []`（原被保留件已变 victim，缓存仍报空） |
| `loot.ts` 去掉 `evictScan.stats === stats` | 属性键定向用例红：`expected [] to deeply equal [ 'ev1' ]`（buff 清掉后流派消失、件全成 victim，缓存不重扫） |
| 只去掉 `items` / `equipped` 两个身份条件 | **12/12 全绿** —— 见上「附带发现」，两把键与 `stats` 依赖链重叠 |
| `engineCodex.ts` 早退条件改成 `if (merged.improved)` | 4 条红：C1/C3/C4/C5。例：`seed 1 step 0 store: expected {} to deeply equal { eq_a: { q: +0, t: +0, u: 1 } }`（提升时返回旧 best、store 不更新） |
| `engineCodex.ts` 整行删掉早退（回到旧实现） | C1/C5 的**引用契约**红、C3 的 store 等价仍绿（2 红 2 绿）—— 本 spec 同时钉住「等价」与「早退的引用语义」 |

以上注入均在主工作区直接改产品文件、跑完即 `git checkout --` 复原；复原后
`git status` 只余本批 3 个新文件（见下）。

### 运行与范围

```text
npx vp test run src/core/property                         86 文件 / 163 tests 全绿（3.38s / 3.43s 两次）
npx vp test run src/core/fuzz                             78 文件 / 692 tests 全绿（31.83s）
npx vp test run src/core/formal                           42 文件 / 322 tests 全绿（7.32s）
npx vp test run <本批 3 spec>                             3 文件 / 20 tests 全绿
npx vp test run <loot / lootSim / petLuck / winnableLoot / smartKeep / codex 系 /
                settings / inventory 共 13 个相关 spec>   13 文件 / 107 tests 全绿
npx vp test run（全仓）                                   1,146 文件 / 8,608 tests 全绿（68.60s / 79.96s 两次，exit=0）
bun run test:report                                       8,608 过 / 0 败；未分类 0
npx vue-tsc -b                                            exit=0
npx vp lint <本批 3 spec>                                 0 warning / 0 error
npx vp fmt --check <本批 3 spec>                           All matched files use the correct format
bun run check                                             exit=0（type-check + oxlint 0 error / 12 个既有 warning +
                                                          rumdl 全仓 + docs-check；本批 3 个文件 0 warning）
```

范围证据（未提交 git，未改产品源码）：

```text
$ git status --short
?? src/core/formal/evictCacheLaws.spec.ts
?? src/core/property/codexEarlyReturnEquivalence.spec.ts
?? src/core/property/evictScanCacheEquivalence.spec.ts
 M README.md
 M docs/development.md
 M docs/verification/invariants.md
 M docs/verification/property-tests.md
```

本批新增 3 个 spec 文件把全量 spec 数从 1143 推到 **1146**（本作自己那部分 1063 → 1066），
`README.md` 与 `docs/development.md` 的规模数已按 `docs-check` 的口径同步（否则
`bun run check` 红）；用例条数仍不写进文档。

### 与既有判据的分工 / 未覆盖

```text
core/loot.spec.ts             上锁豁免、满包腾位、forceKeep、自动回收的固定样例
core/smartKeep.spec.ts        裁决链规则本身（品质线 / 阶级线 / 套件 / 词条 / 流派）
engineCodexParity / codex*    图鉴档位与各维度取高的库侧规则
本批                           同一状态序列下「缓存版 ≡ 现扫版」、四个键的覆盖、
                              早退前后等价与边界、指纹单射（formal）
```

- **缓存内部不可见**：`evictScan` 是 `loot.ts` 的模块私有状态，判据不读它，只从
  「行囊前后差集 / 回执 / 折算条数 / 尘」反推它给出的 victim；「是否命中缓存」也只用
  四键的相等性复算（与产品同一组输入、同一指纹函数），不另造一份缓存实现。
- **性能读数不在本批**：1.70x 等数字属于 `docs/verification/performance.md` 与
  提交记录；本批只验「快出来的那一段与慢路径逐次等价」。
- **EV-B1/B2 是登记而非修复**：若将来把缓存加固成内容指纹/版本号，这两条会从
  「stale」变成「等价」，届时改判据并更新本页；反过来，若哪天产品里出现就地写入口，
  这两条会作证缓存已 stale，必须先修缓存。
- **顺带补齐本页文件表漂移**：文件统计表停在第四十五批之前（缺 6 行：第四十五批的
  `offline*Timeline` / `suppress*Timeline` 六件），且 `offlineTime.spec.ts` 行数过期
  （152 → 164）。本批按当前 `wc -l` 补齐 8 行（含本批 2 件）并把合计从 14,863 改为
  17,070、页首「84 个」改为「86 个」；行数与文件数都是可复算的。

## 第四十八批：今日天道无题日与跨零点翻页

`dailyChallengeRollover.spec.ts`（6 条）覆盖两处日期可达问题：

- **2027-06-26 无题日**：`todayChallenge(20270626)` 为 null，`dailyCandidates` 的
  16 条候选全被驳回，`dailySkipNote` 不报「掠过 N 处」。真实 Pinia 下玩家已择
  道途时，试炼面板不再说「待择道途 / 择道后开题」，而报「今日无题」并列出
  16 道候选的驳回轨迹；天界总账的 `dailyStateText` 同步改为「今日无题」。
- **跨零点不换题**：首页 `dailyPending` 与天界 `daily` 原只在挂载时读一次
  `new Date()`，页面开着过夜会继续停在昨日。新增 `useToday()`（跟随 `useNow`
  的挂载/卸载与暂停守卫）与可独立测试的 `createTodayClock`，两处改为依赖响应式
  日号，`todayChallenge(day)`/`dailyCandidates(day)`/`dailySkipNote(day)` 接显式日号。
- 测试用假时钟验证：23:59:50→00:00:01 跨越本地零点后日号从 20270624 变为
  20270625；`dayOfLocalMs` 与 `todayLocalNum` 同一本地日口径。
- 未改候选上限 16：2027-06-26 仍是无题日，只是界面不再误报原因。

## 第四十九批：今日天道全量反例搜猎与日课时序（fuzz30）

`src/core/fuzz/` 新增 3 个 spec：`dailyChallengeScanFuzz.spec.ts`、
`dailyUndertakeFuzz.spec.ts`、`dailyRolloverFuzz.spec.ts`。本批对
2026-01-01..2035-12-31 的 **3,652 个真实本地日**做探针全扫（16 进程并行），
把日期边界、裁判映射、应战账与跨零点时序钉成常驻回归。搜出并修复 **2 条真实可达
缺陷**：F83 跨零点后的第一笔 `track` 仍按昨日日课板结算、F84 跨日旧题仍可在
零点后应战；另登记 2 条无题日事实与 2 条边界/观察。

### 输入空间

```text
日期       2026-01-01..2035-12-31 全部 3,652 个真实本地日（按本地日历生成，跳过无效日）
候选       每日 todayChallenge(day) × 2 + dailyCandidates(day) × 2 + dailySkipNote(day)
           去重候选草稿 5,061 份（world 5 × 两个有序变数 20×19 × pact/null 14）
裁判       verifyChallenge：6 流派 × 8 局；best∈{0,1/8,…,8/8}、viable、reward、difficulty
应战       undertakeDaily：成功 / 同日幂等 / 失败重试 / 换日再战 / 道源不足（<15、=15）/
           未择道途 / 跨日旧题
换期       track × 本地日 23:59→00:00:05；todayStr / todayLocalNum / todayNumber；
           天时在墙钟零点与游戏日推进下的行为（DEC-120）
```

### 全量扫描读数（3,652 日，0 条结构异常）

```text
有题 3,650 天 / 无题 2 天：2027-06-26、2030-01-09（各 16 道全驳回，理由两种）
候选数 1..16 全出现：1376 / 861 / 472 / 348 / 238 / 139 / 87 / 53 / 30 / 21 / 10 / 6 / 2 / 4 / 2 / 3
  撞到上限 16 的 3 天：两个无题日 + 2031-05-12（第 16 道 index 15 才通过，上限是紧的）
首道通过 1,376 天；顺延通过 2,274 天（dailySkipNote 非空 2,274 天，全部与候选逐字一致）
候选双读 / todayChallenge 双读 / 通过项在末尾 / 同界 / 变数互异且认得出 / 契约认得出：0 异常
5,061 份去重草稿的裁决：无解 703（best=0:367、1/8:336）、虚设 2,398（best=1）、
  受约 1,960（best 2/8:278、3/8:280、4/8:310、5/8:297、6/8:325、7/8:470）
映射逐字段重放（raw 6 局）与 verifyChallenge 返回值 0 mismatch
```

### F83：跨零点后的第一笔 `track` 仍按昨日日课板结算（已修）

**最小复现。** 本地日 2026-12-14 23:59，日课板仍在 12-14（`base={}`、`done=[]`），
计数 `kills=14`（还差 1 个完成 d_kill）；设置假时钟到 12-15 00:00:05 后调用
`track("kills", 1)`（尚未轮到 30s 周期换期）：

```text
旧实现：quests.daily.done = ["d_kill"]，灵石赏格已发放，daily.date 仍是 2026-12-14；
        随后 rolloverDailyIfNeeded() 把 base.kills 快照为 15、done 清空 → 今日 0/15
期望  ：先翻日（base.kills = 14），本次击杀计入今日 1/15，昨日差 1 的 d_kill 不发赏
```

**根因。** `src/core/progress.ts:386` 的 `track()` 先 `quests.inc()` 再 `checkDaily()`，
从不先换期；`rolloverDailyIfNeeded()` 只在 `engine.start`、离线恢复分支与
`engine.ts` 的 `PERIODIC_CHECK_SEC = 30` 周期检查里执行。在线时 `advance()` 里的
`tickExploration`（`exploration.ts:455 track("kills")`、`exploration.ts:206
track("explores")`）以及玩家点击动作（服丹/强化/炼丹等）都会直接 `track`，
故本地零点后的 ≤30s 窗口内任何 `track` 都命中昨日板。

**可达性 / 影响。** 正常在线跨零点即可触发，无需坏档；会让昨日未完成的日课被
00:00 后的动作补完并发出昨日赏格，随后周期换期又把触发动作的今日进度抹成 0。

**修复。** `src/core/progress.ts:398` 在 `track()` 开头、`inc()` 之前调用
`rolloverDailyIfNeeded()`（换期内部只读计数与 `atMaxRealm`，不递归；同期重复调用
由库的幂等保证）。新增 `dailyRolloverFuzz.spec.ts` 回归上述最小序列，并覆盖
同日重复、换期幂等。

### F84：跨日旧题仍可在零点后应战（已修）

**最小复现。** 假时钟停在 2027-06-27 中午，取 `yesterday = todayChallenge(20270625)`
（`useToday()` 30s 轮询窗口里界面可能还拿着的昨日对象）并调用
`undertakeDaily(yesterday)`：

```text
旧实现：返回战果、扣 15 道源、发 52 道源、dailyDoneDay 被写成 20270625
期望  ：返回 null，不扣费、不发赏、不写完成日；提示「今日天道已换题,旧题作废」
```

**根因 / 可达性。** `undertakeDaily` 只比较 `dailyDoneDay === daily.day`，不校验
`daily.day === todayNumber()`；界面侧 `useToday()` 默认 30s 一拍，本地零点后
≤30s 内仍持有昨日 `daily`（`HomeView`/`CelestialView` 的 computed）。玩家在窗口内
点击「应战」即可补领昨日赏；周期换题后今日题还能再领一次（「过了今日就丢」失效）。

**修复。** `src/core/dailyChallenge.ts:118` 在 `undertakeDaily` 入口校验日号，不匹配
时 `notify("今日天道已换题,旧题作废", "warn")` 并返回 null（检查在扣费/结算之前）。
新增 `dailyUndertakeFuzz.spec.ts` 回归旧题被拒 + 今日题仍可应。

### 已登记边界 / 观察（不按缺陷修）

- **B89（数据事实）**：2027-06-26 与 **2030-01-09** 是两个无题日（16 道全驳回、
  `dailySkipNote` 为 null）；上一批只钉了前者，本批补上后者。界面/核心对无题日
  的通用分支已由上一批覆盖，不是新缺陷。
- **B90（轮询粒度边界）**：核心已拒绝跨日旧题，但 `useToday()` 的 30s 轮询仍会让
  界面日钟已是本地零点定时器（B90 已修），零点后最多一个 tick 显示昨日题（不会
  发赏/扣费）；零点后立即点击会收到「旧题作废」提示。
- **B91（已修）**：未择道途时 `undertakeDaily` 现在提示「尚未择定道途,无法应战今日天道」
  并返回 null，不扣费、不发赏；界面仍不展开入口，但该分支不再静默。
- **观察（注释漂移，未改）**：`dailyChallenge.ts:69` 的注释写两处共用
  `candidatesFor`，实际函数名是 `draftAt`（`daoluService.ts` 里另有同名函数）；
  不影响行为，留待 Lead 决定是否顺手改注释。
- **测试夹具修正**：`reforgeSealFuzz.spec.ts` 的 `silenceRewards()` 原把日课板
  `date` 写成 `"test"` 并标 `done=全部`；F83 修复后 `track()` 会先换期，假日期被
  换成今日并清空 `done`，重铸第 3 次起把 d_up 的 12 尘发了出来。改为
  `date: todayStr()`（当天全领）后该守卫恢复静音；不是产品回归。

### 故障注入（证明判据有判别力）

| 注入 | 结果 |
| --- | --- |
| `progress.ts` 的 `track()` 去掉 `rolloverDailyIfNeeded()` | `dailyRolloverFuzz` 1 failed：`跨零点后的第一笔 track 必须把日课板翻到今日: expected '2026-12-14' to be '2026-12-15'` |
| `dailyChallenge.ts` 的 `undertakeDaily` 去掉日号校验 | `dailyUndertakeFuzz` 1 failed：`跨日旧题仍被受理 —— 过了今日就丢的承诺失效`（返回了战果） |
| `challenge.ts` 的可行阈值 `0.35` 改 `0.25` | `dailyChallengeScanFuzz` 2 failed：映射表 `best=2/8` 的 `viable 0 → 1`；2031-05-12 的 `viable 5 → 6` |

以上均为临时改产品源码、跑完立即恢复（`git diff` 只剩本批两处修复与 3 个新 spec
及 1 处旧夹具日期更新）；另跑修复前/后探针确认 F83/F84 的最小复现与修复后行为。

### 运行与范围

```text
npx vp test run src/core/fuzz                81 文件 / 709 tests 全绿（31.80s，exit=0；含本批 3 spec）
npx vp test run <本批 3 spec + 相关 17 spec>  20 文件 / 131 tests 全绿（4.94s，exit=0；daily / celestial / reforge）
npx vp test run <track 调用方相关 14 spec>    14 文件 / 100 tests 全绿（3.76s，exit=0；含 engine 对账与 formal/property）
bun run type-check                           exit=0
npx vp lint <本批 6 个改动 TS 文件>            0 warning / 0 error
npx vp fmt --check <本批改动文件>              All matched files use the correct format
```

范围证据（未提交 git；产品改动仅 F83/F84 的最小修复，其余为 spec 与文档）：

```text
 M docs/verification/invariants.md
 M docs/verification/property-tests.md
 M src/core/dailyChallenge.ts
 M src/core/fuzz/reforgeSealFuzz.spec.ts
 M src/core/progress.ts
?? src/core/fuzz/dailyChallengeScanFuzz.spec.ts
?? src/core/fuzz/dailyUndertakeFuzz.spec.ts
?? src/core/fuzz/dailyRolloverFuzz.spec.ts
```

`README.md` / `docs/development.md` 的 spec 计数按范围留给 Lead 收口（`docs-check`
当前报全量 1147→1151、本作 1067→1071，含本批 3 个与 task-86 的 1 个新 spec）；
并行 task-84/86 的文件与本批不重叠（task-86 的
`formal/dailyClockLaws.spec.ts` 与 invariants 第三十六组已在盘上，本批只追加
第三十七组）。临时 `/tmp` 探针不入库。

## 第五十批：F83/F84 日课时序属性化

这一批不搜新反例，把第四十九批（fuzz30）已修的 F83/F84 从固定样例转成**种子化属性**：
随机本地日期/时刻、日课计数器与跨零点增量、玩家境界/道途/道源余额，固定种子 + shrink，
断言统一写成 `expect(() => assertProperty(...)).not.toThrow()`。产品源码、旧 spec、
`package.json`、`vite.config.ts` 均未改动；fuzz 侧的定向回归（`dailyRolloverFuzz` /
`dailyUndertakeFuzz` / `dailyChallengeScanFuzz`）仍留在 `src/core/fuzz/`，两边分工见下。

### 属性清单与编号

| 编号 | 登记 | 属性文件 | 覆盖的性质（旧实现红点） |
| --- | --- | --- | --- |
| F83-① | #130 / F83 | `src/core/property/dailyTrackRolloverResidual.spec.ts` | 任意合法本地日 × 昨日随机时刻 × 跨零点 0..29 秒 × 5 条多步日课 × 昨日未完成计数与增量：跨零点第一笔 `track` 必须先翻今日日课板，`base` 停在昨日结束计数，今日进度只含本次增量，昨日未完成不发赏也不提示。**旧实现红**：最小反例 `{year:2026,month:1,day:1,setupSec:0,afterSec:0,taskIndex:1,prev:1,inc:1}` —— 昨日「每日炼丹」1/2 被今天这一笔补完并发出 wudao 6 |
| F83-② | #130 / F83 | 同上 | 新增 8 条日课全量（单步 + 多步都走到）× 跨零点首笔 × 1..3 次重复 `rolloverDailyIfNeeded` × 同日继续 track × 完成后继续 track：日期/基准/进度不被重复换期吞掉，日课赏恰发一份、不重复发，单步分支完成今日后也不重发。**旧实现红**：跨零点第一笔后 `daily.date` 仍停在昨日（最小反例 `{year:2026,month:1,day:1,setupSec:0,afterSec:0,taskIndex:3,prev:0,inc1:1,inc2:1,extra:1,heartbeats:1}`）；原始反例 seed 539523 报 `2034-11-17` 应 `2034-11-18` |
| F84-① | #131 / F84 | `src/core/property/dailyUndertakeGuardResidual.spec.ts` | 任意当前日/旧题日（提前 1..14+ 本地日）/随机时刻/境界 9..20/DAO_PATHS 随机道途/门票 + 0..500 道源：跨日旧题返回 `null`，道源不扣不发，`dailyDoneDay` / `milestones` / `records` / 道痕数 / `worldClears` 全不动，并提示「今日天道已换题,旧题作废」。**旧实现红**：旧题仍被受理并返回战果；最小反例 `{year:2026,month:2,day:1,timeSec:0,staleOffsetDays:1,major:9,sourceExtra:0,pathIndex:0}`，原始反例 seed 544644 老实现从道源 136 扣到 121 |
| F84-② | 守卫（B91） | 同上 | 未择道途时对当前日题调用 `undertakeDaily`：返回 `null`，道源、完成日、里程碑、纪录、道痕全不动，不误报「道源不足」也不发功成提示。**旧实现亦绿**：旧 `undertakeChallenge` 的 `!endgame.daoPath` 早于扣费；本属性守住这条分支，防止换日校验或后续改动把无道途路径变成扣费/发赏 |
| F84-③ | 守卫（F84 不误伤） | 同上 | 今日题随机境界/道途/道源余额，且强制同时走到「功成」与「未竟」两分支：战果非空、`rewardDaoSource` 与 `verdict.reward` 同源、道源 = 门票前余额 − 15 + 实发；功成记 `dailyDoneDay` 与唯一 `first_daily`、同日再战返回 `null` 且不再扣发，未竟不记完成日/里程碑；两种分支都不写自写挑战的 `records` 与道痕。**旧实现亦绿**：本属性守的是 F84 新增门不要误伤今日题 |

### 输入空间与收缩

```text
日期      2026-01-01..2035-12-31 的随机合法本地日（含跨月/跨年/闰日）；今日题跳过
          2027-06-26 与 2030-01-09 两个无题日，旧题日若撞无题日再顺延提前
时刻      昨日 setupSec 0..86399；跨零点 afterSec 0..29（30 秒周期换期窗口内）；
          F84 当前日 timeSec 0..86399（任意时刻均须拒绝旧题）
日课      F83-① 取 5 条 target ≥ 2 的 DAILY_TASKS，昨日计数 1..target−1、本次增量
          1..target−1 且两者之和 ≥ target（旧实现必会当场补完昨日）；F83-② 取 8 条全量
玩家      F84 境界 真仙(9)..混沌道祖(20)；道途从 DAO_PATHS 随机一条（F84-② 固定无道途）
道源      门票 15 + 0..500（旧实现必够扣费，红点在账目而不是余额不足）
收缩      shrinkNumbers 逐字段向小值走（2026 年、1 月、1 日、0 秒、首条日课、最小计数、
          最小道源/境界/旧题偏移），候选必须仍在各自定义域内（合法日历、有题日、
          DAILY_TASKS 计数域、境界 ≥ 真仙、余额 ≥ 门票），故最小反例就是真正参与判定的输入
防空转    F83-② 断言单步/多步日课两分支都被随机输入走到；F84-③ 断言功成/未竟两分支都
          被走到（各一组固定种子下的计数断言，不是靠抽样碰巧绿）
```

### 旧实现红点（修复前独立 worktree 读数）

在 `3824e53f`（`becce1e5` 的父版本）建 detached worktree，复制本批 2 个 spec 并软链回
主工作区 `node_modules`，只跑这两个文件；**未改共享工作区的产品源码**，验证后删除
worktree。结果：2 文件 / 3 failed / 2 passed —— F83-①、F83-②、F84-① 红，F84-②、F84-③
两条守卫绿：

```text
F83-①  种子 540547（mulberry32）第 1 次输入
        原始反例 {year:2026,month:11,day:22,setupSec:71036,afterSec:10,taskIndex:1,prev:1,inc:1}
        最小反例 {year:2026,month:1,day:1,setupSec:0,afterSec:0,taskIndex:1,prev:1,inc:1}
        失败读数：昨日未完成的日课「每日炼丹」被跨零点第一笔 track 补完并发了赏
                  （昨日 1/2，本次增量 1；toast=1，wudao 0 → 6）

F83-②  种子 539523（mulberry32）第 1 次输入
        原始反例 {year:2034,month:11,day:17,setupSec:363,afterSec:9,taskIndex:7,prev:0,
                  inc1:1,inc2:2,extra:3,heartbeats:3}
        最小反例 {year:2026,month:1,day:1,setupSec:0,afterSec:0,taskIndex:3,prev:0,
                  inc1:1,inc2:1,extra:1,heartbeats:1}
        失败读数：跨零点第一笔 track 后日课板仍在 2034-11-17（应 2034-11-18）——
                  重复换期会把今日进度按旧账重整

F84-①  种子 544644（mulberry32）第 1 次输入
        原始反例 {year:2033,month:4,day:5,timeSec:8170,staleOffsetDays:6,major:18,
                  sourceExtra:121,pathIndex:1}
        最小反例 {year:2026,month:2,day:1,timeSec:0,staleOffsetDays:1,major:9,
                  sourceExtra:0,pathIndex:0}
        失败读数：跨日旧题（题目日 20330330，当前日 20330405）仍被受理并返回战果
                  （cleared=false，rewardDaoSource=0，道源 136 → 121，dailyDoneDay=null）
```

### 与 fuzz / 既有判据的分工

```text
fuzz30 dailyRolloverFuzz       固定样例 2026-12-14→15 与同日幂等；本批 F83-①/② 换随机日期、
                               8 条日课计数与跨零点增量，并用 shrink 缩到最小反例
fuzz30 dailyUndertakeFuzz      固定 2027-06-25 / 06-27 的完整应战账；本批 F84-① 换随机
                               当前日/旧题日/境界/道途/余额，F84-③ 补随机今日题的功成/未竟两分支
fuzz30 dailyChallengeScanFuzz  2026–2035 全量 3,652 日扫描（无题日/候选/裁决映射）；本批不
                               重跑全扫，只从有题日抽旧题/今日题并核应战账
formal dailyClockLaws          形式化日钟与无题日定律；本批只走 `track` / `undertakeDaily`
                               的公开行为，不复述定律枚举
B91 未择道途静默分支            F84-② 把「无道途不扣不发」守成属性；界面是否展开入口仍属
                               视图判据
```

### 未覆盖项

- **满级替代日课板**：F83 属性只使用 `DAILY_TASKS`（未满级日课板），
  `player.atMaxRealm` 时把 `d_break` 换成 `d_soul` 的换期板不在本批输入域内；
  `APEX_DAILY_SUBSTITUTE` 的既有判据仍单独守它。
- **界面 30 秒轮询窗口（B90）**：F84-① 只证明核心在跨日旧题上返回 `null`，
  `useToday()` 仍可能在零点后 ≤30 秒内把旧题显示在界面上；显示延迟是 B90 登记边界，
  不在核心属性内，也不把「界面不刷新」写成核心缺陷。
- **无题日作为今日题**：F84-②/③ 需要真实的 `DailyChallenge` 对象，故生成器避开
  2027-06-26 与 2030-01-09；这两天的无题分支由第四十八、四十九批与
  `dailyChallengeScanFuzz` / `dailyClockLaws` 覆盖。
- **视图与周期心跳接线**：`engine.ts` 的 30 秒周期换期、`HomeView`/`CelestialView` 的
  `dailyPending` 与按钮 `:disabled` 不在 `src/core/property/` 的执行域；本批属性直接
  调 `track` / `rolloverDailyIfNeeded` / `undertakeDaily`，视图接线由既有视图/fuzz 判据守。
- **F84 旧题路径的奖励与成功应战**：旧实现红点里的最小反例走到「返回战果、扣 15 道源」，
  旧实现的成功应战奖励路径同属 F84 缺陷，但核心修复已由 F84-① 的返回/账目断言挡住；
  本批不再为旧实现的每个胜负分支另写属性。

### 运行与范围

```text
bun run test -- src/core/property                  Test Files 88 passed (88) / Tests 168 passed (168)
                                                   （连续两次：10.16s、9.08s，两次结果一致）
bun run test -- <本批 2 spec>                       2 文件 / 5 tests 全绿（6.42s）
bun run type-check                                 exit=0
bunx vp lint <本批 2 spec>                         0 warning / 0 error
bunx vp fmt --check <本批 2 spec>                  All matched files use the correct format
bunx rumdl check docs/verification/property-tests.md  Success: No issues found
旧实现 worktree（3824e53f）                          2 文件：3 failed（F83-①②）/ 2 passed（F84-②③）
```

本批只新增 2 个文件（均在 `src/core/property/`）并更新本页；未改产品源码、旧 spec、
`package.json` / `vite.config.ts`，未提交 git。范围核对：

```text
git status --short   本批：M docs/verification/property-tests.md
                          ?? src/core/property/dailyTrackRolloverResidual.spec.ts
                          ?? src/core/property/dailyUndertakeGuardResidual.spec.ts
                     并行任务留下的 ?? src/core/formal/dailyRolloverLaws.spec.ts 等不属于本批
```

顺带修正文件统计表两行过期行数（`codexEarlyReturnEquivalence` 269 → 273、
`evictScanCacheEquivalence` 584 → 630）并把合计按 `wc -l` 重算（17070 → 18275，含本批
590 / 565 两行）；`docs-check` 的全局 spec 总数会因本批新增 2 个文件（及并行任务
的 1 个 formal spec）漂移：当前报全量 1151 → 1154、本作 1071 → 1074，
`README.md` / `docs/development.md` 按范围留给 Lead 统一收口。

## 第五十一批：日课已达层级与「已成」按钮优先级

`dailyRewardTier.spec.ts`（3 条）覆盖第八轮审计的两条日课/天道 UI 缺陷：

- 日课 `d_kill` 达成时记录 `daily.doneTiers[id] = playerTier()`；首页「已成」叠读
  `rewardTextAtTier(t.reward, doneTiers[id])`，不再用当前境界重算。炼气期实发
  灵石 24，升到化神后仍显示 24，不随境界漂移。换期清空 `doneTiers`。
- 今日天道按钮先判 `dailyDoneDay === daily.day`，再判 `challengeDaoShort`：
  「今日已成 + 道源不足」显示「今日已成,明日再会」，不再误报「尚差 15 道源」。
- 旧档没有 `doneTiers` 时退回当前层级（仅显示，不影响已入账）。

## 第五十二批：日钟改零点定时器（B90 收口）

`useToday()` 从 30 秒轮询改为「下一次本地零点」一次性定时器：`createTodayClock`
用 `nextLocalMidnightMs` 排到零点，触发后刷新日号并重排到再下一个零点；
`visibilitychange` 恢复可见时补一次对齐。跨零点窗口从 ≤30s 收到一个 tick，
平时也不反复触发消费方 computed。

- `dailyChallengeRollover.spec`：23:59:50 起，9 秒后仍为 20270624，10 秒后
  （零点）变 20270625；首页同时 `watch(today, () => rolloverDailyIfNeeded())`，
  日课卡跨零点不显示昨日全清。
- `formal/dailyClockLaws.spec` 的月界/年界/连续翻页/tick/stop 断言全部改为
  零点定时器语义；`dailyChallengeRollover` 与 `dailyClockLaws` 均通过。
- B90 从「30 秒显示延迟」收紧为「零点后最多一个 tick」。

## 第五十三批：悬赏空板与称号佩戴态边界收口

- `bountyDeskFields` 增加可选 `ordersTotal`：0 张订单时不再报「本榜 已交完」，
  改报「悬赏 空着 · 待换榜 / 悬赏板空着 · 换榜后再看」；四单全交仍走「已交完」。
  `MarketView` 传 `bounty.orders.length`；marketDesk.spec 增空板回归。
- `titleEntryState` 与 `petEntryState` 同底线：`!owned` 先于 `worn`，
  坏档 `{owned:false,worn:true}` 报「未获得」而非「佩戴中」；titlesDesk.spec 补守卫。
- 此前登记的 B18/B20/B89/B90/B91 均保持登记；本批只收这两条 UI 边界。

## 第五十四批：首页今日天道待办空闲求值

`HomeView` 的 `dailyPending` 由「渲染时 computed」改为「挂载/跨日时在
`requestIdleCallback` 里求值」：`todayChallenge(today.value)` 的 162.7ms
（首屏卷轴约 29%）不再挡首屏，空闲后再点亮「今日天道未做」；`watch(today)`
跨零点仍先换日课账并重排求值。`dailyChallengeRollover.spec` 补源码判据
（`requestIdleCallback` 与 `watch(today`/`rolloverDailyIfNeeded`）。

## 第五十五批：零点日钟与午夜边界属性化（B90）

`a1c46216` 把 `useToday()` 从 30 秒轮询改成「下一次本地零点」一次性定时器：
`createTodayClock` 用 `nextLocalMidnightMs` 排到零点，触发后刷新日号并重排到
再下一个零点。B90 原先登记为「界面零点后 ≤30s 显示昨日题」的轮询粒度边界，
本批把它连同新旧午夜边界写成**种子化属性**：随机本地日期 / 时刻、固定种子、
shrink，断言统一写成 `expect(() => assertProperty(...)).not.toThrow()`。产品源码、
旧 spec、`package.json` / `vite.config.ts` 均未改动；`dailyChallengeRollover.spec`
与 `formal/dailyClockLaws.spec` 的定向样例继续留着，两边分工见下。

### 属性清单与编号

| 编号 | 登记 | 属性文件 | 覆盖的性质（旧实现红点） |
| --- | --- | --- | --- |
| MC-1 | #132 / B90 配套 | `src/core/property/dailyClockMidnightResidual.spec.ts` | 任意 2020–2040 本地日与 0..86,399,999ms 时刻：`nextLocalMidnightMs` = 下一个本地零点；日号按独立日历 +1 天；零点前 1ms 仍属前一日；同一本地日的日首 / 日末都映射到同一零点；零点整再调用推进到再下一日零点。**旧实现红**：父提交 `f7c197b5` 没有 `nextLocalMidnightMs` 导出，旧 30 秒轮询也没有零点算式可排（属性在缺导出时直接报「未导出」） |
| MC-2 | #132 / B90 配套 | 同上 | 跨月 / 年 / 闰日 / 月末：随机月尾（1–11 月）、年末 12-31、闰日 2-29、2-28（平/闰年）× 随机时刻；断言下一个本地零点落在下一个日历日 00:00:00.000，独立核平年 2-28→3-1、闰年 2-28→2-29、闰日→3-1、月末→下月 1 日、年末→次年 1-1。**旧实现红**：父提交缺 `nextLocalMidnightMs`；红点在跨月 / 年 / 闰日的午夜边界算式 |
| MC-3 | #132 / B90 | 同上 | 任意本地日 × `msBeforeMidnight` 0..86,399,999（刻意覆盖旧 30s 窗口、最后一秒、0 点整、一般时刻）：零点前最后 1ms 仍为旧日；零点后 1 秒内必须翻到新日；翻后与当日同口径；同日内继续走 60s 不漂移。**旧实现红（30s 轮询）**：旧 API `createTodayClock(30_000, startMs)` 在零点后 1 秒仍报旧日；种子 643523 原始反例 `{year:2021,month:4,day:8,msBeforeMidnight:22683545}`，最小反例 `{year:2020,month:1,day:1,msBeforeMidnight:0}` —— 起点在零点前 1ms，跨零点 1 秒后日号仍是 20200101（应 20200102）；直接探针见下 |
| MC-4 | #132 / B90 | 同上 | `createTodayClock` 连续跨 1..5 个午夜（生成器偏向年末、闰日、普通月末窗口）：每次零点前 1ms 仍为前一日、零点后 1 秒内翻到下一日历日，逐日重排定时器都正确。**旧实现红（30s 轮询）**：种子 643524 原始反例 `{year:2037,month:3,day:30,msBeforeMidnight:5951,days:1}`，最小反例 `{year:2020,month:1,day:1,msBeforeMidnight:0,days:1}`，零点后 1 秒仍是 20200101（应 20200102） |
| MC-5 | 守卫（stop 冻结） | 同上 | 随机日期 / 时刻 × 1..4 日：`stop()` 后待触发定时器数为 0，重复 `stop()` 幂等；停钟后推进跨过 `days` 个午夜，日号冻结在起点日；反核系统时间确实走到后续日期，且定时器未再出现。**旧实现亦绿**：旧 `clearInterval` 同样能停钟（本属性只守停钟语义，不要求停钟前翻页） |
| MC-6 | 守卫（翻页后停钟） | 同上 | 先跨过一次零点（此时新实现已把定时器重排到下一零点）再 `stop()`：重排的定时器也被清掉，推进跨 `days` 个午夜日号冻结在翻页后的那一日。**停钟语义本身旧实现亦绿**；但本属性停在翻页之后，旧实现会先卡在零点后不翻页：种子 643526 原始反例 `{year:2040,month:5,day:2,msBeforeMidnight:26357224,days:1}`，最小反例 `{year:2020,month:1,day:1,msBeforeMidnight:0,days:1}` |

### 输入空间与收缩

```text
日期      2020-01-01..2040-12-31 的随机合法本地日（含 2020/24/28/32/36/40 闰年）
时刻      MC-1/MC-2 用 timeOfDayMs 0..86,399,999（含 0 点整与日末最后一毫秒）；
          MC-3..MC-6 用 msBeforeMidnight 0..86,399,999（0 = 下一个零点前 1ms，
          最大 = 当日 0 点整）
分布      MC-2 月尾 / 年末 / 闰日 / 2-28 四类；MC-3 旧 30s 轮询窗口（≤30s）/
          最后一秒 / 0 点整 / 一般时刻四类；MC-4 年末 / 闰日 / 普通月末窗口 ×
          1..5 日；MC-5/MC-6 任意日期时刻 × 1..4 日
收缩      shrinkNumbers 逐字段向小值走（年份到 2020、月到 1、日到 1、时刻到
          0 点 / 零点前 1ms、天数到 1），候选必须先过各自定义域过滤（合法日历、
          边界日域、时刻域、1..5 日），故最小反例仍参与判定；MC-3/MC-4/MC-6
          的旧实现最小反例都缩到 `2020-01-01` 零点前 1ms
防空转    MC-2 断言四类边界日都被随机输入走到；MC-3 断言四类时刻分布都被走到；
          MC-4 断言跨月 / 跨年 / 闰日三类午夜都被走过
```

### 旧实现红点（30 秒轮询，父提交 `f7c197b5`）

在 `f7c197b5`（`a1c46216` 的父提交）建 detached worktree，复制本 spec 并按旧实现
自己的签名 `createTodayClock(30_000, startMs)` 调用；父提交没有 `nextLocalMidnightMs`
导出，故只给旧 `time.ts` 补上 HEAD 的零点算式 shim 让 MC-1 / MC-2 可加载 ——
**旧日钟实现与旧 30 秒轮询 API 未改**，`node_modules` 软链回主工作区；未改共享
工作区的产品源码与旧 spec。结果：6 条属性 **3 failed / 3 passed**（exit=1）：

```text
MC-1  绿（补 shim 后）      MC-2  绿（补 shim 后）      MC-5  绿（stop 守卫）
MC-3  红：种子 643523；原始反例 {year:2021,month:4,day:8,msBeforeMidnight:22683545}
          最小反例 {year:2020,month:1,day:1,msBeforeMidnight:0}
          跨过本地零点 1 秒后日号仍是 20200101，应为 20200102
MC-4  红：种子 643524；原始反例 {year:2037,month:3,day:30,msBeforeMidnight:5951,days:1}
          最小反例 {year:2020,month:1,day:1,msBeforeMidnight:0,days:1}
          第 1 次跨过本地零点 1 秒后日号仍是 20200101，应为 20200102
MC-6  红：种子 643526；原始反例 {year:2040,month:5,day:2,msBeforeMidnight:26357224,days:1}
          最小反例 {year:2020,month:1,day:1,msBeforeMidnight:0,days:1}
          跨过本地零点 1 秒后日号仍是 20200101，应为 20200102
```

旧 30 秒轮询的直接探针（同一 worktree，旧 API，2027-06-24 23:59:50 起）：

```text
start=20270624 | +10s(本地零点)=20270624 | +11s=20270624 | +20s=20270624 | +30s=20270625
```

即零点后仍要等下一个 30 秒 tick（00:00:20）才翻日；新实现零点即翻，零前 1 秒内起表
则最迟在零点后 1 秒内翻。删除 worktree 后 `git worktree list` 只余主工作区与其他
并行任务的 worktree。

### 与 formal / 既有 spec / 视图判据的分工

```text
formal/dailyClockLaws DC-9     固定 25 个月 / 年界（零点前 10s 起）+ 连续 4 日 +
                               tick / 停钟的边界样例
dailyChallengeRollover.spec    23:59:50 起 9s / 10s 的固定样例与视图接线源码判据
本批                           随机日期 × 随机时刻 × 固定种子 + shrink：任意时刻到次日零点、
                               月末 / 年末 / 闰日 / 2-28 的日历推演、任意零点前偏移的翻页窗口
                               （含旧 30s 窗口与最后一秒）、连续 1..5 个午夜、停钟与重排定时器
```

### 未覆盖项

- **`useToday` / `visibilitychange` 恢复可见补对齐**：Node 测试环境无 `document`，
  浏览器事件与组件挂载 / 卸载接线不在 `src/core/property/` 执行域；视图挂载与
  `useToday()` 依赖由 `dailyChallengeRollover.spec` 的源码判据守。
- **后台标签页定时器节流**：假时钟按调度时刻直接推进，不模拟浏览器把后台定时器
  延后；「零点后最多一个 tick」以定时器按 delay 触发为前提（后台延迟是浏览器行为，
  不是核心契约）。
- **夏令时 / 非 Asia/Shanghai 时区**：本仓测试环境为 `Asia/Shanghai`（无夏令时），
  `msBeforeMidnight` 以 24 小时日长建模；DST 时区 23 / 25 小时的本地日未覆盖。
- **`nextLocalMidnightMs` 的非法输入**：NaN / ±Infinity / 越界年份不在生成器定义域；
  当前产品调用点只传 `Date.now()`，该函数也没有非法输入守卫。
- **旧实现的 `nextLocalMidnightMs` 缺失**：父提交没有该导出，MC-1 / MC-2 在父提交上
  只能以「缺导出」判红；红点实证来自补 shim 后 MC-3 / MC-4 / MC-6 的 30 秒轮询。

### 运行与范围

```text
bun run test -- src/core/property                   Test Files 89 passed (89) / Tests 174 passed (174)
                                                    （连续两次一致：5.63s、5.76s）
bun run test -- <本批 1 spec>                       1 文件 / 6 tests 全绿（26ms）
bun run type-check                                  exit=0
bunx vp lint <本批 1 spec>                          0 warning / 0 error
bunx vp fmt --check <本批 1 spec>                   All matched files use the correct format
bunx rumdl check docs/verification/property-tests.md  Success: No issues found
旧实现 worktree（f7c197b5，旧签名 30_000）           6 条：3 failed（MC-3/4/6）/ 3 passed（MC-1/2 shim 后 + MC-5）
```

本批只新增 1 个文件（`src/core/property/`）并更新本页；未改产品源码、旧 spec、
`package.json` / `vite.config.ts`，未提交 git。范围核对：

```text
git status --short   本批：M docs/verification/property-tests.md
                          ?? src/core/property/dailyClockMidnightResidual.spec.ts
                     并行任务留下：M docs/verification/invariants.md
                          ?? src/core/formal/localMidnightClockLaws.spec.ts（不属于本批）
```

文件统计表已按 `wc -l` 重算（新增本批 818 行；合计 18275 → 19093，spec 数 88 → 89；
页首与结论的 88 / 131 / 118 / 114 / 73 同步为 89 / 132 / 119 / 115 / 74）。
`bun scripts/docs-check.mjs` 当前 exit=1：仅 `README.md` / `docs/development.md`
的规模数报旧值（全量 1155 → 1157、本作 1075 → 1077）—— 本批贡献 1 个 property
spec、并行任务贡献 1 个 formal spec；按范围留给 Lead 统一收口。

## 第五十六批：新增落盘字段反例搜猎（fuzz31：F85 / F86 / B92）

`src/core/fuzz/newSaveFieldsFuzz.spec.ts`（18 条）对最近新增的三处落盘字段及其消费侧做
坏形状 / 边界搜猎：`quests.daily.doneTiers`、`reincarnation.insightSettled` 与
`player.heritageUses`。全部走真 Pinia、真
`importSaveText → bootStores → sanitizeOfflineInputs` 链（17 站修形）与 HomeView 已成行
同式（`rewardTextAtTier(t.reward, doneTiers?.[t.id] ?? playerTier())`）。本批搜出并
修复 **2 条真缺陷 + 1 条边界收紧**：F85（同期 `rolloverDaily` 清空 `doneTiers`）、
F86（非布尔坏 `insightSettled` 触发旧档补账）、B92（`doneTiers` 小数 / 越界值原样入档）；
另确认 2 条既有边界（旧档回退当前层级、重复 done id），并顺手收掉 O-1（TrialPanel 无题
文案改读 `attempts.length`）。产品源码改了 `src/stores/quests.ts`、`src/stores/player.ts`
的最小三处与 `src/components/celestial/TrialPanel.vue` 一处文案，未提交 git。

### 输入空间

```text
doneTiers       顶层：缺栏 / {} / null / 数组 / 字符串 / 数字 / 布尔 / own 原型键对象 /
                转原始值炸弹 {"toString":null}
                值：0 / -0 / 0.5 / 1.5 / 20.9 / 21 / 21.5 / 5e-324 / -1 / -1e9 / NaN /
                    ±Infinity / 1e308 / MAX_VALUE / "5" / "x" / null / true / [] / [5] /
                    {} / {"toString":null}
                键：done id / 非 done id / 未知 id / constructor / __proto__
done            正常 / 重复 id / 未知 id / 非数组 / 缺栏
insightSettled  缺栏 / false / true / 0 / 1 / "true" / "false" / "x" / {} / [] / null /
                NaN / {"toString":null}
insight         缺栏 / 0 / 正数 7·42 / -1 / "42" / null / 对象 / 非有限（坏标记下 42 保留、缺/坏归 0）
count           0 / 3 / 7 / 100 / 1000 / 1e308 / -1 / "3"
heritageUses    整片 null / 数组 / 字符串 / 数字；danxin / yuanying / shouzhuo ×
                字符串数字（"2" / " 2 " / "2.9" / "0.5" / "1e999" / "Infinity" /
                "-1" / "0x10" / "" / " "）、负数、小数、1e308、NaN、±Infinity、
                对象 / 数组 / 布尔 / 未知 id / own 原型键
HomeView        源码绑定（已成叠读 dailyDoneReward、未做叠读 rewardText）+ 修形后逐行
                渲染 + rewardTextAtTier 对数字域坏值不抛
```

种子化整链部分：固定种子 `20261215`、160 组，三处字段交叉随机坏形状，每组走真导入链、
校 17 站零失败、目标字段值域闭合、HomeView 消费不抛、`sanitizeOfflineInputs()` 连跑
两次 / 三次目标快照相等；另断言坏标记 / 旧档 / 字符串数字 / 坏 doneTiers 四类输入都被
实际走到（防空转）。

### 发现列表与最小复现

#### F85 · 同一期 `rolloverDaily` 清空 `doneTiers` 而保留 `done`（已修）

**位置**：`src/stores/quests.ts:368-383`（旧实现无条件 `doneTiers: {}`）。

**最小复现**（真 Pinia，非坏档）：

```text
quests.daily = { date: "2026-12-15", base: { kills: 3 }, done: ["d_kill"], doneTiers: { d_kill: 1 } }
quests.rolloverDaily("2026-12-15", false)
旧实现：done 仍是 ["d_kill"]、doneTiers 变 {}；新实现：三者原样保留
```

另一条真流程最小复现：炼气期（tier 1）完成 `d_kill` → `track("kills", 1)` 记
`doneTiers.d_kill = 1`（实发灵石 24）→ `player.major = 5` → 同一期调用
`quests.rolloverDaily(todayStr(), false)` → 旧实现 `doneTiers` 变 `{}`，HomeView 回退
`playerTier() = 11`，已成行文案从「灵石 24」漂成「灵石 1.471万」；新实现仍是 24，
真正换期（`2026-12-16`）才清空。

**可达性与影响**：`progress.ts` 的 `rolloverDailyIfNeeded()` 有 `daily.date !== today`
守卫，现网 UI 路径不触发；但 `rolloverDaily` 是公开 store 方法，注释写明「换期幂等由库
保证」（`packages/engine/src/tasks.ts:87-94` 同期原样返回），任何同期调用 / 测试夹具
都会使已成行失去达成时层级、随当前境界重新定价（重新打开 f7c197b5 修掉的展示漂移）。

**修复**：只在新期号与旧期号不同、或本轮 `done` 已空时清空 `doneTiers`；同期调用保留
旧 tier 表。回归在 `newSaveFieldsFuzz.spec.ts` 的 F85 两条（直接幂等 + 真结算升境）。

#### F86 · 非布尔坏 `insightSettled` 被当成未决旧档，凭空补 `count × 14`（已修）

**位置**：`src/stores/player.ts:143-146,1236`（旧判据 `r?.insightSettled === true`）。

**最小复现**（真导入链，17 站零失败）：

```text
{ game: { started: true },
  player: { major: 3, reincarnation: { count: 3, insight: 0, insightSettled: 1 } } }
旧实现：insight = 42（= count × 14），settled = true；新实现：insight = 0、settled = true
坏标记 "true" / {} / [] / null / 0 / "x" / {"toString":null} 同样旧实现补 42
```

`insight` 缺栏 + 坏标记旧实现也补 42；新实现把坏标记视为已决：有效 raw `insight`
（如 42）保留为 42、不补账；`insight` 为 0 / 缺栏 / 负数 / 字符串 / null 时归 0。
对照：标记缺栏或严格 `false` 时 `insight` 0 / 缺栏仍补一次
`legacyInsightOf(3) = 42`（真旧档，`count=3`），真 `false` 未被误当坏值；严格 `true`
已决不补；`count = 1e308` 夹到 1000 后旧档最多补 14000 且二次加载不叠加。

**可达性与影响**：需坏档 / 手改 / 导入（正常新档只写 boolean）；坏标记把
`count × 14` 永久写进宿慧存量，影响转世阶段门槛与资质地板，最高 14000 点。现有 BR-5
只枚举 `insightSettled ∈ {false, true}` 的布尔域，未覆盖坏形状标记。

**修复**：`insightOnSave` 只把「缺栏 / 严格 `false`」当未决旧档（`insight` 0 / 缺栏补
一次）；严格 `true` 与**其他任何存在但非 boolean 的坏标记**一律按已决处理：`insight`
用 raw 修形值（有限非负保留、缺栏 / 坏值归 0）、`settled = true`、不补账。回归覆盖
10 个坏标记 × 6 种 insight（42 / 0 / -1 / `"42"` / null / 缺栏）= 60 格、旧档 / 已决
12 格、真导入链 7 个坏标记 + 4 个坏标记 `insight=42` 保留 + 旧档重载只补一次。

#### B92 · `doneTiers` 小数 / 越界值原样入档（已收紧）

**位置**：`src/stores/quests.ts:156-168`（旧实现只筛 `done.includes(id) && tier > 0`）。

**最小复现**：

```text
done = ["d_kill", "d_up"]，doneTiers = { d_kill: 1.5, d_up: 1e308 }
旧修形：{ d_kill: 1.5, d_up: 1e308 }，rewardTextAtTier 显示
        「灵石 33.1」/「灵石 2.40e2.7875360095282894e+307」
新修形：{ d_kill: 1, d_up: 20 }（floor + 夹进 (0, 20]），文案为有限正整数折实
```

**口径说明**：`playerTier()` 实际是 `Math.min(20, major×2+1+(sub≥5?1:0))`
（`src/core/progress.ts:81-84`），最大 **20**（`mainAchievementCrossFuzz.spec.ts:14`
注释亦写「封顶 20」），不是 21；故 `MAX_DAILY_DONE_TIER = 20`
（`src/stores/quests.ts:45`）。`0.5` / `5e-324` floor 后为 0 丢弃；非有限 / 字符串 /
对象 / 数组 / 布尔 / 非 done id 全部丢弃；正常整数 1..20 原样保留。

**消费侧**：HomeView 源码仍绑定
`quests.daily.doneTiers?.[t.id] ?? playerTier()`，已成叠调 `dailyDoneReward(t)`、未做叠
仍调 `rewardText(t.reward)`。修形后任意 `doneTiers` 形状（含缺栏 / null / 数组 / 炸弹 /
NaN / 越界）逐行调用 `rewardTextAtTier` 都不抛、文案不含 `NaN`/`Infinity`/`undefined`；
`rewardTextAtTier` 对数字域极端值（NaN、±Infinity、负数、1e308）同样不抛。

#### O-1 · TrialPanel 无题文案改读 `attempts.length`（顺手收口）

**位置**：`src/components/celestial/TrialPanel.vue:68`（原写死「十六道候选」）；数量来自
`CelestialView.vue:541-544` 的 `dailyAttempts = dailyCandidates(today)`。

**最小复现 / 改动**：

```text
旧文案：今日无题 —— 十六道候选皆未成题,天道今日不设题,明日再会。
新文案：今日无题 —— {{ attempts.length }} 道候选皆未成题,天道今日不设题,明日再会。
```

当前无题日 `attempts.length` 为 16；以后候选上限（`dailyChallenge.ts` 的 16 次循环）
若调整，文案随实际轨迹长度走，不再与常量各写一份。**现有测试**：
`dailyChallengeRollover` / `ui/celestialDesk` / `core/dataTextAudit` /
`fuzz/dailyChallengeScanFuzz` / `formal/dailyClockLaws` / `fuzz/dailyUndertakeFuzz`
6 文件 / 134 tests 复核全绿；本批 spec 新增 O-1 源判据（不含「十六道候选」、含
`{{ attempts.length }} 道候选皆未成题`、保留「今日无题」与 `v-for="a in attempts"`）。

### 边界与误报排除（不另算新缺陷）

- **旧档缺 `doneTiers` 回退当前层级**：修形补 `{}`，HomeView 回退 `playerTier()`；
  与 `copy-vs-settlement.md` 已登记的旧档边界一致（只影响展示，不影响已入账，不编造
  更高实发）。本批用 `行 done=true + doneTiers={} + player.major=5` 钉住该回退，不写成
  新缺陷。
- **重复 done id**：`done = ["d_kill","d_kill"]` 在修形后仍保留重复元素，但
  `claimed` 用 `includes` 判定：`dailyRowsOf` 每个任务只出一行，`settleDailies`
  返回 `settled=[]`，`doneTiers` 是 `Record` 天然按 id 去重。无重复结算 / 重复行。
- **`doneTiers` own 原型键**：`__proto__` 键在 `asNumberRecord` 的赋值上被原型 setter
  吸收、`constructor` 仅在 done 列表包含时保留；两者都只留在普通对象里，不污染
  `Object.prototype`，也不被 HomeView 读到。
- **`rewardTextAtTier` 非 number 直调**：签名是 `tier: number`，若绕过类型/修形直接
  传 `{"toString":null}` 会抛 ToPrimitive；落盘路径经 sanitize 后只会有有限整数
  1..20 传入，HomeView 不可达，本批不扩函数签名。
- **`heritageUses` 既有口径**：本批复跑 SF-8/SF-9 域（字符串数字按 Number 语义兼容、
  floor、按传承上限钳、未知 id / 对象 / 数组 / 布尔 / 非有限丢弃、二次修形幂等）
  与整链幂等；未发现新缺陷，相关修复仍归 F71 / SF-8。
- **误报排除**：`doneTiers` 顶层 `undefined` 是 JS 缺栏而非 JSON 值（信封里会被
  `JSON.stringify` 省略），与 null 结论同为 `{}`；`done` 中未知 id 本身早已由引擎的
  `claimed` 成员检查吸收，本批不将其算作新边界。

### 故障注入（旧实现真实装回，跑完已恢复）

三处产品修复各做一次临时回退，仅跑本批 spec；恢复后重跑全绿，恢复后
`sha256sum` 与备份一致：

| 注入 | 本批 spec 当场报出 |
| --- | --- |
| `stores/quests.ts` 的 `rolloverDaily` 改回无条件 `doneTiers: {}` | 2 failed / 16 passed：F85「同一期 rolloverDaily 必须幂等」与「同期换期后 tier 丢了: expected undefined to be 1」 |
| `stores/player.ts` 的 `insightOnSave` 改回 `(raw, count, settled)` 且调用传 `r?.insightSettled === true` | 2 failed / 16 passed：F86「坏标记 1 + insight 0 不应补账且应保留有效 raw: expected 42 to be +0」与真导入链「坏标记 1 不得补 count×14: expected 42 to be +0」 |
| `stores/quests.ts` 的 doneTiers 修形改回只筛 `tier > 0` | 3 failed / 15 passed：B92「越界 21 ... expected 21 to be less than or equal to 20」、整链幂等「expected { d_kill: 1.5 } to deeply equal { d_kill: 1 }」、随机 fuzz「d_up 的 tier 不是整数 (1.5)」 |

另外 spec 内还有三条**旧行为注入用例**（F85 旧 `rolloverDaily` 清空、F86 旧标记判定
补 42、B92 旧修形保留 1.5/1e308）常驻运行，作为回归判别力的可执行记录。

### 运行与范围

```text
bun run test -- src/core/fuzz/newSaveFieldsFuzz.spec.ts   1 文件 / 18 tests 全绿（约 1.4s）
bun run test -- src/core/fuzz                             82 文件 / 727 tests 全绿（27.91s）
bun run test -- <本批 + 日课/坏档相关 7 spec>              7 文件 / 75 tests 全绿（12.67s）
bun run test -- <本批 + O-1 相关 6 spec>                  6 文件 / 134 tests 全绿（17.49s）
bun run test -- <日课/玩家/修形/属性相关 10 spec>          10 文件 / 351 tests 全绿（8.46s）
bun run test -- src/core/formal src/core/property         134 文件 / 528 tests 全绿（18.30s）
bun run type-check                                       exit=0
bunx vp lint src/stores/quests.ts src/stores/player.ts src/components/celestial/TrialPanel.vue src/core/fuzz/newSaveFieldsFuzz.spec.ts
                                                         0 warning / 0 error
bunx vp fmt --check <同上 4 文件>                          All matched files use the correct format
bunx rumdl check docs/verification/property-tests.md docs/verification/invariants.md
                                                          Success: No issues found
```

范围证据（未提交 git；产品改动仅 F85 / F86 / B92 三处最小修形与 O-1 文案一处，其余为
spec 与两页登记）：

```text
$ git status --short
 M docs/verification/invariants.md
 M docs/verification/property-tests.md
 M src/components/celestial/TrialPanel.vue
 M src/stores/player.ts
 M src/stores/quests.ts
?? src/core/fuzz/newSaveFieldsFuzz.spec.ts
```

本批只改 3 个产品文件（`quests.ts` 的 doneTiers 修形与 `rolloverDaily`、`player.ts`
的 `insightOnSave` 与调用点、`TrialPanel.vue` 的 O-1 文案一处）、新增 1 个 fuzz spec
并更新两页登记；未改旧 spec、
`package.json` / `vite.config.ts`，未提交 git。`README.md` / `docs/development.md` 的
spec 计数漂移（本批新增 1 个 fuzz spec：全量 1157 → 1158、本作 1077 → 1078；
`docs-check` 当前 exit=1 仅报这两处）按范围留给 Lead 收口。

## 第五十七批：日课板块按当日开盘定住（B18）

`dailyBoardSwitch.spec.ts`（4 条）收口 B18：

- `quests.daily.apex` 在**换期那一刻**按 `atMaxRealm` 记下当日板块；同日再调用
  `rolloverDaily`（幂等空操作）不切换板块，`checkDaily` 与首页 `dailyRowsOf`
  都读 `daily.apex ?? player.atMaxRealm`。
- 当天先领常规板再突破到满级，不再切到满级板额外领取 `d_soul`；新的一天
  才按当下满级状态选板，满级板正常结算 `d_soul`。
- 旧档无 `apex` 时退回当前 `atMaxRealm`（首次换期后落盘）；`setDailyState`
  保留 `apex`；`doneTiers` 的同期保留逻辑不变。

## 第五十八批：暂停/重置/只读生命周期（第九轮审计 D1~D4）

`lifecycleAuditResidual.spec.ts`（4 条）收口第九轮审计四条真缺陷：

- **D1 暂停所有权**：`SettingsView` 所有暂停/恢复收进 `syncEnginePause()`：
  `resetConfirm || importConfirm || importReading` 任一为真就保持挂起；读档途中
  卸载置 `settingsDisposed` 并 resume，迟到的 onload 不再挂起引擎；关导入框
  不会把仍开着的重置框放行。
- **D2 只读页跨零点**：`rolloverDailyIfNeeded` 在 `saveReader` 为真时直接返回，
  不再改 `quests.daily`、不再被写盘闸拦下后误报「这一步没有保存」。
- **D3 席位空出横幅**：`startWriterWatch` 不再探到一次空出就停表，每拍按
  `saveWriterFree()` 当下结论更新 `writerFreed`，只在 false→true 翻转时提示；
  被拦下写入的 toast 在 `writerFreed` 为真时改说「刷新后才会成为写者」。
- **D4 清档失败回滚**：`clearOwnedSaveKeys` 先快照整个本作键域；清不干净时把
  已删分片恢复再回报 false，`resetGame` 的「清档没有执行」不再留下半档。
  `clearSave.spec` 的枚举失效断言同步改为「已删分片回滚保留」。

## 第五十九批：清档失败回滚属性（D4）

`property/clearSaveRollbackResidual.spec.ts`（1 条，400 组种子化）：

- 输入：随机本作分片 0..5（`game/player/resources/quests/endgame` 随机在场）+
  同源他站键 0..3 + 随机失败键集合；
- 判据：`clearAllSave()` 为 true ⇒ 本作键全部移除；为 false ⇒ 磁盘逐键等于调用前；
  两种结果都不得误伤他站键；
- 成功样本 >40、失败回滚样本 >40，总 400 组；旧实现「失败不恢复已删分片」
  会在失败分支违反「逐键等于调用前」。

登记：属性目录 90 spec；与第五十八批 D4 回归互补（回归钉死最小反例，属性扫随机域）。

## 第六十批：只读页快捷键钟（第九轮审计观察）

`useToday` 在 `saveReader` 为真时把日号冻在打开快照那一刻（`frozenDay`）；
迟到翻只读时也冻在翻转当刻。这样只读页跨零点不会把今日天道/日课卡滚到一张
本页永远写不回去的今日账（`rolloverDailyIfNeeded` 已按 D2 直接返回）。
`lifecycleAuditResidual.spec` 补三条源码判据；写者页仍按本地零点定时器翻页。

## 第六十一批：开场/转世/突破审计（第十轮 D1~D5）

`audit10Residual.spec.ts`（7 条）收口第十轮审计：

- **D1**：`ReincarnationDialog` 回照、择生两程各加「暂不往生，留在本世」；
  `cancelRebirth` 只清 `ui.reincarnation`，不落账；寿终路径清掉 view 后回到辞世屏。
- **D2**：`confirmReincarnation` 调 `showOfflineSummary(null)`，旧世离线回执随旧世收卷。
- **D3**：`game.sanitize` 校验 `createProfile` 的 roots（元素须在 `ELEMENTS`、资质有限）、
  `gradeName`、`growthMult>0`；坏形状整份丢弃，建号页重掷。
- **D4**：`BreakthroughResultDialog` 仅成功时印「前境 → 后境」；失败只印当前境。
- **D5**：道号输入框占位符改为「留白沿用「旧号」」，不再显示新草稿。
- B10（字数与码元口径）、B11（exportedAt 两处口径）、B12（坏片提示内存态）、
  B13（「功法回一层」措辞）按边界登记，未改产品。

## 第六十二批：第十轮观察收口

- **W1 欢迎页转场定时器**：`confirmStart` 的 2.5s `setTimeout` 收进 `startTimer`，
  组件卸载与重复确认都会 `clearTimeout`；失败/离开后不再追着跳 `/create`。
  `lifecycleAuditResidual.spec` 补源码判据。
- **B13 往生文案**：`RebirthDialog` 的「功法回一层」改为「未带走的功法回一层」，
  在百世老修（留一部）与大乘道统（原样带走）下不再绝对撒谎；
  `ReincarnationDialog` 的 `gongfaKeep` 行早已按 `keepAll/keepOneId` 分支。

## 第六十三批：道号长度按码点（B10）

- `utils/nameLimit` 新增 `clipName` / `nameLength`：按 Unicode 码点裁剪与计数，
  不再用 UTF-16 `slice`；`player.setName`、读档修形、建号页、转世页统一走它；
  建号页与转世页去掉 `:maxlength`，改为 `@input` 时按码点裁剪。
- 计数文案读 `PLAYER_NAME_MAX` / `NAME_MAX`，不再写死 8；`audit10Residual`
  覆盖「10 个 emoji → 8 个完整码点」「setName 同口径」「两页不再用 maxlength」。

## 第六十四批：缺 exportedAt 的档两处同判（B11）

- `inspectImportText` 不再把 `exportedAt` 当门槛：缺/坏时返回 `exportedAt: null`，
  确认框照常摊开底细；`validateImportPayload` 本来就不查它，故设置页与欢迎页
  对同一份文件给出同一结论（此前设置页拒收、欢迎页接受）。
- `ImportInspect.exportedAt` 改为可空；设置页只在有值时印「导出 <时间>」。
- `audit10Residual.spec` 补「缺 exportedAt：校验放行 / inspect 非空 / exportedAt=null /
  界面条件渲染」回归。

## 第六十五批：坏片提示跨重启保留（B12）

- `preflightScan` 首次隔离坏分片后，下一次启动扫不到坏片，`corruptedNotice`
  只剩内存态、「知道了」之前重启就消失（`game` 坏片时设置页还被挡在欢迎页）。
- 本作键域内新增 `xuanshu.notice.corrupt` 作持久备注：`rememberCorruptedNotice`
  合并上次 + 本次坏片，`recallCorruptedNotice` 启动读回，设置页「知道了」调
  `forgetCorruptedNotice` 清掉；重置/导入随本作键域一起清理。
- `audit10Residual.spec` 补 remember/recall/forget 往返与坏值回空、main/settings
  读写同源判据。

## 第六十六批：B10/B11 残余收口

- **B11 残余**：`data.player` 为非对象原始值（`5` / `"bad"`）时，`importRejectReason`
  拒绝而 `inspectImportText` 原先仍给可点确认框；现在 `missingCritical` 计入
  `player` 原始值，与校验同判。`audit10Residual` 补 `player=5 → missingCritical=true`。
- **B10 残余**：构筑名/挑战名也在用 `:maxlength="NAME_MAX"` 与 UTF-16
  `slice(0, NAME_MAX)`；`loadoutService`/`stores/loadouts` 改 `clipName`，
  `BuildView`/`TrialPanel` 去掉 maxlength、`@input` 按码点裁剪。
  `audit10Residual` 补源判据。

## 第六十七批：任务/成就/收藏/历世审计（第十一轮 D1~D6）

`audit11Residual.spec.ts`（7 条）收口第十一轮审计：

- **D1 灵兽跨世清零**：`player.rebirth` 调 `quests.resetPetsForRebirth()`，清
  `collections.pet` / `petCompanions` / `petMoments` / `collectedMoment` 的 `pet:*`；
  旧兽不能再被 `setPet` 唤回。
- **D2 结缘时刻同源**：`collect("pet")` 即写 `petMoments`；`recordPetCompanion`
  不覆盖更早已有时刻；旧档 sanitize 在收录时刻与结缘时刻之间双向补齐。
- **D3 转世天赋道历**：`collect("talent")` 移到 `player.rebirth` 之后，记在新世/起始岁。
- **D4 旧档无时刻计数**：`chronicleLegacyCount` 接受 owned 清单，缺时刻的
  图鉴/名号/灵兽条目也计入；`LegacyView` 传三份 owned。
- **D5 主线赏格预览**：`mainRewardTier` 对 `realm` 与 `realm_X_Y` 目标按达成后
  境界折实，`rewardTextAtTier` 与实发同源。
- **D6 往生暂停**：`ReincarnationDialog` 在 view/deathDialog 打开期间 `engine.pause`，
  仅恢复自己挂起的那一次，快照与确认落账不再被弹窗期间的时间推进打穿。
- D7（品质成就「现持」读历世峰值）、D8（nextStep 指向无领取动作的收藏）与
  B-apex/B-linggen 按边界登记，未改产品。

## 第六十八批：审计边界收口（D7 / B-apex）

- **D7 品质成就文案**：进度读的是历世峰值 `qualityPeak`，达成前写「曾持」而非
  「现持」（分解后不再被读成此刻持有）；`achievementProgress.spec` 同步。
- **B-apex 旧档板块反推**：`apexOfDaily` 在 `daily.apex` 缺失时从已领任务反推
  （`d_soul` → 满级板、`d_break` → 常规板，认不出才用当前 `atMaxRealm`）；
  `checkDaily` 与首页 `dailyRowsOf` 都改用该函数，旧档转世/突破当天不再多领一条。
  `dailyBoardSwitch.spec` 补 `apexOfDaily` 三态回归。

## 第六十九批：眉批不再提示「有赏未领」（D8）

- 本作所有奖励自动入账、收藏页没有领取动作；`nextStep` 仍会在主线完成态输出
  「有赏未领」并指向 collection，玩家去了无事可做。
- 修复：从 `NextStepInput` 与 `useNextStep` 删除 `rewardReady` 分支与来源；
  眉批只保留真正可执行的动作（际遇/历练/破境/洞府/法宝/装备/破境条件/终局）。
  `nextStep.spec`、`nextStepSamePageFallback.spec`、`nextStepSources.spec` 同步，
  同页回退用例改用洞府收账作为非本页建议。

## 第七十批：旧档补账不编当前道历（B-backfill）

- `collect` / `ownTitle` 的时刻参数改为可空：`null` 表示「旧档补录、没有那一刻」，
  不写 `collectedMoment` / `titleMoments`，年谱与图鉴照实显示「早年收录」。
- `progress.collect` 增加 `legacy` 参数；`syncLearnedGongfa`、`seedLoreIfNeeded` 的
  旧丹/旧方补录、`checkStateAchievements` 的称号回填都传 legacy/null；新获得仍记当前道历。
- `audit11Residual.spec` 补「旧功法补录但不写 collectedMoment」回归。

## 第七十一批：旧档最早可测世（B-linggen）

- 旧档缺早期履历时，灵根对照写「第一世」、足迹/节奏写「首世」，会把最早可测的那一世
  冒称第一世。灵根对照改为「第 {{ first.index }} 世」；足迹/节奏的「首世」改为「起点」
  （比起点深/浅/同境、多活/少活、快/慢、同速），不再暗示从第一世起算。
- `audit11Residual.spec` 补源码判据；`lifeFootprint.spec`/`lifePace.spec` 同步措辞。

## 第七十二批：设置/主题/音频/键盘/导航审计（第十二轮 D1~D7）

`audit12Residual.spec.ts`（8 条）收口第十二轮审计：

- **D1**：`App` 把 `reduce-motion` 类同步到 `html`，Teleport 到 body 的弹窗/提示/浮层也受
  CSS 减少动效约束；
- **D2**：新增 `ui/motionPrefs.reducedMotionActive`（设置开或系统 prefers-reduced-motion），
  灵根鉴定、欢迎页 2.5s 传送门、世界卷轴 2.8s 都不再在减少动效下硬等；
- **D3**：`App` 在 Enter/Space 激活按钮时同样 `unlockAudio()/playSfx("click")`，键盘用户可解锁音频；
- **D4**：音频 init/start 失败经 `notify` 提示并 `recordRuntimeDiagnostic` 留痕，重试成功后可再报；
- **D5**：触感主读数在减少动效时写「开 · 减少动效中，触感暂关」，不与下方说明打架；
- **D6**：`FolioPageHeader` 的 `backLabel === "返回"` 时 aria-label 只写「返回」；
- **D7**：`DesktopSpine` 按 `(pointer: fine)` 决定是否显示 Ctrl K 提示与 aria-label。

## 第七十三批：第十二轮边界收口（B1/B7）

- **B1 设备偏好不入存档键域**：`xuanshu.boot-theme`（首帧主题锁）与
  `xuanshu.swSeenVersion`（更新提示记账）从 `isSaveOwnedKey` 排除；导入/清档
  不再把它们一并清掉，首帧不闪亮、已提示版本不重复弹。
- **B7 音量 NaN**：`safeAudioVolume` 对非数字/NaN/Infinity 落 0，超界夹 `[0, 1]`；
  `configureAudio` 改走它，NaN 不再穿过 `Math.min/max` 让音量链失效。
- `audit12Residual.spec` 补 `safeAudioVolume` 六档与「清档保留设备偏好键」回归。

## 第七十四批：第十二轮边界收口（B3/B5）

- **B3 设置写入口径**：设置页注脚由「改动即时写入本机设置」改为「改动会自动保存到
  本机设置」——实际走 `SAVE_FLUSH_MS=5000` 节流与 pagehide/visibility 冲盘，不冒称即时。
- **B5 玄枢图当前项**：搜索结果 `RouterLink` 显式绑 `:aria-current="isCurrentResult(result) ? 'page' : undefined"`，
  与 `data-atlas-result-current` / 「在」标记同源，不再由 RouterLink 自带的同路由判定分叉。
- `audit12Residual.spec` 补两条源判据。

## 第七十五批：战斗/历练/秘境/突破/渡劫审计（第十三轮 D1/D3/D4/D5/D6）

`audit13Residual.spec.ts`（5 条）收口第十三轮的高优先修复：

- **D1 场间回血**：`fightStep` 的 carriedHp 只加 `world.healBetweenPct`，不再乘
  `healMult`；血契等只折战斗内治疗（healSelf），不再意外封掉场间回血。
- **D3 整趟产出**：`exploreModeRow` 接 `expectedWins`，材料/装备/丹药/溢出都按
  预计能赢的场次算；p=0 时整趟产出为 0。`AdventureView` 传 `viability.expectedWins`。
- **D4 事件收益进产出**：`AdventureView` 先算 `rewardTotal = rewardLineFor(...).total`，
  三个 expected* 都读它，妖潮等区域事件不再只进「收益 ×1.2」格。
- **D5 失败弹窗**：`prepUsed` 由无劫分支实际 `breakthroughPrepState().ready` 决定；
  渡劫失败/本来没准备不再印「下一次突破仍需重新准备」。
- **D2 首领位置**：`tripViability` 接 `winsBefore` / `cleared`，`simulateTrip` 按累计
  胜场判断下一战是否首领（`winsBefore=10` 时下一战即首领），已靖不再出首领；
  `tripViabilityText` 用 `bossIn` 说「下一战即是此地之主 / 再胜 N 场遇首领」，不再
  恒说「攒到第 10 胜就断」；`AdventureView` 传 `adventure.winsIn` 与 `cleared`。
- **D6 远征推演**：`forecastExpedition` 的玩家推演 opts 传
  `perWinPlayerMods: perWinModsOf(daoPath)`，与实战逐胜叠层同源；「可行流派」
  仍走 `baseOpts`（旧标准模拟口径不被玩家道途污染）。
- **D7 逆旅契敌阶**：`offline.ts` 两处 `makeEnemySnap` 与 `AdventureView.tripFoeSnaps`
  都改为 `region.tier + lifeTrialEnemyTierBonus()`，与在线 `exploration.ts` 同源；
  离线/出行窗不再按低一层敌群算。
- **D8 劫日 relief**：`bestDayToBreakThrough` 增加可选 `reliefOf(weatherId)`；
  `BreakthroughCard` 按当日 `tribulationKindFor` 重算灵根解法，不再把今日劫型的
  relief 套给未来日。
- **D9 择日日序**：`BreakthroughCard` 只 `slice(1)` 去掉今天第一条，不再按
  `id !== todayId` 过滤所有重复天时；后面的日子不再被报早。

## 第七十六批：第十三轮边界 B3 超长战报回放

- `CombatPanel` 的 `displayed` 只留最近 100 行；此前 `playbackDone` 与「N/100 行」
  都读 `displayed.length`，超过 100 行的战斗会在第 100 行提前判播完、隐藏「跳过」、
  计数停在 100/100，而回放仍在继续。
- 新增 `playedCount` 跟踪实际播到第几条：`playbackDone = playedCount >= total`
  （total 为完整日志长度）；计数读 `Math.min(playedCount, battleLogTotal)`；
  instant/reset 同步置为 entries.length / 0。
- `audit13Residual.spec` 补源判据。

## 第七十七批：古墓 eventMult 接线（B1）

- `RegionEventDef.eventMult`（古墓开启 1.5）此前只声明、零消费。`exploreEventChance`
  增加可选第四参 `eventMult`（默认 1）；在线战斗、离线结算、出行窗三处都从
  `player.currentRegionEvent` 取到 `regionEventDef(...).eventMult` 传入。
- 激活古墓时际遇率确为基准的 ×1.5；`audit13Residual.spec` 补「古墓激活 +
  1.5 倍率」与三处调用点源判据。

## 第七十八批：远征/虚界按钮与 core 拒绝同源（B4）

- 未择道途时，普通天界/虚界的「启程」与底部「启程」按钮原先仍可点，点了才被
  `startWorldExpedition` 拒绝；现在一律置灰并写「先择道途」。
- 虚界远征在途时，两个「再窥」按钮原先仍可点，点了才被 `rerollVoidWorld` 拒绝；
  新增 `voidRerollLocked = endgame.worldRun?.worldId === "void"`，置灰并写「远征在途」。
- 无可付道源时仍保留原「尚差 N 道源」；`audit13Residual.spec` 补源判据。

## 第七十九批：存档/导入导出/重置/离线审计（第十四轮 D3~D7）

`audit14Residual.spec.ts`（5 条）收口第十四轮的高优先修复：

- **D6 离线首领计数**：`offline.ts` 首领战也 `track("battles")`，与在线每场同源。
- **D3 离线会话器灵尘**：`trip` 累计 `dust`（普通战/回收/溢出/首领），并在会话收尾写入
  `session.dustGain`；`CombatPanel` 与 `sessionHaulText` 不再少报。
- **D4 离线走满收尾**：先合并本段 `sessionWins/Losses/events/trip` 进当前会话，再走
  `stopExploration("complete")`，写 `lastTrip`、清 `pendingEvent`、记 `explores`；
  否则 `lastTrip` 会读到收尾前的旧会话。
- **D7 导入保留坏档**：`clearOwnedSaveKeys(true)` 保留 `corrupt.*` 与
  `xuanshu.notice.corrupt`；`hasSaveKeyLeftover(keepCorrupt)` 同步跳过保留键，避免
  「有坏档备份时导入永远判残留失败」；重置仍全清。

## 第八十批：第十四轮审计 D1/D2 离线材料倍率与首领掉落账

- **D1 离线灵草/玄铁**：`loot` 导出 `HERB_DROP_CHANCE`/`ORE_DROP_CHANCE`/
  `HERB_COUNT_MEAN`/`ORE_COUNT_MEAN`，掉落表与离线共用；离线普通战按
  「命中率 × 平均份数 × 模式倍率 × 区域事件倍率 × 福缘期望」结算，玄铁基数
  0.525 与在线 0.35×1.5 对齐，模式/妖潮不再只放大灵石与修为。
- **D2 离线首领掉落**：`DropSummary` 增 `equipment`/`recycledEquipment`/`recycledDust`
  回执；离线首领胜利把装备明细、回收件数与回收尘并入 `equipmentGained`/`recycled`，
  归来账不再漏首领那件。
- `audit14Residual.spec` 补两条源判据。

## 第八十一批：清档回滚失败回执（第十四轮 D8）

- `clearOwnedSaveKeys` 记录 `lastClearRollbackFailed = !restoreOwnedSaveKeys(backup)`；
  新增 `clearSaveRollbackFailed()`。`SettingsView` 的失败提示区分：
  只读页 →「本页只读」；旧档未能恢复 →「清档失败，且旧档未能恢复 —— 请勿刷新」；
  其余 →「清档没有执行 —— 浏览器拒绝改动存档」。
- `audit14Residual.spec` 用「部分 remove 成功 + 恢复 setItem 双失败」的真 localStorage
  桩验证 `clearAllSave=false` 且 `rollbackFailed=true`，并补视图判据。

## 第八十二批：只读页导出/暂停不误报（第十四轮 D9）

- 只读页导出成功后写 `settings.lastExportAt`、打开重置/导入时 `engine.pause()`
  会戳分片触发「本页只读 —— 这一步没有保存」；导出本身其实成功。
- 修复：`onExport` 只在 `!saveReader.value` 时记导出时间；`syncEnginePause` 在只读页
  直接 return；卸载兜底与读文件迟到的 `engine.resume()` 也只读页跳过。
- `audit14Residual.spec` 补源判据。

## 第八十三批：只读页导入/清档置灰（第十四轮 B2）

- 只读页（另一标签页正在写入）此前导入与清空按钮仍可点，点了才被拦或误报。
  现在两钮 `:disabled="saveReader"`，旁注「本页只读（另一处正在写入）—— 可导出备份；
  导入与清档请回到主标签页操作」；`triggerImport`/`openReset` 也先守 `saveReader`。
- `audit14Residual.spec` 补源判据。

## 第八十四批：导入后首帧主题锁（第十四轮 B3）

- 导入的档可能带着与当前不同的 `settings.theme`；首帧主题锁 `xuanshu.boot-theme`
  原先保持旧值，刷新会先闪一下旧主题再被 Pinia 拉回。
- 修复：`syncBootTheme` 导出；`importSaveText` 在 `applyImportPayload` 成功后读取
  迁移后 `data.settings.theme`（仅 `auto`/`light`/`dark`）并同步 `boot-theme`。
- `audit14Residual.spec` 用真 `importSaveText` + localStorage 桩验证导入夜间档后
  `boot-theme = dark`。

## 第八十五批：第十四轮边界 B1/B4/B5

- **B1 重置清单**：重置确认「这一按会抹掉」增加「本机设置 —— 主题、音量、触感等恢复默认」，
  与 `clearAllSave` 清掉 `xuanshu.settings` 分片的事实一致。
- **B4 离线镇压收益口径**：归来卷轴的镇压行改「镇压诸域仍有余韵(镇守收益免 0.9 挂机折扣)」，
  与设计「镇压免折、但仍受洞府离线上限」同源；普通材料/历练 9 折不再让人误以为镇守也折。
- **B5 导出返回语义注释**：`savePlatform.exportSaveToDevice` 注释改为「失败返回错误提示,
  成功返回 null（不完整导出返回 incomplete 警告）」，不再与实现相反。
- `audit14Residual.spec` 补三条源判据。

## 第八十六批：满级修为入口 D5（loot/eventEngine 已收口）

- `loot.afterWin` 的战斗修为与 `eventEngine` 的际遇修为改走 `routeCultGain`：
  满级余修入大道熔炉进道源，不再白涨 `exp`；`layeringAudit` 的 `CORE_STORE_SITES`
  161→163 并注明同一入口的调用点。
- 第三处 `suppress.ts` 的镇守道韵尚未收口：`offlineTimelineLaws`/`productionChunkingFuzz`/
  `suppressCultTimelineResidual` 三份形式化/属性判据仍以「末境 exp 只剩镇守道韵」为读数；
  改动会要求连同 OT-7 / TL-6a 重立，登记为遗留，不在本轮强改。
- `audit14Residual.spec` 补 loot/eventEngine 两处源判据。

## 第八十七批：市集/师徒审计 D1/D2/B1

- **D1 令面水位**：`ApprenticeView` 的「案头一令」注脚由 `灵草 5/30` 改为
  `灵草 5 · 水位 30`，与存底格同口径，不再被读成「当前/上限」。
- **D2 市集摊签差额**：行囊满时按钮写「行囊已满 · 尚差 N 格」（`bagShort` 按
  `inventory.bagItems.length - BAG_CAPACITY + 1` 实算，已装备件不计入腾位格数）；
  行囊满且灵石不足时同时报「行囊已满 · 尚差 X 石」，兑现
  章首「买不起或行囊满，都在摊签上列出差额」。
- **B1 悬赏空板**：`MarketArcade` 空板文案由「赏 已尽」改为「赏 空着」，与章首
  「悬赏 空着 · 待换榜」同词；全数交完（open=0 但订单仍在）走 `bountiesAllClaimed`
  写「赏 已交完」，与章首「本榜 已交完」不打架。
- `audit15Residual.spec`（3 条）守源判据。

## 第八十八批：师承契合显示与档位同源（第十五轮 B6）

- 旧：`MentorDialog` 显示 `toFixed(2)`，档位与 `mentorVerdict` 文案却按未舍入值判 `> 0.2 / < -0.2`，
  0.2027 与 0.1976 同显「0.20」却一「相合」一「平平」。
- 修复：`mentorService` 新增 `mentorAffinityBand`，先舍入到两位小数（界面精度）再判档；
  `mentorVerdict` 与 `MentorDialog` 共用它，显示、档位与师尊评价同源。
- 显示走 `mentorAffinityText`（同一舍入后 `toFixed(2)`，0.205 显 0.21）；`MentorDialog`
  的 `is-qing`/`is-cinnabar` 改按 `affinityBand` 判色，不再用未舍入阈值。
- `audit15Residual.spec` 补边界值与源判据（0.2027/0.1976 均平平，0.205 相合，-0.206 相悖）。

## 第八十九批：只读页空货架不再报换货时钟（第十五轮 B2）

- 只读页 `market.sync` 被拦，货架常为空；此前同屏出现「换货 00分00秒」「下一架货在
  00分00秒 后换新」与「货架空着 —— 时辰一到自会换新」。
- 修复：`MarketView` 顶部时钟、市况导语、货架章描述/meta、空货架文案都按 `saveReader`
  切到「本页只读」口径：不报拟时钟、不承诺换货，指向回主标签页；可导出备份。
- `audit15Residual.spec` 补源判据。

## 第九十批：构筑/器魂审计 D1/D2/D3/D6/D7/D8

- **D1 法宝节拍**：新增 `artifactBeatIsRedundant`（desc 已含节拍或已写「常在」则不再补）；
  `ArtifactPanel` 与 `codex` 共用它，24 件「每 N 回合」不再同屏两遍，无相念珠 desc
  未写常在时图鉴也照印「节拍 · 随身常在」。
- **D2 凝炼台投入提示**：`investedCost` 只在 `inst.level > 0` 时给；只重铸/封存改说
  「此器已重铸或封存,入炉将一并失去这些记录」，不再报「器灵尘×0 · 灵石 0」。
- **D3 旧筑对照**：BuildView / EquipWhatIfPanel / lab 的「四天局面」改「诸天局面」
  （天界现在是 5 界）。
- **D6 凝炼台空态**：由「无任何词条」改为「没有六路主导词条」，章法同步「带六路主导
  词条的法器入炉」。
- **D7 回补封顶**：`nextGainText` 的 heal 段补 `healCapped` 改写，与 active 段一致，
  不再印「回补 100% → 100%(已至上限)」。
- **D8 规则文案**：追云/先手相关四处规则文案把「速度」改「先手判定」，与 statNames 同词。
- `audit16Residual.spec`（6 条）守上述回归。

## 第九十一批：旧筑对照基准与换装卸空槽（第十六轮 D4/D9）

- **D4 旧筑对照**：`BuildView.pickCompare` 今侧改 `buildPlayerSnap(true)`（天界口径，
  含器魂），与 `recordMarkInternal` 冻结的旧快照 `buildPlayerSnap(true)` 同基准；
  此前今侧走凡界快照，器魂在两侧不对称。
- **D9 换装只补不脱（裁决为既有守卫）**：`loadoutSeatFuzz` 明确守「跨世旧快照没有
  的槽位不许把当前装备剥下来」，故保留 `applyLoadout` 的只补不脱；改在构筑快照
  工具条写明「旧快照缺的装备槽不会剥下当前已穿」，消除「整套还原」的误读。
- `audit16Residual.spec` 补 D4 源判据 + D9「只补不脱」文案与守卫判据。

## 第九十二批：成路于来源补齐（第十六轮 D5）

- `buildSources` 原先只扫功法 base/perLevel、法宝被动、天赋；只靠装备核心词条成路时
  「成路于」返回空。现补：装备（逐件 `resolveEquipStats(item).mods`，名「装备·X」）、
  功法悟道分支（「悟道·X」）、称号（「称号·X」）、师承（「师承·X」）、灵兽
  （`COMPANION_SYSTEM.modsOf`，名「灵兽·X」）、命盘（`player.fateMods`，名「命盘」）。
- `audit16Residual.spec` 补六类来源源判据。

## 第九十三批：契合缺口不显示「0%」（第十六轮边界 B1）

- 旧：`BuildView` 的「尚差 N%」、`stageGapText` 的「距成形还差 N%」与
  `BuildDiscovery` 的 rowGap/closestGap 都用 `formatPercent(gap, 0)`；正缺口小于
  0.5% 时显示成「尚差 0%」「距成形还差 0%」。
- 修复：新增 `ui/buildGapText.buildGapPercent` —— 正缺口先看整数百分比，为 0% 时改给
  一位小数；仍舍入成 0% 的写「<0.1%」；这三处都改走它。
- `audit16Residual.spec` 补 0 / 25% / 0.4% / <0.1% 与两文件源判据。

## 第九十四批：器魂合计深度口径与取舍弹窗（第十六轮 B4/B5）

- **B4 合计深度**：阵首读数改为「合计深度 X(三枚原始和) / 2.6」，说明它是逐枚
  `modDepth` 之和、不是天界合并后的深度，避免与合并口径混读。
- **B5 散置形意取舍**：三席已满时在「散置形意」弹窗顶部给出在席三枚的「卸下 X」行
  （`data-soul-idle-swap` / `data-soul-idle-unequip`），可直接在此腾出席位再装新的，
  不必退回主屏按席上「卸下」。
- `audit16Residual.spec` 补源判据。

## 第九十五批：坏档试炼记录（第十六轮边界 B2）

- `endgame.sanitize` 丢弃认不出的试炼 id：LegacyView / ApexSeal 按 `clears > 0` 计数，
  原先会把改名残留的未知 id 算进「已破门数」。
- `TrialPanel` 新增 `trialBestText`：`bestRounds = 0`（修形哨兵）不再印成「最佳 0 回 /
  最佳 0 回合」，改写「已破 · 暂无最佳回合数」；三处显示统一走它。
- `audit16Residual.spec` 补源判据。

## 第九十六批：坏档法宝超席位与快照上限（第十六轮边界 B3）

- `inventory.sanitize` 把 `equippedArtifacts` 截到 `ARTIFACT_MAX_SLOTS + 1`（基础 2 + 传承 1）：
  定长上限是任何境界/传承的可能席位，坏档不再让 4 件被动全进 `equipMods`、界面也不会
  出现「随身 4 / 1」。
- `loadouts.sanitize` 截到 `MAX_LOADOUTS`：坏档不再显示「已存 7 / 6」。
- `audit16Residual.spec` 补源判据。

## 第九十七批：真传跨世之缘不重演（第十六轮 B4/B5）

- **B4 继承羁绊不算本世功业**：`OwnedApprentice` 增可选 `karmaInherited`；`sync` 的 starter
  在 `rebirthKarma > 0` 时记下这个数；`resetForRebirth` 按 `bond - karmaInherited` 取最高，
  继承的那 100 不再每世自动重凝。
- **B5 未带走之缘不丢**：若转世时弟子列表为空（本世未进过门庭、`sync` 未跑），
  `resetForRebirth` 保留原 `rebirthKarma`，不覆盖成 0；有弟子时照旧按本世重算。
- `audit16Residual.spec` 补源判据。

## 第九十八批：layout-check 两处过期量法收口（第十六轮 B1/B2 后）

- **起名上限**：`BuildView` 的构筑命名输入框按 B10 是「`@input` 里 `clipName` 按码点裁」，
  不设 UTF-16 `maxlength`（`audit10Residual.spec` 明确守 `:maxlength="NAME_MAX"` 不得出现）；
  layout-check 原判据要求 `maxLength === 8`，改为按码点数（`[...el.value].length`）判
  八位上限，`maxLength` 只允许 -1 或 8。
- **出行模式窗的整趟账**：layout-check 从 `regionEvent.ts` 取「妖潮」仙界名时只认
  `id: "yaochao"` 写法，而数据用 `ev("yaochao", …)` 工厂构造；正则改为两种写法都认，
  不再抛异常。
- 复跑 `layout-check` 后失败由 7 项降至 5 项（余下 5 项是既有历史欠账：法宝欠料账两处、
  identity 两处、行年续开一处），本轮未引入新失败。

## 第九十九批：layout-check 三处过期夹具/量法收口（余下 5 项全清）

- **法宝欠料账两处**：判据原要求 `shortfallSegments.length === 2`，但代码按「只列真短
  的那一样」只印一段（`尚差 灵石 X` 或 `尚差 悟道点 X`）。改为 1~2 段，并加反判据
  「不许印『尚差 … 0』」。
- **修行画像灵兽空白**：夹具只设 `player.petId`、没把 `pet_qingyu` 放进
  `quests.collections.pet`；B82 拥有性守卫下 `identityService` 读不到性格与来由。
  夹具补 `collections.pet: ["pet_qingyu"]`。
- **行年卷内续开**：`showcaseSlices` 此世只有 3 笔，未超 `CHRONICLE_ROW_BATCH`（8），
  永远量不到「再看 N 笔」入口。`__legacyRegisterFold` 夹具补 10 条真功法 id 的第 3 世
  收录时刻；真浏览器点「再看」后行数增加。
- 复跑 `layout-check` 0 失败、`check:ui` 全绿；全量 1175 spec 全绿。

## 第一百批：人物/名号/图鉴/建号/导航审计（第十七轮 D1~D7、B2）

- **D1 riskBias**：只在 `kills + explores >= MIN_RISK_SAMPLES(5)` 且 `explores > 0` 时判，
  破境不计入；仅破境一次或击杀一次不再写成「惯以险求胜」。
- **D2 藏珍「全谱已成」**：改以 `doneCount === ACHIEVEMENTS.length` 判定，候追为空但
  仍有未成项时写「余 N 枚未成」；不再用 nearest 空误报全成。
- **D3 名号谱提示**：有佩印写「首行是佩印」，否则「已得置顶」或「首条是未得」。
- **D4 册名**：`/legacy` 统一叫「三生录」（玄枢图 label、人物页入口），旧称「轮回录 /
  修仙录」留在 keywords 里仍可搜。
- **D5 流派同源**：人物页 `detectBuild` 改读 `player.permanentMods`，与修行画像同源；
  `mechanismVisibility` 的 `player.permanentMods` 登记销账。
- **D6 返回文案**：`FolioPageHeader` 新增 `backText`：有站内来路且不是父册时写「返回」，
  不再用「人物 / 天界」承诺到不了的目的地。
- **D7 道途数量**：玄枢图描述/关键词与首页目标 hint 的「七道」改「诸道」。
- **B2 重置世号**：`lifeText` 改 `第 ${lives + 1} 世`，与全站当前世号一致。
- `audit17Residual.spec`（8 条）守上述回归。

## 第一百零一批：画像截断披露与双契朱点（第十七轮 B1/B3）

- **B1 画像根因截断**：`IdentityRoots` 增 `fortunesTotal` / `branchesTotal`；`IdentityDialog`
  在机缘超过 3 枚时副题写「另 N 枚未列」，悟道超过 2 条时给 sr-only「另 N 条未列」，
  不再静默切片。
- **B3 名号/灵兽双契朱点**：`TitlesView` 去掉 `dot: !complete`（未集齐常亮、无读屏语义），
  避免与全站「朱点=当下有事」冲突。
- `audit17Residual.spec` 补源判据。

## 第一百零二批：炼丹药炉与灵草坊（第十八轮审计 D1~D3）

- **D1 灵草坊层级**：`HerbShopDialog` 走 `top`（z-60）；配方详情里的「灵草坊可补」先收起
  详情（`openHerbShop` 清 `detailId`）再打开灵草坊，Esc 栈不再把看不见的灵草坊当顶层。
- **D2 配方详情新鲜度**：`BrewingDialog` 改存 `detailId`，`detailRow` 从当前 `recipes`
  现读 —— 补草后 `shortHerb`/`keptHerb` 随 store 重算，不再停留在点开当刻的快照。
- **D3 炸炉保料同式**：抽 `keptHerbOnFail(herb, skill, craftSalvage)`（`pillCraftNumbers`），
  `engineCraft.spentOnFail` 与 `useBrewing.keptHerb` 共用；消除两边浮点结合顺序差 1 株。
- `audit18Residual.spec`（4 条）守上述回归。

## 第一百零三批：界域志术数四门（第十九轮审计 D19-1~D19-4 与 B19-1~B19-3）

- **D19-1 卦画方向**：`RealmCodexView` 把自下而上的 `drawLines` 翻转后再自上而下渲染，
  泰（上坤下乾）不再画成否。
- **D19-2 分册说明**：典籍改「境界原典与出处」/原典·出处·古籍，星象改「值日之宿与所利界域」，
  奇门改「八门、九宫与择门」；去掉全仓无对应的「残页 / 九星 / 天时」寻册词。
- **D19-3 星象跳转**：`goAdventure` 带 `world=<所利界域>`；历练页有可出发地界就直接弹模式窗，
  否则明说「尚未行至」。
- **D19-4 命格之力口径**：界面与数据注释写明取主星全量、转世只换宫位与命宫落星。
- **B19-1 坏档动爻**：`readingOfLines` 校验 `changingAt` 为 1..6 且不重复，越界/重复不成卦。
- **B19-2 秒级心跳**：新增 `core/heartbeat`，引擎每拍敲一次，`activeDivination` 读它，
  到期后不再最多多挂 5 秒卦力。
- **B19-3 伤门祈文**：desc 注明「残血时按实际气血」。
- `audit19Residual.spec`（7 条）守上述回归。

## 第一百零四批：修行页与内观台（第二十轮审计 D20-1~D20-8）

- **D20-1 满级阶段**：`cultivationStageOf` 先判 `atMaxRealm` 再判 `expFull`；满级修为条
  不读 0/需求，写明「已至大道尽头 · 余修尽数入炉炼作道源」，积余/还需提示换口。
- **D20-2 满级修为熔真**：`pillService` 两处与 `earlyGameService` 洞府巡游改走
  `routeCultGain`；满级服丹回执改口「余修尽数入炉」。`suppress` 暂留既有 A15-7 边界。
- **D20-3 本境字样**：`subName` 为「圆满」时不再拼「圆满 · 圆满」。
- **D20-4 灵气消耗方**：去掉「炼丹」，改为「突破、引气静养与面壁」。
- **D20-5 满级充盈**：卷首恢复报充盈加成（满级仍生效），另补「满溢炼作道源」去处。
- **D20-6 闭关前瞻**：新增 `cultSpeedAfterExtra`（statsCalc），前瞻走与结算同一软阈值折算。
- **D20-7 过期心魔/伤势**：`hasHeartDemon`/`heartDemonSpan`/`isInjured` 改读 `activeBuffs`；
  倒计时改用 `gameNow()`。
- **D20-8 formatRate**：非有限值给「--」（与 formatPercent/formatDuration 一致）。
- `audit20Residual.spec`（8 条）守上述回归；`layeringAudit` 基线 163→165（两处新 store 入口）。

## 第一百零五批：地界志与本世山河（第二十一轮审计 D21-1~D21-7）

- **D21-1 逆行契同源**：`mortalStageStatuses` 按 `routeOrderOf` 计算并保留可选 order 参数；
  `advanceRoute` 的下一段按行走序取；`restoreMortalCleared` 读档保留逆行前缀。
- **D21-2 换界清旧路**：`setMortalWorld` 在真正换界（previous 存在且 seed 变）时清
  `cleared/clearedAt/unlocked/revived`，与 `reincarnation` 换世同组；首次生成保留老存档解锁链。
- **D21-3 复聚钟同源**：`hoursUntilRevive` 增 `touchedAt` 参数，界面按
  `regionTouchedAt(战斗/通关/镇压取最晚)` 传；与 `settleRegionRevivals` 同一 deadline。
- **D21-4 兴衰刷新**：`regionRows` 读 `now` 并把 `now` 传给 `regionRecallFor`，不再缓存旧档。
- **D21-5 所钟封顶披露**：历练页与地界志明说「单场掉落概率至多/封顶 100%」。
- **D21-6 手册**：usage.md 世界记忆改为「只有镇压过才升档、守 6/24h 或 30/80 胜、48h 回落」。
- **D21-7 地界志出发**：`canDepart` 排除已镇压（与历练页同一把锁）。
- `audit21Residual.spec`（9 条）守上述回归；`storage.field` 登记销账 `adventure.clearedAt`。

## 第一百零六批：导航壳（第二十二轮审计 D22-1~D22-4 与 B22-1/B22-2）

- **D22-1 首页渡劫天时按目标界读**：`HomeView` 新增 `tribulationWeather = todayWeather(tribulationTargetMajor(player))`，
  `weatherTribulation` 改读它；跨界三处（major 8/13/17）与预览/结算同源。
- **D22-2 返回文案与 hash back 形状**：`FolioPageHeader` 把 `history.state.back` 与
  `router.resolve().href` 都归一化去 `#` 再比；父册来路才写 backLabel。
- **D22-3 灵石用途与真出口**：`TopStatusBar` 用途行改为「营造升级、强化封存、炼丹购货、收徒灵脉、秘境熔炉」，
  hint 去掉「悬赏」（只发灵石）、补收徒/灵脉/秘境/熔炉。
- **D22-4 顶栏灵气浮层 note**：补上与修炼页同源的满/封顶说明（继续积余到上限 / 改造消耗方）。
- **B22-1 书脊世号**：colophon 改「第 count+1 世」，与全站当前世号一致。
- **B22-2 寻册分册待办章**：`resultCue` 对分册结果也返回 `entryCue`，不再恒 null。
- `audit22Residual.spec`（6 条）守上述回归；A17-6 断言同步为归一化比较。

## 第一百零七批：道侣系统（第二十三轮审计 D23-1~D23-4）

- **D23-1 足迹/际遇常态渲染**：`BondDialog` 外层门补「无待决但有足迹或际遇差」分支，
  `data-bond-footprint` / `data-bond-event-gap` 在待机态也可见。
- **D23-2 离线首领胜不抽道侣待决**：`clearRegionAndUnlockNext(regionId, bondOps = true)`，
  offline 首领胜传 `false`（不 offerBondEvent/sparkIntent），与 `gainBondOpportunities` 口径一致。
- **D23-3 预览报钳后实际增量**：`deltasOf(outcome, after)` 与意图 `after` 按 `clampPercent` 算；
  aria 标签（`intentChoiceLabel`/`eventChoiceLabel`）同口径报实际增量。
- **D23-4 已殁/已离不再承诺下一阶**：`nextGateHint()` 本体加 fallen/departed 门；
  三衡标题、共历行、meterAria 改「此缘已尽/此缘已止」。
- `audit23Residual.spec`（4 条）守上述回归。
