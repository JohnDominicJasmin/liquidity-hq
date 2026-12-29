-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Row 255 (PM 2026-12-29): texts that describe instead of telling the reader what to do with a trade. The R:R line shared by the Risk/Reward card and the
-- Position Sizer, the Arena chat starter, and the two "explain" questions of the strategy card, which were English for every reader and are now labels.
-- New keys only; the keys they replace stay as they are. en, ko, ru, zh; upserts only. 92 rows. md5 of each value:
--   CALC_RR_WARN_LOW_RR2 en 39e13f20c8ce6ef78cf5561bd864bdd6
--   CALC_RR_WARN_LOW_RR2 ko 70b80f2e4e3d6fd2c3dc66381ca018f7
--   CALC_RR_WARN_LOW_RR2 ru a3173df33d4dee4bc8ce4bd1dd579159
--   CALC_RR_WARN_LOW_RR2 zh 48e4b7fe88e182573c085553eeecd6fd
--   ARENA_CHAT_PROMPT_NO_RESULT2 en dab133a7fcaa5529815a9d90ba30e875
--   ARENA_CHAT_PROMPT_NO_RESULT2 ko 09160b0813ea64cda56d4e247679d34a
--   ARENA_CHAT_PROMPT_NO_RESULT2 ru e577c858f7352712f3a3fe2b2546c6e4
--   ARENA_CHAT_PROMPT_NO_RESULT2 zh d62431d72780caf3232fef171d50e5b2
--   ARENA_CHAT_PROMPT_INDICATORS en 1abcc7aa0c2ffc01d4c88fb6399d0729
--   ARENA_CHAT_PROMPT_INDICATORS ko 4ea66929063102e3facb56603f1b4c9c
--   ARENA_CHAT_PROMPT_INDICATORS ru 7a9d00bd0692b5fd94867e8c84c39d71
--   ARENA_CHAT_PROMPT_INDICATORS zh 61ef50a74f22cad11dd7778dbd5fa04b
--   EMA_EXPLAIN_SIGNAL_INTRO en 500f313e186dc078d07d91e9c31e6f1d
--   EMA_EXPLAIN_SIGNAL_INTRO ko b4708d49f554a004cecafcdc96e8a480
--   EMA_EXPLAIN_SIGNAL_INTRO ru 56b370b8936e19893300aa7a8f387d2a
--   EMA_EXPLAIN_SIGNAL_INTRO zh b62e4dc70750def1654f4d627b35c312
--   EMA_EXPLAIN_LINE_COIN en 498eacff77f823c28cda42d70f762bcf
--   EMA_EXPLAIN_LINE_COIN ko 56b0b4131ffaff0feb6366429cce97b4
--   EMA_EXPLAIN_LINE_COIN ru 544b4ce6f86a8ff27ed80ee7966a8ebb
--   EMA_EXPLAIN_LINE_COIN zh 4fd66d82ed4c0ec6f7603d0482e1d383
--   EMA_EXPLAIN_LINE_SIGNAL en 5104e3cbdd490c1075433159b510eaf1
--   EMA_EXPLAIN_LINE_SIGNAL ko 8145f9db0388325ccbdf5161e9eb319c
--   EMA_EXPLAIN_LINE_SIGNAL ru a89fd9c871ccc1913aa4ab88513964ba
--   EMA_EXPLAIN_LINE_SIGNAL zh c38ae8267dd6c057c547bd30d04ab758
--   EMA_EXPLAIN_LINE_PHASE en eb40e2dcacb79937b2a69f783a1d1b4a
--   EMA_EXPLAIN_LINE_PHASE ko 9e59c53ce8d385137131e03978f41195
--   EMA_EXPLAIN_LINE_PHASE ru 18190d59bf42a4537066c049a840d1df
--   EMA_EXPLAIN_LINE_PHASE zh aedf7fb13a6e4dddbeb8f3f076d216d8
--   EMA_EXPLAIN_LINE_CONDITIONS en edec88ecb2a5caf404fc692fba4e8590
--   EMA_EXPLAIN_LINE_CONDITIONS ko ecfbe1a6ed96856375f3fdae36e85a65
--   EMA_EXPLAIN_LINE_CONDITIONS ru fc5588cdf23d2f7f562a300211903dcd
--   EMA_EXPLAIN_LINE_CONDITIONS zh 3b0f98b16a248ae88ca55971029fc06c
--   EMA_EXPLAIN_LINE_SLTP en 2ba1c258f686f49f47bd0d76c0d9df73
--   EMA_EXPLAIN_LINE_SLTP ko 35ca6ee4824719304cead836d2c390ed
--   EMA_EXPLAIN_LINE_SLTP ru b96ec81c4b5e966a57d8ddfba00e6b3b
--   EMA_EXPLAIN_LINE_SLTP zh 3850f4d6ce9910285094c3d82369f133
--   EMA_EXPLAIN_ASK3_SIMPLY en 1395069a2dacd7b6e44242811994ed92
--   EMA_EXPLAIN_ASK3_SIMPLY ko 923cc153f9a5c7211ca69bcd981c4092
--   EMA_EXPLAIN_ASK3_SIMPLY ru 263c4668feca8825694f8ff93940200c
--   EMA_EXPLAIN_ASK3_SIMPLY zh 136b8baba8045fb0af4f7c718aed50db
--   EMA_EXPLAIN_SIGNAL_Q1 en 2cd9c4d555793a24d9bc4bcf05c0194d
--   EMA_EXPLAIN_SIGNAL_Q1 ko adde090b16ada3b512200a107e1330b6
--   EMA_EXPLAIN_SIGNAL_Q1 ru 3c4731fbf51fff571dc60166cfc37103
--   EMA_EXPLAIN_SIGNAL_Q1 zh 87200afbc86908b36998482b92ef82e3
--   EMA_EXPLAIN_SIGNAL_Q2 en ea6166522597ec8dc85d04cf2c90bd90
--   EMA_EXPLAIN_SIGNAL_Q2 ko 457b25dd3d83bf5b76b5230c1e9d4ad3
--   EMA_EXPLAIN_SIGNAL_Q2 ru cd35ef06dba33f8162cfd04b189825c1
--   EMA_EXPLAIN_SIGNAL_Q2 zh bc34674d18e1d0823344e0719a81c028
--   EMA_EXPLAIN_SIGNAL_Q3 en 31b770573cc064a5cfe819890a5233ef
--   EMA_EXPLAIN_SIGNAL_Q3 ko 92d1b468cd9d00e7cc2b58e7944d4c1a
--   EMA_EXPLAIN_SIGNAL_Q3 ru dbf0545dcf3f98db0e746e97fe518834
--   EMA_EXPLAIN_SIGNAL_Q3 zh b84d11fd0d3c21501e1793b2e5f6a7a9
--   EMA_EXPLAIN_COND_INTRO en 976dc06b67872940143247b499cd27cc
--   EMA_EXPLAIN_COND_INTRO ko 044c75ef0acd8a51d642ba6089bc56bb
--   EMA_EXPLAIN_COND_INTRO ru d12960a9d57d21fe6ae0af07e93e6c0e
--   EMA_EXPLAIN_COND_INTRO zh 0338b894e12589cff4571c264beac287
--   EMA_EXPLAIN_LINE_STATUS en 76590d5f9708692e3735891bdca40903
--   EMA_EXPLAIN_LINE_STATUS ko cd3cd89d8785226110868f42d931a319
--   EMA_EXPLAIN_LINE_STATUS ru 80741f8b07ce2b7af4b4a34e250b9b7e
--   EMA_EXPLAIN_LINE_STATUS zh 6725434e391b47cd256f6490a8a1e5eb
--   EMA_EXPLAIN_STATUS_PASSING en 6231f308790c62fa9300f2de0271f78b
--   EMA_EXPLAIN_STATUS_PASSING ko ca87c1f832bffb46a9c7dec229c65917
--   EMA_EXPLAIN_STATUS_PASSING ru e56ffc08304c26028c4fa15ad6c1ef05
--   EMA_EXPLAIN_STATUS_PASSING zh c4865b1db4b8170d0636b0aed49fcdb2
--   EMA_EXPLAIN_STATUS_FAILING en 378d95ecf2b9fdd9ca580f62115badb8
--   EMA_EXPLAIN_STATUS_FAILING ko 1dd86199dc3d6da9af0698316d9bad7b
--   EMA_EXPLAIN_STATUS_FAILING ru 2c6c46921d973edcfa64c56f17402953
--   EMA_EXPLAIN_STATUS_FAILING zh 44450f7cd6f461a72a001b126c3ed006
--   EMA_EXPLAIN_STATUS_NOT_YET en cb75e44142453ee087db856ece5d4d3f
--   EMA_EXPLAIN_STATUS_NOT_YET ko ad7e78ae05d5363f6b5aa4cce1da3adc
--   EMA_EXPLAIN_STATUS_NOT_YET ru ae2d10b05e41e01548615b1e575f7201
--   EMA_EXPLAIN_STATUS_NOT_YET zh 4734f569ed91f88ac17b6ad2526d6256
--   EMA_EXPLAIN_LINE_VALUE en faed167fe56b729c74d0678b72b62413
--   EMA_EXPLAIN_LINE_VALUE ko 171bb127d72bffa737198feb9d7a2682
--   EMA_EXPLAIN_LINE_VALUE ru 3132c447b5ce19bedfe9fb7f9b6ce250
--   EMA_EXPLAIN_LINE_VALUE zh 9c6bb8bc15a072859fab18a00e43aaac
--   EMA_EXPLAIN_ASK3 en adec1e418f181b051bb5d19fdba45bdd
--   EMA_EXPLAIN_ASK3 ko 59fe05e0ce784d377344cbcf1b913330
--   EMA_EXPLAIN_ASK3 ru bb1aea629201fb301d2647f7584ae296
--   EMA_EXPLAIN_ASK3 zh e44cc368e4cb3f7586d4303636c1c6b4
--   EMA_EXPLAIN_COND_Q1 en 9335b12b412299f0d3ea3c031ac36d2c
--   EMA_EXPLAIN_COND_Q1 ko bc043a02b0f3f592dea02086d4c25727
--   EMA_EXPLAIN_COND_Q1 ru cd97a51225a4117fdbfc74c3c181b30d
--   EMA_EXPLAIN_COND_Q1 zh 9323d098dfa7da3c5bf32e21561f9be7
--   EMA_EXPLAIN_COND_Q2 en 78658645d979d38014aeab8247644838
--   EMA_EXPLAIN_COND_Q2 ko e03f413121a2a39fcdf442cd7ac77817
--   EMA_EXPLAIN_COND_Q2 ru 73ede4ed43d614152d10accfcd44d890
--   EMA_EXPLAIN_COND_Q2 zh a72517125c68bc467cccc622deb7dec1
--   EMA_EXPLAIN_COND_Q3 en e42d22ff833a3bd267be53c6f151ee10
--   EMA_EXPLAIN_COND_Q3 ko c80f832de7a2058e3cc0d244b0a3078c
--   EMA_EXPLAIN_COND_Q3 ru 50633a112dfdf27ecfd723ea251dee19
--   EMA_EXPLAIN_COND_Q3 zh 8919de5ac78e0439cf71c34322413f05

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('CALC_RR_WARN_LOW_RR2','en','R:R below 1.5: breaks even only above a {breakeven}% win rate, before fees'),
  ('CALC_RR_WARN_LOW_RR2','ko','손익비 1.5 미만: 수수료 전 기준, 승률 {breakeven}% 이상이어야 손익분기입니다'),
  ('CALC_RR_WARN_LOW_RR2','ru','R:R ниже 1.5: без учёта комиссий безубыточно только при доле прибыльных сделок выше {breakeven}%'),
  ('CALC_RR_WARN_LOW_RR2','zh','盈亏比低于 1.5：未计手续费，胜率需高于 {breakeven}% 才能保本'),
  ('ARENA_CHAT_PROMPT_NO_RESULT2','en','Give me a complete analysis of {coin}/USDT right now: the trend, key levels, directional bias, and what would invalidate it.'),
  ('ARENA_CHAT_PROMPT_NO_RESULT2','ko','지금 {coin}/USDT를 종합적으로 분석해 주세요: 추세, 주요 가격대, 방향성, 그리고 이 판단을 무효로 만드는 조건.'),
  ('ARENA_CHAT_PROMPT_NO_RESULT2','ru','Дай полный анализ {coin}/USDT прямо сейчас: тренд, ключевые уровни, направленный уклон и что опровергло бы этот вывод.'),
  ('ARENA_CHAT_PROMPT_NO_RESULT2','zh','请现在对 {coin}/USDT 做一次完整分析：趋势、关键价位、方向倾向，以及什么情况会使判断失效。'),
  ('ARENA_CHAT_PROMPT_INDICATORS','en','I am weighing these indicators: {list}.'),
  ('ARENA_CHAT_PROMPT_INDICATORS','ko','제가 보고 있는 지표: {list}.'),
  ('ARENA_CHAT_PROMPT_INDICATORS','ru','Я учитываю эти индикаторы: {list}.'),
  ('ARENA_CHAT_PROMPT_INDICATORS','zh','我正在参考这些指标：{list}。'),
  ('EMA_EXPLAIN_SIGNAL_INTRO','en','Explain this {coin} trading signal to me like I''m a beginner. Use plain words, no jargon.'),
  ('EMA_EXPLAIN_SIGNAL_INTRO','ko','이 {coin} 트레이딩 신호를 초보자에게 설명하듯 알려 주세요. 전문 용어 없이 쉬운 말로 설명해 주세요.'),
  ('EMA_EXPLAIN_SIGNAL_INTRO','ru','Объясни мне этот торговый сигнал по {coin} как новичку. Простыми словами, без жаргона.'),
  ('EMA_EXPLAIN_SIGNAL_INTRO','zh','请像对新手一样向我解释这个 {coin} 交易信号。用通俗的话，不要用术语。'),
  ('EMA_EXPLAIN_LINE_COIN','en','Coin: {coin} · Timeframe: {tf}'),
  ('EMA_EXPLAIN_LINE_COIN','ko','코인: {coin} · 시간대: {tf}'),
  ('EMA_EXPLAIN_LINE_COIN','ru','Монета: {coin} · Таймфрейм: {tf}'),
  ('EMA_EXPLAIN_LINE_COIN','zh','币种：{coin} · 周期：{tf}'),
  ('EMA_EXPLAIN_LINE_SIGNAL','en','Signal: {signal}'),
  ('EMA_EXPLAIN_LINE_SIGNAL','ko','신호: {signal}'),
  ('EMA_EXPLAIN_LINE_SIGNAL','ru','Сигнал: {signal}'),
  ('EMA_EXPLAIN_LINE_SIGNAL','zh','信号：{signal}'),
  ('EMA_EXPLAIN_LINE_PHASE','en','What''s happening: {phase}'),
  ('EMA_EXPLAIN_LINE_PHASE','ko','현재 상황: {phase}'),
  ('EMA_EXPLAIN_LINE_PHASE','ru','Что происходит: {phase}'),
  ('EMA_EXPLAIN_LINE_PHASE','zh','当前情况：{phase}'),
  ('EMA_EXPLAIN_LINE_CONDITIONS','en','Conditions: {passing} passing, {failing} failing out of {total}'),
  ('EMA_EXPLAIN_LINE_CONDITIONS','ko','조건: 전체 {total}개 중 {passing}개 충족, {failing}개 미충족'),
  ('EMA_EXPLAIN_LINE_CONDITIONS','ru','Условия: из {total} выполнено {passing}, не выполнено {failing}'),
  ('EMA_EXPLAIN_LINE_CONDITIONS','zh','条件：共 {total} 项，{passing} 项满足，{failing} 项未满足'),
  ('EMA_EXPLAIN_LINE_SLTP','en','Stop loss: {sl} · Take profit: {tp}'),
  ('EMA_EXPLAIN_LINE_SLTP','ko','손절: {sl} · 익절: {tp}'),
  ('EMA_EXPLAIN_LINE_SLTP','ru','Стоп-лосс: {sl} · Тейк-профит: {tp}'),
  ('EMA_EXPLAIN_LINE_SLTP','zh','止损：{sl} · 止盈：{tp}'),
  ('EMA_EXPLAIN_ASK3_SIMPLY','en','Answer these 3 things simply:'),
  ('EMA_EXPLAIN_ASK3_SIMPLY','ko','다음 3가지에 쉽게 답해 주세요:'),
  ('EMA_EXPLAIN_ASK3_SIMPLY','ru','Ответь просто на 3 вопроса:'),
  ('EMA_EXPLAIN_ASK3_SIMPLY','zh','请简单回答以下 3 点：'),
  ('EMA_EXPLAIN_SIGNAL_Q1','en','1. What is this signal actually telling me about the market right now?'),
  ('EMA_EXPLAIN_SIGNAL_Q1','ko','1. 이 신호는 지금 시장에 대해 실제로 무엇을 말해 주나요?'),
  ('EMA_EXPLAIN_SIGNAL_Q1','ru','1. Что этот сигнал на самом деле говорит о рынке прямо сейчас?'),
  ('EMA_EXPLAIN_SIGNAL_Q1','zh','1. 这个信号现在实际上在告诉我市场的什么情况？'),
  ('EMA_EXPLAIN_SIGNAL_Q2','en','2. Which conditions are met and which are not, and what does that mean for the signal?'),
  ('EMA_EXPLAIN_SIGNAL_Q2','ko','Which conditions are met 2. 어떤 조건이 충족되고 어떤 조건이 충족되지 않았나요? 그것이 신호에 어떤 의미인가요?'),
  ('EMA_EXPLAIN_SIGNAL_Q2','ru','2. Какие условия выполнены, а какие нет, и что это значит для сигнала?'),
  ('EMA_EXPLAIN_SIGNAL_Q2','zh','2. 哪些条件满足、哪些未满足？这对信号意味着什么？'),
  ('EMA_EXPLAIN_SIGNAL_Q3','en','3. What would need to change for the signal to change?'),
  ('EMA_EXPLAIN_SIGNAL_Q3','ko','3. 신호가 바뀌려면 무엇이 바뀌어야 하나요?'),
  ('EMA_EXPLAIN_SIGNAL_Q3','ru','3. Что должно измениться, чтобы изменился сигнал?'),
  ('EMA_EXPLAIN_SIGNAL_Q3','zh','3. 需要发生什么变化，信号才会改变？'),
  ('EMA_EXPLAIN_COND_INTRO','en','Explain the "{label}" condition to me in plain words. I''m new to trading, so no jargon.'),
  ('EMA_EXPLAIN_COND_INTRO','ko','"{label}" 조건을 쉬운 말로 설명해 주세요. 트레이딩 초보라서 전문 용어는 빼 주세요.'),
  ('EMA_EXPLAIN_COND_INTRO','ru','Объясни мне условие «{label}» простыми словами. Я новичок в трейдинге, так что без жаргона.'),
  ('EMA_EXPLAIN_COND_INTRO','zh','请用通俗的话向我解释“{label}”这个条件。我是交易新手，请不要用术语。'),
  ('EMA_EXPLAIN_LINE_STATUS','en','Status: {status}'),
  ('EMA_EXPLAIN_LINE_STATUS','ko','상태: {status}'),
  ('EMA_EXPLAIN_LINE_STATUS','ru','Статус: {status}'),
  ('EMA_EXPLAIN_LINE_STATUS','zh','状态：{status}'),
  ('EMA_EXPLAIN_STATUS_PASSING','en','passing'),
  ('EMA_EXPLAIN_STATUS_PASSING','ko','충족'),
  ('EMA_EXPLAIN_STATUS_PASSING','ru','выполнено'),
  ('EMA_EXPLAIN_STATUS_PASSING','zh','满足'),
  ('EMA_EXPLAIN_STATUS_FAILING','en','failing'),
  ('EMA_EXPLAIN_STATUS_FAILING','ko','미충족'),
  ('EMA_EXPLAIN_STATUS_FAILING','ru','не выполнено'),
  ('EMA_EXPLAIN_STATUS_FAILING','zh','未满足'),
  ('EMA_EXPLAIN_STATUS_NOT_YET','en','not yet relevant'),
  ('EMA_EXPLAIN_STATUS_NOT_YET','ko','아직 해당 없음'),
  ('EMA_EXPLAIN_STATUS_NOT_YET','ru','пока не применимо'),
  ('EMA_EXPLAIN_STATUS_NOT_YET','zh','暂不适用'),
  ('EMA_EXPLAIN_LINE_VALUE','en','Current value: {value}'),
  ('EMA_EXPLAIN_LINE_VALUE','ko','현재 값: {value}'),
  ('EMA_EXPLAIN_LINE_VALUE','ru','Текущее значение: {value}'),
  ('EMA_EXPLAIN_LINE_VALUE','zh','当前值：{value}'),
  ('EMA_EXPLAIN_ASK3','en','Answer these 3 things:'),
  ('EMA_EXPLAIN_ASK3','ko','다음 3가지에 답해 주세요:'),
  ('EMA_EXPLAIN_ASK3','ru','Ответь на 3 вопроса:'),
  ('EMA_EXPLAIN_ASK3','zh','请回答以下 3 点：'),
  ('EMA_EXPLAIN_COND_Q1','en','1. What does "{label}" mean in simple terms?'),
  ('EMA_EXPLAIN_COND_Q1','ko','1. "{label}"은(는) 쉽게 말해 무슨 뜻인가요?'),
  ('EMA_EXPLAIN_COND_Q1','ru','1. Что простыми словами означает «{label}»?'),
  ('EMA_EXPLAIN_COND_Q1','zh','1. 简单来说，“{label}”是什么意思？'),
  ('EMA_EXPLAIN_COND_Q2','en','2. Why is this condition part of the signal?'),
  ('EMA_EXPLAIN_COND_Q2','ko','2. 이 조건은 왜 신호의 일부인가요?'),
  ('EMA_EXPLAIN_COND_Q2','ru','2. Почему это условие входит в сигнал?'),
  ('EMA_EXPLAIN_COND_Q2','zh','2. 为什么这个条件是信号的一部分？'),
  ('EMA_EXPLAIN_COND_Q3','en','3. What does the current status ({status}) mean for the signal?'),
  ('EMA_EXPLAIN_COND_Q3','ko','3. 현재 상태({status})는 신호에 어떤 의미인가요?'),
  ('EMA_EXPLAIN_COND_Q3','ru','3. Что текущий статус ({status}) значит для сигнала?'),
  ('EMA_EXPLAIN_COND_Q3','zh','3. 当前状态（{status}）对信号意味着什么？')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('CALC_RR_WARN_LOW_RR2','en','R:R below 1.5: breaks even only above a {breakeven}% win rate, before fees'),
  ('CALC_RR_WARN_LOW_RR2','ko','손익비 1.5 미만: 수수료 전 기준, 승률 {breakeven}% 이상이어야 손익분기입니다'),
  ('CALC_RR_WARN_LOW_RR2','ru','R:R ниже 1.5: без учёта комиссий безубыточно только при доле прибыльных сделок выше {breakeven}%'),
  ('CALC_RR_WARN_LOW_RR2','zh','盈亏比低于 1.5：未计手续费，胜率需高于 {breakeven}% 才能保本'),
  ('ARENA_CHAT_PROMPT_NO_RESULT2','en','Give me a complete analysis of {coin}/USDT right now: the trend, key levels, directional bias, and what would invalidate it.'),
  ('ARENA_CHAT_PROMPT_NO_RESULT2','ko','지금 {coin}/USDT를 종합적으로 분석해 주세요: 추세, 주요 가격대, 방향성, 그리고 이 판단을 무효로 만드는 조건.'),
  ('ARENA_CHAT_PROMPT_NO_RESULT2','ru','Дай полный анализ {coin}/USDT прямо сейчас: тренд, ключевые уровни, направленный уклон и что опровергло бы этот вывод.'),
  ('ARENA_CHAT_PROMPT_NO_RESULT2','zh','请现在对 {coin}/USDT 做一次完整分析：趋势、关键价位、方向倾向，以及什么情况会使判断失效。'),
  ('ARENA_CHAT_PROMPT_INDICATORS','en','I am weighing these indicators: {list}.'),
  ('ARENA_CHAT_PROMPT_INDICATORS','ko','제가 보고 있는 지표: {list}.'),
  ('ARENA_CHAT_PROMPT_INDICATORS','ru','Я учитываю эти индикаторы: {list}.'),
  ('ARENA_CHAT_PROMPT_INDICATORS','zh','我正在参考这些指标：{list}。'),
  ('EMA_EXPLAIN_SIGNAL_INTRO','en','Explain this {coin} trading signal to me like I''m a beginner. Use plain words, no jargon.'),
  ('EMA_EXPLAIN_SIGNAL_INTRO','ko','이 {coin} 트레이딩 신호를 초보자에게 설명하듯 알려 주세요. 전문 용어 없이 쉬운 말로 설명해 주세요.'),
  ('EMA_EXPLAIN_SIGNAL_INTRO','ru','Объясни мне этот торговый сигнал по {coin} как новичку. Простыми словами, без жаргона.'),
  ('EMA_EXPLAIN_SIGNAL_INTRO','zh','请像对新手一样向我解释这个 {coin} 交易信号。用通俗的话，不要用术语。'),
  ('EMA_EXPLAIN_LINE_COIN','en','Coin: {coin} · Timeframe: {tf}'),
  ('EMA_EXPLAIN_LINE_COIN','ko','코인: {coin} · 시간대: {tf}'),
  ('EMA_EXPLAIN_LINE_COIN','ru','Монета: {coin} · Таймфрейм: {tf}'),
  ('EMA_EXPLAIN_LINE_COIN','zh','币种：{coin} · 周期：{tf}'),
  ('EMA_EXPLAIN_LINE_SIGNAL','en','Signal: {signal}'),
  ('EMA_EXPLAIN_LINE_SIGNAL','ko','신호: {signal}'),
  ('EMA_EXPLAIN_LINE_SIGNAL','ru','Сигнал: {signal}'),
  ('EMA_EXPLAIN_LINE_SIGNAL','zh','信号：{signal}'),
  ('EMA_EXPLAIN_LINE_PHASE','en','What''s happening: {phase}'),
  ('EMA_EXPLAIN_LINE_PHASE','ko','현재 상황: {phase}'),
  ('EMA_EXPLAIN_LINE_PHASE','ru','Что происходит: {phase}'),
  ('EMA_EXPLAIN_LINE_PHASE','zh','当前情况：{phase}'),
  ('EMA_EXPLAIN_LINE_CONDITIONS','en','Conditions: {passing} passing, {failing} failing out of {total}'),
  ('EMA_EXPLAIN_LINE_CONDITIONS','ko','조건: 전체 {total}개 중 {passing}개 충족, {failing}개 미충족'),
  ('EMA_EXPLAIN_LINE_CONDITIONS','ru','Условия: из {total} выполнено {passing}, не выполнено {failing}'),
  ('EMA_EXPLAIN_LINE_CONDITIONS','zh','条件：共 {total} 项，{passing} 项满足，{failing} 项未满足'),
  ('EMA_EXPLAIN_LINE_SLTP','en','Stop loss: {sl} · Take profit: {tp}'),
  ('EMA_EXPLAIN_LINE_SLTP','ko','손절: {sl} · 익절: {tp}'),
  ('EMA_EXPLAIN_LINE_SLTP','ru','Стоп-лосс: {sl} · Тейк-профит: {tp}'),
  ('EMA_EXPLAIN_LINE_SLTP','zh','止损：{sl} · 止盈：{tp}'),
  ('EMA_EXPLAIN_ASK3_SIMPLY','en','Answer these 3 things simply:'),
  ('EMA_EXPLAIN_ASK3_SIMPLY','ko','다음 3가지에 쉽게 답해 주세요:'),
  ('EMA_EXPLAIN_ASK3_SIMPLY','ru','Ответь просто на 3 вопроса:'),
  ('EMA_EXPLAIN_ASK3_SIMPLY','zh','请简单回答以下 3 点：'),
  ('EMA_EXPLAIN_SIGNAL_Q1','en','1. What is this signal actually telling me about the market right now?'),
  ('EMA_EXPLAIN_SIGNAL_Q1','ko','1. 이 신호는 지금 시장에 대해 실제로 무엇을 말해 주나요?'),
  ('EMA_EXPLAIN_SIGNAL_Q1','ru','1. Что этот сигнал на самом деле говорит о рынке прямо сейчас?'),
  ('EMA_EXPLAIN_SIGNAL_Q1','zh','1. 这个信号现在实际上在告诉我市场的什么情况？'),
  ('EMA_EXPLAIN_SIGNAL_Q2','en','2. Which conditions are met and which are not, and what does that mean for the signal?'),
  ('EMA_EXPLAIN_SIGNAL_Q2','ko','Which conditions are met 2. 어떤 조건이 충족되고 어떤 조건이 충족되지 않았나요? 그것이 신호에 어떤 의미인가요?'),
  ('EMA_EXPLAIN_SIGNAL_Q2','ru','2. Какие условия выполнены, а какие нет, и что это значит для сигнала?'),
  ('EMA_EXPLAIN_SIGNAL_Q2','zh','2. 哪些条件满足、哪些未满足？这对信号意味着什么？'),
  ('EMA_EXPLAIN_SIGNAL_Q3','en','3. What would need to change for the signal to change?'),
  ('EMA_EXPLAIN_SIGNAL_Q3','ko','3. 신호가 바뀌려면 무엇이 바뀌어야 하나요?'),
  ('EMA_EXPLAIN_SIGNAL_Q3','ru','3. Что должно измениться, чтобы изменился сигнал?'),
  ('EMA_EXPLAIN_SIGNAL_Q3','zh','3. 需要发生什么变化，信号才会改变？'),
  ('EMA_EXPLAIN_COND_INTRO','en','Explain the "{label}" condition to me in plain words. I''m new to trading, so no jargon.'),
  ('EMA_EXPLAIN_COND_INTRO','ko','"{label}" 조건을 쉬운 말로 설명해 주세요. 트레이딩 초보라서 전문 용어는 빼 주세요.'),
  ('EMA_EXPLAIN_COND_INTRO','ru','Объясни мне условие «{label}» простыми словами. Я новичок в трейдинге, так что без жаргона.'),
  ('EMA_EXPLAIN_COND_INTRO','zh','请用通俗的话向我解释“{label}”这个条件。我是交易新手，请不要用术语。'),
  ('EMA_EXPLAIN_LINE_STATUS','en','Status: {status}'),
  ('EMA_EXPLAIN_LINE_STATUS','ko','상태: {status}'),
  ('EMA_EXPLAIN_LINE_STATUS','ru','Статус: {status}'),
  ('EMA_EXPLAIN_LINE_STATUS','zh','状态：{status}'),
  ('EMA_EXPLAIN_STATUS_PASSING','en','passing'),
  ('EMA_EXPLAIN_STATUS_PASSING','ko','충족'),
  ('EMA_EXPLAIN_STATUS_PASSING','ru','выполнено'),
  ('EMA_EXPLAIN_STATUS_PASSING','zh','满足'),
  ('EMA_EXPLAIN_STATUS_FAILING','en','failing'),
  ('EMA_EXPLAIN_STATUS_FAILING','ko','미충족'),
  ('EMA_EXPLAIN_STATUS_FAILING','ru','не выполнено'),
  ('EMA_EXPLAIN_STATUS_FAILING','zh','未满足'),
  ('EMA_EXPLAIN_STATUS_NOT_YET','en','not yet relevant'),
  ('EMA_EXPLAIN_STATUS_NOT_YET','ko','아직 해당 없음'),
  ('EMA_EXPLAIN_STATUS_NOT_YET','ru','пока не применимо'),
  ('EMA_EXPLAIN_STATUS_NOT_YET','zh','暂不适用'),
  ('EMA_EXPLAIN_LINE_VALUE','en','Current value: {value}'),
  ('EMA_EXPLAIN_LINE_VALUE','ko','현재 값: {value}'),
  ('EMA_EXPLAIN_LINE_VALUE','ru','Текущее значение: {value}'),
  ('EMA_EXPLAIN_LINE_VALUE','zh','当前值：{value}'),
  ('EMA_EXPLAIN_ASK3','en','Answer these 3 things:'),
  ('EMA_EXPLAIN_ASK3','ko','다음 3가지에 답해 주세요:'),
  ('EMA_EXPLAIN_ASK3','ru','Ответь на 3 вопроса:'),
  ('EMA_EXPLAIN_ASK3','zh','请回答以下 3 点：'),
  ('EMA_EXPLAIN_COND_Q1','en','1. What does "{label}" mean in simple terms?'),
  ('EMA_EXPLAIN_COND_Q1','ko','1. "{label}"은(는) 쉽게 말해 무슨 뜻인가요?'),
  ('EMA_EXPLAIN_COND_Q1','ru','1. Что простыми словами означает «{label}»?'),
  ('EMA_EXPLAIN_COND_Q1','zh','1. 简单来说，“{label}”是什么意思？'),
  ('EMA_EXPLAIN_COND_Q2','en','2. Why is this condition part of the signal?'),
  ('EMA_EXPLAIN_COND_Q2','ko','2. 이 조건은 왜 신호의 일부인가요?'),
  ('EMA_EXPLAIN_COND_Q2','ru','2. Почему это условие входит в сигнал?'),
  ('EMA_EXPLAIN_COND_Q2','zh','2. 为什么这个条件是信号的一部分？'),
  ('EMA_EXPLAIN_COND_Q3','en','3. What does the current status ({status}) mean for the signal?'),
  ('EMA_EXPLAIN_COND_Q3','ko','3. 현재 상태({status})는 신호에 어떤 의미인가요?'),
  ('EMA_EXPLAIN_COND_Q3','ru','3. Что текущий статус ({status}) значит для сигнала?'),
  ('EMA_EXPLAIN_COND_Q3','zh','3. 当前状态（{status}）对信号意味着什么？')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
