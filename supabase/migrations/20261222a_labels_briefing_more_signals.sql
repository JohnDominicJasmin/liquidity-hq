-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The Briefing's overflow line no longer names the scanner (live-site audit 2026-12-22, #1185): '+N more coins with signals'. A new key, because the old one's rows say 'Full scanner'. 1 key x 5 languages. ko/zh/ru/ar are AI-drafted and not read by a native speaker.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('BRIEFING_MORE_SIGNALS3','en','+{count} more coins with signals'),
('BRIEFING_MORE_SIGNALS3','ko','+{count}개 코인에서 추가 시그널 발생'),
('BRIEFING_MORE_SIGNALS3','zh','另有{count}个币种触发信号'),
('BRIEFING_MORE_SIGNALS3','ru','+{count} монет с сигналами'),
('BRIEFING_MORE_SIGNALS3','ar','+{count} عملة أخرى بإشارات')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('BRIEFING_MORE_SIGNALS3','en','+{count} more coins with signals'),
('BRIEFING_MORE_SIGNALS3','ko','+{count}개 코인에서 추가 시그널 발생'),
('BRIEFING_MORE_SIGNALS3','zh','另有{count}个币种触发信号'),
('BRIEFING_MORE_SIGNALS3','ru','+{count} монет с сигналами'),
('BRIEFING_MORE_SIGNALS3','ar','+{count} عملة أخرى بإشارات')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
