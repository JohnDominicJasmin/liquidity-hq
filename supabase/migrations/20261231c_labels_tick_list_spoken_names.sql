-- APPLIED: the PROD block on 2026-12-31 21:13 UTC (release v2027.01.01); the DEV block before it, 31 Dec 2026. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The spoken names of the password rules' and the set-up checklist's marks (never shown). Upsert only.
-- New keys (no old value): PASSWORD_RULE_MET_SR, PASSWORD_RULE_NOT_MET_SR, SETUP_CHECKLIST_DONE_SR, SETUP_CHECKLIST_TODO_SR.
-- THE VALUES THESE ROWS REPLACE: none, every key is new.
-- md5 of each value:
--   PASSWORD_RULE_MET_SR en 4d6e933698bb09ff5ff25a89624f7b7a
--   PASSWORD_RULE_MET_SR ko ca87c1f832bffb46a9c7dec229c65917
--   PASSWORD_RULE_MET_SR zh 1514144fca8f656b5493c76ca27eb497
--   PASSWORD_RULE_MET_SR ru c665d401097529f7f09717764178123b
--   PASSWORD_RULE_NOT_MET_SR en b682c97a6e01b4970300f01a3e22ef2d
--   PASSWORD_RULE_NOT_MET_SR ko 19da1b8e02543b29147e3529ad8fc07f
--   PASSWORD_RULE_NOT_MET_SR zh a78a2b0b6c958d32e00d77f1a9d90d6d
--   PASSWORD_RULE_NOT_MET_SR ru 919f68ca24b6d17957f973c223e0c996
--   SETUP_CHECKLIST_DONE_SR en f92965e2c8a7afb3c1b9a5c09a263636
--   SETUP_CHECKLIST_DONE_SR ko 4f8e308f051c0342530790d1182a0931
--   SETUP_CHECKLIST_DONE_SR zh fad5222ca0acfaee54f06458188d916a
--   SETUP_CHECKLIST_DONE_SR ru 34e1413d659cf910494586bf9fbc727e
--   SETUP_CHECKLIST_TODO_SR en c7de19b002241e16e83c8e18eae77dfa
--   SETUP_CHECKLIST_TODO_SR ko 6fd5d5ca9ee016651784ef02f5f850fb
--   SETUP_CHECKLIST_TODO_SR zh ab0918915f89b3bef149b7d8df27a5cc
--   SETUP_CHECKLIST_TODO_SR ru 531ad9b7de1b6d501feef203945b4bfa

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('PASSWORD_RULE_MET_SR','en','Met'),
  ('PASSWORD_RULE_MET_SR','ko','충족'),
  ('PASSWORD_RULE_MET_SR','zh','已满足'),
  ('PASSWORD_RULE_MET_SR','ru','Выполнено'),
  ('PASSWORD_RULE_NOT_MET_SR','en','Not met yet'),
  ('PASSWORD_RULE_NOT_MET_SR','ko','아직 충족되지 않음'),
  ('PASSWORD_RULE_NOT_MET_SR','zh','尚未满足'),
  ('PASSWORD_RULE_NOT_MET_SR','ru','Ещё не выполнено'),
  ('SETUP_CHECKLIST_DONE_SR','en','Done'),
  ('SETUP_CHECKLIST_DONE_SR','ko','완료'),
  ('SETUP_CHECKLIST_DONE_SR','zh','已完成'),
  ('SETUP_CHECKLIST_DONE_SR','ru','Готово'),
  ('SETUP_CHECKLIST_TODO_SR','en','To do'),
  ('SETUP_CHECKLIST_TODO_SR','ko','할 일'),
  ('SETUP_CHECKLIST_TODO_SR','zh','待完成'),
  ('SETUP_CHECKLIST_TODO_SR','ru','Нужно сделать')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('PASSWORD_RULE_MET_SR','en','Met'),
  ('PASSWORD_RULE_MET_SR','ko','충족'),
  ('PASSWORD_RULE_MET_SR','zh','已满足'),
  ('PASSWORD_RULE_MET_SR','ru','Выполнено'),
  ('PASSWORD_RULE_NOT_MET_SR','en','Not met yet'),
  ('PASSWORD_RULE_NOT_MET_SR','ko','아직 충족되지 않음'),
  ('PASSWORD_RULE_NOT_MET_SR','zh','尚未满足'),
  ('PASSWORD_RULE_NOT_MET_SR','ru','Ещё не выполнено'),
  ('SETUP_CHECKLIST_DONE_SR','en','Done'),
  ('SETUP_CHECKLIST_DONE_SR','ko','완료'),
  ('SETUP_CHECKLIST_DONE_SR','zh','已完成'),
  ('SETUP_CHECKLIST_DONE_SR','ru','Готово'),
  ('SETUP_CHECKLIST_TODO_SR','en','To do'),
  ('SETUP_CHECKLIST_TODO_SR','ko','할 일'),
  ('SETUP_CHECKLIST_TODO_SR','zh','待完成'),
  ('SETUP_CHECKLIST_TODO_SR','ru','Нужно сделать')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
