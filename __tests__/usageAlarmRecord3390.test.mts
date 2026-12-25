/* #3390: every daily usage-alarm run leaves one api_health row, and a dead alarm is visible in /api/health (data_age.alarm_s) and in the freshness watch.
 * The REAL route, lib/dataFreshness.ts and /api/health run over a stand-in database and a stand-in Supabase management API; the clock is moved by hand.
 *   A1  the route writes exactly ONE row per run, source 'usage-alarm', category 'other', NO TOKEN NEEDED (#3508): a clean read -> ok:true 'database N MB of 500 MB (P%); traffic: not measured'; an unreadable size -> ok:false 'read failed: dbsize; traffic: not measured'; no call to the Management API; a 401 without the cron secret writes nothing
 *   A1c (#3508) the mails: 60.7 MB = no mail; 400 MB (80%) = mail, again the next day; unreadable with no previous row = mail; unreadable with a previous failed row = NO mail (repeat:true, the row is still written); the previous-row read erroring = mail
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
let dbsize: 'ok60' | 'ok400' | 'down' | 'nomatch' | 'throw' = 'ok60';
let mgmtCalls = 0;
let mails: unknown[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.host === 'api.brevo.com') { mails.push(JSON.parse(await req.text())); return json(201, { messageId: 'qa' }); }
  if (url.host === 'api.supabase.com') {
    mgmtCalls++;
    if (mgmt === 'refused') return json(401, { message: 'no' });
    if (mgmt === 'noanswer') throw new Error('network down');
    if (url.pathname.endsWith('/organizations')) return mgmt === 'noorgs' ? json(200, []) : json(200, [{ slug: 'acme', name: 'Acme' }]);
    if (url.pathname.endsWith('/usage')) return mgmt === 'usage404' ? json(404, { message: 'SECRET-BODY' }) : mgmt === 'shape' ? json(200, { surprise: 'SECRET-BODY' }) : json(200, { usages: [{ metric: 'EGRESS', usage: 1 * GB, pricing_free_units: 5 * GB }] });
    if (url.pathname.endsWith('/projects')) return mgmt === 'projects403' ? json(403, { message: 'SECRET-BODY' }) : mgmt === 'projectsbody' ? json(200, { not: 'a list' }) : json(200, []);
    return json(404, {});
  }
  if (url.origin === SUPABASE && url.pathname === '/customer/v1/privileged/metrics') {   /* the project's own metrics page, read with the service key (lib/dbSize.ts) */
    if (dbsize === 'throw') throw new Error('network down'); if (dbsize === 'down') return json(500, { message: 'SECRET-BODY' }); if (dbsize === 'nomatch') return new Response('# nothing here\n', { status: 200 });
    return new Response(`# HELP pg_database_size_mb x\npg_database_size_mb{db="postgres"} ${dbsize === 'ok400' ? 400 : 60.7}\n`, { status: 200 });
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
  if ((req.headers.get('accept') ?? '').includes('vnd.pgrst.object')) return rows.length === 1 ? json(200, rows[0]) : json(406, { code: 'PGRST116', details: 'The result contains 0 rows', hint: null, message: 'JSON object requested, multiple (or no) rows returned' });
  return json(200, rows.slice(0, Number(url.searchParams.get('limit') ?? rows.length)));
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; mock.timers.reset(); });
const clock = () => { mock.timers.reset(); mock.timers.enable({ apis: ['Date'], now: T0 }); reads = 0; };
let copy = 0;
const freshAge = async () => ((await import(`../lib/dataFreshness.ts?qa=${++copy}`)) as typeof import('../lib/dataFreshness.ts')).usageAlarmAge;

const askRoute = async (secret?: string) => { const { GET } = await import('../app/api/usage-alarm/route.ts'); return GET(new NextRequest('https://liquidity-hq.com/api/usage-alarm', { headers: secret ? { 'x-cron-secret': secret } : {} })); };
const quietly = async <T,>(f: () => Promise<T>) => { const e = console.error, w = console.warn; console.error = () => {}; console.warn = () => {}; try { return await f(); } finally { console.error = e; console.warn = w; } };
const withEnv = async (extra: Record<string, string | undefined>, f: () => Promise<void>) => {
  const keys = ['CRON_SECRET', 'SUPABASE_MGMT_TOKEN', 'BREVO_API_KEY', 'BREVO_SENDER_EMAIL', 'SPIKE_ALERT_RECIPIENTS'] as const; const saved: Record<string, string | undefined> = {}; for (const k of keys) saved[k] = process.env[k];
  try { for (const [k, v] of Object.entries(extra)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } await f(); }
  finally { for (const k of keys) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } dbsize = 'ok60'; mgmt = 'clean'; }
};
const usageRows = () => rpcRows.flat().filter((r) => r.source === 'usage-alarm');
/** The metrics reader keeps the last good size for 24 h (lib/dbSize.ts); moving the clock past that makes the next unreadable read really unreadable. */
const forgetSize = () => { clock(); mock.timers.tick(25 * 3600_000); };

test('A1 the route leaves exactly one record per run and needs NO token: a clean size, an unreadable size, nothing for an unauthorised call, no call to the Management API', async () => {
  await withEnv({ CRON_SECRET: 'right-secret', SUPABASE_MGMT_TOKEN: undefined, BREVO_API_KEY: undefined }, async () => {
    clock(); apiHealth = []; rpcRows = []; mgmtCalls = 0; mails = [];
    assert.equal((await askRoute('wrong')).status, 401); assert.equal((await askRoute()).status, 401); assert.equal(rpcRows.length, 0, 'an unauthorised call must write nothing');
    dbsize = 'ok60'; const clean = await askRoute('right-secret'); assert.equal(clean.status, 200);
    assert.deepEqual(usageRows(), [{ source: 'usage-alarm', category: 'other', ok: true, detail: 'database 60.7 MB of 500 MB (12%); traffic: not measured', items: 1 }], 'with no token the route still runs and records the size');
    assert.equal(rpcRows.flat().filter((r) => r.source === 'usage-alarm').length, 1, 'exactly one record per run');
    assert.equal(mgmtCalls, 0, 'the Management API must not be called any more'); assert.equal(mails.length, 0, '12% of the limit must not send a mail');
    rpcRows = []; forgetSize(); dbsize = 'down'; await quietly(() => askRoute('right-secret'));
    assert.equal(usageRows().length, 1, 'an unreadable size must still leave exactly one record');
    assert.deepEqual({ ...usageRows()[0], items: undefined }, { source: 'usage-alarm', category: 'other', ok: false, detail: 'read failed: dbsize; traffic: not measured', items: undefined });
    assert.equal(mgmtCalls, 0);
  });
});

test('A1b (#3407, #3508) every way the size can fail reads "read failed: dbsize" and carries no key, no body; a size over 80% says so; a clean size says "database N MB of 500 MB"', async () => {
  await withEnv({ CRON_SECRET: 'right-secret', SUPABASE_MGMT_TOKEN: 'tok-SECRET-TOKEN', BREVO_API_KEY: undefined }, async () => {
    const cases: Array<[typeof dbsize, boolean, string]> = [['down', false, 'read failed: dbsize; traffic: not measured'], ['nomatch', false, 'read failed: dbsize; traffic: not measured'], ['throw', false, 'read failed: dbsize; traffic: not measured'], ['ok60', true, 'database 60.7 MB of 500 MB (12%); traffic: not measured'], ['ok400', true, 'database 400 MB of 500 MB (80%), over the warning; traffic: not measured']];
    for (const [mode, ok, want] of cases) {
      clock(); apiHealth = []; rpcRows = []; if (!ok) forgetSize(); dbsize = mode;
      await quietly(() => askRoute('right-secret'));
      assert.equal(usageRows().length, 1, `${mode}: exactly one record`);
      const row = usageRows()[0] as { detail: string; ok: boolean };
      assert.equal(row.detail, want, `${mode}`); assert.equal(row.ok, ok, `${mode}: ok`);
      assert.ok(!/SECRET|tok-|qa_fixture|message/i.test(row.detail), `${mode}: the detail carries a key, a token or a body: ${row.detail}`);
    }
  });
});

test('A1c (#3508) the mails: under 80% none; over 80% every day; an unreadable size once per streak; a failing previous-row read does not silence it', async () => {
  const MAIL = { CRON_SECRET: 'right-secret', BREVO_API_KEY: 'brevo-fixture', BREVO_SENDER_EMAIL: 'alarm@qa.invalid', SPIKE_ALERT_RECIPIENTS: 'owner@qa.invalid' };
  const run = async (mode: typeof dbsize, prev: typeof apiHealth) => { clock(); if (mode !== 'ok60' && mode !== 'ok400') forgetSize(); apiHealth = prev; rpcRows = []; mails = []; dbsize = mode; const res = await quietly(() => askRoute('right-secret')); return { res, body: (await res.json()) as Record<string, unknown> }; };
  await withEnv(MAIL, async () => {
    let r = await run('ok60', []); assert.equal(r.res.status, 200); assert.equal(mails.length, 0, '(a) 60.7 MB: no mail'); assert.equal(usageRows().length, 1);
    r = await run('ok400', []); assert.equal(mails.length, 1, '(b) 400 MB (80%): one mail'); assert.equal((usageRows()[0] as { ok: boolean }).ok, true, '(b) the row is ok=true'); assert.match(String((usageRows()[0] as { detail: string }).detail), /over the warning/);
    r = await run('ok400', [{ source: 'usage-alarm', ok: true as unknown as string, consecutive_failures: 0 as unknown as string }]); assert.equal(mails.length, 1, '(b) still over the next day: mailed again');
    r = await run('down', []); assert.equal(mails.length, 1, '(c) unreadable and no previous row: one mail'); assert.equal((usageRows()[0] as { ok: boolean }).ok, false);
    r = await run('down', [{ source: 'usage-alarm', ok: true as unknown as string, consecutive_failures: 0 as unknown as string }]); assert.equal(mails.length, 1, '(c) unreadable after an ok row: one mail');
    r = await run('down', [{ source: 'usage-alarm', ok: false as unknown as string, consecutive_failures: 1 as unknown as string }]);
    assert.equal(mails.length, 0, '(d) unreadable again after a failed run: no second mail'); assert.equal(r.body.emailed, false); assert.equal(r.body.repeat, true); assert.equal(usageRows().length, 1, '(d) the row is still written');
    r = await run('down', 'error'); assert.equal(mails.length, 1, '(e) the previous-row read errors: mail');
  });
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
  /* RE-ANCHORED (jobs-watched): the job list lib/scheduledJobs.json adds one key per HEARTBEAT job (the age of its last OK run). The eight names are pinned, so dropping one is seen. RE-ANCHORED for the Hyperliquid sweep's heartbeat (job hl-sweep, hl_sweep_s, written by lib/hlSweep.ts): it is the eighth key. */
  const heartbeatKeys = (JSON.parse(src('lib/scheduledJobs.json')).jobs as Array<{ heartbeat?: string; ageKey: string | null }>).filter((j) => j.heartbeat && j.ageKey).map((j) => j.ageKey as string);
  assert.deepEqual([...heartbeatKeys].sort(), ['hl_sweep_s', 'jobwatch_s', 'macro_s', 'outcomes_s', 'refunds_s', 'reminder_s', 'spend_s', 'strategy_log_s']);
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
