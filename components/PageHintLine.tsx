'use client';
import { useState, useEffect } from 'react';
import { useLabels } from '@/lib/labels';
import CloseIcon from '@/components/CloseIcon';

/* THE PAGE TIP AS ONE PLAIN LINE under the page title, with a close button (Journal and Alerts, owner-approved picture 2026-12-10). It keeps PageHint's rules: the same
   per-page marker in localStorage (`lhq_hint_<page>`), the space is reserved while the marker is read (no shift), and a closed tip leaves a small "?" link that opens it again. */
export default function PageHintLine({ pageKey, body }: { pageKey: string; body: string }) {
  const key = `lhq_hint_${pageKey}`;
  const [state, setState] = useState<'pending' | 'show' | 'collapsed'>('pending');
  const { t } = useLabels();

  useEffect(() => {
    try { setState(localStorage.getItem(key) ? 'collapsed' : 'show'); } catch { setState('show'); }
  }, [key]);

  function dismiss() {
    try { localStorage.setItem(key, '1'); } catch {}
    setState('collapsed');
  }

  if (state === 'collapsed') {
    return (
      <button type="button" data-page-hint={pageKey} className="ph-replay" onClick={() => setState('show')} aria-label={t('PAGE_HINT_REPLAY_LABEL')}>
        <span aria-hidden="true">?</span> {t('PAGE_HINT_REPLAY_LABEL')}
      </button>
    );
  }
  return (
    <p data-page-hint={pageKey} className={`ph-line${state === 'pending' ? ' pending' : ''}`}>
      <span>{body}</span>
      <button type="button" className="ph-line-x" onClick={dismiss} aria-label={t('PAGE_HINT_DISMISS_LABEL')}><CloseIcon /></button>
    </p>
  );
}
