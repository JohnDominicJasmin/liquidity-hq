/* WHAT A FAILED AI TOOL OR TELEGRAM TEST SAYS, IN THE READER'S LANGUAGE (142ap, 142aq, OWNER-RULES 30). The routes answer with a status, a code and an English sentence; the pages
 * showed that text as it came, down to "NO_TRADES" and "Unauthorized". The status and code pick a label here, anything unrecognised gets the caller's own "it failed" label, and the
 * server's text goes to the console only. Same shape as lib/alertErrorText.ts. */
import type { LabelKey } from './labelKeys.ts';
import { nextResetLocalTime } from './resetTime.ts';

type T = (key: LabelKey, vars?: Record<string, string | number>) => string;

export interface AiErrorBody { error?: string; code?: string; refunded?: boolean; charged?: boolean }

const SPEND_CAPS: Record<string, LabelKey> = {
  /* The 2-keys carry {time} (next batch I); an old tab keeps the old keys and never shows a raw "{time}". */
  pro_daily: 'AI_CAP_PRO_DAILY2', pro_monthly: 'AI_CAP_PRO_MONTHLY', free_daily: 'AI_CAP_FREE_DAILY2', fuse: 'AI_CAP_FUSE2', free_monthly: 'AI_CAP_FREE_MONTHLY',
};

/** #1630: the day the free and trial monthly AI pool opens again: the 1st of next month 00:00 UTC, shown in the reader's own time zone and
 *  language, so it never names a day on which it is still closed (PM, 25 Dec 2026). */
export function poolReopensOn(locale?: string, nowMs: number = Date.now()): string {
  const d = new Date(nowMs);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toLocaleString(locale, { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
}

export function aiErrorText(t: T, res: { status: number; headers?: { get(name: string): string | null } }, body: AiErrorBody, fallback: LabelKey, siteLocale?: string): string {
  console.warn(`[ai] ${res.status} ${body.code ?? ''} ${body.error ?? ''}`);
  if (res.status === 401) return t('ALERTS_ERR_SIGN_IN');
  if (body.code === 'AI_INCOMPLETE') return t(body.refunded ? 'AI_ERR_INCOMPLETE_NOT_CHARGED' : 'AI_ERR_INCOMPLETE');
  if (res.status === 429) {
    const reason = res.headers?.get('x-ai-reason') ?? '';
    /* The reset is said in the customer's own clock (PM-B65); the lines that have no time in them ignore the value. */
    const date = poolReopensOn(siteLocale);
    return t(SPEND_CAPS[reason] ?? (reason === 'global' || reason === 'pool' ? 'AI_ERR_BUSY2' : 'AI_ERR_LIMIT_TOOL2'), { time: nextResetLocalTime(siteLocale), date });
  }
  /* "Nothing was charged" only when the route says the use came back (row 215); a 503 before or without a refund gets the plain line. */
  if (res.status === 503) return t(body.refunded === true || body.charged === false ? 'AI_ERR_UNAVAILABLE' : 'AI_ERR_UNAVAILABLE_PLAIN');   // charged: false = refused before any use was taken
  if (body.error === 'NO_TRADES') return t('AI_ERR_NO_TRADES');
  if (res.status === 400 || res.status === 413) return t('AI_ERR_INPUT');
  return t(fallback);
}

export function telegramTestErrorText(t: T, status: number, error: string | undefined): string {
  console.warn(`[telegram test] ${status} ${error ?? ''}`);
  if (status === 401) return t('ALERTS_ERR_SIGN_IN');
  if (status === 429) return t('ALERTS_TEST_TOO_MANY');
  if (status === 403 && error === 'PRO_REQUIRED') return t('ALERTS_TEST_PRO');
  if (status === 409) return t('ALERTS_TEST_NOT_CONNECTED');
  // Telegram's own words for a blocked bot: "Forbidden: bot was blocked by the user".
  if (status === 502 && /blocked/i.test(error ?? '')) return t('ALERTS_TEST_BLOCKED');
  return t('ALERTS_TEST_NOT_SENT');
}
