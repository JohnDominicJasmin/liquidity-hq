/* QA: PR #2912, a request ceiling on every API address and a limit on the test notification. The REAL proxy and route run; the sign-in service and the database are stand-ins.
 * WHAT IT CANNOT PROVE: that ordinary use of the live site never reaches the ceiling, or how the host passes visitor addresses on. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { proxy } from '../proxy.ts';

const SUPABASE = 'http://supabase.invalid';
const saved = process.env.SITE_GATE_PASSWORD; delete process.env.SITE_GATE_PASSWORD;
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE; process.env.SUPABASE_SERVICE_ROLE_KEY = 'qa_fixture_service_role_key_not_real'; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'qa_fixture_anon_key_not_real';
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.origin !== SUPABASE) throw new Error(`stray request ${url}`);
  const body = url.pathname.startsWith('/auth/') ? { id: 'qa-account-2912', email: 'qa@example.test', aud: 'authenticated' } : [];
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; if (saved !== undefined) process.env.SITE_GATE_PASSWORD = saved; });

const hit = (path: string, ip: string) => proxy(new NextRequest(`https://liquidity-hq.com${path}`, { headers: { 'cf-connecting-ip': ip } }));

test('request 3001 in a minute from one visitor is refused with Retry-After; pages and other visitors are not', () => {
  for (let i = 0; i < 3000; i++) assert.notEqual(hit(i % 2 ? '/api/health' : '/api/market/klines?symbol=x', '203.0.113.7').status, 429, `refused already at request ${i + 1}`);
  const over = hit('/api/labels', '203.0.113.7');
  assert.equal(over.status, 429);
  assert.equal(over.headers.get('retry-after'), '60');
  for (const page of ['/', '/arena', '/dashboard', '/apix', '/about']) assert.notEqual(hit(page, '203.0.113.7').status, 429, `the page ${page} is limited`);
  assert.notEqual(hit('/api/labels', '203.0.113.8').status, 429, 'another visitor is refused too');
});

test('the sixth test notification in a minute from one account is refused', async () => {
  const { POST } = (await import('../app/api/push/test/route.ts')) as typeof import('../app/api/push/test/route.ts');
  const send = async () => (await POST(new NextRequest('https://liquidity-hq.com/api/push/test', { method: 'POST', headers: { authorization: 'Bearer qa-token-not-real' } }))).status;
  const got: number[] = [];
  for (let i = 0; i < 6; i++) got.push(await send());
  assert.ok(got.slice(0, 5).every((s) => s !== 429 && s !== 401), `CONTROL: the first five did not get past sign-in and the limit: ${got.join(',')}`);
  assert.equal(got[5], 429);
});
