-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Tracker sweep (PM 2026-12-10, #1185 B54): the Arena coin bar's up and down counts say what they count.
-- New keys: ARENA_COUNT_SHORT_HEAVY_TIP, ARENA_COUNT_LONG_HEAVY_TIP.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ARENA_COUNT_SHORT_HEAVY_TIP','ar','حاليًا {n} عملات يغلب عليها المراكز القصيرة في الماسح'),
('ARENA_COUNT_SHORT_HEAVY_TIP','en','{n} coins are short-heavy in the scanner right now'),
('ARENA_COUNT_SHORT_HEAVY_TIP','ko','스캐너에서 지금 숏 우세 코인 {n}개'),
('ARENA_COUNT_SHORT_HEAVY_TIP','ru','Сейчас в сканере {n} монет с перевесом шортов'),
('ARENA_COUNT_SHORT_HEAVY_TIP','zh','扫描器中当前有 {n} 个币种偏空头拥挤'),
('ARENA_COUNT_LONG_HEAVY_TIP','ar','حاليًا {n} عملات يغلب عليها المراكز الطويلة في الماسح'),
('ARENA_COUNT_LONG_HEAVY_TIP','en','{n} coins are long-heavy in the scanner right now'),
('ARENA_COUNT_LONG_HEAVY_TIP','ko','스캐너에서 지금 롱 우세 코인 {n}개'),
('ARENA_COUNT_LONG_HEAVY_TIP','ru','Сейчас в сканере {n} монет с перевесом лонгов'),
('ARENA_COUNT_LONG_HEAVY_TIP','zh','扫描器中当前有 {n} 个币种偏多头拥挤')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ARENA_COUNT_SHORT_HEAVY_TIP','ar','حاليًا {n} عملات يغلب عليها المراكز القصيرة في الماسح'),
('ARENA_COUNT_SHORT_HEAVY_TIP','en','{n} coins are short-heavy in the scanner right now'),
('ARENA_COUNT_SHORT_HEAVY_TIP','ko','스캐너에서 지금 숏 우세 코인 {n}개'),
('ARENA_COUNT_SHORT_HEAVY_TIP','ru','Сейчас в сканере {n} монет с перевесом шортов'),
('ARENA_COUNT_SHORT_HEAVY_TIP','zh','扫描器中当前有 {n} 个币种偏空头拥挤'),
('ARENA_COUNT_LONG_HEAVY_TIP','ar','حاليًا {n} عملات يغلب عليها المراكز الطويلة في الماسح'),
('ARENA_COUNT_LONG_HEAVY_TIP','en','{n} coins are long-heavy in the scanner right now'),
('ARENA_COUNT_LONG_HEAVY_TIP','ko','스캐너에서 지금 롱 우세 코인 {n}개'),
('ARENA_COUNT_LONG_HEAVY_TIP','ru','Сейчас в сканере {n} монет с перевесом лонгов'),
('ARENA_COUNT_LONG_HEAVY_TIP','zh','扫描器中当前有 {n} 个币种偏多头拥挤')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
