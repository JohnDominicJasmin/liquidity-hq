/* QA: PR #2850: the dry-run switch of the unconfirmed-account clean-up; with #2851 (owner item 102) the order of the real run. The real route, lib and Supabase client run; the database
 * and auth service are stand-ins that hand back one sign-up row and one trial claim.
 *   D1 switch on ("1", "true", " yes ", anything but unset / empty / "0"): no account, row or claim is deleted; the log says what would go; the route's answer is as before
 *   D2 unset, empty and "0": the real run: the sign-up row, the account, then only the blank claim with that address
 *   D3 the account delete refused: the row is written back exactly as read, the claim is not touched */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://supabase.invalid'; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'placeholder-anon'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'placeholder-service';
const SECRET = 'qa-cron-secret-0123456789'; process.env.CRON_SECRET = SECRET;
const ID = '55555555-5555-4555-8555-555555555555';
const user = { id: ID, aud: 'authenticated', created_at: new Date(Date.now() - 3 * 86_400_000).toISOString(), app_metadata: { provider: 'email', providers: ['email'] } };
const row = { user_id: ID, role: 'free', trial_ends_at: '2026-12-01T00:00:00+00:00', updated_at: '2026-11-17T00:00:00+00:00', plan: null };
const writes: string[] = [], lines: string[] = [], queries: Record<string, string> = {};
let refuse = false, inserted: unknown = null, firesServed = false, failHistory = false;
/* #3268: the problem-reports purge is its own job; `reportsMode` makes its DELETE answer ok, 'table missing' (42P01 or PGRST205) or refused. */
let reportsMode: 'ok' | 'missing42' | 'missing55' | 'refused' = 'ok';
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
const realFetch = globalThis.fetch, real = { log: console.log, error: console.error };
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url), path = url.pathname.replace(/^\/(rest|auth)\/v1\//, '');
  if (url.origin !== 'http://supabase.invalid') throw new Error(`stray request ${req.url}`);
  if (req.method === 'DELETE') { writes.push(`delete ${path}`); queries[path] = decodeURIComponent(url.search); }
  if (path === 'admin/users') return json({ users: [user], aud: 'authenticated' });
  if (path === `admin/users/${ID}`) return req.method === 'DELETE' ? (refuse ? json({ code: 500, msg: 'refused' }, 500) : json({})) : json(user);
  if (req.method === 'HEAD') return new Response(null, { status: 200, headers: { 'content-range': '*/0' } });
  /* #3159: the history purge walks forward in day slices, oldest first: it reads the oldest row older than the cut-off, deletes one slice, reads again. The stand-in holds ONE old row the first time it is asked. */
  if (req.method === 'DELETE' && path.endsWith('problem_reports')) { if (reportsMode === 'missing42') return json({ code: '42P01', message: 'relation does not exist' }, 404); if (reportsMode === 'missing55') return json({ code: 'PGRST205', message: 'not found in the schema cache' }, 404); if (reportsMode === 'refused') return json({ code: 'XX000', message: 'boom' }, 500); return new Response(null, { status: 204, headers: { 'content-range': '*/0' } }); }
  if (req.method === 'DELETE' && path.endsWith('alert_fires') && failHistory) return json({ message: 'boom' }, 500);
  if (req.method === 'GET' && path.endsWith('alert_fires')) { if (firesServed) return json([]); firesServed = true; return json([{ fired_at: new Date(Date.now() - 400 * 86_400_000).toISOString() }]); }
  if (req.method === 'DELETE') return new Response(null, { status: 204, headers: { 'content-range': '*/0' } });
  if (req.method === 'POST') { writes.push(`insert ${path}`); inserted = await req.json(); return json([], 201); }
  if (path === 'lhq_user_subscriptions') return json([row]);
  if (path === 'lhq_trial_claims') return json([{ normalized_email: 'a@example.test' }]);
  return json([]);
}) as typeof fetch;
console.log = (...a: unknown[]) => { lines.push(a.join(' ')); }; console.error = (...a: unknown[]) => { lines.push(a.join(' ')); };
after(() => { globalThis.fetch = realFetch; Object.assign(console, real); delete process.env.UNCONFIRMED_PURGE_DRY_RUN; });

const { POST } = await import('../app/api/alert-fires/purge/route') as { POST: (r: Request) => Promise<Response> };
async function run(value: string | undefined) {
  if (value === undefined) delete process.env.UNCONFIRMED_PURGE_DRY_RUN; else process.env.UNCONFIRMED_PURGE_DRY_RUN = value;
  writes.length = 0; lines.length = 0; inserted = null; firesServed = false;
  const r = await POST(new Request('http://localhost/api/alert-fires/purge', { method: 'POST', headers: { 'x-cron-secret': SECRET } }));
  const body = await r.json() as Record<string, unknown>; return { status: r.status, body, keys: Object.keys(body).sort(), writes: [...writes], log: lines.filter((l) => l.startsWith('[unconfirmed-accounts]')) };
}
const accountWrites = (w: string[]) => w.filter((x) => !x.endsWith('alert_fires') && !x.endsWith('problem_reports'));   // RE-ANCHORED for #3268: the problem-reports purge is a separate job, pinned in D5 to D8

test('D1. switch on: counted and logged, nothing deleted', async () => {
  for (const value of ['1', 'true', ' yes ', 'false', 'off']) {
    const r = await run(value);
    assert.deepEqual([r.status, r.keys], [200, ['cutoff', 'deleted', 'retainDays']], value);
    assert.deepEqual(accountWrites(r.writes), [], `${JSON.stringify(value)}: something was written`);
    assert.deepEqual(r.log, ['[unconfirmed-accounts] dry-run would_remove=1 kept=0 removed=0'], value);
    assert.equal(r.writes.filter((x) => x.endsWith('alert_fires')).length, 1, 'the history purge still runs');
  }
});

test('D2. unset, empty and 0: the real run', async () => {
  for (const value of [undefined, '', '0', ' 0 ']) {
    const r = await run(value);
    assert.equal(r.status, 200);
    assert.deepEqual(accountWrites(r.writes), ['delete lhq_user_subscriptions', `delete admin/users/${ID}`, 'delete lhq_trial_claims'], String(value));
    assert.deepEqual(r.log, ['[unconfirmed-accounts] removed=1 failed=0'], String(value));
  }
  assert.equal(queries.lhq_user_subscriptions, `?user_id=eq.${ID}&role=eq.free`);
  assert.equal(queries.lhq_trial_claims, '?normalized_email=in.(a@example.test)&first_user_id=is.null');
});

test('D3. the account delete refused: the row goes back, the claim stays', async () => {
  refuse = true;
  const r = await run(undefined);
  assert.deepEqual(accountWrites(r.writes), ['delete lhq_user_subscriptions', `delete admin/users/${ID}`, 'insert lhq_user_subscriptions']);
  assert.deepEqual(inserted, [row]);
  assert.deepEqual(r.log, ['[unconfirmed-accounts] removed=0 failed=1']);
});

/* #3159 (hunt A1/A2): the history delete and the account purge are two independent jobs. A refused history delete makes the answer non-200 (so the scheduler's failure notice fires)
   and the unconfirmed-accounts purge STILL ran; before, a failed history delete skipped it for the day. */
test('D4. the history delete refused: the answer is not 200 and the accounts purge still ran', async () => {
  failHistory = true; refuse = false;   /* D3 left the account delete refused */
  try {
    const r = await run(undefined);
    assert.notEqual(r.status, 200, 'a failed history delete answered 200: the scheduler would read success');
    assert.deepEqual(r.log, ['[unconfirmed-accounts] removed=1 failed=0'], 'the accounts purge did not run after the history delete failed');
  } finally { failHistory = false; }
});

/* #3268: PROBLEM REPORTS ARE KEPT 90 DAYS, then deleted by this same daily job on every run (the Privacy page says so; PM: the dry-run switch does not stop it). A missing table is skipped, any other refusal fails the job. */
const reportDeletes = (w: string[]) => w.filter((x) => x.endsWith('problem_reports'));
test('D5. a real run deletes problem reports older than the same 90-day cutoff as the history, and only those', async () => {
  reportsMode = 'ok'; const r = await run(undefined); assert.equal(r.status, 200);
  assert.equal(reportDeletes(r.writes).length, 1, 'exactly one problem-reports delete'); const q = queries['lhq_problem_reports'] ?? queries['lhq_dev_problem_reports'] ?? ''; assert.ok(/^\?created_at=lt\.\d{4}-\d{2}-\d{2}T[0-9:.]+Z$/.test(q), 'the delete must be a created_at cutoff and nothing else: ' + q);
  const cutoff = String(r.body.cutoff); assert.ok(q.includes(cutoff), 'the reports cutoff is not the history cutoff: ' + q + ' vs ' + cutoff); assert.equal(r.body.retainDays, 90, 'the Privacy page says 90 days');
  assert.ok(Math.abs(Date.parse(cutoff) - (Date.now() - 90 * 86_400_000)) < 60_000, 'the cutoff is not 90 days ago');
});
test('D6. PM ruling: the 90-day report delete runs on EVERY run, dry-run included (the switch is set on production and the Privacy sentence promises 90 days); the switch stops only the account purge', async () => {
  for (const value of ['1', 'true', ' yes ', undefined, '0']) { reportsMode = 'ok'; const r = await run(value); assert.equal(r.status, 200); assert.equal(reportDeletes(r.writes).length, 1, `${JSON.stringify(value)}: the problem-reports delete did not run`); }
  const dry = await run('1'); assert.deepEqual(accountWrites(dry.writes), [], 'a dry run deleted an account');
});
test('D7. the table missing (42P01 or PGRST205) is skipped, not a failure of the job', async () => {
  for (const mode of ['missing42', 'missing55'] as const) { reportsMode = mode; const r = await run(undefined); assert.equal(r.status, 200, mode + ': the job failed because the held table is not there yet'); assert.ok(!('reportsFailed' in r.body), mode); } reportsMode = 'ok';
});
test('D8. any other refusal fails the job (502 reports_purge_failed) and the other purges still ran', async () => {
  reportsMode = 'refused'; try { const r = await run(undefined); assert.equal(r.status, 502); assert.equal(r.body.error, 'reports_purge_failed'); assert.equal(r.body.reportsFailed, true); assert.equal(r.writes.filter((x) => x.endsWith('alert_fires')).length, 1, 'the history purge did not run'); assert.deepEqual(r.log, ['[unconfirmed-accounts] removed=1 failed=0'], 'the accounts purge did not run'); } finally { reportsMode = 'ok'; }
});
