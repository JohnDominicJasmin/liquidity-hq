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
const build = new Function('signedUsd', 'hToHM', 'INDICATOR_SETTINGS_RULE', `${code}\nreturn buildBriefingContext;`)((v: number) => `$${v}M`, () => '1h', 'RULE') as (...args: unknown[]) => string;
const run = (store: object, coin: object, jpy: number | null = null) => build(store, [{ id: 'btc', c: coin }], [], [], Date.now(), jpy, undefined, false);
const body = (text: string) => text.split('\n').filter((l) => l && !l.startsWith('Time:') && !l.startsWith('COINS ('));

test('with every reading absent only "-" is sent: no "?", no "N/A", no "%" or empty pair after it, order flow "-"', () => {
  const lines = body(run({}, {}));
  assert.deepEqual(lines, [
    'Fear & Greed: -', 'BTC Dominance: -', 'DXY: -', 'USD/JPY (Yen Watch): -', 'BTC ETF Flow (latest settled US session): -',
    'BTC: - | FR - | RSI - | CVD - | OI trend (60 min) -',
  ]);
});

test('a half-known reading marks only the missing half', () => {
  const lines = body(run({ fng: 40, dxy: 101 }, { cvd: 0 }));
  assert.ok(lines.includes('Fear & Greed: 40 - -'));
  assert.ok(lines.includes('DXY: 101.00 (- 24h)'));
  assert.match(lines.at(-1)!, /CVD none \|/, 'order flow that was read and shows no divergence is "none"');
});

test('with readings present the text is as before', () => {
  const lines = body(run({ fng: 62, fngLabel: 'Greed', btcDom: 54.32, dxy: 101.5, dxyChg: -0.2, etfNetFlow: 120, etfFlowDays: [{ date: '2026-12-04' }] },
    { change: 1.5, fundingRate: 0.0001, rsi14: 55.4, cvdDivergence: 'bullish', oiTrend: 'rising' }, 150));
  assert.deepEqual(lines, [
    'Fear & Greed: 62 - Greed', 'BTC Dominance: 54.3%', 'DXY: 101.50 (-0.20% 24h)', 'USD/JPY (Yen Watch): 150.00 - below 158', 'BTC ETF Flow (latest settled US session 2026-12-04): $120M',
    'BTC: +1.50% | FR 0.010% | RSI 55 | CVD bullish | OI trend (60 min) rising',
  ]);
});
