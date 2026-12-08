/* SERVER ONLY. Cancelling a Whop subscription at the end of the paid period, and undoing that.
 *
 * Whop's API (docs.whop.com/api-reference/memberships, version date below):
 *   cancel    POST  /memberships/{id}/cancel   { cancel_at_period_end: true }    scope membership:cancel
 *   undo      PATCH /memberships/{id}          { cancel_at_period_end: false }
 * `cancel_at_period_end` is ALWAYS sent on cancel: leaving it out ends access immediately.
 *
 * The key is optional at runtime. Without WHOP_API_KEY nothing here is called and Settings keeps the link to Whop, EXCEPT in
 * TEST MODE (below) on the test sites, where the flow runs with a stubbed answer.
 *
 * The qa and staging links point at Whop's sandbox, so the API host follows the configured checkout link. */
import { whopCheckoutBase } from './checkout.ts';

const API_VERSION_DATE = '2026-12-08-1';
const TIMEOUT_MS = 15_000;

type Env = Record<string, string | undefined>;

export function whopApiKey(env: Env = process.env): string | null {
  return env.WHOP_API_KEY?.trim() || null;
}

const PROD_SUPABASE_REF = 'qdpwhnvmhqgzijuwopso';

/** TEST MODE: no key AND a test site, so the screens and the database write can be tested without calling Whop.
 *  It must never be on in production, where it would say "cancelled" to somebody who goes on being charged. So it needs the
 *  environment to be EXACTLY 'dev' (unset or anything else is off) and the database not to be production's. */
export function whopTestMode(env: Env = process.env): boolean {
  return whopApiKey(env) === null
    && env.NEXT_PUBLIC_APP_ENV === 'dev'
    && !(env.NEXT_PUBLIC_SUPABASE_URL ?? '').includes(PROD_SUPABASE_REF);
}

/** Can this host offer the in-app cancel at all? */
export function canCancelHere(env: Env = process.env): boolean {
  return whopApiKey(env) !== null || whopTestMode(env);
}

/** The API host follows the checkout link's host: a link on sandbox.whop.com means the sandbox API. Read from the link's HOST alone, so a link without a plan id in its path
 *  (which getWhopEmbed needs) still picks the right host. */
export function whopApiBase(env: Env = process.env): string {
  const link = whopCheckoutBase('monthly', env) ?? whopCheckoutBase('annual', env) ?? whopCheckoutBase('fortnightly', env);
  let host = '';
  try { host = link ? new URL(link).hostname : ''; } catch { host = ''; }
  return host === 'sandbox.whop.com' ? 'https://sandbox-api.whop.com/api/v1' : 'https://api.whop.com/api/v1';
}

export type WhopCancelResult =
  | { ok: true }
  /** `ended`: Whop says this membership cannot take the change (unknown, already over, not cancellable). */
  | { ok: false; ended: boolean; status: number | null };

export async function setWhopCancelAtPeriodEnd(membershipId: string, cancel: boolean, env: Env = process.env): Promise<WhopCancelResult> {
  const key = whopApiKey(env);
  if (!/^mem_[A-Za-z0-9]+$/.test(membershipId)) return { ok: false, ended: false, status: null };
  if (whopTestMode(env)) {
    // A membership id starting `mem_fail` plays a refusal, so the error screen can be seen.
    console.warn(`[whop-cancel] TEST MODE: Whop was not called (cancel=${cancel})`);
    return membershipId.startsWith('mem_fail') ? { ok: false, ended: false, status: 500 } : { ok: true };
  }
  if (!key) return { ok: false, ended: false, status: null };
  const url = `${whopApiBase(env)}/memberships/${membershipId}${cancel ? '/cancel' : ''}`;
  try {
    const res = await fetch(url, {
      method: cancel ? 'POST' : 'PATCH',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Api-Version-Date': API_VERSION_DATE },
      body: JSON.stringify({ cancel_at_period_end: cancel }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return { ok: false, ended: [400, 404, 409, 422].includes(res.status), status: res.status };
    // A 2xx that says the opposite of what was asked is not a success.
    const body = (await res.json().catch(() => null)) as { cancel_at_period_end?: unknown } | null;
    if (typeof body?.cancel_at_period_end === 'boolean' && body.cancel_at_period_end !== cancel) return { ok: false, ended: false, status: res.status };
    return { ok: true };
  } catch {
    return { ok: false, ended: false, status: null };
  }
}
