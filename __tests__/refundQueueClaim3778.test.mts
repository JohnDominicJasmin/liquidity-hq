/* QA (1 Jan): the hourly queue run claims a row before it acts on it (#3778, row 317). The REAL route app/api/ai-refunds/retry runs in process against a stand-in database that APPLIES the filters the route sends
 * (attempts=eq.N, id=eq.N, the or=(...) clause, lt.24, order, limit), so two runs at the same moment can be played against each other. The clock is fixed. Every name here is a stand-in; nothing real is read or written.
 *   Q1  without the secret nothing is read or acted on (401)
 *   Q2  one run: the queue read carries attempts=lt.24, the or=(last_attempt_at.is.null,last_attempt_at.lt.<now - 30 min>) clause, order id ascending, limit 100; each row is CLAIMED (PATCH with id, attempts=eq.<count read>, the same or clause,
 *       body attempts+1 and the time) BEFORE the action is asked for, then the action, then the removal of the row
 *   Q3  an action that does not land keeps the row with the claim written (attempts+1, the time); the 24th is logged as still owed; a second run in the same half hour finds nothing; after 31 minutes the first row is read again
 *   Q4  two runs at the same moment over five rows act five times, not ten; each row once
 *   Q5  a claim answered with no row, or with an error, skips the row: no action, no removal
 *   Q6  a row whose count moved after the read (6a), or that was claimed in the last half hour after the read (6b), is not taken
 *   Q7  an action that landed whose removal failed: the row is set to 24 attempts, said in the log, and a later run does not act on it again
 *   Q8  that, and the setting to 24 failed too (an error, or no row): the log says REFUNDED BUT STILL QUEUED
 *   Q9  a row tried in the last 30 minutes (exactly 30 minutes counts as tried) is not read; older, never tried, and 24 attempts are as the filters say
 * MOVED by this row (not updated by the PR head): aiFollowupsRoutes2588 Q2 and Q3 (their PATCH stand-in answers 204 with no row, so every claim is lost and nothing is acted on; Q2 also counts no PATCH). Q2 and Q3 here stand in for them.
 * WHAT IT CANNOT PROVE: the real database's handling of the or clause and of two writers at once (the claim is only as atomic as the database makes one UPDATE ... WHERE), the real refund function, the cron schedule. */
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){};export function captureMessage(){}', shortCircuit: true };
    return next(specifier, context);
  }`));
const SUPABASE = 'http://supabase.invalid';
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'placeholder-anon'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'placeholder-service';
process.env.CRON_SECRET = 'placeholder-cron';

/* ---- the fixed clock: new Date() and Date.now() answer `clock.now`; a date built from an argument is the real one ---- */
const RealDate = Date;
const MIN = 60_000;
const NOW = RealDate.UTC(2026, 11, 31, 12, 0, 0);
const clock = { now: NOW };
globalThis.Date = new Proxy(RealDate, {
  construct: (target, args, newTarget) => Reflect.construct(target, args.length ? args : [clock.now], newTarget),
  get: (target, prop, receiver) => (prop === 'now' ? () => clock.now : Reflect.get(target, prop, receiver)),
}) as unknown as DateConstructor;
after(() => { globalThis.Date = RealDate; });
const iso = (ms: number) => new RealDate(ms).toISOString();
const orClause = (nowMs: number) => `(last_attempt_at.is.null,last_attempt_at.lt.${iso(nowMs - 30 * MIN)})`;

/* ---- the stand-in database ---- */
type Row = { id: number; user_id: string; usage_column: string; reserved_on: string; attempts: number; last_attempt_at: string | null };
type Claim = { id: string | null; attempts: string | null; or: string | null; select: string | null; body: Record<string, unknown> };
const world = {
  rows: [] as Row[],
  events: [] as string[],
  claims: [] as Claim[],
  reads: [] as { attempts: string | null; or: string | null; order: string | null; limit: string | null }[],
  actionLands: true,
  claimMode: 'normal' as 'normal' | 'none' | 'error',
  parkMode: 'ok' as 'ok' | 'error' | 'none',
  deleteFails: false,
  interfere: null as ((row: Row) => void) | null,
  barrier: 0, arrived: 0, waiters: [] as (() => void)[],
};
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
/** One filter of an or=(...) clause or a plain one, as PostgREST reads it, against a row's last_attempt_at. */
function passes(row: Row, orParam: string | null): boolean {
  if (!orParam) return true;
  return orParam.replace(/^\(|\)$/g, '').split(',').some((part) => {
    const [col, op, ...rest] = part.split('.'); const val = rest.join('.');
    if (col !== 'last_attempt_at') throw new Error(`the stand-in does not know the column ${col}`);
    const at = row.last_attempt_at;
    if (op === 'is' && val === 'null') return at === null;
    if (at === null) return false;
    const t = RealDate.parse(at), v = RealDate.parse(val);
    if (op === 'lt') return t < v; if (op === 'lte') return t <= v; if (op === 'gt') return t > v; if (op === 'gte') return t >= v;
    throw new Error(`the stand-in does not know the operator ${op}`);
  });
}
async function atBarrier() {
  if (world.barrier <= 1) return;
  world.arrived += 1;
  if (world.arrived >= world.barrier) { const ws = world.waiters; world.waiters = []; for (const release of ws) release(); return; }
  await new Promise<void>((resolve) => { world.waiters.push(resolve); });
}
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url); const q = url.searchParams;
  if (url.origin !== SUPABASE) throw new Error(`stray request ${req.method} ${req.url}`);
  const table = url.pathname.replace('/rest/v1/', '');
  if (table === 'rpc/refund_ai_usage') {
    const b = JSON.parse(await req.text()) as { p_user_id: string };
    world.events.push(`act:${b.p_user_id}`);
    return world.actionLands ? json(200, 1) : json(500, { message: 'stand-in action failure', code: 'XX000' });
  }
  if (table.endsWith('pending_refunds')) {
    if (req.method === 'GET') {
      world.reads.push({ attempts: q.get('attempts'), or: q.get('or'), order: q.get('order'), limit: q.get('limit') });
      await atBarrier();
      const lt = /^lt\.(\d+)$/.exec(q.get('attempts') ?? '');
      const picked = world.rows.filter((r) => (lt ? r.attempts < Number(lt[1]) : true) && passes(r, q.get('or'))).sort((a, b) => a.id - b.id).slice(0, Number(q.get('limit') ?? 1000));
      return json(200, picked.map((r) => ({ ...r })));
    }
    if (req.method === 'PATCH') {
      const body = JSON.parse(await req.text()) as Record<string, unknown>;
      const id = (q.get('id') ?? '').replace(/^eq\./, ''); const row = world.rows.find((r) => String(r.id) === id);
      if (q.get('attempts')) {   // the claim: it names the count it read
        world.claims.push({ id: q.get('id'), attempts: q.get('attempts'), or: q.get('or'), select: q.get('select'), body });
        world.events.push(`claim:${id}`);
        if (world.claimMode === 'error') return json(500, { message: 'stand-in claim failure' });
        if (world.claimMode === 'none') return json(200, []);
        if (row && world.interfere) { const f = world.interfere; world.interfere = null; f(row); }
        if (!row || `eq.${row.attempts}` !== q.get('attempts') || !passes(row, q.get('or'))) return json(200, []);
        row.attempts = body.attempts as number; row.last_attempt_at = body.last_attempt_at as string;
        return json(200, [{ id: row.id }]);
      }
      world.events.push(`park:${id}`);   // the setting to the last attempt, after an action that landed
      if (world.parkMode === 'error') return json(500, { message: 'stand-in park failure' });
      if (world.parkMode === 'none' || !row) return json(200, []);
      row.attempts = body.attempts as number;
      return json(200, [{ id: row.id }]);
    }
    if (req.method === 'DELETE') {
      const id = (q.get('id') ?? '').replace(/^eq\./, '');
      world.events.push(`remove:${id}`);
      if (world.deleteFails) return json(500, { message: 'stand-in delete failure' });
      world.rows = world.rows.filter((r) => String(r.id) !== id);
      return new Response(null, { status: 204 });
    }
  }
  return json(200, []);   // every other table the same run reads (the mails, the billing checks, the age-out) is empty
}) as typeof fetch;

const { POST: RETRY } = await import('../app/api/ai-refunds/retry/route.ts');
const { _resetApiHealthQueue } = await import('../lib/apiHealth.ts');
after(() => { _resetApiHealthQueue(); globalThis.fetch = realFetch; });
beforeEach(() => {
  clock.now = NOW; world.rows = []; world.events = []; world.claims = []; world.reads = []; world.actionLands = true; world.claimMode = 'normal'; world.parkMode = 'ok';
  world.deleteFails = false; world.interfere = null; world.barrier = 0; world.arrived = 0; world.waiters = []; _resetApiHealthQueue();
});

const queued = (id: number, attempts = 0, last: number | null = null): Row => ({ id, user_id: `acct_${id}`, usage_column: 'col_a', reserved_on: '2026-12-30', attempts, last_attempt_at: last === null ? null : iso(last) });
type Answer = { checked: number; refunded: number; failed: number; gaveUp: number };
const run = (secret: string | null = 'placeholder-cron') => RETRY(new Request('http://localhost/api/ai-refunds/retry', { method: 'POST', headers: secret ? { 'x-cron-secret': secret } : {} }));
const answer = async (secret?: string | null) => { const r = await run(secret); assert.equal(r.status, 200, 'CONTROL: the run answered 200'); return await r.json() as Answer; };
async function logged<T>(f: () => Promise<T>): Promise<{ value: T; errors: string[] }> {
  const errors: string[] = []; const e = console.error, l = console.log, w = console.warn;
  console.error = (...a: unknown[]) => { errors.push(a.join(' ')); }; console.log = () => {}; console.warn = () => {};
  try { return { value: await f(), errors }; } finally { console.error = e; console.log = l; console.warn = w; }
}
const events = () => world.events.filter((e) => /^(claim|act|remove|park):/.test(e));

test('refundQueueClaim3778 Q1. without the secret nothing is read or acted on', async () => {
  world.rows = [queued(1)];
  for (const secret of [null, 'wrong']) assert.equal((await run(secret)).status, 401);
  assert.deepEqual(world.reads, []); assert.deepEqual(events(), []);
});

test('refundQueueClaim3778 Q2. one run: the read and the claim carry the filters; each row is claimed, then acted on, then removed', async () => {
  world.rows = [queued(1, 0), queued(2, 5)];
  const out = await logged(() => answer());
  assert.deepEqual(out.value, { checked: 2, refunded: 2, failed: 0, gaveUp: 0 });
  assert.equal(world.reads.length, 1);
  assert.deepEqual(world.reads[0], { attempts: 'lt.24', or: orClause(NOW), order: 'id.asc', limit: '100' });
  assert.deepEqual(events(), ['claim:1', 'act:acct_1', 'remove:1', 'claim:2', 'act:acct_2', 'remove:2'], 'the order of claim, action and removal');
  assert.deepEqual(world.claims, [
    { id: 'eq.1', attempts: 'eq.0', or: orClause(NOW), select: 'id', body: { attempts: 1, last_attempt_at: iso(NOW) } },
    { id: 'eq.2', attempts: 'eq.5', or: orClause(NOW), select: 'id', body: { attempts: 6, last_attempt_at: iso(NOW) } },
  ]);
  assert.deepEqual(world.rows, [], 'a row that was acted on is still queued');
});

test('refundQueueClaim3778 Q3. an action that does not land keeps the row with the claim written; the 24th is logged; the half hour holds', async () => {
  world.rows = [queued(1, 0), queued(2, 23)]; world.actionLands = false;
  const out = await logged(() => answer());
  assert.deepEqual(out.value, { checked: 2, refunded: 0, failed: 2, gaveUp: 1 });
  assert.deepEqual(world.rows.map((r) => [r.id, r.attempts, r.last_attempt_at]), [[1, 1, iso(NOW)], [2, 24, iso(NOW)]], 'the rows after the run');
  assert.deepEqual(events().filter((e) => e.startsWith('remove')), [], 'a row whose action did not land was removed');
  assert.equal(out.errors.filter((e) => e.includes('REFUND STILL OWED')).length, 1, 'the 24th failure is reported once');
  assert.ok(out.errors.some((e) => e.includes('row=2')), 'the report names the row');
  world.events = [];
  assert.deepEqual((await logged(() => answer())).value, { checked: 0, refunded: 0, failed: 0, gaveUp: 0 }, 'a second run in the same half hour found rows');
  assert.deepEqual(events(), [], 'a second run in the same half hour acted');
  clock.now = NOW + 31 * MIN;
  assert.deepEqual((await logged(() => answer())).value, { checked: 1, refunded: 0, failed: 1, gaveUp: 0 }, 'after 31 minutes row 1 (and only row 1) is read again');
  assert.deepEqual(world.rows.map((r) => [r.id, r.attempts]), [[1, 2], [2, 24]]);
});

test('refundQueueClaim3778 Q4. two runs at the same moment over five rows act five times, not ten', async () => {
  world.rows = [1, 2, 3, 4, 5].map((i) => queued(i)); world.barrier = 2;   // both runs read the queue before either claims
  const [a, b] = (await logged(() => Promise.all([answer(), answer()]))).value;
  assert.equal(a.checked, 5, 'CONTROL: the first run read all five rows'); assert.equal(b.checked, 5, 'CONTROL: the second run read all five rows');
  const acts = world.events.filter((e) => e.startsWith('act:'));
  assert.equal(acts.length, 5, `the rows were acted on ${acts.length} times: ${JSON.stringify(acts)}`);
  assert.deepEqual([...new Set(acts)].sort(), ['act:acct_1', 'act:acct_2', 'act:acct_3', 'act:acct_4', 'act:acct_5'], 'a row was missed');
  assert.equal(a.refunded + b.refunded, 5, 'the two answers add up to five');
  assert.equal(world.claims.length, 10, 'CONTROL: both runs tried to claim every row');
  assert.deepEqual(world.rows, [], 'every row was removed once');
});

test('refundQueueClaim3778 Q5. a claim answered with no row, or with an error, skips the row', async () => {
  for (const mode of ['none', 'error'] as const) {
    world.rows = [queued(1), queued(2)]; world.events = []; world.claimMode = mode;
    const out = await logged(() => answer());
    assert.deepEqual(out.value, { checked: 2, refunded: 0, failed: 0, gaveUp: 0 }, mode);
    assert.deepEqual(events().filter((e) => e.startsWith('claim:')), ['claim:1', 'claim:2'], `CONTROL ${mode}: both claims were tried`);
    assert.deepEqual(events().filter((e) => !e.startsWith('claim:')), [], `${mode}: a row whose claim was lost was acted on or removed`);
    assert.equal(world.rows.length, 2, `${mode}: a row left the queue`);
  }
});

test('refundQueueClaim3778 Q6a. a row whose count moved after the read is not taken', async () => {
  world.rows = [queued(1, 3)];
  world.interfere = (r) => { r.attempts = 4; };   // another run counted an attempt between the read and the claim
  const out = await logged(() => answer());
  assert.deepEqual(out.value, { checked: 1, refunded: 0, failed: 0, gaveUp: 0 });
  assert.deepEqual(events(), ['claim:1'], 'the claim was taken on a count that had moved'); assert.equal(world.rows[0].attempts, 4, 'the other run\'s count was overwritten');
});

test('refundQueueClaim3778 Q6b. a row claimed in the last half hour after the read is not taken', async () => {
  world.rows = [queued(1, 3)];
  world.interfere = (r) => { r.last_attempt_at = iso(NOW - 5 * MIN); };   // another run claimed it a moment ago
  const out = await logged(() => answer());
  assert.deepEqual(out.value, { checked: 1, refunded: 0, failed: 0, gaveUp: 0 });
  assert.deepEqual(events(), ['claim:1'], 'a row tried five minutes ago was taken');
});

test('refundQueueClaim3778 Q7. an action that landed whose removal failed: the row is set to 24 attempts, said in the log, and not acted on again', async () => {
  world.rows = [queued(1, 2)]; world.deleteFails = true;
  const out = await logged(() => answer());
  assert.deepEqual(out.value, { checked: 1, refunded: 1, failed: 0, gaveUp: 0 });
  assert.deepEqual(events(), ['claim:1', 'act:acct_1', 'remove:1', 'park:1']);
  assert.equal(world.rows[0].attempts, 24, 'the row was not set to the last attempt');
  assert.ok(out.errors.some((e) => /set to 24 attempts/.test(e)), `the log does not say it: ${JSON.stringify(out.errors)}`);
  assert.ok(!out.errors.some((e) => e.includes('REFUNDED BUT STILL QUEUED')), 'the log says the row is still queued although it was set');
  world.events = []; clock.now = NOW + 31 * MIN;
  assert.deepEqual((await logged(() => answer())).value, { checked: 0, refunded: 0, failed: 0, gaveUp: 0 }, 'a later run read the row again');
  assert.deepEqual(events(), [], 'a later run acted on the row again');
});

test('refundQueueClaim3778 Q8. the same, and the setting to 24 failed too: the log says REFUNDED BUT STILL QUEUED', async () => {
  for (const mode of ['error', 'none'] as const) {
    world.rows = [queued(1, 2)]; world.events = []; world.deleteFails = true; world.parkMode = mode;
    const out = await logged(() => answer());
    assert.equal(out.value.refunded, 1, `${mode}: the action landed and is counted`);
    const line = out.errors.find((e) => e.includes('REFUNDED BUT STILL QUEUED'));
    assert.ok(line, `${mode}: no REFUNDED BUT STILL QUEUED line in ${JSON.stringify(out.errors)}`);
    assert.ok(line.includes('row 1') && line.includes('after 30 minutes'), `${mode}: the line does not name the row and the half hour: ${line}`);
    assert.ok(!out.errors.some((e) => /set to 24 attempts/.test(e)), `${mode}: the log says the row was set`);
  }
});

test('refundQueueClaim3778 Q9. a row tried in the last 30 minutes is not read; older, never tried and 24 attempts are as the filters say', async () => {
  world.rows = [
    queued(1, 1, NOW - 10 * MIN),            // tried 10 minutes ago: held
    queued(2, 1, NOW - 30 * MIN),            // exactly 30 minutes ago: still held (lt, not lte)
    queued(3, 1, NOW - 30 * MIN - 1),        // one millisecond past: free
    queued(4, 0, null),                      // never tried: free
    queued(5, 7, NOW - 31 * MIN),            // free
    queued(6, 24, null),                     // at the last attempt: never read
  ];
  const out = await logged(() => answer());
  assert.deepEqual(out.value, { checked: 3, refunded: 3, failed: 0, gaveUp: 0 });
  assert.deepEqual(world.events.filter((e) => e.startsWith('act:')), ['act:acct_3', 'act:acct_4', 'act:acct_5']);
  assert.deepEqual(world.rows.map((r) => [r.id, r.attempts]), [[1, 1], [2, 1], [6, 24]], 'the rows left in the queue');
  assert.equal(world.reads[0].or, orClause(NOW), 'the read does not carry the half-hour clause');
});
