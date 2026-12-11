-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- AI read integrity (PM 2026-12-10, #1651 item 6): an old read says how far the price has moved since it was asked for.
-- New key: ARENA_READ_PRICE_MOVED.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ARENA_READ_PRICE_MOVED','ar','تحرك السعر بنسبة {pct}% منذ هذه القراءة.'),
('ARENA_READ_PRICE_MOVED','en','Price has moved {pct}% since this read.'),
('ARENA_READ_PRICE_MOVED','ko','이 분석 이후 가격이 {pct}% 움직였습니다.'),
('ARENA_READ_PRICE_MOVED','ru','С момента этого разбора цена изменилась на {pct}%.'),
('ARENA_READ_PRICE_MOVED','zh','自此分析以来，价格已变动 {pct}%。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ARENA_READ_PRICE_MOVED','ar','تحرك السعر بنسبة {pct}% منذ هذه القراءة.'),
('ARENA_READ_PRICE_MOVED','en','Price has moved {pct}% since this read.'),
('ARENA_READ_PRICE_MOVED','ko','이 분석 이후 가격이 {pct}% 움직였습니다.'),
('ARENA_READ_PRICE_MOVED','ru','С момента этого разбора цена изменилась на {pct}%.'),
('ARENA_READ_PRICE_MOVED','zh','自此分析以来，价格已变动 {pct}%。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
