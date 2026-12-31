/* QA (1 Jan): the hourly job's route /api/ai-refunds/retry answers the same JSON after it also runs the billing checks and the claim step (#3778, rows 298-300, the route).
 * The REAL route handler runs in-process against a stand-in network (the pattern of aiFollowupsRoutes2588.test.mts): the database address is answered by a stand-in that records each call, every other address fails the test.
 * The stand-in answers the queue claim with the claimed row (the 2588 file's stand-in answers it with nothing, so its Q2 and Q3 cells need that answer too).
 *   H1  without the cron secret nothing is read
 *   H2  an empty queue: 200 and { checked: 0, refunded: 0, failed: 0, gaveUp: 0 }, exactly those four keys
 *   H3  two queued rows: each is claimed (the attempt counted) BEFORE its refund is asked for, then removed; the answer counts them
 *   H4  refunds that do not land: rows stay, the claim is the only write, the 24th failure is counted as given up
 *   H5  with the provider key set the two billing checks read their accounts and links; with no key they read nothing; the answer is the same either way, also when those reads fail
 *   H6  wiring: the order of the steps, one 10 s deadline for the billing steps and the age-out, each billing step caught so it cannot fail the route, the answer line
 * WHAT IT CANNOT PROVE: the real database, the provider, the schedule (cron-job.org calls it hourly), the 30 s host limit. */
import test, { after, beforeEach } from 'node:test';
import { register } from 'node:module';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sentryStub = 'export const captureException = (...a) => { (globalThis.__qaSentry ??= []).push(a); }; export default { captureException };';
register('data:text/javascript,' + encodeURIComponent(
  `export async function resolve(specifier, context, next) {
     if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(sentryStub)}), shortCircuit: true };
     return next(specifier, context);
   }`));

const SUPABASE = 'http://supabase.invalid';
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'placeholder-anon'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'placeholder-service';
process.env.CRON_SECRET = 'placeholder-cron';
const OUR_KEY = 'WHOP_API_KEY';
const keyBefore = process.env[OUR_KEY];
delete process.env[OUR_KEY];
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

type QueueRow = { id: number; user_id: string; usage_column: string; reserved_on: string; attempts: number };
const net = {
  queue: [] as QueueRow[], order: [] as string[], patches: [] as Array<{ id: string; body: Record<string, unknown> }>, deleted: [] as string[],
  refundOk: true, failBilling: false, planRead: 0, stopRead: 0, stray: [] as string[],
};
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.origin !== SUPABASE) { net.stray.push(url.host); throw new Error(`stray request ${req.method} ${req.url}`); }
  const p = url.pathname;
  if (p === '/rest/v1/rpc/refund_ai_usage') { net.order.push('refund'); return net.refundOk ? json(200, 1) : json(500, { message: 'refund exploded', code: 'XX000' }); }
  if (p.endsWith('pending_refunds')) {
    const id = (url.searchParams.get('id') ?? '').replace('eq.', '');
    if (req.method === 'GET') return json(200, net.queue);
    if (req.method === 'PATCH') { net.order.push(`claim ${id}`); net.patches.push({ id, body: JSON.parse(await req.text()) }); return json(200, [{ id: Number(id) }]); }
    if (req.method === 'DELETE') { net.order.push(`delete ${id}`); net.deleted.push(id); return new Response(null, { status: 204 }); }
  }
  if (req.method === 'GET' && p.endsWith('user_subscriptions') && url.searchParams.get('role') === 'eq.pro') { net.planRead++; return net.failBilling ? json(500, { message: 'stand-in read failure', code: 'XX000' }) : json(200, []); }
  if (req.method === 'GET' && p.endsWith('whop_webhook_events') && url.search.includes('paying_membership_id')) { net.stopRead++; return net.failBilling ? json(500, { message: 'stand-in read failure', code: 'XX000' }) : json(200, []); }
  if (req.method === 'GET') return json(200, []);
  return new Response(null, { status: 204 });
}) as typeof fetch;
const standIn = globalThis.fetch;
const { _resetApiHealthQueue } = await import('../lib/apiHealth.ts');
after(() => { globalThis.fetch = realFetch; _resetApiHealthQueue(); if (keyBefore === undefined) delete process.env[OUR_KEY]; else process.env[OUR_KEY] = keyBefore; });
beforeEach(() => {
  assert.equal(globalThis.fetch, standIn, 'the fetch stand-in is not installed: this run would reach the real network');
  net.queue = []; net.order = []; net.patches = []; net.deleted = []; net.refundOk = true; net.failBilling = false; net.planRead = 0; net.stopRead = 0; net.stray = [];
  delete process.env[OUR_KEY];
  _resetApiHealthQueue();
});

const { POST } = await import('../app/api/ai-refunds/retry/route.ts');
const call = (secret?: string) => POST(new Request('http://localhost/api/ai-refunds/retry', { method: 'POST', headers: secret ? { 'x-cron-secret': secret } : {} }));
const queued = (id: number, attempts: number): QueueRow => ({ id, user_id: 'user_stand_in', usage_column: 'pine_script_count', reserved_on: '2027-01-14', attempts });
async function quiet<X>(f: () => Promise<X>): Promise<{ value: X; logs: string[] }> {
  const real = console.error; const logs: string[] = [];
  console.error = (...a: unknown[]) => { logs.push(a.join(' ')); };
  try { return { value: await f(), logs }; } finally { console.error = real; }
}
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('hourlyBillingRoute3778 H1. without the cron secret nothing is read or asked', async () => {
  net.queue = [queued(1, 0)];
  for (const secret of [undefined, 'wrong']) assert.equal((await call(secret)).status, 401);
  assert.deepEqual(net.order, []); assert.equal(net.planRead, 0); assert.equal(net.stopRead, 0);
});

test('hourlyBillingRoute3778 H2. an empty queue answers the same four counts and nothing else', async () => {
  const res = await call('placeholder-cron');
  assert.equal(res.status, 200);
  const body = await res.json() as Record<string, unknown>;
  assert.deepEqual(body, { checked: 0, refunded: 0, failed: 0, gaveUp: 0 });
  assert.deepEqual(Object.keys(body).sort(), ['checked', 'failed', 'gaveUp', 'refunded']);
  assert.deepEqual(net.stray, []);
});

test('hourlyBillingRoute3778 H3. each row is claimed before its refund is asked for, then removed; the answer counts them', async () => {
  net.queue = [queued(1, 0), queued(2, 5)];
  const res = await call('placeholder-cron');
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { checked: 2, refunded: 2, failed: 0, gaveUp: 0 });
  assert.deepEqual(net.order, ['claim 1', 'refund', 'delete 1', 'claim 2', 'refund', 'delete 2']);
  assert.deepEqual(net.patches.map((p) => [p.id, p.body.attempts]), [['1', 1], ['2', 6]]);
  assert.equal(typeof net.patches[0].body.last_attempt_at, 'string');
});

test('hourlyBillingRoute3778 H4. refunds that do not land: the rows stay, the claim is the only write, the 24th failure is counted as given up', async () => {
  net.queue = [queued(1, 0), queued(2, 23)]; net.refundOk = false;
  const { value: res, logs } = await quiet(() => call('placeholder-cron'));
  assert.deepEqual(await res.json(), { checked: 2, refunded: 0, failed: 2, gaveUp: 1 });
  assert.deepEqual(net.deleted, [], 'a refund that did not land was removed from the queue');
  assert.deepEqual(net.patches.map((p) => [p.id, p.body.attempts]), [['1', 1], ['2', 24]], 'the attempt was written more than once or not at all');
  assert.equal(logs.filter((l) => l.includes('REFUND STILL OWED')).length, 1);
});

test('hourlyBillingRoute3778 H5. with the provider key set the billing checks read their accounts and links; with no key they read nothing; the answer is the same, also when those reads fail', async () => {
  net.queue = [queued(1, 0)];
  const none = await call('placeholder-cron');
  assert.deepEqual(await none.json(), { checked: 1, refunded: 1, failed: 0, gaveUp: 0 });
  assert.equal(net.planRead, 0, 'no key: the accounts were read');
  assert.equal(net.stopRead, 0, 'no key: the owed stops were read');

  process.env[OUR_KEY] = 'key_stand_in';
  net.queue = [queued(1, 0)]; net.order = [];
  const keyed = await call('placeholder-cron');
  assert.deepEqual(await keyed.json(), { checked: 1, refunded: 1, failed: 0, gaveUp: 0 });
  assert.equal(net.planRead, 1, 'with a key the accounts past their paid end were not read');
  assert.equal(net.stopRead, 1, 'with a key the owed stops were not read');
  assert.deepEqual(net.stray, [], 'a request left for another address');

  net.queue = [queued(1, 0)]; net.failBilling = true; net.planRead = 0; net.stopRead = 0;
  const { value: failed, logs } = await quiet(() => call('placeholder-cron'));
  assert.equal(failed.status, 200, 'a failed billing read failed the route');
  assert.deepEqual(await failed.json(), { checked: 1, refunded: 1, failed: 0, gaveUp: 0 });
  assert.equal(net.planRead, 1); assert.equal(net.stopRead, 1);
  assert.ok(logs.some((l) => l.includes('[whop-renewal]')) && logs.some((l) => l.includes('[whop-stop]')), `the failed reads were not reported: ${logs.join(' | ')}`);
});

test('hourlyBillingRoute3778 H6. wiring: the steps run in order under one deadline, each billing step is caught, the answer line is unchanged', () => {
  const src = read('app/api/ai-refunds/retry/route.ts');
  const at = (s: string) => { const i = src.indexOf(s); assert.ok(i >= 0, `CONTROL: "${s}" is not in the route any more`); return i; };
  assert.ok(at('const started = Date.now();') < at('retryOwedMails(db'), 'the clock for the deadline starts after the mails');
  assert.ok(at('retryOwedMails(db') < at('checkLapsedRenewals(db, deps, new Date(), startBefore)'));
  assert.ok(at('checkLapsedRenewals(db, deps, new Date(), startBefore)') < at('retryOwedStops(db, deps, new Date(), startBefore)'));
  assert.ok(at('retryOwedStops(db, deps, new Date(), startBefore)') < at('ageOutPersonalRows(db)'));
  assert.ok(at('ageOutPersonalRows(db)') < at('return NextResponse.json({ checked: data?.length ?? 0, refunded: done, failed, gaveUp: stuck });'));
  assert.ok(src.includes('const startBefore = started + 10_000;'), 'the deadline for the billing steps moved');
  assert.ok(src.includes('if (Date.now() < startBefore) {'), 'the age-out no longer waits for the deadline');
  assert.match(src, /checkLapsedRenewals\(db, deps, new Date\(\), startBefore\)\.catch\(/, 'the renewal check is not caught');
  assert.match(src, /retryOwedStops\(db, deps, new Date\(\), startBefore\)\.catch\(/, 'the owed-stop retry is not caught');
  assert.ok(src.includes('const deps = realBillingDeps();'));
});
