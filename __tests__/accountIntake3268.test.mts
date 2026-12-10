/* QA BEHAVIOURAL PINS for PR #3268 (account intake hardening): the REAL handlers of GET /api/account/export and POST /api/report-problem, in-process against a stand-in network (Auth, the database, the mail service). No real service is touched.
 * The email route's own pin (redirect from NEXT_PUBLIC_APP_URL, not the Origin header) is changeEmailRoute3219 E4 + E4b.
 *   X1  the export leaves out the push endpoint and keys and every payment-provider id the schema really has (ls_*, boomfi_*, whop_membership_id), and KEEPS the plan, status, dates and provider name
 *   X2  signed out is 401; a table that cannot be read is named in `unavailable`; the file is not cached
 *   X3  FINDING: only a provider ID column is hidden: a column like payment_paid or customer_valid (ends in "id", is not an id) must stay
 *   X4  FINDING: the stored problem reports hold the account's own text and reply address, and the export says it lists "every table that holds its id": lhq_problem_reports is not in it
 *   R1  under the cap: the report is stored (mailed false), mailed once, then marked mailed; the count asks for mailed rows since UTC midnight
 *   R2  at 50 mailed today: stored, NOT mailed, the sender is told it was sent (200 {sent:true}), and nothing is marked mailed; at 49 the 50th is still mailed
 *   R3  over the cap and the report could not be stored: 503 not_sent and nothing mailed; under the cap and the mail fails: 502 not_sent, the row stays mailed false
 *   R4  the table missing or the count failing does not stop the mail (the route mails as before the migration)
 *   R5  a signed-out sender is stored with user_id null; a signed-in one with the account id and the verified plan; the mail still carries the same details
 * WHAT THIS CANNOT PROVE: a real mail, the held migration (not applied anywhere), or that anyone reads the table past the cap (see the note to Dev: nothing alerts when reports stop being mailed). */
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
  mailedToday: 0, waitingToday: 0, health: [] as Row[], countFails: false, tableMissing: false, storeFails: false, brevoOk: true,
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
  if (p.endsWith('record_api_health') && req.method === 'POST') { w.health.push(...((JSON.parse(await req.text()) as { p_rows: Row[] }).p_rows)); return json(200, null); }
  if (p.endsWith('problem_reports')) {
    if (w.tableMissing) return json(404, { code: '42P01', message: 'relation does not exist' });
    if (req.method === 'HEAD' || (req.method === 'GET' && url.searchParams.get('select') === 'id')) { w.counts.push(url.search); return w.countFails ? json(500, { message: 'down' }) : new Response(null, { status: 200, headers: { 'content-range': `*/${url.search.includes('mailed=eq.false') ? w.waitingToday : w.mailedToday}` } }); }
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
beforeEach(() => { assert.equal(globalThis.fetch, standIn, 'the fetch stand-in is not installed'); n += 1; w.user = null; w.tables = {}; w.mailedToday = 0; w.waitingToday = 0; w.health = []; w.countFails = false; w.tableMissing = false; w.storeFails = false; w.brevoOk = true; w.mails = []; w.inserts = []; w.patches = []; w.counts = []; w.stray = []; });
const uid = () => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const { GET: EXPORT } = await import('../app/api/account/export/route.ts');
const { POST: REPORT } = await import('../app/api/report-problem/route.ts');
const exportFile = async (token: string | null = 'tok') => { const res = await EXPORT(new Request('http://localhost/api/account/export', { headers: token ? { Authorization: `Bearer ${token}` } : {} }) as never); const text = await res.text(); let b: Record<string, unknown> = {}; try { b = JSON.parse(text); } catch { /* not json */ } return { status: res.status, b, text, headers: res.headers }; };
const report = async (body: unknown, token: string | null = null) => { const res = await REPORT(new Request('http://localhost/api/report-problem', { method: 'POST', headers: { 'x-forwarded-for': `10.8.${Math.floor(n / 250)}.${n % 250}`, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }) as never); return { status: res.status, b: (await res.json()) as Record<string, unknown> }; };
const MSG = 'The chart is blank after I switch coin';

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

test('X4. FINDING: the export lists the stored problem reports, since they hold the account\'s own words and reply address', async () => {
  const src = readFileSync(new URL('../app/api/account/export/route.ts', import.meta.url), 'utf8');
  assert.ok(/'problem_reports'/.test(src), 'FINDING: lhq_problem_reports stores user_id, the message and the reply address of a signed-in sender, and the export (which says it is every table that holds the account id) does not list it. Add [\'problem_reports\', \'problem_reports\'] to TABLES');
});

test('R1. under the cap: stored with mailed false, mailed once, then marked mailed; the count asks for mailed rows since UTC midnight', async () => {
  w.mailedToday = 3; const r = await report({ message: MSG }); assert.equal(r.status, 200); assert.deepEqual(r.b, { sent: true });
  assert.equal(w.inserts.length, 1); assert.equal(w.inserts[0].mailed, false, 'a report must be stored before it is mailed, as not yet mailed'); assert.equal(w.mails.length, 1);
  assert.deepEqual(w.patches.map((x) => [x.id, x.body]), [['1', { mailed: true }]]);
  assert.equal(w.counts.length, 1); const q = decodeURIComponent(w.counts[0]); assert.ok(q.includes('mailed=eq.true'), q); const day = new Date().toISOString().slice(0, 10); assert.ok(q.includes(`created_at=gte.${day}T00:00:00.000Z`), 'the count does not start at UTC midnight: ' + q);
});

test('R2. at 50 mailed today the report is stored and not mailed, and the sender is told it was sent; at 49 it is still mailed', async () => {
  w.mailedToday = 50; const over = await report({ message: MSG }); assert.equal(over.status, 200); assert.deepEqual(over.b, { sent: true }); assert.equal(w.mails.length, 0, 'mailed past the cap'); assert.equal(w.inserts.length, 1, 'not stored past the cap'); assert.equal(w.inserts[0].mailed, false); assert.deepEqual(w.patches, [], 'marked mailed although nothing was mailed');
  w.mailedToday = 100; w.mails = []; w.inserts = []; const way = await report({ message: MSG }); assert.equal(way.status, 200); assert.equal(w.mails.length, 0);
  w.mailedToday = 49; w.mails = []; w.inserts = []; w.patches = []; const edge = await report({ message: MSG }); assert.equal(edge.status, 200); assert.equal(w.mails.length, 1, 'the 50th report of the day must still be mailed'); assert.equal(w.patches.length, 1);
});

test('R3. over the cap and not stored: 503 not_sent, nothing mailed; under the cap and the mail fails: 502 not_sent and the row stays not mailed', async () => {
  w.mailedToday = 50; w.storeFails = true; const lost = await report({ message: MSG }); assert.equal(lost.status, 503); assert.equal(lost.b.error, 'not_sent'); assert.equal(w.mails.length, 0);
  w.mailedToday = 0; w.storeFails = false; w.brevoOk = false; w.mails = []; w.inserts = []; const failed = await report({ message: MSG }); assert.equal(failed.status, 502); assert.equal(failed.b.error, 'not_sent'); assert.equal(w.inserts.length, 1); assert.deepEqual(w.patches, [], 'a report whose mail failed was marked mailed');
});

test('R4. the table missing, or the count failing, does not stop the mail', async () => {
  w.tableMissing = true; const a = await report({ message: MSG }); assert.equal(a.status, 200); assert.equal(w.mails.length, 1, 'the report was not mailed when the table is missing');
  w.tableMissing = false; w.countFails = true; w.mails = []; const b = await report({ message: MSG }); assert.equal(b.status, 200); assert.equal(w.mails.length, 1, 'a failed count stopped the mail');
});

test('R5. who is stored: a signed-out sender with user_id null, a signed-in one with the account id and the verified plan; the mail keeps its details', async () => {
  const anon = await report({ message: MSG, email: 'someone@example.test', page: '/arena', coin: 'btc' }); assert.equal(anon.status, 200);
  const a = w.inserts[0]; assert.equal(a.user_id, null); assert.equal(a.plan, 'signed out'); assert.equal(a.message, MSG); assert.equal(a.reply_to, 'someone@example.test'); const am = a.meta as Record<string, string>; assert.equal(am.Account, 'not signed in'); assert.equal(am.Page, '/arena'); assert.equal(am.Coin, 'btc');
  w.inserts = []; w.mails = []; w.user = { id: uid(), email: 'owner@example.test' }; const user = await report({ message: MSG, email: 'attacker@example.test' }, 'tok'); assert.equal(user.status, 200);
  const b = w.inserts[0]; assert.equal(b.user_id, w.user.id); assert.equal(b.plan, 'Free'); assert.equal(b.reply_to, 'owner@example.test', 'a typed address replaced the account\'s own'); assert.ok(!JSON.stringify(b).includes('attacker@'));
  assert.equal(w.mails.length, 1); assert.ok(w.mails[0].html.includes(w.user.id) && w.mails[0].html.includes('Free'));
  assert.deepEqual(w.stray, []);
});

const root = new URL('../', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), 'utf8').replace(/\r\n/g, '\n');
test('M1. the held table migration 20261214zx: RLS on, nothing readable by the public, deleted with the account, bounded columns, and the table name the route uses', () => {
  const f = '20261214zx_problem_reports.sql'; const sql = read(`supabase/migrations/${f}`); assert.ok(/NOT YET APPLIED TO ANY DATABASE/.test(sql) || /APPLIED/.test(sql.slice(0, 400)), 'the header does not say where it stands');
  const prod = sql.slice(sql.indexOf('===================== PROD'), sql.indexOf('===================== DEV'));
  assert.ok(/create table if not exists lhq_problem_reports \(/.test(prod)); assert.ok(/alter table lhq_problem_reports enable row level security;/.test(prod), 'row level security is not on');
  assert.ok(/revoke all on lhq_problem_reports from public, anon, authenticated;/.test(prod), 'the public roles keep access'); assert.ok(!/create policy|grant /i.test(prod), 'a policy or grant opens the table');
  assert.ok(/user_id\s+uuid references auth\.users \(id\) on delete cascade/.test(prod), 'a deleted account must delete its reports'); assert.ok(/char_length\(message\) <= 2000/.test(prod) && /char_length\(reply_to\) <= 254/.test(prod) && /octet_length\(meta::text\) <= 4000/.test(prod), 'a column lost its size bound');
  assert.ok(/mailed\s+boolean not null default false/.test(prod) && /create index if not exists lhq_problem_reports_mailed_day on lhq_problem_reports \(mailed, created_at\)/.test(prod), 'the cap query has no index or the flag has no default');
  const tables = read('lib/tables.ts'); assert.ok(/problem_reports:\s+`\$\{p\}problem_reports`/.test(tables), 'the table name the routes use is not the migration\'s');
  const dev = sql.slice(sql.indexOf('===================== DEV')); assert.ok(/lhq_dev_problem_reports/.test(dev), 'the DEV block names the wrong table');
  for (const line of dev.split('\n').filter((l) => /^\s*(create|alter|revoke)/i.test(l))) assert.ok(false, 'a live DEV statement in a held file: ' + line);
});

test('P1. Privacy says reports are kept 90 days, once, in the retention section, and the job really keeps 90; the sentence is held in five languages', () => {
  const page = read('app/(main)/privacy/page.tsx'); assert.ok(/extraKey: 'PRIVACY_PROBLEM_REPORTS_RETENTION'/.test(page) && /s\.extraKey \? `\$\{t\(s\.bodyKey\)\} \$\{t\(s\.extraKey\)\}`/.test(page), 'the retention section does not append the sentence');
  assert.equal((page.match(/PRIVACY_PROBLEM_REPORTS_RETENTION/g) ?? []).length, 1, 'the sentence is attached more than once');
  const en = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>, rest = JSON.parse(read('lib/labelDefaults.rest.json')) as Record<string, string>;
  assert.match(en.PRIVACY_PROBLEM_REPORTS_RETENTION, /kept for up to 90 days, then deleted/); assert.equal(rest.PRIVACY_PROBLEM_REPORTS_RETENTION, en.PRIVACY_PROBLEM_REPORTS_RETENTION); assert.ok(read('lib/labelKeys.ts').includes("'PRIVACY_PROBLEM_REPORTS_RETENTION'"));
  assert.match(read('app/api/alert-fires/purge/route.ts'), /const RETAIN_MS = 90 \* 24 \* 60 \* 60 \* 1000;/, 'the job no longer keeps 90 days: the Privacy sentence would be false');
  const sql = read('supabase/migrations/20261214zy_labels_problem_reports_retention.sql'); const p = sql.indexOf('===================== PROD'), d = sql.indexOf('===================== DEV'); assert.ok(p >= 0 && d > p);
  for (const [name, b] of [['PROD', sql.slice(p, d)], ['DEV', sql.slice(d)]] as const) {
    const rows = new Map([...b.matchAll(/\('PRIVACY_PROBLEM_REPORTS_RETENTION','([a-z]{2})','((?:[^']|'')*)'\)/g)].map((m) => [m[1], m[2].replace(/''/g, "'")]));
    assert.deepEqual([...rows.keys()].sort(), ['ar', 'en', 'ko', 'ru', 'zh'], `${name}: locales`); assert.equal(rows.get('en'), en.PRIVACY_PROBLEM_REPORTS_RETENTION, `${name}: stored English differs from the default`);
    for (const [l, v] of rows) assert.ok(v.includes('90') || /٩٠/.test(v), `${name}/${l}: the sentence does not carry the 90 days: ${v}`);
  }
});

const { _resetApiHealthWriteState, _resetApiHealthQueue } = await import('../lib/apiHealth.ts');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const healthRows = async () => { await sleep(1_250); return w.health.filter((h) => h.source === 'report-problem:mail'); };
test('H1. the ops health row: over the cap it says how many reports are waiting, a refused mail says so, a mailed report says all is well', async () => {
  _resetApiHealthWriteState(); _resetApiHealthQueue(); w.mailedToday = 50; w.waitingToday = 7;
  assert.equal((await report({ message: MSG })).status, 200); let rows = await healthRows(); assert.equal(rows.length, 1, JSON.stringify(rows));
  assert.deepEqual([rows[0].category, rows[0].ok, rows[0].items], ['delivery', false, 7]); assert.equal(rows[0].detail, '7 reports stored, not mailed today (daily mail cap 50 reached)');
  _resetApiHealthWriteState(); _resetApiHealthQueue(); w.health = []; w.waitingToday = 0; assert.equal((await report({ message: MSG })).status, 200); rows = await healthRows();
  assert.equal(rows[0].items, 1, 'with no count the row says at least this report'); assert.match(String(rows[0].detail), /^1 reports stored, not mailed today/);
  _resetApiHealthWriteState(); _resetApiHealthQueue(); w.health = []; w.mailedToday = 0; w.brevoOk = false; assert.equal((await report({ message: MSG })).status, 502); rows = await healthRows();
  assert.deepEqual([rows[0].category, rows[0].ok], ['delivery', false]); assert.match(String(rows[0].detail), /could not be mailed/);
  _resetApiHealthWriteState(); _resetApiHealthQueue(); w.health = []; w.brevoOk = true; assert.equal((await report({ message: MSG })).status, 200); rows = await healthRows();
  assert.deepEqual([rows[0].category, rows[0].ok], ['delivery', true]);
});
test('H2. the health row is the same source in all three cases, and the count is of reports not mailed today', async () => {
  const src = readFileSync(new URL('../app/api/report-problem/route.ts', import.meta.url), 'utf8');
  assert.equal((src.match(/reportHealth\('report-problem:mail', 'delivery'/g) ?? []).length, 3, 'one health call per outcome');
  w.mailedToday = 50; w.waitingToday = 3; _resetApiHealthWriteState(); _resetApiHealthQueue(); await report({ message: MSG }); await sleep(100);
  assert.ok(w.counts.some((q) => decodeURIComponent(q).includes('mailed=eq.false')), 'the waiting count does not ask for not-mailed rows');
});
