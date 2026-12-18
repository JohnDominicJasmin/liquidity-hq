/* #3386 (#1651 triage): a /api/proxy error in GlitchTip names the upstream that failed. Nothing a customer sees moves.
 *   T1  apiError (the REAL one, Sentry stubbed): a call without the new last argument reports tags { route } exactly as before; moreTags are merged in; route always wins a name clash; the 502 body stays generic
 *   T2  /api/proxy: the failure path passes { upstream: <type, first 40 chars> } as that last argument and still answers 502 'Upstream unavailable'
 * WHAT IT CANNOT PROVE: that GlitchTip shows the tag (the SDK is stubbed). */
import test from 'node:test';
import { register } from 'node:module';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sentryStub = 'export const captureException = (...a) => { (globalThis.__qaSentry ??= []).push(a); }; export default { captureException };';
register('data:text/javascript,' + encodeURIComponent(
  `export async function resolve(specifier, context, next) {
     if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(sentryStub)}), shortCircuit: true };
     return next(specifier, context);
   }`));
const { apiError } = await import('../lib/apiError.ts');
const sent = () => (globalThis as unknown as { __qaSentry: unknown[][] }).__qaSentry;
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const quiet = async <T,>(f: () => T | Promise<T>): Promise<T> => { const e = console.error; console.error = () => {}; try { return await f(); } finally { console.error = e; } };

test('T1 apiError: tags unchanged without the new argument, merged with it, route wins', async () => {
  (globalThis as unknown as { __qaSentry: unknown[][] }).__qaSentry = [];
  await quiet(() => { apiError('x', new Error('a'), 502, 'm'); apiError('x', new Error('a'), 502, 'm', {}, { upstream: 'oi-hist' }); apiError('x', new Error('a'), 502, 'm', {}, { route: 'evil', upstream: 'u' }); });
  const tags = sent().map((c) => (c[1] as { tags: Record<string, string> }).tags);
  assert.deepEqual(tags[0], { route: 'x' }, 'a call without the new argument must report only { route }');
  assert.deepEqual(tags[1], { upstream: 'oi-hist', route: 'x' });
  assert.equal(tags[2].route, 'x', 'a moreTags key named route must not replace the route tag');
  const r = await quiet(() => apiError('x', new Error('secret detail'), 502, 'Upstream unavailable', {}, { upstream: 'oi-hist' }));
  assert.equal(r.status, 502); assert.deepEqual(await r.json(), { error: 'Upstream unavailable' }, 'the body must stay generic: no tag, no cause text');
});

test('T2 /api/proxy passes the request type as the upstream tag, first 40 chars, same 502', () => {
  const s = src('app/api/proxy/route.ts');
  assert.ok(s.includes("{}, { upstream: String(type).slice(0, 40) }"), 'the failure path does not pass { upstream: String(type).slice(0, 40) } as the last apiError argument');
  assert.match(s, /apiError\('proxy'[\s\S]{0,260}?502,[\s\S]{0,200}?'Upstream unavailable'/, 'the proxy failure no longer answers 502 / Upstream unavailable');
});

