-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Words for the notice that a renewal payment did not go through.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('PAYMENT_FAILED_BANNER','ar','فشل الدفع. حدّث بطاقتك للإبقاء على Pro.'),
('PAYMENT_FAILED_BANNER','en','Payment failed. Update your card to keep Pro.'),
('PAYMENT_FAILED_BANNER','ko','결제에 실패했습니다. Pro를 유지하려면 카드를 업데이트하세요.'),
('PAYMENT_FAILED_BANNER','ru','Платёж не прошёл. Обновите карту, чтобы сохранить Pro.'),
('PAYMENT_FAILED_BANNER','zh','付款失败。请更新您的银行卡以继续使用 Pro。'),
('PAYMENT_FAILED_LINK','ar','تحديث البطاقة'),
('PAYMENT_FAILED_LINK','en','Update card'),
('PAYMENT_FAILED_LINK','ko','카드 업데이트'),
('PAYMENT_FAILED_LINK','ru','Обновить карту'),
('PAYMENT_FAILED_LINK','zh','更新银行卡'),
('PAYMENT_FAILED_LINK_LABEL','ar','تحديث البطاقة (يفتح صفحة فواتير Whop في علامة تبويب جديدة)'),
('PAYMENT_FAILED_LINK_LABEL','en','Update card (opens Whop billing in a new tab)'),
('PAYMENT_FAILED_LINK_LABEL','ko','카드 업데이트 (Whop 결제 페이지가 새 탭에서 열립니다)'),
('PAYMENT_FAILED_LINK_LABEL','ru','Обновить карту (страница оплаты Whop откроется в новой вкладке)'),
('PAYMENT_FAILED_LINK_LABEL','zh','更新银行卡（在新标签页打开 Whop 账单页）')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('PAYMENT_FAILED_BANNER','ar','فشل الدفع. حدّث بطاقتك للإبقاء على Pro.'),
('PAYMENT_FAILED_BANNER','en','Payment failed. Update your card to keep Pro.'),
('PAYMENT_FAILED_BANNER','ko','결제에 실패했습니다. Pro를 유지하려면 카드를 업데이트하세요.'),
('PAYMENT_FAILED_BANNER','ru','Платёж не прошёл. Обновите карту, чтобы сохранить Pro.'),
('PAYMENT_FAILED_BANNER','zh','付款失败。请更新您的银行卡以继续使用 Pro。'),
('PAYMENT_FAILED_LINK','ar','تحديث البطاقة'),
('PAYMENT_FAILED_LINK','en','Update card'),
('PAYMENT_FAILED_LINK','ko','카드 업데이트'),
('PAYMENT_FAILED_LINK','ru','Обновить карту'),
('PAYMENT_FAILED_LINK','zh','更新银行卡'),
('PAYMENT_FAILED_LINK_LABEL','ar','تحديث البطاقة (يفتح صفحة فواتير Whop في علامة تبويب جديدة)'),
('PAYMENT_FAILED_LINK_LABEL','en','Update card (opens Whop billing in a new tab)'),
('PAYMENT_FAILED_LINK_LABEL','ko','카드 업데이트 (Whop 결제 페이지가 새 탭에서 열립니다)'),
('PAYMENT_FAILED_LINK_LABEL','ru','Обновить карту (страница оплаты Whop откроется в новой вкладке)'),
('PAYMENT_FAILED_LINK_LABEL','zh','更新银行卡（在新标签页打开 Whop 账单页）')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
