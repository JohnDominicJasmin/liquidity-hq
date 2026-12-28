-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The indicator settings say which lengths the signals keep (row 236, PM 2026-12-28): the ribbon's Buy / Sell marks always use 9, 20 and 50, RSI divergence
-- always uses RSI 14, whatever the chart's lines are set to; each line shows only where a saved length differs. en, ko, zh, ru, ar; upserts only. md5 of each value:
--   STRATEGY_PARAM_MARKS_FIXED_LENGTHS ar 10612b0211aa6f2c481ddcecbd3cfa72
--   STRATEGY_PARAM_MARKS_FIXED_LENGTHS en 50b3415d5586280b8f7d5665a0e91ab9
--   STRATEGY_PARAM_MARKS_FIXED_LENGTHS ko ecadab5df8bbaffd254646d8e8898a64
--   STRATEGY_PARAM_MARKS_FIXED_LENGTHS ru 1236244b34aea8acfd4effe0480b2261
--   STRATEGY_PARAM_MARKS_FIXED_LENGTHS zh 383717f0dc22b8caf00543e25b0c032f
--   STRATEGY_PARAM_RSI_DIV_FIXED_LENGTH ar a447e9b6eb8e65ce84d49d0a9686f7ca
--   STRATEGY_PARAM_RSI_DIV_FIXED_LENGTH en 7182470cf83526d66b6d309b01542700
--   STRATEGY_PARAM_RSI_DIV_FIXED_LENGTH ko 04ad1cb286cd9151a8cbbc6df475a934
--   STRATEGY_PARAM_RSI_DIV_FIXED_LENGTH ru 2042cc6b493a9f9308b1677122eae5b9
--   STRATEGY_PARAM_RSI_DIV_FIXED_LENGTH zh 5b41ebc8daa6eaec43385dad427bdd2e

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('STRATEGY_PARAM_MARKS_FIXED_LENGTHS','ar','علامات الشراء والبيع تستخدم دائماً 9 و20 و50.'),
  ('STRATEGY_PARAM_MARKS_FIXED_LENGTHS','en','The Buy and Sell marks always use 9, 20 and 50.'),
  ('STRATEGY_PARAM_MARKS_FIXED_LENGTHS','ko','매수·매도 표시는 항상 9, 20, 50을 사용합니다.'),
  ('STRATEGY_PARAM_MARKS_FIXED_LENGTHS','ru','Метки покупки и продажи всегда используют 9, 20 и 50.'),
  ('STRATEGY_PARAM_MARKS_FIXED_LENGTHS','zh','买入和卖出标记始终使用 9、20 和 50。'),
  ('STRATEGY_PARAM_RSI_DIV_FIXED_LENGTH','ar','تباعد RSI يستخدم دائماً RSI {n}.'),
  ('STRATEGY_PARAM_RSI_DIV_FIXED_LENGTH','en','RSI divergence always uses RSI {n}.'),
  ('STRATEGY_PARAM_RSI_DIV_FIXED_LENGTH','ko','RSI 다이버전스는 항상 RSI {n}을 사용합니다.'),
  ('STRATEGY_PARAM_RSI_DIV_FIXED_LENGTH','ru','Дивергенция RSI всегда использует RSI {n}.'),
  ('STRATEGY_PARAM_RSI_DIV_FIXED_LENGTH','zh','RSI 背离始终使用 RSI {n}。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('STRATEGY_PARAM_MARKS_FIXED_LENGTHS','ar','علامات الشراء والبيع تستخدم دائماً 9 و20 و50.'),
  ('STRATEGY_PARAM_MARKS_FIXED_LENGTHS','en','The Buy and Sell marks always use 9, 20 and 50.'),
  ('STRATEGY_PARAM_MARKS_FIXED_LENGTHS','ko','매수·매도 표시는 항상 9, 20, 50을 사용합니다.'),
  ('STRATEGY_PARAM_MARKS_FIXED_LENGTHS','ru','Метки покупки и продажи всегда используют 9, 20 и 50.'),
  ('STRATEGY_PARAM_MARKS_FIXED_LENGTHS','zh','买入和卖出标记始终使用 9、20 和 50。'),
  ('STRATEGY_PARAM_RSI_DIV_FIXED_LENGTH','ar','تباعد RSI يستخدم دائماً RSI {n}.'),
  ('STRATEGY_PARAM_RSI_DIV_FIXED_LENGTH','en','RSI divergence always uses RSI {n}.'),
  ('STRATEGY_PARAM_RSI_DIV_FIXED_LENGTH','ko','RSI 다이버전스는 항상 RSI {n}을 사용합니다.'),
  ('STRATEGY_PARAM_RSI_DIV_FIXED_LENGTH','ru','Дивергенция RSI всегда использует RSI {n}.'),
  ('STRATEGY_PARAM_RSI_DIV_FIXED_LENGTH','zh','RSI 背离始终使用 RSI {n}。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
