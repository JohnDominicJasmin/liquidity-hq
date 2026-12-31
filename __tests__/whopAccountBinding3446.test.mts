/* QA: PR #3446 (#1630 item 37, 142y): a payment made on /upgrade names the ACCOUNT that opened the checkout, by a signed binding in the payment's metadata (lhq_uid, lhq_exp, lhq_sig).
 *   U1 verifiedBinding accepts ONLY a binding this server signed: every wrong or missing piece is null (signature, uid, expiry, shapes, secret, other secret), a payment paid after the expiry is null, a late delivery of an in-time payment is not
 *   U2 bindingFor: needs a secret and a real UUID, expires 12 h after it was made (PM 2026-12-21, #3448: a checkout left open must not silently fall back to the email rule), lower-cases the id, and what it makes verifies
 *   R1 the route /api/whop/binding (the real route, a token signed here): 401 without or with a bad token, the id is the TOKEN'S (the body cannot choose), no secret = { metadata: null }, 429 after 20 calls a minute
 *   P1 the payment reader returns data.metadata as an object, and null for anything else
 *   S1 source: the page asks once for a signed-in buyer, hands the three values to the embed and the embed to Whop's Checkout as \`metadata\`; the grant takes a binding only when no membership link already named the account, and still needs the account to exist with a confirmed address
 * WHAT THIS CANNOT PROVE: that Whop's real webhook carries data.metadata with these three values (the one live fact, owed on the sandbox 24 Dec). */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NextRequest } from 'next/server';
import { bindingFor, verifiedBinding, BINDING_TTL_S, BINDING_UID, BINDING_EXP, BINDING_SIG } from '../lib/whopAccountBinding.ts';
import { readWhopPayment } from '../lib/whopEntitlement.ts';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const SECRET = 'ws_qa_fixture_secret_not_real'; const ENV = { WHOP_WEBHOOK_SECRET: SECRET };
const UID = '22222222-2222-4222-8222-222222222222'; const OTHER = '33333333-3333-4333-8333-333333333333';
const NOW = Date.parse('2026-12-21T12:00:00Z');
const made = () => bindingFor(UID, ENV, NOW)!;
const sigOf = (m: Record<string, string>) => m[BINDING_SIG];
const flip = (hex: string) => (hex[0] === 'a' ? 'b' : 'a') + hex.slice(1);

test('U2. bindingFor: a secret and a UUID are needed; it expires 12 h after it was made; what it makes verifies; a different secret does not', () => {
  const b = made();
  assert.equal(b[BINDING_UID], UID); assert.equal(Number(b[BINDING_EXP]), Math.floor(NOW / 1000) + BINDING_TTL_S); assert.equal(BINDING_TTL_S, 12 * 3600); assert.match(b[BINDING_SIG], /^[0-9a-f]{64}$/);
  assert.equal(bindingFor(UID, {}, NOW), null, 'no secret must mean no binding'); assert.equal(bindingFor(UID, { WHOP_WEBHOOK_SECRET: '   ' }, NOW), null, 'a blank secret must mean no binding');
  assert.equal(bindingFor('not-a-uuid', ENV, NOW), null); assert.equal(bindingFor('', ENV, NOW), null);
  assert.equal(bindingFor(UID.toUpperCase(), ENV, NOW)![BINDING_UID], UID, 'the id is lower-cased');
  assert.equal(verifiedBinding(b, NOW, ENV), UID, 'what bindingFor makes must verify');
  assert.equal(verifiedBinding(b, NOW, { WHOP_WEBHOOK_SECRET: 'another-secret' }), null, 'a binding made with one secret verified under another');
});

test('U1. verifiedBinding accepts only its own signature and shapes; the expiry is compared with the PAYMENT\'s paid time', () => {
  const b = made(); const exp = Number(b[BINDING_EXP]) * 1000;
  assert.equal(verifiedBinding(b, NOW, ENV), UID);
  assert.equal(verifiedBinding({ ...b, [BINDING_SIG]: sigOf(b).toUpperCase() }, NOW, ENV), UID, 'hex case is not part of the signature');
  const HEX = 'abcdef12-3456-4789-8abc-def012345678'; const bh = bindingFor(HEX, ENV, NOW)!;   // an id with letters, so capitals differ
  assert.equal(verifiedBinding({ ...bh, [BINDING_UID]: HEX.toUpperCase() }, NOW, ENV), HEX, 'the id is signed lower-cased, so the same id in capitals is the same account (and comes back lower-cased)');
  const bad: Array<[string, unknown]> = [
    ['wrong signature', { ...b, [BINDING_SIG]: flip(sigOf(b)) }], ['signature of another account', { ...b, [BINDING_UID]: OTHER }],
    ['changed expiry', { ...b, [BINDING_EXP]: String(Number(b[BINDING_EXP]) + 3600) }], ['missing expiry', { [BINDING_UID]: UID, [BINDING_SIG]: sigOf(b) }],
    ['missing signature', { [BINDING_UID]: UID, [BINDING_EXP]: b[BINDING_EXP] }], ['missing uid', { [BINDING_EXP]: b[BINDING_EXP], [BINDING_SIG]: sigOf(b) }],
    ['non-UUID uid', { ...b, [BINDING_UID]: 'not-a-uuid' }], ['short signature', { ...b, [BINDING_SIG]: sigOf(b).slice(0, 62) }], ['non-hex signature', { ...b, [BINDING_SIG]: 'z'.repeat(64) }],
    ['expiry as a number', { ...b, [BINDING_EXP]: Number(b[BINDING_EXP]) }], ['expiry with letters', { ...b, [BINDING_EXP]: '17a7777777' }], ['expiry far too short', { ...b, [BINDING_EXP]: '12345' }],
    ['metadata is an array', [b]], ['metadata is a string', JSON.stringify(b)], ['metadata is null', null], ['metadata is absent', undefined], ['metadata is a number', 7],
  ];
  for (const [what, md] of bad) assert.equal(verifiedBinding(md, NOW, ENV), null, `${what} was accepted`);
  assert.equal(verifiedBinding(b, NOW, {}), null, 'no secret: nothing verifies');
  /* the expiry against the payment's own time */
  assert.equal(verifiedBinding(b, NOW + 11.9 * 3600_000, ENV), UID, 'a payment 11.9 h into a 12 h binding must match (a checkout left open all day)'); assert.equal(verifiedBinding(b, NOW + 12.1 * 3600_000, ENV), null, 'a payment 12.1 h in must not');
  assert.equal(verifiedBinding(b, exp, ENV), UID, 'paid exactly at the expiry is still in time'); assert.equal(verifiedBinding(b, exp + 1, ENV), null, 'paid 1 ms after the expiry must not match');
  assert.equal(verifiedBinding(b, NOW - 70 * 3600_000, ENV), UID, 'a LATE DELIVERY (the payment was made long ago, in time) must still match: the expiry is not compared with the delivery clock');
  assert.equal(verifiedBinding(b, Number.NaN, ENV), null, 'an unreadable paid time must not match'); assert.equal(verifiedBinding(b, Number.POSITIVE_INFINITY, ENV), null);
});

/* ---- the route, with a token signed here ---- */
const SUPABASE = 'http://supabase.invalid';
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'placeholder-anon';
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const b64u = (b: ArrayBuffer | string) => Buffer.from(typeof b === 'string' ? b : new Uint8Array(b)).toString('base64url');
const KEY = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
const JWK = { ...(await crypto.subtle.exportKey('jwk', KEY.publicKey)), kid: 'kid-bind-1', alg: 'ES256', use: 'sig' };
async function jwt(sub: string) {
  const now = Math.floor(Date.now() / 1000);
  const h = b64u(JSON.stringify({ alg: 'ES256', kid: 'kid-bind-1', typ: 'JWT' }));
  const p = b64u(JSON.stringify({ sub, email: 'buyer@example.test', aud: 'authenticated', role: 'authenticated', iss: `${SUPABASE}/auth/v1`, iat: now, exp: now + 600 }));
  return `${h}.${p}.${b64u(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, KEY.privateKey, new TextEncoder().encode(`${h}.${p}`)))}`;
}
const realFetch = globalThis.fetch; const stray: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init); const url = new URL(req.url);
  if (url.origin !== SUPABASE) { stray.push(req.url); throw new Error(`stray request ${req.url}`); }
  if (url.pathname === '/auth/v1/.well-known/jwks.json') return json(200, { keys: [JWK] });
  if (url.pathname === '/auth/v1/user') return json(401, { message: 'bad jwt' });
  throw new Error(`stand-in does not know ${req.method} ${req.url}`);
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });
let n = 0; let ip = 0;
async function loadRoute(secret: string | undefined, flag: string | null = '1') {
  if (flag === null) delete process.env.WHOP_ACCOUNT_BINDING; else process.env.WHOP_ACCOUNT_BINDING = flag;   // #3458: dormant unless on
  if (secret === undefined) delete process.env.WHOP_WEBHOOK_SECRET; else process.env.WHOP_WEBHOOK_SECRET = secret;
  return (await import(`../app/api/whop/binding/route.ts?x=${Date.now()}-${n++}`)).POST as (r: NextRequest) => Promise<Response>;
}
const call = (token: string | null, body?: unknown, addr = `10.2.0.${++ip}`) => new NextRequest('http://localhost/api/whop/binding', { method: 'POST', headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'x-forwarded-for': addr, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });

test('R1. /api/whop/binding: 401 without or with a bad token; the id is the token\'s, whatever the body says; no secret = no metadata; 429 after 20 calls a minute', async () => {
  const POST = await loadRoute(SECRET);
  assert.equal((await POST(call(null))).status, 401); assert.equal((await POST(call('garbage'))).status, 401);
  const tok = await jwt(UID);
  const ok = await POST(call(tok, { userId: OTHER, lhq_uid: OTHER, uid: OTHER })); assert.equal(ok.status, 200);
  const { metadata } = await ok.json() as { metadata: Record<string, string> | null };
  assert.ok(metadata, 'a signed-in caller got no binding'); assert.equal(metadata![BINDING_UID], UID, 'the id came from somewhere other than the token');
  assert.equal(verifiedBinding(metadata, Date.now(), { WHOP_WEBHOOK_SECRET: SECRET }), UID, 'the binding the route made does not verify');
  assert.ok(Number(metadata![BINDING_EXP]) * 1000 > Date.now() + 43_000_000 && Number(metadata![BINDING_EXP]) * 1000 < Date.now() + 43_400_000, 'the expiry is not about 12 h away');
  assert.deepEqual(Object.keys(await (await POST(call(tok))).json()), ['metadata']);
  const NO = await loadRoute(undefined); const none = await NO(call(await jwt(UID)));
  assert.equal(none.status, 200); assert.deepEqual(await none.json(), { metadata: null }, 'no secret must mean no binding');
  const POST2 = await loadRoute(SECRET); const t2 = await jwt(OTHER); const addr = '99.9.9.9';
  for (let i = 0; i < 20; i++) assert.equal((await POST2(call(t2, undefined, addr))).status, 200, `call ${i + 1}`);
  const r = await POST2(call(t2, undefined, addr)); assert.equal(r.status, 429); assert.deepEqual(await r.json(), { metadata: null });
  assert.deepEqual(stray, []);
});

test('BD1. #3458 DORMANT: with WHOP_ACCOUNT_BINDING off the route answers { metadata: null } to a good signed-in caller, even with the secret set, and does no work (no auth read); on, it answers metadata', async () => {
  const tok = await jwt(UID);
  for (const off of [null, '', '0', 'false', 'no', 'yes', '2']) {
    const POST = await loadRoute(SECRET, off); const calls = stray.length;
    const r = await POST(call(tok)); assert.equal(r.status, 200, `flag ${JSON.stringify(off)}`); assert.deepEqual(await r.json(), { metadata: null }, `flag ${JSON.stringify(off)}: the checkout would carry a binding while it is off`);
    const u = await POST(call(null)); assert.equal(u.status, 200, `flag ${JSON.stringify(off)}: a call with no token must not be a 401 while dormant (nothing is read)`); assert.deepEqual(await u.json(), { metadata: null });
    assert.equal(stray.length, calls, 'something was fetched while dormant');
  }
  for (const on of ['1', 'true', 'TRUE', ' 1 ']) { const POST = await loadRoute(SECRET, on); const r = await POST(call(tok)); const { metadata } = await r.json() as { metadata: Record<string, string> | null }; assert.ok(metadata, `flag ${JSON.stringify(on)}: no metadata while on`); }
  loadRoute(SECRET);
});

test('P1. the payment reader returns data.metadata as an object, null otherwise', () => {
  const ev = (md: unknown) => ({ type: 'payment.succeeded', data: { id: 'pay_1', status: 'paid', substatus: 'succeeded', usd_total: 49, currency: 'usd', user: { email: 'a@example.test' }, plan: { id: 'plan_x' }, ...(md === undefined ? {} : { metadata: md }) } });
  const b = made();
  assert.deepEqual(readWhopPayment(ev(b))?.metadata, b);
  for (const md of [undefined, null, 'x', 7, ['a']]) assert.equal(readWhopPayment(ev(md))?.metadata ?? null, null, `metadata ${JSON.stringify(md)} came through`);
});

test('S1. source: the page asks once for a signed-in buyer and the embed hands metadata to Checkout; the grant takes a binding only when no membership link named the account, and needs a confirmed account', () => {
  const page = strip(read('app/(main)/upgrade/page.tsx')), embed = strip(read('components/WhopCheckoutEmbed.tsx')), grant = strip(read('lib/whopGrant.ts'));
  assert.ok(/if \(!user\?\.id \|\| !selectedPlan \|\| binding !== undefined\) return;/.test(page), 'the binding is asked for without a signed-in buyer, or again after it was answered');
  assert.ok(/fetch\('\/api\/whop\/binding', \{ method: 'POST'/.test(page) && /AbortSignal\.timeout\(5000\)/.test(page), 'the binding request or its 5 s limit is gone');
  assert.ok(/binding === undefined \|\| !WhopCheckoutEmbed\s*\?/.test(page) && /metadata=\{binding \?\? undefined\}/.test(page), 'the embed does not wait for the answer, or does not get the values');
  assert.ok(/\{\.\.\.\(metadata \? \{ metadata \} : \{\}\)\}/.test(embed), 'the embed does not hand metadata to Checkout');
  assert.ok(/if \(!accountId && bindingEnabled\(env\)\) \{(?: *\/\/[^\n]*)?\s*const paidMs = payment\?\.paidAt \? Date\.parse\(payment\.paidAt\) : NaN;\s*const boundId = verifiedBinding\(payment\?\.metadata, Number\.isFinite\(paidMs\) \? paidMs : now\.getTime\(\), env\);/.test(grant), 'the binding is not tried only when no membership link named the account, or it is not compared with the PAYMENT\'s paid time');
  assert.ok(/boundUser\?\.user && boundUser\.user\.email_confirmed_at\) \{ accountId = boundId;/.test(grant), 'a bound account no longer needs a confirmed address');
  assert.ok(grant.indexOf('verifiedBinding(') < grant.indexOf("rpc(fn, { p_email: decision.payerEmail })"), 'the email lookup now runs before the binding');
});
