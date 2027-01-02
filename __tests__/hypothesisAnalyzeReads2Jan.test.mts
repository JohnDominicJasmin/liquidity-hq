/* fix/hypothesis-analysis-checks-its-reads (Dev 16ff12175, PM 2 Jan 2027): the AI analysis of a hypothesis no longer reads its two inputs with the errors ignored. A failed hypothesis read or a failed evidence read answers 500 BEFORE a use is reserved ("Nothing was charged"); "no row" (PGRST116) is still 404; a status the user changed while the analysis ran stays (the status is read again right before the write).
 * THE REAL ROUTE RUNS: POST from app/api/hypotheses/[id]/analyze/route.ts, with a placeholder key and a fetch stand-in that answers ONLY the database (auth user, the Pro plan row, hypothesis, evidence, and a recorder for every other request, including the reservation rpc and any call to the AI host, which is answered 500 by the stand-in and never leaves the process).
 *   H1  the evidence read fails: 500 with the "Nothing was charged" line, and NO reservation (no rpc) and NO call to the AI host
 *   H2  the hypothesis read fails with any code except PGRST116: 500, no reservation, no AI call
 *   H3  no row (PGRST116): 404, no reservation
 *   H4  CONTROL: both reads fine: the route DOES reserve (the stand-in sees the rpc), so the absence in H1-H3 means something
 *   H5  source pin: the status is read again right before the write, and a changed status is not overwritten (the write leaves status out; the answer carries the user's)
 * What it cannot prove: the status-kept behaviour end to end (it needs an AI answer; H5 pins the lines). */
import test, { after, beforeEach } from 'node:test';
import { register } from 'node:module';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NextRequest } from 'next/server';

const sentryStub = 'export const captureException = (...a) => { (globalThis.__qaSentry ??= []).push(a); }; export default { captureException };';
register('data:text/javascript,' + encodeURIComponent(
  `export async function resolve(specifier, context, next) {
     if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(sentryStub)}), shortCircuit: true };
     return next(specifier, context);
   }`));

const SUPABASE = 'http://supabase.invalid';
const ME = '88888888-8888-4888-8888-888888888888'; const HID = '99999999-9999-4999-8999-999999999999';
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const T = (n: string) => (process.env.NEXT_PUBLIC_APP_ENV === 'dev' ? 'lhq_dev_' : 'lhq_') + n;
type Mode = { hyp: 'ok' | 'fail' | 'none'; evs: 'ok' | 'fail' };
const seen = { mode: { hyp: 'ok', evs: 'ok' } as Mode, others: [] as string[] };
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url); const p = url.pathname; const obj = (req.headers.get('accept') ?? '').includes('vnd.pgrst.object');
  if (url.origin !== SUPABASE) { seen.others.push(`HOST ${req.method} ${url.origin}${p}`); return json(500, { error: 'stand-in: no real host is called from a test' }); }
  if (p === '/auth/v1/user') return (req.headers.get('authorization') ?? '').endsWith('tok_me') ? json(200, { id: ME, aud: 'authenticated', email: 'me@example.test' }) : json(401, { message: 'bad jwt' });
  if (p === `/rest/v1/${T('user_subscriptions')}`) { const row = { role: 'pro', trial_ends_at: null, current_period_end: null }; return obj ? json(200, row) : json(200, [row]); }
  if (p === `/rest/v1/${T('hypotheses')}` && req.method === 'GET') {
    if (seen.mode.hyp === 'fail') return json(500, { code: 'XX000', message: 'read failed' });
    if (seen.mode.hyp === 'none') return obj ? json(406, { code: 'PGRST116', message: 'no rows' }) : json(200, []);
    const row = { id: HID, user_id: ME, title: 't', hypothesis: 'h', acceptance_criteria: [], status: 'active', target_date: null }; return obj ? json(200, row) : json(200, [row]);
  }
  if (p === `/rest/v1/${T('hypothesis_evidence')}` && req.method === 'GET') return seen.mode.evs === 'fail' ? json(500, { code: 'XX000', message: 'read failed' }) : json(200, []);
  seen.others.push(`${req.method} ${p}`); return json(500, { code: 'XX000', message: 'stand-in: not known' });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });
const standInFetch = globalThis.fetch;
beforeEach(() => { assert.equal(globalThis.fetch, standInFetch, 'the fetch stand-in is not installed: this run measures nothing about the route (#1683)'); seen.others = []; });

process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'placeholder-anon'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'placeholder-service'; process.env.GROK_API_KEY = 'placeholder-never-sent';
const { POST } = await import('../app/api/hypotheses/[id]/analyze/route.ts');
const run = async (mode: Mode) => { seen.mode = mode; seen.others = []; const r = await POST(new NextRequest(`http://localhost/api/hypotheses/${HID}/analyze`, { method: 'POST', headers: { authorization: 'Bearer tok_me', 'content-type': 'application/json' }, body: '{}' }), { params: Promise.resolve({ id: HID }) }); const text = await r.text(); return { status: r.status, text, others: [...seen.others] }; };
const reserved = (o: string[]) => o.some((x) => /rpc\/increment_/.test(x));
const aiCalled = (o: string[]) => o.some((x) => x.startsWith('HOST'));

test('H4. CONTROL: with both reads fine the route reserves a use (the stand-in can see the reservation)', async () => {
  const r = await run({ hyp: 'ok', evs: 'ok' }); assert.ok(reserved(r.others), `no reservation was seen; the stand-in saw: ${JSON.stringify(r.others)} (status ${r.status}: ${r.text.slice(0, 160)})`);
});
test('H1. the evidence read failing answers 500 before a use is reserved and before any call to the AI host', async () => {
  const r = await run({ hyp: 'ok', evs: 'fail' }); assert.equal(r.status, 500, `status ${r.status}: ${r.text.slice(0, 200)}`); assert.match(r.text, /Nothing was charged/, 'the answer says nothing was charged');
  assert.equal(reserved(r.others), false, 'a use was reserved on a failed evidence read'); assert.equal(aiCalled(r.others), false, 'the AI host was called on a failed evidence read');
});
test('H2. the hypothesis read failing (any code but PGRST116) answers 500 before a use is reserved', async () => {
  const r = await run({ hyp: 'fail', evs: 'ok' }); assert.equal(r.status, 500, `status ${r.status}: ${r.text.slice(0, 200)}`); assert.match(r.text, /Nothing was charged/); assert.equal(reserved(r.others), false); assert.equal(aiCalled(r.others), false);
});
test('H3. no row (PGRST116) is still a 404 with no reservation', async () => {
  const r = await run({ hyp: 'none', evs: 'ok' }); assert.equal(r.status, 404, `status ${r.status}: ${r.text.slice(0, 200)}`); assert.equal(reserved(r.others), false);
});
test('H5. the status is read again right before the write and a changed status is not overwritten', () => {
  const src = readFileSync(new URL('../app/api/hypotheses/[id]/analyze/route.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.match(src, /const \{ data: latest \} = await sb\(token\)\.from\(T\.hypotheses\)\.select\('status'\)\.eq\('id', id\)\.eq\('user_id', authData\.user\.id\)\.single\(\);/, 'the status is read again');
  assert.match(src, /const statusChanged = typeof statusMeanwhile === 'string' && statusMeanwhile !== currentStatus;/); assert.match(src, /\.\.\.\(statusChanged \? \{\} : \{ status: newStatus \}\),/, 'the write leaves the status out when it changed'); assert.match(src, /status: statusNow,/, 'the answer carries the status that stands');
  assert.ok(src.indexOf("select('status')") > src.indexOf('incrementToolUsage('), 'the re-read comes after the AI answer (after the reservation), right before the write');
});
