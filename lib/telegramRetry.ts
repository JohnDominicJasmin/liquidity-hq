/* A FAILED SEND IS RETRIED BEFORE IT COUNTS AS FAILED (owner sweep 2026-11-18). Prod logged "fetch failed: TypeError" to api.telegram.org
   (transient network) and those alerts were simply lost. Up to 3 attempts for a network error, a 429 (waiting Telegram's own retry_after,
   at most 10 s) or a 5xx; a 4xx answer (blocked bot, chat not found) is final at once. The sender is `sendWithRetry` in app/api/telegram/alert/route.ts;
   the delay rule lives here because a route file may export only route handlers and config. */
export const TG_SEND_ATTEMPTS = 3;
export function tgRetryDelayMs(attempt: number, status: number | null, retryAfterS: number | null): number | null {
  if (attempt >= TG_SEND_ATTEMPTS) return null;
  if (status === 429) return Math.min(10_000, Math.max(1_000, (retryAfterS ?? 1) * 1000));
  if (status === null || status >= 500) return 1_000 * 2 ** (attempt - 1);
  return null;
}
