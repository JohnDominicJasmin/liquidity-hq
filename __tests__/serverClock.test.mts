/**
 * lib/serverClock.ts (#3530): a Pro customer whose DEVICE clock runs ahead must not be signed out.
 *
 * The sign-in library compares the stored token's expiry (a SERVER time) with the device's Date.now(). With a device an hour or more ahead every token read as expired, so it was
 * refreshed on every read, the refresh token rotated, the next load's refresh was refused and the person was signed out (QA probe on live: about +1 h is the limit, 4 of 4 loads
 * at +1.5 h; behind is harmless). The fix measures ONE number, device minus server, from the server's own answers and moves the stored `expires_at` by it on READ.
 *
 * What is pinned here, each with a control that fails if the thing it measures is wrong:
 *   S  shiftSessionForClock: skew 0 returns the SAME string (a correct clock behaves exactly as before); a skew moves expires_at to exp + skew/1000, computed from the token's own exp,
 *      so applying it to its own output gives the same answer (nothing is shifted twice); anything that is not a session is returned untouched.
 *   N  noteServerTime / noteServerDateHeader: under SKEW_IGNORE_MS (60 s) the skew is 0; over it the skew is device minus server (ahead positive, behind negative); a bad number or a
 *      missing / unreadable header changes nothing; a later answer replaces the number (a corrected clock is right again on the next answer).
 *   K  isSessionStorageKey: the session key only, never the code verifier or the user copy.
 *   W  the wiring (source pins): the client's storage shifts ONLY the session key and passes every key through unchanged; the plan and the trial are judged by serverNow().
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SKEW_IGNORE_MS, clockSkewMs, isSessionStorageKey, noteServerDateHeader, noteServerTime, resetServerClock, serverNow, shiftSessionForClock } from '../lib/serverClock.ts';

const b64url = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (exp: number | undefined) => `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url(exp === undefined ? { sub: 'u' } : { sub: 'u', exp })}.sig`;
const session = (exp: number | undefined, extra: Record<string, unknown> = {}) => JSON.stringify({ access_token: jwt(exp), refresh_token: 'r1', expires_in: 3600, expires_at: 1, token_type: 'bearer', user: { id: 'u' }, ...extra });
const EXP = 1_800_000_000;
const HOUR = 3_600_000;

test('CONTROL: the helpers build what they claim (a three-part token whose middle part carries exp)', () => {
  const t = jwt(EXP); assert.equal(t.split('.').length, 3);
  assert.equal((JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString()) as { exp: number }).exp, EXP);
  assert.equal((JSON.parse(session(EXP)) as { access_token: string }).access_token, t);
});

test('S1. skew 0 returns the input exactly as stored (the same string), whatever it is', () => {
  const raw = session(EXP);
  assert.equal(shiftSessionForClock(raw, 0), raw);
  assert.equal(shiftSessionForClock('not json', 0), 'not json');
  assert.equal(shiftSessionForClock(null, 0), null);
});

test('S2. a skew moves expires_at to the token exp plus skew / 1000, ahead and behind, and touches nothing else', () => {
  const raw = session(EXP);
  for (const skew of [2 * HOUR, 90 * 60_000, -2 * HOUR, 72 * HOUR]) {
    const out = JSON.parse(shiftSessionForClock(raw, skew)!) as Record<string, unknown>;
    assert.equal(out.expires_at, Math.round(EXP + skew / 1000), `skew ${skew}`);
    const before = JSON.parse(raw) as Record<string, unknown>;
    for (const k of Object.keys(before)) if (k !== 'expires_at') assert.deepEqual(out[k], before[k], `${k} changed`);
  }
  assert.notEqual(shiftSessionForClock(raw, HOUR), raw, 'CONTROL: a non-zero skew must change the stored value');
});

test('S3. computed from the token exp, never from the stored expires_at: applying it to its own output gives the same answer (nothing is shifted twice)', () => {
  const raw = session(EXP, { expires_at: 12345 });
  const once = shiftSessionForClock(raw, 2 * HOUR)!;
  const twice = shiftSessionForClock(once, 2 * HOUR)!;
  assert.equal(twice, once);
  assert.equal((JSON.parse(once) as { expires_at: number }).expires_at, EXP + 7200, 'the stored expires_at (12345) was used instead of the token exp');
});

test('S4. anything that is not a session is returned untouched: no token, a token with no exp, a token that is not a JWT, a non-object, invalid JSON', () => {
  const cases = [JSON.stringify({ foo: 1 }), session(undefined), JSON.stringify({ access_token: 'abc' }), JSON.stringify({ access_token: 12 }), '"text"', '12', 'null', '{broken'];
  for (const raw of cases) assert.equal(shiftSessionForClock(raw, 2 * HOUR), raw, raw);
  assert.equal(shiftSessionForClock(null, 2 * HOUR), null);
});

test('N1. under 60 s the skew is zero; at 60 s and over it is device minus server (ahead positive, behind negative)', () => {
  resetServerClock();
  noteServerTime(1_000_000, 1_000_000 + SKEW_IGNORE_MS - 1); assert.equal(clockSkewMs(), 0);
  noteServerTime(1_000_000, 1_000_000 - (SKEW_IGNORE_MS - 1)); assert.equal(clockSkewMs(), 0);
  noteServerTime(1_000_000, 1_000_000 + SKEW_IGNORE_MS); assert.equal(clockSkewMs(), SKEW_IGNORE_MS);
  noteServerTime(1_000_000, 1_000_000 + 2 * HOUR); assert.equal(clockSkewMs(), 2 * HOUR);
  noteServerTime(1_000_000, 1_000_000 - 3 * HOUR); assert.equal(clockSkewMs(), -3 * HOUR);
  resetServerClock(); assert.equal(clockSkewMs(), 0, 'reset forgets the measurement');
});

test('N2. a later answer replaces the number: a person who corrects the clock is right again on the next answer', () => {
  resetServerClock();
  noteServerTime(5_000_000, 5_000_000 + 2 * HOUR); assert.equal(clockSkewMs(), 2 * HOUR);
  noteServerTime(5_000_000, 5_000_000 + 5_000); assert.equal(clockSkewMs(), 0);
  resetServerClock();
});

test('N3. a number that is not finite changes nothing', () => {
  resetServerClock(); noteServerTime(1_000_000, 1_000_000 + 2 * HOUR);
  noteServerTime(Number.NaN, 1); noteServerTime(1, Number.POSITIVE_INFINITY); noteServerTime(Number.NEGATIVE_INFINITY, 1);
  assert.equal(clockSkewMs(), 2 * HOUR); resetServerClock();
});

test('N4. an HTTP Date header: read to the second, a missing or unreadable one changes nothing', () => {
  resetServerClock();
  const server = Date.UTC(2026, 11, 23, 12, 0, 0);
  noteServerDateHeader(new Date(server).toUTCString(), server + 2 * HOUR); assert.equal(clockSkewMs(), 2 * HOUR);
  noteServerDateHeader(null, server + 9 * HOUR); noteServerDateHeader(undefined, server + 9 * HOUR); noteServerDateHeader('', server + 9 * HOUR); noteServerDateHeader('not a date', server + 9 * HOUR);
  assert.equal(clockSkewMs(), 2 * HOUR, 'an unreadable header must not move the number');
  resetServerClock();
});

test('N5. serverNow() is the device time minus the skew; with no skew it is the device time', () => {
  resetServerClock(); assert.equal(serverNow(1234), 1234);
  noteServerTime(0, 2 * HOUR); assert.equal(serverNow(10 * HOUR), 8 * HOUR);
  noteServerTime(2 * HOUR, 0); assert.equal(serverNow(10 * HOUR), 12 * HOUR, 'behind: the server is later than the device');
  resetServerClock();
});

test('K1. isSessionStorageKey: the session key only, never the code verifier or the user copy', () => {
  assert.equal(isSessionStorageKey('sb-abcdefg-auth-token'), true);
  assert.equal(isSessionStorageKey('sb-abc-def-auth-token'), true);
  for (const k of ['sb-abcdefg-auth-token-code-verifier', 'sb-abcdefg-auth-token-user', 'lhq_lang_v1', 'sb--auth-token', 'auth-token', 'xsb-a-auth-token ']) assert.equal(isSessionStorageKey(k), false, k);
});

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
test('W1. the client\'s storage shifts ONLY the session key, passes every other key to localStorage unchanged, and keeps a sign-in in memory when a later write fails', () => {
  const src = read('lib/supabase.ts');
  assert.match(src, /getItem: \(k\) => \{ let v: string \| null; if \(mem\.has\(k\)\) v = mem\.get\(k\) \?\? null; else \{ try \{ v = window\.localStorage\.getItem\(k\); \} catch \{ v = null; \} \} return isSessionStorageKey\(k\) \? shiftSessionForClock\(v, clockSkewMs\(\)\) : v; \}/, 'getItem no longer reads the key as given and shifts only the session key');
  assert.match(src, /setItem: \(k, v\) => \{ try \{ window\.localStorage\.setItem\(k, v\); mem\.delete\(k\); \} catch \{ mem\.set\(k, v\); \} \}/, 'setItem no longer writes the value exactly as given, or no longer keeps it in memory when the write throws');
  assert.match(src, /removeItem: \(k\) => \{ mem\.delete\(k\); try \{ window\.localStorage\.removeItem\(k\); \}/, 'removeItem no longer removes the same key');
  assert.match(src, /try \{ window\.localStorage\.setItem\('lhq_storage_probe', '1'\); window\.localStorage\.removeItem\('lhq_storage_probe'\); \} catch \{ return undefined; \}/, 'storage that cannot be written no longer falls back to the library\'s own default');
  const m = /createClient\(url, key, (\{[^;]*\})\)/.exec(src);
  assert.ok(m, 'the createClient call was not found');
  assert.ok(!/storageKey|persistSession|flowType|detectSessionInUrl/.test(m[1]), 'the client options carry a storageKey / persistSession / flowType / detectSessionInUrl: noStoredSession() reads the default key and must be re-derived');
  assert.match(src, /if \(!_client\) \{\s*const storage = ownStorage\(\);/, 'the storage is built on every call again (the probe write wakes the other tabs)');
});
test('W2. the clock is measured from the server\'s own answers on BOTH fetch paths: a database or sign-in answer, a round trip under 10 s, and a fresh token', () => {
  const src = read('lib/supabase.ts');
  assert.equal((src.match(/observeServerClock\(input, res, sentAt\)/g) ?? []).length, 2, 'observeServerClock must be applied to BOTH the write path and the read path');
  assert.match(src, /if \(!url\.includes\('\/rest\/v1\/'\) && !url\.includes\('\/auth\/v1\/'\)\) return res;/, 'an answer from any other host is counted again');
  assert.match(src, /arrivedAt - startedAt >= SERVER_CLOCK_MAX_ROUNDTRIP_MS\) return res;/, 'a slow answer is counted again');
  assert.match(src, /noteServerDateHeader\(res\.headers\.get\('date'\), arrivedAt\)/, 'the Date header of an answer is no longer read');
  assert.match(src, /noteServerTime\(\(b\.expires_at - b\.expires_in\) \* 1000, arrivedAt\)/, 'a token answer no longer gives the server time (expires_at - expires_in)');
});
test('W3. the plan and the trial are judged by the server\'s clock, not the device\'s', () => {
  const src = strip(read('components/AuthProvider.tsx'));
  assert.match(src, /import \{ serverNow \} from '@\/lib\/serverClock'/);
  assert.match(src, /planKindOfRow\(data, serverNow\(\)\)/, 'the paid period is judged by the device clock again');
  const at = src.indexOf('if (trialEndsAt === null) return;'); assert.ok(at > 0, 'CONTROL: the trial-end effect was not found');
  const eff = src.slice(at, src.indexOf('[trialEndsAt]);', at));
  assert.ok(!/Date\.now\(\)/.test(eff), 'the trial-end effect reads the device clock');
  assert.ok(/setClock\(serverNow\(\)\)/.test(eff));
});
test('W4. what the person is TOLD about the trial and the plan is judged by the server\'s clock too: TrialBanner, TrialEndedNotice and PlanBadge use useServerNow', () => {
  for (const c of ['TrialBanner', 'TrialEndedNotice', 'PlanBadge']) {
    const src = strip(read(`components/${c}.tsx`));
    assert.match(src, /import \{ useServerNow \} from '@\/lib\/useNow'/, `${c} no longer imports useServerNow`);
    assert.match(src, /const now = useServerNow\(60_000\)/, `${c} reads the device clock for the trial again`);
    assert.ok(!/useNow\(/.test(src.replace(/useServerNow\(/g, '')), `${c} still calls useNow`);
  }
  const hook = strip(read('lib/useNow.ts'));
  assert.match(hook, /return useNow\(intervalMs\) - clockSkewMs\(\);/, 'useServerNow no longer subtracts the measured skew');
});

/* B: the BEHAVIOUR of the observer, through the real fetchWithDeadline over a stand-in fetch. Date.now is moved by the stand-in so a "slow" answer is slow by the DEVICE clock. */
const { fetchWithDeadline, SERVER_CLOCK_MAX_ROUNDTRIP_MS } = await import('../lib/supabase.ts');
const realFetch = globalThis.fetch; const realNow = Date.now.bind(Date);
let offset = 0; Date.now = () => realNow() + offset;
process.on('exit', () => { globalThis.fetch = realFetch; Date.now = realNow; });
const answer = (url: string, o: { serverMs: number; body?: unknown; status?: number; takes?: number }) => {
  globalThis.fetch = (async () => { offset += o.takes ?? 0; return new Response(o.body === undefined ? '[]' : JSON.stringify(o.body), { status: o.status ?? 200, headers: { 'content-type': 'application/json', date: new Date(o.serverMs).toUTCString() } }); }) as typeof fetch;
  return url;
};
const ahead = (ms: number) => Math.abs(clockSkewMs() - ms) < 2_000;
for (const method of ['GET', 'POST'] as const) {
  test(`B1. (${method}) a database answer whose Date is 2 h behind the device sets the skew to about +2 h; a correct one sets it back to 0`, async () => {
    resetServerClock();
    const u = answer('https://p.supabase.co/rest/v1/t', { serverMs: realNow() + offset - 2 * HOUR });
    await fetchWithDeadline(u, { method }); assert.ok(ahead(2 * HOUR), `skew ${clockSkewMs()}`);
    answer(u, { serverMs: realNow() + offset }); await fetchWithDeadline(u, { method }); assert.equal(clockSkewMs(), 0);
    resetServerClock();
  });
  test(`B2. (${method}) an answer from any other address is ignored (a cache or a third party can carry any Date)`, async () => {
    resetServerClock();
    const u = answer('https://example.com/api/other', { serverMs: realNow() + offset - 5 * HOUR });
    await fetchWithDeadline(u, { method }); assert.equal(clockSkewMs(), 0);
  });
  test(`B3. (${method}) an answer that took 10 s or more by the device clock is ignored (a laptop that slept would read as hours ahead); one just under counts`, async () => {
    resetServerClock();
    const u = answer('https://p.supabase.co/rest/v1/t', { serverMs: realNow() + offset - 2 * HOUR, takes: SERVER_CLOCK_MAX_ROUNDTRIP_MS });
    await fetchWithDeadline(u, { method }); assert.equal(clockSkewMs(), 0, 'a slow answer was counted');
    answer(u, { serverMs: realNow() + offset - 2 * HOUR, takes: SERVER_CLOCK_MAX_ROUNDTRIP_MS - 500 });
    await fetchWithDeadline(u, { method }); assert.ok(Math.abs(clockSkewMs() - 2 * HOUR) < SERVER_CLOCK_MAX_ROUNDTRIP_MS + 2_000, `a fast answer was not counted: ${clockSkewMs()}`);   /* the answer took 9.5 s by the device clock, so the skew reads 2 h + 9.5 s */
    resetServerClock();
  });
}
test('B4. a token answer gives the server time as expires_at minus expires_in, and a token answer that is not JSON changes nothing', async () => {
  resetServerClock();
  const serverNowMs = realNow() + offset - 2 * HOUR; const exp = Math.floor(serverNowMs / 1000) + 3600;
  const u = answer('https://p.supabase.co/auth/v1/token?grant_type=refresh_token', { serverMs: serverNowMs - 10 * HOUR, body: { access_token: 'a', expires_at: exp, expires_in: 3600 } });
  await fetchWithDeadline(u, { method: 'POST' }); await new Promise((r) => setTimeout(r, 30));
  assert.ok(ahead(2 * HOUR), `the token's own times were not used (the Date header said 12 h): ${clockSkewMs()}`);
  resetServerClock();
  globalThis.fetch = (async () => new Response('not json', { status: 200, headers: { date: new Date(realNow() + offset).toUTCString() } })) as typeof fetch;
  await fetchWithDeadline(u, { method: 'POST' }); await new Promise((r) => setTimeout(r, 30)); assert.equal(clockSkewMs(), 0);
});
test('B5. an answer that FAILED (an error status) still carries the server time: the Date header counts, the token body does not', async () => {
  resetServerClock();
  const u = answer('https://p.supabase.co/auth/v1/token?grant_type=refresh_token', { serverMs: realNow() + offset - 2 * HOUR, status: 400, body: { error: 'invalid_grant' } });
  await fetchWithDeadline(u, { method: 'POST' }); await new Promise((r) => setTimeout(r, 30));
  assert.ok(ahead(2 * HOUR), `a 400 answer's Date was not used: ${clockSkewMs()}`);
  resetServerClock();
});
