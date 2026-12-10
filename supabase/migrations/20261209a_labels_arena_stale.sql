-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Arena (#2962 142m): an out-of-date page reloads itself and runs the read; the out-of-date line is only a fallback after the page has reloaded itself once.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ARENA_READ_STALE_CLIENT','ar','يتوفر إصدار جديد. أعد تحميل هذه الصفحة لتشغيل القراءة.'),
('ARENA_READ_STALE_CLIENT','en','A new version is ready. Reload this page to run the read.'),
('ARENA_READ_STALE_CLIENT','ko','새 버전이 준비되었습니다. 이 페이지를 새로고침하여 분석을 실행하세요.'),
('ARENA_READ_STALE_CLIENT','ru','Доступна новая версия. Перезагрузите страницу, чтобы запустить анализ.'),
('ARENA_READ_STALE_CLIENT','zh','新版本已就绪。请重新加载此页面以运行分析。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ARENA_READ_STALE_CLIENT','ar','يتوفر إصدار جديد. أعد تحميل هذه الصفحة لتشغيل القراءة.'),
('ARENA_READ_STALE_CLIENT','en','A new version is ready. Reload this page to run the read.'),
('ARENA_READ_STALE_CLIENT','ko','새 버전이 준비되었습니다. 이 페이지를 새로고침하여 분석을 실행하세요.'),
('ARENA_READ_STALE_CLIENT','ru','Доступна новая версия. Перезагрузите страницу, чтобы запустить анализ.'),
('ARENA_READ_STALE_CLIENT','zh','新版本已就绪。请重新加载此页面以运行分析。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
