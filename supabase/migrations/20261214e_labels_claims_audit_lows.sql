-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- NEXT BATCH, not in the 2026-12 release (PM 2026-12-10, #1185 claims audit lows): the Arena answer in Help describes (it no longer promises a 'direct trade bias'), the Playbook subtitle drops 'the complete predator playbook', the language answer says where the choice is saved.
-- Keys: HELP_Q_ARENA_WHAT_A, PLAYBOOK_SUBTITLE, HELP_Q_LANGUAGE_A. Idempotent upsert.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('HELP_Q_ARENA_WHAT_A','ar','يقرأ عشرات الإشارات الحية للعملة والإطار الزمني اللذين تختارهما ويصف ما تُظهره، مع التعليل وراء ذلك. هو قراءة للبيانات المعروضة على الشاشة وليس توصية، والقرار يبقى لك.'),
('HELP_Q_ARENA_WHAT_A','en','It reads dozens of live signals for the coin and timeframe you pick and describes what they show, with the reasoning behind it. It is a reading of the data on screen, not a recommendation - the decision is still yours.'),
('HELP_Q_ARENA_WHAT_A','ko','선택한 코인과 시간대의 수십 가지 실시간 신호를 읽고, 그 신호가 보여 주는 내용을 근거와 함께 설명합니다. 화면 데이터에 대한 해석일 뿐 추천이 아니며, 결정은 여전히 본인의 몫입니다.'),
('HELP_Q_ARENA_WHAT_A','ru','Он читает десятки живых сигналов по выбранной монете и таймфрейму и описывает, что они показывают, с обоснованием. Это разбор данных на экране, а не рекомендация: решение остаётся за вами.'),
('HELP_Q_ARENA_WHAT_A','zh','它会读取您所选币种和时间周期的数十个实时信号，并连同依据一起描述这些信号所显示的内容。这是对屏幕数据的解读，不是建议，决定仍由您自己做出。'),
('PLAYBOOK_SUBTITLE','ar','{count} من الخطط'),
('PLAYBOOK_SUBTITLE','en','{count} plays'),
('PLAYBOOK_SUBTITLE','ko','플레이 {count}개'),
('PLAYBOOK_SUBTITLE','ru','Приёмов: {count}'),
('PLAYBOOK_SUBTITLE','zh','{count} 种打法'),
('HELP_Q_LANGUAGE_A','ar','نعم. اختر لغتك من الإعدادات ضمن «اللغة» أو من مبدّل اللغة في التنقل. عند تسجيل الدخول يُحفظ اختيارك في حسابك وينتقل معك إلى أجهزتك الأخرى؛ وبدون تسجيل الدخول يُحفظ على هذا الجهاز.'),
('HELP_Q_LANGUAGE_A','en','Yes. Pick your language in Settings, under Language, or from the language switcher in the navigation. When you are signed in the choice is saved to your account and follows you to your other devices; signed out, it is remembered on that device.'),
('HELP_Q_LANGUAGE_A','ko','네. 설정의 언어 항목이나 내비게이션의 언어 전환기에서 언어를 고르세요. 로그인한 상태에서는 선택이 계정에 저장되어 다른 기기에서도 이어지고, 로그아웃 상태에서는 그 기기에 기억됩니다.'),
('HELP_Q_LANGUAGE_A','ru','Да. Выберите язык в разделе «Настройки», пункт «Язык», или в переключателе языка в навигации. Если вы вошли в аккаунт, выбор сохраняется в нём и действует на других устройствах; без входа он запоминается на этом устройстве.'),
('HELP_Q_LANGUAGE_A','zh','可以。请在设置的“语言”中，或通过导航栏的语言切换器选择语言。登录后，您的选择会保存到账户并在其他设备上沿用；未登录时只会记在当前设备上。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('HELP_Q_ARENA_WHAT_A','ar','يقرأ عشرات الإشارات الحية للعملة والإطار الزمني اللذين تختارهما ويصف ما تُظهره، مع التعليل وراء ذلك. هو قراءة للبيانات المعروضة على الشاشة وليس توصية، والقرار يبقى لك.'),
('HELP_Q_ARENA_WHAT_A','en','It reads dozens of live signals for the coin and timeframe you pick and describes what they show, with the reasoning behind it. It is a reading of the data on screen, not a recommendation - the decision is still yours.'),
('HELP_Q_ARENA_WHAT_A','ko','선택한 코인과 시간대의 수십 가지 실시간 신호를 읽고, 그 신호가 보여 주는 내용을 근거와 함께 설명합니다. 화면 데이터에 대한 해석일 뿐 추천이 아니며, 결정은 여전히 본인의 몫입니다.'),
('HELP_Q_ARENA_WHAT_A','ru','Он читает десятки живых сигналов по выбранной монете и таймфрейму и описывает, что они показывают, с обоснованием. Это разбор данных на экране, а не рекомендация: решение остаётся за вами.'),
('HELP_Q_ARENA_WHAT_A','zh','它会读取您所选币种和时间周期的数十个实时信号，并连同依据一起描述这些信号所显示的内容。这是对屏幕数据的解读，不是建议，决定仍由您自己做出。'),
('PLAYBOOK_SUBTITLE','ar','{count} من الخطط'),
('PLAYBOOK_SUBTITLE','en','{count} plays'),
('PLAYBOOK_SUBTITLE','ko','플레이 {count}개'),
('PLAYBOOK_SUBTITLE','ru','Приёмов: {count}'),
('PLAYBOOK_SUBTITLE','zh','{count} 种打法'),
('HELP_Q_LANGUAGE_A','ar','نعم. اختر لغتك من الإعدادات ضمن «اللغة» أو من مبدّل اللغة في التنقل. عند تسجيل الدخول يُحفظ اختيارك في حسابك وينتقل معك إلى أجهزتك الأخرى؛ وبدون تسجيل الدخول يُحفظ على هذا الجهاز.'),
('HELP_Q_LANGUAGE_A','en','Yes. Pick your language in Settings, under Language, or from the language switcher in the navigation. When you are signed in the choice is saved to your account and follows you to your other devices; signed out, it is remembered on that device.'),
('HELP_Q_LANGUAGE_A','ko','네. 설정의 언어 항목이나 내비게이션의 언어 전환기에서 언어를 고르세요. 로그인한 상태에서는 선택이 계정에 저장되어 다른 기기에서도 이어지고, 로그아웃 상태에서는 그 기기에 기억됩니다.'),
('HELP_Q_LANGUAGE_A','ru','Да. Выберите язык в разделе «Настройки», пункт «Язык», или в переключателе языка в навигации. Если вы вошли в аккаунт, выбор сохраняется в нём и действует на других устройствах; без входа он запоминается на этом устройстве.'),
('HELP_Q_LANGUAGE_A','zh','可以。请在设置的“语言”中，或通过导航栏的语言切换器选择语言。登录后，您的选择会保存到账户并在其他设备上沿用；未登录时只会记在当前设备上。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
