# Next release paperwork (DRAFT, prepared 2026-12-18 by Dev for PM, refreshed 2026-12-18 after the four picture PRs, #3342 and #3391 merged)

Nothing here is deployed or approved. Base is `main` at `b83492d` (v2026.12.17, live). Three parts: the release body, the PROD apply list, the changelog draft. PM sets the date and tag at release; the owner's go is still needed for the merge and the deploy.

## 1. Release body draft

### In `dev` now, each PR once

| PR | What | Test line (QA) |
|---|---|---|
| #3384 | The Undo toast sits above the cookie bar while the bar shows (customer-visible) | `/alerts` signed in, cookie bar showing: delete a price alert at 1440x900, 1280x720 and 700 px; the whole toast is above the bar and Undo restores the alert. |
| #3366 | The Ask AI lane starts at 768 px (customer-visible) | `/dashboard` signed in at 768, 820, 899 px: the Ask AI circle is a full 48 px and opens the chat; no sideways scroll. At 767 the Ask AI tab, at 900+ the lane, both unchanged. |
| #3358 | The top bar's Sign In keeps the page's query (customer-visible) | Signed out on `/calc?coin=eth`: the top bar's and the wall's Sign In carry the same `next=`; signing in lands on the same page with the query. |
| #3344 | Alerts page colours are tokens, same values (no visible change) | `/alerts` looks identical before and after in dark, light and terminal. |
| #3349 | A live signal the table already holds is skipped, not a 409 (cron, no visible change) | `POST /api/signals/track` twice with the cron secret: the second run logs nothing new, no `duplicate key` line, `logged` empty. |
| #3368 | Every error a customer sees on screen reaches GlitchTip and the admin count (internal) | Block `/api/market/klines` on `/arena` and press a read: one `shown_errors` row, `/ops` shows 1; the same failure twice on one load is still one row. Table `20261217a` is already on PROD (PM). |
| #3381 | Whale side, the Briefing whale tag and the Arena signal age read in the reader's language; chart Buy/Sell words in five languages (customer-visible). Merged 2026-12-18. Its migration `20261218a` is already on PROD. | Account language ko or ru, Pro: the Arena EMA sentence has no English long/short; `/api/labels` serves `CHART_EMA_MARK_BUY/SELL` and `NEWS_WHALE_SIDE` in the language. QA measured this on the local DB (run 50200846372); the marker words drawn on the chart itself were not seen (no EMA cross in the fixture window). |
| #3342 | The alert note box grows to four lines and says how many characters are left (customer-visible) | `/alerts` signed in: add an alert and type 150+ characters in the note: the whole note shows (wraps, up to 4 lines, then scrolls inside) and "N left" sits under it; stops at 200; Enter does nothing. Edit a saved alert: same. 390 and 1280, light and dark. |
| #3370 | A long alert note reads in full on a phone (customer-visible) | `/alerts` at 390 with a saved alert whose note is about 200 characters: the note spans the row, Edit and Delete sit below it. |
| #3369 | The setup text on a Dashboard coin card reads in full (customer-visible) | `/dashboard` coin rail: the setup chip ("Tight consolidation, ...") is not cut with an ellipsis, at rail and phone widths; a coin with no price change keeps its text. |
| #3371 | A first-visit tip on Markets (customer-visible) | `/markets` as a new visitor (clear `lhq_hint_markets`): a one-line tip above the list headings names Grade and Signal; close it and a "How this page works" link reopens it; 390 wraps, no sideways scroll. Needs migration `20261217b` on PROD (applied). |
| #3391 | Undo shows after Clear on the Arena history and after deleting the last Journal rule on a phone (customer-visible) | Arena at 1280 and 390 with history: Clear shows Undo (toast / row) and Undo restores. Journal at 390: delete the only rule: the Undo row shows and restores it. |
| #3386, #3387, #3388 | GlitchTip triage: the proxy error names its upstream, the alert run error names its phase, the venue failover is reported once an hour (internal) | No customer-visible change; QA pins are in. In GlitchTip after release: the proxy error carries tag `upstream`; an alert-run timeout names a phase. |
| #3390 | The daily usage alarm leaves a record (internal) | After release call `/api/usage-alarm` once with the cron secret: a row `usage-alarm` appears on `/ops` health; `/api/health` returns `data_age.alarm_s`. |
| #3374 | Owner rules 34-37 (docs) | Read `docs/OWNER-RULES.md` sections 34-37. |
| #3382 | Infra and handover docs (docs) | Read the new rows and sections; no secret value, address or customer data (public repo). |
| #3348 | The Ready for QA issue body stays under GitHub's 65,536 characters (CI) | Run `scripts/ready-for-qa-body.py` on synthetic input; output stays under the limit, all PRs listed. |
| #3377, #3380, #3383, #3385 | Test and CI tooling only: real CSP and pinned CLI on local-DB runs, changelog date check on the tag's UTC date, muted-alert seed rows, local database is the default for browser tests | None for customers. QA dispatches `local-db-e2e.yml`; `ci.yml` runs on the local database unless `cloud_db` is set. |

### Not in the body unless approved or merged

| Item | State | Rule |
|---|---|---|
| #3186 checkout made by our server for the signed-in account | OPEN, check green, OUT of this batch (PM): its sandbox test needs the owner's Whop sandbox and the dev database resets 24 Dec | Needs the Whop key scope `checkout_configuration:create` proven in the sandbox before it goes live. |

Env vars: none new in this list. Migrations: labels rows only (below), all additive.

## 2. PROD apply list

**Left to apply on PROD before the deploy: NOTHING. The list is empty.** All four rows are already on PROD (per PM: row 2 applied 2026-12-18, 10 rows verified, #3208 comment 7826942107). Prod project `qdpwhnvmhqgzijuwopso`. Apply the PROD block only, before the deploy that needs it. Dev applied everything noted. I have written nothing to PROD.

The md5 is of the migration file as committed (LF line endings), plus the md5 of the PROD block alone, so the dry-run text can be compared byte for byte. I did not run a separate dry-run against PROD, so there is no dry-run md5 to quote: compare these against yours.

| Order | Migration | State | Rows | File md5 | PROD block md5 |
|---|---|---|---|---|---|
| 1 | `20261217a_shown_errors.sql` (table for PR #3368) | Already applied to PROD (per PM). Nothing to do. | table | not recomputed | not applicable |
| 2 | `20261218a_labels_chart_marker_words.sql` (PR #3381: new keys `CHART_EMA_MARK_BUY`, `CHART_EMA_MARK_SELL`, 5 languages) | DEV applied 2026-12-18. APPLIED to PROD by PM 2026-12-18, 10 rows verified (per PM). Nothing to do. | 10 | `6d2d9060c06fb0ac85e82fafda95c595` | `f8f6f23320cafab48efc03d7353d0712` |
| 3 | `20261216a_labels_alert_note_chars_left.sql` (PR #3342, merged) | APPLIED to PROD by PM (2026-12-18, per PM). Nothing to do. | 5 | `02114271e14a131fca52a4d5ec1a2fb5` | `872fa2986d6e64b44d7399dae6c28a3d` |
| 4 | `20261217b_labels_markets_hint.sql` (PR #3371, merged) | DEV applied 2026-12-17. APPLIED to PROD (per PM, 5 rows verified). Nothing to do. | 5 | `601ca6d2f53514376db0941dc84f9d92` | `4f5350240c3a3a583ad7590f537d6cce` |

The md5s of rows 2, 3 and 4 were recomputed on 2026-12-18 against the merged files on `dev` and match. They change if the file changes. Recompute at release time against the merged file (`git show <ref>:supabase/migrations/<file> | md5sum`, LF). After applying, read the rows back from `lhq_labels` by key and locale.

The ar, ko, ru, zh words in 2, 3 and 4 are a draft that still needs a native reader.

## 3. Changelog entry draft

For `lib/changelog.ts`, one new entry above `v2026.12.17`. Date and tag are placeholders for PM (the tagged commit's `%cs`). Plain words, no PR numbers, only what the product does today. Groups follow the existing ones. The "Languages" lines and the chart markers depend on migration `20261218a`, which is applied on PROD (per PM), so they stay. The note box, long-note, Markets tip, rail text and Undo lines are in, because their PRs are merged and their PROD label rows are applied (`20261216a`, `20261217b`).

All four non-English versions are drafts for a native reader.

### English

- Alerts: The Undo button after you delete an alert is no longer hidden behind the cookie bar.
- AI: Ask AI is one tap away on tablets too.
- Account and billing: Signing in from the top bar brings you back to the same page, with the coin and settings you had open.
- Languages: The whale trade side, the whale tag in the Briefing and how old a signal is now read in your language instead of English.
- Languages: The Buy and Sell marks on the Arena chart are in your language.
- Alerts: The note on a price alert grows as you type, up to four lines, and says how many characters are left.
- Alerts: A long note on a saved alert reads in full on a phone, with Edit and Delete below it.
- Arena: Undo now shows after you clear the session history.
- Journal: Undo shows on a phone after you delete your last rule.
- Markets: A short tip above the list explains Grade and Signal on your first visit.
- Dashboard: The setup text on a coin card reads in full instead of ending in three dots.

### 한국어

- 알림: 알림을 삭제한 뒤 나오는 되돌리기 버튼이 더 이상 쿠키 안내 바에 가려지지 않습니다.
- AI: 태블릿에서도 AI에게 묻기를 한 번에 열 수 있습니다.
- 계정 및 결제: 상단 바에서 로그인하면 보고 있던 페이지로 코인과 설정 그대로 돌아옵니다.
- 언어: 고래 거래 방향, 브리핑의 고래 표시, 시그널이 나온 지 얼마나 됐는지가 이제 영어 대신 내 언어로 표시됩니다.
- 언어: 아레나 차트의 매수·매도 표시가 내 언어로 나옵니다.
- 알림: 가격 알림의 메모 칸이 입력에 따라 최대 네 줄까지 늘어나고, 남은 글자 수를 알려 줍니다.
- 알림: 저장된 알림의 긴 메모가 휴대폰에서도 전체가 보이고, 수정·삭제 버튼은 그 아래에 있습니다.
- 아레나: 세션 기록을 지운 뒤에도 되돌리기가 나옵니다.
- 저널: 휴대폰에서 마지막 규칙을 삭제한 뒤에도 되돌리기가 나옵니다.
- 마켓: 처음 방문하면 목록 위의 짧은 안내가 등급과 신호를 설명합니다.
- 대시보드: 코인 카드의 설정 문구가 점 세 개로 잘리지 않고 전체가 보입니다.

### 中文

- 提醒: 删除提醒后出现的“撤销”按钮不再被 Cookie 提示条挡住。
- AI: 平板上也能一键打开“问 AI”。
- 账户与计费: 从顶部栏登录后，会回到刚才的页面，币种和设置都保留。
- 语言: 巨鲸交易方向、简报里的巨鲸标签，以及信号已经出现多久，现在都用你的语言显示，不再是英文。
- 语言: Arena 图表上的买入、卖出标记会用你的语言显示。
- 提醒: 价格提醒的备注框会随输入增高，最多四行，并显示还剩多少字。
- 提醒: 已保存提醒里的长备注在手机上完整显示，编辑和删除按钮在其下方。
- Arena: 清除会话记录后现在会出现“撤销”。
- 日志: 在手机上删除最后一条规则后会出现“撤销”。
- 行情: 首次访问时，列表上方有一条简短提示，解释评级和信号。
- 仪表盘: 币种卡片上的设置说明完整显示，不再以省略号结尾。

### Русский

- Алерты: Кнопка «Отменить» после удаления алерта больше не скрыта под панелью cookie.
- AI: «Спросить AI» теперь в одно касание и на планшетах.
- Аккаунт и оплата: Вход через верхнюю панель возвращает на ту же страницу, с той же монетой и настройками.
- Языки: Сторона сделки кита, метка кита в Брифинге и возраст сигнала теперь показаны на вашем языке, а не на английском.
- Языки: Метки покупки и продажи на графике Арены показаны на вашем языке (в русском это «Лонг» и «Шорт»).
- Алерты: Поле заметки к ценовому алерту растёт по мере ввода, до четырёх строк, и показывает, сколько символов осталось.
- Алерты: Длинная заметка сохранённого алерта целиком читается на телефоне, кнопки «Изменить» и «Удалить» ниже.
- Арена: «Отменить» теперь появляется после очистки истории сессий.
- Журнал: «Отменить» появляется на телефоне после удаления последнего правила.
- Рынки: При первом визите короткая подсказка над списком объясняет Оценку и Сигнал.
- Дашборд: Текст сетапа на карточке монеты читается целиком, а не обрывается многоточием.

### العربية

- التنبيهات: زر التراجع بعد حذف تنبيه لم يعد مخفيًا خلف شريط ملفات تعريف الارتباط.
- الذكاء الاصطناعي: اسأل الذكاء الاصطناعي بنقرة واحدة على الأجهزة اللوحية أيضًا.
- الحساب والفوترة: تسجيل الدخول من الشريط العلوي يعيدك إلى الصفحة نفسها بالعملة والإعدادات نفسها.
- اللغات: اتجاه صفقة الحيتان ووسم الحيتان في الإيجاز وعمر الإشارة تظهر الآن بلغتك بدل الإنجليزية.
- اللغات: علامات الشراء والبيع على مخطط الساحة تظهر بلغتك.
- التنبيهات: حقل الملاحظة في تنبيه السعر يكبر أثناء الكتابة حتى أربعة أسطر ويُظهر عدد الأحرف المتبقية.
- التنبيهات: الملاحظة الطويلة في التنبيه المحفوظ تظهر كاملة على الهاتف، وأزرار التعديل والحذف تحتها.
- الساحة: يظهر زر التراجع الآن بعد مسح سجل الجلسة.
- اليوميات: يظهر زر التراجع على الهاتف بعد حذف آخر قاعدة.
- الأسواق: نصيحة قصيرة فوق القائمة تشرح التقييم والإشارة في زيارتك الأولى.
- لوحة التحكم: نص الإعداد على بطاقة العملة يظهر كاملًا بدل أن ينتهي بثلاث نقاط.
