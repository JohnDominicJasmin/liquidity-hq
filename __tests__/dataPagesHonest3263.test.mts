/* QA: PR #3263 (path 17: Funding, Correlation, Economic calendar, Calculators, Journal stats; figures that disagreed with their own words).
 *   F1 Funding cost: whole 8-hour settlements only (12 h = 1, 7 h = 0, 16 h = 2), the total is size x rate x whole settlements, and the per-day/week/annual figures do not move
 *   J1 Journal stats (the REAL computeJournalStats on hand-worked trades): a trade with no size is out of the per-coin P&L (sized 0, a dash) and out of the equity curve (index stays 0..n-1), R is summed per coin and per setup, decided/rSumAll/rCountAll
 *   J2 statTone: no colour under 5 decided trades or with no R; the colour follows the average R, not a 50% win rate; MIN_DECIDED_TRADES is 5
 *   J3 the Journal page: the tile and the setup rows use statTone, the setup ranking puts rows with a sample first, unsized coins print a dash and sort last, the "no size" note is on both the curve and the coin list, setup names go through six labels
 *   E1 calendarFromResponse keeps the two day stamps only as a plain YYYY-MM-DD; the econ page prints them as UTC dates in the page's language and stores them with the last good calendar
 *   U1 Funding page: Extreme = the heavy band (carryArb), the number's colour is its band's colour, the "shorts paying" count is the two negative bands and its text says over 0.005% (the band edge), the chart header count is above 0.1%, the chart dates follow the language
 *   C1 Correlation: the average and its word wait for every coin (null while loading), the loaded count shows meanwhile, then basis/age/rule-of-thumb notes
 *   R1 Risk/reward: "assumed" wording until the reader types or picks a win rate; the funding calculator says it assumes today's rate
 *   L1 labels: 18 keys in en and rest defaults, registered, texts agree with the code's own edges; the old keys are no longer read
 *   M1 the held migration 20261214zv: 18 keys x en/ko/zh/ru/ar in PROD and DEV, English equals the defaults, placeholders survive
 * WHAT THIS CANNOT PROVE: the pictures (the Journal stats tab with an unsized trade, /funding badges, /correlation while loading, the schedule line) at 390/768/1280, light and dark. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { calcFundingCost } from '../lib/fundingCost.ts';
import { computeJournalStats, statTone, MIN_DECIDED_TRADES, type StatTrade } from '../lib/journalStats.ts';
import { calendarFromResponse } from '../lib/econCalendarFeed.ts';
import { FUNDING_EDGES, fundingBandOf } from '../lib/fundingBands.ts';

const root = new URL('../', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), 'utf8').replace(/\r\n/g, '\n');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const REST = JSON.parse(read('lib/labelDefaults.rest.json')) as Record<string, string>;
const NEW_KEYS = ['FUNDING_CONTRARIAN_LONG_COUNT3', 'FUNDING_CARRY_ARB_TIP3', 'FUNDING_CARRY_ARB_COUNT3', 'FUNDING_CARRY_ARB_FOOTNOTE3', 'FUNDING_EXTREME_COUNT2', 'ECON_CALENDAR_SCHEDULE_NOTE', 'CALC_FUNDING_ASSUMES_NOTE',
  'CORRELATION_AVG_BASIS', 'CORRELATION_AS_OF', 'CORRELATION_BANDS_NOTE', 'CALC_RR_WARN_NEGATIVE_EV3', 'CALC_RR_POSITIVE_EV_BANNER3',
  'TRADE_JOURNAL_SETUP_SQUEEZE', 'TRADE_JOURNAL_SETUP_BREAKOUT', 'TRADE_JOURNAL_SETUP_REVERSAL', 'TRADE_JOURNAL_SETUP_RANGE', 'TRADE_JOURNAL_SETUP_NEWS', 'TRADE_JOURNAL_SETUP_OTHER'];

test('F1. the funding cost counts whole 8-hour settlements only', () => {
  for (const [h, n] of [[8, 1], [12, 1], [15.9, 1], [16, 2], [24, 3], [7, 0], [0.5, 0], [100, 12]] as const) {
    const r = calcFundingCost(10_000, 0.01, h)!; assert.ok(r, `hours ${h}`); assert.equal(r.payments, n, `${h} h`);
    assert.ok(Math.abs(r.totalCost - 10_000 * 0.0001 * n) < 1e-9, `${h} h: total ${r.totalCost}`); assert.ok(Math.abs(r.breakeven - Math.abs(r.totalCost)) < 1e-12);
  }
  const a = calcFundingCost(10_000, 0.01, 12)!, b = calcFundingCost(10_000, 0.01, 96)!;
  assert.ok(Math.abs(a.costPerDay - 3) < 1e-9 && Math.abs(a.costPerWeek - 21) < 1e-9 && Math.abs(a.annualRate - 0.0001 * 3 * 365 * 100) < 1e-9 && a.costPerDay === b.costPerDay, 'the per-day, per-week and annual figures must not depend on the hold');
  assert.equal(calcFundingCost(0, 0.01, 12), null); assert.equal(calcFundingCost(100, 0, 12), null); assert.equal(calcFundingCost(100, 0.01, 0), null);
  const src = strip(read('components/FundingCostCalc.tsx')); assert.ok(/data-testid="funding-assumes-note"[^>]*>\{t\('CALC_FUNDING_ASSUMES_NOTE'\)\}/.test(src), 'the "assumes today\'s rate" line is not under the result');
});

const T = (o: Partial<StatTrade> & Pick<StatTrade, 'coin' | 'result'>): StatTrade => ({ direction: 'LONG', entry_price: 100, exit_price: null, stop_loss: 95, pnl_usd: null, pnl_r: null, setup_type: null, created_at: '2026-12-01T00:00:00Z', closed_at: null, ...o });
test('J1. the REAL journal stats: an unsized trade is out of the coin P&L and the equity curve, R is kept per coin and per setup', () => {
  const s = computeJournalStats([
    T({ coin: 'btc', result: 'WIN', exit_price: 110, pnl_usd: 10, setup_type: 'Squeeze', created_at: '2026-12-01T00:00:00Z' }),          // R +2, sized
    T({ coin: 'btc', result: 'LOSS', exit_price: 95, pnl_usd: null, setup_type: 'Squeeze', created_at: '2026-12-02T00:00:00Z' }),        // R -1, NO size
    T({ coin: 'eth', result: 'WIN', exit_price: 105, pnl_usd: null, setup_type: 'Range', created_at: '2026-12-03T00:00:00Z' }),          // R +1, NO size
    T({ coin: 'sol', result: 'LOSS', exit_price: 90, pnl_usd: -4, pnl_r: -0.5, setup_type: null, created_at: '2026-12-04T00:00:00Z' }),   // stored R wins over the price levels
    T({ coin: 'btc', result: 'OPEN' }),
  ]);
  assert.equal(s.noSize, 2, 'two closed trades have no size'); assert.equal(s.totalPnL, 6);
  assert.deepEqual(s.byCoin.btc, { total: 2, wins: 1, losses: 1, pnl: 10, sized: 1, rSum: 1, rCount: 2 });
  assert.deepEqual(s.byCoin.eth, { total: 1, wins: 1, losses: 0, pnl: 0, sized: 0, rSum: 1, rCount: 1 }, 'a coin with no sized trade must be recognisable (sized 0), not a $0 coin');
  assert.deepEqual(s.byCoin.sol, { total: 1, wins: 0, losses: 1, pnl: -4, sized: 1, rSum: -0.5, rCount: 1 });
  assert.deepEqual(s.bySetup.Squeeze, { total: 2, wins: 1, losses: 1, rSum: 1, rCount: 2 }); assert.deepEqual(s.bySetup.Range, { total: 1, wins: 1, losses: 0, rSum: 1, rCount: 1 }); assert.deepEqual(s.bySetup.Other, { total: 1, wins: 0, losses: 1, rSum: -0.5, rCount: 1 });
  assert.deepEqual(s.cumPnL, [{ idx: 0, value: 10 }, { idx: 1, value: 6 }], 'the curve holds sized trades only, indexed 0..n-1 with no gaps');
  assert.equal(s.decided, 4); assert.equal(s.rCountAll, 4); assert.ok(Math.abs(s.rSumAll - 1.5) < 1e-9); assert.ok(Math.abs((s.avgR as number) - 0.375) < 1e-9);
  const none = computeJournalStats([T({ coin: 'btc', result: 'WIN', exit_price: 110 })]); assert.deepEqual(none.cumPnL, [], 'no sized trade: an empty curve, not a flat line at $0'); assert.equal(none.noSize, 1);
});

test('J2. statTone: no colour under five decided trades or with no R; the colour is the sign of the average R', () => {
  assert.equal(MIN_DECIDED_TRADES, 5);
  assert.equal(statTone(3, 1, 2, 4), 'none', 'four decided trades are not a sample'); assert.equal(statTone(2, 2, 9, 4), 'none'); assert.equal(statTone(0, 0, 0, 0), 'none');
  assert.equal(statTone(3, 2, 5, 5), 'good'); assert.equal(statTone(5, 0, 0, 5), 'good', 'an average of exactly 0R is not a loss'); assert.equal(statTone(3, 3, -0.2, 6), 'bad');
  assert.equal(statTone(9, 11, 10, 20), 'good', 'a 45% win rate that earns +0.5R on average is green'); assert.equal(statTone(14, 6, -4, 20), 'bad', 'a 70% win rate that loses on average is red');
  assert.equal(statTone(6, 4, 3, 0), 'none', 'ten decided trades but no known R: no colour');
});

test('J3. the Journal page: the tile and the rows use statTone, a setup with a sample ranks first, an unsized coin shows a dash and sorts last, the no-size note is on both lists, setup names are labels', () => {
  const src = strip(read('components/TradeJournal.tsx'));
  assert.ok(/statTone\(stats\.wins, stats\.losses, stats\.rSumAll, stats\.rCountAll\)/.test(src), 'the Win Rate tile is not coloured by statTone'); assert.ok(/statTone\(d\.wins, d\.losses, d\.rSum, d\.rCount\)/.test(src), 'a setup row is not coloured by statTone');
  assert.ok(/const sa = a\.wins \+ a\.losses >= MIN_DECIDED, sb = b\.wins \+ b\.losses >= MIN_DECIDED;\s*if \(sa !== sb\) return sa \? -1 : 1;/.test(src), 'a setup with a sample no longer ranks ahead of one without');
  assert.ok(/return sa \? \(decidedWinRate\(b\.wins, b\.losses\) \?\? -1\) - \(decidedWinRate\(a\.wins, a\.losses\) \?\? -1\) : b\.total - a\.total;/.test(src), 'the ranking rule changed');
  assert.ok(/\(b\.sized > 0 \? b\.pnl : -Infinity\) - \(a\.sized > 0 \? a\.pnl : -Infinity\)/.test(src), 'an unsized coin is not sorted last'); assert.ok(/d\.sized === 0 \? '-' : fmtUSD\(d\.pnl\)/.test(src), 'an unsized coin does not print a dash');
  assert.equal((src.match(/TRADE_JOURNAL_STATS_NO_SIZE_NOTE/g) ?? []).length >= 2, true, 'the "trades with no size" note is not on both the curve and the coin list');
  const map = /const SETUP_LABEL_KEYS: Record<string, LabelKey> = \{([\s\S]*?)\};/.exec(src); assert.ok(map, 'CONTROL: SETUP_LABEL_KEYS not found');
  const names = [...map![1].matchAll(/(\w+): 'TRADE_JOURNAL_SETUP_(\w+)'/g)].map((m) => [m[1], m[2]]); assert.deepEqual(names.map((n) => n[0]), ['Squeeze', 'Breakout', 'Reversal', 'Range', 'News', 'Other']);
  for (const [n, k] of names) assert.equal(EN[`TRADE_JOURNAL_SETUP_${k}`], n, `${n}: the English label differs from the stored name (the stored value must keep matching)`);
  assert.ok(/const SETUPS: SetupType\[\] = \['Squeeze', 'Breakout', 'Reversal', 'Range', 'News', 'Other'\];/.test(src), 'the stored setup names changed (they are English and stay English in the database)');
  assert.ok(/value=\{s\}>\{t\(SETUP_LABEL_KEYS\[s\]\)\}/.test(src), 'the select must store the English name and show the label');
});

test('E1. the schedule line: the two day stamps are kept only as plain days, shown as the same UTC day in the page\'s language, and stored with the last good calendar', () => {
  const ok = { events: [], source: 'x', scheduleReadOn: '2026-12-10', coversThrough: '2027-06-30' };
  assert.deepEqual(calendarFromResponse(true, ok), { events: [], source: 'x', scheduleReadOn: '2026-12-10', coversThrough: '2027-06-30' });
  for (const bad of ['2026-12-10T00:00:00Z', '10/12/2026', '2026-1-1', '', null, 20261210, '2026-12-10 ']) { const r = calendarFromResponse(true, { ...ok, scheduleReadOn: bad, coversThrough: bad }); assert.ok(r, 'the calendar itself must still load'); assert.equal(r!.scheduleReadOn, undefined, `${JSON.stringify(bad)} kept`); assert.equal(r!.coversThrough, undefined); }
  assert.equal(calendarFromResponse(false, ok), null); assert.equal(calendarFromResponse(true, { source: 'x' }), null);
  const src = strip(read('app/(main)/econ-calendar/page.tsx'));
  assert.ok(/new Date\(`\$\{day\}T00:00:00Z`\)\.toLocaleDateString\(loc, \{ year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' \}\)/.test(src), 'a plain day must be formatted in UTC, or it shifts by a day west of Greenwich');
  assert.ok(/\{schedule && <div data-testid="econ-schedule-note"/.test(src) && /cal\.scheduleReadOn && cal\.coversThrough \? \{ read: cal\.scheduleReadOn, through: cal\.coversThrough \} : null/.test(src), 'the line must only show when both days came');
  assert.ok(/writeLastGood\(LAST_GOOD_KEY, \{ events: cal\.events, source: cal\.source, schedule: sched \}\)/.test(src) && /setSchedule\(saved\.v\.schedule \?\? null\)/.test(src), 'the saved calendar does not carry its schedule line');
  const d = new Date('2026-12-10T00:00:00Z'); assert.equal(d.toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }), '10 Dec 2026');
  const api = strip(read('app/api/econ-calendar/route.ts')); assert.ok(/scheduleReadOn: SCHEDULE_READ_ON,\s*coversThrough: SCHEDULE_COVERS_THROUGH,/.test(api), 'the route no longer sends the two days');
});

test('U1. the Funding page: Extreme is the heavy band, the number takes its band\'s colour, the counts say what they count, the chart dates follow the language', () => {
  const src = strip(read('components/FundingTerminal.tsx'));
  assert.ok(/const carryArb\s*= sig\.band === 'heavyPos' \|\| sig\.band === 'heavyNeg';/.test(src), 'Extreme is not the heavy band'); assert.ok(/const contraLong\s*= sig\.id === 'shorts_overcrowded' \|\| sig\.id === 'shorts_crowded';/.test(src));
  assert.ok(/function frColor\(r: number\): string \{\s*return frSignal\(r\)\.color;\s*\}/.test(src), 'the number\'s colour is not its band\'s colour');
  assert.ok(/const extremes = rates\.filter\(r => Math\.abs\(r\) > 0\.001\)\.length;/.test(src), 'the chart header count is no longer "above 0.1%"');
  assert.ok(/t\('FUNDING_EXTREME_COUNT2', \{ count: s\.extremes \}\)/.test(src) && /d\.toLocaleDateString\(loc, \{ month: 'short', day: 'numeric' \}\)/.test(src) && /dateLocale\(locale\)/.test(src), 'the chart dates are not in the page\'s language');
  for (const old of ['FUNDING_CONTRARIAN_LONG_COUNT2', 'FUNDING_CARRY_ARB_TIP2', 'FUNDING_CARRY_ARB_COUNT2', 'FUNDING_CARRY_ARB_FOOTNOTE2', "'FUNDING_EXTREME_COUNT'"]) assert.equal(src.includes(old), false, `${old} is still read`);
  /* the band edges the words quote are the app's own */
  assert.equal(fundingBandOf(0.0005), 'heavyPos'); assert.equal(fundingBandOf(0.00049), 'mildPos'); assert.equal(fundingBandOf(-0.0003), 'heavyNeg'); assert.equal(fundingBandOf(-0.00029), 'mildNeg'); assert.equal(fundingBandOf(-0.00005), 'neutral'); assert.equal(fundingBandOf(-0.00006), 'mildNeg');
  assert.equal(FUNDING_EDGES.heavyPos, 0.05); assert.equal(FUNDING_EDGES.heavyNeg, -0.03); assert.equal(FUNDING_EDGES.neg, -0.005);
  assert.ok(EN.FUNDING_CARRY_ARB_TIP3.includes('+0.05%') && EN.FUNDING_CARRY_ARB_TIP3.includes('-0.03%') && EN.FUNDING_CARRY_ARB_FOOTNOTE3.includes('+0.05%') && EN.FUNDING_CARRY_ARB_FOOTNOTE3.includes('-0.03%'), 'the Extreme texts do not quote the heavy band');
  assert.ok(EN.FUNDING_CONTRARIAN_LONG_COUNT3.includes('0.005%'), 'the shorts-paying count does not say its edge'); assert.ok(EN.FUNDING_EXTREME_COUNT2.includes('0.1%') && !/\{plural\}/.test(EN.FUNDING_EXTREME_COUNT2));
});

test('C1. Correlation: the average and its word wait for every coin; a loaded count meanwhile; basis, age and the rule of thumb after', () => {
  const src = strip(read('components/CorrelationTerminal.tsx'));
  assert.ok(/const avgCorr = loading \? null : btcAltAverage\(matrix\[0\]\.slice\(1\), COINS\.length - 1\);/.test(src), 'the average is computed while coins are still loading');
  assert.ok(/\{loading && <div data-testid="corr-loaded-count" className="corr-note">\{t\('CORRELATION_AVG_BASIS', \{ n: done\.size, m: COINS\.length \}\)\}<\/div>\}/.test(src), 'no "N of M coins loaded" while loading');
  assert.ok(/\{!loading && avgCorr != null && \(/.test(src) && /altsUsable < COINS\.length - 1 && <div>\{t\('CORRELATION_AVG_BASIS', \{ n: altsUsable, m: COINS\.length - 1 \}\)\}<\/div>/.test(src), 'the basis note after loading is gone');
  assert.ok(/readAt != null && <div>\{t\('CORRELATION_AS_OF', \{ age: ageLabel\(now - readAt, t\) \}\)\}<\/div>/.test(src) && /t\('CORRELATION_BANDS_NOTE'\)/.test(src));
  assert.ok(/setReadAt\(Date\.now\(\)\)/.test(src), 'the read time is never recorded');
  const css = read('app/globals.css'); assert.ok(/\.corr-note \{ font-size: var\(--fs-caption\); color: var\(--txt3\); margin-top: 4px; \}/.test(css), 'the note style is missing');
  assert.ok(/0\.30/.test(EN.CORRELATION_BANDS_NOTE) && /0\.55/.test(EN.CORRELATION_BANDS_NOTE) && /0\.75/.test(EN.CORRELATION_BANDS_NOTE), 'the rule of thumb does not name its cut-offs');
});

test('R1. Risk/reward says "assumed" until the reader picks a win rate', () => {
  const src = strip(read('components/RiskRewardCalc.tsx'));
  assert.ok(/const \[winRateChosen, setWinRateChosen\] = useState\(false\);/.test(src), 'the win rate starts as chosen');
  assert.ok(/setWinRate\(capInput\(e\.target\.value, 100\)\); setWinRateChosen\(true\);/.test(src) && /setWinRate\(w\); setWinRateChosen\(true\);/.test(src), 'typing or picking a win rate no longer marks it chosen');
  assert.ok(/winRateChosen \? t\('CALC_RR_WARN_NEGATIVE_EV2', \{ winRate \}\) : t\('CALC_RR_WARN_NEGATIVE_EV3', \{ winRate \}\)/.test(src) && /winRateChosen \? t\('CALC_RR_POSITIVE_EV_BANNER2', \{ rr: result\.rr\.toFixed\(2\) \}\) : t\('CALC_RR_POSITIVE_EV_BANNER3', \{ rr: result\.rr\.toFixed\(2\), winRate \}\)/.test(src), 'a verdict does not switch on winRateChosen');
  assert.ok(/assumed \{winRate\}%/.test(EN.CALC_RR_WARN_NEGATIVE_EV3) && /assumed \{winRate\}%/.test(EN.CALC_RR_POSITIVE_EV_BANNER3) && /\{rr\}R/.test(EN.CALC_RR_POSITIVE_EV_BANNER3));
});

test('L1. labels: 18 keys in both defaults files and registered', () => {
  const reg = strip(read('lib/labelKeys.ts')); assert.equal(NEW_KEYS.length, 18);
  for (const k of NEW_KEYS) { assert.ok(EN[k], `${k} missing in en`); assert.equal(REST[k], EN[k], `${k} differs between en and rest`); assert.ok(reg.includes(`'${k}'`), `${k} not registered`); }
});

test('M1. the held migration 20261214zv: 18 keys x five locales in PROD and DEV, English equals the defaults, placeholders survive', () => {
  const f = readdirSync(new URL('supabase/migrations/', root)).find((x) => /^20261214zv_labels_data_pages_honest\.sql$/.test(x)); assert.ok(f, 'CONTROL: the migration is missing');
  const sql = read(`supabase/migrations/${f}`); assert.ok(/NOT YET APPLIED TO ANY DATABASE/.test(sql), 'the header must say it is held');
  const p = sql.indexOf('===================== PROD'), d = sql.indexOf('===================== DEV'); assert.ok(p >= 0 && d > p);
  const place = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
  const parse = (b: string) => { const m = new Map<string, Map<string, string>>(); for (const r of b.matchAll(/\('([A-Z0-9_]+)','([a-z]{2})','((?:[^']|'')*)'\)/g)) { if (!m.has(r[1])) m.set(r[1], new Map()); const k = m.get(r[1])!; assert.equal(k.has(r[2]), false, `${r[1]}/${r[2]} twice`); k.set(r[2], r[3].replace(/''/g, "'")); } return m; };
  const prod = parse(sql.slice(p, d)), dev = parse(sql.slice(d));
  for (const [name, b] of [['PROD', prod], ['DEV', dev]] as const) {
    assert.deepEqual([...b.keys()].sort(), [...NEW_KEYS].sort(), `${name}: keys`);
    for (const k of NEW_KEYS) { const loc = b.get(k)!; assert.deepEqual([...loc.keys()].sort(), ['ar', 'en', 'ko', 'ru', 'zh'], `${name} ${k}: locales`); assert.equal(loc.get('en'), EN[k], `${name} ${k}: stored English differs from the default`); for (const [l, v] of loc) { assert.ok(v.trim().length > 0, `${k}/${l} empty`); assert.equal(place(v), place(EN[k]), `${name} ${k}/${l}: placeholders`); } }
  }
  for (const [k, loc] of prod) for (const [l, v] of loc) assert.equal(dev.get(k)?.get(l), v, `${k}/${l} differs between PROD and DEV`);
});
