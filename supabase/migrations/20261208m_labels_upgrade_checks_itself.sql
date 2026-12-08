-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The Upgrade page checks for the payment itself: one line changed (no more "refresh this page"), one added for a payment that is slow.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('UPGRADE_PURCHASE_PENDING','ar','نتحقق من دفعتك. يتم تفعيل Pro تلقائيًا، عادةً خلال بضع دقائق.'),
('UPGRADE_PURCHASE_PENDING','en','Checking for your payment. Pro switches on by itself, usually within a few minutes.'),
('UPGRADE_PURCHASE_PENDING','ko','결제를 확인하는 중입니다. Pro는 보통 몇 분 안에 자동으로 켜집니다.'),
('UPGRADE_PURCHASE_PENDING','ru','Проверяем ваш платёж. Pro включится сам, обычно в течение нескольких минут.'),
('UPGRADE_PURCHASE_PENDING','zh','正在确认您的付款。Pro 会自动开通，通常几分钟内完成。'),
('UPGRADE_PURCHASE_PENDING_LATE','ar','يستغرق الأمر وقتًا أطول من المعتاد. إذا دفعت ببريد إلكتروني مختلف عن بريد هذا الحساب، فراسل support@liquidity-hq.com وسنطابق الدفعة.'),
('UPGRADE_PURCHASE_PENDING_LATE','en','It is taking longer than usual. If you paid with a different email address than this account''s, email support@liquidity-hq.com and we will match it.'),
('UPGRADE_PURCHASE_PENDING_LATE','ko','평소보다 오래 걸리고 있습니다. 이 계정과 다른 이메일로 결제했다면 support@liquidity-hq.com 으로 문의해 주세요. 확인해서 연결해 드리겠습니다.'),
('UPGRADE_PURCHASE_PENDING_LATE','ru','Это занимает больше времени, чем обычно. Если вы платили с другого адреса, чем у этого аккаунта, напишите на support@liquidity-hq.com, и мы сопоставим платёж.'),
('UPGRADE_PURCHASE_PENDING_LATE','zh','耗时比平时更长。如果您付款时使用的邮箱与此账户不同，请发邮件至 support@liquidity-hq.com，我们会为您匹配。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('UPGRADE_PURCHASE_PENDING','ar','نتحقق من دفعتك. يتم تفعيل Pro تلقائيًا، عادةً خلال بضع دقائق.'),
('UPGRADE_PURCHASE_PENDING','en','Checking for your payment. Pro switches on by itself, usually within a few minutes.'),
('UPGRADE_PURCHASE_PENDING','ko','결제를 확인하는 중입니다. Pro는 보통 몇 분 안에 자동으로 켜집니다.'),
('UPGRADE_PURCHASE_PENDING','ru','Проверяем ваш платёж. Pro включится сам, обычно в течение нескольких минут.'),
('UPGRADE_PURCHASE_PENDING','zh','正在确认您的付款。Pro 会自动开通，通常几分钟内完成。'),
('UPGRADE_PURCHASE_PENDING_LATE','ar','يستغرق الأمر وقتًا أطول من المعتاد. إذا دفعت ببريد إلكتروني مختلف عن بريد هذا الحساب، فراسل support@liquidity-hq.com وسنطابق الدفعة.'),
('UPGRADE_PURCHASE_PENDING_LATE','en','It is taking longer than usual. If you paid with a different email address than this account''s, email support@liquidity-hq.com and we will match it.'),
('UPGRADE_PURCHASE_PENDING_LATE','ko','평소보다 오래 걸리고 있습니다. 이 계정과 다른 이메일로 결제했다면 support@liquidity-hq.com 으로 문의해 주세요. 확인해서 연결해 드리겠습니다.'),
('UPGRADE_PURCHASE_PENDING_LATE','ru','Это занимает больше времени, чем обычно. Если вы платили с другого адреса, чем у этого аккаунта, напишите на support@liquidity-hq.com, и мы сопоставим платёж.'),
('UPGRADE_PURCHASE_PENDING_LATE','zh','耗时比平时更长。如果您付款时使用的邮箱与此账户不同，请发邮件至 support@liquidity-hq.com，我们会为您匹配。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
