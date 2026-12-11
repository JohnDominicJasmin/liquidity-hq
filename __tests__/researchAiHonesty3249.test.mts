/* QA: PR #3249 (research AI tools tell the truth). The REAL routes run against a stand-in network: hypotheses analyze (H1-H4), SMC snapshot (S1-S5), macro-context and on-chain read ?locale= and cache per language (L1-L2), strategy research reads body.locale (L3).
 * No paid call and no real network: api.x.ai, Supabase, Binance, Yahoo and blockchain.info are all answered by the stand-in. Expectations are hand-derived from the PR body.
 * WHAT THIS CANNOT PROVE: the model's wording, the cards on screen, real exchange candles. */
import test, { after, beforeEach } from 'node:test';
import { register } from 'node:module';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { fileURLToPath } from 'node:url';

const sentryStub = 'export const captureException = (...a) => { (globalThis.__qaSentry ??= []).push(a); }; export default { captureException };';
register('data:text/javascript,' + encodeURIComponent(
  `export async function resolve(specifier, context, next) {
     if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(sentryStub)}), shortCircuit: true };
     return next(specifier, context);
   }`));
const SUPABASE = 'http://supabase.invalid';
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'placeholder-anon'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'placeholder-service';
process.env.GROK_API_KEY = 'placeholder-xai';
const UID = '99999999-9999-4999-8999-999999999999'; const EMAIL = 'qa@example.test';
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

type Net = { xai: { url: string; body: Record<string, unknown> }[]; inc: string[]; refunds: string[]; updates: Record<string, unknown>[]; stray: string[] };
const net: Net = { xai: [], inc: [], refunds: [], updates: [], stray: [] };
let xaiAnswer: () => Response = () => chatOk('A fine answer.');
let saveFails = false;
const chatOk = (content: unknown, extra: Record<string, unknown> = {}) => json(200, { model: 'grok-4.3', usage: { prompt_tokens: 10, completion_tokens: 20 }, choices: [{ message: { role: 'assistant', content }, ...extra }] });
const DAY = 86_400_000;
/* Binance spot klines: 51 candles of 1 hour, the LAST one still forming (its close time is ahead). Closes 100..150, so the forming candle closes 150 (price now) and the 50 closed ones end at 149. */
const buildKlines = () => { const hour = 3_600_000; const t0 = Math.floor(Date.now() / hour) * hour; return Array.from({ length: 51 }, (_, i) => { const open = t0 - (50 - i) * hour; const c = 100 + i; return [open, String(c - 0.5), String(c + 1), String(c - 1), String(c), '500', open + hour - 1]; }); };
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.origin === 'https://api.x.ai') { net.xai.push({ url: req.url, body: JSON.parse(await req.text()) }); return xaiAnswer(); }
  if (url.hostname === 'api.binance.com' && /klines/.test(url.pathname)) return json(200, buildKlines());
  if (url.hostname.includes('yahoo')) return json(200, { chart: { result: [{ meta: { regularMarketPrice: 100, chartPreviousClose: 99, regularMarketTime: Math.floor(Date.now() / 1000) }, indicators: { quote: [{ close: [99, 100] }] } }] } });
  if (url.hostname.includes('blockchain.info')) return json(200, { market_price_usd: 100000, hash_rate: 9e8, n_tx: 300000, minutes_between_blocks: 9.8, difficulty: 1e14, n_blocks_total: 900000, totalbc: 2e15, trade_volume_btc: 1e4 });
  if (url.origin !== SUPABASE) { net.stray.push(url.host); throw new Error(`stray request ${req.method} ${req.url}`); }
  const p = url.pathname;
  const one = (row: unknown) => ((req.headers.get('accept') ?? '').includes('vnd.pgrst.object') ? json(200, row) : json(200, [row]));
  if (p === '/auth/v1/.well-known/jwks.json') return json(200, { keys: [JWK] });
  if (p === '/rest/v1/rpc/increment_ai_usage') { const b = JSON.parse(await req.text()); net.inc.push(b.p_column); return json(200, net.inc.length); }
  if (p === '/rest/v1/rpc/refund_ai_usage') { const b = JSON.parse(await req.text()); net.refunds.push(b.p_column); return json(200, 1); }
  if (p.endsWith('pending_refunds')) return req.method === 'POST' ? new Response(null, { status: 201 }) : json(200, []);
  if (p.endsWith('hypotheses') && req.method === 'GET') return one({ id: 'h1', user_id: UID, title: 'BTC to 100k', hypothesis: 'BTC reaches 100k', acceptance_criteria: ['ETF inflows stay positive'], status: 'active', target_date: null });
  if (p.endsWith('hypotheses') && req.method === 'PATCH') { net.updates.push(JSON.parse(await req.text())); return saveFails ? json(500, { message: 'write refused', code: 'XX000' }) : new Response(null, { status: 204 }); }
  if (p.startsWith('/rest/v1/rpc/lhq_ai_spend_')) return json(200, 0);
  if (p.endsWith('user_status')) return one({ banned: false });
  if (p.endsWith('user_subscriptions')) return one({ role: 'pro', trial_ends_at: null, current_period_end: '2099-01-01T00:00:00.000Z' });
  if (req.method === 'GET') return json(200, []);
  return new Response(null, { status: 201 });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });
const standInFetch = globalThis.fetch;
const { POST: HYP } = await import('../app/api/hypotheses/[id]/analyze/route.ts');
/* smc-snapshot declares a class with parameter properties, which this Node's type-stripping cannot load: it goes through jiti, as aiTrackerRoutes1631 does. */
const { createJiti } = await import('jiti');
const jiti = createJiti(import.meta.url, { alias: { 'server-only': process.cwd() + '/qa/empty-module.cjs', '@': process.cwd() }, interopDefault: true, moduleCache: false });
const SMC = ((await jiti.import(fileURLToPath(new URL('../app/api/smc-snapshot/route.ts', import.meta.url)))) as { POST: (r: NextRequest) => Promise<Response> }).POST;
const MACRO = ((await jiti.import(fileURLToPath(new URL('../app/api/macro-context/route.ts', import.meta.url)))) as { GET: (r: NextRequest) => Promise<Response> }).GET;
const ONCHAIN = ((await jiti.import(fileURLToPath(new URL('../app/api/onchain/route.ts', import.meta.url)))) as { GET: (r: NextRequest) => Promise<Response> }).GET;
const { POST: STRAT } = await import('../app/api/strategy-research/route.ts');
const TOK = await token();
beforeEach(() => { assert.equal(globalThis.fetch, standInFetch, 'the fetch stand-in is not installed'); net.xai = []; net.inc = []; net.refunds = []; net.updates = []; net.stray = []; xaiAnswer = () => chatOk('A fine answer.'); saveFails = false; });
const post = (fn: (r: NextRequest, c?: unknown) => Promise<Response>, path: string, body: unknown, ctx?: unknown) => fn(new NextRequest(`http://localhost${path}`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', Authorization: `Bearer ${TOK}` } }), ctx);
const get = (fn: (r: NextRequest) => Promise<Response>, path: string) => fn(new NextRequest(`http://localhost${path}`, { method: 'GET', headers: { Authorization: `Bearer ${TOK}` } }));
const hyp = (body: unknown = {}) => post(HYP as never, '/api/hypotheses/h1/analyze', body, { params: Promise.resolve({ id: 'h1' }) });
const lastPrompt = () => { const b = net.xai[net.xai.length - 1].body as { messages?: { content: string }[]; input?: { content: string }[] }; const m = b.messages ?? b.input ?? []; return String(m[m.length - 1].content); };
const GOOD_HYP = 'EVIDENCE_ASSESSMENT:\n1. MET - flows are positive.\nVERDICT:\nCONFIRMED\nCONFIDENCE:\nStrong\nKEY_INSIGHT:\nIt holds.\nNEXT_CHECK:\nWatch flows.';

const INCOMPLETE: [string, () => Response][] = [
  ['an empty string', () => chatOk('')], ['whitespace only', () => chatOk('  \n ')], ['null content', () => chatOk(null)],
  ['cut off at the cap', () => chatOk('HALF-ANSWER-DO-NOT-SHOW that stops mid-sen', { finish_reason: 'length' })],
];
for (const [label, ans] of INCOMPLETE) test(`H1. hypotheses analyze: ${label} gives 502 AI_INCOMPLETE with refunded:true, the use is given back and NOTHING is stored`, async () => {
  xaiAnswer = ans; const res = await hyp(); const text = await res.text(); const b = JSON.parse(text) as { code?: string; refunded?: boolean; error?: string };
  assert.equal(res.status, 502, text); assert.equal(b.code, 'AI_INCOMPLETE'); assert.equal(b.refunded, true); assert.equal(b.error, 'The AI answer was incomplete. Nothing was charged. Try again.');
  assert.deepEqual([net.inc.length, net.refunds.length, net.updates.length], [1, 1, 0], 'one reserve, one refund, and no verdict written');
  assert.ok(!text.includes('HALF-ANSWER-DO-NOT-SHOW'), 'the half answer reached the user');
});

test('H2. hypotheses analyze: a non-2xx answer says only "AI service error" (the provider text stays out) and gives the use back', async () => {
  xaiAnswer = () => json(500, { error: 'PROVIDER-SECRET internal detail' });
  const res = await hyp(); const text = await res.text();
  assert.equal(res.status, 502); assert.equal((JSON.parse(text) as { error?: string }).error, 'AI service error'); assert.ok(!text.includes('PROVIDER-SECRET'), text);
  assert.deepEqual([net.inc.length, net.refunds.length, net.updates.length], [1, 1, 0]);
});

test('H3. hypotheses analyze: a good answer stores the verdict and says saved:true; a failing verdict write still shows the answer but says saved:false', async () => {
  xaiAnswer = () => chatOk(GOOD_HYP);
  const ok = await hyp(); const a = await ok.json() as { saved?: boolean; verdict?: string };
  assert.equal(ok.status, 200); assert.equal(a.saved, true); assert.equal(a.verdict, 'CONFIRMED'); assert.equal(net.updates.length, 1); assert.equal(net.updates[0].grok_verdict, 'CONFIRMED'); assert.equal(net.refunds.length, 0);
  saveFails = true; net.updates = [];
  const bad = await hyp(); const c = await bad.json() as { saved?: boolean; verdict?: string };
  assert.equal(bad.status, 200, 'the answer is shown either way'); assert.equal(c.saved, false); assert.equal(c.verdict, 'CONFIRMED'); assert.equal(net.refunds.length, 0, 'the use is spent: a billed answer is shown');
});

test('H4. hypotheses analyze: a Korean locale in the body ends the prompt with the Korean sentence; an empty body is English', async () => {
  xaiAnswer = () => chatOk(GOOD_HYP);
  await hyp({ locale: 'ko' }); assert.ok(lastPrompt().includes('every section in Korean'), 'ko');
  await hyp({}); assert.ok(!lastPrompt().includes('every section in'), 'an empty body must stay English');
  await hyp({ locale: '__proto__' }); assert.ok(!lastPrompt().includes('every section in'), '__proto__ must stay English');
});

const SMC_GOOD = 'STRUCTURE:\nUptrend with higher highs.\nORDER_BLOCK:\nBullish block near $140.00.\nLIQUIDITY:\nSweep above $149.00.';
const smc = (body: unknown = { asset: 'BTC', tf: '1h' }) => post(SMC, '/api/smc-snapshot', body);

test('S1. SMC: the prompt carries the price now and ONLY closed candles (the forming one is dropped): "Price now", "LAST 20 CLOSED CANDLES", the last closed close 149 and never the forming 150 as a candle', async () => {
  xaiAnswer = () => chatOk(SMC_GOOD); const res = await smc(); assert.equal(res.status, 200, await res.clone().text());
  const p = lastPrompt();
  assert.ok(p.includes('Price now: $150.00'), p.slice(0, 500));
  assert.ok(p.includes('LAST 20 CLOSED CANDLES (OHLCV):') && !p.includes('LAST 20 CANDLES (OHLCV):'), 'the candle list is not labelled closed');
  assert.ok(p.includes('the candle still forming is not in the list below'));
  assert.ok(!/C:150\.00|close[^\n]*\b150\.00\b.*\n.*$/m.test(p.split('LAST 20 CLOSED CANDLES')[1] ?? ''), 'the forming candle (close 150) is listed as a closed candle');
});

test('S2. SMC: a line naming a price nothing supports (inside the price band but outside the candles read, $250 here) is dropped (readSanity) and a supported line is kept', async () => {
  xaiAnswer = () => chatOk('STRUCTURE:\nUptrend.\nORDER_BLOCK:\nBullish block near $140.00.\nLIQUIDITY:\nTarget sweep at $250.00 soon.');
  const res = await smc({ asset: 'BNB', tf: '1h' }); const b = await res.json() as { analysis?: string };
  assert.equal(res.status, 200); assert.ok(b.analysis?.includes('$140.00'), 'a supported price must stay'); assert.ok(!b.analysis?.includes('250.00'), 'an unsupported price was kept: ' + b.analysis);
});

for (const [label, ans] of INCOMPLETE) test(`S3. SMC: ${label} gives 502 AI_INCOMPLETE and the use is given back`, async () => {
  xaiAnswer = ans; const res = await smc({ asset: 'BTC', tf: '4h' }); const text = await res.text(); const b = JSON.parse(text) as { code?: string; refunded?: boolean; error?: string };
  assert.equal(res.status, 502, text); assert.equal(b.code, 'AI_INCOMPLETE'); assert.equal(b.refunded, true); assert.equal(b.error, 'The AI answer was incomplete. Nothing was charged. Try again.');
  assert.deepEqual([net.inc.length, net.refunds.length], [1, 1]); assert.ok(!text.includes('HALF-ANSWER-DO-NOT-SHOW'));
});

test('S4. SMC: a read with nothing left after the price check is incomplete too, and a second call is NOT served from the cache of the failed one', async () => {
  xaiAnswer = () => chatOk('Target sweep at $250.00 soon.');
  const first = await smc({ asset: 'ETH', tf: '15m' }); const f = await first.json() as { code?: string };
  assert.equal(first.status, 502); assert.equal(f.code, 'AI_INCOMPLETE'); assert.deepEqual([net.inc.length, net.refunds.length], [1, 1]);
  xaiAnswer = () => chatOk(SMC_GOOD);
  const second = await smc({ asset: 'ETH', tf: '15m' }); assert.equal(second.status, 200, 'the failed read was cached');
  assert.equal(net.xai.length, 2, 'the second call must reach the AI again');
});

test('S5. SMC: the cache is per language (a Korean read and an English read of the same asset and timeframe are two AI calls; a repeat of the Korean one is cached), and the locale reaches the prompt', async () => {
  xaiAnswer = () => chatOk(SMC_GOOD);
  await smc({ asset: 'SOL', tf: '1h', locale: 'ko' }); assert.ok(lastPrompt().includes('every section in Korean'));
  await smc({ asset: 'SOL', tf: '1h' }); assert.equal(net.xai.length, 2, 'English must not be served the Korean read'); assert.ok(!lastPrompt().includes('every section in'));
  await smc({ asset: 'SOL', tf: '1h', locale: 'ko' }); assert.equal(net.xai.length, 2, 'a repeat in the same language is cached');
});

test('L1. macro-context reads ?locale= and caches per language; the locale reaches the prompt', async () => {
  xaiAnswer = () => chatOk('MACRO READ text.');
  const a = await get(MACRO, '/api/macro-context?locale=ru'); assert.equal(a.status, 200, await a.clone().text()); assert.ok(lastPrompt().includes('every section in Russian'));
  await get(MACRO, '/api/macro-context'); assert.equal(net.xai.length, 2, 'English must not be served the Russian read'); assert.ok(!lastPrompt().includes('every section in'));
  await get(MACRO, '/api/macro-context?locale=ru'); assert.equal(net.xai.length, 2, 'a repeat in the same language is cached');
  await get(MACRO, '/api/macro-context?locale=__proto__'); assert.equal(net.xai.length, 2, '__proto__ is English: served from the English cache');
});

test('L2. on-chain reads ?locale= and caches per language; the locale reaches the prompt', async () => {
  const answer = JSON.stringify({ hashrate_trend: 'up', summary: 'ok' });
  xaiAnswer = () => json(200, { model: 'grok-4.3', usage: {}, output: [{ type: 'message', content: [{ text: answer }] }] });
  const a = await get(ONCHAIN, '/api/onchain?locale=zh'); assert.equal(a.status, 200, await a.clone().text()); assert.ok(lastPrompt().includes('every section in Simplified Chinese'));
  await get(ONCHAIN, '/api/onchain'); assert.equal(net.xai.length, 2, 'English must not be served the Chinese read'); assert.ok(!lastPrompt().includes('every section in'));
  await get(ONCHAIN, '/api/onchain?locale=zh'); assert.equal(net.xai.length, 2, 'a repeat in the same language is cached');
});

test('L3. strategy research reads body.locale (Arabic here) and an empty body stays English', async () => {
  xaiAnswer = () => chatOk('THEORETICAL_EDGE:\nsomething');
  await post(STRAT, '/api/strategy-research', { description: 'buy dips on btc when RSI is below thirty', locale: 'ar' }); assert.ok(lastPrompt().includes('every section in Arabic'));
  await post(STRAT, '/api/strategy-research', { description: 'buy dips on btc when RSI is below thirty' }); assert.ok(!lastPrompt().includes('every section in'));
});
