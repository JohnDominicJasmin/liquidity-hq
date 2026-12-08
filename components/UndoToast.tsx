'use client';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useLabels } from '@/lib/labels';

/* UNDO INSTEAD OF "ARE YOU SURE" for a delete that is cheap to take back (OWNER-RULES 30, 142h). The caller has ALREADY taken the item off the screen;
 * this keeps the real delete waiting for 8 seconds with an Undo button. Undo puts it back; the time running out, another delete, leaving the page or
 * closing the tab commits it. One at a time: starting a second commits the first. */
const UNDO_MS = 8000;

interface Pending { id: number; commit: () => void | Promise<void>; restore: () => void; timer: number }

export function useUndoDelete(): { start: (commit: () => void | Promise<void>, restore: () => void) => void; node: ReactNode } {
  const { t } = useLabels();
  const [shown, setShown] = useState(false);
  const ref = useRef<Pending | null>(null);
  const seq = useRef(0);

  const flush = useCallback(() => {
    const p = ref.current;
    if (!p) return;
    window.clearTimeout(p.timer);
    ref.current = null;
    setShown(false);
    void p.commit();
  }, []);

  const start = useCallback((commit: () => void | Promise<void>, restore: () => void) => {
    flush();
    const id = ++seq.current;
    const timer = window.setTimeout(() => { if (ref.current?.id === id) flush(); }, UNDO_MS);
    ref.current = { id, commit, restore, timer };
    setShown(true);
  }, [flush]);

  const undo = () => {
    const p = ref.current;
    if (!p) return;
    window.clearTimeout(p.timer);
    ref.current = null;
    setShown(false);
    p.restore();
  };

  useEffect(() => {
    const onHide = () => flush();
    window.addEventListener('pagehide', onHide);
    return () => { window.removeEventListener('pagehide', onHide); flush(); };
  }, [flush]);

  const node = shown ? createPortal(
    <div role="status" data-testid="undo-toast"
         style={{ position: 'fixed', left: '50%', bottom: 20, transform: 'translateX(-50%)', zIndex: 950, display: 'flex', alignItems: 'center', gap: 12,
                  padding: '4px 6px 4px 16px', background: 'var(--bg0)', border: '0.5px solid var(--bdr)', borderRadius: 10, color: 'var(--txt)',
                  boxShadow: '0 8px 30px rgba(0,0,0,0.35)', fontSize: 'var(--fs-label)', maxWidth: 'calc(100% - 24px)' }}>
      <span>{t('UNDO_DELETED')}</span>
      <button type="button" onClick={undo}
              style={{ minHeight: 44, padding: '0 14px', background: 'transparent', border: 'none', color: 'var(--accent)', fontWeight: 700, cursor: 'pointer', fontSize: 'inherit' }}>
        {t('UNDO_BUTTON')}
      </button>
    </div>,
    document.body,
  ) : null;

  return { start, node };
}
