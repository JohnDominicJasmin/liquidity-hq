/* QA: PR #3536, a failed alert mail is tried again and the mail sender is never reported by mail. The REAL lib/healthAlert.ts, app/api/ops/spike-alert/route.ts and lib/dataFreshness.ts run with the database and the
 * mail API stood in (fetch), the mail API answering 401 or 201 as the test says.
 *   H1  a source down for 3 runs, mail refused (401): emailed false, the state written does NOT hold the source; the next run with mail accepted (201): emailed true, now the state holds it
 *   H2  a source notified and now ok, mail refused: the state keeps the old entry; the next run with 201 sends ONE "recovered" mail and removes it
 *   H3  a `brevo:smtp` row down (356 failures): no mail, downCount 0, its old state entry removed; the same row ok with an old entry: no recovered mail
 *   H4  another source down at the same time as `brevo:smtp`: exactly that one source is mailed, and the mail does not name the sender row
 *   H5  an already notified source (inside 24 h) is not mailed again on a good run; after 24 h it is (a reminder), and when that reminder is refused the OLD stamp stays so it retries
 *   S1  spike-alert at 80% or more with mail refused: emailed false, `spike_alerted` NOT set; with mail accepted: set; below 80% or already alerted: no mail
 *   A1  alertingOk: `brevo:smtp` failed twice = false, once = true, usage-alarm failed twice = false, a read error = null; the answer is cached for a minute
 *   W1  the daily-health step: `alerting_ok` null or absent changes nothing; false opens one issue (no source in title or body), a second day comments, true closes (read from the workflow file)
 * WHAT THIS CANNOT PROVE: a real mail arriving, or the workflow step on GitHub (it is read, not run). */
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

type Health = { source: string; category: string; ok: boolean; detail: string | null; consecutive_failures: number; last_ok_at: string | null };
const w = { health: [] as Health[], state: {} as Record<string, string>, suppress: [] as string[], stateWrites: [] as Array<Record<string, string>>, mails: [] as string[], mailStatus: 401,
  usage: null as { xai_call_count: number; spike_alerted: boolean } | null, usageUpdates: [] as unknown[], healthReadFails: false, healthReadError: false };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.host === 'api.brevo.com') { w.mails.push(await req.text()); return json(w.mailStatus, w.mailStatus < 300 ? { messageId: 'x' } : { message: 'refused' }); }
  assert.equal(url.host, 'stand-in.invalid', `a request left for ${url.host}`);
  const p = url.pathname;
  if (p.endsWith('_api_health')) { if (w.healthReadError) return json(400, { code: '42P01', message: 'relation does not exist', details: null, hint: null }); if (w.healthReadFails) return json(500, { message: 'down' }); return json(200, w.health.map((h) => ({ ...h }))); }
  if (p.endsWith('_app_config')) {
    if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') { const b = JSON.parse(await req.text()); const row = Array.isArray(b) ? b[0] : b; if (row.key === 'api_health_alert_state') { w.stateWrites.push(row.value); w.state = { ...row.value }; } return new Response(null, { status: 201 }); }
    return json(200, [{ key: 'api_health_alert_state', value: w.state }, { key: 'api_health_alert_suppress', value: w.suppress }]);
  }
  if (p.endsWith('_global_ai_usage')) { if (req.method === 'PATCH') { w.usageUpdates.push(JSON.parse(await req.text())); return new Response(null, { status: 204 }); } return json(200, w.usage ? [w.usage] : []); }
  if (p.endsWith('_email_optout_key')) return json(200, [{ key: '\\x' + 'ab'.repeat(32) }]);
  if (req.method === 'GET') return json(200, []);
  return new Response(null, { status: 204 });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });

const { runHealthAlert } = await import('../lib/healthAlert.ts');
const { GET: spike } = await import('../app/api/ops/spike-alert/route.ts');
const { alertingOk } = await import('../lib/dataFreshness.ts');
const { NextRequest } = await import('next/server');
const down = (source: string, failures = 5): Health => ({ source, category: 'data', ok: false, detail: 'boom', consecutive_failures: failures, last_ok_at: null });
const up = (source: string): Health => ({ source, category: 'data', ok: true, detail: null, consecutive_failures: 0, last_ok_at: new Date().toISOString() });
const ago = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
beforeEach(() => { w.health = []; w.state = {}; w.suppress = []; w.stateWrites = []; w.mails = []; w.mailStatus = 401; w.usage = null; w.usageUpdates = []; w.healthReadFails = false; w.healthReadError = false; });
const lastState = () => w.stateWrites[w.stateWrites.length - 1];

test('H1. a source down, mail refused: not recorded as notified; the next run with mail accepted sends and records it', async () => {
  w.health = [down('finnhub')];
  const a = await runHealthAlert();
  assert.equal(a.emailed, false); assert.equal(a.downCount, 1);
  assert.equal('finnhub' in lastState(), false, 'a refused mail was written as notified: nothing would warn for 24 hours');
  w.mailStatus = 201;
  const b = await runHealthAlert();
  assert.equal(b.emailed, true); assert.equal(b.downCount, 1);
  assert.ok(lastState().finnhub, 'the accepted mail was not recorded');
  assert.equal(w.mails.filter((m) => m.includes('finnhub')).length, 2, 'one refused try and one accepted mail');
});

test('H2. recovered but the mail was refused: the old entry stays; the next accepted run sends ONE recovered mail and removes it', async () => {
  w.state = { finnhub: ago(30) }; w.health = [up('finnhub')];
  const a = await runHealthAlert();
  assert.equal(a.emailed, false); assert.equal(a.recoveredCount, 1);
  assert.equal(lastState().finnhub, w.state.finnhub ?? lastState().finnhub);
  assert.ok('finnhub' in lastState(), 'the entry was removed although nobody was told it recovered');
  w.mailStatus = 201; w.mails = [];
  const b = await runHealthAlert();
  assert.equal(b.emailed, true); assert.equal(w.mails.length, 1, 'one recovered mail');
  assert.equal('finnhub' in lastState(), false, 'the entry stayed after the recovered mail went out');
  const c = await runHealthAlert();
  assert.equal(c.recoveredCount, 0, 'a second recovered mail');
});

test('H3. the mail sender row is never mailed about, its old entry is dropped, and a recovery of it says nothing', async () => {
  w.mailStatus = 201;
  w.state = { 'brevo:smtp': ago(5) }; w.health = [down('brevo:smtp', 356)];
  const a = await runHealthAlert();
  assert.equal(a.downCount, 0); assert.equal(a.emailed, false); assert.equal(w.mails.length, 0);
  assert.equal('brevo:smtp' in lastState(), false, 'the sender row kept its state entry');
  w.state = { 'brevo:smtp': ago(5) }; w.health = [up('brevo:smtp')];
  const b = await runHealthAlert();
  assert.equal(b.recoveredCount, 0); assert.equal(w.mails.length, 0, 'a recovered mail was sent for the sender row');
});

test('H4. another source down at the same time as the sender row: exactly that one source is mailed', async () => {
  w.mailStatus = 201; w.health = [down('brevo:smtp', 356), down('finnhub'), up('coingecko')];
  const a = await runHealthAlert();
  assert.equal(a.downCount, 1); assert.equal(a.emailed, true);
  assert.equal(w.mails.length, 1);
  assert.match(w.mails[0], /finnhub/); assert.doesNotMatch(w.mails[0], /brevo/i, 'the mail names the mail sender');
});

test('H5. inside 24 h nothing again; after 24 h a reminder; a refused reminder keeps the OLD stamp so it retries', async () => {
  w.mailStatus = 201; w.health = [down('finnhub')]; w.state = { finnhub: ago(5) };
  assert.equal((await runHealthAlert()).downCount, 0, 'a source notified 5 h ago was mailed again');
  const old = ago(30); w.state = { finnhub: old }; w.mailStatus = 401;
  const refused = await runHealthAlert();
  assert.equal(refused.downCount, 1); assert.equal(refused.emailed, false);
  assert.equal(lastState().finnhub, old, 'a refused reminder replaced the old stamp: the next run would wait another 24 h');
  w.mailStatus = 201;
  assert.equal((await runHealthAlert()).emailed, true);
});

const spikeCall = (secret = 'cron_stand_in_secret') => spike(new NextRequest('https://app.stand-in.invalid/api/ops/spike-alert', { headers: { 'x-cron-secret': secret } }));
test('S1. spike-alert: at 80% with the mail refused the flag is NOT set; accepted it is; below 80% or already alerted there is no mail', async () => {
  w.usage = { xai_call_count: 850, spike_alerted: false };
  const a = await (await spikeCall()).json();
  assert.equal(a.emailed, false, JSON.stringify(a)); assert.equal(w.usageUpdates.length, 0, 'spike_alerted was set although the mail did not go out');
  w.mailStatus = 201;
  const b = await (await spikeCall()).json();
  assert.equal(b.emailed, true); assert.deepEqual(w.usageUpdates, [{ spike_alerted: true }]);
  w.mails = []; w.usageUpdates = []; w.usage = { xai_call_count: 790, spike_alerted: false };
  { const r = await (await spikeCall()).json(); assert.equal(r.spikeAlert, false, JSON.stringify(r)); } assert.equal(w.mails.length, 0);
  w.usage = { xai_call_count: 900, spike_alerted: true };
  assert.equal((await (await spikeCall()).json()).alreadyAlerted, true); assert.equal(w.mails.length, 0); assert.equal(w.usageUpdates.length, 0);
  assert.equal((await spikeCall('wrong')).status, 401);
});

test('A1. alertingOk: sender down twice = false, once = true, usage check down twice = false, read error = null, cached a minute', async () => {
  const at = Date.now();   /* the cache stamps its entry with the REAL clock, so each uncached call is asked 61 s further on */
  const rows = (...r: Array<Pick<Health, 'source' | 'ok' | 'consecutive_failures'>>) => { w.health = r.map((x) => ({ category: 'x', detail: null, last_ok_at: null, ...x })); };
  rows({ source: 'brevo:smtp', ok: false, consecutive_failures: 2 }); assert.equal(await alertingOk(at), false);
  rows({ source: 'brevo:smtp', ok: false, consecutive_failures: 1 }); assert.equal(await alertingOk(at + 61_000), true);
  rows({ source: 'usage-alarm', ok: false, consecutive_failures: 2 }); assert.equal(await alertingOk(at + 122_000), false);
  rows({ source: 'brevo:smtp', ok: true, consecutive_failures: 0 }, { source: 'usage-alarm', ok: true, consecutive_failures: 0 }); assert.equal(await alertingOk(at + 183_000), true);
  w.healthReadFails = true; assert.equal(await alertingOk(at + 244_000), null);   /* 4 x 61 s after the first read */
  w.healthReadFails = false; w.healthReadError = true; assert.equal(await alertingOk(at + 305_000), null, 'a database error answer must read as unknown, not as working');
  w.healthReadError = false; rows({ source: 'brevo:smtp', ok: false, consecutive_failures: 9 }); assert.equal(await alertingOk(Date.now()), null, 'inside the minute the cached answer is used');
});

test('W1. the daily-health step: unknown changes nothing, false opens ONE issue naming no source, again comments, true closes', () => {
  const y = readFileSync(new URL('../.github/workflows/daily-health.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const step = y.slice(y.indexOf('- name: Warn when a check that warns us is not working'), y.indexOf('- name: Open, update or close the issue'));
  assert.ok(step.length > 200, 'the step was not found');
  assert.match(step, /if \[ "\$V" != "true" \] && \[ "\$V" != "false" \]; then exit 0; fi/, 'unknown (null, absent, unreadable) must change nothing');
  assert.match(step, /jq -r 'if has\("alerting_ok"\) then \(\.alerting_ok \| tostring\) else "absent" end'/);
  assert.match(step, /gh issue create [^\n]*--label alerting-check --title "A check that warns us is not working"/);
  assert.match(step, /gh issue comment "\$OPEN"/); assert.match(step, /gh issue close "\$OPEN"/);
  assert.match(step, /github\.event\.inputs\.dry_run != 'true'/, 'a dry run must not touch issues');
  const text = step.split('\n').filter((l) => /--title|--body|--comment/.test(l)).join('\n');
  assert.doesNotMatch(text, /brevo|smtp|usage-alarm|brevo:smtp/i, 'the public issue names a source');
});
