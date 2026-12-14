/* QA BEHAVIOURAL PINS for PR #3266 (path 18 server half). The REAL route handlers run in-process against a stand-in network (pattern of aiFollowupsRoutes2588.test.mts); no real database is touched.
 * Expectations are hand-derived from the PR body, not copied from a run. A muted key = a row in muted_alerts = the switch is OFF; no row = ON.
 *   A1  POST /api/alert-prefs {coin:<c>, muted:false} with 10 coins already on is refused: 400 {ok:false, error:'ALERT_COIN_CAP', cap:10}, nothing is deleted; with 9 on it works
 *   A2  the same for timeframes: 3 on -> 400 ALERT_TF_CAP cap 3; 2 on -> ok
 *   A3  only OFF -> ON is refused: turning one OFF at the cap works, switching on a key that is already on works (idempotent), an account OVER the cap (12 coins) can turn things off but not one more on
 *   A4  keys outside the two groups are never refused at the cap (seeded markers, direction and rule keys, an unknown coin or timeframe id); coins and timeframes are counted apart
 *   A5  a failed read of the mutes never blocks the user's own switch
 *   A6  the page maps the two refusals to the sentences it already has, and a 403 PRO_REQUIRED to the lock card's sentence
 *   L1  POST /api/telegram/link-code: Free -> 403 PRO_REQUIRED and NO code row is written; trial and Pro -> a code; an expired trial -> 403; signed out -> 401 before any plan read
 *   L2  FINDING: a failed plan read answers PRO_REQUIRED (403 "Telegram alerts are a Pro feature") to an account that may well be paying
 *   L3  disconnecting (DELETE) is not Pro-gated: a Free account that was linked before can still unlink
 * WHAT THIS CANNOT PROVE: the page after a refusal in a browser (the toggle springing back and the sentence showing). */
import test, { after, beforeEach } from 'node:test';
import { register } from 'node:module';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NextRequest } from 'next/server';

const sentryStub = 'export const captureException = (...a) => { (globalThis.__qaSentry ??= []).push(a); }; export default { captureException };';
register('data:text/javascript,' + encodeURIComponent(
  `export async function resolve(specifier, context, next) {
     if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(sentryStub)}), shortCircuit: true };
     return next(specifier, context);
   }`));

const SUPABASE = 'http://supabase.invalid';
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'placeholder-anon'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'placeholder-service';
delete process.env.TELEGRAM_BOT_TOKEN;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const b64u = (b: ArrayBuffer | string) => Buffer.from(typeof b === 'string' ? b : new Uint8Array(b)).toString('base64url');
const KEY = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
const JWK = { ...(await crypto.subtle.exportKey('jwk', KEY.publicKey)), kid: 'kid-1', alg: 'ES256', use: 'sig' };
let uidSeq = 0;
async function token(): Promise<{ tok: string; uid: string }> {
  const uid = `77777777-7777-4777-8777-${String(++uidSeq).padStart(12, '0')}`; const now = Math.floor(Date.now() / 1000);
  const h = b64u(JSON.stringify({ alg: 'ES256', kid: 'kid-1', typ: 'JWT' }));
  const p = b64u(JSON.stringify({ sub: uid, email: `qa${uidSeq}@example.test`, aud: 'authenticated', role: 'authenticated', iss: `${SUPABASE}/auth/v1`, iat: now - 30, exp: now + 3600 }));
  return { uid, tok: `${h}.${p}.${b64u(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, KEY.privateKey, new TextEncoder().encode(`${h}.${p}`)))}` };
}

/* ---- the stand-in network ---- */
type Plan = 'free' | 'trial' | 'pro' | 'expired-trial' | 'read-fails';
let plan: Plan = 'pro'; let muted = new Set<string>(); let mutesReadFails = false; let linkLinked = true;
const net = { upserts: [] as string[], deletes: [] as string[], codeInserts: 0, codeBurns: 0, settingsUpdates: 0, planReads: 0, stray: [] as string[] };
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url); const p = url.pathname;
  if (url.origin !== SUPABASE) { net.stray.push(url.host); throw new Error(`stray request ${req.method} ${req.url}`); }
  const auth = req.headers.get('authorization') ?? '';
  const sub = (() => { try { return JSON.parse(Buffer.from(auth.replace(/^Bearer /, '').split('.')[1], 'base64url').toString()).sub as string; } catch { return ''; } })();
  const one = (row: unknown) => ((req.headers.get('accept') ?? '').includes('vnd.pgrst.object') ? json(200, row) : json(200, [row]));
  if (p === '/auth/v1/.well-known/jwks.json') return json(200, { keys: [JWK] });
  if (p === '/auth/v1/user') return json(200, { id: sub, aud: 'authenticated', role: 'authenticated', email: 'qa@example.test', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' });
  if (p.endsWith('user_status')) return one({ banned: false });
  if (p.endsWith('user_subscriptions')) {
    net.planReads++;
    if (plan === 'read-fails') return json(500, { message: 'down', code: 'XX000' });
    const day = 86_400_000;
    return one(plan === 'pro' ? { role: 'pro', trial_ends_at: null, current_period_end: '2099-01-01T00:00:00.000Z' }
      : plan === 'trial' ? { role: 'free', trial_ends_at: new Date(Date.now() + 5 * day).toISOString(), current_period_end: null }
      : plan === 'expired-trial' ? { role: 'free', trial_ends_at: new Date(Date.now() - 5 * day).toISOString(), current_period_end: null }
      : { role: 'free', trial_ends_at: null, current_period_end: null });
  }
  if (p.endsWith('muted_alerts')) {
    if (req.method === 'GET') return mutesReadFails ? json(500, { message: 'down', code: 'XX000' }) : json(200, [...muted].map((key) => ({ key })));
    if (req.method === 'POST') { const b = JSON.parse(await req.text()); net.upserts.push(b.key); muted.add(b.key); return new Response(null, { status: 201 }); }
    if (req.method === 'DELETE') { const k = (url.searchParams.get('key') ?? '').replace(/^eq\./, ''); net.deletes.push(k); muted.delete(k); return new Response(null, { status: 204 }); }
  }
  if (p.endsWith('telegram_link_codes')) { if (req.method === 'POST') { net.codeInserts++; return new Response(null, { status: 201 }); } if (req.method === 'PATCH') { net.codeBurns++; return new Response(null, { status: 204 }); } }
  if (p.endsWith('user_settings') && req.method === 'PATCH') { net.settingsUpdates++; linkLinked = false; return new Response(null, { status: 204 }); }
  if (req.method === 'GET') return json(200, []);
  return new Response(null, { status: 201 });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });
const standIn = globalThis.fetch;
beforeEach(() => { assert.equal(globalThis.fetch, standIn, 'the fetch stand-in is not installed'); plan = 'pro'; muted = new Set(); mutesReadFails = false; linkLinked = true; net.upserts = []; net.deletes = []; net.codeInserts = 0; net.codeBurns = 0; net.settingsUpdates = 0; net.planReads = 0; net.stray = []; });

const { POST: PREFS } = await import('../app/api/alert-prefs/route.ts');
const { POST: LINK, DELETE: UNLINK } = await import('../app/api/telegram/link-code/route.ts');
const { COINS } = await import('../lib/coins.ts');
const { ARENA_TFS } = await import('../lib/limits.ts');
const COIN_IDS = [...COINS] as string[], TF_IDS = [...ARENA_TFS] as string[];

/* the mutes of an account that has `coinsOn` coins and `tfsOn` timeframes switched ON: every other key of the group is muted */
function accountWith(coinsOn: number, tfsOn: number, extra: string[] = []) {
  muted = new Set([...COIN_IDS.slice(coinsOn).map((c) => `coin:${c}`), ...TF_IDS.slice(tfsOn).map((f) => `ema_signal_${f}`), ...extra]);
}
const prefs = async (key: string, mutedFlag: boolean) => { const { tok } = await token(); const res = await PREFS(new NextRequest('http://localhost/api/alert-prefs', { method: 'POST', body: JSON.stringify({ key, muted: mutedFlag }), headers: { 'content-type': 'application/json', Authorization: `Bearer ${tok}` } })); const text = await res.text(); let b: Record<string, unknown> = {}; try { b = JSON.parse(text); } catch { /* not json */ } return { status: res.status, b, text }; };
const link = async (method: 'POST' | 'DELETE', withToken = true) => { const t = withToken ? await token() : null; const fn = method === 'POST' ? LINK : UNLINK; const res = await fn(new NextRequest('http://localhost/api/telegram/link-code', { method, headers: t ? { Authorization: `Bearer ${t.tok}` } : {} })); const text = await res.text(); let b: Record<string, unknown> = {}; try { b = JSON.parse(text); } catch { /* not json */ } return { status: res.status, b, text }; };

test('A0. CONTROL: the stand-in knows more than ten coins and exactly eight timeframes, and a request really reaches the route', async () => {
  assert.ok(COIN_IDS.length > 12, `only ${COIN_IDS.length} coins: the cap cannot be exercised`); assert.equal(TF_IDS.length, 8);
  accountWith(2, 2); const r = await prefs(`coin:${COIN_IDS[5]}`, false); assert.equal(r.status, 200, r.text); assert.deepEqual(net.deletes, [`coin:${COIN_IDS[5]}`], 'the switch-on did not reach the table');
});

test('A1. a coin switched ON past the ten is refused with ALERT_COIN_CAP and the cap; with nine on it works', async () => {
  accountWith(10, 3); const x = COIN_IDS[10];
  const r = await prefs(`coin:${x}`, false); assert.equal(r.status, 400, r.text); assert.deepEqual(r.b, { ok: false, error: 'ALERT_COIN_CAP', cap: 10 }); assert.deepEqual(net.deletes, [], 'a refused switch must not change anything'); assert.ok(muted.has(`coin:${x}`));
  accountWith(9, 3); const ok = await prefs(`coin:${x}`, false); assert.equal(ok.status, 200, ok.text); assert.deepEqual(ok.b, { ok: true }); assert.deepEqual(net.deletes, [`coin:${x}`]);
});

test('A2. a timeframe switched ON past the three is refused with ALERT_TF_CAP and the cap; with two on it works', async () => {
  accountWith(3, 3); const x = TF_IDS[3];
  const r = await prefs(`ema_signal_${x}`, false); assert.equal(r.status, 400, r.text); assert.deepEqual(r.b, { ok: false, error: 'ALERT_TF_CAP', cap: 3 }); assert.deepEqual(net.deletes, []);
  accountWith(3, 2); const ok = await prefs(`ema_signal_${x}`, false); assert.equal(ok.status, 200, ok.text); assert.deepEqual(net.deletes, [`ema_signal_${x}`]);
});

test('A3. only off -> on is refused: turning one OFF at the cap works, an already-on key is idempotent, an account over the cap can turn things off but not one more on', async () => {
  accountWith(10, 3);
  const off = await prefs(`coin:${COIN_IDS[0]}`, true); assert.equal(off.status, 200, off.text); assert.deepEqual(net.upserts, [`coin:${COIN_IDS[0]}`], 'turning off at the cap must write the mute');
  const offTf = await prefs(`ema_signal_${TF_IDS[0]}`, true); assert.equal(offTf.status, 200, offTf.text);
  accountWith(10, 3); net.deletes = []; const again = await prefs(`coin:${COIN_IDS[0]}`, false); assert.equal(again.status, 200, 'a coin that is already on must not be refused: ' + again.text); assert.deepEqual(again.b, { ok: true });
  accountWith(10, 3); const mutedAgain = await prefs('coin:' + COIN_IDS[10], true); assert.equal(mutedAgain.status, 200, 'muting a coin that is already off, at the cap, must not be refused: ' + mutedAgain.text);
  accountWith(12, 3); const over = await prefs(`coin:${COIN_IDS[12]}`, false); assert.equal(over.status, 400, 'an account over the cap gets one more on: ' + over.text); assert.equal(over.b.error, 'ALERT_COIN_CAP');
  const overOff = await prefs(`coin:${COIN_IDS[1]}`, true); assert.equal(overOff.status, 200, 'an account over the cap cannot turn one OFF: ' + overOff.text);
});

test('A4. keys outside the two groups are never refused at the cap; coins and timeframes are counted apart', async () => {
  accountWith(10, 3);
  for (const k of ['seeded:coins', 'seeded:ema_signal_tfs', 'dir:long', 'rsi', 'squeeze', 'coin:zzz', 'ema_signal_7w']) { const r = await prefs(k, false); assert.equal(r.status, 200, `${k}: ${r.text}`); assert.deepEqual(r.b, { ok: true }, k); }
  accountWith(10, 3, ['coin:zzz', 'ema_signal_7w']); for (const k of ['coin:zzz', 'ema_signal_7w']) { const r = await prefs(k, false); assert.equal(r.status, 200, 'an unknown id was counted against the cap: ' + k + ' ' + r.text); }
  accountWith(10, 0); const tfFree = await prefs(`ema_signal_${TF_IDS[0]}`, false); assert.equal(tfFree.status, 200, 'ten coins on must not stop a timeframe: ' + tfFree.text);
  accountWith(0, 3); const coinFree = await prefs(`coin:${COIN_IDS[0]}`, false); assert.equal(coinFree.status, 200, 'three timeframes on must not stop a coin: ' + coinFree.text);
});

test('A5. a failed read of the mutes never blocks the switch', async () => {
  accountWith(10, 3); mutesReadFails = true; const r = await prefs(`coin:${COIN_IDS[10]}`, false); assert.equal(r.status, 200, r.text); assert.deepEqual(r.b, { ok: true }); assert.deepEqual(net.deletes, [`coin:${COIN_IDS[10]}`]);
});

test('A6. the Alerts page words the two refusals in its own sentences and a 403 as the lock card; the server sends no English sentence for them', () => {
  const page = readFileSync(new URL('../app/(main)/alerts/page.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(/d\.error === 'ALERT_COIN_CAP' \? t\('ALERTS_COIN_CAP_REACHED_MSG', \{ cap: Number\(d\.cap\) \|\| ALERT_COIN_CAP \}\)/.test(page) && /d\.error === 'ALERT_TF_CAP' \? t\('ALERTS_TF_CAP_REACHED_MSG', \{ cap: Number\(d\.cap\) \|\| ALERT_TF_CAP \}\)/.test(page), 'the page does not word the two cap refusals');
  assert.ok(/const known = said === t\('ALERTS_ERR_SIGN_IN'\) \|\| said === t\('ALERTS_COIN_CAP_REACHED_MSG', \{ cap: ALERT_COIN_CAP \}\) \|\| said === t\('ALERTS_TF_CAP_REACHED_MSG', \{ cap: ALERT_TF_CAP \}\)/.test(page), 'the sentence is not allowed through to the screen');
  assert.ok(/res\.status === 403 && d\.error === 'PRO_REQUIRED'\) \{ setLinkError\(t\('ALERTS_LOCKED_FEATURE_DESC'\)\)/.test(page), 'a 403 is not worded as the lock card');
  const en = JSON.parse(readFileSync(new URL('../lib/labelDefaults.en.json', import.meta.url), 'utf8')) as Record<string, string>;
  for (const k of ['ALERTS_COIN_CAP_REACHED_MSG', 'ALERTS_TF_CAP_REACHED_MSG', 'ALERTS_LOCKED_FEATURE_DESC']) assert.ok(en[k], `${k} has no English default`);
  assert.ok(/\{cap\}/.test(en.ALERTS_COIN_CAP_REACHED_MSG) && /\{cap\}/.test(en.ALERTS_TF_CAP_REACHED_MSG), 'the cap sentences lost their {cap}');
});

test('L1. link-code: Free is refused and writes nothing; a trial and Pro get a code; an expired trial is refused; signed out is 401 before any plan read', async () => {
  plan = 'free'; const f = await link('POST'); assert.equal(f.status, 403, f.text); assert.equal(f.b.error, 'PRO_REQUIRED'); assert.ok(!('code' in f.b)); assert.equal(net.codeInserts, 0, 'a Free account got a code row'); assert.equal(net.codeBurns, 0);
  plan = 'expired-trial'; const e = await link('POST'); assert.equal(e.status, 403, e.text); assert.equal(e.b.error, 'PRO_REQUIRED'); assert.equal(net.codeInserts, 0);
  plan = 'trial'; const t = await link('POST'); assert.equal(t.status, 200, t.text); assert.equal(typeof t.b.code, 'string'); assert.equal(t.b.expires_in_seconds, 600); assert.equal(net.codeInserts, 1);
  plan = 'pro'; const p = await link('POST'); assert.equal(p.status, 200, p.text); assert.equal(typeof p.b.code, 'string'); assert.equal(net.codeInserts, 2);
  net.planReads = 0; const anon = await link('POST', false); assert.equal(anon.status, 401); assert.equal(net.planReads, 0, 'the plan was read for a signed-out call');
  assert.deepEqual(net.stray, [], 'a request left the stand-in');
});

test('L2. FINDING: a failed plan read must not be reported as "Telegram alerts are a Pro feature"', async () => {
  plan = 'read-fails'; const r = await link('POST');
  assert.equal(net.codeInserts, 0, 'a code was issued although the plan could not be read (fail closed is right)');
  assert.notEqual(r.b.error, 'PRO_REQUIRED', 'FINDING: the plan read failed and the answer is 403 PRO_REQUIRED, so a paying account is told it is not Pro (the page shows the lock card sentence). getEntitlementStatus() exists for exactly this: "unknown" should answer a retryable error, not a plan claim');
});

test('L3. disconnecting is not Pro-gated: a Free account that was linked before can still unlink', async () => {
  plan = 'free'; const r = await link('DELETE'); assert.equal(r.status, 200, r.text); assert.equal(net.settingsUpdates, 1, 'the chat id was not cleared'); assert.equal(linkLinked, false);
  assert.equal(net.planReads, 0, 'the unlink reads the plan');
  const src = readFileSync(new URL('../app/api/telegram/link-code/route.ts', import.meta.url), 'utf8'); const del = src.slice(src.indexOf('export async function DELETE')); assert.ok(!/hasProFeatures/.test(del), 'the DELETE handler checks the plan');
});
