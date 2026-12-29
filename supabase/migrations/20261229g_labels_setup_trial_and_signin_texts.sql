-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The new customer's way (PM 2026-12-29): the set-up step no longer promises a Beginner Mode or personalisation, the welcome mail says what the trial
-- covers, the paid-and-waiting line makes the same promise as the next one, the tour ends on the first read, one name for the sign-in link in zh and ru.
-- No key here is in 20261229a to f. Upserts only. 24 rows.
-- THE VALUES THESE ROWS REPLACE, to put back if needed (the same upsert with these values):
--   ONBOARDING_FLOW_STYLE_LEARNING_SUB en: Not sure yet - Beginner Mode on
--   ONBOARDING_FLOW_STYLE_LEARNING_SUB ko: 아직 잘 모름 - 초보자 모드 켜짐
--   ONBOARDING_FLOW_STYLE_LEARNING_SUB zh: 还不确定 - 已开启新手模式
--   ONBOARDING_FLOW_STYLE_LEARNING_SUB ru: Пока не уверен — включён режим для новичков
--   ONBOARDING_FLOW_DESC_PROFILE en: Personalizes your signals, alerts, and position sizing.
--   ONBOARDING_FLOW_DESC_PROFILE ko: 시그널, 알림, 포지션 사이징을 맞춤화합니다.
--   ONBOARDING_FLOW_DESC_PROFILE zh: 为您定制信号、提醒和仓位规模建议。
--   ONBOARDING_FLOW_DESC_PROFILE ru: Персонализирует ваши сигналы, оповещения и размер позиции.
--   EMAIL_WELCOME_BODY en: Your account is ready. You've got 14 days of Pro: every Pro signal, timeframe and tool. The daily AI limits during the trial are the same as on the Free plan.
--   EMAIL_WELCOME_BODY ko: 계정이 준비되었습니다. 14일 동안 Pro를 이용할 수 있습니다: 모든 Pro 신호, 시간대, 도구. 체험 기간의 일일 AI 한도는 무료 요금제와 같습니다.
--   EMAIL_WELCOME_BODY zh: 您的账户已就绪。您可使用 14 天 Pro：所有 Pro 信号、时间周期和工具。试用期间的每日 AI 额度与免费方案相同。
--   EMAIL_WELCOME_BODY ru: Ваш аккаунт готов. У вас 14 дней Pro: все сигналы, таймфреймы и инструменты Pro. Дневные лимиты ИИ во время пробного периода такие же, как на бесплатном тарифе.
--   UPGRADE_RETURN_PENDING en: Payment received. Pro unlocks within a minute.
--   UPGRADE_RETURN_PENDING ko: 결제가 확인되었습니다. 1분 안에 Pro가 활성화됩니다.
--   UPGRADE_RETURN_PENDING zh: 已收到付款。Pro 将在一分钟内开通。
--   UPGRADE_RETURN_PENDING ru: Платёж получен. Pro включится в течение минуты.
--   SPOTLIGHT_TOUR_STEP5_TITLE en: The scanner is live
--   SPOTLIGHT_TOUR_STEP5_TITLE ko: 스캐너 작동 중
--   SPOTLIGHT_TOUR_STEP5_TITLE zh: 扫描器已上线
--   SPOTLIGHT_TOUR_STEP5_TITLE ru: Сканер работает
--   LOGIN_USE_MAGIC_LINK_LINK zh: 改用魔法链接
--   LOGIN_USE_MAGIC_LINK_LINK ru: Использовать волшебную ссылку вместо этого
--   LOGIN_SEND_MAGIC_LINK_BUTTON ru: Отправить волшебную ссылку
--   LOGIN_SUCCESS_DESC_PRE ru: Магическая ссылка отправлена на
-- md5 of each value:
--   ONBOARDING_FLOW_STYLE_LEARNING_SUB en 37979b9c3bc338c0ba2191dfc3b5c2cb
--   ONBOARDING_FLOW_STYLE_LEARNING_SUB ko 6d495a21b8ae4a3549320120e0780dd7
--   ONBOARDING_FLOW_STYLE_LEARNING_SUB zh 3ca2ae4617a29dd029b217e668892ad6
--   ONBOARDING_FLOW_STYLE_LEARNING_SUB ru ed4b3bdcce0a8aa4a3ce7644cb6f2637
--   ONBOARDING_FLOW_DESC_PROFILE en dee5c4daa542b6ad0b4b984aefad652b
--   ONBOARDING_FLOW_DESC_PROFILE ko 3f22bc02a3ae9ee6d821a095558a54f5
--   ONBOARDING_FLOW_DESC_PROFILE zh c87786c75f76850dc214233c34dc7c1b
--   ONBOARDING_FLOW_DESC_PROFILE ru b8d8313f59af26d23505a88106629446
--   EMAIL_WELCOME_BODY en f20c544dffeff25026249d0d93645254
--   EMAIL_WELCOME_BODY ko fe682f36fab6a92f5fa0ed7656a49508
--   EMAIL_WELCOME_BODY zh cf999178feba5e9548e1cafec69352e1
--   EMAIL_WELCOME_BODY ru 2386f6d6109780172077d91583b836ac
--   UPGRADE_RETURN_PENDING en 07a5dd2ddb745750434ed4c7ca73cc21
--   UPGRADE_RETURN_PENDING ko 147d5104c7a5f23dfddb88548935b725
--   UPGRADE_RETURN_PENDING zh 8f76260cd0e27d8fde610196118813c0
--   UPGRADE_RETURN_PENDING ru 4af2ebdd88054b14aad00804a882adf6
--   SPOTLIGHT_TOUR_STEP5_TITLE en 888038088bcae9139221f7281a8c7789
--   SPOTLIGHT_TOUR_STEP5_TITLE ko 2cc06b925612b5d93bbe08b68b286d30
--   SPOTLIGHT_TOUR_STEP5_TITLE zh 6821dc22428ff947aba019f872e82ff8
--   SPOTLIGHT_TOUR_STEP5_TITLE ru 926a535ac3b31a93c02958ea2269fd9d
--   LOGIN_USE_MAGIC_LINK_LINK zh 63a07597c51a0ec1116de3bf430d5554
--   LOGIN_USE_MAGIC_LINK_LINK ru 76844f582216f7a74446b6a5cf0c534f
--   LOGIN_SEND_MAGIC_LINK_BUTTON ru de3276c16f27c9d5de3d6525fb23573d
--   LOGIN_SUCCESS_DESC_PRE ru dc3674f6cee3421f7ea97b96d1b143c3

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('ONBOARDING_FLOW_STYLE_LEARNING_SUB','en','Not sure yet'),
  ('ONBOARDING_FLOW_STYLE_LEARNING_SUB','ko','아직 잘 모름'),
  ('ONBOARDING_FLOW_STYLE_LEARNING_SUB','zh','还不确定'),
  ('ONBOARDING_FLOW_STYLE_LEARNING_SUB','ru','Пока не знаю'),
  ('ONBOARDING_FLOW_DESC_PROFILE','en','Your name is optional.'),
  ('ONBOARDING_FLOW_DESC_PROFILE','ko','이름은 선택 사항입니다.'),
  ('ONBOARDING_FLOW_DESC_PROFILE','zh','名字为选填。'),
  ('ONBOARDING_FLOW_DESC_PROFILE','ru','Имя указывать не обязательно.'),
  ('EMAIL_WELCOME_BODY','en','Your account is ready. You''ve got 14 days of Pro: the fast timeframes and the Pro tools, with signals and AI reads on BTC, ETH and SOL. The daily AI limits during the trial are the same as on the Free plan.'),
  ('EMAIL_WELCOME_BODY','ko','계정이 준비되었습니다. 14일 동안 Pro를 이용할 수 있습니다: 빠른 시간대와 Pro 도구, 그리고 BTC, ETH, SOL의 신호와 AI 분석. 체험 기간의 일일 AI 한도는 무료 요금제와 같습니다.'),
  ('EMAIL_WELCOME_BODY','zh','您的账户已就绪。您可使用 14 天 Pro：更快的时间周期和 Pro 工具，以及 BTC、ETH 和 SOL 的信号与 AI 解读。试用期间的每日 AI 额度与免费方案相同。'),
  ('EMAIL_WELCOME_BODY','ru','Ваш аккаунт готов. У вас 14 дней Pro: быстрые таймфреймы и инструменты Pro, сигналы и ИИ-разборы по BTC, ETH и SOL. Дневные лимиты ИИ во время пробного периода такие же, как на бесплатном тарифе.'),
  ('UPGRADE_RETURN_PENDING','en','Payment received. Pro switches on by itself, usually within a few minutes.'),
  ('UPGRADE_RETURN_PENDING','ko','결제가 확인되었습니다. Pro는 보통 몇 분 안에 자동으로 켜집니다.'),
  ('UPGRADE_RETURN_PENDING','zh','已收到付款。Pro 会自动开通，通常几分钟内完成。'),
  ('UPGRADE_RETURN_PENDING','ru','Платёж получен. Pro включится сам, обычно в течение нескольких минут.'),
  ('SPOTLIGHT_TOUR_STEP5_TITLE','en','Your first read'),
  ('SPOTLIGHT_TOUR_STEP5_TITLE','ko','첫 분석'),
  ('SPOTLIGHT_TOUR_STEP5_TITLE','zh','您的第一次解读'),
  ('SPOTLIGHT_TOUR_STEP5_TITLE','ru','Ваш первый разбор'),
  ('LOGIN_USE_MAGIC_LINK_LINK','zh','改用登录链接'),
  ('LOGIN_USE_MAGIC_LINK_LINK','ru','Использовать ссылку для входа'),
  ('LOGIN_SEND_MAGIC_LINK_BUTTON','ru','Отправить ссылку для входа'),
  ('LOGIN_SUCCESS_DESC_PRE','ru','Ссылка для входа отправлена на')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('ONBOARDING_FLOW_STYLE_LEARNING_SUB','en','Not sure yet'),
  ('ONBOARDING_FLOW_STYLE_LEARNING_SUB','ko','아직 잘 모름'),
  ('ONBOARDING_FLOW_STYLE_LEARNING_SUB','zh','还不确定'),
  ('ONBOARDING_FLOW_STYLE_LEARNING_SUB','ru','Пока не знаю'),
  ('ONBOARDING_FLOW_DESC_PROFILE','en','Your name is optional.'),
  ('ONBOARDING_FLOW_DESC_PROFILE','ko','이름은 선택 사항입니다.'),
  ('ONBOARDING_FLOW_DESC_PROFILE','zh','名字为选填。'),
  ('ONBOARDING_FLOW_DESC_PROFILE','ru','Имя указывать не обязательно.'),
  ('EMAIL_WELCOME_BODY','en','Your account is ready. You''ve got 14 days of Pro: the fast timeframes and the Pro tools, with signals and AI reads on BTC, ETH and SOL. The daily AI limits during the trial are the same as on the Free plan.'),
  ('EMAIL_WELCOME_BODY','ko','계정이 준비되었습니다. 14일 동안 Pro를 이용할 수 있습니다: 빠른 시간대와 Pro 도구, 그리고 BTC, ETH, SOL의 신호와 AI 분석. 체험 기간의 일일 AI 한도는 무료 요금제와 같습니다.'),
  ('EMAIL_WELCOME_BODY','zh','您的账户已就绪。您可使用 14 天 Pro：更快的时间周期和 Pro 工具，以及 BTC、ETH 和 SOL 的信号与 AI 解读。试用期间的每日 AI 额度与免费方案相同。'),
  ('EMAIL_WELCOME_BODY','ru','Ваш аккаунт готов. У вас 14 дней Pro: быстрые таймфреймы и инструменты Pro, сигналы и ИИ-разборы по BTC, ETH и SOL. Дневные лимиты ИИ во время пробного периода такие же, как на бесплатном тарифе.'),
  ('UPGRADE_RETURN_PENDING','en','Payment received. Pro switches on by itself, usually within a few minutes.'),
  ('UPGRADE_RETURN_PENDING','ko','결제가 확인되었습니다. Pro는 보통 몇 분 안에 자동으로 켜집니다.'),
  ('UPGRADE_RETURN_PENDING','zh','已收到付款。Pro 会自动开通，通常几分钟内完成。'),
  ('UPGRADE_RETURN_PENDING','ru','Платёж получен. Pro включится сам, обычно в течение нескольких минут.'),
  ('SPOTLIGHT_TOUR_STEP5_TITLE','en','Your first read'),
  ('SPOTLIGHT_TOUR_STEP5_TITLE','ko','첫 분석'),
  ('SPOTLIGHT_TOUR_STEP5_TITLE','zh','您的第一次解读'),
  ('SPOTLIGHT_TOUR_STEP5_TITLE','ru','Ваш первый разбор'),
  ('LOGIN_USE_MAGIC_LINK_LINK','zh','改用登录链接'),
  ('LOGIN_USE_MAGIC_LINK_LINK','ru','Использовать ссылку для входа'),
  ('LOGIN_SEND_MAGIC_LINK_BUTTON','ru','Отправить ссылку для входа'),
  ('LOGIN_SUCCESS_DESC_PRE','ru','Ссылка для входа отправлена на')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
