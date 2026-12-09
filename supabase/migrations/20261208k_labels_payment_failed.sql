-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Words for the notice that a renewal payment did not go through.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('PAYMENT_FAILED_BANNER','ar','فشل الدفع.'),
('PAYMENT_FAILED_BANNER','en','Payment failed.'),
('PAYMENT_FAILED_BANNER','ko','결제에 실패했습니다.'),
('PAYMENT_FAILED_BANNER','ru','Платёж не прошёл.'),
('PAYMENT_FAILED_BANNER','zh','付款失败。'),
('PAYMENT_FAILED_LINK','ar','تحديث البطاقة'),
('PAYMENT_FAILED_LINK','en','Update card'),
('PAYMENT_FAILED_LINK','ko','카드 업데이트'),
('PAYMENT_FAILED_LINK','ru','Обновить карту'),
('PAYMENT_FAILED_LINK','zh','更新银行卡')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('PAYMENT_FAILED_BANNER','ar','فشل الدفع.'),
('PAYMENT_FAILED_BANNER','en','Payment failed.'),
('PAYMENT_FAILED_BANNER','ko','결제에 실패했습니다.'),
('PAYMENT_FAILED_BANNER','ru','Платёж не прошёл.'),
('PAYMENT_FAILED_BANNER','zh','付款失败。'),
('PAYMENT_FAILED_LINK','ar','تحديث البطاقة'),
('PAYMENT_FAILED_LINK','en','Update card'),
('PAYMENT_FAILED_LINK','ko','카드 업데이트'),
('PAYMENT_FAILED_LINK','ru','Обновить карту'),
('PAYMENT_FAILED_LINK','zh','更新银行卡')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
