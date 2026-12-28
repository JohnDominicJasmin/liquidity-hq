/* AN OWN THROWAWAY ACCOUNT, so no spec turns a shared fixture account into a Pro account (27 Dec, #3670: whop-2962-proof made free account B Pro for a few seconds and other specs that read B as free failed
 * at random). Created and dropped through the auth admin API of the runner's LOCAL database with the service key; it refuses to run anywhere else. The password is made up per call and never leaves the runner.
 * It is made like the fixture B (qa/localdb/seed.mjs): the sign-up trigger gives a 14-day trial and nothing else, so the trial is cleared and the onboarding and settings rows are copied from B (the wizard
 * would otherwise open in front of every page). */
import { randomBytes } from 'node:crypto';
import { SUPABASE_URL, FIXTURES } from './_auth';
import { KEY, LOCAL, P, psql } from './_pay3583';

export interface OwnAccount { id: string; email: string; password: string }
const hdr = () => ({ apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' });
const base = () => SUPABASE_URL.replace(/\/$/, '');
const COPIED_FROM_B = ['user_onboarding', 'user_settings'] as const;
const OWN_TABLES = ['user_onboarding', 'user_settings', 'user_subscriptions'] as const;

export async function createOwnAccount(tag: string): Promise<OwnAccount> {
  if (!LOCAL || !KEY) throw new Error('an own throwaway account is created on the runner\'s local database only');
  const stamp = `${Date.now().toString(36)}${randomBytes(3).toString('hex')}`;
  const email = `qa-own-${tag}-${stamp}@example.test`; const password = `Own-${randomBytes(12).toString('hex')}!7`;
  const r = await fetch(`${base()}/auth/v1/admin/users`, { method: 'POST', headers: hdr(), body: JSON.stringify({ email, password, email_confirm: true }) });
  const j = (await r.json().catch(() => ({}))) as { id?: string; msg?: string; message?: string };
  if (!r.ok || !j.id) throw new Error(`the own account could not be created: ${r.status} ${j.msg ?? j.message ?? ''}`);
  const id = j.id;
  for (let i = 0; i < 20 && psql(`select count(*) from ${P}user_subscriptions where user_id = '${id}'`).out !== '1'; i++) await new Promise((res) => setTimeout(res, 250));
  psql(`update ${P}user_subscriptions set trial_ends_at = null where user_id = '${id}'`);
  for (const t of COPIED_FROM_B) psql(`insert into ${P}${t} select (jsonb_populate_record(null::${P}${t}, to_jsonb(s) || jsonb_build_object('user_id', '${id}'))).* from ${P}${t} s where s.user_id = '${FIXTURES.bId}' and not exists (select 1 from ${P}${t} x where x.user_id = '${id}')`);
  const free = psql(`select coalesce(role,'-')||'|'||coalesce(trial_ends_at::text,'-') from ${P}user_subscriptions where user_id = '${id}'`).out;
  if (!/^free\|-$/.test(free)) { await dropOwnAccount({ id, email, password }); throw new Error(`the own account is not a free account without a trial: '${free}'`); }
  return { id, email, password };
}

export async function dropOwnAccount(a: OwnAccount | null | undefined): Promise<void> {
  if (!a || !LOCAL || !KEY) return;
  for (const t of OWN_TABLES) psql(`delete from ${P}${t} where user_id = '${a.id}'`);
  await fetch(`${base()}/auth/v1/admin/users/${a.id}`, { method: 'DELETE', headers: hdr() }).catch(() => undefined);
}
