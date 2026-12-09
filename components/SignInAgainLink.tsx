'use client';
import { useLabels } from '@/lib/labels';

/* "Session expired" used to be a dead end: a line and nothing to press. This is the way forward (OWNER-RULES 30, 142t): sign in, and come back to this same page. A full page
 * load, like the other sign-in links after a failure, so no half-dead client state is carried into the new session. Renewing the session quietly is the auth library's own job
 * and has already failed by the time this shows. */
export default function SignInAgainLink() {
  const { t } = useLabels();
  const next = typeof window === 'undefined' ? '/' : window.location.pathname + window.location.search;
  return (
    // eslint-disable-next-line @next/next/no-html-link-for-pages
    <a href={`/login?next=${encodeURIComponent(next)}`} data-testid="sign-in-again"
       style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, marginLeft: 8, color: 'inherit', fontWeight: 700, textDecoration: 'underline' }}>
      {t('SIGN_IN_AGAIN_LINK')}
    </a>
  );
}
