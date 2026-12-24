'use client';
import { useState, useEffect, useMemo } from 'react';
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
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    setMounted(true);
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
  const statusCol = !mounted ? 'var(--txt3)' : current?.color ?? (dead ? 'var(--red)' : 'var(--txt3)');
  const statusBg  = !mounted ? 'transparent' : current?.bg    ?? (dead ? 'rgba(248,113,113,0.08)' : 'transparent');

  return (
    <div className="sc-wrap">

      {/* Row 1 - active session or status */}
      <div className="sc-row-main">
        <div suppressHydrationWarning className="sc-badge" style={{ color: statusCol, background: statusBg, borderColor: withAlpha(statusCol, '44') }}>
          {!mounted ? '-'
            : current ? trText(t, current.name)
            : sentenceCase(dead ? t('SESSION_COUNTDOWN_DEAD_ZONE') : t('SESSION_COUNTDOWN_OFF_PEAK'), locale)}
        </div>

        {mounted && current && (
          <div className="sc-timer-block">
            <span className="sc-timer-label">{t('SESSION_COUNTDOWN_CLOSES_IN')}</span>
            <span suppressHydrationWarning className="sc-timer" style={{ color: current.color }}>
              {fmtDuration(t, Math.floor(endsInMs / 1000), true)}
            </span>
          </div>
        )}

        {mounted && !current && dead && (
          <span className="sc-note">{t('SESSION_COUNTDOWN_STAY_OUT')}</span>
        )}

        {mounted && !current && !dead && (
          <span className="sc-note">{t('SESSION_COUNTDOWN_NO_WINDOW')}</span>
        )}
      </div>

      {/* Row 2 - next session countdown. Before the page is live its line is held, so the card does not grow by a row when the session is read (live-site audit 2026-12-22, #1185: /briefing shifted 0.12-0.15). */}
      {!mounted && (
        <div className="sc-row-next" aria-hidden="true" style={{ visibility: 'hidden', minHeight: 32 }}>   {/* 32 px: the height of the live row (its timer is 23 px tall), so the page does not move when the clock starts */}
          <span className="sc-next-label">{'\u00A0'}</span>
        </div>
      )}
      {mounted && next && (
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
      {mounted && holidays.length > 0 && (
        <div className="sc-row-next" style={{ marginTop: 4 }}>
          <span className="sc-next-label" style={{ color: 'var(--amber)' }}>{t('SESSION_COUNTDOWN_HOLIDAY')}</span>
          <span suppressHydrationWarning style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt2)' }}>
            {holidays.map(h => t('SESSION_COUNTDOWN_HOLIDAY_ITEM', { region: trText(t, h.region), name: trText(t, h.name) })).join(', ')}
          </span>
        </div>
      )}

    </div>
  );
}
