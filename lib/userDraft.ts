'use client';
/* UNSENT TEXT SURVIVES A SIGN-OUT FOR IDLENESS (#2875 item 12). What a person types into the price-alert form or a journal note is kept
 * in this browser until it is sent.
 *
 * IT BELONGS TO ONE ACCOUNT: each draft is stored with the user's id and handed back only to that id, so someone else signing in on the
 * same browser never sees it. Signing out on purpose removes every draft (clearUserDrafts). */
import { useCallback, useEffect, useRef, useState } from 'react';
import { clearKeptChoices } from './useKeptChoice.ts';

const PREFIX = 'lhq_draft_';

type Stored = { u: string; v: string };

function read(name: string, userId: string): string {
  try {
    const stored = JSON.parse(localStorage.getItem(PREFIX + name) ?? 'null') as Stored | null;
    return stored && stored.u === userId && typeof stored.v === 'string' ? stored.v : '';
  } catch {
    return '';
  }
}

function write(name: string, userId: string, value: string): void {
  try {
    if (value) localStorage.setItem(PREFIX + name, JSON.stringify({ u: userId, v: value }));
    else localStorage.removeItem(PREFIX + name);
  } catch { /* storage blocked or full: the text stays on screen only */ }
}

/** The Help page's problem-report draft (components/ReportProblem.tsx), kept in sessionStorage for this tab and cleared with the others. */
export const REPORT_DRAFT_KEY = 'lhq_report_draft';
/** The plan picked on /upgrade (V2), kept for this tab; a sign-out forgets it like every other kept choice. */
export const PICKED_PLAN_KEY = 'lhq_upgrade_picked_plan';
/** An unsaved price-alert edit on /alerts (V3), kept for this tab; a sign-out forgets it. */
export const ALERT_EDIT_DRAFT_KEY = 'lhq_alert_edit_draft';

export function clearUserDrafts(): void {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX)) localStorage.removeItem(key);
  } catch { /* storage blocked: there is nothing to clear */ }
  clearKeptChoices();   // every kept pick of this tab goes with a deliberate sign-out
  try { sessionStorage.removeItem(REPORT_DRAFT_KEY); sessionStorage.removeItem(PICKED_PLAN_KEY); sessionStorage.removeItem(ALERT_EDIT_DRAFT_KEY); } catch { /* storage blocked */ }
}

export interface UserDraft {
  value: string;
  /** What the person typed: shown and kept. */
  type: (value: string) => void;
  /** A value the app filled in itself (a prefill): shown, not kept. */
  set: (value: string) => void;
  /** The kept text, or ''. */
  stored: () => string;
  /** Sent or abandoned: empty the field and forget it. */
  clear: () => void;
}

export function useUserDraft(name: string, userId: string | undefined): UserDraft {
  const [value, setValue] = useState('');
  const loaded = useRef('');

  /* Bring the kept text back when the account (or the thing being drafted) becomes known. */
  useEffect(() => {
    const id = userId ? `${userId}/${name}` : '';
    if (!id || loaded.current === id) return;
    loaded.current = id;
    setValue(read(name, userId!));
  }, [name, userId]);

  const type = useCallback((next: string) => { setValue(next); if (userId) write(name, userId, next); }, [name, userId]);
  const stored = useCallback(() => (userId ? read(name, userId) : ''), [name, userId]);
  const clear = useCallback(() => { setValue(''); if (userId) write(name, userId, ''); }, [name, userId]);

  return { value, type, set: setValue, stored, clear };
}
