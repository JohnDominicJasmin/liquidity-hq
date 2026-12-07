'use client';
/* A page's own error screen (#2875 item 8): which page failed, a retry, and a way somewhere else, with the header still in place.
   It replaces falling through to the site-wide screen, which reloads nothing but itself. */
import { useEffect } from 'react';
import Link from 'next/link';
import { useLabels } from '@/lib/labels';
import type { LabelKey } from '@/lib/labelKeys';

/* `retry` re-fetches and re-renders the page's content (Next 16.3+); `reset` would only re-render what already failed. */
export type PageErrorProps = { error: Error & { digest?: string }; retry: () => void };

export default function PageError({ error, retry, page }: PageErrorProps & { page: LabelKey }) {
  const { t } = useLabels();

  useEffect(() => {
    /* Imported only when an error happens, as app/global-error.tsx does, so the SDK is not in every page's first load. */
    import('@sentry/nextjs').then(S => S.captureException(error)).catch(() => { /* monitoring unavailable */ });
  }, [error]);

  /* The way out never points at the page that just failed. */
  const away = page === 'NAV_DASHBOARD'
    ? { href: '/markets', label: 'NAV_MARKETS' as const }
    : { href: '/dashboard', label: 'NAV_DASHBOARD' as const };

  return (
    <div role="alert" style={{ minHeight: '50vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, textAlign: 'center' }}>
      <h1 style={{ margin: 0, fontSize: 'var(--fs-section)', color: 'var(--txt)' }}>{t(page)}</h1>
      <p style={{ margin: 0, fontSize: 'var(--fs-body)', color: 'var(--txt2)' }}>{t('MARKET_STRUCTURE_FAILED')}</p>
      <button type="button" onClick={() => retry()} style={{ minHeight: 44, padding: '0 24px', background: 'var(--accent-solid)', color: 'var(--on-accent)', border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 'var(--fs-body)', fontFamily: 'inherit' }}>
        {t('COMMON_TRY_AGAIN')}
      </button>
      <Link href={away.href} style={{ display: 'inline-block', padding: '8px 0', color: 'var(--txt2)', textDecoration: 'underline' }}>{t(away.label)}</Link>
    </div>
  );
}
