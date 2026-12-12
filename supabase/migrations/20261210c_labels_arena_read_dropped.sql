-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Arena: a read lost to a dropped connection, in words (142qc1).

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ARENA_READ_DROPPED','ar','انقطع الاتصال قبل وصول القراءة. تحقق من اتصالك وحاول مرة أخرى.'),
('ARENA_READ_DROPPED','en','The connection dropped before the read arrived. Check your connection and try again.'),
('ARENA_READ_DROPPED','ko','분석이 도착하기 전에 연결이 끊겼습니다. 연결을 확인하고 다시 시도하세요.'),
('ARENA_READ_DROPPED','ru','Соединение прервалось до получения разбора. Проверьте связь и попробуйте снова.'),
('ARENA_READ_DROPPED','zh','分析结果送达前连接中断。请检查网络后重试。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ARENA_READ_DROPPED','ar','انقطع الاتصال قبل وصول القراءة. تحقق من اتصالك وحاول مرة أخرى.'),
('ARENA_READ_DROPPED','en','The connection dropped before the read arrived. Check your connection and try again.'),
('ARENA_READ_DROPPED','ko','분석이 도착하기 전에 연결이 끊겼습니다. 연결을 확인하고 다시 시도하세요.'),
('ARENA_READ_DROPPED','ru','Соединение прервалось до получения разбора. Проверьте связь и попробуйте снова.'),
('ARENA_READ_DROPPED','zh','分析结果送达前连接中断。请检查网络后重试。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
