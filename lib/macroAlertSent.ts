/* WHO HAS ALREADY BEEN SENT WHICH MACRO EVENT, KEPT IN THE DATABASE (hunt D7, PM pick 2026-12-10).
 *
 * app/api/macro-alert/route.ts used a module-level Map: a restart or a deploy inside an event's 55 to 85 minute window forgot it and resent the alert to
 * everyone, and a run that was cut off partway had no record of who it had reached. The record now lives in one app_config row (`macro_alert_sent`):
 * per event key, when it was first sent and the chats already reached. A later run inside the window sends only to the chats not yet reached.
 *
 * Entries older than the TTL are dropped on every save, so the row stays small. A failed READ is `null` (unknown), never an empty record: the caller then
 * falls back to its in-memory map, exactly as before this file existed, rather than resend everything. */
import { getSupabaseAdmin } from './supabase-admin.ts';
import { T } from './tables.ts';

export const MACRO_SENT_KEY = 'macro_alert_sent';
/** Long enough to cover the whole window and a restart after it; an event is never alerted twice inside it. */
export const MACRO_SENT_TTL_MS = 4 * 60 * 60 * 1000;

export interface SentEntry { at: number; chats: string[] }
export type SentMap = Record<string, SentEntry>;

/** The record without entries older than the TTL, and without anything that is not the shape written here. */
export function pruneSent(map: unknown, nowMs: number): SentMap {
  const out: SentMap = {};
  if (!map || typeof map !== 'object' || Array.isArray(map)) return out;
  for (const [key, v] of Object.entries(map as Record<string, unknown>)) {
    const e = v as Partial<SentEntry> | null;
    if (!e || typeof e.at !== 'number' || !Array.isArray(e.chats)) continue;
    if (nowMs - e.at > MACRO_SENT_TTL_MS) continue;
    out[key] = { at: e.at, chats: e.chats.filter((c): c is string => typeof c === 'string') };
  }
  return out;
}

/** The chats an event still owes a message: the recipients minus those already reached. */
export function pendingChats(entry: SentEntry | undefined, recipients: readonly string[]): string[] {
  if (!entry) return [...recipients];
  const done = new Set(entry.chats);
  return recipients.filter(c => !done.has(c));
}

/** Read the record; null when it could not be read (not the same as empty). */
export async function loadSent(nowMs: number = Date.now()): Promise<SentMap | null> {
  try {
    const { data, error } = await getSupabaseAdmin().from(T.app_config).select('value').eq('key', MACRO_SENT_KEY).maybeSingle();
    if (error) return null;
    return pruneSent(data?.value, nowMs);
  } catch {
    return null;
  }
}

/** Write the record (pruned). Best effort: false when the write failed. */
export async function saveSent(map: SentMap, nowMs: number = Date.now()): Promise<boolean> {
  try {
    const { error } = await getSupabaseAdmin().from(T.app_config).upsert({ key: MACRO_SENT_KEY, value: pruneSent(map, nowMs) }, { onConflict: 'key' });
    return !error;
  } catch {
    return false;
  }
}
