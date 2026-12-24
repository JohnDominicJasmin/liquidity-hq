/* QA: branch tmp/jobs-watch-route (PM 2026-12-24): /api/jobs-watch, the job watch an outside scheduler calls every 5 minutes. The real route and the real lib code run over a stand-in database (no network).
 *   W1  WITHOUT THE SECRET: 401 and nothing else, no job names, also when a job is stale; a wrong secret, an empty one and a secret in the web address are all refused; nothing is read and no heartbeat is written
 *   W2  EVERY JOB WITH A LIMIT CAN TURN THE ANSWER TO 503, ONE BY ONE: all fresh = 200 (the control); then each job alone is made older than its limit, and the answer is 503 naming that job and no other
 *   W3  THE SAME FOR A JOB THAT NEVER RAN: no row at all, on a server that has been up longer than that job's own limit = 503 naming it; on a fresh server the same empty key is "not seen yet", 200
 *   W4  a job with NO limit (shown, not alarmed) never turns the answer, however old or missing; the job watch's own row is not judged by itself
 *   W5  the limit is exact: a job a little inside its limit is fine, a little over is stale
 *   W6  THE AGES CANNOT BE READ: 503 with no names (a failed read or a hung one), never 200
 *   W7  the job watch's own heartbeat: written ok when the ages were read (also when a job is stale), not ok when they could not be; nothing for a refused call
 *   W8  the shape: GET only, never cached, and the answers carry labels and nothing else (no secret, no route, no key)
 * WHAT THIS CANNOT PROVE: that cron-job.org calls it, or that its failure notification reaches the owner; the real database's rows (the stand-in answers only equals, not-equals and in-lists and REFUSES any other filter, so a new kind of read cannot be silently ignored). */
import test, { after, afterEach, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

process.env.NEXT_PUBLIC_APP_ENV = 'dev';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://stand-in.invalid';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon_stand_in_key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service_stand_in_key';
process.env.NEXT_PUBLIC_APP_URL = 'https://app.stand-in.invalid';
process.env.CRON_SECRET = 'cron_stand_in_secret';
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){};export function captureMessage(){}', shortCircuit: true };
    return next(specifier, context);
  }`));

type Job = { id: string; label: string; route: string; ageKey: string | null; staleAfterS: number | null; heartbeat?: string };
const LIST = JSON.parse(readFileSync(new URL('../lib/scheduledJobs.json', import.meta.url), 'utf8')) as { jobs: Job[] };
const JOBS = LIST.jobs;
const SELF = 'jobs-watch';
const LIMITED = JOBS.filter((j) => j.staleAfterS !== null && j.id !== SELF);
/** a limited job that already has a heartbeat: the one the controls use, so a control is red today whatever the four unjudged jobs do */
const CONTROL = LIMITED.find((j) => j.heartbeat) as Job;
const UNLIMITED = JOBS.filter((j) => j.staleAfterS === null);

/* ── the stand-in database: rows per table, answered the way PostgREST answers equals / not-equals / in-lists ── */
type Row = Record<string, unknown>;
const db = { api_health: [] as Row[], news: [] as Row[], econ_snapshot: [] as Row[], market_snapshot: [] as Row[] };
const w = { fail: false, hang: false, reads: 0, unsupported: [] as string[], rpc: [] as string[] };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  assert.equal(url.host, 'stand-in.invalid', `a request left for ${url.host}`);
  const p = url.pathname;
  if (p.includes('/rpc/')) { w.rpc.push(await req.text()); return new Response(null, { status: 204 }); }
  if (req.method !== 'GET') return new Response(null, { status: 204 });
  w.reads += 1;
  const table = (Object.keys(db) as Array<keyof typeof db>).find((k) => p.endsWith('_' + k));
  if (!table) { w.unsupported.push(`table ${p}`); return json(500, { message: 'unknown table' }); }
  if (w.hang && table === 'api_health') return new Promise<Response>(() => {});
  if (w.fail && table === 'api_health') return json(500, { message: 'down' });
  let rows = [...db[table]];
  for (const [k, v] of url.searchParams) {
    if (k === 'select' || k === 'limit' || k === 'offset' || k === 'order') continue;
    const m = /^(eq|neq|in)\.(.*)$/.exec(v);
    if (!m) { w.unsupported.push(`${k}=${v}`); return json(500, { message: 'the stand-in does not answer this filter' }); }
    const [, op, arg] = m;
    if (op === 'eq') rows = rows.filter((r) => String(r[k]) === arg);
    else if (op === 'neq') rows = rows.filter((r) => String(r[k]) !== arg);
    else { const set = arg.replace(/^\(|\)$/g, '').split(',').map((s) => s.replace(/^"|"$/g, '')); rows = rows.filter((r) => set.includes(String(r[k]))); }
  }
  const [col, dir] = (url.searchParams.get('order') ?? '').split('.');
  if (col) rows.sort((a, b) => String(a[col]).localeCompare(String(b[col])) * (dir === 'desc' ? -1 : 1));
  return json(200, rows.slice(0, Number(url.searchParams.get('limit') ?? rows.length)));
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });

const { NextRequest } = await import('next/server');
const route = await import('../app/api/jobs-watch/route.ts');
const { _resetApiHealthWriteState, _resetApiHealthQueue } = await import('../lib/apiHealth.ts');

mock.timers.enable({ apis: ['Date'], now: Date.now() });
after(() => mock.timers.reset());
const URL_OK = 'https://app.stand-in.invalid/api/jobs-watch';
const ask = (headers: Record<string, string> = { 'x-cron-secret': 'cron_stand_in_secret' }, url = URL_OK) => route.GET(new NextRequest(url, { headers }));
const at = (secondsAgo: number) => new Date(Date.now() - secondsAgo * 1000).toISOString();
const health = (source: string, secondsAgo: number): Row => ({ source, last_ok_at: at(secondsAgo), updated_at: at(secondsAgo), ok: true });
const realUptime = process.uptime.bind(process);
const upFor = (seconds: number) => mock.method(process, 'uptime', () => seconds);

/* WHAT MAKES EACH JOB'S AGE: the rows its age is read from today (lib/dataFreshness.ts). A job with a `heartbeat` in the list is aged through that api_health row as well, so a job the fix gives a heartbeat is covered without a change here. */
const ROWS_OF: Record<string, string[]> = { news: ['api_health:news:store', 'news'], econ: ['econ_snapshot'], 'usage-alarm': ['api_health:usage-alarm'], 'alert-scan': ['api_health:alert:pass'], market: ['market_snapshot'], signals: ['api_health:signals-track'] };
const sourcesOf = (j: Job) => [...(ROWS_OF[j.id] ?? []), ...(j.heartbeat ? [`api_health:${j.heartbeat}`] : [])];
/** every job fresh (10 s old), the job watch's own row too */
function fresh() {
  db.api_health = []; db.news = [{ created_at: at(10) }]; db.econ_snapshot = [{ updated_at: at(10) }]; db.market_snapshot = [{ key: 'btc', updated_at: at(10) }];
  for (const j of JOBS) for (const s of sourcesOf(j)) if (s.startsWith('api_health:') && !db.api_health.some((r) => `api_health:${r.source}` === s)) db.api_health.push(health(s.slice('api_health:'.length), 10));
  if (!db.api_health.some((r) => r.source === SELF)) db.api_health.push(health(SELF, 10));
}
/** the rows of ONE job aged (secondsAgo) or removed (null) */
function age(j: Job, secondsAgo: number | null) {
  for (const s of sourcesOf(j)) {
    if (s.startsWith('api_health:')) { const src = s.slice('api_health:'.length); db.api_health = db.api_health.filter((r) => r.source !== src); if (secondsAgo !== null) db.api_health.push(health(src, secondsAgo)); }
    else if (s === 'news') db.news = secondsAgo === null ? [] : [{ created_at: at(secondsAgo) }];
    else if (s === 'econ_snapshot') db.econ_snapshot = secondsAgo === null ? [] : [{ updated_at: at(secondsAgo) }];
    else if (s === 'market_snapshot') db.market_snapshot = secondsAgo === null ? [] : [{ key: 'btc', updated_at: at(secondsAgo) }];
  }
}
const settle = async (until: () => boolean) => { for (let i = 0; i < 30 && !until(); i++) await new Promise((r) => setTimeout(r, 100)); };
const beats = () => w.rpc.flatMap((b) => (JSON.parse(b).p_rows as Array<{ source: string; ok: boolean; detail?: string; items?: number }>)).filter((r) => r.source === SELF);
type Body = { ok?: boolean; error?: string; stale?: string[]; notSeenYet?: string[] };

beforeEach(() => {
  mock.restoreAll();
  mock.timers.tick(61_000); /* the age caches live 60 s and the health writer keeps one write per 30 s: a new minute for every test */
  _resetApiHealthWriteState(); _resetApiHealthQueue();
  w.fail = false; w.hang = false; w.reads = 0; w.unsupported = []; w.rpc = [];
  fresh(); upFor(5);
});
afterEach(() => { assert.deepEqual(w.unsupported, [], 'the stand-in refused a read it cannot answer: a new kind of filter or table, so a result above may be wrong'); });

test('W0. the stand-in and the list are sane: more than ten limited jobs, the four that were not judged are among them, and an all-fresh world answers 200 (the control every red below depends on)', async () => {
  assert.ok(LIMITED.length >= 10, `only ${LIMITED.length} limited jobs found: the list was not read`);
  for (const id of ['news', 'econ', 'usage-alarm', 'alert-scan']) assert.ok(LIMITED.some((j) => j.id === id), `${id} has no limit in the list`);
  assert.equal(UNLIMITED.length >= 2, true);
  const res = await ask(); const b = await res.json() as Body;
  assert.equal(res.status, 200, `an all-fresh world answered ${res.status}: ${JSON.stringify(b)}`);
  assert.equal(b.ok, true); assert.deepEqual(b.notSeenYet, [], 'every job has a row: none can be "not seen yet"');
  assert.ok(w.reads > 0, 'the answer read nothing');
});

test('W1. without the secret: 401 and nothing else, also when a job is stale; nothing read, no heartbeat', async () => {
  age(CONTROL, (CONTROL.staleAfterS as number) + 900);
  const names = JOBS.flatMap((j) => [j.id, j.label, j.route, j.ageKey ?? '', j.heartbeat ?? '']).filter((s) => s.length > 3);
  const tries: Array<[string, Record<string, string>, string]> = [
    ['no header', {}, URL_OK],
    ['wrong secret', { 'x-cron-secret': 'wrong' }, URL_OK],
    ['empty secret', { 'x-cron-secret': '' }, URL_OK],
    ['the secret in the web address', {}, `${URL_OK}?secret=cron_stand_in_secret&x-cron-secret=cron_stand_in_secret&cron_secret=cron_stand_in_secret`],
    ['the secret as a bearer token', { authorization: 'Bearer cron_stand_in_secret' }, URL_OK],
  ];
  for (const [what, headers, url] of tries) {
    w.reads = 0;
    const res = await ask(headers, url); const text = await res.text();
    assert.equal(res.status, 401, `${what}: answered ${res.status}`);
    assert.deepEqual(JSON.parse(text), { error: 'Unauthorized' }, `${what}: the body must be exactly the refusal`);
    for (const n of names) assert.ok(!text.includes(n), `${what}: the refusal names "${n}"`);
    assert.equal(w.reads, 0, `${what}: the database was read before the caller was known`);
  }
  await new Promise((r) => setTimeout(r, 1300)); assert.deepEqual(beats(), [], 'a refused call wrote a heartbeat');
});

for (const j of LIMITED) {
  test(`W2. ${j.id}: alone older than its limit (${j.staleAfterS} s) turns the answer to 503 and names "${j.label}" only`, async () => {
    age(j, (j.staleAfterS as number) + 900);
    const res = await ask(); const b = await res.json() as Body;
    assert.equal(res.status, 503, `${j.id} is ${(j.staleAfterS as number) + 900} s old (limit ${j.staleAfterS}) and the job watch answered ${res.status}: a stopped job nobody is told about`);
    assert.equal(b.ok, false);
    assert.deepEqual(b.stale, [j.label], `${j.id}: the stale list must be exactly this job`);
  });
}

for (const j of LIMITED) {
  test(`W3. ${j.id}: never ran, server up longer than its limit = 503 naming it; the same empty key on a fresh server is "not seen yet" and 200`, async () => {
    age(j, null);
    mock.restoreAll(); upFor((j.staleAfterS as number) + 60);
    const old = await ask(); const ob = await old.json() as Body;
    assert.equal(old.status, 503, `${j.id}: no run ever recorded on a server up ${(j.staleAfterS as number) + 60} s (limit ${j.staleAfterS}) and the answer was ${old.status}`);
    assert.deepEqual(ob.stale, [j.label]);
    mock.restoreAll(); upFor(5);
    const young = await ask(); const yb = await young.json() as Body;
    assert.equal(young.status, 200, `${j.id}: an empty key on a server up 5 s is not stale yet (the first run after a release)`);
    assert.deepEqual(yb.notSeenYet, [j.label], `${j.id}: it must be listed as not seen yet`);
  });
}

test('W4. a job with no limit never turns the answer, however old or missing; the job watch\'s own row is not judged by itself', async () => {
  for (const j of UNLIMITED) age(j, 400 * 86_400);
  age({ id: SELF, label: '', route: '', ageKey: null, staleAfterS: null, heartbeat: SELF }, 400 * 86_400);
  mock.restoreAll(); upFor(40 * 86_400);
  assert.equal((await ask()).status, 200, 'an old unlimited job (or the watch\'s own old row) turned the answer');
  for (const j of UNLIMITED) age(j, null);
  assert.equal((await ask()).status, 200, 'an unlimited job with no row at all turned the answer');
  /* positive control: the same world with one LIMITED job old is red */
  age(CONTROL, (CONTROL.staleAfterS as number) + 900);
  assert.equal((await ask()).status, 503, 'the control did not turn: the world above would not have been red anyway');
});

test('W5. the limit is exact: a little inside is fine, a little over is stale', async () => {
  const j = LIMITED.find((x) => x.heartbeat) as Job;
  age(j, (j.staleAfterS as number) - 20);
  assert.equal((await ask()).status, 200, `${j.id}: 20 s inside its limit must be fine`);
  age(j, (j.staleAfterS as number) + 20);
  const res = await ask(); assert.equal(res.status, 503, `${j.id}: 20 s over its limit must be stale`);
  assert.deepEqual((await res.json() as Body).stale, [j.label]);
});

test('W6. the ages cannot be read (a failed read, a hung one): 503 and no job names, never 200', async () => {
  age(CONTROL, (CONTROL.staleAfterS as number) + 900);
  w.fail = true;
  const res = await ask(); const text = await res.text();
  assert.equal(res.status, 503, 'a failed read must not read as "all fine"'); const b = JSON.parse(text) as Body;
  assert.equal(b.ok, false); assert.equal(b.stale, undefined, 'a failed read named jobs it never judged');
  for (const j of JOBS) assert.ok(!text.includes(j.label), `a failed read names "${j.label}"`);
  w.fail = false; w.hang = true;
  const t0 = realUptime();
  const hung = await ask();
  assert.equal(hung.status, 503, 'a read that never answers must end in 503');
  assert.ok(realUptime() - t0 < 8, 'the hung read held the answer for more than 8 s: the scheduler would time out first');
});

test('W7. its own heartbeat: ok when the ages were read (also when a job is stale), not ok when they could not be; none for a refused call', async () => {
  assert.equal((await ask()).status, 200); await settle(() => beats().length > 0);
  assert.equal(beats().at(-1)?.ok, true, 'a good run must write a good heartbeat'); assert.equal(beats().at(-1)?.source, SELF);
  mock.timers.tick(61_000); _resetApiHealthWriteState(); w.rpc = [];
  age(CONTROL, (CONTROL.staleAfterS as number) + 900);
  assert.equal((await ask()).status, 503); await settle(() => beats().length > 0);
  assert.equal(beats().at(-1)?.ok, true, 'a run that read the ages and found a stale job is still a run that worked: its heartbeat is ok');
  mock.timers.tick(61_000); _resetApiHealthWriteState(); w.rpc = []; w.fail = true;
  assert.equal((await ask()).status, 503); await settle(() => beats().length > 0);
  assert.equal(beats().at(-1)?.ok, false, 'a run that could not read the ages must write a bad heartbeat');
});

test('W8. GET only, never cached, and the answers carry labels and counts only: no secret, no route, no key', async () => {
  const methods = Object.keys(route).filter((k) => /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(k));
  assert.deepEqual(methods, ['GET'], 'the job watch must answer GET and nothing else');
  assert.equal((route as unknown as { dynamic?: string }).dynamic, 'force-dynamic', 'a cached 200 would hide a stopped job from the scheduler');
  age(CONTROL, (CONTROL.staleAfterS as number) + 900);
  for (const text of [await (await ask()).text(), (w.fail = true, await (await ask()).text())]) {
    assert.ok(!text.includes('cron_stand_in_secret'), 'the secret is in an answer');
    for (const j of JOBS) { assert.ok(!text.includes(j.route), `an answer names the route ${j.route}`); if (j.heartbeat) assert.ok(!text.includes(`"${j.heartbeat}"`), `an answer names the heartbeat source ${j.heartbeat}`); }
  }
});
