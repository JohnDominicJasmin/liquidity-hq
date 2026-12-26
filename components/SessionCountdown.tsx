'use client';
import { useState, useEffect, useLayoutEffect, useMemo, useContext } from 'react';
import { ServerClockContext } from '@/components/ServerClock';
import { trText } from '@/lib/marketReadText';
import { getCurrentWindow, isDead, getActiveHolidays, type Window as SessionWindow } from '@/lib/session';
import { withAlpha } from '@/lib/color';
import { useLabels } from '@/lib/labels';
import { fmtDuration } from '@/lib/durationText';
import { sentenceCase } from '@/lib/sentenceCase';

/* ── helpers ── */
function pad(n: number) { return String(n).padStart(2, '0'); }


/* Scan forward (1-min steps) to find next session boundary - fast enough (<1ms).
   Skips the currently-active window so "Next" is never the session already running. */
function findNextSession(nowMs: number, currentName?: string): { win: SessionWindow; startsInMs: number } | null {
  const limit = nowMs + 8 * 24 * 3600_000;
  let leftCurrent = !currentName;
  for (let cursor = nowMs + 60_000; cursor < limit; cursor += 60_000) {
    const w = getCurrentWindow(new Date(cursor));
    if (!leftCurrent) {
      if (w && w.name !== currentName) return { win: w, startsInMs: cursor - nowMs };
      if (!w) leftCurrent = true;
      continue;
    }
    if (w) return { win: w, startsInMs: cursor - nowMs };
  }
  return null;
}

function findSessionEndMs(nowMs: number, name: string): number {
  for (let cursor = nowMs + 60_000; cursor < nowMs + 6 * 3600_000; cursor += 60_000) {
    const w = getCurrentWindow(new Date(cursor));
    if (!w || w.name !== name) return cursor - nowMs;
  }
  return 6 * 3600_000;
}

/* ── component ── */
export default function SessionCountdown() {
  const { t, locale } = useLabels();
  // This page is statically prerendered, so "which session is active" in the
  // server HTML reflects whenever the last build ran, not the real current
  // time - sessions change several times a day, so that snapshot is stale
  // almost immediately. Gating the current/dead/next/holiday blocks on
  // `mounted` makes the server render (and the client's first render, before
  // this effect runs) agree on rendering none of them, then swaps in the
  // real, live state right after mount - a client-only update, so there's
  // nothing for hydration to compare. suppressHydrationWarning (used
  // elsewhere in this file) only covers text content, not whether an
  // element exists at all, so it can't fix this class of mismatch.
  const [mounted, setMounted] = useState(false);
  /* Row 188: the server's clock for the first frame (/briefing): the card's first render uses the SERVER's time (never the browser's own clock, so React sees the same HTML) and draws the running card itself, so its height does not change when the clock starts. Null elsewhere (/hours): the held copy below, as before. */
  const serverNow = useContext(ServerClockContext);
  const [nowMs, setNowMs] = useState(() => serverNow ?? Date.now());
  const live = mounted || serverNow != null;

  /* The browser's clock takes over BEFORE the first paint (PM, 26 Dec): a layout reused from the router's cache can carry a server time an hour old,
     and correcting it after the paint would show the wrong session for one frame. The ticking stays in the effect below. */
  useLayoutEffect(() => {
    setMounted(true);
    setNowMs(Date.now());
  }, []);
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const { current, dead, next, endsInMs, nextInMs, holidays } = useMemo(() => {
    const now      = new Date(nowMs);
    const current  = getCurrentWindow(now);
    const dead     = isDead(now);
    const next     = findNextSession(nowMs, current?.name);
    const endsInMs = current ? findSessionEndMs(nowMs, current.name) : 0;
    const nextInMs = next?.startsInMs ?? 0;
    const holidays = getActiveHolidays(now);
    return { current, dead, next, endsInMs, nextInMs, holidays };
  }, [nowMs]);

  /* colours */
  /* --txt3, not a literal. This fallback renders on `transparent` (below), so it
     sits on the page background rather than on a paired chip colour - #48484a
     was 2.23:1 there. globals.css had already replaced this exact literal in the
     landing-page scope and left the component copy behind, which is why a
     stylesheet sweep never caught it. */
  /* Neutral until mount, like the blocks below. The badge used to render the
     session from the server HTML - the BUILD time's session - and
     suppressHydrationWarning kept that name and colour on screen until the
     session changed on the client. */
  /* the widest of the session names in the visitor's language: what the hidden placeholder rows (before the clock starts) are sized with, so the live rows do not wrap differently */
  const widestName = [t('SESSION_NAME_GOD'), t('SESSION_NAME_PRIME2'), t('SESSION_NAME_MON_EVE'), t('SESSION_NAME_NY'), t('SESSION_NAME_NY2'), t('SESSION_NAME_LONDON'), t('SESSION_NAME_PRE_NY'), t('SESSION_NAME_ASIA'), t('SESSION_NAME_DEAD')].reduce((a, c) => (c.length > a.length ? c : a), '');
  /* the placeholder timers use a wide real reading in the visitor's language (5 h 59 min 59 s), not a bare 00:00:00, so they wrap exactly where the live ones do */
  const widestTimer = fmtDuration(t, 5 * 3600 + 59 * 60 + 59, true);
  const statusCol = !live ? 'var(--txt3)' : current?.color ?? (dead ? 'var(--red)' : 'var(--txt3)');
  const statusBg  = !live ? 'transparent' : current?.bg    ?? (dead ? 'rgba(248,113,113,0.08)' : 'transparent');

  return (
    <div className="sc-wrap">

      {/* Row 1 - active session or status */}
      <div className="sc-row-main">
        <div suppressHydrationWarning className="sc-badge" style={{ color: statusCol, background: statusBg, borderColor: withAlpha(statusCol, '44') }}>
          {!live ? <span aria-hidden="true" style={{ visibility: 'hidden' }}>{widestName}</span>
            : current ? trText(t, current.name)
            : sentenceCase(dead ? t('SESSION_COUNTDOWN_DEAD_ZONE') : t('SESSION_COUNTDOWN_OFF_PEAK'), locale)}
        </div>

        {/* BEFORE THE CLOCK STARTS the row holds the size of a live one, in the visitor's own words (a hidden badge name and a hidden timer block): in Russian the live row wraps to two lines, and the card used to grow by 77 px when the clock started (frame log, #1185). The name is a representative one; the page is statically prerendered, so nothing here may depend on the time. */}
        {!live && (
          <div className="sc-timer-block" aria-hidden="true" style={{ visibility: 'hidden' }}>
            <span className="sc-timer-label">{t('SESSION_COUNTDOWN_CLOSES_IN')}</span>
            <span className="sc-timer">{widestTimer}</span>
          </div>
        )}
        {live && current && (
          <div className="sc-timer-block">
            <span className="sc-timer-label">{t('SESSION_COUNTDOWN_CLOSES_IN')}</span>
            <span suppressHydrationWarning className="sc-timer" style={{ color: current.color }}>
              {fmtDuration(t, Math.floor(endsInMs / 1000), true)}
            </span>
          </div>
        )}

        {live && !current && dead && (
          <span className="sc-note">{t('SESSION_COUNTDOWN_STAY_OUT')}</span>
        )}

        {live && !current && !dead && (
          <span className="sc-note">{t('SESSION_COUNTDOWN_NO_WINDOW')}</span>
        )}
      </div>

      {/* Row 2 - next session countdown. Before the page is live its line is held, so the card does not grow by a row when the session is read (live-site audit 2026-12-22, #1185: /briefing shifted 0.12-0.15). */}
      {!live && (
        <div className="sc-row-next" aria-hidden="true" style={{ visibility: 'hidden', minHeight: 32 }}>   {/* the live row's words and timer, hidden: the same wrapping as the live row in every language (and 32 px at least) */}
          <span className="sc-next-label">{t('SESSION_COUNTDOWN_NEXT')}</span>
          <span className="sc-next-name">{widestName}</span>
          <span className="sc-next-sep">{t('SESSION_COUNTDOWN_OPENS_IN')}</span>
          <span className="sc-next-timer">{widestTimer}</span>
        </div>
      )}
      {live && next && (
        <div className="sc-row-next">
          <span className="sc-next-label">{t('SESSION_COUNTDOWN_NEXT')}</span>
          <span suppressHydrationWarning className="sc-next-name" style={{ color: next.win.color }}>
            {trText(t, next.win.name)}
          </span>
          <span className="sc-next-sep">{t('SESSION_COUNTDOWN_OPENS_IN')}</span>
          <span suppressHydrationWarning className="sc-next-timer">{fmtDuration(t, Math.floor(nextInMs / 1000), true)}</span>
        </div>
      )}

      {/* Row 3 - active market holidays (NY/London/Asia/China) - reduced liquidity heads-up */}
      {/* Row 188: before the clock starts, the server's holidays draw this row (so the card has its full height in the first frame); after it, the live ones. */}
      {(live ? holidays : []).length > 0 && (
        <div className="sc-row-next" style={{ marginTop: 4 }}>
          <span className="sc-next-label" style={{ color: 'var(--amber)' }}>{t('SESSION_COUNTDOWN_HOLIDAY')}</span>
          <span suppressHydrationWarning style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt2)' }}>
            {(live ? holidays : []).map(h => t('SESSION_COUNTDOWN_HOLIDAY_ITEM', { region: trText(t, h.region), name: trText(t, h.name) })).join(', ')}
          </span>
        </div>
      )}

    </div>
  );
}
