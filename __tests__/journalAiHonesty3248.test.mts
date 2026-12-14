/* QA: PR #3248 (journal AI tools tell the truth). Pure rules called directly (J1-J6), the REAL thesis-check, behavioral-bias and shadow-account routes run against a stand-in network (R1-R6), and the page wiring read in source (P1).
 * The stand-in answers Supabase, the AI vendor and the exchange candles; no paid call and no real network. Expectations are hand-derived from the PR body, not copied from a run.
 * WHAT THIS CANNOT PROVE: the model's wording, the pages on screen, or real exchange candles. */
import test, { after, beforeEach } from 'node:test';
import { register } from 'node:module';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NextRequest } from 'next/server';
import { thesisMarketBlock, assumptionVerdicts, withoutScoreWhenNothingJudged, THESIS_NO_SCORE_TEXT } from '../lib/thesisData.ts';
import { flaggedBiasSets, flaggedBlock } from '../lib/biasFlags.ts';
import { resolveToolLocale, withToolLanguage } from '../lib/toolLanguage.ts';

const DAY = 86_400_000;
const D0 = Date.UTC(2026, 10, 1);                                   // 2026-11-01 00:00 UTC
const dayStr = (ms: number) => new Date(ms).toISOString().slice(0, 10);
/* 8 daily candles from 2026-11-01: closes 100,102,104,103,110,108,107,109 ; highs close+1 ; lows close-1. The clock sits half-way through the last day, so that day is still forming. */
const CLOSES = [100, 102, 104, 103, 110, 108, 107, 109];
const candles = CLOSES.map((c, i) => ({ time: D0 + i * DAY, open: c - 0.5, high: c + 1, low: c - 1, close: c }));
const NOW = D0 + 7 * DAY + DAY / 2;

test('J1. thesisMarketBlock: price now, the entry-day close, change since, high and low since over CLOSED days; outside the window says "not available"; fewer than 5 candles is null', () => {
  const b = thesisMarketBlock(candles, '2026-11-03', NOW)!;
  assert.ok(b.startsWith('Price now: $109.00'), b);
  assert.ok(b.includes('Close of the entry day (2026-11-03): $104.00 | change from that close to now: +4.8%'), b);        // (109-104)/104 = 4.8077%
  /* closed days after the 3rd: the 4th..7th (the 8th is still forming): highs 104,111,109,108 -> 111 ; lows 102,109,107,106 -> 102 ; 4 days */
  assert.ok(b.includes('Highest high since entry: $111.00 | Lowest low since entry: $102.00 (4 closed days)'), b);
  assert.ok(b.includes('Last 7 closed daily candles (UTC):') && b.includes('2026-11-07 O:106.50 H:108.00 L:106.00 C:107.00') && !b.includes('2026-11-08 O'), 'the forming day must not be listed as closed');
  const out = thesisMarketBlock(candles, '2026-10-01', NOW)!;
  assert.ok(out.includes('Close of the entry day: not available (2026-10-01 is outside the 7 closed days read)') && !out.includes('Highest high since entry'), out);
  assert.ok(thesisMarketBlock(candles, null, NOW)!.includes('not available (no entry date is outside'), 'a missing entry date is "no entry date"');
  assert.equal(thesisMarketBlock(candles.slice(0, 4), '2026-11-02', NOW), null, 'under 5 candles is no data');
  assert.equal(thesisMarketBlock([...candles.slice(0, 4), { time: D0 + 4 * DAY, open: NaN, high: NaN, low: NaN, close: NaN }], '2026-11-02', NOW), null, 'a candle that does not parse does not count toward the 5');
  /* the entry day is the last closed day: no "since" line, but the entry line stays */
  const lastClosed = thesisMarketBlock(candles, '2026-11-07', NOW)!;
  assert.ok(lastClosed.includes('Close of the entry day (2026-11-07): $107.00') && !lastClosed.includes('Highest high since entry'), lastClosed);
});

test('J2. assumptionVerdicts: HOLDS, WEAKENED and INVALIDATED count as judged; CANNOT TELL and CANNOT_TELL do not', () => {
  const t = (lines: string[]) => assumptionVerdicts(`ASSUMPTION_CHECK:\n${lines.join('\n')}\nTHESIS_HEALTH:\nScore: 7/10 - fine\nKEY_RISK:\nx`);
  assert.deepEqual(t(['HOLDS: price is above 100', 'WEAKENED: momentum fades', 'INVALIDATED: it broke 95']), { judged: 3, cannotTell: 0 });
  assert.deepEqual(t(['CANNOT TELL: needs funding data', 'CANNOT_TELL: needs on-chain data']), { judged: 0, cannotTell: 2 });
  assert.deepEqual(t(['1. HOLDS: a', '2) cannot tell: b', 'Assumption 3: INVALIDATED: c', '- WEAKENED: d']), { judged: 3, cannotTell: 1 });
  assert.deepEqual(t(['some prose that names no verdict']), { judged: 0, cannotTell: 0 });
  assert.deepEqual(assumptionVerdicts('no sections at all'), { judged: 0, cannotTell: 0 });
});

test('J3. withoutScoreWhenNothingJudged: an "n/a" line when judged is 0 (whatever the model wrote), unchanged when anything was judged, added when the section is missing', () => {
  const none = 'ASSUMPTION_CHECK:\nCANNOT TELL: a\nCANNOT TELL: b\nTHESIS_HEALTH:\nScore: 9/10 - looks great\nKEY_RISK:\nA risk.';
  const out = withoutScoreWhenNothingJudged(none);
  assert.ok(out.includes(THESIS_NO_SCORE_TEXT) && !out.includes('9/10') && out.includes('KEY_RISK:\nA risk.'), out);
  assert.equal(THESIS_NO_SCORE_TEXT, 'Score: n/a - none of the assumptions could be judged from price data.');
  const some = 'ASSUMPTION_CHECK:\nHOLDS: a\nCANNOT TELL: b\nTHESIS_HEALTH:\nScore: 7/10 - ok\nKEY_RISK:\nr';
  assert.equal(withoutScoreWhenNothingJudged(some), some);
  const noSection = withoutScoreWhenNothingJudged('ASSUMPTION_CHECK:\nCANNOT TELL: a');
  assert.ok(noSection.endsWith(`THESIS_HEALTH:\n${THESIS_NO_SCORE_TEXT}\n`), noSection);
});

test('J4. toolLanguage: only the four fixed names are languages ("__proto__" and "toString" are not); the sentence is appended last for them and the prompt is unchanged for English and unknown codes', () => {
  for (const l of ['ko', 'zh', 'ru', 'ar']) assert.equal(resolveToolLocale(l), l);
  for (const l of ['__proto__', 'toString', 'constructor', 'hasOwnProperty', 'en', 'EN', 'fr', '', null, undefined, 7, {}]) assert.equal(resolveToolLocale(l), 'en', String(l));
  const p = withToolLanguage('PROMPT', 'ko');
  assert.ok(p.startsWith('PROMPT\n\n') && p.includes('every section in Korean') && /\.$/.test(p.trim()), p);
  assert.ok(withToolLanguage('PROMPT', 'zh').includes('Simplified Chinese') && withToolLanguage('PROMPT', 'ru').includes('Russian') && withToolLanguage('PROMPT', 'ar').includes('Arabic'));
  assert.equal(withToolLanguage('PROMPT', 'en'), 'PROMPT'); assert.equal(withToolLanguage('PROMPT', '__proto__'), 'PROMPT'); assert.equal(withToolLanguage('PROMPT', 'fr'), 'PROMPT');
  assert.ok(p.includes('HOLDS') && p.includes('CANNOT TELL'), 'the fixed words must stay in English');
});

type T = { created_at: string; closed_at?: string | null; result: string; coin?: string; stop_loss?: unknown; pnl_usd?: number | null; pnl_r?: number | null; notes?: string };
const dayOfUtc = (t: { created_at?: unknown }) => String(t.created_at).slice(0, 10);

test('J5. flaggedBiasSets: disposition = a LOSS beyond -1R; anchoring = a round stop; momentum = notes naming FOMO or chasing; overtrading = same day after a LOSS that had closed (or has no close time); sums skip null pnl_usd and count them in noPnl', () => {
  const trades: T[] = [
    { created_at: '2026-11-01T09:00:00Z', closed_at: '2026-11-01T10:00:00Z', result: 'LOSS', coin: 'btc', stop_loss: 64123, pnl_usd: -300, pnl_r: -1.5 },
    { created_at: '2026-11-01T11:00:00Z', closed_at: '2026-11-01T12:00:00Z', result: 'WIN', coin: 'eth', stop_loss: 3500, pnl_usd: 100, pnl_r: 2, notes: 'Chasing the move, FOMO' },
    { created_at: '2026-11-02T09:00:00Z', closed_at: null, result: 'LOSS', coin: 'sol', stop_loss: null, pnl_usd: null, pnl_r: -1.2 },
    { created_at: '2026-11-02T13:00:00Z', closed_at: '2026-11-02T14:00:00Z', result: 'WIN', coin: 'sol', stop_loss: 141.37, pnl_usd: 50, pnl_r: 1 },
    { created_at: '2026-11-03T09:00:00Z', closed_at: '2026-11-03T15:00:00Z', result: 'LOSS', coin: 'btc', stop_loss: 63000, pnl_usd: -80, pnl_r: -0.9, notes: 'late entry' },
    { created_at: '2026-11-03T10:00:00Z', closed_at: '2026-11-03T11:00:00Z', result: 'WIN', coin: 'doge', stop_loss: 0.12, pnl_usd: 20, pnl_r: 1 },
  ];
  const s = flaggedBiasSets(trades, dayOfUtc);
  /* disposition: #1 (-1.5R) and #3 (-1.2R); -0.9R is not beyond -1R. #3 has no P&L: left out of the sum, counted apart. */
  assert.deepEqual([s.disposition.count, s.disposition.sumUsd, s.disposition.noPnl], [2, -300, 1]);
  assert.deepEqual(s.disposition.examples, ['2026-11-01 BTC', '2026-11-02 SOL']);
  /* anchoring: stops 3500, 63000, 0.12 are round; 64123 and 141.37 are not; a missing stop is not */
  assert.deepEqual([s.anchoring.count, s.anchoring.sumUsd, s.anchoring.noPnl], [3, 40, 0]);
  /* momentum: the FOMO note and 'late entry' */
  assert.deepEqual([s.momentum.count, s.momentum.sumUsd], [2, 20]);
  /* overtrading: #2 (after a loss that closed an hour earlier) and #4 (the loss before it has no close time); #6 follows a loss that had NOT closed when it was placed */
  assert.deepEqual([s.overtrading.count, s.overtrading.sumUsd, s.overtrading.noPnl], [2, 150, 0]);
  assert.deepEqual(s.overtrading.examples, ['2026-11-01 ETH', '2026-11-02 SOL']);
  /* a set whose trades all lack P&L has NO sum (null, never 0) */
  const onlyNull = flaggedBiasSets([{ created_at: '2026-11-01T09:00:00Z', result: 'LOSS', coin: 'btc', pnl_usd: null, pnl_r: -2 }], dayOfUtc);
  assert.deepEqual([onlyNull.disposition.count, onlyNull.disposition.sumUsd, onlyNull.disposition.noPnl], [1, null, 1]);
  assert.deepEqual([onlyNull.momentum.count, onlyNull.momentum.sumUsd, onlyNull.momentum.noPnl], [0, null, 0]);
});

test('J6. flaggedBlock: the figures as the server added them, "no P&L recorded" for an empty sum, the left-out count only when a sum exists, and the never-add and not-the-cost sentences', () => {
  const trades: T[] = [
    { created_at: '2026-11-01T09:00:00Z', closed_at: '2026-11-01T10:00:00Z', result: 'LOSS', coin: 'btc', stop_loss: 64123, pnl_usd: -300, pnl_r: -1.5 },
    { created_at: '2026-11-02T09:00:00Z', closed_at: null, result: 'LOSS', coin: 'sol', stop_loss: null, pnl_usd: null, pnl_r: -1.2 },
  ];
  const b = flaggedBlock(flaggedBiasSets(trades, dayOfUtc));
  assert.ok(b.includes('- Disposition effect (losses beyond 1R): 2 trades | logged P&L of those trades: -$300.00 (1 with no P&L recorded, left out) | e.g. 2026-11-01 BTC, 2026-11-02 SOL'), b);
  assert.ok(b.includes('- Momentum chasing (notes naming FOMO or chasing): 0 trades | logged P&L of those trades: no P&L recorded'), b);
  const momentumLine = b.split('\n').find((l) => l.startsWith('- Momentum chasing')) ?? '';
  assert.ok(momentumLine.length > 0 && !momentumLine.includes('left out'), 'no left-out count on an empty set');
  assert.ok(b.includes('never add these figures together') && b.includes('not what the trader would have made without the bias'), b);
  const allNull = flaggedBlock(flaggedBiasSets([{ created_at: '2026-11-01T09:00:00Z', result: 'LOSS', coin: 'btc', pnl_usd: null, pnl_r: -2 }], dayOfUtc));
  assert.ok(allNull.includes('Disposition effect (losses beyond 1R): 1 trades | logged P&L of those trades: no P&L recorded | e.g.'), allNull);
});

/* ===== the routes, run for real against a stand-in network ===== */
const sentryStub = 'export const captureException = (...a) => { (globalThis.__qaSentry ??= []).push(a); }; export default { captureException };';
register('data:text/javascript,' + encodeURIComponent(
  `export async function resolve(specifier, context, next) {
     if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(sentryStub)}), shortCircuit: true };
     return next(specifier, context);
   }`));
const SUPABASE = 'http://supabase.invalid';
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'placeholder-anon'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'placeholder-service';
process.env.GROK_API_KEY = 'placeholder-xai';
const UID = '88888888-8888-4888-8888-888888888888'; const EMAIL = 'qa@example.test';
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
let trades: Record<string, unknown>[] = [];
let candleMode: 'ok' | 'down' = 'ok';
const net = { xai: [] as { body: Record<string, unknown> }[], inc: [] as string[], stray: [] as string[], klineUrls: [] as string[] };
const chatOk = (content: unknown) => json(200, { model: 'grok-4.3', usage: { prompt_tokens: 10, completion_tokens: 20 }, choices: [{ message: { role: 'assistant', content } }] });
let xaiAnswer: () => Response = () => chatOk('A fine answer.');
/* Daily candles ending today: 30 closed days then the forming day, closes rising by 1 from 100 (so the numbers in the prompt are known). The clock is the real one; the dates are derived from it. */
const todayMs = Math.floor(Date.now() / DAY) * DAY;
const klines = Array.from({ length: 31 }, (_, i) => { const t = todayMs - (30 - i) * DAY; const c = 100 + i; return [t, String(c - 0.5), String(c + 1), String(c - 1), String(c), '1000']; });
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.origin === 'https://api.x.ai') { net.xai.push({ body: JSON.parse(await req.text()) }); return xaiAnswer(); }
  if (/binance|bybit/.test(url.hostname) && /klines?/.test(url.pathname)) { net.klineUrls.push(req.url); return candleMode === 'ok' ? json(200, klines) : json(500, { msg: 'down' }); }
  if (url.origin !== SUPABASE) { net.stray.push(url.host); throw new Error(`stray request ${req.method} ${req.url}`); }
  const p = url.pathname;
  const one = (row: unknown) => ((req.headers.get('accept') ?? '').includes('vnd.pgrst.object') ? json(200, row) : json(200, [row]));
  if (p === '/auth/v1/.well-known/jwks.json') return json(200, { keys: [JWK] });
  if (p === '/rest/v1/rpc/increment_ai_usage') { const b = JSON.parse(await req.text()); net.inc.push(b.p_column); return json(200, net.inc.length); }
  if (p.endsWith('trades') && req.method === 'GET') return json(200, trades);
  if (p.startsWith('/rest/v1/rpc/lhq_ai_spend_')) return json(200, 0);
  if (p.endsWith('user_status')) return one({ banned: false });
  if (p.endsWith('user_subscriptions')) return one({ role: 'pro', trial_ends_at: null, current_period_end: '2099-01-01T00:00:00.000Z' });
  if (req.method === 'GET') return json(200, []);
  return new Response(null, { status: 201 });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });
const standInFetch = globalThis.fetch;
const { clearCandleCache } = await import('../lib/ribbonCandles.ts');
const { POST: THESIS } = await import('../app/api/thesis-check/route.ts');
const { POST: BIAS } = await import('../app/api/behavioral-bias/route.ts');
const { POST: SHADOW } = await import('../app/api/shadow-account/route.ts');
beforeEach(() => { assert.equal(globalThis.fetch, standInFetch, 'the fetch stand-in is not installed'); net.xai = []; net.inc = []; net.stray = []; net.klineUrls = []; trades = []; candleMode = 'ok'; xaiAnswer = () => chatOk('A fine answer.'); clearCandleCache(); });
const TOK = await token();
const call = (fn: (r: NextRequest) => Promise<Response>, path: string, body: unknown = {}) => fn(new NextRequest(`http://localhost${path}`, {
  method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', Authorization: `Bearer ${TOK}` },
}));
const lastPrompt = () => { const m = net.xai[net.xai.length - 1].body.messages as { content: string }[]; return String(m[m.length - 1].content); };
const entry = dayStr(todayMs - 10 * DAY);
const THESIS_BODY = { symbol: 'BTC', direction: 'LONG', entryDate: entry, thesisText: 'BTC keeps rising on ETF flows', assumptions: ['ETF flows stay positive', 'Price holds above the entry'] };

test('R1. thesis-check: a coin the app does not track is refused 400 COIN_NOT_TRACKED before any candle read, any use or any AI call', async () => {
  const res = await call(THESIS, '/api/thesis-check', { ...THESIS_BODY, symbol: 'NOTACOIN' }); const b = await res.json() as { error?: string };
  assert.equal(res.status, 400); assert.equal(b.error, 'COIN_NOT_TRACKED');
  assert.deepEqual([net.inc.length, net.xai.length, net.klineUrls.length], [0, 0, 0], 'a refused coin must cost nothing and read nothing');
});

test('R2. thesis-check: candles that cannot be read answer 503 DATA_UNAVAILABLE BEFORE the use is charged; no AI call', async () => {
  candleMode = 'down';
  const res = await call(THESIS, '/api/thesis-check', THESIS_BODY); const b = await res.json() as { error?: string; code?: string };
  assert.equal(res.status, 503); assert.equal(b.code, 'DATA_UNAVAILABLE'); assert.ok(/unavailable/i.test(b.error ?? ''), b.error);
  assert.deepEqual([net.inc.length, net.xai.length], [0, 0], 'no use charged and no AI call when there is no data');
});

test('R3. thesis-check: with candles the use is charged once and the prompt carries the data block (price now, entry-day close, high/low since) and no longer says the model has no market data; a Korean locale ends the prompt with the Korean sentence', async () => {
  xaiAnswer = () => chatOk('ASSUMPTION_CHECK:\nHOLDS: price is above the entry close\nCANNOT TELL: ETF flows are not in this data\nTHESIS_HEALTH:\nScore: 7/10 - ok\nKEY_RISK:\nA drop.');
  const res = await call(THESIS, '/api/thesis-check', { ...THESIS_BODY, locale: 'ko' }); const b = await res.json() as { analysis?: string };
  assert.equal(res.status, 200); assert.deepEqual(net.inc, ['thesis_check_count']);
  const p = lastPrompt();
  assert.ok(p.includes('MARKET DATA') && p.includes('Price now: $130.00'), p.slice(0, 600));       // the 31st candle (index 30) closes 130
  assert.ok(p.includes(`Close of the entry day (${entry}): $120.00`), 'the entry day is 10 days before today: index 20, close 120');
  assert.ok(p.includes('Highest high since entry: $130.00') && p.includes('Lowest low since entry: $120.00'), 'highs and lows since entry over the 9 closed days after it');   // closed days after idx 20: idx 21..29 -> high 130, low 120
  assert.ok(!p.includes('You have no live price or market data'), 'the old "no market data" sentence is back');
  assert.ok(p.includes('CANNOT TELL'), 'the new verdict is not offered');
  assert.ok(p.trim().endsWith('.') && p.includes('every section in Korean'), 'the language sentence must come last');
  assert.ok(b.analysis?.includes('Score: 7/10'), 'a judged answer keeps its score');
});

test('R4. thesis-check: an answer where every assumption is CANNOT TELL loses its score line ("n/a" instead), whatever the model wrote', async () => {
  xaiAnswer = () => chatOk('ASSUMPTION_CHECK:\nCANNOT TELL: needs funding data\nCANNOT TELL: needs on-chain data\nTHESIS_HEALTH:\nScore: 9/10 - great\nKEY_RISK:\nA drop.');
  const res = await call(THESIS, '/api/thesis-check', THESIS_BODY); const b = await res.json() as { analysis?: string };
  assert.equal(res.status, 200); assert.ok(b.analysis?.includes(THESIS_NO_SCORE_TEXT) && !b.analysis.includes('9/10'), b.analysis);
});

const closedTrade = (i: number, over: Record<string, unknown> = {}) => ({ id: `t${i}`, coin: 'BTC', direction: 'LONG', result: i % 2 ? 'LOSS' : 'WIN', pnl_usd: i % 2 ? -10 : 20, pnl_r: i % 2 ? -1 : 2, entry_price: 100, stop_loss: 95, exit_price: 101, leverage: 5, created_at: `2026-11-0${(i % 9) + 1}T10:00:00Z`, closed_at: `2026-11-0${(i % 9) + 1}T11:00:00Z`, setup_type: 'breakout', session: 'ny', notes: '', ...over });

test('R5. behavioral-bias: the prompt hands in the flagged block, no longer asks for "Cited trades", averages skip trades with no P&L, a missing stop reads "no stop", and a Korean locale ends it', async () => {
  trades = [
    closedTrade(0, { pnl_usd: 100 }), closedTrade(2, { pnl_usd: null }), closedTrade(4, { pnl_usd: 200 }),   // three wins, one without P&L: average (100+200)/2 = 150
    closedTrade(1, { stop_loss: null, pnl_usd: -30, pnl_r: -2 }), closedTrade(3, { pnl_usd: -10 }),
  ];
  const res = await call(BIAS, '/api/behavioral-bias', { locale: 'ko' }); assert.equal(res.status, 200, await res.clone().text());
  const p = lastPrompt();
  assert.ok(p.includes('FLAGGED TRADES AND THEIR LOGGED P&L (added up by the server'), 'the flagged block is not in the prompt');
  assert.ok(!p.includes('Cited trades') && p.includes('Flagged trades: ['), 'the old "Cited trades" ask is back');
  assert.ok(p.includes('Avg win: $150.00'), 'a win with no P&L was averaged in as $0: ' + (p.match(/Avg win:[^\n]*/) ?? [''])[0]);
  assert.ok(p.includes('SL: no stop') && p.includes('SL: $95'), 'a missing stop must read "no stop"');
  assert.ok(p.includes('Disposition effect (losses beyond 1R): 1 trades | logged P&L of those trades: -$30.00'), (p.match(/- Disposition[^\n]*/) ?? [''])[0]);
  assert.ok(p.trim().endsWith('.') && p.includes('every section in Korean'));
  assert.equal(net.inc.length, 1, 'one use charged for one report');
});

test('R6. shadow-account: the total says how many closed trades have no P&L recorded (never $0), "no stop" for a missing stop, and the locale reaches the prompt', async () => {
  trades = [closedTrade(0), closedTrade(1, { stop_loss: null }), closedTrade(2, { pnl_usd: null }), closedTrade(3), closedTrade(4)];
  const res = await call(SHADOW, '/api/shadow-account', { locale: 'ru' }); assert.equal(res.status, 200, await res.clone().text());
  const p = lastPrompt();
  assert.ok(p.includes('TOTAL P&L: $20.00 (1 closed trades have no P&L recorded and are left out)'), (p.match(/TOTAL P&L:[^\n]*/) ?? [''])[0]);   // 20 -10 + 20 -10 ... = trades 0,1,3,4 -> 20-10-10+20 = 20? see below
  assert.ok(p.includes('SL: no stop'));
  assert.ok(p.trim().endsWith('.') && p.includes('every section in Russian'));
});

test('P1. the page wiring: the journal sends the locale in the shadow, bias and thesis bodies, and a check with no score clears the old score and its date', () => {
  const s = readFileSync(new URL('../components/TradeJournal.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(s.split('body: JSON.stringify({ locale }),').length - 1, 2, 'the shadow and bias bodies must carry the locale');
  assert.ok(/body: JSON\.stringify\(\{[^}]*\blocale,/.test(s.replace(/\n/g, ' ')) || s.includes('          locale,'), 'the thesis body must carry the locale');
  assert.ok(s.includes('lastScore: score, lastScoreDate: score !== undefined ? localDateString() : undefined'), 'a check with no score must clear lastScore and its date');
  assert.ok(!s.includes('lastScore: score ?? th.lastScore'), 'the old keep-the-previous-score rule is back');
});
