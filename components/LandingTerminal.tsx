'use client';
/* The landing page (`/`, `/ko`, `/zh`, `/ru`). Redesigned with Hallmark (owner request, 2026-12-07); styles are in ./landing.css, all scoped to .lpt-root.
 *
 * Live-read panel data: BTC at the default read, reusing the same deterministic signal computations the dashboard shows
 * (computeSqueezeScore for verdict and confidence, classifyFunding for the funding row). */
import { Fragment, useState, useEffect, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useMarket, COIN_DEC, fmtPrice, classifyFunding, computeSqueezeScore } from '@/lib/marketStore';
import { useOI1h, oi1hSignal } from '@/lib/useOI1h';
import { oiTrend1h } from '@/lib/oiTrend1h';
import BrandMark from '@/components/BrandMark';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import LandingTicker from '@/components/LandingTicker';
import type { LandingDict, Locale } from '@/lib/i18n/dictionaries';
import { FREE_PLAN_FEATURES, PRO_PLAN_FEATURES } from '@/lib/planFeatures';
import { interpolate } from '@/lib/labels';
import { SUPPORT_EMAIL, SUPPORT_MAILTO } from '@/lib/supportContact';
import './landing.css';

interface Props {
  dict: LandingDict;
  locale: Locale;
  dir: 'ltr' | 'rtl';
  /** The AI-processor disclosure, from the legal key (lib/legalDefaults.ts), passed by the server page. */
  aiAnalysisBody: string;
}

/* Required by landing.md's own Layout section: "Select with
 * useSyncExternalStore over matchMedia... and render one tree." A plain
 * useState+useEffect resize hook (components/MagicBento.tsx's useMobile)
 * defaults to desktop on first render even on a mobile device, so the
 * wrong tree mounts briefly - useSyncExternalStore reads the real value
 * synchronously on the client instead of after a post-mount effect. */
function subscribeViewport(cb: () => void) {
  const mql = window.matchMedia('(min-width: 768px)');
  mql.addEventListener('change', cb);
  return () => mql.removeEventListener('change', cb);
}
function getViewportSnapshot() { return window.matchMedia('(min-width: 768px)').matches; }
function getServerViewportSnapshot() { return true; }
function useIsDesktop() {
  return useSyncExternalStore(subscribeViewport, getViewportSnapshot, getServerViewportSnapshot);
}

const LIVE_READ_COIN = 'btc' as const;

function EmptyValue() { return <span style={{ color: 'var(--txt2)' }}>-</span>; }

const FEATURE_ROUTES = ['/arena', '/settings', '/briefing', '/news', '/dashboard', '/scanner'];

/* A real screen of the product, one file per theme and width (public/landing). CSS shows the theme in use; a hidden lazy image is not fetched. */
function Shot({ page, caption }: { page: 'arena' | 'scanner' | 'dashboard'; caption: string }) {
  return (
    <figure className={`lp-shot lp-shot-${page}`}>
      {(['dark', 'light'] as const).map(theme => (
        <picture key={theme} className={`lp-shot-${theme}`}>
          <source media="(max-width: 599px)" srcSet={`/landing/${page}-390-${theme}.png`} width={390} height={844} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/landing/${page}-1280-${theme}.png`} alt={caption} width={1280} height={800} loading="lazy" decoding="async" />
        </picture>
      ))}
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

function LiveReadPanel({ dict }: { dict: LandingDict }) {
  const { store } = useMarket();
  const d = store.coins[LIVE_READ_COIN];
  const oi1h = useOI1h(LIVE_READ_COIN);

  /* THE CLOCK IS THE CLIENT'S, AND IT TICKS (#1651).

     It is the visitor's own wall clock, set only after mount: `new Date()` in the markup ran on the SERVER during the first render, so a visitor in another timezone briefly saw the server's time.

     IT USED TO BE READ ONLY WHEN THIS COMPONENT RE-RENDERED, which is whenever the market store updates. A quiet or throttled store (a background or idle tab, a slow feed) meant no re-render, so the line could sit an hour
     behind real time on the front page (QA: 16:50 at about 17:55Z). It now has its own state, refreshed every 30 seconds and the moment the tab becomes visible again, so what it shows is never more than about
     half a minute old. The timer is cleared on unmount and costs one tiny re-render of this panel per tick. A ticking clock over a DEAD feed would read as a live stamp, so it is left blank while the price read has failed with nothing delivered (store.pricesFailed). (The better label would be the data's own as-of time; the store does not keep the snapshot's `ts`, which is
     provider plumbing and a separate item.) */
  const [clockMs, setClockMs] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setClockMs(Date.now());
    tick();
    const iv = setInterval(tick, 30_000);
    const onVisible = () => { if (!document.hidden) tick(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', onVisible); };
  }, []);
  const sq = computeSqueezeScore(d);

  /* DESIGN A (#1651): the verdict needs all THREE inputs present (funding, long/short, taker flow),
     not just the >=2-signal direction gate. While fewer have arrived, the big verdict line and the
     confidence bar are withheld and the Setup row below shows the score with an "N of 3 signals"
     note instead - so a partial reading on the public hero never reads as a final call, and the
     panel still fills from the first signal rather than blanking until everything lands (the #2144
     failure this replaces). It counts whatever arrived, so it assumes nothing about which inputs
     the landing happens to receive. */
  const setupComplete = sq.signalsPresent === 3;
  const setupPartial = d != null && sq.signalsPresent >= 1 && !setupComplete;
  const shownDir = setupComplete ? sq.dir : 'NEUTRAL';
  const verdictCol = shownDir === 'SHORT_SQ' ? 'var(--green)' : shownDir === 'LONG_LIQ' ? 'var(--red)' : 'var(--txt2)';
  const lr = dict.liveRead;
  const verdictText = shownDir === 'SHORT_SQ' ? lr.verdict.bullish : shownDir === 'LONG_LIQ' ? lr.verdict.bearish : lr.verdict.noRead;
  const hasConfidence = shownDir !== 'NEUTRAL';

  /* LOADING IS NOT A READING (#1651). Until the snapshot read has answered, a missing figure is simply
     not here yet: the row shows a dash and NO note. "Unavailable" / "No data" are only true once the read
     has finished (ok without this figure) or failed. */
  const snapshotLoading = store.snapshotStatus === 'loading';
  const price = d?.price ?? null;
  const vwap  = d?.vwap ?? null;
  const vwapAbove = vwap != null && price != null ? price > vwap : null;
  const vwapCol = vwapAbove === null ? 'var(--txt)' : vwapAbove ? 'var(--green)' : 'var(--red)';

  const oiTrendTxt: Record<string, { txt: string; col: string }> = {
    strong_up:   { txt: lr.oiTrend.strong_up,   col: 'var(--green)' },
    strong_down: { txt: lr.oiTrend.strong_down, col: 'var(--red)' },
    weak_up:     { txt: lr.oiTrend.weak_up,     col: 'var(--txt)' },
    weak_down:   { txt: lr.oiTrend.weak_down,   col: 'var(--txt)' },
  };
  /* THE SAME HOUR AS THE "OI 1h" ROW BELOW (#1185, PM audit 2026-11-17: "OI trend: Strong up" beside "OI 1h: -1.23%, short covering"): when the 1h samples carry both the OI and the price change, the trend word comes from them; the store's trend is the fallback while they do not. */
  const oi1hBoth = oi1h.pct != null && oi1h.pricePct != null;
  const oiTrendFrom1h = oi1hBoth ? oiTrend1h(oi1h.pct, oi1h.pricePct) : null;
  const oiRow = oi1hBoth ? (oiTrendFrom1h ? oiTrendTxt[oiTrendFrom1h] : null) : (d?.oiTrend ? oiTrendTxt[d.oiTrend] : null);

  const fr = d?.fundingRate;
  const frInfo = fr != null ? classifyFunding(fr) : null;
  const frCol = frInfo && (frInfo.band === 'heavyPos' || frInfo.band === 'mildPos') ? 'var(--red)' : 'var(--txt)';

  const cbPct = store.cbPremiumPct;
  const cbCol = cbPct == null ? 'var(--txt)' : cbPct >= 0.05 ? 'var(--green)' : cbPct <= -0.05 ? 'var(--red)' : 'var(--txt)';

  /* #1613: the trend text must come from the SAME hour as the % beside it, so it is derived from the 1h samples, not from the store's oiTrend (another window). */
  const oi1hTrendKey = oiTrend1h(oi1h.pct, oi1h.pricePct);
  const { col: oi1hColRaw } = oi1hSignal(oi1h.pct, oi1hTrendKey);
  /* The note beside the OI 1h figure, in the visitor's language: the same decision tree as `oi1hSignal` (lib/useOI1h.ts), keyed to the dictionary instead of its English strings. */
  const oi1hTxt = oi1h.pct == null ? '' : (() => {
    const trendTxt = oi1hTrendKey === 'strong_up' ? lr.oi1h.newLongs : oi1hTrendKey === 'strong_down' ? lr.oi1h.newShorts : oi1hTrendKey === 'weak_up' ? lr.oi1h.shortCover : oi1hTrendKey === 'weak_down' ? lr.oi1h.longExits : null;
    const pos = oi1h.pct > 0;
    if (Math.abs(oi1h.pct) >= 10) return trendTxt ?? (pos ? lr.oi1h.spikeUp : lr.oi1h.spikeDown);
    return trendTxt ?? (Math.abs(oi1h.pct) < 2 ? lr.oi1h.stable : pos ? lr.oi1h.rising : lr.oi1h.unwinding);
  })();
  const oi1hCol = oi1h.pct == null ? 'var(--txt2)' : oi1hColRaw;

  /* A MISSING READING SAYS WHICH KIND OF MISSING (#1651): an ellipsis while it is still coming, the localized word once it is not, never a bare dash. The words are the landing
     dictionary's, not the label table's (#1889). Entry/Stop/Target keep the design's em dash: they are not a feed. */
  const feedPending = store.scannerFeed.universe === 'pending' || snapshotLoading;
  const evidence: { label: string; value: string | null; note: string; col: string; title?: string; state?: 'loading' | 'unavailable' }[] = [
    /* THE VWAP, not the price (#1263). This row printed `price` under a "VWAP" label on the PUBLIC
       hero - a signed-out visitor's first impression of the product - for every coin. Measured: all
       49 coins in the snapshot carry a real vwap, so this shows a number rather than a dash; the
       'Unavailable' note is reachable only if that feed fails or the coin is outside it. */
    { label: lr.rows.vwap,    value: vwap != null ? '$' + fmtPrice(vwap, COIN_DEC[LIVE_READ_COIN]) : null, note: vwap == null ? (snapshotLoading ? '' : dict.ticker.unavailable) : vwapAbove == null ? '' : vwapAbove ? lr.notes.above : lr.notes.below, col: vwapCol },
    { label: lr.rows.oiTrend, value: oiRow ? oiRow.txt : null, note: '', col: oiRow ? oiRow.col : 'var(--txt2)', state: oiRow ? undefined : (feedPending ? 'loading' : 'unavailable') },
    /* A funding rate that never arrived leaves the row out, like the other rows, instead of printing a dash (#1185, failure-text audit C21). */
    { label: lr.rows.funding, value: fr != null ? (fr * 100 >= 0 ? '+' : '') + (fr * 100).toFixed(4) + '%' : null, note: frInfo ? lr.funding[frInfo.band] : '', col: frCol, state: fr != null ? undefined : (feedPending ? 'loading' : 'unavailable') },
    { label: lr.rows.cbPrem, value: cbPct != null ? (cbPct >= 0 ? '+' : '') + cbPct.toFixed(3) + '%' : null, note: '', col: cbCol, state: cbPct != null ? undefined : (store.cbPremiumStatus === 'pending' ? 'loading' : 'unavailable') },
    { label: lr.rows.oi1h,   value: oi1h.loading ? null : (oi1h.pct != null ? (oi1h.pct >= 0 ? '+' : '') + oi1h.pct.toFixed(2) + '%' : null), note: oi1h.loading || oi1h.pct == null ? '' : oi1hTxt, col: oi1hCol, state: oi1h.loading ? 'loading' : (oi1h.pct == null ? 'unavailable' : undefined) },
    /* `null` WHEN THERE IS NO COIN DATA, not the score (#1185). `computeSqueezeScore` returns
       `{ score: 0, dir: 'NEUTRAL', label: 'No data' }` for a missing coin, so this row printed a
       confident "0" next to its own "No data" note - on the PUBLIC landing hero, which is the first
       thing an ad visitor sees. The other five rows in this array already use `null` for absent and
       render the em dash; this one did not.

       KEYED ON DATA PRESENCE, NOT ON `dir`: a real NEUTRAL reading with data behind it is a
       legitimate score and must still show. The big score and its bar below are already guarded by
       `hasConfidence`, so they were never part of this.

       DESIGN A (#1651): the score shows from the first signal, but the DIRECTION label and colour
       wait until all three inputs are in. While partial the note is "N of 3 signals" and the value
       stays neutral, so the number reads as a partial sum in progress, not a final call; a tooltip
       names which signals are in. */
    { label: lr.rows.setup,
      value: (d && sq.signalsPresent >= 1) ? String(sq.score) : null,
      note: setupComplete ? (sq.dir === 'SHORT_SQ' ? lr.setup.squeeze : sq.dir === 'LONG_LIQ' ? lr.setup.flush : lr.setup.balanced) : (d ? lr.notes.nOf3.replace('{n}', String(sq.signalsPresent)) : ''),
      /* No signal at all once the read is done: the row is left out, not printed as "No data" (failure-text audit C21). */
      state: (d && sq.signalsPresent >= 1) ? undefined : (feedPending ? 'loading' : 'unavailable'),
      col: setupComplete ? (sq.dir === 'SHORT_SQ' ? 'var(--green)' : sq.dir === 'LONG_LIQ' ? 'var(--red)' : 'var(--txt)') : 'var(--txt)',
      title: sq.present.length ? `Signals in: ${sq.present.join(', ')}` : undefined },
  ];

  return (
    <div className="lp-read-panel">
      <div className="lp-read-head">
        <span>{dict.liveRead.title}</span>
        <span className="lp-read-coin">{LIVE_READ_COIN.toUpperCase()}</span>
        <span className="lp-read-clock">
          {clockMs !== null && !store.pricesFailed ? new Date(clockMs).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) : ''}
        </span>
      </div>

      <div className="lp-read-body">
        {/* The verdict line shows only once all three inputs are in. Before that it is left empty (height kept, so nothing shifts) instead of "NO SETUP YET" over a feed that may never answer (failure-text audit C21). */}
        <div className="lp-read-verdict" style={{ color: verdictCol }} suppressHydrationWarning>
          {setupComplete ? verdictText : ''}
        </div>

        {hasConfidence && (
          <div className="lp-read-conf">
            <div className="lp-read-track">
              <div className="lp-read-fill" style={{ transform: `scaleX(${sq.score / 100})`, background: verdictCol }} />
            </div>
            <div className="lp-read-score">
              <b>{sq.score}</b>
              <span>{dict.liveRead.conf}</span>
            </div>
          </div>
        )}

        {/* THE ENTRY / STOP / TARGET ROW IS GONE (PM audit 2026-11-17): it was three dashes under a "No read" headline, with no read behind it to show. */}

        <div className="lp-read-rows">
          {/* A ROW WHOSE READ FAILED IS LEFT OUT (owner sweep 2026-11-18): the public hero printed "Unavailable" in a row when one feed
              missed. A reading that is still coming keeps its row (with the loading mark); one that failed is not shown at all. */}
          {evidence.filter(row => row.state !== 'unavailable' && !(row.value == null && row.note === dict.ticker.unavailable)).map(row => (
            <div key={row.label} title={row.title} className="lp-read-row">
              <span className="lp-read-label">{row.label}</span>
              <span className="lp-read-value" style={{ color: row.value == null ? 'var(--txt2)' : row.col }}>
                {row.value != null ? row.value
                  : row.state === 'loading' ? <span role="img" aria-label={dict.ticker.loading} title={dict.ticker.loading}>{'\u2026'}</span>
                  : row.state === 'unavailable' ? <span>{dict.ticker.unavailable}</span>
                  : <EmptyValue />}
              </span>
              {row.note && <span className="lp-read-note">{row.note}</span>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function LandingTerminal({ dict, locale, dir, aiAnalysisBody }: Props) {
  const isDesktop = useIsDesktop();

  useEffect(() => {
    document.body.classList.add('landing');
    const prevLang = document.documentElement.lang;
    const prevDir  = document.documentElement.dir;
    document.documentElement.lang = locale;
    document.documentElement.dir  = dir;
    return () => {
      document.body.classList.remove('landing');
      /* data-landing is set before paint by RootDocument's landing-init for the first load; a client-side visit to the app must get its shell back. */
      document.documentElement.removeAttribute('data-landing');
      document.documentElement.lang = prevLang;
      document.documentElement.dir  = prevDir;
    };
  }, [locale, dir]);

  return (
    <div className="lpt-root" data-layout={isDesktop ? 'desktop' : 'mobile'} dir={dir}>

      <nav className="lt-top-bar">
        <span className="lp-brand">
          <BrandMark size={isDesktop ? 26 : 22} tone="dark" radiusPct={0} className="lt-brand-mark" />
          <span className="lt-brand-text">LIQUIDITYHQ</span>
        </span>
        <LanguageSwitcher locale={locale} />
        {/* Desktop only, by CSS (display:none below 768 px), NOT by isDesktop: that value is false on the server, so a JS gate made the link appear after hydration and push the header sideways. At 320-360 px the bar is already full; phones reach /learn from the hero line and the footer. */}
        <Link href="/learn" className="lt-nav-learn">{dict.nav.learn}</Link>
        <Link href="/login" className="lp-btn lp-btn-ghost lt-signin-btn">{dict.nav.signIn}</Link>
        <Link href="/login?signup=1" className="lp-btn lp-btn-primary lt-start-btn">
          {/* Both words are in the markup and CSS picks one at the same 768 px line as isDesktop, so the button is the right width on the first paint instead of changing it when the page hydrates (QA: Get started 166 px wide, then START 66 px, +0.125 CLS at 390). */}
          <span className="lt-lbl-wide">{dict.nav.getStarted}</span><span className="lt-lbl-narrow">{dict.liveRead.start}</span>
        </Link>
      </nav>

      <LandingTicker mobile={!isDesktop} dir={dir} words={dict.ticker} />

      <section className="lp-hero-sec">
        <div className="lp-wrap lp-hero-wrap">
          <div className="lp-hero-col">
            {/* lp-hero-h1: balanced line breaks (globals.css). "See where liquidity sits." left "sits." alone on a third line at 1280 and 390. */}
            <h1 className="lp-hero-h1">
              {dict.hero.h1Line1}<br />
              <span>{dict.hero.h1Line2.replace(/[.。]$/, '')}</span>
            </h1>
            <p className="lp-hero-sub">{dict.hero.sub}</p>
            <div className="lp-hero-cta">
              <Link href="/login?signup=1" className="lp-btn lp-btn-primary lp-hero-btn lp-hero-btn-a">{dict.hero.ctaPrimary}</Link>
              <Link href="/briefing" className="lp-btn lp-btn-ghost lp-hero-btn lp-hero-btn-b">{dict.hero.ctaGhost}</Link>
            </div>
            <p className="lp-hero-terms">{dict.pricing.free.sub}</p>
            <p className="lt-hero-learn">
              <Link href="/learn" className="lt-inline-hit">{dict.hero.newToTrading}</Link>
            </p>
          </div>

          <LiveReadPanel dict={dict} />
        </div>
      </section>

      <section className="lp-sec lp-product">
        <div className="lp-wrap">
          <div className="lp-head">
            <h2>{dict.features.h2}</h2>
            <p>{dict.features.sub}</p>
          </div>

          <div className="lp-shots">
            <Shot page="arena" caption={dict.features.cards[0].title} />
            <Shot page="scanner" caption={dict.features.cards[5].title} />
            <Shot page="dashboard" caption={dict.footer.links.dashboard} />
          </div>

          <div className="lp-tools">
            {dict.features.cards.map((card, i) => (
              <Link key={i} href={FEATURE_ROUTES[i]} className="lpt-feature-card">
                <h3>{card.title}</h3>
                <p>{card.desc}</p>
                <span className="lp-tool-open">{dict.features.openLabel}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-sec lp-how">
        <div className="lp-wrap">
          <div className="lp-head">
            <h2>{dict.howItWorks.label}</h2>
          </div>
          <ol className="lp-steps">
            {dict.howItWorks.steps.map((step, i) => (
              <li key={i}>
                <h3>{step.title}</h3>
                <p>{step.desc}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="pricing" className="lp-sec lp-pricing-sec">
        <div className="lp-wrap">
          <div className="lp-head">
            <h2>{dict.pricing.h2}</h2>
          </div>

          <div className="lp-plans">
            <div className="lp-tier">
              <h3>{dict.pricing.free.name}</h3>
              <div className="lp-price">$0<span>/mo</span></div>
              <p className="lp-tier-sub">{dict.pricing.free.sub}</p>
              {/* #1152: the ROW SET, order, included/excluded flags and the AI-limit numbers all come from the shared FREE_PLAN_FEATURES (lib/planFeatures.ts), the same source /upgrade renders. Only the TEXT is local: dict.pricing.free.features[id], interpolated with the row's numbers. */}
              <ul>
                {FREE_PLAN_FEATURES.map((row) => (
                  <li key={row.id} data-included={row.included}>
                    <span className="lp-mark">{row.included ? '✓' : '✕'}</span>
                    <span>{interpolate(dict.pricing.free.features[row.id] ?? '', row.vars)}</span>
                  </li>
                ))}
              </ul>
              <Link href="/login?signup=1" className="lp-btn lp-btn-ghost">{dict.pricing.free.cta}</Link>
            </div>

            <div className="lp-tier lp-tier-pro">
              <h3>{dict.pricing.pro.name}</h3>
              {/* #1400: the monthly price is the headline; /upgrade shows all three plans. OWNER copy. */}
              <div className="lp-price">$49<span>/mo</span></div>
              <p className="lp-tier-sub">{dict.pricing.pro.otherPeriods}</p>
              <p className="lp-tier-sub">{dict.pricing.pro.sub}</p>
              <ul>
                {PRO_PLAN_FEATURES.map((row) => (
                  <li key={row.id} data-included="true">
                    <span className="lp-mark">✓</span>
                    <span>{interpolate(dict.pricing.pro.features[row.id] ?? '', row.vars)}</span>
                  </li>
                ))}
              </ul>
              <Link href="/upgrade" className="lp-btn lp-btn-primary">{dict.pricing.pro.cta}</Link>
            </div>
          </div>
        </div>
      </section>

      <section className="lp-final">
        <div className="lp-wrap">
          <div>
            <h2>{dict.finalCta.h2}</h2>
            <p>{dict.finalCta.sub}</p>
          </div>
          <Link href="/login?signup=1" className="lp-btn lp-btn-primary">{dict.finalCta.cta}</Link>
        </div>
      </section>

      <footer className="lp-foot">
        <div className="lp-wrap">
          <div className="lp-foot-top">
            <div className="lp-foot-brand">
              <span className="lp-brand">
                <BrandMark size={30} tone="dark" radiusPct={0} />
                <span className="lt-brand-text">LIQUIDITYHQ</span>
              </span>
              <p>{dict.footer.brandDesc}</p>
            </div>

            <div className="lp-foot-cols">
              {[
              { title: dict.footer.columns.product, links: [
                ['/dashboard', dict.footer.links.dashboard], ['/arena', dict.footer.links.arena],
                ['/briefing', dict.footer.links.briefing], ['/news', dict.footer.links.news],
                ['/learn', dict.footer.links.learn],
              ] },
              { title: dict.footer.columns.analysis, links: [
                ['/scanner', dict.footer.links.scanner], ['/liq', dict.footer.links.liq],
                ['/funding', dict.footer.links.funding], ['/correlation', dict.footer.links.correlation],
              ] },
              { title: dict.footer.columns.tools, links: [
                ['/journal', dict.footer.links.journal], ['/calc', dict.footer.links.calc],
                ['/alerts', dict.footer.links.alerts], ['/hours', dict.footer.links.hours],
              ] },
              { title: dict.footer.columns.account, links: [
                ['/login', dict.footer.links.signIn], ['/login?signup=1', dict.footer.links.createAccount],
                ['/upgrade', dict.footer.links.pricing], ['/about', dict.footer.links.about],
                ['/disclaimer', dict.footer.links.disclaimer], ['/terms', dict.footer.links.terms],
                ['/privacy', dict.footer.links.privacy],
                ['/contact', dict.footer.links.contact],
              ] },
              ].map(col => (
                <div key={col.title}>
                  <p className="lp-foot-title">{col.title}</p>
                  <div className="lp-foot-links">
                    {col.links.map(([href, label]) => (
                      /* lt-foot-link carries the 24px hit area (#641). These are column links in a flex stack, not prose - SC 2.5.8's Inline exception does NOT cover them. */
                      <Link key={href} href={href} className="lt-foot-link">{label}</Link>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <p className="lp-risk-title">{dict.footer.riskTitle}</p>
          <div className="lp-risk">
            {[
            { label: 'Educational Use', text: 'All content - signals, scores, alerts, and AI commentary - is for informational purposes only. Nothing constitutes a recommendation to buy, sell, or hold any asset.' },
            { label: 'Trading Risk', text: 'Crypto trading involves substantial risk. Prices are volatile, leverage magnifies losses, and most active traders lose money. Only trade with money you can afford to lose.' },
            { label: 'No Investment Advice', text: 'We are not a registered investment advisor, and we do not execute trades or hold customer funds. You are solely responsible for your own trading decisions. Consult a licensed professional before making any investment decision.' },
            { label: 'AI Analysis', text: aiAnalysisBody },
            { label: 'Data Sources', text: 'Price, funding, and OI data sourced from Binance and Bybit. News from Finnhub, Fear & Greed from Alternative.me. We do not guarantee accuracy, completeness, or availability of third-party feeds.' },
            { label: 'No Affiliation', text: 'LiquidityHQ is not affiliated with, endorsed by, or sponsored by any exchange or data provider referenced here. All trademarks belong to their respective owners.' },
            ].map(item => (
              <div key={item.label}>
                <p className="lp-risk-label">{item.label}</p>
                <p>{item.text}</p>
              </div>
            ))}
          </div>

          <div className="lp-legal">
            <p>
              {dict.footer.copyright}{' '}
              <Link href="/disclaimer" className="lt-inline-hit">{dict.footer.fullDisclaimer}</Link>
            </p>
            <p>
            {dict.footer.ack.split(/(\{disclaimer\}|\{terms\}|\{privacy\})/).map((part, i) => {
              const slot = part === '{disclaimer}' ? ['/disclaimer', dict.footer.links.disclaimer]
                : part === '{terms}' ? ['/terms', dict.footer.links.terms]
                : part === '{privacy}' ? ['/privacy', dict.footer.links.privacy] : null;
              return slot
                ? <Link key={i} href={slot[0]} className="lt-inline-hit">{slot[1]}</Link>
                : <Fragment key={i}>{part}</Fragment>;
            })}
            </p>
            <p>
              <Link href="/contact" className="lt-inline-hit">{dict.footer.links.contact}</Link>:{' '}
              <a href={SUPPORT_MAILTO} data-testid="landing-support-email" className="lt-inline-hit">{SUPPORT_EMAIL}</a>
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
