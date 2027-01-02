'use client';
/* The Monochrome Terminal shell nav (#599, #413).
 *
 * Every one of the 18 design frames carries the identical nav - the same five
 * KEYS, the same 44px desktop bar, the same 38px mobile header and 60px bottom
 * tab bar. That is what makes this shell-level rather than per-screen: it is
 * not the dashboard's nav that arena happens to reuse, it is one nav that all
 * of them render inside.
 *
 * The CSS for it has existed since the #413 batch and was wired to nothing.
 * #616 corrected the desktop bar's values against the frames and #626 did the
 * mobile block; this file is what finally renders them.
 *
 * WHERE THE FIVE DESTINATIONS COME FROM. The frames name the keys - desk,
 * arena, scan, flow, book - but never bind them to routes, and the per-frame
 * "active" argument is not a mapping either: Setup Scanner.dc.html defines
 * navDesk, navArena, navScan, navFlow AND navBook in one file, because the
 * frames are a shared template exposing all five states as variants. The
 * binding for the three non-obvious ones comes from the landing frame's
 * feature grid, which is the only place the canvas defines what the words
 * mean: tag 'SCANNER' = "Setup scanner", tag 'FLOW' = "Funding and
 * correlation", tag 'JOURNAL' = "Journal and expectancy". PLAYBOOK is its own
 * separate tag there, which is what rules out book -> /playbook.
 *
 * WHAT IS DELIBERATELY NOT HERE. The frames draw a ⌘K chip in the desktop
 * bar and .tnav-kbd styles it. This product has no command palette - so the
 * chip is omitted rather than rendered, because a keyboard hint for a
 * shortcut that does not exist is decoration claiming to be functionality.
 * The CSS rule stays unused against the day a palette is built (#599).
 *
 * WHAT IS DELIBERATELY ADDED. The frames give mobile a five-item tab bar and
 * no drawer opener, but five tabs cannot reach twenty routes and the drawer
 * has to stay. The opener goes in the 38px header, in the space the frame
 * leaves empty, rather than as a sixth tab - the frame is explicit that the
 * tab bar is repeat(5,1fr) and silent about that gap, and a divergence
 * belongs where the design is silent, never where it is specific. */


import SignInReturnLink from '@/components/SignInReturnLink';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { useState, useEffect, useRef } from 'react';
import BrandMark from './BrandMark';
import { useAuth } from './AuthProvider';
import { track } from '@/lib/analytics';
import UsageModal from './UsageModal';
import { useTheme } from '@/lib/theme';
import { IconSun, IconMoon, IconGear } from './icons';
import LanguageNavSwitcher from './LanguageNavSwitcher';
import PlanBadge from './PlanBadge';
import { useLabels } from '@/lib/labels';
import { fmtDuration } from '@/lib/durationText';
import type { LabelKey } from '@/lib/labelKeys';
/* The SAME arrays the current design's nav renders, imported rather than
   copied (#714). The owner's complaint was that this bar reaches less than the
   nav it replaced; two lists that must agree and nothing making them agree is
   how that gap reappears a month from now. */
import { SCANNERS, TOOLS, PRIMARY, TAIL, TERMINAL_TABS as ITEMS, screenNameFor, isActive } from '@/lib/navRoutes';
import { getCurrentWindow, getLocalNow } from '@/lib/session';
import { trText } from '@/lib/marketReadText';
import { useShowFreeUpgrade } from '@/components/UpgradePill';
import { isPlainClick } from '@/lib/navClick';

/* Icon paths transcribed from the frames' own ICON map (Dashboard
   2a.dc.html:319-325), not redrawn. viewBox 0 0 20 20, stroked at 1.5 with
   round caps, exactly as the frames render them at :302. */
const ICON: Record<string, string> = {
  desk:  'M3.2 3.2h5.6v5.6H3.2zM11.2 3.2h5.6v5.6h-5.6zM3.2 11.2h5.6v5.6H3.2zM11.2 11.2h5.6v5.6h-5.6z',
  arena: 'M11 1.5 3.5 11.5H9L8 18.5 16 8H10.5L11 1.5Z',
  scan:  'M10 2.6v3.2M10 14.2v3.2M2.6 10h3.2M14.2 10h3.2M10 6.9a3.1 3.1 0 1 0 0 6.2 3.1 3.1 0 0 0 0-6.2z',
  flow:  'M2.5 10.5h3l2-5 3 9 2-6 1.5 2h3.5',
  book:  'M5 2.8h8.5A1.5 1.5 0 0 1 15 4.3v12.9H6.5A1.5 1.5 0 0 1 5 15.7V2.8ZM5 14.2h10M7.5 6h4.5M7.5 9h4.5',
};


/* Minutes left in the window that is running right now.
 *
 * lib/session.ts has no helper for this - getCurrentWindow() answers "which
 * window" and getUpcomingWindows() counts down to FUTURE ones. So this walks
 * forward a minute at a time until the window changes, which is the same
 * technique getUpcomingWindows already uses internally to find a window's
 * start. The number therefore comes out of the enforced windows rather than
 * being estimated from their labels.
 *
 * Returns null when nothing is running, and the caller renders the session
 * name alone rather than a fabricated duration. The 8h ceiling is a guard,
 * not a business rule: the longest window this file defines is 4h30m, so
 * hitting it means the window logic changed and the honest answer is "no
 * duration" rather than a number from a runaway loop. */
function minutesLeftInWindow(now: Date): number | null {
  const current = getCurrentWindow(now);
  if (!current) return null;

  const LIMIT_MIN = 8 * 60;
  for (let m = 1; m <= LIMIT_MIN; m++) {
    const ahead = new Date(now.getTime() + m * 60_000);
    const win = getCurrentWindow(ahead);
    if (!win || win.name !== current.name) return m;
  }
  return null;
}

/* The pill's remaining time in the site language (#1185, QA run 43488714267: "1h 48m" stayed English beside a localized session name). English output is unchanged ("1h 48m", "5m"). */
function formatRemaining(t: (key: LabelKey) => string, mins: number): string {
  return mins <= 0 ? `0${t('DURATION_UNIT_M')}` : fmtDuration(t, mins * 60, false);
}



/* The two groups the current design's nav discloses, same names and same
   contents (#714). NAV_* label keys, not TNAV_*: these are the words the other
   nav already uses for these destinations, and inventing terminal-specific
   ones would let the two drift into calling the same page different things.

   `as const`, NOT `as LabelKey`. My first version cast to LabelKey and tsc
   passed while both keys - NAV_SECTION_SCANNERS, NAV_SECTION_TOOLS - did not
   exist anywhere: the cast asserts the type instead of checking it, so the
   labels would have rendered as raw key strings in the bar. A cast that
   silences the compiler is not a type. */
const DROPDOWNS = [
  { key: 'scanners' as const, labelKey: 'NAV_DROPDOWN_SCANNERS' as const, items: SCANNERS },
  { key: 'tools'    as const, labelKey: 'NAV_DROPDOWN_TOOLS'    as const, items: TOOLS },
];


interface TerminalNavProps {
  /** Opens the existing nav drawer. The frames draw no opener on mobile, and
   *  without one the ~15 drawer-only routes become unreachable in terminal. */
  onOpenDrawer: () => void;
}

export default function TerminalNav({ onOpenDrawer }: TerminalNavProps) {
  const pathname = usePathname();
  /* THE SIGN-IN LINK KEEPS THE PAGE'S QUERY, LIKE THE SIGN-IN WALL (QA, staging full run, no-duplicate-controls): the wall's button already returned to path + query (a prefilled trade, a coin); this link dropped the query, so two "Sign In" controls on one page went to two different places. Read after mount so the server and the first render agree. */
  const { t } = useLabels();
  const { user, loading: authLoading, signOut } = useAuth();
  const showFreeUpgrade = useShowFreeUpgrade();
  const { theme, toggleTheme } = useTheme();
  const [session, setSession] = useState<{ name: string; left: number | null } | null>(null);

  /* #714. The owner reported this bar twice: "the top navigation bar. It got
     down. I need you to put it back." It carried five tabs against the current
     design's eight items and two dropdowns, so everything else was reachable
     only through the drawer - and on desktop that is one unlabelled avatar.
     Same grouping, same route lists, same disclosure shape as the nav it
     replaced; the labels stay TNAV_* because renaming the five is the owner's
     call and not part of this. */
  const [openDrop, setOpenDrop] = useState<'scanners' | 'tools' | 'account' | null>(null);
  const [usageOpen, setUsageOpen] = useState(false);
  // QA #1245: "View Usage" is a dropdown menu item that unmounts in the same
  // click that opens UsageModal (setOpenDrop(null) closes the dropdown
  // containing it) - useDialogFocusTrap's document.activeElement capture
  // finds nothing left by the time its effect runs. The avatar button that
  // owns the dropdown stays mounted regardless, so it's passed as the
  // explicit focus-return target instead.
  const avatarBtnRef = useRef<HTMLButtonElement>(null);
  // #1149: same reasoning as NavDrawer's signingOut - closing the dropdown
  // the instant Sign Out is clicked hid the only place feedback could show,
  // so a slow-but-working network looked identical to a broken button.
  const [signingOut, setSigningOut] = useState(false);
  useEffect(() => {
    if (!openDrop) return;
    /* Close on any click that is not inside the open menu. The current
       design's nav does this with the same listener and a stopPropagation on
       the wrapper - matched deliberately rather than reinvented, so the two
       behave identically for someone moving between designs. */
    const close = () => setOpenDrop(null);
    /* Escape closes it too (#1309 item 3, R-32) and puts focus back on the trigger that owns the menu -
       otherwise a keyboard user who opened it is left on a control that no longer exists. */
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const trigger = document.querySelector<HTMLElement>(`[data-drop-trigger="${openDrop}"]`);
      setOpenDrop(null);
      trigger?.focus();
    };
    document.addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('click', close); document.removeEventListener('keydown', onKey); };
  }, [openDrop]);

  /* Resolved after mount, never during render: getLocalNow() reads the
     viewer's clock, so computing this on the server and again on the client
     produces two different strings for the same markup. Same reason
     DashboardTerminal's UTC stamp sits behind a mount guard. Re-derived every
     60s so the countdown and the window itself stay current without a
     reload. */
  useEffect(() => {
    const derive = () => {
      const now = getLocalNow();
      const win = getCurrentWindow(now);
      setSession(win ? { name: win.name, left: minutesLeftInWindow(now) } : null);
    };
    derive();
    const id = setInterval(derive, 60_000);
    return () => clearInterval(id);
  }, []);

  /* null, not '?' (#747). The fallback was a placeholder for initials that do
     not exist, and it rendered a bordered box containing a question mark next
     to the real SIGN IN control. Returning null lets the render gate below
     drop the element entirely rather than draw an empty identity. */
  const initials = user?.email?.[0]?.toUpperCase() ?? null;

  const tabs = (
    <nav className="tnav-tabs" aria-label={t('TNAV_ARIA_LABEL')}>
      {ITEMS.map(item => {
        const on = isActive(pathname, item.href);
        return (
          <Link
            key={item.key}
            href={item.href}
            className={`tnav-tab${on ? ' on' : ''}`}
            aria-current={on ? 'page' : undefined}
            /* V4 (navigation plan, 2026-12-25): the tab of the page already open does nothing. On the Arena it pushed a bare /arena entry, so the coin and
               timeframe kept in the address were lost on the way back, and Back had one extra step. */
            onClick={e => { if (pathname === item.href && isPlainClick(e)) e.preventDefault(); }}
          >
            <svg width="19" height="19" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d={ICON[item.key]} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="tnav-tab-label">{t(item.tabLabelKey)}</span>
          </Link>
        );
      })}
      {/* ASK AI IS THE SIXTH TAB ON PHONES (owner, 2026-12-14): a floating button either covered the page or hid from it. It opens the same panel (components/GrokChat.tsx). */}
      <button type="button" className="tnav-tab tnav-tab-ai" data-testid="tab-ask-ai" aria-label={t('GROK_FAB_LABEL')} onClick={() => window.dispatchEvent(new CustomEvent('grok-chat', { detail: {} }))}>
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 4.5H20V16.5H11L6.5 20.5V16.5H4Z" />
          <path d="M7.5 13L10.5 9.5L13.5 12L17 8" />
        </svg>
        <span className="tnav-tab-label">{t('TNAV_ASK_AI_TAB_LABEL')}</span>
      </button>
    </nav>
  );

  return (
    <>
      {/* Desktop 44px bar */}
      <header className="tnav">
        <Link href="/dashboard" className="tnav-brand">
          {/* tone="dark", NOT "mono" (#630). The mark's blue IS the design -
              BrandMark's own header records that the handoff's logo.png
              decodes to #2E7BFF/#6FD3FF/#1C3E76 and that frame 7a references
              it three times, which is why the colour check exempts it rather
              than "fixing" the component. mono paints the tile #080C15
              against a #08090a nav, so the mark all but vanished and read as
              a missing logo. LandingTerminal, already shipped and verified,
              uses tone="dark" radiusPct={0} - this now matches it.
              radius 0 is the design's blanket rule; compact is BrandMark's
              own guidance for <=24px, where three thin bars turn to mush. */}
          <BrandMark size={20} tone="dark" radiusPct={0} compact />
          <span className="tnav-wordmark">{t('TNAV_WORDMARK2')}</span>
        </Link>

        <nav className="tnav-items" aria-label={t('TNAV_ARIA_LABEL')}>
          {/* THE CURRENT DESIGN'S ITEM SET, rendered in terminal (#714).
              Owner: "the layout should be like the current design, but the
              design is on terminal theme."

              This bar used to carry five flat destinations - Overview, Scan,
              Flow, Book - where .app-bar carries three destinations and two
              groups. Those are not different LABELS for the same items, they
              are a different arrangement, so there is no coherent "same
              layout, terminal names": the names belong to the layout being
              replaced. Same items, same order, same grouping as .app-bar.

              What does NOT carry over is the visual language - no blue active
              pill, no radius, no shadow. That is the "but on terminal theme"
              half, and it lives in the CSS rather than here.

              ITEMS still exists and still drives the MOBILE tab bar above:
              the current design has a tab bar on small screens too, so the
              five-tab arrangement is correct there and only the desktop bar
              was wrong. */}
          {PRIMARY.map(item => {
            const on = isActive(pathname, item.path);
            return (
              <Link
                key={item.path}
                href={item.path}
                className={`tnav-item${on ? ' on' : ''}`}
                onClick={e => { if (pathname === item.path && isPlainClick(e)) e.preventDefault(); }}   // V4: the open page's link changes nothing
                aria-current={on ? 'page' : undefined}
              >
                {t(item.labelKey)}
              </Link>
            );
          })}

          {DROPDOWNS.map(d => {
            const open = openDrop === d.key;
            const groupActive = d.items.some(i => isActive(pathname, i.path));
            return (
              <div key={d.key} className="tnav-drop-wrap" onClick={e => e.stopPropagation()}>
                <button
                  type="button"
                  className={`tnav-item tnav-drop-btn${open || groupActive ? ' on' : ''}`}
                  onClick={() => setOpenDrop(v => (v === d.key ? null : d.key))}
                  data-drop-trigger={d.key}
                  aria-expanded={open}
                >
                  {t(d.labelKey)} <span aria-hidden="true">{open ? '▴' : '▾'}</span>
                </button>
                {open && (
                  <div className="tnav-dropdown">
                    {d.items.map(i => (
                      <Link
                        key={i.path}
                        href={i.path}
                        className={`tnav-drop-item${isActive(pathname, i.path) ? ' on' : ''}`}
                        onClick={e => { setOpenDrop(null); if (pathname === i.path && isPlainClick(e)) e.preventDefault(); }}
                      >
                        {t(i.labelKey)}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {TAIL.map(l => {
            const on = isActive(pathname, l.path);
            return (
              <Link
                key={l.path}
                href={l.path}
                className={`tnav-item${on ? ' on' : ''}`}
                onClick={e => { if (pathname === l.path && isPlainClick(e)) e.preventDefault(); }}
                aria-current={on ? 'page' : undefined}
              >
                {t(l.labelKey)}
              </Link>
            );
          })}
        </nav>

        <div style={{ flex: 1 }} />

        <div className="tnav-right">
          {/* Rendered only once resolved - no skeleton, because an empty slot
              in a nav reads as "nothing here", while a shimmering bar reads as
              a value that is about to appear. */}
          {session && (
            <span className="tnav-session" title={t('TNAV_SESSION_TIP')} suppressHydrationWarning>
              {session.left != null
                ? `${trText(t, session.name)}, ${formatRemaining(t, session.left)}`
                : trText(t, session.name)}
            </span>
          )}
          {/* No ⌘K chip - see the file header. */}

          {/* THEME TOGGLE (#714). The owner asked for it by name and it is the
              most consequential of the three: terminal has a full light palette
              - [data-design="terminal"][data-theme="light"], shipped in #563 -
              and until now NOTHING in the terminal UI could reach it. The
              palette existed and was unreachable without hand-editing
              localStorage. Same hook and same icons as the current bar, so the
              two cannot disagree about which way the switch points. */}
          <button
            type="button"
            className="tnav-icon-btn"
            onClick={toggleTheme}
            title={theme === 'dark' ? t('NAV_THEME_TO_LIGHT') : t('NAV_THEME_TO_DARK')}
            aria-label={theme === 'dark' ? t('NAV_THEME_TO_LIGHT') : t('NAV_THEME_TO_DARK')}
          >
            {theme === 'dark' ? <IconSun /> : <IconMoon />}
          </button>

          <LanguageNavSwitcher />

          <PlanBadge />

          {/* Sign In. Absent until now, so a signed-out visitor on a terminal
              app screen had no way to authenticate from the bar - the avatar
              opens the drawer, which is navigation, not auth. Gated on
              authLoading for the reason the current bar is: rendering "Sign In"
              to someone already signed in, for the frame before auth resolves,
              is worse than rendering nothing. */}
          {!authLoading && !user && (
            <SignInReturnLink className="tnav-signin">{t('NAV_SIGN_IN')}</SignInReturnLink>
          )}
          {/* THE NAV KEEPS ITS ROOM FROM THE FIRST PAINT (PM, 2 Jan 2027, .work/NAV-ROOM-PLAN.md): while the session is read, hidden copies hold the place of what
              will come: "Sign in" for a browser with no stored session, the account button and the settings wheel for one with a stored session (globals.css
              .tnav-hold, by RootDocument's pre-paint html[data-sess]). Not links, not buttons, not read out; gone as soon as the read answers. */}
          {authLoading && <span className="tnav-signin tnav-hold tnav-hold-out" aria-hidden="true">{t('NAV_SIGN_IN')}</span>}
          {authLoading && <div className="tnav-drop-wrap tnav-hold tnav-hold-in" aria-hidden="true"><span className="tnav-avatar" /></div>}
          {/* The avatar carries no behaviour again (#731).
              It was wired to open the drawer because hiding .app-bar for
              terminal took the hamburger with it, leaving no desktop route to
              anything outside the five tabs. #732 gave the bar those routes
              directly and #731 gates the drawer to mobile, so on desktop this
              click would now open nothing - a dead control on the most-used
              chrome in the app.
              Back to what the frames draw: an identity box with no behaviour.
              A <span>, not a disabled <button>, because a button that does
              nothing still takes focus and still announces itself as
              actionable. Mobile keeps .tnav-mmore as its opener.

              SIGNED OUT IT IS GONE ENTIRELY (#747). Owner: "wtf is this? pls
              remove if not needed." A dead <span> was the right answer to the
              question #731 asked - should this still be a control - but nobody
              asked the wider one, whether it should be here at all. Signed out
              there is no identity to show, SIGN IN is already beside it, and
              aria-hidden means it was not even announced: a box with a
              question mark in it.

              Signed in it stays, because a real initial IS an identity
              affordance and is presumably why the element exists. The gate is
              on `initials` rather than on `user` alone, so a signed-in account
              with no email address drops it too rather than reintroducing the
              same empty box by another route. */}
          {/* A CONTROL, not a badge (#929). This was a bare <span> with
              aria-hidden and no handler, so Usage, Settings and Sign out were
              unreachable from this nav entirely - and since #748 made terminal
              the default, that is every signed-in user's only top nav. The
              current design has had the menu at NavDrawer.tsx:410 all along;
              this is the same three destinations in the dropdown idiom this
              file already uses for Scanners and Tools, so click-outside and
              stopPropagation behave identically rather than being reinvented.

              aria-hidden is GONE. It was defensible on a decorative badge and
              is wrong on a button - it would have hidden the account menu from
              assistive tech completely. */}
          {!authLoading && initials && (
            <div className="tnav-drop-wrap" onClick={e => e.stopPropagation()}>
              <button
                ref={avatarBtnRef}
                type="button"
                className={`tnav-avatar${openDrop === 'account' ? ' on' : ''}`}
                onClick={() => setOpenDrop(v => (v === 'account' ? null : 'account'))}
                data-drop-trigger="account"
                aria-expanded={openDrop === 'account'}
                /* No label key exists for this and I am not adding one:
                   lib/labelDefaults.en.json is regenerated wholesale by
                   `npm run labels:regen`, so a hand-added entry is lost on the
                   next run. NavDrawer's equivalent button carries the same
                   literal - matching it keeps the two designs announcing the
                   same thing, and the copy decision belongs with whoever owns
                   the label set. Raised on #929. */
                aria-label={t('A11Y_ACCOUNT_MENU')}
                title={user?.email ?? undefined}
              >
                {initials}
              </button>
              {openDrop === 'account' && (
                <div className="tnav-dropdown tnav-account-menu">
                  {user?.email && <div className="tnav-drop-email">{user.email}</div>}
                  <button
                    type="button"
                    className="tnav-drop-item"
                    onClick={() => { setOpenDrop(null); setUsageOpen(true); }}
                  >
                    {t('NAV_VIEW_USAGE')}
                  </button>
                  {/* Free accounts only (owner, 2026-10-07: Free users could not find Upgrade). Hidden for Pro, for a
                      trial, and while the plan is unknown. */}
                  {showFreeUpgrade && (
                    <Link
                      href="/upgrade"
                      className="tnav-drop-item"
                      data-testid="account-menu-upgrade"
                      onClick={() => setOpenDrop(null)}
                    >
                      {t('UPGRADE_GATE_CTA')}
                    </Link>
                  )}
                  <Link
                    href="/settings"
                    className={`tnav-drop-item${isActive(pathname, '/settings') ? ' on' : ''}`}
                    onClick={() => setOpenDrop(null)}
                  >
                    {t('NAV_SETTINGS_LABEL')}
                  </Link>
                  <button
                    type="button"
                    className="tnav-drop-item"
                    disabled={signingOut}
                    onClick={async () => {
                      if (signingOut) return;
                      setSigningOut(true);
                      track.signOut();
                      await signOut();
                      /* Hard navigation, matching NavDrawer's note on #304 -
                         a router push leaves stale authed state behind. Not
                         closing the dropdown first (#1149) - it would hide
                         the spinner below for whatever this await took, and
                         the navigation discards it regardless. */
                      window.location.assign('/login');
                    }}
                  >
                    {signingOut ? <span className="login-spinner" /> : t('NAV_SIGN_OUT_MENU')}
                  </button>
                </div>
              )}
            </div>
          )}
          {/* SETTINGS COG (owner: "Settings is very hidden"): one tap from the bar for a signed-in visitor; the account menu keeps its Settings item too. */}
          {!authLoading && user && <Link href="/settings" className={`tnav-cog${isActive(pathname, '/settings') ? ' on' : ''}`} aria-label={t('NAV_SETTINGS_LABEL')} title={t('NAV_SETTINGS_LABEL')} aria-current={isActive(pathname, '/settings') ? 'page' : undefined} data-testid="tnav-settings-cog"><IconGear size={18} /></Link>}
          {authLoading && <span className="tnav-cog tnav-hold tnav-hold-in" aria-hidden="true" />}
        </div>
      </header>

      {/* Mobile 38px header */}
      <header className="tnav-mhead">
        <BrandMark className="tnav-mlogo" size={18} tone="dark" radiusPct={0} compact />
        <span className="tnav-mbrand">{screenNameFor(pathname, t)}</span>
        <span className="tnav-mscreen" />
        {session && (
          <span className="tnav-mstatus" suppressHydrationWarning>
            <span className="tnav-mdot" />
            <span className="tnav-mstatus-t">{trText(t, session.name)}</span>
          </span>
        )}
        {/* Plan indicator (#1089/#1094). Same component as the desktop bar -
            owner's ruling on placement, PM's on the collision with a long
            screen name (`.tnav-mbrand` yields via ellipsis, this never does):
            a badge that can silently disappear here would read as "not Pro"
            to a paying customer, the exact ambiguity PlanBadge exists to
            remove. */}
        <PlanBadge />
        {!authLoading && user && <Link href="/settings" className={`tnav-cog${isActive(pathname, '/settings') ? ' on' : ''}`} aria-label={t('NAV_SETTINGS_LABEL')} title={t('NAV_SETTINGS_LABEL')} aria-current={isActive(pathname, '/settings') ? 'page' : undefined} data-testid="tnav-settings-cog"><IconGear size={18} /></Link>}
        <button type="button" className="tnav-mmore" onClick={onOpenDrawer} aria-label={t('TNAV_MORE_ARIA')}>
          <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path d="M3 6h14M3 10h14M3 14h14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
      </header>

      {tabs}

      {/* The modal itself, which #929 forgot. The import, the state and the
          onClick all landed; nothing rendered the component, so setUsageOpen
          flipped a boolean nobody read and View Usage silently did nothing.

          That is the SAME defect #929 existed to fix - a control that looks
          right and does not work - reintroduced one menu item over, in the
          change that fixed it. Source review could not catch it: every line
          you would check was present and correct. QA caught it by clicking.

          Sibling of NavDrawer.tsx:465, which has always rendered it here. */}
      <UsageModal open={usageOpen} onClose={() => setUsageOpen(false)} triggerEl={avatarBtnRef.current} />
    </>
  );
}
