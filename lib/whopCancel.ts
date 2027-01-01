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
/* #1630: the seven plans' links, the three sold before and the four new ones (lib/checkoutPlan.ts WHOP_CHECKOUT_*), so the host is right for a member on
   any of them. Before this it read only the old three, so with those unset on release day a sandbox site would call the live API. A membership is
   cancelled by its own id; the plan only decides which Whop (sandbox or live) is asked. */
const NEW_PLAN_LINK_KEYS = ['WHOP_CHECKOUT_FOUNDING_MONTHLY', 'WHOP_CHECKOUT_FOUNDING_ANNUAL', 'WHOP_CHECKOUT_STANDARD_MONTHLY', 'WHOP_CHECKOUT_STANDARD_ANNUAL'] as const;
export function whopApiBase(env: Env = process.env): string {
  const link = whopCheckoutBase('monthly', env) ?? whopCheckoutBase('annual', env) ?? whopCheckoutBase('fortnightly', env)
    ?? NEW_PLAN_LINK_KEYS.map(k => (env[k] ?? '').trim()).find(Boolean) ?? null;
  let host = '';
  try { host = link ? new URL(link).hostname : ''; } catch { host = ''; }
  return host === 'sandbox.whop.com' ? 'https://sandbox-api.whop.com/api/v1' : 'https://api.whop.com/api/v1';
}

export type WhopCancelResult =
  | { ok: true }
  /** `ended`: Whop says this membership cannot take the change (unknown, already over, not cancellable). */
  | { ok: false; ended: boolean; status: number | null };

export async function setWhopCancelAtPeriodEnd(membershipId: string, cancel: boolean, env: Env = process.env, timeoutMs: number = TIMEOUT_MS): Promise<WhopCancelResult> {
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
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return { ok: false, ended: [400, 404, 409, 422].includes(res.status), status: res.status };
    const body = (await res.json().catch(() => null)) as { cancel_at_period_end?: unknown; status?: unknown } | null;
    /* ENDED AT ONCE IS DONE (row 362): Whop ends a past-due membership immediately on this call instead of at the period end, and answers with
       a status it can no longer bill in and cancel_at_period_end false. For a cancel, that is what was asked: nothing more will be charged. */
    if (cancel && typeof body?.status === 'string' && ENDED_STATUSES.includes(body.status)) return { ok: true };
    // A 2xx that says the opposite of what was asked is not a success.
    if (typeof body?.cancel_at_period_end === 'boolean' && body.cancel_at_period_end !== cancel) return { ok: false, ended: false, status: res.status };
    return { ok: true };
  } catch {
    return { ok: false, ended: false, status: null };
  }
}

/** Statuses in which Whop can still take money for a membership. */
const BILLING_STATUSES = ['trialing', 'active', 'past_due', 'scheduled', 'unresolved'];
/** Known statuses of a membership that is over: Whop cannot bill it any more. Only these count as "ended" on a cancel's answer; an unknown string does not. */
const ENDED_STATUSES = ['canceled', 'completed', 'expired'];

/** Whether Whop can still charge one membership, asked of Whop itself (GET /memberships/{id}), for a cancel that Whop answered with a 4xx.
 *  'over': 404, a status Whop cannot bill in, or cancel_at_period_end already true. 'billing': Whop says it can still charge it. 'unknown': no key, test
 *  mode, a failed request or an answer of another shape. Only 'over' may be recorded as stopped. */
export async function whopMembershipBillingState(membershipId: string, env: Env = process.env, timeoutMs: number = TIMEOUT_MS): Promise<'over' | 'billing' | 'unknown'> {
  const key = whopApiKey(env);
  if (!key || whopTestMode(env) || !/^mem_[A-Za-z0-9]+$/.test(membershipId)) return 'unknown';
  try {
    const res = await fetch(`${whopApiBase(env)}/memberships/${membershipId}`, {
      headers: { Authorization: `Bearer ${key}`, 'Api-Version-Date': API_VERSION_DATE },
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status === 404) return 'over';
    if (!res.ok) return 'unknown';
    const body = (await res.json().catch(() => null)) as { id?: unknown; status?: unknown; cancel_at_period_end?: unknown } | null;
    if (!body || typeof body.status !== 'string' || (typeof body.id === 'string' && body.id !== membershipId)) return 'unknown';
    if (body.cancel_at_period_end === true) return 'over';
    return BILLING_STATUSES.includes(body.status) ? 'billing' : 'over';
  } catch {
    return 'unknown';
  }
}

/** One membership as Whop holds it now (GET /memberships/{id}), for the hourly check of a paid end that has passed with no renewal recorded
 *  (lib/whopRenewalCheck.ts). null = no answer: no key, test mode, a failed or timed-out request, another id or another shape. A 404 is an answer
 *  (`status: 'gone'`). `renewalPeriodStart` / `renewalPeriodEnd` are Whop's own period it has billed; `planId` when the body names the plan. */
export type WhopMembershipNow = { status: string; cancelAtPeriodEnd: boolean; renewalPeriodStart: string | null; renewalPeriodEnd: string | null; planId: string | null };
export async function whopMembershipNow(membershipId: string, env: Env = process.env, timeoutMs = 6_000): Promise<WhopMembershipNow | null> {
  const key = whopApiKey(env);
  if (!key || whopTestMode(env) || !/^mem_[A-Za-z0-9]+$/.test(membershipId)) return null;
  try {
    const res = await fetch(`${whopApiBase(env)}/memberships/${membershipId}`, {
      headers: { Authorization: `Bearer ${key}`, 'Api-Version-Date': API_VERSION_DATE },
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status === 404) return { status: 'gone', cancelAtPeriodEnd: false, renewalPeriodStart: null, renewalPeriodEnd: null, planId: null };
    if (!res.ok) return null;
    const body = (await res.json().catch(() => null)) as { id?: unknown; status?: unknown; cancel_at_period_end?: unknown; renewal_period_start?: unknown; renewal_period_end?: unknown; plan?: { id?: unknown } | null; plan_id?: unknown } | null;
    if (!body || typeof body.status !== 'string' || body.id !== membershipId) return null;
    const iso = (v: unknown): string | null => {
      const ms = typeof v === 'number' && Number.isFinite(v) && v > 0 ? (v < 1e12 ? v * 1000 : v) : typeof v === 'string' ? Date.parse(v) : NaN;
      return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
    };
    const planId = typeof body.plan?.id === 'string' ? body.plan.id : typeof body.plan_id === 'string' ? body.plan_id : null;
    return { status: body.status, cancelAtPeriodEnd: body.cancel_at_period_end === true, renewalPeriodStart: iso(body.renewal_period_start), renewalPeriodEnd: iso(body.renewal_period_end), planId };
  } catch {
    return null;
  }
}

/* FOR A PAYING ACCOUNT WITH NO STORED LINK: the memberships Whop holds under this email that can still be charged.
 *   GET /members?query={email}        scopes member:basic:read, member:email:read
 *   GET /memberships?user_id={user_}  scope member:basic:read
 * Whop's search and filter are NOT trusted on their own: a member counts only if its email is exactly this one, and a membership only if it names that member's user. An
 * ignored filter would otherwise hand back everybody's memberships to be cancelled. null = Whop could not be asked, or answered with more than one page or another shape. */
export async function billingWhopMembershipsByEmail(email: string, env: Env = process.env): Promise<{ membershipId: string; cancelAtPeriodEnd: boolean }[] | null> {
  const key = whopApiKey(env);
  const wanted = email.trim().toLowerCase();
  if (!key || !wanted) return null;
  type Row = { id?: unknown; email?: unknown; status?: unknown; user_id?: unknown; user?: { id?: unknown } | null; cancel_at_period_end?: unknown };
  const list = async (path: string): Promise<Row[] | null> => {
    const res = await fetch(`${whopApiBase(env)}${path}`, {
      headers: { Authorization: `Bearer ${key}`, 'Api-Version-Date': API_VERSION_DATE },
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const body = (await res.json().catch(() => null)) as { data?: unknown; page_info?: { has_next_page?: unknown } } | null;
    return body && Array.isArray(body.data) && body.page_info?.has_next_page !== true ? (body.data as Row[]) : null;
  };
  try {
    const members = await list(`/members?query=${encodeURIComponent(wanted)}&first=100`);
    if (!members) return null;
    const userIds = new Set<string>();
    for (const m of members) {
      if (typeof m.email === 'string' && m.email.toLowerCase() === wanted && typeof m.user?.id === 'string') userIds.add(m.user.id);
    }
    const found: { membershipId: string; cancelAtPeriodEnd: boolean }[] = [];
    for (const userId of userIds) {
      const rows = await list(`/memberships?user_id=${encodeURIComponent(userId)}&first=100`);
      if (!rows) return null;
      for (const r of rows) {
        if ((r.user_id ?? r.user?.id) !== userId || typeof r.id !== 'string' || !BILLING_STATUSES.includes(String(r.status))) continue;
        found.push({ membershipId: r.id, cancelAtPeriodEnd: r.cancel_at_period_end === true });
      }
    }
    return found;
  } catch {
    return null;
  }
}

/* #1630 N4: HIDE THE TWO FOUNDING PLANS ON WHOP once the 50th founding place is taken (PM, 25 Dec 2026). Hidden, NOT stock 0: a running founding
   member must still be able to switch between monthly and yearly at the founding price (the Terms promise it), and a hidden plan still sells
   through its checkout, which our server opens only for such a member. Each plan's id comes from WHOP_PLAN_ID_FOUNDING_MONTHLY / _ANNUAL. True
   only when Whop accepted both; false when there is no API key, no plan id, or Whop refused, and the caller then alerts so a person hides them
   by hand. It never touches a membership: everyone who already paid keeps their plan and renews on it. */
export async function hideFoundingPlans(env: Env = process.env): Promise<boolean> {
  const key = whopApiKey(env);
  const ids = [env.WHOP_PLAN_ID_FOUNDING_MONTHLY, env.WHOP_PLAN_ID_FOUNDING_ANNUAL].map(s => (s ?? '').trim());
  if (!key || ids.some(id => !/^plan_[A-Za-z0-9]+$/.test(id))) return false;
  try {
    const results = await Promise.all(ids.map(id => fetch(`${whopApiBase(env)}/plans/${id}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${key}`, 'Api-Version-Date': API_VERSION_DATE, 'Content-Type': 'application/json' },
      body: JSON.stringify({ visibility: 'hidden' }),
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })));
    return results.every(r => r.ok);
  } catch {
    return false;
  }
}
