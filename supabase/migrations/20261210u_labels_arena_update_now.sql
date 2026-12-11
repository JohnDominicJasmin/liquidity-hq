-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- 142ha: NEW KEY (a held row of ARENA_READ_STALE_CLIENT, 20261209a, cannot change shipped text, so the new wording is a new key and the old key keeps its held text): the Arena line for a page older than the server no longer asks the customer to reload: it says a newer version is ready, with an Update now button.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ARENA_READ_STALE_CLIENT2','ar','يتوفر إصدار أحدث.'),
('ARENA_READ_STALE_CLIENT2','en','A newer version is ready.'),
('ARENA_READ_STALE_CLIENT2','ko','새 버전이 준비되었습니다.'),
('ARENA_READ_STALE_CLIENT2','ru','Доступна новая версия.'),
('ARENA_READ_STALE_CLIENT2','zh','新版本已就绪。'),
('ARENA_UPDATE_NOW','ar','حدّث الآن'),
('ARENA_UPDATE_NOW','en','Update now'),
('ARENA_UPDATE_NOW','ko','지금 업데이트'),
('ARENA_UPDATE_NOW','ru','Обновить сейчас'),
('ARENA_UPDATE_NOW','zh','立即更新')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ARENA_READ_STALE_CLIENT2','ar','يتوفر إصدار أحدث.'),
('ARENA_READ_STALE_CLIENT2','en','A newer version is ready.'),
('ARENA_READ_STALE_CLIENT2','ko','새 버전이 준비되었습니다.'),
('ARENA_READ_STALE_CLIENT2','ru','Доступна новая версия.'),
('ARENA_READ_STALE_CLIENT2','zh','新版本已就绪。'),
('ARENA_UPDATE_NOW','ar','حدّث الآن'),
('ARENA_UPDATE_NOW','en','Update now'),
('ARENA_UPDATE_NOW','ko','지금 업데이트'),
('ARENA_UPDATE_NOW','ru','Обновить сейчас'),
('ARENA_UPDATE_NOW','zh','立即更新')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
