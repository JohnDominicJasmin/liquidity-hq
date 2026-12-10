-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- PM-B65: the AI daily-limit lines said 'midnight UTC'; they now say the reset in the customer's own clock ({time}, e.g. '8:00 AM GMT+8'). New keys (suffix 2); the old ones stay defined and unused. Text only.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('AI_ERR_LIMIT_TOOL2','ar','لقد استخدمت حد اليوم لهذه الأداة. يُعاد ضبطه عند {time}.'),
('AI_ERR_LIMIT_TOOL2','en','You''ve used today''s limit for this tool. It resets at {time}.'),
('AI_ERR_LIMIT_TOOL2','ko','이 도구의 오늘 사용 한도를 모두 쓰셨습니다. {time}에 초기화됩니다.'),
('AI_ERR_LIMIT_TOOL2','ru','Вы исчерпали сегодняшний лимит этого инструмента. Он сбросится в {time}.'),
('AI_ERR_LIMIT_TOOL2','zh','您已用完此工具今天的额度。将于 {time} 重置。'),
('AI_ERR_BUSY2','ar','تم إيقاف الذكاء الاصطناعي لهذا اليوم بسبب الطلب المرتفع. يعود عند {time}.'),
('AI_ERR_BUSY2','en','AI is paused for today because of high demand. It resets at {time}.'),
('AI_ERR_BUSY2','ko','수요가 많아 AI가 오늘은 일시 중지되었습니다. {time}에 다시 열립니다.'),
('AI_ERR_BUSY2','ru','AI на сегодня приостановлен из-за высокого спроса. Возобновится в {time}.'),
('AI_ERR_BUSY2','zh','由于需求量大，AI 今天已暂停。将于 {time} 恢复。'),
('AI_CAP_PRO_DAILY2','ar','لقد بلغت حد الذكاء الاصطناعي لهذا اليوم. يُعاد ضبطه عند {time}.'),
('AI_CAP_PRO_DAILY2','en','You''ve reached today''s AI limit. It resets at {time}.'),
('AI_CAP_PRO_DAILY2','ko','오늘의 AI 한도에 도달했습니다. {time}에 초기화됩니다.'),
('AI_CAP_PRO_DAILY2','ru','Вы достигли сегодняшнего лимита AI. Он сбросится в {time}.'),
('AI_CAP_PRO_DAILY2','zh','您已达到今天的 AI 额度上限。将于 {time} 重置。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('AI_ERR_LIMIT_TOOL2','ar','لقد استخدمت حد اليوم لهذه الأداة. يُعاد ضبطه عند {time}.'),
('AI_ERR_LIMIT_TOOL2','en','You''ve used today''s limit for this tool. It resets at {time}.'),
('AI_ERR_LIMIT_TOOL2','ko','이 도구의 오늘 사용 한도를 모두 쓰셨습니다. {time}에 초기화됩니다.'),
('AI_ERR_LIMIT_TOOL2','ru','Вы исчерпали сегодняшний лимит этого инструмента. Он сбросится в {time}.'),
('AI_ERR_LIMIT_TOOL2','zh','您已用完此工具今天的额度。将于 {time} 重置。'),
('AI_ERR_BUSY2','ar','تم إيقاف الذكاء الاصطناعي لهذا اليوم بسبب الطلب المرتفع. يعود عند {time}.'),
('AI_ERR_BUSY2','en','AI is paused for today because of high demand. It resets at {time}.'),
('AI_ERR_BUSY2','ko','수요가 많아 AI가 오늘은 일시 중지되었습니다. {time}에 다시 열립니다.'),
('AI_ERR_BUSY2','ru','AI на сегодня приостановлен из-за высокого спроса. Возобновится в {time}.'),
('AI_ERR_BUSY2','zh','由于需求量大，AI 今天已暂停。将于 {time} 恢复。'),
('AI_CAP_PRO_DAILY2','ar','لقد بلغت حد الذكاء الاصطناعي لهذا اليوم. يُعاد ضبطه عند {time}.'),
('AI_CAP_PRO_DAILY2','en','You''ve reached today''s AI limit. It resets at {time}.'),
('AI_CAP_PRO_DAILY2','ko','오늘의 AI 한도에 도달했습니다. {time}에 초기화됩니다.'),
('AI_CAP_PRO_DAILY2','ru','Вы достигли сегодняшнего лимита AI. Он сбросится в {time}.'),
('AI_CAP_PRO_DAILY2','zh','您已达到今天的 AI 额度上限。将于 {time} 重置。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
