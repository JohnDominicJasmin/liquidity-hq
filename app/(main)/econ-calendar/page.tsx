'use client';
import { useState, useEffect } from 'react';
import { eventName } from '@/lib/eventName';
import { useNow } from '@/lib/useNow';
import LoadingState from '@/components/LoadingState';
import LoadFailedNotice from '@/components/LoadFailedNotice';
import { useLabels } from '@/lib/labels';
import type { LabelKey } from '@/lib/labelKeys';
import { econImpactKey, econImpactWordKey, type EconImpact } from '@/lib/classify';
import { localZoneAbbr } from '@/lib/resetTime';
import PageHint from '@/components/PageHint';
import { calendarFromResponse } from '@/lib/econCalendarFeed';
import { deadlineSignal } from '@/lib/deadlineSignal';
import { lastGoodAge, readLastGood, writeLastGood } from '@/lib/lastGoodAge';
import { dateLocale } from '@/lib/dateLocale';

type CalEvent = {
  name: string; type: string; isoDate: string; impact: string;
  /* Computed date, not a published one (#245). */
  estimated?: boolean;
  /* STILL IN THE PAYLOAD, NO LONGER DRAWN (#1651, owner 2026-10-27). The table
     showed PREVIOUS, CONSENSUS, ACTUAL and DELTA as four columns of `-`:
     `previous` and `estimate` have no producer anywhere in the codebase, and
     DELTA is derived from the two. `actual` is produced - enrichWithFRED fills
     it for events already past - but a forward-looking calendar has none, so it
     read empty too.

     Kept on the type and in the response on purpose. The FRED enrichment path is
     untouched, so `actual` keeps populating; bringing the column back is a
     rendering change, not a data one. */
  previous?: string; estimate?: string; actual?: string;
};

type TFn = (key: LabelKey, vars?: Record<string, string | number>) => string;

/* The time is shown in the viewer's own zone and now says which (PM audit A11); hour12:false could print midnight as "24:30" in some engines, so the
   24-hour cycle is requested explicitly. */
function fmtTime(iso: string, loc: string | undefined): string {
  return new Date(iso).toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) + ' ' + localZoneAbbr(new Date(iso), loc);
}

/* The string app/api/econ-calendar/route.ts sends as `source` (and a saved last-good copy may hold): shown through a label so ko / zh / ru read it in their language; agency names stay as they are. */
const OFFICIAL_SOURCE = 'official schedules: BLS, BEA, Census, Fed';

function fmtHeaderDate(iso: string, t: TFn, locale: string): string {
  const d = new Date(iso);
  const today = new Date();
  const isToday = d.toDateString() === today.toDateString();
  /* THE VISITOR'S LANGUAGE, NOT THE BROWSER'S (QA's ru / ko / zh sweep, PM 2026-11-20): `undefined` took the browser locale, so a Russian page read "Wednesday, November 25, 2026". */
  const label = d.toLocaleDateString(locale, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  return isToday ? t('ECON_CALENDAR_TODAY_PREFIX', { date: label }) : label;
}

/* A plain day (YYYY-MM-DD) in the page's language, the same calendar day for every reader: it is a date, not an instant. */
function fmtDay(day: string, loc: string | undefined): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString(loc, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
}
function fmtDateKey(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: '2-digit', day: '2-digit' });
}

// Stable, non-translated result shape - `released` is the comparison key
// used at call sites (never the translated string), so formatting the
// countdown for display can never break the released/pending check.
type Countdown = { released: true } | { released: false; totalHours: number; hRem: number; m: number };

function countdown(iso: string): Countdown {
  const diff = new Date(iso).getTime() - Date.now();
  if (diff < 0) return { released: true };
  const h = Math.floor(diff / 3_600_000);
  const m = Math.floor((diff % 3_600_000) / 60_000);
  return { released: false, totalHours: h, hRem: h % 24, m };
}

function formatCountdown(c: Countdown, t: TFn): string {
  if (c.released) return t('ECON_CALENDAR_RELEASED');
  if (c.totalHours >= 48) return t('ECON_CALENDAR_COUNTDOWN_DAYS_HOURS', { d: Math.floor(c.totalHours / 24), h: c.hRem });
  if (c.totalHours >= 1)  return t('ECON_CALENDAR_COUNTDOWN_HOURS_MINUTES', { h: c.totalHours, m: c.m });
  return t('ECON_CALENDAR_COUNTDOWN_MINUTES', { m: c.m });
}

/* `calcDelta` was here and is gone with the DELTA column. It computed
   `actual - estimate`, and `estimate` has no producer, so it returned null on
   every row of every payload this page has ever rendered. */

/* Keyed by econImpactKey, never by the raw feed string - the feed says 'high'
   and 'med' in lowercase, so indexing this map directly missed on every row and
   painted the whole calendar in the LOW style. See lib/classify.ts.
   LOW's colour also failed AA on its own (#6b7280 = 3.77:1). */
const IMPACT_CFG: Record<EconImpact, { color: string; bg: string; border: string; accent: string }> = {
  /* #684: tints derive from the tokens instead of rgba() literals, and HIGH's
     foreground takes --red-fg.

     20 of this screen's 23 dark contrast failures were this one badge - --red
     on a wash of itself, worst 4.04, the same arithmetic as .gex-net-chip's
     4.05 on /liq that #688 just answered.

     TWO SEPARATE CAUSES, and tokenising fixes most of the first. The literal
     was rgba(248,113,113,...) - the CURRENT design's --red - so terminal was
     painting a lighter ground than its own palette would, which is why the
     measured 4.04 was worse than the 4.49 the tokenised tint gives. --red IS
     #f87171 at :root, so the current design is byte-identical; only terminal
     moves, and only to its own colour. Amber and the grey follow the same
     rule for the same reason.

     4.49 still misses on --bg1, so HIGH's foreground takes --red-fg - the
     --green-fg counterpart from #688, aliased to --red wherever it passes. */
  HIGH:   { color: 'var(--red-fg)', bg: 'color-mix(in srgb, var(--red) 14%, transparent)', border: 'color-mix(in srgb, var(--red) 35%, transparent)', accent: 'var(--red)' },
  MEDIUM: { color: 'var(--amber)', bg: 'color-mix(in srgb, var(--amber) 12%, transparent)', border: 'color-mix(in srgb, var(--amber) 30%, transparent)', accent: 'var(--amber)' },
  LOW:    { color: 'var(--txt-dim)', bg: 'color-mix(in srgb, var(--txt3) 10%, transparent)', border: 'color-mix(in srgb, var(--txt3) 25%, transparent)', accent: 'color-mix(in srgb, var(--txt3) 40%, transparent)' },
};

/* FOUR COLUMNS, not eight (#1651, owner-approved 2026-10-27 from a rendered preview).
   The four that were dropped - PREVIOUS, CONSENSUS, ACTUAL, DELTA - read `-` on every
   row of every payload, so the table promised four numbers it has never once shown.

   Their ECON_CALENDAR_COL_* label keys are deliberately LEFT DEFINED. ACTUAL has a real
   producer (enrichWithFRED, for past events) and the owner kept that path, so its column
   is expected back; deleting the keys would mean re-adding them across the defaults and
   every locale to restore a column that only needs a render. */
const COLS = '68px 88px 1fr 70px';   // the COUNTRY column is 88 px so its head is not clipped (#1185)

/* The last calendar that loaded, kept so a failed read shows it with its age instead of an error. A week old is the limit: older rows are all past. */
const LAST_GOOD_KEY = 'lhq_econ_calendar_last_good';
const LAST_GOOD_MAX_AGE_MS = 7 * 24 * 3_600_000;
const RETRY_DELAYS_MS = [5_000, 15_000, 45_000];   // then every RETRY_STEADY_MS until a read lands
const RETRY_STEADY_MS = 60_000;

const COL_LABEL_KEYS: LabelKey[] = [
  'ECON_CALENDAR_COL_TIME2', 'ECON_CALENDAR_COL_COUNTRY2', 'ECON_CALENDAR_COL_EVENT2', 'ECON_CALENDAR_COL_IMPACT2',
];

export default function EconCalendarPage() {
  const { t, locale } = useLabels();
  const [events, setEvents]   = useState<CalEvent[]>([]);
  const [source, setSource]   = useState('');
  /* When the checked-in schedule was last checked against the agencies, and the last day it covers (path 17): both come with the calendar. */
  const [schedule, setSchedule] = useState<{ read: string; through: string } | null>(null);
  const [loading, setLoading] = useState(true);
  // A flag, not a translated string. Building the message inside the effect
  // meant `t` had to be an effect dependency - and including it would have
  // re-fired the fetch every time the label map changed, so it was omitted
  // instead and the effect captured whichever `t` existed on first render.
  // Translating at render time removes the dependency entirely AND means the
  // message follows a language switch, which it previously did not.
  const [failed, setFailed]   = useState(false);
  /* Set while the rows on screen are the saved ones (not a read from this visit): when they were read. */
  const [savedTs, setSavedTs] = useState<number | null>(null);
  /* Try again now: the same read as the automatic ones, started by the visitor. */
  const [retryNow, setRetryNow] = useState(0);
  const now = useNow();

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;

    const saved = readLastGood<{ events: CalEvent[]; source: string; schedule?: { read: string; through: string } | null }>(LAST_GOOD_KEY);
    if (saved && Array.isArray(saved.v.events) && saved.v.events.length > 0 && Date.now() - saved.ts < LAST_GOOD_MAX_AGE_MS) {
      setEvents(saved.v.events);
      setSource(saved.v.source ?? '');
      setSchedule(saved.v.schedule ?? null);
      setSavedTs(saved.ts);
      setLoading(false);
    }

    function load() {
      fetch('/api/econ-calendar', { signal: deadlineSignal(10_000) })
        .then(async r => calendarFromResponse<CalEvent>(r.ok, await r.json().catch(() => null)))
        .then(cal => {
          if (cancelled) return;
          /* Not a calendar - source 'none' (#1625), a 429 or 500, a body without events (#1637): never "no events" as if nothing were scheduled.
             The saved calendar stays on screen with its age, and the read is retried. */
          if (!cal) { scheduleRetry(); return; }
          const sched = cal.scheduleReadOn && cal.coversThrough ? { read: cal.scheduleReadOn, through: cal.coversThrough } : null;
          setEvents(cal.events); setSource(cal.source); setSchedule(sched); setSavedTs(null); setFailed(false);
          if (cal.events.length > 0) writeLastGood(LAST_GOOD_KEY, { events: cal.events, source: cal.source, schedule: sched });
        })
        .catch(() => { if (!cancelled) scheduleRetry(); })
        .finally(() => { if (!cancelled) setLoading(false); });
    }
    function scheduleRetry() {
      setFailed(true);
      timer = setTimeout(load, RETRY_DELAYS_MS[attempt] ?? RETRY_STEADY_MS);
      attempt += 1;
    }
    load();

    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [retryNow]);

  const sorted = [...events].sort((a, b) => new Date(a.isoDate).getTime() - new Date(b.isoDate).getTime());
  /* THE BANNER NAMES THE NEXT HIGH-IMPACT EVENT (#1185: it said "Next high-impact event: Retail Sales" for a medium one). When no high-impact event is ahead it shows the next event of any impact under its own
     label, "Next event", never under the high-impact one. */
  const upcomingEvents = sorted.filter(e => new Date(e.isoDate).getTime() > now - 3_600_000);
  const next   = upcomingEvents.find(e => econImpactKey(e.impact) === 'HIGH') ?? upcomingEvents[0];

  const grouped: Record<string, CalEvent[]> = {};
  for (const e of sorted) {
    const key = fmtDateKey(e.isoDate);
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(e);
  }

  return (
    <div className="econ-term-wrap" style={{ maxWidth: 960, margin: '0 auto', padding: '0 16px 48px' }}>
      {/* #1113: PageHint is the sole page intro now - both the old subtitle
          (duplicated its body) and the h1 (duplicated its title) were dropped,
          owner-approved, matching scanner/journal. The data-source credit that
          shared the old subtitle line is kept, standalone. */}
      <PageHint pageKey="econ-calendar" title={t('ECON_CALENDAR_HINT_TITLE')} body={t('ECON_CALENDAR_HINT_BODY')} />
      {/* For screen readers and search engines only, same as /calc: nothing visible comes back, but the page
          needs a heading that names it, and the hint collapses to a chip for returning visitors. */}
      <h1 className="sr-only">{t('ECON_CALENDAR_HINT_TITLE')}</h1>

      {(source || (failed && savedTs != null)) && (
        <div style={{ padding: '20px 0 16px', fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>
          {source === OFFICIAL_SOURCE ? t('ECON_CALENDAR_SOURCE_OFFICIAL') : source}{source && failed && savedTs != null ? ' · ' : ''}{failed && savedTs != null ? lastGoodAge(savedTs, t, now) : ''}
        </div>
      )}

      {/* WHEN THE SCHEDULE WAS CHECKED, AND WHERE IT ENDS (path 17): the dates are the agencies' published ones, read into the app on that day. */}
      {schedule && <div data-testid="econ-schedule-note" style={{ marginTop: -8, marginBottom: 16, fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('ECON_CALENDAR_SCHEDULE_NOTE', { read: fmtDay(schedule.read, dateLocale(locale)), through: fmtDay(schedule.through, dateLocale(locale)) })}</div>}
      {/* Next event banner */}
      {next && (() => {
        const ic  = IMPACT_CFG[econImpactKey(next.impact)];
        const ctObj = countdown(next.isoDate);
        const ct  = formatCountdown(ctObj, t);
        const released = ctObj.released;
        return (
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
            background: 'var(--bg1)', border: `0.5px solid var(--bdr)`,
            borderRadius: 10, padding: '12px 16px', marginBottom: 20,
          }}>
            <div>
              <div style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: ic.color, marginBottom: 3 }}>
                {released ? t('ECON_CALENDAR_LATEST_RELEASE') : econImpactKey(next.impact) === 'HIGH' ? t('ECON_CALENDAR_NEXT_EVENT') : t('ECON_CALENDAR_NEXT_EVENT_ANY')}
              </div>
              <div style={{ fontSize: 'var(--fs-body)', fontWeight: 700, color: 'var(--txt)' }}>{eventName(next.name, t)}</div>
              {/* The hero date is the most prominent claim on this page, so an
                  estimated one says so in words rather than only a tilde (#245). */}
              <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 2 }}>
                {next.estimated ? '~' : ''}{fmtTime(next.isoDate, dateLocale(locale))}
                {next.estimated && (
                  <span
                    title={t('ECON_ESTIMATED_TIP_HERO')}
                    style={{ marginLeft: 6, fontSize: 'var(--fs-micro)', fontWeight: 700,
                             color: 'var(--amber)' }}
                  >
                    {t('ECON_ESTIMATED')}
                  </span>
                )}
              </div>
            </div>
            <div style={{ textAlign: 'right', flexShrink: 0 }}>
              <div style={{ fontSize: '1.5rem', fontWeight: 800, color: ic.color, lineHeight: 1 }}>{ct}</div>
              {!released && <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 2 }}>{t('ECON_CALENDAR_COUNTDOWN_AWAY')}</div>}
            </div>
          </div>
        );
      })()}

      {loading && <LoadingState message={t('ECON_CALENDAR_LOADING')} />}
      {failed && sorted.length === 0 && (
        <LoadFailedNotice message={t('ECON_CALENDAR_LOAD_ERROR')} onRetry={() => { setFailed(false); setLoading(true); setRetryNow(n => n + 1); }} />
      )}
      {!loading && !failed && sorted.length === 0 && (
        <div style={{ color: 'var(--txt3)', fontSize: 'var(--fs-label)', padding: '40px 0', textAlign: 'center' }}>{t('ECON_CALENDAR_NO_EVENTS')}</div>
      )}

      {/* Day groups */}
      {Object.entries(grouped).map(([dateKey, dayEvents]) => (
        <div key={dateKey} style={{ marginBottom: 28 }}>

          {/* Date header */}
          <div style={{ fontSize: 'var(--fs-label)', fontWeight: 700, color: 'var(--txt)', marginBottom: 10 }}>
            {fmtHeaderDate(dayEvents[0].isoDate, t, locale)}
          </div>

          {/* Table */}
          <div style={{ background: 'var(--bg1)', border: '0.5px solid var(--bdr)', borderRadius: 12, overflow: 'hidden' }}>

            {/* Scroll wrapper for narrow screens */}
            <div style={{ overflowX: 'auto' }}>

              {/* Column header */}
              <div className="ec-grid ec-hdr" style={{
                display: 'grid', gridTemplateColumns: COLS,
                padding: '8px 16px', gap: 8,
                borderBottom: '0.5px solid var(--bdr)',
                minWidth: 420,
              }}>
                {COL_LABEL_KEYS.map(h => (
                  <div key={h} style={{ fontSize: 'var(--fs-caption)', fontWeight: 700, color: 'var(--txt3)' }}>
                    {t(h)}
                  </div>
                ))}
              </div>

              {/* Rows */}
              {dayEvents.map((e, i) => {
                const ic      = IMPACT_CFG[econImpactKey(e.impact)];
                const isPast  = new Date(e.isoDate).getTime() < now;
                const isNext  = next?.isoDate === e.isoDate && next?.name === e.name;
                const ctObj   = countdown(e.isoDate);
                const ct      = formatCountdown(ctObj, t);

                return (
                  <div
                    key={i}
                    className="ec-grid ec-row"
                    style={{
                      display: 'grid', gridTemplateColumns: COLS, gap: 8,
                      padding: '11px 16px', alignItems: 'center',
                      borderBottom: i < dayEvents.length - 1 ? '0.5px solid var(--bdr)' : 'none',
                      /* #684: the overlay that composites this row up is what
                         put --txt3 at 4.46 in dark - four cells, dev's
                         predicted 4.45 against QA's measured 4.46. The cells
                         below take --txt-dash on this row for the same reason
                         /liq's marker and /correlation's null cell did. */
                      /* HAZARD, recorded because it is currently masked. Making
                         this overlay theme-aware is right - a white literal was
                         painting a light card the same as a dark one - but
                         var(--txt) at 2.5% DARKENS a light card where white
                         lightened it, and that flips which themes are at risk:

                             --txt3 on this row      OLD         NEW
                               dark  --bg1           4.45 fail   4.48 fail
                               light --bg1           5.09        4.83
                               light --bg2           4.74        4.48 fail

                         Nothing fails today - every cell here reads --ec-muted,
                         which is --txt-dash on this row at 5.73, and --amber,
                         --red and --green-fg all clear too, worst 4.98. But this
                         row used to be a DARK-ONLY trap and is now an all-theme
                         one. Every other finding on this screen was dark-only,
                         so the next person adding a --txt3 cell here will expect
                         light to be safe. It is not. Use --ec-muted. */
                      background: isNext ? 'color-mix(in srgb, var(--txt) 2.5%, transparent)' : 'transparent',
                      /* The cells below read --ec-muted rather than --txt3 directly.
                         A CSS rule could not reach them - they set colour inline, which
                         outranks every selector (#663) - but an inline value that READS a
                         custom property still inherits, so the row can move all four at
                         once without a class toggle per cell. */
                      /* #692: NO opacity fade. It was 0.45, which put every
                         cell in a stale row at ~1.9:1 in BOTH themes - the
                         worst contrast on the screen, on rows that render real
                         values.

                         Opacity cannot be tuned out of this. Minimum opacity
                         each token needs to hold 4.5:1, worst of --bg1/--bg2:

                             --txt   50% dark  62% light
                             --txt2  87%       94%
                             --txt3  97%       98%
                             --txt-dash 91%    87%

                         Only --txt survives a fade anyone would notice; every
                         muted token needs ~90%+, which is not a fade. So the
                         mechanism is wrong rather than the value.

                         Staleness now reads from --ec-muted instead: the row's
                         muted text takes --txt-dash, which passes on every
                         ground here, and the "-" placeholders already say the
                         data never arrived. That is a WEAKER visual signal than
                         a 45% fade and it is deliberate - #635's ruling was that
                         an honest placeholder beats a confident wrong one, and
                         an unreadable row is worse than a quiet one. If design
                         wants the staleness louder, a background tint or a left
                         border moves no text contrast at all. */
                      ['--ec-muted' as string]: isNext || (isPast && !e.actual)
                        ? 'var(--txt-dash)' : 'var(--txt3)',
                      minWidth: 420,
                    }}
                  >
                    {/* TIME */}
                    <div
                      title={e.estimated ? t('ECON_ESTIMATED_TIP_ROW') : undefined}
                      style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt2)', fontVariantNumeric: 'tabular-nums', fontWeight: 500 }}
                    >
                      {e.estimated ? '~' : ''}{fmtTime(e.isoDate, dateLocale(locale))}
                      {/* THE WORD, not only the tilde and the tooltip (#696).
                          The hero banner above has said "estimated" in words
                          since #245; the rows kept a `~` prefix and a title
                          attribute, and a disclosure you have to hover to find
                          is one nobody sees. The owner ruled label them, so the
                          marker is visible text on every estimated row.

                          It is TEXT rather than a colour or an icon, so it is
                          not a colour-only distinction (1.4.1) and needs no
                          aria: visible text is already the accessible name a
                          screen reader reads, in document order, right after
                          the time it qualifies.

                          var(--amber) is the hero's colour and clears 4.5:1 as
                          text on --bg1 in all four contexts - 12.07 current
                          dark, 6.95 current light, 10.94 terminal dark, 5.91
                          terminal light. A scheduled row gets nothing: silence
                          is the correct signal for the accurate case. */}
                      {e.estimated && (
                        <div className="ec-under-time" style={{ fontSize: 'var(--fs-micro)', fontWeight: 700,
                                      color: 'var(--amber)', marginTop: 1 }}>
                          {t('ECON_ESTIMATED')}
                        </div>
                      )}
                      {!isPast && !ctObj.released && (
                        <div className="ec-under-time" style={{ fontSize: 'var(--fs-caption)', color: 'var(--ec-muted)', marginTop: 1 }}>{t('ECON_CALENDAR_IN_COUNTDOWN', { countdown: ct })}</div>
                      )}
                    </div>

                    {/* COUNTRY */}
                    <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--ec-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                      <span style={{ fontWeight: 600 }}>{t('ECON_CALENDAR_COUNTRY_US')}</span>
                    </div>

                    {/* EVENT */}
                    <div>
                      <div style={{ fontSize: 'var(--fs-caption)', fontWeight: 600, color: 'var(--txt)', lineHeight: 1.3 }}>
                        {eventName(e.name, t)}
                      </div>
                      {/* ON A PHONE the estimate word and the countdown sit under the name, so the time stays on one line (PM-B61). */}
                      {(e.estimated || (!isPast && !ctObj.released)) && (
                        <div className="ec-under-event" style={{ fontSize: 'var(--fs-micro)', color: 'var(--ec-muted)', marginTop: 2 }}>
                          {e.estimated && <span style={{ color: 'var(--amber)', fontWeight: 700 }}>{t('ECON_ESTIMATED')}</span>}{e.estimated && !isPast && !ctObj.released ? ' · ' : ''}{!isPast && !ctObj.released ? t('ECON_CALENDAR_IN_COUNTDOWN', { countdown: ct }) : ''}
                        </div>
                      )}
                    </div>

                    {/* IMPACT */}
                    <div>
                      {/* PLAIN COLOURED TEXT, NO BOX (#2875 G6): the impact word is not a button, so it is not drawn as one. */}
                      <span style={{ fontSize: 'var(--fs-caption)', fontWeight: 700, color: ic.color }}>
                        {econImpactWordKey(e.impact) ? t(econImpactWordKey(e.impact)!) : '-'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
