-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Path 13 hunt (PM 2026-12-12): the Briefing hint no longer promises key levels, Fear & Greed carries the day it belongs to, dominance its source and age, and Yen Watch shows the rate, its age and its source only. 4 keys x 5 languages.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('BRIEFING_HINT_BODY3','ar','ملخص السوق عند الطلب: أكثر التمركزات ازدحامًا والقراءات الكلية ونظرة عامة يكتبها الذكاء الاصطناعي.'),
('BRIEFING_HINT_BODY3','en','Your market summary on demand: the most crowded positioning, macro readings and an AI-written overview.'),
('BRIEFING_HINT_BODY3','ko','필요할 때 보는 시장 요약: 가장 쏠린 포지션, 거시 지표, AI가 작성한 개요.'),
('BRIEFING_HINT_BODY3','ru','Сводка по рынку по запросу: самое перекошенное позиционирование, макропоказатели и обзор от ИИ.'),
('BRIEFING_HINT_BODY3','zh','按需查看的市场摘要：最拥挤的仓位、宏观读数和 AI 撰写的概览。'),
('BRIEFING_FNG_DATE','ar','القيمة اليومية، {date}'),
('BRIEFING_FNG_DATE','en','Daily value, {date}'),
('BRIEFING_FNG_DATE','ko','일일 값, {date}'),
('BRIEFING_FNG_DATE','ru','Дневное значение, {date}'),
('BRIEFING_FNG_DATE','zh','每日数值，{date}'),
('BRIEFING_DOM_SOURCE_AGE','ar','CoinMarketCap، {age}'),
('BRIEFING_DOM_SOURCE_AGE','en','CoinMarketCap, {age}'),
('BRIEFING_DOM_SOURCE_AGE','ko','CoinMarketCap, {age}'),
('BRIEFING_DOM_SOURCE_AGE','ru','CoinMarketCap, {age}'),
('BRIEFING_DOM_SOURCE_AGE','zh','CoinMarketCap，{age}'),
('BRIEFING_YEN_SOURCE','ar','المصدر: {name}'),
('BRIEFING_YEN_SOURCE','en','Source: {name}'),
('BRIEFING_YEN_SOURCE','ko','출처: {name}'),
('BRIEFING_YEN_SOURCE','ru','Источник: {name}'),
('BRIEFING_YEN_SOURCE','zh','来源：{name}')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('BRIEFING_HINT_BODY3','ar','ملخص السوق عند الطلب: أكثر التمركزات ازدحامًا والقراءات الكلية ونظرة عامة يكتبها الذكاء الاصطناعي.'),
('BRIEFING_HINT_BODY3','en','Your market summary on demand: the most crowded positioning, macro readings and an AI-written overview.'),
('BRIEFING_HINT_BODY3','ko','필요할 때 보는 시장 요약: 가장 쏠린 포지션, 거시 지표, AI가 작성한 개요.'),
('BRIEFING_HINT_BODY3','ru','Сводка по рынку по запросу: самое перекошенное позиционирование, макропоказатели и обзор от ИИ.'),
('BRIEFING_HINT_BODY3','zh','按需查看的市场摘要：最拥挤的仓位、宏观读数和 AI 撰写的概览。'),
('BRIEFING_FNG_DATE','ar','القيمة اليومية، {date}'),
('BRIEFING_FNG_DATE','en','Daily value, {date}'),
('BRIEFING_FNG_DATE','ko','일일 값, {date}'),
('BRIEFING_FNG_DATE','ru','Дневное значение, {date}'),
('BRIEFING_FNG_DATE','zh','每日数值，{date}'),
('BRIEFING_DOM_SOURCE_AGE','ar','CoinMarketCap، {age}'),
('BRIEFING_DOM_SOURCE_AGE','en','CoinMarketCap, {age}'),
('BRIEFING_DOM_SOURCE_AGE','ko','CoinMarketCap, {age}'),
('BRIEFING_DOM_SOURCE_AGE','ru','CoinMarketCap, {age}'),
('BRIEFING_DOM_SOURCE_AGE','zh','CoinMarketCap，{age}'),
('BRIEFING_YEN_SOURCE','ar','المصدر: {name}'),
('BRIEFING_YEN_SOURCE','en','Source: {name}'),
('BRIEFING_YEN_SOURCE','ko','출처: {name}'),
('BRIEFING_YEN_SOURCE','ru','Источник: {name}'),
('BRIEFING_YEN_SOURCE','zh','来源：{name}')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
