/* QA: #3182 (SC1), the worked examples from the PR. Pure functions, no network.
 *   W1  classifyFunding: the dashboard words follow the one band set: -0.012% Mildly negative, +0.015% Neutral, +0.025% Mildly positive, +0.06% Heavily positive, -0.035% Heavily negative; each edge paired with the value beside it
 *   W2  the squeeze score counts funding the same way: -0.012% counts a SHORT signal (22), +0.015% counts none, +0.025% counts a LONG signal (22)
 *   W3  computeCoinHealth: a price-only coin is No data (hasData false, no grade claim); ONE input of any kind (RSI, OI trend, CVD, two squeeze inputs) keeps its grade and hasData true
 *   W4  scoredAccountRatio: the Setup card's share is Bybit's (the one the score uses), even when Binance's is present; accountRatio (display elsewhere) still prefers Binance; neither -> null
 * Each cell pairs a value that must change with a neighbour that must not, so a rule that moved everything or nothing fails here. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyFunding, computeSqueezeScore, computeCoinHealth } from '../lib/marketStore.ts';
import { scoredAccountRatio, accountRatio } from '../lib/accountRatioVenue.ts';

test('W1. classifyFunding words follow the one band set (per 8 h), edges paired', () => {
  const w = (pct: number) => classifyFunding(pct / 100).label;
  assert.equal(w(-0.012), 'Mildly negative'); assert.equal(w(0.015), 'Neutral'); assert.equal(w(0.025), 'Mildly positive');
  assert.equal(w(0.06), 'Heavily positive'); assert.equal(w(-0.035), 'Heavily negative');
  assert.equal(w(0.019), 'Neutral', '+0.019% is below the +0.02% edge'); assert.equal(w(0.02), 'Mildly positive', '+0.02% is on the edge: mildly positive');
  assert.equal(w(0.01), 'Neutral', '+0.01% (the exchanges\' default rate) must not read Mildly positive again');
  assert.equal(w(-0.004), 'Neutral'); assert.equal(w(-0.006), 'Mildly negative');
  assert.equal(w(0.049), 'Mildly positive'); assert.equal(w(0.05), 'Heavily positive'); assert.equal(w(-0.029), 'Mildly negative'); assert.equal(w(-0.03), 'Heavily negative');
});

test('W2. the squeeze score reads funding by the same bands: -0.012% is a short signal, +0.015% none, +0.025% a long signal', () => {
  const s = (rate: number) => computeSqueezeScore({ price: 100, fundingRate: rate, longRatio: 0.5, shortRatio: 0.5 } as never);
  assert.equal(s(-0.00012).score, 22, '-0.012% was not counted'); assert.equal(s(0.00015).score, 0, '+0.015% was counted'); assert.equal(s(0.00025).score, 22, '+0.025% was not counted');
  assert.equal(s(0.00019).score, 0); assert.equal(s(-0.00004).score, 0);
});

test('W3. computeCoinHealth: a price-only coin is No data; any single input gives it a grade and hasData', () => {
  const h = (c: Record<string, unknown>) => computeCoinHealth(c as never);
  const none = h({ price: 1 });
  assert.equal(none.hasData, false); assert.equal(none.label, 'No data');
  assert.equal(h({ price: 1, rsi14: 50 }).hasData, true, 'RSI alone must keep the grade');
  assert.equal(h({ price: 1, oiTrend: 'weak_down' }).hasData, true, 'an OI trend alone must keep the grade');
  assert.equal(h({ price: 1, cvdDivergence: 'bullish' }).hasData, true, 'a CVD read alone must keep the grade');
  assert.equal(h({ price: 1, fundingRate: 0.0005, longRatio: 0.7, shortRatio: 0.3 }).hasData, true, 'two squeeze inputs must keep the grade');
  assert.notEqual(h({ price: 1, rsi14: 50 }).label, 'No data');
});

test('W4. scoredAccountRatio is Bybit\'s; accountRatio (display) keeps preferring Binance', () => {
  const both = { bnLongRatio: 0.52, bnShortRatio: 0.48, longRatio: 0.66, shortRatio: 0.34 };
  assert.deepEqual(scoredAccountRatio(both), { long: 0.66, short: 0.34, venue: 'Bybit' }, 'the Setup card would show the share the score did not use');
  assert.deepEqual(accountRatio(both), { long: 0.52, short: 0.48, venue: 'Binance' }, 'control: the display ratio still prefers Binance');
  assert.equal(scoredAccountRatio({ bnLongRatio: 0.52, bnShortRatio: 0.48 }), null, 'a Binance-only coin has no scored ratio');
  assert.equal(scoredAccountRatio(null), null); assert.equal(scoredAccountRatio(undefined), null);
});
