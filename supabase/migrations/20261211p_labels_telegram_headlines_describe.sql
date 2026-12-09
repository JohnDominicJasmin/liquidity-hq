-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Bounty PM-B24 (#1185): the Telegram sentiment and Fear & Greed alerts described a reading as a trade (Contrarian BULLISH Setup, a contrarian accumulation zone). They now say what the data shows. Same keys, rows replaced in place: the English text of each key is also the string the alert route sends (lib/telegramPhrases.ts). Text only.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('TG_SENT_BEAR','ar','تطرف المعنويات - طمع وغلبة مراكز الشراء'),
('TG_SENT_BEAR','en','Sentiment Extremes - Greed and Long-Heavy Positioning'),
('TG_SENT_BEAR','ko','심리 극단 - 탐욕과 롱 우세 포지션'),
('TG_SENT_BEAR','ru','Экстремумы настроений - жадность и перекос в лонги'),
('TG_SENT_BEAR','zh','情绪极端 - 贪婪与多头偏重的持仓'),
('TG_SENT_BULL','ar','تطرف المعنويات - خوف وغلبة مراكز البيع'),
('TG_SENT_BULL','en','Sentiment Extremes - Fear and Short-Heavy Positioning'),
('TG_SENT_BULL','ko','심리 극단 - 공포와 숏 우세 포지션'),
('TG_SENT_BULL','ru','Экстремумы настроений - страх и перекос в шорты'),
('TG_SENT_BULL','zh','情绪极端 - 恐惧与空头偏重的持仓'),
('TG_FNG_FEAR_LINE','ar','غالباً ما تُقرأ القراءات المنخفضة هكذا على أنها ذروة التشاؤم، وليست إشارة توقيت'),
('TG_FNG_FEAR_LINE','en','Readings this low are often read as peak pessimism, not as a timing signal'),
('TG_FNG_FEAR_LINE','ko','이렇게 낮은 값은 비관이 정점인 것으로 읽히는 경우가 많지만, 타이밍 신호는 아닙니다'),
('TG_FNG_FEAR_LINE','ru','Такие низкие значения часто читают как пик пессимизма, но это не сигнал для входа'),
('TG_FNG_FEAR_LINE','zh','如此低的读数常被解读为悲观达到顶点，但并不是择时信号'),
('TG_FNG_GREED_LINE','ar','غالباً ما تُقرأ القراءات المرتفعة هكذا على أنها نشوة، وليست إشارة توقيت'),
('TG_FNG_GREED_LINE','en','Readings this high are often read as euphoria, not as a timing signal'),
('TG_FNG_GREED_LINE','ko','이렇게 높은 값은 과열로 읽히는 경우가 많지만, 타이밍 신호는 아닙니다'),
('TG_FNG_GREED_LINE','ru','Такие высокие значения часто читают как эйфорию, но это не сигнал для входа'),
('TG_FNG_GREED_LINE','zh','如此高的读数常被解读为亢奋，但并不是择时信号')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('TG_SENT_BEAR','ar','تطرف المعنويات - طمع وغلبة مراكز الشراء'),
('TG_SENT_BEAR','en','Sentiment Extremes - Greed and Long-Heavy Positioning'),
('TG_SENT_BEAR','ko','심리 극단 - 탐욕과 롱 우세 포지션'),
('TG_SENT_BEAR','ru','Экстремумы настроений - жадность и перекос в лонги'),
('TG_SENT_BEAR','zh','情绪极端 - 贪婪与多头偏重的持仓'),
('TG_SENT_BULL','ar','تطرف المعنويات - خوف وغلبة مراكز البيع'),
('TG_SENT_BULL','en','Sentiment Extremes - Fear and Short-Heavy Positioning'),
('TG_SENT_BULL','ko','심리 극단 - 공포와 숏 우세 포지션'),
('TG_SENT_BULL','ru','Экстремумы настроений - страх и перекос в шорты'),
('TG_SENT_BULL','zh','情绪极端 - 恐惧与空头偏重的持仓'),
('TG_FNG_FEAR_LINE','ar','غالباً ما تُقرأ القراءات المنخفضة هكذا على أنها ذروة التشاؤم، وليست إشارة توقيت'),
('TG_FNG_FEAR_LINE','en','Readings this low are often read as peak pessimism, not as a timing signal'),
('TG_FNG_FEAR_LINE','ko','이렇게 낮은 값은 비관이 정점인 것으로 읽히는 경우가 많지만, 타이밍 신호는 아닙니다'),
('TG_FNG_FEAR_LINE','ru','Такие низкие значения часто читают как пик пессимизма, но это не сигнал для входа'),
('TG_FNG_FEAR_LINE','zh','如此低的读数常被解读为悲观达到顶点，但并不是择时信号'),
('TG_FNG_GREED_LINE','ar','غالباً ما تُقرأ القراءات المرتفعة هكذا على أنها نشوة، وليست إشارة توقيت'),
('TG_FNG_GREED_LINE','en','Readings this high are often read as euphoria, not as a timing signal'),
('TG_FNG_GREED_LINE','ko','이렇게 높은 값은 과열로 읽히는 경우가 많지만, 타이밍 신호는 아닙니다'),
('TG_FNG_GREED_LINE','ru','Такие высокие значения часто читают как эйфорию, но это не сигнал для входа'),
('TG_FNG_GREED_LINE','zh','如此高的读数常被解读为亢奋，但并不是择时信号')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
