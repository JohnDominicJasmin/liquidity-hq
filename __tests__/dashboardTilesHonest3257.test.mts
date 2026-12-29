/* QA: PR #3257 (the dashboard tiles say what they measured). All source and label pins with the rules read where they run; the numbers a rule uses are literals here.
 *   D1 the Open interest card: "Flat" only when the 60-minute trend was MEASURED, "Measuring" with a reading and no baseline; `oiTrendAnswered` is set on BOTH write paths and exists in the store type and default
 *   D2 the sidebar taker bar is not drawn from the 500-trade sample          D3 the VWAP tip names the window the VWAP is REALLY computed over, and the signal reads Price above / below VWAP
 *   D4 the pulse strip: every chip says its window and age from a stored time; the volatility chip reads the CURRENT cache key; one ink; the low-dominance note says "Low"
 *   D5 the Coinbase premium words and tip      D6 Perps vs Spot: new keys, no cause named      D7 the held migration (21 keys, five languages, both blocks)
 * WHAT THIS CANNOT PROVE: the tiles on screen or a real reading's age. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { defaultStore } from '../lib/marketStore.ts';

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const DASH = read('components/DashboardTerminal.tsx'); const DASHC = strip(DASH);
const PROV = strip(read('components/MarketProvider.tsx')); const STORE = read('lib/marketStore.ts');

test('D1. the Open interest card says Flat only when measured, Measuring with a reading and no baseline; both OI write paths set oiTrendAnswered; the store carries the field', () => {
  assert.ok(DASHC.includes("(oi1hAnswered || d?.oiTrendAnswered) ? t('DASH_EDGE_OI_FLAT') : d?.oi != null ? t('DASH_EDGE_OI_MEASURING')"), 'the card rule changed');
  assert.ok(!/d\?\.oi != null \|\| oi1hAnswered\) \? t\('DASH_EDGE_OI_FLAT'\)/.test(DASHC), 'the old "any reading is flat" rule is back');
  assert.equal((PROV.match(/oiTrendAnswered: true/g) ?? []).length, 2, 'both OI write paths (the 1 h read and the readings pair) must set oiTrendAnswered');
  assert.ok(/oiTrendAnswered\?: boolean;/.test(STORE), 'the CoinData type does not carry oiTrendAnswered');
  assert.equal(EN.DASH_EDGE_OI_MEASURING, 'Measuring: needs an hour of readings'); assert.equal(EN.DASH_EDGE_OI_FLAT, 'Flat - no strong signal');
});

test('D2. the sidebar taker bar is not drawn from the 500-trade sample of a Bybit-only coin', () => {
  assert.ok(DASHC.includes("d?.takerBuyRatio != null && d.takerBasis !== 'trades' ? Math.round(d.takerBuyRatio * 100) : null"), 'a trades-sample taker share is drawn again');
});

test('D3. the VWAP tip names the window the VWAP is really computed over (the newest 100 fifteen-minute candles = 25 hours), no midnight reset; the signal says Price above / below VWAP', () => {
  const m = PROV.slice(PROV.indexOf('const klines: string[][] = allKlines.slice(-100);'));
  assert.ok(PROV.includes('const klines: string[][] = allKlines.slice(-100);') && m.includes('klines.forEach((k, i) => {'), 'CONTROL: the VWAP loop over the newest 100 candles was not found');
  const hours = 100 * 15 / 60; assert.equal(hours, 25);
  const tip = EN.DASH_EDGE_VWAP_TIP2; assert.ok(/does not reset at midnight/i.test(tip), tip);
  assert.ok(new RegExp(`\\b${hours} hours\\b`).test(tip), `the tip must name the real window (${hours} hours, 100 candles of 15 minutes): "${tip}"`);
  assert.deepEqual([EN.DASH_EDGE_VWAP_SIG_ABOVE2, EN.DASH_EDGE_VWAP_SIG_BELOW2], ['▲ Price above VWAP', '▼ Price below VWAP']); assert.ok(!/bullish|bearish/i.test(EN.DASH_EDGE_VWAP_SIG_ABOVE2 + EN.DASH_EDGE_VWAP_SIG_BELOW2));
  assert.ok(DASHC.includes("t('DASH_EDGE_VWAP_TIP2')") && DASHC.includes("t('DASH_EDGE_VWAP_SIG_ABOVE2') : t('DASH_EDGE_VWAP_SIG_BELOW2')"), 'the card prints the old VWAP keys');
});

test('D4. the pulse chips: each says its window and age from a stored time; the volatility chip reads lhq_vol_regime_btc (the retired key is gone) with its age, in one ink; the low-dominance note says "Low"', () => {
  for (const [k, from] of [['DASH_PULSE_META_DOM', 'store.btcDomAt'], ['DASH_PULSE_META_ALT', 'store.altSeasonAt']] as const) assert.ok(DASHC.includes(`metaOf('${k}', ${from})`), `${k} is not wired to ${from}`);
  assert.ok(DASHC.includes("metaOf('DASH_PULSE_META_VOL', vol.ts)"), 'the volatility chip has no age');
  assert.deepEqual([EN.DASH_PULSE_META_DOM, EN.DASH_PULSE_META_ALT, EN.DASH_PULSE_META_VOL], ['CoinMarketCap', 'Top 50 vs BTC, 90 days', 'BTC 30-day']);
  assert.ok(DASHC.includes("readLastGood<{ regime?: 'low' | 'neutral' | 'high' }>('lhq_vol_regime_btc')") && DASHC.includes('Date.now() - c.ts < 4 * 60 * 60 * 1000'), 'the chip does not read the current cache key within 4 h');
  assert.ok(!/'lhq_vol_regime'/.test(DASHC), 'the dashboard reads the retired cache key again');
  assert.ok(DASHC.includes("const volColor = 'var(--txt)';"), 'the volatility regime is coloured as if low were good');
  const domLine = DASHC.split('\n').find((l) => l.trim().startsWith('const domNote')) ?? '';
  assert.ok(domLine.includes("t('DASH_PULSE_NOTE_LOW')") && !domLine.includes('ALT_SEASON'), 'a low dominance still says Alt season: ' + domLine); assert.equal(EN.DASH_PULSE_NOTE_LOW, 'Low');
  assert.ok(DASHC.includes('<div className="dash-pulse-meta">{chip.meta}</div>') && /\.dash-pulse-meta \{[^}]*font-size: var\(--fs-caption\)/.test(read('app/globals.css')), 'the meta line is not a class (the terminal-only ratchet)');
  for (const f of ['btcDomAt', 'altSeasonAt', 'fngAsOf']) { assert.ok(new RegExp(`${f}: number \\| null;`).test(STORE), `${f} is not in the store type`); assert.equal((defaultStore as unknown as Record<string, unknown>)[f], null, `${f} default`); }
  assert.ok(PROV.includes('btcDomAt:     Date.now(),') && PROV.includes('altSeasonAt: Date.now()') && PROV.includes('fngAsOf: Number.isFinite(Number(items[0].timestamp))'), 'the readings are not stamped when they are taken');
});

test('D5. the Coinbase premium words say what was compared (cut-offs unchanged: 0.1 and 0.05); the tip says it includes the USD / USDT gap', () => {
  const src = DASHC; const at = src.indexOf("cbPct >= 0.1   ? t('DASH_EDGE_CB_WELL_ABOVE')"); assert.ok(at > 0, 'the cut-off chain changed');
  const chain = src.slice(at, src.indexOf("t('DASH_EDGE_CB_CLOSE')", at) + "t('DASH_EDGE_CB_CLOSE')".length).replace(/\s+/g, ' ');
  assert.equal(chain, "cbPct >= 0.1 ? t('DASH_EDGE_CB_WELL_ABOVE') : cbPct >= 0.05 ? t('DASH_EDGE_CB_ABOVE') : cbPct <= -0.1 ? t('DASH_EDGE_CB_WELL_BELOW') : cbPct <= -0.05 ? t('DASH_EDGE_CB_BELOW') : t('DASH_EDGE_CB_CLOSE')");
  assert.deepEqual([EN.DASH_EDGE_CB_WELL_ABOVE, EN.DASH_EDGE_CB_ABOVE, EN.DASH_EDGE_CB_CLOSE, EN.DASH_EDGE_CB_BELOW, EN.DASH_EDGE_CB_WELL_BELOW], ['Coinbase well above Binance ▲', 'Coinbase above Binance', 'Close to Binance', 'Coinbase below Binance', 'Coinbase well below Binance ▼']);
  for (const old of ['DASH_EDGE_CB_FOMO', 'DASH_EDGE_CB_MILD_BUY', 'DASH_EDGE_CB_RETAIL_SELLING', 'DASH_EDGE_CB_MILD_SELL', 'DASH_EDGE_CB_NEUTRAL']) assert.ok(!src.includes(old), old + ' (a cause: "retail FOMO") is printed again');
  assert.ok(/Binance's/.test(EN.DASH_EDGE_CB_TIP2) && /both in US dollars/.test(EN.DASH_EDGE_CB_TIP2) && /does not by itself say who is buying/.test(EN.DASH_EDGE_CB_TIP2) && !/USD and USDT/.test(EN.DASH_EDGE_CB_TIP2), EN.DASH_EDGE_CB_TIP2);
  assert.ok(src.includes("t('DASH_EDGE_CB_TIP2')") && !/DASH_EDGE_CB_TIP'/.test(src));
});

test('D6. Perps vs Spot: the verdict is Futures share high / low, the sentences name the coin\'s own 7-day usual share, the absorption lines state the two shares and name no cause', () => {
  const card = strip(read('components/PerpSpotCard.tsx'));
  for (const k of ['PERP_SPOT_VERDICT_PERP2', 'PERP_SPOT_VERDICT_SPOT2', 'PERP_SPOT_EXPLAIN_PERP2', 'PERP_SPOT_EXPLAIN_SPOT2', 'PERP_SPOT_EXPLAIN_NORMAL2', 'PERP_SPOT_ABSORB_SPOT2', 'PERP_SPOT_ABSORB_PERP2']) assert.ok(card.includes(`t('${k}'`), k + ' is not printed');
  assert.ok(!/PERP_SPOT_(VERDICT_PERP|VERDICT_SPOT|EXPLAIN_PERP|EXPLAIN_SPOT|EXPLAIN_NORMAL|ABSORB_SPOT|ABSORB_PERP)'/.test(card), 'an old perps-vs-spot key is printed again');
  assert.deepEqual([EN.PERP_SPOT_VERDICT_PERP2, EN.PERP_SPOT_VERDICT_SPOT2], ['FUTURES SHARE HIGH', 'FUTURES SHARE LOW']);
  const all = ['PERP_SPOT_EXPLAIN_PERP2', 'PERP_SPOT_EXPLAIN_SPOT2', 'PERP_SPOT_EXPLAIN_NORMAL2', 'PERP_SPOT_ABSORB_SPOT2', 'PERP_SPOT_ABSORB_PERP2'].map((k) => EN[k]).join(' | ');
  assert.ok(!/taking the other side|actually buying|forced sales|Someone|real buying/i.test(all), 'a cause is named again: ' + all);
  assert.ok(/7-day usual share/.test(EN.PERP_SPOT_EXPLAIN_PERP2) && /7-day usual share/.test(EN.PERP_SPOT_EXPLAIN_SPOT2) && /last 7 days/.test(EN.PERP_SPOT_EXPLAIN_NORMAL2));
  assert.ok(EN.PERP_SPOT_ABSORB_SPOT2.includes('{sp}') && EN.PERP_SPOT_ABSORB_SPOT2.includes('{pp}') && EN.PERP_SPOT_ABSORB_PERP2.includes('{sp}') && EN.PERP_SPOT_ABSORB_PERP2.includes('{pp}'));
});

test('D7. the held migration 20261214zp carries the 21 keys in five languages in both blocks', () => {
  const m = read('supabase/migrations/20261214zp_labels_dashboard_tiles_honest.sql'); assert.ok(m.includes('NOT YET APPLIED'), 'the migration lost its held marker');
  const KEYS = ['DASH_EDGE_CB_ABOVE', 'DASH_EDGE_CB_BELOW', 'DASH_EDGE_CB_CLOSE', 'DASH_EDGE_CB_TIP2', 'DASH_EDGE_CB_WELL_ABOVE', 'DASH_EDGE_CB_WELL_BELOW', 'DASH_EDGE_OI_MEASURING', 'DASH_EDGE_VWAP_SIG_ABOVE2', 'DASH_EDGE_VWAP_SIG_BELOW2', 'DASH_EDGE_VWAP_TIP2', 'DASH_PULSE_META_ALT', 'DASH_PULSE_META_DOM', 'DASH_PULSE_META_VOL', 'DASH_PULSE_NOTE_LOW', 'PERP_SPOT_ABSORB_PERP2', 'PERP_SPOT_ABSORB_SPOT2', 'PERP_SPOT_EXPLAIN_NORMAL2', 'PERP_SPOT_EXPLAIN_PERP2', 'PERP_SPOT_EXPLAIN_SPOT2', 'PERP_SPOT_VERDICT_PERP2', 'PERP_SPOT_VERDICT_SPOT2'];
  assert.equal(KEYS.length, 21);
  for (const k of KEYS) for (const loc of ['ar', 'en', 'ko', 'ru', 'zh']) assert.equal(m.split(`('${k}','${loc}',`).length - 1, 2, `${k} ${loc}: one row per block`);
  for (const k of KEYS) assert.ok(EN[k], k + ' has no English default');
});
