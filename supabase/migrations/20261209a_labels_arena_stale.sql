-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Arena: Run again on the "settings changed" line (rest group), and (#2962 142m) an out-of-date page reloads itself and runs the read; the out-of-date line is only a fallback after the page has reloaded itself once.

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
('ARENA_STALE_RUN_AGAIN','zh','重新运行'),
('ARENA_READ_STALE_CLIENT','ar','يتوفر إصدار جديد. أعد تحميل هذه الصفحة لتشغيل القراءة.'),
('ARENA_READ_STALE_CLIENT','en','A new version is ready. Reload this page to run the read.'),
('ARENA_READ_STALE_CLIENT','ko','새 버전이 준비되었습니다. 이 페이지를 새로고침하여 분석을 실행하세요.'),
('ARENA_READ_STALE_CLIENT','ru','Доступна новая версия. Перезагрузите страницу, чтобы запустить анализ.'),
('ARENA_READ_STALE_CLIENT','zh','新版本已就绪。请重新加载此页面以运行分析。')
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
('ARENA_STALE_RUN_AGAIN','zh','重新运行'),
('ARENA_READ_STALE_CLIENT','ar','يتوفر إصدار جديد. أعد تحميل هذه الصفحة لتشغيل القراءة.'),
('ARENA_READ_STALE_CLIENT','en','A new version is ready. Reload this page to run the read.'),
('ARENA_READ_STALE_CLIENT','ko','새 버전이 준비되었습니다. 이 페이지를 새로고침하여 분석을 실행하세요.'),
('ARENA_READ_STALE_CLIENT','ru','Доступна новая версия. Перезагрузите страницу, чтобы запустить анализ.'),
('ARENA_READ_STALE_CLIENT','zh','新版本已就绪。请重新加载此页面以运行分析。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
