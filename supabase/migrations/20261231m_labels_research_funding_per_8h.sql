-- NOT YET APPLIED TO ANY DATABASE. Held with the next release (PM, 31 Dec); NOT for this release's DEV or PROD. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The BTC risk level's funding figure on Research says per 8 h, as on Markets and Briefing. New key BTC_RISK_LEVEL_FUNDING_VALUE, en ko zh ru. Upsert only.
-- THE VALUES THESE ROWS REPLACE:
--   BTC_RISK_LEVEL_FUNDING_VALUE en: (none, new)
--   BTC_RISK_LEVEL_FUNDING_VALUE ko: (none, new)
--   BTC_RISK_LEVEL_FUNDING_VALUE zh: (none, new)
--   BTC_RISK_LEVEL_FUNDING_VALUE ru: (none, new)
-- md5 of each value:
--   BTC_RISK_LEVEL_FUNDING_VALUE en 3257ad75a13c5c44c9226d19e8d4aab3
--   BTC_RISK_LEVEL_FUNDING_VALUE ko 61339bc21b82bae738733cb5b9ab6643
--   BTC_RISK_LEVEL_FUNDING_VALUE zh 956e6b50aa3bb1a4a67404c3f0c0e174
--   BTC_RISK_LEVEL_FUNDING_VALUE ru d11ad3663f054eb28bde2469a77b73bb

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('BTC_RISK_LEVEL_FUNDING_VALUE','en','{value}% per 8 h'),
  ('BTC_RISK_LEVEL_FUNDING_VALUE','ko','{value}% / 8시간'),
  ('BTC_RISK_LEVEL_FUNDING_VALUE','zh','{value}% / 8小时'),
  ('BTC_RISK_LEVEL_FUNDING_VALUE','ru','{value}% за 8 ч')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('BTC_RISK_LEVEL_FUNDING_VALUE','en','{value}% per 8 h'),
  ('BTC_RISK_LEVEL_FUNDING_VALUE','ko','{value}% / 8시간'),
  ('BTC_RISK_LEVEL_FUNDING_VALUE','zh','{value}% / 8小时'),
  ('BTC_RISK_LEVEL_FUNDING_VALUE','ru','{value}% за 8 ч')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
