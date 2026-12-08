-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- One line changed: a failed Arena read that could not be given back at once no longer tells the customer to email support.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ARENA_READ_BAD_ANSWER_COUNTED','ar','AI لم يتمكن من إعطاء حكم واضح، لذلك لا يُعرض شيء. نعيد هذه القراءة إليك؛ قد يستغرق تحديث العدّاد لحظة. حاول مرة أخرى بعد قليل.'),
('ARENA_READ_BAD_ANSWER_COUNTED','en','The AI could not give a clear verdict, so nothing is shown. We are giving this read back; the count can take a moment to catch up. Try again in a moment.'),
('ARENA_READ_BAD_ANSWER_COUNTED','ko','AI가 명확한 판단을 내리지 못해 아무것도 표시되지 않습니다. 이 분석 횟수를 돌려드리는 중이며, 표시가 갱신되기까지 잠시 걸릴 수 있습니다. 잠시 후 다시 시도하세요.'),
('ARENA_READ_BAD_ANSWER_COUNTED','ru','ИИ не смог дать чёткий вердикт, поэтому ничего не показано. Мы возвращаем этот анализ; счётчик может обновиться не сразу. Попробуйте ещё раз через минуту.'),
('ARENA_READ_BAD_ANSWER_COUNTED','zh','AI 未能给出明确结论，因此不显示任何内容。我们正在返还这次分析；计数可能稍后才会更新。请稍后重试。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ARENA_READ_BAD_ANSWER_COUNTED','ar','AI لم يتمكن من إعطاء حكم واضح، لذلك لا يُعرض شيء. نعيد هذه القراءة إليك؛ قد يستغرق تحديث العدّاد لحظة. حاول مرة أخرى بعد قليل.'),
('ARENA_READ_BAD_ANSWER_COUNTED','en','The AI could not give a clear verdict, so nothing is shown. We are giving this read back; the count can take a moment to catch up. Try again in a moment.'),
('ARENA_READ_BAD_ANSWER_COUNTED','ko','AI가 명확한 판단을 내리지 못해 아무것도 표시되지 않습니다. 이 분석 횟수를 돌려드리는 중이며, 표시가 갱신되기까지 잠시 걸릴 수 있습니다. 잠시 후 다시 시도하세요.'),
('ARENA_READ_BAD_ANSWER_COUNTED','ru','ИИ не смог дать чёткий вердикт, поэтому ничего не показано. Мы возвращаем этот анализ; счётчик может обновиться не сразу. Попробуйте ещё раз через минуту.'),
('ARENA_READ_BAD_ANSWER_COUNTED','zh','AI 未能给出明确结论，因此不显示任何内容。我们正在返还这次分析；计数可能稍后才会更新。请稍后重试。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
