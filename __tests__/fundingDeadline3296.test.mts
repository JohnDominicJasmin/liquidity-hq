/* QA: PR #3296 (#1651 DATA-1), GET /api/funding answers within one overall deadline. The REAL route, with the exchanges stood in and timers faked.
 *   F1  Binance never answers, Bybit answers: the route replies at the 12 s deadline with the Bybit rates and Binance empty
 *   F2  neither answers and nothing was ever read: the route still replies at the deadline (an error or a stale table), it does not hang
 * F2 runs FIRST, on a cold cache: after F1 the route would answer from the table it has just read and F2 would prove nothing.
 * WHAT THIS CANNOT PROVE: the venues' own timing. */
import test, { after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

process.env.NEXT_PUBLIC_APP_ENV = 'dev';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://stand-in.invalid';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon_stand_in_key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service_stand_in_key';
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){};export function captureMessage(){}', shortCircuit: true };
    return next(specifier, context);
  }`));

const w = { bybitAnswers: true };
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
const never = () => new Promise<Response>(() => {});
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.host === 'stand-in.invalid') return json([]);
  if (/bybit|bytick/.test(url.host) && w.bybitAnswers) return json({ retCode: 0, result: { list: [{ symbol: 'BTCUSDT', fundingRate: '0.0001', nextFundingTime: String(Date.now() + 3_600_000), fundingIntervalHour: '8' }] } });
  return never();
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });

const { GET } = await import('../app/api/funding/route.ts');
const flush = async () => { for (let i = 0; i < 50; i++) await new Promise((r) => setImmediate(r)); };
const run = async () => {
  let res: Response | null = null; let err: unknown = null;
  const p = GET(new Request('http://localhost/api/funding') as never).then((r: Response) => { res = r; }, (e: unknown) => { err = e; });
  await flush(); mock.timers.tick(11_900); await flush();
  const early = res !== null || err !== null;
  mock.timers.tick(200); await flush();
  return { early, get res() { return res as Response | null; }, get err() { return err; }, p };
};

test('F2. both venues hanging, nothing read yet: the route still replies at the deadline instead of hanging', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    w.bybitAnswers = false;
    const r = await run();
    assert.equal(r.early, false, 'CONTROL: it answered before 11.9 s, so it was not the deadline that ended the wait');
    assert.equal(r.err, null, String(r.err));
    assert.ok(r.res, 'no reply 12.1 s in with both venues silent');
  } finally { mock.timers.reset(); }
});

test('F1. Binance hanging, Bybit fine: the reply comes at the 12 s deadline with Bybit rates and Binance empty', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    w.bybitAnswers = true;
    const r = await run();
    assert.equal(r.early, false, 'CONTROL: the route answered before 11.9 s, so the deadline was not what ended it');
    assert.equal(r.err, null, String(r.err));
    assert.ok(r.res, 'no reply 12.1 s in: one hanging venue holds the whole read');
    assert.equal(r.res.status, 200);
    const body = await r.res.json() as { data?: Array<{ coin: string; binance: number | null; bybit: number | null }> };
    const btc = (body.data ?? []).find((x) => x.coin === 'btc');
    assert.ok(btc && btc.bybit != null, 'the Bybit rate is missing: ' + JSON.stringify(body).slice(0, 200));
    assert.equal(btc.binance ?? null, null);
  } finally { mock.timers.reset(); }
});

