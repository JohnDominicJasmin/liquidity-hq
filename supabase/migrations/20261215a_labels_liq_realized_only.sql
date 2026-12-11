-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- DRAFT A (held for the owner's decision): the Liquidation Map shows only realized levels, so it has a new subtitle and one line saying where the levels come from. New keys, en ko zh ru ar, not applied.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('LIQ_SUBTITLE_REALIZED','ar','مستويات التصفية الفعلية، الأقرب إلى السعر أولاً'),
('LIQ_SUBTITLE_REALIZED','en','Realized liquidation levels, nearest to the price first'),
('LIQ_SUBTITLE_REALIZED','ko','실제 청산 수준, 현재가에 가까운 순서'),
('LIQ_SUBTITLE_REALIZED','ru','Реальные уровни ликвидаций, ближайшие к цене первыми'),
('LIQ_SUBTITLE_REALIZED','zh','已实现的清算价位，按距现价由近到远排列'),
('LIQ_REALIZED_NOTE','ar','المستويات مأخوذة من تصفيات فعلية خلال آخر 24 ساعة.'),
('LIQ_REALIZED_NOTE','en','Levels come from real liquidations in the last 24h.'),
('LIQ_REALIZED_NOTE','ko','수준은 지난 24시간의 실제 청산에서 가져옵니다.'),
('LIQ_REALIZED_NOTE','ru','Уровни взяты из реальных ликвидаций за последние 24 часа.'),
('LIQ_REALIZED_NOTE','zh','价位来自过去 24 小时的真实清算。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('LIQ_SUBTITLE_REALIZED','ar','مستويات التصفية الفعلية، الأقرب إلى السعر أولاً'),
('LIQ_SUBTITLE_REALIZED','en','Realized liquidation levels, nearest to the price first'),
('LIQ_SUBTITLE_REALIZED','ko','실제 청산 수준, 현재가에 가까운 순서'),
('LIQ_SUBTITLE_REALIZED','ru','Реальные уровни ликвидаций, ближайшие к цене первыми'),
('LIQ_SUBTITLE_REALIZED','zh','已实现的清算价位，按距现价由近到远排列'),
('LIQ_REALIZED_NOTE','ar','المستويات مأخوذة من تصفيات فعلية خلال آخر 24 ساعة.'),
('LIQ_REALIZED_NOTE','en','Levels come from real liquidations in the last 24h.'),
('LIQ_REALIZED_NOTE','ko','수준은 지난 24시간의 실제 청산에서 가져옵니다.'),
('LIQ_REALIZED_NOTE','ru','Уровни взяты из реальных ликвидаций за последние 24 часа.'),
('LIQ_REALIZED_NOTE','zh','价位来自过去 24 小时的真实清算。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
