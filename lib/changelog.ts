// Public release notes for /changelog (#1810 item 1).
//
// ENGLISH DATA, NOT LABEL KEYS - the same choice lib/glossary.ts already makes
// for /learn. Two reasons, and the second is the one that decided it:
//
//   1. ~22 releases x 2-4 lines is ~60 new keys in lib/labelKeys.ts, which is a
//      LANDING HARD GATE file. Page chrome goes through t() like every other
//      page; the entries themselves do not.
//   2. A new key renders English in every locale anyway until somebody seeds a
//      translation row, because LabelsProvider merges the fetched map OVER
//      lib/labelDefaults.en.json. So t() would buy nothing today and cost a
//      translation bill on every future release.
//
// SOURCE: `git tag --sort=-creatordate --format='%(creatordate:short) %(refname:short) %(subject)'`.
// The tag is kept here as provenance and is deliberately NOT rendered.
//
// THREE EDITORIAL RULES, because the tag text will fight you on all of them:
//
//   1. Tag subjects are written for US - issue numbers, Render deploy ids,
//      /api/version hashes, branch names. Those are stripped. Rewriting the
//      rest in plain language is summarising, not inventing.
//   2. Work that is not user-visible, or that shipped deliberately switched
//      off, is DROPPED rather than described. Several tags say so outright
//      ("payments still OFF", "shipped dormant", "dark on production while
//      payments are off", "Backtest hidden"). Listing a dormant or hidden
//      feature breaks the owner's standing rule that copy says only what the
//      product does today, and "Backtest is hidden" names a missing feature
//      outright.
//   3. A release with nothing user-visible left after (1) and (2) does not get
//      an entry. v2026.10.23, v2026.09.11 and v2026.09.07 carry no description
//      at all; they are absent rather than invented. Per PM, bare tags are NOT
//      backfilled.
//
// TWO CALLS v2026.10.30 FORCED, recorded because rule 2 fights both ways on them:
//
//   #1804 EARNS AN ENTRY. A `lang` attribute is not something a user looks at, so rule 2
//   could read as dropping it. It is kept because of what it DOES: a screen reader uses it to
//   choose pronunciation and a browser uses it to offer a translation, so for a Korean or
//   Chinese reader it is the difference between a page that reads correctly and one that does
//   not. The item is written as that effect rather than as the attribute. The 26 October entry
//   already describes language-tag work in those terms, so this is the file's own precedent.
//
//   THE 404 APPEARANCE CHANGE IS NOT LISTED, and it is live on production. Two reasons: the
//   entry at 2026-10-18 already records that an unknown address answers with a proper 404
//   page, and the APPEARANCE change on top of it is unapproved by the owner with the undo
//   ready. Announcing a visual the owner may reverse is worse than announcing nothing.
//
//   ^ THAT CALL EXPIRED ON 2026-11-01 AND THE 2026-11-05 ENTRY LISTS IT. The condition was
//   "unapproved with the undo ready", and the owner then settled both halves himself: he
//   rejected the wording ("It should be page not found not liquidity not found") and asked for
//   the chart bigger after seeing it live. So the reason for holding it is gone, not overruled.
//   Left above rather than deleted, because the reasoning was right and a reader needs to know
//   which part changed - the approval, not the rule.
//
// DRAW STRUCTURE IS IN THE 2026-11-05 RELEASE AND IS DELIBERATELY ABSENT FROM ITS ENTRY,
// recorded here because rule 3's "absent rather than invented" cuts the other way too: a
// forgotten item and a withheld one look identical on the page.
//
//   STALE AS OF 2026-11-10 - CORRECTED BELOW RATHER THAN DELETED, because it is the premise the
//   whole hold rests on and a reader needs to see which part moved. It said:
//
//     "It ships SWITCHED OFF. `supabase/migrations/20261031a_draw_structure_usage.sql` is
//      unapplied, so the route answers 503 NOT_ENABLED on every environment, and its empty-state
//      message ("Nothing proposed on this window.") is unreachable with it."
//
//   THAT IS NO LONGER TRUE ON ANY ENVIRONMENT. Prod was applied by the owner on 2026-11-07 (see
//   the UPDATE below), and the DEV project - which serves dev, qa AND staging - was applied on
//   2026-11-08 via `20261108b_draw_structure_dev_function_half.sql` (#2082). Measured from both
//   databases after that apply: `increment_ai_usage_impl` carries 17 distinct `p_column` values,
//   each exactly twice, and dev and prod normalise to the same body hash
//   (0d71a2b421899b10091e653a6c7df47b). So "503 NOT_ENABLED on every environment" describes a
//   state that ended on 2026-11-08.
//
//   Rule 2 and the owner's "copy says only what the product does today" still govern - they are
//   just no longer satisfied by silence, which is why the line below is now a live question rather
//   than a settled one.
//
//   SO IT NEEDS TWO LINES, NOT ONE DECISION. If the owner enables it in this release, the entry
//   gains: 'On AI Arena, a 4-hour or daily chart can propose trend lines, channels and other
//   structures for you to keep or discard.' - and nothing about the empty state, which is a
//   detail of using it rather than a feature. If it stays off, the entry stays as it is and the
//   feature is announced in the release that turns it on.
//
//   UPDATE 2026-11-07: THE MIGRATION IS APPLIED ON PROD - the owner ran it himself after the
//   permission layer refused both QA and PM/DevOps. `draw_structure_count` exists on
//   `lhq_grok_usage` (23 columns, exactly one added), and the other gates check out free: the route
//   has no feature flag, GROK_API_KEY provably works (50 of 77 usage rows carry real calls), and
//   one entitled account exists.
//
//   THE LINE IS STILL OUT, because PM/DevOps's condition was "confirmed live on prod, with no
//   NOT_ENABLED from a real request" and `draw_structure_count` is still 0 - nobody has called it,
//   deliberately, since it is a metered xAI path that spends the owner's money. Applied is not
//   confirmed, and that distinction is the whole reason the line was held in the first place.
//
//   IT IS NOW ONE ACTION AWAY AND THE PROOF IS SELF-RECORDING: one Quick call by the owner on his
//   own account takes that counter to 1, and the evidence lands in the database rather than in a
//   report anyone has to trust. The sentence below is ready for the release after that.
//
//   STILL HELD ON 2026-11-10, AND NOT FOR THE ORIGINAL REASON. PM/DevOps asked for the line to go
//   into this release on the grounds that Draw Structure "has been live on prod since the 11-07
//   release (column present, route enabled)". The column and the route are indeed live - that much
//   is measured above. But PM/DevOps's OWN condition, recorded eight lines up, was "confirmed live
//   on prod, with no NOT_ENABLED from a real request", and the evidence for that is
//   `draw_structure_count > 0`.
//
//   I COULD NOT MEASURE IT: the Supabase connector was down when this was written, so the counter
//   is unknown to me rather than zero. An unknown is not a confirmation, and announcing a paid
//   feature to every reader of /changelog on "applied, therefore working" is exactly the inference
//   this block was created to refuse. The sentence is drafted and ready; it needs one person to
//   read the counter.
//
//   MEASURED ON 2026-11-06, AND IT WAS STILL OFF THEN, which is why it stayed out of that entry.
//   Both databases, queried directly rather than inferred from the migrations folder:
//
//     prod (qdpwhnvmhqgzijuwopso)  draw_structure_count column: ABSENT   20261031a applied: NO
//     dev  (wdtjhrilakoitfcezxpx)  draw_structure_count column: ABSENT   20261031a applied: NO
//
//   `qa` and `staging` both point at the dev database, so that is all four environments. The
//   route's gate turns a `not_enabled` reason into `503 NOT_ENABLED` (route.ts:438-441), so a
//   Pro user clicking Draw Structure today gets a 503 and nothing else.
//
//   PM/DevOps asked for the line on the grounds that Draw Structure is "the one thing a Pro user
//   would want to hear about" in this release. That is true about the feature and is exactly why
//   it must wait: the entry would be the first thing a Pro user reads and the thing they would
//   immediately go and try. Announcing it is announcing a 503. Rule 2 and the owner's standing
//   rule both land the same way, and the pre-drafted sentence above is ready for whichever
//   release applies 20261031a.
//
//   The release tag's own summary agrees - 'What a user can see: #1804 only' - and the other
//   27 commits are tests, QA tooling, CI corrections and documentation with no runtime effect.
//
// WHERE THE LIST STARTS. 2026-09-05 is the first tag with a real description;
// everything before it is "Release <date>". FIRST_ENTRY_NOTE on the page says
// so, so a reader is not left wondering whether the product existed before it.
//
// KNOWN GAP, stated rather than hidden: nothing updates this file when a
// release ships. It is a file somebody has to remember to edit - the same shape
// as RELEASE_PR_PAUSED. Making the tag the source at build time would fix it
// and is not in this change.

export interface ChangelogEntry {
  /** ISO date of the tag, used as the heading and the React key. */
  date: string;
  /** The git tag this came from. Provenance for the next editor; never rendered. */
  tag: string;
  /** Plain-language, user-visible lines. Never empty - an entry with no items is omitted instead. For a grouped entry this is the English lines of every group, in order. */
  items: string[];
  /** The same lines under group headings (English). Present on the release entries written in five languages. */
  groups?: ChangelogGroup[];
  /** The groups in Korean, Chinese, Russian and Arabic, AI-drafted (not legal text). A language missing here reads the English groups. */
  translations?: Partial<Record<'ko' | 'zh' | 'ru' | 'ar', ChangelogGroup[]>>;
}
export interface ChangelogGroup { title: string; items: string[] }

/** The batch release entry's text in five languages. The Korean, Chinese, Russian and Arabic are AI-drafted and have not been read by a native speaker (the changelog is not legal text). */
const BATCH: Record<'en' | 'ko' | 'zh' | 'ru' | 'ar', ChangelogGroup[]> = {
  en: [
    { title: "Accuracy", items: [
      "The squeeze score counts only when at least two readings agree, and the Dashboard, Scanner and Arena show the same number.",
      "The Market Read verdict reads Strong, Mixed or Weak conditions, and says about 45 of its 100 points are the time of week.",
      "Funding is shown per 8 hours on every contract, with one set of bands for its colour and words.",
      "The Distribution alert fires at 70% of what the available readings can score, not at a fixed 70.",
      "The Market Read says how much of its score is known, and 'Not available' when too little has loaded.",
      "Dashboard tiles say what they measure and how old they are; open interest says 'Measuring' until it has a baseline.",
      "The Journal leaves trades with no size out of profit totals and charts, and ranks nothing under 5 decided trades.",
      "Correlation waits for every coin and says how many it rests on; the economic calendar says when its schedule was checked.",
      "The liquidation layer follows the chart timeframe, and zones already closed through are no longer drawn.",
      "Page text matches what the product does, from the FAQ and Help to the landing page.",
      "Signal markers on the Arena chart sit at the price where the signal fired, and a hollow marker shows while a signal is still forming.",
      "The EMA strategies draw their lines on weekly and monthly charts, and say which ones need more history.",
      "Coins without a live feed refresh their price every minute.",
      "The market sessions page has China's 2027 holiday dates, as published by the State Council.",
      "The Briefing says when positioning data is not in yet.",
      "Liquidation levels are kept per coin, so numbers from different coins never mix.",
      "Market grades say \"Partial read\" when an input was not read.",
      "The Briefing's macro figures carry their date and age.",
      "Funding rates show for FET, BONK and PEPE.",
      "Playbook plays are worded as ideas traders use, not as promises.",
      "The one-hour liquidation line says plainly what got liquidated.",
      "A reading that has not arrived shows a gap, not a figure, and the Funding 7-day chart fits its data.",
      "The liquidation cluster table says when its 24-hour history is incomplete.",
      "Scanner and Markets show how old their figures are.",
    ] },
    { title: "Alerts", items: [
      "The Fear & Greed alert follows the levels you set, and the squeeze alert needs two readings to agree.",
      "Telegram alerts state funding per 8 hours, show times in your own time zone and use your language.",
      "Buttons that wait on the server stop after 15 seconds and say so.",
      "The limits of 10 coins and 3 timeframes on Alerts also hold on our side, and linking Telegram needs Pro on our side too.",
      "Price alerts say when they cannot reach you, and warn before you save a price the market has already passed.",
      "You can edit a price alert where it is, and a fired alert stays in the list so you can set it again.",
      "The Alerts list writes prices the way the Telegram alert does.",
      "Push alerts follow the account you are signed in to, and arrive in your language.",
      "The Check Alerts Now button is gone; alerts check on their own.",
      "Disconnecting Telegram is one button that asks a clear question first, with Undo for six seconds.",
      "Tapping an alert notification opens the right page.",
      "Blocked notifications show the steps for your own browser, not a grey box.",
      "At the alert limit you can replace the oldest alert in one step.",
      "The Telegram bot has a command menu and warns when a chat is linked to another account.",
    ] },
    { title: "AI", items: [
      "AI reads use the page's words and cut-offs: funding per 8 hours, long-share edges at 58% and 65%, readings instead of bullish or bearish labels.",
      "Whale trades are read for 47 coins, and the AI is told how long the taker window is.",
      "AI on-chain figures need a recent date, or they are left out of the score.",
      "The Shadow Account uses the Journal's win rate.",
      "Help and FAQ state the daily AI numbers for Free, the trial and Pro.",
      "Research has three AI tools, and the Dry Powder text is written each day in your language.",
      "The Arena says why a read cannot run, and which read a line in the history was.",
      "The Arena offers Run again when your settings changed, and Update now when a newer version is ready.",
      "The confidence figure and the on-chain card say they are the AI's own estimate.",
      "The Arena's signal checklist is a table of Check, Reading and Verdict, with how many checks agree.",
      "A question the AI did not answer goes back into the box with Try again.",
      "A question sent before the chat opens is kept.",
      "The chart draws every indicator your picked strategy uses.",
      "The EMA ribbon extends as older candles load.",
    ] },
    { title: "Account and billing", items: [
      "Changing your password asks for the current one and signs out your other devices.",
      "Help and FAQ say what the 14-day trial includes: one trial per person, signals on BTC, ETH and SOL, and none for disposable emails.",
      "Problem reports you send are kept for up to 90 days.",
      "Sign-up with a password asks for your email only.",
      "Signing in from a locked page brings you back to it, keeping your coin and timeframe.",
      "A stuck security check points to Continue with Google, and the reset-link screen can send the email again.",
      "The welcome email goes only to an address you confirmed.",
      "A Pro account sees only its confirmation on the Upgrade page, and a late payment is not offered again.",
      "A payment you made is drawn as a receipt, and the Upgrade page keeps checking for it by itself.",
      "The trial-ending email lists only what you can open today.",
      "Cancelling your subscription inside Settings asks first, keeps your access until the paid period ends, and can be undone.",
      "Deleting your account is a button with a clear question that says what goes.",
      "You can download everything we hold about your account as one file.",
      "A failed renewal and an ended trial are each said once at the top of the page, with the way to fix it.",
      "After you pay, a Welcome to Pro screen shows what you just unlocked.",
      "Research no longer shows a sign-in line to signed-in visitors while the page loads.",
      "You can change your sign-in email in Settings; a confirmation link goes to the new address.",
      "Monthly Pro can switch to Pro yearly in Settings, starting when the month ends.",
      "Settings shows your saved choices straight away after a reload.",
    ] },
    { title: "Languages", items: [
      "AI reads, chat and the research tools answer in your language.",
      "Telegram alert lines also speak Vietnamese, Portuguese (Brazil), Turkish, Spanish and Indonesian.",
      "Welcome, trial and account emails are written in your account's language.",
      "The newest release notes on this page are in your language.",
      "Your page language is saved when you first sign in.",
      "The risk notices on the landing page are in the page's language.",
      "The Korean footer line on Disclaimer, Privacy and Terms is now in Korean.",
    ] },
    { title: "Everyday use", items: [
      "Deleting a trade or a hypothesis asks first, and deletes that had no question can be undone.",
      "The Journal opens on History, says what is wrong in the log form, and offers a next step when you have too few trades.",
      "Every glossary term has its own page, and Help, FAQ and About link the pages they name.",
      "Report a problem opens with the topic already chosen from Refund, Status, Security and Accessibility.",
      "The error screen and the offline screen bring you back on their own.",
      "The Arena and the Correlation Heatmap explain how to read them, with a short FAQ.",
      "Setup keeps your country, account size range and trading style, and the country starts as your browser's.",
      "The calculator's maintenance margin starts at the exchange's first-tier rate.",
      "Coin search finds names, and Markets keeps your search, sort and page.",
      "Calculators and half-written notes keep what you typed.",
      "The Scanner offers to show all setups when the strong-only list is empty.",
      "Live tracking, the economic calendar and Correlation say when they could not load, with Try again.",
      "A timeframe locked by your plan says why.",
      "You edit the watchlist right where it shows.",
      "The Journal no longer breaks on a trade with an unexpected result.",
      "Signed out, Settings lists only real sections, and Contact opens on the form.",
    ] },
    { title: "Look and feel", items: [
      "Pages share one plain style: News, Hours, Calculator, Funding, Markets, Briefing, Liquidation map, Correlation and Research.",
      "On phones Ask AI is the sixth tab at the bottom, with no floating button.",
      "On phones the calendar time stays on one line, short words are not split, and page titles scale down.",
      "The landing page has plain section headings, real facts in the hero row and 44 pixel tap areas.",
      "An empty News page draws a quiet feed instead of a blank.",
      "The error screen and the offline screen have a small drawing.",
      "The Funding page fits a phone: a one-word signal, the market lean in three columns, no sideways scrolling.",
      "Dashboard panels have even margins.",
      "Ask AI and the Setup chip step aside from fields you type in.",
    ] },
  ],
  ko: [
    { title: "정확도", items: [
      "스퀴즈 점수는 두 가지 이상의 지표가 일치할 때만 반영되며, 대시보드·스캐너·아레나가 같은 숫자를 보여줍니다.",
      "시장 읽기 판정이 '강한 여건 / 혼합 여건 / 약한 여건'으로 표시되며, 100점 중 약 45점이 요일과 시간대에서 나온다고 알려줍니다.",
      "펀딩은 모든 계약에서 8시간 기준으로 표시되고, 색과 표현은 하나의 구간 기준을 따릅니다.",
      "분포 알림은 고정 70이 아니라 계산 가능한 지표 점수의 70%에서 울립니다.",
      "시장 읽기는 점수 중 확인된 비율을 알려주고, 데이터가 부족하면 '이용할 수 없음'이라고 표시합니다.",
      "대시보드 타일은 무엇을 측정하는지와 얼마나 오래됐는지를 알려주며, 미결제약정은 기준선이 생기기 전까지 '측정 중'으로 표시됩니다.",
      "저널은 규모가 없는 거래를 손익 합계와 차트에서 제외하고, 확정 거래가 5건 미만이면 순위를 매기지 않습니다.",
      "상관관계는 모든 코인이 로드될 때까지 기다리고 몇 개 코인에 근거하는지 알려주며, 경제 캘린더는 일정을 확인한 날짜를 표시합니다.",
      "청산 레이어는 차트 시간대를 따르며, 이미 가격이 지나간 구간은 더 이상 그려지지 않습니다.",
      "FAQ와 도움말부터 랜딩 페이지까지, 페이지 문구가 제품의 실제 동작과 일치합니다.",
      "아레나 차트의 신호 표시가 신호가 나온 가격에 놓이고, 신호가 아직 형성 중일 때는 속이 빈 표시가 나타납니다.",
      "EMA 전략은 주봉과 월봉 차트에도 선을 그리고, 어떤 전략에 더 많은 기록이 필요한지 알려줍니다.",
      "실시간 피드가 없는 코인은 가격을 1분마다 새로 고칩니다.",
      "시장 세션 페이지에 국무원이 발표한 중국의 2027년 휴일 일정이 반영되었습니다.",
      "브리핑은 포지셔닝 데이터가 아직 들어오지 않았을 때 그렇다고 알려줍니다.",
      "청산 수준은 코인별로 따로 보관되어 서로 다른 코인의 수치가 섞이지 않습니다.",
      "시장 등급은 일부 입력을 읽지 못하면 '부분 판독'이라고 표시합니다.",
      "브리핑의 거시 지표에는 날짜와 경과 시간이 함께 표시됩니다.",
      "FET, BONK, PEPE의 펀딩 비율이 표시됩니다.",
      "플레이북의 전략은 약속이 아니라 트레이더들이 쓰는 아이디어로 표현됩니다.",
      "1시간 청산 요약은 무엇이 청산되었는지 분명하게 말해 줍니다.",
      "아직 도착하지 않은 값은 숫자 대신 빈칸으로 표시되고, 펀딩 7일 차트는 데이터에 맞게 그려집니다.",
      "청산 클러스터 표는 24시간 기록이 불완전할 때 그 사실을 알려 줍니다.",
      "스캐너와 마켓에 수치가 얼마나 오래되었는지 표시됩니다.",
    ] },
    { title: "알림", items: [
      "공포·탐욕 알림은 직접 설정한 수준을 따르고, 스퀴즈 알림은 두 가지 지표가 일치해야 울립니다.",
      "텔레그램 알림은 펀딩을 8시간 기준으로 표기하고, 시간은 내 시간대로, 언어는 내 언어로 보여줍니다.",
      "서버를 기다리는 버튼은 15초 후 멈추고 그 사실을 알려줍니다.",
      "알림 페이지의 코인 10개·시간대 3개 한도가 서버에서도 적용되며, 텔레그램 연결도 서버에서 Pro를 확인합니다.",
      "가격 알림은 알림이 전달되지 못할 때 알려주고, 시장이 이미 지나간 가격을 저장하기 전에 경고합니다.",
      "가격 알림을 그 자리에서 수정할 수 있고, 울린 알림은 목록에 남아 다시 설정할 수 있습니다.",
      "알림 목록은 텔레그램 알림과 같은 방식으로 가격을 표기합니다.",
      "푸시 알림은 로그인한 계정을 따르고 내 언어로 도착합니다.",
      "‘지금 알림 확인’ 버튼이 사라졌습니다. 알림은 스스로 확인됩니다.",
      "텔레그램 연결 해제는 버튼 하나이며, 먼저 분명하게 확인하고 6초 동안 되돌릴 수 있습니다.",
      "알림을 누르면 올바른 페이지가 열립니다.",
      "알림이 차단되어 있으면 회색 상자 대신 사용 중인 브라우저의 해제 방법이 표시됩니다.",
      "알림 한도에 도달하면 한 번에 가장 오래된 알림을 교체할 수 있습니다.",
      "텔레그램 봇에 명령 메뉴가 생겼고, 채팅이 다른 계정에 연결되어 있으면 알려 줍니다.",
    ] },
    { title: "AI", items: [
      "AI 분석은 페이지와 같은 표현과 기준을 사용합니다: 펀딩은 8시간 기준, 롱 비중 기준은 58%와 65%, 강세·약세 라벨 대신 있는 그대로의 수치입니다.",
      "고래 거래는 47개 코인에 대해 읽고, AI에게 테이커 구간의 길이를 알려줍니다.",
      "AI의 온체인 수치는 최근 날짜가 있어야 하며, 없으면 점수에서 제외됩니다.",
      "섀도 계정은 저널과 같은 승률을 사용합니다.",
      "도움말과 FAQ에 무료, 체험, Pro의 일일 AI 한도 숫자가 명시되어 있습니다.",
      "리서치에 AI 도구 세 가지가 있으며, 드라이 파우더 설명은 매일 내 언어로 작성됩니다.",
      "아레나는 분석을 실행할 수 없는 이유와 기록의 한 줄이 어떤 분석이었는지 알려줍니다.",
      "아레나는 설정이 바뀌면 다시 실행을, 새 버전이 준비되면 지금 업데이트를 제안합니다.",
      "신뢰도 수치와 온체인 카드는 AI 자체 추정치라고 알려줍니다.",
      "아레나의 신호 체크리스트는 확인 항목, 수치, 판정으로 이루어진 표이며 몇 개 항목이 일치하는지 보여줍니다.",
      "AI가 답하지 못한 질문은 다시 시도 버튼과 함께 입력창으로 돌아옵니다.",
      "채팅이 열리기 전에 보낸 질문도 사라지지 않고 유지됩니다.",
      "차트는 선택한 전략이 쓰는 모든 지표를 그립니다.",
      "더 오래된 캔들이 불러와지면 EMA 리본도 함께 길어집니다.",
    ] },
    { title: "계정 및 결제", items: [
      "비밀번호를 바꿀 때 현재 비밀번호를 묻고, 다른 기기에서는 로그아웃됩니다.",
      "도움말과 FAQ가 14일 체험에 포함된 내용을 설명합니다: 1인 1회, BTC·ETH·SOL 신호, 일회용 이메일은 제외.",
      "보내신 문제 신고는 최대 90일간 보관됩니다.",
      "비밀번호로 가입할 때는 이메일만 묻습니다.",
      "잠긴 페이지에서 로그인하면 코인과 시간대를 유지한 채 그 페이지로 돌아옵니다.",
      "보안 확인이 멈추면 Google로 계속하기를 안내하고, 재설정 링크 화면에서 이메일을 다시 보낼 수 있습니다.",
      "환영 이메일은 확인된 주소로만 발송됩니다.",
      "Pro 계정은 업그레이드 페이지에서 확인 화면만 보고, 늦게 도착한 결제는 다시 권유하지 않습니다.",
      "결제하면 영수증이 표시되고, 업그레이드 페이지가 스스로 결제를 계속 확인합니다.",
      "체험 종료 이메일에는 지금 열 수 있는 기능만 나옵니다.",
      "설정에서 구독을 취소하기 전에 먼저 확인하고, 결제 기간이 끝날 때까지 이용할 수 있으며, 취소를 되돌릴 수 있습니다.",
      "계정 삭제는 무엇이 사라지는지 알려주는 분명한 질문이 있는 버튼입니다.",
      "계정에 저장된 모든 정보를 파일 하나로 내려받을 수 있습니다.",
      "갱신 실패와 체험 종료는 페이지 맨 위에 한 번만 표시되고 해결 방법도 함께 나옵니다.",
      "결제하면 방금 열린 기능을 보여주는 Pro 환영 화면이 나옵니다.",
      "리서치는 페이지를 불러오는 동안 로그인한 방문자에게 로그인 안내를 더 이상 보여주지 않습니다.",
      "설정에서 로그인 이메일을 바꿀 수 있으며, 확인 링크가 새 주소로 전송됩니다.",
      "월간 Pro는 설정에서 연간 Pro로 바꿀 수 있으며, 이번 달이 끝날 때 시작됩니다.",
      "새로고침해도 저장한 선택이 설정 화면에 바로 나타납니다.",
    ] },
    { title: "언어", items: [
      "AI 분석, 채팅, 리서치 도구가 내 언어로 답합니다.",
      "텔레그램 알림 문구가 베트남어, 포르투갈어(브라질), 터키어, 스페인어, 인도네시아어로도 제공됩니다.",
      "환영, 체험, 계정 이메일이 계정에 설정한 언어로 작성됩니다.",
      "이 페이지의 최신 릴리스 노트가 내 언어로 제공됩니다.",
      "처음 로그인할 때 페이지 언어가 저장됩니다.",
      "랜딩 페이지의 위험 고지가 페이지 언어로 표시됩니다.",
      "면책, 개인정보, 이용약관 페이지의 한국어 하단 문구가 이제 한국어로 표시됩니다.",
    ] },
    { title: "일상 사용", items: [
      "거래나 가설을 삭제하기 전에 먼저 확인하고, 확인이 없던 삭제는 되돌릴 수 있습니다.",
      "저널은 기록 탭으로 열리고, 입력 양식에서 무엇이 잘못됐는지 알려주며, 거래가 적으면 다음 단계를 안내합니다.",
      "모든 용어집 항목에 자체 페이지가 있고, 도움말·FAQ·소개가 언급하는 페이지로 연결됩니다.",
      "문제 신고는 환불, 상태, 보안, 접근성 중 주제가 미리 선택된 채로 열립니다.",
      "오류 화면과 오프라인 화면은 스스로 복구됩니다.",
      "아레나와 상관관계 히트맵은 읽는 방법을 짧은 FAQ와 함께 설명합니다.",
      "설정 마법사는 국가, 계좌 규모 범위, 매매 스타일을 기억하며 국가는 브라우저 지역으로 시작합니다.",
      "계산기의 유지 증거금은 거래소의 1단계 비율로 시작합니다.",
      "코인 검색은 이름으로도 찾아 주고, 마켓은 검색어·정렬·페이지를 기억합니다.",
      "계산기와 쓰다 만 메모는 입력한 내용을 유지합니다.",
      "강한 신호만 보는 목록이 비어 있으면 스캐너가 모든 셋업 보기를 제안합니다.",
      "실시간 추적, 경제 캘린더, 상관관계는 불러오지 못하면 그렇게 알리고 다시 시도 버튼을 보여 줍니다.",
      "요금제 때문에 잠긴 시간대는 그 이유를 알려 줍니다.",
      "관심 목록은 보이는 자리에서 바로 편집할 수 있습니다.",
      "예상 밖의 결과가 있는 거래가 있어도 매매일지가 더 이상 멈추지 않습니다.",
      "로그아웃 상태에서는 설정에 실제 항목만 나오고, 문의는 양식으로 바로 열립니다.",
    ] },
    { title: "화면과 느낌", items: [
      "뉴스, 시간, 계산기, 펀딩, 시장, 브리핑, 청산 지도, 상관관계, 리서치 페이지가 하나의 담백한 스타일을 따릅니다.",
      "휴대폰에서는 AI에게 묻기가 하단의 여섯 번째 탭이 되고, 떠 있는 버튼은 없습니다.",
      "휴대폰에서 캘린더 시간은 한 줄로 유지되고, 짧은 단어는 쪼개지지 않으며, 페이지 제목은 화면에 맞게 줄어듭니다.",
      "랜딩 페이지는 담백한 섹션 제목, 실제 사실을 담은 히어로 줄, 44픽셀 터치 영역을 갖췄습니다.",
      "비어 있는 뉴스 페이지에는 빈 화면 대신 조용한 피드 그림이 나타납니다.",
      "오류 화면과 오프라인 화면에 작은 그림이 들어갑니다.",
      "펀딩 페이지가 휴대폰에 맞습니다: 한 단어 신호, 세 칸으로 나뉜 시장 쏠림, 가로 스크롤 없음.",
      "대시보드 패널의 여백이 고르게 맞춰졌습니다.",
      "AI에게 묻기와 설정 칩은 입력 중인 칸을 가리지 않고 비켜 줍니다.",
    ] },
  ],
  zh: [
    { title: "准确性", items: [
      "挤压评分只在至少两个读数一致时才计入，仪表盘、扫描器和 Arena 显示同一个数字。",
      "市场解读的结论显示为“条件强 / 好坏参半 / 条件弱”，并说明 100 分中约 45 分来自一周中的时间。",
      "所有合约的资金费率都按每 8 小时显示，颜色和文字用同一套区间。",
      "分布提醒在可用读数所能得分的 70% 时触发，而不是固定的 70。",
      "市场解读会说明评分中有多少是已知的，数据加载太少时显示“暂无”。",
      "仪表盘磁贴会说明衡量什么、数据有多旧；未平仓量在有基准前显示“测量中”。",
      "日志把没有仓位大小的交易排除在盈亏合计和图表之外，已定结果的交易少于 5 笔时不排名。",
      "相关性会等所有币种加载完，并说明基于多少个币种；经济日历会说明日程的核对日期。",
      "清算图层跟随图表周期，价格已穿过的区域不再绘制。",
      "从 FAQ 和帮助到落地页，页面文字与产品实际功能一致。",
      "Arena 图表上的信号标记落在信号触发的价格上，信号仍在形成时会显示空心标记。",
      "EMA 策略在周线和月线图上也会画出线条，并说明哪些需要更多历史数据。",
      "没有实时数据源的币种每分钟刷新一次价格。",
      "市场时段页面加入了国务院公布的中国 2027 年节假日日期。",
      "简报会在持仓数据尚未到达时说明这一点。",
      "清算价位按币种分别保存，不同币种的数字不会混在一起。",
      "有输入未能读取时，市场评级会显示“部分读取”。",
      "简报中的宏观数据附有日期和时效。",
      "FET、BONK 和 PEPE 现在会显示资金费率。",
      "手册中的玩法改为交易者常用思路的表述，而不是承诺。",
      "一小时清算的说明直接写明哪一方被清算。",
      "尚未到达的读数显示为空缺而不是数字，资金费率7日图表也会贴合其数据范围。",
      "清算集群表在24小时记录不完整时会明确说明。",
      "扫描器和市场页会显示数据有多旧。",
    ] },
    { title: "提醒", items: [
      "恐惧与贪婪提醒遵循你设置的水平，挤压提醒需要两个读数一致才触发。",
      "Telegram 提醒按每 8 小时表示资金费率，用你的时区显示时间，并使用你的语言。",
      "等待服务器的按钮会在 15 秒后停止并告知你。",
      "提醒页面 10 个币种和 3 个周期的上限在服务器端也生效，连接 Telegram 也在服务器端检查 Pro。",
      "价格提醒会在无法送达时告诉你，并在你保存市场已经越过的价格之前发出警告。",
      "价格提醒可以原地编辑，已触发的提醒会留在列表中，方便再次设置。",
      "提醒列表书写价格的方式与 Telegram 提醒一致。",
      "推送提醒跟随你登录的账户，并以你的语言送达。",
      "“立即检查提醒”按钮已移除，提醒会自行检查。",
      "断开 Telegram 只需一个按钮，先给出清楚的确认，并可在六秒内撤销。",
      "点按提醒通知会打开对应的页面。",
      "通知被屏蔽时，会显示适合你浏览器的开启步骤，而不是灰色弹框。",
      "达到提醒上限时，可一步替换最早的提醒。",
      "Telegram 机器人新增命令菜单，并会在聊天已绑定其他账户时提醒。",
    ] },
    { title: "AI", items: [
      "AI 解读使用页面相同的措辞和界限：资金费率按每 8 小时，多头占比界限为 58% 和 65%，用客观读数代替看涨或看跌标签。",
      "鲸鱼交易按 47 个币种读取，并告诉 AI 主动成交窗口有多长。",
      "AI 的链上数据必须带有近期日期，否则不计入评分。",
      "影子账户使用日志的胜率。",
      "帮助和 FAQ 写明免费版、试用和 Pro 的每日 AI 次数。",
      "研究页有三个 AI 工具，干火药（Dry Powder）说明每天用你的语言生成。",
      "Arena 会说明某个解读为何无法运行，以及历史中的某一行是哪种解读。",
      "设置更改后 Arena 提供“再次运行”，有新版本时提供“立即更新”。",
      "置信度数字和链上卡片会说明这是 AI 自己的估计。",
      "Arena 的信号清单是由检查项、读数和判定组成的表格，并显示有几项一致。",
      "AI 没有回答的问题会连同“重试”按钮回到输入框。",
      "聊天窗口打开之前发出的问题不会丢失。",
      "图表会画出你所选策略用到的每个指标。",
      "加载更早的K线时，EMA 色带会随之延伸。",
    ] },
    { title: "账户与账单", items: [
      "修改密码时会要求输入当前密码，并让你的其他设备退出登录。",
      "帮助和 FAQ 说明 14 天试用包含的内容：每人一次，BTC、ETH、SOL 的信号，一次性邮箱不享受。",
      "你发送的问题报告最多保留 90 天。",
      "用密码注册时只询问邮箱。",
      "从被锁定的页面登录后会返回该页面，并保留你的币种和周期。",
      "安全验证卡住时会提示使用 Google 继续，重置链接页面也可以重新发送邮件。",
      "欢迎邮件只会发送到你已确认的邮箱地址。",
      "Pro 账户在升级页面只会看到确认信息，迟到的付款不会再次被推荐。",
      "你完成的付款会显示为收据，升级页面会自行持续检查付款。",
      "试用结束邮件只列出你现在能打开的功能。",
      "在设置中取消订阅前会先询问，付费期结束前仍可使用，并且可以撤销。",
      "删除账户是一个带有清晰提问的按钮，会说明哪些内容会被删除。",
      "你可以把我们保存的账户全部数据下载为一个文件。",
      "续费失败和试用结束各会在页面顶部提示一次，并附上解决办法。",
      "付款后会出现“欢迎使用 Pro”页面，显示你刚刚解锁的功能。",
      "研究页面在加载时不再向已登录的访客显示登录提示。",
      "可以在设置中更改登录邮箱，确认链接会发到新地址。",
      "月度 Pro 可在设置中切换为年度 Pro，本月结束时生效。",
      "刷新后，设置页会立即显示你保存的选择。",
    ] },
    { title: "语言", items: [
      "AI 解读、聊天和研究工具用你的语言回答。",
      "Telegram 提醒文字新增越南语、巴西葡萄牙语、土耳其语、西班牙语和印尼语。",
      "欢迎、试用和账户邮件用您账户设置的语言撰写。",
      "本页最新的发布说明提供您的语言版本。",
      "首次登录时会保存你的页面语言。",
      "首页的风险提示使用页面语言显示。",
      "免责声明、隐私和条款页面的韩语页脚现在是韩语。",
    ] },
    { title: "日常使用", items: [
      "删除交易或假设前会先询问，原本没有询问的删除可以撤销。",
      "日志默认打开历史页，记录表单会说明哪里出错，交易太少时会给出下一步建议。",
      "每个术语都有自己的页面，帮助、常见问题和关于页面会链接到它们提到的页面。",
      "“报告问题”打开时已从退款、状态、安全和无障碍中选好主题。",
      "错误页面和离线页面会自行恢复。",
      "Arena 和相关性热力图用简短的常见问题说明如何阅读。",
      "设置向导会记住你的国家、账户规模区间和交易风格，国家默认取自浏览器所在地区。",
      "计算器的维持保证金默认取交易所第一档费率。",
      "币种搜索支持按名称查找，市场页会记住你的搜索、排序和页码。",
      "计算器和写到一半的笔记会保留你输入的内容。",
      "仅看强信号的列表为空时，扫描器会提供“显示全部”。",
      "实时跟踪、经济日历和相关性无法加载时会明确提示，并提供“重试”。",
      "因套餐而锁定的时间周期会说明原因。",
      "你可以直接在自选列表原处编辑它。",
      "遇到结果异常的交易时，交易日志不再出错。",
      "未登录时，设置页只列出真实可用的部分，联系页直接打开表单。",
    ] },
    { title: "外观与手感", items: [
      "新闻、时段、计算器、资金费率、市场、简报、清算地图、相关性和研究页面使用同一种简洁样式。",
      "在手机上，问 AI 成为底部第六个标签，不再有悬浮按钮。",
      "在手机上，日历时间保持在一行，短词不会被拆开，页面标题会随屏幕缩小。",
      "首页有简洁的分区标题、真实的数据行，以及 44 像素的点击区域。",
      "空的新闻页面会画出安静的信息流，而不是一片空白。",
      "错误页面和离线页面配有一幅小插图。",
      "资金费率页面适配手机：一个词的信号、分为三列的市场倾向，无需横向滚动。",
      "仪表盘面板的边距保持一致。",
      "“问 AI”和设置提示条会避开你正在输入的字段。",
    ] },
  ],
  ru: [
    { title: "Точность", items: [
      "Оценка сжатия учитывается, только когда совпадают как минимум два показателя; Dashboard, Scanner и Arena показывают одно число.",
      "Вердикт Market Read читается как «Сильные / Смешанные / Слабые условия» и говорит, что около 45 из 100 баллов — это время недели.",
      "Финансирование везде показано за 8 часов, цвет и слова берутся из одного набора диапазонов.",
      "Оповещение о распределении срабатывает при 70% от того, что могут набрать доступные показатели, а не при фиксированных 70.",
      "Market Read говорит, какая часть оценки известна, и пишет «Недоступно», если загружено слишком мало.",
      "Плитки на Dashboard говорят, что они измеряют и насколько свежи; открытый интерес пишет «Измеряется», пока нет базы для сравнения.",
      "Журнал не учитывает сделки без размера в суммах и графиках и не ранжирует то, где меньше 5 закрытых сделок.",
      "Корреляция ждёт все монеты и говорит, на скольких она основана; экономический календарь указывает, когда проверено расписание.",
      "Слой ликвидаций следует таймфрейму графика, а зоны, которые цена уже прошла насквозь, больше не рисуются.",
      "Тексты страниц соответствуют тому, что делает продукт, от FAQ и справки до главной.",
      "Маркеры сигналов на графике Arena стоят на цене, при которой сработал сигнал, а пока сигнал формируется, показывается пустой маркер.",
      "Стратегии EMA рисуют линии и на недельных и месячных графиках и сообщают, каким нужно больше истории.",
      "Монеты без живой ленты обновляют цену раз в минуту.",
      "На странице рыночных сессий есть праздничные даты Китая на 2027 год, опубликованные Госсоветом.",
      "Брифинг сообщает, когда данных о позиционировании ещё нет.",
      "Уровни ликвидаций хранятся по каждой монете, поэтому цифры разных монет не смешиваются.",
      "Оценка рынка пишет «Частичное чтение», если какие-то данные не прочитаны.",
      "Макроданные в брифинге показаны с датой и возрастом.",
      "Ставка финансирования теперь показана для FET, BONK и PEPE.",
      "Приёмы в Плейбуке описаны как идеи, которыми пользуются трейдеры, а не как обещания.",
      "Строка о ликвидациях за час прямо говорит, что именно ликвидировано.",
      "Данные, которые ещё не пришли, показываются пропуском, а не цифрой; график ставки финансирования за 7 дней подогнан под свои данные.",
      "Таблица кластеров ликвидаций сообщает, когда её 24-часовая история неполная.",
      "Сканер и Рынки показывают, насколько свежи их данные.",
    ] },
    { title: "Оповещения", items: [
      "Оповещение Fear & Greed следует заданным вами уровням, а оповещение о сжатии требует совпадения двух показателей.",
      "Оповещения в Telegram указывают финансирование за 8 часов, показывают время в вашем часовом поясе и на вашем языке.",
      "Кнопки, ожидающие сервер, останавливаются через 15 секунд и сообщают об этом.",
      "Лимиты 10 монет и 3 таймфреймов на странице оповещений действуют и на нашей стороне; подключение Telegram тоже проверяет Pro на сервере.",
      "Ценовые оповещения сообщают, если не могут до вас дойти, и предупреждают перед сохранением цены, которую рынок уже прошёл.",
      "Ценовое оповещение можно изменить на месте, а сработавшее остаётся в списке, чтобы задать его снова.",
      "Список оповещений записывает цены так же, как оповещение в Telegram.",
      "Push-уведомления следуют за аккаунтом, в который вы вошли, и приходят на вашем языке.",
      "Кнопки «Проверить оповещения сейчас» больше нет: оповещения проверяются сами.",
      "Отключение Telegram — одна кнопка с понятным вопросом и отменой в течение шести секунд.",
      "Нажатие на уведомление об оповещении открывает нужную страницу.",
      "Если уведомления заблокированы, показываются шаги для вашего браузера, а не серое окно.",
      "При достижении лимита оповещений самое старое можно заменить одним нажатием.",
      "У бота Telegram есть меню команд, и он предупреждает, если чат привязан к другой учётной записи.",
    ] },
    { title: "AI", items: [
      "AI-разборы используют слова и границы страниц: финансирование за 8 часов, границы доли лонгов 58% и 65%, обычные показатели вместо меток «бычий» и «медвежий».",
      "Крупные сделки читаются по 47 монетам, а AI знает длину окна тейкеров.",
      "Ончейн-данные от AI должны иметь свежую дату, иначе они не входят в оценку.",
      "Shadow Account использует винрейт журнала.",
      "Справка и FAQ называют дневные лимиты AI для Free, пробного периода и Pro.",
      "В Research три AI-инструмента, а текст Dry Powder каждый день пишется на вашем языке.",
      "Arena объясняет, почему разбор не может выполниться и каким был разбор в строке истории.",
      "Arena предлагает «Запустить снова», когда настройки изменились, и «Обновить сейчас», когда готова новая версия.",
      "Показатель уверенности и карточка ончейна сообщают, что это собственная оценка ИИ.",
      "Чек-лист сигнала в Arena — таблица из проверки, показания и вердикта, с числом совпавших проверок.",
      "Вопрос, на который ИИ не ответил, возвращается в поле с кнопкой «Повторить».",
      "Вопрос, отправленный до открытия чата, не теряется.",
      "График рисует каждый индикатор, который использует выбранная стратегия.",
      "Лента EMA продлевается по мере подгрузки старых свечей.",
    ] },
    { title: "Аккаунт и оплата", items: [
      "При смене пароля спрашивается текущий, а ваши другие устройства выходят из аккаунта.",
      "Справка и FAQ объясняют, что входит в 14-дневный пробный период: один на человека, сигналы по BTC, ETH и SOL, не для одноразовых адресов почты.",
      "Отчёты о проблемах, которые вы отправляете, хранятся до 90 дней.",
      "Регистрация с паролем спрашивает только email.",
      "Вход со страницы с замком возвращает на неё, сохраняя вашу монету и таймфрейм.",
      "Зависшая проверка безопасности подсказывает «Продолжить через Google», а экран ссылки для сброса может отправить письмо снова.",
      "Приветственное письмо уходит только на подтверждённый адрес.",
      "Аккаунт Pro видит на странице тарифов только подтверждение, а опоздавший платёж больше не предлагается снова.",
      "Ваш платёж показывается как квитанция, а страница тарифов сама продолжает его проверять.",
      "Письмо об окончании пробного периода перечисляет только то, что вам доступно сегодня.",
      "Отмена подписки в настройках сначала спрашивает, сохраняет доступ до конца оплаченного периода и может быть отменена.",
      "Удаление аккаунта — кнопка с понятным вопросом, который говорит, что исчезнет.",
      "Всё, что мы храним об аккаунте, можно скачать одним файлом.",
      "Неудачное продление и закончившийся пробный период сообщаются один раз вверху страницы вместе со способом это исправить.",
      "После оплаты экран «Добро пожаловать в Pro» показывает, что вы только что открыли.",
      "Research больше не показывает строку входа вошедшим посетителям, пока страница загружается.",
      "Почту для входа можно сменить в Настройках: ссылка подтверждения придёт на новый адрес.",
      "Месячный Pro можно перевести на годовой в Настройках: он начнётся, когда закончится месяц.",
      "После перезагрузки Настройки сразу показывают ваш сохранённый выбор.",
    ] },
    { title: "Языки", items: [
      "AI-разборы, чат и инструменты Research отвечают на вашем языке.",
      "Строки оповещений в Telegram теперь есть и на вьетнамском, португальском (Бразилия), турецком, испанском и индонезийском.",
      "Приветственные письма, письма о пробном периоде и аккаунте написаны на языке вашего аккаунта.",
      "Заметки о последнем выпуске на этой странице — на вашем языке.",
      "Язык страницы сохраняется при первом входе.",
      "Предупреждения о рисках на главной странице написаны на языке страницы.",
      "Корейская строка внизу страниц Disclaimer, Privacy и Terms теперь на корейском.",
    ] },
    { title: "Повседневное использование", items: [
      "Перед удалением сделки или гипотезы спрашивается подтверждение, а удаления без вопроса можно отменить.",
      "Журнал открывается на истории, форма записи говорит, что не так, а при малом числе сделок предлагает следующий шаг.",
      "У каждого термина глоссария своя страница, а Помощь, FAQ и «О нас» ссылаются на упомянутые страницы.",
      "«Сообщить о проблеме» открывается с уже выбранной темой: возврат, статус, безопасность или доступность.",
      "Экран ошибки и экран без сети возвращают вас сами.",
      "Arena и тепловая карта корреляций объясняют, как их читать, с коротким FAQ.",
      "Мастер настройки запоминает страну, диапазон размера счёта и стиль торговли; страна сначала берётся из браузера.",
      "Поддерживающая маржа в калькуляторе по умолчанию равна ставке первого уровня биржи.",
      "Поиск монет находит и по названию, а Рынки помнят ваш поиск, сортировку и страницу.",
      "Калькуляторы и недописанные заметки сохраняют введённое.",
      "Если список только сильных сигналов пуст, Сканер предлагает показать все сетапы.",
      "Живое отслеживание, экономический календарь и Корреляция сообщают, если не загрузились, и предлагают повторить.",
      "Таймфрейм, закрытый вашим тарифом, объясняет причину.",
      "Список наблюдения вы редактируете прямо там, где он показан.",
      "Журнал больше не ломается на сделке с неожиданным результатом.",
      "Без входа в Настройках только реальные разделы, а Контакты открываются на форме.",
    ] },
    { title: "Внешний вид", items: [
      "Новости, Часы, Калькулятор, Фандинг, Рынки, Брифинг, Карта ликвидаций, Корреляция и Research оформлены в одном простом стиле.",
      "На телефоне «Спросить ИИ» — шестая вкладка внизу, плавающей кнопки нет.",
      "На телефоне время в календаре остаётся в одной строке, короткие слова не разрываются, а заголовки страниц уменьшаются.",
      "На главной странице простые заголовки разделов, реальные факты в верхней строке и области нажатия по 44 пикселя.",
      "Пустая страница новостей рисует тихую ленту вместо пустоты.",
      "Экран ошибки и экран без сети получили небольшой рисунок.",
      "Страница Фандинг подходит для телефона: сигнал одним словом, перекос рынка в три колонки, без горизонтальной прокрутки.",
      "У панелей на дашборде ровные поля.",
      "«Спросить ИИ» и плашка настройки отодвигаются от полей, в которые вы вводите.",
    ] },
  ],
  ar: [
    { title: "الدقة", items: [
      "تُحتسب درجة الضغط فقط عندما تتفق قراءتان على الأقل، وتعرض لوحة التحكم والماسح وArena الرقم نفسه.",
      "يظهر حكم قراءة السوق: ظروف قوية أو متباينة أو ضعيفة، ويذكر أن نحو 45 من 100 نقطة تعود إلى وقت الأسبوع.",
      "يُعرض التمويل لكل 8 ساعات في كل العقود، مع مجموعة نطاقات واحدة للونه وكلماته.",
      "ينطلق تنبيه التوزيع عند 70% مما تستطيع القراءات المتاحة تسجيله، لا عند 70 ثابتة.",
      "تذكر قراءة السوق كم من درجتها معروف، وتكتب «غير متاح» عندما يُحمَّل القليل جدًا.",
      "تذكر بطاقات لوحة التحكم ما تقيسه وكم عمر بياناتها؛ ويكتب الفائدة المفتوحة «جارٍ القياس» حتى تتوفر قاعدة للمقارنة.",
      "يستبعد السجل الصفقات بلا حجم من مجاميع الربح والرسوم، ولا يرتّب أي شيء بأقل من 5 صفقات محسومة.",
      "ينتظر الارتباط كل العملات ويذكر عدد ما يعتمد عليه؛ ويذكر التقويم الاقتصادي متى فُحص جدوله.",
      "تتبع طبقة التصفية الإطار الزمني للرسم، ولم تعد المناطق التي اخترقها السعر تُرسم.",
      "نصوص الصفحات تطابق ما يفعله المنتج، من الأسئلة الشائعة والمساعدة إلى الصفحة الرئيسية.",
      "علامات الإشارات على مخطط Arena تقع عند السعر الذي ظهرت عنده الإشارة، وتظهر علامة مفرغة ما دامت الإشارة قيد التكوّن.",
      "استراتيجيات EMA ترسم خطوطها على المخططات الأسبوعية والشهرية، وتذكر أيها يحتاج إلى سجل أطول.",
      "العملات التي لا يتوفر لها بث مباشر يتجدد سعرها كل دقيقة.",
      "تتضمن صفحة جلسات السوق تواريخ عطلات الصين لعام 2027 كما نشرها مجلس الدولة.",
      "يذكر الملخص عندما لا تكون بيانات التموضع قد وصلت بعد.",
      "تُحفظ مستويات التصفية لكل عملة على حدة، فلا تختلط أرقام العملات المختلفة.",
      "يعرض تقييم السوق «قراءة جزئية» عندما لا تُقرأ بعض المدخلات.",
      "تظهر الأرقام الكلية في الإحاطة مع تاريخها وعمرها.",
      "تظهر معدلات التمويل الآن لعملات FET وBONK وPEPE.",
      "صيغت أساليب الدليل على أنها أفكار يستخدمها المتداولون، لا وعود.",
      "يوضح سطر تصفيات الساعة الأخيرة بصراحة ما الذي جرت تصفيته.",
      "القراءة التي لم تصل تظهر فراغًا بدل رقم، ويتناسب مخطط التمويل لـ7 أيام مع بياناته.",
      "يوضح جدول تجمعات التصفية عندما يكون سجل الـ24 ساعة غير مكتمل.",
      "يعرض الماسح والأسواق عمر أرقامهما.",
    ] },
    { title: "التنبيهات", items: [
      "ينطلق تنبيه الخوف والطمع وفق المستويات التي تضعها، ويتطلب تنبيه الضغط اتفاق قراءتين.",
      "تذكر تنبيهات Telegram التمويل لكل 8 ساعات، وتعرض الوقت بتوقيتك وبلغتك.",
      "الأزرار التي تنتظر الخادم تتوقف بعد 15 ثانية وتخبرك بذلك.",
      "حدّا 10 عملات و3 أطر زمنية في صفحة التنبيهات يسريان على جانبنا أيضًا، وربط Telegram يتحقق من Pro على الخادم كذلك.",
      "تنبيهات الأسعار تخبرك عندما لا تستطيع الوصول إليك، وتحذّرك قبل حفظ سعر تجاوزه السوق بالفعل.",
      "يمكنك تعديل تنبيه السعر في مكانه، ويبقى التنبيه الذي انطلق في القائمة لتعيّنه من جديد.",
      "قائمة التنبيهات تكتب الأسعار بالطريقة نفسها التي يكتبها تنبيه Telegram.",
      "تنبيهات الدفع تتبع الحساب الذي سجّلت الدخول به وتصل بلغتك.",
      "زر «تحقق من التنبيهات الآن» لم يعد موجودًا؛ فالتنبيهات تُفحص تلقائيًا.",
      "فصل Telegram بزر واحد يطرح سؤالًا واضحًا أولًا، مع إمكانية التراجع خلال ست ثوانٍ.",
      "النقر على إشعار التنبيه يفتح الصفحة الصحيحة.",
      "عند حظر الإشعارات تظهر خطوات متصفحك بدل مربع رمادي.",
      "عند بلوغ حد التنبيهات يمكنك استبدال أقدم تنبيه بخطوة واحدة.",
      "لبوت Telegram قائمة أوامر، وينبّه عند ربط المحادثة بحساب آخر.",
    ] },
    { title: "الذكاء الاصطناعي", items: [
      "تستخدم قراءات الذكاء الاصطناعي كلمات الصفحات وحدودها: التمويل لكل 8 ساعات، وحدود حصة الشراء 58% و65%، وقراءات واضحة بدل تسميات صاعد أو هابط.",
      "تُقرأ صفقات الحيتان لـ 47 عملة، ويُخبَر الذكاء الاصطناعي بطول نافذة المتعاملين.",
      "أرقام السلسلة التي يقدمها الذكاء الاصطناعي تحتاج تاريخًا حديثًا وإلا تُستبعد من الدرجة.",
      "حساب الظل يستخدم نسبة فوز السجل.",
      "تذكر المساعدة والأسئلة الشائعة أرقام الذكاء الاصطناعي اليومية للمجاني والتجربة وPro.",
      "في Research ثلاث أدوات ذكاء اصطناعي، ويُكتب نص Dry Powder كل يوم بلغتك.",
      "يوضح Arena لماذا لا يمكن تشغيل قراءة، وأي قراءة كان سطر في السجل.",
      "يقدّم Arena «شغّل مرة أخرى» عند تغيّر إعداداتك و«حدّث الآن» عند جاهزية نسخة أحدث.",
      "رقم الثقة وبطاقة السلسلة يذكران أنه تقدير الذكاء الاصطناعي نفسه.",
      "قائمة فحص الإشارة في Arena جدول من الفحص والقراءة والحكم، مع عدد الفحوص المتفقة.",
      "السؤال الذي لم يجب عنه الذكاء الاصطناعي يعود إلى الحقل مع زر «حاول مجددًا».",
      "السؤال المُرسل قبل فتح المحادثة لا يضيع.",
      "يرسم المخطط كل مؤشر تستخدمه الاستراتيجية التي اخترتها.",
      "يمتد شريط EMA كلما حُمّلت شموع أقدم.",
    ] },
    { title: "الحساب والفواتير", items: [
      "تغيير كلمة المرور يطلب الحالية ويُخرج أجهزتك الأخرى.",
      "تذكر المساعدة والأسئلة الشائعة ما تشمله التجربة لمدة 14 يومًا: مرة لكل شخص، وإشارات BTC وETH وSOL، وليست للبريد المؤقت.",
      "تُحفظ تقارير المشكلات التي ترسلها لمدة تصل إلى 90 يومًا.",
      "التسجيل بكلمة مرور يسأل عن بريدك الإلكتروني فقط.",
      "تسجيل الدخول من صفحة مقفلة يعيدك إليها مع الاحتفاظ بعملتك وإطارك الزمني.",
      "فحص الأمان العالق يشير إلى المتابعة عبر Google، ويمكن لشاشة رابط الاستعادة إعادة إرسال البريد.",
      "رسالة الترحيب تُرسل إلى عنوان مؤكَّد فقط.",
      "حساب Pro يرى تأكيده فقط في صفحة الترقية، ولا يُعرض عليه دفع متأخر مرة أخرى.",
      "الدفعة التي أجريتها تُعرض كإيصال، وصفحة الترقية تواصل التحقق منها بنفسها.",
      "بريد انتهاء التجربة يذكر فقط ما يمكنك فتحه اليوم.",
      "إلغاء الاشتراك من الإعدادات يسأل أولًا، ويُبقي وصولك حتى انتهاء المدة المدفوعة، ويمكن التراجع عنه.",
      "حذف الحساب زر بسؤال واضح يذكر ما سيُحذف.",
      "يمكنك تنزيل كل ما نحتفظ به عن حسابك في ملف واحد.",
      "فشل التجديد وانتهاء التجربة يُذكر كل منهما مرة واحدة أعلى الصفحة مع طريقة الإصلاح.",
      "بعد الدفع تعرض شاشة «مرحبًا بك في Pro» ما فتحته للتو.",
      "لم يعد البحث يعرض سطر تسجيل الدخول للزوار المسجّلين أثناء تحميل الصفحة.",
      "يمكنك تغيير بريد الدخول من الإعدادات، وسيصل رابط التأكيد إلى العنوان الجديد.",
      "يمكن للاشتراك الشهري في Pro التحول إلى Pro السنوي من الإعدادات، ويبدأ عند انتهاء الشهر.",
      "تعرض الإعدادات خياراتك المحفوظة فورًا بعد إعادة التحميل.",
    ] },
    { title: "اللغات", items: [
      "قراءات الذكاء الاصطناعي والدردشة وأدوات Research تجيب بلغتك.",
      "سطور تنبيهات Telegram متوفرة الآن أيضًا بالفيتنامية والبرتغالية (البرازيل) والتركية والإسبانية والإندونيسية.",
      "رسائل الترحيب والتجربة والحساب مكتوبة بلغة حسابك.",
      "ملاحظات الإصدار الأحدث في هذه الصفحة بلغتك.",
      "تُحفظ لغة الصفحة عند أول تسجيل دخول.",
      "إشعارات المخاطر في الصفحة الرئيسية بلغة الصفحة.",
      "سطر التذييل الكوري في صفحات إخلاء المسؤولية والخصوصية والشروط أصبح بالكورية.",
    ] },
    { title: "الاستخدام اليومي", items: [
      "حذف صفقة أو فرضية يسأل أولًا، ويمكن التراجع عن الحذف الذي لم يكن يسأل.",
      "يفتح السجل على التاريخ، ونموذج التسجيل يذكر الخطأ، ويقترح خطوة تالية عندما تكون صفقاتك قليلة.",
      "لكل مصطلح في المسرد صفحته الخاصة، وصفحات المساعدة والأسئلة الشائعة وعن المنصة تربط بالصفحات التي تذكرها.",
      "«الإبلاغ عن مشكلة» يفتح والموضوع مختار مسبقًا من الاسترداد والحالة والأمان وسهولة الوصول.",
      "شاشة الخطأ وشاشة عدم الاتصال تعيدانك من تلقاء نفسيهما.",
      "يشرح Arena وخريطة الارتباط الحرارية طريقة قراءتهما بأسئلة شائعة قصيرة.",
      "يتذكر معالج الإعداد بلدك ونطاق حجم الحساب وأسلوب تداولك، ويبدأ البلد من منطقة متصفحك.",
      "يبدأ هامش الصيانة في الحاسبة بمعدل الشريحة الأولى لدى المنصة.",
      "يجد بحث العملات الأسماء أيضًا، وتحتفظ الأسواق ببحثك وترتيبك وصفحتك.",
      "تحتفظ الحاسبات والملاحظات غير المكتملة بما كتبته.",
      "إذا كانت قائمة الإشارات القوية فارغة يقترح الماسح عرض كل الإعدادات.",
      "التتبع المباشر والتقويم الاقتصادي والارتباط توضح عند تعذر التحميل مع زر «حاول مجددًا».",
      "الإطار الزمني المقفل بسبب خطتك يوضح السبب.",
      "تعدّل قائمة المتابعة في مكانها مباشرة.",
      "لم يعد دفتر التداول يتعطل عند صفقة بنتيجة غير متوقعة.",
      "قبل تسجيل الدخول تعرض الإعدادات الأقسام الفعلية فقط، وتفتح صفحة التواصل على النموذج.",
    ] },
    { title: "الشكل والإحساس", items: [
      "الأخبار والساعات والحاسبة والتمويل والأسواق والملخص وخريطة التصفية والارتباط والأبحاث تشترك في أسلوب بسيط واحد.",
      "على الهاتف يصبح «اسأل الذكاء الاصطناعي» التبويب السادس في الأسفل، دون زر عائم.",
      "على الهاتف يبقى وقت التقويم في سطر واحد، ولا تُقسَّم الكلمات القصيرة، وتصغر عناوين الصفحات.",
      "للصفحة الرئيسية عناوين أقسام بسيطة، وحقائق حقيقية في صف البطل، ومساحات نقر بحجم 44 بكسل.",
      "صفحة الأخبار الفارغة ترسم تغذية هادئة بدلًا من فراغ.",
      "شاشة الخطأ وشاشة عدم الاتصال فيهما رسم صغير.",
      "صفحة التمويل تناسب الهاتف: إشارة بكلمة واحدة، وميل السوق في ثلاثة أعمدة، دون تمرير أفقي.",
      "لوحات لوحة المعلومات ذات هوامش متساوية.",
      "يبتعد «اسأل الذكاء الاصطناعي» وشريحة الإعداد عن الحقول التي تكتب فيها.",
    ] },
  ],
};

/** Newest first, which is the order the page renders. */
export const CHANGELOG: ChangelogEntry[] = [
  {
    /* THE SECOND JANUARY BATCH (groups 1 to 5, rows 388, 389 and 392, the watchlist's letter F): PM's accepted lines. Date and tag are the UTC day of the release merge; they move if the
       merge day moves. The Korean, Chinese and Russian are AI-drafted and have not been read by a native speaker (the changelog is not legal text). */
    date: '2027-01-03',
    tag: 'v2027.01.03',
    items: [
      "The Arena keeps its shape while it loads.",
      "The chart's candles come first when you open the Arena.",
      "After your computer wakes, the chart fills in the candles in between.",
      "Strategy names and liquidation tags keep clear of each other, also on a phone.",
      "The VWAP reclaim strategy reads the 1-minute chart all day.",
      "The stricter signals switch now also covers the EMA strategy.",
      "When a trend has turned after a signal, the Arena says that signal is over.",
      "Coin prices show each change: the digits that changed move, green when the price rises, red when it falls.",
      "Global Macro Context stands in the centre, under the Market Read, with the day's change for gold and oil.",
      "Whale trades show the time they happened.",
      "The setup letters in the watchlist are readable on every row.",
      "A price alert you edit after it fired is set again at its new level.",
      "Each push alert arrives once.",
      "RSI and squeeze alerts follow your own thresholds, also by push only.",
      "A chat answer stays in the conversation that asked.",
      "Journal notes you change on one device are the same on your others.",
    ],
    groups: [
      { title: "Arena and chart", items: [
        "The Arena keeps its shape while it loads.",
        "The chart's candles come first when you open the Arena.",
        "After your computer wakes, the chart fills in the candles in between.",
        "Strategy names and liquidation tags keep clear of each other, also on a phone.",
        "The VWAP reclaim strategy reads the 1-minute chart all day.",
        "The stricter signals switch now also covers the EMA strategy.",
        "When a trend has turned after a signal, the Arena says that signal is over.",
        "Coin prices show each change: the digits that changed move, green when the price rises, red when it falls.",
      ] },
      { title: "Dashboard", items: [
        "Global Macro Context stands in the centre, under the Market Read, with the day's change for gold and oil.",
        "Whale trades show the time they happened.",
        "The setup letters in the watchlist are readable on every row.",
      ] },
      { title: "Alerts", items: [
        "A price alert you edit after it fired is set again at its new level.",
        "Each push alert arrives once.",
        "RSI and squeeze alerts follow your own thresholds, also by push only.",
      ] },
      { title: "AI and notes", items: [
        "A chat answer stays in the conversation that asked.",
        "Journal notes you change on one device are the same on your others.",
      ] },
    ],
    translations: {
      ko: [
        { title: "아레나와 차트", items: [
          "아레나가 로딩되는 동안에도 화면 모양이 그대로 유지됩니다.",
          "아레나를 열면 차트의 캔들이 가장 먼저 표시됩니다.",
          "컴퓨터가 절전에서 깨어나면 차트가 그사이의 캔들을 채워 넣습니다.",
          "전략 이름과 청산 태그가 휴대폰에서도 서로 겹치지 않습니다.",
          "VWAP 리클레임 전략이 하루 종일 1분 차트를 읽습니다.",
          "더 엄격한 신호 스위치가 이제 EMA 전략에도 적용됩니다.",
          "신호 뒤에 추세가 바뀌면, 아레나가 그 신호가 끝났다고 알려줍니다.",
          "코인 가격이 바뀔 때마다 보입니다. 바뀐 숫자만 움직이며, 오르면 초록색, 내리면 빨간색입니다.",
        ] },
        { title: "대시보드", items: [
          "글로벌 매크로 컨텍스트가 마켓 리드 아래 가운데에 놓이며, 금과 유가의 하루 변동을 보여줍니다.",
          "고래 거래가 실제로 체결된 시각을 보여줍니다.",
          "관심종목의 셋업 등급 글자가 모든 행에서 잘 읽힙니다.",
        ] },
        { title: "알림", items: [
          "발동한 뒤에 수정한 가격 알림은 새 가격으로 다시 설정됩니다.",
          "푸시 알림은 한 번씩만 도착합니다.",
          "RSI와 스퀴즈 알림이 푸시로만 받을 때도 직접 정한 기준을 따릅니다.",
        ] },
        { title: "AI와 노트", items: [
          "채팅 답변은 질문한 대화 안에 남습니다.",
          "한 기기에서 바꾼 저널 노트가 다른 기기에서도 똑같이 보입니다.",
        ] },
      ],
      zh: [
        { title: "Arena 与图表", items: [
          "Arena 加载时页面布局保持不变。",
          "打开 Arena 时，图表的 K 线最先显示。",
          "电脑从睡眠中唤醒后，图表会补上中间缺失的 K 线。",
          "策略名称和清算标签互不重叠，在手机上也是如此。",
          "VWAP 回收策略全天都能读取 1 分钟图表。",
          "更严格信号开关现在也作用于 EMA 策略。",
          "信号之后趋势已经转向时，Arena 会说明该信号已结束。",
          "币价的每次变动都看得见：变化的数字会移动，上涨为绿色，下跌为红色。",
        ] },
        { title: "仪表盘", items: [
          "全球宏观背景位于页面中央、市场解读下方，并显示黄金和原油的当日涨跌。",
          "巨鲸交易显示其实际成交的时间。",
          "自选列表中的设置等级字母在每一行都清晰可读。",
        ] },
        { title: "提醒", items: [
          "价格提醒触发后再修改，会按新价格重新设置。",
          "每条推送提醒只送达一次。",
          "只用推送接收时，RSI 和挤压提醒也按你自己设定的阈值发送。",
        ] },
        { title: "AI 与笔记", items: [
          "聊天回答会留在提问的那个对话中。",
          "在一台设备上修改的交易日志笔记，在你的其他设备上也一样。",
        ] },
      ],
      ru: [
        { title: "Арена и график", items: [
          "Арена сохраняет свой вид, пока загружается.",
          "При открытии Арены первыми появляются свечи графика.",
          "Когда компьютер выходит из сна, график дорисовывает пропущенные свечи.",
          "Названия стратегий и метки ликвидаций не налезают друг на друга, в том числе на телефоне.",
          "Стратегия VWAP reclaim читает 1-минутный график весь день.",
          "Переключатель более строгих сигналов теперь действует и на стратегию EMA.",
          "Если после сигнала тренд развернулся, Арена говорит, что этот сигнал больше не действует.",
          "Цены монет показывают каждое изменение: меняющиеся цифры сдвигаются, зелёные при росте и красные при падении.",
        ] },
        { title: "Dashboard", items: [
          "Global Macro Context стоит в центре, под Market Read, и показывает дневное изменение золота и нефти.",
          "Сделки китов показывают время, когда они прошли.",
          "Буквы оценки сетапа в списке отслеживания читаются в каждой строке.",
        ] },
        { title: "Оповещения", items: [
          "Ценовое оповещение, изменённое после срабатывания, снова ставится на новый уровень.",
          "Каждое push-оповещение приходит один раз.",
          "Оповещения RSI и сжатия следуют вашим собственным порогам, даже если вы получаете их только через push.",
        ] },
        { title: "AI и заметки", items: [
          "Ответ в чате остаётся в том разговоре, где был задан вопрос.",
          "Заметки журнала, изменённые на одном устройстве, совпадают на остальных.",
        ] },
      ],
    },
  },
  {
    /* THE 2 JANUARY RELEASE. Date and tag are the UTC day of the release merge; they move if the merge day moves. One line per change a customer can
       notice; changes with nothing new to see add no line. */
    date: '2027-01-02',
    tag: 'v2027.01.02',
    items: [
      "The EMA ribbon gives a Buy when a candle closes above the EMA 9 and the EMA 20 with the EMA 9 turned up, and a Sell the other way round.",
      "With the stricter setting on, a Buy or Sell also needs the close beyond the EMA 50, and the chart says when it leaves marks out.",
      "The EMA 9/20/50/100 + MA 200 strategy gives its Buy and Sell by the same rule as the EMA ribbon.",
      "The EMA ribbon and the EMA 9/20/50/100 + MA 200 strategy give Buy and Sell on the 1W and 1M charts too.",
      "Each Buy and Sell mark stands on the candle where the signal came, and stays there.",
      "Buy and Sell marks on neighbouring candles no longer cover each other.",
      "On the 1D, 1W and 1M charts the last signal shows its date with the year.",
      "A strategy that could not get its market data tries again within a minute.",
      "The Funding + OI squeeze strategy shows its Buy and Sell signals again, and no longer names a last signal that did not happen.",
      "Strategy Buy and Sell signals in the Arena now follow the coins of your plan: BTC, ETH and SOL on Free and the trial, every coin on paid Pro.",
      "The chart, its Buy and Sell marks and your alerts read the same candles, and the price at the top of the Arena is the chart's own price.",
      "The Buy and Sell marks on the chart and your alerts come from the same market, also right after a candle closes.",
      "Draw Structure finds chart patterns such as triangles, wedges, flags, channels and head and shoulders on every timeframe from 1H to 1M, coloured by the name they show.",
      "The Timeframes panel shows its readings for every coin in the Arena, and the note under the strategy menu says which timeframe the last AI read was for.",
      "Names on the chart keep clear of the Buy and Sell marks, of each other and of the chart's highest and lowest price, and stay inside the chart at its edges, in the order of their prices.",
      "A trend line's name stands next to its line, the trade box's Entry name next to its own, a zone's name off the candles, and two nearly equal trend lines are drawn as one.",
      "On a phone, a tap on a Buy or Sell mark shows the price it came at, and a tap on an RSI mark opens its text.",
      "One slow check no longer holds your other alerts back.",
      "An empty chart shows its candles sooner, and the notices at the top of a page no longer move the page when they appear.",
      "Buy and Sell marks a few candles apart keep their words.",
      "After a lost connection, the chart reads the candles it missed again when the first try fails.",
      "Top stories on the News page starts with the newest crypto and market stories, and Bullish or Bearish shows only on a story about the market or a coin.",
      "The News page and the AI read's data come back by themselves when you are back online.",
      "After you change an indicator or its settings, Run again makes a new AI read straight away.",
      "The Arena's score and its factors have one name each in Korean and Russian, everywhere they appear.",
      "The home page's copyright line shows the current year, and liquidity-hq.com/pricing opens the pricing page.",
    ],
  },
  {
    /* THE NEXT RELEASE (#3778, the landing trial line and the EMA stack's lines). Date and tag are the UTC day of the release merge, 1 Jan 2027 (PM); they move if the merge day moves. One line per change a
       customer can notice; changes with nothing new to see add no line. */
    date: '2027-01-01',
    tag: 'v2027.01.01',
    items: [
      "Set-up asks nothing you must answer: your country and account size are optional.",
      "The pricing page and the home page say your first account comes with 14 days of Pro free.",
      "Paying during your free trial keeps the trial days you had left, added after the paid time, and Settings shows them.",
      "An account that gets no free trial is told why.",
      "The trial notices and the plan-ended notice no longer show on the pricing page itself.",
      "With a notice at the top, the Arena still fits on one screen.",
      "An alert saved while our server is slow is saved once, without an error.",
      "An old sign-in link opened while you are signed in takes you where it was going.",
      "The unsubscribe link in our emails opens a page in your language.",
      "The Refund Policy, Terms and Privacy Policy describe the right of withdrawal for customers in the EU, the EEA and the UK.",
      "The FAQ and About say which exchange supplies which data.",
      "The BTC risk level on Research shows funding per 8 hours.",
      "Screen readers read the password rules and the plan marks as words.",
      "The EMA stack strategy draws EMA 9, 20, 50 and 100 and the 200 moving average on every timeframe, under one name.",
      "The newest Buy or Sell mark on the chart always shows its word.",
      "On 1W and 1M the Confluence Score leaves out the EMA ribbon, which is read up to 1D.",
    ],
  },
  {
    /* THE BIG RELEASE (lists 1 to 4, #3760, #3766, #3770): PM's accepted lines, 31 Dec; changes with nothing new to see add no line. */
    date: '2026-12-31',
    tag: 'v2026.12.31',
    items: [
      "If the chat, the checkout or the chart cannot load, the page stays and offers to try again.",
      "The chart no longer stays on loading when its prices cannot be read; it says so and tries again.",
      "Buy and Sell marks are bigger.",
      "Every strategy that gives a stop draws its position box: entry, stop and target.",
      "A finished position box stays on the chart, paler.",
      "On 4h, the EMA stack shows EMA 9, 20 and 100, with the 200 moving average.",
      "Adding a price alert without a price shows which field is missing, on the Alerts page and in the Arena.",
      "A price alert says Crossed only when the crossing was seen, and otherwise that the price is past the level.",
      "Without Pro, your saved price alerts stay listed and paused, and you can delete them.",
      "Hourly alerts wait longer for a busy exchange, so fewer coins are skipped.",
      "The coin list shows every coin on your watchlist.",
      "The calendar card says when it could not load, with Try again.",
      "A failed AI read says whether the problem is on our side or the connection's.",
      "When our own AI fails, it says nothing was charged, and the free limits say when they end.",
      "A restart of our server gives a running AI read back instead of cutting it.",
      "A Pro lock offers the free trial; signed out, the free sign-up brings you back to the page you were on.",
      "A trial account's coin lock says what the trial covers.",
      "The app says when a paid Pro plan has ended, and a cancelled plan ends on the date Settings shows.",
      "A failed renewal names the day and time Pro ends if it stays unpaid, and Telegram says when alerts are on again.",
      "Deleting an account with paid time left says that time is not refunded.",
      "Settings lets you change your time zone, and set-up has a way to sign out.",
      "Numbers and times follow the language you picked.",
      "The events table shows the previous figure where the calendar has it.",
      "The liquidation map says Live only while its prices arrive, and Markets shows how old its prices are.",
      "The briefing names a release's result when the calendar has it.",
    ],
    groups: [
      { title: "Arena and chart", items: [
        "If the chat, the checkout or the chart cannot load, the page stays and offers to try again.",
        "The chart no longer stays on loading when its prices cannot be read; it says so and tries again.",
        "Buy and Sell marks are bigger.",
        "Every strategy that gives a stop draws its position box: entry, stop and target.",
        "A finished position box stays on the chart, paler.",
        "On 4h, the EMA stack shows EMA 9, 20 and 100, with the 200 moving average.",
        "Adding a price alert without a price shows which field is missing, on the Alerts page and in the Arena.",
      ] },
      { title: "Alerts", items: [
        "A price alert says Crossed only when the crossing was seen, and otherwise that the price is past the level.",
        "Without Pro, your saved price alerts stay listed and paused, and you can delete them.",
        "Hourly alerts wait longer for a busy exchange, so fewer coins are skipped.",
      ] },
      { title: "Dashboard", items: [
        "The coin list shows every coin on your watchlist.",
        "The calendar card says when it could not load, with Try again.",
      ] },
      { title: "AI", items: [
        "A failed AI read says whether the problem is on our side or the connection's.",
        "When our own AI fails, it says nothing was charged, and the free limits say when they end.",
        "A restart of our server gives a running AI read back instead of cutting it.",
      ] },
      { title: "Account and plan", items: [
        "A Pro lock offers the free trial; signed out, the free sign-up brings you back to the page you were on.",
        "A trial account's coin lock says what the trial covers.",
        "The app says when a paid Pro plan has ended, and a cancelled plan ends on the date Settings shows.",
        "A failed renewal names the day and time Pro ends if it stays unpaid, and Telegram says when alerts are on again.",
        "Deleting an account with paid time left says that time is not refunded.",
        "Settings lets you change your time zone, and set-up has a way to sign out.",
      ] },
      { title: "Pages and data", items: [
        "Numbers and times follow the language you picked.",
        "The events table shows the previous figure where the calendar has it.",
        "The liquidation map says Live only while its prices arrive, and Markets shows how old its prices are.",
        "The briefing names a release's result when the calendar has it.",
      ] },
    ],
  },
  {
    /* THE RELEASE AFTER THE CORRELATION PAGE: #3715, #3719, #3720, #3721, #3722, #3724, #3725, #3726, #3727, #3728, #3729, #3730. One line each for what a visitor can
       notice: #3722 (Arena chat starter, explain questions; its calculator line is on /calc, which is hidden, so it adds no line), #3720 (the landing News card),
       #3724 (the bot's button name), #3725 (the Correlation page reads every coin at once and keeps each range for the visit), #3726 and #3727 (one name each for the
       Arena, Quick and Deep in ko, zh and ru), #3729 (Russian widths) and #3730 (the welcome email names what the trial covers).
       #3715 (the Telegram Undo at shutdown), #3719 (where alert results are read, shown nowhere today), #3721 (a feed that answers 429 is read more
       slowly) and #3728 (Chinese addresses the reader as 您) add no line. */
    date: '2026-12-30',
    tag: 'v2026.12.30',
    items: [
      "In the Arena, the questions the explain buttons prepare for the AI are in your language, and ask what the signal and its checks mean.",
      "The Arena's chat starter asks for the trend, key levels, bias and what would invalidate the read, in your language.",
      "The News card on the home page says how often the feeds are checked and how many sources there are.",
      "The Telegram bot names the Connect Telegram button the way the app shows it in your language.",
      "The Correlation page loads faster, and a range you have already opened shows at once.",
      "In Korean, Chinese and Russian, the Arena, Quick and Deep carry the same names on every page.",
      "Longer Russian words fit on the Arena, the Pricing page and the liquidation map.",
      "The welcome email says exactly what the free trial includes.",
    ],
  },
  {
    /* THE CORRELATION PAGE BY COIN (#3688) AND THE OPEN TRACKER BOXES (#3707), one release. Text: Dev's lines as PM accepted them, 2026-12-29;
       #3707 adds no line (its pages are hidden). `date` and `tag` are the UTC day of the merge into main and the tag PM cuts (PM: today, 29 Dec; if the merge into main slips past 24:00 UTC, back to '2026-12-30' / 'v2026.12.30'); nothing else depends on them. */
    date: '2026-12-29',
    tag: 'v2026.12.29.2',
    items: [
      "The Correlation page shows one coin at a time. Pick a coin and a range of 24 hours, 7 days or 30 days to see how closely every other coin moved with it, and the five most and least alike.",
      "Beside it are the grid of every pair and the pairs that moved most alike. On a phone both are folded, and you tap a square to read its pair.",
      "The help text under the Correlation page describes the new page.",
      "On a phone, the page name in the top bar is cut off less often: the market session name beside it shortens first.",
      "The macro cards, the alt-season line and the weakest pairs are no longer on the page.",
    ],
  },
  {
    /* THE ARENA BATCH AFTER THE NEW SIGNAL RULES (#3706). Text: PM's wording, 2026-12-29. PENDING until PM tags it: `date` and `tag` are the UTC date of the day it goes live
       and the tag PM cuts (the merge to main is after 00:00 UTC on 29 Dec); nothing else depends on them. */
    date: '2026-12-29',
    tag: 'v2026.12.29',
    items: [
      "VWAP and funding now show for coins outside the main 50, such as tokenized stocks.",
      "The VWAP help says it covers the last 25 hours.",
      "In Russian, the Arena's market line and the page name on a phone are no longer cut off.",
      "The AI read of a coin now reads that coin's own news first. For Bitcoin it reads liquidations and funding first.",
      "On a phone, the Arena's help link no longer touches the Quick and Deep counts, and the line of verdicts at the top keeps its height when a strategy's words change.",
      "Past marks of the support / resistance flip strategy load sooner.",
      "Where you change the EMA ribbon or RSI lengths, the settings say which lengths the Buy and Sell marks and RSI divergence keep.",
    ],
  },
  {
    /* THE NEW SIGNAL RULES (#3684, owner-approved 2026-12-28). PENDING until PM tags it: `date` and `tag` are the UTC date of the day it goes live and the next
       free tag (after 00:00 UTC on 29 Dec: '2026-12-29' and 'v2026.12.29'); nothing else depends on them. Text: PM's wording. */
    date: '2026-12-28',
    tag: 'v2026.12.28.4',
    items: [
      "EMA 20/50/100/200, golden / death cross, fair value gap and S/R flip follow new rules.",
      "Buy and Sell marks on the chart take turns: after a Buy the next mark is a Sell, and the other way round.",
      "While a strategy waits, it names its last signal with the time of that mark, and says which side can come next.",
      "Indicators a strategy switched on go off again when you pick another strategy.",
      "Timeframes count as aligned only when none of them points the other way.",
    ],
  },
  {
    /* THE CHART REPAINT FIX (#3695) AND CHANNEL BREAKOUT LEAVING THE LIST (owner's decision), one release (PM's wording 2026-12-28). PENDING until PM tags it: `date` and `tag` are the tag's UTC date and the tag PM cuts. */
    date: '2026-12-28',
    tag: 'v2026.12.28.3',
    items: [
      "In rare cases the chart stopped updating after the page changed size. This is fixed.",
      "Channel breakout is no longer in the strategy list. It gave very few signals.",
    ],
  },
  {
    /* SET A (PM 2026-12-28: #3673, #3674, #3667, #3668; #3664 is a server-side backup change with nothing a user sees, and the QA test PRs add no line).
       PENDING until PM tags it: `date` and `tag` are the tag's UTC date and the tag PM cuts (it must sort after v2026.12.28); nothing else depends on them. */
    date: '2026-12-28',
    tag: 'v2026.12.28.2',
    items: [
      "On a phone, the names of a strategy's lines on the chart no longer sit on top of each other. A line that ends above or below the chart shows its name at that edge with an arrow.",
      "The Arena's CVD chip is now called CVD divergence, in every language.",
      "On the News page, the fade at the end of a row of tabs shows only when there is more to scroll to, in the page's own colour.",
      "When an exchange pauses for a few seconds, the chart waits and says it is loading instead of staying empty.",
    ],
  },
  {
    /* THE PRICES RELEASE. Text from the release's own PR (its "Changelog entry"), PM 2026-12-28; the QA test PRs of this release add no line.
       PENDING until PM tags it: `date` and `tag` are the tag's UTC date (the merge to main is after 00:00 UTC on 28 Dec). */
    date: '2026-12-28',
    tag: 'v2026.12.28',
    items: [
      "New prices: the first 50 members pay $19 a month or $190 a year and keep that price while they stay subscribed. After them, Pro is $29 a month or $290 a year.",
      "The two-week plan is no longer sold. Anyone already on an older plan keeps it at the same price.",
      "Settings shows your plan's price, and Switch to yearly shows the yearly price before you pay.",
      "The account and subscription buttons in Settings now share one plain style.",
      "Free and trial accounts share a monthly AI allowance. Paying members are never stopped by it.",
      "The Pro page now shows how the AI reads a chart, step by step, on a real Bitcoin chart.",
      "Buying and selling pressure is now measured over the last full hour, from one exchange, and reads the same on the site and on Telegram.",
      "Bitcoin's max pain is now worked out for one options expiry and names its date, on the Liquidations page and in the AI's read.",
      "GEX now counts options in their last day before expiry.",
      "The correlation matrix, the economic calendar and the funding history refresh by themselves after your computer wakes from sleep.",
      "Scrolling back on a chart loads older candles from the same exchange as the first ones, at the same price scale.",
      "The reversal warning on the chart stays fully on screen on a phone.",
      "The candle countdown on the chart is no longer crossed by a price from the axis.",
      "On a phone, the top of the News page no longer shifts while it loads.",
      "The News page no longer shows how many news sources are not answering.",
    ],
  },
  {
    /* THE EARLY RELEASE. Text by Dev at PM's request.
       PENDING: `date` and `tag` are set on the release day (the tag's UTC date, rule 22, and the tag PM cuts); nothing else depends on them.
       ONE LINE PER PR, in order: #3640, #3630, #3636, #3639, #3635, #3646, #3647, #3631, #3645, #3634, #3626, #3627, #3609, #3610, #3611, #3612, #3613, #3618, #3650, #3655, #3659
       (#3609 to #3618 from the batch #3648). A PR that does not make the release takes its line out. */
    date: '2026-12-27',
    tag: 'v2026.12.27',
    items: [
      "After your computer wakes from sleep, the Arena's strategy call, EMA signal and market structure update again on their own.",
      "Opening the Arena from the menu keeps the coin and timeframe you picked on this visit.",
      "On short screens, the setup's Continue button stays in view.",
      "The News page's All tab shows every story, and its count says the same number.",
      "When an exchange briefly refuses, the chart keeps its last candles instead of showing an error.",
      "On SATS, TAG, TOSHI and TURBO, live candles join the chart at the right price.",
      "When you leave the chart and come back, its labels stay apart and show the coin's own currency.",
      "Support and resistance price tags on the chart's right edge no longer cover each other.",
      "The liquidation feed counts every event as it arrives.",
      "The Dashboard's open interest trend follows the number of contracts, not their dollar value.",
      "The S/R flip strategy shows all of its past marks on the chart.",
      "The channel strategy counts each rail's touches from its first point.",
      "The Arena score's 10-year real yield line is in your language.",
      "Telegram macro reminders arrive in your Telegram language.",
      "A number refused in one indicator setting no longer shows up in another.",
      "The higher-timeframe badge no longer keeps an old percentage.",
      "Stock session strategies no longer say the market is closed after it opens.",
      "If a Telegram alert does not reach your chat, it is sent again on the next run.",
      "A strategy call whose stop is too close to the price to cover trading costs shows no trade box, and says why.",
      "The Morning Briefing's session card keeps its height while the page loads.",
      "A Buy or Sell signal is no longer shown once the price has already moved too far, and with a strategy picked the chart shows more of that strategy's own past signals.",
    ],
  },
  {
    /* THE RELEASE'S ENTRY, batches 2 and 3 as one release (owner via PM, 2026-12-25: everything goes to staging, then one launch). Text by Dev at PM's request; date and tag 2026-12-26 / v2026.12.26 set by PM; PM gives a new date on the release day if it slips (the date is the tag's UTC date, rule 22). Customer-visible lines only: nothing about jobs, tests or labels. The hidden pages' fixes (lib/hiddenRoutes.ts) are left out until those pages return (PM, 2026-12-26).
       ONE LINE PER PR, so a PR that does not make the release takes its line out: device clock #3530; loads with less movement #3548 #3551; taller chart #3566; phone header #3570; phone toolbar #3570; screen readers and keyboard #3575; five verdicts at 320 px #3524; Russian two rows #3572; VWAP call ended #3564; reason numbers #3526; perps sentence #3522; sound question #3565; chart text #3560; news bar buttons #3527; Morning Briefing #3553; Telegram link #3559; Upgrade page #3567; Terms #3531.
       Added after the 25 Dec review: kept picks and Back #3590 #3592 #3603 (the coin picker no longer reopens after Back; covered by the Back line, no line of its own); Open Interest window #3591; RSI reversal markers #3588; last signal #3584; gold and stock panels #3585; chart alerts and levels #3587; liquidation and gamma numbers #3586; alert confirmations #3581; membership follow-through #3583; calendar and research words #3593; strategy marks #3596; EMA stack history #3602 (added only if it merges); AI texts, briefing language and phone fixes #3594; the hidden pages keep picks and typed values #3595 (left out, hidden pages); more translated text #3577.
       Left out on purpose, no change a visitor sees or already covered by a line above: #3508 #3509 #3510 #3511 #3521 #3533 #3544 #3547 #3562 #3568 #3569 #3578 #3579 #3580 #3582 #3589 #3597.
       Left out on purpose: alert emails (#3536; they get a line when the mail sender is proven working), the late welcome email (#3537, internal), and work a visitor cannot see (#3512, #3573, #3574, #3556, #3558, #3557). */
    date: '2026-12-26',
    tag: 'v2026.12.26',
    items: [
      "A device clock that runs ahead no longer signs you out.",
      "When you come back to the Arena, it moves less while it loads.",
      "The Arena chart starts taller when the page opens.",
      "On phones, the Arena header keeps the coin, price and change whole at every width, with clearer button icons.",
      "On phones, the chart toolbar shows six timeframes, a short list for the others, and one Layers list for what the chart shows.",
      "On phones, screen readers say which chart layers are Pro, and both chart lists work with a keyboard.",
      "On small phones, all five verdicts fit, also when some say N/A.",
      "In Russian on small phones, the verdicts sit in two even rows with no empty gap below them.",
      "When a VWAP reclaim call ends, the strategy card shows Wait and says why.",
      "A strategy's reason shows its candle count, funding and open interest change as plain numbers.",
      "The Arena's perps-versus-spot sentence is in your language.",
      "On desktop, the first-visit sound question no longer pushes the Ask AI button down.",
      "Text drawn on the chart uses one readable style.",
      "The news bar's pause and hide buttons are whole at every width.",
      "The Morning Briefing opens in your language and keeps its layout while it loads.",
      "The Alerts page keeps its one-tap link to our Telegram bot, also right after an update.",
      "The Upgrade page shows how often your plan renews before the payment form, with one clear wording for refunds.",
      "The Terms of Service say more clearly how termination and refunds work.",
      "What you pick or type on a page is still there when you go Back to it, and Back closes only the window on top.",
      "More of the app is shown in Korean, Chinese and Russian.",
      "On the Arena, Open Interest follows the chart's timeframe and says which window it shows.",
      "The chart's RSI reversal markers show only clear divergences.",
      "The Arena's last signal matches the newest mark on the chart.",
      "Arena panels for gold and stocks no longer show readings meant for crypto.",
      "On the main chart, alert prices on 1000x coins are right, and levels follow new candles.",
      "Liquidation totals are no longer counted twice, and gamma levels include options at their right size.",
      "Telegram, push and macro alerts confirm when they are sent and keep to their cooldowns.",
      "Cancel and card updates follow your current membership, and Renews shows your next renewal date.",
      "The economic calendar shows a result only once the event has happened, and says NOW only from its start time.",
      "The research cards show their verdicts and signals in your language.",
      "With a strategy picked, the chart's Buy and Sell marks are that strategy's own.",
      "The EMA 20/50/100/200 strategy now reads enough price history for its 200 average to settle.",
      "The AI chat and briefing say nothing was charged only when your use was given back, and name a monthly limit as this month's.",
      "The Morning Briefing is written in your language.",
      "On phones, the chat's close button stays on screen, a tooltip stays open after one tap, and long dialogs scroll.",
    ],
  },
  {
    /* THE FIX RELEASE OF 2026-12-24 (text by Dev at PM's request; the date is the tag's UTC date, rule 22, the second release that UTC day). */
    date: '2026-12-24',
    tag: 'v2026.12.24.2',
    items: [
      "On the Arena, the news bar no longer covers the top of the page.",
      "The chart's buttons stay inside the chart at every window size.",
      "VWAP reclaim on the 1-minute chart counts from the start of the UTC day.",
    ],
  },
  {
    /* THE NEW ARENA RELEASE ENTRY (text by Dev at PM's request; PENDING: nothing is tagged yet). WHAT TO CHANGE ON THE DAY: the two lines below, `date` (the tag's UTC date, rule 22) and `tag` (the tag PM cuts; it must sort after v2026.12.22.2). Nothing else in this entry depends on them. Written from the dev branch's merges since v2026.12.22.2 (#3486, #3487, #3489, #3491, #3494, #3496, #3498): only what a user can see. Dropped on purpose: the audit and spec PRs (#3483, #3485, #3488, #3490, #3495, #3499), the comment and back-merge changes (#3484, #3492), and #3486's description wording on hidden pages (nothing a visitor reads). */
    date: '2026-12-24',
    tag: 'v2026.12.24',
    items: [
      "Arena has a new desktop layout: the five verdicts sit in one header row, with the market line, chart, strategy row and tabs below.",
      "On phones, Arena keeps the chart and verdicts on screen and puts the rest in seven tabs: Read, Strategy, Ribbon, Signals, Times, Market, History.",
      "On phones, Quick, Deep, Ask and Set Alert are four buttons at the top.",
      "Free and signed-out visitors see what Pro adds where the Confluence score would be.",
      "An active pullback warning also shows in the EMA ribbon panel.",
      "On phones, the chart stays put when you switch strategies.",
      "The Arena chart can now be dragged taller: up to the full height of your window, or 80% of it on a phone.",
      "Correlations, Liquidations and Briefing no longer jump while they load.",
      "The Alerts page fits a phone screen, and long event names and the Russian open interest line show in full.",
      "The home page opens in your saved language (Korean, Chinese or Russian), and the AI notice on it is translated.",
      "Accessibility: the chart's drag bar tells screen readers its height, Ask AI closes with Escape, and the chart shows a focus ring.",
    ],
    groups: [
      { title: "Arena", items: [
        "Arena has a new desktop layout: the five verdicts sit in one header row, with the market line, chart, strategy row and tabs below.",
        "On phones, Arena keeps the chart and verdicts on screen and puts the rest in seven tabs: Read, Strategy, Ribbon, Signals, Times, Market, History.",
        "On phones, Quick, Deep, Ask and Set Alert are four buttons at the top.",
        "Free and signed-out visitors see what Pro adds where the Confluence score would be.",
        "An active pullback warning also shows in the EMA ribbon panel.",
        "On phones, the chart stays put when you switch strategies.",
        "The Arena chart can now be dragged taller: up to the full height of your window, or 80% of it on a phone.",
      ] },
      { title: "Across the site", items: [
        "Correlations, Liquidations and Briefing no longer jump while they load.",
        "The Alerts page fits a phone screen, and long event names and the Russian open interest line show in full.",
        "The home page opens in your saved language (Korean, Chinese or Russian), and the AI notice on it is translated.",
        "Accessibility: the chart's drag bar tells screen readers its height, Ask AI closes with Escape, and the chart shows a focus ring.",
      ] },
    ],
    translations: {
      ko: [
        { title: "Arena", items: [
          "Arena 데스크톱 화면이 새로워졌습니다. 다섯 가지 판정이 헤더 한 줄에 모이고, 아래에 시장 줄, 차트, 전략 행, 탭이 이어집니다.",
          "휴대폰에서 Arena는 차트와 판정을 화면에 두고 나머지를 일곱 개 탭(분석, 전략, 리본, 신호, 시간대, 시장, 기록)에 담습니다.",
          "휴대폰에서 빠른 분석, 심층 분석, AI에게 묻기, 알림 설정은 상단의 버튼 네 개입니다.",
          "무료 및 로그아웃 방문자는 컨플루언스 점수가 있을 자리에서 Pro에서 추가되는 내용을 볼 수 있습니다.",
          "진행 중인 되돌림 경고가 EMA 리본 패널에도 표시됩니다.",
          "휴대폰에서 전략을 바꿔도 차트가 움직이지 않습니다.",
          "Arena 차트를 이제 더 높게 끌어 키울 수 있습니다. 창의 전체 높이까지, 휴대폰에서는 80%까지입니다.",
        ] },
        { title: "사이트 전반", items: [
          "상관관계, 청산, 브리핑 페이지가 불러오는 동안 더 이상 흔들리지 않습니다.",
          "알림 페이지가 휴대폰 화면에 맞고, 긴 이벤트 이름과 러시아어 미결제약정 문구가 잘리지 않습니다.",
          "홈 페이지가 저장된 언어(한국어, 중국어, 러시아어)로 열리고, 그 안의 AI 안내도 번역됩니다.",
          "접근성: 차트 크기 조절 바가 높이를 스크린 리더에 알려 주고, AI에게 묻기는 Esc로 닫히며, 차트에 포커스 링이 표시됩니다.",
        ] },
      ],
      zh: [
        { title: "Arena", items: [
          "Arena 桌面版换了新布局：五项判断集中在页眉一行，其下依次是行情行、图表、策略行和标签页。",
          "在手机上，Arena 让图表和判断始终留在屏幕上，其余内容放进七个标签页：解读、策略、均线带、信号、周期、行情和历史。",
          "在手机上，快速分析、深度分析、询问 AI 和设置提醒是顶部的四个按钮。",
          "免费用户和未登录访客会在共振评分的位置看到 Pro 增加的内容。",
          "正在生效的回调警告也会显示在 EMA 均线带面板中。",
          "在手机上切换策略时，图表不再移动。",
          "Arena 图表现在可以拖得更高：最高可到窗口的完整高度，手机上为 80%。",
        ] },
        { title: "全站", items: [
          "相关性、清算和简报页面加载时不再跳动。",
          "提醒页面适配手机屏幕，较长的事件名称和俄语的未平仓合约文案也会完整显示。",
          "首页会以你保存的语言（韩语、中文或俄语）打开，页面上的 AI 说明也已翻译。",
          "无障碍：图表的拖动条会向读屏软件报告高度，询问 AI 可用 Esc 关闭，图表获得焦点时会显示焦点框。",
        ] },
      ],
      ru: [
        { title: "Arena", items: [
          "Новый вид Arena на компьютере: пять вердиктов в одной строке шапки, а под ней строка рынка, график, строка стратегий и вкладки.",
          "На телефонах Arena держит на экране график и вердикты, а остальное убирает в семь вкладок: Разбор, Стратегия, Лента, Сигналы, Периоды, Рынок и История.",
          "На телефоне быстрый и глубокий разбор, вопрос ИИ и создание оповещения — четыре кнопки вверху.",
          "Бесплатные пользователи и гости без входа видят на месте оценки Confluence, что даёт Pro.",
          "Действующее предупреждение об откате показывается и в панели ленты EMA.",
          "На телефоне график больше не сдвигается при смене стратегии.",
          "График Arena теперь можно растянуть выше: до полной высоты окна, а на телефоне — до 80% высоты.",
        ] },
        { title: "По всему сайту", items: [
          "Страницы корреляций, ликвидаций и брифинга больше не дёргаются при загрузке.",
          "Страница оповещений помещается на экране телефона, а длинные названия событий и русская строка об открытом интересе видны целиком.",
          "Главная страница открывается на сохранённом языке (корейский, китайский или русский), а уведомление об ИИ на ней переведено.",
          "Доступность: ползунок высоты графика сообщает высоту программам чтения с экрана, вопрос ИИ закрывается клавишей Esc, у графика есть рамка фокуса.",
        ] },
      ],
      ar: [
        { title: "Arena", items: [
          "تخطيط جديد لـ Arena على سطح المكتب: خمسة أحكام في صف واحد في الأعلى، وتحتها سطر السوق والرسم البياني وصف الاستراتيجيات والتبويبات.",
          "على الهاتف تُبقي Arena الرسم البياني والأحكام على الشاشة وتضع الباقي في سبعة تبويبات: القراءة والاستراتيجية والشريط والإشارات والأطر والسوق والسجل.",
          "على الهاتف أصبحت المراجعة السريعة والعميقة وسؤال الذكاء الاصطناعي وضبط التنبيه أربعة أزرار في الأعلى.",
          "يرى المستخدمون المجانيون والزوار غير المسجلين ما يضيفه Pro في مكان درجة التوافق.",
          "يظهر تحذير التراجع النشط أيضًا في لوحة شريط EMA.",
          "لا يتحرك الرسم البياني على الهاتف عند تبديل الاستراتيجية.",
          "يمكن الآن سحب الرسم البياني في Arena ليصبح أطول: حتى الارتفاع الكامل لنافذتك، أو 80% منه على الهاتف.",
        ] },
        { title: "في الموقع كله", items: [
          "لم تعد صفحات الارتباطات والتصفية والموجز تهتز أثناء التحميل.",
          "تتسع صفحة التنبيهات لشاشة الهاتف وتظهر أسماء الأحداث الطويلة وسطر الفائدة المفتوحة بالروسية كاملة.",
          "تفتح الصفحة الرئيسية بلغتك المحفوظة (الكورية أو الصينية أو الروسية) وإشعار الذكاء الاصطناعي فيها مترجم.",
          "إمكانية الوصول: يُبلغ شريط تغيير ارتفاع الرسم البياني قارئات الشاشة بارتفاعه، ويُغلق سؤال الذكاء الاصطناعي بمفتاح Esc، ويظهر إطار تركيز على الرسم البياني.",
        ] },
      ],
    },
  },
  {
    /* THE SECOND v2026.12.22 RELEASE ENTRY (text by Dev at PM's request; the date is the tag's UTC date, rule 22, the second release that UTC day). Everything customer-visible in the batch since the first one: a read's key levels and liquidity zone drawn on Arena, the picked strategy's trade as a box with take profit and stop marked Target hit or Stopped, liquidation bands that follow the timeframe and track more accounts, indicator numbers outside their range refused with a message, the gold chart loading, strategy labels no longer overlapping, and the Layers button always visible on phones. NOT LISTED, on purpose: logging, tests, the drift-check fix, the feed-status chip fix. */
    date: '2026-12-22',
    tag: 'v2026.12.22.2',
    items: [
      "Arena can draw a read's key levels and liquidity zone on the chart.",
      "The strategy you pick shows its trade as a box with take profit and stop, marked Target hit or Stopped.",
      "Indicator settings refuse a number outside its range and tell you why.",
      "The gold chart loads.",
      "Strategy labels no longer overlap.",
      "On phones, the Layers button is always visible.",
      "Liquidation bands follow the chart's timeframe and track more accounts.",
    ],
    groups: [
      { title: "Arena", items: [
        "Arena can draw a read's key levels and liquidity zone on the chart.",
        "The strategy you pick shows its trade as a box with take profit and stop, marked Target hit or Stopped.",
        "Indicator settings refuse a number outside its range and tell you why.",
        "The gold chart loads.",
        "Strategy labels no longer overlap.",
        "On phones, the Layers button is always visible.",
      ] },
      { title: "Liquidations", items: ["Liquidation bands follow the chart's timeframe and track more accounts."] },
    ],
    translations: {
      ko: [
        { title: "Arena", items: [
          "Arena는 분석의 핵심 가격대와 유동성 구간을 차트에 그려 줍니다.",
          "선택한 전략의 거래가 이익 실현과 손절이 있는 상자로 표시되고 목표 도달 또는 손절로 표기됩니다.",
          "지표 설정은 범위를 벗어난 숫자를 거부하고 이유를 알려 줍니다.",
          "금 차트가 불러와집니다.",
          "전략 라벨이 더 이상 서로 겹치지 않습니다.",
          "휴대폰에서 레이어 버튼이 항상 보입니다.",
        ] },
        { title: "청산", items: ["청산 밴드가 차트의 시간대를 따르고 더 많은 계정을 추적합니다."] },
      ],
      zh: [
        { title: "Arena", items: [
          "Arena 可以在图表上绘制分析给出的关键价位和流动性区域。",
          "你选择的策略会把交易画成带止盈和止损的方框，并标注“目标已达成”或“已止损”。",
          "指标设置会拒绝超出范围的数字，并说明原因。",
          "黄金图表可以正常加载。",
          "策略标签不再互相重叠。",
          "在手机上，“图层”按钮始终可见。",
        ] },
        { title: "清算", items: ["清算带会跟随图表的时间周期，并追踪更多账户。"] },
      ],
      ru: [
        { title: "Arena", items: [
          "Arena может рисовать на графике ключевые уровни и зону ликвидности из разбора.",
          "Выбранная стратегия показывает сделку рамкой с тейк-профитом и стоп-лоссом и отметкой «Цель достигнута» или «Стоп сработал».",
          "Настройки индикаторов отклоняют число вне допустимого диапазона и объясняют почему.",
          "График золота загружается.",
          "Подписи стратегий больше не перекрывают друг друга.",
          "На телефонах кнопка «Слои» всегда видна.",
        ] },
        { title: "Ликвидации", items: ["Полосы ликвидаций следуют таймфрейму графика и отслеживают больше аккаунтов."] },
      ],
      ar: [
        { title: "Arena", items: [
          "تستطيع Arena رسم المستويات الرئيسية ومنطقة السيولة من التحليل على الرسم البياني.",
          "تظهر صفقة الاستراتيجية التي تختارها في مربع مع جني الأرباح ووقف الخسارة، ومعلَّمة بـ«تم الوصول إلى الهدف» أو «تم تفعيل وقف الخسارة».",
          "ترفض إعدادات المؤشر أي رقم خارج نطاقه وتوضح السبب.",
          "يتم تحميل الرسم البياني للذهب.",
          "لم تعد تسميات الاستراتيجيات تتداخل.",
          "على الهاتف يظهر زر الطبقات دائمًا.",
        ] },
        { title: "التصفية", items: ["تتبع نطاقات التصفية الإطار الزمني للرسم البياني وتتابع حسابات أكثر."] },
      ],
    },
  },
  {
    /* THE EARLY ARENA RELEASE ENTRY (text by Dev at PM's request). THE EARLY ARENA RELEASE, dated 2026-12-22 (the tag's UTC date, rule 22). The main merge lands after 00:00 UTC, so it is v2026.12.22 / 2026-12-22 (flipped from v2026.12.21.2 / 2026-12-21 by PM's call). Everything customer-visible in the batch: the phone tabs, the desktop two-column layout with the resizable chart, the Ask AI button on Arena, fewer redraws while prices move (measured on a dev build: React commits a second 16-22 down to 6-8; no number is printed), the alert checks retrying and falling back to another exchange, and the privacy page naming the sign-in and hosting providers. NOT LISTED, on purpose: the Whop account binding (shipped dormant), the 142y wording (off until its labels are applied), logging and tests. */
    date: '2026-12-22',
    tag: 'v2026.12.22',
    items: [
      "On phones, Arena keeps the chart on screen and puts the rest in tabs.",
      "On desktop, Arena is two columns, and you can resize the chart by dragging its bar or with the arrow keys.",
      "Ask AI is always one tap away on Arena.",
      "Arena redraws less while prices move, so it runs smoother.",
      "When an exchange slows down, price alerts wait, retry and use another exchange's data, so fewer coins are skipped.",
      "The privacy page now names the sign-in and hosting providers we use.",
    ],
    groups: [
      { title: "Arena", items: [
        "On phones, Arena keeps the chart on screen and puts the rest in tabs.",
        "On desktop, Arena is two columns, and you can resize the chart by dragging its bar or with the arrow keys.",
        "Ask AI is always one tap away on Arena.",
        "Arena redraws less while prices move, so it runs smoother.",
      ] },
      { title: "Alerts", items: ["When an exchange slows down, price alerts wait, retry and use another exchange's data, so fewer coins are skipped."] },
      { title: "Privacy", items: ["The privacy page now names the sign-in and hosting providers we use."] },
    ],
    translations: {
      ko: [
        { title: "Arena", items: [
          "휴대폰에서 Arena는 차트를 화면에 유지하고 나머지는 탭으로 보여 줍니다.",
          "데스크톱에서 Arena는 두 열로 구성되며, 막대를 끌거나 방향키로 차트 크기를 조절할 수 있습니다.",
          "Arena에서 AI에게 묻기는 항상 한 번의 탭으로 열 수 있습니다.",
          "가격이 움직일 때 Arena가 다시 그리는 횟수가 줄어 더 부드럽게 작동합니다.",
        ] },
        { title: "알림", items: ["거래소가 느려지면 가격 알림이 기다렸다가 다시 시도하고 다른 거래소의 데이터를 사용하므로 건너뛰는 코인이 줄어듭니다."] },
        { title: "개인정보", items: ["개인정보 처리방침에 이제 사용하는 로그인 및 호스팅 제공업체가 명시되어 있습니다."] },
      ],
      zh: [
        { title: "Arena", items: [
          "在手机上，Arena 会让图表保持在屏幕上，其余内容放在标签页中。",
          "在桌面端，Arena 采用两栏布局，可以拖动图表的拖条或用方向键调整图表大小。",
          "在 Arena 中，随时点一下即可使用“询问 AI”。",
          "价格变动时 Arena 重绘更少，运行更流畅。",
        ] },
        { title: "提醒", items: ["交易所变慢时，价格提醒会等待、重试并使用另一家交易所的数据，因此被跳过的币种更少。"] },
        { title: "隐私", items: ["隐私页面现在列出了我们使用的登录和托管服务提供商。"] },
      ],
      ru: [
        { title: "Arena", items: [
          "На телефонах Arena оставляет график на экране, а остальное убирает во вкладки.",
          "На компьютере Arena состоит из двух колонок, а размер графика можно менять, перетаскивая полосу или стрелками на клавиатуре.",
          "«Спросить ИИ» в Arena всегда доступно одним нажатием.",
          "Arena реже перерисовывается при движении цен, поэтому работает плавнее.",
        ] },
        { title: "Оповещения", items: ["Когда биржа замедляется, ценовые оповещения ждут, повторяют запрос и берут данные другой биржи, поэтому пропускается меньше монет."] },
        { title: "Конфиденциальность", items: ["На странице конфиденциальности теперь названы провайдеры входа и хостинга, которыми мы пользуемся."] },
      ],
      ar: [
        { title: "Arena", items: [
          "على الهاتف تُبقي Arena الرسم البياني على الشاشة وتضع الباقي في تبويبات.",
          "على سطح المكتب تتكون Arena من عمودين، ويمكنك تغيير حجم الرسم البياني بسحب شريطه أو بمفاتيح الأسهم.",
          "«اسأل الذكاء الاصطناعي» متاح دائمًا بنقرة واحدة في Arena.",
          "تعيد Arena الرسم بمعدل أقل أثناء تحرك الأسعار، فتعمل بسلاسة أكبر.",
        ] },
        { title: "التنبيهات", items: ["عندما تتباطأ إحدى المنصات، تنتظر تنبيهات الأسعار وتعيد المحاولة وتستخدم بيانات منصة أخرى، فيقل عدد العملات المتخطاة."] },
        { title: "الخصوصية", items: ["تذكر صفحة الخصوصية الآن مزودي تسجيل الدخول والاستضافة الذين نستخدمهم."] },
      ],
    },
  },
  {
    /* THE v2026.12.21 RELEASE ENTRY (text by Dev at PM's request; the date is the tag's UTC date, rule 22). Everything customer-visible merged since v2026.12.20: the Dashboard at the full width of the screen, larger tap areas on phones, the setup progress box no longer flickering, and Free accounts no longer asking for Pro-only data (no speed claim: only the removed requests were measured). Tests and QA tooling are left out on purpose. Five languages; the Korean, Chinese, Russian and Arabic are AI-drafted and have not been read by a native speaker (the changelog is not legal text). */
    date: '2026-12-21',
    tag: 'v2026.12.21',
    items: [
      "The Dashboard uses the full width of your screen.",
      "The setup progress box no longer flickers.",
      "Buttons and icons are easier to tap on phones.",
      "Free accounts no longer ask for Pro-only data.",
    ],
    groups: [
      { title: "Dashboard", items: [
        "The Dashboard uses the full width of your screen.",
        "The setup progress box no longer flickers.",
      ] },
      { title: "Phones", items: ["Buttons and icons are easier to tap on phones."] },
      { title: "Free accounts", items: ["Free accounts no longer ask for Pro-only data."] },
    ],
    translations: {
      ko: [
        { title: "대시보드", items: [
          "대시보드가 화면 전체 너비로 표시됩니다.",
          "설정 진행 상자가 더 이상 깜박이지 않습니다.",
        ] },
        { title: "휴대폰", items: ["휴대폰에서 버튼과 아이콘을 더 쉽게 누를 수 있습니다."] },
        { title: "무료 계정", items: ["무료 계정이 더 이상 Pro 전용 데이터를 요청하지 않습니다."] },
      ],
      zh: [
        { title: "仪表盘", items: [
          "仪表盘现在占满屏幕全宽。",
          "设置进度框不再闪烁。",
        ] },
        { title: "手机", items: ["在手机上，按钮和图标更容易点按。"] },
        { title: "免费账户", items: ["免费账户不再请求仅限 Pro 的数据。"] },
      ],
      ru: [
        { title: "Dashboard", items: [
          "Dashboard теперь занимает всю ширину экрана.",
          "Блок с ходом настройки больше не мерцает.",
        ] },
        { title: "Телефоны", items: ["На телефонах кнопки и значки стало легче нажимать."] },
        { title: "Бесплатные аккаунты", items: ["Бесплатные аккаунты больше не запрашивают данные только для Pro."] },
      ],
      ar: [
        { title: "لوحة التحكم", items: [
          "تعرض لوحة التحكم الآن بعرض الشاشة كاملًا.",
          "مربع تقدّم الإعداد لم يعد يومض.",
        ] },
        { title: "الهواتف", items: ["صار الضغط على الأزرار والأيقونات أسهل على الهواتف."] },
        { title: "الحسابات المجانية", items: ["الحسابات المجانية لم تعد تطلب بيانات خاصة بـ Pro."] },
      ],
    },
  },
  {
    /* THE NEXT RELEASE ENTRY (text by Dev, DATE AND TAG ARE PLACEHOLDERS: PM sets both at release; the date is the tagged commit's UTC date, rule 22). What is merged in dev since v2026.12.18 and customer-visible: the Arena at the full width of the screen, the liquidation bands behind the chart's Liq button (the Hyperliquid positions we track; the amount on hover, tap or focus), the short-heavy and long-heavy counts gone from the Arena coin bar, the News war and geopolitics tags and the Events notes in the reader's language, the checkout reloading for the plan you switch to, the Arena's "How to read" text aligned left, and the bands never showing a partly loaded reading as complete. The hidden pages get no line on purpose. Nothing else customer-visible is left out. Five languages; the Korean, Chinese, Russian and Arabic are AI-drafted and have not been read by a native speaker (the changelog is not legal text). */
    date: '2026-12-20',
    tag: 'v2026.12.20',
    items: [
      "The Arena runs the full width of your screen, so the chart is bigger on wide monitors.",
      "See where tracked Hyperliquid positions could be liquidated: turn on Liq on the Arena chart. Hover or tap a soft band for its size.",
      "The coin bar on the Arena no longer shows the short-heavy and long-heavy counts.",
      "The liquidation bands never show a partly loaded reading as if it were complete.",
      "The \"How to read the Arena\" text at the bottom now lines up with the rest of the page.",
      "Picking another plan on the checkout reloads it, so the price you pay always matches the plan you chose.",
      "The war and geopolitics tags on News, and the short notes under each event, read in your language instead of English.",
    ],
    groups: [
      { title: "Arena", items: [
        "The Arena runs the full width of your screen, so the chart is bigger on wide monitors.",
        "See where tracked Hyperliquid positions could be liquidated: turn on Liq on the Arena chart. Hover or tap a soft band for its size.",
        "The coin bar on the Arena no longer shows the short-heavy and long-heavy counts.",
        "The liquidation bands never show a partly loaded reading as if it were complete.",
        "The \"How to read the Arena\" text at the bottom now lines up with the rest of the page.",
      ] },
      { title: "Account and billing", items: ["Picking another plan on the checkout reloads it, so the price you pay always matches the plan you chose."] },
      { title: "Languages", items: ["The war and geopolitics tags on News, and the short notes under each event, read in your language instead of English."] },
    ],
    translations: {
      ko: [
        { title: "아레나", items: [
          "아레나가 화면 전체 너비로 표시되어 넓은 모니터에서 차트가 더 크게 보입니다.",
          "추적 중인 Hyperliquid 포지션이 청산될 수 있는 곳을 확인하세요: 아레나 차트에서 Liq를 켜세요. 옅은 띠에 마우스를 올리거나 탭하면 규모가 나옵니다.",
          "아레나의 코인 바에서 숏 쏠림·롱 쏠림 개수가 더 이상 표시되지 않습니다.",
          "청산 띠는 일부만 불러온 데이터를 완전한 것처럼 보여 주지 않습니다.",
          "아레나 하단의 '아레나 읽는 법' 글이 이제 페이지의 나머지와 왼쪽 정렬로 맞춰집니다.",
        ] },
        { title: "계정 및 결제", items: ["결제창에서 다른 플랜을 고르면 결제창이 새로 불러와져, 내는 금액이 항상 고른 플랜과 일치합니다."] },
        { title: "언어", items: ["뉴스의 전쟁·지정학 태그와 이벤트 아래의 짧은 설명이 이제 영어 대신 내 언어로 표시됩니다."] },
      ],
      zh: [
        { title: "Arena", items: [
          "Arena 现在占满屏幕全宽，宽屏上的图表更大。",
          "查看被追踪的 Hyperliquid 仓位可能在哪里被清算：在 Arena 图表上打开 Liq。把鼠标移到淡色色带上或点按，即可看到其规模。",
          "Arena 的币种栏不再显示偏空和偏多的数量。",
          "清算色带不会把只加载了一部分的数据当作完整数据显示。",
          "Arena 底部的“如何阅读 Arena”文字现在与页面其余内容左对齐。",
        ] },
        { title: "账户与计费", items: ["在结账页选择其他方案会重新加载结账页，所以您支付的金额始终与所选方案一致。"] },
        { title: "语言", items: ["新闻里的战争和地缘政治标签，以及每个事件下方的简短说明，现在用你的语言显示，不再是英文。"] },
      ],
      ru: [
        { title: "Арена", items: [
          "Арена теперь занимает всю ширину экрана, поэтому на широких мониторах график больше.",
          "Посмотрите, где могут быть ликвидированы отслеживаемые позиции Hyperliquid: включите Liq на графике Арены. Наведите курсор на мягкую полосу или коснитесь её, чтобы увидеть размер.",
          "Панель монеты на Арене больше не показывает число перекосов в шорт и в лонг.",
          "Полосы ликвидаций не показывают частично загруженные данные как полные.",
          "Текст «Как читать Арену» внизу теперь выровнен по левому краю, как и остальная страница.",
        ] },
        { title: "Аккаунт и оплата", items: ["Если выбрать другой тариф при оплате, форма оплаты перезагружается, поэтому сумма всегда совпадает с выбранным тарифом."] },
        { title: "Языки", items: ["Теги войны и геополитики в Новостях и короткие пояснения под событиями теперь на вашем языке, а не на английском."] },
      ],
      ar: [
        { title: "الساحة", items: [
          "تعرض الساحة الآن بعرض الشاشة كاملًا، فيكبر المخطط على الشاشات العريضة.",
          "اعرف أين قد تُصفّى مراكز Hyperliquid المتتبَّعة: فعّل Liq على مخطط الساحة. مرّر المؤشر فوق النطاق الخفيف أو المسه لترى حجمه.",
          "شريط العملة في الساحة لم يعد يعرض عدد الميل إلى البيع وإلى الشراء.",
          "نطاقات التصفية لا تعرض بيانات محمّلة جزئيًا كأنها كاملة.",
          "نص «كيف تقرأ الساحة» في الأسفل صار محاذيًا لبقية الصفحة.",
        ] },
        { title: "الحساب والفوترة", items: ["اختيار خطة أخرى في صفحة الدفع يعيد تحميلها، فيطابق المبلغ دائمًا الخطة التي اخترتها."] },
        { title: "اللغات", items: ["وسوم الحرب والجيوسياسة في الأخبار والملاحظات القصيرة تحت كل حدث تظهر الآن بلغتك بدل الإنجليزية."] },
      ],
    },
  },
  {
    /* THE v2026.12.18 RELEASE ENTRY (text by Dev, from the release paperwork draft; date is the tag's UTC %cs, rule 22). Everything user-visible merged into dev since v2026.12.17: the Undo toast above the cookie bar, Ask AI on tablets, Sign In keeps the page,
       the whale and signal-age words and the chart Buy/Sell marks in the reader's language, the growing alert note, a long note on a phone, Undo after Clear on the Arena and after the last Journal rule, the Markets first-visit tip, the coin card setup text in full.
       Work with no customer-visible change (error reporting, the usage alarm, tests, docs) is left out on purpose. Five languages; the Korean, Chinese, Russian and Arabic are AI-drafted and have not been read by a native speaker (the changelog is not legal text). */
    date: '2026-12-18',
    tag: 'v2026.12.18',
    items: [
      "The Undo button after you delete an alert is no longer hidden behind the cookie bar.",
      "The note on a price alert grows as you type, up to four lines, and says how many characters are left.",
      "A long note on a saved alert reads in full on a phone, with Edit and Delete below it.",
      "Ask AI is one tap away on tablets too.",
      "Signing in from the top bar brings you back to the same page, with the coin and settings you had open.",
      "The whale trade side, the whale tag in the Briefing and how old a signal is now read in your language instead of English.",
      "The Buy and Sell marks on the Arena chart are in your language.",
      "Undo now shows after you clear the session history.",
      "Undo shows on a phone after you delete your last rule.",
      "A short tip above the list explains Grade and Signal on your first visit.",
      "The setup text on a coin card reads in full instead of ending in three dots.",
    ],
    groups: [
      { title: "Alerts", items: [
        "The Undo button after you delete an alert is no longer hidden behind the cookie bar.",
        "The note on a price alert grows as you type, up to four lines, and says how many characters are left.",
        "A long note on a saved alert reads in full on a phone, with Edit and Delete below it.",
      ] },
      { title: "AI", items: ["Ask AI is one tap away on tablets too."] },
      { title: "Account and billing", items: ["Signing in from the top bar brings you back to the same page, with the coin and settings you had open."] },
      { title: "Languages", items: [
        "The whale trade side, the whale tag in the Briefing and how old a signal is now read in your language instead of English.",
        "The Buy and Sell marks on the Arena chart are in your language.",
      ] },
      { title: "Arena", items: ["Undo now shows after you clear the session history."] },
      { title: "Journal", items: ["Undo shows on a phone after you delete your last rule."] },
      { title: "Markets", items: ["A short tip above the list explains Grade and Signal on your first visit."] },
      { title: "Dashboard", items: ["The setup text on a coin card reads in full instead of ending in three dots."] },
    ],
    translations: {
      ko: [
        { title: "알림", items: [
          "알림을 삭제한 뒤 나오는 되돌리기 버튼이 더 이상 쿠키 안내 바에 가려지지 않습니다.",
          "가격 알림의 메모 칸이 입력에 따라 최대 네 줄까지 늘어나고, 남은 글자 수를 알려 줍니다.",
          "저장된 알림의 긴 메모가 휴대폰에서도 전체가 보이고, 수정·삭제 버튼은 그 아래에 있습니다.",
        ] },
        { title: "AI", items: ["태블릿에서도 AI에게 묻기를 한 번에 열 수 있습니다."] },
        { title: "계정 및 결제", items: ["상단 바에서 로그인하면 보고 있던 페이지로 코인과 설정 그대로 돌아옵니다."] },
        { title: "언어", items: [
          "고래 거래 방향, 브리핑의 고래 표시, 시그널이 나온 지 얼마나 됐는지가 이제 영어 대신 내 언어로 표시됩니다.",
          "아레나 차트의 매수·매도 표시가 내 언어로 나옵니다.",
        ] },
        { title: "아레나", items: ["세션 기록을 지운 뒤에도 되돌리기가 나옵니다."] },
        { title: "저널", items: ["휴대폰에서 마지막 규칙을 삭제한 뒤에도 되돌리기가 나옵니다."] },
        { title: "마켓", items: ["처음 방문하면 목록 위의 짧은 안내가 등급과 신호를 설명합니다."] },
        { title: "대시보드", items: ["코인 카드의 설정 문구가 점 세 개로 잘리지 않고 전체가 보입니다."] },
      ],
      zh: [
        { title: "提醒", items: [
          "删除提醒后出现的“撤销”按钮不再被 Cookie 提示条挡住。",
          "价格提醒的备注框会随输入增高，最多四行，并显示还剩多少字。",
          "已保存提醒里的长备注在手机上完整显示，编辑和删除按钮在其下方。",
        ] },
        { title: "AI", items: ["平板上也能一键打开“问 AI”。"] },
        { title: "账户与计费", items: ["从顶部栏登录后，会回到刚才的页面，币种和设置都保留。"] },
        { title: "语言", items: [
          "巨鲸交易方向、简报里的巨鲸标签，以及信号已经出现多久，现在都用你的语言显示，不再是英文。",
          "Arena 图表上的买入、卖出标记会用你的语言显示。",
        ] },
        { title: "Arena", items: ["清除会话记录后现在会出现“撤销”。"] },
        { title: "日志", items: ["在手机上删除最后一条规则后会出现“撤销”。"] },
        { title: "行情", items: ["首次访问时，列表上方有一条简短提示，解释评级和信号。"] },
        { title: "仪表盘", items: ["币种卡片上的设置说明完整显示，不再以省略号结尾。"] },
      ],
      ru: [
        { title: "Алерты", items: [
          "Кнопка «Отменить» после удаления алерта больше не скрыта под панелью cookie.",
          "Поле заметки к ценовому алерту растёт по мере ввода, до четырёх строк, и показывает, сколько символов осталось.",
          "Длинная заметка сохранённого алерта целиком читается на телефоне, кнопки «Изменить» и «Удалить» ниже.",
        ] },
        { title: "AI", items: ["«Спросить AI» теперь в одно касание и на планшетах."] },
        { title: "Аккаунт и оплата", items: ["Вход через верхнюю панель возвращает на ту же страницу, с той же монетой и настройками."] },
        { title: "Языки", items: [
          "Сторона сделки кита, метка кита в Брифинге и возраст сигнала теперь показаны на вашем языке, а не на английском.",
          "Метки покупки и продажи на графике Арены показаны на вашем языке (в русском это «Лонг» и «Шорт»).",
        ] },
        { title: "Арена", items: ["«Отменить» теперь появляется после очистки истории сессий."] },
        { title: "Журнал", items: ["«Отменить» появляется на телефоне после удаления последнего правила."] },
        { title: "Рынки", items: ["При первом визите короткая подсказка над списком объясняет Оценку и Сигнал."] },
        { title: "Дашборд", items: ["Текст сетапа на карточке монеты читается целиком, а не обрывается многоточием."] },
      ],
      ar: [
        { title: "التنبيهات", items: [
          "زر التراجع بعد حذف تنبيه لم يعد مخفيًا خلف شريط ملفات تعريف الارتباط.",
          "حقل الملاحظة في تنبيه السعر يكبر أثناء الكتابة حتى أربعة أسطر ويُظهر عدد الأحرف المتبقية.",
          "الملاحظة الطويلة في التنبيه المحفوظ تظهر كاملة على الهاتف، وأزرار التعديل والحذف تحتها.",
        ] },
        { title: "الذكاء الاصطناعي", items: ["اسأل الذكاء الاصطناعي بنقرة واحدة على الأجهزة اللوحية أيضًا."] },
        { title: "الحساب والفوترة", items: ["تسجيل الدخول من الشريط العلوي يعيدك إلى الصفحة نفسها بالعملة والإعدادات نفسها."] },
        { title: "اللغات", items: [
          "اتجاه صفقة الحيتان ووسم الحيتان في الإيجاز وعمر الإشارة تظهر الآن بلغتك بدل الإنجليزية.",
          "علامات الشراء والبيع على مخطط الساحة تظهر بلغتك.",
        ] },
        { title: "الساحة", items: ["يظهر زر التراجع الآن بعد مسح سجل الجلسة."] },
        { title: "اليوميات", items: ["يظهر زر التراجع على الهاتف بعد حذف آخر قاعدة."] },
        { title: "الأسواق", items: ["نصيحة قصيرة فوق القائمة تشرح التقييم والإشارة في زيارتك الأولى."] },
        { title: "لوحة التحكم", items: ["نص الإعداد على بطاقة العملة يظهر كاملًا بدل أن ينتهي بثلاث نقاط."] },
      ],
    },
  },
  {
    /* THE BATCH RELEASE ENTRY (text by Dev, DATE AND TAG ARE PLACEHOLDERS: PM sets both at release; the date is the tagged commit's %cs, rule 22). ONE entry for everything user-visible on dev, the payments group and the rest group
       since v2026.12.11 (the funding hotfix, released on its own; its entry sits below this one, and no funding hotfix line is repeated here). It REPLACES the 10-line batch entry of the PROD apply-order PR: only one of them may be merged.
       Grouped (Accuracy, Alerts, AI, Account and billing, Languages), in five languages, no PR numbers. UPDATED 2026-12-15 with everything the owner approved on pictures pages 4 to 13 and merged since (cancel, delete account, download my data, the trial-ended notice and the failed-renewal notice are in). UPDATED 2026-12-17 with the 8 to 11 December changes it had missed and the owner's decision that change-email and switch-to-yearly are IN this release. Scope is everything in qa that is not in main (main is still the v2026.12.11 hotfix). nothing the owner approved; owner-gated pictures that are still open stay out until he has seen them. */
    date: '2026-12-17',
    tag: 'v2026.12.17',
    items: BATCH.en.flatMap(g => g.items),
    groups: BATCH.en,
    translations: { ko: BATCH.ko, zh: BATCH.zh, ru: BATCH.ru, ar: BATCH.ar },
  },
  {
    /* THE FUNDING HOTFIX (text by Dev, date is the tagged commit's %cs, rule 22). Hotfix #3244 went to production on its own (a wrong figure live); this back-merge brings the line into dev. Five languages; the Korean, Chinese, Russian and Arabic are AI-drafted. No wording rows or database changes. */
    date: '2026-12-11',
    tag: 'v2026.12.11',
    items: ["Funding rates for contracts that settle every 1 or 4 hours are now shown per 8 hours, like every other rate."],
    groups: [{ title: "Accuracy", items: ["Funding rates for contracts that settle every 1 or 4 hours are now shown per 8 hours, like every other rate."] }],
    translations: {
      ko: [{ title: "정확도", items: ["1시간 또는 4시간마다 정산되는 계약의 펀딩 비율도 이제 다른 모든 비율처럼 8시간 기준으로 표시됩니다."] }],
      zh: [{ title: "准确性", items: ["每 1 小时或每 4 小时结算的合约，其资金费率现在也和其他费率一样按每 8 小时显示。"] }],
      ru: [{ title: "Точность", items: ["Финансирование по контрактам, которые рассчитываются каждый 1 или 4 часа, теперь показано за 8 часов, как и все остальные ставки."] }],
      ar: [{ title: "الدقة", items: ["يُعرض التمويل للعقود التي تُسوّى كل ساعة أو كل 4 ساعات الآن لكل 8 ساعات، مثل كل المعدلات الأخرى."] }],
    },
  },
  {
    /* THE RELEASE ENTRY (text by Dev, DATE AND TAG ARE PLACEHOLDERS: PM sets both at release; the date is the tagged commit's %cs, rule 22). ONE entry for what is MERGED in dev since v2026.12.09.5 (owner's go 2026-12-10: pictures, both groups and every
       unmerged PR stay out, so no line here describes them). It replaces the held 'sixth release' entry (#3076). Tied to: #3097 #3099 #3139 #3117 | #3126 #3122 #3162 #3153 #3157 #3155 #3128 | #3066 #3133 | #3065 #3064 #3092 #3091 #3163 #3161 #3160 #3164 #3093 #3079 | #3116 #3118
       #3119 #3120 #3121 #3138 #3100 #3136 #3127 #3111 #3101 #3135 #3137 #3124 #3129 | #3060. Wording rows needed on production: the held label migrations of these PRs (PM applies them). */
    date: '2026-12-10',
    tag: 'v2026.12.10',
    items: [
      "The Buy/Sell sound and the higher-timeframe badge follow the strategy you picked.",
      "The Arena AI chat knows the strategy you picked, and Quick and Deep read the live signal.",
      "The RSI overbought and oversold lines are drawn again when you switch theme.",
      "When the daily AI limit is reached, the Arena says so in one plain sentence in your own time, with an Upgrade link on a free account.",
      "The Alerts descriptions are plain sentences, and the cooldown reads \"At most once every N hours\".",
      "The time in a Telegram price alert is in your own time zone, and says UTC only when your zone is not known.",
      "Telegram bot replies and alert lines are in your language.",
      "A halted pair's zero price no longer fires \"below\" alerts, and two checks running at once send one message.",
      "Strategy signals are logged for every recent closed candle, not only the newest one.",
      "The welcome email says the trial includes every Pro signal, timeframe and tool, with the same daily AI limits as Free.",
      "An older membership update from the payment provider no longer overrides a newer cancel.",
      "Sign-in: Try again on a security check that did not load asks for it again.",
      "The last step of setup keeps trying for up to 45 seconds and says which part did not save.",
      "The Playbook, on its own page and as the daily play on the dashboard, is in Korean, Chinese, Russian and Arabic, and its search works in your language.",
      "The Privacy page's paragraph about international users is in Korean, Chinese, Arabic and Russian, and the footer risk sentence is in Korean, Chinese and Russian.",
      "Dates, weekdays and clocks follow the page's language, and numbers keep the 1,234.56 form in every language.",
      "A failed request shows a sentence in your language, never the server's English.",
      "The setup chip on the chart, 13 loose words across the app and the signal names are in your language.",
      "Five more pages put their browser-tab name in your language.",
      "The Arena confluence checklist is in the page's language.",
      "The Korean, Chinese and Russian home pages have search titles written in those languages, and the FAQ and Help answers are readable by search engines.",
      "The About page subtitle says LiquidityHQ, not Liquidity Hunter HQ.",
      "Market data catches up when the page resumes or the network comes back.",
      "The whale, retail and Bybit long/short ratios refresh every 5 minutes while the tab is open, and never show another coin's value.",
      "The funding history is read again every 30 minutes while the page is open.",
      "The correlation matrix is read again: coins that were missing after 2 minutes, the whole matrix every 10 minutes.",
      "Journal trades are read again when you switch account and when you come back after a minute away.",
      "The liquidation cluster table says Realized, shows distances in percent and labels its Side column.",
      "The calculator's funding cost follows the coin you picked, and a win rate of 0 stays 0.",
      "Wording that named a trade now describes the data: the Briefing positioning list and the Playbook plays.",
      "One name for each page: Dashboard, Scanner, Trading Sessions, Top stories on News, and New York morning and afternoon on Hours.",
      "The weekday tile reads \"10 of 15 points\".",
      "Settings and Alerts copy is in sentence case, and a failed Telegram test says why.",
      "Arrows are no longer glued to buttons and links, and the cascade labels are in sentence case.",
      "Screen readers no longer read out decorative icons.",
    ],
  },
  {
    /* The fifth release of 2026-12-09 (text by Dev, DATE AND TAG ARE PLACEHOLDERS: PM sets both at release; the date is the tagged commit's %cs, rule 22). Tied to, in line order:
       #3049; #3051; #3050; #3048; #3057. Wording rows needed on production: 20261210f, 20261210g, 20261210h (20261210e is already on production). */
    date: '2026-12-09',
    tag: 'v2026.12.09.5',
    items: [
      "Sign-in, sign-up and password reset show plain sentences in your language instead of the provider's English.",
      "After signing up, the check-your-inbox screen can send the confirmation email again and mentions the spam folder.",
      "The FAQ and Refund pages agree on what the 14-day trial includes, and the FAQ says where to cancel.",
      "The About page and the home page no longer list the S&P 500 among the 50 markets.",
      "Arena results and the briefing stay after you close the tab, on your own account only.",
    ],
  },
  {
    /* The fourth release of 2026-12-09 (text by Dev, DATE AND TAG ARE PLACEHOLDERS: PM sets both at release; the date is the tagged commit's %cs, rule 22). Tied to, in line order:
       #3026; #3038. No wording rows or database changes. */
    date: '2026-12-09',
    tag: 'v2026.12.09.4',
    items: [
      "Your setup answers are kept if you reload part way through.",
      "Arena results and the briefing stay with your own account.",
    ],
  },
  {
    /* The third release of 2026-12-09 (text by Dev, DATE AND TAG ARE PLACEHOLDERS: PM sets both at release; the date is the tagged commit's %cs, rule 22). Tied to, in line order:
       #2988; #3004; #3005; #3006; #3012 + #3015. Wording rows needed on production: 20261209g, 20261209m. No line mentions the Backtest page, which is not reachable. */
    date: '2026-12-09',
    tag: 'v2026.12.09.3',
    items: [
      "On Alerts and Briefing, an ended session has a Sign in link that brings you back to the same page.",
      "When a Journal AI analysis or the Telegram test message fails, a plain sentence says why.",
      "Journal AI analyses are still there when you leave the page and come back in the same tab.",
      "The Telegram bot's not-connected messages have a button to your Alerts page.",
      "Unsaved trades, theses, hypotheses, trading rules, price alerts and chat questions are kept if you leave or reload.",
    ],
  },
  {
    /* The second release of 2026-12-09 (text by Dev, DATE AND TAG ARE PLACEHOLDERS: PM sets both at release; the date is the tagged commit's %cs, rule 22). Tied to, in line order:
       #2964; #2980 + #2982; #2966 + #2983 + #2986; #2969; #2979; #2987; #2993; #2957; #3002 (drop its line if it does not ride). Wording rows needed on production: the batch's
       20261208 and 20261209 label migrations. No line for #2996 (a speed change not measured) or #2999 (layout only). */
    date: '2026-12-09',
    tag: 'v2026.12.09.2',
    items: [
      "An AI read that could not be answered is returned to your daily allowance by itself.",
      "When something does not load, the app tries again by itself before asking you to.",
      "Error messages are in plain words, with a Try again button where it helps.",
      "An expired sign-in link says so and offers you a new one.",
      "Connecting Telegram keeps checking while your code is valid.",
      "The empty Briefing says what you will get.",
      "Arena buttons you cannot use now look clearly unavailable.",
      "Journal notes and chat history stay with your own account.",
    ],
  },
  {
    /* The release after v2026.12.08.3 (#2948). DATE AND TAG ARE PLACEHOLDERS: PM sets both at release (the date is the tagged commit's
       %cs, rule 22). True only once 20261208g is on the production database; the screen's words need 20261208h. */
    date: '2026-12-09',
    tag: 'v2026.12.09',
    items: [
      "After confirming your email, you choose your password.",
    ],
  },
  {
    /* The release after v2026.12.08.2 (text by Dev, date and tag from PM). The date is the
       tagged commit's %cs, rule 22). Tied to, in line order: #2896 + #2898 to #2907; #2908 + #2909; #2910; #2911; #2922; #2930; #2932;
       #2941; #2942. The funding search and heat map words need PROD label rows 20261208b and 20261208f, the tour words 20261208c.
       No line for #2949 (no visitor delete button) or for sign-up work.
       None for the changelog date fix (#2945) or the two corrections to this batch (#2946). */
    date: '2026-12-08',
    tag: 'v2026.12.08.3',
    items: [
      "A cleaner look across the pages, with fewer boxes and badges.",
      "The main pages show a clear message and a Try again button when something fails.",
      "Briefing, Liquidation map, Markets and Scanners say when market data is not coming through.",
      "If you are signed out after time away, you are told why, and a half-written alert or journal note is kept.",
      "The welcome tour uses plain words and fits on a phone, and Page not found follows the light theme.",
      "Switched-off buttons look switched off.",
      "The funding search says when no coin matches.",
      "Visitors from the Korean, Chinese and Russian home pages keep their language, and it appears sooner.",
    ],
  },
  {
    /* The release after v2026.12.08 (release PR #2943; text by Dev, date and tag from PM). The date is the
       tagged commit's %cs, rule 22). Tied to, in line order: #2916 + #2917 + #2919; #2920; #2926; #2927. Lines 3 and 4 are true only
       once their PROD label rows (20261208d, 20261208e) are applied. No line for the footer: the owner keeps it in English.
       None for security work, the payment clean-up or the icon redraws. */
    date: '2026-12-08',
    tag: 'v2026.12.08.2',
    items: [
      "Pages download less data, especially when you come back to them.",
      "The funding history is ready sooner after an update.",
      "Calendar event names now show in Korean, Chinese and Russian.",
      "The Learn glossary now reads in Korean, Chinese and Russian.",
    ],
  },
  {
    /* DRAFT, the release after v2026.11.28 (Dev 2026-12-08, PM). DATE AND TAG ARE PLACEHOLDERS: PM sets both at release (the date is the
       tagged commit's %cs, rule 22). Tied to, in line order: #2886; #2881; #2889 + #2890. Only what a visitor notices.
       Not listed: health and data-age checks, library updates, search indexing of the Arena, analytics routing, security hardening. The
       visual changes of this cycle were reverted (#2894 and the tour and 404 revert), so they have no line. */
    date: '2026-12-08',
    tag: 'v2026.12.08',
    items: [
      "Sign-in no longer keeps spinning on a stalled connection.",
      "Korean, Chinese and Russian home pages show one footer.",
      "Liquidation and news pages jump less while loading.",
    ],
  },
  {
    /* DRAFT, the release after v2026.11.27 (Dev 2026-11-25, PM). Date set by PM: it must be the tagged commit's %cs (rule 22).
       Tied to, in line order: #2798 + #2812; #2797; #2805; #2804; #2808; #2821; #2818 + #2819 + #2840; #2823; #2825 + #2826; #2839.
       At most 10 lines a trader notices (PM). A line whose PR misses the tag is removed. Plain words, 12 words or fewer per line; facts only (QA checks each line). */
    date: '2026-11-27',
    tag: 'v2026.11.28',
    items: [
      "Funding shows per 8 hours; history uses the same exchange as Current.",
      "Deep Research uses another exchange when one refuses the price read.",
      "Market Read no longer shows or scores the order wall.",
      "EMA setups now place take-profit 2:1 from the shown entry.",
      "Pro includes up to 50 active price alerts, and says so.",
      "A chip says when prices are on backup or delayed.",
      "Liquidation figures say when they are unknown or incomplete.",
      "Trading Hours lists the next windows during quiet hours too.",
      "Price-alert errors and the signed-out signal line are translated.",
      "XAU, PEPE and BONK now have 1-hour and 4-hour RSI.",
    ],
  },
  {
    /* DRAFT, the release after v2026.11.26 (Dev 2026-11-23, PM). Tag and date are set when THIS release is tagged: the date must be the tag's %cs.
       Tied to: #2791 (Confluence Score drops the RSI factor when no timeframe has a read). The contrast fixes (#2790) are not user-visible and get no line. */
    date: '2026-11-23',
    tag: 'v2026.11.27',
    items: [
      "The Confluence Score no longer counts missing RSI readings as neutral.",
    ],
  },
  {
    /* DRAFT, the release after v2026.11.25 (Dev 2026-11-23, PM). Tag and date are set when THIS release is tagged: the date must be the tagged commit's %cs (rule 22; 2026-11-23 is the expected date of the release merge, which PM checks at the tag). Plain words, 12 words or fewer per line; only user-visible changes, facts only (QA checks each line).
       Tied to: #2783 (tokenized prices served from the last good read, with their age), #2785 (scanner chip counts wait for data), #2782 (Funding regime list reachable by keyboard). #2784 (smaller futures ticker answer) and QA's test PRs are not user-visible and get no line. */
    date: '2026-11-23',
    tag: 'v2026.11.26',
    items: [
      "Tokenized prices show their last value and age during an exchange block.",
      "Scanner filter counts wait for data instead of showing zero.",
      "The Funding regime list can now be reached with the keyboard.",
    ],
  },
  {
    /* DRAFT, the release after v2026.11.24 (Dev 2026-11-23, PM). Tag and date are set when THIS release is tagged: the date must be the tagged commit's %cs (rule 22; 2026-11-23 is the expected date of the release merge, which PM checks at the tag). Plain words, 12 words or fewer per line; only user-visible changes, facts only (QA checks each line).
       Tied to: #2777 (no Pro upsell card while the plan loads on /arena). QA's test PRs in this release are not user-visible and get no line. */
    date: '2026-11-23',
    tag: 'v2026.11.25',
    items: [
      "Pro accounts no longer see an upgrade card while the plan loads.",
    ],
  },
  {
    /* DRAFT, the release after v2026.11.23 (Dev 2026-11-22, PM). Tag and date are set when THIS release is tagged: the date must be the tagged commit's %cs (rule 22; 2026-11-23 is the tagged commit's date, set at the tag). Plain words, 12 words or fewer per line; only user-visible changes, facts only (QA checks each line).
       Tied to: #2749 + #2750 + #2755 (explainers and FAQ on /liq, /funding, /scanner, /calc, /hours, /econ-calendar, /markets, /news), #2748 (share image; the titles and descriptions are not user-visible and get no line), #2759 (no lone candle), #2761 (labels clear of S/R tags), #2762 (contrast), #2757 (news sources), #2751 (econ-calendar date and source line, tooltips), #2754 (correlation HTML: about 59 percent smaller by estimate, QA measures the real size, so that line is removed if the measurement disagrees). #2730 (slow 3G, about 41 KB gzip less script on every first load) joins as a ninth line only if it ships and QA's sweep passes; the 8-line cap then merges the news and calendar lines. A line whose PR misses the tag is removed. */
    date: '2026-11-23',
    tag: 'v2026.11.24',
    items: [
      "Eight data pages now explain how they work, with a short FAQ.",
      "Shared links show a large Arena chart preview image.",
      "A failed first chart load no longer draws a single live candle.",
      "Strategy labels on the chart stay clear of support and resistance tags.",
      "Small texts on the liquidation and Arena pages are easier to read.",
      "The news page lists only the sources it reads.",
      "Economic calendar dates and source line follow your language.",
      "The correlation page sends about 290 KB less data.",
    ],
  },
  {
    /* DRAFT, the release after v2026.11.22 (Dev 2026-11-20, PM). Tag and date are set when THIS release is tagged: the date must be the tagged commit's %cs (rule 22; 2026-11-21 is a placeholder). Plain words, 12 words or fewer per line; only user-visible changes, facts only (QA checks each line).
       Tied to: #2715 + #2719 (VWAP), #2718 (liquidation units), #2719 (edge labels), #2731 (last good candles and trades), #2732 (retries first), #2724 + #2725 (widths; the dashboard widths #2727 + #2733 join the line once QA's measurement passes), #2734 (Telegram), #2721 (Confirms-to cap), #2735 (empty brackets in the Fear & Greed notification), #2736 (a full read names a level), #2737 (ko / zh / ru text; its follow-up #2738 joins the line when it merges). No entry on purpose: #2712 (VWAP card decimals), cosmetic. A line whose PR misses the tag is removed. */
    date: '2026-11-22',
    tag: 'v2026.11.23',
    items: [
      "Liquidation levels now show for PEPE, BONK and other low-priced coins.",
      "VWAP reclaim reads further back; off-screen strategy lines get edge labels.",
      "The Arena chart and trade journal keep data when a reload fails.",
      "Scanner, open interest and strategy panels retry before saying unavailable.",
      "The Arena and top bar fit tablet and small laptop widths.",
      "Telegram and browser notifications leave out lines with missing data.",
      "A full AI read names a level; 'Confirms to' stays short.",
      "Korean, Chinese and Russian pages show more text in your language.",
    ],
  },
  {
    /* DRAFT, the release after v2026.11.21 (Dev 2026-11-20, PM). Tag and date are set when THIS release is tagged: the date must be the tagged commit's %cs (rule 22; 2026-11-20 is the date of the release merge, which PM checks at the tag). Plain words, 12 words or fewer per line;
       only user-visible changes. Tied to: #2680 + #2681 + #2683 (no failing text), the strategy drawings (#2676-#2678, #2685-#2687, #2700, #2705), #2706 + #2708 + #2711 + #2712 (one price unit), #2704 (SMA), #2709 + #2710 (Setup card). */
    date: '2026-11-20',
    tag: 'v2026.11.22',
    items: [
      "Every strategy now draws on the chart, even with no setup.",
      "Strategy lines off the visible price range show an edge label.",
      "Pages keep the last good value instead of 'unavailable' text.",
      "PEPE, BONK and other 1000x coins use one price unit.",
      "The SMA line is now a true simple moving average.",
      "Stock VWAP reclaim keeps the last session's line when the market closes.",
      "The Setup card no longer covers the Arena's strategy panel.",
    ],
  },
  {
    /* DRAFT, the release after v2026.11.20 (Dev 2026-11-19, PM). Tag and date are set when THIS release is tagged: the date must be the tagged commit's %cs (rule 22). Plain words, 12 words or fewer per line;
       only user-visible changes. Tied to: #2645 (correlation tint), #2647 (Free trader copy, lock badge, Trading Sessions), #2650 (one OI hour, Funding title, micro-cap prices), #2651 (offline notice), #2652 (small
       text), #2653 + #2655 + #2665 (facts, not advice), #2656 (news hero), #2649 (accessibility), #2662 (Russian banner), #2663 (EMA hover text), #2666 (zone label). */
    date: '2026-11-20',
    tag: 'v2026.11.21',
    items: [
      "Markets: very small coin prices keep their digits.",
      "A notice shows when your connection drops.",
      "Arena: Pro-only timeframes show a lock.",
      "Arena: Supply and Demand labels no longer cover the signal marker.",
      "The Best Hours page is now called Trading Sessions.",
      "Alerts, the risk card and Market Read state facts without advice.",
      "News: the first story is text only on desktop.",
      "Accessibility: clearer labels, keyboard focus and reduced-motion support.",
    ],
  },
  {
    /* DRAFT, the release after v2026.11.19 (PM 2026-11-19). Tag and date are set when THIS release is tagged: the date must be the tagged commit's %cs. Plain words, 12 words or fewer per line
       (rule 22); only user-visible changes. Tied to: #2628 (Research AI summary written once a day), #2627 (Markets blank cells). A line whose PR misses the tag is removed. */
    date: '2026-11-19',
    tag: 'v2026.11.20',
    items: [
      "Research: the AI summary now loads instantly.",
      "Markets: blank cells replace 'No data' when buy pressure is missing.",
      "Arena: the strategy panel no longer jumps when you tap a chip.",
      "Briefing: the ETF flow always shows its date.",
      "Session windows use plain names everywhere.",
    ],
  },
  {
    /* DRAFT, the release after v2026.11.18.2 (PM 2026-11-18). Tag and date are set when THIS release is tagged: the date must be the tagged commit's %cs.
       Plain words, 12 words or fewer per line (rule 22); only user-visible changes. Tied to: #2565 (Arena header), #2569 (your language), #2567 (bot commands,
       quiet hours, snooze, plan-lapse message), #2574 (inline mute), #2572 (daily summary, test alert), #2576 (multi-timeframe rows), #2578 + #2583 (speed),
       #2584 (S/R flip), #2587 (chart key, password reset), #2586 (AI use given back), #2590 (Telegram language), #2597 (reads use the picked strategy), #2598 (funding squeeze), #2599 (chart drawings), #2603 (rules on real data), #2604 (why a strategy cannot run), #2609 (stock hours), #2612 (summary cap), #2613 (BTC crowding), #2607 (EMA stack), #2608 (session sweep), #2610 (needs-candles reason), #2611 (reads on every coin), #2614 (fixed read levels), #2618 (no-setup chip). A line whose PR misses the tag is removed. */
    date: '2026-11-19',
    tag: 'v2026.11.19',
    items: [
      "The Arena header is one short row.",
      "The Arena and AI reads appear in your language.",
      "Telegram: /status, /pause, /resume and /help commands.",
      "Set quiet hours or snooze alerts from the Alerts page.",
      "Mute an alert type for 1 or 4 hours from Telegram.",
      "Daily summary at the hour you choose: top coins and squeezes.",
      "Send yourself a test alert from the Alerts page.",
      "Telegram tells you when your plan's alerts pause.",
      "Telegram alerts arrive in your language.",
      "Multi-timeframe alignment hides timeframes with no reading.",
      "The homepage, Arena and Funding pages load faster.",
      "The S/R flip strategy now signals when a broken level is retested.",
      "Tap ? on the Arena chart to see what each label means.",
      "Resetting your password signs out your other devices.",
      "AI tools that fail to answer give your use back.",
      "Strategies draw what they are watching on the chart.",
      "Strategy rules were re-checked against real market data.",
      "A strategy that cannot run on a timeframe now says why.",
      "Tokenized stocks: session strategies read US market hours only.",
      "Funding squeeze compares funding and open interest with each coin's own history.",
      "Quick and Deep reads use the strategy you picked.",
      "BTC crowding now includes the share of accounts long.",
      "Telegram daily summary shows the top 10 setups.",
      "EMA stack signals when the stack forms, not on pullbacks.",
      "Session sweep signals once per session and direction.",
      "A strategy with too few candles says how many it needs.",
      "Quick and Deep reads cover every listed coin, stocks included.",
      "Quick and Deep quote the same support, resistance and taker levels.",
      "A waiting strategy with nothing to draw says so on the chart.",
    ],
  },
  {
    /* RELEASED: v2026.11.18.2, tagged on c18bd4f8 (merge of #2575), whose %cs is 2026-11-19, so the date is 2026-11-19 while the tag name keeps 11.18 (the
       changelog test checks the date against the tag). Plain words, 12 words or fewer per line (rule 22); only user-visible changes. Tied to: #2553 (chart
       after an idle tab, live feeds reconnect), #2555 + #2562 (data stays visible, no data-gap dashes), #2544 + #2549 (AI read at a glance), #2559 (AI accuracy,
       incomplete answers not charged), #2545 (shorter text), #2551 (alert line removed), #2560 (Telegram delivery), #2561 (alert sounds). A line whose PR does not
       merge before the tag is removed. */
    date: '2026-11-19',
    tag: 'v2026.11.18.2',
    items: [
      "The chart no longer goes empty after the tab sits idle.",
      "Liquidation and whale-trade feeds reconnect when you return to the tab.",
      "When a source is slow, the last good value stays visible.",
      "Far fewer dashes and \"Unavailable\" where data was missing.",
      "AI reads open with one summary line and up to three reasons.",
      "Fixed AI reads that read long/short positioning backwards.",
      "An AI answer that comes back incomplete is not charged.",
      "Telegram alerts retry instead of being lost.",
      "Old signals are no longer sent when you switch on a timeframe.",
      "Macro headlines have their own alert switch.",
      "Choose from 8 alert sounds, the volume and what plays, in Settings.",
      "Labels and tips across the app are shorter.",
      "New strategy for day trading: Break of structure + FVG.",
      "Page headers are one line, without the extra sentence.",
    ],
  },
  {
    /* DRAFT, v2026.11.18 (PM 2026-11-18): the release after v2026.11.17. THE DATE MUST BE THE TAGGED COMMIT's %cs (the changelog test checks it): set it when the tag is made. Plain words, 12 words or fewer per line (rule 22); only what actually merged is listed; the Arena strategy lines are added as each of those PRs merges. */
    date: '2026-11-18',
    tag: 'v2026.11.18',
    items: [
      "The landing page fits phones and loads faster.",
      "Sign-in pages have their own titles; menus close with Escape.",
      "The news ticker has a pause button; low-contrast text is fixed.",
      "AI reads no longer contradict the EMA, SMA or VWAP numbers.",
      "HYPE now shows VWAP, RSI and volume levels.",
      "The Funding page no longer says Binance is unavailable for HYPE.",
      "Missing readings show \"No data\" or \"Unavailable\" instead of \"Mixed\" or loading.",
      "The landing headline says \"NO SETUP YET\" when there is no setup.",
      "Ask AI is hidden on the Arena on phones.",
      "The dashboard explains the A to F coin grades.",
      "The conditions score now shows a direction.",
      "The Arena EMA card shows one verdict.",
      "The breaking ticker carries only market-moving news.",
      "Long/short shares now say which exchange they come from.",
      "Slow or failed market reads end with a clear message.",
      "The Strategy panel is smaller: the run buttons fit on the first screen.",
      "Chart layers (EMA ribbon, RSI and more) are switches you set in the panel.",
      "EMA ribbon and RSI lengths are adjustable; the defaults are unchanged.",
      "Tapping a locked Quick or Deep button opens the Pro sheet for that coin.",
      "Draw Structure now draws the Channel strategy's box: entry, stop and target.",
      "Stop and Target labels stay on screen when a level is off the chart.",
      "AI reads use your indicator settings.",
      "Five new strategies: EMA cross, S/R flip, range bounce, fair value gap, session sweep.",
      "The strategy menu is grouped: Trend, Price action, Sessions.",
      "Two Derivatives strategies: funding and open interest squeeze, and CVD absorption.",
      "One short \"With Pro\" line per page replaces repeated upgrade prompts.",
      "The Upgrade page lists the new strategies, layers and AI settings.",
    ],
  },
  {
    /* DRAFT, NEXT RELEASE (written 2026-11-17 while QA is blocked; HELD for QA's word). THE TAG (v2026.11.17) AND THE DATE (2026-11-17) ARE FINAL (PM): the date must be the TAGGED COMMIT's %cs
       (the changelog test checks it). Grouped as: payments and AI usage, alerts and Telegram, data accuracy, honest wording, speed, screens, translations. Plain words only; not listed on
       purpose: tests, label migrations, database grants, the collector internals and every other internal change. Tied to the PRs (2026-11-17): #2432 #2433 #2436 #2437 #2438 (AI use given back, our-fault 503,
       unknown plan, per-user block), #2463 (Free AI allowance), #2466 (Free keeps one indicator), #2423 #2424 #2429 (payments), #2455 #2458 #2425 #2426 (Telegram, alerts), #2454 #2449 #2445 #2450 #2451 #2446
       #2453 #2442 #2444 #2447 #2448 #2443 #2456 #2435 (data), #2452 #2457 #2417 #2418 #2409 #2419 (wording), #2471 #2393 #2422 (speed), #2465 #2464 #2403 #2405 #2413 #2434 #2467 (screens), #2397 #2410 (languages). */
    date: '2026-11-17',
    tag: 'v2026.11.17',
    items: [
      'If an AI read never reaches you (the AI service refuses, times out or answers with nothing usable), the use it would have counted is now given back, on every AI tool and the chat.',
      'A problem on our side no longer shows as "you reached your limit": it now says the service is unavailable and asks you to try again, and an account whose plan could not be read is no longer counted against the Free allowance.',
      'Free and trial accounts can now use their full advertised daily AI allowance.',
      'A Free account keeps to one indicator at a time even if an earlier trial or Pro plan saved more: the chart, the AI read and the chat use only the first one, and your saved list comes back if you upgrade.',
      'Payments: a buyer who paid and signed up later still gets the paid time, a payment claim now stays open for a year, and a failed payment notification no longer loses the payment.',
      'Connecting Telegram now shows which account the link will join and asks you to confirm, and a /stop command unlinks the chat.',
      'An alert that was delivered is switched off at once, a send that failed is not counted as delivered, and if your alert settings cannot be read the signal alerts pause instead of falling back to defaults.',
      'Correlations line up the same time periods, skip coins with too little data and drop the candle that is still forming; the economic calendar shows an actual figure only for the release it belongs to.',
      'Funding rates quoted for other than 8-hour contracts now show their 8-hour equivalent, so the Funding page compares like with like.',
      'The Scanner says "Not enough data" for a coin with fewer than two readings instead of calling it balanced, and the squeeze score now counts only real signals: scores are lower and fewer coins get a direction.',
      'Candle patterns are read from closed candles only, a long wick is named Hammer or Shooting star only after the trend that gives it that name, and taker flow uses only the latest 2 hours.',
      'The 24-hour high and low of PEPE and BONK use the right price scale, the Markets table keeps coins with no data at the bottom, and the news page reads dates, duplicates and wording more carefully (a delayed or denied ETF reads as bad news, ordinary words no longer tag the wrong coin).',
      'The Briefing no longer shows missing or old data as current (calendar, ETF flows, dominance), and the on-chain read uses our own live price.',
      'Setup, funding and legend wording now states positioning (who is paying, which side is crowded) instead of predicting or telling you what to do; the AI tools, the Briefing, the macro read and the research cards describe conditions and no longer advise on position size.',
      'The dashboard Market Read says how many signals agree, BTC Risk Level is now BTC Long Crowding with its inputs named, and the stablecoin card shows its figures first.',
      'Pages that waited for every read before showing anything now paint at once: the Correlation matrix fills in coin by coin, the Funding table shows from the market snapshot first, and a slow or failing read ends with a plain message instead of a wait.',
      'Market and RSI reads show the last answer straight away while a fresh one loads in the background, and some large market replies are much smaller.',
      'The Strategy indicator chips respond at once on every tap, the number badges are gone and one thin accent border marks a chip that is on.',
      'The News events table keeps its Impact column (High or Medium for each event), the Arena toolbar stays on one row on wide screens, usage rings have readable colours, the trial banner is shorter on phones, and several small phone and accessibility fixes.',
      'The sign-in page no longer shows a red security-check error while the check is simply waiting for you, and coins without a logo show a plain placeholder instead of a broken image.',
      'More of the app speaks your language: the Arena, the footer, signed-out Settings, the macro strip, the economic calendar and the EMA card now use the translated text in Korean, Chinese and Russian.',
    ],
  },
  {
    /* v2026.11.16b, a one-fix patch on v2026.11.16 (tagged 2026-11-17 by the tagger's local date, a70a1976). Binance moved its futures streams to a new address and the old one still connected but sent nothing, so the Binance side of the liquidation feed, the liquidation map history and the whale feed had gone quiet. Wording from PM. */
    date: '2026-11-17',
    tag: 'v2026.11.16b',
    items: [
      'Binance liquidations and large trades show again on the liquidation feed, map and whale feed.',
    ],
  },
  {
    /* v2026.11.16 (was written as v2026.11.15; the release slipped past the tagger's local midnight). Written before the tag is cut, so whoever tags checks the date against `git tag --points-at main` (the tagger's local date, the same rule as v2026.11.14's entry). C1 permits exactly one untagged entry in
       flight, and this is it.

       EVERY ITEM IS A SURFACE A READER LOOKS AT, tied to its pull requests: #2358 (one Strategy set menu), #2366 + #2369 (the smaller call box, its Expand arrow, the loading and unavailable states),
       #2365 + #2371 + #2368 (the Arena layout holding its place), #2366 (the phone meter). ONE RELEASE, ONE TAG: release 2 never shipped on its own, so the batch that followed it is folded into this entry
       (PM, 2026-11-16): #2372 (strategies drawn on the chart), #2389 + #2399 (nothing waits for ever; the dashboard headline wording), #2390 (Learn link, the dashboard card heading), #2385 + #2375 (language and
       background tabs), #2404 (alert tags off the toolbar), #2401 + #2406 (the plan no longer misread while it loads), #2379 + #2380 (Hours and Playbook wording), #2370 + #2367 + #2384 + #2386 (phone layout).
       Not listed on purpose: every test, doc, label migration, database grant
       and security-hardening commit in the range, which are internal.

       THE LAYOUT LINE SAYS "MUCH LESS", NOT "NEVER", because the deployed-qa gate decides what is true and this entry is written before it. PM: make it stronger only if the gate reads all cells under 0.1. */
    date: '2026-11-16',
    tag: 'v2026.11.16',
    items: [
      'The Strategy card in AI Arena is replaced by one Strategy set menu: Let the read choose, the seven strategies, or Custom. Pick a strategy and its call, buy, sell or wait with the reason, sits right under the menu. Picking one never switches off the indicators you already have on, and Bollinger squeeze breakout adds Bollinger Bands.',
      'The strategy call is smaller and answers first: the verdict and the reason, then a one-line description that opens with an arrow beside it. While a call loads you see a placeholder in its shape, and if the candles cannot be read it says so and offers a Try again button.',
      'The Arena page now jumps around much less while it loads: the usage meter, the Set Alert button, the Upgrade button in the page header, the cookie bar and the panels on the right hold their place instead of pushing the chart down.',
      'On phones the usage meter hides its reset time so the Upgrade button fits; the reset time is still in the message you see when you reach a daily limit.',
      'Pick a strategy in AI Arena and the chart now draws it: the levels the call is built on, a marker where it triggers and a "wrong if" level where the idea stops holding. Labels that would land on top of each other stack instead.',
      'Pages no longer wait for ever. If prices, a panel, an AI read or the sign-in check cannot load, you now get a plain message after a short wait instead of a skeleton or a button that stays disabled; a few slow AI panels can still take a moment to fill in. Strategy calls on the weekly and monthly chart now say they are not available there.',
      'The dashboard headline now describes the market instead of telling you what to do: "Most signals agree", "Signals are mixed" or "Few signals agree", with a line saying it is a description, not advice. The card that read "Best Setup Today" is now "Playbook idea of the day".',
      'New to trading? There is a Learn link in the footer and, on larger screens, in the navigation, plus a line under the buttons on the home page that points to the glossary.',
      'Your language arrives sooner after a quiet period, and pages stop refreshing market data while their tab is in the background and catch up when you come back.',
      'Price-alert tags on the Arena chart now sit on the chart itself, so they no longer push the chart down when they appear.',
      'A paid plan is no longer mistaken for a free one while it is still loading: in the first seconds after you open AI Arena, tapping a fast timeframe says "Checking your plan…" instead of offering an upgrade, and the indicator chips are held (with the same note) instead of changing your saved indicators.',
      'The Hours and Playbook pages no longer make claims we cannot back: the descriptions say when a window is, not what price will do, and the Playbook says it is trading folklore, not measured results.',
      'Phones: the Setup panel no longer covers the Ask AI button, the Upgrade buttons are easier to tap, and the trending chip on the Arena signal card no longer widens the page on a very small screen.',
    ],
  },
  {
    /* v2026.11.12. Written before the tag is cut, so whoever tags checks this against
       `git tag --points-at main` rather than against the day they are working. C1 permits exactly
       one untagged entry in flight, and this is it.

       EVERY ITEM IS TIED TO COMMITS IN `main..dev` (63 non-merge commits), found by reading that
       range and the commit BODIES rather than the subjects. Mapping, in the order below:
         f54947fd + 8e712904 + e41fcbe9   coins outside the default list now work in Arena
         3e78d6cb                         older candles on scroll-back
         95419f56                         1h open interest for every perp
         afa9f259 + e526e6af + ed80f87f   the open-interest card: right coin, named absence
         04c2617c                         VWAP is the VWAP
         cecc3be4                         the plain-English opening line
         51b18648 + d2db2ad7              internal names out of the AI text
         7b6c4acb + b700b5a2 + b2498283   Draw Structure: 1h/2h, Free lock, labelled lines
         40c06fb1 + 99410529              the EMA signal's age, and an old signal dropped
         4c7c80b4                         "couldn't load" instead of an endless skeleton
         ef455e5b                         a missing reading shown as a dash, not a number
         286bd8b0                         the Strategy panel lists only wired indicators
         f82681f1 + 42e15994              the Ask AI button's tablet overlaps
         52278a7b                         the Fear & Greed 30-day trend drawing blank

       WHO RECEIVES IT was applied to every line, which is this entry's own rule after four of five
       lines failed it last release. Each surviving line names a surface a reader looks at and a
       difference they can observe on it.

       ONE LINE WAS CUT BY THAT TEST, AND IT IS THE REASON THE TEST EXISTS: the onboarding tour's
       "scanning the major coins in real time" claim (71dce059). It reads like an honesty fix and it
       is one - but its own body says "Production never showed this": prod's label row already
       carried honest wording, and a row beats the shipped default. The claim only ever appeared on
       qa and staging. A line here would have told users we fixed something they never saw, which is
       the same shape as last release's chips line - a true change, falsely addressed.

       ALSO CUT, each for a stated reason rather than by category:
         7cbee7e2  only http/https links from AI text are clickable. Real hardening, but nothing a
                   reader observes unless the model emitted a javascript: URL, which it did not.
         95419f56's `oiUsd` half  the field has no consumers anywhere, so no one ever saw it.
         2cefd201 + 4f88b89b + eec45195 + 1db834f4  the denomination-helper rename. Internal.
         every test(), docs() and chore() commit in the range  internal by definition.

       LINE 1 NAMES THREE SURFACES RATHER THAN SAYING "works", and the narrowing is QA's catch on
       review. "AI Arena now works for every coin it offers" overclaimed: the liquidation feed is
       still core-only by our own decision (#2133 left the liquidation feed alone - widening its subscription
       list from 50 to 462 streams is a load decision, parked on #1263), so it stays empty on XMR
       or CYBER. The first draft of this line contradicted the same PR that documented the
       exclusion. Chart, scanner and open interest are what actually changed; keep it to those
       three unless the feed is widened too.

       THE DRAW STRUCTURE LINE CARRIES THREE CHANGES and stays one line because they are one thing
       to a reader: the feature is offered on more timeframes, each line it draws is now labelled,
       and a Free account can see it exists. Splitting them would describe our PRs rather than their
       experience. */
    date: '2026-11-15',
    tag: 'v2026.11.14',
    items: [
      'The chart, the scanner and open interest in AI Arena now work for every coin it offers, not just the main list: pick something like XMR, CYBER or XAUT and the chart draws candles, the scanner shows a signal and a score, and open interest shows a figure - where before the chart sat on "Loading" and the signal columns read "n/a".',
      'The Arena chart loads older candles as you scroll left, instead of stopping at the batch it opened with.',
      'The 1-hour open interest figure now appears for every coin with a perpetual market. Most coins used to say "Unavailable" there.',
      'The 1-hour open interest card now shows the coin you are looking at rather than briefly keeping the last one, and says whether it is still collecting or could not reach the exchange.',
      'The VWAP figure on the dashboard, in Arena and on the landing page is now the VWAP. It was showing the current price under a VWAP heading. Where a coin has no VWAP it shows a dash and says so, instead of a loading bar that never finished.',
      'An AI read now opens with one plain sentence - the direction, the price that would confirm it and the price that would cancel it - above the technical detail.',
      'AI reads no longer show internal labels for a trend or a structure break. They say "trending down" and "break of structure" in plain words.',
      'Draw Structure is now offered on the 1-hour and 2-hour charts as well as 4-hour and daily, each proposed line is labelled with its kind and how many touches support it, and a Free account can see the feature with a padlock instead of not seeing it at all.',
      'The EMA signal says how many bars ago it fired and marks itself old past 50 bars, and an old signal no longer counts as agreement in the AI read.',
      'When a price or news feed fails, the setup scanner, the accumulation and distribution panels and the News tab say they could not load, instead of showing a loading bar for as long as the feed stays down.',
      'A reading that has not arrived is shown as a dash rather than a number. The landing page printed "Setup 0" next to its own "No data" note, and the Confluence Score counted the EMA ribbon as a neutral vote while it was still loading, pulling the score toward zero.',
      'The Strategy panel lists only indicators that are actually calculated. More than half its entries drew nothing.',
      'On tablets, the floating Ask AI button no longer sits on top of the bottom navigation bar or the playbook favourite star.',
      'The 30-day Fear & Greed trend no longer shows a blank space when a short cached history is in play.',
      /* ADDED AFTER THE GROUP MERGE, each tied to its pull request. Every line names a surface a reader looks at
         and a difference they can see on it; internal work in the same range (the label-key moves, the rate
         tables, the engine-switch scaffolding that nothing reads yet, CI and tests) is left out on purpose.
           TradFi universe + category tabs      #2182, and the warning sentence on it, #2196
           Strategy panel redesign + chip names  #2162 #2184
           1W / 1M timeframes                   #2157
           markers follow the indicators         #2159
           AI read gets the indicator values     #2161
           landing hero on tablets               #2175
           landing hero loading + partial score  #2167 #2185
           funding rate fallback                 #2186
           chart pattern pills                   #2187
           deep link to a non-core coin          #2150
           landing clock                         #2151
           signed-in visitors skip the landing   #2154
           open interest survives one venue      #2149
           cold-load price skeleton              #2169
           News "For You" empty state            #2152
         THE FIRST FIVE OF THE LAST GROUP WERE CHECKED NOT TO BE IN origin/main (2026-11-13, main = v2026.11.10), so
         they ship in this release.
         THE NEWS "FOR YOU" LINE (#2152) WAS HELD AND IS NOW LISTED: production's label row overrides the shipped
         text, so a user only sees the change once that row is written. The owner approved the row ("No catalysts
         right now", five locales) first-hand to PM on 2026-11-13, and PM applies it at release time after the render
         check. IF THE ROWS ARE NOT APPLIED BEFORE THE TAG, THIS LINE COMES OUT - copy says only what a user can see.
         IF ANY OF THESE DOES NOT REACH THE RELEASE, ITS LINE COMES OUT HERE - copy says only what ships. */
      'AI Arena now includes tokenized stocks, ETFs and commodities, plus a currency pair, under new Stocks, ETFs and Commodities & FX tabs. Each one says what it is, and a note explains that the contract trades around the clock while the market behind it keeps its own hours. A few carry a warning: Hong Kong listings are priced in HK$, and two pre-IPO references where exchanges disagree on the price. AI reads are not offered for them.',
      'The Strategy panel is simpler. Pro and trial accounts can switch on as many indicators as they like with no counter, and a Free account picks one at a time, tapping another to swap it in. Each indicator (SMA, Parabolic SAR, MACD, Bollinger Bands) has a one-line description, and the chart layers sit in their own section with on/off switches for support and resistance and for liquidation clusters.',
      'The Arena chart now has 1W and 1M timeframes. Signals, the AI read and Draw Structure still cover up to the daily chart, and the weekly and monthly views say so.',
      'The buy and sell markers on the Arena chart now follow the indicators you have switched on: a marker shows only where they agree with the EMA ribbon, and the chart says when your selection has filtered some out.',
      'The AI read now receives the readings of the indicators you have selected, such as the SMA, Parabolic SAR, MACD and Bollinger values, instead of only knowing their names.',
      'On tablets, the landing page no longer cuts off the live read panel (stop, target, the clock and the notes beneath it) or splits its buttons over two lines.',
      'The landing page shows a dash while market data is still arriving, and says "Unavailable" or "No data" only once the read has finished or failed. Its Setup score now appears from the first signal with an "N of 3 signals" note, and gives a verdict only when all three are in.',
      'The funding rate in AI Arena now falls back to a second exchange when the first does not answer, instead of showing unavailable.',
      'When an AI read lists several chart patterns in one line, such as "Double top; Tight consolidation", they now show as separate labels.',
      'AI Arena links to coins outside the main list, such as /arena?coin=cyber, now open that coin instead of silently loading Bitcoin.',
      'The clock on the landing page\'s live read panel no longer shows a time an hour old.',
      'If you are already signed in, the landing page no longer flashes on screen before taking you to the app.',
      'The 1-hour open interest card stays up when one exchange limits our requests: it falls back to the other exchange instead of going blank.',
      'If the live price connection fails when you first open the app, it now switches to its backup price feed straight away, so prices appear within seconds instead of a loading skeleton lasting about half a minute.',
      'When nothing in the news matches your coins, the For You tab now says "No catalysts right now" instead of looking like it is still loading.',
      /* ADDED AFTER #2188, each tied to its pull request. Same rule as the lines above: each names a surface a reader
         looks at and a difference they can see on it, and IF ANY OF THESE PRS DOES NOT REACH THE RELEASE ITS LINE COMES
         OUT HERE.
           price alerts: main coins only, with a note        #2197
           Draw Structure on phones                          #2202
           AI Arena opens on the saved coin and timeframe    #2205 (open when written: out if it does not merge)
           Draw Structure menu closes, lines stay            #2192
           chart tag overlap + stray asterisks, one line     #2200 #2206 (#2206 open when written: if it does not
                                                              merge, the asterisks half comes out)
         LEFT OUT ON PURPOSE: the Chart Layers spacing next to the Ask AI button (#2207), which is spacing, not a change
         a reader would name. */
      'Price alerts in AI Arena are now offered for the main coins only, and the Set Alert button says so, instead of letting you set an alert on a coin that could never trigger.',
      'Draw Structure now works on phones. The button was hidden on narrow screens; it is back, with a menu that fits the screen.',
      'AI Arena now opens on the coin and timeframe you saved in Settings when you load it fresh, instead of Bitcoin on 15 minutes.',
      'The Draw Structure menu now closes with Escape or a tap outside it, and the lines it drew stay on the chart.',
      'Two small chart fixes: the liquidation price tag at the chart edge is no longer drawn over a nearby support or resistance tag, and text an AI read puts between single asterisks now shows in italics instead of with stray asterisks.',
      /* ADDED AFTER #2236, each tied to its pull request. Same rule as above: IF ANY OF THESE PRS DOES NOT REACH THE RELEASE ITS LINE COMES OUT HERE.
           whale BUY/SELL + Research stacks on phones   #2228 (4b, 6b)
           nothing sits under the Ask AI button          #2228 (playbook star), #2229 (dashboard new play), #2238 (liquidation map Total)
         LEFT OUT ON PURPOSE: the shared sign-in deadline in #2241 (it stops waiting a few seconds sooner and shows nothing new, QA measured), the error-report privacy tightening in #2239 (internal, and too technical for a reader), the chart feed dot's accessible name and the darker /funding chip colour inside #2228, which are small
         accessibility and contrast changes a reader would not name. */
      'The whale feed now says BUY or SELL on every large trade, and the Research page stacks its first two cards on phones so no number is cut off.',
      'The floating Ask AI button no longer sits on top of the playbook favourite star, the dashboard "new play" button on phones, or the Total column of the liquidation map clusters table.',
      /* ADDED AFTER #2245, each tied to its pull request. Same rule as above: IF ANY OF THESE PRS DOES NOT REACH THE RELEASE ITS LINE COMES OUT HERE.
           coin list: loading / Unavailable / prices that were blank   #2245 (merged)
           landing ticker and Live Read card states, Coinbase premium   #2246 (merged)
           link to a coin we do not list says so                          #2247 (merged)
         #2248 (open when written: out if it does not merge): a Deep read that cites no catalysts says so.
         #2252 (merged): the /ko /zh /ru home pages are fully in their language; the legal text stays English on purpose.
         #2253 (merged): the scanner says "No data" in plain words on phones, card titles wrap, and Russian no longer scrolls sideways.
         ADDED AFTER #2254, grouped (each line comes out if ANY of its PRs does not reach the release; PM 2026-11-13; #2250 and #2251 get no line):
           missing figures say loading or No data, never a dash (dashboard cards, BTC dominance and alt-season cells, coin prices, funding table, Markets page prices and buy pressure; a price change that is not known draws nothing)   #2256 #2261 #2262 #2263 #2283 (merged)
           card notes and market-read tiles wrap instead of ending in an ellipsis; the Markets page's column heads, long prices and row lines fit on phones   #2255 #2264 #2269 #2284 (all merged; KEEP the heads wording only because #2284 merged)
           dashboard, market read, session clock and holidays, Ask AI chat and funding in ko/zh/ru; Russian in the home page menu, and the short words (funding, setup, Fear & Greed, chart patterns) follow the language (Arabic is not offered in any picker, so it is not named)   #2257 #2258 #2259 #2260 #2266 (open when written)
           coin names easier to tap on phones (KEEP ONLY IF QA's /markets 24 px measurement lands after the promotion; funding and dashboard are measured)   #2254 (merged)
           Best Hours shows 24-hour times and local weekday names in Korean, Chinese and Russian; its ranges and axis fit on phones   #2267 #2268 (both merged)
           SECOND BATCH (PM 2026-11-14), each line out if its PR does not reach the release; #2270, #2273, #2274, #2275, #2277, #2278 and #2280 get no line because a visitor cannot see them (#2273 only changes a server log message), and #2276 (the Alert Track Record states how far back it reaches) gets none because that card only shows with SHOW_PERFORMANCE_STATS, which is off by the owner's order (#1574), so no user sees it:
             the selected coin in the Arena list is marked beyond colour   #2271 (open when written)
             on desktop the collapsed Setup button sits beside the Ask AI button   #2272 (open when written)
             Hong Kong stock prices show HK$ on the coin page, including the VWAP card and the EMA entry line   #2281 (merged)
         NOTE: the stale "n/a" wording of the #2245 line is corrected below to match what #2253 shipped ("No data"). */
      'In the AI Arena coin list, a price that has not arrived shows a loading mark, and one that cannot be found says "No data" in plain words, instead of a dash that could mean either. HYPE, FET and several commodities now show a price even when one exchange cannot be reached, and coins with no signals say "No signals" instead of "n/a".',
      'On the landing page, the price ticker and the Live Read card now say "Unavailable" or show a loading mark instead of a bare dash, and the card shows the Coinbase premium.',
      'An AI Arena link to a coin we do not list now says so and opens Bitcoin, instead of switching to Bitcoin without a word.',
      'A Deep read that gives price levels but cites no catalysts now says so, instead of leaving a gap.',
      'The Korean, Chinese and Russian home pages are now fully in their language: the start button, the Live Read card and the cookie notice. The legal text at the bottom stays in English.',
      'On phones, the AI Arena coin list says "No data" in plain words when a price is missing, instead of a dash, and the Russian page no longer scrolls sideways.',
      'Missing figures now show a loading mark, "Unavailable" or "No data" in plain words instead of a dash: the dashboard cards, coin prices, the Markets page prices and buy pressure, and the funding table. A price change that is not known no longer shows as +0.00%.',
      'Card titles, the notes under card values and the market-read tiles now wrap onto a second line instead of being cut off with "...", and the Markets page column heads, long prices and row lines fit on a phone.',
      'Most of the dashboard, the market read, the session clock and market holidays, the Ask AI chat, with their short words such as funding, Fear & Greed and chart patterns, now speak Korean, Chinese and Russian, and Russian is offered in the home page language menu.',
      'Coin names on the funding, markets and dashboard pages are easier to tap on phones.',
      'Best Hours now shows 24-hour times and weekday names in your own language in Korean, Chinese and Russian, and its time ranges and chart axis fit on a phone.',
      'The selected coin in the Arena coin list is now marked with a bar as well as a colour.',
      'On desktop the collapsed Setup button now sits beside the Ask AI button instead of over the page.',
      'Prices of Hong Kong stocks now show HK$ on the coin page, including the VWAP card and the EMA entry line.',
      /* ADDED FOR THE 2026-11-14 PROMOTION (PM). Same rule as above: each line names a surface a reader looks at and a difference they can see on it, and IF ANY OF THESE PRS
         DOES NOT REACH THE RELEASE ITS LINE COMES OUT HERE. The DATE of this entry is a placeholder PM sets on release day.
           seven Arena strategies                                  #2307 #2308 #2311 #2313 #2314 #2315 #2316
           sound alerts on the Arena                               #2304 (needs its labels applied; the prompt and the Settings row read them)
           "Signals, not predictions" on Alerts and Telegram        #2299 (the Alerts page line needs its label row; the Telegram footer is in the code)
           AI chat answers show links and formatting safely         #2326
           Privacy page: deletion on request                        #2323 (needs its label row)
           small links and buttons easier to tap                    #2309
           the upgrade page no longer flashes for Pro accounts      #2305
           landing hero stays in one column up to wider screens     #2303
         LEFT OUT ON PURPOSE, each because a visitor cannot see it: the alert outcome logging, the request-size and input checks, the admin and
         honeypot changes, the rate limiter, the push and subscription handling, the error-report filtering, and the Telegram send route. */
      'AI Arena has seven strategies to choose from in a new Strategy card: Liquidity sweep and structure shift, New York open breakout, EMA 20/50/100/200 stack (it enters on the pullback), Supply and demand zone retest (with a BTC check on other coins), Bollinger squeeze breakout, VWAP reclaim and RSI divergence. Each reads Buy, Sell or Wait from closed candles only, says why in plain words, and says it is a signal, not a prediction. Your choice is saved with your account.',
      'AI Arena can now play a short sound when the strategy signal for your coin and timeframe turns to buy or sell, and once per candle on an unusually big, high-volume move. It asks you first, and you can switch it off any time in Settings.',
      'The Alerts page and every Telegram signal alert now say plainly: signals, not predictions, and that past alerts moved the alert\'s way about half the time at 24 hours.',
      'Links and formatting in AI chat answers are now handled more carefully, so a link in an answer only opens if it is a normal web address.',
      'The Privacy page now explains that your personal data is removed from our active systems within 30 days of asking us to delete your account.',
      'More small links and buttons are easier to tap on phones: coin names on the Markets page, the support email address, and the About link at the bottom of the Disclaimer.',
      'If you are on Pro, the upgrade page no longer shows an "Upgrade to Pro" button for a moment before sending you on.',
      'On laptop-width screens the landing page keeps its one-column layout until the screen is wide enough for the live read panel to fit beside the text.',
    ],
  },
  {
    /* v2026.11.10. Written before the tag is cut, so whoever tags checks this against
       `git tag --points-at main` rather than against the day they are working.

       EVERY ITEM IS TIED TO A COMMIT IN `main..qa` (22 non-merge commits), found by reading that
       range rather than by taking PM's release note. Mapping, in the order below:
         b0e2c517 + 59d269ac + 103a7900 + a82342a1 + 5caabc6f   the post-purchase screen
         4d396e41  the coin category chips signalling selection by colour alone
         1b3d055c + a472e9ce  the failure state for a paid read that came back unreadable

       A THIRD LINE WAS CUT - the chart-alerts one - AND THAT MAKES THIS THE ENTRY'S DEFAULT RATHER
       THAN ITS EXCEPTION. It read "a chart-alerts refresh that fails now says it failed, rather than
       looking like you cancelled it", mapped to 7250b91c. That commit's failure branch is a
       `console.error` and a `return`: no `setChartSyncIssues`, no `setChartAlerts`, no toast, and it
       does not join the "Couldn't draw:" path. **The commit body says so itself** - "The behaviour a
       user sees is UNCHANGED and that is deliberate." Nothing is written to the page, and nothing in
       app/, components/ or lib/ reassigns console.error to surface it.

       THE WORDING WAS WRONG A SECOND WAY, which is worth keeping separate from the first: "rather
       than looking like you cancelled it" tells a reader they appeared to cancel something. They
       cancelled nothing - `cancelled` is the effect-teardown flag for a coin change or unmount. The
       line handed a reader an internal variable name as their own action, so it was untrue even for
       someone reading the console.

       FOUR OF THE FIVE DRAFTED LINES FAILED THE SAME TEST, which is the number that matters: the
       pulled Telegram line, the "in your language" clause, this one, and the chips line below. Not
       four slips - one missing step.

       THE CHIPS LINE IS THE SUBTLEST OF THE FOUR AND THE MOST WORTH STUDYING, because it was half
       true and the true half carried the false one. It read "marked for screen readers AND no longer
       shown by colour alone". The first clause is exactly right - 4d396e41 adds `aria-pressed`. The
       second announces a visual fix that did not happen: that commit's body says "No visual change",
       it adds no class, colour or style, and a sighted reader who could not distinguish the states
       before still cannot. Pairing a verified clause with an unverified one is how the unverified one
       gets through - the line reads as checked because half of it was. Every one of them described what a change makes POSSIBLE or what it writes
       SOMEWHERE, rather than what a reader can observe. And this one survived two rounds of review
       sitting four lines below the comment diagnosing the habit, which is the strongest argument
       that noticing the habit does not substitute for the check.

       THE MISSING STEP, now stated so it is inherited rather than re-derived: before an entry ships,
       make one pass over `items` and ask of each line WHO RECEIVES IT. An operator health row, a
       console line and an untranslated key all fail that question, and all three looked fine while
       being read as a list. The three lines that remain were each put through it - the /upgrade
       confirmation is a screen (QA verified 6/6 on qa), the chips item is a rendered
       `aria-pressed` attribute, and the bad-read item is label copy a reader sees.

              "IN YOUR LANGUAGE" WAS CUT FROM THE THIRD LINE, and this is the SECOND false claim this entry
       had on review. Both are recorded because the cause is one habit, not two slips.

       The line said the unreadable-read message is now shown "in your language". It is not.
       `ARENA_READ_BAD_ANSWER` has **no row in any locale** - checked against every migration, with
       `ARENA_COIN_LOCK_LINE` as a positive control (11 hits, so the search does find translated
       keys). QA measured the same thing from the deployed build with /api/labels: the key is absent
       at en, ru, ko and zh, so `LabelsProvider`'s `{ ...DEFAULT_EN_LABELS, ...data }` leaves the
       English default standing for everyone. The 114-key gap between the en and non-en responses is
       what makes that a finding rather than a guess - the translation mechanism is live and in use,
       this key just is not in it.

       WHAT #2065 ACTUALLY DELIVERED is one step short of what the line claimed: the message used to
       be GROK_UNREADABLE_ANSWER_MESSAGE, a hardcoded English server string that never reached the
       label table, and it is now a label key. So it went from UNTRANSLATABLE to TRANSLATABLE. That
       is a real improvement and it is not the same as translated.

       THE HABIT BEHIND BOTH ERRORS: describing what the change makes POSSIBLE rather than what a
       reader can observe today. Line 5 announced an operator health row as if a user saw it; line 3
       announced a translation mechanism as if it had been used. The owner's rule is that copy says
       only what the product does today, and "translatable" fails it in the same way "degraded row
       exists" did. Neither was caught by a test; both were caught by someone asking who receives it.

       A FIFTH LINE WAS DRAFTED AND PULLED, and it is recorded because the mistake is instructive
       rather than clerical. It read "Telegram alerts now say when a pass ran on incomplete market
       data, instead of going quiet", mapped to f00d5326. **No user is told anything by that commit.**
       Its "alerts degraded: ..." string goes to `reportHealth`, which writes an internal health row
       for /ops; no Telegram message text changes. Caught by PM/DevOps on review.

       The error was reading a commit's most quotable new string as user-facing without checking who
       receives it - the same shape as announcing the /hours wording below while database rows still
       serve the old copy. A changelog line's test is not "did something change", it is "would a user
       notice", and an operator-facing row fails it.

       WHAT THIS RELEASE DOES DO FOR ALERTS IS REAL BUT NOT YET HERE: f00d5326's closed-candle cache
       plus #2080's pacing make the alert pass call exchanges less often and evenly spaced, which is
       what stops the breaker tripping and alerts stopping for 10-20 minutes. #2080 is NOT in this
       range, so the line is held rather than written against a commit that is not shipping. If #2080
       lands before the tag, add: 'Telegram alerts make fewer, evenly spaced requests to exchanges, so
       they are less likely to stop during busy markets.' mapped to f00d5326 + #2080's commit.

       THE POST-PURCHASE ITEM COVERS FIVE COMMITS, NOT ONE, and that is the Russian-item lesson in
       the entry below being applied rather than re-learned: b0e2c517 built the confirmation,
       59d269ac gave the signed-out buyer a Sign in button that keeps the marker, 103a7900 fixed the
       marker losing a race with the redirect, a82342a1 fixed the prerender it broke, and 5caabc6f
       fixed a Pro buyer being stuck on "Redirecting..." forever with the confirmation unreachable.
       Naming only b0e2c517 would have pointed a reader at a screen that, until 5caabc6f, they could
       not actually reach.

       WHAT IS DELIBERATELY NOT HERE. Thirteen of the 22 commits are tests, docs, a CI build fix and
       the dev half of a migration - rule 2, nothing a user can see. And `20261108a` (the /hours
       wording) is NOT announced even though it merged: all five HOURS_WIN_%_DESC keys have an `en`
       row in `lhq_labels`, rows beat shipped defaults, so /hours still serves the old copy until the
       owner applies that migration. Announcing it would describe a page nobody is being shown.

       DRAW STRUCTURE IS STILL OUT, and the block below says why in full - the short version is that
       its route is live on every environment now, but the condition for announcing it was a
       confirmed real call and that counter could not be read when this was written. */
    date: '2026-11-10',
    tag: 'v2026.11.10',
    items: [
      'If you have just bought Pro, the upgrade page now confirms the purchase and offers a link onward, instead of sending you away without a word.',
      'On AI Arena, screen readers now announce which coin category is selected.',
      'When an AI read comes back without a clear verdict, AI Arena now says so plainly, and tells you whether the read was counted.',
    ],
  },
  {
    /* v2026.11.08b. The `b` suffix is a second release on the same date, which TAG_SHAPE in
       __tests__/changelogTracksReleases.test.mts already allows (`[a-z]?`). Written before the tag
       is cut, so whoever tags checks this against `git tag --points-at main`, not against the day
       they are working.

       EVERY ITEM IS TIED TO A COMMIT IN `main..qa` (27 non-merge commits), found in the range rather
       than taken from PM's release note. Mapping, in the order below:
         481eeb6a  the Ask AI button covering the footer legal line
         0915c4d1  the Telegram tick following the link instead of a test message
         340d7188  the funding row reading "loading…" before the grace ends
         9dab63a9 + 4263c010 + e15771c4 + 618afaf3  the Russian landing page

       THE RUSSIAN ITEM COVERS FOUR COMMITS, NOT ONE, and this is the mistake the entry above
       records making with Best Hours: 9dab63a9 drafted the dictionary held out of SUPPORTED_LOCALES,
       4263c010 applied PM's nine edits, e15771c4 switched it on, and 618afaf3 added `ru` to
       LANDING_LOCALES - without which /ru rendered the marketing page with the app nav over it, so
       the page a reader would visit from this line would have been visibly wrong. One sentence,
       four commits; naming only the switch-on would have been the easier mistake again.

       PM's note cited #2053, #2056, #2062 and #2061, which are the PULL REQUESTS. The commits cite
       the underlying issues - #1185, #1113, #1263/#1651 and #1740 - and those are what a reader
       chasing this release should follow.

       WHAT IS DELIBERATELY ABSENT. The daily health check (a16ffbf6, 17d91baf) and the Deep canary
       (cb32a63b and its four follow-ups) are the largest part of this range by commit count and
       NEITHER IS USER-VISIBLE: both are workflows that watch production and open issues for us.
       Rule 2 keeps this page to what a user can see on a page. Recorded so the next reader does not
       read their absence as an oversight - and the canary's schedule is still gated off, so even its
       operational effect has not started. Same for the test commits in the range. */
    date: '2026-11-08',
    tag: 'v2026.11.08b',
    items: [
      'The Ask AI button no longer covers the end of the legal line at the bottom of the page.',
      'The onboarding checklist ticks "Connect Telegram alerts" as soon as Telegram is connected, instead of waiting for a test message.',
      'The Arena\'s funding check says "loading…" while the rate is still arriving, instead of calling it unavailable.',
      'LiquidityHQ is now available in Russian, at liquidity-hq.com/ru.',
    ],
  },
  {
    /* v2026.11.08. WRITTEN BEFORE THE TAG IS CUT, which the entry above warns about - so the date
       here is the one PM/DevOps is tagging with today, and whoever tags checks it against
       `git tag --points-at main` rather than against the day they are working.

       EVERY ITEM WAS CHECKED AGAINST A COMMIT IN `main..staging` (140 commits) rather than taken
       from the release plan. The five below map to ed08d792 (footer overflow), 7fc30b61 (AI failure
       charged a read), ecf8bd5b + 1db38c13 (build-time session badge, flat series read as
       overbought), e4051c47 (playbook predictive claims) and d880f85f ("All sales are final"
       against the Terms), 8e8a589e (the /learn category links - the release's only addition) and
       f2006b25 (the journal's missing minus sign). An item nobody could point at a commit for was
       left out, and both additions were checked with `git merge-base --is-ancestor <sha> staging`
       rather than assumed to be in the release because they were recent.

       WHAT IS DELIBERATELY ABSENT, so the next reader does not think it was missed. The
       vendor-naming cleanups in this range are internal hygiene - they change which name appears in
       OUR code and logs, not anything a user reads on a page - and rule 2 keeps the page to what a
       user can see. Same reason nothing from #1818 is here: that work is on `dev` behind the
       owner's hold and none of it is user-visible in this range.

       THE BEST HOURS ITEM COVERS TWO COMMITS, NOT ONE, and the first draft of it named only the
       badge: 58c437e7 fixed the clock, the date and the needle (#1996), ecf8bd5b fixed the session
       badge (#1999). Four prerendered values, one sentence - understating it would have been the
       easier mistake, because the second commit is the one that was in front of me. */
    date: '2026-11-08',
    tag: 'v2026.11.08',
    items: [
      'The glossary now points somewhere. Each category on /learn carries a link to the tool that uses those terms - the scanner, the liquidation map, the economic calendar, the position-size calculator and the playbook.',
      'Every page could be scrolled sideways on a laptop or tablet. The row of links in the footer refused to wrap, so it set the width of the whole page - it wraps now.',
      'An AI analysis that failed still used up one of your reads for the day. It no longer does, and a database outage is no longer reported to you as a usage limit.',
      'Readings that were stale now say so. A completely flat price reads as unknown instead of maximally overbought, and on Best Hours the clock, the date, the needle and the session badge all wait for your browser rather than showing whatever was true when the site was last built.',
      'A losing trade in the journal showed its result without the minus sign.',
      'The playbook no longer states how often a setup works, how likely it is, or what it returns. Those figures were not ones we can stand behind.',
      'The note at checkout said all sales are final, which contradicted the Terms. The two now agree.',
    ],
  },
  {
    /* THE TAG IS CUT AND THIS ENTRY IS NAMED AFTER IT: v2026.11.07, pushed after the deploy and
       confirmed by `git tag --points-at` to cover the commit production is serving.

       IT MOVED TWICE AND BOTH MOVES ARE THE SAME LESSON. It was 2026-11-05 when written, then
       2026-11-06 on PM/DevOps's call because the release was expected to ship on the 6th in both
       UTC and the tagger's local date - and it shipped on the 7th. A date set from the plan is wrong whenever the plan
       slips, which is most of the time. **The date follows the tag, and the tag follows the
       deploy.** Whoever tags next should check this string against `git tag --points-at main`
       rather than against the day they are working.

       WHY THIS ENTRY GREW FROM TWO ITEMS TO SEVEN. The two it carried were written while the
       release was still a plan, from the tag subject of the moment. What actually shipped is 245
       commits off `staging`, and surveying them against rule 2 found five more things a user can
       see. An entry assembled before the release is an entry assembled from intentions. */
    date: '2026-11-07',
    tag: 'v2026.11.07',
    items: [
      'AI Arena now lists every coin tradable here, not only the main list - price and 24h change for all of them. Where a coin is not one we analyse, the page says so: no AI read, and no squeeze reading rather than a calm-looking zero.',
      'PEPE, BONK and gold had no price or chart at all on some pages. They do now.',
      'Whale alerts for PEPE and BONK quoted a price a thousand times too high, and the figure often printed as "0". Both are fixed.',
      'A page that does not exist now says "Page not found", with a larger empty chart.',
      'When market data is unavailable, an AI read on AI Arena now says so instead of answering, and it does not use up one of your reads.',
      'The economic calendar knows 2027 market holidays. Without them, every holiday from January would have shown as an ordinary trading day.',
      'AI Arena no longer shifts under you as it loads.',
    ],
  },
  {
    /* THIS RELEASE WAS LIVE WITH NO ENTRY AT ALL, which is the drift the header's KNOWN GAP
       predicted: nothing updates this file when a release ships. Added late rather than skipped,
       because a missing entry and a deliberately empty one look identical on the page.

       ITS HEADLINE IS NOT LISTED. The tag is "the operator's country and the server region leave
       every page a customer can reach", and that is 134 commits of privacy hygiene with nothing a
       reader gains from being told - announcing which details we removed about ourselves tells a
       customer nothing about the product. Rule 2 drops it.

       WHAT EARNS THE ENTRY IS THE NUMBER FORMATTING, and it took reading the commits to find:
       `priceText(NaN)` printed "$NaN", `priceText(Infinity)` printed "$∞", and
       `signedUsd(NaN, 'M', 1)` printed "-$NaNM" - inventing a minus sign from `NaN >= 0` being
       false. `lib/useEMAStrategy.ts:931` calls `priceText(sig.sl)` unguarded on a value that
       comes out of ATR arithmetic, so a stop-loss was a reachable place to see it.

       WORDED AS WHAT IT DOES NOW, NOT AS A SIGHTING. The commit that fixed it says plainly "I am
       not claiming this has been seen in production; I am saying nothing in the way stops it", so
       an entry saying users saw broken prices would be inventing a report. */
    date: '2026-10-31',
    tag: 'v2026.10.31',
    items: [
      'A price or figure the app cannot work out now shows "N/A" instead of a broken value.',
    ],
  },
  {
    date: '2026-10-30',
    tag: 'v2026.10.30',
    items: [
      'The Korean and Chinese pages now tell browsers and screen readers which language they are in.',
    ],
  },
  {
    date: '2026-10-29',
    tag: 'v2026.10.29b',
    items: [
      'Applied a security patch to the web framework the site runs on.',
    ],
  },
  {
    date: '2026-10-29',
    tag: 'v2026.10.29',
    items: [
      'Published a refund and cancellation policy.',
      'Subscribers can see and cancel their own subscription.',
    ],
  },
  {
    date: '2026-10-28',
    tag: 'v2026.10.28',
    items: [
      'AI Arena falls back to another exchange when its usual one is unavailable.',
      'Fixed the economic calendar table layout.',
      'The About page now lists where each piece of market data comes from.',
    ],
  },
  {
    date: '2026-10-27',
    tag: 'v2026.10.27',
    items: [
      'The economic calendar shows how much of the period it actually has data for.',
      'The position-size calculator can be found by search engines.',
    ],
  },
  {
    date: '2026-10-26',
    tag: 'v2026.10.26',
    items: [
      'Search-engine fixes: canonical page addresses, and language tags for English, Korean and Chinese.',
      'The Playbook page gained a proper heading.',
    ],
  },
  {
    date: '2026-10-24',
    tag: 'v2026.10.24',
    items: [
      'The site became visible to search engines.',
    ],
  },
  {
    date: '2026-10-22',
    tag: 'v2026.10.22',
    items: [
      'AI answers check their own figures before showing them.',
      'Price alerts are held until they have been delivered, instead of being dropped.',
      'Added a public health endpoint, which is what the Status page reads.',
      'Hardened sign-in and the calls the platform makes to exchanges.',
    ],
  },
  {
    date: '2026-10-21',
    tag: 'v2026.10.21',
    items: [
      'Fixed an out-of-memory crash caused by how sign-in tokens were checked.',
      'Charts and RSI now use closed candles, so a value stops changing underneath you mid-candle.',
      'Polled market data is no longer served from the browser cache.',
    ],
  },
  {
    date: '2026-10-17',
    tag: 'v2026.10.17',
    items: [
      'Fixed an AI Arena chart freeze, and a bug that drew the wrong timeframe.',
      'Added a loading state where the Arena previously showed nothing.',
    ],
  },
  {
    date: '2026-10-08',
    tag: 'v2026.10.08',
    items: [
      'Indicator chips now match what the chart is drawing.',
      'Fixed the header for signed-out visitors.',
      'Added a support contact address to the site.',
    ],
  },
  {
    date: '2026-10-06',
    tag: 'v2026.10.06.2',
    items: [
      'Reworked the plan-selection layout on the pricing page so the billing choices line up.',
    ],
  },
  {
    date: '2026-10-06',
    tag: 'v2026.10.06',
    items: [
      'Settings no longer overflows a phone screen.',
    ],
  },
  {
    date: '2026-10-01',
    tag: 'v2026.10.01.4',
    items: [
      'Alert processing no longer stops after 1,000 records.',
      'The save confirmation moved to where it can be seen.',
      'Faster timeframes are enforced on the server rather than in the browser.',
    ],
  },
  {
    date: '2026-10-01',
    tag: 'v2026.10.01.3',
    items: [
      'Market Read waits for all of its inputs before showing a result.',
      'AI Arena says what state it is in instead of showing a blank panel.',
      'Price alerts are paged, so a long list loads.',
      'More translated copy, and a third batch of accessibility fixes.',
    ],
  },
  {
    date: '2026-10-01',
    tag: 'v2026.10.01.2',
    items: [
      'Fixed the dashboard grid.',
    ],
  },
  {
    date: '2026-10-01',
    tag: 'v2026.10.01',
    items: [
      'An address that does not exist now answers with a proper 404 page.',
      'Pages are served from cache again.',
      'Added loading and error states, and hints, across the app.',
    ],
  },
  {
    date: '2026-09-27',
    tag: 'v2026.09.27',
    items: [
      'Fixed product analytics so personal data is not captured.',
    ],
  },
  {
    date: '2026-09-26',
    tag: 'v2026.09.26',
    items: [
      'Market data is saved, so a panel can show the last known values when a feed is briefly unavailable.',
    ],
  },
  {
    date: '2026-09-19',
    tag: 'v2026.09.19',
    items: [
      'The Pro badge survives a sign-in event instead of disappearing.',
      'The About page gained a contact card.',
      'Completed an audit pass over AI Arena.',
    ],
  },
  {
    date: '2026-09-18',
    tag: 'v2026.09.18',
    items: [
      'Visual updates to AI Arena, and an audit of the indicators it calculates as you watch.',
    ],
  },
  {
    date: '2026-09-17',
    tag: 'v2026.09.17b',
    items: [
      'Keyboard focus indicators across the app.',
      'The macro panel no longer fills a gap with an invented value.',
      'Fixed the direction handling in the calculators.',
      'Wording corrections across all five languages.',
    ],
  },
  {
    date: '2026-09-17',
    tag: 'v2026.09.17',
    items: [
      'Market data and alerts fail over to Bybit when Binance is unavailable.',
      'Fixed navigation on tablet widths.',
      'Fixed a Strategy Panel save that could overwrite itself.',
      'Dialogs keep keyboard focus inside them while open.',
    ],
  },
  {
    date: '2026-09-12',
    tag: 'v2026.09.12b',
    items: [
      'Settings stay consistent across devices.',
      'Fixed a false CVD alert on HYPE.',
      'Fixed a group of failures that were happening silently.',
    ],
  },
  {
    date: '2026-09-12',
    tag: 'v2026.09.12',
    items: [
      'Settings are no longer lost when a save fails.',
      'A clear message when your plan status cannot be read, instead of a guess.',
      'Strategy Panel choices persist.',
      'Liquidation labels on the chart.',
    ],
  },
  {
    date: '2026-09-10',
    tag: 'v2026.09.10',
    items: [
      'AI Arena restored to the approved layout.',
      'Live market data streams over a WebSocket, with Bybit as the primary source.',
    ],
  },
  {
    date: '2026-09-06',
    tag: 'v2026.09.06b',
    items: [
      'The coin health grade has an accessible name, so a screen reader announces it.',
    ],
  },
  {
    date: '2026-09-06',
    tag: 'v2026.09.06',
    items: [
      'The setup-quality tooltip can be reached from the keyboard.',
    ],
  },
  {
    date: '2026-09-05',
    tag: 'v2026.09.05',
    items: [
      'The terminal design became the default on every page.',
    ],
  },
];
