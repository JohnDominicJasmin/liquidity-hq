'use client';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useLabels } from '@/lib/labels';
import type { LabelKey } from '@/lib/labelKeys';

/* UNDO INSTEAD OF "ARE YOU SURE" for a delete that is cheap to take back (OWNER-RULES 30, 142h). The caller has ALREADY taken the item off the screen;
 * this keeps the real delete waiting for 6 seconds with an Undo button (44px tall). The time stops while the pointer or the keyboard focus is on the toast, so
 * it cannot vanish under a reader. Undo puts it back; the time running out, another delete, leaving the page or closing the tab commits it. One at a time:
 * starting a second commits the first. The toast sits above the floating setup card and Ask AI button on a phone (.undo-toast). */
const UNDO_MS = 6000;

/** What was deleted, so the toast says "Alert deleted" and not a bare "Deleted". */
export type UndoThing = 'alert' | 'history' | 'conversation' | 'chat' | 'evidence' | 'rule' | 'thesis';
const THING_KEY: Record<UndoThing, LabelKey> = {
  alert: 'UNDO_THING_ALERT', history: 'UNDO_THING_HISTORY', conversation: 'UNDO_THING_CONVERSATION', chat: 'UNDO_THING_CHAT',
  evidence: 'UNDO_THING_EVIDENCE', rule: 'UNDO_THING_RULE', thesis: 'UNDO_THING_THESIS',
};

interface Pending { id: number; commit: () => void | Promise<void>; restore: () => void; timer: number | null; left: number; since: number; thing?: UndoThing }

export function useUndoDelete(): { start: (commit: () => void | Promise<void>, restore: () => void, thing?: UndoThing) => void; node: ReactNode } {
  const { t } = useLabels();
  const [shown, setShown] = useState<UndoThing | 'plain' | null>(null);
  const ref = useRef<Pending | null>(null);
  const seq = useRef(0);

  const flush = useCallback(() => {
    const p = ref.current;
    if (!p) return;
    if (p.timer != null) window.clearTimeout(p.timer);
    ref.current = null;
    setShown(null);
    void p.commit();
  }, []);

  const arm = useCallback((p: Pending) => {
    p.since = Date.now();
    p.timer = window.setTimeout(() => { if (ref.current?.id === p.id) flush(); }, p.left);
  }, [flush]);

  const start = useCallback((commit: () => void | Promise<void>, restore: () => void, thing?: UndoThing) => {
    flush();
    const p: Pending = { id: ++seq.current, commit, restore, timer: null, left: UNDO_MS, since: 0, thing };
    ref.current = p;
    arm(p);
    setShown(thing ?? 'plain');
  }, [flush, arm]);

  const pause = () => {
    const p = ref.current;
    if (!p || p.timer == null) return;
    window.clearTimeout(p.timer);
    p.timer = null;
    p.left = Math.max(1500, p.left - (Date.now() - p.since));
  };
  const resume = () => {
    const p = ref.current;
    if (!p || p.timer != null) return;
    arm(p);
  };

  const undo = () => {
    const p = ref.current;
    if (!p) return;
    if (p.timer != null) window.clearTimeout(p.timer);
    ref.current = null;
    setShown(null);
    p.restore();
  };

  useEffect(() => {
    const onHide = () => flush();
    window.addEventListener('pagehide', onHide);
    return () => { window.removeEventListener('pagehide', onHide); flush(); };
  }, [flush]);

  const node = shown ? createPortal(
    <div role="status" data-testid="undo-toast" className="undo-toast"
         onMouseEnter={pause} onMouseLeave={resume} onFocus={pause} onBlur={resume}>
      <span>{shown === 'plain' ? t('UNDO_DELETED') : t('UNDO_DELETED_THING', { thing: t(THING_KEY[shown]) })}</span>
      <button type="button" className="undo-toast-btn" onClick={undo}>{t('UNDO_BUTTON')}</button>
    </div>,
    document.body,
  ) : null;

  return { start, node };
}
