/* #1667 acceptance on the REAL alert cron (app/api/telegram/alert/route.ts GET), run after run.
 *
 * #1667's own acceptance, written as the oracle: "stubbed Telegram failure -> the alert stays active and is retried next run; kill switch on
 * -> no alert consumed; success -> consumed once". Plus the rule QA's review of #1669 added: a resend must not state an old price as current.
 *
 * HOW IT RUNS: the route imports types as values (DistributionInputs, and lib/waveTrend.ts's OHLCV), which Node's type stripping rejects,
 * so a load hook runs every repo .ts file through the repo's own TypeScript (transpile only, nothing else changes). The network is a
 * stand-in: Supabase (one Pro user with a linked chat, its price alerts, feature flags, everything else empty), Bybit (BTC's price), and
 * Telegram (ok or 403, recording every message). Date is Node's mocked clock, so the backoff and the 15 s flag cache are stepped exactly.
 * The held messages live in the route's module state, so the tests run in order on one process, as the cron's runs do.
 *
 * WHAT IT CANNOT PROVE: a real bot, two overlapping cron runs, or a server restart (which drops held messages by design, #1669). */
import test, { after } from 'node:test';
import { register } from 'node:module';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';

const REPO = new URL('../', import.meta.url).href;
const TS = new URL('../node_modules/typescript/lib/typescript.js', import.meta.url).href;
const sentryStub = 'export const captureException = (...a) => { (globalThis.__qaSentry ??= []).push(a); }; export default { captureException };';
register('data:text/javascript,' + encodeURIComponent(`
  import { readFile } from 'node:fs/promises';
  import { fileURLToPath } from 'node:url';
  let ts;
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(sentryStub)}), shortCircuit: true };
    return next(specifier, context);
  }
  export async function load(url, context, next) {
    if (url.startsWith(${JSON.stringify(REPO)}) && !url.includes('/node_modules/') && /\\.tsx?$/.test(url)) {
      ts ??= (await import(${JSON.stringify(TS)})).default;
      const src = await readFile(fileURLToPath(url), 'utf8');
      const out = ts.transpileModule(src, { fileName: fileURLToPath(url), compilerOptions: {
        module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, verbatimModuleSyntax: false } });
      return { format: 'module', source: out.outputText, shortCircuit: true };
    }
    return next(url, context);
  }`));

/* A clock that RUNS, plus an offset the tests advance. Not mock.timers: a frozen Date never lets lib/exchangeGuard.ts's Bybit pacing loop
   see its window pass, so every run hung to the route's 28 s timeout (QA's first attempt). Date.now is what the backoff, the flag cache
   and the guard all read. */
const realNow = Date.now.bind(Date);
let offset = 0;
Date.now = () => realNow() + offset;
const tick = (ms: number) => { offset += ms; };
/* HOW MANY RUNS HAVE FINISHED. The route ends every run with one "[alert] ms setup=..." line, so counting those is the only signal this file has that a run is OVER
   (the route keeps its own lock in a module variable). The route answers a caller after 28 s whether or not its run is done, and this file's runs take about 25 s on the
   stand-in's 503 retries: on a slower machine the answer is the timeout note, the run goes on in the background holding the lock, and the NEXT cell's run is answered
   "a run is already in progress" with nothing sent (the two reds B0r and B1 had on #3519 and #3520 at the same place, green on rerun). `run` below waits for it. */
let runsDone = 0;
const realLog = console.log.bind(console);
console.log = (...a: unknown[]) => { if (typeof a[0] === 'string' && a[0].startsWith('[alert] ms setup=')) runsDone++; realLog(...a); };

const SUPABASE = 'http://supabase.invalid';
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'placeholder-anon'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'placeholder-service';
process.env.CRON_SECRET = 'qa-cron-secret'; process.env.TELEGRAM_BOT_TOKEN = 'qa-bot-token';
delete process.env.TELEGRAM_CHAT_ID;
const UID = '77777777-7777-4777-8777-777777777777', CHAT = '4242';
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/* ── the stand-in world ── */
type Alert = { id: number; coin: string; target_price: number; direction: string; label: string; user_id: string | null; created_at: string; active: boolean };
const world = {
  alerts: [] as Alert[],
  btc: 101_000,
  telegram: 'ok' as 'ok' | 'blocked',
  sendingOff: false,                                         // the /ops kill switch (feature flag "telegram")
  priceAlertMessages: [] as string[],                        // every price-alert message Telegram was asked to send
  switchedOff: [] as number[][],                             // ids in each "active: false" write
  upstream: [] as string[],                                  // every call the route made to a PRICE source (not Telegram, not Supabase)
  prices: {} as Record<string, number>,
  omit: [] as string[],                                      // symbols the bulk TICKERS answer leaves out (a coin the bulk price map does not carry)
  fail: false,                                               // price endpoints answer 502 (a failed bulk or klines answer)
  failOff: [] as number[],                                   // alert ids whose switch-off PATCH answers 500 (#2425 B1)
  fng: null as number | null,                                // the Fear & Greed value alternative.me answers with; null = unavailable, as before (#2425 B2)
  failPrefs: null as null | 'muted' | 'thresholds',          // the per-user mutes / thresholds read answers 500 (#2426 B6)
  writes: [] as string[],                                    // every non-GET the route made to Supabase: 'METHOD path body'
  allMessages: [] as string[],                               // EVERY Telegram message, whatever it is
  sends: [] as Array<{ chat: string; text: string }>,         // who each Telegram message was addressed to (#2799)
  oiSyms: [] as string[],                                    // the symbol of every open-interest request, to count requests per coin
  realistic: false,                                          // serve real klines / tickers / open-interest instead of empty lists (see `realistic` below)                      // extra spot prices by symbol, e.g. ETHUSDT, for the multi-coin cells
};
/* ── A STAND-IN THAT SERVES REAL ANSWERS (QA, after Dev's #2218 review: the plain stand-in answers [] to everything it does not know, so every klines read
   is empty, the ribbon scan reads that as a failure and falls over to Bybit, and nothing is ever cacheable - 1,405 calls is the cost of an all-empty
   upstream, not of prod and not of a warm pass). With `world.realistic` on, Bybit and Binance futures/spot klines answer with CLOSED candles plus ONE
   FORMING candle per interval (the newest one open, as an exchange sends it), Bybit tickers answer for every coin the app prices, and open-interest
   answers with 13 points. Prices follow `world.prices` (BTC from `world.btc`), a known value per symbol. */
const coinsP = import('../lib/coins.ts') as Promise<{ BYBIT_SYMS: Record<string, string> }>;
const ivMsOf = (iv: string): number => {
  const n = parseInt(iv, 10);
  if (/^\d+$/.test(iv)) return n * 60_000;                 // Bybit minutes: 1, 5, 60, 240
  if (/^\d+m$/.test(iv)) return n * 60_000;                // Binance 1m, 5m, 30m
  if (/^\d+h$/.test(iv)) return n * 3_600_000;
  if (/^\d+d$/i.test(iv) || iv === 'D') return (n || 1) * 86_400_000;
  if (iv === 'W') return 7 * 86_400_000;
  return 60_000;
};
const basePrice = (symbol: string): number => (symbol === 'BTCUSDT' ? world.btc : world.prices[symbol] ?? 100);
/** Newest-first rows for Bybit; oldest-first arrays for Binance. Row 0 is the FORMING candle (open time = the current interval's start). */
function candleRows(symbol: string, ivMs: number, limit: number) {
  const now = Date.now(); const forming = Math.floor(now / ivMs) * ivMs; const p = basePrice(symbol);
  return Array.from({ length: limit }, (_, i) => {
    const t = forming - i * ivMs; const c = p * (1 + 0.002 * Math.sin(i)); const o = p * (1 + 0.002 * Math.sin(i + 1));   // by INDEX, not by wall-clock time: the same candles on every run and every tree
    return { t, o, h: Math.max(o, c) * 1.001, l: Math.min(o, c) * 0.999, c, v: 100 + (i % 7) };
  });
}
async function realistic(url: URL): Promise<Response | null> {
  const sym = url.searchParams.get('symbol') ?? '';
  if (world.fail && url.host === 'api.bybit.com' && (url.pathname === '/v5/market/tickers' || url.pathname === '/v5/market/kline')) return json(502, { retCode: 10016, retMsg: 'stand-in: bulk or klines answer refused' });
  if (world.fail && url.host === 'api.binance.com') return json(502, { msg: 'stand-in: refused' });
  if (url.host === 'api.bybit.com' && url.pathname === '/v5/market/open-interest') world.oiSyms.push(sym);
  const limit = Number(url.searchParams.get('limit') ?? '200');
  if (url.host === 'api.bybit.com' && url.pathname === '/v5/market/kline') {
    const rows = candleRows(sym, ivMsOf(url.searchParams.get('interval') ?? '1'), limit);
    return json(200, { retCode: 0, result: { list: rows.map(r => [String(r.t), String(r.o), String(r.h), String(r.l), String(r.c), String(r.v), String(r.v * r.c)]) } });
  }
  if ((url.host === 'fapi.binance.com' && url.pathname === '/fapi/v1/klines') || (url.host === 'api.binance.com' && url.pathname === '/api/v3/klines')) {
    const iv = ivMsOf(url.searchParams.get('interval') ?? '1m');
    const rows = candleRows(sym, iv, limit).reverse();
    return json(200, rows.map(r => [r.t, String(r.o), String(r.h), String(r.l), String(r.c), String(r.v), r.t + iv - 1, String(r.v * r.c), 100, '50', '5000', '0']));
  }
  if (url.host === 'api.bybit.com' && url.pathname === '/v5/market/open-interest') {
    const now = Date.now();
    return json(200, { retCode: 0, result: { list: Array.from({ length: limit || 13 }, (_, i) => ({ openInterest: String(1_000_000 + (i % 5) * 1000), timestamp: String(now - i * 300_000) })) } });
  }
  if (url.host === 'api.bybit.com' && url.pathname === '/v5/market/tickers') {
    const { BYBIT_SYMS } = await coinsP;
    const syms = new Set<string>(['BTCUSDT', ...Object.values(BYBIT_SYMS), ...Object.keys(world.prices)].filter(x => !world.omit.includes(x)));
    return json(200, { retCode: 0, result: { list: [...syms].map(symbol => ({ symbol, lastPrice: String(basePrice(symbol)) })) } });
  }
  return null;
}
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.host === 'api.telegram.org') {
    const body = JSON.parse(await req.text()) as { text: string; chat_id?: string | number };
    world.allMessages.push(body.text);
    world.sends.push({ chat: String(body.chat_id), text: body.text });
    if (body.text.includes('Price Alert Triggered')) world.priceAlertMessages.push(body.text);
    return world.telegram === 'ok' ? json(200, { ok: true }) : json(403, { ok: false, description: 'Forbidden: bot was blocked by the user' });
  }
  if (world.realistic && url.origin !== SUPABASE && url.host !== 'api.telegram.org') { if (url.origin !== SUPABASE) world.upstream.push(`${url.host}${url.pathname}${url.search ? '?' + [...url.searchParams.keys()].sort().map(k => `${k}=${['category', 'interval', 'limit', 'period', 'intervalTime'].includes(k) ? url.searchParams.get(k) : '*'}`).join('&') : ''}`); const r = await realistic(url); if (r) return r; }
  if (!world.realistic && url.origin !== SUPABASE) world.upstream.push(`${url.host}${url.pathname}${url.search ? '?' + [...url.searchParams.keys()].sort().map(k => `${k}=${['category', 'interval', 'limit', 'period', 'intervalTime'].includes(k) ? url.searchParams.get(k) : '*'}`).join('&') : ''}`);
  if (url.host === 'api.bybit.com' && url.pathname === '/v5/market/tickers') {
    const spot = [{ symbol: 'BTCUSDT', lastPrice: String(world.btc) }, ...Object.entries(world.prices).map(([symbol, p]) => ({ symbol, lastPrice: String(p) }))];
    return json(200, { retCode: 0, result: { list: url.searchParams.get('category') === 'spot' ? spot : [] } });
  }
  if (url.host === 'api.alternative.me' && world.fng !== null) return json(200, { data: [{ value: String(world.fng), value_classification: 'Extreme Fear', timestamp: String(Math.floor(Date.now() / 1000)) }] });
  if (url.origin !== SUPABASE) return new Response('unavailable in the QA stand-in', { status: 503 });
  const p = url.pathname, m = req.method;
  if (m !== 'GET') world.writes.push(`${m} ${p} ${(await req.clone().text()).slice(0, 3000)}`);
  if (world.failPrefs === 'muted' && p.endsWith('muted_alerts') && m === 'GET') return json(500, { code: 'XX000', message: 'mutes boom' });
  if (world.failPrefs === 'thresholds' && p.endsWith('user_settings') && m === 'GET' && (url.searchParams.get('select') ?? '').includes('rsi_ob')) return json(500, { code: 'XX000', message: 'thresholds boom' });
  if (p.endsWith('app_config')) {
    if (m !== 'GET') return new Response(null, { status: 201 });
    return json(200, url.searchParams.get('key') === 'eq.feature_flags' && world.sendingOff ? [{ value: { telegram: false } }] : []);
  }
  if (p.endsWith('user_subscriptions') && m === 'GET') return json(200, [{ user_id: UID, role: 'pro', trial_ends_at: null, current_period_end: null }]);
  if (p.endsWith('user_settings') && m === 'GET') return json(200, [{ user_id: UID, telegram_chat_id: CHAT, timezone: null }]);
  if (p.endsWith('price_alerts')) {
    if (m === 'GET') return json(200, world.alerts.filter((a) => a.active));
    if (m === 'PATCH') {
      const ids = (url.searchParams.get('id') ?? '').replace(/^in\.\(|\)$/g, '').split(',').filter(Boolean).map(Number);
      const patch = JSON.parse(await req.text()) as { active?: boolean };
      if (patch.active === false && ids.some((i) => world.failOff.includes(i))) return json(500, { code: 'XX000', message: 'switch-off boom' });
      if (patch.active === false) { world.switchedOff.push(ids); for (const a of world.alerts) if (ids.includes(a.id)) a.active = false; }
      return new Response(null, { status: 204 });
    }
  }
  if (m === 'GET') return json(200, []);
  return new Response(null, { status: 201 });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; Date.now = realNow; });

/* Imported as a PROMISE, awaited inside `run`, never with a top-level await - the same hazard #1683 found in arenaCoinLadder: node:test
   registers a file's tests as the module body runs, so registration behind an await lets a slow import leave the file with no tests, the
   runner call it finished, and the `after` hook above restore the real fetch and clock before the tests run. */
const routeP = import('../app/api/telegram/alert/route.ts') as Promise<{ GET: (r: NextRequest) => Promise<Response> }>;
/* The stand-in must still be installed when a test runs - asserted out loud, for the #1683 reason: with the real fetch back, every
   Supabase read fails and the route's own failure handling reads as a product defect. */
const standInFetch = globalThis.fetch;
const run = async () => {
  assert.equal(globalThis.fetch, standInFetch,
    'the network stand-in is not installed: the real fetch is back, so this run measures nothing about the cron - see #1683');
  const { GET } = await routeP;
  const pause = (ms: number) => new Promise((res) => setTimeout(res, ms));
  type Body = { delivery?: { priceAlertsHeld?: number }; note?: string };
  const call = async () => { const r = await GET(new NextRequest('http://localhost/api/telegram/alert', { headers: { 'x-cron-secret': 'qa-cron-secret' } })); return { status: r.status, body: await r.json() as Body }; };
  let done0 = runsDone; let out = await call(); let waited = 0;
  /* the previous run still holds the route's lock: the answer is a no-op that starts nothing, so asking again is free. The first call that is NOT that answer is the run this cell wants. */
  while (out.body.note === 'a run is already in progress' && waited < 600) { await pause(250); waited++; done0 = runsDone; out = await call(); }
  /* this cell's own run was answered by the route's 28 s limit while it is still going: wait until it has finished, so what the cell reads (messages, switch-offs, tallies) is the finished run's, and the next cell finds the lock free. */
  while (typeof out.body.note === 'string' && out.body.note.startsWith('timeout') && runsDone <= done0 && waited < 1200) { await pause(250); waited++; }
  if (waited > 0) realLog(`[run] waited ${(waited * 0.25).toFixed(1)} s for the route's previous or own run to finish (answer note: ${JSON.stringify(out.body.note ?? null)})`);
  return out;
};
const alert = (id: number): Alert => ({ id, coin: 'btc', target_price: 100_000, direction: 'above', label: '', user_id: UID, created_at: new Date(Date.now() - 3_600_000).toISOString(), active: true });
const sentSince = (n: number) => world.priceAlertMessages.slice(n);
const MIN = 60_000;

test('A1. a Telegram failure does NOT consume the alert: it stays active and its message is held', async () => {
  world.alerts = [alert(7)]; world.telegram = 'blocked';
  const r = await run();
  assert.equal(r.status, 200, JSON.stringify(r.body).slice(0, 300));
  assert.equal(world.priceAlertMessages.length, 1, 'the triggered alert was not attempted');
  assert.deepEqual(world.switchedOff, [], 'a failed message switched the alert off: the user loses it silently (#1667)');
  assert.equal(r.body.delivery?.priceAlertsHeld, 1);
});

test('A2. inside the backoff nothing is resent (no duplicate), and the alert stays active', async () => {
  tick(2 * MIN); world.telegram = 'ok';
  const n = world.priceAlertMessages.length;
  await run();
  assert.deepEqual(sentSince(n), [], 'the held message was resent inside its 5-minute backoff');
  assert.deepEqual(world.switchedOff, []);
});

test('A3. after the backoff the message is resent and lands: consumed exactly once, and the resend does not call the old price "Current"', async () => {
  tick(4 * MIN); world.btc = 99_500; // price has moved since the touch
  const n = world.priceAlertMessages.length;
  const r = await run();
  const resent = sentSince(n);
  assert.equal(resent.length, 1, `the held message was sent ${resent.length} times after its backoff`);
  assert.deepEqual(world.switchedOff, [[7]], 'the delivered alert was not switched off exactly once');
  assert.equal(r.body.delivery?.priceAlertsHeld, 0);
  assert.ok(!/Current: \$101,000/.test(resent[0]), 'the resend states the price from the touch (6 minutes ago) as "Current" (QA review of #1669)');
  const n2 = world.priceAlertMessages.length;
  tick(10 * MIN); await run();
  assert.deepEqual(sentSince(n2), [], 'a consumed alert was sent again');
});

test('A4. with sending paused (kill switch), a triggered alert is neither sent nor consumed nor held', async () => {
  tick(MIN); world.alerts.push(alert(8)); world.btc = 101_000; world.sendingOff = true;
  tick(16_000); // past the 15 s feature-flag cache
  const n = world.priceAlertMessages.length, off = world.switchedOff.length;
  const r = await run();
  assert.deepEqual(sentSince(n), [], 'a message went out with the kill switch on');
  assert.equal(world.switchedOff.length, off, 'the kill switch consumed an alert');
  assert.equal(r.body.delivery?.priceAlertsHeld, 0);
});

test('A5. sending resumes: the same alert is delivered once and consumed once', async () => {
  world.sendingOff = false; tick(16_000);
  const n = world.priceAlertMessages.length, off = world.switchedOff.length;
  await run();
  assert.equal(sentSince(n).length, 1);
  assert.deepEqual(world.switchedOff.slice(off), [[8]]);
});

test('A6. an alert edited while its message is held is judged afresh: the old target is never resent', async () => {
  world.alerts.push(alert(9)); world.btc = 101_000; world.telegram = 'blocked';
  tick(MIN); await run();                                         // fails: held for its 100,000 target
  const a9 = world.alerts.find((a) => a.id === 9)!; a9.target_price = 105_000; world.telegram = 'ok';
  tick(6 * MIN);
  const n = world.priceAlertMessages.length;
  const r = await run();
  assert.deepEqual(sentSince(n), [], 'the held message for the OLD target went out after the alert was edited (price 101,000 is below the new 105,000)');
  assert.ok(!world.switchedOff.some((ids) => ids.includes(9)), 'the edited alert was consumed');
  assert.equal(r.body.delivery?.priceAlertsHeld, 0, 'the stale hold was not dropped');
  a9.active = false;
});

test('A6b. an alert whose DIRECTION is edited while its message is held is judged afresh: the old "above" touch is never resent', async () => {
  world.alerts.push(alert(11)); world.btc = 101_000; world.telegram = 'blocked';
  tick(MIN); await run();                                         // fails: held for "above 100,000"
  const a11 = world.alerts.find((a) => a.id === 11)!; a11.direction = 'below'; world.telegram = 'ok';
  tick(6 * MIN);
  const n = world.priceAlertMessages.length;
  const r = await run();
  assert.deepEqual(sentSince(n), [], 'the held "above" message went out after the alert was edited to "below" (price 101,000 is not below 100,000)');
  assert.ok(!world.switchedOff.some((ids) => ids.includes(11)), 'the edited alert was consumed');
  assert.equal(r.body.delivery?.priceAlertsHeld, 0, 'the stale hold was not dropped');
  a11.active = false;
});

test('A7. a hold older than a day is dropped and the alert judged afresh: below target now, nothing is sent', async () => {
  world.alerts.push(alert(10)); world.btc = 101_000; world.telegram = 'blocked';
  tick(MIN); await run();                                         // first failed attempt: the day starts here
  world.btc = 99_000; world.telegram = 'ok';
  tick(24 * 3_600_000 + MIN);
  const n = world.priceAlertMessages.length;
  const r = await run();
  assert.deepEqual(sentSince(n), [], 'a day-old hold was still resent although price is back below target');
  assert.equal(r.body.delivery?.priceAlertsHeld, 0);
});

/* ── #1651: THE NUMBER OF UPSTREAM PRICE CALLS ONE RUN MAKES, ON RECORD BEFORE AND AFTER THE BULK-CALL CHANGE ──────────────────────────────
 *
 * B0 is the BASELINE. Five alerts on five different coins, one of them crossed. It logs every call the route made to a price source (the
 * stand-in records them in `world.upstream`) and asserts the part that must not change whatever the call count becomes: the crossed alert is
 * delivered once and consumed once, the other four stay active and unfired. The count is printed, not asserted here: on the dev tree it is
 * the "before"; B2 (written when Dev's change exists) asserts the "after" is smaller and B3 that the answer is identical. */
test('B0. five alerts on five coins: the crossing fires once, the others stay, and the upstream price calls are logged', async () => {
  world.alerts = [];
  world.prices = { ETHUSDT: 3000, SOLUSDT: 150, XRPUSDT: 0.6, DOGEUSDT: 0.1, ADAUSDT: 0.4 };
  const mk = (id: number, coin: string, target: number): Alert => ({ ...alert(id), coin, target_price: target, direction: 'above' });
  world.alerts = [mk(201, 'eth', 3100), mk(202, 'sol', 140), mk(203, 'xrp', 0.7), mk(204, 'doge', 0.2), mk(205, 'ada', 0.5)];
  const sentBefore = world.priceAlertMessages.length;
  const switchedBefore = world.switchedOff.length;
  world.upstream.length = 0;
  const { status } = await run();
  const kinds = world.upstream.slice();   // the FULL key, with interval and limit, so a category can be split
  const tally: Record<string, number> = {};
  for (const k of kinds) tally[k] = (tally[k] ?? 0) + 1;
  // eslint-disable-next-line no-console
  console.log(`[alert] upstream calls=${world.upstream.length} by endpoint=${JSON.stringify(tally)}`);
  assert.equal(status, 200);
  const sent = sentSince(sentBefore);
  assert.equal(sent.length, 1, `exactly one alert was crossed, so exactly one message must go out; got ${sent.length}`);
  assert.match(sent[0], /SOL/i, 'the delivered message is not about the crossed coin (SOL)');
  assert.deepEqual(world.switchedOff.slice(switchedBefore), [[202]], 'only the crossed alert (id 202) may be consumed');
  assert.deepEqual(world.alerts.filter(a => a.active).map(a => a.id).sort(), [201, 203, 204, 205], 'the four uncrossed alerts must stay active');
});

/* ── B0r: THE SAME QUESTION IN A WORLD WHERE UPSTREAM ANSWERS (QA, after Dev's review of B0) ───────────────────────────────────────────────
 *
 * B0's 1,405 was an all-empty-upstream pass: every klines read came back empty, the ribbon scan read that as a failure and fell over to
 * Bybit, and nothing was cacheable. Here `world.realistic` serves closed candles plus one forming candle per interval, tickers for every coin
 * and open-interest with 13 points. TWO passes in one process, inside the same hour: the first is COLD, the second WARM. The tallies are logged
 * per endpoint (with interval and limit) and in total, and on a tree with Dev's counters (bybitKlineCalls, candleCacheHits in the JSON
 * response) those are logged too. Asserted: the crossing fires once on the first pass and nothing new on the second, the other four stay
 * active, and the warm pass never makes MORE calls than the cold one. The saving itself is B2's job once #2218's head is under it. */
test('B0r. realistic upstream: cold pass then warm pass in the same hour, tallied per endpoint', async () => {
  world.realistic = true;
  try {
    /* ALIGN THE CLOCK so BOTH passes fall inside ONE minute and ONE hour. The 1-minute series expires at a minute boundary: two runs of this same cell on the
       unchanged dev tree gave warm totals 687 and 637 (a difference of exactly the 47 + 3 one-minute reads) depending only on where the wall clock was. 5 s past
       a minute start leaves ~50 s for the two passes; if the minute is past :50 of the hour, move to the next hour's first minute. */
    { const now = Date.now(); const intoHour = now % 3_600_000; tick(intoHour > 3_000_000 ? 3_600_000 - intoHour + 5_000 : 60_000 - (now % 60_000) + 5_000); }
    world.alerts = [];
    world.prices = { ETHUSDT: 3000, SOLUSDT: 150, XRPUSDT: 0.6, DOGEUSDT: 0.1, ADAUSDT: 0.4 };
    const mk = (id: number, coin: string, target: number): Alert => ({ ...alert(id), coin, target_price: target, direction: 'above' });
    world.alerts = [mk(301, 'eth', 3100), mk(302, 'sol', 140), mk(303, 'xrp', 0.7), mk(304, 'doge', 0.2), mk(305, 'ada', 0.5)];
    const tally = () => { const o: Record<string, number> = {}; for (const k of world.upstream) o[k] = (o[k] ?? 0) + 1; return o; };
    const sentBefore = world.priceAlertMessages.length;

    world.upstream.length = 0;
    const cold = await run();
    const coldTally = tally(); const coldTotal = world.upstream.length;
    const sentAfterCold = world.priceAlertMessages.length;

    tick(20_000);                                              // a later pass, the SAME hour
    world.upstream.length = 0;
    const warm = await run();
    const warmTally = tally(); const warmTotal = world.upstream.length;

    const lines = (t: Record<string, number>) => Object.entries(t).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${String(v).padStart(4)} ${k}`).join('\n');
    // eslint-disable-next-line no-console
    console.log(`[B0r] COLD total=${coldTotal}\n${lines(coldTally)}\n[B0r] WARM total=${warmTotal}\n${lines(warmTally)}`);
    const counters = (b: unknown) => { const x = b as { bybitKlineCalls?: number; candleCacheHits?: number }; return JSON.stringify({ bybitKlineCalls: x.bybitKlineCalls ?? null, candleCacheHits: x.candleCacheHits ?? null }); };
    // eslint-disable-next-line no-console
    console.log(`[B0r] counters cold=${counters(cold.body)} warm=${counters(warm.body)}`);

    assert.equal(cold.status, 200); assert.equal(warm.status, 200);
    assert.equal(sentAfterCold - sentBefore, 1, 'the one crossed alert (SOL) must be delivered exactly once on the cold pass');
    assert.equal(world.priceAlertMessages.length, sentAfterCold, 'the warm pass delivered something new: a duplicate or a false crossing');
    assert.deepEqual(world.alerts.filter(a => a.active).map(a => a.id).sort(), [301, 303, 304, 305], 'the four uncrossed alerts must stay active');
    assert.ok(warmTotal <= coldTotal, `the warm pass made MORE calls (${warmTotal}) than the cold one (${coldTotal})`);
  } finally { world.realistic = false; }
});


/* ══ #2218 BEHAVIOUR CELLS (B1, B4, B5, B6, B7, B8) ═══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * "ALERT BEHAVIOUR IS MEANT TO BE IDENTICAL" is a claim about OUTCOMES, so each scenario logs its OUTCOME as one line,
 *     [out] <name> {"sent":[..],"consumed":[..],"active":[..]}
 * and the same file is run on the unchanged dev tree and on #2218's head; the two lines for a scenario must be equal. Inside a cell the
 * invariants that must hold on EITHER tree are asserted; the properties only #2218 has (its counters bybitKlineCalls / candleCacheHits, one
 * open-interest request per coin) are asserted when the counters are present and only LOGGED on a tree without them. The clock is aligned
 * to a minute start before each scenario so the passes fall in one minute and one hour (see B0r). */
const alignClock = () => { const now = Date.now(); const intoHour = now % 3_600_000; tick(intoHour > 3_000_000 ? 3_600_000 - intoHour + 5_000 : 60_000 - (now % 60_000) + 5_000); };
const norm = (t: string) => t.replace(/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?(\.\d+)?Z?/g, '<time>').replace(/\d{1,2}:\d{2}(:\d{2})?\s?(AM|PM|UTC)?/gi, '<time>').replace(/\s+/g, ' ').trim();
const outcome = (name: string, sentBefore: number, switchedBefore: number) => {
  const o = {
    sent: world.priceAlertMessages.slice(sentBefore).map(norm),
    consumed: world.switchedOff.slice(switchedBefore).flat().sort((a, b) => a - b),
    active: world.alerts.filter(a => a.active).map(a => a.id).sort((a, b) => a - b),
  };
  // eslint-disable-next-line no-console
  console.log('[out] ' + name + ' ' + JSON.stringify(o));
  return o;
};
const five = (base: number): Alert[] => {
  const mk = (id: number, coin: string, target: number): Alert => ({ ...alert(id), coin, target_price: target, direction: 'above' });
  return [mk(base + 1, 'eth', 3100), mk(base + 2, 'sol', 140), mk(base + 3, 'xrp', 0.7), mk(base + 4, 'doge', 0.2), mk(base + 5, 'ada', 0.5)];
};
const setWorld = () => { world.realistic = true; world.omit = []; world.fail = false; world.prices = { ETHUSDT: 3000, SOLUSDT: 150, XRPUSDT: 0.6, DOGEUSDT: 0.1, ADAUSDT: 0.4 }; };
const resetWorld = () => { world.realistic = false; world.omit = []; world.fail = false; world.prices = {}; };
const counters = (b: unknown) => b as { bybitKlineCalls?: number; candleCacheHits?: number };
const tallyOf = (re: RegExp) => world.upstream.filter(k => re.test(k)).length;

test('B1. a crossing fires the SAME alert, once, and consumes only that alert (outcome logged for the cross-tree comparison)', async () => {
  try {
    setWorld(); alignClock(); world.alerts = five(400);
    const s0 = world.priceAlertMessages.length, w0 = world.switchedOff.length;
    const r = await run();
    const o = outcome('B1', s0, w0);
    assert.equal(r.status, 200);
    assert.equal(o.sent.length, 1, 'exactly the one crossed alert is delivered');
    assert.match(o.sent[0], /SOL/i); assert.match(o.sent[0], /150/, 'the message states the price the bulk map gave');
    assert.deepEqual(o.consumed, [402]); assert.deepEqual(o.active, [401, 403, 404, 405]);
  } finally { resetWorld(); }
});

test('B4. a coin the bulk tickers answer does NOT carry still evaluates, the other coins still do, and nothing is lost', async () => {
  try {
    setWorld(); world.omit = ['SOLUSDT']; alignClock(); world.alerts = five(410);
    const s0 = world.priceAlertMessages.length, w0 = world.switchedOff.length;
    const r = await run();
    const o = outcome('B4', s0, w0);
    assert.equal(r.status, 200, 'a coin missing from the bulk map must not fail the pass');
    for (const id of [411, 413, 414, 415]) assert.ok(o.active.includes(id), 'alert ' + id + ' (an uncrossed coin) must stay active');
    assert.ok(o.sent.length <= 1, 'more than one message went out: a false crossing');
    // SOL is the coin missing from the bulk map: either it is priced through the per-coin read and fires (consumed [412]), or it is left unevaluated and stays active. Never lost.
    assert.ok(o.consumed.length === 0 || (o.consumed.length === 1 && o.consumed[0] === 412), 'a different alert was consumed: ' + JSON.stringify(o.consumed));
    assert.ok(o.consumed.includes(412) || o.active.includes(412), 'the alert on the missing coin vanished: neither fired nor active');
  } finally { resetWorld(); }
});

test('B5. a failed bulk or klines answer consumes nothing and loses no alert, the pass still answers 200, and the next pass fires the crossing', async () => {
  try {
    setWorld(); alignClock(); world.alerts = five(420);
    world.fail = true;
    const s0 = world.priceAlertMessages.length, w0 = world.switchedOff.length;
    const failed = await run();
    const o1 = outcome('B5-failed', s0, w0);
    assert.equal(failed.status, 200, 'the route must still answer 200 with its normal tally when upstream is down');
    assert.deepEqual(o1.consumed, [], 'an alert was consumed while every price answer was refused');
    assert.equal(o1.sent.length, 0, 'a message went out with no price to justify it');
    assert.deepEqual(o1.active, [421, 422, 423, 424, 425], 'an alert was lost');
    world.fail = false; tick(5 * MIN);                         // the next cron period
    const s1 = world.priceAlertMessages.length, w1 = world.switchedOff.length;
    await run();
    const o2 = outcome('B5-retry', s1, w1);
    assert.equal(o2.sent.length, 1, 'the retry pass must fire the crossing exactly once');
    assert.deepEqual(o2.consumed, [422]);
  } finally { resetWorld(); }
});

test('B6. a 1000x futures symbol is priced PER TOKEN, never as another coin: 1000PEPE at 0.0152 per 1000 is 0.0000152 per PEPE', async () => {
  try {
    setWorld(); alignClock();
    world.prices = { ...world.prices, '1000PEPEUSDT': 0.0152, '1000BONKUSDT': 20 };   // per 1000 tokens, as Bybit quotes them
    const mk = (id: number, coin: string, target: number): Alert => ({ ...alert(id), coin, target_price: target, direction: 'above' });
    world.alerts = [mk(431, 'pepe', 0.000014), mk(432, 'bonk', 0.5), mk(433, 'doge', 0.2)];   // pepe crossed (1.52e-5 > 1.4e-5); bonk 0.02 < 0.5; doge 0.1 < 0.2
    const s0 = world.priceAlertMessages.length, w0 = world.switchedOff.length;
    const r = await run();
    const o = outcome('B6', s0, w0);
    assert.equal(r.status, 200);
    assert.equal(o.sent.length, 1, 'exactly one alert is crossed (PEPE per token)');
    assert.match(o.sent[0], /PEPE/i);
    assert.doesNotMatch(o.sent[0], /0\.0152(?!\d)/, 'the message prints the per-1000 price as if it were per token');
    assert.deepEqual(o.consumed, [431]); assert.deepEqual(o.active, [432, 433], 'BONK (0.02 per token) or DOGE was priced as another coin and fired');
  } finally { resetWorld(); }
});

test('B7. open-interest: one request per coin per pass on #2218 (logged on a tree without the counters)', async () => {
  try {
    setWorld(); alignClock(); world.alerts = five(440);
    world.oiSyms.length = 0; world.upstream.length = 0;
    const r = await run();
    const per: Record<string, number> = {}; for (const x of world.oiSyms) per[x] = (per[x] ?? 0) + 1;
    const max = Math.max(...Object.values(per), 0), coins = Object.keys(per).length;
    // eslint-disable-next-line no-console
    console.log('[B7] open-interest requests=' + world.oiSyms.length + ' coins=' + coins + ' max per coin=' + max + ' counters=' + JSON.stringify({ k: counters(r.body).bybitKlineCalls ?? null, h: counters(r.body).candleCacheHits ?? null }));
    assert.equal(r.status, 200);
    if (typeof counters(r.body).candleCacheHits === 'number') assert.equal(max, 1, 'a coin was asked for its open interest more than once in one pass (the shared request is not shared)');
  } finally { resetWorld(); }
});

test('B8. the hour boundary: after it, the next pass refetches the closed hourly candles once per coin; before it a warm pass does not', async () => {
  try {
    setWorld(); alignClock(); world.alerts = five(450);
    await run();                                               // cold
    tick(20_000); world.upstream.length = 0;
    const warm = await run();
    const warm300 = tallyOf(/kline\?category=spot&interval=60&limit=300/);
    const intoHour = Date.now() % 3_600_000;
    tick(3_600_000 - intoHour + 5_000); world.upstream.length = 0;   // past the next hour boundary
    const after = await run();
    const after300 = tallyOf(/kline\?category=spot&interval=60&limit=300/);
    // eslint-disable-next-line no-console
    console.log('[B8] spot 60/300 reads: warm same hour=' + warm300 + ' after the hour boundary=' + after300 + ' counters warm=' + JSON.stringify({ k: counters(warm.body).bybitKlineCalls ?? null, h: counters(warm.body).candleCacheHits ?? null }) + ' after=' + JSON.stringify({ k: counters(after.body).bybitKlineCalls ?? null, h: counters(after.body).candleCacheHits ?? null }));
    assert.equal(warm.status, 200); assert.equal(after.status, 200);
    if (typeof counters(warm.body).candleCacheHits === 'number') {
      assert.ok(warm300 <= 2, 'a warm pass in the same hour re-read the hourly series (' + warm300 + ' reads)');
      assert.ok(after300 >= 40, 'after the hour boundary the series was not refetched once per coin (' + after300 + ' reads): stale candles would be served');
    }
  } finally { resetWorld(); }
});

/* ── #2425: B1 switch-off per alert (a failing write for one alert); B2 cooldowns consumed only when the run delivered ─────────────────────────────────────────────────────────────────────── */
const fngSent = () => world.allMessages.filter((m) => /Fear &amp; Greed/.test(m)).length;
const resetB = () => { world.failOff = []; world.fng = null; world.telegram = 'ok'; world.sendingOff = false; world.alerts = []; resetWorld(); };

test('NB1. an alert whose switch-off write FAILS is not sent again on the next tick; the others are consumed; the write is retried and lands when the database recovers', async () => {
  try {
    resetB(); tick(30 * MIN); world.btc = 101_000;
    world.alerts = [alert(701), alert(702), alert(703)]; world.failOff = [702];
    const sent0 = world.priceAlertMessages.length, off0 = world.switchedOff.length;
    await run();
    assert.equal(sentSince(sent0).length, 3, 'all three triggered alerts should be delivered once');
    assert.deepEqual(world.switchedOff.slice(off0).flat().sort(), [701, 703], 'the two writes that worked must each have been issued for their own alert');
    assert.equal(world.alerts.find((a) => a.id === 702)?.active, true, 'the failed switch-off leaves 702 active in the database');
    // next tick: 702 is delivered already; it must NOT be sent again, while the write is retried
    tick(6 * MIN); const sent1 = world.priceAlertMessages.length;
    await run();
    assert.deepEqual(sentSince(sent1), [], 'an alert that was already delivered was sent AGAIN because its switch-off had failed (the old batched write repeated it every tick)');
    // the database recovers: the retried write lands, still with no resend
    world.failOff = []; tick(6 * MIN); const sent2 = world.priceAlertMessages.length, off2 = world.switchedOff.length;
    await run();
    assert.deepEqual(sentSince(sent2), [], 'the recovery run re-sent the message');
    assert.deepEqual(world.switchedOff.slice(off2).flat(), [702], 'the pending switch-off was not written when the database recovered');
    assert.equal(world.alerts.find((a) => a.id === 702)?.active, false);
    tick(6 * MIN); const off3 = world.switchedOff.length; await run();
    assert.equal(world.switchedOff.length, off3, 'a switch-off that already landed was written again');
  } finally { resetB(); }
});

test('NB2. Telegram answering an error for EVERY send leaves the Fear & Greed cooldown unconsumed: the next tick sends it; a run that delivers consumes it; a paused run leaves it for the resume', async () => {
  try {
    resetB(); tick(30 * MIN); world.fng = 10;
    // (a) every send fails: nothing delivered, so the cooldown is NOT consumed
    world.telegram = 'blocked'; await run();
    const attempted = fngSent(); assert.ok(attempted >= 1, 'the extreme-fear alert was never even attempted: this cell measured nothing');
    world.telegram = 'ok'; tick(6 * MIN); const a0 = fngSent(); await run();
    assert.ok(fngSent() > a0, 'the alert whose send FAILED was silenced for its whole cooldown (it must be retried on the next tick)');
    // (b) that run delivered, so the cooldown IS consumed: the very next tick does not send it again
    tick(6 * MIN); const b0 = fngSent(); await run();
    assert.equal(fngSent(), b0, 'a DELIVERED alert was sent again on the next tick: its cooldown was not consumed');
    // (c) a paused run (kill switch) leaves a fresh cooldown unconsumed
    resetB(); tick(25 * 3_600_000); world.fng = 10; world.sendingOff = true; tick(16_000);
    const c0 = fngSent(); await run(); assert.equal(fngSent(), c0, 'a message went out with the kill switch on');
    world.sendingOff = false; tick(16_000); const c1 = fngSent(); await run();
    assert.ok(fngSent() > c1, 'the alert was lost to the pause: its cooldown was consumed by a run that sent nothing');
  } finally { resetB(); }
});

/* ── #2426: B6 unreadable mutes or thresholds are UNKNOWN, not "nothing muted / defaults": signal alerts are skipped (price alerts still go), nothing is consumed, a health row says why ───────────────── */
const firedOf = (b: unknown) => ((b as { fired?: string[] }).fired ?? []);
const skippedOf = (b: unknown) => (b as { skipped?: string }).skipped;

test('NP1. mutes UNREADABLE: no signal alert is sent (the Fear & Greed alert waits), the price alert still is, the response says why, a health row alert:prefs is written, and the next tick with a readable table sends the signal (its cooldown was not burned)', async () => {
  try {
    resetB(); world.failPrefs = null; tick(25 * 3_600_000); setWorld(); world.btc = 101_000; world.fng = 10; world.alerts = [alert(801)];   // 25 h: earlier cells consumed the 23 h Fear & Greed cooldown in this same process
    world.failPrefs = 'muted';
    const fng0 = fngSent(), price0 = world.priceAlertMessages.length, w0 = world.writes.length;
    const r = await run();
    assert.equal(r.status, 200); assert.equal(skippedOf(r.body), 'prefs_unreadable', JSON.stringify(r.body).slice(0, 300));
    assert.equal(fngSent(), fng0, 'a signal alert went out while the mutes could not be read: a user who muted it would have received it');
    assert.equal(world.priceAlertMessages.length - price0, 1, 'the price alert (which needs neither mutes nor thresholds) must still be sent');
    await new Promise((res) => setTimeout(res, 1_400));            // the health row is queued and flushed on a 1 s timer (lib/apiHealth.ts FLUSH_INTERVAL_MS), in real time
    assert.ok(world.writes.slice(w0).some((w) => /alert:prefs/.test(w)), `no health row for alert:prefs was written: nobody would know why signal alerts stopped. Writes: ${world.writes.slice(w0).map((w) => w.slice(0, 120)).join(' || ')}`);
    world.failPrefs = null; tick(6 * MIN); const fng1 = fngSent();
    await run();
    assert.ok(fngSent() > fng1, 'the signal alert did not come back once the mutes were readable: its cooldown was burned by the skipped run');
  } finally { resetB(); world.failPrefs = null; }
});

test('NP2. THRESHOLDS unreadable behaves the same way: signal alerts skipped, price alerts still sent', async () => {
  try {
    resetB(); tick(25 * 3_600_000); setWorld(); world.btc = 101_000; world.fng = 10; world.alerts = [alert(811)];
    world.failPrefs = 'thresholds';
    const fng0 = fngSent(), price0 = world.priceAlertMessages.length;
    const r = await run();
    assert.equal(skippedOf(r.body), 'prefs_unreadable', JSON.stringify(r.body).slice(0, 300));
    assert.equal(fngSent(), fng0, 'a signal alert went out on the default thresholds while the user thresholds could not be read');
    assert.equal(world.priceAlertMessages.length - price0, 1);
  } finally { resetB(); world.failPrefs = null; }
});

/* NP3 (the daily summary window) lives in __tests__/dailySummaryWindow.test.mts: a whole cron run per probe costs 10-14 s against this stand-in and the route's own limit is 28 s, so a cell with several runs flaked on a loaded machine. */

/* ── #1632 owner item 3 (#2799): a price alert goes to its owner and to nobody else. Before it, a triggered row with no user_id was BROADCAST to every connected Pro chat and to TELEGRAM_CHAT_ID, its private note included. ── */
test('O1. a triggered alert with NO owner is sent to nobody (the operator chat included) and is left on; an owned alert in the same pass reaches its owner only', async () => {
  const ENV_CHAT = '9999';
  try {
    resetB(); world.failPrefs = null; tick(25 * 3_600_000); setWorld(); world.btc = 101_000;
    process.env.TELEGRAM_CHAT_ID = ENV_CHAT;
    world.alerts = [{ ...alert(901), user_id: null, label: 'ownerless-note' }, { ...alert(902), label: 'owned-note' }];
    const n = world.sends.length, off = world.switchedOff.length;
    const r = await run();
    assert.equal(r.status, 200, JSON.stringify(r.body).slice(0, 300));
    const sent = world.sends.slice(n);
    assert.deepEqual(sent.filter((m) => m.text.includes('ownerless-note')).map((m) => m.chat), [], 'a row with no owner was sent');
    assert.deepEqual(sent.filter((m) => m.text.includes('owned-note')).map((m) => m.chat), [CHAT], 'CONTROL: the owned alert must reach its owner, once, and nobody else');
    assert.deepEqual(world.switchedOff.slice(off).flat(), [902], 'only the delivered alert is switched off');
    assert.equal(world.alerts.find((a) => a.id === 901)?.active, true);
  } finally { delete process.env.TELEGRAM_CHAT_ID; resetB(); world.failPrefs = null; }
});

test('O2. the migration removes ownerless rows and requires an owner: the prod block on the prod table, the dev block on the dev table', async () => {
  const { readFileSync } = await import('node:fs');
  const sql = readFileSync(new URL('../supabase/migrations/20261130a_price_alerts_owner_required.sql', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const at = sql.indexOf('-- ── dev:'); assert.ok(at > 0, 'CONTROL: the dev block marker is gone');
  const statements = (part: string) => part.split('\n').filter((l) => l.trim() && !l.trim().startsWith('--')).map((l) => l.trim().toLowerCase());
  assert.deepEqual(statements(sql.slice(0, at)), ['delete from public.lhq_price_alerts where user_id is null;', 'alter table public.lhq_price_alerts alter column user_id set not null;']);
  assert.deepEqual(statements(sql.slice(at)), ['delete from public.lhq_dev_price_alerts where user_id is null;', 'alter table public.lhq_dev_price_alerts alter column user_id set not null;']);
});
