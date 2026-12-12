-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Page 3 review (offline screen): it said Reconnect to resume live data feeds but not that the page reloads by itself. New line: This page reloads by itself when you're back. Text only.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('OFFLINE_PAGE_BODY_RELOADS','ar','ستُعاد تحميل هذه الصفحة تلقائيًا عند عودة الاتصال.'),
('OFFLINE_PAGE_BODY_RELOADS','en','This page reloads by itself when you''re back.'),
('OFFLINE_PAGE_BODY_RELOADS','ko','다시 연결되면 이 페이지가 자동으로 새로고침됩니다.'),
('OFFLINE_PAGE_BODY_RELOADS','ru','Страница обновится сама, когда связь вернётся.'),
('OFFLINE_PAGE_BODY_RELOADS','zh','网络恢复后，此页面会自动重新加载。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('OFFLINE_PAGE_BODY_RELOADS','ar','ستُعاد تحميل هذه الصفحة تلقائيًا عند عودة الاتصال.'),
('OFFLINE_PAGE_BODY_RELOADS','en','This page reloads by itself when you''re back.'),
('OFFLINE_PAGE_BODY_RELOADS','ko','다시 연결되면 이 페이지가 자동으로 새로고침됩니다.'),
('OFFLINE_PAGE_BODY_RELOADS','ru','Страница обновится сама, когда связь вернётся.'),
('OFFLINE_PAGE_BODY_RELOADS','zh','网络恢复后，此页面会自动重新加载。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
