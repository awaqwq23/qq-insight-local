# 工作区群名片名单查询

用户在全局对话提供群号，或在固定群聊中询问本群成员的姓名和学号。明确的全群查询通过 `workspace.begin` 返回 `student_card_query: true` 以及任务、对话标识。带附件、指定单人或附加筛选的问题沿用原问答流程。

桌面调用 `workspace.student_cards(run_id, account_id)`。核心核验运行状态、归属、请求意图、允许的会话种类和固定会话。调用者无法另传目标群。程序在一个数据库事务中完成读取、保存回答和记录过程。过程只记成员数和批次数。

优先使用已导入的 QQ 成员缓存，包括缓存内未发言者，显示缓存与群资料人数的核对结果。缺缓存时使用历史发言者的最近非空群名片，并注明范围。每批读取 100 人。姓名和学号均按名片格式提取，保留学号前导零，识别不全时同时显示原名片。该查询不需要模型配置，也不读取消息正文。

合成验证见 `src/core/tests/test_student_card.py`、`src/core/tests/test_student_roster.py` 和 `tests/workspace-agent.test.js`。

界面测试 `tests/student-roster-chat.test.js` 通过实际输入框提交问题，在无模型配置下检查 205 人、3 批、首尾学号和空名片。可用 `QQ_TEST_RESOURCES` 指定已打包程序的 resources 目录。
