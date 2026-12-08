-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Words for the notice that a renewal payment did not go through.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('PAYMENT_FAILED_BANNER','ar','لم تتم عملية الدفع. حدّث بطاقتك للاحتفاظ بـ Pro.'),
('PAYMENT_FAILED_BANNER','en','Your payment didn''t go through. Update your card to keep Pro.'),
('PAYMENT_FAILED_BANNER','ko','결제가 처리되지 않았습니다. Pro를 유지하려면 카드를 업데이트하세요.'),
('PAYMENT_FAILED_BANNER','ru','Платёж не прошёл. Обновите карту, чтобы сохранить Pro.'),
('PAYMENT_FAILED_BANNER','zh','付款未成功。请更新银行卡以保留 Pro。'),
('PAYMENT_FAILED_LINK','ar','تحديث البطاقة على Whop'),
('PAYMENT_FAILED_LINK','en','Update card on Whop'),
('PAYMENT_FAILED_LINK','ko','Whop에서 카드 업데이트'),
('PAYMENT_FAILED_LINK','ru','Обновить карту на Whop'),
('PAYMENT_FAILED_LINK','zh','在 Whop 上更新银行卡')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('PAYMENT_FAILED_BANNER','ar','لم تتم عملية الدفع. حدّث بطاقتك للاحتفاظ بـ Pro.'),
('PAYMENT_FAILED_BANNER','en','Your payment didn''t go through. Update your card to keep Pro.'),
('PAYMENT_FAILED_BANNER','ko','결제가 처리되지 않았습니다. Pro를 유지하려면 카드를 업데이트하세요.'),
('PAYMENT_FAILED_BANNER','ru','Платёж не прошёл. Обновите карту, чтобы сохранить Pro.'),
('PAYMENT_FAILED_BANNER','zh','付款未成功。请更新银行卡以保留 Pro。'),
('PAYMENT_FAILED_LINK','ar','تحديث البطاقة على Whop'),
('PAYMENT_FAILED_LINK','en','Update card on Whop'),
('PAYMENT_FAILED_LINK','ko','Whop에서 카드 업데이트'),
('PAYMENT_FAILED_LINK','ru','Обновить карту на Whop'),
('PAYMENT_FAILED_LINK','zh','在 Whop 上更新银行卡')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
