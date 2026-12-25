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

export function clearKeptChoices(): void {
  try {
    for (const key of Object.keys(sessionStorage)) if (key.startsWith(KEPT_PREFIX)) sessionStorage.removeItem(key);
  } catch { /* storage blocked: nothing to clear */ }
}

export function useKeptChoice<T extends string>(name: string, initial: T, allowed: readonly T[]): [T, (next: T) => void] {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    const kept = readKept(name, allowed);
    if (kept !== null) setValue(kept);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);
  const choose = useCallback((next: T) => { setValue(next); writeKept(name, next); }, [name]);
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
  return [value, choose];
}
