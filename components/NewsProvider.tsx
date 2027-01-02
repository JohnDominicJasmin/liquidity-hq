'use client';
import { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { eventName } from '@/lib/eventName';
import { tickerEligible } from '@/lib/classify';
import { pickGeoEvents } from '@/lib/geoEvents';
import { useNow } from '@/lib/useNow';
import { getSupabase } from '@/lib/supabase';
import { T } from '@/lib/tables';
import { onPageResume } from '@/lib/socketResume';
import { onBackOnline } from '@/lib/reconnectDelay';
import { useLabels } from '@/lib/labels';
import type { LabelKey } from '@/lib/labelKeys';
import { isSafeHttpUrl } from '@/lib/safeUrl';

// Push-based, not polled. A scheduled job (app/api/news/ingest and
// app/api/econ-calendar/ingest, see docs/INFRASTRUCTURE.md §2) does the
// upstream fetching once and writes to the news / econ snapshot tables; this
// provider reads each table once to hydrate, then subscribes via Supabase
// Realtime. Previously every open tab ran its own four timers against
// /api/news/finnhub (2min), /api/news-rss (1min), /api/news/finnhub geo (3min)
// and /api/econ-calendar (1h), so upstream load scaled with viewer count and a
// breaking headline could sit up to a full interval before showing up.

export interface Alert {
  id: number;
  headline: string;
  source: string;
  ts: number;
  type: 'red' | 'amber' | 'purple';
  link?: string;
  image?: string;   // thumbnail URL from RSS <media:content> or Finnhub image field
  /** Set on a calendar countdown: which event it is about, so its text can be kept true. */
  calKey?: string;
}

export interface EconEvent {
  name: string;
  type: string;
  impact: string;
  dt: Date;
  h: number;
  dateStr: string;
  previous?: string;
  estimate?: string;
  actual?: string;
  /* The DATE is a computed approximation, not a published release date (#245).
     Distinct from `estimate`, which is a forecast VALUE - these two are easy to
     confuse and mean opposite things. */
  estimated?: boolean;
}

export interface GeoEvent {
  headline: string;
  source: string;
  tag: string;
  style: string;
  note: string;
  timeStr: string;
  ts: number;
}

export interface WhaleAlert {
  id: number;
  symbol: string;       // 'BTC' | 'ETH'
  side: 'BUY' | 'SELL';
  usdValue: number;
  price: number;
  qty: number;
  ts: number;
}

// A row of the news table, as written by app/api/news/ingest.
interface NewsRow {
  dedup_key: string;
  headline: string;
  source: string;
  published_at: string;
  severity: string | null;
  cat: string;
  link: string | null;
  image: string | null;
}

// Matches app/api/econ-calendar's CalEvent - the raw snapshot shape, kept
// alongside the display-ready EconEvent because ConfluenceScore's macro-risk
// factor wants the unformatted isoDate.
export interface CalEvent {
  name: string; type: string; isoDate: string; impact: string;
  previous?: string; estimate?: string; actual?: string;
  /* Mirrors the API type (#245). A computed date, not a published one. */
  estimated?: boolean;
}

/* 24 HOURS (#298).
 *
 * Production ingests this hourly, so a day without a write means the writer has
 * stopped rather than run late - short enough to catch a real outage, long
 * enough that ordinary jitter never trips it. Non-prod has no ingest schedule at
 * all by deliberate decision (#261), so those hosts sit permanently stale, which
 * is correct and is exactly what this makes visible.
 */
const ECON_STALE_MS = 24 * 60 * 60 * 1000;

interface NewsCtx {
  alerts: Alert[];
  dismissAlert: (id: number) => void;
  econEvents: EconEvent[];
  econRaw: CalEvent[];
  /** True when the econ snapshot is older than ECON_STALE_MS, or its age could
   *  not be determined. Consumers must not report "no upcoming events" from a
   *  stale set - the events are fine, the SET is incomplete (#298). */
  econStale: boolean;
  /** Age of the snapshot in ms, or null if unknown. For display only. */
  econAgeMs: number | null;
  geoEvents: GeoEvent[];
  eventsLoaded: boolean;
  alertsLoaded: boolean;  // true once a news read has SUCCEEDED and been applied - a failed one leaves it false
  /** A NEWS READ FAILED, which `!alertsLoaded` on its own cannot express: an unfinished first read
   *  and a persistently failing one both leave it false, so the All tab showed its loading skeleton
   *  for ever against a down feed. Cleared by the next read that succeeds, since the fallback timer
   *  and each SUBSCRIBED keep retrying. */
  alertsFailed: boolean;
  /** Read the news again after a failed read (the Try again button). */
  retryNews: () => void;
  newsActive: boolean;
  latestHeadlines: string[];
  /** #1631 A: the same headlines with their source and time (ts in SECONDS), for prompts that must date what they cite. */
  latestNews: Array<{ headline: string; source: string; ts: number }>;
  whaleAlerts: WhaleAlert[];
}

const NewsContext = createContext<NewsCtx | null>(null);
export function useNews() { return useContext(NewsContext)!; }

// Upper bounds for the two structures that would otherwise grow for the whole
// lifetime of a tab. Both sit comfortably above what anything renders: the
// ticker caps at 12 and drops anything past its 2h red window, and hydration
// reads at most 150 rows.
const ALERT_LIMIT = 300;
const SEEN_LIMIT  = 1000;

type TFn = (k: LabelKey, v?: Record<string, string | number>) => string;

function timeAgo(ts: number, t: TFn): string {
  const s = Math.floor(Date.now() / 1000 - ts);
  if (s < 60) return t('NEWS_TIME_JUST_NOW');
  if (s < 3600) return t('NEWS_TIME_MINUTES_AGO', { n: Math.floor(s / 60) });
  return t('NEWS_TIME_HOURS_AGO', { n: Math.floor(s / 3600) });
}

function toLocalTime(dt: Date): string {
  try {
    return dt.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return dt.toISOString();
  }
}

/* How long after its start an event is still "Happening NOW". */
const EVENT_NOW_HOURS = 0.5;

function countdown(h: number, t: TFn): string {
  /* "Happening NOW" ONLY FROM THE START TIME (#1185): before it the minutes are counted. */
  if (h <= -EVENT_NOW_HOURS) return t('NEWS_COUNTDOWN_PASSED');
  if (h <= 0) return t('NEWS_COUNTDOWN_NOW');
  if (h < 1) return t('NEWS_COUNTDOWN_MINUTES', { n: Math.max(1, Math.round(h * 60)) });
  if (h < 24) return t('NEWS_COUNTDOWN_HOURS', { n: Math.round(h) });
  const d = Math.floor(h / 24), r = Math.round(h % 24);
  return r ? t('NEWS_COUNTDOWN_DAYS', { d, r }) : t('NEWS_COUNTDOWN_DAYS_ONLY', { d });
}


export default function NewsProvider({ children }: { children: React.ReactNode }) {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [econEvents, setEconEvents] = useState<EconEvent[]>([]);
  const [econRaw, setEconRaw] = useState<CalEvent[]>([]);
  /* Age of the econ snapshot at read time, or null when unknown (#298).
     null and 0 mean different things: null is "we could not tell", which is the
     same caution state as stale. */
  const [econStaleMs, setEconStaleMs] = useState<number | null>(null);
  const [newsRows, setNewsRows] = useState<NewsRow[]>([]);
  // Replaces a `geoTick` counter that existed only to force the relative
  // timestamps below to recompute, and which had to be referenced with a
  // `void geoTick;` statement to stop it looking unused. useNow expresses the
  // same intent directly and hands back a clock the render can actually use.
  const nowMs = useNow(60_000);
  const [eventsLoaded, setEventsLoaded] = useState(false);
  const [alertsLoaded, setAlertsLoaded] = useState(false);
  const [alertsFailed, setAlertsFailed] = useState(false);
  /* 142o: a failed read asks again by itself, twice (after 4 s and 12 s), before the failed line and its button are shown. `alertsFailedShown` is what the page sees. */
  const quietRetries = useRef(0);
  const [retriesSpent, setRetriesSpent] = useState(false);
  const [latestHeadlines, setLatestHeadlines] = useState<string[]>([]);
  const [latestNews, setLatestNews] = useState<Array<{ headline: string; source: string; ts: number }>>([]);
  const [whaleAlerts, setWhaleAlerts] = useState<WhaleAlert[]>([]);
  const seenRef = useRef<Set<string>>(new Set());
  const alertIdRef = useRef(0);
  const whaleIdRef = useRef(0);
  const seenWhaleIds = useRef<Set<number>>(new Set());
  // Mirror the two loaded flags into refs so the Realtime fallback timer can
  // read their current values - it is created once and would otherwise close
  // over whatever they were on first render.
  const alertsLoadedRef = useRef(false);
  /* row 356: whether the last news read failed, for the "online" wake in the effect below */
  const alertsFailedRef = useRef(false);
  const retryNewsRef = useRef<() => void>(() => {});
  useEffect(() => {
    if (!alertsFailed) return;
    if (quietRetries.current >= 2) { setRetriesSpent(true); return; }
    const id = setTimeout(() => { quietRetries.current += 1; retryNewsRef.current(); }, quietRetries.current === 0 ? 4_000 : 12_000);
    return () => clearTimeout(id);
  }, [alertsFailed]);
  useEffect(() => { if (alertsLoaded && !alertsFailed) { quietRetries.current = 0; setRetriesSpent(false); } }, [alertsLoaded, alertsFailed]);
  /* Unknown age is treated as stale: we cannot show that the set is complete,
     and claiming freshness we have not established is the failure this fixes.
     BUT NOT BEFORE THE FIRST READ HAS ENDED (PM, 2 Jan 2027): null was also "not read yet", so the Arena's Confluence card said for the first seconds that the calendar
     was out of date. A read that ended (with an old or unknown time, or failed) is judged as before; a read still running is not called stale (`eventsLoaded` says it is loading). */
  const econStale = eventsLoaded && (econStaleMs === null || econStaleMs > ECON_STALE_MS);
  const eventsLoadedRef = useRef(false);

  /* The label function is read through a ref so a language change does not rebuild pushAlert (it is a dependency of the feed effects below) - #1185. */
  const { t } = useLabels();
  const tRef = useRef(t);
  tRef.current = t;

  const pushAlert = useCallback((
    headline: string,
    source: string,
    ts: number,
    type: 'red' | 'amber' | 'purple',
    link?: string,
    image?: string,
    // Hydration replays rows that already existed, so it passes false here.
    // Without that, every reload re-fired a desktop notification for anything
    // under 15 minutes old - and with a one-minute ingest cadence there is
    // almost always something that recent, so a refresh meant a burst of
    // notifications for news the user had already been told about. Only
    // genuinely live Realtime pushes should notify.
    notify = true,
    // A calendar countdown: its text changes every minute, so it is told apart by event and phase instead of by its words.
    calendar?: { calKey: string; phase: 'soon' | 'now' },
  ) => {
    const key = calendar ? `${calendar.calKey}|${calendar.phase}` : headline.slice(0, 60);
    if (seenRef.current.has(key)) return;
    seenRef.current.add(key);
    // Bound the dedup set. Set preserves insertion order, so dropping from the
    // front evicts the oldest keys. Safe because ingest only ever serves the
    // last 6h and prunes past 12h, so an evicted headline cannot come back and
    // re-fire - whereas clearing the whole set (the pattern used for whale ids
    // below) would let everything still on screen re-add itself.
    if (seenRef.current.size > SEEN_LIMIT) {
      const excess = seenRef.current.size - SEEN_LIMIT;
      let i = 0;
      for (const k of seenRef.current) {
        if (i++ >= excess) break;
        seenRef.current.delete(k);
      }
    }

    setLatestHeadlines(prev => [headline, ...prev].slice(0, 25));
    // #1668 review: a calendar countdown ("Upcoming: CPI - 2h") is not news, and its time is when it fired - kept out of the dated feed.
    if (source !== 'Calendar') setLatestNews(prev => [{ headline, source, ts }, ...prev].slice(0, 25));

    const id = alertIdRef.current++;
    // Cap the alert list. It used to grow for the lifetime of the tab, bounded
    // only by how many distinct headlines arrived - a session left open all day
    // accumulated every one of them. Nothing displays alerts older than the
    // ticker's 2h red window anyway, so keeping the newest ALERT_LIMIT costs no
    // visible behaviour. Trimmed from the front since alerts are appended.
    setAlerts(prev => {
      // A newer phase of the same event replaces the older line.
      const kept = calendar ? prev.filter(a => a.calKey !== calendar.calKey) : prev;
      const next = [...kept, { id, headline, source, ts, type, link, image, calKey: calendar?.calKey }];
      return next.length > ALERT_LIMIT ? next.slice(next.length - ALERT_LIMIT) : next;
    });

    // Only notify for articles < 15 min old - prevents stale articles re-firing on page refresh
    const ageMs = Date.now() - ts * 1000;
    if (notify && 'Notification' in window && Notification.permission === 'granted' && ageMs < 15 * 60 * 1000) {
      const shown = new Notification(headline, {
        body: source + ', ' + timeAgo(ts, tRef.current),
        requireInteraction: type === 'red',
        tag: key,
      });
      // 142cg: the tap brings the app forward on the News page.
      shown.onclick = () => {
        window.focus();
        if (window.location.pathname !== '/news') window.location.assign('/news');
        shown.close();
      };
    }
  }, []);

  const dismissAlert = useCallback((id: number) => {
    setAlerts(prev => prev.filter(a => a.id !== id));
  }, []);

  /* ── One news row, from either the hydration read or a Realtime push ──
   * notify=false for the hydration pass: those rows already existed before
   * this tab opened, so re-announcing them on every reload is noise. */
  const ingestRow = useCallback((row: NewsRow, notify = true) => {
    const ts = Math.floor(new Date(row.published_at).getTime() / 1000);
    if (!row.headline || isNaN(ts)) return;
    // severity is null for rows that reached the table on a geo-keyword match
    // alone; those still belong in the ticker, at 'amber' as before.
    /* The ticker is for market-moving news (lib/classify.ts tickerEligible); a headline without a market keyword stays in the News tab only. The drop reason is logged outside production so the list can be tuned. */
    const eligible = tickerEligible(row.headline);
    if (eligible.ok) {
      pushAlert(row.headline, row.source, ts, (row.severity as Alert['type']) ?? 'amber', isSafeHttpUrl(row.link) ? row.link ?? undefined : undefined, row.image ?? undefined, notify);
    } else if (process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_APP_ENV === 'dev') {
      console.debug(`[ticker] dropped: ${eligible.reason}: ${row.headline.slice(0, 90)}`);
    }
    setNewsRows(prev => (prev.some(r => r.dedup_key === row.dedup_key) ? prev : [row, ...prev].slice(0, 200)));
  }, [pushAlert]);

  /* ── Economic calendar snapshot, from the read or a Realtime push ── */
  const applyEconSnapshot = useCallback((raw: CalEvent[]) => {
    const now = new Date();
    const seen = new Set<string>();
    const events: EconEvent[] = raw
      .flatMap(e => {
        const key = `${e.name}|${e.isoDate}`;
        if (seen.has(key)) return [];
        const dt = new Date(e.isoDate);
        if (isNaN(dt.getTime())) return [];
        const h = (dt.getTime() - now.getTime()) / 3600000;
        if (h < -24) return [];
        seen.add(key);
        return [{ name: e.name, type: e.type, impact: e.impact, dt, h, dateStr: toLocalTime(dt), previous: e.previous, estimate: e.estimate, actual: e.actual, estimated: e.estimated }];
      })
      .sort((a, b) => a.dt.getTime() - b.dt.getTime());
    setEconRaw(raw);
    setEconEvents(events);
    setEventsLoaded(true);
  }, []);

  /* CALENDAR COUNTDOWNS (#1185): an event within the hour, or started less than 30 minutes ago, has one line in the ticker. It is
     announced once before the start and once at it, its minutes are rewritten as they pass, and it is removed afterwards. */
  useEffect(() => {
    const announce = () => {
      for (const e of econEvents) {
        const h = (e.dt.getTime() - Date.now()) / 3600000;
        if (h >= 1) continue;
        const calKey = `calendar|${e.name}|${e.dt.getTime()}`;
        if (h <= -EVENT_NOW_HOURS) {
          setAlerts(prev => (prev.some(a => a.calKey === calKey) ? prev.filter(a => a.calKey !== calKey) : prev));
          continue;
        }
        const headline = h <= 0
          ? `${eventName(e.name, tRef.current)} - ${countdown(h, tRef.current)}`
          : tRef.current('NEWS_UPCOMING_ALERT', { name: eventName(e.name, tRef.current), countdown: countdown(h, tRef.current) });
        pushAlert(headline, 'Calendar', Math.floor(Date.now() / 1000), 'amber', undefined, undefined, true, { calKey, phase: h <= 0 ? 'now' : 'soon' });
        // Already announced: keep its words true (a line the reader dismissed stays gone).
        setAlerts(prev => (prev.some(a => a.calKey === calKey && a.headline !== headline)
          ? prev.map(a => (a.calKey === calKey ? { ...a, headline } : a))
          : prev));
      }
    };
    announce();
    const id = setInterval(announce, 60_000);
    return () => clearInterval(id);
  }, [econEvents, pushAlert]);

  /* ALERTS ARE ALSO TRIMMED BY AGE (N12). They were trimmed only by count (ALERT_LIMIT), so a tab left open all day kept items older than 6 hours, the All and Crypto tabs showed "9h ago" stories as current and the alert count never
     shrank, while the ticker already filters by age. Every five minutes anything older than six hours is dropped. */
  useEffect(() => {
    const id = setInterval(() => {
      const cutoff = Math.floor(Date.now() / 1000) - 6 * 3600;
      setAlerts(prev => (prev.some(a => a.ts < cutoff) ? prev.filter(a => a.ts >= cutoff) : prev));
    }, 5 * 60_000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => { alertsLoadedRef.current = alertsLoaded; }, [alertsLoaded]);
  useEffect(() => { alertsFailedRef.current = alertsFailed; }, [alertsFailed]);
  useEffect(() => { eventsLoadedRef.current = eventsLoaded; }, [eventsLoaded]);

  /* ── Whale trade listener ── */
  useEffect(() => {
    const handler = (e: Event) => {
      const d = (e as CustomEvent).detail as WhaleAlert & { id: number };
      if (seenWhaleIds.current.has(d.id)) return;
      seenWhaleIds.current.add(d.id);
      if (seenWhaleIds.current.size > 500) seenWhaleIds.current.clear();
      const alert: WhaleAlert = { ...d, id: whaleIdRef.current++ };
      setWhaleAlerts(prev => [alert, ...prev].slice(0, 30));
    };
    window.addEventListener('whale-trade', handler);
    return () => window.removeEventListener('whale-trade', handler);
  }, []);

  useEffect(() => {
    /* No notification permission is requested here (#1410, PM/DevOps
       2026-10-01). This effect used to call Notification.requestPermission()
       on mount, so the first page anyone opened, signed out included, asked
       for permission before the visitor had done anything. Firefox refuses a
       request that does not come from a click, on every load; Chromium showed
       the prompt to a first-time visitor. Permission is asked only from a
       click now: the Arena's alert bell (app/arena/page.tsx) and Settings'
       push toggle (app/settings/page.tsx). pushAlert above still shows a news
       notification whenever permission is already 'granted', however it was
       granted. */

    /* No client means no news was read, so alertsLoaded stays false (PM's re-audit of #1668): the Arena prompt then says the feed is
       unavailable instead of "No recent alerts", which the model reads as a quiet tape. */
    const sb = getSupabase();
    /* alertsFailed too, so the panels waiting on alerts end in their failed state instead of a skeleton for ever (OWNER-RULES 21). */
    if (!sb) { setEventsLoaded(true); setAlertsFailed(true); return; }

    let live = true;
    let lateReadDone = false;
    let lateReadTimer: ReturnType<typeof setTimeout> | null = null;

    // Hydration fills in what existed before this tab opened - Realtime only
    // delivers changes made after the subscription is live, so without a read
    // a fresh tab would start blank until the next ingest run.
    //
    // It runs from inside the subscribe() callback, NOT alongside it, and that
    // ordering is the point: subscribing is an async websocket handshake, so
    // reading first leaves a window where a row is in neither the read's result
    // nor the not-yet-live subscription, and it is silently lost until the next
    // full page load. Subscribe-then-read cannot drop a row; it can only
    // duplicate one, and both paths already dedupe (pushAlert's seenRef and
    // newsRows' dedup_key check).
    //
    // Re-running on every SUBSCRIBED is deliberate too - the callback fires
    // again after a reconnect, which is exactly when a tab needs to catch up on
    // whatever it missed while the socket was down.
    const hydrateNews = async () => {
      /* ONE CACHED ANSWER OF OURS, NOT A DIRECT DATABASE READ PER TAB (#1651, egress). /api/news/recent serves the same rows (the table is readable by everyone: the same list for a signed-out visitor, a Free and a Pro account),
         is brought up to date the moment the ingest job stores a story, and carries `readAt` / `stale`. If it cannot be reached or answers anything but a list, the direct read below runs exactly as it did before, so
         the feed never depends on the new route. New stories still arrive over Realtime, as before; this list is the catch-up. */
      let fromRoute: NewsRow[] | null = null;
      let routeStale = false;
      try {
        const res = await fetch('/api/news/recent', { signal: AbortSignal.timeout?.(10_000) });
        if (res.ok) { const j = await res.json() as { rows?: unknown } | null; if (j && Array.isArray(j.rows)) { fromRoute = j.rows as NewsRow[]; routeStale = (j as { stale?: unknown }).stale === true; } }
      } catch { /* the direct read below */ }
      const cutoff = new Date(Date.now() - 6 * 3600 * 1000).toISOString();
      const { data, error } = fromRoute
        ? { data: fromRoute, error: null }
        : await sb
          .from(T.news)
          .select('dedup_key, headline, source, published_at, severity, cat, link, image')
          .gte('published_at', cutoff)
          .order('published_at', { ascending: false })
          .limit(150);
      if (!live) return;
      // A failed read is not an empty feed: leave alertsLoaded false so nothing reports "no news" from it. The fallback timer
      // below and the next SUBSCRIBED both read again while it is false.
      if (error) { setAlertsFailed(true); return; }
      // Oldest first so pushAlert's arrival order matches chronological order.
      // Explicit arrow rather than passing ingestRow straight to forEach -
      // forEach hands the index in as the second argument, which would land on
      // the notify parameter and make every row after the first notify.
      (data as NewsRow[] | null)?.slice().reverse().forEach(row => ingestRow(row, false));
      /* A LIST THE SERVER HELD BECAUSE ITS OWN READ FAILED (`stale: true`, up to 30 minutes old) IS NOT A GOOD READ: its stories are shown (they carry their own ages), but the feed's status is the one a failed refresh has always had
         (alertsFailed, alertsLoaded left as it was), so nothing reports "all clear" or "no news" from a list that may be missing the last half hour. The next read (5 s, 5 minutes, a reconnect) clears it when it is fresh. */
      if (routeStale) { setAlertsFailed(true); return; }
      setAlertsLoaded(true);
      setAlertsFailed(false);
    };
    retryNewsRef.current = () => { setAlertsFailed(false); void hydrateNews(); };

    const hydrateEcon = async () => {
      /* `updated_at` as well as `events` (#298).
       *
       * The table has always recorded when the snapshot was written and this
       * read threw it away, so a calendar the cron stopped feeding was
       * indistinguishable from a current one.
       *
       * The rows themselves are not the problem - expired events are already
       * dropped at the `h < -24` filter below, and `computeMacroRisk` ignores
       * anything more than five minutes past. The problem is the SET: when the
       * writer stops, events scheduled or corrected since then are simply
       * absent, and `computeMacroRisk` then reports `level: 'none'` for a
       * genuinely imminent release because it is not in the array to be found.
       *
       * A false "no macro risk" is stated exactly as confidently as a true one,
       * which is why this needs to travel with the data rather than be inferred
       * by each consumer. */
      const { data } = await sb
        .from(T.econ_snapshot)
        .select('events, updated_at')
        .eq('key', 'us_high_impact')
        .maybeSingle();
      if (!live) return;
      const snap = data as { events?: CalEvent[]; updated_at?: string } | null;
      const writtenMs = snap?.updated_at ? new Date(snap.updated_at).getTime() : NaN;
      setEconStaleMs(Number.isNaN(writtenMs) ? null : Date.now() - writtenMs);
      const events = snap?.events;
      if (events?.length) applyEconSnapshot(events);
      else setEventsLoaded(true);
    };

    const newsChannel = sb
      .channel('news-stream')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: T.news }, payload => {
        ingestRow(payload.new as NewsRow);
      })
      .subscribe(status => {
        if (status === 'SUBSCRIBED' && live) {
          hydrateNews();
          /* ONCE, 15 s AFTER THE FIRST CONNECT: the list is read from a cached answer that may be up to 10 s old if a shared cache is ever put in front of it, and a story stored in the seconds just before this tab subscribed is
             in neither the push nor that list. One more read of the same cached answer closes that window. */
          if (!lateReadDone) { lateReadDone = true; lateReadTimer = setTimeout(() => { if (live) void hydrateNews(); }, 15_000); }
        }
      });

    // Re-reads rather than using payload.new: the snapshot is one jsonb column
    // holding the whole 90-day calendar, and a read is cheap at one per hour.
    const econChannel = sb
      .channel('econ-snapshot')
      .on('postgres_changes', { event: '*', schema: 'public', table: T.econ_snapshot }, () => {
        if (live) hydrateEcon();
      })
      .subscribe(status => {
        if (status === 'SUBSCRIBED' && live) hydrateEcon();
      });

    // Realtime can fail entirely - blocked websocket, offline, project paused.
    // Without this the ticker would sit empty forever behind a spinner, since
    // the only read is now inside the subscribe callback that never fires.
    const hydrateFallback = setTimeout(() => {
      if (!live) return;
      if (!alertsLoadedRef.current) hydrateNews();
      if (!eventsLoadedRef.current) hydrateEcon();
    }, 5000);

    /* REALTIME IS NOT ENOUGH ON ITS OWN (owner sweep 2026-11-18). A channel that dropped while the tab slept delivers nothing and says
       nothing, so the ticker and calendar froze silently. Both are re-read every 5 minutes while visible and whenever the tab comes
       back; the reads are small and ingestRow skips stories already shown. */
    const reread = setInterval(() => {
      if (live && document.visibilityState === 'visible') { void hydrateNews(); void hydrateEcon(); }
    }, 5 * 60_000);
    const offResume = onPageResume(() => { if (live) { void hydrateNews(); void hydrateEcon(); } });
    /* ROW 356 (OWNER-RULES 30): back online after a failed read, the feed is read again at once, one such read at a time. A good read clears the
       failed line as any read does; the texts do not change. */
    let onlineReading = false;
    const offOnline = onBackOnline(() => {
      if (!live || onlineReading || !alertsFailedRef.current) return;
      onlineReading = true;
      void hydrateNews().finally(() => { onlineReading = false; });
    });

    return () => {
      live = false;
      clearInterval(reread);
      offResume();
      offOnline();
      clearTimeout(hydrateFallback);
      if (lateReadTimer) clearTimeout(lateReadTimer);
      sb.removeChannel(newsChannel);
      sb.removeChannel(econChannel);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // "War & Geo" is derived from the same rows the ticker uses rather than its
  // own request - the geo keywords are what the ingest job already used to
  // decide these rows were worth storing, so re-running them here needs no
  // extra fetch. nowMs only exists to keep the relative timestamps moving now
  // that nothing re-fetches on a timer.
  /* The stories are picked by lib/geoEvents.ts pickGeoEvents, the same rule the briefing's server read uses; only the age text is the page's. */
  const geoEvents: GeoEvent[] = (() => {
    const now = Math.floor(nowMs / 1000);
    return pickGeoEvents(newsRows, now, 8).map(g => {
      const h = (now - g.ts) / 3600;
      return { ...g, timeStr: h < 1 ? Math.round(h * 60) + 'm ago' : h.toFixed(1) + 'h ago' };
    });
  })();

  // The display-only clock that used to live here (a setInterval bumping
  // geoTick) is now useNow above - same "keeps '12m ago' honest between
  // pushes" job, one less piece of state.

  const newsActive = alerts.some(a => nowMs / 1000 - a.ts < 5 * 60);

  return (
    <NewsContext.Provider value={{ alerts, dismissAlert, econEvents, econRaw, econStale, econAgeMs: econStaleMs, geoEvents, eventsLoaded, alertsLoaded, alertsFailed: alertsFailed && retriesSpent, retryNews: () => { quietRetries.current = 0; setRetriesSpent(false); retryNewsRef.current(); }, newsActive, latestHeadlines, latestNews, whaleAlerts }}>
      {children}
    </NewsContext.Provider>
  );
}
