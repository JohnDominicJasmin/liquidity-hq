-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The Undo line after a delete.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('UNDO_DELETED','ar','تم الحذف.'),
('UNDO_DELETED','en','Deleted.'),
('UNDO_DELETED','ko','삭제되었습니다.'),
('UNDO_DELETED','ru','Удалено.'),
('UNDO_DELETED','zh','已删除。'),
('UNDO_BUTTON','ar','تراجع'),
('UNDO_BUTTON','en','Undo'),
('UNDO_BUTTON','ko','실행 취소'),
('UNDO_BUTTON','ru','Отменить'),
('UNDO_BUTTON','zh','撤销')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('UNDO_DELETED','ar','تم الحذف.'),
('UNDO_DELETED','en','Deleted.'),
('UNDO_DELETED','ko','삭제되었습니다.'),
('UNDO_DELETED','ru','Удалено.'),
('UNDO_DELETED','zh','已删除。'),
('UNDO_BUTTON','ar','تراجع'),
('UNDO_BUTTON','en','Undo'),
('UNDO_BUTTON','ko','실행 취소'),
('UNDO_BUTTON','ru','Отменить'),
('UNDO_BUTTON','zh','撤销')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
