-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- #2962 142ce: the alert note box stops at 200 characters; '{n} left' appears under it from 150 characters. New key. NEXT BATCH (PM 12-16), not the 2026-12 release.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ALERTS_NOTE_CHARS_LEFT','ar','المتبقي {n}'),
('ALERTS_NOTE_CHARS_LEFT','en','{n} left'),
('ALERTS_NOTE_CHARS_LEFT','ko','{n}자 남음'),
('ALERTS_NOTE_CHARS_LEFT','ru','Осталось {n}'),
('ALERTS_NOTE_CHARS_LEFT','zh','还可输入 {n} 字')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ALERTS_NOTE_CHARS_LEFT','ar','المتبقي {n}'),
('ALERTS_NOTE_CHARS_LEFT','en','{n} left'),
('ALERTS_NOTE_CHARS_LEFT','ko','{n}자 남음'),
('ALERTS_NOTE_CHARS_LEFT','ru','Осталось {n}'),
('ALERTS_NOTE_CHARS_LEFT','zh','还可输入 {n} 字')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
