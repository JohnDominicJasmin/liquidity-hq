/* #3390: every daily usage-alarm run leaves one api_health row, and a dead alarm is visible in /api/health (data_age.alarm_s) and in the freshness watch.
 * The REAL route, lib/dataFreshness.ts and /api/health run over a stand-in database and a stand-in Supabase management API; the clock is moved by hand.
 *   A1  the route writes exactly ONE row per run, source 'usage-alarm', category 'other': no token -> ok:false 'skipped: no token'; a clean read -> ok:true 'checked N, over M'; a failed read -> ok:false 'read failed'; a 401 without the cron secret writes nothing
 *   A2  usageAlarmAge: seconds since last_ok_at of the 'usage-alarm' row ONLY (another source does not count), null (never 0) for no row / no last_ok_at / a failed read, counts up inside the one-minute cache, concurrent callers share one read
 *   A3  /api/health: data_age carries alarm_s beside the three old keys, the old three keep their values, and an unreadable alarm is null without changing ok or the status
 *   A4  /api/ops/api-health: 'usage-alarm' is stale after 26 h (not 30 min); every other source still 30 min
 *   A5  the freshness workflow: alarm_s absent -> skipped (a build that does not report it), null -> UNKNOWN usage-alarm, 93600 s -> OK, 93601 s -> STALE usage-alarm
 * WHAT IT CANNOT PROVE: that cron-job.org calls the route daily, the real Supabase management API, or the SQL function that stores the row. */
import test, { after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NextRequest } from 'next/server';

const SUPABASE = 'http://supabase.invalid';
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE; process.env.SUPABASE_SERVICE_ROLE_KEY = 'qa_fixture_service_role_key_not_real'; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'qa_fixture_anon_key_not_real';
const T0 = Date.parse('2026-12-18T12:00:00Z');
const ago = (s: number) => new Date(T0 - s * 1000).toISOString();
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const GB = 1024 ** 3;

type Row = Record<string, string | null>;
let apiHealth: Row[] | 'error' = [];
let rpcRows: Record<string, unknown>[][] = [];
let mgmt: 'clean' | 'refused' | 'usage404' | 'shape' | 'projects403' | 'projectsbody' | 'noorgs' | 'noanswer' = 'clean';
let reads = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.host === 'api.supabase.com') {
    if (mgmt === 'refused') return json(401, { message: 'no' });
    if (mgmt === 'noanswer') throw new Error('network down');
    if (url.pathname.endsWith('/organizations')) return mgmt === 'noorgs' ? json(200, []) : json(200, [{ slug: 'acme', name: 'Acme' }]);
    if (url.pathname.endsWith('/usage')) return mgmt === 'usage404' ? json(404, { message: 'SECRET-BODY' }) : mgmt === 'shape' ? json(200, { surprise: 'SECRET-BODY' }) : json(200, { usages: [{ metric: 'EGRESS', usage: 1 * GB, pricing_free_units: 5 * GB }] });
    if (url.pathname.endsWith('/projects')) return mgmt === 'projects403' ? json(403, { message: 'SECRET-BODY' }) : mgmt === 'projectsbody' ? json(200, { not: 'a list' }) : json(200, []);
    return json(404, {});
  }
  if (url.origin !== SUPABASE) return json(500, { stray: req.url });
  if (url.pathname.includes('/rpc/')) { rpcRows.push(((JSON.parse(await req.text()) as { p_rows: Record<string, unknown>[] }).p_rows)); return new Response(null, { status: 204 }); }
  const table = url.pathname.split('/').pop()!.replace(/^lhq_(dev_)?/, '');
  if (table !== 'api_health') return json(200, [{ id: 1 }]);
  reads++;
  if (apiHealth === 'error') return json(500, { message: 'boom' });
  let rows = [...apiHealth];
  const only = url.searchParams.get('source'); if (only?.startsWith('eq.')) rows = rows.filter((r) => r.source === only.slice(3));
  const [col, dir] = (url.searchParams.get('order') ?? '').split('.');
  if (col) rows.sort((a, b) => String(a[col]).localeCompare(String(b[col])) * (dir === 'desc' ? -1 : 1));
  return json(200, rows.slice(0, Number(url.searchParams.get('limit') ?? rows.length)));
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; mock.timers.reset(); });
const clock = () => { mock.timers.reset(); mock.timers.enable({ apis: ['Date'], now: T0 }); reads = 0; };
let copy = 0;
const freshAge = async () => ((await import(`../lib/dataFreshness.ts?qa=${++copy}`)) as typeof import('../lib/dataFreshness.ts')).usageAlarmAge;

test('A1 the route leaves exactly one record per run, three shapes, nothing for an unauthorised call', async () => {
  const saved = { cron: process.env.CRON_SECRET, tok: process.env.SUPABASE_MGMT_TOKEN };
  const { GET } = await import('../app/api/usage-alarm/route.ts');
  const ask = (secret?: string) => GET(new NextRequest('https://liquidity-hq.com/api/usage-alarm', { headers: secret ? { 'x-cron-secret': secret } : {} }));
  const quiet = async <T,>(f: () => Promise<T>) => { const e = console.error; console.error = () => {}; try { return await f(); } finally { console.error = e; } };
  try {
    process.env.CRON_SECRET = 'right-secret';
    delete process.env.SUPABASE_MGMT_TOKEN; rpcRows = [];
    assert.equal((await ask('wrong')).status, 401); assert.equal(rpcRows.length, 0, 'an unauthorised call must write nothing');
    await ask('right-secret');
    assert.deepEqual(rpcRows, [[{ source: 'usage-alarm', category: 'other', ok: false, detail: 'skipped: no token' }]]);
    process.env.SUPABASE_MGMT_TOKEN = 'tok'; rpcRows = []; mgmt = 'clean';
    const clean = await ask('right-secret'); assert.equal(clean.status, 200);
    assert.deepEqual(rpcRows, [[{ source: 'usage-alarm', category: 'other', ok: true, detail: 'checked 1, over 0', items: 1 }]]);
    rpcRows = []; mgmt = 'refused';
    await quiet(() => ask('right-secret'));
    assert.equal(rpcRows.length, 1, 'a failed read must still leave exactly one record'); assert.equal(rpcRows[0].length, 1);
    assert.deepEqual({ ...rpcRows[0][0], items: undefined }, { source: 'usage-alarm', category: 'other', ok: false, detail: 'read failed: orgs:401, projects:401', items: undefined });
  } finally { for (const [k, v] of [['CRON_SECRET', saved.cron], ['SUPABASE_MGMT_TOKEN', saved.tok]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } mgmt = 'clean'; }
});

test('A1b (#3407) a failed read names WHICH read failed, in short codes; the codes carry no token, no organisation name and no body; a clean read still says "checked N, over M"', async () => {
  const saved = { cron: process.env.CRON_SECRET, tok: process.env.SUPABASE_MGMT_TOKEN };
  const { GET } = await import('../app/api/usage-alarm/route.ts');
  const quiet = async <T,>(f: () => Promise<T>) => { const e = console.error; console.error = () => {}; try { return await f(); } finally { console.error = e; } };
  try {
    process.env.CRON_SECRET = 'right-secret'; process.env.SUPABASE_MGMT_TOKEN = 'tok-SECRET-TOKEN';
    const cases: Array<[typeof mgmt, string]> = [['refused', 'read failed: orgs:401, projects:401'], ['noanswer', 'read failed: orgs:0, projects:0'], ['noorgs', 'read failed: orgs:none'], ['usage404', 'read failed: usage:404'], ['shape', 'read failed: usage:shape'], ['projects403', 'read failed: projects:403'], ['projectsbody', 'read failed: projects:body'], ['clean', 'checked 1, over 0']];
    for (const [mode, want] of cases) {
      rpcRows = []; mgmt = mode;
      await quiet(() => GET(new NextRequest('https://liquidity-hq.com/api/usage-alarm', { headers: { 'x-cron-secret': 'right-secret' } })));
      assert.equal(rpcRows.length, 1, `${mode}: exactly one record`);
      const row = rpcRows[0][0] as { detail: string; ok: boolean };
      assert.equal(row.detail, want, `${mode}`); assert.equal(row.ok, mode === 'clean', `${mode}: ok`);
      assert.ok(!/SECRET|tok-|Acme|acme|message|surprise/i.test(row.detail), `${mode}: the detail carries a token, a name or a body: ${row.detail}`);
    }
  } finally { for (const [k, v] of [['CRON_SECRET', saved.cron], ['SUPABASE_MGMT_TOKEN', saved.tok]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } mgmt = 'clean'; }
});

test('A2 usageAlarmAge: last_ok_at of the usage-alarm row only; null never 0; cached a minute; one read for concurrent callers', async () => {
  clock(); apiHealth = [{ source: 'usage-alarm', last_ok_at: ago(7200) }, { source: 'news:store', last_ok_at: ago(5) }];
  const age = await freshAge();
  assert.equal(await age(), 7200, 'must be the usage-alarm row, not the newer news:store row');
  clock(); apiHealth = [{ source: 'news:store', last_ok_at: ago(5) }]; assert.equal(await (await freshAge())(), null, 'another source must not stand in');
  for (const [name, rows] of [['no row', []], ['no last_ok_at', [{ source: 'usage-alarm', last_ok_at: null }]], ['a failed read', 'error']] as const) {
    clock(); apiHealth = rows === 'error' ? 'error' : [...rows]; assert.equal(await (await freshAge())(), null, `${name} must be null, never 0`);
  }
  clock(); apiHealth = [{ source: 'usage-alarm', last_ok_at: ago(100) }]; const a = await freshAge();
  const six = await Promise.all([1, 2, 3, 4, 5, 6].map(() => a())); assert.equal(reads, 1, `six concurrent callers made ${reads} reads`); assert.equal(six[5], 100);
  mock.timers.tick(30_000); assert.equal(await a(), 130, 'inside the minute the age still counts up'); assert.equal(reads, 1, 'a call inside the minute read again');
  mock.timers.tick(31_000); await a(); assert.equal(reads, 2, 'after the minute it must read again');
});

test('A3 /api/health carries alarm_s beside the three old keys and an unreadable alarm never changes ok or the status', async () => {
  clock(); apiHealth = [{ source: 'usage-alarm', last_ok_at: ago(4000) }];
  const { GET } = (await import(`../app/api/health/route.ts?qa=${++copy}`)) as typeof import('../app/api/health/route.ts');
  const body = (await (await GET(new Request('http://localhost/api/health'))).json()) as { ok: boolean; data_age: Record<string, unknown> };
  /* RE-ANCHORED (jobs-watched): the job list lib/scheduledJobs.json adds one key per HEARTBEAT job (the age of its last OK run). The six names are pinned, so dropping one is seen. */
  const heartbeatKeys = (JSON.parse(src('lib/scheduledJobs.json')).jobs as Array<{ heartbeat?: string; ageKey: string | null }>).filter((j) => j.heartbeat && j.ageKey).map((j) => j.ageKey as string);
  assert.deepEqual([...heartbeatKeys].sort(), ['macro_s', 'outcomes_s', 'refunds_s', 'reminder_s', 'spend_s', 'strategy_log_s']);
  assert.deepEqual(Object.keys(body.data_age).sort(), ['alarm_s', 'alert_s', 'econ_s', 'market_s', 'news_s', 'signals_s', ...heartbeatKeys].sort(), 'data_age must be the three old keys, alarm_s, alert_s, signals_s and one key per heartbeat job');
  assert.equal(body.data_age.alarm_s, 4000);
  clock(); mock.timers.tick(120_000); apiHealth = 'error';   /* past the one-minute cache the route's own module keeps */
  const { GET: GET2 } = (await import(`../app/api/health/route.ts?qa=${++copy}`)) as typeof import('../app/api/health/route.ts');
  const res = await GET2(new Request('http://localhost/api/health')); const b2 = (await res.json()) as { ok: boolean; data_age: Record<string, unknown> };
  assert.equal(res.status, 200); assert.equal(b2.ok, true, 'a dead alarm must not take /api/health down'); assert.equal(b2.data_age.alarm_s, null);
});

test('A4 ops api-health: the usage alarm is stale after 26 h, everything else after 30 min', () => {
  const s = src('app/api/ops/api-health/route.ts');
  const m = s.match(/const STALE_MS_BY_SOURCE: Record<string, number> = (\{[^}]*\});/); assert.ok(m, 'STALE_MS_BY_SOURCE not found');
  const by = new Function(`return ${m![1]};`)() as Record<string, number>;
  assert.deepEqual(Object.keys(by), ['usage-alarm'], 'only the daily alarm gets a longer window'); assert.equal(by['usage-alarm'], 26 * 3_600_000);
  assert.match(s, /const STALE_MS = 30 \* 60_000;/); assert.ok(s.includes('(STALE_MS_BY_SOURCE[r.source] ?? STALE_MS)'), 'the stale test no longer falls back to 30 min for the other sources');
});

/* ── A5 the workflow ── */
const yml = src('.github/workflows/data-freshness.yml');
const script = (step: string) => {
  const from = yml.indexOf(`- name: ${step}`); assert.ok(from >= 0, `no step called ${step}`);
  const run = yml.indexOf('        run: |\n', from); const rest = yml.slice(run + '        run: |\n'.length).split('\n');
  const end = rest.findIndex((l) => l.trim() !== '' && !l.startsWith('          '));
  return rest.slice(0, end < 0 ? rest.length : end).map((l) => l.slice(10)).join('\n');
};
const dir = mkdtempSync(join(tmpdir(), 'qa-alarm-')).replace(/\\/g, '/');
const hasJq = spawnSync('bash', ['-c', 'command -v jq']).status === 0;
function probe(dataAge: Record<string, number | null>): { state: string; what: string } {
  writeFileSync(`${dir}/answer.json`, JSON.stringify({ ok: true, data_age: dataAge })); writeFileSync(`${dir}/out`, '');
  const stubs = `sleep() { :; }\ncurl() { local o; while [ $# -gt 0 ]; do [ "$1" = "-o" ] && o="$2"; shift; done; cp "${dir}/answer.json" "$o"; }\n`;
  execFileSync('bash', ['-c', stubs + script('Probe and classify').replace(/\/tmp\//g, `${dir}/`)], { env: { ...process.env, GITHUB_OUTPUT: `${dir}/out`, URL: 'http://health.invalid' }, encoding: 'utf8' });
  const out = Object.fromEntries(readFileSync(`${dir}/out`, 'utf8').trim().split('\n').map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
  return { state: out.state, what: out.what };
}
test('A5 the freshness probe: alarm key absent is skipped, null is UNKNOWN, 26 h is OK, past it is STALE', { skip: hasJq ? false : 'jq is not installed here (CI has it)' }, () => {
  const base = { news_s: 10, econ_s: 10, market_s: 10 };
  assert.deepEqual(probe(base), { state: 'OK', what: '' }, 'a build that does not report alarm_s must be skipped, not flagged');
  assert.equal(probe({ ...base, alarm_s: null }).state, 'UNKNOWN', 'an alarm that never ran (null) must read as unknown');
  assert.match(probe({ ...base, alarm_s: null }).what, /usage-alarm/);
  assert.equal(probe({ ...base, alarm_s: 0 }).state, 'OK'); assert.equal(probe({ ...base, alarm_s: 93_600 }).state, 'OK');
  const late = probe({ ...base, alarm_s: 93_601 }); assert.equal(late.state, 'STALE'); assert.match(late.what, /usage-alarm/);
});

/* #3420: the alert scanner's and the signal tracker's heartbeat ages in /api/health (data_age.alert_s, signals_s), and the freshness watch alarms on the scanner only. */
const scanOf = async () => ((await import(`../lib/dataFreshness.ts?qa=${++copy}`)) as typeof import('../lib/dataFreshness.ts')).scanAges;

test('A6 scanAges: the heartbeat (updated_at) of alert:pass and signals-track, null never 0, cached a minute, one read pair for concurrent callers', async () => {
  clock(); apiHealth = [{ source: 'alert:pass', updated_at: ago(120), last_ok_at: ago(99999) }, { source: 'signals-track', updated_at: ago(900), last_ok_at: ago(88888) }, { source: 'usage-alarm', updated_at: ago(1), last_ok_at: ago(1) }];
  const scan = await scanOf();
  assert.deepEqual(await scan(), { alert_s: 120, signals_s: 900 }, 'the age is the heartbeat (updated_at), not last_ok_at and not another source');
  clock(); apiHealth = [{ source: 'alert:pass', updated_at: ago(60) }];
  assert.deepEqual(await (await scanOf())(), { alert_s: 60, signals_s: null }, 'a job with no row is null, never 0, and the other is unaffected');
  clock(); apiHealth = [{ source: 'signals-track', updated_at: ago(30) }];
  assert.deepEqual(await (await scanOf())(), { alert_s: null, signals_s: 30 });
  clock(); apiHealth = 'error'; assert.deepEqual(await (await scanOf())(), { alert_s: null, signals_s: null }, 'an unreadable table is null for both');
  clock(); apiHealth = []; assert.deepEqual(await (await scanOf())(), { alert_s: null, signals_s: null });
  clock(); apiHealth = [{ source: 'alert:pass', updated_at: ago(100) }, { source: 'signals-track', updated_at: ago(200) }]; const a = await scanOf();
  const six = await Promise.all([1, 2, 3, 4, 5, 6].map(() => a())); assert.equal(reads, 2, `six concurrent callers made ${reads} reads, expected one per job (2)`); assert.deepEqual(six[5], { alert_s: 100, signals_s: 200 });
  mock.timers.tick(30_000); assert.deepEqual(await a(), { alert_s: 130, signals_s: 230 }, 'inside the minute the ages still count up'); assert.equal(reads, 2, 'a call inside the minute read again');
  mock.timers.tick(31_000); await a(); assert.equal(reads, 4, 'after the minute it must read again');
});

test('A7 the freshness watch: alert scan absent = skipped, null = UNKNOWN, over 1 h = STALE; the signal tracker is left out of the ages line (hidden) and never alarmed', () => {
  /* RE-ANCHORED (jobs-watched): the per-job lines of the workflow became one list (lib/scheduledJobs.json) and ONE loop over it. The same four rules are pinned where they now live; the loop itself is run with the real jq in dataFreshness2872 (J1 to J5). */
  const jobs = JSON.parse(src('lib/scheduledJobs.json')).jobs as Array<{ id: string; label: string; ageKey: string | null; staleAfterS: number | null; required?: boolean; note?: string; hidden?: boolean }>;
  const scan = jobs.find((j) => j.id === 'alert-scan'), tracker = jobs.find((j) => j.id === 'signals');
  assert.ok(scan, 'the alert scan is not in the job list'); assert.equal(scan!.ageKey, 'alert_s'); assert.equal(scan!.staleAfterS, 3600, 'the scanner is stale after one hour'); assert.ok(!scan!.required, 'the scanner is skipped when this build does not report it (key absent): it must not be required');
  assert.ok(tracker, 'the signal tracker is not in the job list'); assert.equal(tracker!.ageKey, 'signals_s'); assert.equal(tracker!.staleAfterS, null, 'the signal tracker must never be alarmed (its cron job is switched off)');
  assert.equal(tracker!.hidden, true, 'the signal tracker must carry hidden: true: while its job is switched off its age is always old and would hide a real one (#3407)');
  const wf = src('.github/workflows/data-freshness.yml');
  assert.ok(wf.includes('if [ "$PRESENT" = 0 ] && [ "$REQ" != "true" ]; then continue; fi'), 'a key this build does not report is no longer skipped unless the job is required');
  assert.ok(wf.includes('if [ -z "$AGE" ]; then UNKNOWN="$UNKNOWN $LABEL"; elif [ "$AGE" -gt "$LIMIT" ]; then STALE="$STALE $LABEL"; fi'), 'the rule is not: null UNKNOWN, over the limit STALE');
  assert.ok(wf.includes('[ -z "$LIMIT" ] && continue'), 'a job with no limit is alarmed');
  /* the ages line: every job is appended UNDER the guard, and the guard only skips the append: it never `continue`s, so a hidden job with a limit would still be judged below it */
  assert.ok(wf.includes("HIDDEN=$(echo \"$job\" | jq -r '.hidden // false')"), 'the loop no longer reads the hidden flag of each job');
  assert.ok(wf.includes('if [ "$HIDDEN" != "true" ]; then AGES="$AGES, $LABEL $('), 'the ages-line append is no longer under the hidden guard: the tracker would be shown again, or every job hidden');
  assert.ok(!/HIDDEN[^\n]*continue/.test(wf), 'the hidden flag skips the whole job (continue) instead of only the ages line: a hidden job with a limit could go silent');
  assert.ok(wf.indexOf('if [ "$HIDDEN" != "true" ]') < wf.indexOf('[ -z "$LIMIT" ] && continue'), 'the hidden guard must sit above the limit check, in the same loop');
  assert.ok(!/STALE="\$STALE signal/.test(wf) && !/UNKNOWN="\$UNKNOWN signal/.test(wf), 'the signal tracker is named in an alarm line');
});
