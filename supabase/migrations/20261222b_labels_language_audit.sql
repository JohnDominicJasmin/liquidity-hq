-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- QA language audit of the live site, 2026-12-22 (#1185). The news strip's third badge word (new key NEWS_TICKER_BADGE_ALERT; the strip's BREAKING and NEWS badges now read the existing NEWS_TYPE_BADGE_BREAKING and NEWS_TYPE_BADGE_GENERAL, which already have rows). The Liq heatmap's "Estimated" tag: production had only the Korean row, so zh and ru showed English (and an en row is added so the table is whole). The Russian Arena page title in Russian word order, like the Korean one. ko/zh/ru/ar are AI-drafted and not read by a native speaker.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('NEWS_TICKER_BADGE_ALERT','en','Alert'),
('NEWS_TICKER_BADGE_ALERT','ko','알림'),
('NEWS_TICKER_BADGE_ALERT','zh','提醒'),
('NEWS_TICKER_BADGE_ALERT','ru','Оповещение'),
('NEWS_TICKER_BADGE_ALERT','ar','تنبيه'),
('LIQ_HEATMAP_ESTIMATED_TAG','en','Estimated'),
('LIQ_HEATMAP_ESTIMATED_TAG','ko','추정치'),
('LIQ_HEATMAP_ESTIMATED_TAG','zh','估算'),
('LIQ_HEATMAP_ESTIMATED_TAG','ru','Оценка'),
('LIQ_HEATMAP_ESTIMATED_TAG','ar','تقديري'),
('ARENA_PAGE_TITLE','ru','Арена LiquidityAI')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('NEWS_TICKER_BADGE_ALERT','en','Alert'),
('NEWS_TICKER_BADGE_ALERT','ko','알림'),
('NEWS_TICKER_BADGE_ALERT','zh','提醒'),
('NEWS_TICKER_BADGE_ALERT','ru','Оповещение'),
('NEWS_TICKER_BADGE_ALERT','ar','تنبيه'),
('LIQ_HEATMAP_ESTIMATED_TAG','en','Estimated'),
('LIQ_HEATMAP_ESTIMATED_TAG','ko','추정치'),
('LIQ_HEATMAP_ESTIMATED_TAG','zh','估算'),
('LIQ_HEATMAP_ESTIMATED_TAG','ru','Оценка'),
('LIQ_HEATMAP_ESTIMATED_TAG','ar','تقديري'),
('ARENA_PAGE_TITLE','ru','Арена LiquidityAI')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
