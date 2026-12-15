'use client';
import Link from 'next/link';
import { useLabels } from '@/lib/labels';
import { PRO_PLAN_FEATURES } from '@/lib/planFeatures';
import { ProCrest, FeatureIcon } from '@/components/StateArt';

/* THE SCREEN AFTER SOMEONE PAID (owner, page 3): a welcome, what it unlocked and where to go. The rows are lines of the Pro plan list itself, so each one is what the plan sells. */
const UNLOCKED = [
  ['fastTimeframes', 'timeframes'], ['confluence', 'confluence'], ['telegram', 'alerts'], ['aiAnalyses', 'ai'],
] as const;

export default function ProWelcome() {
  const { t } = useLabels();
  const rows = UNLOCKED.flatMap(([id, icon]) => {
    const f = PRO_PLAN_FEATURES.find(x => x.id === id);
    return f ? [{ ...f, icon }] : [];
  });
  return (
    <div style={{ maxWidth: 440, margin: '0 auto', textAlign: 'center' }}>
      <ProCrest />
      <h1 style={{ fontSize: 'clamp(1.75rem, 7vw, 2.5rem)', fontWeight: 800, margin: '20px 0 8px', lineHeight: 1.15, color: 'var(--txt)' }}>{t('UPGRADE_WELCOME_TITLE')}</h1>
      <p style={{ margin: 0, fontSize: 'var(--fs-body)', color: 'var(--txt2)', lineHeight: 1.6 }}>{t('UPGRADE_WELCOME_SUB')}</p>
      <h2 style={{ margin: '32px 0 12px', fontSize: 'var(--fs-label)', fontWeight: 700, color: 'var(--txt)', textAlign: 'start' }}>{t('UPGRADE_WELCOME_UNLOCKED')}</h2>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 14, textAlign: 'start' }}>
        {rows.map(f => (
          <li key={f.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 12, fontSize: 'var(--fs-body)', color: 'var(--txt)', lineHeight: 1.5 }}>
            <FeatureIcon name={f.icon} />
            <span>{t(f.labelKey, f.vars)}</span>
          </li>
        ))}
      </ul>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'center', marginTop: 32 }}>
        <Link href="/arena" className="lp-btn-primary" data-testid="upgrade-purchase-cta" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
          {t('UPGRADE_WELCOME_ARENA')}
        </Link>
        <Link href="/alerts" data-testid="upgrade-welcome-alerts" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '0 20px', border: '1px solid var(--txt3)', color: 'var(--txt)', fontSize: 'var(--fs-label)', fontWeight: 700, textDecoration: 'none' }}>
          {t('UPGRADE_WELCOME_ALERTS')}
        </Link>
      </div>
    </div>
  );
}
