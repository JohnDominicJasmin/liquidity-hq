/* QA: PR #2872 (owner item #120), the data freshness watch. The REAL lib/dataFreshness.ts runs against a stand-in database that applies the order and the key filter
 * it is sent; the clock is moved by hand. The two shell steps of .github/workflows/data-freshness.yml are cut out of the file and run with curl, sleep and gh replaced.
 * WHAT IT CANNOT PROVE: that GitHub runs the schedule (it does so from main only), or that production's tables are being written. */
import test, { after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SUPABASE = 'http://supabase.invalid';
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE; process.env.SUPABASE_SERVICE_ROLE_KEY = 'qa_fixture_service_role_key_not_real'; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'qa_fixture_anon_key_not_real';

const T0 = Date.parse('2026-12-07T12:00:00Z');
const ago = (s: number) => new Date(T0 - s * 1000).toISOString();
type Row = Record<string, string | null>;
let tables: Record<string, Row[] | 'error' | 'hang'> = {};
let reads: string[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.origin !== SUPABASE || req.method !== 'GET') throw new Error(`stray request ${req.method} ${req.url}`);
  const table = url.pathname.split('/').pop()!.replace(/^lhq_(dev_)?/, '');
  reads.push(table);
  const found = tables[table];
  if (found === 'hang') return new Promise<Response>((_, reject) => { (init?.signal ?? req.signal).addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))); });
  if (found === 'error' || found === undefined) return new Response('{"message":"boom"}', { status: 500, headers: { 'content-type': 'application/json' } });
  let rows = [...found];
  const skip = url.searchParams.get('key');
  if (skip?.startsWith('neq.')) rows = rows.filter((r) => r.key !== skip.slice(4));
  const only = url.searchParams.get('source');   /* #3158: the news age reads the api_health row of one source */
  if (only?.startsWith('eq.')) rows = rows.filter((r) => r.source === only.slice(3));
  const [column, direction] = (url.searchParams.get('order') ?? '').split('.');
  if (column) rows.sort((a, b) => String(a[column]).localeCompare(String(b[column])) * (direction === 'desc' ? -1 : 1));
  return new Response(JSON.stringify(rows.slice(0, Number(url.searchParams.get('limit') ?? rows.length))), { status: 200, headers: { 'content-type': 'application/json' } });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });

let copy = 0;
const fresh = async () => ((await import(`../lib/dataFreshness.ts?qa=${++copy}`)) as typeof import('../lib/dataFreshness.ts')).dataAges;
const good = (): typeof tables => ({
  news: [{ created_at: ago(900) }, { created_at: ago(100) }, { created_at: ago(5000) }],
  econ_snapshot: [{ key: 'calendar', updated_at: ago(200) }],
  market_snapshot: [{ key: 'ath', updated_at: ago(1) }, { key: 'tickers', updated_at: ago(300) }, { key: 'funding', updated_at: ago(4000) }],
});
const clock = () => { mock.timers.reset(); mock.timers.enable({ apis: ['Date'], now: T0 }); reads = []; };
after(() => mock.timers.reset());

test('ages are whole seconds since the newest row of each, and the ath row does not count for the market', async () => {
  clock(); tables = good();
  assert.deepEqual(await (await fresh())(), { news_s: 100, econ_s: 200, market_s: 300 });
});

test('one set of reads a minute whoever calls, ages still count up, and a new row shows after the minute', async () => {
  clock(); tables = good(); const dataAges = await fresh();
  const five = await Promise.all([1, 2, 3, 4, 5].map(() => dataAges()));
  /* RE-ANCHORED for #3158 (hunt H1): one set is now FOUR reads (the news age also reads the api_health row of news:store, then falls back to the newest story). The point is unchanged: one set a minute, not one per caller. */
  assert.equal(reads.length, 4, `five calls at once made ${reads.length} reads`);
  assert.equal(five[4].news_s, 100);
  mock.timers.tick(30_000);
  assert.deepEqual(await dataAges(), { news_s: 130, econ_s: 230, market_s: 330 });
  assert.equal(reads.length, 4, 'a call inside the minute read again');
  tables = { ...good(), news: [{ created_at: new Date(T0 + 40_000).toISOString() }] };
  mock.timers.tick(31_000);
  assert.deepEqual(await dataAges(), { news_s: 21, econ_s: 261, market_s: 361 });
  assert.equal(reads.length, 8);
});

test('#3158 H1: the news age is the last successful run (api_health news:store), not the newest insert; another source does not count; with no row the newest story stands in', async () => {
  clock(); tables = { ...good(), api_health: [{ source: 'news:store', last_ok_at: ago(30) }, { source: 'news:other', last_ok_at: ago(5) }] };
  assert.deepEqual(await (await fresh())(), { news_s: 30, econ_s: 200, market_s: 300 }, 'a run 30 s ago with nothing new inserted must read as 30 s, not as 100 s');
  clock(); tables = { ...good(), api_health: [{ source: 'news:other', last_ok_at: ago(5) }] };
  assert.deepEqual(await (await fresh())(), { news_s: 100, econ_s: 200, market_s: 300 }, 'another source must not stand in for the news store');
  clock(); tables = good();
  assert.deepEqual(await (await fresh())(), { news_s: 100, econ_s: 200, market_s: 300 }, 'with no health row the newest story stands in');
});

for (const [name, broken] of [['a failed read', 'error'], ['an empty table', []], ['a row with no time', [{ created_at: null, updated_at: null }]]] as const) {
  test(`${name} is null, never 0, and the other two are still reported`, async () => {
    clock(); tables = { ...good(), news: broken === 'error' ? 'error' : [...broken] };
    assert.deepEqual(await (await fresh())(), { news_s: null, econ_s: 200, market_s: 300 });
    tables = { ...good(), econ_snapshot: broken === 'error' ? 'error' : [...broken], market_snapshot: broken === 'error' ? 'error' : [...broken] };
    assert.deepEqual(await (await fresh())(), { news_s: 100, econ_s: null, market_s: null });
  });
}

test('a read that never answers is given up on and reads null', async () => {
  mock.timers.reset(); reads = []; tables = { ...good(), news: 'hang' };
  const began = performance.now();
  const ages = await (await fresh())();
  assert.equal(ages.news_s, null);
  assert.ok(performance.now() - began < 6000, 'it waited longer than the 3 second limit allows');
});

test('/api/health carries data_age, and stale or unreadable data never changes ok or the status', async () => {
  clock();
  tables = { ...good(), news: 'error', econ_snapshot: [{ key: 'calendar', updated_at: ago(900_000) }], labels: [{ created_at: ago(1) }] };
  /* every other table the health check itself reads answers one row */
  const inner = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (!/(news|econ_snapshot|market_snapshot)$/.test(url.pathname)) return new Response('[{"id":1}]', { status: 200, headers: { 'content-type': 'application/json', 'content-range': '0-0/1' } });
    return inner(input, init);
  }) as typeof fetch;
  try {
    const { GET } = (await import('../app/api/health/route.ts')) as typeof import('../app/api/health/route.ts');
    const res = await GET(new Request('http://localhost/api/health'));
    const body = (await res.json()) as { ok: boolean; data_age: Record<string, unknown> };
    assert.equal(res.status, 200); assert.equal(body.ok, true);
    /* RE-ANCHORED for #3390 and #3420: data_age carries alarm_s, alert_s and signals_s too; this stand-in has no api_health table, so it is unreadable, which is null (the alarm's own values are pinned in usageAlarmRecord3390.test.mts). */
    /* #3558 jobs-watched: data_age also carries one key per HEARTBEAT job of lib/scheduledJobs.json (the age of its last OK run), null while unreadable. The eight names are pinned too, so dropping one from the list is seen here. RE-ANCHORED for the Hyperliquid sweep's heartbeat (job hl-sweep, hl_sweep_s: the age of the last good sweep, written by lib/hlSweep.ts): it is the eighth key. */
    const heartbeatKeys = (JSON.parse(readFileSync(new URL('../lib/scheduledJobs.json', import.meta.url), 'utf8')).jobs as Array<{ heartbeat?: string; ageKey: string | null }>).filter((j) => j.heartbeat && j.ageKey).map((j) => j.ageKey as string);
    assert.deepEqual([...heartbeatKeys].sort(), ['hl_sweep_s', 'jobwatch_s', 'macro_s', 'outcomes_s', 'refunds_s', 'reminder_s', 'spend_s', 'strategy_log_s'], 'the heartbeat jobs of the list changed');
    assert.deepEqual(body.data_age, { news_s: null, econ_s: 900_000, market_s: 300, alarm_s: null, alert_s: null, signals_s: null, ...Object.fromEntries(heartbeatKeys.map((k) => [k, null])) });
  } finally { globalThis.fetch = inner; }
});

/* ── the workflow ───────────────────────────────────────────────────────────────────────────── */
const yml = readFileSync(new URL('../.github/workflows/data-freshness.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const script = (step: string) => {
  const from = yml.indexOf(`- name: ${step}`); assert.ok(from >= 0, `no step called ${step}`);
  const run = yml.indexOf('        run: |\n', from); const rest = yml.slice(run + '        run: |\n'.length).split('\n');
  const end = rest.findIndex((l) => l.trim() !== '' && !l.startsWith('          '));
  return rest.slice(0, end < 0 ? rest.length : end).map((l) => l.slice(10)).join('\n');
};
const dir = mkdtempSync(join(tmpdir(), 'qa-fresh-')).replace(/\\/g, '/');
const hasJq = spawnSync('bash', ['-c', 'command -v jq']).status === 0;
/* A laptop without jq gets a stand-in for the two shapes the step uses. CI has jq and must use it. */
const jqStandIn = `jq() { node -e 'const fs=require("fs");const [flag,expr,file]=process.argv.slice(1);let d;try{d=JSON.parse(fs.readFileSync(file,"utf8"))}catch{process.exit(2)}const v=expr.replace(" // empty","").slice(1).split(".").reduce((o,k)=>o==null?o:o[k],d);if(flag==="-e")process.exit(v==null||v===false?1:0);if(v!=null&&v!==false)console.log(v)' -- "$1" "$2" "$(cygpath -m "$3" 2>/dev/null || echo "$3")"; }`;
const sh = (body: string, env: Record<string, string>, cwd?: string) => execFileSync('bash', ['-c', body], { env: { ...process.env, ...env }, encoding: 'utf8', cwd });
const REAL_LIST = readFileSync(new URL('../lib/scheduledJobs.json', import.meta.url), 'utf8');
/* The step reads the job list with jq PROGRAMS (select, length, --arg, has): the laptop stand-in below knows two shapes only, so these steps run with the real jq, which CI has (the test above fails there without it). */
const NEEDS_JQ = { skip: hasJq ? false : 'needs the real jq (the step reads lib/scheduledJobs.json with jq programs the stand-in cannot run): it runs on CI' };

test('CI has jq, so the workflow steps are tried with the real one there', () => { if (process.env.CI) assert.ok(hasJq, 'jq is missing on the runner'); });

/** list: the real job list (default), a text to put in its place, or null for NO file at all (the checkout did not bring it). */
function probe(answer: string | null, list: string | null = REAL_LIST): { state: string; what: string; ages: string } {
  writeFileSync(`${dir}/answer.json`, answer ?? '');
  mkdirSync(`${dir}/lib`, { recursive: true }); rmSync(`${dir}/lib/scheduledJobs.json`, { force: true }); if (list !== null) writeFileSync(`${dir}/lib/scheduledJobs.json`, list);
  writeFileSync(`${dir}/out`, '');
  const stubs = `sleep() { :; }\ncurl() { local o; while [ $# -gt 0 ]; do [ "$1" = "-o" ] && o="$2"; shift; done; ${answer === null ? 'rm -f "$o"; return 28' : `cp "${dir}/answer.json" "$o"`}; }\n${hasJq ? '' : jqStandIn}\n`;
  sh(stubs + script('Probe and classify').replace(/\/tmp\//g, `${dir}/`), { GITHUB_OUTPUT: `${dir}/out`, URL: 'http://health.invalid' }, dir);
  const out = Object.fromEntries(readFileSync(`${dir}/out`, 'utf8').trim().split('\n').map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
  return { state: out.state, what: out.what, ages: out.ages };
}
const answer = (news: number | null, econ: number | null) => JSON.stringify({ ok: true, data_age: { news_s: news, econ_s: econ, market_s: 5 } });

const verdict = (p: { state: string; what: string }) => ({ state: p.state, what: p.what });
test('the probe: fresh is OK, old is STALE past two and three hours, anything unreadable is UNKNOWN', NEEDS_JQ, () => {
  assert.deepEqual(verdict(probe(answer(0, 0))), { state: 'OK', what: '' });
  assert.deepEqual(verdict(probe(answer(7200, 10800))), { state: 'OK', what: '' });
  assert.deepEqual(verdict(probe(answer(7201, 100))), { state: 'STALE', what: 'news' });
  assert.deepEqual(verdict(probe(answer(100, 10801))), { state: 'STALE', what: 'calendar' });
  assert.deepEqual(verdict(probe(answer(null, 100))), { state: 'UNKNOWN', what: 'news' });
  assert.deepEqual(verdict(probe(answer(100, null))), { state: 'UNKNOWN', what: 'calendar' });
  assert.equal(probe('{"ok":true}').state, 'UNKNOWN');
  assert.equal(probe('<html>502</html>').state, 'UNKNOWN');
  assert.equal(probe(null).state, 'UNKNOWN');
});

/* ── the job loop, task 3 of jobs-watched (PM 2026-12-24): every case runs the REAL step with the real jq on a stood-in health answer; nothing is read from production and no issue is touched (no gh in this step) ── */
const JOBS = (JSON.parse(REAL_LIST).jobs as Array<{ label: string; ageKey: string | null; staleAfterS: number | null; required?: boolean; hidden?: boolean }>).filter((j) => j.ageKey);
/* undefined in `over` = the key is left out of the answer */
const healthy = (over: Record<string, number | null | undefined> = {}) => {
  const age: Record<string, number | null> = {};
  for (const j of JOBS) { const k = j.ageKey as string; if (k in over) { if (over[k] !== undefined) age[k] = over[k] as number | null; } else age[k] = Math.min(60, j.staleAfterS ?? 60); }
  return JSON.stringify({ ok: true, data_age: age });
};
const redWith = (fn: () => unknown) => { try { fn(); } catch (e) { return String((e as { stdout?: string }).stdout ?? e); } return null; };

test('J1. a normal answer with every job fresh is OK, and every job with an age key is in the ages line, except a hidden one', NEEDS_JQ, () => {
  const p = probe(healthy());
  assert.deepEqual(verdict(p), { state: 'OK', what: '' });
  for (const j of JOBS) { if (j.hidden) assert.ok(!p.ages.includes(j.label), `the ages line shows the hidden job ${j.label}: ${p.ages}`); else assert.ok(p.ages.includes(j.label), `the ages line does not show ${j.label}: ${p.ages}`); }
  assert.ok(JOBS.some((j) => j.hidden), 'no job is hidden: the control of this test is gone');
  assert.ok(JOBS.length >= 12, `only ${JOBS.length} jobs with an age key were read from the list`);
});

test('J2. one stale job: over its limit is STALE and named, at the limit it is not, a job with no limit is shown and never alarmed', NEEDS_JQ, () => {
  for (const j of JOBS.filter((x) => x.staleAfterS !== null)) {
    assert.deepEqual(verdict(probe(healthy({ [j.ageKey as string]: (j.staleAfterS as number) + 1 }))), { state: 'STALE', what: j.label }, `${j.label} over its limit`);
    assert.deepEqual(verdict(probe(healthy({ [j.ageKey as string]: j.staleAfterS }))), { state: 'OK', what: '' }, `${j.label} at its limit`);
  }
  for (const j of JOBS.filter((x) => x.staleAfterS === null)) assert.deepEqual(verdict(probe(healthy({ [j.ageKey as string]: 99_999_999 }))), { state: 'OK', what: '' }, `${j.label} has no limit and must only be shown`);
});

test('J6. a hidden job is left out of the ages line and never alarmed; given a limit it is still judged, so it cannot go silent', NEEDS_JQ, () => {
  const tracker = JOBS.find((j) => j.hidden)!; assert.ok(tracker, 'no hidden job in the list');
  const key = tracker.ageKey as string;
  /* the real list: the tracker is absent from the ages line whether its age is fresh, huge or missing, and never alarms; every other job is shown */
  for (const age of [60, 99_999_999, null] as const) {
    const p = probe(healthy({ [key]: age }));
    assert.ok(!p.ages.includes(tracker.label), `the hidden ${tracker.label} is in the ages line (age ${age}): ${p.ages}`);
    assert.deepEqual(verdict(p), { state: 'OK', what: '' }, `the hidden ${tracker.label} alarmed at age ${age}`);
    for (const j of JOBS.filter((x) => !x.hidden)) assert.ok(p.ages.includes(j.label), `${j.label} fell out of the ages line when ${tracker.label} is hidden: ${p.ages}`);
  }
  /* a list in which the same job is hidden AND has a limit (forbidden by scheduledJobsWatched S3, but the workflow must still judge it): absent from the line, named when over its limit, quiet at the limit */
  const planted = JSON.parse(REAL_LIST) as { jobs: Array<{ id: string; staleAfterS: number | null; hidden?: boolean; label: string }> };
  planted.jobs.find((j) => j.label === tracker.label)!.staleAfterS = 3600;
  const list = JSON.stringify(planted);
  const over = probe(healthy({ [key]: 3601 }), list);
  assert.deepEqual(verdict(over), { state: 'STALE', what: tracker.label }, 'a hidden job with a limit, over it, was not judged');
  assert.ok(!over.ages.includes(tracker.label), 'a hidden job with a limit is shown in the ages line');
  assert.deepEqual(verdict(probe(healthy({ [key]: 3600 }), list)), { state: 'OK', what: '' }, 'a hidden job at its limit alarmed');
  assert.deepEqual(verdict(probe(healthy({ [key]: null }), list)), { state: 'UNKNOWN', what: tracker.label }, 'a hidden job with a limit and an unreadable age was not UNKNOWN');
});

test('J3. one null age is UNKNOWN and named; two stale and one null are all named, STALE winning', NEEDS_JQ, () => {
  for (const j of JOBS.filter((x) => x.staleAfterS !== null)) assert.deepEqual(verdict(probe(healthy({ [j.ageKey as string]: null }))), { state: 'UNKNOWN', what: j.label }, `${j.label} null`);
  const [a, b, c] = JOBS.filter((x) => x.staleAfterS !== null);
  const p = probe(healthy({ [a.ageKey as string]: (a.staleAfterS as number) + 1, [b.ageKey as string]: (b.staleAfterS as number) + 1, [c.ageKey as string]: null }));
  assert.equal(p.state, 'STALE'); for (const j of [a, b, c]) assert.ok(p.what.includes(j.label), `${j.label} missing from "${p.what}"`);
});

test('J4. a missing key: skipped when the job is not required (an older build), UNKNOWN when it is required', NEEDS_JQ, () => {
  for (const j of JOBS.filter((x) => x.staleAfterS !== null)) {
    const p = probe(healthy({ [j.ageKey as string]: undefined }));
    if (j.required) assert.deepEqual(verdict(p), { state: 'UNKNOWN', what: j.label }, `${j.label} is required: a missing key must not pass`);
    else assert.deepEqual(verdict(p), { state: 'OK', what: '' }, `${j.label} is not required: a missing key is skipped`);
  }
});

test('J5. a missing list file and a broken list file END RED: the step fails instead of passing on zero jobs', NEEDS_JQ, () => {
  const missing = redWith(() => probe(healthy(), null)); assert.ok(missing !== null, 'a missing lib/scheduledJobs.json did not fail the step');
  assert.match(missing!, /::error::lib\/scheduledJobs\.json could not be read in full/);
  for (const [name, text] of [['not JSON', '{ this is not json'], ['empty', ''], ['no jobs', '{"jobs":[]}'], ['jobs without age keys', '{"jobs":[{"id":"a","ageKey":null}]}'], ['a list that is an array', '[]']] as const) {
    const out = redWith(() => probe(healthy(), text)); assert.ok(out !== null, `a ${name} list did not fail the step`); assert.match(out!, /::error::lib\/scheduledJobs\.json could not be read in full/, name);
  }
  /* CONTROL: the same step with the real list does not fail (so the red above is the list, not the harness) */
  assert.equal(redWith(() => probe(healthy())), null);
});

function issue(state: string, open: string, was = ''): string[] {
  writeFileSync(`${dir}/gh.log`, '');
  const stubs = `gh() { echo "$1 $2 $3" >> "${dir}/gh.log"; case "$1 $2" in "issue list") echo "${open}";; "issue view") echo "${was}";; esac; }\n`;
  sh(stubs + script('Open, update or close the issue').replace(/\/tmp\//g, `${dir}/`), { STATE: state, WHAT: state === 'OK' ? '' : 'news', AGES: 'news 1 min', REPO: 'o/r', RUN_URL: 'u', GH_TOKEN: 'x' });
  return readFileSync(`${dir}/gh.log`, 'utf8').split('\n').filter((l) => /^issue (create|close|edit|comment)/.test(l)).map((l) => l.split(' ').slice(0, 2).join(' '));
}

test('the issue: one is opened, a comment only when the state changes, closed only when fresh', () => {
  assert.deepEqual(issue('STALE', ''), ['issue create']);
  assert.deepEqual(issue('UNKNOWN', ''), ['issue create']);
  assert.deepEqual(issue('STALE', '7', 'STALE: news'), ['issue edit']);
  assert.deepEqual(issue('UNKNOWN', '7', 'STALE: news'), ['issue edit', 'issue comment']);
  assert.deepEqual(issue('OK', '7'), ['issue close']);
  assert.deepEqual(issue('OK', ''), []);
});

test('the issue step never runs on a pull request or a dry run', () => {
  assert.match(yml, /name: Open, update or close the issue\n\s+if: \$\{\{ github\.event_name != 'pull_request' && github\.event\.inputs\.dry_run != 'true' \}\}/);
});
