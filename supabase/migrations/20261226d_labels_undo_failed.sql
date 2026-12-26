-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- An Undo of a price alert or Research evidence that could not put it back says so.
-- en, ko, zh, ru, ar; upserts only. md5 of each value:
--   UNDO_FAILED en ef2342b972f2030b0b6985356d36609f
--   UNDO_FAILED ko aaa41ed65a33603a0792c1e3c4fe9e41
--   UNDO_FAILED zh 793bd08f6c4c5b62535799b7c045114a
--   UNDO_FAILED ru 2ed47699bdbbbfc4e057844aae2d0ffb
--   UNDO_FAILED ar 01a28b8256075087895467e67da21c90

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('UNDO_FAILED','en','Could not undo. It stays removed.'),
  ('UNDO_FAILED','ko','실행 취소에 실패했습니다. 제거된 상태로 남습니다.'),
  ('UNDO_FAILED','zh','无法撤销，仍保持移除。'),
  ('UNDO_FAILED','ru','Не удалось отменить. Запись остаётся убранной.'),
  ('UNDO_FAILED','ar','تعذّر التراجع، ويبقى مُزالًا.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('UNDO_FAILED','en','Could not undo. It stays removed.'),
  ('UNDO_FAILED','ko','실행 취소에 실패했습니다. 제거된 상태로 남습니다.'),
  ('UNDO_FAILED','zh','无法撤销，仍保持移除。'),
  ('UNDO_FAILED','ru','Не удалось отменить. Запись остаётся убранной.'),
  ('UNDO_FAILED','ar','تعذّر التراجع، ويبقى مُزالًا.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
