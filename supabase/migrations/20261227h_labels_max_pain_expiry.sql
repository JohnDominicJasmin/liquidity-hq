-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Row 223: max pain names the expiry it is worked out for.
-- ar, en, ko, ru, zh; upserts only. md5 of each value:
--   GEX_TABLE_MAX_PAIN_LABEL_EXPIRY ar f33a619b54eea59f093ffb4604a3adde
--   GEX_TABLE_MAX_PAIN_LABEL_EXPIRY en c61b8abd7077c3d4357d47f577e0963e
--   GEX_TABLE_MAX_PAIN_LABEL_EXPIRY ko 2bef19e93b40c9c1db7e5eeb90c7e36d
--   GEX_TABLE_MAX_PAIN_LABEL_EXPIRY ru d5859c94dbb971b9bd9920c5466d0566
--   GEX_TABLE_MAX_PAIN_LABEL_EXPIRY zh 2d0daebb86eeb40390db0b001c14544f

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('GEX_TABLE_MAX_PAIN_LABEL_EXPIRY','ar','أقصى ألم {date}: ${price}'),
  ('GEX_TABLE_MAX_PAIN_LABEL_EXPIRY','en','Max pain {date}: ${price}'),
  ('GEX_TABLE_MAX_PAIN_LABEL_EXPIRY','ko','맥스 페인 {date}: ${price}'),
  ('GEX_TABLE_MAX_PAIN_LABEL_EXPIRY','ru','Макс. боль {date}: ${price}'),
  ('GEX_TABLE_MAX_PAIN_LABEL_EXPIRY','zh','最大痛点 {date}：${price}')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('GEX_TABLE_MAX_PAIN_LABEL_EXPIRY','ar','أقصى ألم {date}: ${price}'),
  ('GEX_TABLE_MAX_PAIN_LABEL_EXPIRY','en','Max pain {date}: ${price}'),
  ('GEX_TABLE_MAX_PAIN_LABEL_EXPIRY','ko','맥스 페인 {date}: ${price}'),
  ('GEX_TABLE_MAX_PAIN_LABEL_EXPIRY','ru','Макс. боль {date}: ${price}'),
  ('GEX_TABLE_MAX_PAIN_LABEL_EXPIRY','zh','最大痛点 {date}：${price}')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
