-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Row 223: max pain names the expiry it is worked out for. #1185 box 11: the news sources-down status is short enough to fit at 390.
-- ar, en, ko, ru, zh; upserts only. md5 of each value:
--   GEX_TABLE_MAX_PAIN_LABEL_EXPIRY ar f33a619b54eea59f093ffb4604a3adde
--   GEX_TABLE_MAX_PAIN_LABEL_EXPIRY en c61b8abd7077c3d4357d47f577e0963e
--   GEX_TABLE_MAX_PAIN_LABEL_EXPIRY ko 2bef19e93b40c9c1db7e5eeb90c7e36d
--   GEX_TABLE_MAX_PAIN_LABEL_EXPIRY ru d5859c94dbb971b9bd9920c5466d0566
--   GEX_TABLE_MAX_PAIN_LABEL_EXPIRY zh 2d0daebb86eeb40390db0b001c14544f
--   NEWS_SOURCES_DOWN ar 37a538e13284c5bcb54e6e5eb397a998
--   NEWS_SOURCES_DOWN en 763c890206c88d7f852302a86bed0da5
--   NEWS_SOURCES_DOWN ko a0e1080dc7a4c3fc425a67c919a78ef8
--   NEWS_SOURCES_DOWN ru 3cae3347232a5ca1a8b44683fe9f94fa
--   NEWS_SOURCES_DOWN zh 15fe1cd053d90c3fb51cd0c238185108

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('GEX_TABLE_MAX_PAIN_LABEL_EXPIRY','ar','أقصى ألم {date}: ${price}'),
  ('GEX_TABLE_MAX_PAIN_LABEL_EXPIRY','en','Max pain {date}: ${price}'),
  ('GEX_TABLE_MAX_PAIN_LABEL_EXPIRY','ko','맥스 페인 {date}: ${price}'),
  ('GEX_TABLE_MAX_PAIN_LABEL_EXPIRY','ru','Макс. боль {date}: ${price}'),
  ('GEX_TABLE_MAX_PAIN_LABEL_EXPIRY','zh','最大痛点 {date}：${price}'),
  ('NEWS_SOURCES_DOWN','ar','{n} من {m} مصادر لا تستجيب'),
  ('NEWS_SOURCES_DOWN','en','{n} of {m} sources down'),
  ('NEWS_SOURCES_DOWN','ko','소스 {m}개 중 {n}개 응답 없음'),
  ('NEWS_SOURCES_DOWN','ru','Не отвечают: {n} из {m}'),
  ('NEWS_SOURCES_DOWN','zh','{m} 个来源中 {n} 个无响应')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('GEX_TABLE_MAX_PAIN_LABEL_EXPIRY','ar','أقصى ألم {date}: ${price}'),
  ('GEX_TABLE_MAX_PAIN_LABEL_EXPIRY','en','Max pain {date}: ${price}'),
  ('GEX_TABLE_MAX_PAIN_LABEL_EXPIRY','ko','맥스 페인 {date}: ${price}'),
  ('GEX_TABLE_MAX_PAIN_LABEL_EXPIRY','ru','Макс. боль {date}: ${price}'),
  ('GEX_TABLE_MAX_PAIN_LABEL_EXPIRY','zh','最大痛点 {date}：${price}'),
  ('NEWS_SOURCES_DOWN','ar','{n} من {m} مصادر لا تستجيب'),
  ('NEWS_SOURCES_DOWN','en','{n} of {m} sources down'),
  ('NEWS_SOURCES_DOWN','ko','소스 {m}개 중 {n}개 응답 없음'),
  ('NEWS_SOURCES_DOWN','ru','Не отвечают: {n} из {m}'),
  ('NEWS_SOURCES_DOWN','zh','{m} 个来源中 {n} 个无响应')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
