/* #3186 (#1630 item 37): the checkout is made by our server for the signed-in account. The grant ORDER (named account, membership link, email) is pinned in whopWebhookGrant.test.mts (Q1-Q5); this file pins the rest, over stand-ins for Whop and Supabase, nothing real is called:
 *   C1  readWhopPayment accountRef: a uuid in data.metadata.lhq_account_id is read (lower-cased); a missing key, a non-object metadata, a non-uuid, a number, a uuid-with-junk all read null
 *   C2  createWhopCheckoutConfiguration: null with no key, with no/!biz_ company id, for a plan id this host does not sell, on a non-2xx, on an unreadable answer, on an id that is not ch_..., and on an answer that does not echo OUR account id; the good case returns the ch_ id; it never throws; the request goes to the sandbox host when the links are sandbox links, carries the bearer key, the company, the plan as variant_id, the account in metadata.lhq_account_id and the return address
 *   C3  the route: 401 with no token; 400 for a return address that is not this request's own Origin (none, foreign, http on a public host), and for a plan id that is not plan_...; a good call with no key answers { configurationId: null } (200, not an error); with a key it answers the ch_ id; the account id sent to Whop is the token's, never anything in the body
 * WHAT IT CANNOT PROVE: the real Whop answer, or that Whop copies metadata onto the payment (the PR's sandbox steps 1 and 6, planned after 24 Dec). */
import test from 'node:test';
import { register } from 'node:module';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';

const sentryStub = 'export const captureException = (...a) => {}; export default { captureException };';
register('data:text/javascript,' + encodeURIComponent(
  `export async function resolve(specifier, context, next) {
     if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(sentryStub)}), shortCircuit: true };
     return next(specifier, context);
   }`));
const SUPABASE = 'http://supabase.invalid';
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'placeholder-anon'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'placeholder-service';
const { readWhopPayment, WHOP_ACCOUNT_METADATA_KEY } = await import('../lib/whopEntitlement.ts');
const { createWhopCheckoutConfiguration, sellablePlanIds } = await import('../lib/whopCheckoutConfig.ts');
const UID = '99999999-9999-4999-8999-999999999999';
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/* ---- C1 ---- */
const payment = (metadata: unknown, extra: Record<string, unknown> = {}) => ({ type: 'payment.succeeded', data: { id: 'pay_c1', status: 'paid', substatus: 'succeeded', total: 49, currency: 'usd', user: { id: 'u', email: 'b@example.test' }, plan: { id: 'plan_QA' }, company: { id: 'biz_ours' }, ...(metadata === undefined ? {} : { metadata }), ...extra } });
test('C1 accountRef is read only when it is a uuid under data.metadata.lhq_account_id', () => {
  assert.equal(WHOP_ACCOUNT_METADATA_KEY, 'lhq_account_id');
  assert.equal(readWhopPayment(payment({ lhq_account_id: UID }))?.accountRef, UID);
  assert.equal(readWhopPayment(payment({ lhq_account_id: UID.toUpperCase() }))?.accountRef, UID, 'it must come back lower-cased');
  for (const bad of [undefined, null, 'text', 12, [], {}, { other: UID }, { lhq_account_id: 'not-a-uuid' }, { lhq_account_id: '' }, { lhq_account_id: 5 }, { lhq_account_id: UID + 'x' }]) {
    const p = readWhopPayment(payment(bad)); assert.ok(p, `the payment itself must still read (${JSON.stringify(bad)})`); assert.ok(!p!.accountRef, `${JSON.stringify(bad)} must read as no account`);
  }
});

/* ---- C2 ---- */
const SANDBOX = { NEXT_PUBLIC_WHOP_CHECKOUT_MONTHLY: 'https://sandbox.whop.com/checkout/plan_QAMONTHLY/', NEXT_PUBLIC_WHOP_CHECKOUT_ANNUAL: 'https://sandbox.whop.com/checkout/plan_QAANNUAL/' };
const PRODLINKS = { NEXT_PUBLIC_WHOP_CHECKOUT_MONTHLY: 'https://whop.com/checkout/plan_QAMONTHLY/' };
const GOOD = { WHOP_API_KEY: 'qa_key_not_real', WHOP_COMPANY_ID: 'biz_QACOMPANY' };
type Call = { url: string; init: RequestInit };
let calls: Call[] = []; let answer: () => Response | Promise<Response> = () => json(200, {});
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = input instanceof Request ? input.url : String(input);
  if (url.startsWith(SUPABASE)) {
    if (url.includes('jwks.json')) return json(200, { keys: [JWK] });
    return json(404, {});
  }
  calls.push({ url, init: init ?? {} }); return answer();
}) as typeof fetch;
/* NOT an after() hook: the top-level awaits above suspend this module, so the runner would fire an after() before the tests and put the real fetch back (#1683). The last test restores it. */
const echo = (id = 'ch_QACONF', account = UID) => () => json(200, { id, metadata: { lhq_account_id: account } });
const make = (env: Record<string, string | undefined>, over: Partial<{ planId: string; accountId: string; redirectUrl: string }> = {}) =>
  createWhopCheckoutConfiguration({ planId: 'plan_QAMONTHLY', accountId: UID, redirectUrl: 'https://liquidity-hq.com/upgrade', ...over }, env);

test('C2 createWhopCheckoutConfiguration: every refusal is null, never a throw; the good call sends the right body to the right host', async () => {
  assert.deepEqual(sellablePlanIds(SANDBOX).sort(), ['plan_QAANNUAL', 'plan_QAMONTHLY']);
  const nulls: [string, Record<string, string | undefined>, () => Response | Promise<Response>, Partial<{ planId: string }>?][] = [
    ['no key', { ...SANDBOX, ...GOOD, WHOP_API_KEY: undefined }, echo()], ['empty key', { ...SANDBOX, ...GOOD, WHOP_API_KEY: '  ' }, echo()],
    ['no company', { ...SANDBOX, ...GOOD, WHOP_COMPANY_ID: undefined }, echo()], ['company not biz_', { ...SANDBOX, ...GOOD, WHOP_COMPANY_ID: 'company_1' }, echo()],
    ['plan not sold here', { ...SANDBOX, ...GOOD }, echo(), { planId: 'plan_OTHER' }],
    ['non-2xx', { ...SANDBOX, ...GOOD }, () => json(403, { error: 'scope' })], ['unreadable body', { ...SANDBOX, ...GOOD }, () => new Response('<html>', { status: 200 })],
    ['id not ch_', { ...SANDBOX, ...GOOD }, echo('plan_x')], ['no id', { ...SANDBOX, ...GOOD }, () => json(200, { metadata: { lhq_account_id: UID } })],
    ['answer without our account id', { ...SANDBOX, ...GOOD }, () => json(200, { id: 'ch_X' })], ['answer naming another account', { ...SANDBOX, ...GOOD }, echo('ch_X', '11111111-1111-4111-8111-111111111111')],
    ['network failure', { ...SANDBOX, ...GOOD }, () => { throw new Error('socket'); }],
  ];
  const w = console.warn; console.warn = () => {};
  try {
    for (const [name, env, ans, over] of nulls) { calls = []; answer = ans; assert.equal(await make(env, over), null, `${name} must be null`); }
    calls = []; answer = echo(); await make({ ...SANDBOX, ...GOOD, WHOP_API_KEY: undefined }); assert.equal(calls.length, 0, 'with no key nothing must be sent to Whop');
    calls = []; answer = echo(); await make({ ...SANDBOX, ...GOOD }, { planId: 'plan_OTHER' }); assert.equal(calls.length, 0, 'a plan id this host does not sell must never be sent to Whop');
  } finally { console.warn = w; }
  calls = []; answer = echo();
  assert.deepEqual(await make({ ...SANDBOX, ...GOOD }), { configurationId: 'ch_QACONF' });
  assert.equal(calls.length, 1); assert.equal(calls[0].url, 'https://sandbox-api.whop.com/api/v1/checkout_configurations', 'sandbox links must call the sandbox host');
  const h = calls[0].init.headers as Record<string, string>; assert.equal(h.Authorization, 'Bearer qa_key_not_real'); assert.equal(calls[0].init.method, 'POST');
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), { account_id: 'biz_QACOMPANY', variant_id: 'plan_QAMONTHLY', metadata: { lhq_account_id: UID }, redirect_url: 'https://liquidity-hq.com/upgrade' });
  calls = []; await make({ ...PRODLINKS, ...GOOD }); assert.equal(calls[0].url, 'https://api.whop.com/api/v1/checkout_configurations', 'production links must call the production host');
});

/* ---- C3: the route, with a token signed here ---- */
const b64u = (b: ArrayBuffer | string) => Buffer.from(typeof b === 'string' ? b : new Uint8Array(b)).toString('base64url');
const KEY = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
const JWK = { ...(await crypto.subtle.exportKey('jwk', KEY.publicKey)), kid: 'kid-1', alg: 'ES256', use: 'sig' };
async function token() {
  const now = Math.floor(Date.now() / 1000);
  const h = b64u(JSON.stringify({ alg: 'ES256', kid: 'kid-1', typ: 'JWT' }));
  const p = b64u(JSON.stringify({ sub: UID, email: 'qa@example.test', aud: 'authenticated', role: 'authenticated', iss: `${SUPABASE}/auth/v1`, iat: now, exp: now + 600 }));
  return `${h}.${p}.${b64u(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, KEY.privateKey, new TextEncoder().encode(`${h}.${p}`)))}`;
}
let copy = 0;
const route = async () => (await import(`../app/api/whop/checkout/route.ts?qa=${++copy}`)) as typeof import('../app/api/whop/checkout/route.ts');
const call = async (POST: (r: NextRequest) => Promise<Response>, o: { bearer?: boolean; origin?: string | null; body?: unknown } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (o.bearer !== false) headers.authorization = `Bearer ${await token()}`;
  if (o.origin !== null) headers.origin = o.origin ?? 'https://liquidity-hq.com';
  return POST(new NextRequest('https://liquidity-hq.com/api/whop/checkout', { method: 'POST', headers, body: JSON.stringify(o.body ?? { planId: 'plan_QAMONTHLY', returnUrl: 'https://liquidity-hq.com/upgrade' }) }));
};
test('C3 the route: tokened, same-origin return address, plan_ ids only; no key is an answer of null, not an error; the account sent is the token\'s', async () => {
  const saved = { ...process.env };
  try {
    for (const [k, v] of Object.entries({ ...SANDBOX, ...GOOD })) process.env[k] = v;
    const { POST } = await route();
    assert.equal((await call(POST, { bearer: false })).status, 401);
    const bad = async (o: Parameters<typeof call>[1], why: string) => { calls = []; const r = await call(POST, o); assert.equal(r.status, 400, why); assert.equal(calls.length, 0, `${why}: nothing must reach Whop`); };
    await bad({ origin: null }, 'no Origin header');
    await bad({ origin: 'https://evil.example' }, 'a foreign Origin');
    await bad({ body: { planId: 'plan_QAMONTHLY', returnUrl: 'https://evil.example/x' } }, 'a return address on another site');
    await bad({ origin: 'http://liquidity-hq.com', body: { planId: 'plan_QAMONTHLY', returnUrl: 'http://liquidity-hq.com/upgrade' } }, 'http on a public host');
    await bad({ body: { planId: 'monthly', returnUrl: 'https://liquidity-hq.com/upgrade' } }, 'a plan id that is not plan_...');
    await bad({ body: { planId: 'plan_QAMONTHLY' } }, 'no return address');
    calls = []; answer = echo();
    const ok = await call(POST, { body: { planId: 'plan_QAMONTHLY', returnUrl: 'https://liquidity-hq.com/upgrade', accountId: '11111111-1111-4111-8111-111111111111', account_id: 'biz_EVIL' } });
    assert.equal(ok.status, 200); assert.deepEqual(await ok.json(), { configurationId: 'ch_QACONF' });
    assert.equal(JSON.parse(String(calls[0].init.body)).metadata.lhq_account_id, UID, 'the account id must come from the token, never from the request body');
    assert.equal(JSON.parse(String(calls[0].init.body)).account_id, 'biz_QACOMPANY', 'the company must come from our own setting');
    delete process.env.WHOP_API_KEY; calls = [];
    const none = await call((await route()).POST); assert.equal(none.status, 200); assert.deepEqual(await none.json(), { configurationId: null }); assert.equal(calls.length, 0);
  } finally { globalThis.fetch = realFetch; for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]; Object.assign(process.env, saved); }
});
