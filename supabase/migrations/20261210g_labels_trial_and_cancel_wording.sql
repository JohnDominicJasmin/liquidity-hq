-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- FAQ, Refund and Help agree on the trial (the daily AI limits are the Free ones), and the FAQ says where to cancel (142qd3, 142qd4).

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('FAQ_Q_FREE_TRIAL_A','ar','نعم. يحصل كل حساب جديد تلقائيًا على 14 يومًا من ميزات Pro دون بطاقة: الأطر الزمنية الأسرع، ودرجة التقاء المؤشرات، وبيانات السلسلة والاقتصاد الكلي، وتنبيهات Telegram وتنبيهات الأسعار وأدوات الذكاء الاصطناعي لمرة واحدة. حدود Quick وDeep والدردشة والملخصات اليومية هي نفسها في الخطة المجانية. عند انتهاء التجربة يُنقل حسابك إلى الخطة المجانية ما لم تقم بالترقية.'),
('FAQ_Q_FREE_TRIAL_A','en','Yes. Every new account gets 14 days of Pro features automatically, no card required: the faster timeframes, the Confluence Score, on-chain and macro data, Telegram alerts, price alerts and the one-shot AI tools. Quick and Deep reads, chat and briefings have the same daily limits as the Free plan. You''re moved to the Free plan when the trial ends unless you upgrade.'),
('FAQ_Q_FREE_TRIAL_A','ko','네. 모든 새 계정은 카드 없이 14일 동안 Pro 기능을 자동으로 받습니다: 빠른 타임프레임, 컨플루언스 점수, 온체인 및 매크로 데이터, 텔레그램 알림, 가격 알림, 일회성 AI 도구. Quick·Deep 분석, 채팅, 브리핑의 일일 한도는 Free 플랜과 같습니다. 체험이 끝나면 업그레이드하지 않는 한 Free 플랜으로 전환됩니다.'),
('FAQ_Q_FREE_TRIAL_A','ru','Да. Каждый новый аккаунт автоматически получает 14 дней функций Pro без привязки карты: быстрые таймфреймы, Confluence Score, ончейн- и макроданные, оповещения в Telegram, ценовые оповещения и разовые AI-инструменты. Дневные лимиты Quick и Deep, чата и брифингов такие же, как на тарифе Free. По окончании пробного периода аккаунт переходит на Free, если вы не оформите подписку.'),
('FAQ_Q_FREE_TRIAL_A','zh','是的。每个新账户都会自动获得 14 天 Pro 功能，无需绑定银行卡：更快的时间周期、共振评分、链上与宏观数据、Telegram 提醒、价格提醒和一次性 AI 工具。Quick 和 Deep 分析、聊天和简报的每日额度与 Free 方案相同。试用结束后，除非升级，否则账户会转为 Free 方案。'),
('REFUND_SECTION_FREE_TRIAL_BODY','ar','يحصل كل حساب جديد على تجربة Pro لمدة 14 يومًا دون بطاقة، لتجرّب ميزات Pro قبل أي دفع. حدود الذكاء الاصطناعي اليومية خلال التجربة هي نفسها في الخطة المجانية. وبما أن التجربة مجانية فلا يسري عليها استرداد؛ وإن لم تقم بالترقية ينتقل حسابك إلى الخطة المجانية عند انتهائها.'),
('REFUND_SECTION_FREE_TRIAL_BODY','en','Every new account gets a 14-day Pro trial with no card required, so you can try the Pro features before paying anything. Daily AI limits during the trial are the same as on the Free plan. Because the trial itself is free, no refund applies to it - if you don''t upgrade, your account simply moves to the Free plan when it ends.'),
('REFUND_SECTION_FREE_TRIAL_BODY','ko','모든 새 계정은 카드 없이 14일 Pro 체험을 받으므로, 결제 전에 Pro 기능을 먼저 써 볼 수 있습니다. 체험 중 일일 AI 한도는 Free 플랜과 같습니다. 체험 자체는 무료이므로 환불 대상이 아니며, 업그레이드하지 않으면 체험이 끝날 때 계정이 Free 플랜으로 전환됩니다.'),
('REFUND_SECTION_FREE_TRIAL_BODY','ru','Каждый новый аккаунт получает 14-дневный пробный период Pro без привязки карты, чтобы вы могли попробовать функции Pro до оплаты. Дневные лимиты AI в пробный период такие же, как на тарифе Free. Поскольку пробный период бесплатный, возврат к нему не применяется: если вы не оформите подписку, по его окончании аккаунт просто перейдёт на Free.'),
('REFUND_SECTION_FREE_TRIAL_BODY','zh','每个新账户都可免费获得 14 天 Pro 试用，无需绑定银行卡，因此您可以在付费前试用 Pro 功能。试用期间的每日 AI 额度与 Free 方案相同。由于试用本身免费，不涉及退款；如果不升级，试用结束时账户会自动转为 Free 方案。'),
('FAQ_Q_CANCEL_PLAN_Q','ar','كيف ألغي خطتي؟'),
('FAQ_Q_CANCEL_PLAN_Q','en','How do I cancel my plan?'),
('FAQ_Q_CANCEL_PLAN_Q','ko','플랜을 어떻게 취소하나요?'),
('FAQ_Q_CANCEL_PLAN_Q','ru','Как отменить тариф?'),
('FAQ_Q_CANCEL_PLAN_Q','zh','如何取消我的方案？'),
('FAQ_Q_CANCEL_PLAN_A','ar','من الإعدادات افتح الاشتراك واختر الإلغاء. تحتفظ بـ Pro حتى نهاية الفترة المدفوعة بالفعل، بلا استرداد جزئي ولا حاجة لأي إجراء آخر.'),
('FAQ_Q_CANCEL_PLAN_A','en','In Settings, open your subscription and choose Cancel. You keep Pro until the end of the period you already paid for - no partial refunds, nothing else to do.'),
('FAQ_Q_CANCEL_PLAN_A','ko','설정에서 구독 항목을 열고 취소를 선택하세요. 이미 결제한 기간이 끝날 때까지 Pro가 유지되며, 부분 환불은 없고 다른 조치는 필요 없습니다.'),
('FAQ_Q_CANCEL_PLAN_A','ru','В Настройках откройте подписку и выберите «Отменить». Pro сохранится до конца уже оплаченного периода; частичных возвратов нет, больше ничего делать не нужно.'),
('FAQ_Q_CANCEL_PLAN_A','zh','在“设置”中打开订阅并选择取消。已付费的周期结束前您仍可使用 Pro；不提供部分退款，也无需其他操作。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('FAQ_Q_FREE_TRIAL_A','ar','نعم. يحصل كل حساب جديد تلقائيًا على 14 يومًا من ميزات Pro دون بطاقة: الأطر الزمنية الأسرع، ودرجة التقاء المؤشرات، وبيانات السلسلة والاقتصاد الكلي، وتنبيهات Telegram وتنبيهات الأسعار وأدوات الذكاء الاصطناعي لمرة واحدة. حدود Quick وDeep والدردشة والملخصات اليومية هي نفسها في الخطة المجانية. عند انتهاء التجربة يُنقل حسابك إلى الخطة المجانية ما لم تقم بالترقية.'),
('FAQ_Q_FREE_TRIAL_A','en','Yes. Every new account gets 14 days of Pro features automatically, no card required: the faster timeframes, the Confluence Score, on-chain and macro data, Telegram alerts, price alerts and the one-shot AI tools. Quick and Deep reads, chat and briefings have the same daily limits as the Free plan. You''re moved to the Free plan when the trial ends unless you upgrade.'),
('FAQ_Q_FREE_TRIAL_A','ko','네. 모든 새 계정은 카드 없이 14일 동안 Pro 기능을 자동으로 받습니다: 빠른 타임프레임, 컨플루언스 점수, 온체인 및 매크로 데이터, 텔레그램 알림, 가격 알림, 일회성 AI 도구. Quick·Deep 분석, 채팅, 브리핑의 일일 한도는 Free 플랜과 같습니다. 체험이 끝나면 업그레이드하지 않는 한 Free 플랜으로 전환됩니다.'),
('FAQ_Q_FREE_TRIAL_A','ru','Да. Каждый новый аккаунт автоматически получает 14 дней функций Pro без привязки карты: быстрые таймфреймы, Confluence Score, ончейн- и макроданные, оповещения в Telegram, ценовые оповещения и разовые AI-инструменты. Дневные лимиты Quick и Deep, чата и брифингов такие же, как на тарифе Free. По окончании пробного периода аккаунт переходит на Free, если вы не оформите подписку.'),
('FAQ_Q_FREE_TRIAL_A','zh','是的。每个新账户都会自动获得 14 天 Pro 功能，无需绑定银行卡：更快的时间周期、共振评分、链上与宏观数据、Telegram 提醒、价格提醒和一次性 AI 工具。Quick 和 Deep 分析、聊天和简报的每日额度与 Free 方案相同。试用结束后，除非升级，否则账户会转为 Free 方案。'),
('REFUND_SECTION_FREE_TRIAL_BODY','ar','يحصل كل حساب جديد على تجربة Pro لمدة 14 يومًا دون بطاقة، لتجرّب ميزات Pro قبل أي دفع. حدود الذكاء الاصطناعي اليومية خلال التجربة هي نفسها في الخطة المجانية. وبما أن التجربة مجانية فلا يسري عليها استرداد؛ وإن لم تقم بالترقية ينتقل حسابك إلى الخطة المجانية عند انتهائها.'),
('REFUND_SECTION_FREE_TRIAL_BODY','en','Every new account gets a 14-day Pro trial with no card required, so you can try the Pro features before paying anything. Daily AI limits during the trial are the same as on the Free plan. Because the trial itself is free, no refund applies to it - if you don''t upgrade, your account simply moves to the Free plan when it ends.'),
('REFUND_SECTION_FREE_TRIAL_BODY','ko','모든 새 계정은 카드 없이 14일 Pro 체험을 받으므로, 결제 전에 Pro 기능을 먼저 써 볼 수 있습니다. 체험 중 일일 AI 한도는 Free 플랜과 같습니다. 체험 자체는 무료이므로 환불 대상이 아니며, 업그레이드하지 않으면 체험이 끝날 때 계정이 Free 플랜으로 전환됩니다.'),
('REFUND_SECTION_FREE_TRIAL_BODY','ru','Каждый новый аккаунт получает 14-дневный пробный период Pro без привязки карты, чтобы вы могли попробовать функции Pro до оплаты. Дневные лимиты AI в пробный период такие же, как на тарифе Free. Поскольку пробный период бесплатный, возврат к нему не применяется: если вы не оформите подписку, по его окончании аккаунт просто перейдёт на Free.'),
('REFUND_SECTION_FREE_TRIAL_BODY','zh','每个新账户都可免费获得 14 天 Pro 试用，无需绑定银行卡，因此您可以在付费前试用 Pro 功能。试用期间的每日 AI 额度与 Free 方案相同。由于试用本身免费，不涉及退款；如果不升级，试用结束时账户会自动转为 Free 方案。'),
('FAQ_Q_CANCEL_PLAN_Q','ar','كيف ألغي خطتي؟'),
('FAQ_Q_CANCEL_PLAN_Q','en','How do I cancel my plan?'),
('FAQ_Q_CANCEL_PLAN_Q','ko','플랜을 어떻게 취소하나요?'),
('FAQ_Q_CANCEL_PLAN_Q','ru','Как отменить тариф?'),
('FAQ_Q_CANCEL_PLAN_Q','zh','如何取消我的方案？'),
('FAQ_Q_CANCEL_PLAN_A','ar','من الإعدادات افتح الاشتراك واختر الإلغاء. تحتفظ بـ Pro حتى نهاية الفترة المدفوعة بالفعل، بلا استرداد جزئي ولا حاجة لأي إجراء آخر.'),
('FAQ_Q_CANCEL_PLAN_A','en','In Settings, open your subscription and choose Cancel. You keep Pro until the end of the period you already paid for - no partial refunds, nothing else to do.'),
('FAQ_Q_CANCEL_PLAN_A','ko','설정에서 구독 항목을 열고 취소를 선택하세요. 이미 결제한 기간이 끝날 때까지 Pro가 유지되며, 부분 환불은 없고 다른 조치는 필요 없습니다.'),
('FAQ_Q_CANCEL_PLAN_A','ru','В Настройках откройте подписку и выберите «Отменить». Pro сохранится до конца уже оплаченного периода; частичных возвратов нет, больше ничего делать не нужно.'),
('FAQ_Q_CANCEL_PLAN_A','zh','在“设置”中打开订阅并选择取消。已付费的周期结束前您仍可使用 Pro；不提供部分退款，也无需其他操作。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
