-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Account deletion refused because the paid plan could not be stopped: the sentence no longer asks the customer to try again. Apply after 20261208o.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ACCOUNT_DELETE_CANCEL_ERROR','ar','تعذّر إيقاف خطتك المدفوعة تلقائيًا، لذلك لم يُحذف حسابك. تم إبلاغنا وسنتولى الأمر.'),
('ACCOUNT_DELETE_CANCEL_ERROR','en','Your paid plan couldn''t be stopped automatically, so your account was not deleted. We''ve been told and will sort it out.'),
('ACCOUNT_DELETE_CANCEL_ERROR','ko','유료 요금제를 자동으로 중지하지 못해 계정이 삭제되지 않았습니다. 저희에게 알림이 전달되었으며 해결해 드리겠습니다.'),
('ACCOUNT_DELETE_CANCEL_ERROR','ru','Не удалось автоматически остановить платный тариф, поэтому аккаунт не удалён. Мы уже получили уведомление и всё уладим.'),
('ACCOUNT_DELETE_CANCEL_ERROR','zh','无法自动停止您的付费方案，因此您的账户未被删除。我们已收到通知，会为您处理。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ACCOUNT_DELETE_CANCEL_ERROR','ar','تعذّر إيقاف خطتك المدفوعة تلقائيًا، لذلك لم يُحذف حسابك. تم إبلاغنا وسنتولى الأمر.'),
('ACCOUNT_DELETE_CANCEL_ERROR','en','Your paid plan couldn''t be stopped automatically, so your account was not deleted. We''ve been told and will sort it out.'),
('ACCOUNT_DELETE_CANCEL_ERROR','ko','유료 요금제를 자동으로 중지하지 못해 계정이 삭제되지 않았습니다. 저희에게 알림이 전달되었으며 해결해 드리겠습니다.'),
('ACCOUNT_DELETE_CANCEL_ERROR','ru','Не удалось автоматически остановить платный тариф, поэтому аккаунт не удалён. Мы уже получили уведомление и всё уладим.'),
('ACCOUNT_DELETE_CANCEL_ERROR','zh','无法自动停止您的付费方案，因此您的账户未被删除。我们已收到通知，会为您处理。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
