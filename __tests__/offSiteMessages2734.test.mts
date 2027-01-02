/* QA: PR #2734 (off-site failing-text sweep, PM 2026-11-20), what users get OUTSIDE the site (Telegram, the daily summary) states only what it has.
 *
 * THE WRITTEN RULES (PR body; the literals below come from it, never from the code under test):
 *   R1  daily summary: buildDailySummaryMessages takes an optional `squeezeKnown` (false -> NO squeeze block; absent / true -> the block exactly as before). The call site in checkDailySummary passes
 *       "some coin has a funding read or a long/short read"; with no read at all the block is left out, because "None at or above your threshold" would be false.
 *   R2  squeeze alert: the Funding line and the L/S line are each left out when their source is missing (the other stays); never a "-" placeholder.
 *   R3  distribution alert: "Built from inputs worth N of 100 points." when scoreableMax < 100, and nothing at 100.
 *   R4  macro reminder: Estimate / Prev are joined from what exists (no 'undefined', no dangling separator).
 *   R5  news alert: a missing Source line is omitted (it used to THROW and drop every later item of the run).
 *   R6  whale alert (both venues): a size that is NaN / undefined / below the threshold queues nothing; a size AT the threshold queues.
 *   M1  no produced message carries 'undefined', 'NaN', 'null' or '[object' anywhere.
 *
 *   B1-B3  the real lib buildDailySummaryMessages    D1-D5  the real checkDailySummary call site    S1-S5  the real checkSqueezeAlerts    T1-T3  the real checkDistribution (stubbed score, then the real scorer)
 *   A1-A2  the macro reminder's message builder    N1-N3  the real checkNews    W1-W4  the real checkWhales
 *
 * HOW IT RUNS: lib/dailySummary.ts is imported as it is. The route files do not export these builders (a route may export only handlers), so each is CUT out of the file by name with the TypeScript parser, its types stripped, and rebuilt with
 * new Function, given a small stand-in world (a fake fetch, a recording tg(), a fixed cooldown) and the route's own helpers (escapeHtml, fmtSignalPrice, runBatched, calcSqueezeScore ...) cut the same way, so the SOURCE of the rule is what runs.
 * A route function catches its own errors, so every negative case sits beside a positive control that must produce a message (a missing name in the stand-in world would otherwise read as "nothing sent" and pass).
 * WHAT THIS CANNOT PROVE: a real Telegram send, the real feeds, or the macro cron's own GET loop (only its message builder is cut out). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { takerWindow, sellersIntoStrength, hourDivergence } from '../lib/cvdRule.ts';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as nodeModule from 'node:module';
import { buildDailySummaryMessages, topMovers, squeezeSetups, type Mover, type SqueezeRead } from '../lib/dailySummary.ts';
import { computeDistributionScore } from '../lib/distribution.ts';
import { classifyNews, isBreaking } from '../lib/classify.ts';
import { squeezeEngine } from '../lib/squeezeEngine.ts';
import { symbolDenominationFactor } from '../lib/coins.ts';
import { tgKeep, localizeTelegram, tgText } from '../lib/telegramI18n.ts';

const stripTypeScriptTypes = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const ts = createRequire(import.meta.url)('typescript') as typeof import('typescript');
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const ALERT = 'app/api/telegram/alert/route.ts', MACRO = 'app/api/macro-alert/route.ts';

/** The source of one named function or const (anywhere in the file), types stripped. */
function cut(rel: string, name: string): string {
  const src = read(rel); const sf = ts.createSourceFile(rel, src, ts.ScriptTarget.ES2022, true); let found: string | null = null;
  const visit = (n: import('typescript').Node) => {
    if (found) return;
    if (ts.isFunctionDeclaration(n) && n.name?.text === name) found = n.getText(sf);
    else if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === name) found = 'const ' + n.getText(sf);
    else ts.forEachChild(n, visit);
  };
  visit(sf); assert.ok(found, `CONTROL: ${name} was not found in ${rel}`);
  return stripTypeScriptTypes(found!);
}
/** Rebuild `name` from the route's own source, with `deps` cut from the same file and `env` as the free names it uses. */
function build<T>(rel: string, name: string, deps: string[], env: Record<string, unknown>): T {
  const code = [...deps.map((d) => cut(rel, d)), cut(rel, name)].join('\n'); const keys = Object.keys(env);
  return new Function(...keys, `${code}\nreturn ${name};`)(...keys.map((k) => env[k])) as T;
}
const BAD = /undefined|NaN|\bnull\b|\[object/;
const clean = (m: string, where: string) => assert.doesNotMatch(m, BAD, `${where}: a placeholder word reached the message:\n${m}`);
/* RE-ANCHORED for #3261: funding says per 8 h, the squeeze alert and summary list taker flow and volume when read, whale and news alerts carry the event time (alertAtToken), 'Large BUY trade', 'POSSIBLE DISTRIBUTION'. */
const STAMP = 'Sent 12:00';

/* ── B: the real builder ── */
const mover: Mover = { coin: 'btc', label: 'BTC', changePct: 4.2, price: 100000, high: 101000, low: 95000 };
const setup: SqueezeRead = { coin: 'btc', label: 'BTC', score: 80, dir: 'LONG_LIQ', fundingPct: 0.06, longPct: 70 };
const bo = { dateStr: 'Fri 20 Nov', movers: [mover], threshold: 70, stamp: STAMP };
const HEAD = '☀️ <b>Daily Summary - Fri 20 Nov</b>\n\n📈 <b>Biggest 24 h moves</b>\n<b>BTC</b> · Up\n+4.20% in 24 h · now $100,000 · 24 h range $95,000 - $101,000';
const SQ_NONE = '⚡ <b>Squeeze setups (score 70+)</b>\nNone at or above your threshold (70).';
const SQ_ONE = '⚡ <b>Squeeze setups (score 70+)</b>\n• <b>BTC</b> long-heavy positioning, score 80/100 (funding +0.0600% per 8 h, 70% of accounts long)';

test('B1. squeezeKnown false: no squeeze block at all, whether or not a setup is passed in', () => {
  assert.deepEqual(buildDailySummaryMessages({ ...bo, setups: [], squeezeKnown: false }), [`${HEAD}\n\n<i>${STAMP}</i>`]);
  assert.deepEqual(buildDailySummaryMessages({ ...bo, setups: [setup], squeezeKnown: false }), [`${HEAD}\n\n<i>${STAMP}</i>`]);
  for (const m of buildDailySummaryMessages({ ...bo, setups: [setup], squeezeKnown: false })) { assert.doesNotMatch(m, /Squeeze setups|None at or above|⚡/); clean(m, 'B1'); }
});
test('B2. squeezeKnown true or absent: the block is exactly as before (the "None" sentence with no setups, the setup line with one)', () => {
  for (const extra of [{}, { squeezeKnown: true }]) {
    assert.deepEqual(buildDailySummaryMessages({ ...bo, setups: [], ...extra }), [`${HEAD}\n\n${SQ_NONE}\n\n<i>${STAMP}</i>`], JSON.stringify(extra));
    assert.deepEqual(buildDailySummaryMessages({ ...bo, setups: [setup], ...extra }), [`${HEAD}\n\n${SQ_ONE}\n\n<i>${STAMP}</i>`], JSON.stringify(extra));
  }
});
test('B3. the flag changes only the squeeze block: the moves and the stamp are identical either way', () => {
  const on = buildDailySummaryMessages({ ...bo, setups: [setup] })[0], off = buildDailySummaryMessages({ ...bo, setups: [setup], squeezeKnown: false })[0];
  assert.ok(off.startsWith(HEAD) && on.startsWith(HEAD) && on.endsWith(`<i>${STAMP}</i>`) && off.endsWith(`<i>${STAMP}</i>`)); assert.ok(on.length > off.length);
});

/* ── D: the real call site ── */
type Sent = { to: string; text: string };
async function summaryText(frMap: Record<string, number | null>, lsMap: Record<string, number | null>): Promise<string> {
  const sent: Sent[] = [];
  const fn = build<(token: string, recipients: unknown[], muted: Map<string, Set<string>>, stamp: string, fr: unknown, ls: unknown, th: Map<string, unknown>, extras: unknown) => Promise<string[]>>(ALERT, 'checkDailySummary', ['isMutedFor', 'squeezeOf', 'DEFAULT_THRESHOLDS'], {
    isDailySummaryOn: () => true, getSupabaseAdmin: () => ({ from: () => ({}) }), selectAllRows: async () => ({ data: [], error: null }), T: { user_settings: 'user_settings' }, summaryHour: (h: unknown) => Number(h),
    CHAT_TZ: new Map(), DEFAULT_DAILY_SUMMARY_HOUR: 7, summaryDueNow: () => true, lastSentAt: () => 0, fetchMovers24h: async () => [mover], COINS: ['btc', 'eth'], LABELS: { btc: 'BTC', eth: 'ETH' }, squeezeEngine,
    tgDateLocale: () => 'en', CHAT_LANG: new Map(), topMovers, squeezeSetups, buildDailySummaryMessages, markSent: () => {}, tg: async (_t: string, to: string, text: string) => { sent.push({ to, text }); return { sent: 1 }; },
  });
  const fired = await fn('tok', [{ userId: 'u1', chatId: '111' }], new Map(), STAMP, frMap, lsMap, new Map(), {});
  assert.deepEqual(fired, ['Daily summary (1)'], 'CONTROL: the summary was not sent at all (the stand-in world is missing a name)'); assert.equal(sent.length, 1); assert.equal(sent[0].to, '111');
  assert.ok(sent[0].text.includes('Biggest 24 h moves') && sent[0].text.endsWith(`<i>${STAMP}</i>`), 'CONTROL: the moves and the stamp are in every summary');
  clean(sent[0].text, 'daily summary'); return sent[0].text;
}

test('D1. no funding read and no long/short read for ANY coin: the summary goes out with NO squeeze block', async () => {
  const t = await summaryText({ btc: null, eth: null }, { btc: null, eth: null });
  assert.doesNotMatch(t, /Squeeze setups|None at or above|⚡/); assert.ok(t.endsWith(`\n\n<i>${STAMP}</i>`));
});
test('D2. one coin has a funding read, the rest nothing: the block is there ("None at or above" is TRUE: a real read scored under the threshold)', async () => {
  const t = await summaryText({ btc: 0.0001, eth: null }, { btc: null, eth: null }); assert.ok(t.includes(SQ_NONE), t);
});
test('D3. only a long/short read exists: the block is there', async () => {
  const t = await summaryText({ btc: null, eth: null }, { btc: null, eth: 0.7 }); assert.ok(t.includes(SQ_NONE), t);
});
test('D4. a funding read of exactly 0 is a read (not "missing"): the block is there', async () => {
  const t = await summaryText({ btc: 0, eth: null }, { btc: null, eth: null }); assert.ok(t.includes(SQ_NONE), t);
});
test('D5. both reads present and a setup over the threshold: the setup line is listed', async () => {
  const t = await summaryText({ btc: 0.0006, eth: null }, { btc: 0.7, eth: null }); assert.ok(t.includes(SQ_ONE), t);
});

/* ── S: the real squeeze alert ── */
async function squeezeBody(fr: number | null, ls: number | null, extra?: { takerBuyRatio: number | null; volRatio: number | null }): Promise<string | undefined> {
  const queue: Array<{ body: string }> = [];
  const fn = build<(stamp: string, fr: unknown, ls: unknown, prices: unknown, queue: unknown[], recipients: unknown[], th: Map<string, unknown>, extras: unknown) => Promise<string[]>>(ALERT, 'checkSqueezeAlerts', ['squeezeOf', 'DEFAULT_THRESHOLDS', 'CD'], { COINS: ['btc'], LABELS: { btc: 'BTC' }, squeezeEngine });
  await fn(STAMP, { btc: fr }, { btc: ls }, { btc: 100000 }, queue, [{ userId: 'u1', chatId: '1' }], new Map([['u1', { rsiOb: 70, rsiOs: 30, squeezeThreshold: 40, antiChopEnabled: false }]]), extra ? { btc: extra } : {});
  const b = queue[0]?.body; if (b !== undefined) { clean(b, 'squeeze alert'); assert.doesNotMatch(b, /<b>-<\/b>|: -\n|-%/, `a dash placeholder reached the alert:\n${b}`); } return b;
}
/* S1, S2, S4 and S5 are RE-ANCHORED on purpose for #3253 (one squeeze engine): a direction needs TWO agreeing inputs with 40 points on the dominant side, so funding alone or the long/short share alone is no alert any more.
   The line-presence rules they pinned (a present Funding or L/S line stays, a missing one is not printed as a dash) are kept in the "b" cells with a second input from the snapshot (taker flow), so an alert still goes out. */
test('S1. funding present, long/short missing: ONE input is no alert any more (short-heavy and long-heavy funding alone)', async () => {
  assert.equal(await squeezeBody(-0.0004, null), undefined); assert.equal(await squeezeBody(0.0006, null), undefined);
});
test('S1b. funding present, long/short missing, a taker flow read as the second input: the Funding line stays and there is no L/S line', async () => {
  assert.equal(await squeezeBody(-0.0004, null, { takerBuyRatio: 0.70, volRatio: null }), '⚡ <b>SHORT-HEAVY POSITIONING - BTC/USDT</b>\nScore: <b>55/100</b>\n\nFunding: <b>-0.0400%</b> per 8 h (shorts paying heavily)\nTaker buys (2 h): <b>70%</b>\n\nPositioning is short-heavy.\n\n<i>Sent 12:00</i>');
});
test('S2. long/short present, funding missing: ONE input is no alert any more (both directions)', async () => {
  assert.equal(await squeezeBody(null, 0.2), undefined); assert.equal(await squeezeBody(null, 0.7), undefined);
});
test('S2b. long/short present, funding missing, a taker flow read as the second input: the L/S line stays and there is no Funding line', async () => {
  const b = await squeezeBody(null, 0.7, { takerBuyRatio: 0.30, volRatio: null }); assert.ok(b !== undefined && b.includes('L/S Ratio: <b>70.0% long / 30.0% short</b>') && !b.includes('Funding:') && b.includes('Score: <b>55/100</b>'), String(b));
});
test('S3. both present: both lines, Funding first, one blank line before the closing sentence (unchanged for a complete alert)', async () => {
  assert.equal(await squeezeBody(-0.0004, 0.2), '⚡ <b>SHORT-HEAVY POSITIONING - BTC/USDT</b>\nScore: <b>80/100</b>\n\nFunding: <b>-0.0400%</b> per 8 h (shorts paying heavily)\nL/S Ratio: <b>20.0% long / 80.0% short</b>\n\nPositioning is short-heavy.\n\n<i>Sent 12:00</i>');
  assert.equal(await squeezeBody(0.0006, 0.7), '🔥 <b>LONG-HEAVY POSITIONING - BTC/USDT</b>\nScore: <b>80/100</b>\n\nFunding: <b>+0.0600%</b> per 8 h (longs paying heavily)\nL/S Ratio: <b>70.0% long / 30.0% short</b>\n\nPositioning is long-heavy.\n\n<i>Sent 12:00</i>');
});
test('S4. a funding read of exactly 0 with a long/short read is ONE signalling input (0 is neutral): no alert on its own; with a second input the Funding line is present, not missing', async () => {
  assert.equal(await squeezeBody(0, 0.7), undefined, 'funding 0 does not speak, so a long share alone is one input');
  const b = await squeezeBody(0, 0.7, { takerBuyRatio: 0.30, volRatio: null }); assert.ok(b !== undefined && b.includes('Funding: <b>+0.0000%</b> per 8 h (longs paying heavily)\nL/S Ratio: <b>70.0% long / 30.0% short</b>'), String(b));
});
test('S5. a long/short read of exactly 0 % long is ONE signalling input: no alert on its own; with a second input the L/S line is present (100 % short), not missing', async () => {
  assert.equal(await squeezeBody(null, 0), undefined);
  const b = await squeezeBody(null, 0, { takerBuyRatio: 0.70, volRatio: null }); assert.ok(b !== undefined && b.includes('L/S Ratio: <b>0.0% long / 100.0% short</b>') && !b.includes('Funding:'), String(b));
});

/* ── T: the real distribution alert ── */
function klines(): unknown[][] {
  return Array.from({ length: 26 }, (_, i) => { const vol = i === 25 ? 200 : 100; return [0, 0, 0, 0, i === 25 ? '103' : '100', String(vol), 0, 0, 0, String(vol * 0.35)]; });
}
/* #3657 (row 225, CVD is one rule): the distribution alert reads "sellers into strength" from the last 48 CLOSED 15-minute futures candles of the coin (49 rows: the forming one is left out): price up 1 % or more from the first open to the last close while the takers sold on balance (taker buy quote [10] against the quote volume [7]). The world below serves those rows for the 15-minute URL, written from that rule:
 *   'strength'  +3 % over the window, takers net selling: sellers12h TRUE (25 points)
 *   'flat'      +0.5 % over the window, takers net selling: READ and not seen (false: nothing scored, the 25 points still reachable)
 *   'unknown'   no 15-minute rows came back (or a row without a taker split): UNKNOWN is not false: nothing scored and the 25 points are not reachable */
type Flow = 'strength' | 'flat' | 'unknown';
function rows15(flow: Flow): unknown[][] | null {
  if (flow === 'unknown') return null;
  const lastClose = flow === 'strength' ? 103 : 100.5;
  return Array.from({ length: 49 }, (_, i) => { const first = i === 0, closedLast = i === 47; return [i * 900_000, first ? '100' : '101', '104', '99', closedLast ? String(lastClose) : '101', '1', (i + 1) * 900_000 - 1, '100', 1, '0.35', '35']; });
}
async function distBody(opts: { bySym: boolean; flow?: Flow; score?: { score: number; scoreableMax: number; reasons: string[] } }): Promise<string | undefined> {
  const queue: Array<{ body: string }> = [];
  const json = (v: unknown) => ({ ok: true, json: async () => v });
  const fn = build<(stamp: string, fr: unknown, queue: unknown[], muted: Set<string>, skip: unknown) => Promise<string[]>>(ALERT, 'checkDistribution', ['runBatched', 'CD', 'futures15mThisPass', 'futures15m', 'topRatio1hHeld', 'topRatio1h'], {
    takerWindow, sellersIntoStrength, SELLERS_WINDOW_CANDLES: 48,   /* the rule's window: 48 closed 15-minute candles */
    COINS: ['btc'], BINANCE_PERP: { btc: 'BTCUSDT' }, BYBIT_SYMS: opts.bySym ? { btc: 'BTCUSDT' } : {}, LABELS: { btc: 'BTC' },
    exchangeFetch: async (url: string) => url.includes('interval=15m') ? (rows15(opts.flow ?? 'strength') ? json(rows15(opts.flow ?? 'strength')) : { ok: false, json: async () => null }) : url.includes('/fapi/v1/klines') ? json(klines()) : url.includes('topLongShortPositionRatio') ? json([{ longAccount: '0.40' }]) : json({ result: { list: [] } }),
    fetchBybitOi5m: async () => ({ result: { list: [] } }), noteSkip: () => {}, bootstrapReadings: () => [1, 2], trendBetween: () => 'weak_down',   /* RE-ANCHORED for #3253: weak_up scores nothing now; weak_down (both falling) is the 8-point OI reading */ runCounters: { bybitKlineCalls: 0, candleCacheHits: 0 }, /* #2938: the check counts its candle read */
    computeDistributionScore: opts.score ? () => ({ label: 'Distribution', inputsPresent: 8, inputsTotal: 8, ...opts.score }) : computeDistributionScore, onCooldown: () => false, markSent: () => {},
  });
  await fn(STAMP, { btc: 0.0005 }, queue, new Set(), {});
  const b = queue[0]?.body; if (b !== undefined) clean(b, 'distribution alert'); return b;
}
test('T1. scoreableMax under 100: "Built from inputs worth N of 100 points." right under the score; at 100 nothing (score and scoreableMax stubbed to literals)', async () => {
  const r = ['Sellers into strength'];
  assert.equal(await distBody({ bySym: false, score: { score: 62, scoreableMax: 85, reasons: r } }), '💰 <b>POSSIBLE DISTRIBUTION - BTC/USDT</b>\nScore: <b>62/100</b>\nBuilt from inputs worth 85 of 100 points.\n\nPrice still up <b>+3.0%</b> in 24h, while these distribution signs show:\n• Sellers into strength\n\n\n\n<i>Sent 12:00</i>');
  assert.equal(await distBody({ bySym: false, score: { score: 75, scoreableMax: 100, reasons: r } }), '💰 <b>POSSIBLE DISTRIBUTION - BTC/USDT</b>\nScore: <b>75/100</b>\n\nPrice still up <b>+3.0%</b> in 24h, while these distribution signs show:\n• Sellers into strength\n\n\n\n<i>Sent 12:00</i>');
});
test('T2. the boundaries: 99 and 60 print the line, 100 does not', async () => {
  const r = ['x'];
  assert.match((await distBody({ bySym: false, score: { score: 80, scoreableMax: 99, reasons: r } }))!, /\nBuilt from inputs worth 99 of 100 points\.\n/);
  assert.match((await distBody({ bySym: false, score: { score: 45, scoreableMax: 60, reasons: r } }))!, /\nBuilt from inputs worth 60 of 100 points\.\n/);
  assert.doesNotMatch((await distBody({ bySym: false, score: { score: 100, scoreableMax: 100, reasons: r } }))!, /Built from inputs/);
});
test('T3. through the real scorer: no Bybit open-interest read -> 25+15+15+15+10 = 80 reachable, the line says 80; with it -> 88 reachable (the OI section is worth 8 since #3253) and the line says 88', async () => {
  const a = (await distBody({ bySym: false }))!; assert.ok(a, 'CONTROL: no alert was queued for a coin that scores 80 of 80');
  assert.deepEqual(a.split('\n').slice(0, 4), ['💰 <b>POSSIBLE DISTRIBUTION - BTC/USDT</b>', 'Score: <b>80/100</b>', 'Built from inputs worth 80 of 100 points.', '']);
  assert.ok(a.includes('• Sellers into strength\n• 65% taker sells\n• Whales 40% long\n• Retail longs paying\n• Vol 2.0x on sells'), a);
  const b = (await distBody({ bySym: true }))!; assert.ok(b, 'CONTROL: no alert was queued for a coin that scores 88 of 88');
  assert.deepEqual(b.split('\n').slice(0, 4), ['💰 <b>POSSIBLE DISTRIBUTION - BTC/USDT</b>', 'Score: <b>88/100</b>', 'Built from inputs worth 88 of 100 points.', '']); assert.ok(b.includes('• Positions unwinding'), b);
});

/* ── A: the macro reminder's message builder, cut out of the cron's GET ── */
/* RE-ANCHORED for #3581 (A7): the reminder is written per recipient language: msgIn(timeZone, locale) reads its lines from the chat's label table (tgText) and falls back to the English default when there is none. */
function macroMsg(event: { name: string; isoDate: string; estimate?: unknown; previous?: unknown }, labelsByLocale: Map<string, Record<string, string> | null> = new Map(), locale = 'en'): string {
  const msgIn = build<(tz: string | null, locale: string) => string>(MACRO, 'msgIn', [], { emoji: '🔴', minsStr: 60, event, eventTimeIn: () => '14:30 UTC', tgText, labelsByLocale, telegramText: build<(v: unknown) => string>(MACRO, 'telegramText', [], {}) /* #2838: the builder escapes the calendar's text */ });
  const m = msgIn(null, locale); clean(m, 'macro reminder'); return m;
}
const ev = { name: 'US CPI', isoDate: '2026-11-20T14:30:00Z', impact: 'high' };
const MHEAD = '🔴 <b>Macro event in ~60 min</b>\n\n<b>US CPI</b>\n🕐 14:30 UTC\n', MTAIL = '\n<i>High-impact release</i>';
test('A1. estimate and previous both present: one line, joined by a separator', () => assert.equal(macroMsg({ ...ev, estimate: '3.1%', previous: '3.0%' }), `${MHEAD}Estimate: <b>3.1%</b>  |  Prev: 3.0%\n${MTAIL}`));
test('A2. previous without an estimate: the line starts with "Prev:" (no leading separator); estimate alone has no trailing one', () => {
  assert.equal(macroMsg({ ...ev, previous: '3.0%' }), `${MHEAD}Prev: 3.0%\n${MTAIL}`); assert.equal(macroMsg({ ...ev, estimate: '3.1%' }), `${MHEAD}Estimate: <b>3.1%</b>\n${MTAIL}`);
});
test('A3. neither (absent, empty, null, undefined): no figures line at all, no stray separator', () => {
  for (const f of [{}, { estimate: '', previous: '' }, { estimate: null, previous: null }, { estimate: undefined, previous: '' }]) {
    const m = macroMsg({ ...ev, ...f }); assert.equal(m, `${MHEAD}${MTAIL}`, JSON.stringify(f)); assert.doesNotMatch(m, /\|/);
  }
});
/* A4/A5 (#3581 A7, the rule: each chat's reminder is in that chat's language; a language with no table, or a table that could not be read, gets English). The labels below are stand-ins with the same markup as the English lines. */
const KO = { TG_MACRO_EVENT_SOON: '<b>{mins}분 후 매크로 이벤트</b>', TG_MACRO_ESTIMATE: '예상: <b>{value}</b>', TG_MACRO_PREV: '이전: {value}', TG_MACRO_HIGH_IMPACT: '<i>중요 발표</i>' };
test('A4. a chat whose language has labels gets every line in that language, the figures still joined from what exists, the calendar text still escaped', () => {
  const labels = new Map([['ko', KO]]);
  assert.equal(macroMsg({ ...ev, name: 'CPI <MoM> & core', estimate: '<3.1%', previous: '3.0%' }, labels, 'ko'),
    '🔴 <b>60분 후 매크로 이벤트</b>\n\n<b>CPI &lt;MoM&gt; &amp; core</b>\n🕐 14:30 UTC\n예상: <b>&lt;3.1%</b>  |  이전: 3.0%\n\n<i>중요 발표</i>');
  assert.equal(macroMsg({ ...ev, previous: '3.0%' }, labels, 'ko'), '🔴 <b>60분 후 매크로 이벤트</b>\n\n<b>US CPI</b>\n🕐 14:30 UTC\n이전: 3.0%\n\n<i>중요 발표</i>');
  assert.equal(macroMsg({ ...ev }, labels, 'ko'), '🔴 <b>60분 후 매크로 이벤트</b>\n\n<b>US CPI</b>\n🕐 14:30 UTC\n\n<i>중요 발표</i>');
});
test('A5. a language with no labels (not read, null, or another language only) gets the English reminder, and one chat\'s language does not leak into another', () => {
  const english = macroMsg({ ...ev, estimate: '3.1%', previous: '3.0%' });
  assert.equal(macroMsg({ ...ev, estimate: '3.1%', previous: '3.0%' }, new Map([['ko', null]]), 'ko'), english);
  assert.equal(macroMsg({ ...ev, estimate: '3.1%', previous: '3.0%' }, new Map([['ko', KO]]), 'ru'), english);
  assert.equal(macroMsg({ ...ev, estimate: '3.1%', previous: '3.0%' }, new Map([['ko', KO]]), 'en'), english);
  assert.equal(macroMsg({ ...ev, estimate: '3.1%', previous: '3.0%' }, new Map([['ko', { ...KO, TG_MACRO_PREV: '이전 <b>{value}' }]]), 'ko').includes('Prev: 3.0%'), true);   // a label whose markup differs from the English line is not used
});

/* ── N: the real news alert ── */
async function newsRun(items: Array<Record<string, unknown>>): Promise<{ sent: string[]; fired: string[]; now: number }> {
  const sent: string[] = []; const now = Math.floor(Date.now() / 1000);
  const fn = build<(token: string, recipients: unknown[], muted: Map<string, Set<string>>, stamp: string) => Promise<string[]>>(ALERT, 'checkNews', ['escapeHtml', 'isMutedFor', 'recipientChatIds', 'alertAtToken', 'CD'], {
    tgKeep, classifyNews, isBreaking, onCooldown: () => false, markSent: () => {}, owedChats: () => null, addOwed: () => {}, clearOwed: () => {}, clearOwedKey: () => {}, FINNHUB_KEY: 'k',   /* RE-ANCHORED for #3648 (row 187): the four owed-chat helpers; none is owed in this run */
    fetch: async (url: string) => url.includes('category=crypto') ? { ok: true, json: async () => items.map((i) => ({ datetime: now, ...i })) } : { ok: false, json: async () => [] },
    tg: async (_t: string, _to: unknown, text: string) => { sent.push(localizeTelegram(text, 'en', null)); return { sent: 1 }; },   // what the real tg() does to an English message: the tgKeep markers are removed before the send
  });
  const fired = await fn('tok', [{ userId: 'u1', chatId: '111' }], new Map(), STAMP); for (const s of sent) clean(s, 'news alert'); return { sent, fired, now };
}
/* RE-ANCHORED for #3250: a red headline goes out as a Breaking Alert only when it is market-moving (lib/classify.ts isBreaking), so the two headlines carry a market word. */
const H1 = 'Major exchange hack drains $50M as withdrawals halted', H2 = 'Exchange hack drains funds from hot wallet';
test('N1. with a source: the Source line is there, exactly', async () => {
  const { sent, now } = await newsRun([{ id: 1, headline: H1, source: 'Reuters' }]);
  assert.deepEqual(sent, ['🚨 <b>Breaking Alert</b>\n\n<b>Major exchange hack drains $50M as withdrawals halted</b>\nSource: Reuters\nPublished: __ALERT_AT_' + now * 1000 + '__\n\n<i>Sent 12:00</i>']);
});
test('N2. a missing source (absent, undefined, null, empty) does not throw: the alert goes out with NO Source line', async () => {
  for (const src of [{}, { source: undefined }, { source: null }, { source: '' }]) {
    const { sent, fired, now } = await newsRun([{ id: 2, headline: H1, ...src }]);
    assert.deepEqual(sent, ['🚨 <b>Breaking Alert</b>\n\n<b>Major exchange hack drains $50M as withdrawals halted</b>\nPublished: __ALERT_AT_' + now * 1000 + '__\n\n<i>Sent 12:00</i>'], JSON.stringify(src)); assert.equal(fired.length, 1); assert.doesNotMatch(sent[0], /Source/);
  }
});
test('N3. a sourceless item no longer drops the rest of the run: the next items still send, in order', async () => {
  const { sent, fired } = await newsRun([{ id: 3, headline: H1 }, { id: 4, headline: H2, source: 'AP' }, { id: 5, headline: H1 + ' again' }]);
  assert.equal(sent.length, 3, `expected 3 alerts, got ${sent.length}`); assert.equal(fired.length, 3); assert.ok(sent[1].includes('Source: AP') && !sent[0].includes('Source') && !sent[2].includes('Source'));
  assert.equal(classifyNews(H1), 'red', 'CONTROL: the headline is a breaking one'); assert.equal(classifyNews(H2), 'red');
});
test('N4. #3250: a red headline with no market word is NOT sent as a Breaking Alert (it stays on the News page); a market-moving one still is. (The route reads only the last 10 minutes, so the one-hour age cap never bites here.)', async () => {
  const NOT_MARKET = 'Missile attack closes the strait';
  assert.equal(classifyNews(NOT_MARKET), 'red', 'CONTROL: it is a red headline'); assert.equal(isBreaking('red', NOT_MARKET, 60), false, 'CONTROL: but not a breaking one'); assert.equal(isBreaking('red', H1, 60), true, 'CONTROL: the market one is');
  const r = await newsRun([{ id: 6, headline: NOT_MARKET, source: 'AP' }, { id: 7, headline: H1, source: 'AP' }]);
  assert.equal(r.sent.length, 1, 'expected the market headline only, got ' + r.sent.length + ': ' + r.sent.join(' | '));
  assert.ok(r.sent[0].includes(H1) && !r.sent.some((t) => t.includes('Missile')), 'the wrong item went out'); assert.equal(r.fired.length, 1);
});

/* ── W: the real whale alert (both venues) ── */
type Trades = { bybit?: unknown[]; binance?: unknown[] };
async function whaleRun(t: Trades): Promise<{ queue: Array<{ body: string; title: string }>; fired: string[] }> {
  const queue: Array<{ body: string; title: string }> = [];
  const fn = build<(stamp: string, queue: unknown[], skip: unknown) => Promise<string[]>>(ALERT, 'checkWhales', ['runBatched', 'fmtSignalPrice', 'alertAtToken', 'CD'], {
    BYBIT_SYMS: { hype: 'HYPEUSDT' }, BINANCE_PERP: { fet: 'FETUSDT' }, WHALE_THRESHOLD: { hype: 500_000, fet: 250_000 }, LABELS: { hype: 'HYPE', fet: 'FET' }, symbolDenominationFactor,
    fetchOrSkip: async (url: string) => ({ json: async () => url.includes('bybit.com') ? { result: { list: t.bybit ?? [] } } : (t.binance ?? []) }),
    onCooldown: () => false, markSent: () => {},
  });
  const fired = await fn(STAMP, queue, {}); for (const q of queue) clean(q.body + q.title, 'whale alert'); return { queue, fired };
}
const bb = (size: unknown, price: unknown = '20', side = 'Buy') => ({ time: String(Date.now()), price, size, side });
const BN_T = Date.now();
const bn = (q: unknown, p: unknown = '0.5', m = false) => ({ p, q, m, T: BN_T });
const HYPE_AT = bb('25000');   // 20 x 25000 = 500000 exactly
const FET_AT = bn('500000');   // 0.5 x 500000 = 250000 exactly

test('W1. Bybit venue: a size at the threshold queues (control), a NaN, undefined, empty, missing or below-threshold size queues nothing', async () => {
  const ok = await whaleRun({ bybit: [HYPE_AT] }); assert.equal(ok.queue.length, 1, 'CONTROL: an at-threshold trade must queue');
  assert.equal(ok.queue[0].body, '🔷 <b>HYPE Large BUY trade</b>\n\nSize: <b>$500K</b> at $20.0000\nTime: __ALERT_AT_' + Number(HYPE_AT.time) + '__\nSignal: Large aggressive buy\n\n<i>Sent 12:00</i>'); assert.equal(ok.queue[0].title, 'Large BUY trade $500K');
  for (const [name, trade] of [['NaN size', bb('x')], ['undefined size', bb(undefined)], ['empty size', bb('')], ['NaN price', bb('25000', 'x')], ['no fields', { time: String(Date.now()) }], ['just under', bb('24999.99')], ['far under', bb('1')]] as const) {
    const { queue, fired } = await whaleRun({ bybit: [trade] }); assert.equal(queue.length, 0, `${name}: queued ${JSON.stringify(queue)}`); assert.deepEqual(fired, [], name);
  }
});
test('W2. Binance venue (FET): the same, a size at the threshold queues, a NaN / undefined / below-threshold size does not', async () => {
  const ok = await whaleRun({ binance: [FET_AT] }); assert.equal(ok.queue.length, 1, 'CONTROL: an at-threshold trade must queue');
  assert.equal(ok.queue[0].body, '🔷 <b>FET Large BUY trade</b>\n\nSize: <b>$250K</b> at $0.5000\nTime: __ALERT_AT_' + BN_T + '__\nSignal: Large aggressive buy\n\n<i>Sent 12:00</i>');
  const sell = await whaleRun({ binance: [bn('500000', '0.5', true)] }); assert.match(sell.queue[0].body, /FET Large SELL trade[\s\S]*Large aggressive sell/);
  for (const [name, trade] of [['NaN size', bn('x')], ['undefined size', bn(undefined)], ['empty size', bn('')], ['NaN price', bn('500000', 'x')], ['no fields', {}], ['just under', bn('499999')], ['far under', bn('1')]] as const) {
    const { queue, fired } = await whaleRun({ binance: [trade] }); assert.equal(queue.length, 0, `${name}: queued ${JSON.stringify(queue)}`); assert.deepEqual(fired, [], name);
  }
});
test('W3. a garbled trade FIRST does not hide a real one behind it (both venues): exactly the real one is queued, with a clean size', async () => {
  const a = await whaleRun({ bybit: [bb('x'), bb(undefined), bb('100000')] }); assert.equal(a.queue.length, 1); assert.match(a.queue[0].body, /Size: <b>\$2\.00M<\/b> at \$20\.0000/);
  const b = await whaleRun({ binance: [bn('x'), bn('1'), bn('1000000')] }); assert.equal(b.queue.length, 1); assert.match(b.queue[0].body, /Size: <b>\$500K<\/b> at \$0\.5000/);
});
test('W4. both venues in one run: each queues its own at-threshold trade and nothing else', async () => {
  const { queue, fired } = await whaleRun({ bybit: [bb('x'), HYPE_AT], binance: [bn('x'), FET_AT] });
  assert.equal(queue.length, 2); assert.deepEqual(fired, ['HYPE whale BUY $500K', 'FET whale BUY $250K']);
});

/* THE THREE STATES OF THE 12-HOUR READING through the real scorer (#3657): true scores and is listed; READ AND NOT SEEN scores nothing but its points stay reachable; UNKNOWN scores nothing and its points are NOT reachable (a missing read is not a "no"). */
test('T4. sellers into strength: seen is listed with its 25 points; read-and-not-seen and unknown are not listed; the scorer keeps the 25 reachable for the first and not for the second', async () => {
  const seen = (await distBody({ bySym: false, flow: 'strength' }))!; assert.ok(seen, 'CONTROL: seen: an alert was queued'); assert.ok(seen.includes('• Sellers into strength'), seen); assert.ok(seen.includes('Score: <b>80/100</b>') && seen.includes('worth 80 of 100'), seen);
  for (const flow of ['flat', 'unknown'] as const) { const body = await distBody({ bySym: false, flow }); assert.ok(body === undefined || !body.includes('Sellers into strength'), flow + ': "Sellers into strength" is listed although it was ' + (flow === 'flat' ? 'read and not seen' : 'not read') + ': ' + body); }
  /* the three states of the input through the real scorer, from the PR's rule: true scores 25, false = read and not seen (0, the points stay reachable), null = unknown (0, the points are not reachable) */
  const base = { change24hPct: 3, takerBuyRatio: 0.35, takerBasis: 'candles', oiTrend: null, whaleLongRatio: 0.40, fundingRatePct: 0.05, volRatio: 2, priceBelowVwap: null };
  const one = (s: boolean | null) => computeDistributionScore({ ...base, sellers12h: s } as never)!;
  const yes = one(true), no = one(false), unk = one(null);
  assert.equal(yes.score - no.score, 25, 'seen is worth 25 points'); assert.equal(no.score, unk.score, 'read-and-not-seen and unknown both score nothing'); assert.equal(no.scoreableMax - unk.scoreableMax, 25, 'the 25 points are reachable when the reading was made and not when it was not'); assert.equal(yes.scoreableMax, no.scoreableMax); assert.equal(no.inputsPresent - unk.inputsPresent, 1, 'unknown is one input fewer');
});

/* THE RULE ITSELF, worked out here from its words (not the app's functions): last 4 / 48 closed 15-minute candles (the newest row is forming and is left out), price from the first open to the last close, net taker volume = taker buys minus taker sells in quote currency (taker buy quote [10] against quote volume [7]); 1.5 % for the hour, 1 % for twelve hours; a row without a taker split or too few rows is unknown. */
test('T5. the rule: windows, thresholds, boundaries and unknown, against the app\'s functions', () => {
  const mk = (n: number, o: { open?: number; close?: number; buy?: number; quote?: number; forming?: number[] }): unknown[][] => { const rows = Array.from({ length: n }, (_, i) => [0, i === 0 ? String(o.open ?? 100) : '100', '0', '0', i === n - 2 ? String(o.close ?? 100) : '100', '0', 0, String(o.quote ?? 100), 0, '0', String(o.buy ?? 50)]); rows[n - 1] = o.forming ?? [0, '100', '0', '0', '999', '0', 0, '1', 0, '0', '1']; return rows; };
  const expectNet = (n: number, buy: number, quote: number) => n * (2 * buy - quote);
  const w4 = takerWindow(mk(5, { close: 101.6, buy: 40, quote: 100 }), 4)!; assert.equal(w4.net, expectNet(4, 40, 100)); assert.ok(Math.abs(w4.pricePct - 1.6) < 1e-9, 'the forming row (close 999) is left out'); assert.equal(sellersIntoStrength(w4), true); assert.equal(hourDivergenceRule(w4), 'bearish'); assert.equal(hourDivergence(w4), 'bearish', 'the app reads the same hour divergence as the rule written here');
  const edge = takerWindow(mk(5, { close: 101.4, buy: 40, quote: 100 }), 4)!; assert.equal(hourDivergenceRule(edge), null, '1.4 % is under the hour threshold'); assert.equal(hourDivergence(edge), null, 'the app: 1.4 % is not an hour divergence'); assert.equal(sellersIntoStrength(edge), true, 'but over the 1 % of the 12-hour reading');
  const under = takerWindow(mk(49, { close: 100.9, buy: 40, quote: 100 }), 48)!; assert.equal(sellersIntoStrength(under), false, '0.9 % over twelve hours is not strength'); assert.equal(sellersIntoStrength(takerWindow(mk(49, { close: 101.1, buy: 40, quote: 100 }), 48)!), true, '1.1 % counts');
  assert.equal(sellersIntoStrength(takerWindow(mk(49, { close: 103, buy: 50, quote: 100 }), 48)!), false, 'price up while takers are flat on balance (net 0): not sellers');
  assert.equal(takerWindow(mk(4, {}), 4), null, 'too few rows (the forming one is not a window row)'); assert.equal(takerWindow(mk(5, {}).map((r, i) => (i === 2 ? [0, '100', '0', '0', '100', '0', 0, '100'] : r)), 4), null, 'a row without a taker split: unknown, never zero');
  const bull = takerWindow(mk(5, { close: 98.4, buy: 60, quote: 100 }), 4)!; assert.equal(hourDivergenceRule(bull), 'bullish'); assert.equal(hourDivergence(bull), 'bullish', 'the app: price down 1.6 % with net buying is bullish');
});
const hourDivergenceRule = (w: { net: number; pricePct: number }) => (w.pricePct >= 1.5 && w.net < 0 ? 'bearish' : w.pricePct <= -1.5 && w.net > 0 ? 'bullish' : null);
