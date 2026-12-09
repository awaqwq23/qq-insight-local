# QQ Insight 版本验收记录

## 0.18.15-rel · 聊天记录问答

本版本已完成以下验证并通过：13 项界面验证、18 组桌面验证、238 项核心测试及 4 项打包核心 smoke 测试。另通过真实接口分析合成案例，成功识别出更正后的截止时间「9 月 25 日 12:00」与另一门课的「12 月 11 日 18:00」。以上仅代表已执行用例的结果。

课群检索支持按群名称、分类及作业通知定位候选线索；涉及作业截止时间更正等关键信息时，仍需回到本地原文核对。在课程应用延伸要求方面，需至少 4 人真人独立试用，当前进度为 0/4，尚缺真实同学的使用反馈。

在真实私聊的感情问题测试中，读取75条消息后模型仍未给出完整回答，现版本已支持显示已读条数并保留失败状态。

## 0.18.13-rel 本地试用验证（2026-12-05）

合成核心 214 项通过，排除默认目录发现。桌面安全子集 13 个文件、导航行为测试（node tests/renderer-navigation.test.js）、workspace 和 transfer 两个界面测试通过。后台桌面实测单群 8 条合成消息，核对无来源入口、重复导入、备份逐条对照、搜索上下文返回和重启收藏。

通过本机临时转发接入 OpenDesign。合成群中 deepseek-v4.1-flash 首问正确，原话追问出现无效 JSON。gpt-6-luna 五轮中截止、更正、角色适配和缺失信息正确，模糊指代未完成澄清。独立匿名片段实验中第一问正确，第二问首次失败，再测误指较早记录。未做在线 QQ、第二台电脑或四名真人验收，未公开发布。

## 动态模型容量限制（2026-11-05）

模型列表读取结果只由主进程提取、数值校验和持久化；使用服务商、规范化接口地址、密钥摘要匹配目录，再按确切模型取容量。保存模型配置时不接受renderer提交的apiLimits/密钥密文字段，校验与写入共用modelProfileForSave规范化路径。切换模型、地址、密钥或重启时重新匹配；重读成功刷新，缺失信息不冒充已知。模型描述与原调度器取得有效上下文/输出额度，人工较小值保留，较大值受限。模型页和预算页设置动态max，主进程保存前独立拦截超限且不修改预算。

回归：210项合成核心通过；15组桌面通过；13组Electron界面/主进程通过（build/qa/0.18.5-ui.json），修复审查发现的规范化问题后另跑容量界面与main-smoke通过；4项编译核心stdio通过。新增用例覆盖本地HTTP模型列表提取嵌套容量和仅输出上限、持久化重启、手填大值不能覆盖、较小值保留、地址/模型/密钥隔离、无元数据、两处输出保存拦截、空格模型名和伪造密文不能绕过、界面动态max和密钥变更失效。模型名空格绕过用例先观察到失败（Missing expected rejection），修复后通过。代码独立只读审查通过。

限制：模型列表不一定提供容量，只处理当前支持的数值字段；未知上限沿用保守建议/已有官方快照并明确标示，不能保证所有API或上游路由都不会拒绝请求。本次未调用收费生成、未重跑真实QQ画像，也未改用户记录或账本。接口约束为上次成功读取值，需要重新点击读取模型才能刷新。

# 历史0.18.4-rel验收

## OpenCode Go输出额度与JSON模式（2026-11-04）

使用当前已保存OpenCode密钥，仅发送合成聊天，不修改实际软件的设置、历史、记忆、账本或QQ源库。短连通请求有时能接受999999，不能代替应用完整协议验证；独立合成workspace在首个工具决策请求复现HTTP400，服务端要求max_tokens介于1与393216。GET https://opencode.ai/zen/go/v1/models的确切deepseek-v4.1-flash元数据为limit.context=1000000、limit.output=384000（2026-11-04核验）。按更保守元数据上限约束旧手填大值，保留小值，不改其他域名或未知别名。

修复限额后，同一真实合成流程进一步发现非JSON回答。对该确切OpenCode模型的json_mode请求显式设置response_format=json_object后，完整人物风格流程5次实际调用完成，程序来源校验通过。另一次4次调用任务也完成，但测试脚本只查父任务账本，漏算独立画像子任务导致账本条数断言失败；脚本已改为查询独立合成账号的全部用量，不更改产品记账。最终显式复测通过：5次实际调用，26583输入Token、4766输出Token，5条测试账本全部settled；任务completed且有已读消息来源，逐次请求384000上限与JSON解析断言通过。显式复测入口为electron tests/live-opencode.test.js --run；聚合回执在build/qa/opencode-compatible.json，合成数据和测试账本保留于build/live/opencode-diagnostic-*，均忽略提交。

回归：npm run test:core，210项通过；npm run test:desktop，15组通过；13组Electron界面/主进程通过（build/qa/0.18.4-ui.json）；4项编译核心stdio测试通过（包括失败历史删除保留账本）。网关测试先断言缺失JSON模式而失败，再修复通过；模型限额测试先因不识别嵌套元数据失败，再修复通过，覆盖超大旧配置收敛、较小值保留、其他域名与别名隔离、拒绝错误数字上限与正文脱敏。

核心重新编译，npm run dist使用本机Electron37.10.3成功打包至build/release-0.18.4；包内main/preload/core集成通过。node scripts/verify_release.cjs build/release-0.18.4核对全部桌面源码、核心、许可原文逐字节一致。便携程序QQ-Insight-0.18.4-rel-portable.exe，97218473字节，SHA256 e3a9cfeba30c4849b2003ba914e8d5bca51e3fe8fe1c6acb6f2a9ca34be50e71。本地release由受限prune脚本保留0.18.4与0.18.3及各自校验。未上传GitHub；原0.18.3运行实例未重启，需关闭旧程序再使用新程序。

限制：实际人物语气/性格的语义效果未验收，原用户失败记录未自动重跑或删除；合成真实API任务通过不等于原群人物任务已完成。接口上限为当日快照，后续服务商变更需重新核验。

# 历史0.18.3-rel验收

## 0.18.3-rel 设置中心输入与网关HTTP 400（2026-10-31）

设置输入问题先复现再修复：真实主进程加独立临时用户目录，用真实按键事件在“设置→模型接口”新增配置并输入名称、地址、模型，再保存。修复前`state.settings`在输入过程中被`source:discover`返回的快照整体替换，新建配置从列表消失而`editingModelProfileId`仍指向它，`currentModelProfile()`回退到列表第一个配置，保存结果写进`openai-default`（名称、地址、模型被覆盖），界面同时误报“当前输入还有未保存修改”。修复后同一流程新增配置保留独立id，默认配置未被修改，状态为“已保存并用于分析，输出额度已同步”。

渲染层回归（`tests/renderer-settings.test.js`）新增：后台快照合并后草稿仍在、字段内容未丢、保存写回正在编辑的id、保存模型名正确、默认配置名称未变、状态文案正确、编辑目标仍在列表中。把`adoptSettings`临时改回整体赋值时该用例在第一条断言失败，确认用例能捕获原缺陷。

网关问题按 OpenCode Go 的公开行为修复并用合成fetch验证（`tests/model-gateway.test.js`）：请求携带`x-opencode-session`（优先job id，缺失时按地址与模型派生稳定值）；`ModelProtocolUnsupported`时从`/chat/completions`自动切到`/responses`并返回结果，且后续同配置复用该协议；`max_tokens`不被支持时改用`max_completion_tokens`重发；`MissingSessionID`、`model_not_found`分类为明确错误码；服务端自由文本（含合成的敏感串）不出现在错误信息里。

命令与结果：`npm run test:desktop`全部通过（含扩充后的Model gateway）；`electron tests/renderer-settings.test.js`、`renderer-budget`、`renderer-capacity`、`renderer-media`、`renderer-overlays`、`renderer-history`、`renderer-workspace`、`renderer-transfer`、`renderer-recent-ai`通过；`electron tests/main-smoke.test.js`实际主进程/预加载/核心集成通过。`renderer-ai`测试本身通过，退出时仍出现与本机Electron 37相同的原生teardown崩溃（未修改版本复现同样现象，非本次引入）。本次没有调用收费API，也没有用真实OpenCode密钥或真实QQ记录验收；真实网关的协议与配额表现仍需用户用自己的密钥确认。

发版打包与校验（2026-10-31）：版本号同步`package.json`、`package-lock.json`、核心`service.py`的health、界面页脚、`licenses/manifest.json`、`licenses/dependency-inventory.json`及`AGENTS.md`；核心用PyInstaller 6.22.3重新编译，packaged-core/roster/compression/people四项冒烟确认health版本与`package.json`一致。electron-builder在本机代理环境下停滞于Electron下载缓存校验阶段（清除代理仍复现），改用本机`node_modules/electron/dist`（37.10.3）作为electronDist后1分53秒完成构建，predist重新生成`build/legal`。

`scripts/verify_release.cjs`增加可选输出目录参数（默认仍为`release`），对`build/release-0.18.3`核对：asar内全部桌面文件与源逐字节一致、包内核心与`build/core`一致、许可原文与`build/legal`一致、Electron声明哈希一致。`QQ_TEST_PACKAGED=1`的main-smoke在包内main/preload/core上通过。发版重跑：210项核心、15组桌面、13组界面/主进程（`renderer-ai`断言通过后仍有既有Electron退出崩溃）、4项编译核心及包内集成通过。

便携包`QQ-Insight-0.18.3-rel-portable.exe`（97,054,544字节）SHA256：`e386e934af8e300cd32a3179db7b7c6ae76530ff64a07d0175d5124169313fb5`。`release`保留0.18.3与0.18.2及各自校验，0.18.1移入`build/archive`不随仓库提交。

限制：本机`release/win-unpacked`仍是0.18.2旧目录，其`resources/app.asar`被外部进程独占（移动、删除、覆盖均被拒绝），未能替换为新包。该目录是本地构建中间产物，不在便携包内，也不影响上述校验；句柄释放或重启后应删除该目录，再按默认路径重跑`node scripts/verify_release.cjs`。本次无收费API调用，未用真实OpenCode密钥。

12月7日，0.18.15-rel版本以虚构数据对接真实模型接口验证：个性化群职责、更正截止并锁定记忆、指代不清先澄清再按明确目标分析、成员风格有据描述均已获得答复；导出文件已打开逐条核对3条消息，内容和顺序一致。

## 0.18.2-rel MIT与第三方许可补充（2026-10-27）

用户明确选择本项目自有代码采用MIT，新增根LICENSE，package.json及锁文件根元数据同步MIT；第三方保持独立许可。THIRD_PARTY_NOTICES.md按实际构建区分运行组件、构建工具、可选qq-win-db-key/QQDecrypt和CC Switch界面参考，包含作者、来源及原文。取钥助手和文档的自定义非商用许可不被本项目MIT覆盖，也不打进便携包。

核对Electron 37.10.3、CPython 3.14.0、sqlcipher3 0.6.2、SQLCipher 4.12.0、OpenSSL 3.0.18、PyInstaller 6.22.3、electron-builder 26.15.3及NSIS/插件，保存14份许可原文和来源SHA256。sqlcipher3元数据写MIT，但实际原文为zlib风格，两者差异明确保留。320个npm包仅提供锁文件许可元数据清单，不冒充逐个法律审阅或全部运行依赖；Electron完整组件许可仍由原始LICENSES.chromium.html保留。StdUtils的LGPL及作者安装器澄清分别保留，源码链接指向上游项目。

新增“设置 → 许可证与致谢”，专用IPC只打开固定本地说明，忽略渲染侧传入的任意路径。主进程实际调用及打开失败的提示已验证；测试拦截系统打开动作，未启动用户桌面的记事本。predist按原文哈希生成离线资源，包内逐字节复核，独立许可ZIP另包含完整Electron声明。

验证：210项核心、15组桌面、13组界面/主进程、4项编译核心及包内main/preload/core集成通过；现有聊天、记忆、范围和费用逻辑未扩展。本次无收费API测试，也不宣称完成全部历史源码或法律合规审计。证据为build/license-final-core.log、license-final-desktop.log、license-ui-*.log、license-packaged-*.log、license-release-verification.log和license-privacy-check.log。

发布源文件与包内一致，程序自有元数据为MIT；Electron完整声明保留，14份原文在本地及ZIP中逐项校验。便携包SHA256：`b3159a79886631f45def03db92e521c22f4c367b0f19fe816fb71691f2508696`。本地仅保留0.18.2与历史0.18.1及校验；发行页提供便携包、独立许可ZIP和同时涵盖两者的SHA256.txt，网址为https://github.com/awaqwq23/qq-insight-local/releases/tag/v0.18.2-rel。

公开发行核对：使用原0.18.1便携程序和SHA256，不重新编译或改动程序；发行前重跑scripts/verify_release.cjs，核对已通过的核心/桌面/界面/编译与包内记录。仓库未配置远程CI，不把无检查记录当作CI通过。README迁为功能、用途和使用说明；原迭代与开发内容保存在PROMPT.md，检查文档链接与公开附件的内容哈希。发行地址为https://github.com/awaqwq23/qq-insight-local/releases/tag/v0.18.1-rel，实际发布状态及附件以GitHub页面为准；本次无收费API调用。

## 0.18.1-rel AI历史入口与聊天阅读空间（2026-10-27）

新增左栏“历史记录”，按当前账号汇总群聊、私聊和全局AI主题，显示来源、最近问题、时间和状态，按更新时间倒序分页；旧版用户分析也可跳到原群的具体存档，内部压缩/分批任务不重复显示。每个主题一条，修改产生的旧分支仍在原对话保留。没有新增模型访问权限、数据库表或收费调用。

聊天左栏从466px收紧为292px，主题列表移入按需展开的“对话”菜单，保留直接新建入口。正文和输入均16px、优先系统微软雅黑，缩减外部及标题/输入区留白。实际Electron在1200×680和1540×900下核对正文区宽至少820px、高至少180px，无水平溢出且发送按钮在视口内；浏览器实际字体报告为Microsoft YaHei。

| 验证 | 结果 | 证据 |
| --- | --- | --- |
| 核心 | 210项通过；汇总3种来源/旧存档、最新问题、同时间稳定分页、删除/空记录过滤、内部任务排除、账号隔离与参数验证 | build/recent-final-core.log、src/core/tests/test_workspace_chats.py |
| 桌面 | 15组通过，既有工具、模型、预算及取消行为保持 | build/recent-final-desktop.log |
| 界面/主进程 | 13组通过；精确打开不在首批主题中的旧对话、群/私聊/全局/旧存档跳转、分页、刷新失败保留、文本转义、账号竞态及16px响应布局 | build/recent-ui-*.log、tests/renderer-recent-ai.test.js |
| 编译核心 | core/roster/compression/people四项通过 | build/recent-packaged-*.log |
| 包内集成 | 实际包内main/preload/core通过IPC读历史并点击原群主题，准确展示保存的回答；无模型替身参与此导航 | build/recent-packaged-main.log、tests/main-smoke.test.js |
| 发布及隐私 | 源桌面/核心与包内逐字节一致；密钥和所选私人标识扫描通过，env及真实结果忽略；仅保留0.18.1和0.18.0及SHA256 | build/recent-release-verification.log、build/recent-privacy-check.log、release/SHA256.txt |

0.18.1便携包SHA256：`9de84e4366410fc65bc0b1c46f3896199c7eaa4d8a7ce45e6096b5dabc5f8ba9`。

合成截图build/qa/recent-ai-history.png与recent-ai-chat-layout.png已目视检查，仅用于界面布局证据。本次没有查看日常私人对话内容、没有收费API调用，也不把UI回归当成新的真实模型效果验收。应用最小宽度沿用1180px，其他显示缩放和字体环境未穷举。

## 0.18.0-rel 阶段画像及实际失败修复（2026-10-26）

本轮真实导入记录独立副本验收21场景，均有程序通过记录。8类预设实际执行，画像使用3000条消息、27名范围内发言者（含本人）；最终28个阶段条目覆盖27人，其中2项仅保存本人发言节选、未知维度待补，不能称为完整人格分析。单成员工具只读取目标本人的记录，支持后续继续完善。成功分块即保存，后续失败保留进度。

使用国内MiniMax-M3订阅生成与DeepSeek Flash交叉测试，不代表两个模型各自全部通过。整群画像由MiniMax生成；其复核曾把明确写为“未构成明确矛盾”的事项列入失败，DeepSeek对同一份输出复核通过，原始两份意见均保留。跨群Prompt由DeepSeek实际运行，后续修复本地校验缓冲后复用结果核验，不把0次新增调用冒充MiniMax生成。

本轮DeepSeek48次推理尝试，计量1416933 Token，费用保守上界**3.661224元**，其中1次未知用量按原预占保留；4.75元预占保护和5元硬预算未重置。此前0.17.4轮的4.475644元另存，不能宣称两轮合计低于5元。MiniMax订阅215次推理尝试、计量4451514 Token，窗口/周额度保护；只用订阅密钥，不切换余额密钥，不把订阅说成无限资源。生成成功后额度/余额查询短暂失败不再丢弃已有结果，下次仍先检查可用额度。

| 场景 | 已核对结果 | 仍有的限制 |
| --- | --- | --- |
| 8预设、单人、三类记忆、上下文复用、私聊双方及回复、受控设置 | 对应程序条件通过；预设附模型证据复核 | 模型复核有分歧，真人性格和风格相似度未验证 |
| 五张表情 | 实际像素判断后保存5个不同内容文件 | 可爱与适用性是模型判断 |
| 指定日重点 | 实际覆盖该日197条来源 | 不保证每句语义无误 |
| 发言顺序Excel | 197行与源库排序逐行一致 | 同秒细序受原始精度限制 |
| 任务MD | 已生成真实Markdown | 责任推断需用户确认，不自动完成任务 |
| 私聊原话问答MD | 当日批量查找，42段正文逐字回源一致 | 启发式基准0组，尚不能证明所有应选问答均命中或每段相关 |
| 跨群人物Prompt | 实际3295条来源、至少两个群，输出Prompt | 跨群综合结论不写为单群事实 |

修复根因：历史未触及项混入本轮报告；人物p编号跨任务含义漂移；未确认自动身份被当作事实；汇总重复发送内部来源映射；短记录附带过大记忆；缓存实际比原文大仍复用；部分分群摘要缺失牵连整块；识图适合后未及时保存；官方DeepSeek结构化任务未启用JSON模式。无效可选人物/群观察逐条提示，不牵连合法结果；主要答案来源、账号、固定会话及哈希校验仍保留。

最终免费验证：**207核心、15组桌面、12组界面/主进程、4项编译核心、包内实际main/preload/core集成通过**。证据为build/portrait-final-core.log、portrait-final-desktop.log、portrait-ui-*.log、portrait-packaged-*.log和portrait-release-verification.log。修复后的完整核心已重新编译，所有桌面文件及核心与包内逐字节一致；0.18.0包SHA256为`8a424ba3b4bcb326e9487231fa23c46aa93c92da31323a86245247ef3aa27599`。只保留0.18.0与历史0.17.4及校验。

私人报告、来源与工作库位于忽略目录data/private-acceptance/2026-10-26_144750，原软件数据库及设置未修改；失败、复测、复核分歧和两种用量账本保留。临时加密登录状态已删除。公开与课程文件仅包含聚合信息。真实记录用例通过不等于所有未来输出正确，三角色多轮协作课程实验仍未实现。

订阅额度与原生多模态依据：[MiniMax订阅FAQ](https://platform.minimax.cn/docs/m-plan/faq)、[Anthropic兼容接口](https://platform.minimax.cn/docs/api-reference/text-anthropic-api)；结构化输出依据：[DeepSeek JSON模式](https://api-docs.deepseek.com/zh-cn/guides/json_mode/)。

## 0.17.4-rel 真实记录与5元预算测试（2026-10-26）

经用户授权，使用真实已导入记录的独立副本及官方deepseek-flash。共20个用例、197次推理请求；15项通过程序校验，5项未通过或没有在预算内完成修复后复测，不是全通过。8类旧版预设全部实际执行，work/summary/reply/watch/identity通过证据复核；collection/profile仍有来源语义问题，style有群记忆证据校验失败。修复后的完整模型效果仍待补证据。

费用按官方峰谷费率、忽略缓存折扣作保守上界4.475644元；期间余额下降为0，可能延迟，不能据此当作免费。用户硬上限5元，预占保护线4.75元，下一请求的最大可能费用超过保护线时未发送。没有重置累计账本、没有追加收费调用。图像预占依据官方每图最多1024输入Token，文本按UTF-8字节保守估计。

3000条画像分析完成，结构及范围校验通过，但语义证据复核未通过；不宣称内容全部正确。197行发言顺序Excel与原记录逐行一致。私聊MD的43段正文逐字回源一致；本地启发式没有建立有效问答基准，不能证明语义相关性或完整召回。表情包有实际识图及部分保存，未满五张，不能标完成。日期用例最初选样当天没有记录，正确活跃群的模型复测被预算阻止。

修复指定日期原生时间边界、文件/图片未完成时拒绝结束、具体来源错误纠正、显式回原文开关被缓存覆盖；加强事实与引用对齐。图片任务最多64步，其他任务仍32步，默认20条图片候选分页，费用/权限约束不变。未放宽证据校验或用摘要冒充原话。

免费验证：189项核心、14组桌面、12组界面/主进程、4项编译核心及包内实际主进程集成通过。发布桌面文件及核心逐字节一致。仅保留0.17.4及0.17.3与SHA256。0.17.4便携包SHA256：`155bffba228a9d75d6fc738265f4d7dcfcdaf6034c5bb08a391eb3ef3d715595`。

聚合回归证据位于build/private-final-core.log、build/private-final-desktop.log、build/private-ui-*.log、build/private-packaged-*.log、build/private-release-verification.log。私人报告、来源、模型答复和工作副本只在忽略目录data/private-acceptance中，不复制进课程或发布包；临时加密登录状态已删除。

官方价格：https://api-docs.deepseek.com/zh-cn/quick_start/pricing/ 。图像上界：https://api-docs.deepseek.com/zh-cn/guides/vision/ 。真实模型的进一步复测需另外的预算授权，本次未继续收费。

## 0.17.3-rel 单段输出修改生效验收（2026-10-26）

用户明确指出“单段最大输出Token”修改不能生效。只读核对本机两处当前均65536；合成界面复现了手动填131072、容量查询晚到后保存成8192的程序问题。修复查询/保存回复覆盖编辑值；预算页和当前模型页联动保存，后续请求按新预算和模型实际能力，而非旧偏好快照。还修复全局Agent将输出再次算入输入限额、合法大输出被误判容量不足的问题。

| 验证 | 结果 | 项目目录证据 |
| --- | --- | --- |
| 核心 | 185项通过；运行中65536首块提交后保存131072，下一块采用新值，已发生20Token合成计量保持 | build/output-save-core-tests.log、src/core/tests/test_model_limits.py |
| 桌面 | 13组通过；双向同步、重启、密钥保留、上限拒绝、核心失败、磁盘失败回滚、回滚失败明确报告、顺序保存；全局Agent下一调用65K→128K与输入不双计 | build/output-save-desktop-tests-final.log、tests/output-settings.test.js、tests/workspace-agent.test.js |
| 界面/主进程 | 12组通过；延迟查询不将131072改回8192，保存时新输入196608保留为未保存草稿，状态显示输出 | build/output-save-ui-*.log、tests/renderer-capacity.test.js |
| 编译核心 | core/roster/compression/people四项通过 | build/output-save-packaged-*.log |
| 包内实际集成 | 发布包实际main/preload/core，经IPC保存131072并回读模型配置，再从模型页保存65536，预算同步；不是只验证mock | build/output-save-packaged-main.log、tests/main-smoke.test.js |
| 发布一致性 | 36个桌面文件及编译核心逐字节一致；包/锁/health/页脚同步；只保留0.17.3及0.17.2和SHA256 | build/output-save-release-verification.log、release/SHA256.txt |

当前便携版SHA256：`bd1b4f0bbf8ece63db2db22b6af7e2a9199d50422089e4dcf96f216c2e401044`。

预算与模型写入由主进程队列协调，先校验、后写预算和模型，运行错误回滚；回滚本身失败会明确报错，不宣称跨文件断电原子性。已发出的请求不能改额度，下一次请求使用新预算，服务上限和总上下文仍有效，已发生的费用不清零。旧未携带能力字段的模型描述兼容原限制，继续旧分析可更新模型描述。只同步当前模型，不更改其他模型或密钥。

全部数据与模型回复均为合成；本版无API调用，也未实测131072Token真实超长生成。保存一个上限不要求模型写满该长度。本机只读核对未自动改动用户本轮输入。失败前的复现日志保留，不把它当修复后的成功证据。

最终排除核验：182个源码/课程文本文件未包含本地env密钥，.env.local被gitignore，asar无env/数据库；36桌面文件及61项需求同步、版本和两版保留检查通过。证据：build/output-save-privacy-audit.log、build/output-save-diff-check.log。

以下保留旧版验收，旧版预算/模型独立修改和取偏好较小值说明由本版联动及实际能力约束替代。


## 0.17.2-rel 长报告输出额度验收（2026-10-26）

16384原为软件前后端硬上限，不是当前DeepSeek的服务上限。实际请求取预算与模型输出较小值；本机核对发现预算16384而模型保存4096。经用户明确要求，两处分别调整为65536，其余配置、加密密钥和总预算保持；只查询/修改软件自有预算设置，没有读取聊天正文或调用API。

新预算默认输出65536，已保存人工小值不自动覆盖。软件配置允许512–1000000，仍按模型真实能力和总上下文约束，不把100万配置上限当API能力。DeepSeek官方端点的deepseek-flash/v4-pro最大输出393216，核验来源：[官方Chat Completions](https://api-docs.deepseek.com/api/create-chat-completion/)。接口元数据可保存output_limit_tokens；未知模型按上下文四分之一且最多65536作为初始建议。设置显示预算、模型及实际有效输出。

大于8192的请求默认最多等待30分钟，保留主动取消；较小请求2分钟。压缩最多16384，最终报告推荐65536，二者用途不同。截断继续标失败、不保存残缺JSON、不无限重试；输入与输出共同占上下文，预算仍按最大可能输出预占、真实用量结算。

| 验证 | 结果 | 项目目录证据 |
| --- | --- | --- |
| 核心 | 184项通过；新增65536请求传递、预占/释放、393216保存与越界拒绝。长缓存夹具显式配足预占预算，不改变用户总预算 | build/output-core-tests-final.log、src/core/tests/test_model_limits.py |
| 桌面 | 12组通过；65536原样传到请求、大合成响应完整、30分钟等待参数、保留人工值、接口上限及未知模型建议 | build/output-desktop-tests.log、tests/model-limits.test.js、tests/model-gateway.test.js |
| 界面/主进程 | 12组通过；预算65536保存、有效值取小、模型上限显示和原有聊天/弹窗/设置/权限行为 | build/output-ui-*.log |
| 编译核心 | core/roster/compression/people四项通过 | build/output-packaged-*.log |
| 包内实际集成 | 实际main/preload/编译core通过；默认65536、保存和私有RPC边界保持 | build/output-packaged-main.log |
| 发布一致性 | 35桌面文件及编译核心与包内逐字节一致；包/锁/health/页脚同步；只保留0.17.2及0.17.1和SHA256 | build/output-release-verification.log、release/SHA256.txt |
| 本机配置 | 模型4096→65536、预算16384→65536，其余预算不变；没有模型调用或读取正文 | build/qa/output-config-applied.json |

当前便携版SHA256：`327fa542377ae231d1fedf196bad566503d0e469060898ada516eb0416ad6d8b`。

本版没有真实模型长输出压力测试，不把合成20000输出Token计量样本当真实收费Token或API最大输出实测。65536是上限，不要求模型写满；长报告仍可能达到额度或超时，超长全员画像须按成员/时间分批。实际语义质量和第三方转发限制仍需服务验收。截图为实际Electron合成设置页，并已目视检查。旧版真实模型证据保留其版本，不作为本次长输出验收。

最终排除核验：177个源码/课程文本文件未包含本地env密钥，.env.local被gitignore，asar无env或数据库；60项需求逐字同步，证据见build/output-privacy-audit.log和build/output-diff-check.log。

以下保留历史验收，版本与发布文件保留情况以本节为准。


## 0.17.1-rel 弹窗空白逐级返回验收（2026-10-25）

点击软件内弹窗外的空白只返回最上层，底层页面不会收到同一次操作。会话Agent设置进入全局本人设置后，背景、关闭按钮及Esc均返回会话设置，恢复其未保存输入、勾选、滚动位置和焦点。根层关闭回原页面，切换账号/会话则完整清理旧层级。读取量提醒背景取消解析为false；读取记录确认复用原取消流程，不会因背景点击批准操作。写入不可取消或取消处理中，窗口遵循现有禁用状态。

| 验证 | 结果 | 项目目录证据 |
| --- | --- | --- |
| 新增弹窗专项 | 当前Electron实际鼠标与键盘输入通过：双层原生弹窗按实际打开顺序仅关顶层、父页草稿/焦点恢复、窗口内点击、双向边界拖动、Esc、范围清理、底层零点击、异步取消及不可取消写入 | tests/renderer-overlays.test.js、build/overlays-ui-overlays.log |
| 核心 | 182项通过，核心业务仅同步版本，不改变记录或模型行为 | build/overlays-core-tests.log |
| 桌面 | 12组通过，合成数据/模型替身 | build/overlays-desktop-tests.log |
| 界面/主进程 | 12组通过，含新增弹窗专项及既有聊天、设置、历史、传输、预算、媒体、容量和主进程 | build/overlays-ui-*.log |
| 编译核心 | core/roster/compression/people四项通过 | build/overlays-packaged-*.log |
| 包内实际集成 | 实际main/preload/编译core通过，私有RPC边界保持 | build/overlays-packaged-main.log |
| 发布一致性 | 35个桌面文件、编译核心与包内逐字节一致；版本一致；只保留0.17.1及0.17.0和SHA256 | build/overlays-release-verification.log、release/SHA256.txt |

当前便携版SHA256：`afe4cb0fc44c8a64b8c150bfdf6cdb3354e01cfe03afb30c459c5c3646f6164e`。

本次没有调用模型API，不把0.17.0的真实接口回执当作本次新增验收；所有运行数据均为合成。软件外的系统文件选择框与独立QQ官网登录窗口保持原系统行为。当前层关闭等同原取消/关闭，不自动保存；上级草稿仅暂存于当前软件窗口，不跨重启保存。无新依赖或数据契约变更，行为见src/contracts/ui-overlays-v1.md。

补充发布核验：同一弹窗专项在实际app.asar界面再次通过（build/overlays-packaged-overlays.log）。174个源码/课程文本文件的本地密钥排除检查通过，.env.local被gitignore，asar无env或数据库；详见build/overlays-privacy-audit.log。

以下保留旧版验证，版本与便携包保留情况以本节为准。


## 0.17.0-rel 连续任务、自主读取与原话文件验收（2026-10-25）

针对“明确要求今天全部私聊问答、原封不动生成MD，却反复确认”的问题，保留本分支原始用户请求和后续补充；旧助手要求澄清不作为用户要求。“继续”“今天所有的”沿原任务执行。今日全部私聊文件任务按账号和时间批量读取活跃记录，不逐个打开全部历史联系人；未覆盖指定范围或未生成要求的文件不得完成。

短材料（规范化消息约16KB UTF-8及以下，并受单页容量约束）直接读原文，不额外调用压缩。长材料复用有效上下文、按需压缩未覆盖部分；不清楚时定向回源。逐字MD由export_messages核验来源哈希后从数据库字段生成，保留多条回答、换行、空格、标点和表情；模型选择范围，程序保存原话。消息痕迹显示“已处理”，包含原文读取和摘要，详细过程区分两者。

| 验证 | 结果 | 项目目录证据 |
| --- | --- | --- |
| 核心 | 182项通过；8项自主任务专项覆盖旧澄清历史、简短补充、失败继续、任务元数据来源、批量时间检索、方向和关键词、短记录/未读分页、逐字文件和来源变化 | build/autonomy-core-tests.log、src/core/tests/test_agent_autonomy.py |
| 桌面 | 12组通过；实际Python核心＋合成模型验证过早结束被拒绝、自动接续、两人全部回答导出；长记录首次压缩、复用时不再压缩 | build/autonomy-desktop-tests.log、tests/workspace-agent.test.js |
| 界面/主进程 | 11组通过；原文读取/已处理标识、会话隔离、连续聊天、私有RPC边界和窄窗口 | build/autonomy-ui-*.log |
| 编译核心 | core/roster/compression/people四项通过；含编译后批量读取和原话MD工具 | build/autonomy-packaged-*.log |
| 包内实际集成 | 实际main/preload/编译core通过；通用界面RPC不能调用私有压缩/附件接口 | build/autonomy-packaged-main.log |
| 发布一致性 | 35个桌面文件和编译核心与包内逐字节一致；包/锁/health/页脚版本一致；只保留0.17.0与0.16.0及SHA256 | build/autonomy-release-verification.log、release/SHA256.txt |
| 真实模型接口 | 当前配置deepseek-flash，合成工作区；旧对话连续两次错误澄清后只问“今天所有的”，2次调用、11617 Token、0次压缩、5秒，生成两人的原文问答MD，分开发送的回答完整、无无关私聊 | build/qa/live-agent-autonomy.json |

该真实接口开发验收共执行两次成功样本，合计4次模型调用、23127 Token；第二次为0.17.0，前一次为版本更新前的开发工作区，分别保留聚合回执。配置读取/解密启动失败发生在模型调用之前，不计入这4次调用。没有调用真实QQ聊天记录；真实接口证明所列合成场景可运行，不证明私人聊天的全面语义召回。MiniMax旧版证据保留原版本，不作为本版验收。

压缩有损，长材料可用摘要定位，但原话文件必须回源；精确计数/顺序继续使用SQL。自动语义选择仍可能遗漏，任务受预算、32次决策和100个工具事件约束，超限显示实际未完成进度。三角色多轮协作与共识实验仍未实现。新主题/新对话不能靠隐藏任务元数据继承旧私聊任务；任务锚点须存在于当前可见用户请求。

当前便携版SHA256：`abd7791d486bde067bdacd4785fbb083b1394772c9ecb1e26824da974e36c9b3`。

0.17最终排除检查：170个源码/课程文本文件未包含本地env密钥，.env.local被gitignore，asar中无env或数据库；35桌面文件及版本字段、58项需求同步和两版保留通过。密钥未写入提交材料。证据：build/autonomy-privacy-audit.log、build/autonomy-diff-check.log。

以下保留旧版验收；0.16“全部记录先压缩”策略已由本版短原文、长按需替代，旧版本结论只适用于当时。


## 0.16.0-rel 图片缓存、画像容错与统一上下文验收（2026-10-25）

记录任务按“核验旧上下文 → 压缩未覆盖部分并独立保存 → 执行预设或自定义问题 → 不清晰时定向回源、再完善压缩”运行。画像/风格不再因关键词跳过缓存。精确计数/顺序用SQL，摘要不冒充逐字原话。成功压缩与最终任务状态分开；旧失败任务的已完成分块经哈希核验恢复处理痕迹，未完成或只完成部分长消息不误标全量。

| 验证 | 结果 | 项目目录证据 |
| --- | --- | --- |
| 核心 | 174项通过；新增10项覆盖五图缺失跳过、画像容错、缓存跨预设/增量/回源、暂停、哈希变化、旧失败进度、未读分页及局部细化 | build/cache-first-core-tests.log、src/core/tests/test_context_pipeline.py |
| 桌面 | 12组通过；真实核心＋合成模型验证先压缩后任务、换画像预设不重复压缩、文件与图片、账本和取消 | build/cache-first-desktop-tests.log、build/cache-first-agent-final.log |
| 界面/主进程 | 11组通过；消息已压缩标记、复用/新增计数、预设只填入、群/私聊隔离、Markdown转义、私有接口、窄窗口输入区 | build/cache-first-ui-*.log、tests/renderer-conversation.test.js |
| 编译核心 | core/roster/compression/people四项通过，新增压缩私有RPC、人物单条跳过、失败后保留和画像复用 | build/cache-first-packaged-*.log |
| 包内实际集成 | 实际main/preload/编译core通过；workspace.context.commit与ai.context不可从通用界面RPC调用 | build/cache-first-packaged-main.log |
| 发布一致性 | 全部35个桌面文件及编译核心与包内逐字节一致，包/锁/health/页脚同步；只保留0.16.0与0.15.0 | build/cache-first-release-verification.log、release/SHA256.txt |

补充检查：图片候选查询/识图/保存不误标正文已读；162个源码/课程文本文件的本地密钥排除检查通过，asar无env/数据库。

当前便携版SHA256：`dd70b74849ae394fdd7264b607226f83bbe3c389a6f0a3a5364e5202d3072177`。

图片采用实际文件可用性检查，内容合适与否须实际识图。合成测试的前两张缺失、后五张可读，成功保存五张；没有调用真实识图模型评判私人图片。真实本机仅做只读文件可用性诊断，不把私人图像、聊天正文或身份写入作业证据。四张界面截图为实际Electron渲染的合成数据，见证据/*_0.16_合成测试.png。

本版没有收费API调用，不把合成替身和旧版MiniMax记录当作本版在线模型验收。压缩会有损，自动检索/归纳可能遗漏，模型语义和真人风格尚需人工验证。旧版分析存档只有摘要遗漏说明，定向回源使用持续聊天Agent；三角色多轮协作与共识实验仍未实现。

以下保留旧版本验收，0.15中画像强制原文等策略已由0.16替代。


## 0.15.0-rel 会话聊天、三类记忆与多模态验收（2026-10-25）

群聊/私聊AI主入口改为直接聊天，各自保存多个主题和连续上下文，可追问、修改与查看旧分支。全局对话独立，负责明确范围的跨会话任务。预设只填写输入框，不立即执行；记忆、身份和Agent设定集中在次级窗口，旧分析结果保留为存档。

会话概括、成员（含我）和消息压缩记忆在本地SQLite中分别维护；私聊有双方身份。成功分析保存有来源的观察与摘录，更新独立自动Agent背景，人工Prompt/身份和纠正锁定优先。画像无原文来源拒绝结束；未读/压缩区间按真实成功覆盖计算，变化后失效，精确任务回原文/SQL。暂停开关覆盖新旧分析、缓存复用及仅统计/导出的任务。

| 验证 | 结果 | 项目目录证据 |
| --- | --- | --- |
| Python核心 | 164项通过，含13项新会话记忆专项 | build/conversation-core-tests.log、src/core/tests/test_chat_memory.py |
| 桌面 | 12组通过；真实核心工具、纯回复、固定私聊、图片/语音/文本附件、Unicode文本分页、原生选取与账号变化校验，模型为合成替身 | build/conversation-desktop-tests.log、tests/workspace-agent.test.js |
| 界面/主进程 | 11组通过；预设只填入、持续会话/草稿、三记忆视图、私聊身份、全局本人、附件绑定、范围/迟到响应、HTML转义及Markdown；1200×680、1540×900/1100输入区可见 | build/conversation-ui-*.log、tests/renderer-conversation.test.js |
| 编译核心 | core/roster/compression/people四项通过；people包含固定群/私聊、三类记忆、Agent背景、本人设置与附件 | build/conversation-packaged-*.log |
| 包内真实集成 | 原生main/preload/core验证会话聊天、记忆和本人设置；私有附件/模型启动接口不能从通用RPC调用 | build/conversation-packaged-main.log |
| 发布一致性 | 34个桌面文件逐字节一致、核心一致、包/锁/health/页脚版本一致；asar无env/数据库，密钥排除扫描通过 | build/conversation-release-verification.log、scripts/verify_release.cjs |

截图均为实际Electron合成界面，已目视检查：证据/群聊AI聊天_0.15_合成测试.png、私聊成员记忆_0.15_合成测试.png、群聊三类记忆_0.15_合成测试.png、全局本人设置_0.15_合成测试.png。不是实际私人聊天或真人画像效果证据。

多模态支持有限类型的图片、语音及UTF-8文本，每份8MB、每轮4份；图片/语音需要对应模型配置，文本分页并标明剩余，PDF/视频/其他Office附件暂不支持。任务受16次逻辑模型调用、容量和预算约束，不能承诺任意规模一次完成。数据库修改仅限受控软件工作区，QQ源库只读。

本次没有调用收费API，也没有登录真实QQ或验收真人画像。旧版0.12/0.13的真实Minimax记录保留原版本及样本规模，不作为本次新增能力的在线证据。三角色多轮共识、真人反馈、个人信息等缺口保持原状态。

便携程序：QQ-Insight-0.15.0-rel-portable.exe，SHA256：`7d5261f9f1c69a33fc5600e76fe64f7369a5061dbfdfb0221f37f2cf92110673`。发布目录仅保留0.15.0与0.14.1两版及对应校验。需求R42–R50，接口与边界见src/contracts/ai-v12.md。

## 历史版本验收记录

以下“当前”均指对应版本验收当时，现行版本及保留文件以上表为准。

# 当前0.14.1-rel界面验收

## 0.14.1-rel 群聊简洁界面验收（2026-10-25）

群聊标题旁仅保留“AI分析”和“其他功能”。发言成员、独立成员缓存、官网全体成员及群列表导出统一收进菜单，群聊设置与历史结果也位于菜单中；不再在会话列表上方常驻导出按钮。分组及简短说明保留名单来源和权限区别。私聊、全账号及未选择群时只有群列表导出，成员操作仅绑定当前群。

| 验证 | 结果 | 项目目录证据 |
| --- | --- | --- |
| 核心 | 151项通过 | build/tools-core-tests.log |
| 桌面 | 12组通过 | build/tools-desktop-tests.log |
| 界面/主进程 | 10组通过；菜单默认收起、四类导出、设置/历史入口、Esc与外部关闭、焦点返回、群/账号/私聊范围、切换后旧菜单拒绝执行、1200宽布局 | build/tools-ui-*.log、tests/renderer-workspace.test.js |
| 打包核心 | core/roster/compression/people四项通过 | build/tools-packaged-*.log |
| 包内集成 | 真实main/preload/core通过；测试中预期拒绝通用RPC直接调用私有操作 | build/tools-packaged-main.log |
| 发布一致性 | 33个桌面文件逐字节一致、核心一致、版本同步；env及数据库未入asar；本地密钥排除扫描通过 | scripts/verify_release.cjs、release/SHA256.txt |

已目视检查合成Electron截图：证据/群聊简洁界面_0.14.1_合成测试.png、证据/其他功能菜单_0.14.1_合成测试.png。未调用收费API或登录真实QQ官网，不把本次入口整理当作真实全员名单完整性验收；缓存缺失与官网权限限制继续保留。

便携程序：QQ-Insight-0.14.1-rel-portable.exe。SHA256：`5df2f6cd1d52c2bf6c94125fbecb787663277cbd14c905e8e6a02c7a5880fdb1`。仅保留0.14.1与0.14.0两版便携程序及各自校验文件。需求新增R41，数据及IPC契约未变，入口说明补充到src/contracts/roster-v3.md。

# 当前0.14.0-rel对话验收

## 0.14.0-rel 多对话与上下文验收（2026-10-25）

全局Agent按对话保存，可新建、重命名、连续追问、修改旧问题和重新生成。新请求只读取当前账号当前对话当前分支；其他对话、被改写问答及其后续旧回答不进入前情。旧分支、文件与费用保留，可切回查看。旧版任务逐个迁移为独立对话，不自动拼接。

本机完整保存已发送问答，模型本轮容量不足时提供明确标记的部分历史，受控chat_history工具可回读完整旧回答。未发送草稿在窗口内切换时暂存，不承诺重启恢复。默认群聊，私聊须明确涉及；同对话普通追问可继承上一轮范围，明确群聊后过滤旧私聊。群/人物长期记忆继续按原来源规则复用，并非每个对话另建人物库。

| 验证 | 结果 | 项目目录证据 |
| --- | --- | --- |
| Python核心 | 151项通过 | build/chats-core-tests.log |
| 对话专项 | 7项：同对话普通续问、跨对话/账号隔离、编辑/重生成分支、私聊过滤、长答回读、分页/重命名/忙碌、迁移/备份/循环拒绝 | src/core/tests/test_workspace_chats.py |
| 桌面 | 12组通过，实际核心验证上下文进入请求、修改排除旧分支、新对话不混入 | build/chats-desktop-tests.log |
| 界面/主进程 | 10组通过，含新建/命名/编辑、失败保留输入、切换草稿、文件及迟到响应；1200/1540宽度检查 | build/chats-ui-*.log |
| 打包核心 | core/roster/compression/people四项通过，people含真实stdio连续对话与改写分支 | build/chats-packaged-*.log |
| 包内实际界面集成 | 原生IPC创建、保存、命名、查询对话；界面不能直接调用私有begin启动模型 | build/chats-packaged-main.log |
| 发布一致性 | 33个桌面文件逐字节匹配，核心与已验收exe一致；仅保留0.14.0与0.13.1 | scripts/verify_release.cjs、release/SHA256.txt |

测试使用合成数据和合成模型返回，本次未调用收费API，不宣称真实模型对长对话理解、真人效果或在线QQ已验收。历史0.12/0.13的真实Minimax记录保留原版本和规模，不作为本次新增功能的在线证据。截图为合成Electron页面：证据/全局Agent独立对话_合成测试.png。

新版便携程序：QQ-Insight-0.14.0-rel-portable.exe，SHA256：`a095b2ad60b56b33f7b747fe5ddb9853efe9a11c8595d4bc10cf2846385ef818`。契约见src/contracts/ai-v11.md；完整需求与状态见《需求文档与完成对照.md》。三角色多轮协作仍属原有待实现项。

# 当前0.13.1-rel设置界面验收

## 0.13.1-rel API设置整理验收（2026-10-25）

设置按“模型接口／预算与用量／数据与账号”分类；模型接口采用左侧配置列表、右侧单项编辑，文字、识图、语音分开，高级参数默认折叠。参考[CC Switch官方项目](https://github.com/farion1231/cc-switch)的集中配置管理思路，自行实现，没有新增依赖。原有加密存储与API契约继续使用。

核心144项、桌面12组、界面/主进程10组通过；4项打包核心测试通过，包内实际主进程/预加载/核心集成通过。33个桌面文件逐字节匹配工作区，打包核心与已测试核心一致。新增设置界面测试覆盖配置编辑与启用分开、空密钥保留、遮罩恢复、未保存切换提醒、模型搜索、迟到响应隔离、1200/1540窗口布局。截图已目视核对，均为合成数据。

日志：build/settings-core-tests.log、settings-desktop-tests.log、settings-ui-*.log、settings-packaged-*.log；截图：build/qa/api-settings-text.png、api-settings-vision.png、api-settings-advanced.png。核心、桌面、界面和打包验证均未请求收费模型，不宣称本次完成真实服务或在线QQ验收。

源码及课程目录205个非忽略文件扫描无已存API Key，env继续被Git忽略；包内无env或用户数据库。仅保留0.13.1和0.13.0两版便携程序，SHA256已同步。新版SHA256：`b33906a8f2110e411f0d6e872553224771b68e93baf90dec2d9dd5ea2670c421`。

# 当前0.13.0-rel验收

## 0.13.0-rel 全局Agent、群记忆及摘要复用验收

2026-10-24更新。使用当前最终版本运行本地验证；真实接口只读取合成工作区。原0.12的3000条Minimax速读与750条人物测试保留为既有证据，本节7个小场景不冒称3000条复测。

| 验证 | 结果 | 项目目录证据 |
| --- | --- | --- |
| Python核心 | 144项通过 | build/workspace-core-tests.log |
| 桌面接口 | 12组通过 | build/workspace-desktop-tests.log |
| Electron界面与主进程 | 9组通过：workspace/history/transfer/ai/media/budget/capacity/agent/main-smoke | build/workspace-ui-*.log |
| 打包核心实际stdio | core/roster/compression/people共4项通过，people包含全局工具 | build/workspace-packaged-*.log |
| 群与私聊隔离 | 默认仅群聊；明确私聊才开放；新任务不带入无关前情；综合人物推断不复制到单群记忆 | test_workspace_agent.py |
| 旧摘要复用 | 合成3000旧消息+1新消息：复用3000、原文1；请求材料3526071→148848字节，模拟调用100→37 | workspace-core-tests.log |
| 包内一致性 | 32个桌面文件逐字节匹配，打包核心与已验收核心一致；版本0.13.0-rel | scripts/verify_release.cjs |
| 密钥/文件 | 本机env被Git忽略，非忽略源码和提交目录扫描无密钥；asar白名单不含env/数据库 | build/qa/workspace-secret-scan.json |
| 版本保留 | 最新0.13和历史0.12，共两份便携exe；旧包及匹配校验文件已删除 | release/SHA256.txt、AGENTS.md |

### 真实MiniMax-M3工具任务

| 场景 | 结果 | 涉及来源消息 | 模型调用 | 总Token | 复用消息 |
| --- | --- | --- | --- | --- | --- |
| 今日群聊与职责重点 | 通过 | 5 | 4 | 9915 | 0 |
| 最近一周工作任务→MD | 通过 | 6 | 6 | 24695 | 5 |
| 今天发言顺序→只有人名的XLSX | 通过 | 0 | 3 | 8329 | 0 |
| 群聊与私聊表达比较 | 通过 | 5 | 9 | 30485 | 0 |
| 人物群聊发言与事情 | 通过 | 4 | 5 | 14186 | 0 |
| 实际看图→保存表情 | 通过 | 1 | 6 | 12366 | 0 |
| 再次分析→复用已读摘要 | 通过 | 5 | 3 | 11579 | 5 |

Excel场景通过SQL直接导出5条发言，因此没有向模型提供原消息正文，来源消息数显示0；实际核对XLSX内部只有“人名”一列及5行正确姓名，排除昨日消息。MD保留任务归属、延期和已取消事项；图片通过真实识图调用后才保存原始图片字节。人物统计实际来源为work/fun/stickers三个群、4条该人物消息，不含私聊；风格比较则包含明确授权的私聊。

最终各场景成功样本合计36次调用、111555 Token，发布方参考价估算0.22239084元。它们来自多次修复后的分项重跑，不是一次无失败运行。本次全局功能完整开发验收累计108次调用、347877 Token，参考估算0.67130616元，包含初期失败、范围审计和恢复；未知用量0次。参考估算不是Coding Plan或实际扣费账单。

曾发现并修复：描述性参数被复制、画像证据归因错误、空响应、图片索引缺失、群聊任务误读私聊、人物任务漏读其他群、识图512输出额度截断。失败和费用均保留。语义抽查仍发现人物事件报告自行选定最近一周及时间描述偏差；实际覆盖合成对象全部4条群发言，但不据此声称任意真实问题语义全对。真人画像与开放任务仍需人工核实。

重启后该合成工作区保留9条任务、4条群记忆、6条人物记忆和4份上下文缓存；备份往返、人工更正锁定、失效缓存回源和失败删除另由核心测试验证。

证据：`课程大作业/证据/全局Agent真实接口验收.json`、`课程大作业/证据/全局Agent失败与修复记录.json`；实际文件：`课程大作业/证据/全局Agent工作清单_合成样例.md`、`课程大作业/证据/全局Agent发言顺序_合成样例.xlsx`、`课程大作业/证据/全局Agent表情包_合成样例.png`。入口截图为Electron合成界面测试，不能当真实模型截图。

当前便携版：QQ-Insight-0.13.0-rel-portable.exe，SHA256：`862994c0e4f13385ffe8b1b3ae75ef9197836bd773ff21a38b6f3c20eac5f1a0`。历史0.12及其校验仍保留。三角色协作、共识对比、真人反馈和个人信息继续留空。

# 0.8.1-rel 验证（2026-10-13）

- 合成核心110项、9组桌面回归与消费保护通过；新增所有端点官方模型价、已列明别名、未知模型、北京时间高峰/午休/周末/假期、缓存读取/写入、长上下文门槛、原未知费用补算及幂等检查。
- 媒体/预算界面与主进程集成通过；界面标明参考估算、来源及日期，私有历史价格补算RPC不能从界面直接调用。
- 7组界面全部通过；最终核心exe验证官方时段价、历史补算与分段汇总，stdio回归通过。0.8.1便携包构建、包内主进程集成及桌面/核心逐文件一致性校验通过，SHA256见 `release/SHA256.txt`。
- 在用户自己的软件AI账本内补算31条原无定价记录，仅改费用及价格元数据，不改Token、正文、状态或源QQ库。保留缺失用量的未知费用。
- 本次上海已存模型最小请求仍返回HTTP429，安全解析类别为服务额度，没有报告上下文或TPM上限。未调用同学收费接口。不能据此断言4万Token限制，也不能宣称上海真实群聊已全部通过。

价格核验来源：DeepSeek官方价格页、OpenAI模型及价格页、MiniMax中国平台按量页、Claude官方价格页。元数据含来源及核验日期；Qwen等既有百炼快照保留原核验日期。价格和2026节假日快照需随发布更新；未知年份工作日窗口按高峰保守估算。历史费用按当前快照补算，非服务商账单或当时价格证明。

## 之前版本的验证记录：0.8.0-rel（2026-10-13）

- Python 3.14合成核心106项通过，新增七功能分段摘要、多层汇总、关注对象隔离、汇总预算失败和恢复、非法证据收费。8组桌面回归和独立消费保护测试通过。
- 容量界面验证真实记录测试与合成容量测试分别标注，未知上下文上限不冒充实测最大值。7组界面及主进程集成验证采用合成记录。
- 最终核心可执行文件的stdio与压缩专项通过：七功能、自定义字数、短证据恢复、分段读取后汇总和信息损失提示；不请求真实模型。
- 实际模型合成记录：Responses接口完成关闭压缩1001条、适度3001条、强力5001条；这是软件生成的合成记录，不能代替真实群聊效果。
- 用户指定本地导入群真实记录：关闭压缩1001条完成，4个分块，接口累计输入160391、输出4672 Token。适度3001条未全部完成；分段强力5001条有12次成功请求，最终汇总未完成，受本次验收30美元消费保护停止。成功单段最多652条、成功请求最大输入27254 Token，两项独立统计，不代表确切上下文上限。
- 本次受限验收累计统计29.592552美元；共享账号在没有本测试请求运行期间的额外消费不计入本次测试，运行期间所有统计增量保守计入。账号统计无法归因每条请求，费用记录与模型Token账本分别保留。未继续发起Sorux收费请求。
- 上海接口的软件已存配置曾完成最小和部分大请求，此后Pro与Flash最小请求均返回服务额度类429；用户提供上海和MiniMax密钥的直接请求返回401。容量和TPM未测得确切上限。这些返回不能证明服务永远不可用。

真实正文、账号、群标识及密钥不放入提交或测试夹具；仅使用软件自己的导入数据库和AI历史，不写源QQ数据库。用户授权的真实记录验收仅证明上述完成情况，未验收在线QQ兼容性或全部模型效果。输出字数是目标，不能保证模型精确计数；分层摘要可能丢失细节。

0.8.0便携包构建完成，包内主进程/预加载/核心集成通过，全部桌面文件和核心与最终源码构建逐文件一致；最终校验值见 `release/SHA256.txt`。测试模型配置及成功下限已加密保存到用户AI设置，保留原激活模型；没有继续发起付费请求。

## 之前版本的验证记录：0.7.0-rel（2026-10-13）

- Python 3.14合成核心：101项通过；新增全部七功能的压缩/字数、别名证据恢复、非法引用收费、图片来源、原文模式、长输出存储、缓存分离与群默认值。
- 大范围合成材料：2002条不同长消息，完整分块118→强力压缩45，材料2491545→653776字节；3002条以重复确认为主的消息，84→1个分块，材料865611→2104字节。是UTF-8材料体积，不是实际输入Token、费用或真实群聊效果。
- 8组桌面、7组Electron界面以及实际主进程/预加载/核心集成通过；界面验证1234字、强力压缩、非法字数拦截和默认值保存。截图 `build/qa/ai-analysis.png`、`build/qa/ai-compression.png`。
- 新打包核心stdio测试与压缩专项均通过；压缩专项在真实可执行文件内验证七个功能的字数、证据别名恢复和损失说明，不发起模型请求。
- 0.7.0便携包构建和包内主进程集成通过；桌面源码、打包文件及核心逐文件匹配，SHA256见 `release/SHA256.txt`。

未使用真实模型密钥、QQ消息或在线QQ。输出字数为每段及每份草稿的目标，不保证模型精确计数；多段合并可能更多。压缩显式标注信息损失，用户仍须核实重要原文。

## 之前版本的验证记录：0.6.0-rel（2026-10-12）

- Python 3.14 合成核心回归：94项通过，包含完整请求动态拆分、时间顺序、普通分析图片索引、旧任务容量更新和容量测试预算。
- Node 桌面回归：8组通过；新增容量元数据、端点隔离、有界测试、上下文失败区间、TPM分类、取消、用量缺失和旧测试失效。
- Electron 界面：原6组加容量界面共7组通过；验证自动填写、手动保存、超量弹窗返回/继续。
- 主进程/预加载/核心集成通过；新打包核心 stdio 测试通过（SQLCipher、导入、隔离、分页、备份）。
- 0.6.0便携包构建和包内集成通过，桌面文件/打包核心逐文件匹配；SHA256见 `release/SHA256.txt`。
- 容量设置截图为隐藏Electron窗口的合成测试：`build/qa/ai-capacity-settings.png`。

未使用真实模型密钥、消息或QQ；软件内的容量测试按钮由用户手动触发后才请求配置的服务。合成首尾校验只确认该合成请求成功完成，不能证明真实群聊分析质量。容量未触及失败边界时只能报告已成功下限。

## 之前版本的验证记录：0.5.1-rel（2026-10-08）

- Python 3.14 核心回归：64 项通过，整理目录后再次通过。
- Node 桌面回归：7 组通过，包含新 tools 助手路径、超时及取消。
- Electron 界面：历史、工作台、导入导出、群 AI、媒体、预算共 6 组通过。
- Electron 主进程 / 预加载 / Python 整体：合成账号、7 个功能、群角色、私有 RPC 边界通过。
- 打包核心：SQLCipher、205 条合成消息、增量 / 全量、分页、账号隔离、备份往返通过。
- 便携包构建成功；全部桌面代码及打包核心与当前源码 / 核心逐文件一致。
- 历史新增回归：点击卡片、加载期间网格保持、失败保留选择、关闭详情后迟到响应、群与功能切换；消息请求默认倒序，手动正序仍可用。
- 当前包校验值见 release/SHA256.txt（由打包校验脚本生成）。

未调用真实模型、未启动真实 QQ、未以真实消息作为测试夹具。以上不代表真实模型效果或所有 QQ 版本已兼容。
测试产生的临时工作目录与旧包移入回收站；data 中保留原库、备份和个人文件。

复现：README.md 所列测试与构建命令；构建后运行 node scripts/verify_release.cjs 更新 SHA256。


## 0.9.0-rel 名单导出验证（2026-10-23）

- 核心完整合成测试：117 项通过，含新增 7 项名单测试（双名称、最近非空缓存、UID/QQ去重、公式转义、账号范围、旧投影恢复、备份兼容）。日志：build/roster-core-tests.log。
- 桌面 test:desktop：10 组通过，含专用导出入口对保存路径绑定、参数、取消的验证。日志：build/roster-desktop-tests.log。
- Electron 合成界面：workspace、history、transfer、AI、media、budget、capacity，以及 actual main/preload/core 集成全部通过。workspace 测试实际点击两个导出入口并验证群与账号参数；截图 build/qa/workspace.png 已目视检查。
- 核心打包成功，packaged-roster-smoke.py、packaged-core-smoke.py、packaged-compression-smoke.py 均通过。名单专项通过真实 stdio 调用，核对实际 CSV 双名称内容与跨账号拒绝。
- 受限环境阻断本机测试服务，桌面和 Electron 测试切换到获准环境重跑通过；测试只使用本机合成数据，不发送真实模型请求。
- 未对真实 QQ 名单或在线 QQ 做验收，成员导出仅涵盖本地聊天中出现的发言者；名称是缓存观测，旧缓存缺失字段需重新导入原QQ库。

- 0.9.0-rel 便携包构建成功（使用本机 Electron 发行文件），包内版本与名单导出模块已核对，携带核心与已测试核心 SHA256 一致。便携包 SHA256：52035c06a1459308a8a8b78742cbb917ec3b4e3dfaa8a0ab9d6545b69776ed2d。保留旧版便携文件，未发布到外部。


## 0.10.0-rel 官网全体成员导出（2026-10-23）

- 用户明确授权官网扫码登录导出。名单仅走官网专用读取流程，不发送模型、不发消息、不修改群成员。
- 核心合成完整回归118项通过；其中名单专项8项，验证未发言成员快照、账号/群归属、数量与重复校验、双名称CSV、旧备份兼容。日志 build/web-roster-core-tests.log。
- 桌面11组通过，包括官网三页分页、动态人数、重复/短页、权限拒绝、身份变化、临时会话清理、读取端点白名单、保存路径绑定、取消/失败/并发。日志 build/web-roster-desktop-tests.log。
- workspace/history/transfer/AI/media/budget/capacity与主进程/preload/core集成8项通过；workspace实际点击三个名单入口；补测两个名单RPC均不能从通用界面RPC调用。
- 真实Electron无凭据临时窗口可加载官网公开页面，QunHandler.request助手存在；没有登录、没有读取任何真实成员。日志 build/web-roster-public-page.log。
- 核心已打包，packaged-roster/core/compression三项烟雾测试通过；专项以合成全体成员快照通过真实stdio导出CSV，未发言成员及双名称均核对。
- 页面布局截图 build/qa/workspace.png 已目视检查；登录、请求和导出逻辑的合成验证不能替代真实账号权限及真实分页验收。首次使用需用户亲自扫码登录，官网无权限/接口变化时拒绝导出部分名单。

- 0.10.0-rel便携包生成成功，包内相关源码与工作区逐文件核对一致，包/锁/核心/页脚版本一致，携带核心SHA256与已测试核心相同。便携包SHA256：2ab89b2d519d10092615e1e15498334f6c8112cd8beb1bfab9d66bafcda490ea。未执行真实账号扫码登录后的名单验收，保留旧版便携文件。


## 0.11.0-rel 普通成员客户端缓存导出（2026-10-24）

- 在用户已缓存的群资料库只读确认group_member3，昵称/群名片与消息字段做内存匹配；最终解析器在两份现有缓存上直接运行验证成功。未输出或导出真实身份，未写QQ或应用数据库。真实缓存数量存在相等、少于及多于群资料人数的情况，因此数量相等不作为实时完整名单证明。
- 核心全量124项通过，最后名称空白保真调整后6项成员缓存专项再次通过；覆盖未发言成员、原昵称/群名片、按群替换、跨账号隔离、缺失/不完整/过期快照、未知字段及错误类型回滚、备份往返和不写源文件。
- 桌面11组通过；新增数量不匹配默认取消与cache_stamp绑定测试。workspace/history/transfer/AI/media/budget/capacity及真实main/preload/core的8项界面集成测试通过。合成截图build/qa/workspace.png已目视核对。
- 核心打包完成，packaged-roster/core/compression三项通过。名单专项经真实stdio导入独立group_member3，校验无消息成员和双名称CSV。
- 用户使用时应更新一次记录以补导入成员缓存。可尝试在QQ成员列表加载后退出QQ再更新；具体群是否当前完整、刷新是否成功尚未验收。缓存不足或过期明确提示，不回退为发言者名单冒充全体。

- 0.11.0-rel便携包已生成；包/锁/核心/界面版本同步，包内相关界面源码逐文件核对一致，携带核心SHA256与已测试核心一致。便携包SHA256：80aae5eeec5a1ecceb0f00317d350d173876d20ee10922f70dc997ec85d3cf85。未对具体群的实时全员名单作完整性承诺。


## 0.12.0-rel 人物风格、记忆与失败历史（2026-10-24）

核心128项通过；桌面11组通过；8项Electron界面/主进程通过；打包核心、名单、压缩、人物4项通过。128项最终回归包含风格中断不发布局部Prompt及单次报告不混入旧版Prompt。Minimax-M3真实接口3000/3000条合成速读通过（158144 Token，98.06秒）；人物跨3群750/750条最终重跑通过（80294 Token，53.545秒），读取旧记忆并生成可复制Prompt。首次风格在645条完成后105条分块失败，drafts对象数组被严格拒绝，明确字符串契约后继续成功；失败尝试保留。全部17次调用299275 Token、参考价估算0.72985374 CNY，非实际订阅扣费账单。重启后20位来源档案、其中5位有模型画像观察，风格Prompt保留。没有真人相似度或三角色协作验收。

日志在build/people-*.log；聚合结果build/qa/live-minimax-3000-final.json。编译后核心与resources/core一致，asar中30个桌面源文件逐字节一致，版本0.12.0-rel。便携版SHA256：1b32798dd8a25242a50b0c30d274ac70c03f8c867bb97fd8f3dbfe17457f1f57。本地.env.local被.gitignore排除，非忽略文件及大作业目录扫描无该密钥；便携包只包含桌面源码、package.json和构建核心。

最终隐私核验：187个源码/脚本/课程文本未包含本地env密钥或本次抽样账号/会话标识；旧test_core夹具两处真实账号改为合成账号，8项专项通过。asar排除env与私人数据库，临时加密登录状态已清理，git diff --check通过。证据build/private-final-privacy.log、build/private-fixture-privacy-tests.log。

0.18.5打包完成：npm run dist成功，包内main/preload/core集成通过，verify_release核对桌面文件、核心与离线许可逐字节一致。便携包QQ-Insight-0.18.5-rel-portable.exe，97219785字节，SHA256 3bbea92056c020b27d1d5324efd3f7b22e92df79aa990bc53fbb7b106b6e14ff。release仅保留0.18.5与0.18.4及校验文件；未上传远端。公开OpenCode模型元数据GET核对成功（1000000上下文/384000输出），没有模型生成调用。

## 完整解压分发包（2026-11-09）

用户要求直接解压并避免缺少解密系统。本次仅制作 0.18.5 完整 ZIP，不修改应用代码、版本或原便携构建流程。原包已含 SQLCipher，缺少的是未随单文件包提供的外部自动取钥脚本。

- 交付：`release/QQ-Insight-0.18.5-rel-complete-win-x64.zip`，151375027 字节（约 144.36 MiB），101 个文件；SHA256 `a8c04f34b6c80f22b4b746afc4bcb037f053bce8373ae9ea89e5aec6fb91fd9f`，旁附 `.zip.sha256`，包内含文件级校验清单及使用说明。
- 复用 `build/release-0.18.5/win-unpacked`；`node scripts/verify_release.cjs build/release-0.18.5` 重新确认桌面源码、核心、离线许可与既有 0.18.5 一致。仅从该应用目录及助手三文件白名单取材，不包含本机数据目录、用户配置、真实数据库、密钥或 API Key。
- 助手在应用旁 `tools/qq-win-db-key-master` 独立提供未修改的 `scripts/windows/ntqq/windows_ntqq_get_key.ps1`、`README.md` 与 `LICENSE`。三者与 QQBackup 上游 master 逐字节核对相同；SHA256 分别为 `99306030f51a2264c0effda6d395a969ec1b00cfe1bf262286769fec0a78474a`、`4e9aedf6716c303fa98b0e614f94f947a432a066ecee91d45d2e5d66a072b83c`、`c73d0d97f0c8056b9cdda669ba73c40dd54f8e6ce9f9a15b1ebd05ad3b2f47f7`。来源为 `https://github.com/QQBackup/qq-win-db-key`；自定义非商用许可独立保留，不以 MIT 覆盖。包内说明解释原应用许可材料中“不提供外部助手”与此完整 ZIP 单独附带组件的区别。
- ZIP 完整性检查、全部文件哈希和重新解压后的文件校验通过。把包内 key-extractor 模块提取到独立测试目录，清除助手环境变量后，按实际 app/resources/executable 路径只找到本 ZIP 内的脚本，未回退到开发目录。Windows PowerShell 按助手自身 UTF-8 读取方式解析脚本，并编译内嵌 C# 成功；没有执行 QQ 调试或获取密钥。
- 从 `build/test-temp/complete-distribution-20261109` 中重新解压的实际 `QQ Insight.exe` 启动，使用独立 `--user-data-dir`，清除 Python/助手定位变量并从独立工作目录运行。实际界面加载、设置读取、核心版本 `0.18.5-rel` 和 `capabilities.sqlcipher=true` 均通过；测试启动的进程树已关闭。包内 main/preload/core 的既有集成测试亦通过。
- 本次重跑 210 项核心、15 组桌面、12 组界面及 4 项编译核心测试全部通过；另有包内主进程集成通过。核心错误密钥用例会输出预期 HMAC 失败信息，最终结果为 OK。

本次未运行 `npm run dist`（既有应用逐字节复用），未重新编译核心，未调用收费模型、读取真实聊天或验收真实 QQ 取钥；未上传 GitHub、未向他人发送。接收方仍须使用 Windows x64、安装兼容 QQ 并登录自己的账号，QQ 更新或系统限制仍可能影响自动取钥。完整 ZIP 是本次本地交付，现有 postdist 只清理便携 EXE，后续更新须显式重制并核验此 ZIP。

## 0.18.6 完整包取钥启动修复（2026-11-09）

用户反馈 0.18.5 完整 ZIP 在新设备提示未取得数据库密钥，并确认没有弹出 QQ 窗口；用户称 QQ 为最新版，未提供 Windows 版本及助手底层错误。本次可确认存在跨系统编码缺陷，但不能断言它就是该设备唯一失败原因。

- 复现：用 Windows PowerShell 5.1 将未修改上游脚本分别按 Windows-1252、936、UTF-8 解码并解析，错误数依次为 6、0、0。1252 下包括 UnexpectedToken、TerminatorExpectedAtEndOfString、MissingEndCurlyBrace。原命令直接执行无 BOM 脚本，可能在脚本自身 UTF-8 重载前就解析失败；[Microsoft 编码说明](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.core/about/about_character_encoding?view=powershell-5.1)说明此默认 ANSI 行为。
- 修复：应用启动命令先按 UTF-8 ReadAllText，再创建脚本块执行；明确输出 UTF-8，stdout/stderr 使用持续解码以保留跨块中文字符。上游脚本、README 和 LICENSE 保持原样。进程非零退出拒绝成功；取消和两分钟超时仍终止本次进程树。
- 失败诊断：安装定位、版本组件、架构/特征不兼容、权限、策略/组件运行受阻及脚本解析失败分别映射固定提示。真实路径、账号、密钥和助手原始错误不进入提示或日志。不自动提升权限、不修改系统策略。
- 回归：先加入失败分类测试，观察旧实现返回 KEY_EXTRACTION_FAILED 而非目标分类；修复后通过。真实 PowerShell 子进程覆盖无 BOM 中文脚本成功返回合成密钥、六类失败及隐私字段排除、密钥已输出但非零退出、预先取消、运行中取消和超时。包内模块提取到独立目录后重跑同一测试全部通过。
- 本机仅静态检查上游实际脚本，使用 `-NoDebugForKey`；安装定位、PE 分析和函数定位成功，无解析错误，没有启动或调试 QQ，也没有获取真实密钥。该检查不能证明新设备兼容。
- 210 项核心、15 组桌面、12 组界面、4 项编译核心烟雾测试及包内 main/preload/core 集成通过。核心错误密钥用例输出预期 HMAC 错误，最终 unittest 为 OK。版本同步 package/锁文件、核心 health、页脚、AGENTS 和许可清单。
- 核心重新编译；首次默认运行时下载停滞后停止本次构建，改用本地已安装且许可哈希一致的 Electron 37.10.3 运行时，`npm run dist -- --config.directories.output=build/release-0.18.6 --config.electronDist=node_modules/electron/dist` 成功。`verify_release` 核对桌面文件、核心和许可逐字节一致；本地便携包按原规则只保留 0.18.6 与 0.18.5。新 ZIP 使用独立版本文件名，没有覆盖旧 ZIP。

新交付：`release/QQ-Insight-0.18.6-rel-complete-win-x64.zip`，151375605 字节，101 文件；SHA256 `99e79c55248391dc5f7fe476b18efdedab122b4160fd41643c792a871faf62cb`，旁附 `.zip.sha256`。重新解压到 `build/test-temp/complete-distribution-0186-20261109`，文件校验、仅包内助手定位、实际解压 EXE 的界面/设置读取、核心版本 0.18.6-rel 及 SQLCipher 可用均通过，测试进程已关闭。便携 EXE SHA256 `21f36da9a0fea5b72207d14ec87a6d205c7f5f932c7c8cf206b8e64d01d99a9f`。

本次没有收费模型调用、真实 QQ 取钥或接收方设备复测，未上传远端或向他人发送。该设备仍须用新版重试；若继续失败，应依据新版完整提示继续定位，不能把程序启动、静态分析或合成密钥成功当作真实取钥成功。

## 0.18.7 QQ安装信息定位修复（2026-11-09）

用户补充明确错误为“取钥助手未找到QQ安装信息”。核对上游 Get-InstalledQQInfo，仅检查两处机器级卸载登记；原主进程先关闭QQ，随后助手无法再利用正在运行的QQ定位安装。缺少这两处登记的设备会在QQ启动前直接失败，提示与用户反馈一致。

- 修复顺序：main在stopQQ前调用既有findQQExecutable，保留实际QQ.exe；qq-session查询进程路径时显式输出UTF-8。key-extractor仅通过子进程环境变量QQ_INSIGHT_QQ_EXE传递此路径，未新增IPC、模型路径参数或系统登记写入。
- 助手扩展：scripts/prepare-key-helper.cjs核对原脚本、README和LICENSE的固定SHA256，生成build/key-helper下的完整修改源码。只在Get-InstalledQQInfo增加运行路径分支，验证QQ.exe文件名及存在性；依次采用同目录组件、config.json中当前版本、唯一有效版本。版本名越界、多版本歧义、当前组件缺失均拒绝，不回退猜用旧组件。无路径提示时保留原登记查询。原工具目录未改写。
- 许可：完整ZIP独立附带修改脚本、原始README/LICENSE和MODIFICATIONS.txt，明确原作者、来源、修改方、修改日期与范围。助手仍受原非商用许可约束，不进入单文件便携EXE或源码仓库。生成脚本SHA256 `aad7ac46d2c8e1080c0d7a418110261b7c3575b6f1fefe788472081721b84542`，修改声明SHA256 `5aedd110671798281bd4f87c15d8d9652d75cf9a09f053aa4d1d6664a8d19bd8`。
- 回归先失败：将合成QQ.exe路径交给原Get-InstalledQQInfo，仍使用登记中的其他安装，独立安装匹配断言失败；旧key-extractor也无法把实际路径传给合成助手。修复后两项通过。
- 安装专项以真实Windows PowerShell执行修改后的函数，使用临时合成文件，覆盖中文/空格、直接组件、config当前版本（同时有旧版本）、唯一版本、多版本歧义、非法版本名、当前版本缺组件。不执行合成QQ.exe，不启动、调试或关闭真实QQ。测试规范化Windows短/长路径后核对同一文件位置。
- 210项核心、15组桌面、12组界面、4项编译核心及包内main/preload/core集成通过；新增`npm run test:key-helper-install`通过。界面回归曾出现一条GPU状态诊断，但断言和进程退出均通过。无收费模型调用。
- 核心重编，使用本地Electron运行时的npm dist成功。verify_release核对源码、core和许可逐字节一致；便携包按既有清理规则仅保留0.18.7与0.18.6及SHA256。便携EXE SHA256 `5bd4392ab9c5d5ca3e63ee87147f818725630f22d627d027ff33a34a31f21e09`。

完整交付：`release/QQ-Insight-0.18.7-rel-complete-win-x64.zip`，151378550字节，102文件；SHA256 `9e6552fa1dbacdc19ea324c200ef368ed95aaa4627855cc6ec237346996ab64f`，附`.zip.sha256`及包内文件清单。重新解压后每个文件哈希一致，包内key-extractor重新跑真实PowerShell子进程回归通过，包内修改助手的安装专项通过；实际解压QQ Insight.exe的界面、设置、core版本0.18.7-rel、SQLCipher可用均通过，测试进程已关闭。

使用方法：先打开并登录QQ，保持其运行，然后在新完整包中点击获取记录；程序会先取得路径再按确认流程关闭QQ取钥。没有在用户新设备复测真实取钥，没有上传或向他人发送，不能将合成安装识别通过等同于该设备已成功导入。

## 0.18.8 简短问答与来源总结（2026-11-09）

用户要求普通问答只返回所需结果，后续查阅只保留总结，不每次同时生成话题条目、人物观察、群记忆和来源编号。用户随后澄清：最高约16K，实际通常控制3000–10000，而非将硬上限改成10000。

- 实现单次硬上限16384、默认10000；完整分析提示词目标3000–10000，短问题不设最低字数、不凑字；中间总结最多3000。核心规划/预占、桌面Agent、三类网关请求均遵守硬限，较小额度继续生效。接口报告超过16384输出Token时保留真实用量并拒绝保存结果。旧较大配置可兼容读取，接口能力上限与本程序硬限分别显示。
- 普通结束对象只需action/answer。核心在来源编号省略时从本轮已读取范围绑定并重新核验全部冻结哈希；显式错误编号、跨账号/会话来源仍拒绝，不将范围绑定当作逐句事实核验。明确画像、原话导出、记忆更新保留各自规则。
- 中间模型只返回按会话的summaries；新归一化器供持久缓存与长消息临时片段共用，支持单来源summary简写及旧items格式。会话别名恢复，缓存按来源会话分开；省略来源的原文保留，片段不建立完整覆盖，暂停及来源哈希变化保护不变。人物临时称呼在新summaries字段中也恢复。提示词版本升group-ai-16，旧任务结果不会作为新规范的成功结果直接复用；旧历史、费用与有效来源总结保留。
- 先加入测试观察失败：旧模型额度65536不符合新限制，旧核心拒绝仅summary或summaries的结果。最终专项覆盖默认10000/最高16384、三种协议实际请求参数、中间3000及仅总结格式、接口用量超限拒收、普通answer-only完成、跨群隔离/别名/越界拒绝和长消息片段不误标覆盖。
- 214项核心、15组桌面及新增简短输出专项通过，13组界面/主进程测试通过。两处界面测试先因旧“实际最多65536”文字断言失败，按新硬限/篇幅指引更新后通过。提示词缓存版本最终升级后另跑13项原AI缓存/功能回归通过。
- 最终核心重新编译，4项编译核心烟雾测试通过；实际包内main/preload/core集成通过。另以包内真实核心和合成数据库验证简短总结保存、无额外字段的最终回答，以及旧65536预算在实际请求被限制为16384。此测试不调用模型。
- npm dist使用本地Electron运行时构建成功；verify_release逐字节核对当前桌面文件、core及离线许可。便携程序SHA256 `419221e02a3d5d59ba5a76bd441bf997d9d78606c1abb93a39c3c46a07fc2b8a`；按原保留规则仅存0.18.8与0.18.7便携版及校验。

最终交付为 `release/QQ-Insight-0.18.8-rel-complete-win-x64-final.zip`，151379590字节，102文件，SHA256 `e22d792e262f3c42486f38fa2b9eea2486a76b319392326925f43709cab97cfd`，另附`.zip.sha256`。初次0.18.8中间包不作为交付；final包包含最终提示词版本。重新解压后文件清单哈希一致、包内助手路径/安装测试通过，实际解压程序界面与设置加载、核心0.18.8及SQLCipher可用均通过，测试进程已关闭。

本次没有收费模型调用、真实聊天取样或新设备QQ取钥验收，未上传远端或向他人发送。3000–10000为模型生成目标，不能根据合成测试宣称所有真实模型均严格遵从；16384硬限及请求参数已有程序验证。单次上限不等于整次多步骤任务的总预算，总用量和失败调用继续保留账本。

## 发行保留规则补正（2026-11-09）

用户指出只保留两个最新版本未落实。原脚本仅匹配portable.exe，因此遗留0.18.6完整ZIP、0.18.8非final中间ZIP和孤立校验文件。本次修正prune_releases.ps1，将固定命名的便携EXE和完整ZIP统一按最新两个版本保留，同版本ZIP优先final，并删除无对应保留包的.sha256。只操作release根下匹配文件，保持原有路径/重定向检查，不递归清理目录。

先运行合成回归复现旧脚本保留多余ZIP，更新后测试通过：跨格式共用两版本、final优先、孤立校验不算发行版、ZIP独立成为新版时淘汰同一旧版本的各格式、独立及汇总SHA256一致、无关ZIP/构建信息/用户子目录不变。实际运行后删除0.18.5孤立ZIP校验、0.18.6 ZIP及校验、0.18.8非final ZIP及校验；保留0.18.8和0.18.7的EXE/最终ZIP及独立校验，SHA256.txt包含四个包。

独立ZIP生成后必须再次调用清理脚本，已同步AGENTS及PROMPT。仅发行维护规则与文档变化，没有修改应用二进制或版本；本次未重跑应用功能测试。

## 0.18.9 每条回复独立额度（2026-11-09）

用户进一步明确：每条回复范围0–16384，同一对话不共享额度；3000–10000只是推荐篇幅，不是上下限。0表示没有最低篇幅要求，不将API的max_tokens设为0。

- 已移除context-memory固定3000 Token限制，中间总结与普通回答均独立请求最多16384。新默认预算和模型请求额度为16384；较小人工上限、真实接口及上下文限制继续生效。提示词明确可以短于3000或长于10000、不凑字。累计分析/日/月预算是独立用量约束，保留原预占和结算。
- 先将简短输出测试改为默认/总结16384，旧实现因10000默认和3000总结上限不满足而失败；修复后通过。三种协议均实际断言max_tokens/max_output_tokens最大16384，接口超限仍拒收并保留用量。
- 同一session连续两轮分别报告12000输出Token，使用实际核心调度与账本，验证run_id不同、session_id相同、两轮请求均获16384、累计输出24000合法。包内真实核心亦验证：每轮总预算20000时，两轮各独立预占16384、结算12000输出并成功完成；若误按session共享该轮总预算，第二轮将不够，此测试明确通过。
- 简短总结格式、来源哈希和会话隔离不变；为避免符合Token上限的较长英文总结被旧20000字符边界截断，将context总结保护边界提高到100000字符，新增完整保存回归。group-ai-17使旧任务结果按新语义重新生成，旧历史与费用保留。
- 215项核心、15组桌面及简短输出专项、13组界面/主进程、4项编译核心烟雾测试均通过；新增逐轮账本断言后又单独重跑workspace-agent通过。包内实际main/preload/core集成及上述逐轮额度测试通过。没有收费模型调用，不将合成测试等同真实模型篇幅遵从。
- 核心重编、npm dist使用本地Electron运行时成功；verify_release逐字节核对当前桌面文件、core及许可。便携EXE SHA256 `fa53cb79f5b36e0b5aaf5700421fcd19ef30fecb02cdd79500784685cbc65fec`。

交付 `release/QQ-Insight-0.18.9-rel-complete-win-x64.zip`，151377386字节，102文件；SHA256 `be327412e7f21795dfc47124da7d95ca79c94dda675a735be48637d2e8e888ed`，另附`.zip.sha256`。重新解压验证每个文件哈希、包内助手及安装探测、实际程序启动、设置加载、核心0.18.9和SQLCipher可用均通过，测试进程已关闭。ZIP完成后再次运行统一清理，release仅保留0.18.9、0.18.8两版各自EXE/最终ZIP及校验，0.18.7旧包与校验已删除。

未上传远端、未向他人发送，未在新设备进行真实QQ取钥或真实模型验收；API实际输出长度仍取决于模型，3000–10000始终只是建议。

## 0.18.10 全局聊天发送反馈（2026-11-09）

用户反馈点击及Enter均无反应，未提供当前运行版本。原0.18.9包内简单合成发送可以通过，因此尚不能断言用户设备唯一原因。已复现并修复两条具体路径：空历史首次提交失败后输入被创建会话流程清空；其他对话仍在生成时，发送禁用但无任何忙碌说明。提交准备移入try、即时显示准备状态，失败同时给出toast，保留草稿；忙碌时显示原因及返回停止方式，结束后恢复按钮，不自动取消或增加并发。

测试先复现首次失败丢草稿、切换后无等待说明，两项均失败后修复通过。renderer-agent改用真实鼠标点击，并覆盖延迟任务跨对话状态恢复。新增global-send以真实renderer/preload/main/core及本地HTTP合成模型覆盖首次HTTP503、保留问题及可见错误、点击重试、原生Enter追问；源码与包内均通过。原生Enter测试等待条件已补充本轮question，避免把上一轮已完成状态误认为本轮完成；此前测试等待竞态失败已消除，未以修改产品逻辑掩盖测试竞态。

215项核心、15组桌面、简短输出专项、12组renderer及实际main/preload/core和global-send通过；最终控制状态修改后重跑agent/conversation/recent/global相关界面。4项编译核心烟雾、包内main与global-send、助手定位与清理专项通过。两次npm dist均成功，交付取最后构建；verify_release核对桌面、核心、许可逐字节一致。重新解压102文件，全部哈希通过；实际ZIP内QQ Insight.exe启动、设置、core health 0.18.10及SQLCipher可用，运行文件与最终构建逐字节一致。

交付release/QQ-Insight-0.18.10-rel-complete-win-x64.zip，151380221字节，SHA256 da76b00ded893da395464aeeff77a88dd58585bf004c987032f9693fe1b612c9。便携EXE SHA256 3de84772158382bdb59504c6386c667b872af3107af1967384fc27342e97192a。ZIP验收后执行prune_releases，release只保留0.18.10和0.18.9两版各自EXE、ZIP及校验；0.18.8旧包和校验已删除。

未上传远端、未收费调用真实模型、未操作真实QQ；用户设备的确切触发条件与新版实际复测仍未确认。旧实例须完全关闭后再从新版完整解压目录启动。

## 0.18.11 并发、发送反馈与历史简化（2026-11-11）

本次处理 0.18.11-rel 的合成验证，未打包、未上传、未调用收费模型，也未使用真实QQ记录或用户设备验收。

- **并发与发送**：`workspace-agent` 主进程改为按账号/会话调度，不同对话并行、同一对话FIFO；`node tests/workspace-agent.test.js` 通过两个不同对话同时到达模型、同会话第二条排队、状态计数和真实核心工具回归。`renderer-agent` 用实际鼠标点击和Enter验证发送、切换对话并行、当前会话排队及失败保留草稿；`global-send` 经实际 main/preload/core 和本地HTTP合成模型验证 HTTP 503 后输入保留、点击重试和Enter追问。
- **打开群不研究记忆**：核心 `coverage()` 不再调用 `_backfill()`，迁移移到用户实际发送的 `workspace_begin`；`test_context_pipeline` 第 19 项通过，确认仅打开/读取 coverage 不会迁移旧任务或改变已处理范围。用户显式设置的 `schedule_minutes` 未被自动修改。
- **历史界面**：`ai-history.js` 去掉图标和预览杂项，`group-ai.js` 将耗时、分块、压缩、Token和逐次费用收进折叠详情；`renderer-history`、`renderer-recent-ai`、`renderer-ai` 通过。
- **完整回归**：`npm run test:core` 215 项通过；`npm run test:desktop` 15 组通过；`renderer-conversation`、`renderer-agent`、`renderer-ai`、`renderer-recent-ai`、`renderer-history`、`renderer-workspace`、`global-send`、`main-smoke` 均通过。`main-smoke` 的既有 synthetic RPC 拒绝日志和 `renderer-agent` 的 GPU 缓存拒绝输出不属于失败。
- **版本同步**：`package.json`、`package-lock.json`、`src/core/local_assistant/service.py` health、界面页脚、`AGENTS.md` 和许可清单均为 `0.18.11-rel`。版本改动后重跑 `main-smoke` 和 `renderer-agent`；未运行 `npm run dist`，因此没有 0.18.11 便携包或完整ZIP，也没有声称真实模型效果或在线QQ验收。

## 0.18.12 群画像自动分析与历史结果精简（2026-11-13）

本次处理 0.18.12-rel 的合成验证，未打包、未上传、未调用收费模型，也未使用真实QQ记录或用户设备验收。

- **停止自动画像**：`ai.catalog` 将 `profile` 标记为不可定时；旧 `schedule_feature=profile` 在 `get_group` 中读为 `schedule_minutes=0`，`schedules()` 跳过画像及失效功能；主进程调度器再次拒绝 `profile`。手动画像分析路径保持不变，其他功能的显式定时分析不受影响。`test_schedule_disabled_and_confirmed_memory` 覆盖新保存拒绝、合法功能排程、旧画像排程跳过和手动画像记忆。
- **历史结果精简**：`renderer-ai` 通过，确认群历史卡片不再渲染“技术详情”、Token、费用、压缩或分块，单页不显示分页；长期记忆库位于群聊设置，历史结果默认收起“来源与操作”。
- **完整回归**：`npm run test:core` 215 项通过，`npm run test:desktop` 15 组通过；`renderer-ai`、`renderer-history`、`renderer-recent-ai` 与 `main-smoke` 通过。`main-smoke` 的 synthetic RPC 拒绝日志属于预期测试输出。
- **版本同步**：`package.json`、`package-lock.json`、`src/core/local_assistant/service.py` health、界面页脚、`AGENTS.md`、`licenses/manifest.json` 与 `licenses/dependency-inventory.json` 均为 `0.18.12-rel`。未运行 `npm run dist`，因此没有 0.18.12 便携包或完整ZIP，也没有声称真实模型效果或在线QQ验收。
