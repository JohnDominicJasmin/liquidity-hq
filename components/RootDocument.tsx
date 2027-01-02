import localFont from 'next/font/local';
import Script from 'next/script';
import type { Viewport } from 'next';
import '../app/globals.css';
import AppShell from './AppShell';
import StructuredData from './StructuredData';
import { organizationGraph } from '@/lib/structuredData';
import { SUPPORTED_LOCALES } from '@/lib/i18n/dictionaries';
import { AVAILABLE_LOCALES } from '@/lib/locales';
import { NOTICE_HOLD_KEY, NOTICE_HOLD_SKIP_PATHS } from '@/lib/noticeHold';
import { INACTIVITY_MS, LAST_ACTIVE_KEY } from '@/lib/authSession';
/* the saved strategy reserves the call box's height before paint only if the registry still has it: a removed strategy (channel, 2026-12-28) is "Let the read choose" */
import { STRATEGY_IDS } from '@/lib/strategies';

/* THE ONE <html>/<body> FOR THE WHOLE APP, shared by both root layouts (#1740 item 2).
 *
 * There are two root layouts now - app/(main)/layout.tsx and app/(intl)/[locale]/layout.tsx - because
 * `<html lang>` has to differ between them and only a ROOT layout renders <html>. Everything below is
 * identical for both, so it lives here rather than in two copies that drift: the fonts, data-theme,
 * data-design, both suppressHydrationWarning sites, the three beforeInteractive scripts, the
 * organization graph and AppShell.
 *
 * `lang` is the ONLY thing a caller varies. If a second attribute ever needs to differ, add a prop -
 * do not fork the file. */

// Self-hosted, previously next/font/google.
//
// next/font/google downloads the font files from fonts.gstatic.com AT BUILD TIME, which quietly made
// every build - including CI and every Render deploy - dependent on Google being reachable. It bit twice
// on 2026-08-04, both times failing the whole build with "Failed to fetch `Figtree` from Google Fonts"
// and both times passing on a retry. A deploy that fails for reasons unrelated to the code is worth
// removing outright, and CI has no retry.
//
// The files in app/fonts are the exact latin-subset woff2s next/font/google was fetching (Figtree v9
// variable 300-900, IBM Plex Mono v20 at 400/500/600/700), pulled from the same gstatic URLs its CSS
// resolves to. Both families are OFL-licensed, so redistribution here is permitted. Only the latin
// subset is included, matching the previous `subsets: ['latin']`.
//
// display: 'swap' matches next/font/google's default, so first-paint behaviour is unchanged.
const figtree = localFont({
  src: [{ path: '../app/fonts/figtree-latin-var.woff2', weight: '300 900', style: 'normal' }],
  variable: '--font-sans',
  display: 'swap',
  /* NOT PRELOADED (speed audit): the whole app runs data-design="terminal", which points --font-sans at IBM Plex Sans, so no text uses this face. A preload link made every first paint fetch its 20 KB at high priority, ahead of the stylesheet's own needs, on the slowest connections. The @font-face stays, so a page that does reference it still loads it on demand. */
  preload: false,
});

/* IBM Plex Sans, for the Monochrome Terminal redesign (#413).
 *
 * NOT wired to --font-sans. It exposes --font-sans-terminal, and [data-design="terminal"] in
 * globals.css points --font-sans at it.
 *
 * ONE VARIABLE FILE, not four statics like the mono below. Google Fonts serves IBM Plex Sans v23 as a
 * variable face - all four requested weights resolve to the same URL - so 400-700 comes from 45KB
 * instead of four files. OFL, so redistribution here is permitted. Owner approved the download on #413. */
const plexSans = localFont({
  src: [{ path: '../app/fonts/plex-sans-latin-var.woff2', weight: '400 700', style: 'normal' }],
  variable: '--font-sans-terminal',
  display: 'swap',
  /* A FALLBACK WITH THE SAME WIDTHS ON EVERY SYSTEM (PM, 3 Jan 2027: the Arena header and the cookie line moved when the web font arrived, on a Linux browser).
     next/font's own matched fallback reads only local("Arial"), which Linux and Android do not have, so there the unmatched system font was drawn first.
     'LHQ Plex Sans Fallback' (app/globals.css) carries the same size-adjust and ascent / descent overrides next/font computes for this file, and also tries
     Arial's metric twins (Liberation Sans, Arimo), which take the same values. */
  adjustFontFallback: false,
  fallback: ['LHQ Plex Sans Fallback', 'LHQ Plex Sans Fallback Roboto'],
});

const plexMono = localFont({
  src: [
    { path: '../app/fonts/plex-mono-latin-400.woff2', weight: '400', style: 'normal' },
    { path: '../app/fonts/plex-mono-latin-500.woff2', weight: '500', style: 'normal' },
    { path: '../app/fonts/plex-mono-latin-600.woff2', weight: '600', style: 'normal' },
    { path: '../app/fonts/plex-mono-latin-700.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-mono',
  display: 'swap',
  /* MONOSPACE FOR FIGURES ONLY (owner-approved polish, #2875): the face is offered for digits and $ % + and the minus sign, so prices
     and columns still line up; every other character falls through to the body face, wherever a style asks for var(--font-mono). Not the comma or the period: the monospace ones are a full
     figure wide and read as a space before the mark ("Live read , BTC"). */
  declarations: [{ prop: 'unicode-range', value: 'U+0024-0025, U+002B, U+0030-0039, U+2212' }],
  /* 'LHQ Plex Mono Fallback' (app/globals.css): a system monospace face at Plex Mono's width for the figures while this file loads (PM, 3 Jan 2027) */
  fallback: ['LHQ Plex Mono Fallback', 'var(--font-sans-terminal)', 'system-ui', 'sans-serif'],
  adjustFontFallback: false,
});

/* Shared by both root layouts. A root layout's viewport does not inherit from anywhere, so without this
   the second root would silently lose themeColor. */
export const rootViewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Matches the app's real body background (app/globals.css) - was #0d0d0d, a stale value from before
  // the icon redesign that public/manifest.json also had and got corrected there but was missed here.
  themeColor: '#06070a',
};

/* Every root layout needs this. Without it, relative URLs in openGraph.images resolve against whatever
   host issued the request - in production that silently defaulted to localhost:3000 - so every shared
   link's preview image breaks. OG_IMAGES and the [locale] page's `alternates.canonical` are both
   relative, so the intl root needs it exactly as much as the main one. */
export const ROOT_METADATA_BASE = new URL('https://liquidity-hq.com');

export default function RootDocument({ lang, children }: { lang: string; children: React.ReactNode }) {
  /* The landing routes, as a JS array literal for the pre-paint script below. Built here so the
     script shares one source of truth with the router: `app/(intl)/[locale]/page.tsx` generates its
     static params from this same list. */
  const landingPathsJs = JSON.stringify(['/'].concat(SUPPORTED_LOCALES.map(l => '/' + l)));
  /* data-design is a static attribute on <html> (#1111). It used to be resolved from ?design= and
     localStorage by an inline script and by DesignModeProvider; with the current-design markup deleted
     from every page, the only thing that switch could still do was strip the terminal tokens off
     terminal markup. So it is gone, `?design=` no longer does anything, and a stale `lhq-design-mode`
     value in someone's storage is simply never read. */
  return (
    <html lang={lang} data-theme="dark" data-design="terminal" className={`${figtree.variable} ${plexSans.variable} ${plexMono.variable}`} suppressHydrationWarning>
      {/* EARLY ERRORS (#2505, QA early-error fail): the error tracker is imported after the load event, so something has to listen from the very first byte. A next/script with beforeInteractive is emitted as a payload that runs AFTER the app bootstraps, which is too late; this is a raw inline script as the first child of <head>. It keeps the first ten errors and rejections in window.__lhqEarly; instrumentation-client.ts hands them to the tracker once it loads, then sets __lhqEarlyDone so the listener stops. */}
      <head>
        {/* THE LANDING PAGE IS FULL-BLEED FROM THE FIRST PAINT (QA CLS gate on staging, landing at 390: ONE shift of 0.128 at about 1.5 s: `div.lpt-root` [16,70,358,774] -> [0,0,390,844], the page drawn inside the shell's padded frame and the
            frame dropped when hydration ran the effect that adds `body.landing`). The marker is set HERE, before paint, from the address: `/` and the one-segment locale paths (`/ko`, `/zh`, ...: the only locale-prefixed route is the
            landing page, see AppShell). It is a PLAIN inline <script> in the <head>, like the early-error listener above, and NOT a next/script: in the App Router a `beforeInteractive` next/script is queued and runs at hydration start, AFTER the
            first paint (QA's first cell on #2606: data-landing was still unset at DOMContentLoaded). globals.css hides the shell and removes the frame for `html[data-landing]` exactly as it does for `body.landing`.
            The same script marks `html[data-lang="ru"]` from the stored language (lhq_lang_v1; only "ru": a stored "ar" is shown in English, lib/locales.ts resolveOfferedLocale, so it gets no marker) so a phone-width chart toolbar can reserve the three rows the long Russian labels need from the first paint (QA, #2602: ru at 360 px is a
            3-row toolbar once the labels land, +0.24 on the first-ever Russian load when the page is still English at first paint). */}
        {/* THEME AND SESSION HINT, BEFORE FIRST PAINT (QA read on #2606: at DOMContentLoaded AND at the first animation frame `data-theme` was still `dark` for a stored light theme (a dark flash on every load of every light-theme user) and
            `data-sess` / `data-strat` / `data-strat-none` were unset for a signed-in visitor with cached settings: they appeared about 3 s later). Both were `beforeInteractive` next/script blocks, which the App Router queues and runs at hydration start,
            AFTER the first paint, so every pre-paint hint of #2584 (the usage-meter and strategy call box reserves) and the theme were applied late. They are plain inline <script> tags in the <head> now, like the landing marker below.
            theme-init mirrors lib/theme.ts's getStoredTheme(): an explicit localStorage choice wins, otherwise the device's prefers-color-scheme. session-hint: see the notes at its original place in this file's history (#1263, #2584):
            it marks <html data-sess="1"> when a Supabase auth-token key holds a value, `data-strat="1"` when the cached settings hold a strategy, `data-strat-none="1"` when they say none. It decides nothing about access. */}
        <script id="theme-init" dangerouslySetInnerHTML={{ __html: `(function(){try{var t=localStorage.getItem('theme');if(t!=='light'&&t!=='dark'){t=window.matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';}document.documentElement.setAttribute('data-theme',t);}catch(e){}})();` }} />
        {/* THE NEWS BAR'S ROOM, HELD FROM THE FIRST PAINT (PM, 3 Jan 2027). The Arena makes room for the news bar (--ticker-h, app/globals.css) only once the bar is on
            screen, about a second or more after the load, so the whole Arena moved down 25 px. When this browser saw the bar less than 15 minutes ago and did not
            close it (lhq_ticker_seen_at, written by components/NewsTicker.tsx), html[data-ticker-hold] keeps that room from the first paint; the bar itself, or the
            news read answering without it, ends the hold, and it ends after 10 s at the latest. A first visit, an older visit or a closed bar: nothing held, as before. */}
        <script id="ticker-hold" dangerouslySetInnerHTML={{ __html: `(function(){try{var t=Number(localStorage.getItem('lhq_ticker_seen_at'))||0;if(t>0&&Date.now()-t<900000){var d=document.documentElement;d.setAttribute('data-ticker-hold','1');setTimeout(function(){d.removeAttribute('data-ticker-hold')},10000)}}catch(e){}})();` }} />
        {/* ROW 348: THE NOTICE ROWS' ROOM, HELD FROM THE FIRST PAINT (lib/noticeHold.ts, components/NoticeRows.tsx). When this device remembers rows for the signed-in
            account at this exact window width and in this language, the wrapper keeps their height and --notice-h is set, so neither the page nor the Arena's
            chart moves when the rows arrive. Nothing on "/", the locale landings, the public pages, /ops or /upgrade; any missing or broken value: nothing held. */}
        <script id="notice-hold" dangerouslySetInnerHTML={{ __html: `(function(){try{var p=location.pathname;if(p.length>1)p=p.replace(/\\/+$/,'');if(p==='/'||p===''||p.indexOf('/ops')===0||${JSON.stringify(NOTICE_HOLD_SKIP_PATHS)}.indexOf(p)>=0)return;var g=p.split('/').filter(Boolean);if(g.length===1&&${JSON.stringify(AVAILABLE_LOCALES)}.indexOf(g[0])>=0)return;var ls=window.localStorage,m=JSON.parse(ls.getItem('${NOTICE_HOLD_KEY}')||'null');if(!m||typeof m.uid!=='string'||typeof m.h!=='number'||!(m.h>0)||m.h>400||m.w!==window.innerWidth)return;var l=ls.getItem('lhq_lang_v1');if(${JSON.stringify(AVAILABLE_LOCALES)}.indexOf(l)<0)l='en';if(m.lang!==l)return;var u=null;for(var i=0;i<ls.length;i++){var k=ls.key(i);if(k&&k.indexOf('sb-')===0&&k.indexOf('-auth-token')>0){var t=JSON.parse(ls.getItem(k)||'null');u=t&&t.user&&t.user.id;break;}}if(!u||u!==m.uid)return;var h=document.documentElement,px=Math.ceil(m.h)+'px';h.setAttribute('data-notice-hold','1');h.style.setProperty('--notice-hold',px);h.style.setProperty('--notice-h',px);}catch(e){}})();` }} />
        <script id="session-hint" dangerouslySetInnerHTML={{ __html: `(function(){try{var ls=window.localStorage,h=document.documentElement,s=0;for(var i=0;i<ls.length;i++){var k=ls.key(i);if(k&&k.indexOf('sb-')===0&&k.indexOf('-auth-token')>0&&ls.getItem(k)){s=1;break;}}if(!s)return;h.setAttribute('data-sess','1');try{var pl=ls.getItem('lhq_plan_hint');if(pl==='free'||pl==='pro')h.setAttribute('data-plan',pl);}catch(e){}try{var j=JSON.parse(ls.getItem('lhq_settings_v1')||'null');if(j&&typeof j.arena_strategy==='string'&&j.arena_strategy&&${JSON.stringify([...STRATEGY_IDS])}.indexOf(j.arena_strategy)>=0)h.setAttribute('data-strat','1');else if(j&&typeof j==='object'&&'arena_strategy' in j)h.setAttribute('data-strat-none','1');}catch(e){}}catch(e){}})();` }} />
        <script dangerouslySetInnerHTML={{ __html: `(function(){try{var p=location.pathname.split('/').filter(Boolean);if(p.length===0||(p.length===1&&${JSON.stringify(SUPPORTED_LOCALES)}.indexOf(p[0])>=0))document.documentElement.setAttribute('data-landing','1');}catch(e){}try{var L=localStorage.getItem('lhq_lang_v1');if(L==='ru')document.documentElement.setAttribute('data-lang',L);}catch(e){}})();` }} />
        {/* THE CONSENT BAR IS PAINTED WITH THE PAGE (#2875 item 15): drawn only after the scripts had run, its text was the late largest paint on most slow phone pages. It is in the server HTML and hidden unless this marks that nobody has answered yet. A stored language other than English keeps the old behaviour (drawn once its words are in), so it does not re-wrap; the landing locales carry their own words. */}
        {/* THE HOME PAGE FOLLOWS A SAVED LANGUAGE (PM 2026-12-22, from QA's language audit: a visitor who had chosen ko, zh or ru still got the English landing at "/"). Only the exact path "/", only a language the visitor CHOSE (lhq_lang_v1, which the language menu and the app's picker write): no saved choice, or English, stays here, so a crawler (empty storage, no cookie) and a first visit are untouched. Client side on purpose, never from Accept-Language. replace(), so the Back button does not bounce. */}
        <script id="landing-lang" dangerouslySetInnerHTML={{ __html: `(function(){try{if(location.pathname!=='/')return;var l=localStorage.getItem('lhq_lang_v1');if(l==='ko'||l==='zh'||l==='ru')location.replace('/'+l+location.search+location.hash);}catch(e){}})();` }} />
        <script id="consent-hint" dangerouslySetInnerHTML={{ __html: `(function(){try{var ls=localStorage,c=ls.getItem('lhq_analytics_consent_v1');if(c==='granted'||c==='denied')return;var l=ls.getItem('lhq_lang_v1'),s=location.pathname.split('/')[1];if(!l||l==='en'||${JSON.stringify(SUPPORTED_LOCALES)}.indexOf(s)>=0)document.documentElement.setAttribute('data-consent','ask');}catch(e){}})();` }} />
        <script dangerouslySetInnerHTML={{ __html: `(function(){var q=window.__lhqEarly=[];function k(x){if(!window.__lhqEarlyDone&&q.length<10)q.push(x);}window.addEventListener('error',function(e){k(e&&(e.error||e.message));});window.addEventListener('unhandledrejection',function(e){k(e&&e.reason);});})();` }} />
        {/* THE VISITOR'S WORDS ARE ASKED FOR AT ONCE (#1185). The label provider asks only after the scripts have loaded and run, so a first visit in
            another language showed English for that whole wait plus the download. This starts the same request while the page is still being read;
            components/LabelsProvider.tsx takes the reply over, so there is still one request. English visitors: nothing happens. */}
        <script id="labels-early" dangerouslySetInnerHTML={{ __html: `(function(){try{var l=localStorage.getItem('lhq_lang_v1');if(${JSON.stringify(AVAILABLE_LOCALES.filter(x => x !== 'en'))}.indexOf(l)<0)return;var r=fetch('/api/labels?locale='+l,window.AbortSignal&&AbortSignal.timeout?{signal:AbortSignal.timeout(20000)}:undefined).then(function(x){return x.json()});r.catch(function(){});window.__lhqLabels={locale:l,reply:r};}catch(e){}})();` }} />
      </head>
      {/* No manual apple-touch-icon <link> here - app/apple-icon.png's file convention already
          generates the correct tag automatically. */}
      {/* suppressHydrationWarning on <body>, and it is the CLASS on this line that makes it necessary.
          consent-pending is in the server markup and the beforeInteractive script below removes it
          before React hydrates - deliberately, that is the whole point of #337. So a returning visitor
          hydrates against a <body> whose class React did not write, and React reports it. Nothing is
          broken; React leaves the DOM alone for an attribute mismatch, so the FAB correctly stays
          visible. The warning fired on EVERY page load for everyone who has answered the consent bar,
          and a console error that is wrong every time trains you to scroll past the one that is real.
          Scope is one level deep, so a genuine mismatch inside the tree still reports. */}
      <body className="consent-pending" suppressHydrationWarning>
        {/* #1740 item 4: the publisher, on every page, so a crawler can tie the whole site to one
            entity. Page-specific graphs (FAQPage, Product, BreadcrumbList) are added by the layout of
            the page they describe, not here. */}
        <StructuredData graph={organizationGraph()} />
        {/* A SIGNED-IN VISITOR LEAVES THE LANDING PAGE BEFORE HYDRATION, NOT ~13s AFTER IT
            (#1309 item 12 follow-up). The redirect used to live in a useEffect in
            components/LandingContent.tsx and could not run until React hydrated, and the `user` it
            waited on could not resolve until AuthProvider's getSession settled after that. Measured on
            production: the document finished in ~750ms and the signed-in visitor was still reading
            marketing copy at 13,350ms.

            The 90-SECOND MARGIN IS SUPABASE'S OWN: auth-js treats a session as expired when
            `expires_at * 1000 - Date.now() < EXPIRY_MARGIN_MS`, which is 3 x 30s = 90,000. Using the
            same test means this never redirects on a token the SDK would itself refuse and refresh.
            The stored value is plain JSON (no base64 on localStorage), so `expires_at` is readable
            without the SDK. No redirect loop is possible: /arena renders signed-out with features
            locked rather than bouncing back. CRAWLERS ARE UNAFFECTED - no localStorage token means no
            redirect - which is what protects #1740.

            ONLY THE LANDING ROUTES, AND THE LIST IS DERIVED (#1173). It was three hand-typed paths -
            '/', '/ko', '/zh' - and `ru` was switched on afterwards, so a signed-in visitor on /ru kept
            the full flash this script exists to remove. Nothing failed and nothing could: a missing
            path means the script returns early, which is indistinguishable from a visitor who is not
            signed in. The list now comes from SUPPORTED_LOCALES, so the next locale is covered by
            adding it there and nowhere else. /about, /faq and the rest still have no such redirect and
            must not gain one.

            ONE KEY'S PARSE FAILURE NO LONGER ABORTS THE SCAN. A big session is stored CHUNKED -
            `...-auth-token.0`, `.1` - which lib/authSession.ts's authTokenKeys documents and matches on
            purpose. Those chunks hold JSON fragments, so `JSON.parse` throws on them; the try/catch
            used to wrap the whole loop, so one chunk key silently ended the search for every other key
            and the visitor saw the flash. The parse is now per key, with `continue`.

            THE 7-DAY INACTIVITY WINDOW IS CHECKED TOO, from the same constant AuthProvider enforces
            (lib/authSession.ts). Without it this redirected a visitor the app was about to sign out:
            no loop - /arena renders signed-out with features locked rather than bouncing back - but
            they landed on a locked Arena instead of the page they asked for. An absent timestamp does
            not block, matching isSessionExpired's "first visit or cleared - let Supabase decide".

            A REFRESHABLE SESSION COUNTS AS SIGNED IN, AND THIS IS THE FLASH THE OWNER ACTUALLY SEES
            (#1173, PM audit). The first version of this gated the redirect on the ACCESS token being
            live by >90s. But a returning visitor after an hour has an EXPIRED access token and a
            VALID refresh token - supabase-js refreshes it on load - so the gate returned early and
            React spent 1-2s doing that refresh on the marketing page: exactly the report. A session
            with a refresh_token is a signed-in visitor, whatever the access token's state, so its
            presence is what triggers the redirect now; the >90s access-token test is kept only as a
            second way in for the rare session that somehow has no refresh_token. /arena handles even
            a fully dead session without looping (it renders signed-out), so erring toward redirect is
            safe. supabase-js (@supabase/auth-js 2.106.2) stores the whole session - access AND
            refresh tokens, expires_at - as ONE JSON value at the base '-auth-token' key for the
            localStorage adapter (setItemAsync -> storage.setItem, no chunking); the '.0'/'.1' chunk
            keys authTokenKeys also matches are a cookie/SSR artifact, not something written here, so
            there is no chunk-only session to reassemble. The per-key parse with `continue` stays as
            the guard for a stray chunk key from some other context. */}
        <Script id="landing-signed-in-redirect" strategy="beforeInteractive">
          {`(function(){try{var p=location.pathname.replace(/\\/+$/,'')||'/';if(${landingPathsJs}.indexOf(p)<0)return;var ls=window.localStorage;var la=null;try{la=ls.getItem(${JSON.stringify(LAST_ACTIVE_KEY)});}catch(e){}if(la!==null&&Date.now()-Number(la)>${INACTIVITY_MS})return;for(var i=0;i<ls.length;i++){var k=ls.key(i);if(!k||k.slice(0,3)!=='sb-'||k.indexOf('-auth-token')<0)continue;var s=null;try{s=JSON.parse(ls.getItem(k)||'null');}catch(err){continue;}if(!s)continue;var hasRefresh=typeof s.refresh_token==='string'&&s.refresh_token.length>0;var liveAccess=typeof s.expires_at==='number'&&s.expires_at*1000-Date.now()>90000;if(hasRefresh||liveAccess){location.replace('/arena');return;}}}catch(e){}})();`}
        </Script>
        {/* CONSENT DECIDED BEFORE HYDRATION (#337), with the #326 net behind it.
            body.consent-pending hides the Ask AI FAB outright and was removed only by a useEffect in
            CookieConsent - so the button waited on React, and QA measured a first-time mobile visitor
            going ~2s with no button. This reads the stored consent answer before hydration, so a
            returning visitor gets the class cleared in the same tick as first paint. A genuine
            first-time visitor still waits, and SHOULD: the banner is about to appear and the FAB would
            be shoved by it. The 3s timeout stays as the #326 net for the case it was written for -
            the class never being cleared at all because React did not run. Deliberately NOT React:
            the failure being guarded against is React not running. */}
        <Script id="consent-pending-failsafe" strategy="beforeInteractive">
          {`(function(){var b=document.body;function go(){try{var v=localStorage.getItem('lhq_analytics_consent_v1');if(v==='granted'||v==='denied'){b.classList.remove('consent-pending');}}catch(e){}try{setTimeout(function(){try{b.classList.remove('consent-pending');}catch(e){}},3000);}catch(e){}}try{go();}catch(e){}})();`}
        </Script>
        {/* beforeInteractive - injected into the initial server HTML and runs before hydration, so
            data-theme is correct before first paint (no flash of the wrong theme). Mirrors
            lib/theme.ts's getStoredTheme(): explicit localStorage choice wins, otherwise follow the
            device's prefers-color-scheme. */}
        {/* A STORED SESSION IS KNOWN BEFORE FIRST PAINT (arena layout shift, #1263). The session lives in localStorage, so the server cannot know it and the page used to learn it 1-2 s after paint: the usage meter's
            slot (43 px) then appeared above the chart and pushed the workspace down (QA, deployed qa 5b9d1ad: +0.044 at 1280, +0.050 at 390 on EVERY signed-in load). This marks <html data-sess="1"> in the
            initial server HTML's own script, before paint and before hydration, when a Supabase auth-token key holds a value, and globals.css reserves the slot for it (`.usage-meter-host`). A visitor with no
            stored session gets no reserve and no shift. `data-strat="1"` is set too when that session's locally cached settings (lhq_settings_v1, written on every settings change and every sign-in read) hold a saved Arena
            strategy, so the strategy call box's height is reserved from the first paint as well (`.strat-call-host`). It decides nothing about access: it only sets a layout hint, and a dead stored session collapses the reserve once, which is the rare case.
            When the cached settings say NO strategy is saved (`arena_strategy` present and empty), `data-strat-none="1"` is set before paint instead, so the signed-in reserve (globals.css, the data-sess rule) is never
            drawn and then removed when the settings load (#1263: signed in, no saved strategy, 360 RU, CLS 0.221). StrategyPanel removes it again if the loaded settings do hold a strategy. */}
        {/* session-hint: moved to the <head> as a plain script (see the block at the top of <head>). */}
        {/* theme-init: moved to the <head> as a plain script (see the block at the top of <head>). */}
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
