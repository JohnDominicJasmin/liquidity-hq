# Release steps per pull request: December 2026 batch (full text)

The long form of the per-area list in `docs/RELEASE-PR-BODY-2026-12-batch.md` (a pull request body is capped at 65,536 characters, so the body carries short lines and this file carries the full ones). Candidate `cb5ec7c0e`. The eight pull requests added after `8a524f1b9` (#3350, #3357, #3361, #3364, #3372, #3373, #3375, #3376) carry their full steps in the pull request itself.

## By area

One line per merged pull request; the full steps are in each PR. 211 pull requests below; 25 test, docs and chore PRs are left out (they change no screen). Scope: everything in `qa` that is not in `main` (`git log main..qa`), 235 pull requests in all, because `main` is still at the `v2026.12.11` hotfix and `dev` has carried the rest since 8 December. The two group merges (#3283 payments group, #3284 rest group) carried many smaller PRs: each one's steps are in that PR.

### Arena and AI
- **#2978** fix(arena): an out-of-date page reloads itself; Run again on the stale-settings line, for pictures (142m, 142n, #2962)  
  Test: 1. Stale page: an old tab kept from before a deploy (or the route stubbed to answer `STALE_CLIENT`): press Quick. The page reloads once and the read runs without another press. 2. Different coin or timeframe after the reload, or a note older than 2 minutes: nothing runs by itself. Assert: the reload happens at most once per two minutes; the auto-run needs user, settled plan and an enabled gate; the stored note is ...
- **#2994** feat(ai): a refund that did not land is queued and finished by an hourly job (142p2, #2962)  
  Test: Needs the table on the dev project. 1. Make the refund rpc fail (stub): after the quick retries a row appears in the queue. 2. Call the route with the secret and the rpc working: the row is refunded and gone; failing: attempts goes up. 3. 24 failures: the row stays and the log line says REFUND STILL OWED. 4. No secret: 401. What to assert: the refund is attempted once per row per run; the daily refund cap (3) still ...
- **#3008** fix(scanner): the empty strong-only result offers to show all setups, for pictures (142ax, #2962) (merged into `release/payments-group`, reaches dev with its group)  
  Test: Needs `20261209o` on dev (applied). Turn Strong only on when none is strong: sentence and button; pressing it lists the setups. A search with no match shows no button.
- **#3013** fix(chart): Clear all drawings can be undone, for pictures (142h, #2962) (merged into `fix/undo-for-deletes`, reaches dev with its group)  
  Test: 1. Draw two lines, Clear all: gone, toast with Undo; press it: both back, and still there after a reload. 2. Clear all and wait 8 s: gone for good. 3. Clear, switch coin, Undo, switch back: the drawings are there. 4. Clear with nothing drawn: no toast.
- **#3028** fix(arena): the price alert form says when the alert cannot reach you  
  Test: Pro or trial: open "Set alert" on the Arena with Telegram not connected, then connected with price alerts off, then both fine (nothing new, form closes as before). 390 and 1280.
- **#3039** fix(arena): say why a read cannot run and which read a history line was  
  Test: Free account: use all Quick reads, run once more: the sentence, Upgrade, no Try again. Pick 1W: note visible at 390. Search "bitcoin". Run a Deep read: the history line ends with the timeframe and "Deep".
- **#3055** fix(arena): server refusals are worded in the reader's language (merged into `release/rest-group`, reaches dev with its group)  
  Test: Arena read with the market feed refused; Briefing with the briefing limit used up and with a forced 502 or 504; a journal AI tool while AI is off. What to assert: none of the English server sentences reach the screen; Arena keeps its Try again button; the briefing limit line has the reset time.
- **#3075** fix(arena): a page older than the server says a newer version is ready and offers Update now (142ha)  
  Test: With a page older than the server (run an old build against the newer API, or force the refusal), press Quick or Deep twice within two minutes: the line "A newer version is ready." with Update now shows; press it: the page reloads and the read runs. Dark and light, 390 and 1280.
- **#3089** style(arena): no typed glyphs or capitals in badges, verdict and heads (#2875 M6)  
  Test: `/arena` at 1280 and 390, before and after, dark and light: the history list with an opened entry, the confluence verdict, the multi-timeframe table.
- **#3096** fix(arena): a picked strategy draws everything it reads, whatever the chart layers say  
  Test: For each strategy above, with the EMA ribbon, S/R and RSI layers OFF: pick it and see its row in the third column on the chart. Switch strategy: the previous strategy's drawings are gone. Then the layers on: nothing disappears.
- **#3105** fix(arena): the liquidation layer follows the timeframe (owner bug)  
  Test: Arena, every coin x every timeframe, Liq on: - Levels present on every coin that has data. - The range grows with the timeframe (15m tight, 1d and 1w wide). - Realized tags pink, estimated tags orange; no two tags overlap at any zoom; no tag over an S/R tag. - BTC 1d: the earlier owner screenshot case (two tags on top of each other) is gone. - Light and dark, 390 / 768 / 1280. Pins that go red on purpose (QA to ...
- **#3106** fix(chart): the EMA ribbon extends when older candles load, top-left notices stack (owner bug)  
  Test: Arena BTC 15m and 5m: scroll left three times, the ribbon lines reach the oldest loaded candle. Matrix line: "scroll back 3 times, every overlay extends" (all rows above except the by-design ones). Stacking: with the Bybit fallback badge, the markers-filtered chip, a strategy with no setup and a price alert all showing, they sit...
- **#3115** feat(arena): the EMA strategies draw their lines on 1w and 1M and say which need more history  
  Test: Arena, EMA stack picked, then EMA cross picked: BTC 1w (all four stack lines draw; the cross's 50 and 200 draw), a young coin 1w (the lines that fit draw and the panel names the rest with the count), BTC 1M (50/200 may be missing: the panel says so). Light and dark, 390 / 768 / 1280. 1m to 1d unchanged. Pin that may go red: any...
- **#3185** fix(arena): the coin bar's up and down counts and its grade say what they are (B54)  
  Test: Arena, signed in or out, hover (or long-press) the up, down and grade chips on the coin bar: the sentence says what is counted; a screen reader reads the same. In ko, zh, ru, ar the sentence is translated. With no chips ("All neutral") nothing changes.
- **#3203** fix(arena): supply and demand never draws a zone price already closed through (#1263)  
  Test: - Pin to add (`detectSupplyDemand`, verdict wait): a demand zone that is touched once and later closed below is not in `overlay.zones`; the same zone without that close is. Mirror for supply. - On a chart: pick Supply/Demand while it waits; no candle after the zone starts closes beyond its far side.
- **#3205** fix(arena): the settings-changed line has a Run again button (142n, stacked on #2978)  
  Test: Arena: run a read, change the indicator selection, see the line with the button, press it: the read runs for the current selection. Picture: the line with the button, 390 and 1280, light and dark, en and ru.
- **#3241** fix(ai): failed read in the customer language, chat deadline and reply language, reset times follow the page language  
  Test: Held row not applied: `ARENA_READ_FAILED` reads English until PM applies `20261214zc`. - Arena read where the upstream call fails (stub xAI to 500): the page shows the one line with Try again, and the chip equals the count before the read (the use came back). - Chat with the xAI call stubbed to hang: the route answers at 80 s (180 s with live search) with 500, `code UPSTREAM_FAILED`, `refunded true`, and the use is ...
- **#3245** fix(arena): a longer liquidation look-back that has not arrived says so, not the 24 h clusters as Realized (stacked on #3243)  
  Test: Rows not applied: the two sentences read English until PM applies the file. - Arena, 4h chart: while the stored read is in flight the Liq button reads "Liq…" and no realized lines are drawn (estimated lines, if any, stay); once it lands the realized lines appear. Block the `lhq_liq_buckets` RPC and the paged read: the button reads "Liq n/a" and its tooltip says the 3-day look-back is not available; no 24 h lines ...
- **#3253** fix(scanner): one squeeze engine for the page and the Telegram alert; distribution reads open interest correctly; tiny taker samples count as missing  
  Test: - Squeeze alert: the job's score equals `computeSqueezeScore` on the same inputs. One weak input alone (funding +0.01%, or a 52% long share) does not alert. Funding +0.03% (22) with a 60% long share (22) is Long-heavy at 44 (two inputs agree, dominant side 40 or more). Funding +0.06% (40) with no long/short read is Balanced or Not enough data, so no alert. - Distribution: oiTrend weak_up scores no OI points; ...
- **#3255** fix(scanner): the scanner paragraph and meta description name the real inputs; the grade tip says rule of thumb  
  Test: Held rows not applied: English only until PM applies `20261214zn`. - `/scanner` source: the explainer paragraph and the meta description match the text above; no "open interest" in the squeeze-score sentence; no "structure breaks". - `/markets` grade column header: the tooltip carries the two added sentences. Expected pin changes (QA): `seoExplainers2749` X5 reads only the 20261129 SEO migrations and the 20261211e ...
- **#3270** fix(ai): the AI reads use the same words, units and cut-offs as the pages (path 19)  
  Test: Arena Deep on a coin: the prompt carries "per 8 hours", the shared funding words, the taker window, "price X% above the 25-hour VWAP". A non-BTC coin with a whale trade in the last hour reports it. /research On-chain with a stale or undated figure: that figure is missing, the composite averages the rest. Shadow Account on an account with break-even trades: win rate excludes them. QA re-anchors expected: ...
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
- **#3334** fix(ai): a 2xx answer that is not JSON gives the use back on On-chain and Token unlock  
  Test: With the AI call stubbed to answer 2xx with plain text: each route answers an error as JSON and the day's count for that tool is back where it was. **For the unit test (QA owns tests):** both routes call `giveBack()` on a rejected `.json()` of a 2xx answer.

### Alerts and push
- **#2981** fix(alerts): remove the Check Alerts Now button, for pictures (142aa, 142s, #2962) (merged into `release/payments-group`, reaches dev with its group)  
  Test: 1. Alerts, signed in and connected: no "Manual check" card between the Telegram card and the alert conditions; nothing else on the page moved. 2. No request to `/api/alerts/preview` from the page. Pictures: the page at 390 and 1280, light and dark.
- **#2991** feat(alerts): at the alert limit, remove the oldest and add the new one in one step, for pictures (142am, #2962)  
  Test: Needs `20261209i` on the dev project and an account with 50 active alerts. 1. Add a 51st: the limit line and the button naming the oldest alert. 2. Press it: that alert is gone and the new one is added; the list shows 50. 3. Make the delete fail (stub 500): the remove-failed line; nothing added. Pictures: the limit line with the button at 390 and 1280, light and dark, en and ru.
- **#3007** feat(alerts): the Telegram card and its disconnect, as the owner's approved mockup (142au, 142av, #2962)  
  Test: /alerts, Telegram connected, 390 and 1280, light and dark: the card shows the Telegram mark, "Connected", one "Send a test alert" and a red "Disconnect Telegram" link; the link opens the sheet "Disconnect Telegram?" (Cancel safe, Disconnect); after it: "Not connected", the connect line, "Connect Telegram" and a six-second "Telegram disconnected" Undo toast; Undo or Connect inside the six seconds keeps it connected, after them a reload still says not connected. Needs `20261215v` (and `20261209n`, `20261211a`) on the database. Buttons are 44 px tall.
- **#3025** fix(telegram): bot replies carry the next step (merged into `release/rest-group`, reaches dev with its group)  
  Test: On a bot with an https site address: the replies above show the button; a Free account's `/status` shows the plan-page button, a Pro account's does not. What to assert: with `NEXT_PUBLIC_APP_URL` unset or not https, no `reply_markup`; an invalid code never gets a `callback_data` button (`telegramLinkConfirm.test.mts` line 94 asserts no markup at all, which holds only while the test sets no https address).
- **#3027** fix(alerts): price alerts say when they cannot reach you  
  Test: Pro or trial account on /alerts: 1. not connected: warning and button before and after adding an alert; press it, the connect steps appear; after connecting, the warning goes. 2. connected, price alerts switched off: the second warning; its button turns the switch on. 3. both: both. 4. connected and on: nothing. 390 and 1280, da...
- **#3029** fix(alerts): warn before saving a price the market has already passed  
  Test: 1. Type a BTC price under the market with Above: warning; the button switches to Below and the warning goes. 2. The mirror with Below. 3. Type a price and a note, reload: both come back and the price stays after a few price ticks. 4. Untouched form: no warning.
- **#3030** fix(alerts): edit a price alert where it is  
  Test: Edit price, then direction, then note; Cancel; Save with nothing changed. A refused save keeps the row open with the reason. What to assert: PATCH with only `label` writes the note and sends no `created_at`; a note over the limit is 400 and writes nothing.
- **#3031** fix(alerts): tapping a notification opens the right page (merged into `release/rest-group`, reaches dev with its group)  
  Test: On a device with push on: tap a signal push, an Arena notification, a News notification. What to assert: the push payload `url` is the coin's Arena address and the body holds the signal titles; the click handler opens `/` when a notification has no data.
- **#3036** fix(alerts): a fired price alert stays visible and can be set again  
  Test: Set `triggered_at` and `active=false` on a DEV row (or let one fire): it appears. A deleted alert does not. "Set again" fills coin, direction, price and note. What to assert: only the caller's rows; deleted (no `triggered_at`) excluded; 401 signed out.
- **#3225** fix(alerts): the Alerts list writes a price like the Telegram alert (first-hour #2)  
  Test: Alerts, add price alerts on PEPE (0.00001234), a coin near 0.0042 and BTC (95000): the list shows $0.00001234, $0.0042 and $95,000. Assert: `fmtAlertPrice(0.00001234)` is `0.00001234`, `fmtAlertPrice(0.0042)` is `0.0042`, `fmtAlertPrice(95000)` is `95,000` (en), a non-number returns its string.
- **#3233** fix(push): the browser's push subscription follows the signed-in account  
  Test: Pro account, enable push on a browser, sign out: no row for that endpoint remains and the browser has no subscription; sign in as a second Pro account on the same browser and enable push: it works and the row is the second account's. With a subscription that survived (no sign-out), open Settings as another entitled account: push...
- **#3234** fix(push): the push alert speaks the subscriber's language; Settings says Pro for an ended plan  
  Test: A Pro account with language ko (and zh, ru) and push on: a single signal and an "N signals aligned" push arrive in that language; English accounts unchanged. An account whose plan has ended, with a browser subscription: Settings shows the Pro line. Intended reds: `telegramFiveLocales2638` T1 and T5 (they read the migration files...
- **#3239** fix(telegram): Connected reply for Free, stale Confirm, unlinked chat language, rate limit, non-code /start  
  Test: Held rows are not applied: without them the new line reads English in every language (the code falls back to English), which is expected until PM applies the file. - A Free account confirms a link: the chat gets the no-plan line and an Upgrade button; a Pro or trial account gets the old "Alerts will arrive here. Send /stop" line. - Double-tap Confirm: Connected for the linked account; Confirm for an expired code ...
- **#3240** feat(telegram): chat-linked-elsewhere warning, block and unblock, bot command menu (stacked on #3239)  
  Test: Rows not applied: the new lines and menu descriptions read English until PM applies the file, which is expected. - Chat linked to account B; account A's code is tapped /start then the question names the other account line; a chat linked to nobody: no extra line. - `my_chat_member` update, private chat, `new_chat_member.status` `kicked`: the account's `telegram_chat_id` is null afterwards; a group chat update changes ...
- **#3261** fix(telegram): the Fear & Greed alert follows the user levels, alerts carry event times and per 8 h funding, wording says what was measured (stacked on #3253)  
  Test: Held rows not applied: the other languages read the English fragment until PM applies `20261214zu`. - Account with fear level 25 and F&G value 22: gets the alert with "Your alert: at or below 25"; an account with 15: does not; with the value at 14 both do, once each; a third account with fear muted gets none. - A whale alert shows "Time:" in the recipient's zone; a news alert "Published:". - Squeeze alert on a coin ...
- **#3262** fix(alerts): every button that waits on the server gives up after 15 s and says so  
  Test: On `qa`, Alerts page, signed in as Pro: in devtools, block `/api/telegram/test`, press Send test; after 15 s the button returns and the network error line shows. Same for Add price alert and Get link code. Dashboard: block `type=lsr-global`; the long/short row leaves its skeleton after 15 s. QA may pin: every `fetch(` in the six handlers carries `deadlineSignal`.
- **#3266** fix(alerts): the server refuses a coin or timeframe past the cap and a Telegram link for a non-Pro account (path 18)  
  Test: Signed in as Pro: POST `/api/alert-prefs` {key:"ema_signal_1m", muted:false} with 3 timeframes already on gives 400 ALERT_TF_CAP; with 2 on gives ok. Same with `coin:xrp` at 10 coins. Turning one OFF at the cap is ok. Free account: POST `/api/telegram/link-code` gives 403 PRO_REQUIRED; a trial and a Pro account still get a code. Real code: the new `capRefusal` helper and the route's Pro check.

### Journal and tools
- **#2973** fix(journal): our own confirmation for deleting a trade or a hypothesis (142h, #2962)  
  Test: Journal, History, at 390, 768 and 1280, dark and light: - Log Trade opens the form; the tip closes and a "?" link brings it back. - A trade card matches the picture; Close Trade opens the exit price row; edit opens the edit form; delete asks first. - Empty (no trades), loading and "couldn't load" show their states; nothing is co...
- **#2974** feat(journal): Undo for the deletes that had no confirmation, for pictures (142h, #2962)  
  Test: Alerts at 390, 768 and 1280, dark and light: - Not connected: the red "Not connected" line and one solid Connect Telegram; the code flow still works. - Connected: green status, Send test alert, Disconnect. - Add a price alert (labels visible, price hint not cut off), see it listed, delete it: the Undo toast shows. - No panel is...
- **#2995** feat(calculator): maintenance margin starts as Bybit's first-tier rate, for pictures (142w, #2962) (merged into `release/payments-group`, reaches dev with its group)  
  Test: Needs `20261209k` on the dev project. 1. Calculator, coin BTC: the field fills with Bybit's first-tier rate (BTC is a fraction like 0.5), caption "Bybit, first tier"; change the coin: it follows. 2. Type a value: it stays, the caption goes. 3. Block the route (or a coin with no Bybit contract): 0.5 and no caption. What to assert: `tierMaintenancePct` for a fraction tier (0.005 with initial 0.01 and 100x gives 0.5), ...
- **#3035** fix(journal): a half-written evidence note is kept (merged into `release/rest-group`, reaches dev with its group)  
  Test: Open a hypothesis, type evidence and a source, go to another page and back: open and filled. Add it: nothing comes back on the next visit.
- **#3037** fix(journal): starred Playbook plays follow your account (merged into `release/rest-group`, reaches dev with its group)  
  Test: Needs `20261209p` and `20261210a` on DEV. 1. Signed out, star two plays; sign in: both there, and on a second browser. 2. Unstar on one, reload the other: gone. 3. A second browser with its own old stars: after sign-in both sets show. 4. Account B on the same browser sees none of A's. What to assert: signed out writes nothing to the database; the old browser key is removed after the move; before the migration is ...
- **#3041** fix(journal): Re-run Analysis runs the analysis (merged into `release/rest-group`, reaches dev with its group)  
  Test: With a result on screen press Re-run: one new request, old text visible meanwhile. Fail the request: old text still there with the error. What to assert: one press makes one AI request; no request while one is running.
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
- **#3248** fix(journal): thesis judged on real price data, bias sums added up by the server, unknown P&L never $0, tools reply in the page language  
  Test: Held rows not applied: the three sentences read English until PM applies `20261214zh`. - Thesis on BTC with an assumption "BTC holds above <a price below today's>" and one "funding stays positive": the first gets HOLDS with a figure, the second CANNOT TELL; the health score shows. All assumptions about funding or news: no score, "n/a" line, and an older score on the card is cleared. Symbol "FOO": 400, no charge. ...
- **#3259** fix(playbook): 26 plays that stated claims as fact now read as what some traders say, with the unmeasured named  
  Test: Held rows not applied: the translated text changes when PM applies `20261214zr`; the English fallback and the English default change with this PR. - /playbook in English: plays 1, 2, 5 and 16 read as above, with no "Some traders say:" doubled in front. - The dashboard play of the day: the same text. - A language with the rows applied (ko, zh, ru, ar): every changed play reads in that language; none falls back to ...
- **#3285** fix(playbook): the category buttons and the star say whether they are on  
  Test: Playbook page: with a screen reader or the accessibility tree, the active category reads as pressed and the others as not pressed; toggling a star flips its pressed state. Nothing changes visually.
- **#3295** fix(journal): a trade with an unexpected result no longer crashes the Journal (merged into `release/payments-group`, reaches dev with its group)  
  Test: Run the group's probe (`/journal`, account A) at this head: History lists the trades, no error screen, the console has no `reading 'replace'`. If it still crashes, the cause is elsewhere: send me the stack's file names (source maps) and the `result` values of account A's rows.
- **#3304** fix(research): no sign-in line for a signed-in visitor while the session loads  
  Test: Signed in as Pro on /research with the slow-network and CPU-throttled probe: at no moment does "Sign in to use the Research Hypothesis Tracker" appear. Signed out: it appears once the session read has finished. Page 9 picture of #3223 can be re-shot after this.
- **#3311** feat(research): the on-chain card says its figures are AI-estimated  
  Test: 1. Research, signed in with Pro, run the on-chain analysis: the line reads above the MVRV row. Picture owed: the card with the line, 390 and 1280. Languages other than English need the dev rows of `20261215l`.
- **#3327** fix(journal): the log form says what is wrong  
  Test: /journal, "+ Log Trade": save with a price missing, then with a stop above the entry on a long.

### Account, sign-in and billing
- **#2965** fix(upgrade): the page keeps checking for the payment itself, for pictures (142d, #2962)  
  Test: Needs `20261208m` on the dev project. 1. `/upgrade?purchase=whop`, signed in, not Pro: the waiting line above; the plan is asked for again every 6 s (network tab). 2. Make the account Pro while the page is open: it switches and moves on without a reload. 3. Leave it 12 minutes (or fake the timers): the late line shows and the as...
- **#2977** feat(settings): change the sign-in email inside the app, for pictures (142f, #2962) (merged into `release/payments-group`, reaches dev with its group)  
  Test: Needs `20261208z` on the dev project. 1. An email-and-link account: type a new address, send; the sent line; the mail arrives; opening it changes the address (prod asks both addresses; check what dev does and say). 2. Same address: the "already" line. Garbage: the invalid line. Google account: no control. Pictures: the control at 390 and 1280, light and dark, en and ru.
- **#2984** fix(settings): no browser alert box for notification permission, for pictures (142u, #2962)  
  Test: Needs `20261209d` on the dev project. 1. Block notifications for the site, press the Arena bell: the browser-specific steps appear at the bottom and go away after 12 s or with the close button; no browser box. 2. Settings > push toggle with notifications blocked: the same steps under the toggle. 3. A browser with no Notification support (stubbed): the "not supported" line, no browser box. Pictures: the line at 390 ...
- **#2992** feat(onboarding): the country starts as the browser's region, for pictures (142v, #2962) (merged into `release/payments-group`, reaches dev with its group)  
  Test: 1. Browser language en-GB: the country shows United Kingdom; de-DE: Germany; en (no region): empty as before; a region not in the list: empty. 2. Change it by hand: stays changed. Pictures: the first onboarding step with the preselected country, 390 and 1280, light and dark.
- **#3001** feat(email): the five emails in the account's own language (142aj part 2, #2962) (merged into `release/payments-group`, reaches dev with its group)  
  Test: Needs `20261209l` on the dev project (applied). 1. With an account whose language is ko, ru or zh, trigger each email (welcome on first sign-in, trial reminder run, ban in /ops, a `payment.failed` webhook) and read it in that language; 2. an English account and an account with no language: English; 3. the reason typed in /ops containing `<b>x</b>` shows as text, not bold. What to assert: ...
- **#3020** fix(settings): the Upgrade page stops selling once the account is Pro (merged into `release/payments-group`, reaches dev with its group)  
  Test: 1. Practice store: buy on /upgrade. When Pro switches on, the banner reads "You're on Pro. Thanks." with "Open the app"; there is no Upgrade or plan button anywhere on the page. 2. A Pro account on `/upgrade?purchase=whop`, `/upgrade?status=canceled` and `/upgrade?status=succeeded&payment=pay_x`: same Pro state, no buy buttons. 3. A Pro account on plain `/upgrade`: still goes to the Arena. 4. Free and trial ...
- **#3023** fix(settings): the unsubscribe page always offers the next step (merged into `release/payments-group`, reaches dev with its group)  
  Test: `/api/email/unsubscribe?f=x`: heading and a Settings link. With a valid-looking 64-character code, press more than 30 times in a minute: a page with the button, status 429. What to assert: POST bad code is 400 `text/html` with the Settings link; 429 and failed save carry the form (keeping `resubscribe=1` when that was the press).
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
- **#3069** feat(auth): the magic-link sent screen can send the link again (142qd6)  
  Test: 1. `/login`, send a magic link with a test address: on the "Check your inbox" screen, wait for the check, press Send again: a second link arrives; the button then reads "Link sent again..." and is disabled. 2. Press Change email, send again to another address: Send again is available again. 3. Block the check script: the stuck message shows on that screen too. 4. Pictures of the sent screen with the button, dark and ...
- **#3071** feat(auth): the reset-link sent screen can send again, change email, spam line (142ga)  
  Test: `/forgot-password`, send a link with a test address: the sent screen shows the spam line, Send again, Change email, Back to login. Send again sends a second mail and then reads "Link sent again..." Change email returns to the empty form. Dark and light, 390 and 1280. With the check script blocked the stuck message shows on that...
- **#3083** fix(email): subject lines are plain text, not HTML-escaped (142aj) (merged into `release/payments-group`, reaches dev with its group)  
  Test: Send each customer email to a test inbox (welcome, trial ending in 3 days and tomorrow, ban, payment failed, Pro waiting): the subject has no `&#39;` or `&amp;`, in English and in a Korean, Chinese, Russian and Arabic account. Bodies look as before.
- **#3095** fix(upgrade): a Pro account sees only the confirmation (page 3, #3020 follow-up)  
  Test: `/upgrade?purchase=whop` as a Pro account at 390 and 1280, light and dark: the confirmation and the button only. As a Free account the plans show.
- **#3132** fix(settings): new-user recording findings: trial day count, menu names, AI-off message  
  Test: New account: header "TRIAL, 14D" and banner "14 days left" (also with the PC clock set a minute behind). Side menu on a phone: group Reference, item Funding history. No AI key: briefing and chat show the unavailable line. Intended pins: `tabTitles2827` T1 (`NAV_FR_HISTORY2`) and T3 (the table regex has no digit, so it parses 30 rows, not 31). Assert: `trialDaysLeft` of 14 days + 5 s = 14, of 14 days - 1 min = 14, of ...
- **#3134** fix(auth): a security check that is asking for a tick is not called failed (B63)  
  Test: /login signed out on prod-like staging, magic-link and password tabs and /forgot-password: normal browser (no line); forced interactive challenge (Cloudflare's always-interactive test key, or a VPN): the box and "Tick the box to continue.", no red line, and after a tick the button enables; script blocked (content blocker): after 6 s the red line, Try again and the Google pointer. Intended pin: ...
- **#3145** feat(onboarding): the wizard keeps country, account size and trading style; three questions are gone  
  Test: Fresh account: step 1 (country, account size) then step 2 (style) then Launch Dashboard; progress reads 01 / 02; Back works; reload on step 2 comes back to step 2 with answers. Check the saved row has the six fields above and the three dropped ones null. Pins and specs to update (QA writes): `qa/e2e/onboarding.spec.ts` walks five steps and its `ANSWERS` list names `trading_experience`, `trading_challenge`, ...
- **#3175** fix(account): password change asks for the current password; sign-in addresses are cleaned; one sign-up confirmation  
  Test: - Settings, password: wrong current password: "That is not your current password", nothing changes. Right one: saved; another signed-in browser is signed out at its next request. Account without a password: leave the current field empty: works within 10 minutes of signing in, otherwise "Sign in again to continue" with a link back to Settings. - Reset link and Google return: after the page loads the address bar has ...
- **#3200** docs(settings): owner rule 33, every question to the owner goes through PM  
  Test: Read rule 33 in docs/OWNER-RULES.md and the new CLAUDE.md line. Docs only.
- **#3211** fix(onboarding): the setup step line and titles in plain sentence case (picture page 6)  
  Test: A new account's setup, 390 and 1280, light and dark: step 1 reads "Step 1 of 2" and "Set up your profile"; step 2 reads "Step 2 of 2" and "How do you mainly trade?"; no capitals, no colour on a word; the progress labels in the body face. After the held rows are applied: ko, zh, ru, ar. Pins and tools to re-anchor (QA writes): `q...
- **#3217** fix(settings,funding,markets): flat style, the small items (picture page 7)  
  Test: /settings (section titles without a rule, Sign out button, the test notification button in its sent, error and idle states), /funding (the signal chips, the chart header), /markets (the sort tabs), at 390 and 1280, light and dark. Pins green locally: contrast, funding, markets and settings tests.
- **#3218** fix(account): deleting the account asks for a recent sign-in (payments group) (merged into `release/payments-group`, reaches dev with its group)  
  Test: Signed in with a session older than 10 minutes: Delete my account, confirm: the dialog says to sign in again with a link; sign in again: back on Settings the dialog opens again and deleting works. A fresh sign-in deletes at once. Intended reds for QA to re-anchor (as on #3173): `accountRoutes2967` (15 cases): the stand-in token has no sign-in time claim, so the route falls back to Auth's last sign-in time; the ...
- **#3219** fix(account): changing the sign-in email asks for a recent sign-in (rest group) (merged into `release/rest-group`, reaches dev with its group)  
  Test: Settings, Change email, with a session older than 10 minutes: the form says to sign in again with a link; after signing in again the change goes through and says a link was sent to the new address. A new address that already has an account gets the same answer as any other. After a reload with a pending change the form says it is waiting. Intended reds for QA to re-anchor (as on #3174): pins that read the old ...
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
- **#3251** fix(settings): the zone is written once, a returning tab reads the account, a dropped key is said  
  Test: - Account with a stored zone; open it from a browser reporting another zone: the stored zone does not change. An account with no stored zone: the first open stores it. - Two tabs on Settings: change a toggle in tab A; switch to tab B (focus or visibility): B shows A's value within a moment (not more than once per 30 s); an edit typed in B and not yet saved is not overwritten by the read. - PATCH /api/settings with a ...
- **#3268** fix(account): small hardening of the email change, the data file and the report form (merged into `release/rest-group`, reaches dev with its group)  
  Test: On `qa` after the migration is applied: send 51 reports in a UTC day: 50 arrive by mail, the 51st only in the table (mailed = false). Email change: the link in the mail returns to the app's address whatever Origin is sent. Export: no `endpoint` in push rows, no provider id in the subscription row. Re-anchor: changeEmailRoute3219 E4 (the redirect origin now comes from NEXT_PUBLIC_APP_URL; set it in the test).
- **#3269** fix(account): small hardening of the data file and the deletion sweep (merged into `release/payments-group`, reaches dev with its group)  
  Test: Export: no `endpoint` in push rows, no `ls_*`/`whop_*` id in the subscription row. Delete: a test account with a journal note and a queued refund has no rows left in either table afterwards. Query for PM to run on DEV and PROD (read-only): `select table_name from information_schema.columns where table_schema='public' and column_name='user_id' order by 1;` Every result must be in the sweep, cascade with the account, ...
- **#3299** fix(auth): the welcome email goes to a confirmed address only  
  Test: Unit-level: with a stubbed Auth user lacking `email_confirmed_at`, the route answers `sent: false, outcome: unconfirmed` and does not call the sender or update `welcome_email_sent_at`; with it set, behaviour is unchanged (one email, claim set). No page change.
- **#3314** docs(settings): the Contact page description mentions the message form  
  Test: View-source on `/contact`: `<meta name="description">` reads "Contact LiquidityHQ for support, billing or feedback. Send a message from this page with your email for a reply, or write to the support address listed here."
- **#3319** feat(upgrade): a received payment is drawn as a receipt with a check  
  Test: `/upgrade` on return from a successful test payment: the receipt with a check above the line. Picture owed, next picture page. **Merge after #3229** (stacked on it).
- **#3338** fix(settings): a reload shows the saved value at once, not after a blank second  
  Test: Free fixture B: set Account size, reload `/settings`: the value is on the first screen, no blank. A signed-in account with nothing saved still shows empty boxes with examples. Sign in as the other fixture in the same browser: it does not show the first account's fields. **For the unit test (QA owns tests):** `settings-saves-one-at-a-time` C1 can read the field right after it appears.

### Pages and look
- **#2998** perf(layout): hold the space of the late blocks on /funding and /correlation, for pictures (#2902)  
  Test: Measure CLS on /funding and /correlation as in #115 (phone and laptop, three loads, median), before (production) and after (qa), plus pictures of the first screen at 390 and 1280, light and dark, with the data and with the feeds refused (the runner's case: the placeholder holds 10 s, then goes). What to assert: the page's first...
- **#3003** fix(chat): an unanswered question goes back into the box with a Try again, for pictures (142ar, #2962)  
  Test: 1. Block `/api/grok-chat` (or answer 500), ask a question: error, question back in the box, Try again; unblock and press it: answered, one copy in the thread. 2. Answer 429 RATE_LIMIT: question back, no Try again. 3. Start a new chat after an error: no Try again left over.
- **#3021** fix(dashboard): the site-wide error screen reloads and has a way home  
  Test: Force a render error on a page without its own error screen. Expect the new sentence; Try again reloads; the link opens the home page. Check ko/zh/ru by stored language, dark background, 390 wide. **Test re-pin needed (E1 in `__tests__/localizedStrings2738.test.mts`, red until then):** the entry keys are now `again,body,home,tit...
- **#3024** fix(dashboard): the offline screen comes back by itself  
  Test: On a deployed site, load once so the service worker installs. Go offline, open `/alerts`: offline screen. Reconnect: `/alerts` loads untouched. Also: the button reloads the same address. 6. At 390, go offline on the dashboard, tap Markets: within about 2 s the offline screen; reconnect and Markets loads. At 1280 a page that open...
- **#3032** fix(dashboard): coin search finds names, not only tickers (merged into `release/rest-group`, reaches dev with its group)  
  Test: On Markets, Funding and Scanner: "bitcoin" shows BTC and BCH; "ether" shows ETH and ETC; "gold" shows XAU; "btc" works as before; "zzz" shows the no-match line. What to assert: every id in `COINS` is found by its own id; an empty search matches all.
- **#3034** fix(dashboard): Markets keeps your search, sort and page (merged into `release/rest-group`, reaches dev with its group)  
  Test: Sort by Change, go to page 2, open a coin, Back: same sort and page. Type a search: page one. New tab: default view.
- **#3040** fix(dashboard): calculators keep what you typed when you switch tabs (merged into `release/rest-group`, reaches dev with its group)  
  Test: Type in each calculator, move between tabs: values stay. Pick another coin: the price fields refill as before. A calculator never opened is not on the page.
- **#3042** fix(dashboard): edit the watchlist where it shows  
  Test: Pick and unpick coins on the dashboard: order updates at once, survives reload, matches Settings. Signed out: no picker. 390 and 1280, dark and light.
- **#3044** fix(dashboard): the funding calculator uses the picked coin's rate (merged into `release/rest-group`, reaches dev with its group)  
  Test: Pick BTC, open Funding: rate matches the Funding page. Type another value, wait for a price update: it stays. "Any" coin: 0.01 as before.
- **#3047** fix(dashboard): calculators say when the values cannot be used (merged into `release/rest-group`, reaches dev with its group)  
  Test: Position Size with stop = entry; PnL with margin 0; Liquidation with a negative entry; then clear a box: the "Enter ..." line returns.
- **#3053** fix(changelog): same-day releases are told apart, and the page says its notes are English (merged into `release/payments-group`, reaches dev with its group)  
  Test: `/changelog`: same-day entries numbered, single-day entries unchanged. `/changelog` in ko, zh, ru: the English note.
- **#3054** fix(landing): risk notices in the page's language; the Telegram card opens Alerts  
  Test: `/`, `/ko`, `/zh`, `/ru` at 390 and 1280: footer notices; the second feature card's link.
- **#3061** fix(dashboard): disabled buttons change colour as well as fading  
  Test: Pictures of: /login with both buttons disabled; the chat panel with a question pending; the briefing while generating; Alerts with no Telegram link yet. Dark and light, 390 and 1280. Tab through `/` and photograph the focus on the hero button, the nav buttons and a footer link.
- **#3073** fix(data): Live tracking, Economic calendar and Correlation say they could not load and offer Try again (142ge, 142gf, 142gg)  
  Test: Block the request for each page (live-tracking table read, `/api/econ-calendar`, the Bybit klines): the sentence and Try again show; unblock and press Try again: the data loads and the notice goes. Dark and light, 390 and 1280. With data loading normally nothing changes.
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
- **#3104** fix(copy): bounty copy fixes B1, B4-B7, B11-B14, B18, B21, B22  
  Test: Each page in all five languages: /scanner, /about, /funding, /faq, /help, /status, /changelog, /terms, /privacy, /refund, /disclaimer, /security, /accessibility, /learn, and the landing page footer and hero. The new wording shows, no eyebrow above a page title, no full stop at the end of a title, no "0" or "Professional-grade" left. Pins that go red on purpose (QA to re-anchor): `glossaryLabels2927` second test ...
- **#3107** fix(markets): no zero counts before data arrives, Markets and News (bounty B15, B16)  
  Test: /markets and /news with the network throttled (or the first paint): no "0" counts before data; after load the numbers appear; with the price feed down the counts stay hidden as before. Assert: Markets count text is "…" while no coin has a price; News count span absent while `alertsLoaded` is false and `alerts` is empty.
- **#3108** fix(landing): the first How it works step is something a free account can do (bounty B2)  
  Test: The landing How it works section in each language: the order, the Pro note. Pictures wanted: landing page at 390 / 768 / 1280, light and dark, English and one other language.
- **#3109** fix(landing): the hero stats row says real facts (bounty B8)  
  Test: The landing hero in each language: three stats, each a real figure with its label. Pictures wanted: landing page at 390 / 768 / 1280, light and dark, English and one other language.
- **#3110** fix(landing): the Whale Tracker card says what it does and opens where it lives (bounty B10)  
  Test: The landing Whale Tracker card: the new text; Open lands on the Liquidation Map with the whale trades feed. Pictures wanted: landing page at 390 / 768 / 1280, light and dark, English and one other language.
- **#3112** fix(markets): one heading, no Back button (bounty B19)  
  Test: /markets at 390 / 768 / 1280, light and dark: one title, no Back button, the header row still holds the title on the left and the counts on the right; a screen reader finds one h1.
- **#3114** fix(api): the evidence route answers a failed lookup with its standard error  
  Test: With a signed-in test account: POST /api/hypotheses/not-an-id/evidence with a short JSON body. The answer is a generic error with no database wording; a real hypothesis id still attaches evidence as before.
- **#3125** fix(legal): Refund Policy matches the Terms, one provider list, real dates, skip link, changelog (B33-B36, B45)  
  Test: /refund and /terms side by side in each language: same cases. /disclaimer, /terms, /about: the provider sentence points to Privacy. Tab from the top of any page (landing, Dashboard, Arena, a legal page): "Skip to content" appears first, Enter moves focus to the page body, and the next Tab is the first control in it. The auth pages (login and the like) have no skip link: they have no navigation to skip. Pins that may ...
- **#3131** fix(liq-map): stored liquidation prices are per-token; buckets never mix units (#1651)  
  Test: After the migration is applied on dev: PEPE, SATS, TAG, TOSHI, TURBO on the Arena chart (liquidation layer, 1d and above) and /liq show the same per-token prices from both venues; BTC unchanged. Intended pins to re-anchor (QA writes): `liqPerTokenUnits2718` U5 (the stored row is converted through `storedPerToken`, not the inline factor), `liqServerCollection` P1 (rows carry `per_token: true`) and S2 (the select ...
- **#3140** fix(correlation): the macro tile is S&P 500, and the USD/JPY tile says its level once (B59, B61)  
  Test: /correlation macro strip at 390 and 1280, light and dark: tiles DXY, S&P 500, Gold, USD/JPY. USD/JPY shows the level, then one colored line ("USD/JPY below 158", "above 158", or "at or above 160"). No pins expected.
- **#3141** fix(funding): the regime overview states facts instead of naming a trade (B57)  
  Test: /funding signed in, regime overview at 390 and 1280: the chips ("Longs paying: N", "Shorts paying: N", "Funding beyond ±0.03%: N"), each row's badges and the footnote under the list. No pins expected.
- **#3142** fix(news): the header count says what it counts (B58)  
  Test: /news at 390 and 1280: the header line ends "Stories loaded: N". No pins expected.
- **#3143** fix(research): the cycle panel says its range is a pattern from three cycles (B64)  
  Test: /research cycle day counter today (the count is past 560 so the zone reads "After the range of past peaks"): grey dot and bar, no red, the history line, the stat "Days past the range". No pins expected.
- **#3144** fix(econ-calendar): the column heads no longer collide at 390 (B61)  
  Test: /econ-calendar signed in or out at 390, 360, 320 and 1280, light and dark, in en and ru: the header row (no overlap, none clipped), rows still aligned under it. No pins expected.
- **#3147** fix(layout): the backup price feed is a plain note at the foot of the page (B50)  
  Test: Pictures: with Binance blocked (the US runner, or the harness stub that sets the backup feed): a page at 390 and 1280, light and dark: no pill at the top, the note above the footer. With prices failing (Delayed): the amber chip at the top reads "Delayed as of HH:MM". Intended pin: `feedStatus2821` F4 "the chip" matches the old m...
- **#3148** fix(markets): a short signal word is not split mid-word on a phone (B51, first half)  
  Test: /markets at 390 and 360 in en, ru and ko: a row with no signal ("No signal" in two lines, no hyphen), a long signal ("Funding +0.05%: longs paying"), a long Russian signal (hyphenated at a syllable, no overflow past the cell). Picture the rows that showed the strikethrough with the browser's element picker (computed `text-decora...
- **#3149** fix(layout): static page titles scale down on a phone (B66)  
  Test: Each of the ten pages at 390, 768 and 1280, light and dark, in en and ru (long titles): the title at about 28 px on the phone, one or two lines, nothing clipped; unchanged on desktop. No pins expected (nothing tests the inline size).
- **#3152** fix(macro-alert): sends are batched and timed, and who was sent what is kept in the database (D7)  
  Test: With a macro event 55-85 minutes out and several stub chats: all sent once; one chat failing: the others are not resent by the next run and the failed one is retried; a second run right after sends nothing; clearing process memory between runs (a restart) does not resend; the record row `macro_alert_sent` shows the event with its chats. With 400 stub chats at 150 ms each: the response comes back by about 20 s with a ...
- **#3154** fix(cron): the cron hunt: D11 time budgets, D9 outcomes at the target time, D8 signal catch-up  
  Test: See the pull request.
- **#3176** chore(db): a one-way record of addresses for the sign-up check (held migration)  
  Test: After PM applies it: suspend a test account on the ops page: one row appears; lift it: the row goes. Sign up with that address, its `+tag` form and (Gmail) the dotted form: the neutral signups-closed line. A different address signs up as before.
- **#3189** NEXT BATCH, not in this release: zone name beside an event, Day tile says UTC, journal date, summary on the missing hour (#1651)  
  Test: 1. /econ-calendar and the dashboard widget, viewer zone Europe/London on 2027-01-05: GDP on 2027-03-31 reads "13:30 BST" (it was "13:30 GMT"). New York viewer on 2026-12-10: an event on 2027-03-16 reads EDT. 2. Dashboard Market read, the Day tile: "Wednesday (UTC)", in each language the weekday translated. Manila at Thu 06:00 reads Wednesday (UTC). 3. Journal, new thesis at 20:00 New York time on 2026-12-09: dated ...
- **#3191** NEXT BATCH, not in this release: trade close time, bias and streaks use it, small-sample and unknown-is-not-zero (#1651)  
  Test: 1. Close an open trade: the row has `closed_at` (dev needs `20261214a` applied first; without it the close still works). Edit an open trade to WIN in the history: `closed_at` is set; edit it back to OPEN: cleared. 2. Journal, Stats tab with an older trade (no `closed_at`): the note "Trades closed before close times were kept: N. They are ordered by when they were opened." shows; the streak tooltip says close order. ...
- **#3192** fix(copy): alert timeframes, strategy line, news cooldown and scanner step match the code (#1185)  
  Test: 1. /faq and /help: the two alert answers say "1 minute to 1 day"; in ko, zh, ru, ar the same. 2. /upgrade (signed in, Pro card) and the landing page pricing card (/, /ko, /zh, /ru, /ar): the strategy line has no "every coin" and carries the parenthesis; each line is under 15 words in English. 3. /alerts, the News alert row: both texts state 15 minutes and 5 minutes in New York hours. 4. Landing "How it works" step 2 ...
- **#3194** NEXT BATCH, not in this release: Help describes the AI read, Playbook subtitle, language answer (#1185)  
  Test: /help (Arena and language answers) and /playbook (subtitle) in en, ko, zh, ru, ar. No existing test goes red locally across the 9 that touch these keys.
- **#3195** fix(copy): glossary and playbook no longer state forecasts or invented numbers as fact (#1185)  
  Test: /learn: the six entries above in en (and ko, zh, ru, ar); the term list shows "Market Read score" where the Raid Probability Meter was (its link slug is unchanged). /playbook: the ten plays read as hedged descriptions. No existing test goes red locally across the 15 that touch the glossary and playbook.
- **#3196** NEXT BATCH, not in this release: 'Some traders say:' framing for the plays and eleven glossary rewrites (#1185)  
  Test: /playbook and the dashboard play of the day, in en, ko, zh, ru, ar: a framed play reads "Some traders say: <the claim>" (for example play 1 and play 31); a hedged play (3, 10, 4) has no framing line; the folklore note stays under the page title. /learn: the eleven definitions in all five languages. Assert: `framedPlayText(n, text, framing)` adds the framing for exactly the plays outside `UNFRAMED_PLAYS`. No existing ...
- **#3206** fix(api): refund error lines no longer name the account  
  Test: Nothing to click. What to assert: no `console.*` call under `app/` or `lib/` interpolates a user id or account id; the two refund lines still say which refund and which column.
- **#3209** feat(seo): the Arena gets the explainer and FAQ (picture page 6)  
  Test: /arena signed out and signed in, under the chart: the heading "How to read the Arena", two paragraphs, "Frequently asked questions" with four items; 390 and 1280, light and dark. View source (or fetch with a crawler user agent): the text and one `application/ld+json` FAQPage with four questions equal to the visible English. Swit...
- **#3210** feat(seo): the Correlation Heatmap gets the explainer and FAQ (picture page 6)  
  Test: /correlation, under the page: the heading "How to read the Correlation Heatmap", two paragraphs, "Frequently asked questions" with four items; 390 and 1280, light and dark. View source (or fetch with a crawler user agent): the text and one `application/ld+json` FAQPage with four questions equal to the visible English. Switch to...
- **#3212** fix(nav): the app bar's page title and wordmark in normal spacing (picture page 6)  
  Test: Any app page signed in, 390: the bar reads the page name in normal spacing (Journal, Settings, Alerts, Arena), long names still end in an ellipsis. 768 to 1279 and 1280: the bar shows the mark and "LiquidityHQ"; check the 768-1279 band in ru and ko for the six items still fitting (the wordmark is now narrower, so there is more r...
- **#3214** fix(news): flat style on the News page (picture page 7)  
  Test: /news signed in and out, 390 and 1280, light and dark: tabs square with a count in the red token colour, cards flat with a hairline border, chips square, no lift on hover; the feed, tabs, Ask and Open behave as before. Pins run green locally: contrastSmallText2652, newsTextHero2656, newsSentimentAndCoinTags, newsEventsA11yAndLay...
- **#3220** fix(report-problem): mark a signed-out reply address as unverified (rest group) (merged into `release/rest-group`, reaches dev with its group)  
  Test: Send a report signed out with a contact address: the subject and the details carry the mark. Send one signed in, and one signed out with no address: no mark.
- **#3221** fix(db): the suspended-address sign-up refusal matches the paused one (held 20261213h)  
  Test: Read the migration: both refusals build the same message and code. After PM applies it on dev: sign up with a suspended account's address and with sign-ups paused: identical answers. QA pins that read the old text, if any: none found.
- **#3222** fix(briefing,liq,correlation): flat style (picture page 7)  
  Test: /briefing (Yen block, news by source), /liq (long and short bars, the magnet row, the current price line), /correlation (macro strip, matrix) at 390 and 1280, light and dark. Everything behaves as before. Contrast, liq, briefing and correlation pins green locally.
- **#3238** fix(i18n): the listed times follow the page language  
  Test: Set the page language to ko, zh or ru in an English browser and open Alerts (mute a type), Status, the AI chat (send a message), the on-chain card, the whale feed, the landing page (/ko /zh /ru) and the Arena history after an analysis: each time reads in that language's form. English page: unchanged. Assert: no `toLocaleTimeString([]` or no-argument call remains in those files.
- **#3242** fix(funding): every funding rate per 8 hours by the contract interval, one shared helper  
  Test: - `/api/funding`: bonk's `bybit` is about twice the old value (raw x 2 for a 4 h contract); gmt's `binance` equals about twice the raw Binance rate and now agrees with `bybit`; btc, eth unchanged. - Arena cross-exchange line for BONK reads the 8-hour figure. - With Binance's fundingInfo blocked (stub) and nothing cached: `/api/funding` has `binance: null` for every coin and Bybit unchanged; the alert job's GMT and ...
- **#3243** fix(market): unknown stays unknown, OI fallback on the contract quote, one compact-dollar formatter  
  Test: - Stub a Bybit ticker row with no `price24hPcnt`, `highPrice24h`, `lowPrice24h` or `turnover24h` for a Bybit-only coin: its change, high, low and volume stay unknown (no 0.00%, no "$0" low, no $0 volume); the same row with values fills them. - Stub a `1000PEPEUSDT` row with no `openInterestValue`, `openInterest` 1,000,000 and `lastPrice` 0.0100: OI is 10,000 (quantity x 0.0100), not 10 (x 0.00001). - ...
- **#3246** DRAFT B (held for the owner's decision): liquidation ladder as plain leverage levels (stacked on #3245)  
  Test: Runner build of this branch, /liq on BTC and a 1000-prefixed coin: three-column ladder, no amounts, no bars, no marker, assumption line under the card; the 12h to 1w buttons still choose the range; /arena 4h: no "Estimated" lines, realized lines as before. Expected pin changes if the owner chooses B: `liqLayers3105` P3 (estimated levels), `liqUnknownPositioning` S1 (the component no longer passes the ratios to the ...
- **#3247** DRAFT 3 (held for the owner's picture): liquidation range buttons, window, floor and read time (stacked on #3245)  
  Test: Runner build of this branch: /liq: five buttons with the plus-minus percent labels, same ranges as before; the panel line; after a few seconds the read time appears. /arena 15m: tooltip "last 24 hours"; 4h: "last 3 days"; 1w: "last 7 days" and a read time. Expected pin changes: any pin reading the range button labels `LIQ_RANGE_LABEL_*` on /liq.
- **#3249** fix(research): hypotheses and SMC refund incomplete answers, SMC on closed candles with a price check, reply language, macro tooltip (stacked on #3248)  
  Test: Held row not applied: the macro tooltip reads the old English text until PM applies `20261214zi`. - Hypothesis analyze with xAI stubbed empty or cut off: 502 `AI_INCOMPLETE`, `refunded` true, the hypothesis row unchanged and the use back; non-2xx: 502 "AI service error", no provider text; a failing update: 200 with `saved: false`. - SMC with a stub whose last kline closes in the future: the prompt lists 20 closed ...
- **#3250** fix(news): Breaking needs a market headline under an hour old, ages tick, the AI ask says what it is about, partial outages are said, no prefix dedup  
  Test: Held rows not applied: the new sentences read English until PM applies `20261214zj`. - Two feed items "Bitcoin ETF sees $120M in net inflows on Monday ..." and "... on Tuesday ...": both reach the ingest. - A red headline with a market word (e.g. "Exchange hack ...") 20 minutes old: Breaking tab and badge; 90 minutes old: not in the Breaking tab, badge "News" (or its geo tag). A red headline with no market word ...
- **#3252** DRAFT S1 (picture page 8): defaults never shown as the customer's own (stacked on #3228)  
  Test: Runner build, picture page 8 shots at 390 and 1280: - New account (no saved settings): account size and risk are empty with "e.g. 1000" and "e.g. 1.5", no "At risk" line, no risk preset marked; the position sizer opens empty. - Type 5000 and 1: they save, the line reads "$50.00", the sizer seeds 5000 and 1 next time. - An accoun...
- **#3254** fix(markets): the grade says Partial read when an input was not read; multi-timeframe legend speaks only of RSI; scanner legend says volume is a bonus  
  Test: Held rows not applied: English until PM applies `20261214zm`. - A coin with price, funding and long/short but no `rsi14`: the Markets grade cell, dashboard badge and Arena chip show a dash, not an F; hovering or the screen reader says "Partial read"; sorting by grade puts it last either way. - A coin whose three raw readings are all present and whose score is 10 reads its letter (D or F) as before, not partial. - A ...
- **#3256** fix(dashboard): the Market Read is a conditions score, every factor says its share, Smart money scales, the contrarian flag uses the shared bands  
  Test: Held rows not applied: English until PM applies `20261214zo`. - Dashboard Market Read: verdict and sub-line as above; under the score "Conditions score"; the factor row shows Session, Day, Fear & Greed, Funding, Smart money, each with its points or "n of 6 read". - At the same inputs the score and band are exactly what they were (70+ good, 45 to 69 mid, below 45 weak). - Smart money with two readings that total +2 ...
- **#3257** fix(dashboard): pulse chips carry window and age, the OI card says when it has not measured, VWAP and Coinbase premium and Perps vs Spot describe the figure not a cause  
  Test: Held rows not applied: English until PM applies `20261214zp`. - BTC.D, ALT and (after visiting /research once) VOL chips show a window and an age. - Open a coin whose 60-minute baseline is missing: the OI card reads Measuring; once a baseline exists and the move is small it reads Flat. - VWAP card tip names 25 hours; the signal has no "bullish/bearish". - Coinbase premium at +0.12%: "Coinbase well above Binance". - ...
- **#3258** fix(briefing): no key levels in the hint, macro figures carry date and age, Yen Watch shows rate age and source only, the AI is given the lists the page shows  
  Test: Held rows not applied: English until PM applies `20261214zq`. - Briefing hint: no "key levels". - Macro Pulse: Fear & Greed has a "Daily value, <date>" line; BTC Dom a "CoinMarketCap, <age>" line. - Yen Watch: the rate in one colour, an age line and a source line; no bar, no label chip. - Switch the page to Korean or Russian: the header date and time follow the language. - Generate: the request body's context ...
- **#3260** fix(copy): sentences the batch makes false or stale are rewritten (alerts, Learn, funding per 8 hours, data sources, VWAP, whale coins)  
  Test: Held rows not applied: the translated text changes when PM applies `20261214zt`; English changes with this PR. - /alerts: the squeeze and distribution rows read as above. - /learn: the Distribution, Conditions score, VWAP, Funding rate and Smart money entries read as above. - /funding, /markets (SEO text), /faq (data sources), /about (three source rows), the dashboard funding tooltip, the landing Whale Tracker row. ...
- **#3263** fix(data-pages): Funding, Correlation, Economic calendar, Calculators and Journal say what they measure (path 17)  
  Test: On `qa`: /funding, count "Shorts paying over 0.005%" equals rows below -0.005%; Extreme badges sit only on heavy-band rows; a +0.03% row's number is orange. /journal Stats with an unsized trade: note on the curve and the per-coin list. /econ-calendar: schedule line. /calc Funding cost with 12 h: 1 payment; Risk/reward untouched: "assumed". /correlation: panel says N of M loaded, then average with age and ...
- **#3265** fix(plans): the trial, signed-out and limit copy says what the server does (path 18)  
  Test: On `qa`: /faq and /help open the trial, Free vs Pro, alert cap and AI limit answers and read the numbers (5/3/5/3/2 Free, 30/10/50/10/4 Pro, trial tools 8, Pro 25); a signed-out Arena on a coin outside BTC shows the BTC-only line; signed-out /alerts price section shows the Pro-and-trial line. QA to re-anchor: signedOutLock2826 (new key `ARENA_SIGNED_OUT_LOCK_LINE2` with placeholders; `signalLockCopy().text` is ...
- **#3267** feat(research): three AI tools from the blocked Backtest page live on Research (B41, owner option B)  
  Test: Pictures wanted: /research at 390 and 1280, light and dark: a Pro account (four cards, one result open), a free account (the single Pro row), a failed run (block the route) showing Try again. Run each tool once on a Pro account; the tool pool counts them as before. Reload mid-result: prompt and result are still there (same tab).
- **#3271** Server checks  
  Test: CI build green. The node tests that load these helpers need the test hook to resolve `server-only` to an empty module (QA tooling, asked); run them after that lands.
- **#3274** fix(chat): the Ask AI circle steps aside from any field it touches (merged into `release/payments-group`, reaches dev with its group)  
  Test: Runner build of this branch, /alerts and /settings at 390: scroll until a full-width select or input is under the circle: it fades; scroll on, it returns. Re-shoot #2981 and #2984's shots with this branch merged in.
- **#3275** fix(liquidations): the one-hour bias line states what happened  
  Test: /liq, the feed card under the stats: with longs above 1.2x shorts the first line; shorts above 1.2x longs the second; otherwise the third. Dark and light, 390 and 1280. Rides the batch, no hotfix.
- **#3279** fix(funding): FET, BONK and PEPE show their funding rate  
  Test: `/api/funding`: FET has a bybit rate, BONK and PEPE have a binance rate, every other coin unchanged. Funding page shows them instead of a dash. Tests `fundingIntervalScaling`, `payloadTrim`, `lastGood2817`, `cacheTtlsConfigFredFunding` pass locally with `--import ./qa/alias-register.mjs`.
- **#3280** chore(coins): regenerate the coin universe (698 to 716 rows)  
  Test: - `node scripts/generate-coins.mjs --check`: up to date, 716 instruments. - Pin a few: one added row (ibit), one dropped (towns), fet's Bybit symbol, cyph Binance-only, one precision step each way (alice 5>4, bill 5>6). - Red until QA updates the pins in `tradfiUniverse.test.mts`: U1 (716 rows), U4 (kind counts: stock 182, etf 51, commodity 8, fx 1, preipo 3, asset 10), H1 (expects `anthropic` shown, an owner ...
- **#3286** chore(db): record the function settings both projects already carry  
  Test: Nothing visible. On a scratch database: run the DEV block, then `select proname, proconfig from pg_proc ...` and compare with the list above. Applying it on the live databases is a no-op. STRUCTURAL: it goes on the PROD apply list (#3208), held, PM applies.
- **#3287** fix(setup): the Setup chip steps aside from any form field it touches  
  Test: At 390, Journal: the chip over the Position Size box fades and cannot catch a tap; scroll so it no longer touches a field and it comes back. /upgrade the same with the plan list. At 1280 nothing changes.
- **#3288** fix(landing): Sign In and Get Started have 44 px tap areas  
  Test: Landing at 390 and 1280: the header looks exactly as before; tapping 4 px above or below Sign In and Get Started still opens /login and /login?signup=1; the language switcher beside them is still reachable (the layers do not overlap it).
- **#3289** style(liq): the Live Liquidations title has no lightning bolt  
  Test: `/liq` at 390 and 1280, dark and light: the "Live Liquidations" title has no icon before it; both status dots still show.
- **#3291** fix(copy): the landing whale row names no dollar figure  
  Test: Landing Whale Tracker card in en, ko, zh, ru, ar: no dollar amount; 47 coins; Telegram on 48. Test pin: `copyMatchesProduct3260` C4 on dev pins the old English row; use the same needle QA put on #3110 (463582be1).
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
- **#3306** fix(ui): a reading that has not arrived shows a gap, not a figure; the Funding chart range is the data's own  
  Test: Whale Trades with no trades: one muted line "Waiting for trades over $50K", no tall empty box. /funding 7D chart on BTC, ETH, SOL at 320, 390 and 1280: the highest point is within about 8% of the plot's top (range = data min/max plus 10%), 0% line only when inside the range, axis words readable; Market lean "No data" in grey. Needs `20261215t`.
- **#3308** fix(dashboard): coins without a live feed refresh their price every minute  
  Test: 1. Open the dashboard or Arena on **SPX**, note the header price, wait 3 minutes without reloading: it changes and is close to the chart's last price. 2. Same for **PEPE** (price stays a per-token figure, not 1000x) and **XAU**. 3. **BTC** still ticks every second or so and never jumps back. Assertion for the tests (QA): in `fet...
- **#3309** fix(liquidation-map): the cluster table says when the 24 h history is incomplete  
  Test: 1. Liquidation map, BTC, with the history read stubbed as partial (the same stub that shows the line in the Live Liquidations panel): the table header reads "Last 24h · from $10K · Binance + Bybit, ..., 24 h history incomplete". 2. With a full history: the header is unchanged. Picture owed: the header with the line, 390 and 1280. Assertion for the tests (QA): `RealClusters` with `partial` renders ...
- **#3312** style(liq): the long and short readings look the same  
  Test: 1. Liquidation map, Live Liquidations, a window where longs were liquidated more: the line has no icon. When shorts lead: unchanged. Picture owed: before and after, 390 and 1280. **Red pin until QA re-anchors it:** `__tests__/liqFeedPlainReading3275.test.mts` lines 21 and 24 require `<Warn />` on the longs line. New assertion: the `longDom` span renders `t('LIQ_FEED_BIAS_LONG_DOM2')` with `color: 'var(--red)'` and ...
- **#3313** chore(api): remove the analytics event nothing calls  
  Test: Nothing on screen. Typecheck and the automatic check are the test.
- **#3315** fix(i18n): plain wording on the Upgrade heading and the landing features heading  
  Test: 1. `/upgrade` signed out and on Free: heading "Get Pro" and the subtitle above. 2. Landing, the features section: "What you get". Repeat both in ko, zh, ru, ar. Pictures owed: both, 390 and 1280. `/upgrade` in a language other than English needs the dev rows of `20261215m`. `qa/fixtures/proxy/labels.json` still carries the two old keys (harmless; yours if you want them updated).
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
- **#3335** fix(liq): the options note has the panel's side padding  
  Test: /liq at 390 and 1280, light and dark: the line "Where big BTC options positions sit..." is inset like the rows below. Held for QA's re-shoot with the final page.
- **#3336** feat(markets): a quiet line under the Scanner and Markets titles says how old the figures are  
  Test: /scanner and /markets at 390 and 1280, light and dark, English and one other language: the line sits under the title and counts up. In a test build set `window.__LHQ_QA_FORCE_FEED_STATE__ = 'delayed'` before load: it reads "Delayed, as of ...". Pictures for the owner's last page. **For the unit test (QA owns tests):** `ageWords`: 0 to 59 s gives seconds; 60 s to 59 min gives whole minutes; an hour or more gives ...
- **#3337** fix(copy): the yearly plan button says Pro yearly  
  Test: /upgrade with the yearly checkout link set: the button reads "Pro yearly" (price badge unchanged). Other languages unchanged.
- **#3339** fix(chat): a question sent before the chat panel listens is held, not lost  
  Test: Slow the chat's mount (a throttled CPU, or dispatch `grok-chat` with a prompt before the panel exists): once the panel is up the box holds the question and nothing was sent. **For the unit test (QA owns tests):** the module-level listener exists before the component's, the handler sets `waitingOpen = null`, the effect takes a waiting request under 10 s old, and an older one is dropped.

