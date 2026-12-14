'use client';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useLabels } from '@/lib/labels';
import CloseIcon from '@/components/CloseIcon';

/* A short line at the bottom of the screen, in the app's own style, for what used to be the browser's grey alert() box (OWNER-RULES 30, 142u). It goes by
 * itself after 12 seconds and has a close button. One at a time: a new line replaces the old one. */
const SHOW_MS = 12_000;

export function useNoticeToast(): { show: (text: string) => void; node: ReactNode } {
  const { t } = useLabels();
  const [text, setText] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const hide = useCallback(() => { window.clearTimeout(timer.current); setText(null); }, []);
  const show = useCallback((next: string) => {
    window.clearTimeout(timer.current);
    setText(next);
    timer.current = window.setTimeout(() => setText(null), SHOW_MS);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const node = text ? createPortal(
    <div role="status" data-testid="notice-toast"
         style={{ position: 'fixed', left: '50%', bottom: 20, transform: 'translateX(-50%)', zIndex: 950, display: 'flex', alignItems: 'center', gap: 8,
                  padding: '8px 4px 8px 16px', background: 'var(--bg0)', border: '0.5px solid var(--bdr)', borderRadius: 10, color: 'var(--txt)',
                  boxShadow: '0 8px 30px rgba(0,0,0,0.35)', fontSize: 'var(--fs-label)', lineHeight: 1.45, width: 'min(440px, calc(100% - 24px))' }}>
      <span style={{ flex: 1 }}>{text}</span>
      <button type="button" onClick={hide} aria-label={t('TRIAL_BANNER_DISMISS')} title={t('TRIAL_BANNER_DISMISS')}
              style={{ width: 44, height: 44, flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: 0, border: 'none', background: 'transparent', color: 'var(--txt3)', cursor: 'pointer' }}>
        <CloseIcon />
      </button>
    </div>,
    document.body,
  ) : null;

  return { show, node };
}
