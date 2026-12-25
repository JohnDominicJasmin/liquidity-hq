/* QA, group N (status and help). Stub tests: the exchange, the database and the browser are stood in; nothing is sent.
 *   N1  the status page and the exchange guard: an exchange whose calls time out or answer 500 is not drawn Operational; one never called is Unknown; a rejected request of our own (4xx) does not make it degraded
 *   N2  a one-click unsubscribe that could not be saved answers 503 (a mail app can see it) and the page still says so; the saved case and the resubscribe case are the controls
 *   N3  Help and FAQ give the same answer about the BUY and SELL marker, and Refund, FAQ and Help the same about the trial, in en, ko, zh and ru (the label values are compared)
 *   N4  the staff pages: a network failure frees the busy buttons and shows a sentence (team, config, user actions); a lapsed or hand-given Pro brings no revenue in the AI cost card
 * NOT unit-testable (needs a browser): that the buttons are enabled and the sentence is drawn on the staff pages (N4 runs each handler with a stub and reads what it sets), and the real exchange answers behind N1.
 * N1b names no field the fix must add: it asks that the exchange's entry differs from a healthy one after five timeouts or five 500s, and equals it after five 4xx. N4b sends the stored columns a lapsed
 * and a hand-given account would have (current_period_end in the past, or null with no processor id); a fix that reads another column needs that column added to the stub rows. */
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { register } from 'node:module';
import { NextRequest } from 'next/server';
import { appPath } from './_appPath.mts';

const SUPABASE = 'http://supabase.invalid';
process.env.NEXT_PUBLIC_APP_ENV = 'dev';
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'placeholder-anon'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'placeholder-service';
delete process.env.ADMIN_EMAILS; delete process.env.OPS_SECOND_FACTOR_OFF;
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){};export function captureMessage(){}', shortCircuit: true };
    return next(specifier, context);
  }`));

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cut = (src: string, re: RegExp): string => {
  const m = re.exec(src); assert.ok(m, `not found: ${re}`);
  let start = m!.index + m![0].length - 1;
  if (src[start] === '(') { let pd = 0; for (; start < src.length; start++) { if (src[start] === '(') pd++; else if (src[start] === ')') { pd--; if (pd === 0) break; } } }
  let i = src.indexOf('{', start), d = 0, q = '';
  for (; i < src.length; i++) {
    const c = src[i], n = src[i + 1];
    if (q) { if (c === '\\') i++; else if (c === q) q = ''; continue; }
    if (c === '/' && n === '/') { i = src.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && n === '*') { i = src.indexOf('*/', i + 2) + 1; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; continue; }
    if (c === '{') d++; else if (c === '}') { d--; if (d === 0) break; }
  }
  return src.slice(m!.index, i + 1);
};
type Call = { name: string; args: unknown[] };
function scopeOf(stubs: Record<string, unknown>, calls?: Call[]) {
  return new Proxy(stubs, {
    has: (t, k) => k in t || (typeof k === 'string' && !(k in globalThis)),
    get: (t, k) => {
      if (typeof k === 'symbol') return undefined;
      if (k in t) return t[k];
      if (/^set[A-Z]/.test(k)) return (...args: unknown[]) => { calls?.push({ name: k, args }); };
      return () => { throw new Error(`unexpected dependency ${k}`); };
    },
  });
}
const run = <R,>(code: string, scope: unknown): R => new Function('scope', `with (scope) { ${code} }`)(scope) as R;

/* ───────────── the stand-in network ───────────── */
const DAY = 86_400_000;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const world = { bybit: 'ok' as 'ok' | '400' | '500' | 'timeout', optoutFails: false, subs: [] as Record<string, unknown>[], calls: [] as Record<string, unknown>[] };
const realFetch = globalThis.fetch;
const ADMIN = '77777777-7777-4777-8777-777777777777';
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.host === 'api.bybit.com') {
    if (world.bybit === 'timeout') throw new DOMException('The operation timed out.', 'TimeoutError');
    if (world.bybit === '400') return json(400, { retCode: 10001, retMsg: 'bad request' });
    if (world.bybit === '500') return json(500, { retCode: 10016, retMsg: 'server error' });
    return json(200, { retCode: 0, result: {} });
  }
  if (url.origin !== SUPABASE) throw new Error(`stray request ${req.url}`);
  if (url.pathname === '/auth/v1/user') return json(200, { id: ADMIN, email: 'qa-admin@example.test', email_confirmed_at: '2026-01-01T00:00:00Z', aud: 'authenticated', role: 'authenticated' });
  if (url.pathname.startsWith('/auth/v1/admin/users/')) { const id = url.pathname.split('/').pop()!; return json(200, { id, email: `${id.slice(0, 4)}@example.test`, aud: 'authenticated' }); }
  const table = url.pathname.replace('/rest/v1/', '');
  if (table.endsWith('email_optouts')) return world.optoutFails ? json(500, { message: 'down' }) : new Response(null, { status: 201 });
  if (table === 'rpc/lhq_ai_spend_all_since') return json(200, [{ cost: '1', null_search: 0, null_other: 0 }]);
  if (table.endsWith('admin_users')) { const rows = [{ role: 'owner', active: true }]; return json(200, (req.headers.get('accept') ?? '').includes('vnd.pgrst.object') ? rows[0] : rows); }
  const offset = Number(url.searchParams.get('offset') ?? 0), limit = Number(url.searchParams.get('limit') ?? 1000);
  if (table.endsWith('user_subscriptions')) return json(200, world.subs.slice(offset, offset + Math.min(limit, 1000)));
  if (table.endsWith('ai_call_log')) return json(200, world.calls.slice(offset, offset + Math.min(limit, 1000)));
  return json(200, []);
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });
beforeEach(() => { world.bybit = 'ok'; world.optoutFails = false; world.subs = []; world.calls = []; });

/* ───────────── N1 ───────────── */
test('N1a. the status page draws an exchange that was never called as Unknown, and a degraded one as degraded', () => {
  const src = read(appPath('app/status/page.tsx'));
  const exchangeState = run<(raw: unknown) => string>(`${strip(cut(src, /function exchangeState\(raw: unknown\): State \{/))}\nreturn exchangeState;`, scopeOf({}));
  assert.equal(exchangeState({ degraded: false, attempted: true }), 'operational', 'CONTROL: an exchange that was called and is fine');
  assert.equal(exchangeState({ degraded: true, attempted: true }), 'degraded', 'CONTROL: an open breaker');
  assert.equal(exchangeState({ degraded: false, attempted: false }), 'unknown', 'an exchange nobody has called is drawn Operational');
});

const guard = await import('../lib/exchangeGuard.ts');
async function entryAfter(mode: 'ok' | '400' | '500' | 'timeout', times = 5) {
  guard._resetExchangeGuard();
  world.bybit = mode;
  for (let i = 0; i < times; i += 1) await guard.exchangeFetch('https://api.bybit.com/v5/market/time').catch(() => {});
  return JSON.stringify(guard.exchangeDegraded().bybit);
}
test('N1b. five timeouts or five 500s make the exchange differ from a healthy one; five 4xx do not', async () => {
  try {
    const healthy = await entryAfter('ok');
    assert.equal(JSON.parse(healthy).attempted, true, 'CONTROL: a healthy exchange that was called');
    assert.equal(await entryAfter('400'), healthy, 'five rejected requests of our own (400) change the exchange\'s state');
    const wrong: string[] = [];
    if ((await entryAfter('500')) === healthy) wrong.push('five answers of 500 leave the exchange looking healthy');
    if ((await entryAfter('timeout')) === healthy) wrong.push('five timeouts leave the exchange looking healthy');
    assert.deepEqual(wrong, []);
  } finally { guard._resetExchangeGuard(); }
});

/* ───────────── N2 ───────────── */
const unsub = await import('../app/api/email/unsubscribe/route.ts') as unknown as { POST: (r: Request) => Promise<Response> };
const FP = 'ab'.repeat(32);
const post = (q: string) => unsub.POST(new NextRequest(`http://localhost/api/email/unsubscribe?f=${FP}${q}`, { method: 'POST', headers: { 'x-forwarded-for': `10.0.0.${Math.floor(Math.random() * 200) + 1}` } }) as never);
test('N2a. CONTROL: a saved unsubscribe answers 200 and says so', async () => {
  const r = await post(''); assert.equal(r.status, 200); assert.match(await r.text(), /You are unsubscribed/);
});
test('N2b. an unsubscribe that could not be saved answers 503 and the page says so', async () => {
  world.optoutFails = true;
  const r = await post('');
  const html = await r.text();
  assert.match(html, /We could not save that/, 'CONTROL: the page says it was not saved');
  assert.equal(r.status, 503, `a mail app's one-click request is told ${r.status}: it cannot tell the choice was not saved`);
});
test('N2c. a resubscribe that could not be saved answers 503 too', async () => {
  world.optoutFails = true;
  const r = await post('&resubscribe=1');
  assert.equal(r.status, 503);
});

/* ───────────── N3 ───────────── */
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const rows = new Map<string, string>();
for (const f of readdirSync(new URL('../supabase/migrations/', import.meta.url)).sort()) {
  if (!f.endsWith('.sql')) continue;
  const sql = read(`supabase/migrations/${f}`); const dev = sql.search(/insert into lhq_dev_labels/i); const prod = dev > 0 ? sql.slice(0, dev) : sql;
  for (const m of prod.matchAll(/\('([A-Z0-9_]+)','([a-z]{2})','((?:[^']|'')*)'\)/g)) rows.set(`${m[1]}/${m[2]}`, m[3].replace(/''/g, "'"));
}
const value = (key: string, loc: string) => (loc === 'en' ? EN[key] : rows.get(`${key}/${loc}`)) ?? '';
/** The terms that carry meaning in every language: product and indicator names, tickers, and numbers. */
const terms = (s: string) => new Set((s.replace(/\{\w+\}/g, '').match(/[A-Za-z][A-Za-z0-9]*[A-Z0-9][A-Za-z0-9]*|Arena|Telegram|\d+(?:\/\d+)?/g) ?? []));
const LOCALES = ['en', 'ko', 'zh', 'ru'];
test('N3a. Help and FAQ give the same answer about the BUY and SELL marker, in four languages', () => {
  const usedFaq = /aKey: '(FAQ_Q_BUYSELL_SIGNAL_A\d*)'/.exec(read(appPath('app/faq/page.tsx')))?.[1], usedHelp = /qKey: 'HELP_Q_READ_MARKER_Q',\s*aKey: '(\w+)'/.exec(read(appPath('app/help/page.tsx')))?.[1];
  assert.ok(usedFaq && usedHelp, `CONTROL: the keys the pages use were not found (${usedFaq}, ${usedHelp})`);
  const wrong: string[] = [];
  for (const loc of LOCALES) {
    const faq = value(usedFaq!, loc), help = value(usedHelp!, loc);
    if (!faq || !help) { wrong.push(`${loc}: a text is missing (${usedFaq}: ${faq ? 'yes' : 'no'}, ${usedHelp}: ${help ? 'yes' : 'no'})`); continue; }
    const a = terms(faq), b = terms(help);
    const onlyFaq = [...a].filter((x) => !b.has(x)), onlyHelp = [...b].filter((x) => !a.has(x));
    if (onlyFaq.length || onlyHelp.length) wrong.push(`${loc}: the FAQ names [${onlyFaq.join(', ')}] that Help does not, Help names [${onlyHelp.join(', ')}] that the FAQ does not`);
  }
  assert.deepEqual(wrong, []);
});
const FREE_PLAN: Record<string, RegExp> = { en: /Free plan/, ko: /무료 플랜|Free 플랜/, zh: /免费版|Free 方案/, ru: /бесплатн|Free/ };
const NO_CARD: Record<string, RegExp> = { en: /no card/i, ko: /카드 없이/, zh: /无需.{0,6}卡/, ru: /без привязки карты/ };
const ONE_PER_PERSON: Record<string, RegExp> = { en: /one trial per person/i, ko: /한 사람당 한 번/, zh: /每人仅限一次/, ru: /один на человека/i };
const NO_DISPOSABLE: Record<string, RegExp> = { en: /disposable email/i, ko: /일회용 이메일/, zh: /一次性邮箱/, ru: /одноразов/i };
test('N3b. Refund, FAQ and Help say the same about the trial in four languages: 14 days, no card, one trial per person, none for disposable email addresses, and where the account goes after', () => {
  const keys = ['FAQ_Q_FREE_TRIAL_A2', 'HELP_Q_TRIAL_A2', 'REFUND_SECTION_FREE_TRIAL_BODY'];
  const used = [/aKey: '(FAQ_Q_FREE_TRIAL_A\d*)'/.exec(read(appPath('app/faq/page.tsx')))?.[1], /qKey: 'HELP_Q_TRIAL_Q',\s*aKey: '(\w+)'/.exec(read(appPath('app/help/page.tsx')))?.[1], /bodyKey: '(REFUND_SECTION_FREE_TRIAL_BODY)'/.exec(read(appPath('app/refund/page.tsx')))?.[1]];
  assert.deepEqual(used, keys, 'CONTROL: the pages use other keys than the ones compared here');
  const wrong: string[] = [];
  for (const loc of LOCALES) {
    const facts = keys.map((k) => { const v = value(k, loc); return { k, v, days: /14/.test(v), card: NO_CARD[loc].test(v), free: FREE_PLAN[loc].test(v) }; });
    for (const f of facts) { if (!f.v) wrong.push(`${loc} ${f.k}: no text`); else { if (!f.days) wrong.push(`${loc} ${f.k}: does not say 14 days`); if (!f.card) wrong.push(`${loc} ${f.k}: does not say no card`); if (!f.free) wrong.push(`${loc} ${f.k}: does not name the Free plan`); if (!ONE_PER_PERSON[loc].test(f.v)) wrong.push(`${loc} ${f.k}: does not say one trial per person`); if (!NO_DISPOSABLE[loc].test(f.v)) wrong.push(`${loc} ${f.k}: does not say none for disposable email addresses`); } }
    const nums = facts.map((f) => [...new Set(f.v.replace(/\{\w+\}/g, '').match(/\d+/g) ?? [])].sort().join(','));
    if (new Set(nums).size > 1) wrong.push(`${loc}: the numbers differ between the three texts (${nums.join(' | ')})`);
  }
  assert.deepEqual(wrong, []);
});

/* ───────────── N4 ───────────── */
const networkDown = async () => { throw new TypeError('fetch failed'); };
async function failing(file: string, header: RegExp, args: unknown[], extra: Record<string, unknown> = {}) {
  const src = read(appPath(file));
  const calls: Call[] = [];
  const fn = run<(...a: unknown[]) => Promise<void>>(`${strip(cut(src, header))}\nreturn ${/function (\w+)/.exec(header.source.replace(/\\/g, ''))![1]};`,
    scopeOf({ adminFetch: networkDown, t: (k: string) => k, params: { id: 'u1' }, ...extra }, calls));
  await fn(...args).catch(() => {});
  const busy = calls.filter((c) => c.name === 'setBusy');
  const stuck = busy.length > 0 && !!busy[busy.length - 1].args[0];
  const sentence = calls.some((c) => c.name !== 'setBusy' && c.args.some((a) => typeof a === 'string' && a.trim().length > 0));
  return { stuck, sentence };
}
test('N4a. after a network failure the staff pages free their buttons and show a sentence', async () => {
  const cases: [string, string, RegExp, unknown[]][] = [
    ['team add', 'app/ops/team/page.tsx', /async function addStaff\(e: React\.FormEvent\) \{/, [{ preventDefault() {} }]],
    ['team change', 'app/ops/team/page.tsx', /async function patch\(id: string, body: Record<string, unknown>\) \{/, ['u1', {}]],
    ['team remove', 'app/ops/team/page.tsx', /async function remove\(id: string, email: string\) \{/, ['u1', 'a@b.c']],
    ['config save', 'app/ops/config/page.tsx', /async function save\(key: 'maintenance_mode' \| 'announcement_banner' \| 'feature_flags', value: unknown\) \{/, ['maintenance_mode', true]],
    ['user action', 'app/ops/users/[id]/page.tsx', /async function doAction\(action: UserAction, reason\?: string, extra\?: Record<string, unknown>\) \{/, ['ban']],
  ];
  const wrong: string[] = [];
  for (const [name, file, re, args] of cases) { const r = await failing(file, re, args); if (r.stuck) wrong.push(`${name}: the buttons stay disabled`); if (!r.sentence) wrong.push(`${name}: no sentence is set`); }
  assert.deepEqual(wrong, []);
});

const U_PAID = '11111111-1111-4111-8111-111111111111', U_LAPSED = '22222222-2222-4222-8222-222222222222', U_GIVEN = '33333333-3333-4333-8333-333333333333', U_FREE = '44444444-4444-4444-8444-444444444444';
const ago = (ms: number) => new Date(Date.now() - ms).toISOString(), ahead = (ms: number) => new Date(Date.now() + ms).toISOString();
const ops = await import('../app/api/ops/ai-cost/route.ts') as { GET: (r: Request) => Promise<Response> };
const part = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = `${part({ alg: 'ES256' })}.${part({ sub: ADMIN, aal: 'aal2' })}.sig`;
test('N4b. a paying Pro brings revenue in the AI cost card; a lapsed or hand-given Pro brings none', async () => {
  const none = { whop_membership_id: null, boomfi_subscription_id: null, payment_processor: null };
  world.subs = [
    { user_id: U_PAID, role: 'pro', plan: 'monthly', current_period_end: ahead(20 * DAY), whop_membership_id: 'mem_1' },
    { user_id: U_LAPSED, role: 'pro', plan: 'monthly', current_period_end: ago(10 * DAY), whop_membership_id: 'mem_2' },
    { user_id: U_GIVEN, role: 'pro', plan: null, current_period_end: null, granted_by: 'admin', ...none },
    { user_id: U_FREE, role: 'free', plan: null, current_period_end: null, ...none },
  ];
  world.calls = [U_PAID, U_LAPSED, U_GIVEN, U_FREE].map((u, i) => ({ id: i + 1, user_id: u, call_type: 'quick', cost_usd: 0.5, created_at: ago(DAY / 2) }));
  const r = await ops.GET(new Request('http://localhost/api/ops/ai-cost', { headers: { Authorization: `Bearer ${token}` } }));
  assert.equal(r.status, 200);
  const body = await r.json() as { topSpenders: { userId: string; revenueMonthly: number }[] };
  const rev = Object.fromEntries(body.topSpenders.map((s) => [s.userId, s.revenueMonthly]));
  assert.equal(rev[U_PAID], 49, 'CONTROL: a paying monthly account');
  assert.equal(rev[U_FREE], 0, 'CONTROL: a free account');
  const wrong: string[] = [];
  if (rev[U_LAPSED] !== 0) wrong.push(`a lapsed Pro (period ended 10 days ago) brings $${rev[U_LAPSED]} a month`);
  if (rev[U_GIVEN] !== 0) wrong.push(`a hand-given Pro (no end date, no processor) brings $${rev[U_GIVEN]} a month`);
  assert.deepEqual(wrong, []);
});
