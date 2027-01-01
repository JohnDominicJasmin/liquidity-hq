-- APPLIED: the PROD block on 2026-12-31 21:13 UTC (release v2027.01.01); the DEV block before it, 31 Dec 2026. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The switch-to-yearly dialog names the next yearly payment's date and says it adds a year to the paid time (PM). Upsert only.
-- New keys (no old value): SWITCH_YEARLY_NEXT_PAYMENT.
-- THE VALUES THESE ROWS REPLACE: none, the key is new.
-- md5 of each value:
--   SWITCH_YEARLY_NEXT_PAYMENT en 23eb9a708c15c308d71b44f5b274e6e6
--   SWITCH_YEARLY_NEXT_PAYMENT ko 6312b2977b754531cbd881b1e08e2ecb
--   SWITCH_YEARLY_NEXT_PAYMENT zh d16a7038fefd4402952916d87233392f
--   SWITCH_YEARLY_NEXT_PAYMENT ru c53f898c92f5850b2d6f3a7e93ad7f50

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('SWITCH_YEARLY_NEXT_PAYMENT','en','The next yearly payment is on {renewDate}. It adds a year to your paid time, so no days are lost.'),
  ('SWITCH_YEARLY_NEXT_PAYMENT','ko','다음 연간 결제일은 {renewDate}입니다. 결제된 기간에 1년이 더해지므로 날짜가 줄어들지 않습니다.'),
  ('SWITCH_YEARLY_NEXT_PAYMENT','zh','下一次年度付款在 {renewDate}。它会为您已付费的时间再加一年，因此不会损失任何天数。'),
  ('SWITCH_YEARLY_NEXT_PAYMENT','ru','Следующий годовой платёж {renewDate}. Он добавляет год к оплаченному времени, поэтому дни не теряются.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('SWITCH_YEARLY_NEXT_PAYMENT','en','The next yearly payment is on {renewDate}. It adds a year to your paid time, so no days are lost.'),
  ('SWITCH_YEARLY_NEXT_PAYMENT','ko','다음 연간 결제일은 {renewDate}입니다. 결제된 기간에 1년이 더해지므로 날짜가 줄어들지 않습니다.'),
  ('SWITCH_YEARLY_NEXT_PAYMENT','zh','下一次年度付款在 {renewDate}。它会为您已付费的时间再加一年，因此不会损失任何天数。'),
  ('SWITCH_YEARLY_NEXT_PAYMENT','ru','Следующий годовой платёж {renewDate}. Он добавляет год к оплаченному времени, поэтому дни не теряются.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
