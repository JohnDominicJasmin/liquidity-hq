-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The macro card's tooltip says how it really refreshes (the page reads the figures again after 2 hours or on Refresh), instead of 'Live ... updates every 2 hours' (path 10 hunt, PM 2026-12-11). 1 key x 5 languages.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('GLOBAL_MACRO_CONTEXT_TOOLTIP2','ar','مؤشر DXY وVIX والذهب والنفط وعائد 10 سنوات من Yahoo Finance، مع قراءة ماكرو بالذكاء الاصطناعي. تُقرأ من جديد بعد ساعتين أو عند الضغط على تحديث.'),
('GLOBAL_MACRO_CONTEXT_TOOLTIP2','en','DXY, VIX, gold, oil and 10Y yield from Yahoo Finance, with an AI macro read. Read again after 2 hours, or when you press Refresh.'),
('GLOBAL_MACRO_CONTEXT_TOOLTIP2','ko','Yahoo Finance의 DXY, VIX, 금, 원유, 10년물 금리와 AI 매크로 해석입니다. 2시간 뒤 또는 새로고침을 누르면 다시 불러옵니다.'),
('GLOBAL_MACRO_CONTEXT_TOOLTIP2','ru','DXY, VIX, золото, нефть и доходность 10-летних облигаций с Yahoo Finance и макро-обзор от AI. Данные читаются заново через 2 часа или по кнопке «Обновить».'),
('GLOBAL_MACRO_CONTEXT_TOOLTIP2','zh','来自 Yahoo Finance 的 DXY、VIX、黄金、原油和 10 年期收益率，附 AI 宏观解读。2 小时后或点击刷新时重新读取。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('GLOBAL_MACRO_CONTEXT_TOOLTIP2','ar','مؤشر DXY وVIX والذهب والنفط وعائد 10 سنوات من Yahoo Finance، مع قراءة ماكرو بالذكاء الاصطناعي. تُقرأ من جديد بعد ساعتين أو عند الضغط على تحديث.'),
('GLOBAL_MACRO_CONTEXT_TOOLTIP2','en','DXY, VIX, gold, oil and 10Y yield from Yahoo Finance, with an AI macro read. Read again after 2 hours, or when you press Refresh.'),
('GLOBAL_MACRO_CONTEXT_TOOLTIP2','ko','Yahoo Finance의 DXY, VIX, 금, 원유, 10년물 금리와 AI 매크로 해석입니다. 2시간 뒤 또는 새로고침을 누르면 다시 불러옵니다.'),
('GLOBAL_MACRO_CONTEXT_TOOLTIP2','ru','DXY, VIX, золото, нефть и доходность 10-летних облигаций с Yahoo Finance и макро-обзор от AI. Данные читаются заново через 2 часа или по кнопке «Обновить».'),
('GLOBAL_MACRO_CONTEXT_TOOLTIP2','zh','来自 Yahoo Finance 的 DXY、VIX、黄金、原油和 10 年期收益率，附 AI 宏观解读。2 小时后或点击刷新时重新读取。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
