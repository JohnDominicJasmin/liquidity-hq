/**
 * THE SAVED STATE OF FIXTURE ACCOUNT A, set the way the account's own session would set it (QA, release #3529).
 *
 * A strategy PICKED in the Arena is saved on the account (user_settings.arena_strategy). An account that never picked has arena_strategy = null: the Arena shows "Auto" and the chart draws no
 * strategy box of its own. An account that picked "Auto" (or "Channel") has a value saved and the picked strategy's OWN box draws on the chart as well, which changes where Draw Structure's
 * labels sit and drops its duplicate and its caption. Specs that measure the drawn labels (channel-box-2511) therefore need the NEVER-PICKED state, and the picker cannot get back to it
 * (picking Auto saves "auto", not null). This puts the account back with the same PATCH its own browser session is allowed to make (row level security), so no service key is involved.
 */
import { FIXTURES, SUPABASE_URL } from './_auth';

const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
const prefix = () => (process.env.NEXT_PUBLIC_APP_ENV === 'dev' ? 'lhq_dev_' : 'lhq_');

/** Sets arena_strategy back to null on account A and returns what was there before and what is there now. Throws when the change did not take (a spec must not go on from a state it did not reach). */
export async function clearSavedStrategyOfA(): Promise<{ before: unknown; after: unknown }> {
  const grant = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: FIXTURES.aEmail, password: FIXTURES.aPassword }) });
  const g = await grant.json() as { access_token?: string; user?: { id?: string } };
  if (!g.access_token || !g.user?.id) throw new Error(`account A could not sign in to reset its saved strategy: HTTP ${grant.status}`);
  const url = `${SUPABASE_URL}/rest/v1/${prefix()}user_settings?user_id=eq.${g.user.id}`;
  const h = { apikey: ANON, Authorization: `Bearer ${g.access_token}`, 'Content-Type': 'application/json' };
  const read = async () => { const r = await fetch(`${url}&select=arena_strategy`, { headers: h }); const b = await r.json() as Array<{ arena_strategy?: unknown }>; return Array.isArray(b) && b.length ? (b[0].arena_strategy ?? null) : 'no row'; };
  const before = await read();
  if (before !== null && before !== 'no row') {
    const p = await fetch(url, { method: 'PATCH', headers: { ...h, Prefer: 'return=minimal' }, body: JSON.stringify({ arena_strategy: null }) });
    if (!p.ok) throw new Error(`could not clear the saved strategy of account A: HTTP ${p.status} ${(await p.text()).slice(0, 120)}`);
  }
  const after = await read();
  if (after !== null && after !== 'no row') throw new Error(`the saved strategy of account A is still ${JSON.stringify(after)} after the reset`);
  console.log(`[ACCOUNTSTATE] account A saved strategy: before ${JSON.stringify(before)}, after ${JSON.stringify(after)}`);
  return { before, after };
}
