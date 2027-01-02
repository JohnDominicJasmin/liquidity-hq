'use client';
/* JOURNAL THESES AND TRADING RULES, SAVED TO THE ACCOUNT (142ao, OWNER-RULES 30). They used to live in the browser only, so another device or cleared site data lost them.
 *
 * One row per account per list (lhq_journal_notes, row level security: own rows only). The browser copy (lib/accountStorage.ts) stays as the offline cache: it is shown at once, and
 * what could not be sent stays there, marked, until it can. How the two meet when the page opens:
 *   - nothing unsent here: the account's list wins; with no row yet, this browser's list is sent up (the one-time move);
 *   - unsent changes on a browser that had synced before: this browser's list is sent (it is the newer edit, deletions included);
 *   - a browser that never synced: both lists are joined by id, so nothing on either side is lost.
 * The whole list is written each time; two devices editing at once keep the later write. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabase } from '@/lib/supabase';
import { T } from '@/lib/tables';
import { readAccountItem, writeAccountItem } from '@/lib/accountStorage';

export type NotesKind = 'theses' | 'rules' | 'plays';

const flag = (name: 'unsent' | 'synced', kind: NotesKind, userId: string) => `lhq_notes_${name}_${kind}:${userId}`;
const getFlag = (key: string): boolean => { try { return localStorage.getItem(key) === '1'; } catch { return false; } };
const setFlag = (key: string, on: boolean): void => {
  try { if (on) localStorage.setItem(key, '1'); else localStorage.removeItem(key); } catch { /* storage blocked */ }
};

function cached<N>(cacheName: string, userId: string): N[] {
  try {
    const v = JSON.parse(readAccountItem(cacheName, userId) ?? '[]') as unknown;
    return Array.isArray(v) ? v as N[] : [];
  } catch {
    return [];
  }
}

/** This browser's entries first, then the account's that are not here. */
export function joinById<N extends { id: string }>(local: N[], remote: N[]): N[] {
  const ids = new Set(local.map(n => n.id));
  return [...local, ...remote.filter(n => !ids.has(n.id))];
}

/* ANOTHER DEVICE'S DELETE OR EDIT STAYS (code review, PM 2 Jan 2027). The save read the account's list but only added what this tab had never seen, so an entry another
 * device deleted or edited was written back as this tab still had it. Each entry is now judged against `base`, the list as this tab last read or wrote it:
 *   - removed elsewhere, untouched here: stays removed;        - edited elsewhere, untouched here: takes that edit;
 *   - changed here (edited or removed): this tab's change wins; - added on either side: kept. */
export function mergeNotes<N extends { id: string }>(base: readonly N[], local: readonly N[], remote: readonly N[]): N[] {
  const b = new Map(base.map(n => [n.id, JSON.stringify(n)]));
  const r = new Map(remote.map(n => [n.id, n]));
  const localIds = new Set(local.map(n => n.id));
  const out: N[] = [];
  for (const n of local) {
    const was = b.get(n.id);
    if (was === undefined) { out.push(n); continue; }                  // new on this tab
    const changedHere = JSON.stringify(n) !== was;
    const there = r.get(n.id);
    if (!there) { if (changedHere) out.push(n); continue; }            // removed elsewhere: gone unless edited here
    out.push(!changedHere && JSON.stringify(there) !== was ? there : n);
  }
  for (const n of remote) if (!localIds.has(n.id) && !b.has(n.id)) out.push(n);   // added elsewhere; one removed here (in base) stays removed
  return out;
}

/** This tab's list after the save's read of the account. Only an answer that really holds a list (an empty one too) can change it: no row, a run-out session
 *  (row level security answers "no rows", not an error), no client or a failed read say nothing about the account, and this tab's list stays (PM, 2 Jan 2027). */
export function listAfterRead<N extends { id: string }>(base: readonly N[] | null, local: N[], seen: ReadonlySet<string>, answer: { data: unknown; error: unknown }): N[] {
  const held = !answer.error && Array.isArray((answer.data as { data?: unknown } | null)?.data);
  if (!held) return local;
  const remote = (answer.data as { data: N[] }).data.filter(n => n && typeof n.id === 'string');
  return base ? mergeNotes(base, local, remote) : joinById(local, remote.filter(n => !seen.has(n.id)));
}

/** Entries kept outside the account until now are joined into this browser's copy and marked unsent, so the next sync adds them to the account's list without replacing it. */
export function adoptIntoAccount<N extends { id: string }>(kind: NotesKind, cacheName: string, userId: string, entries: N[]): void {
  if (entries.length === 0) return;
  writeAccountItem(cacheName, userId, JSON.stringify(joinById(cached<N>(cacheName, userId), entries)));
  setFlag(flag('unsent', kind, userId), true);
  setFlag(flag('synced', kind, userId), false);
}

async function send(kind: NotesKind, userId: string, notes: unknown[]): Promise<boolean> {
  const db = getSupabase();
  if (!db) return false;
  try {
    const { error } = await db.from(T.journal_notes).upsert({ user_id: userId, kind, data: notes, updated_at: new Date().toISOString() }, { onConflict: 'user_id,kind' });
    return !error;
  } catch {
    return false;
  }
}

export function useAccountNotes<N extends { id: string }>(kind: NotesKind, cacheName: string, userId: string | undefined) {
  const [notes, setNotes] = useState<N[]>([]);
  const [saveFailed, setSaveFailed] = useState(false);
  const latest = useRef<N[]>([]);
  const owner = useRef<string | undefined>(undefined);
  const ready = useRef(false);
  const writes = useRef(0);

  /* B4 (PM's review, 2026-12-25): the ids this tab has shown. Another tab's entries are the ones not in here; they are kept when this tab saves. */
  const seen = useRef<Set<string>>(new Set());
  /* The account's list as this tab last read or wrote it (null: not read yet), for mergeNotes. */
  const base = useRef<N[] | null>(null);
  const show = useCallback((next: N[]) => { latest.current = next; for (const n of next) seen.current.add(n.id); setNotes(next); }, []);

  /** Send what is on screen; the mark stays until the newest write has landed. */
  const push = useCallback(async (forUser: string) => {
    const mine = ++writes.current;
    /* B4: a second tab used to save only its own list and erase what the first tab had saved. The row is read first: entries this tab never saw (added in another
       tab) are kept; entries it saw and removed stay removed. A failed read saves this tab's list, as before. */
    try {
      const db = getSupabase();
      const { data, error } = db ? await db.from(T.journal_notes).select('data').eq('user_id', forUser).eq('kind', kind).maybeSingle() : { data: null, error: null };
      if (owner.current === forUser && mine === writes.current) {
        /* with what this tab knew of the list, another device's deletes and edits are kept (mergeNotes); without it (never read), entries this tab never saw are added, as before */
        const next = listAfterRead(base.current, latest.current, seen.current, { data, error });
        if (next !== latest.current && JSON.stringify(next) !== JSON.stringify(latest.current)) show(next);
      }
    } catch { /* save this tab's list */ }
    const sent = latest.current;
    const ok = await send(kind, forUser, sent);
    if (owner.current !== forUser || mine !== writes.current) return;
    if (ok) { base.current = sent; setFlag(flag('unsent', kind, forUser), false); setFlag(flag('synced', kind, forUser), true); }
    setSaveFailed(!ok);
  }, [kind]);

  const sync = useCallback(async (forUser: string) => {
    const db = getSupabase();
    if (!db) return;
    const { data, error } = await db.from(T.journal_notes).select('data').eq('user_id', forUser).eq('kind', kind).maybeSingle();
    if (owner.current !== forUser) return;
    if (error) {
      // Not read: this browser's copy stays on screen and nothing is written over the account. Unsent changes say so.
      if (getFlag(flag('unsent', kind, forUser))) setSaveFailed(true);
      return;
    }
    ready.current = true;
    const remote = data && Array.isArray(data.data) ? data.data as N[] : null;
    if (remote) base.current = remote;   // what the account holds now, for the next save's merge; no row says nothing, so it is not a base
    const unsent = getFlag(flag('unsent', kind, forUser));
    const synced = getFlag(flag('synced', kind, forUser));
    if (remote && !unsent) {
      show(remote);
      writeAccountItem(cacheName, forUser, JSON.stringify(remote));
      setFlag(flag('synced', kind, forUser), true);
      setSaveFailed(false);
      return;
    }
    if (remote && !synced) {
      const joined = joinById(latest.current, remote);
      show(joined);
      writeAccountItem(cacheName, forUser, JSON.stringify(joined));
    }
    if (!remote && latest.current.length === 0 && !unsent) return;
    await push(forUser);
  }, [kind, cacheName, show, push]);

  useEffect(() => {
    owner.current = userId;
    ready.current = false;
    base.current = null;
    setSaveFailed(false);
    show(userId ? cached<N>(cacheName, userId) : []);
    if (userId) void sync(userId);
  }, [userId, cacheName, show, sync]);

  const save = useCallback((next: N[]) => {
    show(next);
    const forUser = owner.current;
    if (!forUser) return;
    writeAccountItem(cacheName, forUser, JSON.stringify(next));
    setFlag(flag('unsent', kind, forUser), true);
    // Before the account has been read, sync() decides how to combine; writing now could replace a list this browser has not seen.
    if (ready.current) void push(forUser); else void sync(forUser);
  }, [kind, cacheName, show, push, sync]);

  const retry = useCallback(() => {
    const forUser = owner.current;
    if (!forUser) return;
    setSaveFailed(false);
    if (ready.current) void push(forUser); else void sync(forUser);
  }, [push, sync]);

  /** What is on screen right now, for a delete that is saved only when its Undo time is over. */
  const current = useCallback(() => latest.current, []);

  /** Read the account again (B3: when the tab comes back after a while, as the trades are), so a change made on another device shows here. The usual rules apply: unsent changes on this browser are sent, not replaced. */
  const reread = useCallback(() => { const forUser = owner.current; if (forUser) void sync(forUser); }, [sync]);

  return { notes, save, saveFailed, retry, show, current, reread };
}
