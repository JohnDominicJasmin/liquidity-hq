'use client';
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useAuth } from '@/components/AuthProvider';
import { useLabels } from '@/lib/labels';
import { useDialogFocusTrap } from '@/lib/useDialogFocusTrap';
import { Lock } from '@/components/icons';
import { useBackCloses } from '@/lib/useBackCloses';
import { signInWallHref } from '@/lib/signInWall';
import { TRIAL_DAYS } from '@/lib/limits';

/* ONE PRO ROW PER PAGE (owner, 2026-11-17: at most two upgrade texts per page). Locked PANELS do not render as cards or rows of their own: each registers its name here, and the first one on the page renders a single
   row where it sits - the lock icon and "With Pro: <names>" - that opens the shared upgrade sheet. The provider is keyed by the route, so a navigation starts a fresh list. Locked CONTROLS (buttons, chips) are lock
   icons with no words and open the same sheet through their own handlers. Without a provider (a test, a page outside the shell) a panel falls back to its own one-line row. */
/* `signUpBack`: the page a signed-out visitor returns to after a free sign-up, given only by a panel whose lock the TRIAL opens (PM, item M). */
interface ProLockItem { id: string; title: string; signUpBack?: string }
interface ProLockCtx { items: ProLockItem[]; register: (i: ProLockItem) => void; unregister: (id: string) => void; openSheet: (feature: string, signUpBack?: string) => void }
const ProLockContext = createContext<ProLockCtx | null>(null);

export function ProLockProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ProLockItem[]>([]);
  const [sheet, setSheet] = useState<{ feature: string; signUpBack?: string } | null>(null);
  const register = useCallback((i: ProLockItem) => setItems(prev => (prev.some(p => p.id === i.id) ? prev.map(p => (p.id === i.id ? i : p)) : [...prev, i])), []);
  const unregister = useCallback((id: string) => setItems(prev => prev.filter(p => p.id !== id)), []);
  const openSheet = useCallback((feature: string, signUpBack?: string) => setSheet({ feature, signUpBack }), []);
  const value = useMemo(() => ({ items, register, unregister, openSheet }), [items, register, unregister, openSheet]);
  return (
    <ProLockContext.Provider value={value}>
      {children}
      <UpgradeGateModal open={sheet !== null} onClose={() => setSheet(null)} feature={sheet?.feature} signUpBack={sheet?.signUpBack} />
    </ProLockContext.Provider>
  );
}

/* A locked panel's registration. Returns whether THIS panel is the one that draws the row, and the names to list. Layout effects run before paint, so the first row appears with the page and nothing shifts. */
export function useProLock(title: string, signUpBack?: string): { ready: boolean; leader: boolean; names: string[]; open: () => void } {
  const ctx = useContext(ProLockContext);
  const id = useId();
  const { register, unregister } = ctx ?? { register: () => {}, unregister: () => {} };
  useLayoutEffect(() => {
    if (!ctx) return;
    register({ id, title, signUpBack });
    return () => unregister(id);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, title, signUpBack, !!ctx]);
  const first = useRef(title);
  first.current = title;
  if (!ctx) return { ready: true, leader: true, names: [title], open: () => {} };
  const leaderId = ctx.items[0]?.id;
  /* The sheet promises the trial only when EVERY panel it names is one the trial opens. */
  const back = ctx.items.length > 0 && ctx.items.every(i => i.signUpBack) ? ctx.items[0].signUpBack : undefined;
  return { ready: ctx.items.length > 0, leader: leaderId === id, names: ctx.items.map(i => i.title), open: () => ctx.openSheet(ctx.items[0]?.title ?? title, back) };
}

/* The one row. */
export function ProRow({ names, onOpen }: { names: string[]; onOpen: () => void }) {
  const { t } = useLabels();
  return (
    <button
      type="button"
      data-testid="locked-feature"
      className="locked-card-term-wrap"
      onClick={onOpen}
      style={{ ...SURFACE, display: 'flex', alignItems: 'center', gap: 8, width: '100%', minHeight: 44, padding: '8px 14px', cursor: 'pointer', textAlign: 'left', font: 'inherit', fontSize: 'var(--fs-label)', fontWeight: 600, color: 'var(--txt2)' }}
    >
      <Lock size={14} aria-hidden="true" style={{ color: 'var(--txt3)', flexShrink: 0 }} />
      <span style={{ flex: 1, minWidth: 0 }}>{t('UPGRADE_GATE_WITH_PRO')} {names.join(', ')}</span>
      <svg width="10" height="10" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}><path d="M3 5l4 4 4-4" /></svg>
    </button>
  );
}

interface Props {
  open: boolean;
  onClose: () => void;
  // Short human-readable name of the thing that was locked, e.g.
  // "5 minute timeframe" or "Absorption Detector" - shown in the headline.
  feature?: string;
  /** Set only by a lock the trial opens: a signed-out visitor is offered the free sign-up, back to this page. */
  signUpBack?: string;
  /** The lock's own line in place of the general body (the Arena's coin lock: what the trial or Free covers on that coin). */
  detail?: string;
}

/* A FREE SIGN-UP OPENS WHAT THIS LOCK SHOWS (PM, item M): a signed-out visitor at a lock the trial opens is told a first account comes with the trial and
   is sent to sign up and back to the page, not to Pricing. Null for a signed-in account (today's sheet, word for word), while the account is still being
   read, and for a lock the trial does not open. */
export function useSignUpOffer(signUpBack: string | undefined): string | null {
  const { user, loading } = useAuth();
  return signUpBack && !loading && !user ? signInWallHref(signUpBack) : null;
}

// In-place stand-in rendered where a Pro-only card would normally sit, so the
// page layout keeps its rhythm instead of sections silently vanishing for
// free users. Clicking it opens the full UpgradeGateModal via onUnlock.
/* TERMINAL SURFACE TREATMENT (#926, collapsed to terminal-only #1111
 * Pattern C). Flat: no gradient, no shadow, 1px hairline - the gradient was
 * the thing that read as "current design" even once the corners went
 * square. The three `*-term-wrap` classes below still carry a real effect
 * (`border-radius: 0 !important` in globals.css, `[data-design="terminal"]`
 * scoped) and stay applied unconditionally now that terminal is the only
 * design left, rather than being deleted as inert. */
const SURFACE = { background: 'var(--bg1)', border: '1px solid var(--bdr)', boxShadow: 'none' };

export function LockedFeatureCard({ title, description, onUnlock, signUpBack }: {
  title: string;
  description: string;
  onUnlock: () => void;
  /** Only for a panel the trial opens: a signed-out visitor's row opens the sheet with the free sign-up instead of `onUnlock`. */
  signUpBack?: string;
}) {
  const { t } = useLabels();
  const lock = useProLock(title, signUpBack);
  const signUp = useSignUpOffer(signUpBack);
  /* Not the first locked panel on the page: nothing of its own (its name is in the page's one row). Before the first registration lands (same commit, before paint) nothing renders either. */
  if (!lock.ready || !lock.leader) return null;
  const standalone = lock.names.length === 1 && lock.names[0] === title;
  return (
    <div title={description}>
      <ProRow names={lock.names} onOpen={standalone && !signUp ? onUnlock : lock.open} />
    </div>
  );
}

// #1119: rendered where LockedFeatureCard would normally sit, but ONLY when
// entitlementStatus is 'unknown' - a read that failed after every retry, not
// a confirmed free account. Deliberately NOT LockedFeatureCard with different
// copy: that component asserts "you are not entitled", which is exactly the
// assertion this state must not make (owner ruling, #1119 - neither fail-open
// nor fail-closed). No upsell CTA, because pitching Pro at someone we cannot
// even confirm is signed into a real plan is the wrong moment for it. Retry
// re-runs AuthProvider's entitlements fetch (a fresh sequence of attempts,
// not just a re-render).
export function EntitlementUnknownCard({ title, onRetry }: {
  title: string;
  onRetry: () => void;
}) {
  const { t } = useLabels();
  return (
    <div data-testid="entitlement-unknown" className="locked-card-term-wrap" style={{
      ...SURFACE,
      borderRadius: 'var(--radius-card, 12px)',
      padding: '18px 20px',
      display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap',
    }}>
      <div style={{ flex: '1 1 260px', minWidth: 0 }}>
        <div style={{
          fontFamily: 'var(--font-mono, monospace)',
          fontSize: 'var(--fs-micro)', fontWeight: 600,
          color: 'var(--txt3)', marginBottom: 6,
        }}>
          {t('ENTITLEMENT_UNKNOWN_EYEBROW')}
        </div>
        <div style={{ fontSize: 'var(--fs-card-title)', fontWeight: 700, color: 'var(--txt)', marginBottom: 4 }}>{title}</div>
        <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', lineHeight: 1.6 }}>{t('ENTITLEMENT_UNKNOWN_DESC')}</div>
      </div>
      <button
        onClick={onRetry}
        style={{
          background: 'transparent', color: 'var(--txt2)', border: '0.5px solid var(--bdr)', cursor: 'pointer',
          fontSize: 'var(--fs-label)', fontWeight: 700, padding: '9px 16px', borderRadius: 8,
          flexShrink: 0,
        }}
      >
        {t('ENTITLEMENT_UNKNOWN_RETRY_BUTTON')}
      </button>
    </div>
  );
}

// Full-page counterpart to EntitlementUnknownCard, for routes that use
// FullPageUpgradeGate for a confirmed-free visitor (e.g. /backtest).
export function FullPageEntitlementUnknown({ title, onRetry }: { title: string; onRetry: () => void }) {
  const { t } = useLabels();
  return (
    <div className="upgrade-gate-term-wrap" style={{ minHeight: '70vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div style={{
        width: '100%', maxWidth: 480,
        ...SURFACE,
        borderRadius: 'var(--radius-card, 12px)',
        padding: '34px 34px 30px',
      }}>
        <div style={{
          fontFamily: 'var(--font-mono, monospace)',
          fontSize: 'var(--fs-micro)', fontWeight: 600,
          color: 'var(--txt3)', marginBottom: 14,
        }}>
          {t('ENTITLEMENT_UNKNOWN_EYEBROW')}
        </div>
        <h1 style={{ fontSize: 'var(--fs-section)', fontWeight: 800, color: 'var(--txt)', margin: '0 0 10px', lineHeight: 1.25 }}>
          {title}
        </h1>
        <p style={{ fontSize: 'var(--fs-body)', color: 'var(--txt2)', lineHeight: 1.7, margin: '0 0 22px' }}>
          {t('ENTITLEMENT_UNKNOWN_DESC')}
        </p>
        <button
          onClick={onRetry}
          style={{
            display: 'block', width: '100%', textAlign: 'center',
            background: 'transparent', color: 'var(--txt2)', border: '0.5px solid var(--bdr)',
            fontSize: 'var(--fs-body)', fontWeight: 700,
            padding: '12px 16px', borderRadius: 8, cursor: 'pointer',
          }}
        >
          {t('ENTITLEMENT_UNKNOWN_RETRY_BUTTON')}
        </button>
      </div>
    </div>
  );
}

// Shared by the modal below and FullPageUpgradeGate. Both send the buyer to
// /upgrade and NEVER to a payment page (#861).
//
// This used to hand out a Lemon Squeezy checkout link whenever that link was
// set. Lemon Squeezy rejected the store, so on a host where the variable
// survived, "Upgrade" on any locked card opened a dead store and skipped
// /upgrade altogether. There is nothing to deep-link to any more in any case:
// paying is a choice of plan and then of payment method, and both live on
// /upgrade, which also says so plainly when nothing is on sale yet.
//
// So this reads no payment setting at all. Signed-in users go to /upgrade;
// signed-out users go to sign-up with /upgrade as the destination, because a
// payment has to be matched to an account.
export function useUpgradeHref() {
  const { user } = useAuth();
  return user ? '/upgrade' : '/login?signup=1&next=/upgrade';
}

// Full-page stand-in for when an entire route is Pro-only (e.g. /backtest),
// as opposed to a single card (LockedFeatureCard) or an interrupting paywall
// (UpgradeGateModal). Same copy conventions as both - one "Pro Feature"
// eyebrow + CTA pattern instead of three hand-rolled versions drifting apart.
export function FullPageUpgradeGate({ title, description }: { title: string; description: string }) {
  const ctaHref = useUpgradeHref();
  const { t } = useLabels();
  return (
    <div className="upgrade-gate-term-wrap" style={{ minHeight: '70vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div style={{
        width: '100%', maxWidth: 480,
        ...SURFACE,
        borderRadius: 'var(--radius-card, 12px)',
        padding: '34px 34px 30px',
      }}>
        <div style={{
          fontFamily: 'var(--font-mono, monospace)',
          fontSize: 'var(--fs-micro)', fontWeight: 600,
          color: 'var(--accent-2)', marginBottom: 14,
        }}>
          {t('UPGRADE_GATE_PRO_FEATURE_LABEL')}
        </div>
        <h1 style={{ fontSize: 'var(--fs-section)', fontWeight: 800, color: 'var(--txt)', margin: '0 0 10px', lineHeight: 1.25 }}>
          {title}
        </h1>
        <p style={{ fontSize: 'var(--fs-body)', color: 'var(--txt2)', lineHeight: 1.7, margin: '0 0 22px' }}>
          {description}
        </p>
        <a
          href={ctaHref}
          style={{
            display: 'block', textAlign: 'center',
            background: 'var(--accent-solid)', color: 'var(--on-accent)',
            fontSize: 'var(--fs-body)', fontWeight: 700,
            padding: '12px 16px', borderRadius: 8,
            textDecoration: 'none',
          }}
        >
          {t('UPGRADE_GATE_CTA')}
        </a>
        <div style={{ textAlign: 'center', marginTop: 14 }}>
          <Link href="/upgrade" className="hit44" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', textDecoration: 'underline', textUnderlineOffset: 2, display: 'inline-flex', alignItems: 'center', minHeight: 24 }}>
            {t('UPGRADE_GATE_COMPARE_LINK')}
          </Link>
        </div>
      </div>
    </div>
  );
}

// Paywall modal shown when a free user taps a Pro-only feature. The CTA goes
// to /upgrade (see useUpgradeHref above), never straight to a payment page.
export default function UpgradeGateModal({ open, onClose, feature, signUpBack, detail }: Props) {
  // V7 (navigation plan): Back closes this window only; the page behind it does not change (lib/useBackCloses.ts).
  const upgradeHref = useUpgradeHref();
  const signUp = useSignUpOffer(signUpBack);
  const ctaHref = signUp ?? upgradeHref;
  const { t } = useLabels();
  // #1243: focus-in/trap/restore. Escape is now handled inside this hook -
  // the window keydown listener below is body-scroll-lock only.
  const dialogRef = useDialogFocusTrap<HTMLDivElement>(open, onClose);
  useBackCloses(open, onClose, 'upgrade-gate', { container: dialogRef });

  // Body scroll locks while open
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [open]);

  if (!open) return null;

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={signUp ? t('UPGRADE_GATE_SIGN_UP_FREE') : t('UPGRADE_GATE_CTA')}
      className="upgrade-modal-term-wrap"
      style={{
        position: 'fixed', inset: 0, zIndex: 10000,
        background: 'color-mix(in srgb, var(--bg0) 82%, transparent)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 20,
        overflowY: 'auto',   // G3: reachable on a short screen
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: 440, margin: 'auto',   // G3
          ...SURFACE,
          borderRadius: 'var(--radius-card, 12px)',
          padding: '30px 30px 26px',
        }}
      >
        {/* Micro-label */}
        <div style={{
          fontFamily: 'var(--font-mono, monospace)',
          fontSize: 'var(--fs-micro)', fontWeight: 600,
          color: 'var(--accent-2)', marginBottom: 14,
        }}>
          {t('UPGRADE_GATE_PRO_FEATURE_LABEL')}
        </div>

        <h2 style={{ fontSize: 'var(--fs-section)', fontWeight: 800, color: 'var(--txt)', margin: '0 0 10px', lineHeight: 1.25 }}>
          {feature ? t('UPGRADE_GATE_HEADLINE_FEATURE', { feature }) : t('UPGRADE_GATE_HEADLINE_DEFAULT')}
        </h2>

        {/* Signed out at a lock the trial opens: the trial line in the body's place. The body and the bullets ("signals on every coin", "on every coin")
            are left out beside it, so the trial is not read as signals on every coin (PM, item M). */}
        {signUp ? (
          <p data-testid="upgrade-gate-trial-line" style={{ fontSize: 'var(--fs-body)', color: 'var(--txt2)', lineHeight: 1.7, margin: '0 0 20px' }}>
            {t('UPGRADE_GATE_TRIAL_LINE', { days: String(TRIAL_DAYS) })}
          </p>
        ) : (<>
        <p data-testid={detail ? 'upgrade-gate-detail' : undefined} style={{ fontSize: 'var(--fs-body)', color: 'var(--txt2)', lineHeight: 1.7, margin: '0 0 20px' }}>
          {!detail ? t('UPGRADE_GATE_BODY') : t('UPGRADE_GATE_BODY')}
        </p>

        {/* Value bullets */}
        <ul style={{ listStyle: 'none', margin: '0 0 24px', padding: 0, display: 'grid', gap: 9 }}>
          {([
            'UPGRADE_GATE_BULLET_1',
            'UPGRADE_GATE_BULLET_2',
            /* There is no BULLET_3 - it used to be "Full backtesting across
               every coin and timeframe", removed rather than commented out.
               Owner's ruling: /backtest is an internal tool that was never
               for sale, not a Pro feature waiting to ship (#273 originally
               framed the hide as temporary; it isn't). Deleting the line is
               correcting an advert for something we don't offer, not hiding
               a bug - see the matching removal on app/upgrade/page.tsx. */
            'UPGRADE_GATE_BULLET_4',
            'UPGRADE_GATE_BULLET_5',
          ] as const).map(k => (
            <li key={k} style={{ display: 'flex', gap: 10, alignItems: 'baseline', fontSize: 'var(--fs-label)', color: 'var(--txt2)', lineHeight: 1.5 }}>
              <span style={{ color: 'var(--green)', fontSize: '0.75rem', flexShrink: 0 }}>✓</span>
              {t(k)}
            </li>
          ))}
        </ul>
        </>)}

        {/* CTA */}
        <a
          href={ctaHref}
          style={{
            display: 'block', textAlign: 'center',
            background: 'var(--accent-solid)', color: 'var(--on-accent)',
            fontSize: 'var(--fs-body)', fontWeight: 700,
            padding: '12px 16px', borderRadius: 8,
            textDecoration: 'none',
          }}
        >
          {signUp ? t('UPGRADE_GATE_SIGN_UP_FREE') : t('UPGRADE_GATE_CTA')}
        </a>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 }}>
          <Link href="/upgrade" className="hit44" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', textDecoration: 'underline', textUnderlineOffset: 2, display: 'inline-flex', alignItems: 'center', minHeight: 24 }}>
            {t('UPGRADE_GATE_COMPARE_LINK')}
          </Link>
          <button
            onClick={onClose}
            className="hit44"
            style={{
              background: 'none', border: 'none', cursor: 'pointer',
              fontSize: 'var(--fs-caption)', color: 'var(--txt3)', padding: '4px 2px',
            }}
          >
            {t('UPGRADE_GATE_NOT_NOW')}
          </button>
        </div>
      </div>
    </div>
  );
}
