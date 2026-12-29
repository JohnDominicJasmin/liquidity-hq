'use client';
import { signInReturnHref, signInWallHref } from '@/lib/signInWall';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth, BAN_NOTICE_KEY } from './AuthProvider';
import { useLabels } from '@/lib/labels';

interface Props {
  children: React.ReactNode;
  title?: string;
  desc?: string;
  /** The button opens the sign-up (a member can switch to sign in there, ?next= kept) and says "Sign up free" (PM, item M: Alerts). */
  signUp?: boolean;
}

/**
 * Shows a sign-in prompt in place of children when the user is not authenticated.
 * Renders nothing while auth state is loading (avoids flash of gate for signed-in users).
 */
export default function AuthGate({ children, title, desc, signUp = false }: Props) {
  const { user, loading } = useAuth();
  const { t } = useLabels();
  const [banned, setBanned] = useState(false);
  /* The page the visitor is on, with its query, is the way back after signing in (the calculator's prefilled trade, a coin): read after mount so the server and the first render agree. */
  const [here, setHere] = useState<string | null>(null);
  useEffect(() => { setHere(window.location.pathname + window.location.search); }, []);

  // One-time read: the flag is set right before AuthProvider's realtime
  // ban-kill signs this tab out, so it's only ever present the instant that
  // fires - clearing it means a normal future sign-out doesn't misreport as
  // a ban.
  useEffect(() => {
    if (sessionStorage.getItem(BAN_NOTICE_KEY)) {
      setBanned(true);
      sessionStorage.removeItem(BAN_NOTICE_KEY);
    }
  }, []);

  if (loading) return null;

  if (!user) {
    return (
      <div className="auth-gate">
        <div className="auth-gate-title">{title ?? t('AUTH_GATE_TITLE')}</div>
        <div className="auth-gate-desc">
          {banned ? t('AUTH_GATE_BANNED_DESC') : (desc ?? t('AUTH_GATE_DESC'))}
        </div>
        {signUp
          ? <Link href={signInWallHref(here)} className="auth-gate-btn">{t('UPGRADE_GATE_SIGN_UP_FREE')}</Link>
          : <Link href={signInReturnHref(here)} className="auth-gate-btn">{t('AUTH_GATE_SIGN_IN_BUTTON')}</Link>}
      </div>
    );
  }

  return <>{children}</>;
}
