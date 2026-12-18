/* Seeds the LOCAL e2e database (qa/localdb): the five fixture accounts and the rows the specs expect, then writes the E2E_* values to a file.
 *
 *   node qa/localdb/seed.mjs <env-out-file>
 *   env: LOCAL_SUPABASE_URL (default http://127.0.0.1:54321), LOCAL_SERVICE_ROLE_KEY (from `supabase status -o env`)
 *
 * No secret lives in the repo: every password is generated here, per run, and printed as ::add-mask:: before it is used, so a GitHub log never shows it.
 * The accounts mirror the dev project's fixtures (qa/e2e/_auth.ts): A is Pro and owns one row in each table under test; B is Free and owns one price alert
 * (so A has a row it does not own to attempt); C is Free (the one a real purchase may change); T carries a trial end date; ADMIN is the ops owner.
 * The signup trial trigger gives every new account a 14-day trial, so the accounts that must not have one get it cleared. */
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';

import { mutedAlertRows } from './seed/muted-alerts.mjs';
const URL_ = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54321').replace(/\/$/, '');
const KEY = process.env.LOCAL_SERVICE_ROLE_KEY || '';
const OUT = process.argv[2] || 'e2e-local.env';
if (!KEY) { console.error('LOCAL_SERVICE_ROLE_KEY is required'); process.exit(1); }
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(URL_)) { console.error('refusing to seed anything but a local database: ' + URL_); process.exit(1); }

const H = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };
const pw = () => randomBytes(15).toString('base64url') + 'Aa1!';
const mask = (s) => console.log(`::add-mask::${s}`);

async function api(method, path, body, extra = {}) {
  const res = await fetch(URL_ + path, { method, headers: { ...H, ...extra }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}
const insert = (table, row) => api('POST', `/rest/v1/${table}`, row, { Prefer: 'return=representation' }).then((r) => r[0]);
const patch = (table, filter, row) => api('PATCH', `/rest/v1/${table}?${filter}`, row, { Prefer: 'return=minimal' });

const accounts = [
  ['A', 'qa.user.a@example.test'],
  ['B', 'qa.user.b@example.test'],
  ['C', 'qa.user.c@example.test'],
  ['T', 'qa.user.t@example.test'],
  ['ADMIN', 'qa.user.admin@example.test'],
];
const env = {};
const ids = {};
for (const [k, email] of accounts) {
  const password = pw(); mask(password);
  const u = await api('POST', '/auth/v1/admin/users', { email, password, email_confirm: true });
  ids[k] = u.id;
  env[`E2E_USER_${k}_EMAIL`] = email; env[`E2E_USER_${k}_PASSWORD`] = password; env[`E2E_USER_${k}_ID`] = u.id;
  console.log(`[seed] ${k} created`);
}

/* subscriptions: the trigger made one row per account (free, with a trial). */
const now = Date.now();
await patch('lhq_dev_user_subscriptions', `user_id=eq.${ids.A}`, { role: 'pro', trial_ends_at: null, updated_at: new Date().toISOString() });
for (const k of ['B', 'C', 'ADMIN']) await patch('lhq_dev_user_subscriptions', `user_id=eq.${ids[k]}`, { trial_ends_at: null });
await patch('lhq_dev_user_subscriptions', `user_id=eq.${ids.C}`, { ls_status: 'qa_reset' });
const tEnds = new Date(now + 10 * 86_400_000).toISOString();
await patch('lhq_dev_user_subscriptions', `user_id=eq.${ids.T}`, { trial_ends_at: tEnds });
env.E2E_USER_T_TRIAL_ENDS = tEnds;
await insert('lhq_dev_admin_users', { user_id: ids.ADMIN, email: env.E2E_USER_ADMIN_EMAIL, role: 'owner', active: true });

/* Onboarding done for every account, or OnboardingGate shows the wizard on every route instead of the page. A display name and country are what the profile step asks for. */
for (const [k] of accounts) {
  await insert('lhq_dev_user_onboarding', { user_id: ids[k], tour_seen: true, profile_complete: true, checklist_telegram: true, checklist_price_alert: true, checklist_grok: true, checklist_coins: true });
  await insert('lhq_dev_user_settings', { user_id: ids[k], display_name: `QA ${k}`, country: 'US', trading_experience: 'intermediate', trading_style: 'swing', how_heard: 'test', language: 'en', timezone: 'UTC', field_updated_at: { account_size: new Date().toISOString(), risk_pct: new Date().toISOString() } });  /* a field with no timestamp reads as "nobody set it" and shows empty (#3252), so the two the specs edit carry one */
}

/* A's rows, one per table under test; B's one price alert (inserted second so the ids are 1 and 2 on a fresh database). */
const trade = await insert('lhq_dev_trades', { user_id: ids.A, coin: 'btc', direction: 'SHORT', setup_type: 'liquidity-sweep', entry_price: 62000, exit_price: 59000, stop_loss: 61000, take_profit: 65000, position_size_usd: 1000, risk_usd: 16, result: 'win', pnl_usd: 300, pnl_r: 3, session: 'london', leverage: 5, notes: 'E2E fixture - owned by qa.user.a. Any other account reading this is a BOLA finding.', closed_at: new Date(now - 86_400_000).toISOString() });
const hyp = await insert('lhq_dev_hypotheses', { user_id: ids.A, title: 'E2E fixture hypothesis', hypothesis: 'E2E fixture - owned by qa.user.a. Any other account reading this is a BOLA finding.', acceptance_criteria: [] });
/* the two marker rows that make account A an already-seeded alerts account (the alerts page seeds 54 default mutes for an account without them; qa/e2e/alert-prefs-load-failure.spec.ts asserts zero POSTs) */
for (const row of mutedAlertRows(ids.A)) await insert('lhq_dev_muted_alerts', row);
const alertA = await insert('lhq_dev_price_alerts', { user_id: ids.A, coin: 'btc', target_price: 4200, direction: 'above', label: 'E2E fixture - owned by qa.user.a' });
const alertB = await insert('lhq_dev_price_alerts', { user_id: ids.B, coin: 'eth', target_price: 1000, direction: 'below', label: 'E2E fixture - owned by qa.user.b' });
env.E2E_A_TRADE_ID = trade.id; env.E2E_A_HYPOTHESIS_ID = hyp.id; env.E2E_A_PRICE_ALERT_ID = String(alertA.id); env.E2E_B_PRICE_ALERT_ID = String(alertB.id);
console.log(`[seed] rows: trade, hypothesis, price alerts ${alertA.id} and ${alertB.id}`);

writeFileSync(OUT, Object.entries(env).map(([k, v]) => `${k}=${v}`).join('\n') + '\n');
console.log(`[seed] ${Object.keys(env).length} values written to ${OUT}`);
