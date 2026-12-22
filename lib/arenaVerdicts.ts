import { useSyncExternalStore } from 'react';

/* THE VERDICT ROW'S SHARED STORE (approved Arena layout, 2026-12-22).
 *
 * Two of the five verdicts in the page header are worked out INSIDE a panel (the Confluence score and the Timeframes alignment). Rather than compute them twice, or thread a callback through the page, each of those panels
 * publishes the very text it shows, and the header reads it here: the row can never disagree with its panel.
 *
 * AN ENTRY IS FOR ONE COIN. A reader asks for the coin the page is on, and an entry for another coin counts as nothing (the row says "Loading"), so a verdict from the coin the visitor just left is never shown for the
 * new one while its own panel catches up. A panel that unmounts takes its entry away. Module state, no React context: both panels and the row are client components on one page. */
export type VerdictSlot = 'confluence' | 'timeframes';
export type VerdictTone = 'bull' | 'bear' | 'warn' | 'neutral';
export type VerdictEntry = { coin: string; state: 'ready' | 'loading' | 'unavailable'; text: string; tone?: VerdictTone; /** The phone's shorter words for the verdict row (the panel keeps the full text). */ short?: string };

let entries: Readonly<Partial<Record<VerdictSlot, VerdictEntry>>> = {};
const listeners = new Set<() => void>();
const emit = () => { for (const l of listeners) l(); };

export function publishVerdict(slot: VerdictSlot, entry: VerdictEntry): void {
  const cur = entries[slot];
  if (cur && cur.coin === entry.coin && cur.state === entry.state && cur.text === entry.text && cur.tone === entry.tone) return;
  entries = { ...entries, [slot]: entry };
  emit();
}

/** Takes the slot's entry away, but only if it is still the one this caller published (a newer panel may have replaced it). */
export function clearVerdict(slot: VerdictSlot, coin: string): void {
  const cur = entries[slot];
  if (!cur || cur.coin !== coin) return;
  const next = { ...entries };
  delete next[slot];
  entries = next;
  emit();
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const getSnapshot = () => entries;
/* One object for every server render: React compares snapshots by identity, and a fresh {} each call is the "getServerSnapshot should be cached" infinite-loop warning (the dev badge's "1 Issue"). */
const SERVER_SNAPSHOT: typeof entries = {};
const getServerSnapshot = (): typeof entries => SERVER_SNAPSHOT;

/** The verdict published for `slot` for THIS coin, or null (nothing published yet, or the entry is another coin's). */
export function useVerdict(slot: VerdictSlot, coin: string): VerdictEntry | null {
  const all = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const e = all[slot];
  return e && e.coin === coin ? e : null;
}
