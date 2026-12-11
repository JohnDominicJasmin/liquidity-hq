/* QA: PR #3270 (path 19: what the AI is fed says what the pages say). The REAL prompt builder, the REAL context fields, the REAL on-chain helpers; nothing is sent to a model.
 *   G1 the Arena prompt: funding "per 8 hours", the long-share edges are SHARE_EDGES (58 / 65 / 35), none of the old ratio forms is left, "last 5h" is gone, the unit note names its rules of thumb
 *   G2 the context fields: plain readings with figures (a distance beside the MA20, POC and the 25-hour VWAP), no stamped verdict word beside a figure, the taker window named per source
 *   G3 FINDING: the words beside the long/short figure still use the old 1.8:1 / 0.55:1 rule, so between 64.3% and 65% long the field says "overleveraged longs" while the prompt (and the page) say heavy starts at 65%
 *   G4 on-chain: dropStaleMetrics keeps a figure with a recent date and nulls an undated, malformed, old or future one, touches nothing else and does not mutate; the composite then averages only what is left; the flow bands are 70 / 50 / 30 as the prompt says
 *   G5 on-chain route: the stale filter runs BEFORE the score, and the prompt asks for each figure's date
 *   G6 Shadow Account: the win rate is wins of wins plus losses, "-" when nothing is decided, break-even shown apart
 *   G7 Arena page context: whale coverage (every Binance coin plus HYPE, the 500K threshold named from the constant), funding words from the shared bands, "read N min ago" on Fear & Greed and dominance
 *   G8 Dry powder: the card asks in the reader's language
 *   G9 FINDING (small): the prompt's note names the taker rules of thumb as 55% and 60%, and rule 19 still says 65%
 * WHAT THIS CANNOT PROVE: what a model does with the new words (a paid Deep read on qa, which the owner decided is checked on production after release). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildPrompt } from '../lib/grok.ts';
import { arenaNumberFields } from '../lib/arenaContextFields.ts';
import { SHARE_EDGES } from '../lib/fundingBands.ts';
import { scoreOnchain, dropStaleMetrics, flowScore } from '../lib/onchainScore.ts';
import { decidedWinRate } from '../lib/journalStats.ts';
import type { CoinData } from '../lib/marketStore.ts';

const root = new URL('../', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), 'utf8').replace(/\r\n/g, '\n');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const ctxOf = (extra: Record<string, unknown> = {}) => new Proxy({ coin: 'btc', symbol: 'BTC', ...extra } as Record<string, unknown>, { get: (t, k) => (k in t ? t[k as string] : typeof k === 'string' ? '-' : undefined) });
const PROMPT = buildPrompt(ctxOf() as never);

test('G1. the Arena prompt speaks the app\'s units: per 8 hours, the share edges, no ratio forms, no "last 5h"', () => {
  const mild = Math.round(SHARE_EDGES.mild * 100), heavy = Math.round(SHARE_EDGES.heavy * 100), shortHeavy = 100 - heavy;
  assert.deepEqual([mild, heavy, shortHeavy], [58, 65, 35]);
  assert.ok(PROMPT.includes('Funding rate (Binance, single, per 8 hours):') && PROMPT.includes('Cross-exchange funding (Binance | Bybit | Avg, each per 8 hours):'), 'the funding lines do not name the period');
  assert.ok(PROMPT.includes('heavy at +0.05% or more and at -0.03% or less'), 'the funding note does not quote the shared bands');
  for (const want of [`Long share at or above ${heavy}% →`, `Long share at or below ${shortHeavy}% (crowded shorts = squeeze risk)`, `Long share has DROPPED back below ${mild}%`, `Long share still at or above ${mild}%`, `Long share at or above ${heavy}% during a DECLINE`, `Long share at or below ${shortHeavy}% during a RALLY`, `from ${mild}% a side is leaning, from ${heavy}% heavy`]) assert.ok(PROMPT.includes(want), `the prompt lost: ${want}`);
  for (const old of ['1.8:1', '0.55:1', '1.5:1', '1.3:1', 'last 5h', 'BTC/ETH only', 'acts as magnet', 'potential bottom forming', 'institutional demand', 'alt weakness']) assert.equal(PROMPT.includes(old), false, `the prompt still says: ${old}`);
  assert.ok(/Taker 55% and 60%, the 24h move of 8% and the volume ratio are rules of thumb, not readings the app shows/.test(PROMPT), 'the rules of thumb are not named as such');
});

const BTC = (o: Partial<CoinData>) => ({ price: 100, ma20: 98, vwap: 99, poc: 101, volRatio: 2.1, takerBuyRatio: 0.7, ...o }) as Partial<CoinData>;
test('G2. the context fields give a reading and its figure, never a verdict word beside it; the taker window is named per source', () => {
  const f = arenaNumberFields(BTC({}), 1) as Record<string, string>;
  assert.equal(f.priceVsMA, 'price 2.04% above the MA20'); assert.equal(f.volRatio, '2.10x the average');
  assert.ok(f.vwap.endsWith(' - price 1.01% above the 25-hour VWAP'), f.vwap); assert.ok(f.pocLine.endsWith(' - price 0.99% below the POC'), f.pocLine);
  const below = arenaNumberFields(BTC({ price: 95 }), 1) as Record<string, string>; assert.equal(below.priceVsMA, 'price 3.06% below the MA20'); assert.ok(below.vwap.includes('below the 25-hour VWAP'));
  assert.ok(f.takerRatio.endsWith('(the last 2 hours of 15m candles)'), f.takerRatio); assert.ok((arenaNumberFields(BTC({ takerBasis: 'trades' }), 1) as Record<string, string>).takerRatio.endsWith('(the last 500 trades only: a short sample, seconds to minutes)'));
  for (const v of Object.values({ ...f, ...below })) assert.ok(!/bullish|bearish|spike|\(dry\)|\(normal\)|aggressive buyers|aggressive sellers|paying up|distributing|BULLISH|BEARISH/.test(v), `a verdict word is back beside a figure: ${v}`);
  const none = arenaNumberFields({} as Partial<CoinData>, 1) as Record<string, string>; assert.equal(none.volRatio, '-'); assert.equal(none.priceVsMA === '-' || !/above|below/.test(none.priceVsMA), true, 'a distance was invented without data');
  assert.ok(!/NaN|undefined/.test(JSON.stringify(none)), 'NaN or undefined in a field with no data');
});

test('G3. FINDING: the words beside the long/short figure follow the same 65% / 35% edges as the prompt and the page', () => {
  const field = (long: number) => (arenaNumberFields({ price: 100, bnLongRatio: long, bnShortRatio: 1 - long } as Partial<CoinData>, 1) as Record<string, string>).longShortRatio;
  const bad: string[] = [];
  for (let l = 30; l <= 70; l += 0.5) { const share = l / 100; const t = field(share); const longsHeavy = share >= SHARE_EDGES.heavy, shortsHeavy = share <= 1 - SHARE_EDGES.heavy; const saysLongs = /overleveraged longs/.test(t), saysShorts = /overleveraged shorts/.test(t); if (saysLongs !== longsHeavy || saysShorts !== shortsHeavy) bad.push(`${l}% long: "${t.slice(-34)}"`); }
  assert.deepEqual(bad, [], `FINDING: the field says "overleveraged" at other shares than the prompt's 65% / 35% edge (lib/crowding.ts still uses the ratios 1.8:1 and 0.55:1, which is 64.3% and 35.5%): ${bad.join(' | ')}`);
});

const NOW = Date.parse('2026-12-12T10:00:00Z');
test('G4. dropStaleMetrics: dated and recent stays, undated / malformed / older than 3 days / far in the future becomes null; nothing else is touched; the composite follows', () => {
  const m = (date: unknown) => ({ mvrv: 2, mvrv_date: date, sopr: 1.01, sopr_date: date, nvt: 60, nvt_date: date, exchange_flow: 'OUTFLOW', exchange_flow_date: date, active_addresses: 700000, whale_score: 60, note: 'x' });
  const kept = (date: unknown) => { const r = dropStaleMetrics(m(date), NOW); return ['mvrv', 'sopr', 'nvt', 'exchange_flow'].filter((k) => r[k] != null).length; };
  for (const d of ['2026-12-12', '2026-12-11', '2026-12-10', '2026-12-09', '2026-12-10T08:00:00Z', '2026-12-13']) assert.equal(kept(d), 4, `${d} must be fresh`);
  for (const d of ['2026-12-08', '2026-11-12', '2026-12-14', '2027-01-01', undefined, null, '', 'yesterday', '12/12/2026', 20261212, '2026-13-45']) assert.equal(kept(d), 0, `${JSON.stringify(d)} must be dropped`);
  const input = m('2026-12-01'); const frozen = JSON.stringify(input); const out = dropStaleMetrics(input, NOW); assert.equal(JSON.stringify(input), frozen, 'the input object was changed');
  assert.deepEqual([out.active_addresses, out.whale_score, out.note], [700000, 60, 'x'], 'a field that is not one of the four dated figures was touched'); assert.equal(out.mvrv_date, '2026-12-01', 'the date field itself is kept');
  const mixed = dropStaleMetrics({ ...m('2026-12-12'), sopr_date: '2026-12-01', nvt: null, nvt_date: '2026-12-01' }, NOW); assert.deepEqual([mixed.mvrv, mixed.sopr, mixed.nvt, mixed.exchange_flow], [2, null, null, 'OUTFLOW'], 'a figure is judged by its own date');
  /* the composite averages only what is current */
  const allFresh = scoreOnchain(dropStaleMetrics(m('2026-12-12'), NOW)), oneStale = scoreOnchain(dropStaleMetrics({ ...m('2026-12-12'), mvrv_date: '2026-11-01' }, NOW)), valuationOnly = scoreOnchain({ sopr: 1.01, nvt: 60, exchange_flow: 'OUTFLOW', active_addresses: 700000, whale_score: 60 });
  assert.deepEqual(oneStale, valuationOnly, 'a dropped figure must read as a metric not found, not as a neutral 50'); assert.notEqual(allFresh.valuation_score, oneStale.valuation_score);
  assert.deepEqual([flowScore('OUTFLOW'), flowScore('NEUTRAL'), flowScore('INFLOW'), flowScore('x')], [70, 50, 30, null], 'the prompt says 70 / 50 / 30');
});

test('G5. the on-chain route filters before it scores and asks for each figure\'s date', () => {
  const route = strip(read('app/api/onchain/route.ts'));
  assert.ok(/const fresh = dropStaleMetrics\(parsed, Date\.now\(\)\);\s*return \{ \.\.\.fresh, \.\.\.scoreOnchain\(fresh\)/.test(route), 'the score is not computed from the filtered figures');
  for (const k of ['mvrv_date', 'sopr_date', 'nvt_date', 'exchange_flow_date']) assert.ok(route.includes(`"${k}": "<YYYY-MM-DD`), `the prompt no longer asks for ${k}`);
  assert.ok(/more than 3 days old, is dropped by the app/.test(route)); assert.ok(/Net outflow from exchanges=70, near zero=50, net inflow into exchanges=30/.test(route), 'the prompt\'s flow bands are not the code\'s');
  assert.equal(/Strong outflow \(>5k BTC\/day/.test(route), false, 'the old size-based flow bands are back');
});

test('G6. Shadow Account: the win rate is wins of wins plus losses, break-even apart, "-" when nothing is decided', () => {
  assert.equal(decidedWinRate(3, 1), 75); assert.equal(decidedWinRate(0, 0), null); assert.equal(decidedWinRate(0, 4), 0);
  const src = strip(read('app/api/shadow-account/route.ts'));
  assert.ok(/const decided = decidedWinRate\(wins, losses\);\s*const winRate = decided == null \? '-' : decided\.toFixed\(1\);/.test(src), 'the rate is not the Journal\'s decided rate'); assert.ok(/WIN RATE \(wins of wins plus losses\): \$\{winRate === '-' \? '-' : winRate \+ '%'\}\$\{breakEven \? ` \(\$\{breakEven\} break-even trades not counted\)` : ''\}/.test(src), 'the line does not say what it counts or shows break-even');
  assert.equal(/\? \(\(wins \/ closed\.length\) \* 100\)/.test(src), false, 'the old wins-over-closed rate is back');
});

test('G7. the Arena page context: whale coverage and threshold, the shared funding words, ages on Fear & Greed and dominance', () => {
  const page = strip(read('app/(main)/arena/page.tsx'));
  assert.ok(/import \{ WHALE_USD_THRESHOLD \} from '@\/lib\/aggTradesSummary';/.test(page) && /import \{ fundingBandOf \} from '@\/lib\/fundingBands';/.test(page));
  assert.ok(page.includes("if (!(BINANCE_SYMS as Record<string, string | undefined>)[selectedCoin] && selectedCoin !== 'hype') return 'Whale trades are not collected for this coin';"), 'the whale coverage rule changed'); assert.equal(page.includes('Whale monitoring: BTC/ETH only'), false);
  assert.ok(page.includes('`No whale trades (>$${WHALE_USD_THRESHOLD / 1000}K) seen in the last 1h`') && page.includes('whale trades >$${WHALE_USD_THRESHOLD / 1000}K in last 1h'), 'the threshold is typed, not read from the constant');
  assert.ok(/band === 'heavyPos' \? ' - longs paying heavily'/.test(page) && /band === 'mildPos' \? ' - longs paying'/.test(page) && /band === 'heavyNeg' \? ' - shorts paying heavily'/.test(page) && /band === 'mildNeg' \? ' - shorts paying'/.test(page), 'the funding words are not the shared bands');
  assert.equal(/mild crowding|extreme long crowding|extreme short crowding/.test(page), false, 'the old funding words are back');
  assert.ok(/store\.fngAsOf != null \? `, read \$\{ageText\(now - store\.fngAsOf\)\} ago`/.test(page) && /store\.btcDomAt != null \? `, read \$\{ageText\(Date\.now\(\) - store\.btcDomAt\)\} ago`/.test(page), 'the age is missing on Fear & Greed or dominance');
  assert.ok(page.includes("' (net flow into exchanges)'") && page.includes("' (net flow out of exchanges)'") && page.includes("' - Coinbase above Binance'"), 'a stamped reading came back');
  const { WHALE_USD_THRESHOLD } = require_threshold(); assert.equal(WHALE_USD_THRESHOLD, 500_000, 'the prompt text says 500K');
});
function require_threshold() { const m = /export const WHALE_USD_THRESHOLD\s*=\s*([0-9_]+)/.exec(read('lib/aggTradesSummary.ts')); return { WHALE_USD_THRESHOLD: Number((m?.[1] ?? '0').replace(/_/g, '')) }; }

test('G8. the Dry powder card asks for the reader\'s language', () => {
  const card = strip(read('components/DryPowder.tsx')); assert.ok(card.includes('fetch(`/api/dry-powder?locale=${encodeURIComponent(locale)}`'), 'the card does not send the reader\'s language'); assert.ok(/\blocale\b/.test(card.slice(0, card.indexOf('askAi'))), 'locale is not in scope of the ask');
});

test('G9. FINDING (small): the taker thresholds the prompt names as its rules of thumb are the ones its rules use', () => {
  const named = /Taker (\d+)% and (\d+)%/.exec(PROMPT); assert.ok(named, 'CONTROL: the note is gone'); const allowed = new Set([Number(named![1]), Number(named![2])]);
  const used = [...PROMPT.matchAll(/[Tt]aker (?:buy|sell)(?: ratio(?: sustained)?)?\s*(?:>|ABOVE)?\s*(\d+)%/g)].map((m) => Number(m[1])).filter((n) => n >= 51);
  const odd = [...new Set(used.filter((n) => !allowed.has(n)))]; assert.deepEqual(odd, [], `FINDING: the note says the taker rules of thumb are ${named![1]}% and ${named![2]}%, but a rule in the prompt uses ${odd.join(', ')}% (rule 19: "Taker buy >65% ... Taker sell >65%")`);
});
