/* QA: branch tmp/jobs-watched (PM 2026-12-24): every scheduled job is in ONE list (lib/scheduledJobs.json), its last OK run is watched, and a job that only fails goes stale.
 *   S1  EVERY ROUTE THAT CHECKS THE CRON SECRET IS LISTED: found by reading app/**, each is a job in lib/scheduledJobs.json or in its notScheduled list (a new scheduled route cannot be forgotten); nothing listed points at a route that is not there; ids, routes and age keys are unique
 *   S2  the shape of the list: a job with a limit has an age key and a number; a heartbeat job has both, and its route writes that heartbeat (reportHealth with that exact source)
 *   H1  A JOB THAT ONLY FAILS GOES STALE: jobAges reads the last OK run, not the last run: a job that ran a minute ago and failed has the age of its last success; never ok = null (unknown, never 0); a failed read = null
 *   H2  jobAges carries exactly one key per heartbeat job of the list and nothing else (it is public: ages only)
 *   M1  THE AI SPEND ALERT (/api/ops/spike-alert): a mail that did not go out answers 502 and leaves the flag false; the next run sends again and sets it; a failed usage read answers 503 and sends nothing; the heartbeat says not ok for both
 * WHAT THIS CANNOT PROVE: that the schedulers (cron-job.org, n8n) really call each route at the stated rate, or that production's health table is written; the workflow's loop is run with the real jq in dataFreshness2872 (J1 to J5). */
import test, { after, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { register } from 'node:module';

process.env.NEXT_PUBLIC_APP_ENV = 'dev';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://stand-in.invalid';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon_stand_in_key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service_stand_in_key';
process.env.NEXT_PUBLIC_APP_URL = 'https://app.stand-in.invalid';
process.env.BREVO_API_KEY = 'brevo_stand_in_key';
process.env.BREVO_SENDER_EMAIL = 'hello@stand-in.invalid';
process.env.CRON_SECRET = 'cron_stand_in_secret';
process.env.AI_GLOBAL_DAILY_MAX = '1000';
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){};export function captureMessage(){}', shortCircuit: true };
    return next(specifier, context);
  }`));

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
type Job = { id: string; label: string; route: string; every: string; ageKey: string | null; staleAfterS: number | null; required?: boolean; heartbeat?: string; note?: string; hidden?: boolean };
const LIST = JSON.parse(read('lib/scheduledJobs.json')) as { jobs: Job[]; notScheduled: Array<{ route: string; note: string }> };
const routeOf = (file: string) => '/' + file.replace(/\\/g, '/').replace(/^app\//, '').replace(/\/route\.ts$/, '').replace(/\([^/]*\)\//g, '');

function routeFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(new URL(`../${dir}`, import.meta.url))) {
    const rel = join(dir, name).replace(/\\/g, '/');
    if (statSync(new URL(`../${rel}`, import.meta.url)).isDirectory()) out.push(...routeFiles(rel)); else if (name === 'route.ts') out.push(rel);
  }
  return out;
}
const ALL_ROUTES = routeFiles('app');
/* CODE ONLY: a comment that names the secret (telegram/bot-info explains why it does NOT check it) is not a check */
const codeOf = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.replace(/(^|\s)\/\/.*$/, '$1')).join('\n');
const CHECKS_SECRET = ALL_ROUTES.filter((f) => /checkCronAuth\(|process\.env\.CRON_SECRET|x-cron-secret/.test(codeOf(read(f))));

test('S1. every route that checks the cron secret is in the job list or in its notScheduled list, and every listed route exists', () => {
  assert.ok(ALL_ROUTES.length > 100, `only ${ALL_ROUTES.length} routes found: the scan did not see app/`);
  assert.ok(CHECKS_SECRET.length >= 15, `only ${CHECKS_SECRET.length} routes check the secret: the scan is looking at the wrong thing`);
  const listed = new Set([...LIST.jobs.map((j) => j.route), ...LIST.notScheduled.map((n) => n.route)]);
  const unlisted = CHECKS_SECRET.map(routeOf).filter((r) => !listed.has(r));
  assert.deepEqual(unlisted, [], 'a route checks the cron secret and is in neither the jobs nor the notScheduled list: a scheduled route that nobody watches');
  const files = new Set(ALL_ROUTES.map(routeOf));
  const ghosts = [...listed].filter((r) => !files.has(r));
  assert.deepEqual(ghosts, [], 'the list names a route that does not exist');
  const jobsWithoutSecret = LIST.jobs.map((j) => j.route).filter((r) => !CHECKS_SECRET.map(routeOf).includes(r));
  assert.deepEqual(jobsWithoutSecret, [], 'a listed job route does not check the cron secret (so it is not a scheduled route)');
  const dup = (xs: string[]) => xs.filter((x, i) => xs.indexOf(x) !== i);
  assert.deepEqual(dup(LIST.jobs.map((j) => j.id)), []); /* RE-ANCHORED for the Hyperliquid sweep (job hl-sweep): the market ingest route starts the sweep, and the sweep has its own heartbeat and limit, so that ONE route is listed twice, by the jobs market and hl-sweep and by no other. Any other repeat, or a third job on it, is still a listing mistake. */
  assert.deepEqual(dup(LIST.jobs.map((j) => j.route)), ['/api/market/ingest'], 'the only route listed twice is the market ingest');
  assert.deepEqual(LIST.jobs.filter((j) => j.route === '/api/market/ingest').map((j) => j.id).sort(), ['hl-sweep', 'market'], 'the jobs on the market ingest route are market and hl-sweep'); assert.deepEqual(dup(LIST.jobs.map((j) => j.ageKey).filter((k): k is string => !!k)), []);
  assert.deepEqual(dup(LIST.notScheduled.map((n) => n.route)), []); assert.deepEqual(LIST.notScheduled.map((n) => n.route).filter((r) => LIST.jobs.some((j) => j.route === r)), [], 'a route is both a job and not scheduled');
});

test('S2. the shape of the list: a limit needs an age key and a number; a heartbeat job has both and its route writes that heartbeat', () => {
  for (const j of LIST.jobs) {
    if (j.staleAfterS !== null) { assert.ok(j.ageKey, `${j.id}: a limit with no age key`); assert.ok(Number.isInteger(j.staleAfterS) && j.staleAfterS > 0, `${j.id}: limit ${j.staleAfterS}`); }
    if (j.ageKey) assert.match(j.ageKey, /^[a-z]+(_[a-z]+)*_s$/, `${j.id}: age key ${j.ageKey} does not end in _s`);
    if (j.heartbeat) {
      assert.ok(j.ageKey && j.staleAfterS !== null, `${j.id}: a heartbeat job must have an age key and a limit`);
      assert.ok(read(routeFiles('app').find((f) => routeOf(f) === j.route)!).includes(`'${j.heartbeat}'`), `${j.id}: the route never names its heartbeat '${j.heartbeat}'`);
    }
    if (!j.ageKey) assert.ok(j.note, `${j.id}: an unwatched job must say why in its note`);
  }
  /* a limit is never below the job's own schedule: it is the schedule plus one missed run (hourly: at least 7200 s) */
  const need: Record<string, number> = { '1 min': 120, '5 min': 600, '15 min': 1800, hourly: 7200, 'hourly (n8n)': 7200, daily: 86_400 };
  for (const j of LIST.jobs.filter((x) => x.staleAfterS !== null && need[x.every] !== undefined)) assert.ok((j.staleAfterS as number) >= need[j.every], `${j.id}: limit ${j.staleAfterS} s is below one missed run of "${j.every}" (${need[j.every]} s): it would alarm on a normal run`);
});

/** The jobs that break the hidden rule: `hidden` is only ever the boolean true (the workflow reads it with jq as the text "true"), and a hidden job has NO limit and no required flag. A job with a limit that were hidden would be a stopped job that goes silent. */
const hiddenBreaks = (jobs: Job[]) => jobs.filter((j) => 'hidden' in j && (j.hidden !== true || j.staleAfterS !== null || j.required === true)).map((j) => j.id);
test('S3. a hidden job has staleAfterS null, so a job with a limit can never be hidden; the signal tracker is hidden', () => {
  assert.deepEqual(hiddenBreaks(LIST.jobs), [], 'a hidden job has a limit, or hidden is not the boolean true');
  const tracker = LIST.jobs.find((j) => j.id === 'signals');
  assert.ok(tracker, 'the signal tracker is not in the job list');
  assert.equal(tracker!.hidden, true, 'the signal tracker (its job is switched off, #3407) must be hidden from the ages line');
  assert.equal(tracker!.staleAfterS, null);
  assert.ok(LIST.jobs.filter((j) => j.hidden).length >= 1);
  /* every other job is shown: today ONLY the tracker is hidden, so a limited job cannot slip into the flag unnoticed */
  assert.deepEqual(LIST.jobs.filter((j) => j.hidden).map((j) => j.id), ['signals']);
  /* CONTROL: the rule can fail. A copy of the list with a limit on the hidden tracker, a limited job hidden, hidden as text and hidden as false are all caught. */
  const bad = (patch: Partial<Job>, id: string) => hiddenBreaks(LIST.jobs.map((j) => (j.id === id ? { ...j, ...patch } : j)));
  assert.deepEqual(bad({ staleAfterS: 3600 }, 'signals'), ['signals'], 'a hidden job with a limit was not caught');
  assert.deepEqual(bad({ hidden: true }, 'alert-scan'), ['alert-scan'], 'a limited job that is hidden was not caught');
  assert.deepEqual(bad({ hidden: 'true' as unknown as boolean }, 'signals'), ['signals'], 'hidden as the text "true" was not caught');
  assert.deepEqual(bad({ hidden: false }, 'signals'), ['signals'], 'hidden: false was not caught (leave the key out)');
  assert.deepEqual(bad({ hidden: true }, 'market'), ['market'], 'a hidden job marked required was not caught');
});

/* ── the age of the last OK run: the real lib/dataFreshness.ts over a stand-in api_health table ── */
type Row = { source: string; last_ok_at: string | null; updated_at: string; ok: boolean };
const w = { health: [] as Row[], healthFails: false, mails: 0, mailStatus: 201, usage: null as { xai_call_count: number; spike_alerted: boolean } | null, usageFails: false, flagWrites: [] as unknown[], rpc: [] as string[] };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.host === 'api.brevo.com') { w.mails += 1; return json(w.mailStatus, w.mailStatus < 300 ? { messageId: 'x' } : { message: 'refused' }); }
  assert.equal(url.host, 'stand-in.invalid', `a request left for ${url.host}`);
  const p = url.pathname;
  if (p.includes('/rpc/')) { w.rpc.push(await req.text()); return new Response(null, { status: 204 }); }
  if (p.endsWith('_api_health') && req.method === 'GET') {
    if (w.healthFails) return json(500, { message: 'down' });
    let rows = [...w.health]; const only = url.searchParams.get('source'); if (only?.startsWith('eq.')) rows = rows.filter((r) => r.source === only.slice(3));
    const [col, dir] = (url.searchParams.get('order') ?? '').split('.'); if (col) rows.sort((a, b) => String((a as never)[col]).localeCompare(String((b as never)[col])) * (dir === 'desc' ? -1 : 1));
    return json(200, rows.slice(0, Number(url.searchParams.get('limit') ?? rows.length)));
  }
  if (p.endsWith('_global_ai_usage')) {
    if (req.method === 'PATCH') { w.flagWrites.push(JSON.parse(await req.text())); return new Response(null, { status: 204 }); }
    if (w.usageFails) return json(500, { message: 'down' });
    return json(200, w.usage ? [w.usage] : []);
  }
  if (p.endsWith('_email_optout_key')) return json(200, [{ key: '\\x' + 'ab'.repeat(32) }]);
  if (req.method === 'GET') return json(200, []);
  return new Response(null, { status: 204 });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });

let copy = 0;
const jobAgesFresh = async () => ((await import(`../lib/dataFreshness.ts?qa=${++copy}`)) as typeof import('../lib/dataFreshness.ts')).jobAges;
const HEARTBEATS = LIST.jobs.filter((j) => j.heartbeat && j.ageKey);
const iso = (secondsAgo: number) => new Date(Date.now() - secondsAgo * 1000).toISOString();

test('H1. a job that only fails goes stale: the age is the last OK run, never the last run', async () => {
  const [a, b, c] = HEARTBEATS;
  w.healthFails = false;
  w.health = [
    { source: a.heartbeat!, last_ok_at: iso(7000), updated_at: iso(5), ok: false },     /* ran 5 s ago and FAILED: its last success was 7,000 s ago */
    { source: b.heartbeat!, last_ok_at: iso(30), updated_at: iso(30), ok: true },       /* healthy control */
    { source: c.heartbeat!, last_ok_at: null, updated_at: iso(5), ok: false },          /* has never succeeded */
  ];
  const ages = await (await jobAgesFresh())(Date.now() + 3_600_000);
  assert.ok(Math.abs((ages[a.ageKey!] as number) - 7000) <= 3, `${a.id}: a failing run made the job look fresh (age ${ages[a.ageKey!]}, expected about 7000)`);
  assert.ok(Math.abs((ages[b.ageKey!] as number) - 30) <= 3, `${b.id}: the healthy control read ${ages[b.ageKey!]}`);
  assert.equal(ages[c.ageKey!], null, `${c.id}: never ok must read unknown (null), not 0`);
  for (const j of HEARTBEATS.slice(3)) assert.equal(ages[j.ageKey!], null, `${j.id}: no row must read null`);
  assert.ok((ages[a.ageKey!] as number) > (a.staleAfterS as number) || a.staleAfterS! > 7000, 'the stale limit and the age were compared on the same scale');
});

test('H2. a failed read is unknown, and the answer carries exactly one key per heartbeat job (ages only)', async () => {
  w.health = [{ source: HEARTBEATS[0].heartbeat!, last_ok_at: iso(10), updated_at: iso(10), ok: true }]; w.healthFails = true;
  const ages = await (await jobAgesFresh())(Date.now() + 7_200_000);
  assert.deepEqual(Object.keys(ages).sort(), HEARTBEATS.map((j) => j.ageKey!).sort(), 'jobAges must carry the heartbeat jobs and nothing else');
  for (const k of Object.keys(ages)) assert.equal(ages[k], null, `${k}: a failed read must be null (unknown), never 0`);
  assert.ok(Object.values(ages).every((v) => v === null || typeof v === 'number'));
  w.healthFails = false;
});

/* ── the AI spend alert ── */
const { GET: spike } = await import('../app/api/ops/spike-alert/route.ts');
const { NextRequest } = await import('next/server');
const call = () => spike(new NextRequest('https://app.stand-in.invalid/api/ops/spike-alert', { headers: { 'x-cron-secret': 'cron_stand_in_secret' } }));
const settle = async () => { for (let i = 0; i < 30 && !w.rpc.some((b) => b.includes('spike-alert')); i++) await new Promise((r) => setTimeout(r, 100)); };
/** the heartbeat row the last run wrote for the spend alert, read from the batch it was sent in */
const heartbeat = () => { for (const b of w.rpc) { const row = (JSON.parse(b).p_rows as Array<{ source: string; ok: boolean; detail: string }>).find((r) => r.source === 'spike-alert'); if (row) return row; } return null; };
beforeEach(() => { w.mails = 0; w.mailStatus = 201; w.usage = { xai_call_count: 850, spike_alerted: false }; w.usageFails = false; w.flagWrites = []; w.rpc = []; });

test('M1. the AI spend alert: a mail that did not go out is 502 and the flag stays false; the next run sends again; a failed usage read is 503 and sends nothing; the heartbeat says not ok for both', async () => {
  /* the health writer keeps one write per source for 30 s (5 s on a change): the date is moved by hand so each run's heartbeat is really written */
  mock.timers.enable({ apis: ['Date'], now: Date.now() }); const next = () => mock.timers.tick(60_000);
  try {
    w.mailStatus = 401;
    const failed = await call(); const fb = await failed.json() as { ok: boolean; emailed: boolean; alerted: boolean };
    assert.equal(failed.status, 502, 'a mail that did not go out must not answer 200'); assert.equal(fb.ok, false); assert.equal(fb.emailed, false);
    assert.equal(w.flagWrites.length, 0, 'the flag was set although the mail did not go out: the alert that guards the AI spend would be dropped');
    await settle(); assert.deepEqual(heartbeat(), { source: 'spike-alert', category: 'market', ok: false, detail: 'HTTP 502' }, 'the heartbeat must say not ok for a 502');
    /* the next run sends again and sets the flag */
    next(); w.mailStatus = 201; w.mails = 0; w.rpc = [];
    const ok = await call(); assert.equal(ok.status, 200); assert.equal(w.mails, 1, 'the next run did not send the alert again'); assert.deepEqual(w.flagWrites, [{ spike_alerted: true }]);
    await settle(); assert.equal(heartbeat()?.ok, true, 'a run that did its work must be a good heartbeat');
    /* the flag is set: nothing more is sent, the heartbeat is still ok */
    next(); w.rpc = []; w.usage = { xai_call_count: 850, spike_alerted: true }; w.mails = 0; w.flagWrites = [];
    assert.equal((await call()).status, 200); assert.equal(w.mails, 0); assert.equal(w.flagWrites.length, 0); await settle(); assert.equal(heartbeat()?.ok, true);
    /* a failed usage read is 503, sends nothing, writes no flag, and the heartbeat is not ok */
    next(); w.rpc = []; w.usage = { xai_call_count: 850, spike_alerted: false }; w.usageFails = true; w.mails = 0; w.flagWrites = [];
    const down = await call(); assert.equal(down.status, 503, 'a failed usage read must not read as "nothing to report"'); assert.equal(w.mails, 0); assert.equal(w.flagWrites.length, 0);
    await settle(); assert.deepEqual(heartbeat(), { source: 'spike-alert', category: 'market', ok: false, detail: 'HTTP 503' });
    /* a quiet day (below 80%): 200, no mail, a good heartbeat */
    next(); w.rpc = []; w.usageFails = false; w.usage = { xai_call_count: 100, spike_alerted: false };
    assert.equal((await call()).status, 200); assert.equal(w.mails, 0); await settle(); assert.equal(heartbeat()?.ok, true);
    /* a wrong secret is 401 and writes no heartbeat */
    next(); w.rpc = [];
    const bad = await spike(new NextRequest('https://app.stand-in.invalid/api/ops/spike-alert', { headers: { 'x-cron-secret': 'wrong' } }));
    assert.equal(bad.status, 401); await new Promise((r) => setTimeout(r, 1300)); assert.equal(heartbeat(), null, 'an unauthorised call wrote a heartbeat');
  } finally { mock.timers.reset(); }
});
