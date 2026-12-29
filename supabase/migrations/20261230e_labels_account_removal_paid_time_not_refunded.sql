-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The account-removal dialog of an account with paid time left says that time is not refunded (PM 2026-12-30, next batch G).
-- New keys only, so there are no old values to keep. Upserts only. 4 rows.
-- md5 of each value:
--   ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED en d5bf53277f018947cb76a9ce8650c81a
--   ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED ko 608b0708200425f7b71978c99f2a1050
--   ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED zh e7613418af707f6f53f0d95c96f3c847
--   ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED ru ccc60a52ca8327d56e9650c25a607a8c

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED','en','The paid time that is left is not refunded.'),
  ('ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED','ko','남은 결제 기간은 환불되지 않습니다.'),
  ('ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED','zh','剩余的已付费时间不予退款。'),
  ('ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED','ru','Деньги за оставшийся оплаченный период не возвращаются.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED','en','The paid time that is left is not refunded.'),
  ('ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED','ko','남은 결제 기간은 환불되지 않습니다.'),
  ('ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED','zh','剩余的已付费时间不予退款。'),
  ('ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED','ru','Деньги за оставшийся оплаченный период не возвращаются.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
