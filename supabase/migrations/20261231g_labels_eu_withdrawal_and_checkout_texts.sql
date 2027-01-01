-- NOT YET APPLIED TO ANY DATABASE. Held with the next release (PM order 31 Dec, item 5); NOT for this release's DEV or PROD. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- EU, EEA and UK 14-day withdrawal (support address only), the Terms' refund and billing lines, the purchase note, the renewal and tax lines above the pay form, and two Privacy texts. Owner's English via PM; ko zh ru ar by Dev, ar only where the key already has an ar row. Upsert only. Also (PM, 31 Dec): the EU section title, a sentence at the end of the Refund "no refunds" and "cancellation" bodies and of the FAQ cancel answer, and the delete-account line.
-- New key: UPGRADE_CHECKOUT_TAX_NOTE (en ko zh ru). Rewritten: the other thirteen keys (old en values below; the old ko/zh/ru/ar values are in PROD lhq_labels, read 31 Dec; ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED first arrives with this release, 20261230e).
-- The en rows equal the shipped default of join/next-release-1231.
-- THE VALUES THESE ROWS REPLACE:
--   REFUND_SECTION_EU_WITHDRAWAL_BODY en: Consumers in the European Union normally have 14 days to withdraw from an online purchase without giving a reason. Digital services are treated differently: once you have asked for the service to start and it has been supplied, that right ends. Subscribing to LiquidityHQ gives you access to it, so for the period you are already in, the 14-day right will usually no longer apply. If you subscribed within the last 14 days and you believe the right still applies to you, write to support@liquidity-hq.com with your purchase details and we will deal with your case individually. Nothing in this policy removes a right that the law in your country gives you. This is our own plain-English summary of the rule.
--   REFUND_SECTION_EU_WITHDRAWAL_BODY ko: (none, new)
--   REFUND_SECTION_EU_WITHDRAWAL_BODY zh: (none, new)
--   REFUND_SECTION_EU_WITHDRAWAL_BODY ru: (none, new)
--   TERMS_SECTION_REFUNDS_BODY en: Because cancelling always preserves the paid time you have already bought, we do not generally refund part-used billing periods. If something has gone wrong - you were charged in error, charged after cancelling, or the service was unavailable for a sustained period - contact support@liquidity-hq.com and we will put it right. We handle these case by case and in good faith. Where the law in your country gives you a right to a refund or a cooling-off period, that right applies and nothing here removes it. Refunds, where agreed, are issued through Whop to the original payment method.
--   TERMS_SECTION_REFUNDS_BODY ko: (none, new)
--   TERMS_SECTION_REFUNDS_BODY zh: (none, new)
--   TERMS_SECTION_REFUNDS_BODY ru: (none, new)
--   TERMS_SECTION_BILLING_BODY en: Payments are processed by Whop, which acts as the merchant of record for your purchase. Your payment details are handled by Whop and their processors; we never see or store your card or bank details. Subscriptions renew automatically at the end of each billing period, at the then-current price, until cancelled. By subscribing you authorise that recurring charge. If a payment fails, your access may be suspended until payment succeeds. We may retry a failed payment.
--   TERMS_SECTION_BILLING_BODY ko: (none, new)
--   TERMS_SECTION_BILLING_BODY zh: (none, new)
--   TERMS_SECTION_BILLING_BODY ru: (none, new)
--   UPGRADE_PURCHASE_TERMS_NOTE en: Your subscription starts once your payment is recorded and runs for the period you chose. The Refund Policy covers cancellation, billing errors and the EU right of withdrawal.
--   UPGRADE_PURCHASE_TERMS_NOTE ko: (none, new)
--   UPGRADE_PURCHASE_TERMS_NOTE zh: (none, new)
--   UPGRADE_PURCHASE_TERMS_NOTE ru: (none, new)
--   UPGRADE_PURCHASE_TERMS_NOTE ar: (none, new)
--   UPGRADE_RENEWAL_NOTE_MONTHLY en: Renews at {price} every month until you cancel in Settings. You keep Pro until the paid time ends.
--   UPGRADE_RENEWAL_NOTE_MONTHLY ko: (none, new)
--   UPGRADE_RENEWAL_NOTE_MONTHLY zh: (none, new)
--   UPGRADE_RENEWAL_NOTE_MONTHLY ru: (none, new)
--   UPGRADE_RENEWAL_NOTE_MONTHLY ar: (none, new)
--   UPGRADE_RENEWAL_NOTE_ANNUAL en: Renews at {price} every year until you cancel in Settings. You keep Pro until the paid time ends.
--   UPGRADE_RENEWAL_NOTE_ANNUAL ko: (none, new)
--   UPGRADE_RENEWAL_NOTE_ANNUAL zh: (none, new)
--   UPGRADE_RENEWAL_NOTE_ANNUAL ru: (none, new)
--   UPGRADE_RENEWAL_NOTE_ANNUAL ar: (none, new)
--   UPGRADE_CHECKOUT_TAX_NOTE en: (none, new)
--   UPGRADE_CHECKOUT_TAX_NOTE ko: (none, new)
--   UPGRADE_CHECKOUT_TAX_NOTE zh: (none, new)
--   UPGRADE_CHECKOUT_TAX_NOTE ru: (none, new)
--   PRIVACY_SECTION_INTERNATIONAL_USERS_BODY en: Your data may be transferred to and processed outside your own country by our hosting and service providers. By using the Platform, you consent to this transfer.
--   PRIVACY_SECTION_INTERNATIONAL_USERS_BODY ko: (none, new)
--   PRIVACY_SECTION_INTERNATIONAL_USERS_BODY zh: (none, new)
--   PRIVACY_SECTION_INTERNATIONAL_USERS_BODY ru: (none, new)
--   PRIVACY_SECTION_INTERNATIONAL_USERS_BODY ar: (none, new)
--   PRIVACY_SECTION_DATA_RETENTION_BODY en: We retain your account data for as long as your account is active. You can delete your account yourself in Settings: your data is removed from the app at once. Payment records are kept as tax law requires, and copies inside our backups disappear when those backups expire, within about 14 days. To prevent repeat free trials we keep a one-way fingerprint of the email address; it cannot be turned back into the address.
--   PRIVACY_SECTION_DATA_RETENTION_BODY ko: (none, new)
--   PRIVACY_SECTION_DATA_RETENTION_BODY zh: (none, new)
--   PRIVACY_SECTION_DATA_RETENTION_BODY ru: (none, new)
--   PRIVACY_SECTION_DATA_RETENTION_BODY ar: (none, new)
--   REFUND_SECTION_EU_WITHDRAWAL_TITLE en: EU customers: your right of withdrawal
--   REFUND_SECTION_EU_WITHDRAWAL_TITLE ko: (none, new)
--   REFUND_SECTION_EU_WITHDRAWAL_TITLE zh: (none, new)
--   REFUND_SECTION_EU_WITHDRAWAL_TITLE ru: (none, new)
--   REFUND_SECTION_NO_REFUNDS_BODY2 en: We do not generally refund part-used billing periods. Once a billing period has started, we do not refund it in full or in part if you cancel partway through, forget to cancel, or simply don't use the service. The cases we do put right are listed under "Billing errors and service problems" below.
--   REFUND_SECTION_NO_REFUNDS_BODY2 ko: (none, new)
--   REFUND_SECTION_NO_REFUNDS_BODY2 zh: (none, new)
--   REFUND_SECTION_NO_REFUNDS_BODY2 ru: (none, new)
--   REFUND_SECTION_NO_REFUNDS_BODY2 ar: (none, new)
--   REFUND_SECTION_CANCELLATION_BODY en: You can cancel your Pro subscription at any time. Cancelling stops future billing but does not refund the current period - you keep full Pro access until the end of the period you already paid for, then your account moves to the Free plan.
--   REFUND_SECTION_CANCELLATION_BODY ko: (none, new)
--   REFUND_SECTION_CANCELLATION_BODY zh: (none, new)
--   REFUND_SECTION_CANCELLATION_BODY ru: (none, new)
--   FAQ_Q_CANCEL_PLAN_A en: Cancel from the Subscription section of Settings. You keep Pro until the end of the period you already paid for - no partial refunds, nothing else to do.
--   FAQ_Q_CANCEL_PLAN_A ko: (none, new)
--   FAQ_Q_CANCEL_PLAN_A zh: (none, new)
--   FAQ_Q_CANCEL_PLAN_A ru: (none, new)
--   FAQ_Q_CANCEL_PLAN_A ar: (none, new)
--   ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED en: The paid time that is left is not refunded.
--   ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED ko: (none, new)
--   ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED zh: (none, new)
--   ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED ru: (none, new)
-- md5 of each value:
--   REFUND_SECTION_EU_WITHDRAWAL_BODY en 187129e05c6b142073e2e8d7283899b5
--   REFUND_SECTION_EU_WITHDRAWAL_BODY ko 0e8a203ccc81323f012c6dc30ff7dcb0
--   REFUND_SECTION_EU_WITHDRAWAL_BODY zh 5788d2f3da979cd4b393ed369bc6aa97
--   REFUND_SECTION_EU_WITHDRAWAL_BODY ru a494f9f14399d227648ee10ea5167484
--   TERMS_SECTION_REFUNDS_BODY en 45bc3e8963dcd2f09014590b020abe1a
--   TERMS_SECTION_REFUNDS_BODY ko 1b6a600f8473b0ebb9748eb553b9f50f
--   TERMS_SECTION_REFUNDS_BODY zh 7de4e6b6063ddbc04dab95cfcc749aea
--   TERMS_SECTION_REFUNDS_BODY ru cff06e55b4b2830c99eceae13cbd848c
--   TERMS_SECTION_BILLING_BODY en 6ffae1b210eb95d5540c2a87cc54d520
--   TERMS_SECTION_BILLING_BODY ko e9fe9f3dc12f2daca5681cc7ec2233a2
--   TERMS_SECTION_BILLING_BODY zh d2bccf239767730491f872d3525403ee
--   TERMS_SECTION_BILLING_BODY ru 442bbf396109a4ea7f28369dd34a0343
--   UPGRADE_PURCHASE_TERMS_NOTE en 543ffc33c01fc1a7f6aa0131703490a0
--   UPGRADE_PURCHASE_TERMS_NOTE ko b910bbe4d8890da5bdd4de3afadf1ba9
--   UPGRADE_PURCHASE_TERMS_NOTE zh c0fd38d68b2f1c0199f3b0726ba81347
--   UPGRADE_PURCHASE_TERMS_NOTE ru f902daca9637371be7e929520458c48e
--   UPGRADE_PURCHASE_TERMS_NOTE ar b86a50623dde19a3adf52b09871d6d6d
--   UPGRADE_RENEWAL_NOTE_MONTHLY en 9da29293620430366b11d524d01c2a15
--   UPGRADE_RENEWAL_NOTE_MONTHLY ko 63078e40bf1cc6c40e414b3b9a52fada
--   UPGRADE_RENEWAL_NOTE_MONTHLY zh 54bce96f66091c0f0ca8e67aef637383
--   UPGRADE_RENEWAL_NOTE_MONTHLY ru 8a9de55317e9ed7aa38ee60df28bedfc
--   UPGRADE_RENEWAL_NOTE_MONTHLY ar 356cb7c4555f151d0b66efdc5c0f1209
--   UPGRADE_RENEWAL_NOTE_ANNUAL en 4635b364c0659ae605c811a358430a87
--   UPGRADE_RENEWAL_NOTE_ANNUAL ko a0cd53fbeeb924a7e2217e301af42357
--   UPGRADE_RENEWAL_NOTE_ANNUAL zh 0b5314837813828115863605e9331b75
--   UPGRADE_RENEWAL_NOTE_ANNUAL ru 58f102df050941be8ce85cdad833e00d
--   UPGRADE_RENEWAL_NOTE_ANNUAL ar 73bf785f2e936118877a3e95796f6854
--   UPGRADE_CHECKOUT_TAX_NOTE en f7ca8db687da864ee9bfeb5c964177de
--   UPGRADE_CHECKOUT_TAX_NOTE ko c00efaf41e42fdb6c77ab5e695cefcd0
--   UPGRADE_CHECKOUT_TAX_NOTE zh 1cc58f578dad9ea4524d0426a2393ad8
--   UPGRADE_CHECKOUT_TAX_NOTE ru 02ab04561f52568df28c12261523e530
--   PRIVACY_SECTION_INTERNATIONAL_USERS_BODY en 72356846061f93d2cb06aff5cf858ce6
--   PRIVACY_SECTION_INTERNATIONAL_USERS_BODY ko d0c9164b4c4ddd62494ac8b1a51822e4
--   PRIVACY_SECTION_INTERNATIONAL_USERS_BODY zh a7671cdc55562393e11054613d7895a0
--   PRIVACY_SECTION_INTERNATIONAL_USERS_BODY ru 551d3c4fb26c043d359e20ff0b264578
--   PRIVACY_SECTION_INTERNATIONAL_USERS_BODY ar 608f90d5ab81628974ef26bfb1adb0aa
--   PRIVACY_SECTION_DATA_RETENTION_BODY en 6d38d49bb568e1e361e0697e5508c8fd
--   PRIVACY_SECTION_DATA_RETENTION_BODY ko 9906f056b11254ecdb4157720131183d
--   PRIVACY_SECTION_DATA_RETENTION_BODY zh 12d860cb5cb2c8cce2f64934b00c6c24
--   PRIVACY_SECTION_DATA_RETENTION_BODY ru adc69442e02fd28ffc11a41f74b82636
--   PRIVACY_SECTION_DATA_RETENTION_BODY ar bb4b2c4a3e52dc55477c01514fd4ca47
--   REFUND_SECTION_EU_WITHDRAWAL_TITLE en f42c428516cfb90b38f68fce8cc52799
--   REFUND_SECTION_EU_WITHDRAWAL_TITLE ko edcfefe3978d7380d6a5a969aa3c4b8b
--   REFUND_SECTION_EU_WITHDRAWAL_TITLE zh a1d6f9b343590d849d055c5805d895bb
--   REFUND_SECTION_EU_WITHDRAWAL_TITLE ru 942b464951f550e99e54f95df8ebb849
--   REFUND_SECTION_NO_REFUNDS_BODY2 en bedd7fcf92733e301c94c0c370142bc2
--   REFUND_SECTION_NO_REFUNDS_BODY2 ko 3314e67f1b782c54a14a0cb5138469cd
--   REFUND_SECTION_NO_REFUNDS_BODY2 zh 8e52fbb4689d2a338bebf2609a97ac59
--   REFUND_SECTION_NO_REFUNDS_BODY2 ru 904ce44fdb9eb04f4a3e4ea4489f1e04
--   REFUND_SECTION_NO_REFUNDS_BODY2 ar 6d6578066cd8fe21359aef6d058f4a54
--   REFUND_SECTION_CANCELLATION_BODY en 2af5a95c4bb6f2081a2bd6a5707a7c6e
--   REFUND_SECTION_CANCELLATION_BODY ko dfcbfce3d66a1c582463975dd1d1e0ae
--   REFUND_SECTION_CANCELLATION_BODY zh 43b8bb03cf721c59863b39d327890677
--   REFUND_SECTION_CANCELLATION_BODY ru 88ca5f91b50eab12de9cb8a73c9a64fc
--   FAQ_Q_CANCEL_PLAN_A en ac96ec2fff1552d2cefc217cbd70b7d6
--   FAQ_Q_CANCEL_PLAN_A ko 932684ecaabaeedbe0d46f66bdf0fa52
--   FAQ_Q_CANCEL_PLAN_A zh c066cabf1f5dc9996e55b19abfcd80e4
--   FAQ_Q_CANCEL_PLAN_A ru ffba75a40ed1d933051822430de5cf02
--   FAQ_Q_CANCEL_PLAN_A ar 6c215322006c8cad032cfd91adc0168b
--   ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED en 1cf24d15075b7d67bc2b98e9f4b75169
--   ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED ko 7a84d322a2396ea3e4d99c8b7bd05d25
--   ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED zh 7e98ee727670204d146c96f4dc4e8899
--   ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED ru 4c87b74db54c1f1e4accf99c66591fc6

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('REFUND_SECTION_EU_WITHDRAWAL_BODY','en','If you live in the EU, the EEA or the UK, you can withdraw from your subscription within 14 days of your first payment, without giving a reason. Write to support@liquidity-hq.com. You asked us to start right away, so we keep the share of the price for the days you had Pro and return the rest through Whop to the payment method you used, within 14 days. Pro ends when you withdraw. Nothing in this policy removes a right that the law in your country gives you.'),
  ('REFUND_SECTION_EU_WITHDRAWAL_BODY','ko','EU, EEA 또는 영국에 거주하시는 경우, 첫 결제일로부터 14일 이내에 이유를 밝히지 않고 구독을 철회할 수 있습니다. support@liquidity-hq.com으로 연락해 주세요. 즉시 시작을 요청하셨으므로, Pro를 이용한 일수에 해당하는 금액은 공제하고 나머지는 14일 이내에 Whop을 통해 결제에 사용하신 수단으로 돌려드립니다. 철회하시면 Pro는 종료됩니다. 이 정책의 어떤 내용도 귀하의 국가 법률이 부여하는 권리를 박탈하지 않습니다.'),
  ('REFUND_SECTION_EU_WITHDRAWAL_BODY','zh','如果您居住在欧盟、欧洲经济区或英国，您可以在首次付款后 14 天内撤回订阅，无需说明理由。请写信至 support@liquidity-hq.com。由于您要求我们立即开始提供服务，我们将保留与您使用 Pro 天数对应的那部分价格，其余款项将在 14 天内通过 Whop 退回至您付款时使用的支付方式。您撤回后 Pro 即告结束。本政策中的任何内容均不会取消您所在国家的法律赋予您的权利。'),
  ('REFUND_SECTION_EU_WITHDRAWAL_BODY','ru','Если вы живёте в ЕС, ЕЭЗ или Великобритании, вы можете отказаться от подписки в течение 14 дней после первого платежа без объяснения причин. Напишите на support@liquidity-hq.com. Вы попросили нас начать сразу, поэтому мы оставляем часть цены за дни, когда у вас был Pro, а остальное в течение 14 дней возвращаем через Whop на тот способ оплаты, которым вы платили. Pro заканчивается, когда вы отказываетесь от подписки. Ничто в этой политике не отменяет права, которые вам даёт закон вашей страны.'),
  ('TERMS_SECTION_REFUNDS_BODY','en','Because cancelling always preserves the paid time you have already bought, we do not generally refund part-used billing periods. If something has gone wrong - you were charged in error, charged after cancelling, or the service was unavailable for a sustained period - contact support@liquidity-hq.com and we will put it right. We handle these case by case and in good faith. Where the law in your country gives you a right to a refund or a cooling-off period, that right applies and nothing here removes it. Refunds, where agreed, are issued through Whop to the original payment method. Customers in the EU, the EEA and the UK have a 14-day right of withdrawal, described in the Refund Policy.'),
  ('TERMS_SECTION_REFUNDS_BODY','ko','취소하더라도 이미 결제한 기간은 항상 유지되므로, 일부만 사용한 결제 기간에 대해서는 일반적으로 환불하지 않습니다. 오류로 결제되었거나, 취소 후에 결제되었거나, 서비스를 이용할 수 없는 상태가 장기간 이어진 등 문제가 있었다면 support@liquidity-hq.com으로 문의해 주세요. 바로잡겠습니다. 이러한 건은 사례별로 성실하게 처리합니다. 귀하가 거주하는 국가의 법률이 환불 또는 청약 철회 기간에 대한 권리를 부여하는 경우 그 권리가 적용되며, 본 약관의 어떤 내용도 이를 배제하지 않습니다. 합의된 환불은 Whop을 통해 원래의 결제 수단으로 지급됩니다. EU, EEA 및 영국의 고객에게는 환불 정책에 설명된 14일 철회권이 있습니다.'),
  ('TERMS_SECTION_REFUNDS_BODY','zh','由于取消后您已购买的付费时段始终保留，我们通常不会对已部分使用的计费周期退款。如果出现问题 - 例如被错误扣费、取消后仍被扣费，或服务长时间无法使用 - 请联系 support@liquidity-hq.com，我们会予以处理。我们会逐案并本着诚信原则处理这些情况。如果您所在国家/地区的法律赋予您获得退款或冷静期的权利，则该权利适用，本条款中的任何内容均不会取消该权利。如经同意退款，款项将通过 Whop 退回至原支付方式。欧盟、欧洲经济区和英国的客户享有 14 天撤回权，详见退款政策。'),
  ('TERMS_SECTION_REFUNDS_BODY','ru','Поскольку отмена всегда сохраняет уже оплаченное время, мы, как правило, не возвращаем деньги за частично использованные расчётные периоды. Если что-то пошло не так - вам по ошибке выставили счёт, списали деньги после отмены или сервис долго не работал, - напишите на support@liquidity-hq.com, и мы всё исправим. Мы рассматриваем такие случаи индивидуально и добросовестно. Если закон вашей страны даёт вам право на возврат или «период охлаждения», это право действует, и ничто в этом тексте его не отменяет. Возвраты, если они согласованы, осуществляются через Whop на исходный способ оплаты. У клиентов из ЕС, ЕЭЗ и Великобритании есть право отказаться от подписки в течение 14 дней, описанное в Политике возврата.'),
  ('TERMS_SECTION_BILLING_BODY','en','Payments are processed by Whop, which acts as the merchant of record for your purchase. Your payment details are handled by Whop and their processors; we never see or store your card or bank details. Subscriptions renew automatically at the end of each billing period, at the then-current price, until cancelled. By subscribing you authorise that recurring charge. If a payment fails, your access may be suspended until payment succeeds. We may retry a failed payment. Whop is the seller on your receipt and adds the tax that applies in your country.'),
  ('TERMS_SECTION_BILLING_BODY','ko','결제는 귀하의 구매에 대한 판매 주체(Merchant of Record) 역할을 하는 Whop이 처리합니다. 결제 정보는 Whop과 그 결제 대행사가 처리하며, 당사는 귀하의 카드 또는 은행 정보를 보거나 저장하지 않습니다. 구독은 취소하기 전까지 각 결제 기간이 끝날 때마다 그 시점의 가격으로 자동 갱신됩니다. 구독함으로써 귀하는 이 정기 결제를 승인합니다. 결제에 실패하면 결제가 성공할 때까지 이용이 중단될 수 있습니다. 당사는 실패한 결제를 다시 시도할 수 있습니다. 영수증에 표시되는 판매자는 Whop이며, 귀하의 국가에 적용되는 세금을 Whop이 더합니다.'),
  ('TERMS_SECTION_BILLING_BODY','zh','付款由 Whop 处理，Whop 是您此次购买的登记商户（merchant of record）。您的支付信息由 Whop 及其支付处理方负责处理；我们绝不会查看或存储您的银行卡或银行账户信息。订阅会在每个计费周期结束时按届时的价格自动续订，直至取消。订阅即表示您授权此类定期扣款。如果付款失败，您的访问权限可能会被暂停，直至付款成功。我们可能会重新尝试失败的付款。您收据上的卖方是 Whop，Whop 会加上您所在国家/地区适用的税费。'),
  ('TERMS_SECTION_BILLING_BODY','ru','Платежи обрабатывает Whop, выступающий продавцом по записи (merchant of record) для вашей покупки. Платёжные данные обрабатывают Whop и его процессоры; мы никогда не видим и не храним данные вашей карты или банковского счёта. Подписки автоматически продлеваются в конце каждого расчётного периода по действующей на тот момент цене, пока не будут отменены. Оформляя подписку, вы разрешаете такое регулярное списание. Если платёж не проходит, доступ может быть приостановлен до успешной оплаты. Мы можем повторить неудавшийся платёж. Продавец в вашем чеке - Whop, и он добавляет налог, который действует в вашей стране.'),
  ('UPGRADE_PURCHASE_TERMS_NOTE','en','Pro starts as soon as your payment is recorded. By paying, you ask us to start right away. Customers in the EU, the EEA and the UK can still withdraw within 14 days and pay only for the days used. Details are in the Refund Policy.'),
  ('UPGRADE_PURCHASE_TERMS_NOTE','ko','결제가 기록되는 즉시 Pro가 시작됩니다. 결제하시면 즉시 시작을 요청하시는 것입니다. EU, EEA 및 영국의 고객은 그래도 14일 이내에 철회할 수 있으며, 이용한 일수만큼만 지불합니다. 자세한 내용은 환불 정책에 있습니다.'),
  ('UPGRADE_PURCHASE_TERMS_NOTE','zh','付款一经记录，Pro 即刻开始。付款即表示您要求我们立即开始。欧盟、欧洲经济区和英国的客户仍可在 14 天内撤回，只需支付已使用天数的费用。详情请见退款政策。'),
  ('UPGRADE_PURCHASE_TERMS_NOTE','ru','Pro начинается, как только ваш платёж зафиксирован. Оплачивая, вы просите нас начать сразу. Клиенты из ЕС, ЕЭЗ и Великобритании всё равно могут отказаться в течение 14 дней и заплатить только за использованные дни. Подробности в Политике возврата.'),
  ('UPGRADE_PURCHASE_TERMS_NOTE','ar','يبدأ Pro فور تسجيل دفعتك. بالدفع، تطلب منا البدء فورًا. ولا يزال بإمكان العملاء في الاتحاد الأوروبي والمنطقة الاقتصادية الأوروبية والمملكة المتحدة الانسحاب خلال 14 يومًا ودفع ثمن الأيام المستخدمة فقط. التفاصيل في سياسة الاسترداد.'),
  ('UPGRADE_RENEWAL_NOTE_MONTHLY','en','Renews every month at {price} until you cancel. You can cancel anytime in Settings.'),
  ('UPGRADE_RENEWAL_NOTE_MONTHLY','ko','취소하기 전까지 매월 {price}에 갱신됩니다. 설정에서 언제든지 취소할 수 있습니다.'),
  ('UPGRADE_RENEWAL_NOTE_MONTHLY','zh','在您取消之前，每月以 {price} 续订。您可以随时在“设置”中取消。'),
  ('UPGRADE_RENEWAL_NOTE_MONTHLY','ru','Продлевается каждый месяц за {price}, пока вы не отмените подписку. Отменить можно в любой момент в настройках.'),
  ('UPGRADE_RENEWAL_NOTE_MONTHLY','ar','يتجدد كل شهر بسعر {price} حتى تلغي الاشتراك. يمكنك الإلغاء في أي وقت من الإعدادات.'),
  ('UPGRADE_RENEWAL_NOTE_ANNUAL','en','Renews every year at {price} until you cancel. You can cancel anytime in Settings.'),
  ('UPGRADE_RENEWAL_NOTE_ANNUAL','ko','취소하기 전까지 매년 {price}에 갱신됩니다. 설정에서 언제든지 취소할 수 있습니다.'),
  ('UPGRADE_RENEWAL_NOTE_ANNUAL','zh','在您取消之前，每年以 {price} 续订。您可以随时在“设置”中取消。'),
  ('UPGRADE_RENEWAL_NOTE_ANNUAL','ru','Продлевается каждый год за {price}, пока вы не отмените подписку. Отменить можно в любой момент в настройках.'),
  ('UPGRADE_RENEWAL_NOTE_ANNUAL','ar','يتجدد كل سنة بسعر {price} حتى تلغي الاشتراك. يمكنك الإلغاء في أي وقت من الإعدادات.'),
  ('UPGRADE_CHECKOUT_TAX_NOTE','en','Any tax for your country is shown at checkout before you pay.'),
  ('UPGRADE_CHECKOUT_TAX_NOTE','ko','귀하의 국가에 해당하는 세금은 결제하기 전에 결제 화면에 표시됩니다.'),
  ('UPGRADE_CHECKOUT_TAX_NOTE','zh','您所在国家/地区的任何税费都会在付款前于结账时显示。'),
  ('UPGRADE_CHECKOUT_TAX_NOTE','ru','Налог вашей страны, если он есть, показывается при оформлении до оплаты.'),
  ('PRIVACY_SECTION_INTERNATIONAL_USERS_BODY','en','Your account data is stored in South Korea and the site runs from Singapore. Our providers may also process it in other countries, under their data protection terms.'),
  ('PRIVACY_SECTION_INTERNATIONAL_USERS_BODY','ko','귀하의 계정 데이터는 대한민국에 저장되며, 사이트는 싱가포르에서 운영됩니다. 당사의 제공업체도 각자의 데이터 보호 조건에 따라 다른 국가에서 데이터를 처리할 수 있습니다.'),
  ('PRIVACY_SECTION_INTERNATIONAL_USERS_BODY','zh','您的账户数据存储在韩国，网站在新加坡运行。我们的服务提供商也可能根据其数据保护条款在其他国家/地区处理这些数据。'),
  ('PRIVACY_SECTION_INTERNATIONAL_USERS_BODY','ru','Данные вашего аккаунта хранятся в Южной Корее, а сайт работает из Сингапура. Наши поставщики также могут обрабатывать их в других странах на условиях своей защиты данных.'),
  ('PRIVACY_SECTION_INTERNATIONAL_USERS_BODY','ar','تُخزَّن بيانات حسابك في كوريا الجنوبية ويعمل الموقع من سنغافورة. وقد يعالجها مزودو خدماتنا أيضًا في بلدان أخرى وفق شروط حماية البيانات الخاصة بهم.'),
  ('PRIVACY_SECTION_DATA_RETENTION_BODY','en','We retain your account data for as long as your account is active. You can delete your account yourself in Settings: your data is removed from the app at once. Payment records, with the email address used to pay, are kept as long as tax law requires. Copies inside our backups disappear when those backups expire, within about 14 days. To prevent repeat free trials we keep a one-way fingerprint of the email address; it cannot be turned back into the address.'),
  ('PRIVACY_SECTION_DATA_RETENTION_BODY','ko','계정이 활성 상태인 동안 계정 데이터를 보관합니다. 설정에서 직접 계정을 삭제할 수 있으며, 삭제하면 앱에서 데이터가 즉시 제거됩니다. 결제 기록은 결제에 사용한 이메일 주소와 함께 세법이 요구하는 기간 동안 보관됩니다. 백업에 있는 사본은 해당 백업이 만료되는 약 14일 이내에 사라집니다. 무료 체험의 반복을 막기 위해 이메일 주소의 단방향 지문을 보관하며, 이 지문으로는 주소를 복원할 수 없습니다.'),
  ('PRIVACY_SECTION_DATA_RETENTION_BODY','zh','只要您的账户处于活跃状态，我们就会保留您的账户数据。您可以在“设置”中自行删除账户：您的数据会立即从应用中移除。付款记录连同付款所用的邮箱地址，会按税法要求的期限保留。备份中的副本会在备份过期后消失，大约在 14 天内。为防止重复领取免费试用，我们保留邮箱地址的单向指纹，该指纹无法还原为邮箱地址。'),
  ('PRIVACY_SECTION_DATA_RETENTION_BODY','ru','Мы храним данные вашего аккаунта, пока он активен. Вы можете сами удалить аккаунт в настройках: данные сразу удаляются из приложения. Платёжные записи вместе с адресом электронной почты, с которого была оплата, хранятся столько, сколько требует налоговое законодательство. Копии в наших резервных копиях исчезают, когда эти копии устаревают, примерно через 14 дней. Чтобы не допускать повторных бесплатных пробных периодов, мы храним односторонний отпечаток адреса электронной почты; по нему нельзя восстановить адрес.'),
  ('PRIVACY_SECTION_DATA_RETENTION_BODY','ar','نحتفظ ببيانات حسابك طالما كان حسابك نشطًا. يمكنك حذف حسابك بنفسك من الإعدادات: تُزال بياناتك من التطبيق فورًا. نحتفظ بسجلات الدفع، مع عنوان البريد الإلكتروني المستخدم في الدفع، طوال المدة التي يقتضيها قانون الضرائب. وتختفي النسخ الموجودة في نسخنا الاحتياطية عند انتهاء صلاحية تلك النسخ، خلال نحو 14 يومًا. ولمنع تكرار التجارب المجانية نحتفظ ببصمة أحادية الاتجاه للبريد الإلكتروني، ولا يمكن إعادتها إلى العنوان.'),
  ('REFUND_SECTION_EU_WITHDRAWAL_TITLE','en','EU, EEA and UK customers: your right of withdrawal'),
  ('REFUND_SECTION_EU_WITHDRAWAL_TITLE','ko','EU, EEA 및 영국 고객: 청약 철회권'),
  ('REFUND_SECTION_EU_WITHDRAWAL_TITLE','zh','欧盟、欧洲经济区和英国客户：您的撤回权'),
  ('REFUND_SECTION_EU_WITHDRAWAL_TITLE','ru','Клиенты из ЕС, ЕЭЗ и Великобритании: ваше право на отказ от договора'),
  ('REFUND_SECTION_NO_REFUNDS_BODY2','en','We do not generally refund part-used billing periods. Once a billing period has started, we do not refund it in full or in part if you cancel partway through, forget to cancel, or simply don''t use the service. The cases we do put right are listed under "Billing errors and service problems" below. Customers in the EU, the EEA and the UK can withdraw within 14 days of their first payment, as described below.'),
  ('REFUND_SECTION_NO_REFUNDS_BODY2','ko','사용 중인 결제 기간은 일반적으로 환불해 드리지 않습니다. 결제 기간이 시작된 후에는 기간 도중에 취소하거나, 취소를 잊었거나, 서비스를 이용하지 않은 경우 전액이든 일부든 환불하지 않습니다. 저희가 바로잡는 경우는 아래 "결제 오류와 서비스 문제"에 정리되어 있습니다. EU, EEA 및 영국의 고객은 아래에 설명된 대로 첫 결제 후 14일 이내에 철회할 수 있습니다.'),
  ('REFUND_SECTION_NO_REFUNDS_BODY2','zh','对已部分使用的计费周期，我们一般不退款。计费周期一旦开始，如果您在周期中途取消、忘记取消或只是没有使用服务，我们均不提供全额或部分退款。我们会纠正的情形列在下面的“计费错误与服务问题”中。欧盟、欧洲经济区和英国的客户可在首次付款后 14 天内撤回，详见下文。'),
  ('REFUND_SECTION_NO_REFUNDS_BODY2','ru','Мы, как правило, не возвращаем деньги за частично использованный расчётный период. Если расчётный период уже начался, мы не возвращаем деньги, полностью или частично, когда вы отменили подписку посреди периода, забыли отменить или просто не пользовались сервисом. Случаи, которые мы исправляем, перечислены ниже в разделе «Ошибки списания и проблемы с сервисом». Клиенты из ЕС, ЕЭЗ и Великобритании могут отказаться от подписки в течение 14 дней после первого платежа, как описано ниже.'),
  ('REFUND_SECTION_NO_REFUNDS_BODY2','ar','لا نعيد عادةً أموال فترات الفوترة المستخدمة جزئيًا. بعد بدء فترة الفوترة لا نعيد أموالها كليًا أو جزئيًا إذا ألغيت في منتصفها أو نسيت الإلغاء أو لم تستخدم الخدمة. الحالات التي نصححها مذكورة أدناه تحت «أخطاء الفوترة ومشكلات الخدمة». ويمكن للعملاء في الاتحاد الأوروبي والمنطقة الاقتصادية الأوروبية والمملكة المتحدة الانسحاب خلال 14 يومًا من أول دفعة، كما هو موضح أدناه.'),
  ('REFUND_SECTION_CANCELLATION_BODY','en','You can cancel your Pro subscription at any time. Cancelling stops future billing but does not refund the current period - you keep full Pro access until the end of the period you already paid for, then your account moves to the Free plan. This is separate from the 14-day right of withdrawal in the EU, the EEA and the UK, described below.'),
  ('REFUND_SECTION_CANCELLATION_BODY','ko','Pro 구독은 언제든지 취소할 수 있습니다. 취소하면 이후 결제는 중단되지만 현재 기간에 대한 환불은 이루어지지 않으며, 이미 결제한 기간이 끝날 때까지 Pro 기능을 모두 이용할 수 있고 이후 계정은 Free 플랜으로 전환됩니다. 이는 아래에 설명된 EU, EEA 및 영국의 14일 철회권과는 별개입니다.'),
  ('REFUND_SECTION_CANCELLATION_BODY','zh','您可以随时取消 Pro 订阅。取消后将停止后续扣费，但不会退还当前周期的费用 - 在已付费周期结束前，您仍可完整使用 Pro，之后账户转为 Free 套餐。这与下文所述欧盟、欧洲经济区和英国的 14 天撤回权是两回事。'),
  ('REFUND_SECTION_CANCELLATION_BODY','ru','Вы можете отменить подписку Pro в любое время. Отмена прекращает будущие списания, но не возвращает деньги за текущий период - полный доступ к Pro сохраняется до конца уже оплаченного периода, после чего аккаунт переходит на тариф Free. Это не связано с 14-дневным правом на отказ от договора в ЕС, ЕЭЗ и Великобритании, описанным ниже.'),
  ('FAQ_Q_CANCEL_PLAN_A','en','Cancel from the Subscription section of Settings. You keep Pro until the end of the period you already paid for - no partial refunds, nothing else to do. If you live in the EU, the EEA or the UK, you can withdraw within 14 days of your first payment. See the Refund Policy.'),
  ('FAQ_Q_CANCEL_PLAN_A','ko','설정의 구독 섹션에서 취소하세요. 이미 결제한 기간이 끝날 때까지 Pro가 유지되며, 부분 환불은 없고 다른 조치는 필요 없습니다. EU, EEA 또는 영국에 거주하시는 경우 첫 결제 후 14일 이내에 철회할 수 있습니다. 환불 정책을 참고하세요.'),
  ('FAQ_Q_CANCEL_PLAN_A','zh','请在“设置”的订阅部分取消。已付费的周期结束前您仍可使用 Pro；不提供部分退款，也无需其他操作。如果您居住在欧盟、欧洲经济区或英国，您可以在首次付款后 14 天内撤回。请参阅退款政策。'),
  ('FAQ_Q_CANCEL_PLAN_A','ru','Отмените подписку в разделе «Подписка» в Настройках. Pro сохранится до конца уже оплаченного периода; частичных возвратов нет, больше ничего делать не нужно. Если вы живёте в ЕС, ЕЭЗ или Великобритании, вы можете отказаться от подписки в течение 14 дней после первого платежа. Подробности в Политике возврата.'),
  ('FAQ_Q_CANCEL_PLAN_A','ar','ألغِ من قسم الاشتراك في الإعدادات. تحتفظ بـ Pro حتى نهاية الفترة المدفوعة بالفعل، بلا استرداد جزئي ولا حاجة لأي إجراء آخر. إذا كنت تعيش في الاتحاد الأوروبي أو المنطقة الاقتصادية الأوروبية أو المملكة المتحدة، يمكنك الانسحاب خلال 14 يومًا من أول دفعة. راجع سياسة الاسترداد.'),
  ('ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED','en','The paid time that is left is not refunded. If you live in the EU, the EEA or the UK and first paid less than 14 days ago, write to support@liquidity-hq.com before you delete your account.'),
  ('ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED','ko','남은 결제 기간은 환불되지 않습니다. EU, EEA 또는 영국에 거주하시고 첫 결제가 14일 이내라면, 계정을 삭제하기 전에 support@liquidity-hq.com으로 연락해 주세요.'),
  ('ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED','zh','剩余的已付费时间不予退款。如果您居住在欧盟、欧洲经济区或英国，且首次付款不到 14 天，请在删除账户前写信至 support@liquidity-hq.com。'),
  ('ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED','ru','Деньги за оставшийся оплаченный период не возвращаются. Если вы живёте в ЕС, ЕЭЗ или Великобритании и впервые заплатили меньше 14 дней назад, напишите на support@liquidity-hq.com до удаления аккаунта.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('REFUND_SECTION_EU_WITHDRAWAL_BODY','en','If you live in the EU, the EEA or the UK, you can withdraw from your subscription within 14 days of your first payment, without giving a reason. Write to support@liquidity-hq.com. You asked us to start right away, so we keep the share of the price for the days you had Pro and return the rest through Whop to the payment method you used, within 14 days. Pro ends when you withdraw. Nothing in this policy removes a right that the law in your country gives you.'),
  ('REFUND_SECTION_EU_WITHDRAWAL_BODY','ko','EU, EEA 또는 영국에 거주하시는 경우, 첫 결제일로부터 14일 이내에 이유를 밝히지 않고 구독을 철회할 수 있습니다. support@liquidity-hq.com으로 연락해 주세요. 즉시 시작을 요청하셨으므로, Pro를 이용한 일수에 해당하는 금액은 공제하고 나머지는 14일 이내에 Whop을 통해 결제에 사용하신 수단으로 돌려드립니다. 철회하시면 Pro는 종료됩니다. 이 정책의 어떤 내용도 귀하의 국가 법률이 부여하는 권리를 박탈하지 않습니다.'),
  ('REFUND_SECTION_EU_WITHDRAWAL_BODY','zh','如果您居住在欧盟、欧洲经济区或英国，您可以在首次付款后 14 天内撤回订阅，无需说明理由。请写信至 support@liquidity-hq.com。由于您要求我们立即开始提供服务，我们将保留与您使用 Pro 天数对应的那部分价格，其余款项将在 14 天内通过 Whop 退回至您付款时使用的支付方式。您撤回后 Pro 即告结束。本政策中的任何内容均不会取消您所在国家的法律赋予您的权利。'),
  ('REFUND_SECTION_EU_WITHDRAWAL_BODY','ru','Если вы живёте в ЕС, ЕЭЗ или Великобритании, вы можете отказаться от подписки в течение 14 дней после первого платежа без объяснения причин. Напишите на support@liquidity-hq.com. Вы попросили нас начать сразу, поэтому мы оставляем часть цены за дни, когда у вас был Pro, а остальное в течение 14 дней возвращаем через Whop на тот способ оплаты, которым вы платили. Pro заканчивается, когда вы отказываетесь от подписки. Ничто в этой политике не отменяет права, которые вам даёт закон вашей страны.'),
  ('TERMS_SECTION_REFUNDS_BODY','en','Because cancelling always preserves the paid time you have already bought, we do not generally refund part-used billing periods. If something has gone wrong - you were charged in error, charged after cancelling, or the service was unavailable for a sustained period - contact support@liquidity-hq.com and we will put it right. We handle these case by case and in good faith. Where the law in your country gives you a right to a refund or a cooling-off period, that right applies and nothing here removes it. Refunds, where agreed, are issued through Whop to the original payment method. Customers in the EU, the EEA and the UK have a 14-day right of withdrawal, described in the Refund Policy.'),
  ('TERMS_SECTION_REFUNDS_BODY','ko','취소하더라도 이미 결제한 기간은 항상 유지되므로, 일부만 사용한 결제 기간에 대해서는 일반적으로 환불하지 않습니다. 오류로 결제되었거나, 취소 후에 결제되었거나, 서비스를 이용할 수 없는 상태가 장기간 이어진 등 문제가 있었다면 support@liquidity-hq.com으로 문의해 주세요. 바로잡겠습니다. 이러한 건은 사례별로 성실하게 처리합니다. 귀하가 거주하는 국가의 법률이 환불 또는 청약 철회 기간에 대한 권리를 부여하는 경우 그 권리가 적용되며, 본 약관의 어떤 내용도 이를 배제하지 않습니다. 합의된 환불은 Whop을 통해 원래의 결제 수단으로 지급됩니다. EU, EEA 및 영국의 고객에게는 환불 정책에 설명된 14일 철회권이 있습니다.'),
  ('TERMS_SECTION_REFUNDS_BODY','zh','由于取消后您已购买的付费时段始终保留，我们通常不会对已部分使用的计费周期退款。如果出现问题 - 例如被错误扣费、取消后仍被扣费，或服务长时间无法使用 - 请联系 support@liquidity-hq.com，我们会予以处理。我们会逐案并本着诚信原则处理这些情况。如果您所在国家/地区的法律赋予您获得退款或冷静期的权利，则该权利适用，本条款中的任何内容均不会取消该权利。如经同意退款，款项将通过 Whop 退回至原支付方式。欧盟、欧洲经济区和英国的客户享有 14 天撤回权，详见退款政策。'),
  ('TERMS_SECTION_REFUNDS_BODY','ru','Поскольку отмена всегда сохраняет уже оплаченное время, мы, как правило, не возвращаем деньги за частично использованные расчётные периоды. Если что-то пошло не так - вам по ошибке выставили счёт, списали деньги после отмены или сервис долго не работал, - напишите на support@liquidity-hq.com, и мы всё исправим. Мы рассматриваем такие случаи индивидуально и добросовестно. Если закон вашей страны даёт вам право на возврат или «период охлаждения», это право действует, и ничто в этом тексте его не отменяет. Возвраты, если они согласованы, осуществляются через Whop на исходный способ оплаты. У клиентов из ЕС, ЕЭЗ и Великобритании есть право отказаться от подписки в течение 14 дней, описанное в Политике возврата.'),
  ('TERMS_SECTION_BILLING_BODY','en','Payments are processed by Whop, which acts as the merchant of record for your purchase. Your payment details are handled by Whop and their processors; we never see or store your card or bank details. Subscriptions renew automatically at the end of each billing period, at the then-current price, until cancelled. By subscribing you authorise that recurring charge. If a payment fails, your access may be suspended until payment succeeds. We may retry a failed payment. Whop is the seller on your receipt and adds the tax that applies in your country.'),
  ('TERMS_SECTION_BILLING_BODY','ko','결제는 귀하의 구매에 대한 판매 주체(Merchant of Record) 역할을 하는 Whop이 처리합니다. 결제 정보는 Whop과 그 결제 대행사가 처리하며, 당사는 귀하의 카드 또는 은행 정보를 보거나 저장하지 않습니다. 구독은 취소하기 전까지 각 결제 기간이 끝날 때마다 그 시점의 가격으로 자동 갱신됩니다. 구독함으로써 귀하는 이 정기 결제를 승인합니다. 결제에 실패하면 결제가 성공할 때까지 이용이 중단될 수 있습니다. 당사는 실패한 결제를 다시 시도할 수 있습니다. 영수증에 표시되는 판매자는 Whop이며, 귀하의 국가에 적용되는 세금을 Whop이 더합니다.'),
  ('TERMS_SECTION_BILLING_BODY','zh','付款由 Whop 处理，Whop 是您此次购买的登记商户（merchant of record）。您的支付信息由 Whop 及其支付处理方负责处理；我们绝不会查看或存储您的银行卡或银行账户信息。订阅会在每个计费周期结束时按届时的价格自动续订，直至取消。订阅即表示您授权此类定期扣款。如果付款失败，您的访问权限可能会被暂停，直至付款成功。我们可能会重新尝试失败的付款。您收据上的卖方是 Whop，Whop 会加上您所在国家/地区适用的税费。'),
  ('TERMS_SECTION_BILLING_BODY','ru','Платежи обрабатывает Whop, выступающий продавцом по записи (merchant of record) для вашей покупки. Платёжные данные обрабатывают Whop и его процессоры; мы никогда не видим и не храним данные вашей карты или банковского счёта. Подписки автоматически продлеваются в конце каждого расчётного периода по действующей на тот момент цене, пока не будут отменены. Оформляя подписку, вы разрешаете такое регулярное списание. Если платёж не проходит, доступ может быть приостановлен до успешной оплаты. Мы можем повторить неудавшийся платёж. Продавец в вашем чеке - Whop, и он добавляет налог, который действует в вашей стране.'),
  ('UPGRADE_PURCHASE_TERMS_NOTE','en','Pro starts as soon as your payment is recorded. By paying, you ask us to start right away. Customers in the EU, the EEA and the UK can still withdraw within 14 days and pay only for the days used. Details are in the Refund Policy.'),
  ('UPGRADE_PURCHASE_TERMS_NOTE','ko','결제가 기록되는 즉시 Pro가 시작됩니다. 결제하시면 즉시 시작을 요청하시는 것입니다. EU, EEA 및 영국의 고객은 그래도 14일 이내에 철회할 수 있으며, 이용한 일수만큼만 지불합니다. 자세한 내용은 환불 정책에 있습니다.'),
  ('UPGRADE_PURCHASE_TERMS_NOTE','zh','付款一经记录，Pro 即刻开始。付款即表示您要求我们立即开始。欧盟、欧洲经济区和英国的客户仍可在 14 天内撤回，只需支付已使用天数的费用。详情请见退款政策。'),
  ('UPGRADE_PURCHASE_TERMS_NOTE','ru','Pro начинается, как только ваш платёж зафиксирован. Оплачивая, вы просите нас начать сразу. Клиенты из ЕС, ЕЭЗ и Великобритании всё равно могут отказаться в течение 14 дней и заплатить только за использованные дни. Подробности в Политике возврата.'),
  ('UPGRADE_PURCHASE_TERMS_NOTE','ar','يبدأ Pro فور تسجيل دفعتك. بالدفع، تطلب منا البدء فورًا. ولا يزال بإمكان العملاء في الاتحاد الأوروبي والمنطقة الاقتصادية الأوروبية والمملكة المتحدة الانسحاب خلال 14 يومًا ودفع ثمن الأيام المستخدمة فقط. التفاصيل في سياسة الاسترداد.'),
  ('UPGRADE_RENEWAL_NOTE_MONTHLY','en','Renews every month at {price} until you cancel. You can cancel anytime in Settings.'),
  ('UPGRADE_RENEWAL_NOTE_MONTHLY','ko','취소하기 전까지 매월 {price}에 갱신됩니다. 설정에서 언제든지 취소할 수 있습니다.'),
  ('UPGRADE_RENEWAL_NOTE_MONTHLY','zh','在您取消之前，每月以 {price} 续订。您可以随时在“设置”中取消。'),
  ('UPGRADE_RENEWAL_NOTE_MONTHLY','ru','Продлевается каждый месяц за {price}, пока вы не отмените подписку. Отменить можно в любой момент в настройках.'),
  ('UPGRADE_RENEWAL_NOTE_MONTHLY','ar','يتجدد كل شهر بسعر {price} حتى تلغي الاشتراك. يمكنك الإلغاء في أي وقت من الإعدادات.'),
  ('UPGRADE_RENEWAL_NOTE_ANNUAL','en','Renews every year at {price} until you cancel. You can cancel anytime in Settings.'),
  ('UPGRADE_RENEWAL_NOTE_ANNUAL','ko','취소하기 전까지 매년 {price}에 갱신됩니다. 설정에서 언제든지 취소할 수 있습니다.'),
  ('UPGRADE_RENEWAL_NOTE_ANNUAL','zh','在您取消之前，每年以 {price} 续订。您可以随时在“设置”中取消。'),
  ('UPGRADE_RENEWAL_NOTE_ANNUAL','ru','Продлевается каждый год за {price}, пока вы не отмените подписку. Отменить можно в любой момент в настройках.'),
  ('UPGRADE_RENEWAL_NOTE_ANNUAL','ar','يتجدد كل سنة بسعر {price} حتى تلغي الاشتراك. يمكنك الإلغاء في أي وقت من الإعدادات.'),
  ('UPGRADE_CHECKOUT_TAX_NOTE','en','Any tax for your country is shown at checkout before you pay.'),
  ('UPGRADE_CHECKOUT_TAX_NOTE','ko','귀하의 국가에 해당하는 세금은 결제하기 전에 결제 화면에 표시됩니다.'),
  ('UPGRADE_CHECKOUT_TAX_NOTE','zh','您所在国家/地区的任何税费都会在付款前于结账时显示。'),
  ('UPGRADE_CHECKOUT_TAX_NOTE','ru','Налог вашей страны, если он есть, показывается при оформлении до оплаты.'),
  ('PRIVACY_SECTION_INTERNATIONAL_USERS_BODY','en','Your account data is stored in South Korea and the site runs from Singapore. Our providers may also process it in other countries, under their data protection terms.'),
  ('PRIVACY_SECTION_INTERNATIONAL_USERS_BODY','ko','귀하의 계정 데이터는 대한민국에 저장되며, 사이트는 싱가포르에서 운영됩니다. 당사의 제공업체도 각자의 데이터 보호 조건에 따라 다른 국가에서 데이터를 처리할 수 있습니다.'),
  ('PRIVACY_SECTION_INTERNATIONAL_USERS_BODY','zh','您的账户数据存储在韩国，网站在新加坡运行。我们的服务提供商也可能根据其数据保护条款在其他国家/地区处理这些数据。'),
  ('PRIVACY_SECTION_INTERNATIONAL_USERS_BODY','ru','Данные вашего аккаунта хранятся в Южной Корее, а сайт работает из Сингапура. Наши поставщики также могут обрабатывать их в других странах на условиях своей защиты данных.'),
  ('PRIVACY_SECTION_INTERNATIONAL_USERS_BODY','ar','تُخزَّن بيانات حسابك في كوريا الجنوبية ويعمل الموقع من سنغافورة. وقد يعالجها مزودو خدماتنا أيضًا في بلدان أخرى وفق شروط حماية البيانات الخاصة بهم.'),
  ('PRIVACY_SECTION_DATA_RETENTION_BODY','en','We retain your account data for as long as your account is active. You can delete your account yourself in Settings: your data is removed from the app at once. Payment records, with the email address used to pay, are kept as long as tax law requires. Copies inside our backups disappear when those backups expire, within about 14 days. To prevent repeat free trials we keep a one-way fingerprint of the email address; it cannot be turned back into the address.'),
  ('PRIVACY_SECTION_DATA_RETENTION_BODY','ko','계정이 활성 상태인 동안 계정 데이터를 보관합니다. 설정에서 직접 계정을 삭제할 수 있으며, 삭제하면 앱에서 데이터가 즉시 제거됩니다. 결제 기록은 결제에 사용한 이메일 주소와 함께 세법이 요구하는 기간 동안 보관됩니다. 백업에 있는 사본은 해당 백업이 만료되는 약 14일 이내에 사라집니다. 무료 체험의 반복을 막기 위해 이메일 주소의 단방향 지문을 보관하며, 이 지문으로는 주소를 복원할 수 없습니다.'),
  ('PRIVACY_SECTION_DATA_RETENTION_BODY','zh','只要您的账户处于活跃状态，我们就会保留您的账户数据。您可以在“设置”中自行删除账户：您的数据会立即从应用中移除。付款记录连同付款所用的邮箱地址，会按税法要求的期限保留。备份中的副本会在备份过期后消失，大约在 14 天内。为防止重复领取免费试用，我们保留邮箱地址的单向指纹，该指纹无法还原为邮箱地址。'),
  ('PRIVACY_SECTION_DATA_RETENTION_BODY','ru','Мы храним данные вашего аккаунта, пока он активен. Вы можете сами удалить аккаунт в настройках: данные сразу удаляются из приложения. Платёжные записи вместе с адресом электронной почты, с которого была оплата, хранятся столько, сколько требует налоговое законодательство. Копии в наших резервных копиях исчезают, когда эти копии устаревают, примерно через 14 дней. Чтобы не допускать повторных бесплатных пробных периодов, мы храним односторонний отпечаток адреса электронной почты; по нему нельзя восстановить адрес.'),
  ('PRIVACY_SECTION_DATA_RETENTION_BODY','ar','نحتفظ ببيانات حسابك طالما كان حسابك نشطًا. يمكنك حذف حسابك بنفسك من الإعدادات: تُزال بياناتك من التطبيق فورًا. نحتفظ بسجلات الدفع، مع عنوان البريد الإلكتروني المستخدم في الدفع، طوال المدة التي يقتضيها قانون الضرائب. وتختفي النسخ الموجودة في نسخنا الاحتياطية عند انتهاء صلاحية تلك النسخ، خلال نحو 14 يومًا. ولمنع تكرار التجارب المجانية نحتفظ ببصمة أحادية الاتجاه للبريد الإلكتروني، ولا يمكن إعادتها إلى العنوان.'),
  ('REFUND_SECTION_EU_WITHDRAWAL_TITLE','en','EU, EEA and UK customers: your right of withdrawal'),
  ('REFUND_SECTION_EU_WITHDRAWAL_TITLE','ko','EU, EEA 및 영국 고객: 청약 철회권'),
  ('REFUND_SECTION_EU_WITHDRAWAL_TITLE','zh','欧盟、欧洲经济区和英国客户：您的撤回权'),
  ('REFUND_SECTION_EU_WITHDRAWAL_TITLE','ru','Клиенты из ЕС, ЕЭЗ и Великобритании: ваше право на отказ от договора'),
  ('REFUND_SECTION_NO_REFUNDS_BODY2','en','We do not generally refund part-used billing periods. Once a billing period has started, we do not refund it in full or in part if you cancel partway through, forget to cancel, or simply don''t use the service. The cases we do put right are listed under "Billing errors and service problems" below. Customers in the EU, the EEA and the UK can withdraw within 14 days of their first payment, as described below.'),
  ('REFUND_SECTION_NO_REFUNDS_BODY2','ko','사용 중인 결제 기간은 일반적으로 환불해 드리지 않습니다. 결제 기간이 시작된 후에는 기간 도중에 취소하거나, 취소를 잊었거나, 서비스를 이용하지 않은 경우 전액이든 일부든 환불하지 않습니다. 저희가 바로잡는 경우는 아래 "결제 오류와 서비스 문제"에 정리되어 있습니다. EU, EEA 및 영국의 고객은 아래에 설명된 대로 첫 결제 후 14일 이내에 철회할 수 있습니다.'),
  ('REFUND_SECTION_NO_REFUNDS_BODY2','zh','对已部分使用的计费周期，我们一般不退款。计费周期一旦开始，如果您在周期中途取消、忘记取消或只是没有使用服务，我们均不提供全额或部分退款。我们会纠正的情形列在下面的“计费错误与服务问题”中。欧盟、欧洲经济区和英国的客户可在首次付款后 14 天内撤回，详见下文。'),
  ('REFUND_SECTION_NO_REFUNDS_BODY2','ru','Мы, как правило, не возвращаем деньги за частично использованный расчётный период. Если расчётный период уже начался, мы не возвращаем деньги, полностью или частично, когда вы отменили подписку посреди периода, забыли отменить или просто не пользовались сервисом. Случаи, которые мы исправляем, перечислены ниже в разделе «Ошибки списания и проблемы с сервисом». Клиенты из ЕС, ЕЭЗ и Великобритании могут отказаться от подписки в течение 14 дней после первого платежа, как описано ниже.'),
  ('REFUND_SECTION_NO_REFUNDS_BODY2','ar','لا نعيد عادةً أموال فترات الفوترة المستخدمة جزئيًا. بعد بدء فترة الفوترة لا نعيد أموالها كليًا أو جزئيًا إذا ألغيت في منتصفها أو نسيت الإلغاء أو لم تستخدم الخدمة. الحالات التي نصححها مذكورة أدناه تحت «أخطاء الفوترة ومشكلات الخدمة». ويمكن للعملاء في الاتحاد الأوروبي والمنطقة الاقتصادية الأوروبية والمملكة المتحدة الانسحاب خلال 14 يومًا من أول دفعة، كما هو موضح أدناه.'),
  ('REFUND_SECTION_CANCELLATION_BODY','en','You can cancel your Pro subscription at any time. Cancelling stops future billing but does not refund the current period - you keep full Pro access until the end of the period you already paid for, then your account moves to the Free plan. This is separate from the 14-day right of withdrawal in the EU, the EEA and the UK, described below.'),
  ('REFUND_SECTION_CANCELLATION_BODY','ko','Pro 구독은 언제든지 취소할 수 있습니다. 취소하면 이후 결제는 중단되지만 현재 기간에 대한 환불은 이루어지지 않으며, 이미 결제한 기간이 끝날 때까지 Pro 기능을 모두 이용할 수 있고 이후 계정은 Free 플랜으로 전환됩니다. 이는 아래에 설명된 EU, EEA 및 영국의 14일 철회권과는 별개입니다.'),
  ('REFUND_SECTION_CANCELLATION_BODY','zh','您可以随时取消 Pro 订阅。取消后将停止后续扣费，但不会退还当前周期的费用 - 在已付费周期结束前，您仍可完整使用 Pro，之后账户转为 Free 套餐。这与下文所述欧盟、欧洲经济区和英国的 14 天撤回权是两回事。'),
  ('REFUND_SECTION_CANCELLATION_BODY','ru','Вы можете отменить подписку Pro в любое время. Отмена прекращает будущие списания, но не возвращает деньги за текущий период - полный доступ к Pro сохраняется до конца уже оплаченного периода, после чего аккаунт переходит на тариф Free. Это не связано с 14-дневным правом на отказ от договора в ЕС, ЕЭЗ и Великобритании, описанным ниже.'),
  ('FAQ_Q_CANCEL_PLAN_A','en','Cancel from the Subscription section of Settings. You keep Pro until the end of the period you already paid for - no partial refunds, nothing else to do. If you live in the EU, the EEA or the UK, you can withdraw within 14 days of your first payment. See the Refund Policy.'),
  ('FAQ_Q_CANCEL_PLAN_A','ko','설정의 구독 섹션에서 취소하세요. 이미 결제한 기간이 끝날 때까지 Pro가 유지되며, 부분 환불은 없고 다른 조치는 필요 없습니다. EU, EEA 또는 영국에 거주하시는 경우 첫 결제 후 14일 이내에 철회할 수 있습니다. 환불 정책을 참고하세요.'),
  ('FAQ_Q_CANCEL_PLAN_A','zh','请在“设置”的订阅部分取消。已付费的周期结束前您仍可使用 Pro；不提供部分退款，也无需其他操作。如果您居住在欧盟、欧洲经济区或英国，您可以在首次付款后 14 天内撤回。请参阅退款政策。'),
  ('FAQ_Q_CANCEL_PLAN_A','ru','Отмените подписку в разделе «Подписка» в Настройках. Pro сохранится до конца уже оплаченного периода; частичных возвратов нет, больше ничего делать не нужно. Если вы живёте в ЕС, ЕЭЗ или Великобритании, вы можете отказаться от подписки в течение 14 дней после первого платежа. Подробности в Политике возврата.'),
  ('FAQ_Q_CANCEL_PLAN_A','ar','ألغِ من قسم الاشتراك في الإعدادات. تحتفظ بـ Pro حتى نهاية الفترة المدفوعة بالفعل، بلا استرداد جزئي ولا حاجة لأي إجراء آخر. إذا كنت تعيش في الاتحاد الأوروبي أو المنطقة الاقتصادية الأوروبية أو المملكة المتحدة، يمكنك الانسحاب خلال 14 يومًا من أول دفعة. راجع سياسة الاسترداد.'),
  ('ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED','en','The paid time that is left is not refunded. If you live in the EU, the EEA or the UK and first paid less than 14 days ago, write to support@liquidity-hq.com before you delete your account.'),
  ('ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED','ko','남은 결제 기간은 환불되지 않습니다. EU, EEA 또는 영국에 거주하시고 첫 결제가 14일 이내라면, 계정을 삭제하기 전에 support@liquidity-hq.com으로 연락해 주세요.'),
  ('ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED','zh','剩余的已付费时间不予退款。如果您居住在欧盟、欧洲经济区或英国，且首次付款不到 14 天，请在删除账户前写信至 support@liquidity-hq.com。'),
  ('ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED','ru','Деньги за оставшийся оплаченный период не возвращаются. Если вы живёте в ЕС, ЕЭЗ или Великобритании и впервые заплатили меньше 14 дней назад, напишите на support@liquidity-hq.com до удаления аккаунта.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
