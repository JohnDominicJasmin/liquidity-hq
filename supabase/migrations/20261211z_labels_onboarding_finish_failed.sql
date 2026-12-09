-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The onboarding wizard's last step now says which part did not save ('the answers are saved but setup did not finish') and, while a slow server answers, 'Still saving. Your answers are kept.' Text only.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ONBOARDING_FLOW_FINISH_FAILED','ar','تم حفظ إجاباتك، لكن الإعداد لم يكتمل. تحقق من الاتصال وحاول مرة أخرى.'),
('ONBOARDING_FLOW_FINISH_FAILED','en','Your answers are saved, but setup did not finish. Check your connection and try again.'),
('ONBOARDING_FLOW_FINISH_FAILED','ko','답변은 저장되었지만 설정이 끝나지 않았습니다. 연결을 확인하고 다시 시도하세요.'),
('ONBOARDING_FLOW_FINISH_FAILED','ru','Ответы сохранены, но настройка не завершилась. Проверьте соединение и повторите.'),
('ONBOARDING_FLOW_FINISH_FAILED','zh','您的回答已保存，但设置未完成。请检查网络后重试。'),
('ONBOARDING_FLOW_STILL_SAVING','ar','لا يزال الحفظ جاريًا. إجاباتك محفوظة.'),
('ONBOARDING_FLOW_STILL_SAVING','en','Still saving. Your answers are kept.'),
('ONBOARDING_FLOW_STILL_SAVING','ko','아직 저장 중입니다. 답변은 그대로 유지됩니다.'),
('ONBOARDING_FLOW_STILL_SAVING','ru','Всё ещё сохраняем. Ваши ответы не потеряны.'),
('ONBOARDING_FLOW_STILL_SAVING','zh','仍在保存。您的回答不会丢失。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ONBOARDING_FLOW_FINISH_FAILED','ar','تم حفظ إجاباتك، لكن الإعداد لم يكتمل. تحقق من الاتصال وحاول مرة أخرى.'),
('ONBOARDING_FLOW_FINISH_FAILED','en','Your answers are saved, but setup did not finish. Check your connection and try again.'),
('ONBOARDING_FLOW_FINISH_FAILED','ko','답변은 저장되었지만 설정이 끝나지 않았습니다. 연결을 확인하고 다시 시도하세요.'),
('ONBOARDING_FLOW_FINISH_FAILED','ru','Ответы сохранены, но настройка не завершилась. Проверьте соединение и повторите.'),
('ONBOARDING_FLOW_FINISH_FAILED','zh','您的回答已保存，但设置未完成。请检查网络后重试。'),
('ONBOARDING_FLOW_STILL_SAVING','ar','لا يزال الحفظ جاريًا. إجاباتك محفوظة.'),
('ONBOARDING_FLOW_STILL_SAVING','en','Still saving. Your answers are kept.'),
('ONBOARDING_FLOW_STILL_SAVING','ko','아직 저장 중입니다. 답변은 그대로 유지됩니다.'),
('ONBOARDING_FLOW_STILL_SAVING','ru','Всё ещё сохраняем. Ваши ответы не потеряны.'),
('ONBOARDING_FLOW_STILL_SAVING','zh','仍在保存。您的回答不会丢失。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
