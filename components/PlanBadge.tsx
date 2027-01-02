'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import { useLabels } from '@/lib/labels';
import { useAuth } from '@/components/AuthProvider';
import { useServerNow } from '@/lib/useNow';
import { readPlanBadgeCache, writePlanBadgeCache } from '@/lib/planBadgeCache';
import { trialDaysLeft } from '@/lib/trialDays';

/* Persistent plan indicator, left of the avatar (#1089, owner-approved
 * design: https://claude.ai/code/artifact/646d7358-3951-4a5f-8e8b-6b9027eb033e).
 *
 * THE GAP THIS CLOSES: TrialBanner (mounted globally in AppShell) already
 * shows a countdown DURING an active trial - the moment isTrial goes false
 * (into Free, or into Pro), nothing on any screen names the plan again. The
 * owner's own paid account hit exactly that. This is the permanent
 * indicator; TrialBanner keeps its own job (time-bounded, urgent - trial
 * countdown, later a failed payment). Neither replaces the other.
 *
 * THREE CHIPS, NO AMBER ON FREE - the owner's ruling after seeing option A
 * (Free as plain text, no chip) live and calling it boring: "add some
 * border to it and make it badge style." All three states are chips now;
 * the separation Free vs. paid rests on amber+emblem vs. neutral+nothing,
 * not on chip-vs-no-chip. Free's neutral fill/border/text (#1126, revived
 * rather than rebuilt once the owner asked for a border back - it built
 * exactly this, closed only because option A shipped plain text instead)
 * still carries no amber - the moment Free picks up any amber, it reads as
 * a duller Pro rather than a different category, which is the one thing
 * this ruling has protected across every round. Trial stays outlined with
 * a tabular day count; Pro stays filled with the star emblem. Red and
 * green stay reserved for market direction throughout this product, so
 * account state was never going to lean on colour to separate itself -
 * amber is Pro/Trial's alone, and Free having none of it is the whole
 * distinction now that all three are chips.
 *
 * Renders nothing while auth is loading, signed out, OR the subscription
 * read is still in flight (`entitlementsLoading`) - there is no plan to show
 * for a visitor who has not signed in, and `role` defaults to 'free' before
 * that read settles. Skipping the third check would paint every Pro and
 * Trial account as FREE for one frame on each cold load: a paying customer
 * watching their own badge say the wrong thing, on the one component whose
 * entire job is saying this correctly (QA caught it testing #1090). An
 * absent badge for a moment is invisible; a wrong one is alarming - so this
 * waits rather than guesses.
 *
 * FAILED READ FALLBACK (#1089, owner ruling - option C, "go C"): the
 * subscription read can also fail outright (fast error response, reset, or
 * the bounded timeout AuthProvider now applies) rather than just being slow.
 * `role`/`trialEndsAt` still fall back to their free/null defaults on that
 * path (see AuthProvider's own comment on why that is not fixed there) -
 * left unguarded, this component would paint a real Pro/Trial account as
 * FREE, which is #1049's exact impression arriving through a different
 * door. The owner's ruling: on a failed read, show the last SUCCESSFULLY
 * resolved plan instead - a paying customer should not watch their status
 * vanish or downgrade because of a server blip, and the one downside (a
 * cancelled subscriber staying visually PRO a little longer) is accepted
 * knowingly, since real access is decided server-side regardless of what
 * this badge shows. Cold start with a failed read and nothing cached yet
 * falls back to blank, not FREE - blank beats a false statement about
 * someone's account, and this is the one case where absence is genuinely
 * the most honest answer available. */
export default function PlanBadge() {
  const { user, loading, role, isTrial, trialEndsAt, entitlementsLoading, entitlementsError } = useAuth();
  /* isTrial itself already flips off a live clock inside AuthProvider (one
     scheduled setTimeout at exactly trialEndsAt, not a poll) - every
     consumer of the context re-renders when that happens, this component
     included, so the Trial->Free transition needs nothing extra here.
     useNow is for the DAY COUNT specifically: without a ticking clock the
     "6D" computed at mount would go stale for as long as the tab stays
     open, the same bug useNow's own doc comment exists to prevent. Same
     60s interval TrialBanner already uses for the identical number. */
  const now = useServerNow(60_000);
  const { t, locale } = useLabels();

  // Cache the LAST SUCCESSFUL resolution, per user, so a later failed read
  // has something honest to fall back to. Never caches a failure - writing
  // 'free' on an error is the exact bug this exists to avoid one layer up.
  useEffect(() => {
    if (!user || entitlementsLoading || entitlementsError) return;
    writePlanBadgeCache(user.id, { role, trialEndsAt });
  }, [user, entitlementsLoading, entitlementsError, role, trialEndsAt]);

  /* THE FREE BADGE'S ROOM FROM THE FIRST PAINT (PM, 2 Jan 2027): while the session or the plan is still being read, a hidden copy of the Free badge (the same words, so the
     same width in every language) holds its place in the bar. It shows only when this browser's last known plan is Free (html[data-sess][data-plan="free"], set before the
     first paint, globals.css); for everyone else it is display:none, so the bar is unchanged. It is not a link and not read out. */
  if (loading || (user && entitlementsLoading)) {
    /* THE PRO CHIP'S ROOM TOO (PM, 2 Jan 2027, .work/NAV-ROOM-PLAN.md): a second hidden copy, the PRO chip with its own words, shown only for a browser whose last
       known plan is Pro (html[data-sess][data-plan="pro"]); the Free copy only for "free". Each is display:none for everyone else (globals.css). */
    return (
      <>
        <span className="plan-badge plan-badge-free plan-badge-link plan-badge-hold plan-badge-hold-free" aria-hidden="true">
          <span>{t('PLAN_BADGE_FREE_TEXT')}<span className="plan-badge-upgrade">{`${locale === 'zh' ? '，' : ', '}${t('TNAV_UPGRADE_LABEL')}`}</span></span>
        </span>
        <span className="plan-badge plan-badge-pro plan-badge-hold plan-badge-hold-pro" aria-hidden="true">
          <svg className="plan-badge-pro-star" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
            <path d="M10,1 12.06,7.17 18.56,7.22 13.33,11.08 15.29,17.28 10,13.5 4.71,17.28 6.67,11.08 1.44,7.22 7.94,7.17 Z" />
          </svg>
          {t('PLAN_BADGE_PRO_TEXT')}
        </span>
      </>
    );
  }
  if (!user) return null;

  let displayRole = role;
  let displayTrialEndsAt = trialEndsAt;
  if (entitlementsError) {
    const cached = readPlanBadgeCache(user.id);
    if (!cached) return null; // cold start, nothing to fall back to - blank beats a false FREE
    displayRole = cached.role;
    displayTrialEndsAt = cached.trialEndsAt;
  }
  // Recomputed against the live clock even from cached data, same formula
  // AuthProvider uses for the real thing - a cached Trial whose window
  // actually elapses while showing a stale read still correctly flips to
  // Free rather than displaying an expired trial as still active.
  const displayIsTrial = entitlementsError
    ? displayRole !== 'pro' && displayTrialEndsAt !== null && displayTrialEndsAt > now
    : isTrial;

  if (displayIsTrial) {
    const daysLeft = displayTrialEndsAt != null
      ? trialDaysLeft(displayTrialEndsAt - now)
      : null;
    return (
      /* A link to /upgrade (owner, 2026-10-07): the badge was a dead span, so a trial user's one visible plan marker did
         nothing when pressed. */
      <Link href="/upgrade" className="plan-badge plan-badge-trial plan-badge-link" title={t('PLAN_BADGE_TRIAL_TITLE')}>
        {/* Row 301 (the trial badge too): the word and ", 14D" are ONE flex item, so the badge's gap never falls before the comma; Chinese takes its own comma. */}
        <span>{t('PLAN_BADGE_TRIAL_TEXT')}
        {/* #1222: the day count is its own span so the narrow nav bands
            (768-917px, 918-944px) can hide it without touching the badge
            everywhere else it renders (settings, upgrade). "TRIAL · 14D"
            (11 chars) is nearly 3x "FREE" (4 chars) - PM/DevOps measured it
            clipping the avatar by over 50px at 768px, not just thin, once
            the earlier FREE-only fix was in place. `title="Trial"` above
            does NOT carry the day count - it says "Trial", same as this
            span says when visible. TrialBanner (mounted globally in
            AppShell.tsx) is what still shows the live countdown to anyone
            who can't see this span, on every page, every width - hiding
            it here removes only the second, redundant copy of that
            number. */}
        {daysLeft != null && <span className="plan-badge-trial-days">{`${locale === 'zh' ? '，' : ', '}${daysLeft}D`}</span>}</span>
      </Link>
    );
  }

  if (displayRole === 'pro') {
    return (
      <span className="plan-badge plan-badge-pro" title={t('PLAN_BADGE_PRO_TITLE')}>
        <svg className="plan-badge-pro-star" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
          <path d="M10,1 12.06,7.17 18.56,7.22 13.33,11.08 15.29,17.28 10,13.5 4.71,17.28 6.67,11.08 1.44,7.22 7.94,7.17 Z" />
        </svg>
        {t('PLAN_BADGE_PRO_TEXT')}
      </span>
    );
  }

  /* Free: a link to /upgrade with the word on it (owner, 2026-10-07: Free users could not find Upgrade). The word is
     always in the DOM so the link's name is "FREE Upgrade"; the narrow nav bands hide it visually (globals.css), as
     they do the trial day count, so the bar does not overflow there. The touch target is widened by .plan-badge-link's
     ::after, not by padding, so the badge keeps its size. */
  return (
    <Link href="/upgrade" className="plan-badge plan-badge-free plan-badge-link" title={t('TNAV_UPGRADE_LABEL')}>
      {/* Row 301: the word and ", Upgrade" are ONE flex item, so the badge's gap never falls before the comma; Chinese takes its own comma, no space. */}
      <span>{t('PLAN_BADGE_FREE_TEXT')}<span className="plan-badge-upgrade">{`${locale === 'zh' ? '，' : ', '}${t('TNAV_UPGRADE_LABEL')}`}</span></span>
    </Link>
  );
}
