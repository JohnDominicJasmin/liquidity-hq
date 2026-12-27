/* WHAT A FAILED REQUEST SAYS, IN THE READER'S LANGUAGE (English sweep #1185, PR-B).
 *
 * Most routes answer a failure with a status and an English sentence ("Rate limit exceeded", "Request body too large"), and a few add a code. A page that put that sentence on screen showed English to every reader.
 * The status and the code pick a label here. Anything the table does not know gets the caller's own "it failed" label when it passes one, and otherwise the generic line with the code
 * ("Something went wrong. Try again. (HTTP 502)"). The server's own sentence is never shown. Same idea as lib/alertErrorText.ts and lib/aiErrorText.ts, for the sites that had neither. */
import type { LabelKey } from './labelKeys.ts';

type T = (key: LabelKey, vars?: Record<string, string | number>) => string;

const CODE_SHAPE = /^[A-Z][A-Z0-9_]{1,39}$/;
const codeOf = (...candidates: unknown[]): string | undefined => {
  for (const c of candidates) if (typeof c === 'string' && CODE_SHAPE.test(c)) return c;
  return undefined;
};

/** `code` and `bodyError` are what the route sent; either may be a code ("PRO_REQUIRED") or an English sentence, and only a code is used.
 *  `refunded` is the route's own word on whether the use came back (row 215): the three sentences that say "Your use was given back" are said only when it is
 *  true; otherwise the caller's plain "it failed" line (or the generic one), which promises nothing. */
export function apiErrorText(t: T, status: number, code?: unknown, bodyError?: unknown, fallback?: LabelKey, refunded?: boolean): string {
  const c = codeOf(code, bodyError);
  if (status === 401 || c === 'AUTH_REQUIRED') return t('ALERTS_ERR_SIGN_IN');
  if (c === 'PRO_REQUIRED') return t('API_ERR_PRO');
  if (status === 429 || c === 'RATE_LIMIT') return t('API_ERR_RATE_LIMIT');
  if (c === 'STALE_CLIENT') return t('API_ERR_STALE');
  if (c === 'CUT_SHORT' || c === 'EMPTY_ANSWER' || c === 'READ_MISMATCH') {
    if (refunded === true) return t(c === 'CUT_SHORT' ? 'API_ERR_CUT_SHORT' : c === 'EMPTY_ANSWER' ? 'API_ERR_EMPTY_ANSWER' : 'API_ERR_MISMATCH');
    return fallback ? t(fallback) : t('API_ERR_GENERIC', { code: c });
  }
  if (status === 503 || c === 'UNAVAILABLE' || c === 'FEATURE_DISABLED' || c === 'MARKET_UNAVAILABLE') return t('API_ERR_UNAVAILABLE');
  if (status === 400 || status === 413 || status === 422) return t('API_ERR_INPUT');
  if (fallback) return t(fallback);
  return t('API_ERR_GENERIC', { code: c ?? `HTTP ${status}` });
}

/** An Error whose message is already in the reader's language, so a catch can show it and show a generic line for anything else (a network failure's own English). */
export class LocalizedError extends Error {}

/** For code that has no `t` in scope (a hook callback): the failure is carried as a short sentinel and turned into text where the page renders it. */
export const apiErrorSentinel = (status: number, code?: unknown, bodyError?: unknown): string => {
  const c = codeOf(code, bodyError);
  return `HTTP_${status}${c ? ':' + c : ''}`;
};
export function apiErrorFromSentinel(t: T, value: string): string | null {
  const m = /^HTTP_(\d{3})(?::([A-Z][A-Z0-9_]*))?$/.exec(value);
  return m ? apiErrorText(t, Number(m[1]), m[2]) : null;
}
