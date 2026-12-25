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
export type UndoThing = 'alert' | 'history' | 'conversation' | 'chat' | 'evidence' | 'rule' | 'thesis' | 'telegram';
const THING_KEY: Record<UndoThing, LabelKey> = {
  alert: 'UNDO_THING_ALERT', history: 'UNDO_THING_HISTORY', conversation: 'UNDO_THING_CONVERSATION', chat: 'UNDO_THING_CHAT',
  evidence: 'UNDO_THING_EVIDENCE', rule: 'UNDO_THING_RULE', thesis: 'UNDO_THING_THESIS',
  /* not a deleted thing: its own whole line ("Telegram disconnected") */
  telegram: 'UNDO_TELEGRAM_DISCONNECTED',
};

interface Pending { id: number; commit: () => void | Promise<void>; restore: () => void; timer: number | null; left: number; since: number; thing?: UndoThing }

/** Things whose list has an inline row on a phone (the caller renders inlineFor(thing) beside the list). Anything else keeps the toast on a phone too. */
const INLINE_ON_PHONE: UndoThing[] = ['alert', 'history', 'conversation', 'chat', 'rule', 'thesis'];

/** True at 640px and under: there the Undo is a row inside the page beside the list, never an overlay that can cover a control (page 1 review, QA 390/360). */
function usePhone(): boolean {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 640px)');
    const on = () => setPhone(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return phone;
}

export function useUndoDelete(): { start: (commit: () => void | Promise<void>, restore: () => void, thing?: UndoThing) => void; node: ReactNode; inlineFor: (thing: UndoThing) => ReactNode; undoNow: () => void; commitNow: () => Promise<void> } {
  const { t } = useLabels();
  const [shown, setShown] = useState<UndoThing | 'plain' | null>(null);
  const phone = usePhone();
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

  /* J3 (PM's review, 2026-12-25): the pending action is carried out NOW, and the caller can wait for it: an add right after a delete must first let the delete
     reach the server, or the limit still counts the deleted item and the reload brings it back. */
  const commitNow = useCallback(async () => {
    const p = ref.current;
    if (!p) return;
    if (p.timer != null) window.clearTimeout(p.timer);
    ref.current = null;
    setShown(null);
    await p.commit();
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

  const line = shown ? (shown === 'plain' ? t('UNDO_DELETED') : shown === 'telegram' ? t('UNDO_TELEGRAM_DISCONNECTED') : t('UNDO_DELETED_THING', { thing: t(THING_KEY[shown]) })) : '';
  const body = (cls: string, portal: boolean) => (
    <div role="status" data-testid={portal ? 'undo-toast' : 'undo-inline'} className={cls}
         onMouseEnter={pause} onMouseLeave={resume} onFocus={pause} onBlur={resume}>
      <span>{line}</span>
      <button type="button" className="undo-toast-btn" onClick={undo}>{t('UNDO_BUTTON')}</button>
    </div>
  );
  /* The overlay toast: everywhere on a wide screen; on a phone only for a thing whose list has no inline row. */
  const showToast = shown != null && (!phone || shown === 'plain' || !INLINE_ON_PHONE.includes(shown));
  const node = showToast ? createPortal(body('undo-toast', true), document.body) : null;
  /* The inline row, in the page where the deleted row was (phone only). */
  const inlineFor = (thing: UndoThing): ReactNode => (shown === thing && phone && INLINE_ON_PHONE.includes(thing) ? body('undo-inline', false) : null);

  /* The same as tapping Undo, for a control elsewhere on the page that means the same thing (Connect Telegram during the Undo of a disconnect). */
  return { start, node, inlineFor, undoNow: undo, commitNow };
}
