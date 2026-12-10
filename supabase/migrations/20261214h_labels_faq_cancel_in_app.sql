-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Payments group (PM 2026-12-10, release cut): the cancel answer that names the in-app button ships WITH the button. dev went back to production's text and dropped these rows from 20261210g, so they live here.
-- IF A MERGE WITH dev LEAVES THE ENGLISH DEFAULT OF THESE TWO KEYS ON THE OLD TEXT, labelMigrationsHeld goes red: restore the defaults from the en rows below.
-- Keys: FAQ_Q_CANCEL_PLAN_Q, FAQ_Q_CANCEL_PLAN_A. Idempotent upsert.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('FAQ_Q_CANCEL_PLAN_Q','ar','كيف ألغي خطتي؟'),
('FAQ_Q_CANCEL_PLAN_Q','en','How do I cancel my plan?'),
('FAQ_Q_CANCEL_PLAN_Q','ko','플랜을 어떻게 취소하나요?'),
('FAQ_Q_CANCEL_PLAN_Q','ru','Как отменить тариф?'),
('FAQ_Q_CANCEL_PLAN_Q','zh','如何取消我的方案？'),
('FAQ_Q_CANCEL_PLAN_A','ar','ألغِ من قسم الاشتراك في الإعدادات. تحتفظ بـ Pro حتى نهاية الفترة المدفوعة بالفعل، بلا استرداد جزئي ولا حاجة لأي إجراء آخر.'),
('FAQ_Q_CANCEL_PLAN_A','en','Cancel from the Subscription section of Settings. You keep Pro until the end of the period you already paid for - no partial refunds, nothing else to do.'),
('FAQ_Q_CANCEL_PLAN_A','ko','설정의 구독 섹션에서 취소하세요. 이미 결제한 기간이 끝날 때까지 Pro가 유지되며, 부분 환불은 없고 다른 조치는 필요 없습니다.'),
('FAQ_Q_CANCEL_PLAN_A','ru','Отмените подписку в разделе «Подписка» в Настройках. Pro сохранится до конца уже оплаченного периода; частичных возвратов нет, больше ничего делать не нужно.'),
('FAQ_Q_CANCEL_PLAN_A','zh','请在“设置”的订阅部分取消。已付费的周期结束前您仍可使用 Pro；不提供部分退款，也无需其他操作。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('FAQ_Q_CANCEL_PLAN_Q','ar','كيف ألغي خطتي؟'),
('FAQ_Q_CANCEL_PLAN_Q','en','How do I cancel my plan?'),
('FAQ_Q_CANCEL_PLAN_Q','ko','플랜을 어떻게 취소하나요?'),
('FAQ_Q_CANCEL_PLAN_Q','ru','Как отменить тариф?'),
('FAQ_Q_CANCEL_PLAN_Q','zh','如何取消我的方案？'),
('FAQ_Q_CANCEL_PLAN_A','ar','ألغِ من قسم الاشتراك في الإعدادات. تحتفظ بـ Pro حتى نهاية الفترة المدفوعة بالفعل، بلا استرداد جزئي ولا حاجة لأي إجراء آخر.'),
('FAQ_Q_CANCEL_PLAN_A','en','Cancel from the Subscription section of Settings. You keep Pro until the end of the period you already paid for - no partial refunds, nothing else to do.'),
('FAQ_Q_CANCEL_PLAN_A','ko','설정의 구독 섹션에서 취소하세요. 이미 결제한 기간이 끝날 때까지 Pro가 유지되며, 부분 환불은 없고 다른 조치는 필요 없습니다.'),
('FAQ_Q_CANCEL_PLAN_A','ru','Отмените подписку в разделе «Подписка» в Настройках. Pro сохранится до конца уже оплаченного периода; частичных возвратов нет, больше ничего делать не нужно.'),
('FAQ_Q_CANCEL_PLAN_A','zh','请在“设置”的订阅部分取消。已付费的周期结束前您仍可使用 Pro；不提供部分退款，也无需其他操作。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
