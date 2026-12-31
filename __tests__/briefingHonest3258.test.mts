/* QA: PR #3258 (the Briefing says what it shows). B1 notableSignals over a grid (the real function: RSI 70 / 30 inclusive, funding heavy bands only, volume 1.5x, strong OI moves only, CVD divergence) and its English lines for the AI; B2 the Yen Watch panel has no SAFE / WARNING / 158 /
 * 160 and no bar, only the rate, its age and its source; B3 the page: hint without "key levels", the Fear & Greed day, the dominance source and age, the header date and time in the page language; B4 the chips and the AI read the same list (one place); B5 the held migration.
 * The context builder itself (the yen line, the two lists, four headlines) is run in briefingMissingMark2929.
 * WHAT THIS CANNOT PROVE: the page on screen, or what the AI writes. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { notableSignals, notableEnglish, NOTABLE_RSI_HIGH, NOTABLE_RSI_LOW, NOTABLE_VOLUME_RATIO } from '../lib/briefingSignals.ts';

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const PAGE = strip(read('components/BriefingTerminal.tsx'));
const kinds = (c: Parameters<typeof notableSignals>[0]) => notableSignals(c).map((n) => n.kind);

test('B1. notableSignals: RSI 70 and 30 are inclusive, funding counts only in the HEAVY bands (+0.05% / -0.03%), volume from 1.5x, only STRONG open interest moves, CVD divergence either way', () => {
  assert.deepEqual([NOTABLE_RSI_HIGH, NOTABLE_RSI_LOW, NOTABLE_VOLUME_RATIO], [70, 30, 1.5]);
  assert.deepEqual(kinds({ rsi14: 70 }), ['rsi_high']); assert.deepEqual(kinds({ rsi14: 69.9 }), []); assert.deepEqual(kinds({ rsi14: 30 }), ['rsi_low']); assert.deepEqual(kinds({ rsi14: 30.1 }), []);
  assert.deepEqual(kinds({ fundingRate: 0.0005 }), ['funding_pos']); assert.deepEqual(kinds({ fundingRate: 0.0004 }), [], '+0.04% is not heavy'); assert.deepEqual(kinds({ fundingRate: -0.0003 }), ['funding_neg']); assert.deepEqual(kinds({ fundingRate: -0.0002 }), [], '-0.02% is not heavy');
  assert.deepEqual(kinds({ volRatio: 1.5 }), ['volume']); assert.deepEqual(kinds({ volRatio: 1.49 }), []);
  assert.deepEqual(kinds({ oiTrend: 'strong_up' }), ['oi_up']); assert.deepEqual(kinds({ oiTrend: 'strong_down' }), ['oi_down']); assert.deepEqual(kinds({ oiTrend: 'weak_up' }), []); assert.deepEqual(kinds({ oiTrend: 'weak_down' }), []);
  assert.deepEqual(kinds({ cvdDivergence: 'bullish' }), ['cvd_bull']); assert.deepEqual(kinds({ cvdDivergence: 'bearish' }), ['cvd_bear']);
  assert.deepEqual(kinds({}), []); assert.deepEqual(kinds({ rsi14: null, fundingRate: null, volRatio: null, oiTrend: null, cvdDivergence: null }), [], 'an unread reading is never notable');
  assert.deepEqual(kinds({ rsi14: 75, fundingRate: 0.0006, volRatio: 2, oiTrend: 'strong_up', cvdDivergence: 'bearish' }), ['rsi_high', 'funding_pos', 'volume', 'oi_up', 'cvd_bear']);
  const n = notableSignals({ rsi14: 72.4, fundingRate: 0.00061 }); assert.equal(n[0].value, 72.4); assert.ok(Math.abs(n[1].value! - 0.061) < 1e-9, 'the funding value is in percent per 8 h');
});

test('B1b. the English lines the AI reads state each reading with its cut-off', () => {
  const e = (c: Parameters<typeof notableSignals>[0]) => notableSignals(c).map(notableEnglish);
  assert.deepEqual(e({ rsi14: 72.4 }), ['15-minute RSI 72 (70 or above)']); assert.deepEqual(e({ rsi14: 28 }), ['15-minute RSI 28 (30 or below)']);
  assert.deepEqual(e({ fundingRate: 0.00061 }), ['funding +0.061% per 8 h (longs paying, 0.05% or above)']); assert.deepEqual(e({ fundingRate: -0.0004 }), ['funding -0.040% per 8 h (shorts paying, -0.03% or below)']);
  assert.deepEqual(e({ volRatio: 2.04 }), ['volume 2.0x its 20-candle average (1.5x or above)']);
  assert.deepEqual(e({ oiTrend: 'strong_up', cvdDivergence: 'bullish' }), ['open interest rising with price over 60 minutes', 'bullish CVD divergence']);
  assert.deepEqual(e({ oiTrend: 'strong_down', cvdDivergence: 'bearish' }), ['open interest rising as price falls over 60 minutes', 'bearish CVD divergence']);
});

test('B2. Yen Watch: the rate, its age and its source only; no SAFE / WARNING / "160+" chip, no bar, no 158 or 160 mark, none of the three band keys printed', () => {
  for (const k of ['BRIEFING_YEN_DANGER', 'BRIEFING_YEN_WARNING', 'BRIEFING_YEN_SAFE']) assert.ok(!new RegExp(`'${k}(_DESC)?'`).test(PAGE), `${k} is printed again`);
  assert.ok(!/\b158\b|\b160\b|jpyPct|warn158Pct|danger160Pct|jpyStatus\.(label|color)/.test(PAGE), 'a band constant or the bar is back in the page source');
  assert.ok(PAGE.includes("t('BRIEFING_YEN_SOURCE', { name: jpySource })") && PAGE.includes("t('BRIEFING_YEN_UPDATED'"), 'the age or the source line is gone');
  assert.ok(PAGE.includes("setJpySource(d.source === 'yahoo' ? 'Yahoo Finance' : d.source === 'er-api' ? 'ExchangeRate-API' : null)"), 'the source names changed');
  assert.equal(EN.BRIEFING_YEN_SOURCE, 'Source: {name}');
  assert.ok(PAGE.includes("color: 'var(--txt)'") && /1\.75rem/.test(read('components/BriefingTerminal.tsx')), 'the rate is not drawn in the one ink');
});

test('B3. the page: no "key levels" in the hint, the Fear & Greed day, the dominance source and age, the header date and time in the page language', () => {
  assert.ok(PAGE.includes("body={t('BRIEFING_HINT_BODY3')}") && !PAGE.includes('BRIEFING_HINT_BODY2'), 'the hint prints the old body'); assert.ok(!/key levels/i.test(EN.BRIEFING_HINT_BODY3), EN.BRIEFING_HINT_BODY3);
  assert.ok(PAGE.includes("store.fngAsOf != null ? new Date(store.fngAsOf).toLocaleDateString(dateLocale(locale), { month: 'short', day: 'numeric', timeZone: 'UTC' }) : null"), 'the Fear & Greed day is not the source\'s own UTC day in the page language');
  assert.ok(PAGE.includes("t('BRIEFING_FNG_DATE', { date: fngDateStr })") && PAGE.includes("t('BRIEFING_DOM_SOURCE_AGE', { age: ageLabel(Math.max(0, nowMs - store.btcDomAt), t) })"), 'the dated lines are not wired');
  assert.deepEqual([EN.BRIEFING_FNG_DATE, EN.BRIEFING_DOM_SOURCE_AGE], ['Daily value, {date}', 'CoinMarketCap, {age}']);
  assert.ok(PAGE.includes("now.toLocaleDateString(dl, { weekday: 'short', month: 'short', day: 'numeric' })") && PAGE.includes("now.toLocaleTimeString(dl, { hour: '2-digit', minute: '2-digit' })") && PAGE.includes('localZoneAbbr(now, locale)'), 'the header date and time do not follow the page language');
  assert.ok(!/const days\s*=|const months\s*=|pad2\(|PM' : 'AM'/.test(PAGE), 'an English weekday / month array or a hard-coded AM / PM is back');
});

test('B4. the chips and the AI read the same list from one place: the page computes notableRows once from notableSignals and hands the AI its English lines (at most 10 coins); the top-setup floor is the squeeze 40 the AI is told', () => {
  /* BATCH R: the AI list is built on the server (lib/briefingContext.ts) from the same helpers the page's chips use: notableSignals for the rows, notableEnglish for the lines, at most 10 coins; the floor is one constant (BRIEFING_TOP_SETUP_MIN, 40) used by both. The wording is run in briefingContext30dec.test.mts C5. */
  const lib = read('lib/briefingContext.ts');
  assert.ok(PAGE.includes('.map(r => ({ id: r.id, items: notableSignals(r.c!) }))'), 'the page chips are not built from notableSignals');
  assert.ok(lib.includes("import { notableSignals, notableEnglish } from './briefingSignals.ts';") && lib.includes('r.items.map(notableEnglish).join(\'; \')') && lib.includes('.slice(0, 10);') && lib.includes('notableSignals({'), 'the AI list is not built from the same helpers as the chips, at most 10 coins');
  assert.ok(lib.includes('export const BRIEFING_TOP_SETUP_MIN = 40;') && PAGE.includes('const TOP_SETUP_MIN_SCORE = BRIEFING_TOP_SETUP_MIN;') && lib.includes("squeeze score ${sq.score}/100"), 'the crowded list floor or wording changed');
  const api = read('app/api/briefing/route.ts'); assert.ok(/NOTABLE SIGNALS/.test(api) && /MOST CROWDED POSITIONING/.test(api) && /not (a )?direction|how one-sided/i.test(api), 'the AI system prompt does not tell the model to use the two lists and that crowding is not a direction');
});

test('B5. the held migration 20261214zq: four keys in five languages in both blocks', () => {
  const m = read('supabase/migrations/20261214zq_labels_briefing_honest.sql'); assert.ok(m.includes('NOT YET APPLIED'), 'the migration lost its held marker');
  for (const k of ['BRIEFING_DOM_SOURCE_AGE', 'BRIEFING_FNG_DATE', 'BRIEFING_HINT_BODY3', 'BRIEFING_YEN_SOURCE']) { assert.ok(EN[k], k + ' has no English default'); for (const loc of ['ar', 'en', 'ko', 'ru', 'zh']) assert.equal(m.split(`('${k}','${loc}',`).length - 1, 2, `${k} ${loc}: one row per block`); }
});
