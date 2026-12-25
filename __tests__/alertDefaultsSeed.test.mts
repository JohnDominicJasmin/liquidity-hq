/* QA, rows 114 and 120 (Q2, Q8): THE DEFAULT ALERT MUTES. WRITTEN RULE (commit e53ae297c, lib/alertDefaults.ts header): at the first push subscribe, the Telegram link and the Alerts page the server writes the default mutes (every coin outside the free ones, every EMA timeframe outside 1h/4h/1d) together with their `seeded:` markers in one batch; a set already marked is never written again, so the person's own later choices stay; the marker is written with its set, never alone; a failed write is a failure answer, never a list that says coins are off.
 *   A1 a first call (nothing stored): the non-free coins and the EMA timeframes other than 1h, 4h, 1d are muted, the free coins and 1h, 4h, 1d are not, both markers are stored, in ONE write
 *   A2 a second call after the person turned a muted coin on (its mute row removed): NO write, the coin is not muted again
 *   A3 one set already marked: only the other set is written
 *   A4 a refused write: ok false, nothing stored, no marker; the next call writes the whole set
 *   A5 the Alerts page's call (alert-prefs, seedDefaults) answers 503 ok false when the write fails, and ok true with the stored mutes when it works
 * The REAL lib and route run; only the network is a stand-in (the muted table in memory and the account read). WHAT IT CANNOT PROVE: the database's own constraints, or the push and Telegram call sites (pushSubscribe2802 reaches the first). */
import test, { after, beforeEach } from 'node:test';
import { register } from 'node:module';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';

const sentryStub = 'export const captureException = () => {}; export default { captureException };';
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(specifier, context, next) { if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(sentryStub)}), shortCircuit: true }; return next(specifier, context); }`));
const SUPABASE = 'http://supabase.invalid';
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'placeholder-anon'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'placeholder-service';
const UID = '77777777-7777-4777-8777-777777777777', TOKEN = 'qa-token';
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const world = { muted: [] as Array<{ user_id: string; key: string }>, writes: [] as string[], failWrite: false, stray: [] as string[] };
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init); const url = new URL(req.url), p = url.pathname, m = req.method;
  if (url.origin !== SUPABASE) { world.stray.push(url.host); throw new Error(`stray request ${req.url}`); }
  if (p === '/auth/v1/user') return json(200, { id: UID, email: 'qa@example.test', aud: 'authenticated', role: 'authenticated' });
  if (p.endsWith('user_status')) return json(200, [{ banned: false }]);
  if (p.endsWith('muted_alerts')) {
    const uid = url.searchParams.get('user_id')?.replace(/^eq\./, '');
    if (m === 'GET') return json(200, world.muted.filter((r) => uid === undefined || r.user_id === uid).map((r) => ({ key: r.key })));
    const body = JSON.parse(await req.text()) as Array<{ user_id: string; key: string }> | { user_id: string; key: string }; world.writes.push(`${m} ${url.search} rows=${([] as unknown[]).concat(body).length}`);
    if (world.failWrite) return json(500, { code: 'XX000', message: 'write refused' });
    for (const row of ([] as Array<{ user_id: string; key: string }>).concat(body)) if (!world.muted.some((r) => r.user_id === row.user_id && r.key === row.key)) world.muted.push({ user_id: row.user_id, key: row.key });
    return new Response(null, { status: 201 });
  }
  world.stray.push(`${m} ${p}`); return json(200, []);
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });

const libP = import('../lib/alertDefaults.ts'); const coinsP = import('../lib/coins.ts'); const gateP = import('../lib/signalCoinGate.ts'); const routeP = import('../app/api/alert-prefs/route.ts');
beforeEach(() => { world.muted = []; world.writes = []; world.failWrite = false; world.stray = []; });
const keys = () => world.muted.map((r) => r.key).sort();
const WANT_COINS = async () => { const { COINS } = await coinsP; const { FREE_SIGNAL_COINS } = await gateP; return { muted: COINS.filter((c: string) => !(FREE_SIGNAL_COINS as readonly string[]).includes(c)).map((c: string) => `coin:${c}`), free: [...FREE_SIGNAL_COINS].map((c) => `coin:${c}`) }; };
const WANT_TFS = { muted: ['1m', '5m', '15m', '30m', '2h'].map((t) => `ema_signal_${t}`), on: ['1h', '4h', '1d'].map((t) => `ema_signal_${t}`) };

test('A1. a first call mutes the non-free coins and the EMA timeframes outside 1h/4h/1d, writes both markers, in one write', async () => {
  const { seedAlertDefaults } = await libP; const r = await seedAlertDefaults(UID); const c = await WANT_COINS();
  assert.equal(r.ok, true); for (const k of [...c.muted, ...WANT_TFS.muted, 'seeded:coins', 'seeded:ema_signal_tfs']) assert.ok(keys().includes(k), `missing ${k}`);
  for (const k of [...c.free, ...WANT_TFS.on]) assert.ok(!keys().includes(k), `${k} must not be muted by default`);
  assert.equal(world.writes.length, 1, `one batch write expected: ${world.writes}`); assert.deepEqual(world.stray, [], 'CONTROL: the stand-in answered everything'); assert.ok(c.muted.length >= 5, 'CONTROL: the coin list gave non-free coins');
});
test('A2. a second call after the person turned a coin on writes nothing and does not mute it again', async () => {
  const { seedAlertDefaults } = await libP; await seedAlertDefaults(UID); const c = await WANT_COINS(); const mine = c.muted[0];
  world.muted = world.muted.filter((r) => r.key !== mine); world.writes = [];   /* the person turned this coin on: its mute row is gone, the markers stay */
  const r = await seedAlertDefaults(UID);
  assert.equal(r.ok, true); assert.deepEqual(world.writes, [], 'a set already marked was written again'); assert.ok(!keys().includes(mine), `${mine} was muted again over the person's choice`);
});
test('A3. one set already marked: only the other set is written', async () => {
  const { seedAlertDefaults } = await libP; world.muted = [{ user_id: UID, key: 'seeded:coins' }];
  await seedAlertDefaults(UID); assert.equal(world.writes.length, 1); assert.ok(keys().includes('seeded:ema_signal_tfs')); assert.ok(!keys().some((k) => k.startsWith('coin:')), 'the coin set was written although it was marked');
});
test('A4. a refused write is ok false, stores nothing (no marker), and the next call writes the whole set', async () => {
  const { seedAlertDefaults } = await libP; world.failWrite = true; const r = await seedAlertDefaults(UID);
  assert.equal(r.ok, false); assert.deepEqual(world.muted, [], 'something (a marker?) was stored although the write was refused');
  world.failWrite = false; world.writes = []; const r2 = await seedAlertDefaults(UID); assert.equal(r2.ok, true); assert.ok(keys().includes('seeded:coins') && keys().includes('seeded:ema_signal_tfs'));
});
test('A5. the Alerts page call: 503 ok false when the write fails, 200 ok true with the stored mutes when it works', async () => {
  const { POST } = await routeP; const post = () => POST(new NextRequest('http://localhost/api/alert-prefs', { method: 'POST', body: JSON.stringify({ seedDefaults: true }), headers: { 'content-type': 'application/json', Authorization: `Bearer ${TOKEN}` } }));
  world.failWrite = true; const bad = await post(); const badBody = await bad.json() as { ok?: boolean; muted?: string[] };
  assert.equal(bad.status, 503); assert.equal(badBody.ok, false); assert.equal(badBody.muted, undefined, 'a failed write answered with a list of muted coins');
  world.failWrite = false; const good = await post(); const goodBody = await good.json() as { ok?: boolean; muted?: string[] };
  assert.equal(good.status, 200); assert.equal(goodBody.ok, true); assert.ok(goodBody.muted?.includes('seeded:coins') && goodBody.muted.some((k) => k.startsWith('coin:')), JSON.stringify(goodBody).slice(0, 200));
});
