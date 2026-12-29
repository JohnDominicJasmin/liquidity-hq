-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- A signed-out visitor at a lock the trial opens is told a first account comes with the trial and is sent to sign up and back (PM 2026-12-30, next batch M); the timeframe locks name the timeframe. Upserts only. 20 rows.
-- New keys (no old value): UPGRADE_GATE_TRIAL_LINE, UPGRADE_GATE_SIGN_UP_FREE.
-- THE VALUES THESE ROWS REPLACE, to put back if needed (the same upsert with these values):
--   ARENA_TF_LABEL_1M en: 1 minute
--   ARENA_TF_LABEL_1M ko: 1분
--   ARENA_TF_LABEL_1M zh: 1分钟
--   ARENA_TF_LABEL_1M ru: 1 минута
--   ARENA_TF_LABEL_5M en: 5 minute
--   ARENA_TF_LABEL_5M ko: 5분
--   ARENA_TF_LABEL_5M zh: 5分钟
--   ARENA_TF_LABEL_5M ru: 5 минут
--   ARENA_TF_LABEL_15M en: 15 minute
--   ARENA_TF_LABEL_15M ko: 15분
--   ARENA_TF_LABEL_15M zh: 15分钟
--   ARENA_TF_LABEL_15M ru: 15 минут
-- md5 of each value:
--   UPGRADE_GATE_TRIAL_LINE en 68f7c20f2f38f39a0a473bf3bfa6f2cd
--   UPGRADE_GATE_TRIAL_LINE ko b603bcbd2a89fa7d65d2d10fa2eed6d2
--   UPGRADE_GATE_TRIAL_LINE zh 7b0a4a94da9644666fd3424d39fecc40
--   UPGRADE_GATE_TRIAL_LINE ru d33ba540c3c7c0a28368244bf3396710
--   UPGRADE_GATE_SIGN_UP_FREE en b6ee1430f368223f3201fc5a11cf0f26
--   UPGRADE_GATE_SIGN_UP_FREE ko d8a9c6861ac0e9cd621c045ab0599b5f
--   UPGRADE_GATE_SIGN_UP_FREE zh 2ddaa00ae2d6d5e2822a673ab865d2ee
--   UPGRADE_GATE_SIGN_UP_FREE ru 38c7c2ed8382180da06fda9975f09c45
--   ARENA_TF_LABEL_1M en f19fac9f8e2b34e238a96d1cc7c81821
--   ARENA_TF_LABEL_1M ko 75731cb3a602a844fc0c6f5e47df398d
--   ARENA_TF_LABEL_1M zh 8fb30703d6a04e930ad46151ce9c7199
--   ARENA_TF_LABEL_1M ru 118a95e2ca4649010877ad45f514170b
--   ARENA_TF_LABEL_5M en fefedb28720075ee9053e3fa1f28eab1
--   ARENA_TF_LABEL_5M ko 393cb9fc039642a68744a5fcad2e515c
--   ARENA_TF_LABEL_5M zh d5166a2121c7a3513cedac7e4db2778d
--   ARENA_TF_LABEL_5M ru ee364379c969fd2b079869615a89d34b
--   ARENA_TF_LABEL_15M en 1625b4459a12bf25614858de2bbebf40
--   ARENA_TF_LABEL_15M ko d0c641af77b47ed78088151d4ba80261
--   ARENA_TF_LABEL_15M zh 3287469ef4369ced4d17134945bb2c2d
--   ARENA_TF_LABEL_15M ru 2750d6ee9c719edfa2c4d87aa8266d97

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('UPGRADE_GATE_TRIAL_LINE','en','Your first account comes with {days} days of Pro free, no card required.'),
  ('UPGRADE_GATE_TRIAL_LINE','ko','첫 계정에는 Pro {days}일 무료가 포함되며, 카드가 필요 없습니다.'),
  ('UPGRADE_GATE_TRIAL_LINE','zh','您的首个账户可免费使用 Pro {days} 天，无需绑定银行卡。'),
  ('UPGRADE_GATE_TRIAL_LINE','ru','Первый аккаунт получает Pro бесплатно на {days} дней, без карты.'),
  ('UPGRADE_GATE_SIGN_UP_FREE','en','Sign up free'),
  ('UPGRADE_GATE_SIGN_UP_FREE','ko','무료로 가입하기'),
  ('UPGRADE_GATE_SIGN_UP_FREE','zh','免费注册'),
  ('UPGRADE_GATE_SIGN_UP_FREE','ru','Зарегистрироваться бесплатно'),
  ('ARENA_TF_LABEL_1M','en','1 minute timeframe'),
  ('ARENA_TF_LABEL_1M','ko','1분 타임프레임'),
  ('ARENA_TF_LABEL_1M','zh','1分钟周期'),
  ('ARENA_TF_LABEL_1M','ru','Таймфрейм 1 минута'),
  ('ARENA_TF_LABEL_5M','en','5 minute timeframe'),
  ('ARENA_TF_LABEL_5M','ko','5분 타임프레임'),
  ('ARENA_TF_LABEL_5M','zh','5分钟周期'),
  ('ARENA_TF_LABEL_5M','ru','Таймфрейм 5 минут'),
  ('ARENA_TF_LABEL_15M','en','15 minute timeframe'),
  ('ARENA_TF_LABEL_15M','ko','15분 타임프레임'),
  ('ARENA_TF_LABEL_15M','zh','15分钟周期'),
  ('ARENA_TF_LABEL_15M','ru','Таймфрейм 15 минут')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('UPGRADE_GATE_TRIAL_LINE','en','Your first account comes with {days} days of Pro free, no card required.'),
  ('UPGRADE_GATE_TRIAL_LINE','ko','첫 계정에는 Pro {days}일 무료가 포함되며, 카드가 필요 없습니다.'),
  ('UPGRADE_GATE_TRIAL_LINE','zh','您的首个账户可免费使用 Pro {days} 天，无需绑定银行卡。'),
  ('UPGRADE_GATE_TRIAL_LINE','ru','Первый аккаунт получает Pro бесплатно на {days} дней, без карты.'),
  ('UPGRADE_GATE_SIGN_UP_FREE','en','Sign up free'),
  ('UPGRADE_GATE_SIGN_UP_FREE','ko','무료로 가입하기'),
  ('UPGRADE_GATE_SIGN_UP_FREE','zh','免费注册'),
  ('UPGRADE_GATE_SIGN_UP_FREE','ru','Зарегистрироваться бесплатно'),
  ('ARENA_TF_LABEL_1M','en','1 minute timeframe'),
  ('ARENA_TF_LABEL_1M','ko','1분 타임프레임'),
  ('ARENA_TF_LABEL_1M','zh','1分钟周期'),
  ('ARENA_TF_LABEL_1M','ru','Таймфрейм 1 минута'),
  ('ARENA_TF_LABEL_5M','en','5 minute timeframe'),
  ('ARENA_TF_LABEL_5M','ko','5분 타임프레임'),
  ('ARENA_TF_LABEL_5M','zh','5分钟周期'),
  ('ARENA_TF_LABEL_5M','ru','Таймфрейм 5 минут'),
  ('ARENA_TF_LABEL_15M','en','15 minute timeframe'),
  ('ARENA_TF_LABEL_15M','ko','15분 타임프레임'),
  ('ARENA_TF_LABEL_15M','zh','15分钟周期'),
  ('ARENA_TF_LABEL_15M','ru','Таймфрейм 15 минут')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
