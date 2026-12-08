/* SERVER ONLY. Cancelling a Whop subscription at the end of the paid period, and undoing that.
 *
 * Whop's API (docs.whop.com/api-reference/memberships, version date below):
 *   cancel    POST  /memberships/{id}/cancel   { cancel_at_period_end: true }    scope membership:cancel
 *   undo      PATCH /memberships/{id}          { cancel_at_period_end: false }
 * `cancel_at_period_end` is ALWAYS sent on cancel: leaving it out ends access immediately.
 *
 * The key is optional at runtime. Without WHOP_API_KEY nothing here is called and Settings keeps the link to Whop.
 * The qa and staging links point at Whop's sandbox, so the API host follows the configured checkout link. */
import { getWhopEmbed } from './checkout.ts';

const API_VERSION_DATE = '2026-12-08-1';
const TIMEOUT_MS = 15_000;

type Env = Record<string, string | undefined>;

export function whopApiKey(env: Env = process.env): string | null {
  return env.WHOP_API_KEY?.trim() || null;
}

export function whopApiBase(env: Env = process.env): string {
  return getWhopEmbed('monthly', env)?.environment === 'sandbox' ? 'https://sandbox-api.whop.com/api/v1' : 'https://api.whop.com/api/v1';
}

export type WhopCancelResult =
  | { ok: true }
  /** `ended`: Whop says this membership cannot take the change (unknown, already over, not cancellable). */
  | { ok: false; ended: boolean; status: number | null };

export async function setWhopCancelAtPeriodEnd(membershipId: string, cancel: boolean, env: Env = process.env): Promise<WhopCancelResult> {
  const key = whopApiKey(env);
  if (!key || !/^mem_[A-Za-z0-9]+$/.test(membershipId)) return { ok: false, ended: false, status: null };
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
