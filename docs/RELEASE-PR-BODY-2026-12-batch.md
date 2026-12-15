# Release pull request body: `staging` to `main` (DRAFT, December 2026 batch)

Paste this as the body of the release PR when staging is ready. The owner approves the merge to `main` and the production deploy, each time; nothing here is a deploy or a tag.

## Summary

The December batch: everything merged into `dev` since `v2026.12.11` that the owner approved on picture pages 4 to 13, the payments group and the rest group that landed with it, QA's tests, and the last small pictures if the owner approves them in time. Plain-words version for the owner: `docs/RELEASE-NOTES-2026-12-batch.md`; public version: the batch entry in `/changelog` (date and tag are placeholders until release day).

Left out on purpose: switching from monthly to yearly (its picture is still open) and change email in Settings (never shown on a picture) unless the owner approves them on the last page. Their label rows are on the apply list under "waiting".

## What changed, and how to test it (QA), by area

One line per merged pull request; the full steps are in each PR. 99 pull requests below; 9 test, docs and chore PRs are left out (they change no screen). The two group merges (#3283 payments group, #3284 rest group) carried many smaller PRs: each one's steps are in that PR.

### Arena and AI

- **#3028** fix(arena): the price alert form says when the alert cannot reach you  
  Test: Pro or trial: open "Set alert" on the Arena with Telegram not connected, then connected with price alerts off, then both fine (nothing new, form closes as before). 390 and 1280.
- **#3039** fix(arena): say why a read cannot run and which read a history line was  
  Test: Free account: use all Quick reads, run once more: the sentence, Upgrade, no Try again. Pick 1W: note visible at 390. Search "bitcoin". Run a Deep read: the history line ends with the timeframe and "Deep".
- **#3075** fix(arena): a page older than the server says a newer version is ready and offers Update now (142ha)  
  Test: With a page older than the server (run an old build against the newer API, or force the refusal), press Quick or Deep twice within two minutes: the line "A newer version is ready." with Update now shows; press it: the page reloads and the read runs. Dark and light, 390 and 1280.
- **#3089** style(arena): no typed glyphs or capitals in badges, verdict and heads (#2875 M6)  
  Test: `/arena` at 1280 and 390, before and after, dark and light: the history list with an opened entry, the confluence verdict, the multi-timeframe table.
- **#3106** fix(chart): the EMA ribbon extends when older candles load, top-left notices stack (owner bug)  
  Test: Arena BTC 15m and 5m: scroll left three times, the ribbon lines reach the oldest loaded candle. Matrix line: "scroll back 3 times, every overlay extends" (all rows above except the by-design ones). Stacking: with the Bybit fallback badge, the markers-filtered chip, a strategy with no setup and a price alert all showing, they sit...
- **#3115** feat(arena): the EMA strategies draw their lines on 1w and 1M and say which need more history  
  Test: Arena, EMA stack picked, then EMA cross picked: BTC 1w (all four stack lines draw; the cross's 50 and 200 draw), a young coin 1w (the lines that fit draw and the panel names the rest with the count), BTC 1M (50/200 may be missing: the panel says so). Light and dark, 390 / 768 / 1280. 1m to 1d unchanged. Pin that may go red: any...
- **#3205** fix(arena): the settings-changed line has a Run again button (142n, stacked on #2978)  
  Test: Arena: run a read, change the indicator selection, see the line with the button, press it: the read runs for the current selection. Picture: the line with the button, 390 and 1280, light and dark, en and ru.
- **#3290** style(arena): no spark glyph on Explain signal, no dot before the note lines  
  Test: `/arena` at 390 and 1280, dark and light, a coin with a strategy selected: the Explain signal button is text only; the two note lines start at their first word and keep their colour.
- **#3298** fix(chart): realized liquidation tags keep line order, nearest three per side  
  Test: Arena, BTC downtrend, 1h and 4h, Liq layer on, with #3115 merged in (the EMA labels and these tags then follow one rule): the realized tags are one readable column, same order as their lines, 3 per side at most. Suggested assertions for QA's pins: after `placeLiqLabels`, consecutive `labelY` differ by at least the step; the orde...
- **#3307** fix(ai): an unknown squeeze score is sent as unavailable  
  Test: Unit-level: build the Arena context for a coin with no funding/ratio/taker fields: `squeezeScore` is `unavailable`, `setupScan` starts `Score unavailable`; with two or more inputs both carry the score as before. Same for the chat context `squeeze`.
- **#3310** feat(arena): the confidence figure says it is the AI's own estimate  
  Test: 1. Arena, after a read: the info tip beside "Confidence" opens on hover, tap and Enter and says the line above. 2. Open a history line: the same tip on its confidence. Picture owed: the figure with the tip open, 390 and 1280. Languages other than English need the dev rows of `20261215k`.
- **#3323** feat(chart): signal markers at the fired price, hollow while forming  
  Test: /arena, 390 and 1280, light and dark, EMA ribbon and each strategy: 1. Each arrow's line meets its candle at that candle's close. 2. Watch a 1m chart: a hollow marker can appear on the live candle and is solid or gone after the close. 3. Anti-chop on: an unconfirmed signal is hollow. 4. 1000PEPE (a 1000x contract): markers are o...

### Alerts and push

- **#3027** fix(alerts): price alerts say when they cannot reach you  
  Test: Pro or trial account on /alerts: 1. not connected: warning and button before and after adding an alert; press it, the connect steps appear; after connecting, the warning goes. 2. connected, price alerts switched off: the second warning; its button turns the switch on. 3. both: both. 4. connected and on: nothing. 390 and 1280, da...
- **#3029** fix(alerts): warn before saving a price the market has already passed  
  Test: 1. Type a BTC price under the market with Above: warning; the button switches to Below and the warning goes. 2. The mirror with Below. 3. Type a price and a note, reload: both come back and the price stays after a few price ticks. 4. Untouched form: no warning.
- **#3030** fix(alerts): edit a price alert where it is  
  Test: Edit price, then direction, then note; Cancel; Save with nothing changed. A refused save keeps the row open with the reason. What to assert: PATCH with only `label` writes the note and sends no `created_at`; a note over the limit is 400 and writes nothing.
- **#3036** fix(alerts): a fired price alert stays visible and can be set again  
  Test: Set `triggered_at` and `active=false` on a DEV row (or let one fire): it appears. A deleted alert does not. "Set again" fills coin, direction, price and note. What to assert: only the caller's rows; deleted (no `triggered_at`) excluded; 401 signed out.
- **#3225** fix(alerts): the Alerts list writes a price like the Telegram alert (first-hour #2)  
  Test: Alerts, add price alerts on PEPE (0.00001234), a coin near 0.0042 and BTC (95000): the list shows $0.00001234, $0.0042 and $95,000. Assert: `fmtAlertPrice(0.00001234)` is `0.00001234`, `fmtAlertPrice(0.0042)` is `0.0042`, `fmtAlertPrice(95000)` is `95,000` (en), a non-number returns its string.
- **#3233** fix(push): the browser's push subscription follows the signed-in account  
  Test: Pro account, enable push on a browser, sign out: no row for that endpoint remains and the browser has no subscription; sign in as a second Pro account on the same browser and enable push: it works and the row is the second account's. With a subscription that survived (no sign-out), open Settings as another entitled account: push...
- **#3234** fix(push): the push alert speaks the subscriber's language; Settings says Pro for an ended plan  
  Test: A Pro account with language ko (and zh, ru) and push on: a single signal and an "N signals aligned" push arrive in that language; English accounts unchanged. An account whose plan has ended, with a browser subscription: Settings shows the Pro line. Intended reds: `telegramFiveLocales2638` T1 and T5 (they read the migration files...

### Journal and tools

- **#2973** fix(journal): our own confirmation for deleting a trade or a hypothesis (142h, #2962)  
  Test: Journal, History, at 390, 768 and 1280, dark and light: - Log Trade opens the form; the tip closes and a "?" link brings it back. - A trade card matches the picture; Close Trade opens the exit price row; edit opens the edit form; delete asks first. - Empty (no trades), loading and "couldn't load" show their states; nothing is co...
- **#2974** feat(journal): Undo for the deletes that had no confirmation, for pictures (142h, #2962)  
  Test: Alerts at 390, 768 and 1280, dark and light: - Not connected: the red "Not connected" line and one solid Connect Telegram; the code flow still works. - Connected: green status, Send test alert, Disconnect. - Add a price alert (labels visible, price hint not cut off), see it listed, delete it: the Undo toast shows. - No panel is...
- **#3046** fix(journal): too few trades offers the next step  
  Test: Accounts with 0, 3 and 5 closed trades on the three tabs. Signed out: the locked list in Settings.
- **#3072** feat(support): Report a problem links with a preset topic on Refund, Status, Security, Accessibility (142gb, 142gc)  
  Test: From `/refund`, `/status`, `/security` and `/accessibility` press Report a problem: `/contact` opens at the form, the topic line shows, and a signed-in account sees where the answer goes. Send a report (test account): the mail carries a Topic row and "(billing)" etc. in the subject. `/contact` opened without a topic shows no top...
- **#3074** feat(help): Help, FAQ and About link the pages they name (142gd)  
  Test: Help and FAQ: open each answer listed above: the links sit under it and open the right page. About: each step name opens its page. Signed out and signed in, dark and light, 390 and 1280, one Korean view for width.
- **#3081** feat(learn): one page per glossary term at /learn/<term> (#1185 SEO backlog)  
  Test: **Picture 2 terms, 390 and 1280, light and dark: `/learn/funding-rate` (long definition, two app links) and `/learn/session-windows` (longest name).** Also: view source of each: title, description, canonical, one `h1`, the JSON-LD; `/learn/not-a-term` is a 404; `/learn` still shows every term and each name opens its page; `/lear...
- **#3113** fix(hours): the window names are in sentence case (bounty B20)  
  Test: /hours at 390 / 768 / 1280, light and dark, every language: the five pills read in sentence case and fit their pills. Pictures wanted.
- **#3215** fix(hours): flat style on the Hours page (picture page 7)  
  Test: /hours at 390, 768 and 1280, light and dark: section labels in the page's face, no rule after "Windows" headings, the upcoming windows as plain rows with the countdown at the right, the needle without a glow, the clock without tight tracking. The windows, timeline and countdowns behave as before. Pins green locally: quietHours28...
- **#3216** fix(calc): flat style on the Calculator (picture page 7)  
  Test: /calc at 390 and 1280, light and dark: open the coin menu (flat, bordered, no shadow), focus Stop and Take profit (a 1px token ring), the live-price button and dot, the results (warning border), the section labels. Every calculator works as before. Pins green locally: contrast, onAccent, calculatorDirectionality.
- **#3223** fix(research): flat style on the Research page (picture page 7)  
  Test: /research at 390 and 1280, light and dark: the Hypothesis tracker title and its notes, the Global macro rows when a read is unavailable, the Cycle day counter and the Volatility regime markers. Everything behaves as before. Research, hypothesis and contrast pins green locally.
- **#3285** fix(playbook): the category buttons and the star say whether they are on  
  Test: Playbook page: with a screen reader or the accessibility tree, the active category reads as pressed and the others as not pressed; toggling a star flips its pressed state. Nothing changes visually.
- **#3304** fix(research): no sign-in line for a signed-in visitor while the session loads  
  Test: Signed in as Pro on /research with the slow-network and CPU-throttled probe: at no moment does "Sign in to use the Research Hypothesis Tracker" appear. Signed out: it appears once the session read has finished. Page 9 picture of #3223 can be re-shot after this.
- **#3311** feat(research): the on-chain card says its figures are AI-estimated  
  Test: 1. Research, signed in with Pro, run the on-chain analysis: the line reads above the MVRV row. Picture owed: the card with the line, 390 and 1280. Languages other than English need the dev rows of `20261215l`.
- **#3327** fix(journal): the log form says what is wrong  
  Test: /journal, "+ Log Trade": save with a price missing, then with a stop above the entry on a long.

### Account, sign-in and billing

- **#2965** fix(upgrade): the page keeps checking for the payment itself, for pictures (142d, #2962)  
  Test: Needs `20261208m` on the dev project. 1. `/upgrade?purchase=whop`, signed in, not Pro: the waiting line above; the plan is asked for again every 6 s (network tab). 2. Make the account Pro while the page is open: it switches and moves on without a reload. 3. Leave it 12 minutes (or fake the timers): the late line shows and the as...
- **#3033** fix(settings): push and install explain and repair themselves  
  Test: Push on, send test: arrives, "Notification sent". With a dead subscription row: it repairs itself or says nothing reached the device. iPhone Safari: the Home Screen steps. Chrome: close the install pop-up, then Settings shows the button and installs. What to assert: 502 when every send fails; `sent` counts delivered only.
- **#3052** fix(settings): say why a timeframe is locked and hold the profile limits  
  Test: Free account at 390: the note under the chips. Type 50, then 0.01, in Risk per trade and tab away: 10, then 0.1, saved. Account size -5: blank.
- **#3063** style(login): polish on the sign-in screens (#2875)  
  Test: /login, the "check your inbox" screen after a magic link, /forgot-password and its sent screen, /reset-password after saving: dark and light, 390 and 1280, before and after.
- **#3067** feat(auth): a stuck security check points to Continue with Google (#1185)  
  Test: Block `challenges.cloudflare.com`, open `/login`: after about 6 s the message, Try again and the pointing line show, on both the Email and Password tabs; there is still exactly one Google button. Dark and light, 390 and 1280. `/forgot-password` shows no Google button. With the check working, nothing changes.
- **#3068** style(upgrade): polish on the Upgrade page, trial caption fixed (#2875)  
  Test: (see the PR)
- **#3071** feat(auth): the reset-link sent screen can send again, change email, spam line (142ga)  
  Test: `/forgot-password`, send a link with a test address: the sent screen shows the spam line, Send again, Change email, Back to login. Send again sends a second mail and then reads "Link sent again..." Change email returns to the empty form. Dark and light, 390 and 1280. With the check script blocked the stuck message shows on that...
- **#3095** fix(upgrade): a Pro account sees only the confirmation (page 3, #3020 follow-up)  
  Test: `/upgrade?purchase=whop` as a Pro account at 390 and 1280, light and dark: the confirmation and the button only. As a Free account the plans show.
- **#3211** fix(onboarding): the setup step line and titles in plain sentence case (picture page 6)  
  Test: A new account's setup, 390 and 1280, light and dark: step 1 reads "Step 1 of 2" and "Set up your profile"; step 2 reads "Step 2 of 2" and "How do you mainly trade?"; no capitals, no colour on a word; the progress labels in the body face. After the held rows are applied: ko, zh, ru, ar. Pins and tools to re-anchor (QA writes): `q...
- **#3217** fix(settings,funding,markets): flat style, the small items (picture page 7)  
  Test: /settings (section titles without a rule, Sign out button, the test notification button in its sent, error and idle states), /funding (the signal chips, the chart header), /markets (the sort tabs), at 390 and 1280, light and dark. Pins green locally: contrast, funding, markets and settings tests.
- **#3224** fix(auth): the sign-in wall keeps the coin and timeframe (first-hour #4)  
  Test: Signed out on /arena?coin=eth&tf=1h press Quick, Deep, a locked control, the sign-in link under the chart; the address after "next=" is /arena?coin=eth&tf=1h; sign up with a test account, confirm, finish setup: you are on /arena at ETH 1h. A hostile next (`//evil.com`, `/\evil.com`) falls back. Assert: `signInWallHref('/arena?co...
- **#3226** fix(onboarding): a checklist tick that could not be saved is tried again (first-hour small item)  
  Test: With the onboarding write blocked (offline or a rejected request) press Send test message or add a price alert: the checklist ticks. Restore the network and reload: still ticked, and the row has it. Assert: a failing first write is followed by one more write about 2 s later; two failures leave `lhq_onb_pending_v1:<user id>` hold...
- **#3228** fix(onboarding): the setup keeps the account size range, not a made-up number (picture page 8)  
  Test: New account, setup with 25k - 100k: Settings shows the range line and the account size field has the app default, not 50,000; the position calculator opens with that default. Reload: the line stays. Existing accounts: no line. Assert: the setup's save carries `account_range: '25k100k'` and no `account_size`; the settings API ref...
- **#3229** fix(upgrade): a late payment is not offered again and the page offers support (picture page 8)  
  Test: Free account, open /upgrade?status=succeeded&payment=pay_test1 and keep it open past the wait (or shorten it in a test): the banner shows the late text and the Contact support button; no plan buttons; Contact support opens /contact. A Pro account is sent on as before. Assert: `nothingToSell` is true for `succeeded` after the wai...
- **#3230** feat(auth): the password sign-up asks for the email only (picture page 8)  
  Test: /login?signup=1, switch to the password method, Create account: email and the line only. Create an account, open the link: "Choose your password"; set it; sign in with it. A repeat sign-up for an existing address shows the same screen as before. Intended reds for QA to re-anchor: pins that fill the sign-up password and confirm f...
- **#3232** fix(auth): the sign-in gate and Sign in links return to the page (conversion)  
  Test: Signed out: /calc, fill entry and stop, Log trade: the gate's sign-in goes to /login?next=%2Fjournal%3F...; after signing in the Journal opens with the same entry, stop and direction. Sign in from the nav on /liq or /funding: back on that page. On /login itself the link stays /login. Assert: `signInReturnHref('/liq')` is `/login...
- **#3235** fix(payments): a renewal follows the membership and the period counts from the payment  
  Test: Assert: a `payment.succeeded` with a membership id whose link row names account A (A's email now differs from the payer's) grants A and writes no pending claim; the same payment with no link row and an unknown payer email still becomes a pending claim; a link to a deleted or unconfirmed account falls back to the email lookup; th...
- **#3236** feat(ops): refunds and disputes on accounts still on Pro, with the way to End Pro  
  Test: /ops signed in as admin: the card shows. With a stored `refund.created` or `dispute.created` event whose `data.payment.id` has an applied marker for an account on Pro: one line, with the Pro end date and a link to that account; after End Pro on that account the line is gone; an event with no payment id or no marker raises the "c...
- **#3237** feat(auth): save the page language on first sign-in and send it with the sign-in email request  
  Test: Signed out on /ko, sign up with a new email, confirm and sign in: the account's language is ko (Settings language chip shows ko; `user_settings.language` = 'ko'); a second browser signed in as that account opens in Korean. Same on /zh, /ru. On the English page nothing is saved. An account that already has a saved language is nev...
- **#3299** fix(auth): the welcome email goes to a confirmed address only  
  Test: Unit-level: with a stubbed Auth user lacking `email_confirmed_at`, the route answers `sent: false, outcome: unconfirmed` and does not call the sender or update `welcome_email_sent_at`; with it set, behaviour is unchanged (one email, claim set). No page change.
- **#3319** feat(upgrade): a received payment is drawn as a receipt with a check  
  Test: `/upgrade` on return from a successful test payment: the receipt with a check above the line. Picture owed, next picture page. **Merge after #3229** (stacked on it).

### Pages and look

- **#2998** perf(layout): hold the space of the late blocks on /funding and /correlation, for pictures (#2902)  
  Test: Measure CLS on /funding and /correlation as in #115 (phone and laptop, three loads, median), before (production) and after (qa), plus pictures of the first screen at 390 and 1280, light and dark, with the data and with the feeds refused (the runner's case: the placeholder holds 10 s, then goes). What to assert: the page's first...
- **#3021** fix(dashboard): the site-wide error screen reloads and has a way home  
  Test: Force a render error on a page without its own error screen. Expect the new sentence; Try again reloads; the link opens the home page. Check ko/zh/ru by stored language, dark background, 390 wide. **Test re-pin needed (E1 in `__tests__/localizedStrings2738.test.mts`, red until then):** the entry keys are now `again,body,home,tit...
- **#3024** fix(dashboard): the offline screen comes back by itself  
  Test: On a deployed site, load once so the service worker installs. Go offline, open `/alerts`: offline screen. Reconnect: `/alerts` loads untouched. Also: the button reloads the same address. 6. At 390, go offline on the dashboard, tap Markets: within about 2 s the offline screen; reconnect and Markets loads. At 1280 a page that open...
- **#3042** fix(dashboard): edit the watchlist where it shows  
  Test: Pick and unpick coins on the dashboard: order updates at once, survives reload, matches Settings. Signed out: no picker. 390 and 1280, dark and light.
- **#3054** fix(landing): risk notices in the page's language; the Telegram card opens Alerts  
  Test: `/`, `/ko`, `/zh`, `/ru` at 390 and 1280: footer notices; the second feature card's link.
- **#3061** fix(dashboard): disabled buttons change colour as well as fading  
  Test: Pictures of: /login with both buttons disabled; the chat panel with a question pending; the briefing while generating; Alerts with no Telegram link yet. Dark and light, 390 and 1280. Tab through `/` and photograph the focus on the hero button, the nav buttons and a footer link.
- **#3077** style(tools): polish on Calc, Funding, Correlation, Economic calendar and Best Hours (#2875)  
  Test: (see the PR)
- **#3080** style(shared): card headings in the body font, page hint without its border (#2875 T4, T16)  
  Test: (see the PR)
- **#3085** style(shared): no decorative status dots before the session name and section titles (#2875 M6 item 4)  
  Test: The nav at 1280 (it is hidden under 1100) and `/dashboard`, before and after, dark and light.
- **#3086** style(liq): no typed glyphs, dots or capitals on the Liquidation map (#2875 M6)  
  Test: `/liq` at 1280 and 390, before and after, dark and light: the current-price line, the feed header with a history note, a cascade alert, the whale rows and net flow.
- **#3087** style(dashboard): no boxes inside boxes, no typed glyphs, dots or capitals (#2875 M6)  
  Test: `/dashboard` at 1280 and 390, before and after, dark and light: the Market read card with a flag, the Coin signals card, a coin card, the cascade alert if one shows.
- **#3088** style(news): no typed glyphs, dots or capitals on the News page (#2875 M6)  
  Test: `/news` at 1280 and 390, before and after, dark and light: the mention chips, a whale item, the events table with today's group. The notification body is a source-only check.
- **#3108** fix(landing): the first How it works step is something a free account can do (bounty B2)  
  Test: The landing How it works section in each language: the order, the Pro note. Pictures wanted: landing page at 390 / 768 / 1280, light and dark, English and one other language.
- **#3109** fix(landing): the hero stats row says real facts (bounty B8)  
  Test: The landing hero in each language: three stats, each a real figure with its label. Pictures wanted: landing page at 390 / 768 / 1280, light and dark, English and one other language.
- **#3110** fix(landing): the Whale Tracker card says what it does and opens where it lives (bounty B10)  
  Test: The landing Whale Tracker card: the new text; Open lands on the Liquidation Map with the whale trades feed. Pictures wanted: landing page at 390 / 768 / 1280, light and dark, English and one other language.
- **#3112** fix(markets): one heading, no Back button (bounty B19)  
  Test: /markets at 390 / 768 / 1280, light and dark: one title, no Back button, the header row still holds the title on the left and the counts on the right; a screen reader finds one h1.
- **#3144** fix(econ-calendar): the column heads no longer collide at 390 (B61)  
  Test: /econ-calendar signed in or out at 390, 360, 320 and 1280, light and dark, in en and ru: the header row (no overlap, none clipped), rows still aligned under it. No pins expected.
- **#3147** fix(layout): the backup price feed is a plain note at the foot of the page (B50)  
  Test: Pictures: with Binance blocked (the US runner, or the harness stub that sets the backup feed): a page at 390 and 1280, light and dark: no pill at the top, the note above the footer. With prices failing (Delayed): the amber chip at the top reads "Delayed as of HH:MM". Intended pin: `feedStatus2821` F4 "the chip" matches the old m...
- **#3148** fix(markets): a short signal word is not split mid-word on a phone (B51, first half)  
  Test: /markets at 390 and 360 in en, ru and ko: a row with no signal ("No signal" in two lines, no hyphen), a long signal ("Funding +0.05%: longs paying"), a long Russian signal (hyphenated at a syllable, no overflow past the cell). Picture the rows that showed the strikethrough with the browser's element picker (computed `text-decora...
- **#3149** fix(layout): static page titles scale down on a phone (B66)  
  Test: Each of the ten pages at 390, 768 and 1280, light and dark, in en and ru (long titles): the title at about 28 px on the phone, one or two lines, nothing clipped; unchanged on desktop. No pins expected (nothing tests the inline size).
- **#3209** feat(seo): the Arena gets the explainer and FAQ (picture page 6)  
  Test: /arena signed out and signed in, under the chart: the heading "How to read the Arena", two paragraphs, "Frequently asked questions" with four items; 390 and 1280, light and dark. View source (or fetch with a crawler user agent): the text and one `application/ld+json` FAQPage with four questions equal to the visible English. Swit...
- **#3210** feat(seo): the Correlation Heatmap gets the explainer and FAQ (picture page 6)  
  Test: /correlation, under the page: the heading "How to read the Correlation Heatmap", two paragraphs, "Frequently asked questions" with four items; 390 and 1280, light and dark. View source (or fetch with a crawler user agent): the text and one `application/ld+json` FAQPage with four questions equal to the visible English. Switch to...
- **#3212** fix(nav): the app bar's page title and wordmark in normal spacing (picture page 6)  
  Test: Any app page signed in, 390: the bar reads the page name in normal spacing (Journal, Settings, Alerts, Arena), long names still end in an ellipsis. 768 to 1279 and 1280: the bar shows the mark and "LiquidityHQ"; check the 768-1279 band in ru and ko for the six items still fitting (the wordmark is now narrower, so there is more r...
- **#3214** fix(news): flat style on the News page (picture page 7)  
  Test: /news signed in and out, 390 and 1280, light and dark: tabs square with a count in the red token colour, cards flat with a hairline border, chips square, no lift on hover; the feed, tabs, Ask and Open behave as before. Pins run green locally: contrastSmallText2652, newsTextHero2656, newsSentimentAndCoinTags, newsEventsA11yAndLay...
- **#3222** fix(briefing,liq,correlation): flat style (picture page 7)  
  Test: /briefing (Yen block, news by source), /liq (long and short bars, the magnet row, the current price line), /correlation (macro strip, matrix) at 390 and 1280, light and dark. Everything behaves as before. Contrast, liq, briefing and correlation pins green locally.
- **#3252** DRAFT S1 (picture page 8): defaults never shown as the customer's own (stacked on #3228)  
  Test: Runner build, picture page 8 shots at 390 and 1280: - New account (no saved settings): account size and risk are empty with "e.g. 1000" and "e.g. 1.5", no "At risk" line, no risk preset marked; the position sizer opens empty. - Type 5000 and 1: they save, the line reads "$50.00", the sizer seeds 5000 and 1 next time. - An accoun...
- **#3287** fix(setup): the Setup chip steps aside from any form field it touches  
  Test: At 390, Journal: the chip over the Position Size box fades and cannot catch a tap; scroll so it no longer touches a field and it comes back. /upgrade the same with the plan list. At 1280 nothing changes.
- **#3288** fix(landing): Sign In and Get Started have 44 px tap areas  
  Test: Landing at 390 and 1280: the header looks exactly as before; tapping 4 px above or below Sign In and Get Started still opens /login and /login?signup=1; the language switcher beside them is still reachable (the layers do not overlap it).
- **#3289** style(liq): the Live Liquidations title has no lightning bolt  
  Test: `/liq` at 390 and 1280, dark and light: the "Live Liquidations" title has no icon before it; both status dots still show.
- **#3296** fix(api): the funding route has one overall deadline  
  Test: No page change. Route cells: (1) Binance hanging, Bybit fine: the route answers in about 12 s with Bybit rates and Binance null. (2) Both hanging: the last good table is served flagged stale, or an error with none, in about 12 s. (3) Normal case unchanged. Suggested assertion for QA's spec: elapsed under 14 s in cells 1 and 2.
- **#3297** fix(ui): shared screen noise from the design audit (G2-G7), draft  
  Test: Pages at 390 and 1280, dark and light: /calc, /hours, /news, /settings, /playbook, /dashboard, /research, /briefing: the tip is one grey line with an x, no gold box; close it, a small underlined "How this page works" link remains, reopen works. /econ-calendar: no coloured bar, impact is coloured text without a box. /upgrade, /ne...
- **#3300** fix(a11y): readable focused border on the Playbook search and Ask AI input  
  Test: Shoot Playbook with the search focused and Ask AI with its question box focused, dark and light, at 390 and 1280, in the page set. Measure the border against the field: at least 3:1.
- **#3301** fix(funding): selected row tint and signal chip contrast  
  Test: Shoot /funding with a coin selected at 390 and 1280, dark and light, in the terminal and classic looks. The signal chips are unchanged here (they become plain words in #3297); measure the word on the selected row once both are in.
- **#3302** fix(i18n): Korean footer rights line on Disclaimer, Privacy and Terms  
  Test: With the migration applied on dev: language Korean, foot of /disclaimer, /privacy, /terms: "© year LiquidityHQ. 모든 권리 보유." Arabic, Russian, Chinese and English unchanged. Without the migration the English default shows (no layout change either way). Text only, no picture.
- **#3303** fix(landing): sections without small labels, plain step numbers  
  Test: Shoot / at 390 and 1280, dark and light, all languages that show the section (en, ko, zh, ru): heading, then three steps numbered in their headings. Check nothing is left of the box (no empty gap above the step titles).
- **#3305** fix(briefing): crowded positioning says when the data is not in yet  
  Test: Briefing with no funding / ratio / taker rows in the fixture: the new line, no count. With the minimal fixture (funding +0.06% and long share 0.66 on one coin): the coin is listed with "(1 qualifying)". With data but every coin under 40: the balanced line and "(0 qualifying)". Text only, no layout change.
- **#3308** fix(dashboard): coins without a live feed refresh their price every minute  
  Test: 1. Open the dashboard or Arena on **SPX**, note the header price, wait 3 minutes without reloading: it changes and is close to the chart's last price. 2. Same for **PEPE** (price stays a per-token figure, not 1000x) and **XAU**. 3. **BTC** still ticks every second or so and never jumps back. Assertion for the tests (QA): in `fet...
- **#3317** feat(news): the empty News state draws a quiet feed  
  Test: `/news`, the For you tab when nothing matches, 390 and 1280, dark and light. Picture owed.
- **#3320** feat(ui): on phones Ask AI is the sixth tab, with no floating button  
  Test: 1. 320 and 390, every language (ru and ko are the longest): six tabs, no label cut off; no floating button on any page. 2. Tap Ask AI signed in (panel opens, nothing sent) and signed out (the same sign-in prompt as before). 3. Desktop: the floating button as before. **Red pin:** `fabClearanceCss` / `shareImageAndCheckoutFab` F2...
- **#3321** fix(ui): Korean buttons break at spaces; the Market read verdict has room on narrow phones  
  Test: 320: Korean, signed-out Arena, the Ask button wraps at the space. Russian, Dashboard, the Market read verdict is full width.
- **#3322** fix(ui): the landing feed note clears the screen edge  
  Test: `/` at 390 while on the backup feed: the note has a margin.
- **#3324** fix(ui): signed-out Settings lists real sections; Contact shows the form first  
  Test: Signed out at 390: `/settings` locked list; `/contact` order.
- **#3325** fix(calendar): the time stays on one line on phones  
  Test: /econ-calendar at 390 and 320, English and Russian: time on one line, nothing clipped, "Impact" head not colliding.
- **#3326** fix(copy): trial email, Privacy date and why the yen line matters  
  Test: `/privacy` date; dashboard macro strip when USD/JPY is 158 or more; the email from the trial-ending preview.
- **#3330** fix(session): China's 2027 holiday windows from the published notice  
  Test: `holidayDataFreshness` passes. Sessions page: Hong Kong/China 2027-02-08 reads as a holiday.

## Risk level

**Medium to high overall:** two groups merged, payments paths changed (renewals follow the membership, in-app cancel, checkout return, late payments), eleven structural database migrations, and a large wording change. Everything below is what was NOT verified locally, per pull request:

- #2965: Low. Not rendered by me. **Not tried live:** a real payment arriving during the wait. Signed: Dev Team
- #2998: Low. No data path changed. **Not measured by me** (no browser): the 250 to 400 px in QA's table matches the sizes of these two blocks, but the rows and the strip are sized from the CSS, not a ruler; QA's CLS number is the check. S
- #3033: Low to medium (push subscribe). Not run on a device by me. Signed: Dev Team
- #3106: Low to Med: chart bar list and one layout wrapper. Not run in a browser from this session. Signed: Dev Team
- #3144: Low (CSS grid width on a phone). Not run in a browser from this session. Signed: Dev Team
- #3296: Low. Existing funding pins pass locally (cacheTtlsConfigFredFunding, closedCandleAndPolledCache, fundingIntervalScaling, fundingSymbols3279, lastGood2817, upstreamDown2822). The hang cells above are not run by me (QA owns the test
- #3301: Low: CSS only. Not measured in a browser by me.
- #3308: Low. Typecheck passes. Not measured live: how old the snapshot price is on the deployed site (the server's ticker window is 45 s, the client polls every 60 s).
- #3310: Low. Typecheck and the critical-labels check pass. Not seen in a browser.
- #3311: Low. Typecheck and the critical-labels check pass. Not seen in a browser.
- #3317: Low. Decorative SVG, hidden from screen readers. Typecheck passes; not seen in a browser.
- #3320: Low to medium: navigation on every phone page. Typecheck passes; not seen in a browser.
- #3321: Low: CSS only. Not seen in a browser.
- #3322: Low. Not seen in a browser.
- #3323: Medium: chart drawing only; not seen in a browser.
- #3324: Low. Not seen in a browser.
- #3325: Low. Not seen in a browser.

Also not verified by anyone yet: the in-app cancel against the live Whop account (see the post-deploy checks), and the Korean, Chinese, Russian and Arabic wording (AI-drafted, not read by a native speaker).

## Environment variables

No variable is required that production does not already have.

- `WHOP_API_KEY` (optional, enables the in-app cancel): already set on production (created 8 December, with permission to cancel memberships).
- `TELEGRAM_BOT_OWN` (new, optional): leave UNSET on production; set it to 1 only on a service that has its own bot token. `qa` and `staging` share the bot and must not set it.
- `NEXT_PUBLIC_WHOP_CHECKOUT_ANNUAL`: only for the switch-to-yearly picture on the dev site; not needed on production for this release.

## Database: apply BEFORE the deploy

The ordered list is on **#3208** (comment 7729071840 and the notes under it): 11 structural migrations in order, then 158 label files in file-name order, each with its PROD-block md5; 22 label files are already on production (skip). Read-only on production, verified 15 December. Not for this release without the owner: change-email rows, switch-to-yearly rows, the "Get Pro" wording row if its picture is not approved. Also add `20261215r` (the "Updated N s ago" line) and rerun the two `update` statements of `20261211x` after the deploy. The hourly refund-retry call is the owner's to add after the deploy (see "Owner, at release").

## Owner, at release (his own accounts)

These live in accounts only the owner holds. Nothing here needs a secret value in writing.

- [ ] **cron-job.org, add one job** (after the deploy, for the refund retry): URL `https://liquidity-hq.com/api/ai-refunds/retry`, method POST, every hour, one request header named `x-cron-secret` whose value is the production `CRON_SECRET` (copy it from the production environment settings; never paste it anywhere else).
- [ ] **Whop dashboard, webhook events:** the production webhook must be set to SEND `payment.failed` (today it sends only `membership.activated`, `membership.updated` and `payment.succeeded`), so the failed-renewal notice can appear. Check it is ticked; no code change.
- [ ] The go for the merge to `main` and for the production deploy.

## After the deploy (PM)

- [ ] `/api/version` on liquidity-hq.com reports the new commit and branch `main` (quote the output on this PR).
- [ ] In-app cancel on the live site with a test membership: Settings, Subscription, Cancel: asks first, access stays until the period ends, Undo works. (The key is set; the call itself has never run live.)
- [ ] The payment path is checked with the $1 test plan (`WHOP_TEST_PLAN_ID`) only with the owner's go; otherwise on the sandbox on the dev site. No test payment is made with the owner's money without his go.
- [ ] `/changelog` shows the batch entry with the real date; set the date and tag to the tagged commit's `%cs`.
- [ ] Tag `main` (`vYYYY.MM.DD`) and confirm the drift check goes quiet.
- [ ] Spot check on production, signed out and signed in: Dashboard, Arena (a marker on the 5m chart), Alerts, Journal, Upgrade, Settings, /changelog in English and one other language.
- [ ] Full browser run on the release PR is green before the merge, not after.

## Rollback

Render, `liquidity-hq-prod`, Deploys, "Rollback to this deploy" (this reverts the build, not git). The label rows and additive migrations stay; none of them is destructive. If anything destructive is added later, there is no recovery path (production has no backups).

<!-- Source: the 110 pull requests merged into dev since v2026.12.11 (gh search "merged:>2026-12-11"), generated 2026-12-15. Skipped (tests, docs, chores): 9. -->
