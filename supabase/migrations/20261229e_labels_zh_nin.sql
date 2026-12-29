-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Chinese addresses the reader as 您, as 264 labels already do (PM 2026-12-29): every rendered zh label that said 你, the Telegram bot's included.
-- Kept: the Privacy text (legal), the two questions in the reader's own voice (你们 is us), one play name that is a saying. zh only; upserts only. 56 rows.
-- THE VALUES THESE ROWS REPLACE, to put back if needed (the same upsert with these values):
--   ABOUT_WHAT_THIS_IS_BODY zh: 围绕流动性构建的加密货币看板：止损聚集区、资金费率拥挤和清算区，另有挤压评分、AI和提醒。决策由你自己做出。
--   ALERTS_CONNECT_SECURITY_NOTE zh: 该代码将此 Telegram 聊天关联到你的账户。仅可使用一次。
--   ALERTS_CONNECTED_DESC2 zh: 你的提醒会发送到你的 Telegram 聊天。
--   ALERTS_DISCONNECT_DIALOG_BODY zh: 提醒将不再发送到 Telegram。你的提醒和设置会保留，随时可以重新连接。
--   ALERTS_EMA_SIGNAL_DESC zh: EMA 均线带买/卖信号，附入场、止损和目标。忽略你图表上的指标。在下方选择时间周期。
--   ALERTS_PRICE_LOCKED_DESC zh: 币种触及你设定的价格后 5 分钟内发送 Telegram 提醒。
--   ALERTS_UNDO_DISCONNECT_FAILED zh: 无法撤销。Telegram 仍处于断开状态，你可以在下方重新连接。
--   ARENA_HIST_EMPTY zh: 还没有解读。你的快速和深度研究结果会保存在这里。
--   ARENA_STRATEGY_NOTE_CUSTOM zh: 自定义：仅使用你勾选的指标，不绘制策略信号。
--   AUTH_GATE_BANNED_DESC zh: 你的账户已被暂停。如有误，请联系 support@liquidity-hq.com。
--   CALC_FUNDING_RATE_HINT_NEGATIVE zh: 费率为负，空头付给多头；若你持空仓，则需支付
--   CALC_FUNDING_RATE_HINT_POSITIVE zh: 费率为正，多头付给空头；若你持多仓，则需支付
--   CALC_FUNDING_WARN_HIGH_RATE zh: 年化费率超过50% - 资金费用正在快速侵蚀你的仓位
--   CALC_PNL_ROE_TIP zh: 净资产收益率（ROE）：利润占你保证金的 %。此处等于 PnL%。
--   CALC_RR_EV_TIP zh: 按你的胜率计算的每单位平均 $ 结果：(胜% × 目标距离) − (负% × 止损距离)。
--   ENTITLEMENT_UNKNOWN_DESC zh: 无法连接服务器。你的账户没有问题，请稍后重试。
--   HELP_STUCK_BODY zh: 请发邮件至 support@liquidity-hq.com，说明页面及你的预期。
--   HOURS_SESSION_MAP_SUBTITLE zh: 按你的本地时间 · 典型工作日
--   HYPOTHESIS_TRACKER_ANALYSIS_LOCKED_DESC zh: AI 对照你的标准评估证据并给出结论。Pro。
--   HYPOTHESIS_TRACKER_EMPTY_STATE zh: 暂无假设。点击"新建假设"追踪你的第一个市场论点。
--   HYPOTHESIS_TRACKER_THESIS_PLACEHOLDER zh: 详细描述你的假设，包括推理过程、支持该假设的市场背景，以及你预期会看到的价格走势或链上数据。
--   NEWS_EVENTS_FOOTER_NOTE zh: 美国高影响力事件 · 时间均为你的本地时间
--   NEWS_FORYOU_FALLBACK_BANNER zh: 目前没有重大突发事件，为你展示最新加密货币资讯
--   OFFLINE_NOTICE zh: 你已离线，数据可能不是最新的。
--   SEO_CORRELATION_P2 zh: 网格一次显示所有币对，走势越接近的币对绿色越亮，旁边列出整个市场中最接近的币对。每个数字是两个币种价格变动百分比之间的相关系数，基于 1 小时 K 线（30 天为 4 小时 K 线），只用两个币种都有的 K 线计算，同向变动为 +1，反向变动为 -1。它描述的是你选择的时间段，对之后的走势不作任何确定的判断。
--   STRATEGY_PANEL_NOTE_PRO zh: AI 解读会使用你选择的每一个指标。
--   TG_BOT_READ_FAILED zh: 无法读取你的设置，请重试。
--   TG_BOT_RESUMED_NO_PLAN zh: 已取消暂停，但提醒仍关闭：你的方案不含 Telegram 提醒。升级到 Pro 即可获得。
--   TG_DS_NO_DATA zh: 你开启的币种没有 24 小时数据。
--   TG_DS_NONE zh: 没有达到你阈值的项目
--   TG_EMA_NOTE zh: 标准 EMA 带信号 - 与你图表的指标选择无关。
--   TG_L_ALERT_HIGH zh: 你的提醒：不低于 
--   TG_L_ALERT_LOW zh: 你的提醒：不高于 
--   TG_PLAN_ENDED_PRO zh: 你的 Pro 方案已结束，Telegram 提醒已暂停。
--   TG_PLAN_ENDED_TRIAL zh: 你的 Pro 试用已结束，Telegram 提醒已暂停。
--   TG_RSI_OB_LINE2 zh: 已达到你在 1 小时图上设置的超买水平。
--   TG_RSI_OS_LINE2 zh: 已达到你在 1 小时图上设置的超卖水平。
--   TG_ST_OFF_PLAN zh: 关闭（你的方案不含 Telegram 提醒）
--   TG_TEST_BODY zh: 这是来自 LiquidityHQ 的测试。你的提醒会发送到这个聊天。
--   TG_WH_CONNECT_WARN zh: 仅当这是你的 LiquidityHQ 账户时才确认。如果是别人发给你的链接，请忽略。你可以随时发送 /stop 断开连接。
--   TG_WH_CONNECTED zh: ✅ 已连接。你的 LiquidityHQ 账户提醒将发送到这里。发送 /stop 可断开。
--   TG_WH_CONNECTED_AGAIN zh: ✅ 已连接。你的 LiquidityHQ 账户提醒将发送到这里。
--   TG_WH_MOVED zh: 此聊天已断开：你的 LiquidityHQ 账户现已连接到其他聊天，提醒将不再发送到这里。
--   TRADE_JOURNAL_AUTH_DESC zh: 记录交易即可查看胜率、盈亏、连胜连败和各币种表现。仅你可见。
--   TRADE_JOURNAL_BIAS_ANALYZING_BUTTON zh: 正在分析你的交易…
--   TRADE_JOURNAL_HISTORY_EMPTY_BULLET_BIAS zh: 发现你的行为偏差
--   TRADE_JOURNAL_HISTORY_LOAD_FAILED zh: 无法加载你的交易记录 - 这并不意味着它们已丢失。
--   TRADE_JOURNAL_SHADOW_ANALYZING_BUTTON zh: 正在分析你的交易…
--   TRADE_JOURNAL_SHADOW_LOCKED_DESC zh: AI 解读你的交易所遵循的策略，包括遵守和违反的规则。Pro。
--   TRADE_JOURNAL_SHADOW_PAGE_SUBTITLE zh: AI 从你的交易记录中找出隐含规则和模式。
--   TRADE_JOURNAL_THESIS_EMPTY_STATE zh: 暂无交易论点 - 点击"新建论点"记录你的第一个持仓论点
--   TRADE_JOURNAL_THESIS_TEXT_PLACEHOLDER zh: 你的交易论点——为什么要开这个仓位?交易设置是什么?
--   UPGRADE_COMING_SOON_SIGNED_OUT_POST zh: ,PRO 上线后第一时间通知你。
--   UPGRADE_OFFER_PLANS_LEGEND zh: 选择你的方案
--   UPGRADE_OFFER_SUB zh: AI 为你解读图表，每笔交易由你决定。
--   UPGRADE_WELCOME_UNLOCKED zh: 你刚刚解锁的功能
-- md5 of each value:
--   ABOUT_WHAT_THIS_IS_BODY zh 820c0a3c026a16d183374d6e2821256e
--   ALERTS_CONNECT_SECURITY_NOTE zh 9933f260195a5e8bb3d1e2a97df91bb9
--   ALERTS_CONNECTED_DESC2 zh ef607cd5ed83f6b65d2b8388aa5d045e
--   ALERTS_DISCONNECT_DIALOG_BODY zh 0e72e223595631d59235262d045f6713
--   ALERTS_EMA_SIGNAL_DESC zh 8a5b5a63e1b08c396e30820a425edfca
--   ALERTS_PRICE_LOCKED_DESC zh bb0224cefcc8e9dc202f739223686801
--   ALERTS_UNDO_DISCONNECT_FAILED zh 07276f4fbbaa57ba7b9e79fae29fa9de
--   ARENA_HIST_EMPTY zh e7ad1fc113a90569518cc9c160bbfcf6
--   ARENA_STRATEGY_NOTE_CUSTOM zh 1db7e87255b186d81a824c5d314e93f7
--   AUTH_GATE_BANNED_DESC zh ca50b0e8207ff7c9c741cda722f12c5a
--   CALC_FUNDING_RATE_HINT_NEGATIVE zh 0bb9a565ae8366bd3d6fd2fd8d66d917
--   CALC_FUNDING_RATE_HINT_POSITIVE zh d35db2c0e888fcf6fa27ea1f8b0bf20d
--   CALC_FUNDING_WARN_HIGH_RATE zh cebadf5f68436d64a84880ba733af6d0
--   CALC_PNL_ROE_TIP zh 38d5fad49c53d44aecb7e69f297a16a4
--   CALC_RR_EV_TIP zh 04720063ebcdb720e90de7a5b4edf4a4
--   ENTITLEMENT_UNKNOWN_DESC zh d6f608e73e1d7e6a0392eb2cd3058c9f
--   HELP_STUCK_BODY zh 81f62698b23cd16729c4ef5ae5a63263
--   HOURS_SESSION_MAP_SUBTITLE zh ea6dcfc8d6c6532572ac59b7051c31f7
--   HYPOTHESIS_TRACKER_ANALYSIS_LOCKED_DESC zh e1f51a975bbca97d3ea9a829e132acba
--   HYPOTHESIS_TRACKER_EMPTY_STATE zh f6d731a0516dbdf861950dc6ac5c8548
--   HYPOTHESIS_TRACKER_THESIS_PLACEHOLDER zh a4717df77b2b9d5111ca08b247a899f1
--   NEWS_EVENTS_FOOTER_NOTE zh 56a6081baa39c43313a897dd172fc8a0
--   NEWS_FORYOU_FALLBACK_BANNER zh 7209853ad8fdcabce49448f3995c45fd
--   OFFLINE_NOTICE zh 1eaf96d616e106d4ac9f728d0dea60fb
--   SEO_CORRELATION_P2 zh 1d30ed34fca2b4f0920dca7e5fa0b945
--   STRATEGY_PANEL_NOTE_PRO zh e7b33fc9307b631b9a3e21a73da2e21a
--   TG_BOT_READ_FAILED zh f23b2bc6d1e7b480bb60fb0a088a3692
--   TG_BOT_RESUMED_NO_PLAN zh 6b309d0e1e743a31df09c90342650428
--   TG_DS_NO_DATA zh 5119eb95e274287ea93ae45f87dcabf1
--   TG_DS_NONE zh ab0f48c332f325afae9401cf8ebfd147
--   TG_EMA_NOTE zh 774ddd6333715bb38dc88a951cc98157
--   TG_L_ALERT_HIGH zh 0c129fa42d486cd75adb76b6defecfc3
--   TG_L_ALERT_LOW zh c5813fe2ee979f69c15ca33a7a7aa04e
--   TG_PLAN_ENDED_PRO zh 320401c013f0d191e7277cdaaff257ef
--   TG_PLAN_ENDED_TRIAL zh 76142dfda586c0299ba3d1091ce75120
--   TG_RSI_OB_LINE2 zh 802ceb4012d57abf1fa5b9df13567020
--   TG_RSI_OS_LINE2 zh b74a5b000fdaa6e25c052f14c3538cef
--   TG_ST_OFF_PLAN zh 216f1013fda192ae16e9996798fcee7d
--   TG_TEST_BODY zh d6c3e502d03f33f0b4ddb20e34d014ac
--   TG_WH_CONNECT_WARN zh 9bcc3059358a43007efdf471df4d1de5
--   TG_WH_CONNECTED zh bb31e580c5b665cd317a26a9323729b3
--   TG_WH_CONNECTED_AGAIN zh 724930212f37b8240377df583e07b37f
--   TG_WH_MOVED zh 15110eefc9836013c3ba816e8d6ff413
--   TRADE_JOURNAL_AUTH_DESC zh fc8c9ed625290cfa36508e606705d3b3
--   TRADE_JOURNAL_BIAS_ANALYZING_BUTTON zh 33115b7d37f2499d2e6d66248bbc2924
--   TRADE_JOURNAL_HISTORY_EMPTY_BULLET_BIAS zh 8e0c2cb678ab0a52856ecfc0b6e38177
--   TRADE_JOURNAL_HISTORY_LOAD_FAILED zh 612a960faa080aae96a1c08a0aba6475
--   TRADE_JOURNAL_SHADOW_ANALYZING_BUTTON zh 33115b7d37f2499d2e6d66248bbc2924
--   TRADE_JOURNAL_SHADOW_LOCKED_DESC zh ac90e4152b47b9fc5a484d37193d70d2
--   TRADE_JOURNAL_SHADOW_PAGE_SUBTITLE zh 09c3950bcd8fb7cacca009f696f09483
--   TRADE_JOURNAL_THESIS_EMPTY_STATE zh ed199a631ca932dd362d055b0961b38b
--   TRADE_JOURNAL_THESIS_TEXT_PLACEHOLDER zh 8c559d2554d5bd8ca4a5e8d6dfded92a
--   UPGRADE_COMING_SOON_SIGNED_OUT_POST zh b650139f288d56702d5af361ed7c1d09
--   UPGRADE_OFFER_PLANS_LEGEND zh ad8a500d7c1bc732319d231f1167e57c
--   UPGRADE_OFFER_SUB zh cb16a10bdefb793033d0a941875f04a6
--   UPGRADE_WELCOME_UNLOCKED zh 20dbe6329e0df164295e411ee2856cda

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('ABOUT_WHAT_THIS_IS_BODY','zh','围绕流动性构建的加密货币看板：止损聚集区、资金费率拥挤和清算区，另有挤压评分、AI和提醒。决策由您自己做出。'),
  ('ALERTS_CONNECT_SECURITY_NOTE','zh','该代码将此 Telegram 聊天关联到您的账户。仅可使用一次。。'),
  ('ALERTS_CONNECTED_DESC2','zh','您的提醒会发送到您的 Telegram 聊天。'),
  ('ALERTS_DISCONNECT_DIALOG_BODY','zh','提醒将不再发送到 Telegram。您的提醒和设置会保留，随时可以重新连接。'),
  ('ALERTS_EMA_SIGNAL_DESC','zh','EMA 均线带买/卖信号，附入场、止损和目标。忽略您图表上的指标。在下方选择时间周期。'),
  ('ALERTS_PRICE_LOCKED_DESC','zh','币种触及您设定的价格后 5 分钟内发送 Telegram 提醒。'),
  ('ALERTS_UNDO_DISCONNECT_FAILED','zh','无法撤销。Telegram 仍处于断开状态，您可以在下方重新连接。'),
  ('ARENA_HIST_EMPTY','zh','还没有解读。您的快速和深度研究结果会保存在这里。'),
  ('ARENA_STRATEGY_NOTE_CUSTOM','zh','自定义：仅使用您勾选的指标，不绘制策略信号。'),
  ('AUTH_GATE_BANNED_DESC','zh','您的账户已被暂停。如有误，请联系 support@liquidity-hq.com。'),
  ('CALC_FUNDING_RATE_HINT_NEGATIVE','zh','费率为负，空头付给多头；若您持空仓，则需支付'),
  ('CALC_FUNDING_RATE_HINT_POSITIVE','zh','费率为正，多头付给空头；若您持多仓，则需支付'),
  ('CALC_FUNDING_WARN_HIGH_RATE','zh','年化费率超过50% - 资金费用正在快速侵蚀您的仓位'),
  ('CALC_PNL_ROE_TIP','zh','净资产收益率（ROE）：利润占您保证金的 %。此处等于 PnL%。'),
  ('CALC_RR_EV_TIP','zh','按您的胜率计算的每单位平均 $ 结果：(胜% × 目标距离) − (负% × 止损距离)。'),
  ('ENTITLEMENT_UNKNOWN_DESC','zh','无法连接服务器。您的账户没有问题，请稍后重试。'),
  ('HELP_STUCK_BODY','zh','请发邮件至 support@liquidity-hq.com，说明页面及您的预期。'),
  ('HOURS_SESSION_MAP_SUBTITLE','zh','按您的本地时间 · 典型工作日'),
  ('HYPOTHESIS_TRACKER_ANALYSIS_LOCKED_DESC','zh','AI 对照您的标准评估证据并给出结论。Pro。'),
  ('HYPOTHESIS_TRACKER_EMPTY_STATE','zh','暂无假设。点击"新建假设"追踪您的第一个市场论点。'),
  ('HYPOTHESIS_TRACKER_THESIS_PLACEHOLDER','zh','详细描述您的假设，包括推理过程、支持该假设的市场背景，以及您预期会看到的价格走势或链上数据。'),
  ('NEWS_EVENTS_FOOTER_NOTE','zh','美国高影响力事件 · 时间均为您的本地时间'),
  ('NEWS_FORYOU_FALLBACK_BANNER','zh','目前没有重大突发事件，为您展示最新加密货币资讯'),
  ('OFFLINE_NOTICE','zh','您已离线，数据可能不是最新的。'),
  ('SEO_CORRELATION_P2','zh','网格一次显示所有币对，走势越接近的币对绿色越亮，旁边列出整个市场中最接近的币对。每个数字是两个币种价格变动百分比之间的相关系数，基于 1 小时 K 线（30 天为 4 小时 K 线），只用两个币种都有的 K 线计算，同向变动为 +1，反向变动为 -1。它描述的是您选择的时间段，对之后的走势不作任何确定的判断。'),
  ('STRATEGY_PANEL_NOTE_PRO','zh','AI 解读会使用您选择的每一个指标。'),
  ('TG_BOT_READ_FAILED','zh','无法读取您的设置，请重试。'),
  ('TG_BOT_RESUMED_NO_PLAN','zh','已取消暂停，但提醒仍关闭：您的方案不含 Telegram 提醒。升级到 Pro 即可获得。'),
  ('TG_DS_NO_DATA','zh','您开启的币种没有 24 小时数据。'),
  ('TG_DS_NONE','zh','没有达到您阈值的项目'),
  ('TG_EMA_NOTE','zh','标准 EMA 带信号 - 与您图表的指标选择无关。'),
  ('TG_L_ALERT_HIGH','zh','您的提醒：不低于 '),
  ('TG_L_ALERT_LOW','zh','您的提醒：不高于 '),
  ('TG_PLAN_ENDED_PRO','zh','您的 Pro 方案已结束，Telegram 提醒已暂停。'),
  ('TG_PLAN_ENDED_TRIAL','zh','您的 Pro 试用已结束，Telegram 提醒已暂停。'),
  ('TG_RSI_OB_LINE2','zh','已达到您在 1 小时图上设置的超买水平。'),
  ('TG_RSI_OS_LINE2','zh','已达到您在 1 小时图上设置的超卖水平。'),
  ('TG_ST_OFF_PLAN','zh','关闭（您的方案不含 Telegram 提醒）'),
  ('TG_TEST_BODY','zh','这是来自 LiquidityHQ 的测试。您的提醒会发送到这个聊天。'),
  ('TG_WH_CONNECT_WARN','zh','仅当这是您的 LiquidityHQ 账户时才确认。如果是别人发给您的链接，请忽略。您可以随时发送 /stop 断开连接。'),
  ('TG_WH_CONNECTED','zh','✅ 已连接。您的 LiquidityHQ 账户提醒将发送到这里。发送 /stop 可断开。'),
  ('TG_WH_CONNECTED_AGAIN','zh','✅ 已连接。您的 LiquidityHQ 账户提醒将发送到这里。'),
  ('TG_WH_MOVED','zh','此聊天已断开：您的 LiquidityHQ 账户现已连接到其他聊天，提醒将不再发送到这里。'),
  ('TRADE_JOURNAL_AUTH_DESC','zh','记录交易即可查看胜率、盈亏、连胜连败和各币种表现。仅您可见。'),
  ('TRADE_JOURNAL_BIAS_ANALYZING_BUTTON','zh','正在分析您的交易…'),
  ('TRADE_JOURNAL_HISTORY_EMPTY_BULLET_BIAS','zh','发现您的行为偏差'),
  ('TRADE_JOURNAL_HISTORY_LOAD_FAILED','zh','无法加载您的交易记录 - 这并不意味着它们已丢失。'),
  ('TRADE_JOURNAL_SHADOW_ANALYZING_BUTTON','zh','正在分析您的交易…'),
  ('TRADE_JOURNAL_SHADOW_LOCKED_DESC','zh','AI 解读您的交易所遵循的策略，包括遵守和违反的规则。Pro。'),
  ('TRADE_JOURNAL_SHADOW_PAGE_SUBTITLE','zh','AI 从您的交易记录中找出隐含规则和模式。'),
  ('TRADE_JOURNAL_THESIS_EMPTY_STATE','zh','暂无交易论点 - 点击"新建论点"记录您的第一个持仓论点'),
  ('TRADE_JOURNAL_THESIS_TEXT_PLACEHOLDER','zh','您的交易论点：为什么要开这个仓位?交易设置是什么?'),
  ('UPGRADE_COMING_SOON_SIGNED_OUT_POST','zh',',PRO 上线后第一时间通知您。'),
  ('UPGRADE_OFFER_PLANS_LEGEND','zh','选择您的方案'),
  ('UPGRADE_OFFER_SUB','zh','AI 为您解读图表，每笔交易由您决定。'),
  ('UPGRADE_WELCOME_UNLOCKED','zh','您刚刚解锁的功能')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('ABOUT_WHAT_THIS_IS_BODY','zh','围绕流动性构建的加密货币看板：止损聚集区、资金费率拥挤和清算区，另有挤压评分、AI和提醒。决策由您自己做出。'),
  ('ALERTS_CONNECT_SECURITY_NOTE','zh','该代码将此 Telegram 聊天关联到您的账户。仅可使用一次。。'),
  ('ALERTS_CONNECTED_DESC2','zh','您的提醒会发送到您的 Telegram 聊天。'),
  ('ALERTS_DISCONNECT_DIALOG_BODY','zh','提醒将不再发送到 Telegram。您的提醒和设置会保留，随时可以重新连接。'),
  ('ALERTS_EMA_SIGNAL_DESC','zh','EMA 均线带买/卖信号，附入场、止损和目标。忽略您图表上的指标。在下方选择时间周期。'),
  ('ALERTS_PRICE_LOCKED_DESC','zh','币种触及您设定的价格后 5 分钟内发送 Telegram 提醒。'),
  ('ALERTS_UNDO_DISCONNECT_FAILED','zh','无法撤销。Telegram 仍处于断开状态，您可以在下方重新连接。'),
  ('ARENA_HIST_EMPTY','zh','还没有解读。您的快速和深度研究结果会保存在这里。'),
  ('ARENA_STRATEGY_NOTE_CUSTOM','zh','自定义：仅使用您勾选的指标，不绘制策略信号。'),
  ('AUTH_GATE_BANNED_DESC','zh','您的账户已被暂停。如有误，请联系 support@liquidity-hq.com。'),
  ('CALC_FUNDING_RATE_HINT_NEGATIVE','zh','费率为负，空头付给多头；若您持空仓，则需支付'),
  ('CALC_FUNDING_RATE_HINT_POSITIVE','zh','费率为正，多头付给空头；若您持多仓，则需支付'),
  ('CALC_FUNDING_WARN_HIGH_RATE','zh','年化费率超过50% - 资金费用正在快速侵蚀您的仓位'),
  ('CALC_PNL_ROE_TIP','zh','净资产收益率（ROE）：利润占您保证金的 %。此处等于 PnL%。'),
  ('CALC_RR_EV_TIP','zh','按您的胜率计算的每单位平均 $ 结果：(胜% × 目标距离) − (负% × 止损距离)。'),
  ('ENTITLEMENT_UNKNOWN_DESC','zh','无法连接服务器。您的账户没有问题，请稍后重试。'),
  ('HELP_STUCK_BODY','zh','请发邮件至 support@liquidity-hq.com，说明页面及您的预期。'),
  ('HOURS_SESSION_MAP_SUBTITLE','zh','按您的本地时间 · 典型工作日'),
  ('HYPOTHESIS_TRACKER_ANALYSIS_LOCKED_DESC','zh','AI 对照您的标准评估证据并给出结论。Pro。'),
  ('HYPOTHESIS_TRACKER_EMPTY_STATE','zh','暂无假设。点击"新建假设"追踪您的第一个市场论点。'),
  ('HYPOTHESIS_TRACKER_THESIS_PLACEHOLDER','zh','详细描述您的假设，包括推理过程、支持该假设的市场背景，以及您预期会看到的价格走势或链上数据。'),
  ('NEWS_EVENTS_FOOTER_NOTE','zh','美国高影响力事件 · 时间均为您的本地时间'),
  ('NEWS_FORYOU_FALLBACK_BANNER','zh','目前没有重大突发事件，为您展示最新加密货币资讯'),
  ('OFFLINE_NOTICE','zh','您已离线，数据可能不是最新的。'),
  ('SEO_CORRELATION_P2','zh','网格一次显示所有币对，走势越接近的币对绿色越亮，旁边列出整个市场中最接近的币对。每个数字是两个币种价格变动百分比之间的相关系数，基于 1 小时 K 线（30 天为 4 小时 K 线），只用两个币种都有的 K 线计算，同向变动为 +1，反向变动为 -1。它描述的是您选择的时间段，对之后的走势不作任何确定的判断。'),
  ('STRATEGY_PANEL_NOTE_PRO','zh','AI 解读会使用您选择的每一个指标。'),
  ('TG_BOT_READ_FAILED','zh','无法读取您的设置，请重试。'),
  ('TG_BOT_RESUMED_NO_PLAN','zh','已取消暂停，但提醒仍关闭：您的方案不含 Telegram 提醒。升级到 Pro 即可获得。'),
  ('TG_DS_NO_DATA','zh','您开启的币种没有 24 小时数据。'),
  ('TG_DS_NONE','zh','没有达到您阈值的项目'),
  ('TG_EMA_NOTE','zh','标准 EMA 带信号 - 与您图表的指标选择无关。'),
  ('TG_L_ALERT_HIGH','zh','您的提醒：不低于 '),
  ('TG_L_ALERT_LOW','zh','您的提醒：不高于 '),
  ('TG_PLAN_ENDED_PRO','zh','您的 Pro 方案已结束，Telegram 提醒已暂停。'),
  ('TG_PLAN_ENDED_TRIAL','zh','您的 Pro 试用已结束，Telegram 提醒已暂停。'),
  ('TG_RSI_OB_LINE2','zh','已达到您在 1 小时图上设置的超买水平。'),
  ('TG_RSI_OS_LINE2','zh','已达到您在 1 小时图上设置的超卖水平。'),
  ('TG_ST_OFF_PLAN','zh','关闭（您的方案不含 Telegram 提醒）'),
  ('TG_TEST_BODY','zh','这是来自 LiquidityHQ 的测试。您的提醒会发送到这个聊天。'),
  ('TG_WH_CONNECT_WARN','zh','仅当这是您的 LiquidityHQ 账户时才确认。如果是别人发给您的链接，请忽略。您可以随时发送 /stop 断开连接。'),
  ('TG_WH_CONNECTED','zh','✅ 已连接。您的 LiquidityHQ 账户提醒将发送到这里。发送 /stop 可断开。'),
  ('TG_WH_CONNECTED_AGAIN','zh','✅ 已连接。您的 LiquidityHQ 账户提醒将发送到这里。'),
  ('TG_WH_MOVED','zh','此聊天已断开：您的 LiquidityHQ 账户现已连接到其他聊天，提醒将不再发送到这里。'),
  ('TRADE_JOURNAL_AUTH_DESC','zh','记录交易即可查看胜率、盈亏、连胜连败和各币种表现。仅您可见。'),
  ('TRADE_JOURNAL_BIAS_ANALYZING_BUTTON','zh','正在分析您的交易…'),
  ('TRADE_JOURNAL_HISTORY_EMPTY_BULLET_BIAS','zh','发现您的行为偏差'),
  ('TRADE_JOURNAL_HISTORY_LOAD_FAILED','zh','无法加载您的交易记录 - 这并不意味着它们已丢失。'),
  ('TRADE_JOURNAL_SHADOW_ANALYZING_BUTTON','zh','正在分析您的交易…'),
  ('TRADE_JOURNAL_SHADOW_LOCKED_DESC','zh','AI 解读您的交易所遵循的策略，包括遵守和违反的规则。Pro。'),
  ('TRADE_JOURNAL_SHADOW_PAGE_SUBTITLE','zh','AI 从您的交易记录中找出隐含规则和模式。'),
  ('TRADE_JOURNAL_THESIS_EMPTY_STATE','zh','暂无交易论点 - 点击"新建论点"记录您的第一个持仓论点'),
  ('TRADE_JOURNAL_THESIS_TEXT_PLACEHOLDER','zh','您的交易论点：为什么要开这个仓位?交易设置是什么?'),
  ('UPGRADE_COMING_SOON_SIGNED_OUT_POST','zh',',PRO 上线后第一时间通知您。'),
  ('UPGRADE_OFFER_PLANS_LEGEND','zh','选择您的方案'),
  ('UPGRADE_OFFER_SUB','zh','AI 为您解读图表，每笔交易由您决定。'),
  ('UPGRADE_WELCOME_UNLOCKED','zh','您刚刚解锁的功能')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
