'use client';
import { useLabels } from '@/lib/labels';
import { CutSignal } from '@/components/StateArt';

export default function Offline() {
  const { t } = useLabels();
  return (
    <div data-offline-page style={{ textAlign: 'center', padding: '4rem 1rem' }}>
      <div style={{ marginBottom: 20 }}><CutSignal /></div>
      <h1 style={{ fontSize: 'var(--fs-section)', fontWeight: 700, color: 'var(--txt)', marginBottom: 8, marginTop: 0 }}>{t('OFFLINE_PAGE_TITLE')}</h1>
      <div style={{ fontSize: 'var(--fs-body)', color: 'var(--txt3)' }}>{t('OFFLINE_PAGE_BODY_RELOADS')}</div>
      {/* 142bg. Both work with no app script, which the cached copy of this page may not have: an empty href reloads the address the visitor asked for,
          and the line below reloads it the moment the connection returns. */}
      {/* eslint-disable-next-line jsx-a11y/anchor-is-valid */}
      <a href="" style={{ display: 'inline-block', marginTop: 16, padding: '12px 24px', minHeight: 44, boxSizing: 'border-box', borderRadius: 8, background: 'var(--accent-solid)', color: 'var(--on-accent)', textDecoration: 'none', fontSize: 'var(--fs-body)' }}>{t('COMMON_TRY_AGAIN')}</a>
      <script dangerouslySetInnerHTML={{ __html: "addEventListener('online',function(){location.reload()});" }} />
    </div>
  );
}
