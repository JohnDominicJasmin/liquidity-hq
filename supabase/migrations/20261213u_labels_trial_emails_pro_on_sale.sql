-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Payments group (PM ruling 2026-12-10, #3128 B38-B40): the welcome and trial emails say the trial's AI limits are the Free plan's, the lock list names Backtesting, and the trial email always carries Keep Pro (no 'not on sale' sentence).
-- Later than 20261209l_labels_emails_in_language, which holds the older rows for EMAIL_WELCOME_BODY and EMAIL_TRIAL_ALLOWANCE. New key: EMAIL_TRIAL_LOCK_BACKTEST.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('EMAIL_WELCOME_BODY','ar','حسابك جاهز. لديك 14 يومًا من Pro: كل إشارات Pro والأطر الزمنية والأدوات. حدود الذكاء الاصطناعي اليومية خلال التجربة هي نفسها في الخطة المجانية.'),
('EMAIL_WELCOME_BODY','en','Your account is ready. You''ve got 14 days of Pro: every Pro signal, timeframe and tool. The daily AI limits during the trial are the same as on the Free plan.'),
('EMAIL_WELCOME_BODY','ko','계정이 준비되었습니다. 14일 동안 Pro를 이용할 수 있습니다: 모든 Pro 신호, 시간대, 도구. 체험 기간의 일일 AI 한도는 무료 요금제와 같습니다.'),
('EMAIL_WELCOME_BODY','ru','Ваш аккаунт готов. У вас 14 дней Pro: все сигналы, таймфреймы и инструменты Pro. Дневные лимиты ИИ во время пробного периода такие же, как на бесплатном тарифе.'),
('EMAIL_WELCOME_BODY','zh','您的账户已就绪。您可使用 14 天 Pro：所有 Pro 信号、时间周期和工具。试用期间的每日 AI 额度与免费方案相同。'),
('EMAIL_TRIAL_ALLOWANCE','ar','قراءاتك اليومية السريعة والعميقة والدردشة والملخصات لا تتغير: تستخدم التجربة بالفعل الحدود نفسها المعمول بها في الخطة المجانية.'),
('EMAIL_TRIAL_ALLOWANCE','en','Your daily Quick and Deep reads, chat and briefings do not change: the trial already uses the same limits as the Free plan.'),
('EMAIL_TRIAL_ALLOWANCE','ko','일일 퀵·딥 분석, 채팅, 브리핑은 달라지지 않습니다. 체험 기간에도 이미 무료 요금제와 같은 한도를 사용합니다.'),
('EMAIL_TRIAL_ALLOWANCE','ru','Ваши дневные Quick- и Deep-разборы, чат и брифинги не меняются: в пробный период уже действуют те же лимиты, что и на бесплатном тарифе.'),
('EMAIL_TRIAL_ALLOWANCE','zh','您每日的快速分析、深度分析、聊天和简报不变：试用期间已经使用与免费方案相同的额度。'),
('EMAIL_TRIAL_LOCK_BACKTEST','ar','الاختبار الرجعي'),
('EMAIL_TRIAL_LOCK_BACKTEST','en','Backtesting'),
('EMAIL_TRIAL_LOCK_BACKTEST','ko','백테스트'),
('EMAIL_TRIAL_LOCK_BACKTEST','ru','Бэктестинг'),
('EMAIL_TRIAL_LOCK_BACKTEST','zh','回测')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('EMAIL_WELCOME_BODY','ar','حسابك جاهز. لديك 14 يومًا من Pro: كل إشارات Pro والأطر الزمنية والأدوات. حدود الذكاء الاصطناعي اليومية خلال التجربة هي نفسها في الخطة المجانية.'),
('EMAIL_WELCOME_BODY','en','Your account is ready. You''ve got 14 days of Pro: every Pro signal, timeframe and tool. The daily AI limits during the trial are the same as on the Free plan.'),
('EMAIL_WELCOME_BODY','ko','계정이 준비되었습니다. 14일 동안 Pro를 이용할 수 있습니다: 모든 Pro 신호, 시간대, 도구. 체험 기간의 일일 AI 한도는 무료 요금제와 같습니다.'),
('EMAIL_WELCOME_BODY','ru','Ваш аккаунт готов. У вас 14 дней Pro: все сигналы, таймфреймы и инструменты Pro. Дневные лимиты ИИ во время пробного периода такие же, как на бесплатном тарифе.'),
('EMAIL_WELCOME_BODY','zh','您的账户已就绪。您可使用 14 天 Pro：所有 Pro 信号、时间周期和工具。试用期间的每日 AI 额度与免费方案相同。'),
('EMAIL_TRIAL_ALLOWANCE','ar','قراءاتك اليومية السريعة والعميقة والدردشة والملخصات لا تتغير: تستخدم التجربة بالفعل الحدود نفسها المعمول بها في الخطة المجانية.'),
('EMAIL_TRIAL_ALLOWANCE','en','Your daily Quick and Deep reads, chat and briefings do not change: the trial already uses the same limits as the Free plan.'),
('EMAIL_TRIAL_ALLOWANCE','ko','일일 퀵·딥 분석, 채팅, 브리핑은 달라지지 않습니다. 체험 기간에도 이미 무료 요금제와 같은 한도를 사용합니다.'),
('EMAIL_TRIAL_ALLOWANCE','ru','Ваши дневные Quick- и Deep-разборы, чат и брифинги не меняются: в пробный период уже действуют те же лимиты, что и на бесплатном тарифе.'),
('EMAIL_TRIAL_ALLOWANCE','zh','您每日的快速分析、深度分析、聊天和简报不变：试用期间已经使用与免费方案相同的额度。'),
('EMAIL_TRIAL_LOCK_BACKTEST','ar','الاختبار الرجعي'),
('EMAIL_TRIAL_LOCK_BACKTEST','en','Backtesting'),
('EMAIL_TRIAL_LOCK_BACKTEST','ko','백테스트'),
('EMAIL_TRIAL_LOCK_BACKTEST','ru','Бэктестинг'),
('EMAIL_TRIAL_LOCK_BACKTEST','zh','回测')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
