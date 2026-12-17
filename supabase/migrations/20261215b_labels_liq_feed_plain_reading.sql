-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Liquidation feed card (PM 2026-12-11): the one-hour bias line states what happened, not a cause or a direction call. 3 new keys, en ko zh ru ar, not applied.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('LIQ_FEED_BIAS_LONG_DOM2','ar','خلال الساعة الماضية صُفّيت صفقات الشراء أكثر من صفقات البيع'),
('LIQ_FEED_BIAS_LONG_DOM2','en','Longs liquidated more than shorts in the last hour'),
('LIQ_FEED_BIAS_LONG_DOM2','ko','지난 1시간 동안 롱이 숏보다 더 많이 청산됨'),
('LIQ_FEED_BIAS_LONG_DOM2','ru','За последний час лонгов ликвидировано больше, чем шортов'),
('LIQ_FEED_BIAS_LONG_DOM2','zh','过去 1 小时多单被清算的金额多于空单'),
('LIQ_FEED_BIAS_SHORT_DOM2','ar','خلال الساعة الماضية صُفّيت صفقات البيع أكثر من صفقات الشراء'),
('LIQ_FEED_BIAS_SHORT_DOM2','en','Shorts liquidated more than longs in the last hour'),
('LIQ_FEED_BIAS_SHORT_DOM2','ko','지난 1시간 동안 숏이 롱보다 더 많이 청산됨'),
('LIQ_FEED_BIAS_SHORT_DOM2','ru','За последний час шортов ликвидировано больше, чем лонгов'),
('LIQ_FEED_BIAS_SHORT_DOM2','zh','过去 1 小时空单被清算的金额多于多单'),
('LIQ_FEED_BIAS_BALANCED2','ar','خلال الساعة الماضية صُفّيت صفقات الشراء والبيع بقدر متقارب'),
('LIQ_FEED_BIAS_BALANCED2','en','Longs and shorts liquidated about equally in the last hour'),
('LIQ_FEED_BIAS_BALANCED2','ko','지난 1시간 동안 롱과 숏이 비슷하게 청산됨'),
('LIQ_FEED_BIAS_BALANCED2','ru','За последний час лонгов и шортов ликвидировано примерно поровну'),
('LIQ_FEED_BIAS_BALANCED2','zh','过去 1 小时多单和空单被清算的金额大致相当')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('LIQ_FEED_BIAS_LONG_DOM2','ar','خلال الساعة الماضية صُفّيت صفقات الشراء أكثر من صفقات البيع'),
('LIQ_FEED_BIAS_LONG_DOM2','en','Longs liquidated more than shorts in the last hour'),
('LIQ_FEED_BIAS_LONG_DOM2','ko','지난 1시간 동안 롱이 숏보다 더 많이 청산됨'),
('LIQ_FEED_BIAS_LONG_DOM2','ru','За последний час лонгов ликвидировано больше, чем шортов'),
('LIQ_FEED_BIAS_LONG_DOM2','zh','过去 1 小时多单被清算的金额多于空单'),
('LIQ_FEED_BIAS_SHORT_DOM2','ar','خلال الساعة الماضية صُفّيت صفقات البيع أكثر من صفقات الشراء'),
('LIQ_FEED_BIAS_SHORT_DOM2','en','Shorts liquidated more than longs in the last hour'),
('LIQ_FEED_BIAS_SHORT_DOM2','ko','지난 1시간 동안 숏이 롱보다 더 많이 청산됨'),
('LIQ_FEED_BIAS_SHORT_DOM2','ru','За последний час шортов ликвидировано больше, чем лонгов'),
('LIQ_FEED_BIAS_SHORT_DOM2','zh','过去 1 小时空单被清算的金额多于多单'),
('LIQ_FEED_BIAS_BALANCED2','ar','خلال الساعة الماضية صُفّيت صفقات الشراء والبيع بقدر متقارب'),
('LIQ_FEED_BIAS_BALANCED2','en','Longs and shorts liquidated about equally in the last hour'),
('LIQ_FEED_BIAS_BALANCED2','ko','지난 1시간 동안 롱과 숏이 비슷하게 청산됨'),
('LIQ_FEED_BIAS_BALANCED2','ru','За последний час лонгов и шортов ликвидировано примерно поровну'),
('LIQ_FEED_BIAS_BALANCED2','zh','过去 1 小时多单和空单被清算的金额大致相当')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
