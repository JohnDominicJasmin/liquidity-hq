/* QA: PR #3254 (the grade and the multi-timeframe view tell the truth). G1-G5 the REAL computeCoinHealth over hand-derived cases (squeeze base = round(score x 0.55); RSI 20 / OI trend 13 / CVD 12 at most; letters A 78, B 60, C 42, D 25);
 * G6 the three chips draw a dash for a partial grade and the sort treats it as unknown (source, with the real comparator in marketsSortUnknownLast S5); G7 the multi-timeframe cell and legend and the Setup Scanner legend
 * (source + the English defaults + the held migration in five languages and both blocks).
 * WHAT THIS CANNOT PROVE: the chips on screen. A partial grade's letter stays on the object (the dash is drawn by the three call sites), so a new call site would show it: G6 counts the sites. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computeCoinHealth } from '../lib/marketStore.ts';

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const H = (c: Record<string, unknown>) => computeCoinHealth({ price: 1, ...c } as never);
const LS = (long: number) => ({ longRatio: long, shortRatio: Number((1 - long).toFixed(4)) });
const READ = { oi: 1, cvd: 1 };   // the raw open-interest and CVD readings have arrived

test('G1. a coin with funding + long share (squeeze 44, base 24 = F) and no RSI yet is PARTIAL: RSI could add 20 and make it a C; missing names exactly rsi', () => {
  const h = H({ fundingRate: 0.0003, ...LS(0.60), ...READ });
  assert.equal(h.partial, true); assert.deepEqual(h.missing, ['rsi']); assert.equal(h.labelKey, 'COIN_HEALTH_PARTIAL'); assert.equal(h.label, 'Partial read'); assert.equal(h.hasData, true); assert.equal(h.score, 24); assert.equal(h.grade, 'F');
});

test('G1b. the RSI headroom is the full 20: a coin at base 12 (an F) with only RSI unread could reach 32 (a D), so it is partial; and an RSI of exactly 0 is a reading, not a missing one', () => {
  const h = H({ fundingRate: 0.0003, ...LS(0.50), ...READ });
  assert.deepEqual([h.score, h.grade, h.partial, h.missing], [12, 'F', true, ['rsi']]);
  const zero = H({ fundingRate: 0.0003, ...LS(0.50), ...READ, rsi14: 0 }); assert.deepEqual(zero.missing, [], 'RSI 0 is a real (extreme) reading');
});

test('G2. NOT partial when the unread inputs cannot change the letter, or when everything was read: a measured F stays an F', () => {
  const read = H({ fundingRate: 0.0003, ...LS(0.60), ...READ, rsi14: 50 });
  assert.deepEqual([read.partial, read.missing, read.grade, read.labelKey], [false, [], 'F', 'COIN_HEALTH_GRADE_F']);
  const flat = H({ fundingRate: 0.0001, ...LS(0.50), ...READ, rsi14: 50 }); assert.deepEqual([flat.partial, flat.score, flat.grade], [false, 0, 'F']);
  /* squeeze 22 (base 12), CVD unread: best case 12 + 12 = 24, still an F: not partial */
  const cantMove = H({ fundingRate: 0.0003, ...LS(0.50), rsi14: 50, oi: 1 });
  assert.deepEqual([cantMove.partial, cantMove.missing, cantMove.score, cantMove.grade], [false, ['cvd'], 12, 'F'], 'a grade the unread input cannot lift keeps its letter');
});

test('G3. a coin already at A with only CVD unread keeps the A (the letter cannot rise); and one that could still change is partial', () => {
  /* funding +0.06% (40) + 66% long (40) + taker 35% (15) = 95 -> base 52; RSI 75: +20; strong_down: +13 = 85 = A; all one direction so not mixed */
  const a = H({ fundingRate: 0.0006, ...LS(0.66), takerBuyRatio: 0.35, takerBasis: 'candles', rsi14: 75, oiTrend: 'strong_down', oi: 1 });
  assert.deepEqual([a.score, a.grade, a.partial, a.missing], [85, 'A', false, ['cvd']]);
  /* the same coin without the RSI reading: 52 + 13 = 65 = B; RSI unread could add 20 (85 = A) and CVD 12: partial */
  const b = H({ fundingRate: 0.0006, ...LS(0.66), takerBuyRatio: 0.35, takerBasis: 'candles', oiTrend: 'strong_down', oi: 1 });
  assert.deepEqual([b.score, b.grade, b.partial, b.missing], [65, 'B', true, ['rsi', 'cvd']]);
});

test('G4. "read" means the raw reading arrived, not that it showed a signal: a null oiTrend or CVD divergence is NOT missing; no raw oi or cvd IS', () => {
  const noSignal = H({ fundingRate: 0.0003, ...LS(0.60), rsi14: 50, oi: 1, cvd: 1, oiTrend: null, cvdDivergence: null });
  assert.deepEqual([noSignal.missing, noSignal.partial], [[], false]);
  const unread = H({ fundingRate: 0.0003, ...LS(0.60), rsi14: 50 });
  assert.deepEqual(unread.missing, ['oi', 'cvd']); assert.equal(unread.partial, true, '24 + 25 = 49 would be a C');
  const all = H({ fundingRate: 0.0003, ...LS(0.60) }); assert.deepEqual(all.missing, ['rsi', 'oi', 'cvd']);
});

test('G5. a mixed read is capped at 77 in the best case too (a coin whose signals point both ways cannot become an A through unread inputs)', () => {
  /* LONG_LIQ (bear) from funding + long share, RSI 35 (bull via <=40, +12): mixed, score capped; unread oi and cvd could add 25 but the best case stays below 78 */
  const h = H({ fundingRate: 0.0006, ...LS(0.66), rsi14: 35 });
  assert.equal(h.mixed, true); assert.equal(h.partial, true, 'unread inputs could lift it: partial'); assert.ok(h.score <= 77);
  const best = H({ fundingRate: 0.0006, ...LS(0.66), rsi14: 35, oi: 1, cvd: 1 }); assert.equal(best.partial, false); assert.equal(best.grade === 'A', false, 'a mixed read is never an A');
});

test('G5b. a mixed coin in the B range stays B in the best case (capped at 77), so unread inputs do not make it partial', () => {
  /* squeeze 95 (bear) base 52 + RSI 35 (bull, +12) = 64, mixed -> B; open interest and CVD unread could add 25 (89) but a mixed read is capped at 77, still B */
  const h = H({ fundingRate: 0.0006, ...LS(0.66), takerBuyRatio: 0.35, takerBasis: 'candles', rsi14: 35 });
  assert.deepEqual([h.mixed, h.score, h.grade, h.partial, h.missing], [true, 64, 'B', false, ['oi', 'cvd']]);
});

test('G6. the three chips draw a dash for a partial grade and the Markets sort treats it as unknown; no chip prints the bare grade any more', () => {
  const sites: Array<[string, string]> = [['components/MarketsTerminal.tsx', 'health.partial'], ['components/DashboardTerminal.tsx', 'health.partial'], ['app/(main)/arena/page.tsx', 'h.partial']];
  for (const [f, v] of sites) { const s = read(f); assert.ok(s.includes(`{${v} ? '-' : ${v.replace('partial', 'grade')}}`), `${f} does not draw a dash for a partial grade`); }
  const m = read('components/MarketsTerminal.tsx');
  assert.ok(m.includes('const unknownA = !ha.hasData || ha.partial, unknownB = !hb.hasData || hb.partial;'), 'the sort does not treat a partial grade as unknown');
  assert.ok(/'COIN_HEALTH_MIXED' \| 'COIN_HEALTH_PARTIAL'/.test(read('lib/healthGradeA11y.ts')), 'the partial label key is not part of the label vocabulary');
});

test('G7. multi-timeframe and Setup Scanner: a timeframe with no RSI shows a dash and "No reading"; the legend speaks of RSI only plus one shared line; the scanner legend says two inputs agree and volume is not a direction', () => {
  const mtf = read('components/MultiTFSqueezeView.tsx');
  assert.ok(mtf.includes("sig.rsi == null ? { title: t('MULTI_TF_ALIGNMENT_BIAS_UNKNOWN'), 'aria-label': t('MULTI_TF_ALIGNMENT_BIAS_UNKNOWN') } : {}"), 'a cell with no RSI has no "No reading" name');
  assert.ok(mtf.includes("sig.rsi != null ? formatRsi(sig.rsi) : '-'"), 'a cell with no RSI is empty, not a dash');
  for (const k of ['MULTI_TF_SQUEEZE_VIEW_LEGEND_CELL_LOW', 'MULTI_TF_SQUEEZE_VIEW_LEGEND_CELL_HIGH', 'MULTI_TF_SQUEEZE_VIEW_LEGEND_SHARED']) assert.ok(mtf.includes(`t('${k}')`), k + ' is not printed');
  for (const k of ['LEGEND_SQUEEZE2', 'LEGEND_FLUSH2', 'LEGEND_FORMULA']) assert.ok(!mtf.includes(`MULTI_TF_SQUEEZE_VIEW_${k}`), 'the old legend key ' + k + ' is printed again');
  const sc = read('components/SetupScanner.tsx');
  for (const k of ['SETUP_SCANNER_LEGEND_LONG_DESC2', 'SETUP_SCANNER_LEGEND_SHORT_DESC2']) assert.ok(sc.includes(`t('${k}')`), k + ' is not printed');
  assert.ok(!/SETUP_SCANNER_LEGEND_(LONG|SHORT)_DESC'/.test(sc), 'an old scanner legend key is printed again');
  const en = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
  assert.equal(en.COIN_HEALTH_PARTIAL, 'Partial read'); assert.equal(en.MULTI_TF_ALIGNMENT_BIAS_UNKNOWN, 'No reading');
  assert.ok(/RSI low: 40 or below/.test(en.MULTI_TF_SQUEEZE_VIEW_LEGEND_CELL_LOW) && /RSI high: 60 or above/.test(en.MULTI_TF_SQUEEZE_VIEW_LEGEND_CELL_HIGH), 'the cell legend does not state the RSI cut-offs');
  assert.ok(!/crowded|more longs than shorts/i.test(en.MULTI_TF_SQUEEZE_VIEW_LEGEND_CELL_LOW + en.MULTI_TF_SQUEEZE_VIEW_LEGEND_CELL_HIGH), 'the cell legend again claims positioning for an RSI-only cell');
  for (const k of ['SETUP_SCANNER_LEGEND_LONG_DESC2', 'SETUP_SCANNER_LEGEND_SHORT_DESC2']) assert.ok(/two or more of funding/.test(en[k]) && /not a direction/.test(en[k]) && !/volume rising/i.test(en[k]), k + ': ' + en[k]);
  const m = read('supabase/migrations/20261214zm_labels_grade_partial_mtf_legend.sql');
  assert.ok(m.includes('NOT YET APPLIED'), 'the migration must stay marked held');
  for (const k of ['COIN_HEALTH_PARTIAL', 'MULTI_TF_SQUEEZE_VIEW_LEGEND_CELL_LOW', 'MULTI_TF_SQUEEZE_VIEW_LEGEND_CELL_HIGH', 'MULTI_TF_SQUEEZE_VIEW_LEGEND_SHARED', 'SETUP_SCANNER_LEGEND_LONG_DESC2', 'SETUP_SCANNER_LEGEND_SHORT_DESC2'])
    for (const loc of ['ar', 'en', 'ko', 'ru', 'zh']) assert.equal(m.split(`('${k}','${loc}',`).length - 1, 2, `${k} ${loc}: one row per block`);
});

test('G8. a partial grade announces NO letter: its accessible name and hover title are "Health grade not shown, Partial read"; every other grade keeps "Health grade C, Mixed signals" style names; the three chips and the Arena title use the one helper', async () => {
  const { healthGradeName, healthGradeA11y } = await import('../lib/healthGradeA11y.ts');
  const en = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
  const t = (key: string, vars?: Record<string, string | number>) => (en[key] ?? key).replace(/{(\w+)}/g, (_m, k: string) => String(vars?.[k] ?? `{${k}}`));
  const partial = healthGradeName('F', 'COIN_HEALTH_PARTIAL', t as never);
  assert.equal(partial, 'Health grade not shown, Partial read'); assert.ok(!/\bgrade [A-F]\b/.test(partial), 'the underlying letter is announced for a partial read');
  for (const g of ['A', 'B', 'C', 'D', 'F'] as const) assert.equal(healthGradeName(g, `COIN_HEALTH_GRADE_${g}` as never, t as never), `Health grade ${g}, ${en[`COIN_HEALTH_GRADE_${g}`]}`, g);
  assert.equal(healthGradeName('C', 'COIN_HEALTH_MIXED', t as never), `Health grade C, ${en.COIN_HEALTH_MIXED}`);
  const a = healthGradeA11y('F', 'COIN_HEALTH_PARTIAL', t as never); assert.deepEqual(a, { role: 'img', 'aria-label': 'Health grade not shown, Partial read' });
  /* the Arena chip's hover title uses the same helper (it used to build its own "Health grade F, Partial read") */
  const arena = read('app/(main)/arena/page.tsx'); assert.ok(arena.includes('title={healthGradeName(h.grade, h.labelKey, t)}'), 'the Arena title builds its own name again');
  assert.ok(!/title=\{t\('COIN_HEALTH_GRADE_ARIA'/.test(arena), 'a chip title still announces the letter through COIN_HEALTH_GRADE_ARIA');
  assert.ok(en.COIN_HEALTH_PARTIAL_ARIA === 'Health grade not shown, {label}', 'the English default of the partial name changed');
  const m = read('supabase/migrations/20261214zs_labels_grade_partial_aria.sql'); assert.ok(m.includes('NOT YET APPLIED'), 'the held migration lost its marker');
  for (const loc of ['ar', 'en', 'ko', 'ru', 'zh']) assert.equal(m.split(`('COIN_HEALTH_PARTIAL_ARIA','${loc}',`).length - 1, 2, `${loc}: one row per block`);
  assert.ok(read('lib/labelKeys.ts').includes('COIN_HEALTH_PARTIAL_ARIA'), 'the key is not registered');
});
