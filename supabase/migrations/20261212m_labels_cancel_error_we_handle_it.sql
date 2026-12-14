-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- OWNER-RULES 30 (PM, #2959): a failed cancel told the customer 'cancel on Whop', which hands them our job. It now says what happened and that we are told and will do it (the route reports every Whop refusal to the error tracker). New keys (suffix 2); the old ones stay defined and unused. Text only.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('SETTINGS_SUB_ERROR2','ar','تعذر الإلغاء الآن. حاول مرة أخرى بعد دقيقة. إذا استمر الفشل فسيصلنا إشعار وسنلغيه عنك.'),
('SETTINGS_SUB_ERROR2','en','We couldn''t cancel right now. Try again in a minute. If it still fails, we''re told and will cancel it for you.'),
('SETTINGS_SUB_ERROR2','ko','지금은 취소하지 못했습니다. 1분 뒤에 다시 시도하세요. 계속 실패하면 저희에게 알림이 전달되어 대신 취소해 드립니다.'),
('SETTINGS_SUB_ERROR2','ru','Сейчас не удалось отменить. Повторите через минуту. Если снова не получится, мы получим уведомление и отменим подписку за вас.'),
('SETTINGS_SUB_ERROR2','zh','暂时无法取消。请一分钟后再试。如果仍然失败，我们会收到通知并为您取消。'),
('SETTINGS_SUB_RESUME_ERROR2','ar','تعذرت استعادة اشتراكك الآن. حاول مرة أخرى بعد دقيقة. إذا استمر الفشل فسيصلنا إشعار وسنتولى الأمر.'),
('SETTINGS_SUB_RESUME_ERROR2','en','We couldn''t restore your subscription right now. Try again in a minute. If it still fails, we''re told and will sort it out.'),
('SETTINGS_SUB_RESUME_ERROR2','ko','지금은 구독을 복구하지 못했습니다. 1분 뒤에 다시 시도하세요. 계속 실패하면 저희에게 알림이 전달되어 직접 처리해 드립니다.'),
('SETTINGS_SUB_RESUME_ERROR2','ru','Сейчас не удалось восстановить подписку. Повторите через минуту. Если снова не получится, мы получим уведомление и разберёмся сами.'),
('SETTINGS_SUB_RESUME_ERROR2','zh','暂时无法恢复您的订阅。请一分钟后再试。如果仍然失败，我们会收到通知并为您处理。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('SETTINGS_SUB_ERROR2','ar','تعذر الإلغاء الآن. حاول مرة أخرى بعد دقيقة. إذا استمر الفشل فسيصلنا إشعار وسنلغيه عنك.'),
('SETTINGS_SUB_ERROR2','en','We couldn''t cancel right now. Try again in a minute. If it still fails, we''re told and will cancel it for you.'),
('SETTINGS_SUB_ERROR2','ko','지금은 취소하지 못했습니다. 1분 뒤에 다시 시도하세요. 계속 실패하면 저희에게 알림이 전달되어 대신 취소해 드립니다.'),
('SETTINGS_SUB_ERROR2','ru','Сейчас не удалось отменить. Повторите через минуту. Если снова не получится, мы получим уведомление и отменим подписку за вас.'),
('SETTINGS_SUB_ERROR2','zh','暂时无法取消。请一分钟后再试。如果仍然失败，我们会收到通知并为您取消。'),
('SETTINGS_SUB_RESUME_ERROR2','ar','تعذرت استعادة اشتراكك الآن. حاول مرة أخرى بعد دقيقة. إذا استمر الفشل فسيصلنا إشعار وسنتولى الأمر.'),
('SETTINGS_SUB_RESUME_ERROR2','en','We couldn''t restore your subscription right now. Try again in a minute. If it still fails, we''re told and will sort it out.'),
('SETTINGS_SUB_RESUME_ERROR2','ko','지금은 구독을 복구하지 못했습니다. 1분 뒤에 다시 시도하세요. 계속 실패하면 저희에게 알림이 전달되어 직접 처리해 드립니다.'),
('SETTINGS_SUB_RESUME_ERROR2','ru','Сейчас не удалось восстановить подписку. Повторите через минуту. Если снова не получится, мы получим уведомление и разберёмся сами.'),
('SETTINGS_SUB_RESUME_ERROR2','zh','暂时无法恢复您的订阅。请一分钟后再试。如果仍然失败，我们会收到通知并为您处理。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
