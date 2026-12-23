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
test('W1. the client\'s storage shifts ONLY the session key and passes every key through to localStorage unchanged', () => {
  const src = read('lib/supabase.ts');
  assert.match(src, /getItem:\s*\(k: string\)[^=]*=>\s*\{ try \{ const v = window\.localStorage\.getItem\(k\); return isSessionStorageKey\(k\) \? shiftSessionForClock\(v, clockSkewMs\(\)\) : v; \}/, 'getItem no longer shifts only the session key');
  assert.match(src, /setItem:\s*\(k: string, v: string\)[^=]*=>\s*\{ try \{ window\.localStorage\.setItem\(k, v\); \}/, 'setItem no longer writes the value exactly as given under the same key');
  assert.match(src, /removeItem:\s*\(k: string\)[^=]*=>\s*\{ try \{ window\.localStorage\.removeItem\(k\); \}/, 'removeItem no longer removes the same key');
  assert.ok(!/storageKey|persistSession|flowType|detectSessionInUrl/.test(/createClient\(url, key, (\{[^;]*\})\)/.exec(src)?.[1] ?? 'MISSING'), 'the client options carry a storageKey / persistSession / flowType / detectSessionInUrl: noStoredSession() reads the default key and must be re-derived');
});
test('W2. the clock is measured from the server\'s own answers: every read and write that comes back, and a fresh token', () => {
  const src = read('lib/supabase.ts');
  assert.match(src, /noteServerDateHeader\(res\.headers\.get\('date'\)\)/, 'the Date header of an answer is no longer read');
  assert.match(src, /noteServerTime\(\(b\.expires_at - b\.expires_in\) \* 1000, arrivedAt\)/, 'a token answer no longer gives the server time (expires_at - expires_in)');
  assert.equal((src.match(/observeServerClock\(input, res\)/g) ?? []).length, 2, 'observeServerClock must be applied to BOTH the write path and the read path');
});
test('W3. the plan and the trial are judged by the server\'s clock, not the device\'s', () => {
  const src = read('components/AuthProvider.tsx').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.match(src, /import \{ serverNow \} from '@\/lib\/serverClock'/);
  assert.match(src, /planKindOfRow\(data, serverNow\(\)\)/, 'the paid period is judged by the device clock again');
  const at = src.indexOf('if (trialEndsAt === null) return;'); assert.ok(at > 0, 'CONTROL: the trial-end effect was not found');
  const eff = src.slice(at, src.indexOf('[trialEndsAt]);', at));
  assert.ok(!/Date\.now\(\)/.test(eff), 'the trial-end effect reads the device clock');
  assert.ok(/setClock\(serverNow\(\)\)/.test(eff));
});
