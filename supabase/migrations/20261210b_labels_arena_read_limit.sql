-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Arena: out of reads, in the reader's language (142da).

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ARENA_READ_LIMIT','ar','استخدمت قراءات اليوم من هذا النوع. تتجدد في {time}.'),
('ARENA_READ_LIMIT','en','You have used today''s reads of this kind. They reset at {time}.'),
('ARENA_READ_LIMIT','ko','오늘 이 종류의 분석을 모두 사용했습니다. {time}에 초기화됩니다.'),
('ARENA_READ_LIMIT','ru','Сегодняшние разборы этого типа израсходованы. Обновятся в {time}.'),
('ARENA_READ_LIMIT','zh','今天这类分析次数已用完，将于 {time} 重置。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ARENA_READ_LIMIT','ar','استخدمت قراءات اليوم من هذا النوع. تتجدد في {time}.'),
('ARENA_READ_LIMIT','en','You have used today''s reads of this kind. They reset at {time}.'),
('ARENA_READ_LIMIT','ko','오늘 이 종류의 분석을 모두 사용했습니다. {time}에 초기화됩니다.'),
('ARENA_READ_LIMIT','ru','Сегодняшние разборы этого типа израсходованы. Обновятся в {time}.'),
('ARENA_READ_LIMIT','zh','今天这类分析次数已用完，将于 {time} 重置。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
