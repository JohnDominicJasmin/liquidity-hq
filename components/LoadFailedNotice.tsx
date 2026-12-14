'use client';
/* A page that could not load says so once, in a plain sentence, with a Try again that reads it again (142ge, 142gf, 142gg; the #2875 item 10 ruling: panels with nothing
   stay out, and when the WHOLE page would be empty this takes their place). Never the server's own text. */
import { useLabels } from '@/lib/labels';

export default function LoadFailedNotice({ message, onRetry, testId = 'load-failed-notice' }: { message: string; onRetry: () => void; testId?: string }) {
  const { t } = useLabels();
  return (
    <div role="alert" data-testid={testId} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, padding: '32px 16px', textAlign: 'center' }}>
      <p style={{ margin: 0, fontSize: 'var(--fs-body)', color: 'var(--txt2)' }}>{message}</p>
      <button type="button" data-testid={`${testId}-retry`} onClick={onRetry} style={{ minHeight: 44, padding: '0 24px', background: 'var(--accent-solid)', color: 'var(--on-accent)', border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 'var(--fs-label)', fontWeight: 700 }}>
        {t('COMMON_TRY_AGAIN')}
      </button>
    </div>
  );
}
