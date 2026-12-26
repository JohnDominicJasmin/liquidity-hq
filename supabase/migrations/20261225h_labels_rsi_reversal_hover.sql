-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- T16 (owner, option A, 2026-12-25): the RSI reversal marker's hover says what it is, a possible reversal, in en, ko, zh, ru, ar; ko, zh, ru and ar are AI-drafted.
-- md5(value) per row, for the check after applying:
--   CHART_RW_BEARISH   en c59d795cc9e3cc1fb27570b0cecc405c
--   CHART_RW_BEARISH   ko 5f01c6722cbff0e34f048eade97828dc
--   CHART_RW_BEARISH   zh ba9176e40ddd6190e3a8448d13e8bfe9
--   CHART_RW_BEARISH   ru 412cad40b1193be28f3a0aefc89f2e36
--   CHART_RW_BEARISH   ar a12dbd6fe662929b4af6b16054102f68
--   CHART_RW_BULLISH   en e9333d75a3ea6705ab25c4855a76e738
--   CHART_RW_BULLISH   ko dd32435544157adab885c928eceb79d1
--   CHART_RW_BULLISH   zh bc63da46a7a12b824291f9c25dd6d241
--   CHART_RW_BULLISH   ru 4494260ec14b401bc8b67f4938c3b806
--   CHART_RW_BULLISH   ar 577d5b3bea2f306cc66d181942d72109

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('CHART_RW_BEARISH','en','Possible reversal down (RSI divergence)'),
  ('CHART_RW_BEARISH','ko','하락 반전 가능성 (RSI 다이버전스)'),
  ('CHART_RW_BEARISH','zh','可能向下反转（RSI 背离）'),
  ('CHART_RW_BEARISH','ru','Возможный разворот вниз (дивергенция RSI)'),
  ('CHART_RW_BEARISH','ar','انعكاس محتمل للأسفل (تباعد RSI)'),
  ('CHART_RW_BULLISH','en','Possible reversal up (RSI divergence)'),
  ('CHART_RW_BULLISH','ko','상승 반전 가능성 (RSI 다이버전스)'),
  ('CHART_RW_BULLISH','zh','可能向上反转（RSI 背离）'),
  ('CHART_RW_BULLISH','ru','Возможный разворот вверх (дивергенция RSI)'),
  ('CHART_RW_BULLISH','ar','انعكاس محتمل للأعلى (تباعد RSI)')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('CHART_RW_BEARISH','en','Possible reversal down (RSI divergence)'),
  ('CHART_RW_BEARISH','ko','하락 반전 가능성 (RSI 다이버전스)'),
  ('CHART_RW_BEARISH','zh','可能向下反转（RSI 背离）'),
  ('CHART_RW_BEARISH','ru','Возможный разворот вниз (дивергенция RSI)'),
  ('CHART_RW_BEARISH','ar','انعكاس محتمل للأسفل (تباعد RSI)'),
  ('CHART_RW_BULLISH','en','Possible reversal up (RSI divergence)'),
  ('CHART_RW_BULLISH','ko','상승 반전 가능성 (RSI 다이버전스)'),
  ('CHART_RW_BULLISH','zh','可能向上反转（RSI 背离）'),
  ('CHART_RW_BULLISH','ru','Возможный разворот вверх (дивергенция RSI)'),
  ('CHART_RW_BULLISH','ar','انعكاس محتمل للأعلى (تباعد RSI)')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
