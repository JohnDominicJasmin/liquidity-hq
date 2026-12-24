/* THE BOT'S NAME SURVIVES A RESTART (PM 2026-12-24, QA's quiet-hour table: /api/telegram/bot-info answered 503 with no name on 6 of 6 tries at 15:40 UTC).
 *
 * WHAT WENT WRONG. Every failure in the log was an instant `TypeError` (a connection-level failure to api.telegram.org, not the 7 s timeout and not a refusal) for about five minutes,
 * on a server that had started at the release deploy and had not yet had one good answer in memory. Without a name the Alerts page cannot build the one-tap link to the bot and tells
 * the visitor to search Telegram for "LiquidityHQ Bot" (a search can also find a stranger's bot).
 *
 * WHAT IS STORED. One row in app_config (service role only; the same place the exchange breaker keeps its state, no migration): the bot's public username and first name and the time of
 * the good read. NO token, no secret and no webhook URL. app_config and not the page-readable market snapshot table: that table's newest row is what /api/health reads as the market job's
 * age, so a bot row written once a day would make a dead market job look alive.
 *
 * HOW IT IS USED (the route, app/api/telegram/bot-info/route.ts). Only when the live read fails and the process has no good answer in memory:
 *   - the stored read is at most 24 h old: served like the in-memory last good answer (the status is a claim about the webhook, so it keeps the 24 hours);
 *   - 24 h to 7 days old: the NAME only (username, first name) with ok: false, which is enough for the link; the status is unknown, never "ok";
 *   - older, malformed or absent: nothing, as before.
 * A live success always replaces it, so a real change of the bot shows within five minutes of Telegram answering and is stored at once.
 *
 * WHO WRITES. Production only, at most once a day from the existing five-minute market ingest job (refreshStoredBotInfo, not awaited, cannot fail the job), and when a live read in the route
 * shows a name that differs from what is stored. dev, qa and staging neither read nor write it. A failed write or read changes nothing for the visitor. */
import { getSupabaseAdmin } from './supabase-admin.ts';
import { T } from './tables.ts';

const KEY = 'telegram_bot_info';
export const BOT_STATUS_MAX_MS = 24 * 60 * 60_000;
export const BOT_NAME_MAX_MS = 7 * 24 * 60 * 60_000;
const REWRITE_EVERY_MS = 6 * 60 * 60_000;
const REFRESH_EVERY_MS = 24 * 60 * 60_000;
const REFRESH_RETRY_MS = 60 * 60_000;

export const storesBotInfo = (): boolean => process.env.NEXT_PUBLIC_APP_ENV === 'prod';

export interface StoredBot { username: string; firstName: string | null; at: number }

/** A Telegram username: 5 to 32 letters, digits and underscores (Telegram's own rule; a little looser here). */
const USERNAME = /^[A-Za-z0-9_]{3,64}$/;

/** The stored value as a StoredBot, or null when it is not one this code wrote, is from the future, or is older than the name's 7 days. */
export function parseStoredBot(v: unknown, now: number): StoredBot | null {
  const o = v as { v?: unknown; username?: unknown; firstName?: unknown; at?: unknown } | null;
  if (!o || typeof o !== 'object' || o.v !== 1) return null;
  if (typeof o.username !== 'string' || !USERNAME.test(o.username)) return null;
  if (typeof o.at !== 'number' || !Number.isFinite(o.at) || o.at > now + 60_000 || now - o.at > BOT_NAME_MAX_MS) return null;
  const firstName = typeof o.firstName === 'string' && o.firstName.length > 0 && o.firstName.length <= 100 ? o.firstName : null;
  return { username: o.username, firstName, at: o.at };
}

/** The stored answer, null when there is none, 'error' when the read failed (never throws). */
export async function readStoredBot(): Promise<StoredBot | null | 'error'> {
  try {
    const { data, error } = await getSupabaseAdmin({ deadline: true }).from(T.app_config).select('value').eq('key', KEY).maybeSingle();
    if (error) return 'error';
    return data ? parseStoredBot((data as { value: unknown }).value, Date.now()) : null;
  } catch {
    return 'error';
  }
}

let lastWritten: { username: string; firstName: string | null; at: number } | null = null;

/** Stores a good live read when the name changed or the stored one is older than six hours; never awaited by a caller, never throws. */
export function storeBotIfDue(username: string, firstName: string | null): void {
  try {
    const now = Date.now();
    if (lastWritten && lastWritten.username === username && lastWritten.firstName === firstName && now - lastWritten.at < REWRITE_EVERY_MS) return;
    lastWritten = { username, firstName, at: now };
    const value = { v: 1, username, firstName, at: now };
    void Promise.resolve(getSupabaseAdmin().from(T.app_config).upsert({ key: KEY, value, updated_by: 'telegram-bot-info', updated_at: new Date(now).toISOString() }, { onConflict: 'key' }))
      .then(({ error }) => { if (error) lastWritten = null; })
      .catch(() => { lastWritten = null; });
  } catch { lastWritten = null; }
}

/** One Telegram call, null on any failure. The error's NAME only is logged: a fetch error can carry the request URL, which holds the bot token. */
export async function telegramCall(token: string, method: 'getMe' | 'getWebhookInfo'): Promise<{ ok: boolean; result?: Record<string, unknown> } | null> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, { cache: 'no-store', signal: AbortSignal.timeout(7_000) });
    const body = await res.json() as { ok?: unknown; result?: Record<string, unknown> } | null;
    if (body?.ok === true) return { ok: true, result: body.result };
    console.error(`[telegram/bot-info] ${method} answered ${res.status} without ok: true`);
    return null;
  } catch (e) {
    console.error(`[telegram/bot-info] ${method} failed:`, e instanceof Error ? e.name : 'unknown');
    return null;
  }
}

let refreshAt = 0;
let refreshing = false;

/** Production: asks Telegram for the bot's name and stores it, at most once a day (an hour after a failed try). Called from the market ingest job; not awaited there and it never throws. */
export function refreshStoredBotInfo(): void {
  try {
    if (!storesBotInfo() || refreshing || Date.now() < refreshAt) return;
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (!token) return;
    refreshing = true;
    refreshAt = Date.now() + REFRESH_RETRY_MS;
    void telegramCall(token, 'getMe').then(me => {
      const username = typeof me?.result?.username === 'string' ? me.result.username : null;
      if (!username || !USERNAME.test(username)) return;
      const first = typeof me?.result?.first_name === 'string' ? me.result.first_name : null;
      refreshAt = Date.now() + REFRESH_EVERY_MS;
      storeBotIfDue(username, first);
    }).catch(() => { /* tried again in an hour */ }).finally(() => { refreshing = false; });
  } catch { refreshing = false; }
}
