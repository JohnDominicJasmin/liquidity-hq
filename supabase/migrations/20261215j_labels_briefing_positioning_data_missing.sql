-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The Briefing's 'Most crowded positioning' says the data is not in yet instead of 'balanced' when no coin has enough inputs (data integrity). New key. Text only.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('BRIEFING_NO_SETUPS_DATA','ar','بيانات المراكز لم تصل بعد.'),
('BRIEFING_NO_SETUPS_DATA','en','Positioning data is not in yet.'),
('BRIEFING_NO_SETUPS_DATA','ko','포지셔닝 데이터가 아직 들어오지 않았습니다.'),
('BRIEFING_NO_SETUPS_DATA','ru','Данные о позициях ещё не поступили.'),
('BRIEFING_NO_SETUPS_DATA','zh','仓位数据尚未到达。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('BRIEFING_NO_SETUPS_DATA','ar','بيانات المراكز لم تصل بعد.'),
('BRIEFING_NO_SETUPS_DATA','en','Positioning data is not in yet.'),
('BRIEFING_NO_SETUPS_DATA','ko','포지셔닝 데이터가 아직 들어오지 않았습니다.'),
('BRIEFING_NO_SETUPS_DATA','ru','Данные о позициях ещё не поступили.'),
('BRIEFING_NO_SETUPS_DATA','zh','仓位数据尚未到达。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
