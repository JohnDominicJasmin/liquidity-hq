'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

/* A TYPED PROMPT AND THE LAST AI RESULT SURVIVE LEAVING THE PAGE (142as, OWNER-RULES 30). A run costs one of the customer's daily uses; looking at another page used to throw the answer
 * away. Kept for this browser tab only (sessionStorage), stored with the account's id and handed back to that id. The setter writes straight to storage, so an answer that arrives after
 * the customer has moved on is there when they come back. */
const PREFIX = 'lhq_session_';

function read<T>(name: string, userId: string): { v: T } | null {
  try {
    const stored = JSON.parse(sessionStorage.getItem(PREFIX + name) ?? 'null') as { u: string; v: T } | null;
    return stored && stored.u === userId ? { v: stored.v } : null;
  } catch {
    return null;
  }
}

export function useSessionKept<T>(name: string, userId: string | undefined, initial: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(initial);
  const initialRef = useRef(initial);
  const ownerRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    const previous = ownerRef.current;
    ownerRef.current = userId;
    const kept = userId ? read<T>(name, userId) : null;
    if (kept) setValue(kept.v);
    else if (previous && previous !== userId) setValue(initialRef.current);
  }, [name, userId]);

  const keep = useCallback((next: T) => {
    setValue(next);
    const owner = ownerRef.current;
    if (!owner) return;
    try { sessionStorage.setItem(PREFIX + name, JSON.stringify({ u: owner, v: next })); } catch { /* storage blocked or full */ }
  }, [name]);

  return [value, keep];
}
