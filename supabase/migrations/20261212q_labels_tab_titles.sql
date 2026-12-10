-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- English sweep (#1185), PR-E: the browser-tab names of five pages that had none. New keys. Text only.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('TAB_TITLE_ACCESSIBILITY','ar','بيان إمكانية الوصول'),
('TAB_TITLE_ACCESSIBILITY','en','Accessibility Statement'),
('TAB_TITLE_ACCESSIBILITY','ko','접근성 안내'),
('TAB_TITLE_ACCESSIBILITY','ru','Заявление о доступности'),
('TAB_TITLE_ACCESSIBILITY','zh','无障碍声明'),
('TAB_TITLE_CONTACT','ar','اتصل بنا'),
('TAB_TITLE_CONTACT','en','Contact'),
('TAB_TITLE_CONTACT','ko','문의하기'),
('TAB_TITLE_CONTACT','ru','Контакты'),
('TAB_TITLE_CONTACT','zh','联系我们'),
('TAB_TITLE_LOGIN','ar','تسجيل الدخول'),
('TAB_TITLE_LOGIN','en','Sign in'),
('TAB_TITLE_LOGIN','ko','로그인'),
('TAB_TITLE_LOGIN','ru','Вход'),
('TAB_TITLE_LOGIN','zh','登录'),
('TAB_TITLE_FORGOT_PASSWORD','ar','إعادة تعيين كلمة المرور'),
('TAB_TITLE_FORGOT_PASSWORD','en','Reset your password'),
('TAB_TITLE_FORGOT_PASSWORD','ko','비밀번호 재설정'),
('TAB_TITLE_FORGOT_PASSWORD','ru','Сброс пароля'),
('TAB_TITLE_FORGOT_PASSWORD','zh','重置密码'),
('TAB_TITLE_RESET_PASSWORD','ar','تعيين كلمة مرور جديدة'),
('TAB_TITLE_RESET_PASSWORD','en','Set a new password'),
('TAB_TITLE_RESET_PASSWORD','ko','새 비밀번호 설정'),
('TAB_TITLE_RESET_PASSWORD','ru','Новый пароль'),
('TAB_TITLE_RESET_PASSWORD','zh','设置新密码')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('TAB_TITLE_ACCESSIBILITY','ar','بيان إمكانية الوصول'),
('TAB_TITLE_ACCESSIBILITY','en','Accessibility Statement'),
('TAB_TITLE_ACCESSIBILITY','ko','접근성 안내'),
('TAB_TITLE_ACCESSIBILITY','ru','Заявление о доступности'),
('TAB_TITLE_ACCESSIBILITY','zh','无障碍声明'),
('TAB_TITLE_CONTACT','ar','اتصل بنا'),
('TAB_TITLE_CONTACT','en','Contact'),
('TAB_TITLE_CONTACT','ko','문의하기'),
('TAB_TITLE_CONTACT','ru','Контакты'),
('TAB_TITLE_CONTACT','zh','联系我们'),
('TAB_TITLE_LOGIN','ar','تسجيل الدخول'),
('TAB_TITLE_LOGIN','en','Sign in'),
('TAB_TITLE_LOGIN','ko','로그인'),
('TAB_TITLE_LOGIN','ru','Вход'),
('TAB_TITLE_LOGIN','zh','登录'),
('TAB_TITLE_FORGOT_PASSWORD','ar','إعادة تعيين كلمة المرور'),
('TAB_TITLE_FORGOT_PASSWORD','en','Reset your password'),
('TAB_TITLE_FORGOT_PASSWORD','ko','비밀번호 재설정'),
('TAB_TITLE_FORGOT_PASSWORD','ru','Сброс пароля'),
('TAB_TITLE_FORGOT_PASSWORD','zh','重置密码'),
('TAB_TITLE_RESET_PASSWORD','ar','تعيين كلمة مرور جديدة'),
('TAB_TITLE_RESET_PASSWORD','en','Set a new password'),
('TAB_TITLE_RESET_PASSWORD','ko','새 비밀번호 설정'),
('TAB_TITLE_RESET_PASSWORD','ru','Новый пароль'),
('TAB_TITLE_RESET_PASSWORD','zh','设置新密码')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
