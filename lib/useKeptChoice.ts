'use client';
import { useCallback, useEffect, useState } from 'react';

/* NAVIGATION RULE (owner via PM, 2026-12-25): what a person picked stays until they change it. A pick (a tab, a range, a coin, a filter) is kept for this
 * browser tab in sessionStorage under KEPT_PREFIX, read back after mount (the first render matches the server's), and every deliberate sign-out removes
 * them all (lib/userDraft.ts clearUserDrafts). A value that is not one of `allowed` is ignored, so an old or edited entry can never select a missing option. */
export const KEPT_PREFIX = 'lhq_kept_';

export function readKept<T extends string>(name: string, allowed: readonly T[]): T | null {
  try {
    const v = sessionStorage.getItem(KEPT_PREFIX + name);
    return v !== null && (allowed as readonly string[]).includes(v) ? (v as T) : null;
  } catch {
    return null;
  }
}

export function writeKept(name: string, value: string): void {
  try { sessionStorage.setItem(KEPT_PREFIX + name, value); } catch { /* storage blocked: the pick lasts this visit */ }
}

/** Fired after every clear, so a page that is open resets what it holds in state too (security review of #3595). */
export const KEPT_CLEARED_EVENT = 'lhq-kept-cleared';

export function clearKeptChoices(): void {
  try {
    for (const key of Object.keys(sessionStorage)) if (key.startsWith(KEPT_PREFIX)) sessionStorage.removeItem(key);
  } catch { /* storage blocked: nothing to clear */ }
  try { window.dispatchEvent(new Event(KEPT_CLEARED_EVENT)); } catch { /* no window (server) */ }
}

/** Resets a hook's value to its initial one when the kept values are cleared. */
function useResetOnClear(reset: () => void): void {
  useEffect(() => {
    window.addEventListener(KEPT_CLEARED_EVENT, reset);
    return () => window.removeEventListener(KEPT_CLEARED_EVENT, reset);
  }, [reset]);
}

export function useKeptChoice<T extends string>(name: string, initial: T, allowed: readonly T[]): [T, (next: T) => void] {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    const kept = readKept(name, allowed);
    if (kept !== null) setValue(kept);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);
  const choose = useCallback((next: T) => { setValue(next); writeKept(name, next); }, [name]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useResetOnClear(useCallback(() => setValue(initial), [name]));
  return [value, choose];
}

/** The same for typed text (a search box): any string up to 200 characters. */
export function useKeptText(name: string, initial = ''): [string, (next: string) => void] {
  const [value, setValue] = useState(initial);
  useEffect(() => {
    try {
      const v = sessionStorage.getItem(KEPT_PREFIX + name);
      if (v !== null) setValue(v.slice(0, 200));
    } catch { /* storage blocked */ }
  }, [name]);
  const choose = useCallback((next: string) => {
    setValue(next);
    try { if (next) sessionStorage.setItem(KEPT_PREFIX + name, next.slice(0, 200)); else sessionStorage.removeItem(KEPT_PREFIX + name); } catch { /* storage blocked */ }
  }, [name]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useResetOnClear(useCallback(() => setValue(initial), [name]));
  return [value, choose];
}

/** V13: the raw kept text under `name`, or null (no value, or storage blocked). */
export function readKeptText(name: string): string | null {
  try { return sessionStorage.getItem(KEPT_PREFIX + name); } catch { return null; }
}

/** V13: a small kept JSON value (the DCA rows). `valid` checks what was read back; anything else is ignored. Functional updates are supported. */
export function useKeptJson<T>(name: string, initial: T, valid: (v: unknown) => v is T, maxChars = 2000): [T, (next: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(KEPT_PREFIX + name);
      if (raw === null || raw.length > maxChars) return;
      const parsed: unknown = JSON.parse(raw);
      if (valid(parsed)) setValue(parsed);
    } catch { /* storage blocked or not JSON: ignored */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);
  const choose = useCallback((next: T | ((prev: T) => T)) => {
    setValue(prev => {
      const v = typeof next === 'function' ? (next as (p: T) => T)(prev) : next;
      try { const s = JSON.stringify(v); if (s.length <= maxChars) sessionStorage.setItem(KEPT_PREFIX + name, s); } catch { /* storage blocked */ }
      return v;
    });
  }, [name, maxChars]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useResetOnClear(useCallback(() => setValue(initial), [name]));
  return [value, choose];
}
