-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- A payment that arrived but has not unlocked Pro after the wait: the page says it is taking longer, that the payment is safe, and offers Contact support in the app (first-hour bug hunt #5, PM 2026-12-11). 2 keys x 5 languages. Replaces the plain-text email line for the returned-from-checkout banner.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('UPGRADE_PURCHASE_PENDING_LATE2','ar','الأمر يستغرق وقتًا أطول من المعتاد. وصل دفعك وهو في أمان، فلا حاجة للدفع مرة أخرى. تواصل مع الدعم وسنفعّل Pro.'),
('UPGRADE_PURCHASE_PENDING_LATE2','en','It is taking longer than usual. Your payment arrived and is safe, so there is no need to pay again. Contact support and we will switch Pro on.'),
('UPGRADE_PURCHASE_PENDING_LATE2','ko','평소보다 오래 걸리고 있습니다. 결제는 정상적으로 도착했으니 다시 결제하지 않으셔도 됩니다. 지원팀에 문의해 주시면 Pro를 켜 드리겠습니다.'),
('UPGRADE_PURCHASE_PENDING_LATE2','ru','Это занимает больше времени, чем обычно. Ваш платёж получен и в безопасности, повторно платить не нужно. Свяжитесь с поддержкой, и мы включим Pro.'),
('UPGRADE_PURCHASE_PENDING_LATE2','zh','比平时花的时间更长。您的付款已到账且安全，无需再次付款。请联系客服，我们会为您开通 Pro。'),
('UPGRADE_PURCHASE_CONTACT_LINK','ar','تواصل مع الدعم'),
('UPGRADE_PURCHASE_CONTACT_LINK','en','Contact support'),
('UPGRADE_PURCHASE_CONTACT_LINK','ko','지원팀에 문의'),
('UPGRADE_PURCHASE_CONTACT_LINK','ru','Связаться с поддержкой'),
('UPGRADE_PURCHASE_CONTACT_LINK','zh','联系客服')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('UPGRADE_PURCHASE_PENDING_LATE2','ar','الأمر يستغرق وقتًا أطول من المعتاد. وصل دفعك وهو في أمان، فلا حاجة للدفع مرة أخرى. تواصل مع الدعم وسنفعّل Pro.'),
('UPGRADE_PURCHASE_PENDING_LATE2','en','It is taking longer than usual. Your payment arrived and is safe, so there is no need to pay again. Contact support and we will switch Pro on.'),
('UPGRADE_PURCHASE_PENDING_LATE2','ko','평소보다 오래 걸리고 있습니다. 결제는 정상적으로 도착했으니 다시 결제하지 않으셔도 됩니다. 지원팀에 문의해 주시면 Pro를 켜 드리겠습니다.'),
('UPGRADE_PURCHASE_PENDING_LATE2','ru','Это занимает больше времени, чем обычно. Ваш платёж получен и в безопасности, повторно платить не нужно. Свяжитесь с поддержкой, и мы включим Pro.'),
('UPGRADE_PURCHASE_PENDING_LATE2','zh','比平时花的时间更长。您的付款已到账且安全，无需再次付款。请联系客服，我们会为您开通 Pro。'),
('UPGRADE_PURCHASE_CONTACT_LINK','ar','تواصل مع الدعم'),
('UPGRADE_PURCHASE_CONTACT_LINK','en','Contact support'),
('UPGRADE_PURCHASE_CONTACT_LINK','ko','지원팀에 문의'),
('UPGRADE_PURCHASE_CONTACT_LINK','ru','Связаться с поддержкой'),
('UPGRADE_PURCHASE_CONTACT_LINK','zh','联系客服')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
