/* THE PRODUCTION GUARD (#1364, tracker #1259).
 *
 * The failure this exists to prevent, named by the project manager: someone points
 * the mutating suite at production because it seemed like the obvious next step. A
 * list in a comment is a rule nobody enforces, so this is enforced twice:
 *
 *   1. playwright.config.ts refuses to LOAD when E2E_BASE_URL is the production host
 *      unless E2E_ALLOW_PRODUCTION=1 is set, and refuses outright if billed AI calls
 *      are also enabled.
 *   2. Once allowed, `testMatch` is the allowlist below, so any other spec - named on
 *      the command line or not - is "No tests found", not "ran".
 *
 * And the allowlist cannot rot: __tests__/prodReadonlyGuard.test.mts fails if an
 * allowlisted spec now contains a write verb, a dev-only seam or a billed-AI gate, and
 * fails if any spec file in qa/e2e/ is in NEITHER list, so a new spec has to be
 * classified by whoever adds it.
 *
 * WHAT "READ-ONLY" MEANS HERE. The specs on the allowlist write nothing ON PURPOSE.
 * A signed-in visit still makes the APP write to that account's own rows (TimezoneSync
 * PATCHes `timezone`; the alerts page seeds default mutes on a first visit). The owner
 * approved a dedicated read-only production test account, and those writes touch only
 * it. Recorded on #1259.
 *
 * WHAT IT DOES NOT DO: it does not make the account exist (the owner creates it), and it
 * does not run anything. Classification is by test code, not by proof: each spec still
 * needs one read-through when the account exists.
 *
 * Standalone on purpose - no imports - so both Playwright's config loader and
 * `node --test` can load it. */

/* ⚠️ THE RENDER HOSTNAME WAS WRONG IN BOTH DIRECTIONS, measured 2026-10-29.
 *
 * This list carried `liquidity-hq-prod.onrender.com`, named after the Render SERVICE. That
 * host does not exist - it answers `Not Found`. The host that actually serves production
 * direct from Render, bypassing Cloudflare, is `liquidity-hq.onrender.com`, and it was
 * ABSENT. Measured, not inferred:
 *
 *   liquidity-hq.onrender.com        {"commit":"7f44439","branch":"main","appEnv":"prod"}
 *   liquidity-hq-prod.onrender.com   Not Found
 *   liquidity-hq.com                 {"commit":"7f44439","branch":"main","appEnv":"prod"}
 *
 * WHY IT MATTERED MORE THAN A TYPO. `isProductionTarget` returning false does not merely
 * skip a warning - it means `PROD_READONLY_TEST_MATCH` is never applied, so the FULL suite
 * runs, including every spec in PROD_EXCLUDED that writes on purpose. A dispatch of the e2e
 * workflow with `base_url=https://liquidity-hq.onrender.com` would have pointed the mutating
 * suite at production with this guard silent, against a database that has no backups.
 *
 * Surfaced by an automated review of the `base_url` input added in #1802, which is what made
 * that URL reachable from a dispatch in the first place.
 *
 * The dead entry is KEPT rather than deleted: it costs nothing, and if that service name is
 * ever created it should already be covered. A host in this list that does not resolve is
 * harmless; one that resolves and is missing is the bug above. */
export const PRODUCTION_HOSTS = [
  'liquidity-hq.com',
  'www.liquidity-hq.com',
  'liquidity-hq.onrender.com',
  'liquidity-hq-prod.onrender.com',
];

/** True when `baseUrl` addresses production. Unparseable input is treated as NOT
 *  production only if it is empty; a non-empty URL that cannot be parsed is refused
 *  as if it were, because guessing "safe" on garbage is the wrong direction. */
export function isProductionTarget(baseUrl: string | undefined): boolean {
  if (!baseUrl) return false;
  let host: string;
  try {
    host = new URL(baseUrl).hostname.toLowerCase();
  } catch {
    return true;
  }
  return PRODUCTION_HOSTS.includes(host) || host.endsWith('.liquidity-hq.com');
}

/** Throws unless a production run has been asked for explicitly. */
export function assertProductionRunAllowed(env: Record<string, string | undefined>): void {
  if (env.E2E_ALLOW_PRODUCTION !== '1') {
    throw new Error(
      'REFUSING TO LOAD: E2E_BASE_URL is the production host (' + (env.E2E_BASE_URL ?? '?') + ') and ' +
      'E2E_ALLOW_PRODUCTION=1 is not set. Only the read-only allowlist in qa/prod-readonly.ts may run ' +
      'against production, and only on purpose. See #1259 / #1364.',
    );
  }
  if (env.E2E_ALLOW_BILLED_CALLS === '1') {
    throw new Error(
      'REFUSING TO LOAD: E2E_ALLOW_BILLED_CALLS=1 with a production target. Billed AI calls never run against production.',
    );
  }
}

export type Needs = 'none' | 'pro' | 'free';

/** Specs that may run against production. `needs` is the account tier the spec signs in as
 *  (fixture A is Pro, B is free); 'none' is anonymous. */
export const PROD_READONLY_SPECS: ReadonlyArray<{ spec: string; needs: Needs; note?: string }> = [
  { spec: 'arena-chart-parity-41', needs: 'none', note: 'candle GETs only: browser chart data against server chart data' },
  { spec: 'econ-calendar-35', needs: 'none', note: 'signed-out calendar page and event warnings; GETs only, paid AI fenced' },
  { spec: 'real-numbers-34', needs: 'none', note: 'signed-out Scanner RSI and FET funding cells; GETs only, paid AI fenced' },
  { spec: 'lcp-breakdown', needs: 'none', note: 'signed-out LCP element and timing breakdown at 390 px, normal and slow 3G, repeat visit and client-side navigation; GETs only' },
  { spec: 'speed-first-load', needs: 'none', note: 'signed-out first-load size, chunk and initiator checks, chat button, consent banner and an intercepted early error; GETs only' },
  { spec: 'landing-overflow-sampling', needs: 'none', note: 'signed-out landing at 360-1440 normal and slow 3G sampled at first parse, 5 s and 30 s; GETs only, nothing clicked' },
  // ── anonymous ──
  { spec: 's3g-prod-1185', needs: 'none', note: 'slow 3G (matrix profile) first text, main content and LCP on /, /about, /faq, /liq, /news, signed out; GETs only, nothing written' },
  { spec: 'audit-a11y', needs: 'none', note: 'axe critical and serious, keyboard-only and reduced-motion cells; on production only the signed-out persona runs; GETs only, writes stubbed, paid AI fenced' },
  { spec: 'i18n-leftovers-1185', needs: 'none', note: 'prints which English leftovers remain in ru / ko / zh pages, signed out, GETs only' },
  { spec: 'doc-timing-1651', needs: 'none', note: 'document timing of /research, /learn and /faq, cold and warm, six rounds; signed out on production (GETs only); the signed-in cell skips where the fixture does not exist' },
  { spec: 'landing-768-1185', needs: 'none', note: 'the landing hero as server HTML with JavaScript off, at 768 / 900 / 1023 / 1099 / 390 / 1280, dark and light, then JS on at 768; GETs only, nothing written' },
  { spec: 'changelog-1125', needs: 'none', note: 'the /changelog top entries for v2026.11.25, .24 and .23 in order with their dates; GETs only' },
  { spec: 'upsell-count-1185b', needs: 'pro', note: 'upsell strings per page for out / Free / Pro at 1280 light and 390 dark and light; Free and Pro cells need the DEV-project fixtures, so staging and CI' },
  { spec: 'datahonesty-1185', needs: 'none', note: 'the seven data-honesty sites with every market read aborted; the Pro cell skips where the fixture does not exist' },
  { spec: 'liq-lcp-1185', needs: 'none', note: '/liq on slow 3G at 390: every LCP candidate, API finish times, panel mount times; GETs only' },
  { spec: 'klines-probe-1263', needs: 'none', note: 'read-only GETs of /api/market/klines for the assets whose chart held 0 candles; prints status and the first 100 bytes; GETs only' },
  { spec: 'no-candles-1263', needs: 'pro', note: 'watches the strategy panel and the klines answers for an asset with no candles for 4 minutes; signed in as the Pro fixture (staging / qa only); paid AI fenced' },
  { spec: 'changelog-1126', needs: 'none', note: 'the /changelog top entries for v2026.11.26, .25 and .24 in order with their dates; GETs only' },
  { spec: 'pins-2782-2783', needs: 'none', note: 'the /funding keyboard region and the Arena scanner stale price age; signed out, routes intercepted, nothing written' },
  { spec: 'chips-2785', needs: 'none', note: 'the Setup Scanner filter chips with every read failing and with the reads working; signed out, routes aborted, nothing written' },
  { spec: 'changelog-1127', needs: 'none', note: 'the /changelog top entries for v2026.11.27, .26 and .25 in order with the date; GETs only' },
  { spec: 'contrast-2790', needs: 'none', note: 'colour contrast of the Bybit venue labels on /funding and the ticker badge on /learn, both themes; signed out, nothing written' },
  { spec: 'nofail-sweep', needs: 'none', note: 'the no-failing-data sweep: every page signed out at 390 and 1280, GETs only, collects visible failing-data words and placeholders' },
  { spec: 'focus-stop-109', needs: 'none', note: '#109: Tab through /arena signed out and measure which stop shows no focus mark; GETs only, every other request answered by the test' },
  { spec: 'landing-shots-2871', needs: 'none', note: '#2871: signed-out screenshots of Dashboard, Arena and Scanner for the new landing page; GETs only, every other request answered by the test' },
  { spec: 'prod-db-1207', needs: 'none', note: 'signed-out production check after the database change: database request statuses, page states, new wording; GETs only' },
  { spec: 'tracker-rows-2876', needs: 'none', note: 'tracker row overlap measurement, signed out, GETs only' },
  { spec: 'cwv-mobile-115', needs: 'none', note: '#115: page speed of every sitemap page, signed out, GETs only' },
  { spec: 'cwv-desktop-115', needs: 'none', note: '#115: page speed of every sitemap page, signed out, GETs only' },
  { spec: 'cwv-nopill-mobile-115', needs: 'none', note: '#115: layout shift pass, signed out, GETs only' },
  { spec: 'cwv-nopill-desktop-115', needs: 'none', note: '#115: layout shift pass, signed out, GETs only' },
  { spec: 'ui-states-116', needs: 'none', note: '#116: loading, error, empty, offline and slow states of every screen, signed out; nothing reaches a write route' },
  { spec: 'before-set', needs: 'none', note: 'signed-out production pictures before the style polish; GETs only' },
  { spec: 'before-set-2', needs: 'none', note: 'signed-out production pictures of four more pages; GETs only' },
  { spec: 'prod-release-1128', needs: 'none', note: 'signed-out prod checks of release v2026.11.28: version, health, changelog, RSI for every coin, Market Read tiles, Live Liquidations; GETs only, every other request answered by the test' },
  { spec: 'funding-venue-33', needs: 'none', note: 'item 33: reads the /funding table and the responses the page itself receives, signed out, GETs only' },
  { spec: 'prod-release-1124', needs: 'none', note: 'signed-out prod checks of release v2026.11.24: changelog entry, the Liq layer in the chart unit for PEPE / BONK / sats / tag / toshi / turbo (one local chip toggle), version; GETs only, nothing written, no AI read' },
  { spec: 'a11y', needs: 'none', note: 'route sweep: spends the per-IP rate limit, one worker' },
  { spec: 'arena-legacy-signals', needs: 'none' },
  { spec: 'arena-panel-overlap', needs: 'none' },
  { spec: 'arena-structure', needs: 'none' },
  { spec: 'cache-effective', needs: 'none', note: 'repeats data-route calls: spends upstream quota' },
  { spec: 'cache-policy', needs: 'none', note: 'repeats data-route calls: spends upstream quota' },
  /* Signed out, and the only click is a coin-category chip, whose `coinCat` is client-only state -
     nothing in arena/page.tsx persists it, so there is no write even in principle. Same shape as
     arena-panel-overlap above. Being signed out also keeps it off the paid mount effects: both
     GlobalMacroContext and DryPowder return early on `!user`. */
  { spec: 'category-chips-aria-pressed', needs: 'none', note: 'the eight chips inside the coin picker (#2244); anonymous, reads only' },
  { spec: 'arena-picker-chips', needs: 'none', note: 'the picker chips, search, keyboard and sign-off shots (#2244); anonymous; writes only its own browser localStorage' },
  { spec: 'chart-backfill', needs: 'none' },
  { spec: 'checkout-config-agrees', needs: 'none', note: 'asserts /api/version flags: production differs from dev, expect a triage pass' },
  { spec: 'clock', needs: 'none' },
  { spec: 'contrast', needs: 'none', note: 'sweeps every route in both themes: heavy' },
  { spec: 'econ-calendar', needs: 'none', note: 'calls a data route: spends upstream quota' },
  { spec: 'entitled-macro-cards', needs: 'none' },
  { spec: 'entitlement-survives-redesign', needs: 'none', note: '58 tests: heavy' },
  { spec: 'fab-visibility', needs: 'none' },
  { spec: 'hidden-routes', needs: 'none' },
  { spec: 'i18n', needs: 'none' },
  { spec: 'klines-route', needs: 'none', note: 'calls a data route: spends upstream quota' },
  { spec: 'layout', needs: 'none', note: 'route sweep' },
  { spec: 'funding-chip-fallback', needs: 'none', note: 'stubs the two funding routes, signed out, nothing written' },
  { spec: 'market-scenarios', needs: 'none' },
  { spec: 'mobile-input-zoom', needs: 'none' },
  { spec: 'news-feed-fixture', needs: 'none' },
  { spec: 'no-duplicate-controls', needs: 'none', note: 'route sweep' },
  { spec: 'no-selling-hidden-features', needs: 'none' },
  { spec: 'one-socket-per-screen', needs: 'none', note: 'route sweep' },
  { spec: 'live-feed-connect-failed', needs: 'none', note: 'signed out; sockets stubbed' },
  { spec: 'binance-market-path', needs: 'none', note: 'signed out; futures sockets stubbed' },
  { spec: 'perf', needs: 'none', note: 'performance budgets against the live site: not routine' },
  { spec: 'reconnect', needs: 'none' },
  { spec: 'reconnect-cdp', needs: 'none' },
  { spec: 'reconnect-deterministic', needs: 'none' },
  { spec: 'responsive', needs: 'none', note: 'route sweep' },
  { spec: 'rtl-exemptions', needs: 'none' },
  { spec: 'security', needs: 'none', note: 'unauthenticated probes of API routes: expects 401/403' },
  { spec: 'seo', needs: 'none', note: 'route sweep' },
  { spec: 'signal-freshness', needs: 'none' },
  { spec: 'smoke', needs: 'none', note: 'route sweep' },
  { spec: 'support-contact-address', needs: 'none', note: 'label rows exist on prod (verified 2026-09-19)' },
  { spec: 'support-contact-locales-rendered', needs: 'none', note: 'renders the Contact card and banned message in all five locales' },
  { spec: 'terminal-default', needs: 'none' },
  { spec: 'upgrade-expired-session', needs: 'none' },
  { spec: 'version-configured', needs: 'none', note: 'asserts /api/version flags: production differs from dev, expect a triage pass' },
  // ── signed in, Pro ──
  { spec: 'a11y-auth', needs: 'pro' },
  { spec: 'alerts-mute-load-timeout-state', needs: 'pro', note: 'the alerts page may seed default mutes on a first visit: that account\'s own rows' },
  { spec: 'arena-authloading-lock-icon', needs: 'pro' },
  { spec: 'arena-read-card', needs: 'pro' },
  { spec: 'econ-staleness', needs: 'pro' },
  { spec: 'grok-header-meta', needs: 'pro' },
  { spec: 'grokchat-page-coin-handoff', needs: 'pro', note: 'reads only: a hard page load of /arena?coin=xrp, then the chat opened from the launcher. The answer is stubbed in the browser, so no AI credit is spent, and it PATCHes nothing (unlike its sibling grokchat-selection-without-arena-visit, which resets strategy_selection and is excluded)' },
  { spec: 'perp-spot', needs: 'pro' },
  { spec: 'perps-unknown-disclosure', needs: 'pro' },
  { spec: 'plan-badge-mobile', needs: 'pro' },
  { spec: 'plan-badge-no-flash', needs: 'pro' },
  { spec: 'real-yield', needs: 'pro' },
  { spec: 'score-perps-coupling', needs: 'pro' },
  { spec: 'text-under-control', needs: 'pro' },
  { spec: 'tf-gating', needs: 'pro' },
  { spec: 'tnav-russian-768', needs: 'pro', note: 'Russian test is test.fail() while #1255 stands' },
  // ── signed in, free ──
  { spec: 'plan-badge-trial-flip', needs: 'free' },
  { spec: 'layout-2268-2269', needs: 'none', note: 'markets layout at 390 and hours cosmetics in ru and zh (#2268 #2269); anonymous; reads only' },
  { spec: 'hype-oi1h-live', needs: 'none', note: 'OI 1h on BTC and HYPE on a live build (#2275); anonymous; reads only' },
  { spec: 'strategy-menu', needs: 'pro', note: 'the one strategy menu on /arena (#2358); signed in as account A; the settings write is stubbed and the read patched; reads only' },
  { spec: 'landing-2302-2303', needs: 'none', note: 'the AI disclosure on the landing page and the hero breakpoint (#2302 #2303); anonymous; reads only' },
  { spec: 'legacy-abortsignal', needs: 'pro', note: 'removes AbortSignal.timeout/any in the page to mimic an old Safari, then loads /arena as fixture A and reads the plan; reads only' },
  { spec: 'arena-overflow-probe', needs: 'free', note: 'measures layout only - reads scrollWidth and element rects, writes nothing; sets its own 390x844 viewport and samples at 600ms and 4.6s, so 16 page loads' },
];

/** Every other spec, and why it is kept off production. A spec must appear in exactly one
 *  of the two lists; the unit test enforces it. */
export const PROD_EXCLUDED: Readonly<Record<string, string>> = {
  'grants-2891': 'signs test accounts in: qa site only',
  'qa-site-2e96': 'checks the qa site only',
  'qa-site-1207': 'checks the qa site only',
  'mail-link-rects': 'a measurement for qa; not part of the production sweep',
  'qa-2853-2854': 'signs in as a dev-project fixture; qa and staging only',
  'ru-arena-68': 'signs in as a dev-project fixture; qa and staging only',
  'pm-shots-2852': 'signs in as a dev-project fixture; staging screenshots only',
  'release-batch-1131': 'signs in as a dev-project fixture; qa and staging only',
  'webkit-login-101': 'needs the WebKit install of its own test ref; submits only on a runner build',
  'webkit-46': 'needs the WebKit install of its own test ref; qa and staging',
  'a11y-45b': 'follow-up probe for qa and staging',
  'a11y-45': 'signed-in fixtures; qa and staging only',
  'server-chart-reads-41': 'billed AI reads on qa only',
  'ko-rows-74': 'label and RSI reads for qa and staging',
  'release-batch-1130': 'signs in as a dev-project fixture; qa and staging only',
  'rsi-missing-95': 'one read on qa and staging',
  'funding-timing-94': 'timing probe for qa and staging',
  'release-batch-1129': 'signs in as dev-project fixtures; qa and staging only',
  'auth-probe-2802': 'signs in as a dev-project fixture and probes bearer routes; qa and staging only',
  'cls-arena-gate': 'signs in as the A and B fixtures (DEV-project accounts that do not exist on production); staging and CI',
  'release-batch-1128': 'qa check of the 2026-11-25 batch: signs in as the dev-project fixtures and stores one push subscription it then removes; qa and staging only',

  'upsell-count-2514': 'counts the upsell strings for the Free and Pro fixtures, which exist on the dev project only; staging and CI',

  'anon-grants': 'API-level cells against the shared DEV database: sends write-verb requests as the anon role and as the A fixture (a DEV-project account that does not exist on production); writes one tiny liquidation event and a throwaway trade it deletes; not a production spec',
  'briefing-row-opens-that-coin': 'signs in as the A fixture, which is a DEV-project Supabase account that does not exist on the production project at all - same first reason as upgrade-purchase-marker. Two stronger ones follow. C1 and C2 INTERCEPT the Supabase user_settings read and serve a stubbed row, so against production they would interpose on a real signed-in account\'s settings read; and C3 deliberately does NOT stub, it OBSERVES the real response to compare the settled URL against whatever the account has saved - which on production means reading a real person\'s saved coin and timeframe. Neither is a write, and the exclusion is not about writes: it is about interposing on, and reading, a real account\'s data. The two annotated cells also pin an OPEN defect (#1263, a cold /arena load ignoring saved settings), so on production they would fail by design and say nothing new.',
  '_record-proxy': 'a recorder of live upstream payloads, not a test',
  'cross-browser-surface': 'the #1410 cross-browser pass: staging-scoped by its own tracker, run through qa/crossbrowser.config.ts against Firefox and Brave, and it writes to the visitor\'s own localStorage to prove storage round-trips',
  'signoff-shots': 'signs in as BOTH the Pro and the Free fixture (DEV-project accounts that do not exist on production) and shoots /arena for PM visual sign-off, with the account email blurred and masked. No write, but it is a qa evidence capture, and a production account on screen in a public artifact is the exclusion.',
  'landing-vwap-loading': 'intercepts the public landing page /api/market/snapshot read (delay, 500, ok then 500) to prove the hero never labels a loading figure Unavailable. Signed out, no write; excluded because it deliberately interposes on a production route and waits out a real 3-minute poll interval, neither of which belongs in a production read-only run.',
  'scanner-cells': 'forces the Binance reads to answer 429 and closes every Binance socket in the browser to reproduce the dev/staging condition (#2245); meaningless against production, where the address is allowed. Anonymous, reads only, nothing billed.',
  'landing-honest-states': 'forces the Binance and Coinbase reads to fail or to answer from stubs to see the landing missing-reading states (#2246); meaningless against production, where the reads work. Anonymous, reads only.',
  'ops-admit': 'needs admin fixtures',
  'upgrade-purchase-marker': 'signs in as BOTH the Pro and the non-Pro fixture, so two production accounts, and `needs` describes a single tier - same reason as plan-badge-same-user-auth-event and state-matrix. The fixtures are DEV-project accounts, which are not production accounts at all. It also drives /upgrade with ?purchase=whop and ?status=canceled, the post-checkout return URLs: against production that is a real payer-facing page reached with a fabricated marker, and S2 deliberately proves a Pro account gets bounced, which on production means redirecting a real signed-in visitor. (This said ?status=succeeded until 2026-11-10 and the spec never drove it - `succeeded` appears there only in H1\'s comment, recording that it renders NO banner, which is why the cell uses `canceled` instead. The exclusion does not turn on which parameter it is, so the reason held while the citation was wrong; corrected because an exclusion note is read as a description of what the spec does.) It writes nothing and classifies clean; the exclusion is about the accounts and the URLs.',
  'plan-badge-same-user-auth-event': 'signs in as BOTH a Pro and a free account: needs two production accounts',
  'label-length-390': 'injects production label values into the /api/labels response to measure layout under copy that only exists on production (#675). Pointless against production, which already serves those strings, and it signs in as the Pro fixture. A layout probe rather than a regression test',
  'arena-venue-fallback': 'forces the Bybit klines route to 502 to prove the Binance fallback runs (#1767). Injecting a venue outage against production would make a live signal card show a failure to any real visitor sharing that build, and it signs in as the Pro fixture',
  'auth-gate-render': 'signs in as BOTH a Pro and a free account, so two production accounts - but the stronger reason is that it CLICKS THE REVEAL to prove the billing choices still open. On production that deliberately opens the purchase path, and it is safe only for as long as nothing in the spec clicks a plan button. That is one edit away from a real checkout session, which is why checkout and arena-alert-resilience are excluded too. It writes nothing and classifies clean; the exclusion is about what the click leads to',
  'state-matrix': 'signs in as free, Pro, trial AND admin across 60 cells: needs four production accounts, one of them an admin, and `needs` describes a single tier. Same reason as plan-badge-same-user-auth-event and ops-admit, and the admin half is the stronger one - signing in as an administrator on production to measure layout is not something an allowlist should permit by default. It writes nothing and classifies clean, so the exclusion is about the accounts rather than the code',
  'arena-alert-resilience': 'clicks Save on a price alert on purpose; safe only while a route stub matches, and a missed match would create a real alert',
  'checkout': 'clicks the checkout CTA on purpose; safe only while a route stub matches, and a missed match would create a real checkout session',
  'channel-box-2511': 'CLICKS Draw Structure (a CAPPED AI route, stubbed and fenced) and signs in as the Pro fixture, a DEV-project account that does not exist on production',
  'tick-1651-staging': 'signs in as the A fixture (a DEV-project Pro account that does not exist on production) and times /research and /dashboard on staging; read-only but meaningless against production',
  'draw-structure-labels-render': 'CLICKS the Draw Structure control, which calls a CAPPED AI route - safe only while the route stub matches, and a missed match is a billed xAI call on a production account. Same reason as checkout and arena-alert-resilience. It also signs in with a DEV-project fixture, which is not a production account at all.',
  'draw-structure-menu': 'CLICKS Draw Structure, a CAPPED AI route - safe only while the route stub matches; signs in with a DEV-project fixture. Same reason as draw-structure-labels-render.',
  'arena-grok-unreadable': 'CLICKS the Quick read button, which calls /api/grok - a billed xAI route - safe only while the route stub matches; signs in with a DEV-project fixture, not a production account. Same reason as arena-bad-answer-copy.',
  'tradfi-caveat-render': 'signs in with a DEV-project fixture and WRITES: A3 creates a BTC price alert and removes it again (A2 asserts a refused POST creates nothing). Not a production account.',
  'arena-bad-answer-copy': 'CLICKS the Quick read button, which calls /api/grok - a billed xAI route - so it is safe only while the route stub matches, and a missed match is a real billed call on a production account. Exactly the reason draw-structure-labels-render, checkout and arena-alert-resilience are excluded. It also signs in with a DEV-project fixture, which is not a production account, and the thing it asserts is which of two labels renders for a server flag it fabricates - a 502 that production would never send. It writes nothing and classifies clean; the exclusion is about what the click leads to.',
  'lemonsqueezy-real-purchase': 'a real purchase',
  'arena-quick-deep-stale-selection': 'real AI credits (billed), and PATCHes settings',
  'chart-indicator-draw-failure': 'depends on a QA seam that is dead on a production build; also PATCHes settings',
  'entitlement-unknown': 'depends on a QA seam that is dead on a production build',
  'strategy-panel-entitlement-unknown': 'depends on a QA seam that is dead on a production build; also PATCHes settings',
  'alert-prefs-load-failure': 'writes on purpose: resets alert preferences',
  'arena-ema-loading-caveat': 'writes on purpose: PATCHes strategy_selection to reset a starting state',
  'arena-failed-settings-read': 'writes on purpose: PATCHes strategy_selection',
  'arena-seed-effect-real-selection': 'writes on purpose: PATCHes strategy_selection',
  'arena-stale-result-labelling': 'writes on purpose: PATCHes strategy_selection',
  'arena-sticky-ready-background-refresh': 'writes on purpose: PATCHes settings',
  'hotfix-three': 'writes on purpose: PATCHes the fixture account saved selection to set up and restore the strategy menu cells',
  'audit-001-item-1-2': 'writes on purpose: PATCHes settings',
  'audit-001-item-23-24-25': 'writes on purpose: PATCHes settings',
  'bola': 'writes on purpose: cross-account requests that must be refused, against seeded row ids',
  'entitlements': 'writes on purpose: asserts and resets pinned entitlement state',
  'grokchat-selection-without-arena-visit': 'writes on purpose: PATCHes strategy_selection',
  'indicator-param-canvas': 'writes on purpose: PATCHes indicator params',
  'offline': 'writes on purpose: POSTs while offline',
  'onboarding': 'writes on purpose, and is the strongest exclusion here: it RESETS fixture B\'s lhq_dev_user_onboarding and lhq_dev_user_settings rows to a pre-onboarding state, walks the wizard, then restores them. Against production that would wipe and rewrite a real account\'s onboarding and profile. It is additionally self-fenced - the spec skips unless QA_FIXTURE_RESET is set, and the reset asserts the Supabase ref is the dev project (wdtjhrilakoitfcezxpx) and refuses any other - but it is listed here because the classification guard is the layer that does not depend on remembering either of those.',
  'onboarding-load-failure': 'writes on purpose: PATCHes onboarding state',
  'payments-webhook': 'writes on purpose: POSTs webhook payloads',
  'payments-write-path': 'writes on purpose: exercises the payment write path',
  'settings-reload-survives-failed-save': 'writes on purpose: saves settings',
  'settings-saves-one-at-a-time': 'writes on purpose: saves settings as a signed-in fixture account',
  'signout-resilience': 'writes on purpose: PATCHes settings and signs out',
  'strategy-panel-preload-race': 'writes on purpose: PATCHes strategy_selection',
  'failing-text-2731': 'signs in with a DEV-project fixture (not a production account) and drives a journal read that is route-stubbed to fail; its stand-in answers the one trade POST so nothing reaches the database, but a missed route match would write a real journal row. Also forces kline reads to fail, which against production would show a failure to real visitors.',
  'str-drawings': 'signs in as the Pro fixture (a DEV-project account that does not exist on production) and picks each of the 16 strategies on a deployed non-production build to count drawings; not a production spec.',
  'timezone-sync-settings-ready': 'writes on purpose: PATCHes timezone',
};

export interface SpecClass { writes: string[]; seam: boolean; billed: boolean; clean: boolean }

/** Classifies a spec by its CODE (comments stripped, so prose that mentions PATCH does not
 *  count). A first-pass heuristic: it can miss a write done by an unusual route, which is
 *  why an allowlisted spec still gets one read-through when the account exists. */
export function classifySpec(source: string): SpecClass {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const writes: string[] = [];
  if (/method:\s*['"](PATCH|POST|PUT|DELETE)['"]/.test(code)) writes.push('fetch with a write method');
  if (/\.(post|put|patch|delete)\(/.test(code.replace(/\.delete\(\)/g, '').replace(/Map|Set|localStorage/g, ''))) writes.push('request .post/.put/.patch/.delete');
  const seam = /__LHQ_QA_/.test(code);
  const billed = /BILLED_CALLS_READY|E2E_ALLOW_BILLED_CALLS/.test(code);
  return { writes, seam, billed, clean: writes.length === 0 && !seam && !billed };
}

/** Playwright `testMatch` for a production run: only the allowlist, on either path separator. */
export const PROD_READONLY_TEST_MATCH: RegExp[] = [
  new RegExp('(^|[\\\\/])(' + PROD_READONLY_SPECS.map(s => s.spec.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\\.spec\\.ts$'),
];
