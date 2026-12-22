/* QA: PR #3473 (QA matrix, tracker #3454 line 8): the Edit settings box accepted numbers outside their range (SMA length 0, -5, 4001, an empty field, Bollinger std dev 51, SAR max 1100%) and the server saved them as typed. Now the box does not apply a value outside the range and says so, the server refuses
 * (400, nothing written, the last good value stays) and a bad value saved earlier goes back to its default when the page loads.
 *   R1 isParamValueInRange over EVERY numeric setting of the whole registry (min, default, max, in between valid; one under, one over, NaN, +-Infinity, null, a string, undefined invalid; an int setting refuses a fraction)
 *   R2 invalidStrategyParams: names exactly the bad numbers; judges nothing it does not know (unknown indicator or key, a choice or on/off setting, a non-object value)
 *   R3 resetOutOfRangeParams: a bad number goes to its default, everything else is untouched, the input is not mutated, nothing wrong = the same object and an empty list
 *   R4 the REAL PATCH route over a stand-in database: every one of the matrix's invalid entries (and more) is a 400 naming the setting, with nothing written; a good body is saved; null is allowed
 *   W1 wiring: the page applies a typed number only while it is in range and shows the range line (role=alert) while it is not; a saved bad value is reset on load
 * WHAT THIS CANNOT PROVE: the box in a browser (the runner's arena-numbers sweep re-runs after this lands) or the held labels (migration 20261221f). */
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
const UID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; const EMAIL = 'qa@example.test';
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const b64u = (b: ArrayBuffer | string) => Buffer.from(typeof b === 'string' ? b : new Uint8Array(b)).toString('base64url');
const KEY = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
const JWK = { ...(await crypto.subtle.exportKey('jwk', KEY.publicKey)), kid: 'kid-1', alg: 'ES256', use: 'sig' };
async function token() {
  const now = Math.floor(Date.now() / 1000);
  const h = b64u(JSON.stringify({ alg: 'ES256', kid: 'kid-1', typ: 'JWT' }));
  const p = b64u(JSON.stringify({ sub: UID, email: EMAIL, aud: 'authenticated', role: 'authenticated', iss: `${SUPABASE}/auth/v1`, iat: now - 30, exp: now + 3600 }));
  return `${h}.${p}.${b64u(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, KEY.privateKey, new TextEncoder().encode(`${h}.${p}`)))}`;
}
const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const writes: Record<string, unknown>[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.origin !== SUPABASE) throw new Error(`stray request ${req.method} ${req.url}`);
  const p = url.pathname;
  const one = (row: unknown) => ((req.headers.get('accept') ?? '').includes('vnd.pgrst.object') ? json(200, row) : json(200, [row]));
  if (p === '/auth/v1/.well-known/jwks.json') return json(200, { keys: [JWK] });
  if (p.endsWith('user_settings')) {
    if (req.method === 'GET') return one({ user_id: UID, field_updated_at: {}, timezone: 'Asia/Manila' });
    const text = await req.text(); try { writes.push(JSON.parse(text)); } catch { /* none */ }
    return one({ user_id: UID, ...(writes[writes.length - 1] ?? {}) });
  }
  if (req.method === 'GET') return json(200, []);
  return new Response(null, { status: 201 });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });
const standIn = globalThis.fetch;
beforeEach(() => { assert.equal(globalThis.fetch, standIn, 'the fetch stand-in is not installed'); writes.length = 0; });

const { PATCH } = await import('../app/api/settings/route.ts');
const { INDICATORS } = await import('../lib/strategyRegistry.ts');
const { isParamValueInRange, isNumericSpec, invalidStrategyParams, resetOutOfRangeParams } = await import('../lib/strategyParamRange.ts');
const TOK = await token();
const patch = (body: unknown) => PATCH(new NextRequest('http://localhost/api/settings', { method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json', Authorization: `Bearer ${TOK}` } }));
const numeric = INDICATORS.flatMap((i) => i.paramSchema.filter(isNumericSpec).map((spec) => ({ id: i.id, spec })));
assert.ok(numeric.length >= 16, `CONTROL: the registry lists ${numeric.length} numeric settings (the panel offers 16)`);

test('R1. isParamValueInRange over every numeric setting of the registry', () => {
  for (const { id, spec } of numeric) {
    const tag = `${id}.${spec.key} (${spec.kind} ${spec.min}..${spec.max})`;
    for (const v of [spec.min, spec.default, spec.max, (spec.min + spec.max) / 2].map((x) => (spec.kind === 'int' ? Math.round(x) : x))) assert.equal(isParamValueInRange(spec, v), true, `${tag}: ${v} must be valid`);
    const step = spec.kind === 'int' ? 1 : Math.max(spec.min / 100, 1e-6);
    for (const v of [spec.min - step, spec.max + step, spec.min - 1000, spec.max * 10 + 1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, null, undefined, '12', '', true, [], {}]) assert.equal(isParamValueInRange(spec, v), false, `${tag}: ${String(v)} must be refused`);
    if (spec.kind === 'int' && spec.max - spec.min >= 2) assert.equal(isParamValueInRange(spec, spec.min + 0.5), false, `${tag}: a fraction of an int setting`);
    assert.equal(isParamValueInRange(spec, 0), spec.min <= 0 && spec.max >= 0, `${tag}: zero is valid only where the range holds it`);
  }
});

test('R2. invalidStrategyParams names exactly the bad numbers and judges nothing it does not know', () => {
  const sma = numeric.find((n) => n.id === 'SMA')!.spec; const boll = numeric.filter((n) => n.id === 'BOLL');
  const bad = invalidStrategyParams({ SMA: { [sma.key]: 0 }, BOLL: Object.fromEntries(boll.map((b) => [b.spec.key, b.spec.max * 10 + 1])) });
  assert.deepEqual(bad.map((b) => `${b.indicator}.${b.key}`).sort(), [`SMA.${sma.key}`, ...boll.map((b) => `BOLL.${b.spec.key}`)].sort(), 'every bad number is named');
  assert.deepEqual(bad.find((b) => b.indicator === 'SMA'), { indicator: 'SMA', key: sma.key, min: sma.min, max: sma.max }, 'with its range');
  assert.deepEqual(invalidStrategyParams({ SMA: { [sma.key]: sma.default } }), [], 'a good number');
  assert.deepEqual(invalidStrategyParams({ NOT_AN_INDICATOR: { length: -5 } }), [], 'an unknown indicator is not judged');
  assert.deepEqual(invalidStrategyParams({ SMA: { not_a_key: -5 } }), [], 'an unknown key is not judged');
  assert.deepEqual(invalidStrategyParams({ SMA: null as never, BOLL: [1, 2] as never, MACD: 'x' as never }), [], 'a value that is not an object is skipped');
  const enumSpec = INDICATORS.flatMap((i) => i.paramSchema.filter((s) => !isNumericSpec(s)).map((s) => ({ id: i.id, key: s.key })))[0];
  if (enumSpec) assert.deepEqual(invalidStrategyParams({ [enumSpec.id]: { [enumSpec.key]: -5 } }), [], 'a choice or on/off setting is not judged as a number');
});

test('R3. resetOutOfRangeParams: bad numbers go to their default, nothing else moves, the input is not mutated', () => {
  const sma = numeric.find((n) => n.id === 'SMA')!.spec; const boll = numeric.find((n) => n.id === 'BOLL')!.spec; const bollOther = numeric.filter((n) => n.id === 'BOLL').find((n) => n.spec.key !== boll.key);
  const input = { SMA: { [sma.key]: -5 }, BOLL: { [boll.key]: boll.max * 10 + 1, ...(bollOther ? { [bollOther.spec.key]: bollOther.spec.default } : {}) }, UNKNOWN: { x: -1 } } as Record<string, Record<string, string | number | boolean>>;
  const snapshot = JSON.stringify(input);
  const { params, reset } = resetOutOfRangeParams(input);
  assert.equal(JSON.stringify(input), snapshot, 'the input must not be mutated');
  assert.equal(params.SMA[sma.key], sma.default); assert.equal(params.BOLL[boll.key], boll.default); assert.deepEqual(params.UNKNOWN, { x: -1 }, 'an unknown indicator is left as it is');
  if (bollOther) assert.equal(params.BOLL[bollOther.spec.key], bollOther.spec.default, 'a good number next to a bad one is untouched');
  assert.deepEqual([...reset].sort(), [`BOLL.${boll.key}`, `SMA.${sma.key}`].sort());
  const clean = { SMA: { [sma.key]: sma.default } }; const same = resetOutOfRangeParams(clean); assert.equal(same.params, clean, 'nothing wrong = the same object'); assert.deepEqual(same.reset, []);
});

test('R4. PATCH /api/settings refuses an out-of-range number with a 400 that names it and writes nothing; a good body is saved', async () => {
  const cases: Array<[string, unknown]> = [];
  for (const { id, spec } of numeric) for (const [how, v] of [['empty as 0', 0], ['negative', -5], ['too large', spec.max * 10 + 1], ['NaN as null', null], ['a string', '12']] as const) { if (how === 'empty as 0' && spec.min <= 0) continue; cases.push([`${id}.${spec.key} ${how}`, { [id]: { [spec.key]: v } }]); }
  const frac = numeric.find((n) => n.spec.kind === 'int' && n.spec.max - n.spec.min >= 2)!; cases.push([`${frac.id}.${frac.spec.key} 12.5`, { [frac.id]: { [frac.spec.key]: frac.spec.min + 0.5 } }]);
  assert.ok(cases.length >= 60, `CONTROL: only ${cases.length} cases`);
  for (const [name, sp] of cases) {
    writes.length = 0; const res = await patch({ strategy_params: sp }); const text = await res.text();
    assert.equal(res.status, 400, `${name}: expected 400, got ${res.status} ${text.slice(0, 120)}`);
    const body = JSON.parse(text) as { error?: string; rejected?: Array<{ key: string; reason: string; min: number; max: number }> }; const ind = Object.keys(sp as object)[0]; const key = Object.keys((sp as Record<string, object>)[ind])[0];
    assert.ok(body.rejected?.some((r) => r.key === `${ind}.${key}` && r.reason === 'out_of_range'), `${name}: the setting is not named: ${text.slice(0, 160)}`);
    assert.equal(writes.length, 0, `${name}: something was written`);
  }
  const ok = numeric[0]; writes.length = 0;
  const good = await patch({ strategy_params: { [ok.id]: { [ok.spec.key]: ok.spec.default } } }); assert.equal(good.status, 200, await good.text()); assert.ok(JSON.stringify(writes).includes('strategy_params'), 'a good body is saved');
  writes.length = 0; const nul = await patch({ strategy_params: null }); assert.equal(nul.status, 200, 'null clears the setting');
  writes.length = 0; const mixed = await patch({ risk_pct: 2, strategy_params: { [ok.id]: { [ok.spec.key]: ok.spec.max * 10 + 1 } } }); assert.equal(mixed.status, 400, 'one bad number refuses the whole body'); assert.equal(writes.length, 0, 'including the good key in it');
});

test('W1. wiring: the page applies a typed number only in range, shows the range line, and resets a saved bad value on load', () => {
  const panel = read('components/StrategyPanel.tsx'); const route = read('app/api/settings/route.ts'); const page = read('app/(main)/arena/page.tsx');
  assert.match(panel, /if \(isParamValueInRange\(spec, n\)\) onChange\(n\);/, 'a typed number is applied only while it is in range');
  assert.match(panel, /const n = text\.trim\(\) !== '' \? Number\(text\) : NaN;/, 'an empty field is not a zero');
  assert.match(panel, /role="alert">\{t\('STRATEGY_PARAM_RANGE_HINT', \{ min: spec\.min, max: spec\.max \}\)\}/, 'the range line is an alert with the range');
  assert.match(route, /const bad = invalidStrategyParams\(p as Record<string, unknown>\);\s*if \(bad\.length > 0\) \{\s*return NextResponse\.json\(\{ error: 'Invalid strategy_params', rejected: /, 'the route refuses before anything is written');
  assert.match(route, /status: 400/);
  assert.ok(/resetOutOfRangeParams/.test(page) || /resetOutOfRangeParams/.test(read('components/SettingsProvider.tsx')) || /resetOutOfRangeParams/.test(read('lib/settings.ts')), 'the reset of a saved bad value is used somewhere on load');
});
