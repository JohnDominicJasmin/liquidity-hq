/* QA (owner's list 2026-12-25, item 1): A HEARTBEAT THAT HAS NEVER RUN SINCE A DEPLOY MUST NOT OPEN THE "Production data is not being refreshed" ISSUE; AN OLD ONE STILL MUST.
 * WHAT IT RUNS, END TO END, because the decision lives in two places (the server's /api/health and the shell step of .github/workflows/data-freshness.yml) and a fix may sit in either: the REAL app/api/health/route.ts and lib/dataFreshness.ts
 * answer from a stood-in database (the api_health rows are whatever each case says, the process uptime is set by hand), and the answer is handed to the REAL "Probe and classify" step of the workflow (real jq on CI; a small stand-in for exactly the
 * jq programs the step uses on a laptop without jq). Whatever the fix is (a field in the answer, a key left out, a changed step), these cases hold. No issue is touched (the issue step is a different step and is not run).
 * The expected values are the owner's table, not read back from the code:
 *   H0 everything fresh, a server that has been up for days: OK (the control)
 *   H1 NO heartbeat job has ever run (no api_health row for any of them) and the server has just been deployed (up 30 s): OK, no issue
 *   H1b only the daily trial reminder has never run, the server was deployed 2 hours ago: OK
 *   H2 a heartbeat that never ran on a server that has been up longer than that job's limit (strategy-log: limit 1 hour, up 7 hours): NOT OK, and it names strategy-log
 *   H3 stamps inside their limits: OK
 *   H4 a stamp OLDER than the limit (strategy-log last ran 2 hours ago, limit 1 hour) on a server deployed 30 s ago: STALE and names strategy-log (a deploy never hides an old stamp)
 *   H5 the heartbeat rows cannot be READ (the database answers 500 for them only; the other reads answer), server just deployed: UNKNOWN naming the heartbeat jobs, never OK (unreadable is not "never ran"); and on a server up for days: UNKNOWN too
 * H1 and H1b are red on dev today: a heartbeat with no row is reported as null, the step calls a null UNKNOWN, and UNKNOWN opens the issue. H5 is the case a careless fix (every null is fine on a fresh server) would turn red.
 * WHAT IT CANNOT PROVE: that GitHub runs the schedule (main only), or what the real production table holds. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SUPABASE = 'http://supabase.invalid';
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE; process.env.SUPABASE_SERVICE_ROLE_KEY = 'qa_fixture_service_role_key_not_real'; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'qa_fixture_anon_key_not_real';

/* the clock and the uptime are moved by hand; each case jumps 10 minutes so no cache of the app (30 s, 1 min) carries over */
const realNow = Date.now; let offset = 0; Date.now = () => realNow() + offset; after(() => { Date.now = realNow; });
const realUptime = process.uptime; let uptimeS = 86_400 * 10; process.uptime = () => uptimeS; after(() => { process.uptime = realUptime; });
const ago = (s: number) => new Date(Date.now() - s * 1000).toISOString();

const LIST = JSON.parse(readFileSync(new URL('../lib/scheduledJobs.json', import.meta.url), 'utf8')) as { jobs: Array<{ id: string; label: string; ageKey: string | null; staleAfterS: number | null; heartbeat?: string }> };
const HEARTBEATS = LIST.jobs.filter((j) => j.heartbeat && j.ageKey);
type World = { rows: Record<string, { last_ok_at?: string; updated_at?: string }>; apiHealth: 'rows' | 'error' | 'errorHeartbeats' };
let world: World = { rows: {}, apiHealth: 'rows' };
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.origin !== SUPABASE) throw new Error(`stray request ${req.method} ${req.url}`);
  const table = url.pathname.split('/').pop()!.replace(/^lhq_(dev_)?/, '');
  const ok = (rows: unknown[]) => new Response(JSON.stringify(rows), { status: 200, headers: { 'content-type': 'application/json', 'content-range': `0-0/${rows.length}` } });
  if (req.method !== 'GET') return ok([]);
  if (table === 'api_health') {
    const asked = url.searchParams.get('source') ?? '';
    const askedHeartbeat = HEARTBEATS.some((j) => asked.includes(j.heartbeat as string));   /* the heartbeat reads only: the news, usage-alarm and alert-scan reads keep answering */
    if (world.apiHealth === 'error' || (world.apiHealth === 'errorHeartbeats' && askedHeartbeat)) return new Response('{"message":"boom"}', { status: 500, headers: { 'content-type': 'application/json' } });
    let rows = Object.entries(world.rows).map(([source, v]) => ({ source, ...v }));
    const only = url.searchParams.get('source'); if (only?.startsWith('eq.')) rows = rows.filter((r) => r.source === only.slice(3));
    const inList = url.searchParams.get('source'); if (inList?.startsWith('in.(')) { const set = inList.slice(4, -1).split(',').map((s) => s.replace(/^"|"$/g, '')); rows = rows.filter((r) => set.includes(r.source)); }
    return ok(rows.slice(0, Number(url.searchParams.get('limit') ?? rows.length)));
  }
  if (table === 'news') return ok([{ created_at: ago(100) }]);
  if (table === 'econ_snapshot') return ok([{ key: 'calendar', updated_at: ago(200) }]);
  if (table === 'market_snapshot') return ok([{ key: 'tickers', updated_at: ago(60) }]);
  return ok([{ id: 1 }]);   /* every other table the health check itself reads answers one row */
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });

/** the api_health rows of a healthy world: every source the app reads, fresh; `without` leaves some out (never ran), `stamps` sets an age in seconds for a source */
function rowsOf(without: string[] = [], stamps: Record<string, number> = {}) {
  const r: World['rows'] = {};
  const put = (source: string, col: 'last_ok_at' | 'updated_at', age: number) => { if (!without.includes(source)) r[source] = { [col]: ago(stamps[source] ?? age) }; };
  put('news:store', 'last_ok_at', 100); put('usage-alarm', 'last_ok_at', 100); put('alert:pass', 'updated_at', 100); put('signals-track', 'updated_at', 100);
  for (const j of HEARTBEATS) put(j.heartbeat as string, 'last_ok_at', Math.min(100, (j.staleAfterS ?? 100) / 2));
  return r;
}

/** the answer of the REAL /api/health route for this world and uptime */
async function healthAnswer(w: World, upS: number): Promise<string> {
  offset += 600_000; world = w; uptimeS = upS;
  const { GET } = (await import('../app/api/health/route.ts')) as typeof import('../app/api/health/route.ts');
  const res = await GET(new Request('http://localhost/api/health'));
  return JSON.stringify(await res.json());
}

/* ── the REAL workflow step ───────────────────────────────────────────────────────────────── */
const yml = readFileSync(new URL('../.github/workflows/data-freshness.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const script = (step: string) => {
  const from = yml.indexOf(`- name: ${step}`); assert.ok(from >= 0, `no step called ${step}`);
  const run = yml.indexOf('        run: |\n', from); const rest = yml.slice(run + '        run: |\n'.length).split('\n');
  const end = rest.findIndex((l) => l.trim() !== '' && !l.startsWith('          '));
  return rest.slice(0, end < 0 ? rest.length : end).map((l) => l.slice(10)).join('\n');
};
const dir = mkdtempSync(join(tmpdir(), 'qa-hb-')).replace(/\\/g, '/');
after(() => { try { rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ } });
const hasJq = spawnSync('bash', ['-c', 'command -v jq']).status === 0;
/* A laptop without jq: a stand-in for EXACTLY the programs the step uses (an unknown program stops with an error naming it: then run it on CI, which has the real jq). */
writeFileSync(`${dir}/jqlite.cjs`, `
const fs = require('fs'); const a = process.argv.slice(2); let flags = new Set(), args = {}, rest = [];
for (let i = 0; i < a.length; i++) { if (a[i] === '--arg') { args[a[i + 1]] = a[i + 2]; i += 2; } else if (/^-[erc]+$/.test(a[i]) && rest.length === 0) { for (const c of a[i].slice(1)) flags.add(c); } else rest.push(a[i]); }
const prog = rest[0]; const file = rest[1]; let d; try { d = JSON.parse(file ? fs.readFileSync(file, 'utf8') : fs.readFileSync(0, 'utf8')); } catch { process.exit(2); }
const out = (v) => process.stdout.write((typeof v === 'string' && flags.has('r') ? v : JSON.stringify(v)) + '\\n');
const falsy = (v) => v === null || v === undefined || v === false;
const key = Object.keys(args)[0];
let last;
if (prog === '.data_age') { last = d.data_age ?? null; out(last); }
else if (prog === '[.jobs[] | select(.ageKey != null)] | length') { last = d.jobs.filter((j) => j.ageKey != null).length; out(last); }
else if (prog === '.jobs[] | select(.ageKey != null)') { for (const j of d.jobs.filter((j) => j.ageKey != null)) process.stdout.write(JSON.stringify(j) + '\\n'); last = true; }
else if (/^\\.(ageKey|label)$/.test(prog)) { last = d[prog.slice(1)]; out(last); }
else if (/^\\.(staleAfterS|required|hidden|data_age\\[\\$k\\]) \\/\\/ (empty|false)$/.test(prog)) { const m = /^\\.([A-Za-z_]+(?:\\[\\$k\\])?) \\/\\/ (empty|false)$/.exec(prog); const v = m[1].endsWith('[$k]') ? (d.data_age || {})[args[key]] : d[m[1]]; if (falsy(v)) { if (m[2] === 'false') out(false); last = null; } else { out(v); last = v; } }
else if (prog === '(.data_not_seen // []) | map(select(type == "string")) | join(" ")') { const arr = Array.isArray(d.data_not_seen) ? d.data_not_seen : []; last = arr.filter((x) => typeof x === 'string').join(' '); out(last); }
else if (prog === '.data_age | has($k)') { last = Object.prototype.hasOwnProperty.call(d.data_age || {}, args[key]); out(last); }
else { process.stderr.write('jqlite: this program is not known: ' + prog + '\\n'); process.exit(3); }
if (flags.has('e')) process.exit(falsy(last) ? 1 : 0);
`);
const jqLite = `jq() { node "${dir}/jqlite.cjs" "$@"; }\n`;
const sh = (body: string, env: Record<string, string>, cwd?: string) => execFileSync('bash', ['-c', body], { env: { ...process.env, ...env }, encoding: 'utf8', cwd });
const REAL_LIST = readFileSync(new URL('../lib/scheduledJobs.json', import.meta.url), 'utf8');
function probe(answer: string): { state: string; what: string; ages: string } {
  writeFileSync(`${dir}/answer.json`, answer);
  mkdirSync(`${dir}/lib`, { recursive: true }); writeFileSync(`${dir}/lib/scheduledJobs.json`, REAL_LIST);
  writeFileSync(`${dir}/out`, '');
  const stubs = `sleep() { :; }\ncurl() { local o; while [ $# -gt 0 ]; do [ "$1" = "-o" ] && o="$2"; shift; done; cp "${dir}/answer.json" "$o"; }\n${hasJq ? '' : jqLite}\n`;
  sh(stubs + script('Probe and classify').replace(/\/tmp\//g, `${dir}/`), { GITHUB_OUTPUT: `${dir}/out`, URL: 'http://health.invalid' }, dir);
  const out = Object.fromEntries(readFileSync(`${dir}/out`, 'utf8').trim().split('\n').map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
  return { state: out.state, what: out.what, ages: out.ages };
}
const DAYS = 86_400 * 10;
const say = (label: string, p: { state: string; what: string }) => console.log(`[HEARTBEAT] ${label}: ${p.state} ${p.what}`);

test('H0. the control: everything fresh on a server up for days is OK', async () => {
  const p = probe(await healthAnswer({ rows: rowsOf(), apiHealth: 'rows' }, DAYS)); say('H0', p);
  assert.deepEqual({ state: p.state, what: p.what }, { state: 'OK', what: '' });
});
test('H1. no heartbeat job has ever run and the server was deployed 30 seconds ago: OK, no issue', async () => {
  const p = probe(await healthAnswer({ rows: rowsOf(HEARTBEATS.map((j) => j.heartbeat as string)), apiHealth: 'rows' }, 30)); say('H1', p);
  assert.equal(p.state, 'OK', `a heartbeat that never ran since the deploy must not open the issue; the step said ${p.state} ${p.what}`);
});
test('H1b. only the daily trial reminder has never run and the server was deployed 2 hours ago: OK', async () => {
  const p = probe(await healthAnswer({ rows: rowsOf(['trial-reminder']), apiHealth: 'rows' }, 7200)); say('H1b', p);
  assert.equal(p.state, 'OK', `the trial reminder runs once a day: no run in 2 hours is not a stop; the step said ${p.state} ${p.what}`);
});
test('H2. a heartbeat that never ran on a server up longer than that job\'s own limit is not OK and is named', async () => {
  const p = probe(await healthAnswer({ rows: rowsOf(['strategies-run']), apiHealth: 'rows' }, 7 * 3600)); say('H2', p);
  assert.notEqual(p.state, 'OK', 'strategy-log never ran in 7 hours (its limit is 1 hour): that is a stopped job'); assert.match(p.what, /strategy-log/);
});
test('H3. stamps inside their limits are OK', async () => {
  const p = probe(await healthAnswer({ rows: rowsOf([], { 'strategies-run': 1800 }), apiHealth: 'rows' }, 30)); say('H3', p);
  assert.deepEqual({ state: p.state, what: p.what }, { state: 'OK', what: '' });
});
test('H4. a stamp older than its limit is STALE and named, even on a server deployed 30 seconds ago', async () => {
  const p = probe(await healthAnswer({ rows: rowsOf([], { 'strategies-run': 7200 }), apiHealth: 'rows' }, 30)); say('H4', p);
  assert.equal(p.state, 'STALE'); assert.match(p.what, /strategy-log/);
});
test('H5. heartbeat rows that cannot be read are UNKNOWN and named, never OK, on a fresh server and on an old one', async () => {
  const fresh = probe(await healthAnswer({ rows: rowsOf(), apiHealth: 'errorHeartbeats' }, 30)); say('H5 fresh', fresh);
  assert.notEqual(fresh.state, 'OK', 'an unreadable heartbeat must never read as fine, just deployed or not'); assert.match(fresh.what, /strategy-log/);
  const old = probe(await healthAnswer({ rows: rowsOf(), apiHealth: 'errorHeartbeats' }, DAYS)); say('H5 old', old);
  assert.notEqual(old.state, 'OK'); assert.match(old.what, /strategy-log/);
});
