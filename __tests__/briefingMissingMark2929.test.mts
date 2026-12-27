/* QA: PR #2929, the morning briefing's input says "no reading" one way, "-". buildBriefingContext is cut from components/BriefingTerminal.tsx and RUN.
 * WHAT IT CANNOT PROVE: what the AI answers with this input. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const src = readFileSync(new URL('../components/BriefingTerminal.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const from = src.indexOf('function buildBriefingContext(');
const to = src.indexOf("return lines.join('\\n');\n}", from);
assert.ok(from >= 0 && to > from, 'CONTROL: the builder was not found');
const code = strip(src.slice(from, to) + "return lines.join('\\n');\n}");
/* #3657 (CVD is one rule): the builder asks cvdSourceExists(coin). It gets the rule as the PR states it, written out here: only a coin with a Binance symbol can have a CVD; PEPE, BONK and XAU have none. */
const cvdSourceExists = (id: string) => !['pepe', 'bonk', 'xau'].includes(id);
const build = new Function('signedUsd', 'hToHM', 'INDICATOR_SETTINGS_RULE', 'cvdSourceExists', `${code}\nreturn buildBriefingContext;`)((v: number) => `$${v}M`, () => '1h', 'RULE', cvdSourceExists) as (...args: unknown[]) => string;
/* RE-ANCHORED for #3258: the yen argument is { rate, ageMin, source } (the rate with its age and source, no SAFE / WARNING bands), and the context ends with the page's own lists (most crowded positioning; none here). */
const run = (store: object, coin: object, jpy: number | null = null, age: { ageMin: number | null; source: string | null } = { ageMin: null, source: null }) => build(store, [{ id: 'btc', c: coin }], [], [], Date.now(), { rate: jpy, ...age }, undefined, false);
const body = (text: string) => text.split('\n').filter((l) => l && !l.startsWith('Time:') && !l.startsWith('COINS ('));
const CROWD_NONE = 'MOST CROWDED POSITIONING: no coin scores 40 or more right now.';

test('with every reading absent only "-" is sent: no "?", no "N/A", no "%" or empty pair after it, order flow "-"', () => {
  const lines = body(run({}, {}));
  assert.deepEqual(lines, [
    'Fear & Greed: -', 'BTC Dominance: -', 'DXY: -', 'USD/JPY (Yen Watch): -', 'BTC ETF Flow (latest settled US session): -',
    'BTC: - | FR - | RSI - | CVD - | OI trend (60 min) -', CROWD_NONE,
  ]);
});

test('a half-known reading marks only the missing half', () => {
  const lines = body(run({ fng: 40, dxy: 101 }, { cvd: 0 }));
  assert.ok(lines.includes('Fear & Greed: 40 - -'));
  assert.ok(lines.includes('DXY: 101.00 (- 24h)'));
  assert.match(lines.find((l) => l.startsWith('BTC:'))!, /CVD none \|/, 'order flow that was read and shows no divergence is "none"');
});

test('with readings present the text is as before', () => {
  const lines = body(run({ fng: 62, fngLabel: 'Greed', btcDom: 54.32, dxy: 101.5, dxyChg: -0.2, etfNetFlow: 120, etfFlowDays: [{ date: '2026-12-04' }] },
    { change: 1.5, fundingRate: 0.0001, rsi14: 55.4, cvdDivergence: 'bullish', oiTrend: 'rising' }, 150));
  assert.deepEqual(lines, [
    'Fear & Greed: 62 - Greed', 'BTC Dominance: 54.3%', 'DXY: 101.50 (-0.20% 24h)', 'USD/JPY (Yen Watch): 150.00', 'BTC ETF Flow (latest settled US session 2026-12-04): $120M',
    'BTC: +1.50% | FR 0.010% | RSI 55 | CVD bullish | OI trend (60 min) rising', CROWD_NONE,
  ]);
});

test('the yen line carries the rate with its age and source and NO band: no SAFE / WARNING, no 158 or 160', () => {
  const l = (age: { ageMin: number | null; source: string | null }) => body(run({}, {}, 157.123, age)).find((x) => x.startsWith('USD/JPY'))!;
  assert.equal(l({ ageMin: 3, source: 'Yahoo Finance' }), 'USD/JPY (Yen Watch): 157.12 (rate as of 3 minutes ago, source Yahoo Finance)');
  assert.equal(l({ ageMin: 0, source: 'ExchangeRate-API' }), 'USD/JPY (Yen Watch): 157.12 (rate as of just now, source ExchangeRate-API)');
  assert.equal(l({ ageMin: 120, source: null }), 'USD/JPY (Yen Watch): 157.12 (rate as of 2 hours ago)');
  assert.equal(l({ ageMin: null, source: 'Yahoo Finance' }), 'USD/JPY (Yen Watch): 157.12 (rate source Yahoo Finance)');
  for (const age of [{ ageMin: 3, source: 'Yahoo Finance' }, { ageMin: null, source: null }]) assert.doesNotMatch(l(age), /SAFE|WARNING|\b158\b|\b160\b|below|above/i);
});

test('the AI is given the page\'s two lists: the most-crowded positioning list and the notable signals with their cut-offs, four headlines, and the dated Fear & Greed', () => {
  const shown = { fngDate: 'Dec 11', topSetups: ['BTC: longs crowded, squeeze score 62/100'], notable: ['ETH: 15-minute RSI 72 (70 or above)'] };
  const text = build({ fng: 62, fngLabel: 'Greed' }, [{ id: 'btc', c: {} }], [], [{ tag: 'A', headline: 'h1' }, { tag: 'B', headline: 'h2' }, { tag: 'C', headline: 'h3' }, { tag: 'D', headline: 'h4' }, { tag: 'E', headline: 'h5' }], Date.now(), { rate: null, ageMin: null, source: null }, undefined, false, shown);
  assert.ok(text.includes('Fear & Greed (daily value, Dec 11): 62 - Greed'), text);
  assert.ok(text.includes('MOST CROWDED POSITIONING (squeeze score 40 or more;') && text.includes('  BTC: longs crowded, squeeze score 62/100'), 'the crowded list is missing');
  assert.ok(text.includes('NOTABLE SIGNALS (the page lists these; cut-offs: 15-minute RSI 70 or above or 30 or below, funding 0.05% or above or -0.03% or below per 8 h, volume 1.5x or more, strong open interest moves over 60 minutes, CVD divergence):') && text.includes('  ETH: 15-minute RSI 72 (70 or above)'), 'the notable list or its cut-offs are missing');
  const news = text.split('RECENT MARKET NEWS:')[1].split('\n').filter((x) => x.trim()); assert.deepEqual(news, ['  A: h1', '  B: h2', '  C: h3', '  D: h4'], 'the AI gets the four the page shows (it got three)');
  assert.ok(!text.includes('NOTABLE SIGNALS') || text.includes('NOTABLE SIGNALS (the page lists these'), 'sanity');
  const none = build({}, [{ id: 'btc', c: {} }], [], [], Date.now(), { rate: null, ageMin: null, source: null }, undefined, false);
  assert.ok(none.includes('MOST CROWDED POSITIONING: no coin scores 40 or more right now.') && !none.includes('NOTABLE SIGNALS'), 'an empty list must say "none" for crowding and print no notable header');
});

/* THE RULE'S THREE WORDS (#3657): a coin with no CVD source says "unavailable" (whatever a stale number says); a Binance coin that was read and shows no divergence says "none"; one whose hour was not read says "-" (unknown is not false). */
test('CVD in the briefing line: unavailable for a coin without a source, none when read and flat, - when not read, the divergence when there is one', () => {
  const line = (id: string, coin: object) => build({}, [{ id, c: coin }], [], [], Date.now(), { rate: null, ageMin: null, source: null }, undefined, false).split('\n').find((l) => l.startsWith(id.toUpperCase() + ':'))!;
  for (const id of ['pepe', 'bonk', 'xau']) { assert.match(line(id, {}), /CVD unavailable \|/, id + ': no source'); assert.match(line(id, { cvd: 5, cvdDivergence: 'bullish' }), /CVD unavailable \|/, id + ': a number for a coin without a source is not shown'); }
  assert.match(line('btc', {}), /CVD - \|/, 'not read: unknown, never "none"'); assert.match(line('btc', { cvd: 0 }), /CVD none \|/, 'read and flat');
  assert.match(line('btc', { cvd: 5, cvdDivergence: 'bearish' }), /CVD bearish \|/); assert.match(line('eth', {}), /CVD - \|/);
});
