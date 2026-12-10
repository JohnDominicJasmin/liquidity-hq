-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Arena (#2962 142n): a Run again button on the "settings changed since this read" line. The line no longer says to run again by hand. Keys: ARENA_STALE_SETTINGS_NOTICE (reworded), ARENA_STALE_RUN_AGAIN (new). Idempotent upsert.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ARENA_STALE_SETTINGS_NOTICE','ar','تغيرت الإعدادات منذ هذه القراءة.'),
('ARENA_STALE_SETTINGS_NOTICE','en','Settings changed since this read.'),
('ARENA_STALE_SETTINGS_NOTICE','ko','이 분석 이후 설정이 바뀌었습니다.'),
('ARENA_STALE_SETTINGS_NOTICE','ru','С момента этого анализа настройки изменились.'),
('ARENA_STALE_SETTINGS_NOTICE','zh','自本次分析以来设置已更改。'),
('ARENA_STALE_RUN_AGAIN','ar','شغّل مرة أخرى'),
('ARENA_STALE_RUN_AGAIN','en','Run again'),
('ARENA_STALE_RUN_AGAIN','ko','다시 실행'),
('ARENA_STALE_RUN_AGAIN','ru','Запустить снова'),
('ARENA_STALE_RUN_AGAIN','zh','重新运行')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ARENA_STALE_SETTINGS_NOTICE','ar','تغيرت الإعدادات منذ هذه القراءة.'),
('ARENA_STALE_SETTINGS_NOTICE','en','Settings changed since this read.'),
('ARENA_STALE_SETTINGS_NOTICE','ko','이 분석 이후 설정이 바뀌었습니다.'),
('ARENA_STALE_SETTINGS_NOTICE','ru','С момента этого анализа настройки изменились.'),
('ARENA_STALE_SETTINGS_NOTICE','zh','自本次分析以来设置已更改。'),
('ARENA_STALE_RUN_AGAIN','ar','شغّل مرة أخرى'),
('ARENA_STALE_RUN_AGAIN','en','Run again'),
('ARENA_STALE_RUN_AGAIN','ko','다시 실행'),
('ARENA_STALE_RUN_AGAIN','ru','Запустить снова'),
('ARENA_STALE_RUN_AGAIN','zh','重新运行')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
