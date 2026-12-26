-- APPLIED 2026-12-24, prod and dev.
-- PART 1 OF 2 OF THE UPGRADE PAGE WORDS: SAFE ON THE CODE THAT IS LIVE TODAY, apply at once, no deploy needed (PM 2026-12-24). Three keys the live page already reads, text swaps only, no placeholder, no new key: UPGRADE_WHOP_FINAL_NOTE and UPGRADE_WHOP_CHECKOUT_NOTE (the code default already says this since d880f85f5, 2026-11-06; production still says "All sales are final.", which the Terms contradict, because no migration ever carried the new default) and UPGRADE_PURCHASE_TERMS_NOTE ("Payments are final" becomes "The Refund Policy covers cancellation, billing errors and the EU right of withdrawal."). Part 2 is 20261224e.
-- ko, zh, ru and ar are AI-drafted from each language's existing lines for these keys. md5(value) per row, for the check after applying:
--   UPGRADE_WHOP_FINAL_NOTE            en 1f226882847368cedeac00918afa7267
--   UPGRADE_WHOP_FINAL_NOTE            ko be756a598e1b2a01bfaa4c4348b00520
--   UPGRADE_WHOP_FINAL_NOTE            zh ba01f95dbdf8e297f2ac6d5a793b90e5
--   UPGRADE_WHOP_FINAL_NOTE            ru 8f0a3f1e1388ce20d6bdbfcbc956b4cc
--   UPGRADE_WHOP_FINAL_NOTE            ar c6fe4485a8674cb11af3be2bfaa99c71
--   UPGRADE_WHOP_CHECKOUT_NOTE         en aebd85565c9cd20b2211cf235bda8cab
--   UPGRADE_WHOP_CHECKOUT_NOTE         ko 14a31d20fa6b8838e34605adf1453be4
--   UPGRADE_WHOP_CHECKOUT_NOTE         zh 30d5974ec171e3c569eca69fc24b6b38
--   UPGRADE_WHOP_CHECKOUT_NOTE         ru dac7ff441e4b7e7a8fe02742d70c77ff
--   UPGRADE_WHOP_CHECKOUT_NOTE         ar d8f85c30e024ae81f4ac30af568490bb
--   UPGRADE_PURCHASE_TERMS_NOTE        en 334cecd3ae112d23fa299351ed73abde
--   UPGRADE_PURCHASE_TERMS_NOTE        ko b7fb345b70eb5eacac1c3499545eeb49
--   UPGRADE_PURCHASE_TERMS_NOTE        zh 939ddde40bb9d5408b31c224a18baa83
--   UPGRADE_PURCHASE_TERMS_NOTE        ru c7a91b9e3f69b589b5d473c066e62a8c
--   UPGRADE_PURCHASE_TERMS_NOTE        ar 34a4bd879b205d7adf5585ce45adb207

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('UPGRADE_WHOP_FINAL_NOTE','en','Part-used billing periods aren''t generally refunded. See our Refund Policy.'),
  ('UPGRADE_WHOP_FINAL_NOTE','ko','일부만 사용한 결제 기간은 일반적으로 환불되지 않습니다. 환불 정책을 확인하세요.'),
  ('UPGRADE_WHOP_FINAL_NOTE','zh','已部分使用的计费周期通常不予退款。请参阅我们的退款政策。'),
  ('UPGRADE_WHOP_FINAL_NOTE','ru','Частично использованные расчётные периоды, как правило, не возвращаются. См. нашу Политику возврата.'),
  ('UPGRADE_WHOP_FINAL_NOTE','ar','لا تُردّ عادةً مبالغ فترات الفوترة المستخدمة جزئيًا. راجع سياسة الاسترداد.'),
  ('UPGRADE_WHOP_CHECKOUT_NOTE','en','You''ll finish paying on Whop. Part-used billing periods aren''t generally refunded - see our Refund Policy.'),
  ('UPGRADE_WHOP_CHECKOUT_NOTE','ko','결제는 Whop에서 완료됩니다. 일부만 사용한 결제 기간은 일반적으로 환불되지 않습니다 - 환불 정책을 확인하세요.'),
  ('UPGRADE_WHOP_CHECKOUT_NOTE','zh','您将在 Whop 上完成支付。已部分使用的计费周期通常不予退款 - 请参阅我们的退款政策。'),
  ('UPGRADE_WHOP_CHECKOUT_NOTE','ru','Оплата завершается на Whop. Частично использованные расчётные периоды, как правило, не возвращаются - см. нашу Политику возврата.'),
  ('UPGRADE_WHOP_CHECKOUT_NOTE','ar','ستُكمل الدفع على Whop. لا تُردّ عادةً مبالغ فترات الفوترة المستخدمة جزئيًا - راجع سياسة الاسترداد.'),
  ('UPGRADE_PURCHASE_TERMS_NOTE','en','Your subscription starts once your payment is recorded and runs for the period you chose. The Refund Policy covers cancellation, billing errors and the EU right of withdrawal.'),
  ('UPGRADE_PURCHASE_TERMS_NOTE','ko','구독은 결제가 기록되면 시작되어 선택하신 기간 동안 유지됩니다. 환불 정책에서 취소, 청구 오류, EU 청약 철회권을 다룹니다.'),
  ('UPGRADE_PURCHASE_TERMS_NOTE','zh','您的订阅在付款被记录后开始，并持续您所选择的周期。退款政策涵盖取消事宜、账单错误以及欧盟撤回权。'),
  ('UPGRADE_PURCHASE_TERMS_NOTE','ru','Ваша подписка начинается после того, как платёж зафиксирован, и действует выбранный вами период. Политика возврата описывает отмену, ошибки списания и право клиентов из ЕС на отказ от договора.'),
  ('UPGRADE_PURCHASE_TERMS_NOTE','ar','يبدأ اشتراكك بعد تسجيل الدفع ويستمر للمدة التي اخترتها. تغطي سياسة الاسترداد الإلغاء وأخطاء الفوترة وحق الانسحاب في الاتحاد الأوروبي.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('UPGRADE_WHOP_FINAL_NOTE','en','Part-used billing periods aren''t generally refunded. See our Refund Policy.'),
  ('UPGRADE_WHOP_FINAL_NOTE','ko','일부만 사용한 결제 기간은 일반적으로 환불되지 않습니다. 환불 정책을 확인하세요.'),
  ('UPGRADE_WHOP_FINAL_NOTE','zh','已部分使用的计费周期通常不予退款。请参阅我们的退款政策。'),
  ('UPGRADE_WHOP_FINAL_NOTE','ru','Частично использованные расчётные периоды, как правило, не возвращаются. См. нашу Политику возврата.'),
  ('UPGRADE_WHOP_FINAL_NOTE','ar','لا تُردّ عادةً مبالغ فترات الفوترة المستخدمة جزئيًا. راجع سياسة الاسترداد.'),
  ('UPGRADE_WHOP_CHECKOUT_NOTE','en','You''ll finish paying on Whop. Part-used billing periods aren''t generally refunded - see our Refund Policy.'),
  ('UPGRADE_WHOP_CHECKOUT_NOTE','ko','결제는 Whop에서 완료됩니다. 일부만 사용한 결제 기간은 일반적으로 환불되지 않습니다 - 환불 정책을 확인하세요.'),
  ('UPGRADE_WHOP_CHECKOUT_NOTE','zh','您将在 Whop 上完成支付。已部分使用的计费周期通常不予退款 - 请参阅我们的退款政策。'),
  ('UPGRADE_WHOP_CHECKOUT_NOTE','ru','Оплата завершается на Whop. Частично использованные расчётные периоды, как правило, не возвращаются - см. нашу Политику возврата.'),
  ('UPGRADE_WHOP_CHECKOUT_NOTE','ar','ستُكمل الدفع على Whop. لا تُردّ عادةً مبالغ فترات الفوترة المستخدمة جزئيًا - راجع سياسة الاسترداد.'),
  ('UPGRADE_PURCHASE_TERMS_NOTE','en','Your subscription starts once your payment is recorded and runs for the period you chose. The Refund Policy covers cancellation, billing errors and the EU right of withdrawal.'),
  ('UPGRADE_PURCHASE_TERMS_NOTE','ko','구독은 결제가 기록되면 시작되어 선택하신 기간 동안 유지됩니다. 환불 정책에서 취소, 청구 오류, EU 청약 철회권을 다룹니다.'),
  ('UPGRADE_PURCHASE_TERMS_NOTE','zh','您的订阅在付款被记录后开始，并持续您所选择的周期。退款政策涵盖取消事宜、账单错误以及欧盟撤回权。'),
  ('UPGRADE_PURCHASE_TERMS_NOTE','ru','Ваша подписка начинается после того, как платёж зафиксирован, и действует выбранный вами период. Политика возврата описывает отмену, ошибки списания и право клиентов из ЕС на отказ от договора.'),
  ('UPGRADE_PURCHASE_TERMS_NOTE','ar','يبدأ اشتراكك بعد تسجيل الدفع ويستمر للمدة التي اخترتها. تغطي سياسة الاسترداد الإلغاء وأخطاء الفوترة وحق الانسحاب في الاتحاد الأوروبي.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
