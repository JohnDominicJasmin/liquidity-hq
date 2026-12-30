-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Labels: price alerts say what was seen, a failed renewal names its end, an account without a trial is told. Upserts only. 36 rows.
-- New keys (no old value): TG_PRICE_IS_ABOVE, TG_PRICE_IS_BELOW, TG_REACHED_EARLIER, TG_ALERTS_ON_AGAIN, EMAIL_FAILED_BODY_UNTIL, PAYMENT_FAILED_BANNER_UNTIL, PAYMENT_FAILED_BANNER_ENDED, NO_TRIAL_NOTICE, EMAIL_WELCOME_BODY_FREE.
-- THE VALUES THESE ROWS REPLACE, to put back if needed (the same upsert with these values):
-- md5 of each value:
--   TG_PRICE_IS_ABOVE en d54a633fbe4ddb7f1164daefa35c5d01
--   TG_PRICE_IS_ABOVE ko e6129eff6d3e4a83e146f58542ebf5e2
--   TG_PRICE_IS_ABOVE zh 5e6972dad3f97079c1607aef881b575a
--   TG_PRICE_IS_ABOVE ru dad918d2d0423cbb9d5e283dbac288ad
--   TG_PRICE_IS_BELOW en b749104ac5325f602db4ffe7e0cf826d
--   TG_PRICE_IS_BELOW ko 7fa2fffb347f776e14931a01b49a24ad
--   TG_PRICE_IS_BELOW zh ebd77a54662c3fb65f9c2cb40c05c985
--   TG_PRICE_IS_BELOW ru 5f95c8e54499dfa69b80363e29d31730
--   TG_REACHED_EARLIER en d122551b3758832062753258199254ce
--   TG_REACHED_EARLIER ko 902c2e909833bdad5fbbd52ae0ac7a38
--   TG_REACHED_EARLIER zh 8fd5708275c111b016075a444b82011f
--   TG_REACHED_EARLIER ru 3224c12eee0307385c1bc05944dc5568
--   TG_ALERTS_ON_AGAIN en 4568894a7d54194e9d54369b3bc2702f
--   TG_ALERTS_ON_AGAIN ko b4ee5e862dfb289593c943f9744347f0
--   TG_ALERTS_ON_AGAIN zh aa99affeb7d0f4cac2c8bff50b0ffbaf
--   TG_ALERTS_ON_AGAIN ru 7f5b25e54c2c15b9be43bc2cc373d7f7
--   EMAIL_FAILED_BODY_UNTIL en 12f87cc63e8f1b0d62d697fb1ea6bd20
--   EMAIL_FAILED_BODY_UNTIL ko 8c63f0fe2ca004985f5dbe2b9929bd8e
--   EMAIL_FAILED_BODY_UNTIL zh 16c22d2b864a322ed4d221cff51a8949
--   EMAIL_FAILED_BODY_UNTIL ru 37f59ef296ab99649fe39bf3e036ea40
--   PAYMENT_FAILED_BANNER_UNTIL en b3cddaa4639ffbd9611cf24fe7fdf2ae
--   PAYMENT_FAILED_BANNER_UNTIL ko fa8b0790d8020edf130ebfa4f26244b7
--   PAYMENT_FAILED_BANNER_UNTIL zh 1fee07fd175574f48488d29de4701f3b
--   PAYMENT_FAILED_BANNER_UNTIL ru 9c96eccedc24e688fbf8ff9170b8b6f6
--   PAYMENT_FAILED_BANNER_ENDED en 58142d0cbb433d5da7836d7c3bdc8eb6
--   PAYMENT_FAILED_BANNER_ENDED ko 367188d5a6396381a4f7e9d6bf7016ab
--   PAYMENT_FAILED_BANNER_ENDED zh 4b9aa0242ebd232dd793f87c8f2ed7a5
--   PAYMENT_FAILED_BANNER_ENDED ru d8b5c85939435b5db7ec09872938798a
--   NO_TRIAL_NOTICE en 7789485ab5a2fe5a3ee6123f0b36a0d0
--   NO_TRIAL_NOTICE ko 9038822f788693110324440d1aa222cb
--   NO_TRIAL_NOTICE zh fbe0a7add6e8347519c9fb8c24c02a63
--   NO_TRIAL_NOTICE ru 39e7dd69b830dbec0c1acd7467d1702e
--   EMAIL_WELCOME_BODY_FREE en aaa8226dc48071b3207e78a1d9ba1425
--   EMAIL_WELCOME_BODY_FREE ko 21c934c0eaeba076e8c462edc6eee990
--   EMAIL_WELCOME_BODY_FREE zh 0390af5f9120bb371adb2508f53bc253
--   EMAIL_WELCOME_BODY_FREE ru 4367eb745f37529d2ae1f657ee3ef9b4

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('TG_PRICE_IS_ABOVE','en','📈 Price is above'),
  ('TG_PRICE_IS_ABOVE','ko','📈 가격이 다음 수준보다 높음:'),
  ('TG_PRICE_IS_ABOVE','zh','📈 价格高于'),
  ('TG_PRICE_IS_ABOVE','ru','📈 Цена выше'),
  ('TG_PRICE_IS_BELOW','en','📉 Price is below'),
  ('TG_PRICE_IS_BELOW','ko','📉 가격이 다음 수준보다 낮음:'),
  ('TG_PRICE_IS_BELOW','zh','📉 价格低于'),
  ('TG_PRICE_IS_BELOW','ru','📉 Цена ниже'),
  ('TG_REACHED_EARLIER','en','The level was reached earlier.'),
  ('TG_REACHED_EARLIER','ko','이 수준에는 이전에 도달했습니다.'),
  ('TG_REACHED_EARLIER','zh','价格此前已到达该水平。'),
  ('TG_REACHED_EARLIER','ru','Этот уровень был достигнут раньше.'),
  ('TG_ALERTS_ON_AGAIN','en','Your Telegram alerts are on again.'),
  ('TG_ALERTS_ON_AGAIN','ko','텔레그램 알림이 다시 켜졌습니다.'),
  ('TG_ALERTS_ON_AGAIN','zh','您的 Telegram 提醒已重新开启。'),
  ('TG_ALERTS_ON_AGAIN','ru','Оповещения в Telegram снова включены.'),
  ('EMAIL_FAILED_BODY_UNTIL','en','Update your card to keep Pro. If the renewal stays unpaid, Pro ends on {day} at {time} and your account moves to the Free plan.'),
  ('EMAIL_FAILED_BODY_UNTIL','ko','Pro를 유지하려면 카드 정보를 업데이트해 주세요. 갱신 결제가 계속 되지 않으면 Pro는 {day} {time}에 끝나고 계정이 무료 플랜으로 전환됩니다.'),
  ('EMAIL_FAILED_BODY_UNTIL','zh','请更新银行卡以保留 Pro。若续费一直未支付，Pro 将于 {day} {time} 结束，您的账户将转为免费版。'),
  ('EMAIL_FAILED_BODY_UNTIL','ru','Обновите карту, чтобы сохранить Pro. Если продление так и не будет оплачено, Pro закончится {day} в {time}, и аккаунт перейдёт на бесплатный тариф.'),
  ('PAYMENT_FAILED_BANNER_UNTIL','en','Payment failed. If it stays unpaid, Pro ends on {date}.'),
  ('PAYMENT_FAILED_BANNER_UNTIL','ko','결제에 실패했습니다. 계속 결제되지 않으면 Pro는 {date}에 끝납니다.'),
  ('PAYMENT_FAILED_BANNER_UNTIL','zh','付款失败。若一直未支付，Pro 将于 {date} 结束。'),
  ('PAYMENT_FAILED_BANNER_UNTIL','ru','Платёж не прошёл. Если оплата так и не пройдёт, Pro закончится {date}.'),
  ('PAYMENT_FAILED_BANNER_ENDED','en','Payment failed and Pro has ended. Updating your card lets the renewal go through.'),
  ('PAYMENT_FAILED_BANNER_ENDED','ko','결제에 실패해 Pro가 끝났습니다. 카드 정보를 업데이트하면 갱신 결제가 진행됩니다.'),
  ('PAYMENT_FAILED_BANNER_ENDED','zh','付款失败，Pro 已结束。更新银行卡后即可完成续费。'),
  ('PAYMENT_FAILED_BANNER_ENDED','ru','Платёж не прошёл, и Pro закончился. После обновления карты продление пройдёт.'),
  ('NO_TRIAL_NOTICE','en','You''re on Free: this email address does not get a free trial.'),
  ('NO_TRIAL_NOTICE','ko','지금은 Free입니다: 이 이메일 주소로는 무료 체험을 받을 수 없습니다.'),
  ('NO_TRIAL_NOTICE','zh','您现在使用 Free：此邮箱地址不提供免费试用。'),
  ('NO_TRIAL_NOTICE','ru','Вы на тарифе Free: для этого адреса электронной почты бесплатный пробный период не предоставляется.'),
  ('EMAIL_WELCOME_BODY_FREE','en','Your account is ready. You are on the Free plan: charts and signals on the 30 minute and higher timeframes, and strategy signals on BTC, ETH and SOL. This email address does not get a free trial.'),
  ('EMAIL_WELCOME_BODY_FREE','ko','계정이 준비되었습니다. 무료 플랜을 이용 중입니다: 30분 이상 시간대의 차트와 시그널, 그리고 BTC, ETH, SOL 전략 신호. 이 이메일 주소로는 무료 체험을 받을 수 없습니다.'),
  ('EMAIL_WELCOME_BODY_FREE','zh','您的账户已就绪。您使用的是免费方案：30 分钟及以上周期的图表与信号，以及 BTC、ETH 和 SOL 的策略信号。此邮箱地址不提供免费试用。'),
  ('EMAIL_WELCOME_BODY_FREE','ru','Ваш аккаунт готов. Вы на бесплатном тарифе: графики и сигналы на таймфреймах от 30 минут и выше и сигналы стратегий по BTC, ETH и SOL. Для этого адреса электронной почты бесплатный пробный период не предоставляется.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('TG_PRICE_IS_ABOVE','en','📈 Price is above'),
  ('TG_PRICE_IS_ABOVE','ko','📈 가격이 다음 수준보다 높음:'),
  ('TG_PRICE_IS_ABOVE','zh','📈 价格高于'),
  ('TG_PRICE_IS_ABOVE','ru','📈 Цена выше'),
  ('TG_PRICE_IS_BELOW','en','📉 Price is below'),
  ('TG_PRICE_IS_BELOW','ko','📉 가격이 다음 수준보다 낮음:'),
  ('TG_PRICE_IS_BELOW','zh','📉 价格低于'),
  ('TG_PRICE_IS_BELOW','ru','📉 Цена ниже'),
  ('TG_REACHED_EARLIER','en','The level was reached earlier.'),
  ('TG_REACHED_EARLIER','ko','이 수준에는 이전에 도달했습니다.'),
  ('TG_REACHED_EARLIER','zh','价格此前已到达该水平。'),
  ('TG_REACHED_EARLIER','ru','Этот уровень был достигнут раньше.'),
  ('TG_ALERTS_ON_AGAIN','en','Your Telegram alerts are on again.'),
  ('TG_ALERTS_ON_AGAIN','ko','텔레그램 알림이 다시 켜졌습니다.'),
  ('TG_ALERTS_ON_AGAIN','zh','您的 Telegram 提醒已重新开启。'),
  ('TG_ALERTS_ON_AGAIN','ru','Оповещения в Telegram снова включены.'),
  ('EMAIL_FAILED_BODY_UNTIL','en','Update your card to keep Pro. If the renewal stays unpaid, Pro ends on {day} at {time} and your account moves to the Free plan.'),
  ('EMAIL_FAILED_BODY_UNTIL','ko','Pro를 유지하려면 카드 정보를 업데이트해 주세요. 갱신 결제가 계속 되지 않으면 Pro는 {day} {time}에 끝나고 계정이 무료 플랜으로 전환됩니다.'),
  ('EMAIL_FAILED_BODY_UNTIL','zh','请更新银行卡以保留 Pro。若续费一直未支付，Pro 将于 {day} {time} 结束，您的账户将转为免费版。'),
  ('EMAIL_FAILED_BODY_UNTIL','ru','Обновите карту, чтобы сохранить Pro. Если продление так и не будет оплачено, Pro закончится {day} в {time}, и аккаунт перейдёт на бесплатный тариф.'),
  ('PAYMENT_FAILED_BANNER_UNTIL','en','Payment failed. If it stays unpaid, Pro ends on {date}.'),
  ('PAYMENT_FAILED_BANNER_UNTIL','ko','결제에 실패했습니다. 계속 결제되지 않으면 Pro는 {date}에 끝납니다.'),
  ('PAYMENT_FAILED_BANNER_UNTIL','zh','付款失败。若一直未支付，Pro 将于 {date} 结束。'),
  ('PAYMENT_FAILED_BANNER_UNTIL','ru','Платёж не прошёл. Если оплата так и не пройдёт, Pro закончится {date}.'),
  ('PAYMENT_FAILED_BANNER_ENDED','en','Payment failed and Pro has ended. Updating your card lets the renewal go through.'),
  ('PAYMENT_FAILED_BANNER_ENDED','ko','결제에 실패해 Pro가 끝났습니다. 카드 정보를 업데이트하면 갱신 결제가 진행됩니다.'),
  ('PAYMENT_FAILED_BANNER_ENDED','zh','付款失败，Pro 已结束。更新银行卡后即可完成续费。'),
  ('PAYMENT_FAILED_BANNER_ENDED','ru','Платёж не прошёл, и Pro закончился. После обновления карты продление пройдёт.'),
  ('NO_TRIAL_NOTICE','en','You''re on Free: this email address does not get a free trial.'),
  ('NO_TRIAL_NOTICE','ko','지금은 Free입니다: 이 이메일 주소로는 무료 체험을 받을 수 없습니다.'),
  ('NO_TRIAL_NOTICE','zh','您现在使用 Free：此邮箱地址不提供免费试用。'),
  ('NO_TRIAL_NOTICE','ru','Вы на тарифе Free: для этого адреса электронной почты бесплатный пробный период не предоставляется.'),
  ('EMAIL_WELCOME_BODY_FREE','en','Your account is ready. You are on the Free plan: charts and signals on the 30 minute and higher timeframes, and strategy signals on BTC, ETH and SOL. This email address does not get a free trial.'),
  ('EMAIL_WELCOME_BODY_FREE','ko','계정이 준비되었습니다. 무료 플랜을 이용 중입니다: 30분 이상 시간대의 차트와 시그널, 그리고 BTC, ETH, SOL 전략 신호. 이 이메일 주소로는 무료 체험을 받을 수 없습니다.'),
  ('EMAIL_WELCOME_BODY_FREE','zh','您的账户已就绪。您使用的是免费方案：30 分钟及以上周期的图表与信号，以及 BTC、ETH 和 SOL 的策略信号。此邮箱地址不提供免费试用。'),
  ('EMAIL_WELCOME_BODY_FREE','ru','Ваш аккаунт готов. Вы на бесплатном тарифе: графики и сигналы на таймфреймах от 30 минут и выше и сигналы стратегий по BTC, ETH и SOL. Для этого адреса электронной почты бесплатный пробный период не предоставляется.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
