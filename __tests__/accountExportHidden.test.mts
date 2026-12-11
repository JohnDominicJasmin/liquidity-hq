/* QA BEHAVIOURAL PINS for the account export (#3268 and #3269 carry the same change, so the same file): the REAL GET /api/account/export over a stand-in network.
 *   X1 the push endpoint and keys and every payment-provider id the schema has are left out, the plan, status and dates stay
 *   X2 signed out is 401, an unreadable table is named, the file is not cached
 *   X3 FINDING: only a provider ID column is hidden; a column such as payment_paid or customer_valid must stay
 * WHAT THIS CANNOT PROVE: the download in a browser. */
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';

process.env.NEXT_PUBLIC_APP_ENV = 'dev';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://stand-in.invalid';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon_stand_in_key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service_stand_in_key';
process.env.BREVO_API_KEY = 'brevo_stand_in_key';
process.env.BREVO_SENDER_EMAIL = 'sender@stand-in.invalid';
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){}', shortCircuit: true };
    return next(specifier, context);
  }`));

type Row = Record<string, unknown>;
const w = {
  user: null as { id: string; email: string; created_at?: string } | null,
  tables: {} as Record<string, Row[] | 'fail'>,
  mailedToday: 0, countFails: false, tableMissing: false, storeFails: false, brevoOk: true,
  mails: [] as { subject: string; html: string }[], inserts: [] as Row[], patches: [] as { id: string; body: Row }[], counts: [] as string[], stray: [] as string[],
};
const json = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url); const p = url.pathname;
  if (url.host.endsWith('brevo.com')) { const b = JSON.parse(await req.text()) as { subject: string; htmlContent: string }; w.mails.push({ subject: b.subject, html: b.htmlContent }); return w.brevoOk ? json(201, { messageId: 'x' }) : json(500, { message: 'down' }); }
  if (url.host !== 'stand-in.invalid') { w.stray.push(url.host); throw new Error(`a request left for ${url.host}`); }
  const obj = (req.headers.get('accept') ?? '').includes('vnd.pgrst.object');
  if (p === '/auth/v1/user') return w.user ? json(200, { ...w.user, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} }) : json(401, { message: 'bad token' });
  if (p.endsWith('user_subscriptions') && req.url.includes('billing_provider')) { const row = { role: 'free', trial_ends_at: null, current_period_end: null, billing_provider: null }; return obj ? json(200, row) : json(200, [row]); }
  if (p.endsWith('problem_reports')) {
    if (w.tableMissing) return json(404, { code: '42P01', message: 'relation does not exist' });
    if (req.method === 'HEAD' || (req.method === 'GET' && url.searchParams.get('select') === 'id')) { w.counts.push(url.search); return w.countFails ? json(500, { message: 'down' }) : new Response(null, { status: 200, headers: { 'content-range': `*/${w.mailedToday}` } }); }
    if (req.method === 'POST') { if (w.storeFails) return json(500, { code: 'XX000', message: 'down' }); const b = JSON.parse(await req.text()) as Row; w.inserts.push(b); return obj ? json(201, { id: w.inserts.length }) : json(201, [{ id: w.inserts.length }]); }
    if (req.method === 'PATCH') { w.patches.push({ id: (url.searchParams.get('id') ?? '').replace(/^eq\./, ''), body: JSON.parse(await req.text()) as Row }); return new Response(null, { status: 204 }); }
  }
  /* the export's own reads: GET /rest/v1/lhq_<table>?select=*&user_id=eq.<id> */
  const table = p.replace(/^\/rest\/v1\/(lhq_(dev_)?)?/, '');
  if (req.method === 'GET' && table in w.tables) { const t = w.tables[table]; return t === 'fail' ? json(500, { message: 'down' }) : json(200, t); }
  if (req.method === 'GET') return json(200, []);
  return new Response(null, { status: 204 });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });
const standIn = globalThis.fetch;
let n = 0;
beforeEach(() => { assert.equal(globalThis.fetch, standIn, 'the fetch stand-in is not installed'); n += 1; w.user = null; w.tables = {}; w.mailedToday = 0; w.countFails = false; w.tableMissing = false; w.storeFails = false; w.brevoOk = true; w.mails = []; w.inserts = []; w.patches = []; w.counts = []; w.stray = []; });
const uid = () => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const { GET: EXPORT } = await import('../app/api/account/export/route.ts');
const exportFile = async (token: string | null = 'tok') => { const res = await EXPORT(new Request('http://localhost/api/account/export', { headers: token ? { Authorization: `Bearer ${token}` } : {} }) as never); const text = await res.text(); let b: Record<string, unknown> = {}; try { b = JSON.parse(text); } catch { /* not json */ } return { status: res.status, b, text, headers: res.headers }; };

const SUB = { user_id: 'u', role: 'pro', billing_provider: 'whop', status: 'active', ls_status: 'active', current_period_end: '2099-01-01T00:00:00Z', trial_ends_at: null, cancel_at_period_end: false, canceled_at: null,
  ls_customer_id: 'LS-CUST-SECRET', ls_subscription_id: 'LS-SUB-SECRET', boomfi_customer_id: 'BOOM-CUST-SECRET', boomfi_subscription_id: 'BOOM-SUB-SECRET', whop_membership_id: 'WHOP-MEM-SECRET' };
const PUSH = { user_id: 'u', endpoint: 'https://push.example/ENDPOINT-SECRET', p256dh: 'P256-SECRET', auth: 'AUTH-SECRET', user_agent: 'x', created_at: '2026-12-01T00:00:00Z' };

test('X1. the export leaves out the push endpoint and keys and every provider id the schema has, and keeps the plan, status and dates', async () => {
  w.user = { id: uid(), email: 'me@example.test', created_at: '2026-01-01T00:00:00Z' }; w.tables = { user_subscriptions: [SUB], push_subscriptions: [PUSH], user_settings: [{ user_id: 'u', telegram_chat_id: '', language: 'en' }] };
  const r = await exportFile(); assert.equal(r.status, 200, r.text); const d = r.b.data as Record<string, Row[]>;
  for (const secret of ['LS-CUST-SECRET', 'LS-SUB-SECRET', 'BOOM-CUST-SECRET', 'BOOM-SUB-SECRET', 'WHOP-MEM-SECRET', 'ENDPOINT-SECRET', 'P256-SECRET', 'AUTH-SECRET']) assert.ok(!r.text.includes(secret), `${secret} is in the export file`);
  const sub = d.subscription[0]; for (const k of ['ls_customer_id', 'ls_subscription_id', 'boomfi_customer_id', 'boomfi_subscription_id', 'whop_membership_id']) assert.ok(!(k in sub), `${k} is in the subscription row`);
  for (const k of ['role', 'billing_provider', 'status', 'ls_status', 'current_period_end', 'trial_ends_at', 'cancel_at_period_end', 'canceled_at']) assert.ok(k in sub, `${k} was left out of the subscription row (the plan, status and dates stay)`);
  const push = d.push_subscriptions[0]; assert.ok(!('endpoint' in push) && !('p256dh' in push) && !('auth' in push)); assert.ok('user_agent' in push && 'created_at' in push, 'the push row lost its harmless columns');
  assert.equal(d.settings[0].language, 'en'); assert.deepEqual(w.stray, []);
});

test('X2. signed out is 401; a table that cannot be read is named; the file is not cached', async () => {
  const anon = await exportFile(null); assert.equal(anon.status, 401); w.user = null; const bad = await exportFile('tok'); assert.equal(bad.status, 401);
  w.user = { id: uid(), email: 'me@example.test' }; w.tables = { push_subscriptions: 'fail', user_settings: [{ language: 'en' }] };
  const r = await exportFile(); assert.equal(r.status, 200); assert.deepEqual(r.b.unavailable, ['push_subscriptions']); assert.ok(!('push_subscriptions' in (r.b.data as object)), 'an unreadable table must not appear as empty');
  assert.match(r.headers.get('cache-control') ?? '', /no-store|private|no-cache/, 'the export may be cached');
});

test('X3. FINDING: a column that merely ends in "id" is not a provider id and stays', async () => {
  w.user = { id: uid(), email: 'me@example.test' }; w.tables = { user_subscriptions: [{ role: 'pro', payment_paid: true, customer_valid: true, membership_valid: true, whop_membership_id: 'WHOP-MEM-SECRET' }] };
  const r = await exportFile(); const sub = (r.b.data as Record<string, Row[]>).subscription[0];
  assert.ok(!('whop_membership_id' in sub), 'CONTROL: the real provider id is still hidden');
  const lost = ['payment_paid', 'customer_valid', 'membership_valid'].filter((k) => !(k in sub));
  assert.deepEqual(lost, [], `FINDING: columns that are not ids were hidden because the pattern is /_.*id$/ and "paid" and "valid" end in "id": ${lost.join(', ')}. Use /_id$/ (the schema's ids all end in _id)`);
});
