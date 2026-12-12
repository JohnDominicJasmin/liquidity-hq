-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Refund page, "How to Reach Us": names support@liquidity-hq.com and points to cancelling in Settings. SHIP WITH THE IN-APP CANCEL (#2959): it is not true before.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('REFUND_SECTION_CONTACT_BODY','ar','يمكنك إلغاء اشتراكك بنفسك من الإعدادات. للأسئلة المتعلقة بالفوترة أو الاشتباه بخطأ في الفوترة، راسل support@liquidity-hq.com. نهدف إلى الرد خلال يومي عمل.'),
('REFUND_SECTION_CONTACT_BODY','en','You can cancel your subscription yourself in Settings. For billing questions or a suspected billing error, email support@liquidity-hq.com. We aim to respond within 2 business days.'),
('REFUND_SECTION_CONTACT_BODY','ko','구독은 설정에서 직접 해지할 수 있습니다. 결제 관련 문의나 결제 오류가 의심되는 경우 support@liquidity-hq.com 으로 이메일을 보내 주세요. 영업일 기준 2일 이내에 답변드리는 것을 목표로 합니다.'),
('REFUND_SECTION_CONTACT_BODY','ru','Подписку можно отменить самостоятельно в настройках. По вопросам оплаты или при подозрении на ошибку в списании напишите на support@liquidity-hq.com. Мы стремимся ответить в течение 2 рабочих дней.'),
('REFUND_SECTION_CONTACT_BODY','zh','您可以在“设置”中自行取消订阅。如有账单问题或怀疑账单有误，请发送邮件至 support@liquidity-hq.com。我们力争在 2 个工作日内回复。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('REFUND_SECTION_CONTACT_BODY','ar','يمكنك إلغاء اشتراكك بنفسك من الإعدادات. للأسئلة المتعلقة بالفوترة أو الاشتباه بخطأ في الفوترة، راسل support@liquidity-hq.com. نهدف إلى الرد خلال يومي عمل.'),
('REFUND_SECTION_CONTACT_BODY','en','You can cancel your subscription yourself in Settings. For billing questions or a suspected billing error, email support@liquidity-hq.com. We aim to respond within 2 business days.'),
('REFUND_SECTION_CONTACT_BODY','ko','구독은 설정에서 직접 해지할 수 있습니다. 결제 관련 문의나 결제 오류가 의심되는 경우 support@liquidity-hq.com 으로 이메일을 보내 주세요. 영업일 기준 2일 이내에 답변드리는 것을 목표로 합니다.'),
('REFUND_SECTION_CONTACT_BODY','ru','Подписку можно отменить самостоятельно в настройках. По вопросам оплаты или при подозрении на ошибку в списании напишите на support@liquidity-hq.com. Мы стремимся ответить в течение 2 рабочих дней.'),
('REFUND_SECTION_CONTACT_BODY','zh','您可以在“设置”中自行取消订阅。如有账单问题或怀疑账单有误，请发送邮件至 support@liquidity-hq.com。我们力争在 2 个工作日内回复。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
