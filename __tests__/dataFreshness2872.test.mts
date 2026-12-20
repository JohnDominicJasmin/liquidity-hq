/* QA: PR #2872 (owner item #120), the data freshness watch. The REAL lib/dataFreshness.ts runs against a stand-in database that applies the order and the key filter
 * it is sent; the clock is moved by hand. The two shell steps of .github/workflows/data-freshness.yml are cut out of the file and run with curl, sleep and gh replaced.
 * WHAT IT CANNOT PROVE: that GitHub runs the schedule (it does so from main only), or that production's tables are being written. */
import test, { after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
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
    assert.deepEqual(body.data_age, { news_s: null, econ_s: 900_000, market_s: 300, alarm_s: null, alert_s: null, signals_s: null });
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
const sh = (body: string, env: Record<string, string>) => execFileSync('bash', ['-c', body], { env: { ...process.env, ...env }, encoding: 'utf8' });

test('CI has jq, so the workflow steps are tried with the real one there', () => { if (process.env.CI) assert.ok(hasJq, 'jq is missing on the runner'); });

function probe(answer: string | null): { state: string; what: string } {
  writeFileSync(`${dir}/answer.json`, answer ?? '');
  writeFileSync(`${dir}/out`, '');
  const stubs = `sleep() { :; }\ncurl() { local o; while [ $# -gt 0 ]; do [ "$1" = "-o" ] && o="$2"; shift; done; ${answer === null ? 'rm -f "$o"; return 28' : `cp "${dir}/answer.json" "$o"`}; }\n${hasJq ? '' : jqStandIn}\n`;
  sh(stubs + script('Probe and classify').replace(/\/tmp\//g, `${dir}/`), { GITHUB_OUTPUT: `${dir}/out`, URL: 'http://health.invalid' });
  const out = Object.fromEntries(readFileSync(`${dir}/out`, 'utf8').trim().split('\n').map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
  return { state: out.state, what: out.what };
}
const answer = (news: number | null, econ: number | null) => JSON.stringify({ ok: true, data_age: { news_s: news, econ_s: econ, market_s: 5 } });

test('the probe: fresh is OK, old is STALE past two and three hours, anything unreadable is UNKNOWN', () => {
  assert.deepEqual(probe(answer(0, 0)), { state: 'OK', what: '' });
  assert.deepEqual(probe(answer(7200, 10800)), { state: 'OK', what: '' });
  assert.deepEqual(probe(answer(7201, 100)), { state: 'STALE', what: 'news' });
  assert.deepEqual(probe(answer(100, 10801)), { state: 'STALE', what: 'calendar' });
  assert.deepEqual(probe(answer(null, 100)), { state: 'UNKNOWN', what: 'news' });
  assert.deepEqual(probe(answer(100, null)), { state: 'UNKNOWN', what: 'calendar' });
  assert.equal(probe('{"ok":true}').state, 'UNKNOWN');
  assert.equal(probe('<html>502</html>').state, 'UNKNOWN');
  assert.equal(probe(null).state, 'UNKNOWN');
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
