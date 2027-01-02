'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/components/AuthProvider';
import { useGrokUsage } from '@/components/GrokUsageProvider';
import { useLabels } from '@/lib/labels';
import { nextResetLocalTime } from '@/lib/resetTime';

// Visible usage tracker under the Arena AI buttons: today's Quick/Deep tally
// + when it resets. Deliberately framed as "X of Y used" with a calm fill
// bar, not "X left" with a ticking countdown - the old copy (see git history)
// was built as a scarcity/urgency conversion tactic, which reads as "burn
// through it before it resets" instead of "here's your daily budget." Color
// only escalates near the real cap (80%/100%, same threshold used for the
// AI-spend spike banner in app/ops), so most of the day this is a quiet,
// ambient fact - not a pressure signal.
function StatBlock({ label, used, limit }: { label: string; used: number; limit: number }) {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const color = pct >= 100 ? 'var(--red)' : pct >= 80 ? 'var(--amber)' : 'var(--txt2)';
  return (
    <div className="usage-stat" style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 96 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 'var(--fs-caption)' }}>
        <span style={{ color: 'var(--txt2)' }}>{label}</span>
        <span style={{ color, fontVariantNumeric: 'tabular-nums' }}>{used}/{limit}</span>
      </div>
      <div style={{ height: 3, borderRadius: 2, background: 'var(--bdr2)', overflow: 'hidden' }}>
        <div style={{ height: '100%', width: `${pct}%`, background: color }} />
      </div>
    </div>
  );
}

/* THE COUNTS ON THE BUTTONS' OWN ROW at 1024 px and wider (PM, #2500: the Strategy panel's run row ended 26 px below the fold at 1280x800, and this separate usage bar was ~44 px of chrome above the chart). One small right-aligned line, "Quick 0/30 · Deep 0/10 · Resets 10:00 PM"; the standalone bar below is hidden at that width (globals.css) and phones keep it. Nothing here moves layout: it sits in the row the buttons already make. */
/* ROW 396 (PM, 2 Jan 2027; cls-arena-gate at 1280, run 53301752011: this line arrived about 2 s after the load, made a second line in the rail's run row
   from 981 px and moved the Confluence pane, the AI read and Ask AI 10 px down, +0.019 for every signed-in account). It stands for every signed-in account,
   so its room is there from the first paint: while the session is unknown or the usage read has not answered, an invisible line of the same style holds
   the place, shown only under html[data-sess="1"] (set before the paint by components/RootDocument.tsx), so a signed-out visitor keeps no room. If the
   read fails the room stays empty and nothing moves back. One line: the same one the counts take in English. */
const INLINE_STYLE = { marginLeft: 'auto', alignSelf: 'center', flex: '1 1 0', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', textAlign: 'right', fontSize: 'var(--fs-caption)', color: 'var(--txt3)', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' } as const;
export function UsageInline() {
  const { user, loading } = useAuth();
  const { usage } = useGrokUsage();
  const { t, locale } = useLabels();
  const [resetTime, setResetTime] = useState<string | null>(null);
  useEffect(() => {
    const tick = () => setResetTime(nextResetLocalTime(locale));
    tick();
    const id = setInterval(tick, 5 * 60_000);
    return () => clearInterval(id);
  }, [locale]);
  if (!user && !loading) return null;
  if (!user || !usage) return <span className="usage-inline usage-inline-hold" aria-hidden="true" style={INLINE_STYLE}>{'\u00a0'}</span>;
  const color = (u: number, l: number) => (l > 0 && u / l >= 1 ? 'var(--red)' : l > 0 && u / l >= 0.8 ? 'var(--amber)' : 'var(--txt2)');
  return (
    <span className="usage-inline" data-testid="usage-inline" style={INLINE_STYLE}>
      <span style={{ color: color(usage.quick_used, usage.quick_limit) }}>{t('USAGE_METER_QUICK_LABEL')} {usage.quick_used}/{usage.quick_limit}</span>
      {', '}
      <span style={{ color: color(usage.deep_used, usage.deep_limit) }}>{t('USAGE_METER_DEEP_LABEL')} {usage.deep_used}/{usage.deep_limit}</span>
      {resetTime != null && <span className="usage-reset" title={t('USAGE_METER_RESET_FACT', { time: resetTime })}> · {t('USAGE_METER_RESET_FACT', { time: resetTime })}</span>}
    </span>
  );
}

/* THE COUNTS LINE AT THE TOP OF THE READ TAB WHILE A BUTTON IS USED UP (PM, 2026-12-23; up to 980 px): the dimmed icons have no tooltip on a touch screen, so this is the reason, said where the tap sends the reader. The same words as the line beside the buttons on desktop (existing labels). Not drawn from 981 px. */
/* The same facts as plain text, for the tooltip of a used-up button on desktop: counts and reset time, or null while nothing is used up. */
export function useUsedUpText(): string | null {
  const { user } = useAuth();
  const { usage } = useGrokUsage();
  const { t, locale } = useLabels();
  const [resetTime, setResetTime] = useState<string | null>(null);
  useEffect(() => {
    const tick = () => setResetTime(nextResetLocalTime(locale));
    tick();
    const id = setInterval(tick, 5 * 60_000);
    return () => clearInterval(id);
  }, [locale]);
  if (!user || !usage) return null;
  const quickUp = usage.quick_limit > 0 && usage.quick_used >= usage.quick_limit;
  const deepUp = usage.deep_limit > 0 && usage.deep_used >= usage.deep_limit;
  if (!quickUp && !deepUp) return null;
  return `${t('USAGE_METER_QUICK_LABEL')} ${usage.quick_used}/${usage.quick_limit}, ${t('USAGE_METER_DEEP_LABEL')} ${usage.deep_used}/${usage.deep_limit}${resetTime != null ? ` · ${t('USAGE_METER_RESET_FACT', { time: resetTime })}` : ''}`;
}

export function UsageUsedUpLine() {
  const { user } = useAuth();
  const { usage } = useGrokUsage();
  const { t, locale } = useLabels();
  const [resetTime, setResetTime] = useState<string | null>(null);
  useEffect(() => {
    const tick = () => setResetTime(nextResetLocalTime(locale));
    tick();
    const id = setInterval(tick, 5 * 60_000);
    return () => clearInterval(id);
  }, [locale]);
  if (!user || !usage) return null;
  const quickUp = usage.quick_limit > 0 && usage.quick_used >= usage.quick_limit;
  const deepUp = usage.deep_limit > 0 && usage.deep_used >= usage.deep_limit;
  if (!quickUp && !deepUp) return null;
  const color = (u: number, l: number) => (l > 0 && u / l >= 1 ? 'var(--red)' : l > 0 && u / l >= 0.8 ? 'var(--amber)' : 'var(--txt2)');
  return (
    <p className="arena-usedup-line" data-arena-part="used-up-line" data-testid="arena-usedup-line" role="status">
      <span style={{ color: color(usage.quick_used, usage.quick_limit) }}>{t('USAGE_METER_QUICK_LABEL')} {usage.quick_used}/{usage.quick_limit}</span>
      {', '}
      <span style={{ color: color(usage.deep_used, usage.deep_limit) }}>{t('USAGE_METER_DEEP_LABEL')} {usage.deep_used}/{usage.deep_limit}</span>
      {resetTime != null && <span> · {t('USAGE_METER_RESET_FACT', { time: resetTime })}</span>}
    </p>
  );
}

export default function UsageMeter() {
  const { user, isPro } = useAuth();
  const { usage } = useGrokUsage();
  const { t, locale } = useLabels();
  const [resetTime, setResetTime] = useState<string | null>(null);

  useEffect(() => {
    const tick = () => setResetTime(nextResetLocalTime(locale));
    tick();
    // Just keeps the clock-time string correct if the tab is left open past
    // midnight - not a countdown, so it doesn't need to be frequent.
    const id = setInterval(tick, 5 * 60_000);
    return () => clearInterval(id);
  }, [locale]);

  if (!user) return null;
  /* ONE HEIGHT FOR EVERY ACCOUNT, from first paint (PM audit of #2368): the plan is unknown until the subscription read settles, so a per-tier slot shifts. The Free row used to be 62 px because the Upgrade
     pill was 44 px tall; here the pill's VISUAL height is 28 px (the row fits the 43 px slot) and its 44 px touch target is the link itself (UpgradePillLink `tap`). */
  const slotClass = 'usage-meter-slot';
  /* ONE LINE, FIXED HEIGHT: the row never wraps (the reset text ellipsizes), so the box is the same height in every language and width (PM, #2365). */
  /* THE SLOT IS RESERVED FOR A SIGNED-IN VISITOR FROM FIRST PAINT (arena layout shift, #1263). The meter used to render nothing until the usage numbers arrived (3 to 6 seconds on the real network) and then
     appear above the chart, pushing the whole chart workspace down 43 px on a desktop and 81 px on a phone (QA's node-insert probe, run 43649222730: +0.0254 at 1280, +0.0476 at 390). `.usage-meter-slot`
     keeps that height (globals.css), so the numbers arriving fill the slot and move nothing. */
  /* The Upgrade button does not wait for usage to load (owner, 2026-10-07): a Free visitor sees it as soon as the plan is
     known, even while the Quick/Deep tally is still on its way. */
  if (!usage) {
    return (
      <div className={slotClass} style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'flex-start' }}>
      </div>
    );
  }

  const quickPct = usage.quick_limit > 0 ? (usage.quick_used / usage.quick_limit) * 100 : 0;
  const deepPct  = usage.deep_limit  > 0 ? (usage.deep_used  / usage.deep_limit)  * 100 : 0;
  const nearCap  = quickPct >= 80 || deepPct >= 80;

  return (
    <div className={slotClass}>
    <div
      className="usage-meter-row"
      style={{
        /* THE ROW FILLS THE 43 PX SLOT (QA, deployed qa 5b9d1ad: the Free row measured 44 px, 1 px over, and the row's overflow clipped the pill's touch area on the bottom). Height 100% of the slot and no vertical padding,
           so Pro and Free are both exactly the slot; NOTHING IS CLIPPED any more (QA, qa e359faca: with overflow-x: clip the pill's ::after was cut at the row's own edge, so the touch box was 41 px, not 44). The row fits by construction (nowrap, the reset text ellipsizes and is hidden at 480 px and under), so the pill's 44 px touch area (pseudo-element) reaches 9 px above and below it. */
        display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'nowrap', height: '100%', boxSizing: 'border-box',
        margin: 0, padding: '0 14px',
        borderRadius: 'var(--radius-card)', border: '0.5px solid var(--bdr)', background: 'var(--bg2)',
      }}
    >
      <StatBlock label={t('USAGE_METER_QUICK_LABEL')} used={usage.quick_used} limit={usage.quick_limit} />
      <StatBlock label={t('USAGE_METER_DEEP_LABEL')} used={usage.deep_used} limit={usage.deep_limit} />
      {resetTime != null && (
        <span className="usage-reset" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0, flex: '0 1 auto' }}>
          {t('USAGE_METER_RESET_FACT', { time: resetTime })}
        </span>
      )}
    </div>
    </div>
  );
}
