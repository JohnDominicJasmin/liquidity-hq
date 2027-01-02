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
  { spec: 'news-tab-counts-389', needs: 'none', note: 'opens /news signed out and clicks the tabs: GET only, nothing written' },
  { spec: 'dev-3833-langs-and-liq', needs: 'none', note: 'GET pages in four languages signed out (and one read of /api/hl-levels): nothing written' },
  { spec: 'watchlist-letter-contrast-390', needs: 'none', note: 'signed out, GET navigation; measures text colours in the page (a row is cloned in the page only); writes nothing' },
  { spec: 'contrast-sweep-dark', needs: 'none', note: 'signed out, GET navigation; measures text colours in the page (a row is cloned in the page only); writes nothing' },
  { spec: 'contrast-sweep-light', needs: 'none', note: 'signed out, GET navigation; measures text colours in the page (a row is cloned in the page only); writes nothing' },
  { spec: 'live-after-deploy', needs: 'none', note: 'the five-minute live check after a deploy: GET navigation signed out, nothing clicked or saved, no sign-in, no paid button' },
  { spec: 'live-pictures', needs: 'none', note: 'full-page pictures of public pages signed out: GET navigation and one local tap on the strategy row' },
  { spec: 'live-faq-words', needs: 'none', note: 'opens the folded FAQ answers signed out and reads words: nothing saved, no sign-in' },
  { spec: 'site-sweep-bar-control', needs: 'none', note: 'control of the sweep bottom-bar check: GETs of public pages, then removes padding in the page with a style tag (nothing is sent); no write' },
  { spec: 'site-sweep-public', needs: 'none', note: 'the whole-site sweep, the public pages signed out; GETs only, nothing clicked or typed, one [SWEEP] line per page and state' },
  { spec: 'site-sweep-app-out', needs: 'none', note: 'the whole-site sweep, the app pages signed out; GETs only, nothing clicked or typed, one [SWEEP] line per page and state' },
  { spec: 'site-sweep-intl', needs: 'none', note: 'the whole-site sweep, the language pages signed out; GETs only, nothing clicked or typed, one [SWEEP] line per page and state' },
  { spec: 'site-sweep-hidden', needs: 'none', note: 'the hidden pages: only their redirect and that nothing links to them; GETs only, nothing clicked or typed, one [SWEEP] line per page and state' },
  { spec: 'seo-server-h1', needs: 'none', note: 'raw server HTML of every sitemap page: exactly one h1; GETs only, no browser script run' },
  { spec: 'correlation-title-3725', needs: 'none', note: 'the Correlation title at 320, 390 and 1280 with three coins picked; reads only, the price reads are stubbed in the browser' },
  { spec: 'landing-card-link-3728', needs: 'none', note: 'the feature cards on the home page: where each links, in four languages at 390 and 1280; reads only' },
  { spec: 'arena-box-1229', needs: 'none', note: 'Arena signed out in en, ru, ko at 981, 1024, 1280: text cut by or lying on another box (the positive control is the VWAP row); reads only' },
  { spec: 'arena-one-timeframe-u-1229', needs: 'pro', note: 'the timeframe chip and the candle reads in the first 8 s of /arena: signed out, Free, Pro, trial and saved-style cases (saved in the browser only); reads only' },
  { spec: 'live-arena-candles-3662', needs: 'none', note: 'signed-out Arena page at 1280 and 390 px: counts the klines answers and the candle columns the chart painted; GETs only, nothing clicked or typed; one control cell blocks the klines reads inside the browser (client side only, nothing changes on the site)' },
  { spec: 'arena-phone-line-live', needs: 'none', note: 'signed-out Arena page at 390 px: prints the small line\'s text and height and the layout-shift sum over the load, first and second visit; GETs only, nothing clicked or typed' },
  { spec: 'labels-live-check', needs: 'none', note: 'four GETs of /api/labels and one of /api/version, plus the deployed commit\'s lib/labelDefaults.en.json from the public repository; prints counts and key names only; no browser page is opened' },
  { spec: 'lcp-breakdown', needs: 'none', note: 'signed-out LCP element and timing breakdown at 390 px, normal and slow 3G, repeat visit and client-side navigation; GETs only' },
  { spec: 'speed-first-load', needs: 'none', note: 'signed-out first-load size, chunk and initiator checks, chat button, consent banner and an intercepted early error; GETs only' },
  { spec: 'landing-overflow-sampling', needs: 'none', note: 'signed-out landing at 360-1440 normal and slow 3G sampled at first parse, 5 s and 30 s; GETs only, nothing clicked' },
  // ── anonymous ──
  { spec: 'live-recheck-3696', needs: 'none', note: 'signed-out re-check of the four points of release PR 3696 at 390 and 1280: Arena line names, the CVD chip in four languages, the tab fade on News and Correlation, quick coin and time frame changes; GETs and tab / time frame buttons only, nothing typed, every host but the app refused' },
  { spec: 's3g-prod-1185', needs: 'none', note: 'slow 3G (matrix profile) first text, main content and LCP on /, /about, /faq, /liq, /news, signed out; GETs only, nothing written' },
  { spec: 'audit-a11y', needs: 'none', note: 'axe critical and serious, keyboard-only and reduced-motion cells; on production only the signed-out persona runs; GETs only, writes stubbed, paid AI fenced' },
  { spec: 'i18n-leftovers-1185', needs: 'none', note: 'prints which English leftovers remain in ru / ko / zh pages, signed out, GETs only' },
  { spec: 'doc-timing-1651', needs: 'none', note: 'document timing of /research, /learn and /faq, cold and warm, six rounds; signed out on production (GETs only); the signed-in cell skips where the fixture does not exist' },
  { spec: 'landing-768-1185', needs: 'none', note: 'the landing hero as server HTML with JavaScript off, at 768 / 900 / 1023 / 1099 / 390 / 1280, dark and light, then JS on at 768; GETs only, nothing written' },
  { spec: 'changelog-1125', needs: 'none', note: 'the /changelog top entries for v2026.11.25, .24 and .23 in order with their dates; GETs only' },
  { spec: 'pins-2782-2783', needs: 'none', note: 'the /funding keyboard region and the Arena scanner stale price age; signed out, routes intercepted, nothing written' },
  { spec: 'chips-2785', needs: 'none', note: 'the Setup Scanner filter chips with every read failing and with the reads working; signed out, routes aborted, nothing written' },
  { spec: 'a11y-audit', needs: 'none', note: 'the accessibility audit: axe serious/critical, keyboard-only path, icon contrast, touch targets and Escape on menus, 9 pages at 390 and 1280, dark and light; on production only the signed-out persona runs; the only clicks are menu triggers that open and close; GETs only, nothing written' },
  { spec: 'language-audit', needs: 'none', note: 'the language audit: the public pages in ko / zh / ru and a stored ar preference at 390 and 1280, signed out: untranslated text, mixed-language controls, overflow, RTL; each page loaded twice (locale, then en); GETs only, nothing clicked or written' },
  { spec: 'public-site-audit', needs: 'none', note: 'the signed-out audit of every public page at 390 and 1280, dark and light: console errors, failed requests, broken images, sideways scroll, clipped text, layout shift, hidden-page mentions, internal link statuses; GETs only, nothing clicked or written' },
  { spec: 'nofail-sweep', needs: 'none', note: 'the no-failing-data sweep: every page signed out at 390 and 1280, GETs only, collects visible failing-data words and placeholders' },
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
  { spec: 'arena-phone-toolbar-3570', needs: 'none', note: 'the phone Arena header buttons, chart toolbar lists and Back at 390 / 360 and the price header at 320-430 (#3570); signed out, taps only the page\'s own list buttons and Back, exchange prices stood in in the browser, nothing written' },
  { spec: 'arena-overflow-probe', needs: 'free', note: 'measures layout only - reads scrollWidth and element rects, writes nothing; sets its own 390x844 viewport and samples at 600ms and 4.6s, so 16 page loads' },
];

/** Every other spec, and why it is kept off production. A spec must appear in exactly one
 *  of the two lists; the unit test enforces it. */
/* ONE ENTRY PER LINE, ALPHABETICAL BY SPEC NAME (PM 26 Dec): two branches that each add an entry then merge without a conflict in the middle of the list. */
export const PROD_EXCLUDED: Readonly<Record<string, string>> = {
  'macro-card-pictures': 'signs in as Pro on a test site and saves pictures (masked)',
  'console-errors-walk': 'signs in as Pro on a test site and reads the console',
  'a5-live-figures': 'signs in as Pro on a test site and only reads (page and public exchange endpoints)',
  'a5-explore': 'signs in as Pro on a test site and only reads the page',
  'contrast-sweep2-light': 'signs in as Pro and Free and picks a strategy on a test site (writes the account setting)',
  'contrast-sweep2-dark': 'signs in as Pro and Free and picks a strategy on a test site (writes the account setting)',
  'nav-free-room-3832': 'signs in as fixtures A and B and reloads the Arena with the account row answered by the test',
  'price-animate-392-d-film': 'drives the price socket and the page of a local build with prices the test sends; opens /arena and /dashboard signed out, writes nothing, but is not meant for a deployed site',
  'price-animate-392-e': 'drives the price socket and the page of a local build with prices the test sends; opens /arena and /dashboard signed out, writes nothing, but is not meant for a deployed site',
  'price-animate-392-d': 'drives the price socket and the page of a local build with prices the test sends; opens /arena and /dashboard signed out, writes nothing, but is not meant for a deployed site',
  'price-animate-392-c': 'drives the price socket and the page of a local build with prices the test sends; opens /arena and /dashboard signed out, writes nothing, but is not meant for a deployed site',
  'price-animate-392-b': 'drives the price socket and the page of a local build with prices the test sends; opens /arena and /dashboard signed out, writes nothing, but is not meant for a deployed site',
  'price-animate-392-a': 'drives the price socket and the page of a local build with prices the test sends; opens /arena and /dashboard signed out, writes nothing, but is not meant for a deployed site',
  'arena-strict-switch-388-a2': 'signs in as Pro and presses the strict switch (writes the account setting)',
  'arena-strict-switch-388-a1': 'signs in as Pro and presses the strict switch (writes the account setting)',
  '_record-proxy': 'a recorder of live upstream payloads, not a test',
  'exchange-reach-probe-1228': 'makes a few public GET requests to exchange market-data APIs from the test process and prints status and timing; no app, no account, writes nothing.',
  'correlation-measure-3688': 'signs in as the A fixture on the throwaway local database and opens /correlation on prices served by a route; writes nothing; local-database runs only.',
  'correlation-owner-pics-3688': 'signs in as the A fixture on the throwaway local database and opens /correlation on prices served by a route (real candles read by the test process from public exchange APIs); writes nothing; local-database runs only.',
  'alert-prefs-load-failure': 'writes on purpose: resets alert preferences',
  'anon-grants': 'API-level cells against the shared DEV database: sends write-verb requests as the anon role and as the A fixture (a DEV-project account that does not exist on production); writes one tiny liquidation event and a throwaway trade it deletes; not a production spec',
  'arena-a7-a9': 'launch gate A7 and A9: signs in as the A fixture (a dev-project account that does not exist on production) and drives the Arena on a runner build with the synthetic ticker; dispatch-only',
  'arena-alert-resilience': 'clicks Save on a price alert on purpose; safe only while a route stub matches, and a missed match would create a real alert',
  'arena-bad-answer-copy': 'CLICKS the Quick read button, which calls /api/grok - a billed xAI route - so it is safe only while the route stub matches, and a missed match is a real billed call on a production account. Exactly the reason draw-structure-labels-render, checkout and arena-alert-resilience are excluded. It also signs in with a DEV-project fixture, which is not a production account, and the thing it asserts is which of two labels renders for a server flag it fabricates - a 502 that production would never send. It writes nothing and classifies clean; the exclusion is about what the click leads to.',
  'arena-chart-max': 'signs in as the A fixture (a dev-project account that does not exist on production); the chart drag bar maximum at five window sizes (drag, End, reload, double click) and a phone swipe on the chart; dispatch-only (QA_SWEEP).',
  'arena-chart-swipe': 'signs in as the A fixture (a dev-project account that does not exist on production); touch swipes on and off the chart at 390x844; dispatch-only (QA_SWEEP).',
  'arena-desktop-b': 'signs in as the A and B fixtures (dev-project accounts that do not exist on production), stubs the AI and settings routes; a local-build check (Arena Desktop B)',
  'arena-desktop-layout': 'signs in as the A and B fixtures (dev-project accounts that do not exist on production); a local-build check of the desktop Arena layout (#3496)',
  'arena-device-clock-3530': 'signs in as the A fixture through the real login form on a throwaway local database with a 600 s token life (a dev-project account that does not exist on production); dispatch-only (QA_SWEEP).',
  'arena-device-clock-hosted': 'signs in as the A fixture on the HOSTED dev project (a dev-project account that does not exist on production) and skips unless the app points at a hosted project; runs only with ci.yml cloud_db.',
  'arena-device-clock-hosted-k3': 'signs in as the A fixture on the HOSTED dev project (a dev-project account that does not exist on production) and skips unless the app points at a hosted project; runs only with ci.yml cloud_db.',
  'arena-device-clock-k7-control': 'signs in as the A fixture through the real login form on a throwaway local database (a dev-project account that does not exist on production); local-database runs only.',
  'arena-ema-loading-caveat': 'writes on purpose: PATCHes strategy_selection to reset a starting state',
  'arena-failed-settings-read': 'writes on purpose: PATCHes strategy_selection',
  'arena-forming-marks': 're-times recorded real candles so a chosen candle is the running one, serves them to a runner build with no live feed and compares the hollow mark with the detector run in node; signs in as the A fixture; read-only; dispatch-only',
  'arena-formulas': 'signs in as the A fixture, reads the dev-only chart seam and writes strategy_selection; a local-build check',
  'arena-gate-a1': 'picks every strategy on a runner build with recorded real candles served from fixture files and compares the chart marks with the detector run in node; signs in as the A fixture; dispatch-only',
  'arena-gate-a1b': 'cuts recorded real candles at a candle where a strategy fires, serves them to a runner build and compares the chart marks and box with the detector run in node; signs in as the A fixture; dispatch-only',
  'arena-gate-a3': 'signs in as the A fixture and presses Quick and the chat against the real routes with the AI stand-in on the throwaway local database (a dev-project account that does not exist on production); local-database runs with ai_standin only.',
  'arena-gate-a4': 'signs in as the A fixture and presses Quick and Deep against the real route with the AI stand-in on the throwaway local database (a dev-project account that does not exist on production); local-database runs with ai_standin only.',
  'arena-gate-a6': 'signs in as the A fixture and serves recorded candles through page routes on the throwaway local database (a dev-project account that does not exist on production); local-database runs only.',
  'arena-grok-unreadable': 'CLICKS the Quick read button, which calls /api/grok - a billed xAI route - safe only while the route stub matches; signs in with a DEV-project fixture, not a production account. Same reason as arena-bad-answer-copy.',
  'arena-header-verdicts': 'signs in as the A fixture (a dev-project account that does not exist on production); forces every word of the five verdict cells in the Arena header at 981-1920, 768 and 390 px in four languages; dispatch-only (QA_SWEEP).',
  'arena-language-fit': 'signs in as the A fixture (a dev-project account that does not exist on production); the new Arena in ru and ko at 1280 and 390 px, sideways scroll and cut text; dispatch-only (QA_SWEEP).',
  'arena-gate-a6b-1413': 'reads the Arena with a fixture account on recorded candles, no write, no AI call, no payment',
  'arena-gate-a2-1413': 'reads the Arena with a fixture account on recorded candles, the AI answered by the local stand-in, no payment',
  'strategy-callbox-shift-3796': 'reads the Arena with a fixture account on stored candles, no write, no AI call, no payment',
  'strategy-long-tf-3796': 'reads the Arena with a fixture account on stored candles, no write, no AI call, no payment',
  'news-top-stories-3799': 'reads the News page as a visitor, no write, no AI call, no payment',
  'coin-rule-strategy-3798': 'reads the Arena with a fixture account on stored candles, no write, no AI call, no payment',
  'marks-visible-3800': 'reads the Arena with a fixture account on stored candles, no write, no AI call, no payment',
  'strategies-real-route-374': 'reads the Arena with a fixture account through the real routes of the runner build, exchange replaced on the server, no write, no AI call, no payment',
  'arena-label-gap-recorded-1228': 'reads the Arena chart on stored candles with a fixture account, no account write, no AI call, no payment',
  'marks-readable-383': 'reads the Arena chart on stored candles, no account write, no AI call, no payment',
  'arena-gate-q89-1413': 'reads the Arena with a fixture account, the AI answered by the local stand-in, no write, no payment',
  'stored-ar-english-1413': 'reads the public Arena and Terms pages signed out with a stored language, no write, no AI call, no payment',
  'confluence-ribbon-1w-390': 'reads the Arena with a fixture account on synthetic candles, no write, no AI call, no payment',
  'locked-view-no-pro-figures-1413': 'reads the Arena with fixture accounts (Pro, Free, trial) and signed out on recorded candles, no write, no AI call, no payment',
  'rsi-reversal-real-390': 'reads the Arena chart on stored candles with a fixture account, writes two label rows into the local database only, no AI call, no payment',
  'language-follows-1342': 'reads the Arena chart on stored candles with a fixture account; writes two label rows and the language of the fixture account in the local database only, no AI call, no payment',
  'chart-older-page-refused': 'local build only: the test replaces the chart or chat requests in its own browser, no write, no AI call, no payment',
  'chart-late-first-frame': 'local build only: the test replaces the chart or chat requests in its own browser, no write, no AI call, no payment',
  'chat-answer-stays': 'local build only: the test replaces the chart or chat requests in its own browser, no write, no AI call, no payment',
  'chart-live-dot': 'local build only: the test replaces the chart or chat requests in its own browser, no write, no AI call, no payment',
  'notes-two-devices': 'signs in on two devices and WRITES the account notes',
  'calendar-stale-line': 'signs in and answers the calendar read itself',
  'macro-card-centre': 'signs in as Pro and Free on a test site, takes pictures',
  'qa-visible-batch2': 'signs in, saves a language, takes pictures on a test site',
  'arena-custom-pick-agrees': 'signs in and picks strategies on the chart',
  'whop-plans-local-1413': 'posts practice webhooks to the local build',
  'phone-chart-labels-clear': 'signs in and seeds liquidation rows in the local build',
  'arena-strict-real-ema': 'signs in as Pro, picks strategies and presses the strict switch on a test site (writes the account setting)',
  'arena-strict-real-auto': 'signs in as Pro, picks strategies and presses the strict switch on a test site (writes the account setting)',
  'strategies-live-inputs-1413': 'signs in, picks strategies and stubs the exchange on the local build or a test site (writes settings)',
  'arena-signal-over-388': 'signs in as Pro and presses the strict switch on a test site (writes the account setting)',
  'arena-signal-over-made-388': 'signs in as Pro and picks the EMA strategy (writes the account setting); its candles and the settings row are answered by the test',
  'arena-strict-switch-388-b': 'signs in as Pro and presses the strict switch (writes the account setting)',
  'arena-strict-switch-388-c': 'signs in as Pro and presses the strict switch (writes the account setting)',
  'arena-matrix': 'a QA sweep on the runner build: signs in as the A and B fixtures, reads the dev-only chart seam; never part of the default suite (QA_SWEEP)',
  'arena-nothing-lost': 'signs in as the A and B fixtures (dev-project accounts that do not exist on production); the checks of the last Arena PR (#3503): market cards equal the strip, squeeze line, failed settings read, counts and reset time; dispatch-only (QA_SWEEP).',
  'arena-numbers': 'a QA sweep on the runner build: signs in as the A fixture and WRITES strategy_params through Edit settings; never part of the default suite (QA_SWEEP)',
  'arena-phone-layout': 'signs in as the A and B fixtures (dev-project accounts that do not exist on production); a local-build check of the new phone Arena layout (#1263 phone spec), dispatch-only',
  'arena-phone-lists-keyboard-3570': 'signs in as the A and B fixtures (dev-project accounts that do not exist on production) for its Pro and Free halves; the keyboard and screen-reader check of the two phone chart lists at 390 and 360 px (Tab order, Enter, Escape, focus, aria-expanded, switch names and states); dispatch-only (E2E_BASE_URL or QA_SWEEP).',
  'arena-phone-oi-3571': 'signs in as the A fixture (a dev-project account that does not exist on production) and prints phone Arena measurements with a stubbed Open Interest answer; local-database runs only.',
  'arena-pick-stall': 'signs in as the A fixture (a dev-project account that does not exist on production); picks the 16 strategies twice on fixed candles with and without a live call; dispatch-only (QA_SWEEP).',
  'arena-quick-deep-stale-selection': 'real AI credits (billed), and PATCHes settings',
  'arena-read-on-chart': 'signs in as the A fixture, stubs the AI routes and reads the dev-only chart seam; a local-build check (read on chart, #3459)',
  'arena-seed-effect-real-selection': 'writes on purpose: PATCHes strategy_selection',
  'arena-setup-chip': 'signs in as the A fixture (a dev-project account that does not exist on production); the setup chip in its two places with the inputs answered by the test (#3507); dispatch-only (QA_SWEEP).',
  'arena-stale-result-labelling': 'writes on purpose: PATCHes strategy_selection',
  'arena-sticky-ready-background-refresh': 'writes on purpose: PATCHes settings',
  'arena-strategy-marks-3596': 'picks every strategy on a runner build with the QA chart seam and synthetic candles, signs in as the A fixture, takes the owner pictures; dispatch-only',
  'arena-tf-deeplink-probe': 'signs in as the A fixture (a dev-project account that does not exist on production); five loads of a tf=15m deep link per coin; dispatch-only (QA_SWEEP).',
  'arena-toolbar-one-row-control': 'signs in as the A fixture (a dev-project account that does not exist on production) and checks the phone toolbar one-row rule; local-database runs only.',
  'arena-used-up': 'signs in as the A fixture (a dev-project account that does not exist on production); the checks of #3507 (used-up counts, 429 cell, drag bar, shift at 768); dispatch-only (QA_SWEEP).',
  'arena-venue-fallback': 'forces the Bybit klines route to 502 to prove the Binance fallback runs (#1767). Injecting a venue outage against production would make a live signal card show a failure to any real visitor sharing that build, and it signs in as the Pro fixture',
  'arena-verdict-320': 'signs in as the A fixture on the throwaway local database (a dev-project account that does not exist on production) and sets text in the live DOM; writes nothing; local-database runs only.',
  'arena-verdict-nodata-3524': 'signs in as the Pro fixture account (A) and rewrites the verdict row text in the page only; reads and writes nothing on the server, and the fixture account does not exist on production.',
  'audit-001-item-1-2': 'writes on purpose: PATCHes settings',
  'audit-001-item-23-24-25': 'writes on purpose: PATCHes settings',
  'auth-gate-render': 'signs in as BOTH a Pro and a free account, so two production accounts - but the stronger reason is that it CLICKS THE REVEAL to prove the billing choices still open. On production that deliberately opens the purchase path, and it is safe only for as long as nothing in the spec clicks a plan button. That is one edit away from a real checkout session, which is why checkout and arena-alert-resilience are excluded too. It writes nothing and classifies clean; the exclusion is about what the click leads to',
  'bola': 'writes on purpose: cross-account requests that must be refused, against seeded row ids',
  'briefing-row-opens-that-coin': 'signs in as the A fixture, which is a DEV-project Supabase account that does not exist on the production project at all - same first reason as upgrade-purchase-marker. Two stronger ones follow. C1 and C2 INTERCEPT the Supabase user_settings read and serve a stubbed row, so against production they would interpose on a real signed-in account\'s settings read; and C3 deliberately does NOT stub, it OBSERVES the real response to compare the settled URL against whatever the account has saved - which on production means reading a real person\'s saved coin and timeframe. Neither is a write, and the exclusion is not about writes: it is about interposing on, and reading, a real account\'s data. The two annotated cells also pin an OPEN defect (#1263, a cold /arena load ignoring saved settings), so on production they would fail by design and say nothing new.',
  'calc-live-fill-3595': 'changes the coin and types nothing on the server; drives /calc on a runner build with the synthetic ticker; dispatch-only',
  'channel-removed-3700': 'signs in as the A fixture (a dev-project account that does not exist on production), plays saved settings back through a patched read, and CLICKS Draw Structure (a capped AI route, fenced); local-database runs only.',
  'chart-batch9': 'signs in as the A fixture (a dev-project account that does not exist on production) and stands in for the alert routes and the kline feed; batch 9 main chart',
  'chart-indicator-draw-failure': 'depends on a QA seam that is dead on a production build; also PATCHes settings',
  'checkout': 'clicks the checkout CTA on purpose; safe only while a route stub matches, and a missed match would create a real checkout session',
  'cls-arena-gate': 'signs in as the A and B fixtures (DEV-project accounts that do not exist on production); staging and CI',
  'cross-browser-surface': 'the #1410 cross-browser pass: staging-scoped by its own tracker, run through qa/crossbrowser.config.ts against Firefox and Brave, and it writes to the visitor\'s own localStorage to prove storage round-trips',
  'dashboard-wide-grid': 'signs in as the A fixture (a dev-project account that does not exist on production); a local-build check (#3417, #3434, #3436)',
  'draw-structure-labels-render': 'CLICKS the Draw Structure control (a Pro route that makes no AI call since row 359, stubbed here) and signs in with a DEV-project fixture; the stub answers {shapes}, a missed match would be a real read by a Pro account on production account. Same reason as checkout and arena-alert-resilience. It also signs in with a DEV-project fixture, which is not a production account at all.',
  'draw-structure-menu': 'CLICKS Draw Structure, a CAPPED AI route - safe only while the route stub matches; signs in with a DEV-project fixture. Same reason as draw-structure-labels-render.',
  'dry-powder-language-86': 'signs in as the A fixture (a dev-project account that does not exist on production) and stands in for the dry powder routes; row 86; dispatch-only',
  'entitlement-unknown': 'depends on a QA seam that is dead on a production build',
  'entitlements': 'writes on purpose: asserts and resets pinned entitlement state',
  'failing-text-2731': 'signs in with a DEV-project fixture (not a production account) and drives a journal read that is route-stubbed to fail; its stand-in answers the one trade POST so nothing reaches the database, but a missed route match would write a real journal row. Also forces kline reads to fail, which against production would show a failure to real visitors.',
  'feed-down-notice': 'blocks every price source and signs in the Pro fixture; a local-build check (AUD-15)',
  'grokchat-selection-without-arena-visit': 'writes on purpose: PATCHes strategy_selection',
  'hotfix-three': 'writes on purpose: PATCHes the fixture account saved selection to set up and restore the strategy menu cells',
  'indicator-param-canvas': 'writes on purpose: PATCHes indicator params',
  'label-length-390': 'injects production label values into the /api/labels response to measure layout under copy that only exists on production (#675). Pointless against production, which already serves those strings, and it signs in as the Pro fixture. A layout probe rather than a regression test',
  'landing-honest-states': 'forces the Binance and Coinbase reads to fail or to answer from stubs to see the landing missing-reading states (#2246); meaningless against production, where the reads work. Anonymous, reads only.',
  'landing-vwap-loading': 'intercepts the public landing page /api/market/snapshot read (delay, 500, ok then 500) to prove the hero never labels a loading figure Unavailable. Signed out, no write; excluded because it deliberately interposes on a production route and waits out a real 3-minute poll interval, neither of which belongs in a production read-only run.',
  'lcp-3654': 'signs in as the B fixture on the throwaway local database and loads the upgrade page three times per width; local-database runs only.',
  'maintenance-race-3619': 'P5a on a runner build: holds a market read, stubs the config answer as maintenance, releases the read and counts what the app asks next; read-only, the answers are stubbed, dispatch-only',
  'nav-v-cases': 'the owner navigation cases V1-V12, P1-P5 and the maintenance controls on a runner build: signs in as the A and B fixtures and drives pages; read-only on the server (the config answer is stubbed); dispatch-only',
  'nav-windows': 'V5, V6 and V7 of the navigation cases (Arena tab, coin picker, windows closed by Back) on a runner build: signs in as the A and B fixtures and drives pages; no server write, never run on production.',
  'news-honesty-3665': 'signed out; the news answers are stood in by page routes; reads /news in a browser; writes nothing; local-database runs only.',
  'news-ticker-buttons-3527': 'signed out; answers the news read from a fixture row inside the browser and measures the ticker bar; writes nothing anywhere.',
  'no-trade-box-3650': 'signs in as the A fixture and serves crafted candles through a page route on the throwaway local database (a dev-project account that does not exist on production); local-database runs only.',
  'offline': 'writes on purpose: POSTs while offline',
  'onboarding': 'writes on purpose, and is the strongest exclusion here: it RESETS fixture B\'s lhq_dev_user_onboarding and lhq_dev_user_settings rows to a pre-onboarding state, walks the wizard, then restores them. Against production that would wipe and rewrite a real account\'s onboarding and profile. It is additionally self-fenced - the spec skips unless QA_FIXTURE_RESET is set, and the reset asserts the Supabase ref is the dev project (wdtjhrilakoitfcezxpx) and refuses any other - but it is listed here because the classification guard is the layer that does not depend on remembering either of those.',
  'onboarding-flash-3517': 'signs in as the A fixture (a dev-project account that does not exist on production); an expired session answered late, a new account and a failed onboarding read, with a MutationObserver on the Arena and the setup screen (#3517); dispatch-only (QA_SWEEP).',
  'onboarding-load-failure': 'writes on purpose: PATCHes onboarding state',
  'ops-admit': 'needs admin fixtures',
  'prices-3654': 'signs in as the B fixture on the throwaway local database and writes the founding-places rows of that database (put back); local-database runs only.',
  'prices-3654b': 'signs in as the B fixture on the throwaway local database and writes the founding-places rows of that database (put back); local-database runs only.',
  'settings-real-pro-3654': 'sends signed practice Whop payments to the local build webhook route and signs in as the B fixture on the throwaway local database; the B row is put back; local-database runs only.',
  'sr-tags-3631': 'signs in as the A fixture and serves recorded candles through a page route on the throwaway local database; local-database runs only.',
  'upgrade-no-links-3667': 'needs a runner build with no server-side Whop plan links (workflow input no_links); signs in as the B fixture on the throwaway local database; writes nothing; local-database runs only.',
  'upgrade-top-3654': 'signs in as the B fixture on the throwaway local database, reads the upgrade page and plays its example read; writes the founding-places rows of that database; local-database runs only.',
  'wake-3652': 'moves the page clock forward and waits about a minute for the panel to read again, nine cells of that; local-database runs only',
  'backup-verify-3534': 'makes a private bucket on the throwaway local storage, writes and removes files in it, and calls the backup route there; local stack only (workflow input storage=true)',
  'pay3583-d5-checkout-return': 'signs in as the A and B fixtures and stubs the subscription and entitlement reads; local stack only',
  'pay3583-d6-sign-in-again': 'creates and removes a throwaway account on the runner local Auth and sets its sign-in back with psql; local stack only',
  'pay3583-d7-refund-cap': 'writes a usage row on the runner local database and calls the give-back function with the local service key; local stack only',
  'pay3583-direct-write': 'signs in as the A fixture and writes probe rows on the runner local database; local stack only',
  'pay3594-owed-mail': 'writes and deletes rows in the LOCAL runner database only (throwaway accounts and webhook event rows) and runs the owed-mail job with recorder senders; skips unless the app points at 127.0.0.1 / localhost',
  'payment-failed-banner-local': 'writes two rows for fixture account A with the LOCAL stack service key and puts them back; skips unless the app points at 127.0.0.1 / localhost and holds that key, so it can never write to the dev or production project.',
  'plan-badge-same-user-auth-event': 'signs in as BOTH a Pro and a free account: needs two production accounts',
  'rsi-reversal-hover-390': 'signs in as the A fixture (a dev-project account that does not exist on production); hovers the reversal markers of the runner synthetic candles',
  'scanner-cells': 'forces the Binance reads to answer 429 and closes every Binance socket in the browser to reproduce the dev/staging condition (#2245); meaningless against production, where the address is allowed. Anonymous, reads only, nothing billed.',
  'settings-cog': 'signs in as the B fixture (a dev-project account that does not exist on production); a local-build check (#3416)',
  'settings-reload-survives-failed-save': 'writes on purpose: saves settings',
  'settings-saves-one-at-a-time': 'writes on purpose: saves settings as a signed-in fixture account',
  'settings-w1-stale-reread': 'signs in as the B fixture (a dev-project account that does not exist on production) and edits and restores its Account size on a runner build; dispatch-only',
  'setup-chip-steady': 'signs in as the A fixture (a dev-project account that does not exist on production); a local-build check (#3439)',
  'signed-in-audit': 'signs in as the A and B fixtures (dev-project accounts that do not exist on production); a local-build audit of the signed-in pages (PM 2026-12-22)',
  'signoff-shots': 'signs in as BOTH the Pro and the Free fixture (DEV-project accounts that do not exist on production) and shoots /arena for PM visual sign-off, with the account email blurred and masked. No write, but it is a qa evidence capture, and a production account on screen in a public artifact is the exclusion.',
  'signout-resilience': 'writes on purpose: PATCHes settings and signs out',
  'site-sweep-app-free': 'the whole-site sweep as the Free fixture account: there is no such account on production',
  'site-sweep-app-pro': 'the whole-site sweep as the Pro fixture account: there is no such account on production',
  'site-sweep-ops': 'turns a normal fixture account away from /ops and /admin: there is no such account on production',
  'state-matrix': 'signs in as free, Pro, trial AND admin across 60 cells: needs four production accounts, one of them an admin, and `needs` describes a single tier. Same reason as plan-badge-same-user-auth-event and ops-admit, and the admin half is the stronger one - signing in as an administrator on production to measure layout is not something an allowlist should permit by default. It writes nothing and classifies clean, so the exclusion is about the accounts rather than the code',
  'str-drawings': 'signs in as the Pro fixture (a DEV-project account that does not exist on production) and picks each of the 16 strategies on a deployed non-production build to count drawings; not a production spec.',
  'strategy-call-currency-3520': 'signs in as the A fixture (a dev-project account that does not exist on production); HK$ versus $ in the strategy call box, header and every tab on a Hong Kong and a dollar coin (#3520); dispatch-only (QA_SWEEP).',
  'strategy-panel-entitlement-unknown': 'depends on a QA seam that is dead on a production build; also PATCHes settings',
  'strategy-panel-preload-race': 'writes on purpose: PATCHes strategy_selection',
  'telegram-undo-3622': 'signs in as the A fixture and writes a made-up telegram_chat_id on the throwaway local database (a dev-project account that does not exist on production); local-database runs only.',
  'terms-termination-refund-3531': 'expects the rows of migration 20261223b, which production does not have until PM applies it; read-only GETs, judged on the runner database after apply-label-migrations (#3531)',
  'tick-1651-staging': 'signs in as the A fixture (a DEV-project Pro account that does not exist on production) and times /research and /dashboard on staging; read-only but meaningless against production',
  'timezone-sync-settings-ready': 'writes on purpose: PATCHes timezone',
  'tradfi-caveat-render': 'signs in with a DEV-project fixture and WRITES: A3 creates a BTC price alert and removes it again (A2 asserts a refused POST creates nothing). Not a production account.',
  'undo-delete-3625': 'signs in as the A fixture and writes made-up price alerts and evidence rows on the throwaway local database (a dev-project account that does not exist on production); local-database runs only.',
  'upgrade-pending-late': 'signs in as the A and B fixtures (dev-project accounts that do not exist on production); a local-build check (#3445, 142y)',
  'upgrade-plan-link': 'signs in as the A and B fixtures (dev-project accounts that do not exist on production); a local-build check (#3422)',
  'upgrade-purchase-marker': 'signs in as BOTH the Pro and the non-Pro fixture, so two production accounts, and `needs` describes a single tier - same reason as plan-badge-same-user-auth-event and state-matrix. The fixtures are DEV-project accounts, which are not production accounts at all. It also drives /upgrade with ?purchase=whop and ?status=canceled, the post-checkout return URLs: against production that is a real payer-facing page reached with a fabricated marker, and S2 deliberately proves a Pro account gets bounced, which on production means redirecting a real signed-in visitor. (This said ?status=succeeded until 2026-11-10 and the spec never drove it - `succeeded` appears there only in H1\'s comment, recording that it renders NO banner, which is why the cell uses `canceled` instead. The exclusion does not turn on which parameter it is, so the reason held while the citation was wrong; corrected because an exclusion note is read as a description of what the spec does.) It writes nothing and classifies clean; the exclusion is about the accounts and the URLs.',
  'rows-3656': 'signs in as the A fixture on the throwaway local database (a dev-project account that does not exist on production); serves generated or recorded data through page routes; writes nothing; local-database runs only.',
  'pics-3656': 'signs in as the A fixture on the throwaway local database (a dev-project account that does not exist on production); serves generated or recorded data through page routes; writes nothing; local-database runs only.',
  'chart-hover-box-390': 'signs in as the A fixture on the throwaway local database (a dev-project account that does not exist on production); serves generated or recorded data through page routes; writes nothing; local-database runs only.',
  'news-sources-shift-1185': 'serves a news list and a sources answer through page routes on a runner build; signed out; writes nothing; local-database runs only.',
  'cvd-3657': 'signs in as the A fixture on the throwaway local database and clicks the Quick read button with the AI stubbed (route stub, fenced); the server answers the exchange reads from the runner stand-in; writes nothing; local-database runs only.',
  'arena-label-gap-1228': 'signs in as the A fixture on the throwaway local database and opens the Arena on hand-made candles served by a route (no network); writes nothing; local-database runs only.',
  'strategy-save-persists-1228': 'signs in as the A fixture on the throwaway local database, picks one strategy (the saved strategy is put back), reads two columns and reloads; local-database runs only.',
  'tips-3657': 'signs in as the A fixture on the throwaway local database; hovers a tooltip; writes nothing; local-database runs only.',
  'bybit-pause-wait-3668': 'RUNNER-ONLY: needs the stand-in that refuses Bybit candle reads and a control file under qa/; its last cell starts a 30 s stop of every Bybit call on the server it runs against. Skips unless QA_BYBIT_PAUSE_STANDIN and QA_BYBIT_PAUSE_ARMED are set, so a hosted site never meets it.',
  'ai-pool-sql-1630': 'WRITES ON PURPOSE to the throwaway local database (a DEV-block migration applied, throwaway auth users, subscription rows and ledger rows, all removed at the end); local stack only; it skips unless the app points at 127.0.0.1',
  'settings-plans-gaps': 'WRITES ON PURPOSE to the throwaway local database (signed practice payments for five plans, the founding-places rows, the free fixture account\'s subscription row, all put back at the end) and posts SIGNED practice webhooks; local stack only',
  'whop-2962-proof': 'WRITES ON PURPOSE to the throwaway local database (practice payment, failed renewal, the free fixture account\'s subscription row put back at the end) and posts SIGNED practice webhooks to the runner build with a stood-in mail sender; local stack only (skips unless the app points at 127.0.0.1 and holds the local service key).',
  'upsell-count-2514': 'counts the upsell strings for the Free and Pro fixtures, which exist on the dev project only; staging and CI',
  'whale-labels-i1': 'signs in as the A fixture (a dev-project account that does not exist on production) and stands in for the exchange sockets; rows 65 and 66; dispatch-only',
  'whop-no-outbound': 'counts requests to Whop hosts from a runner build with fake checkout links and signs in as the A and B fixtures; dispatch-only, local database',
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
