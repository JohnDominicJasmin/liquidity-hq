-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The News page says what a card is: the badge reads News unless the headline is breaking (market-moving and under an hour old); the Ask AI question carries the source, the age and the headline's own coin and ends neutral; the keyword-based sentiment and coin buzz say so; and the page says when some sources are not answering (path 11 hunt, PM 2026-12-12). 5 keys x 5 languages.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('NEWS_ASK_AI_PROMPT2','ar','عنوان خبر ({source}، {age}): "{headline}"

ماذا يعني هذا لمتداولي {coin}؟'),
('NEWS_ASK_AI_PROMPT2','en','News headline ({source}, {age}): "{headline}"

What does this mean for {coin} traders?'),
('NEWS_ASK_AI_PROMPT2','ko','뉴스 헤드라인({source}, {age}): "{headline}"

{coin} 트레이더에게 이것은 어떤 의미인가요?'),
('NEWS_ASK_AI_PROMPT2','ru','Заголовок новости ({source}, {age}): «{headline}»

Что это значит для трейдеров {coin}?'),
('NEWS_ASK_AI_PROMPT2','zh','新闻标题（{source}，{age}）："{headline}"

这对 {coin} 交易者意味着什么？'),
('NEWS_ASK_AI_PROMPT_BREAKING','ar','خبر عاجل ({source}، {age}): "{headline}"

ماذا يعني هذا لمتداولي {coin}؟'),
('NEWS_ASK_AI_PROMPT_BREAKING','en','Breaking news ({source}, {age}): "{headline}"

What does this mean for {coin} traders?'),
('NEWS_ASK_AI_PROMPT_BREAKING','ko','속보({source}, {age}): "{headline}"

{coin} 트레이더에게 이것은 어떤 의미인가요?'),
('NEWS_ASK_AI_PROMPT_BREAKING','ru','Срочная новость ({source}, {age}): «{headline}»

Что это значит для трейдеров {coin}?'),
('NEWS_ASK_AI_PROMPT_BREAKING','zh','突发新闻（{source}，{age}）："{headline}"

这对 {coin} 交易者意味着什么？'),
('NEWS_TYPE_BADGE_GENERAL','ar','أخبار'),
('NEWS_TYPE_BADGE_GENERAL','en','News'),
('NEWS_TYPE_BADGE_GENERAL','ko','뉴스'),
('NEWS_TYPE_BADGE_GENERAL','ru','Новости'),
('NEWS_TYPE_BADGE_GENERAL','zh','新闻'),
('NEWS_FROM_KEYWORDS','ar','من الكلمات المفتاحية في العناوين'),
('NEWS_FROM_KEYWORDS','en','From headline keywords'),
('NEWS_FROM_KEYWORDS','ko','헤드라인 키워드 기준'),
('NEWS_FROM_KEYWORDS','ru','По ключевым словам заголовков'),
('NEWS_FROM_KEYWORDS','zh','根据标题关键词'),
('NEWS_SOURCES_DOWN','ar','{n} من أصل {m} مصادر أخبار لا تستجيب الآن'),
('NEWS_SOURCES_DOWN','en','{n} of {m} news sources are not answering right now'),
('NEWS_SOURCES_DOWN','ko','뉴스 소스 {m}개 중 {n}개가 지금 응답하지 않습니다'),
('NEWS_SOURCES_DOWN','ru','Сейчас не отвечают {n} из {m} источников новостей'),
('NEWS_SOURCES_DOWN','zh','{m} 个新闻来源中有 {n} 个当前没有响应')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('NEWS_ASK_AI_PROMPT2','ar','عنوان خبر ({source}، {age}): "{headline}"

ماذا يعني هذا لمتداولي {coin}؟'),
('NEWS_ASK_AI_PROMPT2','en','News headline ({source}, {age}): "{headline}"

What does this mean for {coin} traders?'),
('NEWS_ASK_AI_PROMPT2','ko','뉴스 헤드라인({source}, {age}): "{headline}"

{coin} 트레이더에게 이것은 어떤 의미인가요?'),
('NEWS_ASK_AI_PROMPT2','ru','Заголовок новости ({source}, {age}): «{headline}»

Что это значит для трейдеров {coin}?'),
('NEWS_ASK_AI_PROMPT2','zh','新闻标题（{source}，{age}）："{headline}"

这对 {coin} 交易者意味着什么？'),
('NEWS_ASK_AI_PROMPT_BREAKING','ar','خبر عاجل ({source}، {age}): "{headline}"

ماذا يعني هذا لمتداولي {coin}؟'),
('NEWS_ASK_AI_PROMPT_BREAKING','en','Breaking news ({source}, {age}): "{headline}"

What does this mean for {coin} traders?'),
('NEWS_ASK_AI_PROMPT_BREAKING','ko','속보({source}, {age}): "{headline}"

{coin} 트레이더에게 이것은 어떤 의미인가요?'),
('NEWS_ASK_AI_PROMPT_BREAKING','ru','Срочная новость ({source}, {age}): «{headline}»

Что это значит для трейдеров {coin}?'),
('NEWS_ASK_AI_PROMPT_BREAKING','zh','突发新闻（{source}，{age}）："{headline}"

这对 {coin} 交易者意味着什么？'),
('NEWS_TYPE_BADGE_GENERAL','ar','أخبار'),
('NEWS_TYPE_BADGE_GENERAL','en','News'),
('NEWS_TYPE_BADGE_GENERAL','ko','뉴스'),
('NEWS_TYPE_BADGE_GENERAL','ru','Новости'),
('NEWS_TYPE_BADGE_GENERAL','zh','新闻'),
('NEWS_FROM_KEYWORDS','ar','من الكلمات المفتاحية في العناوين'),
('NEWS_FROM_KEYWORDS','en','From headline keywords'),
('NEWS_FROM_KEYWORDS','ko','헤드라인 키워드 기준'),
('NEWS_FROM_KEYWORDS','ru','По ключевым словам заголовков'),
('NEWS_FROM_KEYWORDS','zh','根据标题关键词'),
('NEWS_SOURCES_DOWN','ar','{n} من أصل {m} مصادر أخبار لا تستجيب الآن'),
('NEWS_SOURCES_DOWN','en','{n} of {m} news sources are not answering right now'),
('NEWS_SOURCES_DOWN','ko','뉴스 소스 {m}개 중 {n}개가 지금 응답하지 않습니다'),
('NEWS_SOURCES_DOWN','ru','Сейчас не отвечают {n} из {m} источников новостей'),
('NEWS_SOURCES_DOWN','zh','{m} 个新闻来源中有 {n} 个当前没有响应')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
