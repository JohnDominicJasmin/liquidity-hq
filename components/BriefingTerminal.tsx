'use client';
import { fundingBandOf } from '@/lib/fundingBands';
import SignInAgainLink from '@/components/SignInAgainLink';
import FeedDownNotice from '@/components/FeedDownNotice';
import { useState, useEffect } from 'react';
import { eventName } from '@/lib/eventName';
import Link from 'next/link';
import {
  useMarket, COINS, COIN_DEC, COIN_LABELS, fmtPrice, fmtChg,
  classifyFunding, computeSqueezeScore, type CoinId, type MarketStore, type CoinData,
} from '@/lib/marketStore';
import { useNews } from '@/components/NewsProvider';
import { Warn } from '@/components/icons';
import SessionCountdown from '@/components/SessionCountdown';
import { useAuth } from '@/components/AuthProvider';
import { BRIEF_AT_NAME, BRIEF_NAME, readTabItem, writeTabItem } from '@/lib/accountStorage';
import { useGrokUsage } from '@/components/GrokUsageProvider';
import { withAlpha } from '@/lib/color';
import { accountRatio } from '@/lib/accountRatioVenue';
import { getAuthToken } from '@/lib/supabase';
import { nextResetLocalTime, localZoneAbbr } from '@/lib/resetTime';
import PageHint from '@/components/PageHint';
import Tip from '@/components/Tip';
import { SkeletonBar } from '@/components/Skeleton';
import { useLabels } from '@/lib/labels';
import { apiErrorText } from '@/lib/apiErrorText';
import { fngWord } from '@/lib/shortWords';
import type { LabelKey } from '@/lib/labelKeys';
import { macroStampDate } from '@/lib/macroStamp';
import { useGraceElapsed } from '@/lib/useGrace';
import ReadingGap from '@/components/ReadingGap';
import { formatRsi } from '@/lib/rsi';
import { signedUsd } from '@/lib/numberFormat';
import AiDisclaimer from '@/components/AiDisclaimer';
import { onPageResume } from '@/lib/socketResume';
import { useSettings } from '@/lib/settings';
import { describeIndicatorSettings, INDICATOR_SETTINGS_RULE } from '@/lib/indicatorSettingsText';
import { dateLocale } from '@/lib/dateLocale';

/* ── helpers (identical to briefing/page.tsx) ── */

const OI_ICONS: Record<string, string> = {
  strong_up: '▲', strong_down: '▼', weak_up: '△', weak_down: '▽',
};
const OI_COLORS: Record<string, string> = {
  strong_up: 'var(--green-2)', strong_down: 'var(--red)',
  weak_up: 'var(--amber)', weak_down: 'var(--txt-dim)',
};

const TOP_SETUP_MIN_SCORE = 40;

function hToHM(h: number): string {
  if (h < 0.017) return 'NOW';
  const totalMins = Math.round(h * 60);
  if (totalMins < 60) return `${totalMins}m`;
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
}

/* hToHM for the SCREEN: the same text with the unit words from labels (#1185). hToHM itself stays English because it also writes the AI-prompt line. */
function hToHMt(h: number, t: (k: LabelKey, v?: Record<string, string | number>) => string): string {
  const totalMins = Math.round(h * 60);
  if (totalMins < 60) return t('BRIEFING_DUR_MIN', { m: totalMins });
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return mins > 0 ? t('BRIEFING_DUR_HM', { h: hrs, m: mins }) : t('BRIEFING_DUR_H', { h: hrs });
}

function tsAgo(ts: number, t: (k: LabelKey, v?: Record<string, string | number>) => string): string {
  const s = Math.floor(Date.now() / 1000 - ts);
  if (s < 60) return t('ALERTS_AGO_JUST_NOW');
  const m = Math.floor(s / 60);
  if (m < 60) return t('ALERTS_AGO_MINUTES', { n: m });
  const h = Math.floor(m / 60);
  const rm = m % 60;
  return rm > 0 ? t('BRIEFING_AGO_HM', { h, m: rm }) : t('ALERTS_AGO_HOURS', { n: h });
}

function rsiColor(rsi: number | null): string {
  if (rsi == null) return 'var(--txt3)';
  if (rsi >= 70) return 'var(--red)';
  if (rsi >= 60) return 'var(--amber)';
  if (rsi <= 30) return 'var(--green-2)';
  if (rsi <= 40) return 'var(--green-soft)';
  return 'var(--txt2)';
}

function volRatioColor(vr: number | null): string {
  if (vr == null) return 'var(--txt3)';
  if (vr >= 2)   return 'var(--red)';
  if (vr >= 1.5) return 'var(--amber)';
  if (vr >= 1.2) return 'var(--green-soft)';
  return 'var(--txt3)';
}

function pad2(n: number) { return String(n).padStart(2, '0'); }

function localNow() { return new Date(); }

function getSignalTags(
  coin: CoinData,
  dir: 'LONG_LIQ' | 'SHORT_SQ',
  t: (key: LabelKey, vars?: Record<string, string | number>) => string,
): string[] {
  const tags: string[] = [];
  if (coin.fundingRate != null) {
    const fr = coin.fundingRate * 100;
    const fb = fundingBandOf(coin.fundingRate);   // the one band set (lib/fundingBands.ts)
    if (dir === 'LONG_LIQ') {
      if (fb === 'heavyPos')      tags.push(t('BRIEFING_TAG_FR_POS', { value: fr.toFixed(2) }));
      else if (fb === 'mildPos')  tags.push(t('BRIEFING_TAG_FR_ELEVATED'));
    } else {
      if (fb === 'heavyNeg')      tags.push(t('BRIEFING_TAG_FR_NEG_VALUE', { value: fr.toFixed(2) }));
      else if (fb === 'mildNeg')  tags.push(t('BRIEFING_TAG_FR_NEG'));
    }
  }
  const ar = accountRatio(coin);
  if (ar) {
    if (dir === 'LONG_LIQ' && ar.long >= 0.58)
      tags.push(t('BRIEFING_TAG_LONGS_PCT', { pct: (ar.long * 100).toFixed(0) }));
    if (dir === 'SHORT_SQ' && ar.short >= 0.58)
      tags.push(t('BRIEFING_TAG_SHORTS_PCT', { pct: (ar.short * 100).toFixed(0) }));
  }
  if (coin.takerBuyRatio != null) {
    if (dir === 'LONG_LIQ' && coin.takerBuyRatio <= 0.42) tags.push(t('BRIEFING_TAG_TAKER_SELL'));
    if (dir === 'SHORT_SQ' && coin.takerBuyRatio >= 0.58) tags.push(t('BRIEFING_TAG_TAKER_BUY'));
  }
  if (coin.volRatio != null && coin.volRatio >= 1.5)
    tags.push(t('BRIEFING_TAG_VOL', { x: coin.volRatio.toFixed(1) }));
  if (coin.rsi14 != null) {
    if (dir === 'LONG_LIQ' && coin.rsi14 >= 65) tags.push(t('BRIEFING_TAG_RSI', { value: formatRsi(coin.rsi14) }));
    if (dir === 'SHORT_SQ' && coin.rsi14 <= 35)  tags.push(t('BRIEFING_TAG_RSI', { value: formatRsi(coin.rsi14) }));
  }
  if (coin.oiTrend) {
    if (dir === 'LONG_LIQ' && coin.oiTrend.includes('down')) tags.push(t('BRIEFING_TAG_OI_DOWN'));
    if (dir === 'SHORT_SQ' && coin.oiTrend.includes('up'))   tags.push(t('BRIEFING_TAG_OI_UP'));
  }
  return tags;
}

function buildBriefingContext(
  store: MarketStore,
  coinRows: Array<{ id: CoinId; c: MarketStore['coins'][CoinId] }>,
  urgentEcon: Array<{ type: string; name: string; h: number; impact: string; dt: Date }>,
  recentGeo:  Array<{ tag: string; headline: string }>,
  nowMs: number,
  jpyUsd: number | null | undefined,
  indicatorSettings: string | undefined,
  calendarUnavailable = false,
): string {
  const nowUtc = new Date().toLocaleString('en-GB', {
    timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  const jpyStatus = jpyUsd == null ? '-'
    : jpyUsd >= 160 ? `${jpyUsd.toFixed(2)} - at or above 160`
    : jpyUsd >= 158 ? `${jpyUsd.toFixed(2)} - between 158 and 160`
    : `${jpyUsd.toFixed(2)} - below 158`;
  const lines = [
    `Time: ${nowUtc} UTC`,
    // ONE MARK FOR "NO READING", "-", the same as the chat's (#1651); the system prompt of /api/briefing names it.
    `Fear & Greed: ${store.fng != null ? `${store.fng} - ${store.fngLabel ?? '-'}` : '-'}`,
    `BTC Dominance: ${store.btcDom != null ? `${store.btcDom.toFixed(1)}%` : '-'}`,
    `DXY: ${store.dxy != null ? `${store.dxy.toFixed(2)} (${store.dxyChg != null ? (store.dxyChg >= 0 ? '+' : '') + store.dxyChg.toFixed(2) + '%' : '-'} 24h)` : '-'}`,
    `USD/JPY (Yen Watch): ${jpyStatus}`,
    `BTC ETF Flow (latest settled US session${store.etfFlowDays?.[0]?.date ? ' ' + store.etfFlowDays[0].date : ''}): ${store.etfNetFlow != null && store.etfFlowDays?.[0]?.date ? signedUsd(store.etfNetFlow, 'M', 0) : '-'}`,
    '',
    'COINS (24h change | FR | RSI 15m | CVD divergence | OI trend):',
  ];
  for (const { id, c } of coinRows) {
    if (!c) continue;
    const chg = c.change != null ? (c.change >= 0 ? '+' : '') + c.change.toFixed(2) + '%' : '-';
    const fr  = c.fundingRate != null ? (c.fundingRate * 100).toFixed(3) + '%' : '-';
    const rsi = c.rsi14 != null ? Math.round(c.rsi14) : '-';
    const cvd = c.cvdDivergence ?? (c.cvd != null ? 'none' : '-');
    const oi  = c.oiTrend ?? '-';
    lines.push(`${id.toUpperCase()}: ${chg} | FR ${fr} | RSI ${rsi} | CVD ${cvd} | OI trend (60 min) ${oi}`);
  }
  // The trader's own RSI / EMA settings (#1651), the same line the chat gets; absent when all are the defaults.
  if (indicatorSettings) lines.push('', `Trader's chart settings: ${indicatorSettings}.`, INDICATOR_SETTINGS_RULE);
  if (calendarUnavailable) {
    lines.push('', 'MACRO EVENTS: the economic calendar is unavailable right now, so no events are listed (this does not mean none are scheduled).');
  } else if (urgentEcon.length) {
    lines.push('', 'MACRO EVENTS (recent + upcoming):');
    urgentEcon.forEach(e => {
      const lh = (e.dt.getTime() - nowMs) / 3600000;
      if (lh < 0) {
        const minsAgo = Math.round(-lh * 60);
        lines.push(`  ⚡ JUST RELEASED: ${e.type} - ${e.name} (${minsAgo}m ago; the result is not in this data)`);
      } else {
        lines.push(`  ${e.type}: ${e.name} in ${hToHM(lh)} (${e.impact} impact)`);
      }
    });
  }
  if (recentGeo.length) {
    lines.push('', 'RECENT MARKET NEWS:');
    recentGeo.slice(0, 3).forEach(e => lines.push(`  ${e.tag}: ${e.headline}`));
  }
  return lines.join('\n');
}

/* ── flat panel ── */
function TPanel({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div style={{
      background: 'var(--bg1)',
      border: '1px solid var(--bdr)',
      borderRadius: 0,
      marginBottom: 10,
      padding: 16,
      ...style,
    }}>
      {children}
    </div>
  );
}

/* ── terminal briefing ── */
export default function BriefingTerminal() {
  const { store }                              = useMarket();
  const { econEvents, geoEvents, whaleAlerts, econStale, eventsLoaded } = useNews();
  const { user, loading: authLoading }         = useAuth();
  const { settings }                           = useSettings();
  const { usage, setUsage }                    = useGrokUsage();
  const { t, locale }                          = useLabels();
  const graceOver                              = useGraceElapsed();

  const [now, setNow]           = useState<Date | null>(null);
  const nowMs = now?.getTime() ?? 0;
  const [generating, setGen]    = useState(false);
  const [briefErr, setBriefErr] = useState('');
  const [jpyUsd, setJpyUsd]     = useState<number | null>(null);
  const [jpyUpdated, setJpyUpdated] = useState<Date | null>(null);

  const [brief, setBriefState] = useState('');
  // The kept briefing belongs to the account that generated it.
  useEffect(() => {
    if (authLoading) return;
    const saved = readTabItem(BRIEF_NAME, user?.id);
    const ts    = readTabItem(BRIEF_AT_NAME, user?.id);
    setBriefState(saved && ts && Date.now() - parseInt(ts) < 4 * 3_600_000 ? saved : '');
  }, [user?.id, authLoading]);

  function setBrief(text: string) {
    setBriefState(text);
    writeTabItem(BRIEF_NAME, user?.id, text || null);
    // eslint-disable-next-line react-hooks/purity
    writeTabItem(BRIEF_AT_NAME, user?.id, text ? String(Date.now()) : null);
  }

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => {
    setNow(localNow());
    const timer = setInterval(() => setNow(localNow()), 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const load = () =>
      fetch('/api/forex/jpy')
        .then(r => r.json())
        .then((d: { jpy?: number; asOf?: number }) => {
          /* The age shown is the RATE'S own time (asOf from the route), not the moment this page fetched it. */
          if (d?.jpy) { setJpyUsd(d.jpy); setJpyUpdated(typeof d.asOf === 'number' && d.asOf > 0 ? new Date(d.asOf) : null); }
        })
        .catch(() => {});
    load();
    const timer = setInterval(load, 5 * 60_000);
    const offResume = onPageResume(load);   // back from an idle tab: re-read now, not at the next 5-minute tick (owner sweep 2026-11-18)
    return () => { clearInterval(timer); offResume(); };
  }, []);

  const days   = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const h = now?.getHours() ?? 0, m = now?.getMinutes() ?? 0;
  const timeStr = now ? `${pad2(h % 12 || 12)}:${pad2(m)} ${h >= 12 ? 'PM' : 'AM'} ${localZoneAbbr()}` : '';
  const dateStr = now ? `${days[now.getDay()]}, ${months[now.getMonth()]} ${now.getDate()}` : '';

  const coinRows = COINS.map(id => ({
    id,
    c: store.coins[id],
    sq: computeSqueezeScore(store.coins[id]),
  }));

  /* ONE PRICED COIN IS ENOUGH TO RENDER (audit B2, owner's feature-freeze order): it needed 8, so seven good prices in a partial feed outage blanked Top Setups and Notable Signals with "Unavailable". The panels list whatever coins are priced and hide only when none is. */
  const pricesLoaded = coinRows.filter(r => r.c?.price != null && r.c.price > 0).length >= 1;
  const cvdAlerts = COINS
    .filter(id => store.coins[id]?.cvdDivergence)
    .map(id => ({ id, div: store.coins[id]!.cvdDivergence! }));

  async function generateBriefing() {
    if (!user) { setBriefErr(t('BRIEFING_SIGN_IN_REQUIRED')); return; }
    /* The previous briefing is KEPT while a new one is generated and when the call fails (audit B5): it used to be wiped up front, so a failed Regenerate left nothing. It is hidden only while generating and shows again, with its age, under the error line. */
    setGen(true); setBriefErr('');
    try {
      // getAuthToken(), not a raw getSession() - #1165/#1166 bounded it, so a
      // hung auth backend surfaces as BRIEFING_SESSION_EXPIRED within 8s
      // instead of leaving this button spinning (setGen never resolving)
      // indefinitely.
      const token = await getAuthToken();
      if (!token) { setBriefErr(t('BRIEFING_SESSION_EXPIRED')); setGen(false); return; }
      const ctx = buildBriefingContext(store, coinRows, urgentEcon, recentGeo, nowMs, jpyUsd, describeIndicatorSettings(settings.strategy_params), econStale || !eventsLoaded);
      const res = await fetch('/api/briefing', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body:    JSON.stringify({ context: ctx }),
        /* 50 s: the server gives up at 45 and refunds, so the browser never waits on a call the server has already ended. */
        signal:  AbortSignal.timeout(50_000),
      });
      const data = await res.json() as {
        briefing?: string; error?: string; code?: string;
        usage?: { briefing_used: number; briefing_limit: number };
        _usage?: { briefing_used: number; briefing_limit: number };
      };
      if (!res.ok || data.error) {
        /* The server's own sentence is never shown (English sweep #1185): the code and the status pick the words. */
        setBriefErr(
          data.code === 'RATE_LIMIT'
            ? t('BRIEFING_LIMIT', { resetTime: nextResetLocalTime() })
            : res.status === 504
              ? t('BRIEFING_TOO_SLOW')
              : res.status === 502 && !data.code
                ? t('BRIEFING_EMPTY')
                : apiErrorText(t, res.status, data.code, data.error, 'BRIEFING_UNKNOWN_ERROR')
        );
      } else {
        setBrief(data.briefing ?? '');
        if (data._usage && usage) setUsage({ ...usage, ...data._usage });
      }
    } catch (e) {
      setBriefErr(t(e instanceof Error && e.name === 'TimeoutError' ? 'BRIEFING_TOO_SLOW' : 'BRIEFING_UNKNOWN_ERROR'));   // a timeout or a network failure reads as one translated line, never a raw exception text (audit B5)
    }
    setGen(false);
  }

  const top3Setups = coinRows
    /* A FLOOR (PM audit A4). Any coin whose direction was not NEUTRAL entered, so a 20/100 reading (funding at the exchange default plus a 52% long
       share) was listed as a Long or Short setup. Only readings of 40 or more are listed. */
    .filter(r => r.sq.dir !== 'NEUTRAL' && r.sq.score >= TOP_SETUP_MIN_SCORE && r.c?.price != null && r.c.price > 0)
    .sort((a, b) => b.sq.score - a.sq.score)
    .slice(0, 3);

  const urgentEcon = econEvents.filter(e => { const lh = (e.dt.getTime() - nowMs) / 3600000; return lh > -6 && lh < 24; }).slice(0, 8);
  const recentGeo  = geoEvents.slice(0, 4);

  const fng      = store.fng;
  const fngColor = fng == null ? 'var(--txt3)'
    : fng >= 75 ? 'var(--red)'
    : fng >= 55 ? 'var(--amber)'
    : fng <= 25 ? 'var(--green-2)'
    : fng <= 45 ? 'var(--green-soft)'
    : 'var(--txt2)';

  const etfFlow  = store.etfNetFlow;
  /* The figure is the latest SETTLED US session, not "today" (PM audit A5): on a Monday morning or a holiday it is Friday's. The dated list already
     exists in the store; its newest date is shown. */
  const etfDate  = store.etfFlowDays?.[0]?.date ?? null;
  /* "2026-11-13" -> "Nov 13" in the reader's language; a value that is not a date is shown as it came. */
  const dl = dateLocale(locale);
  const fmtEtfDate = (d: string): string => {
    const dt = new Date(`${d}T00:00:00Z`);
    return Number.isFinite(dt.getTime()) ? dt.toLocaleDateString(dl, { month: 'short', day: 'numeric', timeZone: 'UTC' }) : d;
  };
  const etfColor = etfFlow == null || etfFlow === 0 ? 'var(--txt3)' : etfFlow > 0 ? 'var(--green-2)' : 'var(--red)';

  const dxyChg    = store.dxyChg;
  /* A DXY value whose own time is old (weekend, overnight) says "Fri close" (#1651). */
  const dxyStampDate = macroStampDate(store.macroAsOf.dxy, nowMs);
  const dxySig    = dxyChg == null    ? ''   // no 24 h change: an empty line, never a dash (QA review of #2562)
    : dxyChg > 0.2  ? t('BRIEFING_DXY_HEADWIND')
    : dxyChg < -0.2 ? t('BRIEFING_DXY_TAILWIND')
    : t('BRIEFING_DXY_NEUTRAL');
  const dxyColor  = dxyChg == null    ? 'var(--txt3)'
    : dxyChg > 0.2  ? 'var(--red)'
    : dxyChg < -0.2 ? 'var(--green-2)'
    : 'var(--txt3)';

  const btcDomHistory = store.btcDomHistory;
  /* THE TREND NEEDS HISTORY AND A REAL MOVE (PM audit A6). It compared the first and last of at most ten five-minute samples (about 50 minutes), so a
     0.01 point rise read "Alts weak" and an unchanged value read "Alts active"; a fresh page load had two samples. It now needs at least six samples
     and a move of at least 0.1 points either way, and otherwise says nothing. */
  /* THE WINDOW IS STATED (#1185). CoinMarketCap's own 24-hour change is used when it is there, and the label says 24h; without it the short sample window is used and the label says so, instead of presenting about 50 minutes as a trend of unstated length. */
  const dom24 = store.btcDomChg24h;
  const domMove = dom24 != null ? dom24 : btcDomHistory.length >= 6 ? btcDomHistory[btcDomHistory.length - 1] - btcDomHistory[0] : 0;
  const domWindow = dom24 != null ? t('BRIEFING_DOM_WINDOW_24H') : t('BRIEFING_DOM_WINDOW_SHORT');
  const domTrend = domMove >= 0.1
    ? { txt: t('BRIEFING_DOM_ALTS_WEAK'), col: 'var(--amber)' }
    : domMove <= -0.1
    ? { txt: t('BRIEFING_DOM_ALTS_ACTIVE'), col: 'var(--green-2)' }
    : null;

  /* A CALENDAR THAT IS NOT LOADED, OR HAS GONE STALE, IS NOT "NO EVENTS" (PM audit A3). The page printed "Clean macro backdrop" whenever the snapshot was
     empty - including when the hourly refresh had stopped - and the AI context silently dropped the macro block. Arena and the confluence score already
     read econStale; this page now does too. */
  const calendarUnavailable = econStale || !eventsLoaded;
  const futureEcon = urgentEcon.filter(e => e.dt.getTime() > nowMs);
  /* THE SENTENCE ONLY WHEN THERE IS NOTHING TO LIST (audit B1): before the calendar has loaded nothing is said (it flashed on every visit), and a stale calendar that still has events lists them instead of contradicting itself. */
  /* A STALE CALENDAR WITH NOTHING TO LIST SAYS NOTHING ON THE PAGE (QA signed-out matrix, owner's zero-failure-text rule: "Economic calendar unavailable right now" was true but is still failure text); the AI context above keeps the truthful flag. */
  const showCalendarNote = false;
  const noEvents = !calendarUnavailable && futureEcon.length === 0 && recentGeo.length === 0 && (!whaleAlerts || whaleAlerts.length === 0);

  const jpyStatus = jpyUsd == null ? null
    : jpyUsd >= 160
      ? { label: t('BRIEFING_YEN_DANGER'), color: 'var(--red)', bg: 'rgba(248,113,113,0.08)', border: 'rgba(248,113,113,0.25)',
          desc: t('BRIEFING_YEN_DANGER_DESC') }
    : jpyUsd >= 158
      ? { label: t('BRIEFING_YEN_WARNING'), color: 'var(--amber)', bg: 'rgba(251,191,36,0.06)', border: 'rgba(251,191,36,0.2)',
          desc: t('BRIEFING_YEN_WARNING_DESC') }
      : { label: t('BRIEFING_YEN_SAFE'), color: 'var(--green-2)', bg: 'rgba(52,211,153,0.06)', border: 'rgba(52,211,153,0.2)',
          desc: t('BRIEFING_YEN_SAFE_DESC') };
  const jpyPct        = jpyUsd != null ? Math.max(0, Math.min(100, ((jpyUsd - 140) / 25) * 100)) : 0;
  const warn158Pct    = ((158 - 140) / 25) * 100;
  const danger160Pct  = ((160 - 140) / 25) * 100;
  const jpyMinutesAgo = jpyUpdated ? Math.round((nowMs - jpyUpdated.getTime()) / 60_000) : null;

  return (
    <div className="mb-page">

      {/* ── Header ── */}
      <div className="mb-header">
        <h1 className="mb-title">{t('BRIEFING_PAGE_TITLE')}</h1>
        <div className="mb-subtitle">{now ? `${dateStr}, ${timeStr}` : ' '}</div>
      </div>

      <PageHint
        pageKey="briefing"
        title={t('BRIEFING_HINT_TITLE')}
        body={t('BRIEFING_HINT_BODY2')}
      />

      {/* ── Top 3 Setups ── (hidden when no coin has a price once the wait is over: audit B2) */}
      <TPanel style={!pricesLoaded && graceOver ? { display: 'none' } : undefined}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <div className="lbl" style={{ margin: 0 }}>{t('BRIEFING_TOP3_TITLE2')} {t('BRIEFING_TOP_SETUPS_QUALIFY', { n: top3Setups.length })}</div>
          <Link href="/arena" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', minHeight: 24 }}>
            {t('BRIEFING_SEE_ALL_ARENA2')}
          </Link>
        </div>

        {!pricesLoaded ? (
          <div style={{ padding: '4px 0' }}>
            {graceOver ? <ReadingGap loading={false} /> : (<>
            <SkeletonBar width="55%" height={13} style={{ marginBottom: 8 }} />
            <SkeletonBar width="38%" height={13} />
            </>)}
            <span className="sr-only">{t('BRIEFING_LOADING_MARKET_SR')}</span>
          </div>
        ) : top3Setups.length === 0 ? (
          <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', padding: '4px 0' }}>
            {t('BRIEFING_NO_SETUPS2')}
          </div>
        ) : (
          top3Setups.map(({ id, c, sq }, i) => {
            const isLong   = sq.dir === 'SHORT_SQ';
            /* --red-fg for SHORT, --green-2 for LONG, and the asymmetry is
               the measurement rather than an oversight (#775 cause 3).
               The badge is a signal colour on a FIXED literal wash - the two
               rgba() values below are the current design's red and green and
               do not move with the theme - so the ground changes only with
               --bg1 while the text changes with the palette. Measured on that
               ground, all four contexts:

                 SHORT  --red     6.43 / 5.76 / 4.45 / 6.01   terminal dark FAILS
                        --red-fg  6.43 / 5.76 / 6.82 / 8.02
                 LONG   --green-2 8.87 / 6.00 / 5.80 / 4.80   passes everywhere
                        --green-fg                     6.48

               So red takes the -fg token and green does not. On #738 it was the
               other way round - green needed it, red passed - which is the
               point: the -fg pattern belongs to a GROUND, not to a colour, and
               applying it by symmetry is what took .scan-badge from 4.85 to
               4.47. Green at 4.80 is thin but passing, and changing a passing
               colour to tidy the expression is the same mistake.
               The washes are left alone deliberately: tokenising them would
               move the ground these numbers were measured against. */
            const dirColor = isLong ? 'var(--green-2)' : 'var(--red-fg)';
            const dirLabel = isLong ? t('BRIEFING_DIR_LONG2') : t('BRIEFING_DIR_SHORT2');
            const tags     = c ? getSignalTags(c, sq.dir as 'LONG_LIQ' | 'SHORT_SQ', t) : [];
            const isLast   = i === top3Setups.length - 1;
            return (
              <Link key={id} href={`/arena?coin=${id}`} style={{ textDecoration: 'none', display: 'block' }}>
                <div style={{
                  display: 'flex', alignItems: 'center', gap: 10,
                  padding: '11px 0',
                  borderBottom: isLast ? 'none' : '0.5px solid var(--bdr)',
                }}>
                  <div style={{ fontSize: 'var(--fs-label)', fontWeight: 800, color: 'var(--txt)', minWidth: 46, letterSpacing: '-0.3px' }}>
                    {COIN_LABELS[id]}
                  </div>
                  <span style={{
                    fontSize: 'var(--fs-caption)', fontWeight: 700, padding: '3px 9px', borderRadius: 0,
                    flexShrink: 0,
                    color: dirColor,
                    background: isLong ? 'rgba(52,211,153,0.12)' : 'rgba(248,113,113,0.12)',
                    border: `0.5px solid ${isLong ? 'rgba(52,211,153,0.35)' : 'rgba(248,113,113,0.35)'}`,
                  }}>
                    {dirLabel}
                  </span>
                  <div style={{ display: 'flex', gap: 5, flex: 1, flexWrap: 'wrap' }}>
                    {tags.map(tag => (
                      <span key={tag} style={{
                        fontSize: 'var(--fs-caption)', fontWeight: 600, color: 'var(--txt3)',
                        background: 'var(--bg2)', borderRadius: 0,
                        padding: '2px 6px',
                      }}>
                        {tag}
                      </span>
                    ))}
                  </div>
                  <div style={{ flexShrink: 0, display: 'flex', alignItems: 'baseline', gap: 1 }}>
                    <span style={{ fontSize: 'var(--fs-data)', fontWeight: 800, color: sq.color, letterSpacing: '-0.5px' }}>
                      {sq.score}
                    </span>
                    <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', fontWeight: 500 }}>/100</span>
                  </div>
                </div>
              </Link>
            );
          })
        )}
      </TPanel>

      {/* ── AI Briefing ── */}
      <TPanel>
        <div className="mb-brief-header">
          <span className="lbl" style={{ margin: 0 }}>{t('BRIEFING_AI_TITLE')}</span>
          <button
            className={`mb-brief-btn${generating ? ' loading' : ''}`}
            onClick={generateBriefing}
            disabled={generating}
          >
            {generating ? t('BRIEFING_BTN_GENERATING') : brief ? t('BRIEFING_BTN_REGENERATE') : t('BRIEFING_BTN_GENERATE')}
          </button>
        </div>

        {!brief && !generating && !briefErr && (
          <div className="mb-brief-empty">{t('BRIEFING_EMPTY_STATE')}</div>
        )}

        {generating && (
          <div className="mb-brief-loading">
            <span className="mb-brief-dot" />
            <span className="mb-brief-dot" />
            <span className="mb-brief-dot" />
          </div>
        )}

        {briefErr && (
          <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--red)', marginTop: 8, display: 'flex', alignItems: 'center', gap: 5 }}>
            <Warn /> {briefErr}
            {briefErr === t('BRIEFING_SESSION_EXPIRED') && <SignInAgainLink />}
          </div>
        )}

        {brief && !generating && (
          <div className="mb-brief-text">
            {brief.split('\n\n').filter(Boolean).map((para, i) => (
              <p key={i} className="mb-brief-para">{para.trim()}</p>
            ))}
            {(() => {
              try {
                const ts = readTabItem(BRIEF_AT_NAME, user?.id);
                if (!ts) return null;
                const mins = Math.round((nowMs - parseInt(ts)) / 60_000);
                const label = mins < 1 ? t('ALERTS_AGO_JUST_NOW') : mins < 60 ? t('ALERTS_AGO_MINUTES', { n: mins }) : t('ALERTS_AGO_HOURS', { n: Math.floor(mins / 60) });
                return <div className="mb-brief-cached">{t('BRIEFING_BRIEF_CACHED', { label, mins: Math.max(0, 240 - mins) })}</div>;
              } catch { return null; }
            })()}
            {/* #1631: the briefing is model-written prose about what to expect from the session - it carries no confidence number,
                but it is exactly the kind of directional read the label exists for. */}
            <AiDisclaimer />
          </div>
        )}
      </TPanel>

      {/* ── CVD Divergence ── */}
      {cvdAlerts.length > 0 && (
        <TPanel>
          <div className="lbl" style={{ marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
            <svg width="13" height="13" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M11 1.5 3.5 11.5H9L8 18.5 16 8H10.5L11 1.5Z" fill="currentColor" /></svg>
            {t('BRIEFING_CVD_TITLE')}
          </div>
          <div className="mb-cvd-row">
            {cvdAlerts.map(({ id, div }) => (
              <div
                key={id}
                className="mb-cvd-chip"
                style={{
                  borderRadius: 0,
                  color:       div === 'bullish' ? 'var(--green-2)' : 'var(--red)',
                  borderColor: div === 'bullish' ? 'rgba(52,211,153,0.4)' : 'rgba(248,113,113,0.4)',
                  background:  div === 'bullish' ? 'rgba(52,211,153,0.08)' : 'rgba(248,113,113,0.08)',
                }}
              >
                {id.toUpperCase()} {div === 'bullish' ? t('BRIEFING_CVD_BULL') : t('BRIEFING_CVD_BEAR')}
              </div>
            ))}
          </div>
        </TPanel>
      )}

      {/* ── Session Countdown ── */}
      <SessionCountdown />

      <FeedDownNotice alsoEmpty={graceOver && !pricesLoaded && fng == null && store.btcDom == null && store.dxy == null && jpyUsd == null && !(etfFlow != null && etfDate != null)} />

      {/* ── Macro Pulse ── A reading that failed once the grace period is over is LEFT OUT, and a missing trend line is empty, never a dash (owner sweep 2026-11-18). */}
      <TPanel style={graceOver && fng == null && store.btcDom == null && store.dxy == null && !(etfFlow != null && etfDate != null) ? { display: 'none' } : undefined}>   {/* no reading at all: no empty card (audit B4) */}
        <div className="lbl">{t('BRIEFING_MACRO_PULSE_TITLE')}</div>
        <div className="mb-macro-row">
          {(fng != null || !graceOver) && (
          <div className="mb-macro-item">
            <div className="mb-macro-label"><Tip text={t('BRIEFING_FNG_TIP')}>{t('BRIEFING_FNG_LABEL')}</Tip></div>
            <div className="mb-macro-val" style={{ color: fngColor }}>{fng != null ? fng : <ReadingGap loading={!graceOver} />}</div>
            <div className="mb-macro-sub" style={{ color: fngColor }}>{fngWord(t, store.fngLabel)}</div>
          </div>
          )}
          {(store.btcDom != null || !graceOver) && (
          <div className="mb-macro-item">
            <div className="mb-macro-label"><Tip text={t('BRIEFING_BTCDOM_TIP')}>{t('BRIEFING_BTCDOM_LABEL')}</Tip></div>
            <div className="mb-macro-val">{store.btcDom != null ? store.btcDom.toFixed(1) + '%' : <ReadingGap loading={!graceOver} />}</div>
            <div className="mb-macro-sub" style={{ color: domTrend?.col ?? 'var(--txt3)' }}>{domTrend ? `${domTrend.txt}, ${domWindow}` : ''}</div>
          </div>
          )}
          {(store.dxy != null || !graceOver) && (
          <div className="mb-macro-item">
            <div className="mb-macro-label"><Tip width={260} text={t('BRIEFING_DXY_TIP')}>{t('BRIEFING_DXY_LABEL')}</Tip></div>
            <div className="mb-macro-val">{store.dxy != null ? store.dxy.toFixed(2) : <ReadingGap loading={!graceOver} />}</div>
            <div className="mb-macro-sub" style={{ color: dxyColor }}>{store.dxy != null ? dxySig : ''}</div>
            {dxyStampDate && store.dxy != null && <div className="mb-macro-sub" data-testid="macro-stamp" style={{ color: 'var(--txt3)' }}>{t('MACRO_STRIP_CLOSE_STAMP', { day: dxyStampDate.toLocaleDateString(dl, { weekday: 'short' }) })}</div>}
          </div>
          )}
          {/* NEVER AN UNDATED FIGURE (PM 2026-11-19, #1651 L117): the ETF flow is shown only with the day it belongs to ("Latest: Nov 13" when the source lags), and goes to the AI read the same way. A figure whose date is unknown is left out, not shown as if it were today's. */}
          {etfFlow != null && etfDate != null && (
            <div className="mb-macro-item">
              <div className="mb-macro-label"><Tip width={260} text={t('BRIEFING_ETF_TIP')}>{t('BRIEFING_ETF_LABEL')}</Tip>{etfDate ? `, ${t('BRIEFING_ETF_LATEST', { date: fmtEtfDate(etfDate) })}` : ''}</div>
              <div className="mb-macro-val" style={{ color: etfColor }}>
                {signedUsd(etfFlow, 'M', 0)}
              </div>
              <div className="mb-macro-sub" style={{ color: etfColor }}>
                {etfFlow > 100  ? t('BRIEFING_ETF_STRONG_IN')
                : etfFlow > 0   ? t('BRIEFING_ETF_MILD_IN')
                : etfFlow < -100 ? t('BRIEFING_ETF_STRONG_OUT')
                : etfFlow < 0    ? t('BRIEFING_ETF_MILD_OUT')
                :                  t('BRIEFING_ETF_FLAT')}
              </div>
            </div>
          )}
        </div>
      </TPanel>

      {/* ── Yen Watch ── (hidden until a rate exists once the wait is over: audit B3) */}
      <TPanel style={jpyUsd == null && graceOver ? { display: 'none' } : undefined}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <div className="lbl" style={{ margin: 0 }}>{t('BRIEFING_YEN_WATCH_TITLE')}</div>
          {jpyStatus && (
            <span style={{
              fontSize: 'var(--fs-caption)', fontWeight: 700, padding: '2px 9px', borderRadius: 0,
              color: jpyStatus.color,
            }}>{jpyStatus.label}</span>
          )}
        </div>

        {jpyUsd == null ? (
          <div>
            {graceOver ? <ReadingGap loading={false} /> : (<>
            <SkeletonBar width="34%" height={16} style={{ marginBottom: 12 }} />
            <SkeletonBar width="100%" height={6} radius={3} />
            </>)}
            <span className="sr-only">{t('BRIEFING_FETCHING_RATE_SR')}</span>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 12 }}>
              <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('BRIEFING_YEN_PAIR_LABEL')}</span>
              <span style={{ fontSize: '1.75rem', fontWeight: 700, letterSpacing: '-0.5px', color: jpyStatus!.color }}>
                {jpyUsd.toFixed(2)}
              </span>
            </div>

            <div dir="ltr" style={{ position: 'relative', paddingBottom: 18, marginBottom: 6 }}>
              <div style={{
                height: 6, borderRadius: 0, overflow: 'hidden',
                background: `linear-gradient(to right,
                  rgba(52,211,153,0.35) 0%, rgba(52,211,153,0.35) ${warn158Pct}%,
                  rgba(251,191,36,0.45) ${warn158Pct}%, rgba(251,191,36,0.45) ${danger160Pct}%,
                  rgba(248,113,113,0.45) ${danger160Pct}%, rgba(248,113,113,0.45) 100%)`,
              }}>
                <div style={{
                  position: 'absolute', top: 0, left: `${jpyPct}%`, transform: 'translate(-50%, 0)',
                  width: 12, height: 12, borderRadius: 0, marginTop: -3,
                  background: jpyStatus!.color, border: '2px solid #111',
                  boxShadow: `0 0 8px ${withAlpha(jpyStatus!.color, '88')}`,
                }} />
              </div>
              <span style={{ position: 'absolute', bottom: 0, left: 0, fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>140</span>
              <span style={{
                position: 'absolute', bottom: 0, left: `${warn158Pct}%`, transform: 'translateX(-50%)',
                fontSize: 'var(--fs-caption)', color: 'var(--amber)', fontWeight: 600,
              }}>158</span>
              <span style={{
                position: 'absolute', bottom: 0, left: `${danger160Pct}%`, transform: 'translateX(-50%)',
                fontSize: 'var(--fs-caption)', color: 'var(--red)', fontWeight: 600,
              }}>160</span>
              <span style={{ position: 'absolute', bottom: 0, right: 0, fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>165</span>
            </div>

            <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt2)', lineHeight: 1.55, marginTop: 4 }}>
              {jpyStatus!.desc}
            </div>
            {jpyMinutesAgo !== null && (
              <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 5 }}>
                {t('BRIEFING_YEN_UPDATED', { time: jpyMinutesAgo < 1 ? t('ALERTS_AGO_JUST_NOW') : jpyMinutesAgo < 90 ? t('ALERTS_AGO_MINUTES', { n: jpyMinutesAgo }) : jpyMinutesAgo < 2880 ? t('ALERTS_AGO_HOURS', { n: Math.round(jpyMinutesAgo / 60) }) : t('ALERTS_AGO_DAYS', { n: Math.round(jpyMinutesAgo / 1440) }) })}
              </div>
            )}
          </>
        )}
      </TPanel>

      {/* ── Notable Signals ── */}
      {(() => {
        type Chip = { text: string; color: string };
        const byCoins: Array<{ id: CoinId; label: string; chips: Chip[] }> = [];

        for (const { id, c } of coinRows) {
          if (!c?.price) continue;
          const chips: Chip[] = [];
          if (c.rsi14 != null) {
            if (c.rsi14 >= 70)      chips.push({ text: t('BRIEFING_TAG_RSI', { value: formatRsi(c.rsi14) }), color: 'var(--red)' });
            else if (c.rsi14 <= 30) chips.push({ text: t('BRIEFING_TAG_RSI', { value: formatRsi(c.rsi14) }), color: 'var(--green-2)' });
          }
          if (c.fundingRate != null) {
            const fr = c.fundingRate * 100;
            if (fr >= 0.05)       chips.push({ text: t('BRIEFING_TAG_FR_POS', { value: fr.toFixed(3) }), color: 'var(--red)' });
            else if (fr <= -0.03) chips.push({ text: t('BRIEFING_TAG_FR_NEG_VALUE', { value: fr.toFixed(3) }),  color: 'var(--green-2)' });
          }
          if (c.volRatio != null && c.volRatio >= 1.5)
            chips.push({ text: t('BRIEFING_TAG_VOL', { x: c.volRatio.toFixed(1) }), color: 'var(--accent)' });
          if (c.oiTrend === 'strong_up')        chips.push({ text: t('BRIEFING_TAG_OI_STRONG_UP'),    color: 'var(--green-2)' });
          else if (c.oiTrend === 'strong_down') chips.push({ text: t('BRIEFING_TAG_OI_STRONG_DOWN'),   color: 'var(--red)' });
          if (c.cvdDivergence === 'bullish')    chips.push({ text: t('BRIEFING_TAG_CVD_BULL'), color: 'var(--green-2)' });
          else if (c.cvdDivergence === 'bearish') chips.push({ text: t('BRIEFING_TAG_CVD_BEAR'), color: 'var(--red)' });
          if (chips.length > 0) byCoins.push({ id, label: COIN_LABELS[id], chips });
        }

        byCoins.sort((a, b) => b.chips.length - a.chips.length);
        const shown = byCoins.slice(0, 10);
        const extra = byCoins.length - shown.length;

        return (
          <TPanel style={!pricesLoaded && graceOver ? { display: 'none' } : undefined}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: shown.length > 0 ? 10 : 0 }}>
              <div className="lbl" style={{ margin: 0 }}>{t('BRIEFING_NOTABLE_SIGNALS_TITLE')}</div>
              <Link href="/scanner" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', minHeight: 24 }}>
                {t('BRIEFING_FULL_SCANNER_LINK2')}
              </Link>
            </div>
            {!pricesLoaded ? (
              <div style={{ padding: '4px 0' }}>
                {graceOver ? <ReadingGap loading={false} /> : (<>
                <SkeletonBar width="55%" height={13} style={{ marginBottom: 8 }} />
                <SkeletonBar width="38%" height={13} />
                </>)}
                <span className="sr-only">{t('BRIEFING_LOADING_MARKET_SR')}</span>
              </div>
            ) : shown.length === 0 ? (
              <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', padding: '4px 0' }}>
                {t('BRIEFING_NO_SIGNALS')}
              </div>
            ) : (
              <>
                {shown.map(({ id, label, chips }, i) => (
                  <Link key={id} href={`/arena?coin=${id}`} style={{ textDecoration: 'none', display: 'block', borderBottom: i < shown.length - 1 ? '0.5px solid var(--bdr)' : 'none' }}>
                    <div className="nbs-row">
                      <div style={{ fontSize: 'var(--fs-label)', fontWeight: 800, color: 'var(--txt)', minWidth: 48, letterSpacing: '-0.3px' }}>
                        {label}
                      </div>
                      <div style={{ display: 'flex', gap: 5, flex: 1, flexWrap: 'wrap' }}>
                        {chips.map(chip => (
                          <span key={chip.text} style={{
                            fontSize: 'var(--fs-caption)', fontWeight: 700, padding: '2px 7px', borderRadius: 0, flexShrink: 0,
                            color: chip.color, background: withAlpha(chip.color, '18'), border: `0.5px solid ${withAlpha(chip.color, '50')}`,
                          }}>{chip.text}</span>
                        ))}
                      </div>
                      <span className="nbs-arrow">›</span>
                    </div>
                  </Link>
                ))}
                {extra > 0 && (
                  <Link href="/scanner" style={{ textDecoration: 'none', display: 'block', paddingTop: 8, borderTop: '0.5px solid var(--bdr)', marginTop: 2 }}>
                    <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', textAlign: 'center' }}>
                      {t('BRIEFING_MORE_SIGNALS2', { count: extra })}
                    </div>
                  </Link>
                )}
              </>
            )}
          </TPanel>
        );
      })()}

      {/* ── Events & News ── */}
      <TPanel>
        <div className="lbl">{t('BRIEFING_EVENTS_NEWS_TITLE')}</div>

        {(showCalendarNote || noEvents) && (
          <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', padding: '4px 0' }}>
            {showCalendarNote ? t('BRIEFING_CALENDAR_UNAVAILABLE') : t('BRIEFING_NO_EVENTS')}
          </div>
        )}

        {urgentEcon.map((e, i) => {
          const lh = (e.dt.getTime() - nowMs) / 3600000;
          const isPast = lh < 0;
          return (
            <div key={i} className="mb-event-row">
              <div className="mb-event-tag" style={{
                borderRadius: 0,
                /* Tints kept light enough for 4.5:1 (#1185): red at 15% measured 4.23:1 and the grey past tag 4.16:1 in dark. */
                background: isPast ? 'rgba(100,100,100,0.04)' : lh < 2 ? 'rgba(248,113,113,0.08)' : 'rgba(251,191,36,0.1)',
                color: isPast ? 'var(--txt3)' : lh < 2 ? 'var(--red-soft)' : 'var(--amber)',
              }}>
                {isPast ? '✓ ' : ''}{e.type}
              </div>
              <div className="mb-event-name">{eventName(e.name, t)}</div>
              <div className="mb-event-time" style={{
                color: isPast ? 'var(--txt3)' : lh < 1 ? 'var(--red)' : lh < 6 ? 'var(--amber)' : 'var(--txt3)',
              }}>
                {isPast ? t('ALERTS_AGO_MINUTES', { n: Math.round(-lh * 60) }) : lh < 0.017 ? t('BRIEFING_EVENT_NOW') : t('BRIEFING_EVENT_IN', { time: hToHMt(lh, t) })}
              </div>
            </div>
          );
        })}

        {recentGeo.map((e, i) => (
          <div key={i} className="mb-event-row">
            <div className="mb-event-tag" style={{
              borderRadius: 0,
              background: e.style === 'crypto'
                ? 'rgba(52,211,153,0.1)'
                : e.style === 'speech'
                ? 'rgba(96,165,250,0.1)'
                : 'var(--accent-bg)',
              color: e.style === 'crypto' ? 'var(--green-2)' : e.style === 'speech' ? 'var(--accent-2)' : 'var(--accent)',
            }}>
              {e.tag}
            </div>
            <div className="mb-event-name">{e.headline}</div>
            <div className="mb-event-time" style={{ color: 'var(--txt3)' }}>{tsAgo(e.ts, t)}</div>
          </div>
        ))}

        {whaleAlerts && whaleAlerts.slice(0, 4).map((w, i) => (
          <div key={i} className="mb-event-row">
            <div className="mb-event-tag" style={{
              borderRadius: 0,
              background: w.side === 'BUY' ? 'rgba(52,211,153,0.12)' : 'rgba(248,113,113,0.08)',
              color: w.side === 'BUY' ? 'var(--green-2)' : 'var(--red)',
            }}>
              {t('BRIEFING_WHALE_PREFIX', { side: w.side })}
            </div>
            <div className="mb-event-name">
              {w.symbol}, ${(w.usdValue / 1_000_000).toFixed(1)}M @ ${w.price.toLocaleString()}
            </div>
            <div className="mb-event-time" style={{ color: 'var(--txt3)' }}>{tsAgo(w.ts, t)}</div>
          </div>
        ))}
      </TPanel>

    </div>
  );
}
