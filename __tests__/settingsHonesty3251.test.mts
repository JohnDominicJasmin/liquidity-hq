/* QA: PR #3251 (Settings tell the truth). S1 the REAL PATCH route over a stand-in database: a body key the route does not store comes back in `rejected` (never the request's own knownAsOf), a stored key does not;
 * S2 TimezoneSync writes only when no zone is stored (the effect's rule, read in source with order checks, plus the extracted condition run over a grid); S3 SettingsProvider reads the account again when the tab
 * becomes visible or focused, at most once per 30 s and never while this tab's own edit is waiting to save (source, with order checks, plus the extracted guard run over a grid).
 * WHAT THIS CANNOT PROVE: the provider in a browser (no DOM harness here: see settingsProviderSaveRules.test.mts), two real devices, or the toast the page shows for a rejected key. */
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
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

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
const TOK = await token();
const patch = (body: unknown) => PATCH(new NextRequest('http://localhost/api/settings', { method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json', Authorization: `Bearer ${TOK}` } }));

test('S1. /api/settings PATCH: a key the route does not store is returned in `rejected` (never the request\'s own knownAsOf); a stored key is not', async () => {
  const res = await patch({ risk_pct: 2, not_a_setting: 'x', another_unknown: 1, knownAsOf: {} }); const text = await res.text();
  assert.equal(res.status, 200, text);
  const b = JSON.parse(text) as { ok?: boolean; accepted?: string[]; rejected?: string[] };
  assert.ok(Array.isArray(b.rejected), text);
  assert.ok(b.rejected!.includes('not_a_setting') && b.rejected!.includes('another_unknown'), 'unknown keys must be named: ' + text);
  assert.ok(!b.rejected!.includes('knownAsOf') && !b.rejected!.includes('risk_pct'), 'the request\'s own knownAsOf or a stored key was reported as rejected: ' + text);
  assert.ok((b.accepted ?? []).includes('risk_pct'), 'the stored key must still be accepted: ' + text);
  assert.ok(!JSON.stringify(writes).includes('not_a_setting'), 'an unknown key reached the database');
});

test('S1b. a body of stored keys only has an empty `rejected` (no false alarms), and an unknown key alone is rejected with nothing written', async () => {
  const ok = await patch({ risk_pct: 1, default_coin: 'btc' }); const a = await ok.json() as { rejected?: string[] };
  assert.equal(ok.status, 200); assert.deepEqual(a.rejected ?? [], [], 'a clean save must not report a rejection');
  writes.length = 0;
  const only = await patch({ not_a_setting: 1 }); const text = await only.text(); const b = JSON.parse(text) as { rejected?: string[] };
  assert.ok((b.rejected ?? []).includes('not_a_setting'), text);
  assert.equal(writes.length, 0, 'nothing should be written for a body with no stored key');
});

test('S2. TimezoneSync writes only when NO zone is stored: the rule sits before the write, and the extracted condition over a grid', () => {
  const s = strip(read('components/TimezoneSync.tsx'));
  const rule = 'if (!tz || settings.timezone) return;';
  assert.ok(s.includes(rule), 'the "only when none is stored" rule changed');
  const at = s.indexOf(rule); const write = s.indexOf('update(', at); assert.ok(at > 0, 'CONTROL: the rule was not found');
  assert.ok(write > at, 'the write must come after the rule (and the rule must exist before any write)');
  const skip = (tz: string | null | undefined, stored: string | null | undefined) => !!new Function('tz', 'settings', `return (${rule.replace('if (', '').replace(') return;', '')});`)(tz, { timezone: stored }) as boolean;
  assert.equal(skip('Asia/Tokyo', 'Asia/Manila'), true, 'a laptop in another zone must not overwrite the stored one');
  assert.equal(skip('Asia/Manila', 'Asia/Manila'), true);
  assert.equal(skip('Asia/Tokyo', null), false, 'the first device sets it'); assert.equal(skip('Asia/Tokyo', ''), false); assert.equal(skip('Asia/Tokyo', undefined), false);
  assert.equal(skip('', null), true, 'no browser zone, nothing to write'); assert.equal(skip(undefined, null), true);
});

test('S3. SettingsProvider reads the account again on visible and focus, at most once per 30 s, never while this tab\'s own edit is pending; both listeners are removed on cleanup', () => {
  const s = strip(read('components/SettingsProvider.tsx'));
  const a = s.indexOf('const lastFocusRefreshRef = useRef(0);'); assert.ok(a > 0, 'CONTROL: the refresh-on-return effect was not found');
  const eff = s.slice(a, s.indexOf('}, [user?.id, refresh]);', a) + '}, [user?.id, refresh]);'.length);
  assert.ok(eff.includes("document.addEventListener('visibilitychange', onBack);") && eff.includes("window.addEventListener('focus', onBack);"), 'a listener is missing');
  assert.ok(eff.includes("document.removeEventListener('visibilitychange', onBack); window.removeEventListener('focus', onBack);"), 'a listener is not removed on cleanup');
  assert.ok(eff.includes('if (!user?.id) return;'), 'it must not run for a signed-out visitor');
  const iHidden = eff.indexOf("if (document.visibilityState === 'hidden') return;"), iPending = eff.indexOf('if (pendingRef.current) return;'), iThrottle = eff.indexOf('if (now - lastFocusRefreshRef.current < 30_000) return;'), iMark = eff.indexOf('lastFocusRefreshRef.current = now;'), iRefresh = eff.indexOf('void refresh();');
  assert.ok(iHidden > 0 && iPending > iHidden && iThrottle > iPending && iMark > iThrottle && iRefresh > iMark, 'the guards (hidden, pending, throttle) must come before the refresh, in that order');
  /* the guard logic, extracted and run over a grid */
  const body = eff.slice(eff.indexOf('const onBack = () => {') + 'const onBack = () => {'.length, eff.indexOf('document.addEventListener'));
  const inner = body.slice(0, body.lastIndexOf('};'));
  const refreshCalls: number[] = []; const state = { last: 0 };
  const run = (vis: string, pending: boolean, now: number) => { const before = refreshCalls.length; new Function('document', 'pendingRef', 'Date', 'lastFocusRefreshRef', 'refresh', inner)({ visibilityState: vis }, { current: pending }, { now: () => now }, state, () => refreshCalls.push(now)); return refreshCalls.length - before; };
  assert.equal(run('visible', false, 100_000), 1, 'a visible tab with nothing pending refreshes');
  assert.equal(run('visible', false, 110_000), 0, 'a second return within 30 s does not refresh'); assert.equal(run('visible', false, 130_000), 1, 'at 30 s it does');
  assert.equal(run('hidden', false, 400_000), 0, 'a hidden tab does not refresh'); assert.equal(run('visible', true, 500_000), 0, 'a pending edit must save first: no refresh');
  assert.equal(run('visible', false, 500_001), 1, 'once nothing is pending it refreshes (the blocked attempts did not use up the 30 s)');
});
