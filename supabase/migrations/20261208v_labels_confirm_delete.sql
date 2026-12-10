-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Our own confirmation for deleting a trade or a hypothesis (no more browser box).

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('CONFIRM_CANNOT_UNDO','ar','لا يمكن التراجع عن هذا.'),
('CONFIRM_CANNOT_UNDO','en','This cannot be undone.'),
('CONFIRM_CANNOT_UNDO','ko','이 작업은 되돌릴 수 없습니다.'),
('CONFIRM_CANNOT_UNDO','ru','Это нельзя отменить.'),
('CONFIRM_CANNOT_UNDO','zh','此操作无法撤销。'),
('CONFIRM_KEEP_BUTTON','ar','إبقاء'),
('CONFIRM_KEEP_BUTTON','en','Keep'),
('CONFIRM_KEEP_BUTTON','ko','유지'),
('CONFIRM_KEEP_BUTTON','ru','Оставить'),
('CONFIRM_KEEP_BUTTON','zh','保留'),
('CONFIRM_DELETE_BUTTON','ar','حذف'),
('CONFIRM_DELETE_BUTTON','en','Delete'),
('CONFIRM_DELETE_BUTTON','ko','삭제'),
('CONFIRM_DELETE_BUTTON','ru','Удалить'),
('CONFIRM_DELETE_BUTTON','zh','删除'),
('TRADE_JOURNAL_CONFIRM_DELETE_TRADE_BODY','ar','تتم إزالتها من يومياتك وإحصاءاتك.'),
('TRADE_JOURNAL_CONFIRM_DELETE_TRADE_BODY','en','It is removed from your journal and your stats.'),
('TRADE_JOURNAL_CONFIRM_DELETE_TRADE_BODY','ko','일지와 통계에서 제거됩니다.'),
('TRADE_JOURNAL_CONFIRM_DELETE_TRADE_BODY','ru','Она будет удалена из журнала и статистики.'),
('TRADE_JOURNAL_CONFIRM_DELETE_TRADE_BODY','zh','它将从您的日志和统计中移除。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('CONFIRM_CANNOT_UNDO','ar','لا يمكن التراجع عن هذا.'),
('CONFIRM_CANNOT_UNDO','en','This cannot be undone.'),
('CONFIRM_CANNOT_UNDO','ko','이 작업은 되돌릴 수 없습니다.'),
('CONFIRM_CANNOT_UNDO','ru','Это нельзя отменить.'),
('CONFIRM_CANNOT_UNDO','zh','此操作无法撤销。'),
('CONFIRM_KEEP_BUTTON','ar','إبقاء'),
('CONFIRM_KEEP_BUTTON','en','Keep'),
('CONFIRM_KEEP_BUTTON','ko','유지'),
('CONFIRM_KEEP_BUTTON','ru','Оставить'),
('CONFIRM_KEEP_BUTTON','zh','保留'),
('CONFIRM_DELETE_BUTTON','ar','حذف'),
('CONFIRM_DELETE_BUTTON','en','Delete'),
('CONFIRM_DELETE_BUTTON','ko','삭제'),
('CONFIRM_DELETE_BUTTON','ru','Удалить'),
('CONFIRM_DELETE_BUTTON','zh','删除'),
('TRADE_JOURNAL_CONFIRM_DELETE_TRADE_BODY','ar','تتم إزالتها من يومياتك وإحصاءاتك.'),
('TRADE_JOURNAL_CONFIRM_DELETE_TRADE_BODY','en','It is removed from your journal and your stats.'),
('TRADE_JOURNAL_CONFIRM_DELETE_TRADE_BODY','ko','일지와 통계에서 제거됩니다.'),
('TRADE_JOURNAL_CONFIRM_DELETE_TRADE_BODY','ru','Она будет удалена из журнала и статистики.'),
('TRADE_JOURNAL_CONFIRM_DELETE_TRADE_BODY','zh','它将从您的日志和统计中移除。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
